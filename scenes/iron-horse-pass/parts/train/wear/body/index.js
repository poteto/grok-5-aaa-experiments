//
import { readSections, decodeImage, texBinding } from '../../hero/kit.js';
import { LOCO as L } from '../../model/locoSpec.js';
import { TAG } from '../../model/locoWheel.js';
import { K, TANK } from '../../hero/locoMap.js';
import { AW, AH, CH, SLOPE, DSLOPE, DW } from './map.js';
import { warmTex, makeTex, fillTex } from './tex.js';
export const TUNE = {
  on: 1,
  wave: 0.85,
  gloss: 1.3,
  lime: 0.9,
  oil: 1.0,
  soot: 1.0,
  wear: 1.0,
  heat: 1.0,
  graph: 1.4,
  gSheen: 0.5,
  env: 1.0,
  cast: 0.2,
  chip: 1.0,
  arris: 1.0,
  dbg: 0,
  refl: 0.3,
  jGain: 0.85,
  jR: 2.0,
  tend: 0.75,
  far: 1.0,
  film: 0.7,
  iron: 1.0,
  fire: 1.5,
  micro: 1.0,
  land: 1.0,
  gR: 1.2,
  tWave: 1.1,
  sheet: 1.0,
  nearPx: 0.0085,
  rich: 1.3,
  tEnv: 0.6,
  cool: 1.0,
  deep: 0.85,
  sky: 1.1,
  door: 1.9,
  jSun: 0.75,
  farEnv: 0.9,
  gVar: 1.1,
  copper: 0.65,
  farK: 1.3,
  nearG: 1.1,
  farG: 0.85,
  farSun: 1.35,
  farR: 1.0,
  dustC: 1.1,
  chalk: 1.0,
  dome: 0.6,
  dust: 0.85,
  cakeK: 2.2,
  sootK: 1.0,
  farI: 1.0,
  cakeC: 2.3,
  farD: 1.1,
  gFar: 0.9,
  nearK: 1.2,
  sunV: 1.3,
  gainV: 0.5,
  rV: 0.4,
  wetG: 0.8,
  bandG: 1.6,
  farW: 0.85,
  cakeD: 0.92,
  cakeR: 0.15,
  cabG: 1.15,
  cabW: 1.4,
  cabR: 1.1,
  tR: 1.3,
  lean: 1.0,
  cabE: 0.9,
  tSun: 0.7,
  wood: 1.0,
  val: 0.85,
  valE: 1.2,
  valS: 0.85,
  limeC: 0.78,
  ceil: 0.3,
  coreK: 0.55,
  haloK: 0.15,
  tailK: 0.1,
  sunD: 1.0,
  jDeep: 0.5,
  jSky: 0.85,
  farSky: 1.0,
  tD: 0.8,
  tDust: 0.5,
  doorV: 1.6,
  doorS: 0.7,
  soft: 0.16,
  farSoft: 0.14,
  jEnvK: 0.6,
  jAlb: 0.0095,
  farVar: 1.1,
  gainD: 1.0,
  domeG: 0.65,
  jCool: 1.0,
  baseS: 0.12,
  lobeR: 0.6,
  cabD: 0.8,
  markC: 2.0,
  domeS: 0.5,
  scuffC: 1.0,
  albV: 0.3,
  sootA: 0.7,
  domeR: 1.6,
  fitG: 0.8,
  fitR: 1.4,
  patchK: 0.25,
  tAlb: 1.25,
  cabA: 1.2,
  cakeA: 0.2,
  bandN: 0.75,
  sootG: 0.85,
  sootC: 0.5,
  sootW: 0.8,
  jF0: 0.6,
  cakeF: 0.8,
  gM: 1.5,
  gL: 1.0,
  dM: 1.6,
  dN: 0.8,
  cabS: 0.5,
  cuT: 1.0,
  gSun: 0.6,
  glare: 0.14,
};
const TK = Object.keys(TUNE);
let live = false; //
const U = (k) => {
  const i = TK.indexOf(k);
  if (i < 0) throw new Error(k);
  return live ? `wbU[${i >> 2}].${'xyzw'[i & 3]}` : `(${(+TUNE[k]).toFixed(4)})`;
};
let ready = false;
async function images() {
  const S = await readSections('train-wear-body.bin');
  return S && Promise.all([0, 1, 2, 3, 4, 5].map((i) => decodeImage(S(i, Uint8Array))));
}
export async function load(ctx, dev) {
  ready = false;
  live = !!(ctx.param && +ctx.param('wblive', 0));
  warmTex(dev);
  const im = await images();
  if (!im) return null;
  const a = makeTex(dev, AW, AH, 3),
    d = makeTex(dev, DW, DW, 3);
  const fill = (im) => Promise.all([fillTex(dev, a, im.slice(0, 3)), fillTex(dev, d, im.slice(3))]);
  await fill(im);
  const ub = dev.createBuffer({ size: 512, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const set = (o) => {
    Object.assign(TUNE, o);
    dev.queue.writeBuffer(ub, 0, new Float32Array(TK.map((k) => TUNE[k])));
  };
  set({});
  if (ctx.train) {
    ctx.train.wearTune = set;
    ctx.train.wearReload = async () => fill(await images());
  }
  ready = true;
  return {
    bindings: [
      texBinding(30, a),
      texBinding(31, d),
      {
        layout: { binding: 32, visibility: 2, buffer: { type: 'uniform' } },
        entry: { binding: 32, resource: { buffer: ub } },
      },
    ],
    res: [a, d, ub],
  };
}
const f = (v) => (+v).toFixed(4);
const k = (n) => `${K[n] ?? TAG[n] ?? n}u`;
const chart = (n, c) =>
  `fn wb_${n}(q: vec2f) { let t = clamp((q - vec2f(${f(c.e[0])}, ${f(c.e[1])})) / vec2f(${f(c.e[2] - c.e[0])}, ${f(c.e[3] - c.e[1])}), vec2f(0.002), vec2f(0.998)); wbTap((vec2f(${f(c.r[0])}, ${f(c.r[1])}) + t * vec2f(${f(c.r[2])}, ${f(c.r[3])})) / vec2f(${f(AW)}, ${f(AH)}), ${f(Math.log2(c.r[2] / Math.abs(c.e[2] - c.e[0])))}); }`;
export const patch = {
  'e *= 0.22 + 1.18 * smoothstep(0.0, 0.42, Rc.y);':
    'if (wbK > 0.0) { e = wbEnv(e, p, Rc, cr); } else { e *= 0.22 + 1.18 * smoothstep(0.0, 0.42, Rc.y); }',
  'cs = Fs * (d1 + d2) * Li.E * sv * gm.coat * gm.sun; cs = cs / (1.0 + cs / 8.0);':
    'if (wbJ.x > 0.0) { cs = wbSun(Fs, hlGGX(n, v, l, wbLobe(cr)), cc * cc, d2) * Li.E * sv; } else { cs = Fs * (d1 + d2) * Li.E * sv * gm.coat * gm.sun; cs = cs / (1.0 + cs / 8.0); }',
};
export const src = () =>
  !ready
    ? ''
    : /* wgsl */ `
@group(1) @binding(30) var wbT: texture_2d_array<f32>;
@group(1) @binding(31) var wbD: texture_2d_array<f32>;
@group(1) @binding(32) var<uniform> wbU: array<vec4f, 32>;
var<private> wA: vec3f; var<private> wG: vec2f; var<private> wC: f32; var<private> wV: f32; var<private> wE: vec3f;
var<private> wbJ: vec3f; var<private> wbFlat: bool; var<private> wbK: f32; var<private> wbBare: f32; var<private> wbVp: vec3f; var<private> wbRot: mat3x3f;
fn wbTap(uv: vec2f, d: f32) {
let l = max(hL + d, 0.0);
wA = textureSampleLevel(wbT, smc, uv, 0, l).rgb; let b = textureSampleLevel(wbT, smc, uv, 1, l); wE = textureSampleLevel(wbT, smc, uv, 2, l).rgb;
let s = (b.xy - 0.502) * 2.0; wG = s * ${f(SLOPE)}; wC = b.z;
wV = ${U('lean')} * 0.0000006 * exp2(2.0 * min(l, 5.0)) * min(0.5 + 20.0 * dot(s, s), 6.0);
let rich = ${U('rich')};
wA = saturate(wA * vec3f(${U('lime')} * rich, ${U('oil')}, ${U('soot')} * rich)); wE.y = saturate(wE.y * ${U('wear')} * rich); wE.z *= ${U('heat')};
}
${Object.entries(CH)
  .map(([n, c]) => chart(n, c))
  .join('\n')}
fn wbDet(uv: vec2f, k: i32, sc: f32) -> vec4f { return textureSampleLevel(wbD, sm, uv * sc, k, max(hL + ${f(Math.log2(DW))} + log2(sc), 0.0)); }
var<private> wbTu: vec3f; var<private> wbTv: vec3f;
fn wbProj(p: vec3f, n: vec3f) -> vec2f {
let a = abs(n);
if (a.y > a.x && a.y > a.z) { wbTu = vec3f(1, 0, 0); wbTv = vec3f(0, 0, 1); return p.xz; }
if (a.x > a.z) { wbTu = vec3f(0, 0, 1); wbTv = vec3f(0, -1, 0); return vec2f(p.z, -p.y); }
wbTu = vec3f(1, 0, 0); wbTv = vec3f(0, -1, 0); return vec2f(p.x, -p.y);
}
fn wbBump(n: vec3f, g: vec3f) -> vec3f { return normalize(n - (g - n * dot(g, n))); }
fn wbCast(uv: vec2f, sc: f32, amt: f32) -> f32 {
let d = wbDet(uv, 0, sc); let s = (d.xy - 0.502) * 2.0;
gm.n = wbBump(gm.n, (wbTu * s.x + wbTv * s.y) * ${f(DSLOPE)} * amt * ${U('cast')});
wV += 0.0002 * (exp2(1.5 * clamp(hL + ${f(Math.log2(DW))} + log2(sc), 0.0, 5.0)) - 1.0) * amt * amt;
return d.z;
}
fn wbCut(x: f32, t: f32, px: f32) -> f32 { let w = clamp(px * 12.0, 0.04, 0.5); return smoothstep(t - w, t + w, x); }
fn wbRough(r: f32) -> f32 { let a = r * r; return sqrt(sqrt(min(a * a + 2.0 * wV, 1.0))); }
fn wbFrame(q: vec2f) -> vec4f {
if (q.x < 1000.0 || q.y < 1000.0) { return vec4f(0.0); }
let c = floor((q - 1024.0) / 32.0);
return vec4f(q - 1040.0 - 32.0 * c, 0.01 * exp2(c / 6.5));
}
const WB_LIME = vec3f(0.115, 0.114, 0.11);
const WB_FILM = vec3f(0.052, 0.051, 0.05);
const WB_DUST = vec3f(0.04, 0.044, 0.052);
const WB_CAKE = vec3f(0.021, 0.021, 0.022);
const WB_RUST = vec3f(0.04, 0.03, 0.025);
const WB_PRIMER = vec3f(0.045, 0.036, 0.032);
fn wbFilm(w: f32) {
let tau = 0.07 * saturate(w * ${U('film')} * ${U('rich')}); let keep = exp(-11.0 * tau);
gm.coat *= keep; gm.sun *= keep; hlCover(WB_FILM, 0.85, 1.0 - exp(-5.0 * tau));
}
fn wbLime(w: f32) { let x = saturate(w); hlCover(WB_LIME * ${U('limeC')} * (0.75 + 0.4 * x), 0.88, x * 0.85); gm.coat *= 1.0 - x; }
fn wbSoot(w: f32) { let x = saturate(w); gm.coat *= 1.0 - 0.7 * x; gm.coatR += 0.2 * x; hlCover(vec3f(0.016, 0.015, 0.014), 0.9, x * 0.5); }
fn wbOil(w: f32) { let x = saturate(w); gm.cov *= 1.0 - 0.8 * x; gm.coat = max(gm.coat, x); gm.coatR = mix(gm.coatR, 0.09, x); gm.alb *= 1.0 - 0.5 * x; gm.gain *= 1.0 + 0.4 * x; }
fn wbScuff(w: f32) { let s = saturate(w * 2.5); gm.coatR += 0.15 * s; hlCover(vec3f(0.05, 0.049, 0.048), 0.6, s * 0.5); wbBare = smoothstep(0.55, 0.95, w) * 0.7; }
fn wbHash(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }
fn wbEnv(e: vec3f, wp: vec3f, R: vec3f, r: f32) -> vec3f {
let w = 0.02 + r * r * 2.0 + wbJ.x * mix(${U('soft')}, ${U('farSoft')}, wbJ.z);
let old = 0.22 + 1.18 * smoothstep(0.0, 0.42, R.y);
let side = max(abs(R.z), 0.3);
let land = ${U('land')};
let Xf = wp.x + R.x / side * 120.0;
let sky = 0.07 + 0.05 * land * (sin(Xf * 0.013) + 0.5 * sin(Xf * 0.037 + 1.0));
let up = smoothstep(sky - w, sky + w, R.y);
var ground = (0.12 + 0.16 * smoothstep(-0.5, 0.05, R.y)) * ${U('deep')} * mix(1.0, ${U('jDeep')}, wbJ.x);
if (wbK > 1.5) {
let X = wp.x + R.x / side * 30.0;
let lod = clamp(log2(max(w * 30.0 / 20.0 * ${f(DW)}, 1.0)), 0.0, 8.0);
let n2 = textureSampleLevel(wbD, sm, vec2f(R.y * 2.0 + 0.2, X / 20.0), 2, lod).z;
ground *= mix(1.0, 0.6 + 0.8 * n2, land);
}
let firm = mix(ground, (1.35 + 0.25 * exp(-max(R.y - sky, 0.0) * 6.0)) * ${U('sky')} * mix(1.0, mix(${U('jSky')}, ${U('farSky')}, wbJ.z), wbJ.x), up);
var o = e * mix(old, firm, ${U('env')} * min(wbK, 1.0) * mix(1.0, ${U('jEnvK')}, wbJ.x)) * mix(vec3f(1.0), vec3f(0.9, 1.0, 1.15), ${U('cool')} * mix(1.0, ${U('jCool')}, wbJ.x));
if (wbK > 1.5) {
let d = wbRot * R; let p = wbVp; let sz = sign(p.z);
let q = vec2f(p.y, abs(p.z)); let dq = vec2f(d.y, d.z * sz);
let soft = 0.01 + r * r * 1.5 + 0.1;
if (dq.x < -0.01 && q.x > ${f(L.runY)}) { let tb = (${f(L.runY)} - q.x) / dq.x; let z = q.y + dq.y * tb; o *= 1.0 - ${U('refl')} * 0.7 * (1.0 - smoothstep(1.42 - soft * tb - 0.01, 1.42 + soft * tb + 0.01, z)); }
}
return o;
}
fn wbGraphite(px: f32, gl: f32, heat: f32) {
let g = clamp((gl - 0.5) * 2.5 * ${U('gVar')}, -1.0, 1.0);
let h = saturate(heat);
gm.alb = mix(vec3f(0.0195, 0.022, 0.026), vec3f(0.023, 0.0225, 0.0225) * ${U('chalk')}, h * 0.7) * ${U('graph')} * (1.0 + 0.3 * g) * mix(1.0, 0.85, smoothstep(0.012, 0.03, px));
gm.r = 0.5; gm.f0 = vec3f(0.03); gm.cov = 0.0;
gm.coat = 1.0; gm.coatR = clamp((0.3 - 0.12 * g + 0.12 * h) * ${U('gR')}, 0.16, 0.7); gm.sheen = 1.0;
gm.gain = 0.6 * ${U('gSheen')} * (1.0 + 0.8 * g) * (1.0 - 0.4 * h); gm.sun = 0.12 * (1.0 + 0.8 * g) * ${U('gSun')};
}
fn wbLobe(cr: f32) -> f32 { return max(cr * ${U('lobeR')}, 0.1); }
fn wbSun(Fs: f32, d: f32, cc: f32, d2: f32) -> vec3f {
let q = Fs * (d * mix(cc, 0.3 + 0.7 * cc, ${U('tailK')}) * ${U('coreK')} + d2 * ${U('haloK')});
return vec3f(q / (1.0 + q / ${U('ceil')}) * wbJ.y);
}
fn wbGlare(n: vec3f) {
let h = normalize(Li.v + Li.l); let nh = dot(n, h);
if (nh < 0.9) { return; }
let fr = 0.04 + 0.96 * pow(saturate(1.0 - dot(Li.v, h)), 5.0);
let tn = (1.0 - nh * nh) / (nh * nh); let cc = 1.0 / (1.0 + tn / 0.0008);
let q = 0.7 * fr * (0.7 * hlGGX(n, Li.v, Li.l, 0.3) * hTail(tn, 0.3) + 0.3 * hlGGX(n, Li.v, Li.l, 0.4) * hTail(tn, 0.4) + 0.85 * (hlGGX(n, Li.v, Li.l, 0.2) * mix(0.6, 0.1 + 0.9 * cc * cc, 0.6) + 0.07 * hlGGX(n, Li.v, Li.l, 0.35))) / ${U('glare')};
let q2 = q * q; gm.sun /= sqrt(sqrt(1.0 + q2 * q2));
}
fn wbJacketDirt(dust: f32, soot: f32, oil: f32, fresh: f32, k: f32, kc: f32) {
let d = saturate(dust * ${U('dust')} * k);
let s = saturate(soot * ${U('sootK')} * k);
let cake = saturate(oil * ${U('cakeK')} * k);
let wet = saturate(fresh * k);
let tau = 0.09 * d;
let keep = exp(-11.0 * tau) * (1.0 - ${U('sootG')} * s) * (1.0 - ${U('cakeD')} * cake);
gm.gain *= mix(1.0, keep, ${U('gainD')}); gm.sun *= keep; wbJ.y *= mix(1.0, keep, ${U('sunD')});
gm.coatR += 0.06 * d + 0.1 * s + ${U('cakeR')} * cake;
let wd = (1.0 - exp(-5.0 * tau)) * ${U('dustC')} * kc; let ws = ${U('sootW')} * s; let wc = saturate(0.8 * cake * ${U('cakeC')} * kc);
let tot = max(wd + ws + wc, 1e-3);
gm.calb = (WB_DUST * wd + vec3f(0.012, 0.012, 0.0125) * ${U('sootC')} * ws + WB_CAKE * ${U('cakeA')} * wc) / tot;
gm.cr = mix(0.85, 0.5, wc / tot);
gm.cov = saturate(1.0 - (1.0 - saturate(wd)) * (1.0 - ws) * (1.0 - wc));
gm.cov *= 1.0 - wet; gm.coatR = mix(gm.coatR, 0.07, wet); gm.gain *= 1.0 + ${U('wetG')} * wet; gm.sun *= 1.0 + ${U('wetG')} * wet; wbJ.y *= 1.0 + ${U('wetG')} * wet; gm.alb *= 1.0 - 0.5 * wet;
}
fn wbShell(mid: u32, tg: u32, vp: vec3f, qn: vec3f, px: f32, close: bool) {
let st = -vp.x; let az = abs(vp.z); let side = select(-1.0, 1.0, vp.z >= 0.0);
let dy = vp.y - ${f(L.boilerY)}; let arc = select(1.5708 - dy, atan2(az, dy), dy >= 0.0);
let tdir = select(vec3f(0, -1, 0), vec3f(0, -sin(arc), cos(arc) * side), dy >= 0.0);
wb_shell(vec2f(st, arc));
let dist = smoothstep(0.006, 0.011, px);
let k = mix(${U('nearK')}, ${U('farK')}, dist) * (1.0 - 0.5 * smoothstep(0.025, 0.045, px));
let g3 = (vec3f(-1, 0, 0) * wG.x + tdir * wG.y) * mix(1.0, ${U('farW')}, dist);
wbK = mix(1.0, ${U('farEnv')}, dist); wbVp = vp;
if (mid == 0u) {
let gl = clamp((wE.x - 0.5) * 2.5 * ${U('gloss')} * k * mix(1.0, ${U('farVar')}, dist), -1.0, 1.0);
let r0 = gm.coatR - 0.22 * hA.z;
let g0 = gm.gain / max(1.0 - 0.25 * hA.z, 0.5);
gm.gain = g0 * ${U('jGain')} * mix(${U('nearG')}, ${U('farG')}, dist) * max(1.0 + ${U('gainV')} * gl * ${U('sheet')}, 0.3);
gm.alb = ${U('jAlb')} * vec3f(0.85, 0.97, 1.2) * max(1.0 - ${U('albV')} * gl, 0.3); gm.cov = 0.0; gm.coat = 1.0;
gm.alb *= 1.0 - ${U('sootA')} * wA.z; gm.f0 *= ${U('jF0')};
let sk = ${U('jSun')} * mix(1.0, ${U('farSun')}, dist) * max(1.0 + ${U('sunV')} * mix(0.6, 1.0, dist) * gl * ${U('sheet')}, 0.2);
wbJ = vec3f(1.0, gm.sun * sk, dist); gm.sun *= sk * ${U('baseS')};
gm.coatR = clamp(r0 * ${U('jR')} * mix(1.0, ${U('farR')}, dist) * (1.0 - ${U('rV')} * gl), 0.07, 0.5);
gm.ao = min(gm.ao, wC);
gm.n = wbBump(normalize(mix(qn, gm.n, 0.6)), g3 * ${U('wave')});
if (close) {
wbK = 2.0;
let m = wbDet(vec2f(st, arc), 1, 0.8);
gm.coatR = max(gm.coatR + (m.z - 0.5) * 0.08 * ${U('micro')}, 0.07);
}
let scorch = 1.0 - smoothstep(${f(L.sbBack)}, ${f(L.sbBack + 0.4)}, st);
gm.gain *= 1.0 - 0.25 * scorch; gm.coatR += 0.06 * scorch;
wbJacketDirt(wE.z, wA.z, wA.y * mix(1.0, ${U('cakeF')}, dist), wE.y, k, mix(1.0, ${U('farD')}, dist));
gm.gain *= 1.0 - 0.8 * wA.x; gm.sun *= 1.0 - 0.8 * wA.x; wbJ.y *= 1.0 - 0.8 * wA.x;
wbLime(wA.x);
} else {
if (st > ${f(L.barrelBack)}) {
let fl = wE.y; let cake = saturate(wA.y);
gm.alb = vec3f(0.02, 0.021, 0.023) * ${U('fire')}; gm.cov = 0.0; gm.r = 0.55; gm.f0 = vec3f(0.035);
gm.coat = 0.5; gm.coatR = 0.32; gm.sheen = 0.0; gm.gain = 0.9;
hlCover(WB_RUST * 0.6, 0.85, fl * 0.7); gm.coat *= 1.0 - fl;
hlCover(WB_FILM, 0.85, saturate(wE.z * ${U('dust')}) * 0.3); gm.coat *= 1.0 - 0.5 * wE.z;
if (tg == ${k('stay')}) { gm.alb *= 1.5; gm.coat = 0.8; gm.coatR = 0.25; gm.cov *= 0.4; }
hlCover(WB_CAKE * 0.5, 0.5, cake * 0.7);
wbSoot(wA.z * 0.8);
wbOil(cake * 0.5);
} else {
let gk = mix(1.0, ${U('gFar')}, dist) * (1.0 - 0.5 * smoothstep(0.025, 0.045, px));
wbGraphite(px, 0.5 + (wE.x - 0.5) * gk, wE.z);
if (tg == ${k('stay')}) { gm.alb *= 1.1; gm.coatR -= 0.04; gm.gain *= 1.1; }
if (tg == ${k('seam')} || st > ${f(L.sbBack - 0.21)} || st < ${f(L.sbFront + 0.27)}) { gm.gain *= 0.8; gm.alb *= 0.85; }
let cake = saturate(wE.y * gk * ${U('gM')});
gm.alb = mix(gm.alb, vec3f(0.009, 0.0085, 0.008), cake * 0.85); gm.gain *= 1.0 - 0.6 * cake; gm.sun *= 1.0 - 0.7 * cake;
let s = saturate(wA.z * 0.85 * gk);
gm.alb = mix(gm.alb, vec3f(0.013, 0.013, 0.0135), s * 0.7); gm.gain *= 1.0 - 0.6 * s; gm.sun *= 1.0 - 0.6 * s; gm.coatR += 0.15 * s;
wbOil(wA.y);
}
gm.ao = min(gm.ao, wC);
if (tg != ${k('stay')}) { gm.n = wbBump(qn, g3 * ${U('wave')}); }
wbLime(wA.x * select(${U('gL')}, 1.0, st > ${f(L.barrelBack)}));
}
gm.coatR = wbRough(gm.coatR);
}
fn wbCab(tg: u32, vp: vec3f, qn: vec3f) {
wb_cab(vec2f(-vp.x, vp.y)); wbK = ${U('cabE')};
let gl = (wE.x - 0.5) * 2.0 * ${U('gloss')};
gm.cov = 0.0; gm.coat = 0.9; gm.coatR = clamp((0.22 - 0.1 * gl) * ${U('cabR')}, 0.1, 0.5); gm.gain *= ${U('cabG')}; gm.sun *= ${U('cabS')}; wbFlat = true; gm.alb = select(vec3f(0.009, 0.0095, 0.011) * ${U('cabA')}, vec3f(0.018), tg == ${k('trim')});
if (tg != ${k('trim')}) { gm.n = wbBump(qn, vec3f(-wG.x, -wG.y, 0) * ${U('cabW')}); }
let cd = saturate(wA.x * ${U('cabD')});
wbScuff(wE.y * ${U('scuffC')}); wbFilm(wE.z * ${U('cabD')}); wbSoot(wA.z); wbOil(wA.y);
hlCover(WB_FILM * 1.1, 0.9, cd * 0.8); gm.gain *= 1.0 - 0.6 * cd; gm.sun *= 1.0 - 0.6 * cd;
}
fn wbDome(vp: vec3f, qn: vec3f, close: bool) {
let st = -vp.x; let steam = st > 7.3;
let duv = vec2f(atan2(vp.z, st - select(${f(L.sandDome)}, ${f(L.steamDome)}, steam)) * 0.47, -vp.y);
let d = wbDet(duv, 1, 0.7);
let gl = (d.z - 0.5) * 2.0 * ${U('gloss')};
wbK = 1.0;
gm.coatR = clamp(gm.coatR * (1.0 - 0.5 * gl) * ${U('domeR')}, 0.08, 0.6); gm.gain *= (1.15 + 0.3 * gl) * ${U('domeG')}; gm.sun *= ${U('domeS')};
let ln = wbDet(vec2f(duv.y * 0.3, duv.x * 1.5), 2, 1.0).z - 0.5;
wbSoot(smoothstep(0.3, 0.95, qn.x + ln * 0.6) * ${U('dome')});
if (steam) { wb_side(vec2f(st, vp.y)); wbLime(wA.x * smoothstep(0.2, 0.6, abs(qn.z))); }
}
fn wbDoor(tg: u32, vp: vec3f, qn: vec3f, px: f32) {
wb_door(vec2f(vp.z, vp.y - ${f(L.boilerY)}));
let gl = clamp((wE.x - 0.5) * 2.0 * ${U('gloss')} * ${U('doorV')}, -1.0, 1.0);
gm.cov = 0.0; wbK = 0.5;
gm.alb = gm.alb * mix(vec3f(1.0, 1.05, 1.12), vec3f(1.12, 1.05, 0.98), ${U('dN')}) * (1.0 + 0.3 * gl) * ${U('door')};
gm.coat = max(gm.coat, 0.6 * ${U('gSheen')}); gm.sheen = 1.0; gm.coatR = clamp(0.3 - 0.1 * gl, 0.18, 0.6); gm.gain *= (1.0 + 0.4 * gl) * ${U('doorS')};
gm.n = wbBump(qn, vec3f(0, -wG.y, wG.x) * ${U('wave')});
let ds = saturate(wA.z * ${U('markC')}); let dl = saturate(wA.x * ${U('markC')});
let dm = ${U('dM')};
wbSoot(ds); gm.gain *= 1.0 - 0.7 * ds; gm.alb *= 1.0 - 0.6 * ds; gm.calb *= 1.0 - 0.4 * ds; wbOil(wA.y);
hlCover(vec3f(0.13, 0.122, 0.112) * dm, 0.9, dl * 0.75); gm.coat *= 1.0 - dl; gm.gain *= 1.0 - 0.6 * dl;
hlCover(WB_RUST, 0.85, wbCut(wE.z, 0.7, px) * 0.5);
}
fn wbValance(st: f32, top: f32, px: f32) {
let q = max(st - 2.3, 0.05) / 2.4; let id = floor(q); let fq = fract(q) * 2.4;
let age = wbHash(id + 7.0);
let jw = max(0.004, px * 0.6); let joint = (1.0 - smoothstep(jw * 0.5, jw * 1.5, min(fq, 2.4 - fq))) * min(1.0, 0.012 / jw);
gm.alb = vec3f(0.009, 0.0095, 0.011) * (0.8 + 0.5 * age) * (1.0 - 0.7 * joint);
gm.cov *= 0.3; gm.calb *= 0.6; gm.r = 0.5; gm.f0 = vec3f(0.02);
gm.sun *= ${U('valS')}; gm.gain *= ${U('val')}; gm.fill = min(gm.fill, 1.3);
gm.coat = 0.5 + 0.3 * age; gm.coatR = 0.3 - 0.1 * age;
gm.n = normalize(gm.n + vec3f(0, clamp((0.05 - top) * 3.0, -0.2, 0.2), 0));
let rw = max(0.016, px * 1.2); let lip = (1.0 - smoothstep(rw * 0.5, rw * 1.3, top)) * min(1.0, 0.03 / rw);
let climb = max(max(1.0 - smoothstep(0.4, 1.6, abs(st - 3.2)), 1.0 - smoothstep(0.4, 1.4, abs(st - 11.6))), max(1.0 - smoothstep(0.2, 0.8, abs(st - 6.6)), 1.0 - smoothstep(0.2, 0.7, abs(st - 8.4))));
let worn = saturate(lip * (0.45 + 0.55 * max(climb, saturate((wE.z - 0.4) * 2.5))) * ${U('valE')});
gm.n = normalize(gm.n + vec3f(0, 1, 0) * lip * 0.9);
gm.alb = mix(gm.alb, vec3f(0.07, 0.068, 0.066), worn); gm.gain *= 1.0 + 1.5 * worn; gm.coat = max(gm.coat, worn); gm.coatR = mix(gm.coatR, 0.22, worn);
gm.cov *= 1.0 - worn;
wbSoot(wA.z * 0.8); wbOil(wA.y); wbLime(wA.x * 0.6);
}
fn wbBody(i: VO, mid: u32, sub: u32, tg: u32, qn: vec3f, px: f32) {
let vp = i.vp; let st = -vp.x; let az = abs(vp.z); let side = select(-1.0, 1.0, vp.z >= 0.0);
let close = px < ${U('nearPx')};
let added = tg == 92u;
if (added || (mid <= 1u && (tg == ${k('shell')} || tg == ${k('fire')} || tg == ${k('stay')} || (tg == ${k('seam')} && vp.y > 1.6 && az < 1.1)))) {
wbShell(mid, select(tg, ${k('shell')}, added), vp, qn, px, close);
if (added) { if (mid == 0u) { let pk = ${U('patchK')}; wbJ.y = mix(wbJ.y, 0.55, 0.5 * pk); gm.cov *= mix(1.0, 0.4, pk); gm.coatR = mix(gm.coatR, 0.1, 0.6 * pk); gm.gain = mix(gm.gain, 1.2, 0.5 * pk); gm.sun = mix(gm.sun, 0.55, 0.5 * pk); } else { gm.alb *= 0.8; gm.gain *= 0.8; } }
return;
}
if (mid == 0u) {
if (sub == 2u && az > 1.4 && abs(qn.z) > 0.7) { wbCab(tg, vp, qn); return; }
if (tg == ${k('dome')}) { wbDome(vp, qn, close); return; }
}
if (mid == 1u) {
if (tg == ${k('door')} || tg == ${k('ring')}) { wbDoor(tg, vp, qn, px); return; }
if (tg != ${k('dog')}) {
wbK = 1.0;
var g = 0.5; if (close) { let uv = wbProj(vp, qn); g = 0.5 + (wbDet(uv.yx, 2, 1.0).z - 0.5) * 0.4; wbCast(uv, 1.2, 0.8); }
wbGraphite(px, g, select(0.4, 0.9, sub == 2u));
if (sub == 2u) { let s = smoothstep(4.1, 4.6, vp.y + (g - 0.5) * 0.4); wbSoot(0.3 + 0.7 * s); }
return;
}
}
if (tg == 19u && abs(qn.z) > 0.7 && az > 1.4 && vp.y > ${f(L.runY - 0.1)} && ${U('val')} > 0.0) {
wb_side(vec2f(st, vp.y)); wbValance(st, ${f(L.runY + 0.012)} - vp.y, px);
if (close) { wbScuff(wE.y); wbBare *= 0.7; }
return;
}
if (!close) {
let fi = ${U('farI')};
if (mid == 2u || mid == 17u) { if (tg != ${k('letter')} && tg != ${k('lining')} && tg != ${k('red')}) {
let v = fract(f32(i.mat.w) * 0.618 + f32(tg) * 0.37); gm.alb *= 0.85 + 0.4 * v; gm.gain *= 1.0 + 0.3 * v;
if (fi > 0.0 && vp.y > 1.9) { wb_side(vec2f(st, vp.y)); wbK = 0.0; gm.cov *= 1.0 - 0.8 * wA.y; gm.coat = max(gm.coat, 0.8 * wA.y * fi); gm.gain *= 1.0 + 0.6 * wA.y * fi; hlCover(WB_LIME * 0.8, 0.88, wA.x * 0.5 * fi); }
} }
else if (tg == ${k('band')}) { gm.gain *= ${U('bandG')}; gm.r *= 0.85; }
else if (tg == ${k('rail')} || tg == ${k('grab')}) { let grip = max(1.0 - smoothstep(0.3, 1.2, abs(st - 3.0)), 1.0 - smoothstep(0.3, 1.4, abs(st - 11.6))); gm.gain *= 1.0 + 0.6 * grip * fi; gm.cov *= 1.0 - 0.7 * grip * fi; }
else if (mid == 16u) { gm.gain *= 1.0 + 0.4 * fi * ${U('copper')}; gm.cov *= 1.0 - 0.3 * fi; }
return;
}
if (tg == ${k('letter')} || tg == ${k('lining')} || mid == 12u || mid == 15u || mid == 22u || mid == 18u || tg == ${k('dog')}) { return; }
let near = 1.0 - smoothstep(0.006, ${U('nearPx')}, px);
let uv = wbProj(vp, qn);
let fr = wbFrame(i.uv.xy); let hasF = fr.z > 0.0 && fr.w > 0.0;
let ed2 = fr.zw - abs(fr.xy); let ed = select(1.0, min(ed2.x, ed2.y), hasF);
var hs = fract(f32(i.mat.w) * 0.618 + f32(tg) * 0.37);
if (hasF) { hs = fract(sin(dot(fr.zw, vec2f(91.7, 47.3)) + dot(round(qn * 4.0), vec3f(1.3, 2.9, 5.1))) * 4375.85); }
let edge = i.lp.w;
let d = wbDet(uv + hs, 1, 1.0);
if (mid == 0u) {
wb_side(vec2f(st, vp.y)); wbK = 0.7;
let gl = (d.z - 0.5) * 2.0 * ${U('gloss')};
gm.coatR = clamp(gm.coatR * (1.0 - 0.5 * gl) * ${U('fitR')}, 0.08, 0.6); gm.gain *= (1.1 + 0.3 * gl) * ${U('fitG')};
wbOil(wA.y); wbLime(wA.x);
return;
}
if (mid == 9u) { gm.r = 0.06 + 0.15 * saturate(d.z - 0.3); hlCover(vec3f(0.05), 0.8, 0.1 * d.x); return; }
if (mid == 5u || mid == 16u) {
let p = saturate((d.x - 0.45) * 1.6 + (1.0 - i.col.a) * 1.2 - edge * 0.5) * select(0.7, 0.5, sub == 0u && mid == 5u);
gm.f0 *= mix(vec3f(1.0), vec3f(0.62, 0.52, 0.45), p); gm.r = mix(gm.r, 0.5, p * 0.8) + d.y * 0.1;
if (mid == 16u) { gm.cov *= 0.4 + 0.8 * d.x; gm.gain *= 1.6 * ${U('copper')}; gm.f0 *= vec3f(1.15, 0.95, 0.85); gm.f0 = mix(gm.f0, vec3f(dot(gm.f0, vec3f(0.3, 0.6, 0.1))), 0.35 * ${U('cuT')}); }
return;
}
let d2 = wbDet(select(uv, uv.yx, tg == ${k('band')}) + hs * 0.37, 2, 1.0);
if (mid == 3u || mid == 21u) {
if (tg == ${k('rail')} || tg == ${k('grab')}) {
let grip = max(max(1.0 - smoothstep(0.3, 1.2, abs(st - 3.0)), 1.0 - smoothstep(0.3, 1.4, abs(st - 11.6))), select(0.0, 0.8, tg == ${k('grab')}));
let pol = wbCut(grip * 0.7 + (d.x - 0.5) * 0.8 + 0.25, 0.5, px);
gm.cov = mix(0.5, 0.05, pol); gm.calb = vec3f(0.015); gm.r = mix(0.4, 0.22, pol) + (d2.z - 0.5) * 0.1; gm.gain *= mix(0.85, 1.5, pol);
} else if (tg == ${k('band')}) {
let dy = vp.y - ${f(L.boilerY)};
wb_shell(vec2f(st + 0.06, select(1.5708 - dy, atan2(az, dy), dy >= 0.0)));
let lane = d2.z - 0.5;
gm.r = clamp(gm.r + lane * 0.2 + (d.z - 0.5) * 0.2, 0.15, 0.6); gm.gain *= (1.0 + lane * 0.6) * ${U('bandN')};
hlCover(vec3f(0.02, 0.018, 0.016), 0.7, wbCut(d.x, 0.85, px) * 0.5);
gm.cov = max(gm.cov, wA.z * 0.5);
wbLime(wA.x * 0.8);
} else {
gm.r = clamp(gm.r + (d2.z - 0.5) * 0.15, 0.15, 0.7); gm.cov = saturate(gm.cov + (d.x - 0.5) * 0.5);
}
return;
}
let up = smoothstep(0.5, 0.9, qn.y);
if (tg == ${k('red')}) { return; }
if (tg == ${k('roof')}) { gm.alb *= 0.85 + 0.3 * d2.z; gm.cov = saturate(gm.cov + (d.x - 0.5) * 0.4 * up); return; }
if (tg == ${k('awning')} || tg == ${k('sashwood')} || tg == ${k('bright')} || mid == 20u || mid == 11u || mid == 13u || mid == 7u) { gm.alb *= 0.85 + 0.3 * d2.z; return; }
wb_side(vec2f(st, vp.y));
if (tg == ${k('lagged')}) {
let w = fract((vp.x + vp.y + vp.z * 0.3) / 0.08);
gm.n = wbBump(qn, vec3f(0.7, 0.7, 0.2) * (w - 0.5) * 0.05 * near);
gm.alb *= 0.85 + 0.3 * d.z; gm.ao *= 1.0 - 0.05 * (1.0 - smoothstep(0.0, 0.15, w)) * near;
wbOil(wA.y * 0.7); wbLime(wA.x * 0.6);
return;
}
let ik = ${U('iron')};
gm.alb = gm.alb * mix(1.0, 0.85 + 0.45 * hs, ik);
gm.cov *= 0.7;
gm.coat = clamp(gm.coat + (0.15 + (hs - 0.5) * 0.3) * ik, 0.0, 1.0); gm.coatR = clamp(gm.coatR + (d.z - 0.5) * 0.3 - 0.03, 0.14, 0.6);
gm.gain *= 1.0 + (0.1 + 0.3 * hs) * ik;
let casty = select(0.15, 0.8, tg == ${k('cast')} || tg == ${k('cover')} || tg == ${k('flange')});
let ch = wbCast(uv + hs, 1.0, casty * near);
gm.alb *= 0.92 + 0.16 * ch;
var bare = 0.0;
if (tg == 19u) {
if (qn.y > 0.7 && vp.y > ${f(L.runY)}) {
wb_board(vec2f(st, az));
gm.n = wbBump(qn, vec3f(-wG.x, 0, wG.y * side));
gm.ao = min(gm.ao, wC); gm.cov = 0.0; gm.coat = 0.5; gm.coatR = 0.3;
hlCover(vec3f(0.03, 0.028, 0.026), 0.9, wA.z * 0.7); gm.coat *= 1.0 - wA.z;
hlCover(vec3f(0.008), 0.9, wE.z);
bare = wE.y;
} else if (abs(qn.z) > 0.7) { wbScuff(wE.y); bare = wbBare; }
} else if (hasF) {
let rw = clamp(min(fr.z, fr.w) * 0.3, 0.004, 0.015); let rwf = max(rw, px * 1.2);
var ou = vec3f(1, 0, 0); if (abs(qn.y) <= 0.9) { ou = normalize(vec3f(qn.z, 0, -qn.x)); if (ou.x < -0.5) { ou = -ou; } }
var ov = cross(qn, ou); if (select(ov.y, ov.z, abs(qn.y) > 0.9) < 0.0) { ov = -ov; }
let b2 = (1.0 - smoothstep(vec2f(0.0), vec2f(rwf), ed2)) * sign(fr.xy) * (rw / rwf);
gm.n = normalize(gm.n + (ou * b2.x + ov * b2.y) * 0.8 * ${U('arris')});
let reach = 0.014 * ${U('chip')} * ${U('rich')} * smoothstep(0.35, 0.8, wE.z + (hs - 0.5) * 0.4);
let cf = d.x - ed / max(reach, 1e-3) * 0.5 - select(1.0, 0.0, reach > 0.002);
bare = wbCut(cf, 0.78, px) * 0.8;
hlCover(WB_PRIMER, 0.7, wbCut(cf, 0.68, px) * 0.7);
if (abs(qn.y) < 0.5) { wbSoot(d2.x * exp(-(fr.w - fr.y) * 5.0) * 0.6); }
} else {
bare = wbCut(d.x * 0.8 + edge * 0.4 * (0.4 + wE.z), 1.0, px) * 0.7 * min(${U('chip')}, 1.0);
}
if (tg != 19u) { hlCover(vec3f(0.033, 0.033, 0.034), 0.9, up * (0.2 + 0.4 * d.x) * smoothstep(0.4, 0.8, i.col.a) * ${U('soot')}); gm.coat *= 1.0 - 0.5 * up; }
wbSoot(wA.z * 0.6);
wbOil(wA.y);
wbLime(wA.x * 0.7);
wbBare = bare * (1.0 - wA.y);
gm.coatR = wbRough(gm.coatR);
}
fn wbTender(i: VO, mid: u32, tg: u32, bi: u32, qn: vec3f, px: f32) {
let vp = i.vp; let st = -vp.x; let hs = fract(f32(i.mat.w) * 0.618 + 0.13);
if (mid == 6u) {
let face = fract(sin(dot(round(qn * 6.0), vec3f(12.9, 78.2, 37.7)) + hs * 91.0) * 437.58);
var fresh = step(0.4, face);
if (tg != 1u) { let uv = wbProj(vp, qn); fresh = wbCut(wbDet(uv, 1, 0.6).x, 0.6, px) * 0.6; wbCast(uv, 0.5, 0.8); }
gm.alb = vec3f(0.02, 0.0195, 0.019) * (0.8 + 0.4 * hs);
gm.coat = fresh * 0.8; gm.coatR = max(0.18, min(0.1 + px * 5.0, 0.3)); gm.gain = 1.2; gm.r = mix(0.75, 0.3, fresh);
hlCover(vec3f(0.035, 0.034, 0.033), 0.9, (1.0 - fresh) * 0.35 * smoothstep(0.3, 0.9, qn.y));
return;
}
if (mid == 8u) {
if (tg == ${k('board')}) {
let by = (vp.y - ${f(TANK.y1 + 0.3)}) / 0.2; let bk = clamp(floor(by), 0.0, 1.0); let bv = by - bk;
let g = wbDet(vec2f((vp.x + vp.z) * 0.06 + bk * 0.4, vp.y * 0.8) + hs, 2, 1.0);
let jw = clamp(px / 0.2, 0.04, 0.2);
let joint = max(1.0 - smoothstep(0.0, jw + 0.04, bv), smoothstep(0.9 - jw, 0.94, bv));
gm.alb = vec3f(0.05, 0.046, 0.042) * ${U('wood')} * (0.7 + 0.6 * g.z) * mix(0.8, 1.15, bk) * (1.0 - 0.6 * joint * (1.0 - smoothstep(0.03, 0.06, px)));
gm.cov = 0.5 * smoothstep(0.5, 0.0, bv) * (1.0 - 0.5 * bk);
return;
}
if (abs(qn.z) > 0.6 && abs(vp.z) > 1.3) {
wb_tender(vec2f(st, vp.y)); wbK = ${U('tEnv')}; wA = saturate(wA * ${U('tD')});
let gl = (wE.x - 0.5) * 2.0 * ${U('gloss')};
gm.cov = 0.0; gm.alb = vec3f(0.007, 0.008, 0.01) * ${U('tAlb')};
gm.coat = 0.85; gm.coatR = clamp((0.21 - 0.1 * gl) * ${U('tR')}, 0.1, 0.5); gm.sheen = 1.0; gm.gain = 0.9 * ${U('tend')} * (1.0 + 0.5 * gl); gm.sun *= ${U('tSun')}; wbFlat = true;
if (tg == ${k('seam')} || tg == ${k('stay')}) { gm.alb *= 1.9; gm.gain *= 1.9; gm.coat = 1.0; gm.coatR = 0.2; }
else { gm.n = wbBump(gm.n, vec3f(-wG.x, -wG.y, 0) * ${U('tWave')}); }
wbScuff(wE.y * 0.6 * ${U('scuffC')});
wbFilm(smoothstep(1.9, 1.35, vp.y) * ${U('tDust')});
gm.gain *= 1.0 - 0.5 * max(wA.x, wA.z); gm.sun *= 1.0 - 0.6 * max(wA.x, wA.z);
wbSoot(wA.z * 0.9);
gm.cov *= 1.0 - wA.y; gm.coat = max(gm.coat, wA.y); gm.coatR = mix(gm.coatR, 0.12, wA.y); gm.gain *= 1.0 + 0.3 * wA.y;
hlCover(mix(vec3f(0.08, 0.072, 0.064), WB_LIME * 0.8, smoothstep(1.8, 2.2, vp.y)), 0.9, wA.x * 0.8); gm.coat *= 1.0 - wA.x;
hlCover(WB_RUST, 0.85, wE.z * 0.7); gm.coat *= 1.0 - wE.z;
}
return;
}
if ((mid == 2u || mid == 17u) && vp.y < 1.35) {
let d = wbDet(i.lp.xy, 1, 0.6);
gm.coat = clamp(gm.coat + 0.15, 0.0, 1.0); gm.coatR = clamp(gm.coatR + (d.z - 0.5) * 0.3, 0.15, 0.6); gm.gain *= 1.2;
hlCover(vec3f(0.045, 0.038, 0.032), 0.85, saturate((1.2 - vp.y) * 0.6 + (d.x - 0.5) * 0.5) * 0.5);
}
}
`;
const STAIR = `(bi == 0u && mid == 2u && sub == 1u && tg == 0u && i.vp.x > -2.46 && i.vp.y > 1.0 && i.vp.y < 2.202 && abs(i.vp.z) > 0.85 && abs(qn.z) > 0.7)`;
const MINE = `(tender || tg == 19u || !wGear(mid, sub, tg, bi, i.vp) || ${STAIR})`;
export const surf = () =>
  !ready
    ? ''
    : `  if (${U('on')} > 0.5 && px < 0.06 * ${U('far')} && ${MINE}) {
if (tender) { wbTender(i, mid, tg, bi, qn, px); }
else if (${STAIR}) { if (${U('val')} > 0.0) { wb_side(vec2f(2.6 - (i.vp.x + 2.4), 2.15)); let ln = min(2.1770, 2.2220 - (i.vp.x - (-2.2700)) * 1.1868); wbValance(2.6, select(ln - i.vp.y, 1.2900 - i.vp.y, i.vp.y < 1.2920), px); } }
else { wbBody(i, mid, sub, tg, qn, px); }
if (wbBare > 0.04 && gm.met < 0.5) {
let b = saturate(wbBare);
gm.calb = mix(gm.alb, gm.calb, gm.cov); gm.cr = 0.6; gm.cov = 1.0 - b;
gm.met = 1.0; gm.f0 = min(vec3f(0.36, 0.34, 0.32) * 0.5 / max(gm.gain, 0.2), vec3f(1.0)); gm.r = 0.36; gm.cap = 1.0; gm.haze = 0.5; gm.aniso = 0.0;
gm.coat *= 1.0 - b; gm.sun = mix(gm.sun, 0.2, b);
}
}`;
export const light = () =>
  !ready
    ? ''
    : `  if (wbK > 1.5) { wbRot = mat3x3f(Rv.m0.xyz, Rv.m1.xyz, Rv.m2.xyz); }
if (Li.sv > 0.0 && gm.met < 0.5 && (wbFlat || (abs(qn.z) > 0.7 && mid != 6u && mid != 13u && tg != ${k('letter')} && (tender || (bi == 0u && st > ${f(L.cabFront)} && i.vp.y > 1.3))))) { wbGlare(ng); }`;
export const post = () =>
  !ready || !live
    ? ''
    : `  if (${U('dbg')} > 0.5 && wbK > 0.0) { c = select(select(wA, wE, ${U('dbg')} > 1.5), vec3f(wG * 8.0 + 0.5, wbBare), ${U('dbg')} > 2.5) * 0.3; }`;
