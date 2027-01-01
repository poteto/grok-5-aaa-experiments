import { PARTS } from './parts.js';
export { PARTS };
export const each = (k, fn) => {
  for (const p of PARTS)
    if (p[k] !== undefined) {
      try {
        fn(p[k], p);
      } catch (e) {
        console.error(`[force ${p.name}.${k}] ${e?.stack || e}`);
      }
    }
};
export const fold = (k, v, ...a) => {
  each(k, (f) => {
    const r = f(v, ...a);
    if (r !== undefined && r !== null) v = r;
  });
  return v;
};
export async function afold(k, v, ...a) {
  for (const p of PARTS)
    if (p[k]) {
      try {
        const r = await p[k](v, ...a);
        if (r !== undefined && r !== null) v = r;
      } catch (e) {
        console.error(`[force ${p.name}.${k}] ${e?.stack || e}`);
      }
    }
  return v;
}
export const last = (k) => {
  let v;
  for (const p of PARTS) if (p[k] !== undefined) v = p[k];
  return v;
};
export function merge(dst, src) {
  for (const k in src) {
    const v = src[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && dst[k] && typeof dst[k] === 'object')
      dst[k] = { ...dst[k], ...v };
    else dst[k] = v;
  }
  return dst;
}
export const merged = (k) => {
  const o = {};
  each(k, (v) => merge(o, v));
  return o;
};
