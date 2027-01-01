//
//
import { wispCommon, wispParcel, wispComp } from './wisp-look.js';
export const fwCommon = (NS, G) => /*wgsl*/ `
struct FWU {
  o: vec4f,      // origin, time
  ax: vec4f,     // trail axis, count
  az: vec4f,     // cross axis, near
  ex: vec4f,     // volume mapping
  res: vec4f,    // target w, h, metres per pixel at 1 m, on
  g: array<vec4f, ${Math.ceil(G.length / 4)}>,
  refs: array<vec4f, 4>,
  hd: array<vec4f, 8>,
  sp: array<vec4f, ${NS}>,   // cy, cz, hy, hz
  sa: array<vec4f, ${NS}>,   // cluster strength, radius, progress, late
  sb: array<vec4f, ${NS}>,   // ageing, burst, working, age
};
@group(1) @binding(0) var<uniform> fw: FWU;
${G.map((k, i) => `fn g_${k}() -> f32 { return fw.g[${i >> 2}][${i & 3}]; }`).join('\n')}
fn fwLoc(p: vec3f) -> vec3f { let d = p - fw.o.xyz; return vec3f(dot(d, fw.ax.xyz), d.y, dot(d, fw.az.xyz)); }
fn fwU(x: f32) -> f32 { return log(1.0 + max(x - fw.ex.x, -fw.ex.z * 0.9) / fw.ex.z) * fw.ex.w; }
fn fwSp(u: f32) -> vec4f { let f = clamp(u * ${NS}.0 - 0.5, 0.0, ${NS - 1}.0 - 0.002); let i = u32(f); return mix(fw.sp[i], fw.sp[i + 1u], f - f32(i)); }
fn fwSa(u: f32) -> vec4f { let f = clamp(u * ${NS}.0 - 0.5, 0.0, ${NS - 1}.0 - 0.002); let i = u32(f); return mix(fw.sa[i], fw.sa[i + 1u], f - f32(i)); }
${wispCommon(NS)}
fn fwG(p: vec3f) -> vec3f { let l = fwLoc(p); let u = fwU(l.x); let s = fwSp(u); return vec3f(u, 0.5 + 0.5 * (l.y - s.x) / s.z, 0.5 + 0.5 * (l.z - s.y) / s.w); }
fn fwIn(g: vec3f) -> bool { return all(g > vec3f(0.0)) && all(g < vec3f(1.0)); }
struct FWA { c: vec4f, d: vec4f, k: vec4f, m: vec4f, v: vec4f, e: vec4f };
// c: centre, radius | d: downwind xyz, age | k: seed, peel weight, trail weight, stage | m: length, two ranks, wave | v: velocity
// e: two ranks, veil
struct FWP { c: vec4f, col: vec4f, t: vec4f, s: vec4f, l: vec4f };
// c: centre, radius | col: lit rgb, tau | t: tangent xyz, stretch | s: tile, erosion, trailing, spin | l: shaded rgb, light bias
`;

