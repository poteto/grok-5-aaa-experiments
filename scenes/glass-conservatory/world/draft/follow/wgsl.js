import { L } from '../../plan/ground.js';

const f = (v) => (+v).toFixed(5);

export const PAD = { x0: -4, z0: -4, step: 0.002, share: 0.04, travel: 0.06, rock: 0.02, turn: 0.15 };

export const EXTRA_WGSL = /* wgsl */ `
const dfWater: f32 = ${f(L.water ?? -0.22)};
var<private> dfTilt: vec2f;
fn dfPad(wp: vec3f, c: vec2f, h: vec4f, reach: f32, rock: f32, turn: f32, B: vec4f, t: f32) -> vec3f {
  let g = min(draftGain(), 1.6) * min(animAir.dH.x, 1.5); let ph = h * 6.2832;
  let idle = vec2f(sin(t * (0.5 + 0.3 * h.y) + ph.z) + 0.5 * sin(t * 1.07 + ph.w), sin(t * (0.43 + 0.3 * h.z) + ph.y) + 0.5 * sin(t * 0.93 + ph.x));
  let veer = (h.z - 0.5) * 0.7;
  var d = vec2f(B.x - B.z * veer, B.z + B.x * veer) * reach + idle * (reach * 0.08);
  let l = length(d); let top = reach * 1.15 + 0.003;
  d *= inverseSqrt(sqrt(1.0 + (l * l / (top * top)) * (l * l / (top * top))));
  let side = select(-1.0, 1.0, h.w > 0.5);
  let push = clamp(select(dot(B.xz, vec2f(0.8, 0.6)), B.y, animAir.dH.z > 0.5), -1.1, 1.1);
  let yaw = turn * (side * push + 0.2 * sin(t * (0.6 + 0.3 * h.w) + ph.x));
  let cs = cos(yaw); let sn = sin(yaw);
  let r = wp.xz - c; let r2 = vec2f(r.x * cs - r.y * sn, r.x * sn + r.y * cs);
  let act = min(B.w, 1.3);
  let swell = 0.55 + 0.45 * sin(t * 0.9 - c.x * 1.7 + c.y * 1.1 + ph.x);
  let w1 = t * (5.0 + 2.5 * h.z) + ph.y; let w2 = t * (3.6 + 1.8 * h.w) + ph.w;
  let amp = rock * swell * (0.35 * min(g, 1.0) + 0.8 * act);
  var tilt = vec2f(sin(w1) + 0.35 * sin(w1 * 1.57 + ph.x), cos(w2) * 0.8) * amp;
  let tl = length(tilt) / (0.035 * max(g, 1.0)); tilt *= inverseSqrt(sqrt(1.0 + tl * tl * tl * tl));
  dfTilt = tilt;
  let lift = dot(r2, tilt) + sin(w2 * 1.3 + ph.z) * 0.045 * amp;
  let o = r2 - r + d - tilt * max(wp.y - dfWater, 0.0);
  return vec3f(o.x, lift, o.y);
}
fn draftExtra(wp: vec3f, ip: vec4f, w: vec4f, t: f32) -> vec3f {
  let K = animAir.dH.x;
  if (K <= 0.0) { wBack = vec3f(0.0); return vec3f(0.0); }
  let a = u32(w.y + 0.5); let b = u32(w.w - 7.5);
  let c = vec2f(f32(a & 4095u), f32(a >> 12u)) * ${f(PAD.step)} + vec2f(${f(PAD.x0)}, ${f(PAD.z0)});
  let h = fract((f32(b & 255u) + 1.0) * vec4f(0.7548777, 0.5698403, 0.6180340, 0.8191725) + vec4f(0.13, 0.57, 0.31, 0.77));
  let K2 = min(K, 1.6);
  let reach = f32((b >> 8u) & 63u) / 63.0 * ${f(PAD.travel)} * K;
  let rock = f32((b >> 14u) & 15u) / 15.0 * ${f(PAD.rock)} * K2;
  let turn = f32((b >> 18u) & 15u) / 15.0 * ${f(PAD.turn)} * K2;
  let B = draftBend(vec3f(c.x, dfWater, c.y), t - 0.4 * h.x, 4u);
  let k = saturate(w.x / ${f(PAD.share)});
  let dt = clamp(t - F.gustB.x, 0.0, 0.05);
  wBack = dfPad(wp, c, h, reach, rock, turn, B - vec4f(draftVel, 0.0) * dt, t - dt) * k;
  let o = dfPad(wp, c, h, reach, rock, turn, B, t) * k;
  vN = normalize(vN - vec3f(dfTilt.x, 0.0, dfTilt.y) * (vN.y * 1.6 * k));
  return o;
}
`;
