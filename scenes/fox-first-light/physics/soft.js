import { PHASE } from './world.js';
import { yieldPressure, ploughPressure, densityAt } from './ground.js';
import { clamp, lerp, smooth, segSeg, cloneState } from './util.js';
import SOFT_MATERIALS, { DEFAULTS } from './materials-soft.js';
import { padCurve, padDepth } from './measured.js';

const TAU = 2 * Math.PI;

export function toLocal(m, out, x, y, z) {
  out[0] = m[0] * x + m[1] * y + m[2] * z;
  out[1] = m[3] * x + m[4] * y + m[5] * z;
  out[2] = m[6] * x + m[7] * y + m[8] * z;
  return out;
}
export function toWorld(m, out, x, y, z) {
  out[0] = m[0] * x + m[3] * y + m[6] * z;
  out[1] = m[1] * x + m[4] * y + m[7] * z;
  out[2] = m[2] * x + m[5] * y + m[8] * z;
  return out;
}
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

function loadOf(it, con, t) {
  if (!con) return 0;
  if (it.load !== undefined) return Math.max(0, typeof it.load === 'function' ? it.load(it.c, t) : it.load);
  if (!con.force) return 0;
  const n = con.normal || UP;
  return Math.max(0, con.force[0] * n[0] + con.force[1] * n[1] + con.force[2] * n[2]);
}
const UP = [0, 1, 0];
const num = (m, k, base) => (m && m[k] !== undefined ? m[k] : DEFAULTS[base][k]);

export function coatPressure(c, K) {
  const q = 1 / (1 - clamp(c, 0, 0.99));
  return K * (q * q * q - 1);
}
export function coatCompression(p, K) {
  return p <= 0 ? 0 : 1 - Math.pow(1 + p / K, -1 / 3);
}

export function capMeanPressure(c, K) {
  if (c <= 1e-6) return 0;
  const q = 1 / (1 - c);
  return K * ((0.5 * (q * q - 1)) / c - 1);
}

export function stripMeanPressure(c, K) {
  let s = 0;
  for (let i = 0; i < 8; i++) {
    const x = (i + 0.5) / 8;
    s += coatPressure(c * (1 - x * x), K);
  }
  return s / 8;
}

export function flexCompression(sum, max, force, cover, h, K, share = 0.5, lim = 0.3, spread = 1) {
  if (!(sum > 0)) return 0;
  const depth = max > 0 ? Math.min(max, h) : h * (1 - Math.exp(-sum / ((force === Infinity ? 8 : 1) * spread * h)));
  const c = Math.min(lim, (share * depth) / h);
  if (!(c > 0) || force === Infinity) return c;
  return force > 0 ? c * Math.min(1, force / (coatPressure(c, K) * cover)) : 0;
}

const release = (c, target, set, e) => {
  const f = Math.max(target, set);
  return c > f ? f + (c - f) * e : Math.max(c, target);
};

export function shareOverlap(D, h, K, cmax, M, zp0 = 0, gain = 1, extra = 0, out = {}) {
  out.depth = out.sink = out.excess = out.pressure = 0;
  if (D <= 0 || h <= 0) return out;
  const dmax = cmax * h,
    d0 = Math.min(D, dmax),
    p0 = yieldPressure(M, zp0, gain) + extra,
    pc0 = coatPressure(d0 / h, K);
  if (pc0 <= p0) {
    out.depth = d0;
    out.excess = D - d0;
    out.pressure = pc0;
    return out;
  }
  const zmax = Math.max(0, 0.93 * M.layer - zp0);
  let lo = Math.max(0, D - dmax),
    hi = Math.min(D, zmax),
    s;
  if (D > dmax && lo < hi && pc0 <= yieldPressure(M, zp0 + lo, gain) + extra) {
    let a = 0,
      b = D - dmax;
    for (let i = 0; i < 24; i++) {
      const m = 0.5 * (a + b);
      if (yieldPressure(M, zp0 + m, gain) + extra < pc0) a = m;
      else b = m;
    }
    s = 0.5 * (a + b);
    out.depth = dmax;
    out.sink = s;
    out.excess = D - dmax - s;
    out.pressure = pc0;
    return out;
  }
  if (lo >= hi || coatPressure((D - hi) / h, K) > yieldPressure(M, zp0 + hi, gain) + extra) s = hi;
  else {
    for (let i = 0; i < 22; i++) {
      const m = 0.5 * (lo + hi);
      if (coatPressure((D - m) / h, K) > yieldPressure(M, zp0 + m, gain) + extra) lo = m;
      else hi = m;
    }
    s = 0.5 * (lo + hi);
  }
  out.sink = s;
  out.depth = Math.min(D - s, dmax);
  out.excess = D - s - out.depth;
  out.pressure = coatPressure(out.depth / h, K);
  return out;
}

const layerGain = (chi) => 1 + chi * (1.133 + chi * (1.283 + chi * (0.769 + chi * 0.0975)));

export function flattenLoad(d, R, mat, thickness) {
  if (d <= 0) return 0;
  const nu = num(mat, 'poisson', 'tissue'),
    Es = num(mat, 'modulus', 'tissue') / (1 - nu * nu);
  const F = (4 / 3) * Es * Math.sqrt(R) * d * Math.sqrt(d);
  const h = thickness ?? (mat && mat.layerThickness) ?? 0;
  return h > 0 ? F * layerGain(Math.sqrt(R * d) / h) : F;
}
const bulgeShare = (nu) => clamp(2 * nu, 0, 1);

export function bulgeFor(d, a, w, keep = 1) {
  return d <= 0 || a <= 0 ? 0 : (keep * 3.75 * a * a * d) / (w * (8 * a + 4 * w));
}

function patchOf(d, R, mat, h, out) {
  const a = Math.sqrt(Math.max(0, 2 * R * d - d * d)),
    w = Math.max(a, 0.5 * h, 1e-4);
  out.depth = d;
  out.radius = a;
  out.width = w;
  out.hertzRadius = Math.sqrt(R * d);
  out.bulge = bulgeFor(d, a, w, bulgeShare(num(mat, 'poisson', 'tissue')));
  out.volume = 0.5 * Math.PI * a * a * d;
  out.reach = Math.max(R, 1e-3);
  return out;
}

export function flatten(load, radius, mat, thickness, out = {}) {
  const h = thickness ?? (mat && mat.layerThickness) ?? 0;
  let d = 0;
  if (load > 0 && radius > 0) {
    const dh = Math.pow(load / flattenLoad(1, radius, mat, 0), 2 / 3);
    if (h > 0) {
      const dmax = num(mat, 'maxStrain', 'tissue') * h;
      let hi = Math.min(dh, dmax);
      if (flattenLoad(hi, radius, mat, h) <= load) d = hi;
      else {
        let lo = 0;
        for (let i = 0; i < 40; i++) {
          const m = 0.5 * (lo + hi);
          if (flattenLoad(m, radius, mat, h) < load) lo = m;
          else hi = m;
        }
        d = 0.5 * (lo + hi);
      }
    } else d = dh;
  }
  patchOf(d, radius, mat, h, out);
  out.load = Math.max(0, load);
  out.pressure = d > 0 ? load / (Math.PI * out.radius * out.radius) : 0;
  return out;
}

export function flattenProfile(rho, d, a, w, b) {
  if (d <= 0 || a <= 0) return 0;
  if (rho < a) {
    const q = rho / a;
    return d * (1 - q * q);
  }
  const t = (rho - a) / w;
  if (t >= 1) return 0;
  const g = t * (1 - t);
  return -b * 16 * g * g;
}

export function displacementAt(point, patch, out = [0, 0, 0]) {
  const c = patch.center,
    n = patch.normal;
  const x = point[0] - c[0],
    y = point[1] - c[1],
    z = point[2] - c[2];
  const s = x * n[0] + y * n[1] + z * n[2],
    r2 = Math.max(0, x * x + y * y + z * z - s * s);
  const reach = patch.reach || 1e9;
  let u = flattenProfile(Math.sqrt(r2), patch.depth, patch.radius, patch.width, patch.bulge);
  if (u !== 0) u *= 1 - smooth(reach + patch.depth, 1.5 * reach + patch.depth + patch.width, s);
  out[0] = n[0] * u;
  out[1] = n[1] * u;
  out[2] = n[2] * u;
  return out;
}

