import { MW, MK, MH, MSPAN, BLOOP, PSPAN, LLOOP } from '../anim/table.js';
import { SHELTERS } from '../plan/wind.js';
import { BREATH_ON } from '../draft/config.js';
import { SPRAY_WGSL } from '../draft/spray-wgsl.js';
import { tableReads } from '../../engine/spd/compile/table.js';
const f = (v) => (+v).toFixed(5);
const H = (SHELTERS || [])
  .filter((s) => s[3] > s[2])
  .map(([x, z, a, b]) => `smoothstep(${f(a)}, ${f(b)}, distance(wp.xz, vec2f(${f(x)}, ${f(z)})))`);
const hush = H.length ? H.reduce((a, b) => `min(${a}, ${b})`) : '1.0';
const row = (r) => `((${r}) + 0.5) / ${MH}.0`;
const slot = (k) => `if (F.ext[${24 + 3 * k}].w > 0.0) {
    let A = F.ext[${24 + 3 * k}]; let B = F.ext[${25 + 3 * k}]; let C = F.ext[${26 + 3 * k}];
    let h = saReach(wp, A.xyz, B.xyz, C); let tau = A.w + (t - F.camPos.w) - h.w * B.w - lag;
    if (tau > 0.0 && tau < ${MSPAN}.0) { let u = length(h.xyz);
      if (u > 0.05) { let fl = h.xyz / u; let uu = u * u; let ld = uu / (uu + 4.0) * F.ext[31][${k + 2}];
        let m = textureSampleLevel(animTab, linSamp, vec2f((tau * (${MW / MSPAN}.0) + 0.5) / ${MW}.0, ${row(`kc + select(0.0, ${MK}.0, C.z > 2.0)`)}), 0.0);
        acc += (fl * m.x + cross(fl, vec3f(0.0, 1.0, 0.0)) * (m.y * 0.5) - vec3f(0.0, abs(m.x) * 0.2, 0.0)) * (ld * F.ext[31][${k}]); env = max(env, m.w * saturate(u * 0.5)); } } }`;

