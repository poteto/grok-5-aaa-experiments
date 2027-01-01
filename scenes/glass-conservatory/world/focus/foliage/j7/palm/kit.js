import { installer } from '../botgrow.js';
import { load } from './lib.js';
import { FORMS, build } from './plant.js';
import { rng, clamp } from './vec.js';
export const install = installer('palm');

export const SPECIES = [
  { id: 'kentia', kind: 'palm', height: 3.2, radius: 1.6, tris: 6700, variants: 6, heights: [1.5, 6] },
  { id: 'areca', kind: 'palm', height: 2.8, radius: 1.6, tris: 11800, variants: 6, heights: [1.5, 6] },
  { id: 'kentia-young', kind: 'palm', height: 1.8, radius: 1.0, tris: 5700, variants: 4, heights: [1.5, 2.6] },
  { id: 'kentia-old', kind: 'palm', height: 5, radius: 2.8, tris: 8600, variants: 4, heights: [3.5, 6] },
  { id: 'areca-young', kind: 'palm', height: 1.7, radius: 1.0, tris: 10100, variants: 4, heights: [1.5, 2.4] },
  { id: 'areca-old', kind: 'palm', height: 4.5, radius: 2.6, tris: 13900, variants: 4, heights: [3, 6] },
];

function formOf(sp, age, seed) {
  const F = FORMS[sp],
    i = Math.floor(seed) - 1;
  if (!age && i >= 0 && i < F.length) return F[i];
  const r = rng(Math.floor(seed) * 31 + 5);
  const b = age === 'young' ? F[4] : age === 'old' ? F[5] : F[((i % F.length) + F.length) % F.length];
  return {
    ...b,
    vig: b.vig * r.r(0.94, 1.06),
    n: b.n + Math.round(r.s() * 1.2),
    lift: (b.lift || 0) + r.s() * 3,
    lean: (b.lean || 0) + r() * 2,
    canes: b.canes && b.canes + Math.round(r.s() * 1.2),
    spread: b.spread && b.spread * r.r(0.9, 1.1),
    wear: clamp(b.wear + r.s() * 0.2),
    dead: b.old ? 1 + Math.floor(r() * 2) : b.dead,
    tint: b.tint.map((v, j) => v * (1 + r.s() * (j === 1 ? 0.03 : 0.05))),
  };
}

export async function grow(id, { seed = 1, lod = 1, height, fit } = {}) {
  const S = SPECIES.find((s) => s.id === id);
  if (!S) throw new Error('palm kit: no species ' + id);
  const [sp, age] = id.split('-');
  const D = await load();
  const h = fit ? (height ?? S.height) : clamp(height ?? S.height, S.heights[0] * 0.8, S.heights[1] * 1.25);
  const sd = (Math.abs(Math.floor(seed || 1)) % 100000) + (age ? 100000 : 0);
  return build(D.lib, sp, {
    seed: sd,
    lod: clamp(Math.round(lod ?? 1), 0, 2),
    height: h,
    form: formOf(sp, age, seed),
    fit,
  });
}
