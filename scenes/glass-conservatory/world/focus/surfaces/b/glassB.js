import { L, ss, mix, noise } from '../../../layout.js';
import { X, makeRng, packInst } from '../../../gen/kit.js';

export default {
  late(parts, ctx) {
    const G = parts.find((p) => p.name === 'arch-far-ground'),
      B = parts.find((p) => p.name === 'arch-far-leaves-0');
    const g = G?.geometry,
      Y = L.outsideY;
    if (!g?.position || !g.normal) return parts;
    const W = (x, z) => ss(L.x0 - 5, L.x0 - 12, x) * ss(L.wz1 - 6, L.wz1 + 8, z);
    const P = g.position.slice(),
      N = g.normal.slice();
    for (let i = 0; i < P.length; i += 3) {
      const w = W(P[i], P[i + 2]);
      if (w <= 0) continue;
      P[i + 1] = mix(P[i + 1], Y, w);
      const a = N[i] * (1 - w),
        b = mix(N[i + 1], 1, w),
        c = N[i + 2] * (1 - w),
        l = Math.hypot(a, b, c);
      N[i] = a / l;
      N[i + 1] = b / l;
      N[i + 2] = c / l;
    }
    let I = B?.instances;
    if (I && ctx.tune?.glassB_trees !== 0) {
      const r = makeRng(31),
        A = [],
        cx = (L.x0 + L.x1) / 2,
        cz = L.z1 - 5;
      for (let a = 0.38; a < 1.45; a += r.range(0.065, 0.09)) {
        const d = 46 + r() * 7,
          x = cx - Math.sin(a) * d,
          z = cz + Math.cos(a) * d,
          top = mix(7, 12.5, noise(a * 6, 2, 5)) + r();
        const n = Math.ceil((top - 4) / 4);
        for (let k = 0; k <= n; k++) {
          const s = r.range(4.6, 6),
            y = mix(1.5, top - s * 0.45, k / n);
          A.push({
            xf: X.trs(
              [x + r.range(-1, 1), Y + y, z + r.range(-1, 1)],
              -Math.atan2(z - cz, x - cx) + r.range(-0.3, 0.3),
              [s, s * 0.9, s * 1.2],
            ),
            p: [r(), r(), 0, 0],
          });
        }
      }
      const J = new Float32Array(I.length + A.length * 16);
      J.set(I);
      J.set(packInst(A), I.length);
      I = J;
    }
    return parts.map((p) =>
      p === G ? { ...p, geometry: { ...g, position: P, normal: N } } : p === B ? { ...p, instances: I } : p,
    );
  },
};
