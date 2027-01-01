import { LS, LS_READ } from './live.js';
export const G = {
  RN: 768,
  RM: 1024,
  RC: 0.05,
  CELL: 2.0,
  REACH: 2.0,
  VN: 384,
  VM: 512,
  VY: 4,
  VH: [0.06, 0.2, 0.5, 1.1],
  FN: 256,
  FSIZE: 4.4,
  FREACH: 1.6,
  BX: 16,
  BY: 10,
  BZ: 16,
  BS: 0.1,
  BR: 32,
  SC: 0.012,
  MAXC: 48,
};
const f = (v) => (+v).toFixed(5);

export const HEAD = /* wgsl */ `
struct U {
  sun: vec4f,     // xyz toward the sun, w sun reaching the fox
  fox: vec4f,     // bound sphere
  fg: vec4f,      // fox window origin xz, size, cell
  bx: vec4f,      // body box origin, spacing
  rl: vec4f,      // cache origin xz, 1/size
  df: vec4f,      // deformation field origin xz, 1/size
  nh: vec4f,      // near height field centre xz, 1/size, capsule count
  sn: vec4f,      // moved snow origin xz, cell, count of wood capsules
  sw: vec4f,      // x whole map, y pass, z receivers per side, w rays
  q: vec4f,       // x body rays per lane, y snow slices, z snow steps, w coat albedo (lum)
  alb: vec4f,     // snow, bark, log, brush albedo
  sky0: vec4f,    // sky radiance: mean, and lean along xyz
  fine: vec4f,    // region of the fine probe grid: origin xz, size, radius of its mean
  sky2: vec4f,    // x radius of the mean elsewhere, y flat incidence, z radius of the mean for wood, w share of the fitted sky
  key: vec4f,     // xyz toward the broad key above the sun, w its angular radius
  ln: vec4f,      // live sun, near window: origin xz, size, cell
  lw: vec4f,      // the same, wide window
  sw4: vec4f,     // sky the probes were traced under: even, overhead, horizon, key
  sk: vec4f,      // xyz toward that key, w its spread
  caps: array<vec4f, ${G.MAXC * 3}>,   // a+r, b+albedo, (depth of the outer coat, 0, 0, 0)
  spoil: vec4f,   // centre xz and radius of the ground where heaped spoil is shaded as open snow, w share
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var smp: sampler;
const PI = 3.14159265;
fn hu(x: u32) -> f32 { var v = x; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return f32(v & 0xffffffu) / 16777216.0; }
fn rlUV(p: vec2f) -> vec2f { return (p - u.rl.xy) * u.rl.zw; }
fn dfUV(p: vec2f) -> vec2f { return (p - u.df.xy) * u.df.zw; }
fn inUV(q: vec2f) -> bool { return all(q > vec2f(0.0)) && all(q < vec2f(1.0)); }
fn basis(n: vec3f) -> mat3x3f {
  let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a;
  return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n);
}
fn fibH(i: u32, n: u32, rot: f32) -> vec3f { let q = (f32(i) + 0.5) / f32(n); let r = sqrt(q); let a = f32(i) * 2.399963 + rot; return vec3f(r * cos(a), r * sin(a), sqrt(1.0 - q)); }
fn fibS(i: u32, n: u32, rot: f32) -> vec3f { let y = 1.0 - 2.0 * (f32(i) + 0.5) / f32(n); let r = sqrt(max(1.0 - y * y, 0.0)); let a = f32(i) * 2.399963 + rot; return vec3f(r * cos(a), y, r * sin(a)); }
// radiance of the sky the scene is lit by, recovered from its irradiance
fn skyRig(d: vec3f) -> f32 {
  let e = vec3f(d.x, max(d.y, 0.02), d.z);
  return max(u.sky0.x + dot(u.sky0.yzw, e), 0.1);
}
fn skyL(d: vec3f) -> f32 {
  let rig = skyRig(d);
  // the sky fitted to this film: one third even, two thirds heavier toward the horizon
  let fit = 0.3333 + 0.6667 * 2.2049 * (0.3 + 2.0 * exp(-max(d.y, 0.0) / 0.2));
  return mix(rig, fit, u.sky2.w);
}
// mean of skyL over the elevations e0..e1
fn skyBand(dir: vec2f, e0: f32, e1: f32) -> f32 {
  var s = 0.0;
  for (var i = 0; i < 3; i++) { let e = mix(e0, e1, (f32(i) + 0.5) / 3.0); s += skyL(vec3f(dir.x * cos(e), sin(e), dir.y * cos(e))); }
  return s / 3.0;
}
// direct sun on snow against open flat snow, with the response the ground is shaded with
fn snowInc(c: f32) -> f32 {
  let w = (0.6 * max(c, 0.0) + 0.4 * max((c + 0.3) / 1.3, 0.0) * smoothstep(-0.03, 0.08, c)) / u.sky2.y;
  if (w <= 1.15) { return w; }
  return 1.15 * exp2(1.8 * tanh(log2(w / 1.15) / 1.8));
}
// direct sun on any other surface, in the same unit
fn hardInc(c: f32) -> f32 { return max(c, 0.0) / u.sky2.y; }
fn capHit(o: vec3f, d: vec3f, a: vec3f, b: vec3f, r: f32) -> f32 {
  let ba = b - a; let oa = o - a;
  let baba = max(dot(ba, ba), 1e-8); let bard = dot(ba, d); let baoa = dot(ba, oa); let rdoa = dot(d, oa); let oaoa = dot(oa, oa);
  let A = baba - bard * bard; var B = baba * rdoa - baoa * bard; var C = baba * oaoa - baoa * baoa - r * r * baba;
  var h = B * B - A * C;
  if (h >= 0.0) {
    let t = (-B - sqrt(h)) / max(A, 1e-9); let y = baoa + t * bard;
    if (y > 0.0 && y < baba) { return t; }
    let oc = select(o - b, oa, y <= 0.0);
    B = dot(d, oc); C = dot(oc, oc) - r * r; h = B * B - C;
    if (h > 0.0) { return -B - sqrt(h); }
  }
  return -1.0;
}
fn segNear(p: vec3f, a: vec3f, b: vec3f) -> vec3f { let ab = b - a; return a + ab * saturate(dot(p - a, ab) / max(dot(ab, ab), 1e-8)); }
// Projected solid angle / pi of the band of elevations e0..e1 in one azimuth slice of width dphi,
// for a normal whose components in the slice are a (along) and b (up).
fn bandI(e: f32, a: f32, b: f32) -> f32 { let s = sin(e); return a * (0.5 * e + 0.25 * sin(2.0 * e)) + b * 0.5 * s * s; }
fn band(e0: f32, e1: f32, a: f32, b: f32) -> f32 {
  // the cosine turns negative below atan2(-a, b)
  let lo = atan2(-a, b); let x0 = max(e0, lo); let x1 = min(e1, lo + PI);
  if (x1 <= x0) { return 0.0; }
  return max(bandI(x1, a, b) - bandI(x0, a, b), 0.0);
}
fn nOf(g: vec2f) -> vec3f { return normalize(vec3f(-g.x, 1.0, -g.y)); }
`;

