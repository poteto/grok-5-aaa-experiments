//
//
import * as LAY from '../../layout.js';
const { trackPos, trackTangent, TRESTLE } = LAY;

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const lerp = (a, b, t) => a + (b - a) * t;
export const UP = [0, 1, 0];

export function rng(seed = 1) {
  let s = (seed * 2654435761) >>> 0 || 7;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (a, b) => a + (b - a) * f();
  f.s = (a = 1) => (f() * 2 - 1) * a;
  f.i = (n) => Math.floor(f() * n);
  f.pick = (a) => a[Math.floor(f() * a.length)];
  f.at = (v) => (v === undefined ? s : (s = v >>> 0)); //
  return f;
}
/*                               */
export function keyOf(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return h >>> 0;
}
export function hash1(i) {
  let x = Math.imul(i | 0, 0x27d4eb2d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  return x / 4294967296;
}
export function noise1(x) {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return lerp(hash1(i), hash1(i + 1), u);
}

//
export class Site {
  constructor(terrain) {
    this.T = terrain;
    this.cache = new Map();
  }
  /*                                     */
  F(s) {
    const k = Math.round(s * 1000);
    let f = this.cache.get(k);
    if (!f) {
      const T = trackTangent(s),
        h = Math.hypot(T[0], T[2]),
        H = [T[0] / h, 0, T[2] / h];
      f = { p: trackPos(s), T, H, R: [-H[2], 0, H[0]], U: UP, s };
      if (this.cache.size > 30000) this.cache.clear();
      this.cache.set(k, f);
    }
    return f;
  }
  rail(s) {
    return trackPos(s)[1];
  }
  /*                                                                          */
  P(s, l, dy) {
    const f = this.F(s);
    return [f.p[0] + f.R[0] * l, f.p[1] + dy, f.p[2] + f.R[2] * l];
  }
  Y(s, l, y) {
    const f = this.F(s);
    return [f.p[0] + f.R[0] * l, y, f.p[2] + f.R[2] * l];
  }
  g(s, l) {
    const f = this.F(s);
    return this.T.heightAt(f.p[0] + f.R[0] * l, f.p[2] + f.R[2] * l);
  }
  gh(x, z) {
    return this.T.heightAt(x, z);
  }
  surf(x, z) {
    return (this.T.surfaceAt || this.T.heightAt).call(this.T, x, z);
  }
  gLow(x, z) {
    const g = this.gh(x, z);
    let m = Infinity;
    for (const [a, b] of [
      [0.8, 0],
      [-0.8, 0],
      [0, 0.8],
      [0, -0.8],
    ])
      m = Math.min(m, this.gh(x + a, z + b));
    return Math.max(g - 1.5, m);
  }
  mask(x, z) {
    const c = this.T.coverAt ? this.T.coverAt(x, z) || {} : {};
    return {
      rock: this.T.rockAt?.(x, z) ?? c.rock ?? 0,
      soil: c.soil ?? 0.5,
      wet: c.wet ?? 0,
      gully: this.T.gullyAt?.(x, z) ?? 0,
    };
  }
  stream(x, z) {
    const w = this.water(x, z);
    if (Number.isFinite(w)) return { water: w, off: 0, half: 6 };
    if (!LAY.riverGuideY) return { water: -1e4, off: 1e4, half: 0 };
    return { water: LAY.riverGuideY(z), off: Math.abs(x - LAY.riverGuideX(z)), half: LAY.riverGuideHalfWidth(z) };
  }
  water(x, z) {
    const w = this.T.waterAt ? this.T.waterAt(x, z) : null;
    return w === null || w === undefined ? -Infinity : typeof w === 'number' ? w : w.y;
  }
}

//
export const MAT = {
  WOOD: 0,
  IRON: 1,
  RAIL: 2,
  BALLAST: 3,
  STONE: 4,
  MASONRY: 5,
  SOIL: 6,
  WATER: 7,
  ROCK: 8,
  GLASS: 9,
  DARK: 10,
  BORE: 11,
  PAINT: 12,
  CLAD: 13,
  PANE: 14,
  HOLE: 15,
  MOUTH: 16,
};
//
export const SHAPE = {
  BOX: 0,
  ROD: 1,
  BOLT: 2,
  NUT: 3,
  ROCK: 4,
  BARREL: 5,
  BUCKET: 6,
  BLOCK: 7,
  SPIKE: 8,
  TIE: 9,
  INSUL: 10,
  LUMP: 11,
  CASTING: 12,
  PEBBLE: 13,
  CHUNK: 14,
  HBOLT: 15,
};
//
export const CL = { MAIN: 0, MID: 1, DETAIL: 2, TINY: 3, FARONLY: 4, NEAR: 5 };

/*                              */
export class Mesh {
  constructor() {
    this.v = [];
    this.i = [];
    this.n = 0;
  }
  //
  vert(p, n, u, v, a, b) {
    this.v.push(p[0], p[1], p[2], u, n[0], n[1], n[2], v, a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3] ?? -1e4);
    return this.n++;
  }
  tri(a, b, c) {
    this.i.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d);
  }
  /*                         */
  face(P, N, UV, A, B) {
    let n = cross(sub(P[1], P[0]), sub(P[2], P[0]));
    if (len(n) < 1e-10 && P[3]) n = cross(sub(P[2], P[0]), sub(P[3], P[0]));
    n = nrm(n);
    let flip = false;
    if (N && dot(n, N) < 0) {
      flip = true;
      n = mul(n, -1);
    }
    const ids = P.map((p, k) => this.vert(p, n, UV[k][0], UV[k][1], A[k]?.length ? A[k] : A, B[k]?.length ? B[k] : B));
    for (let k = 1; k + 1 < ids.length; k++)
      flip ? this.tri(ids[0], ids[k + 1], ids[k]) : this.tri(ids[0], ids[k], ids[k + 1]);
  }
}

