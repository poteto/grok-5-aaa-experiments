//
//
//
import { hasher, hashOf } from './brisk-forest-codec.js';

export function bigHash(H, v) {
  const buf = v.buffer,
    off = v.byteOffset,
    len = v.byteLength;
  let u;
  if (off & 3) u = new Uint32Array(new Uint8Array(buf, off, len & ~3).slice().buffer);
  else u = new Uint32Array(buf, off, len >> 2);
  let a = 0x811c9dc5 | 0,
    b = 0x2545f491 | 0,
    c = 0x9e3779b9 | 0,
    d = 0x7f4a7c15 | 0;
  const n = u.length & ~3;
  for (let i = 0; i < n; i += 4) {
    a = Math.imul(a ^ u[i], 0x01000193);
    b = Math.imul(b ^ u[i + 1], 0x85ebca6b);
    c = Math.imul(c ^ u[i + 2], 0xc2b2ae35);
    d = Math.imul(d ^ u[i + 3], 0x27d4eb2f);
    a ^= a >>> 15;
    b ^= b >>> 13;
    c ^= c >>> 16;
    d ^= d >>> 15;
  }
  for (let i = n; i < u.length; i++) {
    a = Math.imul(a ^ u[i], 0x01000193);
    a ^= a >>> 15;
  }
  H.w(len);
  H.w(a);
  H.w(b);
  H.w(c);
  H.w(d);
}
const NOISE = /^(ms|.*Ms|.*_ms|stats|time|took)$/;
const plain = (v) => {
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
export const kindOf = (v) =>
  v === undefined ? 'u' : v === null ? 'n' : typeof v === 'function' ? 'f' : typeof v === 'object' ? 'o' : 'v';

/*                                                                       */
export function dataHash(H, v, depth = 4, seen = new Set()) {
  if (v === null || typeof v !== 'object') {
    if (typeof v === 'function') H.w(77);
    else if (typeof v === 'symbol' || typeof v === 'bigint') H.str(String(v));
    else H.any(v);
    return H;
  }
  if (ArrayBuffer.isView(v)) {
    bigHash(H, v);
    return H;
  }
  if (v instanceof ArrayBuffer) {
    bigHash(H, new Uint8Array(v));
    return H;
  }
  if (seen.has(v) || depth < 0) {
    H.w(78);
    return H;
  }
  seen.add(v);
  if (Array.isArray(v)) {
    H.w(v.length);
    const st = v.length > 20000 ? Math.ceil(v.length / 20000) : 1;
    for (let i = 0; i < v.length; i += st) dataHash(H, v[i], depth - 1, seen);
  } else if (v instanceof Map || v instanceof Set) {
    H.w(v.size);
    let i = 0;
    for (const e of v) {
      if (i++ > 5000) break;
      dataHash(H, e, depth - 1, seen);
    }
  } else if (plain(v) || Object.prototype.toString.call(v) === '[object Module]') {
    for (const k of Object.keys(v)) {
      if (NOISE.test(k)) continue;
      H.str(k);
      dataHash(H, v[k], depth - 1, seen);
    }
  } else H.w(79);
  seen.delete(v);
  return H;
}
export const reach = (root, p) => {
  let o = root,
    self = null;
  for (const k of p) {
    if (o == null) return [undefined, null];
    self = o;
    o = o[k];
  }
  return [o, self];
};

/*                                            */
export function landHash(H, grids, keys) {
  if (!Array.isArray(grids)) {
    H.w(0);
    return;
  }
  for (const g of grids) {
    H.any(g?.n);
    H.any(g?.half);
    for (const k of keys) {
      let v = k === 'heights' ? g.baseH || g.heights : g[k];
      H.str(k);
      if (v && typeof v === 'object' && !ArrayBuffer.isView(v)) {
        for (const q of Object.keys(v)) {
          const x = v[q];
          if (ArrayBuffer.isView(x)) bigHash(H, x);
          else if (typeof x === 'number') H.num(x);
        }
      } else if (ArrayBuffer.isView(v)) bigHash(H, v);
      else H.any(typeof v === 'object' ? null : v);
    }
  }
}

export function ask(f, self, args) {
  try {
    return f.apply(
      self,
      args.map((a) => (a && typeof a === 'object' ? { ...a } : a)),
    );
  } catch {
    return '!';
  }
}
export function answer(H, r) {
  if (typeof r === 'number') {
    H.num(r);
    return;
  }
  if (r && typeof r === 'object' && !Array.isArray(r) && !ArrayBuffer.isView(r)) {
    for (const k in r) {
      const x = r[k];
      if (typeof x === 'number') H.num(x);
      else if (typeof x !== 'object' && typeof x !== 'function') H.any(x);
    }
    return;
  }
  dataHash(H, r, 2);
}

/*                                                                                                                                  */
export async function check(K, roots, extra) {
  for (const [k, d, v] of K.params) {
    const c = roots.c;
    if (!Object.is(c.param ? c.param(k, d) : d, v)) return 'setting ' + k;
  }
  for (const [k, h] of Object.entries(K.fixed)) if (extra[k] === undefined || fixedHash(extra[k]) !== h) return k;
  for (const [r, p, kind, h] of K.reads) {
    const [v] = reach(roots[r], p);
    if (kindOf(v) !== kind) return p.join('.');
    if (h !== undefined && fixedHash(v) !== h) return p.join('.');
  }
  {
    const H = hasher(true);
    landHash(H, roots.c.terrain?.grids, K.land);
    if (H.hex() !== K.landHash) return 'land';
  }
  for (const [r, p, calls, h] of K.asks) {
    const [f, self] = reach(roots[r], p);
    if (typeof f !== 'function') return p.join('.');
    if (askHash(f, self, calls) !== h) return p.join('.');
  }
  for (const [n, h] of K.assets) if ((await assetHash(roots.c, n)) !== h) return n;
  return '';
}
export const fixedHash = (v) => dataHash(hasher(true), v).hex();
export function askHash(f, self, calls) {
  const H = hasher(true);
  for (const a of calls) answer(H, ask(f, self, a));
  return H.hex();
}
export async function assetHash(ctx, n) {
  try {
    const b = await ctx.loadAsset(n, true);
    if (!b) return '';
    const H = hasher(true);
    bigHash(H, b instanceof ArrayBuffer ? new Uint8Array(b) : b);
    return H.hex();
  } catch {
    return '';
  }
}

//
export function fileHash(buf) {
  const u = new Uint8Array(buf);
  let marked = false;
  for (let i = 0; i + 4 < u.length; i++)
    if (u[i] === 47 && u[i + 1] === 42 && u[i + 2] === 98 && u[i + 3] === 107 && u[i + 4] === 58) {
      marked = true;
      break;
    }
  if (!marked) return hashOf(buf);
  const s = new TextDecoder()
    .decode(u)
    .replace(/\/\*bk:([^*]*)\*\/[\s\S]*?\/\*kb\*\//g, (_, w) => decodeURIComponent(w));
  return hashOf(new TextEncoder().encode(s).buffer);
}
