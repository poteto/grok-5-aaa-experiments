import { SPECS, VARIANTS, variantOf, pickSpec } from '../../trees/specimens.js';
export const CAP = 8192,
  EW = 16;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  sat = (x) => clamp(x, 0, 1),
  mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export function rng(seed) {
  let a = (seed * 2654435761 + 9173) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const b8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
export const pack4 = (a, b, c, d) => (b8(a) | (b8(b) << 8) | (b8(c) << 16) | (b8(d) << 24)) >>> 0;
export function stockModels(kind, variants = VARIANTS) {
  const out = [];
  for (let v = 0; v < variants; v++)
    SPECS.forEach((s, i) => {
      if (s.kind === kind) out.push({ ...variantOf(s, v), stock: i + SPECS.length * v });
    });
  return out;
}
export function stockPick(models, t, r) {
  const i = pickSpec(t, r),
    v = Math.min(VARIANTS - 1, (hsh(((t.id ?? 0) | 0) * 29 + 11) * VARIANTS) | 0);
  let k = models.findIndex((m) => m.stock === i + SPECS.length * v);
  if (k < 0) k = models.findIndex((m) => m.stock === i);
  return k < 0 ? (r * models.length) | 0 : k;
}
export function hsh(i) {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
}
