import { MW, MK, MH, BLOOP, LLOOP } from '../anim/table.js';
import { SHAPE_WGSL } from './bend-wgsl.js';
const f = (v) => (+v).toFixed(5);
const row = (r) => `((${r}) + 0.5) / ${MH}.0`;

export const SPRAY_WGSL = /* wgsl */ `
${SHAPE_WGSL('sd')}
fn saRow(u: f32, r: f32) -> vec4f { return spdTabWrap(vec2f(u, ${row('r')})); }

fn sprayAirLevel(wp: vec3f, t: f32) -> f32 {
  if (F.wind.z <= 0.0 || animAir.dA.x <= 0.0) { return 0.0; }
  let B = draftBend(wp, t - 0.1, 3u);
  return (0.12 * animAir.dA.w + 1.3 * B.w) * sdHush(wp) * animAir.dF.x * min(animAir.dC.y * 1.5, 1.0);
}

fn sprayCarry(base: vec3f, t: f32) -> vec3f {
  if (F.wind.z <= 0.0 || animAir.dA.x <= 0.0 || animAir.dE.w <= 0.0) { return vec3f(0.0); }
  let nz = sdNoise(base * 0.8);
  let B = draftBend(base, t - 0.12 - 0.12 * nz, 1u);
  let view = sdView(base);
  let a = 0.05 * animAir.dE.w * (0.75 + 0.35 * nz) * smoothstep(0.1, 1.8, base.y) * view.x * sdHush(base);
  let o = B.xyz * a; let l = length(o);
  let k = sdCeil(l, view.y * 0.35) / max(l, 1e-5);
  return o * (k * sdTone());
}

fn sprayAir(base: vec3f, tip: vec3f, flex: f32, freq: f32, phase: f32, grp: f32, share: f32, t: f32) -> vec4f {
  if (F.wind.z <= 0.0 || animAir.dA.x <= 0.0) { return vec4f(0.0); }
  let wp = (base + tip) * 0.5;
  let g = fract(grp * 0.618034 + 0.21); let h = fract(phase * 7.13 + 0.37);
  let ax = tip - base; let len = max(length(ax), 1e-3); let n = ax / len;
  let hang = n.y < -0.6;
  var fam = select(3u, 0u, freq < 2.0 || len > 0.5); if (hang) { fam = 2u; }
  let B = draftBend(wp, t - (0.08 + 0.22 * g + 0.12 * h) * animAir.dD.z, fam);
  let view = sdView(wp); let still = sdHush(wp);
  let soft = 0.5 + 1.8 * flex;
  let a = (0.045 + 0.2 * len) * soft * share * (0.6 + 0.8 * h) * animAir.dE.z * view.x * still * select(1.0, 0.8, hang);
  var o = B.xyz * (a * sdWake(B.w / sqrt(max(animAir.dA.x, 0.1)), mix(h, g, 0.6)));
  let up = vec3f(0.0, 1.0, 0.0);
  let side = normalize(cross(n, up) + vec3f(1e-3, 0.0, 0.0));
  let om = 6.2832 * clamp(freq, 0.8, 1.8);
  o += (side * sin(t * om + h * 6.28) + up * (0.6 * sin(t * om * 0.77 + g * 6.28))) * (0.18 * a * B.w * animAir.dD.w * draftQuick());
  o += (side * sin(t * 2.1 + h * 40.0 + g * 9.0)) * (0.03 * a * animAir.dA.w * (1.0 - draftCast) * smoothstep(0.2, 1.0, sin(t * 0.7 + g * 20.0)));
  o -= n * dot(o, n) * 0.85;
  let l = length(o);
  let top = max(min(0.4 * len * (0.5 + flex * 1.5) * (1.0 + 0.45 * animAir.dE.x), view.y * 0.7), 1e-4);
  if (l > 1e-6) { o *= sdCeil(l, top) / l; }
  let tw = clamp(dot(o, side) / max(len, 0.2), -0.5, 0.5) * (0.4 + flex * 1.5);
  return vec4f(o, tw) * sdTone();
}

fn leafFlutter(seed: f32, amount: f32, energy: f32, t: f32) -> f32 {
  if (energy <= 0.001 || amount <= 0.0) { return 0.0; }
  let h = fract(seed * vec3f(0.7548, 1.3247, 2.2361) + vec3f(0.13, 0.71, 0.29));
  let wake = smoothstep(0.15 + 0.6 * h.z, 0.6 + 0.7 * h.z, energy) + 0.5 * step(0.93, h.z) * saturate(energy * 6.0);
  if (wake <= 0.01) { return 0.0; }
  let q = saRow(t * (0.85 + 0.3 * h.y) / ${f(LLOOP)} + h.x * 7.0, ${5 * MK}.0 + (1.0 + floor(h.y * 2.99)) * 4.0 + floor(h.x * 3.99));
  return clamp((q.x * 0.6 + q.y * 0.6) * 0.09 * (0.5 + amount) * min(wake, 1.2) * (0.6 + 0.8 * h.x), -0.25, 0.25) * sdTone();
}
`;
