import { LT_MATH } from '../../wgsl.js';
export const PN = 128,
  NL = 5,
  NLAMP = 12,
  NSEL = 6,
  U_PR = 12,
  U_LAMP = 18,
  NU = U_LAMP + NLAMP * 3;
const UNI = `alias GiReflU = array<vec4f, ${NU}>;`;
const has = (s, n) => new RegExp(`fn\\s+${n}\\s*\\(`).test(s);
export const lightCode = (gi) =>
  LT_MATH +
  UNI +
  gi +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> giReflU: GiReflU;
@group(0) @binding(1) var<storage, read> giReflIn: array<u32>;
@group(0) @binding(2) var giReflE: texture_2d_array<f32>;
@group(0) @binding(3) var giReflS: sampler;
@group(0) @binding(4) var giReflO: texture_storage_2d_array<rgba16float, write>;
fn giReflB(o: u32, pl: u32) -> u32 { let i = o + pl * ${PN * PN}u; return (giReflIn[i >> 2u] >> ((i & 3u) * 8u)) & 255u; }
fn giReflSky(d: vec3f) -> vec3f { ${
    has(gi, 'giSky')
      ? 'return giSky(d, 0.0);'
      : `let K = giReflU[10];
if (K.w <= 0.0) { return ${has(gi, 'giInAProbe') ? 'giInAProbe' : 'giIrr'}(vec3f(0, 2.8, 4.4), d); }
return textureSampleLevel(giReflE, giReflS, ltOct(d), i32(giReflU[9].w) * 6 + 1, 0.0).rgb * K.w * K.rgb;`
  } }
@compute @workgroup_size(8, 8) fn giReflLight(@builtin(global_invocation_id) g: vec3u) {
let P = giReflU[${U_PR} + i32(g.z)]; let d = ltUnoct((vec2f(g.xy) + 0.5) / ${PN}.0);
let o = u32(P.w) * ${PN * PN * 8}u + g.y * ${PN}u + g.x;
let h = f32(giReflB(o, 0u)) / 255.0;
var L: vec3f; var t = 12.0;
if (h > 0.0) {
t = h * h * 14.0; let p = P.xyz + d * t;
let n = ltUnoct(vec2f(f32(giReflB(o, 1u)), f32(giReflB(o, 2u))) / 248.0);
let al = min(vec3f(f32(giReflB(o, 3u)), f32(giReflB(o, 4u)), f32(giReflB(o, 5u))) * (1.1 / 248.0), vec3f(0.9));
let vb = giReflB(o, 7u); let v = f32(select(vb & 15u, vb >> 4u, giReflU[6].w > 0.5)) / 12.0;
${has(gi, 'giHit') ? 'L = giHit(p, n, d);' : 'L = al * (giIrr(p, n) + giReflU[7].rgb * (max(dot(n, giReflU[6].xyz), 0.0) * v));'}
} else { L = giReflSky(d); }
L = max(L, vec3f(0));
textureStore(giReflO, g.xy, g.z, vec4f(L / (1.0 + ltLum(L) / 24.0), t));
}`;
export const FILTER =
  LT_MATH +
  /* wgsl */ `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var dst: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(3) var<uniform> F: vec4f;
@compute @workgroup_size(8, 8) fn giReflFilter(@builtin(global_invocation_id) g: vec3u) {
if (f32(g.x) >= F.y) { return; }
let uv = (vec2f(g.xy) + 0.5) / F.y; let l = i32(g.z);
if (F.z < 0.5) { textureStore(dst, g.xy, g.z, textureSampleLevel(src, smp, uv, l, 0.0)); return; }
let d = ltUnoct(uv); let B = ltOnb(d); var acc = vec4f(0); var ws = 0.0; let a = F.x * F.x;
for (var i = 0; i < 64; i++) {
let uu = (f32(i) + 0.5) / 64.0 * 0.97; let ph = f32(i) * 2.399963;
let ct = sqrt((1.0 - uu) / (1.0 + (a * a - 1.0) * uu)); let st = sqrt(1.0 - ct * ct);
let dir = reflect(-d, B * vec3f(st * cos(ph), st * sin(ph), ct)); let w = max(dot(dir, d), 0.0);
acc += textureSampleLevel(src, smp, ltOct(dir), l, F.w) * w; ws += w;
}
textureStore(dst, g.xy, g.z, acc / max(ws, 1e-4));
}`;
const vis = (stride) =>
  stride
    ? /* wgsl */ `
