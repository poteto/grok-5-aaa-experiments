import { W, ARCH, TANK, STAGE, DOOR, LEAKPTS, BEDS, KB, pathX, wetAt, workSD, bedAt, bedH } from './arch-wing-plan.js';
import {
  PI,
  clamp,
  mix,
  ss,
  fbm,
  c3,
  cmix,
  makeRng,
  groundH,
  pathSD,
  moisture,
  traffic,
  area2,
  poly,
  curvature,
  quadO,
} from './arch-wing-geo.js';
const FLAG = [0.2, 0.188, 0.165];
const KERB = [0.27, 0.255, 0.23];
const XT = W.zt;
const HB = 0.17;
const HW = 0.68,
  KW = 0.13;
const FLANK = 0.1;
const settle = (x, z) => {
  let s = 0;
  for (const [lx, lz, r] of LEAKPTS) s = Math.max(s, Math.exp(-((x - lx) ** 2 + (z - lz) ** 2) / (r * r * 0.6)));
  return s;
};
const ZR = (() => {
  const z0 = W.floor1,
    z1 = XT + HB,
    N = Math.max(8, Math.round((z0 - z1) / 0.05)),
    R = [];
  for (let i = 0; i <= N; i++) {
    const z = mix(z0, z1, i / N);
    let x = 0;
    for (let k = -6; k <= 6; k++) x += pathX(z + k * 0.15) / 13;
    R.push([x, z, 0, 0]);
  }
  for (let i = 0; i <= N; i++) {
    const a = R[Math.max(0, i - 8)],
      b = R[Math.min(N, i + 8)],
      e = ss(0, 1.6, Math.min(z0 - R[i][1], R[i][1] - z1));
    const sl = clamp((b[0] - a[0]) / (b[1] - a[1]), -0.45, 0.45) * 0.85 * e,
      l = Math.hypot(1, sl);
    R[i][2] = 1 / l;
    R[i][3] = -sl / l;
  }
  const S = [0];
  for (let i = 1; i <= N; i++) S.push(S[i - 1] + Math.hypot(R[i][0] - R[i - 1][0], R[i][1] - R[i - 1][1]));
  return { R, S, len: S[N] };
})();
const at = (s, u) => {
  const { R, S } = ZR;
  s = clamp(s, 0, ZR.len);
  let i = Math.min(R.length - 2, Math.floor((s / ZR.len) * (R.length - 1)));
  while (i > 0 && S[i] > s) i--;
  while (i < R.length - 2 && S[i + 1] < s) i++;
  const t = (s - S[i]) / (S[i + 1] - S[i]),
    r = R[i].map((v, k) => mix(v, R[i + 1][k], t));
  return [r[0] + r[2] * u, r[1] + r[3] * u];
};
const COURSES = (() => {
  const rng = makeRng(5151),
    o = [],
    L = ZR.len;
  let s = 0;
  const d = [];
  while (s < L - 1e-6) {
    let h = 0.5 + rng() * 0.14;
    if (L - s - h < 0.36) h = L - s > 0.8 ? (L - s) / 2 : L - s;
    d.push(h);
    s += h;
  }
  const k = L / s;
  s = 0;
  d.forEach((h, i) => {
    const c = { a: s, b: s + h * k, i, ext: 0 };
    s = c.b;
    o.push(c);
  });
  for (const [lx, lz] of LEAKPTS) {
    const px = pathX(lz),
      sg = lx < px ? -1 : 1,
      e = clamp(Math.abs(lx - px) - HW + 0.1, 0.5, 0.65);
    if (Math.abs(lx - px) < HW + 0.3) continue;
    for (const c of o)
      if (Math.abs(at((c.a + c.b) / 2, 0)[1] - lz) < 0.56 && c.a > 0.3 && c.b < L - 0.3 && !c.ext) c.ext = sg * e;
  }
  return o;
})();
const BAYS = COURSES.filter((c) => c.ext).map((c) => {
  const sg = Math.sign(c.ext),
    Q = [at(c.a, sg * (HW - 0.2)), at(c.a, c.ext + sg * HW), at(c.b, c.ext + sg * HW), at(c.b, sg * (HW - 0.2))];
  return area2(Q) < 0 ? Q.reverse() : Q;
});
export const bayD = (x, z) => {
  let d = 9;
  for (const Q of BAYS) {
    let e = -9;
    for (let i = 0; i < 4; i++) {
      const a = Q[i],
        b = Q[(i + 1) % 4],
        ex = b[0] - a[0],
        ez = b[1] - a[1];
      e = Math.max(e, ((x - a[0]) * ez - (z - a[1]) * ex) / Math.hypot(ex, ez));
    }
    d = Math.min(d, e);
  }
  return d;
};
function clip(P, c, nx, nz) {
  const o = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length],
      da = (a[0] - c[0]) * nx + (a[1] - c[1]) * nz,
      db = (b[0] - c[0]) * nx + (b[1] - c[1]) * nz;
    if (da <= 0) o.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      o.push([mix(a[0], b[0], t), mix(a[1], b[1], t)]);
    }
  }
  return o;
}
export function buildFloor(C) {
  const rng = makeRng(5150);
  flags(C, rng.fork(1));
  kerbs(C, rng.fork(2));
  band(C, rng.fork(3));
  workFloor(C, rng.fork(4));
  soil(C);
  beds(C, rng.fork(5));
}
export function dressed(m, Q, hf, sh, bev = 0.012, n = 3, dep = 0.1, crisp = 0) {
  const L1 = Math.hypot(Q[1][0] - Q[0][0], Q[1][1] - Q[0][1]),
    L2 = Math.hypot(Q[3][0] - Q[0][0], Q[3][1] - Q[0][1]);
  const ax = (len, k) => {
    const b = bev / len,
      o = [0];
    for (let i = 0; i <= k; i++) o.push(b + ((1 - 2 * b) * i) / k);
    o.push(1);
    return o;
  };
  const nu = Math.max(1, Math.round((L1 / (1 / n)) * 0.9)),
    nv = Math.max(1, Math.round((L2 / (1 / n)) * 0.9)),
    U = ax(L1, nu),
    V = ax(L2, nv),
    Wd = U.length;
  const P = (u, v) => [
    mix(mix(Q[0][0], Q[1][0], u), mix(Q[3][0], Q[2][0], u), v),
    mix(mix(Q[0][1], Q[1][1], u), mix(Q[3][1], Q[2][1], u), v),
  ];
  const b = m.n,
    i0 = m.ni,
    sg = area2(Q) > 0 ? 1 : -1;
  V.forEach((v, j) =>
    U.forEach((u, i) => {
      const [x, z] = P(u, v),
        rim = i === 0 || j === 0 || i === Wd - 1 || j === V.length - 1;
      sh(u, v, x, z, rim ? 1 : 0);
      m.v(x, hf(u, v, x, z) - (rim ? bev * 0.8 : 0), z, 0, 1, 0, x, z);
    }),
  );
  for (let j = 0; j < V.length - 1; j++)
    for (let i = 0; i < Wd - 1; i++) {
      const a = b + j * Wd + i;
      sg > 0 ? m.quad(a, a + Wd, a + Wd + 1, a + 1) : m.quad(a, a + 1, a + Wd + 1, a + Wd);
    }
  m.smooth(b, i0);
  if (crisp)
    V.forEach((v, j) =>
      U.forEach((u, i) => {
        if (i && j && i < Wd - 1 && j < V.length - 1) {
          const o = (b + j * Wd + i) * 20 + 3;
          m.d[o] = m.d[o + 2] = 0;
          m.d[o + 1] = 1;
        }
      }),
    );
  for (let e = 0; e < 4; e++) {
    const idx = [],
      M = e % 2 ? V.length : Wd;
    const f =
      e === 0 ? (k) => [k, 0] : e === 1 ? (k) => [Wd - 1, k] : e === 2 ? (k) => [k, V.length - 1] : (k) => [0, k];
    let nx = (Q[(e + 1) % 4][1] - Q[e][1]) * sg,
      nz = -(Q[(e + 1) % 4][0] - Q[e][0]) * sg;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    for (let k = 0; k < M; k++) {
      const [i, j] = f(k),
        [x, z] = P(U[i], V[j]),
        y = hf(U[i], V[j], x, z) - bev * 0.8;
      sh(U[i], V[j], x, z, 1);
      const t = m.v(x, y, z, nx, 0, nz, k / M + x, y);
      sh(U[i], V[j], x, z, 2);
      idx.push(t, m.v(x, y - dep, z, nx, 0, nz, k / M + x, y - dep));
      if (k) quadO(m, idx[2 * k - 2], idx[2 * k], idx[2 * k + 1], idx[2 * k - 1]);
    }
  }
}
const quad4 = (a, b, u0, u1, g = 0.0035) => [
  at(a + g, u0 + g),
  at(a + g, u1 - g),
  at(b - g, u1 - g),
  at(b - g, u0 + g),
];
const rect = (x0, z0, x1, z1, g = 0.006) => [
  [x0 + g, z0 + g],
  [x1 - g, z0 + g],
  [x1 - g, z1 - g],
  [x0 + g, z1 - g],
];
function stoneTone(m, c, mossy = 1, worn = 0) {
  return (u, v, x, z, e) => {
    const w = wetAt(x, z),
      tr = Math.max(worn, traffic(x, z)),
      n = fbm(x * 2.2, z * 2.2, 17, 2);
    const ed = 1 - ss(0, 0.25, Math.min(u, 1 - u, v, 1 - v)),
      k = (e === 2 ? 0.86 : e ? 0.96 : 0.99 - 0.02 * ed) * mix(0.96, 0.88, 1 - tr);
    const moss = clamp((e ? 0.2 : 0.15 * ed) * (1 - 0.8 * tr) * ss(0.35, 0.75, n + 0.25 * w) * mossy, 0, 1);
    m.sh(
      c[0] * k,
      c[1] * k,
      c[2] * k,
      e === 2 ? 0.88 : 1,
      e === 1 ? 0.5 : e ? -0.3 : 0.02,
      e === 2 ? 0.4 : 0,
      clamp(0.62 + 0.3 * tr, 0, 1),
      moss,
      clamp(w * 0.55, 0, 1),
    );
  };
}
function flags(C, rng) {
  const m = C.pave,
    BOND = [[0.38], [0.64], [0.44], [0.66], [0.36], [0.58], [0.42], [0.62], [0.33, 0.72]];
  for (const c of COURSES) {
    const J = [0, ...BOND[c.i === 12 ? 8 : c.i % 8].map((f) => f + (rng() - 0.5) * 0.05), 1].map((f) =>
      mix(-HW, HW, f),
    );
    if (c.ext) {
      const sg = Math.sign(c.ext),
        e = Math.abs(c.ext),
        o = HW + e;
      sg < 0 ? J.unshift(-o) : J.push(o);
    }
    for (let i = 0; i < J.length - 1; i++) {
      const Q = quad4(c.a, c.b, J[i], J[i + 1]),
        cx = (Q[0][0] + Q[2][0]) / 2,
        cz = (Q[0][1] + Q[2][1]) / 2,
        out = Math.abs((J[i] + J[i + 1]) / 2) > HW;
      const st = out ? 1 : settle(cx, cz) * 0.5,
        amp = 0.002 + 0.008 * st,
        ta = (rng() - 0.5) * amp,
        tb = (rng() - 0.5) * amp,
        y0 = (rng() - 0.5) * 0.002 - 0.005 * st * (out ? 0.4 + rng() * 0.6 : 1);
      const col = c3(cmix(FLAG, [0.19, 0.186, 0.178], rng() * 0.8), (out ? 0.9 : 1) * (0.94 + 0.12 * rng()));
      m.ex[3] = 0.38 + 0.3 * rng();
      dressed(
        m,
        Q,
        (u, v) => y0 + ta * (u - 0.5) + tb * (v - 0.5),
        stoneTone(m, col, out ? 1.6 : 0.8),
        0.006,
        3,
        0.05,
        1,
      );
    }
    m.use([0.115, 0.106, 0.092], 0, { ao: 0.85, wear: 0.5, moss: 0.25, cav: 0.4 });
    poly(
      m,
      quad4(c.a, c.b, J[0], J[J.length - 1], -0.008).map((q) => [
        q[0],
        -0.013,
        c.b > ZR.len - 0.01 ? q[1] - 0.02 : q[1],
      ]),
      [0, 1, 0],
    );
  }
}
function kerb(m, Q, top, rng, moss = 0.35) {
  m.use(c3(KERB, 0.94 + 0.1 * rng()), 0.03, { edge: 0.4, moss: moss * (0.6 + 0.8 * rng()), hue: 0.02 });
  const tl = (rng() - 0.5) * 0.01,
    tp = (rng() - 0.5) * 0.008;
  dressed(
    m,
    Q,
    (u, v) => top + tl * (u - 0.5) + tp * (v - 0.5),
    (u, v, x, z, e) => {
      m.st(e === 1 ? 0.6 : e ? -0.4 : 0.1, e === 2 ? 0.65 : 1, e === 2 ? 0.3 : 0);
      m.ex[2] = wetAt(x, z) * 0.7;
    },
    0.016,
    4,
    0.22,
  );
}
function kerbs(C, rng) {
  const m = C.stone;
  for (const sg of [-1, 1]) {
    const E = (c) => (Math.sign(c.ext) === sg ? Math.abs(c.ext) : 0);
    const K = (a, b, u0, u1) =>
      kerb(
        m,
        sg > 0 ? quad4(a, b, HW + u0 - 0.003, HW + u1, 0.007) : quad4(a, b, -HW - u1, -HW - u0 + 0.003, 0.007),
        (b > ZR.len - 0.3 ? 0.045 : 0.075) + (rng() - 0.5) * 0.01,
        rng,
      );
    let i = 0;
    while (i < COURSES.length) {
      const e = E(COURSES[i]);
      let j = i;
      while (j + 1 < COURSES.length && E(COURSES[j + 1]) === e) j++;
      const ep = i ? E(COURSES[i - 1]) : 0,
        en = j < COURSES.length - 1 ? E(COURSES[j + 1]) : 0;
      let a = COURSES[i].a + (i ? 0 : 0.05),
        b = COURSES[j].b;
      if (ep > e) {
        K(a, a + KW, e, ep + KW);
        a += KW;
      }
      if (en > e) {
        K(b - KW, b, e, en + KW);
        b -= KW;
      }
      const n = Math.max(1, Math.round((b - a) / 0.6));
      for (let k = 0; k < n; k++) K(mix(a, b, k / n), mix(a, b, (k + 1) / n), e, e + KW);
      i = j + 1;
    }
  }
}
const WB = BEDS.find((B) => B.west),
  BX = ZR.R[ZR.R.length - 1][0],
  GAP = BX - HW - KW - (ARCH.pw + 0.23),
  BW0 = BX - HW - KW - (GAP > 0 && GAP < 0.7 ? GAP : 0);
