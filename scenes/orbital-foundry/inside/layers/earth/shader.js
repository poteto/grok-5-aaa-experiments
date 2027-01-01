export const RE = 6371,
  RA = 6451,
  RO = 6771;
export const TILE = 3600;
export const LUT = { nv: 128, ng: 80, na: 16, ns: 40 };
const COMMON = /* wgsl */ `
const earth_R = ${RE}.0; const earth_A = ${RA}.0; const earth_O = ${RO}.0; const earth_PI = 3.14159265;
fn earth_pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn earth_h1(p: vec2i, s: u32) -> f32 { let i = bitcast<vec2u>(p); return f32(earth_pcg(i.x ^ earth_pcg(i.y ^ earth_pcg(s)))) * (1.0 / 4294967295.0); }
fn earth_h2(p: vec2i, s: u32) -> vec2f { let i = bitcast<vec2u>(p); let a = earth_pcg(i.x ^ earth_pcg(i.y ^ earth_pcg(s))); return vec2f(f32(a), f32(earth_pcg(a))) * (1.0 / 4294967295.0); }
fn earth_sq(x: f32) -> f32 { return x * x; }
fn earth_lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
`;

const AIR = /* wgsl */ `
const earth_bR = vec3f(0.0058, 0.0136, 0.0331);
const earth_bM = 0.004; const earth_eM = 0.0044;
const earth_bO = vec3f(0.00065, 0.00188, 0.000085);
//                                                                         
fn earth_chap(X: f32, h: f32, mu: f32) -> f32 {
  let c = sqrt(X + h);
  if (mu >= 0.0) { return c / (c * mu + 1.0) * exp(-h); }
  let x0 = sqrt(max(1.0 - mu * mu, 0.0)) * (X + h);
  return max(2.0 * sqrt(x0) * exp(min(X - x0, 40.0)) - c / (1.0 - c * mu) * exp(-h), 0.0);
}
fn earth_sunT(h: f32, mu: f32) -> vec3f {
  let hh = max(h, 0.0);
  let cR = earth_chap(earth_R / 8.0, hh / 8.0, mu) * 8.0;
  let cM = earth_chap(earth_R / 1.2, hh / 1.2, mu) * 1.2;
  //                                           
  let r = earth_R + hh; let b = r * sqrt(max(1.0 - mu * mu, 0.0));
  let ro = earth_R + 25.0;
  let sl = 15.0 / max(sqrt(max(1.0 - (b * b) / (ro * ro), 0.0)), 0.06);
  var cO = sl * clamp((40.0 - hh) / 30.0, 0.0, 1.0);
  if (mu < 0.0 && hh > 25.0) { cO = sl * 2.0 * clamp((25.0 - (b - earth_R)) / 15.0 + 0.5, 0.0, 1.0) * 0.7 + cO * 0.3; }
  let T = exp(-(earth_bR * cR + vec3f(earth_eM * cM) + earth_bO * cO));
  //                                 
  let edge = select(1.0, smoothstep(-6.0, 8.0, b - earth_R), mu < 0.0);
  return T * edge;
}
`;

