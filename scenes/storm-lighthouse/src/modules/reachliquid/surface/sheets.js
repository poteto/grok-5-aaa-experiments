import { scratchTexture } from '../../../engine/scratch.js';
import { links as __slLinks } from '../../../engine/speed-load-cache.js';
import * as __speedSurface from './speed-surface.js';

import { COMMON as SEA } from '../../parcel/field.js';
import { PARCEL_LIGHT, BODY } from '../../parcel/light.js';
import { SURFACE_TRANSPORT } from '../../parcel/transport.js';
import { COMMON, PLACE } from './shaders.js';
import { findLinks } from './links.js';

export const SKNOBS = [
  'size',
  'aniso',
  'tear',
  'cut',
  'soft',
  'kids',
  'spread',
  'blur',
  'bright',
  'dens',
  'glow',
  'gloss',
  'aer',
  'coh',
  'veil',
  'relief',
  'thrown',
  'run',
  'runCut',
  'grain',
  'shutter',
  'tint',
  'sky',
  'debug',
  'streak',
  'dark',
  'runStreak',
  'foam',
  'kidSize',
  'detail',
  'ragged',
  'runBright',
  'runAlpha',
  'form',
  'clearK',
  'see',
  'runSize',
  'kidK',
  'fall',
  'x1',
];
export const SLOOK = {
  size: 1.05,
  aniso: 1,
  tear: 2.6,
  cut: 0.12,
  soft: 0.7,
  kids: 4,
  spread: 1,
  blur: 1,
  bright: 1.6,
  dens: 1,
  glow: 1.8,
  gloss: 1.5,
  aer: 1,
  coh: 1,
  veil: 1.8,
  relief: 1,
  thrown: 1.1,
  run: 1.4,
  runCut: 0.2,
  grain: 0.5,
  shutter: 0.012,
  tint: 0.7,
  sky: 1,
  debug: 0,
  streak: 0.05,
  dark: 0.5,
  runStreak: 0.15,
  foam: 1.3,
  kidSize: 0.3,
  detail: 1,
  ragged: 1,
  runBright: 1.2,
  runAlpha: 0.9,
  form: 1,
  clearK: 0.6,
  see: 0.4,
  runSize: 1.0,
  kidK: 1,
  fall: 0.4,
  x1: 0,
};
export const SHEAD = 12;
const SU = /* wgsl */ `
struct SU { n: vec4u, ep: vec4f, ref_: vec4f, ${SKNOBS.reduce((a, k, i) => (i % 4 === 0 ? a + `k${i / 4}: vec4f, ` : a), '')}};
${SKNOBS.map((k, i) => `fn S_${k}() -> f32 { return su.k${i >> 2}.${'xyzw'[i & 3]}; }`).join('\n')}
//
`;
const LIBC = COMMON + SU;

const EVAL = (seam) =>
  LIBC +
  seam +
  PLACE +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<uniform> su: SU;