export const fwSim = (fogA) => /*wgsl*/ `
@group(1) @binding(1) var<storage, read> anc: array<FWA>;
@group(1) @binding(2) var<storage, read_write> outp: array<FWP>;
@group(1) @binding(3) var fD: texture_3d<f32>;
@group(1) @binding(4) var fL: texture_3d<f32>;
@group(1) @binding(5) var fW: texture_3d<f32>;
@group(1) @binding(6) var fB: texture_2d<f32>;
@group(1) @binding(7) var fZ: texture_2d<f32>;

fn fwH(n: u32) -> u32 { var x = n * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return (x >> 22u) ^ x; }
fn fwR(n: u32) -> f32 { return f32(fwH(n) & 0xffffffu) / 16777216.0; }
fn fwR3(n: u32) -> vec3f { return vec3f(fwR(n), fwR(n + 7919u), fwR(n + 104729u)); }
fn fwDens(p: vec3f) -> f32 { let g = fwG(p); if (!fwIn(g)) { return 0.0; } return textureSampleLevel(fD, sLin, g, 0.0).x; }
fn fwLit(p: vec3f) -> vec4f { let g = fwG(p); if (!fwIn(g)) { return vec4f(0.0); } return textureSampleLevel(fL, sLin, g, 0.0); }
fn fwCurl(p: vec3f) -> vec3f { return (textureSampleLevel(fW, sRep, p, 0.0).xyz * 2.0 - 1.0) * 2.86; }
fn fwRot(v: vec3f, a: vec3f, t: f32) -> vec3f { let c = cos(t); return v * c + cross(a, v) * sin(t) + a * dot(a, v) * (1.0 - c); }
fn fwBasis(f: vec3f) -> mat3x3f { let r = normalize(cross(f, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(f.y) > 0.95))); return mat3x3f(r, cross(r, f), f); }

var<workgroup> sh: array<vec4f, 192>;
var<workgroup> pal: array<vec4f, 4>;
var<workgroup> env: array<f32, 16>;
var<workgroup> env2: array<f32, 16>;
fn fwCov(p: vec3f, cz: f32, R: f32) -> f32 {
  let q = frame.viewProj * vec4f(p, 1.0);
  let uv = vec2f(q.x / q.w * 0.5 + 0.5, 0.5 - q.y / q.w * 0.5);
  let uc = clamp(uv, vec2f(0.002), vec2f(0.998));
  let a = textureSampleLevel(fB, sLin, uc, 0.0).a;
  let z = textureLoad(fZ, vec2i(uc * fw.res.xy), 0).z;
  return a * (1.0 - smoothstep(4.0 * R + 3.0, 8.0 * R + 6.0, abs(1.0 / max(z, 1e-5) - cz)));
}

// one tap of the drawn body around a centre
fn fwTap(c: vec4f, i: u32, n: u32, rad: f32) -> vec4f {
  let toC = c.xyz - frame.camPos.xyz; let d = max(length(toC), 0.5); let B = fwBasis(toC / d);
  let a = f32(i) * 2.39996; let r = sqrt((f32(i) + 0.5) / f32(n)) * rad * c.w;
  let q = frame.viewProj * vec4f(c.xyz + (B[0] * cos(a) + B[1] * sin(a)) * r, 1.0);
  if (q.w < 0.3) { return vec4f(0.0); }
  let uv = vec2f(q.x / q.w * 0.5 + 0.5, 0.5 - q.y / q.w * 0.5);
  let edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  if (edge <= 0.0) { return vec4f(0.0); }
  let b = textureSampleLevel(fB, sLin, uv, 0.0);
  let z = textureLoad(fZ, vec2i(uv * fw.res.xy), 0).z;
  let near_ = 1.0 - smoothstep(3.0 * c.w + 2.0, 6.0 * c.w + 4.0, abs(1.0 / max(z, 1e-5) - q.w));
  let w = smoothstep(0.15, 0.7, b.a) * near_ * smoothstep(0.0, 0.06, edge);
  return vec4f(b.rgb / max(b.a, 1e-3), w);
}
fn fwTone(c: vec3f) -> vec3f {
  let e = max(frame.tm.y, 0.05); let y = max(lum(c) * e, 1e-4);
  var yn = y; if (y > 1.2) { yn = 1.2 + (y - 1.2) / (1.0 + (y - 1.2) / 1.5); }
  if (yn > 1.8) { yn = 1.8 + (yn - 1.8) / (1.0 + (yn - 1.8) / 1.6); }
  return c * (yn / y);
}

@compute @workgroup_size(64) fn fwSim(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let A = anc[wg.x];
  let C = A.c.xyz; let R = A.c.w;
  // palette of the body: local taps, taps along the dense stretch, and the light volume
  let tl = fwTap(A.c, li, 64u, 1.25);
  let rf = fw.refs[li & 3u];
  let tg = fwTap(rf, li >> 2u, 16u, 1.1);
  let an = f32(li) * 2.39996; let hz = 1.0 - 2.0 * (f32(li) + 0.5) / 64.0; let hr = sqrt(max(1.0 - hz * hz, 0.0));
  let lv = fwLit(C + vec3f(cos(an) * hr, hz, sin(an) * hr) * R * 0.7);
  sh[li] = tl; sh[64u + li] = tg; sh[128u + li] = lv;
  workgroupBarrier();
  if (li < 3u) {
    var acc = vec4f(0.0);
    for (var i = 0u; i < 64u; i++) { let s = sh[li * 64u + i]; if (li < 2u) { acc += vec4f(s.rgb * s.a, s.a); } else { acc += s; } }
    pal[li] = acc;
  }
  workgroupBarrier();
  if (li < 2u) {
    // lit and shaded tones of that palette
    let m = pal[li]; let my = max(lum(m.rgb / max(m.a, 1e-4)), 1e-4);
    var hi = vec4f(0.0); var lo = vec4f(0.0);
    for (var i = 0u; i < 64u; i++) {
      let s = sh[li * 64u + i]; let q = clamp(lum(s.rgb) / my, 0.2, 4.0); let q2 = q * q;
      hi += vec4f(s.rgb, 1.0) * (s.a * q2 * q2); lo += vec4f(s.rgb, 1.0) * (s.a / (q2 * q));
    }
    sh[li * 64u] = vec4f(hi.rgb / max(hi.a, 1e-6), m.a); sh[li * 64u + 1u] = vec4f(lo.rgb / max(lo.a, 1e-6), m.a);
  }
  workgroupBarrier();
  if (li == 0u) {
    let V = normalize(C - frame.camPos.xyz); let dist = distance(C, frame.camPos.xyz);
    let vm = pal[2]; let vis = sunAtt(C) * sunVisVolume(C);
    var base: vec3f;
    if (vm.a > 0.5) { base = vm.rgb / vm.a; } else { base = (ambientAvg(C) * 1.3 + vec3f(lum(frame.sunE.rgb)) * 0.22 * vis); }
    let fg = fogInt(frame.camPos.xyz, V, dist, 2, 0.5);
    base = fwTone(finite3(${fogA ? 'fogApply(base, fg, frame.camPos.xyz, V, dist)' : '(base * fg.a + fg.rgb)'}));
    var hi = base * 1.35; var lo = base * 0.4;
    let gw = smoothstep(0.5, 6.0, sh[64].a);
    hi = mix(hi, sh[64].rgb, gw); lo = mix(lo, sh[65].rgb, gw);
    let lw = smoothstep(1.0, 14.0, sh[0].a) * g_loc();
    hi = mix(hi, max(sh[0].rgb, hi * 0.75), lw); lo = mix(lo, sh[1].rgb, lw);
    // never let a poor sample turn the shreds dark
    let e_ = max(frame.tm.y, 0.05); let hy = max(lum(hi), 1e-4);
    hi *= clamp(hy * e_, 1.2, 2.6) / (hy * e_);
    let ly = max(lum(lo), 1e-4); lo *= clamp(ly, lum(hi) * 0.25, lum(hi) * 0.6) / ly;
    pal[0] = vec4f(hi, 0.0);
    pal[1] = vec4f(lo, vis);
  }

  let toC = C - frame.camPos.xyz; let dc = max(length(toC), 0.5); let VB = fwBasis(toC / dc);
  let cq = frame.viewProj * vec4f(C, 1.0);
  if (li < 16u) {
    // reach of the drawn body in sixteen directions around the anchor
    let a = f32(li) / 16.0 * 6.2832; let dir = VB[0] * cos(a) + VB[1] * sin(a);
    var acc = 0.0; var run = 1.0; let stp = 3.2 / 16.0;
    for (var i = 0; i < 16; i++) {
      let cv = smoothstep(0.2, 0.7, fwCov(C + dir * (R * stp * (f32(i) + 0.5)), cq.w, R));
      acc += cv * run * stp;
      if (i > 2) { run *= mix(0.55, 1.0, cv); }
    }
    env[li] = acc;
  }
  workgroupBarrier();
  if (li < 16u) {
    let cuv = abs(cq.xy / max(cq.w, 0.01));
    let ok = select(0.0, 1.0 - smoothstep(0.9, 1.15, max(cuv.x, cuv.y)), cq.w > 0.5);
    let e = 0.5 * env[li] + 0.25 * (env[(li + 1u) & 15u] + env[(li + 15u) & 15u]);
    let c0 = smoothstep(0.2, 0.6, env[0] + env[4] + env[8] + env[12]);
    env2[li] = mix(1.1, clamp(e, 0.6, 2.6), ok * c0 * g_fit());
  }
  workgroupBarrier();
  if (li >= 6u) { return; }

  // li 0: a shred peeling off the outline; li 1: a shred trailing where the tail comes apart; 2, 3: a diffuse veil around some of them
  let kindI = li & 1u; let echo = li >= 2u;
  let ts = u32(A.k.x) * 977u + kindI * 131u;
  let h1 = fwR3(ts); let h2 = fwR3(ts + 3u); let h3 = fwR3(ts + 7u + li * 3u);
  let age = A.d.w; let D = A.d.xyz; let up = vec3f(0.0, 1.0, 0.0);
  let sg = A.k.w; let len = A.m.x;
  let nearV = g_near();
  // downwind in the view plane
  var d2 = vec2f(dot(D, VB[0]), dot(D, VB[1]));
  let dl = length(d2);
  d2 = normalize(d2 + vec2f(0.0, 0.15) + vec2f(1e-3, 0.0));
  let side = clamp(d2.x * 2.5, -1.0, 1.0);
  let mid_ = clamp(0.5 * (env2[4] - env2[12]) * R, -0.5 * len, 0.5 * len); let hh = min(clamp(0.5 * (env2[4] + env2[12]) * R, R * 0.8, R * 1.6), len * mix(1.0, 0.75, g_near()) * (1.0 - 0.2 * g_far()));
  let sgn = select(-1.0, 1.0, h2.y > 0.5);
${wispParcel}
  var p: vec3f; var f2: vec2f; var w: f32; var ero: f32; var kind: u32; var curlUp = 1.0; var sc = 1.0;
  if (kindI == 0u) {
    // from straight up toward downwind; up close also further round
    let u = A.e.y;
    let phi = mix(mix(0.0 + 0.5 * g_far(), 0.8, nearV), mix(1.3, 1.8, nearV), u) * select(side, sgn, abs(side) < 0.3);
    let ang = 1.5708 - phi;
    let n2 = vec2f(cos(ang), sin(ang));
    let fb = fract(ang / 6.2832 + 1.0) * 16.0; let ib = u32(fb) & 15u;
    let er = min(min(mix(env2[ib], env2[(ib + 1u) & 15u], fract(fb)), 1.8), len * 1.4 / R);
    let grow = saturate(sg); let off = max(sg - 0.6, 0.0);
    f2 = normalize(n2 + d2 * g_lean() + vec2f(0.0, 0.25) + (h1.xy - 0.5) * 0.7);
    sc = mix(0.55, 1.0, grow);
    let root = n2 * R * er * g_shell();
    let c2 = root + f2 * len * (0.36 * sc + g_reach() * min(off, 1.2) * (0.4 + 0.6 * h2.z));
    p = C + VB[0] * c2.x + VB[1] * c2.y + VB[2] * (h1.z - 0.5) * 0.6 * R;
    w = A.k.y; ero = 0.1 + 0.4 * saturate(sg - 0.5);
    kind = select(select(select(0u, 1u, h2.x > 0.35), 2u, h2.x > 0.6), 3u, h2.x > 0.75);
    // roll over downwind
    curlUp = select(-1.0, 1.0, (f2.x * d2.y - f2.y * d2.x) > 0.0);
  } else {
    let u = A.e.x;
    let late = max(sg - 1.0, 0.0);
    let sp = 1.0 + g_spread() * min(late, 1.5);
    // where the top of the body leaves the frame, shreds gather in the part that shows
    var top = 1.1;
    if (cq.w > 0.5) {
      let q1 = frame.viewProj * vec4f(C + VB[1] * (mid_ * 0.7 + hh * sp), 1.0); let q0 = frame.viewProj * vec4f(C + VB[1] * mid_ * 0.7, 1.0);
      let y0 = q0.y / q0.w; let dy = max(q1.y / q1.w - y0, 1e-3);
      top = clamp((0.9 - y0) / dy, 0.0, 1.1);
    }
    let hi_ = max(min(top, mix(1.3, 1.1, nearV)), 0.3 - 0.3 * nearV);
    // while the body is whole shreds ride its upper rim; behind its end they fill the section
    let lo2 = mix(mix(min(0.8, hi_ - 0.3), -g_low(), smoothstep(0.3, 1.0, late)), -g_low(), nearV);
    let lv = mix(lo2, hi_, u);
    let nrm = vec2f(-d2.y, d2.x) * select(1.0, -1.0, d2.x < 0.0);
    let c2 = vec2f(0.0, mid_ * 0.7) + nrm * (lv * hh * sp) + vec2f(0.0, g_rise() * hh * 0.5 * late * (0.4 + h2.z)) + d2 * ((h1.x - 0.5) * 0.4 - 0.15 * (1.0 - nearV)) * len;
    p = C + VB[0] * c2.x + VB[1] * c2.y + VB[2] * (h1.z - 0.5) * R;
    let tl = (h1.y - 0.5) * 2.0 * g_tilt() + 0.25 * lv + 0.12;
    let base = atan2(d2.y, d2.x) + tl * select(1.0, -1.0, d2.x < 0.0);
    f2 = vec2f(cos(base), sin(base));
    w = A.k.z; ero = 0.15 + 0.6 * saturate((sg - 1.2) / 1.8);
    sc = mix(1.1, 0.9, saturate(sg - 2.0));
    kind = select(u32(h2.x * 3.3), 3u, h2.x > 0.9);
    curlUp = sgn;
  }
  var rad = len * sc * 0.68;
  // nothing strays far below the body
  p.y = max(p.y, C.y + mid_ * 0.7 - hh * (g_low() + mix(0.0, 0.3, nearV)) + len * 0.08 * (1.0 - nearV));
  var F = VB[0] * f2.x + VB[1] * f2.y;
  // mostly thin, a few denser cores
  var tau = w * g_dens() * mix(0.75, 1.3, h2.z);
  if (echo) {
    p += (VB[0] * d2.x + VB[1] * (d2.y + 0.1)) * len * 0.25;
    rad *= 1.3; tau = w * g_dens() * g_echo() * A.e.z; kind = 2u; ero = 0.0;
  }
  // slow shared drift
  let ch = p - A.v.xyz * age;
  p += (fwCurl(ch / mix(mix(160.0, 50.0, g_near()), 400.0, g_far())) * 0.5 + (fwR3(ts + 11u) - 0.5) * 2.4) * len * g_turb();

  let toP = p - frame.camPos.xyz; let dist = length(toP); let V = toP / dist;
  let L = frame.sunDir.xyz; let mu = dot(V, L);
  let rel = dot(p - C - VB[1] * mid_, VB[1]) / max(hh, 0.5);
  var sh_ = g_bias() + g_form() * clamp(rel - 0.3, -1.2, 1.0) + (h1.z - 0.5) * g_vary();
  var od = 0.0;
  for (var i = 0; i < 4; i++) { let t = R * (0.3 + 0.55 * f32(i)); od += fwDens(p + L * t) * R * 0.55; }
  sh_ -= g_shadow() * (1.0 - exp(-od * 0.5));
  sh_ += g_glow() * smoothstep(0.0, 0.8, mu);
  var col = mix(pal[0].rgb, vec3f(lum(pal[0].rgb)), 0.5) * vec3f(1.02, 1.0, 0.98) * g_gain();
  let lo_c = mix(pal[1].rgb, vec3f(lum(pal[1].rgb)), 0.5);
  let shade = mix(lo_c, lum(col) * g_shade() * vec3f(0.9, 0.98, 1.12), 0.6) * g_gain();
  tau *= smoothstep(1.0, 4.0, dist - rad) * mix(0.6, 1.0, saturate(dl * 2.0));
  // even tiles curl toward +b
  let flip = select(0.0, 1.0, (curlUp > 0.0) != (h3.y > 0.75));
  var o: FWP;
  o.c = vec4f(p, rad); o.col = vec4f(col, tau); o.t = vec4f(F, g_str() + 0.2 * h3.z);
  o.s = vec4f(f32(kind * 4u) + 2.0 * floor(h3.x * 1.99) + flip, saturate(ero * g_ero() * 1.4 + 0.15 * h3.y), select(f32(kindI), 2.0, echo), (h3.z - 0.5) * 0.35 + 0.15 * sin(age * 0.7 + h1.x * 6.0));
  o.l = vec4f(shade, sh_);
  outp[wg.x * 6u + li] = o;
}
`;

