import { take } from '../../fast/cpu/early.js';
import { unbin } from '../../fast/assets/bin.js';

import { buffer, shader, tex } from '../gpu.js';
import { pass, ubuf, OVER } from './util.js';
import { spdImpact } from '../spd/post/water.js';

export const IMPACT_TUNE = {
  scale: 1.0,
  wave: 0.5,
  cloud: 1.0,
  cloudSize: 1.4,
  depth: 1.1,
  lobes: 1.0,
  froth: 1.0,
  para: 0.3,
  grain: 1.0,
  gain: 1.0,
  swarm: 1.0,
  bubbles: 1.0,
  churn: 1.0,
  fingers: 1.0,
  drops: 1.0,
  peel: 1.0,
  height: 1.0,
  rim: 1.0,
  spark: 1.0,
  sync: 1.0,
  keep: 0.75,
  far: 1.0,
  cool: 0.4,
  own: 1,
  old: 0,
  boil: 0,
  fuse: 1,
};
export const impactTune = (t = {}) => {
  const k = { ...IMPACT_TUNE };
  for (const n in k) if (t['imp_' + n] !== undefined) k[n] = +t['imp_' + n];
  return k;
};

const T = 4,
  WN = 80,
  WF = 96,
  WL = 0.8,
  PN = 40,
  PD = 10,
  PF = 48,
  PS = 0.4,
  PH = 0.24,
  KEYS = 6;
const GW = 96,
  CD = 12;
const LW = GW + PN,
  LH = WN,
  NL = 12,
  DMAX = 1200;
const BINDING = 27,
  TIME_INDEX = 139;
const f = (x) => Number(x).toFixed(5);

