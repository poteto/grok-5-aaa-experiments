import { layoutWGSL } from './sim.wgsl.js';
import { SCATTER_WGSL } from './scatterfit.js';
import { KNOBS, LIVE } from './params.js';
import { wlCompWGSL } from './wisp-light-ctl.js';
import { farTailWGSL } from './silhouette.js';
import { dspCommon, dspFill, dspLight, DSP_LIVE } from './disperse.js';
import { cauWGSL } from './cauli.js';
import { vaporWGSL } from './vapor-wisp.js';
import { flWGSL, flCauli, FL_LIVE } from './fume-light.js';
import { tuneWGSL } from './fume-tune.js';
export const cauliWGSL = (C) => volumeWGSL(C) + flCauli(cauWGSL(K), K);

export const NSEG = 14,
  NSPINE = 56,
  NEDDY = 48,
  NK = Math.ceil(Object.keys(KNOBS).length / 4),
  NPUFF = 12,
  NHEAD = 80;
//
const LIM = [2.1, 0.8, 1.0];
export const fillLimit = (r, kick) => LIM[0] * Math.max(r, 0.3) + LIM[1] + LIM[2] * kick;
const kn = Object.fromEntries(Object.keys(KNOBS).map((k, i) => [k, `pu.kn[${i >> 2}].${'xyzw'[i & 3]}`]));
//
export const bakeKnobs = (P) =>
  Object.keys(KNOBS).forEach((k, i) => {
    const v = P[k];
    kn[k] =
      LIVE.includes(k) || DSP_LIVE.includes(k) || FL_LIVE.includes(k) || !Number.isFinite(v)
        ? `pu.kn[${i >> 2}].${'xyzw'[i & 3]}`
        : `(${Math.fround(v).toExponential(8)})`;
  });
const K = new Proxy(kn, {
  get: (o, k) => {
    if (!o[k] && typeof k === 'string') throw new Error('knob ' + k);
    return o[k];
  },
});

const volumeWGSL = (C) =>
  layoutWGSL(C) +
  /*wgsl*/ `
struct PU {
  o: vec4f,      // origin, t
  ax: vec4f,     // x axis, prev t
  az: vec4f,     // z axis, first slice
  ex: vec4f,     // x min, span, lambda, 1/log(1+span/lambda)
  cnt: vec4f,    // slices, target w, h, step scale
  kn: array<vec4f, ${NK}>,
  info: vec4f,   // wind xz, eddy count, focal scale
  cond: array<vec4f, 16>,
  spine: array<vec4f, ${NSPINE}>,      // cy, cz, hy, hz over u
  flowc: array<vec4f, ${NSPINE}>,     // draught (0 idle, 1 working), opening blast, displacement across, age
  body: array<vec4f, ${NSPINE}>,      // radius, load, soot load, presence
  seg: array<vec4f, ${2 * NSEG}>,      // local boxes
  eddy: array<vec4f, ${2 * NEDDY}>,    // centre, size | axis, turn
  stem: array<vec4f, 6>,               // the fresh jet leaving the lip: centres and radii
  puff: array<vec4f, ${2 * NPUFF}>,    // charge centres of the opening blast: centre, radius | weight
  mixc: array<vec4f, ${NSPINE}>,      // drying progress, smoky burst, swell, thin stretch
  heads: array<vec4f, ${2 * NHEAD}>,  // centre, radius | weight, drying, smoke, stretch
  hrange: array<vec4f, ${NSPINE}>,    // first head and count reaching this node, radius of this stretch at 2.5 s, full-body share
  anchor: vec4f,                      // fixed direction of the run; never follows the stack
  dsp: array<vec4f, ${NSPINE}>,       // per stretch: survival, young-body strength, unused, progress of dispersal (disperse.js); z of the first eight: cauliflower strength, time scale and ageing
};
const GD = vec3i(${C.GX}, ${C.GY}, ${C.GZ});
const LD = vec3i(${C.GX / 2}, ${C.GY / 2}, ${C.GZ / 2});
const SD = vec3i(${C.GX / 2}, ${C.GY / 2}, ${C.GZ / 2});
@group(1) @binding(0) var<uniform> pu: PU;
${tuneWGSL(NSPINE)}
fn windV() -> vec3f { return vec3f(pu.info.x, 0.0, pu.info.y); }
fn bodyAt(u: f32) -> vec4f { let f = clamp(u * ${NSPINE}.0 - 0.5, 0.0, ${NSPINE - 1}.001 - 0.002); let i = u32(f); return mix(pu.body[i], pu.body[i + 1u], f - f32(i)); }
fn wdir(d: vec3f) -> vec3f { return pu.ax.xyz * d.x + vec3f(0.0, d.y, 0.0) + pu.az.xyz * d.z; }
fn inG(g: vec3f) -> bool { return all(g > vec3f(0.0)) && all(g < vec3f(1.0)); }
// Chart fixed to the carried material: world position less wind drift and the rise since emission.
// The shear grows with distance along the trail, so its slope stays bounded even where the column stands steep.
fn chart(l: vec3f, fc: vec4f) -> vec3f { let q = ${K.carry} * (0.3 * min(l.x, 12.0)); return wld(l) - (windV() + vec3f(0.0, 0.5, 0.0)) * pu.o.w - vec3f(0.0, q, 0.0) + vec3f(0.05, 0.0, 0.08) * pu.o.w; }
// Chart turned into the fixed direction of the run. Anything that samples texture along the trail uses this:
// measuring from pu.o would drag the pattern along behind the stack at the speed of the train.
fn along(c: vec3f) -> vec3f { return vec3f(dot(c.xz, pu.anchor.xz), c.y, dot(c.xz, vec2f(-pu.anchor.z, pu.anchor.x))); }
fn loc(p: vec3f) -> vec3f { let d = p - pu.o.xyz; return vec3f(dot(d, pu.ax.xyz), d.y, dot(d, pu.az.xyz)); }
fn wld(l: vec3f) -> vec3f { return pu.o.xyz + pu.ax.xyz * l.x + vec3f(0.0, l.y, 0.0) + pu.az.xyz * l.z; }
fn ldir(d: vec3f) -> vec3f { return vec3f(dot(d, pu.ax.xyz), d.y, dot(d, pu.az.xyz)); }
fn toU(x: f32) -> f32 { return log(1.0 + max(x - pu.ex.x, -pu.ex.z * 0.9) / pu.ex.z) * pu.ex.w; }
fn fromU(u: f32) -> f32 { return pu.ex.x + (exp(u / pu.ex.w) - 1.0) * pu.ex.z; }
fn dxAt(x: f32) -> f32 { return (x - pu.ex.x + pu.ex.z) / pu.ex.w / f32(GD.x); }
fn spineAt(u: f32) -> vec4f { let f = clamp(u * ${NSPINE}.0 - 0.5, 0.0, ${NSPINE - 1}.001 - 0.002); let i = u32(f); return mix(pu.spine[i], pu.spine[i + 1u], f - f32(i)); }
fn flowAt(u: f32) -> vec4f { let f = clamp(u * ${NSPINE}.0 - 0.5, 0.0, ${NSPINE - 1}.001 - 0.002); let i = u32(f); return mix(pu.flowc[i], pu.flowc[i + 1u], f - f32(i)); }
fn toG(l: vec3f) -> vec3f { let u = toU(l.x); let s = spineAt(u); return vec3f(u, 0.5 + 0.5 * (l.y - s.x) / s.z, 0.5 + 0.5 * (l.z - s.y) / s.w); }
fn fromG(g: vec3f) -> vec3f { let s = spineAt(g.x); return vec3f(fromU(g.x), s.x + (g.y * 2.0 - 1.0) * s.z, s.y + (g.z * 2.0 - 1.0) * s.w); }
fn lwc(f: f32) -> f32 {
  let x = clamp(log(max(f, 1e-5) / ${C.FLO}) * ${(63 / Math.log(C.FHI / C.FLO)).toFixed(5)}, 0.0, 62.999); let i = u32(x);
  let a = pu.cond[i >> 2u][i & 3u]; let b = pu.cond[(i + 1u) >> 2u][(i + 1u) & 3u]; return mix(a, b, x - f32(i));
}
// Undo the turn that the nearby eddies have given the material, so the lookup follows their folds.
fn unturn(l: vec3f) -> vec3f {
  var p = vec3f(0.0); var ws = 0.0;
  for (var e = 0u; e < min(u32(pu.info.z), ${NEDDY}u); e++) {
    let i = e * 2u; if (abs(l.x - pu.eddy[i].x) > 2.3 * pu.eddy[i].w) { continue; } let c = pu.eddy[i]; let a = pu.eddy[i + 1u];
    let r = l - c.xyz; let al = dot(r, a.xyz); let q = (dot(r, r) - 0.4 * al * al) / (c.w * c.w);
    if (q > 3.0) { continue; }
    let th = -a.w * (exp(-q) - 0.05) * 1.05; let cs = cos(th); let sn = sin(th);
    p += r * cs + cross(a.xyz, r) * sn + a.xyz * (al * (1.0 - cs)) - r; ws += exp(-q);
  }
  return p / max(ws, 1.0);
}
// per-stretch state fixed at emission: drying progress, smoky burst, swell, thin stretch
// Radius this stretch had at 2.5 s, fixed at load. Texture sized by it keeps one scale while the stretch ages.
fn fixedR(u: f32) -> f32 { let f = clamp(u * ${NSPINE}.0 - 0.5, 0.0, ${NSPINE - 1}.001 - 0.002); let i = u32(f); return max(mix(pu.hrange[i].z, pu.hrange[i + 1u].z, f - f32(i)), 1.0); }
fn fullAt(u: f32) -> f32 { let f = clamp(u * ${NSPINE}.0 - 0.5, 0.0, ${NSPINE - 1}.001 - 0.002); let i = u32(f); return mix(pu.hrange[i].w, pu.hrange[i + 1u].w, f - f32(i)); }
fn mixAt(u: f32) -> vec4f { let f = clamp(u * ${NSPINE}.0 - 0.5, 0.0, ${NSPINE - 1}.001 - 0.002); let i = u32(f); return mix(pu.mixc[i], pu.mixc[i + 1u], f - f32(i)); }
// The fresh jet. Stem nodes sit at fixed ages, so a point on the axis is found from its age.
const JAGE = array<f32, 6>(0.0, 0.04, 0.1, 0.18, 0.3, 0.5);
fn jetNode(a: f32) -> vec4f {
  var A = JAGE; var o = pu.stem[5];
  for (var i = 4; i >= 0; i--) { if (a < A[i + 1]) { o = mix(pu.stem[i], pu.stem[i + 1], saturate((a - A[i]) / (A[i + 1] - A[i]))); } }
  return o;
}
fn jh(n: f32) -> vec3f { var p = fract(vec3f(n) * vec3f(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// Distance to the axis in radii and the age of the gas there.
fn jetAt(l: vec3f) -> vec2f {
  var A = JAGE; var best = 1e9; var age = 1.0;
  for (var i = 0; i < 5; i++) {
    let a = pu.stem[i]; let b = pu.stem[i + 1]; let ab = b.xyz - a.xyz;
    let h = saturate(dot(l - a.xyz, ab) / max(dot(ab, ab), 1e-4));
    let r = (l - (a.xyz + ab * h)) / mix(a.w, b.w, h); let dd = dot(r, r);
    if (dd < best) { best = dd; age = mix(A[i], A[i + 1], h); }
  }
  return vec2f(sqrt(best), age);
}
// Union of two billows; with k > 0 they merge softly.
fn dJoin(o: vec4f, b: vec4f, k: f32) -> vec4f {
  let m = select(o, b, b.x > o.x);
  if (k <= 0.0) { return m; }
  let w = 0.35 * k; let h = saturate(0.5 + 0.5 * (b.x - o.x) / w);
  return vec4f(mix(o.x, b.x, h) + w * h * (1.0 - h), mix(o.yzw, b.yzw, h));
}
// Billows shed from the lip one after another. Each keeps its own size and side, swells and slows as it climbs.
// x: depth inside the nearest billow in its radii, yzw: outward direction.
fn jetBillows(l: vec3f, age: f32) -> vec4f {
  let yj = dYoung();
  let rate = 20.0; let now = pu.o.w * rate; let k0 = floor((pu.o.w - age) * rate);
  var o = vec4f(-3.0, 0.0, 1.0, 0.0);
  for (var j = -3; j <= 3; j++) {
    let k = k0 + f32(j); let h = jh(k + 17.0); let a = (now - k - 0.6 * h.x) / rate;
    if (a < -0.01 || a > 0.5) { continue; }
    let c = jetNode(max(a, 0.0)); let g = smoothstep(0.0, 0.05, a);
    let ang = h.y * 6.2832; let off = vec3f(cos(ang) + 0.5, 0.3 * (h.z - 0.3), sin(ang)) * c.w * mix(0.55, 0.45, yj) * g;
    let big_ = fract(k * 0.5) * 2.0; // alternate billows lead, so the jet rolls in fewer, broader masses
    let rad = c.w * mix(0.85, mix(0.75 + 0.5 * h.z, mix(0.7, 1.15, big_) + 0.35 * (h.z - 0.5), yj), g);
    let r = (l - c.xyz - off) / rad; let q = length(r);
    o = dJoin(o, vec4f(1.0 - q, r / max(q, 1e-3)), yj);
  }
  // a narrow core keeps the billows joined
  let c = jetNode(age); let r = (l - c.xyz) / (c.w * mix(0.8, 1.0, yj)); let q = length(r);
  o = dJoin(o, vec4f(1.0 - q, r / max(q, 1e-3)), yj);
  return o;
}
// How far p lies outside each side of the view, in metres (negative inside).
fn offView(p: vec3f) -> vec4f {
  let m = frame.viewProjNJ; let q = vec4f(p, 1.0);
  let rx = vec4f(m[0].x, m[1].x, m[2].x, m[3].x); let ry = vec4f(m[0].y, m[1].y, m[2].y, m[3].y); let rw = vec4f(m[0].w, m[1].w, m[2].w, m[3].w);
  let a = rw - rx; let b = rw + rx; let c = rw - ry; let d = rw + ry;
  return -vec4f(dot(a, q) / length(a.xyz), dot(b, q) / length(b.xyz), dot(c, q) / length(c.xyz), dot(d, q) / length(d.xyz));
}
fn offMax(v: vec4f) -> f32 { return max(max(v.x, v.y), max(v.z, v.w)); }
${dspCommon(K, NSPINE)}
fn cellAt(g: vec3f) -> vec3f { let s = spineAt(g.x); return vec3f(dxAt(fromU(g.x)), 2.0 * s.z / f32(GD.y), 2.0 * s.w / f32(GD.z)); }
`;