export const BAKE = /* wgsl */ `
@group(0) @binding(2) var nearH: texture_2d<f32>;
@group(0) @binding(3) var src: texture_2d<f32>;      // r composed sun, g brush height, b brush extinction, a host sky term
@group(0) @binding(4) var<storage, read> wood: array<vec4f>;   // a+r, b+kind (0 bark, 1 log, 2 tangle)
@group(0) @binding(5) var<storage, read> grid: array<u32>;
const GX = ${Math.ceil((G.RN * G.RC) / G.CELL)}u; const GZ = ${Math.ceil((G.RM * G.RC) / G.CELL)}u;
fn baseH(p: vec2f) -> f32 { return textureSampleLevel(nearH, smp, (p - u.nh.xy) * u.nh.z + 0.5, 0.0).r; }
fn grad(q: vec2f, e: f32) -> vec2f { return vec2f(baseH(q + vec2f(e, 0.0)) - baseH(q - vec2f(e, 0.0)), baseH(q + vec2f(0.0, e)) - baseH(q - vec2f(0.0, e))) / (2.0 * e); }
fn srcAt(p: vec2f) -> vec4f { return textureSampleLevel(src, smp, rlUV(p), 0.0); }
fn cellOf(p: vec2f) -> vec2u {
  let c = clamp(vec2i(floor((p - u.rl.xy) / ${f(G.CELL)})), vec2i(0), vec2i(i32(GX) - 1, i32(GZ) - 1));
  let k = u32(c.y) * GX + u32(c.x); return vec2u(grid[k], grid[k + 1u]);
}
fn capId(i: u32) -> u32 { return grid[GX * GZ + 1u + i]; }
struct WH { t: f32, n: vec3f, alb: f32, keep: f32 };
fn woodHit(o: vec3f, d: vec3f, tmax: f32, cl: vec2u) -> WH {
  var h = WH(tmax, vec3f(0.0, 1.0, 0.0), 0.0, 1.0);
  for (var i = cl.x; i < cl.y; i++) {
    let id = capId(i); let A = wood[id * 2u]; let B = wood[id * 2u + 1u];
    let t = capHit(o, d, A.xyz, B.xyz, A.w);
    if (t > 0.0 && t < h.t) {
      if (B.w > 1.5) { h.keep *= 0.7; continue; }
      let p = o + d * t; h.t = t; h.n = normalize(p - segNear(p, A.xyz, B.xyz)); h.alb = select(u.alb.y, u.alb.z, B.w > 0.5);
    }
  }
  return h;
}
fn woodGap(o: vec3f, cl: vec2u) -> f32 {
  var g = 9.0;
  for (var i = cl.x; i < cl.y; i++) { let id = capId(i); let A = wood[id * 2u]; g = min(g, distance(o, segNear(o, A.xyz, wood[id * 2u + 1u].xyz)) - A.w); }
  return g;
}
fn woodVis(o: vec3f, cl: vec2u) -> f32 { let h = woodHit(o, u.sun.xyz, 3.0, cl); return select(h.keep, 0.0, h.alb > 0.0); }
`;

export const BAKE_SUN = /* wgsl */ `
@group(0) @binding(6) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let xz = u.rl.xy + (vec2f(g.xy) + 0.5) * ${f(G.RC)};
  let h0 = baseH(xz); let gr = grad(xz, 0.06); let n = nOf(gr);
  let hl = length(u.sun.xz); let lh = u.sun.xz / hl; let rise = u.sun.y / hl;
  var vis = 1.0; var r = 0.06;
  for (var j = 0; j < 24; j++) { let dz = baseH(xz + lh * r) - (h0 + 0.004 + r * rise); vis = min(vis, saturate(0.5 - dz / (r * 0.03 + 0.006))); r *= 1.2; }
  let cl = cellOf(xz);
  if (cl.y > cl.x) { vis *= woodVis(vec3f(xz.x, h0 + 0.03, xz.y), cl); }
  textureStore(dst, g.xy, vec4f(srcAt(xz).r * vis * snowInc(dot(n, u.sun.xyz)), gr, h0));
}`;