export const MOTION_WGSL = BREATH_ON
  ? SPRAY_WGSL
  : tableReads(
      /* wgsl */ `
fn saRow(u: f32, r: f32) -> vec4f { return textureSampleLevel(animTab, repSamp, vec2f(u, ${row('r')}), 0.0); }
fn saCeil(v: f32, top: f32) -> f32 { return v / sqrt(1.0 + v * v / (top * top)); }
fn saReach(p: vec3f, o: vec3f, d: vec3f, g: vec4f) -> vec4f {
  let r = p - o; let s = dot(r, d); let lat = r - d * s; let ll = length(lat);
  let ex = max(ll - g.w, 0.0); let al = max(s, 0.0); let dist = sqrt(al * al + ex * ex);
  let ch = g.z - 4.0 * step(2.0, g.z); let q = dist * g.y;
  let cone = smoothstep(ch, mix(ch, 1.0, 0.6), select(1.0, al / max(dist, 1e-4), dist > 1e-4));
  let k = g.x * exp(-q) * (1.0 - smoothstep(2.0, 3.0, q)) * cone * smoothstep(-g.w, 0.0, s);
  return vec4f(normalize(d * (al + g.w) + lat * (ex / max(ll, 1e-6)) + vec3f(0.0, 1e-5, 0.0)) * k, dist);
}
fn saPuff(tau: f32, kc: f32) -> vec4f { if (tau <= 0.0 || tau > ${(PSPAN * 0.99).toFixed(2)}) { return vec4f(0.0); }
  return textureSampleLevel(animTab, linSamp, vec2f((tau * (${MW / PSPAN}.0) + 0.5) / ${MW}.0, ${row(`${4 * MK}.0 + kc`)}), 0.0);
}
fn saOn(wp: vec3f) -> f32 { return F.wind.z * 10.0 * saturate(F.gustB.z * 8.33 * F.ext[30].y) * mix(0.08, 1.0, ${hush}); }
fn saNear() -> f32 { return select(1.0, animAir.age.z, animAir.age.z > 0.0); }

fn saLimb(wp: vec3f, kc: f32, lag: f32, t: f32) -> vec4f {
  var acc = vec3f(0.0); var env = 0.0;
  ${slot(0)}
  ${slot(1)}
  let held = animAir.age.w; let E = animAir.eye;
  let cap = mix(vec4f(100.0), animAir.cap * (select(5.0, clamp(distance(wp, E.xyz) * E.w, 0.5, 12.0), E.w > 0.0) * 0.001), held);
  var o = acc * (saCeil(0.08 * F.ext[30].x * mix(1.0, 0.6, held), cap.x) * mix(1.0, 0.6, held) * F.gustB.y * mix(0.08, 1.0, ${hush}));
  let A = animAir.front; let q = wp.xz - A.xy; let dt = t - F.camPos.w - lag;
  let fr = clamp(dot(q, A.zw) * animAir.flow.x - 0.3, -0.9, 0.4);
  var P = saPuff(animAir.age.x + dt - fr, kc) * animAir.flow.z;
  if (animAir.flow.w > 0.0) { P += saPuff(animAir.age.y + dt - fr, kc) * animAir.flow.w; }
  P *= 1.0 - 0.6 * smoothstep(animAir.flow.y, animAir.flow.y * 2.5, length(q));
  let dir = vec3f(A.z, 0.0, A.w); let vy = vec3f(-A.w, 0.0, A.z) * 0.8 + vec3f(0.0, 0.6, 0.0);
  let limb = 0.05 * 0.8 * saOn(wp) * saNear();
  o += (dir * P.x + vy * (P.y * 1.3)) * (saCeil(limb * animAir.gain.x, cap.y) * mix(1.0, 0.9, held));
  let air = min(P.w + env * 0.55, 1.2);
  let b = saRow(t / ${f(BLOOP)} + lag * 3.0, ${3 * MK}.0 + kc);
  o += (dir * b.x + vy * (b.y * 1.1)) * (saCeil(limb * animAir.gain.w, cap.z * 2.5) * (0.12 + 0.24 * air));
  return vec4f(o, air);
}

fn sprayAirLevel(wp: vec3f, t: f32) -> f32 {
  if (F.wind.z <= 0.0) { return 0.0; }
  return (0.35 + 0.75 * saLimb(wp, 11.0, 0.2, t).w) * saOn(wp) * saNear() * animAir.gain.y * F.ext[30].z;
}

fn sprayAir(base: vec3f, tip: vec3f, flex: f32, freq: f32, phase: f32, grp: f32, share: f32, t: f32) -> vec4f {
  if (F.wind.z <= 0.0) { return vec4f(0.0); }
  let wp = (base + tip) * 0.5;
  let g = fract(grp * 0.618034 + 0.21);
  let ax = tip - base; let len = max(length(ax), 1e-3); let n = ax / len;
  let kc = select(11.0, 13.0, len > 1.2);
  var o = saLimb(wp, kc, 0.15 + 0.25 * g + 0.1 * fract(phase * 7.13), t).xyz * ((0.35 + 1.1 * flex) * share);
  o -= n * dot(o, n) * 0.8;
  let l = length(o); let top = min(0.07, 0.09 * len * (0.4 + flex));
  if (l > 1e-6) { o *= saCeil(l, max(top, 1e-4)) / l; }
  return vec4f(o, clamp(o.x / max(len, 0.3), -0.1, 0.1) * flex);
}

fn leafFlutter(seed: f32, amount: f32, energy: f32, t: f32) -> f32 {
  if (energy <= 0.001 || amount <= 0.0) { return 0.0; }
  let h = fract(seed * vec3f(0.7548, 1.3247, 2.2361) + vec3f(0.13, 0.71, 0.29));
  let q = saRow(t * (0.85 + 0.3 * h.y) / ${f(LLOOP)} + h.x * 7.0, ${5 * MK}.0 + (2.0 + floor(h.z * 1.99)) * 4.0 + floor(h.x * 3.99));
  let awake = 0.45 + 0.9 * smoothstep(0.45, 0.8, h.z);
  return min(0.2, max(-0.2, (q.x * 0.6 + q.y * 0.6) * 0.07 * (0.5 + amount) * energy * awake));
}
`,
      'animTab',
    );
