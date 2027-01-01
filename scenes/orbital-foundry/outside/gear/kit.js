//
import { Builder, bakeAO } from '../../stage/geo.js';
import * as C from '../../models/core.js';
import { K, F, fields } from './surf.js';
import { frameWord, ZONE, FACE0 } from './wear.js';
export const {
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  dist,
  mix,
  clamp,
  smooth,
  TAU,
  spline,
  fillet,
  circle,
  rrect,
  superellipse,
  offset2,
  xf2,
  perp,
  rng,
} = C;
export const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1],
  D2R = Math.PI / 180,
  H = Math.PI / 2;

//
export const WHITE = 0.75;
const W = [0.75, 0.738, 0.712];
export const MATS = {
  //
  cloth: F(K.CLOTH, W, 0.82, 0, { w: 0.45, mode: 1 }),
  cloth2: F(K.CLOTH, [0.73, 0.715, 0.685], 0.84, 0, { w: 0.5, mode: 1 }),
  cloth3: F(K.CLOTH, [0.765, 0.758, 0.74], 0.8, 0, { w: 0.4, mode: 1 }),
  clothS: F(K.CLOTH, W, 0.82, 0, { w: 0.3, x: [0.5, 0.3] }),
  clothW: F(K.CLOTH, [0.745, 0.732, 0.705], 0.85, 0, { w: 0.5, x: [1, 0.6] }),
  hood: F(K.CLOTH, [0.75, 0.74, 0.72], 0.85, 0, { w: 0.35, mode: 1, x: [0.55, 0.5] }),
  flap: F(K.CLOTH, W, 0.82, 0, { w: 0.4, mode: 5, x: [0.5, 0.2] }),
  //
  bind: F(K.CLOTH, [0.74, 0.728, 0.7], 0.8, 0, { w: 0.4, mode: 6, x: [0.004, 0.004] }),
  bindH: F(K.CLOTH, [0.74, 0.728, 0.7], 0.8, 0, { w: 0.35, mode: 6, x: [0.005, 0.006, 1] }),
  lining: F(K.CLOTH, [0.3, 0.295, 0.285], 0.9, 0, { w: 0.1, mode: 7 }),
  clothG: F(K.CLOTH, [0.62, 0.61, 0.59], 0.85, 0, { w: 0.3, x: [0.6, 0.5] }),
  quilt: F(K.QUILT, [0.75, 0.74, 0.71], 0.8, 0, { w: 0.2, x: [0.6, 0.4, 0.028] }),
  red: F(K.WEB, [0.46, 0.032, 0.026], 0.8, 0, { w: 0.2 }),
  web: F(K.WEB, [0.72, 0.7, 0.64], 0.85, 0, { w: 0.4 }),
  webT: F(K.WEB, [0.68, 0.62, 0.5], 0.85, 0, { w: 0.4 }),
  velcro: F(K.WEB, [0.64, 0.645, 0.71], 0.95, 0, { w: 0.3, mode: 1 }),
  shell: F(K.SHELL, [0.74, 0.73, 0.705], 0.38, 0, { w: 0.5, mode: 1 }),
  shellG: F(K.SHELL, [0.62, 0.62, 0.605], 0.45, 0, { w: 0.5 }),
  shade: F(K.SHELL, [0.7, 0.7, 0.68], 0.5, 0, { w: 0.3 }),
  paint: F(K.SHELL, [0.7, 0.685, 0.64], 0.5, 0, { w: 0.6 }),
  paint2: F(K.SHELL, [0.66, 0.655, 0.63], 0.5, 0, { w: 0.6 }),
  grey: F(K.SHELL, [0.25, 0.25, 0.25], 0.5, 0, { w: 0.4 }),
  black: F(K.SHELL, [0.03, 0.03, 0.032], 0.55, 0, { w: 0.3 }),
  void: F(K.RUBBER, [0.012, 0.012, 0.013], 0.9, 0, { w: 0 }),
  rubber: F(K.RUBBER, [0.035, 0.035, 0.037], 0.7, 0, { w: 0.2 }),
  grip: F(K.RUBBER, [0.05, 0.05, 0.05], 0.7, 0, { w: 0.5, x: [0.008] }),
  gloss: F(K.SHELL, [0.035, 0.035, 0.038], 0.3, 0, { w: 0.6, mode: 2 }),
  satin: F(K.METAL, [0.7, 0.69, 0.67], 0.38, 1, { w: 0.6 }),
  slots: F(K.KNURL, [0.7, 0.69, 0.67], 0.36, 1, {
    w: 0.7,
    mode: 4,
    x: [+((2 * Math.PI * 0.037) / 12).toFixed(5), 0.012],
  }),
  slots2: F(K.KNURL, [0.7, 0.69, 0.67], 0.36, 1, {
    w: 0.7,
    mode: 4,
    x: [+((2 * Math.PI * 0.035) / 16).toFixed(5), 0.01],
  }),
  yellow: F(K.SHELL, [0.75, 0.52, 0.04], 0.45, 0, { w: 0.4 }),
  redP: F(K.SHELL, [0.55, 0.04, 0.03], 0.45, 0, { w: 0.4 }),
  orange: F(K.SHELL, [0.75, 0.25, 0.03], 0.45, 0, { w: 0.4 }),
  blueP: F(K.SHELL, [0.05, 0.18, 0.5], 0.45, 0, { w: 0.4 }),
  alu: F(K.METAL, [0.8, 0.8, 0.8], 0.34, 1, { w: 0.4 }),
  aluS: F(K.METAL, [0.66, 0.66, 0.65], 0.45, 0.8, { w: 0.4 }),
  anod: F(K.METAL, [0.42, 0.42, 0.43], 0.42, 1, { w: 0.6 }),
  gun: F(K.METAL, [0.16, 0.16, 0.17], 0.4, 1, { w: 0.6 }),
  steel: F(K.METAL, [0.62, 0.62, 0.63], 0.25, 1, { w: 0.3 }),
  gold: F(K.METAL, [0.85, 0.62, 0.28], 0.35, 1, { w: 0.4 }),
  olive: F(K.METAL, [0.42, 0.42, 0.25], 0.4, 0.8, { w: 0.5 }),
  blue: F(K.METAL, [0.12, 0.25, 0.6], 0.35, 1, { w: 0.5 }),
  redM: F(K.METAL, [0.6, 0.08, 0.06], 0.35, 1, { w: 0.5 }),
  knurl: F(K.KNURL, [0.7, 0.7, 0.7], 0.38, 1, { w: 0.4, x: [0.004] }),
  flute: F(K.KNURL, [0.6, 0.6, 0.6], 0.4, 1, { w: 0.4, mode: 1, x: [0.006] }),
  fluteD: F(K.KNURL, [0.12, 0.12, 0.12], 0.45, 0.6, { w: 0.4, mode: 1, x: [0.006] }),
  turned: F(K.KNURL, [0.7, 0.7, 0.7], 0.35, 1, { w: 0.3, mode: 2, x: [0.004] }),
  perf: F(K.METAL, [0.7, 0.7, 0.68], 0.45, 0.3, { w: 0.4, mode: 3, x: [0.022, 0.005] }),
  grille: F(K.GRILLE, [0.3, 0.3, 0.3], 0.5, 0.5, { x: [0.006] }),
  mesh: F(K.GRILLE, [0.2, 0.2, 0.2], 0.5, 0.5, { mode: 1, x: [0.005] }),
  lens: F(K.LENS, [0.35, 0.25, 0.6], 0.06, 0),
  mirror: F(K.LENS, [0.9, 0.9, 0.9], 0.06, 0),
  lamp: F(K.LAMP, [1.0, 0.95, 0.88], 0.15, 0, { e: 7 }),
  lampOff: F(K.LENS, [0.8, 0.8, 0.78], 0.1, 0),
  led: F(K.LAMP, [0.3, 1.0, 0.2], 0.2, 0, { e: 2.5 }),
  ledR: F(K.LAMP, [1.0, 0.1, 0.05], 0.2, 0, { e: 2.5 }),
  ledA: F(K.LAMP, [1.0, 0.6, 0.1], 0.2, 0, { e: 2.5 }),
  screen: F(K.SCREEN, [0.45, 1.0, 0.6], 0.1, 0, { x: [1.2] }),
  screenA: F(K.SCREEN, [1.0, 0.7, 0.3], 0.1, 0, { x: [1.2] }),
  cord: F(K.WEB, [0.72, 0.7, 0.65], 0.8, 0, { w: 0.2 }),
  braid: F(K.WEB, [0.74, 0.725, 0.69], 0.85, 0, { w: 0.3, mode: 2, x: [0.006] }),
  //
  frameD: F(K.METAL, [0.36, 0.355, 0.345], 0.42, 0.75, { w: 0.6 }),
  frameL: F(K.METAL, [0.62, 0.6, 0.56], 0.42, 0.75, { w: 0.5 }),
  webG: F(K.WEB, [0.45, 0.44, 0.42], 0.85, 0, { w: 0.3 }),
  page: F(K.SHELL, [0.78, 0.77, 0.73], 0.5, 0, { w: 0.1 }),
  page2: F(K.SHELL, [0.7, 0.69, 0.65], 0.5, 0, { w: 0.1 }),
  chrome: F(K.LENS, [0.9, 0.92, 0.95], 0.05, 0, { mode: 1 }),
  decal: F(K.DECAL, W, 0.8, 0, { w: 0.2 }),
  decalT: F(K.DECAL, [0.68, 0.62, 0.5], 0.85, 0, { w: 0.2 }),
  decalH: F(K.DECAL, [0.7, 0.685, 0.64], 0.5, 0, { w: 0.2 }),
};
export const DECAL = {
  flag: 0,
  emblem: 1,
  patch: 2,
  label: 3,
  warn: 4,
  gauge: 5,
  scale: 6,
  velcro: 7,
  target: 8,
  check: 9,
  dial: 10,
  tag: 12,
  boxx: 13,
};

