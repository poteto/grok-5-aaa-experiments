//
//
export const isZ = (b) => b[0] === 76 && b[1] === 49 && b[2] === 90 && b[3] === 49;
function unx(u) {
  const s = u[0],
    dl = u[1],
    L = u.length - 2,
    n = Math.floor(L / s),
    o = new Uint8Array(L);
  for (let k = 0; k < s; k++) {
    let p = 0;
    const q = 2 + k * n;
    if (dl) for (let i = 0, j = k; i < n; i++, j += s) o[j] = p = (p + u[q + i]) & 255;
    else for (let i = 0, j = k; i < n; i++, j += s) o[j] = u[q + i];
  }
  o.set(u.subarray(2 + n * s), n * s);
  return o;
}
//
function unmed(u) {
  const n = u.length / 4,
    w = Math.round(Math.sqrt(n)),
    o = new Uint8Array(u.length),
    t = new Uint8Array(w);
  for (let c = 0; c < 4; c++) {
    t.fill(0);
    for (let y = 0, k = c * n; y < w; y++, k += w) {
      let a = 0,
        d = 0;
      for (let x = 0; x < w; x++) {
        const up = t[x],
          mx = a > up ? a : up,
          mn = a < up ? a : up,
          v = ((d >= mx ? mn : d <= mn ? mx : a + up - d) + u[k + x]) & 255;
        o[k + x] = (v - a) & 255;
        t[x] = v;
        d = up;
        a = v;
      }
    }
  }
  return o;
}
function un16(u) {
  const n = u.length >> 1,
    o = new Uint16Array(n);
  let p = 0;
  for (let i = 0; i < n; i++) {
    const z = u[i] | (u[n + i] << 8);
    p = (p + ((z >>> 1) ^ -(z & 1))) & 0xffff;
    o[i] = p;
  }
  return new Uint8Array(o.buffer);
}
// <trim>
function trimCodec() {
  //
  //
  const pred = (f, a, b, c, d) => {
    switch (f) {
      case 0:
        return 0;
      case 1:
        return a;
      case 2:
        return b;
      case 3: {
        const mx = a > b ? a : b,
          mn = a < b ? a : b;
        return c >= mx ? mn : c <= mn ? mx : a + b - c;
      }
      case 4: {
        const g = a + b - c,
          m = (a + b + 1) >> 1;
        const v = (g + m + 1) >> 1;
        return v < 0 ? 0 : v > 255 ? 255 : v;
      }
      case 5:
        return (a + b + 1) >> 1;
      default: {
        const v = a + b - c;
        return v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
  };
  //
  //
  //
  function plane(P, R, w, h, f, ref, k, enc, q = 1, an = -1) {
    const T = ref ? new Uint8Array(w * h) : P;
    if (ref && enc) for (let i = 0; i < w * h; i++) T[i] = (P[i] - ((ref[i] * k) >> 4)) & 255;
    for (let y = 0, r = 0; y < h; y++, r += w) {
      for (let x = 0; x < w; x++) {
        const i = r + x;
        let p;
        if (y === 0) p = x ? T[i - 1] : 0;
        else if (x === 0) p = T[i - w];
        else {
          const a = T[i - 1],
            b = T[i - w],
            c = T[i - w - 1];
          if (f === 3) p = c >= (a > b ? a : b) ? (a < b ? a : b) : c <= (a < b ? a : b) ? (a > b ? a : b) : a + b - c;
          else if (f === 1) p = a;
          else if (f === 2) p = b;
          else if (f === 0) p = 0;
          else if (f === 5) p = (a + b + 1) >> 1;
          else if (f === 4) {
            const v = (a + b - c + ((a + b + 1) >> 1) + 1) >> 1;
            p = v < 0 ? 0 : v > 255 ? 255 : v;
          } else {
            const v = a + b - c;
            p = v < 0 ? 0 : v > 255 ? 255 : v;
          }
        }
        if (q === 1) {
          if (enc) R[i] = (T[i] - p) & 255;
          else T[i] = (R[i] + p) & 255;
        } else if (enc) {
          let d = T[i] - p,
            e = d >= 0 ? Math.floor((d + q * 0.5) / q) : -Math.floor((-d + q * 0.5) / q);
          if (e > 127) e = 127;
          if (e < -128) e = -128;
          let v = p + e * q;
          //
          if (T[i] === an && v !== an) {
            R[i] = 128;
            T[i] = an;
            continue;
          }
          if (e === -128) e = -127;
          v = p + e * q;
          if (v < 0) v = 0;
          else if (v > 255) v = 255;
          R[i] = e & 255;
          T[i] = v;
        } else {
          if (R[i] === 128) {
            T[i] = an;
            continue;
          }
          let v = p + (((R[i] + 128) & 255) - 128) * q;
          T[i] = v < 0 ? 0 : v > 255 ? 255 : v;
        }
      }
    }
    if (ref && (!enc || q > 1)) for (let i = 0; i < w * h; i++) P[i] = (T[i] + ((ref[i] * k) >> 4)) & 255;
  }
  //
  function split(raw, off, S) {
    const { w, h, c, m } = S,
      n = w * h,
      out = [];
    for (let q = 0; q < c; q++) {
      const P = new Uint8Array(n);
      if (m === 0) for (let i = 0, j = off + q; i < n; i++, j += c) P[i] = raw[j];
      else {
        P.set(raw.subarray(off + q * n, off + q * n + n));
        if (m === 2)
          for (let y = 0; y < h; y++) for (let x = 1, i = y * w + 1; x < w; x++, i++) P[i] = (P[i] + P[i - 1]) & 255;
      }
      out.push(P);
    }
    return out;
  }
  function join(raw, off, S, L) {
    const { w, h, c, m } = S,
      n = w * h;
    for (let q = 0; q < c; q++) {
      const P = L[q];
      if (m === 0) for (let i = 0, j = off + q; i < n; i++, j += c) raw[j] = P[i];
      else if (m === 1) raw.set(P, off + q * n);
      else
        for (let y = 0; y < h; y++) {
          let i = y * w,
            o = off + q * n + i;
          raw[o] = P[i];
          for (let x = 1; x < w; x++) {
            i++;
            o++;
            raw[o] = (P[i] - P[i - 1]) & 255;
          }
        }
    }
  }
  //
  const NC = 24;
  const ctxOf = (e) =>
    e === 0
      ? 0
      : e < 2
        ? 1
        : e < 3
          ? 2
          : e < 4
            ? 3
            : e < 6
              ? 4
              : e < 8
                ? 5
                : e < 11
                  ? 6
                  : e < 15
                    ? 7
                    : e < 20
                      ? 8
                      : e < 28
                        ? 9
                        : e < 40
                          ? 10
                          : e < 56
                            ? 11
                            : e < 80
                              ? 12
                              : e < 120
                                ? 13
                                : e < 180
                                  ? 14
                                  : 15;
  function coder(buf, enc) {
    let x1 = 0,
      x2 = 0xffffffff,
      x = 0,
      pos = 0,
      out = enc ? new Uint8Array(1 << 20) : null,
      n = 0;
    if (!enc) for (let i = 0; i < 4; i++) x = ((x << 8) | buf[pos++]) >>> 0;
    const M = new Uint16Array(NC * 64).fill(2048);
    const bit = (k, v) => {
      const p = M[k],
        xm = (x1 + ((x2 - x1) >>> 12) * p) >>> 0;
      if (!enc) v = x > xm ? 1 : 0;
      if (v) {
        x1 = (xm + 1) >>> 0;
        M[k] = p - (p >> 5);
      } else {
        x2 = xm;
        M[k] = p + ((4096 - p) >> 5);
      }
      while (((x1 ^ x2) & 0xff000000) === 0) {
        if (enc) {
          if (n === out.length) {
            const o = new Uint8Array(n * 2);
            o.set(out);
            out = o;
          }
          out[n++] = x2 >>> 24;
        } else x = ((x << 8) | (buf[pos++] || 0)) >>> 0;
        x1 = (x1 << 8) >>> 0;
        x2 = ((x2 << 8) | 255) >>> 0;
      }
      return v;
    };
    return {
      plane(R, w, h) {
        const A = new Uint8Array(w * h);
        for (let y = 0, i = 0; y < h; y++)
          for (let q = 0; q < w; q++, i++) {
            const l = q ? A[i - 1] : 0,
              u = y ? A[i - w] : l,
              ul = q && y ? A[i - w - 1] : u,
              ur = y && q < w - 1 ? A[i - w + 1] : u;
            let k = ctxOf(l + u + ((ul + ur) >> 1));
            if (k === 0 && q > 1 && (A[i - 2] || (y > 1 && A[i - 2 * w]))) k = 16;
            const o = k << 6;
            let v = 0,
              sg = 0;
            if (enc) {
              const r = R[i];
              sg = r > 128 ? 1 : 0;
              v = sg ? 256 - r : r;
            }
            if (!bit(o, v ? 1 : 0)) {
              R[i] = 0;
              continue;
            }
            sg = bit(o + 1, sg);
            const e0 = enc ? 31 - Math.clz32(v) : 0;
            let e = 0;
            while (e < 7 && bit(o + 2 + e, e < e0 ? 1 : 0)) e++;
            let m = 1;
            const mb = o + 10 + e * 4;
            for (let b = e - 1, t = 0; b >= 0; b--, t++) m = (m << 1) | bit(mb + (t < 3 ? t : 3), (v >> b) & 1);
            A[i] = m;
            if (!enc) R[i] = sg ? (256 - m) & 255 : m;
          }
      },
      end() {
        const o = new Uint8Array(n + 4);
        o.set(out.subarray(0, n));
        for (let i = 0; i < 4; i++) o[n + i] = (x1 >>> (24 - 8 * i)) & 255;
        return o;
      },
    };
  }
  const head = (u) => {
    const n = (u[0] | (u[1] << 8) | (u[2] << 16) | (u[3] << 24)) >>> 0;
    return { H: JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + n))), at: 4 + n };
  };
  //
  function f32(u, st, mode, enc) {
    const n = enc ? u.length : u.length >> 2,
      W = enc ? u : new Uint32Array(n),
      B = enc ? new Uint8Array(n * 4) : u;
    const ord = (v) => (v & 0x80000000 ? ~v >>> 0 : (v | 0x80000000) >>> 0),
      unord = (v) => (v & 0x80000000 ? (v & 0x7fffffff) >>> 0 : ~v >>> 0);
    let k = 0;
    for (let c = 0; c < st && c < n; c++) {
      let p = 0,
        q = 0;
      for (let i = c; i < n; i += st, k++) {
        if (enc) {
          const x = W[i];
          let v = x;
          if (mode === 1) v = (x ^ p) >>> 0;
          else if (mode >= 2) {
            const d =
              mode === 2 ? (x - p) | 0 : mode === 3 ? (ord(x) - ord(p)) | 0 : (ord(x) - (2 * ord(p) - ord(q))) | 0;
            v = ((d << 1) ^ (d >> 31)) >>> 0;
          }
          q = p;
          p = x;
          B[k] = v;
          B[n + k] = v >>> 8;
          B[2 * n + k] = v >>> 16;
          B[3 * n + k] = v >>> 24;
        } else {
          const v = (B[k] | (B[n + k] << 8) | (B[2 * n + k] << 16) | (B[3 * n + k] << 24)) >>> 0;
          let x = v;
          if (mode === 1) x = (v ^ p) >>> 0;
          else if (mode >= 2) {
            const d = (v >>> 1) ^ -(v & 1);
            x =
              mode === 2
                ? (p + d) >>> 0
                : mode === 3
                  ? unord((ord(p) + d) >>> 0)
                  : unord((2 * ord(p) - ord(q) + d) >>> 0);
          }
          q = p;
          W[i] = p = x;
        }
      }
    }
    return enc ? B : new Uint8Array(W.buffer);
  }
  function decode(u) {
    const { H, at } = head(u);
    const raw = new Uint8Array(H.n);
    let off = 0,
      p = at;
    const rc = H.rc ? coder(u.subarray(at), false) : null;
    for (const S of H.s) {
      if (S.raw) {
        raw.set(u.subarray(p, p + S.raw), off);
        p += S.raw;
        off += S.raw;
        continue;
      }
      if (S.f32) {
        const L4 = S.f32 * 4;
        raw.set(f32(u.subarray(p, p + L4), S.st, S.mode, false), off);
        p += L4;
        off += L4;
        continue;
      }
      const n = S.w * S.h,
        L = [];
      for (let q = 0; q < S.c; q++) {
        const e = S.p[q],
          P = new Uint8Array(n);
        if (e[0] === 9) P.fill(e[1]);
        else if (e[0] === 8) P.set(L[e[1]]);
        else {
          let R;
          if (rc) {
            R = new Uint8Array(n);
            rc.plane(R, S.w, S.h);
          } else {
            R = u.subarray(p, p + n);
            p += n;
          }
          plane(P, R, S.w, S.h, e[0], e.length > 1 && e[2] ? L[e[1]] : null, e[2] || 0, false, e[3] || 1, e[4] ?? 0);
        }
        L.push(P);
      }
      join(raw, off, S, L);
      off += n * S.c;
    }
    return raw;
  }
  return { plane, split, join, decode, head, coder, f32 };
}
const __trim = trimCodec();
// </trim>
export const untransform = (r, t) =>
  t === 4 ? __trim.decode(r) : t === 1 ? unx(r) : t === 2 ? unmed(r) : t === 3 ? un16(r) : r;
