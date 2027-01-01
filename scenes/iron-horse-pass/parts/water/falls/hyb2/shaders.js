export const KNOBS = {
  dens: 1.5,
  bright: 2.3,
  kids: 11,
  debug: 0,
  only: 0,
  scale: 38,
  speed: 14.5,
  comp: 0,
  fill: 0.84,
  core: 0.08,
  gap: 0.45,
  edgeGap: 0.2,
  crisp: 0.2,
  gapT: 1.3,
  body: 1.15,
  strand: 1.5,
  relief: 1.3,
  con: 1.3,
  shade: 0.8,
  wet: 1.05,
  clear: 1,
  clearL: 1.3,
  tear: 1,
  soft: 0.85,
  chord: 0.013,
  cut: 0.8,
  rad: 1.25,
  smooth: 1.2,
  dark: 0.6,
  glass: 1,
  gloss: 1.4,
  refr: 1,
  fringe: 1.1,
  low: 0.12,
  spray: 1,
  streak: 1.2,
  grain: 1,
  swell: 1,
  pulse: 0.6,
  packet: 1,
  form: 1.4,
  shadow: 1.5,
  bounce: 0.5,
  sun: 1,
  side: 1.2,
  tilt: 0.45,
  knee: 1.1,
  cool: 0.2,
  vel: 1,
  res: 1,
  strc: 0.5,
  bulge: 1,
  milk: 0.6,
  rim: 0.5,
  deep: 1.1,
  surge: 0.85,
  occ: 1,
  layer: 2.5,
  mean: 0.65,
  lip: 1,
  par: 0.05,
  drift: 0.12,
  tex: 1.1,
  far: 0.9,
  top: 1,
  gapL: 0.92,
  rblur: 0.4,
  iso: 1,
  round: 0.5,
  norm: 1.0,
  sheen: 1,
  glint: 0.5,
  flux: 0.8,
  hide: 0.4,
  rimF: 0.65,
  calm: 0.2,
  seam: 0.4,
  amp: 1.1,
  streamL: 0.4,
  inner: 0.4,
  keyY: -0.9,
  keyX: 0.8,
  lodB: -1.0,
  turn: 0.42,
  gapW: 1.2,
  shift: 0.9,
  open: 1,
  outer: 1.0,
  big: 0.28,
  flowW: 0.45,
  crest: 1,
  iso2: 0.3,
  dome: 0.4,
  seam2: 0.65,
  pk: 0.72,
  pkT: -0.2,
  lowD: 0.5,
  darkS: 1.6,
  roll: 0.8,
  lift: 1.0,
  veil: 0.9,
  litK: 1.35,
  formK: 1.8,
  finger: 0.8,
  fallG: 0.1,
  swellG: 0.14,
  spanG: 0.06,
  topG: 0.05,
  saer: 1,
  slive: 0.18,
  sheet: 1,
  calmB: 0,
  tone: 1,
  foot: 0,
  fillA: 1,
  flat: 1,
  tWide: 0.85,
  tLen: 1.0,
  weight: 0.5,
  gain: 0.1,
};
export const KN = Object.keys(KNOBS);
export const PROBE = [8, 6, 3];
export const NSTRIDE = 9;
export const COARSE = 2;

const U = /*wgsl*/ `
struct GU { q: vec4f, tm: vec4f, lo: vec4f, gs: vec4f, gn: vec4u, n: vec4u, cam: vec4f, ph: vec4f, org: vec4f, dir: vec4f, vp: mat4x4f, ivp: mat4x4f, res: vec4f, sun: vec4f, wind: vec4f, fm: vec4f, acc: vec4u, rc: vec4f, k: array<vec4f, ${KN.length / 4}> };
${KN.map((k, i) => `fn K_${k}() -> f32 { return gu.k[${i >> 2}].${'xyzw'[i & 3]}; }`).join('\n')}
struct Nd { p: vec4f, v: vec4f, a: vec4f, c: vec4f, k: vec4f, g: vec4f, e: vec4f, s: vec4f, m: vec4f };
fn gHash(x: u32) -> u32 { var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h; }
fn gR3(a: u32, b: u32) -> vec3f { let h = gHash(a * 9781u + b * 6271u + 17u); let h2 = gHash(h); return vec3f(f32(h & 2047u), f32((h >> 11u) & 2047u), f32(h2 & 65535u)) / vec3f(2047.0, 2047.0, 65535.0); }
fn gD(v: vec3f) -> vec3f { return vec3f(v.x * gu.dir.y + v.z * gu.dir.x, v.y, -v.x * gu.dir.x + v.z * gu.dir.y); }
fn gW(p: vec3f) -> vec3f { return gu.org.xyz + gD(p); }
fn gL(v: vec3f) -> vec3f { return vec3f(v.x * gu.dir.y - v.z * gu.dir.x, v.y, v.x * gu.dir.x + v.z * gu.dir.y); }
fn gUV(p: vec3f) -> vec3f { return (p - gu.lo.xyz) * gu.gs.xyz; }
fn gLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
const PX = ${PROBE[0]}; const PY = ${PROBE[1]}; const PZ = ${PROBE[2]};
fn gProbePos(i: i32) -> vec3f { let x = i % PX; let y = (i / PX) % PY; let z = i / (PX * PY); return gu.lo.xyz + (vec3f(f32(x), f32(y), f32(z)) + 0.5) / vec3f(f32(PX), f32(PY), f32(PZ)) / gu.gs.xyz; }
fn gOut(T: vec3f) -> vec3f { let o = vec3f(0.0, T.z, -T.y); return normalize(o - T * dot(o, T) + vec3f(0.0, 0.0, 1e-3)); }
fn gTurn(sec: f32, face: f32, side: f32) -> f32 { return 1.0 - K_turn() * 1.2 * smoothstep(0.2, -0.9, clamp((sec * 1.0 + face * 0.25) * side, -1.3, 1.3)); }
fn gAer(a: f32) -> f32 { return saturate((a - gu.dir.z) / max(gu.dir.w - gu.dir.z, 0.05) * 0.9); }
fn gFan(y: f32) -> f32 { let s = saturate((gu.org.w - y) / gu.org.w); return pow(s, 1.7) * (0.6 + 0.4 * s); }
`;
const FMAP = (s) => /*wgsl*/ `
fn gFm(p: vec2f, l: f32) -> vec4f { let uv = clamp((p - gu.lo.xy) * gu.fm.xy, vec2f(0.0, gu.fm.z), vec2f(1.0, 1.0 - gu.fm.z)); return textureSampleLevel(FM, ${s}, vec2f(uv.x, (uv.y + l) / 6.0), 0.0); }
`;
const FSV = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }\n`;

export const PROBE_S =
  U +
  FSV +
  /*wgsl*/ `
@group(2) @binding(0) var<uniform> gu: GU;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
 let i = i32(fc.x); let r = i32(fc.y);
 let l = fLight(gW(gProbePos(i)));
 switch r {
  case 0: { return vec4f(l.sky * fu.k.x, l.open); }
  case 1: { return vec4f(gL(l.skyDir), 0.0); }
  case 2: { return vec4f(l.bounce * fu.k.y, 1.0); }
  case 3: { return vec4f(gL(l.bounceDir), 0.0); }
  default: { return vec4f(l.sun, 1.0); }
 }
}`;

export const EVAL =
  U +
  /*wgsl*/ `
