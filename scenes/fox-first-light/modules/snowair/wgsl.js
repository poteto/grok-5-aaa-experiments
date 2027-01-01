import { LOBES_WGSL } from './gen/cores.js';

export const GX = 48,
  GY = 28,
  GZ = 48,
  KG = 48,
  KP = 4;

export const HEAD = /* wgsl */ `
struct U {
  g0: vec4f,    // grid origin, voxel size
  g1: vec4f,    // 1/extent, enabled
  a: vec4f,     // time, first emitter, emitter count, clump count
  f: vec4f,     // clumps, coat, grains, powder
  h: vec4f,     // self shadow, streaks, grain gain, powder gain
  s: vec4f,     // sss, shutter, ambient gain, debris on
  x: vec4f,     // glint gain
  b0: vec4f,    // burst centre, shading strength
  b1: vec4f,    // burst start, end, core gain, veil gain
};
@group(2) @binding(0) var<uniform> u: U;
const GD = vec3i(${GX}, ${GY}, ${GZ});
const XMASS = 0.00013;   // extinction cross-section (m^2) of one unit parcel
const LD = vec3f(0.07, 0.13, 0.20);
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn fly(p: vec3f, v: vec3f, k: f32, t: f32) -> vec3f {
  let tv = vec3f(0.0, -9.81 / k, 0.0);
  return p + tv * t + (v - tv) * ((1.0 - exp(-k * t)) / k);
}
fn flyV(v: vec3f, k: f32, t: f32) -> vec3f { let tv = vec3f(0.0, -9.81 / k, 0.0); return tv + (v - tv) * exp(-k * t); }
fn breeze() -> vec3f { let w = frame.wind.xyz; return vec3f(w.x, 0.0, w.y) / max(length(w.xy), 1e-3) * (0.4 * w.z); }
fn r3(s: u32) -> vec3f { let h = hashU(s); let a = vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0; return a; }
fn gs3(s: u32) -> vec3f { return (r3(s) + r3(s + 7919u) - 1.0) * 2.4; }

struct Em { p: vec4f, v: vec4f, m: vec4f };
struct Pc { p: vec3f, span: vec3f, r: f32, w: f32, lf: f32 };
fn emAmt(e: Em) -> f32 { return f32(u32(e.m.z) & 255u) / 255.0; }
fn emPow(e: Em) -> f32 { return f32((u32(e.m.z) >> 8u) & 4095u) / 100.0; }
// 0 impact and steps, 1 shake, 2 glittering arc, 3 digging, 4 heavy crumbs that fall until they land
fn emMode(e: Em) -> u32 { return u32(e.m.z) >> 20u; }
fn emQuick(e: Em) -> bool { return emMode(e) == 1u; }
// Wisp of fine powder riding along its grain stream, spanning the stretch between two speeds
// of that stream. In a dense jet the entrained air travels with the grains, so wisps keep the arc.
${LOBES_WGSL}
fn burstLobe(p: vec3f) -> vec2f { return bsLobe(p, u.b0.xyz, u.a.x - u.b1.x - 0.02, u.x.zw); }
fn burstOn(t: f32) -> f32 { return select(0.0, min(u.b0.w, 2.0), u.b0.w > 0.0 && t > u.b1.x - 0.15 && t < u.b1.x + 0.5); }
fn burstParcel(e: Em, id: u32, j: u32, t0: f32, mode: u32) -> Pc {
  var o: Pc; o.w = 0.0;
  let s = id * 977u + j * 31u + 5u;
  let h = r3(s); let hn = r3(s + 21u);
  let t = t0 - e.p.w - 0.015 * h.z;
  let left = 1.0 - smoothstep(u.b1.y - 0.25, u.b1.y, t0);
  if (t <= 0.0 || left <= 0.0) { return o; }
  let pw = emPow(e);
  if (mode == 5u) {
    let life = 0.5 + 0.15 * h.x;
    if (t >= life) { return o; }
    let k = 3.2 + 0.8 * h.y;
    let f = 1.05 - 0.16 * f32(j);
    let vv = e.v.xyz * f + gs3(s + 3u) * e.v.w;
    let a = fly(e.p.xyz, vv, k, t); let b = fly(e.p.xyz, vv * 0.8, k, t);
    o.p = (a + b) * 0.5; o.p.y = max(o.p.y, e.m.w + 0.02);
    o.span = (a - b) * 0.5;
    o.r = (0.028 + 0.07 * sqrt(t)) * (0.75 + 0.5 * h.y);
    o.lf = t / life;
    o.w = pw * u.b1.z * (0.7 + 0.6 * hn.z) * smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.4, 1.0, o.lf)) * left;
  } else {
    let life = max(u.b1.y - e.p.w, 0.2) * (0.8 + 0.2 * h.x);
    if (t >= life) { return o; }
    let k = 5.0;
    let vv = e.v.xyz + gs3(s + 3u) * 0.25;
    let dr = (1.0 - exp(-k * t)) / k;
    o.p = e.p.xyz + gs3(s + 9u) * vec3f(0.06, 0.03, 0.06) + vv * dr + breeze() * t * 0.6 - vec3f(0.0, 0.12 * t * t, 0.0);
    o.p.y = max(o.p.y, e.m.w + 0.04);
    o.span = vec3f(vv.x, 0.0, vv.z) * 0.12 + breeze() * 0.15;
    o.r = (0.06 + 0.11 * sqrt(t)) * (0.7 + 0.6 * h.y);
    o.lf = t / life;
    o.w = pw * u.b1.w * (0.2 + 1.8 * hn.z * hn.z) * smoothstep(0.05, 0.25, t) * (1.0 - smoothstep(0.55, 1.0, o.lf)) * left;
  }
  return o;
}
fn parcel(e: Em, id: u32, j: u32, t0: f32) -> Pc {
  var o: Pc; o.w = 0.0;
  let pw = emPow(e);
  if (pw <= 0.0) { return o; }
  if (emMode(e) >= 5u) { return burstParcel(e, id, j, t0, emMode(e)); }
  let s = id * 977u + j * 31u + 5u;
  let h = r3(s);
  let t = t0 - e.p.w - 0.01 * h.z;
  let loft = j == ${KP - 1}u;   // the last parcel is slower fines lofting behind the grains
  let life = select(0.7, 0.45, emQuick(e)) * (0.65 + 0.35 * h.x) * select(1.0, 1.35, loft);
  if (t <= 0.0 || t >= life) { return o; }
  let k = select(select(2.3, 1.5, emMode(e) == 3u) + 1.2 * h.y, 4.5 + 1.5 * h.y, loft);
  // knots sit at irregular places along the stream, with gaps and sideways wander
  let hn = r3(s + 21u);
  let fr = (f32(j) + 1.4 * hn.x) / (${KP}.0 + 0.5); let st = e.m.y * 1.5 / ${KP}.0 * (0.3 + 1.3 * hn.y);
  let sp = length(e.v.xyz);
  let vv = e.v.xyz + gs3(s + 3u) * (e.v.w * 1.1 + 0.06 * sp) + select(vec3f(0.0), vec3f(0.0, 0.3 + 0.1 * sp, 0.0), loft);
  let p0 = e.p.xyz + gs3(s + 9u) * e.m.x;
  let va = vv * (1.08 - fr * e.m.y * 1.2); let vb = vv * (1.08 - fr * e.m.y * 1.2 - st * 1.3);
  let a = fly(p0, va, k, t); let b = fly(p0, vb, k, t);
  o.p = (a + b) * 0.5 + breeze() * t * 0.5;
  if (o.p.y < e.m.w - 0.005) { return o; }
  o.r = (e.m.x * 0.6 + 0.011 + select(0.055, 0.03, emQuick(e)) * t * select(1.0, 1.6, loft)) * (0.6 + 0.9 * h.y);
  o.span = (a - b) * 0.5;
  o.lf = t / life;
  o.w = pw * select(0.55 + 1.0 * hn.z, 0.5, loft) * smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.3, 1.0, o.lf)) * smoothstep(0.0, 0.05, o.p.y - e.m.w + 0.01) * u.h.w;
  return o;
}
`;

