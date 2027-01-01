import { clamp, smooth, sub, madd, dot, norm, len } from './core.js';
import { SPEC } from './spec.js';
import { FIXTURES, plan, perform } from '../motion/index.js';
import { T as EV } from '../motion/take.js';
const LV = SPEC.lever;

const XOUT = -0.18,
  BIAS = [0, -0.08, -0.12],
  TIP = 0.065;
function link(X, i, j, rest, k, n, minOnly) {
  const a = i * 3,
    b = j * 3,
    dx = X[b] - X[a],
    dy = X[b + 1] - X[a + 1],
    dz = X[b + 2] - X[a + 2],
    d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
  if (minOnly && d >= rest) return;
  const wa = i === 0 ? 0 : 1,
    wb = j === n - 1 ? 0 : 1,
    s = (((d - rest) / d) * k) / (wa + wb);
  X[a] += dx * s * wa;
  X[a + 1] += dy * s * wa;
  X[a + 2] += dz * s * wa;
  X[b] -= dx * s * wb;
  X[b + 1] -= dy * s * wb;
  X[b + 2] -= dz * s * wb;
}
function keepLength(X, n, seg, it) {
  for (let k = 0; k < it; k++) {
    for (let i = 0; i < n - 1; i++) link(X, i, i + 1, seg[i], 1, n);
    for (let i = n - 2; i >= 0; i--) link(X, i, i + 1, seg[i], 1, n);
  }
}

