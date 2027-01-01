import { tex } from '../../../../../engine/gpu.js';

export const PARCEL_N = 256;

export function parcelField(N = PARCEL_N) {
  let sd = 9173;
  const rnd = () => {
    sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0;
    return sd / 4294967296;
  };
  const g3 = () => rnd() + rnd() + rnd() - 1.5;
  const H = new Float32Array(N * N),
    G = new Float32Array(N * N),
    A = new Float32Array(N * N),
    M = N - 1;
  const splat = (T, cx, cy, rx, ry, amp, bend, skew) => {
    const y0 = Math.floor(cy - ry * 1.7),
      y1 = Math.ceil(cy + ry * 1.7 * (1 + skew));
    for (let y = y0; y <= y1; y++) {
      let dy = (y - cy) / ry;
      if (dy > 0) dy /= 1 + skew;
      const wy = Math.exp(-dy * dy * 1.5) * amp;
      if (Math.abs(wy) < 0.005) continue;
      const ox = cx + bend * dy,
        w = rx * (1 - 0.3 * Math.min(Math.max(dy, 0), 1.5) * Math.min(skew, 1)),
        row = (y & M) * N;
      const x0 = Math.floor(ox - w * 2),
        x1 = Math.ceil(ox + w * 2),
        iw = 1 / w;
      for (let x = x0; x <= x1; x++) {
        const dx = (x - ox) * iw;
        T[row + (x & M)] += wy * Math.exp(-dx * dx * 1.5);
      }
    }
  };
  for (let i = 0; i < 260; i++) {
    const s = 0.5 + 1.6 * rnd() * rnd();
    splat(H, rnd() * N, rnd() * N, 3 + 5 * s, 5 + 9 * s, (rnd() < 0.3 ? -0.7 : 1) * (0.5 + rnd()), g3() * 3, 0.5);
  }
  for (let i = 0; i < 500; i++)
    splat(H, rnd() * N, rnd() * N, 1.6 + rnd() * 2, 3 + rnd() * 5, 0.25 + 0.4 * rnd(), g3(), 0.4);
  for (let c = 0; c < 70; c++) {
    const cx = rnd() * N,
      cy = rnd() * N,
      s = 0.5 + 1.5 * rnd() * rnd(),
      sp = 5 * s + 3,
      L = 12 * s + 8,
      a = 0.4 + rnd();
    splat(A, cx, cy, sp * 1.4, L, a * 0.8, g3() * 3, 0.6);
    const n = 3 + ((rnd() * 7 * s) | 0);
    for (let i = 0; i < n; i++)
      splat(
        A,
        cx + g3() * sp * 1.5,
        cy + g3() * L,
        1.2 + rnd() * 2,
        L * (0.4 + 0.8 * rnd()),
        a * (0.5 + rnd()),
        g3() * 2.5,
        0.8,
      );
    for (let i = 0; i < ((rnd() * 1.8) | 0); i++)
      splat(G, cx + g3() * sp, cy + g3() * L, 2 + rnd() * 1.5, 4 + rnd() * 6, 0.6 + 1.0 * rnd(), g3() * 1.5, 0.4);
  }
  for (let i = 0; i < 160; i++)
    splat(A, rnd() * N, rnd() * N, 1.2 + rnd() * 1.6, 8 + rnd() * 20, 0.2 + 0.5 * rnd(), g3() * 2, 0.8);
  for (let i = 0; i < 30; i++)
    splat(G, rnd() * N, rnd() * N, 2 + rnd() * 1.5, 3.5 + rnd() * 6, 0.5 + 1.0 * rnd(), g3(), 0.5);
  const norm = (T) => {
    let m = 0,
      v = 0;
    for (let i = 0; i < T.length; i++) m += T[i];
    m /= T.length;
    for (let i = 0; i < T.length; i++) v += (T[i] - m) ** 2;
    v = Math.sqrt(v / T.length) || 1;
    for (let i = 0; i < T.length; i++) T[i] = (T[i] - m) / v;
  };
  for (let i = 0; i < A.length; i++) A[i] = Math.sqrt(A[i]);
  norm(A);
  norm(H);
  const L = new Float32Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x,
        o = i * 4,
        row = y * N;
      const sx = (H[row + ((x + 1) & M)] - H[row + ((x - 1) & M)]) * 2.2,
        sy = (H[((y + 1) & M) * N + x] - H[((y - 1) & M) * N + x]) * 3.0;
      L[o] = 0.5 + 0.5 * Math.tanh(sx);
      L[o + 1] = 0.5 + 0.5 * Math.tanh(sy);
      L[o + 2] = Math.min(1, G[i] * 0.9);
      L[o + 3] = 0.5 + 0.2 * A[i];
    }
  return L;
}

export function makeParcels(d) {
  const N = PARCEL_N,
    mips = 7;
  let L = parcelField(N);
  const t = tex(d, N, N, 'rgba8unorm', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, {
    mips,
    label: 'wtrNaveParcels',
  });
  for (let m = 0, n = N; m < mips; m++, n /= 2) {
    const u = new Uint8Array(n * n * 4);
    for (let i = 0; i < u.length; i++) u[i] = Math.round(Math.min(1, Math.max(0, L[i])) * 255);
    d.queue.writeTexture({ texture: t, mipLevel: m }, u, { bytesPerRow: n * 4 }, [n, n]);
    if (m === mips - 1) break;
    const h = n / 2,
      Q = new Float32Array(h * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < h; x++)
        for (let k = 0; k < 4; k++) {
          const i = (2 * y * n + 2 * x) * 4 + k,
            a = L[i],
            b = L[i + 4],
            c = L[i + n * 4],
            e = L[i + n * 4 + 4],
            mean = 0.25 * (a + b + c + e);
          Q[(y * h + x) * 4 + k] = k === 2 ? 0.6 * mean + 0.4 * Math.max(a, b, c, e) : mean;
        }
    L = Q;
  }
  return t;
}
