import { KG } from './sim.js';
export const GX = 80,
  GY = 48,
  GZ = 80;

const HEAD = /* wgsl */ `
struct rspeedU {
  a: vec4f,   // time, first segment, segment count, master
  b: vec4f,   // wind x, wind z, shutter, grain gain
  c: vec4f,   // grain size, glint, lit gain, shade gain
  d: vec4f,   // face centre, clear radius
  e: vec4f,   // nose, clear radius
  g0: vec4f,  // grid origin, voxel size
  g1: vec4f,  // dust count, dust density, self shadow, debug
  g2: vec4f,  // reference point, cover
  g3: vec4f,  // used grid extent (voxels), steps
  g4: vec4f,  // screen rect min xy max xy (ndc)
  g5: vec4f,  // forward scatter, detail, multiple scatter, depth fade
  g6: vec4f,  // gains for shake, step, launch, saturation
  g7: vec4f,  // march target size, rolloff, 1 in the shake
  g8: vec4f,  // shake: body a, radius
  g9: vec4f,  // body b, ground
  ga: vec4f,  // body c, crispness
  gb: vec4f,  // body d, grain cover
};
@group(2) @binding(0) var<uniform> rsu: rspeedU;
const RS_G = vec3i(${GX}, ${GY}, ${GZ});
const RS_FIX = 2048.0;
fn rspeedLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn rspeedR3(s: u32) -> vec3f { let h = hashU(s); return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0; }
fn rspeedG3(s: u32) -> vec3f { return (rspeedR3(s) + rspeedR3(s ^ 0x9e3779b9u) - 1.0) * 2.2; }
fn rspeedTv(k: f32) -> vec3f { return vec3f(rsu.b.x, -9.81 / k, rsu.b.y); }
fn rspeedFly(p: vec3f, v: vec3f, k: f32, t: f32) -> vec3f { let tv = rspeedTv(k); return p + tv * t + (v - tv) * ((1.0 - exp(-k * t)) / k); }
fn rspeedVel(v: vec3f, k: f32, t: f32) -> vec3f { let tv = rspeedTv(k); return tv + (v - tv) * exp(-k * t); }
fn rspeedIdx(x: vec3i) -> u32 { return u32((x.z * RS_G.y + x.y) * RS_G.x + x.x); }
// Keeps the face clear: 0 where p lies between the eye and the segment from brow to nose.
fn rspeedClearW(p: vec3f, wide: f32) -> f32 {
  if (rsu.d.w <= 0.0) { return 1.0; }
  let ro = frame.camPos.xyz; let q = p - ro; let ql = length(q); let rd = q / ql;
  let A = rsu.d.xyz - ro; let B = rsu.e.xyz - ro; let ab = B - A;
  // closest approach of the view ray to the face segment
  let b = dot(rd, ab); let c = dot(ab, ab); let dd = dot(rd, A); let e = dot(ab, A);
  let den = max(c - b * b, 1e-6);
  let s = saturate((b * dd - e) / den);
  let C = A + ab * s; let tc = dot(C, rd);
  let r = mix(rsu.d.w, rsu.e.w, s);
  let c0 = smoothstep(r * 0.7, r * (1.35 + wide), length(C - rd * tc));
  return mix(c0, 1.0, smoothstep(tc, tc + 0.06 + wide * 0.1, ql));
}
fn rspeedClear(p: vec3f) -> f32 { return rspeedClearW(p, 0.0); }
fn rspeedSegD(p: vec3f, a: vec3f, b: vec3f) -> f32 { let ab = b - a; return length(p - a - ab * saturate(dot(p - a, ab) / max(dot(ab, ab), 1e-6))); }
// distance from the line of the body, tail to head
fn rspeedBodyD(p: vec3f) -> f32 { return min(min(rspeedSegD(p, rsu.g8.xyz, rsu.g9.xyz) * 1.3, rspeedSegD(p, rsu.g9.xyz, rsu.ga.xyz)), rspeedSegD(p, rsu.ga.xyz, rsu.gb.xyz) * 1.2); }
// distance from a view ray to a segment, and how far along the ray
fn rspeedRayD(ro: vec3f, rd: vec3f, a: vec3f, b: vec3f) -> vec2f {
  let A = a - ro; let ab = b - a; let bb = dot(rd, ab); let c = dot(ab, ab); let dd = dot(rd, A); let e = dot(ab, A);
  let s = saturate((bb * dd - e) / max(c - bb * bb, 1e-6)); let C = A + ab * s; let tc = dot(C, rd);
  return vec2f(length(C - rd * tc), tc);
}
`;

