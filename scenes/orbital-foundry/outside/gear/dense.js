import * as __L1 from '../../lib/l1snap.js';

import {
  Kit,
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
  X,
  Y,
  Z,
  rrect,
  fillet,
  offset2,
  perp,
  rng,
  noise,
  DECAL as DECALS,
} from './kit.js';
import { K } from './surf.js';
import { DENSE_V } from './wear.js';
const bell = (x) => Math.exp(-x * x);
const fract = (x) => x - Math.floor(x);
export const hash1 = (i, s = 0) => {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul((s * 7919) | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/*                                               */
export const rbox = (x, y, hx, hy, r = 0) => {
  const a = Math.abs(x) - hx + r,
    b = Math.abs(y) - hy + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
};

/* 
                                                                                     
                                                                                                          
 */
export function folds2(list) {
  const F = [];
  const put = (a, b, w, h, bow, side, skew) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      L = Math.hypot(dx, dy) || 1e-6;
    const R = L / 2 + w * 3.5 + Math.abs(bow);
    F.push({
      ax: a[0],
      ay: a[1],
      ux: dx / L,
      uy: dy / L,
      L,
      w,
      h,
      bow,
      side,
      skew,
      cx: (a[0] + b[0]) / 2,
      cy: (a[1] + b[1]) / 2,
      R2: R * R,
    });
  };
  list.forEach((f, i) => {
    const side = f.side ?? (hash1(i, 3) > 0.5 ? 1 : -1),
      bow = f.bow ?? 0,
      skew = f.skew ?? 0.7 + 0.6 * hash1(i, 5);
    put(f.a, f.b, f.w, f.h, bow, side, skew);
    if (f.fork) {
      const t = 0.45,
        dx = f.b[0] - f.a[0],
        dy = f.b[1] - f.a[1],
        L = Math.hypot(dx, dy),
        s = Math.sin(Math.PI * t) * bow;
      const o = [f.a[0] + dx * t - (dy / L) * s, f.a[1] + dy * t + (dx / L) * s],
        an = f.fork,
        c = Math.cos(an),
        sn = Math.sin(an);
      put(
        o,
        [o[0] + (dx * c - dy * sn) * 0.5, o[1] + (dx * sn + dy * c) * 0.5],
        f.w * 0.75,
        f.h * 0.7,
        -bow * 0.5,
        -side,
        1,
      );
    }
  });
  return (x, y) => {
    let s = 0;
    for (let i = 0; i < F.length; i++) {
      const f = F[i],
        ex = x - f.cx,
        ey = y - f.cy;
      if (ex * ex + ey * ey > f.R2) continue;
      const qx = x - f.ax,
        qy = y - f.ay,
        t = (qx * f.ux + qy * f.uy) / f.L;
      if (t <= 0 || t >= 1) continue;
      const env = Math.sin(Math.PI * t ** f.skew);
      const d = ((qy * f.ux - qx * f.uy - f.bow * Math.sin(Math.PI * t)) * f.side) / (f.w * (0.65 + 0.5 * env));
      if (d < -4 || d > 3) continue;
      const rise = d < 0 ? bell(d / 1.8) : bell(d / 0.65),
        val = bell((d - 1.05) / 0.6);
      s += f.h * env ** 0.9 * (rise - 0.7 * val);
    }
    return s;
  };
}
/*                                                                                  */
export function group(R, c, an, L, w, h, n = 3) {
  const out = [],
    u = [Math.cos(an), Math.sin(an)],
    v = [-u[1], u[0]];
  let off = -w * 1.6 * (n - 1);
  for (let i = 0; i < n; i++) {
    const l = L * (i === 0 ? 1 : 0.55 + 0.4 * R()),
      a2 = an + (R() - 0.5) * 0.5,
      sh = (R() - 0.5) * L * 0.5;
    const m = [c[0] + v[0] * off + u[0] * sh, c[1] + v[1] * off + u[1] * sh],
      d = [(Math.cos(a2) * l) / 2, (Math.sin(a2) * l) / 2];
    out.push({
      side: 1,
      a: [m[0] - d[0], m[1] - d[1]],
      b: [m[0] + d[0], m[1] + d[1]],
      w: w * (0.8 + 0.5 * R()),
      h: h * (i === 0 ? 1 : 0.5 + 0.4 * R()),
      bow: (R() - 0.5) * l * 0.22,
      fork: R() < 0.3 ? (R() < 0.5 ? -0.5 : 0.5) : 0,
    });
    off += w * (2.6 + 2.2 * R());
  }
  return out;
}
/*                                                                                                  */
export function puckers(s, d, G, reach, h, seed = 0) {
  if (Math.abs(d) > reach * 1.4) return 0;
  const run = smooth(-0.25, 0.35, noise(s * 13, seed * 3.1, 0.5));
  if (run <= 0) return 0;
  let o = 0;
  const c0 = Math.floor(s / G);
  for (let j = -1; j <= 1; j++) {
    const c = c0 + j,
      r1 = hash1(c, seed),
      r2 = hash1(c, seed + 1),
      r3 = hash1(c, seed + 2);
    if (r3 < 0.25) continue;
    const L = reach * (0.5 + 0.9 * r2) * (d < 0 ? 0.6 : 1),
      e = Math.abs(d) / L;
    if (e >= 1) continue;
    const x = (s - (c + 0.1 + 0.8 * r1) * G - (r3 - 0.5) * 1.1 * d) / (G * (0.24 + 0.16 * r2) * (0.8 + 0.6 * e));
    o +=
      (bell(x) - 0.5 * bell((Math.abs(x) - 1.5) / 0.9)) *
      (1 - e) ** 1.3 *
      smooth(0, 0.12, e + 0.06) *
      (0.35 + 0.65 * r3);
  }
  return o * h * run;
}
/*                                                                                                   */
export function seam(d, w = 0.006, h = 0.0018) {
  if (Math.abs(d) > w * 4) return 0;
  const bead = bell((d - w * 0.55) / (w * 0.75)),
    groove = bell((d + w * 0.35) / (w * 0.4));
  return h * (bead - 0.55 * groove);
}

const KEEP = new Set([K.VISOR, K.LENS, K.LAMP, K.SCREEN, K.DECAL]);

export const FILM_VIEWS = [
  [-80, 50],
  [-50, 30],
  [-40, 50],
  [0, 55],
  [30, 20],
  [60, 18],
  [85, 10],
  [65, -5],
].map(([a, e]) => {
  const A = (a * Math.PI) / 180,
    E = (e * Math.PI) / 180;
  return [Math.sin(A) * Math.cos(E), Math.sin(E), Math.cos(A) * Math.cos(E)];
});
export class DenseKit extends Kit {
  /*                                                                   */
  constructor(name, seed, o = {}) {
    super(name, 0, seed);
    this.dense = true;
    this.q = o.q ?? 1;
    this.hi = this.q > 0.7;
    this.amp = o.amp ?? 1;
    this.have = o.have;
    this.C = [];
    this.R = rng(seed * 977 + 11);
    this.pads = [];
    this.views = o.views || FILM_VIEWS;
  }
  /*                                                                      */
  seen(n) {
    const d = this.b.D(norm(n));
    let best = -1;
    for (const v of this.views) best = Math.max(best, dot(d, v));
    return best > 0.05;
  }
  n(a, min = 4) {
    return Math.max(min, Math.round(a * (1 + 0.25 * this.q)));
  }
  /*                                           */
  seg(L, e = 0.003, min = 2) {
    return Math.max(min, Math.round((L / e) * this.q));
  }
  /*                          */
  rn(r, n0 = 12) {
    return n0 <= 6
      ? 6
      : Math.max(Math.min(n0, 12), Math.min(this.hi ? 64 : 48, Math.round((TAU * r) / (0.006 / this.q) / 4) * 4));
  }
  m(name) {
    if (this.have && !this.have.has(name) && this.alias?.[name]) name = this.alias[name];
    return super.m(name);
  }
  /* 
                                                                                                            
                                                                             
   */
  turned(m, r, y0, y1, cut, o = {}) {
    const ni = o.ss ? o.ss.length - 1 : o.n || this.rn(r),
      nj = o.ys ? o.ys.length - 1 : o.rows || 4,
      sz = o.sz || 1;
    const a0 = o.a0 ?? 0,
      a1 = o.a1 ?? TAU,
      full = a1 - a0 > TAU - 1e-6,
      dep = o.depth || 0.001;
    return this.mesh(
      m,
      ni,
      nj,
      (i, j, s, ii) => {
        const t = o.ss ? o.ss[ii] : ii / ni,
          a = a0 + (a1 - a0) * t,
          y = o.ys ? o.ys[j] : mix(y0, y1, j / nj);
        const d = cut(full && t >= 1 ? 0 : t, y, a),
          rr = (typeof r === 'function' ? r(y) : r) - d;
        s.p = [rr * Math.cos(a), y, -rr * Math.sin(a) * sz];
        s.u = t * (a1 - a0) * rr;
        s.v = y - y0;
        s.e = Math.min(y - y0, y1 - y);
        s.c = 1 - (o.cav ?? 0.45) * clamp(d / dep);
      },
      { wrap: full, sign: 1, crease: o.crease ?? 0.6 },
    );
  }
  box(m, c, s, r) {
    const mn = Math.min(...s),
      f = this.mats[m];
    if (f && (f.k === K.CLOTH || f.k === K.WEB)) {
      this.m(m);
      this.b.box(c, s, Math.max(r ?? 0.001, mn * 0.4), { nb: 2 });
      return this;
    }
    this.m(m);
    const rr = r === 0 ? Math.min(0.0006, mn * 0.2) : (r ?? Math.min(0.004, mn * 0.2));
    this.b.box(c, s, rr, { nb: r === 0 ? 1 : this.hi && rr > 0.002 ? 2 : 1 });
    return this;
  }
  lathe(m, prof, n = 24, o = {}) {
    const rmax = Math.max(...prof.map((p) => p[0]));
    if (n > 6 && o.round === undefined && (o.crease ?? 0.7) < 1)
      o = { ...o, round: Math.min(0.0012, rmax * 0.08), rn: 1, crease: 0.9 };
    return super.lathe(m, prof, this.rn(rmax, n), o);
  }
  /*                                  */
  turn(m, prof, n, o = {}) {
    this.m(m);
    this.b.lathe(prof, { n, crease: 0.5, ...o });
    return this;
  }
  cyl(m, r, y0, y1, n = 20, bev) {
    const f = this.mats[m];
    if (f?.k === K.KNURL) return this.knurled(m, r, y0, y1);
    if (n <= 6) return this.hex(m, r, y0, y1);
    if ((f && KEEP.has(f.k)) || (m === 'black' && r > 0.1)) return super.cyl(m, r, y0, y1, n, bev);
    const b = Math.min(bev || Math.min(r * 0.1, (y1 - y0) * 0.2, 0.002), (y1 - y0) * 0.4, r * 0.4);
    return this.turn(
      m,
      [
        [0, y0],
        [r, y0],
        [r, y1],
        [0, y1],
      ],
      this.rn(r, n),
      { round: Math.max(b, 0.0003), rn: this.hi ? 3 : 2, crease: 0.8 },
    );
  }
  ring(m, ri, ro, y0, y1, n = 32, bev) {
    if (this.mats[m]?.k === K.KNURL) return this.knurled(m, ro, y0, y1, { ri });
    if (m === 'black') return super.ring(m, ri, ro, y0, y1, Math.round(n * 1.5), 0);
    const b = Math.min(bev || Math.min((ro - ri) * 0.25, (y1 - y0) * 0.25, 0.0015), (ro - ri) * 0.4, (y1 - y0) * 0.4);
    return this.turn(
      m,
      [
        [ri, y0 + b],
        [ri + b, y0],
        [ro, y0],
        [ro, y1],
        [ri, y1],
        [ri, y0 + b],
      ],
      this.rn(ro, n),
      { round: Math.max(b, 0.0003), rn: this.hi ? 3 : 2, crease: 0.8 },
    );
  }
  rod(m, a, b, r, n = 10, r1 = r) {
    const L = dist(a, b),
      e = Math.min(r, r1) * 0.3;
    this.m(m);
    this.b.along(a, b, () =>
      this.b.lathe(
        [
          [0, 0],
          [r, 0],
          [r1, L],
          [0, L],
        ],
        { n: this.rn(r, Math.max(n, 10)), round: e, rn: 1, crease: 0.8 },
      ),
    );
    return this;
  }
  tube(m, pts, r, n = 8, o = {}) {
    return super.tube(m, pts, r, Math.max(n, 8), o);
  }
  pipe(m, pts, r, bend = r * 3, n = 8) {
    this.m(m);
    this.b.tube(fillet(pts, bend, this.hi ? 5 : 4), r, { n: Math.max(n, 10), smooth: false });
    return this;
  }
  bar(m, a, b, w, h, up = Y) {
    this.m(m);
    this.b.sweep([a, b], rrect(w, h, Math.min(w, h) * 0.25, 2), { up, crease: 0.8 });
    return this;
  }
  ext(m, O, z0, z1, b = 0.002, o = {}) {
    return super.ext(m, O, z0, z1, b || 0.0006, { round: true, nb: 2, ...o });
  }
  rr(w, h, r, n = 3) {
    return rrect(w, h, r, this.hi ? n + 2 : n + 1);
  }
  poly(P, r, n = 3) {
    return fillet(P, r, this.hi ? n + 2 : n + 1, true);
  }
  pod(m, c, s, o = {}) {
    return super.pod(m, c, s, { ...o, n: (o.n || 24) * 1.25, rows: (o.rows || 14) * 1.25 });
  }
  /*                                        */
  hex(m, r, y0, y1) {
    const h = y1 - y0,
      ch = Math.min(h * 0.25, r * 0.2),
      n = 12;
    const hexR = (a) => {
      const t = (((a % (TAU / 6)) + TAU / 6) % (TAU / 6)) - TAU / 12;
      return (r * Math.cos(TAU / 12)) / Math.cos(t);
    };
    const rows = [
      [y0, r * 1.1],
      [y1 - ch, r * 1.1],
      [y1, r * 0.84],
      [y1, 0],
    ];
    return this.mesh(
      m,
      n,
      rows.length - 1,
      (i, j, s, ii) => {
        const a = (ii / n) * TAU,
          rr = Math.min(hexR(a), rows[j][1]);
        s.p = [rr * Math.cos(a), rows[j][0], -rr * Math.sin(a)];
        s.u = a * r;
        s.v = j * r * 0.3;
        s.e = j === 1 ? 0 : ch;
      },
      { wrap: true, sign: 1, crease: 0.5 },
    );
  }
  /*                                     */
  screw(p, n, r = 0.003, m = 'steel') {
    return this.on(p, n, () => {
      const N = this.hi && r > 0.0028 ? 12 : 6,
        rot = this.R() * TAU;
      const rows =
        N > 6
          ? [
              [1.4, -0.2, 0, 0.7],
              [1.35, 0.18, 0, 1],
              [1.0, 0.2, 0, 0.6],
              [1.0, 0.62, 0, 1],
              [0.86, 0.75, 0, 1],
              [0.54, 0.75, 1, 0.95],
              [0.5, 0.3, 1, 0.3],
              [0, 0.25, 0, 0.25],
            ]
          : [
              [1.3, -0.2, 0, 0.8],
              [1.0, 0.2, 0, 0.8],
              [0.95, 0.75, 0, 1],
              [0.52, 0.75, 1, 0.9],
              [0.5, 0.3, 1, 0.3],
              [0, 0.3, 0, 0.3],
            ];
      this.mesh(
        m,
        N,
        rows.length - 1,
        (i, j, s, ii) => {
          const [rr, y, hx, c] = rows[j],
            a = rot + (ii / N) * TAU,
            k = hx && i % 2 ? 0.866 : 1;
          s.p = [rr * k * r * Math.cos(a), y * r, -rr * k * r * Math.sin(a)];
          s.u = (ii / N) * TAU * r;
          s.v = j * r * 0.4;
          s.e = j >= 3 && j <= 4 ? 0 : r * 0.5;
          s.c = c;
        },
        { wrap: true, sign: 1, crease: 0.6 },
      );
    });
  }
  /*                                        */
  knurled(m, r, y0, y1, o = {}) {
    const L = y1 - y0,
      flute = true,
      circ = TAU * r;
    const pitch = Math.max(o.pitch || 0.006, 0.006),
      N = Math.max(8, Math.round(circ / pitch)),
      per = this.hi ? 4 : 2;
    const dep = o.depth ?? Math.min((circ / N) * (flute ? 0.28 : 0.24), r * 0.15),
      ch = Math.min(L * 0.15, Math.max(0.0012, dep * 1.5));
    const inner = L - 2 * ch,
      ri = o.ri || 0;
    let ys;
    if (flute) ys = [y0, y0 + ch, y1 - ch, y1];
    else {
      const rows = clamp(Math.round((inner / (circ / N)) * (this.hi ? 4 : 2)), 2, this.hi ? 40 : 16);
      ys = [y0, ...Array.from({ length: rows + 1 }, (_, i) => y0 + ch + (inner * i) / rows), y1];
    }
    const tri = (x) => Math.abs(fract(x) - 0.5) * 2;
    this.turned(
      m,
      r,
      y0,
      y1,
      (t, y) => {
        const end = Math.min(y - y0, y1 - y);
        if (end < ch * 0.5) return dep + ch * 0.6;
        const u = t * N,
          v = (y - y0) / (circ / N);
        if (flute) {
          const g = tri(u);
          return dep * smooth(0.25, 0.85, g);
        }
        return dep * Math.max(tri(u + v), tri(u - v));
      },
      { n: N * per, ys, depth: dep, crease: flute ? 0.9 : 0.5, cav: 0.4 },
    );
    const rc = r - dep - ch * 0.6,
      n = Math.min(48, Math.max(16, N));
    this.turn(
      m,
      [
        [ri, y0],
        [rc + 0.0002, y0],
      ],
      n,
    );
    this.turn(
      m,
      [
        [rc + 0.0002, y1],
        [ri, y1],
      ],
      n,
    );
    if (ri)
      this.turn(
        m,
        [
          [ri, y1],
          [ri, y0],
        ],
        n,
      );
    return this;
  }
  knob(m, p, n, r, h, cap = 'alu') {
    return this.on(p, n, () => {
      this.hex('anod', r * 1.3, 0, h * 0.18);
      this.knurled(m, r, h * 0.18, h, { flute: true });
      this.turn(
        cap,
        [
          [r * 0.82, h - 0.0005],
          [r * 0.82, h + r * 0.06],
          [r * 0.74, h + r * 0.12],
          [r * 0.55, h + r * 0.12],
          [r * 0.5, h + r * 0.04],
          [0, h + r * 0.04],
        ],
        this.rn(r, 24),
        { crease: 0.5 },
      );
      this.box('black', [0, h + r * 0.1, r * 0.4], [r * 0.18, r * 0.08, r * 0.7], 0);
    });
  }
  toggle(p, n, s = 1, up = Y, guard = true) {
    return this.face(
      p,
      n,
      () =>
        this.b.with(() => {
          this.b.scale(s, s, s);
          this.on([0, 0, 0], Z, () => {
            this.turn(
              'steel',
              [
                [0.0075, 0],
                [0.0075, 0.0012],
                [0, 0.0012],
              ],
              12,
            );
            this.hex('steel', 0.0065, 0.0012, 0.0045);
            this.turn(
              'steel',
              [
                [0.0042, 0.0045],
                [0.0042, 0.009],
                [0.0025, 0.0095],
                [0, 0.0085],
              ],
              10,
              { crease: 0.6 },
            );
          });
          this.b.along([0, 0, 0.007], [0, 0.008, 0.024], (L) =>
            this.turn(
              'steel',
              [
                [0.0022, 0],
                [0.002, L * 0.4],
                [0.0034, L * 0.8],
                [0.0036, L * 0.9],
                [0.0028, L],
                [0, L + 0.001],
              ],
              10,
              { crease: 1 },
            ),
          );
          if (guard)
            for (const e of [-1, 1])
              this.side(
                'alu',
                fillet(
                  [
                    [-0.002, -0.015],
                    [0.012, -0.015],
                    [0.022, -0.008],
                    [0.022, 0.008],
                    [0.012, 0.015],
                    [-0.002, 0.015],
                  ],
                  0.004,
                  2,
                  true,
                ),
                e * 0.011 - 0.0015,
                e * 0.011 + 0.0015,
                0.0008,
              );
        }),
      up,
    );
  }
  /* 
                                                                           
                                                                                                                     
   */
  block(m, c, s, r, pockets = []) {
    const h = s.map((v) => v / 2);
    r = Math.min(r, Math.min(...h) * 0.9);
    const inner = h.map((v) => v - r),
      e = this.hi ? 2 : 1;
    for (let ax = 0; ax < 3; ax++)
      for (const sg of [1, -1]) {
        const key = (sg > 0 ? '+' : '-') + 'xyz'[ax],
          [ia, ib] = [0, 1, 2].filter((i) => i !== ax);
        const P = pockets.filter((q) => q.f === key);
        const wall = 0.0012;
        const smp = (A, k) => {
          const L = inner[A],
            out = [];
          for (let i = e; i >= 0; i--) out.push(-L - r * Math.tan(((i / e) * Math.PI) / 4));
          const mid = [];
          for (const q of P)
            for (const sg2 of [-1, 1]) {
              const ed = q.at[k] + sg2 * q.half[k],
                rr = q.r ?? Math.min(...q.half) * 0.6;
              mid.push(ed + sg2 * wall * 0.3, ed - sg2 * wall, ed - sg2 * rr * 0.5, ed - sg2 * rr);
            }
          if (P.some((q) => (q.r ?? Math.min(...q.half) * 0.6) > Math.min(...q.half) * 0.8))
            for (const q of P) mid.push(q.at[k]);
          mid.sort((a, b) => a - b);
          for (const v of mid) if (v > -L + 1e-4 && v < L - 1e-4 && v - out[out.length - 1] > 2e-4) out.push(v);
          for (let i = 0; i <= e; i++) out.push(L + r * Math.tan(((i / e) * Math.PI) / 4));
          return out;
        };
        const A = smp(ia, 0),
          B = smp(ib, 1);
        this.mesh(
          m,
          A.length - 1,
          B.length - 1,
          (i, j, o) => {
            const q = [0, 0, 0];
            q[ax] = sg * h[ax];
            q[ia] = A[i];
            q[ib] = B[j];
            const k = q.map((v, t) => clamp(v, -inner[t], inner[t])),
              n = norm(sub(q, k));
            let d = 0,
              cv = 1;
            for (const pk of P) {
              const dd = rbox(
                A[i] - pk.at[0],
                B[j] - pk.at[1],
                pk.half[0],
                pk.half[1],
                pk.r ?? Math.min(...pk.half) * 0.6,
              );
              const w = clamp(-dd / wall);
              if (w > 0) {
                d = Math.max(d, (pk.d ?? 0.0015) * w);
                cv = Math.min(cv, 1 - 0.4 * w);
              }
            }
            o.p = add(c, madd(k, n, r - d));
            o.u = A[i] + h[ia];
            o.v = B[j] + h[ib];
            o.e = Math.max(0, Math.min(h[ia] - Math.abs(A[i]), h[ib] - Math.abs(B[j])));
            o.c = cv;
          },
          { away: c, crease: 0.75 },
        );
      }
    return this;
  }
}

/*
 */
function carryAO(base, D) {
  for (const p of D.parts) {
    const q = base.parts.find((b) => b.gear === p.gear);
    if (q) carryPart(base, D, q, p);
    else for (let i = p.start; i < p.start + p.count; i++) D.mesh.ao[D.mesh.indices[i]] = 1;
  }
}
function carryPart(base, D, bp, dp) {
  const B = base.mesh,
    M = D.mesh,
    cell = 0.012,
    G = new Map();
  const key = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
  const put = (x, y, z, a) => {
    const k = key(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell));
    const g = G.get(k);
    if (g) {
      g[0] += a;
      g[1]++;
    } else G.set(k, [a, 1]);
  };
  const P = B.positions,
    I = B.indices;
  for (let t = bp.start; t < bp.start + bp.count; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    const L = Math.max(
      Math.hypot(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]),
      Math.hypot(P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]),
    );
    const n = Math.min(12, Math.ceil(L / cell));
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const u = n ? i / n : 0,
          v = n ? j / n : 0,
          w = 1 - u - v;
        put(
          P[a * 3] * w + P[b * 3] * u + P[c * 3] * v,
          P[a * 3 + 1] * w + P[b * 3 + 1] * u + P[c * 3 + 1] * v,
          P[a * 3 + 2] * w + P[b * 3 + 2] * u + P[c * 3 + 2] * v,
          B.ao[a] * w + B.ao[b] * u + B.ao[c] * v,
        );
      }
  }
  const memo = new Map();
  const look = (x, y, z) => {
    const k = key(x, y, z);
    let r = memo.get(k);
    if (r !== undefined) return r;
    let s = 0,
      w = 0;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let l = -1; l <= 1; l++) {
          const g = G.get(key(x + i, y + j, z + l));
          if (g) {
            const ww = i || j || l ? 1 : 3;
            s += (g[0] / g[1]) * ww;
            w += ww;
          }
        }
    if (!w)
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++)
          for (let l = -2; l <= 2; l++) {
            const g = G.get(key(x + i, y + j, z + l));
            if (g) {
              s += g[0] / g[1];
              w++;
            }
          }
    r = w ? s / w : 0.9;
    memo.set(k, r);
    return r;
  };
  const Q = M.positions;
  const seen = new Set();
  for (let i = dp.start; i < dp.start + dp.count; i++) {
    const v = M.indices[i];
    if (seen.has(v)) continue;
    seen.add(v);
    M.ao[v] = clamp(
      look(Math.floor(Q[v * 3] / cell), Math.floor(Q[v * 3 + 1] / cell), Math.floor(Q[v * 3 + 2] / cell)),
      0.2,
      1,
    );
  }
}
/*                                                     */
var buildDense__w;
export function buildDense(...a) {
  return (buildDense__w ||= __L1.cached('gearDense', buildDense__0, (n, s, M, g, b, o) =>
    __L1.sig([n, s, M && Array.from(M), b.mesh.positions, o, b.parts.length]),
  ))(...a);
}
function buildDense__0(name, seed, M, gen, base, o = {}) {
  const have = new Set(base.parts.map((p) => p.gear));
  const k = new DenseKit(`gear-${name}-dense`, seed, { ...o, have });
  if (M) k.b.transform(M);
  gen(k);
  const src = k.b.build();
  const D = k.finish(src);
  if (o.ao !== false) carryAO(base, D);
  for (const p of D.parts) {
    const kind = p.user[0] & 63;
    if (KEEP.has(kind)) continue;
    const done = new Set();
    for (let i = p.start; i < p.start + p.count; i++) {
      const v = D.mesh.indices[i];
      if (!done.has(v)) {
        done.add(v);
        D.mesh.uvs[v * 2 + 1] += DENSE_V;
      }
    }
  }
  return D;
}
/*                                               */
export function slice(D, p) {
  const M = D.mesh;
  let lo = Infinity,
    hi = -1;
  for (let i = p.start; i < p.start + p.count; i++) {
    const v = M.indices[i];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const n = hi - lo + 1,
    I = new Uint32Array(p.count);
  for (let i = 0; i < p.count; i++) I[i] = M.indices[p.start + i] - lo;
  return {
    positions: M.positions.slice(lo * 3, (lo + n) * 3),
    normals: M.normals.slice(lo * 3, (lo + n) * 3),
    uvs: M.uvs.slice(lo * 2, (lo + n) * 2),
    edges: M.edges.slice(lo, lo + n),
    ao: M.ao.slice(lo, lo + n),
    indices: I,
  };
}
export const denseKeeps = (p) => KEEP.has(p.user[0] & 63);
