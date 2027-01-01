import { rng } from './mesh.js';
export const NS = 64;

function octave(L, N, acc, w) {
  const n = L.n,
    A = L.a,
    I = new Int32Array(N),
    J = new Int32Array(N),
    W = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const f = (i / N) * n,
      k = Math.floor(f),
      t = f - k;
    I[i] = k % n;
    J[i] = (k + 1) % n;
    W[i] = t * t * (3 - 2 * t);
  }
  for (let k = 0, o = 0; k < N; k++) {
    const z0 = I[k] * n * n,
      z1 = J[k] * n * n,
      tz = W[k];
    for (let j = 0; j < N; j++) {
      const y0 = I[j] * n,
        y1 = J[j] * n,
        ty = W[j];
      for (let i = 0; i < N; i++, o++) {
        const x0 = I[i],
          x1 = J[i],
          tx = W[i];
        let a = A[z0 + y0 + x0],
          b = A[z0 + y1 + x0];
        a = a + (A[z0 + y0 + x1] - a) * tx;
        b = b + (A[z0 + y1 + x1] - b) * tx;
        const lo = a + (b - a) * ty;
        a = A[z1 + y0 + x0];
        b = A[z1 + y1 + x0];
        a = a + (A[z1 + y0 + x1] - a) * tx;
        b = b + (A[z1 + y1 + x1] - b) * tx;
        const hi = a + (b - a) * ty;
        acc[o] += (lo + (hi - lo) * tz) * w;
      }
    }
  }
}
export function noiseVolume() {
  const N = NS,
    M = N * N * N,
    out = new Uint8Array(M * 4),
    R = rng(7);
  const lat = (n) => {
    const a = new Float32Array(n * n * n);
    for (let i = 0; i < a.length; i++) a[i] = R();
    return { n, a };
  };
  const A = [lat(4), lat(8), lat(16), lat(32)],
    B = [lat(4), lat(8), lat(16), lat(32)],
    F = lat(32);
  const C = 8,
    pts = new Float32Array(C * C * C * 3);
  for (let i = 0; i < pts.length; i++) pts[i] = R();
  const fbm = (Ls) => {
    const s = new Float64Array(M);
    let w = 0.5,
      t = 0;
    for (const L of Ls) {
      octave(L, N, s, w);
      t += w;
      w *= 0.55;
    }
    for (let i = 0; i < M; i++) s[i] = Math.min(1, Math.max(0, (s[i] / t - 0.5) * 2.2 + 0.5));
    return s;
  };
  const fa = fbm(A),
    fb = fbm(B),
    ff = new Float64Array(M);
  octave(F, N, ff, 1);
  const near = new Float64Array(81),
    per = N / C;
  let o = 0;
  for (let k = 0; k < N; k++)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const cx = (i / N) * C,
          cy = (j / N) * C,
          cz = (k / N) * C;
        if (i % per === 0) {
          const ix = Math.floor(cx),
            iy = Math.floor(cy),
            iz = Math.floor(cz);
          let m = 0;
          for (let c = -1; c <= 1; c++)
            for (let b = -1; b <= 1; b++)
              for (let a = -1; a <= 1; a++) {
                const q = ((((iz + c + C) % C) * C + ((iy + b + C) % C)) * C + ((ix + a + C) % C)) * 3;
                near[m++] = ix + a + pts[q];
                near[m++] = iy + b + pts[q + 1];
                near[m++] = iz + c + pts[q + 2];
              }
        }
        let d = 9;
        for (let m = 0; m < 81; m += 3) {
          const dx = near[m] - cx,
            dy = near[m + 1] - cy,
            dz = near[m + 2] - cz;
          d = Math.min(d, dx * dx + dy * dy + dz * dz);
        }
        const p = o >> 2;
        out[o++] = fa[p] * 255;
        out[o++] = Math.min(255, Math.max(0, ((ff[p] - 0.5) * 1.6 + 0.5) * 255));
        out[o++] = Math.min(255, Math.sqrt(d) * 255);
        out[o++] = fb[p] * 255;
      }
  return out;
}
let volume = null;
export function noiseTexture(d) {
  const t = d.createTexture({
    size: [NS, NS, NS],
    dimension: '3d',
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  const v = volume || noiseVolume();
  volume = volume ? null : v;
  d.queue.writeTexture({ texture: t }, v, { bytesPerRow: NS * 4, rowsPerImage: NS }, [NS, NS, NS]);
  return t;
}