export class Works {
  constructor(site, seed = 1890) {
    this.site = site;
    this.R = rng(seed);
    this.parts = [];
    this.meshes = new Map();
    this.wires = [];
    this.dust = [];
    this.solids = [];
    this.porous = [];
    this.solidsBoxes = []; //
    this.flex = null; //
    this.marks = [];
    this.foot = [];
    this.anchors = {};
  }
  /*                     */
  mesh(key, lod = 0, shadow = true) {
    const k = key + ':' + lod;
    let m = this.meshes.get(k);
    if (!m) {
      m = new Mesh();
      m.key = key;
      m.lod = lod;
      m.shadow = shadow;
      this.meshes.set(k, m);
    }
    return m;
  }
  part(shape, mat, o, ax, ay, L, hy, hz, opt = {}) {
    const p = {
      shape,
      mat,
      o,
      ax,
      ay: nrm(mad(ay, ax, -dot(ay, ax))),
      L,
      hy,
      hz,
      cut: [0, 0, 0, 0],
      cl: CL.MAIN,
      seed: this.R(),
      age: 0.6,
      creo: 0,
      wet: 0,
      soot: 0,
      wear: 0.5,
      warp: 0,
      ao: 1,
      flex: this.flex,
      expo: -1,
      ...opt,
    };
    p.az = cross(p.ax, p.ay);
    p.c = mad(o, ax, L / 2);
    if (p.s === undefined) p.s = this.sAt(p.c);
    this.parts.push(p);
    return p;
  }
  sAt(c) {
    if (!this._lut) {
      const a = trackPos(SPAN.sStart),
        b = trackPos(SPAN.sEnd);
      this._lut = { a, d: nrm([b[0] - a[0], 0, b[2] - a[2]]) };
    }
    const { a, d } = this._lut;
    return SPAN.sStart + (c[0] - a[0]) * d[0] + (c[2] - a[2]) * d[2];
  }
  /*                                                                                   */
  beam(a, b, w, d, hint = UP, opt = {}) {
    const v = sub(b, a),
      L = len(v);
    if (L < 1e-3) return null;
    const ax = mul(v, 1 / L);
    if (Math.abs(dot(ax, hint)) > 0.98) hint = Math.abs(ax[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
    const p = this.part(opt.shape ?? SHAPE.BOX, opt.mat ?? MAT.WOOD, a, ax, hint, L, w / 2, d / 2, opt);
    if (opt.cut0) this.cut(p, 0, opt.cut0);
    if (opt.cut1) this.cut(p, 1, opt.cut1);
    return p;
  }
  /*                                                                          */
  cut(p, k, n) {
    const da = dot(n, p.ax);
    if (Math.abs(da) < 0.3) return;
    p.cut[k * 2] = clamp(-dot(n, p.ay) / da, -2.5, 2.5);
    p.cut[k * 2 + 1] = clamp(-dot(n, p.az) / da, -2.5, 2.5);
  }
  rod(a, b, r, opt = {}) {
    return this.beam(a, b, r * 2, r * 2, UP, { shape: SHAPE.ROD, mat: MAT.IRON, ...opt });
  }
  /*                                                                                          */
  bolt(c, n, host = null, r = 0.045, opt = {}) {
    const h = Math.abs(n[1]) < 0.9 ? UP : [1, 0, 0];
    const p = this.part(opt.shape ?? SHAPE.BOLT, MAT.IRON, c, n, h, r, r, r, {
      cl: CL.TINY,
      s: host?.s ?? this.sAt(c),
      host,
      ...opt,
    });
    if (host) {
      const q = sub(c, host.o);
      (host.bolts ||= []).push([dot(q, host.ax), dot(q, host.ay), dot(q, host.az), dot(n, host.ay), dot(n, host.az)]);
    }
    return p;
  }
}
export const SPAN = TRESTLE;