@group(0) @binding(0) var<uniform> gu: GU;
@group(0) @binding(1) var<storage, read> HD: array<vec4u>;
@group(0) @binding(2) var<storage, read> KEY: array<vec2u>;
@group(0) @binding(3) var<storage, read_write> ND: array<Nd>;
@group(0) @binding(4) var<storage, read_write> GR: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> CNT: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read> BI: array<vec4f>;
fn kpos(w: vec2u) -> vec3f { return gu.q.xyz + vec3f(f32(w.x & 4095u), f32((w.x >> 12u) & 4095u), f32((w.x >> 24u) | ((w.y & 15u) << 8u))) * gu.q.w; }
fn katt(w: vec2u) -> vec4f { return vec4f(f32((w.y >> 4u) & 127u), f32((w.y >> 11u) & 127u), f32((w.y >> 18u) & 127u), f32((w.y >> 25u) & 127u)) / 127.0; }
fn splat(p: vec3f, m: f32) {
 let g = (p - gu.lo.xyz) / gu.lo.w - 0.5; let b = vec3i(floor(g)); let f = g - floor(g); let n = vec3i(gu.gn.xyz);
 for (var q = 0; q < 8; q++) {
  let o = vec3i(q & 1, (q >> 1) & 1, q >> 2); let c = b + o;
  if (any(c < vec3i(0)) || any(c >= n)) { continue; }
  let w = mix(1.0 - f, f, vec3f(o));
  atomicAdd(&GR[c.x + n.x * (c.y + n.y * c.z)], u32(m * w.x * w.y * w.z * 1024.0));
 }
}
fn emit(d: Nd) { let i = atomicAdd(&CNT[0], 1u); if (i < gu.gn.w) { ND[i] = d; } }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
 let id = gid.x; let nb = gu.n.x * gu.n.y;
 var d: Nd;
 let raw = K_debug() > 0.5 && K_debug() < 1.5;
 if (id < nb) {
  let t = id % gu.n.x; let r = id / gu.n.x;
  let h = HD[t * 4u];
  let n = h.y & 65535u; let sh = f32(r) * gu.tm.w; let ph = bitcast<f32>(h.z) + sh;
  var age = gu.tm.x - ph; age -= gu.tm.z * floor(age / gu.tm.z);
  if (age >= f32(n - 1u) * gu.tm.y) { return; }
  let x = clamp(age / gu.tm.y, 0.0, f32(n - 1u) - 0.001); let j = u32(x); let f = x - f32(j); let o = h.x;
  let A = KEY[o + j]; let B = KEY[o + j + 1u];
  let at = mix(katt(A), katt(B), f);
  if (at.z < 0.01 && !raw) { return; }
  let p1 = kpos(A); let p2 = kpos(B);
  let p0 = select(2.0 * p1 - p2, kpos(KEY[o + max(j, 1u) - 1u]), j > 0u);
  let p3 = select(2.0 * p2 - p1, kpos(KEY[o + min(j + 2u, n - 1u)]), j + 2u < n);
  let m1 = (p2 - p0) * 0.5; let m2 = (p3 - p1) * 0.5; let dd = p2 - p1;
  let c2 = 3.0 * dd - 2.0 * m1 - m2; let c3 = m1 + m2 - 2.0 * dd;
  var p = p1 + f * (m1 + f * (c2 + f * c3));
  let v = (m1 + f * (2.0 * c2 + 3.0 * f * c3)) / gu.tm.y;
  let acc = clamp((m2 - m1) / (gu.tm.y * gu.tm.y), vec3f(-25.0), vec3f(25.0));
  let h1 = HD[t * 4u + 1u]; let h2 = HD[t * 4u + 2u]; let h3 = HD[t * 4u + 3u];
  let c1 = unpack2x16float(h1.x); let cs = unpack2x16float(h1.y); let cg = unpack2x16float(h1.z); let ph2 = unpack2x16float(h1.w);
  let gf = unpack2x16float(h2.x); let rr = unpack2x16float(h2.y); let ce = unpack2x16float(h2.z); let r3 = unpack2x16float(h3.y);
  let b = at.y; let u = at.w;
  let aerK = gAer(at.x);
  if (K_only() > 0.5 && unpack2x16float(h3.z).x > 0.5) { return; }
  if (raw) { p.x -= gf.y * gFan(p.y); }
  let T = normalize(v + vec3f(0.0, -1e-3, 0.0));
  let rimW = unpack2x16float(h3.z).y;
  let st = smoothstep(-0.1, 0.35, b + aerK * 0.4 * smoothstep(-0.3, 1.5, gu.org.w - p.y)) * K_packet();
  let pk = saturate(0.5 + (ph2.x - 0.5) * 0.8 + (rr.x - 0.5) * 0.8);
  if (!raw) { p += gOut(T) * ((pk - 0.5) * 1.6 * st * K_swell() * smoothstep(0.5, 4.0, gu.org.w - p.y)); }
  let mm = unpack2x16float(h3.w); d.m = vec4f(mm.x * K_pulse(), mm.y, rimW, r3.x);
  let gain = gf.x * mix(1.0, mix(mix(0.75, 0.4, rimW), mix(1.25, 1.6, rimW), pk) * exp(0.25 * d.m.x), saturate(st * K_packet()));
  d.p = vec4f(p, gu.ph.x * gu.ph.z * at.z * gain * K_dens());
  d.v = vec4f(v, b); d.a = vec4f(acc, at.x);
  d.c = vec4f(1.0, 1.0, st, ce.y);
  d.k = vec4f(c1.x, -c1.y, cs);
  d.g = vec4f(cg.x, -cg.y, pk, ph2.y);
  d.e = vec4f(rr, f32(id), 0.0);
  d.s = vec4f(ce.x, r3.y, u, f32(h2.w & 65535u));
  splat(p, d.p.w * 0.6);
  emit(d);
 } else {
  let k = id - nb; if (k >= gu.n.z * gu.n.y || K_spray() <= 0.0 || raw) { return; }
  let b = k % gu.n.z; let r = k / gu.n.z;
  let A = BI[b * 3u];
  if (K_only() > 0.5) { return; }
  var age = gu.tm.x - (A.x + f32(r) * gu.tm.w); age -= gu.tm.z * floor(age / gu.tm.z);
  if (age > 3.0) { return; }
  let B = BI[b * 3u + 1u]; let C = BI[b * 3u + 2u];
  let td = C.y;
  let vinf = vec3f(B.x * 0.35, -9.81 * td * 0.55 + B.y * 0.35, B.z * 0.5) + gu.wind.xyz * 0.5;
  let e = exp(-age / td);
  let p = A.yzw + vinf * age + (B.xyz - vinf) * td * (1.0 - e);
  if (p.y < -1.0) { return; }
  let w = B.w * smoothstep(0.0, 0.12, age);
  d.p = vec4f(p, w); d.v = vec4f(vinf + (B.xyz - vinf) * e, 1.0); d.a = vec4f((vinf - B.xyz) * e / td, 1.0);
  d.c = vec4f(1.0, 1.0, 0.0, 1.0); d.k = vec4f(C.x, age, 0.0, 0.0);
  d.e = vec4f(C.w, 0.0, f32(id), 1.0); d.s = vec4f(0.0, 0.0, saturate(1.0 - p.y / gu.org.w), 0.0);
  emit(d);
 }
}`;

export const ARGS =
  U +
  /*wgsl*/ `
@group(0) @binding(0) var<uniform> gu: GU;
@group(0) @binding(1) var<storage, read_write> CNT: array<u32>;
@group(0) @binding(2) var<storage, read_write> ARG: array<u32>;
@group(0) @binding(3) var PT: texture_2d<f32>;
@group(0) @binding(4) var<storage, read_write> GL: array<vec4f>;
@compute @workgroup_size(1) fn main() {
 let c = min(CNT[0], gu.gn.w); CNT[1] = c; CNT[0] = 0u;
 ARG[0] = (c + 63u) / 64u; ARG[1] = 1u; ARG[2] = 1u;
 let tot = (c * gu.n.w + 63u) / 64u; ARG[4] = min(tot, 32768u); ARG[5] = (tot + 32767u) / 32768u; ARG[6] = 1u;
 ARG[8] = 4u; ARG[9] = c; ARG[10] = 0u; ARG[11] = 0u;
 var bd = vec3f(0.02, 0.0, 0.0); var sd = vec3f(0.0, 0.05, 0.0); var sk = vec3f(0.0); var bn = vec3f(0.0); var sn = vec3f(0.0);
 for (var i = 0; i < 24; i++) {
  let q = (i * 37 + 11) % (PX * PY * PZ);
  let b = textureLoad(PT, vec2i(q, 2), 0).xyz;
  bd += textureLoad(PT, vec2i(q, 3), 0).xyz * dot(b, vec3f(1.0));
  sd += textureLoad(PT, vec2i(q, 1), 0).xyz;
  sk += textureLoad(PT, vec2i(q, 0), 0).xyz; bn += b; sn += textureLoad(PT, vec2i(q, 4), 0).xyz;
 }
 let s = select(-1.0, 1.0, bd.x > 0.0);
 GL[0] = vec4f(normalize(normalize(sd) + vec3f(s * K_side(), 0.0, K_tilt())), s);
 GL[1] = vec4f(normalize(vec3f(bd.x, abs(bd.y) * 0.3 + 0.25 * length(bd), bd.z * 0.4 + 0.35 * length(bd))), 0.0);
 GL[2] = vec4f(sk / 24.0, 0.0); GL[3] = vec4f(bn / 24.0, 0.0); GL[4] = vec4f(sn / 24.0, 0.0);
}`;

export const LIGHT =
  U +
  /*wgsl*/ `
@group(0) @binding(0) var<uniform> gu: GU;
@group(0) @binding(1) var<storage, read> GR: array<u32>;
@group(0) @binding(2) var<storage, read> GL: array<vec4f>;
@group(0) @binding(3) var VO: texture_storage_3d<rgba16float, write>;
fn rho(c: vec3i) -> f32 { let n = vec3i(gu.gn.xyz); if (any(c < vec3i(0)) || any(c >= n)) { return 0.0; } return f32(GR[c.x + n.x * (c.y + n.y * c.z)]) / 1024.0; }
fn march(c: vec3f, d: vec3f, n: i32) -> f32 {
 var t = 0.0; var s = 0.7;
 for (var i = 0; i < n; i++) { let st = 0.8 + 0.4 * f32(i); t += rho(vec3i(floor(c + d * s))) * st; s += st; }
 return t;
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) gid: vec3u) {
 if (any(gid >= gu.gn.xyz)) { return; }
 let c = vec3i(gid); let inv = 1.0 / (gu.lo.w * gu.lo.w);
 let r0 = rho(c);
 let sm = (r0 * 2.0 + rho(c + vec3i(1, 0, 0)) + rho(c - vec3i(1, 0, 0)) + rho(c + vec3i(0, 1, 0)) + rho(c - vec3i(0, 1, 0)) + rho(c + vec3i(0, 0, 1)) + rho(c - vec3i(0, 0, 1))) / 8.0;
 let p = gu.lo.xyz + (vec3f(c) + 0.5) * gu.lo.w;
 let cc = vec3f(c) + 0.5;
 let ts = march(cc, GL[0].xyz, 8) * inv;
 let tv = march(cc, normalize(gu.cam.xyz - p), 7) * inv;
 textureStore(VO, c, vec4f(sm * inv, ts, 0.0, tv));
}`;

export const SHADE =
  U +
  /*wgsl*/ `
@group(0) @binding(0) var<uniform> gu: GU;
@group(0) @binding(1) var<storage, read_write> ND: array<Nd>;
@group(0) @binding(2) var<storage, read> CNT: array<u32>;
@group(0) @binding(3) var<storage, read> GL: array<vec4f>;
@group(0) @binding(4) var VT: texture_3d<f32>;
@group(0) @binding(5) var SL: sampler;
@group(0) @binding(6) var FM: texture_2d<f32>;
@group(0) @binding(7) var PT: texture_2d<f32>;
${FMAP('SL')}
fn vol(p: vec3f) -> vec4f { return textureSampleLevel(VT, SL, gUV(p), 0.0); }
fn probe(p: vec3f, r: i32) -> vec3f {
 let dim = vec3f(f32(PX), f32(PY), f32(PZ));
 let g = clamp(gUV(p) * dim - 0.5, vec3f(0.0), dim - 1.001); let b = vec3i(g); let f = g - vec3f(b);
 var s = vec3f(0.0);
 for (var q = 0; q < 8; q++) { let o = vec3i(q & 1, (q >> 1) & 1, q >> 2); let c = b + o; let w = mix(1.0 - f, f, vec3f(o)); s += textureLoad(PT, vec2i(c.x + PX * (c.y + PY * c.z), r), 0).xyz * (w.x * w.y * w.z); }
 return s;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
 let i = gid.x; if (i >= CNT[1]) { return; }
 var d = ND[i]; let p = d.p.xyz;
 let v0 = vol(p);
 let side = GL[0].w;
 let skyG = max(gLum(GL[2].xyz), 1e-3);
 let skyL = mix(skyG, gLum(probe(p, 0)), 0.2);
 let bnL = gLum(probe(p, 2));
 let snL = gLum(probe(p, 4)) * K_sun();
 let fm = gFm(p.xy, 0.0);
 let drop = gu.org.w - p.y;
 let fall = 0.5 + 0.5 * smoothstep(0.0, 5.0, drop);
 let vs = 1.0 / (1.0 + 0.25 * v0.y * K_occ());
 let fs = gFm(p.xy, 3.0);
 let shade = select(fs.y, fs.x, side > 0.0) * K_shadow();
 let calm = gFm(p.xy, 1.0).w;
 let f = ((fm.w - 0.62) * 0.8 - shade * 0.3 - fs.z * 0.25) * fall * K_form() + (vs - 0.6) * 0.25;
 var E = exp(clamp(f, -0.65, 0.6)) * skyL / skyG;
 E += bnL / skyG * K_bounce() * 0.8 * fall * (1.0 - 0.4 * shade);
 E += snL / skyG * 0.8 * vs;
 var wk = exp(-v0.w * 0.8) * 0.98 + 0.02;
 if (d.e.w > 0.5) { E = 1.1 * skyL / skyG + snL / skyG * 0.8; wk = max(wk, 0.3); }
 ND[i].c = vec4f(E, wk, d.c.z, d.c.w);
 if (d.e.w < 0.5) { ND[i].g.w = calm; let outr = saturate(gFm(p.xy, 4.0).w * 1.3); ND[i].m.z = max(d.m.z * mix(0.25, 1.0, outr), saturate(fs.z * 3.0) * K_inner()); ND[i].g.w = mix(max(calm, 0.6), calm, outr); }
}`;

const ACC = /*wgsl*/ `const FX = 2048.0;`;
export const SPLAT =
  U +
  ACC +
  /*wgsl*/ `
