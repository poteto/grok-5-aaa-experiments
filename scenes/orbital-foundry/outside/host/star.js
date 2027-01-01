//
import { L } from '../layout.js';

export const HULL_FRAME = {
  axis: [1, 0, 0],
  origin: [L.ship.x0, 0, 0],
  radius: L.ship.r,
  length: L.ship.x1 - L.ship.x0,
  belly: [0, -1, 0],
};
const PIECE = { steel: 'steel', tiles: 'tiles', visor: 'suit', suit: 'suit', shell: 'suit' };
const FAMILY = {
  steel: 'steel',
  tiles: 'tiles',
  tile: 'tiles',
  visor: 'visor',
  suit: 'suit',
  hard: 'shell',
  shell: 'shell',
};

function guess(p, slot) {
  if (p.shipSkin) {
    const r = String(p.shipSkin),
      hull = r.startsWith('hull');
    if (/Steel$/.test(r))
      return hull
        ? { family: 'steel', kind: 'hull', ring: L.ship.ring, ...HULL_FRAME }
        : { family: 'steel', kind: r.startsWith('flap') ? 'flap' : 'fitting' };
    if (/Tile$/.test(r))
      return hull
        ? { family: 'tiles', kind: 'hull', size: 0.25, ...HULL_FRAME }
        : r.startsWith('flap')
          ? { family: 'tiles', kind: 'flap', size: 0.25 }
          : null;
    return null;
  }
  let fam = FAMILY[p.skin];
  if (!fam && (slot === 'astro' || slot === 'gear') && /visor/i.test(p.name || '')) fam = 'visor';
  if (!fam) return null;
  if (fam === 'visor') return { family: 'visor', tint: [1.0, 0.8, 0.62] };
  if (fam === 'steel' || fam === 'tiles')
    return slot === 'ship' || slot === 'skin' ? { family: fam, kind: 'hull', ...HULL_FRAME } : { family: fam };
  return { family: fam };
}

/*                                                                                                                */
export function autoTag(items, on, skip = []) {
  let n = 0;
  const seen = new Set();
  for (const it of items) {
    if (skip.includes(it.slot)) continue;
    for (const m of [].concat(it.model)) {
      if (!m?.parts || seen.has(m) || m.meta?.fxSurface !== undefined) continue;
      seen.add(m);
      for (const p of m.parts) {
        if (p.fxSurface !== undefined) continue;
        const g = guess(p, it.slot);
        if (g && on.includes(PIECE[g.family])) {
          p.fxSurface = g;
          n++;
        }
      }
    }
  }
  return n;
}
