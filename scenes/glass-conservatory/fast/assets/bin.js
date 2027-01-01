export const isBin = (b) => {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  return u.length > 8 && u[0] === 70 && u[1] === 65 && u[2] === 66 && u[3] === 49;
};
const unzig = (d) => (d >>> 1) ^ -(d & 1);

function table(u, o, out, w, len, cols, kinds, form) {
  const n = len / 2 / cols,
    V = new Uint16Array(n * cols);
  for (let c = 0; c < cols; c++) {
    const k = kinds[c],
      a = c * n,
      lo = o + a * 2,
      hi = lo + n;
    if (k === 0) for (let i = 0; i < n; i++) V[a + i] = u[lo + i] | (u[hi + i] << 8);
    else if (k === 1)
      for (let i = 0, v = 0; i < n; i++) V[a + i] = v = (v + unzig(u[lo + i] | (u[hi + i] << 8))) & 0xffff;
    else for (let i = 0, r = a - (k - 1) * n; i < n; i++) V[a + i] = V[r + i] + unzig(u[lo + i] | (u[hi + i] << 8));
  }
  const m = n * cols;
  for (let c = 0; c < cols; c++)
    for (let i = 0, p = 0; i < n; i++) {
      const v = V[c * n + i],
        j = form === 1 ? c * n + i : i * cols + c;
      if (form === 2) {
        const d = (v - p) & 0xffff;
        p = v;
        out[w + j] = d;
        out[w + m + j] = d >> 8;
      } else {
        out[w + j * 2] = v;
        out[w + j * 2 + 1] = v >> 8;
      }
    }
}

function grids(u, o, out, w, len, wd, ht, pred, form) {
  const pl = wd * ht,
    F = len / pl,
    V = new Uint8Array(len);
  if (pred === 1) {
    for (let j = 0, q = o; j < pl; j++)
      for (let i = j, v = 0; i < len; i += pl) {
        const d = u[q++];
        V[i] = v = (v + ((d >>> 1) ^ -(d & 1))) & 255;
      }
  } else if (pred === 2 || pred === 5) {
    const sg = pred === 5 ? 128 : 0;
    for (let f = 0, i = 0; f < F; f++)
      for (let y = 0; y < ht; y++) {
        V[i] = (y ? V[i - wd] : f ? V[i - pl] : 0) + unzig(u[o + i]);
        i++;
        if (!y) {
          for (let x = 1; x < wd; x++, i++) V[i] = V[i - 1] + unzig(u[o + i]);
          continue;
        }
        for (let x = 1, a = V[i - 1] ^ sg, c = V[i - wd - 1] ^ sg; x < wd; x++, i++) {
          const b = V[i - wd] ^ sg,
            lo = a < b ? a : b,
            hi = a < b ? b : a,
            g = a + b - c,
            d = u[o + i];
          a = ((g < lo ? lo : g > hi ? hi : g) + ((d >>> 1) ^ -(d & 1))) & 255;
          c = b;
          V[i] = a ^ sg;
        }
      }
  } else if (pred === 0) {
    for (let i = 0; i < pl; i++) V[i] = (i % wd ? V[i - 1] : 0) + unzig(u[o + i]);
    for (let i = pl; i < len; i++) {
      const d = u[o + i];
      V[i] = V[i - pl] + ((d >>> 1) ^ -(d & 1));
    }
  } else {
    const s = pred === 3 ? 1 : wd;
    for (let f = 0, i = 0; f < F; f++)
      for (let y = 0; y < ht; y++)
        for (let x = 0; x < wd; x++, i++) {
          let p = f ? V[i - pl] : x ? V[i - 1] : 0;
          if (f && (s === 1 ? x : y)) p += V[i - s] - V[i - pl - s];
          const d = u[o + i];
          V[i] = p + ((d >>> 1) ^ -(d & 1));
        }
  }
  if (!form) {
    out.set(V, w);
    return;
  }
  if (form === 2) for (let i = len - 1; i >= pl; i--) V[i] -= V[i - pl];
  for (let i = 0; i < len; i += wd) {
    out[w + i] = V[i];
    for (let x = i + 1; x < i + wd; x++) out[w + x] = V[x] - V[x - 1];
  }
}

export function unbin(b) {
  if (!isBin(b)) return b;
  const u = b instanceof Uint8Array ? b : new Uint8Array(b),
    n = new DataView(u.buffer, u.byteOffset, 8).getUint32(4, true);
  const P = JSON.parse(new TextDecoder().decode(u.subarray(8, 8 + n)));
  let tot = 0;
  for (const p of P) tot += p[0];
  const out = new Uint8Array(tot);
  let o = 8 + n,
    w = 0;
  for (const [len, wd, st, mode, a, b2] of P) {
    if (!mode) {
      out.set(u.subarray(o, o + len), w);
      o += len;
      w += len;
      continue;
    }
    if (mode === 3 || mode === 4) {
      if (mode === 3) table(u, o, out, w, len, st, a, b2);
      else grids(u, o, out, w, len, st, a, b2[0], b2[1]);
      o += len;
      w += len;
      continue;
    }
    const k = Math.floor(len / wd),
      v = new Int32Array(k);
    for (let c = 0; c < wd; c++) {
      const s = c * 8,
        q = o + c * k;
      for (let i = 0; i < k; i++) v[i] |= u[q + i] << s;
    }
    if (mode === 2) {
      if (wd === 1) for (let i = st; i < k; i++) v[i] = (v[i - st] + v[i]) & 255;
      else if (wd === 2)
        for (let i = st; i < k; i++) {
          const d = v[i];
          v[i] = (v[i - st] + ((d >>> 1) ^ -(d & 1))) & 0xffff;
        }
      else
        for (let i = st; i < k; i++) {
          const d = v[i];
          v[i] = (v[i - st] + ((d >>> 1) ^ -(d & 1))) | 0;
        }
    }
    for (let i = 0; i < k; i++) {
      const x = v[i],
        q = w + i * wd;
      for (let c = 0; c < wd; c++) out[q + c] = x >>> (c * 8);
    }
    out.set(u.subarray(o + k * wd, o + len), w + k * wd);
    o += len;
    w += len;
  }
  return b instanceof Uint8Array ? out : out.buffer;
}
