import { MEMO } from './memo-data.js';
const G = globalThis,
  rec = G.__memoRec || null;
const st = (G.__distill ||= { hit: 0, miss: 0, ms: {} });
export function hash(s) {
  let a = 0x811c9dc5,
    b = 5381,
    c = 0x9747b28c;
  for (let i = 0; i < s.length; i++) {
    const x = s.charCodeAt(i);
    a = Math.imul(a ^ x, 16777619);
    b = (Math.imul(b, 33) + x) | 0;
    c = Math.imul(c ^ x, 0x5bd1e995);
    c ^= c >>> 15;
  }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + (c >>> 0).toString(36) + '.' + s.length;
}
const words = (v) => {
  const u = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  let s = '';
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
  return s;
};
export function key(v, d = 0) {
  if (v === null || v === undefined || typeof v !== 'object')
    return typeof v === 'function' ? 'f' : typeof v === 'string' ? 's' + v.length + ':' + v : String(v);
  if (d > 12) return '…';
  if (ArrayBuffer.isView(v)) return v.constructor.name + words(v);
  if (Array.isArray(v)) return '[' + v.map((x) => key(x, d + 1)).join(',') + ']';
  if (v instanceof Map) return 'M' + key([...v], d + 1);
  if (v instanceof Set) return 'S' + key([...v], d + 1);
  return (
    '{' +
    Object.keys(v)
      .map((k) => k + ':' + key(v[k], d + 1))
      .join(',') +
    '}'
  );
}
const enc = (v) => {
  if (v === undefined) return { $u: 1 };
  if (v === null || typeof v !== 'object') {
    if (typeof v === 'function') throw new Error('fn');
    return v;
  }
  if (ArrayBuffer.isView(v)) return { $t: v.constructor.name, a: Array.from(v) };
  if (Array.isArray(v)) {
    const o = v.map(enc);
    return o;
  }
  if (v instanceof Set) return { $s: [...v].map(enc) };
  if (v instanceof Map) return { $m: [...v].map(enc) };
  const o = {};
  for (const k in v) o[k] = enc(v[k]);
  return o;
};
const dec = (v) => {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(dec);
  if (v.$u) return undefined;
  if (v.$t) return G[v.$t].from(v.a);
  if (v.$s) return new Set(v.$s.map(dec));
  if (v.$m) return new Map(v.$m.map(dec));
  if (v.$c !== undefined) return MEMO.codes[v.$c];
  const o = {};
  for (const k in v) o[k] = dec(v[k]);
  return o;
};
export function memo(name, inputs, fn) {
  const k = name + ':' + hash(key(inputs));
  if (!rec && MEMO && Object.hasOwn(MEMO.t, k)) {
    st.hit++;
    return dec(MEMO.t[k]);
  }
  const t0 = performance.now();
  const r = fn();
  const ms = performance.now() - t0;
  st.miss++;
  st.ms[name] = Math.round((st.ms[name] || 0) + ms);
  if (rec)
    try {
      rec[k] = enc(r);
    } catch (e) {
      console.warn('memo ' + name + ' ' + e);
    }
  return r;
}
