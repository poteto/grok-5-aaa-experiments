const LV = {
  level: 0.3,
  tile: 56,
  speed: 1.15,
  peak: 8.0,
  rim: 0.1,
  ramp: 0.45,
  vary: 1.1,
  stretch: 1.5,
  crust: 0.036,
  far0: 0.15,
  patch: 0.8,
  seam: 0.0,
  farC: 1.0,
  coarse: 0.8,
  thick: 0.7,
  cal: 1.0,
  g0: 0.062,
  g1: 1.0,
  blue: 0.14,
  gainK: 1.0,
  halo: 0.16,
  haloK: 0.6,
  bump: 0.8,
  skinK: 0.9,
  skinT: 9.7,
  gloss: 0.6,
  jag: 0.5,
  shear: 2.6,
  bank: 2.6,
  fil: 1.0,
  coreV: 1.0,
  skinTone: 0.8,
  vs: 1.0,
  farCal: 1.0,
  aaK: 1.3,
  quiet: 0.0,
  nearCal: 1.0,
  b0: 0,
  exY: 1.5,
  gmax: 0.3,
  mot: 0,
  motL: 11,
  fleck: 0,
  motK: 0,
  crustC: [0.97, 1.0, 1.08],
  h0: 0.2,
  h1: 0.32,
  strL: 1.6,
  rag: 0.15,
  sway: 0.12,
  edgeS: 0.25,
  mid: 0.35,
  lip: 0.6,
  lipW: 1.6,
  hotV: 0.6,
  hotG: 0.9,
  haloL: 0.1,
  haloW: 3,
  lowCut: 0.08,
  lcore: 1.0,
  lowG: 1.0,
  lowK2: 1.0,
  lowSt: 1.0,
  lowFil: 0.8,
  lowAA: 1.0,
  lowFar: 0.12,
  lowC: 1.25,
  comp: 12.0,
  openBias: 0,
  oldMix: 0,
};
import { FLOW, resolvePulses, flowLayer, splitRafts, flowFns, toHalf } from './lavaflow.js';
const f4 = (x) => (+x).toFixed(4);
let K = FLOW,
  PULSE = [];

const lvEmission = (level) => /* wgsl */ `
const lvLevel = ${f4(level)};
fn lvLum(T: f32) -> f32 {
  let u = 1000.0 / max(T, 700.0);
  return exp2(20.3054 - 29.8482 * u + 1.35775 * u * u) * 6.0 * smoothstep(760.0, 950.0, T);
}
fn lvChroma(T: f32) -> vec3f {
  let v = (max(T, 800.0) - 1000.0) / 1000.0; let g = max(0.00995 + 0.23682 * v + 0.01826 * v * v, 0.0) * 1.35 + 0.008;
  return vec3f(1.0, g * 0.88, 0.03 * g) / (0.2126 + 0.7152 * g);
}
fn lvRadiance(T: f32) -> vec3f { return lvChroma(T) * lvLum(T); }

fn lvGlow(L: f32) -> vec3f {
  let l = log2(max(L, 0.004)); let g = clamp(${f4(LV.g0)} + ${f4(LV.g1)} * (0.0165 * l + 0.0012 * l * l), 0.012, ${f4(LV.gmax)});
  let b = ${f4(LV.blue)} * g * g + ${f4(LV.b0)} + 0.00001; return vec3f(1.0, g, b) * (L / (0.2126 + 0.7152 * g + 0.0722 * b));
}
fn lvSlope(n: vec3f) -> f32 { return length(n.xz) / max(n.y, 0.2); }
fn lvMeanL(open: f32, s: f32, slope: f32) -> f32 {
  return lvLevel * (0.12 + 3.3 * clamp(open, 0.0, 1.0)) * (0.85 + 0.5 * smoothstep(0.08, 0.4, slope)) * (1.1 - 0.15 * smoothstep(0.0, 1500.0, s));
}
fn lvMean(open: f32, s: f32, gain: f32, slope: f32) -> vec3f {
  return vec3f(1.0, 0.0998, 0.0014) / 0.2841 * 4.0 * (0.25 * lvMeanL(open, s, slope) * max(gain, 0.0));
}
`;
export const lvEmissionWgsl = lvEmission(LV.level);

const lvResp = (x) => (x <= 0 ? 0 : LV.peak * (LV.rim + (1 - LV.rim) * (1 - Math.exp(-x / LV.ramp))));
const TMIN = 0.004,
  TMAX = 4.0,
  NT = 24;
