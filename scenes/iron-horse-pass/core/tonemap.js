//
//
//
const PIV = 0.25,
  CK = 1.6,
  CA = 1.45,
  CQ = 0.85,
  FOOT = 0.0012,
  INSET = 0.26,
  BLEND = 0.85,
  HUE = 0.1,
  SATC = 1.03,
  SATD = 0.12;
export const PUNCH = 1.25,
  SAT = 1.2; //
const W = [0.2126, 0.7152, 0.0722];
const IN = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => (i === j ? 1 - INSET : 0) + INSET * W[j]));
const io = 1 / (1 - INSET);
const OUT = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => (i === j ? io : 0) - INSET * io * W[j]));
//
//
export const tmCurve = (x0) => {
  const x = Math.max(x0, 1e-6),
    y = (x * x) / (x + FOOT);
  return Math.pow(1 + Math.pow(Math.max(y, 1e-7) * CK, -CA * CQ), -1 / CQ);
};
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lum = (r, g, b) => W[0] * r + W[1] * g + W[2] * b;
const enc = (x) => Math.pow(Math.max(x, 0), 1 / 2.2);
export function tonemap(c, o) {
  const r = Math.max(c[0], 0),
    g = Math.max(c[1], 0),
    b = Math.max(c[2], 0);
  const v0 = IN[0] * r + IN[1] * g + IN[2] * b,
    v1 = IN[3] * r + IN[4] * g + IN[5] * b,
    v2 = IN[6] * r + IN[7] * g + IN[8] * b;
  const p0 = tmCurve(v0),
    p1 = tmCurve(v1),
    p2 = tmCurve(v2);
  const n = Math.max(v0, v1, v2, 1e-7),
    l = 0.5 * n + 0.5 * lum(v0, v1, v2),
    k = tmCurve(l) / Math.max(l, 1e-7);
  const w = BLEND + (1 - BLEND) * ss(1.0, 4.5, Math.log2(Math.max(l, 1e-7) / PIV));
  let a0 = v0 * k + (p0 - v0 * k) * w,
    a1 = v1 * k + (p1 - v1 * k) * w,
    a2 = v2 * k + (p2 - v2 * k) * w;
  let q0 = OUT[0] * a0 + OUT[1] * a1 + OUT[2] * a2,
    q1 = OUT[3] * a0 + OUT[4] * a1 + OUT[5] * a2,
    q2 = OUT[6] * a0 + OUT[7] * a1 + OUT[8] * a2;
  const y = Math.min(1, Math.max(0, lum(q0, q1, q2)));
  const sc = SATC + SATD * (1 - ss(0.0, 0.12, y)); //
  q0 = y + (q0 - y) * sc;
  q1 = y + (q1 - y) * sc;
  q2 = y + (q2 - y) * sc;
  //
  const lo = Math.min(q0, q1, q2),
    hi = Math.max(q0, q1, q2);
  let s = 1;
  if (lo < 0.03 * y) s = Math.min(s, (0.97 * y) / Math.max(y - lo, 1e-7)); //
  if (hi > 1) s = Math.min(s, (1 - y) / Math.max(hi - y, 1e-7));
  q0 = y + (q0 - y) * s;
  q1 = y + (q1 - y) * s;
  q2 = y + (q2 - y) * s;
  //
  const il = Math.min(r, g, b),
    ic = Math.max(Math.max(r, g, b) - il, 1e-7),
    ol = Math.min(q0, q1, q2),
    oc = Math.max(q0, q1, q2) - ol;
  o[0] = enc(q0 + (ol + (oc * (r - il)) / ic - q0) * HUE);
  o[1] = enc(q1 + (ol + (oc * (g - il)) / ic - q1) * HUE);
  o[2] = enc(q2 + (ol + (oc * (b - il)) / ic - q2) * HUE);
  return o;
}
const F = (x) => x.toFixed(6);
const M = (m) => `mat3x3f(${[0, 3, 6, 1, 4, 7, 2, 5, 8].map((i) => F(m[i])).join(',')})`;
export const TONEMAP_WGSL = `
const TM_IN = ${M(IN)}; const TM_OUT = ${M(OUT)};
fn tmLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
// display-linear output of the curve
fn tmCurve(x0: vec4f) -> vec4f { let x = max(x0, vec4f(1e-6)); return pow(1.0 + pow(max(x * x / (x + ${F(FOOT)}), vec4f(1e-7)) * ${F(CK)}, vec4f(${F(-CA * CQ)})), vec4f(${F(-1 / CQ)})); }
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
  var s = 1.0; if (lo < 0.03 * y) { s = min(s, 0.97 * y / max(y - lo, 1e-7)); } if (hi > 1.0) { s = min(s, (1.0 - y) / max(hi - y, 1e-7)); }
  q = y + (q - y) * s;
  let il = tmMin(c); let ic = max(tmMax(c) - il, 1e-7); let ol = tmMin(q); let oc = tmMax(q) - ol;
  q = mix(q, ol + oc * (c - il) / ic, ${F(HUE)});
  return pow(max(q, vec3f(0.0)), vec3f(${F(1 / 2.2)}));
}`;
