export const DEFAULTS = { prod: { shortShutter: 1 }, join: { gutterDrips: 1 } };
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const merge = (a, b) => {
  const o = { ...a };
  for (const k in b) o[k] = isObj(a[k]) && isObj(b[k]) ? merge(a[k], b[k]) : b[k];
  return o;
};
export function apply(S) {
  const o = S && S.opts;
  if (!o || !S.layout || o.__natural) return;
  Object.defineProperty(o, '__natural', { value: 1 });
  for (const k in DEFAULTS)
    o[k] =
      o[k] === undefined
        ? isObj(DEFAULTS[k])
          ? merge(DEFAULTS[k], {})
          : DEFAULTS[k]
        : isObj(o[k]) && isObj(DEFAULTS[k])
          ? merge(DEFAULTS[k], o[k])
          : o[k];
}
