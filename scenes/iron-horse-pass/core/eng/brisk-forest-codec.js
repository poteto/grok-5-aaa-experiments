//
const TA = [
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
];
const te = new TextEncoder(),
  td = new TextDecoder();
const F = new Float64Array(1),
  U = new Uint32Array(F.buffer);
const plain = (v) => {
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
//
const extra = (v, names, strict) => {
  if (strict) {
    const n = v.length;
    let c = 0;
    for (const k in v) if (c++ >= n && !names?.includes(k)) throw new Error('named property ' + k + ' on a list');
  }
  if (!names) return null;
  const k = names.filter((x) => Object.hasOwn(v, x));
  return k.length ? k : null;
};

export function encode(root, names, strict) {
  let b = new Uint8Array(1 << 16),
    n = 0;
  const blobs = [];
  let bl = 0;
  const need = (k) => {
    if (n + k > b.length) {
      const c = new Uint8Array(Math.max(b.length * 2, n + k));
      c.set(b.subarray(0, n));
      b = c;
    }
  };
  const u8 = (v) => {
    need(1);
    b[n++] = v;
  };
  const vi = (v) => {
    need(8);
    while (v > 127) {
      b[n++] = (v % 128) | 128;
      v = Math.floor(v / 128);
    }
    b[n++] = v;
  };
  const str = (s) => {
    const e = te.encode(s);
    vi(e.length);
    need(e.length);
    b.set(e, n);
    n += e.length;
  };
  const S = new Map(),
    R = new Map();
  const sym = (s) => {
    let i = S.get(s);
    if (i === undefined) {
      i = S.size;
      S.set(s, i);
      vi(0);
      str(s);
    } else vi(i + 1);
  };
  const props = (v, ks) => {
    vi(ks.length);
    for (const k of ks) {
      sym(k);
      w(v[k]);
    }
  };
  const w = (v) => {
    switch (typeof v) {
      case 'undefined':
        return u8(0);
      case 'boolean':
        return u8(v ? 3 : 2);
      case 'number':
        if (Number.isInteger(v) && Math.abs(v) < 2 ** 30 && !Object.is(v, -0)) {
          u8(4);
          return vi(v < 0 ? -2 * v - 1 : 2 * v);
        }
        u8(5);
        F[0] = v;
        need(8);
        for (let i = 0; i < 8; i++) b[n++] = (U[i >> 2] >>> ((i & 3) * 8)) & 255;
        return;
      case 'string':
        u8(6);
        return sym(v);
      case 'object':
        break;
      default:
        throw new Error('cannot store ' + typeof v);
    }
    if (v === null) return u8(1);
    const r = R.get(v);
    if (r !== undefined) {
      u8(7);
      return vi(r);
    }
    R.set(v, R.size);
    if (Array.isArray(v)) {
      const x = extra(v, names, strict);
      u8(x ? 9 : 8);
      vi(v.length);
      for (let i = 0; i < v.length; i++) w(v[i]);
      if (x) props(v, x);
      return;
    }
    if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) {
      const ab = v instanceof ArrayBuffer,
        t = ab ? 99 : TA.indexOf(v.constructor);
      if (t < 0) throw new Error('cannot store view');
      if (strict && !ab && v.byteLength !== v.buffer.byteLength) throw new Error('a view of part of a buffer');
      const x = ab ? null : extra(v, names, strict);
      u8(x ? 11 : 10);
      u8(t);
      vi(v.byteLength);
      blobs.push(ab ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
      bl += v.byteLength;
      if (x) props(v, x);
      return;
    }
    if (v instanceof Map) {
      u8(12);
      vi(v.size);
      for (const [k, x] of v) {
        w(k);
        w(x);
      }
      return;
    }
    if (v instanceof Set) {
      u8(13);
      vi(v.size);
      for (const x of v) w(x);
      return;
    }
    if (!plain(v)) throw new Error('cannot store ' + (v.constructor?.name || 'object'));
    u8(14);
    props(v, Object.keys(v));
  };
  w(root);
  const out = new Uint8Array(4 + n + bl);
  new DataView(out.buffer).setUint32(0, n, true);
  out.set(b.subarray(0, n), 4);
  let o = 4 + n;
  for (const x of blobs) {
    out.set(x, o);
    o += x.length;
  }
  return out;
}

export function decode(a) {
  const len = new DataView(a.buffer, a.byteOffset, a.byteLength).getUint32(0, true),
    b = a.subarray(4, 4 + len);
  let n = 0,
    bo = 4 + len;
  const vi = () => {
    let v = 0,
      m = 1,
      c;
    do {
      c = b[n++];
      v += (c & 127) * m;
      m *= 128;
    } while (c & 128);
    return v;
  };
  const S = [],
    R = [];
  const sym = () => {
    const i = vi();
    if (i) return S[i - 1];
    const l = vi(),
      s = td.decode(b.subarray(n, n + l));
    n += l;
    S.push(s);
    return s;
  };
  const props = (o) => {
    for (let k = vi(); k > 0; k--) {
      const s = sym();
      o[s] = r();
    }
    return o;
  };
  const keep = (o) => (R.push(o), o);
  const r = () => {
    const t = b[n++];
    switch (t) {
      case 0:
        return undefined;
      case 1:
        return null;
      case 2:
        return false;
      case 3:
        return true;
      case 4: {
        const v = vi();
        return v % 2 ? -(v + 1) / 2 : v / 2;
      }
      case 5:
        for (let i = 0; i < 2; i++) {
          U[i] = (b[n] | (b[n + 1] << 8) | (b[n + 2] << 16) | (b[n + 3] << 24)) >>> 0;
          n += 4;
        }
        return F[0];
      case 6:
        return sym();
      case 7:
        return R[vi()];
      case 8:
      case 9: {
        const l = vi(),
          o = keep(new Array(l));
        for (let i = 0; i < l; i++) o[i] = r();
        return t === 9 ? props(o) : o;
      }
      case 10:
      case 11: {
        const k = b[n++],
          l = vi(),
          ab = a.buffer.slice(a.byteOffset + bo, a.byteOffset + bo + l);
        bo += l;
        const o = keep(k === 99 ? ab : new TA[k](ab));
        return t === 11 ? props(o) : o;
      }
      case 12: {
        const o = keep(new Map());
        for (let k = vi(); k > 0; k--) {
          const x = r();
          o.set(x, r());
        }
        return o;
      }
      case 13: {
        const o = keep(new Set());
        for (let k = vi(); k > 0; k--) o.add(r());
        return o;
      }
      case 14:
        return props(keep({}));
    }
    throw new Error('bad data');
  };
  return r();
}

//
export function hasher(lax) {
  let h1 = 0x811c9dc5 | 0,
    h2 = 0x2545f491 | 0;
  const w = (x) => {
    h1 = Math.imul(h1 ^ x, 0x01000193);
    h1 ^= h1 >>> 15;
    h2 = Math.imul((h2 + x) | 0, 0x85ebca6b);
    h2 = (h2 << 13) | (h2 >>> 19);
  };
  const bytes = (buf, off, len) => {
    w(len);
    let i = 0;
    if (!(off & 3)) {
      const u = new Uint32Array(buf, off, len >> 2);
      for (let k = 0; k < u.length; k++) w(u[k]);
      i = (len >> 2) << 2;
    }
    if (i < len) {
      const u = new Uint8Array(buf, off, len);
      for (; i < len; i++) w(u[i]);
    }
  };
  const seen = new Set();
  const H = {
    w,
    num(v) {
      F[0] = v;
      w(U[0]);
      w(U[1]);
      return H;
    },
    str(s) {
      w(s.length);
      for (let i = 0; i < s.length; i++) w(s.charCodeAt(i));
      return H;
    },
    any(v) {
      switch (typeof v) {
        case 'number':
          w(1);
          return H.num(v);
        case 'string':
          w(2);
          return H.str(v);
        case 'boolean':
          w(v ? 3 : 4);
          return H;
        case 'undefined':
          w(5);
          return H;
        case 'object':
          break;
        default:
          if (lax) {
            w(6);
            return H;
          }
          throw new Error('cannot hash ' + typeof v);
      }
      if (v === null) {
        w(7);
        return H;
      }
      if (ArrayBuffer.isView(v)) {
        w(8);
        bytes(v.buffer, v.byteOffset, v.byteLength);
        return H;
      }
      if (v instanceof ArrayBuffer) {
        w(9);
        bytes(v, 0, v.byteLength);
        return H;
      }
      if (seen.has(v)) {
        w(10);
        return H;
      }
      seen.add(v);
      if (Array.isArray(v)) {
        w(11);
        w(v.length);
        for (let i = 0; i < v.length; i++) H.any(v[i]);
        return H;
      }
      if (v instanceof Map) {
        w(12);
        for (const [k, x] of v) {
          H.any(k);
          H.any(x);
        }
        return H;
      }
      if (v instanceof Set) {
        w(13);
        for (const x of v) H.any(x);
        return H;
      }
      if (!lax && !plain(v)) throw new Error('cannot hash ' + (v.constructor?.name || 'object'));
      w(14);
      for (const k in v) {
        H.str(k);
        H.any(v[k]);
      }
      return H;
    },
    hex: () => (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'),
  };
  return H;
}
export const hashOf = (v, lax) => hasher(lax).any(v).hex();