const fr = (x) => x - Math.floor(x);
function hash12(x, y) {
  let a = fr(x * 0.1031),
    b = fr(y * 0.1031),
    c = a;
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d;
  b += d;
  c += d;
  return fr((a + b) * c);
}
function n1(x, s) {
  const i = Math.floor(x),
    q = x - i;
  const a = hash12(i, s),
    b = hash12(i + 1, s);
  return a + (b - a) * q * q * (3 - 2 * q) - 0.5;
}
const surgeAt = (b) => n1(b * 7, 41) + 0.6 * n1(b * 19, 42);
const swayAt = (b) => (n1(b * 9, 43) + 0.5 * n1(b * 23, 44)) * 0.014;
const neckAt = (b) => n1(b * 38 + n1(b * 7, 51) * 3, 52) + 0.5 * n1(b * 71, 53);
const rnd = (i, s) => {
  let h = Math.imul(i ^ Math.imul(s, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function swell(t) {
  const x = t / 0.7,
    i = Math.floor(x);
  let s = 0;
  for (let j = i - 1; j <= i + 1; j++) {
    const sg = rnd(j, 21) < 0.5 ? 1 : -1;
    for (let m = 0; m < 2; m++) {
      const d = (x - j - 0.25 - 0.5 * m - (rnd(j * 2 + m, 22) - 0.5) * 0.24) / 0.27;
      s += (m ? -sg : sg) * (0.6 + 0.4 * rnd(j * 2 + m, 23)) * Math.exp(-d * d);
    }
  }
  return s;
}
const sstep = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

const COMPOSE = /* wgsl */ `
struct CU { a: vec4f, b: vec4f, c: vec4f, sway: vec4f, l: array<vec4f, ${NL * 2}> };
@group(0) @binding(0) var<uniform> U: CU;
@group(0) @binding(1) var WV: texture_3d<f32>;
@group(0) @binding(2) var VO: texture_3d<f32>;
@group(0) @binding(3) var RS: sampler;
@group(0) @binding(4) var LS: sampler;
@group(0) @binding(5) var O: texture_storage_3d<rgba8unorm, write>;
fn vol(p: vec3f, fi: i32) -> vec2f {
  let w = (f32(fi) * ${f(PD + 2)} + 1.0 + clamp(p.y, 0.0, 1.0) * ${f(PD)}) / ${f(PF * (PD + 2))};
  return textureSampleLevel(VO, LS, vec3f(p.x, p.z, w), 0.0).rg;
}
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) g: vec3u) {
  let x = i32(g.x); let y = i32(g.y); let z = i32(g.z);
  if (x >= ${LW} || y >= ${LH}) { return; }
  if (x < ${GW}) {
    if (z > 0) { return; }
    let uv = (vec2f(f32(x), f32(y)) + 0.5) / ${f(WN)}; let q = (uv - 0.5) * ${f(WL)};
    let tw = U.a.x + ${f(0.5 / WF)};
    // the field, plus a turned and time-shifted copy whose weight drifts, so no two passes look alike
    let cs = U.b.xy;
    let r = vec2f(cs.x * (uv.x - 0.5) + cs.y * (uv.y - 0.5), -cs.y * (uv.x - 0.5) + cs.x * (uv.y - 0.5)) + 0.5;
    let s0 = (textureSampleLevel(WV, RS, vec3f(clamp(uv, vec2f(0.01), vec2f(0.99)), tw), 0.0).rg * 255.0 - 128.0) / 127.0;
    let s1r = (textureSampleLevel(WV, RS, vec3f(clamp(r, vec2f(0.01), vec2f(0.99)), tw + 0.43), 0.0).rg * 255.0 - 128.0) / 127.0;
    let s1 = vec2f(cs.x * s1r.x - cs.y * s1r.y, cs.y * s1r.x + cs.x * s1r.y);
    var s = (s0 * (1.0 - U.b.z) + s1 * U.b.z) / sqrt((1.0 - U.b.z) * (1.0 - U.b.z) + U.b.z * U.b.z);
    for (var i = 0; i < ${NL}; i++) { let A = U.l[i * 2]; let B = U.l[i * 2 + 1];
      let d = q - A.xz * 0.3; let l = length(d) + 1e-4; let age = B.y; let front = 0.03 + age * 0.27;
      let e = (l - front) / (0.03 + 0.04 * age);
      let sector = smoothstep(0.1, 0.9, dot(d / l, B.zw)) * (0.6 + 0.4 * sin(atan2(d.y, d.x) * 5.0 + B.z * 9.0));
      s += d / l * sin((l - front) * 150.0) * exp(-e * e) * B.x * sector * exp(-age * 1.6) * U.b.w;
    }
    s *= smoothstep(0.39, 0.3, length(q));
    textureStore(O, vec3i(x, y, 0), vec4f((clamp(s * U.a.y, vec2f(-1.0), vec2f(1.0)) * 127.0 + 128.0) / 255.0, 0.0, 1.0));
    return;
  }
  if (y >= ${PN}) { return; }
  let p = (vec3f(f32(x - ${GW}), f32(z), f32(y)) + 0.5) / vec3f(${f(PN)}, ${f(CD)}, ${f(PN)});
  let ft = U.a.x * ${f(PF)}; let f0 = i32(floor(ft)) % ${PF};
  let hf = vec3f(0.5, 0.0, 0.5);
  let qv = hf + (p - hf - vec3f(U.sway.x, 0.0, U.sway.y) * p.y * 2.0) / vec3f(U.sway.z, U.sway.w, U.sway.z);
  var v = mix(vol(qv, f0), vol(qv, (f0 + 1) % ${PF}), fract(ft));
  v *= step(max(abs(qv.x - 0.5), abs(qv.z - 0.5)), 0.5) * (1.0 - smoothstep(0.85, 1.0, qv.y));
  let m = (p - vec3f(0.5, 0.0, 0.5)) * vec3f(U.c.x, U.c.y, U.c.x);
  var lobe = 0.0; var bub = 0.0;
  for (var i = 0; i < ${NL}; i++) { let A = U.l[i * 2]; if (A.w <= 0.0) { continue; }
    let B = U.l[i * 2 + 1]; let sc3 = vec3f(A.w, A.w * 0.85, A.w); let e = B.x * U.c.z;
    let d = (m - A.xyz) / sc3; lobe += e * exp(-dot(d, d));
    let d2 = (m - A.xyz + vec3f(0.0, max(B.y - 0.1, 0.0) * 0.12, 0.0)) / (sc3 * 0.8);
    bub += e * exp(-dot(d2, d2) - B.y * 2.2) * 1.6;
  }
  let r2 = dot(m.xz, m.xz); let core = exp(-r2 / (0.0004 + m.y * 0.008)) * exp(-m.y / (0.1 * U.c.w)) * U.a.w;
  let edge = smoothstep(0.5, 0.38, length(p.xz - 0.5)) * smoothstep(1.0, 0.8, p.y);
  let o = vec2f(v.x * U.a.z + core * 0.55 + lobe * 0.5, v.y * U.a.z + core * 0.3 + bub * 0.6) * edge;
  textureStore(O, vec3i(x, y, z), vec4f(sqrt(saturate(o / 1.5)), 0.0, 1.0));
}`;

const LIGHT = (k) => /* wgsl */ `
fn impLight(amb: vec3f, sun: vec3f) -> vec3f {
  let l = (amb + sun * F.sunDir.y / PI * ${k.boil ? '0.12' : '0.6'}) * vec3f(0.47, 0.5, 0.49);
  return mix(l, luma(l) * vec3f(0.9, 1.0, 1.14), ${f(k.cool)}) / (1.0 + luma(l) * 0.08);
}
`;
const READ = /* wgsl */ `
fn impLoc(d: vec2f, ax: vec2f) -> vec2f { return vec2f(ax.x * d.x + ax.y * d.y, -ax.y * d.x + ax.x * d.y); }
fn impWld(d: vec2f, ax: vec2f) -> vec2f { return vec2f(ax.x * d.x - ax.y * d.y, ax.y * d.x + ax.x * d.y); }
fn impWaves(q: vec2f) -> vec2f {
  let c = clamp((q / ${f(WL)} + 0.5) * ${f(WN)}, vec2f(0.5), vec2f(${f(WN - 0.5)}));
  return (textureSampleLevel(fxImp, linSamp, vec3f(c / vec2f(${f(LW)}, ${f(LH)}), ${f(0.5 / CD)}), 0.0).rg * 255.0 - 128.0) / 127.0;
}
fn impVol(p: vec3f, box: vec2f) -> vec2f {
  let u = vec3f(p.x / box.x + 0.5, p.y / box.y, p.z / box.x + 0.5);
  if (any(u < vec3f(0.0)) || any(u > vec3f(1.0))) { return vec2f(0.0); }
  let c = vec2f(${f(GW)}, 0.0) + clamp(u.xz * ${f(PN)}, vec2f(0.5), vec2f(${f(PN - 0.5)}));
  let s = textureSampleLevel(fxImp, linSamp, vec3f(c / vec2f(${f(LW)}, ${f(LH)}), u.y), 0.0).rg;
  return s * s * 1.5;
}
`;

function poolCode(k) {
  return (
    LIGHT(k) +
    READ +
    /* wgsl */ `
fn impSlope(p: vec2f, s: vec2f) -> vec2f {
  if (M.p[2].z <= 0.0) { return s; }
  let q = impLoc(p - M.p[0].xy, M.p[2].xy) / M.p[2].z; let r = length(q);
  if (r > 0.36) { return s; }
  let near = 1.0 - smoothstep(0.12, 0.36, r);
  return s * mix(1.0, ${f(k.keep)}, near) + impWld(impWaves(q), M.p[2].xy) * near;
}

fn impAdv(q: vec2f, vel: vec2f, t: f32, per: f32, sc: f32, o: f32) -> vec4f {
  let ph = t / per + o; let pb = ph + 0.5;
  let ia = floor(ph); let ib = floor(pb); let a = ph - ia; let b = pb - ib;
  let ja = vec2f(fract(ia * 0.618), fract(ia * 0.377)); let jb = vec2f(fract(ib * 0.291), fract(ib * 0.733)) + 0.5;
  let A = tnoise4((q - vel * (a - 0.5) * per) * sc + ja); let B = tnoise4((q - vel * (b - 0.5) * per) * sc + jb);
  let w = abs(a * 2.0 - 1.0);
  return (mix(A, B, w) - 0.5) * (1.0 + 1.2 * w * (1.0 - w)) + 0.5;
}
fn impCell(p: vec2f) -> vec2f {
  let i = floor(p); let fq = p - i; var d1 = 9.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let g = vec2f(f32(x), f32(y)); let h = hash22(i + g); let r = g + 0.15 + h * 0.7 - fq;
      let dd = dot(r, r) / (0.06 + 0.22 * fract(h.x * 5.7 + h.y));
      if (dd < d1) { d1 = dd; id = fract(h.y * 17.13 + h.x * 3.7); } } }
  return vec2f(sqrt(d1), id);
}
var<private> impFroth: f32 = 0.0;

fn impBoil(q: vec2f, t: f32, afar: f32) -> f32 {
  let per = 0.07; let last = floor(t / per); var acc = 0.0;
  for (var i = 0; i < 10; i++) {
    let n = last - f32(i);
    let h = hash33(vec3f(n, 3.1, 7.7)); let h2 = hash33(vec3f(n, 9.3, 1.3));
    let cl = floor((n + 2.0 * h.x) / 3.0); let hc = hash33(vec3f(cl, 5.5, 2.9));
    let age = t - (n + h.y) * per; let life = 0.3 + 0.35 * h.z;
    if (age < 0.0 || age > life || hc.z < 0.2) { continue; }
    let u = age / life;
    let an = hc.x * 6.2832 + (h2.x - 0.5) * 2.2; let dir = vec2f(cos(an), sin(an));
    let reach = (0.03 + 0.09 * h2.y * (0.5 + hc.y)) * (1.0 + 0.2 * afar);
    let c = dir * (0.012 + reach * (1.0 - exp(-age * 7.0)));
    let rad = (0.022 + 0.022 * h2.z) * (0.7 + 0.8 * u) * (1.0 + 0.25 * afar);
    let d = q - c; let e = vec2f(dot(d, dir) * 1.2, dot(d, vec2f(-dir.y, dir.x)) * 0.85) / rad;
    acc += exp(-dot(e, e)) * smoothstep(0.0, 0.05, age) * (1.0 - u * u) * (0.7 + 0.8 * hc.y);
  }
  return acc;
}

fn impUnder(wp: vec3f, V: vec3f, n: vec3f, dist: f32, light: vec3f, t: f32) -> vec4f {
  impFroth = 0.0;
  if (M.p[2].z <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let box = M.p[3].xy;
  let q = impLoc(wp.xz - M.p[0].xy, M.p[2].xy);
  if (dot(q, q) > box.x * box.x * 0.36 + 0.02) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let I = refract(-V, normalize(mix(vec3f(0.0, 1.0, 0.0), n, 0.3)), 0.7502);
  let dn = max(-I.y, 0.66);
  let Ih = impLoc(I.xz, M.p[2].xy) * (1.0 + ${f(k.para)} * (1.0 - smoothstep(0.15, 0.6, V.y)));
  let deep = clamp(dist * max(V.y, 0.05), 0.01, box.y);
  let pxm = distance(F.camPos.xyz, wp) / (F.proj[1][1] * F.viewport.y * 0.5);
  let gr = min(M.p[3].w, 1.5);
  let near = smoothstep(0.006, 0.002, pxm);
  let afar = smoothstep(0.0012, 0.0034, pxm);
  let rl = length(q); let dir = q / (rl + 0.04);
  let L0 = impAdv(q + Ih * 0.03, dir * 0.24, t, 0.5, 5.0, 0.0);
  let L1 = impAdv((q + Ih * 0.14).yx, dir.yx * 0.14, t, 0.7, 5.0, 0.37);
  let L2 = impAdv(q + Ih * 0.08, dir * 0.18, t, 0.4, 14.0, 0.71);
  var cells = 1.0; var cells2 = 1.0;
  if (near > 0.0) {
    let ph = t / 0.5 + 0.2; let ia = floor(ph); let a = ph - ia; let b = fract(ph + 0.5); let ib = floor(ph + 0.5);
    let ca = impCell(((q + Ih * 0.04) - dir * 0.14 * (a - 0.5) * 0.5) * 260.0 + ia * 7.0);
    let cb = impCell(((q + Ih * 0.04) - dir * 0.14 * (b - 0.5) * 0.5).yx * 240.0 + ib * 5.0);
    let ka = smoothstep(1.15, 0.7, ca.x) * (0.6 + 0.8 * ca.y);
    let kb = smoothstep(1.15, 0.7, cb.x) * (0.6 + 0.8 * cb.y);
    cells = mix(1.0, 0.45 + 1.3 * mix(ka, kb, abs(a * 2.0 - 1.0)), near * min(gr, 1.0));
    let cc = impCell(((q + Ih * 0.1) - vec2f(0.05, 0.07) * (a - 0.5)) * 150.0 + ia * 3.0);
    cells2 = mix(1.0, 0.6 + 0.9 * smoothstep(1.2, 0.6, cc.x) * (0.5 + cc.y), near * sin(PI * a) * min(gr, 1.0));
  }
  const NS = 12;
  let wob0 = (L0.xy - 0.5) * 0.03 * gr; let wob1 = (L1.xy - 0.5) * 0.05 * gr;
  var tr = 1.0; var acc = vec3f(0.0);
  for (var i = 0; i < NS; i++) {
    let u0 = f32(i) / f32(NS); let u1 = f32(i + 1) / f32(NS);
    let z0 = deep * u0 * (0.5 + 0.5 * u0); let z1 = deep * u1 * (0.5 + 0.5 * u1); let zz = 0.5 * (z0 + z1);
    let st = z1 - z0;
    let k = saturate(zz / 0.1);
    let at = q + Ih * (zz / dn) + mix(wob0, wob1, k);
    let v = impVol(vec3f(at.x, zz, at.y), box);
    let dens = v.x + v.y * 0.8;
    if (dens < 0.004) { continue; }
    let lump = smoothstep(0.25, 0.75, mix(L0.z, L1.w, k));
    let m = mix(1.0, (0.15 + 1.8 * lump) * (0.65 + 0.7 * smoothstep(0.3, 0.7, mix(L2.x, L0.w, k))), min(gr, 1.0)) * mix(cells, cells2, smoothstep(0.02, 0.07, zz));
    let o = (1.0 - exp(-dens * dens * (14.0 + 5.0 * afar) * m * st / dn)) * 0.8;
    let att = exp(-(zz * 1.0 + zz / dn) * vec3f(4.2, 3.3, 3.0));
    acc += tr * o * att; tr *= 1.0 - o;
  }
  let soft = 0.6 * (1.0 - tr);
  // froth: rafts where coarse bubbles surface
  let qs = q + wob0 * 0.8;
  let sv = 0.6 * impVol(vec3f(qs.x, 0.02, qs.y), box) + 0.5 * impVol(vec3f(qs.x, 0.05, qs.y), box);
  ${
    k.boil
      ? `  let L3 = impAdv(q, dir * 0.4, t, 0.3, 7.0, 0.13);
  let bl = impBoil(qs + (L3.xy - 0.5) * 0.03, t, afar);
  let raft = (bl * 1.7 + (sv.y * 1.8 + sv.x * 0.9) * 0.4 + 0.5 * exp(-rl * rl / 0.001)) * M.p[3].z * (1.0 + 0.4 * afar) * exp(-rl * rl / (0.03 + 0.01 * afar));
  let clump = smoothstep(0.4, 0.65, L3.w * 0.6 + L2.z * 0.4);

  let Lq = max(raft * (0.1 + 0.3 * afar + (2.2 - 0.1 * afar) * clump) - 0.1, 0.0) * 22.0;
  var fo = saturate(1.0 - 2.77 / (Lq + 3.54) * 1.278);
  let FP = 0.35; let FV = 0.25;`
      : `  let raft = (sv.y * 1.8 + sv.x * 0.9 + 0.5 * exp(-rl * rl / 0.0015)) * M.p[3].z * (1.0 + 0.4 * afar) * exp(-rl * rl / (0.014 + 0.008 * afar));
  let clump = smoothstep(0.38, 0.68, L0.w * 0.55 + L2.z * 0.45);
  //
  var fo = smoothstep(0.12, 0.75, raft * (0.2 + 0.4 * afar + 0.5 * exp(-rl * rl / 0.002) + (1.8 - 0.2 * afar) * clump));
  let FP = 0.6; let FV = 0.12;`
  }
  if (fo > 0.01 && near > 0.0) {
    let ph = t / FP; let ia = floor(ph); let ib = floor(ph + 0.5); let a = ph - ia; let b = fract(ph + 0.5);
    let CS = mix(200.0, 110.0, afar); let ca = impCell((q - dir * FV * (a - 0.5) * FP) * CS + ia * 11.0);
    let cb = impCell((q - dir * FV * (b - 0.5) * FP).yx * CS * 1.1 + ib * 13.0);
    let th = fo * 1.2;
    let ea = smoothstep(1.1, 0.6, ca.x) * (0.6 + 0.4 * smoothstep(0.2, 0.9, ca.x)) * smoothstep(ca.y, ca.y + 0.2, th);
    let eb = smoothstep(1.1, 0.6, cb.x) * (0.6 + 0.4 * smoothstep(0.2, 0.9, cb.x)) * smoothstep(cb.y, cb.y + 0.2, th);
    fo = mix(fo, mix(ea, eb, smoothstep(0.2, 0.8, abs(a * 2.0 - 1.0))) * 0.9 + fo * 0.4, near * 0.85);
  }
  impFroth = saturate(fo);
  return vec4f(light * vec3f(0.93, 0.99, 1.04) * acc * (0.62 + 0.1 * afar) * M.p[2].w, 1.0 - soft);
}
`
  );
}

export function patchPool(m, tune = {}) {
  if (tune.imp === 0 || !m?.wgsl) return false;
  const k = impactTune(tune);
  let s = m.wgsl;
  const steps = [
    [/fn materialSurface\(/, () => poolCode(k) + 'fn materialSurface('],
    [/let sl = slope\(p, t\);/, () => 'let sl = impSlope(p, slope(p, t));'],
    [
      /var under = [^;]*;/,
      (a) => a + ' let iun = impUnder(si.wp, si.v, n, dist, impLight(amb, sun), t); under = under * iun.a + iun.rgb;',
    ],
    [/var c = under \* \(1\.0 - Fr\)/, () => 'var c = under * (1.0 - Fr * (0.55 + 0.45 * iun.a))'],
    [
      /saturate\(foam\) \* 0\.38\);/,
      () =>
        'select(saturate(foam) * 0.38, 0.0, M.p[2].z > 0.0));\n  c = mix(c, impLight(amb, sun) * M.p[2].w, impFroth * 0.62);',
    ],
  ];
  for (const [a, b] of steps) {
    if (!a.test(s)) return false;
    s = s.replace(a, b);
  }
  m.wgsl = s;
  m.impact = true;
  return true;
}

function undelta(src, o, F, rows, cols) {
  const pl = rows * cols,
    out = new Uint8Array(F * pl);
  for (let fi = 0; fi < F; fi++)
    for (let y = 0; y < rows; y++) {
      let a = 0;
      const b = fi * pl + y * cols;
      for (let x = 0; x < cols; x++) {
        a = (a + src[o + b + x]) & 255;
        out[b + x] = fi ? a + out[b + x - pl] : a;
      }
    }
  return out;
}
export async function decodeImpact(buf) {
  const raw = new Uint8Array(
    unbin(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()),
  );
  const dv = new DataView(raw.buffer),
    hl = dv.getUint32(0, true),
    H = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + hl)));
  if (H.T !== T || H.WN !== WN || H.WF !== WF || H.PN !== PN || H.PD !== PD || H.PF !== PF || H.KEYS !== KEYS)
    throw new Error('impact: data layout mismatch');
  let o = 4 + hl;
  const ne = H.groups.reduce((s, g) => s + g[2], 0),
    E = new Float32Array(ne * 8);
  for (let i = 0; i < ne; i++) {
    E[i * 8] = (dv.getUint16(o, true) / 65535) * T;
    for (let j = 1; j < 8; j++) E[i * 8 + j] = (dv.getInt16(o + j * 2, true) / 32767) * 6;
    o += 16;
  }
  const KS = 24,
    TR = new Float32Array(H.NT * KS);
  let longest = 0;
  const starts = new Float32Array(H.NT);
  for (let i = 0; i < H.NT; i++, o += (2 + 3 * KEYS) * 2) {
    TR[i * KS] = starts[i] = (dv.getInt16(o, true) / 32000) * T;
    TR[i * KS + 1] = dv.getInt16(o + 2, true) / 10000;
    longest = Math.max(longest, TR[i * KS + 1]);
    for (let j = 0; j < 3 * KEYS; j++) TR[i * KS + 2 + j] = dv.getInt16(o + 4 + j * 2, true) / 50000;
  }
  const drive = raw.slice(o, o + H.ND);
  o += H.ND;
  for (let i = 0; i < H.NT; i++) TR[i * KS + 20] = raw[o + i] / 255;
  o += H.NT;
  const vq = undelta(raw, o, PF, 2 * PD * PN, PN);
  o += vq.length;
  const pl = PN * PN,
    vol = new Uint8Array(PF * (PD + 2) * pl * 2);
  for (let i = 0; i < PF; i++)
    for (let z = -1; z <= PD; z++) {
      const zz = Math.max(0, Math.min(PD - 1, z)),
        d = (i * (PD + 2) + z + 1) * pl * 2,
        s0 = (i * 2 * PD + zz) * pl,
        s1 = s0 + PD * pl;
      for (let j = 0; j < pl; j++) {
        vol[d + j * 2] = Math.min(255, vq[s0 + j] * 5.31);
        vol[d + j * 2 + 1] = Math.min(255, vq[s1 + j] * 5.31);
      }
    }
  const wv = new Int8Array(undelta(raw, o, WF, WN, WN).buffer),
    waves = new Uint8Array(WF * WN * WN * 2),
    kk = (H.HR / ((2 * WL) / WN)) * 127;
  const q8 = (v) => (v > 255 ? 255 : v < 0 ? 0 : Math.round(v));
  for (let i = 0; i < WF; i++) {
    const b = i * WN * WN;
    for (let y = 1; y < WN - 1; y++)
      for (let x = 1; x < WN - 1; x++) {
        const c = b + y * WN + x;
        waves[c * 2] = q8(128 + (wv[c + 1] - wv[c - 1]) * kk);
        waves[c * 2 + 1] = q8(128 + (wv[c + WN] - wv[c - WN]) * kk);
      }
    for (let x = 0; x < WN; x++)
      for (const c of [x, (WN - 1) * WN + x, x * WN, x * WN + WN - 1])
        waves[(b + c) * 2] = waves[(b + c) * 2 + 1] = 128;
  }
  const G = {};
  for (const [n, base, count, life] of H.groups)
    G[n] = { base, count, life, t: Float32Array.from({ length: count }, (_, i) => E[(base + i) * 8]) };
  G.swarm = { base: 0, count: H.NT, life: longest + 0.001, t: starts };
  return { ...H, E, TR, G, drive, vol, waves };
}
let cached;
export const loadImpact = (url) =>
  url
    ? fetch(url)
        .then((r) => r.arrayBuffer())
        .then(decodeImpact)
    : (cached ||= take('impact', () =>
        fetch(new URL('../../assets/effects/impact.bin', import.meta.url)).then((r) => {
          if (!r.ok) throw new Error('impact: missing data');
          return r.arrayBuffer();
        }),
      ).then(decodeImpact));

