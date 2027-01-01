import { at as calmAt } from '../../../wokfire/calm.js';
import { calmClock, frames, ribbons } from '../../../wokfire/setup.js';
import { fireNoise, NZ } from './noise.js';
import * as __sh from '../../../../core/speed-host.js';
import { responseRamp, locus } from './color.js';
import { makeLamps, NLAMP } from './lamps.js';
import { KNOBS4, CHEAP4, LIVE4 } from './soft.js';
import { tryFast } from './fast.js';

const SLOTS = 64,
  UB = 3072,
  MAXS = 512;

const ONE = { em: 1, peak: 1, blur: 0.75, jit: 0.8 },
  LIVE = { em: 1.0, peak: 1, blur: 0.5, jit: 0.5 };

const KNOBS = {
  kappa: 20,
  thr: 0.12,
  soft: 0.08,
  erode: 0.12,
  warp: 0.008,
  warp2: 0.5,
  detail: 3,
  stretch: 0.5,
  flowT: 0.25,
  erode2: 0.6,
  fine3: 0.4,
  sheet: 1.5,
  iso: 0.35,
  isow: 0.08,
  sheet2: 0.5,
  iso2: 0.65,
  fill: 0.8,
  bodyG: 2,
  fold: 1,
  foldF: 1.5,
  foldS: 4,
  foldN: 0.08,
  foldMod: 0.3,
  absorb: 2,
  peak: 0.2,
  core: 0.5,
  norm: 0.5,
  cool: 0.3,
  gap: 0.5,
  gapS: 1.6,
  wisp: 0.5,
  hMod: 0.3,
  hScale: 1.2,
  lowK: 0.5,
  lowH: 0.14,
  lowCov: 0.4,
  coverS: 0.8,
  hue: 0.5,
  hueS: 1.5,
  jit: 1,
  smokeK: 8,
  steamK: 8,
  smokeAlb: 0.6,
  steamAlb: 0.95,
  sErode: 0.6,
  sWarp: 0.05,
  sDetail: 3,
  sGain: 1.5,
  sCut: 0.03,
  sClear: 0.8,
  sStretch: 0.5,
  sTop: 0,
  sFlow: 3,
  sWisp: 0.6,
  ms: 0.8,
  fireLit: 0.3,
  glow: 0.5,
  glowR: 0.35,
  ambK: 1.5,
  keyK: 0.8,
  keyMax: 3,
  sShade: 0.5,
  dbg: 0,
  spark: 1,
  jet: 1,
  jetLen: 1,
  jetW: 1,
  jetTip: 1,
  under: 1,
  lick: 1,
  lickH: 0.09,
  lickW: 0.022,
  bgC: 0.03,
  sPow: 0.8,
  gapT: 0,
  gapW: 0.12,
  gapZ: 0.6,
  foldB: 0.3,
  fleck: 0,
  fleckT: 0,
  tailCut: 0,
  tailFade: 0,
  tailGap: 0,
  tailK: 0,
  calm: 0,
  calmS: 1.0,
  calmCore: 0,
  calmLow: 0,
  calmFill: 0,
  heatK: 0,
  heatS: 1.0,
  heatV: 2.2,
  hotK: 0,
  tipCut: 0,
  sRise: 0,
  sRoll: 0,
  sRollS: 0.8,
  sRollK: 0,
  sGrow: 0,
  sGrow0: 0,
  sGrowT: 0.5,
  sWarm: 0,
  sCon: 0,
  sMax: 100,
  sSoft: 0,
  wall: 0,
  wallR: 3,
  wallAdd: 0,
  wallNear: 1.1,
  wallG: 0.45,
  wallB: 0.14,
  wallN: 0.6,
  sSway: 0,
  sThin: 0,
  tailH: 0,
  glowG: 0.33,
  sWispS: 0.7,
  wallFl: 0.12,
  wallUp: 0.25,
  wallDeck: 0,
  sWide: 0,
  stDuck: 0,
  underK: 0,
  sEarly: 0,
  sGrowW: 0.3,
  spreadK: 0,
  sRoot: 0,
  emK: 1,
  blur: 0.5,
  blurR: 1,
  peakK: 1,
  cutS: 1,
  halo: 0,
  haloR: 0.3,
  coreK: 0,
};
const KN = Object.keys(KNOBS);
const K2AT = 376;
const KN4 = Object.keys(KNOBS4);
const knobs = (code) =>
  code.replace(/\$([A-Za-z0-9]+)/g, (m, k) => {
    const i = KN.indexOf(k);
    if (i >= 0) return `u.K[${i >> 2}].${'xyzw'[i & 3]}`;
    const j = KN4.indexOf(k);
    if (j < 0) throw new Error('knob ' + k);
    return `u.K2[${j >> 2}].${'xyzw'[j & 3]}`;
  });

const COMMON = (M) => /* wgsl */ `
struct U {
  vp: mat4x4f,
  eye: vec4f,   //
  f: vec4f,     //
  r: vec4f,     //
  u: vec4f,     //
  res: vec4f,   //
  fa: vec4f,    //
  sa: vec4f,    //
  amb: vec4f,   //
  kp: vec4f,    //
  ki: vec4f,    //
  cen: vec4f,   //
  m0: vec4f, m1: vec4f, m2: vec4f,
  env: vec4f,   //
  sh: vec4f,    //
  L: array<vec4f, 16>,
  K: array<vec4f, 36>,
  tm: vec4f,    //
  wl: vec4f,    //
  spare: array<vec4f, 14>, //
  lo: vec4f,    //
  va: vec4f,    //
  la: vec4f, lb: vec4f, //
  kd: vec4f,    //
  x2: vec4f,    //
  K2: array<vec4f, 48>,
  x3: vec4f,    //
  x4: vec4f,    //
  x5: vec4f,    //
  P: array<vec4f, 16>, //
};
@group(0) @binding(0) var<uniform> u: U;
const ORG = vec3f(${M.org.map((v) => v.toFixed(5)).join(',')});
const H = ${M.h.toFixed(6)};
const DIM = vec3f(${M.n.map((v) => v.toFixed(1)).join(',')});
const SIZE = DIM * H;
const BUR = vec4f(${[M.burner.x, M.burner.head, M.burner.z, M.burner.headR].map((v) => v.toFixed(5)).join(',')});
const BTOP = ${M.burner.top.toFixed(5)};
const WK = ${M.shape.K.toFixed(5)}; const WR = ${M.shape.R.toFixed(5)}; const WD = ${M.shape.D.toFixed(5)};
const PI = 3.14159265;
const FWD = vec3f(${M.fwd[0].toFixed(5)}, 0, ${M.fwd[2].toFixed(5)});
fn segD(p: vec3f, a: vec3f, b: vec3f) -> f32 { let ab = b - a; let h = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0); return length(p - a - ab * h); }
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn uvw(p: vec3f) -> vec3f { return (p - ORG) / SIZE; }
fn toL(p: vec3f) -> vec3f { let d = p - vec3f(u.m0.w, u.m1.w, u.m2.w); return vec3f(dot(d, vec3f(u.m0.x, u.m1.x, u.m2.x)), dot(d, vec3f(u.m0.y, u.m1.y, u.m2.y)), dot(d, vec3f(u.m0.z, u.m1.z, u.m2.z))); }
fn toW(l: vec3f) -> vec3f { return vec3f(dot(u.m0.xyz, l) + u.m0.w, dot(u.m1.xyz, l) + u.m1.w, dot(u.m2.xyz, l) + u.m2.w); }
fn lampE(i: i32, p: vec3f) -> vec3f { let A = u.P[i * 4]; let I = u.P[i * 4 + 1]; let D = u.P[i * 4 + 2]; let dv = p - A.xyz; let d2 = max(dot(dv, dv), 1e-4);
  var k = 1.0 / (d2 + A.w * A.w + 0.04);
  if (D.w > -2.5) { let c = dot(dv, D.xyz) / sqrt(d2); k *= select(max(c, 0.0), smoothstep(D.w, u.P[i * 4 + 3].x, c), D.w > -1.5); }
  if (I.w > 0.0) { let q = d2 / (I.w * I.w); k /= 1.0 + q * q; }
  return I.rgb * k; }
fn hg(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-3), 1.5)); }
`;

function unpackShader(M, G, name) {
  return (
    COMMON(M) +
    /* wgsl */ `
@group(0) @binding(1) var<storage, read> tab: array<i32>;
@group(0) @binding(2) var<storage, read> dat: array<u32>;
@group(0) @binding(3) var dst: texture_storage_3d<rgba8unorm, write>;
const GD = vec3i(${G.n.join(',')}); const BD = vec3i(${G.bn.join(',')});
fn byteAt(i: u32) -> f32 { return f32((dat[i >> 2u] >> ((i & 3u) * 8u)) & 255u) / 255.0; }
fn fetch(fr: i32, c: vec3i) -> vec2f { let b = c >> vec3u(3u); let id = tab[fr * ${G.NB} + b.x + BD.x * (b.y + BD.y * b.z)]; if (id < 0) { return vec2f(0); }
  let l = c & vec3i(7); let i = u32(id * 512 + l.x + 8 * l.y + 64 * l.z) * ${G.ch}u;
  ${G.ch === 1 ? 'return vec2f(byteAt(i), 0);' : 'return vec2f(byteAt(i), byteAt(i + 1u));'} }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) { let c = vec3i(g); if (any(c >= GD)) { return; }
  let fr = ${name}; textureStore(dst, c, vec4f(fetch(i32(fr.x), c), fetch(i32(fr.y), c))); }`
  );
}

