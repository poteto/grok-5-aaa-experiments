export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const num = (x, d) => (Number.isFinite(x) ? x : d);
export const isVec = (v, n = 3) =>
  v != null && v.length >= n && Array.from({ length: n }, (_, i) => v[i]).every(Number.isFinite);
export const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export function rotate([x, y, z, w], v) {
  const tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
export function apply(pose, v) {
  const r = rotate(pose.quaternion, v),
    p = pose.position;
  return [p[0] + r[0], p[1] + r[1], p[2] + r[2]];
}

/*                                                               */
export function curve(c, t, d = 0) {
  if (typeof c === 'number') return c;
  if (!c || !c.length) return d;
  if (t <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++)
    if (t <= c[i][0]) {
      const a = c[i - 1],
        b = c[i];
      return a[1] + ((b[1] - a[1]) * (t - a[0])) / Math.max(1e-9, b[0] - a[0]);
    }
  return c[c.length - 1][1];
}
export const window_ = (w, r = 0.3) => [
  [w[0] - r, 0],
  [w[0], 1],
  [w[1], 1],
  [w[1] + r, 0],
];

/*                                                                                      */
export function clone(o, depth = 0) {
  if (o === null || typeof o !== 'object' || ArrayBuffer.isView(o) || depth > 40) return o;
  if (Array.isArray(o)) {
    const n = o.length,
      a = new Array(n);
    for (let i = 0; i < n; i++) a[i] = clone(o[i], depth + 1);
    return a;
  }
  const r = {};
  for (const k in o) {
    const v = o[k];
    if (typeof v !== 'function' && v !== undefined) r[k] = clone(v, depth + 1);
  }
  return r;
}
export const rng = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