//
const hash = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const L = (a, b, t) => a + (b - a) * t,
    q = (a, b, c) => hash(i + a, j + b, k + c);
  return (
    L(
      L(L(q(0, 0, 0), q(1, 0, 0), u), L(q(0, 1, 0), q(1, 1, 0), u), v),
      L(L(q(0, 0, 1), q(1, 0, 1), u), L(q(0, 1, 1), q(1, 1, 1), u), v),
      w,
    ) *
      2 -
    1
  );
}
/*                                                            */
export function creases(p, s = 14) {
  const [x, y, z] = p,
    w = noise(x * s * 0.4, y * s * 0.4, z * s * 0.4) * 1.5;
  const a = 1 - Math.abs(noise(x * s + w, y * s * 1.8, z * s));
  const b = 1 - Math.abs(noise(x * s * 2.1 + 7, y * s * 1.3 + w, z * s * 2.3));
  return (a * a * 0.65 + b * b * 0.35) * 1.4 - 0.5 + noise(x * s * 0.5 + 3, y * s * 0.5, z * s * 0.5) * 0.7;
}

/* 
                                                                                        
                                                                                                         
 */
export function folds(list) {
  const F = list.map(([a, b, w, h]) => {
    const d = sub(b, a),
      l2 = dot(d, d);
    return { a, d, l2, w, h };
  });
  return (p) => {
    let s = 0;
    for (const f of F) {
      const q = sub(p, f.a),
        t = dot(q, f.d) / f.l2;
      if (t <= 0 || t >= 1) continue;
      const r = madd(q, f.d, -t),
        dist_ = Math.hypot(r[0], r[1], r[2]) / (f.w * (0.7 + 0.6 * t));
      if (dist_ > 3.2) continue;
      const env = smooth(0, 0.18, t) * (1 - smooth(0.35, 1, t));
      s += f.h * env * (Math.exp(-dist_ * dist_ * 1.6) - 0.35 * Math.exp(-((dist_ - 1.7) ** 2) * 2.5));
    }
    return s;
  };
}

