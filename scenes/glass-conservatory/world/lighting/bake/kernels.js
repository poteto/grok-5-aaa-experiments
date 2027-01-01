import { TRACE_WGSL, MARCH_WGSL } from './trace.js';

const HEADER = (extraBindings) => /* wgsl */ `
struct VoxU { vmin: vec4f, dims: vec4u, p0: vec4f, p1: vec4f };
struct BakeU {
  sunDir: vec4f,     //
  sunE: vec4f,       //
  pmin: vec4f,       //
  pdims: vec4u,      //
  p0: vec4f,         //
  p1: vec4f,         //
  sh: array<vec4f, 9>,
};
@group(0) @binding(0) var<uniform> VU: VoxU;
@group(0) @binding(1) var<uniform> BU: BakeU;
@group(0) @binding(2) var<storage, read> vox: array<vec4u>;
@group(0) @binding(3) var<storage, read> bricks: array<u32>;
${extraBindings}
fn brickOcc(b: vec3u) -> bool { let bd = brickDims(); return bricks[b.x + bd.x * (b.y + bd.y * b.z)] != 0u; }
fn loadVox(i: u32) -> Vox { return unpackVox(vox[i * 2u], vox[i * 2u + 1u]); }
`;

export const SUN_WGSL =
  HEADER(/* wgsl */ `
@group(0) @binding(4) var<storage, read_write> sunVis: array<u32>;
`) +
  TRACE_WGSL +
  /* wgsl */ `
var<private> gT: vec3f;
var<private> gSelf: u32;
fn visit(vi: u32, v: Vox, t0: f32, l: f32, d: vec3f) -> bool {
  let ad = abs(d);
  var tau = vec3f(dot(ad, v.eop) * l);
  let tf = folTau(v, d, l);
  tau += tf * (vec3f(1.0) - v.ftr * BU.p1.y);
  tau += glassTau(v, d, l);
  if (vi == gSelf) { tau *= 0.5; }
  gT *= exp(-tau);
  return max(gT.x, max(gT.y, gT.z)) > 0.003;
}
` +
  MARCH_WGSL +
  /* wgsl */ `
@compute @workgroup_size(4, 4, 4) fn sunMain(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= VU.dims.xyz)) { return; }
  let vi = voxIndex(vec3i(g));
  let v = loadVox(vi);
  if (!v.occ) { sunVis[vi] = 0u; return; }
  let L = BU.sunDir.xyz;
  gT = vec3f(1.0);
  gSelf = vi;
  var ro = vec3f(g) + 0.5;
  let opaque = (v.eop.x + v.eop.y + v.eop.z) > 0.5;
  if (opaque && v.coh > 0.3) {
    let s = select(-1.0, 1.0, dot(v.n, L) >= 0.0);
    ro += v.n * s * 0.75;
  }
  march(ro, L, 0.0, 1e9);
  sunVis[vi] = pack4x8unorm(vec4f(gT, 1.0));
}
`;

const PROBE_BINDINGS = /* wgsl */ `
@group(0) @binding(4) var<storage, read> sunVis: array<u32>;
@group(0) @binding(5) var<storage, read> voxInd: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> probes: array<vec4f>;
@group(0) @binding(7) var skyTexB: texture_2d<f32>;
@group(0) @binding(8) var skySampB: sampler;
@group(0) @binding(9) var<storage, read_write> probeState: array<vec4f>;
`;

const PROBE_COMMON = /* wgsl */ `
const PI_: f32 = 3.14159265359;
fn skyUVB(d: vec3f) -> vec2f { return vec2f(atan2(d.z, d.x) / (2.0 * PI_) + 0.5, acos(clamp(d.y, -1.0, 1.0)) / PI_); }
fn skyB(d: vec3f) -> vec3f { return textureSampleLevel(skyTexB, skySampB, skyUVB(d), 0.0).rgb * BU.p1.x; }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

fn probeCoord(i: u32) -> vec3u {
  return vec3u(i % BU.pdims.x, (i / BU.pdims.x) % BU.pdims.y, i / (BU.pdims.x * BU.pdims.y));
}
fn probeHome(i: u32) -> vec3f { return BU.pmin.xyz + vec3f(probeCoord(i)) * BU.pmin.w; }

fn hashU(x: u32) -> u32 {
  var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h;
}
fn hashF(x: u32) -> f32 { return f32(hashU(x) & 0xffffffu) / 16777216.0; }

fn sphDir(k: u32, n: u32, rot: vec2f) -> vec3f {
  let z = 1.0 - (2.0 * f32(k) + 1.0) / f32(n);
  let r = sqrt(max(1.0 - z * z, 0.0));
  let phi = f32(k) * 2.39996323 + rot.x * 6.2831853;
  return vec3f(cos(phi) * r, z, sin(phi) * r);
}
`;