export const fwDraw = /*wgsl*/ `
@group(1) @binding(1) var<storage, read> pts: array<FWP>;
@group(1) @binding(2) var fA: texture_2d<f32>;
@group(1) @binding(3) var fDep: texture_depth_2d;
struct FWV { @builtin(position) p: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) i: u32, @location(2) @interpolate(flat) k: vec4f, @location(3) @interpolate(flat) e: vec4f };
@vertex fn fwVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> FWV {
  var Q = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let P = pts[ii]; var o: FWV; o.i = ii; o.uv = Q[vi];
  if (P.col.a < 0.002) { o.p = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  let f = normalize(P.c.xyz - frame.camPos.xyz);
  var t = normalize(P.t.xyz - f * dot(P.t.xyz, f) + vec3f(1e-4, 0.0, 0.0));
  var b = cross(f, t);
  let cs = cos(P.s.w); let sn = sin(P.s.w);
  let t2 = t * cs + b * sn; b = b * cs - t * sn; t = t2;
  let st = P.t.w; let r = P.c.w;
  let w = P.c.xyz + t * (Q[vi].x * r * st) + b * (Q[vi].y * r / sqrt(st));
  o.p = frame.viewProj * vec4f(w, 1.0);
  let cz = (frame.viewProj * vec4f(P.c.xyz, 1.0)).w;
  let key = normalize(frame.sunDir.xyz * 0.5 + vec3f(0.0, 0.9, 0.0));
  o.k = vec4f(dot(key, t), dot(key, b), cz, r);
  let px = max(cz, 0.1) * fw.res.z;
  o.e = vec4f(clamp(log2(px / (2.0 * r) * 256.0) + select(select(0.0, 3.5, P.s.z > 1.5), select(0.2, 0.8, P.s.z > 3.5), P.s.z > 2.5), 0.0, 6.0), 1.0 / sqrt(st), 0.0, 0.0);
  return o;
}
struct FWO { @location(0) c: vec4f, @location(1) z: vec4f };
fn fwTx(cell: vec2f, q: vec2f, lod: f32) -> vec4f { return textureSampleLevel(fA, sLin, (cell + clamp(q * 0.5 + 0.5, vec2f(0.01), vec2f(0.99))) * 0.25, min(lod, 6.0)); }
@fragment fn fwFs(v: FWV) -> FWO {
  let P = pts[v.i];
  let ti = u32(P.s.x);
  let cell = vec2f(f32(ti & 3u), f32(ti >> 2u));
  var uvw = v.uv;
  if (P.s.z > 2.5 && P.s.z < 3.5) { uvw.y = uvw.y * 1.15 + 0.35 * (uvw.x * uvw.x - 0.3); if (abs(uvw.y) > 1.0) { discard; } }
  let a4 = fwTx(cell, uvw, v.e.x);
  var a = mix(a4.x, a4.y * 1.25, P.s.y);
  if (a < 0.008) { discard; }
  let dd = textureLoad(fDep, min(vec2i(v.p.xy / fw.res.xy * frame.res.xy), vec2i(frame.res.xy) - 1), 0);
  let zs = min(fw.az.w / max(dd, 1e-6), 60000.0);
  a *= saturate((zs - v.k.z) / max(v.k.w, 0.2) + 0.5);
  let tau = a * P.col.a * v.e.y;
  if (tau < 1e-4) { discard; }
  let kd = v.k.xy / max(length(v.k.xy), 0.3);
  // light reaching this point through the thickness of the shred toward the sun
  var occ = 0.0;
  for (var i = 0; i < 5; i++) {
    let d = 0.06 + 0.11 * f32(i) * (1.0 + 0.15 * f32(i));
    let q = fwTx(cell, v.uv + kd * d, v.e.x + 0.5 * f32(i));
    occ += mix(q.x, q.y, P.s.y) * 0.6 + q.z * 0.5;
  }
  occ *= 0.55 * g_self();
  let tr_ = 0.65 * exp(-occ * 1.6) + 0.35 * exp(-occ * 0.4);
  // relief of the billows inside
  let f1 = fwTx(cell, v.uv + kd * 0.07, v.e.x + 1.0).w; let f2 = fwTx(cell, v.uv - kd * 0.07, v.e.x + 1.0).w;
  let rl = clamp((f2 - f1) * 4.0, -1.0, 1.0);
  // where this point sits between the top and the underside of the shred
  let g1 = fwTx(cell, v.uv + kd * 0.22, v.e.x + 1.5).z; let g2 = fwTx(cell, v.uv - kd * 0.22, v.e.x + 1.5).z;
  let tb = (g2 - g1) / (g1 + g2 + 0.15);
  var lit = P.l.w + (tr_ - 0.6) * 1.2 + g_relief() * rl * 0.5 + g_grad() * (tb * 0.8 + dot(v.uv, kd) * 0.6) + g_coreK() * (a - 0.5);
  if (P.s.z > 3.5) { lit = mix(lit, P.l.w + 0.1, 0.4); } else if (P.s.z > 2.5) { lit = mix(lit, P.l.w + 0.15, 0.25 * (1.0 - saturate(a * 1.5))); } else if (P.s.z > 1.5) { lit = P.l.w; }
  let col = mix(P.l.rgb, P.col.rgb, clamp(lit, 0.0, 1.1));
  var o: FWO;
  o.c = vec4f(max(col, vec3f(0.0)) * tau, tau);
  o.z = vec4f(tau / max(v.k.z, 0.25) * 16.0, tau * select(step(P.s.z, 1.5), 0.5, P.s.z > 2.5 && P.s.z < 3.5), tau * step(2.5, P.s.z), 0.0);
  return o;
}
`;

