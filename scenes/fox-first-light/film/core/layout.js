import * as RAW from '../layout.js';
import { loadEroded } from './eroded.js';

const L = RAW.default && !RAW.height ? { ...RAW.default, ...RAW } : RAW;
export const raw = L;
export const warnings = [];
const warn = (m) => {
  warnings.push(m);
  console.warn('[film] ' + m);
};
export { warn };

const fin = Number.isFinite;
const v3 = (a) =>
  Array.isArray(a) || ArrayBuffer.isView(a)
    ? a.length >= 3 && fin(a[0]) && fin(a[1]) && fin(a[2])
      ? [+a[0], +a[1], +a[2]]
      : null
    : a && fin(a.x)
      ? [a.x, a.y, a.z]
      : null;
export const vec3 = v3;
export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const sat = (x) => (x > 0 ? (x < 1 ? x : 1) : 0);

export const meta = { name: 'film', ...(L.meta || {}) };
export const preview = L.pv || {};

export const CUT = { t0: 0, t1: 19.5, ...(L.cut || meta.cut || {}) };
export const OLD_T0 = 2.8;

const S = L.sun || {};
let dir = v3(S.dir) || v3(S.direction) || [-0.569, 0.131, -0.812];
{
  const l = Math.hypot(...dir) || 1;
  dir = dir.map((v) => v / l);
}
if (dir[1] < 0) {
  warn('sun.dir points down; flipped');
  dir = dir.map((v) => -v);
}
if (dir[1] < 0.035) {
  const h = Math.hypot(dir[0], dir[2]) || 1,
    k = Math.sqrt(1 - 0.035 ** 2) / h;
  dir = [dir[0] * k, 0.035, dir[2] * k];
  warn('sun elevation raised to 2 degrees');
}
export const BASE_SUN = [7.17, 4.13, 1.65],
  BASE_SKY = [0.1556, 0.1576, 0.1934];

function fit(c, ref, hue, gain) {
  c = v3(c);
  if (!c) return null;
  if (Math.max(...c) > 20) c = c.map((v) => v / 255);
  const l = lum(c),
    r = lum(ref);
  if (!(l > 1e-5)) return null;
  const g = Math.min(1 + gain, Math.max(1 - gain, Math.sqrt(l / r)));
  const o = c.map((v, i) => (Math.max(0, v) / l) * hue + (ref[i] / r) * (1 - hue)),
    k = (r * g) / lum(o);
  return o.map((v) => v * k);
}
export const sun = {
  ...S,
  dir,
  color: S.exact ? v3(S.color) : fit(S.color, BASE_SUN, 0.6, 0.15),
  sky: S.exact ? v3(S.sky) : fit(S.sky, BASE_SKY, 0.4, 0.15),
  given: { ...S },
};

const A = L.air || {};
let density = fin(A.pvDensity) ? A.pvDensity : fin(A.density) ? A.density : 0.00022,
  falloff = fin(A.pvFalloff) ? A.pvFalloff : fin(A.falloff) ? A.falloff : 0.0022;
if (!A.exact) {
  if (density > 0.02) {
    const d0 = density;
    density = 0.0001 + 0.0006 * Math.min(1, density);
    warn(`air.density ${d0} read as 0..1 -> ${density.toFixed(5)} /m`);
  } else if (density > 0.0015) {
    warn(`air.density ${density} /m limited to 0.0015 for the far air`);
    density = 0.0015;
  }
  if (falloff > 2) falloff = 1 / falloff;
  if (falloff > 0.02) {
    warn(`air.falloff ${falloff} limited to 0.02 /m for the far air`);
    falloff = 0.02;
  }
  falloff = Math.max(falloff, 0.0002);
}
let airCol = v3(A.color) || [0.9, 0.94, 1];
{
  const m = Math.max(...airCol, 1e-4);
  airCol = airCol.map((v) => 0.75 + (0.25 * v) / m);
}
export const air = { ...A, density, falloff, base: A.pvBase ?? A.base ?? 0, color: airCol, given: { ...A } };

const H0 = typeof L.height === 'function' ? L.height : () => 0;
export const baseHeight = (x, z) => {
  const h = H0(x, z);
  return fin(h) ? h : 0;
};
export let eroded = null,
  height = baseHeight,
  rock;
let loading = null;

export const loadLand = () =>
  (loading ||= loadEroded(baseHeight, meta.erosion ?? 1).then((E) => {
    if (E) {
      eroded = E;
      height = (x, z) => baseHeight(x, z) + E.delta(x, z);
      rock = (x, z) => (E.inside(x, z) ? E.mask(x, z, 0) : rock0(x, z));
    }
    return E;
  }));
const R0 = typeof L.rock === 'function' ? L.rock : () => 0;
const rock0 = (x, z) => {
  const r = R0(x, z);
  return sat(typeof r === 'number' ? r : +(r?.rock ?? r?.density ?? 0));
};
rock = rock0;
const C0 = typeof L.cover === 'function' ? L.cover : () => ({ birch: 0.5 });
export function cover(x, z) {
  const c = C0(x, z);
  if (typeof c === 'number') return { birch: sat(c), spruce: 0, brush: sat(c) * 0.5, dead: 0.1 * sat(c) };
  if (!c) return { birch: 0, spruce: 0, brush: 0, dead: 0 };
  return {
    ...c,
    birch: sat((+c.birch || 0) + (+c.larch || 0) + (+c.aspen || 0)),
    spruce: sat((+c.spruce || 0) + (+c.pine || 0) + (+c.fir || 0) + (+c.cedar || 0)),
    brush: sat(+c.brush || 0),
    dead: sat(+c.dead || 0),
  };
}
export const heroes = (Array.isArray(L.heroes) ? L.heroes : []).filter((h) => h && fin(h.x) && fin(h.z));
export const shots = Array.isArray(L.shots) ? L.shots : [];
