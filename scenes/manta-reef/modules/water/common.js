import { COLOR_SLOTS, COLOR_WGSL } from './color.js';

export const TAB_N = 48;
export const TAB_STEP = 0.75;
export const WATER_UNIFORM_SIZE = (64 + TAB_N * 2 + 2 + COLOR_SLOTS + 3) * 16;

export const WU = {
  a: 0,
  b: 1,
  bb: 2,
  Kd: 3,
  betaD: 4,
  cEff: 5,
  msW: 6,
  Rinf: 7,
  sunE: 8,
  skyE: 9,
  sunDirW: 10,
  sunDirA: 11,
  bottom: 12,
  bottom2: 13,
  caus: 14,
  caus2: 15,
  sliceZ: 16,
  casc: 17,
  swell: 18,
  surge: 28,
  surge2: 29,
  misc: 30,
  shadowQ: 31,
  vol: 32,
  sky: 33,
  tabP: 34,
  wb: 35,
  veil: 36,
  look: 39,
  cam: 40,
  camInv: 43,
  look2: 44,
  look3: 45,
  ambDir: 46,
  veilInv: 56,
  light: 55,
  refl: 47,
  light2: 48,
  light3: 49,
  veilF: 50,
  surf: 51,
  surf3: 54,
  near2: 53,
  clear: 60,
  mid: 61,
  look4: 62,
  body: 63,
  tab: 64,
  ctab: 64 + TAB_N,
  win: 64 + TAB_N * 2,
  win2: 65 + TAB_N * 2,
  col: 66 + TAB_N * 2,
  more: 66 + TAB_N * 2 + COLOR_SLOTS,
  surf2: 52,
};

export const WATER_STRUCT_WGSL = `
struct WaterU {
  a: vec4f, b: vec4f, bb: vec4f, Kd: vec4f, betaD: vec4f, cEff: vec4f, msW: vec4f, Rinf: vec4f,
  sunE: vec4f, skyE: vec4f, sunDirW: vec4f, sunDirA: vec4f,
  bottom: vec4f, bottom2: vec4f, caus: vec4f, caus2: vec4f, sliceZ: vec4f, casc: vec4f,
  swell: array<vec4f, 10>,
  surge: vec4f, surge2: vec4f, misc: vec4f, shadowQ: vec4f, vol: vec4f, sky: vec4f, tabP: vec4f,
  wb: vec4f, veil: array<vec4f, 3>, look: vec4f, cam: array<vec4f, 3>, camInv: vec4f, look2: vec4f, look3: vec4f, ambDir: vec4f, refl: vec4f, light2: vec4f, light3: vec4f, veilF: vec4f, surf: vec4f, surf2: vec4f, near2: vec4f, surf3: vec4f, light: vec4f,
  veilInv: array<vec4f, 4>, clear: vec4f, mid: vec4f, look4: vec4f, body: vec4f,
  tab: array<vec4f, ${TAB_N}>, ctab: array<vec4f, ${TAB_N}>, win: vec4f, win2: vec4f,
  col: array<vec4f, ${COLOR_SLOTS}>,
  more: array<vec4f, 3>,
};
`;

