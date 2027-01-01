import { EXT, CORE_C, CORE_S } from './data.js';

const LAVA = 1,
  NEAR = 2,
  CONTACT = 4;

export const SETS = [0, LAVA | NEAR];

const flip = (src, name, on) => src.replace(`const ${name} = ${!on};`, `const ${name} = ${on};`);
export const canVary = (src) =>
  ['M_GROUND_ONLY', 'M_LAVA', 'M_PARALLAX', 'M_CONTACT', 'L_GROUND_ONLY', 'L_CONTACT'].every((n) =>
    src.includes(`const ${n} = `),
  );

export function variantSource(src, set) {
  src = flip(flip(src, 'M_GROUND_ONLY', true), 'L_GROUND_ONLY', true);
  if (!(set & LAVA)) src = flip(src, 'M_LAVA', false);
  if (!(set & NEAR)) src = flip(src, 'M_PARALLAX', false);
  if (!(set & CONTACT)) src = flip(flip(src, 'M_CONTACT', false), 'L_CONTACT', false);
  return src;
}

function lavaMin(W) {
  const N = 256,
    cell = EXT / N,
    g = new Float32Array(N * N).fill(1e9);
  const put = (A, n, cx, cz, size, stride, keep) => {
    const c = size / n;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = cx + (i + 0.5) * c - size / 2,
          z = cz + (j + 0.5) * c - size / 2;
        if (!keep(x, z)) continue;
        const v = A[j * stride * n * stride + i * stride];
        for (let b = Math.floor((z - c) / cell + N / 2); b <= Math.floor((z + c) / cell + N / 2); b++)
          for (let a = Math.floor((x - c) / cell + N / 2); a <= Math.floor((x + c) / cell + N / 2); a++)
            if (a >= 0 && b >= 0 && a < N && b < N && v < g[b * N + a]) g[b * N + a] = v;
      }
  };
  const inCore = (x, z, m) => Math.max(Math.abs(x - CORE_C[0]), Math.abs(z - CORE_C[1])) < CORE_S * 0.49 + m;
  put(W.core.layers.lavaDist, 1024, CORE_C[0], CORE_C[1], CORE_S, 1, (x, z) => inCore(x, z, 8));
  put(W.layers.lavaDist, 512, 0, 0, EXT, 2, (x, z) => !inCore(x, z, -40));
  return (x0, z0, x1, z1) => {
    let m = 1e9;
    for (let b = Math.max(0, Math.floor(z0 / cell + N / 2)); b <= Math.min(N - 1, Math.floor(z1 / cell + N / 2)); b++)
      for (let a = Math.max(0, Math.floor(x0 / cell + N / 2)); a <= Math.min(N - 1, Math.floor(x1 / cell + N / 2)); a++)
        m = Math.min(m, g[b * N + a]);
    return m;
  };
}

function heightRange(W) {
  const N = 256,
    n = W.n,
    cell = EXT / N,
    lo = new Float32Array(N * N).fill(1e9),
    hi = new Float32Array(N * N).fill(-1e9);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const h = W.h[j * n + i],
        c = Math.floor((j * N) / n) * N + Math.floor((i * N) / n);
      if (h < lo[c]) lo[c] = h;
      if (h > hi[c]) hi[c] = h;
    }
  const at = (x) => Math.min(N - 1, Math.max(0, Math.floor(x / cell + N / 2)));
  return (x0, z0, x1, z1, o) => {
    if (Math.max(-x0, -z0, x1, z1) > EXT / 2) {
      o.lo = -1500;
      o.hi = 4500;
      return;
    }
    let a0 = 1e9,
      a1 = -1e9;
    for (let b = at(z0 - cell); b <= at(z1 + cell); b++)
      for (let a = at(x0 - cell); a <= at(x1 + cell); a++) {
        const c = b * N + a;
        if (lo[c] < a0) a0 = lo[c];
        if (hi[c] > a1) a1 = hi[c];
      }
    o.lo = a0 - 20;
    o.hi = a1 + 20;
  };
}

export function makeClassifier(W, reach, contactAreas) {
  const lmin = lavaMin(W),
    range = heightRange(W),
    memo = new Map(),
    table = new Int8Array(8).fill(-1);
  for (let m = 0; m < 8; m++) table[m] = SETS.findIndex((s) => (s & m) === m);
  const hits = (A, x0, z0, x1, z1) =>
    A && x1 > A.c[0] - A.size / 2 && x0 < A.c[0] + A.size / 2 && z1 > A.c[1] - A.size / 2 && z0 < A.c[1] + A.size / 2;
  let ex = 0,
    ey = 0,
    ez = 0,
    px = 0;
  const info = (x, z, s, mg) => {
    const key = ((Math.log2(s) + 4) * 65536 + Math.floor(x / s) + 32768) * 65536 + Math.floor(z / s) + 32768;
    let o = memo.get(key);
    if (o) return o;
    const x0 = x - mg,
      z0 = z - mg,
      x1 = x + s + mg,
      z1 = z + s + mg;
    let f = 0;
    if (contactAreas.some((A) => hits(A, x0, z0, x1, z1))) f |= CONTACT;
    o = { f, lo: 0, hi: 0, lava: !reach.lava || hits(reach.lava, x0, z0, x1, z1) ? lmin(x0, z0, x1, z1) : 1e9 };
    range(x0, z0, x1, z1, o);
    if (memo.size > 40000) memo.clear();
    memo.set(key, o);
    return o;
  };
  return {
    begin(eye, pixel) {
      [ex, ey, ez] = eye;
      px = pixel;
    },
    need(x, z, s, mg) {
      const o = info(x, z, s, mg);
      const dx = Math.max(x - ex, ex - x - s, 0),
        dz = Math.max(z - ez, ez - z - s, 0),
        dy = Math.max(o.lo - ey, ey - o.hi, 0);
      let f = o.f;
      if (Math.hypot(dx, dy, dz) * px < reach.parallax * 1.02) f |= NEAR;
      if (o.lava < 1e8) {
        const far = Math.hypot(
          Math.max(Math.abs(x - ex), Math.abs(x + s - ex)),
          Math.max(Math.abs(o.lo - ey), Math.abs(o.hi - ey)),
          Math.max(Math.abs(z - ez), Math.abs(z + s - ez)),
        );
        if (o.lava < Math.max(4 + far * px * 1.05, reach.lavaReach) + 1) f |= LAVA;
      }
      return f;
    },
    pick: (f) => table[f],
  };
}
