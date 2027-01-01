import { MW, MK, MH, MSPAN, BLOOP, PSPAN, LLOOP } from './table.js';
import { ORGANS } from './organs.js';
import { tableReads } from '../../engine/spd/compile/table.js';
import { SHELTERS } from '../plan/wind.js';
import { BREATH_ON } from '../draft/config.js';
import { BEND_WGSL, BEND_VERTEX } from '../draft/bend-wgsl.js';
const hush = SHELTERS.map(
  ([x, z, a, b]) =>
    `smoothstep(${a.toFixed(2)}, ${b.toFixed(2)}, distance(wp.xz, vec2f(${x.toFixed(2)}, ${z.toFixed(2)})))`,
).join(', ');
const cls = (g) => `array<f32, 16>(${ORGANS.map((o, k) => g(o, k).toFixed(4)).join(',')})`;

const LEAN = cls((o) => 0.028 + 0.022 * Math.sqrt(o[0]) * Math.min(1.3, o[3] / 0.08 + 0.4));
const TRAIL = cls((o) => Math.min(0.4, 0.16 + 0.1 * o[0]));

const BIG = cls((o, k) => ([5, 6, 7].includes(k) ? 1.4 : [8, 9, 10].includes(k) ? 2.0 : k >= 11 ? 1.15 : 1));
const BAND = cls((o) => Math.min(3, Math.floor(Math.max(0, o[4] - 1.5) / 0.8)) + 0.5);

const row = (r) => `((${r}) + 0.5) / ${MH}.0`;
const slot = (k) => `if (F.ext[${24 + 3 * k}].w > 0.0) {
    let A = F.ext[${24 + 3 * k}]; let B = F.ext[${25 + 3 * k}]; let C = F.ext[${26 + 3 * k}];
    let h = wReach(wp, A.xyz, B.xyz, C);
    let tau = A.w - h.w * B.w - lag;
    if (tau > 0.0 && tau < ${MSPAN}.0) { let u = length(h.xyz);
      if (u > 0.05) { let fl = h.xyz / u; let uu = u * u; let ld = uu / (uu + 4.0) * F.ext[31][${k + 2}];
        let m = textureSampleLevel(animTab, linSamp, vec2f((tau * (${MW / MSPAN}.0) + 0.5) / ${MW}.0, ${row(`kc + select(0.0, ${MK}.0, C.z > 2.0)`)}), 0.0);
        let sd = cross(fl, vec3f(0.0, 1.0, 0.0));
        let lf = ld * F.ext[31][${k}];
        acc += (fl * m.x + sd * (m.y * sw) - vec3f(0.0, abs(m.x) * 0.2, 0.0)) * lf; vel += fl * (m.z * lf); env = max(env, m.w * saturate(u * 0.5)); } } }`;