export const padSpread = (load, mat) => (load > 0 ? 1 - Math.exp(-load / num(mat, 'spreadLoad', 'pad')) : 0);
export function padArea(baseArea, load, mat) {
  return baseArea * (1 + num(mat, 'spreadGain', 'pad') * padSpread(load, mat));
}

export function padCurveFor(baseArea, mat, side = 'fore') {
  const k = num(mat, side === 'hind' ? 'stiffnessHind' : 'stiffness', 'pad'),
    F0 = num(mat, 'standLoad', 'pad');
  const q = (baseArea * num(mat, 'standPressure', 'pad')) / F0;
  return padCurve(k * q, F0 * q, num(mat, 'onset', 'pad'));
}

export function padCompression(load, baseArea, mat, side = 'fore') {
  if (load <= 0 || baseArea <= 0) return 0;
  const lim = num(mat, 'maxStrain', 'pad') * num(mat, 'padThickness', 'pad');
  return Math.min(lim, padDepth(padCurveFor(baseArea, mat, side), load));
}
export function interdigitalCompression(load, baseArea, mat, fur) {
  if (load <= 0 || baseArea <= 0) return 0;
  const p = load / padArea(baseArea, load, mat);
  return Math.min(
    num(fur, 'maxCompression', 'fur'),
    coatCompression(p, num(fur, 'pressure', 'fur') * num(mat, 'interdigital', 'pad')),
  );
}

function oscillator(freq, zeta, dt) {
  const w = TAU * freq;
  zeta = Math.min(zeta, 0.98);
  const wd = w * Math.sqrt(1 - zeta * zeta),
    e = Math.exp(-zeta * w * dt),
    c = Math.cos(wd * dt),
    s = Math.sin(wd * dt) / wd,
    zw = zeta * w;
  return { iw: 1 / (w * w), A: e * (c + zw * s), B: e * s, C: -e * w * w * s, D: e * (c - zw * s) };
}
function stepOsc(O, st, i, acc) {
  const xo = acc * O.iw,
    x = st[i] - xo,
    v = st[i + 3];
  st[i] = xo + O.A * x + O.B * v;
  st[i + 3] = O.C * x + O.D * v;
}

const COAT_NAMES = [
  'pressX',
  'pressY',
  'pressZ',
  'compression',
  'shearX',
  'shearY',
  'shearZ',
  'part',
  'swayX',
  'swayY',
  'swayZ',
  'u',
];
const TISSUE_NAMES = [
  'dx',
  'dy',
  'dz',
  'depth',
  'nx',
  'ny',
  'nz',
  'bulge',
  'cx',
  'cy',
  'cz',
  'radius',
  'width',
  'reach',
];
const PAD_NAMES = ['spread', 'compression', 'fur', 'area'];
export const SOFT_LAYOUT = {
  coat: COAT_NAMES,
  tissue: TISSUE_NAMES,
  pad: PAD_NAMES,
  snow: ['mass', 'fill'],
  frame: ['xx', 'xy', 'xz', 'yx', 'yy', 'yz'],
};

const M_ = 1e-4,
  U_ = 0.004,
  N_ = 0.01;
const TOL = {
  coat: [M_, M_, M_, U_, M_, M_, M_, U_, M_, M_, M_, U_],
  sectors: [U_],
  snow: [2e-5, U_],
  frame: [N_],
  tissue: [2e-5, 2e-5, 2e-5, 2e-5, N_, N_, N_, 2e-5, 5e-4, 5e-4, 5e-4, 2e-4, 2e-4, 5e-4],
  pad: [U_, 5e-6, U_, 5e-6],
};