export const scatterWGSL = (C) =>
  volumeWGSL(C) +
  /*wgsl*/ `
@group(1) @binding(1) var<storage, read> slugs: array<Slug>;
@group(1) @binding(2) var<storage, read> keys: array<vec4f>;
@group(1) @binding(3) var<storage, read> modes: array<vec4f>;
@group(1) @binding(4) var<storage, read> traj: array<vec2u>;
@group(1) @binding(5) var<storage, read_write> grid: array<atomic<u32>>;
const FIX = 4096.0;
fn kw(age: f32) -> vec2f { let kf = keyF(age); let k = floor(kf); let a0 = keyAge(k); return vec2f(k, saturate((age - a0) / (keyAge(k + 1.0) - a0))); }
fn plCar(n: u32, k: vec2f, j: u32) -> vec4f { let i = (n * KEYS + u32(k.x)) * 2u + j; return mix(keys[i], keys[i + 2u], k.y); }
fn plUn(v: vec2u) -> vec3f { return vec3f(unpack2x16float(v.x), unpack2x16float(v.y).x); }
struct Tr { p: vec3f, r: f32, age: f32, m: f32, c: vec3f, fr: f32 };
fn plTr(slice: u32, lane: u32, t: f32) -> Tr {
  let s = min(slice, (NSLUG - 1u) * SL - 1u); let n = s / SL; let fr = (f32(s % SL) + modes[lane * 2u].w) / f32(SL);
  let age = t - mix(slugs[n].a.x, slugs[n + 1u].a.x, fr); let k = kw(age);
  let c = mix(plCar(n, k, 0u), plCar(n + 1u, k, 0u), fr); let m = mix(plCar(n, k, 1u).w, plCar(n + 1u, k, 1u).w, fr);
  let i = (s * NL + lane) * KEYS + u32(k.x);
  return Tr(c.xyz + mix(plUn(traj[i]), plUn(traj[i + 1u]), k.y), c.w, age, m, c.xyz, fr);
}
fn put(l: vec3f, w: vec2f) {
  let g = toG(l) * vec3f(SD) - 0.5; let gf0 = floor(g); let gi = vec3i(gf0); let f = g - gf0;
  if (any(gi < vec3i(-1)) || any(gi >= SD)) { return; }
  for (var k = 0; k < 8; k++) {
    let d = vec3i(k & 1, (k >> 1) & 1, k >> 2); let q = gi + d;
    if (any(q < vec3i(0)) || any(q >= SD)) { continue; }
    let w3 = mix(1.0 - f, f, vec3f(d)); let v = vec2u(w * (w3.x * w3.y * w3.z * FIX) + 0.5);
    let i = u32((q.z * SD.y + q.y) * SD.x + q.x) * 2u;
    if (v.x > 0u) { atomicAdd(&grid[i], v.x); } if (v.y > 0u) { atomicAdd(&grid[i + 1u], v.y); }
  }
}
@compute @workgroup_size(64) fn scatter(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(pu.cnt.x) * NL) { return; }
  let slice = u32(pu.az.w) + id.x / NL; let lane = id.x % NL;
  let A = plTr(slice, lane, pu.o.w);
  if (A.age < 0.0 || A.age > LIFE) { return; }
  let n = min(slice / SL, NSLUG - 2u); let s0 = slugs[n]; let s1 = slugs[n + 1u];
  let B = plTr(slice + 1u, lane, pu.o.w); let L0 = modes[lane * 2u]; let L1 = modes[lane * 2u + 1u];
  let D = plTr(slice, u32(L1.x), pu.o.w);
  var ab = B.p - A.p; var keep = 1.0;
  if (B.age < 0.0) { keep = A.age / max(A.age - B.age, 1e-5); ab = pu.o.xyz - vec3f(0.0, 0.15, 0.0) - A.c; }
  var ad = D.p - A.p;
  let lim = 1.2 + A.r * ${K.diffuse};
  let la = length(ab); if (la > lim) { ab *= lim / la; }
  let ld = length(ad); if (ld > lim * 0.6) { ad *= lim * 0.6 / ld; }
  let sp_ = max(mix(s0.a.y, s1.a.y, A.fr), 1e-3);
  let beats = mix(s0.b.x, s1.b.x, A.fr) * (0.4 + 1.6 * mix(s0.c.z, s1.c.z, A.fr)) / max(mix(s0.d.z, s1.d.z, A.fr) * sp_, 1e-6);
  let kk = mix(kickOf(s0.d.w), kickOf(s1.d.w), A.fr);
  let idleT = 1.0 - saturate(2.0 * mix(workOf(s0.d.w), workOf(s1.d.w), A.fr));
  let idlek = mix(1.0, 0.7 * exp(-A.age / 4.5), idleT);
  let surge = mix(clamp(beats, 0.4, mix(1.8, 2.4, kk)) * mix(1.0, mix(0.6, 1.8, smoothstep(0.1, 0.9, mix(s0.c.w, s1.c.w, A.fr))), kk), 1.0, mix(mix(0.65 - 0.5 * saturate(${K.chuff}), 0.0, kk), 1.0, smoothstep(0.3, 1.5, A.age)));
  // Deposits are volumes: a section filled evenly out to radius r reads 1 whatever its age or spacing.
  let len = mix(s0.d.x, s1.d.x, A.fr) * sp_;
  let vol = len * 3.1416 * A.r * A.r * ${K.gain};
  let lx = cos(L0.z) * L0.x; let ly = sin(L0.z) * L0.x; let tb = pu.o.w - A.age;
  let rich = 1.0 + ${K.strand} * smoothstep(0.3, 1.5, A.age) * sin(lx * 3.0 + ly * 2.0 + L0.y * 2.0 + tb * 4.3);
  let W = vec2f(surge * rich * (1.3 - 0.6 * L0.x * L0.x), mix(s0.b.y, s1.b.y, A.fr) * (1.0 + 0.5 * sin(lx * 2.5 - ly * 2.0 + tb * 2.9))) * (vol * keep * idlek * mix(1.0, 0.9, kk * (1.0 - smoothstep(0.8, 1.8, A.age))) / f32(SL * NL));
  let pa = loc(A.p); let da = ldir(ab); let dd = ldir(ad);
  let cell = cellAt(toG(pa)) * 2.0;
  let cs = min(cell.x, cell.y);
  let rad = max(A.r * ${K.link} * (1.0 + (0.0000) * smoothstep((0.9000), (3.2000), A.age)), cs * 0.5);
  let ns = clamp(i32(ceil((length(da) + length(dd) + rad) / cs)), 2, ${C.NA});
  let w = min(W / f32(ns), vec2f(4.0 * cell.x * cell.y * cell.z));
  let h = fract(f32((slice * 7u + lane * 13u) % 211u) * 0.618034);
  for (var i = 0; i < ${C.NA}; i++) { if (i >= ns) { break; }
    let fi = f32(i) + 0.5;
    let z = 1.0 - 2.0 * fract(fi * 0.5698 + h); let th = 6.2832 * fract(fi * 0.381966 + h * 3.1); let rr = sqrt(max(1.0 - z * z, 0.0));
    let o3 = vec3f(cos(th) * rr, z, sin(th) * rr) * rad * sqrt(fract(fi * 0.7548 + h * 7.0));
    put(pa + da * ((fi - 0.5 + fract(h * 5.0 + fi * 0.5)) / f32(ns)) + dd * (fract(fi * 0.618034 + h) - 0.3) + o3, w);
  }
}
`;

export const resolveWGSL = (C) =>
  volumeWGSL(C) +
  /*wgsl*/ `
@group(1) @binding(1) var<storage, read> grid: array<u32>;
@group(1) @binding(2) var dst: texture_storage_3d<rgba16float, write>;
@group(1) @binding(3) var dst2: texture_storage_3d<rgba16float, write>;
fn rd(q: vec3i) -> vec2f { let c = clamp(q, vec3i(0), SD - 1); let i = u32((c.z * SD.y + c.y) * SD.x + c.x) * 2u; return vec2f(f32(grid[i]), f32(grid[i + 1u])) / 4096.0; }
@compute @workgroup_size(4, 4, 4) fn resolve(@builtin(global_invocation_id) id: vec3u) {
  let q = vec3i(id); let g = (vec3f(q) + 0.5) / vec3f(SD);
  var v = rd(q) * 0.22;
  v += (rd(q + vec3i(1, 0, 0)) + rd(q - vec3i(1, 0, 0))) * 0.15;
  v += (rd(q + vec3i(0, 1, 0)) + rd(q - vec3i(0, 1, 0)) + rd(q + vec3i(0, 0, 1)) + rd(q - vec3i(0, 0, 1))) * 0.12;
  let c = cellAt(g) * 2.0;
  let m = min(mix(rd(q), v, saturate(${K.smoothk} * 2.0)) / (c.x * c.y * c.z), vec2f(6.0));
  textureStore(dst, id, vec4f(m, 0.0, 0.0));
  textureStore(dst2, id, vec4f(unturn(fromG(g)), 0.0));
}
`;

