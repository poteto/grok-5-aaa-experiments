//
//
//
const DEF = { alt: 'duller', formStrength: 1.5 },
  KEY = Symbol.for('outside.defaults');
const fill = (c) => {
  if (c === undefined || c === null) c = {};
  if (typeof c === 'object')
    for (const k in DEF)
      if (c[k] === undefined) {
        if (Object.isExtensible(c)) c[k] = DEF[k];
        else c = { ...c, [k]: DEF[k] };
      }
  return c;
};
if (!globalThis[KEY]) {
  globalThis[KEY] = true;
  let cur = fill(globalThis.__cfg);
  try {
    Object.defineProperty(globalThis, '__cfg', {
      configurable: true,
      enumerable: true,
      get: () => fill(cur),
      set(v) {
        cur = fill(v);
      },
    });
  } catch {
    globalThis.__cfg = cur;
  }
}