//
const FONT = {
  0: '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0',
  1: '1,5 2,6 2,0|1,0 3,0',
  2: '0,5 1,6 3,6 4,5 4,4 0,0 4,0',
  3: '0,6 4,6 2,3.5 3,3.5 4,2.5 4,1 3,0 1,0 0,1',
  4: '3,0 3,6 0,2 4,2',
  5: '4,6 0,6 0,3.5 3,3.5 4,2.5 4,1 3,0 0,0',
  6: '3.5,6 1,6 0,5 0,1 1,0 3,0 4,1 4,2.5 3,3.5 0,3.5',
  7: '0,6 4,6 1.5,0',
  8: '1,3.3 0,4 0,5 1,6 3,6 4,5 4,4 3,3.3 1,3.3 0,2.5 0,1 1,0 3,0 4,1 4,2.5 3,3.3',
  9: '0.5,0 3,0 4,1 4,5 3,6 1,6 0,5 0,3.5 1,2.5 4,2.5',
  A: '0,0 0,4 2,6 4,4 4,0|0,2.5 4,2.5',
  B: '0,0 0,6 3,6 4,5 4,4 3,3 0,3|3,3 4,2 4,1 3,0 0,0',
  C: '4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1',
  D: '0,0 0,6 2.5,6 4,4.5 4,1.5 2.5,0 0,0',
  E: '4,6 0,6 0,0 4,0|0,3 3,3',
  F: '4,6 0,6 0,0|0,3 3,3',
  G: '4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1 4,3 2,3',
  H: '0,0 0,6|4,0 4,6|0,3 4,3',
  I: '2,0 2,6|1,0 3,0|1,6 3,6',
  K: '0,0 0,6|4,6 0,2.5|1.5,3.8 4,0',
  L: '0,6 0,0 4,0',
  M: '0,0 0,6 2,3 4,6 4,0',
  N: '0,0 0,6 4,0 4,6',
  O: '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0',
  P: '0,0 0,6 3,6 4,5 4,3.5 3,2.5 0,2.5',
  R: '0,0 0,6 3,6 4,5 4,3.5 3,2.5 0,2.5|2,2.5 4,0',
  S: '4,5 3,6 1,6 0,5 0,4 1,3 3,3 4,2 4,1 3,0 1,0 0,1',
  T: '0,6 4,6|2,6 2,0',
  U: '0,6 0,1 1,0 3,0 4,1 4,6',
  V: '0,6 2,0 4,6',
  W: '0,6 1,0 2,4 3,0 4,6',
  X: '0,0 4,6|0,6 4,0',
  Y: '0,6 2,3 4,6|2,3 2,0',
  '-': '0.5,3 3.5,3',
};