export const fillWGSL = (C) =>
  volumeWGSL(C) +
  /*wgsl*/ `
@group(1) @binding(1) var raw: texture_3d<f32>;
@group(1) @binding(2) var turns: texture_3d<f32>;
@group(1) @binding(3) var shapeT: texture_3d<f32>;
@group(1) @binding(4) var warpT: texture_3d<f32>;
@group(1) @binding(5) var dst: texture_storage_3d<rgba16float, write>;
const ROT = mat3x3f(vec3f(0.36, 0.48, -0.8), vec3f(-0.8, 0.6, 0.0), vec3f(0.48, 0.64, 0.6));
fn rung(i: f32) -> vec3f { return fract(i * vec3f(0.371, 0.613, 0.137) + 0.21); }
// Self-similar ladder: billow size follows the plume radius while each rung stays fixed to the material. Unit deviation.
fn shapeL(m: vec3f, tile: f32, vox: f32, seed: f32) -> vec4f {
  let f = log2(tile); let i = floor(f); let w = smoothstep(${C.ref ? '0.2, 0.8' : '0.32, 0.68'}, f - i);
  let l0 = exp2(i); var v = vec4f(0.0);
  if (w < 1.0) { v += (1.0 - w) * (textureSampleLevel(shapeT, sRep, m / l0 + rung(i + seed), max(log2(vox / l0 * 128.0), 0.0)) - 0.5); }
  if (w > 0.0) { v += w * (textureSampleLevel(shapeT, sRep, m / (2.0 * l0) + rung(i + 1.0 + seed), max(log2(vox / l0 * 64.0), 0.0)) - 0.5); }
  return v * (3.46 * inverseSqrt(w * w + (1.0 - w) * (1.0 - w)));
}
fn curlL(m: vec3f, tile: f32, seed: f32) -> vec3f {
  let f = log2(tile); let i = floor(f); let w = smoothstep(${C.ref ? '0.2, 0.8' : '0.36, 0.64'}, f - i);
  let l0 = exp2(i); var v = vec3f(0.0);
  if (w < 1.0) { v += (1.0 - w) * (textureSampleLevel(warpT, sRep, m / l0 + rung(i + seed), 0.0).xyz * 2.0 - 1.0); }
  if (w > 0.0) { v += w * (textureSampleLevel(warpT, sRep, m / (2.0 * l0) + rung(i + 1.0 + seed), 0.0).xyz * 2.0 - 1.0); }
  return v * (2.9 * inverseSqrt(w * w + (1.0 - w) * (1.0 - w)));
}
${farTailWGSL(C)}
${dspFill(K, NSPINE)}
fn bd_w(fc: vec4f) -> f32 { return saturate(fc.x); }
struct Bd { c: vec2f, r: f32, wander: f32, keep: f32, w: f32, idl: f32, mg: f32, o: vec2f, g: f32, rr: f32 };
// Transported material plus an inner body along the carriers that holds the young plume together.
fn stemF(l: vec3f) -> f32 {
  if (l.x > 9.0 || l.y > 9.0) { return 0.0; }
  var o = 0.0;
  for (var i = 0; i < 5; i++) {
    let a = pu.stem[i]; let b = pu.stem[i + 1]; let ab = b.xyz - a.xyz;
    let h = saturate(dot(l - a.xyz, ab) / max(dot(ab, ab), 1e-4));
    let r = (l - (a.xyz + ab * h)) / mix(a.w, b.w, h); let dd = dot(r, r);
    o = max(o, 2.0 * exp(-1.9 * dd) * select(select(select(1.0, 0.6 - 0.6 * h, i == 4), 0.8 - 0.2 * h, i == 3), 1.0 - 0.2 * h, i == 2));
  }
  return o;
}
// x: head field, y: drying of the dominant head
fn headsAt(l: vec3f, u: f32) -> vec2f {
  let hr = pu.hrange[u32(clamp(u * ${NSPINE}.0, 0.0, ${NSPINE - 1}.0))];
  let i0 = u32(hr.x); let cnt = min(u32(hr.y), 20u);
  var acc = 0.0; var sec = 0.0; var wsum = 1e-5; var o = 0.0;
  for (var i = 0u; i < 20u; i++) {
    if (i >= cnt) { break; }
    let c = pu.heads[(i0 + i) * 2u]; let a = pu.heads[(i0 + i) * 2u + 1u];
    let r = (l - c.xyz) / c.w;
    // each head leans its own way and is drawn out behind, so none reads as a ball
    let ln = (a.z - 0.95) * 0.9;
    let q = vec3f((r.x - (0.25 + ln) * r.y) / (a.w * select(0.9, 1.15, r.x > 0.0)), r.y * select(1.15 + ${K.sag}, 0.95 + ${K.flatK} * 0.6, r.y > 0.0), r.z + ln * r.y);
    let dd = dot(q, q); if (dd > 2.4) { continue; }
    let v = 2.4 * exp(-1.9 * dd) * a.x * (1.0 - smoothstep(1.6, 2.4, dd));
    sec = max(sec, min(acc, v)); acc = max(acc, v);
    let wv = v * v * v * v + 1e-4 * v; wsum += wv; o += wv * a.y;
  }
  return vec2f(acc + (0.2 + ${K.yMerge} * dYoung() * (1.0 - smoothstep(1.0, 2.5, flowAt(u).w))) * sec, o / wsum);
}
fn field0(l: vec3f, lp: vec3f, b: Bd) -> vec2f {
  let gg = toG(vec3f(l.x, b.o + (l.yz - b.o - vec2f(0.6 * b.g * b.rr, 0.0)) / (1.0 + b.g)));
  var v = textureSampleLevel(raw, sLin, gg, 0.0).xy;
  if (!inG(gg)) { v = vec2f(0.0); }
  let oy = (l.y - b.c.x) / b.r; let o = vec2f(oy / mix(0.92 + 0.3 * b.wander - 0.1 * smoothstep(40.0, 70.0, l.x), 1.05 + 0.12 * b.wander, smoothstep(-0.3, 0.3, oy)), (l.z - b.c.y) / b.r * 0.95);
  let ahead = max(-l.x + 0.3 * b.r, 0.0) / (b.r * 0.4);
  let q2 = dot(o, o) + ahead * ahead * 4.0;
  let kern = 1.6 * exp(-2.0 * q2 / (1.0 + 0.12 * q2 * smoothstep(8.0, 30.0, l.x))) * smoothstep(0.3, 3.5, l.x) * b.w;
  var a3 = 0.0;
  for (var i = 0; i < ${NPUFF}; i++) {
    let pc = pu.puff[i * 2]; if (pc.w <= 0.0) { break; }
    let r = (lp - pc.xyz) / pc.w * vec3f(0.9, 1.0, 1.05);
    let dd = dot(r, r); if (dd > 4.0) { continue; }
    a3 = max(a3, 2.4 * exp(-2.6 * dd) * pu.puff[i * 2 + 1].x);
  }
  let a1 = v.x; let a2 = b.keep * kern; let a4 = mix(sqrt(a1 * a1 + a2 * a2), mix(kern, a2, max(max(b.idl, smoothstep(15.0, 45.0, l.x)), b.mg)), max(${K.blend} + 0.3 * smoothstep(15.0, 50.0, l.x) + (0.1500) * b.mg, 0.85 * b.idl) * smoothstep(0.8, 4.0, l.x));
  return vec2f(sqrt(a4 * a4 + a3 * a3), v.y);
}
@compute @workgroup_size(4, 4, 4) fn fill(@builtin(global_invocation_id) id: vec3u) {
  let g = (vec3f(id) + 0.5) / vec3f(GD);
  let s = spineAt(g.x); let fc = flowAt(g.x); let bd = bodyAt(g.x); var mx = mixAt(g.x);
  let l = vec3f(fromU(g.x), s.x + (g.y * 2.0 - 1.0) * s.z, s.y + (g.z * 2.0 - 1.0) * s.w);
  { // drying is read at a shifted place, fixed in the air, so borders between groups do not stand vertical
    let cw = chart(l, fc); let wn = textureSampleLevel(warpT, sRep, cw / 40.0 + 0.61, 0.0).x * 2.0 - 1.0;
    mx.x = mixAt(toU(l.x + (10.0 * wn + 0.9 * (l.y - s.x)) * smoothstep(1.0, 2.5, fc.w))).x;
  }
  let R = max(bd.x, 0.3); let age = fc.w;
  let rel = (l.yz - s.xy) / R;
  if (bd.w <= 0.001 || (fc.x < 0.001 && age > 8.0)) { textureStore(dst, id, vec4f(0.0)); return; }
  let here = textureSampleLevel(raw, sLin, g, 0.0).x;
  let lim = ${LIM[0].toFixed(2)} * R + ${LIM[1].toFixed(2)} + ${LIM[2].toFixed(2)} * saturate(fc.y); let off = max(abs(l.y - s.x), abs(l.z - s.y));
  if (off > lim || (here < 0.01 && length(rel) > 2.4 && l.x > 8.0 && fc.y < 0.05 && fc.x < 0.5)) { textureStore(dst, id, vec4f(0.0)); return; }
${
  C.ref
    ? ''
    : `// Leave out steam that is neither in view nor near enough to shade steam in view. The sun march of the light
  // pass reaches furthest, so the stretch this voxel shadows is tested too.
  {
    let wp = wld(l); let lv = min(2.0 * s.z / f32(LD.y), 1.6); let reach = 30.0 * max(lv * 0.7, 0.12);
    let o = min(offView(wp), offView(wp - frame.sunDir.xyz * reach));
    if (offMax(o) > max(1.2 * clamp(R * 1.1, 0.4, 12.0) + 4.0 * lv, 6.0)) { textureStore(dst, id, vec4f(0.0)); return; }
  }`
}
  let idle = 1.0 - saturate(2.0 * bd_w(fc)); let blast = saturate(1.8 * fc.y);
  // maturity of idle exhaust. Working exhaust does not keep reshaping itself with age.
  let mat = age;
  // Texture scale and displacement settle by about 2.5 s, so older structure holds still and only fades.
  let settle = smoothstep(1.2, 2.8, age) * (1.0 - idle); let Rf = fixedR(g.x); let Rt = mix(R, Rf, settle);
  let mature = idle; let crisp = 1.0 - mature;
  let light_ = 1.0 - smoothstep(0.65, 0.95, bd.y); // a light draught clears sooner
  let th0 = saturate(mx.x * 0.8); let thin_ = th0 * (0.7 + 0.3 * th0);
  let m0 = mx.x; let fk = saturate(fullAt(g.x));
  let veilA = ${K.veil} * (0.4 + 2.0 * mx.y) * smoothstep(-0.3, 0.3, m0) * (1.0 - smoothstep(0.5 * ${K.veilT}, ${K.veilT}, age)) * (1.0 - idle);  let aw0 = smoothstep(0.0, (0.4000), m0) * (1.0 - idle);
  if (m0 >= 1.8 && veilA < 0.01) { textureStore(dst, id, vec4f(0.0)); return; }
  let amt = mix(smoothstep(0.0, 0.12, age), 1.0, saturate(${K.jetK}) * (1.0 - idle));
  let vox = ${K.lod} * max(2.0 * s.z / f32(GD.y), dxAt(l.x) * 0.8);
  let kickY = blast * (1.0 - smoothstep(0.8, 1.8, age)) * smoothstep(0.0, 0.12, age);
  let mg0 = smoothstep((0.9000), (3.2000) + 1.5, mat) * (1.0 - idle) * (1.0 - blast);
  let swl = ${K.swellK} * mx.z * smoothstep(0.1, 1.0, age);
  let grw = (0.0500) * mg0 * (1.0 - 0.5 * smoothstep(6.0, 10.0, mat)) + 0.3 * swl;
  let mg = smoothstep((0.9000), (3.2000), mat) * (1.0 - idle) * (1.0 - blast);
  let keep_ = (0.2500) * mg + (${K.core} * (1.0 - 0.3 * smoothstep(0.0, 0.5, kickY))) * (1.0 - 0.15 * thin_) * 0.6 + 0.35 * (1.0 - smoothstep(1.0, 5.0, age)) + 0.6 * (1.0 - 0.6 * kickY);
  // the underside wanders up and down on its own, longer rhythm, fixed to the carried air
  let cw0 = chart(l, fc); let cax = chart(vec3f(l.x, s.x, s.y) + 0.3 * vec3f(0.0, l.y - s.x, l.z - s.y), fc);
  let wnd = (textureSampleLevel(shapeT, sRep, cax.zxy / 45.0 + 0.37, 1.0).w - 0.5) * 3.46;
  let swell = clamp((textureSampleLevel(shapeT, sRep, cax.yzx / 60.0 + 0.11, 1.0).w - 0.5) * 3.46, -1.2, 1.2) * smoothstep(0.2, 1.5, mat);
    let b = Bd(s.xy + vec2f((0.1 * idle + 0.3 * thin_ * (1.0 - 0.5 * aw0) * idle + 0.6 * grw) * R * smoothstep(0.5, 5.0, mat) * idle + 0.15 * R * swell, 0.0), R * (1.0 + 0.1 * mature) * (1.0 - 0.1 * light_) * (1.0 + (0.2 + (0.0500) * mg) * swell + swl) * (1.0 + grw), clamp(wnd * 1.3, -1.3, 1.3) * smoothstep(0.5, 3.0, mat), keep_ * mix(1.0, 0.7, idle) + 0.8 * idle, bd.w * (1.0 - 0.3 * idle) * (1.0 - 0.2 * kickY), idle, mg, s.xy, grw, R);
  let top = mix(0.8, smoothstep(-0.6, 0.4, rel.x), smoothstep(0.08, 0.5, age));
  let c0 = cw0;

  // backward flow map: fine curl, broad curl, then the shed eddies and the vortex pair
  let dev = amt * ${K.warp};
  var d = curlL(c0, Rt * 10.0, 3.0) * (Rt * (0.13 + 0.08 * mature) * dev);
  d += curlL(c0, Rt * 4.5, 9.0) * (Rt * 0.05 * dev);
  d *= vec3f(0.8, 1.0, 0.8);
  
  d += curlL(c0.zxy, Rt * 16.0, 17.0).yzx * (Rt * 0.14 * dev * smoothstep(0.1, 1.2, mat));
  // eddies turn over while the body is young and come to rest as it settles
  let churn = ${K.churn} * smoothstep(0.2, 2.6, age) * (1.0 - idle);
  d += curlL(c0.yxz, Rt * 9.0, 29.0).yxz * (Rt * 0.16 * churn);
  let eb = textureSampleLevel(turns, sLin, g, 0.0).xyz;
  let dl = ldir(d) + eb;
  var p = l + dl;
  {
    let o = (p.yz - s.xy) / Rt; let sg = o.y / sqrt(o.y * o.y + 0.15);
    let piv = vec2f(-0.05, 0.5 * sign(o.y)); let ov = o - piv;
    let fo = max(1.0 - dot(ov, ov) / 1.6, 0.0);
    let an = sg * (${K.roll2} * 1.5 * mix(1.0 - exp(-age * 0.8), 0.9 * smoothstep(0.0, 2.8, age), 1.0 - idle) + 0.5 * churn) * (1.0 - 0.3 * mature) * fo * fo;
    let cs = cos(an); let sn = sin(an);
    p = vec3f(p.x - ${K.lean} * clamp(rel.x, -1.5, 1.5) * Rt * smoothstep(0.2, 3.0, age), s.xy + (piv + vec2f(cs * ov.x - sn * ov.y, sn * ov.x + cs * ov.y)) * Rt);
  }
  let F00 = field0(p, mix(l, p, mix(0.5, 1.0, (1.0 - blast) * smoothstep(0.0, 0.25, age))), b);
  let HD = headsAt(mix(l, p, ${K.hwarp} * (1.0 + 0.5 * settle)), g.x);
  let hk = saturate(${K.headK}) * smoothstep(0.02, 0.15, age) * (1.0 - idle);
  let hv = HD.x * bd.w;
  // one expanding body while young; the carried core gives way as the heads dry apart
  let yb = dYoung() * (1.0 - idle);
  let tv0 = F00.x * ${K.tubeK} * (1.0 + 0.15 * fk) * (1.0 + ${K.yCore} * yb * (1.0 - smoothstep(0.8, 2.0, age))) * (1.0 - mix((1.0 - ${K.holdC} - ${K.holdF} * fk) * smoothstep(${K.gapS}, ${K.gapS} + 1.4, age), 0.9 * smoothstep(-0.25, 0.25, m0), pu.anchor.w));
  var F0 = vec2f(mix(F00.x, sqrt(hv * hv + tv0 * tv0), hk), F00.y);
  // far away one continuous core joins the stack to the body
  let fj_ = dFar() * (1.0 - idle) * (1.0 - smoothstep(0.4 * ${K.fJoinT}, ${K.fJoinT}, age));
  if (fj_ > 0.0) {
    let oj = (mix(l, p, 0.5).yz - s.xy) / (R * ${K.fJoinR});
    let core_ = 1.8 * exp(-2.0 * dot(oj, oj)) * bd.w * smoothstep(-0.5, 1.0, l.x) * ${K.fJoin} * fj_;
    F0.x = sqrt(F0.x * F0.x + core_ * core_);
  }
  let hsel = hk * smoothstep(0.02, 0.25, HD.x);
  let st_ = stemF(mix(l, p, 0.35 * smoothstep(0.2, 1.5, length(l.xy))));
  // the jet opens like a cone from the rim: bound forward and downward spread over the first metres
  let cone = 0.2 + ${K.wake} * (1.0 + ${K.yWake} * yb) * length(max(l.xy, vec2f(0.0)));
  let outc = max(max(-l.x * 1.2, -l.y * 1.1 + 0.05), abs(l.z) * 0.9) - cone;
  let env = max(outc, -1.5) * (1.0 - smoothstep(3.0, 8.0, l.x)) - 3.0 * smoothstep(3.0, 8.0, l.x);
  let xb = sqrt(F0.x * F0.x + st_ * st_);
  // room outside the body for filaments to fray into
  let o_h = (p.yz - b.c) / (b.r * 1.05); let o_hy = o_h * vec2f(mix(1.6, 1.3, smoothstep(-0.3, 0.5, o_h.x)), 1.15);
  let sk = settle;  let pt = mix(p, l, 0.4 * sk);  let o_t = (pt.yz - mix(b.c, vec2f(s.x + 0.2 * R * idle, s.y), (0.6000) * sk)) / (mix(b.r, R * 1.15, (0.6000) * sk) * (1.1500)); let r_t = length(vec2f(o_t.x * select(mix(1.0, 1.5, idle), 1.0, o_t.x > 0.0), o_t.y * 0.95)); let sup = mix(1.6 * exp(-2.0 * r_t * r_t) * bd.w, hv, 0.8 * hk);
  // heads dry together while the body is still dense, so no single head opens a round hole in it
  let m1h = mix(m0, HD.y, hsel * ${K.ownD}); let at_ = saturate(m1h); let thinH = mix(thin_, at_, hk); let aw = smoothstep(0.0, 0.4, m1h) * (1.0 - idle);
  let halo = max(max(xb, max(sup, 1.6 * exp(-1.6 * r_t * r_t) * bd.w * hk) * max(max(aw, aw0), saturate(veilA * 4.0))), exp(-1.3 * dot(o_hy, o_hy)) * bd.w * mature * smoothstep(4.0, 14.0, l.x) * (1.0 - hk));
  let hgt = rel.x;
  let dN = dNear() * (1.0 - idle); let dF = dFar() * (1.0 - idle); let dW = saturate(dN + dF);
  let dM = dAt(g.x).w; let dA = saturate(dM);
  var dRoom = 0.0;
  if (dW > 0.0 && dM > -0.2 && dM < 1.0) { dRoom = exp(-1.2 * r_t * r_t / (1.0 + 1.2 * mix(${K.nWide}, ${K.dWide}, pu.anchor.w) * dA)) * bd.w * dW * smoothstep(-0.2, 0.1, dM); }
  if (max(max(xb, halo), dRoom * 1.5) < 0.06) { textureStore(dst, id, vec4f(0.0)); return; }
  let fillK = mix(1.3 * exp(-2.6 * r_t * r_t) * saturate(mg * (1.0000)) * bd.w, 0.0, hk);
  let ramp = smoothstep(0.04, 0.2, max(xb, fillK));
  let mc = ROT * (c0 + wdir(dl) * ${K.fold});
  let coarse = 1.0 + 0.35 * mature; // billows coarsen faster than the radius grows
  let tile = Rt * ${K.detail} * coarse;
  // Where dispersal wholly replaces the body, the body's own noise feeds only a faint veil and a trace of smoke.
  let dSkip = dW >= 1.0 && dM >= 0.1 && blast * exp(-age / 1.6) < 0.02;
  var B = vec4f(0.0); var n = vec4f(0.0); var n2 = vec4f(0.0);
  if (!dSkip) {
    B = shapeL(c0.yzx + wdir(dl).yzx * ${K.fold}, tile * 1.9, vox, 5.0);
    n = shapeL(mc, tile, vox, 0.0);
    n2 = shapeL(mat3x3f(vec3f(0.0, 0.8, 0.6), vec3f(0.8, 0.36, -0.48), vec3f(-0.6, 0.48, -0.64)) * mc + 7.0, tile * 0.62, vox, 21.0);
  }
  let region = smoothstep(-1.0, 1.0, B.w);
  // regions of small curls alternate with stretches of broader rolls
  let small = (1.0 - region) * (1.0 - 0.6 * mature);
  let w1 = mix(1.1, 0.8, small); let w2 = mix(0.3, 0.7, small); let fineW = ${K.fine} * (1.0 - (0.85 - (0.3500) * (1.0 - idle)) * mature) * mix(0.7, 1.1, small);
  let lobed = (n.x * w1 + n2.x * w2 + fineW * n2.z) / sqrt(w1 * w1 + w2 * w2 + fineW * fineW);
  let torn = (n.y + 0.5 * n2.y + 0.5 * n.x) * 0.82;
  // under and beside the body, uneven patches hang and fray
  let hang = saturate((1.0 - top) * ${K.under} * 1.3 * smoothstep(-1.0, 0.8, B.z * 0.6 + B.w));
  let hw_ = max(hang, 0.35 * mature * (1.0 - 0.6 * top));
  let shy0 = mix(lobed, torn, hw_) * inverseSqrt(hw_ * hw_ + (1.0 - hw_) * (1.0 - hw_) + 0.3 * hw_ * (1.0 - hw_));
  let bigW = ${K.big} * (1.1 + 0.6 * mature); let bw = mix(0.7, 1.25, smoothstep(-1.2, 1.2, -B.y + 0.5 * B.x));
  let shy = clamp((bigW * (B.x * 0.85 + B.w * 0.55) + bw * shy0) / sqrt(bw * bw + bigW * bigW), -2.5, 2.5);
  let sh = shy;
  // interface in log mixture; inward cuts stop short of the core
  let l0 = log(max(xb, fillK) / ${K.cut}) + ${K.open} * (1.0 - hk) * smoothstep(3.0, 14.0, mat) * ramp;
  let tear = ${K.tear} * amt * ramp * (1.0 - 0.35 * saturate(st_ - 0.3) * (1.0 - smoothstep(0.0, 0.25, age))) * mix(1.0, 0.7, blast);
  var e = tear * sh * (1.0 + 0.25 * mature) * mix(1.0, ${K.fTear}, fj_);
  e = select(e * (1.0 - (0.1000) * mg) * (1.0 - smoothstep(0.8, 2.0, l0)) * mix(1.0, 0.8, thin_ * idle), e * mix(1.0, 0.85, hk), e > 0.0);
  e -= (3.0 * max(env - 0.4 * sh, 0.0) + 1.5 * max(env - 0.5, 0.0)) * mix(1.0, 0.5, saturate(${K.jetK}));
  let ew = max(${K.edge} * mix(0.9, 1.3, region) * mix(1.0 + ${K.under} * mix(1.5, 2.5, mature), 1.0, top), 8.0 * vox / max(R, 0.8)) * (1.0 + 1.3 * mature + (0.0000) * mg);
  let pk = clamp(0.7 * B.w + 0.5 * n.y + 0.4 * n.x, -1.8, 1.8 - 0.8 * thin_) * ${K.brk} * smoothstep(0.0, 0.5, thin_) * idle;
  let lt = l0 + e - (1.7 * thinH * mix(0.15, 1.0, idle) - 0.95 * pk) * ramp; let ew2 = ew + 0.8 * thinH;
  // The grid holds a broad ramp across the surface and the march cuts the crisp lobed edge into it.
  let lw = ${K.lobeW}; let lk_ = saturate(${K.lobeK}) * (1.0 - idle) * (1.0 - smoothstep(${K.crisp0} + 0.1 * fk, ${K.crisp1} + 0.15 * fk, mix(m0, m1h, ${K.ownD})));
  let envl = exp(clamp(1.6 * (lt / lw - 0.6), -6.0, 0.0)) * smoothstep(-1.8, -1.2, lt / lw);
  let core1 = mix(smoothstep(-ew2, ew2, lt), envl, lk_ * (1.0 - aw)) * ramp;
  // The dissolving tail.
  var tail = 0.0; var kept = 1.0; var x_s = -3.0;
  if (hk > 0.0 && aw > 0.0 && !(dW > 0.99 && dM > 0.1)) {
    // Remnants keep spreading while they dry. The pattern of thick and thin is fixed in the carried air and
    // every term below only falls as drying goes on, so a clump or gap stays where it is and only fades.
    let ua = spineAt(g.x - 0.06); let ub = spineAt(g.x + 0.06);
    let tg_ = normalize(vec3f(fromU(g.x + 0.06) - fromU(g.x - 0.06), ub.xy - ua.xy));
    let obl = smoothstep(0.2, 0.75, abs(dot(ldir(normalize(wld(l) - frame.camPos.xyz)), tg_)));
    let tq = along(c0 + wdir(dl) * 0.5);
    let Fq = shapeL(vec3f(tq.x * 0.6 + 0.15 * tq.y, tq.y * 1.3, tq.z) + 9.0, Rf * 3.5, vox * 2.0, 61.0);
    let Fb = shapeL(vec3f(tq.x * 0.7 - 0.15 * tq.y, tq.y * 1.2, tq.z) + 23.0, Rf * 6.5, vox * 2.0, 67.0);
    let fib = (0.8 * Fq.y + 0.5 * Fq.x + 0.4 * n.y + 0.2 * n2.z) * 0.95;
    // a broad envelope around the heads keeps the outline wide while the inside thins
    let envT = max(xb, ${K.tailEnv} * (1.0 + 0.4 * fk) * 1.6 * exp(-1.6 * r_t * r_t) * bd.w);
    let lh0 = clamp(log(max(envT, 0.02) / ${K.cut}), -2.5, 1.5);
    let nz = mix((0.6 * fib + 0.8 * Fb.y + 0.6 * Fb.x + 0.5 * Fb.w) / 1.27, (0.9 * Fb.x + 0.7 * Fq.x + 0.5 * n.x + 0.4 * Fb.w + 0.3 * fib) / 1.34, ${K.tailB});
    let low_ = ${K.sag} * 2.0 * smoothstep(0.0, 1.2, -rel.x);
    let x0 = 1.2 * lh0 + 0.4 * e + ${K.frayK} * nz + 0.4 - low_;
    let x_ = x0 - ${K.erode} * at_ * (1.0 + 0.3 * ${K.oblK} * obl);
    let wd = ${K.tailW} * 1.3;
    let k2 = smoothstep(-wd, wd, x_) * smoothstep(0.03, 0.2, envT);
    let tau_h = ${K.tailK} * 3.5 * mix(mix(1.0, 0.72, smoothstep(1.3, 4.5, age)), pow(min(1.0, 0.9 * Rf / R), 1.0) * mix(1.0, 0.9, smoothstep(1.5, 5.0, age)), fk) / (1.6 * max(R, 1.0)) * exp(-0.8 * ${K.axK} * obl) * exp(-${K.thinS} * (1.8 - 0.8 * fk) * mixAt(toU(l.x + dl.x * 2.0 + 0.5 * (l.y - s.x))).w * (1.0 - 0.75 * obl));
    let t2 = tau_h * exp(-${K.decay} * at_) * (1.0 - smoothstep(0.25, 1.0, at_)) * k2 * exp(0.9 * clamp(0.7 * fib + 0.9 * (x0 - 0.4), -1.5, 0.7));
    // thin torn strands that bridge the gaps between remnants
    let br_ = smoothstep(0.2, 1.4, 0.9 * fib + 0.5 * Fb.x) * exp(-1.6 * r_t * r_t) * bd.w * (1.0 - smoothstep(0.3, 1.0, at_));
    x_s = x_; tail = mix(tail, max(t2, ${K.bridge} * 0.5 * br_ / max(R, 1.0) * exp(-${K.axK} * obl)), hk); kept = mix(kept, k2, hk);
  }
  // filaments fray outside the body in uneven stretches
  var fray = 0.0;
  let fz = max(mature, hang * 0.5) * amt * mix(0.5, 1.0, top) * mix(0.45, 1.0, smoothstep(-1.3, 0.8, B.y));
  let lh = log(max(halo, 1e-3) / 0.3) + 0.8 * e + 0.4 * thin_;
  if (idle > 0.0 && fz > 0.02 && lh > -0.8 && core1 < 0.98) {
    let wq = shapeL(c0 * vec3f(0.85, 1.1, 0.85) + wdir(d) * 2.5 + 13.0, tile * 1.1, vox, 11.0);
    let th_ = 0.9 - 1.2 * lh;
    fray = ${K.wisps} * fz * smoothstep(th_, th_ + 0.9, 0.85 * wq.y + 0.45 * n.y + 0.35 * wq.z) * smoothstep(-0.8, 0.6, lh);
  }
  let fringe = 0.03 * smoothstep(-0.9, 0.3, l0 + 0.8 * e + 0.3 * n.y * amt) * ramp;
  let m1 = fringe + (1.0 - fringe) * core1;
  let sh2 = mix(sh, sh * 0.6 + B.x * 0.25, idle);

  // dilution and condensation
  let xm = ${K.mixk} * pow(max(age, 0.12), -mix(${K.diverge}, ${K.diverge} * 0.75, smoothstep(2.0, 6.0, age))) * bd.y / (1.0 + ${K.evap} * age);
  let sg = ${K.fluct} * amt;
  let xi = xb * xm * exp(sg * sh2 - 0.5 * sg * sg);
  let ic = ${K.ic} * amt * crisp * bw;
  // beyond the opaque reach the whole section dilutes; broad patches thin it unevenly while the outline keeps opening
  let gn = 1.1 * exp(-5.2 * thinH) * (1.0 - smoothstep(0.6, 1.0, thinH)) * exp(0.5 * pk) * mix(1.0, min(1.0, 0.3 + 0.6 * xb), thin_) * exp(ic * sh2 - 0.5 * ic * ic);
  let endf = (1.0 - smoothstep(${K.fade} * LIFE, LIFE, age)) * mix(1.0, 0.018 * exp(-age * age / 12.0), smoothstep(0.0, 0.8, idle));
  let e3 = min(min(g.y, 1.0 - g.y), min(min(g.z, 1.0 - g.z), (1.0 - g.x) * 3.0));
  let edgef = smoothstep(0.0, 0.1, e3) * endf * smoothstep(lim, 0.85 * lim, off);
  let stc = saturate(st_ + 0.25 * min(e, 1.5) - 0.45 - 0.5 * saturate(${K.chuff}) * smoothstep(0.04, 0.15, age)) * smoothstep(0.0, 0.3, st_) * (1.0 - 0.3 * smoothstep(0.2, 0.5, age)) * (0.3 + 0.7 * (1.0 - idle));
  var sw = lwc(min(max(max(xi, 0.05 * stc), 0.016 * mature * smoothstep(0.05, 0.3, xb)), 0.08)) * ${K.water} * (1.0 + 1.5 * stc) * max(m1, stc * (1.0 - idle)) * mix(gn, max(gn, 1.0), stc) * edgef;
  sw = max(sw, fray * 2.2 / max(R * 0.4, 1.0) * mix(1.0, 0.6, thin_) * (1.0 - smoothstep(0.6, 1.0, thin_)) * edgef);
  let edgeT = smoothstep(0.0, 0.1, e3) * (1.0 - smoothstep(0.9 * LIFE, 1.0 * LIFE, age)) * smoothstep(lim, 0.85 * lim, off);  sw /= 1.0 + 1.2 * grw;
  // Density set as optical depth across the section. Broad patches inside the body are thicker and thinner,
  // the depth falls as the body opens, and a thin torn fringe surrounds the dense part.
  // per-stretch thinning is read at a warped position, so its borders do not stand as vertical bands
  let sagW = mixAt(toU(l.x + dl.x * 2.0 + 0.5 * (l.y - s.x))).w;
  let dv = exp(${K.dvar} * clamp(0.7 * B.w + 0.5 * n.w + 0.4 * n.y + 0.5 * mx.z, -1.6, 1.2) * mix(0.7 + 0.3 * smoothstep(0.6, 2.0, age), 0.6, fk));
  let open_d = mix(1.2, mix(${K.midD}, ${K.midF}, fk), smoothstep(-${K.holdD} - 0.3 * (1.0 - fk), 0.0, m1h) * smoothstep(1.2, 2.4, age));
  // Looking along the trail stacks many sections behind each other; ease the depth there so the body stays translucent.
  let ua3 = spineAt(g.x - 0.06); let ub3 = spineAt(g.x + 0.06);
  let obl3 = smoothstep(0.2, 0.75, abs(dot(ldir(normalize(wld(l) - frame.camPos.xyz)), normalize(vec3f(fromU(g.x + 0.06) - fromU(g.x - 0.06), ub3.xy - ua3.xy))))) * smoothstep(0.8 - ${K.axE}, 2.0 - ${K.axE}, age);
  // past 1.5 s the depth eases as the section widens, so the amount seen at one spot stops growing
  let dil = mix(mix(1.0, 0.72, smoothstep(1.3, 4.5, age)), pow(min(1.0, 0.9 * Rf / R), 1.0) * mix(1.0, 0.9, smoothstep(1.5, 5.0, age)), fk); let midD = mix(${K.midD}, ${K.midF}, fk);
  let sigY = ${K.tauY} * dil * open_d * dv * bd.y / (1.6 * max(R, 0.7)) * exp(-${K.axK} * obl3) * exp(-${K.thinS} * (1.8 - 0.8 * fk) * sagW * smoothstep(${K.sagA} - 0.4 + 1.4 * fk, ${K.sagA} + 0.8 + 1.8 * fk, age) * (1.0 - 0.75 * obl3));
  let soft_ = 0.45 * mix(1.5, 1.0, top);
  let bodyD = mix(smoothstep(-soft_, soft_ * 1.6, lt), envl, lk_) * ramp;
  let frD = ${K.fringeK} * 0.12 * smoothstep(-1.6, 0.2, lt + 0.6 * n.y + 0.4 * n2.z) * ramp * smoothstep(0.1, 0.6, age) * mix(0.4, 1.0, smoothstep(1.0, 2.5, age));
  let swY = max(sigY * max(bodyD, stc * 0.8), sigY * frD) * edgef;
  sw = mix(sw, swY, 1.0 - idle);
  // the tail never holds more than the body held when drying began
  let capT = ${K.tauY} * dil * midD * dv * bd.y / (1.6 * max(R, 0.7)) * exp(-${K.axK} * obl3) * exp(-${K.thinS} * (1.8 - 0.8 * fk) * sagW * (1.0 - 0.75 * obl3)) * max(smoothstep(-soft_, soft_ * 1.6, lt) * ramp, 0.15 * smoothstep(0.05, 0.5, xb));
  sw = mix(min(sw, mix(40.0, sigY, aw)), min(tail, capT) * edgeT, aw);
  // The jet: the grid holds a loose envelope and the march carves the billows out of it.
  var jw = 0.0;
  if (${K.jetK} > 0.0 && l.x < 6.0 && l.y < 6.0 && l.y > -0.6 && idle < 0.5) {
    let ja = jetAt(l);
    if (ja.x < 3.0) {
      jw = saturate(${K.jetK}) * (1.0 - smoothstep(mix(0.14, ${K.yJet0}, yb), mix(0.36, ${K.yJet1}, yb), ja.y)) * (1.0 - idle);
      let sj = ${K.tauY} * 0.4 / (1.6 * max(jetNode(ja.y).w, 0.3));
      sw = mix(sw, max(sj * (1.0 - smoothstep(1.7, 2.5, ja.x)), 0.5 * sw * smoothstep(0.06, 0.25, ja.y)) * edgef, jw);
    }
  }

  // smoke: load carried by the tracers, heavier low down, with part of it drawn into the wake
  let ktr = clamp(F0.y / max(textureSampleLevel(raw, sLin, toG(p), 0.0).x, 0.15), 0.0, 5.0);
  let kl = mix(bd.z, ktr, 0.4 * smoothstep(0.1, 0.5, xb) * (1.0 - idle) * (1.0 - blast));
  let ks = (1.0 + 0.3 * blast) * mix(1.0, ${K.tail}, thin_) * (1.0 - thin_) * ${K.soot} * pow(max(age, 0.25), -${K.hold}) * kl;
  var ss = min(xb, 1.8) * exp(0.25 * sh + 0.25 * n.w) * ks * clamp(1.0 - ${K.bias} * hgt, 0.6, 1.3) * smoothstep(-0.6, 0.6, l0 + 0.6 * e);
  ss *= mix(1.0, 0.4 * kept * (1.0 - at_), aw) * smoothstep(0.04, 0.2, xb) * mix(1.0, 0.4 + 0.6 * core1, max(blast * crisp, saturate(3.0 * thin_)));
  ss /= 1.0 + 1.5 * grw;
  ss *= edgef * smoothstep(0.0, 0.08, age);
  // smoke mixed into the opening blast's steam
  let grey = 0.15 * blast * exp(-age / 1.6) * (1.0 - idle) * exp(0.35 * B.x);
  ss += min(sw, 60.0) * grey;
  let tq2 = along(c0);
  let M = shapeL(vec3f(tq2.x * 0.55 + 0.5 * tq2.y, tq2.y * 1.3, tq2.z) + 31.0, mix(max(R, 1.5), Rf, settle) * 6.0, vox * 3.0, 51.0);
  // Share of extinction owed to soot: a few percent in clean steam, more in slow folds low in the body and
  // as the droplets evaporate. What is left afterwards is a faint veil.
  let foldS = smoothstep(-0.2, 1.6, 0.8 * M.w + 0.5 * M.y - 0.5 * clamp(hgt, -1.0, 1.0));
  // smoky bursts fill whole stretches, heavier low down and toward the core, with soft borders
  let deepS = clamp(1.0 - 0.25 * clamp(hgt, -1.0, 1.0) + 0.08 * M.w + 0.1 * saturate(l0), 0.6, 1.3);
  let pale = ${K.paleT} * smoothstep(-0.2, 0.5, at_);
  let inS = 0.9 * (${K.sootA} + ${K.sootV} * foldS) * (1.0 - 0.6 * pale);
  var veil = 0.0;
  if (veilA > 0.0) {
    let rv = length(vec2f((l.y + 1.2 * dl.y - s.x) / (R * 1.2), (l.z + 1.2 * dl.z - s.y) / (R * 1.3)));
    let vv = smoothstep(0.2, 1.6, (1.0 - rv) * 1.5 + 0.9 * B.x + 1.0 * M.w + 0.8 * torn - 0.7) * (1.0 - smoothstep(1.0, 1.4, rv));
    veil = veilA * vv / (2.0 * max(R, 1.0)) * bd.w * edgeT * exp(-${K.axK} * obl3);
  }
  sw += min(xb, 1.5) * 0.03 * ${K.haze} * exp(0.6 * sh) * smoothstep(0.05, 0.3, xb) * edgef * (1.0 - idle) * smoothstep(5.0, 12.0, age) * (0.3 + 0.7 * core1) * (1.0 - thin_) * smoothstep(-1.5, 0.0, l0 + e) * (1.0 - aw);
  ss = min(ss, 20.0) * (1.0 - jw);
  // At the lip the jet is no wider than the opening. It may spread downwind and up, and only slowly sideways.
  var clip_ = 1.0;
  {
    let up_ = max(l.y, 0.0) + 0.5 * max(l.x, 0.0);
    let lim_ = pu.stem[0].w * 1.3 + ${K.wake} * (1.0 + ${K.yWake} * yb) * 1.6 * up_;
    let rr_ = length(vec2f(min(l.x - 0.05, 0.0) * 1.3, l.z)) + 0.15 * up_ * n.x;
    clip_ = mix(1.0 - smoothstep(lim_ * 0.8, lim_ * 1.4, rr_), 1.0, smoothstep(1.2, 3.0, up_));
    clip_ *= mix(1.0 - smoothstep(0.4 + 1.2 * max(l.y, 0.0), 0.8 + 1.6 * max(l.y, 0.0), l.x), 1.0, smoothstep(0.6, 1.6, l.y));
    clip_ = max(clip_, jw);
    sw *= clip_; ss *= clip_;
  }
  // When the plume spans few pixels, filtering washes thin vapor out; give some of that back (after wisp c-006).
  let pxm = distance(wld(l), frame.camPos.xyz) * 2.0 / (720.0 * length(vec3f(frame.viewProj[0].y, frame.viewProj[1].y, frame.viewProj[2].y)));
  sw *= 1.0 + ${K.farK} * (0.4 + 1.6 * smoothstep(-0.3, 0.4, m0) * (1.0 - 0.6 * smoothstep(0.6, 1.0, m0))) * smoothstep(0.07, 0.16, pxm) * (1.0 - idle);
  // distant trail (silhouette.js): loose puffs that thin gradually
  var farX = 0.0; var farW = 0.0; var dMicro = 1.0;
  // dispersal (disperse.js)
  if (dW > 0.0 && dM > -0.15) {
    let fz_ = pu.anchor.w;
    let a = dA;
    farW = dW * smoothstep(-0.12, 0.1, dM);
    let cw = dChart(wld(l), age);
    let on = smoothstep(0.0, 0.4, dM);
    let wid = R * 1.32 * (1.0 + mix(${K.nWide}, ${K.dWide}, fz_) * a);
    let oy = (l.y + 0.7 * dl.y - s.x) / wid; let oz = (l.z + 0.7 * dl.z - s.y) / wid;
    let rr2 = oy * oy * select(1.15, 0.95, oy > 0.0) + oz * oz;
    let F = dField(cw + along(wdir(dl)) * 0.8, fz_, vox, ${K.dShear}, mix(0.7, ${K.dDeep}, fz_));
    // survival of this stretch, read at a shifted place so borders lean and wander
    let kp = dAt(toU(l.x + 2.5 * F.z + 0.6 * (l.y - s.x))).x;
    let env = 1.6 * exp(-2.0 * rr2) * bd.w;
    let body = env * mix(0.9, mix(${K.nBody}, ${K.dBody}, fz_), smoothstep(0.0, 0.6, a));
    let fld = max(hv, body) + 0.3 * min(hv, body);
    let spread = mix(mix(0.5, ${K.dVar0}, fz_), mix(${K.nVar}, ${K.dVar}, fz_), on);
    let hold_ = mix(0.1, ${K.dHold}, fz_); let pr = saturate((a - hold_) / (1.0 - hold_));
    // log concentration; steam shows above the evaporation threshold
    let L0 = log(max(fld, 0.02) / 0.5);
    // cuts into a dense core stay shallow early on, so no holes are punched through the body
    let gd = 1.0 - mix(${K.nGuard}, ${K.dGuard}, fz_) * smoothstep(0.2, 1.2, L0) * (1.0 - smoothstep(0.3, 0.7, a));
    let nz_ = spread * F.x;
    let dAl = ${K.dAlong} * (1.0 + 0.25 * fz_);
    let L = L0 + nz_ * select(gd, 1.0, nz_ > 0.0) + dAl * kp * on - mix(${K.nThr}, ${K.dThr}, fz_) * pr;
    let w = 0.25 + mix(${K.nSoft}, ${K.dSoft}, fz_) * a;
    let k0 = smoothstep(-w, w, L) * smoothstep(0.03, 0.15, fld);
    // later the density follows concentration in a broad gradient drawn out into fibres
    let late_ = mix(${K.nGrad}, ${K.dGrad}, fz_) * smoothstep(0.05, 0.45, a);
    let kg = min(exp(clamp(${K.dGam} * (L + ${K.dFib} * F.w) - 0.9, -8.0, 0.4)), 1.05) * smoothstep(0.01, 0.12, fld);
    let k = mix(k0, kg, late_);
    let tau0 = mix(${K.nTau}, ${K.dTau}, fz_) * exp(-mix(${K.nFall}, ${K.dFall}, fz_) * pow(pr, 0.9) * (1.0 - 0.25 * kp * dAl));
    let inner = exp(${K.dInner} * on * clamp(0.6 * F.y + 0.5 * F.x + 0.5 * F.w, -1.6, 1.4) - 0.4 * ${K.dInner} * ${K.dInner} * on);
    let core = mix(1.0, 0.5 + 0.8 * saturate(L / 1.5), on * (1.0 - 0.7 * late_));
    let veilD = mix(${K.nVeil}, ${K.dVeil}, fz_) * exp(-1.3 * rr2) * smoothstep(0.15, 0.5, a) * (1.0 - a) * smoothstep(-0.5, 1.5, F.y + 0.5 * F.x + 0.5 * F.w);
    let tau = (tau0 * k * inner * core + veilD * bd.w) * (1.0 - smoothstep(0.7, 1.0, a)) * exp(-mix(${K.axK}, 0.15, fz_) * obl3);
    sw = mix(sw, tau / (1.5 * clamp(R, 1.0, 4.5)) * edgeT, farW);
    farX = L;
    dMicro = 1.0 - smoothstep(0.15, mix(${K.nCarve}, ${K.dCarve}, fz_), pr);
  } else if (pu.anchor.w > 0.0 && aw0 + aw > 0.0) {
    farW = pu.anchor.w * max(aw, aw0) * (1.0 - idle);
    let fq = along(c0 + wdir(dl) * 0.4);
    let Fn = shapeL(fq + 41.0, Rf * 5.0, vox * 2.0, 73.0);
    let ft = farTail(hv, 1.6 * exp(-2.0 * r_t * r_t) * bd.w, farAge(mixAt(g.x).x, HD.y, HD.x), R, clamp(0.8 * Fn.x + 0.5 * Fn.w + 0.3 * n.x, -1.8, 1.8), obl3);
    sw = mix(sw, ft.x * edgeT, farW); farX = ft.y;
  }
  let sig_ = min(sw + veil, 60.0) + ss;
  let vary = mix(0.75, 1.0, smoothstep(-1.0, 0.8, B.y * 0.8 - n.w * 0.6));
  let microA = max(clip_, jw) * max(lk_, jw) * (1.0 - 0.3 * hang * (1.0 - jw)) * mix(0.8, 1.0, vary) * (min(sw, 60.0) / max(min(sw + veil, 60.0) + ss, 1e-4));
  var sootC = 0.0;
  if (l.x < 9.0 && l.y < 9.0 && ${K.smk} <= 0.0) {
    let dl_ = length((l.xy - vec2f(0.4, 0.8)) * vec2f(1.0, 1.2));
    let sc_ = exp(-dl_ * dl_ / 14.0) * (0.7 + 0.3 * saturate(max(st_, xb))) * mix(1.0, saturate(0.6 + 0.45 * (n.y * 0.8 + B.x * 0.6)), smoothstep(1.0, 4.0, dl_));
    sootC = ${K.rootS} * min(0.8, ${K.grey} * 0.58 * clamp(0.6 + 0.2 * bd.z, 0.75, 1.25) * sc_ * (1.0 - idle));
  }
  let dark = (min(sw, 60.0) + ss) * min(max(sootC * 0.5, inS) + 0.4 * mx.y * deepS * (1.0 - idle) * (1.0 - 0.8 * pale), 0.6) + veil * ${K.veilD};
  // y: depth below the surface in ramp widths, offset by 4; z: share of crisp lobes; w: soot. All carried with the extinction.
  let sdp = clamp(mix(mix(lt / lw, (x_s) / lw, aw), farX / lw, farW), -3.0, 3.0);
  let microF = mix(microA, mix(0.9 * (1.0 - 0.7 * smoothstep(0.5, 1.0, mix(m0, m1h, 0.8))), 0.9 * dMicro, saturate(${K.dK})), farW);
  textureStore(dst, id, vec4f(sig_, sig_ * (4.0 + sdp), sig_ * microF * (0.5 + 0.5 * amt), min(dark, 0.85 * sig_)));
}
`;

