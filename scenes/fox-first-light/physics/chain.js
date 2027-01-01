import { PHASE, contactRecord } from './world.js';
import { yieldPressure, ploughPressure } from './ground.js';
import { clamp, cloneState, segSeg, capsuleDist } from './util.js';
import MATS from './materials-chain.js';

const TAU = 2 * Math.PI;
const dot = (a, i, b, j) => a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2];
const nrm = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

function arcRot(a, ia, b, ib, v, iv, o, io) {
  const ax = a[ia],
    ay = a[ia + 1],
    az = a[ia + 2],
    bx = b[ib],
    by = b[ib + 1],
    bz = b[ib + 2];
  const x = v[iv],
    y = v[iv + 1],
    z = v[iv + 2];
  let cx = ay * bz - az * by,
    cy = az * bx - ax * bz,
    cz = ax * by - ay * bx;
  const c = ax * bx + ay * by + az * bz;
  if (c < -0.999) {
    let ux = -az,
      uy = 0,
      uz = ax,
      l = nrm(ux, uy, uz);
    if (l < 1e-6) {
      ux = 0;
      uy = az;
      uz = -ay;
      l = nrm(ux, uy, uz);
    }
    ux /= l;
    uy /= l;
    uz /= l;
    const s = 2 * (ux * x + uy * y + uz * z);
    o[io] = s * ux - x;
    o[io + 1] = s * uy - y;
    o[io + 2] = s * uz - z;
    return;
  }
  const k = 1 / (1 + c);
  const tx = cy * z - cz * y,
    ty = cz * x - cx * z,
    tz = cx * y - cy * x;
  o[io] = x + tx + k * (cy * tz - cz * ty);
  o[io + 1] = y + ty + k * (cz * tx - cx * tz);
  o[io + 2] = z + tz + k * (cx * ty - cy * tx);
}

function chol(A, n, floor) {
  for (let i = 0; i < n; i++) {
    const ri = i * n;
    for (let j = 0; j <= i; j++) {
      const rj = j * n;
      let s = A[ri + j];
      for (let k = 0; k < j; k++) s -= A[ri + k] * A[rj + k];
      A[ri + j] = i === j ? Math.sqrt(s > floor ? s : floor) : s / A[rj + j];
    }
  }
}
function cholSolve(A, b, n) {
  for (let i = 0; i < n; i++) {
    const r = i * n;
    let s = b[i];
    for (let k = 0; k < i; k++) s -= A[r + k] * b[k];
    b[i] = s / A[r + i];
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let k = i + 1; k < n; k++) s -= A[k * n + i] * b[k];
    b[i] = s / A[i * n + i];
  }
}

const perLink = (v, n, dflt) => {
  if (v === undefined || v === null) v = dflt;
  const a = new Float64Array(n);
  for (let i = 0; i < n; i++) a[i] = typeof v === 'number' ? v : v[Math.min(i, v.length - 1)];
  return a;
};
const val = (v, t, out) => (typeof v === 'function' ? v(t, out) : v);

function firstMode(K, M, n, q) {
  const F = Float64Array.from(K);
  let mx = 0;
  for (let i = 0; i < n; i++) mx = Math.max(mx, K[i * n + i]);
  for (let i = 0; i < n; i++) F[i * n + i] += mx * 1e-10 + 1e-300;
  chol(F, n, mx * 1e-14);
  const y = new Float64Array(n);
  q.fill(1);
  let lam = 0;
  for (let it = 0; it < 200; it++) {
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j < n; j++) s += M[i * n + j] * q[j];
      y[i] = s;
    }
    cholSolve(F, y, n);
    let kq = 0,
      mq = 0;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        kq += y[i] * K[i * n + j] * y[j];
        mq += y[i] * M[i * n + j] * y[j];
      }
    const next = kq / mq,
      s = 1 / Math.sqrt(mq);
    for (let i = 0; i < n; i++) q[i] = y[i] * s;
    const done = it > 5 && Math.abs(next - lam) <= 1e-10 * next;
    lam = next;
    if (done) break;
  }
  return lam;
}

const furP = (K, c) => {
  const e = 1 / (1 - c);
  return K * (e * e * e - 1);
};
const furC = (K, p) => 1 - Math.pow(1 + p / K, -1 / 3);

const isNm = (u) => /n/i.test(String(u)) && !/hz/i.test(String(u));

const SAVED = [
  'd',
  'v',
  'x',
  'vel',
  'out',
  'g0',
  'g1',
  'r0',
  'r1',
  'r',
  'ext',
  'm',
  'mu',
  'zp',
  'hx',
  'hz',
  'on',
  'brk',
  'anc',
  'stampAt',
  'fnPrev',
  'stPrev',
  'gforce',
  'squeeze',
  'reaction',
  'reactionTorque',
  'external',
  'started',
  'wasOff',
  'touching',
  'resets',
  'tpos',
  'grec',
  'gother',
  'enabled',
  'weight',
  'muscle',
  'gravityComp',
  'reactionScale',
];

