import { part } from './spent.js';
part(({ eng, G, M, assets, step, drop, count, share, tally }) => {
  step('mesh', () => {
    const __l = [];
    for (const a of assets) __l.push(a.g.attr, a.g.P, a.g.idx, a.ch?.idx, a.ch?.order, a.g.ch?.idx, a.g.ch?.order);
    for (const a of assets) {
      drop(a.g, 'attr', 'P', 'idx');
      for (const c of [a.ch, a.g.ch]) drop(c, 'idx', 'order');
    }
    globalThis.__mf?.(...__l);
  });
});
