export const D2R = Math.PI / 180;
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const mad = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => mul(a, 1 / (len(a) || 1));
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const rot = (v, ax, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return mad(mad(mul(v, c), cross(ax, v), s), ax, dot(ax, v) * (1 - c));
};
export const perp = (v, ax) => {
  const p = mad(v, ax, -dot(v, ax));
  return len(p) > 1e-5 ? norm(p) : norm(cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
};
export const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
export const merge = (a, b) => {
  const o = { ...a };
  for (const k in b || {}) {
    if (b[k] === undefined) continue;
    o[k] = isObj(b[k]) && isObj(a[k]) ? merge(a[k], b[k]) : b[k];
  }
  return o;
};
export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export const camBasis = (c) => {
  const f = norm(sub(c.target, c.position)),
    r = norm(cross(f, c.up || [0, 1, 0]));
  return { f, r, u: cross(r, f), ty: Math.tan(((c.fovY || 40) * D2R) / 2), p: Array.from(c.position) };
};