export const fwComp = /*wgsl*/ `
@group(1) @binding(1) var fB: texture_2d<f32>;
@group(1) @binding(2) var fZ: texture_2d<f32>;
@group(1) @binding(3) var fC: texture_2d<f32>;
@group(1) @binding(4) var fCZ: texture_2d<f32>;
@group(1) @binding(5) var fS: texture_3d<f32>;
@group(1) @binding(6) var fDep: texture_depth_2d;
@vertex fn fwCv(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
struct FWC { @location(0) c: vec4f, @location(1) z: vec4f };
fn fwAt(uv: vec2f, cz: f32) -> vec3f {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let w = frame.invViewProj * vec4f(ndc, 0.5, 1.0); let rd = normalize(w.xyz / w.w - frame.camPos.xyz);
  let m = frame.viewProj; let fw_ = normalize(vec3f(m[0].w, m[1].w, m[2].w));
  return frame.camPos.xyz + rd * (cz / max(dot(rd, fw_), 0.1));
}
${wispComp}
@fragment fn fwCf(@builtin(position) fp: vec4f) -> FWC {
  let c = vec2i(fp.xy); let uv = fp.xy / fw.res.xy;
  var b = textureLoad(fB, c, 0); var z = textureLoad(fZ, c, 0); let b0 = b;
  let wc = textureLoad(fC, c, 0); let wz = textureLoad(fCZ, c, 0);
  if (z.w <= 0.0) {
    let dd = textureLoad(fDep, min(vec2i(uv * frame.res.xy), vec2i(frame.res.xy) - 1), 0);
    z = vec4f(0.0, 0.0, 0.0, min(fw.az.w / max(dd, 1e-6), 60000.0));
  }
  var o: FWC;
  var edge = 0.0; var late = 0.0; var dbg = vec4f(0.0);
  let wcol = wc.rgb / max(wc.a, 1e-4);
  if (b.a > 0.003 && z.z > 0.0) {
    let cz = 1.0 / z.z; let p = fwAt(uv, cz); let l = fwLoc(p); let u = fwU(l.x); let sa = fwSa(u);
    let pr = sa.z; late = sa.w;
    if (pr > 0.002 || late > 0.0) {
      let R = max(sa.y, 0.5);
      let hgt = (l.y - fwSp(u).x) / R;
      let rp = clamp(R * g_feathR() / (cz * fw.res.z), 1.5, 40.0);
      var cov = 0.0; var gv = vec2f(0.0);
      for (var i = 0; i < 12; i++) {
        let a = f32(i) * 2.39996; let dir = vec2f(cos(a), sin(a)); let r = rp * sqrt((f32(i) + 0.5) / 12.0);
        let q = textureSampleLevel(fB, sLin, uv + dir * r / fw.res.xy, 0.0).a;
        cov += q; gv -= dir * (q - b.a);
      }
      cov /= 12.0;
      // outward direction of the outline here
      let on_ = gv / (length(gv) + 0.3);
      let key = vec2f(g_kx(), g_ky()); let lee = vec2f(g_lx(), g_ly());
      // 0 on lit rising crests, 1 on the lee and underside
      let leeS = saturate(0.45 - 0.9 * dot(on_, key) + 0.6 * dot(on_, lee) + 0.4 * on_.y);
      // pattern read on a steady plane through the spine, so jitter in the depth of the body does not speckle it
      let rd = (p - frame.camPos.xyz) / cz; let dn0 = dot(rd, fw.az.xyz);
      let tz = (fwSp(u).y - dot(frame.camPos.xyz - fw.o.xyz, fw.az.xyz)) / select(dn0, 1e-3, abs(dn0) < 1e-3);
      let fz = select(cz, clamp(tz, cz - 3.0 * R, cz + 3.0 * R), abs(dn0) > 0.25 * length(rd));
      let ps = frame.camPos.xyz + rd * fz;
      let ch = (ps - vec3f(g_wx(), 0.5, g_wz()) * fw.o.w) / g_ptile();
      let ch2 = vec3f(dot(ch, fw.ax.xyz) * 0.6, ch.y, dot(ch, fw.az.xyz) * 0.8);
      let n1 = textureSampleLevel(fS, sRep, ch2 + 0.17, 2.0);
      let n2 = textureSampleLevel(fS, sRep, ch2 * 2.3 + (n1.wxy - 0.5) * 0.4, 1.5);
      let nz = clamp((n1.x * 0.55 + n1.w * 0.25 + n2.x * 0.2 - 0.5) * 5.0, -1.5, 1.5);
      edge = saturate((1.0 - cov) * 2.2 + 0.25 * nz) * smoothstep(0.0, 0.2, 1.0 - cov);
      let fe = g_feath() * pr * edge * mix(0.15, 1.3, leeS) * mix(0.6, 1.3, sa.x);
      let tau0 = -log(max(1.0 - b.a, 0.03));
      var a2 = mix(b.a, min(b.a, 1.0 - exp(-tau0 * exp(-fe))), smoothstep(0.0, 0.3, fe));
      let sm_ = 1.0 - exp(-wz.y * 2.0);
      let isle = smoothstep(0.1, 0.8, nz * 0.7 + (sa.x - 0.5) * 1.6 - edge * 0.6) * g_isle();
      let vary = g_tear() * (nz * 0.5 + (0.5 - sa.x) * 0.8 + edge * 0.4);
      // 1 deep inside a mass of the body, 0 in the necks between masses
      var inM = 0.0; var anyM = 0.0;
      let rv = normalize(rd);
      for (var i = 0; i < 8; i++) {
        let H = fw.hd[i]; if (H.w <= 0.0) { break; }
        anyM = 1.0;
        let dv = H.xyz - frame.camPos.xyz; let off = length(dv - rv * dot(dv, rv)) / H.w;
        inM = max(inM, 1.0 - smoothstep(0.45, 1.15, off + 0.25 * nz));
      }
      let nv = g_near();
      let mass_ = mix(0.5, inM, anyM * g_neck());
      // narrow passages open in the necks behind the first masses; the masses keep their body and relief
      // the shaded undersides of the masses stay whole
      let under_ = smoothstep(0.2, -1.0, hgt) * nv;
      let air = g_air() * smoothstep(0.2, 1.0, pr) * smoothstep(0.65, 1.0, (1.0 - mass_) * 0.8 + 0.25 * nz + 0.15 * edge - 0.35 * under_);
      a2 = min(a2, mix(a2, min(a2, 1.0 - exp(-g_pass())), air));
      // further on the tail comes apart; body lasts longest inside masses and shreds
      let thr = late - 0.05 + (vary - (mass_ - 0.5) * 0.9 * nv - 0.3 * under_) * saturate(late * 4.0) - (sm_ + isle) * g_keepW();
      let gone = smoothstep(0.1, 0.4 + g_soft() + 0.25 * leeS, thr) * saturate(g_open() + 0.3 * max(late - 1.2, 0.0) * step(0.01, g_open()) * (1.0 - g_far()));
      let held = max(max(sm_, isle * 0.8), mass_ * nv * 0.9) * g_keep() * (1.0 - smoothstep(0.9, 1.9, late));
      a2 = min(a2, mix(b.a, b.a * max(held, g_gauze() * (1.0 - smoothstep(1.0, 1.8, late))), gone));
      var bc = b.rgb / b.a;
      let th = saturate((1.0 - a2 / b.a) * 2.0);
      bc = mix(bc, lum(bc) * vec3f(0.96, 1.0, 1.06), 0.4 * th);
      // body held inside a shred takes on its light
      bc = mix(bc, max(bc, wcol), g_liftC() * sm_ * saturate(late * 1.5) * step(1e-3, wc.a));
      b = vec4f(bc * a2, a2);
    }
  }
  if (g_wk() > 0.001) { let w = wlBody(b0, b, z, uv); b = w.b; z = w.z; edge = max(edge, w.edge); }
  if (wc.a > 1e-3) {
    let cap = g_cap();
    let iz = wz.x / wc.a / 16.0;
    let wcz = 1.0 / max(iz, 1e-5);
    let wp = fwAt(uv, wcz);
    let wl = fwLoc(wp); let wsa = fwSa(fwU(wl.x));
    let wR = max(wsa.y, 0.8);
    let rp = clamp(wR * g_massR() / (wcz * fw.res.z), 2.0, 30.0);
    let du = vec2f(g_kx(), g_ky()) * rp / fw.res.xy;
    let up_ = textureSampleLevel(fC, sLin, uv + du * 0.5, 0.0).a + textureSampleLevel(fC, sLin, uv + du, 0.0).a;
    let dn_ = textureSampleLevel(fC, sLin, uv - du * 0.5, 0.0).a + textureSampleLevel(fC, sLin, uv - du, 0.0).a;
    let form = clamp((dn_ - up_) / (dn_ + up_ + 0.6), -1.0, 1.0);
    // true transmittance, rolled off softly where shreds overlap
    var tau = max(wc.a - 0.015, 0.0);
    // away from close views shreds stay on and above the trail
    if (g_clean() > 0.0) {
      let hg = (wl.y - fwSp(fwU(wl.x)).x) / wR;
      let hv = vec2f(0.0, clamp(wR * 1.2 / (wcz * fw.res.z), 3.0, 60.0)) / fw.res.xy;
      let above = textureSampleLevel(fB, sLin, uv - hv, 0.0).a + textureSampleLevel(fB, sLin, uv - hv * 0.5, 0.0).a;
      let below = textureSampleLevel(fB, sLin, uv + hv, 0.0).a + textureSampleLevel(fB, sLin, uv + hv * 0.5, 0.0).a;
      let keepU = smoothstep(-1.3, -0.4, hg) * (1.0 - 0.85 * (1.0 - 0.6 * saturate(wz.z / wc.a)) * smoothstep(0.3, 1.2, above - below));
      tau *= mix(1.0, keepU, g_clean());
    }
    let wa = cap * (1.0 - exp(-tau * 1.1 / cap));
    let col = wcol * exp(g_mass() * form);
    dbg = vec4f(col, 1.0) * wa;
    let fr = saturate(g_front() * (0.5 + edge) + mix(0.5, 0.2, g_near()) * saturate(late) + g_wFront() * saturate(wz.z / wc.a));
    let wf = wa * fr; let wb = wa - wf;
    let behind = wb / max(1.0 - wf, 1e-3);
    var rgb = col * wf + (1.0 - wf) * (b.rgb + (1.0 - b.a) * col * behind);
    var al = wf + (1.0 - wf) * (b.a + (1.0 - b.a) * behind);
    // shreds over see-through body leave it see-through
    let lim = max(max(b.a, wa), 0.68);
    if (al > lim) { rgb *= lim / al; al = lim; }
    let vis = wf + (1.0 - wf) * (1.0 - b.a) * behind;
    if (z.z <= 0.0 || vis > b.a * (1.0 - wf)) {
      let vel = vec3f(g_wx(), 0.6, g_wz());
      z = vec4f(motion(wp, wp - vel * (frameTime() - framePrevTime())), iz, z.w);
    }
    b = vec4f(rgb, al);
  }
  if (g_dbg() > 0.5) { b = dbg; }
  o.c = b; o.z = z; return o;
}
`;