export const PLACE_WGSL =
  HEADER(PROBE_BINDINGS) +
  TRACE_WGSL +
  PROBE_COMMON +
  /* wgsl */ `
var<private> gHitT: f32;
var<private> gBack: f32;
var<private> gHit: f32;
var<private> gT: f32;
var<private> gOpaqueHit: bool;
fn visit(vi: u32, v: Vox, t0: f32, l: f32, d: vec3f) -> bool {
  let ad = abs(d);
  let to = dot(ad, v.eop) * l;
  let tf = folTau(v, d, l);
  let before = gT;
  gT *= exp(-(to + tf));
  if (!gOpaqueHit && to > 0.0 && (before * exp(-to)) < 0.5 && gT < 0.5) {
    gOpaqueHit = true;
    gHitT = t0;
    let f = dot(v.n, d);
    gBack = select(0.0, 1.0, f > 0.2 && v.coh > 0.5);
    gHit = 1.0;
    return false;
  }
  if (gT < 0.05) { gHitT = min(gHitT, t0); return false; }
  return true;
}
` +
  MARCH_WGSL +
  /* wgsl */ `
struct Probe { back: f32, hitFrac: f32, minT: f32, inside: bool };

fn evalPlace(p: vec3f, ndirs: u32) -> Probe {
  var r: Probe; r.back = 0.0; r.hitFrac = 0.0; r.minT = 1e9;
  let ro = (p - VU.vmin.xyz) / VU.vmin.w;
  let c = vec3i(floor(ro));
  var embedded = false;
  if (inGrid(c)) {
    let v = loadVox(voxIndex(c));
    if (v.occ && max(v.eop.x, max(v.eop.y, v.eop.z)) > 20.0) { embedded = true; }
  }
  for (var k = 0u; k < ndirs; k++) {
    let d = sphDir(k, ndirs, vec2f(0.0));
    gT = 1.0; gHitT = 1e9; gBack = 0.0; gHit = 0.0; gOpaqueHit = false;
    march(ro, d, 0.0, 64.0);
    r.back += gBack; r.hitFrac += gHit;
    r.minT = min(r.minT, gHitT);
  }
  r.back /= f32(ndirs); r.hitFrac /= f32(ndirs);
  r.inside = embedded || r.back > 0.25;
  return r;
}

@compute @workgroup_size(64) fn placeMain(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= BU.pdims.w) { return; }
  let home = probeHome(i);
  let sp = BU.pmin.w;
  var best = evalPlace(home, 32u);
  var bestOff = vec3f(0.0);
  var bestMerit = select(best.minT, -1.0, best.inside);
  if (best.inside || best.minT < 0.6) {
    for (var s = 1u; s <= 2u; s++) {
      let rad = sp * 0.3 * f32(s);
      for (var k = 0u; k < 26u; k++) {
        var dirs = array<vec3f, 26>(
          vec3f(1,0,0), vec3f(-1,0,0), vec3f(0,1,0), vec3f(0,-1,0), vec3f(0,0,1), vec3f(0,0,-1),
          vec3f(1,1,0), vec3f(1,-1,0), vec3f(-1,1,0), vec3f(-1,-1,0), vec3f(1,0,1), vec3f(1,0,-1),
          vec3f(-1,0,1), vec3f(-1,0,-1), vec3f(0,1,1), vec3f(0,1,-1), vec3f(0,-1,1), vec3f(0,-1,-1),
          vec3f(1,1,1), vec3f(1,1,-1), vec3f(1,-1,1), vec3f(1,-1,-1), vec3f(-1,1,1), vec3f(-1,1,-1), vec3f(-1,-1,1), vec3f(-1,-1,-1));
        let off = normalize(dirs[k]) * rad;
        let r = evalPlace(home + off, 16u);
        if (r.inside) { continue; }
        let merit = min(r.minT, 2.0) - f32(s) * 0.3 + select(0.0, 0.2, off.y > 0.0);
        if (merit > bestMerit) { bestMerit = merit; best = r; bestOff = off; }
      }
      if (!best.inside && bestMerit > 0.5) { break; }
    }
  }
  let valid = !best.inside;
  probeState[i * 2u] = vec4f(bestOff, select(0.0, 1.0, valid));
  probeState[i * 2u + 1u] = vec4f(best.back, best.minT, best.hitFrac, 0.0);
}
`;

