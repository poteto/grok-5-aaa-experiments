import { X, add, sub, scale, madd, len, norm, mix3, MATS, makeRng } from '../../../gen/kit.js';
import { noise, fbm, clamp, mix, ss, CORRIDOR } from '../../../layout.js';
import { C, mk, woodCol, potShape, pot, trowel, stroke, write } from '../../../gen/props-tools.js';
import { W, TANK, TAP, STAGE, BENCH } from '../../../gen/arch-wing-plan.js';
import * as G from '../../../gen/props-geo.js';

const {
  Obj,
  TAU,
  cmix,
  ck,
  sc3,
  lathe,
  rod,
  tube,
  surf,
  sheet,
  spline,
  timber,
  blk,
  strap,
  plate,
  clod,
  dome,
  torus,
  fillet,
} = G;
const PI = Math.PI,
  H90 = PI / 2,
  sin = Math.sin,
  cos = Math.cos;

const SOFT = 'dressASoft';
MATS[SOFT] ??= [0.3, 0.25, 0.18];
const K = { cloth: 0, hessian: 1, straw: 2, paper: 3, canvas: 4, fibre: 6 };
const soft = (o, kind, col, rng, wear = 0, soil = 0, wet = 0) =>
  o.s(SOFT, col, [wear, soil, wet, K[kind] + 0.9 * rng()], 1, 0.2);
const WOODS = [
  [0.13, 0.085, 0.05],
  [0.11, 0.075, 0.048],
  [0.15, 0.105, 0.066],
  [0.1, 0.072, 0.052],
  [0.125, 0.1, 0.078],
];
const LOAM = [0.062, 0.044, 0.031];

function boards(o, rng, base, copt = {}, mat = 'wood', ex = [0.08, 0.06, 0.04]) {
  return (a, b, w, t, opt = {}) => {
    const col = ck(base || rng.pick(WOODS), rng.range(0.85, 1.15));
    const m = o.s(mat, col, [ex[0], ex[1], ex[2], rng()], 1, 0.35);
    let c = woodCol(rng, col, copt);
    if (mat === 'paint') {
      const sd = rng() * 40;
      c = (u, p, n, cc) => {
        const q = noise(p[0] * 4 + sd + p[1] * 3, p[2] * 4 + p[1] * 2, 3);
        sc3(
          cc,
          cmix(
            cmix(ck(col, 0.85 + 0.3 * q), LOAM, clamp(copt.dirt(p) * (0.6 + 0.8 * q), 0, 0.8)),
            C.damp,
            0.6 * ss(0.25, 0, p[1]),
          ),
        );
        cc[4] = clamp(cc[4] + copt.wear(p), 0, 1);
      };
    }
    return timber(m, a, b, w, t, { bev: Math.min(0.006, Math.min(w, t) * 0.2), worn: 0.004, ...opt, col: c });
  };
}
const iron = (o, rng) => o.s('iron', [0.06, 0.055, 0.05], [0.5, 0, 0.05, rng()], 1, 0.4);
const nail = (m, p, d, r = 0.006) => dome(m, p, d, r, r * 0.4, 6);

const logn = (rng, med, s = 0.5, lo = 0.4, hi = 2.6) => med * clamp(Math.exp(s * rng.gauss()), lo, hi);

function mound(o, rng, rx, rz, src, { cell, repose = 0.62, wet = 0.2, clods, cs, mask, rough = 1 }) {
  const nx = Math.ceil((2 * rx) / cell),
    nz = Math.ceil((2 * rz) / cell),
    W = nx + 1,
    A = new Float32Array(W * (nz + 1)),
    sd = rng() * 50;
  const X_ = (i) => -rx + i * cell,
    Z_ = (j) => -rz + j * cell;
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++)
      A[j * W + i] = Math.max(0, src(X_(i), Z_(j)) * (0.85 + 0.3 * fbm(X_(i) * 5 + sd, Z_(j) * 5, 3, 2)));
  const lim = repose * cell;
  for (let it = 0; it < 14; it++)
    for (let j = 1; j < nz; j++)
      for (let i = 1; i < nx; i++) {
        const k = j * W + i;
        for (const q of [k + 1, k - 1, k + W, k - W]) {
          const d = A[k] - A[q] - lim;
          if (d > 0) {
            A[k] -= d * 0.22;
            A[q] += d * 0.22;
          }
        }
      }
  const H = (x, z) => {
    const fx = clamp((x + rx) / cell, 0, nx - 0.001),
      fz = clamp((z + rz) / cell, 0, nz - 0.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * W + i;
    return mix(mix(A[k], A[k + 1], u), mix(A[k + W], A[k + W + 1], u), v);
  };
  const m = o.s('soil', LOAM, [0, 0.02, wet, rng()], 1, 0);
  const fine = (x, z) => (noise(x * 26 + sd, z * 26, 5) - 0.5) * 0.8 + (noise(x * 11, z * 11 + sd, 6) - 0.5) * 1.1;
  surf(
    m,
    nx,
    nz,
    (u, v, i, j) => {
      const x = X_(i),
        z = Z_(j),
        h = A[j * W + i];
      let px = x,
        pz = z;
      if (mask) [px, pz] = mask(x, z);
      return [px, h > 0.002 ? h + fine(x, z) * Math.min(0.03, h * 0.6) * rough : -0.004, pz, x, z];
    },
    {
      up: [0, 1, 0],
      ck: 2,
      cavAO: 0.4,
      skip: (i, j) => {
        const k = j * W + i;
        return A[k] + A[k + 1] + A[k + W] + A[k + W + 1] < 0.004;
      },
      col: (u, v, p, c, i, j) => {
        const n = noise(p[0] * 12 + sd, p[2] * 12, 8);
        sc3(c, LOAM, (0.8 + 0.5 * n) * (0.9 + 0.3 * ss(0, 0.15, A[j * W + i])));
        c[6] = wet * (0.6 + 0.8 * n);
      },
    },
  );
  for (let i = 0, t = 0; i < clods && t < clods * 6; t++) {
    const x = rng.range(-rx, rx),
      z = rng.range(-rz, rz),
      h = H(x, z);
    if (h < 0.006) continue;
    i++;
    const r = logn(rng, cs, 0.55) * (1.25 - 0.5 * ss(0, 0.2, h));
    m.col = ck(LOAM, rng.range(0.8, 1.5));
    clod(m, [x, h - r * 0.1, z], r, t + sd, rng.range(0.5, 0.8), r > 0.018 ? 6 : 5);
  }
  return H;
}

function scatter(o, rng, c, n, sx, sz, ok) {
  const m = o.s('soil', LOAM, [0, 0, 0.15, rng()], 1, 0);
  for (let i = 0; i < n; i++) {
    const x = c[0] + rng.gauss() * sx,
      z = c[1] + rng.gauss() * sz;
    if (!ok(x, z)) continue;
    const q = logn(rng, 0.01, 0.6);
    m.col = ck(LOAM, rng.range(0.8, 1.5));
    clod(m, [x, q * 0.1, z], q, i, 0.55, 5);
  }
}

