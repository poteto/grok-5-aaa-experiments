import { KIT } from './data.js';
import { plant } from './build.js';
import { HERO_IDS, heroInfo, growPosed } from './heroes.js';

export const LEVEL = [0, 1, 3];
export const levelOf = (s, lod) => (s.levels || LEVEL)[Math.max(0, Math.min(2, lod | 0))];

const MID = {
  lady: [18000, [44600, 15400, 900]],
  male: [14000, [31500, 14000, 700]],
  maid: [9000, [18500, 8700, 900]],
};
export const SPECIES = Object.entries(KIT.species).map(([id, s]) => ({
  id,
  kind: s.kind,
  name: s.name,
  height: s.height,
  radius: s.radius ?? +(s.len * 0.9).toFixed(2),
  tris: MID[id]?.[1][1] ?? s.tris ?? 2000,
  lodTris: MID[id]?.[1] ?? s.lodTris,
  variants: s.crowns.length,
  heights: s.heights,
}));
for (const id of HERO_IDS) {
  const h = heroInfo(id);
  SPECIES.push({
    id,
    kind: 'fern',
    name: h.name,
    hero: true,
    height: h.height,
    radius: h.radius,
    tris: h.lodTris[1],
    lodTris: h.lodTris,
    variants: 1,
    heights: h.heights,
  });
}

export function growSync(id, { seed = 1, lod = 1, height, detail, variant, room, face, tone } = {}) {
  if (HERO_IDS.includes(id))
    return [{ name: 'fern-' + id, mat: 'leaf', geometry: growPosed(id, { lod, height }), doubleSided: true }];
  const s = KIT.species[id] || Object.values(KIT.species).find((s) => s.kind === id);
  if (!s) throw new Error('no fern species ' + id);
  const n = s.crowns.length,
    v = variant ?? (Math.abs(Math.floor(seed)) + n - 1) % n,
    C = KIT.crowns[s.crowns[v % n]];
  const lvl = detail ?? levelOf(s, lod);
  const h = height ?? s.height * (C.scale ?? (C.form === 'young' ? 0.8 : 1));
  const out = plant(KIT, C, {
    seed,
    lod: lvl,
    mid:
      detail == null && lvl === 1
        ? (MID[id]?.[0] ?? MID[Object.keys(KIT.species).find((k) => KIT.species[k] === s)]?.[0])
        : 0,
    height: h,
    room,
    face,
    tone,
    jit: seed > n || seed === 0 ? 1 : 0.3,
  });
  return [{ name: 'fern-' + id, mat: 'leaf', geometry: out.geometry, doubleSided: true }];
}
export async function grow(id, opt) {
  return growSync(id, opt);
}
