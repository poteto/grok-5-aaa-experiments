const shared = (K, n) => /* wgsl */ `
${K}
const optics_LW = vec3f(0.2126, 0.7152, 0.0722);
const optics_STEP = 1.75;
fn optics_ex() -> f32 { return U.a.x * select(1.0, 1.0 + floor(U.d.w / 4.0) / 100.0, optics_k_lift6() > 0.5); }
fn optics_ch(c: vec3f) -> f32 { let m = max(c.r, max(c.g, c.b)); return (m - min(c.r, min(c.g, c.b))) / max(m, 1e-5); }
fn optics_neutral(c: vec3f) -> f32 { return 1.0 - smoothstep(optics_k_neutral(), optics_k_neutral() + 0.3, optics_ch(c)); }
fn optics_u(l: f32) -> f32 { return (clamp((l + 8.0) / 16.0, 0.0, 1.0) * 127.0 + 0.5) / 128.0; }
//                                                    
fn optics_loss(slope: f32, x: f32, steep: f32) -> f32 { return smoothstep(optics_k_loss0(), optics_k_loss1(), 1.0 - slope / (optics_k_ref() * steep)) * smoothstep(-0.5, 0.3, x); }
`;
export const common = (K, n) => /* wgsl */ `
struct optics_Fin { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f }
@group(0) @binding(0) var<uniform> U: optics_Fin;
@group(0) @binding(1) var<uniform> optics_P: array<vec4f, ${n}>;
@group(0) @binding(2) var optics_s: sampler;
@group(0) @binding(3) var optics_cal: texture_2d<f32>;
${shared(K, n)}
struct optics_O { @location(0) a: vec4f, @location(1) b: vec4f }
`;

export const CAL = /* wgsl */ `
@fragment fn optics_fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let l = -8.0 + 16.0 * floor(fc.x) / 127.0;
  let uv = select(vec2f(0.5), vec2f(0.5 + 0.8 / 1.7778, 0.5), fc.y > 1.0);
  let o = clamp(of_grade(vec3f(exp2(l)), uv, U.e), vec3f(0), vec3f(1));
  return vec4f(dot(o, vec3f(0.2126, 0.7152, 0.0722)), 0, 0, 1);
}`;

export const ANCHOR = /* wgsl */ `
@group(0) @binding(4) var optics_t0: texture_2d<f32>;
fn optics_at(i: i32, r: i32) -> f32 { return textureLoad(optics_t0, vec2i(clamp(i, 0, 127), r), 0).x; }
fn optics_find(v: f32, r: i32) -> f32 {
  var prev = optics_at(0, r);
  for (var i = 1; i < 128; i++) {
    let d = optics_at(i, r);
    if (d >= v) { return -8.0 + 16.0 * (f32(i - 1) + clamp((v - prev) / max(d - prev, 1e-5), 0.0, 1.0)) / 127.0; }
    prev = d;
  }
  return 8.0;
}
@fragment fn optics_fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let i = i32(fc.x);
  if (fc.y < 1.0) { return vec4f(optics_at(i, 0), max(optics_at(i + 2, 0) - optics_at(i - 2, 0), 0.0) / (64.0 / 127.0), 0, 1); }
  var top = 0.0; var steep = 0.05;
  for (var k = 16; k < 126; k += 2) { top = max(top, optics_at(k, 0)); steep = max(steep, (optics_at(k + 2, 0) - optics_at(k - 2, 0)) / (64.0 / 127.0)); }
  top = max(max(top, optics_at(127, 0)), 0.3);
  let knee = optics_find(optics_k_knee() * top, 0);
  //                                                                              
  let dv = clamp(optics_find(0.5 * top, 1) - optics_find(0.5 * top, 0), 0.0, 2.0);
  return vec4f(knee, top, (1.0 - exp2(-dv)) / 0.6836, steep);
}`;
const VIG = /* wgsl */ `
fn optics_vig(uv: vec2f, k: f32) -> f32 { return log2(max(1.0 - k * smoothstep(0.3, 1.1, length((uv - 0.5) * vec2f(1.7778, 1.0))), 0.2)); }
`;

