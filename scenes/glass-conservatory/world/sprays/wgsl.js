import { COMMON_WGSL } from '../../engine/shaders/common.js';
import { SURFACE_DEF_WGSL } from '../../engine/shade/surface-wgsl.js';
import { BSDF_WGSL } from '../../engine/shade/bsdf-wgsl.js';
import { LIGHT_SHADE_WGSL } from '../../engine/light/shade-wgsl.js';
import { INSIDE_WGSL } from '../plan/ground.js';
import { LEAF_OPTICS } from '../materials/leafoptics.js';
import { MOTION_WGSL } from './motion-wgsl.js';
import { BREATH_ON } from '../draft/config.js';
import { sprayVisCull } from '../../engine/spd/sprayvis.js';
export { sprayVis } from '../../engine/spd/sprayvis.js';

export const BATCH = 16;

export const LODS = [
  [3, 2],
  [5, 3],
  [9, 3],
];

const DATA = /* wgsl */ `
struct Leaf { a: vec4u, b: vec4u };
struct Spray { base: vec4f, tip: vec4f, idx: vec4u, lo: vec4f, ext: vec4f, sph: vec4f, mean: vec4f };
struct Pal { col: vec4f, back: vec4f, young: vec4f, k: vec4f, g: vec4f };
struct Pose { d: vec4f, p: vec4f, c: vec4f, cp: vec4f, k: vec4f };

fn cOct(w: u32) -> vec3f {
  let e = vec2f(f32(w & 4095u), f32((w >> 12u) & 4095u)) / 4095.0 * 2.0 - 1.0;
  var v = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  let t = max(-v.z, 0.0);
  v.x += select(t, -t, v.x >= 0.0); v.y += select(t, -t, v.y >= 0.0);
  return normalize(v);
}
fn cHash(x: u32) -> u32 {
  var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h;
}
fn cRand(x: u32) -> f32 { return f32(cHash(x) & 0xffffu) / 65535.0; }

struct Blade {
  p: vec3f, d: vec3f, u: vec3f, s: vec3f, len: f32, hw: f32, curl: f32, twist: f32, tone: f32, shade: f32, pal: u32, stem: bool, along: f32
};
fn bladeOf(l: Leaf, sp: Spray) -> Blade {
  var b: Blade;
  let q = vec3f(unpack2x16unorm(l.a.x), f32(l.a.y & 0xffffu) / 65535.0);
  b.p = sp.lo.xyz + q * sp.ext.xyz;
  b.len = unpack2x16float(l.a.y).y;
  b.d = cOct(l.a.z); b.pal = l.a.z >> 24u;
  let u0 = cOct(l.a.w);
  b.s = normalize(cross(b.d, u0) + vec3f(1e-6, 0.0, 0.0)); b.u = cross(b.s, b.d);
  let cw = l.a.w >> 24u; b.stem = cw == 255u;
  b.curl = select(f32(cw) / 255.0 * 2.0 - 1.0, 0.0, b.stem);
  b.hw = unpack2x16float(l.b.x).x * 0.5;
  b.tone = f32((l.b.x >> 16u) & 255u) / 255.0;
  let tw = f32(l.b.x >> 24u) / 255.0;
  b.twist = select(tw * 2.0 - 1.0, tw * 2.0, b.stem);
  b.shade = f32(l.b.y >> 24u) / 255.0;
  let ax = sp.tip.xyz - sp.base.xyz;
  b.along = clamp(dot(b.p - sp.base.xyz, ax) / max(dot(ax, ax), 1e-6), 0.0, 1.3);
  return b;
}

fn prof(shape: u32, t: f32) -> f32 {
  let x = clamp(t, 0.0, 1.0);
  switch shape {
    case 1u: { return pow(max(sin(3.14159 * pow(x, 0.8)), 0.0), 0.9); }
    case 2u: { let y = x * 2.0 - 1.0; return sqrt(max(1.0 - y * y, 0.0)); }
    case 3u: { return pow(max(sin(3.14159 * pow(x, 1.5)), 0.0), 0.7); }
    case 4u: { return select(pow(x / 0.72, 0.8), sqrt(max(1.0 - (x - 0.72) * (x - 0.72) / 0.0784, 0.0)), x > 0.72); }
    case 5u: { return pow(max(sin(3.14159 * pow(x, 0.7)), 0.0), 0.8) * (0.72 + 0.28 * cos(x * 25.0)); }
    case 6u: { return min(1.0, x * 8.0) * pow(max(1.0 - x, 0.0), 0.45) * 1.08; }
    case 7u: { return pow(max(sin(3.14159 * pow(x, 1.7)), 0.0), 0.6); }
    case 8u: { return pow(max(sin(3.14159 * pow(x, 0.55)), 0.0), 0.75); }
    case 9u: { return min(1.0, x * 10.0) * (1.0 - x * x * x); }
    case 10u: { return pow(max(sin(3.14159 * pow(x, 0.8)), 0.0), 0.8) * (0.88 + 0.12 * sin(x * 44.0)); }
    case 11u: { return 1.0; }
    default: { return pow(max(sin(3.14159 * pow(x, 0.72)), 0.0), 0.8); }
  }
}
fn rotAx(v: vec3f, a: vec3f, ang: f32) -> vec3f {
  let c = cos(ang); return v * c + cross(a, v) * sin(ang) + a * dot(a, v) * (1.0 - c);
}
fn rotM(a: vec3f, ang: f32) -> mat3x3f { let c = cos(ang); let s = sin(ang); let t = (1.0 - c) * a;
  return mat3x3f(vec3f(t.x * a.x + c, t.x * a.y + s * a.z, t.x * a.z - s * a.y), vec3f(t.y * a.x - s * a.z, t.y * a.y + c, t.y * a.z + s * a.x), vec3f(t.z * a.x + s * a.y, t.z * a.y - s * a.x, t.z * a.z + c));
}

fn bladePt(b: Blade, cup: f32, u: f32, v: f32, w: f32) -> vec3f {
  if (b.stem) { return b.p + b.d * (v * b.len) + b.s * (u * b.hw * mix(1.0, b.twist, v)); }
  let tw = b.twist * v * 0.9;
  let s = b.s + b.u * tw; let n = b.u - b.s * tw;
  let x = u * w * b.hw;
  return b.p + b.d * (v * b.len * (1.0 - 0.12 * b.curl * b.curl * v)) + s * x + n * (cup * 0.6 * abs(x) - b.curl * 0.5 * v * v * b.len);
}
fn bladeN(b: Blade, cup: f32, u: f32, v: f32) -> vec3f {
  let tw = b.twist * v * 0.9;
  let s = b.s + b.u * tw; let n = b.u - b.s * tw;
  return normalize(n + b.d * (b.curl * v) - s * (cup * 0.6 * u));
}
`;

