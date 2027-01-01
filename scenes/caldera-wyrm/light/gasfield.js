import { rng } from '../engine/math.js';

const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const VENTS = [
  [200, -330, 1.0, 0.4],
  [250, -250, 0.8, 0.4],
  [270, -150, 0.9, 0.5],
  [280, -60, 0.7, 0.6],
  [150, -420, 0.8, 0.2],
  [330, -300, 0.7, 0.2],
  [300, -200, 0.6, 0.3],
];

export function solveGas(W, film, G) {
  const { size, c, wind, y0, H } = G,
    n = 160,
    nz = 48,
    cell = size / n,
    cz = H / nz,
    R = rng(G.seed ?? 977);
  const h = new Float32Array(n * n);
  const X = (i) => c[0] + ((i + 0.5) / n - 0.5) * size,
    Z = (j) => c[1] + ((j + 0.5) / n - 0.5) * size;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = W.height(X(i), Z(j));
  const gi = (x) => ((x - c[0]) / size + 0.5) * n - 0.5,
    gj = (z) => ((z - c[1]) / size + 0.5) * n - 0.5;
  const src = (G.extra || VENTS).map(([x, z, s, heat = 0.3]) => ({ x: W.vent[0] + x, z: W.vent[2] + z, s, heat }));
  const flows = [W.flow || [], ...(W.flowBranches || [])];
  for (const fl of flows)
    for (let i = 0; i < fl.length; i += 4) {
      const p = fl[i],
        dv = Math.hypot(p[0] - W.vent[0], p[2] - W.vent[2]);
      if (dv < (G.skip ?? 230) || R() > (G.rate ?? 0.3)) continue;
      const o = (p[3] || 20) * (0.6 + 0.6 * R());
      src.push({ x: p[0] + wind[0] * o, z: p[2] + wind[1] * o, s: (0.35 + 0.6 * R()) * (G.flowK ?? 1), heat: 1 });
    }
  for (const f of W.fumaroles || [])
    if (f.position && f.strength > 0.3 && f.position[1] < W.pond[1] + 60)
      src.push({ x: f.position[0], z: f.position[2], s: f.strength * 1.2, heat: 0.2 });
  let A = new Float32Array(n * n),
    D = new Float32Array(n * n),
    T = new Float32Array(n * n);
  for (const s of src) {
    const fi = gi(s.x),
      fj = gj(s.z);
    for (let j = Math.floor(fj) - 2; j <= fj + 2; j++)
      for (let i = Math.floor(fi) - 2; i <= fi + 2; i++) {
        if (i < 1 || j < 1 || i >= n - 1 || j >= n - 1) continue;
        const w = s.s * Math.exp(-((i - fi) ** 2 + (j - fj) ** 2) / 1.5),
          q = j * n + i;
        A[q] += w;
        T[q] += w * s.heat;
      }
  }
  const bil = (F, x, y) => {
    const i = cl(Math.floor(x), 0, n - 2),
      j = cl(Math.floor(y), 0, n - 2),
      u = cl(x - i),
      v = cl(y - j),
      q = j * n + i;
    return (F[q] * (1 - u) + F[q + 1] * u) * (1 - v) + (F[q + n] * (1 - u) + F[q + n + 1] * u) * v;
  };
  const order = Array.from({ length: n * n }, (_, q) => q).sort(
    (a, b) => (a % n) * wind[0] + ((a / n) | 0) * wind[1] - ((b % n) * wind[0] + ((b / n) | 0) * wind[1]),
  );
  const keep = Math.exp(-cell / (G.len ?? 520)),
    spread = G.spread ?? 0.16,
    px = -wind[1],
    pz = wind[0];
  const E0 = A.slice(),
    T0 = T.slice();
  A.fill(0);
  T.fill(0);
  for (const q of order) {
    const i = q % n,
      j = (q / n) | 0;
    if (i < 2 || j < 2 || i >= n - 2 || j >= n - 2) continue;
    const gx = (h[q + 2] - h[q - 2]) / (4 * cell),
      gz = (h[q + 2 * n] - h[q - 2 * n]) / (4 * cell);
    let u = wind[0],
      v = wind[1];
    const up = u * gx + v * gz;
    if (up > 0) {
      const k = cl(up * 1.5, 0, 0.6) / (Math.hypot(gx, gz) || 1);
      u -= gx * k;
      v -= gz * k;
      const l = Math.hypot(u, v);
      u /= l;
      v /= l;
    }
    let a = 0,
      d = 0,
      t = 0;
    for (const [o, w] of [
      [-1.5, spread],
      [0, 1 - 2 * spread],
      [1.5, spread],
    ]) {
      const x = i - u * 1.6 + px * o,
        y = j - v * 1.6 + pz * o;
      a += w * bil(A, x, y);
      d += w * bil(D, x, y);
      t += w * bil(T, x, y);
    }
    A[q] = a * keep + E0[q];
    D[q] = (d + a * cell * 1.6) * keep;
    T[q] = t * keep * Math.exp(-cell / 250) + T0[q];
  }
  let S = h.slice();
  for (let it = 0; it < 6; it++) {
    const N2 = S.slice();
    for (let j = 1; j < n - 1; j++)
      for (let i = 1; i < n - 1; i++) {
        const q = j * n + i;
        N2[q] = (S[q] * 2 + S[q - 1] + S[q + 1] + S[q - n] + S[q + n]) / 6;
      }
    S = N2;
  }
  const cams = G._cams || [];
  if (!G._cams) {
    const take = (t) => {
      const cm = film.camera(t),
        p = film.path(t).center || film.path(t).position;
      cams.push([cm.position, p]);
    };
    if (film?.camera && film.shots?.length > 1)
      for (const sh of film.shots.slice(1)) {
        const len = sh.end - sh.start - 0.1,
          m = Math.max(1, Math.ceil(len));
        for (let i = 0; i <= m; i++) take(sh.start + 0.05 + (len * i) / m);
      }
    else if (film?.camera) for (let t = 4.2; t < 30; t += 1) take(t);
  }
  const out = new Uint8Array(n * n * nz * 4),
    thick = G.thick ?? 70,
    gain = G.gain ?? 3;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const q = j * n + i;
      if (A[q] < 0.01) continue;
      const x = X(i),
        z = Z(j),
        dist = D[q] / A[q],
        heat = T[q] / A[q];
      let amt = cl(1 - Math.exp(-A[q] * gain));
      const e = Math.max(Math.abs(i / n - 0.5), Math.abs(j / n - 0.5)) * 2;
      amt *= 1 - ss(0.8, 0.97, e);
      let near = 1e9,
        vent = 1;
      for (const [a, b] of cams) {
        near = Math.min(near, Math.hypot(x - a[0], z - a[2]), Math.hypot(x - b[0], z - b[2]));
        const dx = W.vent[0] - a[0],
          dz = W.vent[2] - a[2],
          L = Math.hypot(dx, dz),
          t = ((x - a[0]) * dx + (z - a[2]) * dz) / L;
        if (t > 0 && t < L + 60)
          vent = Math.min(vent, ss(30 + 0.08 * t, 90 + 0.2 * t, Math.abs((x - a[0]) * dz - (z - a[2]) * dx) / L));
      }
      amt *= ss(G.clear0 ?? 120, G.clear1 ?? 320, near) * (0.25 + 0.75 * vent);
      if (amt < 0.02) continue;
      const rise = thick * (0.25 + 0.75 * Math.pow(Math.min(dist / 400, 1.5), 2 / 3)) * (0.45 + 0.55 * amt);
      const base = Math.min(S[q], h[q] + 10),
        ceil = W.pond[1] + (G.ceil ?? 62) + 22 * ss(0, 600, dist);
      let top = base + rise;
      if (top > ceil) top = ceil + (top - ceil) * 0.25;
      const band = G.band ?? 45;
      amt *= 1 - ss(ceil - 25, ceil, h[q]);
      for (let k = 0; k < nz; k++) {
        const y = y0 + (k + 0.5) * cz;
        const w = cl(0.5 + ((top - y) / band) * 0.5 - (1 - amt) * 0.55) * (1 - ss(0.85, 0.98, k / nz));
        if (w <= 0 || y < h[q] - 30) continue;
        const o = (k * n * n + q) * 4;
        if (w > 0.04) {
          lo[0] = Math.min(lo[0], x);
          hi[0] = Math.max(hi[0], x);
          lo[1] = Math.min(lo[1], y);
          hi[1] = Math.max(hi[1], y);
          lo[2] = Math.min(lo[2], z);
          hi[2] = Math.max(hi[2], z);
        }
        out[o] = w * 255;
        out[o + 1] = cl(dist / 900) * 255;
        out[o + 2] = cl(heat) * 255;
      }
    }
  const m = [cell * 1.5, cz * 1.5, cell * 1.5];
  if (lo[0] > hi[0]) {
    lo.fill(0);
    hi.fill(1);
  }
  return { data: out, n, nz, src, min: lo.map((v, i) => v - m[i]), max: hi.map((v, i) => v + m[i]) };
}