const MAP = /* wgsl */ `
const earth_NV = ${LUT.nv}.0; const earth_NG = ${LUT.ng}.0; const earth_NA = ${LUT.na}.0; const earth_NS = ${LUT.ns}.0;
fn earth_gv(t: f32) -> f32 { let g = 1.0 - t; return g * g * 0.6 + g * 0.4; }       //                    
fn earth_gvi(m: f32) -> f32 { return 1.0 - (sqrt(0.16 + 2.4 * m) - 0.4) / 1.2; }
fn earth_sv(t: f32) -> f32 { return 80.0 * t * t; }
fn earth_svi(h: f32) -> f32 { return sqrt(clamp(h / 80.0, 0.0, 1.0)); }
fn earth_ms(t: f32) -> f32 { let x = t * 2.0 - 1.0; return clamp(x * abs(x) * 0.75 + x * 0.25 + 0.1, -0.6, 1.0) ; }
fn earth_msi(m: f32) -> f32 { let y = m - 0.1; let a = abs(y); let x = (sqrt(0.0625 + 3.0 * a) - 0.25) / 1.5; return clamp(sign(y) * x * 0.5 + 0.5, 0.0, 1.0); }
fn earth_az(t: f32) -> f32 { return earth_PI * (t * t * 0.5 + t * 0.5); }
fn earth_azi(a: f32) -> f32 { let y = a / earth_PI; return sqrt(0.25 + 2.0 * y) - 0.5; }
`;
export const BAKE_AIR =
  COMMON +
  AIR +
  MAP +
  /* wgsl */ `
@group(0) @binding(0) var earth_oI: texture_storage_3d<rgba16float, write>;
@group(0) @binding(1) var earth_oT: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(8, 4, 1) fn earth_air(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= ${LUT.nv}u || g.y >= ${LUT.na}u || g.z >= ${LUT.ns}u) { return; }
  let ground = f32(g.x) < earth_NG;
  var b: f32; var mug = 0.0;
  if (ground) { mug = earth_gv(f32(g.x) / (earth_NG - 1.0)); b = earth_R * sqrt(max(1.0 - mug * mug, 0.0)); }
  else { b = earth_R + earth_sv((f32(g.x) - earth_NG) / (earth_NV - earth_NG - 1.0)); }
  let sa = b / earth_O; let ca = sqrt(max(1.0 - sa * sa, 0.0));
  let az = earth_az(f32(g.y) / (earth_NA - 1.0));
  let ms = earth_ms(f32(g.z) / (earth_NS - 1.0));
  let L = vec3f(sqrt(max(1.0 - ms * ms, 0.0)), ms, 0.0);
  let d = vec3f(sa * cos(az), -ca, sa * sin(az));
  let o = vec3f(0.0, earth_O, 0.0);
  let tm = earth_O * ca;
  let ha = sqrt(max(earth_A * earth_A - b * b, 0.0));
  let t0 = tm - ha; let t1 = select(tm + ha, tm - earth_R * mug, ground);
  let cs = dot(d, L);
  let pR = 0.0596831 * (1.0 + cs * cs);
  let gg = 0.78; let pM = 0.0795775 * (1.0 - gg * gg) / pow(1.0 + gg * gg - 2.0 * gg * cs, 1.5);
  let N = 32; var T = vec3f(1.0); var I = vec3f(0.0); var prev = t0;
  for (var i = 0; i < N; i++) {
    var f = (f32(i) + 1.0) / f32(N);
    if (ground) { f = 1.0 - (1.0 - f) * (1.0 - f); } else { let q = f * 2.0 - 1.0; f = 0.5 + 0.5 * sign(q) * pow(abs(q), 1.6); }
    let tn = mix(t0, t1, f); let ds = tn - prev; let p = o + d * (prev + ds * 0.5); prev = tn;
    let r = length(p); let h = max(r - earth_R, 0.0);
    let dR = exp(-h / 8.0); let dM = exp(-h / 1.2); let dO = max(1.0 - abs(h - 25.0) / 15.0, 0.0);
    let sR = earth_bR * dR; let sM = earth_bM * dM;
    let ext = sR + vec3f(earth_eM * dM) + earth_bO * dO;
    let mu = dot(p / r, L);
    let Ts = earth_sunT(h, mu);
    //                                                                                
    let msl = smoothstep(-0.12, 0.6, mu);
    let multi = (sR + vec3f(sM)) * vec3f(0.55, 0.75, 1.0) * 0.04 * msl;
    let S = (sR * pR + vec3f(sM * pM)) * Ts + multi;
    let st = exp(-ext * ds);
    I += T * (S - S * st) / max(ext, vec3f(1e-7));
    T *= st;
  }
  textureStore(earth_oI, g, vec4f(I * earth_PI, 1.0));
  textureStore(earth_oT, g, vec4f(T, 1.0));
}`;

const NOISE = /* wgsl */ `
fn earth_hh(p: vec2u) -> u32 { var v = p.x * 1664525u + p.y * 1013904223u; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v; }
fn earth_q(p: vec2i, n: vec2i, s: u32) -> vec2f { let q = vec2u(((p % n) + n) % n); let a = earth_hh(q + vec2u(s * 7919u, s * 104729u)); return vec2f(f32(a & 65535u), f32(a >> 16u)) / 65535.0; }
fn earth_g(p: vec2i, n: vec2i, s: u32, f: vec2f) -> f32 { let a = earth_q(p, n, s).x * 6.2831853; return dot(vec2f(cos(a), sin(a)), f); }
fn earth_gn(uv: vec2f, n: vec2i, s: u32) -> f32 {
  let p = uv * vec2f(n); let i = vec2i(floor(p)); let f = fract(p); let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(earth_g(i, n, s, f), earth_g(i + vec2i(1, 0), n, s, f - vec2f(1, 0)), w.x),
             mix(earth_g(i + vec2i(0, 1), n, s, f - vec2f(0, 1)), earth_g(i + vec2i(1, 1), n, s, f - vec2f(1, 1)), w.x), w.y);
}
fn earth_fbm(uv: vec2f, n0: vec2i, oct: i32, gain: f32, s: u32) -> f32 {
  var a = 0.5; var t = 0.0; var w = 0.0; var n = n0;
  for (var i = 0; i < oct; i++) { t += a * earth_gn(uv + vec2f(f32(i) * 0.1371, f32(i) * 0.2917), n, s + u32(i)); w += a; a *= gain; n *= 2; }
  return t / w;
}
fn earth_ridge(uv: vec2f, n0: vec2i, oct: i32, s: u32) -> f32 {
  var a = 0.5; var t = 0.0; var w = 0.0; var n = n0;
  for (var i = 0; i < oct; i++) { let v = 1.0 - abs(earth_gn(uv + f32(i) * 0.371, n, s + u32(i)) * 1.6); t += a * v * v; w += a; a *= 0.55; n *= 2; }
  return t / w;
}
fn earth_cell(uv: vec2f, n: vec2i, s: u32) -> vec2f {
  let p = uv * vec2f(n); let i = vec2i(floor(p)); let f = fract(p); var m = 4.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let h = earth_q(i + o, n, s); let d = vec2f(o) + h - f; let l = dot(d, d);
    if (l < m) { m = l; id = fract(h.x * 13.7 + h.y * 5.3); } } }
  return vec2f(sqrt(m), id);
}
`;