const POSE = /* wgsl */ `
fn thinGrow(k: vec4f, rank: f32) -> f32 {
  if (k.y <= 1.001) { return 1.0; }
  let w = max(k.x * 0.1, 0.5); return k.y * saturate(0.5 + (k.x - rank - 0.5) / (2.0 * w) + saturate(1.1 - k.y) * 5.0);
}
fn posed(b0: Blade, sp: Spray, d: vec4f, c: vec4f, fl: f32, grow: f32) -> Blade {
  var b = b0;
  let ax = sp.tip.xyz - sp.base.xyz; let L = max(length(ax), 1e-3); let a = ax / L;
  let s = b.along;
  var rel = b.p - sp.base.xyz;
  if (abs(d.w) > 1e-4) { let M = rotM(a, d.w * s); rel = M * rel; b.d = M * b.d; b.u = M * b.u; b.s = M * b.s; }
  let g = (d.xyz - a * dot(d.xyz, a)) * (2.0 * s / L);
  let bend = cross(a, g); let bl = length(bend);
  if (bl > 1e-4) { let M = rotM(bend / bl, min(bl, 1.2)); b.d = M * b.d; b.u = M * b.u; b.s = M * b.s; }
  b.p = sp.base.xyz + rel + d.xyz * (s * s) + c.xyz;
  if (!b.stem) {
    if (fl != 0.0) {
      let d2 = normalize(b.d + b.u * fl * 0.6); let u2 = normalize(cross(b.s, d2)); b.d = d2;
      b.u = normalize(u2 + b.s * fl); b.s = cross(b.d, b.u);
    }
    let asp = saturate((b.len / max(b.hw * 2.0, 1e-4) - 3.0) / 5.0); b.len *= mix(grow, 1.0, asp);
    b.hw *= mix(grow, grow * grow, asp);
  }
  return b;
}
`;