export class Chain {
  constructor(world, o = {}) {
    this.world = world;
    world.materials.extend(MATS);
    const P = (this.P = world.materials.get('chain'));
    this.name = o.name || 'chain';
    this.phase = PHASE.chain;
    if (world.channels.some((c) => c.name === this.name + '.nodes'))
      throw new Error(`Chain: name '${this.name}' is already used`);
    const n = (this.count = o.count ?? (o.lengths && o.lengths.length) ?? (o.masses && o.masses.length) ?? 8);
    if (!(n >= 1)) throw new Error('Chain: count must be at least 1');
    this.guide =
      o.guide ||
      ((t, out) => {
        for (let i = 0; i <= n; i++) {
          out[3 * i] = -0.05 * i;
          out[3 * i + 1] = 1;
          out[3 * i + 2] = 0;
        }
      });
    const V = () => new Float64Array(3 * n),
      S = () => new Float64Array(n);
    this.g0 = new Float64Array(3 * n + 3);
    this.g1 = new Float64Array(3 * n + 3);
    this.out = new Float64Array(3 * n + 3);
    this.x = new Float64Array(3 * n + 3);
    this.vel = new Float64Array(3 * n + 3);
    this.guide(world.t, this.g0);
    this.lengths =
      o.lengths !== undefined
        ? perLink(o.lengths, n)
        : Float64Array.from({ length: n }, (_, i) =>
            nrm(
              this.g0[3 * i + 3] - this.g0[3 * i],
              this.g0[3 * i + 4] - this.g0[3 * i + 1],
              this.g0[3 * i + 5] - this.g0[3 * i + 2],
            ),
          );
    const L = this.lengths;
    this.total = L.reduce((a, b) => a + b, 0);
    this.matName = o.material || 'tissue';
    const mat = (this.mat = world.materials.get(this.matName));
    this.coatName = o.coatMat || 'fur';
    const cm = (this.coatMat = world.materials.get(this.coatName));
    this.coat = perLink(o.coat, n, 0);
    this.rn = new Float64Array(n + 1);
    const R = perLink(o.radii, n, 0.1 * L[0]);
    if (o.radii && o.radii.length === n + 1) this.rn.set(o.radii);
    else {
      for (let i = 1; i < n; i++) this.rn[i] = 0.5 * (R[i - 1] + R[i]);
      this.rn[0] = n > 1 ? Math.max(0.25 * R[0], 1.5 * R[0] - 0.5 * R[1]) : R[0];
      this.rn[n] = n > 1 ? Math.max(0.25 * R[n - 1], 1.5 * R[n - 1] - 0.5 * R[n - 2]) : R[0];
    }
    this.radii = Float64Array.from({ length: n }, (_, i) => 0.5 * (this.rn[i] + this.rn[i + 1]));
    this.masses =
      o.masses !== undefined
        ? perLink(o.masses, n)
        : Float64Array.from(
            { length: n },
            (_, i) =>
              (((mat.density || 1000) * Math.PI) / 3) *
              L[i] *
              (this.rn[i] ** 2 + this.rn[i] * this.rn[i + 1] + this.rn[i + 1] ** 2),
          );
    this.mass = this.masses.reduce((a, b) => a + b, 0);
    this.m = Float64Array.from(this.masses);
    this.mu = S();
    this.inertia = S();
    this._masses();
    for (let i = 0; i < n; i++) {
      let I = 0,
        l = 0;
      for (let j = i; j < n; j++) {
        l += L[j];
        I += this.masses[j] * l * l;
      }
      this.inertia[i] = I;
    }
    this._gains(o);
    this.nomu = this.mu.slice();
    this.mscale = 1e-12 * Math.min(...this.masses);
    this.rmax = 0;
    for (let i = 0; i < n; i++) this.rmax = Math.max(this.rmax, this.rn[i + 1] + this.coat[i]);
    this.tq = new Float64Array(9);
    this.airImp = new Float64Array(3);
    this.enabled = o.enabled ?? true;
    this.weight = o.weight ?? 1;
    this.muscle = o.muscle ?? 1;
    this.tone = new Float64Array(n).fill(1);
    this.gravityComp = o.gravityComp === true ? 1 : o.gravityComp || 0;
    this.gravityScale = o.gravity ?? 1;
    this.rootCollider = typeof o.rootCollider === 'string' ? world.collider(o.rootCollider) : o.rootCollider || null;
    this.reactionScale = o.reactionScale ?? 1;
    this.collideStatics = o.collideStatics ?? true;
    this.collideWith = o.collideWith || null;
    this.collideGround = o.collideGround ?? true;
    this.airDrag = o.airDrag === false ? 0 : o.airDrag === true || o.airDrag === undefined ? 1 : o.airDrag;
    this.maxBend = o.maxBend ?? 0;
    this.teleport = o.teleport ?? Math.max(0.5, 3 * this.total);
    this.events = o.events ?? false;
    const air = world.materials.get('air');
    this.rho = air.density;
    this.nu = air.viscosity;
    this.cd = o.cd ?? null;
    this.muScale = o.friction ?? 1;
    this.ns = o.substeps || Math.max(1, Math.round(world.dt * 240 - 0.01));
    this.fill = o.bearing ?? cm.chainBearing ?? 0.5;
    this.furK = cm.pressure || 12;
    this.cmax = cm.maxCompression || 0.8;
    this.d = V();
    this.v = V();
    this.r0 = V();
    this.r1 = V();
    this.r = V();
    this.rv = V();
    this.ext = V();
    this.zp = S();
    this.hx = S();
    this.hz = S();
    this.on = new Uint8Array(n);
    this.brk = new Uint8Array(n);
    this.anc = V();
    this.stampAt = V();
    this.fnPrev = S();
    this.stPrev = new Uint8Array(n);
    this.gforce = V();
    this.squeeze = S();
    this.reaction = new Float64Array(3);
    this.reactionTorque = new Float64Array(3);
    this.external = new Float64Array(3);
    this.started = false;
    this.wasOff = false;
    this.touching = false;
    this.resets = 0;
    this.nd = 2 * n;
    this.t = new Float64Array(6 * n);
    this.A0 = new Float64Array(this.nd ** 2);
    this.A = new Float64Array(this.nd ** 2);
    this.b0 = new Float64Array(this.nd);
    this.b = new Float64Array(this.nd);
    this.f = V();
    this.gi = S();
    this.fe = V();
    this.sf = V();
    this.sg = S();
    this.ac = V();
    this.tg = V();
    this.gc = V();
    this.wind = V();
    this.tmp = new Float64Array(6);
    this.load3 = new Float64Array(3 * n + 3);
    this.gs = [];
    for (let i = 0; i < n; i++) this.gs.push({ near: false });
    this.pool = [];
    this.nc = 0;
    this.near = [];
    this.st2 = [0, 0];
    this.cd5 = [0, 0, 0, 0, 0];
    this.acc = new Float64Array(3);
    this.others = [];
    this.rootU = 0.5;
    this._dirs(this.g0, this.r0);
    this.r1.set(this.r0);
    this.r.set(this.r0);
    this.d.set(this.r0);
    this.g1.set(this.g0);
    this.x[0] = this.g0[0];
    this.x[1] = this.g0[1];
    this.x[2] = this.g0[2];
    this._lift();
    this._fk(0, 0, 0);
    if (this.rootCollider) this.rootU = capsuleDist(this.rootCollider, this.x[0], this.x[1], this.x[2], this.cd5)[4];
    this.colliders = [];
    const w0 = this._weight(world.t);
    this._blend(w0);
    this.wasOff = w0 <= 0;
    if (o.colliders !== false)
      for (let i = 0; i < n; i++) {
        const p = this.out;
        this.colliders.push(
          world.addCollider({
            name: `${this.name}.${i}`,
            kind: o.kind || 'tail',
            owner: this,
            tag: o.tag,
            a: [p[3 * i], p[3 * i + 1], p[3 * i + 2]],
            b: [p[3 * i + 3], p[3 * i + 4], p[3 * i + 5]],
            ra: this.rn[i],
            rb: this.rn[i + 1],
            coat: this.coat[i],
            coatMat: this.coatName,
            material: this.matName,
            mass: this.masses[i],
          }),
        );
      }
    this.nodes = world.channel(this.name + '.nodes', Float32Array.from(this.out), {
      meta: { count: n, lengths: [...L], radii: [...this.rn], coat: [...this.coat] },
    });
    if (o.asBody) world.bodies.push(this);
    if (o.settle && w0 > 0) {
      this._settle(o.settle);
    }
  }
  _masses() {
    let s = 0;
    for (let i = this.count - 1; i >= 0; i--) this.mu[i] = s += this.m[i];
  }
  _weight(t) {
    return val(this.enabled, t) === false ? 0 : clamp(+val(this.weight, t), 0, 1);
  }
  _gains(o) {
    const n = this.count,
      L = this.lengths,
      I = this.inertia;
    let s = o.stiffness ?? 3,
      nm = o.stiffnessUnit !== undefined && isNm(o.stiffnessUnit);
    if (s === 'material') {
      const E0 = this.mat.modulus || 1e9,
        E1 = this.mat.tipModulus || E0;
      s = Float64Array.from({ length: n }, (_, i) => {
        const E = E0 * Math.pow(E1 / E0, i / Math.max(1, n - 1)),
          rr = this.rn[i];
        return (E * Math.PI * rr ** 4) / 4 / (i ? 0.5 * (L[i - 1] + L[i]) : 0.5 * L[0]);
      });
      nm = true;
    }
    if (s && typeof s === 'object' && s.length === undefined) {
      if (s.hz !== undefined) {
        s = s.hz;
        nm = false;
      } else {
        s = s.nm ?? s.nmPerRad ?? s.Nm ?? s['Nm/rad'];
        if (s === undefined) throw new Error('Chain: stiffness object needs hz or nm');
        nm = true;
      }
    }
    let z = o.damping ?? (o.stiffness === 'material' ? (this.mat.damping ?? 0.2) : 0.5),
      abs = o.dampingUnit !== undefined && isNm(o.dampingUnit);
    if (z && typeof z === 'object' && z.length === undefined) {
      if (z.ratio !== undefined) {
        z = z.ratio;
        abs = false;
      } else {
        z = z.nms ?? z.nm ?? 0;
        abs = true;
      }
    }
    s = perLink(s, n);
    z = perLink(z, n);
    const M = new Float64Array(n * n),
      Mq = this.mu;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) M[i * n + j] = Mq[Math.max(i, j)] * L[i] * L[j];
    const mat = (k) => {
      const K = new Float64Array(n * n);
      for (let i = 0; i < n; i++) {
        K[i * n + i] += k[i];
        if (i) {
          K[(i - 1) * n + i - 1] += k[i];
          K[i * n + i - 1] -= k[i];
          K[(i - 1) * n + i] -= k[i];
        }
      }
      return K;
    };
    const k = (this.k = new Float64Array(n)),
      c = (this.c = new Float64Array(n)),
      q = new Float64Array(n);
    let w1 = 0;
    const any = s.some((v) => v > 0),
      all = s.every((v) => v > 0);
    if (nm) {
      k.set(s);
      if (all) w1 = Math.sqrt(firstMode(mat(k), M, n, q));
    } else if (any) {
      let fm = 0,
        wi = 0;
      for (let i = 0; i < n; i++) {
        k[i] = I[i] * (TAU * s[i]) ** 2;
        if (s[i] > 0) {
          fm += I[i] * s[i];
          wi += I[i];
        }
      }
      fm /= wi;
      if (all) {
        const sc = (TAU * fm) ** 2 / firstMode(mat(k), M, n, q);
        for (let i = 0; i < n; i++) k[i] *= sc;
      }
      w1 = TAU * fm;
    }
    this.frequency = w1 / TAU;
    if (abs) {
      c.set(z);
      return;
    }
    for (let i = 0; i < n; i++) {
      const wl = Math.sqrt(k[i] / I[i]);
      if (k[i] > 0) c[i] = w1 > 0 && all ? k[i] / Math.sqrt(w1 * wl) : 2 * z[i] * Math.sqrt(k[i] * I[i]);
      else c[i] = 0;
    }
    if (w1 > 0 && all) {
      const C = mat(c);
      let cq = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) cq += q[i] * C[i * n + j] * q[j];
      const sc = cq > 0 ? (2 * w1) / cq : 0;
      for (let i = 0; i < n; i++) c[i] *= sc * z[i];
    }
  }
  _dirs(g, r) {
    for (let i = 0; i < 3 * this.count; i += 3) {
      const x = g[i + 3] - g[i],
        y = g[i + 4] - g[i + 1],
        z = g[i + 5] - g[i + 2],
        l = nrm(x, y, z);
      if (l > 1e-12) {
        r[i] = x / l;
        r[i + 1] = y / l;
        r[i + 2] = z / l;
      } else if (!(r[i] || r[i + 1] || r[i + 2])) {
        r[i] = 1;
      }
    }
  }
  _fk(vx, vy, vz) {
    const { x, vel, d, v, lengths: L } = this;
    vel[0] = vx;
    vel[1] = vy;
    vel[2] = vz;
    for (let i = 0, o = 0; i < this.count; i++, o += 3)
      for (let a = 0; a < 3; a++) {
        x[o + 3 + a] = x[o + a] + d[o + a] * L[i];
        vel[o + 3 + a] = vel[o + a] + v[o + a];
      }
  }
  _blend(w) {
    const { out, x, g1, r1, d, lengths: L } = this;
    if (w <= 0) {
      out.set(g1);
      return;
    }
    if (w >= 1) {
      out.set(x);
      return;
    }
    out[0] = x[0];
    out[1] = x[1];
    out[2] = x[2];
    for (let i = 0, o = 0; i < this.count; i++, o += 3) {
      let a = r1[o] + (d[o] - r1[o]) * w,
        b = r1[o + 1] + (d[o + 1] - r1[o + 1]) * w,
        c = r1[o + 2] + (d[o + 2] - r1[o + 2]) * w;
      const l = nrm(a, b, c) || 1;
      out[o + 3] = out[o] + (a / l) * L[i];
      out[o + 4] = out[o + 1] + (b / l) * L[i];
      out[o + 5] = out[o + 2] + (c / l) * L[i];
    }
  }
  reset(t = this.world.t, pose = null) {
    if (pose) this.g1.set(pose);
    else this.guide(t, this.g1);
    this.g0.set(this.g1);
    this._dirs(this.g1, this.r0);
    this.r1.set(this.r0);
    this.r.set(this.r0);
    this.d.set(this.r0);
    this.v.fill(0);
    this.rv.fill(0);
    this.on.fill(0);
    this.zp.fill(0);
    this.brk.fill(0);
    this.fnPrev.fill(0);
    this.stPrev.fill(0);
    for (let a = 0; a < 3; a++) this.x[a] = this.g1[a];
    if (!pose) this._lift();
    this._fk(0, 0, 0);
    this.started = false;
    this._blend(this._weight(t));
    this.nodes.set(this.out);
    this.colliders.forEach((c, i) =>
      c.place(
        [this.out[3 * i], this.out[3 * i + 1], this.out[3 * i + 2]],
        [this.out[3 * i + 3], this.out[3 * i + 4], this.out[3 * i + 5]],
      ),
    );
  }
  pose(p) {
    this._dirs(p, this.d);
    this.v.fill(0);
    this._fk(this.vel[0], this.vel[1], this.vel[2]);
    this._blend(this._weight(this.world.t));
    this.nodes.set(this.out);
  }
  push(i, fx, fy, fz, u = 0.5) {
    this._addF(this.ext, i, fx, fy, fz, u);
  }
  _addF(f, i, fx, fy, fz, u) {
    const o = 3 * i;
    f[o] += fx * u;
    f[o + 1] += fy * u;
    f[o + 2] += fz * u;
    if (i) {
      f[o - 3] += fx * (1 - u);
      f[o - 2] += fy * (1 - u);
      f[o - 1] += fz * (1 - u);
    }
  }
  momentum(out = {}) {
    const { x, vel, m, count: n } = this;
    const com = out.com || [0, 0, 0],
      cv = out.vel || [0, 0, 0],
      Lm = out.angMom || [0, 0, 0];
    let M = 0;
    for (let a = 0; a < 3; a++) com[a] = cv[a] = Lm[a] = 0;
    for (let i = 0; i < n; i++) {
      M += m[i];
      for (let a = 0; a < 3; a++) {
        com[a] += m[i] * x[3 * i + 3 + a];
        cv[a] += m[i] * vel[3 * i + 3 + a];
      }
    }
    const p = [cv[0], cv[1], cv[2]];
    for (let a = 0; a < 3; a++) {
      com[a] /= M;
      cv[a] /= M;
    }
    let lr = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const o = 3 * i + 3,
        rx = x[o] - com[0],
        ry = x[o + 1] - com[1],
        rz = x[o + 2] - com[2],
        ux = vel[o] - cv[0],
        uy = vel[o + 1] - cv[1],
        uz = vel[o + 2] - cv[2];
      Lm[0] += m[i] * (ry * uz - rz * uy);
      Lm[1] += m[i] * (rz * ux - rx * uz);
      Lm[2] += m[i] * (rx * uy - ry * ux);
      const sx = x[o] - x[0],
        sy = x[o + 1] - x[1],
        sz = x[o + 2] - x[2];
      lr[0] += m[i] * (sy * vel[o + 2] - sz * vel[o + 1]);
      lr[1] += m[i] * (sz * vel[o] - sx * vel[o + 2]);
      lr[2] += m[i] * (sx * vel[o + 1] - sy * vel[o]);
    }
    Object.assign(out, {
      name: this.name,
      mass: M,
      com,
      vel: cv,
      momentum: p,
      angMom: Lm,
      angMomRoot: lr,
      external: [...this.external],
      helper: [0, 0, 0],
      reaction: [...this.reaction],
      reactionTorque: [...this.reactionTorque],
    });
    return out;
  }
  linkVelocity(i, out = [0, 0, 0]) {
    for (let a = 0; a < 3; a++) out[a] = this.vel[3 * i + 3 + a];
    return out;
  }
  _tone(t) {
    let mu = this.muscle;
    const T = this.tone;
    if (mu && typeof mu === 'object' && mu.length === undefined) mu = mu.tone ?? 1;
    if (typeof mu === 'function') {
      const r = mu(t, T);
      if (typeof r === 'number') T.fill(r);
      else if (r && r !== T) T.set(r);
    } else if (typeof mu === 'number') T.fill(mu);
    else for (let i = 0; i < this.count; i++) T[i] = mu[Math.min(i, mu.length - 1)];
  }
  _settle(sec) {
    const h = 1 / 240,
      keep = this.c.slice(),
      g = this.world.gravity * this.gravityScale;
    this._tone(this.world.t);
    this._gather(this.world.t, h);
    this._gravComp(g, +val(this.gravityComp, this.world.t) || 0);
    for (let i = 0; i < this.count; i++)
      this.c[i] = Math.max(this.c[i], 2 * Math.sqrt(Math.max(this.k[i], this.inertia[i] * 10) * this.inertia[i]));
    this.acc.fill(0);
    this.dry = true;
    this.recordOthers = false;
    for (let s = 0; s < sec * 240; s++) {
      this._gather(this.world.t, h);
      this._sub(h, g);
    }
    this.dry = false;
    this.v.fill(0);
    this.c.set(keep);
    this._fk(0, 0, 0);
    this._blend(this._weight(this.world.t));
    this.nodes.set(this.out);
    this.colliders.forEach((c, i) =>
      c.place(
        [this.out[3 * i], this.out[3 * i + 1], this.out[3 * i + 2]],
        [this.out[3 * i + 3], this.out[3 * i + 4], this.out[3 * i + 5]],
      ),
    );
  }
  step(dt, t) {
    const W = this.world,
      n = this.count,
      te = t + dt;
    const sw = this.g0;
    this.g0 = this.g1;
    this.g1 = sw;
    const sr = this.r0;
    this.r0 = this.r1;
    this.r1 = sr;
    this.r1.set(this.r0);
    this.guide(te, this.g1);
    this._dirs(this.g1, this.r1);
    const { g0, g1, r0, r1, x, vel } = this,
      w = this._weight(te);
    let jx = g1[0] - g0[0],
      jy = g1[1] - g0[1],
      jz = g1[2] - g0[2];
    const jump = nrm(jx, jy, jz) > this.teleport;
    this.gforce.fill(0);
    this.others.length = 0;
    if (w <= 0 || jump || this.wasOff) {
      this.d.set(w <= 0 || jump ? r1 : r0);
      this.v.fill(0);
      this.on.fill(0);
      this.stPrev.fill(0);
      this.fnPrev.fill(0);
      this.zp.fill(0);
      this.brk.fill(0);
      if (jump) {
        jx = jy = jz = 0;
      }
      if (w > 0) {
        for (let a = 0; a < 3; a++) x[a] = jump ? g1[a] : g0[a];
        this._lift();
      }
      this._fk(jx / dt, jy / dt, jz / dt);
      this.started = !jump;
    }
    const off = w <= 0;
    this.wasOff = off;
    if (off) {
      for (let a = 0; a < 3; a++) x[a] = g1[a];
      this._fk(jx / dt, jy / dt, jz / dt);
      this.reaction.fill(0);
      this.reactionTorque.fill(0);
      this.external.fill(0);
      this.squeeze.fill(0);
      for (const c of this.colliders) c.contact = null;
      if (this.grec) this.grec.fill(null);
      this.gother = [];
    } else {
      const vx = jx / dt,
        vy = jy / dt,
        vz = jz / dt;
      if (!this.started || jump) {
        this._fk(vx, vy, vz);
        this.started = true;
      }
      const bx = jump ? g1[0] : g0[0],
        by = jump ? g1[1] : g0[1],
        bz = jump ? g1[2] : g0[2];
      const E = this.load3;
      E.fill(0);
      let chg = false;
      for (let i = 0; i < n; i++) {
        const c = this.colliders[i];
        let m = this.masses[i];
        if (c) {
          const l = c.load;
          if (l[0] || l[1] || l[2]) {
            const u = clamp(c.loadU, 0, 1),
              o = 3 * i;
            for (let a = 0; a < 3; a++) {
              E[o + a] += l[a] * (1 - u);
              E[o + 3 + a] += l[a] * u;
            }
          }
          m += c.snow > 0 ? c.snow : 0;
        }
        if (m !== this.m[i]) {
          this.m[i] = m;
          chg = true;
        }
        for (let a = 0; a < 3; a++) E[3 * i + 3 + a] += this.ext[3 * i + a];
      }
      if (chg) this._masses();
      const ox = vel[0],
        oy = vel[1],
        oz = vel[2];
      this.acc[0] = (vx - ox) / dt;
      this.acc[1] = (vy - oy) / dt;
      this.acc[2] = (vz - oz) / dt;
      for (let i = 0, o = 0; i < n; i++, o += 3)
        for (let a = 0; a < 3; a++) this.rv[o + a] = jump ? 0 : ((r1[o + a] - r0[o + a]) * this.lengths[i]) / dt;
      const g = W.gravity * this.gravityScale;
      this._tone(te);
      this._gather(te, dt);
      this._gravComp(g, +val(this.gravityComp, te) || 0);
      let p0 = 0,
        p1 = 0,
        p2 = 0;
      for (let i = 0; i < n; i++) {
        p0 += this.m[i] * vel[3 * i + 3];
        p1 += this.m[i] * vel[3 * i + 4];
        p2 += this.m[i] * vel[3 * i + 5];
      }
      this.tq.fill(0);
      this.collect = true;
      const ns = this.ns,
        h = dt / ns;
      for (let s = 0; s < ns; s++) {
        const u = (s + 1) / ns;
        for (let o = 0; o < 3 * n; o += 3) {
          const a = r0[o] + (r1[o] - r0[o]) * u,
            b = r0[o + 1] + (r1[o + 1] - r0[o + 1]) * u,
            c = r0[o + 2] + (r1[o + 2] - r0[o + 2]) * u,
            l = nrm(a, b, c) || 1;
          this.r[o] = a / l;
          this.r[o + 1] = b / l;
          this.r[o + 2] = c / l;
        }
        const rx = ox + (vx - ox) * u,
          ry = oy + (vy - oy) * u,
          rz = oz + (vz - oz) * u;
        this._fk(rx, ry, rz);
        this.recordOthers = s === ns - 1;
        this._sub(h, g, bx + (g1[0] - bx) * u, by + (g1[1] - by) * u, bz + (g1[2] - bz) * u, rx, ry, rz);
      }
      this.collect = false;
      if (!isFinite(this.d[3 * n - 1] + this.d[3 * n - 2] + this.d[3 * n - 3] + this.v[3 * n - 3])) {
        this.d.set(r1);
        this.v.fill(0);
        this.resets++;
      }
      x[0] = g1[0];
      x[1] = g1[1];
      x[2] = g1[2];
      this._fk(vx, vy, vz);
      let q0 = 0,
        q1 = 0,
        q2 = 0;
      for (let i = 0; i < n; i++) {
        q0 += this.m[i] * vel[3 * i + 3];
        q1 += this.m[i] * vel[3 * i + 4];
        q2 += this.m[i] * vel[3 * i + 5];
      }
      const T = this.tq;
      this.reaction[0] = (T[0] - (q0 - p0)) / dt;
      this.reaction[1] = (T[1] - (q1 - p1)) / dt;
      this.reaction[2] = (T[2] - (q2 - p2)) / dt;
      for (let a = 0; a < 3; a++) {
        this.reactionTorque[a] = (T[3 + a] - T[6 + a]) / dt;
        this.external[a] = T[a] / dt - this.reaction[a];
      }
      this.external[1] += this.mu[0] * W.gravity;
      for (let i = 0; i < 3 * n; i++) this.gforce[i] /= dt;
      const sc = w * this.reactionScale;
      if (this.rootCollider && sc > 0)
        this.rootCollider.push(this.reaction[0] * sc, this.reaction[1] * sc, this.reaction[2] * sc, this.rootU);
      this._report(dt);
      if (W.on('air.coupling') && W.air.inject) {
        const o = 3 * (n >> 1) + 3,
          I = this.airImp;
        if (I[0] || I[1] || I[2])
          W.air.inject(x[o], x[o + 1], x[o + 2], I[0], I[1], I[2], Math.max(0.1, 0.5 * this.total));
        I.fill(0);
      }
    }
    this.ext.fill(0);
    this._blend(w);
    this.nodes.set(this.out);
    const p = this.out;
    for (let i = 0; i < this.colliders.length; i++) {
      const o = 3 * i;
      this.colliders[i].moveTo(p[o], p[o + 1], p[o + 2], p[o + 3], p[o + 4], p[o + 5], dt);
    }
  }
  _gravComp(g, k) {
    const n = this.count,
      r = this.r1,
      L = this.lengths,
      gc = this.gc;
    gc.fill(0);
    if (!(k > 0) || !g) return;
    let sx = 0,
      sz = 0;
    for (let i = n - 1; i >= 0; i--) {
      const o = 3 * i,
        M = this.nomu[i];
      sx += M * L[i] * r[o];
      sz += M * L[i] * r[o + 2];
      gc[o] = -k * g * sz;
      gc[o + 2] = k * g * sx;
    }
  }
  _gather(t, dt) {
    const W = this.world,
      G = W.ground,
      n = this.count,
      { x, vel } = this;
    if (this.airDrag > 0) {
      const tmp = this.tmp,
        stride = n > 4 ? 3 : n;
      let last = -1;
      for (let i = 0; i < n; i++)
        if (i % stride === 0 || i === n - 1) {
          const o = 3 * i + 3;
          W.air.velocity(x[o], x[o + 1], x[o + 2], t, tmp);
          this.wind[o - 3] = tmp[0];
          this.wind[o - 2] = tmp[1];
          this.wind[o - 1] = tmp[2];
          for (let j = last + 1; last >= 0 && j < i; j++) {
            const u = (j - last) / (i - last);
            for (let a = 0; a < 3; a++)
              this.wind[3 * j + a] = this.wind[3 * last + a] + (tmp[a] - this.wind[3 * last + a]) * u;
          }
          last = i;
        }
    }
    const yieldOn = W.on('ground.yield'),
      hist = W.on('ground.history') && yieldOn;
    for (let i = 0; i < n; i++) {
      const s = this.gs[i];
      s.near = false;
      s.hit = false;
      s.dF = 0;
      if (!this.collideGround) continue;
      const o = 3 * i + 3,
        px = x[o],
        pz = x[o + 2],
        R = this.rn[i + 1] + this.coat[i];
      const h0 = G.height(px, pz);
      s.h0 = h0;
      if (x[o + 1] - R - h0 > 0.1 + Math.abs(vel[o + 1]) * dt * 2 + 0.5 * this.lengths[i]) continue;
      G.sample(px, pz, s, true);
      s.M = yieldOn ? s.mat : W.materials.get('earth');
      const rad = Math.max(this.rn[i + 1] + 0.5 * this.coat[i], G.cell);
      s.rad = rad;
      if (hist && G.nx && G.idx(px, pz) >= 0) {
        const moved = Math.hypot(px - this.hx[i], pz - this.hz[i]);
        let zp = 0,
          br = 0;
        const rr = 0.6 * rad;
        for (let q = 0; q < 5; q++) {
          const k = G.idx(px + (q === 1 ? rr : q === 2 ? -rr : 0), pz + (q === 3 ? rr : q === 4 ? -rr : 0));
          if (k >= 0) {
            zp += G.zp[k];
            br += G.broken[k] & 1;
          }
        }
        zp /= 5;
        if (!this.on[i]) {
          this.zp[i] = zp;
          this.hx[i] = px;
          this.hz[i] = pz;
          this.brk[i] = br >= 3 || zp > 0.004 ? 1 : 0;
        } else {
          if (zp > this.zp[i]) this.zp[i] = zp;
          else this.zp[i] += (zp - this.zp[i]) * Math.min(1, Math.max(0, moved - 1e-7) / (0.8 * rad));
          if (moved > 1e-7) {
            this.hx[i] = px;
            this.hz[i] = pz;
          }
          if (!this.brk[i] && (br >= 3 || zp > 0.004)) this.brk[i] = 1;
        }
      } else if (!this.on[i] && x[o + 1] - R > h0) {
        this.zp[i] = 0;
        this.brk[i] = 0;
      }
      if (!yieldOn || s.M.strength >= 1e6) this.zp[i] = 0;
      s.near =
        x[o + 1] - R - (h0 - this.zp[i] + s.loose) < 0.01 + Math.abs(vel[o + 1]) * dt * 2 + 0.1 * this.lengths[i];
    }
    for (let i = 0; i < n; i++)
      if (!this.gs[i].near) {
        this.on[i] = 0;
        this.stPrev[i] = 0;
        this.fnPrev[i] = 0;
      }
    this.near.length = 0;
    if (this.collideStatics || this.collideWith) {
      const reach = this.total + 0.01 + nrm(vel[0], vel[1], vel[2]) * dt;
      for (const c of W.colliders) {
        if (!c.enabled || c.owner === this || c === this.rootCollider) continue;
        const st = this.collideStatics && (c.static || c.kind === 'static');
        if (!st && !(this.collideWith && this.collideWith(c, this))) continue;
        const d5 = capsuleDist(c, x[0], x[1], x[2], this.cd5);
        if (d5[0] < reach + this.rmax) this.near.push(c);
      }
    }
  }
  _lift() {
    if (!this.collideGround) return;
    const { d, x, lengths: L } = this,
      G = this.world.ground,
      coatOn = this.world.on('soft.coat');
    let px = x[0],
      py = x[1],
      pz = x[2];
    for (let i = 0, o = 0; i < this.count; i++, o += 3) {
      const cl = this.rn[i + 1] + (coatOn ? 0.6 : this.P.rigidCoat) * this.coat[i];
      const top = G.surface(px + d[o] * L[i], pz + d[o + 2] * L[i]) + cl;
      if (py + d[o + 1] * L[i] < top - 1e-9 && G.surface(x[0], x[2]) < x[1]) {
        const sy = clamp((top - py) / L[i], -1, 1),
          hz = Math.sqrt(Math.max(0, 1 - sy * sy));
        let ax = d[o],
          az = d[o + 2],
          al = Math.hypot(ax, az);
        if (al < 1e-6 && i) {
          ax = d[o - 3];
          az = d[o - 1];
          al = Math.hypot(ax, az);
        }
        if (al < 1e-6) {
          ax = -1;
          az = 0;
          al = 1;
        }
        d[o] = (ax / al) * hz;
        d[o + 1] = sy;
        d[o + 2] = (az / al) * hz;
      }
      px += d[o] * L[i];
      py += d[o + 1] * L[i];
      pz += d[o + 2] * L[i];
    }
  }
  _width(i, xx, coat) {
    const R = this.rn[i + 1] + coat,
      s = clamp(xx, 0.05 * coat, Math.min(R, coat));
    return this.fill * 2 * Math.sqrt(s * (2 * R - s));
  }
  _coatX(p, coat) {
    return Math.min(this.cmax, furC(this.furK, p)) * coat;
  }
  _contact() {
    let c = this.pool[this.nc];
    if (!c)
      c = this.pool[this.nc] = {
        n: new Float64Array(3),
        t1: new Float64Array(3),
        t2: new Float64Array(3),
        Jn: new Float64Array(this.nd),
        J1: new Float64Array(this.nd),
        J2: new Float64Array(this.nd),
        i: 0,
        s: 1,
        nj: 0,
        vn: 0,
        v1: 0,
        v2: 0,
      };
    this.nc++;
    c.other = null;
    c.fp = Infinity;
    c.gp = 0;
    c.extra = 0;
    c.fn = 0;
    c.f1 = 0;
    c.f2 = 0;
    c.ground = false;
    c.lim = 0;
    c.dep = undefined;
    c.b1 = c.b2 = 0;
    c.held = false;
    return c;
  }
  _jac(J, i, s, n) {
    const t = this.t;
    for (let q = 0; q <= i; q++) {
      const w = q === i ? s : 1;
      J[2 * q] = w * dot(t, 6 * q, n, 0);
      J[2 * q + 1] = w * dot(t, 6 * q + 3, n, 0);
    }
  }
  _frame(c, i, s, vx, vy, vz) {
    c.i = i;
    c.s = s;
    c.nj = 2 * i + 2;
    const n = c.n,
      a = c.t1,
      b = c.t2;
    if (Math.abs(n[1]) < 0.9) {
      a[0] = -n[2];
      a[1] = 0;
      a[2] = n[0];
    } else {
      a[0] = n[1];
      a[1] = -n[0];
      a[2] = 0;
    }
    let l = nrm(a[0], a[1], a[2]);
    a[0] /= l;
    a[1] /= l;
    a[2] /= l;
    c.vn = vx * n[0] + vy * n[1] + vz * n[2];
    const ux = vx - c.vn * n[0],
      uy = vy - c.vn * n[1],
      uz = vz - c.vn * n[2],
      ul = nrm(ux, uy, uz);
    if (ul > 1e-6) {
      a[0] = ux / ul;
      a[1] = uy / ul;
      a[2] = uz / ul;
    }
    b[0] = n[1] * a[2] - n[2] * a[1];
    b[1] = n[2] * a[0] - n[0] * a[2];
    b[2] = n[0] * a[1] - n[1] * a[0];
    c.v1 = vx * a[0] + vy * a[1] + vz * a[2];
    c.v2 = vx * b[0] + vy * b[1] + vz * b[2];
    this._jac(c.Jn, i, s, n);
    this._jac(c.J1, i, s, a);
    this._jac(c.J2, i, s, b);
    let mob = 0;
    for (let q = 0; q < c.nj; q++) mob += c.Jn[q] * c.Jn[q];
    return mob;
  }
  _elastic(c, dl, k, zeta, mref, h, bias) {
    const kmax = (6 * mref) / (h * h);
    if (k > kmax) k = kmax;
    c.k = k;
    const cd = 2 * zeta * Math.sqrt(k * mref),
      G = cd + h * k;
    let d0 = dl;
    if (bias && (k * d0) / G > this.P.contactPush + 0) d0 = (this.P.contactPush * G) / k;
    c.ge = G;
    c.fe = k * d0 - G * c.vn;
    c.gt = (50 * mref) / h;
  }
  _sub(h, g, rx = this.x[0], ry = this.x[1], rz = this.x[2], vx = 0, vy = 0, vz = 0) {
    const n = this.count,
      nd = this.nd,
      L = this.lengths;
    const { d, v, r, rv, t, m, mu, f, gi, fe, sf, sg, ac, tg, gc, x, vel, acc, A0, A, b0, b, wind } = this;
    const W = this.world,
      P = this.P;
    const E = this.dry ? null : this.load3;
    let ix = 0,
      iy = 0,
      iz = 0;
    for (let i = 0, o = 0; i < n; i++, o += 3) {
      const dx = d[o],
        dy = d[o + 1],
        dz = d[o + 2];
      const sp2 = v[o] * v[o] + v[o + 1] * v[o + 1] + v[o + 2] * v[o + 2],
        ra = dot(v, o, d, o);
      v[o] -= ra * dx;
      v[o + 1] -= ra * dy;
      v[o + 2] -= ra * dz;
      const s2 = v[o] * v[o] + v[o + 1] * v[o + 1] + v[o + 2] * v[o + 2];
      if (s2 > 1e-20 && sp2 > s2) {
        const k = Math.min(1.05, Math.sqrt(sp2 / s2));
        v[o] *= k;
        v[o + 1] *= k;
        v[o + 2] *= k;
      }
      let ux, uy, uz;
      if (dy < 0.9 && dy > -0.9) {
        ux = -dz;
        uy = 0;
        uz = dx;
      } else {
        ux = 0;
        uy = dz;
        uz = -dy;
      }
      const l = nrm(ux, uy, uz);
      ux /= l;
      uy /= l;
      uz /= l;
      const q = 6 * i;
      t[q] = ux;
      t[q + 1] = uy;
      t[q + 2] = uz;
      t[q + 3] = dy * uz - dz * uy;
      t[q + 4] = dz * ux - dx * uz;
      t[q + 5] = dx * uy - dy * ux;
      const cc = -dot(v, o, v, o) / L[i];
      ac[o] = cc * dx;
      ac[o + 1] = cc * dy;
      ac[o + 2] = cc * dz;
      let fx = E ? E[o + 3] : 0,
        fy = (E ? E[o + 4] : 0) - m[i] * g,
        fz = E ? E[o + 5] : 0,
        cn = 0;
      if (this.airDrag > 0) {
        const wx = vel[o + 3] - wind[o],
          wy = vel[o + 4] - wind[o + 1],
          wz = vel[o + 5] - wind[o + 2];
        const vt = wx * dx + wy * dy + wz * dz,
          nx = wx - vt * dx,
          ny = wy - vt * dy,
          nz = wz - vt * dz,
          sp = nrm(nx, ny, nz);
        const co = this.coat[i],
          D = 2 * (this.radii[i] + (this.coatMat.chainAero ?? 0.7) * co);
        const Re = Math.max(0.05, ((sp + 0.02) * D) / this.nu);
        const cd0 = this.cd ?? (co > 0 ? this.coatMat.chainCd : this.mat.cd) ?? 1.1;
        const base = this.airDrag * 0.5 * this.rho * D * L[i];
        cn = base * Math.max(sp, 0.02) * (cd0 + (Re < 2000 ? (P.lowRe / Math.cbrt(Re * Re)) * (1 - Re / 2000) : 0));
        const ct =
          base * (co > 0 ? P.axialDragFur : P.axialDrag) * Math.abs(vt) +
          (Re < 100 ? 0.5 * cn * Math.min(1, 20 / Re) : 0);
        const ax = -cn * nx - ct * vt * dx,
          ay = -cn * ny - ct * vt * dy,
          az = -cn * nz - ct * vt * dz;
        fx += ax;
        fy += ay;
        fz += az;
        ix -= ax * h;
        iy -= ay * h;
        iz -= az * h;
      }
      fe[o] = fx;
      fe[o + 1] = fy;
      fe[o + 2] = fz;
      gi[i] = cn;
      f[o] = fx - m[i] * acc[0];
      f[o + 1] = fy - m[i] * acc[1];
      f[o + 2] = fz - m[i] * acc[2];
    }
    if (this.collect) {
      const I = this.airImp;
      I[0] += ix;
      I[1] += iy;
      I[2] += iz;
    }
    {
      let a = 0,
        bb = 0,
        c = 0,
        s = 0;
      for (let i = n - 1; i >= 0; i--) {
        const o = 3 * i;
        sf[o] = a += f[o];
        sf[o + 1] = bb += f[o + 1];
        sf[o + 2] = c += f[o + 2];
      }
      for (let i = n - 1; i >= 0; i--) sg[i] = s += gi[i];
    }
    for (let i = 0; i < n; i++) {
      const o = 3 * i,
        q = 6 * i;
      let fx = sf[o],
        fy = sf[o + 1],
        fz = sf[o + 2];
      const r0i = 2 * i * nd,
        r1i = r0i + nd;
      for (let j = 0; j < n; j++) {
        const mj = i > j ? i : j,
          mm = mu[mj],
          p = 3 * j;
        fx -= mm * ac[p];
        fy -= mm * ac[p + 1];
        fz -= mm * ac[p + 2];
        if (j > i) continue;
        const mi = mm + h * sg[mj],
          qj = 6 * j;
        A0[r0i + 2 * j] = mi * dot(t, q, t, qj);
        if (j < i) A0[r0i + 2 * j + 1] = mi * dot(t, q, t, qj + 3);
        A0[r1i + 2 * j] = mi * dot(t, q + 3, t, qj);
        A0[r1i + 2 * j + 1] = mi * dot(t, q + 3, t, qj + 3);
      }
      b0[2 * i] = h * (t[q] * fx + t[q + 1] * fy + t[q + 2] * fz);
      b0[2 * i + 1] = h * (t[q + 3] * fx + t[q + 4] * fy + t[q + 5] * fz);
    }
    for (let i = 0; i < n; i++) {
      const o = 3 * i,
        tone = Math.max(0, this.tone[i]);
      let K = this.k[i] * tone,
        C = this.c[i] * Math.sqrt(tone);
      if (i === 0) {
        tg[0] = r[0];
        tg[1] = r[1];
        tg[2] = r[2];
      } else arcRot(r, o - 3, d, o - 3, r, o, tg, o);
      const dx = d[o],
        dy = d[o + 1],
        dz = d[o + 2];
      let cx = dy * tg[o + 2] - dz * tg[o + 1],
        cy = dz * tg[o] - dx * tg[o + 2],
        cz = dx * tg[o + 1] - dy * tg[o];
      let sn = nrm(cx, cy, cz);
      const cs = dot(d, o, tg, o),
        th = Math.atan2(sn, cs);
      if (sn < 1e-9 && cs < 0) {
        cx = t[6 * i];
        cy = t[6 * i + 1];
        cz = t[6 * i + 2];
        sn = 1;
      }
      if (this.maxBend > 0 && th > this.maxBend) {
        const kl = this.inertia[i] * 2000 + K;
        K += kl * (1 - this.maxBend / th);
        C += 0.5 * Math.sqrt(kl * this.inertia[i]);
      }
      let tq0 = gc[o],
        tq1 = gc[o + 1],
        tq2 = gc[o + 2];
      if (sn > 1e-12) {
        const s = (K * th) / sn;
        tq0 += cx * s;
        tq1 += cy * s;
        tq2 += cz * s;
      }
      const il = 1 / L[i];
      const ex = (v[o] - rv[o]) * il,
        ey = (v[o + 1] - rv[o + 1]) * il,
        ez = (v[o + 2] - rv[o + 2]) * il;
      let wx = dy * ez - dz * ey,
        wy = dz * ex - dx * ez,
        wz = dx * ey - dy * ex;
      if (i) {
        const p = o - 3,
          jl = 1 / L[i - 1],
          gx = (v[p] - rv[p]) * jl,
          gy = (v[p + 1] - rv[p + 1]) * jl,
          gz = (v[p + 2] - rv[p + 2]) * jl;
        wx -= d[p + 1] * gz - d[p + 2] * gy;
        wy -= d[p + 2] * gx - d[p] * gz;
        wz -= d[p] * gy - d[p + 1] * gx;
      }
      tq0 -= C * wx;
      tq1 -= C * wy;
      tq2 -= C * wz;
      const KC = h * C + h * h * K;
      this._tq(i, tq0 * h, tq1 * h, tq2 * h);
      if (i) this._tq(i - 1, -tq0 * h, -tq1 * h, -tq2 * h);
      if (KC > 0) {
        const I2 = 2 * i,
          kk = KC * il * il;
        A0[I2 * nd + I2] += kk;
        A0[(I2 + 1) * nd + I2 + 1] += kk;
        if (i) {
          const jl = 1 / L[i - 1],
            P2 = I2 - 2,
            kp = KC * jl * jl;
          A0[P2 * nd + P2] += kp;
          A0[(P2 + 1) * nd + P2 + 1] += kp;
          for (let a = 0; a < 2; a++) {
            const qa = 6 * i + 3 * a,
              ax = dy * t[qa + 2] - dz * t[qa + 1],
              ay = dz * t[qa] - dx * t[qa + 2],
              az = dx * t[qa + 1] - dy * t[qa];
            for (let bb = 0; bb < 2; bb++) {
              const qb = 6 * i - 6 + 3 * bb,
                p = o - 3;
              const bx = d[p + 1] * t[qb + 2] - d[p + 2] * t[qb + 1],
                by = d[p + 2] * t[qb] - d[p] * t[qb + 2],
                bz = d[p] * t[qb + 1] - d[p + 1] * t[qb];
              A0[(I2 + a) * nd + P2 + bb] -= KC * il * jl * (ax * bx + ay * by + az * bz);
            }
          }
        }
      }
    }
    for (let i = 0; i < nd; i++) A0[i * nd + i] *= 1 + 1e-9;
    this.nc = 0;
    const coatOn = W.on('soft.coat');
    for (let i = 0; i < n; i++) {
      const s = this.gs[i];
      s.rec = null;
      if (!s.near) continue;
      const o = 3 * i + 3,
        M = s.M,
        solid = M.strength >= 1e6;
      const coat = coatOn ? this.coat[i] : 0,
        rc = this.rn[i + 1] + (coatOn ? 0 : this.coat[i] * this.P.rigidCoat);
      const floor = s.h0 - this.zp[i] + s.loose;
      const dlv = floor - (x[o + 1] - rc - coat),
        dv = vel[o + 1];
      const len = L[i],
        slope = s.ny;
      const depth = solid ? 0 : Math.max(0, s.h0 - (x[o + 1] - rc - coat));
      if (dlv - Math.min(dv, 0) * h + 1e-4 * (1 + len * 10) < 0 && !(depth > 0.003)) continue;
      const c = this._contact();
      c.ground = true;
      c.gs = s;
      c.n[0] = s.nx;
      c.n[1] = s.ny;
      c.n[2] = s.nz;
      const mob = this._frame(c, i, 1, vel[o], vel[o + 1], vel[o + 2]);
      if (mob < 1e-3) {
        this.nc--;
        continue;
      }
      const mref = this._mref(i),
        dl = dlv * slope;
      const crust = M.crust > 0 && !this.brk[i];
      const sig = solid ? Infinity : yieldPressure(M, this.zp[i], s.gain);
      let area, k;
      const kg = M.stiffness;
      if (coat > 0) {
        const xmax = this.cmax * coat;
        const xs = clamp(Math.max(dl, dl - c.vn * h), 0.1 * coat, xmax);
        area = len * this._width(i, xs, coat);
        k = (area * furP(this.furK, xs / coat)) / xs;
        c.crustF = crust ? len * this._width(i, xmax, coat) * M.crust * s.gain : Infinity;
        let fy = Infinity,
          xy = 0;
        if (!solid && !crust) {
          xy = Math.min(xmax, this._coatX(sig, coat));
          const ay = len * this._width(i, xy, coat);
          fy = ay * sig;
          c.ay = ay;
        }
        if (dl > xmax) {
          const fm = len * this._width(i, xmax, coat) * furP(this.furK, this.cmax),
            kc = Math.min(kg * area, (6 * mref) / (h * h));
          this._elastic(c, (fm + kc * (dl - xmax)) / kc, kc, 1, mref, h, fy === Infinity);
        } else this._elastic(c, dl, k, this.coatMat.chainContactDamping ?? 0.8, mref, h, false);
        c.xy = xy;
        c.fy = fy;
      } else {
        area = len * 2 * rc * P.bareBearing;
        this._elastic(c, dl, kg * area, Math.max(0.7, M.damping), mref, h, solid || crust);
        c.crustF = crust ? M.crust * s.gain * area : Infinity;
        c.fy = !solid && !crust ? sig * area : Infinity;
        c.ay = area;
        c.xy = c.fy === Infinity ? 0 : c.fy / c.k;
      }
      c.area = area;
      c.dl = dl;
      c.coat = coat;
      c.rc = rc;
      if (c.fy < Infinity && this.zp[i] < 0.92 * M.layer) {
        const vin = Math.max(0, -c.vn),
          inert = M.drag * M.density * vin * vin * c.ay;
        const hard = ((yieldPressure(M, this.zp[i] + 0.002, s.gain) - sig) / 0.002) * c.ay;
        const kr = (M.creep > 0 ? ((c.fy * M.creep) / Math.max(0.02, 0.25 * M.layer)) * 0.5 : 0) + hard * h;
        c.gp = kr;
        c.fp = c.fy + inert - kr * c.vn;
      }
      const intact = M.crust > 0 && !this.brk[i];
      c.mu = (coat > 0 ? this.coatMat.mu : M.crust > 0 && !intact ? 0.7 : M.mu) * this.muScale;
      c.muk = (coat > 0 ? this.coatMat.mu * 0.9 : M.crust > 0 && !intact ? 0.6 : M.muSlip) * this.muScale;
      if (!solid && !intact) {
        const coh =
          (M.crust > 0 ? 300 : M.cohesion) * (c.ay || area) * (coat > 0 ? (this.coatMat.chainCohesion ?? 0.2) : 1);
        const dep = Math.max(0, depth - c.xy),
          R = rc + coat - c.xy;
        const bur = Math.min(dep, 2 * R);
        let pl = 0;
        if (bur > 0) {
          const ax = d[3 * i],
            az = d[3 * i + 2],
            al = Math.hypot(ax, az);
          const across = al > 1e-6 ? Math.abs(ax * c.t1[2] - az * c.t1[0]) : 0;
          const wc = 2 * Math.sqrt(bur * (2 * R - bur)) * (coat > 0 ? this.fill : 1);
          const lead = i === 0 || !this.on[i - 1] ? 0.5 : P.axialPlough;
          const wf =
            len * across +
            Math.min(1, lead) *
              wc *
              (al > 1e-6 ? (Math.abs(ax * c.t1[0] + az * c.t1[2]) / al) * Math.min(1, al) + (1 - Math.min(1, al)) : 1);
          pl = wf * bur * M.shape * ploughPressure(M, dep - 0.5 * bur, Math.abs(c.v1), s.gain);
        }
        c.coh = coh;
        c.extra = pl;
        c.dep = dep;
      } else c.coh = 0;
      c.depth = c.dep ?? depth;
      c.mode = this.stPrev[i] & 3;
      c.tm = this.stPrev[i] >> 2;
      c.fn = this.fnPrev[i];
      if (c.fp === Infinity && c.mode === 2) c.mode = 1;
      if (c.tm === 1) {
        const ex = x[o] - this.anc[o - 3],
          ey = x[o + 1] - this.anc[o - 2],
          ez = x[o + 2] - this.anc[o - 1],
          kb = 0.2 / h;
        const b1 = kb * (ex * c.t1[0] + ey * c.t1[1] + ez * c.t1[2]),
          b2 = kb * (ex * c.t2[0] + ey * c.t2[1] + ez * c.t2[2]);
        const lim = (2 * (c.mu * c.fn + c.coh + c.extra)) / c.gt;
        if (Math.hypot(b1, b2) <= lim) {
          c.b1 = b1;
          c.b2 = b2;
          c.held = true;
        }
      }
      c.ax = x[o];
      c.ay = x[o + 1];
      c.az = x[o + 2];
      if (c.mode === 0 && (c.fe > 0 || dl > 0)) {
        c.mode = c.fe > c.fp ? 2 : 1;
        if (c.fn <= 0) c.fn = Math.max(0, Math.min(c.fe, c.fp));
      }
      s.rec = c;
    }
    for (const ob of this.near)
      for (let i = 0; i < n; i++) {
        const o = 3 * i,
          st = segSeg(
            x[o],
            x[o + 1],
            x[o + 2],
            x[o + 3],
            x[o + 4],
            x[o + 5],
            ob.a[0],
            ob.a[1],
            ob.a[2],
            ob.b[0],
            ob.b[1],
            ob.b[2],
            this.st2,
          );
        let s = st[0];
        const u = st[1];
        if (i === 0 && s < 0.5) s = 0.5;
        const px = x[o] + (x[o + 3] - x[o]) * s,
          py = x[o + 1] + (x[o + 4] - x[o + 1]) * s,
          pz = x[o + 2] + (x[o + 5] - x[o + 2]) * s;
        const q = capsuleDist(ob, px, py, pz, this.cd5);
        const coat = coatOn ? this.coat[i] : 0,
          rc = this.rn[i] + (this.rn[i + 1] - this.rn[i]) * s + (coatOn ? 0 : this.coat[i] * P.rigidCoat);
        const dl = coat + rc - q[0];
        let wx = vel[o] + (vel[o + 3] - vel[o]) * s,
          wy = vel[o + 1] + (vel[o + 4] - vel[o + 1]) * s,
          wz = vel[o + 2] + (vel[o + 5] - vel[o + 2]) * s;
        if (!ob.static) {
          wx -= ob.va[0] + (ob.vb[0] - ob.va[0]) * u;
          wy -= ob.va[1] + (ob.vb[1] - ob.va[1]) * u;
          wz -= ob.va[2] + (ob.vb[2] - ob.va[2]) * u;
        }
        if (dl + nrm(wx, wy, wz) * h + 1e-5 < 0) continue;
        const c = this._contact();
        c.other = ob;
        c.u = u;
        c.n[0] = q[1];
        c.n[1] = q[2];
        c.n[2] = q[3];
        const mob = this._frame(c, i, s, wx, wy, wz);
        if (mob < 1e-3) {
          this.nc--;
          continue;
        }
        const mref = this._mref(i);
        c.px = px;
        c.py = py;
        c.pz = pz;
        c.dl = dl;
        c.coat = coat;
        c.crustF = Infinity;
        c.coh = 0;
        const xmax = this.cmax * coat;
        if (coat > 0 && dl <= xmax) {
          const xs = clamp(Math.max(dl, dl - c.vn * h), 0.1 * coat, xmax);
          c.area = L[i] * this._width(i, xs, coat);
          this._elastic(
            c,
            dl,
            (c.area * furP(this.furK, xs / coat)) / xs,
            this.coatMat.chainContactDamping ?? 0.8,
            mref,
            h,
            false,
          );
        } else {
          c.area = L[i] * 2 * Math.max(rc, 1e-5);
          const kc = (4 * mref) / (h * h);
          const fm = coat > 0 ? L[i] * this._width(i, xmax, coat) * furP(this.furK, this.cmax) : 0;
          const G = kc * h * 1.5;
          c.k = kc;
          c.ge = G;
          const bias = Math.min(((dl - xmax) / h) * 0.5, P.contactPush);
          c.fe = fm + G * (bias - c.vn);
          if (dl - xmax < 0) c.fe = G * ((dl - xmax) / h - c.vn) + 0;
          c.gt = (50 * mref) / h;
        }
        c.mu = (coat > 0 ? this.coatMat.mu : 0.5) * this.muScale;
        c.muk = c.mu * 0.9;
        c.mode = c.fe > 0 ? 1 : 0;
        c.tm = 0;
      }
    const scale = this.mscale;
    if (this.nc === 0) {
      A.set(A0);
      b.set(b0);
      chol(A, nd, scale);
      cholSolve(A, b, nd);
    } else this._solveContacts(h, !W.on('ground.grip'));
    const T = this.tq;
    for (let i = 0, o = 0; i < n; i++, o += 3) {
      const a0 = b[2 * i],
        a1 = b[2 * i + 1],
        q = 6 * i;
      for (let a = 0; a < 3; a++) v[o + a] += a0 * t[q + a] + a1 * t[q + 3 + a];
    }
    let cx = 0,
      cy = 0,
      cz = 0;
    for (let i = 0, o = 0; i < n; i++, o += 3) {
      const a0 = b[2 * i],
        a1 = b[2 * i + 1],
        q = 6 * i;
      cx += a0 * t[q] + a1 * t[q + 3];
      cy += a0 * t[q + 1] + a1 * t[q + 4];
      cz += a0 * t[q + 2] + a1 * t[q + 5];
      const imp0 = (fe[o] - gi[i] * cx) * h,
        imp1 = (fe[o + 1] - gi[i] * cy) * h,
        imp2 = (fe[o + 2] - gi[i] * cz) * h;
      const lx = x[o + 3] - x[0],
        ly = x[o + 4] - x[1],
        lz = x[o + 5] - x[2];
      T[0] += imp0;
      T[1] += imp1;
      T[2] += imp2;
      T[3] += ly * imp2 - lz * imp1;
      T[4] += lz * imp0 - lx * imp2;
      T[5] += lx * imp1 - ly * imp0;
      const sx = m[i] * (cx + acc[0] * h),
        sy = m[i] * (cy + acc[1] * h),
        sz = m[i] * (cz + acc[2] * h);
      T[6] += ly * sz - lz * sy;
      T[7] += lz * sx - lx * sz;
      T[8] += lx * sy - ly * sx;
      for (let a = 0; a < 3; a++) d[o + a] += (h * v[o + a]) / L[i];
      const l = 1 / nrm(d[o], d[o + 1], d[o + 2]);
      d[o] *= l;
      d[o + 1] *= l;
      d[o + 2] *= l;
    }
    if (E) {
      T[0] += E[0] * h;
      T[1] += E[1] * h;
      T[2] += E[2] * h;
    }
    this.on.fill(0);
    this.squeeze.fill(0);
    this.stPrev.fill(0);
    this.fnPrev.fill(0);
    for (let k = 0; k < this.nc; k++) {
      const c = this.pool[k],
        i = c.i;
      const fx = c.fn * c.n[0] + c.f1 * c.t1[0] + c.f2 * c.t2[0],
        fy = c.fn * c.n[1] + c.f1 * c.t1[1] + c.f2 * c.t2[1],
        fz = c.fn * c.n[2] + c.f1 * c.t1[2] + c.f2 * c.t2[2];
      const o = 3 * i,
        lx = x[o] + (x[o + 3] - x[o]) * c.s - x[0],
        ly = x[o + 1] + (x[o + 4] - x[o + 1]) * c.s - x[1],
        lz = x[o + 2] + (x[o + 5] - x[o + 2]) * c.s - x[2];
      T[0] += fx * h;
      T[1] += fy * h;
      T[2] += fz * h;
      T[3] += (ly * fz - lz * fy) * h;
      T[4] += (lz * fx - lx * fz) * h;
      T[5] += (lx * fy - ly * fx) * h;
      const end = c.dl - c.vn1 * h;
      let sq = c.coat > 0 ? clamp(end / c.coat, 0, 1) : 0;
      if (c.ground) {
        const s = c.gs,
          M = s.M;
        this.on[i] = c.fn > 0 ? 1 : 0;
        this.fnPrev[i] = c.fn;
        this.stPrev[i] = (c.fn > 0 ? c.mode : 0) | (c.tm << 2);
        if (c.tm === 1 && !c.held) {
          this.anc[o] = c.ax;
          this.anc[o + 1] = c.ay;
          this.anc[o + 2] = c.az;
        }
        if (c.crustF < Infinity && c.fn > c.crustF) {
          this.brk[i] = 1;
          if (!this.dry)
            W.emit({
              type: 'break',
              collider: this._cname(i),
              pos: [x[o + 3], s.h0, x[o + 5]],
              radius: s.rad,
              pressure: c.fn / c.area,
            });
        }
        if (c.fp < Infinity && c.fn > 0) {
          const adv = (end - c.xy) / c.n[1];
          if (c.mode === 2 && adv > 0) {
            const zn = Math.min(0.92 * M.layer, this.zp[i] + adv);
            this.zp[i] = zn;
            s.dF += adv;
            if (c.coat > 0) sq = c.xy / c.coat;
          }
        }
        this.gforce[o] += fx * h;
        this.gforce[o + 1] += fy * h;
        this.gforce[o + 2] += fz * h;
        if (c.fn > 0 || (c.extra > 0 && (c.f1 || c.f2))) {
          s.hit = true;
          s.area = c.fp < Infinity ? c.ay : c.area;
          s.slip = c.tm === 2 ? c.sp : 0;
          s.limit = isFinite(c.lim) ? c.lim : 0;
          s.grip = c.lim > 0 && isFinite(c.lim) ? Math.min(1, Math.hypot(c.f1, c.f2) / c.lim) : 0;
          s.yb = x[o + 4] - c.rc - c.coat + sq * c.coat;
          s.gap = Math.max(-1, Math.min(0, -(end - this.cmax * c.coat)));
          s.k2 = c.k;
        }
      } else if (c.fn > 0) {
        if (!c.other.static && c.other.kind !== 'static' && isFinite(c.other.mass))
          c.other.push((-fx * h) / W.dt, (-fy * h) / W.dt, (-fz * h) / W.dt, c.u);
        if (this.recordOthers)
          this.others.push(
            contactRecord({
              collider: this._cname(i),
              other: c.other.name,
              material: c.other.material,
              pos: [c.px, c.py, c.pz],
              normal: [...c.n],
              force: [fx, fy, fz],
              area: c.area,
              pressure: c.fn / c.area,
              gap: 0,
              slip: c.tm === 2 ? c.sp : 0,
              grip: c.lim > 0 ? Math.min(1, Math.hypot(c.f1, c.f2) / c.lim) : 0,
              squeeze: sq,
              limit: c.lim,
              intended: false,
            }),
          );
      }
      if (sq > this.squeeze[i] && c.fn > 0) this.squeeze[i] = sq;
    }
    x[0] = rx;
    x[1] = ry;
    x[2] = rz;
  }
  _tq(j, a, b, c) {
    const { d, t, b0 } = this,
      u = 3 * j,
      q = 6 * j,
      s = 1 / this.lengths[j];
    const gx = (b * d[u + 2] - c * d[u + 1]) * s,
      gy = (c * d[u] - a * d[u + 2]) * s,
      gz = (a * d[u + 1] - b * d[u]) * s;
    b0[2 * j] += t[q] * gx + t[q + 1] * gy + t[q + 2] * gz;
    b0[2 * j + 1] += t[q + 3] * gx + t[q + 4] * gy + t[q + 5] * gz;
  }
  _mref(i) {
    return Math.max(this.m[i], this.A0[2 * i * this.nd + 2 * i], 0.25 * this.mass);
  }
  _cname(i) {
    return this.colliders[i] ? this.colliders[i].name : `${this.name}.${i}`;
  }
  _row(J, nj, f0, G, h) {
    const { A, b, nd } = this,
      hg = h * G;
    for (let i = 0; i < nj; i++) {
      const ji = J[i];
      if (ji === 0) continue;
      b[i] += h * ji * f0;
      if (hg !== 0) {
        const s = hg * ji,
          r = i * nd;
        for (let j = 0; j <= i; j++) A[r + j] += s * J[j];
      }
    }
  }
  _jdot(J, nj, b) {
    let s = 0;
    for (let i = 0; i < nj; i++) s += J[i] * b[i];
    return s;
  }
  _limits(c, noSlip, h) {
    const fn = c.fn,
      on = fn > 0 ? 1 : 0;
    const ex = on || c.depth > 0.003 ? c.extra : 0,
      co = on ? c.coh : 0;
    c.lim = c.mu * fn + co + ex;
    c.limk = c.muk * fn + 0.7 * co + ex;
    if (noSlip && c.ground && on) c.lim = c.limk = Infinity;
  }
  _solveContacts(h, noSlip) {
    const { A, A0, b, b0, nd, pool, nc } = this;
    for (let k = 0; k < nc; k++) {
      const c = pool[k];
      if (!c.ground) c.depth = 0;
      this._limits(c, noSlip, h);
      const sp = Math.hypot(c.v1, c.v2);
      c.sp0 = Math.max(sp, 1e-3);
      c.tm = c.lim > 0 ? (c.tm === 2 ? 2 : 1) : 0;
      c.flip = 0;
    }
    const maxIt = 6;
    for (let it = 0; it <= maxIt; it++) {
      A.set(A0);
      b.set(b0);
      for (let k = 0; k < nc; k++) {
        const c = pool[k];
        c.Fn0 = c.mode === 1 ? c.fe : c.mode === 2 ? c.fp : 0;
        c.Gn = c.mode === 1 ? c.ge : c.mode === 2 ? c.gp : 0;
        if (c.mode) this._row(c.Jn, c.nj, c.Fn0, c.Gn, h);
        if (c.tm === 1) {
          c.G1 = c.G2 = c.gt;
          c.T1 = -c.gt * (c.v1 + c.b1);
          c.T2 = -c.gt * (c.v2 + c.b2);
        } else if (c.tm === 2) {
          const G = Math.min(c.gt, c.limk / c.sp0);
          c.G1 = c.G2 = G;
          c.T1 = -G * c.v1;
          c.T2 = -G * c.v2;
        } else {
          c.G1 = c.G2 = c.T1 = c.T2 = 0;
        }
        if (c.tm) {
          this._row(c.J1, c.nj, c.T1, c.G1, h);
          this._row(c.J2, c.nj, c.T2, c.G2, h);
        }
      }
      chol(A, nd, this.mscale);
      cholSolve(A, b, nd);
      let changed = false;
      const last = it === maxIt;
      for (let k = 0; k < nc; k++) {
        const c = pool[k],
          dn = this._jdot(c.Jn, c.nj, b),
          d1 = this._jdot(c.J1, c.nj, b),
          d2 = this._jdot(c.J2, c.nj, b);
        c.vn1 = c.vn + dn;
        const fe = c.fe - c.ge * dn,
          fp = c.fp - c.gp * dn;
        const solved = c.mode ? c.Fn0 - c.Gn * dn : 0;
        let mode = fe <= 0 ? 0 : fp < fe ? 2 : 1;
        const want = mode === 0 ? 0 : mode === 1 ? fe : fp;
        const u1 = c.v1 + d1,
          u2 = c.v2 + d2,
          sp = Math.hypot(u1, u2);
        c.f1 = c.T1 - c.G1 * d1;
        c.f2 = c.T2 - c.G2 * d2;
        c.sp = sp;
        if (last) {
          c.fn = solved;
          continue;
        }
        const ftol = 1e-3 * (Math.abs(want) + this.mass * 1e-3);
        if (
          mode !== c.mode &&
          (Math.abs(want - solved) > ftol * 0.1 || c.mode === 0) &&
          !(++c.flip > 4 && mode > c.mode)
        ) {
          c.mode = mode;
          changed = true;
        }
        c.fn = c.mode ? (c.mode === 1 ? Math.max(0, fe) : Math.max(0, fp)) : 0;
        const oldL = c.lim;
        this._limits(c, noSlip, h);
        const ft = Math.hypot(c.f1, c.f2);
        if (c.lim <= 0) {
          if (c.tm) {
            c.tm = 0;
            changed = true;
          }
          continue;
        }
        if (c.tm === 0) {
          if (sp > 0.05 && c.lim < Infinity) {
            c.tm = 2;
            c.sp0 = sp;
          } else c.tm = 1;
          changed = true;
        } else if (c.tm === 1) {
          if (ft > c.lim * 1.01 + 1e-12) {
            c.tm = 2;
            c.sp0 = Math.max(ft / c.gt, c.limk / c.gt, 1e-4);
            c.sp0 = Math.max(c.sp0, Math.hypot(c.v1, c.v2));
            changed = true;
          }
        } else {
          const ratio = sp / c.sp0;
          if (c.lim === Infinity || c.limk / Math.max(sp, 1e-9) >= c.gt) {
            c.tm = 1;
            changed = true;
          } else if (Math.abs(ratio - 1) > 0.03 || Math.abs(c.lim - oldL) > 0.03 * c.lim) {
            c.sp0 = Math.max(sp, c.sp0 * 0.2);
            changed = true;
          }
        }
      }
      if (!changed) {
        for (let k = 0; k < nc; k++) {
          const c = pool[k];
          c.fn = c.mode ? c.Fn0 - c.Gn * (c.vn1 - c.vn) : 0;
        }
        break;
      }
    }
  }
  contacts(out) {
    for (const r of this.gother || []) out.push(r);
    if (!this.colliders.length) for (const r of this.grec || []) if (r) out.push(r);
  }
  _report(dt) {
    const G = this.world.ground,
      hist = this.world.on('ground.history') && this.world.on('ground.yield');
    this.grec ||= new Array(this.count).fill(null);
    let tot = 0,
      cx = 0,
      cy = 0,
      cz = 0,
      first = -1;
    for (let i = 0; i < this.count; i++) {
      const s = this.gs[i],
        o = 3 * i,
        x = this.x;
      let rec = null;
      if (s.hit) {
        const fn = this.gforce[o + 1];
        const sm = this.stampAt,
          px = x[o + 3],
          pz = x[o + 5];
        if (
          hist &&
          G.nx &&
          this.on[i] &&
          this.zp[i] > 1e-4 &&
          (s.dF > 0 || s.slip > 0.005) &&
          (Math.hypot(px - sm[o], pz - sm[o + 2]) > 0.6 * G.cell || this.zp[i] > sm[o + 1] + 3e-4)
        ) {
          sm[o] = px;
          sm[o + 1] = this.zp[i];
          sm[o + 2] = pz;
          const wdt = Math.max(
            G.cell * 0.75,
            (0.5 * s.area) /
              this.lengths[i] /
              (this.coat[i] > 0 && this.world.on('soft.coat') ? Math.max(this.fill, 0.6) : 1),
          );
          let ax = x[o + 3] - x[o],
            az = x[o + 5] - x[o + 2];
          const al = Math.hypot(ax, az);
          if (al > 1e-6) {
            ax /= al;
            az /= al;
          } else {
            ax = 1;
            az = 0;
          }
          const yb = s.h0 - this.zp[i];
          G.stamp(
            x[o + 3] - ax * 0.25 * al,
            x[o + 5] - az * 0.25 * al,
            yb,
            Math.max(wdt, 0.75 * al),
            wdt,
            ax,
            az,
            0.4,
            true,
          );
        }
        rec = this.grec[i] || contactRecord({ collider: this._cname(i), squeeze: 0, limit: 0, intended: false });
        rec.material = s.M.name;
        rec.pos[0] = px;
        rec.pos[1] = s.yb;
        rec.pos[2] = pz;
        rec.normal[0] = s.nx;
        rec.normal[1] = s.ny;
        rec.normal[2] = s.nz;
        rec.force[0] = this.gforce[o];
        rec.force[1] = fn;
        rec.force[2] = this.gforce[o + 2];
        rec.area = s.area;
        rec.pressure = s.area > 0 ? Math.max(0, fn) / s.area : 0;
        rec.sink = this.zp[i];
        rec.gap = this.zp[i] > 0 ? 0 : Math.min(0, s.gap + fn / s.k2);
        rec.slip = s.slip;
        rec.grip = s.grip;
        rec.limit = s.limit;
        rec.squeeze = this.squeeze[i];
        if (fn > 0) {
          tot += fn;
          cx += fn * x[o + 3];
          cy += fn * s.yb;
          cz += fn * x[o + 5];
          if (first < 0) first = i;
        }
      }
      this.grec[i] = rec;
      if (!rec) this.stampAt[o + 1] = -1;
      if (this.colliders[i]) this.colliders[i].contact = rec;
    }
    if (this.events) {
      const thr = 0.05 * this.mass * 9.81;
      if (!this.touching && tot > 2 * thr) {
        this.touching = true;
        this.tpos = [cx / tot, cy / tot, cz / tot];
        this.world.emit({
          type: 'touchdown',
          collider: this._cname(first),
          pos: this.tpos.slice(),
          vel: [this.vel[0], this.vel[1], this.vel[2]],
          force: tot,
        });
      } else if (this.touching && tot < thr) {
        this.touching = false;
        this.world.emit({
          type: 'liftoff',
          collider: this._cname(this.count - 1),
          pos: (this.tpos || [0, 0, 0]).slice(),
          vel: [this.vel[0], this.vel[1], this.vel[2]],
          force: 0,
        });
      }
    }
    this.gother = this.others.slice();
  }
  save() {
    const s = {};
    for (const k of SAVED) if (typeof this[k] !== 'function') s[k] = cloneState(this[k]);
    return s;
  }
  load(s) {
    for (const k in s) {
      const v = s[k];
      if (ArrayBuffer.isView(v)) this[k].set(v);
      else this[k] = cloneState(v);
    }
    this.nodes.set(this.out);
  }
}

