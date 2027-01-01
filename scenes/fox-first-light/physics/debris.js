import { PHASE } from './world.js';
import { clamp, cloneState, capsuleDist } from './util.js';
import { sinkFor } from './ground.js';
import defs from './materials-debris.js';

const ZMAX = 0.93,
  TAU = Math.PI * 2,
  DEG = Math.PI / 180,
  TS = 4,
  TN = 1 << TS;
const FLY = 1,
  ROLL = 2,
  REST = 3;
const CRUST_TAKEN = 4;
const DI = [1, -1, 0, 0, 1, -1, 1, -1],
  DJ = [0, 0, 1, -1, 1, 1, -1, -1],
  DL = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];

export const DEBRIS_STRIDE = 12;
export const DEBRIS_LAYOUT = ['x', 'y', 'z', 'radius', 'qx', 'qy', 'qz', 'qw', 'spin', 'seed', 'density', 'alpha'];
const KEYS = [
  'x',
  'y',
  'z',
  'vx',
  'vy',
  'vz',
  'm',
  'r',
  'rho',
  'seed',
  'spin',
  'w',
  'ax',
  'az',
  'age',
  'ground',
  'ox',
  'oy',
  'oz',
  'roll',
];

const lattice = (p, q, s) => {
  let t = Math.imul(p, 374761393) ^ Math.imul(q, 668265263) ^ s;
  t = Math.imul(t ^ (t >>> 13), 1274126177);
  return ((t ^ (t >>> 16)) >>> 0) / 2147483648 - 1;
};
const sphereR = (m, rho) => Math.cbrt((3 * m) / (4 * Math.PI * rho));

export function criticalHeight(c, rho, g = 9.81) {
  return g > 0 ? (4 * c) / (rho * g) : Infinity;
}

