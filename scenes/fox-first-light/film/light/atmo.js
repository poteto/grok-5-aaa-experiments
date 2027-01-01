import { vnoise, fbm } from './bake.js';
import { toHalf, lum, hue, mix3, mul3, ss, clamp } from './gpu.js';

export const AT_KNOBS = {
  rlOne: 1,
  rlMist: 1,
  rlMistH: 1,
  rlMistGlow: 1,
  rlMistWarm: 1,
  rlHaze: 1,
  rlField: 1,
  rlFieldSnow: 1,
  rlBark: 1,
  rlShaft: 1,
  rlMistSun: 1,
  rlShaftCap: 1,
  rlVale: 1,
  rlValeH: 1,
  rlValeStep: 1,
  rlValeGlow: 1,
  rlValePale: 0.8,
  rlShotEv: 1,
  rlBlur: 1,
};

export const LOOKS = {
  establish: { ev: -0.08 },
  stalk: { ev: 0.0, wood: 1, blur: [13, 50, 0.85] },
  listen: { ev: -0.1, wood: 1, blur: [16, 42, 0.85] },
  hunt: { ev: 0.12 },
  catch: { ev: 0.06, wood: 1, blur: [18, 36, 0.85] },
  exit: { ev: -0.05 },
};
export function shotKind(id, leap, est) {
  id = String(id || '');
  if (leap) return 'hunt';
  for (const k of Object.keys(LOOKS)) if (id.toLowerCase().includes(k)) return k;
  if (/pounce|leap/i.test(id)) return 'hunt';
  if (/walk|approach/i.test(id)) return 'stalk';
  if (/leave|depart/i.test(id)) return 'exit';
  return est || /establ|wide|vista|open/i.test(id) ? 'establish' : 'stalk';
}

export const ONE_MIX = 0;
export const oneHaze = (i, k) => k * [0.004, 0.009, 0.018, 0.03, 0.04, 0.04, 0.03, 0.01, 0, 0, 0, 0][i];

export const MIST = { E: 448, sigma: 0.0062, H: 5, cap: 0.6 };

function box(A, n, r) {
  const B = new Float32Array(A.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < n; j++) {
      let a = 0;
      const at = (i) => A[j * n + clamp(i, 0, n - 1)];
      for (let i = -r; i <= r; i++) a += at(i);
      for (let i = 0; i < n; i++) {
        B[j * n + i] = a / (2 * r + 1);
        a += at(i + r + 1) - at(i - r);
      }
    }
    for (let i = 0; i < n; i++) {
      let a = 0;
      const at = (j) => B[clamp(j, 0, n - 1) * n + i];
      for (let j = -r; j <= r; j++) a += at(j);
      for (let j = 0; j < n; j++) {
        A[j * n + i] = a / (2 * r + 1);
        a += at(j + r + 1) - at(j - r);
      }
    }
  }
  return A;
}

export function bakeMist({ O, land, trees, path, sunAt, wood: W }) {
  const n = 128,
    E = MIST.E,
    c = E / n,
    cx = O[0],
    cz = O[2];
  const X = (i) => cx + ((i + 0.5) / n - 0.5) * E,
    Z = (j) => cz + ((j + 0.5) / n - 0.5) * E;
  const H = new Float32Array(n * n),
    C = new Float32Array(n * n),
    S = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = land.at(X(i), Z(j));
      H[j * n + i] = a.h;
      C[j * n + i] = clamp(a.canopy, 0, 1) * 0.6;
    }
  for (const t of trees) {
    if ((t.h || 12) < 5) continue;
    const i = Math.floor((t.x - cx) / c + n / 2),
      j = Math.floor((t.z - cz) / c + n / 2);
    if (i >= 0 && j >= 0 && i < n && j < n) C[j * n + i] += 1.6;
  }
  const cover = box(C, n, 3),
    floor = box(Float32Array.from(H), n, 3),
    broad = box(Float32Array.from(H), n, 10);
  const pts = (path || []).filter((_, i) => i % 5 === 0);
  const D = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const q = j * n + i,
        x = X(i),
        z = Z(j);
      const wood = ss(0.03, 0.2, cover[q]);
      const hollow = clamp(1 + (broad[q] - floor[q]) * 0.25, 0.7, 1.4);
      const bank = 0.7 + 0.6 * ss(0.35, 0.65, fbm(x / 45 + 7.1, z / 45 + 2.3, 3));
      let dp = 1e9;
      for (const p of pts) dp = Math.min(dp, Math.hypot(p[0] - x, p[2] - z));
      const clear = 0.35 + 0.65 * ss(4, 22, dp);
      const edge = 1 - ss(E * 0.34, E * 0.46, Math.hypot(x - cx, z - cz));
      let gather = 1;
      if (W) {
        const dd = (x - W[0]) * W[2] + (z - W[1]) * W[3];
        gather = 0.6 + 2.6 * Math.exp(-(((dd - 32) / 7) ** 2));
      }
      D[q] = (0.1 + 0.9 * wood) * hollow * bank * clear * edge * gather;
      S[q] = sunAt ? sunAt(x, floor[q], z) : 0.3;
    }
  box(D, n, 1);
  box(S, n, 2);
  let top = -1e9;
  for (let q = 0; q < n * n; q++) if (D[q] > 0.05) top = Math.max(top, floor[q]);
  if (top < -1e8) top = O[1];
  const at = (A, x, z) => {
    const fx = clamp((x - cx) / c + n / 2 - 0.5, 0, n - 1.001),
      fz = clamp((z - cz) / c + n / 2 - 0.5, 0, n - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      q = j * n + i;
    return (A[q] * (1 - u) + A[q + 1] * u) * (1 - v) + (A[q + n] * (1 - u) + A[q + n + 1] * u) * v;
  };
  return { cx, cz, E, top, wood: W, at: (x, z) => [at(D, x, z), at(floor, x, z), at(S, x, z)] };
}