export const lightWGSL = (C) =>
  volumeWGSL(C) +
  SCATTER_WGSL +
  /*wgsl*/ `
@group(1) @binding(1) var dens: texture_3d<f32>;
@group(1) @binding(2) var dst: texture_storage_3d<rgba16float, write>;
${dspLight(K, NSPINE)}
fn extG(q: vec3f) -> vec2f { if (!inG(q)) { return vec2f(0.0); } return vec2f(textureSampleLevel(dens, sLin, q, 0.0).x, 0.0); }
fn extS(q: vec3f) -> vec2f { if (!inG(q)) { return vec2f(0.0); } return textureSampleLevel(dens, sLin, q, 0.0).xw; }
fn hg(g: f32, mu: f32) -> f32 { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5); }
fn ext1(q: vec3f) -> f32 { let e = extG(q); return e.x + e.y; }
fn marchG(c: vec3f, st: vec3f, s0: f32, n: i32, gr: f32) -> f32 {
  var s = s0; var t = 0.0; var acc = 0.0;
  for (var i = 0; i < 12; i++) { if (i >= n) { break; } acc += ext1(c + st * (t + 0.5 * s)) * s; t += s; s *= gr; }
  return acc;
}
@compute @workgroup_size(4, 4, 4) fn light(@builtin(global_invocation_id) id: vec3u) {
  let g = (vec3f(id) + 0.5) / vec3f(LD); let l = fromG(g); let p = wld(l);
  let s = spineAt(g.x);
  let vox = min(2.0 * s.z / f32(LD.y), 1.6);
  let cp = frame.viewProj * vec4f(p, 1.0); let mg = 4.0 * vox + 4.0;
  if (cp.w < -mg${C.ref ? '' : ' || offMax(offView(p)) > mg'}) { textureStore(dst, id, vec4f(0.0)); return; }
  let here = extG(g);
  let o = 1.5 / vec3f(LD);
  var nb = here;
  for (var k = 0; k < 6; k++) { var dv = vec3f(0.0); dv[k / 2] = select(-1.0, 1.0, (k & 1) == 1); nb += extG(g + dv * o); }
  if ((nb.x + nb.y) * vox < 2e-3) { textureStore(dst, id, vec4f(0.0)); return; }
  let R = clamp(bodyAt(g.x).x * 1.1, 0.4, 12.0);
  let L = frame.sunDir.xyz; let sl = ldir(L);
  let V = normalize(p - frame.camPos.xyz);
  let M = mat3x3f(vec3f(1.0 / (dxAt(l.x) * f32(GD.x)), 0.0, 0.0) + vec3f(0.0, -0.5 / s.zw * slopeAt(g.x)), vec3f(0.0, 0.5 / s.z, 0.0), vec3f(0.0, 0.0, 0.5 / s.w));
  var st = max(vox * 0.7, 0.12); var t = 0.0; var tl = vec2f(0.0); var ta_ = 0.0;
  for (var i = 0; i < ${C.LSTEPS}; i++) { let es = extS(toG(l + sl * (t + 0.5 * st))) * st; tl.x += es.x; ta_ += es.y; t += st; st *= ${C.LGROW.toFixed(3)}; }
  let tb = marchG(g, M * -sl, vox * 1.7, 4, 1.9);
  let tv = marchG(g, M * ldir(V), max(vox * ${C.ref ? '0.6' : '0.8'}, 0.1), ${C.ref ? 8 : 6}, ${C.ref ? '1.5' : '1.65'});
  let ca = g + M * (ldir(V) * (0.3 * R));
  let hz = ldir(V).xz + vec2f(1e-4, 0.0);
  let fw = normalize(vec3f(hz.x, 0.0, hz.y)) * 0.6; let rt = vec3f(-fw.z, 0.0, fw.x); let up = vec3f(0.0, 0.8, 0.0);
  let cs = vox * 2.6;
  let tu = (marchG(ca, M * (up + rt), cs, 3, 2.0) + marchG(ca, M * (up - rt), cs, 3, 2.0) + marchG(ca, M * (up + fw), cs, 3, 2.0)) / 3.0;
  let td = (marchG(ca, M * (rt - up), cs, 3, 2.0) + marchG(ca, M * (-rt - up), cs, 3, 2.0) + marchG(ca, M * (fw - up), cs, 3, 2.0)) / 3.0;
  let q = 0.35 * R;
  let loc7 = here.x + here.y + ext1(g + M[0] * q) + ext1(g - M[0] * q) + ext1(g + M[1] * q) + ext1(g - M[1] * q) + ext1(g + M[2] * q) + ext1(g - M[2] * q);
  let tauLoc = loc7 / 7.0 * R;
  let med = here + nb * 0.05 + vec2f(1e-5, 0.0);
  let vis = sunAtt(p) * (0.5 * (sunVisVolume(p) + sunVisVolume(p + vec3f(0.0, 1.0, 0.0))));
  let F = field(p);
  let FA = ambientAvg(p); let FD = (fieldE(F, vec3f(0.0, 1.0, 0.0)) - fieldE(F, vec3f(0.0, -1.0, 0.0))) * 0.75;
  let LW = vec3f(0.2126, 0.7152, 0.0722);
  // keep the scene's light but pull part of its colour cast out of white steam
  let A0 = mix(FA, dot(FA, LW) * vec3f(0.88, 0.985, 1.18), ${K.neutral});
  let FD0 = mix(FD, vec3f(dot(FD, LW)), ${K.neutral});
  let sky = (A0 + FD0 * 0.6) * (${K.skyk} * ${K.amb});
  let gnd = max(A0 - abs(FD0) * 0.3, A0 * 0.5) * (${K.gnd} * ${K.amb});
  let r = scRay(dot(V, L), V.y);
  // With the sun behind the viewer, light that reaches a visible sample has mostly scattered in sideways, so depth
  // along the straight sun ray overstates the loss, above all on a long trail seen end-on. Saturate it softly there.
  let tau0 = (tl.x + tl.y) * ${K.soft};
  let capF = smoothstep(0.1, -0.5, dot(V, L));
  let cap_ = mix(60.0 * ${K.taucap}, ${K.taucap}, capF);
  let tau = min(tau0, cap_ * tau0 / (tau0 + cap_) * (1.0 + 0.25 * log(1.0 + tau0 / cap_)));
  let ev = scEval(r.pw, r.ps, r.l0w, r.l1w, r.l0s, r.l2, r.l3, r.h0, r.h1, r.h2, med.x, med.y, tau, tl.y * 0.4 * ${K.soft} * tau / max(tau0, 1e-4), tb * ${K.soft}, tu * ${K.soft}, td * ${K.soft}, tauLoc * ${K.soft}, tv);
  let ao = 1.0 / (1.0 + ${K.ao} * (nb.x + nb.y) / 7.0 * 0.15 * R);
  // looking toward the sun a deep opaque body turns into a silhouette; keep some multiply scattered light coming through
  let bl = smoothstep(0.1, 0.9, dot(V, L)) * ${K.back};
  let thru = max(ev.sun, bl * 0.16 * exp(-${K.contrast} * 0.5 * tau / (1.0 + 0.5 * tauLoc)) * (0.4 + 0.6 * med.x / (med.x + med.y)) * mix(0.5, 1.0, smoothstep(0.0, 3.0, tv)));
  let sh = exp(-${K.contrast} * tau / (1.0 + 0.5 * tauLoc));
  let gainS = mix(1.0, ${K.sun}, med.x / (med.x + med.y));
  // multiply scattered light that reaches every part of a dense white body
  let alb = med.x / (med.x + med.y);
  let deep = ${K.lift} * 0.1 * alb * (0.5 + 0.5 * smoothstep(0.0, 4.0, tauLoc)) * exp(-0.06 * tau) * mix(0.8, 2.1, bl) + 0.03 * alb * (1.0 - smoothstep(0.3, 1.5, flowAt(g.x).w));
  let j0 = gainS * (max(ev.sun * sh, thru) * 0.9 + deep); let j1 = ${K.knee} * pow(max(j0, 0.0) / ${K.knee}, ${K.gamma}) * (1.0 - 0.5 * (1.0 - alb)) + 0.5 * (1.0 - alb) * j0 * 0.8;
  // even out front-lit and back-lit views a little, then roll off the highlights
  let j2 = j1 * mix(0.6, 1.2, smoothstep(-0.6, 0.7, dot(V, L)) * ${K.back}) * mix(1.0, ${K.front}, capF);
  let j3 = j2 / sqrt(1.0 + j2 * j2 / 0.06);
  // medium-range directional form across each lobe
  let fq = max(0.45 * R, 2.0 * vox); let fd = ldir(normalize(L + vec3f(0.0, 0.5, 0.0))) * fq;
  let fa = ext1(toG(l + fd + ldir(V) * 0.1 * R)); let fb = ext1(toG(l - fd + ldir(V) * 0.1 * R));
  // broad side-to-side difference across the whole mass
  let bq = max(1.1 * R, 3.0 * vox); let bd_ = fd * (bq / fq);
  let ba = ext1(toG(l + bd_)) + ext1(toG(l + 0.6 * bd_)); let bb = ext1(toG(l - bd_)) + ext1(toG(l - 0.6 * bd_));
  let tw_ = smoothstep(0.05, 0.6, mixAt(g.x).x - 0.1) * 0.1;
  // views from the side and below, other than those from above or with the sun behind the viewer
  let wl = smoothstep(0.06, 0.16, V.y) * mix(1.0, (0.0000), smoothstep(0.2, 0.6, -dot(V, L))) * (1.0000) * (1.0 - 0.8 * saturate(1.0 - 2.0 * flowAt(g.x).x) * (1.0000)) ;
  let lf1 = clamp((fb - fa) * fq / (1.5 + 0.5 * (fa + fb) * fq) - mix(0.3, -0.15, capF), -1.3, 0.9);
  let form = exp(${K.form} * mix(1.0, 1.000, wl) * lf1 * select(1.0 - 0.7 * tw_, 1.0 - 0.3 * tw_, lf1 > 0.0) + (1.0 - 0.6 * tw_) * 0.3 * mix(1.0, 1.150, wl) * ${K.broad} * clamp(1.5 * (bb - ba) / (2.0 + ba + bb) * min(1.0, (ba + bb) * bq / 4.0) - mix(0.2, 0.0, capF), -1.0, 1.0));
  let sunC = mix(frame.sunE.rgb, dot(frame.sunE.rgb, LW) * mix(vec3f(0.9, 0.99, 1.15), mix(vec3f(1.0), mix(vec3f(1.14, 1.0, 0.84), vec3f(1.26, 1.0, 0.72), ${K.warm}), mix(1.0, (0.9000), wl)), smoothstep(0.09, 0.16, j2 * (0.75 + 0.25 * exp(-${K.contrast} * tau / (1.0 + 0.5 * tauLoc))) * clamp(form * form, 0.6, 1.4))), ${K.neutral});
  let js_ = form * j3; let hi_ = max(js_ - 0.08, 0.0); let jr_ = js_ - hi_ + hi_ / (1.0 + hi_ / ${K.roll3});
  let J = sunC * (3.14159 * vis * jr_ * mix(1.0, ao, 0.5) * (alb * 0.8 + 0.2)) + (sky * ev.sky + gnd * ev.gnd) * ao * mix(1.0, form, 0.5);
  // soot mixed through the first metres; scaled against the fully lit level so a thin, unshadowed jet shows it too
  var Jf = J * mix(1.0, (1.0500), tw_);
  // fill light in the shaded interior: the darker a sample, the more it gains
  if (wl > 0.001) {
    let yj = max(dot(Jf, LW) * max(frame.tm.y, 0.05), 0.02);
    let kn_ = (2.1000) * mix(1.15, 0.8, smoothstep(-0.7, 0.2, -dot(V, L))) * mix(1.0, 0.7, smoothstep(0.2, 0.6, -dot(V, L)));
    let yn = min(kn_ * pow(yj / kn_, (0.6400)), yj * (2.2000));
    Jf *= mix(1.0, max(yn / yj, 1.0), wl);
  }
  // Lighting. The first bounce dies along the direct beam and is thrown forward. Light scattered many times
  // falls off slowly in clean steam, grows with local thickness, and is absorbed where soot is mixed in.
  {
    let mu = dot(V, L);
    let cn = textureSampleLevel(dens, sLin, g, 0.0) + textureSampleLevel(dens, sLin, g + M * (ldir(V) * 0.3 * R), 0.0) + textureSampleLevel(dens, sLin, g + M * (sl * 0.3 * R), 0.0);
    let soot0 = saturate(cn.w / max(cn.x, 1e-4));
    let burst = saturate(mixAt(g.x).y); let soot_ = max(soot0 - 0.4 * burst, 0.0) * mix(1.0, 0.6, smoothstep(0.04, 0.14, V.y));
    let om = 1.0 - 0.8 * soot_;
    let fl_ = 1.0 - smoothstep(-0.3, 0.3, mu);
    let tl0 = min(tl.x, 40.0);
    let bk = smoothstep(0.1, 0.85, mu);
    let thickL = tauLoc + 0.6 * min(tv, 12.0);
    let gate = smoothstep(0.1, 2.5, thickL);
    let ph = min(0.75 * hg(0.65, mu) + 0.25 * hg(-0.3, mu), 4.0);
    // Against the sun, light comes through wherever the vapor is thin. The sun-facing side glows a little more and
    // the glow varies along the edge, so it does not draw an even outline.
    let hL = (l.y - s.x) / max(R, 0.8);
    let faceL = smoothstep(-0.8, 0.6, dot(normalize(vec3f(0.0, l.yz - s.xy) + vec3f(1e-3)), normalize(sl + vec3f(0.0, 0.5, 0.0))));
    let qL = p - windV() * pu.o.w; let brkL = smoothstep(-0.8, 0.8, 1.2 * mixAt(g.x).z + 0.6 * sin(qL.x * 0.9 + 1.7 * sin(qL.z * 0.7 + qL.y * 0.8)));
    let rim = mix(1.0, mix(0.4, 1.2, mix(smoothstep(-1.0, 0.6, hL), faceL, 0.5)) * mix(0.7, 1.3, brkL), saturate(${K.rimK}) * bk);
    let single = ${K.fwdK} * ph * exp(-0.6 * tl0) * om * rim;
    let diff_ = 1.0 / (1.0 + ${K.shad} * tl0);
    let absb = exp(-${K.absorb} * 0.25 * min(min(ta_, 1.2) + soot_ * min(tauLoc + 0.3, 2.5), 6.0) / (1.0 + 0.1 * tl0));
    // seen against the sun, thick steam passes less; seen with the sun behind, it returns more
    let dirM = mix(1.0 + 0.3 * gate, (0.6 + ${K.fillB}) / (1.0 + 0.2 * (tl0 + 0.5 * tv)), bk);
    let oldL = smoothstep(0.0, 0.7, mixAt(g.x).x); let tlK = mix(${K.tailL}, 1.0, bk); let paleL = ${K.paleT} * smoothstep(-0.2, 0.5, mixAt(g.x).x) * (1.0 - bk);
    let multi = diff_ * absb * dirM * mix(0.55 + 0.35 * paleL + ${K.dBright} * dAll(), 1.0, gate) * om * mix(1.0, tlK, oldL);
    let crown = clamp(dot(vec3f(0.0, (l.yz - s.xy) / max(R, 0.8)), normalize(sl * vec3f(0.6, 1.0, 0.6) + vec3f(0.0, 0.9, 0.0))), -1.0, 1.0);
    // front-lit steam: shaded undersides and cores
    let lowS = smoothstep(1.0, -0.5, (l.y - s.x) / max(R, 0.8));
    let coreSh = smoothstep(1.0, 6.0, tauLoc + 0.3 * min(tv, 10.0));
    let ff_ = smoothstep(0.45, 0.85, -mu); // sun straight behind the viewer
    let formN = pow(form, mix(${K.formK}, 0.9, bk)) * exp(${K.crownK} * mix(1.4, 0.5, bk) * (1.0 - 0.4 * ff_) * (crown - 0.2) * (0.6 + 0.4 * gate));
    // light that has bounced many times loses most of the sun's colour; the first bounce keeps all of it
    let sunW = mix(frame.sunE.rgb, vec3f(dot(frame.sunE.rgb, LW)), ${K.cool} * mix(1.0, 0.7, bk));
    let sunF = frame.sunE.rgb * vec3f(1.06, 0.98, 0.88);
    let occ = 1.0 / (1.0 + 0.35 * tu);
    let occD = 1.0 / (1.0 + 0.25 * td);
    let skyC = mix(FA, dot(FA, LW) * vec3f(0.82, 0.97, 1.28), 0.7);
    let up_ = smoothstep(-1.2, 1.0, (l.y - s.x) / max(R, 0.8));
    let amb_ = (skyC * 0.8 * occ * mix(mix(0.65, 0.85, bk), 1.1, up_) + mix(skyC, skyC * vec3f(1.1, 1.0, 0.85), 0.6) * 0.35 * occD) * ${K.litA} * om * mix(1.0, absb, 0.5);
    // warm light leaking through thin vapor seen against the sun
    let leak = ${K.glowB} * bk * exp(-0.35 * (tl0 + 0.5 * min(tv, 12.0))) * om * rim;
    // older backlit steam keeps its form: less of the glow that floods thin vapor
    let glowK = 1.0 - ${K.firmL} * bk * smoothstep(1.0, 3.0, flowAt(g.x).w) - ${K.tailG} * bk * oldL;
    let js = (sunW * multi + sunF * (single + leak) * glowK) * ${K.litS};
    // roll off the highlights so shading survives tone mapping
    let jy = dot(js, LW); let jh = js / (1.0 + jy / ${K.knee2}) * formN; let hy = dot(jh, LW);
    let jr = jh / sqrt(1.0 + hy * hy / mix(0.25, 0.13, fl_ * (1.0 - ff_))) * (1.0 + 0.4 * ff_);
    // Soot from a burst of firing greys the whole stretch; undersides and cores sit in shade. Applied after the
    // roll-off, which would otherwise flatten both in front light.
    let smoky = exp(-${K.sootS} * mix(1.0, 0.4, smoothstep(0.04, 0.14, V.y)) * smoothstep(0.02, 0.65, soot0) * mix(0.3, 1.0, 1.0 - smoothstep(-0.3, 0.3, mu)) * mix(1.0, 0.4, ff_));
    let farL = smoothstep(0.07, 0.16, distance(p, frame.camPos.xyz) * 2.0 / (720.0 * length(vec3f(frame.viewProj[0].y, frame.viewProj[1].y, frame.viewProj[2].y))));
    let shadeF = exp(-${K.farG} * (1.0 + ${K.dDeepS} * dFar() * smoothstep(-0.1, 0.3, mixAt(g.x).x)) * farL * smoothstep(0.8, -0.8, crown)) * exp(-fl_ * mix(1.0, 0.4, ff_) * (${K.frontS} * lowS + ${K.coreS} * coreSh * (0.3 + 0.7 * lowS)) * (0.7 + 0.3 * gate) * (1.0 - 0.3 * paleL)) * mix(1.0, clamp(form, 0.75, 1.3), 0.6 * fl_);
    let dSh = exp(-${K.nShade} * saturate(${K.dK}) * ff_ * mix(0.5, 1.0, pu.anchor.y) * (1.0 - 0.6 * pu.anchor.w) * (lowS * (0.4 + 0.6 * smoothstep(0.5, 3.0, tauLoc)) + 0.7 * saturate(-lf1)) * (1.0 - ${K.nPal} * saturate(dAt(g.x).w * 2.0)));
    let coolSh = mix(vec3f(1.0), vec3f(0.93, 0.99, 1.1), ${K.coolSh} * lowS * (1.0 - 0.5 * bk));
    // each head carries its own lit crown and shaded underside, with shade where heads meet
    var yF = 1.0;
    let yk = saturate(${K.dK}) * saturate(${K.yK}) * mix(1.0, 0.6, pu.anchor.w) * (1.0 - bk) * (1.0 - pu.dsp[0].z * (1.0 - smoothstep(1.5, 2.5, flowAt(g.x).w)));
    if (yk > 0.0) {
      let ffr = smoothstep(0.2, 0.8, -mu);
      let Lr = ldir(dRake(normalize(L + vec3f(0.0, 0.4, 0.0)), V, ${K.yRake} * ffr));
      let fm = dForm(l, g.x, Lr);
      yF = exp(yk * fm.z * mix(0.4, 1.0, fl_) * (${K.yFold} * (fm.x - 0.15) - ${K.yCrease} * fm.y * fm.y));
    }
    let Jn = coolSh * (jr * (3.14159 * vis) * mix(1.0, tlK, 0.5 * oldL) * shadeF + amb_ * mix(1.0, formN, 0.45) * mix(1.0, shadeF, 0.6)) * smoky * (1.0 + 0.45 * paleL) * dSh * yF;
    Jf = mix(Jf, Jn, 1.0 - saturate(1.0 - 2.0 * flowAt(g.x).x));
  }
  textureStore(dst, id, vec4f(min(Jf, vec3f(60.0)), 1.0));
}
fn slopeAt(u: f32) -> vec2f { let a = spineAt(u - 0.02); let b = spineAt(u + 0.02); return (b.xy - a.xy) / (fromU(u + 0.02) - fromU(u - 0.02)); }
`;