export function lightCode(common) {
  const fl = common.includes('fn flLightV(') && common.includes('fn flLandAt(');
  const rl = common.includes('fn rlOpen(');
  const cal = fl
    ? /* wgsl */ `
  let l = flLandAt(p.xz);
  var s = flSurf(p, vec3f(0.0, 1.0, 0.0), vec3f(0.93, 0.95, 0.97)); s.snow = 1.0; s.rough = 0.6; s.f0 = 0.018;
  let o = flLightV(s, v, 1.0, l);
  var dir = o.direct; var amb = o.ambient;
  if (flOn() > 0.0) {
    ${rl ? 'if (flP(92).x > 0.0) { dir *= flP(94).rgb; amb *= flP(95).rgb; }' : ''}
    var gd = flP(28).rgb; if (flP(77).g > 0.0) { gd *= flP(77).rgb; }
    let tot = dir + amb; let fa = saturate(rspeedLum(amb) / max(rspeedLum(tot), 1e-5));
    let tint = mix(gd, flP(29).rgb, fa);
    dir = max(tot * tint - amb * flP(29).rgb, vec3f(0.0)); amb *= flP(29).rgb;
  }`
    : /* wgsl */ `
  let y = max(frame.sunDir.y, 0.06);
  var dir = frame.sunColor.rgb * (0.6 * y + 0.4 * (y + 0.3) / 1.3) / PI; var amb = skyIrradiance(vec3f(0.0, 1.0, 0.0)) * 1.1;`;
  return (
    HEAD +
    /* wgsl */ `
@group(2) @binding(1) var<storage, read_write> rsCal: array<vec4f>;
@compute @workgroup_size(1) fn rspeedCal() {
  let p = rsu.g2.xyz; let v = normalize(frame.camPos.xyz - p);
  ${cal}
  let sat = rsu.g6.w;
  dir = max(mix(vec3f(rspeedLum(dir)), dir, sat), vec3f(0.0));
  rsCal[0] = vec4f(dir, 1.0);
  rsCal[1] = vec4f(amb, 1.0);
}
`
  );
}

const CAL = /* wgsl */ `
@group(2) @binding(1) var<storage, read> rsC: array<vec4f>;
fn rspeedFog(c: vec3f, p: vec3f) -> vec3f { let T = fogTransmittance(p); return c * T + skyIrradiance(vec3f(0.0, 1.0, 0.0)) * frame.fogColor.rgb * (1.0 - T); }
`;

export const SPLAT =
  HEAD +
  /* wgsl */ `
struct rsD { c: vec4f, ax: vec4f, m: vec4f };   // centre, radius | half axis, extinction cross-section | age, 0, 0, 0
@group(2) @binding(1) var<storage, read> rsDust: array<rsD>;
@group(2) @binding(2) var<storage, read_write> rsAcc: array<atomic<u32>>;
@compute @workgroup_size(64) fn rspeedSplat(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let D = rsDust[wg.x]; let vs = rsu.g0.w;
  let r = max(D.c.w, vs * 1.2); let hl = length(D.ax.xyz); let ax = select(vec3f(1.0, 0.0, 0.0), D.ax.xyz / max(hl, 1e-6), hl > 1e-5);
  let ext = vec3f(r) + abs(D.ax.xyz);
  let lo = max(vec3i(floor((D.c.xyz - ext - rsu.g0.xyz) / vs)), vec3i(0));
  let hi = min(vec3i(ceil((D.c.xyz + ext - rsu.g0.xyz) / vs)), RS_G - 1);
  let n = max(hi - lo + 1, vec3i(0)); let tot = u32(n.x * n.y * n.z);
  // kernel (1-d^2)^2 over an ellipsoid: integral 32/105 pi r^2 (r+hl)
  let vol = 0.9575 * r * r * (r + hl);
  let sig = D.ax.w / vol;
  for (var i = li; i < min(tot, 32768u); i += 64u) {
    let ii = i32(i); let x = lo + vec3i(ii % n.x, (ii / n.x) % n.y, ii / (n.x * n.y));
    let q = rsu.g0.xyz + (vec3f(x) + 0.5) * vs - D.c.xyz;
    let al = dot(q, ax); let pe = q - ax * al;
    let d2 = (al * al) / ((r + hl) * (r + hl)) + dot(pe, pe) / (r * r);
    if (d2 >= 1.0) { continue; }
    let w = (1.0 - d2) * (1.0 - d2);
    let f = u32(sig * w * RS_FIX + 0.5);
    if (f == 0u) { continue; }
    let k = rspeedIdx(x) * 2u;
    atomicAdd(&rsAcc[k], f); atomicAdd(&rsAcc[k + 1u], u32(f32(f) * D.m.x));
  }
}
`;

