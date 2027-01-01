//
//
//
import { LOCO as L } from '../../model/locoSpec.js';
import { LB, SB, gear } from '../../model/locoRig.js';
import { TAG } from '../../model/locoWheel.js';
import { K, BANDS } from '../../hero/locoMap.js';
import { CYL, CHEST, HEFT, WT, ROD } from '../../wear/gear/map.js';
import { SEED } from '../../wear/mach/map.js';
import { Q, Q0, Q1, AW, SLOPE, DW, TK, TF, LAMP, CLASS } from './map.js';
import { LR, LW, LH } from './letters.js';

export const SLOT = [
  'c0',
  'c0',
  'c2',
  'main',
  'xh',
  'ecc',
  'link',
  'lev',
  'rad',
  'lev',
  'rad',
  'lev',
  'rad',
  'ecc',
  'guide',
  'crank',
  'lube',
  'cyl',
  'shell',
  'door',
  'beam',
  'tside',
  'tend',
  'tdeck',
  'w0',
  'w2',
];
const NSTEEL = 17;
const sl = (n) => `${SLOT.indexOf(n, 14)}u`;
const f = (v) => (+v).toFixed(4);
const k = (n) => `${K[n] ?? TAG[n] ?? WT[n]}u`;
const q = (n) => `${Q[n]}u`;