export const SPLAT = /* wgsl */ `
@group(2) @binding(1) var<storage, read> em: array<Em>;
@group(2) @binding(2) var<storage, read_write> acc: array<atomic<u32>>;
@compute @workgroup_size(64) fn splat(@builtin(global_invocation_id) id: vec3u) {
  let n = u32(u.a.z);
  let ei = id.x / ${KP}u; let j = id.x % ${KP}u;
  if (ei >= n) { return; }
  let gi = u32(u.a.y) + ei;
  let c = parcel(em[gi], gi, j, u.a.x);
  if (c.w <= 0.0) { return; }
  // extinction cross-section in cm^2-ish units, spread over a 3x3x3 footprint as the parcel grows
  let q = (c.p - u.g0.xyz) / u.g0.w - 0.5;
  let mass = c.w * 4096.0;
  let fl = floor(q); let f = q - fl; let b = vec3i(fl);
  for (var i = 0; i < 8; i++) {
    let o = vec3i(i & 1, (i >> 1) & 1, (i >> 2) & 1);
    let x = b + o;
    if (any(x < vec3i(0)) || any(x >= GD)) { continue; }
    let w = select(1.0 - f, f, o == vec3i(1));
    atomicAdd(&acc[(x.z * GD.y + x.y) * GD.x + x.x], u32(mass * w.x * w.y * w.z));
  }
}
`;

export const LIGHT = /* wgsl */ `
@group(2) @binding(1) var<storage, read> accR: array<u32>;
@group(2) @binding(2) var outL: texture_storage_3d<rgba16float, write>;
fn dR(x: vec3i, k: f32) -> f32 {
  if (any(x < vec3i(0)) || any(x >= GD)) { return 0.0; }
  return min(f32(accR[(x.z * GD.y + x.y) * GD.x + x.x]) * k, 80.0);
}
@compute @workgroup_size(4, 4, 4) fn light(@builtin(global_invocation_id) id: vec3u) {
  let x = vec3i(id); let vs = u.g0.w; let k = XMASS / 4096.0 / (vs * vs * vs);
  let c = dR(x, k);
  var od = 0.0; var up = 0.0;
  if (u.h.x > 0.5) {
    let p = vec3f(x) + 0.5; var d = 0.5;
    od = c * 0.5;
    for (var i = 0; i < 10; i++) {
      let st = 1.0 + 0.25 * f32(i);
      od += dR(vec3i(floor(p + frame.sunDir.xyz * (d + 0.5 * st))), k) * st;
      if (i < 5) { up += dR(x + vec3i(0, i * 2 + 1, 0), k) * 2.0; }
      d += st;
    }
  }
  textureStore(outL, x, vec4f(c, od * vs, 1.0, up * vs));
}
`;

export const GRIDREAD = /* wgsl */ `
@group(2) @binding(8) var gTex: texture_3d<f32>;
@group(2) @binding(9) var nVol: texture_3d<f32>;
// x density, y sun optical depth, z scene visibility, w sky optical depth
fn grid(p: vec3f) -> vec4f {
  let s = (p - u.g0.xyz) * u.g1.xyz;
  if (u.g1.w < 0.5 || any(s < vec3f(0.0)) || any(s > vec3f(1.0))) { return vec4f(0.0, 0.0, 1.0, 0.0); }
  return textureSampleLevel(gTex, linearSmp, s, 0.0);
}
// multiple-scattering octaves for snow media
fn media(c: f32, od: f32) -> f32 {
  let ph = 0.4 * phaseHG(c, 0.8) + 0.6 * phaseHG(c, 0.35);
  let ph2 = phaseHG(c, 0.35);
  return ph * exp(-od) + 0.35 * ph2 * exp(-od * 0.4) + 0.15 / (4.0 * PI) * exp(-od * 0.15);
}
fn skyMedia(up: f32, od: f32) -> vec3f {
  let s = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  return s * u.s.z * mix(0.8, 1.05, up) * (0.55 + 0.45 * exp(-od * 0.7)) * mix(vec3f(1.0), exp(-vec3f(0.01) / LD), saturate(od));
}
`;