export const CULL = sprayVisCull(
  COMMON_WGSL +
    MOTION_WGSL +
    DATA +
    /* wgsl */ `
struct CU { planes: array<vec4f, 6>, cam: vec4f, t: vec4f, k: vec4f, n: vec4u, cap: vec4u, act: vec4f };
@group(1) @binding(0) var<uniform> U: CU;
@group(1) @binding(1) var<storage, read> sprays: array<Spray>;
@group(1) @binding(2) var<storage, read_write> poses: array<Pose>;
@group(1) @binding(3) var<storage, read_write> args: array<atomic<u32>>;
@group(1) @binding(4) var<storage, read_write> list: array<vec2u>;
@group(1) @binding(5) var<storage, read> act: array<vec4f>;

fn air(sp: Spray, t: f32) -> vec4f {
  if (sp.base.w <= 0.0) { return vec4f(0.0); }
  return sprayAir(sp.base.xyz, sp.tip.xyz, sp.base.w, sp.lo.w, sp.ext.w, sp.mean.w, select(1.0, 0.55, sp.idx.z != 0xffffffffu), t) * U.t.z;
}
fn carry(sp: Spray, t: f32) -> vec4f {
  var c = vec3f(0.0); var cur = sp;
  for (var i = 0; i < 3; i++) {
    if (cur.idx.z == 0xffffffffu) { break; }
    let par = sprays[cur.idx.z];
    let ax = par.tip.xyz - par.base.xyz;
    let s = clamp(dot(cur.base.xyz - par.base.xyz, ax) / max(dot(ax, ax), 1e-6), 0.0, 1.3);
    c += air(par, t).xyz * (s * s);
    cur = par;
  }
  ${BREATH_ON ? 'if (cur.base.w > 0.0) { c += sprayCarry(cur.base.xyz, t) * U.t.z; }' : ''}
  return vec4f(c, 0.0);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= U.n.x) { return; }
  let sp = sprays[i];
  if (sp.idx.y == 0u) { return; }
  let r = sp.sph.w + select(${BREATH_ON ? '0.25' : '0.0'}, 0.4, (sp.idx.w & 255u) > 0u);
  for (var k = 0; k < 5; k++) { if (dot(U.planes[k].xyz, sp.sph.xyz) + U.planes[k].w < -r) { return; } }
  let dist = max(length(sp.sph.xyz - U.cam.xyz) - sp.sph.w * 0.5, 0.1);
  let ppm = U.cam.w / dist;
  let px = sqrt(sp.mean.x * sp.mean.y) * ppm;
  let nst = sp.idx.w >> 8u; let nb = sp.idx.y - nst;
  var keep = clamp(px * px / (U.k.x * U.k.x), U.k.y, 1.0);
  if (nb < 4u) { keep = 1.0; }
  let grow = inverseSqrt(keep);
  let cnt = select(nst + min(nb, u32(ceil(f32(nb) * keep * 1.1 + 0.5))), sp.idx.y, keep >= 1.0);
  let big = sp.mean.x * ppm * grow;
  var lod = 0u; if (big > U.k.z) { lod = 1u; } if (big > U.k.w) { lod = 2u; }
  var P: Pose;
  P.d = air(sp, U.t.x); P.p = air(sp, U.t.y); P.c = carry(sp, U.t.x); P.cp = carry(sp, U.t.y);
  let L = max(length(sp.tip.xyz - sp.base.xyz), 0.05);
  P.k = vec4f(f32(nb) * keep, grow, select(sprayAirLevel(sp.sph.xyz, U.t.x) * U.t.z, 0.0, lod == 0u), px);
  poses[i] = P;
  let nbat = (cnt + ${BATCH - 1}u) / ${BATCH}u;
  let o = atomicAdd(&args[lod * 8u + 1u], nbat);
  let cap = U.cap[lod]; let off = U.n[lod + 1u];
  for (var j = 0u; j < nbat; j++) {
    if (o + j >= cap) { break; }
    list[off + o + j] = vec2u(sp.idx.x + j * ${BATCH}u, (min(cnt - j * ${BATCH}u, ${BATCH}u)) | (i << 5u));
  }
}
@compute @workgroup_size(1) fn clampArgs() {
  for (var l = 0u; l < 3u; l++) { atomicStore(&args[l * 8u + 1u], min(atomicLoad(&args[l * 8u + 1u]), U.cap[l])); }
}
`,
);

const BIND = /* wgsl */ `
@group(1) @binding(0) var<storage, read> leaves: array<Leaf>;
@group(1) @binding(1) var<storage, read> sprays: array<Spray>;
@group(1) @binding(2) var<storage, read> pals: array<Pal>;
`;

