import { COMMON } from './common.js';

//
export const MAXV = 1 << 18,
  MAXC = 1 << 17,
  LEVELS = 10;

export const GEN =
  COMMON +
  /* wgsl */ `
struct Cell { r: vec4f, i: vec4u, g: vec4f }
//                                                                                      
//                                          
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> roots: array<Solid>;
@group(0) @binding(2) var<storage, read_write> vis: array<Solid>;
@group(0) @binding(3) var<storage, read_write> lists: array<u32>;   // [0,MAXV) hw, [MAXV,2MAXV) sw
@group(0) @binding(4) var<storage, read_write> cnt: array<atomic<u32>>; // 0 vis,1 hw,2 sw, 4+level
@group(0) @binding(5) var<storage, read> cin: array<Cell>;
@group(0) @binding(6) var<storage, read_write> cout: array<Cell>;
struct P { level: u32, nroots: u32, mode: u32, pad: u32 }
@group(0) @binding(7) var<uniform> L: P;
@group(0) @binding(8) var occ: texture_2d<f32>;

const MAXV = ${MAXV}u; const MAXC = ${MAXC}u;

fn xf(s0: Solid) -> Solid {
  var s = s0; let g = sGrp(s);
  if ((s.info & (1u << 30u)) != 0u) { let B = roots[u32(F.sunCol.w) + u32(s.pitch)]; s.c = qrot(B.q, s.c) + B.c; s.q = qmul(B.q, s.q); }
  if (g != 0u) { let q = F.grp[g * 4u]; s.c = qrot(q, s.c) + F.grp[g * 4u + 1u].xyz; s.q = qmul(q, s.q); }
  s.c -= F.cam.xyz; return s;
}
fn pxPerM(z: f32) -> f32 { return select(F.misc.z / max(z, 0.05), F.lod.w, F.lod.z > 0.5); }

fn inViewO(c: vec3f, r: f32, useOcc: bool) -> bool {
  let x = dot(c, F.right.xyz); let y = dot(c, F.up.xyz); let z = dot(c, F.fwd.xyz);
  if (F.lod.z > 0.5) { if (!useOcc && (L.mode & 2u) != 0u) { return abs(x) <= F.right.w && abs(y) <= F.up.w; } return abs(x) < F.right.w + r && abs(y) < F.up.w + r; }
  if (z < -r) { return false; }
  let tx = F.right.w; let ty = F.up.w;
  if (abs(x) - z * tx > r * sqrt(1.0 + tx * tx)) { return false; }
  if (abs(y) - z * ty > r * sqrt(1.0 + ty * ty)) { return false; }
  if (useOcc && L.mode == 1u && z - r > 2.0) {
    //                                                                               
    let zn = z - r; let tt = vec2f(tx, ty); let c = vec2f(x, y);
    let lo = clamp(min((c - r) / zn, (c - r) / (z + r)) / tt, vec2f(-1), vec2f(1));
    let hi = clamp(max((c + r) / zn, (c + r) / (z + r)) / tt, vec2f(-1), vec2f(1));
    let dim = vec2f(textureDimensions(occ));
    let p0 = clamp(vec2i(floor((vec2f(lo.x, -hi.y) * 0.5 + 0.5) * F.res.xy / 16.0)), vec2i(0), vec2i(dim) - 1);
    let p1 = clamp(vec2i(floor((vec2f(hi.x, -lo.y) * 0.5 + 0.5) * F.res.xy / 16.0)), vec2i(0), vec2i(dim) - 1);
    if (p1.x - p0.x < 6 && p1.y - p0.y < 6) {
      var far = 0.0;
      for (var j = p0.y; j <= min(p1.y, p0.y + 6); j++) { for (var k = p0.x; k <= min(p1.x, p0.x + 6); k++) { far = max(far, textureLoad(occ, vec2i(k, j), 0).x); } }
      if (far < zn) { return false; }
    }
  }
  return true;
}

fn inView(c: vec3f, r: f32) -> bool { return inViewO(c, r, true); }
fn emit(s: Solid) {
  let r = solidRadius(s);
  if (!inViewO(s.c, r, false)) { return; }
  if ((L.mode & 2u) != 0u) { atomicAdd(&cnt[0], 1u); return; }
  let z = dot(s.c, F.fwd.xyz);
  let px = r * 2.0 * pxPerM(z);
  let small = F.lod.z < 0.5 && px < F.misc.w && z > r + 0.5;
  let n = atomicAdd(&cnt[0], 1u);
  if (n >= MAXV) { return; }
  vis[n] = s;
  if (small) { let k = atomicAdd(&cnt[2], 1u); lists[MAXV + k] = n; } else { let k = atomicAdd(&cnt[1], 1u); lists[k] = n; }
}

// ---------- face frames ----------
struct Face { o: vec3f, u: vec3f, v: vec3f, n: vec3f, size: vec2f, rad: f32, rx: f32, rz: f32, tp: f32, len_: f32, sq: f32, w0: f32, w1: f32, fl: f32 }
fn faceOf(s: Solid, f: u32) -> Face {
  var o: Face; o.rad = 0.0; o.w0 = 1.0; o.w1 = 1.0; o.fl = 0.0;
  let chn = (s.info & (1u << 28u)) != 0u; var h = s.h; o.sq = 0.0;
  if (sKind(s) == 2u) {
    let mid = 0.5 * (h.x + h.z) * 0.5 * (1.0 + s.tx);
    o.o = vec3f(0, -h.y, 0); o.rad = mid; o.rx = h.x; o.rz = h.z; o.tp = s.tx;
    let dr = 0.5 * (h.x + h.z) * (s.tx - 1.0); o.len_ = length(vec2f(dr, 2.0 * h.y)); o.sq = 2.0 * h.y;
    o.size = vec2f(6.2831853 * mid, o.len_); o.u = vec3f(1,0,0); o.v = vec3f(0,1,0); o.n = vec3f(0,0,1); return o; }
  if (sKind(s) == 4u && f >= 6u) {
    let sx = select(-1.0, 1.0, (f & 1u) == 0u); let sz = select(-1.0, 1.0, (f & 2u) == 0u);
    let c0 = vec3f(sx * h.x, -h.y, sz * h.z * (1.0 - s.tz)); let c1 = vec3f(sx * h.x * (1.0 - s.tz), -h.y, sz * h.z);
    let w = min(1.0, s.tx);
    let mid0 = 0.5 * (c0 + c1); let mid1 = vec3f(mid0.x * s.tx, h.y, mid0.z * s.tx);
    o.v = normalize(mid1 - mid0); var e = normalize(c1 - c0);
    o.n = normalize(cross(e, o.v)); if (dot(o.n, vec3f(sx, 0, sz)) < 0.0) { o.n = -o.n; }
    o.u = cross(o.v, o.n);
    var hw = 0.5 * length(c1 - c0) * w;
    if (chn) { o.fl = 1.0; let am = 0.5 * (1.0 + s.tx); hw = 0.5 * length(c1 - c0) * am; o.w0 = 1.0 / am; o.w1 = s.tx / am; }
    o.size = vec2f(2.0 * hw, length(mid1 - mid0)); o.o = mid0 - o.u * hw; return o;
  }
  if (sKind(s) == 1u || sKind(s) == 4u) {
    let ch = select(0.0, s.tz, sKind(s) == 4u);
    let top = vec2f(h.x * s.tx, h.z * select(s.tz, s.tx, sKind(s) == 4u));
    var ax = vec3f(0, 0, 0); var d0 = 0.0; var d1 = 0.0; var w0 = 0.0; var w1 = 0.0;
    switch f {
      case 0u, 1u: { ax = vec3f(select(-1.0, 1.0, f == 0u), 0, 0); d0 = h.x; d1 = top.x; w0 = h.z * (1.0 - ch); w1 = top.y * (1.0 - ch); }
      case 4u, 5u: { ax = vec3f(0, 0, select(-1.0, 1.0, f == 4u)); d0 = h.z; d1 = top.y; w0 = h.x * (1.0 - ch); w1 = top.x * (1.0 - ch); }
      case 2u: { o.n = vec3f(0,1,0); o.u = vec3f(1,0,0); o.v = vec3f(0,0,-1); o.size = top * 2.0; o.o = vec3f(0,h.y,0) - o.u * top.x - o.v * top.y; return o; }
      default: { o.n = vec3f(0,-1,0); o.u = vec3f(1,0,0); o.v = vec3f(0,0,1); o.size = vec2f(h.x, h.z) * 2.0; o.o = vec3f(0,-h.y,0) - o.u * h.x - o.v * h.z; return o; }
    }
    let a = ax * d0 - vec3f(0, h.y, 0); let b = ax * d1 + vec3f(0, h.y, 0);
    o.v = normalize(b - a); o.u = normalize(cross(vec3f(0, 1, 0), ax)); o.n = cross(o.u, o.v);
    var w = min(w0, w1); if (chn) { o.fl = 1.0; w = 0.5 * (w0 + w1); o.w0 = w0 / w; o.w1 = w1 / w; }
    o.size = vec2f(2.0 * w, length(b - a)); o.o = a - o.u * w; return o;
  }
  switch f {
    case 0u: { o.n = vec3f(1,0,0); o.u = vec3f(0,0,-1); o.v = vec3f(0,1,0); o.size = vec2f(h.z, h.y) * 2.0; o.o = vec3f(h.x,0,0); }
    case 1u: { o.n = vec3f(-1,0,0); o.u = vec3f(0,0,1); o.v = vec3f(0,1,0); o.size = vec2f(h.z, h.y) * 2.0; o.o = vec3f(-h.x,0,0); }
    case 2u: { o.n = vec3f(0,1,0); o.u = vec3f(1,0,0); o.v = vec3f(0,0,-1); o.size = vec2f(h.x, h.z) * 2.0; o.o = vec3f(0,h.y,0); }
    case 3u: { o.n = vec3f(0,-1,0); o.u = vec3f(1,0,0); o.v = vec3f(0,0,1); o.size = vec2f(h.x, h.z) * 2.0; o.o = vec3f(0,-h.y,0); }
    case 4u: { o.n = vec3f(0,0,1); o.u = vec3f(1,0,0); o.v = vec3f(0,1,0); o.size = vec2f(h.x, h.y) * 2.0; o.o = vec3f(0,0,h.z); }
    default: { o.n = vec3f(0,0,-1); o.u = vec3f(-1,0,0); o.v = vec3f(0,1,0); o.size = vec2f(h.x, h.y) * 2.0; o.o = vec3f(0,0,-h.z); }
  }
  o.o = o.o - o.u * o.size.x * 0.5 - o.v * o.size.y * 0.5;
  if (chn && o.v.y > 0.5) { o.fl = 1.0; }
  return o;
}

//                       
var<private> R: Solid;
var<private> FC: Face;
var<private> REF: u32;
var<private> DEPTH: u32;
var<private> MAT0: u32;
var<private> FADE: f32;
var<private> PITCH: f32;
var<private> AVG: u32;
var<private> CH: Chain;
var<private> BEND: bool;
fn flare(v: f32) -> f32 { return mix(FC.w0, FC.w1, clamp(v / FC.size.y, 0.0, 1.0)); }

fn coneFrameN(uv: vec2f) -> vec3f {
  let a = uv.x / FC.rad; let sc = mix(1.0, FC.tp, uv.y / FC.len_);
  let du = vec3f(-sin(a) * FC.rx, 0, cos(a) * FC.rz) * sc; let dv = vec3f(cos(a) * FC.rx * (FC.tp - 1.0), FC.sq, sin(a) * FC.rz * (FC.tp - 1.0));
  return normalize(cross(dv, du));
}
fn fpos(uv: vec2f, hh: f32) -> vec3f {
  if (FC.rad > 0.0) { let a = uv.x / FC.rad; let t = uv.y / FC.len_; let sc = mix(1.0, FC.tp, t);
    return vec3f(cos(a) * FC.rx * sc, FC.o.y + t * FC.sq, sin(a) * FC.rz * sc) + coneFrameN(uv) * hh; }
  var uu = uv.x; if (FC.fl > 0.0) { uu = 0.5 * FC.size.x + (uu - 0.5 * FC.size.x) * flare(uv.y); }
  return FC.o + FC.u * uu + FC.v * uv.y + FC.n * hh;
}
fn q8(x: f32) -> f32 { return round(clamp(x / 0.4, -1.0, 1.0) * 127.0) + 128.0; }
//                                                      
fn trimV(uu: f32) -> vec2f {
  let a = fpos(vec2f(uu, 0), 0); let b = fpos(vec2f(uu, FC.size.y), 0); let L = max(b.y - a.y, 1e-3);
  let lo = select(0.0, clamp((chainY(CH, a.xz, false) - a.y) / L, 0.0, 0.45), CH.has0); let hi = select(1.0, clamp((chainY(CH, b.xz, true) - a.y) / L, 0.55, 1.0), CH.has1);
  return vec2f(lo, hi) * FC.size.y;
}
fn fwpos(uv: vec2f, hh: f32) -> vec3f { return R.c + qrot(R.q, fpos(uv, hh)); }

//                                                                                                                                             
fn put(kind: u32, c: vec2f, e0: vec3f, base: f32, mat: u32, orient: u32, taper: f32, seed: u32, sink: f32) {
  var e = e0; let eu0 = e0.x; if (FC.fl > 0.0) { e.x *= flare(c.y); }
  if (FC.rad > 0.0 && (kind < 2u || orient == 1u)) { let a_ = c.x / FC.rad; e.x *= length(vec2f(sin(a_) * FC.rx, cos(a_) * FC.rz)) * mix(1.0, FC.tp, c.y / FC.len_) / FC.rad; }
  var U = FC.u; var V = FC.v; var N = FC.n; var b = base - sink;
  var top = base + 2.0 * e.z * FADE;
  if (FC.rad > 0.0) {
    let a = c.x / FC.rad; N = coneFrameN(c); V = normalize(cross(vec3f(-sin(a) * FC.rx, 0, cos(a) * FC.rz), N)); U = cross(V, N);
    if (orient == 0u && kind < 2u) { let q = min(e.x / FC.rad, 1.2); b -= FC.rad * (1.0 - cos(q)); }
  }
  let hh = 0.5 * (top - b);
  if (hh <= 1e-4) { return; }
  var s: Solid;
  s.c = R.c + qrot(R.q, fpos(c, b + hh));
  var X: vec3f; var Y: vec3f; var Z: vec3f;
  var k = kind; if (k == 0u && taper != 1.0) { k = 1u; }
  if (orient == 0u) { X = U; Y = N; Z = cross(U, N); s.h = vec3f(e.x, hh, e.y); }
  else if (orient == 1u) { X = V; Y = U; Z = cross(V, U); s.h = vec3f(e.y, e.x, hh); }
  else { X = U; Y = V; Z = cross(U, V); s.h = vec3f(e.x, e.y, hh); }
  if (orient != 0u && kind == 2u) { s.h.z = s.h.x; s.c = R.c + qrot(R.q, fpos(c, base + s.h.x * (2.0 * FADE - 1.0))); }
  if (kind == 3u) { s.c = R.c + qrot(R.q, fpos(c, base + e.z * (2.0 * FADE - 1.0) - sink)); s.h = vec3f(e.x, e.z, e.y); }
  s.q = qmul(R.q, qFromBasis(X, Y, Z));
  s.info = k | (mat << 3u) | (sGrp(R) << 9u) | (sRec(R) << 15u) | (AVG << 20u) | (1u << 26u);
  s.seed = seed; s.tx = taper; s.tz = taper;
  if (BEND && orient == 0u && k == 0u && (FC.rad > 0.0 || CH.on)) {
    //                                                                           
    var ku = 0.0; var kv = 0.0; var ov = 0.0;
    if (FC.rad > 0.0) {
      let a_ = c.x / FC.rad; let du = vec3f(-sin(a_) * FC.rx, 0, cos(a_) * FC.rz);
      ku = eu0 / FC.rad * (FC.rx * FC.rz) / dot(du, du);
    }
    if (CH.on) {
      let sgnz = sign(dot(Z, V));
      let pc = fpos(c, 0.0); let pa = fpos(c - vec2f(0, e.y), 0.0); let pb = fpos(c + vec2f(0, e.y), 0.0);
      let ta = dot(bendN(CH, pa, N) - N, V); let tb = dot(bendN(CH, pb, N) - N, V);
      ov = dot(bendN(CH, pc, N) - N, V) * sgnz; kv = 0.5 * (tb - ta);
    }
    s.tz = -(1.0 + q8(ku) + q8(kv) * 256.0 + q8(ov) * 65536.0);
    var dw = 0.0; //                                           
    if (FC.rad > 0.0) { dw = (FC.tp - 1.0) / FC.len_ / mix(1.0, FC.tp, c.y / FC.len_); } else { dw = (FC.w1 - FC.w0) / FC.size.y / flare(c.y); }
    if (abs(dw) * e.y > 0.005) { s.info |= 1u << 29u; s.tx = clamp(dw * e.y, -0.8, 0.8) / e.y * sign(dot(Z, V)); }
  }
  let fd = u32(clamp(FADE, 0.0, 1.0) * 255.0);
  s.aux = (R.aux & 0xffffu) | (fd << 16u);
  s.pitch = PITCH;
  emit(s);
}
fn slab(r: vec4f, base: f32, hgt: f32, mat: u32, taper: f32, seed: u32) {
  let c = 0.5 * (r.xy + r.zw); let e = 0.5 * (r.zw - r.xy);
  if (e.x <= 0.0 || e.y <= 0.0) { return; }
  put(0u, c, vec3f(e, 0.5 * hgt), base, mat, 0u, taper, seed, min(0.02 * (e.x + e.y), 0.2));
}
fn inset(r: vec4f, m: f32) -> vec4f { return r + vec4f(m, m, -m, -m); }
fn inset2(r: vec4f, m: vec2f) -> vec4f { return r + vec4f(m, -m); }
fn sub(r: vec4f, a: vec4f) -> vec4f { let d = r.zw - r.xy; return r.xyxy + a * d.xyxy; }

fn pack(role: u32, mat: u32, sb: u32) -> u32 { return role | ((DEPTH + 1u) << 8u) | (mat << 16u) | (sb << 24u); }
var<private> STK: array<Cell, 6>;
var<private> SN: u32;
var<private> HOLD: u32;
fn child(r: vec4f, seed: u32, role: u32, mat: u32, sb: u32, cntN: u32, base: f32, budget: f32) {
  if (r.z - r.x <= 0.01 || r.w - r.y <= 0.01 || DEPTH > 60u) { return; }
  let c = Cell(r, vec4u(REF, seed, pack(role, mat, sb), cntN), vec4f(base, budget, FADE, PITCH));
  if (HOLD > 0u && SN < 6u) { HOLD -= 1u; STK[SN] = c; SN += 1u; return; }
  if (L.level + 1u >= ${LEVELS}u) { if (SN < 6u) { STK[SN] = c; SN += 1u; } return; }
  let n = atomicAdd(&cnt[5u + L.level], 1u);
  if (n >= MAXC) { return; }
  cout[n] = c;
}

const ROLE_FACE = 0u; const ROLE_DIV = 1u; const ROLE_ZONE = 2u; const ROLE_ARR = 3u; const ROLE_TILE = 4u; const ROLE_CLUMP = 5u; const ROLE_STRIP = 6u; const ROLE_BLOCK = 7u; const ROLE_INNER = 8u; const ROLE_MEGA = 10u;

// array kinds (sub & 31), bit 5 = along v, bit 6..7 variant
const A_PLATE = 0u; const A_SLAT = 1u; const A_PIPE = 2u; const A_CLAMP = 3u; const A_BOLT = 4u; const A_CRATE = 5u; const A_DOME = 6u; const A_PORT = 7u; const A_RIB = 8u; const A_BOXES = 9u; const A_ROW = 10u; const A_RINGSEG = 11u; const A_TANK = 12u; const A_FIN = 13u; const A_GRID = 14u;
const ROLE_LANE = 11u; const ROLE_DIST = 12u;

//                        
const M_DARK = 3u; const M_STEEL = 4u; const M_BARE = 5u; const M_COPPER = 6u; const M_GOLD = 7u; const M_WHITE = 8u; const M_OCHRE = 9u; const M_RED = 10u; const M_WIN = 12u; const M_BLACK = 13u; const M_FOIL = 14u; const M_RUST = 15u; const M_TEAL = 16u; const M_GRATE = 17u;

//                                                               
fn arr(r: vec4f, seed: u32, kind: u32, alongV: bool, n: u32, mat: u32, base: f32, hgt: f32) {
  if (n == 0u) { return; }
  //                                                        
  child(r, seed, ROLE_ARR, mat, kind | select(0u, 32u, alongV), min(n, 4095u), base, hgt);
}

// ---------------- root pass ----------------
@compute @workgroup_size(64) fn cullRoots(@builtin(global_invocation_id) gid: vec3u) {
  var i = gid.x + gid.y * 65535u * 64u + (cin[0].i.x & L.mode & 0x80000000u);
  let nch = L.pad >> 16u;
  if ((L.mode & 6u) != 0u) { i = i + L.pad; }
  if (nch > 0u) { i = i * nch + (L.pad & 0xffffu); }
  if (i >= L.nroots) { return; }
  var s = xf(roots[i]);
  var r = solidRadius(s);
  let em = F.mats[min(sMat(s), 31u)].emi.rgb;
  if (F.lod.z < 0.5 && (sKind(s) == 3u || sKind(s) == 0u) && dot(em, em) > 1.0 && sRec(s) == 0u) {
    //                                                                                   
    let zc = dot(s.c, F.fwd.xyz); let mn = min(s.h.x, min(s.h.y, s.h.z));
    let pxr = mn * pxPerM(zc);
    if (zc > 1.0 && pxr < 0.9 && r < mn * 6.0) {
      let kf = min(0.9 / max(pxr, 1e-3), 6.0);
      s.h = max(s.h, vec3f(mn * kf)); r = solidRadius(s);
      s.aux = (s.aux & 0xff00ffffu) | (u32(clamp(1.0 / kf, 0.0, 1.0) * 255.0) << 16u) ; s.info |= 1u << 27u;
      emit(s); return;
    }
  }
  let rec = sRec(s);
  let pad = select(0.0, min(max(s.pitch, 8.0), 40.0) * select(0.6, 1.2, s.pitch >= 12.0), rec != 0u);
  if (!inView(s.c, r + pad)) { return; }
  let z = dot(s.c, F.fwd.xyz);
  let ppm = pxPerM(z - min(r, max(z - 0.1, 0.0)) * 0.5);
  if (r * 2.0 * ppm < 0.35) { return; }
  if ((L.mode & 2u) == 0u) { emit(s); }
  if (rec == 0u) { return; }
  let pitch = select(s.pitch, 12.0, s.pitch <= 0.0);
  if (pitch * ppm < F.lod.x) { return; }
  let toCam = qrot(qinv(s.q), select(-s.c, -F.fwd.xyz * 1e5, F.lod.z > 0.5));
  var sd0 = s.seed; var circ = 0.0; let chn = (s.info & (1u << 28u)) != 0u;
  if (chn) { let cd = roots[s.seed]; sd0 = hsh(cd.info, i + 1u); circ = 3.1415927 * (cd.c.y + cd.c.z); }
  if (sKind(s) == 2u) {
    let fc = faceOf(s, 0u);
    //                                                                          
    if (!chn) { circ = fc.size.x; }
    var nseg = u32(clamp(round(circ / (pitch * 3.0) / 2.0) * 2.0, 6.0, 96.0));
    let wv = fc.size.x / f32(nseg);
    for (var k = 0u; k < min(nseg, 96u); k++) {
      let a = (f32(k) + 0.5) / f32(nseg) * 6.2831853;
      let nn = vec3f(cos(a), 0, sin(a));
      let cen = nn * vec3f(s.h.x, 0, s.h.z) * 0.5 * (1.0 + s.tx);
      let half = 3.14159 / f32(nseg);
      let tc = toCam - cen; let tl = length(tc);
      if (abs(s.tx - 1.0) < 0.3 && dot(nn, tc) < -tl * (sin(min(half, 1.5)) + 0.3) - s.h.y - pad) { continue; }
      if (!inView(s.c + qrot(s.q, cen), length(vec2f(wv * 0.5, s.h.y)) + pad)) { continue; }
      let n = atomicAdd(&cnt[4], 1u); if (n >= MAXC) { return; }
      cout[n] = Cell(vec4f(f32(k) * wv, 0, f32(k + 1u) * wv, fc.size.y), vec4u(i * 16u + 15u, hsh(sd0, k), sMat(s) << 16u, k | (nseg << 8u)), vec4f(0, pitch * 0.3, 1, pitch));
    }
    return;
  }
  if (sKind(s) == 3u) { return; }
  let mask = sFaces(s);
  for (var f = 0u; f < 10u; f++) {
    if (f >= 6u) { if (sKind(s) != 4u || s.tz < 0.2 || (mask & 51u) == 0u) { break; } } else if ((mask & (1u << f)) == 0u) { continue; }
    if (chn && (f == 2u || f == 3u)) { continue; }
    let fc = faceOf(s, f);
    if (dot(fc.n, toCam - fc.o) < -pad || min(fc.size.x, fc.size.y) < 0.5) { continue; }
    let n = atomicAdd(&cnt[4], 1u); if (n >= MAXC) { return; }
    cout[n] = Cell(vec4f(0, 0, fc.size), vec4u(i * 16u + f, hsh(sd0, f + 11u), sMat(s) << 16u, 0u), vec4f(0, pitch * 0.3, 1, pitch));
  }
}

//                                                                    
fn lrect(r: vec4f, alongV: bool, a0: f32, b0: f32, a1: f32, b1: f32) -> vec4f {
  if (alongV) { return sub(r, vec4f(b0, a0, b1, a1)); } return sub(r, vec4f(a0, b0, a1, b1));
}
fn ctr(r: vec4f) -> vec2f { return 0.5 * (r.xy + r.zw); }
fn hext(r: vec4f) -> vec2f { return 0.5 * (r.zw - r.xy); }
fn wideOnCurve(r: vec4f) -> bool { return FC.rad > 0.0 && (r.z - r.x) > 0.26 * FC.rad; }
//                                                
fn plate(r: vec4f, base: f32, hgt: f32, mat: u32, seed: u32) -> f32 {
  if (wideOnCurve(r)) { return base; }
  slab(r, base, hgt, mat, 1.0, seed); return base + hgt;
}
fn accent(seed: u32, rec: u32) -> u32 {
  let x = rnd(seed, 77u);
  if (rec == 2u || rec == 5u) {
    if (x < 0.30) { return MAT0; } if (x < 0.55) { return M_STEEL; } if (x < 0.70) { return M_DARK; } if (x < 0.80) { return M_BARE; }
    if (x < 0.88) { return M_OCHRE; } if (x < 0.93) { return M_FOIL; } if (x < 0.97) { return M_RUST; } return M_RED;
  }
  if (x < 0.6) { return MAT0; } if (x < 0.8) { return M_STEEL; } if (x < 0.9) { return M_DARK; } if (x < 0.96) { return M_FOIL; } return M_GOLD;
}

fn elem(kind: u32, alongV: bool, r: vec4f, seed: u32, eseed: u32, mat: u32, base: f32, hgt: f32, idx: u32) {
  let e = hext(r); let c = ctr(r);
  let ea = select(e.x, e.y, alongV); let eb = select(e.y, e.x, alongV);
  let rr = rnd(eseed, 1u);
  switch kind {
    case 0u: { //      
      let g = clamp(0.02 * min(ea, eb), 0.01, 0.12);
      let q = inset(r, g); let b = plate(q, base, hgt * (0.8 + 0.4 * rr), mat, eseed);
      child(q, eseed, ROLE_TILE, mat, 0u, 0u, b, hgt);
    }
    case 1u: { //     
      slab(lrect(r, alongV, 0.25, 0.0, 0.7, 1.0), base, hgt, mat, 1.0, eseed);
    }
    case 2u: { //                                   
      let rad = min(min(ea * (0.62 + 0.3 * rr), ea * 0.95), hgt * 1.6);
      var m = mat; let x = rnd(eseed, 2u); if (x < 0.1) { m = M_COPPER; } else if (x < 0.22) { m = M_WHITE; } else if (x < 0.42) { m = M_DARK; }
      let ee = select(vec2f(rad, eb), vec2f(eb, rad), alongV);
      if (FC.rad > 0.0 && alongV && eb > 0.25 * FC.rad) {
        //                                   
        child(r, eseed, ROLE_ARR, m, A_RINGSEG, u32(min(ceil(2.0 * eb / (0.2 * FC.rad)), 512.0)), base, rad); return;
      }
      put(2u, c, vec3f(ee, rad), base + 0.15 * rad, m, select(2u, 1u, alongV), 1.0, eseed, 0.0);
    }
    case 3u: { //      
      if (FC.rad > 0.0 && e.x * 2.0 > 0.3 * FC.rad && alongV) { let ns = u32(min(ceil(e.x * 2.0 / (0.22 * FC.rad)), 8.0)); for (var j = 0u; j < ns; j++) { slab(sub(r, vec4f(f32(j) / f32(ns), 0.44, f32(j + 1u) / f32(ns), 0.56)), base, hgt, mat, 1.0, eseed); } return; }
      slab(lrect(r, alongV, 0.44, 0.0, 0.56, 1.0), base, hgt, mat, 1.0, eseed);
    }
    case 4u: { //     
      let rad = min(ea, eb) * 0.5;
      put(2u, c, vec3f(rad, rad, rad * 0.3), base, mat, 0u, 0.8, eseed, 0.0);
    }
    case 5u: { //            
      if (rr < 0.12) { return; }
      var m = mat; let x = rnd(eseed, 3u); if (x < 0.2) { m = M_RUST; } else if (x < 0.35) { m = M_TEAL; } else if (x < 0.5) { m = M_OCHRE; } else if (x < 0.62) { m = M_WHITE; }
      let q = lrect(r, alongV, 0.06, 0.05, 0.94, 0.95);
      let hh = hgt * (0.5 + 0.5 * floor(rnd(eseed, 4u) * 3.0));
      slab(q, base, hh, m, 1.0, eseed);
      arr(q, eseed, A_SLAT, eb > ea, u32(clamp(max(ea, eb) * 2.0 / 0.6, 2.0, 40.0)), m, base + hh, 0.06);
    }
    case 6u: { //               
      let rad = min(ea, eb) * 0.82;
      put(2u, c, vec3f(rad, rad, hgt * 0.5), base, mat, 0u, 1.0, eseed, 0.0);
      put(3u, c, vec3f(rad, rad, rad * 0.45), base + hgt, mat, 0u, 1.0, eseed, 0.0);
      put(2u, c, vec3f(rad * 1.06, rad * 1.06, hgt * 0.06), base + hgt * 0.45, M_DARK, 0u, 1.0, eseed, 0.0);
    }
    case 7u: { //         
      let on = rnd(hsh(seed, idx / 5u), 5u) < 0.6 && rr < 0.85;
      let q = lrect(r, alongV, 0.18, 0.2, 0.82, 0.8);
      put(0u, ctr(q), vec3f(hext(q), hgt * 0.5), base, select(M_BLACK, M_WIN, on), 0u, 1.0, eseed, 0.0);
    }
    case 8u: { //    
      if (FC.rad > 0.0 && e.x * 2.0 > 0.3 * FC.rad && alongV) { let ns = u32(min(ceil(e.x * 2.0 / (0.22 * FC.rad)), 8.0)); for (var j = 0u; j < ns; j++) { slab(sub(r, vec4f(f32(j) / f32(ns), 0.4, f32(j + 1u) / f32(ns), 0.6)), base, hgt, mat, 1.0, eseed); } return; }
      slab(lrect(r, alongV, 0.4, 0.0, 0.6, 1.0), base, hgt, mat, 0.9, eseed);
    }
    case 9u: { //                         
      let q = lrect(r, alongV, 0.1, 0.08, 0.9, 0.92);
      child(q, hsh(seed, (idx / 4u)), ROLE_BLOCK, mat, 1u, 0u, base, hgt);
    }
    case 10u: { //                         
      let n = u32(clamp(round(eb * 2.0 / (ea * (2.5 + 1.5 * rnd(seed, 6u)))), 1.0, 64.0));
      arr(r, eseed, A_PLATE, !alongV, n, mat, base, hgt);
    }
    case 11u: { //                         
      put(2u, c, vec3f(ea * 1.04, hgt, hgt), base + 0.15 * hgt, mat, 1u, 1.0, seed, 0.0);
    }
    case 12u: { //           
      let rad = min(ea * 0.85, hgt);
      let ee = select(vec2f(rad, eb * 0.85), vec2f(eb * 0.85, rad), alongV);
      put(2u, c, vec3f(ee, rad), base + rad * 0.2, mat, select(2u, 1u, alongV), 1.0, eseed, 0.0);
      slab(lrect(r, alongV, 0.2, 0.25, 0.8, 0.32), base, rad, M_DARK, 1.0, eseed);
      slab(lrect(r, alongV, 0.2, 0.68, 0.8, 0.75), base, rad, M_DARK, 1.0, eseed);
    }
    case 13u: { //         
      slab(lrect(r, alongV, 0.35, 0.02, 0.65, 0.98), base, hgt, mat, 1.0, eseed);
    }
    case 14u: { //                        
      let n = u32(clamp(round(eb / 3.2), 1.0, 32.0));
      arr(r, eseed, A_CRATE, !alongV, n, mat, base, hgt);
    }
    default: {}
  }
}

fn laneTrim(uu: f32) -> vec2f { if (CH.on) { return trimV(uu); } return vec2f(0, FC.size.y); }
fn runArc(v: f32) -> f32 { if (CH.on) { return CH.arc + (v / FC.size.y - 0.5) * 2.0 * R.h.y; } return v; }
var<private> TRIM: vec2f;
fn bendSlab(r0: vec4f, base: f32, hgt: f32, mat: u32, seed: u32) -> f32 {
  var r = r0;
  if (CH.on) { //                                                                    
    let lap = min(length(CH.e0.xy) + length(CH.e1.xy), 0.3) * (r.z - r.x) + 0.05;
    if (CH.has0 && r.y < TRIM.x + 0.01) { r.y -= lap; } if (CH.has1 && r.w > TRIM.y - 0.01) { r.w += lap; }
  }
  BEND = true; slab(r, base, hgt, mat, 1.0, seed); BEND = false; return base + hgt; }
//                                                                                                
fn laneDuty(ms: u32, k: u32, n: u32, rec: u32) -> u32 {
  var kk = k; var nn = n; let rnd_ = FC.rad > 0.0;
  if (rnd_) { nn = n / 2u; kk = select(k, n - 1u - k, k >= nn); } //                                 
  let x = rnd(hsh(ms, kk), 81u); let pick = hsh(ms, 82u) % max(nn, 1u);
  if (rec == 7u) { return select(3u, 2u, kk == pick && nn > 1u); }
  let util = kk == pick && nn > 1u;
  if (rec == 8u) { if (util) { return 1u; } return select(5u, 2u, x < 0.3); }
  if (rec == 2u) { if (util) { return 1u; } if (x < 0.6) { return 2u; } if (x < 0.75) { return 4u; } if (x < 0.9) { return 5u; } return 3u; }
  if (rec == 3u) { if (util) { return 1u; } if (x < 0.5) { return 2u; } if (x < 0.65) { return 3u; } if (x < 0.8) { return 5u; } return 0u; }
  if (util) { return 2u; }
  if ((pick + 2u) % max(nn, 3u) == kk && nn > 2u && rnd(ms, 83u) < 0.6) { return 1u; }
  return 0u;
}
fn fadeFor(px: f32) -> f32 { return smoothstep(F.lod.x, F.lod.x * F.lod.y, px); }

fn evalCell(C: Cell) {
  let seed = C.i.y; let role = C.i.z & 255u; DEPTH = (C.i.z >> 8u) & 255u; let mat = (C.i.z >> 16u) & 255u; let sb = C.i.z >> 24u;
  MAT0 = sMat(R); AVG = MAT0; PITCH = C.g.w;
  let r = C.r; let base = C.g.x; let bud = C.g.y;
  let sz = r.zw - r.xy; let c = ctr(r);
  let wc = fwpos(c, base);
  let rad = 0.5 * length(sz) + bud;
  if (!inView(wc, rad)) { return; }
  if (FC.rad > 0.0) {
    let nn = qrot(R.q, coneFrameN(c));
    let tc = select(-wc, -F.fwd.xyz * 1e5, F.lod.z > 0.5);
    if (dot(nn, tc) < -length(tc) * sin(min(0.5 * sz.x / FC.rad, 1.5)) - bud - 0.5) { return; }
  }
  let ppm = pxPerM(dot(wc, F.fwd.xyz) - rad * 0.3);
  let rec = sRec(R);
  let alongV = sz.y > sz.x; //          
  let la = max(sz.x, sz.y); let lb = min(sz.x, sz.y);
  let pf = C.g.z;
  FADE = pf;

  switch role {
  case 0u: { // FACE: structural carcass
    let P = PITCH;
    if (rec != 4u && rec != 5u && rec != 6u && (FC.rad > 0.0 || FC.fl > 0.0)) {
      //                                                                                           
      let ms = hsh(R.seed, 900u + select(REF & 15u, 31u, FC.rad > 0.0));
      var width = select(0.0, CH.refz, (REF & 15u) < 2u) * 2.0;
      if (FC.rad <= 0.0) {
        if ((REF & 15u) >= 4u) { width = CH.refx * 2.0; }
        if (sKind(R) == 4u) { width = select(width * (1.0 - R.tz), length(vec2f(CH.refx, CH.refz)) * R.tz, (REF & 15u) >= 6u); }
      }
      if (FC.rad > 0.0) {
        let lane = C.i.w & 255u; let nl = (C.i.w >> 8u) & 255u;
        let tv_ = laneTrim(c.x); let q = vec4f(r.x, tv_.x, r.z, tv_.y);
        let duty = laneDuty(ms, lane, nl, rec);
        //                                                
        child(q, seed, ROLE_LANE, mat, duty, lane | (nl << 8u), base, bud);
        return;
      }
      // broad members first break into districts several modules wide
      if (sb == 0u && width > P * 5.0 && P >= 10.0) { child(r, seed, ROLE_DIST, mat, 0u, 0u, base, bud); return; }
      let nl = u32(clamp(round(width / (P * select(1.3, 3.2, rec != 1u && rec != 7u))), 1.0, 12.0));
      {
        let k0 = C.i.w & 255u; var k1 = (C.i.w >> 8u) & 255u; if (sb == 0u) { k1 = nl; }
        if (k1 - k0 > 3u) {
          let km = (k0 + k1) / 2u;
          for (var j = 0u; j < 2u; j++) { let a0 = select(k0, km, j == 1u); let a1 = select(km, k1, j == 1u);
            child(vec4f(f32(a0) / f32(nl) * FC.size.x, 0, f32(a1) / f32(nl) * FC.size.x, FC.size.y), seed, ROLE_FACE, mat, 2u, a0 | (a1 << 8u), base, bud); }
          return;
        }
        for (var k = k0; k < min(k1, k0 + 3u); k++) {
          let u0 = f32(k) / f32(nl) * FC.size.x; let u1 = f32(k + 1u) / f32(nl) * FC.size.x; let tv_ = laneTrim(0.5 * (u0 + u1));
          child(vec4f(u0, tv_.x, u1, tv_.y), hsh(seed, k), ROLE_LANE, mat, laneDuty(ms, k, nl, rec), k | (nl << 8u), base, bud);
        }
        return;
      }
    }
    if (FC.rad > 0.0) { child(r, seed, ROLE_DIV, mat, 0u, 0u, base, bud); return; }
    FADE = pf * fadeFor(P * 0.25 * ppm * 4.0);
    if (rec == 4u || rec == 6u || rec == 5u) { FADE = pf; child(r, seed, ROLE_INNER, mat, 0u, 0u, base, bud); return; }
    if (sb == 0u && P >= 12.0 && lb > P * 5.0 && la > P * 8.0) { FADE = pf; child(r, seed, ROLE_MEGA, mat, 0u, 0u, base, bud); return; }
    var inner = r;
    if (lb > P * 0.8) {
      let w = clamp(P * 0.06, 0.15, 2.5); let hh = w * 0.8;
      let rm = select(mat, M_STEEL, rec == 2u);
      slab(vec4f(r.x, r.y, r.z, r.y + w), base, hh, rm, 1.0, seed);
      slab(vec4f(r.x, r.w - w, r.z, r.w), base, hh, rm, 1.0, seed);
      slab(vec4f(r.x, r.y + w, r.x + w, r.w - w), base, hh, rm, 1.0, seed);
      slab(vec4f(r.z - w, r.y + w, r.z, r.w - w), base, hh, rm, 1.0, seed);
      inner = inset(r, w);
    }
    FADE = pf;
    //                    
    let ns = max(1.0, round(lb / (P * select(1.6, 2.2, rec == 2u))));
    child(inner, seed, ROLE_STRIP, mat, select(0u, 32u, alongV), u32(ns) , base, bud);
  }
  case 12u: { //                                                                           
    let P = PITCH; let ms = hsh(R.seed, 700u + (REF & 15u));
    let tv_ = laneTrim(c.x); TRIM = tv_;
    let v0 = select(r.y, tv_.x, sb == 0u); let v1 = select(r.w, tv_.y, sb == 0u);
    if (sb != 2u) {
      let per = P * 8.0; let a0 = runArc(v0); let a1 = runArc(v1); let k_ = (v1 - v0) / max(a1 - a0, 1e-3);
      let cutp = (floor(0.5 * (a0 + a1) / per + 0.5)) * per;
      if (cutp > a0 + 0.5 && cutp < a1 - 0.5) { let mv = v0 + (cutp - a0) * k_;
        child(vec4f(r.x, v0, r.z, mv), seed, ROLE_DIST, mat, 1u, 0u, base, bud); child(vec4f(r.x, mv, r.z, v1), seed, ROLE_DIST, mat, 1u, 0u, base, bud); return; }
      let ep = u32(max(floor(0.5 * (a0 + a1) / per), 0.0)); let es = hsh(ms, ep);
      let ls_ = select(es, ms, P >= 18.0); //                                                              
      let sp1 = 0.25 + 0.2 * rnd(ls_, 1u); let sp2 = 0.6 + 0.2 * rnd(ls_, 2u);
      let Wf = FC.size.x;
      for (var j = 0u; j < 3u; j++) {
        let l0 = select(select(sp2, sp1, j == 1u), 0.0, j == 0u); let l1 = select(select(1.0, sp2, j == 1u), sp1, j == 0u);
        child(vec4f(l0 * Wf, v0, l1 * Wf, v1), hsh(seed, ep * 4u + j), ROLE_DIST, mat, 2u, ep * 4u + j, base, bud);
      }
      return;
    }
    let es = hsh(ms, C.i.w + 11u);
    let per = P * 8.0; let a0 = runArc(v0); let a1 = runArc(v1); let k_ = (v1 - v0) / max(a1 - a0, 1e-3);
    let e0a = f32(C.i.w / 4u) * per;
    let x = rnd(es, 3u); let y = rnd(es, 4u);
    let lvl = floor(x * 4.0);
    let gapv = P * (0.2 + 0.4 * rnd(es, 5u));
    let b0 = v0 + (e0a + gapv - a0) * k_; let b1 = v0 + (e0a + per - gapv - a0) * k_;
    let gu = P * (0.1 + 0.3 * rnd(es, 6u));
    var q = vec4f(r.x + gu, max(v0, b0), r.z - gu, min(v1, b1));
    if (q.w - q.y < 0.3) { return; }
    let calm = rec == 1u || rec == 7u;
    let hh = P * (0.1 + 0.22 * lvl) * select(1.0, 0.55, calm);
    let sd_ = q.z - q.x;
    var top = base;
    if (lvl > 0.0) {
      FADE = pf * fadeFor(sd_ * 0.6 * ppm);
      let seam = rnd(es, 8u) < 0.5 && (b1 - b0) > P * 4.0;
      if (seam) { let mv = 0.5 * (b0 + b1);
        if (q.y < mv && q.w > mv) { FADE = pf; child(vec4f(r.xy, r.z, mv - 0.01), hsh(seed, 1u), ROLE_DIST, mat, 2u, C.i.w, base, bud); child(vec4f(r.x, mv + 0.01, r.zw), hsh(seed, 2u), ROLE_DIST, mat, 2u, C.i.w, base, bud); return; }
        if (q.y >= mv) { q.x += gu; q.z -= gu; top = bendSlab(q, base, hh * 0.7, mat, es); } else { top = bendSlab(q, base, hh, mat, es); }
      } else { top = bendSlab(q, base, hh, mat, es); }
    }
    FADE = pf;
    q = vec4f(q.x + P * 0.08, q.y + select(0.0, P * 0.08, b0 > v0), q.z - P * 0.08, q.w - select(0.0, P * 0.08, b1 < v1));
    if (q.w - q.y < P * 0.4 || q.z - q.x < P * 0.4) { return; }
    var duty = 0u;
    let cnt2 = (C.i.w % 64u) | (64u << 8u);
    if (calm) { duty = select(select(0u, 2u, y < 0.3), 3u, rec == 7u && y >= 0.3); if (lvl == 0.0) { duty = select(2u, 1u, y < 0.5); } }
    else { duty = select(2u, select(5u, select(0u, 4u, rec == 2u), y < 0.18), y < 0.3); if (lvl == 0.0) { duty = 2u; } }
    if (P >= 18.0 && !calm) {
      //                                                                                            
      let col_ = hsh(ms, 300u + C.i.w % 4u); let nsl = u32(clamp(round((q.z - q.x) / (P * 4.0)), 1.0, 6.0));
      for (var j = 0u; j < nsl; j++) {
        let z = rnd(col_, j); let w = rnd(hsh(es, j), 7u); var d2 = 0u;
        if (z < 0.25) { d2 = 3u; } else if (z < 0.4) { d2 = 1u; } else if (z < 0.62 && w < 0.7) { d2 = select(2u, 4u, rec == 2u && w < 0.3); } else if (w < 0.15) { d2 = 5u; }
        child(sub(q, vec4f(f32(j) / f32(nsl), 0, f32(j + 1u) / f32(nsl), 1)), hsh(seed, j + 9u), ROLE_LANE, mat, d2, ((C.i.w % 4u) * 8u + j) | (64u << 8u), top, bud * select(1.0, 1.5, lvl == 0.0));
      }
      return;
    }
    child(q, seed, ROLE_LANE, mat, duty, cnt2, top, bud * select(1.0, 1.5, lvl == 0.0));
  }
  case 11u: { //                      
    let P = PITCH; let lane = C.i.w & 255u;
    let ls = hsh(hsh(R.seed, lane), select(REF & 15u, 31u, FC.rad > 0.0) + 400u);
    TRIM = laneTrim(c.x);
    let maxw = select(1e9, 0.22 * FC.rad, FC.rad > 0.0);
    let th = clamp(P * 0.014, 0.025, 0.5);
    let gap = clamp(P * 0.008, 0.015, 0.2);
    let nsub = u32(clamp(ceil(sz.x / maxw), 1.0, 6.0));
    let W = sz.x;
    if (W < P * 0.25) { return; }
    FADE = pf * fadeFor(min(W, max(sz.y, P * 0.6)) * ppm);
    if (FADE <= 0.0) { return; }
    let kept = FADE;
    //                                                         
    if (sb == 2u && (C.i.w >> 16u) == 0u && !(rec == 1u || rec == 7u)) {
      let cq = inset2(r, vec2f(P * 0.04, 0));
      for (var j = 0u; j < nsub; j++) { bendSlab(sub(cq, vec4f(f32(j) / f32(nsub), 0, f32(j + 1u) / f32(nsub), 1)), base, th * 0.5, M_DARK, seed); }
      FADE = pf; child(cq, seed, ROLE_DIV, mat, select(0u, 1u, rnd(ls, 3u) < 0.5), 0u, base + th * 0.5, bud); return;
    }
    //                                                                        
    let epoch = u32(max(runArc(c.y), 0.0) / (P * 7.0));
    let act = rnd(hsh(R.seed, epoch), 70u);
    let bay = P * select(select(1.8, 2.4, sb == 0u || sb == 3u), 1.1, sb == 2u || sb == 4u) * select(0.75, 1.3, rnd(hsh(ls, epoch), 71u) < 0.5);
    if (sb != 1u && sb != 5u && sz.y > bay * 1.6) {
      let nb = round(sz.y / bay); let f = floor(nb / 2.0) / nb;
      child(sub(r, vec4f(0, 0, 1, f)), hsh(seed, 1u), ROLE_LANE, mat, sb, C.i.w | 65536u, base, bud);
      child(sub(r, vec4f(0, f, 1, 1)), hsh(seed, 2u), ROLE_LANE, mat, sb, C.i.w | 65536u, base, bud);
      return;
    }
    if ((sb == 1u || sb == 5u) && sz.y > P * 12.0) {
      child(sub(r, vec4f(0, 0, 1, 0.5)), hsh(seed, 1u), ROLE_LANE, mat, sb, C.i.w | 65536u, base, bud);
      child(sub(r, vec4f(0, 0.5, 1, 1)), hsh(seed, 2u), ROLE_LANE, mat, sb, C.i.w | 65536u, base, bud); return;
    }
    let x = rnd(seed, 91u); let y = rnd(seed, 92u);
    var duty = sb;
    //                                                        
    if (sb == 2u && x > 0.25 + act * 0.9) { duty = 0u; }
    switch duty {
      case 0u, 3u: {
        let heavy = duty == 3u;
        let hh = select(th * (0.8 + 1.5 * rnd(ls, 93u)), th * 7.0, heavy);
        var ncol = nsub; if (FC.rad <= 0.0 && !heavy) { ncol = u32(clamp(round(W / (P * 0.8)), 1.0, 4.0)); }
        let cw = W / f32(ncol);
        for (var j = 0u; j < ncol; j++) {
          var col = vec4f(r.x + cw * f32(j) + gap, r.y + gap, r.x + cw * f32(j + 1u) - gap, r.w - gap);
          let cs = hsh(seed, j * 13u);
          if (heavy) { col = vec4f(r.x + cw * f32(j) + select(0.0, W * 0.08, j == 0u), r.y, r.x + cw * f32(j + 1u) - select(0.0, W * 0.08, j == ncol - 1u), r.w); }
          //                                                                    
          let thru = rnd(hsh(ls, epoch * 8u + j), 4u) < 0.5;
          if (!heavy && thru && CH.on) { if (CH.has0 && r.y <= TRIM.x + 0.01) { col.y = r.y; } if (CH.has1 && r.w >= TRIM.y - 0.01) { col.w = r.w; } }
          var ps = select(cs, hsh(ls, epoch * 8u + j), thru);
          var lift = hh * select(1.0, 2.5, rnd(ps, 3u) < 0.15 && !heavy);
          var mm = mat;
          if (!heavy && P < 18.0 && rnd(ps, 5u) < 0.05 && F.mats[min(mat, 31u)].col.g > 0.33) { mm = 2u; }
          if (rnd(cs, 2u) < 0.45 && sz.y > cw * 1.3) {
            let st = 0.3 + 0.4 * rnd(cs, 1u); let m_ = mix(col.y, col.w, st);
            bendSlab(vec4f(col.x, col.y, col.z, m_ - gap), base, lift, mm, cs); col.y = m_ + gap;
          }
          let b = bendSlab(col, base, lift, mm, ps);
          let fx_ = rnd(cs, 6u) / (0.5 + act);
          let L_ = col.w - col.y;
          FADE = kept * fadeFor(cw * 0.5 * ppm);
          if (FADE > 0.0 && cw > 1.0) {
            let fl2 = min(0.7, cw * (0.6 + 0.8 * y) / max(L_, 1e-3)); let f0 = (1.0 - fl2) * rnd(cs, 7u);
            if (heavy) {
              if (fx_ < 0.5) { bendSlab(inset(col, cw * 0.18), b, th * 2.0, mm, cs); }
            } else if (fx_ < 0.045 && P < 18.0) { let fq = sub(col, vec4f(0.2, f0, 0.8, f0 + fl2)); bendSlab(fq, b, th * 0.5, M_DARK, cs); arr(fq, cs, A_SLAT, true, u32(clamp((fq.w - fq.y) / clamp(P * 0.05, 0.15, 1.0), 3.0, 24.0)), M_STEEL, b, th * 1.2); }
            else if (fx_ < 0.2) { bendSlab(sub(col, vec4f(0.15, f0, 0.6, f0 + fl2 * 0.7)), b, th * (1.0 + 3.0 * y), mm, cs); }
            else if (fx_ < 0.32) { bendSlab(sub(col, vec4f(0.1, 0.04, 0.35, 0.96)), b, th * 2.0, mm, cs); }
            else if (fx_ < 0.4 && thru) { let rq = sub(col, vec4f(0.05, 0.05, 0.95, 0.95)); arr(rq, cs, A_RIB, false, 4u, mm, b, th * 1.5); }
            else if (fx_ < 0.46 && P < 18.0) { let fq = sub(col, vec4f(0.3, f0, 0.7, f0 + fl2 * 0.5)); bendSlab(fq, b, th * 4.0, select(M_STEEL, M_OCHRE, y < 0.08), cs); }
          }
          if (!heavy && fx_ >= 0.46) { FADE = pf; arr(col, hsh(cs, 8u), A_ROW, true, u32(clamp(round(L_ / clamp(P * 0.3, 0.8, 5.0)), 1.0, 16.0)), mm, b, th * 0.6); }
          if (heavy) { if (fx_ >= 0.5) { FADE = pf; arr(inset2(col, vec2f(cw * 0.08, 0.05)), hsh(cs, 8u), A_ROW, true, u32(clamp(round(L_ / clamp(P * 0.4, 1.0, 8.0)), 1.0, 16.0)), mm, b, th * 0.5); } }
          FADE = kept;
        }
      }
      case 1u: { //                                         
        let mw = select(0.1, 0.25, rec == 1u);
        let cq = sub(r, vec4f(mw, 0.0, 1.0 - mw, 1.0)); let cw = cq.z - cq.x;
        for (var j = 0u; j < nsub; j++) { bendSlab(sub(cq, vec4f(f32(j) / f32(nsub), 0, f32(j + 1u) / f32(nsub), 1)), base, th * 0.8, M_DARK, seed); }
        bendSlab(vec4f(r.x, r.y, cq.x, r.w), base, th * 5.0, mat, ls); bendSlab(vec4f(cq.z, r.y, r.z, r.w), base, th * 5.0, mat, ls);
        let pr = clamp(P * 0.08, 0.12, 1.6);
        FADE = pf;
        arr(cq, ls, A_PIPE, false, u32(clamp(floor(cw / (pr * 2.6)), 1.0, 8.0)), M_STEEL, base + th * 0.8, pr);
        arr(cq, ls, A_CLAMP, true, u32(clamp(round(sz.y / (P * 1.2)), 1.0, 60.0)), M_DARK, base, pr * 2.3);
      }
      case 2u, 4u: {
        let mw = select(0.06, 0.2, duty == 2u);
        let cq = sub(r, vec4f(mw, 0.0, 1.0 - mw, 1.0));
        for (var j = 0u; j < nsub; j++) { bendSlab(sub(cq, vec4f(f32(j) / f32(nsub), 0, f32(j + 1u) / f32(nsub), 1)), base, th * 0.8, M_GRATE, seed); }
        bendSlab(sub(r, vec4f(0, 0, mw, 1)), base, th * 5.0, mat, ls); bendSlab(sub(r, vec4f(1.0 - mw, 0, 1, 1)), base, th * 5.0, mat, ls);
        FADE = pf;
        let iq = inset(cq, gap * 4.0);
        if (duty == 4u && (iq.z - iq.x) > maxw * 1.3) { for (var j = 0u; j < 2u; j++) { child(sub(iq, vec4f(f32(j) * 0.5, 0, f32(j) * 0.5 + 0.5, 1)), hsh(seed, j), ROLE_ZONE, mat, 18u, 0u, base + th * 0.8, bud); } }
        else if (duty == 4u) { child(iq, seed, ROLE_ZONE, mat, 18u, 0u, base + th * 0.8, bud); }
        else if (y < 0.4) { arr(iq, ls, A_PIPE, false, 3u, M_BARE, base + th * 0.8, clamp(P * 0.07, 0.12, 1.2)); }
        else { child(iq, seed, ROLE_CLUMP, mat, 0u, 0u, base + th * 0.8, bud * 0.6); }
      }
      default: { //                      
        let segL = P * 3.0;
        if (sz.y > segL * 1.6) { FADE = pf; child(sub(r, vec4f(0, 0, 1, 0.5)), hsh(seed, 1u), ROLE_LANE, mat, sb, C.i.w | 65536u, base, bud); child(sub(r, vec4f(0, 0.5, 1, 1)), hsh(seed, 2u), ROLE_LANE, mat, sb, C.i.w | 65536u, base, bud); return; }
        if (rnd(hsh(ls, epoch), 99u) < 0.4) { FADE = pf; child(r, seed, ROLE_DIV, mat, 1u, 0u, base, bud); return; }
        let cq = inset2(r, vec2f(W * 0.06, 0));
        for (var j = 0u; j < nsub; j++) { bendSlab(sub(cq, vec4f(f32(j) / f32(nsub), 0, f32(j + 1u) / f32(nsub), 1)), base, th * 0.6, M_DARK, seed); }
        bendSlab(vec4f(r.x, r.y, cq.x, r.w), base, th * 7.0, mat, ls); bendSlab(vec4f(cq.z, r.y, r.z, r.w), base, th * 7.0, mat, ls);
        FADE = pf;
        arr(cq, ls, A_RIB, true, u32(clamp(round(sz.y / clamp(P * 0.25, 0.6, 6.0)), 1.0, 60.0)), M_STEEL, base, th * 5.0);
        arr(sub(cq, vec4f(0.1, 0, 0.5, 1)), ls, A_PIPE, false, 2u, M_STEEL, base + th * 0.6, clamp(P * 0.06, 0.1, 1.2));
      }
    }
  }
  case 10u: { //                                                                                
    let P = PITCH;
    if (la > P * 16.0 || (lb > P * 9.0)) {
      let cv = select(alongV, !alongV, lb > P * 9.0 && la < lb * 1.8);
      let f = round((0.3 + 0.4 * rnd(seed, 60u)) * 8.0) / 8.0;
      child(lrect(r, cv, 0, 0, f, 1), hsh(seed, 61u), ROLE_MEGA, mat, 0u, 0u, base, bud);
      child(lrect(r, cv, f, 0, 1, 1), hsh(seed, 62u), ROLE_MEGA, mat, 0u, 0u, base, bud);
      return;
    }
    let x = rnd(seed, 63u); let y = rnd(seed, 64u);
    FADE = pf * fadeFor(lb * 0.5 * ppm);
    let gap = P * (0.15 + 0.35 * y);
    let q = inset(r, gap);
    let lvl = floor(x * 4.0);
    let hh = P * (0.08 + 0.17 * lvl) * select(1.0, 0.6, rec == 1u);
    var mm = mat; if (y > 0.82) { mm = select(2u, 3u, F.mats[mat].col.g < 0.2); if (rec == 2u && y > 0.93) { mm = M_RUST; } }
    if (lvl == 0.0) { slab(inset(r, gap * 0.3), base, P * 0.03, M_DARK, 1.0, seed); FADE = pf; child(inset(r, gap * 0.5), seed, ROLE_DIV, mat, 1u, 0u, base + P * 0.03, bud * 1.4); return; }
    slab(q, base, hh, mm, select(1.0, 0.97, y < 0.4), seed);
    FADE = pf;
    child(inset2(q, (q.zw - q.xy) * 0.02), hsh(seed, 65u), ROLE_FACE, mm, 1u, 0u, base + hh, bud);
  }
  case 8u: { let P = PITCH; //                                  
    if (rec == 4u) { //                                   
      let n = u32(clamp(la / max(P * 0.08, 0.4), 4.0, 2000.0));
      arr(inset2(r, vec2f(0.1)), seed, A_FIN, alongV, n, mat, base, clamp(P * 0.02, 0.1, 0.8));
      let m = u32(clamp(lb / (P * 0.5), 1.0, 12.0));
      arr(r, seed, A_PIPE, !alongV, m, M_BARE, base, P * 0.05);
      return;
    }
    if (rec == 5u) { //      
      let n = u32(clamp(la / 3.4, 1.0, 1000.0));
      arr(inset(r, 0.5), seed, A_GRID, alongV, n, mat, base, 2.6);
      return;
    }
    //                                                    
    let n = u32(clamp(round(lb / (P * 0.5)), 1.0, 200.0));
    child(r, seed, ROLE_STRIP, mat, select(64u, 96u, alongV), n, base, bud);
  }
  case 6u: { //                                                                            
    let av = (sb & 32u) != 0u; let n = C.i.w & 0xffffu; let off = C.i.w >> 16u;
    let deck = (sb & 64u) != 0u;
    if (n > 1u) {
      let k = n / 2u; let f = f32(k) / f32(n);
      child(lrect(r, av, 0, 0, 1, f), seed, ROLE_STRIP, mat, sb, k | (off << 16u), base, bud);
      child(lrect(r, av, 0, f, 1, 1), seed, ROLE_STRIP, mat, sb, (n - k) | ((off + k) << 16u), base, bud);
      return;
    }
    let ss = hsh(seed, off + 100u);
    let A = select(sz.x, sz.y, av); let B = select(sz.y, sz.x, av);
    if (deck) {
      let band = lrect(r, av, 0, 0.0, 1, 0.62);
      child(band, ss, ROLE_ZONE, mat, 1u, 0u, base, bud);
      let wp = lrect(r, av, 0.01, 0.68, 0.99, 0.94);
      arr(wp, ss, A_PORT, av, u32(max(1.0, A / max(B * 0.4, 1.5))), mat, base, 0.12);
      return;
    }
    //                        
    let w = clamp(PITCH * 0.05, 0.1, 1.4);
    var body = r;
    FADE = pf * fadeFor(w * 3.0 * ppm);
    if (off > 0u && FADE > 0.0) {
      let st = lrect(r, av, 0, 0, 1, w / B);
      slab(st, base, w * 1.1, select(mat, M_DARK, rec == 2u), 1.0, ss);
    }
    if (off > 0u) { body = lrect(r, av, 0, w / B, 1, 1); }
    FADE = pf;
    let x = rnd(ss, 1u);
    let chaseP = select(select(0.12, 0.3, rec == 3u), 0.34, rec == 2u);
    if (rec != 7u && rec != 8u && x < chaseP && A > B * 1.5) {
      //                          
      let frac = select(0.4, 0.55, rec == 2u);
      child(lrect(body, av, 0, 0, 1, frac), hsh(ss, 1u), ROLE_ZONE, mat, 2u, 0u, base, bud);
      body = lrect(body, av, 0, frac, 1, 1);
    } else if (rec == 2u && x > 0.7) {
      child(body, ss, ROLE_DIV, mat, 2u, 0u, base, bud); return;
    }
    child(body, hsh(ss, 2u), ROLE_DIV, mat, select(0u, 1u, x > 0.8), 0u, base, bud);
  }
  case 1u: { //                                
    var target_ = PITCH * 1.5;
    if (rec == 2u) { target_ = PITCH * 1.7; }
    if (rec == 8u) { target_ = PITCH; }
    var lim = la;
    if (rec == 4u || rec == 5u || rec == 6u) {
      if (wideOnCurve(r) || la > PITCH * 8.0) {
        let cv = select(alongV, false, wideOnCurve(r));
        child(lrect(r, cv, 0, 0, 0.5, 1), hsh(seed, 1u), ROLE_DIV, mat, sb, 0u, base, bud);
        child(lrect(r, cv, 0.5, 0, 1, 1), hsh(seed, 2u), ROLE_DIV, mat, sb, 0u, base, bud);
        return;
      }
      child(r, seed, ROLE_INNER, mat, 0u, 0u, base, bud); return;
    }
    let mustCurve = FC.rad > 0.0 && sz.x > 0.3 * FC.rad && sz.x > PITCH * 0.5;
    if (lim > target_ * 1.3 || mustCurve) {
      let cv = select(alongV, false, mustCurve && (sz.x > 0.6 * FC.rad || lim <= target_ * 1.3));
      let L1 = select(sz.x, sz.y, cv);
      let cells = max(2.0, round(L1 / (PITCH * 0.75)));
      var k = round(cells * (0.35 + 0.3 * rnd(seed, 3u)));
      k = clamp(k, 1.0, cells - 1.0);
      let f = k / cells;
      child(lrect(r, cv, 0, 0, f, 1), hsh(seed, 1u), ROLE_DIV, mat, sb, 0u, base, bud);
      child(lrect(r, cv, f, 0, 1, 1), hsh(seed, 2u), ROLE_DIV, mat, sb, 0u, base, bud);
      return;
    }
    child(r, seed, ROLE_ZONE, mat, select(0u, 3u, sb == 1u) + select(0u, 4u, sb == 2u), 0u, base, bud);
  }
  case 2u: { //     
    FADE = pf * fadeFor(lb * ppm);
    if (FADE <= 0.0) { return; }
    if (lb < 0.3) { return; }
    let x = rnd(seed, 10u); let y = rnd(seed, 11u);
    var fn_ = 0u; //                                                                                              
    if (sb == 1u) { fn_ = 0u; }
    else if (sb == 2u) { fn_ = 1u; }
    else if (sb >= 10u) { fn_ = sb - 10u; }
    else {
      switch rec {
        case 1u: { let d = select(0.0, 0.35, sb == 3u); let v = x - d;
          if (v > 0.16) { fn_ = 0u; } else if (v > 0.11) { fn_ = 6u; } else if (v > 0.06) { fn_ = 3u; } else if (v > 0.045) { fn_ = 10u; } else if (v > -0.15) { fn_ = 2u; } else { fn_ = 7u; } }
        case 2u: { if (sb == 4u) { fn_ = select(8u, 4u, x < 0.5); }
          else if (x < 0.42) { fn_ = 2u; } else if (x < 0.55) { fn_ = 3u; } else if (x < 0.67) { fn_ = 1u; } else if (x < 0.77) { fn_ = 8u; } else if (x < 0.87) { fn_ = 7u; } else if (x < 0.94) { fn_ = 5u; } else { fn_ = 0u; } }
        case 3u: { let v = x - select(0.0, 0.3, sb == 3u);
          if (v > 0.55) { fn_ = 0u; } else if (v > 0.38) { fn_ = 2u; } else if (v > 0.28) { fn_ = 7u; } else if (v > 0.2) { fn_ = 3u; } else if (v > 0.13) { fn_ = 10u; } else if (v > 0.07) { fn_ = 9u; } else if (v > -0.1) { fn_ = 5u; } else { fn_ = 4u; } }
        case 7u: { if (x < 0.8) { fn_ = 7u; } else if (x < 0.9) { fn_ = 3u; } else { fn_ = 6u; } }
        case 8u: { if (x < 0.55) { fn_ = 5u; } else if (x < 0.8) { fn_ = 1u; } else { fn_ = 2u; } }
        default: { fn_ = 0u; }
      }
    }
    let m = min(lb * 0.05, 0.8);
    let q = inset(r, m);
    let thin = clamp(lb * 0.022, 0.03, 0.8);
    let saved = FADE;
    switch fn_ {
      case 0u: {
        var mm = mat; if (rec == 3u && y < 0.2) { mm = accent(seed, rec); } if (rec == 1u && y < 0.04) { mm = select(2u, mat, F.mats[min(mat, 31u)].col.g < 0.33); }
        let ps = clamp(PITCH * 0.28, 0.8, 5.0);
        let n = u32(clamp(round(lb / ps), 1.0, 16.0));
        var b = base; b = plate(q, base, thin * select(1.0 + floor(y * 3.0), 0.8 + floor(fract(y * 7.0) * 2.0), rec == 1u), mm, seed);
        FADE = saved; arr(q, hsh(seed, 5u), A_ROW, !alongV, n, mm, b, thin * 0.5);
      }
      case 1u: {
        let pr = clamp(PITCH * 0.07, 0.12, 1.2);
        let n = u32(clamp(floor(lb / (pr * 2.3)), 1.0, 8.0));
        plate(q, base, thin * 0.3, M_DARK, seed);
        arr(q, seed, A_PIPE, !alongV, n, select(M_STEEL, M_BARE, y < 0.5), base, pr);
        arr(q, seed, A_CLAMP, alongV, u32(clamp(la / max(lb * 1.2, 3.0), 1.0, 400.0)), M_DARK, base, (lb / f32(n)) * 1.05);
      }
      case 2u: {
        plate(q, base, thin * 0.4, M_GRATE, seed);
        child(q, seed, ROLE_CLUMP, mat, 0u, 0u, base, bud);
      }
      case 3u: {
        let w = lb * 0.07;
        slab(lrect(q, alongV, 0, 0, 1, w / lb), base, thin * 3.0, M_STEEL, 1.0, seed);
        slab(lrect(q, alongV, 0, 1.0 - w / lb, 1, 1), base, thin * 3.0, M_STEEL, 1.0, seed);
        let iq = lrect(q, alongV, 0.02, w / lb, 0.98, 1.0 - w / lb);
        plate(iq, base, thin * 0.4, M_DARK, seed);
        arr(iq, seed, A_SLAT, alongV, u32(clamp(la / clamp(PITCH * 0.06, 0.15, 1.5), 3.0, 200.0)), M_STEEL, base, thin * 2.5);
      }
      case 4u: {
        let n = u32(clamp(round(la / lb), 1.0, 12.0));
        let n2 = select(n, n * 2u, lb > 14.0);
        let dm = select(M_WHITE, M_BARE, y < 0.4);
        if (n2 > n) {
          arr(lrect(q, alongV, 0, 0, 1, 0.5), seed, A_DOME, alongV, n2, dm, base, lb * 0.3);
          arr(lrect(q, alongV, 0, 0.5, 1, 1), hsh(seed, 3u), A_DOME, alongV, n2, dm, base, lb * 0.3);
        } else { arr(q, seed, A_DOME, alongV, n, dm, base, lb * 0.45); }
      }
      case 5u: {
        plate(q, base, thin * 0.4, M_DARK, seed);
        let st = clamp(PITCH * 0.2, 0.6, 5.0);
        arr(q, seed, A_RIB, alongV, u32(clamp(la / st, 2.0, 100.0)), M_STEEL, base, thin * 4.0);
        arr(q, seed, A_RIB, !alongV, u32(clamp(lb / (st * 1.7), 1.0, 60.0)), M_STEEL, base, thin * 2.5);
      }
      case 6u: {
        let b = plate(q, base, thin * 1.5, mat, seed);
        let hq = sub(q, vec4f(0.2, 0.2, 0.8, 0.8));
        slab(hq, b, thin * 1.5, select(M_STEEL, M_OCHRE, y < 0.15), 0.94, seed);
        slab(sub(hq, vec4f(0.15, 0.15, 0.85, 0.85)), b + thin * 1.5, thin * 0.6, mat, 1.0, seed);
        child(sub(q, vec4f(0.02, 0.02, 0.18, 0.98)), hsh(seed, 4u), ROLE_TILE, mat, 0u, 0u, b, thin);
      }
      case 7u: {
        let hh = thin * (3.0 + 5.0 * y);
        let mm = select(mat, M_STEEL, rec == 2u && y > 0.5);
        if (wideOnCurve(q)) { return; }
        slab(q, base, hh, mm, 0.9, seed);
        let tq = sub(q, vec4f(0.08, 0.08, 0.92, 0.92));
        let ps = clamp(PITCH * 0.35, 1.0, 8.0);
        arr(tq, hsh(seed, 5u), A_ROW, !alongV, u32(clamp(round(lb / ps), 1.0, 8.0)), mm, base + hh, thin * 0.6);
      }
      case 8u: {
        let n = u32(clamp(round(la / (lb * 0.4)), 2.0, 8.0));
        arr(q, seed, A_TANK, alongV, n, select(M_FOIL, M_WHITE, y < 0.5), base, bud);
      }
      case 9u: {
        let b = plate(q, base, thin * 3.0, mat, seed);
        arr(lrect(q, alongV, 0.05, 0.38, 0.95, 0.62), seed, A_PORT, alongV, u32(clamp(la / 2.5, 2.0, 80.0)), mat, b, 0.1);
      }
      default: {
        let n = u32(clamp(round(lb / 2.5), 1.0, 12.0));
        arr(q, seed, A_ROW, !alongV, n, select(M_GOLD, M_FOIL, y < 0.5), base, thin * 2.0);
      }
    }
  }
  case 5u: { //                   
    FADE = pf * fadeFor(lb * ppm);
    if (FADE <= 0.0) { return; }
    let stop = PITCH * (0.25 + 0.45 * rnd(seed, 20u));
    if (la > max(stop, 1.5)) {
      let f = 0.3 + 0.4 * rnd(seed, 21u);
      //                                                       
      let pair = rnd(seed, 22u) < 0.3;
      let ff = select(f, 0.5, pair);
      let s2 = hsh(seed, 2u);
      child(lrect(r, alongV, 0, 0, ff, 1), select(hsh(seed, 1u), s2, pair), ROLE_CLUMP, mat, 0u, 0u, base, bud);
      child(lrect(r, alongV, ff, 0, 1, 1), s2, ROLE_CLUMP, mat, 0u, 0u, base, bud);
      return;
    }
    if (rnd(seed, 23u) < 0.15) { return; }
    let mm = accent(seed, select(rec, 2u, rec == 3u));
    let q = inset(r, lb * 0.1);
    if (la > lb * 2.2) { arr(q, seed, A_BOXES, alongV, u32(clamp(round(la / lb), 2.0, 40.0)), mm, base, min(bud, lb * 0.8)); return; }
    let hh = min(bud * 1.3, lb * (0.25 + 0.75 * rnd(seed, 24u)));
    child(q, seed, ROLE_BLOCK, mm, 0u, 0u, base, hh);
  }
  case 7u: { //                              
    FADE = pf * fadeFor(lb * ppm);
    if (FADE <= 0.0) { return; }
    let x = rnd(seed, 30u); let e = hext(r);
    if (x < 0.2 && sb == 0u) {
      let rr = lb * 0.45;
      put(2u, c, vec3f(rr, rr, bud * 0.5), base, mat, 0u, 1.0, seed, 0.0);
      put(2u, c, vec3f(rr * 0.7, rr * 0.7, bud * 0.08), base + bud, M_DARK, 0u, 0.8, seed, 0.0);
      return;
    }
    if (x < 0.35 && sb == 0u) { //                              
      let q = inset2(r, e * 0.25);
      slab(q, base, bud, mat, 1.0, seed);
      arr(r, seed, A_FIN, alongV, u32(clamp(la / max(0.25, lb * 0.12), 3.0, 30.0)), mat, base + 0.0, bud * 0.85);
      return;
    }
    slab(r, base, bud * 0.85, mat, select(1.0, 0.85, x > 0.8), seed);
    let tq = sub(r, vec4f(0.12, 0.12, 0.88, 0.88));
    if (x < 0.6) { slab(tq, base + bud * 0.85, bud * 0.15, select(M_DARK, mat, x < 0.5), 0.9, seed); child(sub(tq, vec4f(0.1, 0.1, 0.9, 0.9)), seed, ROLE_TILE, mat, 0u, 0u, base + bud, bud * 0.05); }
    else { arr(tq, seed, A_SLAT, alongV, u32(clamp(la / max(0.12, lb * 0.1), 3.0, 40.0)), M_DARK, base + bud * 0.85, bud * 0.12); }
  }
  case 4u: { //                               
    let feat = lb * 0.25;
    FADE = pf * fadeFor(feat * ppm);
    if (FADE <= 0.0 || lb < 0.15) { return; }
    let x = rnd(seed, 40u);
    //                                                   
    if (lb > 2.0 && rnd(seed, 43u) < 0.5) {
      FADE = pf; let sp_ = 0.3 + 0.4 * rnd(seed, 45u); let hh_ = clamp(lb * 0.01, 0.015, 0.08);
      let c0 = lrect(r, alongV, 0.0, 0.0, sp_, 1.0); let c1 = lrect(r, alongV, sp_, 0.0, 1.0, 1.0);
      if (rnd(seed, 46u) < 0.5) { child(inset(lrect(r, alongV, 0, 0, 0.5, 0.5 + 0.5 * step(0.5, rnd(seed, 47u))), 0.02), hsh(seed, 44u), ROLE_TILE, mat, 0u, 0u, base, hh_); child(inset(lrect(r, alongV, 0.5, 0, 1, 1), 0.02), hsh(seed, 48u), ROLE_TILE, mat, 0u, 0u, base, hh_); }
      else { plate(inset(c0, lb * 0.08), base, hh_, mat, hsh(seed, 49u)); child(inset(c0, lb * 0.08), hsh(seed, 44u), ROLE_TILE, mat, 0u, 0u, base + hh_, hh_); child(c1, hsh(seed, 48u), ROLE_TILE, mat, 0u, 0u, base, hh_); }
      return;
    }
    let bs = clamp(lb * 0.06, 0.02, 0.12);
    //                                       
    let nb = u32(clamp(la / (bs * 5.0), 2.0, 400.0));
    let edge = bs * 1.5 / lb;
    let q = inset(r, bs);
    if (rnd(seed, 41u) < 0.6) {
      arr(lrect(q, alongV, 0, 0, 1, edge), seed, A_BOLT, alongV, nb, M_STEEL, base, bs);
      arr(lrect(q, alongV, 0, 1.0 - edge, 1, 1), seed, A_BOLT, alongV, nb, M_STEEL, base, bs);
    }
    let iq = inset(r, bs * 3.5);
    if (x < 0.15) {
      let hq = lrect(iq, alongV, 0.1, 0.15, 0.1 + 0.7 * lb / la, 0.85);
      slab(hq, base, bs * 0.6, select(mat, M_STEEL, x < 0.05), 0.95, seed);
      slab(sub(hq, vec4f(0.3, 0.45, 0.7, 0.55)), base + bs * 0.6, bs * 0.6, M_DARK, 1.0, seed);
    } else if (x < 0.3) {
      arr(lrect(iq, alongV, 0.05, 0.1, 0.95, 0.9), seed, A_RIB, !alongV, 3u, mat, base, bs * 0.7);
    } else if (x < 0.38) {
      arr(lrect(iq, alongV, 0.55, 0.2, 0.9, 0.8), seed, A_SLAT, alongV, 8u, M_DARK, base, bs * 0.6);
    } else if (x < 0.5 && lb > 1.2) {
      arr(iq, seed, A_ROW, !alongV, 2u, mat, base, bs * 0.3);
    }
  }
  case 3u: { //    
    let kind = sb & 31u; let av = (sb & 32u) != 0u;
    let A = select(sz.x, sz.y, av); let B = select(sz.y, sz.x, av);
    let el = A / f32(max(C.i.w & 0xfffu, 1u));
    var feat = min(el, max(B, el * 0.5));
    if (kind == A_CLAMP) { feat = el * 0.25; }
    if (kind == A_PIPE) { feat = min(el, bud * 3.0); }
    if (kind == A_ROW || kind == A_GRID) { feat = el; }
    if (kind == A_RINGSEG) { feat = bud * 2.0; }
    FADE = pf * fadeFor(feat * ppm);
    if (FADE <= 0.0) { return; }
    let n = C.i.w & 0xfffu; let off = C.i.w >> 12u;
    if (n > 4u) {
      FADE = pf;
      for (var j = 0u; j < 4u; j++) {
        let k0 = (n * j) / 4u; let k1 = (n * (j + 1u)) / 4u;
        child(lrect(r, av, f32(k0) / f32(n), 0, f32(k1) / f32(n), 1), seed, ROLE_ARR, mat, sb, (k1 - k0) | ((off + k0) << 12u), base, bud);
      }
      return;
    }
    for (var k = 0u; k < min(n, 4u); k++) {
      let q = lrect(r, av, f32(k) / f32(n), 0, f32(k + 1u) / f32(n), 1);
      elem(kind, av, q, seed, hsh(seed, off + k + 7u), mat, base, bud, off + k);
    }
  }
  default: {}
  }
}

@compute @workgroup_size(64) fn expand(@builtin(global_invocation_id) gid: vec3u) {
  let ci = gid.x + gid.y * 65535u * 64u;
  if (ci >= min(atomicLoad(&cnt[4u + L.level]), MAXC)) { return; }
  var C = cin[ci];
  REF = C.i.x; R = xf(roots[REF >> 4u]);
  FC = faceOf(R, REF & 15u); BEND = false; CH.on = false;
  if ((R.info & (1u << 28u)) != 0u) { CH = chainOf(roots[R.seed], roots[R.seed + 1u]); R.seed = CH.seed; }
  SN = 0u;
  let last = L.level + 1u >= ${LEVELS}u; let lim_ = select(24u, 48u, last);
  for (var it = 0u; it < lim_; it++) {
    //                                                                        
    HOLD = select(select(0u, 1u, L.level >= 2u), 2u, L.level >= 5u);
    if (it >= 6u) { HOLD = 0u; }
    if (L.level + 1u >= ${LEVELS}u) { HOLD = 6u; }
    evalCell(C);
    if (SN == 0u) { break; }
    SN -= 1u; C = STK[SN];
    if (it == lim_ - 1u && L.level + 1u < ${LEVELS}u) { STK[SN] = C; SN += 1u; }
  }
  if (L.level + 1u < ${LEVELS}u) { for (var k = 0u; k < min(SN, 6u); k++) { let n = atomicAdd(&cnt[5u + L.level], 1u); if (n < MAXC) { cout[n] = STK[k]; } } }
}
`;