export const EVAL = /* wgsl */ `
struct Cl { p: vec4f, v: vec4f, a: vec4f, o: vec4f, q: vec4f, ax: vec4f, f: vec4f, s: vec4f };
struct St { c: vec4f, q: vec4f, s: vec4f, l: vec4f, n: vec4f, d: vec4f };
@group(2) @binding(1) var<storage, read> cl: array<Cl>;
@group(2) @binding(2) var<storage, read_write> st: array<St>;
@group(2) @binding(3) var<storage, read_write> ind: array<atomic<u32>, 16>;
@group(2) @binding(4) var<storage, read> skin: array<vec4f>;
@group(2) @binding(5) var<storage, read> skinPrev: array<vec4f>;

fn qrot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn qmul(a: vec4f, b: vec4f) -> vec4f { return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
fn qbasis(x: vec3f, y: vec3f, z: vec3f) -> vec4f {
  let tr = x.x + y.y + z.z; var s: f32;
  if (tr > 0.0) { s = sqrt(tr + 1.0) * 2.0; return vec4f((y.z - z.y) / s, (z.x - x.z) / s, (x.y - y.x) / s, 0.25 * s); }
  if (x.x > y.y && x.x > z.z) { s = sqrt(1.0 + x.x - y.y - z.z) * 2.0; return vec4f(0.25 * s, (y.x + x.y) / s, (z.x + x.z) / s, (y.z - z.y) / s); }
  if (y.y > z.z) { s = sqrt(1.0 + y.y - x.x - z.z) * 2.0; return vec4f((y.x + x.y) / s, 0.25 * s, (z.y + y.z) / s, (z.x - x.z) / s); }
  s = sqrt(1.0 + z.z - x.x - y.y) * 2.0; return vec4f((z.x + x.z) / s, (z.y + y.z) / s, 0.25 * s, (x.y - y.x) / s);
}
@compute @workgroup_size(64) fn evalC(@builtin(global_invocation_id) id: vec3u) {
  let N = u32(u.a.w);
  if (id.x >= N) { return; }
  let A = cl[id.x].a; let O = cl[id.x].o; let t = u.a.x;
  if (t < O.w || t > A.z) { return; }
  let C = cl[id.x];
  let coat = A.w >= 0.0;
  if (select(u.f.x, u.f.y, coat) < 0.5) { return; }
  var o: St; var r = A.x; var p: vec3f; var q: vec4f; var d = vec3f(0.0);
  let fl = u32(C.s.w);
  let comp = f32(fl % 200u) / 100.0;
  var n = vec3f(0.0, 1.0, 0.0); var held = 0.0; var land = 0.0;
  if (t < C.p.w) {
    let b = u32(A.w) * 5u;
    n = normalize(skin[b + 1u].xyz);
    var f = skin[b + 2u].xyz; f = f - n * dot(f, n);
    if (dot(f, f) < 1e-4) { f = cross(n, vec3f(0.31, 0.9, 0.3)); }
    f = normalize(f);
    let z = cross(f, n);
    p = skin[b].xyz + f * O.x + n * O.y + z * O.z;
    q = qbasis(f, n, z); held = 1.0;
    d = skinPrev[b].xyz - skin[b].xyz;
    // at film distance a held clump is a few pixels wide; enlarge it slightly there so it still reads
    let dpx = r * frame.proj[1][1] * frame.resolution.y * 0.5 / max(length(p - frame.camPos.xyz), 0.05);
    r *= smoothstep(0.0, 0.1, t - O.w) * mix(1.25, 1.0, smoothstep(5.0, 16.0, dpx));
  } else {
    let tf = min(t, A.y) - C.p.w;
    p = fly(C.p.xyz, C.v.xyz, C.v.w, tf);
    let an = C.ax.w * tf * 0.5;
    q = qmul(vec4f(C.ax.xyz * sin(an), cos(an)), C.q);
    if (t < A.y) { d = -flyV(C.v.xyz, C.v.w, tf) * min(frame.misc.y, tf); }
    else if (u.s.w < 0.5 && !coat) { return; }
    land = smoothstep(0.0, 0.05, t - A.y) * select(0.3, 0.45, fl >= 800u);
    if (coat) {   // a thrown clump crumbles
      let dpx = r * frame.proj[1][1] * frame.resolution.y * 0.5 / max(length(p - frame.camPos.xyz), 0.05);
      r *= mix(mix(1.25, 1.0, smoothstep(5.0, 16.0, dpx)), min(1.0, 0.0035 / A.x + 0.3), smoothstep(0.0, 0.08, tf)); }
    if ((fl / 200u) % 2u == 0u) { r *= smoothstep(0.0, 0.035, t - C.p.w); }
    if ((fl / 400u) % 2u == 1u) { r *= 1.0 - smoothstep(A.y, A.z, t); }
  }
  if (r < 1e-4) { return; }
  let cp = frame.viewProjNJ * vec4f(p, 1.0);
  if (cp.w < 0.03) { return; }
  let px = r * frame.proj[1][1] * frame.resolution.y * 0.5 / cp.w;
  if (px < 0.3) { return; }
  if (any(abs(cp.xy / cp.w) > vec2f(1.1))) { return; }
  let bead = fl >= 1600u;   // small round crumbs keep their volume in the coat
  if (bead && held > 0.5) { held = 0.4; }
  o.c = vec4f(p, r); o.q = q;
  o.s = vec4f(C.s.xyz, C.f.w);
  o.l = vec4f(1.0, comp, land, held);
  o.n = vec4f(n, px);
  o.d = vec4f(d, select(0.0, 8.0, coat && !bead) + f32(u32(C.f.w * 997.0) % 8u));
  let lod = select(1u, 0u, px > 4.0);
  let k = atomicAdd(&ind[lod * 8u + 1u], 1u);
  if (k < N) { st[lod * N + k] = o; }
}
`;

