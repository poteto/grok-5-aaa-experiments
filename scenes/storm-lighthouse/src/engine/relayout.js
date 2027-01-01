export function isRelaid(u) {
  return u.byteLength >= 12 && u[0] === 0x58 && u[1] === 0x46 && u[2] === 0x4d && u[3] === 0x32;
}

function columns(src, s, out, o, a, b, c) {
  const G = c ? new Int32Array(a) : null;
  let stride = 0;
  for (let j = 0; j < b; j++) stride += src[s + j] & 7;
  let p = s + b,
    at = o;
  for (let j = 0; j < b; j++) {
    const w = src[s + j] & 7,
      mode = src[s + j] >> 3,
      bits = w * 8,
      mask = w === 4 ? -1 : (1 << bits) - 1;
    let v = 0;
    if (mode >= 5) {
      for (let i = 0, q = at; i < a; i++, q += stride) {
        const z = w > 1 ? src[p + i] | (src[p + a + i] << 8) : src[p + i],
          x = i % c;
        let pr = 0;
        if (x && i >= c) {
          const l = G[i - 1],
            u = G[i - c],
            g = G[i - c - 1],
            lo = l < u ? l : u,
            hi = l < u ? u : l;
          pr = g >= hi ? lo : g <= lo ? hi : l + u - g;
        } else if (x) pr = G[i - 1];
        else if (i >= c) pr = G[i - c];
        const g2 = (G[i] = pr + ((z >>> 1) ^ -(z & 1)));
        const r = mode === 6 ? (g2 < 0 ? 0x8000 | -g2 : g2) : g2;
        out[q] = r;
        if (w > 1) out[q + 1] = r >> 8;
      }
      p += a * w;
      at += w;
      continue;
    }
    for (let i = 0, q = at; i < a; i++, q += stride) {
      let z = src[p + i];
      if (w > 1) {
        z |= src[p + a + i] << 8;
        if (w === 4) z |= (src[p + 2 * a + i] << 16) | (src[p + 3 * a + i] << 24);
      }
      let r;
      if (mode === 0) r = v = z;
      else if (mode === 1) r = v = (v + ((z >>> 1) ^ -(z & 1))) & mask;
      else if (mode === 2) r = v = v ^ z;
      else {
        v = mode === 3 ? z : (v + ((z >>> 1) ^ -(z & 1))) & mask;
        r = w === 4 ? (v >>> 1) | (v << 31) : ((v >>> 1) | (v << (bits - 1))) & mask;
      }
      out[q] = r;
      if (w > 1) {
        out[q + 1] = r >> 8;
        if (w === 4) {
          out[q + 2] = r >> 16;
          out[q + 3] = r >>> 24;
        }
      }
    }
    p += a * w;
    at += w;
  }
  return stride;
}

function volume(src, s, out, o, a, b, c, d, e, f) {
  const n = a * b * c,
    ab = a * b,
    V = new Uint8Array(n);
  let p = s + d;
  for (let ch = 0; ch < d; ch++) {
    const mode = src[s + ch];
    for (let t = 0; t < e; t++, p += n) {
      if (mode === 0) V.set(src.subarray(p, p + n));
      else if (mode === 4) {
        if (!t) V.fill(0);
        for (let i = 0; i < n; i++) {
          const r = src[p + i];
          V[i] += (r >>> 1) ^ -(r & 1);
        }
      } else if (mode === 1)
        for (let i = 0; i < n;)
          for (let x = 0, v = 0; x < a; x++, i++) {
            const r = src[p + i];
            V[i] = v = (v + ((r >>> 1) ^ -(r & 1))) & 255;
          }
      else if (mode === 2 || mode === 3) {
        const st = mode === 2 ? a : ab,
          blk = mode === 2 ? ab : n;
        for (let i = 0; i < n; i++) {
          const r = src[p + i];
          V[i] = (i % blk >= st ? V[i - st] : 0) + ((r >>> 1) ^ -(r & 1));
        }
      } else {
        const st = mode === 5 ? a : ab,
          blk = mode === 5 ? ab : n;
        for (let i = 0; i < n;) {
          const has = i % blk >= st;
          let l = 0,
            g = 0;
          for (let x = 0; x < a; x++, i++) {
            const u = has ? V[i - st] : 0,
              lo = l < u ? l : u,
              hi = l < u ? u : l,
              r = src[p + i];
            V[i] = l = ((g >= hi ? lo : g <= lo ? hi : l + u - g) + ((r >>> 1) ^ -(r & 1))) & 255;
            g = u;
          }
        }
      }
      if (f === 0) for (let i = 0, q = o + t * n * d + ch; i < n; i++, q += d) out[q] = V[i];
      else out.set(V, o + (t * d + ch) * n);
    }
  }
}

export function unrelay(src) {
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength),
    out = new Uint8Array(dv.getUint32(4, true)),
    nops = dv.getUint32(8, true);
  let s = 12 + nops * 32,
    o = 0;
  for (let k = 0; k < nops; k++) {
    const h = (j) => dv.getUint32(12 + k * 32 + j * 4, true),
      kind = h(0),
      a = h(1),
      b = h(2),
      c = h(3),
      d = h(4),
      e = h(5),
      f = h(6);
    if (kind === 0) {
      out.set(src.subarray(s, s + a), o);
      s += a;
      o += a;
    } else if (kind === 1) {
      const st = columns(src, s, out, o, a, b, c);
      s += b + a * st;
      o += a * st;
    } else if (kind === 2) {
      volume(src, s, out, o, a, b, c, d, e, f);
      const n = a * b * c * d * e;
      s += d + n;
      o += n;
    } else throw new Error('unknown asset layout ' + kind);
  }
  return out;
}