export const BAKE_GROUND = /* wgsl */ `
@group(0) @binding(6) var sunT: texture_2d<f32>;
@group(0) @binding(7) var o0: texture_storage_2d<rgba16float, write>;
@group(0) @binding(8) var o1: texture_storage_2d<rgba16float, write>;
fn sunAt(p: vec2f) -> vec4f { return textureSampleLevel(sunT, smp, rlUV(p), 0.0); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let xz = u.rl.xy + (vec2f(g.xy) + 0.5) * ${f(G.RC)};
  let s0 = textureLoad(sunT, g.xy, 0); let h0 = s0.w; let n = nOf(s0.yz);
  let N = 16;
  var sky = 0.0; var bo = 0.0; var open = 0.0; var refS = 0.0; var hid = 0.0; var ret = 0.0; var tau = 0.0; var tot = 0.0;
  let alb = u.alb.x;
  for (var i = 0; i < N; i++) {
    let an = (f32(i) + 0.5) / f32(N) * 2.0 * PI; let dir = vec2f(cos(an), sin(an));
    let a = dot(n.xz, dir); let b = n.y;
    var hz = atan2(-a, b); let hz0 = hz;
    var r = 0.06; var rp = 0.0; var tr = 1.0; var br = 0.0;
    for (var j = 0; j < 14; j++) {
      let q = xz + dir * r; let sq = sunAt(q); let dh = sq.w - h0; let e = atan2(dh, r);
      let m = srcAt(q);
      if (m.b > 0.0) {
        // brush standing in this slice, over the elevations its top covers
        let top = atan2(dh + m.g, r);
        let w = band(max(hz, e), max(top, max(hz, e)), a, b);
        br += w * tr * (1.0 - exp(-m.b * (r - rp))); tr *= exp(-m.b * (r - rp));
      }
      if (e > hz) {
        let w = band(hz, e, a, b);
        bo += w * alb * sq.x; hid += w;
        // the facing slope is itself lit by about the open sky
        ret += w * alb * (0.5 + 0.5 * inverseSqrt(1.0 + dot(sq.yz, sq.yz)));
        hz = e;
      }
      rp = r; r *= 1.27;
    }
    // sky above the horizon, in four bands
    for (var k = 0; k < 4; k++) {
      let e0 = mix(hz, 1.5708, f32(k) / 4.0); let e1 = mix(hz, 1.5708, f32(k + 1) / 4.0);
      let w = band(e0, e1, a, b); sky += w * skyBand(dir, e0, e1); open += w;
      let f0 = mix(hz0, 1.5708, f32(k) / 4.0); let f1 = mix(hz0, 1.5708, f32(k + 1) / 4.0);
      let w2 = band(f0, f1, a, b); refS += w2 * skyBand(dir, f0, f1); tot += w2;
    }
    tau += br;
  }
  let inv = 1.0 / max(tot, 1e-4);
  let F = hid * inv;
  // later bounces between the slopes
  let tail = 1.0 / (1.0 - alb * F);
  let drift = (sky * inv + ret * inv * tail * (1.0 - F)) / max(refS * inv, 1e-3);
  let dbo = bo * inv * tail;
  // wood
  var keep = 1.0 - saturate(tau * inv) * (1.0 - u.alb.w * 0.6); var wbo = 0.0; var wcast = 0.0; var wocc = 0.0; var seam = 0.0;
  let cl = cellOf(xz); var o = vec3f(xz.x, h0 + 0.02, xz.y);
  if (cl.y > cl.x && woodGap(o, cl) < ${f(G.REACH)}) {
    // closeness to the seam where solid wood enters the snow, all around it
    for (var i = cl.x; i < cl.y; i++) {
      let id = capId(i); let A = wood[id * 2u]; let Bw = wood[id * 2u + 1u];
      if (Bw.w < 1.5) { seam = max(seam, exp(-max(distance(o, segNear(o, A.xyz, Bw.xyz)) - A.w, 0.0) / (0.08 + 0.6 * min(A.w, 0.35)))); }
    }
    // a receiver buried in wood moves out to the seam, so filtering never pulls open sky in at the foot
    for (var i = cl.x; i < cl.y; i++) {
      let id = capId(i); let A = wood[id * 2u]; let Bw = wood[id * 2u + 1u];
      let w = o - segNear(o, A.xyz, Bw.xyz); let l = length(w);
      if (Bw.w < 1.5 && l < A.w + 0.01) {
        let hz2 = vec2f(w.x, w.z); let hl = length(hz2);
        let dir = select(vec2f(1.0, 0.0), hz2 / max(hl, 1e-4), hl > 1e-3);
        let need = sqrt(max((A.w + 0.015) * (A.w + 0.015) - w.y * w.y, 0.0));
        o += vec3f(dir.x, 0.0, dir.y) * max(need - hl, 0.0);
      }
    }
    let B = basis(n);
    var all_ = 0.0; var got = 0.0; let R = 128u; var occ = 0.0;
    let rot = hu(g.x * 7919u + g.y * 104729u) * 6.283;
    for (var i = 0u; i < R; i++) {
      let d = B * fibH(i, R, rot); let L = skyL(d); all_ += L;
      let h = woodHit(o, d, ${f(G.REACH)}, cl);
      // what lies past the reach belongs to the broad light
      let fade = 1.0 - smoothstep(${f(G.REACH * 0.5)}, ${f(G.REACH)}, h.t);
      if (h.alb > 0.0) {
        let p = o + d * h.t + h.n * 0.02;
        // light on the bark: half sky, half off the snow around, less near the seam
        let up = 0.5 + 0.5 * h.n.y;
        let lit = h.alb * (up * 0.8 + (1.0 - up) * alb * 0.6);
        got += mix(L, lit, fade);
        occ += 1.0 - smoothstep(0.3, 1.2, h.t);
        let c = dot(h.n, u.sun.xyz);
        if (c > 0.0) { wbo += fade * h.alb * hardInc(c) * srcAt(p.xz).r * woodVis(p, cl); }
        wbo += fade * h.alb * (1.0 - up) * alb * sunAt(p.xz + h.n.xz * 0.4).x * 0.6;
      } else { got += L * mix(1.0, 0.5, 1.0 - h.keep); }
    }
    keep *= got / max(all_, 1e-4); wbo /= f32(R); wocc = occ / f32(R);
    // the broad key above the sun, traced over its wide disc
    let KB = basis(u.key.xyz); let om = 1.0 - cos(atan(u.key.w * 1.5));
    for (var i = 0u; i < 48u; i++) {
      let ct = 1.0 - (f32(i) + 0.5) / 48.0 * om; let st = sqrt(max(1.0 - ct * ct, 0.0)); let an = f32(i) * 2.399963 + rot;
      let h = woodHit(o, KB * vec3f(st * cos(an), st * sin(an), ct), 1.6, cl);
      if (h.alb > 0.0) { wcast += (1.0 - smoothstep(0.4, 1.6, h.t)) / 48.0; }
    }
  }
  textureStore(o0, g.xy, vec4f(drift, dbo, keep, wbo));
  textureStore(o1, g.xy, vec4f(wocc, wcast, seam, 0.0));
}`;

export const BAKE_MEAN = /* wgsl */ `
@group(0) @binding(2) var a: texture_2d<f32>;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let dim = vec2f(textureDimensions(dst)); let uv = (vec2f(g.xy) + 0.5) / dim;
  var acc = vec4f(0.0); var ws = 0.0;
  let xz = u.rl.xy + uv / u.rl.zw; let q = (xz - u.fine.xy) / max(u.fine.z, 1e-3);
  let inF = select(0.0, smoothstep(0.0, 0.1, min(min(q.x, q.y), min(1.0 - q.x, 1.0 - q.y))), u.fine.z > 0.0);
  let sig = vec2f(mix(u.sky2.x, u.fine.w, inF), mix(u.sky2.z, u.sky2.z * 0.75, inF));
  for (var i = 0; i < 64; i++) {
    let r = sqrt((f32(i) + 0.5) / 64.0) * 2.0; let an = f32(i) * 2.399963; let w = exp(-r * r / 2.0); let d = vec2f(cos(an), sin(an)) * r * u.rl.zw;
    acc += vec4f(textureSampleLevel(a, smp, uv + d * sig.x, 0.0).xy, textureSampleLevel(a, smp, uv + d * sig.y, 0.0).zw) * w; ws += w;
  }
  textureStore(dst, g.xy, acc / ws);
}`;

export const BAKE_OUT = /* wgsl */ `
@group(0) @binding(2) var a: texture_2d<f32>;
@group(0) @binding(3) var mean: texture_2d<f32>;
@group(0) @binding(4) var sunT: texture_2d<f32>;
@group(0) @binding(5) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var a1: texture_2d<f32>;
@group(0) @binding(7) var dst1: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy); let lim = vec2i(${G.RN - 1}, ${G.RM - 1});
  var acc = vec4f(0.0); var acc1 = vec3f(0.0); var ws = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let w = f32((3 - 2 * abs(i)) * (3 - 2 * abs(j))); let q = clamp(c + vec2i(i, j), vec2i(0), lim); acc += textureLoad(a, q, 0) * w; acc1 += textureLoad(a1, q, 0).xyz * w; ws += w; } }
  acc /= ws; acc1 /= ws;
  let uv = (vec2f(g.xy) + 0.5) / vec2f(${G.RN}.0, ${G.RM}.0);
  let m = textureSampleLevel(mean, smp, uv, 0.0);
  let s = textureLoad(sunT, c, 0);
  let e = min(min(uv.x, 1.0 - uv.x) / u.rl.z, min(uv.y, 1.0 - uv.y) / u.rl.w); let edge = smoothstep(0.0, 3.0, e);
  // contact at wood only takes light; the probes hold about half of its mean over a few metres
  let k = clamp(acc.x / max(m.x, 0.2), 0.5, 1.3);
  let kw = clamp(min(acc.z / max(mix(1.0, m.z, 0.5), 0.3), 1.0), 0.2, 1.0);
  // the probes hold little of the bounce between drifts and most of the bounce off bark
  let b = max(acc.y - 0.5 * m.y, 0.0) + 0.5 * max(acc.w - m.w, 0.0);
  textureStore(dst1, c, vec4f((1.0 - kw) * edge, acc1 * edge));
  textureStore(dst, c, vec4f(mix(1.0, k, edge), b * edge, s.w, s.x));
}`;