@group(0) @binding(0) var<uniform> gu: GU;
@group(0) @binding(1) var<storage, read> ND: array<Nd>;
@group(0) @binding(2) var<storage, read> CNT: array<u32>;
@group(0) @binding(3) var<storage, read_write> AC: array<atomic<u32>>;
@group(0) @binding(4) var DEP: texture_depth_2d;
@group(0) @binding(5) var<storage, read> GL: array<vec4f>;

var<private> gL_: f32; var<private> gK_: f32; var<private> gRnd: u32;
fn rnd() -> f32 { gRnd = gRnd * 1664525u + 1013904223u; return f32(gRnd >> 8u) / 16777216.0; }
fn put(base: u32, e: f32) {
 let r = rnd();
 let t = u32(e * FX + r);
 if (t == 0u) { return; }
 let wi = u32(f32(t) * gK_ + r);
 atomicAdd(&AC[base], t);
 if (wi > 0u) { atomicAdd(&AC[base + 1u], wi); atomicAdd(&AC[base + 2u], u32(f32(wi) * gL_ + r)); }
}
fn tapF(q: vec2f, e: f32) {
 let g = q - 0.5; let b = vec2i(floor(g)); let f = g - floor(g); let n = vec2i(gu.acc.xy);
 if (any(b < vec2i(0)) || any(b >= n - 1)) { return; }
 let i = u32(b.x + n.x * b.y) * 4u; let s = u32(n.x) * 4u;
 put(i, e * (1.0 - f.x) * (1.0 - f.y)); put(i + 4u, e * f.x * (1.0 - f.y));
 put(i + s, e * (1.0 - f.x) * f.y); put(i + s + 4u, e * f.x * f.y);
}
fn proj(p: vec3f) -> vec3f { let c = gu.vp * vec4f(gW(p), 1.0); return vec3f((c.xy / c.w * vec2f(0.5, -0.5) + 0.5) * gu.res.xy, c.w); }
fn sceneVis(q: vec2f, dist: f32, soft: f32) -> f32 {
 let uv = q * gu.res.zw; let n = vec2f(textureDimensions(DEP));
 let d = textureLoad(DEP, clamp(vec2i(uv * n), vec2i(0), vec2i(n) - 1), 0);
 if (d <= 0.0) { return 1.0; }
 let w = gu.ivp * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0);
 let sd = distance(gL(w.xyz / w.w - gu.org.xyz), gu.cam.xyz);
 return saturate((sd - dist + 0.5 + soft) / (0.8 + soft));
}
fn streakF(a: vec2f, b: vec2f, hw: f32, e: f32, taper: f32) {
 let dv = b - a; let len = length(dv);
 let n = i32(clamp(ceil(len / 1.3), 1.0, 14.0));
 let ax = dv / max(len, 1e-3); let sd = vec2f(-ax.y, ax.x);
 let wide = hw > 1.1;
 let norm = e / f32(n);
 let j0 = rnd();
 for (var i = 0; i < n; i++) {
  let t = (f32(i) + 0.5 + (j0 - 0.5) * 0.8) / f32(n);
  let pr = mix(1.0, (1.5 - t) * 1.0, taper) * mix(0.6, 1.1, smoothstep(0.0, 0.25, t) * smoothstep(1.0, 0.8, t) + step(f32(n), 2.0));
  let q = a + dv * t;
  if (wide) {
   let o = sd * hw * 0.55 * (1.0 - 0.4 * t * taper);
   tapF(q + o, norm * pr * 0.5); tapF(q - o, norm * pr * 0.5);
  } else { tapF(q, norm * pr); }
 }
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
 let K = gu.n.w; let ii = gid.x + gid.y * 32768u * 64u; let ni = ii / K; let j = ii % K;
 if (ni >= CNT[1]) { return; }
 let P = ND[ni].p; let V4 = ND[ni].v; let A4 = ND[ni].a; let C = ND[ni].c; let Kc = ND[ni].k; let G = ND[ni].g; let E4 = ND[ni].e; let S4 = ND[ni].s;
 let id = u32(E4.z);
 gRnd = gHash(id * 31u + j * 7919u + u32(gu.tm.x * 977.0));
 let h = gR3(id, j); let h2 = gR3(id, j + 64u);
 var p = P.xyz; let v = V4.xyz; let sp = max(length(v), 0.1); let T = v / sp;
 let hs = gu.ph.y; let u = S4.z; let b = V4.w;
 var area = 0.0; var hw = 0.1; var len = 0.3; var L = C.x; var wk = C.y; var taper = 0.5; var dirv = v;
 let side = GL[0].w;
 if (K_debug() > 0.5 && K_debug() < 1.5) {
  area = 0.5; hw = hs * 0.4; len = 0.2; L = 0.3 + 1.2 * A4.w; wk = 1.0;
 } else if (E4.w > 0.5) {
  let nk = min(K, 12u); if (j >= nk) { return; }
  let age = Kc.y; let spr = Kc.x * (0.5 + 1.5 * age);
  let jit = h + h2 - 1.0;
  let s = h.x * h.x;
  let lag = -s * (0.05 + 0.10 * min(age, 1.2));
  let off = vec3f(jit.y * 1.2, jit.z * 0.7, (h2.y - 0.5) * 1.3) * spr * (0.6 + 2.0 * s);
  p += off + v * lag;
  dirv = vec3f(v.x * 0.5, v.y, v.z) + off / max(age + 0.4, 0.4) * 0.8 + (h2 - 0.5) * 1.5;
  let big = h.z * h.z;
  hw = 0.06 + 0.12 * big; len = (0.3 + 1.0 * h2.x * h2.x) * (0.5 + sp / 20.0) * K_streak();
  area = (0.06 + 0.25 * big) * (1.4 - 1.1 * s) * P.w * K_fringe() * K_spray() * (12.0 / f32(nk));
  area *= 0.8; if (j < 3u) { hw = 0.35; area *= 2.2; len *= 1.5; }
  L *= 0.85 + 0.3 * h2.z; taper = 0.8;
 } else {
  let o0 = gOut(T);
  var Sx = normalize(cross(T, o0) + vec3f(1e-4, 0.0, 0.0)); if (Sx.x < 0.0) { Sx = -Sx; }
  let st = saturate(C.z); let heavy = G.w;
  let M4 = ND[ni].m;
  let gap = hs / 4.5;
  let grow = 1.0 + b * (0.3 + 1.2 * u);
  let jit = h + h2 - 1.0;
  let rimF = max(smoothstep(0.4, 1.0, M4.z), 1.0 - smoothstep(0.0, 0.35, heavy)) * K_rimF();
  let lowF = K_low() * smoothstep(0.62, 0.92, u) * smoothstep(0.2, 0.8, b) * (0.6 + 0.6 * S4.x);
  let share = saturate(max(rimF, lowF)) * smoothstep(0.5, 3.5, gu.org.w - p.y) * smoothstep(0.3, 0.8, gAer(A4.w));
  if (share < 0.03 || h2.z > share * 1.6) { return; }
  {
   let nk = f32(K);
   let cw = Kc.z; let cl = Kc.w;
   let s = pow(h.x, 1.25);
   let cid = u32(S4.w);
   let nf = u32(clamp(cw * 3.0, 2.0, 7.0));
   let fib = gR3(cid, j % nf + 300u);
   let tailL = (0.8 + 0.4 * b) * 1.0 * (0.8 + 0.4 * E4.y);
   let along = (0.4 - s * tailL * (0.8 + 0.4 * fib.z)) * cl;
   let prof = 0.35 + 0.65 * smoothstep(0.0, 0.3, s) + 0.3 * s * b;
   let lean = (S4.y - 0.5) * 0.5;
   let cx = ((fib.x - 0.5) * 1.0 + (h.y - 0.5) * 0.35) * prof + lean * s;
   let cn = (fib.y - 0.5) * 1.2 * prof + (h2.x - 0.5) * 0.4;
   let gather = st * mix(0.97, 0.85, heavy);
   let edgeW = smoothstep(0.15, 0.8, abs(C.w)) * smoothstep(0.6, 0.8, abs(M4.y)) * smoothstep(1.0, 7.0, gu.org.w - p.y);
   let sg = sign(C.w);
   let free = vec3f(jit.y * hs * 1.2 * grow, (h2.x - 0.5) * gap * 2.0, jit.z * hs * 0.6 * grow);
   let peel = sg * edgeW * ((h.y - 0.35) * 2.6 + 2.4 * fib.x * fib.x * fib.x * (0.3 + 0.7 * s) + (E4.y - 0.5) * 1.5) * (0.5 + 0.8 * u) * K_outer();
   let inC = vec3f(Kc.x + cx * cw * (1.0 + 0.4 * u) + peel, Kc.y + along * (1.0 + 0.4 * edgeW), cn * cw * 0.6 + 0.2);
   let grp = G.xy * 0.12 * st;
   let ox = mix(free.x, inC.x, gather) + grp.x; let lmax = mix(0.08, 0.3, smoothstep(0.0, 0.4, u)); let lag = clamp(mix(free.y, inC.y, gather) + grp.y, -lmax, lmax); let on = mix(free.z, inC.z, gather);
   p += v * lag + 0.5 * A4.xyz * lag * lag + Sx * ox + o0 * on;
   dirv = v + Sx * (lean + cx * 0.5) * cw * 0.4 * st; dirv.x = dirv.x * (1.0 - 0.4 * edgeW) + (h2.x - 0.5) * 2.5 * edgeW;
   let big = h.z * h.z;
   let csz = clamp(cw, 0.4, 2.6);
   hw = (0.06 + 0.12 * big) * (0.7 + 0.4 * csz) * K_grain() * mix(1.0, 1.0, edgeW);
   len = clamp(cl * sp * (0.15 + 0.3 * h2.y) + sp / 60.0, 0.25, 1.8) * K_streak() * mix(1.0, 0.6 + 0.7 * h.z, edgeW);
   area = P.w * 0.8 * K_fringe() * min(1.0, share / max(min(share * 1.6, 1.0), 0.05)) / nk * (0.5 + 1.5 * big) * (1.5 - 1.0 * s) * mix(1.0, 0.5 * smoothstep(0.2, 0.7, E4.x * 0.6 + fib.y * 0.6), edgeW);
   taper = 0.7;
   let gl = clamp(-G.x / 2.0, -1.0, 1.0) * side;
   var sh = 1.05 + (0.8 * cx * side + 0.15 * cn)  + 0.15 * gl  + 0.2 * (fib.z - 0.5) + 0.3 * (0.35 - s)  + 0.5 * (E4.y - 0.5);
   L *= clamp(mix(1.0, sh, st), 0.6, 1.4);
   wk *= mix(1.0, (0.3 + 3.0 * S4.y * S4.y) * (0.6 + 0.8 * saturate(cn + 0.5)) * (1.3 - 0.8 * s), st);
  }
 }
 if (p.y < K_foot() - 0.2) { return; } area *= smoothstep(K_foot() - 0.2, K_foot() + 1.0, p.y);
 let dist = length(p - gu.cam.xyz); if (dist < 2.0) { return; }
 let dn = normalize(dirv + vec3f(0.0, -1e-3, 0.0));
 let c0 = proj(p + dn * len * 0.4); let c1 = proj(p - dn * len * 0.6);
 if (c0.z < 1.0 || c1.z < 1.0) { return; }
 let cm = (c0.xy + c1.xy) * 0.5;
 if (any(cm < gu.rc.xy - 8.0) || any(cm > gu.rc.zw + 8.0)) { return; }
 let vis = sceneVis(c0.xy, dist, 0.2 + 0.6 * (1.0 - smoothstep(0.0, 4.0, p.y)));
 if (vis <= 0.0) { return; }
 let pm = gu.cam.w * dist;
 gL_ = min(L, 6.0); gK_ = wk;
 let e = area * vis / (pm * pm);
 streakF(c0.xy, c1.xy, min(hw / pm, 2.2), min(e, 600.0), taper);
}`;

export const RESOLVE =
  U +
  ACC +
  /*wgsl*/ `
