import { xfT } from './geo.js';
import { latheZ, hull2 } from './parts.js';
import { steel, iron, castSlab } from './locoKit.js';
import { K } from '../hero/locoMap.js';
import { LUBE } from '../hero/locoLink.js';
export function lubeDrive(g) {
  const { P, A0, B0, z } = LUBE,
    n = g.lod ? 6 : 12;
  const bar = (a, b, r0, r1, z0, z1) =>
    castSlab(
      g,
      hull2(
        [
          [...a, r0],
          [...b, r1],
        ],
        n,
      ),
      z0,
      z1,
      0.006,
      { steps: 1 },
    );
  const pin = (p, r, z0, z1) =>
    g.with(xfT(p[0], p[1], 0), () =>
      latheZ(
        g,
        [
          [r, z0, 1],
          [r, z1, 1, 1],
          [r * 0.7, z1 + 0.008, 1],
          [0, z1 + 0.008],
        ],
        12,
      ),
    );
  iron(g, K.cover);
  pin(P, 0.07, 1.33, z - 0.012);
  steel(g, 4, K.lube);
  g.mat[3] = 1;
  bar(P, B0, 0.05, 0.035, z - 0.012, z + 0.012);
  pin(P, 0.028, z, z + 0.03);
  g.mat[3] = 2;
  bar(A0, B0, 0.035, 0.035, z + 0.014, z + 0.036);
  pin(B0, 0.022, z - 0.02, z + 0.05);
  pin(A0, 0.022, 1.28, z + 0.05);
  g.mat[3] = 0;
  g.mat[2] = 0;
}
