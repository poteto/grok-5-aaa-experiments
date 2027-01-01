//
//
import { toU } from './frame.js';
import { clamp, sat, mix, sstep, pl, rng, vnoise, hash } from './util.js';

//
export const EVENTS = {
  //
  fall: {
    u: 60,
    f: 0.62,
    depth: 1.2,
    age: 0.2,
    sx: 0.45,
    //
    head: [
      [-26, 0.26],
      [-18, 0.2],
      [-14, 0.17],
      [-13, 0.12],
      [-8, 0.1],
      [-7, 0.06],
      [-3, 0.05],
      [-2, 0.01],
      [2, 0.0],
      [5, 0.03],
      [6, 0.07],
      [10, 0.09],
      [11, 0.13],
      [16, 0.16],
    ],
    left: [
      [0, -2],
      [0.05, -6],
      [0.1, -9],
      [0.16, -11],
      [0.18, -14],
      [0.28, -14.5],
      [0.3, -17],
      [0.4, -17.5],
      [0.42, -15.5],
      [0.5, -16],
      [0.52, -18],
      [0.8, -19],
    ],
    right: [
      [0, 3],
      [0.04, 6],
      [0.1, 8],
      [0.18, 8.5],
      [0.2, 11],
      [0.3, 10.5],
      [0.32, 12],
      [0.42, 11],
      [0.44, 8],
      [0.8, 9],
    ],
    len: 0.26,
    //
    hang: [5, 14, 0.26, 0.42],
  },
  //
  chimneys: [
    [-38, 0.1, 0.6, 1.4, 4, 0.12],
    [-24, 0.25, 0.7, 1.2, 3.5, 0.12],
  ],
  //
  fins: [
    [-30, 0.3, 0.8, 3.5, 3.5, 0.12],
    [-52, 0.35, 0.8, 3.5, 3.5, 0.1],
  ],
  //
  roofs: [[-44, 0.35, 7, 0.25, 2.4]],
};

export function fitEvents(SV, E = EVENTS) {
  const Y = (u, f) => mix(SV.cy(u), SV.fy(u), f),
    H = (u) => SV.cy(u) - SV.fy(u);
  const A = E.fall,
    y0 = Y(A.u, A.f),
    h = H(A.u),
    lean = 0.12;
  const L = A.left.map(([f, d]) => [-f * h, d]).reverse(),
    R = A.right.map(([f, d]) => [-f * h, d]).reverse();
  const hd = A.head.map(([d, f]) => [d, -f * h]);
  const [h0, h1, g0, g1] = A.hang;
  //
  const fallAt = (u, y) => {
    const dy = y - y0;
    if (dy > 2 || dy < -A.len * h - 4) return 0;
    const x = (u - A.u + lean * dy) / (A.sx || 1);
    const l = pl(L, dy),
      r = pl(R, dy),
      top = pl(hd, x);
    if (x < l || x > r || dy > top) return 0;
    //
    const hx = (x - h0) / (h1 - h0),
      hy = (-dy / h - g0) / (g1 - g0);
    if (hx > 0 && hy > 0.25 * (1 - hx) && hy < 1 - 0.35 * hx) return -1;
    const s = sat(-dy / (A.len * h));
    //
    //
    let d = A.depth * (1 - sstep(0.6, 1, s)) * mix(0.8, 1, sat((x - l) / 10)) * mix(0.7, 1, sat((top - dy) / 5));
    //
    if (x > -3 - dy * 0.15 && s > 0.42 + 0.004 * x && s < 0.8) d += 0.9 * (1 - sstep(0.65, 0.8, s));
    return Math.max(0.05, d);
  };
  const fall = {
    depth: A.depth,
    u: A.u,
    y: y0 - A.len * h * 0.35,
    top: y0,
    hw: 12 * (A.sx || 1),
    ht: A.len * h,
    age: A.age,
    at: fallAt,
    foot: A.u + lean * A.len * h,
  };
  const ch = E.chimneys.map(([u, f0, f1, hw, dep, ln], i) => ({ u, a: Y(u, f0), b: Y(u, f1), hw, dep, ln, i }));
  const fn = E.fins.map(([u, f0, f1, hw, out, ln], i) => ({ u, a: Y(u, f0), b: Y(u, f1), hw, out, ln, i }));
  const rf = E.roofs.map(([u, f, hw, dr, dep], i) => ({ u, a: Y(u, f), len: dr * H(u), hw, dep, i }));
  //
  const jog = (t, i) => {
    const q = t / 9 + i * 3.7,
      n = Math.floor(q);
    return (hash(n, i, 41) - 0.5) * 2.4;
  };
  const res = [0, 0];
  const carve = (u, y) => {
    let o = 0,
      c = 0;
    for (const C of ch) {
      if (y > C.a || y < C.b) continue;
      const t = C.a - y,
        s = t / (C.a - C.b),
        x = u - (C.u + C.ln * t + jog(t, C.i)),
        w = C.hw * (0.7 + 0.6 * hash(Math.floor(t / 6), C.i, 7)) * (1 - 0.6 * s);
      const ax = Math.abs(x);
      if (ax > w * 2.2) continue;
      const e = sstep(0, 0.08, s) * sstep(1, 0.7, s),
        v = C.dep * e * (ax < w * 0.5 ? 1 : Math.max(0, 1 - (ax - w * 0.5) / (w * (x < 0 ? 0.7 : 1.6))));
      o -= v;
      c = Math.max(c, v / C.dep);
    }
    for (const C of fn) {
      if (y > C.a || y < C.b) continue;
      const t = C.a - y,
        s = t / (C.a - C.b),
        x = u - (C.u + C.ln * t + jog(t, C.i + 9) * 0.6),
        w = C.hw * (0.6 + 0.8 * s);
      if (x < -w * 2.5 || x > w * 1.6) continue;
      const e = sstep(0, 0.12, s) * sstep(1, 0.8, s) * (0.8 + 0.3 * hash(Math.floor(t / 11), C.i, 3));
      //
      const v = x < 0 ? sat(1 + x / (w * 2.5)) : sat(1 - x / (w * 0.8));
      o += C.out * e * Math.min(1, v * 1.25);
    }
    res[0] = o;
    res[1] = c;
    return res;
  };
  const roofAt = (u, y) => {
    let m = 0;
    for (const C of rf) {
      const x = (u - C.u) / C.hw;
      if (Math.abs(x) > 1.2) continue;
      const t = (C.a - 4 * x * x + 2 * x - y) / C.len;
      if (t < 0 || t > 1) continue;
      m = Math.max(m, C.dep * (1 - t) * sstep(1.2, 0.7, Math.abs(x)));
    }
    return m;
  };
  fall.halo = (u, y) => {
    const dy = y - y0,
      x = u - A.u + lean * dy;
    return sstep(26, 12, Math.abs(x)) * sstep(16, 2, dy) * sstep(-A.len * h - 20, -A.len * h, dy);
  };
  return { fall, carve, roofAt, chimneys: ch, fins: fn };
}

