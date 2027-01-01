export const NOISE_N = 96;

function lattice(P, seed) {
  let s = seed >>> 0;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const g = new Float32Array(P * P * P * 3);
  for (let i = 0; i < P * P * P; i++) {
    const z = r() * 2 - 1,
      a = r() * 6.2832,
      q = Math.sqrt(1 - z * z);
    g[i * 3] = q * Math.cos(a);
    g[i * 3 + 1] = q * Math.sin(a);
    g[i * 3 + 2] = z;
  }
  return g;
}
function octave(out, N, P, amp, seed, mode = 0) {
  const g = lattice(P, seed),
    M = P - 1;
  const I0 = new Int32Array(N),
    I1 = new Int32Array(N),
    F = new Float32Array(N),
    U = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = ((i + 0.5) / N) * P,
      k = Math.floor(x),
      f = x - k;
    I0[i] = k & M;
    I1[i] = (k + 1) & M;
    F[i] = f;
    U[i] = f * f * (3 - 2 * f);
  }
  let o = 0;
  for (let z = 0; z < N; z++)
    for (let y = 0; y < N; y++) {
      const a = (I0[z] * P + I0[y]) * P,
        b = (I0[z] * P + I1[y]) * P,
        c = (I1[z] * P + I0[y]) * P,
        d = (I1[z] * P + I1[y]) * P;
      const fy = F[y],
        fz = F[z],
        uy = U[y],
        uz = U[z];
      for (let x = 0; x < N; x++, o++) {
        const fx = F[x],
          u = U[x],
          i0 = I0[x],
          i1 = I1[x];
        let k = (a + i0) * 3,
          n0 = g[k] * fx + g[k + 1] * fy + g[k + 2] * fz;
        k = (a + i1) * 3;
        const n1 = n0 + (g[k] * (fx - 1) + g[k + 1] * fy + g[k + 2] * fz - n0) * u;
        k = (b + i0) * 3;
        n0 = g[k] * fx + g[k + 1] * (fy - 1) + g[k + 2] * fz;
        k = (b + i1) * 3;
        const n2 = n0 + (g[k] * (fx - 1) + g[k + 1] * (fy - 1) + g[k + 2] * fz - n0) * u;
        k = (c + i0) * 3;
        n0 = g[k] * fx + g[k + 1] * fy + g[k + 2] * (fz - 1);
        k = (c + i1) * 3;
        const n3 = n0 + (g[k] * (fx - 1) + g[k + 1] * fy + g[k + 2] * (fz - 1) - n0) * u;
        k = (d + i0) * 3;
        n0 = g[k] * fx + g[k + 1] * (fy - 1) + g[k + 2] * (fz - 1);
        k = (d + i1) * 3;
        const n4 = n0 + (g[k] * (fx - 1) + g[k + 1] * (fy - 1) + g[k + 2] * (fz - 1) - n0) * u;
        const m0 = n1 + (n2 - n1) * uy,
          v = m0 + (n3 + (n4 - n3) * uy - m0) * uz;
        out[o] += amp * (mode ? Math.abs(v) : v);
      }
    }
}
export function bakeNoise(seed = 7) {
  const N = NOISE_N,
    C = N * N * N,
    px = new Uint8Array(C * 4);
  const defs = [
    [
      [4, 1],
      [8, 0.55],
      [16, 0.3],
      [32, 0.16],
    ],
    [
      [4, 1, 1],
      [8, 0.8, 1],
      [16, 0.5, 1],
      [32, 0.3, 1],
      [4, 0.5],
    ],
    [
      [8, 1],
      [16, 0.6],
      [32, 0.35],
    ],
    [
      [4, 1],
      [8, 0.4],
    ],
  ];
  const buf = new Float32Array(C);
  defs.forEach((def, ch) => {
    buf.fill(0);
    def.forEach(([P, a, m], i) => octave(buf, N, P, a, seed * 977 + ch * 131 + i * 17, m));
    let s = 0,
      q = 0;
    for (let i = 0; i < C; i++) {
      s += buf[i];
      q += buf[i] * buf[i];
    }
    const mu = s / C,
      k = (0.17 * 255) / Math.sqrt(q / C - mu * mu);
    for (let i = 0; i < C; i++) px[i * 4 + ch] = Math.max(0, Math.min(255, 127.5 + (buf[i] - mu) * k));
  });
  return px;
}
