const zstdDecompress = (...a) => globalThis.__wmZstd(...a);
function unshuf4(u) {
  const n = (u.length / 4) | 0;
  const out = new Uint8Array(u.length);
  const o1 = n,
    o2 = n * 2,
    o3 = n * 3;
  for (let i = 0; i < n; i++) {
    const j = i * 4;
    out[j] = u[i];
    out[j + 1] = u[o1 + i];
    out[j + 2] = u[o2 + i];
    out[j + 3] = u[o3 + i];
  }
  for (let i = n * 4; i < u.length; i++) out[i] = u[i];
  return out;
}
function unpred8(A, s, n, W, m) {
  if (m === 0) return;
  const end = s + n;
  let v = A[s];
  for (let i = s + 1, e = s + Math.min(W, n); i < e; i++) A[i] = v = (v + A[i]) & 255;
  for (let r = s + W; r < end; r += W) {
    const e = Math.min(end, r + W);
    let a = (A[r] + A[r - W]) & 255;
    A[r] = a;
    if (m === 1) for (let i = r + 1; i < e; i++) A[i] = a = (a + A[i]) & 255;
    else if (m === 2) for (let i = r + 1; i < e; i++) A[i] += A[i - W];
    else if (m === 3) for (let i = r + 1; i < e; i++) A[i] = a = (A[i] + ((a + A[i - W]) >> 1)) & 255;
    else {
      a -= A[r - W];
      for (let i = r + 1; i < e; i++) {
        a = (a + A[i]) & 255;
        A[i] = a + A[i - W];
      }
    }
  }
}
function unpred16(A, s, n, W, m) {
  if (m === 0) return;
  const end = s + n;
  let v = A[s];
  for (let i = s + 1, e = s + Math.min(W, n); i < e; i++) A[i] = v = (v + A[i]) & 65535;
  for (let r = s + W; r < end; r += W) {
    const e = Math.min(end, r + W);
    let a = (A[r] + A[r - W]) & 65535;
    A[r] = a;
    if (m === 1) for (let i = r + 1; i < e; i++) A[i] = a = (a + A[i]) & 65535;
    else if (m === 2) for (let i = r + 1; i < e; i++) A[i] += A[i - W];
    else if (m === 3) for (let i = r + 1; i < e; i++) A[i] = a = (A[i] + ((a + A[i - W]) >> 1)) & 65535;
    else {
      a -= A[r - W];
      for (let i = r + 1; i < e; i++) {
        a = (a + A[i]) & 65535;
        A[i] = a + A[i - W];
      }
    }
  }
}
function weave4(u, s, n, out, o) {
  const a = u.subarray(s, s + n),
    b = u.subarray(s + n, s + 2 * n),
    c = u.subarray(s + 2 * n, s + 3 * n),
    d = u.subarray(s + 3 * n, s + 4 * n);
  if (o & 3) {
    for (let i = 0, j = o; i < n; i++, j += 4) {
      out[j] = a[i];
      out[j + 1] = b[i];
      out[j + 2] = c[i];
      out[j + 3] = d[i];
    }
    return;
  }
  const O = new Uint32Array(out.buffer, o, n);
  for (let i = 0; i < n; i++) O[i] = a[i] | (b[i] << 8) | (c[i] << 16) | (d[i] << 24);
}
function weave(u, s, n, L, out, o) {
  for (let l = 0; l < L; l++) {
    const p = s + l * n;
    for (let i = 0, j = o + l; i < n; i++, j += L) out[j] = u[p + i];
  }
}
function load16(u, s, A, p, n, zig) {
  const h = s + n;
  if (zig)
    for (let i = 0; i < n; i++) {
      const z = u[s + i] | (u[h + i] << 8);
      A[p + i] = (z >>> 1) ^ -(z & 1);
    }
  else for (let i = 0; i < n; i++) A[p + i] = u[s + i] | (u[h + i] << 8);
}
function put16(A, n, L, out, o) {
  if (o & 1) {
    for (let l = 0; l < L; l++)
      for (let i = 0, j = o + 2 * l, p = l * n; i < n; i++, j += 2 * L) {
        const v = A[p + i];
        out[j] = v;
        out[j + 1] = v >> 8;
      }
    return;
  }
  const O = new Uint16Array(out.buffer, o, n * L);
  for (let l = 0; l < L; l++) for (let i = 0, j = l, p = l * n; i < n; i++, j += L) O[j] = A[p + i];
}
function putIdx(u, s, n, top, out, o) {
  const last = new Int32Array(top + 1).fill(-64);
  let x = 0,
    hi = 0;
  for (let i = 0; i < n; i++) {
    let z = u[s++];
    if (z > 127) {
      z &= 127;
      let k = 7,
        c;
      do {
        c = u[s++];
        z |= (c & 127) << k;
        k += 7;
      } while (c & 128);
    }
    x = (x + ((z >>> 1) ^ -(z & 1))) | 0;
    if (x === hi) {
      hi++;
      out[o++] = 0;
    } else {
      const j = i - last[x];
      if (j <= 32) out[o++] = j;
      else {
        const d = (x - hi) | 0;
        let y = 33 + (((d << 1) ^ (d >> 31)) >>> 0);
        while (y > 127) {
          out[o++] = (y & 127) | 128;
          y >>>= 7;
        }
        out[o++] = y;
      }
    }
    last[x] = i;
  }
  return [s, o];
}
function putTiles(u, s, T, left, up, fill, R, out, o) {
  const n = T * 256;
  for (let t = 0; t < T; t++) {
    const g = t * 256,
      lf = left[t],
      ab = up[t];
    for (let y = 0; y < 256; y += 16) {
      const p = s + g + y,
        q = o + g + y;
      let v = lf >= 0 ? u[s + lf + y + 15] : y ? u[p - 16] : ab >= 0 ? u[s + ab + 240] : fill;
      if (R < 0) {
        let prev = 0;
        for (let i = 0; i < 16; i++) {
          v = (v + u[p + i]) & 255;
          u[p + i] = v;
          out[q + i] = v - prev;
          prev = v;
        }
      } else for (let i = 0; i < 16; i++) u[p + i] = v = (v + u[p + i]) & 255;
    }
  }
  if (R < 0) return;
  for (let r = 0; r < n; r += 16) {
    let prev = 0;
    for (let i = s + r, j = o + r, e = s + r + 16; i < e; i++, j++) {
      const x = (u[i] + u[i - s + R]) & 255;
      u[i] = x;
      out[j] = x - prev;
      prev = x;
    }
  }
}
function unxfm(u) {
  let t = 0,
    s = 0,
    o = 0;
  const num = () => {
    let v = 0,
      k = 1,
      c;
    do {
      c = u[t++];
      v += (c & 127) * k;
      k *= 128;
    } while (c & 128);
    return v;
  };
  const out = new Uint8Array(num()),
    len = num(),
    end = t + len;
  s = end;
  while (t < end) {
    const op = num();
    if (op === 0) {
      const n = num();
      out.set(u.subarray(s, s + n), o);
      s += n;
      o += n;
    } else if (op === 1) o += num();
    else if (op === 2) {
      const kind = num(),
        L = num(),
        n = num(),
        W = num(),
        s0 = s;
      for (let l = 0; l < L; l++, s += n) {
        const m = num(),
          ref = num();
        unpred8(u, s, n, W, m);
        if (ref) {
          const R = s0 + (ref - 1) * n;
          for (let i = 0; i < n; i++) u[s + i] += u[R + i];
        }
      }
      if (kind === 1) out.set(u.subarray(s0, s), o);
      else if (L === 4) weave4(u, s0, n, out, o);
      else weave(u, s0, n, L, out, o);
      o += n * L;
    } else if (op === 3) {
      const kind = num(),
        L = num(),
        n = num(),
        W = num(),
        N = n * L,
        A = new Uint16Array(N);
      for (let l = 0; l < L; l++, s += 2 * n) {
        const m = num(),
          ref = num(),
          p = l * n;
        load16(u, s, A, p, n, m & 8);
        unpred16(A, p, n, W, m & 7);
        if (ref) {
          const R = (ref - 1) * n;
          for (let i = 0; i < n; i++) A[p + i] += A[R + i];
        }
      }
      if (kind === 0) put16(A, n, L, out, o);
      else if (kind === 1) put16(A, N, 1, out, o);
      else {
        let v = 0;
        for (let i = 0, j = o; i < n; i++)
          for (let l = 0; l < L; l++, j++) {
            const x = A[l * n + i],
              d = ((x - v) << 16) >> 16,
              z = (d << 1) ^ (d >> 31);
            v = x;
            out[j] = z;
            out[j + N] = z >> 8;
          }
      }
      o += 2 * N;
    } else if (op === 4) {
      const n = num(),
        top = num();
      [s, o] = putIdx(u, s, n, top, out, o);
    } else if (op === 5) {
      const T = num(),
        tw = num(),
        C = num(),
        left = new Int32Array(T),
        up = new Int32Array(T),
        seen = new Map(),
        s0 = s;
      for (let i = 0, q = 0; i < T; i++) {
        q += num();
        seen.set(q, i * 256);
        left[i] = q % tw && seen.has(q - 1) ? seen.get(q - 1) : -1;
        up[i] = seen.has(q - tw) ? seen.get(q - tw) : -1;
      }
      for (let c = 0; c < C; c++) {
        const fill = num(),
          ref = num();
        putTiles(u, s, T, left, up, fill, ref ? s0 + (ref - 1) * T * 256 : -1, out, o);
        s += T * 256;
        o += T * 256;
      }
    } else throw new Error('unknown transform ' + op);
  }
  if (o !== out.length || s !== u.length) throw new Error('damaged data');
  return out;
}
export async function unpackBytes(buf) {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u.length >= 4) {
    if (u[0] === 0x53 && u[1] === 0x48 && u[2] === 0x46 && u[3] === 0x34) {
      const dec = unshuf4(zstdDecompress(u.subarray(4)));
      return dec.buffer;
    }
    if (u[0] === 0x58 && u[1] === 0x46 && u[2] === 0x4d && u[3] === 0x31)
      return unxfm(zstdDecompress(u.subarray(4))).buffer;
    if (u[0] === 0x28 && u[1] === 0xb5 && u[2] === 0x2f && u[3] === 0xfd) {
      const dec = zstdDecompress(u);
      return dec.buffer.slice(dec.byteOffset, dec.byteOffset + dec.byteLength);
    }
    if (u[0] === 0x1f && u[1] === 0x8b) {
      return await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }
  }
  return buf instanceof ArrayBuffer ? buf : u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
}
