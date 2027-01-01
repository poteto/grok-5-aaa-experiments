//
export function print(v) {
  let h = 2166136261,
    g = 5381;
  const add = (x) => {
    h = Math.imul(h ^ x, 16777619);
    g = (Math.imul(g, 33) + x) | 0;
  };
  const str = (s) => {
    for (let i = 0; i < s.length; i++) add(s.charCodeAt(i));
    add(7);
  };
  const f = new Float64Array(1),
    u = new Uint32Array(f.buffer),
    seen = new Map();
  const walk = (x) => {
    if (x === null) {
      add(1);
      return;
    }
    const t = typeof x;
    if (t === 'undefined') {
      add(2);
      return;
    }
    if (t === 'number') {
      f[0] = x;
      add(u[0]);
      add(u[1]);
      return;
    }
    if (t === 'string') {
      str(x);
      return;
    }
    if (t === 'boolean') {
      add(x ? 3 : 4);
      return;
    }
    if (t !== 'object') {
      add(5);
      return;
    }
    if (seen.has(x)) {
      add(6);
      add(seen.get(x));
      return;
    }
    seen.set(x, seen.size);
    if (ArrayBuffer.isView(x)) {
      str(x.constructor.name);
      add(x.length);
      const b = new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
      if (x.byteOffset % 4 === 0) {
        const w = new Uint32Array(x.buffer, x.byteOffset, x.byteLength >> 2);
        for (let i = 0; i < w.length; i++) add(w[i]);
        for (let i = w.length * 4; i < b.length; i++) add(b[i]);
      } else for (let i = 0; i < b.length; i++) add(b[i]);
      return;
    }
    if (Array.isArray(x)) {
      add(x.length);
      for (let i = 0; i < x.length; i++) walk(x[i]);
      return;
    }
    if (x instanceof Map) {
      add(x.size);
      for (const [k, y] of x) {
        walk(k);
        walk(y);
      }
      return;
    }
    if (x instanceof Set) {
      add(x.size);
      for (const y of x) walk(y);
      return;
    }
    const ks = Object.keys(x).sort();
    for (const k of ks) {
      if (k === 'ms' || k === 'acc') continue;
      str(k);
      walk(x[k]);
    }
  };
  walk(v);
  return (h >>> 0).toString(36) + '.' + (g >>> 0).toString(36);
}
/*                                      */
export function plain(v, seen = new Set(), d = 0) {
  if (v === null || v === undefined) return true;
  const t = typeof v;
  if (t === 'number' || t === 'string' || t === 'boolean') return true;
  if (t !== 'object' || d > 40) return false;
  if (seen.has(v)) return true;
  seen.add(v);
  if (ArrayBuffer.isView(v)) return true;
  if (Array.isArray(v)) {
    if (Object.keys(v).length > v.length) return false;
    for (let i = 0; i < v.length; i++) if (!plain(v[i], seen, d + 1)) return false;
    return true;
  }
  if (v instanceof Map) {
    for (const [k, y] of v) if (!plain(k, seen, d + 1) || !plain(y, seen, d + 1)) return false;
    return true;
  }
  if (v instanceof Set) {
    for (const y of v) if (!plain(y, seen, d + 1)) return false;
    return true;
  }
  const p = Object.getPrototypeOf(v);
  if (p !== Object.prototype && p !== null) return false;
  if (Object.getOwnPropertySymbols(v).length || Object.getOwnPropertyNames(v).length !== Object.keys(v).length)
    return false;
  for (const k in v) {
    if (Object.getOwnPropertyDescriptor(v, k).get || !plain(v[k], seen, d + 1)) return false;
  }
  return true;
}
