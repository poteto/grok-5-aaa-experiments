// Baked frames stored as a mean pose plus a few weighted shapes. Shared by the page, workers and node.

// rows of int16: first row delta-coded along the row, split into byte planes
export function packRows(rows, N) {
  const L = rows.length * N,
    o = new Uint8Array(L * 2);
  rows.forEach((r, k) => {
    for (let i = 0; i < N; i++) {
      const d = ((r[i] - (i >= 3 ? r[i - 3] : 0)) << 16) >> 16,
        e = ((d << 1) ^ (d >> 15)) & 0xffff,
        j = k * N + i;
      o[j] = e & 255;
      o[L + j] = e >> 8;
    }
  });
  return o;
}
export function unpackRows(o, K, N) {
  const L = K * N,
    a = new Int16Array(L);
  for (let k = 0; k < K; k++)
    for (let i = 0; i < N; i++) {
      const j = k * N + i,
        e = o[j] | (o[L + j] << 8);
      a[j] = (i >= 3 ? a[j - 3] : 0) + ((e >>> 1) ^ -(e & 1));
    }
  return a;
}

/** B = { K, rows, w } -> frames in the layout lib/chars_carry.js uploads. */
export function decodeBasis(B, np, frames) {
  const N = np * 3,
    K = B.K,
    a = unpackRows(B.rows, K + 1, N),
    out = new Uint32Array(frames * np * 2),
    o16 = new Int16Array(out.buffer);
  const C = 1536,
    acc = new Float32Array(C);
  for (let c0 = 0; c0 < N; c0 += C) {
    const n = Math.min(C, N - c0);
    for (let f = 0; f < frames; f++) {
      for (let i = 0; i < n; i++) acc[i] = a[c0 + i];
      let k = 0;
      for (; k + 3 < K; k += 4) {
        const w = f * K + k,
          w0 = B.w[w],
          w1 = B.w[w + 1],
          w2 = B.w[w + 2],
          w3 = B.w[w + 3],
          r0 = (k + 1) * N + c0,
          r1 = r0 + N,
          r2 = r1 + N,
          r3 = r2 + N;
        for (let i = 0; i < n; i++) acc[i] += w0 * a[r0 + i] + w1 * a[r1 + i] + w2 * a[r2 + i] + w3 * a[r3 + i];
      }
      for (; k < K; k++) {
        const w0 = B.w[f * K + k],
          r0 = (k + 1) * N + c0;
        for (let i = 0; i < n; i++) acc[i] += w0 * a[r0 + i];
      }
      let q = (f * np + c0 / 3) * 4;
      for (let i = 0; i < n; i += 3, q += 4) {
        let x = Math.round(acc[i]),
          y = Math.round(acc[i + 1]),
          z = Math.round(acc[i + 2]);
        o16[q] = x > 32767 ? 32767 : x < -32767 ? -32767 : x;
        o16[q + 1] = y > 32767 ? 32767 : y < -32767 ? -32767 : y;
        o16[q + 2] = z > 32767 ? 32767 : z < -32767 ? -32767 : z;
      }
    }
  }
  return out;
}

// A few channels the shapes miss carry their own correction: zigzag deltas over time.
export function packFix(idx, res, F) {
  const n = idx.length,
    o = new Uint8Array(n * F * 2),
    L = n * F;
  for (let c = 0; c < n; c++) {
    let p = 0;
    for (let f = 0; f < F; f++) {
      const v = res[c * F + f],
        d = ((v - p) << 16) >> 16,
        e = ((d << 1) ^ (d >> 15)) & 0xffff,
        j = c * F + f;
      p = v;
      o[j] = e & 255;
      o[L + j] = e >> 8;
    }
  }
  return o;
}
export function applyFix(B, np, F, out) {
  if (!B.fix) return out;
  const o16 = new Int16Array(out.buffer, out.byteOffset, out.length * 2),
    n = B.fix.length,
    L = n * F,
    o = B.res;
  for (let c = 0; c < n; c++) {
    const ch = B.fix[c],
      at = ((ch / 3) | 0) * 4 + (ch % 3);
    let p = 0;
    for (let f = 0; f < F; f++) {
      const j = c * F + f,
        e = o[j] | (o[L + j] << 8);
      p = ((p + ((e >>> 1) ^ -(e & 1))) << 16) >> 16;
      const q = f * np * 4 + at,
        v = o16[q] + p * B.fq;
      o16[q] = v > 32767 ? 32767 : v < -32767 ? -32767 : v;
    }
  }
  return out;
}