function drape(nu, nv, rest, start, pin, mass, { wall, T = 0.6, hz = 480, bend = 6e-3, mu = 0.45 }) {
  const W = nu + 1,
    N = W * (nv + 1),
    P = new Float64Array(N * 3),
    Q = new Float64Array(N * 3),
    V = new Float64Array(N * 3),
    w = new Float64Array(N),
    R = [],
    E = [],
    pins = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const k = j * W + i,
        u = i / nu,
        v = j / nv,
        f = pin(i, j);
      R.push(rest(u, v));
      P.set(f || start(u, v, i, j), k * 3);
      if (f) pins.push(k);
      else w[k] = 1 / mass(u, v);
    }
  const link = (a, b, c) => E.push(a, b, len(sub(R[a], R[b])), c);
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const k = j * W + i;
      if (i < nu) link(k, k + 1, 0);
      if (j < nv) link(k, k + W, 0);
      if (i < nu && j < nv) {
        link(k, k + W + 1, 2e-4);
        link(k + 1, k + W, 2e-4);
      }
      if (i < nu - 1) link(k, k + 2, bend);
      if (j < nv - 1) link(k, k + 2 * W, bend);
    }
  const C = Float64Array.from(E),
    dt = 1 / hz,
    Tt = [];
  for (let k = 0; k < N; k++)
    if (w[k]) {
      let b = pins[0],
        d = 1e9;
      for (const p of pins) {
        const e = len(sub(R[k], R[p]));
        if (e < d) {
          d = e;
          b = p;
        }
      }
      Tt.push(k, b, d * 1.01);
    }
  let vmax = 0;
  for (let s = 0; s < T * hz; s++) {
    vmax = 0;
    for (let k = 0; k < N; k++) {
      if (!w[k]) continue;
      const q = k * 3;
      V[q + 1] -= 9.81 * dt;
      for (let c = 0; c < 3; c++) {
        Q[q + c] = P[q + c];
        P[q + c] += V[q + c] * dt;
      }
    }
    for (let e = 0; e < C.length; e += 4) {
      const a = C[e],
        b = C[e + 1],
        ws = w[a] + w[b];
      if (!ws) continue;
      const A = a * 3,
        B = b * 3;
      const dx = P[B] - P[A],
        dy = P[B + 1] - P[A + 1],
        dz = P[B + 2] - P[A + 2],
        l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
      const f = (l - C[e + 2]) / l / (ws + C[e + 3] * hz * hz),
        fa = f * w[a],
        fb = f * w[b];
      P[A] += dx * fa;
      P[A + 1] += dy * fa;
      P[A + 2] += dz * fa;
      P[B] -= dx * fb;
      P[B + 1] -= dy * fb;
      P[B + 2] -= dz * fb;
    }
    for (let e = 0; e < Tt.length; e += 3) {
      const a = Tt[e] * 3,
        b = Tt[e + 1] * 3,
        dx = P[a] - P[b],
        dy = P[a + 1] - P[b + 1],
        dz = P[a + 2] - P[b + 2],
        l = Math.hypot(dx, dy, dz);
      if (l > Tt[e + 2]) {
        const f = Tt[e + 2] / l;
        P[a] = P[b] + dx * f;
        P[a + 1] = P[b + 1] + dy * f;
        P[a + 2] = P[b + 2] + dz * f;
      }
    }
    for (let k = 0; k < N; k++) {
      if (!w[k]) continue;
      const q = k * 3,
        d = wall - P[q + 2];
      if (d > 0) {
        P[q + 2] = wall;
        const tx = P[q] - Q[q],
          ty = P[q + 1] - Q[q + 1],
          t = Math.hypot(tx, ty),
          r = t > 0 ? Math.min(1, (mu * d) / t) : 0;
        P[q] -= tx * r;
        P[q + 1] -= ty * r;
      }
      for (let c = 0; c < 3; c++) V[q + c] = clamp((P[q + c] - Q[q + c]) * hz * 0.95, -1, 1);
      vmax = Math.max(vmax, Math.hypot(V[q], V[q + 1], V[q + 2]));
    }
  }
  let sm = 0,
    pk = 0,
    n = 0;
  for (let e = 0; e < C.length; e += 4)
    if (!C[e + 3]) {
      const a = C[e] * 3,
        b = C[e + 1] * 3,
        r = Math.abs(Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]) / C[e + 2] - 1);
      sm += r;
      pk = Math.max(pk, r);
      n++;
    }
  return {
    at: (i, j) => {
      const k = (j * W + i) * 3;
      return [P[k], P[k + 1], P[k + 2]];
    },
    stats: { mean: sm / n, peak: pk, vmax },
  };
}

const gridAt = (D, nu, nv) => (u, v) => {
  const x = clamp(u, 0, 1) * nu,
    y = clamp(v, 0, 1) * nv,
    i = Math.min(nu - 1, x | 0),
    j = Math.min(nv - 1, y | 0),
    s = x - i,
    t = y - j;
  const wt = (t) => [
      -0.5 * t + t * t - 0.5 * t * t * t,
      1 - 2.5 * t * t + 1.5 * t * t * t,
      0.5 * t + 2 * t * t - 1.5 * t * t * t,
      -0.5 * t * t + 0.5 * t * t * t,
    ],
    a = wt(s),
    b = wt(t),
    o = [0, 0, 0];
  for (let n = 0; n < 4; n++)
    for (let m = 0; m < 4; m++) {
      const p = D(clamp(i + m - 1, 0, nu), clamp(j + n - 1, 0, nv)),
        k = a[m] * b[n];
      o[0] += p[0] * k;
      o[1] += p[1] * k;
      o[2] += p[2] * k;
    }
  return o;
};

function slab(o, rng, col, q, out, colf) {
  const m = o.s('paint', col, [0.5, 0.04, 0.05, rng()], 1, 0.4);
  rng();
  sheet(
    m,
    6,
    2,
    (u, v) => mix3(mix3(q[0], q[1], u), mix3(q[3], q[2], u), mix(0.02, 0.98, v)),
    (u, v) => 0.022 * (u === 0 || u === 1 || v === 0 || v === 1 ? 0.8 : 1),
    { up: out, swap: true, su: len(sub(q[1], q[0])), sv: len(sub(q[3], q[0])), col: (u, v, p, c) => colf(p, c) },
  );
}