export class Soft {
  constructor(world, o = {}) {
    this.world = world;
    this.name = o.name || 'soft';
    this.phase = PHASE.soft;
    this.o = o;
    world.materials.extend(SOFT_MATERIALS);
    this.dt = world.dt;
    this.reaction = o.reaction ?? 1;
    this.frames = [];
    this.coats = [];
    this.tissues = [];
    this.pads = [];
    this.chans = {};
    this.statics = [];
    this.ready = false;
    this.rngState = Math.floor(world.random(this.name)() * 4294967296) >>> 0;
    this.ledger = { picked: 0, shed: 0, removed: 0 };
    this.S = {};
    this.S2 = {};
    this.tmp = [0, 0];
    this.wind = [0, 0, 0];
    this._w = [0, 0, 0];
    this._l = [0, 0, 0];
    this.sh = {};
    this.fl = {};
    this._n = [0, 0, 0];
    this.hit = { merit: 0, c: 0, w: 0, x: 0, y: 0, z: 0, u: 0.5, tx: 0, ty: 0, tz: 0, v: 0, src: '' };
  }
  rand() {
    let a = (this.rngState = (this.rngState + 0x6d2b79f5) >>> 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  _frame(c, o) {
    let F = this.frames.find((f) => f.c === c);
    const ref0 = typeof o.ref === 'function' ? o.ref(c, this.world.t) : o.ref;
    if (F) {
      if (o.ref) F.ref = o.ref;
      if (o.axis) F.axis = o.axis;
      return F;
    }
    F = {
      c,
      i: this.frames.length,
      m: new Float64Array(9),
      ref: o.ref || null,
      axis: o.axis || null,
      mid: new Float64Array(3),
      v: new Float64Array(3),
      dv: new Float64Array(3),
      da: new Float64Array(3),
      L: 0,
    };
    const m = F.m,
      [x, y, z] = this._axis(F, [0, 0, 0]) || [1, 0, 0];
    m[0] = x;
    m[1] = y;
    m[2] = z;
    const r = ref0 || (Math.abs(y) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    m[3] = r[0];
    m[4] = r[1];
    m[5] = r[2];
    this._ortho(m);
    for (let k = 0; k < 3; k++) F.dv[k] = c.vb[k] - c.va[k];
    this.frames.push(F);
    return F;
  }
  _axis(F, out) {
    const c = F.c;
    let x, y, z;
    const ax = F.axis;
    if (ax) {
      x = ax[0];
      y = ax[1];
      z = ax[2];
    } else {
      x = c.b[0] - c.a[0];
      y = c.b[1] - c.a[1];
      z = c.b[2] - c.a[2];
      F.L = len3(x, y, z);
    }
    const l = len3(x, y, z);
    if (l < 1e-5) return null;
    out[0] = x / l;
    out[1] = y / l;
    out[2] = z / l;
    return out;
  }
  _ortho(m) {
    let d = m[3] * m[0] + m[4] * m[1] + m[5] * m[2];
    let x = m[3] - d * m[0],
      y = m[4] - d * m[1],
      z = m[5] - d * m[2],
      l = len3(x, y, z);
    if (l < 1e-6) {
      const t = Math.abs(m[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      d = t[0] * m[0] + t[1] * m[1];
      x = t[0] - d * m[0];
      y = t[1] - d * m[1];
      z = -d * m[2];
      l = len3(x, y, z);
    }
    x /= l;
    y /= l;
    z /= l;
    m[3] = x;
    m[4] = y;
    m[5] = z;
    m[6] = m[1] * z - m[2] * y;
    m[7] = m[2] * x - m[0] * z;
    m[8] = m[0] * y - m[1] * x;
  }
  _updateFrame(F) {
    const c = F.c,
      m = F.m;
    F.L = len3(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]);
    for (let k = 0; k < 3; k++) {
      const dv = c.vb[k] - c.va[k];
      F.mid[k] = 0.5 * (c.a[k] + c.b[k]);
      F.v[k] = 0.5 * (c.va[k] + c.vb[k]);
      F.da[k] = (dv - F.dv[k]) / this.dt;
      F.dv[k] = dv;
    }
    const n = this._axis(F, this._n);
    const ref = F.ref;
    if (n) {
      const sx = m[0] + n[0],
        sy = m[1] + n[1],
        sz = m[2] + n[2],
        cc = 1 + m[0] * n[0] + m[1] * n[1] + m[2] * n[2];
      if (cc > 1e-6) {
        const k = (m[3] * n[0] + m[4] * n[1] + m[5] * n[2]) / cc;
        m[3] -= k * sx;
        m[4] -= k * sy;
        m[5] -= k * sz;
      }
      m[0] = n[0];
      m[1] = n[1];
      m[2] = n[2];
    }
    if (ref) {
      const r = typeof ref === 'function' ? ref(c, this.world.t) : ref;
      const d = r[0] * m[0] + r[1] * m[1] + r[2] * m[2],
        l2 = r[0] * r[0] + r[1] * r[1] + r[2] * r[2];
      if (l2 - d * d > 0.01 * l2) {
        m[3] = r[0];
        m[4] = r[1];
        m[5] = r[2];
      }
    }
    this._ortho(m);
  }
  addCoat(c, o = {}) {
    if (typeof c === 'string') c = this.world.collider(c);
    const mat = this.world.materials.get(o.material || c.coatMat || 'fur');
    const h = o.loft ?? c.coat;
    if (!(h > 0)) throw new Error(`soft.addCoat: collider ${c.name} has no coat thickness`);
    const F = this._frame(c, o),
      N = Math.max(1, Math.round(o.sectors ?? 4));
    const P = (k) => o[k] ?? num(mat, k, 'fur');
    let comb = o.comb ?? 1;
    if (typeof comb === 'number') comb = [comb < 0 ? -1 : 1, 0, 0];
    const cl = len3(comb[0], comb[1], comb[2]) || 1;
    const L = len3(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]),
      r = 0.5 * (c.ra + c.rb);
    const own = c.owner,
      linked = !!own && Array.isArray(own.colliders) && own.squeeze !== undefined && own.furK !== undefined;
    const selfG = o.ownerSolves ?? own?.solvesCoat ?? (linked && own.collideGround !== false);
    const selfS = o.ownerSolves ?? own?.solvesCoat ?? (linked && own.collideStatics !== false);
    const caps = linked ? 1 / Math.max(1, own.colliders.length) : 1;
    const R = r + h,
      area = o.area ?? TAU * R * L + caps * 2 * TAU * R * R;
    let off = 0;
    for (const k of this.coats) off += k.N;
    const K = {
      fine: P('shedPowder'),
      i: this.coats.length,
      c,
      F,
      N,
      off,
      h,
      mat,
      Kp: P('pressure') * (o.stiffness ?? 1),
      cmax: P('maxCompression'),
      mu: P('mu'),
      comb: [comb[0] / cl, comb[1] / cl, comb[2] / cl],
      smax: P('shearMax') * h,
      wmax: P('swayMax') * h,
      slen: P('shearLength') * h,
      against: P('againstComb'),
      kTurn: 1 - Math.exp(-this.dt / 0.03),
      flex: P('flexShare'),
      flexMax: P('flexMax'),
      flexSpread: P('flexSpread'),
      flexCover: P('flexCover'),
      wall: P('wallShare'),
      setShare: P('setShare'),
      eC: Math.exp(-this.dt / (P('recovery') * P('reboundGain'))),
      eL: Math.exp(-this.dt / (P('recovery') * P('reloftGain'))),
      eS: Math.exp(-this.dt / P('shearRecovery')),
      eP: Math.exp(-this.dt / P('partRecovery')),
      O: oscillator(o.frequency ?? P('frequency'), P('damping'), this.dt),
      drag: (0.5 * this.world.materials.get('air').density * P('dragCd')) / (P('arealMass') * clamp(h / 0.03, 0.25, 3)),
      react: o.reaction ?? 1,
      press: o.press ?? (c.kind !== 'foot' && c.kind !== 'limb' && !selfG),
      pressSet: o.press !== undefined || selfG,
      selfG,
      selfS,
      selfTip: linked,
      weigh: o.snowWeight ?? !(own?.carriesSnow ?? linked),
      ch: Math.cos(Math.PI / N),
      sh: Math.sin(Math.PI / N),
      dirs: Float64Array.from({ length: 2 * N }, (_, j) => (j & 1 ? Math.sin : Math.cos)((TAU * (j >> 1)) / N)),
      area,
      cap: (o.hold ?? P('hold')) * area,
      pickup: P('pickup'),
      soak: P('soak'),
      bond: o.bond ?? P('bond'),
      shedRate: P('shedRate'),
      batch: P('shedBatch'),
      cr: P('clumpRadius'),
      adhere: o.adhere ?? true,
      maxSink: o.maxSink ?? this.o.maxSink ?? Infinity,
      sec: new Float64Array(N),
      set: new Float64Array(N),
      tgt: new Float64Array(N),
      osc: new Float64Array(6),
      st: {
        c: 0,
        set: 0,
        n: [0, 0, 0],
        s: [0, 0, 0],
        part: 0,
        u: 0.5,
        snow: o.snow || 0,
        pend: 0,
        wait: 0,
        dir: [0, -1, 0],
        at: 0.5,
        out: [0, -1, 0],
      },
      live: { pressure: 0, sink: 0, depth: 0, force: 0, area: 0, overlap: 0, immersed: 0, source: '' },
    };
    if (!K.pressSet && this.pads.some((Q) => Q.c === c)) K.press = false;
    toLocal(F.m, K.st.dir, 0, -1, 0);
    if (o.snow) {
      c.snow = o.snow;
      this.ledger.picked += o.snow;
    }
    this.coats.push(K);
    this._alloc();
    return K;
  }
  addTissue(c, o = {}) {
    if (typeof c === 'string') c = this.world.collider(c);
    let mat = this.world.materials.get(o.material || c.material || 'tissue');
    if (mat.modulus === undefined || (mat.kind && mat.kind !== 'soft' && !o.material))
      mat = this.world.materials.get('tissue');
    const F = this._frame(c, o),
      P = (k) => o[k] ?? num(mat, k, 'tissue');
    const u = o.u ?? 0.5,
      r = lerp(c.ra, c.rb, u);
    const h = o.thickness ?? Math.min(P('thickness'), 0.6 * r);
    const offset = o.offset || [0, 0, 0];
    const T = {
      i: this.tissues.length,
      c,
      F,
      mat,
      u,
      h,
      r,
      load: o.load,
      R: o.radius ?? r,
      offset: offset.slice(),
      travel: o.travel ?? P('travel') * h,
      dmax: Math.min(P('maxStrain') * h, 0.8 * r),
      share: o.share ?? 1,
      O: oscillator(P('frequency'), P('damping'), this.dt),
      eR: Math.exp(-this.dt / P('relax')),
      mass: o.mass ?? num(mat, 'density', 'tissue') * h * Math.PI * r * r,
      osc: new Float64Array(6),
      st: { d: 0, n: [0, 1, 0], p: [0, 0, 0], R: o.radius ?? r },
      patch: { center: [0, 0, 0], normal: [0, 1, 0], depth: 0, radius: 0, width: 0, bulge: 0, reach: r },
      displacement: [0, 0, 0],
    };
    this.tissues.push(T);
    this._alloc();
    return T;
  }
  addPad(c, o = {}) {
    if (typeof c === 'string') c = this.world.collider(c);
    const mat = this.world.materials.get(o.material || 'pad'),
      fur = this.world.materials.get(o.fur || 'fur');
    const area = o.area ?? (c.tag && c.tag.area0 > 0 ? c.tag.area0 : Math.PI * c.ra * c.ra);
    const t = o.time ?? num(mat, 'spreadTime', 'pad'),
      g = o.releaseGain ?? num(mat, 'releaseGain', 'pad');
    const k = (tau) => 1 - Math.exp(-this.dt / tau),
      tf = num(fur, 'recovery', 'fur');
    const Q = {
      i: this.pads.length,
      c,
      side: o.side || 'fore',
      load: o.load,
      mat,
      fur,
      area,
      gain: num(mat, 'spreadGain', 'pad'),
      kL: k(t),
      kU: k(t * g),
      kF: k(tf),
      st: { s: 0, d: 0, f: 0 },
    };
    for (const K of this.coats) if (K.c === c && !K.pressSet) K.press = false;
    c.spreadArea = area;
    this.pads.push(Q);
    this._alloc();
    return Q;
  }
  _chan(key, items, stride) {
    const w = this.world,
      name = `${this.name}.${key}`;
    if (!items.length) return;
    const total = typeof stride === 'function' ? items.reduce((s, it) => s + stride(it), 0) : items.length * stride;
    const data = new Float32Array(total),
      old = this.chans[key];
    let meta;
    if (key === 'sectors')
      meta = {
        items: items.map((k) => ({
          collider: k.c.name,
          id: k.c.id,
          offset: k.off,
          sectors: k.N,
          frame: k.F.i,
          loft: k.h,
        })),
      };
    else
      meta = {
        stride,
        fields: SOFT_LAYOUT[key],
        items: items.map((k) => ({
          collider: k.c.name,
          id: k.c.id,
          ...(k.F ? { frame: k.F.i } : {}),
          ...(key === 'coat' ? { loft: k.h, maxCompression: k.cmax } : {}),
          ...(key === 'tissue' ? { offset: k.offset, u: k.u, thickness: k.h } : {}),
          ...(key === 'pad' ? { area: k.area } : {}),
        })),
      };
    if (TOL[key]) {
      meta.tol = [];
      for (let i = 0; i < total; i++) meta.tol.push(TOL[key][i % TOL[key].length]);
    }
    if (old) {
      old.data = data;
      old.meta = meta;
    }
    if (!old) {
      w.channel(name, data, { meta });
      this.chans[key] = w.channels[w.channels.length - 1];
    }
    this[key + 'Out'] = data;
  }
  _alloc() {
    if (this.o.frameChannel !== false) this._chan('frame', this.frames, 6);
    this._chan('coat', this.coats, 12);
    this._chan('sectors', this.coats, (k) => k.N);
    this._chan('snow', this.coats, 2);
    this._chan('tissue', this.tissues, SOFT_LAYOUT.tissue.length);
    this._chan('pad', this.pads, 4);
    for (const F of this.frames) this._writeFrame(F);
    for (const Q of this.pads) this.padOut[Q.i * 4 + 3] = Q.c.spreadArea;
  }
  _writeFrame(F) {
    if (this.frameOut) for (let k = 0; k < 6; k++) this.frameOut[F.i * 6 + k] = F.m[k];
  }
  save() {
    return cloneState({
      rng: this.rngState,
      ledger: this.ledger,
      frames: this.frames.map((F) => [F.m, F.v, F.L, F.dv]),
      coats: this.coats.map((K) => [K.sec, K.osc, K.st, K.live, K.set]),
      tissues: this.tissues.map((T) => [T.osc, T.st]),
      pads: this.pads.map((Q) => [Q.st, Q.c.spreadArea]),
      out: Object.values(this.chans).map((ch) => ch.data),
    });
  }
  load(s0) {
    const s = cloneState(s0);
    this.rngState = s.rng;
    this.ledger = s.ledger;
    this.frames.forEach((F, i) => ([F.m, F.v, F.L, F.dv] = s.frames[i]));
    this.coats.forEach((K, i) => {
      [K.sec, K.osc, K.st, K.live, K.set] = s.coats[i];
    });
    this.tissues.forEach((T, i) => {
      [T.osc, T.st] = s.tissues[i];
      this._patch(T);
    });
    this.pads.forEach((Q, i) => {
      [Q.st, Q.c.spreadArea] = s.pads[i];
    });
    Object.values(this.chans).forEach((ch, i) => ch.data.set(s.out[i]));
  }
  step(dt, t) {
    const w = this.world,
      coatOn = w.on('soft.coat'),
      tisOn = w.on('soft.tissue'),
      adhOn = w.on('soft.adhesion');
    if (!this.ready || this.ncol !== w.colliders.length) {
      const f = this.o.statics;
      this.statics = Array.isArray(f)
        ? f
        : w.colliders.filter(typeof f === 'function' ? f : (c) => c.static || c.kind === 'static');
      this.ready = true;
      this.ncol = w.colliders.length;
    }
    for (const F of this.frames) {
      this._updateFrame(F);
      this._writeFrame(F);
    }
    for (const K of this.coats) this._coat(K, dt, t, coatOn, adhOn);
    for (const T of this.tissues) this._tissue(T, dt, tisOn);
    for (const Q of this.pads) this._pad(Q, tisOn, coatOn);
  }
  _hit(K, comp, nx, ny, nz, u, R, vx, vy, vz, src, capSink = 0) {
    if (comp <= 1e-5) return;
    const H = this.hit,
      d0 = comp * K.h;
    const vn = vx * nx + vy * ny + vz * nz,
      tx = vx - vn * nx,
      ty = vy - vn * ny,
      tz = vz - vn * nz,
      tv = len3(tx, ty, tz);
    const wgt = comp * tv;
    if (tv > 1e-6 && wgt > H.w) {
      H.w = wgt;
      H.v = tv;
      H.tx = -tx / tv;
      H.ty = -ty / tv;
      H.tz = -tz / tv;
    }
    const m = K.F.m,
      N = K.N;
    const by = -(nx * m[3] + ny * m[4] + nz * m[5]),
      bz = -(nx * m[6] + ny * m[7] + nz * m[8]);
    const q = Math.min(1, Math.sqrt(by * by + bz * bz)),
      ax = Math.sqrt(1 - q * q);
    const keep = 1 - 0.7 * smooth(0.6, 0.95, ax) * smooth(R - K.h, 2 * (R - K.h) + 1e-6, K.F.L);
    const merit = comp * lerp(1, keep, capSink);
    if (merit > H.merit) {
      H.merit = merit;
      H.c = comp;
      H.x = nx;
      H.y = ny;
      H.z = nz;
      H.u = u;
      H.src = src;
    }
    for (let i = 0; i < N; i++) {
      let v = comp;
      if (N > 1 && q > 1e-4) {
        const cs = (K.dirs[2 * i] * by + K.dirs[2 * i + 1] * bz) / q;
        if (cs < K.ch) {
          const ce = cs * K.ch + Math.sqrt(Math.max(0, 1 - cs * cs)) * K.sh;
          v = Math.max(0, (d0 - R * q * (1 - ce)) / K.h, comp * smooth(0.8, 1, ax));
        }
      }
      v *= keep;
      if (v > K.tgt[i]) K.tgt[i] = v;
    }
  }
  _react(K, F, nx, ny, nz, u, vx, vy, vz, dt) {
    const c = K.c;
    F *= this.reaction * K.react;
    if (F <= 0 || c.mass <= 0) return 0;
    const vn = vx * nx + vy * ny + vz * nz;
    const lim = c.mass / dt;
    F = Math.min(F, (Math.max(0, -vn) + this.world.gravity * dt) * lim);
    let fx = F * nx,
      fy = F * ny,
      fz = F * nz;
    const tx = vx - vn * nx,
      ty = vy - vn * ny,
      tz = vz - vn * nz,
      tv = len3(tx, ty, tz);
    if (tv > 1e-6) {
      const ft = Math.min(K.mu * F, tv * lim) / tv;
      fx -= ft * tx;
      fy -= ft * ty;
      fz -= ft * tz;
    }
    c.push(fx, fy, fz, u);
    return F;
  }
  _coat(K, dt, t, coatOn, adhOn) {
    const w = this.world,
      g = w.ground,
      c = K.c,
      F = K.F,
      m = F.m,
      st = K.st,
      h = K.h,
      H = this.hit,
      live = K.live;
    const on = coatOn && c.enabled,
      stick = adhOn && K.adhere && c.enabled;
    H.c = H.w = H.v = H.merit = 0;
    H.src = '';
    live.pressure = live.sink = live.depth = live.force = live.area = live.overlap = live.immersed = 0;
    K.tgt.fill(0);
    const yielding = w.on('ground.yield');
    let snowHere = null,
      imm = 0,
      immU = 0.5;
    const fl = c.flexLoad;
    let pushed = 0;
    if (on && fl[3] > 0 && typeof c.flexForce !== 'number') {
      let fx = c.f[0],
        fy = c.f[1],
        fz = c.f[2];
      for (const y of w.systems)
        if (y.rootCollider === c && y.reaction && y.enabled !== false && y.weight !== 0) {
          const k = (typeof y.weight === 'number' ? y.weight : 1) * (y.reactionScale ?? 1);
          fx -= k * y.reaction[0];
          fy -= k * y.reaction[1];
          fz -= k * y.reaction[2];
        }
      pushed = len3(fx, fy, fz);
    }
    if (on || stick) {
      const a = c.a,
        b = c.b,
        L = F.L,
        ex = b[0] - a[0],
        ey = b[1] - a[1],
        ez = b[2] - a[2];
      let bu = 0.5,
        bx = F.mid[0],
        by = F.mid[1],
        bz = F.mid[2],
        br = 0.5 * (c.ra + c.rb);
      let best = g.surface(bx, bz) - (by - br - h);
      if (L > 1e-5)
        for (let j = 0; j < 2; j++) {
          const e = j ? b : a,
            r = j ? c.rb : c.ra,
            d = g.surface(e[0], e[2]) - (e[1] - r - h);
          if (d > best + 0.001) {
            best = d;
            bu = j;
            bx = e[0];
            by = e[1];
            bz = e[2];
            br = r;
          }
        }
      const vx = lerp(c.va[0], c.vb[0], bu),
        vy = lerp(c.va[1], c.vb[1], bu),
        vz = lerp(c.va[2], c.vb[2], bu);
      const R = br + h,
        con = c.contact,
        owned = !!con && (con.other || 'ground') === 'ground';
      const below = yielding && best <= 0 ? g.height(bx, bz) - (by - R) : best;
      if (best > 0 || below > 0) {
        const S = g.sample(bx, bz, this.S, !!g.o.height);
        const M = S.mat,
          rigid = !yielding || M.strength >= 1e6,
          crust = !rigid && M.crust > 0 && !S.crustBroken;
        const nx = S.nx,
          ny = S.ny,
          nz = S.nz;
        let top = S.top,
          zp = S.zp;
        if (owned && !rigid && ((con.sink > zp && g.idx(bx, bz) < 0) || K.selfG)) {
          zp = con.sink || 0;
          top = S.h0 - zp + S.loose;
        }
        let D = (top - by) * ny + R,
          solved = -1;
        if (K.selfG && owned && con.squeeze !== undefined) {
          solved = Math.min(K.cmax, Math.max(0, con.squeeze)) * h;
          D = solved;
        }
        const lh = Math.sqrt(ex * ex + ez * ez),
          dmax = K.cmax * h;
        let sink = 0;
        if (D > 0 && on) {
          let d = Math.min(D, dmax),
            p = coatPressure(d / h, K.Kp),
            dl = -1;
          if (solved < 0 && !K.selfG && !rigid && !(crust && p < M.crust * S.gain)) {
            const extra = M.drag * M.density * Math.min(vy, 0) ** 2;
            const o = shareOverlap(D / ny, h / ny, K.Kp, K.cmax, M, zp, S.gain, extra, this.sh);
            d = o.depth * ny;
            sink = o.sink;
            p = o.pressure;
            const room = Math.max(0, K.maxSink - zp);
            if (sink > room) {
              sink = room;
              dl = d;
              d = Math.min(dmax, D - sink * ny);
            }
          }
          const cw = Math.sqrt(Math.max(0, 2 * R * d - d * d));
          const span = Math.abs(ey) < 1e-6 ? 1 : clamp(d / Math.abs(ey), 0, 1);
          const len = lh * span,
            capA = Math.PI * cw * cw,
            rectA = 2 * cw * len,
            area = capA + rectA;
          live.pressure = p;
          live.sink = sink;
          live.depth = d;
          live.area = area;
          live.overlap = D;
          if (solved >= 0) {
            const n = con.normal || UP,
              cu = K.selfTip ? 1 : bu;
            this._hit(
              K,
              d / h,
              n[0],
              n[1],
              n[2],
              cu,
              (K.selfTip ? c.rb : br) + h,
              lerp(c.va[0], c.vb[0], cu),
              lerp(c.va[1], c.vb[1], cu),
              lerp(c.va[2], c.vb[2], cu),
              'ground',
            );
          } else
            this._hit(
              K,
              d / h,
              nx,
              ny,
              nz,
              bu,
              R,
              vx,
              vy,
              vz,
              'ground',
              rigid || crust || K.selfG ? 0 : clamp((S.h0 - (by - br)) / (h + br), 0, 1),
            );
          if (!owned && !K.selfG) {
            if (dl < 0) dl = d;
            const lw = dl === d ? cw : Math.sqrt(Math.max(0, 2 * R * dl - dl * dl)),
              la = 2 * lw * len;
            live.force += this._react(
              K,
              capMeanPressure(dl / h, K.Kp) * Math.PI * lw * lw + (la > 0 ? stripMeanPressure(dl / h, K.Kp) * la : 0),
              nx,
              ny,
              nz,
              bu,
              vx,
              vy,
              vz,
              dt,
            );
          }
          if (sink > 2e-4 && K.press && !owned && g.nx) {
            const rc = Math.max(g.cell, Math.sqrt(Math.max(0, 2 * R * (d + sink * ny) - (d + sink * ny) ** 2)) * 0.8);
            const ux = lh > 1e-6 ? ex / lh : 1,
              uz = lh > 1e-6 ? ez / lh : 0,
              sh = (0.5 - bu) * span;
            g.stamp(bx + ex * sh, bz + ez * sh, top - sink, rc + 0.5 * len, rc, ux, uz, 0, crust);
          }
        }
        if (!rigid && !crust) {
          const hs = Math.sqrt(vx * vx + vz * vz);
          let amb = top;
          if (zp > 0.002 && g.idx(bx, bz) < 0) amb = S.h0;
          else if (zp > 0.002) {
            const off = R + g.cell;
            amb = Math.max(
              amb,
              g.surface(bx + off, bz),
              g.surface(bx - off, bz),
              g.surface(bx, bz + off),
              g.surface(bx, bz - off),
            );
            amb = Math.min(amb, S.h0 + S.loose + 0.5 * off);
          }
          const lo = Math.min(a[1] - c.ra, b[1] - c.rb) - h,
            hi = Math.max(a[1] + c.ra, b[1] + c.rb) + h;
          const coreDepth = amb - (by - br);
          if (M.stick > 0 && amb > lo) {
            imm = clamp((amb - lo) / (hi - lo), 0, 1);
            snowHere = M;
            immU = bu;
            this.rho = densityAt(M, zp * 0.5);
            this.immCross = 2 * R * Math.min(amb - lo, hi - lo);
          }
          if (on && coreDepth > 0) this._buried(K, M, S.gain, amb, bu, hs, Math.min(1, coreDepth / h));
        }
      }
    }
    if (on) {
      const a = c.a,
        b = c.b;
      for (const o of this.statics) {
        if (o === c || !o.enabled) continue;
        segSeg(a[0], a[1], a[2], b[0], b[1], b[2], o.a[0], o.a[1], o.a[2], o.b[0], o.b[1], o.b[2], this.tmp);
        const s1 = this.tmp[0],
          s2 = this.tmp[1];
        const r = lerp(c.ra, c.rb, s1),
          ro = lerp(o.ra, o.rb, s2),
          R = r + h;
        const nx = lerp(a[0], b[0], s1) - lerp(o.a[0], o.b[0], s2),
          ny = lerp(a[1], b[1], s1) - lerp(o.a[1], o.b[1], s2),
          nz = lerp(a[2], b[2], s1) - lerp(o.a[2], o.b[2], s2);
        const dist = len3(nx, ny, nz),
          D = R + ro - dist;
        if (D <= 0 || dist < 1e-6) continue;
        const d = Math.min(D, K.cmax * h),
          ix = nx / dist,
          iy = ny / dist,
          iz = nz / dist;
        const vx = lerp(c.va[0], c.vb[0], s1),
          vy = lerp(c.va[1], c.vb[1], s1),
          vz = lerp(c.va[2], c.vb[2], s1);
        const area = Math.PI * 2 * Math.sqrt(R * Math.max(ro, 1e-4)) * d,
          p = coatPressure(d / h, K.Kp);
        if (d > live.depth) {
          live.pressure = p;
          live.depth = d;
          live.area = area;
          live.overlap = D;
        }
        this._hit(K, d / h, ix, iy, iz, s1, R, vx, vy, vz, 'static');
        if (!K.selfS) live.force += this._react(K, capMeanPressure(d / h, K.Kp) * area, ix, iy, iz, s1, vx, vy, vz, dt);
      }
      if (fl[3] > 0) {
        const l = len3(fl[0], fl[1], fl[2]),
          coh = Math.min(1, l / fl[3]);
        const fm = c.flexMax,
          ff = c.flexForce;
        const force = typeof ff === 'number' ? ff : w.on('plants.feedback') ? pushed : Infinity;
        const cover = K.area * lerp(1, K.flexCover, coh);
        const comp = flexCompression(
          fl[3],
          typeof fm === 'number' ? fm : 0,
          force,
          cover,
          h,
          K.Kp,
          K.flex,
          Math.min(K.cmax, K.flexMax),
          K.flexSpread,
        );
        if (comp > 1e-4) {
          const all = comp * (1 - coh);
          for (let i = 0; i < K.N; i++) if (all > K.tgt[i]) K.tgt[i] = all;
          if (coh > 0.2)
            this._hit(
              K,
              comp,
              -fl[0] / l,
              -fl[1] / l,
              -fl[2] / l,
              0.5,
              0.5 * (c.ra + c.rb) + h,
              F.v[0],
              F.v[1],
              F.v[2],
              'flex',
            );
        }
      }
    }
    live.source = H.src;
    live.immersed = imm;
    const O = this.coatOut,
      o0 = K.i * 12,
      SO = this.sectorsOut;
    if (!on) {
      st.c = st.set = 0;
      st.part = 0;
      st.s.fill(0);
      K.sec.fill(0);
      K.set.fill(0);
      K.osc.fill(0);
      for (let k = 0; k < 12; k++) O[o0 + k] = 0;
      for (let i = 0; i < K.N; i++) SO[K.off + i] = 0;
      c.squeeze = 0;
    } else {
      st.set = Math.max(K.setShare * H.c, st.set * K.eL);
      const rel = release(st.c, H.c, st.set, K.eC);
      if (H.c > 0 && H.c > 0.5 * st.c) {
        const l = toLocal(m, this._l, H.x, H.y, H.z),
          n = st.n;
        const k = st.c < 0.05 ? 1 : K.kTurn;
        n[0] += k * (l[0] - n[0]);
        n[1] += k * (l[1] - n[1]);
        n[2] += k * (l[2] - n[2]);
        st.u += k * (H.u - st.u);
        const nl = len3(n[0], n[1], n[2]);
        if (nl > 0.2) {
          n[0] /= nl;
          n[1] /= nl;
          n[2] /= nl;
        } else {
          n[0] = l[0];
          n[1] = l[1];
          n[2] = l[2];
        }
      }
      st.c = rel;
      if (st.c < 1e-4) st.c = st.set = 0;
      for (let i = 0; i < K.N; i++) {
        const tg = K.tgt[i];
        K.set[i] = Math.max(K.setShare * tg, K.set[i] * K.eL);
        let v = release(K.sec[i], tg, K.set[i], K.eC);
        if (v < 1e-4) {
          v = 0;
          K.set[i] = 0;
        }
        K.sec[i] = v;
        SO[K.off + i] = v;
      }
      c.squeeze = st.c;
      const s = st.s,
        hold = Math.min(1, (4 * H.c) / K.cmax);
      let partT = 0;
      if (H.v > 0) {
        const lx = H.tx * m[0] + H.ty * m[1] + H.tz * m[2],
          ly = H.tx * m[3] + H.ty * m[4] + H.tz * m[5],
          lz = H.tx * m[6] + H.ty * m[7] + H.tz * m[8];
        const align = lx * K.comb[0] + ly * K.comb[1] + lz * K.comb[2];
        const lim = K.smax * lerp(1, K.against, Math.max(0, -align)),
          k = 1 - Math.exp((-H.v * dt) / K.slen);
        s[0] += k * (lim * lx - s[0]);
        s[1] += k * (lim * ly - s[1]);
        s[2] += k * (lim * lz - s[2]);
        partT = hold * Math.min(1, len3(s[0], s[1], s[2]) / (K.smax * K.against)) * (0.35 + (0.65 * (1 - align)) / 2);
      }
      const es = 1 - (1 - K.eS) * (1 - hold);
      s[0] *= es;
      s[1] *= es;
      s[2] *= es;
      st.part = Math.max(partT, st.part * K.eP);
      const wd = K.drag > 0 ? w.air.velocity(F.mid[0], F.mid[1], F.mid[2], t, this.wind) || this.wind : this.wind;
      const rx = wd[0] - F.v[0],
        ry = wd[1] - F.v[1],
        rz = wd[2] - F.v[2],
        kd = K.drag * len3(rx, ry, rz);
      const ax = kd * rx - c.acc[0],
        ay = kd * ry - c.acc[1],
        az = kd * rz - c.acc[2];
      for (let k = 0; k < 3; k++) stepOsc(K.O, K.osc, k, ax * m[3 * k] + ay * m[3 * k + 1] + az * m[3 * k + 2]);
      const W = this._w;
      toWorld(m, W, st.n[0], st.n[1], st.n[2]);
      const dep = st.c * h;
      O[o0] = W[0] * dep;
      O[o0 + 1] = W[1] * dep;
      O[o0 + 2] = W[2] * dep;
      O[o0 + 3] = st.c;
      let qx = K.osc[0],
        qy = K.osc[1],
        qz = K.osc[2];
      const sat = (1 - imm) / Math.sqrt(1 + (qx * qx + qy * qy + qz * qz) / (K.wmax * K.wmax));
      qx *= sat;
      qy *= sat;
      qz *= sat;
      toWorld(m, W, qx, qy, qz);
      O[o0 + 8] = W[0];
      O[o0 + 9] = W[1];
      O[o0 + 10] = W[2];
      const dn = st.c > 0 ? (qx * st.n[0] + qy * st.n[1] + qz * st.n[2]) * Math.min(1, st.c / 0.1) : 0;
      let tx = s[0] + qx - dn * st.n[0],
        ty = s[1] + qy - dn * st.n[1],
        tz = s[2] + qz - dn * st.n[2];
      const tl = len3(tx, ty, tz);
      if (tl > K.smax) {
        const k = K.smax / tl;
        tx *= k;
        ty *= k;
        tz *= k;
      }
      toWorld(m, W, tx, ty, tz);
      O[o0 + 4] = W[0];
      O[o0 + 5] = W[1];
      O[o0 + 6] = W[2];
      O[o0 + 7] = st.part;
      O[o0 + 11] = st.u;
    }
    this._adhere(K, dt, stick, imm, snowHere, immU);
  }
  _buried(K, M, gain, wall, u, hs, gate) {
    const c = K.c,
      F = K.F,
      m = F.m,
      h = K.h,
      v = F.v,
      r = 0.5 * (c.ra + c.rb),
      R = r + h;
    const vs = len3(v[0], v[1], v[2]);
    const still = ploughPressure(M, Math.max(0, wall - F.mid[1]), 0, gain) * M.shape;
    const plough = hs > 1e-3 ? ploughPressure(M, Math.max(0, wall - F.mid[1]), hs, gain) * M.shape : 0;
    const cWall = Math.min(K.cmax, coatCompression(still * K.wall, K.Kp)) * gate;
    const cLead = hs > 1e-3 ? Math.min(K.cmax, coatCompression(plough, K.Kp)) * gate * smooth(0, 0.1, hs) : 0;
    const ix = hs > 1e-3 ? v[0] / hs : 0,
      iz = hs > 1e-3 ? v[2] / hs : 0;
    const H = this.hit,
      half = 0.5 * Math.abs(m[1]) * F.L;
    for (let i = 0; i < K.N; i++) {
      const cs = K.dirs[2 * i],
        sn = K.dirs[2 * i + 1];
      const ex = cs * m[3] + sn * m[6],
        ey = cs * m[4] + sn * m[7],
        ez = cs * m[5] + sn * m[8];
      const wet = clamp((wall - (F.mid[1] - half + ey * R)) / (2 * h + r * 0.5), 0, 1);
      if (wet <= 0) continue;
      const side = 1 - smooth(0.6, 0.95, -ey);
      const val = Math.max(cWall * side, cLead * Math.max(0, ex * ix + ez * iz)) * wet;
      if (val > K.tgt[i]) K.tgt[i] = val;
    }
    const lead = cLead * clamp((wall - (F.mid[1] - half - r)) / (r + h), 0, 1);
    if (lead > H.merit) {
      H.merit = H.c = lead;
      H.x = -ix;
      H.y = 0;
      H.z = -iz;
      H.u = u;
      H.src = 'plough';
    }
    if (vs > 1e-3 && cWall * vs > H.w) {
      H.w = cWall * vs;
      H.v = vs;
      H.tx = -v[0] / vs;
      H.ty = -v[1] / vs;
      H.tz = -v[2] / vs;
    }
  }
  _adhere(K, dt, on, imm, M, u) {
    const w = this.world,
      c = K.c,
      F = K.F,
      m = F.m,
      st = K.st,
      O = this.snowOut,
      o = K.i * 2;
    if (!on) {
      this.ledger.removed += st.snow;
      st.snow = st.pend = st.wait = 0;
      c.snow = 0;
      O[o] = O[o + 1] = 0;
      return;
    }
    if (M && imm > 0 && st.snow < K.cap) {
      const v = F.v,
        free = 1 - st.snow / K.cap;
      const sp = Math.sqrt(v[0] * v[0] + v[2] * v[2]) + 0.5 * Math.max(0, -v[1]);
      const rate = M.stick * (K.pickup * this.rho * this.immCross * sp + K.soak * K.area * imm);
      const add = free * K.cap * (1 - Math.exp((-rate * dt) / K.cap));
      if (add > 0) {
        const k = add / (st.snow + add),
          l = toLocal(m, this._l, 0, -1, 0);
        for (let j = 0; j < 3; j++) st.dir[j] += k * (l[j] - st.dir[j]);
        const dl = len3(st.dir[0], st.dir[1], st.dir[2]);
        for (let j = 0; j < 3; j++) st.dir[j] = dl > 1e-6 ? st.dir[j] / dl : l[j];
        st.at += k * (u - st.at);
        st.snow += add;
        this.ledger.picked += add;
        w.ground.spawned += add;
      }
    }
    if (st.snow > 0) {
      const d = toWorld(m, this._w, st.dir[0], st.dir[1], st.dir[2]),
        su = st.at;
      const L = F.L,
        R = lerp(c.ra, c.rb, su) + 0.5 * K.h;
      let dvx = 0,
        dvy = 0,
        dvz = 0,
        cx = 0,
        cy = 0,
        cz = 0;
      if (L > 1e-4) {
        const ex = (c.vb[0] - c.va[0]) / L,
          ey = (c.vb[1] - c.va[1]) / L,
          ez = (c.vb[2] - c.va[2]) / L;
        const wx = m[1] * ez - m[2] * ey,
          wy = m[2] * ex - m[0] * ez,
          wz = m[0] * ey - m[1] * ex;
        const rx = d[0] * R,
          ry = d[1] * R,
          rz = d[2] * R,
          wr = wx * rx + wy * ry + wz * rz,
          ww = wx * wx + wy * wy + wz * wz;
        cx = wx * wr - ww * rx;
        cy = wy * wr - ww * ry;
        cz = wz * wr - ww * rz;
        dvx = wy * rz - wz * ry;
        dvy = wz * rx - wx * rz;
        dvz = wx * ry - wy * rx;
      }
      const vx = lerp(c.va[0], c.vb[0], su),
        vy = lerp(c.va[1], c.vb[1], su),
        vz = lerp(c.va[2], c.vb[2], su);
      const a0 = c.acc[0] + (su - 0.5) * F.da[0],
        a1 = c.acc[1] + (su - 0.5) * F.da[1],
        a2 = c.acc[2] + (su - 0.5) * F.da[2];
      const fx = a0 + cx,
        fy = a1 + cy + w.gravity,
        fz = a2 + cz,
        A = len3(fx, fy, fz);
      let shedding = false;
      if (A > K.bond && imm < 0.25) {
        const held = st.snow - st.pend,
          dm = held * (1 - Math.exp(-K.shedRate * (A / K.bond - 1) * dt));
        st.pend += dm;
        shedding = dm > 0;
        st.out[0] = -fx / A;
        st.out[1] = -fy / A;
        st.out[2] = -fz / A;
      }
      if (st.pend > 0) {
        st.wait += dt;
        if (
          st.pend >= K.batch ||
          (!shedding && st.wait > 0.1 && st.pend >= 0.1 * K.batch) ||
          (st.pend > 0.5 * st.snow && st.wait > 0.1)
        ) {
          const mass = st.pend;
          st.snow -= mass;
          st.pend = 0;
          st.wait = 0;
          this.ledger.shed += mass;
          const pos = [
            lerp(c.a[0], c.b[0], su) + d[0] * R,
            lerp(c.a[1], c.b[1], su) + d[1] * R,
            lerp(c.a[2], c.b[2], su) + d[2] * R,
          ];
          const kick = 0.3 + 0.4 * this.rand();
          const density = w.materials.get('snowclump').density,
            piece = (4 / 3) * Math.PI * K.cr ** 3 * density;
          const count = Math.max(1, Math.round(mass / piece)),
            radius = Math.cbrt((3 * mass) / count / density / (4 * Math.PI));
          const vel = [vx + dvx + kick * st.out[0], vy + dvy + kick * st.out[1], vz + dvz + kick * st.out[2]],
            coarse = mass >= 0.5 * piece,
            fine = coarse ? mass * K.fine : mass;
          if (coarse && fine < mass)
            w.emit({
              type: 'eject',
              pos,
              vel,
              mass: mass - fine,
              radius,
              count,
              spread: 0.2,
              kind: 'clump',
              source: c.name,
              density,
            });
          if (fine > 0)
            w.emit({
              type: 'eject',
              pos: pos.slice(),
              vel: vel.slice(),
              mass: fine,
              radius: Math.max(0.015, 0.5 * R),
              count,
              spread: 0.15 + 0.3 * Math.hypot(...vel),
              kind: 'powder',
              source: c.name,
            });
          w.emit({ type: 'shed', collider: c.name, source: c.name, pos: pos.slice(), mass });
        }
      }
      if (st.snow > 0 && K.weigh) c.push(0, -st.snow * w.gravity, 0, su);
    }
    c.snow = st.snow;
    O[o] = st.snow;
    O[o + 1] = K.cap > 0 ? st.snow / K.cap : 0;
  }
  _tissue(T, dt, on) {
    const c = T.c,
      F = T.F,
      m = F.m,
      st = T.st,
      S = SOFT_LAYOUT.tissue.length,
      O = this.tissueOut,
      o = T.i * S,
      w = this.world;
    if (!on || !c.enabled) {
      T.osc.fill(0);
      st.d = 0;
      T.displacement.fill(0);
      T.patch.depth = T.patch.bulge = 0;
      for (let k = 0; k < S; k++) O[o + k] = 0;
      return;
    }
    const ox = T.offset[0];
    const ue = T.u + (F.L > 1e-4 ? ox / F.L : 0) - 0.5;
    const ax = -(c.acc[0] + ue * F.da[0]),
      ay = -(c.acc[1] + ue * F.da[1]) - (this.o.sag ? w.gravity : 0),
      az = -(c.acc[2] + ue * F.da[2]);
    for (let k = 0; k < 3; k++) stepOsc(T.O, T.osc, k, ax * m[3 * k] + ay * m[3 * k + 1] + az * m[3 * k + 2]);
    const bx = lerp(c.a[0], c.b[0], T.u),
      by = lerp(c.a[1], c.b[1], T.u),
      bz = lerp(c.a[2], c.b[2], T.u);
    let d = 0,
      nx = 0,
      ny = 1,
      nz = 0,
      qx = 0,
      qy = 0,
      qz = 0,
      R = T.R;
    const con = c.contact;
    const f = T.share * loadOf(T, con, w.t);
    if (f > 0) {
      const n = con.normal || UP;
      d = Math.min(T.dmax, flatten(f, T.R, T.mat, T.h, this.fl).depth);
      nx = n[0];
      ny = n[1];
      nz = n[2];
      const p = con.pos || [bx - nx * T.r, by - ny * T.r, bz - nz * T.r];
      qx = p[0] - nx * d;
      qy = p[1] - ny * d;
      qz = p[2] - nz * d;
    }
    if (d <= 0) {
      const g = w.ground,
        pen = g.surface(bx, bz) - (by - T.r);
      if (pen > 1e-4) {
        const G = g.sample(bx, bz, this.S2, !!g.o.height);
        let dd = Math.min(pen * G.ny + T.r * (1 - G.ny), T.dmax);
        if (w.on('ground.yield') && G.mat.strength < 1e6 && !(G.mat.crust > 0 && !G.crustBroken)) {
          const load = yieldPressure(G.mat, G.zp, G.gain) * Math.PI * 2 * T.R * dd;
          dd = Math.min(dd, flatten(load, T.R, T.mat, T.h, this.fl).depth);
        }
        d = dd;
        nx = G.nx;
        ny = G.ny;
        nz = G.nz;
        qx = bx - nx * T.r;
        qy = by - ny * T.r;
        qz = bz - nz * T.r;
      }
    }
    for (const s of this.statics) {
      if (s === c || !s.enabled) continue;
      segSeg(c.a[0], c.a[1], c.a[2], c.b[0], c.b[1], c.b[2], s.a[0], s.a[1], s.a[2], s.b[0], s.b[1], s.b[2], this.tmp);
      const s1 = this.tmp[0],
        s2 = this.tmp[1],
        r = lerp(c.ra, c.rb, s1),
        ro = lerp(s.ra, s.rb, s2);
      const x = lerp(c.a[0], c.b[0], s1),
        y = lerp(c.a[1], c.b[1], s1),
        z = lerp(c.a[2], c.b[2], s1);
      const ix = x - lerp(s.a[0], s.b[0], s2),
        iy = y - lerp(s.a[1], s.b[1], s2),
        iz = z - lerp(s.a[2], s.b[2], s2),
        l = len3(ix, iy, iz);
      const dd = Math.min(T.dmax, r + ro - l);
      if (dd > d && l > 1e-6) {
        d = dd;
        nx = ix / l;
        ny = iy / l;
        nz = iz / l;
        qx = x - nx * r;
        qy = y - ny * r;
        qz = z - nz * r;
        R = (T.R * ro) / (T.R + ro);
      }
    }
    if (d > 0 && d >= st.d * T.eR) {
      st.d = d;
      st.R = R;
      toLocal(m, st.n, nx, ny, nz);
      toLocal(m, st.p, qx - F.mid[0], qy - F.mid[1], qz - F.mid[2]);
    } else st.d = st.d * T.eR < 1e-6 ? 0 : st.d * T.eR;
    let x = T.osc[0],
      y = T.osc[1],
      z = T.osc[2];
    const k = 1 / Math.sqrt(1 + (x * x + y * y + z * z) / (T.travel * T.travel));
    x *= k;
    y *= k;
    z *= k;
    const D = toWorld(m, T.displacement, x, y, z),
      P = this._patch(T);
    O[o] = D[0];
    O[o + 1] = D[1];
    O[o + 2] = D[2];
    O[o + 3] = P.depth;
    O[o + 4] = P.normal[0];
    O[o + 5] = P.normal[1];
    O[o + 6] = P.normal[2];
    O[o + 7] = P.bulge;
    O[o + 8] = P.center[0];
    O[o + 9] = P.center[1];
    O[o + 10] = P.center[2];
    O[o + 11] = P.radius;
    O[o + 12] = P.width;
    O[o + 13] = P.reach;
  }
  _patch(T) {
    const st = T.st,
      m = T.F.m,
      P = T.patch,
      c = T.c;
    patchOf(st.d, st.R, T.mat, T.h, P);
    P.reach = Math.max(T.r, 1e-3);
    toWorld(m, P.normal, st.n[0], st.n[1], st.n[2]);
    toWorld(m, P.center, st.p[0], st.p[1], st.p[2]);
    for (let k = 0; k < 3; k++) P.center[k] += 0.5 * (c.a[k] + c.b[k]);
    if (st.d <= 0) P.width = 0;
    return P;
  }
  _pad(Q, tisOn, coatOn) {
    const c = Q.c,
      st = Q.st,
      con = c.enabled ? c.contact : null,
      O = this.padOut,
      o = Q.i * 4;
    const f = loadOf(Q, con, this.world.t);
    if (tisOn) {
      const s = padSpread(f, Q.mat),
        d = padCompression(f, Q.area, Q.mat, Q.side);
      st.s += (s > st.s ? Q.kL : Q.kU) * (s - st.s);
      st.d += (d > st.d ? Q.kL : Q.kU) * (d - st.d);
    } else st.s = st.d = 0;
    if (coatOn) {
      const e = interdigitalCompression(f, Q.area, Q.mat, Q.fur);
      st.f += (e > st.f ? Q.kL : Q.kF) * (e - st.f);
    } else st.f = 0;
    c.spreadArea = Q.area * (1 + Q.gain * st.s);
    O[o] = st.s;
    O[o + 1] = st.d;
    O[o + 2] = st.f;
    O[o + 3] = c.spreadArea;
  }
}

export function tissuePatch(data, i) {
  const o = i * 14;
  return {
    center: [data[o + 8], data[o + 9], data[o + 10]],
    normal: [data[o + 4], data[o + 5], data[o + 6]],
    depth: data[o + 3],
    bulge: data[o + 7],
    radius: data[o + 11],
    width: data[o + 12],
    reach: data[o + 13],
  };
}

export function sectorAt(data, offset, n, ly, lz) {
  let f = (Math.atan2(lz, ly) / TAU) * n;
  f = ((f % n) + n) % n;
  const i = Math.min(n - 1, Math.floor(f));
  return lerp(data[offset + i], data[offset + ((i + 1) % n)], f - i);
}

export const SOFT_WGSL = /* wgsl */ `
fn softProfile(rho: f32, d: f32, a: f32, w: f32, b: f32) -> f32 {
  if (d <= 0.0 || a <= 0.0) { return 0.0; }
  if (rho < a) { let q = rho / a; return d * (1.0 - q * q); }
  let t = (rho - a) / max(w, 1e-6);
  if (t >= 1.0) { return 0.0; }
  let g = t * (1.0 - t);
  return -b * 16.0 * g * g;
}
fn softFlatten(p: vec3f, center: vec3f, n: vec3f, d: f32, a: f32, w: f32, b: f32, reach: f32) -> vec3f {
  let v = p - center;
  let s = dot(v, n);
  let rho = length(v - n * s);
  return n * (softProfile(rho, d, a, w, b) * (1.0 - smoothstep(reach + d, 1.5 * reach + d + w, s)));
}
// press/shear/sway are one 'soft.coat' record; nOut is the outward surface normal, R the outer radius.
fn softCoat(nOut: vec3f, R: f32, press: vec4f, shear: vec4f, sway: vec4f) -> vec3f {
  let d = length(press.xyz);
  if (d < 1e-6) { return sway.xyz; }
  let n = press.xyz / d;
  let facing = -dot(nOut, n);
  let push = max(0.0, d - R * (1.0 - facing));
  let near = clamp(1.0 - (R * (1.0 - facing)) / (2.0 * d + 1e-6), 0.0, 1.0);
  return n * push + mix(sway.xyz, shear.xyz, near);
}`;
