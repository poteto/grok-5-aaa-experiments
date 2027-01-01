import { scratchTexture } from '../../../engine/scratch.js';
import { links as __slLinks } from '../../../engine/speed-load-cache.js';
import * as __speedSurface from './speed-surface.js';

import { COMMON as SEA } from '../../parcel/field.js';
import { PARCEL_LIGHT, BODY } from '../../parcel/light.js';
import { SURFACE_TRANSPORT } from '../../parcel/transport.js';
import { COMMON, PLACE, CLUMP, STATEF, FLOWF, RUNF } from './shaders.js';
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
  'turb',
  'fray',
  'skin',
  'lift',
  'tscale',
  'lod',
  'torn',
  'root',
  'wetRun',
  'mass',
  'sheen',
  'green',
  'fingers',
  'clump',
  'runWhite',
  'runGap',
  'crisp',
  'cap',
  'capSize',
  'capWhite',
  'capLift',
  'pour',
  'runShade',
  'drop',
  'capBright',
  'ledge',
  'flatRun',
  'stretch',
  'runEdge',
  'runKid',
  'runLone',
  'runGloss',
  'runForm',
  'runClear',
  'runChurn',
  'runThread',
  'runRipple',
  'runGain',
  'strands',
  'strandSize',
  'strandGap',
];
export const SLOOK = {
  size: 1.6,
  aniso: 1,
  tear: 2.6,
  cut: 0.1,
  soft: 0.5,
  kids: 2,
  spread: 1,
  blur: 1,
  bright: 1.45,
  dens: 1,
  glow: 1.4,
  gloss: 1.1,
  aer: 1,
  coh: 1,
  veil: 1.0,
  relief: 1.0,
  thrown: 3.2,
  run: 1,
  runCut: 0.08,
  grain: 0.5,
  shutter: 0.012,
  tint: 0.75,
  sky: 1,
  debug: 0,
  streak: 0.06,
  dark: 0.5,
  runStreak: 0.14,
  foam: 1.3,
  kidSize: 0.42,
  detail: 1.3,
  ragged: 1,
  runBright: 1.5,
  runAlpha: 1.0,
  form: 1,
  clearK: 0.6,
  see: 0.2,
  runSize: 1.9,
  kidK: 1.5,
  fall: 1.2,
  turb: 1.0,
  fray: 1.0,
  skin: 1,
  lift: 1,
  tscale: 18,
  lod: 1,
  torn: 1,
  root: 1,
  wetRun: 1,
  mass: 0.8,
  sheen: 0.5,
  green: 0.8,
  fingers: 1.2,
  clump: 2.2,
  runWhite: 1.2,
  runGap: 1.0,
  crisp: 0.35,
  cap: 4,
  capSize: 2.3,
  capWhite: 0.7,
  capLift: 0.5,
  pour: 0.8,
  runShade: 1.0,
  drop: 3,
  capBright: 1.7,
  ledge: 1,
  flatRun: 0.8,
  stretch: 0.45,
  runEdge: 0.5,
  runKid: 0.3,
  runLone: 1,
  runGloss: 1.4,
  runForm: 0.35,
  runClear: 1,
  runChurn: 1,
  runThread: 1,
  runRipple: 1,
  runGain: 1.6,
  strands: 1,
  strandSize: 2.0,
  strandGap: 0.08,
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
  PLACE(seam) +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> u: U;
@group(1) @binding(1) var<uniform> su: SU;
@group(1) @binding(2) var<storage, read> parts: array<vec2u>;
@group(1) @binding(3) var<storage, read> attr: array<u32>;
@group(1) @binding(4) var<storage, read_write> st: array<vec4f>;
@group(1) @binding(5) var<storage, read> nb: array<u32>;
fn P(v: vec2u) -> vec3f { return u.qlo.xyz + vec3f(f32(v.x & 0xffffu), f32(v.x >> 16u), f32(v.y & 0xffffu)) * u.qlo.w; }
fn At(i: u32) -> vec4f {
  let v = attr[i];
  //
  if ((v >> 24u) > 0u) { return vec4f(f32(v >> 24u) / 12.0, 0.5, 1.0, f32((v >> 16u) & 15u) / 15.0); }
  return vec4f(f32(v & 255u) / 12.0, f32((v >> 8u) & 15u) / 15.0, f32((v >> 12u) & 1u), f32((v >> 16u) & 15u) / 15.0);
}
fn Gn(i: u32) -> f32 { let v = attr[i]; return select(f32((v >> 13u) & 3u) / 3.0, 1.0, (v >> 24u) > 0u); }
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
  var gone = mix(Gn(i), Gn(ns + i), t);
  if (A1.x <= 0.0) { fr = A2.yzw; gone = Gn(ns + i); } else if (A2.x <= 0.0) { fr = A1.yzw; gone = Gn(i); }
  if (distance(p1, p2) > lim) { if (t < 0.5) { p2 = p1; p3 = p1; vol = A1.x * (1.0 - 2.0 * t); } else { p1 = p2; p0 = p2; vol = A2.x * (2.0 * t - 1.0); } }
  if (distance(p0, p1) > lim) { p0 = p1; }
  if (distance(p3, p2) > lim) { p3 = p2; }
  let m1 = 0.5 * (p2 - p0); let m2 = 0.5 * (p3 - p1);
  let t2 = t * t; let t3 = t2 * t;
  var p = (2.0 * t3 - 3.0 * t2 + 1.0) * p1 + (t3 - 2.0 * t2 + t) * m1 + (3.0 * t2 - 2.0 * t3) * p2 + (t3 - t2) * m2;
  let vel = ((6.0 * t2 - 6.0 * t) * (p1 - p2) + (3.0 * t2 - 4.0 * t + 1.0) * m1 + (3.0 * t2 - 2.0 * t) * m2) / dt;
  //
  //
  var edge = 1.0;
  let cap = step(0.5, fr.y) * step(0.5, gone);
  if (u.csz.z > 0u) {
    p = lqPlace(p);
    edge = mix(1.0, smoothstep(-3.0, 1.0, seamDist(p.xz)), fr.y);
    //
    if (cap > 0.5) { let sh_ = seamHeight(p.xz); p.y = max(p.y, min(sh_, p.y + 5.0)); edge = smoothstep(1.0, 8.0, seamDist(p.xz)); }
  }
  p.y += cap * S_capLift();
  st[i * 2u] = vec4f(p, vol * edge * mix(mix(S_thrown(), S_run(), fr.y), S_cap(), cap));
  st[i * 2u + 1u] = vec4f(vel, f32(u32(saturate(fr.z) * 255.0) | (u32(saturate(fr.x) * 127.0) << 8u) | (u32(saturate(fr.y) * 31.0) << 15u) | (u32(saturate(gone) * 7.0 + 0.5) << 20u) | (1u << 23u)));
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

fn cD(p: vec3f) -> f32 { let q = guv(p); let o = max(max(-q, q - 1.0), vec3f(0.0)) * gsize(); return textureSampleLevel(lqC, sampClamp, q, 0.0).x * (1.0 - smoothstep(0.0, 4.0, max(o.x, max(o.y, o.z)))); }
fn outer2(v: vec2f) -> vec3f { return vec3f(v.x * v.x, v.x * v.y, v.y * v.y); }

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; let ns = su.n.x; if (i >= ns) { return; }
  var s0 = st[i * 2u]; if (s0.w <= 0.05) { return; }
  let s1 = st[i * 2u + 1u];
  let pk = u32(s1.w); let ae = f32(pk & 255u) / 255.0; let fl = f32((pk >> 8u) & 127u) / 127.0; let run = f32((pk >> 15u) & 31u) / 31.0; var gone = f32((pk >> 20u) & 7u) / 7.0;
  let p = s0.xyz; let vel = s1.xyz; let h = u.dhi.w;
  let toC = p - frame.camPos.xyz; let z = dot(toC, frame.camFwd.xyz);
  if (z < 1.0) { return; }
  let K = su.n.y;
  let gr = f32((grainB[i >> 2u] >> ((i & 3u) * 8u)) & 255u) / 255.0;
  //
  let pxh = h / (z * su.ref_.y);
  let far = (1.0 - smoothstep(3.0, 5.5, pxh)) * S_lod();
  let inner = smoothstep(0.3, 0.55, fl) * smoothstep(0.08, 0.25, cD(p)) * S_lod();
  let thinK = max(far * max(smoothstep(0.05, 0.2, fl), run), inner);
  let odd = (pcg(i * 13u + 5u) & 1u) == 1u;
  let lodW = select(1.0 + thinK, 1.0 - thinK, odd);
  if (lodW < 0.05) { return; }
  s0.w *= lodW;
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
  let cap = step(0.5, run) * step(0.5, gone);
  //
  gone = saturate(max(gone, 0.6 * smoothstep(1.8, 3.5, stretch) * (1.0 - smoothstep(0.4, 0.7, fl))) * S_torn()) * (1.0 - run);
  let coh = saturate(mix(smoothstep(0.08, 0.4, fl), held, 0.4) * S_coh() + run * 0.6) * (1.0 - 0.75 * gone);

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
  let an = S_aniso() * held * mix(1.0, 0.6, run);
  sg = mix(vec3f(1.0), sg, an);
  let grow = clamp(0.8 + 0.35 * stretch, 0.9, 1.5);
  //
  let bulk = smoothstep(0.12, 0.45, cD(p)) * smoothstep(0.3, 0.55, fl) * (1.0 - run);
  let shed = bulk * smoothstep(6.0, 15.0, length(vel)) * S_fray() * smoothstep(0.35, 0.7, ae);
  let sub = su.ref_.z;
  let rad = h * mix(S_size() * (1.0 + 0.25 * smoothstep(0.3, 0.7, fl)), mix(S_runSize(), S_capSize(), cap), run) * pow(sub, -0.45) * grow * (1.0 + 0.25 * thinK) * (1.0 + 0.4 * shed) * (1.0 - 0.15 * gone);
  let s3 = sg * rad;
  let M = mat3x3f(a1 * s3.x * s3.x * a1.x + a2 * s3.y * s3.y * a2.x + a3 * s3.z * s3.z * a3.x,
                  a1 * s3.x * s3.x * a1.y + a2 * s3.y * s3.y * a2.y + a3 * s3.z * s3.z * a3.y,
                  a1 * s3.x * s3.x * a1.z + a2 * s3.y * s3.y * a2.z + a3 * s3.z * s3.z * a3.z);
  var Cv = vec3f(dot(rx, M * rx), dot(rx, M * ry), dot(ry, M * ry));

  //
  let sp = length(vel);
  let falling = smoothstep(1.0, 8.0, -vel.y) * S_fall();
  //
  let stk = mix(S_streak() * (1.0 - 0.8 * coh) * (1.0 + gone * (1.2 * gr * gr)), S_runStreak(), run);
  var sv = vel * min(stk, mix(1.2 + 0.4 * gone, 1.4, run) / max(sp, 1e-3));
  //
  let off_ = smoothstep(0.2, 0.55, -vel.y / max(sp, 0.5)) * smoothstep(1.0, 4.0, -vel.y);
  let hang = run * (1.0 - cap) * S_pour() * (0.15 + 1.2 * off_ * S_ledge());
  sv.y -= hang;
  if (cap > 0.5) { sv = vec3f(-K_dirz(), 0.0, K_dirx()) * 1.8 + vel * min(0.06, 0.8 / max(sp, 1e-3)); }
  //
  sv.y -= (1.0 - run) * falling * min(-vel.y * (0.06 + 0.08 * gone * gr), 1.6);
  let sv2 = vec2f(dot(sv, rx), dot(sv, ry));
  Cv += outer2(sv2) * 0.5;

  let px = z * su.ref_.y; let mn = px * px * 0.6; Cv.x += mn; Cv.z += mn;
  let mid = 0.5 * (Cv.x + Cv.z); let dv = sqrt(max(0.25 * (Cv.x - Cv.z) * (Cv.x - Cv.z) + Cv.y * Cv.y, 0.0));
  let e1 = mid + dv; let e2 = max(mid - dv, max(e1 / mix(36.0, 10.0, run), mn));
  var ax = vec2f(1.0, 0.0);
  if (abs(Cv.y) > 1e-8) { ax = normalize(vec2f(e1 - Cv.z, Cv.y)); } else if (Cv.z > Cv.x) { ax = vec2f(0.0, 1.0); }

  //
  let cs = u.glo.w * f32(u.cdim.w); let e3 = max(cs * 1.3, 3.0 * K_wave());
  let V = -un(toC);
  let pc = p + V * cs * 0.5;
  let gc = -vec3f(cD(pc + vec3f(e3, 0, 0)) - cD(pc - vec3f(e3, 0, 0)), cD(pc + vec3f(0, e3, 0)) - cD(pc - vec3f(0, e3, 0)), cD(pc + vec3f(0, 0, e3)) - cD(pc - vec3f(0, 0, e3)));
  var N = gc / max(length(gc), 0.25 * cD(pc) + 0.004);
  let flat_ = (1.0 - smoothstep(0.1, 0.4, lam.z / lam.y)) * held;
  let outw = N - cen / (h * 2.0) + V * 0.3;
  let ns3 = select(-a3, a3, dot(a3, outw) > 0.0);
  N = un(N + ns3 * flat_ * 0.2 - cen / (h * 2.0) * held * 0.4 + V * 0.15 + vec3f(0.0, 0.3 * run, 0.0));
  //
  let nv = dot(N, V);
  if (nv < 0.35) { N = un(N + V * (0.35 - nv) * 1.2); }

  let sparse = (1.0 - run) * smoothstep(0.55, 0.8, fl) * (1.0 - smoothstep(0.15, 0.6, s0.w / lodW / max(S_thrown(), 0.1)));
  let vol = s0.w * (1.0 - 0.2 * gone) * (1.0 - 0.8 * sparse) * h * h * h * max(1.0 + S_grain() * (gr - 0.5) * 2.0 * (1.0 - coh * 0.6 * (1.0 - min(shed, 1.0))) * (1.0 - run), 0.15) * mix(1.0, smoothstep(0.1, 0.6, held), run * (1.0 - cap) * S_runLone());
  let o0 = atomicAdd(&args[1], 1u);
  if (f32(o0) >= su.ep.z) { return; }
  atomicMax(&args[5], o0 + 1u);
  let o = o0 * ${REC}u;
  //
  let outN = un(gc / max(length(gc), 1e-4) - cen / (h * 2.0));
  let skin_ = saturate(length(gc) / (0.3 * cD(pc) + 0.02));
  let under = smoothstep(0.1, -0.5, outN.y);
  let fing = S_fingers() * skin_ * (1.0 - run) * smoothstep(6.0, 14.0, sp) * smoothstep(0.75, 1.0, gr) * smoothstep(0.5, 0.75, ae) * (1.0 - smoothstep(0.6, 0.85, fl)) * (1.0 - 0.5 * gone);
  let bulge = outN * (gr - 0.4) * 1.2 * shed * skin_ + (rnd3(i * 3u + 11u) - 0.5) * vec3f(2.4, 1.2, 2.4) * gone * K_wave() * S_spread() + vec3f(0.0, -1.0, 0.0) * under * shed * gr * gr * 1.0 + un(outN + vel / max(sp, 1e-3)) * fing * 1.4 * K_wave();
  outS[o] = vec4f(p + bulge - vec3f(0.0, hang * 0.6, 0.0), vol * mix(1.0, mix(mix(1.0, S_flatRun(), K_onRock()), 1.0, off_), run * (1.0 - cap)) / (6.2832 * sqrt(e1 * e2)));
  outS[o + 1u] = vec4f(ax * sqrt(e1) * (1.0 + 0.6 * fing), vec2f(-ax.y, ax.x) * sqrt(e2) * (1.0 - 0.15 * fing));
  outS[o + 2u] = vec4f(ae, coh * (1.0 - 0.3 * min(shed, 1.0) * max(under, 0.3)), run - gone + cap, z);
  //
  let fresh = smoothstep(0.6, 0.85, fl) * (1.0 - smoothstep(0.3, 0.6, ae)) * (1.0 - run);
  outS[o + 3u] = vec4f(dot(N, rx), dot(N, ry), min(s0.w / lodW * mix(1.0, 5.0 / max(S_run(), 0.5), run), 2.0) * lodW * (1.0 + 0.8 * gone) * (1.0 - 0.85 * fresh) * mix(1.0, S_runKid(), run * (1.0 - cap)), f32(i));
  let loose = max(1.0 - coh, gone);
  let f0 = (rnd3(i + su.n.z * 7919u) - 0.5) * h * 2.0; let f1 = (rnd3(i + su.n.w * 7919u) - 0.5) * h * 2.0;
  outS[o + 4u] = vec4f(ka[0] + f0 * (1.0 - kw.x), su.ep.x);
  outS[o + 5u] = vec4f(ka[1] + f0.zxy * (1.0 - kw.y), loose);
  outS[o + 6u] = vec4f(ka[2] + f1 * (1.0 - kw.z), f32(su.n.z));
  outS[o + 7u] = vec4f(vel, falling);
  outS[o + 8u] = vec4f(ka[3] + f1.zxy * (1.0 - kw.w), shed);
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
  let t = i.a.x * max(exp(-0.5 * r2) - 0.1353, 0.0) * 1.68 * seen(i.pos.xy, i.a.w - 0.5 * (1.0 - max(i.b.z, 0.0)), mix(1.6, 2.5, saturate(i.b.z)) + 1.5 * saturate(i.b.z - 1.0));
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
  if (ew < 0.02 || s3.z <= 0.001) { return v; }
  let seed = u32(s3.w) * 977u + (u32(k2.w) + e) * 7919u + (ci >> 1u) * 131u;
  let r = rnd3(seed); let r2 = rnd3(seed + 17u);
  let h = u.dhi.w; let loose = k1.w; let run = saturate(s2.z); let cap = saturate(s2.z - 1.0); let torn = max(-s2.z, 0.0);
  let A = select(k0.xyz, k2.xyz, e == 1u); let B = select(k1.xyz, sp[o + 8u].xyz, e == 1u);
  let age = select(k0.w, k0.w - 1.0, e == 1u) * su.ep.w;
  let vel = k3.xyz; let sp_ = length(vel); let dir = vel / max(sp_, 1e-3);
  let strand = f32((ci >> 1u) & 1u);
  var off = mix(A * (0.15 + 0.85 * r.x) + B * (r.y - 0.3) * 0.5, B * (0.15 + 0.85 * r.x) + A * (r.y - 0.3) * 0.5, strand) * S_spread();
  off += (r2 - 0.5) * h * 0.5;
  off += (r2.zxy - 0.5) * (1.6 * loose * age + 3.0 * torn * (age + 0.5));
  let along = min(sp_ * mix(0.04 + 0.1 * loose, 0.1, run), 1.5 + loose);
  off += dir * (r.z - 0.5) * along;
  let shed = sp[o + 8u].w;
  let n3 = frame.camRight.xyz * s3.x + frame.camUp.xyz * s3.y;
  off += (un(vec3f(r2.x, r2.y, r.y) - 0.5 + n3 * 0.8) * 2.2 + vec3f(0.0, -1.2, 0.0) * saturate(0.3 - s3.y * 2.0)) * shed * (0.2 + r.z * r.z * 1.3);
  let p = s0.xyz + off;
  let z = dot(p - frame.camPos.xyz, frame.camFwd.xyz);
  let rx = frame.camRight.xyz; let ry = frame.camUp.xyz;
  let px = z * su.ref_.y;
  let ld = mix(A, B, strand);
  let kv3 = vel * (S_shutter() * 1.5 + mix(0.005 + 0.035 * torn * r.y * r.y, 0.035, run)) - vec3f(0.0, k3.w * (1.0 - run) * min(-vel.y * 0.06, 1.0), 0.0);
  let st2 = vec2f(dot(ld, rx), dot(ld, ry)) * 0.3 + vec2f(dot(kv3, rx), dot(kv3, ry));
  var L = length(st2); let ax = select(vec2f(0.0, 1.0), st2 / max(L, 1e-4), L > 1e-4);
  let rw = h * S_kidSize() * (0.5 + 1.0 * r2.x * r2.x + 0.2) * (1.0 + 0.3 * run + 0.8 * cap + 0.4 * k3.w + 1.0 * shed) * (1.0 - 0.15 * loose * (1.0 - run));
  let wd = max(rw, px * 0.8);
  L = clamp(L, wd, wd * mix(5.0 + 3.0 * torn, 3.0, run));
  let c = corner(((0x34u >> q6) & 1u) * 2u + ((0x16u >> q6) & 1u));
  let q = ax * c.x * L + vec2f(-ax.y, ax.x) * c.y * wd;
  v.pos = frame.viewProj * vec4f(p + rx * q.x + ry * q.y, 1.0);
  v.q = c;
  let amt = s3.z * ew * 2.0 / su.ep.y * (rw / wd) * S_kidK() * (0.4 + 1.2 * r.z);
  v.a = vec4f(amt, r2.y, s2.x, z);
  v.b = vec2f(run + cap, 0.0);
  return v;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let r2 = dot(i.q, i.q);
  let t = i.a.x * max(1.0 - r2, 0.0) * seen(i.pos.xy, i.a.w - 0.3 * (1.0 - i.b.x), mix(1.2, 2.5, saturate(i.b.x)));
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
  let stp = clamp(u.dhi.w * 0.45 * S_blur() / px, 1.0, 6.0) * 1.3 * frame.resolution.zw * ${first ? 'vec2f(1.0, 0.0)' : 'vec2f(0.0, 1.0)'};
  var a = vec4f(0.0); var b = vec4f(0.0); var ws = 0.0;
  for (var k = -3; k <= 3; k++) {
    let w = exp(-f32(k * k) / 4.8); let q = uv + stp * f32(k);
    let A = textureSampleLevel(tA, sampClamp, q, 0.0); let B = textureSampleLevel(tB, sampClamp, q, 0.0);
    ${first ? 'a += vec4f(A.x, A.w, A.y, textureSampleLevel(tK, sampClamp, q, 0.0).x) * w; b += vec4f(B.xyz, A.z - 3.0 * A.x * clamp(B.w / max(A.w, 1e-6), -1.0, 1.0)) * w;' : 'a += A * w; b += B * w;'}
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
@group(2) @binding(5) var lqC: texture_3d<f32>;
fn cD(p: vec3f) -> f32 { return textureSampleLevel(lqC, sampClamp, guv(p), 0.0).x; }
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
  let FD = formDir(); let L2 = normalize(vec2f(dot(FD, rx), dot(FD, ry)) + vec2f(0.0, 0.2));
  var mass = Sm.x; var toward = 0.0; var above = 0.0; var near = Sm.x;
  for (var k = 0; k < 8; k++) {
    let an = f32(k) * 2.4; let d = 0.5 + 0.35 * f32(k);
    let sm_ = S(uv + vec2f(cos(an), sin(an)) * d * m2uv);
    mass += sm_; near = max(near, sm_ * (1.0 - 0.15 * d));
    let dl = 0.4 + 0.11 * f32(k * k);
    toward += S(uv + L2 * dl * m2uv);
    above += S(uv + vec2f(0.25 * cos(an), 1.0) * dl * 0.8 * m2uv);
  }
  mass /= 9.0; toward /= 8.0; above /= 8.0;
  if (mass + toward + above < 1e-3) { return FO(vec4f(0.0, 0.0, 0.0, 1.0), vec4f(0.0, 0.0, 0.0, 1.0)); }
  let gr_ = 2.6 * K_wave();
  let gm = vec2f(S(uv + vec2f(gr_, 0.0) * m2uv) - S(uv - vec2f(gr_, 0.0) * m2uv) + S(uv + vec2f(gr_, gr_) * 0.6 * m2uv) - S(uv - vec2f(gr_, gr_) * 0.6 * m2uv) + S(uv + vec2f(gr_, -gr_) * 0.6 * m2uv) - S(uv - vec2f(gr_, -gr_) * 0.6 * m2uv),
                 S(uv + vec2f(0.0, gr_) * m2uv) - S(uv - vec2f(0.0, gr_) * m2uv) + S(uv + vec2f(gr_, gr_) * 0.6 * m2uv) - S(uv - vec2f(gr_, gr_) * 0.6 * m2uv) - S(uv + vec2f(gr_, -gr_) * 0.6 * m2uv) + S(uv - vec2f(gr_, -gr_) * 0.6 * m2uv)) / (3.0 * gr_);
  let rd = viewRayJittered(uv);
  let p = frame.camPos.xyz + rd * (z / dot(rd, frame.camFwd.xyz));
  let cs = u.glo.w * f32(u.cdim.w);
  let la = textureSampleLevel(lqA, sampClamp, guv(p - rd * cs * 0.5), 0.0);
  let lc = textureSampleLevel(lqC, sampClamp, guv(p - rd * cs * 0.7), 0.0);
  //
  let fv = exp(-lc.w * 0.6 / K_wave());
  if (gairOn()) { let gs = gairSurf(p); return FO(vec4f(mass, toward, above, seaKey(p + vec3f(0.0, 1.0, 0.0))), vec4f(gm, -log(max(gs.y, 0.03)) / 0.9, gs.x)); }
  return FO(vec4f(mass, toward, above, seaKey(p + vec3f(0.0, 1.0, 0.0))), vec4f(gm, la.y, select(1.0, mix(la.z, fv, 0.6), la.z > 0.0)));
}`;

const COMP =
  '\n// #include gilair\n' +
  LIBC +
  LIGHTLIB +
  RND +
  CLUMP +
  /* wgsl */ `
@group(2) @binding(10) var<storage, read> coreM: array<vec4f>;` +
  STATEF +
  FLOWF +
  RUNF +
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
//
fn turbAt(p0: vec3f, v0: vec3f, sc: f32) -> vec4f {
  //
  let k3 = vec3f(0.6, 1.0, 1.0); let p = p0 * k3; let v = v0 * k3;
  let per = 0.5; let t = u.dlo.w / per;
  let a = fract(t); let b = fract(t + 0.5);
  let w = 1.0 - abs(2.0 * a - 1.0);
  let oa = fract(floor(t) * vec3f(0.371, 0.713, 0.529)); let ob = fract(floor(t + 0.5) * vec3f(0.613, 0.291, 0.877)) + 0.37;
  let na = volNoise((p - v * (a - 0.5) * per) / sc + oa); let nb = volNoise((p - v * (b - 0.5) * per) / sc + ob);
  let m = vec4f(0.72, 0.5, 0.5, 0.5);
  return (mix(nb, na, w) - m) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
}
//
//
fn pour1(q: vec2f, size: f32, s: f32) -> vec3f {
  let t = u.dlo.w * 7.0 * K_runFlow();
  let w = (texNoise(vec2f(q.x / (size * 10.0), q.y / (size * 24.0)) + s).r - 0.5) * 2.4;
  let uq = q.x / size + w; let i0 = floor(uq);
  var best = 0.0; var side = 0.0; var wt = 0.0;
  for (var k = -1; k <= 1; k++) {
    let i = i0 + f32(k); let h = hash33(vec3f(i, s * 91.0, 7.0));
    let ctr = i + 0.1 + 0.8 * h.x + sin(q.y * (0.3 + 0.3 * h.y) + h.y * 20.0) * 0.18;
    //
    let pul = sin((q.y - t) * (0.35 + 0.3 * h.x) + h.y * 40.0) * 0.6 + sin((q.y - t * 1.15) * 1.1 + h.z * 30.0) * 0.3;
    let r = (0.22 + 0.4 * h.z * h.z) * (1.0 + 0.35 * pul);
    let d = (uq - ctr) / r;
    let v = saturate(1.0 - abs(d));
    if (v > best) { best = v; side = d; wt = h.y; }
  }
  let fine = (texNoise(vec2f(q.x / (size * 3.0), (q.y - t) / (size * 20.0)) + s).r - 0.5) * 4.0;
  let v = best + fine * 0.16 * smoothstep(0.0, 0.2, best);
  return vec3f(v, saturate(smoothstep(0.1, 0.8, v) * (0.55 + 0.6 * wt) + fine * 0.2), side);
}
fn pourStrands(p: vec3f, dir: vec2f, size: f32) -> vec3f {
  //
  let cr_ = normalize(frame.camRight.xz + 1e-4);
  let id = floor(atan2(cr_.y, cr_.x) * 2.546479 + 0.5); let a = id * 0.3926991; let ac = vec2f(cos(a), sin(a));
  //
  let lean = dot(dir, ac) * 0.3;
  return pour1(vec2f(dot(p.xz, ac) + (p.y - K_sea()) * lean, -p.y), size, fract(id * 0.618 + 16.0));
}
struct O { @location(0) c: vec4f, @location(1) v: vec2f, @builtin(frag_depth) d: f32 };
@fragment fn fs(@builtin(position) fc: vec4f) -> O {
  let uv = fc.xy * frame.resolution.zw;
  let ci = vec2i(fc.xy);
  let A = textureLoad(tA, ci, 0); let Kc = textureLoad(tK, ci, 0);
  let th = A.x; let kd = Kc.x;
  let Sm = S(uv);
  if (th < 0.003 && kd < 0.01 && Sm.x < 0.01) { discard; } let Tm = textureSampleLevel(tT, sampClamp, uv, 0.0);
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
  let cap = saturate(select(select(0.0, Kc.w / max(kd, 1e-5) - 1.0, kd > 0.02), B.w * iw - 1.0, has));
  let tornS = saturate((cr - 0.6) / 2.6);
  let torn = saturate(select(tornS, mix(saturate(-B.w * iw), tornS, 0.5), has)) * (1.0 - run);
  var aer = mix(A.y * it, Sm.z * its, mixS);
  let coh = saturate(mix(A.z * it, saturate(cr + 3.0 * runS - 3.0 * tornS), mixS));
  let z = su.ref_.x + zr;
  let rd = viewRayJittered(uv); let V = -rd;
  let cosv = dot(rd, frame.camFwd.xyz);
  let p = frame.camPos.xyz + rd * (z / cosv);
  let rx = frame.camRight.xyz; let ry = frame.camUp.xyz;
  let KS = K_wave();

  //
  let kv = select(0.5, Kc.y / max(kd, 1e-5), kd > 1e-3);
  let det = clamp((kd - Sm.w) / (Sm.w + 0.12), -1.0, 2.0) * S_detail();
  let kvv = (kv - 0.5) * 2.0 * saturate(kd * 4.0) * S_detail();

  let cut = mix(S_cut(), S_runCut(), run) * pow(su.ref_.z, 0.6);
  let Mb = textureSampleLevel(tM, sampClamp, uv, 0.0); let Nb = textureSampleLevel(tN, sampClamp, uv, 0.0);
  let vel = textureSampleLevel(lqB, sampClamp, guv(p), 0.0).xyz;
  let spd = length(vel);
  let tv = vel * min(1.0, 14.0 / max(spd, 1e-3));
  var T1 = vec4f(0.0); var T2 = vec4f(0.0);
  if (run < 0.98) { T1 = turbAt(p, tv, S_tscale() * KS); T2 = turbAt(p + 5.3, tv, S_tscale() * 0.4 * KS); }
  let tb = clamp(T1.a * 3.0 + T1.g * 1.2 + T2.a * 2.2 + T2.b * 1.5, -1.5, 1.5) * S_turb() * (1.0 - 0.6 * run);
  let mass = Mb.x; let toward = Mb.y; let above = Mb.z;
  let nearM = max(mass * 1.6, max(above, toward) * 1.5);

  //
  let alone = 1.0 - smoothstep(cut * 0.4, cut * 2.5, mass);
  let solid = smoothstep(0.3, 1.0, Sm.x / max(KS, 0.6)) * (1.0 - 0.6 * torn);
  let w = max(max(1.0 - smoothstep(0.15, 0.55, coh), smoothstep(0.2, 0.8, torn)) * (1.0 - 0.8 * solid), alone * 0.7) * (1.0 - run);
  let heavy = saturate(smoothstep(0.6, 2.5, nearM) * S_fray()) * (1.0 - run);
  let cut2 = cut + heavy * min(nearM, 6.0) * 0.1 * clamp(1.0 + tb * 1.5, 0.0, 3.0);
  let tc = th * max(1.0 + det * 0.6 * S_ragged() + tb * 0.45, 0.15) + kd * cut * (0.8 + heavy) * S_ragged();
  let sw = S_soft() * (1.0 + 0.3 * run) * (1.0 + 0.3 * heavy);
  let crisp = smoothstep(cut2 * max(1.0 - 0.7 * sw, 0.1), cut2 * (1.0 + sw), tc);
  //
  let gaps = clamp(1.0 + tb * 0.7 * torn + det * 0.4, 0.2, 2.2);
  let strand = smoothstep(0.12, 0.5, (min(th, 0.8) * 1.3 + kd * 1.0) * gaps);
  //
  let drops = max(strand * 0.95, (1.0 - exp(-(th * 1.5 + kd * 1.0) * S_veil())) * 0.2);
  let fringe = max(smoothstep(0.25, 0.8, kd * 1.3 * gaps) * 0.85, drops * 0.5) * smoothstep(0.25, 0.55, aer);
  var alpha = mix(max(crisp, fringe), drops * mix(1.0, 0.8, alone), w);

  //
  var cl = vec4f(0.0); var rf = vec4f(0.0);
  let rr_ = run * (1.0 - cap);
  if (cap > 0.02) {
    let cv = vel * min(1.0, 8.0 / max(spd, 1e-3));
    cl = clumpAt(p * vec3f(1.0, 1.6, 1.0), cv * vec3f(1.0, 1.6, 1.0), S_clump() * 0.9);
  }
  //
  let jth = mix(th, Sm.x, 0.65) / cut * max(K_runoff(), 1.0) * S_runGain();
  if (rr_ > 0.98 && jth < 0.3 && S_debug() < 0.5) { discard; }
  var pst = vec3f(1.0, 0.5, 0.0); var pcov = 1.0;
  let sk_ = saturate(S_strands()) * rr_;
  if (rr_ > 0.02) {
    rf = runFlow(p, bedAt(p.xz).yz, K_runSize());
            //
    var zs = 0.0; var zw = 0.0; let zo = frame.resolution.zw * clamp(3.0 / (z * su.ref_.y), 4.0, 40.0);
    for (var k = 0; k < 8; k++) { let an = f32(k) * 0.785398; let q = uv + vec2f(cos(an), sin(an) * 1.5) * zo; zs += textureSampleLevel(tT, sampClamp, q, 0.0).x; zw += S(q).y; }
    zs += Tm.x; zw += Sm.y;
    let zp = su.ref_.x + select(zr, zs / max(zw, 1e-7), zw > 1e-5);
    let pp = frame.camPos.xyz + rd * (zp / cosv);
    var pd = bedAt(pp.xz).yz;
    for (var k = 0; k < 4; k++) { pd += bedAt(pp.xz + vec2f(f32(k & 1), f32(k >> 1)) * 16.0 - 8.0).yz; }
    pst = pourStrands(pp, pd * 0.2, S_strandSize());
  }
  let flowN = clamp(cl.x + det * 0.25, -2.0, 2.0);
  let rth = min(tc, cut * 8.0) / cut;
  let rBody = smoothstep(1.0, 8.0, jth);
  let lone = smoothstep(0.25, 1.0, mass / cut * 1.5 + above / cut * 0.3);
  //
  let runW = saturate(aer * S_runWhite() * S_runChurn() * mix(0.7, 1.2, rBody));
  let fr0 = froth(flowN, S_capWhite(), S_crisp());
  var fr1 = runFroth(rf + vec4f(det * 0.1, 0.0, 0.0, 0.0), runW, smoothstep(0.8, 5.0, jth));
  fr1.x = saturate(fr1.x * mix(S_runThread(), 1.0, smoothstep(0.2, 0.6, runW)));
  //
  pcov = smoothstep(0.05, 0.5, pst.x - 0.3 * (1.0 - smoothstep(1.0, 4.0, jth)) + rf.x * 0.08);
  fr1 = mix(fr1, vec2f(saturate(mix(fr1.x, max(fr1.x, smoothstep(0.1, 0.6, runW + rf.x * 0.15)), 0.85) * mix(0.7, 1.15, pst.y)), mix(fr1.y, pst.y, 0.7)), sk_);
  let fr = mix(fr1, fr0, cap);
  let rEdge = 1.0 - smoothstep(2.0, 6.0, rth);
  let rCov = smoothstep(0.6, 1.5, rth * exp2(flowN * S_runEdge() * rEdge));
  //
  let jCov = smoothstep(1.0, 3.5, jth * exp2(rf.x * S_runEdge() * 2.0 * (1.0 - 0.3 * rBody))) * mix(1.0, lone, S_runLone());
  let rTau = mix(S_runGap() * (0.5 + 0.8 * rBody), 2.6 * (0.7 + 0.3 * fr.y) * mix(0.75, 1.0, rBody), fr.x);
  let runA = jCov * (1.0 - exp(-rTau * (1.0 + 0.3 * sk_))) * mix(1.0, mix(S_strandGap(), 1.0, pcov), sk_);
  //
  let capA = max(rCov * fr.x * (0.75 + 0.22 * fr.y), smoothstep(0.5, 1.3, kd) * 0.6 * smoothstep(-0.6, 0.4, flowN));
  alpha = mix(alpha, mix(runA * saturate(K_runoff()), capA, cap) * S_runAlpha(), run);
  if (alpha < 0.004 && S_debug() < 0.5) { discard; }

  let L = frame.keyDir.xyz; let Lh = normalize(L.xz + 1e-5); let Vh = normalize(V.xz + 1e-5);
  let px = z * su.ref_.y;

  //
  let e = clamp(u.dhi.w * 1.5 / px, 2.0, 14.0);
  let ex = vec2f(e * frame.resolution.z, 0.0); let ey = vec2f(0.0, e * frame.resolution.w);
  let gt = vec2f(S(uv + ex).x - S(uv - ex).x, S(uv - ey).x - S(uv + ey).x) / (2.0 * e * px);
  let f = clamp(u.dhi.w * 0.35 / px, 1.0, 4.0);
  let fx = vec2f(f * frame.resolution.z, 0.0); let fy = vec2f(0.0, f * frame.resolution.w);
  let gk = vec2f(Kd(uv + fx) - Kd(uv - fx), Kd(uv - fy) - Kd(uv + fy)) / (Sm.w + 0.25);
  let gm = Nb.xy;
  var tbump = (cl.w * 0.5 + cl.y * 0.3) * cap + rf.y * 0.25 * rr_ - pst.z * 0.6 * sk_;
  let rip = vec2f(rf.y, rf.x * 0.7 + (rf.w - 0.4)) * 0.35 * S_runRipple() * rr_;
  if (run < 0.98) { let T3 = turbAt(p + (rx + ry) * 0.7, tv, S_tscale() * KS); tbump = (T1.g - T3.g) * 3.0 * S_turb(); }
  let slM = clamp(-gm / (0.3 + mass) * 4.0 * S_form(), vec2f(-2.5), vec2f(2.5));
  let slF = clamp(-gt / (0.25 + Sm.x) * 0.7 * S_form() - gk * 0.25 * S_relief() + vec2f(T2.g, T1.g - T2.a) * 1.2 * S_turb(), vec2f(-2.0), vec2f(2.0));
  let N0 = un(rx * n2.x + ry * n2.y - frame.camFwd.xyz * sqrt(max(1.0 - dot(n2, n2), 0.02)));
  //
  let Nm = un(N0 * 0.55 + (rx * slM.x + ry * slM.y) * 1.2 + V * 0.5);
  let NmR = un(mix(Nm, un(N0 + V * 0.6), rr_ * (1.0 - S_runForm())));
  var N = un(NmR + (rx * slF.x + ry * slF.y) * mix(0.6, 0.4, rr_) + rx * rip.x + ry * rip.y);
  let ndv = dot(N, V); if (ndv < 0.05) { N = un(N + V * (0.05 - ndv)); }

  //
  let gq = guv(p); let go = max(max(-gq, gq - 1.0), vec3f(0.0)) * gsize(); let outside = smoothstep(0.0, 4.0, max(go.x, max(go.y, go.z)));
  let gOn = gairOn(); let gL = clamp(Nb.w, 0.3, 2.2);
  let sky = mix(Nb.w, 1.0, outside);
  let sh = Mb.w * K_key();
  let sun = frame.keyColor.rgb * max(sh, 0.25 * (1.0 - run));
  let amb0 = ambientDiffuse(vec3f(0.0, 1.0, 0.0));
  let back9 = smoothstep(0.2, 0.95, dot(-Vh, Lh));
  let amb = mix(vec3f(luminance(amb0)), amb0, 0.5) * (1.0 + 0.22 * back9) * S_sky();
  let cst = dot(rd, L);
  let Lw = max(mix(th, Sm.x, 0.5), 0.03);
  let lp = select(Nb.z * (1.0 - outside) * 1.5 + Lw * 0.8, Nb.z * 1.5 + Lw * 0.8, gOn);
  let FD = formDir();
  let facing = saturate(dot(un(mix(NmR, N, 0.45)), FD) * 0.8 + 0.4);
  let reach = select(mix(0.35, 1.0, saturate(sky * 1.4 - 0.2)) * (1.0 / (1.0 + max(toward - mass * 0.5, 0.0) * 0.6 / KS / (1.0 + mass * 0.3))), saturate(gL), gOn);
  let lit = select(smoothstep(-0.05, 1.0, facing * mix(0.55, 1.15, reach) + 0.2 * tbump + 0.1 * tb), saturate(0.5 + 0.8 * (gL - 1.0) + 0.2 * tbump + 0.1 * tb), gOn);
  let form = select(mix(1.0, mix(0.64, 1.15, lit), saturate(S_mass()) * mix(1.0, S_runForm() + 0.2, rr_)), 0.92 * gL, gOn);
  let core = smoothstep(0.25, 1.6, mass * 1.2) * (1.0 - 0.7 * run);
  let thin = (1.0 - smoothstep(0.3, 2.5, lp)) * (1.0 - 0.8 * run);
  let open_ = select(mix(1.0, 0.75, saturate(above * 0.5)), clamp(0.92 * gL, 0.7, 1.05), gOn);
  aer = saturate(aer * S_aer());

  //
  let rim = max(1.0 - smoothstep(0.3, 1.2, th / max(nearM, 0.05)), saturate(length(gm) / (0.3 + mass) * 2.0)) * heavy;
  let ua = saturate(aer + S_skin() * (1.0 - run) * 0.12 * rim + kvv * 0.02 + det * 0.025 + tb * 0.1 + 0.1 * torn);

  //
  let M = medium(ua * 0.6, clamp(Lw * 2.5, 0.5, 5.0));
  let Ml = medium(ua * 0.6, clamp(lp * 1.2, 0.3, 12.0));
  let lobe = 0.3 + 2.0 * min(phaseHG(cst, 0.45), 1.0);
  var tr = tint(Ml.T) * vec3f(0.85, 1.06, 0.98) * sun * INV_PI * lobe * S_glow() * (0.25 + 0.75 * thin) * (1.0 - 0.7 * run);
  tr *= clamp(0.85 + det * 0.3, 0.6, 1.3);
  tr /= 1.0 + luminance(tr) / 0.5;
  let slate = mix(vec3f(0.022, 0.045, 0.05), vec3f(0.016, 0.046, 0.043), S_green()) * K_body() * mix(1.0, 1.0 / max(K_runDark(), 0.2), rr_);
  let Ein = amb * mix(0.8, 1.5, lit);
  let buv = clamp(uv + vec2f(dot(N, rx), -dot(N, ry)) * 0.015 * min(Lw, 2.0), vec2f(0.001), vec2f(0.999));
  let bg = textureSampleLevel(sceneColorCopy, sampClamp, buv, 0.0).rgb;
  let Tv = tint(M.T) * S_see() * (1.0 - core) * mix(1.0, 1.3, run);
  var wb = (slate * 1.3 + tint(M.R) * mix(0.4, 0.15, rr_)) * Ein + tr;
  wb = wb * (1.0 - Tv * 0.5) + bg * Tv * 0.7;

  let mu = max(dot(N, V), 0.03);
  let gl_ = mix(1.0, S_runGloss(), rr_);
  let F = clamp((0.05 + 0.95 * pow(1.0 - mu, 4.0)) * S_gloss() * mix(1.0, gl_, rr_), 0.0, 0.85);
  let Rf = reflect(rd, N);
  var refl = skyAt(normalize(vec3f(Rf.x, max(Rf.y, 0.03), Rf.z)), 0.1);
  refl /= 1.0 + luminance(refl) / 1.6;
  refl = mix(vec3f(luminance(refl)), refl, 0.6);
  refl = mix(refl, wb * 0.8 + refl * 0.12, smoothstep(0.05, -0.35, Rf.y));
  //
  let Hs = un(FD + V);
  let hm = saturate(dot(un(mix(Nm, N, 0.25)), Hs));
  let hf = saturate(dot(N, Hs));
  let sheen = select((pow(hm, 14.0) * 0.9 + pow(hm, 60.0) * 2.5) * mix(0.3, 1.0, reach) * S_sheen() * gl_, ((pow(hm, 14.0) * 0.9 + pow(hm, 60.0) * 2.5) * mix(0.3, 1.0, reach) * S_sheen() * gl_) * run * 0.5, gOn);
  let glint = pow(hf, 40.0) * 2.0 + pow(hf, 10.0) * 0.25;
  let spc = specularGGX(N, V, L, 0.25, vec3f(0.02));
  let spec = (sun * spc / (1.0 + luminance(spc) / 5.0) * 0.6 + amb * glint * open_) * S_gloss() * gl_;
  var water = refl * F * open_ + wb * (1.0 - F) + spec + amb * sheen * 0.5 * (1.0 - w);
  if (rr_ > 0.0) {
    //
    let ruv = clamp(uv + vec2f(rip.x, -rip.y) * 0.012, vec2f(0.001), vec2f(0.999));
    let Tr = mix(vec3f(0.25), exp(-(W_A * 0.8 + vec3f(0.3)) * clamp(Lw, 0.2, 2.5) * K_runDark()), saturate(S_runClear() * K_runClear()));
    let under = textureSampleLevel(sceneColorCopy, sampClamp, ruv, 0.0).rgb * Tr + vec3f(0.03, 0.04, 0.045) * K_body() * Ein * (1.0 - Tr);
    let F2 = clamp(F + 0.06 * gl_, 0.0, 0.9);
    water = mix(water, under * (1.0 - F2) + refl * F2 + spec * 0.5 + amb * sheen * 0.4, rr_);
  }

  //
  let faT = smoothstep(0.3, 0.7, ua * S_foam() + w * 0.3);
  let faR = max(cap, mix(smoothstep(0.4, 0.8, ua * S_foam()), 0.95 * fr.x, saturate(S_wetRun())));
  let fa = mix(faT, faR, run);
  let Nf = un(NmR + vec3f(0.0, 0.5, 0.0));
  let occ = select(1.0 + 0.18 * back9, 1.1, gOn);
  var fcol = aeroLight(p, Nf, V, 0.9, occ, mix(0.25, 1.0, sh) * 0.5);
  fcol *= form * clamp(1.0 + tbump * 0.35 + tb * 0.08, 0.8, 1.2);
  fcol *= mix(S_bright(), mix(S_runBright(), S_capBright(), cap) * S_bright(), run) * clamp(1.0 + det * 0.14 + kvv * 0.05, 0.85, 1.2);
  fcol *= mix(1.0, clamp(1.0 + ((fr.y - 0.5) * 0.25 * fr.x + (cl.y + rf.y) * 0.1 + cl.w * 0.16 + (cl.z + rf.z) * 0.08) * S_runShade(), 0.7, 1.15), run);
  //
  fcol += sun * (min(phaseHG(cst, 0.6), 1.0) * 0.5 + 0.05) * thin * S_glow();
  fcol += tr * 0.15;
  //
  fcol = mix(vec3f(luminance(fcol)), fcol, 0.5);
  fcol *= mix(vec3f(0.9, 0.96, 0.97), vec3f(1.0), saturate(smoothstep(0.2, 0.9, fa) * 0.6 + lit * 0.5));
  fcol += amb * sheen * 0.5 * (1.0 - w) * (1.0 - 0.5 * run);
  fcol = softTop(foamKnee(fcol * frame.ev3.z, z), K_knee() * frame.ev3.z);
  let Fw = F * 0.25 * (1.0 - w);
  fcol = fcol * (1.0 - Fw * 0.5) + refl * Fw * open_ + spec * 0.1 * (1.0 - w);
  var col = mix(water, fcol, fa);

  let dm = i32(S_debug() + 0.5);
  if (dm == 1) { col = vec3f(th / 1.5); alpha = 1.0; }
  if (dm == 2) { col = N * 0.25 + 0.25; }
  if (dm == 3) { col = vec3f(aer, coh, run) * 0.5; }
  if (dm == 4) { col = vec3f(saturate(dot(N, normalize(vec3f(-0.6, 0.7, 0.2)))) * 0.35 + 0.03); }
  if (dm == 5) { col = vec3f(lit, sky, reach) * 0.5; }
  if (dm == 6) { col = vec3f(kd * 0.5); alpha = 1.0; }
  if (dm == 8) { col = refl * F * open_ + spec; }
  if (dm == 9) { col = tr * 2.0; }
  if (dm == 10) { col = vec3f(F); }
  if (dm == 11) { col = vec3f(tb * 0.25 + 0.25); }
  if (dm == 12) { col = vec3f(mass / 3.0, torn, w) * 0.5; }
  if (dm == 7) { col = vec3f(fa * 0.5, core * 0.5, thin * 0.5); }
  alpha *= u.tm.w * K_opacity();
  if (alpha < 0.004) { discard; }
  let sd = textureLoad(sceneDepthCopy, ci, 0);
  let dt = min(frame.camFwd.w, 0.05) * K_motion();
  var o: O;
  o.c = vec4f(col * alpha, alpha);
  o.v = velocityFromClip(frame.viewProjNJ * vec4f(p, 1.0), frame.prevViewProjNJ * vec4f(p - vel * dt, 1.0));
  o.d = max(select(frame.params.z / max(z, frame.params.z), sd, alpha < 0.5 || cap > 0.5 || (rr_ > 0.5 && fa < 0.5)), sd);
  return o;
}`;

const BLK = 8;
function sheetBoxes(S, h, data) {
  const out = [],
    ns = S.ns,
    A = S.attr,
    q2b = h.qs / BLK,
    seen = new Map();
  for (let f = 0; f < h.frames; f++) {
    if (S.live && !S.live[f]) {
      out.push(null);
      continue;
    }
    seen.clear();
    for (let i = 0; i < ns; i++) {
      const o = (f * ns + i) * 4;
      if (!A[o] && !A[o + 3]) continue;
      const q = (f * h.count + i) * 4,
        x = (data[q] * q2b) | 0,
        y = (data[q + 1] * q2b) | 0,
        z = (data[q + 2] * q2b) | 0;
      const k = x + 128 * (y + 128 * z);
      seen.set(k, (seen.get(k) || 0) + 1);
    }
    const b = [];
    for (const [k, n] of seen)
      if (n >= 3 || seen.size < 8)
        b.push(
          h.lo[0] + ((k & 127) + 0.5) * BLK,
          h.lo[1] + (((k >> 7) & 127) + 0.5) * BLK,
          h.lo[2] + ((k >> 14) + 0.5) * BLK,
        );
    out.push(b.length ? Float32Array.from(b) : undefined);
  }
  return out;
}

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
    if (S.cap) {
      const a2 = S.attr.slice();
      for (let i = 0; i < a2.length; i += 4) if (a2[i + 3]) a2[i] = a2[i + 3];
      Object.assign(S, await __slLinks('links-liquid', findLinks, { ...S, attr: a2 }, m.h, m.data));
    } else Object.assign(S, await __slLinks('links-liquid', findLinks, S, m.h, m.data));
    this.box = sheetBoxes(S, m.h, m.data);
    this.nb = m.buf(S.nb.byteLength);
    dev.queue.writeBuffer(this.nb, 0, S.nb);
    S.nb = null;
    const st = m.buf(ns * 32);
    this.cap = Math.min(ns, Math.ceil(S.peak * 1.3) + 1000);
    const out = m.buf(this.cap * REC * 16);
    this.args = m.buf(32, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT);
    this.cA = cA;
    this.cB = cB;
    this.cC = cC;
    const Le = m.layout('uurrwr', 7),
      Ls = m.layout('uurrwwrt'),
      Lr = m.layout('uur'),
      Lb = (this.Lb = m.layout('uufff')),
      Lc = (this.Lc = m.layout('uufffffftfr')),
      Lm = (this.Lm = m.layout('uufftt'));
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
    this.gM = m.group(this.Lm, [m.u, this.u, v[5], v[6], this.cA, this.cC]);
    this.gC = m.group(this.Lc, [m.u, this.u, v[0], v[1], v[2], v[5], v[6], v[7], this.cB, v[8], m.coreB]);
  }
  rect(M, f) {
    const a = this.box[f],
      b = this.box[f + 1];
    if (a === undefined || b === undefined || (!a && !b)) return [0, 0, 1, 1];
    const r = BLK * 0.5 + 3.5,
      up = Math.min(this.m.room?.[1] || 2, 5),
      dn = Math.min(this.m.room?.[0] || 5, 6);
    let x0 = 1,
      y0 = 1,
      x1 = 0,
      y1 = 0;
    for (const B of [a, b]) {
      if (!B) continue;
      for (let i = 0; i < B.length; i += 3) {
        const x = B[i],
          y = B[i + 1],
          z = B[i + 2];
        const w = M[3] * x + M[7] * y + M[11] * z + M[15];
        if (w < r + 2) return [0, 0, 1, 1];
        const cx = (M[0] * x + M[4] * y + M[8] * z + M[12]) / w,
          cy = (M[1] * x + M[5] * y + M[9] * z + M[13]) / w;
        const sx = (Math.hypot(M[0], M[4], M[8]) * r * 1.4) / w,
          sy = (Math.hypot(M[1], M[5], M[9]) * r * 1.4) / w,
          s1 = sy / (r * 1.4);
        x0 = Math.min(x0, (cx - sx) * 0.5 + 0.5);
        x1 = Math.max(x1, (cx + sx) * 0.5 + 0.5);
        y0 = Math.min(y0, 0.5 - (cy + sy + s1 * up) * 0.5);
        y1 = Math.max(y1, 0.5 - (cy - sy - s1 * dn) * 0.5);
      }
    }
    const cl = (v) => Math.min(1, Math.max(0, v));
    return [cl(x0), cl(y0), cl(x1), cl(y1)];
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
    this.uf.set(
      [
        x - e0,
        kids,
        this.cap,
        S.E / m.h.fps,
        zref,
        (2 * V.camRight[3]) / engine.height,
        Math.min(2.5, Math.max(0.8, m.h.spacing / 0.29)),
        0,
      ],
      4,
    );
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
    const R = (this.lastRect = this.rect(V.viewProj, f));
    if (R[2] <= R[0] || R[3] <= R[1]) return;
    const cut = (p, s, grow = 0) => {
      const w = Math.ceil(this.w * s),
        h = Math.ceil(this.h * s);
      const x = Math.max(0, Math.floor(R[0] * w) - grow),
        y = Math.max(0, Math.floor(R[1] * h) - grow);
      p.setScissorRect(
        x,
        y,
        Math.max(1, Math.min(w, Math.ceil(R[2] * w) + grow) - x),
        Math.max(1, Math.min(h, Math.ceil(R[3] * h) + grow) - y),
      );
    };
    const pass = (views, pipe, g, s = 1, grow = 0) => {
      const p = enc.beginRenderPass({
        colorAttachments: views.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
      });
      cut(p, s, grow);
      p.setBindGroup(0, engine.globalBG);
      p.setBindGroup(1, engine.sceneInputBG);
      p.setBindGroup(2, g);
      p.setBindGroup(3, m.ctx.sharedSvc.bindGroup);
      p.setPipeline(pipe);
      return p;
    };
    let p = pass([this.v[0], this.v[1]], this.pR, this.gR);
    p.drawIndirect(this.args, 0);
    p.end();
    p = pass([this.v[2]], this.pK, this.gR);
    if (kids) p.drawIndirect(this.args, 16);
    p.end();
    p = pass([this.v[3], this.v[4]], this.pBx, this.gBx, 0.5, 16);
    p.draw(3);
    p.end();
    p = pass([this.v[5], this.v[6]], this.pBy, this.gBy, 0.5, 16);
    p.draw(3);
    p.end();
    p = pass([this.v[7], this.v[8]], this.pM, this.gM, 0.25, 8);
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
    cut(p, 1);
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

import { install as __liqOrder } from './liq-order.js';
__liqOrder(Sheets, { rec: 9, key: 3, comp: 'w' });