export class Kit {
  constructor(name, lod = 0, seed = 1) {
    this.b = new Builder(name, { lod, seed, size: 1, minFeature: 0 });
    this.lod = lod;
    this.fine = lod === 0;
    this.mid = lod < 2;
    this.r = rng(seed * 31 + 7);
    this.mats = { ...MATS };
    this.attach = {};
    this.lights = [];
    this.m('shell');
  }
  n(a, min = 4) {
    return Math.max(min, Math.round(a * [1, 0.6, 0.4][this.lod]));
  }
  def(name, f) {
    this.mats[name] = f;
    return name;
  }
  /*                                                                                                 */
  zone(name, variant = 0) {
    this.frame = frameWord(this.b.m, ZONE[name], variant);
    return !!this.frame;
  }
  m(name) {
    if (!this.mats[name]) throw new Error('gear: no finish ' + name);
    this.b.mat('paint-grey', { name, keep: true });
    this.cur = name;
    return this;
  }
  //
  at(p, fn) {
    this.b.at(p, fn);
    return this;
  }
  /*                                                 */
  on(p, y, fn, z = Z) {
    this.b.on(p, y, fn, Math.abs(dot(norm(y), norm(z))) > 0.99 ? (Math.abs(y[0]) < 0.9 ? X : Y) : z);
    return this;
  }
  /*                                                    */
  face(p, n, fn, up = Y) {
    n = norm(n);
    const y = perp(n, Math.abs(dot(n, norm(up))) > 0.99 ? (Math.abs(n[2]) < 0.9 ? [0, 0, -1] : Y) : up),
      x = cross(y, n);
    return this.basis(p, x, y, n, fn);
  }
  basis(o, x, y, z, fn) {
    this.b.with(() => {
      this.b.transform([...x, 0, ...y, 0, ...z, 0, ...o, 1]);
      fn();
    });
    return this;
  }
  rot(axis, deg, fn) {
    this.b.with(() => {
      this.b.turn(axis, deg * D2R);
      fn();
    });
    return this;
  }
  mirror(fn) {
    fn(1);
    this.b.with(() => {
      this.b.scale(-1, 1, 1);
      fn(-1);
    });
    return this;
  }
  radial(n, fn, a0 = 0) {
    for (let i = 0; i < n; i++)
      this.b.with(() => {
        this.b.turn(Y, a0 + (i / n) * TAU);
        fn(i);
      });
    return this;
  }
  point(name, at, dir = Z, up = Y, o = {}) {
    this.attach[name] = { at: this.b.W(at), dir: this.b.D(dir), up: this.b.D(perp(norm(dir), up)), ...o };
    return this;
  }
  //
  box(m, c, s, r) {
    this.m(m);
    const mn = Math.min(...s);
    this.b.box(c, s, r ?? Math.min(0.004, mn * 0.2), { nb: (r ?? 0) > 0.008 ? 3 : 1 });
    return this;
  }
  /*                      */
  lathe(m, prof, n = 24, o = {}) {
    this.m(m);
    this.b.lathe(prof, { n, ...o });
    return this;
  }
  cyl(m, r, y0, y1, n = 20, bev) {
    this.m(m);
    const b = bev ?? Math.min(r * 0.12, (y1 - y0) * 0.25, 0.003);
    this.b.lathe(
      this.lod || b <= 0
        ? [
            [0, y0],
            [r, y0],
            [r, y1],
            [0, y1],
          ]
        : [
            [0, y0],
            [r - b, y0],
            [r, y0 + b],
            [r, y1 - b],
            [r - b, y1],
            [0, y1],
          ],
      { n, crease: 0.5 },
    );
    return this;
  }
  ring(m, ri, ro, y0, y1, n = 32, bev) {
    this.m(m);
    const b = this.lod ? 0 : (bev ?? Math.min((ro - ri) * 0.25, (y1 - y0) * 0.25, 0.002));
    this.b.lathe(
      b
        ? [
            [ri, y0],
            [ro - b, y0],
            [ro, y0 + b],
            [ro, y1 - b],
            [ro - b, y1],
            [ri, y1],
            [ri, y0],
          ]
        : [
            [ri, y0],
            [ro, y0],
            [ro, y1],
            [ri, y1],
            [ri, y0],
          ],
      { n, crease: 0.5 },
    );
    return this;
  }
  /*                                 */
  post(m, p, d, r, h, n = 16, bev) {
    return this.on(p, d, () => this.cyl(m, r, 0, h, n, bev));
  }
  rod(m, a, b, r, n = 10, r1 = r) {
    this.m(m);
    this.b.rod(a, b, r, r1, { n });
    return this;
  }
  tube(m, pts, r, n = 8, o = {}) {
    this.m(m);
    this.b.tube(pts, r, { n, ...o });
    return this;
  }
  /*                            */
  pipe(m, pts, r, bend = r * 3, n = 8) {
    this.m(m);
    this.b.tube(fillet(pts, bend, this.fine ? 4 : 2), r, { n, smooth: false });
    return this;
  }
  bar(m, a, b, w, h, up = Y) {
    this.m(m);
    this.b.sweep([a, b], C.PROFILE.chamfer(w, h, Math.min(w, h) * 0.18), { up, crease: 0.5 });
    return this;
  }
  strap(m, pts, w, t = 0.003, up = Y, o = {}) {
    this.m(m);
    this.b.sweep(
      pts,
      [
        [w / 2, -t / 2],
        [w / 2, t / 2],
        [-w / 2, t / 2],
        [-w / 2, -t / 2],
      ],
      { up, smooth: pts.length > 2 ? 4 : false, crease: 0.5, ...o },
    );
    return this;
  }
  /*                                */
  ext(m, O, z0, z1, b = 0.002, o = {}) {
    this.m(m);
    this.b.extrude(O, z0, z1, { b, ...o });
    return this;
  }
  /*                                                  */
  side(m, O, x0, x1, b = 0.002, o = {}) {
    return this.basis([0, 0, 0], [0, 0, 1], Y, [-1, 0, 0], () => this.ext(m, O, -x1, -x0, b, o));
  }
  /*                                                 */
  plan(m, O, y0, y1, b = 0.002, o = {}) {
    return this.basis([0, 0, 0], X, [0, 0, -1], Y, () =>
      this.ext(
        m,
        O.map(([x, z]) => [x, -z]),
        y0,
        y1,
        b,
        o,
      ),
    );
  }
  rr(w, h, r, n = 3) {
    return rrect(w, h, r, this.fine ? n : 1);
  }
  poly(P, r, n = 3) {
    return fillet(P, r, this.fine ? n : 1, true);
  }
  sph(m, c, r, n = 16, sy = 1) {
    this.m(m);
    this.b.sphere(c, r, { n, sy });
    return this;
  }
  torus(m, R, r, y = 0, n = 32, k = 8) {
    this.m(m);
    this.b.torus(R, r, { y, n, k });
    return this;
  }
  loft(m, R, o = {}) {
    this.m(m);
    this.b.loft(R, { crease: 1.0, ...o });
    return this;
  }
  skin(m, G, o = {}) {
    this.m(m);
    this.b.skin(G, { crease: 1.2, ...o });
    return this;
  }
  shellG(m, G, t, o = {}) {
    this.m(m);
    this.b.shell(G, t, { crease: 1.2, ...o });
    return this;
  }
  grid(f, nu, nv, wrap = false) {
    const G = [];
    for (let j = 0; j <= nv; j++) {
      const r = [];
      for (let i = 0; i < (wrap ? nu : nu + 1); i++) r.push(f(i / nu, j / nv));
      G.push(r);
    }
    return G;
  }
  /*                                                                                */
  soft(m, c, s, r, o = {}) {
    const h = s.map((v) => v / 2);
    r = Math.min(r, ...h.map((v) => v * 0.98));
    const step = (o.step || 0.025) * [1, 1.8, 3.5][this.lod],
      amp = o.amp ?? 0.004,
      bul = o.bulge ?? 0.006,
      seed = o.seed ?? this.r() * 10,
      fs = o.fs || 16;
    const inner = h.map((v) => v - r);
    const smp = (ax) => {
      const L = inner[ax],
        k = Math.max(1, Math.round((2 * L) / step)),
        e = this.lod ? 1 : 2,
        out = [];
      for (let i = e; i >= 1; i--) out.push(-L - r * Math.tan(((i / e) * Math.PI) / 4));
      for (let i = 0; i <= k; i++) out.push(-L + (2 * L * i) / k);
      for (let i = 1; i <= e; i++) out.push(L + r * Math.tan(((i / e) * Math.PI) / 4));
      return out;
    };
    const S = [0, 1, 2].map(smp);
    const P = (q) => {
      const k = q.map((v, j) => clamp(v, -inner[j], inner[j])),
        n = norm(sub(q, k));
      let p = madd(k, n, r);
      let w = 1;
      for (let j = 0; j < 3; j++) if (Math.abs(n[j]) < 0.99) w *= Math.max(0, 1 - (q[j] / h[j]) ** 2);
      const wp = add(add(p, c), [seed, seed * 0.7, 0]);
      let d = bul * w + (this.lod > 1 ? 0 : amp * creases(wp, fs));
      if (o.warp) d += o.warp(p, n);
      return add(c, madd(p, n, d));
    };
    this.m(m);
    this.b._part(2, [0, 0]);
    for (let ax = 0; ax < 3; ax++)
      for (const sg of [1, -1]) {
        if (o.skip && o.skip.includes((sg > 0 ? '+' : '-') + 'xyz'[ax])) continue;
        let ia = (ax + 1) % 3,
          ib = (ax + 2) % 3;
        if (sg < 0) [ia, ib] = [ib, ia];
        const G = S[ib].map((t) =>
          S[ia].map((u) => {
            const q = [0, 0, 0];
            q[ax] = sg * h[ax];
            q[ia] = u;
            q[ib] = t;
            return P(q);
          }),
        );
        //
        const inset = o.inset ?? Math.min(r * 0.75, 0.016),
          A = h[ia] - r * 0.215,
          Bh = h[ib] - r * 0.215;
        this.sewn(
          () => this.b.skin(G, { merge: true, crease: 1.4 }),
          (p) => Math.max(0, Math.min(A - Math.abs(p[ia] - c[ia]), Bh - Math.abs(p[ib] - c[ib])) - inset),
        );
      }
    return this;
  }
  /*                                                                                                            */
  sewn(fn, d) {
    const b = this.b,
      v0 = b.E.length,
      m = b.m;
    fn();
    const ax = [0, 1, 2].map((i) => {
      const a = [m[i * 3], m[i * 3 + 1], m[i * 3 + 2]];
      return mul(a, 1 / (dot(a, a) || 1));
    });
    for (let v = v0; v < b.E.length; v++) {
      const q = [b.P[v * 3] - m[9], b.P[v * 3 + 1] - m[10], b.P[v * 3 + 2] - m[11]];
      b.E[v] = Math.min(1, d([dot(q, ax[0]), dot(q, ax[1]), dot(q, ax[2])]));
    }
    return this;
  }
  /*                                                                                        */
  drape(m, at, w, h, t = 0.003, o = {}) {
    const n = (L) => {
      const e = Math.min(o.edge || 0.012, L / 4),
        k = Math.max(1, Math.round((L - 2 * e) / (o.step || (this.fine ? 0.02 : 0.04))));
      return [0, ...Array.from({ length: k + 1 }, (_, i) => (e + ((L - 2 * e) * i) / k) / L), 1];
    };
    const U = n(w),
      V = n(h),
      ed_ = (u, v) => Math.max(0, Math.min(Math.min(u, 1 - u) * w, Math.min(v, 1 - v) * h));
    const G = V.map((v) =>
      U.map((u) => {
        const e = ed_(u, v);
        return at(u, v, e > 1e-6 ? t * (o.lift ? o.lift(u, v) : 1) : -0.001);
      }),
    );
    const b = this.b,
      v0 = b.E.length;
    this.skin(m, G, { crease: 1.4, ...(o.away ? { away: o.away } : {}), ...(o.flip ? { flip: true } : {}) });
    //
    const key = (p) => p.map((x) => Math.round(x * 2e4)).join(),
      D = new Map();
    V.forEach((v, j) => U.forEach((u, i) => D.set(key(b.W(G[j][i])), ed_(u, v))));
    for (let v = v0; v < b.E.length; v++) b.E[v] = D.get(key([b.P[v * 3], b.P[v * 3 + 1], b.P[v * 3 + 2]])) ?? 1;
    return this;
  }
  /*                                          */
  flap(m, c, w, h, t = 0.003, o) {
    return this.drape(m, (u, v, l) => [c[0] + (u - 0.5) * w, c[1] + (v - 0.5) * h, c[2] + l], w, h, t, o);
  }
  /*                                                                                                                       */
  pod(m, c, s, o = {}) {
    const h = s.map((v) => v / 2),
      e = o.e ?? 0.6,
      ez = o.ez ?? 0.6,
      n = this.n(o.n || 24, 8),
      rows = this.n(o.rows || 14, 6),
      amp = o.amp ?? 0.001;
    const sp = (v, q) => Math.sign(v) * Math.abs(v) ** q,
      R = [];
    for (let j = 0; j <= rows; j++) {
      const a = (j / rows - 0.5) * Math.PI * 0.995,
        z = sp(Math.sin(a), ez),
        k = sp(Math.cos(a), ez) * (1 - (o.taper || 0) * smooth(0.3, -1, z));
      const ring = [];
      for (let i = 0; i < n; i++) {
        const b = (i / n) * TAU,
          cx = sp(Math.cos(b), e),
          cy = sp(Math.sin(b), e);
        let p = [c[0] + cx * h[0] * k, c[1] + cy * h[1] * k, c[2] + z * h[2]];
        if (o.warp) p = o.warp(p, z);
        if (amp && this.mid) {
          const d = amp * creases(p, 26);
          p = [p[0] + cx * d, p[1] + cy * d, p[2]];
        }
        ring.push(p);
      }
      R.push(ring);
    }
    return this.loft(m, R, { crease: 1.4, noEdge: true });
  }
  /*                                                   */
  patch(m, f, nu, nv, uvf) {
    this.m(m);
    const b = this.b;
    b._part(2, [0, 0]);
    const base = b.ID.length;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv,
          { p, n } = f(u, v),
          t = uvf(u, v);
        b._v(p, n, t[0], t[1]);
      }
    const w = nu + 1,
      A = f(0.5, 0.5),
      du = sub(f(0.5 + 0.5 / nu, 0.5).p, A.p),
      dv = sub(f(0.5, 0.5 + 0.5 / nv).p, A.p),
      fl = dot(cross(du, dv), A.n) < 0;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * w + i,
          c = a + w + 1;
        if (fl) {
          b._t(a, c, a + 1);
          b._t(a, a + w, c);
        } else {
          b._t(a, a + 1, c);
          b._t(a, c, a + w);
        }
      }
    return this;
  }
  /*                                    */
  decal(kind, p, n, w, h, up = Y, m = 'decal') {
    if (this.lod > 1 && w < 0.06) return this;
    const id = DECAL[kind] ?? kind;
    return this.face(
      madd(p, norm(n), 0.0008),
      n,
      () =>
        this.patch(
          m,
          (u, v) => ({ p: [(u - 0.5) * w, (v - 0.5) * h, 0], n: Z }),
          1,
          1,
          (u, v) => [id * 2 + 0.001 + u * 0.998, v],
        ),
      up,
    );
  }
  /*                                                                          */
  disc(m, p, n, r, seg = 16, dome = 0) {
    this.m(m);
    seg = this.n(seg, 8);
    return this.face(p, n, () => {
      const b = this.b;
      b._part(2, [0, 0]);
      const c0 = b._v([0, 0, dome], Z, 0, 0),
        rings = dome ? 3 : 1;
      let prev = null;
      for (let k = 1; k <= rings; k++) {
        const t = k / rings,
          base = b.ID.length;
        for (let i = 0; i < seg; i++) {
          const a = (i / seg) * TAU,
            x = Math.cos(a) * t,
            y = Math.sin(a) * t;
          b._v([x * r, y * r, dome * (1 - t * t)], norm([(x * 2 * dome) / r, (y * 2 * dome) / r, 1]), x, y);
        }
        for (let i = 0; i < seg; i++) {
          const i1 = (i + 1) % seg;
          if (prev === null) b._t(c0, base + i, base + i1);
          else {
            b._t(prev + i, base + i, base + i1);
            b._t(prev + i, base + i1, prev + i1);
          }
        }
        prev = base;
      }
    });
  }
  quad(m, p, n, w, h, up = Y, uv = [0, 0, 1, 1]) {
    return this.face(
      p,
      n,
      () =>
        this.patch(
          m,
          (u, v) => ({ p: [(u - 0.5) * w, (v - 0.5) * h, 0], n: Z }),
          1,
          1,
          (u, v) => [mix(uv[0], uv[2], u), mix(uv[1], uv[3], v)],
        ),
      up,
    );
  }
  /*                                  */
  text(m, str, p, n, h, up = Y, wt = 0.14) {
    if (this.lod > 1) return this;
    const s = h / 6,
      adv = 6 * s,
      W_ = str.length * adv - 2 * s;
    return this.face(
      madd(p, norm(n), 0.0008),
      n,
      () => {
        this.m(m);
        const b = this.b;
        b._part(2, [0, 0]);
        [...str].forEach((ch, ci) => {
          const g = FONT[ch];
          if (!g) return;
          for (const st of g.split('|')) {
            const P = st
              .split(' ')
              .map((q) => q.split(',').map(Number))
              .map(([x, y]) => [ci * adv + x * s - W_ / 2, y * s - h / 2]);
            for (let i = 0; i < P.length - 1; i++) {
              const [a, c] = [P[i], P[i + 1]],
                L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1,
                d = [(c[0] - a[0]) / L, (c[1] - a[1]) / L],
                e = (h * wt) / 2;
              const q = (o, k, t) =>
                b._v(
                  [o[0] - d[1] * e * k + d[0] * e * t * 0.6, o[1] + d[0] * e * k + d[1] * e * t * 0.6, 0],
                  Z,
                  o[0],
                  o[1],
                );
              const A = q(a, -1, -1),
                B = q(c, -1, 1),
                Cc = q(c, 1, 1),
                D = q(a, 1, -1);
              b._t(A, B, Cc);
              b._t(A, Cc, D);
            }
          }
        });
      },
      up,
    );
  }
  //
  screw(p, n, r = 0.003, m = 'steel') {
    if (!this.fine) return this;
    return this.on(p, n, () => {
      this.lathe(
        m,
        [
          [r, -r * 0.2],
          [r * 0.8, r * 0.5],
          [0, r * 0.55],
        ],
        6,
        { crease: 0.6 },
      );
    });
  }
  screws(c, n, u, v, a, b, r, m) {
    for (const i of [-1, 1]) for (const j of [-1, 1]) this.screw(madd(madd(c, u, i * a), v, j * b), n, r, m);
    return this;
  }
  /*                          */
  knob(m, p, n, r, h, cap = 'alu') {
    return this.on(p, n, () => {
      this.cyl('anod', r * 1.25, 0, h * 0.15, 16);
      this.cyl(m, r, h * 0.15, h, 16);
      this.cyl(cap, r * 0.8, h, h + r * 0.12, 16);
      if (this.fine) this.box('black', [0, h + r * 0.13, r * 0.4], [r * 0.18, r * 0.06, r * 0.7], 0);
    });
  }
  /*                           */
  toggle(p, n, s = 1, up = Y, guard = true) {
    return this.face(
      p,
      n,
      () => {
        this.post('steel', [0, 0, 0], Z, 0.006 * s, 0.005 * s, 6);
        this.rod('steel', [0, 0, 0.004 * s], [0, 0.008 * s, 0.024 * s], 0.0025 * s, 6, 0.0035 * s);
        if (guard && this.mid)
          for (const e of [-1, 1])
            this.box('alu', [e * 0.011 * s, 0, 0.011 * s], [0.003 * s, 0.03 * s, 0.022 * s], 0.001);
      },
      up,
    );
  }
  /*                         */
  loop(m, c, u, v, w, h, r = 0.003) {
    const P = (a, b) => madd(madd(c, u, (a * w) / 2), v, b * h);
    return this.pipe(
      m,
      [P(-0.6, 0), P(-1, 0.5), P(-0.8, 1), P(0.8, 1), P(1, 0.5), P(0.6, 0)],
      r,
      Math.min(w, h) * 0.3,
      6,
    );
  }
  /* 
                                                                                      
                                                                                              
   */
  mesh(m, ni, nj, f, o = {}) {
    this.m(m);
    const b = this.b;
    b._part(2, [0, 0]);
    const wrap = !!o.wrap,
      W = ni + 1,
      N = W * (nj + 1);
    const P = new Float64Array(N * 3),
      U = new Float32Array(N * 2),
      E = new Float32Array(N),
      C = new Float32Array(N);
    const s = { p: null, u: 0, v: 0, e: 100, c: 1, n: null };
    const NN = o.normals ? new Float64Array(N * 3) : null;
    for (let j = 0; j <= nj; j++)
      for (let i = 0; i <= ni; i++) {
        s.e = 100;
        s.c = 1;
        f(wrap && i === ni ? 0 : i, j, s, i);
        const k = j * W + i;
        P[k * 3] = s.p[0];
        P[k * 3 + 1] = s.p[1];
        P[k * 3 + 2] = s.p[2];
        U[k * 2] = s.u;
        U[k * 2 + 1] = s.v;
        E[k] = s.e;
        C[k] = s.c;
        if (NN) NN.set(s.n, k * 3);
      }
    const FN = new Float64Array(ni * nj * 3);
    let vol = 0;
    let cx = 0,
      cy = 0,
      cz = 0;
    if (o.away) [cx, cy, cz] = o.away;
    else {
      for (let k = 0; k < N; k++) {
        cx += P[k * 3];
        cy += P[k * 3 + 1];
        cz += P[k * 3 + 2];
      }
      cx /= N;
      cy /= N;
      cz /= N;
    }
    for (let j = 0; j < nj; j++)
      for (let i = 0; i < ni; i++) {
        const a = (j * W + i) * 3,
          bb = a + 3,
          c = a + W * 3 + 3,
          d = a + W * 3;
        const ux = P[c] - P[a],
          uy = P[c + 1] - P[a + 1],
          uz = P[c + 2] - P[a + 2],
          vx = P[d] - P[bb],
          vy = P[d + 1] - P[bb + 1],
          vz = P[d + 2] - P[bb + 2];
        const nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx,
          q = (j * ni + i) * 3;
        FN[q] = nx;
        FN[q + 1] = ny;
        FN[q + 2] = nz;
        vol += nx * (P[a] - cx) + ny * (P[a + 1] - cy) + nz * (P[a + 2] - cz);
      }
    let sg = o.sign ?? (vol < 0 ? -1 : 1);
    if (o.flip) sg = -sg;
    const cr = o.crease != null ? Math.cos(o.crease) : -2;
    if (cr > -1)
      for (let q = 0; q < FN.length; q += 3) {
        const l = Math.hypot(FN[q], FN[q + 1], FN[q + 2]) || 1;
        FN[q] /= l;
        FN[q + 1] /= l;
        FN[q + 2] /= l;
      }
    const emit = (k, nx, ny, nz) => {
      const id = b._v(
        [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]],
        [nx * sg, ny * sg, nz * sg],
        U[k * 2],
        U[k * 2 + 1],
        E[k],
      );
      if (this.C) this.C[id] = C[k];
      return id;
    };
    const face = (i, j) => {
      if (j < 0 || j >= nj) return -1;
      if (i < 0 || i >= ni) {
        if (!wrap) return -1;
        i = (i + ni) % ni;
      }
      return (j * ni + i) * 3;
    };
    const tri = (a, bb, c, d) => {
      if (sg > 0) {
        b._t(a, bb, c);
        b._t(a, c, d);
      } else {
        b._t(a, c, bb);
        b._t(a, d, c);
      }
    };
    if (cr <= -1) {
      const base = b.E.length;
      for (let j = 0; j <= nj; j++)
        for (let i = 0; i <= ni; i++) {
          let nx = 0,
            ny = 0,
            nz = 0;
          for (let dj = -1; dj <= 0; dj++)
            for (let di = -1; di <= 0; di++) {
              const q = face(i + di, j + dj);
              if (q >= 0) {
                nx += FN[q];
                ny += FN[q + 1];
                nz += FN[q + 2];
              }
            }
          const q = (j * W + i) * 3;
          if (NN) emit(j * W + i, NN[q] * sg, NN[q + 1] * sg, NN[q + 2] * sg);
          else emit(j * W + i, nx, ny, nz);
        }
      for (let j = 0; j < nj; j++)
        for (let i = 0; i < ni; i++) {
          if (o.cut && o.cut(i, j)) continue;
          const a = base + j * W + i;
          tri(a, a + 1, a + W + 1, a + W);
        }
    } else {
      const made = new Array(N);
      const corner = (i, j, r) => {
        const k = j * W + i;
        let L = made[k];
        let nx = FN[r],
          ny = FN[r + 1],
          nz = FN[r + 2];
        for (let dj = -1; dj <= 0; dj++)
          for (let di = -1; di <= 0; di++) {
            const q = face(i + di, j + dj);
            if (q >= 0 && q !== r && FN[q] * FN[r] + FN[q + 1] * FN[r + 1] + FN[q + 2] * FN[r + 2] >= cr) {
              nx += FN[q];
              ny += FN[q + 1];
              nz += FN[q + 2];
            }
          }
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
        if (L) for (const e of L) if (e[0] * nx + e[1] * ny + e[2] * nz > 0.999) return e[3];
        const id = emit(k, nx, ny, nz);
        (made[k] ||= []).push([nx, ny, nz, id]);
        return id;
      };
      for (let j = 0; j < nj; j++)
        for (let i = 0; i < ni; i++) {
          if (o.cut && o.cut(i, j)) continue;
          const r = (j * ni + i) * 3;
          tri(corner(i, j, r), corner(i + 1, j, r), corner(i + 1, j + 1, r), corner(i, j + 1, r));
        }
    }
    return this;
  }
  /*                                                                                      */
  plain(fn) {
    if (!this.dense) {
      fn();
      return this;
    }
    const P = Object.getPrototypeOf(this);
    Object.setPrototypeOf(this, Kit.prototype);
    this.dense = false;
    try {
      fn();
    } finally {
      Object.setPrototypeOf(this, P);
      this.dense = true;
    }
    return this;
  }
  /*                                                                                    */
  seen(n) {
    return true;
  }
  finish(src) {
    const out = mergeByFinish(src, this.mats, true);
    if (this.frame) for (const p of out.parts) p.gearFrame = this.frame;
    return out;
  }
  build(o = {}) {
    const src = this.b.build();
    const out = mergeByFinish(src, this.mats);
    if (this.frame) for (const p of out.parts) p.gearFrame = this.frame;
    if (o.ao !== false && out.triangles && this.lod < 2)
      bakeAO(out, o.ao || (this.fine ? 72 : 48), { floor: 0.35, reach: 0.2 });
    return out;
  }
}