function liveRange(g, t, m = 1) {
  const lo = (x) => {
    let a = 0,
      b = g.count;
    while (a < b) {
      const m = (a + b) >> 1;
      if (g.t[m] < x) a = m + 1;
      else b = m;
    }
    return a;
  };
  const e = lo(t + 1e-4),
    s0 = t - g.life * m;
  if (s0 >= 0) {
    const s = lo(s0);
    return [s, e - s];
  }
  const s = lo(s0 + T);
  return [s % g.count, g.count - s + e];
}

const HEAD = `struct IU { o: vec4f, ax: vec4f, k: vec4f, box: vec4f, g0: vec4f };`;
const SPRITES = (k) =>
  LIGHT(k) +
  READ +
  /* wgsl */ `
struct VO {
  @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) c: vec4f, @location(2) s: vec4f, @location(3) h: vec4f
};
fn toW3(p: vec3f) -> vec3f { let w = impWld(p.xz, U.ax.xy); return vec3f(w.x, p.y, w.y); }
fn camR() -> vec3f { return vec3f(F.view[0].x, F.view[1].x, F.view[2].x); }
fn camU() -> vec3f { return vec3f(F.view[0].y, F.view[1].y, F.view[2].y); }
fn hs(i: u32) -> f32 {
  var s = i * 747796405u + 2891336453u; s = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return f32(((s >> 22u) ^ s) >> 8u) / 16777216.0;
}
fn key(j: u32, i: u32) -> vec3f {
  let b = j * 24u + 2u + i * 3u;
  return vec3f(TR[b / 4u][b % 4u], TR[(b + 1u) / 4u][(b + 1u) % 4u], TR[(b + 2u) / 4u][(b + 2u) % 4u]);
}
fn sunAt() -> f32 { return ssvQuick(U.o.xyz + vec3f(0.0, 0.06, 0.0)); }
fn roofAt(amb: vec3f) -> vec3f {
  var best = -1; var bd = 2.0; var e = mix(vec3f(luma(amb)), amb, 0.4) * 2.2 + skyRadiance(vec3f(0.0, 1.0, 0.0)) * 0.22;
  for (var i = 0; i < 4; i++) {
    if (f32(i) >= F.ext[12].x) { break; }
    let l = distance(F.ext[8 + i].xyz, U.o.xyz); if (l < bd) { bd = l; best = i; }
  }
  if (best >= 0) {
    e = mix(e, textureSampleLevel(fxEnvC, linSamp, fxOct(normalize(vec3f(0.3, 1.0, 0.2))), best, 3.5).rgb, 0.5);
  }
  return e;
}
fn quad(vi: u32) -> vec2f {
  var c = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  return c[vi];
}

const SUB = 2u;
@vertex fn vsSub(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; o.pos = vec4f(9.0, 9.0, 0.5, 1.0);
  let j = (u32(U.g0.x) + ii / SUB) % u32(U.g0.y); let A = TR[j * 6u]; let big = TR[j * 6u + 5u].x;
  let a = fract((U.o.w - A.x) / ${f(T)} + 1.0) * ${f(T)}; if (a >= A.y) { return o; }
  let id = j * 7u + ii % SUB; let r1 = hs(id * 3u); let r2 = hs(id * 3u + 1u); let r3 = hs(id * 3u + 2u);
  let on = saturate((U.k.x * U.ax.z * 1.05 - hs(id + 99991u)) * 6.0); if (on <= 0.0) { return o; }
  let hold = 0.18 * big; let u = min(a / (A.y * (1.0 - hold)), 1.0); let kf = pow(u, 0.66667) * ${f(KEYS - 1)};
  let i0 = min(u32(kf), ${KEYS - 2}u);
  var p = mix(key(j, i0), key(j, i0 + 1u), kf - f32(i0));
  let sx = U.box.x / ${f(PS)}; let sy = U.box.y / ${f(PH)};
  let spread = select(0.004 + 0.03 * sqrt(a), 0.0, ii % SUB == 0u);
  var off = (vec3f(r1, r2, r3) - 0.5) * 2.0 * spread;
  off.x += 0.0015 * sin(a * 40.0 + r2 * 6.0);
  p = p * vec3f(sx, sy, sx) + off;
  let d = max(p.y, 0.004);
  let W = U.o.xyz + toW3(vec3f(p.x, -d, p.z)); let C = F.camPos.xyz; let Hc = C.y - U.o.y;
  if (Hc < 0.02) { return o; }
  let hv = W.xz - C.xz; let Dh = length(hv) + 1e-4;
  var ah = Dh * Hc / (Hc + d * 0.75);
  for (var i = 0; i < 2; i++) {
    let sa = ah / sqrt(ah * ah + Hc * Hc); let sw = sa * 0.7502;
    let ex = 1.0 + ${f(k.para)} * (1.0 - smoothstep(0.15, 0.6, Hc / sqrt(ah * ah + Hc * Hc)));
    ah = max(Dh - ex * d * sw / sqrt(1.0 - sw * sw), 0.0);
  }
  let Ep = vec3f(C.x + hv.x / Dh * ah, U.o.y, C.z + hv.y / Dh * ah);
  let toE = Ep - C; let le = length(toE); let Vd = toE / le; let path = length(vec2f(Dh - ah, d));
  let P = Ep + Vd * path;
  let vc = (F.view * vec4f(P, 1.0)).xyz; let z = -vc.z; if (z < 0.1) { return o; }
  let px = z / (F.proj[1][1] * F.viewport.y * 0.5);
  let rr = length(p.xz);
  let r = 0.0009 * exp2(select(r1 * r1, min(0.3 * r1 + 0.8 * big, 1.1), ii % SUB == 0u) * 2.1) * (0.8 + 2.4 * min(rr, 0.15)) * max(U.k.x, 1.0);
  let R = max(r, px * 1.1);
  let life = on * smoothstep(0.0, 0.04, a) * smoothstep(0.0, 0.12, A.y - a);
  let sh = sunAt(); let amb = probeAmbient(U.o.xyz, vec3f(0.0, 1.0, 0.0)).rgb;
  let li = impLight(amb, F.sunColor.rgb * F.skyHorizon.rgb * sh) * U.k.z;
  let att = exp(-(d + path) * 4.0);
  let NoV = -Vd.y; let thru = 1.0 - (0.025 + 0.975 * pow(1.0 - NoV, 5.0)) * 0.7;
  let lv = impVol(vec3f(p.x, d, p.z), U.box.xy); let here = lv.x + lv.y;
  let cov = min(1.0, pow(r / R, 1.6)) * smoothstep(0.01, 0.12 + 0.12 * r2, here);
  let q = quad(vi);
  o.pos = F.proj * vec4f(vc.xy + q * R, vc.z, 1.0);
  let ce = F.viewProj * vec4f(Ep - Vd * 0.01, 1.0); o.pos.z = ce.z / ce.w * o.pos.w;
  o.q = q;
  o.c = vec4f(li * vec3f(0.86, 0.97, 1.08) * (0.55 + 0.9 * r3), 0.5 * att * thru * life * cov * 1.3);
  o.s = vec4f(0.0, saturate(r / px / 3.0), r2, 0.0);
  return o;
}
@vertex fn vsTop(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; o.pos = vec4f(9.0, 9.0, 0.5, 1.0);
  let A = S[ii * 3u]; let B = S[ii * 3u + 1u]; let C = S[ii * 3u + 2u];
  let kind = B.w;
  let vc = (F.view * vec4f(A.xyz, 1.0)).xyz; let z = -vc.z; if (z < 0.1) { return o; }
  let px = z / (F.proj[1][1] * F.viewport.y * 0.5);
  let R = max(A.w, px * 0.9);
  let q = quad(vi);
  let sh = sunAt(); let amb = probeAmbient(U.o.xyz, vec3f(0.0, 1.0, 0.0)).rgb;
  let sun = F.sunColor.rgb * F.skyHorizon.rgb * sh;
  let li = impLight(amb, sun) * U.k.z; let roof = roofAt(amb);
  if (kind < 0.5) {
    o.pos = F.viewProj * vec4f(A.xyz + camR() * q.x * R + camU() * q.y * R * 0.75 + vec3f(0.0, R * 0.3, 0.0) + normalize(F.camPos.xyz - A.xyz) * 0.01, 1.0);
    o.c = vec4f(li * 0.8, 0.6 * C.x * A.w * A.w / (R * R));
    o.h = vec4f(roof * U.k.y * 0.5 + sun * 0.03 * U.k.y, 0.0);
  } else if (kind > 1.5) {
    o.pos = F.viewProj * vec4f(A.xyz + camR() * q.x * R + camU() * q.y * R * 0.65 + normalize(F.camPos.xyz - A.xyz) * 0.015, 1.0);
    o.c = vec4f(li * (0.9 + 0.35 * C.w), 0.55 * C.x * A.w / R);
  } else {
    let sg = (F.view * vec4f(B.xyz, 0.0)).xy; let L = length(sg);
    let ax = select(vec2f(0.0, 1.0), sg / max(L, 1e-6), L > 1e-6); let sd = vec2f(ax.y, -ax.x);
    let off = ax * q.y * (L + R) + sd * q.x * R;
    o.pos = F.proj * vec4f(vec3f(vc.xy + off, vc.z + 0.012), 1.0);
    let cov = max(A.w / R, 0.3) * A.w / R / (1.0 + 0.5 * L / R);
    o.c = vec4f(li * (0.25 + C.z), 0.32 * C.x * max(cov, 0.12));
    o.h = vec4f(roof * U.k.y * 0.2 + (roof * 0.5 + sun * 0.2) * C.y * U.k.w, 0.0);
  }
  o.q = q; o.s = vec4f(kind + 1.0, saturate(A.w / px / 3.0), C.w, 0.0);
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let d2 = dot(i.q, i.q); if (d2 > 1.0) { discard; } let d = sqrt(d2);
  let edge = 1.0 - smoothstep(0.75, 1.0, d);
  let hl = exp(-dot(i.q - vec2f(-0.3, 0.4), i.q - vec2f(-0.3, 0.4)) * 12.0);
  let ring = smoothstep(0.3, 0.85, d);
  let crisp = i.s.y;
  if (i.s.x < 0.5) {
    let body = mix(1.0 - d2, (0.35 + 0.9 * ring) * edge + hl * 1.2, crisp);
    let a = saturate(i.c.a * body);
    return vec4f(i.c.rgb * a, a * 0.6);
  }
  if (i.s.x < 1.5) {
    let body = mix((1.0 - d2) * 0.6, (0.12 + ring * (0.35 + 0.5 * saturate(i.q.y * 0.6 + 0.4))) * edge, crisp);
    let a = saturate(i.c.a * body); let g = (hl * 0.8 + ring * 0.15) * i.c.a * edge;
    return vec4f(min(i.c.rgb * a + i.h.rgb * g, vec3f(200.0)), saturate(a + g * 0.3));
  }
  if (i.s.x > 2.5) {
    let an = i.s.z * 6.283; let cs = vec2f(cos(an), sin(an));
    let p = vec2f(cs.x * i.q.x - cs.y * i.q.y, cs.y * i.q.x + cs.x * i.q.y);
    let b = max(max(1.0 - length(p - vec2f(0.35, 0.1)) / 0.42, 1.0 - length(p - vec2f(-0.3, 0.3)) / 0.36), 1.0 - length(p - vec2f(-0.1, -0.4)) / 0.4);
    let body = mix((1.0 - d2) * 1.1, 0.3 * (1.0 - d2) + 0.75 * smoothstep(0.0, 0.8, b) * smoothstep(1.0, 0.5, d), saturate(crisp * 2.0));
    let a = saturate(i.c.a * body);
    return vec4f(i.c.rgb * (0.95 + 0.12 * i.q.y) * a, a * 0.9);
  }
  let body = mix(1.0 - d2, (0.3 + 0.9 * ring) * edge, crisp);
  let a = saturate(i.c.a * body);
  return vec4f(min((i.c.rgb + i.h.rgb) * a, vec3f(200.0)), a);
}`;