export async function makeGPU(d, fire, opts) {
  const M = fire.meta,
    look = { ...fire.look, ...(opts.look || {}) };
  for (const k of KN4) if (look[k] === undefined) look[k] = KNOBS4[k];
  if (look.cheap === undefined) look.cheap = opts.cheap ?? 0;
  const live = (opts.quality ?? fire.quality) === 'live';
  const store = fire.store();
  await store.ready;
  const L_ = (a, b) => (live ? b : a);
  const sbuf = (a) => {
    const n = Math.max(16, Math.ceil(a.byteLength / 4) * 4),
      b = d.createBuffer({ size: n, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    let src = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    if (src.length % 4) {
      const c = new Uint8Array(n);
      c.set(src);
      src = c;
    }
    if (src.length) d.queue.writeBuffer(b, 0, src);
    return b;
  };
  const tex3 = (n, format, usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING) =>
    d.createTexture({ size: n, dimension: '3d', format, usage });
  const lin = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const rep = d.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
  });
  const CU = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
  const nzT = tex3([NZ, NZ, NZ], 'rgba8unorm', CU);
  d.queue.writeTexture({ texture: nzT }, fireNoise(), { bytesPerRow: NZ * 4, rowsPerImage: NZ }, [NZ, NZ, NZ]);
  const RR = 3,
    rampT = d.createTexture({ size: [256, RR], format: 'rgba16float', usage: CU });
  const setRamp = (L) => {
    const all = new Float32Array(256 * 4 * RR);
    all.set(responseRamp(L), 0);
    all.set(
      responseRamp({ ...L, blueK: (L.blueK ?? 1) * (L.hueB ?? 0.3), sat: (L.sat ?? 1) * (L.hueG ?? 1.05) }),
      1024,
    );
    for (let i = 0; i < 256; i++) all.set([...locus(i, L), 1], 2048 + i * 4);
    d.queue.writeTexture({ texture: rampT }, toHalf(all), { bytesPerRow: 2048 }, [256, RR]);
  };
  setRamp(look);
  const ubuf = d.createBuffer({ size: SLOTS * UB, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let lastF = '',
    lastS = '',
    lastT = null,
    lastH = '',
    lastL = -9;
  const VN = store.V.n,
    VQ = VN[0] * VN[1] * VN[2],
    vStep = store.V.step,
    vCnt = store.V.frames;
  const GF = store.F,
    GS = store.S;
  const empty = (n) =>
    d.createBuffer({
      size: Math.max(16, Math.ceil(n / 4) * 4),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
  const fT = sbuf(new Int32Array(GF.frames * GF.NB).fill(-1)),
    sT = sbuf(new Int32Array(GS.frames * GS.NB).fill(-1)),
    fD = empty(GF.bytes),
    sD = empty(GS.bytes),
    velB = empty(vCnt * VQ * 4);
  const up = (g, G, T, D) => {
    if (g.f1 > g.f0) d.queue.writeBuffer(T, g.f0 * G.NB * 4, g.table);
    if (g.data.length) d.queue.writeBuffer(D, g.b0 * 1024, g.data);
  };
  const unsub = store.subscribe((s) => {
    up(s.F, GF, fT, fD);
    up(s.S, GS, sT, sD);
    if (s.V.data.length) d.queue.writeBuffer(velB, s.V.v0 * VQ * 4, s.V.data);
    lastT = null;
    lastF = lastS = lastH = '';
  });
  const SL = live;
  const CN = live ? M.n.map((v) => Math.round(v * (opts.volScale ?? 0.6))) : M.n;
  const tF = tex3(GF.n, 'rgba8unorm'),
    tS = tex3(GS.n, 'rgba8unorm'),
    tC = tex3(CN, 'rgba8unorm');
  const LN = M.n.map((v) => (live ? Math.ceil(v / 6) : v / 4)),
    tL0 = tex3(LN, 'rgba16float'),
    tL1 = tex3(LN, 'rgba16float'),
    tV = tex3(VN, 'rgba16float');
  const mod = async (code0, label) => {
    const code = knobs(code0);
    const m = d.createShaderModule({ code, label });
    const info = await m.getCompilationInfo();
    const e = info.messages.filter((x) => x.type === 'error');
    if (e.length)
      throw new Error(
        'fire ' +
          label +
          ': ' +
          e
            .slice(0, 5)
            .map((x) => `${x.lineNum}: ${x.message} | ${code.split('\n')[x.lineNum - 1]}`)
            .join('\n'),
      );
    return m;
  };
  const C = COMMON(M);
  const QD = `const QD = vec3i(${VN.join(',')}); const QN = ${VQ}; const LD = vec3i(${LN.join(',')});`;
  const velS =
    C +
    QD +
    /* wgsl */ `
@group(0) @binding(1) var<storage, read> vb: array<u32>;
@group(0) @binding(2) var dst: texture_storage_3d<rgba16float, write>;
fn lv(f: i32, i: i32) -> vec3f { return unpack4x8snorm(vb[f * QN + i]).xyz * (127.0 / 20.0); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) { let c = vec3i(g); if (any(c >= QD)) { return; } let i = c.x + QD.x * (c.y + QD.y * c.z);
  textureStore(dst, c, vec4f(mix(lv(i32(u.va.x), i), lv(i32(u.va.y), i), u.va.z), 0)); }`;
  const prepS =
    C +
    /* wgsl */ `
@group(0) @binding(1) var tf: texture_3d<f32>; @group(0) @binding(2) var ts: texture_3d<f32>; @group(0) @binding(3) var tv: texture_3d<f32>;
@group(0) @binding(4) var sm: sampler; @group(0) @binding(5) var dst: texture_storage_3d<rgba8unorm, write>;
fn fl(q: vec3f, v: vec3f) -> vec2f { let a = u.fa.z; let A = textureSampleLevel(tf, sm, q - v * a * u.fa.w, 0.0).xy; let B = textureSampleLevel(tf, sm, q + v * (1.0 - a) * u.fa.w, 0.0).zw;
  let wa = (1.0 - a) * (A.x * A.x + 1e-4); let wb = a * (B.x * B.x + 1e-4); return vec2f(mix(A.x, B.x, a), (A.y * wa + B.y * wb) / (wa + wb));
}
const CD = vec3f(${CN.map((v) => v.toFixed(1)).join(',')});
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) { let c = vec3i(g); if (any(vec3f(c) >= CD)) { return; }
  let q = (vec3f(c) + 0.5) / CD; let v = textureSampleLevel(tv, sm, q, 0.0).xyz / SIZE;
  var f = vec2f(0); if (u.env.x > 0.0) { f = fl(q, v); }
  let a = u.sa.z; let A = textureSampleLevel(ts, sm, q - v * a * u.sa.w, 0.0).xy; let B = textureSampleLevel(ts, sm, q + v * (1.0 - a) * u.sa.w, 0.0).zw;
  textureStore(dst, c, vec4f(f.x, mix(A, B, a), f.y)); }`;
  const HQ = M.qn[0] * M.qn[1] * M.qn[2],
    hB = sbuf(fire.data.heat);
  const heatS =
    C +
    /* wgsl */ `
@group(0) @binding(1) var<storage, read> hb: array<u32>; @group(0) @binding(2) var dst: texture_storage_3d<rgba16float, write>;
const HD = vec3i(${M.qn.join(',')});
fn hv(f: i32, c: vec3i) -> f32 { if (any(c < vec3i(0)) || any(c >= HD)) { return 0.0; } let i = u32(f * ${HQ} + c.x + HD.x * (c.y + HD.y * c.z)); return f32((hb[i >> 2u] >> ((i & 3u) * 8u)) & 255u) / 255.0; }
fn hf(c: vec3i) -> f32 { return mix(hv(i32(u.fa.x), c), hv(i32(u.fa.y), c), u.fa.z); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) { let c = vec3i(g); if (any(c >= HD)) { return; }
  if (u.env.x <= 0.0) { textureStore(dst, c, vec4f(0)); return; }
  let h0 = hf(c); var s = h0 * 2.0; var w = 2.0;
  for (var k = -1; k <= 1; k++) { for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { let o = vec3i(i, j, k); let ww = 1.0 / (1.0 + f32(i * i + j * j + k * k)); s += hf(c + o) * ww; w += ww; } } }
  //
  var f = 0.0; var fw = 0.0;
  for (var k = 0; k < ${L_(14, 10)}; k++) { let fk = f32(k) + 0.5; let y = 1.0 - 2.0 * fk / ${L_(14, 10)}.0; let rr = sqrt(max(0.0, 1.0 - y * y)); let an = fk * 2.39996;
    let o = vec3i(round(vec3f(cos(an) * rr, y - 0.5, sin(an) * rr) * (2.5 + 2.5 * fract(fk * 0.618)))); f += hf(c + o); fw += 1.0;
}
  textureStore(dst, c, vec4f(h0, s / w, f / fw, 0)); }`;
  const lightS =
    C +
    QD +
    /* wgsl */ `
@group(0) @binding(1) var tc: texture_3d<f32>; @group(0) @binding(2) var sm: sampler;
@group(0) @binding(3) var o0: texture_storage_3d<rgba16float, write>; @group(0) @binding(4) var o1: texture_storage_3d<rgba16float, write>;
fn ext(s: vec4f) -> f32 { return (s.y * s.y * $smokeK * $xSmk + s.z * s.z * $xStm) * 1.0; }
fn od(p: vec3f, dir: vec3f, len: f32, n: i32) -> f32 { var s = 0.0; let st = len / f32(n); for (var i = 0; i < min(n, 16); i++) { let q = uvw(p + dir * (f32(i) + 0.5) * st); if (any(q < vec3f(0)) || any(q > vec3f(1))) { break; } s += ext(textureSampleLevel(tc, sm, q, 0.0)); } return s * st; }
fn msT(o: f32) -> f32 { return exp(-o) + $ms * (0.5 * exp(-o * 0.35) + 0.25 * exp(-o * 0.12)); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) { let c = vec3i(g); if (any(c >= LD)) { return; }
  let q = (vec3f(c) + 0.5) / vec3f(LD); let p = ORG + q * SIZE;
  //
  var occ = vec2f(0); var near = 0.0;
  for (var k = 0; k < 27; k++) { let o = vec3f(f32(k % 3 - 1), f32((k / 3) % 3 - 1), f32(k / 9 - 1)); let s = textureSampleLevel(tc, sm, q + o * max(${L_('0.024', '0.03')}, 3.0 * H) / SIZE, 0.0); occ = max(occ, vec2f(s.x, max(s.y, s.z))); }
  for (var k = 0; k < 8; k++) { let o = vec3f(f32(k & 1), f32((k >> 1) & 1), f32(k >> 2)) * 2.0 - 1.0; let s = textureSampleLevel(tc, sm, q + o * 1.2 / DIM, 0.0); occ = max(occ, vec2f(s.x, max(s.y, s.z))); near += s.x * s.x / 8.0; }
  for (var k = 0; k < 6; k++) { var o = vec3f(0); o[k >> 1] = f32(k & 1) * 2.0 - 1.0; let s = textureSampleLevel(tc, sm, q + o * 0.05 / SIZE, 0.0); near += s.x * s.x / 6.0; }
  var E = vec3f(0); var ko = 0.0; var ao = 1.0;
  
  if (occ.y > 0.0 || ${SL ? 'false' : 'occ.x > 0.0'}) {
    for (var i = 0; i < ${M.NL}; i++) { let A = u.L[i * 2]; let I = u.L[i * 2 + 1].rgb; if (I.r < ${live ? '0.05' : '1e-3'}) { continue; }
      let dv = A.xyz - p; let d2 = dot(dv, dv); let dl = sqrt(d2) + 1e-4; let o = od(p, dv / dl, min(dl, 0.8), ${live ? 2 : L_(8, 4)});
      E += I / (d2 + A.w * A.w + 0.01) * msT(o); }
    if (u.kp.w > 0.5 && u.x3.z < 0.5) { let dv = u.kp.xyz - p; ko = od(p, normalize(dv), 0.7, ${L_(10, 5)}); }
    var a = 0.0; ${L_('a += od(p, vec3f(0, 1, 0), 0.4, 5); a += od(p, vec3f(0.8, 0.6, 0), 0.4, 4); a += od(p, vec3f(-0.8, 0.6, 0), 0.4, 4); a += od(p, vec3f(0, 0.6, 0.8), 0.4, 4); a += od(p, vec3f(0, 0.6, -0.8), 0.4, 4);\n    ao = msT(a / 5.0)', 'a += od(p, vec3f(0, 1, 0), 0.4, 3); a += od(p, vec3f(0.7, 0.6, 0.4), 0.4, 3); a += od(p, vec3f(-0.7, 0.6, 0.4), 0.4, 3); a += od(p, vec3f(0, 0.6, -0.8), 0.4, 3);\n    ao = msT(a / 4.0)')} / (1.0 + 0.75 * $ms);
  }
  textureStore(o0, c, vec4f(min(E, vec3f(2000)), ko)); textureStore(o1, c, vec4f(ao, occ, near)); }`;
  const lampS =
    C +
    QD +
    /* wgsl */ `
@group(0) @binding(1) var tc: texture_3d<f32>; @group(0) @binding(2) var sm: sampler; @group(0) @binding(3) var th: texture_3d<f32>;
@group(0) @binding(4) var o2: texture_storage_3d<rgba16float, write>; @group(0) @binding(5) var l1: texture_3d<f32>;
fn ext(s: vec4f) -> f32 { return (s.y * s.y * $smokeK * $xSmk + s.z * s.z * $xStm) * 1.0; }
fn od(p: vec3f, dir: vec3f, len: f32, n: i32) -> f32 { var s = 0.0; var tt = 0.0; var st = len / f32(n) * 0.5; for (var i = 0; i < n; i++) { let q = uvw(p + dir * (tt + 0.5 * st)); if (any(q < vec3f(0)) || any(q > vec3f(1))) { break; } s += ext(textureSampleLevel(tc, sm, q, 0.0)) * st; tt += st; st *= 1.35; } return s; }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) { let c = vec3i(g); if (any(c >= LD)) { return; }
  let q = (vec3f(c) + 0.5) / vec3f(LD); let p = ORG + q * SIZE; let oc = textureLoad(l1, c, 0);
  var E = vec3f(0); var hot = 0.0;
  if (oc.z > 0.0) {
    if (u.x3.z > 0.5) { for (var i = 0; i < ${live ? 3 : NLAMP}; i++) { let I = lampE(i, p); if (I.r + I.g < ${live ? '0.05' : '1e-3'}) { continue; }
      let dv = u.P[i * 4].xyz - p; let dl = length(dv); let o = od(p, dv / dl, min(dl, 0.8), ${live ? 3 : L_(7, 4)}) * $xSelf;
      E += I * (exp(-o) + $xMs * (0.45 * exp(-o * 0.3) + 0.2 * exp(-o * 0.1)));
}
}
    if (u.env.x > 0.0 || u.sh.z > 0.01) { let h = textureSampleLevel(th, sm, q, 0.0);
      let cv = u.cen.xyz - p; let dl = length(cv) + 1e-3; let o = od(p, cv / dl, min(dl, 0.7), ${L_(5, 3)}) * $xSelf;
      let up_ = length(vec3f(cv.x, cv.y * select(1.5, 0.55, cv.y < 0.0), cv.z));
      hot = (h.y * 1.5 + h.z * 2.5) + 0.7 * max(u.cen.w, u.sh.z) * exp(-up_ / (0.4 * max($glowR, 0.05) / 0.45)) * (exp(-o) + 0.5 * exp(-o * 0.25));
}
}
  textureStore(o2, c, vec4f(min(E, vec3f(2000)), hot)); }`;
  const supS =
    C +
    QD +
    /* wgsl */ `
@group(0) @binding(1) var tc: texture_3d<f32>; @group(0) @binding(2) var sm: sampler; @group(0) @binding(3) var o2: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) { let c = vec3i(g); if (any(c >= LD)) { return; }
  let q = (vec3f(c) + 0.5) / vec3f(LD); var s = 0.0; var w = 0.0; var sm2 = 0.0;
  for (var k = 0; k < ${L_(48, 20)}; k++) { let fk = f32(k) + 0.5; let y = 1.0 - 2.0 * fk / ${L_(48, 20)}.0; let rr = sqrt(max(0.0, 1.0 - y * y)); let an = fk * 2.39996; let rad = 0.11 * pow(fract(fk * 0.618034), 0.5);
    let o = vec3f(cos(an) * rr, y * 1.3, sin(an) * rr) * rad; let v = textureSampleLevel(tc, sm, q + o / SIZE, 0.0);
    let ww = 1.0 - 0.6 * rad / 0.11; s += v.x * ww; w += ww; sm2 += v.y * v.y * ww;
}
  textureStore(o2, c, vec4f(s / w, sm2 / w, u.sh.w, 0)); }`;
  const marchS =
    C +
    /* wgsl */ `
@group(0) @binding(1) var tc: texture_3d<f32>; @group(0) @binding(2) var sm: sampler;
@group(0) @binding(3) var l0: texture_3d<f32>; @group(0) @binding(4) var l1: texture_3d<f32>;
@group(0) @binding(5) var tv: texture_3d<f32>; @group(0) @binding(6) var nzT: texture_3d<f32>; @group(0) @binding(7) var rs: sampler;
@group(0) @binding(8) var ramp: texture_2d<f32>; @group(0) @binding(9) var dep: texture_depth_2d; @group(0) @binding(10) var l2: texture_3d<f32>;
@group(0) @binding(11) var l3: texture_3d<f32>; @group(0) @binding(12) var th: texture_3d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0, 1); }
fn resp(e: f32, h: f32) -> vec4f { let x = (sat((log2(max(e, 1e-6)) + 8.0) / 16.0) * 255.0 + 0.5) / 256.0;
  return mix(textureSampleLevel(ramp, sm, vec2f(x, 0.5 / 3.0), 0.0), textureSampleLevel(ramp, sm, vec2f(x, 1.5 / 3.0), 0.0), sat(h));
}
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
//
fn flown(p: vec3f, v: vec3f, sc: vec3f, per: f32) -> vec4f {
  let t = u.eye.w / per; let a = fract(t); let b = fract(t + 0.5); let wa = 1.0 - abs(2.0 * a - 1.0); let wb = 1.0 - wa;
  let na = textureSampleLevel(nzT, rs, (p - v * (a - 0.5) * per) * sc + floor(t) * 0.37, 0.0) - 0.5;
  let nb = textureSampleLevel(nzT, rs, (p - v * (b - 0.5) * per) * sc + floor(t + 0.5) * 0.61 + 0.5, 0.0) - 0.5;
  return (na * wa + nb * wb) / sqrt(wa * wa + wb * wb);
}
//
fn depthAt(c: vec2i) -> f32 { let k = i32(u.lo.z); let hi = vec2i(u.res.xy) - 1;
  if (k == 1) { return textureLoad(dep, min(c, hi), 0); }
  let b = c * k; return min(min(textureLoad(dep, min(b, hi), 0), textureLoad(dep, min(b + vec2i(1, 0), hi), 0)), min(textureLoad(dep, min(b + vec2i(0, 1), hi), 0), textureLoad(dep, min(b + vec2i(1, 1), hi), 0)));
}

@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let fp = fc.xy * u.lo.z;
  let nd = vec2f(fp.x / u.res.x * 2.0 - 1.0, 1.0 - fp.y / u.res.y * 2.0) - u.sh.xy;
  let dir = normalize(u.f.xyz + u.r.xyz * nd.x * u.f.w * u.r.w + u.u.xyz * nd.y * u.f.w); let o = u.eye.xyz;
  let z = depthAt(vec2i(fc.xy)); let tmax = select(1e4, 0.05 / max(z, 1e-8) / dot(dir, u.f.xyz), z > 0.0);
  let inv = 1.0 / select(dir, vec3f(1e-6), abs(dir) < vec3f(1e-6));
  let ta = (ORG - o) * inv; let tb = (ORG + SIZE - o) * inv; let lo = min(ta, tb); let hi = max(ta, tb);
  let t0 = max(max(lo.x, lo.y), max(lo.z, 0.0)); let t1 = min(min(hi.x, hi.y), min(hi.z, tmax));
  if (t1 <= t0) { discard; }
  let jit = mix(0.5, fract(ign(fc.xy) + u.res.z * 0.618034), u.lo.w) * $jit;
  let fine = max(H, 0.005) * u.env.w; let mid = max(fine * ${live ? '2.8 * $xMidK' : '2.2'}, 0.008); let coarse = max(H * ${L_('3.0', '4.0')}, 0.016);
  var t = t0 + jit * fine; var L = vec3f(0); var Lf = vec3f(0); var T = 1.0; var Tf = 1.0; var hit = false;
  var fe = 0.0; var fT = 1.0; var fm = 0.0; var hs = 0.0; var hw = 0.0; var lw = 0.0;
  ${L_('', 'var psig = 0.0; var psca = vec3f(0); var huev = -9.0;')}
  let kd = select(normalize(u.kp.xyz - (ORG + SIZE * 0.5)), u.x5.xyz, u.x3.z > 0.5); let kc = dot(dir, kd);
  let lph = mix(1.0 / (4.0 * PI), mix(hg(kc, $xG), hg(kc, -0.25), 0.35), $xLampF); let aft = smoothstep(0.4, 0.85, u.tm.x); let burn = sat(u.sh.z * 1.5); let wc = vec3f(u.m0.w, u.m1.w, u.m2.w); var fgl = 0.0;
  let fs_ = vec3f(1.0, $stretch, 1.0) * $detail;
  let ss_ = vec3f(1.0, $sStretch, 1.0) * $sDetail;
  let kph = mix(hg(kc, 0.6), hg(kc, -0.2), 0.25); let kph2 = hg(kc, 0.3);
  let dk = u.sh.w;
  //
  var keepL = 1.0;
  if (u.la.w > 0.0 && z > 0.0) { let hp = o + dir * tmax; let dl = min(segD(hp, u.la.xyz, u.lb.xyz) - 0.010, length(hp - u.lb.xyz) - 0.058);
    keepL = 1.0 - u.la.w * (1.0 - smoothstep(0.002, 0.012, dl));
}
  for (var i = 0; i < ${L_(1200, 200)}; i++) {
    if (t >= t1 || T < ${L_('0.01', '0.03')}) { break; }
    let p = o + dir * t; let q = uvw(p);
    let oc = textureSampleLevel(l1, sm, q, 0.0);
    if (oc.y < 0.004 && oc.z < 0.02) { t += coarse; continue; }
    var hot = oc.y > 0.02 && fT > ${L_('0.02', '0.04')};
    ${L_('', 'if (hot && oc.w < 0.06 && textureSampleLevel(tc, sm, q, 0.0).x < 0.02) { hot = false; }')}
    let st = select(mid, fine, hot);
    let v = textureSampleLevel(tv, sm, q, 0.0).xyz;
    var sig = 0.0; var sca = vec3f(0); var fsig = 0.0; var fem = 0.0; var dens = 0.0; var low = 1.0;
    if (hot) {
      let n = flown(p, v, fs_, $flowT); ${L_('let n2 = flown(p + 3.1, v, fs_ * 2.3, $flowT);\n      let n3 = flown(p + 5.3, v, fs_ * 4.7, $flowT * 0.7);', 'let n2 = flown(p + 3.1, v, fs_ * 2.3, $flowT); let n3 = n2.zwxy * 0.8')};
      let sup = textureSampleLevel(l2, sm, q, 0.0).x;
      let hb = p.y - BTOP;
      //
      let hp = (p * vec3f(1.0, 0.65, 1.0) - vec3f(0.25, 1.0, -0.2) * u.eye.w * $heatV);
      let hn = (textureSampleLevel(nzT, rs, hp * $heatS + 0.17, 0.0).a - 0.5) * 2.5;
      let rn = (textureSampleLevel(nzT, rs, hp * $calmS + vec3f(0.61, 0.3, 0.83), 0.0).a - 0.5) * 2.5;
      let calm = sat($calm * (0.5 + 0.8 * rn) + $calmCore * smoothstep(0.15, 0.5, sup) + $calmLow * (1.0 - smoothstep(0.15, 0.5, hb)) + $tailGap * dk * 0.6);
      let det = 1.0 - 0.85 * calm;
      let s = textureSampleLevel(tc, sm, q + (n.xyz + (n2.xyz * $warp2 + n3.xyz * $fine3 * 0.5) * det) * $warp / SIZE, 0.0);
      let x = s.x + (n.w * mix(1.0, 0.6, calm) + (n2.w * $erode2 + n3.w * $fine3) * det) * $erode * smoothstep(0.0, 0.25, s.x);
      let th = $thr + $tailCut * dk;
      dens = smoothstep(th, th + $soft, x);
      //
      if ($fleck + $fleckT > 0.0) { let ft = $fleck + $fleckT * dk; dens *= smoothstep(ft * 0.5, ft * 1.5 + 1e-4, sup); }
      //
      if ($tailH > 0.0) { dens *= 1.0 - smoothstep(0.0, 0.25, hb - mix(1.1, 0.25, dk * $tailH) + hn * 0.08); }
      if ($underK > 0.0) { let l0 = toL(p); let rr0 = length(l0.xz); dens *= mix(1.0, smoothstep(WD - 0.07, WD + 0.03, l0.y + hn * 0.02), $underK * smoothstep(WR * 0.9, WR * 1.1, rr0));
        //
        let lim = WR * 0.95 + max(l0.y - WD, 0.0) * $spreadK; if ($spreadK > 0.0) { dens *= 1.0 - smoothstep(lim - 0.03 * $cutS, lim + 0.04 * $cutS, rr0 + n.w * 0.06 * $cutS); } }
      if (dens > 0.001) {
        //
        let iw = $isow * (1.0 + 1.2 * calm);
        let sh = (x - $iso) / iw; let skin = exp(-sh * sh) * (1.0 - 0.45 * calm);
        let sh2 = (x - $iso2) / $isow; let skin2 = exp(-sh2 * sh2) * det;
        let fold = s.w + (n2.w * $foldN + n3.w * $foldN * 0.5) * det;
        let rg = 1.0 - abs(fract(fold * $foldF) * 2.0 - 1.0);
        let sheet = pow(rg, $foldS) * det;
        let body = pow(sat((x - $thr) / (1.0 - $thr)), $bodyG);
        let wr = sat(1.0 - abs(n2.w * 1.6 + n3.w * 0.8) * 2.5);
        var e = dens * ($fill * body + $calmFill * calm * (0.25 + body) + $sheet * skin + $sheet2 * skin2 + $fold * sheet * ($foldB + body) + $wisp * det * wr * wr * wr * (0.2 + body));
        //
        if ($gap > 0.0) { let gn = flown(p + 11.3, v, vec3f(1.0, $gapZ, 1.0) * $gapS, $flowT * 1.3).w + n.w * 0.4 - $gapT;
          e *= mix(1.0, smoothstep(-$gapW * $cutS, $gapW * $cutS, gn + (body - 0.4) * 0.25), $gap * (1.0 - 0.8 * calm) * (1.0 - $tailGap * dk));
}
        let hgt = max(p.y - BTOP - 0.15, 0.0);
        //
        let l = toL(p); let r2 = dot(l.xz, l.xz); let ab = l.y - WK * min(r2, WR * WR);
        low = mix(smoothstep(0.0, $lowH, ab), 1.0, smoothstep(WR * 0.9, WR * 1.25, sqrt(r2)));
        fem = e * $kappa * max(0.05, mix(1.0, 0.3 + 1.4 * s.w, $foldMod)) * (1.0 + $core * oc.w) * exp(-$cool * hgt - $norm * oc.w) * u.amb.w * mix($lowK, 1.0, low);
        if ($coreK > 0.0) { fem *= exp($coreK * (clamp(sup * 3.0, 0.0, 1.2) - 0.6)); }
        fem *= $emK * exp($heatK * hn) * mix(1.0, $tailK, dk * step(1e-3, $tailK));
        fem *= (1.0 + $fBody * smoothstep(0.1, 0.5, sup)) * mix(1.0, $fLate, dk) * (1.0 - $fTip * smoothstep($fTipH, $fTipH + 0.35, hb + hn * 0.1)) * exp($xRich * (hn * 0.8 + n.w * 2.5 + (sheet - 0.3) - 0.2));
        if ($hMod > ${L_('0.0', '0.05')}) { fem *= exp($hMod * 3.0 * flown(p + 7.7, v, vec3f(1.0, 0.7, 1.0) * $hScale, $flowT * 1.5).w); }
        fsig = dens * $absorb;
      }
    }
    var sst = st;
    ${L_('if (oc.z > 0.02) {', 'if (oc.z > 0.02 && hot && (i & 1) == 1) { sig = psig; sca = psca; } else if (oc.z > 0.02) {')}
      let per = $flowT * $sFlow;
      //
      let hs_ = max(p.y - BTOP, 0.0);
      let pr = p - (vec3f(0, 1, 0) + FWD * 0.25) * u.eye.w * $sRise;
      let vr = v * 0.8 - vec3f(0, $sRise * 0.8, 0);
      let rl = textureSampleLevel(nzT, rs, (p - (vec3f(0, 1.1, 0) + FWD * 0.3) * u.eye.w * max($sRise, 0.3)) * $sRollS + vec3f(0.3, 0.1, u.eye.w * 0.12), 0.0) - 0.5;
      let rl2 = ${L_('textureSampleLevel(nzT, rs, pr * $sRollS * 2.1 + vec3f(u.eye.w * 0.2, 0.7, 0.4), 0.0) - 0.5', 'rl.zxyw * 0.7')};
      let n = flown(pr, vr, ss_, per);
      let n2 = flown(pr + 2.7 + n.xyz * 0.08, vr, ss_ * 2.4, per);
      let side_ = vec3f(-FWD.z, 0, FWD.x);
      let sway = (side_ * sin(u.eye.w * 4.0 - hs_ * 5.0) + FWD * (0.6 * sin(u.eye.w * 2.7 - hs_ * 3.5 + 1.0) + 0.5)) * $sSway * smoothstep(0.1, 0.9, hs_);
      //
      let ax_ = p - wc; let spr = vec3f(ax_.x, 0, ax_.z) * $xSpread * aft * smoothstep(0.0, $xSpreadH, hs_) / (1.0 + $xSpread);
      let s = textureSampleLevel(tc, sm, q + ((n.xyz + n2.xyz * 0.4) * $sWarp + (rl.xyz + rl2.xyz * 0.5) * $sRoll * smoothstep(0.05, 0.5, hs_) - sway - spr) / SIZE, 0.0);
      let d0 = vec2f(s.y * s.y, s.z * s.z) * 1.2;
      //
      var dd = pow(max(d0 - $sCut, vec2f(0)), vec2f($sPow)) * $sGain; dd = $sMax * (1.0 - exp(-dd / $sMax));
      //
      let w1 = sat(1.0 - abs(n.w) * 3.2); let w2 = sat(1.0 - abs(n2.w) * 3.2);
      let strand = mix(w1 * w1 * 1.8 + w2 * w2 * 0.9, 0.35 + w1 * 1.0 + w2 * 0.45, $sSoft);
      let er = sat(0.55 + (n.w + n2.w * 0.6) * 2.5 * $sErode + (1.0 - $sErode) * 0.45);
      dd *= er;
      dd *= vec2f(mix(1.0, strand, $sWisp * $sWispS), mix(1.0, strand, $sWisp));
      let puff = max(0.0, 1.0 + $sRollK * (rl.w * 4.0 + rl2.w * 2.0));
      dd *= mix(1.0, puff, smoothstep(0.05, 0.4, hs_));
      //
      if ($sGrow > 0.0) { let front = $sGrow0 + max(u.tm.x, 0.0) * $sGrow + rl.w * 0.6; dd.x *= mix($sEarly, 1.0, (1.0 - smoothstep(front - $sGrowW, front + 0.1, hs_)) * u.tm.y); }
      {
        let rel = p - vec3f(u.m0.w, u.m1.w, u.m2.w); let al = dot(rel, FWD); let ac = dot(rel, side_);
        if ($sWide > 0.0) { let wd = $sWide * (0.6 + hs_); dd.x *= 1.0 - smoothstep(wd * 0.6, wd * 1.3, length(vec2f(al - 0.08, ac)) + rl.w * 0.3); }
        dd.y *= 1.0 - $stDuck * u.tm.w;
      }
      dd.x *= exp(-$sThin * max(u.tm.x - 0.4, 0.0) * (0.5 + hs_)) * (1.0 + $sRoot * (1.0 - smoothstep(0.1, 0.6, hs_)));
      let hw_ = max(p.y - wc.y, 0.0); let up_ = smoothstep(0.1, 0.9, hw_);
      let wq = textureSampleLevel(nzT, rs, (pr + rl.xyz * 0.25) * vec3f(1.0, 0.6, 1.0) * $xWispS + 0.43, 0.0) - 0.5;
      let veil = sat(1.0 - abs(wq.w * 1.6 + wq.x * 1.2 + n.w * 0.5) * 2.6);
      let late_ = smoothstep(-0.2, 0.3, u.tm.x);
      dd *= mix(1.0, 0.2 + 2.4 * veil * veil, $xWisp * late_ * (0.35 + 0.65 * up_));
      dd *= mix(1.0, 0.15 + 1.5 * smoothstep(-0.25, 0.25, rl.w + wq.y * 0.8), $xOpen * late_ * (0.3 + 0.7 * up_));
      dd = $xCap * (1.0 - exp(-dd / $xCap));
      let pre_ = 1.0 - smoothstep(-0.4, -0.2, u.tm.x);
      dd *= mix(1.0, $xPre, pre_) * mix(mix(1.0, $xMid, late_), $xAfter * mix($xAfterLo, 1.0, smoothstep(0.08, 0.35, hw_)), aft) * (1.0 - $xHigh * late_ * up_);
      dd.y *= mix(mix(1.0, $xStmF, late_), 1.0, aft) * mix(1.0 - $xFoot, 1.0, smoothstep(0.0, 0.2, hw_));
      dd.x *= 1.0 + $xPlume * burn * (1.0 - 0.6 * dk) * smoothstep($xPlumeH - 0.15, $xPlumeH + 0.2, hw_);
      dd *= 1.0 - $xLow * burn * (1.0 - 0.7 * dk) * (1.0 - smoothstep(0.1, $xPlumeH, hw_));
      let eq = (q - 0.5) * 2.0; dd *= 1.0 - smoothstep(0.75, 0.98, max(max(abs(eq.x), abs(eq.z)), eq.y));
      let e2 = dd * keepL * vec2f($smokeK * $xSmk, $xStm) * (1.0 - $sClear * sat(dens + oc.w * 2.0)) * exp(-$sTop * max(p.y - 1.3, 0.0)); sig = e2.x + e2.y;
      if (sig > 1e-3) {
        let li = textureSampleLevel(l0, sm, q, 0.0);
        let alb = (vec3f($smokeAlb) * mix(vec3f(0.97, 0.98, 1.0), vec3f(1.08, 0.97, 0.86), $sWarm) * e2.x + vec3f($steamAlb) * e2.y) / sig;
        let cv = u.cen.xyz - p;
        let fc_ = dot(dir, normalize(cv + vec3f(0, 1e-4, 0)));
        let ph = mix(hg(fc_, 0.45), hg(fc_, -0.25), 0.3);
        let shade = max(0.15, 1.0 + $sShade * (n.y * 2.0 + n.w) + $sCon * (dot(rl.xyz + rl2.xyz * 0.5, kd) * 3.0 + rl.w * 1.5));

let lq = textureSampleLevel(l3, sm, q, 0.0);
var inc = u.amb.rgb * (oc.x / PI) * $ambK * mix(1.0, shade, 0.5 * sat($sCon));
if (u.x3.z > 0.5) {
  var rel_ = 1.0;
  if ($xRelief > 0.0) {
    let sl_ = textureSampleLevel(tc, sm, q + kd * 0.06 / SIZE, 0.0).yz;
    rel_ = 1.3 * exp(-$xRelief * (max(0.0, (sl_.x * sl_.x + sl_.y * sl_.y) * 1.2 - (d0.x + d0.y) * 0.5) * 3.0 + max(0.0, 0.3 - rl.w * 1.5)));
  }
  inc = inc * $xAmb + lq.rgb * u.x4.rgb * lph * rel_ * mix(1.0, max(0.2, shade), 0.6) * (1.0 + $xTop * smoothstep(0.3, 1.1, hw_));
} else if (u.kp.w > 0.5) { let dv = u.kp.xyz - p; var E = u.ki.rgb / (dot(dv, dv) + 0.05);
  let em_ = max(E.r, max(E.g, E.b)); E *= $keyK * $keyMax / max($keyMax, em_ * 0.5 + $keyMax * 0.5) ;
  inc += E * max(0.2, shade) * (exp(-li.w) * kph + $ms * (0.5 * exp(-li.w * 0.35) * kph2 + 0.25 * exp(-li.w * 0.12) / (4.0 * PI)));
}
let alb2 = alb * mix(vec3f(1.0), vec3f(1.08, 0.98, 0.88), $xWarm);
sca = alb2 * inc;
if (u.sh.z > 0.01) {
  let gd = length(vec3f(cv.x, cv.y * select(1.5, 0.5, cv.y < 0.0), cv.z));
  //
  let gk = $glow / 0.4; let gr = max($glowR, 0.05) / 0.45; let fk = $fireLit / 0.1;
  let hin = (lq.a * $xIn * (0.6 + 0.4 * min(fk, 4.0)) * min(3.0, exp(min(gd, 1.0) / 0.5 * (1.0 - 1.0 / gr))) + $xUnder * u.sh.z * exp(-gd / ($xUnderR * gr))) * gk * $xLit * (0.45 + 1.1 * sat(0.5 + rl.w * 2.0 + n.w));
  var fl_ = mix(vec3f(1.0, 0.32, 0.03), vec3f(1.0, 0.48, 0.06), sat(hin * 0.6)) * hin + min(li.rgb * ph * $fireLit, vec3f(0.6 * max(1.0, min(fk, 3.0)))) * $xLit;
  fl_ /= 1.0 + fl_.r / $xInC;
  sca = sca * (1.0 - $xDim * burn * sat(gk * $xLit)) + max(alb2, vec3f(0.75)) * fl_ + vec3f(1.0, 0.4, 0.04) * min(lq.a, 1.5) * $xHot * gk * $xLit * (e2.x + 0.3 * e2.y) / sig;
}
sca *= u.x3.y * mix(1.0, $xPreL, pre_) * mix(1.0, $xAfterL, aft);
      }
    }
    ${L_('', 'psig = sig; psca = sca;')}
    let tr = exp(-sig * sst);
    let w = select(sst, (1.0 - tr) / sig, sig > 1e-4);
    L += T * sca * sig * w;
    if (fem > 0.0 || fsig > 0.0) {
      if (!hit && fem > 0.5) { hit = true; Lf = L; Tf = T; }
      let ftr = exp(-fsig * st); let fw = select(st, (1.0 - ftr) / fsig, fsig > 1e-4);
      let c = T * fT * fem * fw;
      fe += c; fm = max(fm, T * fT * fem); fT *= ftr; lw += c * low; hw += c;
      ${L_('if ($hue > 0.0) { hs += c * (0.5 + 2.5 * (textureSampleLevel(nzT, rs, (p - vec3f(0, u.eye.w * 1.2, 0)) * $hueS + 0.3, 0.0).a - 0.5)); }', 'if ($hue > 0.0) { if (huev < -5.0 || (i & 3) == 0) { huev = 0.5 + 2.5 * (textureSampleLevel(nzT, rs, (p - vec3f(0, u.eye.w * 1.2, 0)) * $hueS + 0.3, 0.0).a - 0.5); } hs += c * huev; }')}
    }
    T *= tr;
    t += st;
  }
  if ($peak > 0.0) { fe = mix(fe, fm * 0.05 * $peakK, $peak); }
  if ($dbg > 0.5) { if (fe <= 1e-5) { return vec4f(0, 0, 0, 1); } let x = sat((log2(fe) + 8.0) / 16.0) * 255.0; return vec4f(floor(x) / 255.0, fract(x), 1.0, 1.0); }
  var A = 1.0 - T;
  if (fe > 1e-5) {
    let fadeT = 1.0 - $tailFade * dk * dk;
    var c = resp(fe, $hue * hs / max(hw, 1e-9));
    //
    if ($fCore < 1.0 && $dbg < 0.5) { c = resp(fe * exp2((($fCore - 1.0) * 3.0 * (1.0 - 0.6 * dk)) * smoothstep(0.25, 1.0, c.g)), $hue * hs / max(hw, 1e-9)); }
    c = vec4f(c.rgb * (1.0 + $hotK * smoothstep(0.6, 1.8, c.g)) * fadeT * u.x3.x * $fGain * mix(vec3f(1.0), vec3f(1.0, 0.8, 0.5), $fCool * dk), c.a * fadeT);
    let cov = c.a * mix($lowCov, 1.0, lw / max(hw, 1e-9));
    if (!hit) { Lf = L; Tf = T; }
    let comp = max(c.rgb - vec3f(1.0, 0.85, 0.7) * $bgC * (1.0 - cov) * sat(c.r * 8.0), c.rgb * 0.5);
    let vl = mix(1.0, Tf, $fVeil * (0.4 + 0.6 * dk)); L = Lf + (L - Lf) * (1.0 - cov * $coverS) + comp * vl; A = 1.0 - T * (1.0 - cov); }
  //
  if (u.env.x > 0.0 && ($fGlow > 0.0 || u.x3.w > 1.0)) {
    let ca = dot(u.cen.xyz - o, dir); let a_ = max(t0, ca - 0.6); let b_ = min(t1, ca + 0.6);
    let s_ = max(b_ - a_, 0.0) / 6.0;
    for (var k = 0; k < 6; k++) {
      let hh = textureSampleLevel(th, sm, uvw(o + dir * (a_ + (f32(k) + jit) * s_)), 0.0);
      fgl += (hh.y * 0.6 + hh.z * 0.8) * s_;
    }
    L += vec3f(1.0, 0.42, 0.03) * (1.0 - exp(-fgl * fgl * 30.0)) * $fGlow * u.x3.x * (1.0 - 0.6 * dk) * smoothstep(0.0, 0.3, min(min(hi.x, hi.y), hi.z) - t0);
}

  //
  if ($halo > 0.0 && u.sh.z > 0.01) { var gl = 0.0;
    for (var k = 1; k < ${M.NL}; k++) { let I = u.L[k * 2 + 1].r; if (I < 0.01) { continue; } let c = u.L[k * 2].xyz; let tc2 = clamp(dot(c - o, dir), t0, max(t0, t1));
      let dd = (o + dir * tc2 - c) * vec3f(1.0, 0.75, 1.0); gl += I * exp(-dot(dd, dd) / ($haloR * $haloR));
}
    L += vec3f(1.0, 0.36, 0.07) * gl * $halo * 0.01 * smoothstep(0.0, 0.5, min(min(hi.x, hi.y), hi.z) - t0);
}
  return vec4f(min(L * u.u.w, vec3f(60.0)), A);
}`;
  const resS =
    C +
    /* wgsl */ `
@group(0) @binding(1) var src: texture_2d<f32>; @group(0) @binding(2) var dep: texture_depth_2d;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0, 1); }
fn depthAt(c: vec2i) -> f32 { let k = i32(u.lo.z); let hi = vec2i(u.res.xy) - 1;
  if (k == 1) { return textureLoad(dep, min(c, hi), 0); }
  let b = c * k; return min(min(textureLoad(dep, min(b, hi), 0), textureLoad(dep, min(b + vec2i(1, 0), hi), 0)), min(textureLoad(dep, min(b + vec2i(0, 1), hi), 0), textureLoad(dep, min(b + vec2i(1, 1), hi), 0))); }
fn dist(z: f32) -> f32 { return select(50.0, min(0.05 / max(z, 1e-8), 50.0), z > 0.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let hi = vec2i(u.lo.xy) - 1; let z0 = dist(textureLoad(dep, vec2i(fc.xy), 0));
  let g = fc.xy / u.lo.z - 0.5; let c0 = vec2i(floor(g + 0.5));
  var acc = vec4f(0); var ws = 0.0;
  let rad = mix(0.75, 1.25, sat($blur)) * $blurR;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = clamp(c0 + vec2i(x, y), vec2i(0), hi); let o = vec2f(c0 + vec2i(x, y)) - g;
    let w = exp(-dot(o, o) / (rad * rad) * 1.5); let v = textureLoad(src, c, 0);
    let dz = abs(dist(depthAt(c)) - z0) / max(z0, 0.1);
    let wd = w * (exp(-dz * 40.0) + 1e-3);
    acc += v * wd; ws += wd; } }
  return acc / max(ws, 1e-12); }`;
  const wallS =
    C +
    /* wgsl */ `
@group(0) @binding(1) var dep: texture_depth_2d;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0, 1); }
fn ray(px: vec2f) -> vec3f { let nd = vec2f(px.x / u.res.x * 2.0 - 1.0, 1.0 - px.y / u.res.y * 2.0) - u.sh.xy; return u.f.xyz + u.r.xyz * nd.x * u.f.w * u.r.w + u.u.xyz * nd.y * u.f.w; }
fn at(px: vec2i) -> vec3f { let c = clamp(px, vec2i(0), vec2i(u.res.xy) - 1); let z = textureLoad(dep, c, 0); return u.eye.xyz + ray(vec2f(c) + 0.5) * (0.05 / max(z, 1e-5)); }
fn wallE(fc: vec2f) -> f32 {
  let px = vec2i(fc); if (textureLoad(dep, px, 0) <= 0.0) { return 0.0; }
  let p = at(px); let rel = p - vec3f(BUR.x, BTOP, BUR.z);
  let dh = length(rel.xz);
  //
  var m = smoothstep($wallNear, $wallNear + 0.6, dh);
  m = max(m, $wallDeck * smoothstep(0.45, 0.9, dh) * smoothstep(0.5, 0.3, rel.y));
  if (m <= 0.0) { return 0.0; }
  let dv = u.wl.xyz - p; let d2 = dot(dv, dv); let dl = sqrt(d2); let l = dv / dl;
  let s = max(2, i32(u.res.y / 240.0));
  let a = at(px + vec2i(s, 0)) - p; let b = p - at(px - vec2i(s, 0)); let c = at(px + vec2i(0, s)) - p; let e = p - at(px - vec2i(0, s));
  let tx = select(b, a, dot(a, a) < dot(b, b)); let ty = select(e, c, dot(c, c) < dot(e, e));
  var n = normalize(cross(tx, ty) + vec3f(1e-9)); if (dot(n, u.eye.xyz - p) < 0.0) { n = -n; }
  let ndl = mix(1.0, sat(dot(n, l) * 0.8 + 0.25), $wallN);
  let fall = 1.0 / (1.0 + d2 / ($wallR * $wallR));
  return m * ndl * fall * fall * u.tm.z;
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f { return vec4f(vec3f(1.0, $wallG, $wallB) * $wall * wallE(fc.xy), 1); }
@fragment fn fa(@builtin(position) fc: vec4f) -> @location(0) vec4f { return vec4f(vec3f(1.0, $wallG, $wallB) * $wallAdd * wallE(fc.xy), 0); }`;
  const NJ = 22,
    NU = 14,
    NK = 11,
    SEG = 10;
  const ribS =
    C +
    /* wgsl */ `
@group(0) @binding(1) var nzT: texture_3d<f32>; @group(0) @binding(2) var rs: sampler;
@group(0) @binding(3) var ramp: texture_2d<f32>; @group(0) @binding(4) var sm: sampler; @group(0) @binding(5) var dep: texture_depth_2d;
struct V { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) k: vec4f, @location(2) z: f32 };
fn h1(x: f32) -> f32 { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
fn nz1(x: f32, y: f32) -> f32 { return textureSampleLevel(nzT, rs, vec3f(x, y, 0.37), 0.0).a; }
fn bowl(r: f32) -> f32 { return WK * min(r, WR) * min(r, WR); }

// point on the centre line of ribbon i at s in 0..1; w = half width
fn centre(i: i32, s: f32) -> vec4f {
  let t = u.eye.w; let fi = f32(i); let a1 = h1(fi); let a2 = h1(fi + 17.0); let a3 = h1(fi + 41.0);
  let fl = nz1(fi * 0.173, t * 1.7) - 0.5; let fl2 = nz1(fi * 0.311 + 0.5, t * 3.1) - 0.5;
  if (i < ${NJ}) {
    let inner = i >= 15; let n = select(15.0, 7.0, inner); let j = select(fi, fi - 15.0, inner);
    let ang = (j + 0.35 * (a1 - 0.5) + select(0.0, 0.5, inner)) / n * 2.0 * PI;
    let rd = vec3f(cos(ang), 0, sin(ang));
    let R0 = BUR.w * select(0.95, 0.45, inner);
    let b = BUR.xyz + rd * R0 + vec3f(0, 0.012, 0);
    let dir = normalize(vec3f(0, 1, 0) + rd * (select(0.75, 0.25, inner) + 0.3 * (a2 - 0.5)));
    //
    var len = 0.16; for (var k = 1; k <= 16; k++) { let l = toL(b + dir * f32(k) * 0.01); let r = length(l.xz); if (r < WR && l.y > bowl(r) - 0.008) { len = f32(k) * 0.01 - 0.006; break; } }
    len = max(0.02, len * (0.75 + 0.25 * a3 + 0.5 * fl) * $jetLen);
    let side = vec3f(-rd.z, 0, rd.x);
    let p = b + dir * len * s + (side * fl2 * 0.03 + rd * fl * 0.02) * s * s;
    return vec4f(p, (0.0035 + 0.0045 * sin(min(s, 0.95) * 2.6)) * $jetW);
  }
  if (i < ${NJ + NU}) {
    //
    let j = fi - ${NJ}.0; let ang = (j + 0.6 * a1) / ${NU}.0 * 2.0 * PI;
    let r0 = 0.06 + 0.04 * a2; let r1 = min(WR + 0.01, r0 + (0.07 + 0.08 * a3) * (0.8 + 1.2 * fl));
    let r = mix(r0, r1, s); let an = ang + fl2 * 0.5 * s;
    let l = vec3f(sin(an) * r, bowl(r) - 0.012 - 0.006 * (1.0 - s) + max(r - WR, 0.0) * 2.0, cos(an) * r);
    return vec4f(toW(l), (0.006 + 0.006 * sin(s * 3.0)) * $jetW);
  }
  //
  let j = fi - ${NJ + NU}.0;
  let ang = u.env.z + ((j + 0.5) / ${NK}.0 - 0.5) * 2.5 + 0.15 * (a1 - 0.5);
  let hgt = $lickH * (0.6 + 0.7 * a2) * clamp(0.9 + 1.5 * fl, 0.5, 1.3) * (0.35 + 0.65 * u.env.y) * (1.0 - 0.4 * abs((j + 0.5) / ${NK}.0 - 0.5) * 2.0);
  let r = WR + 0.012 - 0.03 * s * s * s - 0.012 * (1.0 - s) * (1.0 - s);
  let an = ang + (fl2 * 0.25 + 0.06 * sin(t * 17.0 + fi * 3.0 + s * 4.0)) * s;
  let y = WD - 0.035 + (hgt + 0.035) * s;
  let l = vec3f(sin(an) * r, max(y, bowl(r) - 0.01), cos(an) * r);
  var p = toW(l); let base = toW(vec3f(sin(ang) * r, WD, cos(ang) * r));
  p = mix(p, vec3f(mix(p.x, base.x, 0.3), p.y, mix(p.z, base.z, 0.3)), s * 0.5);
  return vec4f(p, $lickW * (0.7 + 0.6 * a3) * (0.4 + 0.6 * u.env.y) * (1.0 - 0.75 * s * s));
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; let i = i32(ii); let seg = vi / 6u; let c = vi % 6u;
  var cs = array<vec2f, 6>(vec2f(0, -1), vec2f(1, -1), vec2f(1, 1), vec2f(0, -1), vec2f(1, 1), vec2f(0, 1));
  let s = (f32(seg) + cs[c].x) / ${SEG}.0; let sd = cs[c].y;
  let kind = select(select(2.0, 1.0, i < ${NJ + NU}), 0.0, i < ${NJ});
  let t = u.eye.w; let fi = f32(i);
  var amp = $jet; var tipk = 1.0;
  
  if (kind == 1.0) { let on = nz1(fi * 0.271, t * 0.9); let over = 1.0 - smoothstep(0.08, 0.2, length(vec2f(u.m0.w - BUR.x, u.m2.w - BUR.z)) + max(u.m1.w - BTOP, 0.0));
    amp = $under * smoothstep(0.42, 0.62, on) * over * (0.7 + 0.6 * u.env.y); }
  if (kind == 2.0) { amp = $lick * sat(u.env.y * 2.0) * smoothstep(0.3, 0.5, nz1(fi * 0.41, t * 1.1) + 0.08); }
  if (amp < 0.01) { o.pos = vec4f(2, 2, 2, 1); return o; }
  let A = centre(i, s); let B = centre(i, min(s + 0.05, 1.0)) - centre(i, max(s - 0.05, 0.0));
  let vd = normalize(u.eye.xyz - A.xyz); let side = normalize(cross(B.xyz, vd) + vec3f(1e-6));
  let cl = u.vp * vec4f(A.xyz, 1);
  let px = cl.w * u.f.w * 2.0 / u.res.y; let w = max(A.w * 1.6, px * 1.2);
  let p = A.xyz + side * sd * w;
  o.pos = u.vp * vec4f(p, 1); o.z = o.pos.w; o.q = vec2f(s, sd);
  o.k = vec4f(kind, fi, amp * min(1.0, A.w * 1.6 / w), tipk);
  return o; }
fn lev(g: f32) -> vec3f { return textureSampleLevel(ramp, sm, vec2f((clamp(g, 0.0, 255.0) + 0.5) / 256.0, 2.5 / ${RR}.0), 0.0).rgb; }
@fragment fn fs(i: V) -> @location(0) vec4f {
  let z = textureLoad(dep, vec2i(i.pos.xy), 0); if (z > 0.0 && 0.05 / z < i.z - 0.004) { discard; }
  let s = i.q.x; let t = u.eye.w; let id = i.k.y;
  let n = textureSampleLevel(nzT, rs, vec3f(i.q.y * 0.12 + id * 0.37, s * 0.35 - t * 1.6, id * 0.11), 0.0) - 0.5;
  let n2 = textureSampleLevel(nzT, rs, vec3f(i.q.y * 0.3 + id * 0.71, s * 0.8 - t * 3.0, 0.6), 0.0) - 0.5;
  let x = i.q.y + (n.x * 1.2 + n2.x * 0.6) * s;
  var col = vec3f(0); var a = 0.0;
  if (i.k.x < 0.5) {
    let prof = exp(-x * x * 7.0) * smoothstep(0.0, 0.12, s) * (1.0 - smoothstep(0.55, 1.0, s + n.w * 0.5));
    let core = exp(-x * x * 16.0) * (1.0 - smoothstep(0.2, 0.6, s));
    let tip = smoothstep(0.45, 0.85, s + n.w * 0.4) * $jetTip;
    col = (vec3f(0.05, 0.13, 0.42) * prof + vec3f(0.06, 0.16, 0.35) * core) * (1.0 - tip) + lev(120.0 + 60.0 * prof) * prof * tip * 0.8;
  } else if (i.k.x < 1.5) {
    let prof = exp(-x * x * 5.0) * smoothstep(0.0, 0.3, s) * (1.0 - smoothstep(0.4, 1.0, s + n.w * 0.8));
    let m = sat(prof * (0.8 + n.w * 2.0 + n2.w));
    col = lev(90.0 + 110.0 * m) * m * 0.9; a = m * 0.25;
  } else {
    let body = 1.0 - abs(x) * (1.5 + 1.5 * s) - s * s * 0.6 + (n.w * 1.3 + n2.w * 0.7) * (0.3 + s);
    let m = smoothstep(0.0, 0.35, body) * smoothstep(0.0, 0.25, s) * (1.0 - smoothstep(0.75, 1.0, s)) * (1.0 - smoothstep(0.7, 1.0, abs(i.q.y)));
    let rim = exp(-(body - 0.2) * (body - 0.2) * 30.0);
    col = lev(110.0 + 120.0 * sat(body * 1.3 + rim * 0.3) * (1.0 - 0.4 * s)) * m; a = m * 0.5;
  }
  return vec4f(col * i.k.z * u.u.w, a * min(i.k.z, 1.0)); }`;
  const sparkS =
    C +
    /* wgsl */ `
@group(0) @binding(1) var<storage, read> sp: array<vec4f>;
@group(0) @binding(2) var ramp: texture_2d<f32>;
@group(0) @binding(3) var sm: sampler;
@group(0) @binding(4) var dep: texture_depth_2d;
struct V { @builtin(position) pos: vec4f, @location(0) c: vec3f, @location(1) q: vec2f, @location(2) z: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let A = sp[ii * 3u]; let B = sp[ii * 3u + 1u]; let Cc = sp[ii * 3u + 2u]; var o: V;
  let ca = u.vp * vec4f(A.xyz, 1); let cb = u.vp * vec4f(B.xyz, 1);
  if (ca.w < 0.05 || cb.w < 0.05) { o.pos = vec4f(2, 2, 2, 1); return o; }
  let hs = u.res.xy * 0.5; let pa = ca.xy / ca.w * hs; let pb = cb.xy / cb.w * hs;
  var ax = pb - pa; let len = length(ax); ax = select(vec2f(0, 1), ax / max(len, 1e-4), len > 1e-3);
  let nr = vec2f(-ax.y, ax.x);
  let rpx = A.w / ca.w / u.f.w * hs.y; let w = max(rpx, 0.9);
  var cs = array<vec2f, 6>(vec2f(0, -1), vec2f(1, -1), vec2f(1, 1), vec2f(0, -1), vec2f(1, 1), vec2f(0, 1));
  let k = cs[vi];
  let pp = mix(pa - ax * w, pb + ax * w, k.x) + nr * k.y * w * 1.5;
  o.pos = vec4f(pp / hs, 0.5, 1); o.q = vec2f(k.x, k.y); o.z = mix(ca.w, cb.w, k.x);
  let cover = (rpx * rpx * 2.0 + rpx * len) / (w * 1.5 * (len + 2.0 * w));
  let col = textureSampleLevel(ramp, sm, vec2f((110.0 + 120.0 * B.w) / 256.0, 2.5 / ${RR}.0), 0.0).rgb;
  let coln = col / max(col.r, 1e-3);
  o.c = coln * B.w * Cc.x * clamp(cover * 3.0, 0.0, 1.0) * $spark * u.u.w; return o;
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  let z = textureLoad(dep, vec2i(i.pos.xy), 0); if (z > 0.0 && 0.05 / z < i.z) { discard; }
  let a = exp(-i.q.y * i.q.y * 4.0) * smoothstep(0.0, 0.25, i.q.x) * smoothstep(1.0, 0.8, i.q.x);
  return vec4f(i.c * a, 0);
}
`;
  const __shM = {};
  const cp = async (code, l) =>
    d.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: (__shM[l] = await mod(code, l)), entryPoint: 'main' },
    });
  const blend = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'zero', dstFactor: 'one' },
  };
  const rp = async (code, l) => {
    const m = await mod(code, l);
    return d.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: 'fs', targets: [{ format: opts.format || 'rgba16float', blend }] },
    });
  };
  const rp2 = async (code, l, fs, bl) => {
    const m = await mod(code, l);
    return d.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: m, entryPoint: 'vs' },
      fragment: {
        module: m,
        entryPoint: fs,
        targets: [
          {
            format: opts.format || 'rgba16float',
            blend: { color: bl, alpha: { srcFactor: 'zero', dstFactor: 'one' } },
          },
        ],
      },
    });
  };
  const rpO = async (code, l) => {
    const m = await mod(code, l);
    return d.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
    });
  };
  const [pO, pZ] = await Promise.all([rpO(marchS, 'marchOff'), rp(resS, 'resolve')]);
  let off = null;
  const target = (w, h) => {
    if (off && off.w === w && off.h === h) return off;
    if (off) off.t.destroy();
    const t = d.createTexture({
      size: [w, h],
      format: 'rgba16float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    return (off = { w, h, t, v: t.createView() });
  };
  const __rb = ribbons(fire);
  const [pF, pS, pV, pP, pL, pM, pK, pR, pU, pW, pA] = await Promise.all([
    cp(unpackShader(M, GF, 'u.fa'), 'unpackF'),
    cp(unpackShader(M, GS, 'u.sa'), 'unpackS'),
    cp(velS, 'vel'),
    cp(prepS, 'prep'),
    cp(lightS, 'light'),
    rp(marchS, 'march'),
    rp(sparkS, 'spark'),
    __rb.make(rp, ribS),
    cp(supS, 'support'),
    rp2(wallS, 'wall', 'fs', { srcFactor: 'dst', dstFactor: 'one' }),
    rp2(wallS, 'wallAdd', 'fa', { srcFactor: 'one', dstFactor: 'one' }),
  ]);
  const tL2 = tex3(LN, 'rgba16float'),
    vL2 = tL2.createView();
  const tH = tex3(M.qn, 'rgba16float'),
    vH = tH.createView();
  const [pH, pQ] = await Promise.all([cp(heatS, 'heat'), cp(lampS, 'lamps')]);
  const lamps = makeLamps(fire.scene, M);
  const tL3 = tex3(LN, 'rgba16float'),
    vL3 = tL3.createView();
  const V = (t) => t.createView();
  const vF = V(tF),
    vS = V(tS),
    vC = V(tC),
    vL0 = V(tL0),
    vL1 = V(tL1),
    vV = V(tV),
    vN = V(nzT),
    vR = V(rampT);
  const bg = (p, slot, res) =>
    d.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: ubuf, offset: slot * UB, size: UB } },
        ...res.map((r, i) => ({ binding: i + 1, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
      ],
    });
  const SP = fire.data.sparks,
    sparks = [];
  for (let o = 0; o < SP.length;) {
    const n = SP[o + 5];
    sparks.push({ t: SP[o], life: SP[o + 1], size: SP[o + 2], temp: SP[o + 3], seed: SP[o + 4], n, o: o + 8 });
    o += 8 + n * 3;
  }
  const spB = d.createBuffer({ size: SLOTS * MAXS * 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
    spA = new Float32Array(MAXS * 12);
  const spAt = (s, a, out, k) => {
    const x = Math.min(s.n - 1.001, Math.max(0, a * M.sparkHz)),
      i = Math.floor(x),
      f = x - i;
    for (let j = 0; j < 3; j++) out[k + j] = SP[s.o + i * 3 + j] * (1 - f) + SP[s.o + i * 3 + 3 + j] * f;
  };
  const cache = new Map();
  const cbg = (key, p, slot, res) => {
    const k = key + slot;
    let g = cache.get(k);
    if (!g) cache.set(k, (g = bg(p, slot, res)));
    return g;
  };
  const wg = (n) => n.map((v) => Math.ceil(v / 4));
  const __shV =
    SL && __sh.SH.on
      ? (await __sh.call('vol', {
          d,
          ubuf,
          UB,
          mods: __shM,
          pipes: { unpackF: pF, unpackS: pS, prep: pP, light: pL, support: pU },
          res: {
            unpackF: [fT, fD, vF],
            unpackS: [sT, sD, vS],
            prep: [vF, vS, vV, lin, vC],
            light: [
              vC,
              lin,
              vL0,
              vL1,
              ...(globalThis.__gi && globalThis.__gi.fire && globalThis.__gi.fire.steamRes
                ? (globalThis.__gi && globalThis.__gi.fire && globalThis.__gi.fire.steamRes)()
                : []),
            ],
            support: [vC, lin, vL2],
          },
        })) || null
      : null;
  const U = new Float32Array(UB / 4);
  let slot = 0,
    W = 0,
    H = 0;
  const K = (k) => look[k] ?? KNOBS[k] ?? KNOBS4[k];
  const glowAt = (t) => {
    let g = 0;
    for (let k = 0; k < 8; k++) g = Math.max(g, fire.power(Math.max(0, t - k * 0.05)) * Math.exp(-k * 0.3));
    return g;
  };
  const sm01 = (a, b, x) => {
    const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return k * k * (3 - 2 * k);
  };
  let pk = 0;
  M.power.forEach((v, i) => {
    if (v > M.power[pk]) pk = i;
  });
  const tPk = pk / M.fps;
  let e0 = pk,
    e1 = pk;
  while (e0 < M.nF - 1 && M.power[e0] > 0.9) e0++;
  e1 = e0;
  while (e1 < M.nF - 1 && M.power[e1] > 0.03) e1++;
  const decayAt = M.burst
    ? (t) => {
        const [i, u] = fire.frame(t),
          E = fire.data.env,
          j = Math.min(M.nF - 1, i + 1);
        return E[i * 4 + 3] + (E[j * 4 + 3] - E[i * 4 + 3]) * u;
      }
    : (t) => sm01(e0 / M.fps, Math.max(e1, e0 + 3) / M.fps, t);
  const wallAt = (t) => {
    let s = 0;
    const wn = M.burst ? 1 : 2;
    for (let k = -wn; k <= wn; k++) s += fire.power(Math.max(0, t + k * 0.03)) / (2 * wn + 1);
    return Math.min(1.2, s) * (1 + K('wallFl') * (Math.sin(t * 37) * 0.6 + Math.sin(t * 21.3 + 1) * 0.4));
  };
  const fast = live ? await tryFast({ d, opts, look, src: marchS, mod, ubuf, UB, SLOTS }) : null;
  const gpu = {
    look,
    fastInfo: fast && fast.info,
    setLook(o) {
      Object.assign(look, { dbg: 0 }, o);
      setRamp(look);
      lastT = null;
      lastL = -9;
    },
    resize(w, h) {
      W = w;
      H = h;
    },
    draw(enc, F) {
      const __c = calmClock(F.t || 0),
        t = __c !== null ? calmAt(F.t || 0) : Math.min(M.dur, Math.max(0, F.t || 0)),
        w = F.w || W,
        h = F.h || H;
      const cheap = !!(look.cheap ?? opts.cheap),
        L = { ...LIVE4, liveDiv: 2, liveStep: 2.5, liveBlur: 0.5, ...look, ...(cheap ? CHEAP4 : {}) };
      slot = (slot + 1) % SLOTS;
      const [i, a] = fire.frame(t),
        j = Math.min(M.nF - 1, i + 1);
      const sx = Math.min(GS.frames - 1, (t * M.fps) / GS.step);
      let si = Math.max(0, Math.min(GS.frames - 2, Math.floor(sx))),
        sj = Math.min(GS.frames - 1, si + 1);
      const samples = Math.max(1, F.samples || 1),
        pw = fire.power(t),
        cen = fire.centroid(t);
      const amb = F.ambient || [0.03, 0.03, 0.03],
        key = F.key && F.key.pos && F.key.I ? F.key : null;
      const E = fire.data.env,
        env = (k) => E[i * 4 + k] + (E[j * 4 + k] - E[i * 4 + k]) * a;
      const have = store.has(t);
      if (!have) store.want(t);
      const gate = have ? Math.max(E[i * 4], E[j * 4]) : 0,
        lick = env(1),
        lang = E[i * 4 + 1] >= E[j * 4 + 1] ? E[i * 4 + 2] : E[j * 4 + 2];
      const m = F.vp,
        fp = [0, 1, 2].map((k) => F.eye[k] + F.f[k] * 2),
        cw0 = m[3] * fp[0] + m[7] * fp[1] + m[11] * fp[2] + m[15];
      const shx = (m[0] * fp[0] + m[4] * fp[1] + m[8] * fp[2] + m[12]) / cw0,
        shy = (m[1] * fp[0] + m[5] * fp[1] + m[9] * fp[2] + m[13]) / cw0;
      const ff = 6.283 * (L.flickF || 6),
        flick = Math.exp((L.flick || 0) * (0.6 * Math.sin(t * ff) + 0.4 * Math.sin(t * ff * 1.73 + 1.3)));
      U.fill(0);
      U.set(F.vp, 0);
      U.set(
        [
          ...F.eye,
          t,
          ...F.f,
          F.tanHalf,
          ...F.r,
          F.aspect || w / h,
          ...F.u,
          F.gain ?? 1,
          w,
          h,
          F.sample || 0,
          samples,
          i,
          j,
          a,
          1 / M.fps,
          si,
          sj,
          sx - si,
          GS.step / M.fps,
          amb[0],
          amb[1],
          amb[2],
          flick,
          ...(key ? [...key.pos, 1, ...key.I, 0] : [0, 3, 0, 0, 0, 0, 0, 0]),
          ...cen,
          pw,
          ...fire.wok(t),
          gate,
          lick,
          lang,
          (L.step || 0.7) *
            (opts.stepScale || 1) *
            (live
              ? (L.liveStep ?? opts.liveStep ?? 2.5)
              : samples > 1
                ? Math.min(2.5, Math.sqrt(samples))
                : L.dbg
                  ? 1
                  : (L.oneStep ?? 1.3)),
          shx,
          shy,
          glowAt(t),
          decayAt(t),
        ],
        16,
      );
      fire.lights(t).forEach((l, k) => U.set([...l.pos, l.r, ...l.I, 0], 80 + k * 8));
      for (let k = 0; k < KN.length; k++) U[144 + k] = K(KN[k]);
      for (let k = 0; k < KN4.length; k++) U[K2AT + k] = L[KN4[k]] ?? KNOBS4[KN4[k]];
      const ex = lamps.exposure(t),
        LP = K('xLamp') > 0 ? lamps.get() : null,
        on = !!(LP && LP.lamps.length);
      U.set(
        [
          Math.pow(Math.min(2.5, Math.max(0.4, (L.fExRef ?? 0.555) / ex)), L.fExK ?? 0.6),
          Math.pow(1 / ex, L.xExK ?? 0.5),
          on ? 1 : 0,
          0,
        ],
        568,
      );
      if (on) {
        const T_ = K('xLampT'),
          gl = (K('xLamp') * T_ * Math.pow(LP.E / T_, L.xLampN ?? 0.3)) / LP.E;
        const kk = K('keyK') / (fire.look.keyK || 1.1),
          kq = (L.xKey ?? 1) ? lamps.keyGain(key) || [1, 1, 1] : [1, 1, 1];
        U.set([...kq.map((v) => v * kk), 0, ...LP.dir, 0], 572);
        LP.lamps.forEach((l, k) =>
          U.set(
            [
              ...l.pos,
              l.r,
              ...l.I.map((v) => v * gl),
              l.reach,
              ...(l.dir ? [...l.dir, l.co] : [0, -1, 0, -3]),
              l.ci,
              0,
              0,
              0,
            ],
            580 + k * 16,
          ),
        );
      }
      const one = samples === 1 && !L.dbg,
        viaOff = !L.dbg && (live || (one && (L.resolve ?? 1) > 0)),
        div = live ? (opts.div ?? (fast ? fast.div(L.liveDiv || 2, look.liveDiv || cheap) : L.liveDiv || 2)) : 1;
      const setK = (k, v) => {
        U[144 + KN.indexOf(k)] = v;
      };
      if (live) {
        setK('emK', L.liveEm ?? LIVE.em);
        setK('peakK', L.livePeak ?? LIVE.peak);
        setK('blur', L.liveBlur ?? LIVE.blur);
      } else if (one) {
        setK('emK', L.oneEm ?? ONE.em);
        setK('peakK', L.onePeak ?? ONE.peak);
        setK('blur', L.oneBlur ?? ONE.blur);
      }
      const ow = Math.ceil(w / div),
        oh = Math.ceil(h / div);
      const vx = Math.min(vCnt - 1, (t * M.fps) / vStep),
        vi = Math.max(0, Math.min(vCnt - 2, Math.floor(vx)));
      U.set(
        [
          ow,
          oh,
          div,
          one ? (live ? (L.liveJit ?? LIVE.jit) : (L.oneJit ?? ONE.jit)) : 1,
          vi,
          Math.min(vCnt - 1, vi + 1),
          vx - vi,
          0,
        ],
        352,
      );
      const wl = wallAt(t),
        since = t - tPk;
      U.set(
        [
          since,
          sm01(L.sGrowA ?? -0.1, (L.sGrowA ?? -0.1) + K('sGrowT'), since),
          wl,
          sm01(M.ign - 0.1, M.ign + 0.15, t) * (1 - sm01(tPk + 0.2, tPk + 0.7, t)),
          cen[0],
          Math.max(cen[1], M.burner.top + 0.15) + K('wallUp'),
          cen[2],
          0,
        ],
        288,
      );
      if (F.ladle) U.set(F.ladle, 360);
      if (store.loop) {
        const q = frames(store, __c, si, sj, U[42], U[43], U[356], U[357], U[358]);
        si = q[0];
        sj = q[1];
        U.set(q.slice(0, 4), 40);
        U.set(q.slice(4), 356);
      }
      if (__c !== null) U[19] = __c;
      d.queue.writeBuffer(ubuf, slot * UB, U);
      const keyS = key ? key.pos.join() + key.I.join() : '';
      const state = (SL ? String(t) : t + '|' + keyS) + (__c !== null ? 'c' + __c : '');
      if (have && state !== lastT) {
        const ps = enc.beginComputePass(),
          run = (p, g, n) => {
            if (__shV && __shV.run(ps, p, slot, n)) return;
            ps.setPipeline(p);
            ps.setBindGroup(0, g);
            ps.dispatchWorkgroups(...wg(n));
          };
        if (gate > 0 && lastF !== i + ',' + j) {
          run(pF, cbg('f', pF, slot, [fT, fD, vF]), GF.n);
          lastF = i + ',' + j;
        }
        if (lastS !== si + ',' + sj) {
          run(pS, cbg('s', pS, slot, [sT, sD, vS]), GS.n);
          lastS = si + ',' + sj;
        }
        run(pV, cbg('v', pV, slot, [velB, vV]), VN);
        run(pP, cbg('p', pP, slot, [vF, vS, vV, lin, vC]), CN);
        const __l = __c !== null ? 1000 + __c : t,
          relight = !SL || gate > 0 || lastH !== 'off' || !(__l >= lastL && __l - lastL < 0.03);
        if (relight) {
          run(
            pL,
            cbg('l', pL, slot, [
              vC,
              lin,
              vL0,
              vL1,
              ...(globalThis.__gi && globalThis.__gi.fire && globalThis.__gi.fire.steamRes
                ? (globalThis.__gi && globalThis.__gi.fire && globalThis.__gi.fire.steamRes)()
                : []),
            ]),
            LN,
          );
          lastL = __l;
        }
        if (gate > 0) run(pU, cbg('u', pU, slot, [vC, lin, vL2]), LN);
        if (gate > 0 || lastH !== 'off') {
          run(pH, cbg('h', pH, slot, [hB, vH]), M.qn);
          lastH = gate > 0 ? 'on' : 'off';
        }
        if (relight) run(pQ, cbg('q', pQ, slot, [vC, lin, vH, vL3, vL1]), LN);
        ps.end();
        lastT = state;
      }
      let x0 = 1,
        y0 = 1,
        x1 = -1,
        y1 = -1,
        full = false;
      for (let c = 0; c < 8; c++) {
        const p = [0, 1, 2].map((k) => M.org[k] + ((c >> k) & 1) * M.n[k] * M.h);
        const cw = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
        if (cw < 0.05) {
          full = true;
          break;
        }
        const X = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / cw,
          Y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / cw;
        x0 = Math.min(x0, X);
        x1 = Math.max(x1, X);
        y0 = Math.min(y0, Y);
        y1 = Math.max(y1, Y);
      }
      let ns = 0;
      const shut = (opts.shutter ?? L.shutter ?? 0.012) / (samples > 1 ? Math.min(samples, 8) : 1);
      if (K('spark') > 0 && !L.dbg)
        for (const s of sparks) {
          const ag = t - s.t;
          if (ag < 0 || ag > s.life || ns >= MAXS) continue;
          const k = ns++ * 12,
            lf = ag / s.life;
          spAt(s, Math.max(0, ag - shut), spA, k);
          spA[k + 3] = s.size;
          spAt(s, ag, spA, k + 4);
          spA[k + 7] = s.temp * (1 - 0.75 * lf * lf) * 0.85 + 0.1;
          spA[k + 8] =
            (L.sparkI ?? 2) *
            Math.min(1, ag * 30) *
            (1 - lf * lf * lf) *
            (0.65 + 0.35 * Math.sin(t * 40 + s.seed * 100));
        }
      if (ns) d.queue.writeBuffer(spB, slot * MAXS * 48, spA, 0, ns * 12);
      const px0 = full ? 0 : Math.max(0, Math.floor((x0 * 0.5 + 0.5) * w) - 1),
        px1 = full ? w : Math.min(w, Math.ceil((x1 * 0.5 + 0.5) * w) + 1);
      const py0 = full ? 0 : Math.max(0, Math.floor((0.5 - y1 * 0.5) * h) - 1),
        py1 = full ? h : Math.min(h, Math.ceil((0.5 - y0 * 0.5) * h) + 1);
      const vis = have && px1 > px0 && py1 > py0,
        mres = [vC, lin, vL0, vL1, vV, vN, rep, vR, F.depth, vL2, vL3, vH];
      const fz =
        fast &&
        vis &&
        viaOff &&
        fast.prep(
          enc,
          slot,
          mres,
          ow,
          oh,
          [
            Math.floor(px0 / div),
            Math.floor(py0 / div),
            Math.min(ow, Math.ceil(px1 / div)),
            Math.min(oh, Math.ceil(py1 / div)),
          ],
          div,
        );
      if (vis && viaOff) {
        const T = target(ow, oh),
          mp = enc.beginRenderPass({
            colorAttachments: [{ view: T.v, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
          });
        const a0 = Math.floor(px0 / div),
          b0 = Math.floor(py0 / div),
          a1 = Math.min(ow, Math.ceil(px1 / div)),
          b1 = Math.min(oh, Math.ceil(py1 / div));
        mp.setScissorRect(a0, b0, a1 - a0, b1 - b0);
        if (fz) fast.bind(mp);
        else {
          mp.setPipeline(pO);
          mp.setBindGroup(0, bg(pO, slot, mres));
        }
        mp.draw(3);
        mp.end();
      }
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: F.color, loadOp: 'load', storeOp: 'store' }] });
      if (!L.dbg && wl > 0.005 && fire.drive) {
        if (K('wall') > 0) {
          pass.setPipeline(pW);
          pass.setBindGroup(0, bg(pW, slot, [F.depth]));
          pass.draw(3);
        }
        if (K('wallAdd') > 0) {
          pass.setPipeline(pA);
          pass.setBindGroup(0, bg(pA, slot, [F.depth]));
          pass.draw(3);
        }
      }
      if (!L.dbg) {
        pass.setPipeline(pR);
        pass.setBindGroup(0, bg(pR, slot, [vN, rep, vR, lin, F.depth]));
        if (__rb.draw) pass.draw(__rb.draw[0], __rb.draw[1]);
        else pass.draw(SEG * 6, NJ + NU + (lick > 0.01 ? NK : 0));
      }
      if (vis) {
        pass.setScissorRect(px0, py0, px1 - px0, py1 - py0);
        if (viaOff) {
          pass.setPipeline(pZ);
          pass.setBindGroup(0, bg(pZ, slot, [off.v, F.depth]));
        } else {
          pass.setPipeline(pM);
          pass.setBindGroup(0, bg(pM, slot, mres));
        }
        pass.draw(3);
        pass.setScissorRect(0, 0, w, h);
      }
      if (ns) {
        pass.setPipeline(pK);
        pass.setBindGroup(
          0,
          d.createBindGroup({
            layout: pK.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: { buffer: ubuf, offset: slot * UB, size: UB } },
              { binding: 1, resource: { buffer: spB, offset: slot * MAXS * 48, size: MAXS * 48 } },
              { binding: 2, resource: vR },
              { binding: 3, resource: lin },
              { binding: 4, resource: F.depth },
            ],
          }),
        );
        pass.draw(6, ns);
      }
      pass.end();
    },
    quality: live ? 'live' : 'full',
    ready: store.ready.catch(() => false),
    destroy() {
      if (__shV) __shV.free();
      unsub();
      if (fast) fast.destroy();
      if (off) off.t.destroy();
      for (const r of [ubuf, tF, tS, tC, tL0, tL1, tV, velB, fT, fD, sT, sD, nzT, rampT, spB, tL2, tH, hB, tL3])
        if (r) r.destroy();
    },
  };
  gpu.dispose = gpu.destroy;
  return gpu;
}

function toHalf(a) {
  const f = new Float32Array(1),
    i = new Uint32Array(f.buffer),
    o = new Uint16Array(a.length);
  for (let k = 0; k < a.length; k++) {
    f[0] = Math.min(a[k], 60000);
    const x = i[0],
      e = ((x >> 23) & 255) - 112;
    o[k] = e <= 0 ? 0 : (e << 10) | ((x >> 13) & 1023);
  }
  return o;
}