@group(0) @binding(0) var<uniform> gu: GU;
@group(0) @binding(1) var<storage, read> AC: array<u32>;
@group(0) @binding(2) var OF: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) gid: vec3u) {
 if (any(gid.xy >= gu.acc.xy)) { return; }
 let i = (gid.x + gu.acc.x * gid.y) * 4u;
 textureStore(OF, gid.xy, min(vec4f(f32(AC[i]), f32(AC[i + 1u]), f32(AC[i + 2u]), 0.0) / FX, vec4f(2000.0)));
}`;

const RAY = /*wgsl*/ `
fn gRay(uv: vec2f) -> vec3f { let q = gu.ivp * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.01, 1.0); return normalize(gL(q.xyz / q.w - gu.org.xyz) - gu.cam.xyz); }
fn gScr(p: vec3f) -> vec2f { let c = gu.vp * vec4f(gW(p), 1.0); return (c.xy / c.w * vec2f(0.5, -0.5) + 0.5); }
`;

const SQ =
  U +
  RAY +
  /*wgsl*/ `
@group(0) @binding(0) var<uniform> gu: GU;
@group(0) @binding(1) var<storage, read> ND: array<Nd>;
@group(0) @binding(2) var DEP: texture_depth_2d;
struct SO { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) c: vec4f, @location(2) a: vec4f };
fn sceneVis(uv: vec2f, dist: f32) -> f32 {
 let n = vec2f(textureDimensions(DEP));
 let d = textureLoad(DEP, clamp(vec2i(uv * n), vec2i(0), vec2i(n) - 1), 0);
 if (d <= 0.0) { return 1.0; }
 let w = gu.ivp * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0);
 return saturate((distance(gL(w.xyz / w.w - gu.org.xyz), gu.cam.xyz) - dist + 1.0) / 1.2);
}
fn quad(vi: u32, ii: u32, qs: f32) -> SO {
 var o: SO; o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
 let d = ND[ii];
 if (d.e.w > 0.5) { return o; }

 let r0 = gu.ph.y * 2.2 * K_rad() * 1.2; let rmin = gu.cam.w * gu.gs.w * ${COARSE}.0 * 1.5;
 let keepQ = clamp((r0 * r0) / (rmin * rmin) * 1.5, 0.35, 1.0);
 if (keepQ < 1.0 && f32(gHash(u32(d.e.z) * 7u + 3u) & 1023u) / 1024.0 >= keepQ) { return o; }
 let p = d.p.xyz; let v = d.v.xyz;
 let toC = p - gu.cam.xyz; let dist = length(toC); let vd = toC / dist;
 if (dist < 2.0 || p.y < K_foot() - 1.2) { return o; }
 let vis = sceneVis(gScr(p), dist - 1.0 * (1.0 - smoothstep(0.0, 4.0, p.y)));
 if (vis <= 0.0) { return o; }
 let sp = max(length(v), 0.1);
 let tv = v - vd * dot(v, vd); let tl = length(tv);
 let ax = select(vec3f(0.0, 1.0, 0.0), tv / max(tl, 1e-4), tl > 1e-3);
 let sd = normalize(cross(vd, ax) + vec3f(1e-5, 0.0, 0.0));
 let r = max(gu.ph.y * 2.2 * K_rad() * (1.0 + 0.4 * d.v.w), gu.cam.w * dist * ${COARSE}.0 * 1.5);
 let rs = r * qs; let rl = (r + tl * 0.07) * qs;
 var cs = array<vec2f, 4>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(1, 1));
 let q = cs[vi];
 o.pos = gu.vp * vec4f(gW(p + sd * q.x * rs + ax * q.y * rl), 1.0);
 o.q = q;
 let fk = mix(1.0, clamp(sp / 12.0, 0.6, 2.0), K_flux());
 o.c = vec4f(dist - gu.gs.w, r, d.p.w * fk * vis / keepQ / (3.14159 * rs * rl / 3.0), d.a.w);
 o.a = vec4f(d.s.x, d.c.x, clamp(d.m.x + (d.g.z - 0.5) * 1.2, -2.0, 2.0), d.m.w);
 return o;
}
`;
export const FRONT =
  SQ +
  /*wgsl*/ `
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SO { return quad(vi, ii, 0.8); }
@fragment fn fs(i: SO) -> @location(0) vec4f {
 let r2 = dot(i.q, i.q); let r0 = gu.ph.y * 2.2 * K_rad() * 1.2; let rmin = gu.cam.w * gu.gs.w * ${COARSE}.0 * 1.5;
 if (r2 > 1.0 || i.c.z * clamp((r0 * r0) / (rmin * rmin) * 1.5, 0.35, 1.0) < 0.15) { discard; }
 return vec4f(200.0 - (i.c.x - sqrt(1.0 - r2) * i.c.y * 0.5), 0.0, 0.0, 1.0);
}`;
export const ACCUM =
  SQ +
  /*wgsl*/ `
@group(0) @binding(3) var FT: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SO { return quad(vi, ii, 1.0); }
struct AO { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(i: SO) -> AO {
 let r2 = dot(i.q, i.q); if (r2 > 1.0) { discard; }
 let k = (1.0 - r2) * (1.0 - r2);
 let th = k * i.c.z;
 let f0 = textureLoad(FT, vec2i(i.pos.xy), 0).x;
 let dz = select(0.0, i.c.x - (200.0 - f0), f0 > 0.0);
 let w = th * (0.04 + 0.96 * (1.0 - smoothstep(K_layer() * 0.5, K_layer() * 1.5, dz)));
 return AO(vec4f(th, w, w * i.c.x, w * i.c.w), vec4f(i.a) * w);
}`;

export const FILT = (axis) =>
  U +
  /*wgsl*/ `
@group(0) @binding(0) var<uniform> gu: GU;
@group(0) @binding(1) var iA: texture_2d<f32>;
@group(0) @binding(2) var iB: texture_2d<f32>;
@group(0) @binding(3) var oA: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var oB: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var SL: sampler;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
 let n = vec2i(textureDimensions(iA)); let c = vec2i(g.xy); if (any(c >= n)) { return; }
 let uv = (vec2f(c) + 0.5) / vec2f(n);
 let px = gu.cam.w * gu.gs.w * ${COARSE}.0;
 let R = clamp(${axis ? '0.45' : '1.3'} * K_smooth() / px, 0.8, 20.0);
 let dir = ${axis ? 'vec2f(1.0, 0.0)' : 'vec2f(0.0, 1.0)'} / vec2f(n);
 var A = textureLoad(iA, c, 0); var B = textureLoad(iB, c, 0); var W = 1.0;
 let stp = max(R / 5.0, 0.6);
 for (var i = 1; i <= 5; i++) {
  let o = f32(i) * stp; if (o > R + 0.5) { break; }
  let w = exp(-2.5 * o * o / (R * R));
  A += (textureSampleLevel(iA, SL, uv + dir * o, 0.0) + textureSampleLevel(iA, SL, uv - dir * o, 0.0)) * w;
  B += (textureSampleLevel(iB, SL, uv + dir * o, 0.0) + textureSampleLevel(iB, SL, uv - dir * o, 0.0)) * w;
  W += 2.0 * w;
 }
 textureStore(oA, c, A / W); textureStore(oB, c, B / W);
}`;

export const NORMAL =
  U +
  RAY +
  /*wgsl*/ `