export const RASTER =
  COMMON_WGSL +
  MOTION_WGSL +
  DATA +
  POSE +
  BIND +
  /* wgsl */ `
@group(1) @binding(3) var<storage, read> poses: array<Pose>;
@group(1) @binding(4) var<storage, read> list: array<vec2u>;
struct LO { off: vec4u, gain: vec4f };
@group(2) @binding(0) var<uniform> O: LO;
struct VO {
  @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) id: u32, @location(2) @interpolate(flat) sh: u32
};
@vertex fn vs(@location(0) tv: vec2f, @builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  let e = list[O.off.x + ii]; let j = vi / O.off.y;
  if (j >= (e.y & 31u)) { o.clip = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  let id = e.x + j; let si = e.y >> 5u;
  let sp = sprays[si]; let P = poses[si];
  let b0 = bladeOf(leaves[id], sp);
  let pal = pals[b0.pal];
  var grow = P.k.y; var fl = 0.0;
  if (!b0.stem) {
    let rank = f32(id - sp.idx.x - (sp.idx.w >> 8u));
    grow = thinGrow(P.k, rank);
    if (P.k.z > 0.01) { fl = leafFlutter(cRand(id), sp.tip.w, P.k.z, F.camPos.w); }
  }
  var b = posed(b0, sp, P.d, P.c, fl, grow);
  var w = 1.0;
  if (b.stem) {
    let v = normalize(F.camPos.xyz - b.p); b.s = normalize(cross(b.d, v) + vec3f(1e-6));
    let mpp = length(F.camPos.xyz - b.p) * 2.0 / (F.proj[1][1] * F.viewport.y);
    b.hw = max(b.hw, mpp * 0.3);
    o.sh = 99u;
  } else { let sh = u32(pal.k.x); o.sh = sh;
    if (O.off.z == 0u) { w = pal.g.x; }
    else if (O.off.z == 2u) {
      w = max(max(prof(sh, tv.y - 0.125), prof(sh, tv.y + 0.125)), max(prof(sh, tv.y - 0.06), max(prof(sh, tv.y), prof(sh, tv.y + 0.06)))) * 1.1;
    }
    else { w = prof(sh, tv.y) * pal.g[1]; } }
  let wp = bladePt(b, pal.young.w, tv.x, tv.y, w);
  o.clip = F.viewProj * vec4f(wp, 1.0);
  o.uv = vec2f(tv.x * select(w, 1.0, b.stem), tv.y); o.id = id + 1u;
  return o;
}
@fragment fn fs(i: VO, @builtin(front_facing) ff: bool) -> @location(0) vec4u {
  return vec4u(i.id, bitcast<u32>(i.uv.x), bitcast<u32>(i.clip.z), bitcast<u32>(i.uv.y));
}

@fragment fn fsCut(i: VO) -> @location(0) vec4u {
  var u = i.uv.x;
  if (i.sh != 99u) {
    let sd = cRand(i.id); let v = i.uv.y; let side = select(-1.0, 1.0, u > 0.0);
    var w = prof(i.sh, v) * (1.0 + (sd - 0.5) * 0.16 * side);
    if (i.sh == 10u) {
      let f = fract(v * 13.0 + side * 0.25 + sd * 7.0);
      w = prof(1u, v) * (0.86 + 0.2 * (1.0 - f) * smoothstep(0.1, 0.3, v));
    }
    else if (i.sh == 5u) { w = prof(0u, v) * (0.7 + 0.34 * sqrt(abs(sin(v * 12.5 + side * 0.4)))); }
    else if (i.sh != 9u && i.sh != 6u) { w *= 0.97 + 0.04 * sin(v * 17.0 + sd * 40.0 + side * 2.0); }
    if (abs(u) > w) { discard; }
    u = u / max(w, 0.05);
  }
  return vec4u(i.id, bitcast<u32>(clamp(u, -1.2, 1.2)), bitcast<u32>(i.clip.z), bitcast<u32>(i.uv.y));
}
`;

export const SHADOW =
  DATA +
  BIND +
  /* wgsl */ `
struct SsvPass { m: mat4x4f, p: vec4f };
@group(3) @binding(0) var<uniform> ssvPass: SsvPass;
@group(3) @binding(1) var ssvFirst: texture_depth_2d;
@vertex fn vs(@location(0) tv: vec2f, @builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let id = ii * ${BATCH}u + vi / 4u;
  if (id >= arrayLength(&leaves)) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  let l = leaves[id]; let sp = sprays[l.b.y & 0xffffffu];
  if (ssvPass.p.y > 0.5 && (sp.idx.w & 255u) > 0u) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  let b = bladeOf(l, sp);
  return ssvPass.m * vec4f(bladePt(b, 0.0, tv.x, tv.y, pals[b.pal].g.x), 1.0);
}
@fragment fn peel(@builtin(position) c: vec4f) {
  if (c.z < textureLoad(ssvFirst, vec2i(c.xy), 0) + ssvPass.p.x) { discard; }
}
`;

const FINE = /* wgsl */ `
const FN: u32 = 4194303u; const FV: f32 = 0.03;
fn fcell(p: vec3f) -> u32 {
  let c = vec3i(floor(p / FV)) + vec3i(4096);
  return cHash((u32(c.x) * 73856093u) ^ (u32(c.y) * 19349663u) ^ (u32(c.z) * 83492791u)) & FN;
}
`;
export const SPLAT =
  DATA +
  BIND +
  FINE +
  /* wgsl */ `
@group(1) @binding(3) var<storage, read_write> fine: array<atomic<u32>>;
@group(1) @binding(4) var<uniform> N: vec4u;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let id = g.x + g.y * 262144u; if (id >= N.x) { return; }
  let l = leaves[id]; let b = bladeOf(l, sprays[l.b.y & 0xffffffu]);
  if (b.stem) { return; }
  let area = b.len * b.hw * 2.0 * 0.65;
  let n = clamp(i32(ceil(b.len / FV)), 1, 8);
  let amt = u32(area / f32(n) * 20000.0 + cRand(id));
  for (var i = 0; i < 8; i++) {
    if (i >= n) { break; }
    atomicAdd(&fine[fcell(b.p + b.d * b.len * ((f32(i) + 0.5) / f32(n)))], amt);
  }
}`;