//
//
function faceCode(S, p) {
  const I = S.indices,
    U = S.uvs,
    par = new Map();
  const find = (v) => {
    let r = v;
    while (par.get(r) !== r) r = par.get(r);
    while (v !== r) {
      const n = par.get(v);
      par.set(v, r);
      v = n;
    }
    return r;
  };
  for (let i = p.start; i < p.start + p.count; i += 3) {
    for (let j = 0; j < 3; j++) if (!par.has(I[i + j])) par.set(I[i + j], I[i + j]);
    const a = find(I[i]);
    par.set(find(I[i + 1]), a);
    par.set(find(I[i + 2]), a);
  }
  const B = new Map();
  for (const v of par.keys()) {
    const r = find(v),
      u = U[v * 2],
      w = U[v * 2 + 1];
    let b = B.get(r);
    if (!b) B.set(r, (b = [u, w, u, w, 0, []]));
    b[0] = Math.min(b[0], u);
    b[1] = Math.min(b[1], w);
    b[2] = Math.max(b[2], u);
    b[3] = Math.max(b[3], w);
    b[5].push(v);
  }
  for (let i = p.start; i < p.start + p.count; i += 3) {
    const a = I[i] * 2,
      b = I[i + 1] * 2,
      c = I[i + 2] * 2;
    B.get(find(I[i]))[4] += Math.abs((U[b] - U[a]) * (U[c + 1] - U[a + 1]) - (U[c] - U[a]) * (U[b + 1] - U[a + 1])) / 2;
  }
  const out = new Map();
  for (const [u0, v0, u1, v1, area, vs] of B.values()) {
    const lu = u1 - u0,
      lv = v1 - v0;
    if (lu < 0.003 || lv < 0.003 || lu > 0.6 || lv > 0.6 || area < 0.93 * lu * lv) continue;
    //
    const P = S.positions,
      a = vs[0] * 3;
    let wrap = false;
    for (const v of vs) {
      const b = v * 3;
      if (
        Math.abs(U[v * 2] - U[vs[0] * 2]) > lu * 0.9 &&
        Math.abs(P[a] - P[b]) + Math.abs(P[a + 1] - P[b + 1]) + Math.abs(P[a + 2] - P[b + 2]) < 1e-5
      ) {
        wrap = true;
        break;
      }
    }
    const ku = wrap ? 0 : Math.max(1, Math.round(lu * 500)),
      kv = Math.max(1, Math.round(lv * 500));
    for (const v of vs)
      out.set(v, [
        FACE0 + ku + 0.3 + (U[v * 2] - u0) * (ku ? ku / 500 / lu : 1),
        FACE0 + kv + 0.3 + (U[v * 2 + 1] - v0) * (kv / 500 / lv),
      ]);
  }
  return out;
}