export const BAKE_VOL = /* wgsl */ `
@group(0) @binding(6) var sunT: texture_2d<f32>;
@group(0) @binding(7) var dst: texture_storage_3d<rgba16float, write>;
const VH = array<f32, 4>(${G.VH.map(f).join(', ')});
fn sunAt(p: vec2f) -> vec4f { return textureSampleLevel(sunT, smp, rlUV(p), 0.0); }
@compute @workgroup_size(8, 4, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let xz = u.rl.xy + (vec2f(g.xz) + 0.5) * ${f(G.RC * 2)};
  let c = vec3i(g); let c1 = c + vec3i(${G.VN}, 0, 0);
  let cl = cellOf(xz);
  if (cl.y == cl.x) { textureStore(dst, c, vec4f(0.0)); textureStore(dst, c1, vec4f(0.0)); return; }
  var vh = VH; let h0 = baseH(xz);
  var o = vec3f(xz.x, h0 + vh[g.y], xz.y);
  var close = 9.0;
  for (var i = cl.x; i < cl.y; i++) {
    let id = capId(i); let A = wood[id * 2u]; let B = wood[id * 2u + 1u];
    let w = o - segNear(o, A.xyz, B.xyz); let l = length(w); close = min(close, l - A.w);
    if (l < A.w + 0.04 && B.w < 1.5) { o += w / max(l, 1e-3) * (A.w + 0.04 - l); }
  }
  if (close > ${f(G.REACH)}) { textureStore(dst, c, vec4f(0.0)); textureStore(dst, c1, vec4f(0.0)); return; }
  let alb = u.alb.x; let R = 96u; let rot = hu(g.x * 7919u + g.z * 104729u + g.y * 31u) * 6.283;
  var ds = vec4f(0.0); var db = vec4f(0.0);
  // mean sun around, which the broad light already holds
  var around = 0.0;
  for (var i = 0; i < 8; i++) { let an = f32(i) * 2.399963; let r = 0.5 + 2.0 * sqrt((f32(i) + 0.5) / 8.0); around += sunAt(xz + vec2f(cos(an), sin(an)) * r).x / 8.0; }
  for (var i = 0u; i < R; i++) {
    let d = fibS(i, R, rot);
    let L0 = select(alb, skyRig(d), d.y > 0.0); let B0 = select(alb * around, 0.0, d.y > 0.0);
    var L1 = L0; var B1 = B0; var t = 0.05; var tg = 9.0;
    for (var j = 0; j < 12; j++) {
      let p = o + d * t; let s = sunAt(p.xz); let gap = p.y - s.w;
      if (gap < 0.0) { tg = t; L1 = alb; B1 = alb * s.x; break; }
      t += 0.04 + t * 0.25; if (t > ${f(G.REACH)}) { break; }
    }
    let h = woodHit(o, d, min(tg, ${f(G.REACH)}), cl);
    var tt = tg;
    if (h.alb > 0.0) {
      tt = h.t; let p = o + d * h.t + h.n * 0.02; let up = 0.5 + 0.5 * h.n.y;
      L1 = h.alb * (up * 0.8 + (1.0 - up) * alb * 0.7);
      let cs = dot(h.n, u.sun.xyz);
      B1 = h.alb * (1.0 - up) * alb * around;
      if (cs > 0.0) { B1 += h.alb * hardInc(cs) * srcAt(p.xz).r * woodVis(p, cl); }
    }
    let fade = 1.0 - smoothstep(${f(G.REACH * 0.5)}, ${f(G.REACH)}, tt);
    L1 = mix(L0, L1, fade); B1 = mix(B0, B1, fade);
    // only the share the probe grid cannot resolve; it holds most of the bounce on bark
    let near_ = 1.0 - smoothstep(0.3, 1.2, tt);
    // the crease where bark meets snow or other wood: light reaching it has crossed the gap more than once
    let crease = (1.0 - smoothstep(0.05, 0.5, tt)) * select(0.35, 0.5, h.alb > 0.0);
    ds += vec4f(1.0, d) * ((L1 - L0) * near_ - crease * L1); db += vec4f(1.0, d) * (B1 - B0) * near_ * 0.25;
  }
  let inv = 1.0 / f32(R);
  textureStore(dst, c, vec4f(ds.x, ds.yzw * 2.0) * inv);
  textureStore(dst, c1, vec4f(db.x, db.yzw * 2.0) * inv);
}`;

export const LIVE = /* wgsl */ `
@group(0) @binding(2) var nearH: texture_2d<f32>;
@group(0) @binding(3) var fA: texture_2d<f32>;
@group(0) @binding(4) var fB: texture_2d<f32>;
@group(0) @binding(5) var cache: texture_2d<f32>;
@group(0) @binding(8) var liveS: texture_2d<f32>;
${LS_READ}
// sun leaving the snow at p, as the engine lights it this frame; 1 = open flat snow
fn liveAt(p: vec2f) -> f32 { return lsTap(liveS, smp, p, u.ln, u.lw).x / u.sky2.y; }
// x the dome, y the broad key above the sun
fn skyTwo(d: vec3f) -> vec2f {
  let y = max(d.y, 0.0);
  return vec2f(dot(vec3f(1.0, 0.25 + 1.5 * y, 0.3 + 2.0 * exp(-y / 0.2)), u.sw4.xyz), exp((dot(d, u.sk.xyz) - 1.0) / u.sk.w) * u.sw4.w);
}
fn baseH(p: vec2f) -> f32 { return textureSampleLevel(nearH, smp, (p - u.nh.xy) * u.nh.z + 0.5, 0.0).r; }
fn defA(p: vec2f, l: f32) -> vec4f { let q = dfUV(p); if (!inUV(q)) { return vec4f(0.0); } return textureSampleLevel(fA, smp, q, l); }
fn defB(p: vec2f, l: f32) -> vec4f { let q = dfUV(p); if (!inUV(q)) { return vec4f(0.0, 0.0, 1.0, 1.0); } return textureSampleLevel(fB, smp, q, l); }
fn hAll(p: vec2f, l: f32) -> f32 { return baseH(p) + defA(p, l).r; }
fn cacheAt(p: vec2f) -> vec4f { let q = rlUV(p); if (!inUV(q)) { return vec4f(1.0, 0.0, 0.0, 0.5); } return textureSampleLevel(cache, smp, q, 0.0); }
fn bodyVis(o: vec3f, d: vec3f) -> f32 {
  let oc = u.fox.xyz - o; let tc = dot(oc, d); let rr = u.fox.w;
  if (dot(oc, oc) - max(tc, 0.0) * max(tc, 0.0) > rr * rr) { return 1.0; }
  let n = u32(u.nh.w);
  for (var i = 0u; i < n; i++) {
    let A = u.caps[i * 3u];
    if (capHit(o, d, A.xyz, u.caps[i * 3u + 1u].xyz, A.w) > 0.0) { return 0.0; }
  }
  return 1.0;
}
`;

