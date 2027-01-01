import { RING } from './rings.js';
import { SECTIONS } from './sections.js';
import { EXTS } from './ext/list.js';
import { LUT_N, SIG_MAX, modelWGSL } from './lut.js';

const BASE_KNOBS = {
  a0: 1.0,
  a2: 0.901,
  calm: 0.25,
  sigMin: 0.02,
  foot: 1.2,
  aniso: 6.0,
  mod: 0.25,
  gust: 0.08,
  gustSize: 260,
  group: 0.07,
  gustMean: 0.8,
  relief: 1.012,
  reliefG: 0.0,
  reliefN: 22,
  reliefPx: 1.5,
  reliefTop: 3.2,
  reliefBot: 2.0,
  reliefMax: 16,
  reliefStep: 0.045,
  level: 0.126,
  elRef: 0.15,
  elFollow: 0.25,
  flatLo: 0.12,
  flatHi: 0.25,
  gain: 1.04,
  sat: 1.06,
  calmK: 0.5,
  tintR: 1.04,
  tintG: 0.99,
  tintB: 1.0,
  tile: 1.0,
  cal0: 1.185,
  cal1: 1.342,
  cal2: 1.154,
  cal3: 0.991,
  cal4: 1.054,
  cal5: 1.115,
  satLo: 0.97,
  floorK: 0.2,
  detail: 1.32,
  conLo: 0.75,
  conTop: 0.75,
  conA: 0.03,
  conB: 0.085,
  knee: 6,
  bncTrace: 1.0,
  bncSoft: 0.5,
  bncK: 1.0,
  lat: 0.1,
  latG: 0.12,
  sunK: 0.15,
  hueK: 0.12,
  hueE: 0.3,
  quadMin: 0.03,
  remap: 1.0,
  bodyR: 0.004,
  bodyG: 0.008,
  bodyB: 0.011,
  bodyK: 0.6,
  kdR: 0.36,
  kdG: 0.31,
  kdB: 0.58,
  kdK: 1.7,
  bed: 0.8,
  refr: 1.0,
  sss: 0.4,
  bodyVar: 0.5,
  weed: 0.5,
  bedSat: 1.0,
  depthK: 1.0,
  bedG: 0.35,
  wb: 0.6,
  bedN: 1.3,
  bedMix: 0.4,
  refl: 1.0,
  reflBlur: 0.45,
  reflDist: 1.0,
  landK: 1.0,
  skyOcc: 1.0,
  landG: 2.0,
  reflTilt: 0.33,
  reflLat: 0.06,
  glint: 0.8,
  glintW: 1.0,
  glintN: 1.2,
  glintCap: 5.0,
  glintCell: 2.5,
  glintRate: 12.0,
  glintMix: 1.0,
  glintBase: 0.008,
  lap: 1.0,
  wet: 0.9,
  wetH: 0.4,
  gloss: 0.5,
  foam: 1.0,
  edge: 1.0,
  shoreFoam: 0.5,
  dbg: 0,
  react: 0.65,
  topG: 0.8,
  topSat: 0.3,
  topB: 0.95,
  glintX: 14.0,
  gustAir: 1.5,
  reflLift: 0.25,
  bedTop: 1.6,
  rgX: 0,
  rgZ: 0,
  rgDX: 1,
  rgDZ: 0,
  rgLen: 90,
  rgW: 4,
  rgOn: 0,
  rgS: 0.367,
  rgRot: 1.864,
  rgA: 0.9,
  rgG: 1.0,
  rgC: 0.75,
  rgR: 0.984,
  rgF: 0.8,
  rgG2: 1.0,
  rgK: 4.0,
  rgFl: 0.1,
  rgD: 0.1,
  rgSat: 0.95,
  patchC: 0.2,
  patchS: 16,
  farD: 0.25,
  farPx: 5,
  farAn: 8,
  farAir: 0.3,
  lane: 0.08,
  laneS: 1.0,
  lee: 0.1,
  airC: 0.1,
  airS: 3,
  airLat: 0.7,
  airGrp: 0.04,
  airMix: 1.5,
  farRot: 0.6,
  fleck: 1.0,
  fleckD: 0.3,
  fleckS: 0.85,
  fleckB: 0.45,
  lhX: 0,
  lhZ: 0,
  lhOn: 0,
  nrG: 20,
  nrTilt: 0.55,
  nrLat: 0.3,
  nrBlur: 0.25,
  nrLift: 0.4,
  nrFade: 0.4,
  nrSat: 0.5,
  nrCon: 0.7,
  nrRip: 0.7,
  nrCap: 8.0,
  nrStr: 0.7,
  nrT: 0.25,
  nrHue: 0.15,
  nrSc: 2.0,
  nrBig: 0.8,
  nrKeep: 0.5,
  dcr: 0.1,
  dcrL: 2.0,
  dcrS: 1.0,
  patchA: 0.7,
  bncG: 2.2,
  bncS: 0.3,
  bncW: 0.6,
  nsK: 1.0,
  nsSky: 0.385,
  nsHw: 0.029,
  nsB: 0.3,
  nsCon: 1.03,
  nsFar: 0.65,
  nsNear: 1.1,
  nsG: 1.03,
  nc0: 1.85,
  nc1: 1.58,
  nc2: 1.42,
  nc3: 1.22,
  nc4: 1.15,
  nc5: 1.15,
  nsFl: 0.065,
  nsOcc: 1.099,
  nsSig: 1.0,
  nsLat: 0.095,
  nsComp: 0.8,
  nsR: 1,
  nsKnee: 7.123,
  nsPatch: 0.165,
  nsRip: 0.2,
  nsRipL: 0.077,
  nsCar: 0.962,
  nsRipK: 1.25,
  nsTop: 0.0,
  nsVar: 0.084,
  nsLo: -0.3,
  nsDir: 1.529,
  nsRg: 1.0,
  nsRgG: 1.3,
  nsRgG2: 1.569,
  nsRgC: 0.904,
  nsRgC2: 0.7,
  rgCar: 0.128,
  rgRip: 1.592,
  rgOcc: 1.276,
  rgRL: 2.494,
  nsHue: 0.06,
  nsHue2: 0.05,
  nsAs: 0.909,
  nsH: 0.099,
  nsRipB: 1.3,
  nsRipQ: 0.15,
  rgAs: 0.795,
  rgFlr: 0.032,
  rgKnee: 1.286,
  rgRg: 0.809,
  hueA: 0.06,
  hueB: 0.03,
  hueC: 0.04,
  hueS: 0.06,
  hueD: -0.07,
  rgHueK: -0.1,
  rgHueA: -0.02,
  rgHueD: 0.3,
  hueK2: 0.12,
  hueE2: 0.06,
  nrAn: 6.0,
  nrWarm: 0.3,
  nrDash: 1.1,
  topC: 0.14,
  topM: 0.2,
  topR: 0.72,
  topBl: 0.65,
};
export const KNOBS = Object.assign(BASE_KNOBS, ...EXTS.map((e) => e.knobs || {}));
const seg = (k) => {
  for (const e of EXTS) if (e.sections && e.sections[k] !== undefined) return e.sections[k];
  return SECTIONS[k];
};
const hook = (k) => EXTS.map((e) => (e.hooks && e.hooks[k]) || '').join('\n');
const names = Object.keys(KNOBS);
export const KNOB_NAMES = names;
export const KNOB_VEC4 = Math.ceil(names.length / 4);

