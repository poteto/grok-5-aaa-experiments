import { FRAME } from '../gen/arch-frame-plan.js';
import { clamp, mix, ss, fbm } from './lib.js';

export const L = {
  x0: -5.5,
  x1: 5.5,
  z0: -9,
  z1: 9,
  plinth: 0.8,
  eave: 3.0,
  ridgeX: -2.6,
  crown: 9.2,
  wallTop: 8.0,
  bay: 3.0,
  wx0: -5.5,
  wx1: 0.5,
  wz0: -27.875,
  wz1: -9.5,
  wEave: 2.4,
  wTop: 5.2,
  partT: 0.5,
  partBrick: 4.2,
  archX: -2.3,
  archHW: 1.25,
  archSpring: 2.2,
  water: -0.22,
  poolDepth: 0.55,
  outsideY: -0.1,
};
if (FRAME.L) Object.assign(L, FRAME.L);

export const COLUMNS = FRAME.columns.map((c) => [c[0], c[1]]);
export const COLUMN_R = 0.11;
export { FRAME } from '../gen/arch-frame-plan.js';

export const WORLD_BOUNDS = { min: [-7, -1.2, L.wz0 - 1], max: [7, FRAME.top || 11, 10.5] };

const f2 = (v) => v.toFixed(2);
export const INSIDE_WGSL = `fn glassHouseMask(p: vec3f) -> f32 {
  return select(0.0, 1.0, p.x > ${f2(L.x0 - 0.2)} && p.x < select(${f2(L.x1 + 0.1)}, ${f2(L.wx1 + 0.1)}, p.z < ${f2(L.wz1)}) && p.z > ${f2(L.wz0 - 0.2)} && p.z < ${f2(L.z1 + 0.1)} && p.y < ${f2(Math.max(L.crown, FRAME.roof3 ? FRAME.top : 0) + 0.2)});
}`;

export function mainRoof(x) {
  if (FRAME.roof) return FRAME.roof(x);
  if (x < L.ridgeX) {
    const u = clamp((L.ridgeX - x) / (L.ridgeX - L.x0), 0, 1);
    return L.wallTop + (L.crown - L.wallTop) * (1 - u * u);
  }
  const u = clamp((x - L.ridgeX) / (L.x1 - L.ridgeX), 0, 1),
    p = 2.2;
  return L.eave + (L.crown - L.eave) * Math.pow(Math.max(0, 1 - Math.pow(u, p)), 1 / p);
}

export function wingRoof(x) {
  const u = clamp((x - L.wx0) / (L.wx1 - L.wx0), 0, 1);
  return L.wTop + (L.wEave - L.wTop) * (0.6 * u + 0.4 * u * u);
}
export const inMain = (x, z, m = 0) => x > L.x0 + m && x < L.x1 - m && z > L.z0 + m && z < L.z1 - m;
export const inWing = (x, z, m = 0) => x > L.wx0 + m && x < L.wx1 - m && z > L.wz0 + m && z < L.wz1 - m;
export function inArch(x, y, z, m = 0) {
  const dx = Math.abs(x - L.archX);
  if (z < L.wz1 - m || z > L.z0 + m || dx > L.archHW + m) return false;
  return y < L.archSpring || Math.hypot(dx, y - L.archSpring) < L.archHW + m;
}
export function roofAt(x, z) {
  if (FRAME.roof3 && z >= L.z0 - L.partT / 2) return FRAME.roof3(x, z);
  return z < L.z0 - L.partT / 2 ? wingRoof(x) : mainRoof(x);
}
export function inside(x, y, z, m = 0.15) {
  if (inMain(x, z, m)) return y < (FRAME.roof3 ? FRAME.roof3(x, z) : mainRoof(x)) - m;
  if (inWing(x, z, m)) return y < wingRoof(x) - m;
  return inArch(x, y, z, 0) && inArch(x, y, (L.z0 + L.wz1) / 2, -m);
}