@group(1) @binding(2) var<storage, read> parts: array<vec2u>;
@group(1) @binding(3) var<storage, read> attr: array<u32>;
@group(1) @binding(4) var<storage, read_write> st: array<vec4f>;
@group(1) @binding(5) var<storage, read> nb: array<u32>;
fn P(v: vec2u) -> vec3f { return u.qlo.xyz + vec3f(f32(v.x & 0xffffu), f32(v.x >> 16u), f32(v.y & 0xffffu)) * u.qlo.w; }
fn At(i: u32) -> vec4f { let v = attr[i]; return vec4f(f32(v & 255u) / 12.0, f32((v >> 8u) & 15u) / 15.0, f32((v >> 12u) & 1u), f32((v >> 16u) & 15u) / 15.0); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; let ns = su.n.x; if (i >= ns) { return; }
  let R = su.n.y + 1u;
  let A1 = At(i); let A2 = At(ns + i);
  let here = (nb[(su.n.z * ns + i) * R + su.n.y] | nb[(su.n.w * ns + i) * R + su.n.y]) != 0u;
  if (!here && A1.x <= 0.0 && A2.x <= 0.0) { st[i * 2u] = vec4f(0.0); st[i * 2u + 1u] = vec4f(0.0); return; }
  let n = u.dim.w;
  let t = u.tm.x; let dt = u.tm.y;
  var p0 = P(parts[i]); var p1 = P(parts[n + i]); var p2 = P(parts[2u * n + i]); var p3 = P(parts[3u * n + i]);
  let lim = 90.0 * dt;
  var vol = mix(A1.x, A2.x, t); var fr = mix(A1.yzw, A2.yzw, t);
  if (A1.x <= 0.0) { fr = A2.yzw; } else if (A2.x <= 0.0) { fr = A1.yzw; }
  if (distance(p1, p2) > lim) { if (t < 0.5) { p2 = p1; p3 = p1; vol = A1.x * (1.0 - 2.0 * t); } else { p1 = p2; p0 = p2; vol = A2.x * (2.0 * t - 1.0); } }
  if (distance(p0, p1) > lim) { p0 = p1; }
  if (distance(p3, p2) > lim) { p3 = p2; }
  let m1 = 0.5 * (p2 - p0); let m2 = 0.5 * (p3 - p1);
  let t2 = t * t; let t3 = t2 * t;
  var p = (2.0 * t3 - 3.0 * t2 + 1.0) * p1 + (t3 - 2.0 * t2 + t) * m1 + (3.0 * t2 - 2.0 * t3) * p2 + (t3 - t2) * m2;
  let vel = ((6.0 * t2 - 6.0 * t) * (p1 - p2) + (3.0 * t2 - 4.0 * t + 1.0) * m1 + (3.0 * t2 - 2.0 * t) * m2) / dt;
  var edge = 1.0;
  if (u.csz.z > 0u) {
    let up = p.y - seamSolvedHeight(p.xz);
    p = lqPlace(p);
    //
    edge = max(smoothstep(-1.0, max(K_edge(), 0.5), seamDist(p.xz)), smoothstep(2.5, 6.0, up) * (1.0 - fr.y));
  }
  else { let ed = min(min(p.x - u.dlo.x, u.dhi.x - p.x), min(p.z - u.dlo.z, u.dhi.z - p.z)); edge = smoothstep(0.0, max(K_edge(), 1e-3), ed); }
  //
  if (su.ref_.w > 0.0) {
    let hj = f32(pcg(i * 13u + 5u) & 1023u) / 1023.0;
    let t0 = 0.8 + 0.6 * hj;
    let gone = smoothstep(t0, t0 + 0.8, su.ref_.w) * smoothstep(su.ref_.z - 3.0, su.ref_.z + 3.0, p.y) * (1.0 - fr.y);
    edge *= 1.0 - gone;
  }
  st[i * 2u] = vec4f(p, vol * edge * mix(S_thrown(), S_run(), fr.y));
  st[i * 2u + 1u] = vec4f(vel, f32(u32(saturate(fr.z) * 255.0) | (u32(saturate(fr.x) * 127.0) << 8u) | (u32(saturate(fr.y) * 127.0) << 15u) | (1u << 22u)));
}`;

const LIGHTLIB =
  '// #include oceansample\n// #include stacksample\n' +
  SEA +
  PARCEL_LIGHT.replace(/fn tOff[^\n]*\n/, 'fn tOff(bit: u32) -> bool { return false; }\n') +
  BODY +
  SURFACE_TRANSPORT;
const RND = /* wgsl */ `
fn rnd3(s: u32) -> vec3f { return vec3f(pcg3(vec3u(s, s * 7u + 1u, 99u)) >> vec3u(8u)) / 16777216.0; }
fn un(v: vec3f) -> vec3f { return v / max(length(v), 1e-6); }
`;

const REC = 9;
const SHAPE =
  LIBC +
  RND +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<uniform> su: SU;
@group(1) @binding(2) var<storage, read> st: array<vec4f>;
@group(1) @binding(3) var<storage, read> nb: array<u32>;
@group(1) @binding(4) var<storage, read_write> outS: array<vec4f>;
@group(1) @binding(5) var<storage, read_write> args: array<atomic<u32>>;
@group(1) @binding(6) var<storage, read> grainB: array<u32>;
@group(1) @binding(7) var lqC: texture_3d<f32>;

fn cD(p: vec3f) -> f32 { return textureSampleLevel(lqC, sampClamp, guv(p), 0.0).x; }
fn outer2(v: vec2f) -> vec3f { return vec3f(v.x * v.x, v.x * v.y, v.y * v.y); }

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; let ns = su.n.x; if (i >= ns) { return; }
  let s0 = st[i * 2u]; if (s0.w <= 0.06) { return; }
  let s1 = st[i * 2u + 1u];
  let pk = u32(s1.w); let ae = f32(pk & 255u) / 255.0; let fl = f32((pk >> 8u) & 127u) / 127.0; let run = f32((pk >> 15u) & 127u) / 127.0;
  let p = s0.xyz; let vel = s1.xyz; let h = u.dhi.w;
  let toC = p - frame.camPos.xyz; let z = dot(toC, frame.camFwd.xyz);
  if (z < 1.0) { return; }
  let K = su.n.y;
  let gr = f32((grainB[i >> 2u] >> ((i & 3u) * 8u)) & 255u) / 255.0;
  let rx = frame.camRight.xyz; let ry = frame.camUp.xyz;

  //
  var C = mat3x3f(vec3f(0.0), vec3f(0.0), vec3f(0.0)); var wsum = 0.0; var stretch = 0.0; var cen = vec3f(0.0);
  var ka: array<vec3f, 4>; var kw = vec4f(0.0);
  let lim = S_tear() * (0.75 + 0.5 * gr);
  let hs = pcg(i * 31u + 7u);
  for (var e = 0u; e < 2u; e++) {
    let ep = select(su.n.z, su.n.w, e == 1u); let ew = select(1.0 - su.ep.x, su.ep.x, e == 1u);
    let base = (ep * ns + i) * (K + 1u);
    let info = nb[base + K];
    let r0 = max(f32(info & 255u) / 32.0 * h, h * 0.8);
    var r2 = 0.0; var m = 0.0; var got = 0u;
    let start = (pcg(hs + ep * 101u)) & 7u;
    for (var q = 0u; q < 8u; q++) {
      let j = nb[base + ((start + q * 3u) & 7u)];
      if (j == 0xffffffffu) { continue; }
      let d = st[j * 2u].xyz - p; let l = max(length(d), 1e-3);
      r2 += min(l * l, 36.0 * r0 * r0); m += 1.0;
      let w = 1.0 - smoothstep(lim * 0.55, lim, l / r0);
      let dd = d * min(1.0, r0 * lim * 0.8 / l);
      let ww = w * ew;
      C += mat3x3f(dd * dd.x, dd * dd.y, dd * dd.z) * ww; cen += dd * ww; wsum += ww;
      if (got < 2u) { ka[e * 2u + got] = dd * w; kw[e * 2u + got] = w; got++; }
    }
    stretch += ew * select(2.5, sqrt(r2 / max(m, 1.0)) / r0, m > 0.0);
  }
  let held = saturate(wsum / 4.0);
  let coh = saturate(mix(smoothstep(0.08, 0.4, fl), held, 0.4) * S_coh() + run * 0.6);

  //
  var a1 = vec3f(1.0, 0.0, 0.0); var a2 = vec3f(0.0, 1.0, 0.0); var a3 = vec3f(0.0, 0.0, 1.0); var lam = vec3f(1.0);
  if (wsum > 0.05) {
    C = C * (1.0 / wsum); cen /= wsum;
    let tr = max(C[0][0] + C[1][1] + C[2][2], 1e-5);
    C[0][0] += tr * 0.01; C[1][1] += tr * 0.01; C[2][2] += tr * 0.01;
    a1 = un(C * vec3f(0.58, 0.61, 0.54)); for (var k = 0; k < 4; k++) { a1 = un(C * a1); }
    let l1 = dot(a1, C * a1);
    let C2 = C - mat3x3f(a1 * a1.x, a1 * a1.y, a1 * a1.z) * l1;
    a2 = un(cross(a1, vec3f(0.31, 0.83, 0.46))); for (var k = 0; k < 4; k++) { a2 = un(C2 * a2 - a1 * dot(C2 * a2, a1)); }
    let l2 = max(dot(a2, C * a2), 1e-6);
    a3 = cross(a1, a2);
    lam = max(vec3f(l1, l2, dot(a3, C * a3)), vec3f(1e-6));
  }
  //
  var sg = sqrt(lam);
  sg = max(sg, vec3f(sg.x * 0.25));
  sg /= pow(sg.x * sg.y * sg.z, 1.0 / 3.0);
  let an = S_aniso() * held;
  sg = mix(vec3f(1.0), sg, an);
  let grow = clamp(0.8 + 0.35 * stretch, 0.9, 1.5);
  let rad = h * mix(S_size(), S_runSize(), run) * grow;
  let s3 = sg * rad;
  let M = mat3x3f(a1 * s3.x * s3.x * a1.x + a2 * s3.y * s3.y * a2.x + a3 * s3.z * s3.z * a3.x,
                  a1 * s3.x * s3.x * a1.y + a2 * s3.y * s3.y * a2.y + a3 * s3.z * s3.z * a3.y,
                  a1 * s3.x * s3.x * a1.z + a2 * s3.y * s3.y * a2.z + a3 * s3.z * s3.z * a3.z);
  var Cv = vec3f(dot(rx, M * rx), dot(rx, M * ry), dot(ry, M * ry));

  //
  let sp = length(vel);
  let falling = smoothstep(1.0, 8.0, -vel.y) * S_fall();
  let stk = mix(S_streak() * (1.0 - 0.5 * coh), S_runStreak(), run);
  var sv = vel * min(stk, mix(1.2, 1.0, run) / max(sp, 1e-3));
  //
  sv.y -= (1.0 - run) * falling * min(-vel.y * 0.05, 0.9);
  let sv2 = vec2f(dot(sv, rx), dot(sv, ry));
  Cv += outer2(sv2) * 0.5;

  let px = z * su.ref_.y; let mn = px * px * 0.6; Cv.x += mn; Cv.z += mn;
  let mid = 0.5 * (Cv.x + Cv.z); let dv = sqrt(max(0.25 * (Cv.x - Cv.z) * (Cv.x - Cv.z) + Cv.y * Cv.y, 0.0));
  let e1 = mid + dv; let e2 = max(mid - dv, max(e1 / 36.0, mn));
  var ax = vec2f(1.0, 0.0);
  if (abs(Cv.y) > 1e-8) { ax = normalize(vec2f(e1 - Cv.z, Cv.y)); } else if (Cv.z > Cv.x) { ax = vec2f(0.0, 1.0); }

  //
  let cs = u.glo.w * f32(u.cdim.w); let e3 = cs * 1.1;
  let V = -un(toC);
  let pc = p + V * cs * 0.5;
  let gc = -vec3f(cD(pc + vec3f(e3, 0, 0)) - cD(pc - vec3f(e3, 0, 0)), cD(pc + vec3f(0, e3, 0)) - cD(pc - vec3f(0, e3, 0)), cD(pc + vec3f(0, 0, e3)) - cD(pc - vec3f(0, 0, e3)));
  var N = gc / max(length(gc), 0.25 * cD(pc) + 0.004);
  let flat_ = (1.0 - smoothstep(0.1, 0.4, lam.z / lam.y)) * held;
  let outw = N - cen / (h * 2.0) + V * 0.3;
  let ns3 = select(-a3, a3, dot(a3, outw) > 0.0);
  N = un(N + ns3 * flat_ * 0.35 - cen / (h * 2.0) * held + V * 0.15 + vec3f(0.0, 0.3 * run, 0.0));
  let nv = dot(N, frame.camFwd.xyz);
  if (nv > -0.1) { N = un(N - frame.camFwd.xyz * (nv + 0.1)); }

  let vol = s0.w * h * h * h * max(1.0 + S_grain() * (gr - 0.5) * 2.0 * (1.0 - coh * 0.6), 0.15);
  let o0 = atomicAdd(&args[1], 1u);
  if (f32(o0) >= su.ep.z) { return; }
  atomicMax(&args[5], o0 + 1u);
  let o = o0 * ${REC}u;
  outS[o] = vec4f(p, vol / (6.2832 * sqrt(e1 * e2)));
  outS[o + 1u] = vec4f(ax * sqrt(e1), vec2f(-ax.y, ax.x) * sqrt(e2));
  let churnS = saturate(smoothstep(5.0, 14.0, -vel.y) * 0.8 + smoothstep(8.0, 18.0, sp) * 0.4);
  let clrS = saturate(K_x1()) * run * smoothstep(K_x2() - 0.8, K_x2() + 0.4, u.dlo.w);
  outS[o + 2u] = vec4f(mix(ae, 0.15 + 0.6 * churnS, clrS), coh, run, z);
  outS[o + 3u] = vec4f(dot(N, rx), dot(N, ry), min(s0.w, 2.0), f32(i));
  let loose = 1.0 - coh;
  let f0 = (rnd3(i + su.n.z * 7919u) - 0.5) * h * 2.0; let f1 = (rnd3(i + su.n.w * 7919u) - 0.5) * h * 2.0;
  outS[o + 4u] = vec4f(ka[0] + f0 * (1.0 - kw.x), su.ep.x);
  outS[o + 5u] = vec4f(ka[1] + f0.zxy * (1.0 - kw.y), loose);
  outS[o + 6u] = vec4f(ka[2] + f1 * (1.0 - kw.z), f32(su.n.z));
  outS[o + 7u] = vec4f(vel, falling);
  outS[o + 8u] = vec4f(ka[3] + f1.zxy * (1.0 - kw.w), 0.0);
}`;

