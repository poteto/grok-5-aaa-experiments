//
import { clamp, sat, ss, mix, smooth1, vnoise, rng } from './util.js';
import { shapeCascade } from '../terrain/scarp4/mix-join-cascade.js';

//
export const RAVINE = [
  [106.9, -28.5, -154.7, 4],
  [112.7, -38.5, -128.6, 5],
  [111.9, -48.5, -99.5, 6],
  [114, -56.5, -69.5, 6],
  [116.8, -61, -44.6, 6.5],
  [123.6, -62.5, -28, 6.5],
  [129.3, -64, -14.1, 7],
  [134.6, -70.5, 2.1, 8],
  [145.2, -80.5, 38.8, 9],
  [114, -94, 80.1, 10],
  [82.8, -104.5, 105, 12],
  [56.1, -110, 121.5, 16],
];

const valid = (r) =>
  Array.isArray(r) &&
  r.length > 3 &&
  r.every((p) => p && p.length >= 4 && [0, 1, 2, 3].every((c) => Number.isFinite(p[c])));
//
export async function ravineCourse(T) {
  const r = T?.ravine || T?.RAVINE;
  if (!valid(r)) return RAVINE;
  const out = r.map((p) => [p[0], p[1], p[2], p[3]]);
  out.live = true;
  return out;
}

const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

