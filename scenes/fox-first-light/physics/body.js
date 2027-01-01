import { PHASE, supportRecord, contactRecord } from './world.js';
import { Support, immersion, sinkFor } from './ground.js';
import { clamp, cloneState, smooth } from './util.js';
import defs from './materials-body.js';

export function quatFromHPR(h, p, r, o = [0, 0, 0, 1]) {
  const cy = Math.cos(-h / 2),
    sy = Math.sin(-h / 2),
    cz = Math.cos(p / 2),
    sz = Math.sin(p / 2),
    cr_ = Math.cos(r / 2),
    sr = Math.sin(r / 2);
  const ax = sy * sz,
    ay = sy * cz,
    az = cy * sz,
    aw = cy * cz;
  o[0] = aw * sr + ax * cr_;
  o[1] = ay * cr_ + az * sr;
  o[2] = az * cr_ - ay * sr;
  o[3] = aw * cr_ - ax * sr;
  return o;
}
function mat(q, R) {
  const x = q[0],
    y = q[1],
    z = q[2],
    w = q[3];
  R[0] = 1 - 2 * (y * y + z * z);
  R[1] = 2 * (x * y - z * w);
  R[2] = 2 * (x * z + y * w);
  R[3] = 2 * (x * y + z * w);
  R[4] = 1 - 2 * (x * x + z * z);
  R[5] = 2 * (y * z - x * w);
  R[6] = 2 * (x * z - y * w);
  R[7] = 2 * (y * z + x * w);
  R[8] = 1 - 2 * (x * x + y * y);
  return R;
}

function qdiff(a, ao, b, bo, o) {
  const ax = -a[ao],
    ay = -a[ao + 1],
    az = -a[ao + 2],
    aw = a[ao + 3],
    bx = b[bo],
    by = b[bo + 1],
    bz = b[bo + 2],
    bw = b[bo + 3];
  let x = bw * ax + bx * aw + by * az - bz * ay,
    y = bw * ay - bx * az + by * aw + bz * ax,
    z = bw * az + bx * ay - by * ax + bz * aw,
    w = bw * aw - bx * ax - by * ay - bz * az;
  if (w < 0) {
    x = -x;
    y = -y;
    z = -z;
    w = -w;
  }
  const s = Math.sqrt(x * x + y * y + z * z),
    k = s > 1e-12 ? (2 * Math.atan2(s, w)) / s : 2;
  o[0] = x * k;
  o[1] = y * k;
  o[2] = z * k;
  return o;
}
function qint(q, wx, wy, wz, dt) {
  const w = Math.sqrt(wx * wx + wy * wy + wz * wz);
  if (w < 1e-14) return;
  const h = 0.5 * w * dt,
    s = Math.sin(h) / w,
    c = Math.cos(h),
    ax = wx * s,
    ay = wy * s,
    az = wz * s;
  const x = q[0],
    y = q[1],
    z = q[2],
    qw = q[3];
  q[0] = c * x + ax * qw + ay * z - az * y;
  q[1] = c * y - ax * z + ay * qw + az * x;
  q[2] = c * z + ax * y - ay * x + az * qw;
  q[3] = c * qw - ax * x - ay * y - az * z;
  const n = 1 / Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
  q[0] *= n;
  q[1] *= n;
  q[2] *= n;
  q[3] *= n;
}
const tq = [0, 0, 0, 1];
function mul(R, x, y, z, o, k = 0) {
  o[k] = R[0] * x + R[1] * y + R[2] * z;
  o[k + 1] = R[3] * x + R[4] * y + R[5] * z;
  o[k + 2] = R[6] * x + R[7] * y + R[8] * z;
  return o;
}
function tmul(R, x, y, z, o) {
  o[0] = R[0] * x + R[3] * y + R[6] * z;
  o[1] = R[1] * x + R[4] * y + R[7] * z;
  o[2] = R[2] * x + R[5] * y + R[8] * z;
  return o;
}

function gains(g, w) {
  if (g === undefined || g === null) return [w * w, 2 * w];
  if (typeof g === 'number') return [g * g, 2 * g];
  if (Array.isArray(g)) return [g[0], g[1] ?? 2 * Math.sqrt(g[0])];
  const kp = g.kp ?? (g.w ? g.w * g.w : w * w);
  return [kp, g.kd ?? 2 * (g.zeta ?? 1) * Math.sqrt(kp)];
}

function solve6(H, b) {
  for (let j = 0; j < 6; j++) {
    let d = H[j * 7];
    for (let k = 0; k < j; k++) d -= H[j * 6 + k] * H[j * 6 + k];
    d = Math.sqrt(Math.max(d, 1e-12));
    H[j * 7] = d;
    for (let i = j + 1; i < 6; i++) {
      let s = H[i * 6 + j];
      for (let k = 0; k < j; k++) s -= H[i * 6 + k] * H[j * 6 + k];
      H[i * 6 + j] = s / d;
    }
  }
  for (let i = 0; i < 6; i++) {
    let s = b[i];
    for (let k = 0; k < i; k++) s -= H[i * 6 + k] * b[k];
    b[i] = s / H[i * 7];
  }
  for (let i = 5; i >= 0; i--) {
    let s = b[i];
    for (let k = i + 1; k < 6; k++) s -= H[k * 6 + i] * b[k];
    b[i] = s / H[i * 7];
  }
  return b;
}

const HEAD = 10,
  PER = 5;

