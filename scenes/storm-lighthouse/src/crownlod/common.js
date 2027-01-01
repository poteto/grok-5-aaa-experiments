import CFG from './config.js';
import { WATER_WGSL } from './water.js';
export const AMP = CFG.bold ? 3.2 : 2.2;
export const COMMON_WGSL = /* wgsl */ `
struct LodIn {
  P: vec3f,
  N: vec3f,
  fp: f32,
  amp: f32,
  dmg: f32,
  curv: f32,
  cav: f32,
  wear: f32,
  fresh: f32,
  flow: f32,
  expo: f32,
  turf: f32,
  cover: f32,
  face: u32,
};
struct LodOut {
  h: f32,
  n: vec3f,
  ao: f32,
  sh: f32,
  alb: vec3f,
  fresh: f32,
  wet: f32,    // -1 drier .. +1 wetter (standing water in hollows)
};
fn lodNone(I: LodIn) -> LodOut { return LodOut(0.0, I.N, 1.0, 1.0, vec3f(1.0), 0.0, 0.0); }
fn lodKeep(s: f32, fp: f32) -> f32 { return smoothstep(1.5, 4.0, s / max(fp, 1e-4)); }
fn lodBox(p: vec2f, lo: vec2f, hi: vec2f, f: f32) -> f32 {
  let a = smoothstep(lo - f, lo, p) * (1.0 - smoothstep(hi, hi + f, p)); return a.x * a.y;
}
${WATER_WGSL}
fn lodAmp(P: vec3f) -> f32 { return mix(${AMP.toFixed(2)}, 0.12, lodWater(P)); }
fn lodZone(P: vec3f, fresh: f32, cav: f32) -> f32 {
  let a = volNoise(P / 70.0 + vec3f(0.31, 0.17, 0.53)).a; let b = volNoise(P / 23.0 + vec3f(0.71, 0.4, 0.1)).a;
  let bias = 0.05 * smoothstep(66.0, 76.0, P.x) * (1.0 - smoothstep(-62.0, -52.0, P.z));
  return saturate(0.5 + bias + (a * 0.75 + b * 0.25 - 0.5) * 1.5 + (fresh - 0.25) * 0.1 + (cav - 0.3) * 0.05);
}
`;