export const CLUMP = /* wgsl */ `
struct St { c: vec4f, q: vec4f, s: vec4f, l: vec4f, n: vec4f, d: vec4f };
@group(2) @binding(1) var<storage, read> mv: array<vec4f>;
@group(2) @binding(2) var<storage, read> st: array<St>;
fn qrot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn lodOf(vi: u32) -> u32 { return select(0u, 1u, vi >= 16384u); }
fn vidx(S: St, vi: u32) -> u32 { return select(u32(S.d.w) * HI_NV + vi, LO_BASE + u32(S.d.w) * LO_NV + vi - 16384u, vi >= 16384u) * 2u; }
struct VO {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) lp: vec4f,
  @location(3) @interpolate(flat) c: vec4f, @location(4) @interpolate(flat) q: vec4f,
  @location(5) @interpolate(flat) l: vec4f, @location(6) @interpolate(flat) m: vec4f, @location(7) @interpolate(flat) vel: vec2f,
};
fn softVis(p: vec3f, r: f32) -> f32 {
  let a = normalize(cross(frame.sunDir.xyz, vec3f(0.0, 1.0, 0.001))) * r; let b = cross(frame.sunDir.xyz, a);
  return 0.333 * (sunShadowCheap(p + a) + sunShadowCheap(p - a) + sunShadowCheap(p + b));
}
fn xform(S: St, i: u32) -> vec3f {
  var o = qrot(S.q, mv[i].xyz * S.s.xyz) * S.c.w;
  o *= vec3f(1.0 + 0.5 * S.l.z, 1.0 - S.l.z, 1.0 + 0.5 * S.l.z);
  return S.c.xyz + o;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  let S = st[lodOf(vi) * u32(u.a.w) + ii];
  let i = vidx(S, vi);
  let r = S.c.w;
  o.wp = xform(S, i);
  let dl = length(S.d.xyz);
  if (S.l.w < 0.3 && dl > 1e-5 && frame.misc.y > 1e-4 && u.s.y > 0.0) {
    // small fast grains smear along their path over the shutter
    let a = S.d.xyz / dl; let k = min(dl / frame.misc.y * u.s.y * 0.5 / r, 1.0) * (1.0 - smoothstep(0.003, 0.012, r));
    o.wp += a * dot(o.wp - S.c.xyz, a) * k;
  }
  o.pos = frame.viewProj * vec4f(o.wp, 1.0);
  o.n = qrot(S.q, normalize(mv[i + 1u].xyz / S.s.xyz));
  o.lp = vec4f(mv[i].xyz * 0.55 + S.s.w * 17.0, mv[i].w);
  o.q = S.q; o.c = S.c; o.l = S.l; o.m = S.n;
  o.l.x = softVis(S.c.xyz + frame.sunDir.xyz * (r * 4.0 + 0.012) + S.n.xyz * select(0.006, 0.015, S.l.w > 0.3), max(r, 0.006)) * (0.35 + 0.65 * exp(-grid(S.c.xyz).y * 0.5));
  o.vel = velocityOf(frame.viewProjNJ * vec4f(o.wp, 1.0), frame.prevViewProjNJ * vec4f(o.wp + S.d.xyz * select(0.6, 1.0, S.l.w > 0.3), 1.0));
  return o;
}
@fragment fn fs(i: VO) -> GOut {
  let L = frame.sunDir.xyz; let E = frame.sunColor.rgb;
  let v = normalize(frame.camPos.xyz - i.wp);
  let n0 = normalize(i.n); let rel = (i.wp - i.c.xyz) / i.c.w; let held = i.l.w;
  let det = smoothstep(3.0, 14.0, i.m.w);
  let g1 = textureSampleLevel(nVol, repeatSmp, i.lp.xyz, 0.0);
  let g2 = textureSampleLevel(nVol, repeatSmp, i.lp.xyz * 2.1 + 0.37, 0.0);
  let grit = (g1.a + g2.a) * 0.5;
  let loose = 1.0 - 0.5 * i.l.y;
  // porous, granular rim
  let edge = 1.0 - saturate(dot(n0, v));
  if (edge + (0.48 - g2.a) * (3.0 + 1.2 * held) * mix(0.3, 1.0, det) * loose > 0.95 - 0.1 * held) { discard; }
  var embed = 0.0;
  if (held > 0.5) {
    // hairs cross the lower part of a held crumb
    let q = qrot(vec4f(-i.q.xyz, i.q.w), rel);
        let ho = hashUf(u32(i.c.w * 1e6) + 7u) * 50.0;
    let hair = vnoise(vec2f(q.z * 11.0 + q.x * 2.5 * (fract(ho) - 0.5) + (g1.a - 0.5) * 1.5, q.x * 1.6) + ho) * 0.7 + vnoise(vec2f(q.z * 23.0, q.x * 3.0) + ho) * 0.3;
    embed = 1.0 - smoothstep(-0.4, 0.5, q.y);
    if (embed * 0.9 + (length(q.xz) * 0.2 + (hair - 0.55) * (1.2 + 2.4 * embed) + (0.5 - g1.a) * 1.6 + (0.5 - g2.a) * 1.2) * mix(0.5, 1.0, det) > 0.8) { discard; }
  }
  var gw = qrot(i.q, (g1.xyz - 0.5) * 1.4 + (g2.xyz - 0.5) * 1.3);
  gw -= n0 * dot(gw, n0);
  var n = normalize(n0 - gw * mix(0.3, 1.2 + 0.2 * held, det) * loose);
  n = normalize(n + vec3f(0.0, i.l.z * 1.2, 0.0));
  // small porous clods: wide wrap and light passing through, after the ground solver's clod shading
  let comp = i.l.y * 0.6; let nlD = dot(n, L); let sss = u.s.x;
  let wr = clamp(0.008 / i.c.w + 0.2, 0.4, 0.9);
  let diff = max((nlD + wr) / (1.0 + wr), 0.0) * 0.4;
  let Ew = mix(E, vec3f(lum(E)), 0.35);
  let thru = optTrans(i.c.w, comp) * (1.0 - saturate(nlD + 0.2)) * (0.14 + 0.14 * (1.0 - held)) * (0.7 + 1.0 * pow(max(dot(v, -L), 0.0), 3.0)) * sss;
  var dir = Ew * (min(optBrdf(normalize(n + L * max(0.15 - nlD, 0.0)), L, v, comp, 0.8), vec3f(0.6)) * diff + thru);
  let glint = step(0.97, hash13(floor(i.lp.xyz * 16.0))) * pow(saturate(dot(n, normalize(L + v))), 30.0);
  dir = (dir + E * glint * 0.8 * det) * i.l.x;
  let refN = normalize(mix(vec3f(0.0, 1.0, 0.0), i.m.xyz, 0.6 * held));
  let skyO = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let V = 0.75 + 0.25 * i.lp.w;
  var amb = mix(skyIrradiance(normalize(mix(n, refN, 0.3))), skyO, 0.6) * min(optCavity(V, 0.5, comp), vec3f(1.1)) * (0.82 + 0.18 * V);
  let bead = held > 0.3 && held < 0.5;
  amb *= select(0.86 + 0.24 * saturate(n.y * 0.5 + 0.6), 0.7 + 0.6 * saturate(n.y * 0.6 + 0.5), bead) * mix(1.0, 0.82 + 0.36 * grit, det);
  amb += E * max(L.y, 0.0) / PI * 0.1 * exp(-vec3f(0.01) / LD);
  // on the coat, match the brighter, warmer response of white fur
  amb = mix(amb, (lum(amb) * vec3f(1.04, 1.0, 0.97)) * (1.1 + 0.8 * saturate(dot(n, normalize(vec3f(L.x, 1.0, L.z))) * 0.6 + 0.5)) * mix(1.0, 0.7 + 0.6 * grit, det), 0.5 * held + 0.12) * u.s.z * (1.0 - 0.2 * embed);
  setAmbientFraction(amb * 0.35, dir + amb);
  return gOut(dir + amb, i.vel, normalize(n + v * max(0.05 - dot(n, v), 0.0)), 0.7, 1.0);
}
`;

