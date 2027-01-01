import { Geo, rng, clamp, ss, n2, shade } from './quay-kit.js';
import { guideRock } from '../../teams/geometry/share.js';
import { LOD } from './quay-stone.js';
import { SEG } from './quay-iron.js';
import { buildMoleQuay, deckAt } from './quay-mole.js';
import { buildStair } from './quay-stair.js';

export function buildQuay(W, { lod = 1, opts = {}, rockHeight } = {}) {
  void opts;
  LOD.k = lod;
  SEG.k = clamp(Math.sqrt(lod / 0.4), 0.7, 1.5);
  const t0 = W.tris,
    m0 = W.meshes.length;
  const C = {
    W,
    R: rng(1857),
    g: new Geo(250000),
    iron: new Geo(20000),
    rock: rockHeight || guideRock,
    blocks: 0,
    stains: [],
    hold: true,
  };
  buildMoleQuay(C);
  buildStair(C, deckAt);
  const cache = new Map();
  const rk = (x, z) => {
    const i = Math.round(x),
      j = Math.round(z),
      k = (i + 200) * 512 + j + 200;
    let v = cache.get(k);
    if (v === undefined) cache.set(k, (v = C.rock(i, j)));
    return v;
  };
  shade(C.g, 0, C.g.nv, (x, y, z, k) => {
    if (y > 6.8 || (x > 8 && y > 6.2) || z < 12) k[3] = mixv(0.82, 1, ss(0, 1.8, y - rk(x, z)));
    for (const s of C.stains) {
      const dx = x - s.x,
        dz = z - s.z;
      if (y > s.y + 0.2 || dx * dx + dz * dz > 6) continue;
      const q =
        (1 - ss(0.3, s.r + 0.4 * (s.y - y) * 0.3 + 0.2 * n2(y, x), Math.hypot(dx, dz) - 0.4)) *
        ss(s.y - s.len, s.y - 1, y);
      k[0] *= 1 - 0.3 * q;
      k[1] *= 1 - 0.28 * q;
      k[2] *= 1 - 0.32 * q;
    }
  });
  W.add(C.g, { name: 'works-stone' });
  W.add(C.iron, { name: 'works-iron', noHeight: true, shadow: false });
  W.info.works = { tris: W.tris - t0, blocks: C.blocks, draws: W.meshes.length - m0 };
}
const mixv = (a, b, t) => a + (b - a) * t;