export const BANDS_WGSL = `
//
fn bandsToRgb(c: vec4f) -> vec3f {
  return vec3f(dot(c, vec4f(0.844, 1.203, -1.034, -0.011)),
               dot(c, vec4f(-0.127, -0.030, 1.369, -0.211)),
               dot(c, vec4f(-0.027, 0.165, -0.414, 1.281)));
}
fn rgbToBands(c: vec3f) -> vec4f {
  return max(vec4f(dot(c, vec3f(0.776, 0.098, 0.105)),
                   dot(c, vec3f(0.346, 0.613, 0.051)),
                   dot(c, vec3f(0.080, 0.785, 0.134)),
                   dot(c, vec3f(-0.012, 0.202, 0.808))), vec4f(0.0));
}
//
//
fn gamutClip(c: vec3f) -> vec3f {
  let m = min(c.r, min(c.g, c.b));
  if (m >= 0.0) { return c; }
  let l = max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 0.0);
  let t = l / max(l - m, 1e-6);
  return max(mix(vec3f(l), c, t), vec3f(0.0));
}
fn bandsToRgbSafe(c: vec4f) -> vec3f { return gamutClip(bandsToRgb(c)); }
//
fn camToRgb(c: vec4f) -> vec3f { return vec3f(dot(W.cam[0], c), dot(W.cam[1], c), dot(W.cam[2], c)); }
//
fn camToBands(c: vec3f) -> vec4f { return rgbToBands(vec3f(max(c.r - W.camInv.x * c.g + W.camInv.y * c.b, 0.0), c.g, c.b)); }
fn veilToRgb(c: vec4f) -> vec3f { return vec3f(dot(W.veil[0], c), dot(W.veil[1], c), dot(W.veil[2], c)); }

`;

export const FLOOR_WGSL =
  `
//
//
//
fn redFloorWeight(refc: vec3f) -> f32 {
  return smoothstep(0.30, 0.75, refc.g / max(refc.b, 1e-5));
}
//
//
fn redFloor(c: vec3f, fl: f32) -> vec3f {
  let f = fl * max(c.g, 0.0);
  let k = 0.06 * max(c.g, 0.0) + 1e-6;
  let d = c.r - f;
  let r = f + 0.5 * (d + sqrt(d * d + k * k));
  return vec3f(max(r, c.r), c.g, c.b);
}
//
//
fn wNearW(r: f32) -> f32 {
  let x = clamp((r - W.light2.y) / (W.light2.z - W.light2.y), 0.0, 1.0);
  return W.light2.x * (1.0 - x * mix(1.0, x, W.near2.w));
}
//
//
fn wPath(r: f32) -> f32 { return r - W.clear.x * r * exp(-r / W.clear.y); }
//
fn wMidW(r: f32) -> f32 { return smoothstep(W.mid.x, W.mid.y, r) * (1.0 - smoothstep(30.0, 70.0, r)); }
` +
  COLOR_WGSL +
  `
//
fn wFinish(src: vec3f, L: vec4f, r: f32) -> vec3f { return wColFinish(src, L, r); }
`;

export const EXPINT_WGSL = `
//
fn expInt(k: vec4f, r: f32) -> vec4f {
  let kr = k * r;
  let small = abs(kr) < vec4f(1e-3);
  let safeK = select(k, vec4f(1.0), small);
  return select((1.0 - exp(-kr)) / safeK, r * (1.0 - 0.5 * kr), small);
}
`;

export const PHASE_WGSL = `
fn hgPhase(c: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-6), 1.5));
}
fn phaseWater(c: f32) -> f32 {
  //
  let cc = min(c, 0.99939);
  return 0.4563 * hgPhase(cc, 0.9883) + 0.5415 * hgPhase(cc, 0.8775) + 0.0022 * hgPhase(cc, -0.5801);
}
//
//
//
fn phaseWaterVeil(c: f32) -> f32 {
  let cc = min(c, 0.99939);
  let p = W.misc.y * 0.4563 * hgPhase(cc, 0.9883) + 0.5415 * hgPhase(cc, 0.8775) + 0.0022 * hgPhase(cc, -0.5801);
  let cap = W.shadowQ.x;
  return p / (1.0 + p / cap);
}
`;

export const SWELL_WGSL = `
//
fn swellSurface(W: WaterU, x: vec2f, t: f32) -> vec3f {
  var r = vec3f(0.0);
  for (var j = 0; j < 5; j++) {
    let A = W.swell[2 * j]; let B = W.swell[2 * j + 1];
    let psi = A.z * t - dot(A.xy, x) + B.x;
    let a = A.w * W.surge.w;
    r.x += a * cos(psi);
    r.y += a * sin(psi) * A.x;
    r.z += a * sin(psi) * A.y;
  }
  return r;
}
`;
