//
import { patch, quadN, sized, tube, lerp, sub, norm } from '../../models/yard-geo.js';
const MODE = 0;

export function aftSkin(p, hullAt) {
  const gA = p.g('cHull'),
    gB = p.g('cHullB'),
    gF = p.g('cFrame');
  const nrm = (x, a) => norm(sub(hullAt(x, a, 1), hullAt(x, a)));
  //
  function slab(g, x0, x1, a0, a1, h, o = 0) {
    const nx = Math.max(1, Math.ceil((x0 - x1) / 8)),
      na = Math.max(1, Math.ceil((a1 - a0) / 0.1));
    sized(g, 10, () => {
      patch(g, nx, na, (u, v) => {
        const x = lerp(x0, x1, u),
          a = lerp(a0, a1, v);
        return [...hullAt(x, a, o + h), ...nrm(x, a), x, a * 32];
      });
      for (let j = 0; j < na; j++) {
        const a = lerp(a0, a1, j / na),
          b = lerp(a0, a1, (j + 1) / na);
        quadN(g, hullAt(x0, a, o + h), hullAt(x0, b, o + h), hullAt(x0, b, o - 0.3), hullAt(x0, a, o - 0.3), [1, 0, 0]);
        quadN(
          g,
          hullAt(x1, a, o + h),
          hullAt(x1, b, o + h),
          hullAt(x1, b, o - 0.3),
          hullAt(x1, a, o - 0.3),
          [-1, 0, 0],
        );
      }
      for (let i = 0; i < nx; i++) {
        const x = lerp(x0, x1, i / nx),
          y = lerp(x0, x1, (i + 1) / nx);
        for (const [a, s] of [
          [a0, -1],
          [a1, 1],
        ])
          quadN(g, hullAt(x, a, o + h), hullAt(y, a, o + h), hullAt(y, a, o - 0.3), hullAt(x, a, o - 0.3), [
            0,
            Math.cos(a) * s,
            -Math.sin(a) * s,
          ]);
      }
    });
  }
  const line = (g, x0, x1, a, r, o) => {
    const n = Math.max(1, Math.ceil((x0 - x1) / 10));
    tube(
      g,
      Array.from({ length: n + 1 }, (_, i) => hullAt(lerp(x0, x1, i / n), a, o)),
      r,
      6,
    );
  };
  const k = MODE ? 0.7 : 1;
  //
  for (const x of [-258, -276]) {
    slab(gA, x, x - 1.6, -0.14, 0.07, 0.7 * k);
    slab(gA, x, x - 1.6, 3.1, 3.6, 0.7 * k);
  }
  //
  if (!MODE) {
    slab(gA, -228, -256, 0.35, 0.5, 0.5);
    slab(gA, -257.5, -288, 0.35, 0.5, 0.5);
    slab(gA, -262, -288, 0.72, 0.8, 0.5);
  } else {
    slab(gA, -228, -288, 0.42, 0.47, 0.6);
  }
  //
  line(gF, -232, -290, -0.38, 0.55, 0.6);
  line(gF, -232, -290, -0.43, 0.4, 0.5);
  for (let x = -236; x > -290; x -= 9) slab(gA, x, x - 0.8, -0.46, -0.35, 1.1);
  //
  for (const x of [-303, -309]) slab(gB, x, x - 1.2, 0.05, 0.9, 0.6 * k, 0.3);
  for (const x of [-327]) slab(gB, x, x - 1.2, -0.3, -0.04, 0.6 * k);
  for (const x of [-309, -333, -350, -370]) slab(gB, x, x - 1.4, 2.85, 4.2, 0.6 * k);
  slab(gB, -300, -376, 5.3, 5.36, 0.8 * k);
  //
  slab(gB, -394, -426, -0.04, 0.08, 0.5 * k);
  slab(gB, -406, -424, 0.95, 1.15, 0.6 * k);
  for (const x of [-400, -418]) slab(gB, x, x - 1.4, 1.98, 2.27, 0.6 * k);
  //
  for (const x of [-408, -414, -434]) slab(gF, x, x - 0.8, 0.62, 0.86, 0.2, -0.4);
}