export const BAKE =
  COMMON_WGSL +
  DATA +
  BIND +
  FINE +
  /* wgsl */ `
@group(1) @binding(6) var<storage, read> fine: array<u32>;
fn FD(p: vec3f) -> f32 { return min(f32(fine[fcell(p)]) / 20000.0 / (FV * FV), 3.0); }
struct BU { lo: vec4f, dim: vec4f, k: vec4f };
@group(1) @binding(3) var<uniform> G: BU;
@group(1) @binding(4) var dens: texture_3d<f32>;
@group(1) @binding(5) var<storage, read_write> outL: array<vec2u>;
fn D(p: vec3f) -> f32 {
  return textureSampleLevel(dens, linSamp, (p - G.lo.xyz) / (G.dim.xyz * G.lo.w), 0.0).r * G.dim.w;
}
fn march(p: vec3f, d: vec3f, n: i32, st0: f32) -> f32 {
  var tau = 0.0; var t = st0 * 0.75; var st = st0;
  for (var i = 0; i < 24; i++) { if (i >= n) { break; } tau += D(p + d * t) * st; t += st; st *= 1.22; }
  return tau;
}
fn fib(i: i32, n: i32, rot: f32) -> vec3f {
  let y = 1.0 - 2.0 * (f32(i) + 0.5) / f32(n); let r = sqrt(1.0 - y * y); let a = f32(i) * 2.39996 + rot;
  return vec3f(cos(a) * r, y, sin(a) * r);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let id = g.x + g.y * 262144u; if (id >= u32(G.k.x)) { return; }
  let l = leaves[id]; let b = bladeOf(l, sprays[l.b.y & 0xffffffu]);
  let c = b.p + b.d * b.len * 0.55;
  let rot = cRand(id) * 6.283;
  // openness of each face over the near field, and the direction most light comes from
  var fa = 0.0; var fw = 0.0; var ba = 0.0; var bw = 0.0; var bent = vec3f(0.0);
  for (var i = 0; i < 20; i++) {
    let d = fib(i, 20, rot);
    let tau = march(c + d * 0.08, d, 8, G.lo.w * 0.7);
    var near = 0.0; for (var j = 1; j <= 5; j++) { near += FD(c + d * (FV * (f32(j) + 0.3))); }
    var T = exp(-tau * G.k.y - near * G.k.w);
    if (d.y < 0.0) { T *= mix(0.55, 1.0, saturate(c.y / 1.5 + d.y * 0.5 + 0.5)); }
    let wgt = 0.6 + 0.6 * saturate(d.y * 0.5 + 0.5);
    let k = dot(d, b.u);
    if (k > 0.0) { fa += T * k * wgt; fw += k * wgt; } else { ba -= T * k * wgt; bw -= k * wgt; }
    bent += d * T * wgt;
  }
  let L = F.sunDir.xyz; let sc = ssvCoord(c);
  var vis = 1.0; var thru = 0.0;
  if (ssvInside(sc)) {
    let rad = max(b.len * 0.4, 0.008) / F.ssvB.x;
    let bias = 0.012 + b.len * 0.35;
    vis = 0.0;
    for (var i = 0; i < 12; i++) { let r = sqrt((f32(i) + 0.5) / 12.0) * rad; let a = f32(i) * 2.39996 + rot;
      vis += ssvCmp(sc.xy + vec2f(cos(a), sin(a)) * r * F.ssvA.zw, sc.z - bias - f32(i) * 0.004);
    }
    vis /= 12.0;
    let solid = ssvGlassRaw(c + L * 0.05);
    if (solid > 0.0) {
      let tx = normalize(cross(L, vec3f(0.0, 1.0, 0.0))); let ty = cross(L, tx);
      var acc = 0.0;
      for (var i = 0; i < 8; i++) { let a = f32(i) * 2.39996 + rot; let r = 0.12 + 0.05 * f32(i);
        let d = normalize(L + (tx * cos(a) + ty * sin(a)) * r);
        acc += exp(-march(c, d, 16, G.lo.w) * G.k.z);
      }
      thru = acc / 8.0 * solid;
    }
  }
  let bl = length(bent); let bd = bent / max(bl, 1e-4);
  var g0 = 0.0; var g1 = 0.0;
  for (var i = 0; i < 6; i++) {
    let d = fib(i, 6, rot) * FV * 1.6; g0 += FD(b.p + b.d * b.len * 0.1 + d); g1 += FD(b.p + b.d * b.len * 0.95 + d);
  }
  let grad = clamp((g0 - g1) / (g0 + g1 + 0.5), -1.0, 1.0);
  outL[id] = vec2u(pack4x8unorm(vec4f(vis, thru, fa / max(fw, 1e-3), ba / max(bw, 1e-3))), pack4x8unorm(vec4f(bd * 0.5 + 0.5, grad * 0.5 + 0.5)));
}
`;

