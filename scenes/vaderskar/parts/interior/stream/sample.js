import { CFG } from './atlas.js';
import { SLOPE, CHART_VEC4, RGH } from './gen.js';

export const common = (c = CFG) => /* wgsl */ `
const FS_T0 = ${c.T0}; const FS_AX = ${c.AX.toFixed(1)}; const FS_PAGE = ${c.PAGE}.0; const FS_BORDER = ${c.BORDER}.0; const FS_TILE = ${c.PAGE + 2 * c.BORDER}.0;
const FS_LEVELS = ${c.LEVELS};
fn fsLod(dx: vec2f, dy: vec2f, aniso: f32) -> f32 {
  let a = length(dx); let b = length(dy);
  let fp = max(min(a, b), max(a, b) / aniso);
  return log2(max(fp, 1e-4));
}
fn fsPick(lod: f32, hold: f32) -> vec2f {
  let x = max(lod - 0.5, 0.0); let l = floor(x);
  let top = f32(FS_LEVELS - 1);
  if (x >= top) { return vec2f(top, smoothstep(top + 0.4, top + 1.6, x - hold)); }
  return vec2f(l, smoothstep(0.3, 0.7, x - l));
}
`;

export const sampleCode = (c = CFG, group = 3) =>
  common(c) +
  /* wgsl */ `
struct FSU { a: vec4f, b: vec4f, c: vec4f, lv: array<vec4u, ${c.LEVELS}> };
@group(${group}) @binding(0) var<uniform> FU: FSU;
@group(${group}) @binding(1) var<storage, read> fCharts: array<vec4f>;
@group(${group}) @binding(2) var<storage, read> fTable: array<u32>;
@group(${group}) @binding(3) var fA: texture_2d<f32>;
@group(${group}) @binding(4) var fB: texture_2d<f32>;
@group(${group}) @binding(5) var fS: sampler;
@group(${group}) @binding(6) var<storage, read> fFade: array<f32>;

fn fsCoord(id: u32, uv: vec2f) -> vec2f {
  let k = id * ${CHART_VEC4}u; let m = fCharts[k]; let at = fCharts[k + 1u];
  return at.xy + (uv - m.xy) * m.zw / vec2f(FS_T0 * FS_AX, FS_T0);
}
fn fsKept(id: u32) -> f32 {
  let k = id * ${CHART_VEC4}u; let kind = fCharts[k + 3u].w; let v = fCharts[k + 4u].w; if (kind > 1.5) { return v; }
  return select(0.0, 1.0 - smoothstep(0.6, 0.85, v), kind > 0.5);
}
struct FS { col: vec3f, w: f32, rough: f32, n: vec2f, lv: f32 };
fn fsNone() -> FS { return FS(vec3f(0.0), 0.0, 0.0, vec2f(0.0), f32(FS_LEVELS)); }
fn fsLin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn fsEntry(q: vec2f, l: i32) -> u32 {
  if (l >= FS_LEVELS) { return 0u; }
  let L = FU.lv[l]; let p = min(vec2u(max(q, vec2f(0.0)) / (FS_PAGE * f32(1 << u32(l)))), L.xy - 1u);
  return fTable[L.z + p.y * L.x + p.x];
}
fn fsFetch(e: u32, q: vec2f, dx: vec2f, dy: vec2f) -> FS {
  let slot = (e & 0xffffu) - 1u; let l = (e >> 16u) & 15u;
  let s = 1.0 / f32(1u << l);
  let t = q * s; let f = t - floor(t / FS_PAGE) * FS_PAGE;
  let row = u32(FU.b.x);
  let o = vec2f(f32(slot % row), f32(slot / row)) * FS_TILE + FS_BORDER;
  let uv = (o + f) * FU.b.yz;
  var gx = dx * s; var gy = dy * s;
  let m = max(length(gx), length(gy)); let k = min(1.0, FU.a.y * 1.5 / max(m, 1e-5));
  gx *= k * FU.b.yz; gy *= k * FU.b.yz;
  let A = textureSampleGrad(fA, fS, uv, gx, gy);
  let B = (textureSampleGrad(fB, fS, uv, gx, gy).xy * 255.0 - 128.0) / 127.0;
  return FS(fsLin(A.rgb), 1.0, (A.a * 255.0 - 128.0) / 127.0 * ${RGH.toFixed(2)}, B * abs(B) * ${SLOPE}, f32(l));
}
fn fsMix(a: FS, b: FS, w: f32) -> FS {
  return FS(mix(a.col, b.col, w), mix(a.w, b.w, w), mix(a.rough, b.rough, w), mix(a.n, b.n, w), mix(a.lv, b.lv, w));
}
fn fsFadeOf(e: u32) -> f32 { if (e == 0u) { return 1.0; } return fFade[(e & 0xffffu) - 1u]; }

fn fsFar(id: u32) -> f32 { return select(0.0, 1.0, fCharts[id * ${CHART_VEC4}u + 3u].w > 1.5); }
fn fsSample(q: vec2f, dx: vec2f, dy: vec2f, far: f32) -> FS {
  let pk = fsPick(fsLod(dx, dy, FU.a.y) + FU.a.x, bitcast<f32>(FU.lv[0].w) + far);
  let l = i32(pk.x); var w = pk.y;
  if (l >= FS_LEVELS) { return fsNone(); }
  var e0 = fsEntry(q, l); var e1 = fsEntry(q, l + 1);
  let f0 = fsFadeOf(e0);
  if (e0 == e1) { w = 1.0; }
  else { w = 1.0 - (1.0 - w) * f0; }
  var s1 = fsNone(); var s0 = fsNone();
  if (e1 != 0u && w > 0.004) {
    s1 = fsFetch(e1, q, dx, dy);
    let f1 = fsFadeOf(e1);
    if (f1 < 1.0) { s1 = fsMix(fsNone(), s1, f1); }
  }
  if (e0 != 0u && w < 0.996) { s0 = fsFetch(e0, q, dx, dy); } else { return s1; }
  if (w <= 0.004) { return s0; }
  return fsMix(s0, s1, w);
}
fn fsK(i: i32) -> f32 { return bitcast<f32>(FU.lv[i].w); }
fn fsAxis(id: u32, k: u32) -> vec3f { return fCharts[id * ${CHART_VEC4}u + k].xyz; }
fn fsKind(id: u32) -> f32 { return fCharts[id * ${CHART_VEC4}u + 3u].w; }
fn fsGrad(uv: vec2f) -> vec2f {
  let B = (textureSampleLevel(fB, fS, uv, 0.0).xy * 255.0 - 128.0) / 127.0; return -(B * abs(B) * ${SLOPE});
}
fn fsGradIn(e: u32, q: vec2f) -> vec2f {
  let slot = (e & 0xffffu) - 1u; let lv = (e >> 16u) & 15u;
  let t = q / f32(1u << lv); let f = t - floor(t / FS_PAGE) * FS_PAGE;
  let row = u32(FU.b.x);
  return fsGrad((vec2f(f32(slot % row), f32(slot / row)) * FS_TILE + FS_BORDER + f) * FU.b.yz);
}
fn fsClimb(q: vec2f, l: i32, L: vec2f, gain: f32) -> vec2f {
  let e = fsEntry(q, l);
  if (e == 0u) { return vec2f(0.0); }
  let lv = f32((e >> 16u) & 15u);
  let c0 = dot(fsGradIn(e, q), L);
  let c1 = dot(fsGradIn(e, q + L * min(fsK(3), FS_BORDER - 1.0) * exp2(lv)), L);
  let g = gain * (0.45 + lv);
  return vec2f(saturate(((c0 + c1) * 0.5 * g - 0.05) * 3.0), saturate((c1 - c0) * g * 2.0)) * fsFadeOf(e);
}
fn fsRelief(q: vec2f, dx: vec2f, dy: vec2f, L: vec2f, gain: f32) -> vec2f {
  let pk = fsPick(fsLod(dx, dy, FU.a.y) + FU.a.x, 0.0);
  let l = i32(pk.x); var c = vec2f(0.0);
  let w = select(pk.y, 0.0, l >= FS_LEVELS - 1);
  if (w < 0.99) { c = fsClimb(q, l, L, gain); }
  if (w > 0.01) { c = mix(c, fsClimb(q, l + 1, L, gain), w); }
  return 1.0 - c;
}
fn fsTint(l: f32) -> vec3f { return 0.55 + 0.45 * cos(6.2831 * (l * 0.17 + vec3f(0.0, 0.33, 0.67))); }
`;