@group(0) @binding(0) var<uniform> gu: GU;
@group(0) @binding(1) var iA: texture_2d<f32>;
@group(0) @binding(2) var iB: texture_2d<f32>;
@group(0) @binding(3) var oA: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var oB: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var oC: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var SL: sampler;
fn at(uv: vec2f) -> vec4f { return textureSampleLevel(iA, SL, uv, 0.0); }
fn hgt(t: f32) -> f32 { return sqrt(max(t, 0.0)) * 0.6; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
 let n = vec2i(textureDimensions(iA)); let c = vec2i(g.xy); if (any(c >= n)) { return; }
 let a = textureLoad(iA, c, 0);
 if (a.x < 0.01) { textureStore(oA, c, vec4f(0.0)); textureStore(oB, c, vec4f(0.0)); textureStore(oC, c, vec4f(0.0)); return; }
 let b = textureLoad(iB, c, 0);
 let uv = (vec2f(c) + 0.5) / vec2f(n);
 let iw = 1.0 / max(a.y, 1e-5);
 let d0 = a.z * iw;
 let vd = gRay(uv);
 let m2uv = 1.0 / (gu.cam.w * (d0 + gu.gs.w) * gu.res.xy);
 let rt = normalize(gRay(uv + vec2f(0.01, 0.0)) - vd); let up = normalize(gRay(uv - vec2f(0.0, 0.01)) - vd);
 let e = max(1.0, 1.5 * gu.cam.w * gu.gs.w * ${COARSE}.0);
 let ex = vec2f(e * m2uv.x, 0.0); let ey = vec2f(0.0, e * m2uv.y);
 let l = at(uv - ex); let r = at(uv + ex); let t = at(uv - ey); let bo = at(uv + ey);
 let dl = select(d0, clamp(l.z / max(l.y, 1e-5), d0 - 2.0, d0 + 2.0), l.y > 0.02);
 let dr = select(d0, clamp(r.z / max(r.y, 1e-5), d0 - 2.0, d0 + 2.0), r.y > 0.02);
 let dt = select(d0, clamp(t.z / max(t.y, 1e-5), d0 - 2.0, d0 + 2.0), t.y > 0.02);
 let db = select(d0, clamp(bo.z / max(bo.y, 1e-5), d0 - 2.0, d0 + 2.0), bo.y > 0.02);
 let gx = ((dr - dl) - (hgt(r.x) - hgt(l.x))) / (2.0 * e);
 let gy = ((dt - db) - (hgt(t.x) - hgt(bo.x))) / (2.0 * e);
 var acc = vec3f(0.0);
 for (var k = 0; k < 8; k++) {
  let an = f32(k) * 0.7854; let dir = vec2f(cos(an), sin(an));
  let t1 = at(uv + dir * 2.2 * m2uv).x + at(uv + dir * 1.1 * m2uv).x;
  acc += vec3f(dir * t1, t1);
 }
 let broad = acc.z / 16.0;
 let slope = acc.xy / max(acc.z, 1e-3) * 2.0;
 let fib = clamp(log2((a.x + 1.0) / (broad + 1.0)) * 2.0, -1.5, 1.5);
 let N = normalize(-vd + (rt * (gx - slope.x * 0.6) + up * (gy + slope.y * 0.4)) * K_bulge());
 textureStore(oA, c, vec4f(N, d0));
 textureStore(oB, c, vec4f(a.x, a.w * iw, b.x * iw, b.y * iw));
 textureStore(oC, c, vec4f(broad, fib, b.z * iw, b.w * iw));
}`;

const CB =
  U +
  FSV +
  /*wgsl*/ `
@group(2) @binding(0) var<uniform> gu: GU;
@group(2) @binding(1) var tF: texture_2d<f32>;
@group(2) @binding(2) var sA: texture_2d<f32>;
@group(2) @binding(3) var sB: texture_2d<f32>;
@group(2) @binding(4) var sC: texture_2d<f32>;
@group(2) @binding(5) var FM: texture_2d<f32>;
@group(2) @binding(6) var fA: texture_2d<f32>;
@group(2) @binding(7) var fB: texture_2d<f32>;
@group(2) @binding(8) var<storage, read> GL: array<vec4f>;
@group(2) @binding(9) var SR: sampler;
` +
  FMAP('sLin') +
  /*wgsl*/ `
fn surfAt(o: vec3f, d: vec3f) -> vec3f {
 let dz = select(d.z, -1e-3, abs(d.z) < 1e-3);
 var z = gu.fm.w; var p = o;
 for (var i = 0; i < 3; i++) { let t = max((z - o.z) / dz, 1.0); p = o + d * t; z = gFm(p.xy, 2.0).x; }
 return p;
}
`;

export const VEL =
  CB +
  /*wgsl*/ `
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec2f {
 let uv = fc.xy * frame.res.zw;
 if (textureSampleLevel(sB, sLin, uv, 0.0).x < 2.0) { discard; }
 let ro = frame.camPos.xyz; let lp = surfAt(gu.cam.xyz, gL(normalize(fPosAt(uv, 0.01) - ro)));
 let wp = gW(lp);
 let v = gD(gFm(lp.xy, 1.0).xyz);
 let dt = clamp(frameTime() - framePrevTime(), 0.0, 0.1);
 return motion(wp, wp - v * dt * K_vel());
}`;

export const COMP =
  CB +
  /*wgsl*/ `
const SHW = 2.0;
fn u_cw(mpp: f32) -> f32 { return K_crisp() * (1.0 + 0.3 * smoothstep(0.08, 0.3, mpp)); }
fn cap(x: f32) -> f32 { let k = 1.1; return select(x, k + 0.25 * (1.0 - exp(-(x - k) * 4.0)), x > k); }
fn knee(x: f32) -> f32 { let k = K_knee(); return select(x, k + (x - k) / (1.0 + (x - k) * 2.5), x > k); }
struct Fld { a: vec4f, b: vec4f };