export const WIND_WGSL = BREATH_ON
  ? BEND_WGSL
  : tableReads(
      /* wgsl */ `
var<private> wBack: vec3f;
var<private> wLeaf: vec3f;
var<private> WLEAN: array<f32, 16> = ${LEAN};
var<private> WTRAIL: array<f32, 16> = ${TRAIL};
var<private> WBIG: array<f32, 16> = ${BIG};
var<private> WBAND: array<f32, 16> = ${BAND};

fn gustAge(wp: vec3f, t: f32) -> f32 { return t - F.gustA.z - dot(wp.xz - F.gustA.xy, F.wind.xy) / F.gustA.w; }

fn wReach(p: vec3f, o: vec3f, d: vec3f, g: vec4f) -> vec4f {
  let r = p - o; let s = dot(r, d); let lat = r - d * s; let ll = length(lat);
  let ex = max(ll - g.w, 0.0); let al = max(s, 0.0); let dist = sqrt(al * al + ex * ex);
  let ch = g.z - 4.0 * step(2.0, g.z); let q = dist * g.y;
  let cone = smoothstep(ch, mix(ch, 1.0, 0.6), select(1.0, al / max(dist, 1e-4), dist > 1e-4));
  let k = g.x * exp(-q) * (1.0 - smoothstep(2.0, 3.0, q)) * cone * smoothstep(-g.w, 0.0, s);
  return vec4f(normalize(d * (al + g.w) + lat * (ex / max(ll, 1e-6)) + vec3f(0.0, 1e-5, 0.0)) * k, dist);
}

fn airGust(wp: vec3f, t: f32) -> f32 {
  var acc = vec3f(0.0); var vel = vec3f(0.0); var env = 0.0; let lag = 0.0; let kc = 4.0; let sw = 0.0;
  ${slot(0)}
  ${slot(1)}
  return env;
}

fn wFront(p: vec3f) -> vec2f { let A = animAir.front; let q = p.xz - A.xy;
  return vec2f(clamp(dot(q, A.zw) * animAir.flow.x - 0.3, -0.9, 0.4) + 0.2 * (1.0 - saturate(p.y / 3.0)), 1.0 - 0.6 * smoothstep(animAir.flow.y, animAir.flow.y * 2.5, length(q)));
}
fn wPuff(tau: f32, kc: f32) -> vec4f { if (tau <= 0.0 || tau > ${(PSPAN * 0.99).toFixed(2)}) { return vec4f(0.0); }
  return textureSampleLevel(animTab, linSamp, vec2f((tau * (${MW / PSPAN}.0) + 0.5) / ${MW}.0, ${row(`${4 * MK}.0 + kc`)}), 0.0);
}

fn wCeil(v: f32, top: f32) -> f32 { return v / sqrt(1.0 + v * v / (top * top)); }
fn windOffset(wp: vec3f, ip: vec4f, w: vec4f, t: f32) -> vec3f {
  if ((w.x <= 0.0 && w.z <= 0.0) || F.wind.z <= 0.0) { return vec3f(0.0); }
  if (vPrev > 0.5) { return wBack; }
  let tune = F.ext[30]; let up = vec3f(0.0, 1.0, 0.0); let gain = animAir.gain;
  let ww = saturate(w.w) * ${MK - 0.001}; let kc = floor(ww); let ki = u32(kc); let al = saturate((ww - kc - 0.04) / 0.92);
  let id = floor(w.y * 200.0 + 0.5) * 0.754 + floor(ip.x * 200.0 + 0.5) * 0.371 + kc * 0.13;
  let h1 = fract(id * 3.17); let h2 = fract(id * 7.31 + 0.5);
  let id2 = floor(w.y * 4096.0 + 0.5) * 0.6180339 + ip.x * 91.7 + ip.y * 37.3;
  let h3 = fract(id2 * 13.37); let h4 = fract(id2 * 71.93 + 0.31);
  let fld = sin(dot(wp, vec3f(1.7, 1.1, -1.5)));
  let held = animAir.age.w; let trail = al * WTRAIL[ki] * (1.0 + 0.3 * held);
  let limbN = sin(dot(wp, vec3f(3.3, -2.1, 2.7)) + h3 * 6.28) * 0.5 + 0.5;
  let lag = 0.16 * h1 + 0.1 * (fld + 1.0) + trail * 0.9 + (0.22 + 0.15 * held) * limbN;
  let sw = 0.4 + 0.8 * fld + 0.8 * (limbN - 0.5);
  let E = animAir.eye;
  let cap = mix(vec4f(100.0), animAir.cap * (select(5.0, clamp(distance(wp, E.xyz) * E.w, 0.5, 12.0), E.w > 0.0) * 0.001), held);
  let low = 0.55 + 0.45 * smoothstep(0.2, 1.6, wp.y);
  let base = w.x * 2.0 * F.wind.z * (0.85 + 0.3 * h2);
  var acc = vec3f(0.0); var vel = vec3f(0.0); var env = 0.0;
  ${slot(0)}
  ${slot(1)}
  let mx = wCeil(base * tune.x * mix(1.0, 0.6, held), cap.x) * mix(1.0, (0.5 + 0.7 * h4) * (0.35 + 0.95 * smoothstep(0.2, 0.85, limbN)) * low, held) * F.gustB.y;
  var o = acc * mx; vel *= mx; env *= saturate(F.gustB.y);
  let on = F.wind.z * 10.0 * saturate(F.gustB.z * 8.33 * tune.y);
  let cd = animAir.front.zw; let dir = vec3f(cd.x, 0.0, cd.y); let side = vec3f(-cd.y, 0.0, cd.x);
  let scale = on * select(0.0, 1.0, w.x > 0.0);
  let limb = WLEAN[ki] * scale * (0.6 * mix(al * sqrt(al), al * al, held) + 0.4 * al * al) * (0.7 + 0.4 * h3 + 0.3 * (limbN - 0.5));
  let fr = wFront(wp);
  let tau0 = -fr.x - trail - 0.2 * h4 - 0.08 * (fld + 1.0) - 0.3 * limbN;
  var P = wPuff(animAir.age.x + tau0, kc) * animAir.flow.z;
  if (animAir.flow.w > 0.0) { P += wPuff(animAir.age.y + tau0, kc) * animAir.flow.w; }
  P *= fr.y;
  let vy = side * 0.8 + up * 0.6;
  let near = select(1.0, animAir.age.z, animAir.age.z > 0.0);
  let lean = wCeil(limb * gain.x * near, cap.y) * mix(1.0, (0.45 + 0.9 * h2) * low, held);
  o += (dir * P.x + vy * (P.y * 1.3) - up * (abs(P.x) * 0.25 * al)) * lean; vel += dir * (P.z * lean);
  let air = min(P.w + env * 0.55, 1.2);
  let slide = dot(wp, vec3f(0.11, 0.07, -0.09));
  let rate = ${(1 / BLOOP).toFixed(5)} * (0.85 + 0.3 * h4);
  let b = textureSampleLevel(animTab, repSamp, vec2f(t * rate + h3 + slide - al * 0.03, ${row(`${3 * MK}.0 + kc`)}), 0.0);
  let wander = smoothstep(-0.6, 1.0, sin(t * 0.9 + fld * 1.3 + h3 * 6.0 + wp.y));
  let a = wCeil(limb * gain.w * near, cap.z * 2.5) * (0.06 + 0.12 * wander + 0.24 * air) * mix(1.0, low, held);
  o += (dir * b.x + vy * (b.y * 1.1)) * a; vel += (dir * b.z + vy * (b.w * 1.1)) * (a * rate * ${BLOOP.toFixed(1)});
  if (w.z > 0.0) {
    let lz = fract(vExtra.z) * 97.0;
    let l1 = fract(lz * 0.7311 + h3); let l2 = fract(lz * 0.3793 + h4 + 0.37);
    let band = clamp(floor(WBAND[ki] + (l2 - 0.5) * 1.2), 0.0, 3.0); let lr = ${5 * MK}.0 + band * 4.0 + floor(l1 * 3.99);
    let own = smoothstep(0.35, 1.0, sin(t * (0.5 + 0.6 * l2) + l1 * 50.0 + slide * 4.0));
    let act = (((0.06 + 0.5 * own + 0.15 * wander) * gain.w + 0.75 * air) * near) * tune.z * on * gain.y * (1.0 + 0.3 * held) * (0.6 + 0.8 * l1);
    if (act > 0.01) {
      let sp = (0.85 + 0.3 * l2) / ${LLOOP}.0;
      let q = textureSampleLevel(animTab, repSamp, vec2f(t * sp + l1 * 7.0 + slide * 2.0, ${row('lr')}), 0.0);
      let amp = wCeil(0.05 * min(w.z * 1.6 + 0.03 * saturate(w.z * 20.0), 0.6) * min(act, 1.15) * WBIG[ki], cap.w);
      let nn = up * 0.75 + dir * 0.5 + side * (l2 - 0.5);
      o += nn * (q.x * amp); vel += nn * (q.z * amp * sp * ${LLOOP}.0);
      if (wLeaf.z > 0.0) {
        let ar = amp * 1.1; o += vN * (wLeaf.x * q.y * ar); vel += vN * (wLeaf.x * q.w * ar * sp * ${LLOOP}.0);
        let tw = saturate(w.z * 6.0) * act * gain.z * 0.3;
        vN = normalize(vN + (side * (q.y * tw) + dir * (q.x * tw * 0.8 + P.x * 0.05 * al)));
      }
    }
  }
  let still = mix(0.08, 1.0, min(${hush})); o *= still; vel *= still;
  let len = length(o);
  if (len > 0.2) {
    let k = (0.2 + 0.16 * (1.0 - exp((0.2 - len) / 0.16))) / len; o *= k; vel *= k;
  }
  wBack = o - vel * clamp(F.camPos.w - F.gustB.x, 0.0, 0.03);
  return o;
}
`,
      'animTab',
    );

export const DEFAULT_VERTEX = BREATH_ON
  ? BEND_VERTEX
  : /* wgsl */ `
fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f {
  wLeaf = vec3f(clamp(v.uv.x, 0.0, 1.0) * 2.0 - 1.0, v.uv.y, select(0.0, 1.0, v.extra.z >= 32.0 && v.extra.x < 3.0));
  return wp + windOffset(wp, inst.params, v.wind, vTime);
}`;