export const LIGHT =
  HEAD +
  CAL +
  /* wgsl */ `
@group(2) @binding(2) var<storage, read> rsAccR: array<u32>;
@group(2) @binding(3) var rsVolW: texture_storage_3d<rgba16float, write>;
@group(2) @binding(4) var rsAuxW: texture_storage_3d<rgba16float, write>;
fn rspeedSig(x: vec3i) -> f32 {
  if (any(x < vec3i(0)) || any(x >= RS_G)) { return 0.0; }
  return f32(rsAccR[rspeedIdx(x) * 2u]) / RS_FIX;
}
fn rspeedPhase(c: f32, g: f32) -> f32 { return mix(phaseHG(c, g), phaseHG(c, -0.25 * g / 0.6), 0.3) * 4.0 * PI; }
@compute @workgroup_size(4, 4, 4) fn rspeedLight(@builtin(global_invocation_id) id: vec3u) {
  let x = vec3i(id); if (any(x >= RS_G)) { return; }
  let k = rspeedIdx(x) * 2u; let raw = f32(rsAccR[k]); let sig = raw / RS_FIX;
  var near = sig;
  if (near <= 0.0) { near = rspeedSig(x + vec3i(1, 0, 0)) + rspeedSig(x - vec3i(1, 0, 0)) + rspeedSig(x + vec3i(0, 1, 0)) + rspeedSig(x - vec3i(0, 1, 0)) + rspeedSig(x + vec3i(0, 0, 1)) + rspeedSig(x - vec3i(0, 0, 1)); }
  if (near <= 0.0) { textureStore(rsVolW, x, vec4f(0.0)); textureStore(rsAuxW, x, vec4f(0.0)); return; }
  let vs = rsu.g0.w; let pc = vec3f(x) + 0.5; let p = rsu.g0.xyz + pc * vs;
  let L = frame.sunDir.xyz;
  var od = sig * 0.5; var d = 0.5;
  for (var i = 0; i < 12; i++) { let st = 1.0 + 0.3 * f32(i); od += rspeedSig(vec3i(floor(pc + L * (d + 0.5 * st)))) * st; d += st; }
  var up = sig * 0.5;
  for (var i = 1; i < 7; i++) { up += rspeedSig(x + vec3i(0, i * 2, 0)) * 2.0; }
  od *= vs * rsu.g1.z; up *= vs * rsu.g1.z;
  let vis = sunShadowCheap(p + L * 0.03 + vec3f(0.0, 0.02, 0.0));
  let cs = dot(normalize(p - frame.camPos.xyz), L);
  // octaves of scattering, each weaker in extinction, weight and direction
  var sc = 0.0; var a = 1.0; var b = 1.0; var g = rsu.g5.x; var norm = 0.0;
  for (var i = 0; i < 4; i++) { sc += b * exp(-od * a) * min(rspeedPhase(cs, g), 3.0); norm += b; a *= 0.5; b *= rsu.g5.z; g *= 0.5; }
  let dir = rsC[0].rgb * rsu.c.z * (sc / norm) * vis;
  var amb = rsC[1].rgb * rsu.c.w * mix(0.8, 1.0, exp(-up * 0.6));
  if (rsu.g7.w > 0.5) { amb = mix(vec3f(rspeedLum(amb)), amb, 0.6) * 1.3; }
  let age = select(0.5, f32(rsAccR[k + 1u]) / max(raw, 1.0), raw > 0.0);
  textureStore(rsVolW, x, vec4f(rspeedFog(dir + amb, p), sig));
  textureStore(rsAuxW, x, vec4f(age, exp(-od) * vis, 1.0, 0.0));
}
`;