function barrow(rng, paint = [0.065, 0.095, 0.08], load = 0.9) {
  return mk((o) => {
    const R = 0.23,
      wx = 0.62,
      railY = (x) => mix(0.52, R, (x + 0.85) / (wx + 0.85)),
      railZ = (x) => mix(0.29, 0.075, clamp((x + 0.85) / (wx + 0.85), 0, 1.1));
    const dirt = (p, n) => 0.15 + 0.5 * ss(0.45, 0.25, p[1]);
    const frame = boards(
      o,
      rng,
      ck(paint, 0.8),
      { dirt, wear: (p) => 0.5 * ss(-0.5, -0.8, p[0]) + 0.2 },
      'paint',
      [0.25, 0.05, 0.05],
    );
    const bare = boards(o, rng, null, { dirt, foot: 0, grey: 0.35 });
    for (const s of [-1, 1]) {
      const pts = spline(
        [
          [-0.92, railY(-0.92) + 0.01, s * railZ(-0.92)],
          [-0.6, railY(-0.6), s * railZ(-0.6)],
          [-0.1, railY(-0.1), s * railZ(-0.1)],
          [0.35, railY(0.35), s * railZ(0.35)],
          [wx + 0.09, R - 0.005, s * 0.075],
        ],
        0.08,
      );
      const m = o.s('paint', ck(paint, 0.85), [0.3, 0.05, 0.05, rng()], 1, 0.4),
        sd = rng() * 9;
      strap(m, pts, 0.048, 0.068, [0, 0, 1], {
        bev: 0.01,
        soft: 2,
        k: (t) => (t < 0.16 ? [mix(0.72, 1, t / 0.16), mix(0.55, 1, ss(0, 0.16, t))] : [1, mix(1, 0.8, ss(0.7, 1, t))]),
        col: (t, k, p, n, c) => {
          const h = ss(0.2, 0.08, t),
            q = noise(t * 9 + sd, k, 2);
          sc3(c, cmix(ck(paint, 0.8 + 0.25 * q), [0.2, 0.13, 0.075], h), 1);
          c[4] = 0.3 + 0.7 * h + 0.3 * ss(0.8, 1, t);
        },
      });
      const lx = -0.3,
        lz = s * railZ(lx),
        top = [lx, railY(lx), lz],
        foot = [lx - 0.07, 0.0, s * (railZ(lx) + 0.03)];
      frame(foot, top, 0.045, 0.05, { up: [1, 0, 0], n: 3, taper: (u) => [mix(0.8, 1, u), 1] });
      frame(
        [lx - 0.05, 0.14, s * (railZ(lx) + 0.02)],
        [lx + 0.2, railY(lx + 0.2) - 0.01, s * railZ(lx + 0.2)],
        0.03,
        0.035,
        { up: [0, 0, 1], n: 2 },
      );
      const im = iron(o, rng);
      blk(im, [foot[0] + 0.005, 0.03, foot[2]], [0.05, 0.06, 0.056], 0.004);
      blk(im, [wx, R, s * 0.075], [0.1, 0.064, 0.054], 0.005);
      for (const dx of [-0.04, 0.04]) G.hexNut(im, [wx + dx * 0.8, R, s * 0.102], [0, 0, s], 0.011, 0.01);
      nail(im, [lx, railY(lx), lz + s * 0.026], [0, 0, s], 0.012);
    }
    for (const x of [-0.3, 0.0, 0.28]) frame([x, railY(x), -railZ(x)], [x, railY(x), railZ(x)], 0.05, 0.04, { n: 1 });
    frame([-0.345, 0.17, -railZ(-0.3) - 0.01], [-0.345, 0.17, railZ(-0.3) + 0.01], 0.03, 0.04, { n: 1 });
    const wh = o.R(wx, R, 0, 0, H90, 0),
      spin = rng() * TAU;
    const ring = (r0, r1, w, b = 0.004) => [
      [r0 + b, -w],
      [r1 - b, -w],
      [r1, -w + b],
      [r1, w - b],
      [r1 - b, w],
      [r0 + b, w],
      [r0, w - b],
      [r0, -w + b],
      [r0 + b, -w],
    ];
    lathe(wh.s('iron', [0.07, 0.05, 0.04], [0.8, 0, 0.1, rng()], 1, 0.3), ring(R - 0.012, R, 0.024, 0.003), 40, {
      crease: 0.5,
      col: (r, y, a, i, c) => sc3(c, cmix([0.09, 0.055, 0.035], LOAM, 0.5 * noise(a * 3, 1, 4))),
    });
    lathe(wh.s('paint', paint, [0.4, 0, 0.05, rng()], 1, 0.4), ring(R - 0.055, R - 0.011, 0.021, 0.006), 40, {
      crease: 0.5,
      col: (r, y, a, i, c) => {
        sc3(c, cmix(paint, LOAM, 0.35 * noise(a * 4, r * 20, 7)));
        c[4] = 0.4 + 0.4 * noise(a * 6, 3, 1);
      },
    });
    const wm = wh.s('wood', [0.16, 0.1, 0.06], [0.2, 0, 0, rng()]);
    lathe(
      wm,
      [
        [0, -0.06],
        [0.035, -0.06],
        [0.045, -0.05],
        [0.055, -0.02],
        [0.055, 0.02],
        [0.045, 0.05],
        [0.035, 0.06],
        [0, 0.06],
      ],
      14,
      { crease: 0.6 },
    );
    for (const y of [-0.045, 0.045]) torus(iron(wh, rng), 0.047, 0.006, 14, 4, { y });
    rod(iron(wh, rng), [0, -0.11, 0], [0, 0.11, 0], 0.012, 8);
    for (let i = 0; i < 10; i++) {
      const a = spin + (i / 10) * TAU,
        d = [cos(a), 0, sin(a)];
      rod(
        wh.s('paint', ck(paint, rng.range(0.85, 1.15)), [0.45, 0, 0, rng()], 1, 0.3),
        scale(d, 0.045),
        scale(d, R - 0.05),
        [
          [0.014, 0],
          [0.016, 0.03],
          [0.012, R - 0.1],
        ],
        6,
        { sx: 1.2, sz: 0.8 },
      );
    }
    const y0 = 0.4,
      y1 = 0.68,
      bx0 = -0.36,
      bx1 = 0.26,
      bz = 0.2,
      tx0 = -0.46,
      tx1 = 0.5,
      tz = 0.33;
    const lift = (x) => y0 + (x - bx0) * -0.06;
    const A = [bx0, lift(bx0), -bz],
      Bq = [bx1, lift(bx1), -bz],
      Cq = [bx1, lift(bx1), bz],
      D = [bx0, lift(bx0), bz];
    const ty = (x) => y1 + (x - tx0) * 0.05;
    const A2 = [tx0, ty(tx0), -tz],
      B2 = [tx1, ty(tx1), -tz],
      C2 = [tx1, ty(tx1), tz],
      D2 = [tx0, ty(tx0), tz];
    for (const x of [-0.25, 0.2])
      for (const s of [-1, 1]) bare([x, railY(x), s * railZ(x)], [x, lift(x), s * railZ(x)], 0.05, 0.05, { n: 1 });
    for (let i = 0; i < 4; i++) {
      const z = mix(-bz, bz, (i + 0.5) / 4);
      bare([bx0 - 0.01, lift(bx0), z], [bx1 + 0.01, lift(bx1), z], bz / 2 - 0.004, 0.022, { n: 2 });
    }
    const side = (a, b, c, d, out, n = 2) => {
      for (let i = 0; i < n; i++) {
        const v0 = i / n,
          v1 = (i + 1) / n,
          col = ck(paint, rng.range(0.85, 1.2)),
          sd = rng() * 20;
        slab(o, rng, col, [mix3(a, d, v0), mix3(b, c, v0), mix3(b, c, v1), mix3(a, d, v1)], out, (p, cc) => {
          const q = fbm(p[0] * 5 + sd + p[2] * 3, p[1] * 6, 4, 2),
            low = ss(y0 + 0.16, y0, p[1]);
          sc3(cc, cmix(ck(col, 0.8 + 0.4 * q), LOAM, clamp(0.1 + low * 0.7 + ss(0.45, 0.7, q) * 0.5, 0, 0.8)));
          cc[4] = clamp(0.5 + 0.5 * ss(y1 - 0.1, y1 + 0.04, p[1]) + 0.4 * low + (q - 0.5) * 0.8, 0, 1);
        });
      }
      bare(madd(d, out, 0.004), madd(c, out, 0.004), 0.036, 0.03, { n: 5, up: [0, 1, 0] });
      for (const u of [0.22, 0.78]) {
        const p = madd(mix3(a, b, u), out, 0.022),
          q = madd(mix3(d, c, u), out, 0.022);
        frame(p, q, 0.045, 0.022, { up: out, n: 2 });
        const im = iron(o, rng);
        for (const v of [0.25, 0.75]) nail(im, madd(mix3(p, q, v), out, 0.011), out, 0.009);
      }
    };
    side(
      D,
      Cq,
      C2,
      D2,
      [0, -0.4, 1].map((v) => v / 1.077),
    );
    side(
      Bq,
      A,
      A2,
      B2,
      [0, -0.4, -1].map((v) => v / 1.077),
    );
    side(Cq, Bq, B2, C2, norm([1, -0.7, 0]));
    side(A, D, D2, A2, norm([-1, -0.3, 0]));
    for (const [p, q] of [
      [A, A2],
      [Bq, B2],
      [Cq, C2],
      [D, D2],
    ]) {
      const im = iron(o, rng);
      timber(im, mix3(p, q, 0.08), mix3(p, q, 0.92), 0.026, 0.026, { n: 1, bev: 0.006, up: [0, 0, 1] });
    }
    const ext = (y) => {
      const v = clamp((y - y0) / (y1 - y0), 0, 1);
      return [mix(bx0, tx0, v) + 0.015, mix(bx1, tx1, v) - 0.015, mix(bz, tz, v) - 0.015];
    };
    let H;
    {
      const base = y1 - 0.09,
        [ex0, ex1, ez] = ext(base),
        cx = (ex0 + ex1) / 2,
        hx = (ex1 - ex0) / 2;
      const g = o.T(cx, base, 0);
      const h = mound(
        g,
        rng,
        hx,
        ez,
        (x, z) => {
          const e = Math.max(Math.abs(x) / hx, Math.abs(z) / ez);
          const body =
            0.2 * load * Math.pow(Math.max(0, 1 - ((x - 0.16) / (hx * 1.0)) ** 2 - (z / (ez * 1.6)) ** 2), 0.8);
          const dug = 0.14 * Math.exp(-(((x + 0.24) / 0.2) ** 2 + (z / 0.3) ** 2));
          return 0.03 + Math.max(0, body - dug) * ss(1.08, 0.85, e);
        },
        { cell: 0.022, clods: 110, cs: 0.013, wet: 0.25, rough: 1.1, repose: 0.75 },
      );
      H = (x, z) => base + h(x - cx, z);
    }
    return { H };
  });
}

function riddle(rng, left = 14, R = 0.22, H = 0.09) {
  return mk((o) => {
    const col = [0.17, 0.125, 0.08],
      sd = rng() * 20,
      t = 0.009;
    const m = o.s('wood', col, [0.2, 0, 0.05, rng()], 1, 0.3);
    const wc = (r, y, a, i, c) => {
      const q = noise(a * 3 + sd, y * 20, 3);
      sc3(c, cmix(ck(col, 0.8 + 0.35 * q), LOAM, (i > 5 ? 0.45 : 0.1) + 0.3 * ss(0.04, 0, y)));
    };
    const v0 = m.n;
    lathe(
      m,
      [
        [R - t, 0],
        [R, 0],
        [R + 0.002, H * 0.5],
        [R, H],
        [R - t, H],
        [R - t, H * 0.5],
        [R - t, 0.001],
      ],
      40,
      { col: wc, crease: 0.5, uvr: R, bump: (a) => 0.004 * cos(2 * a + sd) },
    );
    lathe(
      m,
      [
        [R - 0.002, 0.004],
        [R + 0.008, 0.004],
        [R + 0.009, 0.03],
        [R - 0.002, 0.034],
      ],
      40,
      { col: wc, crease: 0.5, uvr: R },
    );
    lathe(
      m,
      [
        [R - 0.002, H * 0.5],
        [R + 0.006, H * 0.5],
        [R + 0.006, H],
        [R - 0.002, H],
      ],
      6,
      { a0: sd % 3, a1: (sd % 3) + 0.5, col: wc },
    );
    for (let i = v0; i < m.n; i++) {
      const q = i * 20 + 6,
        u = m.d[q];
      m.d[q] = m.d[q + 1];
      m.d[q + 1] = u;
    }
    const bm = o.s('brass', C.brass, [0.3, 0, 0, 0.4]);
    for (let i = 0; i < 4; i++) {
      const a = (sd % 3) + 0.08 + i * 0.11,
        d = [cos(a), 0, -sin(a)];
      nail(bm, [d[0] * (R + 0.006), H * (0.65 + 0.2 * (i % 2)), d[2] * (R + 0.006)], d, 0.006);
    }
    const w = o.s('metal', [0.16, 0.13, 0.11], [0.6, 0, 0, 0.3], 1, 0),
      n = 16,
      p = (2 * R) / n;
    for (let i = 1; i < n; i++) {
      const s = -R + i * p,
        l = Math.sqrt(R * R - s * s) - 0.004;
      for (const k of [0, 1]) {
        const pts = [0, 0.5, 1].map((u) => {
          const q = mix(-l, l, u),
            y = 0.022 - 0.012 * (1 - (q * q + s * s) / (R * R)) + k * 0.003;
          return k ? [s, y, q] : [q, y, s];
        });
        tube(w, pts, 0.0022, 3);
      }
    }
    const sm = o.s('soil', [0.09, 0.07, 0.055], [0, 0, 0.1, rng()], 1, 0);
    for (let i = 0; i < left; i++) {
      const [x, z] = rng.inDisc(),
        r = logn(rng, 0.016, 0.4);
      sm.col = rng() < 0.35 ? ck([0.16, 0.14, 0.12], rng.range(0.7, 1.2)) : ck(LOAM, 1.3);
      clod(sm, [x * R * 0.6 + 0.04, 0.02 + r * 0.3, z * R * 0.6], r, i * 3.1, 0.7, 6);
    }
    const fm = soft(o, 'fibre', [0.16, 0.12, 0.08], rng);
    for (let i = 0; i < 5; i++) {
      const [x, z] = rng.inDisc(),
        a = rng() * 6;
      tube(
        fm,
        [0, 1, 2, 3].map((k) => [
          x * 0.12 + cos(a + k * 0.4) * k * 0.03,
          0.025 + 0.006 * sin(k * 2),
          z * 0.12 + sin(a + k * 0.4) * k * 0.03,
        ]),
        0.003,
        3,
      );
    }
  });
}

