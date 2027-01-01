export function same(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (ArrayBuffer.isView(a)) {
    if (a.constructor !== b.constructor || a.length !== b.length) return false;
    if (a.BYTES_PER_ELEMENT === 4 && !((a.byteOffset | b.byteOffset) & 3)) {
      a = new Uint32Array(a.buffer, a.byteOffset, a.length);
      b = new Uint32Array(b.buffer, b.byteOffset, b.length);
      for (let i = 0, n = a.length; i < n; i++) if (a[i] !== b[i]) return false;
      return true;
    }
    for (let i = 0, n = a.length; i < n; i++) if (a[i] !== b[i] && !(a[i] !== a[i] && b[i] !== b[i])) return false;
    return true;
  }
  if (ArrayBuffer.isView(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false;
    return true;
  }
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) if (!same(a[k], b[k])) return false;
  return true;
}