export async function unz(b) {
  if (b[4] === 5) return __trim.decode(b.subarray(9));
  const r = new Uint8Array(
    await new Response(new Blob([b.subarray(9)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  );
  return untransform(r, b[4]);
}

// ---- snapshot
const T = {
  Uint8Array,
  Int8Array,
  Uint16Array,
  Int16Array,
  Uint32Array,
  Int32Array,
  Float32Array,
  Float64Array,
  Uint8ClampedArray,
};
const U = [null, Uint8Array, Uint16Array, null, Uint32Array];
const unz32 = (z) => (z >>> 1) ^ -(z & 1);
function undelta(u, st, mode) {
  const n = u.length;
  if (mode === 0) {
    for (let i = st; i < n; i++) u[i] ^= u[i - st];
  } else if (mode === 1) for (let i = 0; i < n; i++) u[i] = unz32(u[i]) + (i >= st ? u[i - st] : 0);
  else {
    let h = 0;
    for (let i = 0; i < n; i++) {
      const v = h - u[i];
      u[i] = v;
      if (v >= h) h = v + 1;
    }
  }
}
function planes(w, n, s, o) {
  if (s === 1) o.set(w.subarray(0, n));
  else for (let k = 0; k < s; k++) for (let i = 0, j = k, q = k * n; i < n; i++, j += s) o[j] = w[q + i];
}
function array(C, v, buf, hl, ids) {
  const s = C.BYTES_PER_ELEMENT,
    n = v.n,
    a = new C(n),
    o = new Uint8Array(a.buffer);
  if (v.k !== undefined) {
    //
    const k = v.k,
      m = new Uint8Array(buf, hl + v.o, Math.ceil(n / 8)),
      t = new U[s](k),
      u = new U[s](a.buffer);
    planes(new Uint8Array(buf, hl + v.o + m.length, k * s), k, s, new Uint8Array(t.buffer));
    if (v.d) undelta(t, v.d, v.m);
    for (let i = 0, j = 0; i < n; i++) if (m[i >> 3] & (1 << (i & 7))) u[i] = t[j++];
    return a;
  }
  planes(new Uint8Array(buf, hl + v.o, n * s), n, s, o);
  const u = s === 8 ? null : new U[s](a.buffer);
  if (v.d) undelta(u, v.d, v.m);
  if (v.b !== undefined) {
    const q = ids[v.b],
      r = new U[s](q.buffer, q.byteOffset, n);
    for (let i = 0; i < n; i++) u[i] = unz32(u[i]) + r[i];
  }
  return a;
}
export function unpack(buf) {
  const hl0 = new DataView(buf).getUint32(0, true),
    hl = Math.ceil((hl0 + 4) / 8) * 8,
    ids = [];
  const dec = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if (v.$r !== undefined) return ids[v.$r];
    if (v.$u) return undefined;
    if (v.$f) return Number(v.$f);
    const id = v.$i;
    if (v.$t) {
      const C = T[v.$t];
      if (v.$c !== undefined) {
        const q = ids[v.$c];
        return (ids[id] = new C(q.buffer.slice(q.byteOffset, q.byteOffset + q.byteLength)));
      }
      if (!v.z) return (ids[id] = new C(buf, hl + v.o, v.n));
      return (ids[id] = array(C, v, buf, hl, ids));
    }
    if (v.$a) {
      const a = (ids[id] = v.$a);
      for (let i = 0; i < a.length; i++) if (a[i] !== null && typeof a[i] === 'object') a[i] = dec(a[i]);
      return a;
    }
    if (v.$m) {
      const m = (ids[id] = new Map());
      for (const e of v.$m) m.set(dec(e[0]), dec(e[1]));
      return m;
    }
    if (v.$s) {
      const m = (ids[id] = new Set());
      for (const e of v.$s) m.add(dec(e));
      return m;
    }
    let o = v;
    if (v.$n) {
      o = Object.create(null);
      for (const k in v) if (k !== '$n') o[k] = v[k];
    }
    ids[id] = o;
    delete o.$i;
    for (const k in o) {
      const x = o[k];
      if (x !== null && typeof x === 'object') o[k] = dec(x);
    }
    return o;
  };
  return dec(JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl0))));
}