function spade(rng, L = 0.9) {
  return mk((o) => {
    const st = o.s('metal', [0.2, 0.2, 0.2], [0.4, 0, 0.1, rng()], 1, 0.3),
      bw = 0.095,
      bh = 0.28;
    sheet(
      st,
      6,
      6,
      (u, v) => {
        const s = u * 2 - 1;
        return [s * bw * mix(0.92, 1, v), v * bh + 0.01 * s * s * (1 - v), 0.018 * s * s - 0.01 * v];
      },
      0.005,
      {
        up: [0, 0, 1],
        su: 0.19,
        sv: 0.28,
        col: (u, v, p, c) => {
          const q = noise(u * 6, v * 6, 3);
          sc3(
            c,
            cmix(
              cmix([0.32, 0.32, 0.31], [0.1, 0.08, 0.065], ss(0.1, 0.5, v + (q - 0.5) * 0.4)),
              LOAM,
              0.5 * ss(0.5, 0.8, q) * ss(0.2, 0.6, v),
            ),
          );
          c[4] = 0.2 + 0.6 * v;
        },
      },
    );
    rod(st, [-bw, bh, 0.0], [bw, bh, 0.0], 0.008, 6);
    rod(
      st,
      [0, bh - 0.08, -0.004],
      [0, bh + 0.2, -0.004],
      [
        [0.012, 0],
        [0.024, 0.08],
        [0.021, 0.28],
      ],
      8,
    );
    const ash = [0.17, 0.115, 0.07],
      w = o.s('wood', ash, [0.4, 0, 0, rng()], 1, 0.2);
    rod(
      w,
      [0, bh + 0.18, -0.004],
      [0, L - 0.14, -0.004],
      [
        [0.019, 0],
        [0.018, 0.3],
        [0.017, L - 0.14 - bh - 0.18],
      ],
      10,
      {
        uvr: 0.018,
        col: (r, y, a, i, c) => sc3(c, cmix(LOAM, ash, ss(-0.05, 0.2, y)), 0.9 + 0.2 * noise(a * 2, y * 8)),
      },
    );
    for (const s of [-1, 1])
      tube(
        w,
        spline(
          [
            [0, L - 0.16, -0.004],
            [s * 0.03, L - 0.1, -0.004],
            [s * 0.055, L - 0.05, -0.004],
            [s * 0.058, L, -0.004],
          ],
          0.02,
        ),
        0.013,
        6,
        { flat: 0.7, hint: [1, 0, 0] },
      );
    rod(
      w,
      [-0.07, L, -0.004],
      [0.07, L, -0.004],
      [
        [0, 0],
        [0.014, 0.004],
        [0.016, 0.07],
        [0.014, 0.136],
        [0, 0.14],
      ],
      8,
      { uvr: 0.015 },
    );
  });
}

function sack(rng, R, H) {
  return mk((o) => {
    const sd = rng() * 30,
      top = 0.75,
      sq = 0.72,
      col = [0.155, 0.125, 0.09],
      lean = 0.05;
    const m = soft(o, 'hessian', col, rng, 0.1, 0, 0.05);
    const fold = (a, t) =>
      sin(a * 6 + sd + t * 4) * 0.5 +
      (Math.abs(sin(a * 4.5 - t * 7 + sd * 2)) - 0.6) * 0.7 +
      (noise(cos(a) * 2.5 + sd, sin(a) * 2.5 + t * 9, 4) - 0.5) * 1.6 +
      0.25 * sin(t * 26 + 3 * sin(a * 2 + sd)) * ss(0.5, 0.1, t);
    const prof = (t) =>
      mix(0.9, 1.12, ss(0, 0.1, t)) *
      (1 + 0.06 * sin(PI * clamp(t * 2, 0, 1))) *
      (1 - 0.22 * ss(0.15, 1, t)) *
      (1 + 0.12 * ss(0.5, 0.8, t));
    const P = (a, t, e = 0) => {
      const amp = 0.045 + (0.07 * t) / top;
      const c = cos(a),
        s = sin(a),
        box = 1 / Math.pow(Math.abs(c) ** 3 + Math.abs(s) ** 3, 1 / 3);
      const r = R * prof(t) * box * (1 + amp * fold(a, t)) + e,
        k = t * t;
      return [c * r + lean * k, t * H + (0.035 * sin(a + sd) * t + 0.012 * sin(a * 3 + sd) * t), -s * r * sq];
    };
    const colf = (u, v, p, c) => {
      const q = fbm(p[0] * 7 + sd + p[2] * 4, p[1] * 7, 5, 2);
      let k = ck(col, 0.82 + 0.36 * q);
      if (Math.abs(((u * 2 + 0.13) % 1) - 0.5) < 0.03) k = cmix(k, [0.1, 0.045, 0.035], 0.55);
      sc3(c, cmix(k, LOAM, 0.55 * ss(0.14, 0, p[1] + (q - 0.5) * 0.1)));
      c[5] = clamp(0.5 * ss(0.5, 0.75, q) + 0.5 * ss(0.12, 0, p[1]), 0, 1);
    };
    const nu = 56,
      nv = 22,
      circ = TAU * R;
    surf(m, nu, nv, (u, v) => [...P(u * TAU, v * top), u * circ, v * top * H], {
      wrap: true,
      out: [0, H * 0.4, 0],
      col: colf,
      cavAO: 0.5,
    });
    surf(
      m,
      nu,
      1,
      (u, v) => {
        const p = P(u * TAU, 0);
        return [p[0] * (1 - v), 0, p[2] * (1 - v)];
      },
      { up: [0, -1, 0] },
    );
    const cuff = (a) => 0.09 + 0.025 * sin(a * 2 + sd) + 0.008 * sin(a * 5);
    surf(
      m,
      nu,
      12,
      (u, v) => {
        const a = u * TAU,
          L = cuff(a);
        let t,
          e,
          dy = 0;
        if (v < 0.25) {
          const w = v / 0.25;
          t = top;
          e = mix(-0.014, 0.014, ss(0.3, 1, w));
          dy = w < 0.5 ? -0.07 * (1 - w * 2) : 0.012 * sin((w - 0.5) * 2 * PI);
        } else {
          const w = (v - 0.25) / 0.75;
          t = top - (w * L) / H;
          e = 0.012 + 0.014 * w * w + 0.005 * sin(a * 9 + sd) * w;
        }
        const p = P(a, t, e);
        return [p[0], p[1] + dy, p[2], u * circ, v * 0.15];
      },
      {
        wrap: true,
        flip: true,
        col: (u, v, p, c) => {
          colf(u, v, p, c);
          c[5] = Math.max(c[5], 0.25);
          for (let i = 0; i < 3; i++) c[i] *= 1.08;
        },
        cavAO: 0.5,
      },
    );
    const sm = o.s('soil', LOAM, [0, 0, 0.2, rng()], 1, 0);
    surf(
      sm,
      32,
      6,
      (u, v) => {
        const p = P(u * TAU, top, -0.008),
          k = 1 - v,
          x = p[0] * k + lean * top * top * v,
          z = p[2] * k;
        return [
          x,
          mix(p[1] - 0.025, H * top + 0.01, ss(0, 0.8, v)) -
            0.03 * Math.exp(-((x - 0.06) ** 2 + z * z) / 0.006) +
            0.025 * (noise(x * 25 + sd, z * 25, 2) - 0.5) * ss(0, 0.3, v),
          z,
          x,
          z,
        ];
      },
      {
        up: [0, 1, 0],
        wrap: true,
        col: (u, v, p, c) => {
          sc3(c, LOAM, 0.9 + 0.5 * noise(p[0] * 30, p[2] * 30));
          c[3] = mix(0.6, 1, ss(0, 0.3, v));
        },
      },
    );
    for (let i = 0; i < 14; i++) {
      const [x, z] = rng.inDisc();
      clod(sm, [x * R * 0.4 - 0.05 + lean * 0.5, H * top + 0.005, z * R * 0.3], logn(rng, 0.011), i, 0.6, 5);
    }
  });
}