export const CAPS = /* wgsl */ `
@group(0) @binding(6) var<storage, read_write> lit: array<vec4f>;
fn groundSun(q: vec2f) -> f32 {
  return liveAt(q);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= u32(u.nh.w)) { return; }
  let A = u.caps[i * 3u]; let B = u.caps[i * 3u + 1u]; let m = (A.xyz + B.xyz) * 0.5;
  let lh = normalize(u.sun.xz); let side = vec2f(-lh.y, lh.x);
  var v = 0.0; var f = 0.0; var b = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = (f32(k) - 1.5) / 1.5;
    let c = mix(A.xyz, B.xyz, 0.5 + 0.4 * o);
    let off = vec3f(side.x, 0.0, side.y) * (fract(f32(k) * 0.618) - 0.5) * A.w + vec3f(0.0, o * 0.5 * A.w, 0.0);
    v += 0.25 * bodyVis(c + off + u.sun.xyz * (A.w + 0.01), u.sun.xyz);
    let r = 0.12 + 0.15 * f32(k);
    f += 0.25 * groundSun(m.xz + lh * r + side * o * 0.2);
    b += 0.25 * groundSun(m.xz - lh * r * 0.7 + side * o * 0.3);
  }
  // sun reaching the body this frame
  let open = textureLoad(liveS, vec2i(${LS.WN} + i32(i), ${LS.NN}), 0).x;
  lit[i] = vec4f(v * open, f, b, 0.0);
}`;

export const FOX_GROUND = /* wgsl */ `
// closest approach of ray (o, d) to segment (a, b): x along the ray, y gap
fn approach(o: vec3f, d: vec3f, a: vec3f, b: vec3f) -> vec2f {
  let ab = b - a; let ao = o - a; let l2 = max(dot(ab, ab), 1e-8);
  let bb = dot(d, ab); let dd = dot(d, ao); let e = dot(ab, ao); let den = l2 - bb * bb;
  var s = clamp(select(0.0, (e - bb * dd) / den, den > 1e-7), 0.0, 1.0);
  let t = max(bb * s - dd, 0.0);
  s = clamp((e + bb * t) / l2, 0.0, 1.0);
  return vec2f(t, length(a + ab * s - (o + d * t)));
}
@group(0) @binding(6) var o0: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var<storage, read> lit: array<vec4f>;
var<workgroup> list: array<u32, ${G.MAXC}>; var<workgroup> inG: array<u32, ${G.MAXC}>; var<workgroup> nl: u32;
var<workgroup> sph: array<vec4f, ${G.MAXC}>;   // bound sphere of each listed capsule
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let res = u32(u.sw.z); let c1 = g.xy + vec2u(${G.FN}u, 0u);
  let xz = u.fg.xy + (vec2f(g.xy) + 0.5) * u.fg.w;
  let y = hAll(xz, 2.0);
  let o = vec3f(xz.x, y + 0.01, xz.y);
  let reach = ${f(G.FREACH)}; let far = reach + 0.4;
  let gc = u.fg.xy + (vec2f(wg.xy) + 0.5) * 8.0 * u.fg.w;
  let gp = vec3f(gc.x, hAll(gc, 3.0), gc.y); let gr = far + 0.2 + 6.0 * u.fg.w;
  if (li < u32(u.nh.w)) {
    let A = u.caps[li * 3u]; let B = u.caps[li * 3u + 1u];
    inG[li] = select(0u, 1u, distance(gp, segNear(gp, A.xyz, B.xyz)) - A.w < gr);
  }
  workgroupBarrier();
  // kept in order, so the same pose always gives the same sum
  let nc = u32(u.nh.w);
  if (li < nc) {
    var c = 0u; for (var i = 0u; i < li; i++) { c += inG[i]; }
    if (inG[li] == 1u) { list[c] = li; c++; }
    if (li == nc - 1u) { nl = c; }
  }
  let m = workgroupUniformLoad(&nl);
  if (li < m) {
    let ci = list[li]; let A = u.caps[ci * 3u]; let B = u.caps[ci * 3u + 1u].xyz;
    sph[li] = vec4f((A.xyz + B) * 0.5, length(B - A.xyz) * 0.5 + A.w + u.caps[ci * 3u + 2u].x);
  }
  workgroupBarrier();
  if (any(g.xy >= vec2u(res))) { return; }
  let dc = distance(o, u.fox.xyz);
  if (m == 0u || dc > u.fox.w + far) { textureStore(o0, g.xy, vec4f(0.0, 0.0, 0.0, y)); textureStore(o0, c1, vec4f(0.0)); return; }
  // the cone that holds every capsule seen from here
  let axis = (u.fox.xyz - o) / max(dc, 1e-4);
  var ang = 0.0; var gap = 9.0; var cover = 0.0;
  for (var k = 0u; k < m; k++) {
    let S = sph[k]; let v = S.xyz - o; let l = length(v);
    gap = min(gap, l - S.w);
    if (l <= S.w * 1.02) { ang = 4.0; } else { ang = max(ang, acos(clamp(dot(v / l, axis), -1.0, 1.0)) + asin(S.w / l)); }
    let r = u.caps[list[k] * 3u].w; cover += r * r / max(l * l, r * r);
  }
  if (gap > far) { textureStore(o0, g.xy, vec4f(0.0, 0.0, 0.0, y)); textureStore(o0, c1, vec4f(0.0)); return; }
  // a soft normal, so that steep crater walls do not break up between receivers
  let e = 0.04;
  let n = nOf(vec2f(hAll(xz + vec2f(e, 0.0), 3.0) - hAll(xz - vec2f(e, 0.0), 3.0), hAll(xz + vec2f(0.0, e), 3.0) - hAll(xz - vec2f(0.0, e), 3.0)) / (2.0 * e) * 0.8);
  let w = vec2u(vec2i(round(u.fg.xy / u.fg.w)) + vec2i(g.xy) + 65536);
  let cell = (w.x & 3u) + (w.y & 3u) * 4u; let ph = f32((cell * 7u) & 15u) / 16.0; let rot = ph * 6.2832;
  let R = u.sw.w;
  let cone = ang < 1.3;
  let om = 1.0 - cos(min(ang, 1.5));
  let B = basis(select(n, axis, cone));
  // rays follow how much of the sky the body fills; every count estimates the same sum
  let Rn = u32(clamp(R * clamp(sqrt(cover * 1.5), 0.3, 1.0), 6.0, R));
  let lh = normalize(u.sun.xz);
  var lost = 0.0; var lostK = 0.0; var back = 0.0; var bo = 0.0; var cov = 0.0;
  for (var i = 0u; i < Rn; i++) {
    var d: vec3f; var wt = 1.0;
    if (cone) {
      let ct = 1.0 - (f32(i) + 0.5) / f32(Rn) * om; let st = sqrt(max(1.0 - ct * ct, 0.0)); let an = f32(i) * 2.399963 + rot;
      d = B * vec3f(st * cos(an), st * sin(an), ct); wt = 2.0 * om * max(dot(d, n), 0.0);
      if (wt <= 0.0) { continue; }
    } else { d = B * fibH(i, Rn, rot); }
    var tb = far; var id = 0u; var hit = false; var shell = 0.0; var ts = 9.0; var sid = 0u;
    for (var k = 0u; k < m; k++) {
      let S = sph[k]; let v = S.xyz - o; let tv = dot(v, d);
      if (dot(v, v) - tv * tv > S.w * S.w || tv < -S.w || tv - S.w > tb) { continue; }
      let ci = list[k]; let A = u.caps[ci * 3u]; let Bc = u.caps[ci * 3u + 1u];
      let q = approach(o, d, A.xyz, Bc.xyz); let outer = A.w + u.caps[ci * 3u + 2u].x;
      if (q.y > outer || q.x <= 0.0) { continue; }
      if (q.y < A.w) {
        let t = max(q.x - sqrt(A.w * A.w - q.y * q.y), 0.001);
        if (t < tb) { tb = t; id = ci; hit = true; }
      } else {
        // the looser outer coat lets part of the light through
        let c = 0.8 * (outer - q.y) / max(outer - A.w, 1e-3);
        if (c > shell) { shell = c; ts = q.x; sid = ci; }
      }
    }
    var op = 1.0;
    if (!hit) { if (shell <= 0.0 || ts > tb) { continue; } tb = ts; id = sid; op = shell; }
    let fade = wt * op * (1.0 - smoothstep(reach * 0.6, far, tb));
    let A = u.caps[id * 3u]; let Bc = u.caps[id * 3u + 1u];
    let p = o + d * tb; let nn = normalize(p - segNear(p, A.xyz, Bc.xyz) + vec3f(0.0, 1e-5, 0.0));
    let S2 = skyTwo(d); lost += fade * (S2.x + S2.y); lostK += fade * S2.y; cov += fade;
    let up = 0.5 + 0.5 * nn.y;
    // sky on that patch of coat: from above directly, from below off the snow
    back += fade * (up + (1.0 - up) * u.alb.x);
    let C = lit[id];
    let below = mix(C.z, C.y, saturate(0.5 + dot(nn.xz, lh)));
    // fur takes grazing sun softly; each part of the coat returns its own share.
    let cs = max((dot(nn, u.sun.xyz) + 0.15) / 1.15, 0.0);
    bo += fade * ((1.0 - up) * u.alb.x * below * 0.6 + hardInc(cs) * C.x) * clamp(Bc.w / max(u.q.w, 0.02), 0.5, 1.8);
  }
  let inv = 1.0 / f32(Rn);
  lost *= inv; lostK *= inv; back *= inv; bo *= inv; cov = min(cov * inv, 1.0);
  //                                                                                                    
  let seen = max(1.0 - cov, 0.0);
  let ex = 1.0 / (1.0 - cov * u.q.w * u.alb.x);
  textureStore(o0, g.xy, vec4f(min(lost, 1.0), back * mix(1.0, seen, cov) * ex, min(bo * mix(1.0, seen, cov * 0.3) * ex, 3.0), y));
  // direct sun close to the body, where the bias of the shadow map lets light leak under paws and belly
  var sh = 0.0;
  let oc = u.fox.xyz - o; let tc = dot(oc, u.sun.xyz); let Rb = u.fox.w + 0.06;
  if (dot(oc, oc) - max(tc, 0.0) * max(tc, 0.0) < Rb * Rb) {
    for (var k = 0u; k < m; k++) {
      let ci = list[k]; let A = u.caps[ci * 3u]; let sh2 = u.caps[ci * 3u + 2u].x;
      let q = approach(o, u.sun.xyz, A.xyz, u.caps[ci * 3u + 1u].xyz);
      if (q.x <= 0.0 || q.x > 0.6) { continue; }
      // penumbra of the sun's disc, widened by light spreading in the pack
      let pen = 0.012 + q.x * 0.06;
      let core = 1.0 - smoothstep(A.w - pen, A.w + pen, q.y);
      let coat = 0.5 * (1.0 - smoothstep(A.w, A.w + sh2 + pen, q.y));
      sh = max(sh, max(core, coat) * (1.0 - smoothstep(0.25, 0.6, q.x)));
    }
  }
  // The broad key: the bright sky above the sun, as one wide source. Each capsule hides the part of that disc
  // its outline covers as seen from here.
  var kv = 1.0; var kmax = 0.0; var touch = 0.0; var open = 1.0;
  let K = u.key.xyz; let tk = dot(oc, K);
  if (dot(oc, oc) - max(tk, 0.0) * max(tk, 0.0) < (Rb + 0.9) * (Rb + 0.9)) {
    for (var k = 0u; k < m; k++) {
      let ci = list[k]; let A = u.caps[ci * 3u]; let Bc = u.caps[ci * 3u + 1u].xyz;
      let r = A.w + 0.5 * u.caps[ci * 3u + 2u].x;
      let gp2 = max(distance(o, segNear(o, A.xyz, Bc)) - r, 0.0);
      let tc = exp(-gp2 / ((0.075 + r * mix(2.0, 0.9, smoothstep(0.035, 0.055, r))) * 0.95));
      touch = max(touch, tc); open *= 1.0 - 0.3 * tc;
      let q = approach(o, K, A.xyz, Bc);
      if (q.x <= 0.0 || q.x > 1.6) { continue; }
      let pen = 0.015 + q.x * u.key.w;
      let c = (1.0 - smoothstep(r - pen, r + pen, q.y)) * min(1.0, (r + 0.01) / (pen + 0.01) * 0.8 + 0.2) * (1.0 - smoothstep(0.65, 1.6, q.x));
      kv *= 1.0 - c * 0.6; kmax = max(kmax, c);
    }
  }
  textureStore(o0, c1, vec4f(sh, min(lostK, 1.0), mix(kmax, 1.0 - kv, 0.4), max(touch, 1.0 - open) * (1.0 - smoothstep(0.5, 0.85, dc - u.fox.w))));
}`;

