import { PHASE, contactRecord } from './world.js';
import { clamp, segSeg, cloneState } from './util.js';
import PLANT_MATERIALS from './materials-plants.js';

const TUNABLE = [
  'mu',
  'setGain',
  'maxSet',
  'kinkGain',
  'snowHold',
  'snowSlope',
  'snowTilt',
  'snowShake',
  'snowShed',
  'snowPowder',
];
const FILL = [
  'mu',
  'setGain',
  'maxSet',
  'kinkGain',
  'snowHold',
  'snowSlope',
  'snowTilt',
  'snowShake',
  'snowShed',
  'snowPowder',
  'stemLength',
  'stemRadius',
  'taper',
];
const SAVED = [
  'dir',
  'om',
  'pos',
  'rest',
  'set',
  'base',
  'frame',
  'baseVel',
  'wind',
  'mSnow',
  'snowV',
  'snowA',
  'shed0',
];
const SCALARS = [
  'acc',
  'wctr',
  'asleep',
  'still',
  'touched',
  'load',
  'grounded',
  'hasSnowLive',
  'fresh',
  'vmax',
  'jam',
  'use',
  'raw',
];
const HELD_PRESTRESS = 0.6;

export class Plants {
  constructor(world, opts = {}) {
    this.name = 'plants';
    this.phase = PHASE.plants;
    this.world = world;
    this.opts = opts;
    world.materials.extend(PLANT_MATERIALS);
    const mats = world.materials;
    this.rhoAir = opts.airDensity ?? mats.get('air').density ?? 1.34;
    this.rhoSnow = opts.snowDensity ?? (mats.table && mats.table.snowclump ? mats.get('snowclump').density : 180);
    this.stride = Math.max(1, Math.round(world.hz / (opts.rate || 60)));
    this.hFree = this.stride * world.dt;
    this.windEvery = Math.max(1, Math.round(opts.windEvery || 2));
    this.sleepOn = opts.sleep !== false;
    this.coatK = opts.coat ?? 0.5;
    this.useGround = opts.ground !== false;
    this.shedOn = opts.shed !== false;
    this.forceLimit = opts.forceLimit ?? Infinity;
    this.limitOn = opts.strengthLimit !== false;
    this.releaseOn = opts.release !== false;
    this.stems = [];
    this.trees = [];
    this.nNodes = 0;
    this.ready = false;
    this.maxN = 1;
    this.rngState = Math.floor(world.random('plants')() * 4294967296) >>> 0;
    this.shedMass = 0;
    this._cap = 256;
    this._buf = new Float32Array(6 * this._cap).buffer;
    this._lbuf = new Float32Array(this._cap).buffer;
    this.nodes = new Float32Array(this._buf, 0, 0);
    this.loads = new Float32Array(this._lbuf, 0, 0);
    world.channel('plants.nodes', this.nodes, { meta: { stride: 3, unit: 'm', fields: 'x,y,z' } });
    world.channel('plants.load', this.loads, { meta: { stride: 1, unit: 'kg' } });
    this.chN = world.channels.find((c) => c.name === 'plants.nodes');
    this.chL = world.channels.find((c) => c.name === 'plants.load');
    this.groundMu = opts.groundMu ?? 0.5;
    this._dir = [0, 0, 0];
    this._w = [0, 0, 0];
    this._st = new Float64Array(2);
    this._st0 = new Float64Array(2);
    this._mid = new Float64Array(12);
    this._cv = [0, 0, 0];
    this._K = { s: 0, u: 0, nx: 0, ny: 0, nz: 0, ov: 0, depth: 0 };
    this._pool = [];
    this._act = [];
    this._epool = [];
    this.stats = { steps: 0, contactSteps: 0, released: 0 };
    if (opts.stems) for (const s of opts.stems) this.addStem(s);
  }
  random() {
    const a = (this.rngState = (this.rngState + 0x6d2b79f5) >>> 0);
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  addStem(o) {
    if (this.ready) throw new Error('Plants: add stems before the first step');
    const matName = o.material || 'grass',
      M = this.world.materials.get(matName);
    const fam = PLANT_MATERIALS[matName] ? matName : (M.density ?? 500) < 500 ? 'grass' : 'birch';
    const P = {};
    for (const k of FILL) P[k] = M[k] ?? PLANT_MATERIALS[fam][k].value;
    for (const k of TUNABLE) if (o[k] !== undefined) P[k] = o[k];
    const count = Math.max(2, Math.round(o.nodes ?? 5)),
      n = count - 1;
    const L = o.length ?? P.stemLength,
      r0 = o.radius ?? P.stemRadius,
      r1 = o.tipRadius ?? (o.radius !== undefined ? r0 : r0 * P.taper);
    if (!(L > 0 && r0 > 0 && r1 > 0)) throw new Error('Plants: length and radii must be positive');
    const h = L / n;
    let parent = -1,
      pj = 0,
      ps = 0;
    if (o.parent) {
      parent = o.parent.stem;
      const Q = this.stems[parent];
      if (!Q) throw new Error('Plants: parent stem must be added first');
      const f = clamp(o.parent.u ?? 1, 0, 1) * Q.n;
      pj = Math.min(Q.n - 1, Math.floor(f));
      ps = f - pj;
    }
    const E0 = o.modulus ?? M.modulus ?? 3e9,
      E1 = o.tipModulus ?? o.modulus ?? M.tipModulus ?? E0,
      rho = o.density ?? M.density ?? 500;
    const index = this.stems.length;
    const Q0 = parent >= 0 ? this.stems[parent] : null;
    const S = {
      index,
      first: this.nNodes,
      count,
      n,
      length: L,
      h,
      radius: r0,
      tipRadius: r1,
      material: M.name || matName,
      P,
      parent,
      parentU: o.parent ? clamp(o.parent.u ?? 1, 0, 1) : 0,
      pj,
      ps,
      tag: o.tag,
      level: Q0 ? Q0.level + 1 : 0,
      root: Q0 ? Q0.root : index,
      mu: P.mu,
      zeta: o.damping ?? M.damping ?? 0.1,
      cd: o.cd ?? M.cd ?? 1.2,
      dir: new Float64Array(3 * n),
      om: new Float64Array(3 * n),
      pos: new Float64Array(3 * count),
      rad: new Float64Array(count),
      k: new Float64Array(n),
      yieldAng: new Float64Array(n),
      mDry: new Float64Array(2 * n),
      mSnow0: new Float64Array(n),
      mSnow: new Float64Array(n),
      shed0: new Float64Array(n),
      snowV: new Float64Array(3 * n),
      snowA: new Float64Array(3 * n),
      slopeMax: new Float64Array(n),
      area: new Float64Array(n),
      rest: new Float64Array(2 * n),
      bend0: new Float64Array(2 * n),
      set: new Float64Array(2 * n),
      base: new Float64Array(3),
      frame0: new Float64Array(9),
      frame: new Float64Array(9),
      baseVel: new Float64Array(3),
      mass: new Float64Array(2 * n),
      gmass: new Float64Array(2 * n),
      M: new Float64Array(n * n),
      kidSnow: new Float64Array(2 * n),
      fresh: false,
      shown: null,
      kids: [],
      ext: [],
      force: [0, 0, 0],
      contacts: [],
      resting: null,
      wind: new Float64Array(3),
      acc: 0,
      wctr: index % 8,
      asleep: false,
      still: 0,
      touched: 0,
      floorOff: 0,
      gmax: -Infinity,
      grounded: false,
      beta: 0,
      omega: 0,
      frequency: 0,
      limp: false,
      gScale: 1,
      cache: new Map(),
      ccache: null,
      snow0: 0,
      load: 0,
      hasKidSnow: false,
      hasSnowLive: false,
      canShed: o.shed !== false,
      totMass: 0,
      totArea: 0,
      vmax: 0,
      kidsMass: 0,
      capMoment: 0,
      cands: [],
    };
    const rAt = (u) => r0 + (r1 - r0) * u,
      eAt = (u) => E0 + (E1 - E0) * u;
    const EI = (u) => {
      const r = rAt(u);
      return (eAt(u) * Math.PI * r * r * r * r) / 4;
    };
    const ey = (o.yieldStrain ?? M.yieldStrain ?? Infinity) / P.kinkGain;
    let total = 0;
    for (let j = 0; j <= n; j++) S.rad[j] = rAt(j / n);
    for (let j = 0; j < n; j++) {
      const c = j === 0 ? h / 2 / EI(0.25 / n) : h / 2 / EI((j - 0.25) / n) + h / 2 / EI((j + 0.25) / n);
      S.k[j] = 1 / c;
      S.yieldAng[j] = (ey / rAt(j / n)) * (j === 0 ? 0.5 * h : h);
      const a = S.rad[j],
        b = S.rad[j + 1],
        m = (rho * Math.PI * h * (a * a + a * b + b * b)) / 3;
      S.mDry[2 * j] = m;
      total += m;
      S.area[j] = (a + b) * h;
    }
    if (o.tipMass) {
      S.mDry[2 * n - 1] += o.tipMass;
      total += o.tipMass;
    }
    if (o.dragArea !== undefined) {
      if (o.dragAt !== undefined) {
        S.area[Math.min(n - 1, Math.floor(clamp(o.dragAt, 0, 1) * n))] += Math.max(0, o.dragArea);
      } else S.area.fill(Math.max(0, o.dragArea) / n);
    }
    for (let j = 0; j < n; j++) S.totArea += S.area[j];
    S.dryMass = total;
    S.capMoment = ((40 * Math.max(M.breakStrain ?? 0.02, 0.03)) / r0) * EI(0);
    const ec = o.limitStrain ?? M.limitStrain ?? M.yieldStrain ?? M.breakStrain ?? Infinity;
    S.mcrit = new Float64Array(n);
    for (let j = 0; j < n; j++) S.mcrit[j] = (ec * EI(j / n)) / rAt(j / n);
    S.limitMoment = o.limitMoment ?? S.mcrit[0];
    if (o.limitMoment !== undefined) {
      const k0 = S.mcrit[0];
      for (let j = 0; j < n; j++)
        S.mcrit[j] = isFinite(k0) && k0 > 0 ? (S.mcrit[j] * o.limitMoment) / k0 : o.limitMoment;
    }
    S.freed = [];
    S.jam = 0;
    S.use = 0;
    S.raw = 0;
    S.plastic = P.setGain > 0 && P.maxSet > 0 && isFinite(ey);
    const snow = Math.max(0, o.snowLoad || 0);
    if (snow > 0) {
      const u0 = clamp(o.snowFrom ?? 0, 0, 0.99);
      for (let j = 0; j < n; j++) S.mSnow0[j] = S.mSnow[j] = (snow * clamp((j + 1) / n - u0, 0, 1 / n)) / (1 - u0);
    }
    S.snow0 = S.load = snow;
    let d = (o.dir || [0, 1, 0]).slice();
    const dl = Math.hypot(d[0], d[1], d[2]);
    d = d.map((v) => v / dl);
    if (Q0) {
      const q = 3 * pj,
        p = Q0.pos;
      for (let k = 0; k < 3; k++) S.base[k] = p[q + k] + (p[q + 3 + k] - p[q + k]) * ps;
    } else S.base.set(o.base || [0, 0, 0]);
    const ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let e = cross(ref, d);
    const el = Math.hypot(...e);
    e = e.map((v) => v / el);
    S.frame0.set([...e, ...cross(d, e), ...d]);
    S.frame.set(S.frame0);
    let axis = null,
      ang = 0;
    if (o.curl && typeof o.curl === 'object') {
      ang = Math.hypot(o.curl[0], o.curl[1], o.curl[2]);
      if (ang > 0) axis = [o.curl[0] / ang, o.curl[1] / ang, o.curl[2] / ang];
    } else if (o.curl) {
      ang = o.curl;
      const toward = o.curlDir || (Math.hypot(d[0], d[2]) > 1e-3 ? [0, -1, 0] : [1, 0, 0]);
      axis = cross(d, toward);
      const al = Math.hypot(...axis);
      axis = al < 1e-9 ? e : axis.map((v) => v / al);
    }
    const cur = Float64Array.from(d);
    for (let j = 0; j < n; j++) {
      if (axis) {
        const a = (ang / n) * (j === 0 ? 0.5 : 1);
        rotate(cur, 0, axis[0] * a, axis[1] * a, axis[2] * a);
      }
      S.dir.set(cur, 3 * j);
    }
    S.authored = S.dir.slice();
    this.forward(S);
    if (Q0) {
      Q0.kids.push(S);
      this.treeOf[S.root].members.push(S);
    } else {
      this.treeOf ||= [];
      const t = { id: this.trees.length, root: S, members: [S], reach: 0, cands: [], hot: 0, seen: -1 };
      this.trees.push(t);
      this.treeOf[index] = t;
    }
    this.stems.push(S);
    this.nNodes += count;
    this.maxN = Math.max(this.maxN, n);
    this.resize();
    this.output(S);
    return index;
  }
  addShrub(o = {}) {
    const out = [],
      at = o.base || [0, 0, 0],
      H = o.height ?? 0.8,
      nS = o.stems ?? 5,
      nT = o.twigs ?? 3,
      mat = o.material || 'birch',
      snow = o.snow || 0;
    const rnd = () => this.random(),
      nodes = o.nodes ?? 5;
    for (let i = 0; i < nS; i++) {
      const ph = i * 2.39996 + rnd() * 0.6,
        rr = (o.spread ?? 0.08) * Math.sqrt((i + 0.5) / nS);
      const lean = (0.12 + 0.35 * rnd()) * (0.4 + rr / (o.spread ?? 0.08)),
        cx = Math.cos(ph),
        cz = Math.sin(ph);
      const L = H * (0.6 + 0.4 * rnd()),
        r = (o.radius ?? 0.0025 * H) * (0.7 + 0.5 * (L / H));
      const x = at[0] + cx * rr,
        z = at[2] + cz * rr,
        y = o.base && o.snap === false ? at[1] : this.world.ground.surface(x, z);
      const share = snow / nS;
      const main = this.addStem({
        base: [x, y, z],
        dir: [cx * lean, 1, cz * lean],
        length: L,
        radius: r,
        tipRadius: Math.max(0.0006, 0.25 * r),
        material: mat,
        nodes,
        curl: 0.15 + 0.4 * rnd(),
        snowLoad: nT ? 0.5 * share : share,
        snowFrom: 0.4,
        tag: o.tag,
      });
      out.push(main);
      const S = this.stems[main],
        k = nT ? Math.max(1, Math.round(nT * (0.6 + 0.8 * rnd()))) : 0;
      const twigSnow = nT ? 0.5 * share : 0;
      let spin = rnd() * 6.283;
      for (let t = 0; t < k; t++) {
        const u = clamp(0.35 + (0.55 * (t + rnd())) / k, 0, 0.95);
        spin += 2.39996 + (rnd() - 0.5) * 0.5;
        const j = Math.min(S.n - 1, Math.floor(u * S.n)) * 3,
          a = 0.5 + 0.4 * rnd();
        const dir = [
          S.dir[j] + Math.sin(a) * Math.cos(spin) + 0.3 * cx,
          S.dir[j + 1] * Math.cos(a) + 0.1,
          S.dir[j + 2] + Math.sin(a) * Math.sin(spin) + 0.3 * cz,
        ];
        const tl = L * (1 - u) * (0.6 + 0.5 * rnd()) + 0.05,
          pr = r + (S.tipRadius - r) * u;
        out.push(
          this.addStem({
            parent: { stem: main, u },
            dir,
            length: tl,
            radius: Math.max(0.0007, 0.65 * pr),
            tipRadius: 0.0005,
            material: mat,
            nodes: Math.min(nodes, 4),
            curl: 0.2 + 0.6 * rnd(),
            snowLoad: twigSnow / k,
            tag: o.tag,
          }),
        );
      }
    }
    return out;
  }
  addTuft(o = {}) {
    const out = [],
      at = o.base || [0, 0, 0],
      H = o.height ?? 0.4,
      N = o.count ?? 30,
      R = o.spread ?? 0.06,
      rnd = () => this.random();
    for (let i = 0; i < N; i++) {
      const ph = rnd() * 6.283185,
        f = Math.sqrt(rnd()),
        cx = Math.cos(ph),
        cz = Math.sin(ph),
        lean = 0.05 + 0.7 * f * (0.5 + 0.7 * rnd());
      const x = at[0] + cx * R * f,
        z = at[2] + cz * R * f,
        L = H * (0.55 + 0.6 * rnd()),
        r = 0.0007 + 0.0003 * rnd();
      const y = o.snap === false ? at[1] : this.world.ground.surface(x, z);
      out.push(
        this.addStem({
          base: [x, y, z],
          dir: [cx * lean, 1, cz * lean],
          length: L,
          radius: r,
          tipRadius: 0.5 * r,
          material: o.material || 'grass',
          nodes: o.nodes ?? 5,
          curl: (0.2 + 1.0 * rnd()) * (0.3 + f),
          dragArea: L * (0.0015 + 0.001 * rnd()),
          snowLoad: (o.snow || 0) / N,
          tag: o.tag,
        }),
      );
    }
    return out;
  }
  get loadCh() {
    return this.loads;
  }
  resize() {
    if (3 * this.nNodes > 6 * this._cap) {
      while (3 * this.nNodes > 6 * this._cap) this._cap *= 2;
      const nb = new Float32Array(6 * this._cap);
      nb.set(this.nodes);
      this._buf = nb.buffer;
      const lb = new Float32Array(this._cap);
      lb.set(this.loads);
      this._lbuf = lb.buffer;
    }
    this.nodes = this.chN.data = new Float32Array(this._buf, 0, this.nNodes * 3);
    this.loads = this.chL.data = new Float32Array(this._lbuf, 0, this.stems.length);
  }
  output(S) {
    const o = this.nodes,
      p = S.pos,
      b = 3 * S.first;
    for (let q = 0, e = 3 * S.count; q < e; q++) o[b + q] = p[q];
    this.loads[S.index] = S.load;
  }
  forward(S) {
    const p = S.pos,
      d = S.dir,
      h = S.h;
    let x = (p[0] = S.base[0]),
      y = (p[1] = S.base[1]),
      z = (p[2] = S.base[2]);
    for (let q = 0, e = 3 * S.n; q < e; q += 3) {
      p[q + 3] = x += h * d[q];
      p[q + 4] = y += h * d[q + 1];
      p[q + 5] = z += h * d[q + 2];
    }
  }
  prepare() {
    if (this.ready) return this;
    this.ready = true;
    const N = this.maxN,
      F64 = (k) => new Float64Array(k);
    this.Q = F64(3 * N);
    this.Dq = F64(3 * N);
    this.A = F64(N * N);
    this.Ai = F64(N * N);
    this.Cm = F64(N * N);
    this.F = F64(6 * N);
    this.Kg = F64(N);
    this.Vel = F64(3 * (N + 1));
    this.G = F64(3 * N);
    this.T = F64(3 * N);
    this.Bend = F64(2 * N);
    this.Fr = F64(6 * N);
    this.Xd = F64(3 * N);
    this.Tmp = F64(3 * N);
    this.prev = F64(3 * (N + 1));
    this.epoolUsed = 0;
    for (let i = this.stems.length - 1; i >= 0; i--) {
      const S = this.stems[i];
      if (S.parent >= 0) {
        const Q = this.stems[S.parent],
          m = S.dryMass + S.kidsMass;
        lump(Q.mDry, S.pj, S.ps, m);
        Q.kidsMass += m;
      }
    }
    for (const S of this.stems) {
      this.buildMass(S, false);
      this.bends(S);
      this.gravityForces(S);
      this.toGeneralized(S, this.Q);
      const tq = new Float64Array(2 * S.n);
      let tx = 0,
        ty = 0,
        tz = 0,
        worst = 0;
      const f = this.Fr;
      for (let j = S.n - 1; j >= 0; j--) {
        tx += this.Q[3 * j];
        ty += this.Q[3 * j + 1];
        tz += this.Q[3 * j + 2];
        const o = 6 * j;
        tq[2 * j] = -(tx * f[o] + ty * f[o + 1] + tz * f[o + 2]) / S.k[j];
        tq[2 * j + 1] = -(tx * f[o + 3] + ty * f[o + 4] + tz * f[o + 5]) / S.k[j];
        worst = Math.max(worst, Math.hypot(tq[2 * j], tq[2 * j + 1]));
      }
      S.gScale = worst > HELD_PRESTRESS ? HELD_PRESTRESS / worst : 1;
      S.bend0.set(this.Bend.subarray(0, 2 * S.n));
      for (let q = 0; q < 2 * S.n; q++) S.rest[q] = S.bend0[q] + S.gScale * tq[q];
      if (this.useGround) {
        let low = 0;
        for (let j = 1; j <= S.n; j++)
          low = Math.min(low, S.pos[3 * j + 1] - S.rad[j] - this.world.ground.surface(S.pos[3 * j], S.pos[3 * j + 2]));
        S.floorOff = low;
        let gm = -Infinity,
          gl = Infinity;
        const R = this.stems[S.root].length + (S.parent >= 0 ? S.length : 0);
        for (let a = -2; a <= 2; a++)
          for (let b = -2; b <= 2; b++) {
            const y = this.floor(S, S.base[0] + (a * R) / 2, S.base[2] + (b * R) / 2);
            gm = Math.max(gm, y);
            gl = Math.min(gl, y);
          }
        S.gmax = gm + S.radius + 0.5 * (gm - gl) + (this.world.ground.nx ? 0.05 : 1e-4);
      }
    }
    for (const S of this.stems) {
      this.attach(S, 0);
      this.gatherKidSnow(S);
      this.buildMass(S, true);
      if (this.opts.settle !== false && (S.load > 0 || S.hasKidSnow)) this.settle(S.index, 60);
      this.forward(S);
      S.refDir = S.dir.slice();
      S.hasSnowLive = S.load > 0;
      for (let j = 0; j < S.n; j++)
        S.slopeMax[j] = Math.max(S.P.snowSlope, 1.25 * slopeOf(0, -1, 0, S.dir, 3 * j) + 0.15);
      S.asleep = this.sleepOn && (this.opts.settle !== false || !(S.load > 0 || S.hasKidSnow));
      this.output(S);
    }
    const T = this.trees.length;
    this.tb = F64(4 * T);
    for (let i = 0; i < T; i++) {
      const t = this.trees[i],
        b = t.root.base;
      let R = t.root.length;
      for (const S of t.members)
        if (S !== t.root)
          R = Math.max(
            R,
            Math.hypot(S.base[0] - b[0], S.base[1] - b[1], S.base[2] - b[2]) + 1.3 * S.length + 0.1 * t.root.length,
          );
      t.reach = R;
      this.tb[4 * i] = b[0];
      this.tb[4 * i + 1] = b[1];
      this.tb[4 * i + 2] = b[2];
      this.tb[4 * i + 3] = R;
    }
    this.awake = this.stems.some((S) => !S.asleep);
    this.buildGrid();
    return this;
  }
  buildGrid() {
    const tb = this.tb,
      T = this.trees.length,
      grid = (this.grid = new Map());
    this.cellSz = 0.5;
    this.stamp = new Int32Array(T);
    this.stampN = 0;
    this.hot = [];
    for (let i = 0; i < T; i++) {
      const x = tb[4 * i],
        z = tb[4 * i + 2],
        R = tb[4 * i + 3],
        c = this.cellSz;
      for (let a = Math.floor((x - R) / c); a <= Math.floor((x + R) / c); a++)
        for (let b = Math.floor((z - R) / c); b <= Math.floor((z + R) / c); b++) {
          const key = a * 65536 + b;
          let l = grid.get(key);
          if (!l) grid.set(key, (l = []));
          l.push(i);
        }
    }
  }
  gatherKidSnow(S) {
    S.kidSnow.fill(0);
    S.hasKidSnow = false;
    for (const C of S.kids) {
      const m = this.subtreeSnow(C);
      if (m > 0) {
        lump(S.kidSnow, C.pj, C.ps, m);
        S.hasKidSnow = true;
      }
    }
  }
  subtreeSnow(S) {
    let m = S.load;
    for (const C of S.kids) m += this.subtreeSnow(C);
    return m;
  }
  buildMass(S, snow) {
    const n = S.n,
      h = S.h,
      m = S.mass,
      M = S.M;
    let tot = 0;
    for (let j = 0; j < n; j++)
      for (let e = 0; e < 2; e++) {
        const q = 2 * j + e,
          s = snow ? S.kidSnow[q] + (e ? 0 : S.mSnow[j]) : 0;
        m[q] = S.mDry[q] + s;
        S.gmass[q] = S.mDry[q] * S.gScale + s;
        tot += m[q];
      }
    S.totMass = tot;
    massMatrix(m, n, h, M);
    const Fl = this.A;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = 0; k <= i; k++) {
        s += 1 / S.k[k];
        Fl[i * n + k] = Fl[k * n + i] = s;
      }
    }
    const v = new Float64Array(n).fill(1),
      w = new Float64Array(n);
    let lam = 0,
      nv = Math.sqrt(n);
    for (let it = 0; it < 25; it++) {
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let k = 0; k < n; k++) s += M[i * n + k] * v[k];
        w[i] = s;
      }
      let nr = 0;
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let k = 0; k < n; k++) s += Fl[i * n + k] * w[k];
        v[i] = s;
        nr += s * s;
      }
      nr = Math.sqrt(nr);
      lam = nr / nv;
      nv = 1;
      for (let i = 0; i < n; i++) v[i] /= nr;
    }
    S.omega = 1 / Math.sqrt(lam);
    S.frequency = S.omega / (2 * Math.PI);
    S.beta = (2 * S.zeta) / S.omega;
    const wg = Math.sqrt((1.5 * Math.max(0, this.world.gravity)) / S.length);
    S.limp = S.omega < 1.5 * wg;
    S.alpha = S.limp ? 2 * Math.max(S.zeta, 0.05) * wg : 0;
    if (S.limp) S.beta = Math.min(S.beta, 0.05);
    S.cache.clear();
    S.ccache = null;
  }
  bends(S) {
    const n = S.n,
      d = S.dir,
      F = this.Fr,
      B = this.Bend,
      f0 = S.frame;
    let ax = f0[0],
      ay = f0[1],
      az = f0[2],
      tx = f0[6],
      ty = f0[7],
      tz = f0[8];
    for (let j = 0, q = 0, o = 0; j < n; j++, q += 3, o += 6) {
      const bx = ty * az - tz * ay,
        by = tz * ax - tx * az,
        bz = tx * ay - ty * ax;
      F[o] = ax;
      F[o + 1] = ay;
      F[o + 2] = az;
      F[o + 3] = bx;
      F[o + 4] = by;
      F[o + 5] = bz;
      const dx = d[q],
        dy = d[q + 1],
        dz = d[q + 2];
      const x = dx * ax + dy * ay + dz * az,
        y = dx * bx + dy * by + dz * bz,
        c = dx * tx + dy * ty + dz * tz,
        s2 = x * x + y * y;
      if (s2 < 1e-28) {
        B[2 * j] = 0;
        B[2 * j + 1] = 0;
        continue;
      }
      let sc;
      if (c > 0.97) {
        const u = 1 - c;
        sc = 1 + u * (1 / 3 + u * (2 / 15));
      } else {
        const s = Math.sqrt(s2);
        sc = Math.atan2(s, c) / s;
      }
      B[2 * j] = -y * sc;
      B[2 * j + 1] = x * sc;
      if (j === n - 1) break;
      const vx = ty * dz - tz * dy,
        vy = tz * dx - tx * dz,
        vz = tx * dy - ty * dx;
      const wx = vy * az - vz * ay,
        wy = vz * ax - vx * az,
        wz = vx * ay - vy * ax,
        inv = 1 / (1 + (c > -0.99 ? c : -0.99));
      ax += wx + (vy * wz - vz * wy) * inv;
      ay += wy + (vz * wx - vx * wz) * inv;
      az += wz + (vx * wy - vy * wx) * inv;
      tx = dx;
      ty = dy;
      tz = dz;
      const pr = ax * tx + ay * ty + az * tz;
      ax -= pr * tx;
      ay -= pr * ty;
      az -= pr * tz;
      const il = 1 / Math.sqrt(ax * ax + ay * ay + az * az);
      ax *= il;
      ay *= il;
      az *= il;
    }
  }
  gravityForces(S) {
    const F = this.F,
      m = S.gmass,
      g = this.world.gravity;
    for (let j = 0, o = 0; j < S.n; j++, o += 6) {
      F[o] = 0;
      F[o + 1] = -m[2 * j] * g;
      F[o + 2] = 0;
      F[o + 3] = 0;
      F[o + 4] = -m[2 * j + 1] * g;
      F[o + 5] = 0;
    }
    for (let i = 0; i < S.ext.length; i++) {
      const e = S.ext[i],
        a = 2 * (1 - e[1]),
        b = 2 * e[1] - 1,
        o = 6 * e[0];
      F[o] += a * e[2];
      F[o + 1] += a * e[3];
      F[o + 2] += a * e[4];
      F[o + 3] += b * e[2];
      F[o + 4] += b * e[3];
      F[o + 5] += b * e[4];
    }
  }
  toGeneralized(S, Q) {
    const F = this.F,
      d = S.dir,
      h = S.h,
      Kg = this.Kg;
    let sx = 0,
      sy = 0,
      sz = 0;
    for (let j = S.n - 1; j >= 0; j--) {
      const o = 6 * j,
        q = 3 * j,
        ex = sx + F[o + 3],
        ey = sy + F[o + 4],
        ez = sz + F[o + 5];
      const mx = F[o],
        my = F[o + 1],
        mz = F[o + 2];
      const fx = (ex + 0.5 * mx) * h,
        fy = (ey + 0.5 * my) * h,
        fz = (ez + 0.5 * mz) * h,
        dx = d[q],
        dy = d[q + 1],
        dz = d[q + 2];
      Q[q] = dy * fz - dz * fy;
      Q[q + 1] = dz * fx - dx * fz;
      Q[q + 2] = dx * fy - dy * fx;
      if (S.limp) Kg[j] = Math.max(0, dx * fx + dy * fy + dz * fz);
      sx = ex + mx;
      sy = ey + my;
      sz = ez + mz;
    }
  }
  elastic(S, Q) {
    const B = this.Bend,
      F = this.Fr,
      R = S.rest;
    let px = 0,
      py = 0,
      pz = 0;
    for (let j = S.n - 1; j >= 0; j--) {
      const k = S.k[j],
        a = -k * (B[2 * j] - R[2 * j]),
        b = -k * (B[2 * j + 1] - R[2 * j + 1]),
        o = 6 * j,
        q = 3 * j;
      const tx = a * F[o] + b * F[o + 3],
        ty = a * F[o + 1] + b * F[o + 4],
        tz = a * F[o + 2] + b * F[o + 5];
      Q[q] += tx - px;
      Q[q + 1] += ty - py;
      Q[q + 2] += tz - pz;
      px = tx;
      py = ty;
      pz = tz;
    }
  }
  setForce(i, f, u = 1) {
    this.prepare();
    const S = this.stems[i];
    S.ext = [];
    if (f) this.addForce(i, f, u);
    else this.wake(S);
  }
  addForce(i, f, u = 1) {
    this.prepare();
    const S = this.stems[i],
      x = clamp(u, 0, 1) * S.n,
      j = Math.min(S.n - 1, Math.floor(x));
    S.ext.push([j, x - j, f[0], f[1], f[2]]);
    this.wake(S);
  }
  wake(S) {
    for (const C of this.treeOf[S.root].members) {
      if (C.asleep) {
        C.asleep = false;
        C.acc = 0;
        C.fresh = false;
      }
      C.still = 0;
      C.resting = null;
    }
    this.awake = true;
  }
  settle(i, iters = 60) {
    this.prepare();
    const S = this.stems[i],
      n = S.n,
      Q = this.Q,
      Dq = this.Dq,
      T = this.T;
    for (let it = 0; it < iters; it++) {
      this.bends(S);
      this.gravityForces(S);
      this.toGeneralized(S, Q);
      this.elastic(S, Q);
      let tx = 0,
        ty = 0,
        tz = 0;
      for (let j = n - 1; j >= 0; j--) {
        tx += Q[3 * j];
        ty += Q[3 * j + 1];
        tz += Q[3 * j + 2];
        T[3 * j] = tx;
        T[3 * j + 1] = ty;
        T[3 * j + 2] = tz;
      }
      let cx = 0,
        cy = 0,
        cz = 0,
        mx = 0;
      for (let j = 0; j < n; j++) {
        cx += T[3 * j] / S.k[j];
        cy += T[3 * j + 1] / S.k[j];
        cz += T[3 * j + 2] / S.k[j];
        Dq[3 * j] = cx;
        Dq[3 * j + 1] = cy;
        Dq[3 * j + 2] = cz;
        mx = Math.max(mx, Math.abs(cx), Math.abs(cy), Math.abs(cz));
      }
      const sc = Math.min(0.6, 0.15 / (mx + 1e-30));
      for (let j = 0; j < n; j++) rotate(S.dir, 3 * j, Dq[3 * j] * sc, Dq[3 * j + 1] * sc, Dq[3 * j + 2] * sc);
      if (this.useGround) {
        this.forward(S);
        this.liftOut(S);
      }
      if (mx < 1e-9) break;
    }
    S.om.fill(0);
    this.forward(S);
    this.output(S);
    for (const C of S.kids) {
      this.attach(C, 0);
      this.settle(C.index, iters);
    }
  }
  floor(S, x, z) {
    return this.world.ground.surface(x, z) + S.floorOff;
  }
  liftOut(S) {
    const p = S.pos,
      d = S.dir;
    let hit = false;
    for (let j = 0, q = 0; j < S.n; j++, q += 3) {
      const minY = this.floor(S, p[q + 3], p[q + 5]) + S.rad[j + 1];
      if (p[q + 4] < minY) {
        hit = true;
        const dy = clamp((minY - p[q + 1]) / S.h, -1, 1);
        let dx = d[q],
          dz = d[q + 2],
          l = Math.hypot(dx, dz);
        if (l < 1e-9) {
          dx = 1;
          dz = 0;
          l = 1;
        }
        const s = Math.sqrt(1 - dy * dy) / l;
        d[q] = dx * s;
        d[q + 1] = dy;
        d[q + 2] = dz * s;
        const w = S.om;
        w[q] *= 0.5;
        w[q + 1] *= 0.5;
        w[q + 2] *= 0.5;
      }
      p[q + 3] = p[q] + S.h * d[q];
      p[q + 4] = p[q + 1] + S.h * d[q + 1];
      p[q + 5] = p[q + 2] + S.h * d[q + 2];
    }
    return hit;
  }
  attach(S, dt) {
    if (S.parent < 0) return;
    const Q = this.stems[S.parent],
      q = 3 * S.pj,
      p = Q.pos,
      s = S.ps;
    for (let k = 0; k < 3; k++) {
      const v = p[q + k] + (p[q + 3 + k] - p[q + k]) * s;
      S.baseVel[k] = dt > 0 ? (v - S.base[k]) / dt : 0;
      S.base[k] = v;
    }
    const ax = Q.authored[q],
      ay = Q.authored[q + 1],
      az = Q.authored[q + 2],
      bx = Q.dir[q],
      by = Q.dir[q + 1],
      bz = Q.dir[q + 2];
    const vx = ay * bz - az * by,
      vy = az * bx - ax * bz,
      vz = ax * by - ay * bx,
      inv = 1 / (1 + Math.max(ax * bx + ay * by + az * bz, -0.99));
    const f0 = S.frame0,
      f = S.frame;
    for (let o = 0; o < 9; o += 3) {
      const x = f0[o],
        y = f0[o + 1],
        z = f0[o + 2],
        wx = vy * z - vz * y,
        wy = vz * x - vx * z,
        wz = vx * y - vy * x;
      f[o] = x + wx + (vy * wz - vz * wy) * inv;
      f[o + 1] = y + wy + (vz * wx - vx * wz) * inv;
      f[o + 2] = z + wz + (vx * wy - vy * wx) * inv;
    }
  }
  velocities(S) {
    const V = this.Vel,
      d = S.dir,
      w = S.om,
      h = S.h;
    V[0] = S.baseVel[0];
    V[1] = S.baseVel[1];
    V[2] = S.baseVel[2];
    for (let q = 0, e = 3 * S.n; q < e; q += 3) {
      V[q + 3] = V[q] + h * (w[q + 1] * d[q + 2] - w[q + 2] * d[q + 1]);
      V[q + 4] = V[q + 1] + h * (w[q + 2] * d[q] - w[q] * d[q + 2]);
      V[q + 5] = V[q + 2] + h * (w[q] * d[q + 1] - w[q + 1] * d[q]);
    }
  }
  factor(S, dt, th, cbar, g1, g2, out) {
    const n = S.n,
      A = this.A,
      M = S.M,
      k = S.k,
      a1 = th * dt,
      kc = a1 * g1 * S.beta + g2 * a1 * a1,
      mc = 1 + a1 * S.alpha;
    for (let i = 0; i < n * n; i++) A[i] = mc * M[i];
    if (cbar > 0) {
      this.dragMatrix(S, cbar);
      const C = this.Cm;
      for (let i = 0; i < n * n; i++) A[i] += a1 * C[i];
    }
    if (S.limp) {
      const reg = 0.05 * S.totMass * S.h * S.h,
        cj = reg * 20 * a1;
      for (let i = 0; i < n; i++) {
        A[i * n + i] += a1 * a1 * this.Kg[i] + reg + cj;
        if (i > 0) {
          A[(i - 1) * n + i - 1] += cj;
          A[(i - 1) * n + i] -= cj;
          A[i * n + i - 1] -= cj;
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const v = kc * k[i];
      A[i * n + i] += v;
      if (i > 0) {
        A[(i - 1) * n + i - 1] += v;
        A[(i - 1) * n + i] -= v;
        A[i * n + i - 1] -= v;
      }
    }
    invertSPD(A, n, out);
    return out;
  }
  dragMatrix(S, cbar) {
    const n = S.n,
      C = this.Cm,
      hh = S.h * S.h * cbar;
    let beyond = 0;
    for (let i = n - 1; i >= 0; i--) {
      const c = S.area[i];
      C[i * n + i] = hh * (0.25 * c + beyond);
      const cc = hh * (0.5 * c + beyond);
      for (let q = 0; q < i; q++) C[q * n + i] = C[i * n + q] = cc;
      beyond += c;
    }
  }
  integrate(S, dt, cands) {
    const n = S.n,
      Q = this.Q,
      Dq = this.Dq,
      F = this.F,
      w = S.om,
      M = S.M,
      d = S.dir,
      V = this.Vel;
    this.stats.steps++;
    this.bends(S);
    if (S.plastic && S.touched > 0) this.yieldStep(S);
    this.gravityForces(S);
    this.velocities(S);
    let csum = 0,
      cmax = 0;
    if (this.rhoAir > 0 && S.totArea > 0) {
      const kc = 0.5 * this.rhoAir * S.cd,
        W = S.wind,
        A = S.area;
      for (let j = 0, q = 0, o = 0; j < n; j++, q += 3, o += 6) {
        let ux = W[0] - 0.5 * (V[q] + V[q + 3]),
          uy = W[1] - 0.5 * (V[q + 1] + V[q + 4]),
          uz = W[2] - 0.5 * (V[q + 2] + V[q + 5]);
        const pr = ux * d[q] + uy * d[q + 1] + uz * d[q + 2];
        ux -= pr * d[q];
        uy -= pr * d[q + 1];
        uz -= pr * d[q + 2];
        const cs = kc * Math.sqrt(ux * ux + uy * uy + uz * uz),
          c = cs * A[j];
        if (A[j] > 0) {
          csum += c;
          if (cs > cmax) cmax = cs;
        }
        F[o] += c * ux;
        F[o + 1] += c * uy;
        F[o + 2] += c * uz;
      }
    }
    this.toGeneralized(S, Q);
    this.elastic(S, Q);
    const x = 0.5 * S.omega * dt,
      mid = !cands && !S.grounded && !S.limp && x < 0.7;
    const th = mid ? 0.5 : 1,
      a1 = th * dt;
    const g1 = mid ? Math.tan(x) / x : 1,
      g2 = g1 * g1;
    let cbar = 0,
      lvl = 0;
    if (csum * a1 > 0.01 * S.totMass) {
      lvl = Math.round(2 * Math.log2(Math.max(csum / S.totArea, 0.6 * cmax))) || 0.5;
      cbar = Math.pow(2, (lvl === 0.5 ? 0 : lvl) / 2);
    }
    let Ai,
      C = null,
      MC = null;
    if (cands || Math.abs(dt - this.hFree) > 1e-12 || S.limp || S.grounded) {
      if (cands && cbar === 0 && !S.limp && dt === this.world.dt)
        Ai = S.ccache || (S.ccache = this.factor(S, dt, 1, 0, 1, 1, new Float64Array(n * n)));
      else Ai = this.factor(S, dt, th, cbar, g1, g2, this.Ai);
      if (cbar > 0) C = this.Cm;
    } else {
      let hitc = S.cache.get(lvl);
      if (!hitc) {
        if (S.cache.size > 24) S.cache.clear();
        hitc = {
          Ai: this.factor(S, dt, th, cbar, g1, g2, new Float64Array(n * n)),
          MC: cbar > 0 ? M.map((m, i) => dt * (m + a1 * this.Cm[i])) : null,
        };
        S.cache.set(lvl, hitc);
      }
      Ai = hitc.Ai;
      MC = hitc.MC;
    }
    const R = this.Tmp,
      b2 = a1 * dt * g2;
    if (MC) matvec(MC, w, n, 1, 0, R);
    else matvec(M, w, n, dt, 0, R);
    for (let q = 0; q < 3 * n; q++) R[q] += b2 * Q[q];
    if (C) matvec(C, w, n, a1 * dt, 1, R);
    matvec(Ai, R, n, 1, 0, Dq);
    const lim = cands ? 0.8 : 0.5;
    for (let q = 0; q < 3 * n; q += 3) {
      const pr = Dq[q] * d[q] + Dq[q + 1] * d[q + 1] + Dq[q + 2] * d[q + 2];
      let a = Dq[q] - pr * d[q],
        b = Dq[q + 1] - pr * d[q + 1],
        c = Dq[q + 2] - pr * d[q + 2];
      const m2 = a * a + b * b + c * c;
      if (m2 > lim * lim) {
        const s = lim / Math.sqrt(m2);
        a *= s;
        b *= s;
        c *= s;
      }
      Dq[q] = a;
      Dq[q + 1] = b;
      Dq[q + 2] = c;
    }
    if (cands) {
      for (let q = 0; q < S.pos.length; q++) this.prev[q] = S.pos[q];
      for (let q = 0; q < 3 * n; q++) this.T[q] = Dq[q];
    }
    for (let q = 0; q < 3 * n; q += 3) rotate(d, q, Dq[q], Dq[q + 1], Dq[q + 2]);
    this.forward(S);
    let hit = false;
    if (cands) {
      this.stats.contactSteps++;
      hit = this.solveContacts(S, cands, Ai, a1 * dt, dt);
    }
    const ia = 1 / a1,
      ib = (1 - th) / th;
    let vmax = 0,
      scale = 1;
    if (hit) {
      let sp = 0;
      for (const B of cands) sp = Math.max(sp, B.speed);
      const allow = (1.5 * sp + 0.5) / Math.max(0.3 * S.length, 1e-3);
      let top = 0;
      for (let q = 0; q < 3 * n; q += 3) top = Math.max(top, Math.hypot(Dq[q], Dq[q + 1], Dq[q + 2]) * ia);
      let pre = 0;
      for (let q = 0; q < 3 * n; q += 3) pre = Math.max(pre, Math.hypot(this.T[q], this.T[q + 1], this.T[q + 2]) * ia);
      const cap = Math.max(allow, pre);
      if (top > cap) scale = cap / top;
    }
    for (let q = 0; q < 3 * n; q += 3) {
      let a = (ia * Dq[q] - ib * w[q]) * scale,
        b = (ia * Dq[q + 1] - ib * w[q + 1]) * scale,
        c = (ia * Dq[q + 2] - ib * w[q + 2]) * scale;
      const pr = a * d[q] + b * d[q + 1] + c * d[q + 2];
      a -= pr * d[q];
      b -= pr * d[q + 1];
      c -= pr * d[q + 2];
      const s2 = a * a + b * b + c * c;
      if (s2 > vmax) vmax = s2;
      w[q] = a;
      w[q + 1] = b;
      w[q + 2] = c;
    }
    if (!cands && this.useGround) {
      let below = false;
      for (let q = 3; q <= 3 * n; q += 3)
        if (S.pos[q + 1] < S.gmax) {
          below = this.liftOut(S);
          break;
        }
      S.grounded = below;
    }
    S.vmax = vmax;
    if (hit) S.touched = 3;
    if (S.hasSnowLive) this.checkSnow(S, dt);
    return hit;
  }
  yieldStep(S) {
    const B = this.Bend,
      P = S.P;
    for (let j = 0; j < S.n; j++) {
      const a = B[2 * j] - S.bend0[2 * j],
        b = B[2 * j + 1] - S.bend0[2 * j + 1],
        m = Math.sqrt(a * a + b * b),
        over = m - S.yieldAng[j];
      if (over <= 0) continue;
      const ux = a / m,
        uy = b / m,
        want = Math.min(P.maxSet, P.setGain * over),
        cur = S.set[2 * j] * ux + S.set[2 * j + 1] * uy;
      if (want <= cur) continue;
      let sx = S.set[2 * j] + ux * (want - cur),
        sy = S.set[2 * j + 1] + uy * (want - cur);
      const sm = Math.hypot(sx, sy);
      if (sm > P.maxSet) {
        sx *= P.maxSet / sm;
        sy *= P.maxSet / sm;
      }
      S.rest[2 * j] += sx - S.set[2 * j];
      S.rest[2 * j + 1] += sy - S.set[2 * j + 1];
      S.set[2 * j] = sx;
      S.set[2 * j + 1] = sy;
    }
  }
  entry(S, c, B, j) {
    const list = S.contacts;
    for (let i = 0; i < list.length; i++) if (list[i].c === c && list[i].j === j) return list[i];
    const E =
      this._epool[this.epoolUsed] ||
      (this._epool[this.epoolUsed] = {
        g: new Float64Array(3 * this.maxN),
        gt: new Float64Array(3 * this.maxN),
        fx: 0,
        fy: 0,
        fz: 0,
        fs: 0,
        ft: 0,
        fcomp: 0,
        fOn: false,
        mu: 0,
        comp: 0,
      });
    this.epoolUsed++;
    E.c = c;
    E.B = B;
    E.j = j;
    E.s = 1;
    E.u = 0.5;
    E.nx = 0;
    E.ny = 1;
    E.nz = 0;
    E.f = 0;
    E.tx = E.ty = E.tz = 0;
    E.depth = 0;
    E.overlap = 0;
    E.slip = 0;
    E.grip = 0;
    E.lam = 0;
    E.cap = Infinity;
    E.fr = false;
    list.push(E);
    return E;
  }
  solveContacts(S, cands, Ai, gain, dt) {
    const n = S.n,
      n3 = 3 * n,
      act = this._act,
      corr = this.Xd,
      passes = 3;
    let any = false;
    S.contacts.length = 0;
    for (let pass = 0; pass < passes; pass++) {
      let worst = 0;
      act.length = 0;
      for (const B of cands)
        for (let j = 0; j < n; j++) {
          const K = this.findContact(S, B, j);
          if (!K) continue;
          if (K.depth <= 0 && (pass > 0 || B.c.coat <= 0)) continue;
          const E = this.entry(S, B.c, B, j);
          if (K.ov > E.overlap) E.overlap = K.ov;
          if (K.depth <= 0 && E.f > 0) continue;
          E.s = K.s;
          E.u = K.u;
          E.nx = K.nx;
          E.ny = K.ny;
          E.nz = K.nz;
          E.depth = K.depth;
          if (K.depth <= 0) continue;
          E.cap = Math.min(
            this.forceLimit,
            S.capMoment / Math.max((j + K.s) * S.h, 0.35 * S.length) + (3 * S.totMass) / dt,
          );
          worst = Math.max(worst, K.depth);
          act.push(E);
          any = true;
        }
      if (this.useGround && (any || S.grounded))
        for (let j = 0; j < n; j++) {
          const q = 3 * j + 3;
          if (S.pos[q + 1] >= S.gmax) continue;
          const dep = this.floor(S, S.pos[q], S.pos[q + 2]) + S.rad[j + 1] - S.pos[q + 1];
          if (dep <= 0) continue;
          const E = this.entry(S, null, null, j);
          E.depth = dep;
          worst = Math.max(worst, dep);
          act.push(E);
        }
      if (!act.length || worst < 2e-5) break;
      let rub = false;
      for (const E of act) {
        E.comp = this.jac(S, E.j, E.s, E.nx, E.ny, E.nz, E.g, Ai, gain);
        E.lam = 0;
        E.ft = 0;
        E.fOn = false;
        if (E.fr || !(E.comp > 0)) continue;
        E.mu = E.c ? S.mu : this.groundMu;
        E.fs = this.slipAt(S, E.c, E.j, E.s, E.u, E.nx, E.ny, E.nz, dt);
        E.fx = this._dir[0];
        E.fy = this._dir[1];
        E.fz = this._dir[2];
        if (E.fs < 1e-9) continue;
        E.slip = E.fs / dt;
        if (E.mu <= 0) {
          E.grip = 1;
          continue;
        }
        E.fcomp = this.jac(S, E.j, E.s, E.fx, E.fy, E.fz, E.gt, Ai, gain);
        if (E.fcomp > 0) {
          E.fOn = true;
          rub = true;
        }
      }
      corr.fill(0, 0, n3);
      const its = act.length > 1 ? 8 : rub ? 4 : 1;
      for (let it = 0; it < its; it++)
        for (const E of act) {
          if (!(E.comp > 0)) continue;
          let u = 0;
          const g = E.g,
            e3 = 3 * (E.j + 1);
          for (let q = 0; q < e3; q++) u += g[q] * corr[q];
          const nl = clamp(E.lam + (E.depth - u) / E.comp, 0, Math.max(0, E.cap - E.f));
          pushInto(n, Ai, g, (nl - E.lam) * gain, E.j, corr);
          E.lam = nl;
          if (E.fOn) {
            let v = 0;
            const t = E.gt;
            for (let q = 0; q < e3; q++) v += t[q] * corr[q];
            const lim = E.mu * nl,
              nt = clamp(E.ft + (E.fs - v) / E.fcomp, -lim, lim);
            pushInto(n, Ai, t, (nt - E.ft) * gain, E.j, corr);
            E.ft = nt;
          }
        }
      let big = 0;
      for (let q = 0; q < n3; q += 3) big = Math.max(big, Math.hypot(corr[q], corr[q + 1], corr[q + 2]));
      const scl = cands.length > 1 ? 0.2 : 0.5,
        sc = big > scl ? scl / big : 1;
      if (sc < 1) for (let q = 0; q < n3; q++) corr[q] *= sc;
      for (const E of act) {
        E.lam *= sc;
        E.ft *= sc;
        if (E.lam > 0) E.fr = true;
        if (E.fOn && E.lam > 0) {
          let v = 0;
          for (let q = 0; q < 3 * (E.j + 1); q++) v += E.gt[q] * corr[q];
          E.slip = Math.abs(E.fs - v) / dt;
          E.grip = Math.abs(E.ft) / (E.mu * E.lam);
        }
        E.f += E.lam;
        E.tx += E.lam * E.nx;
        E.ty += E.lam * E.ny;
        E.tz += E.lam * E.nz;
        if (E.ft !== 0) {
          E.tx += E.ft * E.fx;
          E.ty += E.ft * E.fy;
          E.tz += E.ft * E.fz;
        }
      }
      for (let q = 0; q < n3; q += 3) {
        rotate(S.dir, q, corr[q], corr[q + 1], corr[q + 2]);
        this.Dq[q] += corr[q];
        this.Dq[q + 1] += corr[q + 1];
        this.Dq[q + 2] += corr[q + 2];
      }
      this.forward(S);
    }
    S.grounded = false;
    for (const E of S.contacts)
      if (E.c && E.f > 0) {
        const K = this.findContact(S, E.B, E.j);
        E.depth = K ? Math.max(0, K.depth) : 0;
        E.slip = this.slipAt(S, E.c, E.j, E.s, E.u, E.nx, E.ny, E.nz, dt) / dt;
      }
    for (const E of S.contacts) if (E.c === null) S.grounded = true;
    if (this.useGround) {
      for (let q = 3; q <= 3 * n; q += 3)
        if (S.pos[q + 1] < S.gmax) {
          this.liftOut(S);
          break;
        }
    }
    return any;
  }
  jac(S, j, s, nx, ny, nz, g, Ai, gain) {
    const n = S.n,
      d = S.dir;
    for (let i = 0; i <= j; i++) {
      const l = S.h * (i < j ? 1 : s),
        q = 3 * i;
      g[q] = l * (d[q + 1] * nz - d[q + 2] * ny);
      g[q + 1] = l * (d[q + 2] * nx - d[q] * nz);
      g[q + 2] = l * (d[q] * ny - d[q + 1] * nx);
    }
    let c = 0;
    for (let i = 0; i <= j; i++)
      for (let k = 0; k <= j; k++)
        c += Ai[i * n + k] * (g[3 * i] * g[3 * k] + g[3 * i + 1] * g[3 * k + 1] + g[3 * i + 2] * g[3 * k + 2]);
    return c * gain;
  }
  slipAt(S, c, j, s, u, nx, ny, nz, dt) {
    const q = 3 * j,
      p = S.pos,
      p0 = this.prev,
      cv = c ? c.velAt(u, this._cv) : ZERO,
      d = S.dir;
    let rx = p[q] - p0[q] + (p[q + 3] - p[q] - p0[q + 3] + p0[q]) * s - cv[0] * dt;
    let ry = p[q + 1] - p0[q + 1] + (p[q + 4] - p[q + 1] - p0[q + 4] + p0[q + 1]) * s - cv[1] * dt;
    let rz = p[q + 2] - p0[q + 2] + (p[q + 5] - p[q + 2] - p0[q + 5] + p0[q + 2]) * s - cv[2] * dt;
    const pr = rx * nx + ry * ny + rz * nz;
    rx -= pr * nx;
    ry -= pr * ny;
    rz -= pr * nz;
    const sl = Math.sqrt(rx * rx + ry * ry + rz * rz),
      D = this._dir;
    if (sl > 0) {
      D[0] = -rx / sl;
      D[1] = -ry / sl;
      D[2] = -rz / sl;
    }
    return sl;
  }
  findContact(S, B, j) {
    const c = B.c,
      p = S.pos,
      q = 3 * j,
      st = this._st;
    segSeg(p[q], p[q + 1], p[q + 2], p[q + 3], p[q + 4], p[q + 5], c.a[0], c.a[1], c.a[2], c.b[0], c.b[1], c.b[2], st);
    const s = st[0],
      u = st[1];
    const cx = c.a[0] + (c.b[0] - c.a[0]) * u,
      cy = c.a[1] + (c.b[1] - c.a[1]) * u,
      cz = c.a[2] + (c.b[2] - c.a[2]) * u;
    const ox = p[q] + (p[q + 3] - p[q]) * s - cx,
      oy = p[q + 1] + (p[q + 4] - p[q + 1]) * s - cy,
      oz = p[q + 2] + (p[q + 5] - p[q + 2]) * s - cz;
    const dist = Math.sqrt(ox * ox + oy * oy + oz * oz);
    const rc = c.ra + (c.rb - c.ra) * u,
      rs = S.rad[j] + (S.rad[j + 1] - S.rad[j]) * s,
      outer = rc + c.coat + rs;
    const p0 = this.prev,
      mvx = p[q + 3] - p0[q + 3],
      mvy = p[q + 4] - p0[q + 4],
      mvz = p[q + 5] - p0[q + 5];
    const travel = B.move + Math.sqrt(mvx * mvx + mvy * mvy + mvz * mvz);
    if (dist >= outer + travel) return null;
    const R = rc + this.coatK * c.coat + rs;
    let depth = R - dist,
      nx = 0,
      ny = 0,
      nz = 0;
    if (dist > 1e-9) {
      nx = ox / dist;
      ny = oy / dist;
      nz = oz / dist;
    }
    if (travel > 0.25 * rc || dist <= 1e-9) {
      const s0 = this._st0,
        A = B.pa,
        Z = B.pb;
      segSeg(p0[q], p0[q + 1], p0[q + 2], p0[q + 3], p0[q + 4], p0[q + 5], A[0], A[1], A[2], Z[0], Z[1], Z[2], s0);
      let mx = p0[q] + (p0[q + 3] - p0[q]) * s0[0] - (A[0] + (Z[0] - A[0]) * s0[1]);
      let my = p0[q + 1] + (p0[q + 4] - p0[q + 1]) * s0[0] - (A[1] + (Z[1] - A[1]) * s0[1]);
      let mz = p0[q + 2] + (p0[q + 5] - p0[q + 2]) * s0[0] - (A[2] + (Z[2] - A[2]) * s0[1]);
      const ml = Math.sqrt(mx * mx + my * my + mz * mz);
      if (ml > 1e-9) {
        mx /= ml;
        my /= ml;
        mz /= ml;
        const along = ox * mx + oy * my + oz * mz;
        if (along < 0 && ml < R + travel + 1e-6) {
          const f = ml / (ml - along),
            M = this._mid;
          for (let k = 0; k < 6; k++) M[k] = p0[q + k] + (p[q + k] - p0[q + k]) * f;
          for (let k = 0; k < 3; k++) {
            M[6 + k] = A[k] + (c.a[k] - A[k]) * f;
            M[9 + k] = Z[k] + (c.b[k] - Z[k]) * f;
          }
          segSeg(M[0], M[1], M[2], M[3], M[4], M[5], M[6], M[7], M[8], M[9], M[10], M[11], s0);
          const lx = M[0] + (M[3] - M[0]) * s0[0] - M[6] - (M[9] - M[6]) * s0[1],
            ly = M[1] + (M[4] - M[1]) * s0[0] - M[7] - (M[10] - M[7]) * s0[1],
            lz = M[2] + (M[5] - M[2]) * s0[0] - M[8] - (M[11] - M[8]) * s0[1];
          const miss = Math.sqrt(lx * lx + ly * ly + lz * lz);
          if (miss < R) {
            const lat2 = Math.max(0, dist * dist - along * along);
            depth = Math.sqrt(Math.max(R * R - Math.min(lat2, miss * miss), 0.25 * R * R)) - along;
            nx = mx;
            ny = my;
            nz = mz;
          }
        }
      } else if (dist <= 1e-9) {
        nx = S.frame[0];
        ny = S.frame[1];
        nz = S.frame[2];
      }
    }
    if (dist >= outer && depth <= 0) return null;
    if (depth > 0 && !(j === S.n - 1 && s > 0.999)) {
      const d = S.dir;
      let tx = d[q],
        ty = d[q + 1],
        tz = d[q + 2];
      const nb = s > 0.999 ? q + 3 : s < 0.001 && j > 0 ? q - 3 : q;
      if (nb !== q) {
        tx += d[nb];
        ty += d[nb + 1];
        tz += d[nb + 2];
        const il = 1 / (Math.sqrt(tx * tx + ty * ty + tz * tz) || 1);
        tx *= il;
        ty *= il;
        tz *= il;
      }
      const pr = nx * tx + ny * ty + nz * tz;
      nx -= pr * tx;
      ny -= pr * ty;
      nz -= pr * tz;
      const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (nl > 0.2) {
        nx /= nl;
        ny /= nl;
        nz /= nl;
        depth = Math.min(depth / Math.max(nl, 0.7), Math.max(depth, R));
      } else depth = 0;
    }
    if (depth > 0) {
      const arc = (j + s) * S.h;
      if (arc < 1.25 * R + 0.1 * S.h) {
        const bx = S.base[0] - c.a[0],
          by = S.base[1] - c.a[1],
          bz = S.base[2] - c.a[2],
          ex = c.b[0] - c.a[0],
          ey = c.b[1] - c.a[1],
          ez = c.b[2] - c.a[2];
        const l2 = ex * ex + ey * ey + ez * ez,
          t = l2 > 1e-12 ? clamp((bx * ex + by * ey + bz * ez) / l2, 0, 1) : 0;
        const bd = Math.sqrt((bx - ex * t) ** 2 + (by - ey * t) ** 2 + (bz - ez * t) ** 2);
        if (bd < R) depth -= Math.max(0, R - (bd + 0.8 * Math.max(0, arc - 0.1 * S.h)));
      }
    }
    const K = this._K;
    K.s = s;
    K.u = u;
    K.nx = nx;
    K.ny = ny;
    K.nz = nz;
    K.ov = Math.max(0, outer - dist);
    K.depth = depth;
    return K;
  }
  checkSnow(S, dt) {
    this.velocities(S);
    const V = this.Vel,
      d = S.dir,
      pv = S.snowV,
      pa = S.snowA,
      kf = 1 - Math.exp(-dt / 0.012),
      P = S.P,
      g = this.world.gravity;
    const live = this.shedOn && S.canShed,
      cT = Math.cos(P.snowTilt);
    let rel = null;
    for (let j = 0, q = 0; j < S.n; j++, q += 3) {
      for (let k = 0; k < 3; k++) {
        const v = 0.5 * (V[q + k] + V[q + 3 + k]);
        pa[q + k] += kf * ((v - pv[q + k]) / dt - pa[q + k]);
        pv[q + k] = v;
      }
      if (!live || S.shed0[j] || S.mSnow[j] <= 0) continue;
      const ax = pa[q],
        ay = pa[q + 1],
        az = pa[q + 2],
        a = Math.sqrt(ax * ax + ay * ay + az * az);
      const c = d[q] * S.refDir[q] + d[q + 1] * S.refDir[q + 1] + d[q + 2] * S.refDir[q + 2];
      let fail = a > P.snowShake || c < cT;
      if (!fail && g > 0 && c < 0.998) fail = slopeOf(-ax, -g - ay, -az, d, q) > S.slopeMax[j];
      if (fail) (rel || (rel = []))[j] = 1;
    }
    if (!rel) return;
    const out = new Array(S.n).fill(0);
    for (let j = 0; j < S.n; j++) {
      if (S.shed0[j] || S.mSnow[j] <= 0) continue;
      let go = rel[j] === 1;
      if (!go && (rel[j - 1] || rel[j + 1])) {
        const q = 3 * j,
          c = d[q] * S.refDir[q] + d[q + 1] * S.refDir[q + 1] + d[q + 2] * S.refDir[q + 2];
        go = c < Math.cos(0.6 * P.snowTilt) || Math.hypot(pa[q], pa[q + 1], pa[q + 2]) > 0.6 * P.snowShake;
      }
      if (go) {
        out[j] = S.mSnow[j] * clamp(P.snowShed, 0, 1);
        S.shed0[j] = 1;
      }
    }
    this.release(S, out);
  }
  shake(i, share = 1) {
    this.prepare();
    const S = this.stems[i],
      out = [];
    this.velocities(S);
    for (let j = 0; j < S.n; j++) {
      out.push(S.mSnow[j] * clamp(share, 0, 1));
      S.shed0[j] = 1;
      for (let k = 0; k < 3; k++) S.snowV[3 * j + k] = 0.5 * (this.Vel[3 * j + k] + this.Vel[3 * j + 3 + k]);
    }
    return this.release(S, out);
  }
  release(S, out) {
    let m = 0,
      x = 0,
      y = 0,
      z = 0,
      vx = 0,
      vy = 0,
      vz = 0,
      left = 0,
      live = false;
    for (let j = 0; j < S.n; j++) {
      const r = Math.min(out[j], S.mSnow[j]),
        q = 3 * j,
        p = S.pos;
      if (r > 0) {
        m += r;
        x += r * 0.5 * (p[q] + p[q + 3]);
        y += r * 0.5 * (p[q + 1] + p[q + 4]);
        z += r * 0.5 * (p[q + 2] + p[q + 5]);
        vx += r * S.snowV[q];
        vy += r * S.snowV[q + 1];
        vz += r * S.snowV[q + 2];
        S.mSnow[j] -= r;
      }
      left += S.mSnow[j];
      if (!S.shed0[j] && S.mSnow[j] > 0) live = true;
    }
    S.hasSnowLive = live;
    if (m <= 0) return 0;
    S.load = left;
    this.shedMass += m;
    this.loads[S.index] = left;
    this.buildMass(S, true);
    for (let A = S; A.parent >= 0;) {
      A = this.stems[A.parent];
      this.gatherKidSnow(A);
      this.buildMass(A, true);
    }
    this.wake(S);
    const pos = [x / m, y / m, z / m],
      vel = [vx / m, vy / m, vz / m],
      source = 'plants:' + S.index;
    const pw = m * clamp(S.P.snowPowder, 0, 1),
      cl = m - pw;
    if (cl > 0) {
      const vol = cl / this.rhoSnow,
        piece = (4 / 3) * Math.PI * 0.012 ** 3,
        count = Math.max(1, Math.ceil(vol / piece));
      this.world.emit({
        type: 'eject',
        pos: pos.slice(),
        vel: vel.slice(),
        mass: cl,
        radius: Math.cbrt(((0.75 / Math.PI) * vol) / count),
        count,
        spread: 0.15,
        kind: 'clump',
        source,
        density: this.rhoSnow,
      });
    }
    if (pw > 0)
      this.world.emit({
        type: 'eject',
        pos: pos.slice(),
        vel: vel.slice(),
        mass: pw,
        radius: clamp(Math.cbrt((0.24 * pw) / 2), 0.01, 0.15),
        count: 1,
        spread: 0.4,
        kind: 'powder',
        source,
      });
    this.world.emit({ type: 'shed', source, pos: pos.slice(), mass: m });
    return m;
  }
  step(dt, t) {
    if (!this.ready) this.prepare();
    this.epoolUsed = 0;
    const W = this.world,
      now = W.n,
      tick = (now + 1) % this.stride === 0,
      hot = this.sweep();
    this.fb = W.on('plants.feedback');
    for (const c of W.colliders) if (c.flexMax) c.flexMax = 0;
    for (let i = 0; i < hot.length; i++) {
      const tr = hot[i];
      this.touchStep(tr, dt, t);
      tr.cands.length = 0;
      tr.seen = now;
    }
    const trees = this.trees,
      T = trees.length;
    if (!tick) {
      if (this.stride === 1) return;
      for (let i = (16 - (now & 15)) & 15; i < T; i += 16) {
        const tr = trees[i];
        if (tr.seen !== now && tr.root.asleep) this.pollWind(tr, t);
      }
      if (this.awake)
        for (let i = 0; i < T; i++) {
          const tr = trees[i];
          if (tr.seen !== now) {
            const S = tr.root;
            if (S.resting) this.wake(S);
            if (!S.asleep) S.acc += dt;
          }
        }
      return;
    }
    let awake = false;
    for (let i = 0; i < T; i++) {
      const tr = trees[i];
      if (tr.seen === now) continue;
      const S = tr.root;
      if (S.resting) this.wake(S);
      if (S.asleep) {
        if (((now + i) & 15) === 0) this.pollWind(tr, t);
        if (S.asleep) continue;
      }
      S.acc += dt;
      this.freeStep(tr, t);
      if (!S.asleep) awake = true;
    }
    this.awake = awake;
  }
  pollWind(tr, t) {
    const S = tr.root,
      keep0 = S.wind[0],
      keep1 = S.wind[1],
      keep2 = S.wind[2];
    if (this.rhoAir <= 0 || S.resting) return;
    this.sampleWind(S, t);
    const a = S.wind;
    if (Math.abs(a[0] - keep0) + Math.abs(a[1] - keep1) + Math.abs(a[2] - keep2) < 0.15) {
      a[0] = keep0;
      a[1] = keep1;
      a[2] = keep2;
      return;
    }
    this.wake(S);
  }
  freeStep(tr, t) {
    const h = tr.root.acc;
    tr.root.acc = 0;
    let calm = true;
    for (const C of tr.members) {
      if (!C.fresh || ++C.wctr % this.windEvery === 0) {
        this.sampleWind(C, t);
        C.fresh = true;
      }
      if (C.touched > 0) C.touched--;
      if (C.shown) {
        C.shown = null;
        C.force[0] = C.force[1] = C.force[2] = 0;
      }
      if (C.parent >= 0) this.attach(C, h);
      if (C.freed.length) C.freed = [];
      this.integrate(C, h, null);
      this.output(C);
      if (C.vmax * C.length * C.length > 9e-6) calm = false;
    }
    this.maybeSleep(tr, calm, h);
  }
  maybeSleep(tr, calm, h) {
    const S = tr.root;
    if (!this.sleepOn || !calm) {
      S.still = 0;
      return false;
    }
    S.still += h;
    if (S.still < 0.4) return false;
    for (const C of tr.members) {
      C.asleep = true;
      C.om.fill(0);
      C.baseVel.fill(0);
      C.snowV.fill(0);
      C.snowA.fill(0);
      C.acc = 0;
      C.touched = 0;
    }
    return true;
  }
  touchStep(tr, dt, t) {
    const S = tr.root,
      all = tr.cands;
    let close = false;
    for (const C of tr.members) {
      C.cands.length = 0;
      for (const B of all)
        if (this.near(C, B)) {
          C.cands.push(B);
          close = true;
        }
    }
    if (S.asleep) {
      let wake = false;
      if (S.resting) {
        for (const r of S.resting) {
          const c = this.world.colliders[r[0]];
          if (!c || !c.enabled || !samePose(c, r) || !all.some((B) => B.c === c)) {
            wake = true;
            break;
          }
        }
      }
      if (!wake && close)
        for (const C of tr.members) {
          for (let q = 0; q < C.pos.length; q++) this.prev[q] = C.pos[q];
          for (const B of C.cands) {
            if (S.resting && S.resting.some((r) => r[0] === B.c.id)) continue;
            for (let j = 0; j < C.n; j++) {
              const K = this.findContact(C, B, j);
              if (K && K.depth > 0) {
                wake = true;
                break;
              }
            }
            if (wake) break;
          }
          if (wake) break;
        }
      if (!wake) {
        if (((this.world.n + tr.id) & 15) === 0) {
          this.pollWind(tr, t);
          wake = !S.asleep;
        }
        if (!wake) {
          if (S.resting) for (const C of tr.members) if (C.shown) this.apply(C);
          return;
        }
      }
      this.wake(S);
    }
    if (!close && tr.hot <= 0) {
      S.acc += dt;
      if ((this.world.n + 1) % this.stride === 0) this.freeStep(tr, t);
      return;
    }
    tr.hot = Math.max(0, tr.hot - 1);
    this.awake = true;
    let calm = true,
      moving = false;
    const h = S.acc + dt;
    S.acc = 0;
    for (const C of tr.members) {
      if (!C.fresh || ++C.wctr % (this.windEvery * this.stride) === 0) {
        this.sampleWind(C, t);
        C.fresh = true;
      }
      if (C.touched > 0) C.touched--;
      this.attach(C, h);
      const mark = this.epoolUsed;
      if (C.cands.length) {
        let sub = 1,
          top = 0;
        for (const B of C.cands) top = Math.max(top, B.move / Math.max(B.rmin, 0.01));
        if (top > 0.6 && h < 1.5 * dt) sub = Math.min(4, Math.ceil(top / 0.6));
        let hit;
        if (C.freed.length) this.cullFreed(C);
        if (!C.cands.length) {
          this.integrate(C, h, null);
          C.shown = null;
          C.force[0] = C.force[1] = C.force[2] = 0;
          C.jam = 0;
          this.output(C);
          if (C.vmax * C.length * C.length > 9e-6) calm = false;
          continue;
        }
        if (sub === 1) {
          hit = this.integrate(C, h, C.cands);
          this.collect(C, 1);
        } else hit = this.substep(C, h, sub);
        this.bound(C, h);
        if (hit) {
          tr.hot = 8;
          for (const B of C.cands) if (B.speed > 1e-3 || B.c.mass !== Infinity) moving = true;
        }
      } else {
        this.integrate(C, h, null);
        if (C.freed.length) C.freed = [];
        C.jam = 0;
        C.shown = null;
        C.contacts.length = 0;
        C.force[0] = C.force[1] = C.force[2] = 0;
      }
      this.epoolUsed = mark;
      C.contacts.length = 0;
      if (C.shown) this.apply(C);
      this.output(C);
      if (C.vmax * C.length * C.length > 9e-6) calm = false;
    }
    if (this.maybeSleep(tr, calm && !moving, dt)) {
      const r = [];
      for (const B of all) if (B.move === 0) r.push([B.c.id, ...B.c.a, ...B.c.b]);
      S.resting = r.length ? r : null;
    }
  }
  substep(C, h, sub) {
    const saved = C.cands.map((B) => ({
      B,
      a: B.c.a.slice(),
      b: B.c.b.slice(),
      pa: B.pa.slice(),
      pb: B.pb.slice(),
      move: B.move,
    }));
    const acc = [];
    let hit = false;
    const mark = this.epoolUsed;
    for (let i = 1; i <= sub; i++) {
      for (const s of saved) {
        for (let k = 0; k < 3; k++) {
          s.B.c.a[k] = s.pa[k] + ((s.a[k] - s.pa[k]) * i) / sub;
          s.B.c.b[k] = s.pb[k] + ((s.b[k] - s.pb[k]) * i) / sub;
          s.B.pa[k] = s.pa[k] + ((s.a[k] - s.pa[k]) * (i - 1)) / sub;
          s.B.pb[k] = s.pb[k] + ((s.b[k] - s.pb[k]) * (i - 1)) / sub;
        }
        s.B.move = s.move / sub;
      }
      if (this.integrate(C, h / sub, C.cands)) hit = true;
      this.collect(C, 1 / sub, acc);
      this.epoolUsed = mark;
    }
    for (const s of saved) {
      for (let k = 0; k < 3; k++) {
        s.B.c.a[k] = s.a[k];
        s.B.c.b[k] = s.b[k];
        s.B.pa[k] = s.pa[k];
        s.B.pb[k] = s.pb[k];
      }
      s.B.move = s.move;
    }
    return hit;
  }
  collect(S, wgt, acc) {
    const out = acc || [];
    for (const E of S.contacts) {
      if (!E.c || (E.f <= 0 && E.overlap <= 0)) continue;
      let r = null;
      for (const o of out)
        if (o.id === E.c.id) {
          r = o;
          break;
        }
      const q = 3 * E.j,
        p = S.pos,
        pos = [
          p[q] + (p[q + 3] - p[q]) * E.s,
          p[q + 1] + (p[q + 4] - p[q + 1]) * E.s,
          p[q + 2] + (p[q + 5] - p[q + 2]) * E.s,
        ];
      if (!r)
        out.push(
          (r = {
            id: E.c.id,
            f: [0, 0, 0],
            fu: 0,
            fw: 0,
            n: [E.nx, E.ny, E.nz],
            pos,
            best: -1,
            ov: 0,
            ovn: [E.nx, E.ny, E.nz],
            slip: 0,
            grip: 0,
            gap: 0,
            count: 0,
            at: 0,
          }),
        );
      r.f[0] += wgt * E.tx;
      r.f[1] += wgt * E.ty;
      r.f[2] += wgt * E.tz;
      r.fu += wgt * E.f * E.u;
      r.fw += wgt * E.f;
      if (E.f > 0) r.count += wgt;
      if (E.f > r.best) {
        r.best = E.f;
        r.at = E.j + E.s;
        r.pos = pos;
        r.n = [E.nx, E.ny, E.nz];
      }
      if (E.overlap > r.ov) {
        r.ov = E.overlap;
        r.ovn = [E.nx, E.ny, E.nz];
      }
      if (E.f > 0) {
        r.slip = Math.max(r.slip, E.slip);
        r.grip = Math.max(r.grip, E.grip);
      }
      if (E.f > 0) r.gap = Math.min(r.gap, -Math.max(0, E.depth - this.coatK * E.c.coat));
    }
    S.shown = out.length ? out : null;
    S.force[0] = S.force[1] = S.force[2] = 0;
    for (const r of out) {
      S.force[0] += r.f[0];
      S.force[1] += r.f[1];
      S.force[2] += r.f[2];
    }
  }
  // end-on still gives by buckling and crease.
  strength(S, pos, at, fx, fy, fz) {
    const p = S.pos;
    let lim = Infinity;
    for (let j = 0; j <= Math.min(S.n - 1, Math.floor(at)); j++) {
      const seg = at - j;
      if (j > 0 && seg < 0.5) break;
      const q = 3 * j,
        rx = pos[0] - p[q],
        ry = pos[1] - p[q + 1],
        rz = pos[2] - p[q + 2];
      const arm = Math.hypot(ry * fz - rz * fy, rz * fx - rx * fz, rx * fy - ry * fx);
      const l = S.mcrit[j] / Math.max(arm, Math.max(0.3 * seg * S.h, 0.2 * S.length * (1 - j / S.n)));
      if (l < lim) lim = l;
    }
    return lim;
  }
  bound(S, dt) {
    const out = S.shown;
    S.use = 0;
    S.raw = 0;
    if (!out) {
      S.jam = Math.max(0, S.jam - dt);
      return;
    }
    let use = 0,
      a = null,
      b = null,
      deep = null;
    for (const r of out) {
      const m = Math.hypot(r.f[0], r.f[1], r.f[2]);
      if (r.fw <= 0 || m <= 0) continue;
      S.raw += m;
      r.use = m / this.strength(S, r.pos, r.at, r.f[0] / m, r.f[1] / m, r.f[2] / m);
      use += r.use;
      if (!deep || r.gap < deep.gap) deep = r;
    }
    S.use = use;
    if (!deep) {
      S.jam = Math.max(0, S.jam - dt);
      return;
    }
    for (let i = 0; i < out.length; i++)
      for (let k = i + 1; k < out.length; k++) {
        const A = out[i],
          B = out[k];
        if (A.fw <= 0 || B.fw <= 0) continue;
        if (A.n[0] * B.n[0] + A.n[1] * B.n[1] + A.n[2] * B.n[2] > -0.5) continue;
        const lo = Math.min(A.use || 0, B.use || 0);
        if ((lo > 0.8 && A.use + B.use > 2) || (lo > 0.3 && (A.gap < -0.003 || B.gap < -0.003))) {
          a = A;
          b = B;
        }
      }
    if (this.releaseOn && this.limitOn) {
      const rc = this.world.colliders[deep.id].ra,
        stuck =
          deep.gap < -Math.max(0.004, Math.min(0.01, 0.3 * rc)) ||
          (S.grounded && use > 4 && deep.n[1] < -0.7 && deep.gap < -0.002);
      if (a) S.jam += 2 * dt;
      else if (stuck) S.jam += dt;
      else S.jam = Math.max(0, S.jam - 0.5 * dt);
      if (S.jam > 0.04) {
        const drop = a ? (Math.abs(a.at - b.at) > 0.05 ? (a.at > b.at ? a : b) : a.use > b.use ? a : b) : deep;
        S.freed.push(drop.id);
        S.jam = 0;
        drop.f[0] = drop.f[1] = drop.f[2] = 0;
        drop.fw = 0;
        drop.fu = 0;
        drop.count = 0;
        drop.slip = 0;
        drop.grip = 0;
        drop.gap = 0;
        drop.ov = 0;
        use -= drop.use || 0;
        this.stats.released++;
      }
    }
    const sc = this.limitOn && use > 1 ? 1 / use : 1;
    S.force[0] = S.force[1] = S.force[2] = 0;
    for (const r of out)
      for (let k = 0; k < 3; k++) {
        r.f[k] *= sc;
        S.force[k] += r.f[k];
      }
    if (sc < 1)
      for (const r of out) {
        r.fw *= sc;
        r.fu *= sc;
      }
  }
  cullFreed(S) {
    const keep = [];
    for (const id of S.freed) {
      const i = S.cands.findIndex((B) => B.c.id === id);
      if (i < 0) continue;
      const c = S.cands[i].c,
        p = S.pos,
        st = this._st;
      let over = false;
      for (let j = 0, q = 0; j < S.n && !over; j++, q += 3) {
        segSeg(
          p[q],
          p[q + 1],
          p[q + 2],
          p[q + 3],
          p[q + 4],
          p[q + 5],
          c.a[0],
          c.a[1],
          c.a[2],
          c.b[0],
          c.b[1],
          c.b[2],
          st,
        );
        let d2 = 0;
        for (let k = 0; k < 3; k++)
          d2 += (p[q + k] + (p[q + 3 + k] - p[q + k]) * st[0] - (c.a[k] + (c.b[k] - c.a[k]) * st[1])) ** 2;
        const R = c.ra + (c.rb - c.ra) * st[1] + this.coatK * c.coat + S.rad[j] + 0.003;
        over = d2 < R * R;
      }
      if (over) {
        keep.push(id);
        S.cands.splice(i, 1);
      }
    }
    S.freed = keep;
  }
  apply(S) {
    for (const r of S.shown) {
      const c = this.world.colliders[r.id];
      if (c.coat > 0 && r.ov > 0) {
        const L = c.flexLoad;
        L[0] += r.ovn[0] * r.ov;
        L[1] += r.ovn[1] * r.ov;
        L[2] += r.ovn[2] * r.ov;
        L[3] += r.ov;
        c.flexMax = Math.max(c.flexMax || 0, r.ov);
      }
      if (this.fb && r.fw > 0) {
        let sc = 1;
        if (isFinite(c.mass) && c.mass > 0) {
          const mag = Math.hypot(r.f[0], r.f[1], r.f[2]),
            B = this._byId.get(r.id);
          const speed = Math.hypot(c.va[0], c.va[1], c.va[2]),
            cap = (c.mass * Math.max(speed, 0.05)) / this.world.dt,
            used = B ? B.used : 0;
          if (used + mag > cap) sc = Math.max(0, cap - used) / mag;
          if (B) B.used += mag * sc;
        }
        if (sc > 0) c.push(-r.f[0] * sc, -r.f[1] * sc, -r.f[2] * sc, r.fu / r.fw);
      }
    }
  }
  near(S, B) {
    const p = S.pos;
    let x0 = p[0],
      x1 = x0,
      y0 = p[1],
      y1 = y0,
      z0 = p[2],
      z1 = z0;
    for (let q = 3; q <= 3 * S.n; q += 3) {
      const x = p[q],
        y = p[q + 1],
        z = p[q + 2];
      if (x < x0) x0 = x;
      else if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      else if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      else if (z > z1) z1 = z;
    }
    const m =
      S.radius +
      0.005 +
      (S.asleep ? 0 : Math.min(0.15, 0.25 * S.length * Math.min(1, 0.2 + Math.sqrt(S.vmax) * this.hFree * 4)));
    return x1 + m > B.x0 && x0 - m < B.x1 && z1 + m > B.z0 && z0 - m < B.z1 && y1 + m > B.y0 && y0 - m < B.y1;
  }
  sampleWind(S, t) {
    const q = 3 * Math.ceil(S.n * 0.7),
      w = this._w,
      o = this.world.air.velocity(S.pos[q], S.pos[q + 1], S.pos[q + 2], t, w) || w;
    S.wind[0] = o[0];
    S.wind[1] = o[1];
    S.wind[2] = o[2];
  }
  sweep() {
    const byId = this._byId || (this._byId = new Map()),
      hot = this.hot;
    byId.clear();
    hot.length = 0;
    if (!this.trees.length || !this.world.on('plants.contact')) return hot;
    let used = 0;
    const wd = this.world.dt,
      cs = this.cellSz,
      tb = this.tb;
    for (const c of this.world.colliders) {
      if (!c.enabled || c.owner === this || (this.opts.collide && !this.opts.collide(c))) continue;
      const B =
        this._pool[used] ||
        (this._pool[used] = {
          c: null,
          pa: [0, 0, 0],
          pb: [0, 0, 0],
          x0: 0,
          x1: 0,
          y0: 0,
          y1: 0,
          z0: 0,
          z1: 0,
          move: 0,
          speed: 0,
          rmin: 0,
          used: 0,
        });
      const sp = Math.max(Math.hypot(c.va[0], c.va[1], c.va[2]), Math.hypot(c.vb[0], c.vb[1], c.vb[2]));
      if (sp * wd > 0.5) continue;
      B.c = c;
      B.speed = sp;
      B.move = sp * wd;
      B.rmin = Math.min(c.ra, c.rb);
      B.used = 0;
      for (let i = 0; i < 3; i++) {
        B.pa[i] = c.a[i] - c.va[i] * wd;
        B.pb[i] = c.b[i] - c.vb[i] * wd;
      }
      const r = Math.max(c.ra, c.rb) + c.coat + B.move;
      B.x0 = Math.min(c.a[0], c.b[0]) - r;
      B.x1 = Math.max(c.a[0], c.b[0]) + r;
      B.y0 = Math.min(c.a[1], c.b[1]) - r;
      B.y1 = Math.max(c.a[1], c.b[1]) + r;
      B.z0 = Math.min(c.a[2], c.b[2]) - r;
      B.z1 = Math.max(c.a[2], c.b[2]) + r;
      used++;
      byId.set(c.id, B);
      this.stampN = (this.stampN + 1) | 0;
      const visit = (i) => {
        if (this.stamp[i] === this.stampN) return;
        this.stamp[i] = this.stampN;
        const x = tb[4 * i],
          y = tb[4 * i + 1],
          z = tb[4 * i + 2],
          R = tb[4 * i + 3];
        if (x + R < B.x0 || x - R > B.x1 || z + R < B.z0 || z - R > B.z1 || y + R < B.y0 || y - R > B.y1) return;
        const L = this.trees[i].cands;
        if (!L.length) hot.push(this.trees[i]);
        L.push(B);
      };
      const a0 = Math.floor(B.x0 / cs),
        a1 = Math.floor(B.x1 / cs),
        b0 = Math.floor(B.z0 / cs),
        b1 = Math.floor(B.z1 / cs);
      if ((a1 - a0 + 1) * (b1 - b0 + 1) > 64) {
        for (let i = 0; i < this.trees.length; i++) visit(i);
        continue;
      }
      for (let a = a0; a <= a1; a++)
        for (let b = b0; b <= b1; b++) {
          const l = this.grid.get(a * 65536 + b);
          if (l) for (let k = 0; k < l.length; k++) visit(l[k]);
        }
    }
    return hot;
  }
  contacts(out) {
    if (this.opts.contacts === false) return out;
    for (const S of this.stems)
      if (S.shown)
        for (const r of S.shown)
          if (r.fw > 0) {
            const c = this.world.colliders[r.id],
              f = [-r.f[0], -r.f[1], -r.f[2]],
              area = Math.max(1e-8, 2 * S.radius * Math.min(S.h, 2 * c.ra) * Math.max(1, r.count));
            out.push(
              contactRecord({
                collider: c.name,
                other: 'plants:' + S.index,
                material: S.material,
                pos: r.pos.slice(),
                normal: [-r.n[0], -r.n[1], -r.n[2]],
                force: f,
                area,
                pressure: Math.hypot(...f) / area,
                gap: r.gap,
                slip: r.slip,
                grip: r.grip,
                intended: false,
              }),
            );
          }
    return out;
  }
  geometry() {
    this.prepare();
    const N = this.stems.length,
      names = [...new Set(this.stems.map((S) => S.material))];
    const g = {
      materials: names,
      stem: new Int32Array(5 * N),
      stemFields: 'first,count,parent,material,level',
      info: new Float32Array(4 * N),
      infoFields: 'parentU,length,snow0,frequency',
      side: new Float32Array(3 * N),
      radius: new Float32Array(this.nNodes),
      rest: new Float32Array(3 * this.nNodes),
      snow: new Float32Array(this.nNodes),
    };
    const tmp = new Float64Array(3);
    this.stems.forEach((S, i) => {
      g.stem.set([S.first, S.count, S.parent, names.indexOf(S.material), S.level], 5 * i);
      g.info.set([S.parentU, S.length, S.snow0, S.frequency], 4 * i);
      g.side.set(S.frame0.subarray(0, 3), 3 * i);
      g.radius.set(S.rad, S.first);
      tmp.set(S.pos.subarray(0, 3));
      g.rest.set(tmp, 3 * S.first);
      for (let j = 0; j < S.n; j++) {
        for (let k = 0; k < 3; k++) {
          tmp[k] += S.h * S.refDir[3 * j + k];
          g.rest[3 * (S.first + j + 1) + k] = tmp[k];
        }
        g.snow[S.first + j] += 0.5 * S.mSnow0[j];
        g.snow[S.first + j + 1] += 0.5 * S.mSnow0[j];
      }
    });
    return g;
  }
  finish(clip) {
    (clip.extra || (clip.extra = {})).plants = this.geometry();
  }
  capsules(out, nodes = this.nodes, geo = null) {
    if (geo) {
      if (!out) {
        let m = 0;
        for (let i = 0; i < geo.stem.length; i += 5) m += geo.stem[i + 1] - 1;
        out = new Float32Array(8 * m);
      }
      let o = 0;
      for (let i = 0; i < geo.stem.length; i += 5)
        for (let j = geo.stem[i]; j < geo.stem[i] + geo.stem[i + 1] - 1; j++, o += 8) {
          for (let k = 0; k < 6; k++) out[o + k] = nodes[3 * j + k];
          out[o + 6] = geo.radius[j];
          out[o + 7] = geo.radius[j + 1];
        }
      return out;
    }
    out ||= new Float32Array(8 * (this.nNodes - this.stems.length));
    let o = 0;
    for (const S of this.stems)
      for (let j = 0; j < S.n; j++, o += 8) {
        for (let k = 0; k < 6; k++) out[o + k] = nodes[3 * (S.first + j) + k];
        out[o + 6] = S.rad[j];
        out[o + 7] = S.rad[j + 1];
      }
    return out;
  }
  save() {
    this.prepare();
    return {
      rng: this.rngState,
      shed: this.shedMass,
      hot: this.trees.map((t) => t.hot),
      st: this.stems.map((S) => ({
        a: SAVED.map((k) => S[k].slice()),
        v: SCALARS.map((k) => S[k]),
        ext: S.ext.map((e) => e.slice()),
        f: S.force.slice(),
        shown: cloneState(S.shown || null),
        resting: cloneState(S.resting),
        freed: S.freed.slice(),
      })),
    };
  }
  load(st) {
    this.prepare();
    this.awake = true;
    for (const c of this.world.colliders) if (c.flexMax) c.flexMax = 0;
    this.rngState = st.rng;
    this.shedMass = st.shed;
    this.trees.forEach((t, i) => {
      t.hot = st.hot[i];
      t.seen = -1;
    });
    this.stems.forEach((S, i) => {
      const o = st.st[i];
      SAVED.forEach((k, q) => S[k].set(o.a[q]));
      SCALARS.forEach((k, q) => (S[k] = o.v[q]));
      S.ext = o.ext.map((e) => e.slice());
      S.force = o.f.slice();
      S.shown = cloneState(o.shown);
      S.resting = cloneState(o.resting);
      S.freed = o.freed.slice();
    });
    for (const S of this.stems) {
      if (S.snow0 > 0 || S.kids.length) {
        this.gatherKidSnow(S);
        this.buildMass(S, true);
      }
      this.output(S);
    }
  }
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function slopeOf(fx, fy, fz, d, q) {
  const al = fx * d[q] + fy * d[q + 1] + fz * d[q + 2],
    t2 = fx * fx + fy * fy + fz * fz;
  return Math.abs(al) / Math.sqrt(Math.max(1e-12, t2 - al * al));
}

function lump(m, j, s, v) {
  if (s >= 0.5) {
    const t = 2 * s - 1;
    m[2 * j] += v * (1 - t);
    m[2 * j + 1] += v * t;
  } else if (j > 0) {
    const t = 2 * s;
    m[2 * j - 1] += v * (1 - t);
    m[2 * j] += v * t;
  } else m[0] += v * 2 * s;
}
function massMatrix(m, n, h, M) {
  let beyond = 0;
  for (let i = n - 1; i >= 0; i--) {
    const mm = m[2 * i],
      me = m[2 * i + 1] + beyond;
    M[i * n + i] = h * h * (0.25 * mm + me);
    const c = h * h * (0.5 * mm + me);
    for (let k = 0; k < i; k++) M[k * n + i] = M[i * n + k] = c;
    beyond = me + mm;
  }
}
function matvec(A, v, n, s, add, out) {
  for (let i = 0; i < n; i++) {
    let x = 0,
      y = 0,
      z = 0;
    for (let k = 0, r = i * n, q = 0; k < n; k++, q += 3) {
      const m = A[r + k];
      x += m * v[q];
      y += m * v[q + 1];
      z += m * v[q + 2];
    }
    const o = 3 * i;
    if (add) {
      out[o] += s * x;
      out[o + 1] += s * y;
      out[o + 2] += s * z;
    } else {
      out[o] = s * x;
      out[o + 1] = s * y;
      out[o + 2] = s * z;
    }
  }
}
function pushInto(n, Ai, g, s, j, corr) {
  if (s === 0) return;
  for (let i = 0; i < n; i++) {
    let x = 0,
      y = 0,
      z = 0;
    for (let k = 0, q = 0; k <= j; k++, q += 3) {
      const m = Ai[i * n + k];
      x += m * g[q];
      y += m * g[q + 1];
      z += m * g[q + 2];
    }
    corr[3 * i] += s * x;
    corr[3 * i + 1] += s * y;
    corr[3 * i + 2] += s * z;
  }
}
function rotate(d, q, x, y, z) {
  const dx = d[q],
    dy = d[q + 1],
    dz = d[q + 2],
    pr = x * dx + y * dy + z * dz;
  x -= pr * dx;
  y -= pr * dy;
  z -= pr * dz;
  const a2 = x * x + y * y + z * z;
  if (a2 < 1e-30) return;
  const cx = y * dz - z * dy,
    cy = z * dx - x * dz,
    cz = x * dy - y * dx;
  let c, s;
  if (a2 < 1e-4) {
    c = 1 - a2 / 2;
    s = 1 - a2 / 6;
  } else {
    const a = Math.sqrt(a2);
    c = Math.cos(a);
    s = Math.sin(a) / a;
  }
  const nx = dx * c + cx * s,
    ny = dy * c + cy * s,
    nz = dz * c + cz * s,
    il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
  d[q] = nx * il;
  d[q + 1] = ny * il;
  d[q + 2] = nz * il;
}

function invertSPD(A, n, out) {
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let s = A[i * n + j];
      for (let k = 0; k < j; k++) s -= A[i * n + k] * A[j * n + k];
      A[i * n + j] = i === j ? Math.sqrt(s > 1e-300 ? s : 1e-300) : s / A[j * n + j];
    }
  for (let c = 0; c < n; c++) {
    for (let i = 0; i < n; i++) {
      let s = i === c ? 1 : 0;
      for (let k = 0; k < i; k++) s -= A[i * n + k] * out[k * n + c];
      out[i * n + c] = s / A[i * n + i];
    }
    for (let i = n - 1; i >= 0; i--) {
      let s = out[i * n + c];
      for (let k = i + 1; k < n; k++) s -= A[k * n + i] * out[k * n + c];
      out[i * n + c] = s / A[i * n + i];
    }
  }
}
const samePose = (c, r) =>
  r[1] === c.a[0] && r[2] === c.a[1] && r[3] === c.a[2] && r[4] === c.b[0] && r[5] === c.b[1] && r[6] === c.b[2];
const ZERO = [0, 0, 0];