function crock(rng, s = 0.05) {
  return mk((o) => {
    const col = ck(
      rng.pick([
        [0.22, 0.095, 0.052],
        [0.19, 0.09, 0.055],
        [0.25, 0.115, 0.065],
        [0.17, 0.08, 0.05],
      ]),
      rng.range(0.85, 1.1),
    );
    const m = o.s('clay', col, [0.1, 0.05, 0, rng()], 1, 0.2),
      n = rng.int(4, 6),
      Rc = rng.range(0.12, 0.25),
      el = rng.range(0.6, 1);
    const out = Array.from({ length: n }, (_, i) => {
      const a = ((i + rng.range(-0.3, 0.3)) / n) * TAU,
        r = s * rng.range(0.65, 1.15);
      return [cos(a) * r, sin(a) * r * el];
    });
    const f = o.R(0, 0.006, 0, 0, -H90);
    plate(f.get('clay'), out, 0.009, 0.002, {
      z: (x, y) => (x * x) / (2 * Rc),
      col: (x, y, z, c) => sc3(c, Math.abs(z) < 0.004 ? [0.3, 0.15, 0.09] : z < 0 ? cmix(col, LOAM, 0.3) : col),
    });
  });
}

const POSES = /*POSES*/ {
  riddle: [-0.18, 0.6455, 0, -0.0568, 0.4685, 0.105, 0.8754],
  spade: [0.1601, 0.52, -0.0598, -0.3978, 0.8216, -0.1781, 0.3675],
  trowel: [-0.0182, 0.2641, 0.004, -0.1132, 0.2796, -0.3421, 0.8899],
  c0: [-0.5768, -0.0022, 1.0726, -0.003, 0.8824, 0.0132, 0.4703],
  c1: [-0.5774, -0.0027, 1.0048, 0.0091, 0.3465, 0.0198, 0.9378],
  c2: [-0.5508, -0.0018, 0.9313, -0.0035, 0.2593, 0.0134, 0.9657],
  c3: [-0.6049, 0.0028, 1.0542, -0.0747, 0.2202, 0.1239, 0.9647],
  c4: [-0.5645, 0.007, 0.9557, -0.2043, 0.297, -0.1348, 0.923],
  c5: [-0.5978, 0.009, 1.0411, -0.2045, 0.9728, 0.0049, -0.1091],
  c6: [-0.5809, 0.0119, 1.0342, 0.0199, -0.6451, -0.151, 0.7487],
  c7: [-0.5789, 0.0081, 0.9743, -0.1676, 0.9759, -0.0235, -0.1374],
  c8: [-0.538, 0.0046, 0.9219, -0.066, 0.8266, -0.1143, 0.5471],
  c9: [-0.4683, -0.0027, 0.9811, -0.004, -0.2581, 0.0214, 0.9659],
  c10: [-0.5529, 0.008, 1.0379, 0.2358, 0.9157, 0.1551, -0.2859],
  c11: [-0.585, 0.0101, 0.9617, -0.0146, -0.567, 0.3739, 0.7338],
  c12: [-0.547, 0.0113, 0.9721, 0.1239, 0.9783, -0.0402, -0.1612],
  c13: [-0.5148, 0.0089, 0.925, 0.0302, 0.0134, -0.2027, 0.9787],
}; /*END*/
let hook = null;
const skip = (rng, n) => {
  for (let i = 0; i < n; i++) rng();
};
function loose(o, name, it, s = 1, ctx) {
  if (hook) return o.add(it, hook(name, it, s, ctx, o));
  const [x, y, z, a, b, c, w] = POSES[name];
  o.add(it, [
    s * (1 - 2 * (b * b + c * c)),
    s * 2 * (a * b - c * w),
    s * 2 * (a * c + b * w),
    x,
    s * 2 * (a * b + c * w),
    s * (1 - 2 * (a * a + c * c)),
    s * 2 * (b * c - a * w),
    y,
    s * 2 * (a * c - b * w),
    s * 2 * (b * c + a * w),
    s * (1 - 2 * (a * a + b * b)),
    z,
  ]);
}
function crockHeap(o, rng) {
  const lib = Array.from({ length: 8 }, () => crock(rng, logn(rng, 0.04, 0.35, 0.6, 1.6)));
  skip(rng, 98);
  for (let i = 0; i < 14; i++) loose(o, 'c' + i, lib[i % 8]);
}

function halfPot(rng, R = 0.19, fill = 0.5) {
  return mk((o) => {
    const S = potShape(R, R * 1.7, { kind: 'roll' });
    pot(o, S, rng, { q: 0.9, seg: 32, rows: 8, soil: fill, chips: 1, age: 0.8, wet: 0.2 });
    const y = S.H * fill,
      r = S.inner(y) - 0.01;
    const H = mound(
      o.T(0, y, 0),
      rng,
      r,
      r,
      (x, z) => (Math.hypot(x, z) > r ? 0 : 0.03 + 0.07 * ss(-r, r, -x + z * 0.4)),
      {
        cell: r / 7,
        clods: 16,
        cs: 0.011,
        mask: (x, z) => {
          const d = Math.hypot(x, z);
          return d > r ? [(x / d) * r, (z / d) * r] : [x, z];
        },
      },
    );
    loose(o, 'trowel', trowel(rng, { scoop: true }), 1.1, { S, y, r, H });
  });
}