const earlyExt = EXTS.filter((e) => e.hooks?.early);
const lastExt = earlyExt.length === 1 ? earlyExt[0] : null;
export const HAS_EARLY =
  !!lastExt &&
  !!lastExt.sections?.EDGE &&
  EXTS.every(
    (e, i) =>
      e === lastExt ||
      (!e.hooks?.out && e.sections?.EDGE === undefined && !(i > EXTS.indexOf(lastExt) && e.hooks?.color)),
  );
const index = new Map(names.map((n, i) => [n, i]));
const lit = (v) => `(${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;

const makeSub = (fixed, early) => (s) =>
  s
    .replace(/@@([A-Z]+)@@/g, (m, k) => seg(k))
    .replace(/\/\/@@([a-z]+)@@/g, (m, k) => (k === 'early' && !early ? '' : hook(k)))
    .replace(/\$([A-Za-z0-9]+)/g, (m, n) => {
      const i = index.get(n);
      if (i === undefined) throw new Error('knob ' + n);
      if (fixed && n in fixed) return lit(fixed[n]);
      return `U.k[${i >> 2}].${'xyzw'[i & 3]}`;
    });
const sub = makeSub(null, false);

export const usedKnobs = () =>
  new Set(
    [
      ...(COMMON_SRC + SURFACE_SRC)
        .replace(/@@([A-Z]+)@@/g, (m, k) => seg(k))
        .replace(/\/\/@@([a-z]+)@@/g, (m, k) => hook(k))
        .matchAll(/\$([A-Za-z0-9]+)/g),
    ].map((m) => m[1]),
  );

const HEAD_SRC = /* wgsl */ `
struct Uni {
  cam: vec4f,
  misc: vec4f,
  wind: vec4f,
  sea: vec4f,
  fld: vec4f,
  ctr: vec4f,
  b0: vec4f,
  b2: vec4f,
  b2b: vec4f,
  rings: array<vec4f, ${RING.levels}>,
  k: array<vec4f, ${KNOB_VEC4}>,
};
@group(1) @binding(0) var<uniform> U: Uni;
@group(1) @binding(1) var rep: sampler;
@group(1) @binding(2) var clp: sampler;
@group(1) @binding(3) var waveT: texture_2d<f32>;
@group(1) @binding(4) var fineT: texture_2d<f32>;
@group(1) @binding(5) var fldT: texture_2d<f32>;
@group(1) @binding(6) var hzT: texture_2d_array<f32>;
@group(1) @binding(7) var nzT: texture_2d<f32>;
@group(1) @binding(8) var lutT: texture_2d_array<f32>;
`;
const COMMON_SRC = /* wgsl */ `
const WPI = 3.14159265; const WTAU = 6.2831853;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn pcg3(v0: vec3u) -> vec3u {
  var v = v0 * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v;
}
fn rnd3(v: vec3u) -> vec3f { return vec3f(pcg3(v) >> vec3u(8u)) / 16777216.0; }
fn toF(v: vec2f) -> vec2f { let B = U.b2; return vec2f(B.x * v.x + B.y * v.y, -B.y * v.x + B.x * v.y) * B.z; }
fn windF(v: vec2f) -> vec2f { let w = U.wind.xy; return vec2f(dot(v, w), dot(v, vec2f(-w.y, w.x))); }
fn nz(uv: vec2f, l: f32) -> vec4f { return textureSampleLevel(nzT, rep, uv, l) - 0.5; }

fn field(p: vec2f) -> vec4f {
  let uv = (p - U.fld.xy) * U.fld.z;
  let f = textureSampleLevel(fldT, clp, uv, 0.0);
  let o = max(abs(uv - 0.5) - 0.5, vec2f(0.0));
  let d = length(o) * U.fld.w;
  if (d <= 0.0) { return f; }
  let w = smoothstep(0.0, 80.0, d);
  return mix(f, vec4f(min(f.x, -15.0), max(f.y, 0.0) + d, 1.0, 1.0), w);
}

struct Amp { a: vec2f, s: vec2f, g: f32, mixw: f32 };
var<private> gFoot: f32 = 0.0;
var<private> gHold: f32 = 0.0;
fn amps(p: vec2f, f: vec4f) -> Amp {
  let t = U.cam.w;
  let e = saturate(f.z);
  let q = windF(p);
  let gs = vec2f($gustSize * 1.7, $gustSize);
  let sp = U.wind.z * 0.8;
  let gl0 = log2(max(gFoot * 512.0 / $gustSize, 1.0));
  let g1 = nz((q - vec2f(sp * t, 0.0)) / gs, 1.0 + gl0);
  let g2 = nz((q - vec2f(sp * 0.55 * t, sp * 0.12 * t)) / (gs * 0.61) + 0.37, 1.0 + gl0).g;
  let g = clamp((g1.r + g2) * 2.6, -1.0, 1.0);
  let cg = U.sea.z / U.sea.y * 0.5;
  let gsz = vec2f(U.sea.z * 26.0, U.sea.z * 20.0);
  let gr = clamp(nz((q - vec2f(cg * t, 0.0)) / gsz + 0.11, 1.0 + log2(max(gFoot * 512.0 / gsz.y, 1.0))).r * 4.0, -1.0, 1.0);
  let dl = saturate(-f.x / max(U.sea.x * 2.0, 0.05));
  let s = vec2f($a0 * mix($calm * 0.35, 1.0, smoothstep(0.0, 0.95, e)) * mix(0.55, 1.0, dl), $a2 * mix($calm, 1.0, sqrt(e)));
  let gu = $gust * mix(1.0, $gustAir, smoothstep(15.0, 60.0, U.misc.w));
  let m = vec2f((1.0 + $group * gr) * (1.0 + gu * 0.7 * g), (1.0 + $group * 0.5 * gr) * (1.0 + gu * 1.6 * g * mix(1.8, 0.8, e)));
  var o: Amp;
  o.s = s; o.a = max(s * m, vec2f(0.0)); o.g = g;
  let tsz = 1.0 / U.b0.x;
  let tn = nz(p / (tsz * 3.3) + 0.53, 2.5).g + 0.7 * nz(vec2f(p.y, -p.x) / (tsz * 7.1) + 0.17, 2.5).r;
  o.mixw = $tile * smoothstep(-0.03, 0.03, tn);
  //@@amps@@
  return o;
}
const OFF0 = vec2f(0.37, 0.61);
const RT = mat2x2f(0.9211, 0.3894, -0.3894, 0.9211);
fn t1(uv: vec2f) -> vec2f { return RT * uv + OFF0; }
fn u1(v: vec4f) -> vec4f { return vec4f(v.x, v.yz * RT, v.w); }

fn surge(p: vec2f, f: vec4f) -> f32 {
  let near = 1.0 - smoothstep(2.0, 14.0, abs(f.y));
  if (near <= 0.0) { return 0.0; }
  let t = U.cam.w;
  let ph = nz(p / 90.0, 2.0).r * 14.0;
  let grp = 0.6 + 0.4 * sin(t * 0.75 + ph * 0.7);
  let w = WTAU / (U.sea.y * 1.3);
  let s = sin(t * w + ph + f.y * 0.8) * 0.6 + sin(t * w * 0.63 + ph * 1.7) * 0.4;
  return near * grp * s * U.sea.x * 0.45 * mix(0.25, 1.0, saturate(f.z)) * $lap;
}