const PATH = [
  [1.2, 9.4],
  [0.9, 7.2],
  [1.7, 4.6],
  [2.7, 1.6],
  [2.6, -1.6],
  [1.3, -4.6],
  [-0.9, -6.6],
  [-2.2, -8.2],
  [-2.3, -9.6],
  [-2.0, -12],
  [-2.9, -15],
  [-2.4, -19],
  [-2.1, -22.5],
  [-2.5, -26.3],
];
const PATH_OLD = 12;
const PATH_PTS = (() => {
  const o = [];
  const P = (i) => PATH[clamp(i, 0, PATH.length - 1)];
  for (let i = 0; i < PATH.length - 1; i++)
    for (let k = 0; k < 8; k++) {
      const u = k / 8,
        a = P(i - 1),
        b = P(i),
        c = P(i + 1),
        d = P(i === PATH_OLD - 2 ? i + 1 : i + 2);
      o.push(
        [0, 1].map(
          (j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * u +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u),
        ),
      );
    }
  o.push(PATH[PATH.length - 1]);
  return o;
})();
export const pathPoints = PATH_PTS;

export function pathInfo(x, z) {
  let best = 1e9,
    bi = 0,
    side = 1;
  for (let i = 0; i < PATH_PTS.length - 1; i++) {
    const a = PATH_PTS[i],
      b = PATH_PTS[i + 1],
      ex = b[0] - a[0],
      ez = b[1] - a[1];
    const t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez), 0, 1),
      dx = x - a[0] - ex * t,
      dz = z - a[1] - ez * t,
      d = dx * dx + dz * dz;
    if (d < best) {
      best = d;
      bi = i + t;
      side = ex * dz - ez * dx > 0 ? 1 : -1;
    }
  }
  return { d: Math.sqrt(best), s: bi / (PATH_PTS.length - 1), side };
}
export function pathHalf(x, z) {
  if (z < -9.5) return 0.62;
  return 0.62 + 0.1 * Math.sin(z * 0.7) + 0.55 * Math.exp(-((z + 0.5) ** 2) / 5);
}

export function pathSD(x, z) {
  const r = fbm(x * 1.3, z * 1.3, 11, 2) - 0.5;
  const d = pathInfo(x, z).d - pathHalf(x, z) + r * 0.22;
  if (z > -19.5) return d;
  const box = (x0, z0, x1, z1) => {
    const a = Math.max(x0 - x, x - x1),
      b = Math.max(z0 - z, z - z1);
    return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0);
  };
  const e = Math.min(
    Math.hypot(x + 2.5, z + 25.8) - 1.3,
    box(-2.6, -26.6, 0.6, -20.9),
    box(-5.6, -24.5, -2.4, -22.7),
    box(-5.6, -26.9, -2.4, -25.1),
  );
  return Math.min(d, e + r * 0.12);
}

export const POOL = { x: -0.55, z: -0.3, rx: 2.0, rz: 2.7 };

export function poolSD(x, z) {
  const e = (cx, cz, rx, rz) => (Math.hypot((x - cx) / rx, (z - cz) / rz) - 1) * Math.min(rx, rz);
  const a = e(POOL.x, POOL.z, POOL.rx, POOL.rz),
    b = e(-1.6, 1.6, 1.3, 1.2),
    c = e(-1.3, -2.3, 1.2, 1.1);
  const sm = (p, q, k = 0.6) => {
    const h = clamp(0.5 + (0.5 * (q - p)) / k, 0, 1);
    return mix(q, p, h) - k * h * (1 - h);
  };
  return sm(sm(a, b), c) + (fbm(x * 1.1, z * 1.1, 21, 3) - 0.5) * 0.35;
}

export const FONT = { pier: [-2.05, -4.0], pierR: 0.75, pierH: 2.5, dir: [0.6, 0.8] };
const fp = (f, y, s = 0) => [
  FONT.pier[0] + FONT.dir[0] * f - FONT.dir[1] * s,
  y,
  FONT.pier[1] + FONT.dir[1] * f + FONT.dir[0] * s,
];
export const FONT_PTS = {
  at: fp,
  face: 0.45,
  spout: fp(0.5, 1.75, 0),
  bowl: fp(0.45, 0.95),
  bowlR: 0.72,
  lip: fp(0.45 + 0.74, 0.95, 0.12),
  bowlHit: fp(1.0, 0.95),
  poolHit: fp(0.45 + 0.93, L.water, 0.14),
};

