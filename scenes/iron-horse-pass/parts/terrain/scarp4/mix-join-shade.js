//
//
//
//

const f = (v) => (+v).toFixed(4);
export const JOIN_TUNE = {
  jlift: 0.5,
  jwarm: 0.7,
  jamb: 1.15,
  jfill: 0.28,
  jgrain: 1.0,
  jcon: 1.1,
  jvis: 1.0,
  jsun: 0.55,
  jalb: 0.97,
  jwet: 0.6,
  jgloss: 0.4,
  jlow: 0.35,
};

export const joinWGSL = (K) => {
  const k = (n) => f(K[n] ?? JOIN_TUNE[n]);
  return /*wgsl*/ `
var<private> MJ_K: f32 = 0.0;
var<private> MJ_W: f32 = 0.0;
var<private> MJ_Y: f32 = 0.0;
var<private> MJ_B: vec3f = vec3f(0.0, 0.0, 1.0);
// where the light of the lower walls is read: part of the way up toward the brink
fn mjUp(p: vec3f) -> vec3f { return vec3f(0.0, max(-98.0 - p.y, 0.0) * ${k('jlift')} * MJ_K, 0.0); }
fn mjAmb(a: vec3f, p: vec3f, n: vec3f, bn: vec3f, sky: f32, gain: f32) -> vec3f {
  if (MJ_K <= 0.0) { return a; }
  let hi = lgAmb(p + mjUp(p) + bn * 6.0, n, bn, max(sky, 0.8)) * gain;
  var c = max(a, hi);
  let l = dot(c, vec3f(0.3, 0.55, 0.15));
  c = mix(c, vec3f(l) * vec3f(1.07, 1.0, 0.92), ${k('jwarm')}) * ${k('jamb')};
  // the foot of the wall keeps enough light to read
  c *= 1.0 + ${k('jlow')} * (1.0 - smoothstep(-134.0, -112.0, p.y));
  return mix(a, c, MJ_K);
}
fn mjSun(s: f32, q: vec3f, bn: vec3f) -> f32 {
  if (MJ_K <= 0.0) { return s; }
  return max(s, terrainVisN(q + bn * 4.0 + mjUp(q), bn) * ${k('jsun')} * MJ_K);
}
// soft key over the broad mass and its relief, only where the sun is missing
fn mjFill(n: vec3f, bn: vec3f, Lk: vec3f, sun: f32, vis: f32, ao: f32) -> f32 {
  if (MJ_K <= 0.0) { return 0.0; }
  let L = normalize(vec3f(Lk.x, 0.0, Lk.z) + vec3f(0.0, 0.55, 0.0));
  let broad = smoothstep(-0.1, 0.75, dot(normalize(MJ_B + vec3f(0.0, 0.15, 0.0)), L));
  let fine = saturate(dot(n, L) * 1.3);
  return ${k('jfill')} * MJ_K * (0.15 + 0.85 * broad) * (0.2 + 0.8 * fine) * mix(0.35, 1.0, vis) * clamp(ao, 0.3, 1.5) * (1.0 + ${k('jlow')} * (1.0 - smoothstep(-134.0, -112.0, MJ_Y))) * (1.0 - saturate(sun * 1.2));
}
// soaked rock: a broad reflection of the sky that follows the form
fn mjGloss(p: vec3f, n: vec3f, amb: vec3f, ao: f32) -> vec3f {
  if (MJ_W <= 0.01) { return vec3f(0.0); }
  let v = normalize(frame.camPos.xyz - p); let m = normalize(mix(n, MJ_B, 0.6));
  let r = reflect(-v, m); let fr = 0.04 + 0.96 * pow(1.0 - saturate(dot(m, v)), 4.0);
  return amb / max(ao, 0.3) * (0.25 + fr * 2.5) * (0.5 + 0.8 * saturate(r.y + 0.3)) * MJ_W * ${k('jgloss')};
}
`;
};