function mergeByFinish(src, mats, dense) {
  const S = src.mesh,
    groups = new Map();
  for (const p of src.parts) {
    const k = p.name;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  const nv = S.positions.length / 3,
    ni = S.indices.length;
  const M = {
    positions: new Float32Array(nv * 3),
    normals: new Float32Array(nv * 3),
    uvs: new Float32Array(nv * 2),
    edges: new Float32Array(nv),
    ao: new Float32Array(nv).fill(1),
    partIds: new Uint32Array(nv),
    indices: new Uint32Array(ni),
  };
  const map = new Int32Array(nv).fill(-1),
    parts = [];
  let vo = 0,
    io = 0;
  for (const [k, list] of groups) {
    const id = parts.length,
      st = io,
      lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    let mass = 0;
    const kind = mats[k].k,
      faces = kind === K.METAL || kind === K.KNURL || kind === K.SHELL;
    for (const p of list) {
      mass += p.mass || 0;
      const FC = faces && !/^(perf)$/.test(k) && !(dense && p.count > 6000) ? faceCode(S, p) : null;
      const off = (p.seed || 0) * 3,
        keepUv =
          /^(bind|bindH|lining|lamp|lampOff|led|ledR|ledA|lens|mirror|screen|screenA|decal|decalH|decalT|perf)$/.test(
            k,
          );
      for (let i = p.start; i < p.start + p.count; i++) {
        const v = S.indices[i];
        let w = map[v];
        if (w < 0) {
          w = map[v] = vo++;
          for (let c = 0; c < 3; c++) {
            const x = S.positions[v * 3 + c];
            M.positions[w * 3 + c] = x;
            M.normals[w * 3 + c] = S.normals[v * 3 + c];
            if (x < lo[c]) lo[c] = x;
            if (x > hi[c]) hi[c] = x;
          }
          const fc = FC && FC.get(v);
          if (fc) {
            M.uvs[w * 2] = fc[0];
            M.uvs[w * 2 + 1] = fc[1];
          } else {
            M.uvs[w * 2] = S.uvs[v * 2] + (keepUv ? 0 : off);
            M.uvs[w * 2 + 1] = S.uvs[v * 2 + 1] + (keepUv ? 0 : off * 0.37);
          }
          M.edges[w] = S.edges[v];
          M.partIds[w] = id;
          if (dense) M.ao[w] = S.ao[v];
        }
        M.indices[io++] = w;
      }
    }
    const f = fields(mats[k], k);
    const vo_ = mats[k].k === K.VISOR ? { visorOff: [0, 1, 2].map((a) => f.extra[a] - (lo[a] + hi[a]) / 2) } : {};
    parts.push({
      ...vo_,
      id,
      group: 'root',
      start: st,
      count: io - st,
      ...f,
      seed: (id * 0.618 + 0.13) % 1,
      extent: [0, 0],
      bounds: { min: lo, max: hi },
      mass,
    });
  }
  return { ...src, mesh: M, parts };
}