const QUAD = /* wgsl */ `
fn corner(vi: u32) -> vec2f { return vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0; }
fn seen(fc: vec2f, z: f32, tol: f32) -> f32 {
  let sd = textureLoad(sceneDepthCopy, vec2i(fc), 0);
  return select(1.0, saturate((linearDepth(sd) - z + tol) / tol), sd > 0.0);
}
`;
const BIND = /* wgsl */ `
@group(2) @binding(0) var<uniform> u: U;
@group(2) @binding(1) var<uniform> su: SU;
@group(2) @binding(2) var<storage, read> sp: array<vec4f>;
`;
const SPLAT =
  LIBC +
  BIND +
  QUAD +
  /* wgsl */ `
struct VO { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) a: vec4f, @location(2) @interpolate(flat) b: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var v: VO;
  if (f32(ii) >= su.ep.z) { v.pos = vec4f(2.0, 2.0, 2.0, 1.0); return v; }
  let o = ii * ${REC}u; let s0 = sp[o]; let s1 = sp[o + 1u]; let s2 = sp[o + 2u]; let s3 = sp[o + 3u];
  let c = corner(vi); let R = 2.0;
  let off = (s1.xy * c.x + s1.zw * c.y) * R;
  v.pos = frame.viewProj * vec4f(s0.xyz + frame.camRight.xyz * off.x + frame.camUp.xyz * off.y, 1.0);
  v.q = c * R;
  v.a = vec4f(s0.w, s2.x, s2.y, s2.w);
  v.b = vec4f(s3.xy, s2.z, 0.0);
  return v;
}
struct FO { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(i: VO) -> FO {
  let r2 = dot(i.q, i.q);
  let t = i.a.x * max(exp(-0.5 * r2) - 0.1353, 0.0) * 1.68 * seen(i.pos.xy, i.a.w, mix(0.6, 2.5, i.b.z));
  if (t <= 1e-5) { discard; }
  let zr = i.a.w - su.ref_.x;
  let w = t * exp2(clamp(-zr / 3.0, -8.0, 8.0));
  var o: FO;
  o.a = vec4f(t, t * i.a.y, t * i.a.z, w);
  o.b = vec4f(zr, i.b.x, i.b.y, i.b.z) * w;
  return o;
}`;

