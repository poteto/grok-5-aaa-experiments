//
import * as C from './core.js';
import { mix } from './vessel-kit.js';
export { laySkin } from '../layers/hull/skin-station.js';

//
export function buildDome(K, H) {
  const { b, lod, pick, X } = K,
    { surf, E, NB } = H,
    L = X(15),
    S1 = 0.52;
  //
  const prof = (t) => {
    const a = t * 1.35,
      q = (1 - Math.cos(a)) / (1 - Math.cos(1.35));
    return [(L * Math.sin(a)) / Math.sin(1.35), mix(1, S1, q)];
  };
  const P = (a, t) => {
    const [x, s] = prof(Math.max(0, Math.min(1, t))),
      p = surf(E[NB] + x, a);
    return [p[0], p[1] * s, p[2] * s];
  };
  const N = (a, t) => {
    const e = 0.01,
      d1 = C.sub(P(a, Math.min(1, t + e)), P(a, Math.max(0, t - e))),
      d2 = C.sub(P(a + e, t), P(a - e, t));
    const n = C.norm(C.cross(d1, d2)),
      p = P(a, t);
    return n[1] * p[1] + n[2] * p[2] + n[0] * 5 < 0 ? n.map((v) => -v) : n;
  };
  const F = (a, t, h) => C.madd(P(a, t), N(a, t), h);
  const nR = pick(72, 48, 24),
    nT = pick(10, 6, 3),
    TAU = Math.PI * 2;
  const ring = (t, dx = 0, h = -0.05) =>
    Array.from({ length: nR }, (_, i) => {
      const p = F((i / nR) * TAU, t, h);
      return [p[0] + dx, p[1], p[2]];
    });
  K.use(
    'paint-white',
    'fwd-bulkhead',
    () => b.loft([ring(0, -1.2), ...Array.from({ length: nT + 1 }, (_, j) => ring(j / nT))], { crease: 1.2 }),
    { tint: lod ? [0.84, 0.84, 0.83] : [0.72, 0.72, 0.71] },
  );
  if (lod === 2) return;
  const R = C.rng(77),
    Bt = K.batch();
  //
  const belts = lod ? [0.02, 0.5, 0.98] : [0.01, 0.3, 0.55, 0.78, 0.98];
  for (let j = 0; j < belts.length - 1; j++) {
    const ng = Math.round((lod ? 16 : 32) * prof(belts[j])[1]);
    for (let i = 0; i < ng; i++) {
      const a0 = ((i + j * 0.5) / ng) * TAU + 0.0022,
        a1 = ((i + 1 + j * 0.5) / ng) * TAU - 0.0022,
        t0 = belts[j] + 0.005,
        t1 = belts[j + 1] - 0.005;
      const sect = Math.floor((((a0 + a1) / 2 / TAU) % 1) * 8),
        r = R();
      //
      const g =
        t0 > 0.7
          ? r < 0.7
            ? 3
            : 1
          : sect === 1 || sect === 2 || sect === 5 || sect === 6
            ? r < 0.75
              ? 2
              : 4
            : r < 0.7
              ? 0
              : 1;
      if (lod && g === 0) continue;
      Bt.put(g, () =>
        K.tile(
          (u, v, h) => F(mix(a0, a1, u), mix(t0, t1, v), h),
          lod ? 0.12 : 0.03,
          3,
          lod ? 3 : 3,
          0,
          (u, v) => N(mix(a0, a1, u), mix(t0, t1, v)),
        ),
      );
    }
  }
  //
  for (let i = 0; i < 4; i++) {
    const a = TAU / 8 + (i * TAU) / 4,
      n = N(a, 0.5),
      t = C.norm(C.sub(P(a + 0.01, 0.5), P(a, 0.5)));
    Bt.put(5, () => K.obox(F(a, 0.45, 0.25), t, n, 1.3, 0.4, 0.9));
    if (!lod)
      Bt.put(6, () =>
        K.sweep(
          Array.from({ length: 6 }, (_, q) => F(a + 0.1, mix(0.15, 0.8, q / 5), 0.35)),
          0.14,
          0.14,
          n,
          K.C6,
        ),
      );
  }
  Bt.flush([
    ['paint-white', 'dome-covers', { tint: [0.88, 0.88, 0.87], age: 0.3 }],
    ['paint-white', 'dome-covers-b', { tint: [0.82, 0.82, 0.83], age: 0.35 }],
    ['mli-cloth', 'dome-blankets', { tint: [0.95, 0.95, 0.94] }],
    ['anodised', 'dome-collar', { tint: [0.85, 0.85, 0.86] }],
    ['mli-cloth', 'dome-blankets-b', { tint: [0.88, 0.86, 0.82], age: 0.4 }],
    ['paint-grey', 'dome-hardpoints', { tint: [1.2, 1.2, 1.2] }],
    ['anodised-gold', 'dome-harness', { tint: [0.85, 0.65, 0.45] }],
  ]);
}
