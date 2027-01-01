import { yieldPressure, bulbDepth } from './ground.js';

export function regionWeight([x0, z0, x1, z1], feather = 0.2) {
  return (x, z) => {
    const d = Math.min(x - x0, x1 - x, z - z0, z1 - z);
    const u = Math.max(0, Math.min(1, d / feather));
    return u * u * (3 - 2 * u);
  };
}

export const compactionStress = (eps, s0 = 800, k = 4, cap = Infinity) => Math.min(cap, s0 * Math.exp(k * eps));

export const resistanceOf =
  (m, gain = 1) =>
  (depth, r) =>
    yieldPressure(m, depth, gain, bulbDepth(m, r));

export function externalGround({
  compact,
  loose,
  keepHistory = true,
  height,
  offset,
  region,
  weight,
  feather,
  lag = 0,
  layer = 0.28,
  stress = (e) => compactionStress(e, 800, 4, 9000),
  resistance,
  rest = false,
  lateral = 0.3,
  density = 130,
  drag = 1,
}) {
  const w = weight || (region ? regionWeight(region, feather) : () => 1);
  const surface = (x, z, t) => height(x, z) + offset(x, z, t - lag);
  return {
    weight: w,
    surface,
    keepHistory,
    ...(compact ? { compact: (x, z, t) => compact(x, z, t - lag) } : {}),
    ...(loose ? { loose: (x, z, t) => loose(x, z, t - lag) } : {}),
    resist(cx, cy, cz, r, len, vx, vy, vz, t, out) {
      out[0] = out[1] = out[2] = 0;
      const top = surface(cx, cz, t),
        d = top - (cy - r);
      if (d <= 0) return 0;
      const h0 = height(cx, cz);
      let z = Math.min(0.9 * layer, Math.max(0, h0 - (cy - r)));
      if (compact || loose) {
        const tt = t - lag,
          L = loose ? Math.max(0, loose(cx, cz, tt)) : 0,
          c0 = compact ? layer * (1 - Math.exp(-Math.max(0, compact(cx, cz, tt)))) : Math.max(0, h0 - top + L);
        z = Math.min(0.9 * layer, d < L ? 0.25 * d : c0 + 0.25 * L + d - L);
      }
      const eps = -Math.log(1 - z / layer);
      const frac = Math.min(1, d / (2 * r)),
        area = (len + 2 * r) * 2 * r * 0.8 * frac,
        p = resistance ? resistance(z, r) : stress(eps);
      const sp = Math.hypot(vx, vz);
      if (vy < 0 || rest) out[1] = (p + (vy < 0 ? drag * density * vy * vy : 0)) * area;
      if (sp > 1e-6) {
        const F = lateral * p * (2 * r * Math.min(d, 2 * r));
        out[0] = (-F * vx) / sp;
        out[2] = (-F * vz) / sp;
      }
      return frac;
    },
  };
}

export function scheduleEjecta(world, arr, { stride = 10, at = {}, density = 160, skip = () => false } = {}) {
  let n = 0;
  const c = { t: 0, pos: 1, vel: 4, r: 7, ...at },
    v3 = (o) => [arr[o], arr[o + 1], arr[o + 2]];
  for (let o = 0; o + stride <= arr.length; o += stride) {
    if (skip(arr, o)) continue;
    const r = arr[o + c.r];
    world.at(arr[o + c.t], {
      type: 'eject',
      kind: 'clump',
      pos: v3(o + c.pos),
      vel: v3(o + c.vel),
      radius: r,
      mass: (4 / 3) * Math.PI * r ** 3 * density,
      density,
      source: 'external',
    });
    n++;
  }
  return n;
}
