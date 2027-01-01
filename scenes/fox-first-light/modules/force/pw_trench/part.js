import { NEAR } from '../../terrain/heightfield.js';
import { PW } from '../pw/contract.js';

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const WAY = [
  [-12, -2.7],
  [-8.3, -1.8],
  [-5.7, -1.2],
  [-4.0, -0.76],
  [-3.2, -0.52],
  [-2.4, -0.14],
  [-1.6, 0],
  [-0.1, 0.14],
  [-0.45, 0.42],
  [-1.1, 0.15],
  [-1.7, -0.57],
  [-2.3, -1.34],
  [-3.1, -2.0],
  [-4.6, -3.16],
  [-6.0, -4.2],
  [-7.5, -5.2],
];
const OFF = 0.65;
function wayDist(x, z) {
  let best = 1e9;
  for (let i = 0; i < WAY.length - 1; i++) {
    const ax = WAY[i][0],
      az = WAY[i][1],
      dx = WAY[i + 1][0] - ax,
      dz = WAY[i + 1][1] - az;
    let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = x - ax - dx * t,
      ez = z - az - dz * t,
      d = ex * ex + ez * ez;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

const ease = (x, z) => {
  if (z < 0.7) return 0;
  const cx = -0.4 - 0.155 * (z - 0.3);
  return ss(0.7, 1.8, z) * (1 - ss(1.2, 4.5, Math.abs(x - cx)));
};

const land = (x, z) => 1 - ss(0.45, 1.1, Math.hypot(x + 0.3, z - 0.3));
export const liftAt = (x, z) => {
  const far = 1 - ss(14, 30, Math.hypot(x + 4, z + 2));
  if (far <= 0) return 0;
  const near = Math.abs(x + 5) > 12 || Math.abs(z + 1) > 9 ? 0 : 1 - ss(0.6, 3.0, wayDist(x, z));
  const h = PW.lift * (OFF + (1 - OFF) * near) * (1 - 0.25 * land(x, z));
  return h * far * (1 - ease(x, z));
};

export const part = {
  name: 'pw_trench',
  modules: [
    {
      name: 'pwlift',
      before: 'snow',
      create(ctx) {
        if (ctx.options?.pwtrench === false) return null;
        const T = ctx.world.terrain,
          hf = T?.hf;
        if (!hf?.near || T.pwLift) return null;
        const n = NEAR.n,
          S = NEAR.size,
          orig = hf.near.slice();
        for (let j = 0; j < n; j++) {
          const z = ((j + 0.5) / n) * S - S / 2;
          if (Math.abs(z + 2) > 30) continue;
          for (let i = 0; i < n; i++) {
            const x = ((i + 0.5) / n) * S - S / 2;
            if (Math.abs(x + 4) > 30) continue;
            hf.near[j * n + i] += liftAt(x, z);
          }
        }
        hf.buildMinMax();
        T.pwLift = liftAt;
        T.pwBase = orig;
        T.foxGround = { height: (x, z) => hf.height(x, z) - liftAt(x, z) - T.sink };
        return null;
      },
    },
  ],
};