export const OPTICS = /* wgsl */ `
fn saRes(mu: f32) -> f32 { return 1.0 - 0.936 / (1.0 + 7.26 * mu + 7.09 * mu * mu); }
fn optBrdf(n: vec3f, l: vec3f, v: vec3f, comp: f32, rough: f32) -> vec3f {
  let mi = clamp(dot(n, l), 0.06, 1.0); let mo = clamp(dot(n, v), 0.04, 1.0); let c = -dot(l, v);
  let r0 = mix(1.0, ((phaseHG(c, 0.825) + phaseHG(c, 0.5)) / (mi + mo) + saRes(mi) * saRes(mo) / (PI * 0.871)) * PI, 0.5 - 0.2 * rough);
  let k = (9.0 / 49.0) * (1.0 + 2.0 * mi) * (1.0 + 2.0 * mo);
  return (r0 / PI) * exp(-4.0 * vec3f(0.0072, 0.0034, 0.0018) * (1.0 + 0.4 * comp) * k / r0);
}
fn optTrans(t: f32, comp: f32) -> vec3f { return 1.75 / (t / mix(0.004, 0.002, comp) + 1.75) * exp(-t / (LD / (1.0 + comp))); }
fn optCavity(vis: f32, aspect: f32, comp: f32) -> vec3f {
  let deep = clamp(aspect / 2.0, 0.0, 1.0);
  return vis / (1.0 - mix(vec3f(0.95, 0.97, 0.985), vec3f(0.88, 0.93, 0.97), deep) * (1.0 - vis)) * (1.0 - 0.3 * deep);
}
`;