export function groundH(x, z) {
  const pd = pathSD(x, z),
    wd = poolSD(x, z);
  let h = 0;
  const fd = Math.hypot(x - -2.05, z - -4.0);
  if (wd < 0) h = L.water - 0.12 - (L.poolDepth - 0.12) * ss(0, -1.2, wd);
  else h = mix(L.water - 0.12, 0.06, ss(0, 0.35, wd));
  if (wd < 0) return h;
  if (pd < 0.05) return mix(h, 0, ss(0.0, 0.3, wd));
  let bed = 0.05 + 0.16 * ss(0.05, 1.4, Math.min(pd, wd)) + (fbm(x * 0.5, z * 0.5, 5, 3) - 0.5) * 0.22 * ss(0.1, 1, pd);
  bed += 0.25 * ss(-3.5, -5.5, x) * ss(0.3, 1.5, wd);
  bed += 0.35 * Math.exp(-((x + 2.9) ** 2 + (z + 5.0) ** 2) / 1.5) * ss(0.1, 0.8, pd);
  bed *= ss(0.05, 0.4, pd) * 0.8 + 0.2;
  return mix(h, Math.max(bed, 0.0), Math.max(ss(0.15, 0.7, wd), ss(1.0, 0.6, fd)));
}
export function moisture(x, z) {
  const wd = poolSD(x, z);
  let m =
    0.35 + 0.6 * Math.exp(-Math.max(wd, 0) / 1.3) + 0.25 * ss(-3, -5.5, x) + (fbm(x * 0.4, z * 0.4, 31, 3) - 0.5) * 0.6;
  if (z < -9.5)
    m +=
      mix(0.25, 0.05, ss(-19.5, -21.5, z)) +
      0.3 * Math.exp(-((x + 3.6) ** 2 + (z + 15.6) ** 2) / 0.8) +
      0.3 * Math.exp(-((x + 3.9) ** 2 + (z + 18.6) ** 2) / 0.8);
  return clamp(m, 0, 1);
}
export function traffic(x, z) {
  const p = pathInfo(x, z).d;
  return clamp(Math.exp(-(p * p) / 0.16), 0, 1);
}

export function lightLean(x, z) {
  const k = ss(4, -4, x);
  return [0.35 + 0.65 * k, 0.3, -0.35];
}

export const PROPS = [
  { name: 'work', x: 2.7, z: 8.2, r: 0.7 },
  { name: 'ladder', x: -5.0, z: -5.6, r: 0.7 },
  { name: 'tap', x: 5.1, z: 5.2, r: 0.4 },
];

export const CORRIDOR = {
  shopZ: -20,
  bays: 7,
  threshold: { z: -20, x0: -3.4, x1: -1.3, top: 3.0 },
  tank: { c: [-4.85, -23.6], size: [1.1, 1.6], rim: 0.7, water: 0.6, tap: [-5.2, 1.35, -23.6] },
  staging: { x0: -0.5, x1: 0.3, z0: -26.5, z1: -21, top: 0.85 },
  bench: { x0: -5.5, x1: -4.75, z0: -26.8, z1: -25.2 },
  end: { x: -2.6, z: L.wz0 },
};

export const ROOF_LEAKS = [
  { p: [-3.6, wingRoof(-3.6), -15.6], x: -3.6, z: -15.6, r: 0.9, strength: 0.8, kind: 'roof' },
  { p: [-3.9, wingRoof(-3.9), -18.6], x: -3.9, z: -18.6, r: 0.9, strength: 0.8, kind: 'roof' },
];
export { LEAKS, KEEP, POT_SOCKETS, BLINDS, FONT_FLOW, CORRIDOR_FLOW } from '../gen/arch-shared.js';