export const BLUR = /* wgsl */ `
@group(0) @binding(2) var a: texture_2d<f32>;
@group(0) @binding(3) var oa: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let res = i32(u.sw.z); let c = vec2i(g.xy); if (any(c >= vec2i(res))) { return; }
  let o = vec2i(${G.FN}, 0);
  let c0 = textureLoad(a, c, 0);
  let sig = clamp(0.03 / u.fg.w, 1.2, 1.8); let K = i32(ceil(sig * 1.6));
  var A = vec3f(0.0); var ws = 0.0; var D = vec2f(0.0); var wd = 0.0; var E = vec3f(0.0);
  for (var j = -K; j <= K; j++) { for (var i = -K; i <= K; i++) {
    let q = clamp(c + vec2i(i, j), vec2i(0), vec2i(res - 1));
    let s = textureLoad(a, q, 0);
    let r2 = f32(i * i + j * j); let hw = exp(-abs(s.w - c0.w) / 0.15);
    let w = exp(-r2 / (2.0 * sig * sig)) * hw;
    A += s.xyz * w; ws += w;
    let w2 = exp(-r2 / (sig * sig)) * hw; let e = textureLoad(a, q + o, 0); D += e.xy * w2; wd += w2; E += vec3f(e.yzw) * w; } }
  textureStore(oa, c, vec4f(A / ws, c0.w));
  textureStore(oa, c + o, vec4f(D.x / wd, E / ws));
}`;