export const BAKE_DETAIL =
  COMMON +
  NOISE +
  /* wgsl */ `
@group(0) @binding(0) var earth_oD: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn earth_detail(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / vec2f(textureDimensions(earth_oD));
  let w = vec2f(earth_fbm(uv, vec2i(4), 3, 0.5, 11u), earth_fbm(uv, vec2i(4), 3, 0.5, 23u));
  let r = earth_fbm(uv + w * 0.08, vec2i(4), 8, 0.56, 31u) * 1.9 + 0.5;
  let c1 = 1.0 - earth_cell(uv + w * 0.05, vec2i(8), 5u).x; let c2 = 1.0 - earth_cell(uv + w * 0.04, vec2i(20), 6u).x; let c3 = 1.0 - earth_cell(uv + w * 0.03, vec2i(48), 7u).x;
  let b = (c1 * 0.4 + c2 * 0.35 + c3 * 0.25) * 0.8 + (earth_fbm(uv, vec2i(12), 6, 0.6, 41u) * 0.9 + 0.1);
  let fine = earth_fbm(uv, vec2i(48), 3, 0.6, 47u);
  let p1 = earth_cell(uv + w * 0.03, vec2i(24), 8u); let p2 = earth_cell(uv + w * 0.02, vec2i(56), 9u);
  let k1 = saturate(1.0 - (p1.x + fine * 1.1) / (0.3 + 0.5 * p1.y)); let k2 = saturate(1.0 - (p2.x + fine * 1.2) / (0.35 + 0.45 * p2.y));
  let pf = max(k1 * step(0.4, fract(p1.y * 7.0)), k2 * 0.85);
  let a = earth_ridge(uv + w * 0.12, vec2i(3, 10), 7, 71u) * 0.7 + earth_fbm(uv + w * 0.1, vec2i(4, 20), 6, 0.6, 83u) * 1.0 + 0.1;
  textureStore(earth_oD, g.xy, saturate(vec4f(r, b, pf, a)));
}`;

export const BAKE_FLOW =
  COMMON +
  NOISE +
  /* wgsl */ `
struct earth_F { a: vec4f, b: vec4f };
@group(0) @binding(0) var<uniform> earth_f: earth_F;
@group(0) @binding(1) var earth_oF: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn earth_flow(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / vec2f(textureDimensions(earth_oF));
  let s = u32(earth_f.a.x) * 97u;
  let w = vec2f(earth_fbm(uv, vec2i(3), 4, 0.5, s + 111u), earth_fbm(uv, vec2i(3), 4, 0.5, s + 123u));
  let w2 = vec2f(earth_fbm(uv + w * 0.2, vec2i(7), 3, 0.5, s + 131u), earth_fbm(uv + w * 0.2, vec2i(7), 3, 0.5, s + 137u));
  let sh = vec2f(uv.x + uv.y, uv.y) + w * 0.12 + w2 * 0.035;
  let st = i32(earth_f.b.x);
  let r = earth_fbm(sh, vec2i(3, st), 8, 0.55, s + 151u) * 2.2 + 0.5;
  let cu = earth_fbm(uv + w * 0.1, vec2i(4), 6, 0.55, s + 161u) * 2.2 + 0.5;
  let t = earth_fbm(uv + w * 0.12, vec2i(3), 9, 0.55, 53u) * 1.9 + 0.5 + (earth_ridge(uv + w * 0.08, vec2i(8), 6, 61u) - 0.6) * 0.25;
  let ci = earth_fbm(sh + w2 * 0.08, vec2i(3, 10), 7, 0.6, s + 171u) * 2.2 + 0.5;
  textureStore(earth_oF, g.xy, vec4f(r, cu, t, ci));
}`;