function lvCurve(v) {
  let lo = 1e9,
    hi = -1e9;
  for (let i = 0; i < v.length; i += 3) {
    lo = Math.min(lo, v[i]);
    hi = Math.max(hi, v[i]);
  }
  const H = 1024,
    h = new Float64Array(H),
    sc = H / (hi - lo + 1e-6);
  let cnt = 0;
  for (let i = 0; i < v.length; i += 3) {
    h[Math.min(H - 1, ((v[i] - lo) * sc) | 0)]++;
    cnt++;
  }
  const mean = (T) => {
    let s = 0;
    for (let k = Math.max(0, ((T - lo) * sc) | 0); k < H; k++) s += h[k] * lvResp(lo + (k + 0.5) / sc - T);
    return s / cnt;
  };
  const tab = [];
  for (let i = 0; i < NT; i++) {
    const L = TMIN * Math.pow(TMAX / TMIN, i / (NT - 1));
    let a = lo - 20,
      b = hi;
    for (let it = 0; it < 32; it++) {
      const m = (a + b) / 2;
      if (mean(m) > L) a = m;
      else b = m;
    }
    tab.push((a + b) / 2);
  }
  const at = (L) => {
    const q = Math.min(NT - 1.001, Math.max(0, (Math.log(L / TMIN) / Math.log(TMAX / TMIN)) * (NT - 1))),
      i = Math.floor(q);
    return tab[i] + (tab[i + 1] - tab[i]) * (q - i);
  };
  let avg = 0;
  for (let k = 0; k < H; k++) avg += h[k] * (lo + (k + 0.5) / sc);
  avg /= cnt;
  return { tab, at, avg };
}
const BASIS = [0.06, 0.2, 0.6, 1.8];

