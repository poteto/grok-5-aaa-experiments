import { part } from './spent.js';
part(({ eng, G, M, assets, step, drop, count, share, tally }) => {
  //                          's share of their uploaded arrays, as lib/lod_soft.js does for other characters.
  step('suits', () => {
    for (const c of G.__denseSuit?.carriers || [])
      for (const D of c.recs || []) {
        const h = D.h;
        if (D.keepSpent || !h?.committed || h.dirty || !D.scene || h.au?.length !== D.nV * 8 || D.nV <= D.n0) continue;
        const k = Math.max(1, D.n0),
          au = h.au.slice(0, k * 8),
          rest = h.pos.slice(0, k * 3),
          idx = h.idx.slice(0, D.baseCount),
          own = D.R.C.owner.slice(0, k);
        tally(
          h.au.byteLength +
            h.pos.byteLength +
            h.idx.byteLength +
            D.R.C.owner.byteLength -
            au.byteLength -
            rest.byteLength -
            idx.byteLength -
            own.byteLength,
        );
        if (h.ch && h.soft.rest === h.pos) {
          globalThis.__mf?.(h.au, h.pos, h.idx, D.R.C.owner);
        }
        h.au = au;
        h.af = new Float32Array(au.buffer);
        h.pos = rest;
        h.soft.rest = rest;
        h.idx = idx;
        D.R.C.owner = own;
      }
  });
});