export const PREP =
  VIG +
  /* wgsl */ `
@group(0) @binding(4) var optics_t0: texture_2d<f32>;
@group(0) @binding(5) var optics_t1: texture_2d<f32>;
fn optics_bin(x: f32, k: f32) -> vec2f {
  let c = k * optics_STEP; let d = x - c;
  let open = select(d, min(d, 0.0), k > 1.5);
  let r = optics_k_range();
  let w = exp(-0.5 * open * open / (r * r)) * exp2(optics_k_upper() * clamp(d, -2.5, 2.5)) * 0.25;
  return vec2f(w, w * x);
}
@fragment fn optics_fs(@builtin(position) fc: vec4f) -> optics_O {
  let dim = vec2f(textureDimensions(optics_t0)); let od = max(floor(dim / max(1.0, dim.y / 270.0) + 0.5), vec2f(1));
  let uv = fc.xy / od; let A = textureLoad(optics_cal, vec2i(0, 1), 0);
  let ex = optics_ex(); let vg = optics_vig(uv, A.z) - A.x;
  var a = vec4f(0); var b = vec4f(0);
  for (var i = 0; i < 4; i++) {
    let q = uv + (vec2f(f32(i & 1), f32(i >> 1)) - 0.5) * 0.5 / od;
    let on = select(1.0, 0.0, textureLoad(optics_t1, vec2i(min(q * dim, dim - 1.0)), 0).x > 1e8); let geo = mix(optics_k_sky(), 1.0, on);
    let c = clamp(textureSampleLevel(optics_t0, optics_s, q, 0).rgb * ex, vec3f(0), vec3f(4000));
    let x = clamp(log2(max(dot(c, optics_LW), 1e-5)) + vg, -5.0, 8.0);
    let n = geo * optics_neutral(c);
    a += vec4f(optics_bin(x, 0.0), optics_bin(x, 1.0)) * n;
    b += vec4f(optics_bin(x, 2.0) * n, on, n * optics_loss(textureSampleLevel(optics_cal, optics_s, vec2f(optics_u(x + A.x), 0.25), 0).y, x, A.w));
  }
  return optics_O(a * 0.25, b * 0.25);
}`;
export const BLUR = (dir) => /* wgsl */ `
@group(0) @binding(4) var optics_t0: texture_2d<f32>;
@group(0) @binding(5) var optics_t1: texture_2d<f32>;
@fragment fn optics_fs(@builtin(position) fc: vec4f) -> optics_O {
  let dim = vec2f(textureDimensions(optics_t0)); let uv = fc.xy / dim; let d = ${dir} / dim;
  var a = textureSampleLevel(optics_t0, optics_s, uv, 0); var b = textureSampleLevel(optics_t1, optics_s, uv, 0); var n = 1.0;
  for (var i = 0; i < 4; i++) {
    let x = 1.5 + 2.0 * f32(i); let w = 2.0 * exp(-x * x / 18.0);
    a += w * (textureSampleLevel(optics_t0, optics_s, uv + d * x, 0) + textureSampleLevel(optics_t0, optics_s, uv - d * x, 0));
    b += w * (textureSampleLevel(optics_t1, optics_s, uv + d * x, 0) + textureSampleLevel(optics_t1, optics_s, uv - d * x, 0));
    n += 2.0 * w;
  }
  return optics_O(a / n, b / n);
}`;