export class Debris {
  constructor(world, o = {}) {
    this.name = 'debris';
    this.phase = PHASE.debris;
    this.world = world;
    this.g = world.ground;
    world.materials.extend(defs);
    this.o = Object.assign(
      {
        maxClumps: 1500,
        hz: 120,
        relaxHz: 30,
        emitHz: 30,
        relaxPasses: 6,
        maxPasses: 400,
        mergeRadius: 0.008,
        minRadius: 0.003,
        maxPerBurst: 48,
        impactCount: 16,
        maxFragments: 4,
        walls: true,
        contacts: true,
        wallVariation: 0.25,
        wallReach: 0.3,
        slumpRate: 1.5,
        minKick: 0.3,
        keepStampLoose: true,
        autoEvents: false,
        autoImpactEnergy: 0.3,
        maxRoll: 6,
        margin: 1,
        crumbRate: 120,
        wallJobs: 6,
        feedback: false,
        airImpulse: false,
        collide: true,
        drag: 1,
        roll: true,
        shatter: true,
        record: true,
        recordHz: 60,
        tolerance: 0.004,
        maxBytes: 1e6,
        emitClumpEvents: false,
      },
      o,
    );
    const r = world.random('debris');
    this.seedRng = Math.floor(r() * 4294967296) >>> 0;
    this.noiseSeed = Math.floor(r() * 4294967296) >>> 0;
    this.rs = this.seedRng;
    this.C = world.materials.get('snowclump');
    this.airRho = (world.materials.table.air || { density: 1.34 }).density;
    this.ledger = { taken: 0, airborne: 0, resting: 0, deposited: 0, powderOut: 0, external: 0 };
    this.stats = {
      slumped: 0,
      berm: 0,
      offGridTaken: 0,
      offGridDeposited: 0,
      overflow: 0,
      ejectEnergy: 0,
      shattered: 0,
      spawned: 0,
    };
    const g = this.g,
      N = g.nx * g.nz;
    this.N = N;
    this.A = g.cell * g.cell;
    this.anyLoose = g.loose.some((v) => v > 0);
    this.every = Math.max(1, Math.round(world.hz / this.o.hz));
    this.rEvery = Math.max(1, Math.round(world.hz / this.o.relaxHz));
    this.eEvery = Math.max(1, Math.round(world.hz / this.o.emitHz));
    this.kEvery = Math.max(1, Math.round(world.hz / this.o.recordHz));
    this.h0 = new Float32Array(N);
    this.tileH = new Uint8Array(Math.ceil(g.nx / TN) * Math.ceil(g.nz / TN));
    this.tnx = Math.ceil(g.nx / TN);
    this.tnz = Math.ceil(g.nz / TN);
    this.mats = [];
    this.matIndex = new Map();
    this.single = !g.o.materialAt && !g.regions.length;
    this.varied = !!g.o.firmness || g.regions.some((q) => (q.firmness ?? 1) !== 1);
    if (!this.single) this.mi = new Uint8Array(N);
    if (this.varied) this.gainA = new Float32Array(N);
    this.p0 = this.props(g.base);
    this.buf = new Float64Array(0);
    this.hcA = new Float64Array(N).fill(NaN);
    this.occ = new Uint32Array(N);
    this.epoch = 1;
    this.occBoxes = [];
    this.tiles = new Map();
    this.held = new Map();
    this.wallJobs = [];
    this.pend = [];
    this.bursts = [];
    this.recent = [];
    this.berms = [];
    this.sweep = 0;
    const K = this.o.maxClumps;
    this.n = 0;
    this.nRest = 0;
    this.dead = 0;
    this.woke = false;
    this.crumbBudget = this.o.crumbRate / 4;
    for (const k of KEYS) this[k] = new Float64Array(K);
    this.F = KEYS.map((k) => this[k]);
    this.st = new Uint8Array(K);
    this.tr = new Int32Array(K);
    this.from = new Int32Array(K);
    this.tracks = [];
    this.now = world.t;
    this._s = {};
    this._v = [0, 0, 0];
    this._d = [0, 0, 0, 0, 0];
    this._n = [0, 1, 0];
    this._self = false;
    this._cells = [];
    this._wts = [];
    this.chMass = world.channel('debris.mass', new Float32Array(6), {
      names: ['taken', 'airborne', 'resting', 'deposited', 'powderOut', 'external'],
      meta: { unit: 'kg' },
    });
    this.chCount = world.channel('debris.count', new Float32Array(2), { names: ['moving', 'resting'], step: true });
    this.chSum = world.channel('debris.centroid', new Float32Array(3), {
      names: ['x', 'y', 'z'],
      meta: { unit: 'm', note: 'mass centroid of all clumps' },
    });
    const prev = g.onStamp;
    g.onStamp = (i0, j0, i1, j1) => {
      if (prev) prev(i0, j0, i1, j1);
      if (!this._self && world.on('loose.debris')) this.activate(i0, j0, i1, j1, true);
    };
    if (this.o.keepStampLoose && N) {
      const orig = g.stamp;
      const stamp = (x, z, yb, rx, rz, ...rest) => {
        if (!this.anyLoose || !world.on('loose.debris')) return orig.call(g, x, z, yb, rx, rz, ...rest);
        const c = g.cell,
          R = Math.max(rx, rz);
        const i0 = Math.max(0, Math.floor((x - R - g.x0) / c)),
          i1 = Math.min(g.nx - 1, Math.floor((x + R - g.x0) / c));
        const j0 = Math.max(0, Math.floor((z - R - g.z0) / c)),
          j1 = Math.min(g.nz - 1, Math.floor((z + R - g.z0) / c));
        const before = this.looseMassIn(i0, j0, i1, j1);
        const out = orig.call(g, x, z, yb, rx, rz, ...rest);
        if (before > 0) {
          const lost = before - this.looseMassIn(i0, j0, i1, j1);
          if (lost > 1e-12) this.addBerm(x, z, R, lost);
        }
        return out;
      };
      g.stamp = stamp;
      this.ownsStamp = true;
    }
    world.listen('eject', (e) => this.onEject(e));
    world.listen('impact', (e) => this.onImpact(e, false));
    world.listen('break', (e) => this.onBreak(e, false));
  }
  rand() {
    let a = (this.rs = (this.rs + 0x6d2b79f5) >>> 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  sym() {
    return this.rand() * 2 - 1;
  }
  gauss() {
    return (this.rand() + this.rand() + this.rand() - 1.5) * 2;
  }
  noise(i, j) {
    const s = this.g.cell / 0.06,
      x = i * s,
      z = j * s,
      a = Math.floor(x),
      b = Math.floor(z),
      sd = this.noiseSeed;
    let u = x - a,
      v = z - b;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const h0 = lattice(a, b, sd),
      h1 = lattice(a, b + 1, sd),
      p = h0 + (lattice(a + 1, b, sd) - h0) * u,
      q = h1 + (lattice(a + 1, b + 1, sd) - h1) * u;
    return p + (q - p) * v;
  }
  props(M) {
    let p = this.matIndex.get(M);
    if (p) return p;
    const C = this.C,
      v = (k, d) => (M[k] !== undefined ? M[k] : C[k] !== undefined ? C[k] : d);
    const soft = M.strength < 1e6,
      g = this.world.gravity;
    p = {
      id: this.mats.length,
      M,
      soft,
      rho: M.density,
      L: M.layer,
      zmax: ZMAX * M.layer,
      tan: M.repose ?? 0.73,
      rl: M.looseDensity ?? (soft ? M.density : 150),
      c: soft ? (M.wallCohesion ?? 0.106 * M.strength) : 1e12,
      disp: soft ? M.displace : 0,
      eject: soft ? M.eject : 0,
      pw: v('powderShare'),
      cr: v('clumpRadius'),
      crho: M.clumpDensity ?? (soft ? Math.max(C.density, M.density * 1.3) : C.density),
      e: v('clumpRestitution'),
      mur: v('clumpRoll'),
      shat: v('clumpShatter'),
      mu: soft ? C.mu : Math.min(C.mu, M.muSlip || C.mu),
      ang: v('ejectAngle') * DEG,
      angSd: v('ejectAngleSd') * DEG,
      ex: v('ejectExp'),
      exN: v('ejectCountExp'),
      obl: v('ejectOblique') * DEG,
      v1: v('ejectSpeed'),
      cap: v('ejectCap'),
      kick: v('kick'),
      kang: v('kickAngle') * DEG,
      lift: v('liftShare'),
      crumble: v('crumble'),
      crustRho: v('crustDensity'),
      plate: v('plateShare'),
      ring: v('plateRing'),
      crustT: M.crust > 0 ? M.crustThickness : 0,
    };
    p.hc = soft ? criticalHeight(p.c, p.rho, g) : Infinity;
    p.bit = 2 | (M.crust > 0 ? 1 : 0);
    this.mats.push(p);
    this.matIndex.set(M, p);
    return p;
  }
  fillTile(t) {
    const g = this.g,
      s = this._s,
      i0 = (t % this.tnx) << TS,
      j0 = Math.floor(t / this.tnx) << TS,
      c = g.cell;
    for (let j = j0; j < Math.min(g.nz, j0 + TN); j++)
      for (let i = i0; i < Math.min(g.nx, i0 + TN); i++) {
        const k = j * g.nx + i,
          x = g.x0 + (i + 0.5) * c,
          z = g.z0 + (j + 0.5) * c;
        this.h0[k] = g.height(x, z);
        if (!this.single || this.varied) {
          g.matAt(x, z, s);
          if (this.mi) this.mi[k] = this.props(s.mat).id;
          if (this.gainA) this.gainA[k] = s.gain;
        }
      }
    this.tileH[t] = 1;
  }
  prep(i0, j0, i1, j1) {
    for (let tj = j0 >> TS; tj <= j1 >> TS; tj++)
      for (let ti = i0 >> TS; ti <= i1 >> TS; ti++) {
        const t = tj * this.tnx + ti;
        if (!this.tileH[t]) this.fillTile(t);
      }
  }
  cell(i, j) {
    const t = (j >> TS) * this.tnx + (i >> TS);
    if (!this.tileH[t]) this.fillTile(t);
    return j * this.g.nx + i;
  }
  P(k) {
    return this.mi ? this.mats[this.mi[k]] : this.p0;
  }
  propsAt(x, z) {
    this.g.matAt(x, z, this._s);
    return this.props(this._s.mat);
  }
  looseMassIn(i0, j0, i1, j1) {
    if (i0 > i1 || j0 > j1) return 0;
    const g = this.g,
      L = g.loose;
    let m = 0;
    if (this.mi) this.prep(i0, j0, i1, j1);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * g.nx + i;
        if (L[k] > 0) m += L[k] * (this.mi ? this.mats[this.mi[k]].rl : this.p0.rl);
      }
    return m * this.A;
  }
  gridMass(ref) {
    const g = this.g;
    if (!this.N) return 0;
    this.prep(0, 0, g.nx - 1, g.nz - 1);
    let m = 0;
    for (let k = 0; k < this.N; k++) {
      const p = this.P(k);
      m += g.loose[k] * p.rl;
      if (ref && g.zp[k] !== ref[k]) m -= p.rho * p.L * Math.log((p.L - ref[k]) / (p.L - g.zp[k]));
    }
    for (const q of this.berms) m += q.m / this.A;
    return m * this.A;
  }
  addLoose(k, mass) {
    this.g.loose[k] += mass / (this.P(k).rl * this.A);
    this.anyLoose = true;
  }
  rmLoose(k, mass) {
    const L = this.g.loose,
      f = this.P(k).rl * this.A,
      have = L[k] * f;
    if (mass >= have) {
      L[k] = 0;
      return have;
    }
    const o = L[k];
    L[k] = o - mass / f;
    return (o - L[k]) * f;
  }
  dig(k, z1) {
    const p = this.P(k),
      Z = this.g.zp,
      z0 = Z[k];
    if (!p.soft) return 0;
    if (z1 > p.zmax) z1 = p.zmax;
    if (z1 <= z0) return 0;
    Z[k] = z1;
    this.g.broken[k] |= p.bit;
    return p.rho * p.L * Math.log((p.L - z0) / (p.L - Z[k])) * this.A;
  }
  digMass(k, mass, dmax) {
    const p = this.P(k),
      z0 = this.g.zp[k];
    if (!p.soft || mass <= 0) return 0;
    const z1 = p.L - (p.L - z0) * Math.exp(-mass / (p.rho * p.L * this.A));
    return this.dig(k, Math.min(z1, z0 + dmax));
  }
  touch(i0, j0, i1, j1) {
    this.g.mark(i0, j0, i1, j1);
    this.activate(i0, j0, i1, j1, false);
  }
  activate(i0, j0, i1, j1, ext) {
    const g = this.g;
    if (!this.N) return;
    if (ext) this.anyLoose = true;
    const a = Math.max(0, i0 - 1),
      b = Math.max(0, j0 - 1),
      c = Math.min(g.nx - 1, i1 + 1),
      d = Math.min(g.nz - 1, j1 + 1);
    for (let tj = b >> TS; tj <= d >> TS; tj++)
      for (let ti = a >> TS; ti <= c >> TS; ti++) this.tiles.set(tj * this.tnx + ti, this.o.maxPasses);
    if (ext && this.o.walls) this.addWallJob(i0, j0, i1, j1);
    if (this.nRest) this.woke = true;
  }
  addWallJob(i0, j0, i1, j1) {
    for (const q of this.wallJobs) {
      if (i1 < q[0] - 4 || i0 > q[2] + 4 || j1 < q[1] - 4 || j0 > q[3] + 4) continue;
      const a = Math.min(q[0], i0),
        b = Math.min(q[1], j0),
        c = Math.max(q[2], i1),
        d = Math.max(q[3], j1);
      if ((c - a < 48 && d - b < 48) || (a === q[0] && b === q[1] && c === q[2] && d === q[3])) {
        q[0] = a;
        q[1] = b;
        q[2] = c;
        q[3] = d;
        return;
      }
    }
    for (let j = j0; j <= j1; j += 48)
      for (let i = i0; i <= i1; i += 48) this.wallJobs.push([i, j, Math.min(i1, i + 47), Math.min(j1, j + 47)]);
  }
  buildOcc() {
    const g = this.g,
      B = this.occBoxes;
    B.length = 0;
    this.epoch = (this.epoch + 1) >>> 0;
    if (!this.epoch) {
      this.occ.fill(0);
      this.epoch = 1;
    }
    if (!this.N) return;
    for (const c of this.world.colliders) {
      if (!c.enabled || c.static) continue;
      const ct = c.contact,
        a = c.a,
        b = c.b;
      let rx = 0;
      if (ct && (ct.other === undefined || ct.other === 'ground') && ct.pos) {
        rx =
          Math.max(Math.sqrt((ct.area || 0) / Math.PI) * Math.sqrt(this.supportOf(c)?.aspect || 1), c.ra * 0.85) +
          g.cell;
        this.occDisc(ct.pos[0], ct.pos[2], rx);
      }
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]),
        ns = Math.min(12, Math.ceil(len / Math.max(0.01, 0.7 * Math.min(c.ra, c.rb))));
      for (let s = 0; s <= ns; s++) {
        const u = ns ? s / ns : 0,
          r = c.ra + (c.rb - c.ra) * u,
          x = a[0] + (b[0] - a[0]) * u,
          y = a[1] + (b[1] - a[1]) * u - r,
          z = a[2] + (b[2] - a[2]) * u;
        if (ct && s === 0 && ns === 0) {
          if (0.9 * r > rx) this.occDisc(x, z, 0.9 * r);
          break;
        }
        if (g.idx(x, z) < 0) continue;
        if (g.height(x, z) > y + 0.002 || g.surface(x, z) > y - 0.003) this.occDisc(x, z, r * 0.9 + 0.5 * g.cell);
      }
    }
  }
  occDisc(x, z, r) {
    const g = this.g,
      c = g.cell;
    r = Math.max(r, c * 0.75);
    const i0 = Math.max(0, Math.floor((x - r - g.x0) / c)),
      i1 = Math.min(g.nx - 1, Math.floor((x + r - g.x0) / c));
    const j0 = Math.max(0, Math.floor((z - r - g.z0) / c)),
      j1 = Math.min(g.nz - 1, Math.floor((z + r - g.z0) / c));
    if (i0 > i1 || j0 > j1) return;
    for (let j = j0; j <= j1; j++) {
      const dz = g.z0 + (j + 0.5) * c - z;
      for (let i = i0; i <= i1; i++) {
        const dx = g.x0 + (i + 0.5) * c - x;
        if (dx * dx + dz * dz <= r * r) this.occ[j * g.nx + i] = this.epoch;
      }
    }
    this.occBoxes.push([i0, j0, i1, j1]);
  }
  occNear(i0, j0, i1, j1) {
    for (const q of this.occBoxes) if (q[2] >= i0 && q[0] <= i1 && q[3] >= j0 && q[1] <= j1) return true;
    return false;
  }
  supportOf(c) {
    if (c.support) return c.support;
    if (c.sup) return c.sup;
    const it = c.owner && c.owner.items;
    if (Array.isArray(it)) for (const q of it) if (q && q.c === c) return q.s || q.sup || null;
    return null;
  }
  gather(x, z, r0, r1, dx = 0, dz = 0, cosMin = -2) {
    const g = this.g,
      c = g.cell,
      out = this._cells;
    out.length = 0;
    const i0 = Math.max(0, Math.floor((x - r1 - g.x0) / c)),
      i1 = Math.min(g.nx - 1, Math.floor((x + r1 - g.x0) / c));
    const j0 = Math.max(0, Math.floor((z - r1 - g.z0) / c)),
      j1 = Math.min(g.nz - 1, Math.floor((z + r1 - g.z0) / c));
    if (i0 > i1 || j0 > j1) return out;
    this.prep(i0, j0, i1, j1);
    this.box = [i0, j0, i1, j1];
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = g.x0 + (i + 0.5) * c - x,
          pz = g.z0 + (j + 0.5) * c - z,
          d = Math.sqrt(px * px + pz * pz);
        if (d > r1 || d < r0) continue;
        if (cosMin > -1 && d > 1e-9 && (px * dx + pz * dz) / d < cosMin) continue;
        const k = j * g.nx + i;
        if (this.occ[k] === this.epoch) continue;
        out.push(k);
      }
    return out;
  }
  takeCells(mass, dmax) {
    const cs = this._cells;
    if (!cs.length || mass <= 0) return 0;
    const L = this.g.loose;
    let got = 0,
      have = 0;
    for (const k of cs) have += L[k] * this.P(k).rl * this.A;
    if (have > 0) {
      const f = Math.min(1, mass / have);
      for (const k of cs) if (L[k] > 0) got += this.rmLoose(k, f >= 1 ? Infinity : L[k] * this.P(k).rl * this.A * f);
    }
    if (dmax > 0 && mass - got > 1e-12) {
      let ns = 0;
      for (const k of cs) if (this.P(k).soft && this.g.zp[k] < this.P(k).zmax) ns++;
      if (ns) {
        const each = (mass - got) / ns;
        for (const k of cs) if (this.g.zp[k] < this.P(k).zmax) got += this.digMass(k, each, dmax);
      }
    }
    if (got > 0) this.touch(...this.box);
    return got;
  }
  take(x, z, r0, r1, mass, dmax, dx, dz, cosMin) {
    if (mass <= 0) return 0;
    if (!this.N) {
      this.stats.offGridTaken += mass;
      this.book(mass);
      return mass;
    }
    let got = 0;
    if (cosMin !== undefined) {
      this.gather(x, z, r0, r1, dx, dz, cosMin);
      got += this.takeCells(mass, dmax);
    }
    if (got < mass * 0.98) {
      this.gather(x, z, r0, r1 + this.g.cell);
      got += this.takeCells(mass - got, dmax);
    }
    this.book(got);
    return got;
  }
  book(m) {
    this.ledger.taken += m;
    this.g.spawned += m;
  }
  put(x, z, r, mass) {
    const g = this.g;
    if (mass <= 0) return true;
    if (g.idx(x, z) < 0) {
      this.stats.offGridDeposited += mass;
      return false;
    }
    let R = Math.max(r, g.cell * 0.8),
      cs = this.gather(x, z, 0, R);
    for (let it = 0; it < 6 && !cs.length; it++) {
      const r0 = R;
      R = R + Math.max(2 * g.cell, R * 0.7);
      cs = this.gather(x, z, r0 * 0.5, R);
    }
    if (!cs.length) cs.push(g.idx(x, z));
    const W = this._wts;
    let sum = 0;
    for (let q = 0; q < cs.length; q++) {
      const k = cs[q],
        i = k % g.nx,
        j = (k - i) / g.nx,
        d = Math.hypot(g.x0 + (i + 0.5) * g.cell - x, g.z0 + (j + 0.5) * g.cell - z) / (R + g.cell);
      W[q] = Math.max(0.05, 1 - d * d);
      sum += W[q];
    }
    for (let q = 0; q < cs.length; q++) this.addLoose(cs[q], (mass * W[q]) / sum);
    this.touch(...this.box);
    return true;
  }
  deposit(x, z, r, mass) {
    if (mass <= 0) return;
    this.put(x, z, r, mass);
    this.ledger.deposited += mass;
  }
  relax(passes) {
    const g = this.g;
    if (!this.N) return;
    if (this.held.size)
      for (const [t, f] of this.held) {
        const i0 = (t % this.tnx) << TS,
          j0 = Math.floor(t / this.tnx) << TS;
        if (this.occNear(i0 - 2, j0 - 2, i0 + TN + 1, j0 + TN + 1)) continue;
        this.held.delete(t);
        if (f & 1) this.tiles.set(t, this.o.maxPasses);
        if (f & 2)
          this.addWallJob(
            Math.max(0, i0),
            Math.max(0, j0),
            Math.min(g.nx - 1, i0 + TN - 1),
            Math.min(g.nz - 1, j0 + TN - 1),
          );
      }
    if (!this.tiles.size) return;
    const list = [...this.tiles.keys()].sort((a, b) => a - b);
    for (const t of list) {
      let left = this.tiles.get(t);
      const ti = t % this.tnx,
        tj = (t - ti) / this.tnx;
      const i0 = ti << TS,
        j0 = tj << TS,
        i1 = Math.min(g.nx - 1, i0 + TN - 1),
        j1 = Math.min(g.nz - 1, j0 + TN - 1);
      const a0 = Math.max(0, i0 - 1),
        b0 = Math.max(0, j0 - 1),
        a1 = Math.min(g.nx - 1, i1 + 1),
        b1 = Math.min(g.nz - 1, j1 + 1);
      if (!this.anyLoose || !this.hasLoose(a0, b0, a1, b1)) {
        this.tiles.delete(t);
        continue;
      }
      this.prep(a0, b0, a1, b1);
      let moved = false,
        edge = 0,
        blocked = false;
      for (let s = 0; s < passes; s++) {
        const res = this.relaxPass(i0, j0, i1, j1, (this.sweep + s) & 1);
        if (res & 32) blocked = true;
        if (!(res & 16)) break;
        moved = true;
        edge |= res & 15;
      }
      if (blocked) this.held.set(t, (this.held.get(t) || 0) | 1);
      if (moved && --left > 0) {
        this.tiles.set(t, left);
        g.mark(a0, b0, a1, b1);
        if (this.nRest) this.woke = true;
        const wake = (u, v) => {
          if (u >= 0 && v >= 0 && u < this.tnx && v < this.tnz) {
            const q = v * this.tnx + u;
            if (!this.tiles.has(q)) this.tiles.set(q, left);
          }
        };
        if (edge & 1) wake(ti - 1, tj);
        if (edge & 2) wake(ti + 1, tj);
        if (edge & 4) wake(ti, tj - 1);
        if (edge & 8) wake(ti, tj + 1);
        if (edge & 3 && edge & 12) {
          wake(ti + (edge & 1 ? -1 : 1), tj + (edge & 4 ? -1 : 1));
        }
      } else {
        if (moved) g.mark(a0, b0, a1, b1);
        this.tiles.delete(t);
      }
    }
    this.sweep++;
  }
  hasLoose(i0, j0, i1, j1) {
    const L = this.g.loose,
      nx = this.g.nx;
    for (let j = j0; j <= j1; j++) for (let k = j * nx + i0, e = j * nx + i1; k <= e; k++) if (L[k] > 0) return true;
    return false;
  }
  relaxPass(i0, j0, i1, j1, rev) {
    const g = this.g,
      nx = g.nx,
      nz = g.nz,
      Z = g.zp,
      L = g.loose,
      H = this.h0,
      occ = this.occ,
      ep = this.epoch,
      c = g.cell;
    const mats = this.mats,
      mi = this.mi,
      p0 = this.p0,
      eps = 2e-4;
    let res = 0;
    const nj = j1 - j0,
      ni = i1 - i0;
    for (let jj = 0; jj <= nj; jj++) {
      const j = rev ? j1 - jj : j0 + jj;
      for (let ii = 0; ii <= ni; ii++) {
        const i = rev ? i1 - ii : i0 + ii,
          k = j * nx + i;
        if (L[k] === 0 && L[k + 1] === 0 && L[k + nx] === 0 && L[k + nx - 1] === 0 && L[k + nx + 1] === 0) continue;
        for (let d = 0; d < 4; d++) {
          const q = d === 0 ? 0 : d === 1 ? 2 : d === 2 ? 4 : 5,
            u = i + DI[q],
            v = j + DJ[q];
          if (u < 0 || u >= nx || v >= nz) continue;
          const n = v * nx + u;
          if (L[k] === 0 && L[n] === 0) continue;
          let hi = k,
            lo = n,
            dh = H[k] - Z[k] + L[k] - (H[n] - Z[n] + L[n]);
          if (dh < 0) {
            hi = n;
            lo = k;
            dh = -dh;
          }
          if (L[hi] <= 0) continue;
          const pa = mi ? mats[mi[hi]] : p0,
            ex = dh - pa.tan * c * DL[q];
          if (ex <= eps) continue;
          if (occ[hi] === ep || occ[lo] === ep) {
            res |= 32;
            continue;
          }
          const pb = mi ? mats[mi[lo]] : p0,
            ratio = pa.rl / pb.rl;
          let t = ex / (1 + ratio);
          if (t > L[hi]) t = L[hi];
          L[hi] -= t;
          L[lo] += t * ratio;
          if (L[hi] < 1e-7) {
            L[lo] += L[hi] * ratio;
            L[hi] = 0;
          }
          res |= 16;
          if (i === i0) res |= 1;
          if (i === i1) res |= 2;
          if (j === j0) res |= 4;
          if (j === j1) res |= 8;
          if (u < i0) res |= 1;
          if (u > i1) res |= 2;
        }
      }
    }
    return res;
  }
  settle(maxTicks = 200) {
    this.buildOcc();
    for (let i = 0; i < maxTicks && (this.tiles.size || this.wallJobs.length); i++) {
      this.walls(1);
      this.relax(20);
    }
    this.buildOcc();
    this.publish();
  }
  walls(h) {
    if (!this.wallJobs.length || !this.N) return;
    const lim = h < 0.5 ? this.o.wallJobs : Infinity,
      jobs = this.wallJobs.slice(0, lim);
    this.wallJobs = this.wallJobs.slice(jobs.length);
    for (const q of jobs) this.wallJob(q, h);
  }
  hcAt(k, i, j) {
    const v = this.hcA[k];
    if (v === v) return v;
    const p = this.P(k);
    if (!p.soft) return (this.hcA[k] = Infinity);
    let hc = p.hc;
    if (this.gainA) hc *= this.gainA[k];
    if (this.o.wallVariation) hc *= 1 + this.o.wallVariation * this.noise(i, j);
    return (this.hcA[k] = hc);
  }
  wallJob(q, h) {
    const g = this.g,
      nx = g.nx,
      c = g.cell,
      Z = g.zp,
      L = g.loose,
      occ = this.occ,
      ep = this.epoch;
    let tan = this.p0.tan,
      hmin = this.p0.hc;
    this.prep(q[0], q[1], q[2], q[3]);
    if (this.mi || this.gainA) {
      hmin = Infinity;
      tan = 1e9;
      for (let j = q[1]; j <= q[3]; j += 3)
        for (let i = q[0]; i <= q[2]; i += 3) {
          const k = j * nx + i,
            p = this.P(k);
          if (p.soft) {
            tan = Math.min(tan, p.tan);
            hmin = Math.min(hmin, p.hc * (this.gainA ? this.gainA[k] : 1));
          }
        }
      if (this.mi)
        for (const M of [g.base, ...g.regions.map((r) => r.mat)]) {
          const p = this.props(M);
          if (p.soft) {
            tan = Math.min(tan, p.tan);
            if (!this.gainA) hmin = Math.min(hmin, p.hc);
            else if (hmin === Infinity) hmin = Math.min(hmin, 0.5 * p.hc);
          }
        }
    }
    hmin *= 1 - this.o.wallVariation;
    let zmax = 0,
      covered = false;
    for (let j = q[1]; j <= q[3]; j++)
      for (let i = q[0]; i <= q[2]; i++) {
        const k = j * nx + i,
          z = Z[k];
        if (z > hmin) {
          if (occ[k] === ep) covered = true;
          else if (z > zmax) zmax = z;
        }
      }
    if (covered) this.holdWalls(q);
    if (!(zmax > hmin)) return;
    const reach = Math.max(1, Math.ceil(Math.min(this.o.wallReach, (zmax - hmin) / tan) / c)),
      halo = reach + 1;
    const A0 = Math.max(0, q[0] - halo),
      B0 = Math.max(0, q[1] - halo),
      A1 = Math.min(nx - 1, q[2] + halo),
      B1 = Math.min(g.nz - 1, q[3] + halo);
    this.prep(A0, B0, A1, B1);
    const W = A1 - A0 + 1,
      Hh = B1 - B0 + 1;
    if (this.buf.length < W * Hh) this.buf = new Float64Array(W * Hh * 2);
    const E = this.buf,
      s1 = tan * c,
      s2 = s1 * Math.SQRT2;
    let blocked = false;
    for (let j = 0; j < Hh; j++) {
      const row = (j + B0) * nx + A0;
      for (let i = 0; i < W; i++) {
        const k = row + i;
        let d = Z[k];
        if (occ[k] === ep) {
          if (d > hmin) blocked = true;
          d = -1;
        }
        E[j * W + i] = d > 0 ? d : -1;
      }
    }
    for (let j = 0; j < Hh; j++)
      for (let i = 0; i < W; i++) {
        const a = j * W + i;
        let e = E[a];
        if (i > 0 && E[a - 1] - s1 > e) e = E[a - 1] - s1;
        if (j > 0) {
          if (E[a - W] - s1 > e) e = E[a - W] - s1;
          if (i > 0 && E[a - W - 1] - s2 > e) e = E[a - W - 1] - s2;
          if (i < W - 1 && E[a - W + 1] - s2 > e) e = E[a - W + 1] - s2;
        }
        E[a] = e;
      }
    for (let j = Hh - 1; j >= 0; j--)
      for (let i = W - 1; i >= 0; i--) {
        const a = j * W + i;
        let e = E[a];
        if (i < W - 1 && E[a + 1] - s1 > e) e = E[a + 1] - s1;
        if (j < Hh - 1) {
          if (E[a + W] - s1 > e) e = E[a + W] - s1;
          if (i < W - 1 && E[a + W + 1] - s2 > e) e = E[a + W + 1] - s2;
          if (i > 0 && E[a + W - 1] - s2 > e) e = E[a + W - 1] - s2;
        }
        E[a] = e;
      }
    const step = this.o.slumpRate * h;
    let more = false,
      crumb = 0,
      cx = 0,
      cy = 0,
      cz = 0,
      cp = null,
      dxs = 0,
      dzs = 0,
      drop = 0;
    const flush = () => {
      if (crumb > 0.6 * this.crumbMin(cp) && this.crumbBudget >= 1) {
        this.crumbBudget--;
        this.crumble(cp, crumb, cx, cy, cz, dxs, dzs, drop);
      } else {
        this.put(cx, cz, 0.015, crumb);
        this.stats.slumped += crumb;
      }
      crumb = 0;
    };
    let mi0 = nx,
      mj0 = g.nz,
      mi1 = -1,
      mj1 = -1;
    const I0 = Math.max(A0, q[0] - reach),
      J0 = Math.max(B0, q[1] - reach),
      I1 = Math.min(A1, q[2] + reach),
      J1 = Math.min(B1, q[3] + reach);
    for (let j = J0; j <= J1; j++)
      for (let i = I0; i <= I1; i++) {
        const e = E[(j - B0) * W + i - A0],
          k = j * nx + i;
        if (e <= 0 || e + s1 - Z[k] <= hmin || e <= Z[k] || occ[k] === ep) continue;
        const hc = this.hcAt(k, i, j);
        const target = e - Math.max(0, hc - s1);
        const ex = target - Z[k];
        if (ex <= 5e-4) continue;
        const p = this.P(k);
        let u = i,
          v = j,
          n = k;
        for (let s = 0; s < 40; s++) {
          let best = 0,
            bu = u,
            bv = v;
          const top = this.h0[n] - Z[n] + L[n];
          for (let d = 0; d < 8; d++) {
            const a = u + DI[d],
              b = v + DJ[d];
            if (a < 0 || b < 0 || a >= nx || b >= g.nz) continue;
            const m = b * nx + a;
            if (a < A0 || a > A1 || b < B0 || b > B1) this.cell(a, b);
            const sl = (top - (this.h0[m] - Z[m] + L[m])) / (DL[d] * c);
            if (sl > best) {
              best = sl;
              bu = a;
              bv = b;
            }
          }
          if (best <= (s ? p.tan * 1.02 : 0)) break;
          u = bu;
          v = bv;
          n = v * nx + u;
        }
        if (n === k) continue;
        if (occ[n] === ep) {
          blocked = true;
          continue;
        }
        const topY = this.h0[k] - Z[k];
        const m = this.dig(k, Z[k] + Math.min(ex, Math.max(step, 0.002)));
        if (m <= 0) continue;
        if (ex > step) more = true;
        const mc =
          p.crumble > 0 && h < 0.5 && this.crumbBudget >= 1 ? Math.min(m * p.crumble, 20 * this.crumbMin(p)) : 0;
        if (mc > 0) {
          const x = g.x0 + (u + 0.5) * c,
            z = g.z0 + (v + 0.5) * c,
            dr = topY - (this.h0[n] - Z[n] + L[n]);
          if (
            crumb > 0 &&
            (cp !== p ||
              (crumb >= 4 * this.crumbMin(p) && Math.abs(x - cx) + Math.abs(z - cz) > 0.03) ||
              Math.abs(x - cx) + Math.abs(z - cz) > 0.12)
          )
            flush();
          if (crumb === 0 || dr > drop) {
            cp = p;
            cx = x;
            cy = topY;
            cz = z;
            dxs = u - i;
            dzs = v - j;
            drop = dr;
          }
          crumb += mc;
        }
        this.addLoose(n, m - mc);
        this.stats.slumped += m - mc;
        mi0 = Math.min(mi0, i, u);
        mi1 = Math.max(mi1, i, u);
        mj0 = Math.min(mj0, j, v);
        mj1 = Math.max(mj1, j, v);
      }
    if (crumb > 0) flush();
    if (mi1 >= 0) this.touch(mi0, mj0, mi1, mj1);
    if (more) this.addWallJob(q[0], q[1], q[2], q[3]);
    if (blocked && !covered) this.holdWalls(q);
  }
  holdWalls(q) {
    const g = this.g;
    for (let tj = Math.max(0, q[1] - 2) >> TS; tj <= Math.min(g.nz - 1, q[3] + 2) >> TS; tj++)
      for (let ti = Math.max(0, q[0] - 2) >> TS; ti <= Math.min(g.nx - 1, q[2] + 2) >> TS; ti++) {
        const t = tj * this.tnx + ti;
        this.held.set(t, (this.held.get(t) || 0) | 2);
      }
  }
  crumbMin(p) {
    const r = Math.max(this.o.minRadius, p.cr * 0.8);
    return (4 / 3) * Math.PI * r * r * r * p.crho;
  }
  crumble(p, m, x, y, z, dx, dz, drop) {
    this.book(m);
    const l = Math.hypot(dx, dz) || 1,
      n = 1;
    for (let i = 0; i < n; i++) {
      const r = sphereR(m / n, p.crho),
        sp = 0.2 * Math.sqrt(Math.max(0, 2 * this.world.gravity * Math.max(0, drop))) * this.rand();
      const px = x + this.sym() * 0.01,
        pz = z + this.sym() * 0.01;
      this.spawn(px, Math.max(y, this.surf(px, pz) + r), pz, (dx / l) * sp, 0, (dz / l) * sp, m / n, r, p.crho, -1);
    }
  }
  addBerm(x, z, r, m) {
    for (const b of this.berms)
      if (Math.abs(b.x - x) < b.r && Math.abs(b.z - z) < b.r) {
        b.m += m;
        b.r = Math.max(b.r, r);
        return;
      }
    this.berms.push({ x, z, r, m });
  }
  flushBerms() {
    for (const b of this.berms) {
      let best = null,
        bd = Infinity;
      for (const c of this.world.colliders) {
        if (!c.enabled || c.static) continue;
        capsuleDist(c, b.x, this.g.height(b.x, b.z), b.z, this._d);
        if (this._d[0] < bd && this._d[0] < b.r + 0.05) {
          bd = this._d[0];
          best = c;
        }
      }
      let m = b.m;
      if (best && this.o.contacts) {
        best.velAt(0.5, this._v);
        const v = this._v,
          sh = Math.hypot(v[0], v[2]),
          sp = Math.hypot(sh, Math.max(0, v[1]));
        if (sp > this.o.minKick) {
          const vc2 = 2 * this.world.gravity * 0.03,
            f = (sp * sp) / (sp * sp + vc2),
            a = this.acc(best);
          a.loose += f * m;
          this.book(f * m);
          this.ledger.airborne += f * m;
          m -= f * m;
          this.aim(a, b.x, b.z, b.r, v, 0.03);
        }
      }
      this.ring(b.x, b.z, b.r, m, best);
      this.stats.berm += m;
    }
    this.berms.length = 0;
  }
  ring(x, z, r, m, c) {
    if (m <= 0) return;
    let dx = 0,
      dz = 0,
      cm = -2;
    if (c) {
      c.velAt(0.5, this._v);
      const s = Math.hypot(this._v[0], this._v[2]);
      if (s > 0.05) {
        dx = this._v[0] / s;
        dz = this._v[2] / s;
        cm = -0.3;
      }
    }
    const cs = this.gather(x, z, r, r + Math.max(3 * this.g.cell, 0.6 * r), dx, dz, cm);
    if (!cs.length) {
      this.put(x, z, r, m);
      return;
    }
    for (const k of cs) this.addLoose(k, m / cs.length);
    this.touch(...this.box);
  }
  acc(c) {
    return (
      this.pend[c.id] ||
      (this.pend[c.id] = {
        want: 0,
        loose: 0,
        x: 0,
        z: 0,
        r: 0,
        d: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        idle: 0,
        was: false,
        pvx: 0,
        pvy: 0,
        pvz: 0,
        crust: false,
      })
    );
  }
  aim(a, x, z, r, v, d) {
    a.x = x;
    a.z = z;
    a.r = r;
    a.d = d;
    a.vx = v[0];
    a.vy = v[1];
    a.vz = v[2];
    a.idle = 0;
  }
  observe(h) {
    const g = this.g,
      grav = this.world.gravity,
      v = [0, 0, 0];
    for (const c of this.world.colliders) {
      if (c.static) continue;
      if (!c.enabled) {
        if (this.pend[c.id]) this.pend[c.id].was = false;
        continue;
      }
      if (c.debris === false) continue;
      const a = c.a,
        b = c.b,
        sup = this.supportOf(c);
      const ua = a[1] - c.ra <= b[1] - c.rb ? 0 : 1,
        lo = ua ? b : a,
        hi = ua ? a : b,
        r = ua ? c.rb : c.ra,
        rh = ua ? c.ra : c.rb;
      c.velAt(ua ? 0.75 : 0.25, v);
      if (this.o.autoEvents) this.detect(c, sup, lo, r, v);
      if (!this.o.contacts) continue;
      const sh = Math.hypot(v[0], v[2]),
        su = Math.max(0, v[1]),
        sp = Math.hypot(sh, su);
      if (sp < this.o.minKick) continue;
      const lenH = Math.hypot(b[0] - a[0], b[2] - a[2]),
        dx = sh > 1e-6 ? v[0] / sh : 1,
        dz = sh > 1e-6 ? v[2] / sh : 0;
      const ext =
        r + 1.5 * g.cell + (lenH > 0 ? 0.5 * lenH * Math.abs(((b[0] - a[0]) * dx + (b[2] - a[2]) * dz) / lenH) : 0);
      const mx = 0.5 * (a[0] + b[0]),
        mz = 0.5 * (a[2] + b[2]);
      const fx = mx + dx * ext,
        fz = mz + dz * ext;
      if (this.N && g.idx(fx, fz) < 0) continue;
      const yb = lo[1] - r,
        hh = g.height(fx, fz);
      if (yb > hh + 0.15) continue;
      const p = this.propsAt(fx, fz);
      if (!p.soft || p.disp <= 0 || !this.world.on('ground.yield')) continue;
      const S = g.sample(fx, fz, this._s);
      if (p.M.crust > 0 && !S.crustBroken && !(sup && sup.crustBroken) && yb > hh - 0.005) continue;
      const top = Math.max(
        S.top,
        sh > 0.05
          ? -Infinity
          : Math.max(
              g.surface(mx + r + g.cell, mz),
              g.surface(mx - r - g.cell, mz),
              g.surface(mx, mz + r + g.cell),
              g.surface(mx, mz - r - g.cell),
            ),
      );
      const depth = top - yb;
      if (depth <= 0.003) continue;
      const imm = Math.min(depth, hi[1] + rh - yb);
      const perp = lenH > 1e-6 ? Math.abs((b[0] - a[0]) * dz - (b[2] - a[2]) * dx) : 0;
      const rise = hi[1] - lo[1],
        share = rise > 1e-3 ? clamp(depth / rise, 0, 1) : 1;
      const rm = 0.5 * (r + rh),
        chord = imm < r ? 2 * Math.sqrt(imm * (2 * r - imm)) : 2 * rm;
      const rho = p.rho;
      const volH = (chord + perp * share) * imm * sh * h;
      const volU = Math.PI * r * r * Math.min(su * h, depth) * p.lift;
      const vc2 = 2 * grav * Math.max(0.01, depth),
        f = (sp * sp) / (sp * sp + vc2);
      let m = f * p.disp * rho * (volH + volU);
      if (c.mass !== Infinity) m = Math.min(m, 0.25 * c.mass * Math.min(1, h * 10));
      if (m <= 0) continue;
      const A = this.acc(c);
      A.want += m;
      this.aim(A, mx, mz, Math.max(r, 0.5 * ext), v, depth);
    }
  }
  emitAll(h) {
    for (let id = 0; id < this.pend.length; id++) {
      const a = this.pend[id];
      if (!a || (a.want <= 0 && a.loose <= 0)) continue;
      const p = this.propsAt(a.x, a.z),
        tot = a.want + a.loose;
      a.idle += h;
      const quantum = Math.max(2e-4, this.crumbMin(p) * 1.5);
      if (tot < quantum && a.idle < 0.15) continue;
      const sh = Math.hypot(a.vx, a.vz),
        sp = Math.hypot(sh, Math.max(0, a.vy)),
        dx = sh > 1e-6 ? a.vx / sh : 1,
        dz = sh > 1e-6 ? a.vz / sh : 0;
      let m = 0;
      if (a.want > 1e-5)
        m =
          sh > 0.3 * sp
            ? this.take(a.x, a.z, a.r * 0.8, a.r + 0.04, a.want, 0.01, dx, dz, 0.2)
            : this.take(a.x, a.z, a.r * 0.8, a.r + 0.04, a.want, 0.01);
      if (a.loose > 0) {
        this.ledger.airborne -= a.loose;
        m += a.loose;
      }
      a.want = a.loose = 0;
      a.idle = 0;
      if (m <= 0) continue;
      const speed = p.kick * sp;
      const el = sh > 1e-6 ? Math.max(p.kang, Math.atan2(Math.max(0, a.vy), sh)) : 1.3;
      const vh = speed * Math.cos(el),
        vv = speed * Math.sin(el);
      const lx = a.x + dx * a.r,
        lz = a.z + dz * a.r,
        ly = this.surf(lx + dx * 0.02, lz + dz * 0.02);
      const c = this.world.colliders[id];
      this.throwMass(p, m, lx, ly, lz, dx * vh, vv, dz * vh, 0.25 * speed, a.r * 0.6, id);
      if (this.o.feedback && c && c.mass !== Infinity) {
        const k = Math.min(m, 0.1 * c.mass) / h;
        c.push(-k * dx * vh, -k * vv, -k * dz * vh, 0.5);
      }
    }
  }
  throwMass(p, m, x, y, z, vx, vy, vz, spread, jit, from) {
    const cm = m * (1 - p.pw);
    let n = Math.min(this.o.maxPerBurst, Math.floor(cm / this.crumbMin(p)));
    if (n === 0 && cm > 0.5 * this.crumbMin(p)) n = 1;
    const pm = n ? m - cm : m;
    this.powder(x, y + 0.02, z, vx, vy, vz, pm, Math.max(0.02, jit), spread);
    if (!n) return;
    const W = [];
    let S = 0;
    for (let i = 0; i < n; i++) {
      const w = 0.4 + 2.4 * this.rand() ** 2.5;
      W.push(w);
      S += w;
    }
    for (let i = 0; i < n; i++) {
      const mi = (cm * W[i]) / S,
        r = sphereR(mi, p.crho),
        px = x + this.sym() * jit,
        pz = z + this.sym() * jit;
      this.spawn(
        px,
        Math.max(y, this.surf(px, pz)) + r + 0.002,
        pz,
        vx + this.gauss() * spread,
        Math.max(0.05, vy + this.gauss() * spread),
        vz + this.gauss() * spread,
        mi,
        r,
        p.crho,
        from,
      );
    }
  }
  powder(x, y, z, vx, vy, vz, m, radius, spread) {
    if (m <= 0) return;
    this.ledger.powderOut += m;
    radius = Math.max(radius, 0.1 * Math.cbrt(m));
    this.world.emit({
      type: 'eject',
      pos: [x, y, z],
      vel: [vx, vy, vz],
      mass: m,
      radius,
      count: Math.max(1, Math.round(m / 1e-4)),
      spread,
      kind: 'powder',
      source: this.name,
    });
    if (this.o.airImpulse && this.world.on('air.coupling'))
      this.world.air.inject(x, y, z, m * vx, m * vy, m * vz, radius);
  }
  colId(c) {
    if (c == null) return -1;
    if (typeof c === 'number') return c;
    if (typeof c === 'object') return c.id ?? -1;
    const q = this.world.colliders.find((o) => o.name === c);
    return q ? q.id : -1;
  }
  dupe(type, x, z, r, id, auto) {
    this.recent = this.recent.filter((q) => this.now - q.t < 0.4);
    for (const q of this.recent)
      if (
        q.type === type &&
        (q.auto || auto) &&
        ((id >= 0 && q.id === id) || Math.hypot(q.x - x, q.z - z) < Math.max(r, q.r) * 1.5)
      )
        return true;
    this.recent.push({ type, x, z, r, id, auto, t: this.now });
    return false;
  }
  detect(c, sup, lo, r, v) {
    const a = this.acc(c),
      g = this.g,
      yb = lo[1] - r,
      S = g.sample(lo[0], lo[2], this._s),
      now = !!c.contact || yb < S.h0 - 0.005;
    const mass = c.mass !== Infinity ? c.mass : 0;
    if (now && !a.was && mass > 0) {
      const vel = [a.pvx, Math.min(a.pvy, v[1]), a.pvz],
        E = 0.5 * mass * (vel[0] ** 2 + vel[1] ** 2 + vel[2] ** 2);
      if (E > this.o.autoImpactEnergy && a.pvy < -0.8)
        this.bursts.push({
          defer: 0.04,
          ev: { type: 'impact', collider: c.name, pos: [lo[0], S.h0, lo[2]], vel, energy: E, mass, radius: r },
        });
    }
    const broke = S.mat.crust > 0 && ((sup && sup.crustBroken) || yb < S.h0 - 0.01);
    if (broke && !a.crust)
      this.bursts.push({
        defer: 0.04,
        ev: {
          type: 'break',
          collider: c.name,
          pos: [lo[0], S.h0, lo[2]],
          radius: sup ? sup.radius : r,
          pressure: (c.contact && c.contact.pressure) || S.mat.crust,
        },
      });
    a.crust = !!broke;
    a.was = now;
    a.pvx = v[0];
    a.pvy = v[1];
    a.pvz = v[2];
  }
  onImpact(e, auto) {
    if (!this.world.on('loose.debris') || !this.world.on('ground.yield') || !e.pos || !(e.energy > 0)) return;
    this.now = this.world.t;
    const [x, , z] = e.pos,
      id = this.colId(e.collider),
      R = Math.max(0.01, e.radius || 0.05);
    if (this.N && this.g.idx(x, z) < 0) return;
    if (this.dupe('impact', x, z, R, id, auto)) return;
    const p = this.propsAt(x, z);
    if (p.eject <= 0) return;
    const Ej = p.eject * e.energy,
      v = p.v1 * Math.pow(e.energy, p.ex);
    let m = (2 * Ej) / (v * v);
    const r0 = R * 0.9,
      r1 = R * 1.6 + 0.03,
      area = Math.PI * (r1 * r1 - r0 * r0);
    this.buildOcc();
    const dmax = p.cap * p.L;
    m = this.take(x, z, r0, r1, Math.min(m, p.cap * area * p.rho * p.L), dmax);
    if (m <= 0) return;
    const vel = e.vel || [0, -1, 0],
      sh = Math.hypot(vel[0], vel[2]),
      sv = Math.hypot(sh, vel[1]) || 1;
    const obl = clamp(Math.asin(clamp(sh / sv, 0, 1)) / (60 * DEG), 0, 1.25);
    const N = clamp(Math.round(this.o.impactCount * Math.pow(e.energy, p.exN)), 1, 2 * this.o.maxPerBurst);
    const sink = Math.max(0.02, sinkFor(p.M, p.M.strength + e.energy / (Math.PI * R * R * 0.25 * p.L))),
      dur = clamp((2 * sink) / Math.max(0.5, sv), 0.03, 0.15);
    this.bursts.push({
      x,
      z,
      R,
      m,
      left: m,
      v,
      obl,
      dx: sh > 1e-6 ? vel[0] / sh : 0,
      dz: sh > 1e-6 ? vel[2] / sh : 0,
      age: 0,
      dur,
      N,
      done: 0,
      mat: p.M.name,
      id,
    });
    this.ledger.airborne += m;
    this.publish();
  }
  runBursts(h) {
    if (!this.bursts.length) return;
    const cur = this.bursts;
    this.bursts = [];
    const keep = [];
    for (const b of cur) {
      if (b.ev) {
        b.defer -= h;
        if (b.defer > 0) keep.push(b);
        else if (b.ev.type === 'impact') this.onImpact(b.ev, true);
        else this.onBreak(b.ev, true);
        continue;
      }
      b.age += h;
      let f = Math.min(1, b.age / b.dur);
      const p = this.props(this.world.materials.get(b.mat));
      const chunks = clamp(Math.floor((b.m * (1 - p.pw)) / (3 * this.crumbMin(p))), 1, 4);
      const goal = Math.ceil(f * chunks - 1e-9) / chunks,
        part = goal >= 1 ? b.left : Math.max(0, b.left - b.m * (1 - goal));
      if (part <= b.m * 1e-9) {
        keep.push(b);
        continue;
      }
      f = goal;
      b.left -= part;
      this.ledger.airborne -= part;
      const cmAll = part * (1 - p.pw);
      const nCl = Math.min(Math.max(1, Math.round(b.N * f) - b.done), Math.floor(cmAll / (0.5 * this.crumbMin(p)))),
        cm = nCl > 0 ? cmAll : 0;
      b.done += nCl;
      const pm = part - cm,
        ns = pm > 0 ? (pm > 0.01 ? 4 : 2) : 0,
        tot = ns + nCl;
      const ms = [],
        ws = [],
        sp = [];
      let E2 = 0,
        W = 0;
      for (let s = 0; s < tot; s++) {
        ws.push(s < ns ? 1 : 0.4 + 2 * this.rand() ** 2);
        sp.push(0.65 + 0.7 * this.rand());
        if (s >= ns) W += ws[s];
      }
      for (let s = 0; s < tot; s++) {
        ms.push(s < ns ? pm / ns : (cm * ws[s]) / W);
        E2 += ms[s] * sp[s] * sp[s];
      }
      const sc = E2 > 0 ? b.v * Math.sqrt(part / E2) : 0;
      for (let s = 0; s < tot; s++) {
        let th = this.rand() * TAU;
        if (b.obl > 0) th = Math.atan2(b.dz, b.dx) + this.sym() * Math.PI * (1 - 0.3 * Math.min(1, b.obl));
        const ux = Math.cos(th),
          uz = Math.sin(th),
          down = Math.max(0, ux * b.dx + uz * b.dz),
          v = sp[s] * sc;
        const el = p.ang - p.obl * Math.min(1, b.obl) * down + p.angSd * this.gauss();
        const vx = ux * Math.cos(el) * v,
          vy = Math.sin(el) * v,
          vz = uz * Math.cos(el) * v;
        const px = b.x + ux * b.R * 1.1,
          pz = b.z + uz * b.R * 1.1,
          py = Math.max(this.surf(px, pz), this.surf(px + ux * 0.02, pz + uz * 0.02));
        this.stats.ejectEnergy += 0.5 * ms[s] * v * v;
        if (s < ns) this.powder(px, py + 0.02, pz, vx, vy, vz, ms[s], Math.max(0.03, b.R * 0.6), 0.3 * b.v);
        else {
          const r = sphereR(ms[s], p.crho);
          this.spawn(px, py + r + 0.003, pz, vx, vy, vz, ms[s], r, p.crho, b.id);
        }
      }
      if (f < 1 && b.left > 0) keep.push(b);
    }
    this.bursts = keep.concat(this.bursts);
  }
  onBreak(e, auto) {
    if (!this.world.on('loose.debris') || !e.pos) return;
    this.now = this.world.t;
    const [x, , z] = e.pos,
      id = this.colId(e.collider),
      R = Math.max(0.015, e.radius || 0.04),
      g = this.g;
    if (this.dupe('break', x, z, R, id, auto)) return;
    const p = this.propsAt(x, z);
    if (!p.crustT) return;
    const r1 = R * (1 + p.ring);
    this.buildOcc();
    let m = 0;
    if (this.N) {
      if (g.idx(x, z) < 0) return;
      const c = g.cell,
        box = [
          Math.max(0, Math.floor((x - r1 - g.x0) / c)),
          Math.max(0, Math.floor((z - r1 - g.z0) / c)),
          Math.min(g.nx - 1, Math.floor((x + r1 - g.x0) / c)),
          Math.min(g.nz - 1, Math.floor((z + r1 - g.z0) / c)),
        ];
      if (box[0] > box[2] || box[1] > box[3]) return;
      this.prep(...box);
      const each = p.plate * p.crustT * p.crustRho * this.A;
      for (let j = box[1]; j <= box[3]; j++)
        for (let i = box[0]; i <= box[2]; i++) {
          const d = Math.hypot(g.x0 + (i + 0.5) * c - x, g.z0 + (j + 0.5) * c - z),
            k = j * g.nx + i;
          if (d < R || d > r1 || g.broken[k] & CRUST_TAKEN || this.P(k) !== p || this.occ[k] === this.epoch) continue;
          g.broken[k] |= CRUST_TAKEN | 3;
          m += this.digMass(k, each, 4 * p.crustT);
        }
      if (m > 0) {
        this.touch(...box);
        this.addWallJob(...box);
        this.book(m);
      }
    } else {
      m = p.plate * p.crustT * p.crustRho * Math.PI * (r1 * r1 - R * R);
      this.stats.offGridTaken += m;
      this.book(m);
    }
    if (m <= 0) return;
    const sig = Math.min(e.pressure || p.M.crust, p.M.crust),
      U = (0.5 * sig * sig * Math.PI * R * R) / p.M.stiffness;
    const v = Math.min(2, Math.sqrt((2 * U) / m));
    const plateM = 2 * p.crustT ** 3 * p.crustRho,
      n = clamp(Math.round(m / plateM), 1, 16),
      hy = g.height(x, z);
    this.powder(x, hy, z, 0, v, 0, 0.05 * m, R, 0.3);
    for (let i = 0; i < n; i++) {
      const mi = (0.95 * m) / n,
        r = sphereR(mi, p.crustRho),
        th = ((i + this.rand()) / n) * TAU,
        ux = Math.cos(th),
        uz = Math.sin(th);
      const rr = 0.5 * (R + r1),
        px = x + ux * rr,
        pz = z + uz * rr;
      this.spawn(px, hy + r * 0.5, pz, -ux * 0.8 * v, 0.6 * v, -uz * 0.8 * v, mi, r, p.crustRho, id);
    }
    this.publish();
  }
  onEject(e) {
    if (e.kind !== 'clump' || this._self || !this.world.on('loose.debris')) return;
    const m = e.mass;
    if (
      !(m > 0 && m < Infinity) ||
      !e.pos ||
      !Number.isFinite(e.pos[0] + e.pos[1] + e.pos[2] + (e.vel ? e.vel[0] + e.vel[1] + e.vel[2] : 0))
    )
      return;
    this.now = this.world.t;
    const cnt = Math.max(1, Math.round(e.count || 1)),
      vel = e.vel || [0, 0, 0],
      spread = e.spread || 0,
      each = m / cnt;
    let rho = e.density,
      r = e.radius;
    if (!(rho > 0)) {
      const imp = r > 0 ? each / ((4 / 3) * Math.PI * r ** 3) : 0;
      rho = imp > 40 && imp < 2500 ? imp : this.C.density;
    }
    const rr = sphereR(each, rho);
    if (!(r > 0.5 * rr && r < 2 * rr)) r = rr;
    this.ledger.external += m;
    this.compact();
    this.buildOcc();
    const n = Math.min(cnt, this.o.maxPerBurst),
      id = this.colId(e.collider ?? e.source),
      [x, y, z] = e.pos;
    for (let i = 0; i < n; i++) {
      const mi = m / n,
        q = n === cnt ? r : sphereR(mi, rho);
      if (n === 1) this.spawn(x, y, z, vel[0], vel[1], vel[2], mi, q, rho, id);
      else
        this.spawn(
          x + this.sym() * 2 * q,
          y + this.rand() * q,
          z + this.sym() * 2 * q,
          vel[0] + this.gauss() * spread,
          vel[1] + this.gauss() * spread,
          vel[2] + this.gauss() * spread,
          mi,
          q,
          rho,
          id,
        );
    }
    this.compact();
    this.publish();
  }
  spawn(x, y, z, vx, vy, vz, m, r, rho, from = -1) {
    if (m <= 0) return -1;
    let i = this.n;
    if (i >= this.o.maxClumps) {
      i = this.evict();
      if (i < 0) {
        this.deposit(x, z, 1.5 * r, m);
        this.stats.overflow += m;
        return -1;
      }
    } else this.n++;
    const sh = Math.hypot(vx, vz),
      th = this.rand() * TAU;
    this.x[i] = x;
    this.y[i] = y;
    this.z[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.m[i] = m;
    this.r[i] = r;
    this.rho[i] = rho;
    this.seed[i] = this.rand();
    this.spin[i] = this.rand() * TAU;
    if (sh > 0.05) {
      this.ax[i] = vz / sh;
      this.az[i] = -vx / sh;
    } else {
      this.ax[i] = Math.cos(th);
      this.az[i] = Math.sin(th);
    }
    this.w[i] = this.o.roll ? this.sym() * 0.25 * (sh / r) : 0;
    this.age[i] = 0;
    this.ground[i] = 0;
    this.roll[i] = 0;
    this.ox[i] = x;
    this.oy[i] = y;
    this.oz[i] = z;
    this.st[i] = FLY;
    this.from[i] = from;
    this.ledger.airborne += m;
    this.stats.spawned++;
    this.tr[i] = this.o.record ? this.track(i) : -1;
    if (this.o.emitClumpEvents) {
      this._self = true;
      this.world.emit({
        type: 'eject',
        pos: [x, y, z],
        vel: [vx, vy, vz],
        mass: m,
        radius: r,
        count: 1,
        kind: 'clump',
        source: this.name,
        density: rho,
      });
      this._self = false;
    }
    return i;
  }
  evict() {
    let best = -1,
      merit = Infinity;
    for (let i = 0; i < this.n; i++) {
      if (this.st[i] === 0) return i;
      if (this.st[i] === REST) {
        const s = this.r[i] / (1 + this.age[i]);
        if (s < merit) {
          merit = s;
          best = i;
        }
      }
    }
    if (best >= 0) this.remove(best, true);
    return best;
  }
  remove(i, toGround) {
    const m = this.m[i];
    if (this.st[i] === REST) {
      this.ledger.resting -= m;
      this.nRest--;
    } else this.ledger.airborne -= m;
    this.endTrack(i);
    this.st[i] = 0;
    this.dead++;
    if (toGround) this.deposit(this.x[i], this.z[i], 1.6 * this.r[i], m);
  }
  compact() {
    if (!this.dead) return;
    let o = 0;
    const F = this.F;
    for (let i = 0; i < this.n; i++) {
      if (!this.st[i]) continue;
      if (o !== i) {
        for (let q = 0; q < F.length; q++) F[q][o] = F[q][i];
        this.st[o] = this.st[i];
        this.tr[o] = this.tr[i];
        this.from[o] = this.from[i];
      }
      o++;
    }
    this.n = o;
    this.dead = 0;
  }
  surf(x, z) {
    const g = this.g;
    if (!this.N) return g.height(x, z);
    const fx = (x - g.x0) / g.cell - 0.5,
      fz = (z - g.z0) / g.cell - 0.5,
      i = Math.floor(fx),
      j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= g.nx - 1 || j >= g.nz - 1) return g.surface(x, z);
    const t = (j >> TS) * this.tnx + (i >> TS);
    if (!this.tileH[t] || (i & 15) === 15 || (j & 15) === 15) this.prep(i, j, i + 1, j + 1);
    const k = j * g.nx + i,
      q = k + g.nx,
      H = this.h0,
      Z = g.zp,
      L = g.loose,
      u = fx - i,
      v = fz - j;
    const a = H[k] - Z[k] + L[k],
      b = H[k + 1] - Z[k + 1] + L[k + 1],
      c = H[q] - Z[q] + L[q],
      d = H[q + 1] - Z[q + 1] + L[q + 1];
    const lo = a + (b - a) * u;
    return lo + (c + (d - c) * u - lo) * v;
  }
  normal(x, z, e) {
    const o = this._n,
      sx = (this.surf(x + e, z) - this.surf(x - e, z)) / (2 * e),
      sz = (this.surf(x, z + e) - this.surf(x, z - e)) / (2 * e),
      l = Math.sqrt(sx * sx + 1 + sz * sz);
    o[0] = -sx / l;
    o[1] = 1 / l;
    o[2] = -sz / l;
    return o;
  }
  pAt(x, z) {
    if (this.single) return this.p0;
    const g = this.g,
      k = g.idx(x, z);
    if (k < 0) return this.propsAt(x, z);
    const i = k % g.nx;
    return this.P(this.cell(i, (k - i) / g.nx));
  }
  stepClumps(h) {
    const grav = this.world.gravity,
      cd = this.C.cd * this.o.drag,
      air = [0, 0, 0],
      W = this.world.air;
    for (let i = 0; i < this.n; i++) {
      const st = this.st[i];
      if (!st) continue;
      this.age[i] += h;
      if (st !== REST) {
        this.ground[i] += h;
        if (this.ground[i] > 0.5) {
          const moved = Math.hypot(this.x[i] - this.ox[i], this.y[i] - this.oy[i], this.z[i] - this.oz[i]);
          if (moved < 0.01 && grav > 0) {
            this.goRest(i);
            continue;
          }
          this.reanchor(i);
        }
        if (this.N && this.outside(i)) {
          this.remove(i, true);
          continue;
        }
      }
      if (st === FLY) {
        if (this.age[i] > 30 || (grav <= 0 && this.age[i] > 10)) {
          this.remove(i, true);
          continue;
        }
        const r = this.r[i],
          k = (0.5 * this.airRho * cd * Math.PI * r * r) / this.m[i];
        W.velocity(this.x[i], this.y[i], this.z[i], this.now, air);
        const vx0 = this.vx[i],
          vy0 = this.vy[i],
          vz0 = this.vz[i];
        let ux = vx0 - air[0],
          uy = vy0 - 0.5 * grav * h - air[1],
          uz = vz0 - air[2];
        const s = 1 / (1 + k * Math.sqrt(ux * ux + uy * uy + uz * uz) * h);
        ux *= s;
        uy *= s;
        uz *= s;
        const vx = air[0] + ux,
          vy = air[1] + uy - 0.5 * grav * h,
          vz = air[2] + uz;
        const dx = 0.5 * (vx0 + vx) * h,
          dy = 0.5 * (vy0 + vy) * h,
          dz = 0.5 * (vz0 + vz) * h,
          len = Math.sqrt(dx * dx + dz * dz);
        let ns = 1;
        if (len > this.g.cell && this.y[i] + Math.min(0, dy) - r < this.surf(this.x[i] + dx, this.z[i] + dz) + 0.6)
          ns = Math.min(8, Math.ceil(len / Math.max(this.g.cell, 0.5 * r)));
        this.vx[i] = vx;
        this.vy[i] = vy;
        this.vz[i] = vz;
        this.spin[i] += this.w[i] * h;
        for (let q = 0; q < ns; q++) if (!this.fly(i, dx / ns, dy / ns, dz / ns)) break;
      } else if (st === ROLL) this.slide(i, h, grav);
    }
    if (this.o.collide) this.collideClumps();
    this.compact();
  }
  checkRest() {
    this.woke = false;
    for (let i = 0; i < this.n; i++)
      if (this.st[i] === REST) {
        const s = this.surf(this.x[i], this.z[i]);
        if (s - this.oy[i] < -0.25 * this.r[i]) this.unsettle(i);
        else if (s > this.y[i]) this.remove(i, true);
      }
  }
  reanchor(i) {
    this.ground[i] = 0;
    this.ox[i] = this.x[i];
    this.oy[i] = this.y[i];
    this.oz[i] = this.z[i];
  }
  outside(i) {
    const g = this.g,
      x = this.x[i] - g.x0,
      z = this.z[i] - g.z0,
      m = this.o.margin;
    return this.st[i] === ROLL && (x < -m || z < -m || x > g.nx * g.cell + m || z > g.nz * g.cell + m);
  }
  unsettle(i) {
    this.reanchor(i);
    this.st[i] = FLY;
    this.nRest--;
    this.ledger.resting -= this.m[i];
    this.ledger.airborne += this.m[i];
  }
  goRest(i) {
    const r = this.r[i],
      s = this.surf(this.x[i], this.z[i]);
    if (r < this.o.mergeRadius || s > this.y[i]) {
      this.remove(i, true);
      return;
    }
    if (this.y[i] < s + r) this.y[i] = s + r;
    this.vx[i] = this.vy[i] = this.vz[i] = this.w[i] = 0;
    this.st[i] = REST;
    this.nRest++;
    this.oy[i] = s;
    this.ledger.resting += this.m[i];
    this.ledger.airborne -= this.m[i];
    this.key(i);
  }
  fly(i, dx, dy, dz) {
    const r = this.r[i],
      x0 = this.x[i],
      y0 = this.y[i],
      z0 = this.z[i],
      x1 = x0 + dx,
      y1 = y0 + dy,
      z1 = z0 + dz;
    const s1 = this.surf(x1, z1);
    if (y1 - 1.6 * r > s1) {
      this.x[i] = x1;
      this.y[i] = y1;
      this.z[i] = z1;
      return true;
    }
    const n = this.normal(x1, z1, Math.max(this.g.cell, 0.7 * r)),
      nx = n[0],
      ny = n[1],
      nz = n[2],
      lift = r / Math.max(ny, 0.65);
    if (y1 - lift > s1) {
      this.x[i] = x1;
      this.y[i] = y1;
      this.z[i] = z1;
      return true;
    }
    const s0 = this.surf(x0, z0),
      p = this.pAt(x1, z1),
      vx = this.vx[i],
      vz = this.vz[i];
    if (s1 - s0 > 2 * Math.sqrt(dx * dx + dz * dz) && s1 > y0 - 0.3 * r) {
      const l = Math.hypot(nx, nz),
        ll = l > 0.1 && nx * dx + nz * dz < 0;
      let hx = ll ? nx : -dx,
        hz = ll ? nz : -dz;
      const q = Math.hypot(hx, hz);
      hx /= q;
      hz /= q;
      const vn = vx * hx + vz * hz;
      if (vn < 0) {
        if (this.tryShatter(i, -vn, p)) return false;
        this.key(i);
        const e = Math.max(p.e, 0.1);
        this.vx[i] = (vx - vn * hx) * 0.7 - e * vn * hx;
        this.vz[i] = (vz - vn * hz) * 0.7 - e * vn * hz;
      }
      this.y[i] = Math.max(y1, s0 + r);
      if (this.y[i] <= s0 + r + 1e-9 && this.vy[i] <= 0) this.land(i, 0, 1, 0, p);
      return false;
    }
    const gap0 = y0 - lift - s0,
      gap1 = y1 - lift - s1,
      f = gap0 > 0 ? gap0 / (gap0 - gap1) : 0;
    this.x[i] = x0 + dx * f;
    this.z[i] = z0 + dz * f;
    this.y[i] = this.surf(this.x[i], this.z[i]) + lift;
    this.land(i, nx, ny, nz, p);
    return false;
  }
  shatterSpeed(rho, p) {
    const C = this.C;
    return C.shatter * Math.pow(rho / C.shatterDensity, C.shatterExp) * p.shat;
  }
  tryShatter(i, vn, p) {
    if (!this.o.shatter) return false;
    const C = this.C,
      vc = this.shatterSpeed(this.rho[i], p);
    if (vn <= vc) return false;
    this.stats.shattered++;
    const m = this.m[i],
      x = this.x[i],
      y = this.y[i],
      z = this.z[i],
      r = this.r[i],
      rho = this.rho[i],
      vx = this.vx[i],
      vz = this.vz[i];
    this.remove(i, false);
    const over = Math.min(1, vn / vc - 1),
      loss = C.shatterLoss * (1 + over),
      pm = C.shatterPowder * m;
    let fm = Math.max(0, m * (1 - loss) - pm),
      n = Math.min(
        this.o.maxFragments,
        Math.round(2 + 2 * over),
        Math.floor(fm / ((4 / 3) * Math.PI * (1.3 * this.o.minRadius) ** 3 * rho)),
      );
    if (n < 2) {
      n = 0;
      fm = 0;
    }
    this.deposit(x, z, 2 * r, m - pm - fm);
    const sp = 0.25 * vn,
      th0 = this.rand() * TAU;
    this.powder(x, y, z, 0.3 * vx, sp, 0.3 * vz, pm, Math.max(0.02, 2 * r), sp);
    for (let q = 0; q < n; q++) {
      const th = th0 + ((q + 0.6 * this.rand()) * TAU) / n,
        mi = fm / n,
        rr = sphereR(mi, rho),
        ux = Math.cos(th),
        uz = Math.sin(th),
        px = x + 0.6 * ux * r,
        pz = z + 0.6 * uz * r;
      this.spawn(
        px,
        this.surf(px, pz) + rr + 0.002,
        pz,
        0.4 * vx + ux * sp,
        sp * (0.6 + 0.6 * this.rand()),
        0.4 * vz + uz * sp,
        mi,
        rr,
        rho,
        -1,
      );
    }
    return true;
  }
  land(i, nx, ny, nz, p) {
    const vx = this.vx[i],
      vy = this.vy[i],
      vz = this.vz[i],
      r = this.r[i],
      vn = vx * nx + vy * ny + vz * nz;
    if (vn >= 0.2) return;
    this.key(i);
    if (vn < 0) {
      if (this.tryShatter(i, -vn, p)) return;
      let tx = vx - vn * nx,
        ty = vy - vn * ny,
        tz = vz - vn * nz;
      const vt = Math.sqrt(tx * tx + ty * ty + tz * tz);
      const e = -vn > this.C.bounceMin && -p.e * vn > 0.25 ? p.e : 0;
      if (vt > 1e-9) {
        const lim = p.mu * (1 + e) * -vn,
          dv = this.o.roll ? clamp(((vt - this.w[i] * r) * 2) / 7, -lim, lim) : Math.min(vt, lim),
          f = (vt - dv) / vt;
        if (this.o.roll) this.w[i] += (2.5 * dv) / r;
        tx *= f;
        ty *= f;
        tz *= f;
      }
      this.vx[i] = tx - e * vn * nx;
      this.vy[i] = ty - e * vn * ny;
      this.vz[i] = tz - e * vn * nz;
      if (e > 0) {
        this.y[i] += 1e-4;
        return;
      }
    }
    this.st[i] = ROLL;
  }
  slide(i, h, grav) {
    const r = this.r[i],
      x = this.x[i],
      z = this.z[i],
      p = this.pAt(x, z);
    const n = this.normal(x, z, Math.max(this.g.cell, r)),
      nx = n[0],
      ny = n[1],
      nz = n[2],
      gn = grav * ny;
    const gx = gn * nx,
      gy = gn * ny - grav,
      gz = gn * nz,
      slope = Math.sqrt(nx * nx + nz * nz) / ny;
    let vx = this.vx[i],
      vy = this.vy[i],
      vz = this.vz[i];
    const vn = vx * nx + vy * ny + vz * nz;
    vx -= vn * nx;
    vy -= vn * ny;
    vz -= vn * nz;
    const vs = vx,
      ws = vy,
      us = vz;
    let hold;
    if (this.o.roll) {
      hold = p.mur;
      let s = this.w[i] * r,
        v = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (v > 0.02 && Math.abs(v - s) > 0.02) {
        const dx = vx / v,
          dy = vy / v,
          dz = vz / v,
          slip = v + (gx * dx + gy * dy + gz * dz) * h - s,
          dv = clamp(slip / 3.5, -p.mu * gn * h, p.mu * gn * h);
        vx += gx * h - dv * dx;
        vy += gy * h - dv * dy;
        vz += gz * h - dv * dz;
        s += 2.5 * dv;
        this.w[i] = s / r;
      } else {
        vx += (5 / 7) * gx * h;
        vy += (5 / 7) * gy * h;
        vz += (5 / 7) * gz * h;
        v = Math.sqrt(vx * vx + vy * vy + vz * vz);
        const w2 = Math.max(0, v - (5 / 7) * hold * gn * h),
          f = v > 0 ? w2 / v : 0;
        vx *= f;
        vy *= f;
        vz *= f;
        this.w[i] = w2 / r;
      }
    } else {
      hold = p.mu;
      vx += gx * h;
      vy += gy * h;
      vz += gz * h;
      const v = Math.sqrt(vx * vx + vy * vy + vz * vz),
        f = v > 0 ? Math.max(0, v - hold * gn * h) / v : 0;
      vx *= f;
      vy *= f;
      vz *= f;
    }
    const v = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (v < this.C.restSpeed && slope <= hold) {
      this.goRest(i);
      return;
    }
    const mx = 0.5 * (vs + vx) * h,
      my = 0.5 * (ws + vy) * h,
      mz = 0.5 * (us + vz) * h;
    const x1 = x + mx,
      z1 = z + mz,
      y1 = this.surf(x1, z1) + r / Math.max(ny, 0.65),
      yb = this.y[i] + my,
      dl = Math.hypot(mx, mz);
    if (y1 - yb > Math.max(0.5 * r, 0.004, 1.5 * dl)) {
      if (v < 0.3) {
        this.goRest(i);
        return;
      }
      this.key(i);
      this.vx[i] = -0.1 * vx;
      this.vy[i] = 0;
      this.vz[i] = -0.1 * vz;
      this.w[i] *= -0.1;
      return;
    }
    this.spin[i] += (this.o.roll ? this.w[i] : v / r) * h;
    this.x[i] = x1;
    this.z[i] = z1;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    if (yb - y1 > Math.max(r, 0.01, 2 * dl)) {
      this.st[i] = FLY;
      this.y[i] = yb;
      this.key(i);
      return;
    }
    this.y[i] = y1;
    this.roll[i] += h;
    if (this.roll[i] > this.o.maxRoll) this.remove(i, true);
  }
  collideClumps() {
    const d = this._d,
      cv = [0, 0, 0];
    for (const c of this.world.colliders) {
      if (!c.enabled) continue;
      const R = Math.max(c.ra, c.rb),
        a = c.a,
        b = c.b,
        cs = Math.hypot(0.5 * (c.va[0] + c.vb[0]), 0.5 * (c.va[1] + c.vb[1]), 0.5 * (c.va[2] + c.vb[2]));
      const lx = Math.min(a[0], b[0]) - R,
        hx = Math.max(a[0], b[0]) + R,
        ly = Math.min(a[1], b[1]) - R,
        hy = Math.max(a[1], b[1]) + R,
        lz = Math.min(a[2], b[2]) - R,
        hz = Math.max(a[2], b[2]) + R;
      for (let i = 0; i < this.n; i++) {
        const st = this.st[i];
        if (!st) continue;
        const r = this.r[i],
          x = this.x[i];
        if (x < lx - r || x > hx + r) continue;
        const y = this.y[i],
          z = this.z[i];
        if (y < ly - r || y > hy + r || z < lz - r || z > hz + r) continue;
        if (st === FLY && this.from[i] === c.id && this.age[i] < 0.3) continue;
        if (st === REST && cs < 0.05 && !c.contact) continue;
        capsuleDist(c, x, y, z, d);
        if (d[0] >= r) continue;
        if (st !== FLY && d[2] < -0.3) {
          this.remove(i, true);
          continue;
        }
        c.velAt(d[4], cv);
        const rel = (this.vx[i] - cv[0]) * d[1] + (this.vy[i] - cv[1]) * d[2] + (this.vz[i] - cv[2]) * d[3];
        if (st === REST) {
          if (d[0] > 0.5 * r) continue;
          if (cs < 0.1) {
            if (d[0] < 0) this.remove(i, true);
            continue;
          }
          this.unsettle(i);
          this.from[i] = -1;
        }
        this.st[i] = FLY;
        const push = r - d[0];
        this.x[i] += d[1] * push;
        this.y[i] = Math.max(this.y[i] + d[2] * push, this.surf(this.x[i], this.z[i] + d[3] * push) + r);
        this.z[i] += d[3] * push;
        if (rel < 0) {
          const j = -1.15 * rel;
          this.vx[i] += j * d[1];
          this.vy[i] += j * d[2];
          this.vz[i] += j * d[3];
        }
        this.key(i);
      }
    }
  }
  step(dt, t) {
    const w = this.world;
    this.now = t + dt;
    if (!w.on('loose.debris')) {
      this.publish();
      return;
    }
    const n = w.n + 1,
      tick = n % this.every === 0,
      rtick = n % this.rEvery === 0,
      etick = n % this.eEvery === 0;
    if (!tick && !rtick && !etick) return;
    if (
      this.berms.length ||
      this.n > this.nRest ||
      this.bursts.length ||
      ((rtick || etick) && (this.tiles.size || this.held.size || this.wallJobs.length || this.pend.length))
    )
      this.buildOcc();
    else this.clearOcc();
    if (this.berms.length) this.flushBerms();
    if (tick) {
      const h = this.every * dt;
      this.observe(h);
      this.runBursts(h);
      this.stepClumps(h);
    }
    if (etick) this.emitAll(this.eEvery * dt);
    if (rtick) {
      this.crumbBudget = Math.min(this.o.crumbRate / 4, this.crumbBudget + (this.o.crumbRate * this.rEvery) / w.hz);
      this.walls(this.rEvery * dt);
      this.relax(this.o.relaxPasses);
      if (this.woke && this.nRest) this.checkRest();
    }
    this.compact();
    if (this.o.record && n % this.rdt() === 0) for (let i = 0; i < this.n; i++) if (this.st[i] !== REST) this.key(i);
    this.publish();
  }
  rdt() {
    return this._rk || (this._rk = this.every * Math.max(1, Math.round(this.kEvery / this.every)));
  }
  clearOcc() {
    this.occBoxes.length = 0;
    this.epoch = (this.epoch + 1) >>> 0;
  }
  publish() {
    let air = 0,
      rest = 0,
      na = 0,
      cx = 0,
      cy = 0,
      cz = 0;
    for (let i = 0; i < this.n; i++) {
      const s = this.st[i];
      if (!s) continue;
      const m = this.m[i];
      if (s === REST) rest += m;
      else {
        air += m;
        na++;
      }
      cx += m * this.x[i];
      cy += m * this.y[i];
      cz += m * this.z[i];
    }
    const tot = air + rest || 1;
    for (const b of this.bursts) if (!b.ev) air += b.left;
    for (const a of this.pend) if (a) air += a.loose;
    const L = this.ledger;
    L.airborne = air;
    L.resting = rest;
    const o = this.chMass;
    o[0] = L.taken;
    o[1] = air;
    o[2] = rest;
    o[3] = L.deposited;
    o[4] = L.powderOut;
    o[5] = L.external;
    this.chCount[0] = na;
    this.chCount[1] = this.nRest;
    this.chSum[0] = cx / tot;
    this.chSum[1] = cy / tot;
    this.chSum[2] = cz / tot;
  }
  imbalance() {
    const L = this.ledger;
    return L.taken + L.external - (L.airborne + L.resting + L.deposited + L.powderOut);
  }
  get count() {
    return this.n;
  }
  clump(i) {
    return {
      pos: [this.x[i], this.y[i], this.z[i]],
      vel: [this.vx[i], this.vy[i], this.vz[i]],
      mass: this.m[i],
      radius: this.r[i],
      density: this.rho[i],
      spin: this.spin[i],
      state: ['', 'flying', 'sliding', 'resting'][this.st[i]],
    };
  }
  write(out) {
    const n = Math.min(this.n, Math.floor(out.length / DEBRIS_STRIDE));
    for (let i = 0; i < n; i++)
      put1(
        out,
        i * DEBRIS_STRIDE,
        this.x[i],
        this.y[i],
        this.z[i],
        this.r[i],
        this.ax[i],
        this.az[i],
        this.spin[i],
        this.seed[i],
        this.rho[i],
        1,
      );
    return n;
  }
  save() {
    this.compact();
    return {
      rs: this.rs,
      n: this.n,
      nRest: this.nRest,
      woke: !!this.woke,
      cb: this.crumbBudget,
      sweep: this.sweep,
      anyLoose: this.anyLoose,
      now: this.now,
      ntr: this.tracks.length,
      f: KEYS.map((k) => this[k].slice(0, this.n)),
      st: this.st.slice(0, this.n),
      tr: this.tr.slice(0, this.n),
      from: this.from.slice(0, this.n),
      o: cloneState({
        ledger: this.ledger,
        stats: this.stats,
        tiles: this.tiles,
        held: this.held,
        wallJobs: this.wallJobs,
        pend: this.pend,
        bursts: this.bursts,
        recent: this.recent,
        berms: this.berms,
      }),
    };
  }
  load(s) {
    Object.assign(this, {
      rs: s.rs,
      n: s.n,
      nRest: s.nRest,
      woke: s.woke,
      crumbBudget: s.cb,
      sweep: s.sweep,
      anyLoose: s.anyLoose,
      now: s.now,
      dead: 0,
    });
    KEYS.forEach((k, q) => this[k].set(s.f[q]));
    this.st.set(s.st);
    this.tr.set(s.tr);
    this.from.set(s.from);
    Object.assign(this, cloneState(s.o));
    if (this.o.record) {
      this.tracks.length = Math.min(this.tracks.length, s.ntr);
      for (const T of this.tracks) {
        let len = T.k.length;
        while (len >= 5 && T.k[len - 5] > s.now + 1e-9) len -= 5;
        T.k.length = len;
        if (T.end > s.now) T.end = Infinity;
      }
      for (let i = 0; i < this.n; i++) {
        const T = this.tracks[this.tr[i]];
        if (T) T.end = Infinity;
      }
    }
    this.publish();
  }
  track(i) {
    this.tracks.push({
      r: this.r[i],
      seed: this.seed[i],
      rho: this.rho[i],
      ax: this.ax[i],
      az: this.az[i],
      end: Infinity,
      k: [this.now, this.x[i], this.y[i], this.z[i], this.spin[i]],
    });
    return this.tracks.length - 1;
  }
  key(i) {
    const T = this.tracks[this.tr[i]];
    if (!T) return;
    const K = T.k,
      l = K.length;
    if (l && Math.abs(K[l - 5] - this.now) < 1e-9) K.length = l - 5;
    K.push(this.now, this.x[i], this.y[i], this.z[i], this.spin[i]);
  }
  endTrack(i) {
    const T = this.tracks[this.tr[i]];
    if (T) {
      this.key(i);
      T.end = this.now;
    }
  }
  finish(clip) {
    for (let i = 0; i < this.n; i++) if (this.st[i] !== REST) this.key(i);
    const T = this.tracks.filter((q) => q.k.length >= 5 && q.end - q.k[0] > 1e-6);
    let tol = this.o.tolerance,
      kept;
    for (let it = 0; it < 8; it++) {
      kept = T.map((q) => simplify(q.k, tol));
      const nk = kept.reduce((s, a) => s + a.length, 0);
      if (nk * 10 + T.length * 32 <= this.o.maxBytes) break;
      tol *= 1.6;
    }
    const n = T.length,
      nk = kept.reduce((s, a) => s + a.length, 0);
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    let t0 = Infinity,
      longest = 0;
    for (const q of T) {
      t0 = Math.min(t0, q.k[0]);
      longest = Math.max(longest, q.k[q.k.length - 5] - q.k[0]);
      for (let a = 0; a < q.k.length; a += 5)
        for (let d = 0; d < 3; d++) {
          lo[d] = Math.min(lo[d], q.k[a + 1 + d]);
          hi[d] = Math.max(hi[d], q.k[a + 1 + d]);
        }
    }
    if (!n) {
      lo.fill(0);
      hi.fill(1);
      t0 = 0;
    }
    const scale = lo.map((v, d) => Math.max(1e-6, (hi[d] - v) / 65535)),
      tq = Math.max(1 / 4000, longest / 65000);
    const start = new Float32Array(n),
      stop = new Float32Array(n),
      attr = new Float32Array(n * 4),
      first = new Uint32Array(n + 1),
      keys = new Uint16Array(nk * 4),
      spin = new Int16Array(nk);
    let o = 0;
    T.forEach((q, i) => {
      const K = q.k;
      start[i] = K[0];
      stop[i] = q.end === Infinity ? 1e9 : q.end;
      first[i] = o;
      attr.set([q.r, q.seed, q.rho, Math.atan2(q.az, q.ax)], i * 4);
      for (const a of kept[i]) {
        keys[o * 4] = Math.round((K[a] - K[0]) / tq);
        for (let d = 0; d < 3; d++) keys[o * 4 + 1 + d] = Math.round((K[a + 1 + d] - lo[d]) / scale[d]);
        spin[o++] = clamp(Math.round((K[a + 4] * 128) / TAU), -32768, 32767);
      }
    });
    first[n] = o;
    const ex = {
      version: 1,
      stride: DEBRIS_STRIDE,
      layout: DEBRIS_LAYOUT,
      n,
      t0,
      tq,
      origin: lo,
      scale,
      tolerance: tol,
      start,
      stop,
      attr,
      first,
      keys,
      spin,
      ledger: { ...this.ledger },
    };
    (clip.extra ||= {})[this.name] = ex;
    return ex;
  }
}

