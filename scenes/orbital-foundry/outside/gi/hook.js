export const GI_CREW_ON = true;
export const GI_UNITS = { irr: 1, rad: 1, sun: 1 };
export const GI_ENV_SCALE = { rad: 1, irr: 1 };
export const GI_RAD_SKY = true;
export const GI_RAD_MOVERS = false;
export const GI_FRAME_BY_CREW = true;
export const GI_BOUNCE = 0.7;

export const GI_ENV_WGSL = /* wgsl */ `
//                                                                                                   
//                                                             
const GIA_C = 63;
fn giAOct(n: vec3f) -> vec2f {
  var e = n.xy / max(abs(n.x) + abs(n.y) + abs(n.z), 1e-6);
  if (n.z < 0.0) { e = (1.0 - abs(e.yx)) * select(vec2f(-1), vec2f(1), e >= vec2f(0)); }
  return clamp((e * 0.5 + 0.5) * 10.0, vec2f(0), vec2f(9.999));
}
fn giAU(v: f32) -> vec2f { let u = u32(v); let q = vec2f(f32(u & 4095u), f32(u >> 12u)) / 4095.0; return q * q; }
fn giAE(k: i32, j: i32) -> vec4f {
  let r = giData[k + (j >> 1u)]; let p = select(r.xy, r.zw, (j & 1) == 1);
  return vec4f(giAU(p.x), giAU(p.y)) * vec4f(4.0, 4.0, 4.0, 1.0);
}
fn giAGrid(k: i32, n: vec3f) -> vec4f {
  let e = giAOct(n); let ei = vec2i(e); let et = e - floor(e); let j = ei.y * 11 + ei.x;
  return mix(mix(giAE(k, j), giAE(k, j + 1), et.x), mix(giAE(k, j + 11), giAE(k, j + 12), et.x), et.y);
}
fn giAAt(v: i32, p: vec3f) -> i32 {
  let A = giData[11 + v * 2]; let B = giData[12 + v * 2]; let dim = vec3i(B.xyz);
  let c = clamp(vec3i(floor((p - A.xyz) * A.w)), vec3i(0), dim - 1);
  return i32(B.w) + ((c.z * dim.y + c.y) * dim.x + c.x) * GIA_C;
}
//                                                                              
fn giACell(v: i32, p: vec3f) -> i32 { return 0; }
fn giAVol(v: i32, p: vec3f, n: vec3f) -> vec4f {
  let A = giData[11 + v * 2]; let B = giData[12 + v * 2]; let dim = vec3i(B.xyz);
  let f = clamp((p - A.xyz) * A.w - 0.5, vec3f(0), B.xyz - 1.001); let c = vec3i(f); let t = f - floor(f);
  let e = giAOct(n); let ei = vec2i(e); let et = e - floor(e); let j = ei.y * 11 + ei.x;
  let base = i32(B.w) + ((c.z * dim.y + c.y) * dim.x + c.x) * GIA_C; let sy = dim.x * GIA_C; let sz = dim.x * dim.y * GIA_C;
  var acc = vec4f(0);
  for (var i = 0; i < 8; i++) {
    let o = vec3i(i & 1, (i >> 1u) & 1, i >> 2u); let tw = select(1.0 - t, t, o == vec3i(1));
    let k = base + o.x * GIA_C + o.y * sy + o.z * sz;
    acc += mix(mix(giAE(k, j), giAE(k, j + 1), et.x), mix(giAE(k, j + 11), giAE(k, j + 12), et.x), et.y) * (tw.x * tw.y * tw.z);
  }
  return acc;
}
fn giAIn(p: vec3f) -> f32 {
  let A = giData[11]; let B = giData[12]; let f = (p - A.xyz) * A.w; let e = min(f, B.xyz - f);
  return saturate(min(e.x, min(e.y, e.z)) * 0.5);
}
fn giAField(p: vec3f, n: vec3f) -> vec4f {
  let k = giAIn(p);
  if (k >= 1.0) { return giAVol(0, p, n); }
  let o = giAVol(1, p, n); if (k <= 0.0) { return o; }
  return mix(o, giAVol(0, p, n), k);
}
fn giAHash(k: u32) -> u32 { var h = k * 0x9E3779B1u; h ^= h >> 15u; h *= 0x85EBCA77u; h ^= h >> 13u; return h; }
//                                                       
fn giAFind(c: vec3i, tag: u32) -> i32 {
  if (any(c < vec3i(0)) || any(c > vec3i(255))) { return -1; }
  let lo = f32(c.x | (c.y << 8u)); let hi = f32(u32(c.z) | (tag << 8u)) + 1.0;
  let T = giData[10]; let mask = u32(T.y); let st = i32(T.x);
  var h = giAHash(u32(c.x) | (u32(c.y) << 8u) | (u32(c.z) << 16u) | (tag << 24u)) & mask;
  for (var i = 0; i < 12; i++) {
    let k = st + i32(h); let a = giData[k].zw;
    if (a.y == 0.0) { return -1; }
    if (a.x == lo && a.y == hi) { return k; }
    h = (h + 1u) & mask;
  }
  return -1;
}
struct GiA { e: vec3f, open: f32, w: f32 }
fn giASurf(p: vec3f, n: vec3f, l: i32, full: bool) -> GiA {
  var o: GiA; o.e = vec3f(0); o.open = 0.0; o.w = 0.0;
  let L = giData[3 + l]; let f = p * L.w - L.xyz - 0.5; let an = abs(n);
  var ax = 2; if (an.x > an.y && an.x > an.z) { ax = 0; } else if (an.y > an.z) { ax = 1; }
  let tag = u32(ax * 2 + select(1, 0, n[ax] >= 0.0)) | (u32(l) << 3u);
  var c = vec3i(floor(f)); var t = f - floor(f);
  let cnt = select(4, 8, full);
  if (!full) { c[ax] = i32(floor(f[ax] + 0.5)); t[ax] = 0.0; }
  let u = (ax + 1) % 3; let v = (ax + 2) % 3;
  for (var pass_ = 0; pass_ < 2; pass_++) {
    for (var i = 0; i < cnt; i++) {
      var q = c; var w: f32;
      if (full) { let d = vec3i(i & 1, (i >> 1u) & 1, i >> 2u); let tw = select(1.0 - t, t, d == vec3i(1)); q += d; w = tw.x * tw.y * tw.z + 0.02; }
      else { let a = i & 1; let b = i >> 1u; q[u] += a; q[v] += b; w = select(1.0 - t[u], t[u], a == 1) * select(1.0 - t[v], t[v], b == 1) + 0.02; }
      let k = giAFind(q, tag); if (k < 0) { continue; }
      let e = giData[k]; let g = vec4f(giAU(e.x), giAU(e.y));
      o.e += g.rgb * (4.0 * w); o.open += g.w * w; o.w += w;
    }
    if (full || o.w > 0.3) { break; }
    c[ax] += select(-1, 1, fract(f[ax]) < 0.5);
  }
  if (o.w > 0.0) { let iw = 1.0 / o.w; o.e *= iw; o.open *= iw; }
  return o;
}
fn giALevel(p: vec3f) -> i32 {
  if (all(p >= giData[6].xyz) && all(p < giData[7].xyz)) { return 0; }
  if (all(p >= giData[8].xyz) && all(p < giData[9].xyz)) { return 1; }
  return 2;
}
fn giAStatic(p: vec3f, n: vec3f, full: bool) -> GiA {
  let l = giALevel(p); var s = giASurf(p, n, l, full);
  if (s.w <= 0.0 && l < 2) { s = giASurf(p, n, l + 1, full); }
  if (s.w <= 0.0) { let f = giAField(p + n * 0.15, n); s.e = f.rgb; s.open = f.w; }
  return s;
}
//                                                                                                                
fn giIrr(p: vec3f, n: vec3f) -> vec3f {
  let l = giALevel(p);
  if (l < 2) { let s = giASurf(p, n, l, false); if (s.w > 0.0) { return s.e; } }
  return giAField(p, n).rgb;
}
//                                         
fn giRad(p: vec3f, d: vec3f) -> vec3f {
  //                                                       
  let e = giAField(p, d).rgb; let b = giAField(p, -d).rgb;
  return max(e * 1.6 - (e + b) * 0.3, vec3f(0));
}
//                                                         
fn giOpen(p: vec3f, n: vec3f) -> f32 {
  let l = giALevel(p);
  if (l < 2) { let s = giASurf(p, n, l, false); if (s.w > 0.0) { return s.open; } }
  return giAField(p, n).w;
}
`;
export const GI_SUN_WGSL = /* wgsl */ `
fn giSunDir() -> vec3f { return giData[1].xyz; }
fn giSunW() -> vec3f { return vec3f(giData[1].w); }
//                                                  
fn giBounceW(p: vec3f) -> f32 { return giData[50].w; }
fn giSunVis(p: vec3f) -> f32 { return giData[giAAt(select(1, 0, giAIn(p) > 0.0), p) + 61].w; }
`;
export const GI_CREW_WGSL_BASE = /* wgsl */ `
fn giCrew(p: vec3f, n: vec3f, ind: vec3f, mover: f32) -> vec3f { return ind; }
fn giCrewVis(p: vec3f, d: vec3f, width: f32) -> vec4f { return vec4f(0); }
`;
export { GI_CREW_WGSL } from './crew/hook.js';
export const GI_STEEL_CALLS_CREW = true;
