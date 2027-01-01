export const SKIN = [
  { name: 'rows', tile: 0.3, depth: 0.08, like: 5, cal: [0.5, 0.2, 0.3] },
  { name: 'hillock', tile: 1.1, depth: 0.05, like: 0, cal: [0.5, 0.17, 0.4] },
  { name: 'spurs', tile: 0.32, depth: 0.08, like: 6, cal: [0.5, 0.2, 0.25] },
  { name: 'clumps', tile: 0.6, depth: 0.08, like: 7, cal: [0.6, 0.22, 0.45] },
];

const N = 256,
  M = N - 1;
function rng(s) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function vnoise(r, cx, cy = cx) {
  const g = Float32Array.from({ length: cx * cy }, r),
    o = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    const fy = (y / N) * cy,
      j = fy | 0,
      ty = fy - j,
      sy = ty * ty * (3 - 2 * ty),
      j1 = (j + 1) % cy;
    for (let x = 0; x < N; x++) {
      const fx = (x / N) * cx,
        i = fx | 0,
        tx = fx - i,
        sx = tx * tx * (3 - 2 * tx),
        i1 = (i + 1) % cx;
      const a = g[j * cx + i],
        b = g[j * cx + i1],
        c = g[j1 * cx + i],
        d = g[j1 * cx + i1];
      o[y * N + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    }
  }
  return o;
}
const fbm = (r, c, n = 3, cy = c) => {
  const o = new Float32Array(N * N);
  let a = 0.5,
    t = 0;
  for (let k = 0; k < n; k++) {
    const v = vnoise(r, c << k, cy << k);
    for (let i = 0; i < o.length; i++) o[i] += v[i] * a;
    t += a;
    a *= 0.5;
  }
  for (let i = 0; i < o.length; i++) o[i] /= t;
  return o;
};

function stamp(H, K, cx, cy, rx, ry, hgt, prof, mask = 1) {
  const R = Math.ceil(Math.max(rx, ry));
  for (let y = -R; y <= R; y++)
    for (let x = -R; x <= R; x++) {
      const u = x / rx,
        v = y / ry,
        d = u * u + v * v;
      if (d >= 1) continue;
      const i = (((cy + y) | 0) & M) * N + (((cx + x) | 0) & M),
        h = prof(d, u, v) * hgt,
        e = Math.max(0.08 - Math.abs(H[i] - h), 0);
      H[i] = Math.max(H[i], h) + e * e * 3;
      if (K) K[i] = Math.max(K[i], mask * (1 - d));
    }
}
const dome = (d) => Math.sqrt(1 - d),
  cone = (d) => (1 - d) * (1 - d) * 0.4 + (1 - Math.sqrt(d)) * 0.6;

export function growSkin() {
  const out = new Uint8Array(SKIN.length * N * N * 2);
  SKIN.forEach((L, l) => {
    const r = rng(977 + l * 31),
      H = new Float32Array(N * N),
      K = new Float32Array(N * N);
    const lo = fbm(r, 4, 3),
      hi = fbm(r, 32, 2);
    if (L.name === 'rows') {
      const st = vnoise(r, 16, 4);
      for (let i = 0; i < H.length; i++) H[i] = 0.25 * st[i] + 0.2 * lo[i];
      const nx = 9,
        ny = 9;
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const x = ((i + 0.5 * (j & 1) + 0.35 * r()) / nx) * N,
            y = ((j + 0.35 * r()) / ny) * N,
            s = 0.75 + 0.5 * r();
          stamp(H, K, x, y, 12 * s, 15 * s, 0.7 + 0.4 * r(), (d, u, v) => Math.sqrt(1 - d) * (0.75 + 0.25 * v));
        }
      for (let i = 0; i < H.length; i++) H[i] += 0.12 * hi[i];
    } else if (L.name === 'hillock') {
      for (let i = 0; i < H.length; i++) H[i] = 0.3 * lo[i];
      const md = fbm(r, 8, 4);
      for (let i = 0; i < H.length; i++) H[i] += 0.5 * md[i];
      for (let k = 0; k < 220; k++) {
        const s = 4 + 16 * r() ** 2.5;
        stamp(
          H,
          null,
          r() * N,
          r() * N,
          s,
          s * (0.7 + 0.6 * r()),
          0.55 + 0.6 * r() * (0.4 + s / 20),
          (d) => (1 - d) ** 0.8,
        );
      }
      const P = new Float32Array(N * N);
      for (let k = 0; k < 90; k++) {
        const s = 1.5 + 2.5 * r();
        stamp(P, null, r() * N, r() * N, s, s, 1, dome);
      }
      for (let i = 0; i < H.length; i++) {
        H[i] += 0.1 * hi[i] - 0.25 * P[i];
        K[i] = Math.min(1, Math.max(0, 0.9 - H[i] + (lo[i] - 0.5)));
      }
    } else if (L.name === 'spurs') {
      for (let i = 0; i < H.length; i++) H[i] = 0.3 * lo[i];
      for (let k = 0; k < 110; k++) {
        const s = 9 + 10 * r();
        stamp(H, K, r() * N, r() * N, s, s * 1.3, 0.6 + 0.5 * r(), cone);
      }
      for (let i = 0; i < H.length; i++) H[i] += 0.1 * hi[i];
    } else {
      for (let i = 0; i < H.length; i++) H[i] = 0.5 * lo[i];
      for (let k = 0; k < 700; k++) {
        const x = r() * N,
          y = r() * N,
          s = 3 + 4 * r(),
          w = lo[(y | 0) * N + (x | 0)];
        stamp(H, K, x, y, s, s, 0.4 + 1.2 * w * (0.6 + 0.6 * r()), cone);
      }
    }
    let a = 1e9,
      b = -1e9;
    for (const v of H) {
      if (v < a) a = v;
      if (v > b) b = v;
    }
    const o = l * N * N * 2;
    for (let i = 0; i < H.length; i++) {
      out[o + i] = Math.round(((H[i] - a) / (b - a)) * 255);
      out[o + N * N + i] = Math.round(Math.min(1, K[i]) * 255);
    }
  });
  return out;
}