function longCan(rng, { paint, reach, rose = true, s }) {
  return mk((o0) => {
    const o = o0.at(X.scale(s)),
      RX = 0.15,
      RZ = 0.115,
      H = 0.27,
      sd = rng() * 30,
      rust = [0.07, 0.04, 0.025];
    const pc = (p, c) => {
      const q = fbm(p[0] * 7 + sd + p[2] * 5, p[1] * 7, 12, 2),
        low = ss(0.06, 0.0, p[1] + (q - 0.5) * 0.04);
      sc3(c, cmix(ck(paint, 0.85 + 0.3 * q), rust, 0.6 * low));
      c[4] = 0.12 + 0.5 * low;
      c[6] = 0.5 * ss(0.15, 0.03, p[1]);
    };
    const m = o.s('iron', paint, [0.1, 0, 0, rng()], 1, 0.15),
      rr = (y) => RZ * (1 - (0.07 * y) / H),
      bo = { sx: RX / RZ, sz: 1, crease: 0.55, uvr: 0.13 };
    const pr = [
      [0, 0.01],
      [RZ - 0.008, 0.01],
      [RZ - 0.004, 0, 1],
      [RZ + 0.005, 0, 1],
      [RZ + 0.006, 0.016],
      [rr(0.02), 0.02],
    ];
    for (const y of [0.07, 0.2])
      pr.push([rr(y - 0.03), y - 0.03], [rr(y - 0.01), y - 0.01], [rr(y) + 0.005, y], [rr(y + 0.01), y + 0.01]);
    const rt = rr(H);
    pr.push([rt, H - 0.01], [rt + 0.006, H - 0.004], [rt + 0.005, H + 0.004], [rt, H + 0.007]);
    const inn = pr.length;
    pr.push([rt - 0.005, H], [rr(0.18) - 0.005, 0.18]);
    const da = rng() * 6;
    lathe(m, pr, 28, {
      ...bo,
      bump: (a, r, y) => -0.008 * Math.exp(-((sin((a - da) / 2) * 2) ** 2) / 0.08 - (y - 0.13) ** 2 / 0.002),
      col: (r, y, a, i, c) => {
        if (i >= inn) {
          sc3(c, rust);
          c[3] = 0.5;
        } else pc([cos(a) * r, y, sin(a) * r], c);
      },
    });
    lathe(
      o.s('glossy', [0.02, 0.03, 0.03], [0, 0, 1, 0.2], 0.6, 0),
      [
        [rr(0.19) - 0.003, 0.19],
        [0, 0.19],
      ],
      20,
      bo,
    );
    const im = o.get('iron'),
      tc = (t, k, p, n, c) => pc(p, c);
    const hood = (u, v) => {
      const a = mix(-1.55, 1.55, u);
      return [
        mix(-0.01, (((rt - 0.003) * RX) / RZ) * cos(a), v),
        H + 0.022 * cos(a) * (1 - v * v),
        sin(a) * (rt - 0.003),
      ];
    };
    sheet(im, 12, 3, hood, 0.003, { up: [0, 1, 0], su: 0.3, sv: 0.1, col: (u, v, p, c) => pc(p, c) });
    const s0 = [0.11, 0.05, 0],
      s1 = [0.11 + reach, 0.05 + reach * 0.62, 0],
      d = norm(sub(s1, s0)),
      L = len(sub(s1, s0)),
      sr = (t) => mix(0.034, 0.014, Math.pow(t / L, 0.5));
    rod(
      im,
      s0,
      s1,
      [
        [0.045, 0],
        [0.042, 0.035],
        [sr(0.08) + 0.003, 0.075],
        ...[0.15, 0.3, 0.5, 0.75, 1].map((f) => [sr(f * L), f * L]),
      ],
      12,
      { col: (r, y, a, i, c) => pc([y, 0.08 + y * 0.5, a * 0.03], c) },
    );
    const hp = spline(
      [
        [-RX + 0.006, 0.08, 0],
        [-RX - 0.05, 0.085, 0],
        [-RX - 0.085, 0.13, 0],
        [-RX - 0.085, 0.21, 0],
        [-RX - 0.05, 0.3, 0],
        [-0.12, 0.38, 0],
        [-0.04, 0.41, 0],
        [0.04, 0.39, 0],
        [0.085, 0.33, 0],
        [0.09, H + 0.01, 0],
      ],
      0.02,
    );
    strap(im, hp, 0.032, 0.009, [0, 0, 1], {
      col: (t, k, p, n, c) => {
        pc(p, c);
        const h = Math.exp(-((t - 0.7) ** 2) / 0.008);
        for (let i = 0; i < 3; i++) c[i] += 0.05 * h;
      },
    });
    strap(
      im,
      [
        [-RX + 0.01, 0.23, 0],
        [-RX - 0.08, 0.235, 0],
      ],
      0.024,
      0.006,
      [0, 0, 1],
      { col: tc },
    );
    const sp = madd(s0, d, L * 0.5);
    rod(im, [RX - 0.015, H - 0.015, 0], sp, 0.006, 6, { open: true });
    rod(
      im,
      madd(sp, d, -0.015),
      s1,
      [
        [sr(L * 0.5), 0],
        [sr(L * 0.5) + 0.004, 0.004],
        [sr(L * 0.5) + 0.003, 0.026],
        [sr(L * 0.5), 0.03],
      ],
      12,
    );
    const fr = o.at(X.alignY(d, madd(s1, d, -0.015))),
      gold = [0.55, 0.36, 0.12],
      bm = fr.s('brass', gold, [0.6, 0, 0, rng()], 1, 0.2);
    const bc = (r, y, a, i, c) =>
      sc3(c, cmix(gold, [0.2, 0.16, 0.08], 0.4 * ss(0.4, 0.7, noise(cos(a) + sd, sin(a) + y * 25, 8))));
    if (rose) {
      lathe(
        bm,
        [
          [0.014, 0],
          [0.02, 0.004],
          [0.02, 0.025],
          [0.018, 0.03],
          [0.03, 0.05],
          [0.055, 0.085],
          [0.06, 0.088],
          [0.06, 0.096],
          [0.04, 0.104],
          [0, 0.11],
        ],
        20,
        { col: bc, crease: 0.6 },
      );
      lathe(
        fr.s('matte', [0.12, 0.08, 0.03], [0, 0, 0, 0.5], 0.7, 0),
        [
          [0.045, 0.1035],
          [0.03, 0.1075],
          [0, 0.1115],
        ],
        16,
        { col: (r, y, a, i, c) => sc3(c, gold, (Math.round((a / TAU) * 16) + i) % 2 ? 0.25 : 0.6) },
      );
    } else
      lathe(
        bm,
        [
          [0.014, 0],
          [0.019, 0.004],
          [0.019, 0.03],
          [0.015, 0.034],
          [0.011, 0.034],
          [0.011, 0.02],
        ],
        12,
        { col: bc },
      );
  });
}

function pegRail(rng, W = 1, pegs = [-0.36, -0.12, 0.12, 0.36]) {
  return mk((o) => {
    const B = boards(o, rng, [0.12, 0.075, 0.045], { grey: 0.2 });
    B([-W / 2, 0, 0.014], [W / 2, 0, 0.014], 0.11, 0.028, { up: [0, 0, 1], n: 6 });
    const at = pegs.map((x) => {
      const m = o.s('wood', [0.16, 0.1, 0.06], [0.5, 0, 0, rng()]);
      rod(
        m,
        [x, 0, 0.02],
        [x, 0.3, 1.02],
        [
          [0.013, 0],
          [0.011, 0.02],
          [0.01, 0.08],
          [0.016, 0.1],
          [0.014, 0.112],
          [0, 0.118],
        ],
        10,
      );
      return [x, 0.035, 0.09];
    });
    const im = iron(o, rng);
    for (const s of [-1, 1]) nail(im, [s * (W / 2 - 0.04), 0, 0.028], [0, 0, 1], 0.01);
    return { at, bake: { flat: false } };
  });
}