const KIDS =
  LIBC +
  BIND +
  QUAD +
  RND +
  /* wgsl */ `
struct VO { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) a: vec4f, @location(2) @interpolate(flat) b: vec2f };
@vertex fn vs(@builtin(vertex_index) vv: u32, @builtin(instance_index) ii: u32) -> VO {
  var v: VO; v.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  if (f32(ii) >= su.ep.z) { return v; }
  let o = ii * ${REC}u; let ci = vv / 6u; let q6 = vv % 6u;
  let s0 = sp[o]; let s2 = sp[o + 2u]; let s3 = sp[o + 3u]; let k0 = sp[o + 4u]; let k1 = sp[o + 5u]; let k2 = sp[o + 6u]; let k3 = sp[o + 7u];
  let e = ci & 1u; let ew = select(1.0 - k0.w, k0.w, e == 1u);
  if (ew < 0.02) { return v; }
  let seed = u32(s3.w) * 977u + (u32(k2.w) + e) * 7919u + (ci >> 1u) * 131u;
  let r = rnd3(seed); let r2 = rnd3(seed + 17u);
  let h = u.dhi.w; let loose = k1.w; let run = s2.z;
  let A = select(k0.xyz, k2.xyz, e == 1u); let B = select(k1.xyz, sp[o + 8u].xyz, e == 1u);
  let age = select(k0.w, k0.w - 1.0, e == 1u) * su.ep.w;
  let vel = k3.xyz; let sp_ = length(vel); let dir = vel / max(sp_, 1e-3);
  let strand = f32((ci >> 1u) & 1u);
  var off = mix(A * (0.15 + 0.85 * r.x) + B * (r.y - 0.3) * 0.5, B * (0.15 + 0.85 * r.x) + A * (r.y - 0.3) * 0.5, strand) * S_spread();
  off += (r2 - 0.5) * h * 0.5;
  off += (r2.zxy - 0.5) * 2.0 * loose * age;
  let along = min(sp_ * mix(0.04, 0.2, run), 1.5);
  off += dir * (r.z - 0.5) * along;
  let p = s0.xyz + off;
  let z = dot(p - frame.camPos.xyz, frame.camFwd.xyz);
  let rx = frame.camRight.xyz; let ry = frame.camUp.xyz;
  let px = z * su.ref_.y;
  let ld = mix(A, B, strand);
  let kv3 = vel * (S_shutter() * 1.5 + mix(0.005, 0.07, run)) - vec3f(0.0, k3.w * (1.0 - run) * min(-vel.y * 0.03, 0.5), 0.0);
  let st2 = vec2f(dot(ld, rx), dot(ld, ry)) * 0.3 + vec2f(dot(kv3, rx), dot(kv3, ry));
  var L = length(st2); let ax = select(vec2f(0.0, 1.0), st2 / max(L, 1e-4), L > 1e-4);
  let rw = h * S_kidSize() * (0.5 + 1.0 * r2.x * r2.x + 0.2) * (1.0 + mix(0.6, -0.1, saturate(K_x1())) * run + 0.4 * k3.w);
  let wd = max(rw, px * 0.8);
  L = clamp(L, wd, wd * mix(5.0, mix(3.5, 7.0, saturate(K_x1())), run));
  let c = corner(((0x34u >> q6) & 1u) * 2u + ((0x16u >> q6) & 1u));
  let q = ax * c.x * L + vec2f(-ax.y, ax.x) * c.y * wd;
  v.pos = frame.viewProj * vec4f(p + rx * q.x + ry * q.y, 1.0);
  v.q = c;
  let amt = s3.z * ew * 2.0 / su.ep.y * (rw / wd) * S_kidK() * (0.4 + 1.2 * r.z);
  v.a = vec4f(amt, r2.y, s2.x, z);
  v.b = vec2f(run, 0.0);
  return v;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let r2 = dot(i.q, i.q);
  let t = i.a.x * max(1.0 - r2, 0.0) * seen(i.pos.xy, i.a.w, mix(0.6, 2.5, i.b.x));
  if (t <= 1e-5) { discard; }
  return vec4f(t, t * i.a.y, t * i.a.z, t * i.b.x);
}`;

const FS = /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let q = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u)); return vec4f(q * 2.0 - 1.0, 0.5, 1.0);
}`;

const BLUR = (first) =>
  LIBC +
  FS +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: U;
@group(2) @binding(1) var<uniform> su: SU;
@group(2) @binding(2) var tA: texture_2d<f32>;
@group(2) @binding(3) var tB: texture_2d<f32>;
@group(2) @binding(4) var tK: texture_2d<f32>;
struct FO { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(@builtin(position) fc: vec4f) -> FO {
  let uv = fc.xy / ceil(frame.resolution.xy * 0.5);
  let px = su.ref_.x * su.ref_.y;
  let stp = clamp(u.dhi.w * 0.45 * S_blur() / px, 1.0, 6.0) * frame.resolution.zw * ${first ? 'vec2f(1.0, 0.0)' : 'vec2f(0.0, 1.0)'};
  var a = vec4f(0.0); var b = vec4f(0.0); var ws = 0.0;
  for (var k = -4; k <= 4; k++) {
    let w = exp(-f32(k * k) / 8.0); let q = uv + stp * f32(k);
    let A = textureSampleLevel(tA, sampClamp, q, 0.0); let B = textureSampleLevel(tB, sampClamp, q, 0.0);
    ${first ? 'a += vec4f(A.x, A.w, A.y, textureSampleLevel(tK, sampClamp, q, 0.0).x) * w; b += vec4f(B.xyz, A.z - 3.0 * A.x * saturate(B.w / max(A.w, 1e-6))) * w;' : 'a += A * w; b += B * w;'}
    ws += w;
  }
  return FO(a / ws, b / ws);
}`;

const BROAD =
  '\n// #include gilair\n' +
  LIBC +
  LIGHTLIB +
  FS +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: U;
