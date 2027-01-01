const PIV = 0.25,
  CK = 1.7,
  CA = 1.4,
  CQ = 0.78,
  FOOT = 0.0005,
  INSET = 0.26,
  BLEND = 0.85,
  HUE = 0.15,
  SATC = 1.02,
  SATD = 0.06;
export const PUNCH = 1.25,
  SAT = 1.2;
const W = [0.2126, 0.7152, 0.0722];
const IN = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => (i === j ? 1 - INSET : 0) + INSET * W[j]));
const io = 1 / (1 - INSET);
const OUT = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => (i === j ? io : 0) - INSET * io * W[j]));
const F = (x) => x.toFixed(6);
const M = (m) => `mat3x3f(${[0, 3, 6, 1, 4, 7, 2, 5, 8].map((i) => F(m[i])).join(',')})`;
export const TONEMAP_WGSL = `
const TM_IN = ${M(IN)}; const TM_OUT = ${M(OUT)};
fn tmLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn tmCurve(x0: vec4f) -> vec4f {
  let x = max(x0, vec4f(1e-6)); return pow(1.0 + pow(max(x * x / (x + ${F(FOOT)}), vec4f(1e-7)) * ${F(CK)}, vec4f(${F(-CA * CQ)})), vec4f(${F(-1 / CQ)}));
}
fn tmMin(c: vec3f) -> f32 { return min(c.x, min(c.y, c.z)); }
fn tmMax(c: vec3f) -> f32 { return max(c.x, max(c.y, c.z)); }
fn tonemap(c0: vec3f) -> vec3f {
  let c = max(c0, vec3f(0.0)); let v = TM_IN * c;
  let l = max(0.5 * max(tmMax(v), 1e-7) + 0.5 * tmLum(v), 1e-7);
  let p = tmCurve(vec4f(v, l));
  let w = mix(${F(BLEND)}, 1.0, smoothstep(1.0, 4.5, log2(l / ${F(PIV)})));
  var q = TM_OUT * mix(v * (p.w / l), p.xyz, w);
  let y = saturate(tmLum(q)); q = y + (q - y) * (${F(SATC)} + ${F(SATD)} * (1.0 - smoothstep(0.0, 0.12, y)));
  let lo = tmMin(q); let hi = tmMax(q);
  var s = 1.0; if (lo < 0.03 * y) { s = min(s, 0.97 * y / max(y - lo, 1e-7)); }
  if (hi > 1.0) { s = min(s, (1.0 - y) / max(hi - y, 1e-7)); }
  q = y + (q - y) * s;
  let il = tmMin(c); let ic = max(tmMax(c) - il, 1e-7); let ol = tmMin(q); let oc = tmMax(q) - ol;
  q = mix(q, ol + oc * (c - il) / ic, ${F(HUE)});
  return pow(max(q, vec3f(0.0)), vec3f(${F(1 / 2.2)}));
}`;