//
export function carveEvents(F, ev) {
  const { G, D } = F,
    { w, h, cell } = G;
  const spans = [...ev.chimneys, ...ev.fins].map((C) => [C.u - 14, C.u + C.ln * (C.a - C.b) + 14]);
  for (let i = 0; i < w; i++) {
    const u = G.U(i);
    if (!spans.some((s) => u > s[0] && u < s[1])) continue;
    const top = F.lip ? F.lip(u) : F.top(u),
      bot = F.bot(u);
    for (let j = Math.max(0, ((bot - G.y0) / cell) | 0); j < h; j++) {
      const y = G.Y(j);
      if (y > top) break;
      const k = j * w + i;
      const [o, c] = ev.carve(u, y);
      if (!o) continue;
      const e = (1 - F.cw[k]) * sstep(0, 6, top - y) * sstep(0, 8, y - bot);
      D[k] += o * e;
      if (c > 0) F.cleft[k] = Math.max(F.cleft[k], c * e * 0.8);
    }
  }
  //
  const A = ev.fall;
  for (let i = 0; i < w; i++) {
    const u = G.U(i);
    if (Math.abs(u - A.u) > 40) continue;
    const top = F.lip ? F.lip(u) : F.top(u);
    for (let j = 0; j < h; j++) {
      const y = G.Y(j);
      if (y > top + 2) break;
      const k = j * w + i,
        x = u - A.u + 0.12 * (y - A.top);
      const lift =
        sstep(-30, -12, x) *
        sstep(30, 16, x) *
        sstep(A.top + 30, A.top + 2, y) *
        sstep(A.top - A.ht - 6, A.top - A.ht * 0.6, y);
      D[k] += A.depth * 0.0 * lift * (1 - F.cw[k]);
    }
  }
  F.roof = ev.roofAt;
  F.fall = ev.fall;
}

//
export function clearFan(C, fall) {
  for (let j = 0; j < C.nz; j++)
    for (let i = 0; i < C.nx; i++) {
      const k = j * C.nx + i,
        t = C.top[k];
      if (t !== t || t > fall.top - fall.ht * 0.8) continue;
      if (Math.abs(toU(C.x0 + (i + 0.5) * C.cell, C.z0 + (j + 0.5) * C.cell) - (fall.foot - 4)) < 16) C.claim[k] = 255;
    }
}