export const OWN = /* wgsl */ `
@group(0) @binding(7) var foxG: texture_2d<f32>;
@group(0) @binding(6) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let s = textureLoad(liveS, vec2i(g.xy) + vec2i(${LS.WN}, 0), 0);
  var v = 1.0;
  if (s.x > 0.001) {
    let xz = u.ln.xy + (vec2f(g.xy) + 0.5) * u.ln.w;
    let o = vec3f(xz.x, s.y + 0.02, xz.y);
    let oc = u.fox.xyz - o; let tc = dot(oc, u.sun.xyz); let rr = u.fox.w + 0.05;
    if (tc > -rr && dot(oc, oc) - max(tc, 0.0) * max(tc, 0.0) < rr * rr) {
      let side = normalize(cross(u.sun.xyz, vec3f(0.0, 1.0, 0.0))) * u.ln.w * 0.35;
      v = 0.5 * (bodyVis(o + side, u.sun.xyz) + bodyVis(o - side, u.sun.xyz));
    }
  }
  // w: sky reaching this snow past the body
  var sky = 1.0;
  let xz2 = u.ln.xy + (vec2f(g.xy) + 0.5) * u.ln.w; let fq = (xz2 - u.fg.xy) / u.fg.z;
  if (inUV(fq)) { sky = 1.0 - textureSampleLevel(foxG, smp, min(fq * u.sw.z, vec2f(u.sw.z - 0.5)) / vec2f(${f(G.FN * 2)}, ${f(G.FN)}), 0.0).x; }
  textureStore(dst, g.xy, vec4f(s.x * v, s.y, s.z * v, sky));
}`;

export const BODY = /* wgsl */ `
@group(0) @binding(6) var dst: texture_storage_3d<rgba16float, write>;
@group(0) @binding(7) var ownS: texture_2d<f32>;
var<workgroup> S0: array<vec4f, ${G.BR}>; var<workgroup> S1: array<vec4f, ${G.BR}>; var<workgroup> S2: array<vec4f, ${G.BR}>;
var<workgroup> nearC: array<u32, ${G.MAXC}>; var<workgroup> nNear: atomic<u32>;
fn bodyVisT(o: vec3f, d: vec3f, tmax: f32, m: u32) -> f32 {
  for (var i = 0u; i < m; i++) {
    let c = nearC[i]; let A = u.caps[c * 3u];
    let t = capHit(o, d, A.xyz, u.caps[c * 3u + 1u].xyz, A.w * 0.9);
    if (t > 0.0 && t < tmax) { return 0.0; }
  }
  return 1.0;
}
fn ownAt(q: vec2f) -> vec4f { return textureSampleLevel(ownS, smp, (q - u.ln.xy) / u.ln.z, 0.0); }
fn march(p: vec3f, d: vec3f) -> f32 {
  var t = 0.02; var tp = 0.0; var gp0 = 0.0;
  for (var i = 0; i < 12; i++) {
    let q = p + d * t; let gp = q.y - ownAt(q.xz).y;
    if (gp < 0.0) { return mix(tp, t, saturate(gp0 / max(gp0 - gp, 1e-4))); }
    if (gp > 0.8 && d.y > 0.1) { break; }
    tp = t; gp0 = gp; t += clamp(gp * 0.9, 0.03, 0.8) + t * 0.1;
    if (t > 5.0) { break; }
  }
  return -1.0;
}
@compute @workgroup_size(${G.BR}) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  var p = u.bx.xyz + (vec3f(wg) + 0.5) * u.bx.w;
  let gy = hAll(p.xz, 3.0) + 0.03;
  p.y = max(p.y, gy);
  let n = u32(u.nh.w);
  for (var it = 0; it < 2; it++) { for (var i = 0u; i < n; i++) {
    let A = u.caps[i * 3u]; let w = p - segNear(p, A.xyz, u.caps[i * 3u + 1u].xyz); let l = length(w); let r = A.w + 0.02;
    if (l < r) { p += w / max(l, 1e-4) * (r - l); } } }
  p.y = max(p.y, gy);
  for (var i = li; i < n; i += ${G.BR}u) {
    let A = u.caps[i * 3u];
    if (distance(p, segNear(p, A.xyz, u.caps[i * 3u + 1u].xyz)) - A.w < 0.5) { nearC[atomicAdd(&nNear, 1u)] = i; }
  }
  workgroupBarrier();
  let m = atomicLoad(&nNear);
  let wc = vec3u(vec3i(round(u.bx.xyz / u.bx.w)) + vec3i(wg) + 65536);
  let rot = hu(wc.x * 7919u + wc.y * 104729u + wc.z * 1299709u) * 6.283;
  var a0 = vec4f(0.0); var a1 = vec4f(0.0); var a2 = vec4f(0.0);
  let K = u32(u.q.x); let alb = u.alb.x; let N = ${G.BR}u * K;
  for (var k = 0u; k < K; k++) {
    // directions over the lower part of the sphere, where snow can be seen
    // denser toward the horizon, where upright faces gather most
    let i = li * K + k; let e = (f32(i) + 0.5) / f32(N); let y = -1.0 + 1.3 * (1.0 - (1.0 - e) * (1.0 - e)) * 0.6 + 1.3 * e * 0.4;
    let pw = (1.2 * (1.0 - e) + 0.4) * 1.3 / 1.4;
    let r = sqrt(max(1.0 - y * y, 0.0)); let an = f32(i) * 2.399963 + rot;
    let d = vec3f(r * cos(an), y, r * sin(an));
    var t = march(p, d);
    if (t < 0.0) { if (d.y > 0.0) { continue; } t = min(max(p.y - gy, 0.05) / max(-d.y, 0.01), 5.0); }
    let q = (p + d * t).xz;
    var g = ownAt(q);
    let nq = abs((q - u.ln.xy) / u.ln.z - 0.5); let far_ = smoothstep(0.36, 0.48, max(nq.x, nq.y));
    if (far_ > 0.0) { g = mix(g, vec4f(lsTap(liveS, smp, q, vec4f(1e6, 1e6, 1.0, 1.0), u.lw).xyz, 1.0), far_); }
    // light scattered inside the coat gets around the limbs that stand in the way
    let seen = mix(0.3, 1.0, bodyVisT(p, d, min(t, 0.6), m));
    // fur takes light a little past the terminator
    let side = max((vec4f(d.x, -d.x, d.z, -d.z) + 0.2) / 1.2, vec4f(0.0));
    let dn = max(-d.y, 0.0) * pw; let sd = r * 0.3183 * pw;
    let s = alb * g.x * seen;
    a0 += side * side * (s * 1.25 * pw);
    a1 += vec4f(dn * s, dn * seen * g.w, sd * seen * g.w, (dn + sd) * seen);
    a2 += vec4f(dn, sd, 0.0, 0.0);
  }
  S0[li] = a0; S1[li] = a1; S2[li] = a2; workgroupBarrier();
  for (var s = ${G.BR / 2}u; s > 0u; s >>= 1u) { if (li < s) { S0[li] += S0[li + s]; S1[li] += S1[li + s]; S2[li] += S2[li + s]; } workgroupBarrier(); }
  if (li == 0u) {
    // solid angle of one ray over pi
    let inv = 4.0 * 0.7 / f32(N); let c = vec3i(wg);
    let b = S1[0]; let e = max(S2[0].xy, vec2f(1e-4));
    textureStore(dst, c, S0[0] * inv);
    textureStore(dst, c + vec3i(${G.BX}, 0, 0), vec4f(b.x * inv, b.y / e.x, b.z / e.y, b.w / (e.x + e.y)));
  }
}`;

