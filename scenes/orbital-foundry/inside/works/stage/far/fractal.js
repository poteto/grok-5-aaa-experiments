//
//
const NOISE = /* wgsl */ `
fn hh(p: vec2u) -> u32 { var v = p.x * 1664525u + p.y * 1013904223u; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v; }
fn h2(p: vec2i, n: i32, s: u32) -> vec2f { let q = vec2u(((p % n) + n) % n); let a = hh(q + vec2u(s * 7919u, s * 104729u)); let b = hh(vec2u(a, s + 17u)); return vec2f(f32(a & 65535u), f32(b & 65535u)) / 65535.0; }
fn gn(p: vec2f, n: i32, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r = array<f32, 4>();
  for (var k = 0; k < 4; k++) { let o = vec2i(k & 1, k >> 1); let a = h2(i + o, n, s).x * 6.2831853; r[k] = dot(vec2f(cos(a), sin(a)), f - vec2f(o)); }
  return mix(mix(r[0], r[1], w.x), mix(r[2], r[3], w.x), w.y);
}
fn fbm(uv: vec2f, n0: i32, oct: i32, s: u32, g: f32) -> f32 { var a = 0.5; var t = 0.0; var n = n0; var sum = 0.0;
  for (var i = 0; i < oct; i++) { t += a * gn(uv * f32(n), n, s + u32(i)); sum += a; a *= g; n *= 2; } return t / sum; }
fn ridge(uv: vec2f, n0: i32, oct: i32, s: u32) -> f32 { var a = 0.5; var t = 0.0; var n = n0; var sum = 0.0;
  for (var i = 0; i < oct; i++) { let v = 1.0 - abs(gn(uv * f32(n), n, s + u32(i)) * 1.6); t += a * v * v; sum += a; a *= 0.55; n *= 2; } return t / sum; }
fn cell(uv: vec2f, n: i32, s: u32) -> f32 { let p = uv * f32(n); let i = vec2i(floor(p)); let f = fract(p); var m = 4.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = vec2i(x, y); let d = vec2f(o) + h2(i + o, n, s) - f; m = min(m, dot(d, d)); } } return sqrt(m); }
`;