fn mixW(a: vec4f, b: vec4f, w: f32) -> vec4f {
  let n2 = 1.0 / (w * w + (1.0 - w) * (1.0 - w));
  let m = mix(a.xyz, b.xyz, w) * sqrt(n2);
  let v = mix(max(a.w - dot(a.yz, a.yz), 0.0), max(b.w - dot(b.yz, b.yz), 0.0), w);
  return vec4f(m, dot(m.yz, m.yz) + v);
}
var<private> gW: f32 = 0.0;
var<private> gM: mat2x2f;
var<private> gR: mat2x2f;
var<private> gL: f32 = 0.0;
fn region(p: vec2f) -> f32 {
  if ($rgOn <= 0.0) { return 0.0; } //REGION
  let d = p - vec2f($rgX, $rgZ); let ax = vec2f($rgDX, $rgDZ);
  let a = dot(d, ax); let c = abs(dot(d, vec2f(-ax.y, ax.x)));
  let wdt = $rgW + max(a, 0.0) * 0.14;
  let e = nz(p / 90.0, 2.0).r * 16.0;
  let low = 1.0 - smoothstep(6.0, 14.0, U.misc.w);
  return $rgOn * low * (1.0 - smoothstep(wdt, wdt + 14.0, c + e)) * (1.0 - smoothstep($rgLen, $rgLen + 30.0, a + e)) * smoothstep(-5.0, 10.0, a);
}
fn setRegion(w: f32) {
  gW = w;
  let c = cos($rgRot); let s = sin($rgRot);
  gR = mat2x2f(c, s, -s, c);
  gM = gR * (1.0 / $rgS);
  gL = -log2($rgS);
}
fn unR(v: vec4f) -> vec4f { return vec4f(v.x * $rgS, v.yz * gR, v.w); }
fn w0(uv: vec2f, lod: f32, w: f32) -> vec4f {
  if (gW <= 0.001) { return w0r(uv, lod, w); }
  let b = unR(textureSampleLevel(waveT, rep, gM * uv, lod + gL));
  if (gW >= 0.999) { return b; }
  return mixW(w0r(uv, lod, w), b, gW);
}
fn h0(uv: vec2f, lod: f32, w: f32) -> f32 {
  if (gW <= 0.001) { return h0r(uv, lod, w); }
  let b = textureSampleLevel(waveT, rep, gM * uv, lod + gL).x * $rgS;
  if (gW >= 0.999) { return b; }
  return mix(h0r(uv, lod, w), b, gW) * inverseSqrt(gW * gW + (1.0 - gW) * (1.0 - gW));
}
fn w0r(uv: vec2f, lod: f32, w: f32) -> vec4f {
  if (w >= 0.999) { return u1(textureSampleLevel(waveT, rep, t1(uv), lod)); }
  let a = textureSampleLevel(waveT, rep, uv, lod);
  if (w <= 0.001) { return a; }
  return mixW(a, u1(textureSampleLevel(waveT, rep, t1(uv), lod)), w);
}
fn h0r(uv: vec2f, lod: f32, w: f32) -> f32 {
  if (w <= 0.001) { return textureSampleLevel(waveT, rep, uv, lod).x; }
  if (w >= 0.999) { return textureSampleLevel(waveT, rep, t1(uv), lod).x; }
  let a = textureSampleLevel(waveT, rep, uv, lod).x; let b = textureSampleLevel(waveT, rep, t1(uv), lod).x;
  return mix(a, b, w) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
}
fn skyR(d: vec3f, r: f32) -> vec3f { return envRadiance(normalize(vec3f(d.x, max(d.y, 0.01), d.z)), r); }
//@@common@@
`;
export const COMMON = HEAD_SRC + sub(COMMON_SRC);

const SURFACE_SRC = /* wgsl */ `
fn w0g(uv: vec2f, gx: vec2f, gy: vec2f, w: f32) -> vec4f {
  if (gW <= 0.001) { return w0gr(uv, gx, gy, w); }
  let b = unR(textureSampleGrad(waveT, rep, gM * uv, gM * gx, gM * gy));
  if (gW >= 0.999) { return b; }
  return mixW(w0gr(uv, gx, gy, w), b, gW);
}
fn w0gr(uv: vec2f, gx: vec2f, gy: vec2f, w: f32) -> vec4f {
  if (w >= 0.999) { return u1(textureSampleGrad(waveT, rep, t1(uv), RT * gx, RT * gy)); }
  let a = textureSampleGrad(waveT, rep, uv, gx, gy);
  if (w <= 0.001) { return a; }
  return mixW(a, u1(textureSampleGrad(waveT, rep, t1(uv), RT * gx, RT * gy)), w);
}

struct VO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) rest: vec2f, @location(2) info: vec2f };

@vertex fn vs(@location(0) g: vec2f, @builtin(instance_index) ii: u32) -> VO {
  let R = U.rings[ii];
  var p = R.xy + g * R.z;
  let rel = abs(p - U.ctr.xy);
  let k = saturate((max(rel.x, rel.y) / (R.z * ${RING.cells / 2}.0) - 0.72) / 0.2);
  p -= fract(g * 0.5) * 2.0 * R.z * k;
  let sp = R.z * (1.0 + k);
  var d = 0.0;
  let fade = 1.0 - smoothstep(1.0, 3.0, sp);
  if (fade > 0.0) {
    let f = field(p);
    d = surge(p, f) * fade;
    //@@vertex@@
  }
  var w = vec3f(p.x, d, p.y);
  let dc = w.xz - U.cam.xz;
  w.y -= dot(dc, dc) / 1.2742e7;
  var o: VO; o.w = w; o.rest = p; o.info = vec2f(d, 0.0); o.pos = toClip(w);
  return o;
}

fn lutUV(mu: f32, sig: f32) -> vec2f {
  let u = sqrt(saturate(mu)); let v = pow(saturate(sig / ${SIG_MAX}), 0.6667);
  return (vec2f(u, v) * ${LUT_N - 1}.0 + 0.5) / ${LUT_N}.0;
}
fn lutA(mu: f32, sig: f32) -> vec4f { return textureSampleLevel(lutT, clp, lutUV(mu, sig), 0, 0.0); }
fn lutB(mu: f32, sig: f32) -> vec4f { return textureSampleLevel(lutT, clp, lutUV(mu, sig), 1, 0.0); }
fn dirEl(h: vec2f, el: f32) -> vec3f { let c = cos(el); return vec3f(h.x * c, sin(el), h.y * c); }
fn toUV(c: vec4f) -> vec2f { return c.xy / c.w * vec2f(0.5, -0.5) + 0.5; }

