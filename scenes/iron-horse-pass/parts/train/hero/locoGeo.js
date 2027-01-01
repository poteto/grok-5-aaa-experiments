import { readSections } from './kit.js';
import { aoKey } from './locoMap.js';
const S = globalThis.HERO_BAKE ? null : await readSections('train-loco-ao.bin');
export function prepare(v, l) {}
export function finish(g, v, l, decals) {
  if (!S || globalThis.HERO_BAKE || l > 1) return;
  try {
    const a = S(v * 2 + l, Uint8Array);
    if (a.length === g.nv) {
      for (let i = 0; i < g.nv; i++) g.C[i * 4 + 3] = Math.min(g.C[i * 4 + 3], a[i]);
      return;
    }
    const keys = S(4 + v * 2, Uint32Array),
      val = S(5 + v * 2, Uint8Array),
      m = new Map();
    for (let i = 0; i < keys.length; i++) m.set(keys[i], val[i]);
    for (let i = 0; i < g.nv; i++) {
      const o = aoKey(
          g.B[i * 2],
          g.P[i * 3],
          g.P[i * 3 + 1],
          g.P[i * 3 + 2],
          g.N[i * 3],
          g.N[i * 3 + 1],
          g.N[i * 3 + 2],
        ),
        c = m.get(o);
      if (c !== undefined) g.C[i * 4 + 3] = Math.min(g.C[i * 4 + 3], c);
    }
  } catch (e) {}
}