function apron(rng, col = [0.066, 0.08, 0.104], L = 0.98, W = 0.7) {
  return mk((o) => {
    const nu = 36,
      nv = 36,
      sd = rng() * 20,
      top = -0.1,
      wall = -0.078,
      hw = (v) => mix(0.13, W / 2, ss(0.05, 0.5, v));
    const ph = (u, v) => TAU * (2.5 * u + 0.12 * sin(u * 6 + 1.3)) + 0.8 * v + 0.3;
    const G0 = [];
    for (let j = 0; j <= nv; j++) {
      const v = j / nv,
        w = 2 * hw(v),
        span = mix(0.1, 0.52, 1 - (1 - v) ** 2.6) + 0.04 * ss(0.25, 0.5, v);
      const amp = mix(0.025, 0.065, ss(0, 0.7, v)),
        cx = 0.08 * v * v;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          s = u * 2 - 1,
          f = ph(u, v),
          a = amp * (0.8 + 0.35 * sin(u * 5 + 2));
        const roll = 0.04 * ss(0.85, 1, u) * ss(0.4, 1, v);
        const sag = 0.035 * (1 - s * s) * (1 - ss(0, 0.5, v)) + 0.035 * s * (0.4 + 0.6 * v) + 0.008 * sin(f) * v;
        G0.push([
          cx + s * span * 0.5 + 0.3 * a * cos(f) - 0.5 * roll,
          top - v * L - sag,
          wall + 0.02 + 0.03 * (1 - ss(0, 0.4, v)) + a * (1.15 + sin(f)) + roll,
        ]);
      }
    }
    const cellA = (v) => (((2 * hw(v)) / nu) * L) / nv;
    const seeded = (u, v) => G0[Math.round(v * nv) * (nu + 1) + Math.round(u * nu)];
    const D = drape(
      nu,
      nv,
      seeded,
      (u, v, i, j) => G0[j * (nu + 1) + i],
      (i, j) => (!j && i % 3 === 0 ? G0[i] : null),
      (u, v) =>
        0.45 * cellA(v) * (v > 0.96 || u < 0.03 || u > 0.97 ? 2 : u > 0.25 && u < 0.75 && v > 0.48 && v < 0.68 ? 2 : 1),
      { wall },
    );
    const S = gridAt(D.at, nu, nv);
    const nrm = (u, v) => {
      const e = 0.012,
        a = sub(S(u + e, v), S(u - e, v)),
        b = sub(S(u, v + e), S(u, v - e));
      return norm([b[1] * a[2] - b[2] * a[1], b[2] * a[0] - b[0] * a[2], b[0] * a[1] - b[1] * a[0]]);
    };
    const off = (u, v, d) => madd(S(u, v), nrm(u, v), d);
    const occ = (u, v) => {
      const p = S(u, v);
      let m = -9;
      for (const d of [-0.12, -0.06, 0.06, 0.12]) m = Math.max(m, S(u + d, v)[2]);
      return clamp(1 - (m - p[2]) * 6, 0.4, 1);
    };
    const blob = (u, v, a, b, ra, rb) => Math.exp(-((u - a) ** 2) / (ra * ra) - (v - b) ** 2 / (rb * rb));
    const soilC = [0.062, 0.056, 0.05];
    const cf = (u, v, p, c) => {
      const q = fbm(u * 6 + sd, v * 8, 3, 2),
        st = noise(u * 22 + sd, v * 5, 7),
        ao = occ(u, v);
      const hand = Math.max(blob(u, v, 0.78, 0.5, 0.1, 0.1), 0.7 * blob(u, v, 0.22, 0.54, 0.09, 0.09));
      const dirt = clamp(hand * (0.6 + 0.6 * st) + 0.75 * ss(0.86, 1, v) * (0.5 + 0.8 * q), 0, 1);
      const wet = clamp(0.9 * blob(u, v, 0.55, 0.78, 0.13, 0.1) * (0.7 + 0.6 * q), 0, 1);
      const edge = Math.min(Math.min(u, 1 - u) * 2 * hw(v), (1 - v) * L, v * L),
        hem = ss(0.03, 0.022, edge);
      let k = cmix(ck(col, 0.9 + 0.2 * q), ck(col, 1.3), 0.5 * ss(0.8, 1, ao) * q);
      k = cmix(k, ck(k, 0.78), hem);
      k = cmix(k, soilC, 0.6 * ss(0.2, 0.9, dirt));
      sc3(c, k, 0.55 + 0.45 * ao);
      c[3] = ao;
      c[4] = clamp(0.3 + 0.6 * ao * q + 0.3 * hem, 0, 1);
      c[5] = dirt;
      c[6] = wet;
    };
    const m = soft(o, 'canvas', col, rng, 0.3);
    sheet(
      m,
      72,
      54,
      (u, v) => S(u, v),
      (u, v) => 0.006 + 0.006 * Math.max(ss(0.965, 0.975, v), ss(0.035, 0.025, Math.min(u, 1 - u))),
      { up: [0, 0, 1], su: W, sv: L, col: cf, cavAO: 0.6 },
    );
    const hm = soft(o, 'canvas', cmix(col, soilC, 0.4), rng, 0.6, 0.5, 0.3);
    tube(
      hm,
      Array.from({ length: 73 }, (_, i) => S(i / 72, 1)),
      0.0075,
      6,
    );
    const pu = (a) => mix(0.3, 0.72, a),
      pv = (b) => mix(0.52, 0.7, b),
      gape = (a, b) => 0.007 + 0.016 * (1 - b) ** 1.5 * Math.abs(sin(a * 2 * PI));
    const pm = soft(o, 'canvas', col, rng, 0.4);
    sheet(pm, 36, 12, (a, b) => off(pu(a), pv(b), gape(a, b)), 0.007, {
      up: [0, 0, 1],
      su: 0.35,
      sv: 0.2,
      cavAO: 0.5,
      col: (a, b, p, c) => {
        cf(pu(a), pv(b), p, c);
        const e = Math.min(a, 1 - a, Math.abs(a - 0.5)) * 0.35,
          rim = Math.max(ss(0.12, 0.08, b), ss(0.012, 0.006, Math.min(e, (1 - b) * 0.2)));
        const k = 1.08 - 0.3 * rim;
        c[0] *= k;
        c[1] *= k;
        c[2] *= k;
        c[5] = Math.max(c[5], 0.5 * ss(0.3, 0, b));
      },
      colB: (a, b, p, c) => {
        sc3(c, col, 0.3);
        c[3] = 0.3;
      },
    });
    const tc = ck(col, 0.8),
      sm = soft(o, 'canvas', tc, rng, 0.5, 0, 0),
      a = S(0.03, 0.01),
      b = S(0.97, 0.01);
    strap(
      sm,
      spline(
        [a, mix3(a, [-0.016, 0, 0], 0.5), [-0.017, 0, 0], [0, 0.016, 0], [0.017, 0, 0], mix3(b, [0.017, 0, 0], 0.5), b],
        0.015,
      ),
      0.03,
      0.006,
      [1, 0, 0],
    );
    const tie = (pts, tw) => {
      const P = spline(pts, 0.02),
        n = P.length - 1;
      sheet(
        sm,
        2,
        n,
        (s, t, i, j) => {
          const p = P[j],
            an = tw(t),
            d = (s - 0.5) * 0.03;
          return [p[0] + d * cos(an), p[1], Math.max(wall + 0.006, p[2] + d * sin(an))];
        },
        0.005,
        {
          up: [0, 0, 1],
          su: 0.036,
          sv: 0.6,
          col: (s, t, p, c) => {
            sc3(c, cmix(tc, soilC, 0.4 * ss(0.7, 1, t)), 0.9 + 0.2 * noise(t * 20, tw(0) * 9, 2));
          },
        },
      );
    };
    const r1 = S(0, 0.4),
      r2 = S(1, 0.4);
    const hangT = (r, dx, l) => [
      r,
      ...[0.06, 0.2, 0.4, 0.6, 0.8, 1].map((t) => [r[0] + dx(t), r[1] - l * t, r[2] + 0.01 + 0.015 * t]),
    ];
    tie(
      hangT(r1, (t) => -0.015 * Math.min(1, t * 8) - 0.075 * t - 0.006 * sin(t * 7), 0.55),
      (t) => 0.3 + 2.2 * t,
    );
    tie(
      hangT(r2, (t) => 0.015 * Math.min(1, t * 8) + 0.1 * t + 0.008 * sin(t * 5), 0.43),
      (t) => -0.5 - 1.6 * t,
    );
    return { bake: { flat: false, k: 0.8 }, stats: D.stats };
  });
}

function hat(rng, R = 0.2) {
  return mk((o) => {
    const col = [0.22, 0.165, 0.095],
      sd = rng() * 9,
      m = soft(o, 'straw', col, rng, 0.2, 0, 0),
      cr = 0.095;
    const out = [
      [0, 0.105],
      [cr * 0.7, 0.1],
      [cr - 0.008, 0.07],
      [cr - 0.006, 0.0],
      [cr + 0.03, -0.001],
      [R * 0.8, -0.007],
      [R, -0.015],
      [R + 0.004, -0.012],
      [R, -0.008],
      [R * 0.8, 0.0],
      [cr + 0.03, 0.006],
      [cr + 0.006, 0.012],
      [cr + 0.004, 0.04],
      [cr, 0.075],
      [cr * 0.85, 0.1],
      [cr * 0.5, 0.112],
      [0, 0.112],
    ];
    lathe(m, out, 36, {
      sx: 1.12,
      crease: 0.3,
      uvr: 0.15,
      dy: (a, r) =>
        r > cr
          ? (r - cr) *
            (0.25 * sin(a * 2 + sd) +
              0.15 * sin(a * 3 + 1) +
              0.2 * (noise(cos(a) * 2 + sd, sin(a) * 2, 3) - 0.5) -
              0.12)
          : 0,
      col: (r, y, a, i, c) => {
        const q = noise(a * 3 + sd, r * 30, 4);
        sc3(
          c,
          cmix(
            ck(col, 0.75 + 0.5 * q),
            [0.12, 0.085, 0.05],
            0.45 * ss(0.05, 0.01, y) * ss(cr + 0.05, cr, r) + 0.3 * ss(R * 0.8, R, r) * q + (i < 4 ? 0.3 : 0),
          ),
        );
        if (i < 4) c[3] = 0.7;
      },
    });
    lathe(
      soft(o, 'cloth', [0.05, 0.04, 0.035], rng, 0.3),
      [
        [cr + 0.009, 0.012],
        [cr + 0.008, 0.03],
        [cr + 0.005, 0.045],
      ],
      36,
      { sx: 1.12, uvr: 0.1 },
    );
  });
}

function clock(rng, R = 0.2, h = 10, mi = 40) {
  return mk((o) => {
    const f = o.R(0, 0, 0, 0, H90),
      wood = [0.09, 0.04, 0.02];
    lathe(
      f.s('wood', wood, [0.2, 0, 0, rng()], 1, 0.4),
      [
        [R * 0.8, 0],
        [R * 0.85, 0.03],
        [R, 0.07],
        [R * 1.04, 0.085],
        [R * 1.02, 0.1],
        [R * 0.93, 0.1],
      ],
      40,
      { crease: 0.5, col: (r, y, a, i, c) => sc3(c, wood, 0.8 + 0.4 * noise(a * 4, y * 30)) },
    );
    lathe(
      f.s('brass', C.brass, [0.4, 0, 0, 0.3], 1, 0.4),
      [
        [R * 0.95, 0.098],
        [R * 0.95, 0.112],
        [R * 0.9, 0.118],
        [R * 0.86, 0.108],
        [R * 0.86, 0.095],
      ],
      40,
      { crease: 0.5 },
    );
    const face = [0.45, 0.41, 0.33],
      z = 0.097;
    lathe(
      soft(f, 'paper', face, rng, 0.3),
      [
        [R * 0.87, z],
        [R * 0.5, z],
        [0, z],
      ],
      40,
      { col: (r, y, a, i, c) => sc3(c, face, r > R * 0.6 ? 0.85 : 1) },
    );
    const ink = o.s('matte', [0.02, 0.02, 0.02], [0, 0, 0, 0.5], 1, 0),
      zz = z + 0.001;
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU,
        big = i % 5 === 0;
      const r0 = R * (big ? 0.62 : 0.76),
        r1 = R * 0.8;
      stroke(
        ink,
        [
          [sin(a) * r0, cos(a) * r0],
          [sin(a) * r1, cos(a) * r1],
        ],
        big ? 0.012 : 0.003,
        zz,
      );
    }
    const hand = (a, l, w, dz) => {
      const d = [sin(a), cos(a)];
      stroke(
        ink,
        [
          [-d[0] * 0.03, -d[1] * 0.03],
          [d[0] * l * 0.6, d[1] * l * 0.6],
          [d[0] * l, d[1] * l],
        ],
        (t) => w * (1.2 - t),
        zz + dz,
      );
    };
    hand((((h % 12) + mi / 60) / 12) * TAU, R * 0.45, 0.016, 0.002);
    hand((mi / 60) * TAU, R * 0.7, 0.011, 0.003);
    dome(o.s('brass', C.brass), [0, 0, zz + 0.003], [0, 0, 1], 0.01, 0.006, 8);
    return { bake: { flat: false } };
  });
}