@group(2) @binding(1) var<uniform> su: SU;
@group(2) @binding(2) var tS: texture_2d<f32>;
@group(2) @binding(3) var tT: texture_2d<f32>;
@group(2) @binding(4) var lqA: texture_3d<f32>;
fn S(uv: vec2f) -> f32 { return textureSampleLevel(tS, sampClamp, uv, 0.0).x; }
struct FO { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(@builtin(position) fc: vec4f) -> FO {
  let uv = fc.xy / ceil(frame.resolution.xy * 0.25);
  let Sm = textureSampleLevel(tS, sampClamp, uv, 0.0);
  let rx = frame.camRight.xyz; let ry = frame.camUp.xyz;
  var zr = 0.0; var wv = 0.0;
  let o = frame.resolution.zw * 6.0;
  for (var k = 0; k < 5; k++) {
    let q = uv + o * vec2f(f32(k % 3 - 1) * f32(k / 4 + 1) * select(1.0, 0.0, k == 3), select(0.0, select(1.0, -1.0, k == 4), k >= 3));
    wv += textureSampleLevel(tS, sampClamp, q, 0.0).y; zr += textureSampleLevel(tT, sampClamp, q, 0.0).x;
  }
  let z = su.ref_.x + select(0.0, zr / max(wv, 1e-7), wv > 1e-6);
  let m2uv = frame.resolution.zw / (z * su.ref_.y) * vec2f(1.0, -1.0);
  let L = frame.keyDir.xyz;
  let L2 = normalize(vec2f(dot(L, rx), dot(L, ry)) + vec2f(0.0, 0.35));
  var mass = Sm.x; var toward = 0.0; var above = 0.0;
  for (var k = 0; k < 8; k++) {
    let an = f32(k) * 2.4; let d = 0.5 + 0.35 * f32(k);
    mass += S(uv + vec2f(cos(an), sin(an)) * d * m2uv);
    let dl = 0.4 + 0.11 * f32(k * k);
    toward += S(uv + L2 * dl * m2uv);
    above += S(uv + vec2f(0.25 * cos(an), 1.0) * dl * 0.8 * m2uv);
  }
  mass /= 9.0; toward /= 8.0; above /= 8.0;
  if (mass + toward + above < 1e-3) { return FO(vec4f(0.0, 0.0, 0.0, 1.0), vec4f(0.0, 0.0, 0.0, 1.0)); }
  let gm = vec2f(S(uv + vec2f(1.2, 0.0) * m2uv) - S(uv - vec2f(1.2, 0.0) * m2uv), S(uv + vec2f(0.0, 1.2) * m2uv) - S(uv - vec2f(0.0, 1.2) * m2uv)) / 2.4;
  let rd = viewRayJittered(uv);
  let p = frame.camPos.xyz + rd * (z / dot(rd, frame.camFwd.xyz));
  let cs = u.glo.w * f32(u.cdim.w);
  let la = textureSampleLevel(lqA, sampClamp, guv(p - rd * cs * 0.5), 0.0);
  if (gairOn()) { let gs = gairSurf(p); return FO(vec4f(mass, toward, above, seaKey(p + vec3f(0.0, 1.0, 0.0))), vec4f(gm, -log(max(gs.y, 0.03)) / 0.9, gs.x)); }
  return FO(vec4f(mass, toward, above, seaKey(p + vec3f(0.0, 1.0, 0.0))), vec4f(gm, la.y, select(1.0, la.z, la.z > 0.0)));
}`;

const COMP =
  '\n// #include gilair\n' +
  LIBC +
  LIGHTLIB +
  RND +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> u: U;
@group(2) @binding(1) var<uniform> su: SU;
@group(2) @binding(2) var tA: texture_2d<f32>;
@group(2) @binding(3) var tB: texture_2d<f32>;
@group(2) @binding(4) var tK: texture_2d<f32>;
@group(2) @binding(5) var tS: texture_2d<f32>;
@group(2) @binding(6) var tT: texture_2d<f32>;
@group(2) @binding(7) var tM: texture_2d<f32>;
@group(2) @binding(8) var lqB: texture_3d<f32>;
@group(2) @binding(9) var tN: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let q = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u));
  return vec4f(q * 2.0 - 1.0, 0.5, 1.0);
}
fn S(uv: vec2f) -> vec4f { return textureSampleLevel(tS, sampClamp, uv, 0.0); }
fn Kd(uv: vec2f) -> f32 { return textureSampleLevel(tK, sampClamp, uv, 0.0).x; }
fn tint(c: vec3f) -> vec3f { return mix(vec3f(luminance(c)), c, S_tint()); }
struct Med { R: vec3f, T: vec3f };
//
fn medium(a: f32, L: f32) -> Med {
  let be = vec3f(0.22, 0.25, 0.36) + 0.075 * pow(500.0, saturate(a)) * S_dens();
  let ab = vec3f(0.24, 0.08, 0.15);
  let tp = 0.317 * be * L; let K = 6.0 * ab / be; let s = 0.83;
  let B = sqrt(K * (K + 2.0 * s)); let e = exp(-min(2.0 * B * tp, vec3f(30.0)));
  var m: Med;
  m.T = 0.85 / (1.0 + 0.5 * tp) * exp(-1.5 * ab * L * (1.0 + 0.67 * sqrt(tp)));
  m.R = 0.9 * pow(max(s * (1.0 - e) / ((s + K) * (1.0 - e) + B * (1.0 + e)), vec3f(0.0)), vec3f(1.79));
  return m;
}
struct O { @location(0) c: vec4f, @location(1) v: vec2f, @builtin(frag_depth) d: f32 };
@fragment fn fs(@builtin(position) fc: vec4f) -> O {
  let uv = fc.xy * frame.resolution.zw;
  let ci = vec2i(fc.xy);
  let A = textureLoad(tA, ci, 0); let Kc = textureLoad(tK, ci, 0);
  let th = A.x; let kd = Kc.x;
  if (th < 0.003 && kd < 0.01) { discard; }
  let Sm = S(uv); let Tm = textureSampleLevel(tT, sampClamp, uv, 0.0);
  let B = textureLoad(tB, ci, 0);
  let has = A.w > 1e-4 && th > 0.01;
  let hasS = Sm.y > 1e-5;
  if (!has && !hasS) { discard; }
  //
  let mixS = select(1.0, 0.35, has);
  let iw = 1.0 / max(A.w, 1e-6); let iws = 1.0 / max(Sm.y, 1e-7);
  let it = 1.0 / max(th, 1e-6); let its = 1.0 / max(Sm.x, 1e-6);
  let zr = mix(B.x * iw, Tm.x * iws, select(1.0, 0.6, has));
  let n2 = mix(B.yz * iw, Tm.yz * iws, select(1.0, 0.7, has));
  let cr = Tm.w * its;
  let runS = saturate(-cr / 2.0);
  let run = select(select(runS, saturate(Kc.w / max(kd, 1e-5)), kd > 0.02), saturate(B.w * iw), has);
  var aer = mix(A.y * it, Sm.z * its, mixS);
  let coh = saturate(mix(A.z * it, saturate(cr + 3.0 * runS), mixS));
  let z = su.ref_.x + zr;
  let rd = viewRayJittered(uv); let V = -rd;
  let cosv = dot(rd, frame.camFwd.xyz);
  let p = frame.camPos.xyz + rd * (z / cosv);
  let rx = frame.camRight.xyz; let ry = frame.camUp.xyz;

  //
  let kv = select(0.5, Kc.y / max(kd, 1e-5), kd > 1e-3);
  let det = clamp((kd - Sm.w) / (Sm.w + 0.12), -1.0, 2.0) * S_detail();
  let kvv = (kv - 0.5) * 2.0 * saturate(kd * 4.0) * S_detail();

  //
  let cut = mix(S_cut(), S_runCut(), run);
  let Mb = textureSampleLevel(tM, sampClamp, uv, 0.0); let Nb = textureSampleLevel(tN, sampClamp, uv, 0.0);
  //
  let alone = 1.0 - smoothstep(cut * 0.4, cut * 2.5, Mb.x);
  let w = max(1.0 - smoothstep(0.2, 0.65, coh), alone * 0.85) * (1.0 - run);
  let tc = th * max(1.0 + det * 0.6 * S_ragged(), 0.2) + kd * cut * 0.5 * S_ragged();
  let sw = S_soft() * (1.0 + 0.5 * run);
  let crisp = smoothstep(cut * max(1.0 - 0.7 * sw, 0.1), cut * (1.0 + sw), tc);
  let drops = 1.0 - exp(-(th * 2.2 + kd * 1.2) * S_veil());
  var alpha = mix(max(crisp, drops * 0.6), drops * mix(0.9, 0.6, alone), w);
  alpha *= mix(1.0, S_runAlpha() * mix(0.6, 1.0, smoothstep(cut, cut * 3.0, tc)), run);
  if (alpha < 0.004 && S_debug() < 0.5) { discard; }

  let L = frame.keyDir.xyz; let Lh = normalize(L.xz + 1e-5); let Vh = normalize(V.xz + 1e-5);
  let px = z * su.ref_.y;

  let mass = Mb.x; let toward = Mb.y; let above = Mb.z;

  //
  let e = clamp(u.dhi.w * 1.0 / px, 2.0, 12.0);
  let ex = vec2f(e * frame.resolution.z, 0.0); let ey = vec2f(0.0, e * frame.resolution.w);
  let gt = vec2f(S(uv + ex).x - S(uv - ex).x, S(uv - ey).x - S(uv + ey).x) / (2.0 * e * px);
  let f = clamp(u.dhi.w * 0.35 / px, 1.0, 4.0);
  let fx = vec2f(f * frame.resolution.z, 0.0); let fy = vec2f(0.0, f * frame.resolution.w);
  let gk = vec2f(Kd(uv + fx) - Kd(uv - fx), Kd(uv - fy) - Kd(uv + fy)) / (Sm.w + 0.25);
  let gm = Nb.xy;
  let sl = clamp(-(gt / (0.25 + Sm.x) * 1.0 + gm / (0.3 + mass) * 2.5) * S_form() - gk * 0.3 * S_relief(), vec2f(-2.5), vec2f(2.5));
  let N0 = un(rx * n2.x + ry * n2.y - frame.camFwd.xyz * sqrt(max(1.0 - dot(n2, n2), 0.02)));
  let Nm = un(N0 + (rx * sl.x + ry * sl.y) * 0.7);
  var N = un(N0 + rx * sl.x + ry * sl.y);
  let ndv = dot(N, V); if (ndv < 0.05) { N = un(N + V * (0.05 - ndv)); }

  //
  let outside = any(guv(p) < vec3f(0.0)) || any(guv(p) > vec3f(1.0));
  let gOn = gairOn(); let gL = clamp(Nb.w, 0.3, 2.2);
  let sky = select(Nb.w, 1.0, outside);
  let sh = Mb.w * K_key();
  let sun = frame.keyColor.rgb * max(sh, 0.25 * (1.0 - run));
  let amb0 = ambientDiffuse(vec3f(0.0, 1.0, 0.0));
  let back9 = smoothstep(0.2, 0.95, dot(-Vh, Lh));
  let amb = mix(vec3f(luminance(amb0)), amb0, 0.5) * (1.0 + 0.22 * back9) * S_sky();
  let cst = dot(rd, L);
  let Lw = max(mix(th, Sm.x, 0.5), 0.03);
  let lp = select(select(Nb.z, 0.0, outside) * 1.5 + toward * 2.0 + Lw * 0.8, Nb.z * 1.5 + Lw * 0.8, gOn);
  let vis = 1.0 / (1.0 + lp * 0.7);
  let core = smoothstep(0.25, 1.6, mass * 1.2 + toward * 0.6) * (1.0 - 0.7 * run);
  let thin = (1.0 - smoothstep(0.3, 2.5, lp)) * (1.0 - 0.8 * run);
  let open_ = select(mix(1.0, 0.7, saturate(above * 0.6)) * mix(0.75, 1.0, saturate(sky)), clamp(0.9 * gL, 0.6, 1.1), gOn);
  aer = saturate(aer * S_aer());
  //
  let ua = saturate(aer - S_clearK() * 0.2 * core + 0.1 * thin + kvv * 0.08 + det * 0.08);

  //
  let M = medium(ua * 0.85, clamp(Lw * 2.5, 0.5, 5.0));
  let Ml = medium(ua * 0.7, clamp(lp * 1.2, 0.3, 12.0));
  let lobe = 0.25 + 2.0 * min(phaseHG(cst, 0.45), 1.0);
  var tr = tint(Ml.T) * sun * INV_PI * lobe * S_glow() * (0.15 + 0.85 * thin) * (1.0 - 0.85 * run);
  tr *= clamp(0.8 + det * 0.4, 0.5, 1.4);
  tr /= 1.0 + luminance(tr) / 0.55;
  let slate = vec3f(0.022, 0.052, 0.055) * K_body();
  let Ein = amb * open_;
  let buv = clamp(uv + vec2f(dot(N, rx), -dot(N, ry)) * 0.015 * min(Lw, 2.0), vec2f(0.001), vec2f(0.999));
  let bg = textureSampleLevel(sceneColorCopy, sampClamp, buv, 0.0).rgb;
  let Tv = tint(M.T) * S_see() * (1.0 - core) * (1.0 - 0.5 * run);
  var wb = (slate + tint(M.R) * 0.45) * Ein * (1.0 - 0.5 * core * S_dark()) + tr;
  wb = wb * (1.0 - Tv * 0.5) + bg * Tv * 0.7;

  let mu = max(dot(N, V), 0.03);
  let F = clamp((0.06 + 0.94 * pow(1.0 - mu, 3.0)) * S_gloss(), 0.0, 0.9);
  let Rf = reflect(rd, N);
  var refl = skyAt(normalize(vec3f(Rf.x, max(Rf.y, 0.03), Rf.z)), 0.12);
  refl /= 1.0 + luminance(refl) / 1.6;
  refl = mix(vec3f(luminance(refl)), refl, 0.5);
  refl = mix(refl, wb * 0.8 + refl * 0.15, smoothstep(0.05, -0.35, Rf.y));
  //
  let Ls = un(vec3f(Lh.x * 0.7 + Vh.x * 0.6, 0.8, Lh.y * 0.7 + Vh.y * 0.6));
  let sd_ = saturate(dot(Rf, Ls));
  let sheen = pow(sd_, 8.0) * 0.5 + pow(sd_, 50.0) * 3.0;
  let spc = specularGGX(N, V, L, 0.25, vec3f(0.02));
  let spec = (sun * vis * spc / (1.0 + luminance(spc) / 5.0) * 0.8 + amb * sheen * open_) * S_gloss();
  let water = refl * F * open_ + wb * (1.0 - F) + spec;

  //
  let fa = smoothstep(0.3, 0.75, ua * S_foam() + w * 0.4 + run * 0.15);
  let Nf = un(Nm + vec3f(0.0, 0.6, 0.0));
  let occ = select((1.0 + 0.18 * back9) * mix(0.65, 1.1, saturate((sky - 0.35) * 1.6)), 1.0, gOn);
  var fcol = aeroLight(p, Nf, V, 0.9, occ, mix(0.25, 1.0, sh * mix(0.2, 1.0, vis)) * 0.6);
  //
  let fd = un(vec3f(Lh.x * 0.8 + Vh.x * 0.4, 0.9, Lh.y * 0.8 + Vh.y * 0.4));
  let shade = clamp(1.0 + S_form() * 0.6 * (dot(N, fd) - 0.3), 0.65, 1.5);
  fcol *= select(shade * mix(1.0, open_, 0.8) * (1.0 - S_dark() * 0.6 * core), 0.85 * gL * mix(1.0, shade, 0.3), gOn);
  fcol *= mix(S_bright(), S_runBright() * S_bright(), run) * clamp(1.0 + det * 0.22 + kvv * 0.08, 0.75, 1.35);
  //
  fcol += sun * (min(phaseHG(cst, 0.6), 1.0) * 0.6 + 0.06) * thin * S_glow();
  fcol += tr * 0.5;
  fcol *= mix(vec3f(0.82, 0.92, 0.95), vec3f(1.0), smoothstep(0.2, 0.9, fa) * (1.0 - 0.5 * core));
  fcol = foamKnee(fcol * frame.ev3.z, z);
  let Fw = F * 0.5 * (1.0 - w);
  fcol = fcol * (1.0 - Fw * 0.5) + refl * Fw * open_ + spec * 0.35 * (1.0 - w);
  var col = mix(water, fcol, fa * 0.95);
  let clrC = saturate(K_x1()) * run * smoothstep(K_x2() - 0.8, K_x2() + 0.4, u.dlo.w);
  if (clrC > 0.0) {
    //
    let Tc = exp(-vec3f(0.7, 0.5, 0.52) * clamp(Lw * 2.0, 0.2, 3.0));
    let Fc = clamp((0.1 + 0.9 * pow(1.0 - mu, 2.5)) * K_x4(), 0.0, 0.85);
    let rip = clamp(1.0 + det * 0.8 + kvv * 0.3, 0.4, 2.2);
    let wc = bg * Tc * 0.85 * (1.0 - Fc) + (refl * Fc + spec) * rip * open_;
    let thread = smoothstep(0.1, 1.2, det + kvv * 0.5 + 0.3) ;
    let churnC = saturate((aer - 0.15) / 0.6);
    let fc2 = saturate((thread * mix(0.35, 0.8, churnC) + churnC * smoothstep(0.3, 1.5, Lw) * 0.6) * K_x3());
    col = mix(col, mix(wc, fcol * 0.85, fc2), clrC);
    let gaps = smoothstep(cut * 0.8, cut * 3.0, tc * (1.0 + det * 0.8));
    alpha = mix(alpha, alpha * mix(0.35 + 0.55 * gaps, 1.0, fc2), clrC);
  }

  let dm = i32(S_debug() + 0.5);
  if (dm == 1) { col = vec3f(th / 1.5); alpha = 1.0; }
  if (dm == 2) { col = N * 0.25 + 0.25; }
  if (dm == 3) { col = vec3f(aer, coh, run) * 0.5; }
  if (dm == 4) { col = vec3f(saturate(dot(N, normalize(vec3f(-0.6, 0.7, 0.2)))) * 0.35 + 0.03); }
  if (dm == 5) { col = vec3f(vis, sky, sh) * 0.5; }
  if (dm == 6) { col = vec3f(kd * 0.5); alpha = 1.0; }
  if (dm == 8) { col = refl * F * open_ + spec; }
  if (dm == 9) { col = tr * 2.0; }
  if (dm == 10) { col = vec3f(F); }
  if (dm == 7) { col = vec3f(fa * 0.5, core * 0.5, thin * 0.5); }
  alpha *= u.tm.w * K_opacity();
  if (alpha < 0.004) { discard; }
  let sd = textureLoad(sceneDepthCopy, ci, 0);
  let vel = textureSampleLevel(lqB, sampClamp, guv(p), 0.0).xyz;
  let dt = min(frame.camFwd.w, 0.05) * K_motion();
  var o: O;
  o.c = vec4f(col * alpha, alpha);
  o.v = velocityFromClip(frame.viewProjNJ * vec4f(p, 1.0), frame.prevViewProjNJ * vec4f(p - vel * dt, 1.0));
  o.d = max(select(frame.params.z / max(z, frame.params.z), sd, alpha < 0.5), sd);
  return o;
}`;

export class Sheets {
  constructor(m, S, seamCode) {
    this.m = m;
    this.S = S;
    this.seamCode = seamCode;
    this.look = { ...SLOOK };
  }
  async init(cA, cB, cC, gb) {
    const m = this.m,
      ctx = m.ctx,
      dev = m.dev,
      S = this.S;
    this.ub = new ArrayBuffer((SHEAD + SKNOBS.length) * 4);
    this.uf = new Float32Array(this.ub);
    this.uu = new Uint32Array(this.ub);
    this.u = m.buf(this.ub.byteLength, GPUBufferUsage.UNIFORM);
    const ns = S.ns;
    this.attr = m.buf(ns * 8 + 4);
    Object.assign(S, await __slLinks('links-reachliquid', findLinks, S, m.h, m.data));
    this.nb = m.buf(S.nb.byteLength);
    dev.queue.writeBuffer(this.nb, 0, S.nb);
    S.nb = null;
    const st = m.buf(ns * 32);
    this.cap = Math.min(ns, Math.ceil(S.peak * 1.3) + 1000);
    const out = m.buf(this.cap * REC * 16);
    this.args = m.buf(32, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT);
    this.cA = cA;
    this.cB = cB;
    const Le = m.layout('uurrwr', 7),
      Ls = m.layout('uurrwwrt'),
      Lr = m.layout('uur'),
      Lb = (this.Lb = m.layout('uufff')),
      Lc = (this.Lc = m.layout('uufffffftf')),
      Lm = (this.Lm = m.layout('uufft'));
    const add = { srcFactor: 'one', dstFactor: 'one' },
      addT = { format: 'rgba16float', blend: { color: add, alpha: add } };
    const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
    const rp = (label, code, lay, targets, extra = {}) => {
      const mod = __speedSurface.shader(ctx, '// #include common\n// #include sceneinputs\n' + code, label);
      return __speedSurface.pipeline(dev, {
        label,
        layout: ctx.pipelineLayout(ctx.sceneInputLayout, lay, true),
        vertex: { module: mod, entryPoint: 'vs' },
        fragment: { module: mod, entryPoint: 'fs', targets },
        primitive: { topology: extra.topology || 'triangle-list' },
        ...(extra.depth ? { depthStencil: extra.depth } : {}),
      });
    };
    const comp = (label, code, lay) =>
      dev.createComputePipelineAsync({
        label,
        layout: ctx.pipelineLayout(lay, null, true),
        compute: { module: __speedSurface.shader(ctx, '// #include common\n' + code, label), entryPoint: 'main' },
      });
    const T2 = [{ format: 'rgba16float' }, { format: 'rgba16float' }];
    [this.pM, this.pE, this.pS, this.pR, this.pK, this.pBx, this.pBy, this.pC] = await Promise.all([
      rp('lsSheetBroad', BROAD, Lm, T2),
      comp('lsSheetEval', EVAL(this.seamCode), Le),
      comp('lsSheetShape', SHAPE, Ls),
      rp('lsSheetSplat', SPLAT, Lr, [addT, addT], { topology: 'triangle-strip' }),
      rp('lsSheetKids', KIDS, Lr, [addT]),
      rp('lsSheetBx', BLUR(true), Lb, T2),
      rp('lsSheetBy', BLUR(false), Lb, T2),
      rp(
        'lsSheetComp',
        COMP,
        Lc,
        [
          { format: ctx.HDR_FORMAT, blend: { color: over, alpha: { srcFactor: 'zero', dstFactor: 'one' } } },
          { format: ctx.VELOCITY_FORMAT },
        ],
        {
          topology: 'triangle-strip',
          depth: { format: ctx.DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'always' },
        },
      ),
    ]);
    this.gE = m.group(Le, [m.u, this.u, m.parts, this.attr, st, this.nb], 7);
    this.gS = m.group(Ls, [m.u, this.u, st, this.nb, out, this.args, gb, cC]);
    this.gR = m.group(Lr, [m.u, this.u, out]);
    this.loaded = -1;
    this.ia = new Uint32Array(8);
  }
  targets(w, h) {
    if (this.w === w && this.h === h) return;
    this.tex?.forEach((t) => t.destroy());
    const m = this.m;
    this.w = w;
    this.h = h;
    const mk = (s, i) =>
      scratchTexture(m.dev, [0, 1, 2, 0, 1, 2, 3, 0, 1][i], {
        size: [Math.ceil(w * s), Math.ceil(h * s)],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
    this.tex = [1, 1, 1, 0.5, 0.5, 0.5, 0.5, 0.25, 0.25].map(mk);
    const v = (this.v = this.tex.map((t) => t.createView()));
    this.gBx = m.group(this.Lb, [m.u, this.u, v[0], v[1], v[2]]);
    this.gBy = m.group(this.Lb, [m.u, this.u, v[3], v[4], v[2]]);
    this.gM = m.group(this.Lm, [m.u, this.u, v[5], v[6], this.cA]);
    this.gC = m.group(this.Lc, [m.u, this.u, v[0], v[1], v[2], v[5], v[6], v[7], this.cB, v[8]]);
  }
  any(f) {
    const l = this.S.live;
    return !l || !!(l[f] || l[f + 1]);
  }
  draw(enc, fr, engine, f, a) {
    const m = this.m,
      S = this.S,
      q = m.dev.queue,
      ns = S.ns,
      L = this.look;
    if (S.live && !S.live[f] && !S.live[f + 1]) return;
    this.targets(engine.width, engine.height);
    if (this.loaded !== f) {
      q.writeBuffer(this.attr, 0, S.attr, f * ns * 4, ns * 8);
      this.loaded = f;
    }
    const x = (f + a) / S.E,
      e0 = Math.min(S.nE - 1, Math.floor(x)),
      e1 = Math.min(S.nE - 1, e0 + 1);
    const kids = Math.max(0, Math.min(S.peak > 24000 ? 2 : 16, Math.round(L.kids / 2) * 2));
    const V = fr.frame.views,
      st = m.state;
    const c = [0, 1, 2].map((i) => (st.glo[i] + st.ghi[i]) / 2 - V.camPos[i]);
    const zref = Math.max(5, c[0] * V.camFwd[0] + c[1] * V.camFwd[1] + c[2] * V.camFwd[2]);
    this.uu.set([ns, S.K, e0, e1], 0);
    this.uf.set([x - e0, kids, this.cap, S.E / m.h.fps, zref, (2 * V.camRight[3]) / engine.height, 1, 0], 4);
    const me = m.ctx.services?.reachliquid?.burst?.end;
    if (me && !engine.off?.has('reachliquidMist') && !engine.off?.has('reachliquidBurst') && L.endHand !== 0) {
      const since = (f + a) / m.h.fps + m.h.film0 - (me.M.tPeak + (me.M.film0 ?? m.h.film0));
      if (since > 0) {
        this.uf[10] = me.M.yLow ?? 14;
        this.uf[11] = since;
      }
    }
    SKNOBS.forEach((k, i) => (this.uf[SHEAD + i] = L[k] ?? SLOOK[k]));
    q.writeBuffer(this.u, 0, this.ub);
    this.ia.set([4, 0, 0, 0, 6 * kids, 0, 0, 0]);
    q.writeBuffer(this.args, 0, this.ia);
    const cp = enc.beginComputePass({ label: 'lsSheets' });
    cp.setBindGroup(0, engine.globalBG);
    cp.setBindGroup(2, engine.emptyBG);
    cp.setBindGroup(3, m.ctx.sharedSvc.bindGroup);
    cp.setPipeline(this.pE);
    cp.setBindGroup(1, this.gE);
    cp.dispatchWorkgroups(Math.ceil(ns / 64));
    cp.setPipeline(this.pS);
    cp.setBindGroup(1, this.gS);
    cp.dispatchWorkgroups(Math.ceil(ns / 64));
    cp.end();
    if (!this.sbx) {
      this.sbx = [
        [1e9, 1e9, 1e9],
        [-1e9, -1e9, -1e9],
      ];
      for (const q of m.h.bounds || [])
        if (q)
          for (let i = 0; i < 3; i++) {
            this.sbx[0][i] = Math.min(this.sbx[0][i], q[i]);
            this.sbx[1][i] = Math.max(this.sbx[1][i], q[i + 3]);
          }
      this.sbx[1][1] = Math.max(this.sbx[1][1], (m.h.box?.[1] || m.h.dom[1])[1]);
    }
    const sb = this.sbx[0][0] < 1e8 ? __screenBox(V.viewProj, this.sbx[0], this.sbx[1], 8) : null;
    if (sb && (sb[2] <= sb[0] || sb[3] <= sb[1])) return;
    const pass = (views, pipe, g) => {
      const p = enc.beginRenderPass({
        colorAttachments: views.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
      });
      p.setBindGroup(0, engine.globalBG);
      p.setBindGroup(1, engine.sceneInputBG);
      p.setBindGroup(2, g);
      p.setBindGroup(3, m.ctx.sharedSvc.bindGroup);
      p.setPipeline(pipe);
      {
        const tx = this.tex[this.v.indexOf(views[0])];
        if (sb && tx) p.setScissorRect(...__scissor(sb, tx.width, tx.height, 12));
      }
      return p;
    };
    let p = pass([this.v[0], this.v[1]], this.pR, this.gR);
    p.drawIndirect(this.args, 0);
    p.end();
    p = pass([this.v[2]], this.pK, this.gR);
    if (kids) p.drawIndirect(this.args, 16);
    p.end();
    p = pass([this.v[3], this.v[4]], this.pBx, this.gBx);
    p.draw(3);
    p.end();
    p = pass([this.v[5], this.v[6]], this.pBy, this.gBy);
    p.draw(3);
    p.end();
    p = pass([this.v[7], this.v[8]], this.pM, this.gM);
    p.draw(3);
    p.end();
    p = enc.beginRenderPass({
      label: 'lsSheetComp',
      colorAttachments: [engine.views.color, engine.views.velocity].map((view) => ({
        view,
        loadOp: 'load',
        storeOp: 'store',
      })),
      depthStencilAttachment: { view: engine.views.depth, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    if (sb) p.setScissorRect(...__scissor(sb, engine.width, engine.height, 8));
    p.setPipeline(this.pC);
    p.setBindGroup(0, engine.globalBG);
    p.setBindGroup(1, engine.sceneInputBG);
    p.setBindGroup(2, this.gC);
    p.setBindGroup(3, m.ctx.sharedSvc.bindGroup);
    p.draw(4);
    p.end();
  }
  dispose() {
    this.tex?.forEach((t) => t.destroy());
  }
}

import { screenBox as __screenBox, scissor as __scissor } from '../crag.js';

import { install as __liqOrder } from './liq-order.js';
__liqOrder(Sheets, { rec: 9, key: 3, comp: 'w' });

import { install as __liqSeam2 } from '../liq-seam2.js';
__liqSeam2(Sheets, { part: 'sheets' });