fn gLanes(x: f32) -> f32 {
 let ph = 6.2832 * gu.tm.x / gu.tm.z;
 let a = textureSampleLevel(fB, SR, vec2f(x / 60.0 + 0.17, 0.3 + 0.01 * sin(ph)), 1.5).z;
 let b = textureSampleLevel(fA, SR, vec2f(x / 90.0 + 0.61, 0.7 + 0.01 * cos(ph)), 2.0).w;
 return clamp(a * 0.8 + b * 4.0, -1.3, 1.3);
}
fn fld1(uv: vec2f, lod: f32) -> Fld {
 let a = textureSampleLevel(fA, SR, uv, lod);
 let r = textureSampleLevel(fA, SR, uv, lod + K_rblur());
 return Fld(vec4f(a.x, r.yz, a.w), textureSampleLevel(fB, SR, uv, lod));
}
fn fld(mc: vec2f, sp: f32, lod: f32, off: f32) -> Fld {
 let r = sp / K_scale() / gu.sun.w;
 let x = mc.x / (SHW * K_scale()) + off; let t = mc.y / gu.tm.z;
 if (abs(r - round(r)) < 0.01 && r > 0.5) { return fld1(vec2f(x, t * round(r) + off * 1.7), lod); }
 let ph = fract(t);
 let f0 = fld1(vec2f(x, ph * r + off * 1.7), lod); let f1 = fld1(vec2f(x, (ph - 1.0) * r + off * 1.7), lod);
 let g = inverseSqrt(ph * ph + (1.0 - ph) * (1.0 - ph));
 return Fld(mix(f1.a, f0.a, ph) * g, mix(f1.b, f0.b, ph) * g);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
 let uv = fc.xy * frame.res.zw;
 let px = gu.res.zw;
 let f0 = textureSampleLevel(tF, sLin, uv, 0.0);
 let F = f0 * 0.6 + (textureSampleLevel(tF, sLin, uv + vec2f(0.5, 1.0) * px, 0.0) + textureSampleLevel(tF, sLin, uv - vec2f(0.5, 1.0) * px, 0.0)) * 0.2;
 let B = textureSampleLevel(sB, sLin, uv, 0.0);
 if (B.x < 0.02 && F.x < 0.004) { discard; }
 let skyG = GL[2].xyz; let base = max(gLum(skyG), 0.05) * 1.35 * K_bright() * K_tone() * mix(1.0, K_far(), smoothstep(0.1, 0.3, gu.cam.w * gu.gs.w));
 let Ef = F.z / max(F.y, 1e-5);
 if (K_debug() > 0.5 && K_debug() < 1.5) { let a = saturate(F.x); return vec4f(mix(vec3f(0.05, 0.2, 1.0), vec3f(1.0, 0.95, 0.8), saturate((Ef - 0.3) / 1.2)) * 1.5 * a, a); }

 let ro = frame.camPos.xyz; let rdW = normalize(fPosAt(uv, 0.01) - ro);
 let rd = gL(rdW); let V = -rd;
 let pm0 = surfAt(gu.cam.xyz, rd);
 let A = textureSampleLevel(sA, sLin, uv, 0.0);
 let C = textureSampleLevel(sC, sLin, uv, 0.0);
 let valid = saturate(length(A.xyz));
 let dMean = distance(pm0, gu.cam.xyz);
 let dist = select(dMean, A.w / max(valid, 1e-3) + gu.gs.w, valid > 0.05);
 let p = gu.cam.xyz + rd * dist;
 let pm = gu.cam.xyz + rd * mix(dMean, dist, K_par());
 let wp = gW(p);
 let l = fLight(wp);
 let fm = gFm(pm.xy, 0.0); let fv = gFm(pm.xy, 1.0); let fg = gFm(pm.xy, 2.0); let fsh = gFm(pm.xy, 3.0); let fa = gFm(pm.xy, 5.0);
 let side = GL[0].w;
 let mpp = gu.cam.w * dist;
 let fl0 = K_flat(); let wt = K_weight();
 let zl = fsh.w + fa.z * fl0 * (1.0 - smoothstep(4.0, 12.0, fsh.w));
 let u = saturate(zl / gu.org.w);


 let dzs = select(rd.z, -0.2, abs(rd.z) < 0.2); let pc = mix(pm, gu.cam.xyz + rd * max((gu.fm.w - gu.cam.z) / dzs, 1.0), 0.7);
 let mc = vec2f(pc.x + fm.y * K_drift(), gu.tm.x - gFm(pc.xy, 0.0).x + max(pc.y - gu.org.w + 1.5, 0.0) * 0.12 - max(gu.lo.y + 0.5 - pc.y, 0.0) * 0.05);
 let lod = max(log2(mpp / (SHW * K_scale() / 768.0)) + K_lodB(), 0.0);
 let cp = K_comp();
 let bl = smoothstep(0.05, 0.35, u);
 var fl = fld(mc, K_speed(), lod, 0.0);
 if (cp > 0.0 && bl < 1.0) {
  let f2 = fld(mc, K_speed() * 0.5, lod, 0.37);
  let w0 = (1.0 - bl) * cp;
  let g = inverseSqrt(w0 * w0 + (1.0 - w0) * (1.0 - w0));
  fl.a = mix(fl.a, f2.a, w0) * g; fl.b = mix(fl.b, f2.b, w0) * g;
 }
 let bigc = textureSampleLevel(fA, SR, vec2f(mc.x / (SHW * K_scale() * 1.6) + 0.4, mc.y / gu.tm.z + 0.3), lod + 0.5).x;

 let sub = textureSampleLevel(fB, SR, vec2f(mc.x / (SHW * K_scale() * 0.8) + 0.7 + sin(6.2832 * mc.y / gu.tm.z) * 0.02, mc.y / gu.tm.z * 4.0 + 0.1), lod + 0.3);
 let c0 = fl.a.x * 1.15 + sub.x * 0.12; let fine = fl.b.x; let thr = fl.b.y; let groove = fl.b.z;

 let tintS = skyG / max(gLum(skyG), 1e-3);
 let tintW = mix(mix(vec3f(0.97, 1.0, 1.06), tintS, 0.4), vec3f(0.94, 1.0, 1.12), K_cool());
 let tintD = mix(tintW, vec3f(0.88, 1.0, 1.2), 0.5);
 let white = base * tintW;

 let slow = textureSampleLevel(fA, SR, vec2f(mc.x / 90.0 + 0.21, mc.y / gu.tm.z * max(1.0, round(gu.tm.z / 12.0))), 3.0).w;
 let slow2 = textureSampleLevel(fA, SR, vec2f(mc.x / 110.0 + 0.63, mc.y / gu.tm.z * max(1.0, round(gu.tm.z / 6.0)) + 0.4), 4.0).w;
 let st4 = gFm(pm.xy + vec2f((slow * 6.0 + slow2 * 2.0) * K_shift(), 0.0), 4.0);
 let gw = K_gapW() * clamp(0.85 + slow2 * 3.5 * K_open() + (1.0 - st4.z) * 0.8, 0.3, 1.5) * mix(0.7, 1.5, smoothstep(0.0, 0.7, u));
 let smap = smoothstep(0.0, gw * 1.6, st4.x + groove * 0.25 + c0 * 0.3);
 let frayE = saturate(st4.w * 1.2) * K_outer();
 let lowD = smoothstep(0.35, 0.75, u) * K_lowD();
 let turnK = mix(1.0, gTurn(fg.z + c0 * 0.15, fm.z, side), smoothstep(-1.0, 5.0, zl) * (1.0 - 0.5 * smoothstep(0.55, 0.95, u)));
 var col = vec3f(0.0); var cover = 0.0; var dbgW = vec2f(fg.w, 0.0); var chordL = 0.0; var Yb = knee(Ef) * turnK; var fr0 = 0.0;
 if (B.x >= 0.02) {
  let wgt = max(valid, 0.05);
  let broadL = C.x * K_chord();
  chordL = max(B.x * K_chord(), broadL * 0.7 * smoothstep(0.015, 0.05, broadL) * (1.0 - fsh.z) * (1.0 - 0.5 * saturate(frayE)));
  let aerM = B.y / wgt; let stream = mix(smap, B.z / wgt, 0.15); let E = B.w / wgt;
  let strc = C.y / wgt * K_strc(); let surge = C.z / wgt * K_surge(); let su = mix(st4.y, C.w / wgt, 0.3); let rimW = 1.0 - fv.w;
  let v = fv.xyz; let sp = max(length(v), 0.1);
  let fd = normalize(mix(vec3f(0.0, -1.0, 0.1), v / sp, smoothstep(0.0, 3.0, zl)));
  let inFall = smoothstep(-0.5, 2.0, zl);

  let roll = (1.0 - smoothstep(-1.0, 7.0, zl)) * (1.0 - 0.5 * saturate(fl0));
  let Ng = A.xyz / max(valid, 1e-3);
  let Nm = normalize(vec3f(clamp(fm.z * 0.5 + fg.z * 0.9 + su * K_round(), -1.8, 1.8) * K_bulge(), 0.15 + clamp(fd.z, 0.0, 1.0) * 0.6 + roll * 1.6 * K_lip(), 1.0));

  let sK = K_saer(); let calmB = K_calmB();
  let aLive = clamp(aerM - fg.w, -0.3, 0.3);
  let aS = mix(fg.w, fg.w + aLive, K_slive());
  let aD = clamp(fa.y + K_slive() * aLive / 0.08, -2.0, 2.0) * sK;
  let tw = clamp(K_tWide(), 0.2, 1.5); let tn = clamp(pow(max(1.0 - fa.w / tw, 0.0) / max(1.0 - fa.w, 0.1), 0.6), 0.2, 1.5);
  let reachM = mix(fa.x, fg.y, saturate(sK)) * mix(1.0, tn, 1.0 - smoothstep(1.0, 1.4, fa.w)); let rN = reachM / (9.5 * (1.0 + 0.5 * saturate(calmB)));
  let shK = K_sheet() * smoothstep(1.5, 4.0, reachM) * (1.0 - smoothstep(reachM * 0.8, reachM * 1.6 + 1.0, zl / K_tLen()));

  let arcN = 5.0 / sqrt(25.0 + 19.6 * max(zl, 0.0));
  let Nb = normalize(vec3f(clamp(fm.z * 0.4 + fg.z * 0.8, -1.5, 1.5), 0.15 + arcN * 1.2 + 0.8 * (1.0 - smoothstep(-1.0, 5.0, zl)), 1.0));
  var Ns = normalize(mix(mix(Ng + Nm * 0.05, Nm, mix(K_mean(), 0.8, roll)), Nb, 0.3 * saturate(shK)));
  if (dot(Ns, V) < 0.1) { Ns = normalize(Ns + V * (0.1 - dot(Ns, V))); }

  let T1 = normalize(cross(fd, Ns) + vec3f(1e-4));
  let T1x = select(-T1, T1, T1.x > 0.0);
  let T2 = normalize(cross(Ns, T1x));
  let rel = (T1x * fl.a.y + T2 * fl.a.z * select(-1.0, 1.0, T2.y > 0.0)) * mix(0.4, 1.0, inFall);
  let dom = smoothstep(0.95, 1.35, st4.z);
  let calmC = smoothstep(0.4, 0.95, stream) * smoothstep(0.03, 0.08, broadL) * K_calm() * mix(0.45, 1.0, dom) * (1.0 - 0.6 * smoothstep(0.3, 0.9, abs(su)));
  let tex = c0 * 1.1 * K_tex() * (1.0 - 0.3 * calmC) + bigc * K_big() * 1.5 + fine * 0.3 + thr * 0.25 + strc * 0.3 + surge * 0.35;


  var stL = 0.0; var stM = 0.0; var stR = 0.0;
  if (shK > 0.01) {
   let sq = vec2f(mc.x / 60.0 + 0.23, mc.y / gu.tm.z + 0.4);
   let q1 = textureSampleLevel(fB, SR, sq, lod + 2.0); let q2 = textureSampleLevel(fB, SR, sq + vec2f(0.006, 0.0), lod + 2.0);
   let q3 = textureSampleLevel(fA, SR, vec2f(mc.x / 45.0 + 0.71, mc.y / gu.tm.z + 0.13), lod + 2.5);
   stL = clamp(q1.z * 1.6 + q1.y * 0.3, -1.3, 1.3); stM = clamp(q3.w * 6.0 + q1.x * 0.6, -1.3, 1.3); stR = clamp((q1.z - q2.z) * 5.0, -1.5, 1.5);
  }
  let lanes = gLanes(pm.x + fm.y);
  let fing = mix((thr * 0.6 + sub.y * 0.4 + groove * 0.7), (thr * 0.55 + sub.y * 0.3 + groove * 0.65 + stL * 0.25), saturate(shK)) * K_finger();
  let reach = max(reachM, 0.3) * K_clearL() * clamp(1.0 + slow * mix(1.0, 0.5, saturate(sK)) + fl.a.w * 0.5 - fing * 0.2 + surge * 0.1 + lanes * 0.12 * saturate(sK) - K_slive() * aLive * 3.0 * sK, 0.65, 1.4);
  let full = 9.5 * K_clearL(); let sh0 = (1.0 - smoothstep(0.15, 0.55, reach / full)) * 1.2;
  let gcl0 = (1.0 - smoothstep(mix(0.7, 0.85, smoothstep(0.9, 0.5, rN)), 1.35, (max(zl, -1.0) + 0.6) / (reach * K_tLen()))) * K_clear() * smoothstep(1.2, 3.8, reachM * K_clearL() * 1.25 - max(zl, 0.0) * 0.4 / K_tLen() / (1.0 + 0.5 * saturate(calmB)) - 2.0 * (1.0 - smoothstep(-1.5, 1.5, zl)) - fing * 0.7 * smoothstep(0.5, 1.5, reachM)) * smoothstep(sh0 - 2.5, sh0, zl + 1.0);

  let zr = zl + 2.0;
  let band = (1.0 - smoothstep(1.6, 4.2 + 0.8 * min(reachM, 3.0), zr + 2.0 * fg.z * fg.z + slow * 4.0)) * K_roll() * (1.0 - 0.8 * saturate(frayE)) * smoothstep(0.8, 1.2, st4.z + reachM * 0.25);
  let gcl = max(gcl0, saturate(band) * 0.7 * (1.0 - 0.6 * smoothstep(1.0, 3.0, reachM)) * (1.0 - 0.6 * saturate(calmB)));
  let lowA = smoothstep(3.0, 12.0, zl);
  let holdC = smoothstep(1.2, 1.4, st4.z);

  let fillA = (1.0 - smoothstep(0.25, 1.0, (aS - gu.dir.z) / max(gu.dir.w - gu.dir.z, 0.05))) * min(sK, 1.5) * mix(K_fillA(), 1.0, smoothstep(4.0, 7.0, reachM));
  let solved = -0.22 * fillA * inFall * mix(0.4, 1.0, smoothstep(0.5, 3.0, reachM)) + clamp(aD * 0.12, -0.2, 0.2) * lowA * (1.0 - 0.2 * holdC * step(aD, 0.0)) - 0.1 * calmB * (1.0 - 0.75 * holdC) * (1.0 - 0.5 * smoothstep(0.6, 1.0, u));
  let edge = 1.0 - smoothstep(0.01, 0.07, broadL);

  let auK = 1.0 - 0.35 * saturate(sK);
  var W = K_fill() + 0.03 * saturate(sK) - K_topG() * (1.0 - smoothstep(2.0, 14.0, zl)) + solved + auK * (- K_flowW() * 0.15 * (1.0 - smoothstep(0.04, 0.14, broadL)) + K_core() * stream - K_gap() * (1.0 - stream) - K_edgeGap() * max(edge, rimW * 0.7) - 0.2 * saturate(frayE) + (st4.z - 1.0) * 0.25 * stream + 0.08 * calmC) + 0.1 * lowD * (1.0 - saturate(frayE));

  let whole = dom * smoothstep(0.3, 0.8, stream) * smoothstep(0.04, 0.1, broadL) * inFall; let heavyW = wt * inFall * (0.5 + 0.5 * max(dom, smoothstep(0.3, 0.8, stream))); let flk = saturate(fa.w - 1.6) * inFall; W += 0.02 * whole + heavyW * 0.15 * u + 0.25 * flk; let W0 = W;
  W = saturate(saturate(W) * (1.0 - gcl) - 0.1 * gcl);
  let th = (0.5 - W) * 2.8;
  let cw = u_cw(mpp);
  let gm = saturate(gcl * 3.0);
  let gw3 = mix(cw, 0.22, gm);
  let froth = smoothstep(th - gw3, th + gw3, mix(tex, fing * 1.15 + fine * 0.1 - 0.72 - 0.35 * saturate(calmB) - 0.8 * smoothstep(0.9, 0.5, rN) * gcl0, gm));
  let deep = smoothstep(max(th, -0.7), max(th, -0.7) + 1.4, tex);
  let bodyT = 1.0 - exp(-chordL / 0.03);
  let strands = smoothstep(0.4, 1.3, thr + fine * 0.5) * K_strand();
  let tauC = 5.0 * K_body() * (0.6 + 0.4 * deep) * mix(0.6, 1.0, bodyT);
  let tauG = (K_gapT() * (0.3 + 0.9 * bodyT) * mix(mix(0.6, 0.35, gm), 1.0, smoothstep(0.15, 0.65, W)) + strands * 1.0 * smoothstep(0.05, 0.35, W)) * (1.0 - 0.95 * gcl);
  let aT = clamp(1.0 + 0.25 * aD * lowA, 0.6, 1.5) * (1.0 - 0.1 * fillA) * (1.0 + calmB * (0.5 * holdC - 0.2 * (1.0 - holdC)));
  let tau = (1.0 + 0.6 * heavyW * u + 1.2 * flk) * (mix(tauG * (1.0 + 0.6 * lowD + 0.15 * whole), tauC * (1.0 + 0.3 * whole), froth) + K_milk() * 0.3 * bodyT * (1.0 - froth) * (1.0 - gcl)) * aT;

  let glassy = 1.0 - froth;
  let shG = saturate(shK) * glassy;
  var N = normalize(mix(Ns, Ng + Ns * 0.05, 0.75 * mix(0.5, 0.15, glassy) * (1.0 - 0.8 * shG)) + rel * mix(0.5, 0.12, glassy) * K_relief() * (1.0 - 0.8 * shG) + T1x * mix(groove * 0.1, stR * 0.12, shG));
  let ndv0 = dot(N, V); if (ndv0 < 0.05) { N = normalize(N + V * (0.05 - ndv0)); }
  let Nc = normalize(Ns + rel * 0.8 * K_relief());

  let key = normalize(vec3f(side * K_side(), 0.75, K_tilt()) + GL[0].xyz * 0.3);
  let Ts = exp(-tau);
  let lam = saturate(dot(Ns, key) * 0.6 + 0.48 + tex * 0.14);
  let sh = (0.52 + 0.85 * lam * lam + 0.2 * lam) * (0.85 + 0.3 * (Ns.y * 0.5 + 0.5));
  let keyc = normalize(key * vec3f(K_keyX(), 1.0, 1.0) + vec3f(0.0, K_keyY(), 0.0));
  let lamc = dot(Nc, keyc) - dot(Ns, keyc);
  let broadY = E * mix(1.0, sh / K_norm(), saturate(K_shade())) * (1.0 + K_streamL() * (stream - 0.7) + (st4.z - 1.0) * 0.4 * (0.4 + 0.6 * stream));
  let dm = clamp(su * side - 0.25, -1.3, 1.3);
  let domeK = 1.0 - K_dome() * inFall * (0.6 * smoothstep(0.2, 1.2, abs(dm)) + 0.6 * (1.0 - stream));
  Yb = cap(knee(pow(max(broadY, 0.01), K_amp())) * 1.25) * turnK * domeK * (1.0 - K_seam2() * smoothstep(0.15, 0.8, fsh.z + c0 * 0.15)) * (1.0 - 0.3 * K_seam2() * smoothstep(0.6, 1.0, abs(fg.z) + c0 * 0.1) * smoothstep(0.3, 0.7, u)); fr0 = froth;
  var Y = Yb;
  Y *= clamp(1.0 + (lamc + (deep - 0.6) * 0.4 * froth * K_deep() + fine * 0.12 + strc * 0.12) * K_con() * (1.0 - 0.65 * calmC), 0.65, 1.3);
  let pt = c0 + bigc * 0.8 + surge * 0.4 - K_pkT() + 0.4 * (stream - 0.6) + 0.1 * smoothstep(0.1, 0.25, broadL) - 0.25 * smoothstep(0.4, 1.0, abs(fg.z)) - 0.4 * (1.0 - dom) * (1.0 - 0.5 * lowD);
  let pw = cw * 2.0; let pkA = smoothstep(-0.45 - pw, -0.45 + pw, pt); let pkB = smoothstep(0.25 - pw, 0.25 + pw, pt);
  let lead = clamp(-fl.a.z * 2.0, -0.4, 1.0);
  let litS = smoothstep(1.0, 1.25, Yb) * (1.0 - 0.7 * dom);
  Y = min(Y, 1.3);
  Y *= 1.0 + K_pk() * (1.0 + 0.8 * litS) * froth * inFall * (1.0 - 0.65 * calmC) * max(((pkA - 1.0) * 0.7 + (pkB - 0.6 - 0.3 * litS) * 0.4 + lead * 0.2 + sub.z * 0.1) / (1.0 + 0.8 * litS), -0.7);

  let bodyS = clamp(c0 * 1.0 + fl.a.y * side * 0.6 + thr * 0.2 + groove * 0.1, -1.0, 0.8);
  let litK = smoothstep(0.95, 1.2, Yb) * K_litK();
  Y = min(Y, 1.25) * (1.0 + K_pk() * 0.65 * (bodyS - 0.05) * inFall * (0.6 + 0.4 * froth) * (0.8 + 0.9 * lowD));
  Y *= 1.0 - 0.3 * K_darkS() * smoothstep(0.12, 0.28, -fl.b.w + c0 * 0.05 + thr * 0.03 - 0.05 * aD * lowA) * smoothstep(1.0, 6.0, zl) * (1.0 - 0.3 * dom) * (0.5 + 0.5 * froth);
  Y *= 1.0 + K_big() * clamp(bigc + surge * 0.5, -1.0, 0.6) * inFall * (1.2 - 0.5 * dom); Y = clamp(Y, min(Yb, 1.2) * 0.58, 1.45);
  let veilA = saturate(smoothstep(0.6, 1.5, sub.y + sub.z * 0.6 + bigc * 0.4) * K_veil()) * smoothstep(2.0, 10.0, zl) * (1.0 - gcl) * (1.0 - 0.6 * whole);

  Y = min(Y, 1.3) * (1.0 - 0.3 * litK * inFall * smoothstep(0.5, -0.9, c0 + thr * 0.3 + bigc * 0.4 + fl.a.y * side * 0.5));
  Y = mix(Y, max(Y, min(Yb, 1.3) * 1.12), veilA * 0.6) + veilA * 0.08 * (1.0 - 0.7 * saturate(litK));

  let massK = 1.0 - inFall * K_formK() * (0.17 * smoothstep(0.3, -0.9, (fg.z * 0.7 + su * 0.3) * side + c0 * 0.15) + 0.1 * (1.0 - smoothstep(0.8, 1.2, st4.z)) + 0.08 * smoothstep(0.6, 1.0, abs(fg.z) + c0 * 0.1));

  let fallK = 1.0 - inFall * (K_fallG() * smoothstep(0.15, 0.8, u) + K_swellG() * smoothstep(0.1, -0.15, slow + bigc * 0.05) + K_spanG() * smoothstep(0.5, -0.6, pm.x * side / gu.org.w + c0 * 0.06));

  let taperK = 1.0 - 0.7 * smoothstep(0.55, 0.95, u + c0 * 0.06);
  let tallK = 1.0 - smoothstep(0.1, 0.45, u) * taperK * (0.26 * smoothstep(0.25, -0.8, fg.z * side + c0 * 0.15) + 0.24 * (1.0 - smoothstep(0.4, 3.0, st4.x + c0 * 0.4)) * smoothstep(-0.1, 0.25, fg.z * side) + 0.08 * smoothstep(0.5, 0.95, abs(fg.z) + c0 * 0.1) + 0.16 * smoothstep(0.1, 0.9, min(fsh.x, fsh.y) + c0 * 0.12));
  let aerY = 1.0 + 0.04 * aD * lowA;

  var allK = massK * fallK * tallK * aerY; if (allK < 0.65) { allK = 0.65 - 0.2 * (1.0 - exp((allK - 0.65) / 0.2)); }
  allK = mix(allK, max(allK, 0.92), saturate(heavyW * (0.2 + 0.6 * u)));
  allK = mix(allK, max(allK, 1.0), flk); Y = mix(Y, max(Y, 0.9), flk * 0.6);
  Y *= allK; Yb *= allK;
  let src = mix(tintD, tintW, smoothstep(0.5, 1.1, Y)) * Y * base * mix(vec3f(0.92, 1.0, 1.02) * mix(K_gapL(), 1.0, saturate(strands)), vec3f(1.0), froth);
  let L = src * (1.0 - Ts);

  var back = vec3f(0.0);
  let T = exp(-vec3f(0.7, 0.32, 0.36) * min(chordL, 0.15) * 3.0) * Ts;
  if (Ts > 0.03) {
   let off = (N - V * dot(N, V)) * vec3f(1.0, -1.0, 0.0) * 0.012 * K_refr() * (1.0 - 0.5 * shG);
   back = fScene(uv + off.xy);
   let rimI = 1.0 - smoothstep(0.3, 0.8, abs(dot(V, Ns)));
   let inner = white * 0.5;
   back = mix(back * mix(1.0, 0.35, K_dark()) * vec3f(0.85, 1.0, 0.95), inner * 0.4, saturate(rimI * 0.35));

  let over = 1.0 - smoothstep(0.0, 7.0, zr + fg.z * fg.z);
  let gdepth = mix(vec3f(0.035, 0.075, 0.062), vec3f(0.07, 0.15, 0.125), over * over) * vec3f(0.72, 0.9, 0.84) * base * (0.8 + 0.3 * E) * (1.0 + mix(groove * 0.2 + thr * 0.3, groove * 0.12 + stR * 0.25 + stL * 0.15, shG)) * (0.85 + 0.3 * saturate(fg.z * side + 0.5)) + white * (0.01 + 0.1 * (1.0 - gcl) + 0.08 * strands);
   back = mix(back, gdepth, saturate(gcl * 1.6) * 0.95 * K_glass());
  }
  let glass = 1.0 - froth * (1.0 - Ts);
  let ci = saturate(dot(N, V));
  let Fr = min(min((0.02 + 0.98 * pow(1.0 - ci, 5.0)) * 1.4, 0.7) * mix(0.35, 0.8, glass) * K_gloss() + 0.02 * gcl * K_gloss(), 0.8);
  let skyR = 1.0 - smoothstep(-0.3, 5.0, zr + fg.z * fg.z * 1.5 + groove * 0.3 - 1.5 * (1.0 - smoothstep(3.0, 8.0, reachM)));
  let Fr2 = mix(Fr, mix(Fr * 0.4, 0.5, skyR * (0.3 + 0.7 * skyR)), gcl) * (1.0 - 0.3 * shG * (1.0 - skyR));
  var refl = white * 0.5;
  if (Fr2 > 0.03) {
   let R = reflect(rd, N);
   refl = gEnv(wp, gD(R), 0.05 + froth * 0.3 + 0.06 * shG, l) * K_bright() + skyG * 0.6 * smoothstep(0.1, 0.7, R.y) * glass * K_rim();
  }
  col = mix(L + T * back, mix(refl, mix(vec3f(0.15, 0.3, 0.26), vec3f(0.5, 0.6, 0.6), skyR) * white * (0.9 + 0.25 * groove), gcl * saturate(skyR * 1.5) * 0.55), Fr2);

  let key2 = normalize(vec3f(side * 0.6, 0.6, 0.0) + V * 0.75);
  let hv = normalize(key2 + V);
  let Nw = normalize(mix(Ns, N, 0.35));
  let nh = saturate(dot(Nw, hv)); let nh2 = saturate(dot(N, hv));
  let brk = saturate(0.5 + groove * 0.5 + fine * 0.4 * froth + strc * 0.2);
  var spec = (pow(nh, 10.0) * 0.10 + pow(nh, 40.0) * 0.6) * brk * (0.2 + 0.8 * froth);
  spec += pow(nh2, 150.0) * 0.75 * mix(0.3, 1.0, glass);
  let tg = normalize(fd - N * dot(fd, N) + vec3f(1e-4));
  let th_ = dot(tg, hv);
  spec += pow(saturate(1.0 - th_ * th_), 20.0) * smoothstep(0.6, 0.95, nh2) * smoothstep(0.7, 1.6, groove) * 0.8 * mix(0.25, 1.0, glass);
  spec += 0.5 * K_glint() * smoothstep(1.0, 1.5, groove + 0.4 * sin(groove * 3.0)) * smoothstep(0.3, 0.9, dot(Ns, hv) + 0.3) * glass;
  spec += (0.2 * whole + 0.05) * froth * smoothstep(0.55, 0.95, deep) * smoothstep(0.5, 0.9, nh) * (0.5 + 0.5 * brk);
  spec *= 1.0 - 0.4 * shG;
  col += white * spec * K_wet();
  if (shG > 0.01) {

   let lx = fg.z * side; let b1 = exp(-(lx - 0.3) * (lx - 0.3) * 4.0); let b2 = exp(-(lx + 0.6) * (lx + 0.6) * 10.0) * 0.4;
   let s1 = smoothstep(0.3, 1.3, stL + 0.3 * lanes); let s2 = smoothstep(0.5, 1.4, stM + 0.3 * stL);
   let s3 = (1.0 - smoothstep(0.0, 0.25, abs(stM - 0.1))) * smoothstep(-0.3, 0.8, stL);
   let stk = (s1 * 0.5 + s2 * 0.35 + s3 * 0.15) * (0.25 + 0.9 * b1 + b2) + (b1 + b2) * 0.04;
   col += white * vec3f(0.75, 1.0, 0.95) * stk * 0.1 * gcl * shG * K_sheen();
  }
  let bz = (zr - 0.9 - fg.z * fg.z * 1.2 + fl.a.w * 1.2) / 1.0; let bend = exp(-bz * bz);
  let lat = (fg.z - 0.25 * side + groove * 0.12) * 3.5; let lane = exp(-lat * lat) * (1.0 - smoothstep(0.0, reach, zl));
  col += white * vec3f(0.9, 1.0, 1.0) * (bend * 0.08 * saturate(0.75 + groove * 0.4) + lane * 0.12 * saturate(0.5 + groove * 0.8)) * gcl * K_sheen();
  let zs = (zl - 0.2 - 1.5 * fg.z * fg.z + fl.a.w * 1.5) / 0.8;
  col += white * exp(-zs * zs) * saturate(0.6 + groove * 0.5 + bigc * 0.4) * 0.22 * K_crest() * (1.0 - gcl);
  let rimv = pow(1.0 - saturate(dot(normalize(mix(Ns, N, 0.5)), V)), 2.5);
  col += white * 0.3 * rimv * glass * K_rim() * (1.0 - 0.5 * gcl);

  let outerE = frayE;
  let edgeT = 1.0 - smoothstep(0.015, 0.07 + 0.06 * outerE, chordL);
  let tear = clamp(tex * 0.7 + thr * 0.6, -1.5, 1.3) * K_tear() * smoothstep(0.5, 6.0, zl) * (1.0 + 0.6 * outerE);
  let ct = chordL * (1.0 + 1.0 * wt * inFall) * exp2(tear * 1.5 * max(edgeT, saturate(outerE) * 0.7)) / K_cut() * mix(1.0, 0.35, saturate(outerE * outerE) * smoothstep(0.0, 6.0, zl)) * (1.0 + lowD);
  let hard = smoothstep(0.004, 0.012, ct);
  let softc = 1.0 - exp(-max(ct - 0.001, 0.0) / (0.009 * (1.0 + 3.0 * outerE + 1.0 * fsh.z)));
  cover = mix(hard, softc, max(K_soft(), saturate(outerE))) * (1.0 - 0.75 * (1.0 - 0.6 * saturate(wt)) * smoothstep(0.25, 0.95, fsh.z + tex * 0.25) * saturate(K_seam())) * smoothstep(0.02, 0.2, B.x) * smoothstep(0.002, 0.008, broadL / max(K_iso() * (1.0 + 4.0 * fsh.z * K_iso2()), 0.01));
  let zc = zl + K_lift() - 0.4 * saturate(fl0) - 0.6 * (1.0 - saturate(fl0)) * fg.z * fg.z * fg.z * fg.z + slow * 1.2 * (1.0 - 0.6 * saturate(fl0)) + fl0 * (lanes * 0.4 + groove * 0.2);
  cover *= mix(1.0, smoothstep(-1.3 - 0.6 * saturate(fl0), -0.8 + 0.3 * saturate(fl0), zc), K_top());
  cover = mix(cover, smoothstep(0.1, 0.5, cover), K_crest() * (1.0 - 0.5 * saturate(fl0)) * (1.0 - inFall) * (1.0 - 0.6 * saturate(outerE)));
  cover *= 1.0 - 0.25 * saturate(K_low()) * (1.0 - saturate(wt)) * smoothstep(0.7, 1.0, u) * (1.0 - 0.7 * froth * deep);
  cover *= smoothstep(K_foot() - 0.3, K_foot() + 0.5, p.y + c0 * 0.25);

  let wE = saturate(W0 * (1.0 - gcl) * 0.85);

  dbgW = vec2f(aS, mix(wE, froth * (1.0 - 0.5 * Ts), 0.25));
  let dbg = K_debug();
  if (dbg > 6.5) { return vec4f(vec3f(dbgW, cover) * 0.4, 1.0); }
  if (dbg > 1.5) {
   cover = 1.0;
   if (dbg < 2.5) { col = Ns * 0.5 + 0.5; } else if (dbg < 3.5) { col = vec3f(W, froth, stream); }
   else if (dbg < 4.5) { col = vec3f(chordL * 8.0, broadL * 8.0, edge); } else if (dbg < 5.5) { col = vec3f(max(0.4 + tex * 0.3, 0.0)); } else { col = vec3f(E * 0.6, sh * 0.5, 0.0); }
   return vec4f(col, 1.0);
  }
  col = fFog(col, l, wp);
 }
 if (K_debug() > 6.5) { return vec4f(0.0, 0.0, 0.0, 1.0); }
 let ga = smoothstep(K_foot() - 0.5, K_foot() + 0.5, pm0.y) * (1.0 - exp(-F.x * 1.2 * clamp(1.0 + 0.7 * c0 + 0.4 * thr, 0.25, 1.8))) * mix(mix(1.0, 0.6, (1.0 - smap) * smoothstep(0.4, 0.7, u)), K_hide() * (1.0 - 0.4 * smoothstep(0.6, 0.9, u)) * mix(0.5, 1.0, max(fr0 * 0.6, saturate(frayE) * (1.0 - 0.7 * smoothstep(0.03, 0.1, chordL)))), cover * smoothstep(0.02, 0.06, chordL));
 let yf = select(Yb, Yb * clamp(Ef / max(B.w / max(valid, 0.05), 0.1), 0.7, 1.3), B.x >= 0.02) * 1.1;
 let gc = fFog(mix(tintD, tintW, smoothstep(0.5, 1.1, yf)) * min(yf, 1.35) * base, l, wp);
 let o = col * cover * (1.0 - ga) + gc * ga;
 return vec4f(clamp(o, vec3f(0.0), vec3f(60.0)), cover + ga * (1.0 - cover));
}`;