export const GRAIN =
  HEAD +
  CAL +
  /* wgsl */ `
struct rsS { p: vec4f, v: vec4f, k: vec4f, m: vec4f, r: vec4f, o: vec4f };
@group(2) @binding(2) var<storage, read> rsSeg: array<rsS>;
@group(2) @binding(3) var<storage, read_write> rsOut: array<vec4f>;
@group(2) @binding(4) var rsAux: texture_3d<f32>;
@group(2) @binding(5) var<storage, read> rsLive: array<u32>;
@compute @workgroup_size(64) fn rspeedGrain(@builtin(global_invocation_id) id: vec3u) {
  let si = id.x / ${KG}u; let j = id.x % ${KG}u;
  if (si >= u32(rsu.a.z)) { return; }
  let o = id.x * 3u; rsOut[o] = vec4f(0.0);
  let gi = rsLive[si]; let S = rsSeg[gi];
  let age = rsu.a.x - S.p.w;
  if (age < 0.0 || age > S.v.w || f32(j) >= S.m.y) { return; }
  let ev = u32(S.r.w + 0.5);
  let gain = rsu.a.w * rsu.g6[min(ev, 2u)];
  if (S.r.z >= gain) { return; }
  let s = gi * 977u + j * 13u + u32(S.m.w);
  let h = rspeedR3(s); let h2 = rspeedR3(s + 4441u); let h3 = rspeedR3(s + 9173u);
  var p: vec3f; var v: vec3f; var r: f32; var fade = 1.0; var kind = 0.0; var tf = age;
  if (S.o.x > 0.5) {
    // intact core: a few lumps tumbling together
    let u = age / max(S.v.w, 1e-3); let rc = mix(S.k.w, S.o.y, u);
    let an = S.o.w * age + h.x * 6.283;
    let off = select(vec3f(cos(an) * 0.55, sin(an) * 0.45, (h.y - 0.5) * 0.9) * rc, vec3f(0.0), j == 0u);
    p = rspeedFly(S.p.xyz, S.v.xyz, S.k.x, age) + off; v = rspeedVel(S.v.xyz, S.k.x, age);
    r = rc * select(0.45 + 0.25 * h.z, 0.8, j == 0u); kind = 1.0;
    fade = smoothstep(0.0, 0.012, age);
  } else if (ev == 0u) {
    // shake: grains strung evenly along the arc of the stroke, each with its own small scatter
    let u = (f32(j) + h.x) / max(S.m.y, 1.0);
    let dl = u * 0.06; tf = age - dl; if (tf < 0.0) { return; }
    let sz = pow(h.z, 3.0);
    r = S.m.x * (0.8 + 0.7 * sz) * rsu.c.x;
    let k1 = S.k.y * mix(1.25, 0.85, sz) * (0.9 + 0.2 * h2.x);
    let sw = S.o.w * (u - 0.4); let cs_ = cos(sw); let sn_ = sin(sw);
    let v0 = vec3f(S.v.x * cs_ - S.v.z * sn_, S.v.y, S.v.x * sn_ + S.v.z * cs_);
    let vr = v0 * (1.2 - 0.65 * u + 0.15 * (h3.y - 0.5)) + rspeedG3(s + 77u) * S.k.z * (0.7 + 1.3 * step(0.85, h3.x));
    let p0 = S.p.xyz + rspeedG3(s + 191u) * S.k.w;
    p = rspeedFly(p0, vr, k1, tf); v = rspeedVel(vr, k1, tf);
    let life = (S.v.w - 0.06) * (0.7 + 0.3 * h2.z);
    fade = smoothstep(0.0, 0.02, tf) * (1.0 - smoothstep(life * 0.45, life, tf)) * smoothstep(-0.005, 0.03, p.y - S.m.z);
    // thin out grains that cross the trunk
    let ro = frame.camPos.xyz; let q = p - ro; let ql = length(q); let rd = q / ql;
    let bd = min(rspeedRayD(ro, rd, rsu.g9.xyz, rsu.ga.xyz).x, rspeedRayD(ro, rd, rsu.ga.xyz, rsu.gb.xyz).x);
    fade *= mix(0.45, 1.0, smoothstep(rsu.g8.w * 0.5, rsu.g8.w * 1.2, bd));
  } else {
    let tr = mix(S.r.x, S.r.y, h.x);
    let off = rspeedG3(s + 191u) * S.k.w * 0.7;
    // heavy-tailed sizes; small grains feel more drag
    let sz = pow(h.z, 2.5);
    r = S.m.x * (0.65 + 0.8 * sz) * rsu.c.x;
    let k1 = S.k.y * mix(1.35, 0.75, sz) * (0.85 + 0.3 * h2.x);
    if (age <= tr) { p = rspeedFly(S.p.xyz, S.v.xyz, S.k.x, age) + off; v = rspeedVel(S.v.xyz, S.k.x, age); tf = 0.0; }
    else {
      let pr = rspeedFly(S.p.xyz, S.v.xyz, S.k.x, tr);
      let kn = gi * 53u + (j % 3u) * 7u;
      let dv = (rspeedG3(kn) * 0.5 + rspeedG3(s + 77u) * (0.9 + select(0.0, 1.2, h3.x > 0.9))) * S.k.z;
      let vr = rspeedVel(S.v.xyz, S.k.x, tr) * (0.75 + 0.4 * h3.y) + dv;
      tf = age - tr; p = rspeedFly(pr, vr, k1, tf) + off; v = rspeedVel(vr, k1, tf);
    }
    let life = S.v.w * (0.75 + 0.25 * h2.z);
    fade = smoothstep(0.0, 0.015, age) * (1.0 - smoothstep(life - min(0.15, life * 0.4), life, age));
    fade *= smoothstep(-0.005, 0.015, p.y - S.m.z);
  }
  fade *= rspeedClear(p) * saturate((gain - S.r.z) * 8.0);
  if (fade <= 0.01) { return; }
  let L = frame.sunDir.xyz; let V = normalize(frame.camPos.xyz - p);
  var vis = sunShadowCheap(p + L * 0.02 + vec3f(0.0, 0.015, 0.0));
  let gq = (p - rsu.g0.xyz) / (rsu.g0.w * vec3f(RS_G));
  var tr_ = 1.0;
  if (rsu.g1.x > 0.0 && all(gq > vec3f(0.0)) && all(gq * vec3f(RS_G) < rsu.g3.xyz)) { let A = textureSampleLevel(rsAux, linearSmp, gq, 0.0); if (A.z > 0.5) { tr_ = mix(0.6, 1.0, A.y); } }
  let cs = dot(-V, L);
  let ph = 0.85 + 0.5 * pow(saturate(cs), 3.0);
  let dir = rsC[0].rgb * rsu.c.z * rsu.b.w; let amb = rsC[1].rgb * rsu.c.w;
  var col = amb + dir * vis * tr_ * ph * (0.7 + 0.6 * h2.y);
  if (ev == 0u) { col = amb * 1.3 + dir * vis * tr_ * ph * (0.7 + 1.0 * h2.y); }
  // glint: a tumbling ice facet flashing as it turns through the mirror direction. Only in sun.
  var tw = 0.0;
  if (kind < 0.5 && h3.z < select(0.45, 0.55, ev == 0u) * S.o.z && vis > 0.02) {
    let spin = 14.0 + 26.0 * h3.y; let phs = age * spin + h.y * 40.0;
    let ax = normalize(rspeedG3(s + 31u) + 1e-3);
    let t1 = normalize(cross(ax, vec3f(0.3, 0.9, 0.31))); let t2 = cross(ax, t1);
    let H = normalize(L + V);
    let n = normalize(mix(t1 * cos(phs) + t2 * sin(phs), H, 0.55));
    tw = pow(saturate(abs(dot(n, H))), select(40.0, 30.0, ev == 0u)) * rsu.c.y * smoothstep(0.15, 0.7, vis) * tr_;
    let E = frame.sunColor.rgb;
    col += mix(E, vec3f(rspeedLum(E)), select(0.35, 0.7, ev == 0u)) * tw * 1.2;
  }
  rsOut[o] = vec4f(p, r);
  rsOut[o + 1u] = vec4f(v, fade);
  rsOut[o + 2u] = vec4f(rspeedFog(col, p), select(min(tw, 1.0), -1.0 - h.x, kind > 0.5));
}
`;

