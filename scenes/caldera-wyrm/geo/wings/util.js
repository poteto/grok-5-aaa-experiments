export const pcg = (v) => {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const w = Math.imul((s >>> ((s >>> 28) + 4)) ^ s, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
};
export const h21 = (x, y) => (pcg((x | 0) ^ pcg(((y | 0) + 1013904223) >>> 0)) >>> 8) / 16777216;
export const hdh = (i, s) => h21(Math.floor(i) + 4096, Math.trunc(s * 9973));
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const ss = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export const G = (x, c, w) => {
  const t = (x - c) / w;
  return Math.exp(-t * t);
};
export const hdn = (x, s) => {
  const i = Math.floor(x),
    f = x - i;
  return mix(hdh(i, s), hdh(i + 1, s), f * f * (3 - 2 * f));
};
export const TAU = 6.2831853;
export const wrapA = (a) => a - TAU * Math.floor(a / TAU + 0.5);
export const wrapT = (a) => a - Math.floor(a + 0.5);
export function rng(s) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function n1(x, s) {
  const i = Math.floor(x),
    f = x - i;
  return mix(h21(i, s), h21(i + 1, s), f * f * (3 - 2 * f)) * 2 - 1;
}
const F32 = new Float32Array(1),
  U32 = new Uint32Array(F32.buffer);
export function h16(v) {
  F32[0] = v;
  const x = U32[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112,
    m = x & 0x7fffff;
  if (e <= 0) return s;
  if (e > 30) return s | 0x7bff;
  return s | (e << 10) | (m >>> 13);
}
export const p16 = (a, b) => (h16(a) | (h16(b) << 16)) >>> 0;
const s8 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127) & 255;
export const p8 = (a, b, c, d) => (s8(a) | (s8(b) << 8) | (s8(c) << 16) | (s8(d) << 24)) >>> 0;