export const BODY_BLUR = /* wgsl */ `
@group(0) @binding(2) var src: texture_3d<f32>;
@group(0) @binding(3) var dst: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 2, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let lim = vec3i(${G.BX - 1}, ${G.BY - 1}, ${G.BZ - 1});
  for (var s = 0; s < 2; s++) {
    let o = vec3i(s * ${G.BX}, 0, 0); var acc = vec4f(0.0); var ws = 0.0;
    for (var k = -1; k <= 1; k++) { for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let w = f32((2 - abs(i)) * (2 - abs(j)) * (2 - abs(k)));
      acc += textureLoad(src, clamp(vec3i(g) + vec3i(i, j, k), vec3i(0), lim) + o, 0) * w; ws += w; } } }
    textureStore(dst, vec3i(g) + o, acc / ws);
  }
}`;

export const WIDE = /* wgsl */ `
@group(0) @binding(6) var dst: texture_storage_3d<rgba16float, write>;
const GH = array<f32, 4>(${LS.GH.map(f).join(', ')});
@compute @workgroup_size(8, 4, 2) fn main(@builtin(global_invocation_id) g: vec3u) {
  var gh = GH; let cell = u.lw.z / ${f(LS.GN)};
  let xz = u.lw.xy + (vec2f(g.xz) + 0.5) * cell;
  let h = gh[g.y];
  let R = u32(u.sw.y);
  var acc = vec4f(0.0);
  // a fixed pattern, so nothing crawls while the window moves
  for (var i = 0u; i < R; i++) {
    let y = -mix(0.03, 1.0, (f32(i) + 0.5) / f32(R)); let r = sqrt(1.0 - y * y); let an = f32(i) * 2.399963;
    let d = vec3f(r * cos(an), y, r * sin(an));
    let t = min(h / -y, 16.0);
    acc += max(vec4f(d.x, -d.x, d.z, -d.z), vec4f(0.0)) * lsTap(liveS, smp, xz + d.xz * t, vec4f(1e6, 1e6, 1.0, 1.0), u.lw).x;
  }
  textureStore(dst, vec3i(g), acc * (4.0 * 0.485 * u.alb.x / f32(R)));
}`;

export const SNOW = /* wgsl */ `
@group(0) @binding(6) var o0: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var<storage, read> jobs: array<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) li: vec3u) {
  var c = vec2i(g.xy);
  if (u.sw.x < 0.5) { let j = jobs[wg.x]; c = vec2i(vec2u(j & 0xffffu, j >> 16u) * 8u + li.xy); }
  if (any(c >= vec2i(textureDimensions(o0)))) { return; }
  let xz = u.sn.xy + (vec2f(c) + 0.5) * u.sn.z;
  let wide = defA(xz, 5.0); let here = defA(xz, 1.0);
  let mask = smoothstep(0.0, 0.2, max(wide.a * 2.5, here.a));
  let b0 = baseH(xz);
  if (mask < 0.02) { textureStore(o0, c, vec4f(1.0, 0.0, 0.0, b0)); return; }
  let fb = defB(xz, 1.5);
  let e = 0.08; let gb = vec2f(baseH(xz + vec2f(e, 0.0)) - baseH(xz - vec2f(e, 0.0)), baseH(xz + vec2f(0.0, e)) - baseH(xz - vec2f(0.0, e))) / (2.0 * e);
  let n = nOf(gb + fb.xy);
  let h0 = b0 + here.r + 0.002;
  let N = i32(u.q.y); let M = i32(u.q.z); let grow = pow(60.0, 1.0 / f32(M));
  let i0 = max(snowInc(dot(nOf(gb), u.sun.xyz)), 0.3);
  let alb = u.alb.x; let sunHere = liveAt(xz);
  var sky = 0.0; var even = 0.0; var bo = 0.0; var hid = 0.0; var tot = 0.0; var asp = 0.0;
  for (var i = 0; i < N; i++) {
    let an = (f32(i) + 0.5) / f32(N) * 2.0 * PI; let dir = vec2f(cos(an), sin(an));
    let a = dot(n.xz, dir); let b = n.y; let tilt = dot(gb, dir);
    var hz = atan2(-a, b); var r = 0.01; var top = 0.0;
    for (var j = 0; j < M; j++) {
      let q = xz + dir * r; let l = clamp(log2(r / 0.012), 0.0, 4.0);
      let dh = defA(q, l).r + b0 + tilt * r - h0; let el = atan2(dh, r);
      top = max(top, dh / r - tilt);
      if (el > hz) {
        let w = band(hz, el, a, b);
        if (w > 0.0) {
          let fq = defB(q, l);
          let inc = snowInc(dot(nOf(gb + fq.xy), u.sun.xyz)) / i0;
          bo += w * alb * inc * fq.z * sunHere; hid += w;
        }
        hz = el;
      }
      r *= grow;
    }
    asp += min(top, 4.0);
    for (var k = 0; k < 3; k++) {
      let e0 = mix(hz, 1.5708, f32(k) / 3.0); let e1 = mix(hz, 1.5708, f32(k + 1) / 3.0);
      let w = band(e0, e1, a, b); sky += w * skyBand(dir, e0, e1); even += w;
    }
  }
  tot = max(even + hid, 1e-4);
  let F = saturate(hid / tot); let tail = 1.0 / (1.0 - alb * F);
  let V = clamp(fb.w, 0.03, 1.0);
  // traced for this wall against the same hollow seen facing up, as the ground shader takes it
  let Fh = 1.0 - V; let tailH = 1.0 / (1.0 - alb * Fh);
  let traced = sky / tot + alb * F * (1.0 - F) * tail;
  let flat_ = V + alb * Fh * V * tailH;
  // the even cavity bounce the ground shader adds
  let A = clamp(max(asp / f32(N), sqrt(1.0 / V - 1.0)), 0.0, 6.0); let mu = u.sun.y;
  let hostB = (0.5517 - 0.3513 * mu + 1.4824 * mu + 0.2987 * A / (A + 1.0)) * saturate(4.0 - 4.0 * V) * mu / u.sky2.y * 0.8 * sunHere * (1.0 - saturate(fb.z * snowInc(dot(n, u.sun.xyz)) * u.sky2.y * 6.0));
  var ratio = clamp(traced / max(flat_, 1e-3), 0.6, 1.4);
  var extra = bo / tot * tail - hostB; var sp = 0.0;
  if (u.spoil.w > 0.0) {
    // Heaped spoil there is shaded as open snow. The even lift of the difference would flatten its clods, so
    // the crevices between them take a share of the sky the clods around hide.
    let zn = u.spoil.w * (1.0 - smoothstep(u.spoil.z * 0.8, u.spoil.z, distance(xz, u.spoil.xy)));
    sp = zn * smoothstep(-0.035, 0.005, here.r);
    // nor do the walls of that hole take a lift
    ratio = mix(ratio, min(ratio, 1.0), zn); extra = mix(extra, min(extra, 0.0), zn);
    let kept = clamp(pow(max(1.0 - F, 0.05), 1.2), 0.55, 1.0);
    ratio = mix(ratio, kept, sp);
    extra = mix(extra, max(bo / tot * tail - hostB, 0.0) * 0.5, sp);
  }
  textureStore(o0, c, vec4f(ratio, extra, mask + sp * step(0.5, mask), b0 + here.r));
}`;
