export const MARKS = { patch: 0.4, soften: 0, ground: 0.88, edge: 0.8 };
const f4 = (v) => (+v).toFixed(4);

export const SKIN_WGSL = `
fn sk_hash(p: vec2f) -> f32 { var p3 = fract(vec3f(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
fn sk_noise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(sk_hash(i), sk_hash(i + vec2f(1, 0)), u.x), mix(sk_hash(i + vec2f(0, 1)), sk_hash(i + vec2f(1, 1)), u.x), u.y);
}
//
fn sk_fbm(p: vec2f, n: i32) -> f32 {
  var s = 0.0; var a = 0.5; var q = p;
  for (var i = 0; i < n; i++) { s += a * sk_noise(q); q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + 11.7; a *= 0.5; }
  return s / (1.0 - 2.0 * a);
}
fn sdEll(p: vec2f, r: vec2f) -> f32 { let k0 = length(p / r); let k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / k1; }
`;

export const SKIN_PATTERN_WGSL = `
@group(0) @binding(0) var<storage, read> plan: array<vec4f>;
@group(0) @binding(1) var<uniform> skinU: vec4f;               //
@group(0) @binding(2) var<storage, read> hideBuf: array<u32>;   //

fn hideByte(i: u32) -> f32 { return f32((hideBuf[i >> 2u] >> ((i & 3u) * 8u)) & 255u) / 255.0; }
var<private> hd: vec2f;
var<private> nz: array<f32, 14>;
fn planAt(x: f32) -> vec4f {
  let n = f32(arrayLength(&plan) - 1u);
  let f = clamp((x / 1.8) * 0.5 + 0.5, 0.0, 1.0) * n;
  let i = u32(floor(f)); let i2 = min(i + 1u, u32(n));
  return mix(plan[i], plan[i2], f - floor(f));
}

struct Skin { albedo: vec3f, rough: f32, cavity: f32 };

fn sdSegV(p: vec2f, a: vec2f, b: vec2f, ra: f32, rb: f32) -> f32 {
  let pa = p - a; let ba = b - a; let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}
//
fn toRecipe(p: vec2f) -> vec2f { return vec2f(abs(p.x) / skinU.y, (skinU.x - p.y) / skinU.y); }

//
//
fn skinRelief(p0: vec2f, n: vec4f, fineK: f32) -> f32 {
  let q = toRecipe(p0);
  let fin = smoothstep(0.14, 0.24, q.x) * (1.0 - smoothstep(0.40, 0.48, q.x));
  return (n.x - 0.5) * 0.009 + (n.y - 0.5) * 0.0011 * fineK + (n.w - 0.5) * 0.0004 * fin * fineK;
}

//
fn scratches(p: vec2f) -> f32 {
  let w = p + 0.008 * vec2f(sin(p.y * 17.0 + p.x * 9.0), sin(p.x * 13.0));
  var d = sdSegV(w, vec2f(-0.62, 0.30), vec2f(-0.76, 0.18), 0.003, 0.001);
  d = min(d, sdSegV(w, vec2f(0.30, -0.22), vec2f(0.24, -0.36), 0.003, 0.001));
  return (1.0 - smoothstep(0.0, 0.010, d)) * smoothstep(0.3, 0.6, sk_noise(p * 25.0));
}

fn dorsalMarks(p: vec2f) -> vec2f {   //
  let q = toRecipe(p);
  let spir = sdSegV(q, vec2f(0.097, 0.026), vec2f(0.101, 0.038), 0.0022, 0.0015);
  let spirM = 1.0 - smoothstep(-0.001, 0.002, spir);
  var scars = 0.0;
  if (p.x > 1.4) {
    let sc1 = sdEll(p - vec2f(1.60, skinU.x - 0.205 * skinU.y), vec2f(0.030, 0.016));
    let sc2 = sdEll(p - vec2f(1.52, skinU.x - 0.190 * skinU.y), vec2f(0.018, 0.011));
    scars = 1.0 - smoothstep(-0.006, 0.006, min(sc1, sc2) + 0.008 * (nz[13] - 0.5));
  }
  return vec2f(spirM, scars);
}

fn skinSeed(p: vec2f) -> f32 { return select(3.1, 17.3, p.x < 0.0); }
fn dorsalNoise(p: vec2f) -> array<vec2f, 14> {
  let q = toRecipe(p); let seed = skinSeed(p);
  return array<vec2f, 14>(p * 4.0 + 3.1, p * 40.0, q * 18.0 + seed, q * 18.0 + seed + 4.1, q * 45.0 + seed * 1.7, q * 140.0 + seed,
    vec2f(q.y * 40.0, seed), q * 80.0 + seed + 9.0, p * 12.0 + seed, q * 30.0 + seed, q * 30.0 + seed + 2.0, p * 14.0 + 7.0, p * 7.0 + 21.0, p * 80.0);
}

fn dorsalSkin(p: vec2f) -> Skin {
  var s: Skin;
  let q = toRecipe(p);
  let te = planAt(p.x).y;
  let seed = skinSeed(p);

  let mott = nz[0];
  let fine = nz[1];
  let grain = sk_noise(p * 300.0);
  //
  let mid = nz[8];
  var base = vec3f(0.044, 0.046, 0.051) * ${f4(MARKS.ground)} * (0.75 + 0.52 * mott) * (0.80 + 0.40 * mid) * (0.72 + 0.56 * fine) * (0.9 + 0.2 * grain);
  //
  let leD = (planAt(p.x).x - p.y) / skinU.y;
  let eD = min(leD, p.y / skinU.y - te / skinU.y) + (mid - 0.5) * 0.015;
  base *= mix(1.0, ${f4(MARKS.edge)}, (1.0 - smoothstep(0.0, 0.03, eD)) * smoothstep(0.1, 0.22, q.x));

  //

  //
  let teD = (p.y - te) / skinU.y;
  let margin = (1.0 - smoothstep(0.0, 0.012, teD)) * smoothstep(0.36, 0.46, q.x) * 0.1;

  let mk = dorsalMarks(p);
  var col = mix(base * (1.0 + 0.15 * hd.y), vec3f(${f4(MARKS.patch)}, ${f4(MARKS.patch * 1.02)}, ${f4(MARKS.patch * 1.02)}) * (0.9 + 0.2 * fine), hd.x * (0.92 + 0.16 * fine));
  col = mix(col, vec3f(0.30, 0.30, 0.31), margin);
  col = mix(col, vec3f(0.02, 0.02, 0.022), mk.x * 0.8);
  col = mix(col, vec3f(0.30, 0.30, 0.30), mk.y * 0.6);
  col = mix(col, vec3f(0.20, 0.20, 0.21), scratches(p) * 0.3);

  s.albedo = col;
  s.rough = 0.36 + 0.16 * (nz[12] - 0.5) * 2.0 + 0.3 * (fine - 0.5);
  s.cavity = 1.0 - mk.x * 0.4;
  return s;
}

`;
