import { rng } from './site.js';
import { group, ubuf, sbuf, culler, COMMON } from './gpu.js';
import { NP, NC, C0, CS, GX, GS, GC, X0, S0 } from './fallpath.js';
const LAYERS = 3,
  SEGX = 6;
export const STRANDS = [
  {
    rate: 1.2,
    k: [
      [0, 0, 3.8, 1],
      [0.07, 0.5, 3.4, 1],
      [0.16, 0, 5.4, 1],
      [0.26, -2, 3.4, 1],
      [0.36, -3, 2.9, 1],
      [0.47, -2, 4.0, 1],
      [0.58, -1, 3.4, 1],
      [0.7, -2, 3.2, 0.95],
      [0.82, -3.5, 3.8, 0.9],
      [1, -5, 4.2, 0.7],
    ],
  },
  {
    rate: 1.05,
    k: [
      [0, 3, 2.2, 1],
      [0.1, 6, 2.4, 1],
      [0.2, 10.5, 2.6, 1],
      [0.32, 15, 2.3, 1],
      [0.44, 16, 2.3, 0.8],
      [0.54, 16, 2.5, 0.4],
      [0.64, 16, 3, 0],
    ],
  },
  {
    rate: 1.1,
    k: [
      [0, -3, 1.8, 0.8],
      [0.1, -5.5, 2.0, 0.8],
      [0.2, -9, 1.8, 0.5],
      [0.32, -10, 1.6, 0],
      [0.44, -10, 1.8, 0],
      [0.56, -15, 2.2, 0.85],
      [0.68, -17, 2.3, 0.8],
      [0.82, -19, 2.6, 0.6],
      [1, -21, 3, 0.3],
    ],
  },
  {
    rate: 0.95,
    k: [
      [0.55, 6, 1.5, 0],
      [0.66, 11, 1.9, 0.8],
      [0.76, 12, 2.1, 0.85],
      [0.88, 13, 2.4, 0.55],
      [1, 14, 3, 0.2],
    ],
  },
];
const NS = STRANDS.length,
  NKNOT = 10;
const KNOTS = STRANDS.flatMap((s) => Array.from({ length: NKNOT }, (_, i) => s.k[Math.min(i, s.k.length - 1)]));
const HDR = 3,
  G0 = HDR + NP * 2 + NC,
  K0 = G0 + (GX * GS) / 4,
  FS = K0 + NS * NKNOT;
