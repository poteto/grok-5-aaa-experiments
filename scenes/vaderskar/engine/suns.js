const RAD = Math.PI / 180;
const unit = (d) => {
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  return [d[0] / l, d[1] / l, d[2] / l];
};
export const sunAngle = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) / RAD;
export const MAX_SUNS = 6,
  MERGE_DEG = 4;

const fromAngles = (az, el) => {
  const a = az * RAD,
    e = el * RAD;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
};
const pick = (s, ...k) => {
  for (const n of k) if (s[n] !== undefined && s[n] !== null) return +s[n];
  return undefined;
};

export function sunDir(s) {
  if (s == null) return null;
  if (typeof s === 'string') {
    if (!s.trim()) return null;
    s = s.split(',').map(Number);
  }
  let d = null;
  if (Array.isArray(s) || ArrayBuffer.isView(s)) {
    d = Array.from(s, Number);
    d = d.length === 2 ? fromAngles(d[0], d[1]) : d.slice(0, 3);
  } else if (typeof s === 'object') {
    const v = s.dir || s.direction || s.sunDir || s.vector;
    const az = pick(s, 'azimuth', 'az', 'azimuthDeg', 'bearing', 'heading'),
      el = pick(s, 'elevation', 'el', 'elev', 'elevationDeg', 'altitude', 'alt');
    if (v) return sunDir(v);
    if (az !== undefined) d = fromAngles(az, el ?? 38);
    else if (s.x !== undefined) d = [s.x, s.y, s.z];
  }
  if (!d || d.length < 3 || !d.every(Number.isFinite) || Math.hypot(...d) < 1e-6) return null;
  d = unit(d);
  return d[1] < 0.12 ? unit([d[0], 0.12, d[2]]) : d;
}
export const sunAngles = (d) => ({
  azimuth: Math.round((Math.atan2(d[0], -d[2]) / RAD + 360) % 360) % 360,
  elevation: Math.round(Math.asin(Math.min(1, d[1])) / RAD),
});
const isObj = (s) => s && typeof s === 'object' && !Array.isArray(s) && !ArrayBuffer.isView(s);

export function collectSuns(base, named, views, { merge = MERGE_DEG, max = MAX_SUNS, warn = () => {} } = {}) {
  const list = [],
    alias = {};
  const add = (name, s) => {
    const dir = sunDir(s);
    if (!dir) return null;
    const near = list.find((p) => sunAngle(p.dir, dir) < merge);
    if (near) return near;
    if (list.length >= max) {
      const p = list.reduce((a, b) => (sunAngle(a.dir, dir) < sunAngle(b.dir, dir) ? a : b));
      warn(`more than ${max} sun presets; '${name}' uses '${p.name}'`);
      return p;
    }
    let n = String(name);
    while (list.some((p) => p.name === n)) n += '_';
    const p = { ...(isObj(s) ? s : {}), name: n, dir, ...sunAngles(dir), views: [] };
    list.push(p);
    return p;
  };
  const d0 = sunDir(base);
  list.push({ ...(isObj(base) ? base : {}), name: 'default', dir: d0, ...sunAngles(d0), views: [] });
  alias.default = list[0];
  const entries = Array.isArray(named)
    ? named.map((s, i) => [s.name || s.id || 's' + (i + 1), s])
    : Object.entries(named || {});
  for (const [k, s] of entries) {
    const p = add(k, s);
    if (p) alias[k] = p;
    else warn(`sun preset '${k}' has no usable direction`);
  }
  for (const [k, v] of Object.entries(views)) {
    const s = v.sun ?? v.sunDir ?? v.sunPreset;
    delete v.sunDir;
    delete v.sunPreset;
    delete v.sun;
    let p = list[0];
    if (s != null) {
      const ref = typeof s === 'string' ? s : isObj(s) && !sunDir(s) ? (s.preset ?? s.name ?? s.id) : null;
      p = (ref != null && alias[ref]) || add((isObj(s) && (s.name || s.id)) || k, s);
      if (!p) {
        warn(`views.${k}.sun is not understood; using the default sun`);
        p = list[0];
      }
    }
    p.views.push(k);
    if (p !== list[0])
      v.sun = { ...(isObj(s) ? s : {}), name: p.name, dir: p.dir.slice(), azimuth: p.azimuth, elevation: p.elevation };
  }
  return list;
}