function seedTray(rng, W = 0.36, D = 0.26, H = 0.075) {
  return mk((o) => {
    const t = 0.013,
      B = boards(
        o,
        rng,
        [0.15, 0.11, 0.075],
        { grey: 0.35, dirt: (p, n) => 0.5 * ss(0.05, 0, p[1]) },
        'wood',
        [0.1, 0.1, 0.2],
      );
    for (const s of [-1, 1]) {
      B([-W / 2, H / 2, s * (D / 2 - t / 2)], [W / 2, H / 2, s * (D / 2 - t / 2)], t, H, { n: 2, bev: 0.003 });
      B([s * (W / 2 - t / 2), H / 2, -D / 2 + t], [s * (W / 2 - t / 2), H / 2, D / 2 - t], t, H, { n: 1, bev: 0.003 });
    }
    B([-W / 2 + t, 0.006, 0], [W / 2 - t, 0.006, 0], D - 2 * t, 0.01, { n: 1, bev: 0 });
    const im = iron(o, rng);
    for (const s of [-1, 1])
      for (const y of [0.025, 0.052]) nail(im, [s * (W / 2 - 0.008), y, D / 2], [0, 0, 1], 0.004);
    const iw = W / 2 - t,
      id = D / 2 - t,
      rows = 4,
      sd = rng() * 9,
      y = H - 0.016;
    const sh = (x, z) => {
      const r = ((z + id) / (2 * id)) * rows;
      return (
        y -
        (x > 0.02 ? 0.012 * Math.exp(-(((r % 1) - 0.5) ** 2) / 0.02) : 0) +
        0.006 * (noise(x * 30 + sd, z * 30, 1) - 0.5)
      );
    };
    surf(
      o.s('soil', LOAM, [0, 0, 0.4, rng()], 1, 0),
      16,
      20,
      (u, v) => {
        const x = mix(-iw, iw, u),
          z = mix(-id, id, v);
        return [x, sh(x, z), z, x, z];
      },
      {
        up: [0, 1, 0],
        cavAO: 0.6,
        col: (u, v, p, c) => {
          sc3(c, LOAM, 0.9 + 0.4 * noise(p[0] * 25, p[2] * 25));
          if (u === 0 || v === 0 || u === 1 || v === 1) c[3] = 0.7;
        },
      },
    );
    const sm = o.s('matte', [0.3, 0.22, 0.12], [0, 0, 0, 0.3], 1, 0);
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < 8; i++) {
        const x = mix(0.04, iw - 0.02, i / 7),
          z = -id + ((r + 0.5) / rows) * 2 * id;
        clod(sm, [x, sh(x, z), z], 0.004, i + r, 0.7, 4);
      }
    const tone = ck([0.5, 0.46, 0.38], rng.range(0.85, 1.05)),
      L = o.R(iw - 0.06, y - 0.01, id - 0.04, rng.range(-0.3, 0.3), -0.2, rng.range(-0.1, 0.1));
    plate(
      L.s('paint', tone, [0.2, 0, 0, rng()]),
      fillet(
        [
          [0, -0.02, 0.002],
          [0.016, 0.03],
          [0.016, 0.13],
          [-0.016, 0.13],
          [-0.016, 0.03],
        ],
        0.005,
        1,
      ),
      0.004,
      0.001,
      { col: (x, yy, z, c) => sc3(c, cmix(LOAM, tone, ss(0, 0.05, yy))) },
    );
    write(L.R(0, 0, 0, 0, 0, H90), rng, 0.08, 0.045, -0.004, 0.011, {
      z: 0.002,
      col: [0.06, 0.06, 0.06],
      bg: tone,
      w: 0.22,
      k: 2,
    });
  });
}
function packet(rng) {
  return mk((o) => {
    const col = rng.pick([
      [0.42, 0.36, 0.26],
      [0.36, 0.3, 0.2],
      [0.3, 0.33, 0.36],
      [0.4, 0.3, 0.26],
    ]);
    const ink = rng.pick([
        [0.3, 0.05, 0.04],
        [0.08, 0.16, 0.06],
        [0.35, 0.22, 0.04],
        [0.1, 0.1, 0.25],
      ]),
      w = 0.09,
      h = 0.13;
    const f = (u, v) => [
      (u - 0.5) * w,
      0.004 + 0.006 * sin(PI * u) * sin(PI * v) + 0.012 * ss(0.75, 1, v) * u,
      (v - 0.5) * h,
    ];
    sheet(soft(o, 'paper', col, rng, 0.3), 6, 8, f, 0.003, {
      up: [0, 1, 0],
      su: w,
      sv: h,
      col: (u, v, p, c) => sc3(c, u > 0.2 && u < 0.8 && v > 0.3 && v < 0.7 ? cmix(col, ink, 0.8) : col),
    });
  });
}

const on = (o, it, x, y, z, ry = 0, name) => {
  const f = G.seat(it, X.trs([x, y, z], ry), () => y);
  hook?.seen?.(name, it, f);
  o.add(it, f);
};

const barrowGroup = (rng) =>
  mk((o) => {
    const b = barrow(rng),
      { H } = b.info;
    skip(rng, 19);
    loose(b, 'riddle', riddle(rng), 1, { H });
    loose(b, 'spade', spade(rng), 1, { H });
    on(o, b, 0.45, 0, 0.69, 1 - H90, 'barrow');
    on(o, sack(rng, 0.22, 0.6), -0.63, 0, 0.39, 1.9, 'sack');
    on(o, halfPot(rng), -0.3, 0, 0.79, 2.2, 'pot');
    crockHeap(o, rng);
    scatter(o, rng, [-0.25, 0.76], 50, 0.35, 0.12, (x, z) => z > 0.05 && Math.hypot(x + 0.3, z - 0.79) > 0.15);
  });

const cansGroup = (rng) =>
  mk((o) => {
    on(o, longCan(rng, { paint: [0.11, 0.042, 0.03], s: 1.05, reach: 0.42 }), 0.3, 0, 0.52, PI - 0.3);
    on(o, longCan(rng, { paint: [0.055, 0.075, 0.085], s: 1.0, reach: 0.4, rose: false }), 0.05, 0, 0.2, PI + 0.05);
  });
const traysTop = (rng) =>
  mk((o) => {
    on(o, seedTray(rng), 0, 0, 0);
    on(o, packet(rng), -0.08, 0.062, 0.02, 0.6);
    on(o, packet(rng), -0.02, 0.07, -0.05, 2);
  });

export function generate(h) {
  hook = h?.seen ? h : null;
  if (!CORRIDOR || !(W.z0 < BENCH.z0)) return [];
  const out = new Obj(),
    R = (k) => makeRng(1886 * 31 + k);
  const emit = (o, xf) => {
    G.bake(o, o.info.bake || {});
    out.add(o, xf);
  };
  emit(barrowGroup(R(1)), X.trs([TANK.bx1 + 0.1 + -0.05, 0, TANK.cz + 1.85], H90));
  emit(cansGroup(R(3)), X.trs([STAGE.x0 - 0.08, 0, STAGE.z1 - 2.95], -H90));
  emit(traysTop(R(4)), X.trs([STAGE.x0 + 0.2, STAGE.top, STAGE.z0 + 3.1], 0.1));
  const rail = pegRail(R(60)),
    zr = TAP[2] - 0.86,
    ap = apron(R(61)),
    side = zr - Math.max(...W.ribs.filter((z) => z < zr)) - 0.26;
  const onPeg = (o, i, f = X.identity()) => {
    const q = X.mul(X.translate(...rail.info.at[i]), f),
      b = o.bounds(q);
    q[11] += Math.max(0, 0.004 - b.mn[2]);
    q[3] -= Math.max(0, b.mx[0] - side);
    return q;
  };
  const rf = X.trs([W.x0, TANK.rim + 1.173, zr], H90);
  emit(rail, rf);
  const hang = (o, i, f) => emit(o, X.mul(rf, onPeg(o, i, f)));
  hang(ap, 1);
  hang(hat(R(62)), 3, X.chain(X.translate(-0.06, -0.1, 0), X.rotX(1.45), X.rotY(0.4)));
  emit(clock(R(63)), X.trs([W.x0 + 0.45, 2.62, W.z0], 0));
  return Object.entries(out.m)
    .filter(([, m]) => m.ni)
    .map(([mat, m]) => ({
      name: `props-dressA-core-${mat}`,
      mat,
      geometry: G.weld(m, true).build(),
      lod: false,
      settle: 'ignore',
    }));
}
export const GENS = { dressARoom: generate };
