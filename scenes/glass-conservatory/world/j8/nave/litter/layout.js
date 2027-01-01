import { clamp, mix, hash } from './mesh.js';
import { LEAVES, piece } from './kit.js';
import { chainOf } from './chain.js';

export const BOX = [-3.95, -20.1, -1.85, -17.3];
const FIG = [-2.974, -19.31],
  EYE = [-1.69, 0.62, -21.2],
  AT = [-2.82, 0.25, -19.13];
const F = (() => {
  const d = [AT[0] - EYE[0], AT[2] - EYE[2]],
    l = Math.hypot(...d);
  return [d[0] / l, d[1] / l];
})();

export function inView(x, z) {
  const dx = x - EYE[0],
    dz = z - EYE[2],
    a = dx * F[0] + dz * F[1],
    b = Math.abs(dx * F[1] - dz * F[0]);
  return a > 1.0 && b < a * 0.43 + 0.08 && Math.hypot(x - FIG[0], z - FIG[1]) > 0.12;
}

const PICK = [
  [-2.72, -19.81, 'broad'],
  [-2.82, -19.666, 'fold'],
  [-2.79, -19.74, 'twist'],
  [-2.82, -19.632, 'cup'],
  [-2.9, -18.92, 'roll2'],
];

export function layout(items, stepped = false) {
  const out = [];
  const kit = LEAVES.map((o) => {
    const c = chainOf(piece(o.name));
    return { o, c, w: c.hi[0] - c.lo[0], h: c.hi[1], l: c.hi[2] - c.lo[2] };
  });
  const used = new Map();
  const rank = (i) => i.y + i.h * 0.3 - i.len * 0.05;
  const leaves = items.filter((i) => i.kind === 3).sort((a, b) => rank(a) - rank(b));
  leaves.forEach((o, i) => {
    const near = 1 - clamp((Math.hypot(o.x - FIG[0], o.z - FIG[1]) - 0.55) / 0.5);
    const bay = 0.7 * (1 - clamp((Math.hypot(o.x + 3.6, o.z + 18.75) - 0.25) / 0.4));
    let h = mix(clamp(o.h, 0.012, 0.04), clamp(o.h, 0.022, 0.034), near);
    const lone = Math.hypot(o.x + 2.9, o.z + 18.92) < 0.015;
    if (lone) h = stepped ? 0.018 : 0.032;
    const ratio = o.wid / o.len;
    let best = null,
      bs = 1e9;
    kit.forEach((k, j) => {
      const sc =
        Math.abs(Math.log(k.w / k.l / ratio)) * 2 +
        Math.abs(Math.log(k.h / k.l / (h / o.len))) * 0.8 +
        (k.o.name === 'worn' ? 0.6 - o.a : 0) +
        (k.o.name === 'roll2' ? 9 : 0) +
        hash(j, i, 7) * 0.5 +
        (used.get(k) || 0) * (near > 0.3 ? 0.8 : 0.15);
      if (sc < bs) {
        bs = sc;
        best = k;
      }
    });
    const pk = PICK.find((q) => Math.hypot(q[0] - o.x, q[1] - o.z) < 0.015);
    if (pk) best = kit.find((k) => k.o.name === pk[2]);
    if (near > 0.3) used.set(best, (used.get(best) || 0) + 1);
    const k = best,
      s = clamp(o.len / k.l, 0.4, 2),
      sx = clamp(o.wid / (k.w * s), 0.75, 1.2),
      sy = clamp(h / (k.h * s), 0.6, pk?.[2] === 'roll2' ? 2 : 1.5);
    const yaw = Math.atan2(Math.cos(o.ang), Math.sin(o.ang));
    const cx = ((k.c.lo[0] + k.c.hi[0]) / 2) * s * sx,
      cz = ((k.c.lo[2] + k.c.hi[2]) / 2) * s,
      c = Math.cos(yaw),
      n = Math.sin(yaw);
    out.push({
      name: k.o.name,
      K: piece(k.o.name),
      x: o.x - (cx * c + cz * n),
      z: o.z - (-cx * n + cz * c),
      yaw,
      s,
      sx,
      sy,
      dec: o.a,
      wet: o.wet,
      col: lone ? o.col.map((v) => v * (stepped ? 0.8 : 0.92)) : o.col,
      seed: o.seed,
      order: i,
      y0: o.y,
      ao: clamp(o.ao / k.c.ao, 0.8, 1.3),
      near: Math.max(near, bay),
      hero: lone,
      calm: lone && stepped,
    });
  });
  for (const o of items)
    if (o.kind === 5) {
      const name = o.seed < 0.5 ? 'twig1' : 'twig2',
        K = piece(name);
      out.push({
        name,
        K,
        x: o.x,
        z: o.z,
        yaw: Math.atan2(Math.cos(o.ang), Math.sin(o.ang)),
        s: clamp(o.len / K.len, 0.7, 1.4),
        sx: 1,
        sy: 1,
        dec: 0,
        wet: o.wet,
        col: o.col,
        seed: o.seed,
        order: 1e4,
        y0: o.y,
        ao: 1,
        near: 0,
      });
    }
  return { list: out };
}