export function chainPreset(kind, o = {}) {
  const P = Object.fromEntries(
    Object.entries(MATS.chain)
      .filter(([k]) => k !== 'kind')
      .map(([k, v]) => [k, v.value]),
  );
  const { length, bodyMass = 5.5, ...rest } = o;
  const norm = (a, tot) => {
    const s = a.reduce((x, y) => x + y, 0);
    return a.map((v) => (v * tot) / s);
  };
  if (kind === 'foxTail') {
    const n = o.count ?? 9,
      len = length ?? 0.37,
      idx = [...Array(n).keys()],
      u = (i) => i / (n - 1);
    return {
      name: 'tail',
      kind: 'tail',
      count: n,
      lengths: norm(
        idx.map((i) => 0.8 + 0.4 * Math.sin((Math.PI * (i + 0.5)) / n)),
        len,
      ),
      masses: norm(
        idx.map((i) => Math.pow(1 - 0.85 * u(i), 1.3)),
        P.foxTailMass * bodyMass,
      ),
      radii: [...idx, n].map((i) => 0.016 - 0.0125 * (i / n)),
      coat: idx.map((i) => 0.04 + 0.018 * Math.sin((Math.PI * (i + 0.5)) / n)),
      stiffness: { hz: idx.map((i) => P.foxTailFreq * (1 + 0.6 * u(i))) },
      damping: P.foxTailDamping,
      gravityComp: 0.95,
      maxBend: 1.1,
      ...rest,
    };
  }
  if (kind === 'whisker') {
    const n = o.count ?? 4,
      len = length ?? 0.07,
      r0 = 1e-4,
      r1 = 0.2e-4;
    return {
      name: 'whisker',
      kind: 'whisker',
      count: n,
      colliders: false,
      material: 'whisker',
      lengths: Array(n).fill(len / n),
      radii: [...Array(n + 1).keys()].map((i) => r0 + (r1 - r0) * (i / n)),
      stiffness: 'material',
      ...rest,
    };
  }
  throw new Error('unknown chain preset ' + kind);
}