var<private> giReflV: array<vec4f, 3>;
fn giReflW(w: u32) -> vec4f { return unpack4x8unorm(giInAD[w >> 2u][w & 3u]); }
fn giReflVisAt(p: vec3f) {
let A = bitcast<vec4f>(giInAD[2]); let dim = vec3i(giInAD[3].xyz);
let g = clamp((p - A.xyz) / A.w, vec3f(0), vec3f(dim) - 1.001); let b = vec3i(g); let t = g - vec3f(b);
var v0 = vec4f(0); var v1 = vec4f(0); var v2 = vec4f(0);
for (var k = 0; k < 8; k++) { let o = vec3i(k & 1, (k >> 1) & 1, k >> 2); let q = select(1.0 - t, t, o == vec3i(1)); let c = b + o;
let w = giInAD[1].w + u32((c.z * dim.y + c.y) * dim.x + c.x) * ${stride / 4}u; let f = q.x * q.y * q.z;
v0 += giReflW(w) * f; v1 += giReflW(w + 1u) * f; ${stride > 8 ? 'v2 += giReflW(w + 2u) * f;' : ''} }
giReflV[0] = v0; giReflV[1] = v1; giReflV[2] = v2;
}
fn giReflVis(i: i32) -> f32 { return giReflV[i >> 2][i & 3]; }`
    : 'fn giReflVisAt(p: vec3f) {}\nfn giReflVis(i: i32) -> f32 { return 1.0; }';
export const traceCode = (gi, stride) =>
  LT_MATH +
  UNI +
  (stride ? gi : '') +
  vis(stride) +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> giReflU: GiReflU;
@group(0) @binding(1) var giReflP: texture_2d_array<f32>;
@group(0) @binding(2) var giReflS: sampler;
@group(0) @binding(3) var gN: texture_2d<f32>;
@group(0) @binding(4) var gA: texture_2d<f32>;
@group(0) @binding(5) var gD: texture_2d<f32>;
@group(0) @binding(6) var o0: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var o1: texture_storage_2d<rgba16float, write>;
fn giReflIs(px: vec2i) -> bool { let A = textureLoad(gA, px, 0); return A.a > 0.3 && abs(A.a - 0.8196) > 0.003 && A.r + A.g + A.b > 0.01; }
fn giReflBarrel(p: vec3f, d: vec3f) -> f32 {
let R = 3.9; let s = min(1.0, (R - 0.2) / max(length(p.xz), 1e-3));
let q = vec3f(p.x * s, clamp(p.y, 0.4, 8.6), p.z * s);
let a = max(dot(d.xz, d.xz), 1e-5); let b = dot(q.xz, d.xz); let c = dot(q.xz, q.xz) - R * R;
let iy = 1.0 / select(d.y, 1e-5, abs(d.y) < 1e-5);
return max(min((-b + sqrt(max(b * b - a * c, 0.0))) / a, max((0.2 - q.y) * iy, (8.8 - q.y) * iy)), 0.3);
}
fn giReflTap(i: i32, q: vec3f, lod: f32) -> vec4f {
let P = giReflU[${U_PR} + i];
return textureSampleLevel(giReflP, giReflS, ltOct(normalize(q - P.xyz)), i32(P.w), lod);
}
fn giReflSel(p: vec3f, n: vec3f) -> vec3f {
let q = p + n * 0.4; var b0 = 1e9; var b1 = 1e9; var i0 = 0; var i1 = 0;
for (var i = 0; i < ${NSEL}; i++) { let d = giReflU[${U_PR} + i].xyz - q; let e = dot(d, d);
if (e < b0) { b1 = b0; i1 = i0; b0 = e; i0 = i; } else if (e < b1) { b1 = e; i1 = i; } }
return vec3f(f32(i0), f32(i1), 0.5 * smoothstep(0.5, 1.0, sqrt(b0 / max(b1, 1e-4))));
}
fn giReflMarch(i: i32, p: vec3f, d: vec3f, t0: f32) -> f32 {
let P = giReflU[${U_PR} + i]; var t = t0;
for (var k = 0; k < 3; k++) {
let v = p + d * t - P.xyz; let r = length(v);
let h = textureSampleLevel(giReflP, giReflS, ltOct(v / max(r, 1e-3)), i32(P.w), 2.0).w;
t = clamp(t + (h - r) * 0.7, 0.4, 12.0);
}
return mix(t0, t, 0.7);
}
fn giReflGlint(p: vec3f, n: vec3f, R: vec3f, r: f32) -> vec3f {
var L = vec3f(0); giReflVisAt(p + n * 0.25);
let K = giReflU[11]; let q = 1.0 - min(r, 1.0); let al = max(0.05, r * r);
for (var i = 0; i < min(i32(giReflU[7].w), ${NLAMP}); i++) {
let A = giReflU[${U_LAMP} + i * 3]; let C = giReflU[${U_LAMP + 1} + i * 3]; let D = giReflU[${U_LAMP + 2} + i * 3];
let dv = A.xyz - p; let d2 = max(dot(dv, dv), 1e-4); let id = inverseSqrt(d2); let l = dv * id; let cn = dot(n, l);
if (cn <= 0.0) { continue; }
var k = cn / LT_PI; if (A.w > 0.0) { var x = d2 / (A.w * A.w); x *= x; x = max(1.0 - x, 0.0); k *= x * x; }
let cl = -dot(l, D.xyz); let r2 = C.w * C.w;
if (C.w < 0.0) { k *= max(cl, 0.0) / max(d2, r2 * 0.15); } else { k /= d2 + r2; }
if (D.w > -1.5) { k *= smoothstep(D.w, mix(D.w, 1.0, 0.5), cl); }
let ex = clamp(mix(1.0 + 8.0 * q * q, 2.0 / (al * al + r2 * id * id * 0.5) - 2.0, K.x), 1.0, 120.0);
L += C.rgb * (k * giReflVis(i) * min(K.y, (ex + 1.0) * 0.5 * pow(max(dot(R, l), 1e-6), ex) / max(cn, 0.1)));
}
return L;
}
@compute @workgroup_size(8, 8) fn giReflTrace(@builtin(global_invocation_id) g: vec3u) {
if (any(vec2f(g.xy) >= giReflU[5].zw)) { return; }
let div = i32(giReflU[3].w); let res = giReflU[4]; let mx = vec2i(res.xy) - 1; let base = vec2i(g.xy) * div;
var px = min(base + div / 2, mx); var on = giReflIs(px);
if (!on) { for (var k = 0; k < 4; k++) { px = min(base + vec2i(k & 1, k >> 1) * (div - 1), mx); on = giReflIs(px); if (on) { break; } } }
let d = textureLoad(gD, px, 0).x; let N = textureLoad(gN, px, 0);
if (!on || d > 1e8 || N.w > 0.82) { textureStore(o0, g.xy, vec4f(0)); textureStore(o1, g.xy, vec4f(-1, 0, 0, 0)); return; }
let fc = vec2f(px) + 0.5;
let q = vec2f(fc.x * res.z * 2.0 - 1.0, 1.0 - fc.y * res.w * 2.0) - giReflU[5].xy;
let ray = giReflU[3].xyz + giReflU[1].xyz * q.x * giReflU[1].w + giReflU[2].xyz * q.y * giReflU[2].w;
let p = giReflU[0].xyz + ray * d; let n = normalize(N.xyz); let K = giReflU[9];
var R = reflect(normalize(ray), n); R = normalize(R + n * max(0.04 - dot(R, n), 0.0));
let sel = giReflSel(p, n); let i0 = i32(sel.x);
let t = giReflMarch(i0, p, R, giReflBarrel(p, R));
let wall = smoothstep(3.0, 3.7, length(p.xz));
let lod = clamp((clamp(N.w * K.x, 0.05, 1.0) + K.y * smoothstep(0.8, 3.5, t) + 0.15 * wall) * 5.0, 0.0, 4.0);
var c = giReflTap(i0, p + R * t, lod).rgb;
if (sel.z > 0.02) { c = mix(c, giReflTap(i32(sel.y), p + R * t, lod).rgb, sel.z); }
c += min(giReflGlint(p, n, R, lod * 0.2), vec3f(40));
textureStore(o0, g.xy, vec4f(c, 1)); textureStore(o1, g.xy, vec4f(d, ltOct(n), 1.0 - wall * K.z));
}`;
export const shadeCode = (strong) =>
  UNI +
  /* wgsl */ `
@group(0) @binding(50) var<uniform> giReflU: GiReflU;
@group(0) @binding(51) var giReflT0: texture_2d<f32>;
@group(0) @binding(52) var giReflT1: texture_2d<f32>;
var<private> giReflOn: bool;
fn giReflEnv(env: vec3f) -> vec3f {
let w = smoothstep(0.3, 0.7, hkG.metal) * (1.0 - smoothstep(0.62, 0.77, hkG.rough));
if (w <= 0.0 || abs(hkG.metal - 0.8196) < 0.003 || hkG.albedo.r + hkG.albedo.g + hkG.albedo.b < 0.002) { return env; }
let K = giReflU[8];
let hp = g_project(hkG.pos).xy * K.w - 0.5; let hb = floor(hp); let hf = hp - hb; let lim = vec2i(giReflU[5].zw) - 1;
let d = hkG.depth; let iz = 2.0 / (d * 0.03 + 0.02); let on = ltOct(hkG.n); var c = vec3f(0); var ws = 0.0; var kw = 0.0;
for (var j = 0; j < 4; j++) {
let k = vec2i(j & 1, j >> 1); let q = clamp(vec2i(hb) + k, vec2i(0), lim);
let S = textureLoad(giReflT1, q, 0); if (S.w < 0.1) { continue; }
let b = select(1.0 - hf, hf, k == vec2i(1)); let dz = (S.x - d) * iz;
let dn = S.yz - on; let nw = 1.0 / (1.0 + 60.0 * dot(dn, dn));
let wt = (b.x * b.y + 0.05) / (1.0 + dz * dz) * (0.03 + nw * nw);
c += textureLoad(giReflT0, q, 0).rgb * wt; ws += wt; kw += S.w * wt;
}
if (ws <= 0.0) { return env; }
c /= ws; giReflOn = true;
let a = ltLum(c) + 1e-4; let e = ltLum(env) + 1e-4;
${
  strong
    ? `  let r = clamp(pow(a / e * giReflU[11].z, 1.22), K.y, K.z); c = max(a + (c - a) * 1.25, vec3f(0));
return mix(env, c * (r * e / a * K.x), w * kw / ws);`
    : '  return mix(env, c * (clamp(a, e * K.y, e * K.z) / a * K.x), w * kw / ws);'
}
}
`;