const EMIT_WGSL = /* wgsl */ `
fn voxSunVis(vi: u32) -> vec3f { return unpack4x8unorm(sunVis[vi]).rgb; }

fn emitRadiance(vi: u32, v: Vox, d: vec3f, opaqueShare: f32) -> vec3f {
  let L = BU.sunDir.xyz;
  let sv = voxSunVis(vi) * BU.sunE.rgb;
  let ind = voxInd[vi].rgb;
  var Lo = vec3f(0.0);
  if (opaqueShare > 0.0) {
    let facing = -dot(v.n, d);
    let nl = dot(v.n, L);
    var lit: f32;
    if (v.coh > 0.5) {
      lit = select(0.0, max(nl, 0.0), facing > -0.1);
    } else {
      lit = 0.25 + 0.25 * max(-dot(d, L), 0.0);
    }
    Lo = v.alb * (sv * lit / PI_ + ind);
  }
  var Lf = vec3f(0.0);
  if (opaqueShare < 1.0) {
    let back = clamp(0.5 + 0.5 * dot(d, L), 0.0, 1.0);
    let sc = mix(v.alb, v.ftr * BU.p1.y, back * back);
    Lf = sc * sv * BU.sunE.w / PI_ + (v.alb + v.ftr * 0.5) * ind;
  }
  return mix(Lf, Lo, opaqueShare);
}
`;

export const TRACEPROBE_WGSL =
  HEADER(PROBE_BINDINGS) +
  TRACE_WGSL +
  PROBE_COMMON +
  EMIT_WGSL +
  /* wgsl */ `
var<private> gT: vec3f;
var<private> gL: vec3f;
var<private> gHitT: f32;
var<private> gBack: f32;
var<private> gAO: f32;
var<private> gFirst: bool;
fn visit(vi: u32, v: Vox, t0: f32, l: f32, d: vec3f) -> bool {
  let ad = abs(d);
  let to = dot(ad, v.eop) * l;
  let tf = folTau(v, d, l);
  let ttot = to + tf;
  let trans = exp(-vec3f(to) - tf * (vec3f(1.0) - v.ftr * BU.p1.y) - glassTau(v, d, l));
  if (ttot > 1e-5) {
    let absorbed = 1.0 - exp(-ttot);
    let share = to / ttot;
    let e = emitRadiance(vi, v, d, share);
    gL += gT * e * absorbed;
    if (gFirst && share > 0.5 && absorbed > 0.5) {
      gFirst = false;
      gHitT = t0;
      gBack = select(0.0, 1.0, dot(v.n, d) > 0.2 && v.coh > 0.5);
    }
  }
  let tmid = (t0 + 0.5 * l) * VU.vmin.w;
  gAO += lum(gT) * (1.0 - exp(-ttot)) * (1.0 - smoothstep(0.0, BU.p0.z, tmid)) ;
  gT *= trans;
  return lum(gT) > 0.004;
}
` +
  MARCH_WGSL +
  /* wgsl */ `
fn traceOne(ro: vec3f, d: vec3f, tmax: f32) -> vec4f {
  gT = vec3f(1.0); gL = vec3f(0.0); gHitT = 1e9; gBack = 0.0; gAO = 0.0; gFirst = true;
  let tEnd = march(ro, d, 0.0, tmax);
  var L = gL;
  L += gT * skyB(d);
  return vec4f(L, lum(gT));
}

@compute @workgroup_size(64) fn traceMain(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= BU.pdims.w) { return; }
  let st = probeState[i * 2u];
  let p = probeHome(i) + st.xyz;
  let ro = (p - VU.vmin.xyz) / VU.vmin.w;
  let n = u32(BU.p0.x);
  let rot = vec2f(hashF(i * 3u + 1u), hashF(i * 7u + 5u));
  var c0 = vec3f(0.0); var cx = vec3f(0.0); var cy = vec3f(0.0); var cz = vec3f(0.0);
  var vis = vec4f(0.0);
  var ao = 0.0; var back = 0.0;
  let tmax = BU.p0.w / VU.vmin.w;
  for (var k = 0u; k < n; k++) {
    let d = sphDir(k, n, rot);
    let L = traceOne(ro, d, tmax);
    c0 += L.rgb; cx += L.rgb * d.x; cy += L.rgb * d.y; cz += L.rgb * d.z;
    vis += vec4f(1.0, d) * L.w;
    ao += gAO; back += gBack;
  }
  let invN = 1.0 / f32(n);
  let r0 = c0 * invN;
  let rx = cx * invN * 2.0; let ry = cy * invN * 2.0; let rz = cz * invN * 2.0;
  let vv = vis * invN;
  probes[i * 8u + 0u] = vec4f(r0, vv.x);
  probes[i * 8u + 1u] = vec4f(rx, 1.0 - ao * invN);
  probes[i * 8u + 2u] = vec4f(ry, st.w);
  probes[i * 8u + 3u] = vec4f(rz, back * invN);
  probes[i * 8u + 4u] = vec4f(vv.x, vv.yzw * 3.0);
  probes[i * 8u + 5u] = st;
  var fd: array<f32, 6>;
  for (var a = 0u; a < 6u; a++) {
    var d = vec3f(0.0);
    d[a % 3u] = select(1.0, -1.0, a >= 3u);
    gT = vec3f(1.0); gL = vec3f(0.0); gHitT = 1e9; gBack = 0.0; gAO = 0.0; gFirst = true;
    march(ro, d, 0.0, BU.pmin.w * 1.5 / VU.vmin.w);
    fd[a] = min(gHitT * VU.vmin.w, BU.pmin.w * 1.5);
  }
  probes[i * 8u + 6u] = vec4f(fd[0], fd[1], fd[2], fd[3]);
  probes[i * 8u + 7u] = vec4f(fd[4], fd[5], 0.0, 0.0);
}
`;

