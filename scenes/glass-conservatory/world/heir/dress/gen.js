import { PLAN } from '../plan.js';
import { SITES, groundH } from '../../layout.js';
import { RING } from '../../gen/arch-frame-plan.js';
import { Yard, aimZ } from './kit.js';
import { GROUPS } from './groups.js';
import { LAYOUT } from './layout.js';
import { nursery } from './nursery.js';
import { scatterLitter } from './litter.js';
import { survey } from '../../anim/survey.js';

export const GIRDER = RING.y - 0.04 - RING.g;
export const onRing = (deg) => {
  const t = (deg * Math.PI) / 180;
  return [RING.cx + RING.ai * Math.cos(t), RING.cz + RING.bi * Math.sin(t)];
};

export function pick() {
  const off = new Set(PLAN.dressOff || []);
  return [...(PLAN.dress || LAYOUT), ...(PLAN.dressAdd || [])].filter((e) => e && !off.has(e.id) && GROUPS[e.kind]);
}

export async function pack(list = pick()) {
  const t0 = performance.now(),
    Y = new Yard(await nursery());
  for (const e of list) {
    if (e.kind === 'hang') {
      const [x, z] = onRing(e.deg),
        y = e.y ?? 2.6;
      Y.group(e.id, x, z, 0, (g) => GROUPS.hang(g, { ...e, hang: GIRDER - y + 0.02 }), { y, hang: e.deg });
      continue;
    }
    const [x, z] = e.at,
      f = e.face || [0, 1],
      y = e.y ?? Math.max(0, Math.min(0.3, groundH(x, z)));
    Y.group(e.id, x, z, aimZ(f[0], f[1]), (g) => GROUPS[e.kind](g, e), { y: y < 0.03 ? 0 : y, clear: e.clear || 0 });
  }
  const D = Y.done();
  if (D.leaf.wind) survey([{ mat: 'leaf', geometry: D.leaf }]);
  const keep = (SITES || []).filter((s) => s.to && s.center && !s.hidden).map((s) => [s.to[0], s.to[2], 0.62]);
  D.litter = scatterLitter(D.litter, keep);
  let tris = D.leaf.index.length / 3;
  for (const g of D.groups) for (const p of g.parts) tris += p.geometry.index.length / 3;
  D.stats = {
    groups: D.groups.length,
    things: D.count,
    tris,
    leafTris: D.leaf.index.length / 3,
    sprays: Y.G.K.count,
    litter: D.litter.items.length,
    ms: Math.round(performance.now() - t0),
  };
  return D;
}

export async function generate(rng, opts = {}) {
  if (opts.draft || opts.dress === 0 || typeof WorkerGlobalScope === 'undefined') return [];
  return [
    {
      name: 'sprays-hrDress',
      mat: 'leaf',
      records: {
        kind: 'sprays',
        leaves: new Float32Array(0),
        sprays: new Float32Array(0),
        pals: [],
        hrKeep: true,
        hrDress: await pack(),
      },
    },
  ];
}
export const GENS = { hrDress: generate };