fn pick8(a: vec4f, b: vec4f, i: i32) -> f32 { let j = i & 7; if (j < 4) { return a[j]; } return b[j - 4]; }
fn skyline(p: vec2f, h: vec2f) -> vec2f {
  let uv = (p - U.fld.xy) * U.fld.z;
  let o = max(abs(uv - 0.5) - 0.5, vec2f(0.0));
  let out_ = length(o) * U.fld.w;
  if (out_ > 600.0) { return vec2f(0.0, 400.0); }
  let an = (atan2(h.y, h.x) / WTAU + 1.0) * 8.0;
  let i = i32(floor(an)); let fr = fract(an);
  let a = textureSampleLevel(hzT, clp, uv, 0, 0.0); let b = textureSampleLevel(hzT, clp, uv, 1, 0.0);
  let c = textureSampleLevel(hzT, clp, uv, 2, 0.0); let d = textureSampleLevel(hzT, clp, uv, 3, 0.0);
  let tn = mix(pick8(a, b, i), pick8(a, b, i + 1), fr);
  let ds = mix(pick8(c, d, i), pick8(c, d, i + 1), fr);
  return vec2f(tn * ds / (ds + out_), ds + out_);
}

fn meanEl(mu: f32) -> f32 {
  let e = asin(saturate(mu));
  return max($elRef, $elRef + max(e - 0.08, 0.0) * $elFollow + max(e - 0.6, 0.0) * (1.0 - $elFollow));
}
fn calK(mu: f32) -> f32 {
  let x = clamp(log2(max(mu, 0.005) / 0.02), 0.0, 5.0);
  var c = array<f32, 6>($cal0, $cal1, $cal2, $cal3, $cal4, $cal5);
  let i = min(i32(x), 4);
  return mix(c[i], c[i + 1], x - f32(i));
}

fn smithL(mu: f32, sig: f32) -> f32 {
  let a = max(mu, 1e-3) / (1.4142 * sig * sqrt(max(1.0 - mu * mu, 1e-4)));
  if (a >= 1.6) { return 0.0; }
  return (1.0 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a);
}

fn glintCell(q: vec2f, lvl: i32, lam: f32, t: f32) -> f32 {
  let id = floor(q); let fq = q - id - 0.5;
  let h = pcg3(vec3u(bitcast<vec2u>(vec2i(id)), u32(lvl + 100)));
  let r0 = vec3f(h >> vec3u(8u)) / 16777216.0;
  let ph = t * $glintRate * (0.7 + 0.6 * r0.x) + r0.y * 7.0;
  let slot = floor(ph); let fr = ph - slot;
  var acc = 0.0;
  for (var k = 0; k < 2; k++) {
    let r = rnd3(vec3u(h.xy, u32(i32(slot) + k + 100000)));
    var cnt: f32;
    if (lam < 6.0) {
      var pk = exp(-lam); var c = pk; cnt = 0.0;
      for (var n = 1; n < 12; n++) { if (r.x <= c) { break; } pk *= lam / f32(n); c += pk; cnt = f32(n); }
    } else {
      let gss = sqrt(-2.0 * log(max(r.x, 1e-4))) * cos(WTAU * r.y);
      cnt = max(lam + sqrt(lam) * gss, 0.0);
    }
    let o = (fq - (r.yz - 0.5) * 0.4) * 2.0;
    let blob = exp(-dot(o, o) * 5.0) * 6.4;
    let shape = mix(blob, 1.0, saturate(lam / 6.0));
    acc += cnt / lam * shape * select(fr, 1.0 - fr, k == 0);
  }
  return acc;
}