const HEAD = `
${COMMON}
struct FU { k: vec4f, wind: vec4f, l: vec4f };
@group(1) @binding(0) var<uniform> fu: FU;
// per fall: [d.x, d.y, W, T], [seed, drop, weight, run], [s0, top, reach across, s1], NP x (pos, t), (sun, gap, u, s), NC x (x, y, w, sun)
@group(1) @binding(1) var<storage, read> FP: array<vec4f>;
const NP = ${NP}u;
const FS = ${FS}u;
// depth pulled toward the eye; occlusion is resolved softly against the scene distance
fn fClip(w: vec3f, pull: f32) -> vec4f { var c = frame.viewProj * vec4f(w, 1.0); let q = frame.viewProj * vec4f(w + normalize(frame.camPos.xyz - w) * min(pull, c.w * 0.5), 1.0); c.z = q.z / max(q.w, 1e-3) * c.w; return c; }
fn fFog(p: vec3f) -> vec4f { return mix(vec4f(0.0, 0.0, 0.0, 1.0), cqFog(p), fu.k.z); }
fn fN(p: vec3f) -> f32 { return saturate((noise3(p).r - 0.5) * 2.2 + 0.5); }
// radiance of aerated water
fn fLight(p: vec3f, sun: f32, n: vec3f) -> vec3f {
  let v = normalize(p - frame.camPos.xyz); let c = dot(v, frame.sunDir.xyz);
  let amb = ambientAvg(p + n * 10.0) * fu.l.y + vec3f(0.05, 0.06, 0.08);
  let ph = clamp(cqSun(c), 0.6, 2.2);
  let c0 = amb + cqWhite(fu.l.z) * (fu.l.x * sun * mix(0.8, 1.1, saturate(ph * 0.6)));
  // soft shoulder keeps the water off clipping
  let l0 = lum(c0); return c0 * (1.0 / (1.0 + l0 / 2.2)) * 1.3;
}
struct FPt { p: vec3f, t: f32, sun: f32, gap: f32, u: f32, s: f32 };
fn fpAt(f: u32, i: u32) -> FPt { let a = FP[f * FS + ${HDR}u + i * 2u]; let b = FP[f * FS + ${HDR + 1}u + i * 2u]; return FPt(a.xyz, a.w, b.x, b.y, b.z, b.w); }
fn fpMix(a: FPt, b: FPt, k: f32) -> FPt { return FPt(mix(a.p, b.p, k), mix(a.t, b.t, k), mix(a.sun, b.sun, k), mix(a.gap, b.gap, k), mix(a.u, b.u, k), mix(a.s, b.s, k)); }
fn fpU(f: u32, u: f32) -> FPt { let x = saturate(u) * f32(NP - 1u); let i = min(u32(x), NP - 2u); return fpMix(fpAt(f, i), fpAt(f, i + 1u), x - f32(i)); }
fn fpT(f: u32, t: f32) -> FPt {
  var lo = 0u; var hi = NP - 1u;
  for (var i = 0; i < 7; i++) { let m = (lo + hi) / 2u; if (FP[f * FS + ${HDR}u + m * 2u].w < t) { lo = m; } else { hi = m; } }
  let a = fpAt(f, lo); let b = fpAt(f, hi);
  return fpMix(a, b, saturate((t - a.t) / max(b.t - a.t, 1e-4)));
}
fn fCourse(f: u32, s: f32) -> vec4f { let x = clamp((s - ${C0.toFixed(1)}) / ${CS.toFixed(1)}, 0.0, ${(NC - 1.001).toFixed(3)}); let i = u32(x); let o = f * FS + ${HDR + NP * 2}u; return mix(FP[o + i], FP[o + i + 1u], x - f32(i)); }

fn fG1(o: u32, i: u32) -> f32 { return FP[o + i / 4u][i % 4u]; }
// height of the ground around the face
fn fGround(f: u32, s: f32, x: f32) -> f32 {
  let g = clamp(vec2f((x - ${X0.toFixed(1)}) / ${GC.toFixed(1)}, (s - ${S0.toFixed(1)}) / ${GC.toFixed(1)}), vec2f(0.0), vec2f(${(GX - 1.001).toFixed(3)}, ${(GS - 1.001).toFixed(3)}));
  let i = vec2u(g); let u = g - vec2f(i); let o = f * FS + ${G0}u; let k = i.y * ${GX}u + i.x;
  return mix(mix(fG1(o, k), fG1(o, k + 1u), u.x), mix(fG1(o, k + ${GX}u), fG1(o, k + ${GX + 1}u), u.x), u.y);
}
fn fRate(k: i32) -> f32 { var S = array<f32, ${NS}>(${STRANDS.map((s) => s.rate.toFixed(2)).join(', ')}); return S[k]; }
// where water strikes a ledge it bursts wider, then gathers again below
fn fFlare(h: f32, c: f32, w: f32) -> f32 { return smoothstep(c - 0.06, c + 0.02, h) * exp(-max(h - c - 0.02, 0.0) / w); }
fn fBurst(h: f32) -> f32 { return fFlare(h, 0.14, 0.1) + 0.5 * fFlare(h, 0.48, 0.12); }
// centre, half width and strength of strand k at share h of the drop
fn fStrand(k: i32, h: f32, sc: f32) -> vec3f {
  let o = ${K0}u + u32(k) * ${NKNOT}u; var a = FP[o]; var r = a;
  for (var i = 1u; i < ${NKNOT}u; i++) { let b = FP[o + i]; if (h <= b.x || i == ${NKNOT - 1}u) { r = mix(a, b, smoothstep(a.x, max(b.x, a.x + 1e-3), h)); break; } a = b; }
  return vec3f(r.yz * sc, r.w);
}
// slow surges in the supply of each strand
fn fSurge(k: f32, b: f32, sd: f32) -> f32 { return smoothstep(0.28, 0.72, fN(vec3f(k * 0.173 + sd, b * 0.24, 0.31))); }
// the whole fall sways a little in the wind, more toward the foot
fn fSway(h: f32, b: f32, sd: f32) -> f32 { return (fN(vec3f(0.4 + sd, b * 0.025, 0.77)) - 0.5) * 14.0 * h * h; }
fn fWob(k: f32, b: f32, sd: f32) -> f32 { return fN(vec3f(k * 0.211 + sd + 0.5, b * 0.11, 0.13)) - 0.5; }
// the sheet turns partway to the viewer so it keeps its breadth from oblique views
fn fSide(A: vec4f, p: vec3f, u: f32) -> vec3f {
  let v = normalize(frame.camPos.xyz - p); let vr = normalize(cross(vec3f(0, 1, 0), v));
  let side = vec3f(-A.y, 0.0, A.x); var r = vr; if (dot(side, vr) < 0.0) { r = -vr; }
  return normalize(mix(side, r, 0.5 * smoothstep(0.0, 0.25, u)));
}
fn fDrift(t: f32, k: f32) -> vec3f { return fu.wind.xyz * t * t * k; }
`;
const CURTAIN =
  HEAD +
  `
struct VO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) q: vec4f, @location(2) c: vec4f, @location(3) fg: vec4f, @location(4) e: vec4f, ${STRANDS.map((_, k) => `@location(${5 + k}) s${k}: vec4f`).join(', ')} };
const HALF = 46.0;
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let f = ii / ${LAYERS}u; let lf = f32(ii % ${LAYERS}u); let A = FP[f * FS]; let B = FP[f * FS + 1u];
  let cell = vi / 6u; let cn = cqCorner(vi) * 0.5 + 0.5;
  let gx = (f32(cell % ${SEGX}u) + cn.x) / ${SEGX}.0; let gy = (f32(cell / ${SEGX}u) + cn.y) / f32(NP - 1u);
  let P = fpU(f, gy); let sc = A.z / 10.0;
  let x = (gx * 2.0 - 1.0) * HALF * (0.45 + 0.55 * P.u);
  let d = vec3f(A.x, 0.0, A.y); let side = fSide(A, P.p, P.u);
  // layer 0 trailing spray, 1 the body behind, 2 the lit front
  let lag = 2.0 - lf;
  let bulge = exp(-x * x / 300.0) * 6.0 * P.u;
  let w = P.p + side * (x + (lf - 1.5) * 1.5 * P.u) * sc + d * (0.5 + bulge + lf * (0.6 + 6.4 * P.u)) + fDrift(P.t, 0.05 + 0.07 * lag);
  var o: VO; o.pos = fClip(w, 10.0); o.w = w; o.q = vec4f(x * sc, P.t, (fpAt(f, 0u).p.y - P.p.y) / B.y, B.x); o.c = vec4f(fLight(w, P.sun, d), lf); o.fg = fFog(w);
  o.e = vec4f(B.z, dot(side, frame.sunDir.xyz), sc, cqPx(o.pos.w));
  ${STRANDS.map((_, k) => `o.s${k} = vec4f(fStrand(${k}, o.q.z, sc), 0.0);`).join(' ')}
  return o;
}
// Clumps of one strand in birth time. Returns density and how near the head.
fn fClumps(e: f32, b: f32, rate: f32, k: u32, lanes: i32, fill: f32) -> vec2f {
  var acc = vec2f(0.0);
  for (var l = 0; l < 3; l++) {
    if (l >= lanes) { break; }
    let ci = k * 7919u + u32(l) * 613u + 17u;
    let y = b * rate * (1.0 + 0.27 * f32(l)) + cqR(ci) * 10.0; let cy = floor(y);
    for (var j = -1; j <= 0; j++) {
      let row = cy + f32(j); let id = ci + u32(i32(row) + 8192) * 104729u; let r = cqR3(id);
      // lower down only the heavier masses hold together
      let g = cqR(id + 99991u); let on = saturate((fill * 1.2 - g) * 5.0);
      // later birth time lies above: the head is at low b
      let dy = y - (row + r.y * 0.5); let L = 0.85 + 0.6 * r.z;
      if (dy < 0.0 || dy > L) { continue; }
      let v = dy / L;
      // arrowhead: a point below, opening upward into a thinning tail
      let w = (0.25 + 1.0 * sqrt(v)) * (0.8 + 0.5 * r.x) * select(1.0, 0.7, lanes > 1);
      let c = select((r.x - 0.5) * 0.5, (f32(l) / f32(max(lanes - 1, 1)) - 0.5) * 1.2 + (r.x - 0.5) * 0.6, lanes > 1);
      let dx = (e - c) / w;
      let m = exp(-dx * dx * 1.8) * smoothstep(0.0, 0.1, v) * pow(1.0 - v, 1.5) * (0.7 + 0.8 * fract(r.y * 5.7 + r.x * 3.1)) * on;
      acc.x += m; acc.y = max(acc.y, m * (1.0 - smoothstep(0.1, 0.7, v)));
    }
  }
  return acc;
}
// Streaks drawn out along the fall. Each leaves from its own place and wanders; along it the supply comes in
// pulses of unequal length that stretch as they fall. Returns coverage and the side of the streak.
fn fComb(e: f32, b: f32, n: f32, k: f32, rate: f32, open: f32) -> vec2f {
  let u = (e * 0.5 + 0.5) * n; let c0 = floor(u); var o = vec2f(0.0);
  for (var j = -1; j <= 1; j++) {
    let c = c0 + f32(j); let r = cqH2(vec2f(c, k * 13.0));
    let y = b * rate * (0.6 + 0.9 * r.z) + r.y * 9.0; let cy = floor(y);
    var pulse = 0.0; var off = 0.0;
    for (var m = -1; m <= 0; m++) {
      let row = cy + f32(m); let g = cqH2(vec2f(c + 31.0, row + k * 57.0));
      let v = (y - row - g.x * 0.5) / (0.8 + 0.7 * g.z);
      if (v < 0.0 || v > 1.0) { continue; }
      let p = smoothstep(0.0, 0.15, v) * (1.0 - smoothstep(0.2, 1.0, v)) * (0.3 + 1.1 * g.y);
      if (p > pulse) { pulse = p; off = (g.z - 0.5) * 0.8; }
    }
    let cx = c + 0.5 + (r.x - 0.5) * 1.0 + off * open;
    let w = (0.3 + 0.6 * r.y) * mix(1.3, 0.85, open) * (0.75 + 0.45 * pulse);
    let dx = (u - cx) / w;
    let mm = saturate(1.2 - dx * dx * 1.2) * mix(0.6 + 0.6 * r.z, 0.25 + 1.0 * pulse, open);
    if (mm > o.x) { o = vec2f(mm, dx); }
  }
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let x = i.q.x; let t = i.q.y; let h = i.q.z; let sd = i.q.w; let L = i.c.w; let sc = i.e.z; let px = i.e.w;
  let lag = 2.0 - L;
  let b = frame.camPos.w - t * (1.0 + 0.1 * lag);
  // share of the water that has broken into clumps
  let brk = smoothstep(0.02, 0.16, h);
  // lower down the water breaks up into spray and thins
  let thin = smoothstep(0.28, 0.58, h);
  let sway = fSway(h, b, sd) * sc;
  let fine = noise3(vec3f(x / 40.0, b * 0.3, 0.6 + L * 0.3));
  var dens = 0.0; var head = 0.0; var edge = 0.0; var thr = vec2f(0.5, 0.0); var marg = 0.0;
  let burst = fBurst(h);
  var S = array<vec4f, ${NS}>(${STRANDS.map((_, k) => `i.s${k}`).join(', ')});
  for (var k = 0; k < ${NS}; k++) {
    if (lag > 1.5) { break; }
    let fk = f32(k); let s = S[k].xyz; if (s.z <= 0.01) { continue; }
    let sg = fSurge(fk, b, sd);
    let cx = s.x + sway + fWob(fk, b, sd) * (0.4 + 4.0 * h) * sc;
    let rad0 = s.y * mix(1.0, 0.7 + 0.6 * sg, brk) * (1.0 + 0.15 * lag + 0.15 * thin) * 1.12;
    let rad = max(rad0, px * 0.8);
    var e = (x - cx) / rad;
    if (abs(e) > 4.0) { continue; }
    // each flank is torn on its own
    let fl = fN(vec3f(fk * 0.37 + sign(e) * 0.21, b * 0.35, 0.71 + L * 0.1)) - 0.5;
    e /= 1.0 + 0.9 * fl * brk;
    let body = exp(-e * e * 1.4);
    let cm = fClumps(e * mix(1.0, 0.85, thin), b, fRate(k), u32(k) + u32(L) * 11u, select(1, 2, k == 0), mix(1.0, 0.4 + 0.35 * sg, thin));
    let keep = mix(0.75, select(0.08, 0.25, k == 0), thin) * (0.3 + 1.3 * sg) + 0.2 * burst * (1.0 - 0.8 * thin);
    let nt = select(2.0, 3.0, k == 0);
    let lod = cqLod(2.0 * rad / nt, px) * select(1.0, 0.0, lag > 0.5);
    var th = vec2f(0.5, 0.0);
    if (lod > 0.0) { th = mix(th, fComb(e, b, nt, fk + L * 5.0, fRate(k) * 1.2, mix(0.4, 1.0, smoothstep(0.05, 0.5, h))), lod); }
    let comb = mix(0.45 + 1.1 * th.x, 0.3 + 1.4 * th.x, thin);
    let gate = 0.7 + 0.7 * sg;
    let torn = (body * keep + cm.x * 1.8 * gate) * comb;
    let v = mix(body * 1.3 * mix(1.0, comb, 0.6), torn, brk) * s.z * (rad0 / rad) * (1.0 - smoothstep(1.5, 2.6, abs(e)));
    if (v > dens) { edge = e; thr = th; }
    dens = max(dens, v) + 0.3 * min(dens, v);
    head = max(head, cm.y * s.z * gate);
    marg = max(marg, exp(-e * e * 0.6) * s.z * (0.4 + 0.9 * sg) * (1.0 - smoothstep(2.0, 2.8, abs(e))));
  }
  // dense core inside a translucent, ragged margin
  let rag = saturate((fine.r - 0.5) * 3.0 + 0.5 + (fine.g - 0.5));
  let core = smoothstep(0.25, 0.85 + 0.4 * thin, dens) * mix(0.95, 0.85, thin);
  let soft = saturate(smoothstep(0.08, 0.6, dens) * 0.4 + marg * smoothstep(0.45, 0.95, rag + marg * 0.3) * 0.35 * brk * (1.0 - 0.85 * thin)) * mix(1.25, 0.9, thin);
  var a = 1.0 - (1.0 - core) * (1.0 - soft);
  if (lag > 1.5) {
    // soft skirt of spray leaning downwind
    let c3 = (x - i.s0.x - sway) / sc + 22.0 * h * h;
    let w3 = 9.0 + 14.0 * h + 5.0 * burst;
    let n = noise3(vec3f(c3 / 70.0, b * 0.25, 0.15 + h * 0.2));
    let wisp = saturate(0.45 + (n.r - 0.5) * 3.0 + (n.g - 0.5) * 1.2);
    a = (1.0 - exp(-exp(-c3 * c3 / (w3 * w3) * 1.5) * (0.05 + 0.28 * smoothstep(0.6, 0.95, h) + 0.06 * burst) * (0.2 + 1.8 * wisp * wisp))) * brk;
    head = wisp * 0.5; edge = 0.0;
  } else if (lag > 0.5) { a *= mix(0.45, 0.1, thin); }
  a *= smoothstep(0.0, 0.006, h) * (1.0 - smoothstep(0.8, 1.0, h + (fine.r - 0.5) * 0.12)) * (1.0 - smoothstep(0.96, 1.0, h));
  let dist = distance(i.w, frame.camPos.xyz);
  a *= saturate((sceneDist(i.pos.xy * frame.res.zw) - dist + 9.0) / 6.0);
  a = saturate(a * fu.k.x * i.e.x);
  // each strand is shaded as a round body; heads of clumps catch the light
  let sx = select(-1.0, 1.0, i.e.y > 0.0);
  let round_ = clamp(edge * sx, -1.5, 1.5);
  var lit = saturate(mix(0.5, 0.12 + 1.25 * head + 0.12 * saturate(dens - 0.8) + 0.15 * burst, brk) + 0.35 * round_ + (thr.x - 0.5) * 0.7 + 0.3 * clamp(thr.y * sx, -1.0, 1.0));
  lit *= 1.0 - 0.4 * min(lag, 1.0);
  let col = i.c.rgb * mix(vec3f(0.40, 0.48, 0.64), vec3f(1.1, 1.08, 1.05), lit);
  return vec4f((col * i.fg.a + i.fg.rgb) * a, a);
}`;
const SPRITE =
  HEAD +
  `
@group(1) @binding(2) var<storage, read> SP: array<vec4f>;
struct VO { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) c: vec4f, @location(2) fg: vec4f, @location(3) e: vec4f, @location(4) l: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let S = SP[ii]; let f = u32(S.x); let kind = u32(S.y); let A = FP[f * FS]; let B = FP[f * FS + 1u];
  let now = frame.camPos.w; let d = vec3f(A.x, 0.0, A.y);
  let cn = cqCorner(vi); let sc = A.z / 10.0;
  var c: vec3f; var ax = vec3f(0.0, 1.0, 0.0); var hw: f32; var hl: f32; var al: f32; var col: vec3f; var age: f32; var sd: f32;
  let slow = select(1.0, 1.5, kind == 1u) * (0.94 + 0.14 * cqR(ii + 77u));
  let life = A.w * slow; let ph = now / life + S.w; let cyc = u32(floor(ph)); let a01 = fract(ph);
  let r = cqR3(ii * 131u + cyc * 7919u); let r2 = cqR3(ii * 977u + cyc * 104729u);
  let t = a01 * A.w; let P = fpT(f, t); let Q = fpT(f, max(t - 0.3, 0.0)); let Q2 = fpT(f, min(t + 0.3, A.w));
  let h = (fpAt(f, 0u).p.y - P.p.y) / B.y;
  let k = select(select(2, 1, r.x < 0.8), 0, r.x < 0.6);
  let st = fStrand(k, h, sc); let born = now - a01 * life;
  let sg = fSurge(f32(k), born, B.x);
  let lat = st.x + fSway(h, born, B.x) * sc + (r.y - 0.5) * st.y * (1.2 + 1.0 * h);
  let g = 0.6 + 0.8 * r2.z;
  let speed = length(Q2.p - Q.p) / 0.6;
  ax = normalize(Q2.p - Q.p + vec3f(0.0, -0.5, 0.0));
  if (kind == 0u) {
    c = P.p + fSide(A, P.p, P.u) * lat + d * (8.0 + r.z * 14.0 * h) + fDrift(t, 0.05 + 0.12 * r2.y);
    hw = (1.3 + 2.4 * h) * g * sc; hl = hw * 1.5 + speed * 0.2;
    al = 0.35 * (0.3 + 0.9 * sg) * st.z * smoothstep(0.08, 0.25, h) * (1.0 - smoothstep(0.7, 1.0, h + (r.y - 0.5) * 0.3));
  } else if (kind == 2u) {
    // air shears fine spray off the flank of a strand; it slows, peels outward and is taken by the wind
    let sd_ = select(-1.0, 1.0, r.y > 0.5); let t0 = A.w * (0.2 + 0.6 * r2.x); let dt = max(t - t0, 0.0);
    let side = fSide(A, P.p, P.u); let peel = sd_ * (st.y * 1.0 + dt * (4.0 + 7.0 * r.z) * sc);
    let carry = fu.wind.xyz * dt * dt * 4.0;
    c = P.p + side * (st.x + fSway(h, born, B.x) * sc + peel) + d * (10.0 + 8.0 * h) + fDrift(t, 0.05) + carry;
    ax = normalize(ax + (side * sd_ * 5.0 + fu.wind.xyz * dt * 8.0) / max(speed, 5.0));
    hw = (1.4 + 2.0 * saturate(dt)) * g * sc; hl = hw * 2.0 + speed * 0.14;
    al = 0.55 * (0.5 + 0.7 * sg) * st.z * smoothstep(0.0, 0.25, dt) * (1.0 - smoothstep(0.6, 1.8, dt)) * (1.0 - smoothstep(0.85, 1.0, h));
  } else {
    c = P.p + fSide(A, P.p, P.u) * lat * 1.3 + d * (8.0 + r.z * 16.0 * h) + fDrift(t, 0.3 + 0.5 * r2.y);
    hw = (4.0 + 12.0 * h) * g * sc; hl = hw * 2.2;
    al = 0.06 * (0.5 + sg) * smoothstep(0.55, 0.9, h) * (1.0 - smoothstep(0.9, 1.0, h)) * fu.k.y;
  }
  col = fLight(c, P.sun, d); age = h; sd = r.x * 7.0 + r2.x;
  let v = normalize(c - frame.camPos.xyz);
  var rt = cross(ax, v); let rl = length(rt); rt = select(vec3f(1, 0, 0), rt / max(rl, 1e-4), rl > 1e-3);
  let up = cross(v, rt);
  let cw = (frame.viewProj * vec4f(c, 1.0)).w; let px = cqPx(cw);
  let hw2 = max(hw, px * 1.2); al *= hw / hw2;
  // the head leads; the tail trails above
  let along = select(cn.y * hl - hl * 0.7, cn.y * hl, kind == 1u);
  let w = c + rt * cn.x * hw2 + up * along;
  var o: VO; o.pos = fClip(w, hw * 0.6 + 6.0); o.q = vec4f(cn, sd, f32(kind)); o.c = vec4f(col, al * fu.k.x * B.z); o.fg = fFog(c);
  o.e = vec4f(distance(w, frame.camPos.xyz), hw, age, 0.0);
  o.l = vec2f(dot(rt, frame.sunDir.xyz), dot(up, frame.sunDir.xyz));
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let q = i.q.xy; let sd = i.q.z; let kind = i.q.w; var a: f32; var lit = 0.7;
  if (kind < 0.5 || kind > 1.5) {
    // comet: q.y = 1 at the head
    let y = q.y * 0.5 + 0.5;
    let n = noise3(vec3f(q.x * 0.35 + sd, y * 0.25 + sd * 0.3 - i.e.z * 0.5, sd)).rg;
    let wid = mix(1.0, 0.4, y * y);
    let r = (q.x + (n.x - 0.5) * 0.6) / max(wid, 0.05);
    a = exp(-r * r * 2.2) * pow(y, 1.5) * 1.3 * (1.0 - smoothstep(0.7, 1.0, y)) * (1.0 - smoothstep(0.6, 1.0, abs(q.x)));
    a *= 0.5 + 1.0 * smoothstep(0.3, 0.7, n.y * 0.6 + n.x * 0.5);
    lit = saturate(0.3 + 0.8 * y + 0.3 * q.x * i.l.x);
  } else {
    let rr = dot(q, q);
    let n = noise3(vec3f(q * 0.22 + sd, sd + i.e.z * 0.3));
    let r = sqrt(rr) + (n.r - 0.5) * 1.3 + (n.g - 0.5) * 0.6;
    a = (1.0 - smoothstep(0.2, 0.95, r)) * (1.0 - smoothstep(0.7, 1.0, sqrt(rr))) * (0.4 + 1.0 * n.r);
    lit = saturate(0.5 + 0.6 * dot(q, i.l) + 0.4 * q.y + (n.r - 0.5) * 0.8);
  }
  a = saturate(a * i.c.a * saturate((sceneDist(i.pos.xy * frame.res.zw) - i.e.x + i.e.y * 0.5 + 5.0) / max(i.e.y, 4.0)));
  let col = i.c.rgb * mix(vec3f(0.5, 0.58, 0.72), vec3f(1.12, 1.1, 1.07), lit);
  return vec4f((col * i.fg.a + i.fg.rgb) * a, a);
}`;
const MST = 9,
  MLIFE = 12,
  MIST_G = [66, 50, 14],
  MSLOW = 1.6;