const PROBE_SAMPLE = /* wgsl */ `
fn pidx(c: vec3i) -> u32 {
  let cc = clamp(c, vec3i(0), vec3i(BU.pdims.xyz) - 1);
  return u32(cc.x) + BU.pdims.x * (u32(cc.y) + BU.pdims.y * u32(cc.z));
}

fn sampleProbes(p: vec3f, n: vec3f) -> vec4f {
  let g = (p - BU.pmin.xyz) / BU.pmin.w;
  let b = vec3i(floor(g)); let f = g - floor(g);
  var acc = vec3f(0.0); var wsum = 0.0; var vis = 0.0;
  for (var k = 0u; k < 8u; k++) {
    let o = vec3i(i32(k & 1u), i32((k >> 1u) & 1u), i32((k >> 2u) & 1u));
    let w3 = select(1.0 - f, f, o == vec3i(1));
    var w = w3.x * w3.y * w3.z;
    let i = pidx(b + o);
    let c2 = probes[i * 8u + 2u];
    if (c2.w < 0.5) { continue; }
    let c0 = probes[i * 8u]; let cx = probes[i * 8u + 1u]; let cz = probes[i * 8u + 3u];
    let pp = probeHome(i) + probes[i * 8u + 5u].xyz;
    let dir = pp - p;
    let dl = length(dir);
    if (dl > 1e-3) { let s = dot(dir / dl, n) * 0.5 + 0.5; w *= s * s + 0.05; }
    let r = max(c0.rgb + cx.rgb * n.x + c2.rgb * n.y + cz.rgb * n.z, vec3f(0.0));
    acc += r * w; vis += c0.w * w; wsum += w;
  }
  if (wsum < 1e-5) { return vec4f(0.0); }
  return vec4f(acc / wsum, vis / wsum);
}
`;

export const FEEDBACK_WGSL =
  HEADER(PROBE_BINDINGS) +
  TRACE_WGSL +
  PROBE_COMMON +
  PROBE_SAMPLE +
  /* wgsl */ `
@group(0) @binding(10) var<storage, read_write> voxIndOut: array<vec4f>;
@compute @workgroup_size(4, 4, 4) fn feedbackMain(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= VU.dims.xyz)) { return; }
  let vi = voxIndex(vec3i(g));
  let v = loadVox(vi);
  if (!v.occ) { voxIndOut[vi] = vec4f(0.0); return; }
  let p = VU.vmin.xyz + (vec3f(g) + 0.5) * VU.vmin.w;
  var r: vec3f;
  if (v.coh > 0.5 && v.ffrac < 0.5) {
    r = sampleProbes(p + v.n * VU.vmin.w * 1.5, v.n).rgb;
  } else {
    r = vec3f(0.0);
    for (var a = 0u; a < 6u; a++) {
      var d = vec3f(0.0); d[a % 3u] = select(1.0, -1.0, a >= 3u);
      r += sampleProbes(p, d).rgb;
    }
    r /= 6.0;
  }
  voxIndOut[vi] = vec4f(r * BU.p1.z, 1.0);
}
`;

