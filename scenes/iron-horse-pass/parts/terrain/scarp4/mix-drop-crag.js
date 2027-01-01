//
//
//
import { clamp, sat, ss, mix } from '../ledge/kit.js';
import { WALLS, CRAG } from '../flint-gorge-frame.js';
import { cragStones } from '../flint-gorge-crag.js';
import { LIP, H, KNOBS, LEDGES, takeZ, throwAt, edgeX, edgeZ } from './mix-drop-lip.js';

const hs = (i, j, s) => {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const vn = (x, y, s) => {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return mix(mix(hs(i, j, s), hs(i + 1, j, s), u), mix(hs(i, j + 1, s), hs(i + 1, j + 1, s), u), v) - 0.5;
};

//
function panel(R, name, s0, v0, gain, lim) {
  const S = R.crag.find((c) => c.name === name) || R.crag[0],
    W = WALLS.find((w) => w.name === S.name),
    at = R.atc || R.at;
  const U = (s) => clamp(s0 + s, 1, S.n - 2),
    V = (v) => clamp(v0 - v, 12, W.h - 1);
  return {
    rel: (s, v) => lim * Math.tanh((gain * S.gain * at(W.u0 + U(s), W.v0 + V(v), 1)) / lim),
    uv: (s, v) => [W.u0 + U(s), W.v0 + V(v)],
    brk: (s, v) => S.brk[clamp(Math.round(V(v)), 0, S.ny - 1) * S.n + clamp(Math.round(U(s)), 0, S.n - 1)],
  };
}

//
//
function grid(O, Lt, pn, nx, ny, cell, wrap = false) {
  const C = new Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) C[j * nx + i] = cell(i, j);
  const P = (i, j) => C[clamp(j, 0, ny - 1) * nx + (wrap ? (i + nx - 1) % (nx - 1) : clamp(i, 0, nx - 1))].p;
  const base = O.n;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const c = C[j * nx + i],
        [x, y, z] = c.p,
        l = P(i - 1, j),
        r = P(i + 1, j),
        d = P(i, j - 1),
        u = P(i, j + 1);
      const ux = r[0] - l[0],
        uy = r[1] - l[1],
        uz = r[2] - l[2],
        vx = u[0] - d[0],
        vy = u[1] - d[1],
        vz = u[2] - d[2];
      let gx = uy * vz - uz * vy,
        gy = uz * vx - ux * vz,
        gz = ux * vy - uy * vx;
      const gl = Math.hypot(gx, gy, gz) || 1;
      gx /= gl;
      gy /= gl;
      gz /= gl;
      const [bx, bz] = c.b,
        [tu, tv] = pn.uv(c.s, c.v);
      O.v(
        x,
        y,
        z,
        gx,
        gy,
        gz,
        c.wet,
        bx,
        0,
        bz,
        CRAG,
        255 * sat(c.ao),
        255 * Math.max(0.75, sat(Lt.sky(x + bx * 5, z + bz * 5) * 1.6)),
        128 + 127 * bz,
        0.85 * pn.brk(c.s, c.v),
        255 * (c.k ?? 0.8),
        128 + 63 * clamp(c.tilt || 0, -1, 1),
        128,
        128 + 127 * -bx,
        tu,
        tv,
      );
    }
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = base + j * nx + i,
        b = a + 1,
        c = a + nx,
        d = c + 1;
      O.I.push(a, b, d, a, d, c);
    }
  const G = 4;
  for (let j = 0; j < ny - 1; j += G)
    for (let i = 0; i < nx - 1; i += G) {
      const i1 = Math.min(nx - 1, i + G),
        j1 = Math.min(ny - 1, j + G),
        a = base + j * nx + i,
        b = base + j * nx + i1,
        c = base + j1 * nx + i,
        d = base + j1 * nx + i1;
      O.I2.push(a, b, d, a, d, c);
    }
}