const MEAN = /* wgsl */ `
const MV: f32 = 0.5; const MN: u32 = 65535u;
fn mcell(c: vec3i) -> u32 {
  let k = vec3u(c + vec3i(512)); return (cHash((k.x * 73856093u) ^ (k.y * 19349663u) ^ (k.z * 83492791u)) & MN) * 2u;
}
`;
export const NORM =
  DATA +
  BIND +
  MEAN +
  /* wgsl */ `
@group(1) @binding(3) var<storage, read_write> acc: array<atomic<u32>>;
@group(1) @binding(4) var<storage, read_write> outL: array<vec2u>;
@group(1) @binding(5) var<uniform> N: vec4f;
@compute @workgroup_size(64) fn sum(@builtin(global_invocation_id) g: vec3u) {
  let id = g.x + g.y * 262144u; if (id >= u32(N.x)) { return; }
  let l = leaves[id]; let b = bladeOf(l, sprays[l.b.y & 0xffffffu]);
  if (b.stem) { return; }
  let A = unpack4x8unorm(outL[id].x);
  let c = mcell(vec3i(floor((b.p + b.d * b.len * 0.55) / MV)));
  let wt = u32(clamp(b.len * b.hw * 4000.0, 1.0, 16.0));
  atomicAdd(&acc[c], u32((A.z + A.w) * 127.0) * wt); atomicAdd(&acc[c + 1u], wt);
}
@compute @workgroup_size(64) fn apply(@builtin(global_invocation_id) g: vec3u) {
  let id = g.x + g.y * 262144u; if (id >= u32(N.x)) { return; }
  let l = leaves[id]; let b = bladeOf(l, sprays[l.b.y & 0xffffffu]);
  let o = outL[id]; let A = unpack4x8unorm(o.x);
  let q = (b.p + b.d * b.len * 0.55) / MV - 0.5; let c0 = vec3i(floor(q)); let f = fract(q);
  var s = 0.0; var w = 0.0;
  for (var i = 0; i < 8; i++) {
    let d = vec3i(i & 1, (i >> 1) & 1, (i >> 2) & 1); let t = mix(1.0 - f, f, vec3f(d)); let k = t.x * t.y * t.z;
    let c = mcell(c0 + d);
    s += f32(atomicLoad(&acc[c])) * k; w += f32(atomicLoad(&acc[c + 1u])) * k;
  }
  let m = select(0.5 * (A.z + A.w), s / w / 254.0, w > 0.5);
  let rf = max(mix(N.z, m, N.y), 0.08);
  outL[id] = vec2u(pack4x8unorm(vec4f(A.xy, saturate(A.zw / rf * 0.5))), o.y);
}`;

const DERIV = 'let ux = dpdx(si.uv); let uy = dpdy(si.uv); let wx = dpdx(si.wp); let wy = dpdy(si.wp);';
function optics(src) {
  let o = LEAF_OPTICS;
  if (src && src.includes('const LF_K')) {
    const a = src.indexOf('const LF_K');
    const end = src.indexOf('return o;\n}', a),
      cut = src.indexOf('const OXA0');
    if (end > a && cut > end) {
      const k = src.lastIndexOf('\n', cut);
      o = src.slice(a, end + 11) + '\n' + src.slice(k);
    }
  }
  return o.replace(DERIV, 'let ux = cUx; let uy = cUy; let wx = cWx; let wy = cWy;');
}

