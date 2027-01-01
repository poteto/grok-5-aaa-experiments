export const DEG = Math.PI / 180;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export const v3 = (v, d = null) =>
  v && v.length >= 3 ? [+v[0], +v[1], +v[2]] : v && v.x !== undefined ? [+v.x, +v.y, +v.z] : d;
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const totalExposure = (f) => (f.exposure > 0 ? f.exposure : 1) * ((f.cam && f.cam.exposure) || 1);
export const isDebug = (e) => {
  const d = e.settings && e.settings.debugView;
  return !!d && d !== 'final';
};
export const tanHalf = (c) => (c.proj ? 1 / c.proj[5] : Math.tan((c.fovY || 30) * DEG * 0.5));
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function bindWith(e, p, name, tex, sampler) {
  if (e.dry) return;
  const u = p.uniforms.get(name);
  if (!u || !tex) return;
  e.state.bindTexture(u.unit, e.gl.TEXTURE_2D, tex.handle || tex, sampler || null);
}
export const target = (e, name, w, h, format = 'rgba16f', filter = 'linear') =>
  e.createTarget({
    name,
    width: Math.max(1, Math.ceil(w)),
    height: Math.max(1, Math.ceil(h)),
    colors: [{ format, filter, wrap: 'clamp' }],
  });
