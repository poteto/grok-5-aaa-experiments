import {
  NM,
  BANK,
  O,
  B_TREE,
  B_BRANCH,
  B_SHRUB,
  B_GRASS,
  B_FAR,
  SHRUB_K,
  BUFFET,
  WL,
  WLAT0,
  WDL,
  JL,
  JDL,
} from './field.js';
import { GUST, GH, GO } from './gusts.js';
const f = (x) => (Number.isInteger(x) ? x + '.0' : String(x));
export const FOL_API = `
const FOL_LARCH: u32 = 0u;
const FOL_FIR: u32 = 1u;
const FOL_SPRUCE: u32 = 2u;
const FOL_PINE: u32 = 3u;
const FOL_SNAG: u32 = 4u;
const FOL_LOG: u32 = 5u;
const FOL_SHRUB: u32 = 6u;

// d: add to the world position. n: rotated normal. bend: 0..1 deflection. sheen: colour multiplier around 1.
struct FolOut { d: vec3f, n: vec3f, bend: f32, sheen: f32 };
// Explicit hierarchy, world space in the rest pose. Zero lengths switch a level off.
struct FolLimb {
  pivot: vec3f, along: f32,      // where the primary branch leaves the trunk; 0..1 along it
  len: f32, phase: f32,          // branch length (m); per-branch random in 0..1
  twig: vec3f, twigAlong: f32,   // where the twig leaves the branch; 0..1 along the twig
  twigLen: f32, flutter: f32,    // twig length (m); 0..1 weight of fine flutter
};
// Resolved per-plant state for one instant. Evaluate once per plant where possible.
struct FolState {
  base: vec3f, height: f32,
  tip: vec2f, vel: vec2f,        // tip displacement (m) and velocity (m/s), world xz
  push: vec2f, gust: f32, live: f32,
  a: vec4f, b: vec4f,            // species response
  t: f32, seed: f32, freq: f32, forced: f32,
};
struct FolBlade { pos: vec3f, tangent: vec3f, bend: f32, sheen: f32 };

fn folLimbNone() -> FolLimb { return FolLimb(vec3f(0.0), 0.0, 0.0, 0.0, vec3f(0.0), 0.0, 0.0, 0.0); }
// Offset of the trunk axis at hgt above the base, from FolState.tip alone. Cantilever profile w = 0.4 x^2 + 0.6 x^3; the drop keeps arc length.
fn folTrunkBend(tip: vec2f, height: f32, hgt: f32) -> vec3f {
  let H = max(height, 0.2); let x = clamp(hgt / H, 0.0, 1.15); let x2 = x * x;
  let I = x2 * x * (0.21333 + x * (0.72 + x * 0.648)); let d = tip * (x2 * (0.4 + 0.6 * x));
  return vec3f(d.x, -0.5 * dot(tip, tip) / H * I, d.y);
}
// a = (pivot, along), b = (twig, twigAlong), c = (len, phase, twigLen, flutter)
fn folLimb(a: vec4f, b: vec4f, c: vec4f) -> FolLimb { return FolLimb(a.xyz, a.w, c.x, c.y, b.xyz, b.w, c.z, c.w); }
`;
const STILL = `
fn folRest(n: vec3f) -> FolOut { return FolOut(vec3f(0.0), n, 0.0, 1.0); }
fn folStateNone(base: vec3f, h: f32, seed: f32) -> FolState { return FolState(base, h, vec2f(0.0), vec2f(0.0), vec2f(0.0), 0.0, 0.0, vec4f(0.0), vec4f(0.0), 0.0, seed, 1.0, 0.0); }
fn folGust(xz: vec2f, t: f32) -> f32 { return 0.0; }
fn folAir(p: vec3f, h: f32, t: f32) -> vec3f { return vec3f(0.0); }
fn folForced(p: vec3f, h: f32, shrub: f32, t: f32) -> vec2f { return vec2f(0.0); }
fn folTreeState(base: vec3f, height: f32, seed: f32, species: u32, t: f32) -> FolState { return folStateNone(base, height, seed); }
fn folGrassState(clump: vec3f, len: f32, seed: f32, t: f32) -> FolState { return folStateNone(clump, len, seed); }
fn folGrassFree(root: vec3f, len: f32, t: f32) -> FolState { return folStateNone(root, len, 0.0); }
fn folTreeAt(s: FolState, p: vec3f, n: vec3f, detail: f32) -> FolOut { return folRest(n); }
fn folLimbAt(s: FolState, l: FolLimb, p: vec3f, n: vec3f, detail: f32) -> FolOut { return folRest(n); }
fn folGrassAt(s: FolState, root: vec3f, len: f32, seed: f32, p: vec3f, n: vec3f) -> FolOut { return folRest(n); }
fn folBladeAt(s: FolState, root: vec3f, len: f32, seed: f32, lean: vec2f, x: f32) -> FolBlade {
  var o: FolBlade; let th = min(length(lean), 1.25); let ph = th * (0.4 + 0.4 * x); let dir = vec3f(lean.x, 0.0, lean.y) / max(length(lean), 1e-6);
  let a2 = th * 0.4 * x * th * 0.4 * x; let c = len * x * (1.0 - a2 / 6.0 + a2 * a2 / 120.0); o.pos = root + (dir * sin(ph) + vec3f(0.0, cos(ph), 0.0)) * c; let ta = th * (0.4 + 0.8 * x);
  o.tangent = dir * sin(ta) + vec3f(0.0, cos(ta), 0.0); o.bend = 0.0; o.sheen = 1.0; return o; }
fn folScrub(base: vec3f, height: f32, seed: f32, p: vec3f, n: vec3f, t: f32) -> FolOut { return folRest(n); }
fn folTreeFar(base: vec3f, height: f32, seed: f32, species: u32, p: vec3f, n: vec3f, t: f32) -> FolOut { return folRest(n); }
fn folBend(p: vec3f, t: f32) -> f32 { return 0.0; }
fn folSheen(p: vec3f, toEye: vec3f, t: f32) -> f32 { return 1.0; }
`;
export const GUST_WGSL = `
fn folTile(b: u32, nx: u32, ny: u32, uv: vec2f) -> vec4f {
  let n = vec2f(f32(nx), f32(ny)); let q = fract(uv) * n; let i = min(vec2u(q), vec2u(nx - 1u, ny - 1u)); let w = q - vec2f(i); let j = (i + 1u) % vec2u(nx, ny);
  return mix(mix(folBuf[b + i.y * nx + i.x], folBuf[b + i.y * nx + j.x], w.x), mix(folBuf[b + j.y * nx + i.x], folBuf[b + j.y * nx + j.x], w.x), w.y);
}
fn folWindXY(xz: vec2f) -> vec2f { let d = folBuf[2u].xy; return vec2f(dot(xz, d), dot(xz, vec2f(-d.y, d.x))); }
fn folWorld(v: vec2f) -> vec2f { let d = folBuf[2u].xy; return d * v.x + vec2f(-d.y, d.x) * v.y; }
// x along-wind bend, y crosswind bend (per metre of stem), z gust 0..1, w shrub bend
fn folMeadow(xz: vec2f, t: f32) -> vec4f {
  let b = u32(folBuf[10u].w); let o = folBuf[b + 1u]; let q = folWindXY(xz);
  return folTile(b + ${GO.meadow}u, ${GUST.na}u, ${GUST.nc}u, vec2f((q.x - ${f(GUST.c)} * t + o.y) / ${f(GUST.len)}, (q.y + o.z) / ${f(GUST.wid)}));
}
fn folCanopyUV(xz: vec2f, t: f32) -> vec2f { let o = folBuf[u32(folBuf[10u].w) + 1u]; let q = folWindXY(xz); return vec2f((q.x - ${f(GUST.cc)} * t + o.w) / ${f(GUST.clen)}, (q.y + o.z * 2.0) / ${f(GUST.cwid)}); }
// Aperiodic resonant motion: a straight walk through a spectrally synthesised tile, at f cycles per second.
fn folWalk(seed: f32, f: f32, t: f32) -> vec4f {
  let a = seed * 6.2831853 + 0.37; let d = vec2f(cos(a), sin(a));
  return folTile(u32(folBuf[10u].w) + ${GO.tex}u, ${GUST.tex}u, ${GUST.tex}u, vec2f(fract(seed * 7.13), fract(seed * 3.71 + 0.2)) + d * (f * t / ${f(GUST.cycles)}));
}
// Bend of one stem from the passing gusts plus its own buffeting, world xz per metre.
fn folStem(xz: vec2f, seed: f32, f: f32, t: f32, m: vec4f) -> vec2f {
  let K = folBuf[${GH}u]; let amp = folBuf[u32(folBuf[10u].w) + 1u].x * K.y;
  let w = folWalk(seed, f, t).xy * (amp * (0.35 + 1.5 * m.z * m.z + 2.0 * max(m.x, 0.0)));
  return folWorld(m.xy * K.x + w * vec2f(1.0, 0.8)) * folBuf[0u].z;
}
// Light caught by tilted blades: brighter as they bow, more so when they bow toward the eye.
fn folGlint(b: vec2f, toEye: vec2f) -> f32 {
  let mean = folBuf[u32(folBuf[10u].w)].x * folBuf[${GH}u].x; let k = folBuf[${GH + 1}u].y;
  let m = length(b); let e = toEye / max(length(toEye), 1e-4);
  return ${f(1.07)} + clamp(k * (1.3 * (m - mean) + 0.3 * dot(b - folBuf[2u].xy * mean, e)), -0.3, 0.5);
}
`;
const LIVE = `
const FOL_NM: u32 = ${NM}u;
fn folD(i: u32) -> vec4f { return folBuf[i]; }
fn folHash(x: f32) -> f32 { var h = bitcast<u32>(x + 0.731) * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return f32(((h >> 22u) ^ h) >> 8u) / 16777216.0; }
fn folHash2(x: vec2f) -> f32 { return folHash(dot(x, vec2f(12.9898, 78.233))); }
// Rotate v by rotation vector r (axis * angle).
fn folRot(v: vec3f, r: vec3f) -> vec3f {
  let a2 = dot(r, r); if (a2 < 1e-12) { return v; }
  var k1: f32; var k2: f32;
  if (a2 < 0.09) { k1 = 1.0 - a2 / 6.0; k2 = 0.5 - a2 / 24.0; } else { let a = sqrt(a2); k1 = sin(a) / a; k2 = (1.0 - cos(a)) / a2; }
  let c = cross(r, v); return v + c * k1 + cross(r, c) * k2;
}
// Pre-filtered oscillator response, per metre of length: xy displacement, zw velocity.
fn folBank(b: u32, xz: vec2f, t: f32) -> vec4f {
  let o = ${O.BANK}u + b * ${BANK}u; var p = folD(o).xy; var v = vec2f(0.0);
  for (var i = 0u; i < FOL_NM; i++) {
    let k = folD(o + 1u + 2u * i); let m = folD(o + 2u + 2u * i);
    let ph = dot(k.xy, xz) + k.w - k.z * t; p += m.xy * cos(ph); v += m.zw * sin(ph);
  }
  return vec4f(p, v) * folD(0u).z;
}
fn folGustRaw(b: u32, xz: vec2f, t: f32) -> vec2f {
  let o = ${O.BANK}u + b * ${BANK}u; var p = vec2f(0.0);
  for (var i = 0u; i < FOL_NM; i++) { let k = folD(o + 1u + 2u * i); p += folD(o + 2u + 2u * i).xy * cos(dot(k.xy, xz) + k.w - k.z * t); }
  return p;
}
fn folBil(o: u32, st: u32, u: f32, v: f32) -> vec4f { return mix(mix(folD(o), folD(o + 1u), u), mix(folD(o + st), folD(o + st + 1u), u), v); }
fn folJet(i: u32, t: f32, tau: f32) -> vec2f { let q = folD(i); if (t < q.z - 0.05) { return vec2f(0.0); } return q.xy * (smoothstep(q.z - 0.05, q.z + 0.2, t) * exp(-max(t - q.w, 0.0) / tau)); }
fn folVOff(lo: u32, k: u32) -> f32 { var q = folD(lo + 1u + k / 4u); return q[k % 4u]; }
fn folVAt(o: u32, c: u32) -> vec2f { let q = folD(o + c / 2u); return select(q.xy, q.zw, (c & 1u) == 1u); }
fn folVSlice(o: u32, b: u32, no: u32, u: f32, v: f32) -> vec2f { return mix(mix(folVAt(o, b), folVAt(o, b + 1u), u), mix(folVAt(o, b + no), folVAt(o, b + no + 1u), u), v); }
fn folVerge(lo: u32, vh: vec4f, vg: vec4f, side: u32, s: f32, al: f32, t: f32) -> vec2f {
  let no = u32(vh.x); var k = 0u; for (var i = 1u; i < 7u; i++) { if (i + 1u < no && al > folVOff(lo, i)) { k = i; } }
  let a0 = folVOff(lo, k); let fv = clamp((al - a0) / (folVOff(lo, k + 1u) - a0), 0.0, 1.0);
  let fu = clamp((s - vg.x) * vg.y, 0.0, vg.z - 1.001); let ft = clamp(t * vh.w, 0.0, folD(9u).z - 1.001); let st = u32(vh.z);
  let b = (side * u32(vg.z) + u32(fu)) * no + k; let o = lo + 3u + u32(ft) * st;
  return mix(folVSlice(o, b, no, fv, fract(fu)), folVSlice(o + st, b, no, fv, fract(fu)), fract(ft)) * (1.0 - clamp((al - folVOff(lo, no - 1u)) / vh.y, 0.0, 1.0));
}
// Forced bend (slipstream + jets) per metre of plant length, world xz.
fn folForced(p: vec3f, h: f32, shrub: f32, t: f32) -> vec2f {
  let g = folD(3u); let g2 = folD(4u); let c = (p.xz - g.xy) * g.z;
  if (g.w == 0.0 || any(c < vec2f(0.0)) || c.x >= g.w - 1.0 || c.y >= g2.x - 1.0) { return vec2f(0.0); }
  let ci = floor(c); let nx = u32(g.w);
  let sl = folBil(u32(g2.y) + u32(ci.y) * nx + u32(ci.x), nx, c.x - ci.x, c.y - ci.y);
  let al = abs(sl.y); let rel = p.y + h - sl.z; let body = folD(6u);
  if (al > 12.0 || rel < -4.0 || p.y - sl.z > body.w + 5.0) { return vec2f(0.0); }
  let side = select(1u, 0u, sl.y < 0.0); let wk = folD(5u); let tk = folD(7u); let K = tk.w * folD(0u).z;
  var vw = 0.0; var vr = vec2f(0.0); let vg = folD(11u);
  if (vg.z > 0.0) {
    let s1 = vg.x + (vg.z - 1.0) / vg.y; vw = smoothstep(vg.x, vg.x + 6.0, sl.x) * (1.0 - smoothstep(s1 - 6.0, s1, sl.x));
    if (vw > 0.0) {
      let lo = u32(vg.w); let vh = folD(lo); vr = folVerge(lo, vh, vg, side, sl.x, al, t) * (K * mix(1.0, ${f(SHRUB_K)}, shrub));
      if (vw >= 1.0) { return vr; }
    }
  }
  let tl = folD(1u); let ft = clamp((t - tl.x) * tl.y, 0.0, tl.z - 1.001); let ti = u32(tl.w) + u32(ft); let tr = mix(folD(ti).xy, folD(ti + 1u).xy, fract(ft)); let nose = tr.x; let v = tr.y;
  let fa = clamp((nose - sl.x - wk.x) * wk.y, 0.0, wk.z - 1.001); let fl = clamp((al - body.x - (${f(WLAT0)})) / ${f(WDL)}, 0.0, ${f(WL - 1.001)});
  let w = folBil(u32(g2.z) + (side * u32(wk.z) + u32(fa)) * ${WL}u + u32(fl), ${WL}u, fract(fl), fract(fa));
  let sp = pow(clamp(v / wk.w, 0.0, 2.5) + 1e-6, 1.5) * (1.0 - smoothstep(${f(WL - 2.5)}, ${f(WL - 1)}, fl)) * (1.0 - smoothstep(0.5, 3.0, -rel));
  let cc = sl.x - 0.5 * wk.w * t + f32(side) * 1.7; let ed = 1.0 + 0.5 * sin(cc * 0.83 + al * 0.7) + 0.3 * sin(cc * 1.37 - al * 1.3);
  let ww = mix(w.xy, w.zw, shrub) * sp; var r = vec2f(ww.x * ed, ww.y); r.y += abs(r.x) * 0.3 * sin(cc * 1.1 + 1.3 + al);
  let jt = folD(8u);
  if (jt.z > 0.0) {
    let fs = (sl.x - jt.x) * jt.y; let fj0 = (al - 0.75) / ${f(JDL)};
    if (fs >= 0.0 && fs < jt.z - 1.0 && fj0 < ${f(JL - 1)}) {
      let fj = clamp(fj0, 0.0, ${f(JL - 1.001)}); let b = u32(g2.w) + (side * u32(jt.z) + u32(fs)) * ${JL}u + u32(fj); let uu = fract(fj); let vv = fract(fs);
      let j = ((folJet(b, t, jt.w) * (1.0 - uu) + folJet(b + 1u, t, jt.w) * uu) * (1.0 - vv) + (folJet(b + ${JL}u, t, jt.w) * (1.0 - uu) + folJet(b + ${JL + 1}u, t, jt.w) * uu) * vv) * mix(1.0, ${f(SHRUB_K)}, shrub);
      let lw = length(r); r = mix(r, j, smoothstep(0.6 * lw, 1.4 * lw + 1e-4, length(j)));
    }
  }
  let fw = folD(u32(body.z) + u32(clamp(floor((sl.x - tk.x) * tk.y + 0.5), 0.0, tk.z - 1.0))).xy;
  let sg = select(1.0, -1.0, sl.y < 0.0);
  return mix((fw * r.x + vec2f(-fw.y, fw.x) * (r.y * sg)) * K, vr, vw);
}
// 0 calm .. 1 strong gust, from the core's travelling modes.
fn folGustT(xz: vec2f, t: f32) -> f32 { var p = 0.5; for (var i = 0u; i < 6u; i++) { let k = folD(${O.BANK + 1}u + 2u * i); p += folD(${O.BANK + 2}u + 2u * i).x * cos(dot(k.xy, xz) + k.w - k.z * t); } return clamp(p, 0.0, 1.0); }
fn folGust(xz: vec2f, t: f32) -> f32 { /*GUSTF*/ return folGustT(xz, t); }
// Approximate air velocity (m/s) at p, h metres above ground.
fn folAir(p: vec3f, h: f32, t: f32) -> vec3f {
  let w = folD(2u); let q = folD(10u); let hh = clamp(h, 0.3, 120.0);
  let u = w.z * log((hh + q.x) / q.x) * q.y; let g = folGustRaw(0u, p.xz, t) * q.z;
  var a = (w.xy * (1.0 + g.x) + vec2f(-w.y, w.x) * g.y) * u + folForced(p - vec3f(0.0, 0.3, 0.0), 0.6, 0.0, t) * 12.0;/*AIR*/
  return vec3f(a.x, 0.0, a.y);
}

// ---------- trees ----------
fn folTreeFreq(h: f32) -> f32 { return clamp(0.0948 + 3.4317 / (0.65 * max(h, 0.1)), 0.15, 2.0); }
// Along-wind excursion of a bank response in standard deviations.
fn folExc(b: u32, r: vec2f) -> f32 { let h = folD(${O.BANK}u + b * ${BANK}u) * folD(0u).z; return dot(r - h.xy, folD(2u).xy) / max(h.z * 0.8, 1e-7); }
fn folTreeState(base: vec3f, height: f32, seed: f32, species: u32, t: f32) -> FolState {
  var s: FolState; let sp = min(species, 6u); let A = folD(${O.SPEC}u + 2u * sp); let B = folD(${O.SPEC + 1}u + 2u * sp);
  let H = max(height, 0.2); let wd = folD(2u); let shrub = sp == 6u;
  let young = 1.0 - smoothstep(2.0, 12.0, H);
  var fr = folTreeFreq(H) * A.y; var bank = ${B_TREE}u + u32(clamp(floor(log(fr / 0.22) * 7.81416 + 0.5), 0.0, 15.0)); var k = A.x * (1.0 + 1.2 * young);
  if (shrub) { fr = clamp(2.2 / sqrt(H), 0.8, 4.0); bank = ${B_SHRUB}u; k = 1.0; }
  let r = folBank(bank, base.xz, t); let e = folExc(bank, r.xy);
  let fo = folForced(base, min(H, 6.0), 1.0, t);
  let bh = folD(${O.BANK + B_BRANCH * BANK}u) * folD(0u).z;
  s.base = base; s.height = H; s.t = t; s.seed = folHash(seed); s.freq = fr; s.a = A; s.b = B; s.live = wd.w * folD(0u).z;
  s.forced = length(fo) * select(0.3 + 0.7 * young, 1.0, shrub) * min(A.z, 1.0);
  s.tip = (r.xy * k + fo * select(mix(0.01, 0.06, young) * A.x, 1.0, shrub)) * H;
  if (shrub) { s.tip += folBuffet(base.xz, fo, s.seed * 6.283, s.seed, t, folD(9u).x) * H; } s.vel = r.zw * (k * H);
  // branch drive, per metre of branch: the bank's mean plus the same gust the trunk feels
  let G = folD(0u).z; let cr = (r.xy - wd.xy * dot(r.xy, wd.xy)) / max(folD(${O.BANK}u + bank * ${BANK}u).z * G, 1e-7);
  s.push = bh.xy + (wd.xy * e + cr) * (bh.z * 0.8) + fo * (select(0.3 + 0.7 * young, 1.0, shrub) * 0.5);
  s.gust = folGustT(base.xz, t);
/*GUST_TREE*/
  return s;
}
struct FolTrunk { d: vec3f, rot: vec3f };
fn folTrunk(s: FolState, hgt: f32) -> FolTrunk {
  let x = clamp(hgt / s.height, 0.0, 1.15); let sl = s.tip * ((0.8 * x + 1.8 * x * x) / s.height);
  return FolTrunk(folTrunkBend(s.tip, s.height, hgt), vec3f(sl.y, 0.0, -sl.x));
}
fn folOsc(f: f32, ph: f32, t: f32) -> f32 { let w = 6.2831853 * f * t + ph; return 0.7 * sin(w) + 0.4 * sin(0.731 * (w - ph) + ph * 2.399 + 1.3); }
// Envelope of the fast motion: quiet between gusts, lively in them and near the train.
fn folLevel(s: FolState) -> f32 { let e = smoothstep(0.25, 0.8, s.gust); return s.live * (0.22 + 1.4 * e * e) + 14.0 * s.forced; }/*LEVEL*/
fn folBranchF(s: FolState, len: f32) -> f32 { return clamp(2.55 * pow(max(len, 0.3), -0.59), 0.6, 3.0) * s.a.w; }
fn folTwigF(s: FolState, len: f32) -> f32 { let l = clamp(len, 0.15, 2.0); return min(mix(2.55 * pow(l, -0.59) * 0.8, 0.4984 / sqrt(l) * 1.6, s.b.y), 3.5); }
fn folSoft(q: vec3f, lim: f32) -> vec3f { return q / sqrt(1.0 + dot(q, q) / (lim * lim)); }
// Swing (radians, as the direction the tip moves) of a primary branch at frequency fb.
fn folBranchQ(s: FolState, ax: vec3f, fb: f32, ph: f32, t: f32, lv: f32) -> vec3f {
  let side = normalize(vec3f(-ax.z, 0.0, ax.x) + vec3f(1e-4, 0.0, 0.0));
  let shrub = s.b.w > 0.4; let amp = select(0.012, 0.022, shrub) * lv; let push = s.push * select(0.65, 1.3, shrub);
  // inertia: a branch tip trails the trunk's acceleration
  let inertia = (s.tip / s.height) * min(1.5, (s.freq / fb) * (s.freq / fb) * 2.0);
  let wd = folD(2u).xy; let o12 = folOsc2(fb, ph, t); let o1 = o12.x; let o2 = o12.y;
  // branches bob and swing; the swing runs mostly along the wind
  let sw = select(side.xz * 0.35 + wd * 0.5, side.xz * 0.6, shrub) * (amp * o2);
  let hz = push - inertia + sw;
  /*BRANCH*/
  return folSoft(vec3f(hz.x, amp * o1 + select(0.12, 0.25, shrub) * length(push), hz.y) * s.a.z, select(0.15, 0.25, shrub));
}
// Swing of twigs per metre: mostly along the wind, about half across it; hanging twigs barely move vertically.
fn folTwigQ(s: FolState, ft: f32, ph: f32, t: f32) -> vec3f {
  let wd = folD(2u).xy; let o12 = folOsc2(ft, ph + 3.3, t); let o1 = o12.x; let o2 = o12.y;
  let h = wd * o1 + vec2f(-wd.y, wd.x) * (0.55 * o2);
  return vec3f(h.x, mix(0.6, 0.15, s.b.y) * (o2 - 0.5 * o1), h.y);
}
fn folFlutter(s: FolState, q: vec3f, amp: f32) -> vec3f {
  let ph = dot(q, vec3f(5.1, 3.7, 4.3)) + s.seed * 6.283; let w = s.t * 17.0;
  return vec3f(sin(w + ph), sin(w * 1.37 + ph * 1.71), sin(w * 0.83 - ph * 1.3)) * amp;
}
fn folFinish(s: FolState, d: vec3f, rot: vec3f, n: vec3f) -> FolOut {
  return FolOut(d, folRot(n, rot), clamp(length(s.tip) / s.height * 12.0 + length(s.push), 0.0, 1.0), 1.0 + 0.15 * (s.gust - 0.5) * min(s.live, 1.5) * min(s.b.z, 1.0)/*TSHEEN*/);
}

// Implicit crown: smooth fields in crown space, so every LOD and unrelated vertices of one clump agree.
fn folTreeAt(s: FolState, p: vec3f, n: vec3f, detail: f32) -> FolOut {
  let r = p - s.base; let tr = folTrunk(s, r.y); let rad = vec3f(r.x, 0.0, r.z); var glint = 0.0;
  var d = tr.d + folRot(rad, tr.rot) - rad; var rot = tr.rot;
  let rl = length(r.xz); let R = s.b.w * s.height; let hf = clamp(r.y / s.height, 0.0, 1.0);
  let r0 = select(0.025 * s.height + 0.12, 0.0, s.b.w > 0.4);
  let free = max(rl - r0, 0.0);
  if (detail > 0.0 && free > 1e-3 && s.a.z > 0.0) {
    let ax = rad / rl; let shrub = s.b.w > 0.4;
    // fixed frequency per tree; phase wanders around and up the crown so groups of limbs a few metres apart differ
    let fb = folBranchF(s, R * 0.8); let yk = r.y * min(1.1, 18.0 / max(s.height, 4.0));
    let ph = s.seed * 6.283 + 2.6 * ax.x + 2.1 * ax.z + yk + 1.3 * sin(yk * 0.53 + 2.0 * ax.x);
    // each group of limbs has busier and calmer spells of its own; the upper crown is a little more exposed
    let lv = folLevel(s) * select((0.85 + 0.35 * sin(s.t * 0.47 + ph * 0.8)) * mix(0.85, 1.1, hf), 1.0, shrub);
    let sc = min(1.0, free / max(0.25 * R, 0.2)); let reach = min(free, 1.6 * R + 0.5);
    let arm = select(vec3f(ax.x, -0.15, ax.z) * reach, r * (0.7 * sc), s.b.w > 0.4);
    let rotB = cross(normalize(arm), folBranchQ(s, ax, fb, ph, s.t, lv)) * (sc * detail);
    d += folRot(arm, rotB) - arm; rot += rotB;
    /*GLINT*/
    let outer = smoothstep(0.2, 0.9, free / max(R * select(1.1 - 0.8 * hf, 0.8, s.b.w > 0.4), 0.3)) * detail;
    if (s.b.x > 0.0 && outer > 0.0) {
      let tl = clamp(0.5 * R * 0.4 + 0.25, 0.3, 0.9); let ft = folTwigF(s, tl);
      let lagT = s.t - 0.25 / ft; let dd = vec3f(s.push.x, 0.0, s.push.y) - vec3f(s.vel.x, 0.0, s.vel.y) / s.height * 1.5;
      let own = folTwigQ(s, ft, ph * 2.3 + dot(r.xz, vec2f(1.6, -1.3)), lagT);
      let tw = folSoft(own * (0.04 * lv) + dd * 0.9, 0.2) * (tl * s.b.x * outer);
      d += tw + vec3f(0.0, s.b.y * dot(tw.xz, tw.xz) / (2.0 * tl), 0.0);
      d += folFlutter(s, r, 0.0025 * min(lv, 3.0) * s.b.z * outer);
      rot += own * (0.06 * min(lv, 3.0) * s.b.z * outer);
    }
  }
  var o = folFinish(s, d, rot, n); o.sheen += glint; return o;
}

fn folLimbAt(s: FolState, l: FolLimb, p: vec3f, n: vec3f, detail: f32) -> FolOut {
  let hasB = l.len > 0.01; let att = select(p, l.pivot, hasB); let tr = folTrunk(s, att.y - s.base.y);
  let off = att - s.base; let rad = vec3f(off.x, 0.0, off.z);
  var d = vec3f(0.0); var rot = tr.rot;
  let lv = folLevel(s); var qB = vec3f(0.0); let ph = (l.phase + s.seed) * 6.283;
  if (hasB && detail > 0.0) {
    let rB = p - l.pivot; let hasT = l.twigLen > 0.01; let rA = select(rB, l.twig - l.pivot, hasT);
    let ax = rA / max(length(rA), 1e-3); let fb = folBranchF(s, l.len) * (0.9 + 0.2 * fract(l.phase * 7.31));
    qB = folBranchQ(s, ax, fb, ph, s.t, lv) * detail;
    let wB = clamp(l.along, 0.0, 1.2); let rv = cross(ax, qB) * wB;
    d += folRot(rB, rv) - rB; rot += rv * 1.6;
    if (hasT) {
      let rT = p - l.twig; let at = rT / max(length(rT), 1e-3); let ft = folTwigF(s, l.twigLen) * (0.9 + 0.2 * fract(dot(l.twig, vec3f(3.7, 1.3, 2.9))));
      let tp = ph * 3.0 + dot(l.twig - s.base, vec3f(2.3, 1.7, 2.9));
      // the twig trails its parent: delayed parent swing minus present parent swing
      let lagQ = (folBranchQ(s, ax, fb, ph, s.t - 0.3 / ft, lv) * detail - qB) * (wB * min(l.len / max(l.twigLen, 0.3), 4.0));
      let own = folTwigQ(s, ft, tp, s.t) * (0.05 * lv);
      let qT = folSoft((own + vec3f(s.push.x, 0.0, s.push.y) * (1.0 + 2.0 * s.b.y) + lagQ * 0.5) * (s.b.x * detail), 0.35);
      let rt = cross(at, qT) * (mix(0.15, 0.6, s.b.y) + 0.6 * clamp(l.twigAlong, 0.0, 1.2));
      d += folRot(rT, rt) - rT; rot += rt;
    }
  }
  if (l.flutter > 0.0 && detail > 0.0) { let fl = folFlutter(s, p - s.base, l.flutter * s.b.z * min(lv, 3.0) * detail); d += fl * 0.003; rot += fl.zxy * 0.08; }
  let lr = p + d - att + rad; d += tr.d + folRot(lr, tr.rot) - lr;
  return folFinish(s, d, rot, n);
}

// ---------- grass ----------
// s.tip holds bend per metre of blade here, so blades of any length in a clump share one state.
fn folCrest(g: f32) -> f32 { return smoothstep(0.25, 0.85, g); }
// Buffeting of a clump inside wake or jet flow; see buffet() in field.js.
fn folBuffet(c: vec2f, fo: vec2f, ph: f32, own: f32, t: f32, k: f32) -> vec2f {
  let l = length(fo); if (l < 1e-4 || k <= 0.0) { return vec2f(0.0); }
  let w = 6.2831853 * ${f(BUFFET.f0)}; let w2 = 6.2831853 * (1.9 + 0.9 * own); let q = dot(c, vec2f(1.9, 1.4)) + ${f(BUFFET.jitter)} * sin(ph); let q2 = dot(c, vec2f(0.8, -1.6)) + own * 20.0;
  let tail = sin(w * t - q) + sin(w * 1.13 * t - q * 1.3 + 1.0) + 0.8 * sin(w2 * t + q2);
  let side = sin(w * 1.07 * t - q + 2.0) + sin(w * 0.93 * t - q * 0.7 + 4.0) + 0.8 * sin(w2 * 1.09 * t + q2 * 1.7);
  let g = clamp(0.6 + 0.55 * sin(1.9 * t - q * 0.37 + own * 5.0) + 0.4 * sin(3.1 * t + q2 * 0.6), 0.0, 1.3);
  let m = k * g * (0.55 / (1.0 + 1.2 * l));
  return fo * (${f(BUFFET.along)} * m * tail * (1.05 + 0.2 * clamp(tail, -1.0, 1.0))) + vec2f(-fo.y, fo.x) * (${f(BUFFET.across)} * m * side);
}
fn folGrassCore(c: vec3f, len: f32, ph: f32, vary: f32, own: f32, t: f32) -> FolState {
/*GRASS*/
  var s: FolState; let wd = folD(2u); let ek = folD(9u).x;
  let G = folD(0u).z; let r = folBank(${B_GRASS}u, c.xz, t); let bh = folD(${O.BANK + B_GRASS * BANK}u) * G; let g = folGustT(c.xz, t); let live = wd.w * G * ek;
  let fo = folForced(c, 0.6, 0.0, t); let fl = length(fo); let cw = folD(9u).w;
  let e = folCrest(g);
  // Canopy waves near the stems' own frequency travel downwind at about 1.3 times the canopy wind (Py et al. 2006).
  let f = 1.6; let al = dot(c.xz, wd.xy); let n2 = vec2f(-wd.y, wd.x); let cr = dot(c.xz, n2);
  let wp = 6.2831853 * f * (t - al / max(cw, 0.5)) + 1.2 * sin(cr * 0.45 + al * 0.13) + 0.5 * ph;
  let wave = sin(wp) * (0.6 + 0.4 * sin(wp * 0.37 + cr * 0.2));
  let dyn = r.xy - bh.xy; let crest = (0.05 * e) * live;
  let ring = (0.03 * live * (0.25 + 1.3 * e)) * vary;
  s.base = c; s.height = len; s.t = t; s.seed = ph; s.freq = f; s.gust = g; s.live = live; s.forced = fl;
  s.tip = bh.xy + dyn * mix(1.0, vary, min(ek, 1.0)) + wd.xy * (crest * vary + wave * ring) + (wd.xy * (0.4 * folOsc(f, ph, t)) + n2 * (0.6 * folOsc(f * 1.13, ph + 2.0, t))) * ring
    + fo * mix(1.0, vary, ek) + folBuffet(c.xz, fo, ph, own, t, ek);
  s.vel = r.zw; s.push = fo; s.a = vec4f(1.0, 1.0, 0.0, 0.0); s.b = vec4f(0.0);
  return s;
}
fn folGrassState(clump: vec3f, len: f32, seed: f32, t: f32) -> FolState { let h = folHash(seed); return folGrassCore(clump, len, h * 6.283, 0.8 + 0.4 * fract(h * 13.7), fract(h * 71.3), t); }
// Without clump data, phase and stiffness drift smoothly so neighbouring blades move together.
fn folGrassFree(root: vec3f, len: f32, t: f32) -> FolState {
  let q = root.xz; return folGrassCore(root, 0.5, 2.0 * sin(dot(q, vec2f(1.3, 1.7))) + 1.5 * sin(dot(q, vec2f(-1.9, 0.9))), 1.0 + 0.2 * sin(dot(q, vec2f(2.3, -1.9))), 0.0, t);
}
// Returns this blade's bend per metre.
fn folBladeBend(s: FolState, seed: f32) -> vec2f {
  let h = folHash(seed); let h2 = fract(h * 31.17); let h3 = fract(h * 117.3);
  let m = length(s.tip); let w = s.t * (8.0 + 5.0 * h2) + h * 40.0;
  let a = 0.1 * m + 0.006 * s.live;
  var b = s.tip * (0.8 + 0.4 * h3) + vec2f(sin(w), cos(w * 0.77 + h3 * 9.0)) * a;
  let l = length(b); let k = 1.0 / sqrt(sqrt(1.0 + (l * l * l * l) / 0.5));
  return b * k;
}
// Arch of unit chord: chord angle grows with height, 'phi' is the chord angle at the tip.
fn folSinc(a: f32) -> f32 { let a2 = a * a; return 1.0 - a2 / 6.0 + a2 * a2 / 120.0; }
fn folBendOf(b: vec2f) -> f32 { return clamp(length(b) / 0.6, 0.0, 1.0); }
fn folSheenK(m: f32, g: f32, live: f32) -> f32 { return 1.0 + 0.5 * min(m, 0.9) + 0.4 * (folCrest(g) - 0.4) * min(live, 1.5); }
fn folSheenOf(s: FolState, b: vec2f) -> f32 { /*GSHEEN*/ return folSheenK(length(b), s.gust, s.live) + 0.4 * min(s.forced, 0.7) * min(s.live, 1.0); }
fn folGrassAt(s: FolState, root: vec3f, len: f32, seed: f32, p: vec3f, n: vec3f) -> FolOut {
  let b = folBladeBend(s, seed); let m = length(b); let r = p - root; var rot = vec3f(0.0); var d = vec3f(0.0);
  if (m > 1e-6) {
    let th = asin(min(m, 0.95)) / 0.8; let x = clamp(length(r) / max(len, 0.02), 0.0, 1.3); let dir = b / m;
    let axis = vec3f(dir.y, 0.0, -dir.x); let phi = th * (0.4 + 0.4 * x);
    // do not drive an already leaning blade under the ground
    let room = max(0.0, 1.0 - dot(r.xz, dir) / max(length(r), 1e-3));
    let kk = clamp(room * 1.5, 0.25, 1.0);
    let bent = folRot(r, axis * (phi * kk)) * folSinc(th * 0.4 * x * kk);
    d = bent - r; rot = axis * (th * (0.4 + 0.8 * x) * kk);
  }
  return FolOut(d, folRot(n, rot), folBendOf(b), folSheenOf(s, b));
}
// Generates the centre line of an upright blade at fraction x. lean: rest lean as an angle in radians, world xz.
fn folBladeAt(s: FolState, root: vec3f, len: f32, seed: f32, lean: vec2f, x: f32) -> FolBlade {
  let b = folBladeBend(s, seed); let m = length(b); var v = lean + b / max(m, 1e-6) * (asin(min(m, 0.95)) / 0.8);
  var th = length(v); let dir = vec3f(v.x, 0.0, v.y) / max(th, 1e-6); th = min(th, 1.25);
  let phi = th * (0.4 + 0.4 * x); let c = len * x * folSinc(th * 0.4 * x); let ta = th * (0.4 + 0.8 * x);
  return FolBlade(root + (dir * sin(phi) + vec3f(0.0, cos(phi), 0.0)) * c, dir * sin(ta) + vec3f(0.0, cos(ta), 0.0), folBendOf(b), folSheenOf(s, b));
}
fn folScrub(base: vec3f, height: f32, seed: f32, p: vec3f, n: vec3f, t: f32) -> FolOut { return folTreeAt(folTreeState(base, height, seed, FOL_SHRUB, t), p, n, 1.0); }
// Distant grass: bend scalar and view-dependent sheen for cards or ground shading.
// xy bend per metre, z gust, w liveness
fn folFarBend(p: vec3f, t: f32) -> vec4f {
/*FAR*/
  let G = folD(0u).z; let wd = folD(2u); let live = wd.w * G * folD(9u).x; let bh = folD(${O.BANK + B_FAR * BANK}u); let r = (bh.xy + folGustRaw(${B_FAR}u, p.xz, t)) * G;
  let g = folGustT(p.xz, t);
  return vec4f(r + wd.xy * (0.05 * live * folCrest(g)) + folForced(p, 0.6, 0.0, t), g, live);
}
fn folBend(p: vec3f, t: f32) -> f32 { return folBendOf(folFarBend(p, t).xy); }
fn folSheen(p: vec3f, toEye: vec3f, t: f32) -> f32 {
  let q = folFarBend(p, t); let e = normalize(toEye.xz + vec2f(1e-5));/*FSHEEN*/
  return folSheenK(length(q.xy), q.z, q.w) + 0.3 * dot(q.xy, e);
}
// Far trees: trunk only, no slipstream. Matches folTree(.., detail 0) away from the track.
fn folTreeFar(base: vec3f, height: f32, seed: f32, species: u32, p: vec3f, n: vec3f, t: f32) -> FolOut {
  var s: FolState; let sp = min(species, 6u);
  if (sp == 6u) { return folTreeAt(folTreeState(base, height, seed, sp, t), p, n, 0.0); }
  let A = folD(${O.SPEC}u + 2u * sp); let H = max(height, 0.2); let wd = folD(2u);
  let fr = folTreeFreq(H) * A.y; let bank = ${B_TREE}u + u32(clamp(floor(log(fr / 0.22) * 7.81416 + 0.5), 0.0, 15.0));
  let G = folD(0u).z; let r = (folD(${O.BANK}u + bank * ${BANK}u).xy + folGustRaw(bank, base.xz, t)) * G; let e = folExc(bank, r);
  s.base = base; s.height = H; s.live = wd.w * G; s.gust = folGustT(base.xz, t); s.b = folD(${O.SPEC + 1}u + 2u * sp);
  s.tip = r * (A.x * (1.0 + 1.2 * (1.0 - smoothstep(2.0, 12.0, H))) * H);
  let bh = folD(${O.BANK + B_BRANCH * BANK}u) * folD(0u).z; s.push = bh.xy + wd.xy * e * (bh.z * 0.8);
/*TFAR*/
  let q = p - base; let tr = folTrunk(s, q.y); let rad = vec3f(q.x, 0.0, q.z);
  return folFinish(s, tr.d + folRot(rad, tr.rot) - rad, tr.rot, n);
}
`;
const COMMON = `
fn folTree(base: vec3f, height: f32, seed: f32, species: u32, p: vec3f, n: vec3f, t: f32) -> FolOut { return folTreeAt(folTreeState(base, height, seed, species, t), p, n, 1.0); }
fn folTreeLod(base: vec3f, height: f32, seed: f32, species: u32, p: vec3f, n: vec3f, detail: f32, t: f32) -> FolOut { return folTreeAt(folTreeState(base, height, seed, species, t), p, n, detail); }
fn folTreeHier(base: vec3f, height: f32, seed: f32, species: u32, limb: FolLimb, p: vec3f, n: vec3f, t: f32) -> FolOut { return folLimbAt(folTreeState(base, height, seed, species, t), limb, p, n, 1.0); }
fn folTreeHierLod(base: vec3f, height: f32, seed: f32, species: u32, limb: FolLimb, p: vec3f, n: vec3f, detail: f32, t: f32) -> FolOut { return folLimbAt(folTreeState(base, height, seed, species, t), limb, p, n, detail); }
fn folGrass(root: vec3f, len: f32, seed: f32, p: vec3f, n: vec3f, t: f32) -> FolOut { return folGrassAt(folGrassFree(root, len, t), root, len, seed, p, n); }
fn folGrassIn(clump: vec3f, clumpSeed: f32, root: vec3f, len: f32, seed: f32, p: vec3f, n: vec3f, t: f32) -> FolOut { return folGrassAt(folGrassState(clump, 0.5, clumpSeed, t), root, len, seed, p, n); }
fn folBlade(clump: vec3f, clumpSeed: f32, root: vec3f, len: f32, seed: f32, lean: vec2f, x: f32, t: f32) -> FolBlade { return folBladeAt(folGrassState(clump, 0.5, clumpSeed, t), root, len, seed, lean, x); }
`;
const T3 = GUST.trunks;
const GUSTY = `
fn folTrunkQ(q: vec4f, f: f32) -> f32 {
  if (f < ${f(T3[1])}) { return mix(q.x, q.y, saturate(log(f / ${f(T3[0])}) / ${f(+Math.log(T3[1] / T3[0]).toFixed(5))})); }
  return mix(q.y, q.z, saturate(log(f / ${f(T3[1])}) / ${f(+Math.log(T3[2] / T3[1]).toFixed(5))}));
}
fn folCanopy(uv: vec2f) -> vec4f { return folTile(u32(folBuf[10u].w) + ${GO.canopy}u, ${GUST.cna}u, ${GUST.cnc}u, uv); }
fn folCanopy2(uv: vec2f) -> vec4f { return folTile(u32(folBuf[10u].w) + ${GO.canopy2}u, ${GUST.cna}u, ${GUST.cnc}u, uv); }
// Each tree meets the gust a little early or late and with its own compliance, so neighbours never move as one.
fn folTreeSway(base: vec3f, fr: f32, seed: f32, t: f32) -> vec2f {
  let uv = folCanopyUV(base.xz, t - seed * 0.8); let amp = folBuf[u32(folBuf[10u].w)].z * folBuf[${GH}u].z * folBuf[0u].z * (0.8 + 0.4 * fract(seed * 5.3));
  return folWorld(vec2f(folTrunkQ(folCanopy(uv), fr) + 0.35, 0.45 * folCanopy2(uv).x)) * amp;
}
fn folOsc2(f: f32, ph: f32, t: f32) -> vec2f {
  let w = folTile(u32(folBuf[10u].w) + ${GO.tex}u, ${GUST.tex}u, ${GUST.tex}u, vec2f(ph * 0.173, ph * 0.291) + vec2f(0.8, 0.6) * (f * t / ${f(GUST.cycles)}));
  return w.zw * 0.75;
}
`;
const SUB = {
  '/*GUST_TREE*/': `{
    let K = folBuf[${GH}u]; let G0 = folBuf[0u].z;
    if (shrub) {
      let m = folMeadow(base.xz, t); let w = folWalk(s.seed, fr, t).xy * (0.25 * m.w + 0.004) * K.y;
      s.tip = (folWorld(vec2f(m.w, 0.3 * m.y) * K.x + w) * G0 + fo + folBuffet(base.xz, fo, s.seed * 6.283, s.seed, t, folD(9u).x)) * H;
      s.gust = m.z; s.vel = vec2f(0.0); s.push = folWorld(vec2f(m.w, 0.3 * m.y)) * K.x * G0 + fo * 0.5;
    } else {
      let uv = folCanopyUV(base.xz, t - s.seed * 0.8); let q = folCanopy(uv); let q2 = folCanopy2(uv);
      let amp = folBuf[u32(folBuf[10u].w)] * G0;
      let sw = folTreeSway(base, fr, s.seed, t) * k; let sw0 = folTreeSway(base, fr, s.seed, t - 0.1) * k;
      s.tip = (sw + fo * (mix(0.01, 0.06, young) * A.x)) * H; s.vel = (sw - sw0) * (10.0 * H);
      s.push = folWorld(vec2f(q.w + 0.45, 0.5 * q2.y)) * (amp.w * K.w) + fo * ((0.3 + 0.7 * young) * 0.5);
      s.gust = clamp(q2.z, 0.0, 1.4);
    }
  }`,
  '/*BRANCH*/': `{
    // limbs across the wind take the full push; limbs along it mostly bob (Habel 2009, eq. 18-19)
    let pl = length(s.push); let pd = s.push / max(pl, 1e-5); let across = abs(dot(side.xz, pd));
    let a2 = select(0.03, 0.03, shrub) * lv * folBuf[${GH + 1}u].x;
    let hz2 = s.push * (0.35 + 0.65 * across) - inertia + (side.xz * 0.6 + wd * 0.3) * (a2 * o2);
    return folSoft(vec3f(hz2.x, a2 * o1 + 0.25 * pl * (1.0 - 0.5 * across), hz2.y) * s.a.z, select(0.22, 0.3, shrub));
  }`,
  '/*TSHEEN*/': ` * folBuf[${GH + 1}u].w`,
  '/*GLINT*/': `glint = clamp(rotB.x * 0.5 + rotB.z * 0.5 + (rotB.y) * 0.6, -0.08, 0.08) * s.b.z * folBuf[${GH + 1}u].w;`,
  '/*GRASS*/': `{
    var s: FolState; let G = folD(0u).z; let m = folMeadow(c.xz, t); let fo = folForced(c, 0.6, 0.0, t);
    let f = clamp(1.25 / sqrt(max(len, 0.15)), 0.8, 2.6) * (0.85 + 0.3 * own);
    let w = folStem(c.xz, fract(ph * 0.159), f, t, m);
    s.base = c; s.height = len; s.t = t; s.seed = ph; s.freq = f; s.gust = m.z; s.live = folD(2u).w * G; s.forced = length(fo);
    s.tip = w * vary + fo * vary + folBuffet(c.xz, fo, ph, own, t, folD(9u).x);
    s.vel = vec2f(0.0); s.push = fo; s.a = vec4f(1.0, 1.0, 0.0, 0.0); s.b = vec4f(0.0);
    return s;
  }`,
  '/*GSHEEN*/': `return folGlint(b, vec2f(0.0)) + 0.3 * min(s.forced, 0.7) * min(s.live, 1.0);`,
  '/*FAR*/': `{ let G = folD(0u).z; let m = folMeadow(p.xz, t); return vec4f(folWorld(m.xy) * (folBuf[${GH}u].x * G) + folForced(p, 0.6, 0.0, t), m.z, folD(2u).w * G); }`,
  '/*FSHEEN*/': ` return folGlint(q.xy, e);`,
  '/*TFAR*/': `s.tip = folTreeSway(base, fr, folHash(seed), t) * (A.x * (1.0 + 1.2 * (1.0 - smoothstep(2.0, 12.0, H))) * H);`,
  '/*GUSTF*/': `return folMeadow(xz, t).z;`,
  '/*AIR*/': `a += w.xy * (u * 1.6 * (folMeadow(p.xz, t).z - 0.5));`,
};
function gusty(src) {
  for (const [k, v] of Object.entries(SUB)) src = src.replace(k, v);
  src = src.replace(
    'fn folForced(p: vec3f, h: f32, shrub: f32, t: f32) -> vec2f {',
    `fn folForced(p: vec3f, h: f32, shrub: f32, t: f32) -> vec2f { let q = folForcedRaw(p, h, shrub, t); return q / sqrt(sqrt(1.0 + dot(q, q) * dot(q, q) / 0.13)); }
fn folForcedRaw(p: vec3f, h: f32, shrub: f32, t: f32) -> vec2f {`,
  );
  return (
    GUST_WGSL +
    GUSTY +
    src.replace(
      'return s.live * (0.22 + 1.4 * e * e) + 14.0 * s.forced; }/*LEVEL*/',
      'return s.live * (0.3 + 1.5 * s.gust * s.gust) + 14.0 * s.forced; }',
    )
  );
}
const PLAIN =
  'fn folOsc2(f: f32, ph: f32, t: f32) -> vec2f { return vec2f(folOsc(f, ph, t), folOsc(f * 1.17, ph + 2.1, t)); }\n' +
  LIVE.replace(
    'let o12 = folOsc2(ft, ph + 3.3, t); let o1 = o12.x; let o2 = o12.y;',
    'let o1 = folOsc(ft, ph, t); let o2 = folOsc(ft * 1.19, ph * 1.37 + 1.0, t);',
  );
export function folWGSL(binding, group = 1, live = true, gusts = false) {
  return `${FOL_API}@group(${group}) @binding(${binding}) var<storage, read> folBuf: array<vec4f>;\n${live ? (gusts ? gusty(LIVE) : PLAIN) : STILL}${COMMON}`;
}
