export const DEFAULTS = {};
const isO = (x) => x && typeof x === 'object' && !Array.isArray(x);
const under = (d, c) => {
  if (c === undefined) return d;
  if (!isO(d) || !isO(c)) return c;
  const o = { ...d };
  for (const k in c) o[k] = under(d[k], c[k]);
  return o;
};
globalThis.__cfg = under(DEFAULTS, globalThis.__cfg || {});