function simplify(K, tol) {
  const N = K.length / 5,
    out = [0],
    t2 = tol * tol;
  let a = 0;
  const fits = (b) => {
    const A = a * 5,
      B = b * 5,
      dt = K[B] - K[A];
    for (let m = a + 1; m < b; m++) {
      const M = m * 5,
        u = (K[M] - K[A]) / dt,
        ex = K[A + 1] + (K[B + 1] - K[A + 1]) * u - K[M + 1],
        ey = K[A + 2] + (K[B + 2] - K[A + 2]) * u - K[M + 2],
        ez = K[A + 3] + (K[B + 3] - K[A + 3]) * u - K[M + 3];
      if (ex * ex + ey * ey + ez * ez > t2 || Math.abs(K[A + 4] + (K[B + 4] - K[A + 4]) * u - K[M + 4]) > 0.4)
        return false;
    }
    return true;
  };
  while (a < N - 1) {
    let b = a + 1;
    while (b + 1 < N && b - a < 120 && fits(b + 1)) b++;
    out.push(b * 5);
    a = b;
  }
  return out;
}

function put1(out, o, x, y, z, r, ax, az, spin, seed, rho, alpha) {
  const s = Math.sin(0.5 * spin);
  out[o] = x;
  out[o + 1] = y;
  out[o + 2] = z;
  out[o + 3] = r;
  out[o + 4] = ax * s;
  out[o + 5] = 0;
  out[o + 6] = az * s;
  out[o + 7] = Math.cos(0.5 * spin);
  out[o + 8] = spin;
  out[o + 9] = seed;
  out[o + 10] = rho;
  out[o + 11] = alpha;
}

