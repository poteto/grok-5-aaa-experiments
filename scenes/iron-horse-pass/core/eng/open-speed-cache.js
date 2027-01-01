//
const E0 = { gap: 1.3, cap: 0.8, slices: 32, first: 10, quick: 0.45, lead: 0.15, need: 16 };
export const EASE = [
  { ...E0, t0: 0, t1: 4.5, gap: 1.2, cap: 0.75 },
  { ...E0, t0: 4.5, t1: 7.5, gap: 1.5, cap: 0.5, need: 18 },
  { ...E0, t0: 7.5, t1: 12.5, gap: 1.4, cap: 0.6, need: 18 },
  { ...E0, t0: 12.5, t1: 16, gap: 1.2, cap: 0.75 },
  { ...E0, t0: 16, t1: 18.5, gap: 1.5, cap: 0.7, need: 22 },
  { ...E0, t0: 18.5, t1: 22.3, gap: 1.8, cap: 1.0, slices: 40, first: 12, quick: 0.5, lead: 0.2, need: 24 },
  { ...E0, t0: 22.3, t1: 24.7, gap: 1.4, cap: 0.5, need: 16 },
  { ...E0, t0: 24.7, t1: 26.8, gap: 1.4, cap: 1.0, slices: 40, first: 8, quick: 0.35, lead: 0.2, need: 24 },
  { ...E0, t0: 26.8, t1: 36, gap: 1.3, cap: 0.8, slices: 36, need: 22 },
];
//
const W = [
  [/^wear\.track/, 7],
  [/^dress-banks/, 4],
  [/^dress-rim/, 3.5],
  [/^ledge-veg/, 7],
  [/^corefloor/, 14],
  [/^trees-grove/, 5],
  [/^close-trees/, 2.5],
  [/^land$/, 1.7],
  [/^ledge$/, 0.7],
  [/^works\.skin/, 1.8],
  [/^(bold|horn)/, 0.3],
  [/^stands-far/, 0.6],
];
const memo = new Map();
export function weight(l = '') {
  let w = memo.get(l);
  if (w === undefined) memo.set(l, (w = W.find((e) => e[0].test(l))?.[1] ?? 1));
  return w;
}
