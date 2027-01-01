import { mix3, clamp, smoothstep } from '../../engine/math.js';
import { makeNoise } from '../../engine/noise.js';

export const REGION = {
  body: 0,
  head: 1,
  ear: 2,
  leg: 3,
  tail: 4,
  white: 5,
  muzzle: 6,
  nose: 7,
  eye: 8,
  pad: 9,
  innerEar: 10,
};

export const MAT = { skin: 0, eye: 1, nose: 2, lip: 3, claw: 8, pad: 9 };

export const PALETTE = {
  russet: { root: [0.21, 0.11, 0.066], tip: [0.5, 0.2, 0.08] },
  deep: { root: [0.16, 0.085, 0.055], tip: [0.39, 0.155, 0.066] },
  buff: { root: [0.32, 0.21, 0.135], tip: [0.62, 0.37, 0.2] },
  grizzle: { root: [0.2, 0.135, 0.098], tip: [0.43, 0.245, 0.145] },
  cream: { root: [0.46, 0.36, 0.27], tip: [0.7, 0.56, 0.42] },
  white: { root: [0.58, 0.52, 0.45], tip: [0.78, 0.73, 0.66] },
  dark: { root: [0.035, 0.026, 0.022], tip: [0.045, 0.032, 0.026] },
  brown: { root: [0.08, 0.05, 0.036], tip: [0.13, 0.075, 0.048] },
};

export const noise = makeNoise(41);

export function coat(c = PALETTE.russet, o = {}) {
  return {
    len: 0.058,
    density: 1.15,
    clump: 0.5,
    stiff: 0.65,
    comb: [-1, -0.3, 0],
    root: c.root.slice(),
    tip: c.tip.slice(),
    region: 0,
    mat: 0,
    loc: [0, 0, 0],
    ...o,
  };
}
export function tint(s, c, t) {
  t = clamp(t, 0, 1);
  s.root = mix3(s.root, c.root, t);
  s.tip = mix3(s.tip, c.tip, t);
  return s;
}
export function shade(s, k) {
  s.root = s.root.map((v) => v * k);
  s.tip = s.tip.map((v) => v * k);
  return s;
}
export function blendCoat(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const L = (x, y) => x + (y - x) * t,
    d = t < 0.5 ? a : b;
  return {
    len: L(a.len, b.len),
    density: L(a.density, b.density),
    clump: L(a.clump, b.clump),
    stiff: L(a.stiff, b.stiff),
    comb: mix3(a.comb, b.comb, t),
    root: mix3(a.root, b.root, t),
    tip: mix3(a.tip, b.tip, t),
    region: d.region,
    mat: d.mat,
    loc: d.loc,
  };
}
export { smoothstep as ss };