export function putMist(r, M, WD, N) {
  const W2 = N * 2,
    data = WD?.data || new Float32Array(W2 * N * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const o = (j * W2 + N + i) * 4,
        m = M.at(M.cx + ((i + 0.5) / N - 0.5) * M.E, M.cz + ((j + 0.5) / N - 0.5) * M.E);
      data[o + 1] = m[0];
      data[o + 2] = m[1];
      data[o + 3] = m[2];
    }
  r.device.queue.writeTexture({ texture: r.keyMap, origin: [0, N * 4, 0] }, toHalf(data), { bytesPerRow: W2 * 8 }, [
    W2,
    N,
  ]);
}

export const atOn = (st, P) => (st.rl?.ok && st.at ? clamp(P.remaster || 0, 0, 1) * clamp(P.rlOne ?? 1, 0, 1) : 0);

export function atRows(D, st, P, E, { t, own }) {
  const k = clamp(P.remaster || 0, 0, 1.5),
    on = atOn(st, P),
    M = st.at;
  const s = own ? st.rl.shots.find((q) => t >= q.t0 && t < q.t1) : null,
    look = s ? LOOKS[s.kind] || {} : {};
  const ev = (look.ev || 0) * P.rlShotEv * on;
  st.atEv = on > 0 ? ev + P.rlEv : 0;
  st.atBlur =
    on > 0 && look.blur && P.rlLens > 0
      ? [look.blur[0] * P.rlBlur, look.blur[1], look.blur[2], on * clamp(P.rlLens, 0, 1)]
      : null;
  if (on <= 0) {
    for (let i = 111; i < 120; i++) D(i, 0, 0, 0, 0);
    return;
  }
  const L0 = (0.3 / st.exposure) * E.airLight * E.airGain;
  const H = MIST.H * Math.max(P.rlMistH, 0.1);
  D(111, M.cx, M.cz, 1 / M.E, MIST.sigma * P.rlMist * k * E.air);
  D(112, 1 / H, MIST.cap, M.top + H * 4, on);
  const shade = hue(mix3([1, 1, 1], hue([0.86, 1.0, 1.3]), 0.8));
  const lit = hue(
    mix3([1, 1, 1], hue(mix3(hue(st.sunE), hue([1.4, 0.95, 0.55]), 0.5)), clamp(0.9 * P.rlMistWarm, 0, 1.2)).map((v) =>
      Math.max(v, 0.1),
    ),
  );
  D(113, ...mul3(shade, L0 * 0.7 * P.rlMistGlow), 0);
  D(114, ...mul3(lit, L0 * 5.2 * P.rlMistGlow * P.rlMistSun), P.rlShaft * k);
  D(115, clamp(P.rlField * k, 0, 1), clamp(P.rlFieldSnow, 0, 1), clamp(P.rlShaftCap, 0, 2), 0);
  const b = P.rlBark * k;
  D(
    116,
    ...mul3(
      hue(mix3([1, 1, 1], hue([1.25, 0.97, 0.62]), clamp(b, 0, 1.5)).map((v) => Math.max(v, 0.1))),
      2 ** (0.6 * b),
    ),
    b,
  );
  D(117, ...(M.wood || [0, 0, 0, 0]));
  D(118, P.rlVale * k * E.air, Math.max(P.rlValeH, 0.2), P.rlValeStep * k * E.air, 0);
  D(119, ...mul3(hue([0.84, 1.0, 1.4]), L0 * 1.25 * P.rlValeGlow), clamp(P.rlValePale, 0, 1));
}