function band(C, rng) {
  const m = C.pave,
    z0 = XT - HB,
    z1 = XT + HB,
    w0 = BW0,
    w1 = BX + HW + KW;
  let xa = w0,
    xb = w1;
  if (!WB) xa = Math.min(xa, ARCH.pw + 0.23);
  while (xb < ARCH.pe - 0.15 && workSD(xb + 0.05, XT - 0.3) < 0) xb += 0.05;
  if (ARCH.pe - 0.15 - xb < 0.45) xb = Math.max(w1, ARCH.pe - 0.15);
  const col = [0.215, 0.205, 0.185];
  m.ex[3] = 0.55;
  dressed(
    m,
    rect(w0, z0, w1, z1),
    (u, v, x) => 0.012 - 0.014 * Math.exp(-(((x - BX) / 0.4) ** 2)) * (0.7 + 0.3 * Math.sin(PI * v)),
    stoneTone(m, col, 0.4, 0.8),
    0.01,
    5,
    0.1,
    1,
  );
  for (const [a, b] of [
    [xa, w0],
    [w1, xb],
  ]) {
    if (b - a < 0.45) continue;
    const n = Math.max(1, Math.round((b - a) / 0.85));
    for (let k = 0; k < n; k++) {
      const p = mix(a, b, k / n),
        q = mix(a, b, (k + 1) / n),
        c = (p + q) / 2,
        open = ss(0, 0.6, Math.max(ARCH.clear[0] - c, c - ARCH.clear[1]));
      if (open > 0) kerb(C.stone, rect(p, z0, q, z1, 0.007), open < 0.5 ? 0.04 : FLANK, rng, 0.25);
      else {
        m.ex[3] = 0.45 + 0.2 * rng();
        dressed(m, rect(p, z0, q, z1), () => 0.014, stoneTone(m, c3(col, 0.95 + 0.06 * rng()), 0.6, 0.4), 0.015, 4);
      }
    }
  }
}
const BRICKS = [
  [0.13, 0.078, 0.06],
  [0.118, 0.075, 0.062],
  [0.14, 0.088, 0.066],
  [0.1, 0.066, 0.058],
];
function paver(m, Q, y0, tx, tz, c, wear, moss, wet, rnd) {
  let cx = 0,
    cz = 0;
  for (const p of Q) {
    cx += p[0];
    cz += p[1];
  }
  cx /= Q.length;
  cz /= Q.length;
  m.ex[3] = rnd;
  const n = Q.length,
    sg = area2(Q) < 0 ? -1 : 1,
    b = m.n,
    H = (x, z) => y0 + tx * (x - cx) + tz * (z - cz);
  const ins = Q.map((p) => {
    const dx = cx - p[0],
      dz = cz - p[1],
      l = Math.hypot(dx, dz) || 1,
      k = Math.min(0.3, 0.009 / l);
    return [p[0] + dx * k, p[1] + dz * k];
  });
  const dir = Q.map((p) => {
    const dx = p[0] - cx,
      dz = p[1] - cz,
      l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  });
  m.sh(c[0] * 0.6, c[1] * 0.6, c[2] * 0.6, 0.6, -0.5, 0.8, 0, Math.min(1, moss + 0.25), wet);
  for (let i = 0; i < n; i++)
    m.v(Q[i][0], H(Q[i][0], Q[i][1]) - 0.03, Q[i][1], dir[i][0], 0.2, dir[i][1], Q[i][0], Q[i][1]);
  m.sh(
    c[0] * 0.88,
    c[1] * 0.88,
    c[2] * 0.88,
    0.92,
    0.6,
    0.15,
    0.2 + 0.5 * wear,
    Math.min(1, moss * 1.1 + 0.1 * (1 - wear)),
    wet,
  );
  for (let i = 0; i < n; i++)
    m.v(Q[i][0], H(Q[i][0], Q[i][1]) - 0.006, Q[i][1], dir[i][0] * 0.3, 0.954, dir[i][1] * 0.3, Q[i][0], Q[i][1]);
  m.sh(c[0], c[1], c[2], 1, 0.15, 0, 0.15 + 0.75 * wear, moss * 0.75, wet);
  for (let i = 0; i < n; i++) m.v(ins[i][0], H(ins[i][0], ins[i][1]), ins[i][1], 0, 1, 0, ins[i][0], ins[i][1]);
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        A = b + r * n,
        B = A + n;
      if (sg > 0) m.quad(A + i, B + i, B + j, A + j);
      else m.quad(A + i, A + j, B + j, B + i);
    }
  const T = b + 2 * n;
  for (let i = 1; i < n - 1; i++) sg > 0 ? m.tri(T, T + i + 1, T + i) : m.tri(T, T + i, T + i + 1);
}
const dTank = (x, z) => Math.hypot(Math.max(0, x - TANK.x1), Math.max(TANK.z0 - z, 0, z - TANK.z1));
const workWet = (x, z) => 0.9 * ss(1.1, 0.15, dTank(x, z) + (fbm(x * 1.6, z * 1.6, 51, 2) - 0.5) * 0.6);
const walk = (x, z) => 0.9 * Math.exp(-(((x - pathX(z)) / 0.55) ** 2));
const workH = (x, z) => 0.008 * (fbm(x * 0.9, z * 0.9, 40, 2) - 0.5) - 0.004;
function cutRect(P, r) {
  let mnx = 1e9,
    mxx = -1e9,
    mnz = 1e9,
    mxz = -1e9;
  for (const p of P) {
    mnx = Math.min(mnx, p[0]);
    mxx = Math.max(mxx, p[0]);
    mnz = Math.min(mnz, p[1]);
    mxz = Math.max(mxz, p[1]);
  }
  if (mxx <= r[0] || mnx >= r[2] || mxz <= r[1] || mnz >= r[3]) return P;
  const C = [clip(P, [r[0], 0], 1, 0), clip(P, [r[2], 0], -1, 0), clip(P, [0, r[1]], 0, 1), clip(P, [0, r[3]], 0, -1)];
  let best = [],
    ba = 0;
  for (const c of C) {
    if (c.length < 3) continue;
    const a = Math.abs(area2(c));
    if (a > ba) {
      ba = a;
      best = c;
    }
  }
  return best;
}
function workFloor(C, rng) {
  const m = C.pave,
    x0 = W.x0,
    x1 = W.x1 - 0.1,
    z0 = W.z0,
    zT = XT - HB - 0.004;
  const holes = [
    [TANK.x0 - 0.5, TANK.z0 + 0.2, TANK.x1 - 0.2, TANK.z1 - 0.2],
    [DOOR.cx - DOOR.hw, z0 - 0.1, DOOR.cx + DOOR.hw, z0 + 0.3],
    ...BEDS.map(({ b }) => [b[0] + 0.05, b[1] + 0.05, b[2] - 0.05, b[3] - 0.05]),
  ];
  const lay = (Q) => {
    const cx = (Q[0][0] + Q[2][0]) / 2,
      cz = (Q[0][1] + Q[2][1]) / 2;
    if (cx < x0 - 0.2 || cx > x1 + 0.2 || cz < z0 - 0.2 || cz > zT + 0.2) return;
    let P = clip(clip(clip(clip(Q, [x0, 0], -1, 0), [x1, 0], 1, 0), [0, z0], 0, -1), [0, zT], 0, 1);
    for (const r of holes) {
      if (P.length < 3) return;
      P = cutRect(P, r);
    }
    if (P.length < 3 || Math.abs(area2(P)) < 0.0008) return;
    let qx = 0,
      qz = 0;
    for (const q of P) {
      qx += q[0] / P.length;
      qz += q[1] / P.length;
    }
    const edge = Math.min(qx - x0, x1 - qx, qz - z0, -workSD(qx, qz), 0.25 + zT - qz),
      under =
        ss(STAGE.x0 - 0.4, STAGE.x0 + 0.25, qx) *
        ss(STAGE.z1 + 0.4, STAGE.z1 - 0.4, qz) *
        ss(STAGE.z0 - 0.4, STAGE.z0 + 0.4, qz);
    const w = walk(qx, qz),
      wet = workWet(qx, qz),
      big = fbm(qx * 0.7, qz * 0.7, 33, 3),
      v = rng();
    let c = c3(BRICKS[v < 0.4 ? 0 : v < 0.72 ? 1 : v < 0.9 ? 2 : 3], (0.9 + 0.18 * rng()) * (0.92 + 0.16 * big));
    c = cmix(c, [0.15, 0.118, 0.1], 0.38 * w);
    const alg = clamp(ss(0.35, 0.9, wet) * (1 - 0.5 * w), 0, 1);
    c = cmix(c, [0.05, 0.055, 0.03], alg * 0.4);
    c = cmix(
      c,
      [0.07, 0.055, 0.04],
      clamp(ss(0.7, -0.1, edge) * 0.45 + under * 0.3 + ss(XT - 1.5, XT, qz) * 0.15, 0, 0.8),
    );
    const moss = clamp((ss(0.5, 0.05, edge) * 0.6 + under * 0.35 + alg * 0.6) * (1 - 0.7 * w) - 0.05, 0, 1);
    const j = () => (rng() - 0.5) * 0.025;
    paver(m, P, workH(qx, qz) + (rng() - 0.5) * 0.005, j(), j(), c, w * 0.85, moss, wet, 0.35 + 0.3 * rng());
  };
  const u = 0.115,
    cs = Math.SQRT1_2,
    ox = pathX(mix(z0, XT, 0.5)),
    oz = (z0 + XT) / 2,
    toW = (i, j) => [ox + (i - j) * u * cs, oz + (i + j) * u * cs];
  const N = Math.ceil(Math.hypot(x1 - x0, XT - z0) / u / 2) + 4,
    g = 0.04;
  const emit = (i0, j0, i1, j1) =>
    lay([toW(i0 + g, j0 + g), toW(i1 - g, j0 + g), toW(i1 - g, j1 - g), toW(i0 + g, j1 - g)]);
  for (let i = -N; i <= N; i++)
    for (let j = -N; j <= N; j++)
      if ((((i - j) % 4) + 4) % 4 === 0) {
        emit(i, j, i + 2, j + 1);
        emit(i + 2, j - 1, i + 3, j + 1);
      }
}
function beds(C, rng) {
  const m = C.stone,
    K = (a, b, c, d, top) => {
      m.use(c3(KERB, 0.92), 0.04, { wear: 0.45, moss: 0.08, hue: 0.02 });
      dressed(
        m,
        rect(a, b, c, d, 0.003),
        () => top,
        (u, v, x, z, e) => m.st(e === 1 ? 0.5 : 0.05, e === 2 ? 0.75 : 1),
        0.012,
        2,
        top + 0.06,
        1,
      );
    };
  for (const B of BEDS) {
    const [a, b, c, d] = B.b,
      n = Math.max(1, Math.round((Math.min(d, XT + HB) - Math.max(b, W.z0)) / 0.75));
    const za = B.west ? b + KB : W.z0 + 0.04,
      zb = B.west ? XT + HB : d - KB,
      x = B.west ? c - KB : a;
    if (B.west) K(W.x0 - 0.02, b, c, b + KB, B.top);
    else K(a, d - KB, W.x1 - 0.08, d, B.top);
    for (let i = 0; i < n; i++) K(x, mix(za, zb, i / n), x + KB, mix(za, zb, (i + 1) / n), B.top);
    if (B.west) K(c, XT - 0.08, ARCH.pw - 0.2, XT + HB, B.top);
  }
}
export function soilH(x, z) {
  const g = groundH(x, z),
    pd = pathSD(x, z),
    sp = bayD(x, z);
  let h = g + (fbm(x * 2.5, z * 2.5, 61, 2) - 0.5) * 0.03;
  h = mix(Math.min(h, -0.03), h + 0.02 * ss(0.15, 0.25, pd) * ss(0.6, 0.3, pd), ss(0.14, 0.26, pd));
  if (sp < 0.6) h = Math.min(h, mix(-0.05, mix(0.04, h, ss(0.2, 0.6, sp)), ss(0.04, 0.2, sp)));
  return h;
}
function floorH(x, z, B) {
  if (z > XT + 1.2) return soilH(x, z);
  if (B) return mix(bedH(B, x, z), soilH(x, z), ss(XT, XT + 1.2, z));
  const under = -0.03;
  if (z < XT - HB - 0.06) return under;
  const [c0, c1] = ARCH.clear,
    out = Math.max(c0 - x, x - c1);
  let cap = WB && x < ARCH.pw ? WB.top - 0.06 : mix(0.0, FLANK - 0.025, ss(0, 0.35, out));
  if (x > c0 - 0.15 && x < Math.max(c1 + 0.12, BX + HW + KW)) cap = -0.03;
  const fern = Math.min(soilH(x, z), cap + 0.4 * ss(XT + HB, XT + 0.9, z) + ss(XT + 0.9, XT + 1.2, z));
  return z < XT ? under : fern;
}
function soil(C) {
  const m = C.soil,
    x0 = W.x0 - 0.04,
    x1 = W.x1 - 0.05,
    step = 0.11,
    nx = Math.round((x1 - x0) / step),
    nz = Math.round((W.floor1 - W.z0) / step),
    Wd = nx + 1;
  m.use([0.05, 0.04, 0.028], 0, { hue: 0 });
  m.ex[3] = 0.5;
  const b = m.n,
    i0 = m.ni;
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      let x = mix(x0, x1, i / nx),
        z = mix(W.z0 - 0.03, W.floor1, j / nz);
      for (const B of BEDS) {
        const [a, c, d, e] = B.b,
          kx = B.west ? d - KB / 2 : a + KB / 2,
          kz = B.west ? c + KB / 2 : e - KB / 2;
        if (Math.abs(x - kx) < step / 2 && z > c - step && z < e + step) x = kx;
        if (Math.abs(z - kz) < step / 2 && x > a - step && x < d + step) z = kz;
      }
      const B = bedAt(x, z),
        y = floorH(x, z, B);
      const n = fbm(x * 1.5, z * 1.5, 62, 2),
        w = wetAt(x, z),
        mo = moisture(clamp(x, W.x0 + 0.1, W.x1 - 0.1), z),
        bed = B ? 1 - ss(XT, XT + 1.2, z) : 0,
        fern = ss(XT - 0.5, XT + 1, z);
      const k = (0.75 + 0.5 * n) * (1 - 0.25 * w) * mix(1, 0.7, bed);
      m.sh(
        0.06 * k,
        0.047 * k,
        0.032 * k,
        0.95 - 0.2 * ss(0.3, 0, Math.min(x - W.x0, W.x1 - x)),
        0,
        0.15,
        0,
        clamp(mix((0.2 + 0.45 * mo) * ss(0.35, 0.7, n) * 1.3 * fern, 0.8 + 0.2 * n, bed), 0, 1),
        clamp(w * 1.2 + 0.15 * mo * fern + 0.3 * bed, 0, 1),
      );
      m.v(x, y + (B ? 0.02 * (n - 0.5) : 0), z, 0, 1, 0, x, z);
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = b + j * Wd + i;
      m.quad(a, a + Wd, a + Wd + 1, a + 1);
    }
  m.smooth(b, i0);
  curvature(m, b, i0, 4);
}