export const resolve = (src) =>
  COMMON_WGSL +
  MOTION_WGSL +
  DATA +
  POSE +
  BIND +
  /* wgsl */ `
@group(1) @binding(3) var<storage, read> poses: array<Pose>;
@group(1) @binding(4) var<storage, read> lit: array<vec2u>;
@group(1) @binding(5) var visT: texture_2d<u32>;
struct TU { a: vec4f, b: vec4f, c: vec4f };
@group(1) @binding(7) var<uniform> T_: TU;
struct Mat { p: array<vec4f, 4>, q: array<vec4f, 4> };
@group(2) @binding(0) var<uniform> M: Mat;
@group(2) @binding(1) var matTex0: texture_2d<f32>;
@group(2) @binding(2) var matTex1: texture_2d<f32>;
struct Instance { m0: vec4f, m1: vec4f, m2: vec4f, params: vec4f };
struct VIn { pos: vec3f };
var<private> gInd: vec3f;
var<private> gAlb: vec4f;
var<private> gLight: vec4f;
var<private> gLight2: vec4f;
var<private> gVary: vec4f;
var<private> cUx: vec2f; var<private> cUy: vec2f; var<private> cWx: vec3f; var<private> cWy: vec3f;
struct SurfaceIn {
  wp: vec3f, n: vec3f, v: vec3f, uv: vec2f, col: vec4f, extra: vec4f, iparams: vec4f, lp: vec3f, front: bool, fragCoord: vec2f, time: f32
};
${SURFACE_DEF_WGSL}
${INSIDE_WGSL}
${BSDF_WGSL}
${LIGHT_SHADE_WGSL}
fn baseSurface(si: SurfaceIn) -> Surface { return defaultSurface(si); }
${optics(src)}
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
struct FOut {
  @location(0) color: vec4f, @location(1) nrm: vec4f, @location(2) ind: vec4f, @location(3) alb: vec4f, @location(4) mv: vec4f
};
@fragment fn fs(@builtin(position) fc: vec4f) -> FOut {
  let q = vec2i(fc.xy); let V = textureLoad(visT, q, 0);
  if (V.x == 0u) { discard; }
  let id = (V.x & 0x7fffffffu) - 1u;
  let z = bitcast<f32>(V.z);
  let ndc = fc.xy * F.viewport.zw * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  let hp = F.invViewProj * vec4f(ndc, z, 1.0); let wp = hp.xyz / hp.w;
  let u = bitcast<f32>(V.y); let v = bitcast<f32>(V.w);
  let l = leaves[id]; let si_ = l.b.y & 0xffffffu; let sp = sprays[si_]; let P = poses[si_];
  let b0 = bladeOf(l, sp); let pal = pals[b0.pal];
  let seed = cRand(id);
  var grow = P.k.y; var fl = 0.0; var flp = 0.0;
  if (!b0.stem) {
    let rank = f32(id - sp.idx.x - (sp.idx.w >> 8u));
    grow = thinGrow(P.k, rank);
    if (P.k.z > 0.01) {
      fl = leafFlutter(seed, sp.tip.w, P.k.z, F.camPos.w); flp = leafFlutter(seed, sp.tip.w, P.k.z, F.gustB.x);
    }
  }
  let b = posed(b0, sp, P.d, P.c, fl, grow);
  let cup = pal.young.w;
  let here = bladePt(b, cup, u, v, 1.0); var was = here;
  if (any(P.p != P.d) || any(P.cp != P.c) || flp != fl) {
    was = bladePt(posed(b0, sp, P.p, P.cp, flp, grow), cup, u, v, 1.0);
  }
  let rest = bladePt(b0, cup, u, v, 1.0);
  let Vd = normalize(F.camPos.xyz - wp);
  var n = bladeN(b, cup, u, v);
  if (b.stem) { let s = normalize(cross(b.d, Vd) + vec3f(1e-6)); n = normalize(cross(s, b.d) + s * u * 1.2); }
  let front = b.stem || dot(n, Vd) >= 0.0;
  let gn = select(-n, n, front);
  let LT = lit[id]; let A = unpack4x8unorm(LT.x); let B = unpack4x8unorm(LT.y);
  let open = select(A.w, A.z, front); let openB = select(A.z, A.w, front);
  let bent = B.xyz * 2.0 - 1.0;

  let dist = length(F.camPos.xyz - wp);
  let mpp = dist * 2.0 / (F.proj[1][1] * F.viewport.y);
  shadowRest = rest - here; ssvGeoN = gn;
  var si: SurfaceIn;
  si.wp = wp; si.n = gn; si.v = Vd; si.uv = vec2f(u * 0.5 + 0.5, v); si.front = front; si.fragCoord = fc.xy;
  si.time = F.camPos.w; si.lp = wp;
  let young = saturate(b.tone * 2.0 - 1.0); let old = saturate(1.0 - b.tone * 2.0);
  let jit = 1.0 + (cRand(select(id, si_, b.stem) + 77u) - 0.5) * 0.4 * pal.k.z * mix(0.4, 1.0, saturate(P.k.w / 10.0));
  let col = mix(pal.col.rgb, pal.young.rgb, young) * jit * (1.0 - 0.25 * old) * b.shade;
  let ao = mix(0.5, 1.0, open);
  var s: Surface;
  let living = !b.stem && pal.k.w < 0.5 && pal.back.w > 0.0;
  if (living) {
    let sh = u32(pal.k.x);
    let fam = select(select(select(15.0, 12.0, pal.col.w > 0.45), 8.0, sh == 10u || sh == 5u || sh == 4u), 2.0, pal.k.y < 0.5);
    let grp = sp.mean.w;
    let vk = T_.c.y;
    let g1 = cRand(u32(grp) * 31u + 5u) - 0.5; let g2 = cRand(u32(grp) * 17u + 911u) - 0.5;
    let ageK = cRand(si_ * 7u + 3u);
    let worn = saturate((ageK - 0.93 + 0.05 * (cRand(u32(grp) + 400u) - 0.5)) * 14.0) * vk;
    let dmg0 = select(0.0, 0.35, old > 0.7 && seed > 0.8);
    let dmg = max(dmg0, select(0.0, 0.3 + 0.25 * cRand(id + 5u), worn > 0.4 && cRand(id + 9u) > 0.72));
    let hue = vec3f(1.06 + g1 * 0.6 + g2 * 0.36, 1.0 + g2 * 0.36, 1.0 - g1 * 0.25 + g2 * 0.3);
    let c3 = mix(vec3f(1.0), hue, vk) * mix(vec3f(1.0), vec3f(1.5, 1.1, 0.75), worn * (0.4 + 0.6 * v));
    si.col = vec4f(col, mix(0.72, 1.0, saturate(open)));
    si.extra = vec4f(select(0.0, 1.0, pal.k.y > 0.5) + dmg, mix(0.45, 0.1, young) + old * 0.25 + worn * 0.3, fam * 32.0 + grp + seed * 0.98, pal.back.w * (1.0 + 0.25 * vk) * T_.c.w);
    si.iparams = vec4f(0.0);
    let iw = 1.0 / max(b.hw * 2.0, 1e-4); let il = 1.0 / max(b.len, 1e-4);
    cUx = vec2f(mpp * iw, 0.0); cUy = vec2f(0.0, mpp * il); cWx = b.s * mpp; cWy = b.d * mpp;
    s = materialSurface(si);
    if (!front) { s.albedo = mix(s.albedo, pal.back.rgb * jit * b.shade, 0.3); }
    s.roughness = clamp(s.roughness * mix(1.15, 0.85, pal.col.w) + 0.12 * (1.0 - saturate(P.k.w / 12.0)), 0.05, 1.0);
    s.albedo *= c3 * T_.c.z;
    s.transmission *= c3;
  } else {
    si.col = vec4f(col, ao);
    s = defaultSurface(si);
    if (b.stem) { s.roughness = 0.75; s.specular = 0.25; s.albedo = col * 1.1 * (1.0 - 0.45 * u * u); }
    else {
      s.roughness = 0.6; s.specular = 0.3; s.transmission = col * pal.back.w * 0.8; s.albedo = col * mix(0.75, 1.05, v);
      s.sheen = 0.2;
    }
  }
  s.ao = 1.0;
  let bs = bsdfPrep(si, s);
  var vis = A.x;
  let nearK = smoothstep(T_.b.z, T_.b.z * 2.0, P.k.w);
  if (nearK > 0.0 && !b.stem) {
    ssvLeaf = 1.0;
    let sl = dot(gn, F.sunDir.xyz);
    vis = mix(vis, ssvLeafLit(wp + shadowRest, select(-gn, gn, sl >= 0.0), 1.0 - smoothstep(-0.2, 0.1, sl)), nearK);
  }
  if (nearK > 0.0) { ssvLeaf = 1.0; vis = liveApply(vis, wp); }
  let inside = glassHouseMask(wp);
  var sunC = vec3f(0.0);
  if (vis > 0.003 || A.y - A.x > 0.002) {
    sunC = F.sunColor.rgb * mix(vec3f(1.0), F.skyHorizon.rgb, inside) * cloudSun(wp);
  }
  var c = vec3f(0.0);
  let gnear = gtcPre(si.wp + shadowRest, bs.hasT);
  if (vis > 0.003) { c = bsdfDirect(bs, si, s, F.sunDir.xyz, sunC * (vis * gnear) * dynShadow(wp)); }
  if (F.ext[7].x > 0.5 && !b.stem) {
    let q = exp2(clamp((vec2f(open, openB) - 0.5) * 4.0 * F.ext[7].w, vec2f(-1.6), vec2f(1.3)));
    gtcLeaf = vec3f(q * 1.0000, A.y * A.y * GTC_TMAX);
  }
  let amb = lightAmbient(bs, si, s);
  let am = bsdfAmbient(bs, si, s, amb);
  let ind = am.ind + am.sp * 0.5;
  gInd = ind;
  c += am.ind + am.sp;
  if (T_.c.x > 0.5) {
    gInd = vec3f(0.0); c = vec3f(select(select(open, A.y, T_.c.x > 1.5), A.x, T_.c.x > 2.5)) * 0.5 / F.misc.x;
  }
  var o: FOut;
  o.color = vec4f(clamp(c, vec3f(0.0), vec3f(4000.0)), 1.0);
  o.nrm = vec4f(s.n * 0.5 + 0.5, s.roughness);
  let cl = F.viewProj * vec4f(wp, 1.0);
  o.ind = vec4f(gInd, cl.w);
  o.alb = am.alb;
  let pc = F.prevVP * vec4f(wp + (was - here), 1.0);
  o.mv = vec4f((pc.xy / max(pc.w, 1e-3) - (ndc + F.jitter.xy)) * vec2f(0.5, -0.5), 0.0, 0.0);
  return o;
}
`;
