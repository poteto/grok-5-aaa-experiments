export const LOOKG = {
  wb: 6300,
  tint: -0.12,
  contrast: 1.5,
  pivot: 0.18,
  mid: 0.5,
  white: 5.5,
  toe: 1.0,
  black: 0.01,
  sat: 1.03,
  hueKeep: 0.65,
  hiDesat: 0.15,
  shadeCool: 0.03,
  hiWarm: 0.0,
  orangeSat: 0.95,
  orangeHue: 0.04,
  orangeLum: 0.1,
  blueSat: 1.0,
  blueHue: 0.0,
  snowLift: 0.12,
  fill: -0.03,
  orangeFix: 0.5,
  tame: 0.25,
  shoulder: 0,
};

export const GKEYS = [
  'contrast',
  'pivot',
  'mid',
  'white',
  'toe',
  'black',
  'sat',
  'hueKeep',
  'hiDesat',
  'shadeCool',
  'hiWarm',
  'orangeSat',
  'orangeHue',
  'orangeLum',
  'blueSat',
  'blueHue',
  'snowLift',
  'fill',
  'orangeFix',
  'tame',
];
export const LUTN = 48;

export const GRADE_WGSL = /* wgsl */ `
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn maxc(c: vec3f) -> f32 { return max(c.r, max(c.g, c.b)); }
struct FlG { r: vec4f, g: vec4f, b: vec4f, k: array<vec4f, 5> };
@group(0) @binding(0) var<uniform> FG: FlG;
fn gk(i: i32) -> f32 { return FG.k[i / 4][i % 4]; }
fn gOetf(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
fn gEotf(c: f32) -> f32 { return select(pow((c + 0.055) / 1.055, 2.4), c / 12.92, c <= 0.04045); }
// Logistic sigmoid in log exposure, returning display-linear.
fn gCurve(x: f32) -> f32 {
  let c = gk(0); let m = gEotf(gk(2)); let W = gk(3);
  var e = log2(max(x, 1e-7) / gk(1));
  let s = c * 0.693147 / (1.0 - m);
  let e0 = log((1.0 - m) / m) / s;
  if (e < 0.0) { e *= mix(1.0, gk(4), smoothstep(0.5, 4.0, -e)); }
  if (e > 0.8) { let o = e - 0.8; e = 0.8 + o / (1.0 + FG.r.w * o); }
  let y = 1.0 / (1.0 + exp(-s * (e - e0)));
  let yw = 1.0 / (1.0 + exp(-s * (W - e0)));
  return select(y, min(m + (y - m) * (1.0 - m) / (yw - m), 1.0), e > 0.0);
}
fn gCurve3(c: vec3f) -> vec3f { return vec3f(gCurve(c.r), gCurve(c.g), gCurve(c.b)); }
fn flGrade(cin: vec3f) -> vec3f {
  var c = max(vec3f(dot(FG.r.xyz, cin), dot(FG.g.xyz, cin), dot(FG.b.xyz, cin)), vec3f(0.0));
  let l0 = max(luma(c), 1e-6);
  let ev = log2(l0 / gk(1));
  // opponent axes
  let mx = max(maxc(c), 1e-6); let mn = min(c.r, min(c.g, c.b)); let ch = (mx - mn) / mx;
  let warm = (c.r - c.b) / mx; let red = (c.r - c.g) / mx;
  let orange = smoothstep(0.5, 0.72, warm) * smoothstep(0.25, 0.42, red);
  let blue = smoothstep(0.05, 0.35, -warm);
  let neutral = 1.0 - smoothstep(0.25, 0.6, ch);
  // tonal shaping before the curve
  var gain = gk(16) * neutral * smoothstep(-0.3, 1.5, ev) + gk(17) * (1.0 - smoothstep(-2.0, 0.0, ev)) * smoothstep(-7.0, -3.5, ev) + gk(13) * orange;
  c *= exp2(gain);
  let ws = 1.0 - smoothstep(-2.5, 0.3, ev); let wh = smoothstep(0.2, 2.2, ev);
  let t = vec3f(1.0 - gk(9) * ws + gk(10) * wh, 1.0, 1.0 + gk(9) * 1.4 * ws - gk(10) * wh);
  c *= t / luma(t);
  // hue trims
  let oh = gk(12) * orange; c *= vec3f(1.0, 1.0 + oh, 1.0 - oh * 0.5);
  let fx = gk(18) * orange;
  c.g = mix(c.g, max(c.g, c.b + (c.r - c.b) * 0.3), fx); c.b = mix(c.b, min(c.b, c.g * 0.85), fx);
  let bh = gk(15) * blue; c *= vec3f(1.0 + bh, 1.0 - bh * 0.5, 1.0);
  let l1 = luma(c);
  let s = gk(6) * mix(1.0, gk(11), orange) * mix(1.0, gk(14), blue) * (1.0 - gk(8) * smoothstep(1.2, 3.5, ev)) * (1.0 - gk(19) * smoothstep(0.7, 0.98, ch));
  c = max(mix(vec3f(l1), c, s), vec3f(0.0));
  c *= l1 / max(luma(c), 1e-6);
  // inset toward a wider gamut so saturated light rolls off gently
  let IN = mat3x3f(0.86, 0.06, 0.04, 0.10, 0.88, 0.10, 0.04, 0.06, 0.86);
  let OUT = mat3x3f(1.1735, -0.0769, -0.0456, -0.1283, 1.1538, -0.1282, -0.0456, -0.0769, 1.1739);
  let w = IN * c;
  let pc = gCurve3(w);
  let n = max(luma(w), 1e-6); let nm = mix(n, maxc(w), 0.35);
  var hp = w * (gCurve(nm) / nm);
  let over = maxc(hp); if (over > 1.0) { let y = min(luma(hp), 1.0); hp = mix(vec3f(y), hp, saturate((1.0 - y) / max(over - y, 1e-5))); }
  var o = max(OUT * mix(pc, hp, gk(7)), vec3f(0.0));
  o = gOetf(min(o, vec3f(1.0)));
  return o * (1.0 - gk(5)) + gk(5);
}
`;
export const LUT_WGSL = /* wgsl */ `
const GL_LO = -10.0; const GL_HI = 7.0;
fn gEnc(c: vec3f) -> vec3f { return saturate((log2(max(c, vec3f(1e-7)) / 0.18) - GL_LO) / (GL_HI - GL_LO)); }
fn gDec(u: vec3f) -> vec3f { return 0.18 * exp2(GL_LO + u * (GL_HI - GL_LO)); }
`;