export function shadeSrc(U, NU, dev, oneEnv) {
  const G = gear().g;
  const gx0 = -L.main + G.xb - 0.37,
    gx1 = -L.main + G.xf + 0.27;
  const gland = -(L.cyl + L.cylLen / 2) - 0.18,
    pr0 = gland - (-L.main + G.xf);
  const small = [
    [SB.ecc, G.Lecc, 0.063 * HEFT.link],
    [SB.radius, G.Lr, 0.055],
    [SB.lever, G.a + G.b, 0.06],
    [SB.union, G.Lu, 0.046 * HEFT.link],
    [SB.lift, G.Llift, 0.044],
    [SB.arm, G.Larm, 0.057],
  ];
  const NF = (a, b) => `mix(${U(a)}, ${U(b)}, hqFar)`;
  const rect = (n, w, t) =>
    `hqLt2 = ${t}; hqLr = vec4f(${LR[n].map(f).join(', ')}); hqLd = ${f(Math.log2(LR[n][2] / w))};`;
  const P = TK.panel,
    PW = P.s1 - P.s0,
    PH = P.y1 - P.y0;
  //
  const cv = (s, c, r, sp, w) => `hqC${s} = vec4f(${c}, ${w}); hqR${s} = vec2f(${r}, ${sp});`;
  //
  const over = (s, c, r, sp, w) =>
    `{ let x = saturate(${w}); let t = hqC${s}.w + x * (1.0 - hqC${s}.w); let y = x / max(t, 1e-3); hqC${s} = vec4f(mix(hqC${s}.rgb, ${c}, y), t); hqR${s} = mix(hqR${s}, vec2f(${r}, ${sp}), y); }`;
  const lime = (s, w) => cv(s, `hqLIME * ${U('lime')}`, '0.85', '0.3', `(${w}) * 0.85`);
  const soot = (s, w) => cv(s, 'hqSOOT', '0.95', '0.15', `(${w}) * ${U('soot')}`);
  const lampC = `vec3f(${f(-L.sbFront + LAMP.x + LAMP.face)}, ${f(L.boilerY + L.smokeboxR + LAMP.y)}, 0.0)`;
  const clsC = `vec3f(${f(-L.sbFront + CLASS.x)}, ${f(L.boilerY + CLASS.y)}, ${f(CLASS.z)})`;
  return /* wgsl */ `
@group(1) @binding(42) var hqT: texture_2d_array<f32>;
@group(1) @binding(43) var hqD: texture_2d_array<f32>;
@group(1) @binding(44) var hqLt: texture_2d_array<f32>;
@group(1) @binding(45) var<uniform> hqU: array<vec4f, ${NU + SLOT.length * 2}>;

// alb: diffuse; f0, met: conductor share; r: lobe roughness; sp: dielectric specular; body: diffuse added over both
// streak: lengthwise sheen of worked bars; form: share of the shaping light under the running board
struct hqMat { alb: vec3f, f0: vec3f, met: f32, r: f32, sp: f32, gain: f32, sun: f32, cap: f32, haze: f32, ao: f32, aniso: f32, fill: f32, rim: f32, panel: f32, streak: f32, shape: f32, lift: f32, chroma: f32, lock: f32, dsun: f32, body: vec3f };
var<private> hq: hqMat;
var<private> hqK: u32; var<private> hqFar2: f32; var<private> hqFar: f32; var<private> hqPx: f32; var<private> hqSv: f32;
var<private> hqA: vec3f; var<private> hqG: vec2f; var<private> hqO: f32; var<private> hqW: f32; var<private> hqLod: f32;
var<private> hqTu: vec3f; var<private> hqTv: vec3f;
// lookups chosen per part
var<private> hqDt: vec3f; var<private> hqDt2: vec3f; var<private> hqLtr: vec3f; var<private> hqL2: vec2f;
// layers chosen per part
var<private> hqC0: vec4f; var<private> hqC1: vec4f; var<private> hqC2: vec4f;
var<private> hqR0: vec2f; var<private> hqR1: vec2f; var<private> hqR2: vec2f;
var<private> hqLy: vec4f; // polish, oil, chip, gold
var<private> hqWk: vec4f; var<private> hqWk2: vec4f; var<private> hqWorked: bool; // rub, film, dust, oil | grease, lay, extra satin film close up, value of the grey body close up
var<private> hqB3: vec3f; var<private> hqSec: f32; // position across the section of a bar, -1..1
var<private> hqSecH: f32; var<private> hqOx: f32; var<private> hqEdge: f32; // half depth of that section in metres, oxidation, sheen on a chamfer
// light context
var<private> hqF: Field; var<private> hqRot: mat3x3f;
var<private> hqOpen: f32; var<private> hqVis: f32; var<private> hqSunV: f32; var<private> hqKey: vec3f; var<private> hqBd: vec3f;
var<private> hqSkyC: vec3f; var<private> hqBncC: vec3f; var<private> hqLift: f32; var<private> hqTend: bool;
var<private> hqZone: f32; var<private> hqFormK: f32; var<private> hqE0: vec3f; var<private> hqE1: vec3f;

fn hqInit() { hq = hqMat(vec3f(0.015), vec3f(0.5), 0.0, 0.4, 1.0, 1.0, 0.5, ${U('pCap')}, 0.25, 1.0, 0.0, 1.0, 1.0, 0.0, 0.0, 0.55, 1.0, 0.7, 0.0, 1.0, vec3f(0.0)); gm.tang = vec3f(1, 0, 0); }
fn hqHash(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }

fn hqTap(c: u32, p: vec2f) {
  let m = hqU[${NU}u + c * 2u]; let b = hqU[${NU + 1}u + c * 2u];
  let uv = clamp(p * m.xy + m.zw, b.xy, b.zw);
  let l = hL + log2(abs(m.x) * ${f(AW)});
  let lc = clamp(l - 0.3, 0.0, 4.0);
  hqA = textureSampleLevel(hqT, smc, uv, 0, lc).rgb;
  let t = textureSampleLevel(hqT, smc, uv, 1, lc).rgb;
  let s = (t.xy - 0.502) * 2.0; hqG = s * abs(s) * ${f(SLOPE)} * ${U('bump')}; hqO = t.z;
  if (c < ${NSTEEL}u) {
    // oxidation fills the lower part of the range, dust the upper
    hqOx = saturate(t.x / 0.4); hqG = vec2f(saturate((t.x - 0.4) / 0.6), t.y);
  }
  hqLod = l; hqW = clamp(0.22 * exp2(l), 0.05, 0.5);
}
// a clean edge when magnified, plain coverage when minified
fn hqCut3(x: vec3f) -> vec3f { return mix(smoothstep(vec3f(0.45 - hqW), vec3f(0.45 + hqW), x), saturate(x * 1.15), saturate(hqLod - 0.7)); }
fn hqDet(uv: vec2f, i: i32, sc: f32) -> vec3f { return textureSampleLevel(hqD, sm, uv * sc, i, max(hL + ${f(Math.log2(DW))} + log2(sc), 0.0)).rgb; }
fn hqDCut(x: f32, t: f32) -> f32 { let w = clamp(hqPx * 25.0, 0.04, 0.4); return smoothstep(t - w, t + w, x) * smoothstep(0.0, 0.04, x); }
fn hqProj(p: vec3f, n: vec3f) -> vec2f {
  let a = abs(n);
  if (a.y > a.x && a.y > a.z) { hqTu = vec3f(1, 0, 0); hqTv = vec3f(0, 0, 1); return p.xz; }
  if (a.x > a.z) { hqTu = vec3f(0, 0, 1); hqTv = vec3f(0, -1, 0); return vec2f(p.z, -p.y); }
  hqTu = vec3f(1, 0, 0); hqTv = vec3f(0, -1, 0); return vec2f(p.x, -p.y);
}
fn hqBend(g: vec3f) { gm.n = normalize(gm.n - (g - gm.n * dot(g, gm.n))); }
fn hqLet(t: vec2f, r: vec4f, d: f32) -> vec3f {
  if (any(t < vec2f(0.0)) || any(t > vec2f(1.0))) { return vec3f(0.0); }
  let l = hL + d; let c = textureSampleLevel(hqLt, smc, (r.xy + clamp(t * r.zw, vec2f(1.0), r.zw - 1.0)) / vec2f(${f(LW)}, ${f(LH)}), 0, clamp(l, 0.0, 6.0)).rgb;
  let w = clamp(0.3 * exp2(l), 0.08, 0.5);
  return mix(smoothstep(vec3f(0.45 - w), vec3f(0.45 + w), c), saturate(c * 1.15), saturate(l - 1.0));
}

// ---------------------------------------------------------------- materials
const hqSTEEL = vec3f(0.56, 0.555, 0.545);
const hqRUB = vec3f(0.66, 0.655, 0.64);
const hqBRASS = vec3f(0.91, 0.72, 0.40);
const hqBRONZE = vec3f(0.72, 0.52, 0.27);
const hqCOPPER = vec3f(0.80, 0.46, 0.32);
const hqGOLD = vec3f(1.0, 0.74, 0.36);
const hqGREASE = vec3f(0.016, 0.013, 0.010);
const hqLIME = vec3f(0.13, 0.125, 0.115);
const hqSOOT = vec3f(0.013, 0.0125, 0.012);
const hqDUST = vec3f(0.06, 0.052, 0.044);
const hqRUST = vec3f(0.07, 0.036, 0.02);
const hqBRAKE = vec3f(0.056, 0.041, 0.031);
const hqRED = vec3f(0.20, 0.028, 0.018);

fn hqSteel(r: f32, g: f32) {
  hq.met = 1.0; hq.f0 = hqSTEEL; hq.r = r; hq.gain = ${NF('steel', 'steelF')} * g; hq.sun = ${NF('sSun', 'sSunF')}; hq.cap = ${NF('sCap', 'sCapF')};
  hq.haze = ${U('haze')}; hq.shape = ${U('env')}; hq.chroma = ${U('sat')}; hq.alb = vec3f(0.95, 0.98, 1.03) * ${U('body')} * hqFar;
}
fn hqMetal(c: vec3f, r: f32, g: f32) {
  hq.met = 1.0; hq.f0 = c; hq.r = r; hq.gain = g; hq.sun = ${NF('mSun', 'mSunF')}; hq.cap = ${U('mCap')} * mix(0.7, 1.3, hqFar);
  hq.haze = 0.35; hq.shape = ${U('env')}; hq.chroma = 0.8; hq.alb = c * ${U('mBody')} * mix(0.4, 1.5, hqFar);
}
// the rest of a painted surface is what hqInit set
fn hqPaint(a: vec3f, r: f32, g: f32) { hq.alb = a; hq.r = r; hq.gain = g; }
fn hqBlack(a: f32) -> vec3f { return mix(vec3f(0.95, 1.0, 1.08), vec3f(0.72, 1.12, 0.86), ${U('green')}) * a; }
fn hqGraphite(s: f32) {
  // burnished graphite: a dark, broad, half-metallic sheen
  hqPaint(vec3f(0.030, 0.031, 0.033) * s * ${U('graph')}, 0.42, 1.0 * ${U('gGloss')});
  hq.met = 0.4; hq.f0 = vec3f(0.12, 0.125, 0.135) * s * ${U('gGloss')}; hq.haze = 0.5; hq.sun = 0.2; hq.shape = 0.5; hq.chroma = 0.5; hq.cap = 0.7; hq.dsun = 0.5;
}

fn hqPolish(w: f32) { let x = saturate(w); hq.f0 = mix(hq.f0, hqRUB, x); hq.r = mix(hq.r, 0.17, x); hq.haze = mix(hq.haze, 0.15, x); hq.gain *= 1.0 + 0.5 * x; hq.sun *= 1.0 + 1.5 * x; hq.cap *= 1.0 + 0.6 * x; }
// dielectric cover over whatever is there
fn hqCover(c: vec3f, r: f32, sp: f32, w: f32) {
  let x = saturate(w);
  let m = hq.met;
  hq.alb = mix(hq.alb, c, select(x, x / max(1.0 - m * (1.0 - x), 1e-3), m > 0.01));
  hq.met = m * (1.0 - x);
  let y = x * (1.0 - hq.met * 0.7);
  hq.r = mix(hq.r, r, y); hq.sp = mix(select(hq.sp, sp, m > 0.99), sp, x);
  hq.gain = mix(hq.gain, 1.0, y * m); hq.sun = mix(hq.sun, 0.4, y * m);
}
fn hqOil(w: f32) {
  let x = saturate(w) * ${U('oil')};
  if (hq.met > 0.5) { hq.f0 *= mix(vec3f(1.0), vec3f(1.1, 1.0, 0.88) * ${U('oilK')}, x); hq.alb *= 1.0 - 0.8 * x; hq.r = mix(hq.r, 0.12, x); hq.haze = mix(hq.haze, 0.05, x); }
  else { hq.alb *= 1.0 - 0.6 * x; hq.r = mix(hq.r, 0.1, x); hq.sp = mix(hq.sp, 1.2, x); hq.gain = mix(hq.gain, max(hq.gain, 0.8) * 1.5, x); hq.sun = mix(hq.sun, 0.6, x); }
}
fn hqChip(w: f32) { let x = saturate(w) * ${U('chip')}; hq.f0 = vec3f(0.36, 0.34, 0.32); hq.met = mix(hq.met, 0.8, x); hq.r = mix(hq.r, 0.3, x); hq.alb = mix(hq.alb, vec3f(0.05, 0.04, 0.035), x); hq.gain = mix(hq.gain, max(hq.gain, 0.9), x); }
fn hqGold(w: f32) {
  let x = saturate(w); let g = ${U('gold')};
  hq.alb = mix(hq.alb, vec3f(0.5, 0.35, 0.15) * g, x); hq.f0 = hqGOLD; hq.met = mix(hq.met, ${U('goldM')}, x);
  hq.r = mix(hq.r, 0.3, x); hq.gain = mix(hq.gain, 1.3 * g, x); hq.sun = mix(hq.sun, 0.2, x); hq.cap = mix(hq.cap, 2.5, x); hq.haze = mix(hq.haze, 0.5, x);
  hq.chroma = mix(hq.chroma, 0.8, x); hq.fill = mix(hq.fill, 1.4, x); hq.lift = mix(hq.lift, 1.3, x); hq.panel *= 1.0 - x; hq.dsun = mix(hq.dsun, 0.8, x);
}
// Every layer a part chose, laid in one fixed order: polish, a cover, gold, oil, a cover, chip, a cover.
fn hqLayers() {
  if (hqLy.x > 0.0) { hqPolish(hqLy.x); }
  if (hqC0.w > 0.0) { hqCover(hqC0.rgb, hqR0.x, hqR0.y, hqC0.w); }
  if (hqLy.w > 0.0) { hqGold(hqLy.w); }
  if (hqLy.y > 0.0) { hqOil(hqLy.y); }
  if (hqC1.w > 0.0) { hqCover(hqC1.rgb, hqR1.x, hqR1.y, hqC1.w); }
  if (hqLy.z > 0.0) { hqChip(hqLy.z); }
  if (hqC2.w > 0.0) { hqCover(hqC2.rgb, hqR2.x, hqR2.y, hqC2.w); }
}

// ---------------------------------------------------------------- ownership and lookups
fn hqArc(vp: vec3f) -> f32 { let dy = vp.y - ${f(L.boilerY)}; return select(1.5708 - dy, atan2(abs(vp.z), dy), dy >= 0.0); }
fn hqWork_(rub: f32, cov: f32, gr: f32, oil: f32, ck: f32, lay: f32) { hqWk = vec4f(rub, cov, gr, oil); hqWk2 = vec4f(ck, lay, hqWk2.z, hqWk2.w); hqWorked = true; }

// Chooses who shades the pixel, then reads the one chart, the detail and the lettering that part uses.
fn hqPick(i: VO, mid: u32, sub: u32, tg: u32, bi: u32, tender: bool, qn: vec3f, px: f32) {
  hqK = 0u;
  let kn = frame.res.y / 720.0;
  hqPx = px * kn;
  // one blend for the whole engine, taken at its middle, so that no seam crosses it
  let apx = matPx(rlXf(bn[i.bi.z], vec3f(-7.0, 1.5, 0.0))) * kn;
  hqFar = smoothstep(${U('far0')}, ${U('far1')}, select(apx, hqPx, tender));
  hqFar2 = smoothstep(0.028, 0.07, hqPx);
  hqA = vec3f(0.0); hqG = vec2f(0.0); hqO = 1.0; hqW = 0.2; hqLod = 0.0; hqOx = 0.0;
  hqDt = vec3f(0.5, 0.0, 0.5); hqDt2 = hqDt; hqLtr = vec3f(0.0);
  if (${U('on')} < 0.5 || mid == 12u || mid == 22u) { return; }
  let p = i.lp.xyz; let vp = i.vp; let st = -vp.x; let side = select(-1.0, 1.0, vp.z >= 0.0);
  let moving = bi >= ${LB.side(0)}u && bi < ${LB.side(1) + 14}u;
  let own = tg >= ${Q0}u && tg < ${Q1}u && mid != 13u && (tender || bi == 0u);
  if (own) { hqK = 20u; }
  else if (tender) { hqK = 21u; }
  else if (mid == 3u || mid == 21u) { hqK = select(select(2u, 7u, tg == ${k('band')}), 1u, moving); }
  else if (mid == 5u) { hqK = 5u; }
  else if (mid == 16u) { hqK = 6u; }
  else if (mid == 2u) {
    switch tg {
      case ${k('letter')}, ${k('lining')}: { hqK = 8u; } case ${k('red')}: { hqK = 9u; } case ${k('sashwood')}: { hqK = 10u; }
      default: {}
    }
  }
  // the smokebox barrel and stack keep the earlier riveted, matte finish
  else if (mid == 1u && (tg == ${k('door')} || tg == ${k('ring')} || tg == ${k('dog')})) { hqK = 11u; }

  var c = 99u; var cu = vec2f(0.0);
  var pp = p; if (hqK == 20u || hqK == 10u || hqK == 0u) { pp = vp; }
  var du = hqProj(pp, qn); var dl = 0; var ds = 1.0; var d2u = vec2f(0.0); var d2l = -1; var d2s = 1.0;
  var hqLt2 = vec2f(-1.0); var hqLr = vec4f(0.0); var hqLd = 0.0;
  let hs = fract(f32(i.mat.w) * 0.618 + 0.13);
  switch hqK {
    case 1u: {
      let rl = (bi - ${LB.side(0)}u) % 14u;
      var u = p.xy; if (rl == ${SB.lever}u || rl == ${SB.link}u) { u = vec2f(-p.y, p.x); }
      hqL2 = vec2f(9.0, 0.05);
      switch rl { ${small.map(([i, l, h]) => `case ${i}u: { hqL2 = vec2f(${f(l)}, ${f(h)}); }`).join(' ')} default: {} }
      cu = u; c = rl; if (rl == ${SB.link}u) { cu = p.yx; }
      if (rl > 9u && hqL2.x < 5.0) { cu.x = u.x * select(${f(G.Lr)}, ${f(G.Lecc)}, rl == 13u) / hqL2.x; }
      if (rl == 1u) { cu.x = ${f(L.pitch)} - u.x; }
      if (rl == ${SB.die}u || rl == ${SB.valve}u) { c = 99u; hqG = vec2f(0.2, 0.4); }
      du = vec2f(u.x * 0.7 + f32(bi) * 0.37, u.y + abs(p.z) * 0.5 + f32(bi) * 0.11); dl = 2; ds = 1.3;
      if (sub == 2u) { c = 99u; du = vec2f(p.x * 0.4, atan2(p.y, abs(p.z) - select(${f(L.zLink)}, ${f(L.zMain)}, rl == ${SB.xhead}u)) * 0.06); ds = 1.2; }
    }
    case 2u: {
      dl = 2; ds = 1.2; d2u = du; d2l = 0;
      if (bi == 0u && (tg == ${TAG.slide}u || tg == ${k('guide')})) { c = ${sl('guide')}; cu = vp.xy; }
      else if (bi == 0u && tg == ${k('lube')}) { c = ${sl('lube')}; cu = p.xy; }
      else if (bi >= 1u && bi <= 4u) {
        let w = select(p.xy, p.yx, p.z < 0.0);
        if (bi == 3u && abs(p.z) > 1.1) { c = ${sl('crank')}; cu = w; }
        du = w + f32(bi) * 0.31;
      }
    }
    case 5u: { ds = 2.0; }
    case 6u, 7u, 8u: { dl = -1; }
    case 9u: {
      dl = -1;
      if (sub == 4u) { c = ${sl('beam')}; cu = vec2f(vp.z, clamp(vp.y, ${f(L.beamY - 0.14)}, ${f(L.beamY + 0.14)})); du = vec2f(vp.z, vp.y * 2.0); dl = 1; }
    }
    case 10u: { ds = 1.5; }
    case 11u: {
      let dy = vp.y - ${f(L.boilerY)};
      if (tg != ${k('dog')}) { c = ${sl('door')}; cu = vec2f(vp.z, dy); }
      du = vec2f(atan2(vp.z, dy) * 0.5, length(vec2f(vp.z, dy)) * 1.5);
    }
    case 20u: {
      du += hs * 2.7; ds = 1.2;
      if (tg <= ${q('deck')} && tg != ${q('bead')}) {
        let endf = abs(qn.x) > abs(qn.z);
        du = vec2f(st + vp.z, vp.y); ds = 1.3;
        if (tg == ${q('deck')}) { if (st > ${f(TK.coalEnd - 0.05)}) { c = ${sl('tdeck')}; cu = vec2f(st, vp.z); } else { hqA = vec3f(0.0, 0.8, 0.0); } }
        else if (endf) { c = ${sl('tend')}; cu = vec2f(vp.z, vp.y); if (tg == ${q('plate')} && st > 8.0) { ${rect('num', TF.rearNum.w, `vec2f(vp.z / ${f(TF.rearNum.w)} + 0.6, 0.5 - (vp.y - ${f(TF.rearNum.y)}) / ${f(TF.rearNum.h)})`)} } }
        else {
          c = ${sl('tside')}; cu = vec2f(st, vp.y);
          if (tg == ${q('plate')} && abs(qn.z) > 0.9) {
            if (vp.y < ${f(TK.lap)}) { ${rect('data', 0.8, `vec2f(-(st - 7.7) * side / 0.8 + 0.5, 0.5 - (vp.y - 1.6) / 0.2)`)} }
            else { ${rect('panel', PW, `vec2f(-(st - ${f((P.s0 + P.s1) / 2)}) * side / ${f(PW)} + 0.5, (${f(P.y1)} - vp.y) / ${f(PH)})`)} }
          }
        }
      }
      else if (tg == ${q('coal')} || tg == ${q('bed')}) { du = i.uv.xy; dl = 1; ds = select(2.2, 1.2, tg == ${q('bed')}); }
      else if (tg == ${q('wood')}) { d2u = i.uv.xy * vec2f(0.6, 1.4); d2l = 1; }
      else if (tg == ${q('handle')}) { d2u = vec2f(vp.y + vp.x, vp.z * 3.0 + vp.x); d2l = 1; d2s = 1.5; }
      else if (tg == ${q('tool')}) { d2u = vec2f(i.uv.x * 0.5, i.uv.y * 0.4); d2l = 0; d2s = 1.5; }
    }
    case 21u: { ds = 1.2; }
    default: {
      dl = -1;
      if (mid == 0u && bi == 0u && i.mat.w < ${SEED}u) {
        if (tg == ${k('shell')} || tg == 92u) { c = ${sl('shell')}; cu = vec2f(st, hqArc(vp)); if (hqFar < 1.0) { du = cu * vec2f(1.0, 0.8); dl = 2; ds = 0.8; } }
        else if ((tg == ${k('lag')} || tg == ${k('seam')}) && vp.y < 1.7 && st < 5.0) {
          let chest = vp.y > ${f(L.R + 0.36)};
          let cc = vec2f(vp.y - select(${f(CYL.y)}, ${f(CHEST.y)}, chest), abs(vp.z) - select(${f(CYL.z)}, ${f(CHEST.z)}, chest));
          let a = atan2(-cc.x, cc.y); let x = vp.x + ${f(L.cyl)};
          hqL2 = vec2f(x, a);
          c = ${sl('cyl')}; cu = vec2f(a * select(${f(CYL.r)}, ${f(CHEST.r * 1.3)}, chest), select(x, -x, chest));
          let v = a * select(${f(CYL.r)}, ${f(CHEST.r)}, chest);
          if (hqFar < 1.0) { du = vec2f(x + 0.25 * v + 0.37, v * 0.8 + 0.21); dl = 0; ds = 1.1; d2u = vec2f(v * 0.5 + 0.6, x * 1.3 + 0.1); d2l = 0; d2s = 1.6; }
        }
      } else if (bi >= 1u && bi <= 4u && (mid == 2u || mid == 4u)) {
        if (hqFar < 1.0) {
          let w = select(p.xy, p.yx, p.z < 0.0);
          c = select(${sl('w0')}, ${sl('w2')}, bi == 3u); cu = w;
          // turned round the wheel: along the circumference and across the radius
          du = vec2f(atan2(w.y, w.x) * 0.6366, length(w) * 1.5 + f32(bi) * 0.29); dl = 2;
        }
      } else if ((mid == 2u || mid == 17u) && vp.y < ${f(L.runY + 0.8)} && hqFar < 1.0) { du += hs * 2.7; dl = 2; ds = 1.1; }
      if (mid == 0u && sub == 2u && tg == 0u && abs(qn.z) > 0.7 && abs(vp.z) > 1.5 && qn.z * vp.z > 0.0) { ${rect('cab', 0.9, `vec2f(-(st - ${f(L.cabFront + 0.8)}) * side / 0.9 + 0.5, 0.5 - (vp.y - 2.22) / 0.45)`)} }
    }
  }
  if (c < 99u) { hqTap(c, cu); }
  if (dl >= 0) { hqDt = hqDet(du, dl, ds); }
  if (d2l >= 0) { hqDt2 = hqDet(d2u, d2l, d2s); }
  if (hqLd > 0.0) { hqLtr = hqLet(hqLt2, hqLr, hqLd); }
}

// ---------------------------------------------------------------- running gear
// Worked steel in one pass. Under everything lies machined steel; rub is where sliding or handling polished it.
// Over it: a thin satin film, brown brake dust and rust held in recesses, wet oil in streaks, caked grease in creases.
// lay: fine lengthwise scoring about 0.
fn hqWork() {
  let nr = 1.0 - hqFar;
  let far = mix(1.0, ${U('wFar')}, hqFar);
  let sat_ = nr * ${U('satin')};
  let rb = saturate(hqWk.x);
  let gr = saturate(hqWk.z * ${U('grime')}) * far * (1.0 - 0.6 * rb);
  let ox = saturate(hqOx * ${U('ox')}) * sat_ * (1.0 - rb);
  let oil = saturate(hqWk.w * ${U('gOil')}) * far; let ck = saturate(hqWk2.x * ${U('grease')}) * far;
  let lay = hqWk2.y * ${U('lay')};
  // close up worked steel keeps a grey satin body under its sheen, so that wear reads on it
  let cv = saturate((hqWk.y + hqWk2.z * sat_) * ${U('film')} * (1.0 - 0.4 * saturate(lay) * nr)) * (1.0 - rb) * mix(1.0, 0.5, hqFar);
  let tone = 1.0 + hqWk2.w * sat_;
  // metal: the upper half of a crowned section sees sky, the lower half the ground
  var sec = 1.0;
  if (hqSec < 5.0) { sec = mix(1.0, mix(${U('secLo')}, ${U('secHi')}, smoothstep(-0.9, 0.5, hqSec)), nr); hq.gain *= sec; }
  hq.f0 = mix(hq.f0 * ${NF('sF0', 'sF0F')} * mix(vec3f(1.0), vec3f(1.0, 0.9, 0.8) * ${U('oxG')}, ox), hqRUB, rb);
  hq.gain *= mix(${NF('dull', 'dullF')}, ${NF('rubN', 'rub')}, rb) * max(1.0 + lay, 0.2) * (1.0 - 0.4 * gr);
  hq.sun *= mix(0.8, mix(2.4, 1.8, hqFar), rb); hq.cap *= mix(${NF('dCap', 'dCapF')}, mix(${U('nCap')}, 1.2, hqFar), rb);
  hq.r = mix(hq.r + 0.03 + 0.15 * gr + 0.1 * ox, 0.17 + 0.04 * nr + 0.04 * sat_, rb) + 0.08 * lay * nr; hq.haze = mix(hq.haze + 0.08 + 0.4 * gr + ${U('sHaze')} * sat_ + 0.2 * ox, 0.08 + 0.04 * nr + 0.1 * sat_, rb);
  // cover layers, each over the last
  let body = mix(vec3f(0.9, 1.0, 1.12) * ${U('sAlb')}, vec3f(0.97, 1.0, 1.04) * ${U('sAlbN')} * tone * mix(1.0, sec, 0.7), sat_) * max(1.0 + lay * (1.0 + 0.5 * sat_), 0.2);
  var c = cv; var col = body; var cr = 0.38 + 0.1 * sat_; var sp = 0.9; var cg = 0.9 * mix(1.0, ${U('sGl')}, sat_);
  // darker oxidised zones
  let oc = ox * 0.5;
  var t = c + oc * (1.0 - c); var w = oc / max(t, 1e-3);
  col = mix(col, vec3f(1.12, 0.98, 0.86) * ${U('sAlbN')} * ${U('oxC')} * tone * max(1.0 + lay, 0.2), saturate(w + ox * 0.5)); cr = mix(cr, 0.6, w); sp = mix(sp, 0.6, w); c = t;
  t = c + gr * (1.0 - c); w = gr / max(t, 1e-3);
  col = mix(col, mix(hqBRAKE * ${U('grimeC')}, vec3f(0.95, 1.0, 1.08) * 0.014, hqFar * 0.7) * max(1.0 + 0.6 * lay, 0.2), w); cr = mix(cr, 0.8, w); sp = mix(sp, 0.3, w); c = t;
  let wet = max(oil, ck);
  t = c + wet * (1.0 - c); w = wet / max(t, 1e-3);
  col = mix(col, mix(vec3f(1.25, 1.0, 0.75), vec3f(1.0, 1.0, 1.1), hqFar) * ${U('gAlb')} * (1.0 + ck) * mix(1.0, 0.5, sat_), w); cr = mix(cr, mix(0.14, 0.3, ck), w); sp = mix(sp, mix(${U('oSp')}, 0.5, hqFar), w); cg = mix(cg, mix(${U('oG')}, 0.4, hqFar), w); c = t;
  // far off the steel keeps a diffuse body so that the members read
  hq.body = hq.alb * (1.0 - 0.6 * wet) * 0.6;
  hq.met = 1.0 - c; hq.alb = col;
  hq.r = mix(hq.r, cr, c * c); hq.sp = sp;
  hq.gain = mix(hq.gain, cg, c * c); hq.sun = mix(hq.sun, 0.5 * (1.0 - 0.7 * wet * sat_), c * c); hq.cap = mix(hq.cap, 0.6, c * c);
  hq.aniso *= 1.0 - c; hq.haze = mix(hq.haze, 0.3, c * c);
  // the sheen survives the thin satin film and breaks where oil, dust or oxide lie
  let hide = max(max(wet, gr), ox * 0.7);
  let keepS = mix(1.0 - c, (1.0 - hide) * (1.0 - 0.3 * cv) / max(1.0 - c, 0.25), sat_);
  hq.streak *= keepS * mix(mix(0.8, ${U('stLo')}, sat_), 1.2, rb) * max(1.0 + 0.8 * lay, 0.3);
  hqEdge *= (1.0 - hide) * mix(1.0 - c, 1.0, sat_);
  hq.dsun = mix(${U('gSun')}, 1.0, hqFar); hq.fill = mix(${U('gFill')}, 1.0, hqFar) * (1.0 - 0.5 * wet * sat_);
}

fn hqMotion(i: VO, sub: u32, tg: u32, bi: u32, qn: vec3f, cut: vec3f) {
  let p = i.lp.xyz; let rl = (bi - ${LB.side(0)}u) % 14u; let edge = i.lp.w;
  let face = smoothstep(0.5, 0.9, abs(qn.z));
  let cham = saturate(1.0 - abs(abs(qn.z) - 0.7) * 3.5);
  let nr = 1.0 - hqFar;
  hqSteel(${U('sR')}, 1.0); hq.lock = ${U('lock')};
  var u = p.xy; var tu = vec3f(1, 0, 0); var tv = vec3f(0, -1, 0);
  if (rl == ${SB.lever}u || rl == ${SB.link}u) { u = vec2f(-p.y, p.x); tu = vec3f(0, -1, 0); tv = vec3f(-1, 0, 0); }
  let fine = (hqDt.x - 0.5) * 2.0;
  if (sub == 2u) {
    // piston rod and valve stem: bright where they run through the gland, drawn with fine lines of oil
    var slide = 1.0; if (rl == ${SB.xhead}u) { slide = smoothstep(${f(pr0 - 0.03)}, ${f(pr0 + 0.03)}, p.x); }
    hq.gain *= ${U('slide')}; hq.aniso = 0.7; hq.streak = 0.6;
    hqWork_(slide, 0.0, 0.0, saturate(fine - 0.25) * 1.2 * nr, (1.0 - slide) * 0.85, fine * 0.5);
    return;
  }
  var g3 = vec3f(0.0); var pol = 0.0; var cov = ${U('cov')}; var web = tg == ${k('web')} || sub == 5u; var rk = 1.0;
  let ph = f32(rl) * 1.7;
  let L2 = hqL2;
  let rub = hqA.x * ${NF('scuffN', 'scuff')}; let ck = mix(saturate(hqA.y * 1.1), max(cut.y, hqA.y * 0.8), nr); let oil = mix(saturate(hqA.z * 1.2), max(cut.z * 0.95, hqA.z * 0.7), nr); var gr = hqG.x;
  let lay = ((hqG.y - 0.4) * ${U('layC')} + fine * 0.6) * mix(0.5, 1.0, face);
  let sat_ = nr * ${U('satin')};
  let bow = (sin(u.x * 1.9 + ph) * 0.7 + sin(u.x * 4.3 + ph * 2.0) * 0.3) * ${NF('bow', 'bowF')};
  if (rl <= 3u) {
    let isM = rl == 3u;
    let hd = select(${f(ROD.cpl.h)}, mix(${f(ROD.main.h0)}, ${f(ROD.main.h1)}, saturate((u.x - ${f(ROD.main.x0)}) / ${f(G.L - 0.08 - ROD.main.x0)})), isM);
    let fl = select(${f(ROD.cpl.fl)}, ${f(ROD.main.fl)}, isM);
    let yy = clamp((abs(u.y) - (hd - fl * 0.5)) / (fl * 0.5), -1.0, 1.0) * sign(u.y);
    let len = select(${f(L.pitch)}, ${f(G.L)}, isM);
    let e0 = select(select(${f(ROD.cpl.e)}, 0.57, rl < 2u), ${f(ROD.main.e0)}, isM);
    let e1 = select(${f(L.pitch - ROD.cpl.e)}, ${f(G.L - ROD.main.e1)}, isM);
    if (web && (u.x < e0 || u.x > e1)) { web = false; }
    let pc = u - vec2f(select(0.0, len, u.x > 0.8), 0.0);
    if (sub == 0u) {
      // crowned flange: one unbroken sweep of light along the shank
      g3 = vec3f(bow, -yy * ${U('crown')}, 0.0) * face;
      hq.aniso = 0.8 * face; pol = ${NF('flPol', 'flPolF')}; hq.streak = face * select(1.0, mix(1.0, 0.65, sat_), u.y < 0.0); hqSec = yy; hqSecH = fl * 0.5; hqWk2.z = ${U('fCov')}; hqWk2.w = 0.3;
    } else if (web) {
      let wy = clamp(u.y / (hd - fl), -1.0, 1.0); g3 = vec3f(bow * 0.5, -wy * 0.3, 0.0) * face; hq.aniso = 0.6 * face; hq.gain *= 1.0 + 0.35 * wy; hq.streak = mix(0.45, ${U('wSt')}, sat_) * face; hqSec = wy * 1.3; hqSecH = 0.08; hqWk2.z = ${U('wCovN')}; hqWk2.w = ${U('wTone')} + 0.25 * wy;
    } else {
      let rr = select(select(${f(ROD.cpl.R)}, ${f(ROD.cpl.Rb)}, rl == 2u && u.x < 0.8), select(${f(ROD.main.R)}, 0.13, u.x > 0.8), isM);
      g3 = vec3f(-clamp(pc / rr, vec2f(-1.0), vec2f(1.0)) * vec2f(0.2, 0.3), 0.0) * face;
      hq.r += 0.05; hq.haze = 0.25;
      if (tg == ${k('machined')}) {
        // turned boss: concentric lay
        let a = pc / max(length(pc), 1e-3); gm.tang = vec3f(-a.y, a.x, 0.0); hq.aniso = 0.6 * face; pol = 0.25; cov *= 1.2; hqWk2.z = 0.1;
      } else { hq.gain *= ${U('head')}; hq.r += 0.03; hq.alb *= ${U('head')}; cov *= 1.6; rk = 0.7; hq.aniso = 0.4 * face; hq.streak = 0.4 * face * (1.0 - 0.5 * sat_); hqSec = clamp(pc.y / rr, -1.0, 1.0) * 1.4; hqSecH = rr; hqWk2.z = ${U('hCov')}; hqWk2.w = ${U('hTone')}; }
    }
  } else if (rl == ${SB.xhead}u) {
    hq.ao = max(hq.ao, 0.85); hq.gain *= ${U('xh')}; hq.r += 0.05; hq.haze = 0.25; cov *= 1.5; rk = 0.9; hq.aniso = 0.6 * face; hq.streak = 0.5 * face * (1.0 - 0.5 * sat_); hqSec = clamp(u.y / 0.13, -1.0, 1.0) * 1.4; hqSecH = 0.1; hqWk2.z = ${U('hCov')}; hqWk2.w = ${U('hTone')};
    g3 = vec3f(-clamp(u.x / 0.35, -1.0, 1.0) * 0.15, -clamp(u.y / 0.18, -1.0, 1.0) * 0.35 - 0.06, 0.0) * face;
    if (abs(u.y) > ${f(L.guide - 0.062)} && u.x < 0.3) { pol = 0.7 - 0.2 * sat_; cov *= 0.3; hq.aniso = 0.8; rk = 1.0; hq.streak = 1.0; hqWk2.z = 0.0; hqWk2.w = 0.3; hqSec = (u.y - sign(u.y) * ${f(L.guide - 0.03)}) / 0.03; hqSecH = 0.03; }
    else if (sub == 1u) { pol = 0.25; cov *= 0.6; }
    if (web) { hq.gain *= 0.8; web = false; cov *= 1.5; }
  } else {
    hq.gain *= ${U('link')}; hq.alb *= ${U('link')}; hqWk2.z = ${U('lCov')}; hqWk2.w = ${U('lTone')};
    if (L2.x < 5.0) {
      g3 = (tv * clamp(u.y / L2.y, -1.0, 1.0) * ${U('crown')} + tu * bow) * face; hq.aniso = 0.7 * face; gm.tang = tu; pol = ${NF('flPol', 'flPolF')} * 0.7; hq.streak = 0.8 * face * (1.0 - 0.4 * sat_); hqSec = clamp(u.y / L2.y, -1.0, 1.0); hqSecH = L2.y;
      if (rl == ${SB.lever}u) { hq.sun *= 0.4; hq.aniso = 0.0; hq.cap *= mix(0.6, 1.0, hqFar); cov *= 1.5; rk = 0.6 + 0.3 * sat_; hq.streak *= 0.4; }
      if (sub == 3u) { cov *= 1.5; hq.streak *= 0.4; }
      // the short links share a stretched chart: oil gathers about their own pins
      if (rl > 9u) { let dp = min(length(u), length(u - vec2f(L2.x, 0.0))); hqOx = max(hqOx, 1.0 - smoothstep(0.07, 0.1, dp + (hqDt.z - 0.5) * 0.05)); }
    } else if (rl == ${SB.link}u) {
      g3 = vec3f(-clamp(p.x / 0.15, -1.0, 1.0) * 0.3, -clamp(p.y / 0.6, -1.0, 1.0) * 0.15, 0.0) * face; gm.tang = vec3f(0, 1, 0); hq.gain *= 0.9; cov *= 1.4; hq.aniso = 0.5 * face; hq.streak = 0.25 * face * sat_; hqSec = clamp(p.x / 0.14, -1.0, 1.0); hqSecH = 0.14; hqWk2.w -= 0.25; hqWk2.z += 0.1; rk = 1.0 - 0.25 * sat_;
    } else { pol = 0.5; }
  }
  hq.ao = min(hq.ao, mix(1.0, hqO * mix(1.0, hqO, sat_), face * mix(0.8, 1.0, sat_)));
  if (web) {
    // milled flute floor: clean satin steel between darker walls
    hq.gain *= ${U('web')}; hq.alb *= ${U('web')}; hq.r = 0.34 + 0.06 * sat_; hq.haze = 0.35 + 0.15 * sat_; hq.ao *= 0.9; cov = ${U('wCov')}; rk = 0.6 + 0.3 * sat_;
    let wl = 1.0 - face; hq.gain *= mix(1.0, 0.5, wl); hq.alb *= mix(1.0, 0.5, wl); cov = mix(cov, 0.8, wl); hq.ao *= 1.0 - 0.5 * wl; hqWk2.w -= 0.5 * wl;
  } else {
    // chamfers catch the light along their whole run
    let ce = select(max(edge, cham), 1.0, tg == ${k('edge')});
    // close up the catch comes and goes with the wear along the edge
    let ew = mix(1.0, clamp(0.45 + 1.2 * hqA.x - 0.3 * hqOx, 0.2, 1.3) * select(1.0, 0.75, rl > 4u), sat_);
    pol = max(pol, ce * ${NF('edgeN', 'edgeF')} * ${U('edge')} * ew);
    // a chamfer a pixel wide or less would break into beads: its catch fades with the footprint
    hqEdge = smoothstep(0.3, 0.8, ce) * (1.0 - face) * ew * ${U('stE')} * (1.0 - smoothstep(0.002, 0.008, exp2(hL))) * (0.4 + 0.6 * smoothstep(-0.6, 0.4, qn.y));
  }
  g3 += tv * lay * 0.03 * nr;
  gr *= 0.75 + 0.5 * hqDt.z;
  hqWork_(max(pol * mix(1.0, 2.0, hqFar) + ${U('fPol')} * hqFar * rk, rub * rk * mix(0.5, 1.0, face)), cov, gr, oil, ck, lay);
  hqB3 = g3;
}

fn hqFixed(i: VO, mid: u32, sub: u32, tg: u32, bi: u32, qn: vec3f, cut: vec3f) {
  let p = i.lp.xyz; let vp = i.vp; let st = -vp.x; let edge = i.lp.w;
  let face = smoothstep(0.5, 0.9, abs(qn.z));
  let cham = saturate(1.0 - abs(abs(qn.z) - 0.7) * 3.5);
  hqSteel(0.32, ${U('fixed')});
  var pol = max(edge, cham) * 0.6;
  let fine = (hqDt.x - 0.5) * 2.0; let drip = saturate(hqDt.y * 1.5); let comb = hqDt.z;
  let rec = 1.0 - smoothstep(0.35, 0.75, i.col.a);
  let gr = smoothstep(0.5, 0.9, comb * 0.8 + rec * 0.6 - 0.05);
  if (bi == 0u && (tg == ${TAG.slide}u || tg == ${k('guide')})) {
    let gy = (abs(vp.y - ${f(L.R)}) - ${f(L.guide + 0.025)}) / 0.025 * sign(vp.y - ${f(L.R)});
    let oil = max(saturate(hqA.z * 1.2) * mix(0.7, 1.0, hqFar), cut.z); let lay = (hqG.y - 0.4) * ${U('layC')} + fine * 0.5;
    hq.ao = min(hq.ao, mix(1.0, hqO, face)); hq.lock = ${U('lock')};
    if (tg == ${TAG.slide}u) {
      let slide = smoothstep(${f(gx0 - 0.03)}, ${f(gx0 + 0.05)}, vp.x) * (1.0 - smoothstep(${f(gx1 - 0.05)}, ${f(gx1 + 0.03)}, vp.x));
      hq.r = 0.3; hq.gain *= ${U('slide')} / ${U('fixed')}; hq.aniso = 0.8; hq.streak = slide; hqSec = clamp(gy, -1.0, 1.0); hqSecH = 0.025;
      hqB3 = vec3f(0.0, -clamp(gy, -1.0, 1.0) * ${U('crown')} * face, 0.0);
      hqWork_(slide * mix(0.8 + 0.2 * hqA.x, 0.45 + 0.5 * hqA.x, (1.0 - hqFar) * ${U('satin')}), 0.2 + 0.4 * (1.0 - slide), hqG.x * 0.6, oil * 0.8, hqA.y, lay);
    } else {
      hq.gain *= 1.3; hq.aniso = 0.6 * face; hq.streak = 0.5 * face; hqSec = clamp((abs(vp.y - ${f(L.R)}) - ${f(L.guide + 0.08)}) / 0.035 * sign(vp.y - ${f(L.R)}), -1.0, 1.0); hqSecH = 0.035;
      hqB3 = vec3f(0.0, -clamp((abs(vp.y - ${f(L.R)}) - ${f(L.guide + 0.08)}) / 0.035 * sign(vp.y - ${f(L.R)}), -1.0, 1.0) * 0.4 * face, 0.0);
      hqWk2.z = ${U('hCov')}; hqWk2.w = ${U('hTone')};
      hqWork_(max(pol * 0.8, hqA.x * 0.9), ${U('cov')} * 1.2, hqG.x, oil, hqA.y, lay);
    }
    return;
  }
  if (bi >= 1u && bi <= 4u) {
    // crank pins and the eccentric crank
    let w = select(p.xy, p.yx, p.z < 0.0);
    if (bi == 3u && abs(p.z) > 1.1) {
      hq.gain *= 1.1; hq.lock = ${U('lock')}; hq.aniso = 0.5 * face; gm.tang = normalize(vec3f(-${f(L.crank)}, 0.2, 0.0)); hq.streak = 0.5 * face; hqSec = clamp((w.y - 0.2 * (1.0 - w.x / ${f(L.crank)})) / 0.08, -1.0, 1.0); hqSecH = 0.08;
      hq.ao = min(hq.ao, mix(1.0, hqO, face));
      hqB3 = vec3f(0.0, -clamp((w.y - 0.2 * (1.0 - w.x / ${f(L.crank)})) / 0.08, -1.0, 1.0) * 0.4 * face, 0.0);
      hqWk2.z = ${U('hCov')}; hqWk2.w = ${U('hTone')};
      hqWork_(max(pol, hqA.x), ${U('cov')} * 1.5, hqG.x, saturate(hqA.z * 1.2), hqA.y, (hqG.y - 0.4) * ${U('layC')} + fine * 0.5);
      return;
    }
    let hub = tg == ${k('machined')};
    let dd = select(w - vec2f(${f(L.crank)}, 0.0), w, hub); let r = length(dd);
    let a = atan2(dd.y, dd.x);
    let e = select(0.07, 0.1, hub) + 0.008 * sin(a + 1.0) + 0.005 * sin(a * 5.0 + 2.0) + 0.004 * sin(a * 13.0);
    let m = smoothstep(e - 0.004, e + 0.004, r) * step(r, 0.14);
    hq.gain *= 0.9; hqB3 = vec3f(-dd * 2.5, 0.0) * face;
    gm.tang = vec3f(-dd.y, dd.x, 0.0) + vec3f(1e-4, 0, 0); hq.aniso = 0.5;
    hqWk2.z = ${U('hCov')} * 0.6; hqWk2.w = ${U('hTone')};
    hqWork_(pol * 0.8 + 0.15, ${U('cov')} * 1.5, gr * 0.6, drip * 0.8, m * 0.9, fine * 0.6);
    return;
  }
  if (tg == ${k('lube')} || (vp.y < 2.5 && st > 4.4 && st < 11.0 && i.mat.w < ${SEED}u)) {
    // fixed steel about the motion and the lubricator drive
    let nr = 1.0 - hqFar;
    hqWk2.z = ${U('lCov')}; hqWk2.w = ${U('lTone')};
    var rb = pol * 0.8; var g2 = gr * 0.8; var o2 = drip * 0.7; var c2 = (1.0 - smoothstep(0.35, 0.55, i.col.a)) * 0.6; var l2 = fine * 0.6;
    if (tg == ${k('lube')} && bi == 0u) {
      let up = i.mat.w == 1u;
      hqSec = clamp(select((p.y - mix(${f(L.R + G.T[1] + 0.3)}, ${f(L.runY - 0.4)}, saturate((p.x - ${f(-L.main + G.T[0] + 0.03)}) / 0.94))), p.x + 5.75, up) / 0.04, -1.0, 1.0); hqSecH = 0.04;
      if (up) { gm.tang = vec3f(0, 1, 0); }
      hq.streak = 0.6 * face * nr; hq.aniso = 0.5 * face * nr; hq.gain *= 1.0 - 0.15 * nr;
      rb = max(pol * 0.5, hqA.x); g2 = hqG.x; o2 = max(cut.z, hqA.z * 0.7); c2 = max(cut.y, hqA.y * 0.8); l2 = (hqG.y - 0.4) * ${U('layC')} + fine * 0.4;
    } else { hqOx = smoothstep(0.55, 0.62, comb + 0.2 * rec); rb = max(rb, smoothstep(0.36, 0.3, comb) * 0.5 * nr); }
    hqWork_(rb, ${U('cov')} * 1.5, g2, o2, c2, l2);
    return;
  }
  let d = hqDt2;
  if (tg == ${k('rail')} || tg == ${k('grab')}) {
    let grip = max(max(1.0 - smoothstep(0.3, 1.2, abs(st - 3.0)), 1.0 - smoothstep(0.3, 1.4, abs(st - 11.6))), select(0.0, 0.8, tg == ${k('grab')}));
    hq.gain *= mix(0.8, 1.3, grip); pol = max(pol, grip * 0.7); hq.r += 0.06 * (1.0 - grip);
  } else if (tg == ${k('machined')}) { hq.gain *= 1.3; pol = max(pol, 0.5); }
  else if (sub == 3u) { hq.gain *= 0.8; hq.r = 0.38; }
  else if (mid == 21u) { hq.r = 0.45; hq.gain *= 0.8; }
  hqLy.x = max(pol, d.x * 0.5);
  let nr = (1.0 - hqFar) * ${U('satin')};
  ${cv(0, 'hqGREASE * 1.4', '0.4', '0.8', 'max((1.0 - smoothstep(0.35, 0.6, i.col.a)) * 0.6, max(drip * 0.7, smoothstep(0.62, 0.7, comb) * 0.35) * nr)')}
}

// ---------------------------------------------------------------- brass and copper
fn hqBrass(i: VO, sub: u32, tg: u32, bi: u32, qn: vec3f) {
  let moving = bi >= ${LB.side(0)}u && bi < ${LB.side(1) + 14}u;
  let bright = sub == 0u || tg == ${k('bright')};
  let g = ${NF('brass', 'brassF')};
  hqMetal(select(hqBRONZE, hqBRASS, bright), select(0.3, 0.22, bright), g * select(1.0, 1.25, bright));
  let d = hqDt;
  // tarnish gathers in recesses; handled edges stay bright
  let tarn = saturate((1.0 - i.col.a) * 1.6 - i.lp.w * 0.5 + select(0.15, 0.0, bright));
  hq.f0 *= mix(vec3f(1.0), vec3f(0.55, 0.45, 0.36), tarn); hq.r += 0.15 * tarn + 0.06 * d.x; hq.alb *= 1.0 - 0.5 * tarn;
  if (i.mat.w >= ${SEED}u && bi == 0u) { hq.gain *= 0.75; hq.alb *= 0.75; hq.r += 0.05; }
  if (moving) { hq.gain *= 0.8; hq.alb *= 0.7; if (tg == ${k('machined')}) { ${cv(0, `hqGREASE`, `0.3`, `1.0`, `0.5`)} } }
}
fn hqCopper(i: VO, bi: u32, qn: vec3f) {
  let vp = i.vp; let st = -vp.x;
  // the long delivery main along the boiler is the most tarnished
  let main_ = select(0.0, 1.0, i.mat.w >= ${SEED}u && vp.y > 2.6 && st > 5.0);
  let n = noise3(vp * vec3f(0.35, 0.5, 0.5)).x;
  let tarn = saturate(0.3 + (n - 0.5) * 1.2 + 0.35 * main_ + (1.0 - i.col.a) * 0.8);
  hqMetal(mix(hqCOPPER, hqCOPPER * vec3f(0.55, 0.5, 0.5), tarn), 0.3 + 0.15 * tarn, ${NF('cu', 'cuF')} * mix(1.1, 0.7, tarn));
  hq.alb *= mix(1.0, 0.6, tarn); hq.cap *= 0.7; hq.sun *= 0.7;
}
fn hqBand(i: VO, qn: vec3f) {
  let vp = i.vp; let st = -vp.x;
  hqMetal(mix(hqBRONZE, hqBRASS, 0.5 + 0.3 * hqFar), 0.26, ${NF('band', 'bandF')});
  hq.alb *= mix(0.8, 1.3, hqFar); hq.cap *= mix(0.8, 1.1, hqFar);
  if (vp.y > 1.9 && st < 11.5 && abs(vp.z) < 1.08) {
    var b = ${f(BANDS[0])};
    ${BANDS.slice(1)
      .concat([11.15])
      .map((b) => `if (abs(st - ${f(b)}) < abs(st - b)) { b = ${f(b)}; }`)
      .join(' ')}
    let x = clamp((st - b) / 0.04, -1.0, 1.0);
    gm.n = normalize(qn + vec3f(-x * 0.35, 0.0, 0.0));
    gm.tang = normalize(cross(qn, vec3f(1, 0, 0)) + 1e-4); hq.aniso = 0.4;
    // soot over the crown
    ${soot(0, `smoothstep(0.75, 0.98, qn.y) * 0.5`)}
  } else {
    let x = clamp((abs(vp.x + ${f(L.cyl)}) - 0.39) / 0.04, -1.0, 1.0) * sign(vp.x + ${f(L.cyl)});
    if (vp.y < 1.7) { gm.n = normalize(qn + vec3f(x * 0.35, 0.0, 0.0)); hq.gain *= 0.7; hq.alb *= 0.6; hq.r += 0.06; }
  }
}

// ---------------------------------------------------------------- body
fn hqSmoke(i: VO, tg: u32, cut: vec3f) {
  let vp = i.vp; let dy = vp.y - ${f(L.boilerY)};
  let r = length(vec2f(vp.z, dy));
  hq.lift = 1.4 * ${U('front')}; hq.fill = 1.2 * ${U('door')};
  hqGraphite(select(select(1.5, 0.75, tg == ${k('ring')}), 1.25 * ${U('door')}, tg == ${k('door')}));
  {
    if (tg == ${k('door')}) {
      hq.r = 0.36;
      // circular burnishing of the dish
      gm.tang = normalize(vec3f(0.0, -vp.z, dy) + 1e-4); hq.aniso = 0.4;
      let d = hqDt;
      hq.r += 0.1 * d.x; hq.gain *= 1.0 + 0.4 * d.x;
      if (r > 0.57) { hq.alb *= 0.8; }
    } else if (tg == ${k('ring')}) { hq.r = 0.5; }
    else { hq.r = 0.3; hq.f0 *= 1.3; hq.met = 0.55; }
  }
  hq.ao = min(hq.ao, hqO);
  ${soot(0, `cut.z * 0.7`)}
  hqLy.y = cut.y;
  ${lime(1, 'cut.x * 0.8')}
  hqB3 = vec3f(0, -hqG.y, hqG.x) * 0.6;
}

fn hqRedPaint(i: VO, sub: u32, cut: vec3f) {
  let vp = i.vp;
  if (sub == 4u) {
    // pilot beam in worn oxide red
    let gr = hqDt.x;
    hqPaint(hqRED * 0.8 * ${U('red')} * (0.8 + 0.4 * gr), 0.45, 0.7); hq.lift = 1.5 * ${U('front')}; hq.fill = 1.3;
    hqB3 = vec3f(0, -hqG.y, hqG.x);
    ${cv(0, `vec3f(0.05, 0.04, 0.032)`, `0.8`, `0.3`, `cut.z`)}
    hqLy.y = cut.y * 0.7;
    ${cv(1, 'hqDUST', '0.9', '0.3', 'cut.x * 0.6')}
    return;
  }
  hqPaint(hqRED * ${U('red')}, 0.3, 1.0); hq.lift = 1.5; hq.fill = select(1.5, ${U('board')} * mix(1.4, 1.0, hqFar), vp.y > 3.5);
}

// ---------------------------------------------------------------- parts built here
fn hqCoal(i: VO, bed: bool) {
  let d = hqDt;
  let s = (d.yz - 0.5) * 2.0;
  let fresh = select(smoothstep(0.35, 0.75, i.col.r), 0.35 * smoothstep(0.6, 0.8, i.col.a), bed);
  let tone = select(i.col.g, 0.4, bed);
  hqPaint(vec3f(0.022, 0.022, 0.024) * (0.7 + 0.7 * tone) * ${U('coal')} * mix(1.5, 0.8, fresh), mix(0.6, 0.2, fresh), mix(0.6, 1.8, fresh) * ${U('cGloss')});
  hq.sp = mix(0.6, 1.3, fresh); hq.sun = mix(0.2, 0.9, fresh); hq.cap = 2.0; hq.shape = 0.7; hq.haze = 0.2;
  hqB3 = (hqTu * s.x + hqTv * s.y) * select(0.22, 0.6, bed);
  hq.ao = i.col.a * i.col.a * 0.8 + 0.2 * i.col.a;
}

fn hqTank(i: VO, tg: u32, qn: vec3f, cut0: vec3f) {
  var cut = cut0;
  let vp = i.vp; let st = -vp.x; let side = select(-1.0, 1.0, vp.z >= 0.0);
  let endf = abs(qn.x) > abs(qn.z);
  var g3 = vec3f(0.0);
  hqPaint(hqBlack(0.012 * ${U('tend')} * mix(1.0, ${U('tFar')}, hqFar)), ${U('tR')}, ${U('tGloss')});
  hq.sun = ${U('tSun')}; hq.panel = 1.0; hq.shape = 0.7; hq.haze = 0.2; hq.cap = 0.5; hq.dsun = 0.5; hq.sp = ${U('tSp')}; hq.lift = 0.8; hq.rim = 0.4;
  if (tg == ${q('deck')}) {
    g3 = vec3f(-hqG.x, 0, hqG.y);
    hq.r += 0.08; hq.panel = 0.5;
  } else if (endf) {
    g3 = vec3f(0, -hqG.y, hqG.x);
    if (st < 6.0) { cut = vec3f(cut.x * 0.15, max(cut.y, 0.345 * saturate(hqLod - 0.7) * step(vp.y, 3.4) * step(abs(vp.z), 0.9)), cut.z); hqO = mix(hqO, 1.0, 0.7); }
  } else {
    g3 = vec3f(-hqG.x, -hqG.y, 0);
    // each plate has its own set and sheen
    let lower = vp.y < ${f(TK.lap)};
    let id = select(floor((st - 0.6) / 1.7) + 3.0, floor((st - 0.6) / 2.0) + 11.0, lower);
    let h = hqHash(id + side * 5.0);
    hq.r *= 0.85 + 0.3 * h; hq.gain *= 0.85 + 0.3 * h; hq.alb *= 0.9 + 0.25 * h;
    let fy = select((vp.y - ${f((TK.lap + TK.y1) / 2)}) / 0.5, (vp.y - ${f((TK.lap + TK.y0) / 2)}) / 0.25, lower);
    if (vp.y < ${f(TK.y1)}) { g3.y -= clamp(fy, -1.0, 1.0) * 0.1 + 0.04; }
  }
  g3 *= ${U('tWave')};
  if (tg == ${q('seam')}) { hq.alb *= 1.2; hq.gain *= 0.9; g3 = vec3f(0.0); hqO = 1.0; }
  if (tg == ${q('rivet')}) { hq.alb *= 2.0; hq.gain *= 1.3; hq.r = 0.22; g3 = vec3f(0.0); hqO = 1.0; cut *= mix(0.1, 0.5, saturate(hqLod - 0.7)); }
  if (tg == ${q('collar')}) { hq.alb *= 1.2; hq.panel = 0.3; }
  hq.ao = min(hq.ao, hqO);
  hqB3 = g3;
  // lettering
  var lt = hqLtr;
  if (!endf && vp.y < ${f(TK.lap)}) { ${cv(0, 'vec3f(0.32, 0.29, 0.24)', '0.5', '0.6', 'lt.x * 0.85')} lt = vec3f(0.0); }
  let chip = cut.z;
  if (lt.x + lt.y + lt.z > 0.0) {
    let worn = max(chip, hqDCut(hqDt.y, 0.55) * 0.8);
    ${cv(0, 'vec3f(0.2, 0.06, 0.025) * ' + U('red'), '0.35', '0.8', 'lt.z * (1.0 - worn)')}
    // block shade in deep red, then leaf
    ${over(0, 'vec3f(0.09, 0.018, 0.012) * ' + U('red'), '0.35', '0.8', 'lt.y * (1.0 - worn)')}
    hqLy.w = lt.x * (1.0 - worn);
  }
  // road dust low down
  let low = (1.0 - smoothstep(${f(TK.y0)}, ${f(TK.y0 + 0.45)}, vp.y)) * ${U('dust')};
  ${cv(1, 'hqDUST * 0.5', '0.7', '0.5', 'low * 0.3')}
  hqLy.z = chip * 0.8;
  // coal dust: matte, a shade lighter and flatter than the paint
  ${cv(2, 'vec3f(0.016, 0.0155, 0.015)', '0.9', '0.15', 'cut.y * 0.85 * ' + U('dust') + ' * (1.0 - 0.6 * lt.x)')}
  // water scale
  let sc = cut.x * ${U('scale')};
  ${over(2, 'vec3f(0.09, 0.087, 0.08)', '0.8', '0.3', 'sc * 0.5 * (1.0 - 0.6 * lt.x)')}
}

fn hqPart(i: VO, tg: u32, tender: bool, qn: vec3f, cut: vec3f) {
  let vp = i.vp; let edge = i.lp.w;
  if (tg <= ${q('deck')} && tg != ${q('bead')}) { hqTank(i, tg, qn, cut); return; }
  if (tg == ${q('coal')} || tg == ${q('bed')}) { hqCoal(i, tg == ${q('bed')}); return; }
  let d = hqDt;
  let ew = smoothstep(0.3, 0.8, edge);
  switch tg {
    case ${q('bead')}: { hqPaint(hqBlack(0.025), 0.3, 1.0); hqLy.z = max(hqDCut(d.y, 0.3), d.x * 0.6) * smoothstep(0.0, 0.6, qn.y); }
    case ${q('inside')}: { hqPaint(vec3f(0.016), 0.7, 0.5); hq.sp = 0.4; }
    case ${q('frame')}: { hqPaint(vec3f(0.018, 0.0175, 0.017) * ${U('iron')}, 0.45, 0.7); ${cv(0, `hqDUST * 0.6`, `0.8`, `0.4`, `0.3 * (1.0 - smoothstep(0.6, 1.3, vp.y))`)} }
    case ${q('iron')}: { hqPaint(vec3f(0.03, 0.029, 0.028) * ${U('iron')}, 0.36, 1.0); }
    case ${q('cast')}: { hqPaint(vec3f(0.028, 0.028, 0.03) * ${U('iron')}, 0.36, 1.0); }
    case ${q('paint')}: { hqPaint(hqBlack(0.02 * ${U('tend')}), 0.28, 1.0); }
    case ${q('steel')}: { hqSteel(0.3, 0.9); hqLy.x = 0.4 + d.x * 0.5; }
    case ${q('rung')}: { hqSteel(0.32, 0.9); hqLy.x = 0.3 + 0.5 * smoothstep(0.2, 0.8, qn.y); ${cv(0, `vec3f(0.025)`, `0.5`, `0.8`, `0.35 * (1.0 - smoothstep(-0.2, 0.5, qn.y))`)} }
    case ${q('brass')}: { hqMetal(hqBRASS, 0.24, ${NF('brass', 'brassF')}); hq.lift = 1.4; if (!tender && vp.x > -2.6) { hq.gain *= 0.8; hq.alb *= 0.8; hq.r = 0.3; } }
    case ${q('bezel')}: { hqPaint(vec3f(0.012), 0.55, 0.4); hq.sp = 0.4; hq.rim = 0.0; hq.sun = 0.2; }
    case ${q('lube')}: {
      hqMetal(hqBRONZE * 1.1, 0.3, ${NF('brass', 'brassF')} * 0.9);
      gm.n = normalize(qn + vec3f((vp.x + 5.75) * 0.6, (vp.y - ${f(L.runY + 0.12)}) * 2.0, 0.0) * abs(qn.z));
      hqLy.y = hqDCut(d.z, 0.4); ${cv(1, 'hqGREASE', '0.3', '1.0', `(1.0 - smoothstep(${f(L.runY + 0.02)}, ${f(L.runY + 0.05)}, vp.y)) * 0.8`)}
    }
    case ${q('copper')}: { hqMetal(hqCOPPER * 0.85, 0.32, ${NF('cu', 'cuF')} * 1.1); hq.lift = 1.4; }
    case ${q('wood')}: {
      let gr = hqDt2.x;
      hqPaint(mix(vec3f(0.05, 0.043, 0.037), vec3f(0.12, 0.095, 0.07), i.col.r) * (0.55 + 0.9 * gr) * ${U('wood')}, 0.8, 0.6); hq.sp = 0.4; hq.sun = 0.2;
      hqB3 = vec3f(0.0, (gr - 0.5) * 0.25, 0.0);
      // coal dust on the boards
      ${cv(0, `vec3f(0.02)`, `0.9`, `0.2`, `saturate(hqDCut(d.z, 0.4) * 0.7 + 0.5 * smoothstep(0.5, 0.9, qn.y) + 0.6 * (1.0 - smoothstep(${f(TK.board.y)}, ${f(TK.board.y + 0.12)}, vp.y)))`)}
    }
    case ${q('handle')}: { let gr = hqDt2.x; hqPaint(vec3f(0.2, 0.13, 0.075) * (0.7 + 0.6 * gr) * ${U('wood')}, 0.4, 1.0); hq.lift = 1.2; }
    case ${q('rubber')}: { hqPaint(vec3f(0.022, 0.021, 0.02), 0.45, 0.9); }
    case ${q('red')}: { hqPaint(hqRED * 1.2 * ${U('red')}, 0.35, 1.0); hq.lift = 1.4; }
    case ${q('tool')}: {
      hqSteel(0.3, ${U('tool')}); hq.lift = 1.2; hq.alb *= 0.5; hq.cap *= 0.6; hq.sun *= 0.5;
      if (i.col.r > 0.85) {
        // scoop blade scoured bright toward the lip
        let s = hqDt2.x;
        let w = 1.0 - smoothstep(0.35, 0.6, i.uv.x - s * 0.3);
        hqLy.x = w; ${cv(0, `vec3f(0.02)`, `0.6`, `0.6`, `(1.0 - w) * 0.7`)}
      } else { hqLy.x = 0.2 + 0.5 * d.x; hq.gain *= 0.6 + 0.6 * i.col.r; }
    }
    case ${q('burnt')}: { hqPaint(vec3f(0.035, 0.03, 0.03), 0.55, 0.7); hq.met = 0.3; hq.f0 = vec3f(0.2, 0.17, 0.2); ${cv(0, `hqRUST * 0.7`, `0.8`, `0.3`, `hqDCut(d.y, 0.3) * 0.7`)} }
    case ${q('galv')}: { hqSteel(0.4, 0.7); hq.haze = 0.6; hq.alb = vec3f(0.12); hq.met = 0.7; }
    case ${q('soot')}: { hqPaint(hqSOOT, 0.9, 0.5); hq.sp = 0.2; }
    case ${q('gold')}: { hqPaint(vec3f(0.02), 0.3, 1.0); hqLy.w = 1.0; }
    case ${q('water')}: { hqPaint(select(vec3f(0.12, 0.06, 0.01), vec3f(0.005, 0.008, 0.008), tender), 0.06, 1.5); hq.sp = 1.2; }
    case ${q('graph')}: { hqGraphite(1.4); hq.lift = 1.6; hq.fill = 1.3; }
    case ${q('tread')}: { hqPaint(vec3f(0.03), 0.45, 0.8); hqLy.z = saturate(d.x * 1.5 + ew) * 0.7; }
    case ${q('lens')}: { hqPaint(vec3f(0.4, 0.37, 0.3), 0.1, 1.2); }
    default: { hqPaint(vec3f(0.02), 0.4, 0.8); }
  }
  if (hq.met < 0.1 && (tg == ${q('frame')} || tg == ${q('iron')} || tg == ${q('cast')} || tg == ${q('paint')} || tg == ${q('red')})) {
    let ek = select(1.0, 0.4, tender && tg == ${q('frame')});
    hq.alb *= 1.0 + 0.7 * ew * ek; hqLy.z = hqDCut(d.y, 0.3) * ew * 0.8 * ek;
  }
  if (tender) {
    // the long side sill would flare at grazing angles
    if (tg == ${q('frame')}) { hq.panel = 1.0; hq.sp *= 0.6; hq.gain *= 0.7; hq.r = max(hq.r, 0.5); }
  }
}

fn hqTruck(i: VO, mid: u32, sub: u32, tg: u32) {
  if (mid == 4u) {
    let rad = length(i.lp.xy); let lip = select(0.8, 1.0 - smoothstep(0.015, 0.03, 0.42 - rad), sub == 1u);
    hqSteel(0.3, 1.0); hq.gain = 0.8; hq.alb = vec3f(0.09); hqLy.x = lip; ${cv(0, `vec3f(0.028, 0.026, 0.025)`, `0.6`, `0.6`, `(1.0 - lip) * 0.35`)} return;
  }
  if (mid == 2u) { hqPaint(vec3f(0.018, 0.019, 0.021) * (1.0 + i.lp.w), 0.3, 1.1); hq.sun = 0.3; hq.sp = 0.8; return; }
  if (mid == 3u) { hqSteel(0.35, 0.6); return; }
  if (mid == 11u) { hqPaint(vec3f(0.022), 0.45, 0.9); return; }
  var a = 0.024; var r = 0.4;
  if (tg == ${k('spring')}) { a = 0.034; }
  if (tg == ${k('box')}) { a = 0.03; r = 0.28; }
  hqPaint(vec3f(1.05, 1.0, 0.95) * a * ${U('iron')}, r, 0.9); hq.dsun = 0.7;
  hq.alb *= 1.0 + 0.8 * i.lp.w;
  let d = hqDt;
  if (sub == 1u) { ${cv(0, `hqRUST * 0.6`, `0.7`, `0.4`, `0.5`)} }
  if (sub == 2u || tg == ${k('box')}) { hqLy.y = 0.5 + 0.5 * hqDCut(d.z, 0.4); }
  ${cv(1, 'hqDUST * 0.6', '0.8', '0.4', '0.25 * (1.0 - smoothstep(0.3, 0.8, i.vp.y))')}
}

fn hqSurf(i: VO, mid: u32, sub: u32, tg: u32, bi: u32, tender: bool, qn: vec3f) {
  gm = hm(qn); hqInit(); hq.ao = mix(1.0, i.col.a, ${U('ao')});
  hqC0 = vec4f(0.0); hqC1 = hqC0; hqC2 = hqC0; hqLy = hqC0; hqWorked = false; hqWk2 = vec4f(0.0); hqB3 = vec3f(0.0); hqSec = 9.0; hqSecH = 0.05; hqEdge = 0.0;
  let cut = hqCut3(hqA);
  switch hqK {
    case 1u: { hqMotion(i, sub, tg, bi, qn, cut); }
    case 2u: { hqFixed(i, mid, sub, tg, bi, qn, cut); }
    case 5u: { hqBrass(i, sub, tg, bi, qn); }
    case 6u: { hqCopper(i, bi, qn); }
    case 7u: { hqBand(i, qn); }
    case 8u: {
      if (tg == ${k('lining')}) { hqPaint(vec3f(0.02), 0.3, 1.0); hqLy.w = 0.9; }
      else if (i.vp.y > 3.5) {
        // the number boards beside the headlamp stay pale and legible
        hqPaint(vec3f(0.62, 0.5, 0.3), 0.4, 0.6); hq.fill = ${U('board')} * mix(2.4, 1.5, hqFar); hq.lift = 1.6;
      }
      else { hqMetal(hqBRASS, 0.25, ${NF('brass', 'brassF')} * 1.3); hq.alb = vec3f(0.5, 0.34, 0.12) * ${U('gold')}; hq.met = 0.5; hq.fill = 1.6; hq.lift = 1.6; hq.haze = 0.5; }
    }
    case 9u: { hqRedPaint(i, sub, cut); }
    case 10u: {
      hqPaint(hqRED * 0.9 * ${U('red')}, 0.35, 1.0);
      ${cv(0, 'vec3f(0.12, 0.08, 0.05)', '0.7', '0.4', 'hqDCut(hqDt.y, 0.45) * (0.3 + 0.7 * i.lp.w)')}
    }
    case 11u: { hqSmoke(i, tg, cut); }
    case 20u: { hqPart(i, tg, tender, qn, cut); }
    default: { hqTruck(i, mid, sub, tg); }
  }
  if (hqWorked) { hqWork(); } else { hqLayers(); }
  if (hqK == 20u && tg != ${q('coal')} && tg != ${q('bed')} && !(tg <= ${q('deck')} && tg != ${q('bead')})) {
    if (!tender) { hq.lift = max(hq.lift, 1.4); } else { hq.dsun = 0.7; }
  }
  hqBend(hqB3);
  // seen from far off, brass and red trim hold their colour
  if (hqFar2 > 0.0 && !tender) {
    if (hqK == 5u || hqK == 7u || hqK == 8u || tg == ${q('brass')} || tg == ${q('gold')}) { hq.alb *= 1.0 + ${U('farB')} * hqFar2; hq.gain *= 1.0 + 0.5 * ${U('farB')} * hqFar2; }
    if (hqK == 9u || hqK == 10u || tg == ${q('red')}) { hq.alb *= 1.0 + ${U('farR')} * hqFar2; hq.fill *= 1.0 + 0.3 * hqFar2; }
  }
  gm.r = hq.r;
}

// ---------------------------------------------------------------- parts left to the earlier code
// Drivers close up: sand-cast skin, crisp chips on raised edges, brown brake dust swept round the rim,
// oil flung from the crank pin, and a sharply turned tyre. Fades back to the earlier finish with distance.
fn hqWheel(i: VO, mid: u32, sub: u32, tg: u32, qn: vec3f, cut: vec3f) {
  let p = i.lp.xyz; let nr = (1.0 - hqFar) * ${U('wheel')};
  let mir = p.z < 0.0; let w = select(p.xy, p.yx, mir);
  let rad = length(p.xy); let dir = vec3f(p.xy / max(rad, 1e-3), 0.0);
  let out_ = qn.z * sign(p.z); let fr = smoothstep(0.3, 0.85, out_);
  let fine = (hqDt.x - 0.5) * 2.0; let comb = hqDt.z;
  var g3 = vec3f(select(vec2f(hqG.x, -hqG.y), vec2f(-hqG.y, hqG.x), mir), 0.0);
  if (mid == 4u) {
    if (sub == 1u) {
      let t = (${f(L.R)} - rad) / 0.09; let aa = clamp(hqPx / 0.09, 0.02, 0.3);
      let lip = 1.0 - smoothstep(${U('lip')} - aa, ${U('lip')} + aa, t + fine * 0.06 + (hqA.z - 0.3) * 0.12);
      let groove = 1.0 - smoothstep(0.03, 0.03 + aa * 1.5, abs(t - 0.62));
      let joint = smoothstep(0.9 - aa, 0.97, t);
      let oil = saturate(hqA.y) * 0.8; let dust = saturate(hqA.z * (0.6 + 0.8 * comb)) * smoothstep(0.2, 0.7, t);
      let face = step(0.3, out_);
      gm.f0 = mix(gm.f0, hqSTEEL * mix(0.75, 1.15, lip), nr);
      gm.r = mix(gm.r, mix(0.3 + 0.08 * fine, 0.14, lip), nr);
      gm.gain = mix(gm.gain, mix(${U('tyreF')}, ${U('tyreL')}, lip) * (1.0 + 0.6 * fine) * (1.0 - 0.6 * oil), nr * mix(${U('tyreK')}, 1.0, lip));
      gm.aniso = mix(gm.aniso, 0.7, nr);
      let cov = saturate(max(max((1.0 - lip) * (0.35 + 0.5 * dust), groove * 0.9), max(joint, oil))) ;
      let cc = mix(mix(vec3f(0.02, 0.019, 0.018) * (1.0 + 0.5 * fine), hqBRAKE * 0.8, dust), vec3f(0.006), max(max(groove, joint), oil));
      let tk = nr * mix(${U('tyreK')}, 1.0, lip);
      gm.cov = mix(gm.cov, mix(0.9, cov, face), tk); gm.calb = mix(gm.calb, cc, tk); gm.cr = mix(gm.cr, mix(0.6, 0.2, oil), nr);
      gm.fill = mix(gm.fill, 1.0, nr);
      gm.n = normalize(mix(gm.n, normalize(qn + dir * ((0.5 - saturate(t / ${U('lip')})) * 0.9 * lip - 0.15 * (t - 0.5)) * face), nr));
    } else {
      gm.gain *= 1.0 + 0.4 * fine * nr; gm.r += 0.05 * fine * nr;
    }
    return;
  }
  let weight = tg == ${k('weight')} || tg >= ${k('bev')};
  let seen = 0.35 + 0.65 * fr;
  // the earlier paint keeps its fine variation, drawn in toward an even value so that broad patches quiet down
  let even = vec3f(0.92, 1.0, 1.1) * ${U('wAlb')} * select(1.0, ${U('wWt')}, weight);
  let keepv = ${U('wKeep')};
  let wd = ${U('wDet')};
  var alb = mix(even, gm.alb, keepv) * (1.0 + wd * (0.7 * (comb - 0.5) + 0.35 * fine) + select(0.5, 0.2, weight) * i.lp.w);
  var coat = mix(${U('wCoat')}, gm.coat, keepv) * (1.0 + wd * 0.6 * (comb - 0.5)); var cr = mix(0.3, gm.coatR, keepv) + 0.16 * wd * (comb - 0.5); var gain = mix(${U('wGain')}, gm.gain, keepv) * (1.0 + wd * (0.5 * fine + 0.6 * (comb - 0.5)));
  if (tg == ${k('bev')}) { alb *= 1.3; coat = max(coat, 0.8); cr = 0.24; gain *= 1.3; }
  let dust = saturate(hqA.z * ${U('wDust')} * (0.6 + 0.8 * comb)) * seen;
  let oil = saturate(max(cut.y, hqA.y * 0.8) * ${U('wOil')}) * seen;
  let chip = cut.x * ${U('wChip')} * fr;
  let dcol = hqBRAKE * ${U('wDustC')} * (0.75 + 0.5 * comb + 0.25 * fine);
  let c0 = gm.cov * mix(keepv, 1.0, 0.5);
  var cov = c0 + dust * (1.0 - c0); var calb = mix(gm.calb, dcol, dust / max(cov, 1e-3)); var ccr = mix(gm.cr, 0.85, dust);
  cov *= 1.0 - oil;
  coat *= 1.0 - 0.8 * dust; gain *= 1.0 - 0.4 * dust;
  alb *= 1.0 - 0.75 * oil; coat = mix(coat, 1.0, oil); cr = mix(cr, 0.12, oil); gain = mix(gain, gain * ${U('wOilG')}, oil);
  // chipped paint shows worn steel
  calb = mix(calb, vec3f(0.08, 0.08, 0.082), chip); ccr = mix(ccr, 0.35, chip); cov = max(cov, chip); coat = mix(coat, 1.0, chip); cr = mix(cr, 0.2, chip);
  gm.alb = mix(gm.alb, alb, nr); gm.cov = mix(gm.cov, cov, nr); gm.calb = mix(gm.calb, calb, nr); gm.cr = mix(gm.cr, ccr, nr);
  gm.coat = mix(gm.coat, saturate(coat), nr); gm.coatR = mix(gm.coatR, cr, nr); gm.gain = mix(gm.gain, gain, nr);
  gm.fill = mix(gm.fill, mix(${U('wFill')}, gm.fill, keepv) * (1.0 - 0.45 * oil), nr); gm.sun = mix(gm.sun, gm.sun * ${U('wSun')} * (1.0 + oil), nr);
  gm.ao *= mix(1.0, hqO, fr * nr * 0.7);
  // a gentle crown across the counterweight so that its face turns through the light
  if (tg == ${k('weight')}) { g3 -= dir * clamp((rad - 0.47) / 0.16, -1.0, 1.0) * 0.18; }
  g3 *= ${U('wBump')} * fr * (1.0 - 0.6 * oil);
  gm.n = normalize(gm.n - g3 * nr);
}

fn hqKeep(i: VO, mid: u32, sub: u32, tg: u32, bi: u32, tender: bool, qn: vec3f) {
  hqFormK = 1.0;
  if (${U('on')} < 0.5 || tender) { return; }
  let vp = i.vp; let st = -vp.x; let side = select(-1.0, 1.0, vp.z >= 0.0);
  let cut = hqCut3(hqA);
  var mk = vec3f(0.0);
  if (mid == 0u && bi == 0u && i.mat.w < ${SEED}u) {
    // a deep green cast in the black, and a fuller satin sheen
    let tint = mix(vec3f(1.0), vec3f(0.7, 1.25, 0.9), ${U('green')} * ${U('kTint')});
    let clad = (tg == ${k('lag')} || tg == ${k('seam')}) && vp.y < 1.7 && st < 5.0;
    let kk = select(mix(${U('jNear')}, 1.0, hqFar), hqFar, clad);
    gm.alb *= mix(vec3f(1.0), tint * ${U('jack')}, kk); gm.gain *= mix(1.0, ${U('kGloss')}, kk);
    if (tg == ${k('shell')} || tg == 92u) {
      mk = cut;
      // close up, faint runs of road film dull the jacket in places
      let jw = (1.0 - hqFar) * ${U('jWear')};
      if (jw > 0.0) {
        let run = smoothstep(0.3, 0.7, hqDt.y) * jw; let film = smoothstep(0.6, 0.75, hqDt.z) * jw;
        gm.coat *= 1.0 - 0.45 * run - 0.2 * film; gm.coatR += 0.08 * run + 0.04 * film; gm.gain *= 1.0 - 0.25 * run;
        mk.z = max(mk.z, run * 0.35);
      }
    }
    else if (clad) {
      let chest = vp.y > ${f(L.R + 0.36)};
      let a = hqL2.y;
      // close up the earlier finish stays whole, a shade darker and duller
      let nr = 1.0 - hqFar;
      gm.alb *= 1.0 - 0.2 * nr; gm.gain *= 1.0 - ${U('cDull')} * nr; gm.coatR += 0.07 * nr; gm.sun *= 1.0 - 0.4 * nr;
      // the baked marks of the earlier finish, heavier, and a few more runs
      if (nr > 0.0) {
        let cg = ${U('cGrime')} * nr;
        let v = a * select(${f(CYL.r)}, ${f(CHEST.r)}, chest);
        let dep = saturate(hA.x * 1.3) * (1.0 - hA.y);
        gm.cov = saturate(gm.cov + dep * 0.5 * cg);
        let gw = clamp(hqPx * 8.0, 0.03, 0.12);
        let run = max(hqDCut(hqDt.z, 0.45), smoothstep(0.14 - gw, 0.14 + gw, hqDt2.z) * smoothstep(-0.1, 0.4, v) * 0.6) * (1.0 - hA.y);
        hlCover(vec3f(0.05, 0.045, 0.039) * ${U('cCol')}, 0.85, run * 0.6 * cg);
        gm.coat *= 1.0 - 0.8 * saturate(run * cg);
        let o = max(hA.y, cut.y * 0.8) * saturate(cg);
        gm.alb *= 1.0 - 0.6 * o; gm.calb *= 1.0 - 0.7 * o; gm.gain *= 1.0 - ${U('cOil')} * o; gm.coat *= 1.0 - ${U('cOil')} * o;
        hqBend((vec3f(hG.x, 0, 0) + vec3f(0, -cos(a), -sin(a) * side) * hG.y) * 0.5 * nr);
      }
      mk = cut * hqFar;
    }
    let any_ = max(hqLtr.x, hqLtr.y);
    if (any_ > 0.0) {
      hlCover(mix(vec3f(0.12, 0.02, 0.012), vec3f(0.55, 0.36, 0.12) * ${U('gold')}, hqLtr.x / max(any_, 1e-3)), 0.5, any_);
      gm.coat *= 1.0 - any_; gm.fill = mix(gm.fill, 1.6 + 0.4 * hqFar2, any_);
    }
  } else if (mid == 1u && sub != 5u) {
    // rivet heads stand a little proud of the sooty barrel
    if (tg == ${k('stay')}) { gm.alb *= 1.3; gm.gain *= 1.3; }
  } else if (bi >= 1u && bi <= 4u && (mid == 2u || mid == 4u)) {
    if (hqFar < 1.0) { hqWheel(i, mid, sub, tg, qn, cut); }
    hqFormK = ${U('wForm')};
  } else if (mid == 2u && tg == ${k('cover')} && bi == 0u && st > 3.2 && st < 4.65) {
    // cylinder covers: close up the earlier rubbed graphite with its turning marks, a shade darker; farther off a fuller sheen
    let nr = 1.0 - hqFar; let fk = hqFar * ${U('cover')};
    gm.alb = gm.alb * (1.0 - 0.15 * nr) + vec3f(0.012, 0.0125, 0.013) * fk;
    gm.gain *= mix(${U('coverN')}, 1.3 * ${U('cover')}, hqFar); gm.coat = mix(gm.coat * 0.8, max(gm.coat, 0.7), hqFar); gm.coatR = mix(max(gm.coatR, 0.3), 0.28, hqFar);
    gm.fill *= 1.0 + 0.4 * fk;
  } else if ((mid == 2u || mid == 17u) && gm.met < 0.5) {
    // value separation between kinds of ironwork
    var s = 1.0; var fk = 1.0;
    switch tg {
      case ${k('frame')}: { s = 0.7; fk = 0.6; } case ${k('cool')}: { s = 0.85; fk = 1.3; } case ${k('spring')}: { s = 1.5; fk = 1.3; } case ${k('hanger')}: { s = 1.3; fk = 1.2; } case ${k('shoe')}: { s = 1.4; }
      case ${k('nut')}, ${k('clamp')}: { s = 1.5; fk = 1.3; } case ${k('pump')}: { s = 1.2; fk = 1.3; } case ${k('pilot')}: { s = 1.2; } case ${k('step')}: { s = 1.2; }
      case ${k('box')}: { fk = 1.2; }
      default: {}
    }
    let hs = fract(f32(i.mat.w) * 0.618 + f32(tg) * 0.37);
    s = mix(1.0, s * (0.85 + 0.3 * hs), ${U('kSep')});
    gm.alb *= s; gm.gain *= mix(1.0, s, 0.6);
    let low_ = 1.0 - smoothstep(${f(L.runY - 0.1)}, ${f(L.runY + 0.1)}, vp.y);
    let nr = (1.0 - hqFar) * (1.0 - smoothstep(${f(L.runY + 0.6)}, ${f(L.runY + 0.8)}, vp.y)) * ${U('kNear')};
    if (nr > 0.0) {
      // under the running board each kind of member takes its own value, with fine combed dust and thin oil runs
      let comb = hqDt.z; let fine = (hqDt.x - 0.5) * 2.0; fk = mix(1.0, fk, low_);
      let rec = 1.0 - smoothstep(0.3, 0.8, i.col.a);
      let low = 1.0 - smoothstep(0.4, 1.6, vp.y);
      let dust = smoothstep(0.55, 0.95, comb * 0.8 + 0.45 * rec + 0.25 * low - 0.05) * nr;
      let oil = saturate(hqDt.y * 1.2) * nr * smoothstep(0.6, 0.8, abs(vp.z)) * (1.0 - smoothstep(0.5, 0.8, abs(qn.y)));
      gm.alb *= mix(1.0, fk * (0.8 + 0.4 * hs) * (1.0 + 0.3 * fine + 0.5 * (comb - 0.5)) * (1.0 - 0.6 * oil), nr);
      gm.calb = mix(gm.calb, hqBRAKE * 0.4, dust * 0.6); gm.cov = mix(gm.cov, max(gm.cov * 0.85, dust * 0.5), nr) * (1.0 - oil);
      gm.coat = mix(gm.coat, max(gm.coat * (1.0 - dust), oil * 0.8), nr); gm.coatR = mix(gm.coatR, 0.14, oil);
      gm.gain *= 1.0 + (0.4 * fine + 0.8 * (0.5 - comb) + 0.6 * i.lp.w) * nr;
      hqFormK = fk;
    }
  }
  mk *= ${U('kMark')};
  if (mk.x + mk.y + mk.z > 0.0) {
    let l = mk.x; let o = mk.y; let ch = mk.z;
    gm.alb *= 1.0 - 0.6 * o; gm.cov *= 1.0 - o; gm.coat = max(gm.coat, o); gm.coatR = mix(gm.coatR, 0.1, o); gm.gain *= 1.0 + 0.8 * o;
    let lw = saturate(l * 0.8); let cw = ch * 0.8 * (1.0 - o);
    hlCover(mix(vec3f(0.07, 0.066, 0.062), hqLIME * ${U('lime')}, lw / max(lw + cw, 1e-3)), mix(0.4, 0.88, lw / max(lw + cw, 1e-3)), max(lw, cw));
    gm.coat *= (1.0 - ch) * (1.0 - l); gm.gain *= 1.0 - 0.8 * l; gm.sun *= 1.0 - 0.8 * l;
  }
}

// ---------------------------------------------------------------- light
fn hqLight(i: VO, Rv: Bn, vn: vec3f, F: Field, E: RlEnv, vis: f32, tender: bool) {
  hqF = F; hqTend = tender; hqSunV = E.sun; hqVis = vis;
  hqRot = mat3x3f(vec3f(Rv.m0.x, Rv.m1.x, Rv.m2.x), vec3f(Rv.m0.y, Rv.m1.y, Rv.m2.y), vec3f(Rv.m0.z, Rv.m1.z, Rv.m2.z));
  let vp = i.vp; let st = -vp.x; let az = abs(vp.z); let side = select(-1.0, 1.0, vp.z >= 0.0);
  var o = 1.0; var od = vec3f(0.0, 0.0, side); var zone = 1.0;
  hqZone = 0.0;
  if (tender) {
    let under = 1.0 - smoothstep(1.15, 1.35, vp.y);
    o = mix(1.0, mix(0.35, 1.0, smoothstep(0.5, 1.4, az)), under);
    let e = max(smoothstep(8.6, 9.1, st), 1.0 - smoothstep(0.3, 0.7, st));
    od = normalize(mix(od, vec3f(select(1.0, -1.0, st > 4.0), 0.0, 0.0), e * (1.0 - smoothstep(1.2, 1.5, az))) + vec3f(0, 0.001, 0));
    if (st < 0.7) { o *= 0.7; }
  } else {
    let nose = 1.0 - smoothstep(${f(L.sbFront - 0.3)}, ${f(L.sbFront + 0.9)}, st);
    let below = 1.0 - smoothstep(${f(L.runY - 0.25)}, ${f(L.runY + 0.05)}, vp.y);
    let under = below * (1.0 - nose);
    let outer = smoothstep(0.55, 1.3, az);
    o = mix(1.0, mix(0.3, 1.0, outer), under);
    // tucked in under the running board
    o *= 1.0 - ${NF('tuck', 'tuckF')} * under * smoothstep(1.5, 2.15, vp.y) * (1.0 - smoothstep(1.3, 1.5, az));
    let tail = smoothstep(14.2, 14.6, st);
    od = normalize(mix(mix(od, vec3f(1, 0, 0), nose * (1.0 - 0.6 * smoothstep(1.0, 1.5, az))), vec3f(-1, 0, 0), tail) + vec3f(0, 0.001, 0));
    o *= mix(1.0, 0.6, tail);
    zone = mix(1.0, ${U('gLift')}, max(under, nose) * hqFar);
    hqZone = below * (1.0 - 0.6 * tail) * mix(0.25, 1.0, smoothstep(0.45, 1.0, az));
  }
  // faces turned in toward the body see less
  o *= mix(0.55, 1.0, smoothstep(-0.6, 0.3, dot(vn, od) + max(vn.y, 0.0) * 0.8));
  hqOpen = o;
  let ow = hqRot * od;
  let l = Li.l; let lh = normalize(vec3f(l.x, 0.0, l.z) + vec3f(1e-4, 0, 0));
  // the brightest open sky for this side lies above and outward, leaning a little toward the sun
  hqKey = normalize(ow * 0.75 + vec3f(0, 0.85, 0) + lh * 0.35);
  hqBd = normalize(ow * 0.8 - vec3f(0, 0.6, 0));
  let away = 1.0 - smoothstep(-0.1, 0.5, dot(ow, l));
  hqLift = mix(${U('liftN')}, ${U('liftF')}, hqFar) * mix(0.6, 1.0, away) * zone;
  hqSkyC = hNeutral(max(Li.up, Li.avg), 0.7) * ${U('sky')};
  // sunlit ballast and verge around the engine; the shaded side still sees lit ground beyond its shadow
  let lit = mix(0.55, 1.0, smoothstep(-0.6, 0.4, dot(ow, lh)));
  let reach = 1.0 / (1.0 + 0.2 * max(vp.y, 0.0) + 0.04 * vp.y * vp.y);
  hqBncC = rlSunE() * vec3f(0.26, 0.19, 0.12) * (max(l.y, 0.15) * 1.6) * mix(0.35, 1.0, E.sun) * lit * reach * ${U('bounce')};
}
fn hqAdd(n: vec3f) -> vec3f {
  let s = saturate(dot(n, hqKey) * 0.65 + 0.35);
  let b = saturate(dot(n, hqBd) * 0.6 + 0.4);
  return (hqSkyC * s * s * 1.6 + hqBncC * b * b * 1.5) * hqOpen;
}
// Form under the running board: cool sky on faces turned up, warm light off the ballast on faces turned down.
fn hqForm(n: vec3f) -> vec3f {
  let s = saturate(dot(n, hqKey) * mix(0.9, 0.8, hqFar) + mix(${U('formW')}, 0.2, hqFar));
  let b = saturate(dot(n, hqBd) * 0.8 + 0.1);
  let sky = hNeutral(max(Li.up, Li.avg), 0.4) * vec3f(0.78, 0.95, 1.25);
  let gnd = hNeutral(rlSunE(), 0.5) * vec3f(1.0, 0.68, 0.42) * 0.06 * mix(0.5, 1.0, hqSunV);
  return (sky * s * s * ${U('formS')} + gnd * b * b * ${U('formB')}) * hqZone * mix(${U('formN')}, ${U('formF')}, hqFar);
}
fn hqRim(n: vec3f, nv: f32) -> vec3f {
  let g = pow(1.0 - nv, 3.0);
  let back = normalize(vec3f(-Li.v.x, 0.4, -Li.v.z));
  let kk = saturate(dot(n, back) * 0.7 + 0.45);
  let wrapS = saturate((dot(n, Li.l) + 0.3) / 1.3) * hqSunV;
  return (hNeutral(Li.up, 0.8) * 0.22 * kk + rlSunE() * 0.02 * wrapS) * g * hqOpen * hqOpen * ${U('rim')};
}
fn hqOpenKept() {
  if (${U('on')} < 0.5) { return; }
  Li.amb += hqAdd(gm.n) * hqLift * ${U('keep')} * mix(0.4, 1.0, saturate(hqVis * 1.5));
  // recesses keep their depth
  Li.amb = Li.amb * mix(1.0, ${U('kFlat')}, hqZone * (1.0 - hqFar)) + hqForm(gm.n) * hqFormK * ${U('kForm')} * smoothstep(0.3, 0.95, gm.ao) / max(gm.fill, 0.5);
}
fn hqRimKept(c: vec3f, ng: vec3f) -> vec3f {
  if (${U('on')} < 0.5) { return c; }
  return c + hqRim(gm.n, saturate(dot(gm.n, Li.v))) * hqLift * ${U('keep')} * gm.ao * (1.0 - gm.met * 0.7);
}

// The one lookup of the surroundings for this pixel, shared by both shading paths.
fn hqProbe(p: vec3f) {
  var n = gm.n; let v = Li.v;
  let nv0 = dot(n, v); if (nv0 < 0.03) { n = normalize(n + v * (0.03 - nv0)); }
  var R = reflect(-v, n); let Rc = R;
  let own = hqK != 0u;
  let an = select(gm.aniso, hq.aniso * ${U('bend')}, own);
  if (an > 0.0) { let t = normalize(gm.tang - n * dot(n, gm.tang) + vec3f(1e-5, 2e-5, 3e-5)); let b = cross(n, t); let at = cross(cross(b, v), b); if (dot(at, at) > 1e-4) { R = reflect(-v, normalize(mix(n, normalize(at), an * 0.5))); } }
  var r0 = hlAA(gm.r, Li.kv); var need0 = gm.cov < 0.99 && (gm.met > 0.5 || (gm.coat < 0.05 && r0 < 0.75)); var need1 = gm.coat > 0.01;
  if (gm.met > 0.5) { r0 = hlAA(pow(gm.r, 1.3), Li.kv); }
  if (own) { r0 = hlAA(pow(clamp(hq.r, 0.05, 1.0), 1.2), Li.kv); need0 = true; need1 = false; }
  let r1 = hlAA(gm.coatR, Li.kv);
  // both are wanted only under a trace of coat or over bare metal; the stronger one decides
  let coat = need1 && (!need0 || (gm.met < 0.5 && gm.coat > 0.03) || gm.cov > 0.7);
  var e = vec3f(0.0);
  if (need0 || need1) { e = envSpec(p, select(R, Rc, coat), select(r0, r1, coat)); }
  hqE0 = e; hqE1 = e;
}

// Surroundings with the contrast a coarse probe loses: dark ground, a bright skyline, open sky.
fn hqEnv(R: vec3f, r: f32, pr: vec3f, lv: f32, e0: f32) -> vec3f {
  let w = 0.025 + r * r * 1.3;
  let e = R.y - e0;
  let up = smoothstep(-w, w, e);
  let lh = normalize(vec3f(Li.l.x, 0.0, Li.l.z) + vec3f(1e-4, 0, 0));
  let rh = normalize(vec3f(R.x, 0.0, R.z) + vec3f(1e-4, 0, 0));
  let az = dot(rh, lh);
  let band = exp(-max(e, 0.0) / (0.16 + w));
  let sky = ${U('skyE')} + (${U('hor')} - ${U('skyE')}) * band;
  let gnd = ${U('gnd')} * (0.6 + 0.8 * smoothstep(-0.6, 0.0, e));
  let warm = saturate(az * 0.5 + 0.5);
  let sc = mix(vec3f(0.86, 0.97, 1.18), vec3f(1.12, 1.0, 0.86), warm * warm * band) * sky * (0.85 + 0.3 * warm);
  let gc = vec3f(1.15, 0.98, 0.82) * gnd;
  let pl = hLum(pr);
  let det = clamp(pl / max(lv, 1e-4), 0.3, 3.0);
  let shaped = mix(gc, sc, up) * lv * mix(1.0, 0.5 + 0.5 * det, ${U('probe')});
  return hNeutral(mix(pr, shaped, hq.shape), hq.chroma);
}

fn hqShade(p: vec3f, gn: vec3f) -> vec3f {
  var n = gm.n; let v = Li.v; let l = Li.l;
  let nv0 = dot(n, v); if (nv0 < 0.03) { n = normalize(n + v * (0.03 - nv0)); }
  let nv = max(dot(n, v), 1e-3); let nl = max(dot(n, l), 0.0);
  let sv = hqSv * smoothstep(-0.1, 0.15, dot(gn, l)) * mix(0.6, 1.0, smoothstep(0.05, 0.5, hqVis));
  let E = rlSunE() * mix(${U('dSun')}, ${U('sunF')}, hqFar);
  // ambient: the field through the baked visibility, floored by openness, plus the shaping light
  let vis = max(saturate(hqVis * 1.2 * ${U('vis')}), hqOpen * 0.55);
  let ao = hq.ao;
  let bn_ = normalize(mix(n, Li.bent, 0.5));
  let amb = fieldE(hqF, bn_) * vis * ${U('amb')} * mix(${U('nearAmb')}, ${U('farAmb')}, hqFar) * select(1.0, ${U('tAmb')}, hqTend);
  let form = hqForm(n) * ${U('oForm')};
  let A = (amb + hqAdd(n) * hqLift * hq.lift * ${U('keyK')} + form) * ao * hq.fill;
  var D = E * nl * sv * hq.dsun;
  let dif = hq.alb * (A + D);

  var R = reflect(-v, n);
  let t = normalize(gm.tang - n * dot(n, gm.tang) + vec3f(1e-5, 2e-5, 3e-5));
  let bt = cross(n, t);
  if (hq.aniso > 0.0) { let at = cross(cross(bt, v), bt); if (dot(at, at) > 1e-4) { R = reflect(-v, normalize(mix(n, normalize(at), hq.aniso * ${U('bend')} * 0.5))); } }
  let r = hlAA(clamp(hq.r, 0.05, 1.0), Li.kv);
  let rc = hlAA(pow(clamp(hq.r, 0.05, 1.0), 1.2), Li.kv);
  let lv = max(hLum(Li.avg), 1e-3);
  let pr = ${oneEnv ? 'hqE0' : 'envSpec(p, R, rc)'} * Li.eg;
  var occ = mix(0.3, 1.0, hlCone(R, Li.bent, max(vis, 0.5) * ao, rc)) * mix(1.0, mix(0.35, 1.0, Li.selfk), ${U('selfk')});
  occ *= mix(0.5, 1.0, hqOpen) * mix(0.4, 1.0, ao);
  let oc = Li.avg * vec3f(0.06, 0.055, 0.05);
  // on crowned bars the skyline is held near the middle of the section, so each bar shows its own sweep
  let e0 = mix(${U('hz')}, reflect(-v, gn).y - ${U('lockO')}, hq.lock * (1.0 - smoothstep(0.3, 0.7, abs(gn.y))));
  let env = mix(oc, hqEnv(R, rc, pr, lv, e0), occ);
  let henv = hNeutral(mix(Li.avg * 0.6, Li.up, saturate(R.y * 0.6 + 0.5)), hq.chroma) * mix(0.4, 1.0, occ);
  var spc = mix(env, henv, saturate(hq.haze)) * hq.gain * (1.0 + 0.5 * hqLift * (hq.lift - 0.4) * hqOpen);
  // Lengthwise sheen of a worked bar: the lobe of a source above the bar, stretched without limit along the bar
  // and narrow across it. Across the crowned section it sits where the half vector falls, and drifts with the view.
  var sheen = vec3f(0.0);
  if (hq.streak + hqEdge > 0.0) {
    let ld = normalize(hqKey + v * ${U('stV')});
    let h = normalize(ld + v);
    let hp = normalize(h - t * dot(h, t) + 1e-5);
    var up = bt; if (up.y < 0.0) { up = -up; }
    let along = dot(h, t);
    let fall = exp(-along * along * ${U('stL')});
    var lobe = 0.0;
    if (hqSec > 5.0) { let a = dot(hp, up) - dot(n, up); lobe = exp(-a * a / 0.03); }
    else {
      // one crisp lobe per bar, never narrower than a pixel and a half
      let at = clamp(${U('stO')} + dot(hp, up) * 0.6, -0.3, 0.6);
      let wd = max(${U('stW')}, 0.9 * exp2(hL) / hqSecH);
      let a = (hqSec - at) / wd;
      lobe = (exp(-a * a) + 0.08 * exp(-a * a * 0.1)) * sqrt(${U('stW')} / wd);
    }
    let src = hNeutral(max(Li.up, Li.avg), 0.5) * vec3f(0.92, 0.98, 1.08) + hNeutral(rlSunE(), 0.5) * 0.03 * sv;
    sheen = src * (lobe * hq.streak + hqEdge * (0.5 + 0.5 * saturate(dot(n, hp)))) * fall * ${NF('stN', 'stF')} * mix(0.6, 1.0, hqOpen) * ao;
  }
  let hz = saturate(1.0 + 1.3 * dot(R, gn));

  let hv = normalize(v + l); let fr5 = pow(saturate(1.0 - max(dot(v, hv), 0.0)), 5.0);
  var dl = 0.0;
  if (sv > 0.0 && nl > 0.0) {
    let rs = max(rc, 0.14);
    let a = max(rs * rs, 0.015);
    // one lobe for both: drawn out along the bar where it is worked lengthwise
    let st_ = hq.aniso * ${U('stA')};
    dl = matAniso(n, t, v, l, min(a * (1.0 + 3.0 * st_), 1.0), max(a * (1.0 - 0.4 * hq.aniso), 0.01));
    let nh = max(dot(n, hv), 0.0); let tn = (1.0 - nh * nh) / max(nh * nh, 1e-4);
    dl = mix(min(dl, 40.0) * hTail(tn, rc), hlGGX(n, v, l, min(r * 1.5 + 0.1, 0.9)) * 0.35, saturate(hq.haze) * 0.6);
    // a whole flat panel at the mirror angle would flare: hold it by its geometric normal
    if (hq.panel > 0.0) {
      let gq = (0.04 + 0.96 * fr5) * hlGGX(gn, v, l, 0.3) * hLum(E) * hq.sun / ${U('glare')};
      dl /= mix(1.0, sqrt(1.0 + gq * gq), hq.panel);
    }
    dl *= hq.sun * sv;
  }
  var c = vec3f(0.0);
  let m = saturate(hq.met);
  if (m < 0.99) {
    let Fd = min(hF(vec3f(0.04), r, nv) * hq.sp * mix(1.0, 0.4, smoothstep(0.4, 0.9, r)), vec3f(mix(0.5, ${U('tFmax')}, hq.panel)));
    var s = Fd * spc * hz * hz + (0.04 + 0.96 * fr5) * min(hq.sp, 1.2) * dl * E;
    let sl = max(hLum(s), 1e-5); let K = ${U('pCap')} * max(hq.cap, 0.6) / 0.6;
    s *= K / sqrt(K * K + sl * sl);
    c = (dif * (1.0 - Fd) + s) * (1.0 - m);
  }
  if (m > 0.01) {
    let Fm = hF(hq.f0, r, nv); let ms = 1.0 + hq.f0 * (1.0 / max(1.0 - 0.6 * r * r, 0.4) - 1.0);
    var s = Fm * ms * (spc * hz * hz + form * mix(${U('mForm')}, 0.5, hqFar)) + (hq.f0 + (1.0 - hq.f0) * fr5) * dl * hNeutral(E, 0.6) * mix(0.5, 1.0, ao);
    s += (hq.alb * (A + D * 0.4)) * 0.6;
    let sl = max(hLum(s), 1e-5); let K = max(hq.cap, 0.05);
    c += (s * (K / sqrt(K * K + sl * sl)) + Fm * sheen) * m;
  }
  c += hq.body * (A + D * 0.4);
  c += hqRim(n, nv) * hq.rim * hqLift * hq.lift * ao * mix(1.0, 0.5, r) * (1.0 - 0.6 * m);
${
  dev
    ? `  if (${U('dbg')} > 0.5) {
    let dg = i32(${U('dbg')});
    switch dg { case 1: { c = hqA * 0.3; } case 2: { c = vec3f(hqOpen, vis, ao) * 0.3; } case 3: { c = amb * 0.5; } case 4: { c = Li.avg * 0.5; } case 5: { c = vec3f(f32(hqK % 3u), f32((hqK / 3u) % 3u), f32((hqK / 9u) % 3u)) * 0.15; } case 6: { c = vec3f(hqG, hqO) * 0.3; } case 7: { c = vec3f(sv) * 0.3; } case 9: { c = sheen; } default: { c = vec3f(hqFar, Li.selfk, hqSunV) * 0.3; } }
  }
`
    : ''
}  return clamp(c, vec3f(0.0), vec3f(30.0));
}

// ---------------------------------------------------------------- lamps
// A lamp seen through its glass: the view ray runs on into a parabolic reflector behind the lens.
fn hqLamp(vp: vec3f, Rv: Bn, sub: u32, on: f32) -> vec3f {
  let head = sub == 0u;
  let v = rlXi(Rv, Li.v); let sg = select(-1.0, 1.0, vp.z >= 0.0);
  var ax = vec3f(1, 0, 0); var c = ${lampC}; var rad = ${f(LAMP.r)};
  let q = vec3f(vp.x, vp.y, abs(vp.z)); let vv = vec3f(v.x, v.y, v.z * sg);
  if (!head) {
    c = ${clsC};
    if (q.z - c.z > q.x - c.x) { ax = vec3f(0, 0, 1); }
    c += ax * ${f(CLASS.face)}; rad = ${f(CLASS.r)};
  }
  let rt = vec3f(-ax.z, 0.0, ax.x);
  let d = (q - c) / rad;
  let u = vec2f(dot(d, rt), d.y); let r = saturate(length(u));
  let facing = max(dot(vv, ax), 0.25);
  let par = -vec2f(dot(vv, rt), vv.y) / facing;
  let detail = 1.0 - smoothstep(0.012, 0.045, exp2(hL) / rad);
  // where the ray meets the bowl, deeper toward the middle
  let b = u + par * 0.5 * (1.0 - r * r);
  let br = length(b);
  let core = exp(-br * br * 6.0);
  let fb = u + par * 0.28;
  let bulb = 1.0 - smoothstep(0.1, 0.16, length(fb * vec2f(1.0, 0.8)));
  // the bowl mirrors the surroundings upside down: bright sky below a soft skyline, darker ground above
  let bowl = smoothstep(-0.2, 0.25, -b.y + 0.2 * b.x - 0.5 * b.x * b.x + 0.1);
  // spun turning of the reflector and two moulded steps in the glass
  let spin = 0.5 + 0.5 * sin(br * 50.0);
  let s2 = (vec2f(r) - vec2f(0.62, 0.8)) / 0.035; let steps = saturate(dot(exp(-s2 * s2), vec2f(1.0)));
  let base = select(vec3f(6.0, 3.2, 0.6), vec3f(9.0, 6.6, 3.8), head);
  // the earlier profile, with a hotter core and a deeper falloff toward the rim
  let hot = exp(-r * r * 6.0);
  let farp = select((1.0 - 0.6 * r) * 1.1 + 0.1, (0.1 + 1.5 * hot) * (1.0 - 0.65 * r), head);
  let shell = mix(0.04, 0.12, bowl) * (0.8 + 0.4 * spin) * (1.0 - 0.6 * steps) * (1.0 - 0.5 * r);
  let nearp = select((0.5 + 1.0 * core) * mix(0.7, 1.3, bowl) * (1.0 - 0.5 * r * r) + 0.6 * bulb, shell + 1.5 * exp(-br * br * 7.0) * (0.85 + 0.3 * spin) + 0.8 * bulb, head);
  var e = base * mix(farp, nearp, detail) * ${U('lamp')};
  e *= mix(vec3f(1.0), vec3f(1.05, 0.93, 0.78), smoothstep(0.3, 1.0, r));
  // the glass: sky and a small window of light on its dome
  let gn = normalize(ax + (rt * u.x + vec3f(0, u.y, 0)) * 0.7);
  let wn2 = rlXd(Rv, vec3f(gn.x, gn.y, gn.z * sg));
  let R = reflect(-Li.v, wn2);
  let fr = 0.04 + 0.96 * pow(1.0 - saturate(dot(wn2, Li.v)), 5.0);
  let glint = (1.0 - smoothstep(0.08, 0.16, length((u - vec2f(-0.38, 0.42)) * vec2f(1.0, 1.8)))) * detail;
  let glass = mix(Li.avg * 0.3, Li.up, smoothstep(-0.1, 0.3, R.y)) * min(fr, 0.3) * 1.5 * detail + Li.up * glint * 2.0;
  return e * on + glass + Li.amb * 0.05;
}
`;
}