function outLimit(y, z) {
  const p = LV.pivot,
    dy = y - p[1],
    dz = z - p[2],
    r = Math.hypot(dy, dz);
  const c = clamp(Math.atan2(dz, dy), Math.min(LV.a0, LV.a1) - 0.2, Math.max(LV.a0, LV.a1) + 0.2),
    q = Math.min(r, LV.len + 0.04);
  const d = Math.hypot(dy - q * Math.cos(c), dz - q * Math.sin(c));
  return p[0] + XOUT - 0.06 * (1 - smooth(0.12, 0.2, r)) + Math.max(0, d - 0.06) * 1.5;
}
function blurOver(D, m, F, w) {
  const O = new Float32Array(D.length);
  for (let f = 0; f < F; f++)
    for (let s = -w; s <= w; s++) {
      const j = clamp(f + s, 0, F - 1) * m;
      for (let k = 0; k < m; k++) O[f * m + k] += D[j + k] / (2 * w + 1);
    }
  return O;
}
function clearTether(ln) {
  const { n, F, track, on } = ln.sim,
    m = n * 3,
    out = Float32Array.from(track);
  const t0 = EV.lever0 - 2.6,
    t1 = EV.lever0 - 0.9,
    fl = Math.min(F - 2, Math.floor(t0 * 30));
  const X = new Float64Array(m),
    seg = new Float64Array(n);
  const load = (f) => {
    for (let k = 0; k < m; k++) X[k] = track[f * m + k];
    for (let i = 0; i < n - 1; i++)
      seg[i] = Math.hypot(X[i * 3 + 3] - X[i * 3], X[i * 3 + 4] - X[i * 3 + 1], X[i * 3 + 5] - X[i * 3 + 2]);
  };
  const p = LV.pivot,
    gy = p[1] + LV.len * Math.cos(LV.a0),
    gz = p[2] + LV.len * Math.sin(LV.a0);
  const D = new Float32Array(m * F),
    late = new Float32Array(m * F);
  for (let f = 0; f < F; f++) {
    if (!on[f]) continue;
    load(f);
    if (f > fl) {
      const e1 = X.slice(3, 6),
        e2 = X.slice(m - 6, m - 3);
      for (let i = 1; i < n - 1; i++) {
        const s = Math.sin((Math.PI * i) / (n - 1));
        for (let c = 0; c < 3; c++) X[i * 3 + c] += BIAS[c] * s;
      }
      for (let it = 0; it < 40; it++) {
        for (let i = 1; i < n - 1; i++) link(X, i - 1, i + 1, seg[i - 1] + seg[i], 0.3, n, true);
        for (let i = 2; i < n - 2; i++)
          link(X, i - 2, i + 2, (seg[i - 2] + seg[i - 1] + seg[i] + seg[i + 1]) * 0.9, 0.15, n, true);
        for (let c = 0; c < 3; c++) {
          X[3 + c] += (e1[c] - X[3 + c]) * 0.1;
          X[m - 6 + c] += (e2[c] - X[m - 6 + c]) * 0.1;
        }
        for (let i = 2; i < n - 2; i++) {
          const l = outLimit(X[i * 3 + 1], X[i * 3 + 2]);
          if (X[i * 3] > l) X[i * 3] -= (X[i * 3] - l) * 0.5;
        }
        keepLength(X, n, seg, 2);
      }
    } else {
      for (let it = 0; it < 20; it++) {
        for (let i = 1; i < n - 1; i++) {
          const o = i * 3,
            ex = X[o] - clamp(X[o], p[0] - 0.11, p[0] + 0.08),
            ey = X[o + 1] - gy,
            ez = X[o + 2] - gz,
            d = Math.hypot(ex, ey, ez);
          if (d < TIP && d > 1e-6) {
            const k = (0.5 * (TIP - d)) / d;
            X[o] += ex * k;
            X[o + 1] += ey * k;
            X[o + 2] += ez * k;
          }
        }
        for (let i = 1; i < n - 1; i++) link(X, i - 1, i + 1, seg[i - 1] + seg[i], 0.05, n, true);
        keepLength(X, n, seg, 2);
      }
    }
    keepLength(X, n, seg, 20);
    const T_ = f > fl ? late : D;
    for (let k = 0; k < m; k++) T_[f * m + k] = X[k] - track[f * m + k];
  }
  const early = new Float32Array(m * F);
  for (let f = 0; f <= fl; f++)
    for (let k = 0; k < m; k += 3) {
      let best = 0,
        bj = 0;
      for (let s = -12; s <= 12; s++) {
        const j = clamp(f + s, 0, fl) * m + k,
          g = Math.hypot(D[j], D[j + 1], D[j + 2]);
        if (g > best) {
          best = g;
          bj = j;
        }
      }
      if (best > 0) for (let c = 0; c < 3; c++) early[f * m + k + c] = D[bj + c] * 1.2;
    }
  for (let f = 0; f <= fl; f++) late.copyWithin(f * m, (fl + 1) * m, (fl + 2) * m);
  const S1 = blurOver(blurOver(early, m, F, 8), m, F, 8),
    S2 = blurOver(blurOver(late, m, F, 12), m, F, 12);
  for (let f = 0; f < F; f++) {
    if (!on[f]) continue;
    const w = smooth(t0, t1, f / 30);
    let any = w;
    for (let k = 0; k < m; k++) any = Math.max(any, Math.abs(S1[f * m + k]));
    if (any < 1e-6) continue;
    load(f);
    for (let k = 3; k < m - 3; k++) X[k] += S1[f * m + k] + S2[f * m + k] * w;
    keepLength(X, n, seg, 60);
    out.set(X, f * m);
  }
  return out;
}
let HOLD = null;
const NONE = { need: 0 };
function holdField(x, y, z, R) {
  if (Math.abs(y - HOLD.a[1]) > 0.4) return NONE;
  const p = [x, y, z],
    ab = sub(HOLD.b, HOLD.a),
    t = clamp(dot(sub(p, HOLD.a), ab) / dot(ab, ab)),
    e = sub(p, madd(HOLD.a, ab, t)),
    d = len(e);
  return { need: Math.max(0, R - d), dir: norm(e) };
}
function spread(D, n, F, along, over, f0, f1) {
  const mag = (A, i) => Math.hypot(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]);
  const pass = (A, w, idx) => {
    const O = new Float32Array(A.length);
    for (let f = f0; f <= f1; f++)
      for (let i = 0; i < n; i++) {
        const [k, N, at] = idx(f, i);
        let best = 0,
          bi = -1,
          bw = 0;
        for (let s = -w; s <= w; s++) {
          const j = k + s;
          if (j < 0 || j >= N) continue;
          const g = 1 - (s / (w + 1)) ** 2,
            m = mag(A, at(j)) * g;
          if (m > best) {
            best = m;
            bi = at(j);
            bw = g;
          }
        }
        if (bi >= 0) for (let c = 0; c < 3; c++) O[(f * n + i) * 3 + c] = A[bi * 3 + c] * bw;
      }
    return O;
  };
  const blur = (A, w, idx) => {
    const O = new Float32Array(A.length);
    for (let f = f0; f <= f1; f++)
      for (let i = 0; i < n; i++) {
        const [k, N, at] = idx(f, i);
        for (let s = -w; s <= w; s++) {
          const j = at(clamp(k + s, 0, N - 1));
          for (let c = 0; c < 3; c++) O[(f * n + i) * 3 + c] += A[j * 3 + c] / (2 * w + 1);
        }
      }
    return O;
  };
  const L = (f, i) => [i, n, (j) => f * n + j],
    T = (f, i) => [f, F, (j) => j * n + i];
  let O = pass(D, along, L);
  O = pass(O, over, T);
  O = blur(O, Math.max(1, along >> 1), L);
  O = blur(O, Math.max(1, over >> 1), T);
  return O;
}
/*                                                                                     */
export function clearLine(ln, T) {
  const { n, F, track, on } = ln.sim;
  const safety = ln.name === 'safety-b',
    umbA = ln.name === 'umbilical-a';
  if ((!safety && !umbA) || !T?.key?.startsWith('take')) return track;
  if (!FIXTURES?.hold) return track;
  if (!HOLD) {
    const H = FIXTURES.hold,
      ax = norm(H.dir),
      g = plan().gripA;
    HOLD = { a: madd(g, ax, -0.12), b: madd(g, ax, H.len - 0.12) };
  }
  if (safety) return clearTether(ln);
  const field = (x, y, z) => holdField(x, y, z, 0.06);
  const out = Float32Array.from(track);
  const pinW = (i) => smooth(0, 5, i) * smooth(0, 3, n - 1 - i);
  for (let it = 0; it < 3; it++) {
    const D = new Float32Array(out.length);
    let any = false,
      f0 = F,
      f1 = 0;
    for (let f = 0; f < F; f++) {
      if (!on[f]) continue;
      for (let i = 0; i < n - 1; i++)
        for (let s = 0; s < 4; s++) {
          const o = (f * n + i) * 3,
            u = s / 4;
          const q = field(
            out[o] + (out[o + 3] - out[o]) * u,
            out[o + 1] + (out[o + 4] - out[o + 1]) * u,
            out[o + 2] + (out[o + 5] - out[o + 2]) * u,
          );
          if (q.need <= 1e-4) continue;
          any = true;
          f0 = Math.min(f0, f);
          f1 = f;
          for (const j of s ? [i, i + 1] : [i]) {
            const k = (f * n + j) * 3;
            if (q.need > Math.hypot(D[k], D[k + 1], D[k + 2]))
              for (let c = 0; c < 3; c++) D[k + c] = q.dir[c] * q.need * 1.15;
          }
        }
    }
    if (!any) break;
    const S = spread(D, n, F, 8, 14, Math.max(0, f0 - 22), Math.min(F - 1, f1 + 22));
    for (let f = 0; f < F; f++)
      for (let i = 0; i < n; i++) {
        const w = pinW(i),
          k = (f * n + i) * 3;
        for (let c = 0; c < 3; c++) out[k + c] += S[k + c] * w;
      }
  }
  return out;
}
/*                                                                                                             */
export function rawTake(T, o) {
  if (!T?.key?.startsWith('take') || !T.mod?.perform) return T;
  const energy = o.energy ?? 1;
  return {
    ...T,
    at: (t) =>
      t < 5
        ? perform('work', Math.max(0, t), { energy, raw: true })
        : perform('work2', Math.min(5, t - 5), { energy, raw: true }),
  };
}