function lvBody(C, F, two = false) {
  const mv = !!(F && F.braid && F.win && two);
  const basisT = BASIS.map(C.at);
  const braided = !!(F && F.braid),
    len = F?.len || 1000;
  return /* wgsl */ `
struct LvIn {
  p: vec3f, v: vec3f, n: vec3f, fp: f32, dx: vec2f, dy: vec2f, t: f32, depth: f32, open: f32, s: f32, vel: vec2f, gain: f32 };
struct LvOut { cover: f32, albedo: vec3f, n: vec3f, rough: f32, occ: f32, emit: vec3f };
const lvTab = array<f32, ${NT}>(${C.tab.map(f4).join(',')});
const lvBT = vec4f(${basisT.map(f4).join(',')});
fn lvSat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn lvSq(x: f32) -> f32 { return x * x; }
fn lvThr(L: f32) -> f32 {
  let q = clamp(log(max(L, 1e-4) / ${TMIN}) * ${f4((NT - 1) / Math.log(TMAX / TMIN))}, 0.0, ${NT - 1}.0 - 0.001); let k = i32(q);
  return mix(lvTab[k], lvTab[k + 1], q - f32(k));
}
fn lvResp(x: f32, aa: f32) -> f32 {
  return ${f4(LV.peak)} * lvSat(0.5 + x / aa) * (${f4(LV.rim)} + ${f4(1 - LV.rim)} * (1.0 - exp(-max(x, 0.0) / ${f4(LV.ramp)})));
}
struct LvFr { q: vec2f, ga: vec2f, gs: vec2f, extra: vec2f, br: vec4f };
fn lvFrame(p: vec2f, vel: vec2f) -> LvFr {
  ${
    F
      ? `let uv = (p - vec2f(${f4(F.c[0])}, ${f4(F.c[1])})) / ${f4(F.size)} + 0.5;
  let a = textureSampleLevel(lvFlow, lvSmp, uv, 0, 0.0); let b = textureSampleLevel(lvFlow, lvSmp, uv, 1, 0.0);
  return LvFr(a.xy, a.zw, b.xy, b.zw, ${braided ? 'textureSampleLevel(lvFlow, lvSmp, uv, 2, 0.0)' : 'vec4f(-30, 0, 0, 0)'});`
      : `return LvFr(p, vec2f(1, 0), vec2f(0, 1), vec2f(0), vec4f(-30, 0, 0, 0));`
  }
}
${mv ? flowFns(K, F, PULSE) : ''}
fn lvH(c: vec2f) -> vec2f {
  var h = bitcast<u32>(i32(c.x)) * 747796405u + bitcast<u32>(i32(c.y)) * 2891336453u;
  h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; h ^= h >> 22u;
  return vec2f(f32(h & 65535u), f32(h >> 16u)) / 65535.0 * ${f4(LV.tile)};
}
const lvSt = vec2f(1.0, ${f4(1 / LV.stretch)});
const lvK = ${f4(1 / LV.tile)};

fn lvShade(i: LvIn) -> LvOut {
  var o: LvOut; o.n = i.n; o.rough = 0.8; o.occ = 1.0; o.albedo = vec3f(0.04);
  let fp = max(i.fp, 0.001);
  if (i.depth < -3.0 - fp) { return o; }
  var ddx = i.dx; var ddy = i.dy; if (dot(ddx, ddx) + dot(ddy, ddy) < 1e-14) { ddx = vec2f(fp, 0); ddy = vec2f(0, fp); }
  let ew = max(fp, 0.05);
  let fixd = textureSampleLevel(lvTex, lvSmp, i.p.xz / 173.0, 3, clamp(log2(fp * 1024.0 / 173.0), 0.0, 10.0));
  var ed = i.depth;
  if (abs(ed) < 2.5 + ew) {
    ed += clamp((textureSampleLevel(lvTex, lvSmp, i.p.xz / 23.0, 1, clamp(log2(fp * 1024.0 / 23.0), 0.0, 10.0)).x - 0.5) * 3.0, -1.5, 1.0);
  }
  o.cover = lvSat(0.5 + ed / ew);
  if (o.cover <= 0.0) { return o; }

  let fr = lvFrame(i.p.xz, i.vel);
  let slope = lvSlope(i.n); let spd = length(i.vel);
${
  mv
    ? `  let FL = lfLayer(i.p.xz);
  //
  let pu = lfPulse(i.s + (1.0 - clamp(FL.w, 0.0, 1.0)) * 10.0 + fixd.x * 25.0, i.t);
  let pw = min(pu.x, 1.2);
  var gu = vec2f(dot(fr.ga, ddx), dot(fr.gs, ddx)) * lvK * lvSt * ${f4(LV.fil)}; var gv = vec2f(dot(fr.ga, ddy), dot(fr.gs, ddy)) * lvK * lvSt * ${f4(LV.fil)};
  var q = (fr.q - vec2f(0.0, (i.t - 14.0) * ${f4(K.vHigh)} + ${f4(LV.speed * 14)} + ${f4(K.pPush)} * pu.y)) * lvSt;`
    : `  var gu = vec2f(dot(fr.ga, ddx), dot(fr.gs, ddx)) * lvK * lvSt * ${f4(LV.fil)}; var gv = vec2f(dot(fr.ga, ddy), dot(fr.gs, ddy)) * lvK * lvSt * ${f4(LV.fil)};
  var q = (fr.q - vec2f(0.0, i.t * ${f4(LV.speed)})) * lvSt;`
}
  let area = sqrt(max(abs(gu.x * gv.y - gu.y * gv.x), 1e-14)) * 1024.0;
  var lod = max(log2(area), 0.0);
  var qs = vec2f(1.0); var la = 0; var lf = 2; var f0 = ${f4(LV.far0)}; var fc = ${f4(LV.farC)}; var bGain = 1.0; var aaW = 1.0;
  var cK = ${f4(LV.coreV)};
${mv ? `  qs = vec2f(${f4(K.big)}); gu *= qs; gv *= qs; lod = max(log2(area) + ${f4(Math.log2(K.big))}, 0.0);` : ''}

  let trav = textureSampleLevel(lvTex, lvSmp, vec2f(q.x / ${f4(113 * LV.vs)}, q.y / ${f4(331 * LV.vs)}) + 0.37, 3, 4.0);
  let d = max(i.depth, 0.0) + fixd.x * 2.0;
  let rimK = smoothstep(0.3, ${f4(LV.bank)}, d);

  let tearN = textureSampleLevel(lvTex, lvSmp, vec2f(fr.q.x / 97.0, fr.q.y / 260.0), 3, 3.0);
  let shear = exp(-lvSq((d - 4.5 - tearN.y * 3.0) / 2.2)) * smoothstep(-0.05, 0.3, tearN.z + 0.1) * smoothstep(0.2, 1.0, spd + 0.2);
  let vary = exp2(${f4(LV.vary)} * (1.9 * trav.x + 0.6 * fixd.y) - ${f4(0.35 * LV.vary * LV.vary)});
  var L = lvMeanL(i.open, i.s, max(slope, fr.extra.x)) * vary * rimK * (1.0 + ${f4(LV.shear)} * shear) * (1.0 + ${f4(LV.exY)} * fr.extra.y) * ${f4(LV.cal)};
${
  braided
    ? `
  let lowK = smoothstep(${f4(LV.h0 * len)}, ${f4(LV.h1 * len)}, i.s);
  var Lb = 0.0;
  if (lowK > 0.0) {
    let hw = max(fr.br.y, 3.0);
    if (fr.br.x > ${f4(-6 - LV.rag * 2 * 10)}) {
      let sw = clamp(fixd.y * 1.3 + tearN.x * 1.2 + trav.w * 0.9, -1.2, 1.2);
      let sd = fr.br.x + (tearN.w * ${f4(LV.rag * 2)} + fixd.x * ${f4(LV.sway * 2)} + trav.y * ${f4(LV.rag)}) * hw;
      let ew2 = ${f4(LV.edgeS)} * hw + 0.6 + fp;
      let inS = smoothstep(-ew2, ew2, sd);
      let u = clamp(sd / hw, 0.0, 1.0);
      let openS = smoothstep(-0.25, 0.25, tearN.z * 1.2 + trav.z * 1.0 + ${f4(LV.openBias)});
      let lipS = exp(-lvSq((sd - 1.2) / (${f4(LV.lipW)} + fp))) * smoothstep(-0.3, 0.2, fixd.w * 1.8 + tearN.x * 1.2);
      let prof = mix(1.0 - ${f4(LV.mid)} * smoothstep(0.15, 0.85, u), 1.0 + 0.3 * smoothstep(0.0, 0.8, u), openS) + ${f4(LV.lip)} * lipS;
      let hot = fr.br.z * ${f4(LV.strL * Math.pow(2, -0.25 * LV.hotV * LV.hotV))} * exp2(${f4(LV.hotV)} * sw);
      Lb = mix(${f4(LV.haloL)} * exp(min(sd, 0.0) / ${f4(LV.haloW)}) * hot, hot * prof, inS) * rimK;
      Lb = Lb * smoothstep(${f4(LV.lowCut * 0.4)}, ${f4(LV.lowCut)}, Lb);
      bGain = mix(1.0, clamp(exp2(${f4(LV.hotG)} * sw - ${f4(0.25 * LV.hotG * LV.hotG)}), 0.45, 2.2) * ${f4(LV.lowG)}, lowK);
    }
    if (lowK + tearN.y * 0.8 * (1.0 - abs(2.0 * lowK - 1.0)) > 0.5) {
      ${two ? 'la = 5; lf = 6;' : ''}
      ${mv ? `q = (fr.q - vec2f(0.0, (i.t - 19.0) * ${f4(K.vLow)} + ${f4(LV.speed * 19)})) * lvSt;` : ''}
      qs = vec2f(1.0, ${f4(1 / LV.lowSt)}) * ${f4(LV.lowK2)}; ${mv ? `gu /= ${f4(K.big)}; gv /= ${f4(K.big)};` : ''} gu *= qs * ${f4(LV.lowFil)}; gv *= qs * ${f4(LV.lowFil)}; lod = max(log2(area) + ${f4(Math.log2((LV.lowK2 * LV.lowFil) / Math.sqrt(LV.lowSt)))}, 0.0);
      cK *= ${f4(LV.lcore)}; f0 = ${f4(LV.lowFar)}; fc = ${f4(LV.lowC)}; aaW = ${f4(LV.lowAA)};
    }
  }
  let Lo = L / (1.0 + L / 2.2) * 1.1;
  L = mix(Lo, mix(Lb / (1.0 + Lb / ${f4(LV.comp)}), Lo, ${f4(LV.oldMix)}), lowK);
`
    : '  L = L / (1.0 + L / 2.2) * 1.1;\n'
}${
    mv
      ? `  //
  let across = clamp(FL.w + fixd.y * 0.5, 0.0, 1.0);
  let coreK = smoothstep(0.3, 0.8, across);
  let sd0 = i.s + (1.0 - across) * 25.0 + fixd.z * 40.0;
  let headK = 1.0 - smoothstep(${f4(K.head0)}, ${f4(K.head1)}, sd0);
  let linkK = (1.0 - smoothstep(${f4(K.tail0)}, ${f4(K.tail1)}, sd0)) * smoothstep(${f4(K.c0)}, ${f4(K.c1)}, across + tearN.x * 0.4) * smoothstep(0.03, 0.2, L) * (1.0 - lowK);
  L *= mix(1.0, mix(${f4(K.headEdge)}, ${f4(K.headCore)}, coreK), headK);
  L *= mix(1.0, ${f4(K.tailK)}, smoothstep(${f4(K.head1)}, ${f4(K.tail1)}, sd0) * (1.0 - lowK));
  let amp = mix(${f4(K.drift)}, ${f4(K.driftLow)}, lowK) * (1.0 - smoothstep(0.5, 1.2, fp));
  L *= 1.0 + ${f4(K.pOpen)} * pw * (1.0 - lowK);

  { let rq = vec2f(q.x / 60.0, q.y / 110.0) + 0.61; let rn = textureSampleLevel(lvTex, lvSmp, rq, 3, 3.0);
    let raft = smoothstep(0.0, 0.35, rn.x + rn.z * 0.6) * smoothstep(20.0, 90.0, i.s);
    L *= mix(1.0, ${f4(K.chute)} * mix(1.15, 1.0 - ${f4(K.raft)}, raft), 1.0 - lowK); }
`
      : ''
  }  var T = lvThr(L);

  let PR = ${f4(LV.tile * LV.patch)}; let gq = (q + trav.xy * PR * 0.5) / PR;
  let sk = vec2f(gq.x - 0.57735 * gq.y, 1.1547 * gq.y); let cb = floor(sk); let cfr = sk - cb;
  let cz = 1.0 - cfr.x - cfr.y;
  let up = cz < 0.0; let sg = select(1.0, -1.0, up); let o1 = select(0.0, 1.0, up);
  let c0 = cb + o1; let c1 = cb + select(vec2f(1, 0), vec2f(0, 1), up);
  let c2 = cb + select(vec2f(0, 1), vec2f(1, 0), up);
  let cw = vec3f(cz * sg, cfr.x * sg + o1, cfr.y * sg + o1);
  var ca = c0; var cc = c1; var wa = cw.x; var wb = cw.y;
  if (cw.y > cw.x) { ca = c1; cc = c0; wa = cw.y; wb = cw.x; }
  if (cw.z > wa) { cc = ca; wb = wa; ca = c2; wa = cw.z; } else if (cw.z > wb) { cc = c2; wb = cw.z; }
  let qo = lvH(cc) - lvH(ca); let seam = (wa - wb) * PR * 0.5;
  q += lvH(ca);

  var wall = 0.0;
  let nearK = 1.0 - smoothstep(0.12, 0.3, fp);
  let th = ${f4(LV.thick)} * nearK * nearK;
  if (th > 0.02) {
    let nv = max(dot(i.n, i.v), 0.25); let tv = (i.v - i.n * dot(i.n, i.v)).xz / nv;
    let sl = vec2f(dot(fr.ga, tv), dot(fr.gs, tv)) * th * lvSt;
    let top = q + sl * 0.5; var hit = 1.0; var gap0 = 0.0; var gap1 = 0.0;
    for (var k = 0; k <= 6; k++) {
      let t = f32(k) / 6.0; let qq = (top - sl * t) * lvK;
      let hh = textureSampleLevel(lvTex, lvSmp, qq, 1, lod).x * lvSat(0.5 - (textureSampleLevel(lvTex, lvSmp, qq * qs, la, lod).x - T) / 0.3);
      gap1 = (1.0 - t) - hh;
      if (gap1 <= 0.0) {
        hit = t - (1.0 / 6.0) * (-gap1) / max(gap0 - gap1, 1e-4); hit = max(hit, 0.0); wall = t; break;
      }
      gap0 = gap1;
    }
    q = top - sl * hit;
  }
  var quv = q * lvK * qs;
${
  mv
    ? `  //
  if (amp > 0.01) { let dr = lfDrift(quv, select(0, 1, la == 5), i.t, ca.x * 1.7 + ca.y * 2.9); quv -= dr.xy * amp * lvK * qs.x;
    let dT = dr.z * ${f4(K.breathe)} * mix(1.0, ${f4(K.driftLow / Math.max(K.drift, 0.01))}, lowK) * (1.0 - smoothstep(0.5, 1.2, fp)); T -= dT; L *= exp2(dT * 2.5); }`
    : ''
}
${
  mv
    ? `  //
  var gapK = 0.0;
  if (linkK > 0.0) { let loc = textureSampleLevel(lvTex, lvSmp, quv, 0, 7.0).x - ${f4(C.avg)};
    gapK = clamp(-loc * 1.5, 0.0, 1.0);
    let dT = clamp(loc, -1.0, 1.0) * select(${f4(K.even)}, ${f4(K.evenHi)}, loc > 0.0) * linkK; T += dT; L *= exp2(-dT * 2.5); }
  //
  let join = headK * linkK;
  T -= ${f4(K.join)} * join; L *= exp2(${f4(K.join * 2.5)} * join);`
    : ''
}
  var A = textureSampleGrad(lvTex, lvSmp, quv, la, gu, gv);
${
  mv
    ? `  //
  let crossK = linkK * mix(${f4(K.cross)}, ${f4(K.crossMax)}, max(gapK, headK)) * (1.0 - smoothstep(0.6, 1.2, fp));
  let cuv = quv.yx * ${f4(K.crossS)} + 0.37;
  if (crossK > 0.01) {
    let cx = textureSampleGrad(lvTex, lvSmp, cuv, 5, gu.yx * ${f4(K.crossS)}, gv.yx * ${f4(K.crossS)}).x;
    A.x = max(A.x, cx - ${f4(K.crossB)} - (1.0 - crossK) * 1.5); }`
    : ''
}
  let B = textureSampleGrad(lvTex, lvSmp, quv, 1, gu, gv);

  let fk = 1.0 - smoothstep(0.08, 0.25, fp);
  var D = vec4f(0.5, 0, 0, 0.5);
  if (fk > 0.0) { D = mix(D, textureSampleGrad(lvTex, lvSmp, q / ${f4(LV.skinT)}, 4, gu * ${f4(LV.tile / LV.skinT)}, gv * ${f4(LV.tile / LV.skinT)}), fk); }
  var x = A.x - T + (D.x - 0.5) * ${f4(LV.jag)};

  let sj = seam + (D.x - 0.5) * 2.0 + B.z * 1.2 - 0.6;
  if (seam < 3.0) {
    x = max(x - ${f4(LV.seam)} * (1.0 - lvSat(sj / 2.0)), textureSampleLevel(lvTex, lvSmp, (q + qo) * lvK * qs, la, lod + 1.0).x - T - ${f4(LV.seam)} - max(sj, 0.0) * 0.6);
  }
  let aa = max(fp * ${f4(LV.aaK)} * mix(1.0, inverseSqrt(max(abs(dot(i.n, i.v)), 0.2)), ${f4(LV.quiet)}) * ${f4(48 / LV.tile)} * qs.x * aaW, 0.04);
  var e = lvResp(x, aa${mv ? ` * mix(${f4(K.aa)}, 1.0, lowK)` : ''});
  let cov = lvSat(0.5 + x / aa);

  let core = clamp(0.5 + 0.55 * exp2(trav.w * 2.0 + fixd.z * 1.2) + (D.w - 0.5) * 0.6 + (B.w - 0.5) * 1.0, 0.3, 2.8);
  e *= max(1.0 + (core - 1.05) * cK, 0.1) * ${f4(LV.nearCal)};
${mv ? `  f0 *= mix(${f4(K.crisp)}, 1.0, lowK);` : ''}
  let farK = smoothstep(f0, f0 * 3.0, fp * mix(1.0, inverseSqrt(max(abs(dot(i.n, i.v)), 0.25)), ${f4(LV.quiet)}));
  if (farK > 0.0) {
    var b = textureSampleGrad(lvTex, lvSmp, quv, lf, gu, gv);
${mv ? `    if (crossK > 0.01) { let cb2 = textureSampleGrad(lvTex, lvSmp, cuv, 6, gu.yx * ${f4(K.crossS)}, gv.yx * ${f4(K.crossS)}); b = max(b, cb2 * crossK * 0.6); }` : ''}
    var f = b.x * min(L / ${BASIS[0]}, 1.0);
    if (T < lvBT.x) { f = mix(b.x, b.y, lvSat((lvBT.x - T) / (lvBT.x - lvBT.y))); }
    if (T < lvBT.y) { f = mix(b.y, b.z, lvSat((lvBT.y - T) / (lvBT.y - lvBT.z))); }
    if (T < lvBT.z) { f = mix(b.z, b.w, min((lvBT.z - T) / (lvBT.z - lvBT.w), 1.0)) * max(L / ${BASIS[3]}, 1.0); }

    let bk = smoothstep(0.5, 1.4, fp) * ${f4(LV.coarse)};
    if (bk > 0.0) {
      let c = textureSampleGrad(lvTex, lvSmp, quv * 0.4 + 0.3, lf, gu * 0.4, gv * 0.4);
      var f2 = c.x * min(L / ${BASIS[0]}, 1.0);
      if (T < lvBT.x) { f2 = mix(c.x, c.y, lvSat((lvBT.x - T) / (lvBT.x - lvBT.y))); }
      if (T < lvBT.y) { f2 = mix(c.y, c.z, lvSat((lvBT.y - T) / (lvBT.y - lvBT.z))); }
      if (T < lvBT.z) { f2 = mix(c.z, c.w, min((lvBT.z - T) / (lvBT.z - lvBT.w), 1.0)) * max(L / ${BASIS[3]}, 1.0); }
      f = mix(f, f2, bk);
    }

    var ef = max(f, 0.0) * ${f4(LV.peak)} * max(mix(1.0, core, 0.5 * cK), 0.1);
    ef = L * pow(max(ef, 1e-4) / max(L, 1e-3), fc) * (1.0 - 0.5 * (fc - 1.0)) * ${f4(LV.farCal)};

    e = mix(e, ef, farK);
  }

  let motW = 1.0 - smoothstep(0.1, 0.5, fp);
  if (motW > 0.0 && e > 0.001 && ${f4(LV.mot)} > 0.0) {
    let mq = (q * vec2f(1.0, 0.6)) / ${f4(LV.motL)};
    let mm = textureSampleGrad(lvTex, lvSmp, mq, 4, gu * ${f4(LV.tile / LV.motL)}, gv * ${f4(LV.tile / LV.motL)}).x - 0.5;
    e *= max(mix(1.0, ${f4(1 + LV.motK)} + mm * ${f4(LV.mot * 3)} - ${f4(LV.fleck)} * smoothstep(0.22, 0.34, mm), motW), 0.05);
  }
  e *= smoothstep(0.0, 0.03, L);

  let rimG = exp(min(x, 0.0) / ${f4(LV.halo)}) * (1.0 - cov) * (1.0 - farK) * smoothstep(0.02, 0.3, L);
  var glow = e * bGain * max(i.gain, 0.0) * ${f4(LV.gainK)};
${
  mv
    ? `  //
  let inner = mix(coreK, smoothstep(0.0, 0.8, fr.br.x / max(fr.br.y, 3.0) + fixd.y * 0.4), lowK);
  let rng = mix(1.0, ${f4(K.lowRange)}, lowK);
  let deep = smoothstep(0.0, ${f4(K.depthW)}, x);
  let cool = smoothstep(${f4(K.head0)}, ${f4(K.tail1)}, sd0) * (1.0 - lowK);
  let stops = (mix(-${f4(K.edgeRed)}, ${f4(K.warm)}, inner) + ${f4(K.contrast)} * clamp(log2(max(glow, 0.05) / ${f4(K.pivot)}), -2.0, 2.0) + ${f4(K.depthK)} * (deep - 0.5) * (1.0 - farK)) * rng
    + ${f4(K.pGain)} * pw * (1.0 - lowK) + ${f4(K.joinG)} * headK * (0.4 + 0.6 * coreK) - ${f4(K.coolRed)} * cool;
  glow *= exp2(select(stops, stops * smoothstep(0.3, 1.0, glow), stops > 0.0));
  glow = glow / sqrt(1.0 + glow * glow / ${f4(K.cap * K.cap)});

  let hue = clamp(${f4(LV.g0 + K.hue0)} + ${f4(K.hueK)} * (log2(max(glow, 0.05)) - 0.5) + ${f4(K.hueI)} * (inner - 0.5) * rng, 0.04, 0.2);
  let hb = 1.2 * hue * hue + ${f4(LV.b0)};
  o.emit = vec3f(1.0, hue, hb) * (glow / (0.2126 + 0.7152 * hue + 0.0722 * hb)) +`
    : '  o.emit = lvGlow(glow) +'
} lvGlow(0.25) * (rimG * (0.35 + 1.2 * wall)) * ${f4(LV.haloK)} * max(i.gain, 0.0);

  let g2 = (A.zw * ${f4(LV.bump)} + D.yz * ${f4(LV.skinK)}) * lvSt;
  let gw = vec3f(fr.ga.x * g2.x + fr.gs.x * g2.y, 0.0, fr.ga.y * g2.x + fr.gs.y * g2.y) * (1.0 - 0.8 * cov);
  o.n = normalize(i.n - (gw - i.n * dot(gw, i.n)));
  let glass = smoothstep(0.55, 0.95, B.z * 0.6 + D.x * 0.6 + (B.x - 0.6)) * (1.0 - smoothstep(0.1, 0.5, fp) * 0.8);
  o.albedo = vec3f(${LV.crustC.map(f4).join(',')}) * ${f4(LV.crust)} * (1.0 + (B.y - 0.5) * ${f4(LV.skinTone)}) * mix(1.0, 0.7 + 0.6 * D.x, fk);
  o.rough = mix(0.95, ${f4(LV.gloss)}, glass);
  o.occ = clamp(0.45 + B.x * 0.8 + (D.x - 0.5) * 0.6, 0.35, 1.0);
  return o;
}
`;
}
const lvDeclFor = (F, mv) =>
  '@in texA lvTex; @in smp lvSmp;\n' + (F ? '@in texA lvFlow;\n' : '') + (mv ? '@in texA lvDrift;\n' : '');