export class Body {
  constructor(world, o = {}) {
    this.world = world;
    world.materials.extend(defs);
    this.earth = world.materials.get('earth');
    const P = (this.P = world.materials.get('body'));
    this.o = o;
    this.name = o.name || 'body';
    this.phase = PHASE.body;
    const m = (this.mass = o.mass ?? 5.5);
    const legsIn = o.legs || [],
      hullIn = o.hull || [];
    const n = (this.n = legsIn.length);
    let ex = 0,
      ey = 0,
      ez = 0,
      L = 0;
    for (const l of legsIn) {
      ex = Math.max(ex, Math.abs(l.hip[0]));
      ey = Math.max(ey, Math.abs(l.hip[1]));
      ez = Math.max(ez, Math.abs(l.hip[2]));
      L += (l.length ?? 0.35) / n;
    }
    for (const h of hullIn)
      for (const p of [h.a, h.b || h.a]) {
        const r = h.r ?? h.ra ?? 0.07;
        ex = Math.max(ex, Math.abs(p[0]) + r);
        ey = Math.max(ey, Math.abs(p[1]) + r);
        ez = Math.max(ez, Math.abs(p[2]) + r);
      }
    this.L = L || 0.3;
    const rad = Math.cbrt(m / 1000 / 4.19);
    ex = Math.max(ex, rad);
    ey = Math.max(ey, rad * 0.8);
    ez = Math.max(ez, rad * 0.8);
    this.inertia = (
      o.inertia || [(m * (ey * ey + ez * ez)) / 5, (m * (ex * ex + ez * ez)) / 5, (m * (ex * ex + ey * ey)) / 5]
    ).slice();
    this.scale = Math.max(0.05, Math.sqrt((this.inertia[0] + this.inertia[1] + this.inertia[2]) / 3 / m));
    const kTot = P.stiffnessScale * Math.pow(m, P.stiffnessExp);
    this.kTot = o.stiffness ?? kTot;
    [this.kp, this.kd] = gains(o.track?.pos, o.track?.w ?? 14);
    [this.kr, this.cr] = gains(o.track?.rot, 18);
    this.assist = clamp(o.assist ?? 0, 0, 1);
    this.nominalSink = o.nominalSink ?? 0;
    this.drive = o.drive || (() => {});
    this.areaFor = o.areaFor || null;
    this.hullResistance = o.hullResistance || null;
    this.lookahead =
      o.lookahead === false || o.lookahead === 0 ? 0 : typeof o.lookahead === 'number' ? o.lookahead : 0.4;
    this.feedforward = o.feedforward ?? 1;
    this.stanceMargin = o.stanceMargin ?? 0;
    this.contactGap = o.contactGap ?? 0.1;
    this.sinkFollow = o.sinkFollow ?? 0.6;
    this.footFollow = o.footFollow ?? 1;
    this.caution = o.caution;
    this.assumedMu = o.assumedMu ?? 0.55;
    this.W = m * world.gravity;
    this.com = [0, 0, 0];
    this.vel = [0, 0, 0];
    this.q = [0, 0, 0, 1];
    this.angVel = [0, 0, 0];
    this.L3 = [0, 0, 0];
    this.external = [0, 0, 0];
    this.torque = [0, 0, 0];
    this.helper = [0, 0, 0];
    this.helperTorque = [0, 0, 0];
    this.desired = new Float64Array(6);
    this._lg = [0, 0, 0];
    this._hw = [0, 0, 0];
    this.R = new Float64Array(9);
    this.heading = this.pitch = this.roll = 0;
    this.s = {
      drop: 0,
      sx: 0,
      sz: 0,
      air: 0,
      land: 0,
      landW: 0,
      work: 0,
      absorbed: 0,
      hullWork: 0,
      hullAbsorbed: 0,
      groundWork: 0,
      gi: -1,
      gInit: 0,
      duty: 1,
      nLive: 0,
      expect: 0,
      sparse: 0,
      idle: 0,
    };
    this.colliders = [];
    this.legs = legsIn.map((l, i) => {
      const len = l.length ?? 0.35,
        area = l.area ?? this.W / Math.max(1, n) / P.footload;
      const aspect = l.aspect ?? 1.2;
      const sup = new Support({ area, aspect, mu: l.mu ?? 1, height: l.footHeight ?? Math.sqrt(area) * 1.2 });
      const q = Math.sqrt(aspect),
        r = sup.radius;
      const leg = {
        index: i,
        name: l.name || 'leg' + i,
        hip: l.hip.slice(),
        length: len,
        area0: area,
        area,
        aspect,
        maxForce: l.maxForce ?? Math.min(P.legCap, Math.max(P.strength / n, 1.5)) * this.W,
        stiffness: l.stiffness ?? this.kTot / Math.max(1, n / 2),
        share: l.share ?? 1,
        pos: [0, 0, 0],
        hipW: [0, 0, 0],
        planted: 0,
        support: sup,
        force: [0, 0, 0],
        demand: [0, 0, 0],
        heading: 0,
        halfLen: r * q,
        halfWid: r / q,
        footR: r / q,
        st: {
          give: 0,
          gain: 1,
          time: 0,
          dur: 0,
          total: 0,
          y0: 0,
          ox: 0,
          oz: 0,
          sink0: 0,
          depth: 0,
          ax: 0,
          az: 0,
          re: 0,
          load: 0,
          vprev: 0,
          comp: 0,
          ratio: 1,
          fresh: 0,
          settle: 0,
          peak: 0,
          adm: 0,
          old: 0,
          rx: 0,
          rz: 0,
          go: 0,
        },
      };
      leg.collider = this._col({
        name: leg.name,
        kind: 'foot',
        r: l.r ?? leg.footR,
        coat: l.coat ?? 0,
        material: 'pad',
        mass: m / n,
        tag: leg,
      });
      leg.collider.support = sup;
      leg.limb =
        (l.limb ?? o.limbs)
          ? this._col({
              name: leg.name + '.limb',
              kind: 'limb',
              ra: l.limbR ?? 1.3 * leg.footR,
              rb: 0.7 * leg.footR,
              coat: l.coat ?? 0,
              mass: m / n,
            })
          : null;
      return leg;
    });
    const mate = this.legs.map((a) =>
      this.legs.find((q) => q.hip[0] > 0 !== a.hip[0] > 0 && q.hip[2] > 0 !== a.hip[2] > 0),
    );
    this.pairs = n === 4 && mate.every((q, i) => q && mate[q.index] === this.legs[i]) ? mate : null;
    const fur = world.materials.get('fur');
    this.hull = hullIn.map((h, i) => {
      const ra = h.ra ?? h.r ?? 0.07,
        rb = h.rb ?? h.r ?? ra,
        a = h.a.slice(),
        b = (h.b || h.a).slice();
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
        kind = h.kind || 'body',
        r = 0.5 * (ra + rb);
      const coat = h.coat ?? 0;
      const H = {
        index: i,
        name: h.name || 'hull' + i,
        kind,
        a,
        b,
        ra,
        rb,
        coat,
        length: len,
        force: [0, 0, 0],
        immersed: 0,
        bearing: coat * (h.coatBear ?? 0.25),
      };
      H.collider = this._col({ name: H.name, kind, ra, rb, coat, mass: m });
      const k = h.samples ?? (len < r ? 1 : 2),
        span = len / k;
      H.points = [];
      for (let j = 0; j < k; j++) {
        const u = k === 1 ? 0.5 : j / (k - 1),
          rr = ra + (rb - ra) * u + H.bearing;
        const plen = Math.max(span, 1.2 * rr);
        const area = h.area ? h.area / k : 2 * rr * P.hullBearing * plen + (len < r ? 0.5 * rr * rr : 0);
        H.points.push({
          u,
          r: rr,
          plen,
          p: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u],
          sup: new Support({
            area,
            aspect: Math.max(1, plen / (2 * rr * P.hullBearing)),
            mu: h.mu ?? fur.hullMu,
            shapeK: h.shapeK ?? 1,
            height: 2 * rr,
          }),
          st: { on: 0, off: 1 },
        });
      }
      H.support = H.points[0].sup;
      return H;
    });
    this.W1 = HEAD + PER * n;
    this.ref = this.makeRef();
    this.rPrev = new Float64Array(this.W1);
    this.r0 = new Float64Array(this.W1);
    this.r1 = new Float64Array(this.W1);
    this.gEvery = Math.max(1, Math.round(world.hz / 60));
    this.gdt = this.gEvery * world.dt;
    this.gD = this.lookahead ? Math.max(3, Math.ceil(this.lookahead / this.gdt)) : 1;
    this.gN = this.lookahead ? Math.max(this.gD, Math.ceil(1.0 / this.gdt)) : 1;
    this.grid = new Float64Array(this.gN * (4 + n));
    this.gridO = new Float64Array(this.gN * 6);
    this.tmp = {
      v: new Float64Array(3),
      v0: new Float64Array(3),
      a: new Float64Array(3),
      wr: new Float64Array(3),
      wr1: new Float64Array(3),
      e: new Float64Array(3),
      t: new Float64Array(3),
      u: new Float64Array(3),
      H: new Float64Array(36),
      b: new Float64Array(6),
      act: new Int32Array(n),
      arm: new Float64Array(3 * n),
      f: new Float64Array(3 * n),
      res: new Float64Array(6),
      fixed: new Uint8Array(n),
      wt: new Float64Array(n),
      cap: new Float64Array(n),
      fb: new Float64Array(3),
      wsc: new Float64Array(6),
      mu: new Float64Array(n),
      F: new Float64Array(6),
      out: [0, 0, 0],
      outT: [0, 0, 0],
      smp: {},
      tq: new Float64Array(3),
    };
    this.hstate = {
      pos: [0, 0, 0],
      a: [0, 0, 0],
      b: [0, 0, 0],
      vel: [0, 0, 0],
      angVel: this.angVel,
      com: this.com,
      q: this.q,
      mass: m,
      inertia: this.inertia,
      authority: 1,
      dig: 0,
      t: 0,
      arm: [0, 0, 0],
      ground: world.ground,
      body: this,
    };
    this._nh = 0;
    this.hullClear = 1e9;
    for (const h of this.hull)
      if (h.kind !== 'head')
        for (const p of h.points) this.hullClear = Math.max(this.hullClear > 1e8 ? -1e9 : this.hullClear, p.r - p.p[1]);
    for (const h of this.hull) this._nh += h.points.length;
    this.poseCh = world.channel(this.name + '.pose', new Float32Array(10), {
      names: ['x', 'y', 'z', 'qx', 'qy', 'qz', 'qw', 'dx', 'dy', 'dz'],
    });
    this.legCh = world.channel(this.name + '.legs', new Float32Array(10 * n), {
      names: this.legs.flatMap((l) =>
        ['x', 'y', 'z', 'fx', 'fy', 'fz', 'planted', 'sink', 'slip', 'grip'].map((k) => l.name + '.' + k),
      ),
      meta: { stride: 10, legs: this.legs.map((l) => l.name) },
    });
    if (!world.bodies.includes(this)) world.bodies.push(this);
    this.ffWindow = o.ffWindow ?? (o.drive && this.lookahead ? (this._sampled(world.t) ? 0.05 : 0) : 0);
    this.reset(world.t);
  }
  _sampled(t0) {
    const dt = this.world.dt,
      h = 0.37 * dt,
      N = Math.round(0.2 / h),
      b = new Float64Array(this.W1),
      P = new Float64Array(3 * (N + 1));
    let votes = 0,
      seen = 0;
    for (let w = 0; w < 14 && seen < 3; w++) {
      const ts = t0 + 0.7 * w + 0.137 * dt;
      this._sample(ts, this.ref, b);
      const x = b[0],
        y = b[1],
        z = b[2];
      this._sample(ts + N * h, this.ref, b);
      if (Math.hypot(b[0] - x, b[1] - y, b[2] - z) < 0.02 * this.L) continue;
      seen++;
      for (let i = 0; i <= N; i++) {
        this._sample(ts + i * h, this.ref, b);
        P[3 * i] = b[0];
        P[3 * i + 1] = b[1];
        P[3 * i + 2] = b[2];
      }
      let corners = 0,
        holds = 0,
        wasStill = true;
      const A = new Float64Array(N + 1);
      let peak = 0;
      for (let i = 1; i < N; i++) {
        let a = 0,
          v = 0;
        for (let k = 0; k < 3; k++) {
          const d = P[3 * i + k] - P[3 * i - 3 + k];
          v += Math.abs(d);
          a += Math.abs(P[3 * i + 3 + k] - P[3 * i + k] - d);
        }
        A[i] = a / (h * h);
        peak = Math.max(peak, A[i]);
        const still = v === 0;
        if (i > 1 && wasStill && !still) holds++;
        wasStill = still;
      }
      const flips = [0, 0, 0];
      for (let i = 2; i < N - 1; i++) {
        const lo = Math.max(1e-3 * peak, 1e-3);
        if (A[i] > lo && A[i - 1] <= lo && (A[i + 1] <= lo || A[i + 2] <= lo)) corners++;
        for (let k = 0; k < 3; k++) {
          const a1 = (P[3 * i + 3 + k] - 2 * P[3 * i + k] + P[3 * i - 3 + k]) / (h * h),
            a0 = (P[3 * i + k] - 2 * P[3 * i - 3 + k] + P[3 * i - 6 + k]) / (h * h);
          if (a0 * a1 < 0 && Math.min(Math.abs(a0), Math.abs(a1)) > 1) flips[k]++;
        }
      }
      if (corners >= 4 || holds >= 3 || Math.max(...flips) >= 8) votes++;
    }
    return votes > 0 && 3 * votes > seen;
  }
  _col(o) {
    const c = this.world.addCollider({ ...o, name: this.name + '.' + o.name, owner: this });
    this.colliders.push(c);
    return c;
  }
  makeRef() {
    return {
      com: [0, this.L * 0.8, 0],
      heading: 0,
      pitch: 0,
      roll: 0,
      authority: 1,
      dig: 0,
      legs: this.legs.map((l) => ({ target: [l.hip[0], 0, l.hip[2]], planted: 1, heading: NaN })),
    };
  }
  _sample(t, ref, out) {
    for (let i = 0; i < this.n; i++) ref.legs[i].heading = NaN;
    ref.dig = 0;
    this.drive(t, ref);
    out[0] = ref.com[0];
    out[1] = ref.com[1];
    out[2] = ref.com[2];
    if (ref.q) {
      tq[0] = ref.q[0];
      tq[1] = ref.q[1];
      tq[2] = ref.q[2];
      tq[3] = ref.q[3];
    } else quatFromHPR(ref.heading || 0, ref.pitch || 0, ref.roll || 0, tq);
    out[3] = tq[0];
    out[4] = tq[1];
    out[5] = tq[2];
    out[6] = tq[3];
    out[7] = clamp(ref.authority ?? 1, 0, 1);
    out[8] = +ref.dig || 0;
    out[9] = ref.heading || 0;
    for (let i = 0; i < this.n; i++) {
      const l = ref.legs[i],
        k = HEAD + PER * i;
      out[k] = l.target[0];
      out[k + 1] = l.target[1];
      out[k + 2] = l.target[2];
      out[k + 3] = l.planted >= 0.5 ? 1 : 0;
      out[k + 4] = Number.isFinite(l.heading) ? l.heading : out[9];
    }
    return out;
  }
  _floor(x, z, smp) {
    const g = this.world.ground;
    g.sample(x, z, smp);
    const keep = this.world.on('ground.history') && this.world.on('ground.yield');
    return keep ? smp.h0 - smp.zp : smp.h0;
  }
  _fillGrid(gi) {
    if (!this.lookahead) return;
    const W = 4 + this.n,
      buf = this._gb || (this._gb = new Float64Array(this.W1));
    const fill = (j) => {
      this._sample(this.world.t0 + j * this.gdt, this.ref, buf);
      const s = ((j % this.gN) + this.gN) % this.gN,
        o = s * W;
      this.grid[o] = buf[0];
      this.grid[o + 1] = buf[1];
      this.grid[o + 2] = buf[2];
      this.grid[o + 3] = buf[7];
      for (let k = 0; k < 4; k++) this.gridO[s * 6 + k] = buf[3 + k];
      let down = 0;
      for (let i = 0; i < this.n; i++) {
        const p = buf[HEAD + PER * i + 3];
        this.grid[o + 4 + i] = p;
        down += p;
      }
      this.gridO[s * 6 + 4] = buf[7] > 0 ? down : 0;
    };
    const last = this.s.gi;
    if (this.s.gInit === 1 && last === gi) return;
    if (this.s.gInit === 1 && gi > last && gi - last < this.gN)
      for (let j = last + this.gN; j < gi + this.gN; j++) fill(j);
    else for (let j = gi; j < gi + this.gN; j++) fill(j);
    this.s.gi = gi;
    this.s.gInit = 1;
    let few = 0;
    if (this.n > 2)
      for (let k = 0; k < this.gD; k++) {
        const sl = this._slot(gi + k);
        if (this.grid[sl * W + 3] > 0 && this.gridO[sl * 6 + 4] < 3) few++;
      }
    const g0 = this._slot(gi) * W,
      g1 = this._slot(gi + this.gD - 1) * W,
      sp =
        Math.hypot(this.grid[g1] - this.grid[g0], this.grid[g1 + 2] - this.grid[g0 + 2]) / ((this.gD - 1) * this.gdt);
    this.s.idle = this.pairs && sp * (this.gD - 1) * this.gdt < 0.3 * this.L && this.grid[g1 + 3] > 0 ? 1 : 0;
    this.s.sparse = (few / this.gD) * (1 - smooth(0.4, 0.7, sp / Math.sqrt(Math.max(this.world.gravity, 1) * this.L)));
    const g = this.world.gravity;
    let all = 0,
      con = 0,
      nc = 0,
      gap = 0,
      longest = 0;
    for (let k = 1; k < this.gD - 1; k++) {
      const a = this._slot(gi + k - 1),
        b = this._slot(gi + k),
        c = this._slot(gi + k + 1);
      if (this.grid[b * W + 3] <= 0) {
        all = 0;
        nc = 0;
        break;
      }
      const acc =
        clamp(
          (this.grid[c * W + 1] - 2 * this.grid[b * W + 1] + this.grid[a * W + 1]) / (this.gdt * this.gdt),
          -g,
          6 * g,
        ) + g;
      all += acc;
      if (this.gridO[b * 6 + 4] > 0) {
        con += acc;
        nc++;
        gap = 0;
      } else {
        gap++;
        longest = Math.max(longest, gap);
      }
    }
    const ratio = nc > 3 && con > 1e-6 && longest * this.gdt < 0.3 ? clamp(all / con, 1, 3) : 1;
    this.s.duty = 1 + Math.max(0, ratio - 1 - 0.12 * Math.min(1, nc / this.gD));
  }
  _slot(j) {
    return ((j % this.gN) + this.gN) % this.gN;
  }
  _until(i, want) {
    if (!this.lookahead) return -1;
    const W = 4 + this.n;
    for (let k = 1; k < this.gN; k++) if (this.grid[this._slot(this.s.gi + k) * W + 4 + i] === want) return k;
    return -1;
  }
  reset(t = this.world.t) {
    const dt = this.world.dt;
    this._sample(t - dt, this.ref, this.rPrev);
    this._sample(t + dt, this.ref, this.r1);
    this._sample(t, this.ref, this.r0);
    this.s.gInit = 0;
    this._fillGrid(Math.floor(this.world.n / this.gEvery));
    const r = this.r0;
    const held = r[0] === this.rPrev[0] && r[1] === this.rPrev[1] && r[2] === this.rPrev[2];
    let A0 = held ? r : this.rPrev,
      A1 = held ? this.r1 : r,
      span = dt;
    if (this.ffWindow > 0 && this.lookahead) {
      A1 = this._sample(t + this.ffWindow, this.ref, new Float64Array(this.W1));
      A0 = r;
      span = Math.max(this.ffWindow, dt);
    }
    for (let k = 0; k < 3; k++) {
      this.com[k] = r[k];
      this.vel[k] = this.o.vel ? this.o.vel[k] : (A1[k] - A0[k]) / span;
    }
    for (let k = 0; k < 4; k++) this.q[k] = r[3 + k];
    this._pose();
    const w = qdiff(A0, 3, A1, 3, [0, 0, 0]);
    this._setW(w[0] / span, w[1] / span, w[2] / span);
    const kin = !this.world.on('body.weight'),
      smp = this.tmp.smp,
      g = this.world.ground;
    let down = 0;
    for (let i = 0; i < this.n; i++) down += r[HEAD + PER * i + 3];
    let extra = 0,
      cnt = 0;
    for (const l of this.legs) {
      const k = HEAD + PER * l.index,
        st = l.st;
      for (const q in st) st[q] = 0;
      st.gain = st.ratio = 1;
      l.pos[0] = st.rx = r[k];
      l.pos[1] = r[k + 1];
      l.pos[2] = st.rz = r[k + 2];
      l.heading = r[k + 4];
      l.force.fill(0);
      l.planted = 0;
      this._hip(l);
      let fl = this._floor(l.pos[0], l.pos[2], smp);
      st.depth = Math.max(0, smp.h0 - r[k + 1]);
      const live = r[k + 3] && r[7] > 0.02;
      if (kin) {
        l.planted = r[k + 3];
        this._seat(l);
      } else if (live && Math.hypot(l.pos[0] - l.hipW[0], fl - l.hipW[1], l.pos[2] - l.hipW[2]) < l.length * 1.05) {
        const M = smp.mat,
          load = this.W / down;
        let zp = smp.h0 - fl;
        if (this.o.settle !== false && this.world.on('ground.yield')) {
          const p = load / l.area;
          if (!(M.crust > 0 && !smp.crustBroken && p < M.crust * smp.gain)) zp = Math.max(zp, sinkFor(M, p, smp.gain));
        }
        l.pos[1] = smp.h0 - zp;
        this._seat(l);
        l.support.zp = zp;
        l.support.h0 = smp.h0;
        l.support.contact = true;
        l.support.depth = zp;
        l.support.crustBroken = zp > 0.004;
        l.support.matName = M.name;
        l.planted = 1;
        st.load = st.peak = load;
        if (zp > 1e-4) g.stamp(l.pos[0], l.pos[2], l.pos[1], l.halfLen, l.halfWid, l.support.ax, l.support.az, 0.15);
        extra += zp - st.depth;
        cnt++;
      } else {
        l.pos[1] = Math.max(fl, l.pos[1]);
        if (r[7] <= 0.02) this._fold(l, 1);
      }
      st.y0 = l.pos[1];
      st.sink0 = Math.max(0, smp.h0 - l.pos[1]);
      st.dur = this._dur(l, l.planted ? 0 : 1);
    }
    this.s.expect = cnt ? Math.max(0, extra / cnt) + this.nominalSink : this.nominalSink;
    if (cnt && !kin) {
      this.s.drop = Math.min(
        (this.sinkFollow * extra) / cnt,
        this.hullClear < 1e8 ? Math.max(0, r[1] - g.height(r[0], r[2]) - this.hullClear - 0.1 * this.L) : 1e9,
      );
      this.com[1] -= this.s.drop;
    }
    for (const h of this.hull)
      for (const p of h.points) {
        const a = mul(this.R, p.p[0], p.p[1], p.p[2], [0, 0, 0]),
          x = this.com[0] + a[0],
          y = this.com[1] + a[1] - p.r,
          z = this.com[2] + a[2];
        g.sample(x, z, smp);
        const s = p.sup;
        s.x = s.hx = x;
        s.z = s.hz = z;
        s.y = y;
        s.zp = 0;
        s.contact = false;
        s.fn = 0;
        if (!kin && y < smp.h0 && smp.mat.strength < 1e6 && this.world.on('ground.yield')) {
          s.zp = Math.min(smp.h0 - y, 0.93 * smp.mat.layer);
          s.contact = true;
          s.crustBroken = true;
        }
      }
    this._place(0);
    this._write(this.r0);
  }
  _dur(l, want) {
    const k = this._until(l.index, want);
    return k < 0 ? (want ? 0.2 : 0) : Math.max(0.03, k * this.gdt);
  }
  _seat(l) {
    const s = l.support,
      st = l.st;
    s.x = s.hx = st.ax = l.pos[0];
    s.y = l.pos[1];
    s.z = s.hz = st.az = l.pos[2];
    s.vx = s.vy = s.vz = 0;
    s.ax = Math.cos(l.heading);
    s.az = Math.sin(l.heading);
    s.fn = s.ftx = s.ftz = s.slip = s.util = s.zp = 0;
    s.contact = false;
    s.crustBroken = false;
    s.limit = 0;
    st.give = st.comp = st.adm = st.settle = st.peak = st.time = st.load = 0;
    st.ratio = st.gain = 1;
  }
  _hip(l) {
    mul(this.R, l.hip[0], l.hip[1], l.hip[2], l.hipW);
    l.hipW[0] += this.com[0];
    l.hipW[1] += this.com[1];
    l.hipW[2] += this.com[2];
  }
  _fold(l, a) {
    const o = mul(this.R, l.hip[0] - 0.1 * l.length, l.hip[1] - 0.4 * l.length, l.hip[2] * 1.1, this.tmp.u);
    for (let k = 0; k < 3; k++) l.pos[k] += (this.com[k] + o[k] - l.pos[k]) * a;
  }
  _pose() {
    const R = mat(this.q, this.R);
    this.heading = Math.atan2(R[6], R[0]);
    this.pitch = Math.asin(clamp(R[3], -1, 1));
    this.roll = Math.atan2(-R[5], R[4]);
  }
  _setW(x, y, z) {
    this.angVel[0] = x;
    this.angVel[1] = y;
    this.angVel[2] = z;
    const b = tmul(this.R, x, y, z, [0, 0, 0]),
      I = this.inertia;
    mul(this.R, b[0] * I[0], b[1] * I[1], b[2] * I[2], this.L3);
  }
  _Iw(src, s, o, inv) {
    const b = tmul(this.R, src[0] * s, src[1] * s, src[2] * s, this.tmp.u),
      I = this.inertia;
    return inv
      ? mul(this.R, b[0] / I[0], b[1] / I[1], b[2] / I[2], o)
      : mul(this.R, b[0] * I[0], b[1] * I[1], b[2] * I[2], o);
  }
  step(dt, t) {
    const T = this.tmp,
      m = this.mass,
      g = this.world.gravity,
      s = this.s;
    let sw = this.rPrev;
    this.rPrev = this.r0;
    this.r0 = this.r1;
    this.r1 = sw;
    this._sample(t + dt, this.ref, this.r1);
    if (this.lookahead) this._fillGrid(Math.floor(this.world.n / this.gEvery + 1e-9));
    const r = this.r0,
      rp = this.rPrev,
      r1 = this.r1,
      auth = r[7];
    const v = T.v,
      a = T.a,
      ff = this.feedforward,
      amax = 12 * Math.max(g, 1);
    for (let k = 0; k < 3; k++) {
      v[k] = (r[k] - rp[k]) / dt;
      const v1 = (r1[k] - r[k]) / dt;
      a[k] = clamp((v1 - v[k]) / dt, -amax, amax) * ff;
    }
    qdiff(rp, 3, r, 3, T.wr);
    qdiff(r, 3, r1, 3, T.wr1);
    for (let k = 0; k < 3; k++) {
      T.wr[k] /= dt;
      T.wr1[k] = clamp((T.wr1[k] / dt - T.wr[k]) / dt, -400, 400) * ff;
    }
    if (this.ffWindow > 0) {
      const h = Math.max(this.ffWindow, dt),
        b0 = this._sample(t - h, this.ref, this._gb || (this._gb = new Float64Array(this.W1)));
      for (let k = 0; k < 3; k++) a[k] = b0[k];
      qdiff(b0, 3, r, 3, T.wr);
      this._sample(t + h, this.ref, b0);
      qdiff(r, 3, b0, 3, T.wr1);
      for (let k = 0; k < 3; k++) {
        const p0 = a[k],
          p1 = b0[k],
          acc = clamp((p1 - 2 * r[k] + p0) / (h * h), -amax, amax);
        v[k] = (p1 - p0) / (2 * h) - 0.5 * dt * acc;
        a[k] = acc * ff;
        const w0 = T.wr[k] / h,
          w1 = T.wr1[k] / h;
        T.wr[k] = 0.5 * (w0 + w1);
        T.wr1[k] = clamp((w1 - w0) / h, -400, 400) * ff;
      }
    }
    a[1] = Math.max(a[1], -g);
    const F = T.F;
    F.fill(0);
    this.helper.fill(0);
    this.helperTorque.fill(0);
    if (!this.world.on('body.weight')) return this._kinematic(dt);
    this._Iw(T.wr1, 1, T.tq);
    let live = 0,
      extra = 0,
      wsum = 0,
      need = -1e9;
    const ex = this.com[0] - r[0],
      ey = this.com[1] - r[1],
      ez = this.com[2] - r[2];
    for (const l of this.legs) {
      this._hip(l);
      l.force[0] = l.force[1] = l.force[2] = 0;
      this._schedule(l, dt, ex, ey, ez, auth);
      if (l.planted) {
        live++;
        const w = (0.2 * this.W) / this.n + l.st.load;
        extra += w * (l.support.h0 - l.pos[1] - l.st.depth);
        wsum += w;
        const dh = Math.hypot(l.pos[0] - l.hipW[0], l.pos[2] - l.hipW[2]),
          reach = Math.sqrt(Math.max(0, (l.length * 0.99) ** 2 - dh * dh));
        need = Math.max(need, r[1] + (l.hipW[1] - this.com[1]) - (l.pos[1] + reach));
      }
    }
    if (live) {
      s.nLive = live;
      if (s.air > 0.08) {
        const vin = Math.max(0, v[1] - this.vel[1]);
        s.land = vin > 0.3 ? 1 : 0;
        s.landW = clamp(Math.max(Math.sqrt(this.kTot / m), vin / (Math.E * 0.3 * this.L)), 6, 30);
      }
      s.air = 0;
      const ex2 = extra / wsum;
      let want = this.sinkFollow * ex2;
      if (want > 0 && this.hullClear < 1e8)
        want = Math.min(want, Math.max(0, r[1] - this.world.ground.height(r[0], r[2]) - this.hullClear - 0.1 * this.L));
      want = clamp(Math.max(want, Math.min(need, Math.max(0, ex2) * 1.2)), -0.5 * this.L, 0.8 * this.L);
      s.drop += (want - s.drop) * (1 - Math.exp(-dt / (need > want - 1e-9 && want > s.drop ? 0.05 : 0.12)));
    } else {
      s.air += dt;
      if (auth <= 0.02) s.drop += (0 - s.drop) * (1 - Math.exp(-dt / 0.3));
    }
    this._external(F);
    this._hull(F, dt, t, auth);
    let kpY = this.kp,
      kdY = this.kd;
    if (s.land > 0) {
      kpY += (s.landW ** 2 - kpY) * s.land;
      kdY += (1.8 * s.landW - kdY) * s.land;
      s.land = Math.max(0, s.land - dt / 0.5);
    }
    const D = this.desired,
      e = qdiff(this.q, 0, r, 3, T.e);
    const tx = r[0] + s.sx,
      ty = r[1] - s.drop,
      tz = r[2] + s.sz;
    const lim = 0.6 * this.L;
    const ratio = this.kp / Math.max(this.kd, 1e-6),
      vcap = this.o.catchUp ?? 0.6 * Math.sqrt(Math.max(g, 1) * this.L);
    let wx = ratio * (tx - this.com[0]),
      wz = ratio * (tz - this.com[2]);
    const wm = Math.hypot(wx, wz);
    let vc = vcap;
    if (s.idle && this.o.catchUp === undefined && this.o.restep !== false && this.footFollow > 0)
      vc *= 1 - 0.75 * smooth(0.1 * this.L, 0.3 * this.L, Math.hypot(ex, ez));
    if (wm > vc) {
      wx *= vc / wm;
      wz *= vc / wm;
    }
    const fb = T.fb;
    fb[0] = this.kd * (wx + v[0] - this.vel[0]);
    fb[2] = this.kd * (wz + v[2] - this.vel[2]);
    if (s.sparse > 0 && this.n > 2 && this.o.track?.pos === undefined && this.o.track?.w === undefined) {
      const q = 0.8 * smooth(0.2, 0.6, s.sparse),
        nx = -Math.sin(this.heading),
        nz = Math.cos(this.heading),
        cut = q * this.kd * (wx * nx + wz * nz);
      fb[0] -= cut * nx;
      fb[2] -= cut * nz;
    }
    const wy = clamp((kpY / Math.max(kdY, 1e-6)) * clamp(ty - this.com[1], -lim, lim), -4 * vcap, 3 * vcap);
    fb[1] = kdY * (wy + v[1] - this.vel[1]);
    const ax = a[0] + fb[0],
      ay = a[1] + fb[1],
      az = a[2] + fb[2];
    D[0] = m * ax - F[0];
    D[1] = m * (ay + g) * (s.land > 0 ? 1 : s.duty) - F[1];
    D[2] = m * az - F[2];
    for (let k = 0; k < 3; k++) e[k] = this.kr * clamp(e[k], -0.8, 0.8) + this.cr * (T.wr[k] - this.angVel[k]);
    const tau = this._Iw(e, 1, T.v0);
    for (let k = 0; k < 3; k++) D[3 + k] = T.tq[k] + tau[k] - F[3 + k];
    this._launch = 0;
    if (live && this.lookahead) this._takeoff(D);
    if (live) this._legs(F, D, dt, auth);
    else {
      this._swingDrag(F);
      s.sx *= Math.exp(-dt / 0.2);
      s.sz *= Math.exp(-dt / 0.2);
    }
    if (r[8] > 0 && this._immersed > 0) F[1] -= Math.min(1, r[8]) * this.W;
    for (let k = 0; k < 3; k++) this.external[k] = F[k];
    if (this.assist > 0) {
      const cap = this.assist * this.W,
        H = this.helper,
        Q = this.helperTorque;
      let share = this.assist,
        tcap = cap * this.scale;
      if (live && auth > 0.02) {
        H[0] = m * ax - F[0];
        H[1] = m * (ay + g) * s.duty - F[1];
        H[2] = m * az - F[2];
      } else if (this._touch > 0 || auth > 0.02) {
        const on = this._touch > 0,
          c = on ? 0.5 : 0.25;
        for (let k = 0; k < 3; k++)
          H[k] =
            c *
            m *
            (this.kp * (r[k] - (k === 1 ? s.drop * auth : 0) - this.com[k]) + 1.4 * this.kd * (v[k] - this.vel[k]));
        if (on) {
          share = 1;
          tcap = this.assist * 2 * this.W * this.L;
        }
      }
      const mag = Math.hypot(H[0], H[1], H[2]),
        q = mag * share > cap ? cap / mag : share;
      let tm = 0;
      for (let i = 0; i < 3; i++) {
        Q[i] = share * (T.tq[i] + tau[i] - F[3 + i]);
        tm += Q[i] * Q[i];
      }
      tm = Math.sqrt(tm);
      const qt = tm > tcap ? tcap / tm : 1;
      for (let i = 0; i < 3; i++) {
        H[i] *= q;
        Q[i] *= qt;
        F[i] += H[i];
        F[3 + i] += Q[i];
      }
    }
    this._integrate(F, dt);
    for (const l of this.legs) this._hip(l);
    this._place(dt);
    this._write(this.r1);
  }
  _integrate(F, dt) {
    const m = this.mass,
      g = this.world.gravity,
      c = this.com,
      v = this.vel;
    let pw = 0;
    const Lw = this._lg,
      Hw = this._hw;
    let ph = 0;
    for (let k = 0; k < 3; k++) {
      const dv = (F[k] / m - (k === 1 ? g : 0)) * dt,
        vm = v[k] + 0.5 * dv;
      pw += Lw[k] * vm * dt;
      ph += Hw[k] * vm * dt;
      v[k] += dv;
      Lw[k] = Hw[k] = 0;
    }
    this.s.work += pw;
    if (pw < 0) this.s.absorbed -= pw;
    if (ph < 0) this.s.hullAbsorbed -= ph;
    this.s.hullWork += ph;
    c[0] += v[0] * dt;
    c[1] += v[1] * dt;
    c[2] += v[2] * dt;
    this.torque[0] = F[3];
    this.torque[1] = F[4];
    this.torque[2] = F[5];
    const L = this.L3;
    L[0] += F[3] * dt;
    L[1] += F[4] * dt;
    L[2] += F[5] * dt;
    const w = this._Iw(L, 1, this.angVel, true);
    qint(this.q, w[0], w[1], w[2], dt);
    this._pose();
    this._Iw(L, 1, this.angVel, true);
  }
  static push(F, rx, ry, rz, fx, fy, fz) {
    F[0] += fx;
    F[1] += fy;
    F[2] += fz;
    F[3] += ry * fz - rz * fy;
    F[4] += rz * fx - rx * fz;
    F[5] += rx * fy - ry * fx;
  }
  _add(F, x, y, z, fx, fy, fz) {
    Body.push(F, x - this.com[0], y - this.com[1], z - this.com[2], fx, fy, fz);
  }
  _external(F) {
    for (const c of this.colliders) {
      const f = c.load;
      if (f[0] === 0 && f[1] === 0 && f[2] === 0) continue;
      const u = c.loadU;
      this._add(
        F,
        c.a[0] + (c.b[0] - c.a[0]) * u,
        c.a[1] + (c.b[1] - c.a[1]) * u,
        c.a[2] + (c.b[2] - c.a[2]) * u,
        f[0],
        f[1],
        f[2],
      );
    }
    const x = this.extForce;
    if (x) {
      F[0] += x[0];
      F[1] += x[1];
      F[2] += x[2];
    }
  }
  _takeoff(D) {
    const gi = this.s.gi,
      g = this.world.gravity;
    let j = -1;
    for (let k = 0; k < this.gN - 2; k++) {
      if (this.gridO[this._slot(gi + k) * 6 + 4] === 0) {
        j = k;
        break;
      }
    }
    if (j < 0) return;
    const left = (gi + j) * this.gdt - (this.world.t - this.world.t0);
    let e = j;
    while (e < this.gN - 1 && this.gridO[this._slot(gi + e) * 6 + 4] === 0) e++;
    if ((e - j) * this.gdt < 0.28 || left > 0.25) return;
    const W = 4 + this.n;
    for (let k = j + 2; k < e - 1; k++) {
      const Y = (q) => this.grid[this._slot(gi + q) * W + 1],
        sl = this._slot(gi + k);
      if (this.grid[sl * W + 3] <= 0.02 && (Y(k + 1) - 2 * Y(k) + Y(k - 1)) / (this.gdt * this.gdt) > 0.5 * g) {
        e = Math.max(j + 2, k - 1);
        break;
      }
    }
    const tau = Math.max(left, 0.04);
    const o = this.tmp;
    const blend = smooth(0.25, 0.1, left);
    this._launch = blend;
    for (let k = 0; k < 3; k++) {
      const dv = o.v[k] - this.vel[k],
        dp = clamp(this.r0[k] - (k === 1 ? this.s.drop : 0) - this.com[k], -0.3 * this.L, 0.3 * this.L);
      const corr = clamp((dv + dp / Math.max((e - j) * this.gdt, 0.2)) / Math.max(tau, 0.06), -3 * g, 3 * g);
      D[k] += this.mass * blend * (corr - o.fb[k]);
    }
    if (e < this.gN - 1) {
      const C = this._slot(gi + e),
        T = (e - j) * this.gdt;
      const tot = qdiff(this.q, 0, this.gridO, C * 6, [0, 0, 0]),
        al = [0, 0, 0];
      for (let k = 0; k < 3; k++)
        al[k] = clamp((tot[k] / (T + 0.5 * tau) - this.angVel[k]) / Math.max(tau, 0.04), -300, 300);
      const tq2 = this._Iw(al, 1, [0, 0, 0]);
      for (let k = 0; k < 3; k++) D[3 + k] += blend * (tq2[k] - D[3 + k]);
    }
  }
  _schedule(l, dt, ex, ey, ez, auth) {
    const k = HEAD + PER * l.index,
      r = this.r0,
      st = l.st,
      p = l.pos,
      S = l.support,
      g = this.world.ground;
    let want = r[k + 3] && auth > 0.02 ? 1 : 0;
    st.time += dt;
    const hx = l.hipW[0],
      hy = l.hipW[1],
      hz = l.hipW[2];
    if (l.planted) {
      const d = Math.hypot(p[0] - hx, p[1] - hy, p[2] - hz);
      const re =
        want &&
        st.total === 0 &&
        this.o.restep !== false &&
        this.n > 2 &&
        (this.pairs
          ? this._repair(l, ex, ez)
          : st.time > 0.25 &&
            !this.legs.some((q) => !q.planted) &&
            Math.hypot(p[0] - r[k] - ex * this.footFollow, p[2] - r[k + 2] - ez * this.footFollow) > 0.35 * l.length);
      if (!want && auth > 0.02 && this.contactGap > 0 && this.lookahead) {
        const j = this._until(l.index, 1),
          tol = Math.max(0.02, 0.06 * l.length);
        if (j > 0 && j * this.gdt <= this.contactGap && Math.hypot(r[k] - st.rx, r[k + 2] - st.rz) < tol) {
          const sl = this._sample(
            this.world.t0 + (this.s.gi + j) * this.gdt,
            this.ref,
            this._gb || (this._gb = new Float64Array(this.W1)),
          );
          if (Math.hypot(sl[k] - st.rx, sl[k + 2] - st.rz) < tol) want = 1;
        }
      } else if (want) {
        st.rx = r[k];
        st.rz = r[k + 2];
      }
      if (!want || re || d > l.length * 1.04) {
        this._emit('liftoff', l);
        l.planted = 0;
        st.go = 0;
        st.old = st.time;
        st.time = 0;
        st.y0 = p[1];
        st.ox = p[0] - (r[k] + ex * this.footFollow);
        st.oz = p[2] - (r[k + 2] + ez * this.footFollow);
        st.sink0 = Math.max(0, S.h0 - p[1]);
        if (st.old > 0.05) {
          const kn = clamp(Math.sqrt(st.peak / (this.W / this.n)), 0.7, 1.8);
          this.s.expect += (S.zp / kn - this.s.expect) * (this.o.learn ?? 0.3);
        }
        st.dur = re ? 0.12 : this._dur(l, 1);
        st.re = re ? 1 : 0;
        S.contact = false;
        S.fn = S.ftx = S.ftz = S.slip = S.util = 0;
        S.vx = S.vy = S.vz = 0;
        l.collider.contact = null;
      } else return;
    }
    const ff = this.footFollow;
    l.collider.contact = null;
    if (auth <= 0.02) {
      this._fold(l, 1 - Math.exp(-dt / 0.06));
      st.ox = p[0] - (r[k] + ex * ff);
      st.oz = p[2] - (r[k + 2] + ez * ff);
      st.y0 = p[1];
      st.sink0 = 0;
      st.time = 0;
      st.dur = 0.12;
      return;
    }
    l.heading = r[k + 4];
    const pairing = st.re && this.pairs;
    if (st.re) {
      if (!want || st.time > st.dur) st.re = 0;
      else want = 0;
    }
    const u = clamp(st.time / Math.max(st.dur, 0.03), 0, 1),
      fade = 1 - smooth(0, 0.8, u);
    const vv = this.tmp.v,
      bal =
        (this.o.stepGain ?? (this.n <= 2 ? 1.6 : 1) * Math.sqrt((0.8 * this.L) / Math.max(this.world.gravity, 1))) *
        (pairing ? 1.3 : 1),
      bl = 0.35 * l.length,
      pg = pairing ? 0 : (this.o.placeGain ?? (this.n <= 2 || (st.dur < 0.35 && !st.re && this.lookahead) ? 0.5 : 0.2));
    let x = r[k] + ex * ff + clamp(bal * (this.vel[0] - vv[0]) + pg * ex, -bl, bl) + st.ox * fade,
      z = r[k + 2] + ez * ff + clamp(bal * (this.vel[2] - vv[2]) + pg * ez, -bl, bl) + st.oz * fade;
    if (want) {
      x -= st.ox * fade;
      z -= st.oz * fade;
    } else if (st.sink0 > 0.01 && this.o.swing !== 'plough') {
      const hold = (1 - smooth(0.05, 0.45, u)) * smooth(0.01, 0.05, st.sink0);
      x += (st.ax - x) * hold;
      z += (st.az - z) * hold;
    }
    const smp = this.tmp.smp;
    let fl = this._floor(x, z, smp);
    const h0 = smp.h0,
      soft = this.world.on('ground.yield') && smp.mat.strength < 1e6;
    const clr = Math.max(0, r[k + 1] - (h0 - this.nominalSink));
    const air = this.s.air > 0 ? smooth(0.1, 0.6, clr / this.L) * ey : 0;
    const clearMax = (this.o.clearMax ?? this.P.clearMax) * l.length,
      made = this.o.swing === 'plough' ? 0 : Math.min(st.sink0, Math.max(this.nominalSink, clearMax));
    const left = Math.max(0, st.sink0 - made) * (this.o.swing === 'plough' ? 1 : 1 - smooth(0.6, 1, u));
    const base = h0 - left;
    const arc =
      Math.sin(Math.PI * Math.pow(u, 0.8)) *
      ((soft ? (this.o.clearance ?? 0.3 * Math.max(0, made - this.nominalSink)) : 0) + (st.re ? 0.12 * l.length : 0));
    let y = base + clr + air + arc;
    const blend = smooth(0, 0.4, u);
    y = st.y0 + (y - st.y0) * blend;
    if (want) {
      let cx = x,
        cz = z;
      const dv = hy - fl,
        firm = !this.world.on('ground.yield') || smp.mat.strength >= 1e6;
      const deep = firm ? 0 : Math.max(0, this.s.expect - (smp.h0 - fl)),
        dvd = Math.max(0, dv + deep);
      const dh = Math.hypot(x - hx, z - hz),
        rmax = Math.sqrt(Math.max(0, (0.95 * l.length) ** 2 - dvd * dvd));
      if (dh > rmax && dvd < 0.95 * l.length && Math.hypot(dh, dvd) > l.length) {
        const q = rmax / dh;
        cx = hx + (x - hx) * q;
        cz = hz + (z - hz) * q;
        fl = this._floor(cx, cz, smp);
      }
      const seat = soft ? Math.min(fl, Math.max(p[1], fl - 0.02)) : fl;
      if (Math.hypot(cx - hx, seat - (firm ? 0 : 0.5 * deep) - hy, cz - hz) <= l.length) {
        const vin = Math.max(0, -this.vel[1]);
        p[0] = cx;
        p[1] = seat + 1e-5;
        p[2] = cz;
        this._seat(l);
        S.h0 = smp.h0;
        S.zp = firm ? 0 : smp.h0 - seat;
        if (S.zp > 0 && !(g.nx && g.idx(cx, cz) >= 0)) S.contact = true;
        S.crustBroken = S.zp > 0.004;
        S.matName = firm ? 'earth' : smp.mat.name;
        l.planted = 1;
        st.depth = Math.max(0, smp.h0 - r[k + 1]);
        st.rx = r[k];
        st.rz = r[k + 2];
        st.total = st.dur = this._dur(l, 0);
        st.vprev = vin;
        st.fresh = 1;
        return;
      }
      y = Math.max(fl, Math.min(y, p[1]));
    }
    const floorS = soft ? Math.min(fl, smp.h0 - 0.8 * smp.mat.layer) : fl - 0.002;
    let dx = x - hx,
      dy = y - hy,
      dz = z - hz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > l.length) {
      const q = l.length / d;
      x = hx + dx * q;
      y = hy + dy * q;
      z = hz + dz * q;
    }
    if (y < floorS) y = soft ? floorS : Math.min(floorS, p[1] + 0.01);
    const vx = (x - p[0]) / dt,
      vy = (y - p[1]) / dt,
      vz = (z - p[2]) / dt;
    p[0] = x;
    p[1] = y;
    p[2] = z;
    if (soft && y < h0 - 1e-3 && !want) {
      const f = this.tmp.out,
        hs = Math.hypot(vx, vz);
      if (hs > 1e-4 || vy > 0) {
        const ah = hs > 1e-4 ? S.radius / hs : 0,
          cap = Math.min(l.maxForce, this.P.ploughCap * this.W),
          gate =
            smooth(0.02, 0.2, hs) *
            smooth(0.8, 2.5, Math.hypot(x - st.ax, z - st.az) / S.radius) *
            (this.o.plough ?? 1);
        immersion(
          g,
          x + vx * ah,
          y + l.footR,
          z + vz * ah,
          l.footR,
          2 * (l.halfLen - l.halfWid) + l.halfWid,
          vx,
          Math.max(vy, 0),
          vz,
          f,
          this.mass / this.n,
          dt,
        );
        l.force[0] = clamp(f[0], -cap, cap) * gate;
        l.force[2] = clamp(f[2], -cap, cap) * gate;
        l.force[1] = vy > 0 ? clamp(f[1], -cap, 0) : 0;
        if (l.force[0] || l.force[1] || l.force[2])
          l.collider.contact = contactRecord({
            collider: l.collider.name,
            material: smp.mat.name,
            pos: [x, y, z],
            force: l.force.slice(),
            area: l.area,
            sink: Math.max(0, h0 - g.surface(x, z)),
            limit: Math.hypot(...l.force),
            ploughing: true,
          });
        if (hs > 0.05 && g.nx && this.world.n % 4 === 0 && y < g.surface(x, z) - 0.002)
          g.stamp(x, z, y, S.radius, S.radius, 1, 0, 0.5);
      }
    }
  }
  _repair(l, ex, ez) {
    if (l.st.go) return true;
    if (l.st.time < 0.15 || this.r0[7] < 0.5) return false;
    for (const q of this.legs) if (!q.planted || q.st.total !== 0 || q.st.go || q.st.time < 0.06) return false;
    const r = this.r0,
      off = (q) => {
        const k = HEAD + PER * q.index;
        return Math.hypot(q.pos[0] - r[k] - ex * this.footFollow, q.pos[2] - r[k + 2] - ez * this.footFollow);
      };
    const d = off(l) + off(this.pairs[l.index]);
    if (d < 0.25 * l.length) return false;
    for (const q of this.legs)
      if (q !== l && q !== this.pairs[l.index] && off(q) + off(this.pairs[q.index]) > d) return false;
    this.pairs[l.index].st.go = 1;
    return true;
  }
  _emit(type, l, f = 0, vin = 0) {
    const c = l.collider.name,
      pos = [l.pos[0], l.pos[1], l.pos[2]];
    if (type === 'impact')
      this.world.emit({
        type,
        collider: c,
        pos,
        vel: [this.vel[0], this.vel[1], this.vel[2]],
        energy: 0.5 * (this.mass / Math.max(1, this.n / 2)) * vin * vin,
        mass: this.mass / Math.max(1, this.n / 2),
        radius: l.support.radius,
      });
    else this.world.emit({ type, collider: c, pos, vel: [this.vel[0], this.vel[1], this.vel[2]], force: f });
  }
  _alloc(D, na) {
    const { H, b, arm, f, wt, res, fixed } = this.tmp,
      sc = ((this.o.attWeight ?? 2) * (1 + (this._launch || 0))) / this.scale,
      hw = this.o.horWeight ?? 0.7;
    let ws = 0;
    for (let i = 0; i < na; i++) ws += wt[i];
    for (let i = 0; i < na; i++) {
      const q = wt[i] / ws,
        o = 3 * i;
      fixed[i] = 0;
      f[o] = f[o + 2] = 0;
      f[o + 1] = Math.max(0, D[1]) * q;
    }
    const lo = 0.8 * (this._loose || 0),
      c = Math.cos(this.heading),
      sn = Math.sin(this.heading),
      keep = 1 - lo;
    const sxw = sc * Math.hypot(c, sn * keep),
      szw = sc * Math.hypot(sn, c * keep);
    const wsc = this.tmp.wsc;
    wsc[0] = wsc[2] = hw;
    wsc[1] = 1;
    wsc[3] = sxw;
    wsc[4] = sc * 0.6;
    wsc[5] = szw;
    const reg = this.o.reg ?? 0.005;
    for (let it = 0; it < 4; it++) {
      H.fill(0);
      for (let k = 0; k < 6; k++) {
        b[k] = D[k];
        H[k * 7] = reg;
      }
      for (let i = 0; i < na; i++) {
        const o = 3 * i,
          rx = arm[o],
          ry = arm[o + 1],
          rz = arm[o + 2],
          q = (wt[i] / ws) * na;
        Body.push(b, rx, ry, rz, -f[o], -f[o + 1], -f[o + 2]);
        this._col6(H, rx, ry, rz, q, wsc, fixed[i]);
      }
      for (let k = 0; k < 6; k++) b[k] *= wsc[k];
      solve6(H, b);
      for (let k = 0; k < 6; k++) b[k] *= wsc[k];
      let changed = false;
      for (let i = 0; i < na; i++) {
        const o = 3 * i,
          rx = arm[o],
          ry = arm[o + 1],
          rz = arm[o + 2],
          q = (wt[i] / ws) * na;
        const gx = b[0] + b[4] * rz - b[5] * ry,
          gy = b[1] + b[5] * rx - b[3] * rz,
          gz = b[2] + b[3] * ry - b[4] * rx;
        f[o] += q * gx;
        f[o + 2] += q * gz;
        if (!fixed[i]) {
          f[o + 1] += q * gy;
          const c = clamp(f[o + 1], 0, this.tmp.cap[i]);
          if (c !== f[o + 1]) {
            f[o + 1] = c;
            fixed[i] = 1;
            changed = true;
          }
        }
        if (this._cone(i)) changed = true;
      }
      if (!changed) break;
    }
    for (let k = 0; k < 6; k++) res[k] = D[k];
    let sx = 0,
      sy = 0,
      sz = 0;
    for (let i = 0; i < na; i++) {
      sx += f[3 * i];
      sy += f[3 * i + 1];
      sz += f[3 * i + 2];
    }
    if (sy > 1e-9)
      for (let i = 0; i < na; i++) {
        const q = f[3 * i + 1] / sy;
        f[3 * i] += 0.8 * (sx * q - f[3 * i]);
        f[3 * i + 2] += 0.8 * (sz * q - f[3 * i + 2]);
        this._cone(i);
      }
    for (let i = 0; i < na; i++)
      Body.push(res, arm[3 * i], arm[3 * i + 1], arm[3 * i + 2], -f[3 * i], -f[3 * i + 1], -f[3 * i + 2]);
    const h2 = hw * hw,
      y2 = 0.36 * sc * sc,
      x2 = sxw * sxw,
      z2 = szw * szw;
    for (let it = 0; it < 10; it++)
      for (let i = 0; i < na; i++) {
        const o = 3 * i,
          rx = arm[o],
          ry = arm[o + 1],
          rz = arm[o + 2];
        const ox = f[o],
          oy = f[o + 1],
          oz = f[o + 2];
        f[o] += (0.7 * (h2 * res[0] + (y2 * res[4] * rz - z2 * res[5] * ry))) / (h2 + y2 * rz * rz + z2 * ry * ry);
        f[o + 1] = clamp(
          oy + (0.7 * (res[1] + z2 * res[5] * rx - x2 * res[3] * rz)) / (1 + z2 * rx * rx + x2 * rz * rz),
          0,
          this.tmp.cap[i],
        );
        f[o + 2] += (0.7 * (h2 * res[2] + (x2 * res[3] * ry - y2 * res[4] * rx))) / (h2 + x2 * ry * ry + y2 * rx * rx);
        this._cone(i);
        Body.push(res, rx, ry, rz, ox - f[o], oy - f[o + 1], oz - f[o + 2]);
      }
    return res;
  }
  _col6(H, rx, ry, rz, q, w, skipY) {
    const C = this._C || (this._C = new Float64Array(6));
    for (let d = 0; d < 3; d++) {
      if (d === 1 && skipY) continue;
      C.fill(0);
      C[d] = w[d];
      if (d === 0) {
        C[4] = rz * w[4];
        C[5] = -ry * w[5];
      } else if (d === 1) {
        C[3] = -rz * w[3];
        C[5] = rx * w[5];
      } else {
        C[3] = ry * w[3];
        C[4] = -rx * w[4];
      }
      for (let i = 0; i < 6; i++) if (C[i] !== 0) for (let j = 0; j <= i; j++) H[i * 6 + j] += q * C[i] * C[j];
    }
  }
  _cone(i) {
    const { f, mu } = this.tmp,
      o = 3 * i,
      lim = mu[i] * f[o + 1],
      h = Math.sqrt(f[o] * f[o] + f[o + 2] * f[o + 2]);
    if (h > lim) {
      const q = lim / h;
      f[o] *= q;
      f[o + 2] *= q;
      return true;
    }
    return false;
  }
  _legs(F, D, dt, auth) {
    const T = this.tmp,
      g = this.world.ground,
      P = this.P,
      grip = this.world.on('ground.grip');
    this._swingDrag(F);
    let na = 0;
    const Dw = T.Dw || (T.Dw = new Float64Array(6));
    Dw.set(D);
    Dw[1] = clamp(Dw[1], 0, this.P.strength * this.W);
    const hm = Math.hypot(Dw[0], Dw[2]),
      hc = Math.max(0.05 * this.W, 0.8 * Dw[1]);
    if (hm > hc) {
      Dw[0] *= hc / hm;
      Dw[2] *= hc / hm;
    }
    for (const l of this.legs) {
      if (!l.planted) continue;
      const S = l.support,
        st = l.st,
        o = 3 * na,
        i = na;
      T.act[i] = l.index;
      T.arm[o] = l.pos[0] - this.com[0];
      T.arm[o + 1] = l.pos[1] - this.com[1];
      T.arm[o + 2] = l.pos[2] - this.com[2];
      let w = l.share;
      if (st.total > 0) {
        const u = clamp(st.time / st.total, 0, 1);
        w *= 0.5 + Math.sin(Math.PI * u);
      }
      T.wt[i] = w * (1 - 0.5 * st.comp) * (1 - 0.6 * st.settle);
      const d = Math.hypot(l.pos[0] - l.hipW[0], l.pos[1] - l.hipW[1], l.pos[2] - l.hipW[2]);
      T.cap[i] = l.maxForce * auth * (1 - smooth(l.length, l.length * 1.04, d));
      if (st.adm > 0) T.cap[i] = Math.min(T.cap[i], st.adm);
      if (!grip) {
        T.mu[i] = 10;
      } else {
        const sensed = S.fn > 1e-6 && S.limit > 0 ? S.limit / S.fn : this.assumedMu;
        T.mu[i] =
          this.caution !== undefined
            ? Math.min(1.5, sensed) * this.caution
            : Math.max(this.assumedMu, Math.min(1.2, 0.95 * sensed));
      }
      na++;
    }
    this._loose = 0;
    if (this.n > 2 && na) {
      const c = Math.cos(this.heading),
        sn = Math.sin(this.heading);
      let lo = 1e9,
        hi = -1e9,
        dyn = 1;
      for (let i = 0; i < na; i++) {
        const st = this.legs[T.act[i]].st,
          u = T.arm[3 * i] * c + T.arm[3 * i + 2] * sn;
        lo = Math.min(lo, u);
        hi = Math.max(hi, u);
        dyn = Math.min(dyn, st.total > 0 ? 1 - smooth(0.12, 0.2, st.total) : 0);
      }
      if (!this._launch) this._loose = dyn * smooth(0, 0.15 * this.L, Math.max(lo, -hi));
    }
    if (na && Dw[1] > 0.1 * this.W && this.o.feasible !== false && this._loose < 0.5) {
      const c = Math.cos(this.heading),
        sn = Math.sin(this.heading);
      let u0 = 1e9,
        u1 = -1e9,
        w0 = 1e9,
        w1 = -1e9,
        h = 0;
      for (let i = 0; i < na; i++) {
        const l = this.legs[T.act[i]],
          x = T.arm[3 * i],
          z = T.arm[3 * i + 2],
          u = x * c + z * sn,
          w = -x * sn + z * c;
        u0 = Math.min(u0, u - 0.6 * l.halfLen);
        u1 = Math.max(u1, u + 0.6 * l.halfLen);
        const mw = this._travel(l);
        w0 = Math.min(w0, w - mw);
        w1 = Math.max(w1, w + mw);
        h -= T.arm[3 * i + 1] / na;
      }
      h = Math.max(h, 0.05 * this.L);
      const fy = Dw[1],
        tc = -Dw[3] * sn + Dw[5] * c,
        ta = Dw[3] * c + Dw[5] * sn;
      const fu = clamp(Dw[0] * c + Dw[2] * sn, (tc - u1 * fy) / h, (tc - u0 * fy) / h);
      const fw = clamp(-Dw[0] * sn + Dw[2] * c, (-ta - w1 * fy) / h, (-ta - w0 * fy) / h);
      Dw[0] = fu * c - fw * sn;
      Dw[2] = fu * sn + fw * c;
      const h2 = Math.hypot(Dw[0], Dw[2]);
      if (h2 > hc) {
        Dw[0] *= hc / h2;
        Dw[2] *= hc / h2;
      }
    }
    let travel = 0;
    if (na && na <= 2 && Dw[1] > 0.1 * this.W && this._loose < 0.5 && !this._launch) {
      const c = Math.cos(this.heading),
        sn = Math.sin(this.heading),
        R0 = T.arm;
      let h = 0,
        mw = 0;
      for (let i = 0; i < na; i++) {
        h -= R0[3 * i + 1] / na;
        mw += this._travel(this.legs[T.act[i]]) / na;
      }
      h = Math.max(h, 0.05 * this.L);
      const fy = Dw[1],
        need = (-(Dw[3] * c + Dw[5] * sn) - h * (-Dw[0] * sn + Dw[2] * c)) / fy;
      let have = -R0[0] * sn + R0[2] * c;
      if (na === 2) {
        const u0 = R0[0] * c + R0[2] * sn,
          du = R0[3] * c + R0[5] * sn - u0,
          dv = -R0[3] * sn + R0[5] * c - have;
        const un = (-Dw[3] * sn + Dw[5] * c - h * (Dw[0] * c + Dw[2] * sn)) / fy;
        have +=
          dv *
          clamp(Math.abs(du) > 0.25 * this.L ? (un - u0) / du : Math.abs(dv) > 1e-6 ? (need - have) / dv : 0, 0, 1);
      }
      if (mw > 0) travel = clamp((need - have) / mw, -1, 1);
      for (let i = 0; i < na; i++) {
        const q = travel * this._travel(this.legs[T.act[i]]);
        R0[3 * i] -= q * sn;
        R0[3 * i + 2] += q * c;
      }
    }
    const res = this._alloc(Dw, na);
    this._shift(res, Dw, dt);
    let fsum = 0;
    for (let i = 0; i < na; i++) fsum += T.f[3 * i + 1];
    const decay = Math.exp(-dt / P.yieldRecover);
    const fxw = Math.cos(this.heading),
      fzw = Math.sin(this.heading);
    for (let i = 0; i < na; i++) {
      const l = this.legs[T.act[i]],
        S = l.support,
        st = l.st,
        o = 3 * i;
      let dx = T.f[o],
        dy = T.f[o + 1],
        dz = T.f[o + 2];
      l.demand[0] = dx;
      l.demand[1] = dy;
      l.demand[2] = dz;
      if (this.areaFor) {
        const A = this.areaFor(l, st.load);
        if (A > 0 && A !== l.area) {
          l.area = S.area = A;
          S.radius = Math.sqrt(A / Math.PI);
        }
      }
      const share = this.W / this.n,
        kexp = Math.sqrt(Math.max(0.25, dy / share));
      const expect = Math.max(this.s.expect * Math.min(1.8, kexp), st.depth);
      const aa = expect > 0.003 ? 1 - smooth(expect - 0.004, expect + 0.006, S.zp) : 0;
      const kk = l.stiffness * P.yieldStiffness;
      const surpr = 1 - smooth(0.15, 0.4, st.time);
      const loss = Math.min(P.yieldLoss * dy, kk * st.give),
        fy0 = dy - loss,
        fy = Math.min(Math.max(fy0, l.maxForce), fy0 / clamp(st.gain, 0.6, 1));
      const vs = (this.o.giveSpeed ?? P.giveSpeed) * (1 - aa) + (this.o.plungeSpeed ?? P.plungeSpeed) * aa;
      const c = Math.max(1e-3, Math.max(fy0, 0.3 * share) / (vs * (2 - surpr)));
      const range = P.slipRange * l.length,
        off = Math.hypot(S.x - st.ax, S.z - st.az);
      const att = 1 - smooth(0.5 * range, 1.5 * range, off);
      const kt = !grip ? 1 : dy > 1e-9 ? Math.min(fy0 / dy, st.ratio < 0.97 ? st.ratio : 1) : 0,
        tx = dx * kt * att,
        tz = dz * kt * att;
      const ux = this.vel[0] * (1 - att),
        uz = this.vel[2] * (1 - att);
      const z0 = S.zp,
        yb = S.y,
        M = c * dt;
      let gx = 0,
        gy = 0,
        gz = 0;
      if (fy > 1e-6) {
        g.matAt(S.x, S.z, this.tmp.smp);
        const Gm = this.world.on('ground.yield') ? this.tmp.smp.mat : this.earth;
        const kel = Gm.stiffness * S.area,
          cd = 2 * Gm.damping * Math.sqrt(kel * M),
          ask = fy;
        const el = clamp(
          (kel * (S.h0 - S.zp - S.y) - ask * (1 + cd / c + (dt * kel) / c)) / (cd + dt * kel) + ask / c,
          -2,
          0.5,
        );
        S.vx = ux - tx / c;
        S.vy = el - ask / c;
        S.vz = uz - tz / c;
        S.solve(g, M, 0, 0, 0, dt);
        gx = S.ftx;
        gy = S.fn;
        gz = S.ftz;
        const top = S.h0 - S.zp;
        if (S.y > top) S.y = Math.min(S.y, Math.max(top, yb));
      } else {
        S.fn = S.ftx = S.ftz = S.slip = S.util = S.work = 0;
        S.vx = S.vy = S.vz = 0;
        S.justBroke = false;
      }
      const dzp = Math.max(0, S.zp - z0);
      const give = dzp * (1 - 0.85 * aa) * surpr;
      st.give = Math.min(0.6 * l.length, (st.give + give) * decay);
      st.ratio = dy > 1e-6 ? clamp(gy / dy, 0, 1) : 1;
      st.gain = fy > 0.05 * share && dzp > 0 ? 0.5 * st.gain + 0.5 * clamp(gy / fy, 0.3, 1) : 1;
      st.comp = clamp(st.comp + (st.give > 0.004 ? dt : -dt) / P.reflex, 0, 1);
      st.settle = aa * (1 - st.ratio);
      st.load += (gy - st.load) * (1 - Math.exp(-dt / 0.03));
      st.peak = Math.max(st.peak, gy);
      const flowing = dzp > 4e-5 || (fy > 1e-6 && gy < 0.9 * fy);
      st.adm =
        flowing && surpr < 0.5
          ? 1.15 * gy + 0.3 * share + loss
          : st.adm > 0 && st.adm < l.maxForce
            ? st.adm * 1.1 + 0.1 * share
            : 0;
      l.pos[0] = S.x;
      l.pos[1] = S.y;
      l.pos[2] = S.z;
      l.force[0] = gx;
      l.force[1] = gy;
      l.force[2] = gz;
      if (st.fresh) {
        st.fresh = 0;
        this._emit('touchdown', l, gy);
        if (st.vprev > P.impactSpeed) this._emit('impact', l, gy, st.vprev);
      }
      if (S.justBroke) {
        this.world.emit({
          type: 'break',
          collider: l.collider.name,
          pos: [S.x, S.h0, S.z],
          radius: S.radius,
          pressure: fy / S.area,
        });
      }
      Body.push(F, T.arm[o], T.arm[o + 1], T.arm[o + 2], gx, gy, gz);
      this.s.groundWork += S.work;
      if (fsum > 1e-6) {
        const q = T.f[o + 1] / fsum;
        let ma = (res[3] * fxw + res[5] * fzw) * q,
          mc = (-res[3] * fzw + res[5] * fxw) * q;
        const mt = this._travel(l) * gy;
        ma = clamp(ma, (travel - 1) * mt, (travel + 1) * mt);
        F[3] += ma * fxw - mc * fzw;
        F[5] += ma * fzw + mc * fxw;
      }
      this._lg[0] += gx;
      this._lg[1] += gy;
      this._lg[2] += gz;
      l.collider.contact = supportRecord(l.collider, S);
    }
  }
  _travel(l) {
    return 0.8 * l.halfWid + this.stanceMargin;
  }
  _swingDrag(F) {
    for (const l of this.legs)
      if (!l.planted && (l.force[0] || l.force[1] || l.force[2]))
        this._add(F, l.pos[0], l.pos[1], l.pos[2], l.force[0], l.force[1], l.force[2]);
  }
  _shift(res, D, dt) {
    const s = this.s,
      gain = this.o.balance ?? 0.5;
    if (gain <= 0 || D[1] < 0.2 * this.W || this._loose > 0.2) return;
    const Fy = Math.max(D[1], 0.3 * this.W),
      cx = res[5] / Fy,
      cz = -res[3] / Fy,
      maxs = gain * 0.25 * this.L;
    s.sx = clamp((s.sx - 12 * dt * cx) * Math.exp(-dt / 1.0), -maxs, maxs);
    s.sz = clamp((s.sz - 12 * dt * cz) * Math.exp(-dt / 1.0), -maxs, maxs);
  }
  _hull(F, dt, t, auth) {
    const g = this.world.ground,
      m = this.mass,
      grav = this.world.gravity,
      T = this.tmp;
    let vx = this.vel[0] + (F[0] / m) * dt,
      vy = this.vel[1] + (F[1] / m - grav) * dt,
      vz = this.vel[2] + (F[2] / m) * dt;
    const L = T.Lh || (T.Lh = [0, 0, 0]),
      w = T.wh || (T.wh = [0, 0, 0]);
    L[0] = this.L3[0] + F[3] * dt;
    L[1] = this.L3[1] + F[4] * dt;
    L[2] = this.L3[2] + F[5] * dt;
    this._Iw(L, 1, w, true);
    let touch = 0;
    for (const h of this.hull) for (const p of h.points) if (p.st.on) touch++;
    this._immersed = 0;
    for (const h of this.hull) {
      h.force[0] = h.force[1] = h.force[2] = 0;
      h.immersed = 0;
      if (this.hullResistance) {
        const S = this.hstate;
        mul(this.R, h.a[0], h.a[1], h.a[2], S.a);
        mul(this.R, h.b[0], h.b[1], h.b[2], S.b);
        for (let k = 0; k < 3; k++) {
          S.arm[k] = 0.5 * (S.a[k] + S.b[k]);
          S.a[k] += this.com[k];
          S.b[k] += this.com[k];
          S.pos[k] = this.com[k] + S.arm[k];
        }
        const r = S.arm,
          W = this.angVel;
        S.vel[0] = this.vel[0] + W[1] * r[2] - W[2] * r[1];
        S.vel[1] = this.vel[1] + W[2] * r[0] - W[0] * r[2];
        S.vel[2] = this.vel[2] + W[0] * r[1] - W[1] * r[0];
        S.authority = auth;
        S.dig = this.r0[8];
        S.t = t;
        T.out.fill(0);
        T.outT.fill(0);
        if (this.hullResistance(h, S, dt, T.out, T.outT) === true) {
          for (let k = 0; k < 3; k++) {
            h.force[k] = T.out[k];
            F[k] += T.out[k];
            F[3 + k] += T.outT[k];
          }
          vx += (T.out[0] / m) * dt;
          vy += (T.out[1] / m) * dt;
          vz += (T.out[2] / m) * dt;
          for (let k = 0; k < 3; k++) L[k] += T.outT[k] * dt;
          this._Iw(L, 1, w, true);
          for (let k = 0; k < 3; k++) this._hw[k] += T.out[k];
          if (!h.external) h.collider.contact = null;
          h.external = true;
          for (const p of h.points) p.st.on = 0;
          continue;
        }
      }
      h.external = false;
      let best = null;
      for (const p of h.points) {
        const S = p.sup,
          a = mul(this.R, p.p[0], p.p[1], p.p[2], T.e);
        let rx = a[0],
          ry = a[1] - p.r,
          rz = a[2];
        const x = this.com[0] + rx,
          y = this.com[1] + ry,
          z = this.com[2] + rz;
        const h0 = g.height(x, z);
        if (y > h0 + 0.01 + Math.max(0, -vy) * dt * 2) {
          S.contact = false;
          S.fn = S.ftx = S.ftz = 0;
          S.zp = 0;
          S.crustBroken = false;
          p.st.on = 0;
          p.st.off = 1;
          continue;
        }
        const px = vx + w[1] * rz - w[2] * ry,
          py = vy + w[2] * rx - w[0] * rz,
          pz = vz + w[0] * ry - w[1] * rx;
        const c = T.t;
        c[0] = -rz;
        c[1] = 0;
        c[2] = rx;
        const ic = this._Iw(c, 1, T.v0b || (T.v0b = [0, 0, 0]), true);
        const meff = 1 / (1 / m + (ic[2] * rx - ic[0] * rz));
        const me = Math.min(meff, (1.6 * m) / Math.max(1, touch));
        if (S.contact && Math.hypot(x - S.x, z - S.z) > S.radius) {
          S.contact = false;
        }
        if (!S.contact && y < h0 - 0.02 && this.world.on('ground.yield')) {
          g.sample(x, z, T.smp);
          if (T.smp.mat.strength < 1e6 && h0 - y > Math.max(0.03, -py * dt * 2)) {
            S.zp = Math.max(S.zp, Math.min(h0 - y - 0.001, 0.93 * T.smp.mat.layer));
            S.crustBroken = true;
          }
        }
        S.x = x;
        S.y = y;
        S.z = z;
        S.vx = px;
        S.vy = py;
        S.vz = pz;
        S.ax = Math.cos(this.heading);
        S.az = Math.sin(this.heading);
        if (!S.contact && S.zp > 0 && !(g.nx && g.idx(x, z) >= 0)) S.contact = true;
        const wasOn = p.st.on;
        S.solve(g, me, 0, 0, 0, dt);
        const fx = S.ftx,
          fy = S.fn,
          fz = S.ftz;
        if (S.justBroke)
          this.world.emit({
            type: 'break',
            collider: h.collider.name,
            pos: [x, h0, z],
            radius: S.radius,
            pressure: (me * Math.max(0, -py)) / dt / S.area,
          });
        if (fy > 0) {
          if (!wasOn && p.st.off > 0.05) {
            if (-py > this.P.impactSpeed)
              this.world.emit({
                type: 'impact',
                collider: h.collider.name,
                pos: [x, h0 - S.zp, z],
                vel: [px, py, pz],
                energy: 0.5 * me * (px * px + py * py + pz * pz),
                mass: me,
                radius: S.radius,
              });
          }
          p.st.on = 1;
          p.st.off = 0;
          this._immersed +=
            S.matName && S.depth > 0.005 && this.world.materials.get(S.matName).strength < 1e6
              ? Math.min(1, S.depth / p.r) / this._nh
              : 0;
          h.immersed = Math.max(h.immersed, Math.min(1, S.depth / (2 * p.r)));
          if (!best || fy > best.fn) best = S;
        } else {
          p.st.off += dt;
          if (p.st.off > 0.05) p.st.on = 0;
        }
        this.s.groundWork += S.work;
        if (fx === 0 && fy === 0 && fz === 0) continue;
        h.force[0] += fx;
        h.force[1] += fy;
        h.force[2] += fz;
        this._hw[0] += fx;
        this._hw[1] += fy;
        this._hw[2] += fz;
        const ryh = ry + Math.min(p.r, 0.5 * p.r + 0.5 * Math.min(S.depth, p.r));
        const q0 = F[3],
          q1 = F[4],
          q2 = F[5];
        Body.push(F, rx, ryh, rz, fx, fy, fz);
        vx += (fx / m) * dt;
        vy += (fy / m) * dt;
        vz += (fz / m) * dt;
        L[0] += (F[3] - q0) * dt;
        L[1] += (F[4] - q1) * dt;
        L[2] += (F[5] - q2) * dt;
        this._Iw(L, 1, w, true);
      }
      h.collider.contact = best
        ? supportRecord(h.collider, best, { force: h.force.slice(), intended: auth < 0.5 })
        : null;
      if (best) h.support = best;
    }
    this._touch = 0;
    for (const h of this.hull) if (h.force[1] > 0) this._touch++;
  }
  _kinematic(dt) {
    this._launch = this._loose = 0;
    const T = this.tmp,
      r1 = this.r1,
      D = this.desired,
      m = this.mass,
      g = this.world.gravity;
    this._Iw(T.wr1, 1, T.tq);
    D[0] = m * T.a[0];
    D[1] = m * (T.a[1] + g) * this.s.duty;
    D[2] = m * T.a[2];
    D[3] = T.tq[0];
    D[4] = T.tq[1];
    D[5] = T.tq[2];
    for (let k = 0; k < 3; k++) {
      this.vel[k] = (r1[k] - this.r0[k]) / dt;
      this.com[k] = r1[k];
    }
    const w = qdiff(this.r0, 3, r1, 3, [0, 0, 0]);
    for (let k = 0; k < 4; k++) this.q[k] = r1[3 + k];
    this._pose();
    this._setW(w[0] / dt, w[1] / dt, w[2] / dt);
    let na = 0;
    const smp = T.smp;
    for (const l of this.legs) {
      const k = HEAD + PER * l.index,
        was = l.planted;
      l.pos[0] = r1[k];
      l.pos[1] = r1[k + 1];
      l.pos[2] = r1[k + 2];
      l.heading = r1[k + 4];
      l.planted = r1[k + 3] && r1[7] > 0.02 ? 1 : 0;
      this._hip(l);
      l.force.fill(0);
      l.collider.contact = null;
      const S = l.support;
      S.x = l.pos[0];
      S.y = l.pos[1];
      S.z = l.pos[2];
      S.fn = S.ftx = S.ftz = 0;
      S.slip = 0;
      S.util = 0;
      if (was && !l.planted) this._emit('liftoff', l);
      if (!was && l.planted) l.st.fresh = 1;
      if (l.planted) {
        T.act[na] = l.index;
        for (let i = 0; i < 3; i++) T.arm[3 * na + i] = l.pos[i] - this.r0[i];
        this.world.ground.sample(S.x, S.z, smp);
        S.h0 = smp.h0;
        S.zp = S.depth = Math.max(0, smp.h0 - S.y);
        S.matName = smp.mat.name;
        T.wt[na] = l.share;
        T.cap[na] = 1e9;
        S.limit = smp.mat.mu * S.muScale;
        T.mu[na] = 100;
        na++;
      }
    }
    this.external.fill(0);
    if (na) {
      const Dw = Float64Array.from(D);
      Dw[1] = Math.max(0, Dw[1]);
      this._alloc(Dw, na);
      let fy = 0,
        ws = 0;
      for (let i = 0; i < na; i++) {
        fy += T.f[3 * i + 1];
        ws += T.wt[i];
      }
      for (let i = 0; i < na; i++) T.f[3 * i + 1] = fy > 1e-9 ? (T.f[3 * i + 1] * Dw[1]) / fy : (Dw[1] * T.wt[i]) / ws;
      if (this.world.on('ground.grip')) {
        const F3 = T.f;
        let over = false,
          room = 0,
          sx = -Dw[0],
          sz = -Dw[2];
        for (let i = 0; i < na; i++) {
          T.mu[i] = Math.max(0, this.legs[T.act[i]].support.limit);
          room += T.mu[i] * F3[3 * i + 1];
          sx += F3[3 * i];
          sz += F3[3 * i + 2];
          if (Math.hypot(F3[3 * i], F3[3 * i + 2]) > T.mu[i] * F3[3 * i + 1]) over = true;
        }
        over ||= Math.hypot(sx, sz) > 0.02 * this.W;
        if (over)
          for (let i = 0; i < na; i++) {
            const h = Math.hypot(Dw[0], Dw[2]),
              q = h > 1e-9 ? (Math.min(1, room / h) * T.mu[i] * F3[3 * i + 1]) / Math.max(room, 1e-9) : 0;
            F3[3 * i] = Dw[0] * q;
            F3[3 * i + 2] = Dw[2] * q;
          }
      }
      for (let i = 0; i < na; i++) {
        const l = this.legs[T.act[i]],
          S = l.support,
          f = l.force;
        f[0] = S.ftx = T.f[3 * i];
        f[1] = S.fn = T.f[3 * i + 1];
        f[2] = S.ftz = T.f[3 * i + 2];
        l.demand[1] = f[1];
        if (this.areaFor) {
          const A = this.areaFor(l, f[1]);
          if (A > 0) {
            l.area = S.area = A;
            S.radius = Math.sqrt(A / Math.PI);
          }
        }
        for (let k = 0; k < 3; k++) this.external[k] += f[k];
        S.limit *= S.fn;
        S.util = S.limit > 0 ? Math.hypot(S.ftx, S.ftz) / S.limit : 0;
        l.collider.contact = supportRecord(l.collider, S);
        if (l.st.fresh) {
          l.st.fresh = 0;
          this._emit('touchdown', l, f[1]);
        }
      }
    }
    const onHull = !na && r1[7] <= 0.02 && this.hull.length > 0 && Math.abs(T.a[1] + g) > 0.2 * g;
    for (const h of this.hull) {
      h.collider.contact = null;
      for (let k = 0; k < 3; k++) h.force[k] = onHull ? D[k] / this.hull.length : 0;
    }
    for (let k = 0; k < 3; k++) {
      if (na) this.helper[k] = D[k] - this.external[k];
      else this.external[k] = onHull ? D[k] : 0;
      this.torque[k] = na || onHull ? D[3 + k] : 0;
    }
    this._place(dt);
    this._write(this.r1);
  }
  _place(dt) {
    const A = [0, 0, 0],
      B = [0, 0, 0];
    const set = (c) => {
      if (dt > 0) c.moveTo(A[0], A[1], A[2], B[0], B[1], B[2], dt);
      else c.place(A, B);
    };
    for (const h of this.hull) {
      mul(this.R, h.a[0], h.a[1], h.a[2], A);
      mul(this.R, h.b[0], h.b[1], h.b[2], B);
      for (let k = 0; k < 3; k++) {
        A[k] += this.com[k];
        B[k] += this.com[k];
      }
      set(h.collider);
    }
    for (const l of this.legs) {
      const c = l.collider,
        e = Math.max(0, l.halfLen - l.halfWid),
        dx = Math.cos(l.heading) * e,
        dz = Math.sin(l.heading) * e,
        y = l.pos[1] + c.ra;
      A[0] = l.pos[0] - dx;
      A[1] = B[1] = y;
      A[2] = l.pos[2] - dz;
      B[0] = l.pos[0] + dx;
      B[2] = l.pos[2] + dz;
      set(c);
      if (l.limb) {
        for (let k = 0; k < 3; k++) {
          A[k] = l.hipW[k];
          B[k] = l.pos[k];
        }
        B[1] = y;
        set(l.limb);
      }
    }
  }
  _write(r) {
    const P = this.poseCh,
      C = this.legCh;
    for (let k = 0; k < 3; k++) {
      P[k] = this.com[k];
      P[7 + k] = this.com[k] - r[k];
    }
    for (let k = 0; k < 4; k++) P[3 + k] = this.q[k];
    for (const l of this.legs) {
      const o = 10 * l.index,
        S = l.support;
      C[o] = l.pos[0];
      C[o + 1] = l.pos[1];
      C[o + 2] = l.pos[2];
      C[o + 3] = l.force[0];
      C[o + 4] = l.force[1];
      C[o + 5] = l.force[2];
      C[o + 6] = l.planted;
      C[o + 7] = l.planted ? S.zp : 0;
      C[o + 8] = l.planted ? S.slip : 0;
      C[o + 9] = l.planted ? S.util : 0;
    }
  }
  momentum(out = {}) {
    out.mass = this.mass;
    const put = (k, v) => {
      const o = out[k] || (out[k] = [0, 0, 0]);
      o[0] = v[0];
      o[1] = v[1];
      o[2] = v[2];
    };
    put('com', this.com);
    put('vel', this.vel);
    put('angMom', this.L3);
    put('external', this.external);
    put('helper', this.helper);
    put('torque', this.torque);
    return out;
  }
  save() {
    const V = {};
    for (const k of VEC) V[k] = this[k].slice();
    return cloneState({
      V,
      s: this.s,
      legs: this.legs.map((l) => ({
        pos: l.pos,
        hipW: l.hipW,
        planted: l.planted,
        force: l.force,
        demand: l.demand,
        heading: l.heading,
        area: l.area,
        st: l.st,
        sup: l.support.state(),
      })),
      hull: this.hull.map((h) => ({
        force: h.force,
        immersed: h.immersed,
        external: h.external,
        pts: h.points.map((p) => ({ st: p.st, sup: p.sup.state() })),
      })),
    });
  }
  load(st) {
    const S = cloneState(st);
    for (const k of VEC) for (let i = 0; i < S.V[k].length; i++) this[k][i] = S.V[k][i];
    Object.assign(this.s, S.s);
    S.legs.forEach((q, i) => {
      const l = this.legs[i];
      for (const k of ['pos', 'hipW', 'force', 'demand']) for (let j = 0; j < 3; j++) l[k][j] = q[k][j];
      l.planted = q.planted;
      l.heading = q.heading;
      l.area = q.area;
      l.st = q.st;
      l.support.restore(q.sup);
    });
    S.hull.forEach((q, i) => {
      const h = this.hull[i];
      for (let j = 0; j < 3; j++) h.force[j] = q.force[j];
      h.immersed = q.immersed;
      h.external = q.external;
      q.pts.forEach((p, j) => {
        h.points[j].st = p.st;
        h.points[j].sup.restore(p.sup);
      });
      h.support = h.points[0].sup;
    });
    this._pose();
  }
}
const VEC = [
  'com',
  'vel',
  'q',
  'angVel',
  'L3',
  'external',
  'torque',
  'helper',
  'helperTorque',
  'rPrev',
  'r0',
  'r1',
  'grid',
  'gridO',
  'poseCh',
  'legCh',
];