//
export function buildSide(T, course, waterAt, rowAt) {
  const S = buildSide0(T, course, waterAt, rowAt);
  try {
    return course.live ? shapeCascade(S) : S;
  } catch (e) {
    console.warn('mix join cascade:', e);
    return S;
  }
}
function buildSide0(T, course, waterAt, rowAt) {
  const ground = (x, z) => {
    const h = T.heightAt(x, z);
    let r = null;
    try {
      r = T.rockTopAt?.(x, z);
    } catch {}
    return Number.isFinite(r) && r > h && r < h + 8 ? r : h;
  };
  const loose = (x, z) => {
    try {
      return clamp(+(T.talusAt?.(x, z) || 0), 0, 1);
    } catch {
      return 0;
    }
  };
  //
  const raw = [];
  for (let i = 0; i + 1 < course.length; i++) {
    const a = course[i],
      b = course[i + 1],
      n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2])));
    for (let k = 0; k < n; k++) raw.push([0, 1, 2, 3].map((c) => mix(a[c], b[c], k / n)));
  }
  raw.push(course[course.length - 1].slice());
  //
  const e = raw[raw.length - 1],
    e0 = raw[raw.length - 6],
    el = Math.hypot(e[0] - e0[0], e[2] - e0[2]) || 1;
  for (let k = 1; k <= 25; k++)
    raw.push([e[0] + ((e[0] - e0[0]) / el) * k, e[1], e[2] + ((e[2] - e0[2]) / el) * k, e[3]]);
  let X = smooth1(
      smooth1(
        raw.map((p) => p[0]),
        8,
      ),
      8,
    ),
    Z = smooth1(
      smooth1(
        raw.map((p) => p[2]),
        8,
      ),
      8,
    );
  const N = raw.length,
    dirAt = (X, Z, i) => {
      const a = Math.max(0, i - 4),
        b = Math.min(N - 1, i + 4),
        dx = X[b] - X[a],
        dz = Z[b] - Z[a],
        l = Math.hypot(dx, dz) || 1;
      return [dx / l, dz / l];
    };
  //
  let i0 = -1,
    ok = 0;
  for (let i = 0; i < N; i++) {
    const d = Math.abs(ground(X[i], Z[i]) - raw[i][1]);
    if (d < 8) ok++;
    if (d < 16 && i0 < 0) i0 = i;
  }
  if (i0 < 0 || (!course.live && ok < N * 0.4)) return null;
  //
  const K = 16,
    W = 2 * K + 1,
    G0 = new Float64Array(N * W),
    cost = new Float64Array(N * W),
    from = new Int16Array(N * W),
    D = [];
  for (let i = 0; i < N; i++) {
    const [dx, dz] = (D[i] = dirAt(X, Z, i)),
      lim = Math.min(K, raw[i][3] + 6);
    let low = 1e9;
    for (let c = 0; c < W; c++) {
      const o = c - K,
        g = (G0[i * W + c] = ground(X[i] + dz * o, Z[i] - dx * o));
      if (Math.abs(o) <= lim) low = Math.min(low, g);
    }
    for (let c = 0; c < W; c++) {
      const o = c - K,
        k = i * W + c,
        g = G0[k];
      const here = Math.min(g - low, 14) * 0.6 + 0.015 * o * o + (Math.abs(o) > lim ? 50 : 0);
      if (!i) {
        cost[k] = here;
        continue;
      }
      let best = 1e18,
        bc = c;
      for (let q = Math.max(0, c - 1); q <= Math.min(W - 1, c + 1); q++) {
        const p = k - W + q - c,
          v = cost[p] + (q === c ? 0 : 0.8) + 6 * Math.max(0, g - G0[p]);
        if (v < best) {
          best = v;
          bc = q;
        }
      }
      cost[k] = best + here;
      from[k] = bc;
    }
  }
  const off = new Float64Array(N);
  let bc = K;
  for (let c = 0; c < W; c++) if (cost[(N - 1) * W + c] < cost[(N - 1) * W + bc]) bc = c;
  for (let i = N - 1; i >= 0; i--) {
    off[i] = bc - K;
    bc = from[i * W + bc];
  }
  const so = smooth1(smooth1(off, 5), 5),
    X2 = new Float64Array(N),
    Z2 = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const [dx, dz] = D[i],
      o = so[i] + 1.0 * (vnoise(i / 16, 3.1, 71) - 0.5) * 2;
    X2[i] = X[i] + dz * o;
    Z2[i] = Z[i] - dx * o;
  }
  X = X2;
  Z = Z2;
  //
  let i1 = N - 1,
    mouthY = null;
  for (let i = i0; i < N; i++) {
    const w = waterAt(X[i], Z[i]);
    if (w != null && ground(X[i], Z[i]) < w - 0.3) {
      i1 = Math.min(N - 1, i + 5);
      mouthY = w;
      break;
    }
  }
  i0 = Math.min(i0 + 3, i1);
  const n = i1 - i0 + 1;
  if (n < 30) return null;
  const G = new Float64Array(n),
    Lz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    G[i] = ground(X[i0 + i], Z[i0 + i]);
    Lz[i] = loose(X[i0 + i], Z[i0 + i]);
  }
  const L = smooth1(Lz, 4);
  //
  const Y = new Float64Array(n);
  Y[n - 1] = G[n - 1];
  for (let i = n - 2; i >= 0; i--) Y[i] = Math.max(G[i], Math.min(Y[i + 1] + 0.02, G[i] + 1.2));
  //
  const Yf = Y.slice();
  for (let i = 1; i < n; i++) Yf[i] = Math.max(Y[i], Math.min(Yf[i - 1] - 1.1, Y[i] + 2.5));
  const Ys = smooth1(Yf, 2);
  for (let i = 0; i < n; i++) {
    Y[i] = Math.max(Ys[i], G[i]) + 0.45 + 0.6 * L[i];
    if (mouthY != null) Y[i] = Math.max(Y[i], mouthY + 0.05);
  }
  const slope = smooth1(
    Float64Array.from(Y, (_, i) => Math.max(0, (Y[Math.max(0, i - 3)] - Y[Math.min(n - 1, i + 3)]) / 6)),
    3,
  );
  //
  const R = rng(515),
    steps = [];
  for (let s = 6; s < n - 8;) {
    const len = 7 + 13 * R(),
      gap = 7 + 13 * R();
    steps.push({
      s,
      len,
      gap,
      k: 0.8 + 0.2 * R(),
      split: R() < 0.6 ? (R() - 0.5) * 0.8 : null,
      pool: 0.25 + 0.55 * R(),
      neck: 0.3 + 0.3 * R(),
      sw: (R() - 0.5) * 2,
    });
    s += len + gap;
  }
  const energy = new Float64Array(n),
    width = new Float64Array(n),
    split = new Float64Array(n),
    cut = new Float64Array(n),
    sway = new Float64Array(n),
    pool = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let en = 0.15 + 0.35 * ss(0.3, 0.8, slope[i]),
      wd = 1,
      pl = 0,
      sw = 0;
    for (const st of steps) {
      const d = i - st.s;
      if (d < -6 || d > st.len + st.gap + 6) continue;
      const inS = ss(-1.5, 1.5, d) * (1 - ss(st.len * 0.7, st.len + 9, d));
      en = Math.max(en, st.k * inS);
      const p = ss(st.len * 0.4, st.len + 5, d) * (1 - ss(st.len + st.gap * 0.4, st.len + st.gap + 2, d));
      wd *= 1 - st.neck * ss(-5, 0, d) * (1 - ss(st.len * 0.4, st.len, d)) + st.pool * p;
      pl = Math.max(pl, p);
      sw += st.sw * p;
      if (st.split != null && d > -5 && d < st.len + 4) {
        split[i] = st.split;
        cut[i] = Math.max(cut[i], ss(-2, 2, d) * (1 - ss(st.len - 2, st.len + 2, d)));
      }
    }
    energy[i] = en;
    pool[i] = pl;
    sway[i] = sw * 1.8 + 2.5 * (vnoise(i / 23, 7.7, 73) - 0.5);
    width[i] =
      1.3 *
      (2.0 + (1.2 * i) / n) *
      wd *
      (0.65 + 0.7 * vnoise(i / 11, 1.3, 72)) *
      (1 + 0.7 * ss(n - 25, n, i)) *
      mix(0.5, 1, ss(0, 20, i));
  }
  const E = smooth1(energy, 2),
    Wd = smooth1(smooth1(width, 3), 3),
    Sw = smooth1(smooth1(sway, 4), 4),
    Pl = smooth1(pool, 2);
  //
  const bankL = smooth1(
      Float64Array.from({ length: n }, (_, i) => 0.7 + 0.6 * vnoise(i / 7, 2.2, 74)),
      2,
    ),
    bankR = smooth1(
      Float64Array.from({ length: n }, (_, i) => 0.7 + 0.6 * vnoise(i / 7, 9.4, 75)),
      2,
    );
  const across = (i, m) => Sw[i] * (1 - ss(n - 20, n, i)) + m * Wd[i] * 1.3 * (m < 0 ? bankL[i] : bankR[i]);
  const V = [],
    I = [],
    P = [],
    nc = 10,
    path = [],
    stones = [];
  let t = 0;
  //
  const H = new Float64Array(n * (nc + 1)),
    dirs = [];
  for (let i = 0; i < n; i++) {
    const [dx, dz] = (dirs[i] = dirAt(X, Z, i0 + i));
    for (let c = 0; c <= nc; c++) {
      const m = (c / nc) * 2 - 1,
        o = across(i, m),
        g = ground(X[i0 + i] + dz * o, Z[i0 + i] - dx * o);
      H[i * (nc + 1) + c] = clamp(g + 0.35 + 0.6 * L[i], Y[i] - 1.2, Y[i] + 1.5);
    }
  }
  for (let c = 0; c <= nc; c++) {
    const col = smooth1(
      Float64Array.from({ length: n }, (_, i) => H[i * (nc + 1) + c]),
      2,
    );
    for (let i = 0; i < n; i++) H[i * (nc + 1) + c] = col[i];
  }
  for (let i = 0; i < n; i++) {
    const [dx, dz] = dirs[i],
      sp = (3 + 7 * sat(slope[i] * 2.5) + 1.5 * E[i]) * (1 - 0.5 * Pl[i]);
    t += 1 / sp;
    const fade = ss(0, 14, i) * (1 - ss(n - 6, n - 1, i));
    const ia = Math.max(0, i - 1),
      ib = Math.min(n - 1, i + 1);
    const Tg = nrm([X[i0 + ib] - X[i0 + ia], Y[ib] - Y[ia], Z[i0 + ib] - Z[i0 + ia]]),
      Sd = [dz, 0, -dx];
    let Nn = nrm(crs(Tg, Sd));
    if (Nn[1] < 0) Nn = Nn.map((v) => -v);
    if (i % 6 === 0) path.push([X[i0 + i], Y[i], Z[i0 + i], Wd[i]]);
    for (let c = 0; c <= nc; c++) {
      const m = (c / nc) * 2 - 1,
        o = across(i, m),
        x = X[i0 + i] + dz * o,
        z = Z[i0 + i] - dx * o;
      let y = mix(Y[i], H[i * (nc + 1) + c], ss(0.2, 1, Math.abs(m))) + 0.35 * (1 - m * m) * E[i] - 0.3 * m * m;
      if (mouthY != null) y = Math.max(y, mouthY + 0.05);
      //
      const thread = Pl[i] * ss(0.15, 0.8, Math.abs(m - 0.8 * (vnoise(i / 12, 4.4, 76) - 0.5)));
      V.push(
        x,
        y,
        z,
        fade,
        Nn[0],
        Nn[1],
        Nn[2],
        Math.max(E[i], 0.6 * Pl[i]) * (1 - 0.85 * thread),
        o + 50,
        t,
        m,
        (1 - Math.abs(m)) * Wd[i] * 1.3,
        Tg[0] * sp,
        Tg[1] * sp,
        Tg[2] * sp,
        1 - m * m,
        7.3,
        0.75,
        10,
        i / (n - 1),
        dz,
        -dx,
        split[i],
        cut[i],
      );
      if (i && c) {
        const w = nc + 1,
          v4 = i * w + c,
          v0 = v4 - w - 1;
        I.push(v0, v0 + w, v0 + 1, v0 + 1, v0 + w, v4);
      }
    }
  }
  //
  const stone = (i, m, r, h, foam) => {
    i = clamp(Math.round(i), 0, n - 1);
    if (i < 15 || i > n - 12) return;
    const [dx, dz] = dirs[i],
      o = across(i, m),
      x = X[i0 + i] + dz * o,
      z = Z[i0 + i] - dx * o,
      g = ground(x, z);
    const y = Math.max(Y[i], g - 0.3);
    if (g > Y[i] + 3) return;
    stones.push({ x, z, y, r, h, seed: Math.floor(R() * 1e6), foam, depth: clamp(y - g + 1.5 + r, 2, 7) });
  };
  for (const st of steps) {
    const w = Wd[clamp(Math.round(st.s + st.len / 2), 0, n - 1)];
    if (st.split != null) stone(st.s + st.len * 0.4, st.split, clamp(w * 0.5, 1.6, 2.8), 1.3 + 0.9 * R(), 1);
    const sg = R() < 0.5 ? -1 : 1;
    stone(st.s - 1, sg * 0.7, 2.2 + 1.6 * R(), 1.5 + 1.2 * R(), 0.8);
    if (R() < 0.6) stone(st.s + 2 + 5 * R(), -sg * 0.75, 1.6 + 1.2 * R(), 1.0 + 0.8 * R(), 0.8);
    if (R() < 0.7)
      stone(
        st.s + st.len + st.gap * (0.3 + 0.5 * R()),
        (R() < 0.5 ? -1 : 1) * (0.3 + 0.4 * R()),
        1.5 + 1.4 * R(),
        0.9 + 0.9 * R(),
        0.4,
      );
  }
  //
  for (const st of steps) {
    const i = Math.min(n - 1, Math.round(st.s + st.len)),
      [dx, dz] = dirs[i],
      steep = sat(slope[Math.max(0, i - 4)] * 1.5);
    for (let k = 0; k < 4 + 8 * steep; k++) {
      const o = across(i, (R() - 0.5) * 1.1),
        f = 1 + 2.5 * R();
      P.push(
        X[i0 + i] + dz * o,
        Y[i] + 0.1,
        Z[i0 + i] - dx * o,
        R(),
        dx * f,
        2 + 3 * R() * (0.6 + steep),
        dz * f,
        3,
        0.7 + 0.7 * R() + 0.6 * steep,
        1 + 0.8 * R(),
        0.55 * st.k,
        R(),
        R() * 0.2,
        0,
        i / (n - 1),
        Y[i] - 0.5,
      );
    }
  }
  return { V, I, P, path, stones, mouth: [X[i1], Y[n - 1], Z[i1]], head: [X[i0], Y[0], Z[i0]], len: n };
}