const INDEX = new WeakMap();
function indexOf(ex) {
  let I = INDEX.get(ex);
  if (I) return I;
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < ex.n; i++) {
    lo = Math.min(lo, ex.start[i]);
    hi = Math.max(hi, ex.start[i]);
  }
  if (!ex.n) lo = hi = 0;
  const B = 0.5,
    nb = Math.min(4096, Math.floor((hi - lo) / B) + 1),
    lists = Array.from({ length: nb + 1 }, () => []);
  for (let i = 0; i < ex.n; i++) {
    const a = Math.min(nb, Math.floor((ex.start[i] - lo) / B)),
      b = Math.min(nb, Math.floor((ex.stop[i] - lo) / B));
    for (let q = a; q <= b; q++) lists[q].push(i);
  }
  const ax = new Float32Array(ex.n),
    az = new Float32Array(ex.n);
  for (let i = 0; i < ex.n; i++) {
    ax[i] = Math.cos(ex.attr[i * 4 + 3]);
    az[i] = Math.sin(ex.attr[i * 4 + 3]);
  }
  let cap = 0;
  for (const l of lists) cap = Math.max(cap, l.length);
  I = { lo, B, nb, lists, ax, az, cap };
  INDEX.set(ex, I);
  return I;
}

export function debrisCapacity(ex) {
  return indexOf(ex).cap;
}

