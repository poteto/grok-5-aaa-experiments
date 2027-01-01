export const PROBES = 48;

export function probes(E, FAR) {
  const P = [];
  for (let k = 0; k < PROBES; k++) {
    const u = (k * 0.618034 + 0.13) % 1,
      v = (k * 0.754878 + 0.31) % 1;
    if (k & 1) {
      const i = Math.floor(FAR.NA * (0.35 + 0.3 * u)),
        j = Math.floor(FAR.n * (0.3 + 0.65 * v));
      P.push([FAR.x(i, j), FAR.z(i, j)]);
    } else P.push([E.x0 + E.S * u, E.z0 + E.S * v]);
  }
  return P;
}
export function probe(L, E, FAR) {
  const o = [];
  for (const [x, z] of probes(E, FAR)) {
    const c = L.cover(x, z);
    o.push(L.height(x, z), c.birch, c.spruce, c.brush);
  }
  return o;
}

export function unpackH(B, off, n, w, lo, q) {
  const N = n * w,
    H = new Int32Array(N),
    out = new Float32Array(N);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        d = ((B[off + k] | (B[off + N + k] << 8)) << 16) >> 16;
      const p = i && j ? H[k - 1] + H[k - w] - H[k - w - 1] : i ? H[k - 1] : j ? H[k - w] : 0;
      H[k] = p + d;
      out[k] = lo + H[k] * q;
    }
  return out;
}
export function unpack(E, L, FAR) {
  const S = E.sampled;
  if (!S) return null;
  try {
    const { head, B } = S;
    if (head.w !== FAR.w || head.n !== FAR.n || Math.abs(head.mid - FAR.mid) > 1e-9) return null;
    const now = probe(L, E, FAR);
    for (let i = 0; i < now.length; i++) if (!(Math.abs(now[i] - head.probe[i]) < (i & 3 ? 0.01 : 0.05))) return null;
    const N = E.n * E.n,
      M = FAR.w * FAR.n,
      c = E.n / 4;
    let o = 0;
    const th = unpackH(B, o, E.n, E.n, head.t[0], head.t[1]);
    o += 2 * N;
    const fh = unpackH(B, o, FAR.n, FAR.w, head.f[0], head.f[1]);
    o += 2 * M;
    const tm = new Float32Array(N * 4);
    for (let j = 0; j < c; j++)
      for (let i = 0; i < c; i++) {
        const k = (j * 4 * E.n + i * 4) * 4,
          s = o + j * c + i;
        tm[k + 1] = B[s] / 255;
        tm[k + 2] = B[s + c * c] / 255;
      }
    o += 2 * c * c;
    const fm = new Float32Array(M * 4);
    for (let ch = 0; ch < 4; ch++) {
      for (let k = 0; k < M; k++) fm[k * 4 + ch] = B[o + k] / 255;
      o += M;
    }
    return { tile: { h: th, m: tm }, far: { h: fh, m: fm } };
  } catch (e) {
    console.warn('[film] sampled land skipped', e);
    return null;
  }
}