const ST = Array.from({ length: MST }, (_, i) => `@location(${4 + i}) @interpolate(flat) s${i}: vec4f`).join(', ');
const MIST =
  HEAD +
  `
const MLIFE = ${MLIFE}.0;
fn mNow() -> f32 { return frame.camPos.w / ${MSLOW}; }
fn mT(i: i32) -> f32 { let u = f32(i) / ${MST - 1}.0; return MLIFE * u * (0.4 + 0.6 * u); }
fn mR(t: f32) -> f32 { return 11.0 + 4.2 * t; }
fn mP(t: f32, d: vec3f) -> vec3f {
  let e = 1.0 - exp(-t / 3.0); let c = t - 1.5 * (1.0 - exp(-t / 1.5));
  // gusts travel along the way
  let b = mNow() - t;
  let g = vec3f(sin(b * 0.7) * 0.6, sin(b * 0.55 + 1.0) + 0.4 * sin(b * 1.3), cos(b * 0.6 + 2.0) * 0.6) * t * 2.2;
  return vec3f(0.0, ${MIST_G[0]}.0 * e + t, 0.0) + d * ${MIST_G[1]}.0 * e + fu.wind.xyz * ${MIST_G[2]} * c + g;
}
struct VO { @builtin(position) pos: vec4f, @location(0) q: vec3f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) fg: vec4f, @location(3) @interpolate(flat) l: vec4f, ${ST} };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) f: u32) -> VO {
  let A = FP[f * FS]; let B = FP[f * FS + 1u]; let d = vec3f(A.x, 0.0, A.y); let K = B.y / 220.0;
  // the water strikes a little above the end of its path, which runs out over the talus
  let P = fpU(f, 0.95); let o = P.p + fSide(A, P.p, 1.0) * -0.8 * A.z + d * 8.0 + fDrift(P.t, 0.05);
  let mid = o + mP(MLIFE * 0.4, d) * K;
  let v = normalize(mid - frame.camPos.xyz); let rt = normalize(cross(v, vec3f(0, 1, 0))); let up = cross(rt, v);
  var S: array<vec4f, ${MST}>; var lo = vec2f(1e9); var hi = vec2f(-1e9);
  for (var i = 0; i < ${MST}; i++) {
    let t = mT(i); let p = mP(t, d); let b = mNow() - t;
    let gust = 0.5 + 0.3 * sin(b * 0.8) + 0.2 * sin(b * 1.9 + 1.0);
    // project onto the sheet through o
    let w = o + p * K; let z = dot(w - frame.camPos.xyz, v); let z0 = dot(o - frame.camPos.xyz, v);
    let pp = (frame.camPos.xyz + (w - frame.camPos.xyz) * (z0 / max(z, 1.0)) - o) / K;
    let R = mR(t) * (0.85 + 0.3 * gust) * z0 / max(z, 1.0);
    S[i] = vec4f(dot(pp, rt), dot(pp, up), R, dot(p, v));
    lo = min(lo, S[i].xy - R * 1.9); hi = max(hi, S[i].xy + R * 1.9);
  }
  let q = mix(lo, hi, cqCorner(vi) * 0.5 + 0.5);
  let w = o + (rt * q.x + up * q.y) * K;
  var r: VO; r.pos = fClip(w, 100.0 * K); r.q = vec3f(q, distance(w, frame.camPos.xyz));
  r.c = vec4f(fLight(mid, max(fpU(f, 1.0).sun, fpU(f, 0.7).sun * 0.8), d), fu.k.x * fu.k.y * B.z);
  r.fg = fFog(mid); r.l = vec4f(dot(rt, frame.sunDir.xyz), dot(up, frame.sunDir.xyz), K, B.x);
  ${Array.from({ length: MST }, (_, i) => `r.s${i} = S[${i}];`).join(' ')}
  return r;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  var S = array<vec4f, ${MST}>(${Array.from({ length: MST }, (_, i) => `i.s${i}`).join(', ')});
  let now = mNow(); let K = i.l.z;
  var acc = 0.0; var sum = vec4f(0.0); var ws = 1e-4; var sh = vec3f(0.0, 0.0, 1e-6);
  for (var k = 0; k < ${MST}; k++) {
    let s = S[k]; let a = S[max(k - 1, 0)].xy; let b = S[min(k + 1, ${MST - 1})].xy;
    let e = (i.q.xy - s.xy) / s.z; let q = dot(e, e);
    if (q > 6.0) { continue; }
    let t = mT(k); let born = now - t;
    let tg = b - a; let tl = max(length(tg), 1e-3);
    let sp = max(tl * select(0.5, 1.0, k == 0 || k == ${MST - 1}), s.z * 0.3) / s.z;
    let g = exp(-q); let w = g * sp;
    let gust = 0.5 + 0.3 * sin(born * 0.8) + 0.2 * sin(born * 1.9 + 1.0);
    acc += w * pow(saturate(1.0 - t / MLIFE), 1.2) * (0.6 + 0.8 * gust);
    sum += w * vec4f(t, s.w, e); ws += w;
    let w3 = w * g * g + w * 0.02;
    sh += w3 * vec3f(t, (e.y * tg.x - e.x * tg.y) / tl, 1.0);
  }
  if (acc < 0.005) { discard; }
  sum /= ws; let t = sum.x; let u = t / MLIFE;
  let tb = sh.x / sh.z; let xb = sh.y / sh.z; let bb = now - tb;
  // wisps ride with the mist, stretched along its way
  let n = noise3(vec3f(xb * 0.22, bb * 0.11, tb * 0.03 + i.l.w));
  let m = noise3(vec3f(xb * 0.45 + 0.4, bb * 0.2, tb * 0.05 + 0.6));
  let nn = (n.r - 0.5) * 2.4 + (m.r - 0.5) * 1.2 + (n.g - 0.5) * 0.6;
  let wisp = saturate(nn + 0.5 + 0.3 * (saturate(acc * 0.8) - 0.5));
  let brk = mix(1.0, 0.4 + 1.3 * wisp * wisp * (3.0 - 2.0 * wisp), mix(0.5, 1.0, smoothstep(0.0, 0.3, u)));
  let R = mR(t) * K;
  let od = acc * 0.26 * mix(0.65, 1.1, smoothstep(0.05, 0.35, u)) * brk * i.c.a * smoothstep(-28.0, 8.0, i.q.y + nn * 10.0);
  let a = (1.0 - exp(-od)) * saturate((sceneDist(i.pos.xy * frame.res.zw) - i.q.z - sum.y * K + R * 0.6 + 5.0) / (R * 1.2));
  let lit = saturate(0.62 + 0.25 * dot(sum.zw, i.l.xy) + (wisp - 0.5) * 0.35);
  let col = i.c.rgb * mix(vec3f(0.66, 0.72, 0.84), vec3f(1.1, 1.08, 1.05), lit);
  return vec4f((col * i.fg.a + i.fg.rgb) * a, a);
}`;
const WET = (mode) =>
  HEAD +
  `
const MODE = ${mode};
struct VO { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) f: u32, @location(1) fg: vec4f, @location(2) wc: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let A = FP[ii * FS]; let B = FP[ii * FS + 1u]; let M = fpU(ii, 0.5); let L = fpAt(ii, 0u);
  // screen rectangle around the whole course
  var lo = vec2f(1e9); var hi = vec2f(-1e9); var behind = false;
  for (var c = 0u; c < 8u; c++) {
    var E = FP[ii * FS + 2u]; if (MODE == 0) { E = vec4f(-40.0, 30.0, 68.0, B.w + 60.0); }
    let s = select(E.x, E.w, (c & 1u) != 0u);
    let x = select(-E.z, E.z, (c & 2u) != 0u);
    let y = select(-B.y - select(80.0, 35.0, MODE == 0), E.y, (c & 4u) != 0u);
    let q = frame.viewProj * vec4f(L.p + vec3f(A.x * s - A.y * x, y, A.y * s + A.x * x), 1.0);
    if (q.w < 1.0) { behind = true; }
    let n = q.xy / max(q.w, 1.0); lo = min(lo, n); hi = max(hi, n);
  }
  if (behind) { lo = vec2f(-1.0); hi = vec2f(1.0); }
  lo = clamp(lo, vec2f(-1.0), vec2f(1.0)); hi = clamp(hi, vec2f(-1.0), vec2f(1.0));
  var o: VO; o.pos = vec4f(mix(lo, hi, cqCorner(vi) * 0.5 + 0.5), 1.0, 1.0); o.f = ii; o.fg = cqFog(M.p);
  o.wc = vec4f(fLight(L.p, 1.0, vec3f(A.x, 0.5, A.y)), 0.0); return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let uv = i.pos.xy * frame.res.zw;
  let dz = textureLoad(tDepth, vec2i(i.pos.xy), 0);
  if (dz <= 0.0) { discard; }
  let p = worldAt(uv, dz);
  let A = FP[i.f * FS]; let B = FP[i.f * FS + 1u]; let L = fpAt(i.f, 0u);
  let r = p - L.p; let s = dot(r.xz, A.xy); let x = dot(r.xz, vec2f(-A.y, A.x));
  let E = FP[i.f * FS + 2u];
  if (abs(x) > E.z - 4.0 || s < E.x + 5.0 || s > E.w - 5.0) { discard; }
  let h = -r.y / B.y; let sc = A.z / 10.0; let run = B.w; let now = frame.camPos.w;
  let down = dot(fu.wind.xz, vec2f(-A.y, A.x));
  var dark = 0.0; var tint = vec3f(0.006, 0.007, 0.009); var wat = 0.0; var wc = i.wc.rgb;

  // wet face, fanning toward the foot and leaning downwind
  if (MODE == 0) {
    if (h < -0.12 || h > 1.15 || s < -40.0 || s > run + 60.0 || abs(x) > 66.0) { discard; }
    let hc = saturate(h); let dist = distance(p, frame.camPos.xyz); let px = cqPx(dist);
    // kept close to the strip of cliff under the water
    let half = (8.0 + 16.0 * pow(hc, 0.7)) * sc;
    let xc = x - down * 1.5 * hc;
    let g0 = fGround(i.f, s, x);
    let ga = fGround(i.f, s - 8.0, x); let gb = fGround(i.f, s + 8.0, x); let gl = fGround(i.f, s, x - 8.0); let gr = fGround(i.f, s, x + 8.0);
    let g1 = max(max(ga, gb), max(gl, gr));
    // only on the rock itself: crowns standing over the ground stay clean
    let rock = 1.0 - smoothstep(4.0, 10.0, p.y - max(g0 + 2.0, mix(g0, g1, 0.8)));
    let env = rock * smoothstep(-0.06, 0.0, h + max(abs(xc) - 8.0, 0.0) * 0.002 + 0.03) * (1.0 - smoothstep(0.98, 1.1, h)) * smoothstep(-40.0, -10.0, s) * (1.0 - smoothstep(run + 15.0, run + 55.0, s)) * (1.0 - smoothstep(46.0, 64.0, abs(x)));
    if (env < 0.01) { discard; }
    // relief of the drawn rock: hollows lie behind their neighbours, ledges face up
    let o2 = frame.res.zw * max(2.0, 4.0 / px);
    let dl = sceneDist(uv - vec2f(o2.x, 0.0)); let drr = sceneDist(uv + vec2f(o2.x, 0.0));
    let du = sceneDist(uv - vec2f(0.0, o2.y)); let dd = sceneDist(uv + vec2f(0.0, o2.y));
    let cav = clamp((dist - 0.25 * (dl + drr + du + dd)) / 3.0, -1.0, 1.0);
    let steep = length(vec2f(ga - gb, gl - gr)) / 16.0;
    let ledge = max(1.0 - smoothstep(1.2, 3.0, steep), smoothstep(0.8, 2.0, (du - dd) / 8.0) * step(abs(du - dd), 30.0));
    // around the walls of a recess the face runs outward as well as across
    let fx = x + sign(x) * max(s - 10.0, 0.0) * 0.5 * smoothstep(4.0, 20.0, abs(x));
    let n1 = fN(vec3f(fx / 160.0, h * 0.5, 0.21));
    let e = abs(xc) / half + (n1 - 0.5) * 0.5 * smoothstep(0.0, 0.3, hc + 0.08) - cav * 0.12;
    // Water seeping over the rim and out of joints runs down the fall line. Each seep fans from its source,
    // then tapers and dries at its own length. Seeps crowd near the fall and follow hollows.
    var streak = 0.0; var halo = 0.0;
    for (var l = 0; l < 2; l++) {
      let cw = select(6.5, 11.0, l == 1) * sc; let u = (fx + f32(l) * 5.3) / cw; let c0 = floor(u);
      let lod = cqLod(cw * 0.5, px);
      for (var j = -1; j <= 1; j++) {
        let c = c0 + f32(j); let q = cqH2(vec2f(c, f32(l) * 19.0)); let q2 = cqH2(vec2f(c, f32(l) * 19.0 + 5.0));
        let cx = (c + 0.5 + (q.x - 0.5) * 0.9) * cw - f32(l) * 5.3;
        let near = 1.0 - smoothstep(0.5, 1.6, abs(cx - down * 3.0) / (40.0 * sc));
        if (q.y > 0.95 * near) { continue; }
        let top = q.z * q.z * 0.6 - 0.03; let len = 0.15 + 0.5 * q2.x + near * 0.45;
        let v = (h - top) / len; if (v < 0.0 || v > 1.0) { continue; }
        let w = (0.18 + 0.4 * q2.y * q2.y + 0.15 * near) * (0.5 + 0.8 * sqrt(v) * (1.0 - v) * 2.2);
        let dx = abs(fx - cx - (q2.z - 0.5) * v * cw) / cw - cav * 0.08;
        let m = (1.0 - smoothstep(w * 0.3, w + px / cw, dx)) * smoothstep(0.0, 0.05, v) * (1.0 - smoothstep(0.35, 1.0, v));
        streak = max(streak, mix(near * 0.4, m * (0.6 + 0.4 * q2.z), lod));
        halo = max(halo, (1.0 - smoothstep(w, w * 2.0 + 0.3, dx)) * (1.0 - smoothstep(0.4, 1.0, v)));
      }
    }
    let core = 1.0 - smoothstep(0.6, 1.15, e);
    let wet = saturate(max(core * (0.55 + 0.4 * streak), streak * 0.85) + cav * 0.3 * max(core, streak * 0.5));
    // Moss holds where spray keeps the rock damp but running water does not scour it: beside the seeps,
    // on ledges and downwind of the fall. Cushions hang a little way below each ledge.
    let lee = select(0.75, 1.3, xc * down > 0.0);
    let zone = smoothstep(0.7, 1.0, e) * (1.0 - smoothstep(1.25 * lee, 1.7 * lee, e)) * smoothstep(0.0, 0.1, h);
    let cush = fN(vec3f(fx / 120.0, h * 1.8, 0.63)); let tuft = mix(0.5, fN(vec3f(fx / 50.0, h * 4.0, 0.17)), cqLod(7.0, px));
    let moss = smoothstep(0.45, 0.8, zone * (0.3 + 0.55 * ledge + 0.4 * halo) + (cush - 0.5) * 0.8 + (tuft - 0.5) * 0.4 + cav * 0.1) * zone * (1.0 - streak * 0.6);
    // wet rock darkens and cools; moss turns it olive. The rock's own relief shows through both.
    var f = mix(vec3f(1.0), vec3f(0.18, 0.2, 0.25), wet);
    f = mix(f, vec3f(0.45, 0.62, 0.26) * (0.75 + 0.5 * tuft), moss * 0.85);
    let k = env * saturate(fu.k.x) * B.z * saturate(fu.k.w);
    // the air in front is left alone as far as one factor allows
    f = mix(vec3f(1.0), f, k * mix(0.8, 1.0, i.fg.a));
    return vec4f(f * 0.5, 1.0);
  }
  // stream on the bed above the lip and below the plunge
  let C = fCourse(i.f, s);
  let above = s < run * 0.5;
  let cw = C.z * (1.0 - smoothstep(4.0, 10.0, p.y - C.y)) * select(1.0, 1.0 - smoothstep(1.0, 5.0, s), above);
  if (cw > 0.001) {
    let ex = x - C.x;
    let slope = abs(fCourse(i.f, s + 10.0).y - fCourse(i.f, s - 10.0).y) / 20.0;
    let n = noise3(vec3f(ex / 20.0, (s - now * 6.0) / 160.0, 0.2));
    let m = fN(vec3f(s / 110.0, 0.3, 0.5));
    // steps stand in place; white water gathers below each and on steep ground
    let stp = fract(s / 110.0 + m * 1.5 + ex * 0.002);
    let white = saturate(mix(0.55, 1.0, smoothstep(0.0, 0.25, stp) * (1.0 - smoothstep(0.4, 1.0, stp))) + smoothstep(0.3, 0.8, slope) * 0.5);
    let near = select(0.0, 1.0 - smoothstep(0.0, 50.0, -s), above);
    let wdt = mix((select(2.6, 3.4, above) + 1.5 * m), 4.2, near) * sc;
    let e = abs(ex) + (n.r - 0.5) * 3.0 * (1.0 - near);
    let bed = (1.0 - smoothstep(wdt + 3.0, wdt + 20.0, e + (m - 0.5) * 10.0)) * 0.82 * cw;
    if (bed > dark) { dark = bed; tint = vec3f(0.02, 0.02, 0.02); }
    let flow = saturate((n.g - 0.5) * 3.0 + 0.5);
    wat = (1.0 - smoothstep(wdt * 0.5, wdt * 1.2, e)) * cw;
    let foam = saturate(max(white, near) * (0.75 + 0.5 * flow));
    let lit = mix(0.3, 1.0, C.w);
    wc = mix(vec3f(0.06, 0.09, 0.11) * lit + i.wc.rgb * 0.1, i.wc.rgb * lit * mix(0.75, 0.85, near), foam);
    wat *= (0.7 + 0.3 * foam) * select(0.55, 1.0, above);
  }
  let k = saturate(fu.k.x) * B.z;
  dark = saturate(dark * fu.k.w) * k; wat = saturate(wat) * k;
  let a = wat + dark * (1.0 - wat);
  if (a < 0.003) { discard; }
  let c = (wc * i.fg.a + i.fg.rgb) * wat + (tint * i.fg.a + i.fg.rgb * 0.8) * dark * (1.0 - wat);
  return vec4f(c, a);
}
`;
export function makeFalls(ctx, falls, K) {
  if (!falls.length) return null;
  const d = ctx.device,
    R = rng(41);
  const FP = new Float32Array(falls.length * FS * 4),
    near = [],
    wide = [],
    path = [],
    w = ctx.layout.WIND || [0.6, 0, 1.4];
  falls.forEach((F, i) => {
    let o = i * FS * 4;
    const put = (...v) => {
      FP.set(v, o);
      o += 4;
    };
    put(F.d[0], F.d[1], F.W, F.T);
    put(i * 0.37 + 0.17, F.drop, F.weight ?? 1, F.run);
    const live = F.C.filter((c) => c.w > 0);
    put(
      Math.min(-50, ...live.map((c) => c.s - 10)),
      Math.max(20, ...live.map((c) => c.y - F.lip[1])) + 20,
      Math.max(130, ...live.map((c) => Math.abs(c.x) + 40)),
      Math.max(F.run + 100, ...live.map((c) => c.s + 10)),
    );
    for (const p of F.P) {
      put(...p.p, p.t);
      put(p.sun, p.gap, p.u, p.s);
    }
    for (const c of F.C) put(c.x, c.y, c.w, c.sun);
    const k = F.drop / 220;
    for (let j = 0; j < NP; j += 9) {
      const s = [...F.P[j].p, F.W * 5 + 30];
      path.push(s);
      wide.push(s);
    }
    for (const t of [0, 3, 6, 10]) {
      const e = 1 - Math.exp(-t / 3),
        c = (t - 1.5 * (1 - Math.exp(-t / 1.5))) * MIST_G[2];
      near.push([
        F.foot[0] + (F.d[0] * MIST_G[1] * e + w[0] * c) * k,
        F.foot[1] + (MIST_G[0] * e + t) * k,
        F.foot[2] + (F.d[1] * MIST_G[1] * e + w[2] * c) * k,
        (60 + 12 * t) * k,
      ]);
    }
    for (let j = 0; j < live.length; j += 10) {
      const c = live[j];
      wide.push([F.lip[0] + F.d[0] * c.s + F.side[0] * c.x, c.y, F.lip[2] + F.d[1] * c.s + F.side[1] * c.x, 70]);
    }
    FP.set(F.grid, o);
    o += GX * GS;
    for (const q of KNOTS) put(...q);
  });
  const sp = [];
  falls.forEach((F, i) => {
    for (const [kind, n] of [
      [1, 16],
      [0, 40],
      [2, 50],
    ])
      for (let j = 0; j < n; j++) sp.push(i, kind, R(), R());
  });
  const U = new Float32Array(12),
    ub = ubuf(ctx, U),
    fb = sbuf(ctx, FP),
    sb = sbuf(ctx, new Float32Array(sp));
  const write = () => {
    U.set([
      K.falls,
      K.spray,
      K.fallsHaze ?? 0.7,
      K.fallsWet ?? 1,
      w[0],
      0,
      w[2],
      0,
      K.fallsSun,
      K.fallsAmb,
      K.fallsWarm,
      0,
    ]);
    d.queue.writeBuffer(ub, 0, U);
  };
  write();
  const on = () => K.on > 0 && K.falls > 0,
    bufs = [ub, fb, sb];
  const g = group(ctx, [{ u: ub }, { s: fb }]);
  const add = (label, code, gr, n, m, B, k = on, blend) => [
    ctx.addDrawable({
      label,
      layer: 'transparent',
      code,
      ...gr,
      ...(blend ? { blend } : {}),
      draw: (p) => {
        if (k()) p.draw(n, m);
      },
    }),
    B,
    k,
  ];
  const wet = () => on() && K.fallsWet > 0;
  const cull = culler([
    add('cues.wet', WET(0), g, 6, falls.length, path, wet, {
      color: { srcFactor: 'dst', dstFactor: 'src' },
      alpha: { srcFactor: 'zero', dstFactor: 'one' },
    }),
    add('cues.stream', WET(1), g, 6, falls.length, wide, wet),
    add('cues.falls', CURTAIN, g, (NP - 1) * SEGX * 6, falls.length * LAYERS, path),
    add('cues.spray', SPRITE, group(ctx, [{ u: ub }, { s: fb }, { s: sb }]), 6, sp.length / 4, path),
    add('cues.mist', MIST, g, 6, falls.length, near, () => on() && K.spray > 0),
  ]);
  return {
    write,
    update: (t, fr) => cull(fr),
    dispose() {
      for (const b of bufs) b.destroy();
    },
  };
}
