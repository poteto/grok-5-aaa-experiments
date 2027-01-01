import { COMMON_WGSL } from '../../../engine/shaders/common.js';
import { SURFACE_WGSL } from '../../../engine/shaders/surface.js';
import { computeSafe, stripEntryPoints, stripUnusedFns, arrayTextures } from './wgslutil.js';
import { dropDeadStores } from '../../../engine/shader-trim.js';

export const VCH = 30;

const VOX_COMMON = /* wgsl */ `
struct VoxU {
  vmin: vec4f,      //
  dims: vec4u,      //
  p0: vec4f,        //
  p1: vec4f,
};
struct ObjU {
  info: vec4u,      //
  p: vec4f,         //
  q: vec4f,         //
};
@group(3) @binding(0) var<uniform> VU: VoxU;
@group(3) @binding(1) var<uniform> OU: ObjU;
@group(3) @binding(2) var<storage, read> vbuf: array<f32>;
@group(3) @binding(3) var<storage, read> ibuf: array<u32>;
@group(3) @binding(4) var<storage, read_write> vacc: array<atomic<u32>>;
@group(3) @binding(5) var<storage, read_write> queue: array<atomic<u32>>;
@group(3) @binding(6) var<storage, read_write> queueItems: array<vec4u>;
`;

const VOX_KERNEL = /* wgsl */ `
const VSTRIDE: u32 = 20u;
fn ldv(i: u32) -> VIn {
  let o = i * VSTRIDE;
  var v: VIn;
  v.pos = vec3f(vbuf[o], vbuf[o + 1u], vbuf[o + 2u]);
  v.nrm = vec3f(vbuf[o + 3u], vbuf[o + 4u], vbuf[o + 5u]);
  v.uv = vec2f(vbuf[o + 6u], vbuf[o + 7u]);
  v.col = vec4f(vbuf[o + 8u], vbuf[o + 9u], vbuf[o + 10u], vbuf[o + 11u]);
  v.wind = vec4f(vbuf[o + 12u], vbuf[o + 13u], vbuf[o + 14u], vbuf[o + 15u]);
  v.extra = vec4f(vbuf[o + 16u], vbuf[o + 17u], vbuf[o + 18u], vbuf[o + 19u]);
  return v;
}
fn lerpv(a: VIn, b: VIn, c: VIn, w: vec3f) -> VIn {
  var v: VIn;
  v.pos = a.pos * w.x + b.pos * w.y + c.pos * w.z;
  v.nrm = a.nrm * w.x + b.nrm * w.y + c.nrm * w.z;
  v.uv = a.uv * w.x + b.uv * w.y + c.uv * w.z;
  v.col = a.col * w.x + b.col * w.y + c.col * w.z;
  v.wind = a.wind * w.x + b.wind * w.y + c.wind * w.z;
  v.extra = a.extra * w.x + b.extra * w.y + c.extra * w.z;
  return v;
}

struct Tri { a: VIn, b: VIn, c: VIn, wa: vec3f, wb: vec3f, wc: vec3f, n: vec3f, area: f32, inst: Instance };

fn loadTri(ti: u32, ii: u32) -> Tri {
  var t: Tri;
  t.inst = instances[ii];
  t.a = ldv(ibuf[ti * 3u]); t.b = ldv(ibuf[ti * 3u + 1u]); t.c = ldv(ibuf[ti * 3u + 2u]);
  t.wa = instXform(t.inst, t.a.pos); t.wb = instXform(t.inst, t.b.pos); t.wc = instXform(t.inst, t.c.pos);
  let cr = cross(t.wb - t.wa, t.wc - t.wa);
  let l = length(cr);
  t.area = 0.5 * l;
  t.n = select(vec3f(0.0, 1.0, 0.0), cr / l, l > 1e-20);
  return t;
}

fn addFix(idx: u32, v: f32) {
  if (v <= 0.0) { return; }
  atomicAdd(&vacc[idx], u32(v * VU.p0.x + 0.5));
}

fn triSubdiv(t: Tri) -> u32 {
  let e = max(max(length(t.wb - t.wa), length(t.wc - t.wb)), length(t.wa - t.wc));
  return u32(clamp(ceil(e / (VU.vmin.w * VU.p0.y)), 1.0, 4096.0));
}

fn emit(wp: vec3f, n: vec3f, area: f32, si_in: SurfaceIn) {
  let g = (wp - VU.vmin.xyz) / VU.vmin.w;
  if (any(g < vec3f(0.0)) || any(g >= vec3f(VU.dims.xyz))) { return; }
  let c = vec3u(g);
  let vi = (c.x + VU.dims.x * (c.y + VU.dims.y * c.z)) * ${VCH}u;
  let an = abs(n);
  let cls = OU.info.z;
  if (cls == 2u || cls == 3u) {
    let a = area * OU.p.y;
    addFix(vi + 17u, a * an.x); addFix(vi + 18u, a * an.y); addFix(vi + 19u, a * an.z);
    let t = OU.q.rgb * OU.q.w;
    addFix(vi + 20u, t.x * a); addFix(vi + 21u, t.y * a); addFix(vi + 22u, t.z * a);
    addFix(vi + 23u, a);
    return;
  }
  var si = si_in;
  let s = materialSurface(si);
  var cover = 1.0;
  if (OU.p.x >= 0.0) {
    if (s.alpha < OU.p.x) { return; }
  } else {
    cover = clamp(s.alpha, 0.0, 1.0);
    if (cover <= 0.0) { cover = 1.0; }
  }
  let a = area * cover * OU.p.y;
  if (a <= 0.0) { return; }
  var alb = clamp(s.albedo, vec3f(0.0), vec3f(1.0));
  alb = mix(alb, alb * 0.5, clamp(s.metalness, 0.0, 1.0));
  let isFol = cls == 1u || (cls == 4u && any(s.transmission > vec3f(0.001)));
  if (isFol) {
    addFix(vi + 6u, a * an.x); addFix(vi + 7u, a * an.y); addFix(vi + 8u, a * an.z);
    let tr = clamp(s.transmission * OU.p.z, vec3f(0.0), vec3f(0.95));
    addFix(vi + 13u, tr.x * a); addFix(vi + 14u, tr.y * a); addFix(vi + 15u, tr.z * a);
    addFix(vi + 16u, a);
  } else {
    var fn_ = n;
    if (dot(fn_, s.n) < 0.0 && cls == 0u && (OU.info.w & 1u) != 0u) { fn_ = -fn_; }
    addFix(vi + select(1u, 0u, fn_.x >= 0.0), a * an.x);
    addFix(vi + select(3u, 2u, fn_.y >= 0.0), a * an.y);
    addFix(vi + select(5u, 4u, fn_.z >= 0.0), a * an.z);
  }
  addFix(vi + 9u, alb.x * a); addFix(vi + 10u, alb.y * a); addFix(vi + 11u, alb.z * a);
  addFix(vi + 12u, a);
}

fn splatMask(wp: vec3f, axes: vec3<bool>) {
  let g = (wp - VU.vmin.xyz) / VU.vmin.w;
  if (any(g < vec3f(0.0)) || any(g >= vec3f(VU.dims.xyz))) { return; }
  let c = vec3u(g);
  let s = min(vec3u((g - vec3f(c)) * 8.0), vec3u(7u));
  let vi = (c.x + VU.dims.x * (c.y + VU.dims.y * c.z)) * ${VCH}u + 24u;
  if (axes.x) { let b = s.y + 8u * s.z; atomicOr(&vacc[vi + (b >> 5u)], 1u << (b & 31u)); }
  if (axes.y) { let b = s.x + 8u * s.z; atomicOr(&vacc[vi + 2u + (b >> 5u)], 1u << (b & 31u)); }
  if (axes.z) { let b = s.x + 8u * s.y; atomicOr(&vacc[vi + 4u + (b >> 5u)], 1u << (b & 31u)); }
}

fn maskTri(t: Tri, part: u32, parts: u32) {
  let axes = abs(t.n) > vec3f(0.05);
  var a = t.wa; var b = t.wb; var c = t.wc;
  let lab = length(b - a); let lbc = length(c - b); let lca = length(a - c);
  if (lbc >= lab && lbc >= lca) { a = t.wb; b = t.wc; c = t.wa; }
  else if (lca >= lab && lca >= lbc) { a = t.wc; b = t.wa; c = t.wb; }
  let L = max(lab, max(lbc, lca));
  let h = VU.vmin.w / 8.0 * 0.7;
  let ns = u32(clamp(ceil(L / h), 1.0, 16384.0));
  let ab = b - a;
  let tc = clamp(dot(c - a, ab) / max(dot(ab, ab), 1e-20), 0.0, 1.0);
  let vmax = VU.vmin.xyz + vec3f(VU.dims.xyz) * VU.vmin.w;
  for (var i = part; i < ns; i += parts) {
    let u = (f32(i) + 0.5) / f32(ns);
    let p = a + ab * u;
    var e: vec3f;
    if (u < tc) { e = mix(a, c, u / max(tc, 1e-6)); } else { e = mix(b, c, (1.0 - u) / max(1.0 - tc, 1e-6)); }
    if (any(max(p, e) < VU.vmin.xyz) || any(min(p, e) > vmax)) { continue; }
    let nw = u32(clamp(ceil(length(e - p) / h), 1.0, 4096.0));
    for (var j = 0u; j < nw; j++) { splatMask(mix(p, e, (f32(j) + 0.5) / f32(nw)), axes); }
  }
}

fn sampleTri(t: Tri, n: u32, k0: u32, k1: u32) {
  let inv = 1.0 / f32(n);
  let subArea = t.area * inv * inv;
  for (var k = k0; k < k1; k++) {
    let fk = f32(k);
    let fn2 = f32(n);
    var i = u32(floor(fn2 - sqrt(max(fn2 * fn2 - fk, 0.0))));
    loop { if (i > 0u && (i * (2u * n - i)) > k) { i--; } else { break; } }
    loop { if ((i + 1u) * (2u * n - (i + 1u)) <= k) { i++; } else { break; } }
    let r = k - i * (2u * n - i);
    let j = r / 2u;
    let upper = (r & 1u) == 1u;
    var bu: f32; var bv: f32;
    if (!upper) { bu = (f32(i) + 1.0 / 3.0) * inv; bv = (f32(j) + 1.0 / 3.0) * inv; }
    else { bu = (f32(i) + 2.0 / 3.0) * inv; bv = (f32(j) + 2.0 / 3.0) * inv; }
    let w = vec3f(1.0 - bu - bv, bu, bv);
    let v = lerpv(t.a, t.b, t.c, w);
    let wp = t.wa * w.x + t.wb * w.y + t.wc * w.z;
    var si: SurfaceIn;
    si.wp = wp;
    var sn = instNormal(t.inst, v.nrm);
    if (dot(sn, sn) < 1e-8) { sn = t.n; }
    si.n = normalize(sn);
    si.v = si.n; si.uv = v.uv; si.col = v.col; si.extra = v.extra; si.iparams = t.inst.params; si.lp = v.pos;
    si.front = true; si.fragCoord = vec2f(0.5); si.time = 0.0;
    emit(wp, t.n, subArea, si);
  }
}

const CHUNK: u32 = 256u;

@compute @workgroup_size(64) fn voxMain(@builtin(global_invocation_id) gid: vec3u, @builtin(num_workgroups) nwg: vec3u) {
  let id = gid.x + gid.y * nwg.x * 64u;
  let cap = arrayLength(&queueItems);
  let queued = atomicLoad(&queue[1]) != 0u;
  var ti: u32; var ii: u32; var k0 = 0u;
  if (queued) {
    if (id >= min(atomicLoad(&queue[0]), cap)) { return; }
    let q = queueItems[id];
    if (q.z == 0u) { return; }
    ti = q.x; ii = q.y; k0 = q.w;
  } else {
    if (id >= OU.info.x * OU.info.y) { return; }
    ti = id % OU.info.x; ii = id / OU.info.x;
  }
  let t = loadTri(ti, ii);
  if (t.area <= 1e-12) { return; }
  let lo = min(min(t.wa, t.wb), t.wc); let hi = max(max(t.wa, t.wb), t.wc);
  let vmax = VU.vmin.xyz + vec3f(VU.dims.xyz) * VU.vmin.w;
  if (any(hi < VU.vmin.xyz) || any(lo > vmax)) { return; }
  let n = triSubdiv(t);
  let cnt = n * n;
  var k1 = min(k0 + CHUNK, cnt);
  var part = k0 / CHUNK; var parts = (cnt + CHUNK - 1u) / CHUNK;
  if (!queued && cnt > CHUNK) {
    let extra = parts - 1u;
    let base = atomicAdd(&queue[0], extra);
    if (base + extra > cap) {
      k1 = cnt; parts = 1u;
      for (var qi = base; qi < cap; qi++) { queueItems[qi] = vec4u(0u, 0u, 0u, 0u); }
    } else {
      for (var e = 0u; e < extra; e++) { queueItems[base + e] = vec4u(ti, ii, n, (e + 1u) * CHUNK); }
    }
  }
  sampleTri(t, n, k0, k1);
  if (OU.info.z == 0u) { maskTri(t, part, parts); }
}
`;

export const voxelMaterial = (src) => dropDeadStores(src, ['albedo', 'metalness', 'n', 'transmission', 'alpha']);

let ARRAYS = null;
export function buildVoxelShader(materialSrc, noProbes) {
  let surf = SURFACE_WGSL.replace('//__MATERIAL__', () => materialSrc);
  surf = stripEntryPoints(computeSafe(surf, (ARRAYS ||= arrayTextures(COMMON_WGSL))));
  let common = computeSafe(COMMON_WGSL);
  if (noProbes) common = common.replace(/if \(F\.probeMin\.w < 0\.5\) \{\s*(return [^;{}]*;)\s*\}[^]*?\n\}/g, '$1\n}');
  return stripUnusedFns(common + '\n' + surf + '\n' + VOX_COMMON + VOX_KERNEL, ['voxMain']);
}
