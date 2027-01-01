export const LOOKK = { host: 0.0, fluor: 0.0, tone: 0.0 };
export const WALL = { keep: 0, model: 0, gain: 1.0, knee: 2.3 };
export const LAYERS = [];
import { HUE_WGSL } from '../monument/cover-hue.js';
export const WGSL = HUE_WGSL;
export const DENS = '';

export const ALBEDO = `
if (a.z > 0.02 && !isBr && morph.x > 0.5 && (lay < 5 || lay == 9 || lay == 11)) {
  let live = luminance(SKEL * exp(-body4.rgb)) * morph.x * k_gain();
  let t0 = mix(vec3f(1.45, 1.0, 0.62), vec3f(1.6, 1.0, 0.7), smoothstep(0.35, 0.65, dc.w));
  let turf = t0 / luminance(t0) * (live * 0.5) * (0.7 + 0.6 * dc.z);
  alb *= 1.0 + 0.18 * smoothstep(0.15, 0.45, a.z) * (1.0 - dead);
  alb = mix(alb, turf, dead);
}`;

export const LIGHT = `
if (k_roll() > 0.0) {
  let rl0 = max(luminance(col), 1e-6); let rk0 = select(1.1, 2.0, isBr) * coverMid();
  if (rl0 > rk0) { let ov = rl0 - rk0; col *= (rk0 + ov / (1.0 + k_roll() * select(1.0, 0.6, isBr) * ov / rk0)) / rl0; }
}`;
export const TUNE = {};

export const BODY = {
  on: 1,
  gain: 1.5,
  body: 0.85,
  sky: 1.15,
  skyG: 1.05,
  sun: 0.55,
  sunG: 1.45,
  crowd: 0.75,
  bounce: 1.5,
  rough: 1.0,
  cav: 1.0,
  pig: 1.0,
  tip: 1.0,
  thru: 0.7,
  fill: 1.1,
  sat: 1.0,
  solid: 0.9,
  under: 0.8,
  wrap: 0.2,
  dbg: 0,
  form: 0.95,
  own: 0.65,
  limb: 0.9,
  grain: 1.3,
  tipLen: 0.85,
  crown: 0.5,
  amb: 1.15,
  glow: 1.0,
  fall: 0.4,
  deep: 0.9,
  roll: 0.8,
};

export const LIMB_PIXEL = 9;
export const BODY_KEYS = Object.keys(BODY);

export const packBody = (mean = {}) => {
  const a = new Float32Array(36);
  BODY_KEYS.forEach((k, i) => (a[i] = BODY[k]));
  a[32] = mean.sky || 0.5;
  a[33] = mean.sun || 0.5;
  a[34] = mean.occ || 0.4;
  return a;
};
export const BODY_WGSL =
  BODY_KEYS.map((k, i) => `fn k_${k}() -> f32 { return tknob[${i >> 2}][${i & 3}]; }`).join('\n') +
  '\nfn k_mean() -> vec3f { return tknob[8].xyz; }';
