import { rng, norm, clamp } from '../../engine/math.js';
import { makeNoise } from '../../engine/noise.js';

export const VARIANTS = 8,
  NVOL = 32;

function ico(level) {
  const g = (1 + Math.sqrt(5)) / 2;
  const V = [
    [-1, g, 0],
    [1, g, 0],
    [-1, -g, 0],
    [1, -g, 0],
    [0, -1, g],
    [0, 1, g],
    [0, -1, -g],
    [0, 1, -g],
    [g, 0, -1],
    [g, 0, 1],
    [-g, 0, -1],
    [-g, 0, 1],
  ].map(norm);
  let F = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  for (let l = 0; l < level; l++) {
    const mid = new Map(),
      nf = [];
    const m = (a, b) => {
      const k = a < b ? a * 4096 + b : b * 4096 + a;
      if (!mid.has(k)) {
        mid.set(k, V.length);
        V.push(norm(V[a].map((c, i) => c + V[b][i])));
      }
      return mid.get(k);
    };
    for (const [a, b, c] of F) {
      const ab = m(a, b),
        bc = m(b, c),
        ca = m(c, a);
      nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    F = nf;
  }
  return { V, F };
}

export function buildShapes(seed, specs) {
  const R = rng(seed),
    N = makeNoise(seed + 3),
    dir = () => norm([R.gauss(), R.gauss(), R.gauss()]);
  const NOD = 6,
    shapes = [];
  for (let k = 0; k < 16; k++) {
    const L = [];
    for (let i = 0; i < NOD; i++) {
      if (k < 8) {
        const d = dir(),
          a = i * 2.4 + R();
        const o = i === 0 ? 0 : R.range(0.45, 0.72);
        const dd = k % 2 ? norm([Math.cos(a), d[1] * 0.6, Math.sin(a)]) : d;
        L.push({
          c: dd.map((x) => x * o),
          r: i === 0 ? 0.68 : R.range(0.32, 0.52),
          s: [R.range(0.8, 1.2), R.range(0.75, 1), R.range(0.8, 1.1)],
          o: R() * 40,
        });
      } else {
        const a = i * 2.4 + R() * 1.5,
          o = i === 0 ? 0.1 : R.range(0.5, 1.25);
        L.push({
          c: [Math.cos(a) * o * 1.15 + 0.2 * (o > 0.5), -0.15 * o, Math.sin(a) * o * 0.8],
          r: i === 0 ? 0.66 : 0.55 - 0.25 * o + R.range(-0.05, 0.12),
          s: [R.range(1.0, 1.4), R.range(0.7, 0.95), R.range(0.8, 1.05)],
          o: R() * 40,
        });
      }
    }
    shapes.push(L);
  }
  return specs.map((level) => {
    const { V, F } = ico(level),
      per = V.length,
      nv = per * NOD,
      data = new Float32Array(16 * nv * 8);
    shapes.forEach((L, k) =>
      L.forEach((l, i) =>
        V.forEach((v, j) => {
          const rr =
            l.r *
            (1 +
              0.3 * N.simplex3(v[0] * 1.1 + l.o, v[1] * 1.1, v[2] * 1.1) +
              0.12 * N.simplex3(v[0] * 2.6 + l.o, v[1] * 2.6, v[2] * 2.6));
          const p = [0, 1, 2].map((e) => l.c[e] + v[e] * rr * l.s[e]);
          const rad = norm(p),
            ln = norm([0, 1, 2].map((e) => v[e] / l.s[e]));
          const mixk = k < 8 ? 0.6 : 0.5;
          const n = norm([0, 1, 2].map((e) => ln[e] * (1 - mixk) + rad[e] * mixk + (k >= 8 && e === 1 ? 0.2 : 0)));
          let occ = 0;
          for (const o of L)
            if (o !== l)
              occ = Math.max(occ, clamp(1.5 - Math.hypot(p[0] - o.c[0], p[1] - o.c[1], p[2] - o.c[2]) / o.r, 0, 1));
          data.set([...p, 1 - 0.6 * occ, ...n, 0], (k * nv + i * per + j) * 8);
        }),
      ),
    );
    const idx = [];
    for (let i = 0; i < NOD; i++) for (const f of F) for (const q of f) idx.push(q + i * per);
    return { data, nv, idx: Uint32Array.from(idx), vcount: shapes.length * nv };
  });
}

export function buildVolume(seed) {
  const n = NVOL,
    R = rng(seed),
    h = new Float32Array(n * n * n),
    w = new Float32Array(n * n * n);
  const cells = (per, out, amp) => {
    const pts = Float32Array.from({ length: per * per * per * 3 }, () => R());
    for (let z = 0, i = 0; z < n; z++)
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++, i++) {
          const fx = (x / n) * per,
            fy = (y / n) * per,
            fz = (z / n) * per,
            ix = Math.floor(fx),
            iy = Math.floor(fy),
            iz = Math.floor(fz);
          let d = 9;
          for (let c = -1; c <= 1; c++)
            for (let b = -1; b <= 1; b++)
              for (let a = -1; a <= 1; a++) {
                const q = ((((iz + c + per) % per) * per + ((iy + b + per) % per)) * per + ((ix + a + per) % per)) * 3;
                const dx = ix + a + pts[q] - fx,
                  dy = iy + b + pts[q + 1] - fy,
                  dz = iz + c + pts[q + 2] - fz;
                d = Math.min(d, dx * dx + dy * dy + dz * dz);
              }
          out[i] += amp * Math.max(0, 1 - Math.sqrt(d));
        }
  };
  cells(5, h, 0.65);
  cells(9, h, 0.35);
  const val = (per, amp) => {
    const g = Float32Array.from({ length: per * per * per }, () => R()),
      G = (x, y, z) => g[((z % per) * per + (y % per)) * per + (x % per)];
    for (let z = 0, i = 0; z < n; z++)
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++, i++) {
          const fx = (x / n) * per,
            fy = (y / n) * per,
            fz = (z / n) * per,
            a = Math.floor(fx),
            b = Math.floor(fy),
            c = Math.floor(fz);
          let u = fx - a,
            v = fy - b,
            s = fz - c;
          u = u * u * (3 - 2 * u);
          v = v * v * (3 - 2 * v);
          s = s * s * (3 - 2 * s);
          const l = (p, q, t) => p + (q - p) * t,
            sl = (k) => l(l(G(a, b, k), G(a + 1, b, k), u), l(G(a, b + 1, k), G(a + 1, b + 1, k), u), v);
          w[i] += amp * l(sl(c), sl(c + 1), s);
        }
  };
  val(4, 0.5);
  val(8, 0.32);
  val(16, 0.18);
  const out = new Uint8Array(n * n * n * 4),
    at = (x, y, z) => h[(((z + n) % n) * n + ((y + n) % n)) * n + ((x + n) % n)];
  const q = (v) => clamp(Math.round(v * 255), 0, 255);
  for (let z = 0, i = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++, i++) {
        const k = 3.5;
        out[i * 4] = q(0.5 + (at(x + 1, y, z) - at(x - 1, y, z)) * k);
        out[i * 4 + 1] = q(0.5 + (at(x, y + 1, z) - at(x, y - 1, z)) * k);
        out[i * 4 + 2] = q(0.5 + (at(x, y, z + 1) - at(x, y, z - 1)) * k);
        out[i * 4 + 3] = q((w[i] - 0.5) * 2.2 + 0.5 + (h[i] - 0.5) * 0.4);
      }
  return out;
}