export const METER = /* wgsl */ `
@group(0) @binding(4) var optics_t0: texture_2d<f32>;
@group(0) @binding(5) var optics_t1: texture_2d<f32>;
@fragment fn optics_fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  var m = 0.0;
  for (var j = 0; j < 18; j++) { for (var i = 0; i < 32; i++) {
    m += textureSampleLevel(optics_t1, optics_s, (vec2f(f32(i), f32(j)) + 0.5) / vec2f(32, 18), 0).w; } }
  return vec4f(m / 576.0, 0, 0, 1);
}`;
export const final = (K, n) => /* wgsl */ `
@group(0) @binding(8) var<uniform> optics_P: array<vec4f, ${n}>;
@group(0) @binding(9) var optics_cal: texture_2d<f32>;
@group(0) @binding(10) var optics_f0: texture_2d<f32>;
@group(0) @binding(11) var optics_f1: texture_2d<f32>;
@group(0) @binding(12) var optics_m0: texture_2d<f32>;
@group(0) @binding(13) var optics_m1: texture_2d<f32>;
@group(0) @binding(14) var optics_mt: texture_2d<f32>;
${shared(K, n)}
${VIG}
fn optics_D(l: f32) -> vec2f { return textureSampleLevel(optics_cal, s, vec2f(optics_u(l), 0.25), 0).xy; }
//                                    
fn optics_slice(a: vec4f, b: vec4f, x: f32) -> vec2f {
  let p = clamp(x / optics_STEP, 0.0, 2.0);
  let t = max(1.0 - abs(vec3f(p) - vec3f(0, 1, 2)), vec3f(0));
  let q = t.x * a.xy + t.y * a.zw + t.z * b.xy;
  return vec2f(q.y / max(q.x, 1e-5), q.x * 4.0);
}
fn optics_shape(d0: f32) -> f32 { let d = max(d0, 0.0) * smoothstep(0.0, optics_k_quiet(), d0); return 0.5 * pow(d * 2.0, optics_k_shape()); }
fn optics_apply(o0: vec3f, c: vec3f, uv: vec2f) -> vec3f {
  let st = optics_k_strength();
  if (st <= 0.0) { return o0; }
  let A = textureLoad(optics_cal, vec2i(0, 1), 0);
  let cc = max(c, vec3f(0));
  let l = log2(max(dot(cc, optics_LW), 1e-5)) + optics_vig(uv, A.z);
  let x = l - A.x;
  if (x < -1.6) { return select(o0, vec3f(0), optics_k_debug() > 0.5); }
  let o = clamp(o0, vec3f(0), vec3f(1));
  let f1 = textureSampleLevel(optics_f1, s, uv, 0);
  let geo = mix(optics_k_sky(), 1.0, smoothstep(0.3, 0.9, f1.z));
  let neu = optics_neutral(cc);
  if (geo * neu <= 0.0) { return select(o0, vec3f(0), optics_k_debug() > 0.5); }
  let M = optics_slice(textureSampleLevel(optics_m0, s, uv, 0), textureSampleLevel(optics_m1, s, uv, 0), x);
  let N = optics_slice(textureSampleLevel(optics_f0, s, uv, 0), f1, x);
  let nf = select(x, N.x, N.y > 1e-3);
  let R = M.x;
  let here = optics_D(l); let there = optics_D(R + A.x);
  let loss = optics_loss(there.y, R, A.w);
  let cover = smoothstep(optics_k_cover() * 0.3, optics_k_cover(), M.y);
  let d = R - x;
  let reach = optics_k_reach();
  let inside = (1.0 - smoothstep(reach, reach * 1.7, d)) * (1.0 - smoothstep(0.8, 1.8, -d)) * (1.0 - smoothstep(optics_k_hot(), optics_k_hot() + 1.5, R));
  let w = loss * cover * inside * geo * neu * smoothstep(-1.6, -0.9, x) * min(st, 1.0);
  if (optics_k_debug() > 0.5) { return vec3f(w, 0.5 + d * 0.5, 0.5 + (nf - x)); }
  if (w <= 0.001) { return o0; }
  //                                                      
  let mass = textureLoad(optics_mt, vec2i(0, 0), 0).x;
  let g0 = optics_k_gain() * clamp(A.w, 0.12, 0.35);
  let over = mass * optics_k_spend() * g0 / max(optics_k_budget(), 1e-5);
  let hold = max(1.0 / max(over, 1.0), optics_k_floor());
  let more = clamp(st, 1.0, 2.5); let g = g0 * more * hold; let lim = optics_k_limit() * min(more, 1.5) * mix(0.4, 1.0, hold);
  //                                                         
  let dd = d * mix(optics_k_lean(), 1.0, hold) + optics_k_fine() * (nf - x) - optics_k_shift() * (1.0 - hold);
  var T = here.x;
  if (dd > 0.0) {
    let want = lim * tanh(min(g * optics_shape(dd) / max(lim, 1e-4), 8.0));
    let nat = max(there.x - here.x, 0.0);
    T -= w * max(want - nat, 0.0);
  } else {
    let want = g * optics_k_lift() * optics_shape(-dd);
    let nat = max(here.x - there.x, 0.0);
    let room = max(A.y * 0.975 - here.x, 0.0);
    let up = w * max(want - nat, 0.0);
    T += room * (1.0 - exp(-up / max(room, 1e-4)));
  }
  var r = T / max(here.x, 1e-3);
  if (r > 1.0) { r = min(r, max(1.0, 0.975 / max(max(o.r, max(o.g, o.b)), 1e-3))); }
  return o * r;
}`;