//
//
function abutment(O, R, Lt, sg) {
  const pn = sg < 0 ? panel(R, 'east', 36, 54, 0.85, 2.0) : panel(R, 'east', 12, 52, 0.85, 2.0);
  const seed = sg < 0 ? 11 : 23,
    OUT = sg < 0 ? 10 : 13,
    STEP = 0.3;
  const NI = 10,
    NF = Math.round(OUT / STEP),
    nx = NI + NF + 1;
  const yb = LIP.y1 - 3,
    NFV = Math.round((LIP.y0 + 1 - yb) / STEP),
    NC = 16,
    ny = NFV + NC + 1;
  //
  const ribs =
    sg < 0
      ? [
          [3.5, 3.5, 1.4, -0.2],
          [9, 4, 1.6, 0.2],
          [2.5, 2.5, 1.0, 0.62],
        ]
      : [
          [4, 4, 2.2, -0.2],
          [10.5, 4.5, 2.6, 0.1],
          [3, 3, 1.8, 0.46],
        ];
  const crown = (o) =>
    LIP.y0 +
    0.5 +
    1.4 * ss(1, 2, o) +
    1.6 * ss(5, 6.5, o) +
    1.2 * vn(o / 4, 1.3, seed) +
    0.6 * vn(o / 1.5, 5.1, seed) -
    2 * ss(OUT - 4, OUT, o);
  //
  const proud = (o, u) => {
    let m = 1.4 + 0.8 * vn(o / 6, u * 5, seed + 1);
    for (const [c, w, p, st] of ribs) {
      const a = (o - c - 1.5 * u) / w;
      m += p * Math.min(1, sat(1.3 - Math.abs(a)) * 1.4) * ss(st - 0.04, st + 0.06, u);
    }
    for (const [lu] of LEDGES[sg]) m += 0.8 * ss(lu - 0.02, lu + 0.04, u + 0.01 * o);
    //
    return m * (1 - ss(OUT - 7, OUT, o)) - 7 * ss(OUT - 5, OUT, o);
  };
  const bite = (u) => 0.5 + 1.6 * vn(u * 6, 3.3, seed + 2) + 0.5 * vn(u * 20, 7.3, seed + 3);
  //
  const plan = (q, u, rel) => {
    const ex = edgeX(sg, u) - sg * bite(u),
      ez = edgeZ(sg, u);
    if (q < NI) {
      //
      const t = q / NI,
        an = (t * Math.PI) / 2,
        pr = proud(0, u);
      const o = -1.8 * Math.cos(an) - 0.3 * rel * (1 - t);
      const z = ez - 5 + (5 + pr) * Math.sin(an);
      return [ex + sg * o, z, o];
    }
    const o = (q - NI) * STEP;
    //
    const swing = (sg < 0 ? 0.35 : 0.45) * o * ss(0, 4, o);
    return [ex + sg * o, ez + proud(o, u) + swing + rel * ss(0, 2.5, o), o];
  };
  grid(O, Lt, pn, nx, ny, (i, j) => {
    const q = sg > 0 ? i : nx - 1 - i,
      s = (sg > 0 ? q : nx - 1 - q) * STEP;
    const o0 = Math.max(0, (q - NI) * STEP),
      top = crown(o0) - (q < NI ? 1.2 * (1 - q / NI) : 0);
    let x, y, z, o, v, u;
    if (j <= NFV) {
      y = mix(yb, top - 0.8, j / NFV);
      u = (LIP.y0 - y) / H;
      v = top - y;
      const rel = pn.rel(s, v + 2);
      [x, z, o] = plan(q, clamp(u, -0.1, 1.1), rel);
      z -= 0.6 * (1 - ss(0, 1.5, top - 0.8 - y));
    } else {
      //
      const t = (j - NFV) / NC;
      u = (LIP.y0 - top) / H;
      const rel = pn.rel(s, 2);
      const [x0, z0, oo] = plan(q, clamp(u, -0.1, 1.1), rel);
      o = oo;
      const back = 12 * t;
      x = x0 + (q < NI ? sg * 0.5 * t : 0);
      z = z0 - back - 0.6;
      y =
        top -
        0.8 +
        1.0 * Math.sin((Math.min(1, t * 3) * Math.PI) / 2) -
        4.5 * ss(0.35, 1, t) +
        1.2 * vn(x / 3, z / 3, seed + 5) * ss(0, 0.2, t) +
        (q < NI ? -1.5 * t : 0);
      v = 2 - back * 0.5;
    }
    const near = 1 - ss(0, 5, o);
    const turn = q < NI ? -sg * 0.8 * (1 - q / NI) : -sg * 0.35;
    const bl = Math.hypot(turn, 1);
    return {
      p: [x, y, z],
      b: [turn / bl, 1 / bl],
      s,
      v: v + 4,
      wet: 0.15 + 0.4 * near,
      ao: 0.8 + 0.2 * ss(-1.5, 2, o),
      k: 0.5 + 0.5 * ss(0, 6, top - y),
      tilt: j > NFV ? 0.6 : 0,
    };
  });
}