export class Impact {
  constructor(r, at, opts = {}) {
    this.r = r;
    this.d = r.device;
    this.ok = false;
    this.pools = opts.pools || [];
    this.live = !!opts.live;
    this.tune = impactTune(r.opts.tune || {});
    this.place(at);
    const depth = { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater' };
    const spec = ['u:U:IU', 's:TR:array<vec4f>', 's:S:array<vec4f>'],
      code = SPRITES(this.tune);
    this.Psub = pass(r, 'fxImpactSub', spec, code, { head: HEAD, vs: 'vsSub', blend: OVER, depth });
    this.Ptop = pass(r, 'fxImpactTop', spec, code, { head: HEAD, vs: 'vsTop', blend: OVER, depth });
    const cp = r.device.createComputePipelineAsync({
      label: 'fxImpactCompose',
      layout: 'auto',
      compute: { module: shader(this.d, COMPOSE, 'fxImpactCompose'), entryPoint: 'main' },
    });
    this.ready = Promise.all([loadImpact(opts.url), cp])
      .then(([D, c]) => this._init(D, c))
      .catch((e) => console.error('error impact:', e));
    r.post.ready = Promise.all([r.post.ready, this.ready]);
    spdImpact(this);
  }
  place(S) {
    this.at = (
      S.at ||
      S.to || [
        S.from[0] + S.v0[0] * S.time,
        S.from[1] + S.v0[1] * S.time - 4.905 * S.time ** 2,
        S.from[2] + S.v0[2] * S.time,
      ]
    ).slice();
    const [x, z] = S.dir ? (S.dir.length === 3 ? [S.dir[0], S.dir[2]] : S.dir) : S.v0 ? [S.v0[0], S.v0[2]] : [1, 0],
      l = Math.hypot(x, z) || 1;
    this.dir = [x / l, z / l];
    this.travel = S.travel ?? S.time ?? 0.485;
    this.speed = S.v0 ? Math.hypot(S.v0[0], S.v0[2]) : S.speed || 0.3;
  }
  landing() {
    return this.at;
  }
  attach(liq) {
    if (this.tune.fuse && liq?.setExtra) {
      this.liq = liq;
      liq.setExtra(DMAX);
    }
  }
  async _init(D, cpipe) {
    await Promise.all([this.Psub.ready, this.Ptop.ready]);
    if (!this.Psub.pipe || !this.Ptop.pipe || this.dead) return;
    const d = this.d,
      U = GPUTextureUsage;
    this.D = D;
    this.cp = cpipe;
    this.wt = tex(d, WN, WN, 'rg8unorm', U.TEXTURE_BINDING | U.COPY_DST, {
      depth: WF,
      dimension: '3d',
      label: 'fxImpactWaves',
    });
    this.vt = tex(d, PN, PN, 'rg8unorm', U.TEXTURE_BINDING | U.COPY_DST, {
      depth: PF * (PD + 2),
      dimension: '3d',
      label: 'fxImpactVol',
    });
    d.queue.writeTexture({ texture: this.wt }, D.waves, { bytesPerRow: WN * 2, rowsPerImage: WN }, [WN, WN, WF]);
    d.queue.writeTexture({ texture: this.vt }, D.vol, { bytesPerRow: PN * 2, rowsPerImage: PN }, [
      PN,
      PN,
      PF * (PD + 2),
    ]);
    this.ot = tex(d, LW, LH, 'rgba8unorm', U.TEXTURE_BINDING | U.STORAGE_BINDING, {
      depth: CD,
      dimension: '3d',
      label: 'fxImpactLive',
    });
    this.cu = new Float32Array(16 + NL * 8);
    this.cb = ubuf(d, this.cu.byteLength);
    const rep = d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeW: 'repeat' }),
      lin = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.cg = d.createBindGroup({
      layout: cpipe.getBindGroupLayout(0),
      entries: [{ buffer: this.cb }, this.wt.createView(), this.vt.createView(), rep, lin, this.ot.createView()].map(
        (resource, binding) => ({ binding, resource }),
      ),
    });
    this.tb = buffer(d, D.TR, GPUBufferUsage.STORAGE, 'fxImpactTracks');
    this.sb = d.createBuffer({ size: DMAX * 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.S = new Float32Array(DMAX * 12);
    this.X = new Float32Array(DMAX * 12);
    this.u = new Float32Array(24);
    this.ub = ubuf(d, 96);
    if (this.r.ext?.some((e) => e.binding === BINDING)) this.r.setExt(BINDING, this.ot.createView());
    this.ok = true;
  }
  _b(t) {
    return t - this.travel + 20;
  }
  arrival(t) {
    const k = this.live ? this.tune.sync : 0,
      D = this.D,
      b = this._b(t);
    const own = D.drive[Math.min(D.ND - 1, Math.floor(fr(t / T) * D.ND))] / 80;
    const lv = 1 + 1.3 * surgeAt(b) + 0.8 * neckAt(b) + 0.7 * swell(t) + 0.35 * n1(t * 1.3, 77);
    return Math.max(
      0.1,
      k > 0
        ? 1 + (own - 1) * 0.6 + (lv - 1) * k
        : 1 + (own - 1) + (0.7 * swell(t) + 0.35 * n1(t * 1.3, 77)) * this.tune.sync,
    );
  }
  burstAt(t) {
    const i = Math.floor(t * 32),
      c = (this._bc ||= new Map());
    let v = c.get(i);
    if (v === undefined) {
      if (c.size > 400) c.clear();
      c.set(i, (v = this.arrival((i + 0.5) / 32)));
    }
    return v;
  }
  prepare(enc) {
    if (!this.ok) return;
    const t = this.r.frameData[TIME_INDEX],
      k = this.tune,
      c = this.cu,
      sc = Math.max(k.scale, 0.05);
    const cw = PS * sc * k.cloudSize,
      cd = PH * k.depth;
    let slow = 0;
    for (let i = 0; i < 4; i++) slow += this.arrival(t - 0.08 - i * 0.12) / 4;
    const ang = 1.3;
    c.set([
      fr(t / T),
      k.wave,
      k.cloud * 0.95 * (0.62 + 0.42 * Math.min(1.9, slow * slow)),
      k.cloud * Math.min(1.8, this.arrival(t - 0.03)),
      Math.cos(ang),
      Math.sin(ang),
      0.45 + 0.4 * n1(t * 0.45, 81),
      0.16 * k.lobes,
      cw,
      cd,
      k.lobes * k.cloud,
      k.depth,
    ]);
    const br = Math.min(1.22, Math.max(0.85, 1 + 0.3 * (slow - 1)));
    c.set([0.4 * n1(t * 2.2, 91), 0.4 * n1(t * 2.2, 92), br, br], 12);
    const per = 1.3 / NL,
      last = Math.floor(t / per);
    for (let i = 0; i < NL; i++) {
      const n = last - i,
        t0 = (n - rnd(n, 1) * 0.8) * per,
        age = t - t0,
        b = this._b(t0);
      const e = Math.min(1.8, Math.max(0, (this.arrival(t0) - 0.55) * 1.6 + (rnd(n, 2) - 0.45) * 1.4));
      const a = rnd(n, 3) * 6.2832,
        reach = (0.03 + 0.075 * rnd(n, 4)) * k.cloudSize * sc,
        deep = (0.06 + 0.08 * rnd(n, 5)) * k.depth * (0.7 + 0.3 * e);
      const out = reach * (1 - Math.exp(-age * 3.2)),
        down = deep * (1 - Math.exp(-age * 12));
      const y = Math.max(0.015, down - Math.max(0, age - 0.2) * 0.14 * k.depth);
      const rad = (0.016 + 0.04 * Math.sqrt(age)) * sc;
      const w = e * 1.35 * sstep(0, 0.04, age) * (1 - sstep(0.45, 1.15, age));
      c.set(
        [
          Math.cos(a) * out,
          y,
          Math.sin(a) * out + (this.live ? swayAt(b) : 0),
          e > 0 ? rad : 0,
          w * (0.6 + 0.6 * Math.exp(-age * 2)),
          age,
          Math.cos(a),
          Math.sin(a),
        ],
        16 + i * 8,
      );
    }
    this.d.queue.writeBuffer(this.cb, 0, c);
    const cpass = enc.beginComputePass({ label: 'fxImpact' });
    cpass.setPipeline(this.cp);
    cpass.setBindGroup(0, this.cg);
    cpass.dispatchWorkgroups(LW / 8, Math.ceil(LH / 8), CD);
    cpass.end();
    const v = new Float32Array(16);
    v.set([this.at[0], this.at[2], 0, 0, 0, 0, 0, 0, this.dir[0], this.dir[1], sc, k.gain, cw, cd, k.froth, k.grain]);
    for (const p of this.pools)
      if (p.material.impact) {
        const P = p.material.params;
        v[2] = P[2] * k.far;
        v[3] = P[3];
        v.set(P.slice(4, 8), 4);
        this.d.queue.writeBuffer(p.mbuf, 0, v);
      }
    this._events(t);
    const lt = fr(t / T) * T,
      [s0, n0] = liveRange(this.D.G.swarm, lt);
    this.nSub = k.swarm > 0 ? n0 * 2 : 0;
    this.u.set([
      ...this.at,
      lt,
      this.dir[0],
      this.dir[1],
      Math.min(1.15, 0.45 + 0.55 * slow * slow),
      0,
      k.swarm,
      k.rim,
      k.gain,
      k.spark,
      cw,
      cd,
      0,
      0,
      s0,
      this.D.NT,
      0,
      0,
    ]);
    this.d.queue.writeBuffer(this.ub, 0, this.u);
    if (this.nS) this.d.queue.writeBuffer(this.sb, 0, this.S, 0, this.nS * 12);
  }
  _events(t) {
    const { E, G } = this.D,
      k = this.tune,
      [ox, oy, oz] = this.at,
      [fx, fz] = this.dir,
      sc = k.scale,
      lt = fr(t / T) * T;
    const S = this.S,
      X = this.X;
    let ns = 0,
      nx = 0;
    const each = (name, amt, fn) => {
      if (amt <= 0) return;
      const g = G[name],
        [s, n] = liveRange(g, lt, name === 'bubble' || name === 'peel' ? 1 : 1.45 * Math.min(k.height, 2));
      for (let i = 0; i < n; i++) {
        const id = g.base + ((s + i) % g.count),
          o = id * 8,
          a = fr((lt - E[o]) / T) * T;
        fn(o, a, id, t - a);
      }
    };
    const push = (L, n, x, y, z, r, bx, by, bz, w, p0, p1, p2, p3) => {
      const o = n * 12;
      L[o] = ox + fx * x - fz * z;
      L[o + 1] = oy + y;
      L[o + 2] = oz + fz * x + fx * z;
      L[o + 3] = r;
      L[o + 4] = fx * bx - fz * bz;
      L[o + 5] = by;
      L[o + 6] = fz * bx + fx * bz;
      L[o + 7] = w;
      L[o + 8] = p0;
      L[o + 9] = p1;
      L[o + 10] = p2;
      L[o + 11] = p3;
    };
    const splash = (x, y, z, r, vx, vy, vz, w, air, gl, blur) => {
      if (this.liq) {
        if (nx < DMAX) push(X, nx++, x, y, z, r, vx, vy, vz, w, air, gl, blur, 0);
      } else if (ns < DMAX)
        push(S, ns++, x, y, z, r, vx * 0.004 * blur, vy * 0.004 * blur, vz * 0.004 * blur, 1, w, gl, air, 0);
    };
    const side = (t0) => (this.live ? swayAt(this._b(t0)) * Math.min(1, k.sync) : 0);
    const live = (t0) => this.burstAt(t0);
    const share = (t0, id, amt) => rnd(id, 11) < amt * 0.65 * Math.min(1.5, Math.max(0.35, live(t0) * 1.4 - 0.4));
    const bs = sc * k.cloudSize;
    each('bubble', k.bubbles, (o, a, id) => {
      const L = E[o + 7];
      if (a > L || rnd(id, 5) > k.bubbles * 1.4 * Math.exp(-Math.hypot(E[o + 1], E[o + 2]) / 0.06)) return;
      const m = (1 - Math.exp(-a * 1.5)) / 1.5,
        r = E[o + 3] * sstep(0, 0.1, a) * Math.max(1, k.bubbles);
      if (ns < DMAX)
        push(
          S,
          ns++,
          (E[o + 1] + E[o + 4] * m) * bs,
          0,
          (E[o + 2] + E[o + 6] * m) * bs,
          r,
          0,
          0,
          0,
          0,
          1 - sstep(L - 0.08, L, a),
          0,
          0,
          E[o + 5],
        );
    });
    each('churn', k.churn, (o, a, id, t0) => {
      if (a > E[o + 7] * k.height * 1.45) return;
      const hm = 0.8 + 0.3 * Math.min(Math.max(live(t0), 0.3), 1.6),
        vy = E[o + 5] * k.height * hm,
        L = (2 * vy) / 9.81;
      if (a > L || !share(t0, id, k.churn * 0.65)) return;
      const u = a / L,
        y = Math.max(vy * a - 4.905 * a * a, 0) + 0.004;
      splash(
        E[o + 1] * sc + E[o + 4] * a,
        y,
        E[o + 2] * sc + E[o + 6] * a + side(t0),
        0.0052 *
          E[o + 3] *
          sc *
          (0.5 + 0.6 * Math.sin(Math.PI * (0.15 + 0.75 * u))) *
          Math.min(1.5, Math.max(1, k.churn)),
        E[o + 4] * 1.5,
        Math.max(vy - 9.81 * a, -0.3),
        E[o + 6] * 1.5,
        0.75,
        0.55 * (1 - 0.5 * u),
        0,
        1.1,
      );
    });
    each('churn', k.churn, (o, a, id, t0) => {
      const L = E[o + 7] * 1.4;
      if (a > L || !share(t0 + 0.01, id, k.churn * 0.7) || ns >= DMAX) return;
      const u = a / L,
        y = 0.003 + 0.01 * Math.min(live(t0), 1.6) * E[o + 3] * Math.sin(Math.PI * u) * k.height;
      push(
        S,
        ns++,
        E[o + 1] * sc + E[o + 4] * a * 2.2,
        y,
        E[o + 2] * sc + E[o + 6] * a * 2.2 + side(t0),
        0.0075 * E[o + 3] * sc * (0.6 + 0.5 * u),
        0,
        0,
        0,
        2,
        Math.sin(Math.PI * u) ** 0.7,
        0,
        0,
        rnd(id, 8),
      );
    });
    const power = (t0) => k.height * (0.8 + 0.25 * Math.min(Math.max(live(t0), 0.3), 1.6));
    each('finger', k.fingers, (o, a, id, t0) => {
      if (a > E[o + 7] * k.height * 1.4) return;
      const pw = power(t0),
        L = E[o + 7] * pw;
      if (a > L || !share(t0, id, k.fingers * 0.8)) return;
      const vy = E[o + 5] * pw,
        u = a / L,
        sd = side(t0);
      for (let i = 0; i < 2; i++) {
        const lag = a * (1 - i * 0.35 * (1 - u)),
          y = vy * lag - 4.905 * lag * lag;
        if (y < 0) continue;
        splash(
          E[o + 1] * sc + E[o + 4] * lag,
          y,
          E[o + 2] * sc + E[o + 6] * lag + sd,
          0.0034 * E[o + 3] * (1 - 0.2 * i) * (1 - 0.6 * sstep(0.5, 1, u)),
          E[o + 4],
          vy - 9.81 * lag,
          E[o + 6],
          0.7,
          0.25 * (1 - u),
          0,
          1.0,
        );
      }
    });
    each('drop', k.drops, (o, a, id, t0) => {
      if (a > E[o + 7] * k.height * 1.4) return;
      const pw = power(t0);
      if (a > E[o + 7] * pw || !share(t0, id, k.drops * 0.95)) return;
      const vy = E[o + 5] * pw,
        y = vy * a - 4.905 * a * a;
      if (y < 0) return;
      const gl = rnd(id, 3) > 0.7 ? k.spark * (0.5 + 0.5 * Math.sin(t * 70 + id)) : 0;
      splash(
        E[o + 1] * sc + E[o + 4] * a * 0.8,
        y,
        E[o + 2] * sc + E[o + 6] * a * 0.8 + side(t0),
        E[o + 3] * 1.2,
        E[o + 4] * 0.8,
        vy - 9.81 * a,
        E[o + 6] * 0.8,
        0.85,
        0.15,
        gl,
        1.0,
      );
    });
    const drop = (4.905 * this.travel ** 2) / 1.17;
    each('peel', k.peel, (o, a, id, t0) => {
      const vy = E[o + 5] * Math.sqrt(drop),
        h0 = E[o + 7] * drop,
        y = h0 + vy * a - 4.905 * a * a;
      if (y < 0 || !share(t0 + 0.08, id, k.peel)) return;
      const tl = (vy + Math.sqrt(vy * vy + 19.62 * h0)) / 9.81;
      const x0 = -(tl - a) * this.speed;
      splash(
        x0 + E[o + 1] + E[o + 4] * a,
        y,
        E[o + 2] + E[o + 6] * a + side(t0 + tl),
        E[o + 3] * sstep(0, 0.03, a),
        E[o + 4] + this.speed,
        vy - 9.81 * a,
        E[o + 6],
        0.8,
        0.04,
        rnd(id, 3) > 0.93 ? k.spark * 0.6 : 0,
        1.8,
      );
    });
    this.nS = ns;
    this.liq?.setExtraData(X, nx);
  }
  _pass(enc, P, n) {
    const r = this.r,
      p = enc.beginRenderPass({
        colorAttachments: [{ view: r.post.lit.v, loadOp: 'load', storeOp: 'store' }],
        depthStencilAttachment: { view: r.dview, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
    p.setPipeline(P.pipe);
    p.setBindGroup(0, r.frameBG);
    p.setBindGroup(1, P.memo([this.ub, this.tb, this.sb]));
    p.draw(6, n);
    p.end();
  }
  drawUnder(enc) {
    if (this.ok && this.nSub) this._pass(enc, this.Psub, this.nSub);
  }
  draw(enc) {
    if (this.ok && this.nS) this._pass(enc, this.Ptop, this.nS);
  }
  dispose() {
    this.dead = true;
    this.ok = false;
    for (const x of [this.wt, this.vt, this.ot, this.cb, this.tb, this.sb, this.ub]) x?.destroy();
  }
}
