export const LOOK = [
  [1, 0.8],
  [1.1, 1],
  [1.1, 1.3],
  [0.8, 0.6],
  [1.0, 0.8],
  [0.8, 0.6],
  [0.9, 0.9],
  [0.9, 0.7],
  [0, 0],
];
export const KIND = { meander: 0, cups: 1, lobes: 2, porites: 3, acro: 4, verr: 5, table: 6, crust: 7, dead: 8 };
const L = (kind, per, n, keep, open, o = {}) => ({ kind: KIND[kind], name: kind, per, n, keep, open, amp: 1, ...o });
const SOFT = { style: 1, folds: { gap: 0.9, vary: 0.35, width: 0.64 }, span: 0.2 };
export const FINE = [
  L('porites', 16, 60, 0.8, 0.8),
  L('cups', 15, 6, 0.3, 0.4),
  L('cups', 19, 6, 0.3, 0.4, { style: 2 }),
  L('meander', 20, 6, 0.3, 0.4),
  L('lobes', 21, 5, 0.4, 0.45),
  L('acro', 25, 20, 0.35, 0.5),
  L('verr', 25, 24, 0.6, 0.7),
  L('table', 14, 36, 0.5, 0.7),
  L('cups', 16, 6, 0.5, 0.6, { style: 1 }),
  L('crust', 12, 54, 0.7, 0.75),
  L('dead', 16, 56, 0.9, 0.9),
  L('meander', 21, 7, 0.3, 0.4),
  L('table', 14, 36, 0.5, 0.7),
  L('porites', 20, 120, 0.8, 0.8),
  L('meander', 12.5, 6.6, 0.15, 0.2, SOFT),
  L('cups', 21, 6.5, 0.25, 0.35, { live: 1, span: 0.08, gain: 1.1 }),
  L('cups', 21, 6.5, 0.3, 0.4, { style: 2, live: 1, span: 0.1 }),
  L('meander', 12.5, 6.6, 0.15, 0.2, SOFT),
  L('acro', 28, 32, 0.1, 0.2, { live: 1 }),
  L('porites', 20, 100, 0.8, 0.8, { live: 1 }),
  L('acro', 30, 32, 0.15, 0.25, { style: 1, live: 1 }),
  L('table', 14, 16, 0.55, 0.55, { live: 1, gain: 1.3, ogain: 1.45, cav: 0.12, span: 0.02 }),
];