export const NOISE_BAKE =
  NOISE +
  /* wgsl */ `
@group(0) @binding(0) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn bake(@builtin(global_invocation_id) g: vec3u) {
  let N = vec2f(textureDimensions(dst)); let uv = (vec2f(g.xy) + 0.5) / N;
  let w = vec2f(fbm(uv, 4, 4, 11u, 0.5), fbm(uv, 4, 4, 23u, 0.5));
  //                                                                     
  let r = fbm(uv + w * 0.10, 4, 9, 31u, 0.56) * 1.9 + 0.5;
  let c1 = 1.0 - cell(uv + w * 0.05, 24, 5u); let c2 = 1.0 - cell(uv + w * 0.04, 64, 6u); let c3 = 1.0 - cell(uv + w * 0.03, 160, 7u);
  let gch = (c1 * 0.4 + c2 * 0.35 + c3 * 0.25) * 0.75 + (fbm(uv, 32, 5, 41u, 0.6) * 0.9 + 0.12);
  let b = fbm(uv + w * 0.12, 3, 10, 53u, 0.55) * 1.9 + 0.5 + (ridge(uv + w * 0.08, 8, 6, 61u) - 0.6) * 0.25;
  let a = ridge(uv + w * 0.15, 6, 7, 71u) * 0.8 + fbm(uv, 16, 6, 83u, 0.6) * 0.8 + 0.05;
  textureStore(dst, g.xy, vec4f(r, gch, b, a));
}`;
export const NOISE_MIP = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn mip(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(dst); if (g.x >= d.x || g.y >= d.y) { return; }
  let i = vec2i(g.xy) * 2;
  textureStore(dst, g.xy, 0.25 * (textureLoad(src, i, 0) + textureLoad(src, i + vec2i(1, 0), 0) + textureLoad(src, i + vec2i(0, 1), 0) + textureLoad(src, i + vec2i(1, 1), 0)));
}`;

export const FRACTAL = /* wgsl */ `
fn tap(p: vec2f, gx: vec2f, gy: vec2f, s: f32, o: vec2f) -> vec4f { return textureSampleGrad(nT, rep, p * s + o, gx * s, gy * s); }
fn tapR(p: vec2f, gx: vec2f, gy: vec2f, s: f32, o: vec2f) -> vec4f { let m = mat2x2f(0.8, 0.6, -0.6, 0.8); return textureSampleGrad(nT, rep, m * p * s + o, m * gx * s, m * gy * s); }
//                                                                                        
fn fractal(p: vec2f, gx: vec2f, gy: vec2f, c: f32, cheap: bool) -> vec2f {
  let s = 1.0 / u.fr.y;
  let A = tap(p, gx, gy, s, vec2f(0.13, 0.71));
  let w = (A.ba - 0.5) * 220.0 * (u.fr.y / 4200.0);
  let B = tapR(p + w, gx, gy, s * 4.3, vec2f(0.71, 0.13) + 0.31);
  var f = mix(0.5, A.r * 0.6 + B.r * 0.4, u.fr.z);
  var det = B.g - 0.5;
  let th = 0.5 + (0.5 - c) * u.fr.w;
  var fine = 0.0;
  if (!cheap) {
    let C = tap(p + w * 0.5 + (B.rg - 0.5) * 30.0, gx, gy, s * 15.0, vec2f(0.17, 0.61));
    let E = tapR(p + (C.rg - 0.5) * 6.0, gx, gy, s * 47.0, vec2f(0.53, 0.29));
    det += (C.g - 0.5) * 0.8 + (C.r - 0.5) * 0.6 + (E.g - 0.5) * 0.6;
    fine = smoothstep(0.62, 0.8, C.g * 0.6 + E.g * 0.5) * smoothstep(th - 0.16, th - 0.02, f) * 0.7;
  }
  let x = f + det * 0.26 - th;
  let body = smoothstep(-0.03, 0.12, x);
  let wisp = smoothstep(0.64, 0.86, B.a * 0.6 + A.a * 0.5) * smoothstep(th - 0.2, th, f) * 0.3;
  let gate = 1.0;
  let a = saturate(max(max(body * (0.6 + 0.6 * saturate(0.5 + det * 1.8)), wisp), fine)) * gate;
  return vec2f(a, saturate(0.15 + x * 4.0 + det * 1.2) * body * gate);
}
`;

//
//
export const SOFT = /* wgsl */ `
fn softCloud(p: vec2f, gx: vec2f, gy: vec2f, c: f32, cheap: bool) -> vec4f {
  let s = 1.0 / u.fr.y;
  let A = tap(p, gx, gy, s, vec2f(0.13, 0.71));
  let w = (A.ba - 0.5) * 220.0 * (u.fr.y / 4200.0);
  let B = tapR(p + w, gx, gy, s * 4.3, vec2f(0.71, 0.13) + 0.31);
  let f = mix(0.5, A.r * 0.6 + B.r * 0.4, u.fr.z);
  let th = 0.5 + (0.5 - c) * u.fr.w;
  let q = p + w * 0.25;
  let M3 = mat2x2f(0.28, -0.96, 0.96, 0.28);
  let C = textureSampleGrad(nT, rep, M3 * q * s * 6.0 + vec2f(0.17, 0.61), M3 * gx * s * 7.0, M3 * gy * s * 7.0);
  let D = tapR(q, gx * 1.3, gy * 1.3, s * 15.0, vec2f(0.41, 0.83));
  var det = (B.g - 0.55) * 1.0 + (C.g - 0.55) * 1.1 + (C.r - 0.48) * 0.4 + (D.g - 0.55) * 0.7;
  var fine = 0.0; var fib = B.a * 0.6 + C.a * 0.4;
  if (!cheap) {
    let E = tap(q, gx * 1.6, gy * 1.6, s * 37.0, vec2f(0.53, 0.29));
    det += (E.g - 0.55) * 0.45 * u.fr2.w;
    let x0 = f + det * 0.26 - th;
    fine = smoothstep(0.68, 0.82, D.g + (E.g - 0.55) * 0.4) * smoothstep(-0.14, -0.02, x0) * 0.8;
  }
  let x = f + det * 0.24 - th + 0.015;
  let body = smoothstep(-0.04, 0.14, x);
  let core = smoothstep(0.0, u.fr2.y, x);
  let lump = saturate(0.5 + (det + (B.r - 0.48) * 0.4) * 1.5);
  var tau = body * (2.5 + 14.0 * core) * (0.25 + 1.5 * lump);
  var hgt = body * (0.2 + 0.4 * core + 0.45 * lump);
  let tauC = fine * 4.0;
  hgt = max(hgt, fine * 0.3); tau = max(tau, tauC);
  let veil = smoothstep(0.55, 0.85, fib * 0.6 + A.a * 0.55) * smoothstep(-0.25, 0.05, x) * u.fr2.z;
  let op = 1.0 - exp(-tau * 0.35);
  return vec4f(op, hgt, tau / (tau + 7.0), veil);
}
`;