export const marchWGSL = (C) =>
  volumeWGSL(C) +
  /*wgsl*/ `
@group(1) @binding(1) var dens: texture_3d<f32>;
@group(1) @binding(2) var lit: texture_3d<f32>;
@group(1) @binding(3) var depthT: texture_depth_2d;
@group(1) @binding(4) var fineT: texture_3d<f32>;
@group(1) @binding(5) var lobeT: texture_3d<f32>;
@group(1) @binding(6) var kA: texture_2d<f32>;
@group(1) @binding(7) var kB: texture_2d<f32>;
fn lobeAt(m: vec3f, ri: f32, px: f32) -> vec4f {
  let sc = exp2(-ri); let q = m * sc + fract(ri * vec3f(0.731, 0.313, 0.537));
  let v = textureSampleLevel(lobeT, sRep, q, clamp(log2(px * sc * ${C.LN || 64}.0), 0.0, 3.0));
  return vec4f(v.x - 0.55, v.yzw * 2.0 - 1.0);
}
fn lobes(m0: vec3f, ri: f32, wr: f32, px: f32, fq: f32) -> vec4f {
  let m = m0 + (0.7 / fq) * sin(m0.yzx * fq + sin(m0.zxy * fq * 0.6) * 1.5);
  var lb = vec4f(0.0);
  if (wr < 1.0) { lb += (1.0 - wr) * lobeAt(m, ri, px); }
  if (wr > 0.0) { lb += wr * lobeAt(m, ri + 1.0, px); }
  // smaller curls riding on the larger billows
  let fine_ = lobeAt(m.zxy + 3.1, ri - 1.0, px) ;
  return lb + ${K.curlK} * vec4f(fine_.x, fine_.zwy);
}
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
struct MO { @location(0) c: vec4f, @location(1) z: vec4f };
fn box(ro: vec3f, iv: vec3f, lo: vec3f, hi: vec3f) -> vec2f { let a = (lo - ro) * iv; let b = (hi - ro) * iv; let n = min(a, b); let f = max(a, b); return vec2f(max(max(n.x, n.y), max(n.z, 0.0)), min(min(f.x, f.y), f.z)); }
${vaporWGSL()}
${flWGSL(K, NSPINE)}
@fragment fn fs(@builtin(position) fpos: vec4f) -> MO {
  var o: MO; o.c = vec4f(0.0); o.z = vec4f(0.0, 0.0, 0.0, 0.0);
  let uv = fpos.xy / pu.cnt.yz;
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let dd = textureLoad(depthT, min(vec2i(uv * frame.res.xy), vec2i(frame.res.xy) - 1), 0);
  let ro = frame.camPos.xyz;
  let wf = frame.invViewProj * vec4f(ndc, 0.5, 1.0); let rd = normalize(wf.xyz / wf.w - ro);
  var zs = 60000.0;
  if (dd > 0.0) { let wq = frame.invViewProj * vec4f(ndc, dd, 1.0); zs = min(distance(wq.xyz / wq.w, ro), 60000.0); }
  let vd = min(pu.info.w / max(dd, 1e-6), 60000.0); o.z = vec4f(0.0, 0.0, 0.0, vd);
  let lo = loc(ro); let ld = ldir(rd); let iv = 1.0 / select(ld, vec3f(1e-6), abs(ld) < vec3f(1e-6));
  // boxes follow each other along x, so one running end is enough to skip the gaps between them
  var t0 = 1e9; var t1 = 0.0; var first = 0;
  let back = iv.x < 0.0;
  for (var i = 0; i < ${NSEG}; i++) { let h = box(lo, iv, pu.seg[i * 2].xyz, pu.seg[i * 2 + 1].xyz); let hy = min(h.y, zs); if (hy > h.x) { if (h.x < t0) { t0 = h.x; first = i; } t1 = max(t1, hy); } }
  if (t1 <= t0) { return o; }
  var bi = first; var hb = box(lo, iv, pu.seg[bi * 2].xyz, pu.seg[bi * 2 + 1].xyz);
  let sd = ldir(frame.sunDir.xyz); let ld2 = normalize(frame.sunDir.xyz + vec3f(0.0, 0.4, 0.0));
  let yk = dYoung();
  let drift = (windV() + vec3f(0.05, 0.5, 0.08)) * pu.o.w;
  let jit = ign(fpos.xy);
  var T = 1.0; var acc = vec3f(0.0); var tw = 0.0; var ww = 0.0;
  var t = t0; var prevF = -1.0; var prevD = -1.5;
  let kS = pu.dsp[0].z;
  var ka = vec4f(0.0); var kb = vec4f(0.0); var kcov = 0.0;
  if (kS > 0.0) {
    let kd = vec2i(textureDimensions(kA));
    let kp_ = vec2i(fpos.xy);
    var ws = 0.0; var zmin = 1e9;
    for (var j = 0; j < 5; j++) {
      var O5 = array<vec2i, 5>(vec2i(0, 0), vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1));
      let q = clamp(kp_ + O5[j], vec2i(0), kd - 1);
      let b_ = textureLoad(kB, q, 0);
      let wj = select(0.5, 2.0, j == 0);
      if (b_.w > 0.5 && b_.x < zs) { ka += textureLoad(kA, q, 0) * wj; ws += wj; if (b_.x < zmin) { kb = b_; zmin = select(b_.x, -1.0, j == 0); } }
    }
    kcov = ws / 4.0; ka /= max(ws, 1e-3);
  }
  let ksh0 = ka.y * kcov;
  var krel = 0.0; var kbu = 0.0;
  if (ksh0 > 0.0 && pu.dsp[6].z > 0.0) { kbu = toU(loc(ro + rd * kb.x).x); krel = dRelAt(kbu); }
  let kw = ksh0 * (1.0 - krel);
  var knear = 1.0;
  if (kS > 0.0 && ksh0 <= 0.0 && ${K.kFrN} > 0.0) {
    // the loose fringe stays near the billows
    let kd = vec2i(textureDimensions(kA)); let rn = ${K.kFrR} * pu.cnt.z / 360.0;
    var hit = 0.0;
    for (var j = 0; j < 6; j++) {
      let an = jit * 6.2832 + f32(j) * 2.39996; let rr = rn * (0.3 + 0.14 * f32(j));
      hit += step(0.5, textureLoad(kB, clamp(vec2i(fpos.xy + vec2f(cos(an), sin(an)) * rr), vec2i(0), kd - 1), 0).w);
    }
    knear = mix(1.0, saturate(hit / 1.5), ${K.kFrN});
  }
  let pa = 2.0 / (pu.cnt.z * length(vec3f(frame.viewProj[0].y, frame.viewProj[1].y, frame.viewProj[2].y)));
  let minS = (t1 - t0) / (${C.STEPS}.0 * 1.6);
  let ax2 = ld.x * ld.x;
  for (var i = 0; i < ${C.STEPS}; i++) {
    if (t >= t1 || T < 0.02) { break; }
    if (t >= hb.y) {
      var found = false;
      for (var k = 0; k < ${NSEG}; k++) {
        bi += select(1, -1, back); if (bi < 0 || bi >= ${NSEG}) { break; }
        hb = box(lo, iv, pu.seg[bi * 2].xyz, pu.seg[bi * 2 + 1].xyz);
        if (hb.y > hb.x && hb.y > t) { t = max(t, hb.x); found = true; break; }
      }
      if (!found || t >= t1) { break; }
    }
    let l = lo + ld * t; let s = spineAt(toU(l.x));
    let vy = max(2.0 * min(s.z, s.w) / f32(GD.y), 0.06); let vx = max(dxAt(l.x), vy);
    let vs = inverseSqrt(ax2 / (vx * vx) + (1.0 - ax2) / (vy * vy));
    let nearJ = (1.0 - smoothstep(2.5, 5.0, length(l.xy))) * saturate(${K.jetK});
    var st = max(max(vs * pu.cnt.w * mix(1.0, 0.4, nearJ) * mix(1.0, mix(0.7, ${K.dStep}, dAll()), smoothstep(0.0, 0.4, mixAt(toU(l.x)).x) * (1.0 - ax2)), t * pa * 1.3), minS) * (1.0 + ${K.grow2} * (1.0 - T));
    if (kS > 0.0) {
      if (kw > 0.99) {
        // an opaque cauliflower surface hides what lies in front of it and is crossed in long steps
        let kr0 = max(kb.y, 0.3);
        if (t + st < kb.x) { t = min(kb.x - 0.25 * st, max(hb.y, t)); if (t >= hb.y) { continue; } }
        if (t + st > kb.x && t < kb.x + 2.0 * kr0) { st = max(st, kr0); }
      } else if (kw <= 0.0 && flowAt(toU(l.x)).w < ${K.kA0} * 0.8 * pu.dsp[1].z && dRelAt(toU(l.x)) < 0.05) {
        // outside the surface only a soft fringe is left
        st *= mix(1.0, 1.8, kS * (1.0 - dAll()));
      }
    }
    let tm = t + st * mix(0.5, jit, 0.75);
    t += st;
    let lm = lo + ld * tm; let um = toU(lm.x); let sm = spineAt(um);
    let g = vec3f(um, 0.5 + 0.5 * (lm.y - sm.x) / sm.z, 0.5 + 0.5 * (lm.z - sm.y) / sm.w);
    if (!inG(g)) { continue; }
    var e = textureSampleLevel(dens, sLin, g, 0.0);
    let kIn = kw > 0.0 && tm + 0.5 * st > kb.x && tm < kb.x + 3.0 * max(kb.y, 0.3);
    // in front of an opaque cauliflower surface the young volume is gone
    if (kw > 0.99 && tm + 0.5 * st <= kb.x) { continue; }
    if (kIn && e.x < 0.05) { e = vec4f(0.05, 0.05 * 4.0, 0.0, 0.0); }
    let sig = e.x;
    if (sig < 1e-3) { continue; }
    var li = textureSampleLevel(lit, sLin, g, 0.0);
    if (li.a <= 0.02) { if (!kIn) { continue; } li = textureSampleLevel(lit, sLin, toG(vec3f(lm.x, sm.x, sm.y)), 0.0); if (li.a <= 0.02) { continue; } }
    let dk = saturate(e.w / sig);
    var J = li.rgb / li.a;
    var sg2 = sig;
    let ns = e.z / max(sig, 1e-3);
    var kAge = 0.0; var kAg = 0.0;
    if (kS > 0.0) { let fk_ = flowAt(um); kAge = kS * saturate(2.0 * fk_.x) * (1.0 - smoothstep(${K.kA0} * 0.8 * pu.dsp[1].z, ${K.kA1} * 0.8 * pu.dsp[1].z, fk_.w)) * (1.0 - dAll() * smoothstep(-0.15, ${K.kEnd} * 0.6, dAt(um).w)); if (pu.dsp[6].z > 0.0) { kAge *= 1.0 - dRelAt(um); } kAg = fk_.w; }
    let kSkip = max(kAge * ${K.kOut}, kw * ${K.kFill}) > ${K.kSkip};
    if (!kSkip && ${K.lobeK} > 0.0 && T > 0.15 && ns > 0.1 && sig > mix(0.03, ${K.dSig}, dAll())) {
      let px = t * pa; let Rm = max(bodyAt(um).x, mix(0.6, 0.3, nearJ));
      // billow size wanders along the carried air, so neighbouring stretches differ in scale
      // lobes climb with the material they belong to
      let rise = vec3f(0.0, 5.0 * (1.0 - exp(-max(flowAt(um).w - 0.3, 0.0) / 2.0)) + 3.0 * (1.0 - exp(-max(flowAt(um).w - 1.5, 0.0) / 8.0)), 0.0);
      let chn = ${K.churn} * 0.3 * smoothstep(0.0, 2.8, flowAt(um).w);
      let pm = ro + rd * tm - drift - rise + chn * sin((ro + rd * tm - drift).yzx * 1.3);
      let vr = (textureSampleLevel(fineT, sRep, pm / 23.0, 2.0).w - 0.5) * 3.46;
      let tl0 = max(mix(Rm, fixedR(um), smoothstep(1.2, 2.8, flowAt(um).w)) * ${K.lobeT} * exp2(0.8 * clamp(vr, -1.2, 1.2)), px * mix(40.0, ${K.dLobe}, dFar()));
      let fl = log2(tl0); let ri = floor(fl); let wr = smoothstep(0.4, 0.6, fl - ri);
      let fq_ = 5.0 / exp2(ri + step(0.5, wr));
      let k_ = saturate(ns * 1.6);
      let ref_ = ${K.tauY} / (1.6 * max(Rm, 0.7));
      let depth_ = e.y / sig - 4.0;
      let lp = max(px * 1.2, st * 0.25);
      var th = tm; var lb = lobes(pm, ri, wr, lp, fq_);
      // up close, fine turbulence breaks up the hard round lobes
      let closeK = ${K.nearS} * smoothstep(40.0, 110.0, Rm / (px * pu.cnt.z / 720.0));
      var fz2 = vec2f(0.0);
      if (closeK > 0.02) { let fs_ = exp2(ri) * 0.8; fz2 = ((textureSampleLevel(fineT, sRep, pm.yzx / fs_, max(log2(lp / fs_ * 128.0), 0.0)).xy - 0.5) * 3.46) * closeK; }
      let lcv = ${K.lobeC} * (1.0 - 0.3 * closeK); let fzo = 0.35 * fz2.x + 0.2 * fz2.y;
      var f_ = depth_ + lcv * lb.x + fzo;
      let eA = dEdge() * smoothstep(${K.eA0}, ${K.eA1}, flowAt(um).w);
      var eW = vec4f(0.0); var eO = 0.0;
      if (eA > 0.01) {
        // broad, rounded loosening; the scalloped outline stays clean
        let ce = along(pm); let te = max(exp2(ri) * 1.6, 5.0);
        eW = (textureSampleLevel(fineT, sRep, vec3f(ce.x * 0.85 + 0.15 * ce.y, ce.y, ce.z) / te + 0.29, max(log2(max(lp, st * 0.5) / te * 128.0), 1.5)) - 0.5) * 3.46;
        eO = ${K.eRag} * eA * (0.8 * eW.x + 0.6 * eW.w);
        f_ += eO;
      }
      if (f_ > 0.0 && T > 0.6 && nearJ < 0.5) {
        // walk back to the surface so the shading sits on it
        var ta = tm - st; var fa = prevF; var tb_ = tm; var fb_ = f_;
        for (var b = 0; b < 2; b++) {
          let tc = mix(ta, tb_, clamp(-fa / max(fb_ - fa, 1e-3), 0.15, 0.85));
          let lc = lobes(ro + rd * tc - drift - rise + chn * sin((ro + rd * tc - drift).yzx * 1.3), ri, wr, lp, fq_);
          let fc_ = mix(prevD, depth_, (tc - (tm - st)) / st) + lcv * lc.x + fzo + eO;
          if (fc_ > 0.0) { tb_ = tc; fb_ = fc_; lb = lc; } else { ta = tc; fa = fc_; }
        }
        th = tb_;
      }
      prevF = min(f_, -0.05); prevD = depth_;
      let young = 1.0 - smoothstep(1.2, 2.4 + 1.2 * fullAt(um), flowAt(um).w); let firmY = max(young, ${K.firm} * (1.0 - smoothstep(-0.2, 0.5, mixAt(um).x)) * (1.0 - 0.6 * smoothstep(0.2, 0.6, -dot(rd, frame.sunDir.xyz))));
      let cv = smoothstep(mix(-0.2, -0.12, firmY) - 0.3 * closeK, mix(0.3, 0.18, firmY) + 0.4 * closeK, f_);
      let thinK = exp(-${K.thinS} * (1.8 - 0.8 * saturate(fullAt(um))) * mixAt(um).w * smoothstep(${K.sagA} - 0.4 + 1.4 * fullAt(um), ${K.sagA} + 0.8 + 1.8 * fullAt(um), flowAt(um).w));
      // the outer skin and the older, opening part of the body stay translucent
      let ag_ = flowAt(um).w;
      let ax_ = smoothstep(0.15, 0.7, abs(dot(ldir(rd), vec3f(1.0, 0.0, 0.0)))) * smoothstep(1.0, 2.2, ag_);
      let fkm = saturate(fullAt(um));
      let skin0 = mix(1.0, mix(mix(0.5, 0.6, fkm), 1.0, smoothstep(0.0, 1.4, f_)) * mix(1.0, mix(0.6, 0.85, fkm), smoothstep(-${K.holdD} - 0.25 * (1.0 - fkm), 0.1, mixAt(um).x)), smoothstep(1.1, 2.3, ag_)) * exp(-0.8 * (1.0 - 0.7 * ${K.firm}) * ax_) * exp(0.5 * (1.0 - 0.6 * ${K.firm}) * min(clamp(vr, -1.2, 1.0), 0.3) * smoothstep(1.1, 2.2, ag_)) * (1.0 + ${K.youngD} * firmY);
      let skin_ = skin0 * (1.0 + 0.6 * ${K.firm} * (firmY - young));
      // in full bodies the carved density follows the dilution of the grid, so it does not build up as the body widens
      let dilm = mix(1.0, pow(min(1.0, 0.9 * fixedR(um) / max(Rm, 0.3)), 1.2) * mix(1.0, 0.9, smoothstep(1.5, 5.0, ag_)), fkm);
      // while drying the carved density follows the grid down, so it only falls
      let dm = saturate(mixAt(um).x); let fl0 = mix(1.0, 0.0, smoothstep(0.0, ${K.keepD}, dm));
      var carved = min(max(sig, 0.6 * ref_ * thinK * fl0), 4.0 * sig) * cv * 1.9 * skin_ * dilm + mix(0.05, 0.04, young) * ref_ * thinK * dilm * fl0 * smoothstep(-1.3, 0.0, f_);
      // in dispersing steam the carved density follows the grid down
      let dMm = dAt(um).w; let dFm = dAll() * smoothstep(-0.12, 0.1, dMm);
      if (dFm > 0.0) { carved = mix(carved, sig * mix(cv, smoothstep(-0.6, 0.6, f_), saturate(dMm * mix(${K.dCrisp}, 2.0, pu.anchor.w))) * mix(${K.nGain}, 1.4, pu.anchor.w), dFm); }
      if (eA > 0.01) {
        let sk = mix(1.0, mix(0.25, 1.0, smoothstep(-0.1, 1.6, f_)), ${K.eSkin} * eA);
        let vn = clamp(0.8 * eW.w + 0.4 * eW.x - 0.9 * dAt(um).x, -1.6, 1.6);
        let fallE = exp(-${K.eThin} * eA * eA * exp(${K.eVar} * vn) * (1.0 - dFm));
        let frayE = ${K.eFray} * eA * ref_ * dilm * smoothstep(-1.5, 0.0, f_) * smoothstep(-0.5, 1.2, eW.w + 0.5 * eW.x) * (1.0 - cv) * (1.0 - dFm);
        carved = carved * sk * fallE + frayE * fallE;
      }
      sg2 = mix(sig, carved, k_);
      let face = dot(lb.yzw, ld2);
      let sh_ = ${K.lobeS} * (1.0 + 0.4 * ${K.firm} * smoothstep(1.0, 3.0, ag_)) * (1.1 * face * (1.0 - 0.2 * closeK) + 0.7 * lb.x + 0.25 * fz2.x + 0.05);
      let lg = ${K.lobeG} * mix(1.5, 1.25, smoothstep(-0.1, 0.5, dot(rd, frame.sunDir.xyz))) * (1.0 + 0.25 * firmY) * (1.0 + 0.35 * ${K.firm} * smoothstep(1.0, 3.0, ag_));
      let ls_ = lg * tanh(sh_ * k_ / ${K.lobeG});
      let lsh = select(ls_ * (1.0 - ${K.gentle} * (1.0 - smoothstep(1.0, 3.0, ag_))), ls_, ls_ > 0.0);
      J *= exp(lsh * mix(1.0, ${K.kOld}, kw));
    }
    if (${K.jetK} > 0.0 && lm.x < 6.0 && lm.y < 6.0 && lm.y > -0.8 && T > 0.1 && kAge * ${K.kOut} < 0.99) {
      let ja = jetAt(lm); let jw = saturate(${K.jetK}) * (1.0 - smoothstep(mix(0.14, ${K.yJet0}, yk), mix(0.36, ${K.yJet1}, yk), ja.y)) * saturate(ns * 1.3);
      if (jw > 0.0) {
        let jb = jetBillows(lm, ja.y);
        let jm = wdir(lm - vec3f(1.0, 4.0, 0.0) * pu.o.w);
        let fl = lobeAt(jm, 0.3, max(t * pa, 0.02));
        let fz = (textureSampleLevel(fineT, sRep, jm / 2.5, max(log2(t * pa / 2.5 * 128.0), 0.0)) - 0.5) * 3.46;
        let fj = jb.x + 1.2 * fl.x + 0.12 * fz.x;
        let cvj = smoothstep(-0.2, 0.3, fj) + 0.06 * smoothstep(-0.6, 0.0, fj + 0.2 * fz.y);
        let nj = normalize(wdir(jb.yzw) * 0.7 + 1.0 * fl.yzw);
        let shj = ${K.lobeS} * (1.1 * dot(nj, ld2) + 0.8 * fl.x - 0.15);
        let keepB = sg2 * smoothstep(mix(0.08, 0.05, yk), mix(0.3, 0.2, yk), ja.y);
        sg2 = mix(sg2, max(sig * cvj * 4.0, keepB), jw);
        J = mix(J, li.rgb / li.a * exp(1.0 * ${K.lobeG} * tanh(shj / ${K.lobeG})), jw * (1.0 - 0.5 * smoothstep(0.15, 0.36, ja.y)));
      }
    }
    // soft structure and shading in dispersing steam
    let dWm = dAll() * (1.0 - smoothstep(0.1, 0.6, ns));
    if (dWm > 0.01 && T > 0.15) {
      let ag3 = flowAt(um).w; let px3 = t * pa;
      let cw3 = dChart(ro + rd * tm, ag3);
      let tl3 = 13.0;
      let q3 = vec3f(cw3.x * 0.5 + 0.15 * cw3.y, cw3.y * 1.2, cw3.z) / tl3;
      let wv3 = (textureSampleLevel(fineT, sRep, q3, max(log2(max(px3 * 1.5, st * 0.8) / tl3 * 128.0), 0.0)) - 0.5) * 3.46;
      let wk3 = mix(${K.nWisp}, ${K.dWisp}, pu.anchor.w) * dWm;
      sg2 *= exp(wk3 * clamp(0.7 * wv3.y + 0.6 * wv3.x + 0.3 * wv3.z, -1.6, 1.6) - 0.35 * wk3 * wk3);
      let rt3 = min(floor(log2(max(fixedR(um) * ${K.lobeT}, px3 * 40.0)) + 0.5), 4.0);
      let lt3 = lobeAt(ro + rd * tm - drift, rt3, max(px3 * 1.5, st * 0.5));
      J *= exp(${K.dShade} * dWm * tanh(1.1 * dot(lt3.yzw, ld2) + 0.7 * lt3.x + 0.3 * wv3.x));
    } else
    // fine torn structure in the translucent remnants
    if (${K.wispF} > 0.0 && ns < 0.5 && T > 0.2 && !kSkip) {
      let Rm = max(bodyAt(um).x, 1.0);
      let wv = (textureSampleLevel(fineT, sRep, along(ro + rd * tm - drift) * vec3f(0.6, 1.2, 1.0) / 12.0, max(log2(max(t * pa * 2.0, st * 1.2) / 12.0 * 128.0), 0.0)) - 0.5) * 3.46;
      let wk = ${K.wispF} * (1.0 - smoothstep(0.1, 0.5, ns));
      sg2 *= exp(wk * clamp(0.8 * wv.y + 0.5 * wv.x, -1.5, 1.5) - 0.4 * wk * wk);
      // soft billow shading that stays with the remnants as they thin
      if (${K.tailSh} > 0.0) {
        let rt_ = floor(log2(max(fixedR(um) * ${K.lobeT}, t * pa * 40.0)) + 0.5);
        let lt_ = lobeAt(ro + rd * tm - drift, rt_, max(t * pa * 1.5, st * 0.5));
        J *= exp(${K.tailSh} * (1.0 - smoothstep(0.1, 0.5, ns)) * tanh(1.2 * dot(lt_.yzw, ld2) + 0.8 * lt_.x));
      }
    }
    // gentle fill in the deepest shade
    {
      let yg = max(dot(J, vec3f(0.2126, 0.7152, 0.0722)) * max(frame.tm.y, 0.05), 0.02);
      J *= mix(1.0, clamp(pow(0.8 / yg, 1.5 * ${K.gentle}), 1.0, 1.0 + 1.5 * ${K.gentle}), smoothstep(-0.5, 0.1, dot(rd, frame.sunDir.xyz)));
    }
    // Smoke dilutes smoothly with age from the lip downstream (after wisp c-006).
    if (${K.smk} > 0.0) {
      let fa_ = flowAt(um);
      let ag2 = max(fa_.w, 0.0);
      let kc = ${K.smk} * (${K.smkF} + (1.0 - ${K.smkF}) * exp(-max(ag2 - 0.2, 0.0) / ${K.smkT})) * saturate(2.0 * fa_.x) * (1.0 - 0.5 * saturate(mixAt(um).x));
      let yk = max(dot(J, vec3f(0.2126, 0.7152, 0.0722)) * max(frame.tm.y, 0.05), 0.01);
      let g3 = ${K.nGrey} * saturate(${K.dK}) * pu.anchor.y * (1.0 - 0.5 * pu.anchor.w) * saturate(2.0 * fa_.x) * (0.6 + 1.6 * mixAt(um).y + 0.5 * saturate(mixAt(um).w)) * smoothstep(0.2, 1.0, ag2) * (1.0 - 0.5 * saturate(mixAt(um).x));
      J *= 1.0 - g3 * mix(0.5, 1.0, smoothstep(0.2, 1.4, yk));
      J *= 1.0 - kc * mix(0.3, 1.0, smoothstep(0.2, 1.4, yk)) * mix(1.0, 0.6, smoothstep(0.4, 0.8, -dot(rd, frame.sunDir.xyz)));
    }
    J *= mix(vec3f(1.0), vec3f(1.01, 1.0, 0.99), saturate(dk * 6.0));
    let rw = smoothstep(0.06, 0.16, rd.y);
    // deep inside dense steam, and wherever steam has matured, the broader light volume carries the form
    let inner_ = mix(0.7, 1.0, smoothstep(0.2, 0.7, ns));
    if (${K.relief} > 0.0 && T > 0.3 && sig > 0.15 && kw < 0.9 && kAge < 0.9) {
      // short-range shading at full grid resolution, on top of the coarser light volume
      let gs = vec3f(sd.x / vx / f32(GD.x), 0.5 * sd.y / sm.z, 0.5 * sd.z / sm.w);
      let rs = vy * 3.0;
      var top_ = 0.0; var low_ = 0.0;
      if (rw < 1.0) {
        let n1 = vec2f(textureSampleLevel(dens, sLin, g + gs * rs, 0.0).x, 0.0);
        top_ = clamp((n1.x + n1.y - sig) * rs, -0.35, 1.100) * 1.000 * inner_;
      }
      if (rw > 0.0) {
        // two spread taps, normalised by density, to avoid the stepping of a single one
        let n2r = vec2f(textureSampleLevel(dens, sLin, g + gs * rs * 3.000, 0.0).x + textureSampleLevel(dens, sLin, g + gs * rs * 1.500, 0.0).x, 0.0);
        let sa = 0.5 * (n2r.x + n2r.y);
        let dn = clamp(2.2 * (sa - sig) / (sa + sig + 1.5), -1.0, 1.4);
        let lift_ = 1.0 - smoothstep(0.2, 0.6, -dot(rd, frame.sunDir.xyz));
        low_ = clamp(dn * 2.800 * inner_, -0.45, 1.200) - 0.150 * lift_;
      }
      J *= exp(-${K.relief} * mix(top_, low_, rw));
    }
    if (kS > 0.0) {
      // inside the cauliflower surface the steam is dense; outside it the young volume gives way
      let kr = max(kb.y, 0.3);
      var outside = sg2 * (1.0 - ${K.kOut} * kAge);
      let dpt = e.y / sig - 4.0;
      if (kAge > 0.0 && kw < 0.99 && ${K.kFr} > 0.0 && dpt > -2.6) {
        // a loose, uneven fringe around the lobes that grows as the body ages
        let Rf_ = max(bodyAt(um).x, 0.5);
        let fq2 = along(ro + rd * tm - drift);
        let fn_ = (textureSampleLevel(fineT, sRep, vec3f(fq2.x * 0.6 + 0.2 * fq2.y, fq2.y, fq2.z) / 6.0, max(log2(max(t * pa, st * 0.5) / 6.0 * 128.0), 0.5)) - 0.5) * 3.46;
        let fr_ = ${K.kFr} * mix(1.0, 0.6, pu.anchor.y) * mix(1.0, 0.5, smoothstep(0.2, 0.8, -dot(rd, frame.sunDir.xyz))) * (0.25 * (1.0 - pu.anchor.y) + 0.75 * smoothstep(0.2, ${K.kFrA}, kAg) + 0.25 * pu.anchor.y * smoothstep(0.6, 1.6, kAg)) * smoothstep(-1.0, 1.0, dpt + 0.8 * fn_.x + 0.5 * fn_.w) / Rf_;
        // deep inside the body a core stays, so no gap opens between clusters
        let core_ = ${K.kCore} * smoothstep(0.6, 2.2, dpt + 0.5 * fn_.x) * smoothstep(0.3, 1.0, kAg) / Rf_;
        outside += min(sig, fr_ * knear + core_) * kAge;
      }
      if (kw > 0.0) {
        let inn = saturate((tm + 0.5 * st - kb.x) / st);
        let body_ = max(sg2, ${K.kDens} / kr * mix(0.3, 1.0, smoothstep(0.0, ${K.kSoft} * 2.0, ka.z)));
        let hold_ = 1.0 - smoothstep(2.0, 4.0, (tm - kb.x) / kr);
        sg2 = mix(outside, mix(sg2, body_ * inn, ${K.kFill} * hold_), kw);
      } else { sg2 = outside; }
    }
    let a = 1.0 - exp(-sg2 * st);
    flStep(T * a, J, li.rgb / li.a);
    acc += T * a * J; tw += T * a * tm; ww += T * a; T *= 1.0 - a;
  }
  var al = 1.0 - T;
  let vw = vwAt(ro, rd, lo, ld, zs, pa, al);
  let vwA = 1.0 - exp(-vw.fr);
  if (vwA > 0.002) { let wgt = vwA * (1.0 - al) + 1e-4; acc += vw.col * wgt; tw += wgt * vw.tr; ww += wgt; }
  if (ww > 1e-5) {
    let z = tw / ww; let p = ro + rd * z;
    let fg = fogInt(ro, rd, z, 2, 0.5);
    let src = acc / ww;
    var col = finite3(${C.fogA ? 'fogApply(src, fg, ro, rd, z)' : '(src * fg.a + fg.rgb)'});
    // roll off the brightest highlights so shading survives tone mapping
    let ym = dot(col, vec3f(0.2126, 0.7152, 0.0722)) * max(frame.tm.y, 0.05);
    let hkF = ${K.hk2} * mix(1.4, 0.75, smoothstep(0.07, 0.16, z * pa * pu.cnt.z / 720.0));
    if (ym > hkF) { col *= (hkF + (ym - hkF) / (1.0 + (ym - hkF) / 1.5)) / ym; }
    var kKeep = 1.0;
    var ks0 = ksh0;
    if (krel > 0.0) { ks0 *= mix(1.0, (1.0 - smoothstep(pu.dsp[5].z - 0.2, pu.dsp[5].z + pu.dsp[7].z, flowAt(kbu).w)) * smoothstep(0.3, 0.85, al), krel); }
    let kcp = ${K.kCap} * (1.0 + 0.25 * dFront());
    // released steam outside the billows takes the same tone as that inside
    var kout = 0.0;
    if (dFront() > 0.0) { kout = dRelAt(toU(loc(p).x)) * (1.0 - ks0 * ${K.kShade}); }
    if (kout > 0.0) {
      let yc = max(dot(col, vec3f(0.2126, 0.7152, 0.0722)) * max(frame.tm.y, 0.05), 0.05);
      var yn = min(${K.kPiv} * pow(yc / ${K.kPiv}, ${K.kConF}), yc * 3.0);
      if (yn > ${K.kKnee}) { yn = ${K.kKnee} + (yn - ${K.kKnee}) / (1.0 + (yn - ${K.kKnee}) / ${K.kKnee}); }
      var yo = ${K.kExpF} * ${K.kRelX} * ${K.kRelO} * yn;
      if (yo > kcp) { yo = kcp + (yo - kcp) / (1.0 + (yo - kcp) / kcp); }
      col *= mix(1.0, yo / yc, kout);
    }
    if (ksh0 > 0.0) {
      let yc = max(dot(col, vec3f(0.2126, 0.7152, 0.0722)) * max(frame.tm.y, 0.05), 0.05);
      let kfr = smoothstep(0.2, 0.8, -dot(rd, frame.sunDir.xyz));
      var yn = min(${K.kPiv} * pow(yc / ${K.kPiv}, mix(${K.kCon}, ${K.kConF}, kfr)), yc * 3.0);
      if (yn > ${K.kKnee}) { yn = ${K.kKnee} + (yn - ${K.kKnee}) / (1.0 + (yn - ${K.kKnee}) / ${K.kKnee}); }
      // occlusion and cast shade between neighbouring lobes, read from the surface buffer
      var ksh = ka.x;
      if (kb.w > 0.5) {
        let kd = vec2i(textureDimensions(kA)); let kp_ = vec2f(fpos.xy);
        let rpx = clamp(kb.z * 0.35 * ${K.kAOr} * (1.0 + 0.8 * ${K.kMidG} * pu.anchor.y) / (kb.x * pa), 2.0, 40.0);
        let key = normalize(frame.sunDir.xyz * ${K.kSun} + vec3f(0.0, ${K.kUp}, 0.0) - rd * ${K.kKey});
        let hp = ro + rd * kb.x;
        let c0_ = frame.viewProj * vec4f(hp, 1.0); let c1_ = frame.viewProj * vec4f(hp + key * kb.z * 0.5, 1.0);
        let sdir = (c1_.xy / c1_.w - c0_.xy / c0_.w) * vec2f(0.5, -0.5) * vec2f(kd);
        let dz = length(hp + key * kb.z * 0.5 - ro) - kb.x;
        var ao = 0.0; var cs = 0.0;
        let rot_ = jit * 6.2832;
        for (var j = 0; j < 6; j++) {
          let an = rot_ + f32(j) * 2.39996; let rr = rpx * (0.4 + 0.25 * f32(j));
          let q = clamp(vec2i(kp_ + vec2f(cos(an), sin(an)) * rr), vec2i(0), kd - 1);
          let b_ = textureLoad(kB, q, 0);
          let dd_ = select(-1.0, (kb.x - b_.x) / (rr * kb.x * pa), b_.w > 0.5);
          ao += clamp(dd_, -1.0, 1.5) * (1.0 - smoothstep(3.0, 8.0, dd_)) / 6.0;
          if (j < 4) {
            let fr2 = 0.3 + 0.35 * f32(j);
            let q2 = clamp(vec2i(kp_ + sdir * fr2), vec2i(0), kd - 1);
            let b2 = textureLoad(kB, q2, 0);
            let d2 = (kb.x + dz * fr2 - b2.x) / kb.z;
            cs += select(0.0, smoothstep(0.02, 0.3, d2) * (1.0 - smoothstep(1.5, 3.0, d2)), b2.w > 0.5) / 4.0;
          }
        }
        let kml = ka.w;
        ksh += (-${K.kAO} * ao - ${K.kSh2} * (cs - 0.25)) * (1.0 - 0.7 * kml * ${K.kMeltS}) * (1.0 - 0.2 * ${K.kMidG} * pu.anchor.y);
        let cq = along(hp - drift);
        let nz2 = (textureSampleLevel(fineT, sRep, vec3f(cq.x * 0.5 + 0.3 * cq.y, cq.y * 1.2, cq.z) / 4.0 + 0.61, 0.5) - 0.5) * 3.46;
        if (kml > 0.02) {
          // ageing billows blur into one another
          let br = clamp(kb.z * 0.3 * kml / (kb.x * pa), 1.0, 30.0);
          var bs = ka.x; var bw = 1.0;
          for (var j = 0; j < 4; j++) {
            let an = rot_ + f32(j) * 2.39996; let rr = br * (0.45 + 0.18 * f32(j));
            let a_ = textureLoad(kA, clamp(vec2i(kp_ + vec2f(cos(an), sin(an)) * rr), vec2i(0), kd - 1), 0);
            bs += a_.x * a_.y; bw += a_.y;
          }
          ksh += (bs / bw - ka.x) * saturate(kml * 1.3 * ${K.kBlur}) + ${K.kFib} * kml * (0.6 * nz2.x + 0.4 * nz2.w);
        }
        // feathered outer outline
        let kfe = ${K.kFeath} * (0.5 + 0.5 * kml) * smoothstep(0.3, 1.2, flowAt(toU(loc(hp).x)).w) * (1.0 - krel);
        if (kfe > 0.01) {
          let fr_ = clamp(kb.z * ${K.kFeathR} * (0.6 + 0.8 * kml) / (kb.x * pa), 2.0, 40.0);
          var open_ = 0.0;
          for (var j = 0; j < 6; j++) {
            let an = rot_ + 1.0 + f32(j) * 2.39996; let rr = fr_ * (0.4 + 0.12 * f32(j));
            open_ += select(1.0, 0.0, textureLoad(kB, clamp(vec2i(kp_ + vec2f(cos(an), sin(an)) * rr), vec2i(0), kd - 1), 0).w > 0.5) / 6.0;
          }
          let fe_ = saturate(open_ * 1.8 + 0.3 * nz2.x * smoothstep(0.0, 0.3, open_));
          kKeep = exp(-2.0 * kfe * fe_ * fe_);
        }
        // broad form across the whole section: lit above, shaded below
        let hl = loc(hp); let hu = toU(hl.x); let hs = spineAt(hu);
        let hv = (hl.yz - hs.xy) / max(bodyAt(hu).x, 0.5);
        ksh += (${K.kForm} + 0.2 * ${K.kMidG} * pu.anchor.y) * clamp(dot(normalize(vec3f(0.0, hv) + vec3f(1e-3)), normalize(ldir(key) + vec3f(0.0, 0.6, 0.0))) * min(length(hv) * 1.5, 1.0), -1.0, 1.0);
      }
      let kmx = ${K.kMax} * (1.0 + 0.2 * dFront());
      var fe = kmx * tanh(mix(${K.kGain}, ${K.kGainF}, kfr) * (1.0 - ${K.kMeltG} * ka.w) * ksh / kmx);
      fe *= 1.0 + ${K.kDark} * (1.0 - kfr) * saturate(-fe * 3.0);
      flLobe(fe, ks0 * ${K.kShade});
      let ks_ = ks0 * ${K.kShade};
      var yo = mix(${K.kExp}, mix(${K.kExpF} * mix(1.0, ${K.kRelX}, krel), ${K.kExpM}, pu.anchor.y), kfr) * yn * exp(fe);
      if (yo > kcp) { yo = kcp + (yo - kcp) / (1.0 + (yo - kcp) / kcp); }
      col *= mix(1.0, yo / yc, ks_);
      col *= mix(vec3f(1.0), vec3f(0.95, 0.99, 1.06), saturate(-fe * 2.0) * ks_);
    }
    if (kS > 0.0) {
      // ageing steam thins unevenly, in fibres drawn out along the trail
      let ku = toU(loc(p).x);
      let kth = ${K.kThin} * pu.dsp[2].z * smoothstep(pu.dsp[4].z + 0.2, pu.dsp[5].z + 0.3, flowAt(ku).w);
      if (kth > 0.005) {
        let cq = along(p - drift);
        let n1 = (textureSampleLevel(fineT, sRep, vec3f(cq.x * 0.55 + 0.2 * cq.y, cq.y, cq.z * 0.6) / 14.0 + 0.13, 1.0) - 0.5) * 3.46;
        let n2 = (textureSampleLevel(fineT, sRep, vec3f(cq.x * 0.35 + 0.3 * cq.y + 0.5 * n1.w, cq.y * 1.3, cq.z * 0.6) / 6.0 + 0.61, 0.5) - 0.5) * 3.46;
        let fib = clamp(0.8 * n1.x + 0.5 * n2.x + 0.4 * n2.w - 0.7 * dAt(ku).x, -1.8, 1.8);
        kKeep *= exp(-kth * exp(${K.kThinV} * fib));
      }
      if (kKeep < 0.999) { al = min(al, 1.0 - exp(log(max(1.0 - al, 0.03)) * kKeep)); }
    }
    if (vw.on > 0.0) {
      let tau0 = -log(max(1.0 - al, 0.08));
      let a0_ = mix(al, min(al, 1.0 - exp(-tau0 * vw.keep)), smoothstep(0.0, 0.5, -log(vw.keep)));
      let a1 = 1.0 - (1.0 - a0_) * exp(-vw.add * smoothstep(0.3, 1.5, tau0));
      al = a1 + (1.0 - a1) * vwA;
      col *= exp(vw.shade);
    }
    col = flComp(col, al, ro, rd, z, pa, fpos.xy, ka, kb, ks0, src, ww);
    col *= ftGain(toU(loc(p).x));
    o.c = vec4f(col * al, al);
    let fc = flowAt(toU(loc(p).x));
    let vel = windV() + vec3f(0.0, 1.6 / sqrt(fc.w + 0.15), 0.0);
    let mv = motion(p, p - vel * (frameTime() - framePrevTime()));
    let cz = clamp((frame.viewProj * vec4f(p, 1.0)).w, 0.25, 20000.0);
    o.z = vec4f(mv, 1.0 / cz, vd);
  }
  return o;
}
`;