export const BAKE_CLOUD =
  COMMON +
  NOISE +
  /* wgsl */ `
struct earth_F { a: vec4f, b: vec4f }; //                                                         
@group(0) @binding(0) var<uniform> earth_f: earth_F;
@group(0) @binding(1) var earth_W: texture_2d<f32>;
@group(0) @binding(2) var earth_D: texture_2d<f32>;
@group(0) @binding(3) var earth_s: sampler;
@group(0) @binding(4) var earth_oC: texture_storage_2d<rgba8unorm, write>;
fn earth_d(uv: vec2f) -> vec4f { return textureSampleLevel(earth_D, earth_s, uv, 0.0); }
@compute @workgroup_size(8, 8) fn earth_cloud(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / vec2f(textureDimensions(earth_oC));
  let A = textureSampleLevel(earth_W, earth_s, uv, 0.0);
  let cov = earth_f.a.y; let o = fract(earth_f.a.x * 0.618);
  let w = (A.ga - 0.5) * 0.02;
  //                                      
  let u1 = vec2f(uv.x + uv.y, uv.y - uv.x) * 2.0 + w * 3.0 + o;
  let u2 = vec2f(uv.x * 2.0 + uv.y, uv.y * 2.0 - uv.x) * 4.0 + o * 3.0;
  let u3 = vec2f(uv.x + uv.y, uv.y) * vec2f(14.0, 24.0) + o * 7.0;
  let B = earth_d(u1); let C = earth_d(u2 + (B.rg - 0.5) * 0.15); let E = earth_d(u3 + (C.rg - 0.5) * 0.1);
  let f = A.r * 0.7 + B.r * 0.3;
  let det = (B.g - 0.5) + (C.g - 0.5) * 0.8 + (C.r - 0.5) * 0.5 + (E.g - 0.5) * 0.45;
  let th = 0.60 + (0.5 - cov) * 0.6 + earth_f.a.z;
  let on = smoothstep(0.0, 0.1, cov);
  let x = f + det * 0.26 - th;
  let body = smoothstep(-0.02, 0.10, x);
  let core = smoothstep(0.0, 0.3, x);
  let lump = saturate(0.5 + det * 1.5);
  var tau = body * (2.5 + 14.0 * core) * (0.25 + 1.5 * lump);
  var hgt = body * (0.2 + 0.4 * core + 0.45 * lump);

  //                                                                     
  let reg = smoothstep(0.45, 0.62, A.g + (cov - 0.45) * 0.3);
  let near = smoothstep(-0.22, -0.03, x);
  let su = vec2f(uv.x + uv.y, uv.y) + w;
  let street = earth_d(vec2f(su.x * 3.0, su.y * 14.0) + o).r;
  let clump = smoothstep(0.53, 0.68, earth_d(uv * 9.0 + o + 0.5).r + (C.g - 0.5) * 0.3);
  let org = mix(clump, smoothstep(0.5, 0.7, street) * (0.4 + 0.8 * clump), earth_f.b.y);
  let amt = saturate(max(reg * earth_f.b.z, near * 0.4)) * org;
  let pf = max(E.b, C.b * 0.9 * smoothstep(0.4, 0.9, amt));
  let cu = smoothstep(0.2, 0.65, pf * (0.3 + 1.1 * amt) + (E.g - 0.5) * 0.5) * smoothstep(0.05, 0.3, amt);
  let tauC = cu * (5.0 + 10.0 * amt);
  if (tauC > tau) { hgt = max(hgt, cu * (0.15 + 0.3 * amt)); }
  tau = max(tau, tauC);

  //                                    
  let deck = smoothstep(0.56, 0.68, (1.0 - A.g) + (f - 0.5) * 0.8 + det * 0.15 + (cov - 0.45) * 0.5) * earth_f.b.w;
  let cells = saturate((C.g - 0.3) * 2.2 + (E.g - 0.5) * 1.0 + (B.g - 0.5));
  let tauD = deck * (0.5 + 8.0 * cells * cells * 1.3);
  if (tauD > tau) { hgt = max(hgt, deck * (0.15 + 0.08 * cells)); }
  tau = max(tau, tauD) * on;
  if (cov > 0.85) { tau += (cov - 0.85) * 80.0; }

  let fib = earth_d(vec2f(su.x * 2.0, su.y * 5.0) + w * 2.0 + o).a * 0.65 + earth_d(vec2f(su.x * 5.0, su.y * 13.0) + o).a * 0.35;
  let ci = smoothstep(0.5, 0.8, A.a * 0.55 + fib * 0.55) * smoothstep(-0.25, 0.05, x) * 0.55 * on * earth_f.a.w;
  let op = 1.0 - exp(-tau * 0.35);
  let alb = tau / (tau + 7.0);
  textureStore(earth_oC, g.xy, saturate(vec4f(op, hgt * on, ci, alb)));
}`;
export const MIP = /* wgsl */ `
@group(0) @binding(0) var earth_src: texture_2d<f32>;
@group(0) @binding(1) var earth_dst: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn earth_mip(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(earth_dst); if (g.x >= d.x || g.y >= d.y) { return; }
  let i = vec2i(g.xy) * 2;
  textureStore(earth_dst, g.xy, 0.25 * (textureLoad(earth_src, i, 0) + textureLoad(earth_src, i + vec2i(1, 0), 0) + textureLoad(earth_src, i + vec2i(0, 1), 0) + textureLoad(earth_src, i + vec2i(1, 1), 0)));
}`;
export const SLOTS = [
  'right',
  'up',
  'fwd',
  'res',
  'zen',
  'sun',
  'sunT',
  'bx',
  'by',
  'look',
  'look2',
  'disc',
  'mode',
  'rise',
  'k',
];
export const SHADE =
  COMMON +
  AIR +
  MAP +
  /* wgsl */ `
struct earth_U { ${SLOTS.map((s) => s + ': vec4f').join(', ')} };
//                                                                                                
//                                                                                                                              
//                                                               
@group(0) @binding(0) var<uniform> earth_u: earth_U;
@group(0) @binding(1) var earth_lin: sampler;
@group(0) @binding(2) var earth_aniso: sampler;
@group(0) @binding(3) var earth_C: texture_2d<f32>;
@group(0) @binding(4) var earth_airI: texture_3d<f32>;
@group(0) @binding(5) var earth_airT: texture_3d<f32>;
@group(0) @binding(7) var earth_D: texture_2d<f32>;
@group(0) @binding(8) var earth_W: texture_2d<f32>;

const earth_M = mat2x2f(0.8, 0.6, -0.6, 0.8);
fn earth_tapC(p: vec2f, gx: vec2f, gy: vec2f) -> vec4f { return textureSampleGrad(earth_C, earth_aniso, p, gx, gy); }
fn earth_tap(p: vec2f, gx: vec2f, gy: vec2f, s: f32) -> vec4f { return textureSampleGrad(earth_D, earth_aniso, earth_M * p * s, earth_M * gx * s, earth_M * gy * s); }

fn earth_lut(x: f32, az: f32) -> vec3f {
  return vec3f((x + 0.5) / earth_NV, (earth_azi(az) * (earth_NA - 1.0) + 0.5) / earth_NA, (earth_u.sun.w * (earth_NS - 1.0) + 0.5) / earth_NS);
}
//                                                                       
fn earth_blue(c: vec3f) -> vec3f {
  let l = earth_lum(c);
  let b = vec3f(min(c.r, c.g * 0.62), max(c.g, c.b * 0.42), max(c.b, c.g * 1.5));
  return mix(c, b, earth_u.look2.y);
}

fn earth_ground(d: vec3f, dx: vec3f, dy: vec3f, mug: f32, t: f32, az: f32, cheap: bool) -> vec3f {
  let up = earth_u.zen.xyz; let o = up * earth_O; let L = earth_u.sun.xyz;
  let n = normalize(o + d * t);
  let mu0 = dot(n, L);
  let lc = earth_lut(earth_gvi(mug) * (earth_NG - 1.0), az);
  let haze = earth_u.look2.x;
  let I = earth_blue(textureSampleLevel(earth_airI, earth_lin, lc, 0.0).rgb) * haze * mix(0.95, 0.6, smoothstep(0.0, 0.45, mug));
  var T = textureSampleLevel(earth_airT, earth_lin, lc, 0.0).rgb;
  if (mu0 < -0.08) { return I; }
  T = mix(T, vec3f(T.g) * vec3f(1.0) + (T - T.g) * 0.5, earth_u.look2.y);
  let dn = min(dot(d, n), -0.03);
  let wx = (dx - d * (dot(dx, n) / dn)) * t; let wy = (dy - d * (dot(dy, n) / dn)) * t;
  let ex = earth_u.bx.xyz; let ey = earth_u.by.xyz;
  let gx = vec2f(dot(wx, ex), dot(wx, ey)); let gy = vec2f(dot(wy, ex), dot(wy, ey));
  let p = vec2f(dot(n, ex), dot(n, ey)) * earth_R + vec2f(earth_u.bx.w, earth_u.by.w);
  let s = 1.0 / (${TILE}.0 * earth_u.k.z);

  let lit = smoothstep(-0.06, 0.06, mu0);
  let m0 = max(mu0, 0.0);
  let Ts = mix(vec3f(1.0), earth_sunT(3.0, max(mu0, 0.02)), mix(1.0, 0.5, earth_u.look2.y)) * lit;
  let direct = Ts * (m0 * 0.85 + 0.15 * sqrt(m0));
  let amb = vec3f(0.04, 0.065, 0.12) * smoothstep(-0.1, 0.4, mu0);

  let uv = p * s; let ux = gx * s; let uy = gy * s;
  var C = earth_tapC(uv, ux, uy);
  var c = C.r; var h = C.g;
  var sh = c * 0.4; var rel = 0.9;
  let lt = L - n * mu0; let lh = vec2f(dot(lt, ex), dot(lt, ey));
  let ld = lh / max(length(lh), 1e-3);
  let slope = clamp(m0 / max(length(lh), 0.05), 0.2, 2.5);
  if (!cheap) {
    // fine structure close to the camera
    let foot = max(length(gx), length(gy));
    let nearK = 1.0 - smoothstep(0.5, 2.0, foot);
    var fd = 0.0; var fr = 0.0;
    if (nearK > 0.0) {
      let fs = 1.0 / 150.0;
      let F = earth_tap(p, gx, gy, fs); let F2 = earth_tap(p + ld * 1.2, gx, gy, fs);
      fd = ((F.g - 0.5) + (F.r - 0.5) * 0.6) * nearK; fr = (F.g - F2.g) * nearK;
      let edge = c * (1.0 - c) * 4.0;
      c = saturate(c + fd * 0.9 * edge);
    }
    //                                                    
    let H = 7.0; //                            
    let d1 = max(2.0, foot * 1.5); let d2 = d1 * 3.0; let d3 = d1 * 8.0;
    let s1 = earth_tapC(uv + ld * d1 * s, ux * 1.3, uy * 1.3).g;
    let s2 = earth_tapC(uv + ld * d2 * s, ux * 2.5, uy * 2.5).g;
    let s3 = earth_tapC(uv + ld * d3 * s, ux * 5.0, uy * 5.0).g;
    let rise1 = (s1 - h) * H / d1; let rise2 = (s2 - h) * H / d2; let rise3 = (s3 - h) * H / d3;
    let occ = max(max(rise1, rise2), rise3 * 0.8);
    let sl = min(slope, 1.2);
    rel = clamp(0.95 - occ / sl * 0.9 + fr * 1.5 + fd * 0.3, 0.45, 1.25);
    rel *= 0.85 + 0.25 * saturate(h * 1.6);
    //                       
    let off = clamp(6.0 / slope, 3.0, 25.0);
    sh = earth_tapC(uv + ld * off * s, ux * 1.5, uy * 1.5).r;
  }
  sh *= earth_u.look.y;

  var sea = vec3f(0.004, 0.017, 0.052);
  var land = 0.0; var soil = vec3f(0.0);
  if (earth_u.k.y > 0.0) {
    let ls = 1.0 / (7000.0 * earth_u.k.z); let q = p + vec2f(1700.0, 900.0);
    let G = textureSampleGrad(earth_W, earth_aniso, q * ls, gx * ls, gy * ls);
    let G2 = earth_tap(q, gx, gy, ls * 5.3);
    var G3 = vec4f(0.5); if (!cheap) { G3 = earth_tap(q + 300.0, gx, gy, ls * 23.0); }
    let e = G.b * 0.8 + G2.r * 0.2 + (G3.r - 0.5) * 0.05 - (0.5 + (0.5 - earth_u.k.y) * 0.6);
    land = smoothstep(0.0, 0.006, e);
    let dry = smoothstep(0.45, 0.65, G.g * 0.6 + G2.a * 0.4 + 0.05 + e);
    soil = mix(vec3f(0.06, 0.09, 0.035), vec3f(0.42, 0.30, 0.15), dry);
    soil *= 0.75 + 0.6 * (G2.a - 0.3) + 0.5 * (G3.r - 0.5) + 0.3 * (G3.g - 0.5);
    soil = mix(soil, vec3f(0.22, 0.19, 0.13), smoothstep(0.1, 0.25, e) * 0.5);
    sea = mix(sea, vec3f(0.02, 0.11, 0.14), exp(min(e, 0.0) / 0.012) * 0.8);
  }
  var surf = mix(sea, soil, land) * (direct * (1.0 - 0.8 * sh) + amb * (1.0 - 0.3 * sh));
  let V = -d; let mu = max(mug, 0.02);
  let Hv = normalize(L + V); let nh = max(dot(n, Hv), 0.05); let vh = max(dot(V, Hv), 0.0);
  let sg = 0.02; let c2s = nh * nh; let tb = (1.0 - c2s) / c2s;
  let Fr = 0.02 + 0.98 * pow(1.0 - vh, 5.0);
  let gl = earth_PI * Fr * exp(-tb / sg) / (4.0 * sg * max(mu, 0.12) * c2s * c2s);
  let water = 1.0 - land;
  surf += Ts * min(gl * 0.5, 2.5) * earth_u.look.x * water * (1.0 - sh);
  let Fs = min(0.02 + 0.98 * pow(1.0 - mu, 5.0), 0.3);
  surf += Fs * vec3f(0.08, 0.16, 0.32) * smoothstep(-0.1, 0.4, mu0) * water * (1.0 - 0.5 * sh);

  let alb = 0.55 + 0.55 * saturate(C.a / max(C.r, 0.05));
  let cl = vec3f(0.95, 0.96, 0.98) * alb * (direct * rel + amb * 1.6);
  surf = mix(surf, cl, c);
  surf = mix(surf, vec3f(0.95) * (direct + amb * 1.5), C.b * earth_u.look.z);
  let k = mix(mix(1.0, 0.75, land), 0.55, c);
  T = mix(vec3f(1.0), T, saturate(k * haze));
  return surf * T + I * k * (1.0 - 0.35 * sh * (1.0 - c));
}

fn earth_stars(d: vec3f, pa: f32) -> vec3f {
  let a = abs(d); var uv: vec2f; var f = 0;
  if (a.x > a.y && a.x > a.z) { uv = d.yz / a.x; f = select(0, 1, d.x < 0.0); } else if (a.y > a.z) { uv = d.xz / a.y; f = select(2, 3, d.y < 0.0); } else { uv = d.xy / a.z; f = select(4, 5, d.z < 0.0); }
  let N = 160.0; let p = uv * N; let i = vec2i(floor(p)); let h = earth_h2(i, u32(f) + 90u);
  if (h.x > 0.12) { return vec3f(0); }
  let c = vec2f(i) + 0.25 + 0.5 * earth_h2(i, u32(f) + 190u);
  let r = length(p - c) / N / max(pa, 1e-5);
  return vec3f(0.9, 0.95, 1.0) * exp(-r * r * 1.5) * pow(h.y, 6.0) * 0.6;
}

//                                                 
fn earth_sky(d: vec3f, dx: vec3f, dy: vec3f, env: bool) -> vec3f {
  let up = earth_u.zen.xyz;
  let ca = -dot(d, up);
  let pv = d + up * ca; let sa = length(pv);
  let b = earth_O * sa;
  let pa = max(length(dx), 1e-5);
  var col = vec3f(0.0);
  let hA = atan2(sa, ca) - asin(earth_R / earth_O);
  let w = pa * 0.75;
  if (ca > 0.0 && b < earth_A + 20.0) {
    let az = acos(clamp(dot(pv / max(sa, 1e-6), earth_u.sunT.xyz), -1.0, 1.0));
    let cov = 1.0 - smoothstep(-w, w, hA);
    var gcol = vec3f(0.0); var scol = vec3f(0.0);
    if (cov > 0.0) {
      let q = min(b / earth_R, 0.99999); let mug = sqrt(max(1.0 - q * q, 0.0));
      gcol = earth_ground(d, dx, dy, mug, earth_O * ca - earth_R * mug, az, env || earth_u.sunT.w > 0.5);
    }
    if (cov < 1.0) {
      let h = max(b - earth_R, 0.0);
      let lc = earth_lut(earth_NG + earth_svi(h) * (earth_NV - earth_NG - 1.0), az);
      scol = earth_blue(textureSampleLevel(earth_airI, earth_lin, lc, 0.0).rgb) * earth_u.look2.x * 1.1;
    }
    col = mix(scol, gcol, cov);
    if (earth_u.rise.z > 0.5) { //                                                                          
      let along = exp(-az / 0.35) ; let wide = exp(-az / 0.9);
      let hh = hA;
      let band = exp(-earth_sq((hh - 0.002) / 0.006));
      let low = exp(-earth_sq((hh + 0.004) / 0.012));
      let high = exp(-max(hh, 0.0) / 0.012) * smoothstep(-0.01, 0.004, hh);
      let warm = mix(vec3f(1.0, 0.75, 0.5), vec3f(1.0, 0.42, 0.12), earth_u.rise.y);
      col += (warm * (band * 1.6 * along + low * 0.35 * wide) + vec3f(0.25, 0.5, 1.0) * high * 0.35 * wide) * earth_u.rise.x;
    }
  }
  let pk = max(col.r, max(col.g, col.b));
  if (pk > 1.6) { col *= (1.6 + (pk - 1.6) / (1.0 + (pk - 1.6) / 2.0)) / pk; }
  if (!env) {
    let outside = smoothstep(-w, w, hA);
    if (earth_u.look.w > 0.0 && outside > 0.0) { col += earth_stars(d, pa) * earth_u.look.w * outside; }
    if (earth_u.disc.w > 0.0 && outside > 0.0) {
      let cs = dot(d, earth_u.disc.xyz);
      if (cs > 0.99) {
        let r = sqrt(max(2.0 - 2.0 * cs, 0.0)); let rr = max(0.00465, pa * 1.5);
        let h = max(b - earth_R, 0.0);
        let tint = select(vec3f(1.0), earth_sunT(h, 0.0), ca > 0.0 && h < 80.0);
        col += tint * (60.0 * (1.0 - smoothstep(rr - pa, rr + pa, r)) + 1.5 * exp(-r / 0.006)) * earth_u.disc.w * outside;
      }
    }
    if (earth_u.rise.w > 0.0) {
      let r = acos(clamp(dot(d, earth_u.disc.xyz), -1.0, 1.0));
      col += vec3f(1.0, 0.8, 0.6) * (0.6 / (1.0 + earth_sq(r / 0.012)) + 0.08 / (1.0 + earth_sq(r / 0.06))) * exp(-r / 0.4) * earth_u.rise.w;
    }
  }
  return max(col, vec3f(0.0)) * earth_u.zen.w;
}
`;
export const MAIN =
  SHADE +
  /* wgsl */ `
@group(0) @binding(6) var earth_depth: texture_depth_2d;
@vertex fn earth_vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn earth_fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  if (textureLoad(earth_depth, vec2i(fc.xy), 0) > 0.0) { discard; }
  let ndc = vec2f(fc.x / earth_u.res.x * 2.0 - 1.0, 1.0 - fc.y / earth_u.res.y * 2.0) + earth_u.res.zw;
  let d = normalize(earth_u.fwd.xyz + earth_u.right.xyz * ndc.x * earth_u.right.w + earth_u.up.xyz * ndc.y * earth_u.up.w);
  let kk = 2.0 * earth_u.up.w / earth_u.res.y * dot(d, earth_u.fwd.xyz);
  let dx = (earth_u.right.xyz - d * dot(d, earth_u.right.xyz)) * kk; let dy = (earth_u.up.xyz - d * dot(d, earth_u.up.xyz)) * kk;
  return vec4f(earth_sky(d, dx, dy, false), 0.0);
}`;
export const ENV =
  SHADE +
  /* wgsl */ `
@group(0) @binding(6) var<storage, read_write> earth_out: array<vec4f>;
fn earth_eq(u: f32, v: f32) -> vec3f { let a = (u * 2.0 - 1.0) * earth_PI; let t = v * earth_PI; return vec3f(sin(t) * cos(a), cos(t), sin(t) * sin(a)); }
@compute @workgroup_size(8, 8) fn earth_env(@builtin(global_invocation_id) g: vec3u) {
  let W = u32(earth_u.mode.z); let H = W / 2u; if (g.x >= W || g.y >= H) { return; }
  let u = (f32(g.x) + 0.5) / f32(W); let v = (f32(g.y) + 0.5) / f32(H);
  let d = earth_eq(u, v); let pa = earth_PI / f32(H);
  let ax = normalize(cross(d, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(d.y) > 0.99))); let ay = cross(d, ax);
  var c = vec3f(0.0);
  for (var k = 0; k < 4; k++) {
    let o = (vec2f(f32(k & 1), f32(k >> 1)) - 0.5) * 0.5;
    c += earth_sky(normalize(d + (ax * o.x + ay * o.y) * pa), ax * pa * 0.7, ay * pa * 0.7, true);
  }
  earth_out[g.y * W + g.x] = vec4f(c * 0.25, 1.0);
}`;

