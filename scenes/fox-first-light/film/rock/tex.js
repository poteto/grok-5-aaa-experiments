export const TEX = { N: 1024, range: 0.03, slope: 1.5, range2: 0.05, slope2: 3 };

export async function inflate(buf) {
  const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
const b8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

function boxBlur(src, N, rad) {
  const a = Float32Array.from(src),
    b = new Float32Array(N * N),
    k = 1 / (2 * rad + 1),
    m = N - 1;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < N; y++) {
      const o = y * N;
      let s = 0;
      for (let i = -rad; i <= rad; i++) s += a[o + (i & m)];
      for (let x = 0; x < N; x++) {
        b[o + x] = s * k;
        s += a[o + ((x + rad + 1) & m)] - a[o + ((x - rad) & m)];
      }
    }
    for (let x = 0; x < N; x++) {
      let s = 0;
      for (let i = -rad; i <= rad; i++) s += b[(i & m) * N + x];
      for (let y = 0; y < N; y++) {
        a[y * N + x] = s * k;
        s += b[((y + rad + 1) & m) * N + x] - b[((y - rad) & m) * N + x];
      }
    }
  }
  return a;
}

export function unpackTex(raw, N = TEX.N) {
  let off = 0;
  const plane = (n) => {
    const p = raw.slice(off, off + n * n);
    off += n * n;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const k = y * n + x,
          l = x ? p[k - 1] : 0,
          u = y ? p[k - n] : 0,
          ul = x && y ? p[k - n - 1] : 0;
        let q = l + u - ul;
        q = q < 0 ? 0 : q > 255 ? 255 : q;
        p[k] = (p[k] + q) & 255;
      }
    return p;
  };
  const h = N >> 1,
    M = N * N;
  const up = (p) => {
    const o = new Uint8Array(M),
      m = h - 1;
    for (let y = 0; y < N; y++) {
      const fy = (y + 0.5) / 2 - 0.5,
        y0 = Math.floor(fy),
        ty = fy - y0,
        r0 = (y0 & m) * h,
        r1 = ((y0 + 1) & m) * h;
      for (let x = 0; x < N; x++) {
        const fx = (x + 0.5) / 2 - 0.5,
          x0 = Math.floor(fx),
          tx = fx - x0,
          a = x0 & m,
          b = (x0 + 1) & m;
        o[y * N + x] =
          (p[r0 + a] * (1 - tx) + p[r0 + b] * tx) * (1 - ty) + (p[r1 + a] * (1 - tx) + p[r1 + b] * tx) * ty + 0.5;
      }
    }
    return o;
  };
  const H8 = plane(N),
    C8 = plane(N),
    T8 = up(plane(h)),
    L8 = up(plane(h)),
    M8 = up(plane(h)),
    R8 = up(plane(h)),
    I8 = up(plane(h));
  const out = new Uint8Array(M * 16),
    m = N - 1;
  const D4 = [plane(N), plane(N), plane(N), up(plane(h))];
  for (let k = 0; k < M; k++) for (let c = 0; c < 4; c++) out[M * 12 + k * 4 + c] = D4[c][k];
  const relief = (src, range, slope, o, w) => {
    const H = new Float32Array(M);
    for (let k = 0; k < M; k++) H[k] = (src[k] / 255 - 0.5) * 2 * range;
    const g = (N / 2 / slope) * 0.5;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const k = y * N + x,
          dx = H[y * N + ((x + 1) & m)] - H[y * N + ((x - 1) & m)],
          dy = H[((y + 1) & m) * N + x] - H[((y - 1) & m) * N + x];
        out[o + k * 4] = b8(0.5 + dx * g);
        out[o + k * 4 + 1] = b8(0.5 + dy * g);
        out[o + k * 4 + 2] = src[k];
      }
    return H;
  };
  const H = relief(H8, TEX.range, TEX.slope, 0);
  const b1 = boxBlur(H, N, Math.max(1, N >> 8)),
    b2 = boxBlur(H, N, Math.max(2, N >> 5));
  for (let k = 0; k < M; k++) {
    out[k * 4 + 3] = b8(0.5 + 0.5 * ((H[k] - b1[k]) * 500 + (H[k] - b2[k]) * 120));
    const q = M * 4 + k * 4;
    out[q] = T8[k];
    out[q + 1] = C8[k];
    out[q + 2] = L8[k];
    out[q + 3] = M8[k];
    out[M * 8 + k * 4 + 3] = I8[k];
  }
  relief(R8, TEX.range2, TEX.slope2, M * 8);
  return { N, data: out };
}
