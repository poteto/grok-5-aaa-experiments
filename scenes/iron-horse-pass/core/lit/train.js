//
import { BODY_N, STEAM_N } from './ext.js';
import { TRK_N } from './route.js';
import * as L from '../../layout.js';
const DECK = [L.TRESTLE?.sStart ?? -40, L.TRESTLE?.sEnd ?? 30];
export const TRAIN_WGSL = /*wgsl*/ `
// ---------- light around and on the moving train
// vehicle nearest to p: (index, along, height, side)
fn litBody(p: vec3f) -> vec4f {
  let nb = i32(tLit.dyn.x); var best = vec4f(-1.0, 0.0, 0.0, 0.0); var bd = 1e9;
  for (var i = 0; i < ${BODY_N}; i++) {
    if (i >= nb) { break; }
    let A = tLit.body[i * 2]; let B = tLit.body[i * 2 + 1]; let d = p - A.xyz;
    let a = dot(d.xz, B.xy); let z = dot(d.xz, vec2f(-B.y, B.x)); let y = d.y - a * B.z;
    let e = max(abs(a) - A.w, 0.0) * 4.0 + abs(a) * 0.01 + abs(z) * 0.1;
    if (e < bd) { bd = e; best = vec4f(f32(i), a, y, z); }
  }
  return best;
}
fn litNearTrain(p: vec3f) -> bool { let d = p - tLit.bound.xyz; return (tLit.dyn.x > 0.5) && (dot(d, d) < tLit.bound.w * tLit.bound.w); }
// soft occlusion of ambient light by each vehicle body, following curves
fn trainOcc(p: vec3f, n: vec3f) -> f32 {
  if (frame.flags.y <= 0.0 || !litNearTrain(p)) { return 1.0; }
  let tc = litT(p); if (abs(tc.y) > 8.5 || abs(p.y - tc.z - 1.5) > 9.0 || tc.x > frame.trainPos.w + 9.0 || tc.x < frame.trainPos.w - frame.flags.y - 9.0) { return 1.0; }
  let Q = litBody(p); let i = i32(Q.x); let A = tLit.body[i * 2]; let B = tLit.body[i * 2 + 1];
  let ds = max(abs(Q.y) - A.w, 0.0) * 0.5;
  let q = vec2f(max(abs(Q.w) - 1.35, 0.0), max(max(0.5 - Q.z, Q.z - B.w), 0.0));
  let dist = length(vec3f(ds, q)); if (dist > 7.0) { return 1.0; }
  // orientation toward the body
  let toB = vec3f(B.x, 0.0, B.y) * -clamp(Q.y - clamp(Q.y, -A.w, A.w), -1.0, 1.0) + vec3f(-B.y, 0.0, B.x) * -sign(Q.w) + vec3f(0.0, clamp((B.w * 0.5 - Q.z) * 0.5, -1.0, 1.0), 0.0);
  let face = saturate(dot(n, normalize(toB + vec3f(0.0, 1e-3, 0.0))) * 0.6 + 0.45);
  let below = 1.0 - smoothstep(0.2, 1.6, abs(Q.w)) ;
  let under = below * (1.0 - smoothstep(0.3, 1.2, Q.z));
  let o = max(0.5 * exp(-dist / 1.4) * face, 0.72 * under * exp(-dist / 2.5));
  return 1.0 - saturate(o * tLit.tune.w);
}
// Transmittance of sunlight through the exhaust plume. Capsules are stored pre-projected into the plane across the sun.
fn steamShadow(p: vec3f) -> f32 {
  if (tLit.dyn.y < 0.5)  { return 1.0; }
  let q = vec3f(dot(p, tLit.sx.xyz), dot(p, tLit.sy.xyz), dot(p, -frame.sunDir.xyz));
  let dm = q.xy - tLit.sb.xy; if (dot(dm, dm) > tLit.sb.z) { return 1.0; }
  var tau = 0.0; let ns = i32(tLit.dyn.y);
  for (var i = 0; i < ${STEAM_N}; i++) {
    if (i >= ns) { break; }
    let A = tLit.steam[i * 2]; let B = tLit.steam[i * 2 + 1]; // A: xy, depth, r ; B: dxy, ddepth, dr
    let ap = q.xy - A.xy; let u = saturate(dot(ap, B.xy) / max(dot(B.xy, B.xy), 1e-3));
    let t = q.z - (A.z + B.z * u); let r = A.w + B.w * u + max(t, 0.0) * 0.03;
    let d = ap - B.xy * u; let e = saturate(1.0 - 0.64 * dot(d, d) / (r * r));
    let k = mix(tLit.dyn.z, tLit.dyn.w, (f32(i) + u) / f32(ns));
    tau = max(tau, k * e * e * saturate(t / r));
  }
  return exp2(-tau * 3.2 * tLit.tune.z);
}

// little ground bounce over the open span
fn litDeck(g: vec3f) -> f32 { let s = litT(g).x; return 1.0 - 0.7 * smoothstep(${DECK[0].toFixed(2)}, ${(DECK[0] + 10).toFixed(2)}, s) * (1.0 - smoothstep(${(DECK[1] - 10).toFixed(2)}, ${DECK[1].toFixed(2)}, s)); }
// Near-field bounce (irradiance/pi) off the sunlit ballast and verge beside a vehicle. Add to ambient light on the train.
fn trainBounce(p: vec3f, n: vec3f) -> vec3f {
  if (frame.tm.w > 1.5 || tLit.tune.x <= 0.0 || !litNearTrain(p)) { return vec3f(0.0); }
  let tc = litT(p); let h = max(p.y - tc.z, 0.0); let l = frame.sunDir.xyz;
  // horizontal heading of the light that comes from below; body frame from the track table
  let k = clamp(i32((tc.x - tLit.trkH.x) * tLit.trkH.y), 0, ${TRK_N - 2}); let f = normalize(litTrk(k + 1).xz - litTrk(k).xz); let rt = vec2f(-f.y, f.x);
  let sd = rt * select(-1.0, 1.0, tc.y + dot(n.xz, rt) >= 0.0); let side = vec3f(sd.x, 0.0, sd.y);
  let g = p + side * (2.0 + h) + vec3f(0.0, 0.4 - h, 0.0);
  var lit = terrainSunVis(g); if (lit <= 0.0) { return vec3f(0.0); }
  // own shadow lies on the far side
  lit *= mix(0.15, 1.0, smoothstep(-0.25, 0.35, dot(side, l))) * litDeck(g);
  let face = saturate(dot(n, normalize(side * 0.8 - vec3f(0.0, 0.6, 0.0))) * 0.55 + 0.4);
  let reach = 1.0 / (1.0 + 0.3 * h + 0.05 * h * h);
  let open = smoothstep(0.2, 1.3, abs(tc.y));
  return vec3f(0.24, 0.2, 0.155) * frame.sunE.rgb * (max(l.y, 0.1) * lit * face * reach * open * 1.6 * tLit.tune.x);
}
// Ambient light arriving at a point on a vehicle. Pass it to shadeSurf/shadeStd, or use shadeTrain.
fn trainAmb(p: vec3f, n: vec3f) -> vec3f { return ambient(p + n * 1.0, n) + trainBounce(p, n); }
// Gain that matches the route's reflection probe to the local light at p (F = field(p)), so shade darkens reflections.
fn trainEnvGain(p: vec3f, F: Field) -> f32 {
  let W = litRouteW(p); let pp = mix(tLit.env[i32(W.x)].xyz, tLit.env[i32(W.x) + 1].xyz, W.y);
  let here = lum(fieldM(F)); let there = lum(fieldM(field(pp)));
  return clamp((here + 0.02) / (there + 0.02), 0.5, 1.4);
}
fn trainEnv(p: vec3f, r: vec3f, rough: f32) -> vec3f { return envSpec(p, r, rough) * trainEnvGain(p, field(p + r * 1.5)); }
// Grazing sheen that keeps dark iron readable against the background. Add to lit colour of vehicle surfaces.
fn trainRim(p: vec3f, n: vec3f, v: vec3f, rough: f32, ao: f32) -> vec3f {
  if ((frame.tm.w > 0.5) || (tLit.tune.y <= 0.0)) { return vec3f(0.0); }
  let nv = saturate(dot(n, v)); let g = pow(1.0 - nv, 3.0);
  let back = normalize(vec3f(-v.x, 0.35, -v.z));
  let k = saturate(dot(n, back) * 0.7 + 0.4);
  let F = field(p);
  let sky = fieldE(F, normalize(n + vec3f(0.0, 0.6, 0.0)));
  let wrap = saturate((dot(n, frame.sunDir.xyz) + 0.25) / 1.25) * terrainSunVis(p);
  return (sky * 0.2 * k + frame.sunE.rgb * 0.012 * wrap) * g * ao * mix(1.0, 0.6, rough) * tLit.tune.y;
}
// One-call shading for moving vehicles. ao: self-occlusion 0..1 (1 = open).
fn shadeTrain(p: vec3f, n: vec3f, v: vec3f, albedo: vec3f, rough: f32, f0: vec3f, ao: f32) -> vec3f {
  let nl = max(dot(n, frame.sunDir.xyz), 0.0); var sun = 0.0; if (nl > 0.0) { sun = sunVis(p, n); }
  let dif = albedo * (frame.sunE.rgb * nl * sun + trainAmb(p, n) * ao);
  if (frame.tm.w > 0.5) { return dif; }
  let nv = max(dot(n, v), 1e-3); let fe = envBRDF(f0, rough, nv); let R = reflect(-v, n);
  let so = saturate(pow(nv + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao);
  return dif * (1.0 - fe) + fe * trainEnv(p, R, rough) * so + ggxSpec(n, v, frame.sunDir.xyz, rough, f0) * frame.sunE.rgb * sun + trainRim(p, n, v, rough, so);
}
`;