//
function knob(O, R, Lt, K, n) {
  const pn = panel(R, 'east', 30 + n * 9, 48, 0.8, 0.9);
  const seed = 40 + n * 7,
    z0 = takeZ(K.x),
    top = LIP.y0 + K.up,
    bot = LIP.y0 - K.down * H - 3.5;
  const nx = 57,
    NF = Math.max(12, Math.round((top - bot) / 0.25)),
    NC = 10,
    ny = NF + NC + 1;
  const faces = Array.from({ length: 5 }, (_, k) => [k * 1.2566 + 0.6 * hs(k, 1, seed), 0.8 + 0.3 * hs(k, 2, seed)]);
  const poly = (an) => {
    let r = 9;
    for (const [a, d] of faces) {
      const c = Math.cos(an - a);
      if (c > 0.2) r = Math.min(r, d / c);
    }
    return Math.min(r, 1.3);
  };
  const sl = n % 2 ? -1 : 1;
  //
  const crownAt = (px, pz) => top + sl * 0.12 * px * K.r - 0.15 * pz * K.r - (sl * px < -0.3 ? 0.4 * K.up + 0.3 : 0);
  grid(
    O,
    Lt,
    pn,
    nx,
    ny,
    (i, j) => {
      const an = (i / (nx - 1)) * Math.PI * 2 + Math.PI,
        dx = Math.sin(an),
        dz = Math.cos(an),
        s = (i / (nx - 1)) * K.r * 6;
      let y,
        sc = 1,
        v;
      const cy = crownAt(dx, dz);
      if (j <= NF) {
        y = mix(bot, cy - 0.4, j / NF);
        v = top - y;
      } else {
        const t = (j - NF) / NC;
        sc = 1 - 0.95 * t;
        y = crownAt(dx * sc, dz * sc) + 0.25 * Math.sin(t * 3) + 0.25 * vn(dx * sc * 3, dz * sc * 3, seed);
        v = -t * 2.5;
      }
      const h = LIP.y0 - y,
        u = h / H;
      //
      const grow = y > LIP.y0 ? mix(1.1, 0.95, ss(LIP.y0, top, y)) : mix(1.1, 1.3, ss(0, K.down * 1.2, u));
      const course = 0.94 + 0.12 * hs(Math.floor((h + 1 + 0.5 * dx) / 2.2), 5, seed);
      const rel = pn.rel(s, v + 3) * (j <= NF ? 1 : 0.3);
      const r = K.r * 1.1 * poly(an) * grow * course * sc + rel * sc;
      const sink = ss(K.down * 0.4, K.down + 0.2, u);
      const cz = z0 + throwAt(Math.max(0, h)) * 0.7 - K.r * 0.9 - 5 * sink;
      const rz = dz > 0 ? r * 1.05 : r * (1.8 + 1.5 * ss(0, 3, h));
      const x = K.x + K.lean * ss(0, K.down, u) + dx * r * 1.3,
        z = cz + dz * rz;
      return {
        p: [x, y, z],
        b: [dx, dz],
        s,
        v: v + 4,
        wet: 0.2 + 0.25 * ss(-1, 2, h),
        ao: 1,
        k: 1,
        tilt: j > NF ? 0.7 : 0.2,
      };
    },
    true,
  );
}

export function lipCrags(hero, R, site, F, Lt) {
  if (!hero || !R?.crag) return;
  try {
    const O = hero.O;
    abutment(O, R, Lt, -1);
    abutment(O, R, Lt, 1);
    /*falls:lower*/
    //
    let sd = 977;
    const Rn = () => (sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296;
    const B = [],
      put = (x, y, z, r) => B.push(x, y, z, r, Rn() * 6.28, (Rn() - 0.5) * 0.8, Rn(), (Rn() * 12) | 0);
    for (const sg of [-1, 1]) {
      const ex = edgeX(sg, 0),
        ez = edgeZ(sg, 0);
      put(ex + sg * 3, LIP.y0 + 2.2, ez - 2.5, 2.4);
      put(ex + sg * 6.5, LIP.y0 + 3.4, ez - 1, 2.6);
      put(ex + sg * 0.2, LIP.y0 + 0.3, ez - 5.5, 1.8);
      for (let k = 0; k < 9; k++) {
        const o = -1.5 + Rn() * 7,
          b = 1 + Rn() * 9;
        put(
          ex + sg * o,
          LIP.y0 + (o < 0 ? -0.2 : 0.7 + 1.4 * ss(1, 2, o) + 1.6 * ss(5, 6.5, o) - 3.5 * ss(4, 11, b)),
          ez - b,
          0.7 + 1.1 * Rn(),
        );
      }
    }
    for (const K of []) {
      const z = takeZ(K.x);
      put(K.x - K.r * 0.9, LIP.y0 + 0.1, z - K.r * 2.6 - 1, K.r * 0.8);
      put(K.x + K.r * 0.7, LIP.y0 - 0.1, z - K.r * 3 - 2.5, K.r * 0.55);
    }
    cragStones(O, Float32Array.from(B), B.length / 8, Lt);
  } catch (e) {
    console.warn('mix drop crag:', e?.stack || e);
  }
}
