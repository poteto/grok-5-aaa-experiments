import { part } from './spent.js';
part(({ eng, G, M, assets, step, drop, count, share, tally }) => {
  step('staging', () => {
    const l = [];
    for (const a of assets)
      for (const s of a.lod?.slots || [])
        if (!s.keepSpent) for (const k of ['buf', 'sbuf']) if (s[k] instanceof Uint32Array) l.push([s, k]);
    for (const c of G.__denseSuit?.carriers || [])
      for (const D of c.recs || []) if (D.out instanceof Uint32Array && !D.keepSpent && !D.x13d) l.push([D, 'out']);
    share(l);
  });
});
