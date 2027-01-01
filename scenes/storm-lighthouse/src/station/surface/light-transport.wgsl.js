import { TEAMS } from '../../core/teams.js';
import { TRANSPORT_KNOBS, MAXW, MAXO, F_WIN, F_OCC, FIELD_VECS } from '../../teams/lighting/transport.js';

const T = TEAMS.lighting || {};

export const TRANSPORT_ON =
  Object.keys(TRANSPORT_KNOBS).every((k) => k in (T.knobs || {})) && (T.fieldSize || 0) >= FIELD_VECS;
export const K = (n) => (TRANSPORT_ON ? `su.${n}` : n === 'lantern' || n === 'staging' ? '1.0' : '0.0');

export const when = (on, off) => (TRANSPORT_ON ? on : off);

export const TRANSPORT_FN = /* wgsl */ `
fn trF(i: i32) -> vec4f { return ${TRANSPORT_ON ? 'fldLight[i]' : 'vec4f(0.0)'}; }
const TR_DAY0 = 0.110 + 0.01 * 3.64;
fn trDayStops() -> f32 {
  let up = max(luminance(shIrradiance(vec3f(0.0, 1.0, 0.0))) * INV_PI * frame.keyColor.w, 0.0);
  let d = up + select(0.0, 0.01 * max(luminance(frame.keyColor.rgb), 0.0), frame.keyDir.w > 0.5);
  return log2(max(d, 1e-4) / TR_DAY0);
}
fn trWindowDay() -> f32 {
  let k = saturate(${K('windowDaylight')});
  if (k <= 0.0) { return 1.0; }
  let s = trDayStops();
  return mix(1.0, clamp(exp2(-0.5146 - select(0.17, 0.47, s > 0.0) * s), 0.4, 1.0), k);
}
fn trLantern() -> f32 {
  let hold = max(${K('lanternHold')}, 0.0);
  var g = max(${K('lantern')}, 0.0);
  if (hold > 0.0) { g *= 1.0 + hold * clamp(exp2(trDayStops() - 0.75) - 1.0, 0.0, 3.0); }
  return g;
}
`;

export const TRANSPORT_VIS = /* wgsl */ `
fn trOccluders(p: vec3f, N: vec3f, L: vec3f) -> vec2f {
  var ao = 1.0; var lit = 1.0;
  let lo = trF(2); let hi = trF(3);
  var inside = all(p > lo.xyz) && all(p < hi.xyz);
  if (!inside && lo.w > 0.5) {
    let inv = 1.0 / select(L, vec3f(1e-5), abs(L) < vec3f(1e-5));
    let t0 = (lo.xyz - p) * inv; let t1 = (hi.xyz - p) * inv;
    let a = maxComp(min(t0, t1)); let b3 = max(t0, t1); let b = min(b3.x, min(b3.y, b3.z));
    inside = b > max(a, 0.0) && a < 100.0;
  }
  if (!inside) { return vec2f(1.0); }
  let gain = max(${K('dynContact')}, 0.0);
  let n = i32(trF(0).z);
  for (var i = 0; i < ${MAXO}; i++) {
    if (i >= n) { break; }
    let A = trF(${F_OCC} + i * 3); let B = trF(${F_OCC} + i * 3 + 1);
    let r = max(A.w, 1e-3); let e = B.xyz - A.xyz; let ee = max(dot(e, e), 1e-6);
    let q = A.xyz + e * saturate(dot(p - A.xyz, e) / ee); let v = q - p; let d2 = dot(v, v);
    if (d2 < r * r * 36.0) {
      let X = trF(${F_OCC} + i * 3 + 2);
      let mid = 0.5 * (A.xyz + B.xyz);
      let body = all(abs(p - mid) < X.xyz) && dot(N, mid - p) < 0.25 * length(mid - p);
      if (!body) {
        let d = sqrt(max(d2, 1e-8)); let l = v / d;
        let rr = r * (1.0 + 0.5 * saturate(sqrt(ee) / (6.0 * r)));
        let cover = min(rr * rr / max(d2, r * r), 1.0);
        let face = saturate(dot(N, l) * 0.9 + 0.1 + 0.3 * cover);
        ao *= 1.0 - saturate(cover * face * abs(B.w) * gain) * (1.0 - smoothstep(r * r * 12.0, r * r * 36.0, d2));
      }
    }
    if (B.w < 0.0) {
      let w0 = A.xyz - p; let el = dot(e, L); let den = ee - el * el;
      let s = select(0.0, saturate((el * dot(w0, L) - dot(w0, e)) / max(den, 1e-5)), den > 1e-5);
      let c = w0 + e * s; let t = dot(c, L);
      if (t > 0.0 && t < 100.0) {
        let miss = length(c - L * t); let pen = r * 0.2 + t * max(su.sunSoft, 0.005) * 1.5;
        let o = (1.0 - smoothstep(r - pen, r + pen, miss)) * min(1.0, r * 1.5 / pen) * (1.0 - smoothstep(70.0, 100.0, t));
        lit = min(lit, 1.0 - saturate(o * -B.w * min(gain / 0.8, 1.0)));
      }
    }
  }
  return vec2f(ao, lit);
}
`;

export const TRANSPORT_SHADE = /* wgsl */ `
fn trEmission(emi: vec3f, m: i32, P: vec3f) -> vec3f {
  if (m < 11 || m > 13) { return emi; }
  let opt = trF(1);
  if (m == 12 || distance(P, LAMP) < 3.4 || distance(P, opt.xyz) < opt.w) { return emi * trLantern(); }
  let on = saturate(${K('sparseWindows')});
  let H = trF(0);
  if (m != 13 || on <= 0.0 || H.w < 0.5) { return emi; }
  let day = trWindowDay();
  var em = vec3f(0.0);
  let n = i32(H.x);
  for (var i = 0; i < ${MAXW}; i++) {
    if (i >= n) { break; }
    let a = trF(${F_WIN} + i * 3); let b = trF(${F_WIN} + i * 3 + 1);
    if (all(P >= a.xyz) && all(P <= b.xyz)) {
      let c = trF(${F_WIN} + i * 3 + 2);
      em = mix(emi, c.rgb * luminance(emi), c.w) * a.w * day;
      break;
    }
  }
  return mix(emi, em, on);
}
`;
export const TRANSPORT_MIX = `saturate(${K('sparseWindows')})`;