export const SPRAY = /* wgsl */ `
@group(2) @binding(1) var<storage, read> em: array<Em>;
@group(2) @binding(2) var depthT: texture_depth_2d;
@group(2) @binding(3) var<storage, read> dustB: array<vec4f>;
@group(2) @binding(4) var<storage, read> skin: array<vec4f>;
fn corner(i: u32) -> vec2f { return vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0; }
struct TO { @location(0) c: vec4f, @location(1) v: vec2f };
struct QV { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) c0: vec4f, @location(2) @interpolate(flat) c1: vec4f, @location(3) @interpolate(flat) k: vec4f };
// Spray takes the scene's warm key in sun and cool sky fill in shade, at about the ground's brightness.
// Hues are eased only slightly toward neutral.
var<private> bsOn: f32 = 0.0;
var<private> bsSide: f32 = 1.0;
fn snowLight(p: vec3f, gain: f32, up: f32) -> vec3f {
  let g = grid(p); let E = frame.sunColor.rgb; let lE = lum(E);
  let cs = dot(normalize(p - frame.camPos.xyz), frame.sunDir.xyz);
  let vis = sunShadowCheap(p + vec3f(0.0, 0.01, 0.0));
  var tr = 0.35 + 0.65 * exp(-g.y * 0.8);
  var sun = min(media(cs, g.y) * 1.1 + 0.09 * tr, 0.25) * gain;
  if (bsOn > 0.0) {
    // inside the burst the cores shade one another and the far side of the whole
    bsSide = burstLobe(p).y * (0.7 + 0.3 * exp(-g.y * 1.5));
    sun *= mix(1.0, mix(0.35, 1.1, bsSide), saturate(bsOn));
  }
  let s = skyMedia(up, g.w); let ls = lum(s);
  let warm = mix(E, vec3f(lE), 0.35);
  let bounce = lE * max(frame.sunDir.y, 0.0) / PI;
  let c = warm * sun * (0.15 + 0.85 * vis) + mix(s, vec3f(ls), 0.3) * (1.18 + min(0.5 * bounce / max(ls, 1e-4), 0.25));
  let T = fogTransmittance(p);
  return c * T + skyIrradiance(vec3f(0.0, 1.0, 0.0)) * frame.fogColor.rgb * (1.0 - T);
}
fn blurJit(s: u32) -> f32 { return hashUf(s + 6121u); }
fn grain(vi: u32, ii: u32) -> QV {
  var o: QV; o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let gi = ii / ${KG}u + u32(u.a.y); let j = ii % ${KG}u;
  let e = em[gi]; let s = gi * 131u + j * 7u + 1013u;
  let h = r3(s); let h2 = r3(s + 4441u); let h3 = r3(s + 9173u);
  if (h.x > emAmt(e) * u.f.z) { return o; }
  let mode = emMode(e); let arc = mode == 2u; let quick = mode == 1u;
  let u1 = pow(h2.x, 1.3);
  let t = u.a.x - e.p.w - select(h.y * 0.03, u1 * 0.12 + h.y * 0.008, arc);
  var life = 0.7 + 0.3 * h2.z;
  let heavy = mode == 4u; if (heavy) { life = 1.0; }
  if (quick) { life = 0.18 + 0.16 * h2.z; } else if (arc) { life = 0.28 + 0.25 * h2.z; }
  if (t <= 0.0 || t > life) { return o; }
  // power-law radius; the stream's core flies together, a few stragglers scatter
  let r = select(select(0.00045, 0.0004, arc), 0.0008, heavy) / sqrt(1.0 - h.z * select(0.95, 0.955, heavy));
  var k = clamp(0.0014 / r, 1.0, 2.5) + 0.4 + 0.6 * h2.y;
  var v0: vec3f; var p0: vec3f;
  if (arc) {
    // grains leave one after another while the throw swings sideways and slows, drawing a curved ribbon
    k = 1.4 + 0.8 * h2.y;
    let sd = normalize(cross(e.v.xyz, vec3f(0.0, 1.0, 0.0)) + vec3f(1e-4, 0.0, 0.0));
    v0 = (e.v.xyz + sd * length(e.v.xyz) * 0.7 * e.m.x * (u1 - 0.3)) * (1.15 - 0.4 * u1) + gs3(s + 77u) * e.v.w * select(1.0 + 1.5 * r3(s + 5u).y, 4.0, h.y > 0.8);
    p0 = e.p.xyz + gs3(s + 191u) * 0.005;
  } else {
    if (heavy) { k = clamp(0.0012 / r, 0.35, 1.5) + 0.3 * h2.y; }
    if (mode == 3u) { k = clamp(0.001 / r, 0.8, 1.8) + 0.2 + 0.5 * h2.y; }
    // Loose snow lets go in knots: each emitter's grains gather around three knots of
    // shared speed and drift, leaving gaps between them.
    let kn = (j % 3u) + gi * 53u + 211u;
    let kh = r3(kn);
    let uk = select(1.0, 0.8, mode == 3u) * mix(u1, saturate(kh.x + (u1 - 0.5) * (0.25 + 0.5 * kh.y)), 0.55);
    let stray = select(1.0, 2.8, fract(h.x * 37.0) > 0.9);
    let sp = length(e.v.xyz);
    v0 = e.v.xyz * (1.05 - e.m.y * 1.2 * uk) + gs3(kn + 17u) * (e.v.w + 0.03 * sp) * 1.1 + gs3(s + 77u) * (e.v.w * (0.8 + 1.2 * kh.z) * stray + 0.02 * sp);
    p0 = e.p.xyz + gs3(s + 191u) * e.m.x;
    // fines stop early and loft behind the fast grains
    if (h3.x < 0.18 && !heavy) { k = 3.8 + 1.5 * h3.y; v0 = v0 * 0.85 + vec3f(0.0, 0.35, 0.0); }
  }
  if (quick || arc) { k = 2.4 + 1.2 * h2.y; v0 *= 1.2; }   // drag takes the speed out before grains rain down
  bsOn = burstOn(e.p.w);
  if (mode == 6u) { k = 7.0 + 3.0 * h2.y; v0 = e.v.xyz * 1.2 + gs3(s + 77u) * 0.5 + vec3f(0.0, 1.3, 0.0); p0 = e.p.xyz + gs3(s + 191u) * vec3f(0.08, 0.04, 0.08); }
  let p = fly(p0, v0, k, t) + breeze() * t * 0.4;
  if (p.y < e.m.w - 0.01) { return o; }
  let v = flyV(v0, k, t);
  let c = frame.viewProj * vec4f(p, 1.0);
  if (c.w < 0.05) { return o; }
  // Glints from tumbling ice facets: strongest looking toward the sun, where crystals transmit and diffract.
  let cs = dot(normalize(p - frame.camPos.xyz), frame.sunDir.xyz);
  let back = smoothstep(-0.1, 0.9, cs);
  var tw = 0.0;
  if (u.x.x > 0.0 && h3.z < select(0.06, 0.4, arc) * (0.4 + 1.0 * back)) {
    let ph = t * (9.0 + 22.0 * h3.y) + h.x * 200.0 + h3.x * 70.0 + dot(frame.camPos.xyz - p, vec3f(0.7, 1.1, 0.9));
    let lobe = pow(saturate(0.5 + 0.5 * sin(ph)), 5.0);
    tw = lobe * (0.3 + 1.0 * back) * u.x.x * sunShadowCheap(p + vec3f(0.0, 0.01, 0.0)) * (1.0 - 0.5 * saturate(grid(p).y));
  }
  let cb = frame.viewProj * vec4f(p - v * min(u.s.y * select(0.3 + 1.2 * blurJit(s), 0.2 + 0.5 * blurJit(s), heavy), t), 1.0);
  let ppm = frame.proj[1][1] * frame.resolution.y * 0.5 / c.w;
  let rt = r * ppm; let rp0 = clamp(rt, 0.85, 10.0); let rp = rp0 * (1.0 + 0.35 * blurJit(s + 3u) + 0.5 * min(tw, 1.0));
  let mvv = (c.xy / c.w - cb.xy / cb.w) * frame.resolution.xy * 0.5;
  let ml0 = length(mvv);
  let ax = select(vec2f(1.0, 0.0), mvv / max(ml0, 1e-5), ml0 > 1e-3);
  let ml = min(ml0, frame.resolution.y * 0.02);
  let q = corner(vi);
  let half_ = rp + ml * 0.5;
  let off = ax * (q.x * half_ - ml * 0.5) + vec2f(-ax.y, ax.x) * q.y * rp;
  o.pos = c + vec4f(off * frame.resolution.zw * 2.0 * c.w, 0.0, 0.0);
  o.uv = vec2f(q.x * half_ / rp, q.y);
  o.k = vec4f(half_ / rp - 1.0, 0.0, velocityOf(frame.viewProjNJ * vec4f(p, 1.0), frame.prevViewProjNJ * vec4f(p - v * min(frame.misc.y, t) * 0.5, 1.0)));
  let E = frame.sunColor.rgb;
  let col = snowLight(p, 0.7 + 0.8 * h2.y, 0.4 + 0.6 * h2.x) + mix(E, vec3f(lum(E)), 0.3) * tw * 1.3;
  let far_ = mix(7.0, 2.5, smoothstep(500.0, 2500.0, ppm));
  var fade = smoothstep(0.0, 0.015, t) * (1.0 - smoothstep(life * select(select(0.6, 0.4, quick || arc), 0.8, heavy), life, t)) * smoothstep(-0.01, 0.015, p.y - e.m.w);
  if (mode < 5u && bsOn > 0.0 && u.x.y > 0.0) { fade *= mix(1.0, 0.15 + 0.85 * burstLobe(p).x, saturate(u.x.y)); }
  if (mode == 6u) { fade *= min(u.b1.w, 2.0) * 1.4 * smoothstep(0.1, 0.3, t) * (1.0 - smoothstep(u.b1.y - 0.3, u.b1.y, u.a.x)); }
  let cov = min(1.0, (rt * rt) / (rp * rp0) * far_ * u.h.z + min(tw, 1.0) * 0.9);
  let a = cov * pow(rp / half_, 0.8) * fade * select(1.0, 0.6, k > 3.7);
  o.c0 = vec4f(col, a); o.c1 = vec4f(0.0, 0.0, 0.0, -1.0);
  return o;
}
fn puff(vi: u32, ii: u32) -> QV {
  var o: QV; o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let gi = ii / ${KP}u + u32(u.a.y); let j = ii % ${KP}u;
  if (u.f.w < 0.5) { return o; }
  var c = parcel(em[gi], gi, j, u.a.x);
  if (c.w <= 0.0) { return o; }
  bsOn = burstOn(em[gi].p.w);
  if (emMode(em[gi]) == 6u) { bsOn = 0.0; }
  if (bsOn > 0.0 && u.x.y > 0.0 && emMode(em[gi]) < 5u) { c.w *= mix(1.0, 0.12 + 1.6 * burstLobe(c.p).x, saturate(u.x.y)); }
  let cc = frame.viewProj * vec4f(c.p, 1.0);
  if (cc.w < 0.1) { return o; }
  let R_ = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x); let U_ = vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);
  let sv = vec2f(dot(c.span, R_), dot(c.span, U_)); let sl = length(sv);
  let ax = select(vec2f(1.0, 0.0), sv / max(sl, 1e-5), sl > 1e-4);
  let A = R_ * ax.x + U_ * ax.y; let B = U_ * ax.x - R_ * ax.y;
  let q = corner(vi);
  let len_ = c.r + min(sl * 0.9, c.r * 1.6);
  o.pos = frame.viewProj * vec4f(c.p + A * q.x * len_ + B * q.y * c.r, 1.0);
  o.uv = q;
  let lv = normalize(vec2f(dot(frame.sunDir.xyz, A), dot(frame.sunDir.xyz, B)) + vec2f(1e-3, 0.0));
  let toward = (A * lv.x + B * lv.y) * c.r * 0.7;
  o.c0 = vec4f(snowLight(c.p + toward + vec3f(0.0, c.r * 0.4, 0.0), 1.0, 1.0), min(XMASS * c.w / (c.r * len_ * 1.5), 0.4));
  o.c1 = vec4f(snowLight(c.p - toward - vec3f(0.0, c.r * 0.4, 0.0), 0.65, 0.2), c.r);
  o.k = vec4f(lv, hashUf(gi * 13u + j), c.lf);
  return o;
}
// Dust combed along the hair: a faint speckled patch lying in the coat's tangent plane.
fn dustF(vi: u32, ii: u32) -> QV {
  var o: QV; o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let A = dustB[ii * 2u]; let B = dustB[ii * 2u + 1u]; let t = u.a.x;
  if (t < A.y || t > A.z) { return o; }
  let b = u32(A.x) * 5u; let n = normalize(skin[b + 1u].xyz);
  var f = skin[b + 2u].xyz; f = f - n * dot(f, n);
  if (dot(f, f) < 1e-4) { f = cross(n, vec3f(0.31, 0.9, 0.3)); }
  f = normalize(f); let sd = cross(f, n);
  let L0 = B.x; let c = skin[b].xyz + n * A.w + f * L0 * 0.4;
  let v = normalize(frame.camPos.xyz - c);
  let fv = dot(n, v);
  if (fv < 0.15) { return o; }
  let q = corner(vi);
  let wp = c + f * q.x * L0 + sd * q.y * B.y - n * (L0 * 0.15 + B.y * 0.1) + v * 0.006;
  o.pos = frame.viewProj * vec4f(wp, 1.0);
  o.uv = q;
  let E = frame.sunColor.rgb; let L = frame.sunDir.xyz;
  let sky = mix(skyIrradiance(n), skyIrradiance(vec3f(0.0, 1.0, 0.0)), 0.6);
  let vis = sunShadowCheap(c + n * 0.02 + L * 0.02);
  let col = mix(sky, lum(sky) * vec3f(1.04, 1.0, 0.97) * 1.45, 0.5) * u.s.z * (0.85 + 0.2 * saturate(n.y + 0.5)) + mix(E, vec3f(lum(E)), 0.4) * vis * (0.04 + 0.1 * saturate(dot(n, L) + 0.3));
  let px = L0 * frame.proj[1][1] * frame.resolution.y * 0.5 / o.pos.w;
  o.c0 = vec4f(col, B.z * smoothstep(0.0, 0.1, t - A.y) * (1.0 - smoothstep(A.z - 0.08, A.z, t)) * smoothstep(0.15, 0.5, fv));
  o.c1 = vec4f(smoothstep(5.0, 20.0, px), 0.0, 0.0, -2.0);
  o.k = vec4f(0.0, 0.0, B.w, 0.0);
  return o;
}

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> QV {
  if (ii >= 4000000u) { return dustF(vi, ii - 4000000u); }
  let ng = u32(u.a.z) * ${KG}u;
  if (ii < ng) { return grain(vi, ii); }
  return puff(vi, ii - ng);
}
fn cover(i: QV) -> f32 { return (1.0 - smoothstep(0.2, 1.0, length(vec2f(max(abs(i.uv.x) - i.k.x, 0.0), i.uv.y)))) * i.c0.a; }
@fragment fn fs(i: QV) -> TO {
  var o: TO; o.v = vec2f(0.0);
  if (i.c1.w < -1.5) {
    let body = saturate(1.0 - dot(i.uv, i.uv));
    let o2 = i.k.z * 97.0;
    // strands along the flow, broken into specks, thinning toward the tips
    let st = vnoise(vec2f(i.uv.x * 1.5, i.uv.y * 8.0) + o2) * 0.65 + vnoise(vec2f(i.uv.x * 3.0, i.uv.y * 17.0) + o2) * 0.35;
    let gr = vnoise(i.uv * vec2f(12.0, 7.0) + o2 * 1.7);
    let d = body * (1.1 - 0.5 * i.uv.x) * smoothstep(0.35, 0.75, st);
    let fine = smoothstep(0.15, 0.6, d * (0.45 + 1.2 * gr));
    let sd = linearDepth(textureLoad(depthT, vec2i(i.pos.xy), 0)) - 1.0 / i.pos.w;
    let a = mix(saturate(d * 0.8), fine * 0.65, i.c1.x) * i.c0.a * saturate(sd / 0.006 + 0.5);
    o.c = vec4f(i.c0.rgb * a, a); return o;
  }
  if (i.c1.w < 0.0) { let a = cover(i); o.c = vec4f(i.c0.rgb * a, a); return o; }
  let body = saturate(1.0 - dot(i.uv, i.uv));
  let nz = textureSampleLevel(nVol, repeatSmp, vec3f(i.uv * vec2f(0.38, 0.5) + i.k.z * 7.0, i.k.z + i.k.w * 0.3), 0.0).a;
  let gr = textureSampleLevel(nVol, repeatSmp, vec3f(i.uv * vec2f(0.9, 0.6) + i.k.z * 3.1, i.k.z * 5.0), 0.0).a;
  let dn = saturate((body * (0.3 + 1.7 * nz + 0.7 * (gr - 0.4)) - 0.28 - 0.35 * i.k.w) * 1.8) * body * 1.8;
  let sd = linearDepth(textureLoad(depthT, vec2i(i.pos.xy), 0)) - 1.0 / i.pos.w;
  let a = 1.0 - exp(-dn * i.c0.w * saturate((sd + i.c1.w * 0.3) / (i.c1.w * 1.3)));
  o.c = vec4f(mix(i.c1.rgb, i.c0.rgb, saturate(0.5 + 0.6 * dot(i.uv, i.k.xy) + (nz - 0.5) * 0.7)) * a, a); return o;
}
// dense grain cores leave depth and motion so reprojection and focus keep them
@fragment fn fsZ(i: QV) -> @location(0) vec2f { if (cover(i) < 0.3) { discard; } return i.k.zw; }
`;

export function trim(c) {
  const cut = (a, b) => {
    const i = c.indexOf(a),
      j = i >= 0 ? c.indexOf(b, i) : -1;
    if (j > i) c = c.slice(0, i) + c.slice(j);
  };
  cut('fn vnoise3(', '// ---------- encoding');
  cut('const POISSON', '// Cheap single-tap');
  cut('// ---------- BRDF', '// ---------- participating media');
  return c;
}
