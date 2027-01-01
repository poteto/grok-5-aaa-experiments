import * as PLAN from '../layout.js';
import * as SITES from '../physics/sites.js';

const { FONT, FONT_PTS, poolSD } = PLAN;
const num = Number.isFinite,
  vec = (v, n) =>
    v != null && typeof v === 'object' && v.length >= n && Array.from({ length: n }, (_, i) => v[i]).every(num);
const fn = (f) => typeof f === 'function';
const clamp = PLAN.clamp ?? ((x, a, b) => (x < a ? a : x > b ? b : x));
const ss =
  PLAN.ss ??
  ((a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  });
const noise = PLAN.noise ?? (() => 0.5);
const FOUNTAIN_SPILL = SITES.FOUNTAIN_SPILL ?? 9.6;

function fits() {
  const P = FONT_PTS,
    w = PLAN.L?.water;
  if (!vec(FONT?.dir, 2) || !vec(FONT.pier, 2) || !P || !num(w) || !num(P.face) || !num(P.bowlR) || !fn(poolSD))
    return false;
  if (!['spout', 'bowl', 'lip', 'bowlHit', 'poolHit'].every((k) => vec(P[k], 3))) return false;
  if (
    !vec(PLAN.VENT, 3) ||
    !vec(PLAN.WIND_DIR, 2) ||
    ![PLAN.clamp, PLAN.ss, PLAN.mix, PLAN.noise, PLAN.hash].every(fn) ||
    !(PLAN.DURATION > 0 && num(PLAN.DURATION))
  )
    return false;
  if (PLAN.LEGACY_PHYS === true) return true;
  const [x, , z] = P.poolHit;
  return x > -3.4 && x < 1.9 && z > -3.9 && z < 3.4 && w < 0.4;
}

export const LEGACY_ON = PLAN.LEGACY_PHYS !== false && fits();
export const VENT = vec(PLAN.VENT, 3) ? PLAN.VENT : [0, 0, 0],
  WIND_DIR = vec(PLAN.WIND_DIR, 2) ? PLAN.WIND_DIR : [1, 0];

export const GRAV = 9.81;
export const WATER = num(PLAN.L?.water) ? PLAN.L.water : 0;
export const DUR = PLAN.DURATION > 0 && num(PLAN.DURATION) ? Math.ceil(PLAN.DURATION) : 60;
export const HZ = 60;
export const NF = DUR * HZ + 1;

const F0 = vec(FONT?.dir, 2) && vec(FONT.pier, 2) ? FONT : { dir: [1, 0], pier: [0, 0] };
const FX = F0.dir[0],
  FZ = F0.dir[1],
  PX = F0.pier[0],
  PZ = F0.pier[1];
export const wx = (f, s) => PX + FX * f - FZ * s;
export const wz = (f, s) => PZ + FZ * f + FX * s;
export const lf = (x, z) => (x - PX) * FX + (z - PZ) * FZ;
export const ls = (x, z) => -(x - PX) * FZ + (z - PZ) * FX;
export const dx = (f, s) => FX * f - FZ * s;
export const dz = (f, s) => FZ * f + FX * s;

export const SPILLS = Array.from(
  { length: Math.ceil(DUR / 4) + 2 },
  (_, i) => ((((FOUNTAIN_SPILL - 0.6) % 4) + 4) % 4) + 0.6 + 4 * i,
).filter((t) => t < DUR + 4);
export function gust(x, z, t) {
  let k = 0;
  for (const g of PLAN.SQUALLS) {
    const l = Math.hypot(g.dir[0], g.dir[2]);
    if (g.origin[2] < -9) continue;
    const a =
      t - g.start - Math.max(0, ((x - g.origin[0]) * g.dir[0] + (z - g.origin[2]) * g.dir[2]) / l) / g.frontSpeed;
    if (a > 0 && a < 3.2) k = Math.max(k, ss(0, 0.7, a) * (1 - ss(1.2, 3.2, a)));
  }
  return k;
}

export function arc(name, from, to, vy, width, spread) {
  const T = (vy + Math.sqrt(vy * vy + 2 * GRAV * (from[1] - to[1]))) / GRAV;
  return {
    name,
    from: from.slice(),
    v0: [(to[0] - from[0]) / T, vy, (to[2] - from[2]) / T],
    width,
    to: to.slice(),
    spread,
    time: T,
  };
}

export function flowRate(t, seed = 0) {
  return 0.72 + 0.4 * noise(t * 1.7, 3.1, 101 + seed) + 0.16 * noise(t * 7.3, 8.3, 131 + seed);
}

export function poolField(rocks = []) {
  if (!fn(poolSD)) {
    const dry = { d: 1, gx: 0, gz: 0 };
    return () => dry;
  }
  const x0 = -3.4,
    z0 = -3.9,
    h = 0.05,
    nx = 106,
    nz = 146,
    D = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * h,
        z = z0 + j * h;
      let d = poolSD(x, z);
      for (const r of rocks) d = Math.max(d, r[2] - Math.hypot(x - r[0], z - r[1]));
      D[j * nx + i] = d;
    }
  const out = { d: 0, gx: 0, gz: 0 };
  function at(x, z) {
    let u = clamp((x - x0) / h, 0, nx - 1.001),
      v = clamp((z - z0) / h, 0, nz - 1.001);
    const i = u | 0,
      j = v | 0;
    u -= i;
    v -= j;
    const o = j * nx + i;
    const a = D[o],
      b = D[o + 1],
      c = D[o + nx],
      d = D[o + nx + 1];
    out.d = (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
    const gx = (b - a) * (1 - v) + (d - c) * v,
      gz = (c - a) * (1 - u) + (d - b) * u,
      l = Math.hypot(gx, gz) || 1;
    out.gx = gx / l;
    out.gz = gz / l;
    return out;
  }
  return at;
}
export const inBowl = (x, z, m = 0) => {
  if (!FONT_PTS) return false;
  const f = lf(x, z) - FONT_PTS.face,
    s = ls(x, z);
  return f > -0.01 && f * f + s * s < (FONT_PTS.bowlR + m) ** 2;
};
