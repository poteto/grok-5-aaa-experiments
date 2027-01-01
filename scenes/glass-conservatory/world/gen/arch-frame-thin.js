import { FRAME } from './arch-frame-plan.js';
import { SPECIES, crownR, costOf } from './plants-cat.js';
import { noise } from '../plan/lib.js';
const near = (p, x, z, d = 0.6) => Math.hypot(p.x - x, p.z - z) < d;
const T = {
  near,
  size(p, h, species = p.species) {
    const s = SPECIES[species];
    h = Math.max(s.h[0], Math.min(s.h[1], h));
    return { ...p, species, h, r: crownR(species, h), cap: costOf(species, h, p.q ?? 0.5), crown: undefined };
  },
  thin(p, sp) {
    if (p.species === 'ficus2') return T.size(p, 2.6, 'areca');
    if (p.species === 'fig' && p.crown)
      return {
        ...p,
        r: 3.6,
        crown: p.crown
          .filter((c) => c[0] < -2 && c[2] > 0)
          .map((c) => [Math.min(c[0], -3.3), c[1] - 0.6, c[2], c[3] * 0.9]),
      };
    if (p.species === 'kentia' && (near(p, 4.0, -5.8, 0.2) || near(p, 4.6, 6.0, 0.2))) return p;
    if (sp.group === 'climb' && p.x > -5) return null;
    if (p.h > 2.6 && sp.cls <= 2) return T.size(p, (p.x < -3.5 ? 3.0 : 2.3) + 0.6 * noise(p.x, p.z, 5));
    return p;
  },
};
const inF = (x, y, z) => {
  if (z < -9.25) {
    let d = 9;
    for (const b of FRAME.wingOpen || []) d = Math.min(d, bd(x, y, z, b));
    return d;
  }
  let d = 9;
  for (const b of FRAME.solid || []) d = Math.min(d, bd(x, y, z, b));
  for (const b of FRAME.open || []) d = Math.min(d, bd(x, y, z, b));
  for (const c of FRAME.columns || []) {
    const q = Math.hypot(x - c[0], z - c[1]) - (c[2] || 0.1) - 0.1;
    if (q < d) d = q;
  }
  return FRAME.solidD ? Math.min(d, FRAME.solidD(x, y, z)) : d;
};
const bd = (x, y, z, b) => {
  const a = Math.max(b[0] - x, x - b[3]),
    c = Math.max(b[1] - y, y - b[4]),
    e = Math.max(b[2] - z, z - b[5]);
  return a > 0 || c > 0 || e > 0 ? Math.hypot(Math.max(a, 0), Math.max(c, 0), Math.max(e, 0)) : Math.max(a, c, e);
};
export const frameD = inF;
export function framePlants(plants, env) {
  const out = [];
  for (const p0 of [
    ...plants,
    ...(FRAME.add || []).map((a, k) =>
      T.size(
        { q: 0.6, seed: 900 + k, I: 0.7, moist: 0.5, age: 0.5, stress: 0.1, care: 0.7, ...a, y: env.ground(a.x, a.z) },
        a.h,
      ),
    ),
  ]) {
    const sp = SPECIES[p0.species];
    if (!sp || p0.z < -9.25 || p0.pot) {
      out.push(p0);
      continue;
    }
    let p = FRAME.plant(p0, sp, T);
    if (!p) continue;
    if (
      sp.cls <= 3 &&
      (FRAME.columns || []).some((c) => near(p, c[0], c[1], (c[2] || 0.1) + (sp.cls <= 1 ? 0.5 : 0.25)))
    )
      continue;
    out.push(p);
  }
  return out;
}