fn topW0(y: f32) -> f32 { return smoothstep(0.45, 0.95, y); }
fn nsCal(mu: f32) -> f32 {
  let x = clamp(log2(max(mu, 0.005) / 0.02), 0.0, 5.0);
  var c = array<f32, 6>($nc0, $nc1, $nc2, $nc3, $nc4, $nc5);
  let i = min(i32(x), 4);
  return mix(c[i], c[i + 1], x - f32(i));
}
fn nsResp(a: f32, mu: f32, vx: f32, hz: f32, hw: f32, b2: f32) -> f32 {
  let i2 = 1.0 / (1.0 + a * a); let d = mu - a * vx;
  let F = fres(max(d * sqrt(i2), 0.01));
  let ry = -mu + 2.0 * max(d, 0.01) * i2;
  let e = smoothstep(hz - hw, hz + hw, ry);
  let sky = ($nsSky + 0.15) / ($nsSky + max(ry, 0.0));
  return F * mix(b2, sky, e);
}
//@@surface@@
@fragment fn fs(i: VO) -> SurfaceOut {
  let t = U.cam.w;
  var p = i.rest;
  let tc = frame.camPos - i.w; let dist = length(tc); let V = tc / dist;
  let uvS = screenUV(i.pos);
  let vx = max(length(V.xz), 1e-3);
  let Vh = select(vec2f(1.0, 0.0), V.xz / vx, vx > 2e-3);
  let side = vec2f(-Vh.y, Vh.x);
  let mu = max(V.y, 0.004);
  let tanE = max(V.y, 0.006) / vx;
  let minor = dist * frame.pixelAngle;
  let major = minor / mu;
  let foot = sqrt(minor * major);
  let inv = U.b0.x;

  let f = field(p);
  //@@early@@
  if ($fwOn > 0.0) { gFoot = min(major, minor * 200.0) * smoothstep(150.0, 400.0, dist); }
  var A = amps(p, f);
  //@@view@@
  let rg = region(p);
  setRegion(rg);
  let wsc = mix(1.0, $rgS, rg);
  let wlen = U.sea.z * wsc;
  let hsd = U.b0.w * wsc;
  A.a *= vec2f(mix(1.0, $rgA, rg), mix(1.0, $rgF, rg));
  A.s *= vec2f(mix(1.0, $rgA, rg), mix(1.0, $rgF, rg));

  let rel = $relief * mix(1.0, $rgR, rg) * (1.0 + $reliefG * (1.0 - smoothstep(0.03, 0.15, mu)));
  let sdF = hsd * A.a.x * rel;
  let rk = smoothstep($reliefPx * 0.4, $reliefPx, sdF * 4.0 / minor) * smoothstep(0.05, 0.6, -f.x) * (1.0 - smoothstep(0.6, 0.9, V.y));
  let kr = A.a.x * rel * rk;
  let lr = log2(max(minor * U.b0.z * inv, 1.0));
  let sdH = max(sdF * rk, 1e-4);
  var yHit = 0.0;
  if (rk > 0.01 && kr > 0.0) {
    let uv0 = p * inv; let duv = -Vh * inv;
    let s0 = -min(sdH * $reliefTop / tanE, $reliefMax);
    let s1 = min(sdH * $reliefBot / tanE, $reliefMax * 0.6);
    let len = s1 - s0;
    let nmax = i32($reliefN);
    let dmin = max(wlen * $reliefStep, len / f32(nmax));
    let dmax = max(dmin, wlen * 0.45);
    let ik = 1.0 / (tanE + 0.35 * kr);
    var a = s0; var ga = -a * tanE - h0(uv0 + duv * a, lr, A.mixw) * kr;
    var sHit = s1;
    if (ga < 0.0) { sHit = a; } else {
      for (var it = 0; it < nmax; it++) {
        var b = min(a + clamp(ga * ik, dmin, dmax), s1);
        var gb = -b * tanE - h0(uv0 + duv * b, lr, A.mixw) * kr;
        if (gb < 0.0) {
          for (var r = 0; r < 2; r++) {
            let c = mix(a, b, clamp(ga / max(ga - gb, 1e-7), 0.2, 0.8));
            let gc = -c * tanE - h0(uv0 + duv * c, lr, A.mixw) * kr;
            if (gc < 0.0) { b = c; gb = gc; } else { a = c; ga = gc; }
          }
          sHit = mix(a, b, saturate(ga / max(ga - gb, 1e-7)));
          break;
        }
        a = b; ga = gb;
        if (b >= s1) { break; }
      }
    }
    p = p - Vh * sHit;
    yHit = -sHit * tanE;
  }
  let uv = p * inv;

  let fk = $foot;
  var maj2 = min(major, minor * $aniso);
  if (rk > 0.01) {
    let sc = w0(uv, lr + 1.0, A.mixw).yz * kr;
    let cl = (mu - dot(sc, Vh) * vx) * inverseSqrt(1.0 + dot(sc, sc));
    maj2 = mix(maj2, clamp(minor / max(cl, 0.01), minor, min(major, minor * $aniso * 2.0)), rk);
  }
  let gx = side * minor * fk;
  let gy = Vh * maj2 * fk;
  let s0 = w0g(uv, gx * inv, gy * inv, A.mixw);
  let hn = s0.x / hsd;
  let base2 = 2.0 * $sigMin * $sigMin;
  var lost = base2 + max(s0.w - dot(s0.yz, s0.yz), 0.0) * A.a.x * A.a.x;
  let big = s0.yz * A.a.x;
  let a2 = A.a.y * clamp(1.0 + $mod * (hn - 6.0 * dot(s0.yz, U.wind.xy)), 0.4, 1.8);
  var fine = vec2f(0.0);
  if (minor * fk * 256.0 * U.b2.z > 128.0) { lost += U.b2.w * a2 * a2; } else {
    let s = textureSampleGrad(fineT, rep, toF(p), toF(gx), toF(gy));
    fine = s.yz * a2;
    lost += max(s.w - dot(s.yz, s.yz), 0.0) * a2 * a2;
  }
  let bm = vec2f(U.b0.y, U.b2.w);
  let totMss = base2 + dot(bm, A.a * A.a);
  let stMss = base2 + dot(bm, A.s * A.s);
  var slope = big + fine;
  //@@slope@@
  let sig = sqrt(lost * 0.5);
  let N = normalize(vec3f(-slope.x, 1.0, -slope.y));
  let L = frame.sunDir;
  let Lh = normalize(L.xz + vec2f(1e-5, 0.0));
  var sh = 1.0;
  if (f.y < 120.0) { sh = sunShadowFast(i.w + vec3f(0.0, 0.3, 0.0)); }
  let sunL = frame.sunColor * sh;
  let skyL = frame.skyColor;

  let sigG = sqrt(U.ctr.w * 0.5);
  let air = smoothstep(15.0, 60.0, U.misc.w);
  let sigT = sqrt(max(mix(stMss, totMss, mix($gustMean, 1.0, air)), 1e-4) * 0.5);
  let sigL = sqrt(max(totMss, 1e-4) * 0.5);
  let E = lutA(mu, sigT);
  let EG = lutA(mu, sigG).x;
  let E0 = U.misc.z;
  let eg = min(EG / E0, 1.0);
  var Rm = $level * pow(max(eg, 0.8), 1.0) * pow(min(eg / 0.8, 1.0), $flatHi) * (1.0 + $flatLo * (1.0 - smoothstep(0.04, 0.075, mu))) * pow(E.x / EG, mix($calmK, max($calmK, 1.0), air));
  Rm *= mix(1.0, mix($rgG, $rgG2, smoothstep(0.015, 0.055, mu)), rg);
  let Rh = -Vh;
  let skyM = skyR(dirEl(Rh, min(meanEl(mu), 1.5707)), 0.25);
  let yS = max(lum(skyM), 1e-6);
  //@@mean@@

  let sigS = max(sigL, M_FLOOR);
  let TB = lutB(mu, sigL);
  var f2 = TB.x;
  var hz = M_HZ * sigS;
  var hw = M_HW * sigS;
  var along = dot(slope, Vh);
  let across = dot(slope, side);
  let res = max(totMss - lost, 0.0);
  let share = saturate(res / max(totMss, 1e-5));
  {
    let sdA = max(sqrt(res * 0.5), 1e-3);
    let m = mu / vx / sdA;
    let cm = cdf(m); let pm = 0.3989 * exp(-0.5 * m * m);
    let Z = max(m * cm + pm, 1e-4);
    let ex = -cm / Z; let sv = sqrt(clamp((m * cm + 2.0 * pm) / Z - ex * ex, 0.1, 1.0));
    let occ = rk * saturate(1.0 - (U.b2.w * a2 * a2) / max(res + U.b2.w * a2 * a2 * 0.5, 1e-6) * 0.7);
    let u = (1.0 - occ) * $remap;
    along = along * mix(1.0, sv, u) + ex * sdA * u;
  }
  let nsWt = $nsK * smoothstep(0.2, 0.7, rk) * mix(1.0, $nsTop, smoothstep(0.2, 0.45, mu)) * mix(1.0, $nsRg, rg);
  let tw = select($bncTrace * smoothstep(0.3, 0.8, rk) * smoothstep($bncS, $bncS + 0.3, share), 0.0, nsWt > 0.98);
  if (tw > 0.0) {
    let i2 = 1.0 / (1.0 + along * along);
    let ry0 = -mu + 2.0 * (mu - along * vx) * i2;
    if (ry0 < sigS * $bncG) {
      let rd = normalize(Rh + side * across * 1.5);
      var hmax = -1.0; var sb = vec2f(0.0);
      for (var k = 0; k < 4; k++) {
        let r = wlen * (0.06 + 0.1 * f32(k * k) + 0.06 * f32(k));
        let w = w0(uv + rd * r * inv, lr + 0.5 + 0.5 * f32(k), A.mixw);
        let hh = (w.x * kr - yHit) / r;
        if (hh > hmax) { hmax = hh; sb = w.yz; }
      }
      let wgt = tw * (1.0 - smoothstep(sigS * ($bncG - 0.8), sigS * $bncG, ry0));
      hz = mix(hz, clamp(hmax, -0.5, 0.6), wgt);
      hw = mix(hw, hw * $bncSoft, wgt);
      let c2 = max(-ry0 + dot(sb * A.a.x, rd), 0.03);
      f2 = mix(f2, min(fres(c2), 0.8) * skyG(0.3) * $bncK, wgt * $bncW);
    }
  }
  var R4: vec4f;
  if (sig < $quadMin) { R4 = facet(along, mu, vx, hz, hw, f2); }
  else if (share < 0.03) { let T = lutA(mu, sigL); R4 = vec4f(T.x, T.x * T.z * T.y, T.x * T.z, T.w); }
  else { R4 = facets(along, sig, mu, vx, hz, hw, f2); }

  var ratio = R4.x / max(E.x, 1e-6) * calK(mu);
  let steep = smoothstep(0.25, 0.8, V.y);
  let sdv = max(sqrt(res * 0.5), 0.004);
  let shK = smoothstep(0.0, 0.25, share);
  let latS = clamp(dot(side, Lh) * 2.5, -1.0, 1.0);
  let latK = ($lat * (1.0 - smoothstep(0.1, 0.22, mu)) + $latG * (1.0 - smoothstep(0.03, 0.12, mu)));
  let zl = clamp(across * latS / sdv, -3.0, 3.0) * latK * shK;
  let zs = clamp(-dot(slope, Lh) / sdv, -3.0, 3.0) * $sunK * steep * shK;
  ratio *= exp(zl + zs - 0.5 * (latK * latK * latS * latS + $sunK * $sunK * steep * steep) * shK);
  var ck = $detail * mix($conLo, 1.0, smoothstep($conA, $conB, V.y)) * mix(1.0, $conTop, smoothstep(0.12, 0.4, V.y));
  ck *= mix(1.0, $rgC, rg) * (1.0 + gHold);
  let cgm = U.sea.z / U.sea.y * 0.5;
  let pq = (windF(p) - vec2f(cgm * t, 0.0)) / vec2f($patchS, $patchS * $patchA);
  let pn = nz(pq + 0.17, 1.5 + log2(max(foot * 512.0 / $patchS, 1.0)));
  let pz = clamp(pn.r * 6.0, -2.0, 2.0);
  ck *= exp($patchC * pz);
  let rawR = ratio;
  ratio = pow(max(ratio, 1e-3), ck);
  if ($dcr > 0.0 && share > 0.05 && nsWt < 0.98) {
    let lo = w0(uv, max(lr, log2(max(sqrt(minor * maj2) * U.b0.z * inv, 1.0))) + $dcrL, A.mixw).yz * A.a.x;
    let c2 = big - lo + fine;
    let zc = clamp((dot(c2, Vh) + 0.3 * dot(c2, side)) / (max(sqrt(U.b0.y * 0.5) * A.a.x, 0.01) * $dcrS), -2.5, 2.5);
    let kd = $dcr * shK * (1.0 - 0.5 * rg) * (0.4 + 1.2 * saturate(1.2 - ratio));
    ratio *= exp(kd * zc - 0.3 * kd * kd);
  }
  let air2 = smoothstep(10.0, 30.0, U.misc.w);
  if (air2 > 0.01 && ($airC > 0.0 || $lane > 0.0)) {
    let ka = air2 * (1.0 - topW0(V.y));
    let wq = windF(p);
    let sp = U.wind.z * 0.6;
    let ln0 = nz((wq - vec2f(sp * t, 0.0)) / (vec2f(1400.0, 300.0) * $laneS) + 0.23, 1.0 + log2(max(gFoot * 512.0 / (300.0 * $laneS), 1.0)));
    let ln1 = nz((wq - vec2f(sp * 0.7 * t, 0.0)) / (vec2f(520.0, 90.0) * $laneS) + 0.71, 1.5 + log2(max(foot * 2.0, 1.0)));
    let lz = clamp(ln0.r * 5.0 + ln1.g * 3.0, -2.0, 2.0);
    let slant = 1.0 - smoothstep(0.3, 0.6, V.y);
    let leeK = (1.0 - smoothstep(0.35, 0.95, f.z)) * $lee;
    ratio *= exp(ka * slant * ($lane * lz + leeK));
    if ($airC > 0.0) {
      let sdv0 = max(sqrt(U.b0.y * 0.5), 0.01);
      let agx = side * minor; let agy = Vh * min(major, minor * 3.0);
      let tw = smoothstep(-0.04, 0.04, nz(p / 173.0 + 0.31, 2.0).g);
      let tw2 = smoothstep(-0.04, 0.04, nz(p / 311.0 + 0.77, 2.0).r);
      let s1 = w0gr(uv, agx * inv, agy * inv, tw);
      let R2 = mat2x2f(0.8, 0.6, -0.6, 0.8); let sc2 = inv / $airS;
      let s2 = w0gr(R2 * p * sc2 + 0.21, R2 * agx * sc2, R2 * agy * sc2, tw2);
      let q2 = s2.yz * R2;
      let z1 = (dot(s1.yz, Vh) + $airLat * dot(s1.yz, side)) / sdv0;
      let z2 = (dot(q2, Vh) + $airLat * dot(q2, side)) / sdv0;
      let gq = nz((wq - vec2f(cgm * 1.5 * t, 0.0)) / vec2f(160.0, 220.0) + 0.5, 1.5 + log2(max(foot * 3.0, 1.0)));
      let gz = clamp(gq.r * 6.0, -2.0, 2.0);
      let z = clamp(z1 * 1.6 + z2 * $airMix, -3.0, 3.0) * exp(0.25 * gz - 0.15 * lz);
      let kc = $airC * ka * mix(0.35, 1.0, saturate(f.z));
      ratio *= exp(kc * z - 0.3 * kc * kc + $airGrp * ka * gz);
    }
  }
  if ($farD > 0.0 && nsWt < 1.0) {
    let fw = (1.0 - smoothstep(0.1, 0.7, share)) * mix(1.0, $farAir, air) * (1.0 - topW0(V.y));
    if (fw > 0.01) {
      let cell = max(minor * $farPx, 0.05);
      let lv = log2(cell / 0.25); let l0 = floor(lv); let fr = lv - l0;
      let fgx = side * minor; let fgy = Vh * min(major, minor * $farAn);
      var z = 0.0;
      for (var k = 0; k < 2; k++) {
        let sc = 0.25 * exp2(l0 + f32(k)) * 12.0;
        let o = vec2f(0.37, 0.71) * (l0 + f32(k));
        let an = $farRot + 2.4 * (l0 + f32(k)); let Rf = mat2x2f(cos(an), sin(an), -sin(an), cos(an));
        let s = textureSampleGrad(fineT, rep, Rf * p / sc + o, Rf * fgx / sc, Rf * fgy / sc);
        let sf = s.yz * Rf;
        let wk = select(fr, 1.0 - fr, k == 0);
        z += wk * (dot(sf, Vh) + 0.5 * dot(sf, side)) / max(sqrt(U.b2.w * 0.5), 1e-3);
      }
      z = clamp(z * inverseSqrt(fr * fr + (1.0 - fr) * (1.0 - fr)) * 1.3, -3.0, 3.0);
      let kd = $farD * fw * mix(1.0, $rgD, rg) * mix(0.5, 1.0, saturate(f.z));
      ratio *= exp(kd * z - 0.5 * kd * kd);
    }
  }
  if (ratio > 1.0) { let o = ratio - 1.0; ratio = 1.0 + o / (1.0 + o / mix($knee, $rgK, rg)); }
  let flK = mix($floorK, $rgFl, rg);
  ratio = flK + (1.0 - flK) * ratio;
  var nsV = vec2f(0.0); var nsU = vec3f(0.0);
  {
    let wgt = nsWt;
    if (wgt > 0.0) {
      let lodR = log2(max(wlen * $nsRipL * mix(1.0, $rgRL, rg) * U.b0.z * inv / wsc, 1.0));
      let lodF = log2(max(sqrt(minor * maj2) * U.b0.z * inv, 1.0));
      let car = w0(uv, max(lodR, lodF + 1.0), A.mixw);
      let cs = car.yz * A.a.x; let rs = big - cs + fine;
      let vz = clamp(pn.g * 6.0, -2.0, 2.0) * $nsVar;
      let sl2 = cs * $nsCar * mix(1.0, $rgCar, rg) * exp(vz) + rs * $nsRipK * mix(1.0, $rgRip, rg) * exp(-0.6 * vz);
      nsV = vec2f(dot(rs, side), dot(cs, side)) / max(sdv, 0.02);
      let al = dot(sl2, Vh);
      let rd = normalize(Rh + side * across * $nsDir);
      var hm = $nsLo;
      for (var k = 0; k < 6; k++) {
        let fk2 = f32(k);
        let r = 0.025 * wlen * $nsR * mix(1.0, $rgRg, rg) * exp2(fk2 * 0.95);
        let w = h0(uv + rd * r * inv, lr + 0.6 * fk2, A.mixw);
        hm = max(hm, (w * kr - yHit) / r);
      }
      hm = clamp(hm * $nsOcc * mix(1.0, $rgOcc, rg), -0.3, 0.5);
      let sg = max(sig * $nsSig, 0.004);
      let hw2 = $nsHw + sg * 0.8;
      var acc = 0.0; var ws = 0.0;
      for (var k = 0; k < 3; k++) {
        let a = al + (f32(k) - 1.0) * 1.5 * sg;
        let w = select(0.25, 0.5, k == 1) * max(mu - a * vx, 0.002);
        acc += w * nsResp(a, mu, vx, hm, hw2, $nsB); ws += w;
      }
      var r = acc / ws / max(E.x, 1e-6) * nsCal(mu) * $nsG * mix(1.0, mix($nsRgG2, $nsRgG, smoothstep(0.02, 0.045, mu)), rg);
      let lv = w0(uv, log2(max(wlen * 1.3 * U.b0.z * inv / wsc, 1.0)), A.mixw).w / max(U.b0.y, 1e-6);
      r *= pow(clamp(lv, 0.4, 2.5), $nsComp);
      r *= exp($nsLat * clamp(across * latS / max(sdv, 0.02), -3.0, 3.0) + $nsH * clamp(hn, -2.5, 2.5));
      let con = $nsCon * mix($nsFar, $nsNear, smoothstep(0.03, 0.12, mu)) * ($detail / 1.32) * (1.0 + gHold) * exp($nsPatch * pz) * mix(1.0, mix($nsRgC2, $nsRgC, smoothstep(0.02, 0.045, mu)), rg);
      var l = log(max(r, 1e-3)) * con;
      if (l < 0.0) { l *= $nsAs * mix(1.0, $rgAs, rg); }
      var zr = clamp(dot(rs, Vh) / max(sdv, 0.02), -2.5, 2.5);
      zr = zr + $nsRipQ * (zr * zr - 0.6);
      l += $nsRip * zr * $nsRipB;
      r = exp(l);
      if (r > 1.0) { let o = r - 1.0; r = 1.0 + o / (1.0 + o / ($nsKnee * mix(1.0, $rgKnee, rg))); }
      let flr = $nsFl + $rgFlr * rg;
      r = flr + (1.0 - flr) * r;
      ratio = mix(ratio, r, wgt);
      nsV *= wgt;
      let hq = nz((windF(p) - vec2f(cgm * t, 0.0)) / (vec2f(9.0, 6.0) * wsc) + 0.61, 1.0 + log2(max(foot * 512.0 / (7.0 * wsc), 1.0)));
      nsU = vec3f(clamp(hq.r * 6.0, -2.0, 2.0), clamp(hq.g * 6.0, -2.0, 2.0), clamp((hm - mix(0.1, 0.18, rg)) * 8.0, -2.0, 2.0)) * wgt;
    }
  }
  //@@ratio@@

  var nearW = 0.0;
  @@LAND@@@@BODY@@
  let elD = R4.y / max(R4.z, 1e-5);
  let dsh = R4.z / max(R4.x, 1e-6);
  var hue = skyM / yS;
  let de = clamp((elD - E.y) * dsh, -0.3, 0.5) * $hueE;
  let lr0 = clamp(log(max(ratio, 0.05)), -1.5, 1.5);
  hue *= exp(vec3f(-0.8, -0.05, 0.6) * de + vec3f(1.0, 0.1, -0.5) * ($hueK + $rgHueK * rg) * lr0);
  hue *= exp(vec3f(0.6, -0.25, 0.3) * $nsHue * clamp(nsV.x, -2.5, 2.5) + vec3f(-0.5, -0.1, 0.6) * $nsHue2 * clamp(nsV.y, -2.5, 2.5));
  let gm = vec3f(0.5, -0.35, 0.25); let by = vec3f(-0.5, -0.1, 0.6);
  hue *= exp(gm * (($hueA + $rgHueA * rg) * clamp(nsV.y * 0.7 + nsU.z * 0.7, -2.5, 2.5) + $hueC * nsU.x + $hueD * mix(1.0, $rgHueD, rg) * lr0) + by * ($hueK2 * (1.0 - rg) * min(-lr0, 1.2) * step(0.0, -lr0) + $hueE2 * (1.0 - rg) * max(lr0, 0.0) + $hueB * clamp(nsV.x - nsU.z * 0.5, -2.5, 2.5) + $hueS * nsU.y));
  hue /= lum(hue);
  hue = max(mix(vec3f(1.0), hue, $sat * mix(1.0, $rgSat, rg) * mix($satLo, 1.0, smoothstep(0.03, 0.09, mu)) * mix(1.0, 0.85, smoothstep(0.15, 0.4, mu)) * mix(1.0, $topSat, topW)), vec3f(0.0)) * vec3f($tintR, $tintG, $tintB) * mix(vec3f(1.0), vec3f($topR, 1.0, $topBl), topW);
  let gk = $gain * mix(1.0, $topG, topW);
  let Rcal = Rm * ratio;
  var spec0 = hue * yS * Rcal;
  @@COMPOSE@@
  var glintA = 0.0;
  if ($glint > 0.0 && sh > 0.01) {
    let Hh = normalize(V + L);
    let mss = max(lost, 0.0) * $glintW + $glintBase * (1.0 - 0.7 * (1.0 - share));
    let mU = mss * 0.58; let mC = mss * 0.42;
    let sg = sqrt(mss * 0.5);
    let ds = windF(-Hh.xz / max(Hh.y, 0.05) - slope);
    let x = ds.x * ds.x / mU + ds.y * ds.y / mC;
    let dm = -Hh.xz / max(Hh.y, 0.05);
    let xm = dot(dm, dm) / max(min(stMss, U.ctr.w) * 0.5 * $glintW, 1e-4) + 12.0 * topW;
    if (x < $glintX && xm < 12.0 && Hh.y > 0.05) {
      let pd = exp(-0.5 * x) / (WTAU * sqrt(mU * mC));
      let c4 = Hh.y * Hh.y * Hh.y * Hh.y;
      let nov = max(dot(N, V), 0.5 * sg + 0.02); let nol = max(dot(N, L), 0.3 * sg + 0.02);
      let G = 1.0 / (1.0 + smithL(nov, sg) + smithL(nol, sg));
      let Fg = fres(dot(V, Hh));
      var spec = pd / c4 * Fg * G / (4.0 * nov);
      let cellW = max(minor * $glintCell, 0.01);
      let lv = log2(cellW); let l0 = floor(lv); let fw = lv - l0;
      let st2 = exp2(floor(log2(clamp(major / minor * 0.5, 1.0, 8.0)) + 0.5));
      let ax = select(vec2f(1.0, st2), vec2f(st2, 1.0), abs(Vh.x) > abs(Vh.y));
      var gr = 0.0;
      for (var k = 0; k < 2; k++) {
        let cs = exp2(l0 + f32(k)) * ax;
        let lam = max(cs.x * cs.y * 4000.0 * $glintN * min(pd * 8.0e-4, 1.0), 0.02);
        let w = select(fw, 1.0 - fw, k == 0);
        gr += w * mix(glintCell(p / cs + f32(k) * 0.37, i32(l0) + k, lam, t), 1.0, smoothstep(20.0, 60.0, lam));
      }
      spec *= mix(1.0, gr, $glintMix) * (1.0 - smoothstep($glintX * 0.6, $glintX, x)) * (1.0 - smoothstep(7.0, 12.0, xm));
      var gl = sunL * WPI * spec * $glint * $gain;
      let cap = $glintCap / max(frame.exposure, 1e-4);
      gl = gl / (1.0 + lum(gl) / cap);
      glintA = saturate(lum(gl) * frame.exposure);
      col += gl;
    }
  }

  @@FOAM@@
  if ($fleck > 0.0 && f.z > 0.5 && minor < 0.03 && rg < 0.5) {
    let cs = 6.0;
    let q = windF(p);
    let id = floor(q / cs);
    let h = pcg3(vec3u(bitcast<vec2u>(vec2i(id)), 77u));
    let r0 = vec3f(h >> vec3u(8u)) / 16777216.0;
    let per = 3.0 + 2.0 * r0.x;
    let ph = t / per + r0.y * 10.0; let slot = floor(ph); let age = (ph - slot) * per;
    let r1 = rnd3(vec3u(h.xy, u32(slot) + 1000u));
    if (r1.x < $fleckD * $fleck && age < 2.0) {
      let r2 = rnd3(vec3u(h.yx, u32(slot) + 5000u));
      let life = smoothstep(0.0, 0.2, age) * (1.0 - smoothstep(0.6, 2.0, age));
      let grow = 0.55 + 0.45 * smoothstep(0.0, 0.5, age);
      let c = (id + 0.25 + 0.5 * r1.yz) * cs + vec2f(age * 0.6, 0.0);
      let sz = vec2f(0.08, 0.3) * (0.7 + 0.5 * r2.x) * $fleckS * grow * mix(0.6, 1.0, smoothstep(14.0, 30.0, dist));
      let d = (q - c) / sz;
      let e = dot(d, d);
      if (e < 5.0) {
        let lodn = log2(max(minor * 512.0 / 0.9, 1.0));
        let n1 = nz(p / 0.9 + r2.yz, lodn); let n2 = nz(p / 0.31 + r2.zy, lodn + 1.5);
        let core = 1.0 - e * 0.6 + n1.g * 3.0 + n2.a * 2.4 + n2.r * 1.5 + 0.25 * clamp(hn, -1.5, 1.5);
        let cov = smoothstep(0.35, 0.9, core - (1.0 - life) * 0.9) * (0.5 + 0.5 * saturate(0.5 + n2.g * 4.0 + n2.b * 0.5)) * smoothstep(-1.8, -0.3, hn);
        let aa = (1.0 - smoothstep(0.018, 0.03, minor)) * smoothstep(0.0, 0.3, life) * (1.0 - nearW);
        let fc = vec3f(0.8, 0.84, 0.88) * (vec3f(lum(sunL)) * (0.35 + 0.4 * max(dot(N, L), 0.0)) + skyL * 1.3) * $fleckB;
        col = mix(col, fc, saturate(cov * aa) * 0.8);
      }
    }
  }

  //@@color@@
  let dn = topW0(V.y) * air2;
  if (dn > 0.01 && $topC > 0.0) {
    let tw = smoothstep(-0.04, 0.04, nz(p / 173.0 + 0.31, 2.0).g);
    let R3 = mat2x2f(0.6, 0.8, -0.8, 0.6); let sc3 = inv / 1.3;
    let q3 = w0gr(R3 * p * sc3 + 0.43, vec2f(minor, 0.0) * sc3, vec2f(0.0, minor) * sc3, tw);
    let z3 = clamp(dot(q3.yz, Lh) / max(sqrt(U.b0.y * 0.5), 0.01) * 1.8, -2.0, 3.5);
    let mz = clamp(nz(windF(p) / vec2f(160.0, 110.0) + 0.19, 1.5).r * 6.0 + nz(p / 47.0 + 0.7, 1.5).g * 3.0, -2.0, 2.0);
    let kc = $topC * dn; let km = $topM * dn;
    let zz = z3 * 0.6 + 0.5 * max(z3 - 1.0, 0.0) * 2.0 - 0.15;
    col *= exp(kc * zz * exp(0.4 * mz) - 0.3 * kc * kc + km * mz - 0.5 * km * km);
  }
  let col0 = col;
  col = aerialPerspective(col, i.w);
  @@EDGE@@  let dbg = i32($dbg);
  if (dbg > 0) {
    if (dbg == 1) { col = vec3f(N.x * 2.0 + 0.5, N.z * 2.0 + 0.5, 0.5); }
    if (dbg == 2) { col = vec3f(f.z, f.w, saturate(f.y / 50.0)); }
    if (dbg == 3) { col = vec3f(Rm * 3.0, share, rk); }
    if (dbg == 4) { col = vec3f(A.g * 0.5 + 0.5, A.mixw, 0.0); }
    if (dbg == 5) { col = body * 5.0; }
    if (dbg == 6) { col = landP + vec3f(landW * 0.1, 0.0, 0.0); }
    if (dbg == 7) { col = vec3f(ratio * 0.25); }
    if (dbg == 8) { col = skyM * Rm * gk; }
    if (dbg == 9) { col = vec3f(H / 5.0, fd / 5.0, wd / 5.0); }
    if (dbg == 10) { col = vec3f(yHit / sdH * 0.2 + 0.5); }
    if (dbg == 11) { col = vec3f(mu, rawR, E.x); }
    if (dbg == 12) { col = vec3f(V.y, lum(col0), share); }
    if (dbg == 13) { col = vec3f(mu, ratio, 0.5 + landW); }
    if (dbg == 14) { col = vec3f(spec0 * gk); }
  }
  var react = $react;
  //@@out@@
  return makeOutputEx(col, 1.0, i.w, i.w, saturate(react + glintA * 0.5));
}
`;

export function surfaceCode({ fixed = null, region = true, early = false } = {}) {
  const s = makeSub(fixed, early && HAS_EARLY);
  const common = region ? COMMON_SRC : COMMON_SRC.replace('if ($rgOn <= 0.0) { return 0.0; } //REGION', 'return 0.0;');
  return HEAD_SRC + s(common) + modelWGSL() + s(SURFACE_SRC);
}
export const SURFACE = surfaceCode();

const WET_VS = /@vertex fn vs\(@builtin\(vertex_index\) k: u32\) -> @builtin\(position\) vec4f \{[^}]*\}/;
const WET_SRC = seg('WET');
export const WET_PLANE = WET_VS.test(WET_SRC);
export const WET =
  COMMON +
  sub(
    WET_SRC.replace(
      WET_VS,
      `@vertex fn vs(@builtin(vertex_index) k: u32) -> @builtin(position) vec4f {
  var q = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  if (frame.camPos.y < 1.3) { return vec4f(q[k], 0.0, 1.0); }
  let o = q[k] * 20000.0 + frame.camPos.xz;
  return toClip(vec3f(o.x, -0.4, o.y));
}`,
    ),
  );