export const CUBE =
  SHADE +
  /* wgsl */ `
@group(0) @binding(6) var earth_cube: texture_storage_2d_array<rgba16float, write>;
fn earth_face(f: u32, s: f32, t: f32) -> vec3f {
  switch f { case 0u: { return vec3f(1, -t, -s); } case 1u: { return vec3f(-1, -t, s); } case 2u: { return vec3f(s, 1, t); }
    case 3u: { return vec3f(s, -1, -t); } case 4u: { return vec3f(s, -t, 1); } default: { return vec3f(-s, -t, -1); } }
}
@compute @workgroup_size(8, 8) fn earth_cubeK(@builtin(global_invocation_id) g: vec3u) {
  let N = earth_u.mode.z; if (f32(g.x) >= N || f32(g.y) >= N) { return; }
  let st = (vec2f(g.xy) + 0.5) / N * 2.0 - 1.0; let e = 2.0 / N;
  var d: vec3f; var dx: vec3f; var dy: vec3f;
  if (earth_u.mode.x > 2.5) {
    d = vec3f(st.x, 1.0 - abs(st.x) - abs(st.y), st.y);
    let t = max(-d.y, 0.0); d.x += select(t, -t, d.x >= 0.0); d.z += select(t, -t, d.z >= 0.0); d = normalize(d);
    let a = normalize(cross(d, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(d.y) > 0.9))); dx = a * 0.02; dy = cross(d, a) * 0.02;
  } else {
    d = normalize(earth_face(g.z, st.x, st.y));
    dx = (normalize(earth_face(g.z, st.x + e, st.y)) - d) * 1.5; dy = (normalize(earth_face(g.z, st.x, st.y + e)) - d) * 1.5;
  }
  var c = earth_sky(d, dx, dy, true) * earth_u.mode.w;
  let l = earth_lum(c); c = mix(vec3f(l), c, earth_u.mode.y);
  textureStore(earth_cube, g.xy, g.z, vec4f(min(c, vec3f(64.0)), 1.0));
}`;