async function lvKernel(dev, code, res, n) {
  const m = dev.createShaderModule({ code });
  let p;
  try {
    p = await dev.createComputePipelineAsync({ layout: 'auto', compute: { module: m, entryPoint: 'main' } });
  } catch (e) {
    throw new Error('lava: ' + (await m.getCompilationInfo()).messages.map((x) => x.message).join('; '));
  }
  return (r = res, z = 1, s = n) => {
    const bg = dev.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: r.map((x, k) => ({ binding: k, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
    });
    const e = dev.createCommandEncoder(),
      c = e.beginComputePass();
    c.setPipeline(p);
    c.setBindGroup(0, bg);
    c.dispatchWorkgroups(Math.ceil(s / 8), Math.ceil(s / 8), z);
    c.end();
    dev.queue.submit([e.finish()]);
  };
}

function lvFallback() {
  const n = 256,
    v = new Float32Array(n * n);
  let s = 7;
  const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let p = 4; p <= 64; p *= 2) {
    const g = Float32Array.from({ length: p * p }, R);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = (x / n) * p,
          w = (y / n) * p,
          i = u | 0,
          j = w | 0;
        let a = u - i,
          b = w - j;
        a = a * a * (3 - 2 * a);
        b = b * b * (3 - 2 * b);
        const G = (c, d) => g[((j + d) % p) * p + ((i + c) % p)];
        v[y * n + x] +=
          ((G(0, 0) * (1 - a) + G(1, 0) * a) * (1 - b) + (G(0, 1) * (1 - a) + G(1, 1) * a) * b - 0.5) * (16 / p);
      }
  }
  const h = v.map((x) => Math.min(1, Math.max(0, 0.5 - x / 6)));
  return { n, size: LV.tile, open: v, height: h, tone: h, skin: h, skinTone: h };
}