export function sampleDebris(ex, t, out) {
  if (!ex || !ex.n) return 0;
  const I = indexOf(ex);
  if (t < I.lo) return 0;
  const list = I.lists[Math.min(I.nb, Math.floor((t - I.lo) / I.B))],
    cap = Math.floor(out.length / DEBRIS_STRIDE);
  const { start, stop, attr, first, keys, spin, tq, origin: O, scale: S } = ex,
    sq = TAU / 128;
  let n = 0;
  for (let q = 0; q < list.length && n < cap; q++) {
    const i = list[q];
    if (t < start[i] || t >= stop[i]) continue;
    const lt = (t - start[i]) / tq;
    let a = first[i],
      b = first[i + 1] - 1;
    if (keys[b * 4] <= lt) a = b;
    else {
      while (b - a > 1) {
        const m = (a + b) >> 1;
        if (keys[m * 4] <= lt) a = m;
        else b = m;
      }
    }
    const A = a * 4,
      B = b * 4,
      u = b > a ? (lt - keys[A]) / (keys[B] - keys[A]) : 0;
    const age = t - start[i],
      life = stop[i] - start[i],
      alpha = Math.min(1, age / 0.03, (stop[i] - t) / Math.min(0.1, 0.3 * life));
    put1(
      out,
      n++ * DEBRIS_STRIDE,
      O[0] + (keys[A + 1] + (keys[B + 1] - keys[A + 1]) * u) * S[0],
      O[1] + (keys[A + 2] + (keys[B + 2] - keys[A + 2]) * u) * S[1],
      O[2] + (keys[A + 3] + (keys[B + 3] - keys[A + 3]) * u) * S[2],
      attr[i * 4],
      I.ax[i],
      I.az[i],
      (spin[a] + (spin[b] - spin[a]) * u) * sq,
      attr[i * 4 + 1],
      attr[i * 4 + 2],
      alpha,
    );
  }
  return n;
}
