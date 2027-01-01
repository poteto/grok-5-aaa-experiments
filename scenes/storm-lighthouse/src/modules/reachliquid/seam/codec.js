export function encodePlane(P, frames) {
  const { w, h, bits } = P,
    n = w * h,
    T = frames.length;
  const lo = new Uint8Array(n * T),
    hi = bits > 8 ? new Uint8Array(n * T) : null;
  let prev = new Int32Array(n),
    cur = new Int32Array(n);
  for (let t = 0; t < T; t++) {
    const F = frames[t];
    for (let k = 0; k < h; k++)
      for (let i = 0; i < w; i++) {
        const o = i + w * k,
          v = Math.round(F[o] / P.q);
        cur[o] = v;
        let d = v - predict(cur, prev, o, i, k, w, t);
        if (!hi) d = ((d + 128) & 255) - 128;
        const z = d < 0 ? -2 * d - 1 : 2 * d;
        lo[t * n + o] = z & 255;
        if (hi) hi[t * n + o] = (z >> 8) & 255;
      }
    [prev, cur] = [cur, prev];
  }
  return hi ? [lo, hi] : [lo];
}

function predict(c, p, o, i, k, w, t) {
  if (t > 0) return i > 0 ? p[o] + c[o - 1] - p[o - 1] : p[o];
  if (i > 0 && k > 0) return c[o - 1] + c[o - w] - c[o - w - 1];
  return i > 0 ? c[o - 1] : k > 0 ? c[o - w] : 0;
}

export function decodePlane(P, bytes, off, T) {
  const { w, h, bits } = P,
    n = w * h,
    out = bits > 8 ? new Int16Array(n * T) : new Uint8Array(n * T);
  const hi = bits > 8 ? off + n * T : -1;
  for (let t = 0; t < T; t++) {
    const b = t * n;
    for (let k = 0; k < h; k++)
      for (let i = 0; i < w; i++) {
        const o = b + i + w * k;
        const z = hi < 0 ? bytes[off + o] : bytes[off + o] | (bytes[hi + o] << 8);
        const d = z & 1 ? -((z + 1) >> 1) : z >> 1;
        let pr;
        if (t > 0) pr = i > 0 ? out[o - n] + out[o - 1] - out[o - n - 1] : out[o - n];
        else if (i > 0 && k > 0) pr = out[o - 1] + out[o - w] - out[o - w - 1];
        else pr = i > 0 ? out[o - 1] : k > 0 ? out[o - w] : 0;
        out[o] = hi < 0 ? (pr + d) & 255 : pr + d;
      }
  }
  return out;
}
export const planeBytes = (P, T) => P.w * P.h * T * (P.bits > 8 ? 2 : 1);