export const DILATE_WGSL =
  HEADER(PROBE_BINDINGS) +
  TRACE_WGSL +
  PROBE_COMMON +
  /* wgsl */ `
@group(0) @binding(10) var<storage, read_write> probesOut: array<vec4f>;
fn pidx2(c: vec3i) -> i32 {
  if (any(c < vec3i(0)) || any(c >= vec3i(BU.pdims.xyz))) { return -1; }
  return i32(u32(c.x) + BU.pdims.x * (u32(c.y) + BU.pdims.y * u32(c.z)));
}
@compute @workgroup_size(64) fn dilateMain(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= BU.pdims.w) { return; }
  for (var k = 0u; k < 8u; k++) { probesOut[i * 8u + k] = probes[i * 8u + k]; }
  if (probes[i * 8u + 2u].w > 0.5) { return; }
  let c = vec3i(probeCoord(i));
  var acc: array<vec4f, 8>;
  for (var k = 0u; k < 8u; k++) { acc[k] = vec4f(0.0); }
  var wsum = 0.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
        if (x == 0 && y == 0 && z == 0) { continue; }
        let j = pidx2(c + vec3i(x, y, z));
        if (j < 0) { continue; }
        let jw = probes[u32(j) * 8u + 2u].w;
        if (jw < 0.5) { continue; }
        let w = 1.0 / f32(x * x + y * y + z * z);
        for (var k = 0u; k < 8u; k++) { acc[k] += probes[u32(j) * 8u + k] * w; }
        wsum += w;
      } } }
  if (wsum <= 0.0) { return; }
  for (var k = 0u; k < 8u; k++) { probesOut[i * 8u + k] = acc[k] / wsum; }
  probesOut[i * 8u + 2u].w = 0.75;
  probesOut[i * 8u + 5u] = vec4f(0.0, 0.0, 0.0, 0.75);
}
`;

export const PACK_WGSL =
  HEADER(PROBE_BINDINGS) +
  TRACE_WGSL +
  PROBE_COMMON +
  /* wgsl */ `
@group(0) @binding(10) var outTex: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn packMain(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= BU.pdims.xyz)) { return; }
  let i = g.x + BU.pdims.x * (g.y + BU.pdims.y * g.z);
  let nx = BU.pdims.x; let ny = BU.pdims.y;
  var s: array<vec4f, 6>;
  s[0] = probes[i * 8u + 0u];
  s[1] = probes[i * 8u + 1u];
  s[2] = probes[i * 8u + 2u];
  s[3] = vec4f(probes[i * 8u + 3u].rgb, probes[i * 8u + 7u].x);
  s[4] = probes[i * 8u + 4u];
  s[5] = probes[i * 8u + 6u];
  for (var k = 0u; k < 6u; k++) {
    let o = vec3u((k % 3u) * nx, (k / 3u) * ny, 0u);
    textureStore(outTex, g + o, s[k]);
  }
}
`;

export const CACHE_WGSL =
  HEADER(`
@group(0) @binding(4) var<storage, read> sunVis: array<u32>;
@group(0) @binding(5) var<storage, read> voxInd: array<vec4f>;
@group(0) @binding(10) var outTex: texture_storage_3d<rgba16float, write>;
`) +
  TRACE_WGSL +
  /* wgsl */ `
@compute @workgroup_size(4, 4, 4) fn cacheMain(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= VU.dims.xyz)) { return; }
  let vi = voxIndex(vec3i(g)); let v = loadVox(vi);
  let eo = (v.eop.x + v.eop.y + v.eop.z) / 3.0; let ef = length(v.efol) * 0.58;
  let tot = eo + ef;
  if (tot < 1e-4) { textureStore(outTex, g, vec4f(0.0)); return; }
  let sv = unpack4x8unorm(sunVis[vi]).rgb * BU.sunE.rgb / 3.14159;
  let ind = voxInd[vi].rgb;
  let lit = select(0.3, max(dot(v.n, BU.sunDir.xyz), 0.0), v.coh > 0.5);
  let Lo = v.alb * (sv * lit + ind);
  let Lf = mix(v.alb, v.ftr, 0.4) * sv * BU.sunE.w + (v.alb + v.ftr * 0.5) * ind;
  let a = 1.0 - exp(-(max(eo, max(v.eop.x, max(v.eop.y, v.eop.z)) * 0.8) + ef));
  textureStore(outTex, g, vec4f(mix(Lf, Lo, eo / tot) * a, a));
}`;