const OUT = /* wgsl */ `
struct rsT { @location(0) c: vec4f, @location(1) v: vec2f };
`;

export const DRAWG =
  HEAD +
  OUT +
  /* wgsl */ `
@group(2) @binding(1) var<storage, read> rsIn: array<vec4f>;
@group(2) @binding(2) var<storage, read> rsC2: array<vec4f>;
struct rsV { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) k: vec4f, @location(3) @interpolate(flat) m: vec4f };
@vertex fn rspeedVsG(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> rsV {
  var o: rsV; o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let A = rsIn[ii * 3u]; if (A.w <= 0.0) { return o; }
  let B = rsIn[ii * 3u + 1u]; let C = rsIn[ii * 3u + 2u];
  let c = frame.viewProj * vec4f(A.xyz, 1.0); if (c.w < 0.05) { return o; }
  let core = C.w < 0.0; let tw = max(C.w, 0.0);
  let ppm = frame.proj[1][1] * frame.resolution.y * 0.5 / c.w;
  let rt = A.w * ppm; let rp0 = clamp(rt, 0.9, 14.0); let rp = rp0 * (1.0 + 0.5 * tw) * select(1.0, 1.25, core);
  let cb = frame.viewProj * vec4f(A.xyz - B.xyz * rsu.b.z * select(1.0, 0.4, core), 1.0);
  let mv = (c.xy / c.w - cb.xy / cb.w) * frame.resolution.xy * 0.5; let ml0 = length(mv);
  let ax = select(vec2f(1.0, 0.0), mv / max(ml0, 1e-5), ml0 > 1e-3);
  let ml = min(ml0, frame.resolution.y * 0.012);
  let hf = rp + ml * 0.5;
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let o2 = ax * (q.x * hf - ml * 0.5) + vec2f(-ax.y, ax.x) * q.y * rp;
  o.pos = c + vec4f(o2 * frame.resolution.zw * 2.0 * c.w, 0.0, 0.0);
  o.uv = vec2f(q.x * hf / rp, q.y);
  let far_ = mix(5.0, 2.5, smoothstep(400.0, 2000.0, ppm));
  let shk = rsu.g7.w > 0.5;
  let cov = min(1.0, rt * rt / (rp0 * rp0) * far_ * rsu.g2.w * select(1.0, rsu.gb.w, shk) + tw * 0.9);
  o.c = vec4f(C.rgb, cov * pow(rp / hf, select(0.6, 0.75, shk)) * B.w);
  o.k = vec4f(hf / rp - 1.0, select(0.0, -C.w, core), velocityOf(frame.viewProjNJ * vec4f(A.xyz, 1.0), frame.prevViewProjNJ * vec4f(A.xyz - B.xyz * min(frame.misc.y, 0.03) * 0.4, 1.0)));
  let Rv = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x); let Uv = vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);
  let key = normalize(frame.sunDir.xyz + vec3f(0.0, 0.4, 0.0));
  let lv = vec2f(dot(key, Rv), dot(key, Uv));
  o.m = vec4f(dot(lv, ax), dot(lv, vec2f(-ax.y, ax.x)), rp, 0.0);
  return o;
}
fn rspeedCov(i: rsV) -> f32 {
  let d = vec2f(max(abs(i.uv.x) - i.k.x, 0.0), i.uv.y); let l = length(d);
  if (i.k.y > 0.5) { let n = vnoise(i.uv * 2.5 + i.k.y * 40.0); return (1.0 - smoothstep(0.55, 0.95, l + (n - 0.5) * 0.5)) * (1.0 - smoothstep(0.85, 1.0, l)) * i.c.a; }
  return (1.0 - smoothstep(0.3, 1.0, l)) * i.c.a;
}
@fragment fn rspeedFsG(i: rsV) -> rsT {
  var o: rsT; o.v = vec2f(0.0);
  let a = rspeedCov(i); var c = i.c.rgb;
  if (i.k.y > 0.5) { let e = vec2f(i.uv.x / (1.0 + i.k.x), i.uv.y); c = mix(min(rsC2[1].rgb * rsu.c.w, c), c * 1.1, saturate(0.6 + 0.8 * dot(e, i.m.xy))); }
  if (rsu.g1.w > 0.5) { c = select(vec3f(0.0), vec3f(1.0), rsu.g1.w > 2.5); if (rsu.g1.w < 2.5) { discard; } }
  o.c = vec4f(c * a, a); return o;
}
@fragment fn rspeedFsZ(i: rsV) -> @location(0) vec2f { if (rsu.g1.w > 0.5 || rspeedCov(i) < 0.35) { discard; } return i.k.zw; }
`;