const dropper = (tex, ft, dt) => () => {
  tex.destroy();
  ft?.destroy();
  dt?.destroy();
};
export async function createLava(device, opts = {}) {
  if (opts.look) Object.assign(LV, opts.look);
  K = { ...FLOW, ...opts.motion };
  PULSE = resolvePulses(opts.shots);
  const Dt = opts.data || lvFallback(),
    F = opts.flow || null;
  const level = opts.level > 0 ? +opts.level : LV.level;
  if (Dt.size) LV.tile = opts.tile || Dt.size;
  const n = Dt.n,
    C = lvCurve(Dt.open),
    bt = BASIS.map(C.at);
  const two = !!(F && F.braid && Dt.fine),
    NL = two ? 7 : 5,
    mv = two && !!F.win;
  const raw = new Float32Array(n * n * (two ? 6 : 5));
  [Dt.open, Dt.height, Dt.tone, Dt.skin, Dt.skinTone, ...(two ? [Dt.fine] : [])].forEach((a, k) =>
    raw.set(a, k * n * n),
  );
  const sb = device.createBuffer({ size: raw.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(sb, 0, raw);
  const mips = Math.log2(n) + 1;
  const tex = device.createTexture({
    size: [n, n, NL],
    format: 'rgba16float',
    mipLevelCount: mips,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST,
  });
  const mip = (m) => tex.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 });
  const gen = await lvKernel(
    device,
    `
@group(0) @binding(0) var<storage, read> R: array<f32>; @group(0) @binding(1) var O: texture_storage_2d_array<rgba16float, write>;
const N = ${n};
fn g(k: i32, c: vec2i) -> f32 { let w = (c + N) % N; return R[k * N * N + w.y * N + w.x]; }
fn gr(k: i32, c: vec2i, s: f32) -> vec2f { let d = vec2f(g(k, c + vec2i(1, 0)) - g(k, c - vec2i(1, 0)), g(k, c + vec2i(0, 1)) - g(k, c - vec2i(0, 1))) * s
  + 0.4 * vec2f(g(k, c + vec2i(3, 0)) - g(k, c - vec2i(3, 0)), g(k, c + vec2i(0, 3)) - g(k, c - vec2i(0, 3))) * s / 3.0; return d * inverseSqrt(1.0 + dot(d, d) * 0.5); }
fn hs(c: vec2i, p: vec2i, s: u32) -> f32 { let w = vec2u((c % p + p) % p); var h = (w.x * 1597334677u) ^ (w.y * 3812015801u) ^ (s * 2654435769u); h = (h ^ (h >> 16u)) * 0x7feb352du; h = (h ^ (h >> 15u)) * 0x846ca68bu; return f32((h ^ (h >> 16u)) & 65535u) / 65535.0; }
fn vn(uv: vec2f, p: vec2i, s: u32) -> f32 { let q = uv * vec2f(p); let i = vec2i(floor(q)); var f = fract(q); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hs(i, p, s), hs(i + vec2i(1, 0), p, s), f.x), mix(hs(i + vec2i(0, 1), p, s), hs(i + 1, p, s), f.x), f.y) - 0.5; }
fn fb(uv: vec2f, p: i32, s: u32) -> f32 { var a = 0.0; var w = 1.1; var q = p; for (var k = 0; k < 5; k++) { a += vn(uv, vec2i(q), s + u32(k)) * w; w *= 0.5; q *= 2; } return a; }
fn rs(x: f32) -> f32 { return select(0.0, ${f4(LV.rim)} + ${f4(1 - LV.rim)} * (1.0 - exp(-max(x, 0.0) / ${f4(LV.ramp)})), x > 0.0); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy); let uv = (vec2f(id.xy) + 0.5) / f32(N); let v = g(0, c);
  textureStore(O, c, 0, vec4f(v, v * v, gr(1, c, ${f4((n / 1024) * 22)})));
  textureStore(O, c, 1, vec4f(g(1, c), g(2, c), clamp(0.5 + fb(uv, 6, 11u) * 1.4 + (g(1, c) - 0.5), 0.0, 1.0), clamp(0.5 + (vn(uv, vec2i(24, 14), 21u) + vn(uv, vec2i(64, 44), 22u) * 0.7 + vn(uv, vec2i(160, 120), 23u) * 0.5) * 1.3, 0.0, 1.0)));
  let t = vec4f(${bt.map(f4).join(',')});
  textureStore(O, c, 2, vec4f(rs(v - t.x), rs(v - t.y), rs(v - t.z), rs(v - t.w)));
  textureStore(O, c, 3, vec4f(fb(uv, 3, 31u), fb(uv, 4, 41u), fb(uv, 5, 51u), fb(uv, 3, 61u)));
  textureStore(O, c, 4, vec4f(g(3, c), gr(3, c, ${f4((n / 1024) * 30)}), g(4, c)));
  ${two ? `let w = g(5, c); let hg = vec2f(g(5, c + vec2i(8, 0)) - g(5, c - vec2i(8, 0)), g(5, c + vec2i(0, 8)) - g(5, c - vec2i(0, 8))) * -0.6; textureStore(O, c, 5, vec4f(w, w * w, mix(gr(1, c, ${f4((n / 1024) * 22)}), hg * inverseSqrt(1.0 + dot(hg, hg)), 0.5)));` + ' textureStore(O, c, 6, vec4f(rs(w - t.x), rs(w - t.y), rs(w - t.z), rs(w - t.w)));' : ''}
}`,
    null,
    n,
  );
  gen([sb, mip(0)]);
  const dn = await lvKernel(
    device,
    `@group(0) @binding(0) var S: texture_2d_array<f32>; @group(0) @binding(1) var O: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let d = textureDimensions(O); if (id.x >= d.x || id.y >= d.y) { return; } let c = vec2i(id.xy) * 2; let l = i32(id.z);
  textureStore(O, c / 2, l, 0.25 * (textureLoad(S, c, l, 0) + textureLoad(S, c + vec2i(1, 0), l, 0) + textureLoad(S, c + vec2i(0, 1), l, 0) + textureLoad(S, c + 1, l, 0))); }`,
  );
  for (let m = 1; m < mips; m++) dn([mip(m - 1), mip(m)], NL, n >> m);
  device.queue.onSubmittedWorkDone().then(() => sb.destroy());
  const dt = mv
    ? device.createTexture({
        size: [n >> 2, n >> 2, 2],
        format: 'rgba16float',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      })
    : null;
  if (mv)
    [Dt.open, Dt.fine].forEach((a, l) => {
      const w = n >> 2,
        h = (Dt._drift && Dt._drift[l]) || toHalf(splitRafts(a, n, K.rafts, 3 + l, w));
      device.queue.writeTexture({ texture: dt, origin: [0, 0, l] }, h, { bytesPerRow: w * 8 }, [w, w]);
    });
  const smp = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: opts.anisotropy || 4,
  });
  const bindings = [
    { name: 'lvTex', type: 'texture_2d_array<f32>', resource: tex.createView({ dimension: '2d-array' }) },
    { name: 'lvSmp', type: 'sampler', resource: smp },
  ];
  let ft = null;
  if (F) {
    ft = device.createTexture({
      size: [F.n, F.n, mv ? 4 : F.braid ? 3 : 2],
      format: 'rgba32float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    (mv ? [F.a, F.b, F.braid, F._flowLayer || flowLayer(F)] : F.braid ? [F.a, F.b, F.braid] : [F.a, F.b]).forEach(
      (a, l) => device.queue.writeTexture({ texture: ft, origin: [0, 0, l] }, a, { bytesPerRow: F.n * 16 }, [F.n, F.n]),
    );
    bindings.push({
      name: 'lvFlow',
      type: 'texture_2d_array<f32>',
      resource: ft.createView({ dimension: '2d-array' }),
    });
  }
  if (dt)
    bindings.push({
      name: 'lvDrift',
      type: 'texture_2d_array<f32>',
      resource: dt.createView({ dimension: '2d-array' }),
    });
  const em = lvEmission(level),
    body = em + lvBody(C, F, two);
  const base = { ...LV };
  const regen = (o) => {
    Object.assign(LV, base, o);
    const r = lvEmission(level) + lvBody(C, F, two);
    Object.assign(LV, base);
    return r;
  };
  return {
    regen,
    bindings,
    wgsl: lvDeclFor(F, mv) + body,
    lavaWgsl: body,
    lvEmissionWgsl: em,
    level,
    destroy: dropper(tex, ft, dt),
  };
}

export const lavaWgsl = lvEmissionWgsl + lvBody(lvCurve(lvFallback().open), null);
export const wgsl = lvDeclFor(null) + lavaWgsl;