export const compWGSL = /*wgsl*/ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var zt: texture_2d<f32>;
@group(0) @binding(2) var depthT: texture_depth_2d;
@group(0) @binding(3) var<uniform> cu: array<vec4f, 6>; // near, unused ; inv size
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
fn gather(fc: vec2f) -> vec4f {
  let dim = vec2f(textureDimensions(src)); let p = fc * cu[1].zw * dim - 0.5;
  let d = textureLoad(depthT, vec2i(fc), 0); let z = min(cu[0].x / max(d, 1e-6), 60000.0);
  let mx = vec2i(dim) - 1; let c0 = floor(p + 0.5);
  var acc = vec4f(0.0); var ws = 0.0;
  for (var k = 0; k < 9; k++) {
    let o = vec2f(f32(k % 3 - 1), f32(k / 3 - 1)); let c = clamp(vec2i(c0 + o), vec2i(0), mx); let dc = c0 + o - p;
    let zs = textureLoad(zt, c, 0).w;
    let w = (exp(-dot(dc, dc) * cu[0].z) + 1e-3) * (0.003 + exp(-abs(zs - z) / max(z, 1.0) * 25.0));
    acc += textureLoad(src, c, 0) * w; ws += w;
  }
  return acc / max(ws, 1e-8);
}
${wlCompWGSL}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f { let c = wlSoft(fc.xy, gather(fc.xy)); return vec4f(c.rgb, saturate(c.a)); }
@fragment fn fv(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let c = vec2i(fc.xy * cu[1].zw * vec2f(textureDimensions(src)));
  let a = textureLoad(src, c, 0).a; if (a < cu[0].y) { discard; }
  return vec4f(textureLoad(zt, c, 0).xy, 0.0, 0.0);
}
struct FV { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn va(@builtin(vertex_index) i: u32) -> FV { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return FV(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y)); }
@fragment fn fa(i: FV) -> @location(0) vec4f {
  let dim = textureDimensions(src); let c = min(vec2u(i.uv * vec2f(dim)), dim - 1u);
  let a = saturate(textureLoad(src, c, 0).a); let z = textureLoad(zt, c, 0).xyz; if (z.z <= 0.0) { return vec4f(0.0); }
  return vec4f(z * a, a);
}
`;

/*                                                                                             */
export function own(code) {
  const names = new Set();
  for (const m of code.matchAll(/(?:^|\n)\s*(?:fn|struct|const)\s+(\w+)/g)) names.add(m[1]);
  for (const m of code.matchAll(/@binding\(\d+\)\s*var(?:<[^>]*>)?\s+(\w+)/g)) names.add(m[1]);
  for (const m of code.matchAll(/@(?:vertex|fragment|compute)[^\n]*?fn\s+(\w+)/g)) names.delete(m[1]);
  const re = new RegExp('(?<![\\w.])(' + [...names].join('|') + ')(?!\\w)', 'g');
  return code.replace(/\/\/[^\n]*/g, '').replace(re, 'edd_$1');
}