export const MARCH =
  HEAD +
  OUT +
  /* wgsl */ `
@group(2) @binding(1) var rsVol: texture_3d<f32>;
@group(2) @binding(2) var rsAux: texture_3d<f32>;
@group(2) @binding(3) var rsNoise: texture_3d<f32>;
@group(2) @binding(4) var rsDepth: texture_depth_2d;
struct rsM { @builtin(position) pos: vec4f };
@vertex fn rspeedVsM(@builtin(vertex_index) vi: u32) -> rsM {
  var o: rsM; let q = vec2f(f32(vi & 1u), f32(vi >> 1u));
  o.pos = vec4f(mix(rsu.g4.xy, rsu.g4.zw, q), 0.5, 1.0); return o;
}
// shake: narrow strands with a crisp, broken edge
fn rspeedWisp(p: vec3f, a: f32, age: f32, drift: vec3f) -> f32 {
  let w = (p - drift) * 7.0;
  let n1 = textureSampleLevel(rsNoise, repeatSmp, w, 0.0);
  let n2 = textureSampleLevel(rsNoise, repeatSmp, w * 2.9 + (n1.rgb - 0.5) * 0.4, 0.0).a;
  let body = a / (a + 2.5);
  let nz = (n1.a - 0.5) * 1.0 + (n2 - 0.5) * 1.4;
  let er = 0.4 + 0.3 * age; let soft = mix(0.4, 0.1, rsu.ga.w) + 0.12 * age;
  return a * smoothstep(er - soft, er + soft, body + nz * 0.7) * 1.7;
}
@fragment fn rspeedFsM(i: rsM) -> @location(0) vec4f {
  let uv = i.pos.xy / rsu.g7.xy;
  let ro = frame.camPos.xyz; let rd = normalize(worldFromDepth(uv, 0.5) - ro);
  let vs = rsu.g0.w; let lo = rsu.g0.xyz; let hi = lo + rsu.g3.xyz * vs;
  let inv = 1.0 / select(rd, vec3f(1e-6), abs(rd) < vec3f(1e-6));
  let ta = (lo - ro) * inv; let tb = (hi - ro) * inv;
  let tn = min(ta, tb); let tx = max(ta, tb);
  var t0 = max(max(tn.x, tn.y), max(tn.z, 0.0)); var t1 = min(min(tx.x, tx.y), tx.z);
  let sd = linearDepth(textureLoad(rsDepth, vec2i(uv * frame.resolution.xy), 0)) / max(dot(rd, frame.camFwd.xyz), 1e-3);
  t1 = min(t1, sd);
  if (t1 <= t0) { return vec4f(0.0); }
  let shk = rsu.g7.w > 0.5;
  var keep = 1.0;
  if (shk) {
    // no veil over the body: drop powder on rays that meet the fox, and ease it near the outline
    let S = ro + rd * sd; let rb = rsu.g8.w;
    let onB = (1.0 - smoothstep(rb * 1.5, rb * 2.2, rspeedBodyD(S))) * smoothstep(0.03, 0.08, S.y - rsu.g9.w);
    let bd = min(min(rspeedRayD(ro, rd, rsu.g8.xyz, rsu.g9.xyz).x * 1.3, rspeedRayD(ro, rd, rsu.g9.xyz, rsu.ga.xyz).x), rspeedRayD(ro, rd, rsu.ga.xyz, rsu.gb.xyz).x * 1.2);
    keep = (1.0 - onB) * smoothstep(rb * 0.6, rb * 1.15, bd);
    if (keep < 0.01) { return vec4f(0.0); }
  }
  let N = i32(rsu.g3.w);
  let dt = max((t1 - t0) / f32(N), vs * 0.6);
  let n = min(N, i32(ceil((t1 - t0) / dt)));
  let jit = ignT(i.pos.xy);
  let sc = 1.0 / (vs * vec3f(RS_G));
  let drift = vec3f(rsu.b.x, -0.1, rsu.b.y) * rsu.a.x;
  var T = 1.0; var acc = vec3f(0.0);
  for (var s = 0; s < n; s++) {
    let t = t0 + (f32(s) + jit) * dt;
    let p = ro + rd * t; let g = (p - lo) * sc;
    let V = textureSampleLevel(rsVol, linearSmp, g, 0.0);
    if (V.a < 0.02) { continue; }
    let A = textureSampleLevel(rsAux, linearSmp, g, 0.0);
    let col = V.rgb / max(A.z, 0.05); let age = A.x / max(A.z, 0.05); let lit = A.y / max(A.z, 0.05);
    if (shk) {
      let sg = rspeedWisp(p, V.a, age, drift) * rspeedClearW(p, 1.2) * saturate((sd - t) / rsu.g5.w);
      if (sg <= 0.0) { continue; }
      // relief inside the strand: the side facing the sun is brighter
      let q2 = p + frame.sunDir.xyz * 0.018;
      let a2 = textureSampleLevel(rsVol, linearSmp, (q2 - lo) * sc, 0.0).a;
      let s2 = rspeedWisp(q2, a2, age, drift);
      let rel = mix(1.25, 0.7, saturate(s2 / 8.0));
      let a = 1.0 - exp(-sg * dt);
      acc += T * a * col * mix(1.0, rel, saturate(lit * 1.5)); T *= 1.0 - a;
      continue;
    }
    let w = (p - drift) * 3.0;
    let n1 = textureSampleLevel(rsNoise, repeatSmp, w, 0.0);
    let n2 = textureSampleLevel(rsNoise, repeatSmp, w * 2.7 + (n1.rgb - 0.5) * 0.4, 0.0).a;
    // erode the thin rim, keep the cores; crisper where young and lit, softer as it disperses
    let body = V.a / (V.a + 1.2);
    let nz = (n1.a - 0.5) * 1.4 + (n2 - 0.5) * 1.1 ;
    let er = 0.3 + 0.4 * age;
    let soft = mix(0.55, 0.25, lit * (1.0 - age));
    let m = smoothstep(er - soft * 0.6, er + soft, body + nz * 0.7 + 0.1);
    let sig = V.a * mix(1.0, m * 1.8, saturate(rsu.g5.y)) * rspeedClearW(p, 1.2) * saturate((sd - t) / rsu.g5.w);
    let a = 1.0 - exp(-sig * dt);
    acc += T * a * col; T *= 1.0 - a;
    if (T < 0.05) { break; }
  }
  // long sight lines through stacked parcels roll off, so the veil stays thin
  let A0 = 1.0 - T; let cap = rsu.g7.z;
  let tau = -log(max(T, 1e-3)); let A1 = cap * (1.0 - exp(-tau / cap)) * keep;
  return vec4f(acc * (A1 / max(A0, 1e-5)), A1);
}
`;
export const COMP =
  HEAD +
  OUT +
  /* wgsl */ `
@vertex fn rspeedVsM(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return vec4f(mix(rsu.g4.xy, rsu.g4.zw, vec2f(f32(vi & 1u), f32(vi >> 1u))), 0.5, 1.0); }
@group(2) @binding(1) var rsHalf: texture_2d<f32>;
@fragment fn rspeedFsC(@builtin(position) pos: vec4f) -> rsT {
  var o: rsT; o.v = vec2f(0.0);
  o.c = textureSampleLevel(rsHalf, linearSmp, pos.xy * frame.resolution.zw, 0.0);
  if (rsu.g1.w > 0.5) { o.c = vec4f(vec3f(o.c.a), 1.0); }
  return o;
}
`;
