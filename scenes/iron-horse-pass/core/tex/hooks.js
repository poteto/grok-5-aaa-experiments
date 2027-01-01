import { TEX_WGSL, FADE1 } from './wgsl.js';
//
//
//
//

export const LOOK = {
  sun: 1.5, //
  sky: 0.7, //
  cav: 0.8, //
  cavSun: 0.8, //
  tone: 1.1, //
  toneSky: 0.9, //
  rock: 1.2,
  ground: 1.3,
  rockFar: 0.8, //
  rockEnd: 0.06, //
  shade: 0.85, //
  busy: 0.6, //
  far0: 0.012,
  far1: 0.03,
  farK: 2.0, //
  gndTrim: 0.04,
  drift: 1.7, //
  calmShot: 0.7, //
  stone: 1.25, //
  lift: 0.25, //
  edge: 1.0, //
  calm: 0.35, //
};
const f = (v) => (+v).toFixed(4);

const common = () => /*wgsl*/ `
var<private> thA: vec4f = vec4f(0.0);   // shares: rock, talus, turf, scree
var<private> thB: vec2f = vec2f(0.0);   // shares: litter, soil
var<private> thOn: f32 = 0.0;
var<private> thS: f32 = 0.0;            // share of direct light
var<private> thN: vec3f = vec3f(0.0, 1.0, 0.0);
var<private> thG: vec3f = vec3f(0.0, 1.0, 0.0);
var<private> thL: vec3f = vec3f(0.0, 1.0, 0.0);
var<private> thP: vec3f = vec3f(0.0);
var<private> thGrn: f32 = 0.0;
var<private> thAlb: vec3f = vec3f(0.0);
var<private> thD: vec3f = vec3f(0.0);   // offset from the shaded position to where it is drawn
var<private> thBusy: f32 = 0.0;         // how much structure the surface already has
var<private> thEdge: f32 = 0.0;         // nearness to an existing edge of the rock
var<private> thPre: TexS;               // detail fetched early, to shape the old textures
var<private> thPreM: u32 = 99u;
var<private> thSite: vec4f = vec4f(0.0);   // x wetness of the site (-1 dry rise .. 1 lush), yz fall line, w 1 where known
var<private> thKept: f32 = 0.0;            // worked ground beside the line carries no shrub colonies
var<private> thRkK: f32 = 0.0;             // whether outcrops may break through here
fn thLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn thLight(amb: vec3f, dir: vec3f, p: vec3f, n: vec3f, g: vec3f, L: vec3f) {
  let a = thLum(max(amb, vec3f(0.0))); let d = thLum(max(dir, vec3f(0.0)));
  thS = d / max(a + d, 1e-6); thP = p; txFace = g; thN = n; thG = g; thL = L;
}
// green-ness of an albedo: turf against grey stone
fn thGreen(alb: vec3f) -> f32 { let g = (alb.g - alb.b) / max(alb.g, 1e-3); return smoothstep(0.22, 0.4, g); }
fn thSet(r: f32, t: f32, g: f32, s: f32, l: f32, e: f32) { thA = vec4f(r, t, g, s); thB = vec2f(l, e); thOn = 1.0; }
fn thMix(r: f32, t: f32, g: f32, s: f32, l: f32, e: f32, w: f32) { thA = mix(thA, vec4f(r, t, g, s), w); thB = mix(thB, vec2f(l, e), w); thOn = 1.0; }
// where the vertex normal strays far from the drawn facet, follow the facet so the projection does not stretch
fn thGuard(g: vec3f, dx: vec3f, dy: vec3f) -> vec3f {
  let x = cross(dx, dy); let l = length(x); if (l < 1e-14) { txFace = g; return g; }
  var f = x / l; if (dot(f, g) < 0.0) { f = -f; } txFace = f;
  return normalize(mix(f, g, smoothstep(0.6, 0.85, dot(f, g))));
}
fn thSoft(x: f32) -> f32 { return x / (1.0 + abs(x) * 0.9); }
fn thFoot(p: vec3f) -> f32 { let m = frame.viewProjNJ; return distance(p + thD, frame.camPos.xyz) * 2.0 / (max(length(vec3f(m[0].y, m[1].y, m[2].y)), 1e-3) * frame.res.y); }
//                                                                                                     
fn thNear(p: vec3f) -> f32 {
  if (txU.a.x <= 0.0 || txU.a.w > 0.5 || txU.a.z > 0.5) { return 0.0; }
  return (1.0 - smoothstep(0.006, 0.016, thFoot(p))) * ${f(LOOK.edge)};
}
// share of the broader structure at this distance
fn thMid(p: vec3f) -> f32 {
  if (txU.a.x <= 0.0 || txU.a.w > 0.5 || txU.a.z > 0.5) { return 0.0; }
  let foot = thFoot(p); return smoothstep(${f(LOOK.far0)}, ${f(LOOK.far1)}, foot) * select(1.0, 1.0 - smoothstep(0.9 * txU.b.z, ${f(FADE1)} * txU.b.z, foot), txU.b.z < 1.0);
}
// fine signal in about -1..1 from the streamed structure, fetched once ahead of shading
fn thFetch(p: vec3f, n: vec3f, mat: u32) -> f32 {
  thPre = texSample(p + thD, n, mat); thPreM = mat;
  return clamp(thPre.h * 2.5 + thPre.cav * 0.8 + (thLum(thPre.color) - 1.0) * 2.0, -1.0, 1.0);
}
// tightens a soft mask edge and lets the fine structure bite into it
fn thCrisp(m: f32, j: f32, k: f32) -> f32 {
  let e = 4.0 * m * (1.0 - m);
  return mix(m, smoothstep(0.36, 0.64, m + j * 0.6 * e), k);
}
fn thHash(c: vec2f) -> f32 { var q = fract(vec3f(c.x, c.y, c.x) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn thNoise(p: vec2f) -> f32 {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(thHash(i), thHash(i + vec2f(1.0, 0.0)), u.x), mix(thHash(i + vec2f(0.0, 1.0)), thHash(i + vec2f(1.0, 1.0)), u.x), u.y) - 0.5;
}
// long drifts drawn out along one axis
fn thDrift(q: vec2f, S: f32) -> f32 {
  let a = q / vec2f(S, S * 4.5);
  let w = thNoise(a * 0.45 + 7.3) * 1.6;
  return thNoise(a + vec2f(w, 0.0)) + 0.5 * thNoise(a * vec2f(2.3, 1.9) + vec2f(w * 2.0, 3.1));
}
// wetness of the meadow here: the site's own, drawn out in drifts down the slope or along the drainage
fn thMeadow(w: vec3f, foot: f32) -> f32 {
  let lv = clamp(log2(max(foot, 0.01) * 22.0 / 2.0), 0.0, 4.0);
  let S0 = 2.0 * exp2(floor(lv)); let fr = fract(lv);
  let qz = w.xz; let qx = vec2f(w.z, w.x + w.y * 0.5);
  let ax = smoothstep(0.35, 0.65, abs(thSite.y) / max(abs(thSite.y) + abs(thSite.z), 1e-3));
  var n = 0.0;
  for (var i = 0; i < 2; i++) {
    let wt = select(1.0 - fr, fr, i == 1); let S = S0 * f32(1 + i);
    if (wt < 0.02) { continue; }
    var v = 0.0;
    if (ax < 0.98) { v += thDrift(qz + f32(i) * 31.0 + floor(lv) * 31.0, S) * (1.0 - ax); }
    if (ax > 0.02) { v += thDrift(qx + f32(i) * 31.0 + floor(lv) * 31.0 + 50.0, S) * ax; }
    n += v * wt;
  }
  return n * 2.6 / sqrt(fr * fr + (1.0 - fr) * (1.0 - fr));
}
fn thApply(c: vec3f) -> vec3f {
  if (thOn <= 0.0) { return c; }
  let p = thP; let foot = thFoot(p);
  if (foot > ${f(FADE1)} * txU.b.z) { return c; }
  // one material per pixel; world-fixed jitter interleaves neighbours across a blend
  let tot = thA.x + thA.y + thA.z + thA.w + thB.x + thB.y;
  if (tot < 0.02) { return c; }
  let farW = smoothstep(${f(LOOK.far0)}, ${f(LOOK.far1)}, foot);
  var j = 0.0;
  if (max(max(max(thA.x, thA.y), max(thA.z, thA.w)), max(thB.x, thB.y)) < 0.75 * tot) { j = (noise3(p * 0.11).x - 0.5) * 0.8; }
  let W = thA + vec4f(j * 0.4, 0.0, -j * 0.4, j * 0.15) * step(vec4f(0.05), thA) - (1.0 - step(vec4f(0.05), thA));
  let W2 = thB + vec2f(0.0, j * 0.3) * step(vec2f(0.05), thB) - (1.0 - step(vec2f(0.05), thB));
  var best = W.x; var mat = 0u;
  if (W.y > best) { best = W.y; mat = 1u; }
  if (W.z > best) { best = W.z; mat = 2u; }
  if (W.w > best) { best = W.w; mat = 3u; }
  if (W2.x > best) { best = W2.x; mat = 4u; }
  if (W2.y > best) { mat = 5u; }
  // green-tinted ground grows blades even where the layer mix calls it soil
  if (mat == 5u && thGrn + select(0.0, 0.5 * clamp(thPre.h * 3.0 + thPre.cav, -1.0, 1.0), thPreM == 2u) > 0.5) { mat = 2u; }
  // from afar, growth on rock shoulders and green ground both take the meadow structure
  var soft = 1.0;
  if (farW > 0.0) {
    let veg = (thAlb.g - thAlb.b) / max(thAlb.g, 1e-3);
    if (mat < 2u) {
      soft = smoothstep(0.1, 0.2, veg) * smoothstep(0.35, 0.6, thG.y) * farW;
      if (soft > 0.05 && foot > ${f(LOOK.rockEnd * 0.6)}) { mat = 2u; } else { soft = 1.0; }
    }
    if (mat == 5u && veg > 0.2) { mat = 2u; }
  }
  let gnd = mat >= 2u;
  // loose cover does not hold on steep faces
  var hold = 1.0;
  if (gnd) {
    hold = mix(smoothstep(0.45, 0.7, thG.y), smoothstep(0.3, 0.55, thG.y) * soft, farW);
    // from afar, structure goes where the ground is plain and lit
    let busy = max(thBusy, 0.5 * smoothstep(0.2, 0.45, 1.0 - dot(thN, thG)));
    hold *= mix(1.0, (1.0 - ${f(LOOK.busy)} * busy) * mix(${f(LOOK.shade)}, 1.0, smoothstep(0.05, 0.5, thS)) * select(1.0, 0.7, mat == 4u), farW);
  } else { hold = 1.0 - smoothstep(${f(LOOK.rockEnd * 0.6)}, ${f(LOOK.rockEnd)}, foot); }
  if (hold <= 0.01) { return c; }
  var S: TexS;
  if (thPreM == mat) { S = thPre; } else { S = texSample(p + thD, thG, mat); }
  if (S.w <= 0.0) { return c; }
  let K = texKnob(); let K2 = texKnob2();
  // at film distance rock stays nearly clean: a few faint fractures, mostly beside existing edges
  let rockK = ${f(LOOK.rock)} * K2.x * mix(1.0, ${f(LOOK.rockFar)} * mix(0.25, 1.0, thEdge), smoothstep(0.006, 0.014, foot));
  let k = thOn * hold * mix(saturate(tot), saturate(tot * 3.0), farW) * select(rockK, ${f(LOOK.ground)} * K2.y * mix(1.0, min(${f(LOOK.farK)} * K2.w, 4.0), farW), gnd);
  let n = thN;
  var dn = (S.dn - n * dot(S.dn, n)) * K.x * select(1.0, 0.8, mat == 2u || mat == 4u);
  var cv = S.cav * K.y; if (!gnd) { cv = min(cv, 0.12); }
  var tone = clamp(S.color - 1.0, vec3f(-0.8), vec3f(1.0)) * K.z;
  if (!gnd) {
    // rock keeps its hue: most of the tone change is neutral
    let tl = thLum(tone); tone = mix(vec3f(tl), tone, 0.6); if (tl > 0.0) { tone *= 1.0 / (1.0 + tl); }
  }

  // direct sun: change of incidence, relative to the incidence of the face
  let nl = dot(n, thL);
  let r = dot(dn, thL) / max(nl, select(0.35, 0.5, gnd));
  var sunF = thSoft(r * ${f(LOOK.sun)} * select(0.9, 0.75, gnd));

  // shade: quieter, lit from the sky on the sun's side
  let up = normalize(vec3f(thL.x, 0.0, thL.z) * 0.9 + vec3f(0.0, 1.0, 0.0));
  let skyF = thSoft(dot(dn, up) * ${f(LOOK.sky)} * 1.6 * K2.z);
  // modulation in stops, so that light and dark marks balance after tone mapping
  let D = tone * ${f(LOOK.tone)} + (sunF + cv * ${f(LOOK.cavSun)});
  let A = tone * ${f(LOOK.toneSky)} * select(1.0, 1.4, gnd) + (skyF * select(1.0, 1.3, gnd) + cv * ${f(LOOK.cav)});
  var M = mix(A, D, thS);
  var drift = vec3f(0.0); var stone = 0.0; var kf = 1.0; var Fs = 0.0;
  if (gnd && farW > 0.0) {
    // from afar clumps and stones carry their own lit side and thrown shadow, baked for the fixed sun
    let F = S.rough * 2.2 * K.x;
    let T = mix(vec3f(thLum(tone)), tone, 0.55);
    let turf = mat == 2u || mat == 4u;
    if (turf) {
      let lv = smoothstep(0.02, 0.035, foot);
      stone = smoothstep(0.45, 0.8, S.cav) * lv * thRkK;
      cv = min(cv, 0.2);
      Fs = F;
    }
    var Tm = T; var Fm = F;
    if (turf && thKept > 0.0) { Tm = mix(T, clamp(T, vec3f(-0.06), vec3f(0.1)), thKept); Fm = mix(F, clamp(F, -0.35, 0.35) * 0.6, thKept); cv *= 1.0 - 0.6 * thKept; }
    if (!turf && thKept > 0.0) { Tm = clamp(T * 1.2, vec3f(-0.2), vec3f(0.3)); Fm = clamp(F, -0.35, 0.6) * 0.8; }
    let lit = Tm * 0.9 + (Fm * 1.1 + cv * 0.6) * vec3f(1.0, 1.0, 0.95);
    let dim = Tm * 0.9 + (Fm * 0.9 + cv * 0.8);
    M = mix(M, mix(dim, lit, smoothstep(0.1, 0.6, thS)), farW);
    let t = frame.camPos.w;
    let hush = select(1.0, ${f(LOOK.calmShot)}, t > 18.5 && t < 22.3);
    kf = mix(1.0, hush * mix(0.9, 1.1, smoothstep(0.03, 0.08, foot)), farW);
    if (turf) {
      // drier and lusher grass in drifts; clumps of the sward break up their edges
      let wet = thSite.x * 0.7 + 0.1 + thMeadow(p + thD, foot) * 0.8 + clamp(S.h * 2.5, -0.6, 0.6);
      let lush = smoothstep(0.18, 0.32, wet); let dry = smoothstep(0.18, 0.32, -wet);
      drift = (vec3f(-0.22, -0.1, -0.16) * lush + vec3f(0.14, 0.1, 0.0) * dry) * ${f(LOOK.drift)} * mix(0.6, 2.3, smoothstep(0.06, 0.3, foot)) * K.z * farW * S.w * hold * thOn * mix(1.0, hush, 0.5) * K2.w;
    }
  }
  var x = clamp(M * k * kf, vec3f(-1.6), vec3f(1.2));
  if (gnd) { x -= 0.12 * x * x * farW; }
  // in bright light the tone curve swallows the light marks, so lift both sides there to hold the mean
  let ex = thLum(c) * frame.tm.y;
  let lift = ${f(LOOK.lift)} * K.w * (1.0 + 1.0 - smoothstep(0.004, 0.012, foot)) * smoothstep(0.1, 0.8, ex) * select(1.0, 0.0, gnd);
  var y = x + lift * x * x;
  if (gnd) { y -= ${f(LOOK.gndTrim)} * k * (1.0 - smoothstep(0.006, 0.02, foot)); }
  // keep the warmth of sunlit rock under strong modulation
  if (!gnd) { y += vec3f(0.04, 0.0, -0.05) * abs(x.y) * thS; }
  var o = c * exp(y + drift);
  if (mat == 2u && thPreM == 2u && thGrn < 1.0) { let e = (1.0 - thGrn) * (1.0 - farW) * S.w; o *= mix(vec3f(1.0), vec3f(0.92, 1.0, 0.72), e); }
  if (stone > 0.0) {
    // outcrops take the grey of the boulders nearby, keeping the warmth of the light
    let g = clamp(log(vec3f(0.150, 0.146, 0.140) * ${f(LOOK.stone)} / max(thAlb, vec3f(0.02))), vec3f(-0.6), vec3f(0.6));
    let gl = thLum(g);
    o = mix(o, c * exp(g - gl * 0.6 + Fs * mix(0.35, 0.75, thS)), stone * hold * thOn * farW);
  }
  return o;
}
fn thOut(c: vec3f, p: vec3f, pp: vec3f) -> GOut { if (txFeedback()) { return GOut(txFb, txFb2); } return makeOut(c, p, pp); }
`;

//
const ATLAS = /*wgsl*/ `
fn thVal(uv: vec2f, l: f32) -> f32 {
  var v = 0.0;
  if (fu.a.x > 0.5) { v = thLum(textureSampleLevel(fCol, fS, uv, l).rgb); }
  if (fu.a.y > 0.5) { let t = textureSampleLevel(fLit, fS, uv, l); v += 0.5 * t.g + 0.4 * t.b; }
  return v;
}
fn thAtlas(uv: vec2f, ux: vec2f, uy: vec2f, p: vec3f) {
  if (txU.a.x <= 0.0 || txU.a.w > 0.5 || txU.a.z > 0.5 || fu.b.x > 2.5 || (fu.a.x < 0.5 && fu.a.y < 0.5)) { return; }
  let foot = thFoot(p);
  if (foot < 0.006 || foot > 0.2) { return; }
  var dim = vec2f(textureDimensions(fLit)); if (fu.a.x > 0.5) { dim = vec2f(textureDimensions(fCol)); }
  let tpp = sqrt(length(ux * dim) * length(uy * dim));
  let l = max(log2(max(tpp, 1e-3)), 0.0);
  let o = exp2(l) * 3.0 / dim;
  let a = thVal(uv + o, l + 1.0); let b = thVal(uv - o, l + 1.0);
  let c = thVal(uv + vec2f(o.x, -o.y), l + 1.0); let d = thVal(uv - vec2f(o.x, -o.y), l + 1.0);
  thEdge = max(thEdge, smoothstep(0.08, 0.3, max(max(a, b), max(c, d)) - min(min(a, b), min(c, d))));
}
`;

//
function editor(code) {
  const E = { s: code, miss: [] };
  E.rep = (a, b, need = false) => {
    const hit = typeof a === 'string' ? E.s.includes(a) : a.test(E.s);
    if (!hit) {
      if (need) throw new Error('anchor ' + a);
      E.miss.push(String(a).slice(0, 40));
      return false;
    }
    E.s = E.s.replace(a, typeof b === 'function' ? b : () => b);
    return true;
  };
  E.after = (a, b, need) => E.rep(a, (m) => m + ' ' + b, need);
  E.before = (a, b, need) => E.rep(a, (m) => b + ' ' + m, need);
  return E;
}

const BW =
  /fn bwLook\(amb: vec3f, dir: vec3f, alb: vec3f, p: vec3f, n: vec3f, bn: vec3f, ao: f32, w: f32, sys: f32\) -> vec3f \{/;
function recordBW(E, extra = '') {
  E.rep(
    BW,
    `fn bwLook(amb: vec3f, dir: vec3f, alb: vec3f, p: vec3f, n: vec3f, bn: vec3f, ao: f32, w: f32, sys: f32) -> vec3f {
  thLight(amb, dir, p, n, bn, thKey()); txFace = bn; thAlb = alb; ${extra}
  return thBW(amb, dir, alb, p, n, bn, ao, w, sys);
}
fn thBW(amb: vec3f, dir: vec3f, alb: vec3f, p: vec3f, n: vec3f, bn: vec3f, ao: f32, w: f32, sys: f32) -> vec3f {`,
    true,
  );
}
const KEY = `var<private> thK: vec3f = vec3f(0.0);
fn thKey() -> vec3f { return select(frame.sunDir.xyz, thK, dot(thK, thK) > 0.5); }
`;

function flint(E) {
  const s = E.s;
  recordBW(E);
  let pick = `let tg = max(turf, thGreen(alb) * 0.9); thSet((1.0 - tg) * (1.0 - tb), (1.0 - tg) * tb, tg, 0.0, 0.0, 0.0);`;
  let tb = s.includes('if (fu.d.z > 0.0)') ? 'step(fu.a.x, 0.5)' : 'step(fu.a.x, 0.5)';
  if (s.includes('var chGrain')) tb = '0.0';
  const hasAux = /var aux = i\.aux/.test(s);
  if (hasAux && s.includes('var drLitter')) {
    tb = '1.0';
    pick = `if (aux.y > 0.01) { thSet(0.0, 0.0, aux.z, 0.0, 0.3 * (1.0 - aux.z), 0.7 * (1.0 - aux.z)); } else { thSet(0.0, 1.0, 0.0, 0.0, 0.0, 0.0); }`;
  }
  if (s.includes('var tlRubble')) tb = '1.0';
  if (hasAux && s.includes('var tlRubble')) {
    tb = '1.0';
    const bed = s.includes('if (fu.d.z > 0.0)') ? 'aux.z <= 0.5 && (aux.z > 0.1 || fu.d.z <= 0.0)' : 'aux.z <= 0.5';
    pick = `let tg = thGreen(alb); if (${bed}) { thSet(0.0, 0.0, tg, 1.0 - tg, 0.0, 0.0); } else { thSet(0.0, 1.0, 0.0, 0.0, 0.0, 0.0); }`;
  }
  E.after('let ndx = dpdx(i.n); let ndy = dpdy(i.n);', 'thEdge = smoothstep(0.01, 0.08, length(ndx) + length(ndy));');
  if (
    s.includes('let ux0 = dpdx(uv); let uy0 = dpdy(uv);') &&
    s.includes('var fCol') &&
    s.includes('var fLit') &&
    s.includes('if (fu.a.x > 0.5) { let t = textureSampleGrad(fCol, fS, uv, ux, uy);')
  ) {
    E.after('let ux0 = dpdx(uv); let uy0 = dpdy(uv);', 'thAtlas(uv, ux0, uy0, p);');
    E.s += ATLAS;
  }
  //
  const keep = `(1.0 - ${f(LOOK.calm)} * thNear(I.p) * (1.0 - smoothstep(0.0006, 0.0016, thFoot(I.p))))`;
  E.rep(
    'let k0 = mix(0.7, 1.12, gs) * (1.0 - smoothstep(0.08, 0.25, I.fw));',
    `let k0 = mix(0.7, 1.12, gs) * (1.0 - smoothstep(0.08, 0.25, I.fw)) * ${keep};`,
  );
  E.rep(
    'let k = mix(0.55, 1.0, smoothstep(0.78, 0.92, I.rough)) * fade * I.aux.x;',
    `let k = mix(0.55, 1.0, smoothstep(0.78, 0.92, I.rough)) * fade * I.aux.x * ${keep};`,
  );
  E.after(
    /\{ let ba = min\(FL_AMB, c\); c = bwLook\([^\n]*?\); \}/,
    `{ if (fu.b.x < 2.5) { let tb = ${tb}; ${pick} thG = thGuard(gn, dx, dy); if (thFoot(p) > ${f(LOOK.far1)}) { thG = normalize(mix(gn, thG, 0.3)); thRkK = 1.0; thSite = vec4f(0.0, gn.x, gn.z + 0.15, 0.0); } c = thApply(c); } }`,
    true,
  );
}

function ledge(E) {
  recordBW(
    E,
    `thEdge = max(thEdge, smoothstep(0.05, 0.3, 1.0 - dot(n, bn)) + smoothstep(0.9, 0.6, ao)); if (thOn < 0.5) { let tg = select(thGreen(alb), saturate(BW_TURF), BW_TURF >= 0.0); thSet(1.0 - tg, 0.0, tg, 0.0, 0.0, 0.0); }`,
  );
  E.after(/let skm = lmC\([^;]*;/, 'thScr = skm * 0.8;');
  E.after(/let sk = lmC\([^;]*;/, 'thScr = sk * 0.8;');
  E.s = E.s.replace(
    /BW_TURF = turf;/g,
    'BW_TURF = turf; thSet((1.0 - turf) * (1.0 - thScr), 0.0, turf, (1.0 - turf) * thScr, 0.0, 0.0);',
  );
  E.after(/fn fgLight\([^)]*Lk: vec3f[^)]*\) -> vec3f \{/, 'thK = Lk;');
  E.after(
    /let soil = lmC\([^;]*;/,
    'thSet((1.0 - turf - soil) * (1.0 - screeK), 0.0, turf, (1.0 - turf - soil) * screeK, 0.0, soil);',
  );
  E.before(/F\.alb = mix\(F\.alb/, 'thSet(0.0, 0.0, gk, (1.0 - gk) * 0.6, 0.0, (1.0 - gk) * 0.4);');
  E.before(/S\.alb = mix\(S\.alb,/, 'thMix(0.0, 0.0, 1.0, 0.0, 0.0, 0.0, gk);');
  E.before('if (i.ch < 0) { return makeOut(', 'if (i.ch < 0) { thSet(0.0, 1.0, 0.0, 0.0, 0.0, 0.0); }');
  E.rep(/@fragment fn fs\(i: (\w+)\) -> GOut \{/, (m) => m.replace('@fragment fn fs', 'fn thInner'), true);
  const T = /fn thInner\(i: (\w+)\)/.exec(E.s)[1];
  E.s += `\nvar<private> thScr: f32 = 0.0;
@fragment fn fs(i: ${T}) -> GOut { var o = thInner(i); thG = normalize(i.n.xyz); thRkK = 1.0; thSite = vec4f(0.0, thG.x, thG.z + 0.15, 0.0); o.color = vec4f(thApply(o.color.rgb), o.color.a); if (txFeedback()) { return GOut(txFb, txFb2); } return o; }\n`;
}

//
const SITE = /*wgsl*/ `
fn thSiteAt(p: vec3f, N0: vec3f, F: BkF) {
  if (txU.a.x <= 0.0 || txU.a.w > 0.5) { return; }
  let foot = thFoot(p);
  if (foot < ${f(LOOK.far0)} || foot > ${f(FADE1)} * txU.b.z) { return; }
  let C = dgCover(p.xz, max(foot * 20.0, 8.0));
  let cav = C.c.z * 2.0 - 1.0;
  let R = dgRiver(p.z);
  let above = p.y - R.a.y; let re = abs(p.x - R.a.x) * R.b.w - R.a.z;
  var wet = 0.9 * cav + 0.8 * (C.c.w - 0.5);
  wet += R.a.w * 0.6 * (1.0 - smoothstep(4.0, 45.0, re)) * (1.0 - smoothstep(3.0, 14.0, above));
  // on the valley floor the banks' own map of dry rises and damp hollows leads
  if (F.w > 0.0) {
    let ab = F.Q.w * 16.0 - 2.0;
    let bw = (0.5 - F.Q.y) * 1.5 + 0.5 * (1.0 - smoothstep(0.8, 3.5, ab)) + 0.3 * smoothstep(0.02, 0.3, F.M.x) - 0.3 * smoothstep(5.0, 11.0, ab);
    wet = mix(wet, bw, F.w);
  }
  let cm = cfMap(p.xz);
  let wood = max(max(cm.y, cm.z), C.a.w);
  wet += 0.45 * smoothstep(0.04, 0.3, wood) * (1.0 - 0.6 * smoothstep(0.6, 0.9, wood));
  let Nb = dgBroad(p.xz, N0);
  let sl = length(Nb.xz) / max(Nb.y, 0.2);
  // steep, exposed ground dries; drifts run down the fall line there and along the valley on the floor
  wet -= 0.3 * smoothstep(0.3, 0.8, sl);
  let fall = smoothstep(0.12, 0.35, sl) * (1.0 - F.w);
  let dir = mix(vec2f(0.0, 1.0), abs(Nb.xz) / max(length(Nb.xz), 1e-3), fall);
  thSite = vec4f(clamp(wet, -0.9, 0.9), dir, 1.0);
  thRkK = (1.0 - F.w) * smoothstep(0.08, 0.25, sl) * (1.0 - smoothstep(0.2, 0.5, wood));
}
`;

function land(E) {
  E.s += `\nvar<private> thF: vec4f = vec4f(1.0, 0.0, 0.0, 0.0); var<private> thDA: vec4f; var<private> thDB: vec2f; var<private> thFl: f32 = 0.0; var<private> thEa: f32 = 0.0;\n`;
  E.after('o.veg = k.x + k.y;', 'thF = k;');
  //
  if (
    E.rep(
      'let bw = mix(0.16, 0.35, calm);',
      `let tq = thNear(p); var tj = 0.0;
  if (tq > 0.0) {
    tj = thFetch(p, N0, 2u);
    // the old tiles are read smoothed, so their texels leave no steps along the border
    let tl = 2.6; var th4 = hs;
    for (var l = 0; l < 4; l++) { if (hs[l] > -8.0) { let z = textureSampleLevel(rgDet, lSharp, uv, FL0 + l, tl).z; th4[l] = w[l] + 0.55 * (z - MEAN[l]) + 0.25; } }
    let tw = (p + thD).xz;
    let tn = thNoise(tw / 0.22) * 0.16 + thNoise(tw / 0.07 + 9.0) * 0.08;
    th4 += vec4f(0.06 + tn + tj * 0.16, 0.04 + tn * 0.6 + tj * 0.12, -tn - tj * 0.16, -tn * 0.5 - tj * 0.1);
    hs = mix(hs, th4, tq); top = max(max(hs.x, hs.y), max(hs.z, hs.w));
  }
  let bw = mix(mix(0.16, 0.35, calm), 0.07, tq);`,
    )
  ) {
    E.rep(
      'let near = (1.0 - smoothstep(0.02, 0.06, pix)) * smoothstep(0.25, 0.6, dot(V, N0));',
      'let near = (1.0 - smoothstep(0.02, 0.06, pix)) * smoothstep(0.25, 0.6, dot(V, N0)) * (1.0 - thNear(p));',
    );
    E.rep('let con = mix(1.0, 0.6, calm);', 'let con = mix(1.0, 0.6, calm) * (1.0 - 0.55 * tq);');
    E.rep(
      'let st = smoothstep(0.47, 0.56, T[2].w);',
      'var st = smoothstep(0.47, 0.56, T[2].w); if (tq > 0.0) { let sw = textureSampleLevel(rgDet, lSharp, uv, FL0 + 2, 1.5).w; st = mix(st, smoothstep(0.49, 0.56, sw + tj * 0.04), tq); }',
    );
    E.rep(
      'o.lit = clamp(mix(dot(k, sh) * 1.1, 0.95, calm)',
      'o.lit = clamp(mix(dot(k, sh) * 1.1, 0.95, max(calm, 0.3 * tq))',
    );
  }
  E.after(/alb = r\.albedo;/, 'thSet(r.rock, 0.0, 1.0 - r.rock, 0.0, 0.0, 0.0);');
  E.after(
    /rockW = mix\(rockW, rk \* \(1\.0 - bw\), near\);/,
    'thMix(rk * (1.0 - bw), 0.0, gnd * (thF.x + thF.y) * (1.0 - bw), sc * (1.0 - bw) + bw, gnd * thF.w * (1.0 - bw), gnd * thF.z * (1.0 - bw), near);',
    true,
  );
  E.after(
    /let fleck = saturate\([^;]*;/,
    'thMix(thA.x, 0.0, 0.0, 0.0, 1.0 - thA.x, 0.0, smoothstep(0.25, 0.6, cm.z + 0.25 * cn1.z * 2.5) * soft * 0.9);',
  );
  //
  E.after(/let fl = max\(smoothstep\(0\.1, 0\.5, dens[^;]*;/, 'thFl = fl;');
  E.after(
    /let lo = select\(sr, 0\.0, high \|\| close\);/,
    'thEa = 0.8 * dgShow(S.z, saturate(0.7 * SA.z + 0.4 * rimE), lo, 0.0);',
  );
  E.after(/let sh0 = dgShow\(K\.x, [^;]*;/, 'thDBusy = saturate(share * kr * 1.6 + SA.z * kr + shelf * 0.7);');
  E.s += '\nvar<private> thDBusy: f32 = 0.0;\n';
  E.before(
    /var o: DgOut;/,
    'thDA = vec4f(rock * (1.0 - 0.7 * earth), 0.0, soil * (1.0 - thFl) * (1.0 - thEa), scree + grav) * (1.0 - snow); thDB = vec2f(soil * thFl, soil * (1.0 - thFl) * thEa + rock * 0.7 * earth) * (1.0 - snow);',
  );
  E.after(
    'dgFill = G.fill * dgW;',
    'thMix(thDA.x, thDA.y, thDA.z, thDA.w, thDB.x, thDB.y, dgW); thBusy = thDBusy * dgW;',
  );
  //
  E.after(/let fl = smoothstep\(0\.3, 0\.75, cm\.z \+ 0\.15 \* nz2\.x\);/, 'thFl = max(fl * 0.8, sh * 0.6);');
  E.s = E.s.replace(/let soil = max\(1\.0 - gv - rk - tl, 0\.0\);/g, (m) => m + ' thFl = 0.0;');
  E.before(/var o: BkOut;/, '{ thDA = vec4f(rk, 0.0, soil * (1.0 - thFl), gv + tl); thDB = vec2f(soil * thFl, 0.0); }');
  E.after(/let w = F\.w;\s*(?=return BkOut)/, 'thDA = vec4f(rk, 0.0, soil, gv + tl); thDB = vec2f(0.0);');
  E.after(/high \*= 1\.0 - bkF\.w;/, 'thMix(thDA.x, thDA.y, thDA.z, thDA.w, thDB.x, thDB.y, bkF.w);');
  if (
    ['fn dgRiver(', 'fn dgCover(', 'fn dgBroad(', 'fn cfMap(', 'let bkF = bkFetch('].every((a) => E.s.includes(a)) &&
    /struct BkF \{ M: vec4f, Q: vec4f, w: f32/.test(E.s)
  ) {
    E.s += SITE;
    E.before(/if \(high > 0\.0\) \{/, 'if (thA.z + thB.x + thB.y > 0.2) { thSiteAt(p, N0, bkF); }');
  }
  const fill = E.s.includes('var col0') ? ' + col0' : '';
  const c9 = /c9W/.test(E.s) ? ' * (1.0 - c9W)' : '';
  E.before(
    /if \(high > 0\.0\) \{/,
    `thAlb = alb; thGrn = smoothstep(0.3, 0.45, (alb.g - alb.b) / max(alb.g, 1e-3)) * step(alb.r * 0.95, alb.g); thLight(alb * amb${fill}, alb * frame.sunE.rgb * d * sun, p, N, N0, frame.sunDir.xyz); thOn *= (1.0 - 0.3 * high)${c9}; `,
    true,
  );
  E.before(/return makeOut\((farAir\(col, p\)|col), p, p\);/, 'col = thApply(col);', true);
}

function drape(E) {
  E.rep(
    /return makeOut\(col \* \((groundAmbient\([^;]*?) \+ sun\), i\.w\.xyz, i\.w\.xyz\);/,
    (m, a) =>
      `{ let ta = col * ${a}; let td = col * sun; thLight(ta, td, i.w.xyz, gn, gn, L);
  let tl = ls * (1.0 - 0.5 * gs); thSet(0.0, 0.0, (1.0 - tl) * (1.0 - bs), 0.0, tl * (1.0 - bs), bs);
  return makeOut(thApply(ta + td), i.w.xyz, i.w.xyz); }`,
    true,
  );
}
function wground(E) {
  if (
    E.rep(
      'let t = select(select(so, e0, isS), gr, isG);',
      `let t0 = select(select(so, e0, isS), gr, isG);
let tq = thNear(i.w.xyz); var tj = 0.0; var t = t0;
if (tq > 0.0) { tj = thFetch(i.w.xyz, normalize(vec3f(-i.g.x, 1.0, -i.g.y)), select(select(2u, 5u, isS), 3u, isG));
  let tm = textureSampleLevel(wgT, wgS, q, select(select(1, 2, isS), 0, isG), 4.0);
  t = vec4f(mix(t0.xyz, tm.xyz, 0.45 * tq), t0.w); }`,
    )
  ) {
    E.rep('let cind = step(0.8 - 0.6 * i.g.w, gr.w);', 'let cind = step(0.8 - 0.6 * i.g.w, gr.w + tj * 0.1 * tq);');
    E.rep(
      'var alb = mix(vec3f(0.155, 0.134, 0.11) * (0.45 + 1.1 * gr.x), vec3f(0.05, 0.047, 0.044) * (0.6 + 0.8 * gr.x), cind * (1.0 - far));',
      'var alb = mix(vec3f(0.155, 0.134, 0.11) * (0.45 + 1.1 * t.x), vec3f(0.05, 0.047, 0.044) * (0.6 + 0.8 * t.x), cind * (1.0 - far));',
    );
    E.rep('* (0.4 + 1.3 * e0.x);', '* (0.4 + 1.3 * t.x);');
    E.rep(
      'let veg = smoothstep(0.12, 0.4, so.w + (grow - 0.6) * 0.5) ;',
      'let veg = thCrisp(smoothstep(0.12, 0.4, so.w + (grow - 0.6) * 0.5), tj, tq);',
    );
    E.rep('let tone = 0.45 + 1.1 * so.x;', 'let tone = 0.45 + 1.1 * t.x;');
    E.rep('mix(0.35, 1.25, smoothstep(0.3, 0.8, so.z))', 'mix(0.35, 1.25, smoothstep(0.3, 0.8, t.z))');
  }
  E.rep(
    'let lit = max(0.1, 1.0 + (t.y / 0.4 - 1.0) * (1.0 + 0.8 * smoothstep(0.02, 0.08, fp)));',
    'let lit = max(0.1, 1.0 + (t.y / 0.4 - 1.0) * (1.0 + 0.8 * smoothstep(0.02, 0.08, fp)) * mix(1.0, 0.8, thMid(i.w.xyz) * f32(isG)));',
  );
  E.rep(
    'var alb = mix(vec3f(0.155, 0.134, 0.11) * (0.45 + 1.1 * t.x), vec3f(0.05, 0.047, 0.044) * (0.6 + 0.8 * t.x), cind * (1.0 - far));',
    'let tmid = thMid(i.w.xyz); var alb = mix(vec3f(0.155, 0.134, 0.11) * (0.45 + 1.1 * mix(t.x, 0.5, 0.25 * tmid)), vec3f(0.05, 0.047, 0.044) * (0.6 + 0.8 * t.x), cind * (1.0 - far));',
  );
  E.before(
    'return makeOut(c, i.w.xyz, i.w.xyz);',
    'thKept = 1.0; thAlb = select(vec3f(0.12, 0.12, 0.07), vec3f(0.15, 0.136, 0.117), isG); thLight(A, E * lam * lit, i.w.xyz, gn, gn, L); let tsoil = isS && thFoot(i.w.xyz) < 0.012; thSet(0.0, 0.0, select(0.8, 0.0, isG || tsoil), select(0.0, 1.0, isG), 0.0, select(select(0.2, 1.0, tsoil), 0.0, isG)); c = thApply(c);',
    true,
  );
}
function river(E) {
  E.after(
    /var col = alb \* \(frame\.sunE\.rgb \* nl \* sh \* 0\.62 \+ sky \* form \* ao \+ bounce\);/,
    'thLight(sky * form * ao + bounce, frame.sunE.rgb * nl * sh * 0.62, p, N, gn, L); thSet(0.0, 1.0, 0.0, 0.0, 0.0, 0.0); thOn = 1.0 - 0.6 * wet; col = thApply(col);',
    true,
  );
}

function ascent(E) {
  if (
    E.rep(
      'let val = t.b * 2.0;',
      `let tq = select(0.0, thNear(i.w), mat == 2u); var tj = 0.0;
    if (tq > 0.0) { tj = thFetch(i.w, gn, 1u); n = normalize(mix(n, gn, 0.25 * tq)); }
    let val = mix(t.b * 2.0, 1.0, 0.25 * tq);`,
    )
  ) {
    E.rep(
      'let l1 = smoothstep(0.0, 0.1, g.r - (1.05 - 0.75 * age * expo));',
      'let l1 = thCrisp(smoothstep(0.0, 0.1, g.r - (1.05 - 0.75 * age * expo)), tj, tq);',
    );
    E.rep(
      'let l2 = smoothstep(0.0, 0.1, g.g - (1.1 - 0.7 * age * expo));',
      'let l2 = thCrisp(smoothstep(0.0, 0.1, g.g - (1.1 - 0.7 * age * expo)), tj, tq);',
    );
  }
  E.rep(
    /c = alb \* \((i\.l\.rgb \* occ[^;]*?) \+ (E \* ndl \* mix\(0\.6, 1\.0, occ\))\);/,
    (m, a, d) => `c = alb * (${a} + ${d});
    if (mat == 2u || mat == 7u || mat == 10u || mat == 6u) {
      thLight(${a}, ${d}, i.w, n, gn, L);
      if (mat == 2u) { thSet(0.0, 1.0, 0.0, 0.0, 0.0, 0.0); } else if (lay == 2u) { thSet(0.0, 0.0, 0.0, 0.0, 0.0, 1.0); } else { thSet(0.0, 0.0, 0.0, 1.0, 0.0, 0.0); }
      thOn = select(1.0 - smoothstep(0.03, 0.08, thFoot(i.w)), 1.0, mat != 2u && thFoot(i.w) > ${f(LOOK.far0)});
      if (mat != 2u && thFoot(i.w) > ${f(LOOK.far0)}) { thKept = 1.0; thOn = smoothstep(${f(LOOK.far0)}, ${f(LOOK.far1)}, thFoot(i.w)) * 0.8 + (1.0 - smoothstep(${f(LOOK.far0)}, ${f(LOOK.far1)}, thFoot(i.w))); }
    }`,
    true,
  );
  //
  E.after(
    /let hv = normalize\(L \+ V\); c \+= E \* pow\([^;]*;/,
    `if (mat <= 1u && i.q.w < 2.0) { let tf = thFoot(i.w); if (tf > ${f(LOOK.far0)}) {
    thKept = 1.0 - smoothstep(0.04, 0.07, tf); thLight(vec3f(0.3), vec3f(i.l.w), i.w, vec3f(0.0, 1.0, 0.0), vec3f(0.0, 1.0, 0.0), L); thSet(0.0, 0.0, 1.0, 0.0, 0.0, 0.0);
    thOn = 1.0 * smoothstep(${f(LOOK.far0)}, ${f(LOOK.far1 * 1.5)}, tf); } }`,
  );
  E.before('return makeOut(c, i.w, i.pw);', 'c = thApply(c);', true);
}
function solids(E) {
  if (
    E.rep(
      'let grain = mix(1.0, 0.45 + 1.1 * g2.w, near) * mix(1.0, 0.65 + 0.7 * g3.w, fine);',
      `let tq = select(0.0, thNear(i.w), kind == 14u); var tj = 0.0;
  if (tq > 0.0) { tj = thFetch(i.w, n, 1u); s.n = normalize(mix(s.n, n, 0.15 * tq)); }
  let grain = mix(mix(1.0, 0.45 + 1.1 * g2.w, near) * mix(1.0, 0.65 + 0.7 * g3.w, fine), 1.0, 0.2 * tq);`,
    )
  ) {
    E.rep(
      '(vec3f(g3.z, g3.x, g3.y) - 0.5) * 1.2 * fine;',
      '(vec3f(g3.z, g3.x, g3.y) - 0.5) * 1.2 * fine) * (1.0 - 0.3 * tq);',
    );
    E.rep('let bump = (vec3f(g2.x', 'let bump = ((vec3f(g2.x');
    //
    E.rep(
      /let grow = saturate\(smoothstep\(0\.52, 0\.62, ([^;]*)\) \);/,
      (m, a) =>
        `var grow = saturate(smoothstep(0.52, 0.62, ${a})); if (tq > 0.0) { grow = mix(grow, smoothstep(0.53, 0.61, ${a} + tj * 0.03), tq); }`,
    );
  }
  E.rep(
    'return makeOut(matLight(s, i.w), i.w, i.w);',
    `{ var tc = matLight(s, i.w);
  if (kind == 14u) { let ta = s.albedo * ambient(i.w, s.n) * s.ao; thLight(min(ta, tc), max(tc - ta, vec3f(0.0)), i.w, s.n, n, frame.sunDir.xyz); thSet(0.0, 1.0, 0.0, 0.0, 0.0, 0.0); thOn = 1.0 - smoothstep(0.03, 0.08, thFoot(i.w)); tc = thApply(tc); }
  return makeOut(tc, i.w, i.w); }`,
    true,
  );
}

const KINDS = [
  ['ascent', (s) => s.includes('struct AVo') && s.includes('fn aBump('), ascent],
  ['solids', (s) => s.includes('struct CSV') && s.includes('fn matLight('), solids],
  ['land', (s) => s.includes('var rockW') && s.includes('struct LVO'), land],
  [
    'flint',
    (s) =>
      s.includes('c = bwLook(ba, c - ba, alb, p, n, flSafe(') ||
      s.includes('var c = flShadeX(Sf, Lt, kn, dOnly, vec4f(AX, cw));'),
    flint,
  ],
  ['ledge', (s) => s.includes('fn lgLight(') && /@fragment fn fs\(i: LgVO\)/.test(s), ledge],
  ['drape', (s) => s.includes('var cdT') && s.includes('struct DV'), drape],
  ['wground', (s) => s.includes('var wgT') && s.includes('struct WV'), wground],
  ['river', (s) => s.includes('struct RRO'), river],
];

export const patched = {};
const kinds = new Map();
export function kindOf(code) {
  if (typeof code !== 'string' || code.length < 3000) return null;
  let k = kinds.get(code);
  if (k === undefined) {
    k = KINDS.find((k) => k[1](code)) || null;
    kinds.set(code, k);
  }
  return k;
}
//
function splitArgs(a) {
  const o = [];
  let d = 0,
    s = 0;
  for (let i = 0; i < a.length; i++) {
    const c = a[i];
    if (c === '(' || c === '<') d++;
    else if (c === ')' || c === '>') d--;
    else if (c === ',' && !d) {
      o.push(a.slice(s, i));
      s = i + 1;
    }
  }
  if (a.slice(s).trim()) o.push(a.slice(s));
  return o;
}
function close(src, i) {
  let d = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '(') d++;
    else if (src[j] === ')' && --d === 0) return j;
  }
  return -1;
}
function drawn(src) {
  if (!src.includes('fn owMove(')) return src;
  const fm = /@fragment\s+fn\s+fs\s*\(\s*(\w+)\s*:\s*(\w+)/.exec(src);
  if (!fm) return src;
  const T = fm[2],
    sm = new RegExp('struct\\s+' + T + '\\s*\\{([^}]*)\\}').exec(src);
  if (!sm) return src;
  //
  if (/@location\(\d+\)\s*oto\s*:\s*vec3f/.test(sm[1]))
    return src.replace(/(@fragment\s+fn\s+fs\s*\([^)]*\)\s*->\s*\w+\s*\{)/, `$1 thD = ${fm[1]}.oto;`);
  const wm = /@location\(\d+\)\s*w\s*:\s*(vec[34]f)/.exec(sm[1]);
  if (!wm) return src;
  const used = new Set([...sm[1].matchAll(/@location\((\d+)\)/g)].map((m) => +m[1]));
  let loc = 15;
  while (used.has(loc)) loc--;
  const vre = new RegExp('@vertex\\s+fn\\s+(\\w+)\\s*\\(');
  let out = src,
    wraps = '',
    n = 0;
  const vs = [...src.matchAll(new RegExp(vre.source, 'g'))];
  for (const m of vs) {
    const a0 = m.index + m[0].length - 1,
      a1 = close(src, a0);
    if (a1 < 0) return src;
    if (!new RegExp('^\\s*->\\s*' + T + '\\s*\\{').test(src.slice(a1 + 1, a1 + 80))) continue;
    const args = src.slice(a0 + 1, a1),
      names = splitArgs(args).map((x) => /(\w+)\s*:/.exec(x)[1]);
    out = out.replace(src.slice(m.index, a1 + 1), () => `fn th_${m[1]}(${args.replace(/@\w+\s*\([^)]*\)/g, '')})`);
    wraps += `\n@vertex fn ${m[1]}(${args}) -> ${T} { var o = th_${m[1]}(${names.join(', ')}); o.thO = ${/owClipB\(/.test(src) && src.includes('owVal') ? 'select(owMove(o.w.xyz), owVal, owKey.x < 1e8)' : 'owMove(o.w.xyz)'}; return o; }\n`;
    n++;
  }
  if (!n) return src;
  const cre = new RegExp('(?<![\\w.])' + T + '\\s*\\(', 'g');
  let res = '',
    at = 0,
    m;
  while ((m = cre.exec(out))) {
    const a0 = m.index + m[0].length - 1,
      a1 = close(out, a0);
    if (a1 < 0) return src;
    if (!out.slice(a0 + 1, a1).trim()) continue;
    res += out.slice(at, a1).replace(/,\s*$/, '') + ', vec3f(0.0))';
    at = a1 + 1;
    cre.lastIndex = at;
  }
  out = res + out.slice(at);
  const body = sm[1]
    .replace(/\/\/[^\n]*/g, '')
    .trim()
    .replace(/,$/, '');
  out = out.replace(sm[0], `struct ${T} { ${body}, @location(${loc}) thO: vec3f }`);
  out = out.replace(/(@fragment\s+fn\s+fs\s*\([^)]*\)\s*->\s*\w+\s*\{)/, `$1 thD = ${fm[1]}.thO;`);
  return out + wraps;
}
export function patch(code, texWGSL, label = '') {
  const K = kindOf(code);
  if (!K || code.includes('fn thApply(') || !code.includes('fn makeOut(')) return null;
  const E = editor(code);
  try {
    K[2](E);
  } catch (e) {
    patched[K[0] + '!'] = String(e.message);
    console.warn('tex: ' + label + ' left as is: ' + e.message);
    return null;
  }
  patched[K[0]] = (patched[K[0]] || 0) + 1;
  let body = E.s.replace(/(?<!fn\s)\bmakeOut\(/g, 'thOut(');
  try {
    const b0 = body;
    body = drawn(body);
    if (body !== b0) patched.drawn = (patched.drawn || 0) + 1;
  } catch (e) {
    console.warn('tex: ' + e.message);
  }
  return body + '\n' + texWGSL + '\n' + KEY + common();
}

const JOINED = new Set(['river-rocks', 'cover-wground', 'cover-drape', 'ledge', 'cover-solids']);
//
export function texHook(dev, query, options, first) {
  if (dev.__texHooked || +(query?.get?.('tex') ?? 1) === 0 || options?.baking) return;
  dev.__texHooked = true;
  const texWGSL = TEX_WGSL;
  const nat = dev.createShaderModule.bind(dev);
  const make = (d) => {
    if (!first || typeof d?.code !== 'string') return nat(d);
    let o = d.code;
    try {
      o = first(d.code);
    } catch {
      o = d.code;
    }
    return nat(o === d.code ? d : { ...d, code: o });
  };
  const memo = new Map(),
    orig = new WeakMap();
  const back = (r) => {
    if (!r.o) {
      r.o = make(r.d);
      patched.fallbacks = (patched.fallbacks || 0) + 1;
      console.warn('tex: fell back on ' + r.d.label);
    }
    return r.o;
  };
  dev.createShaderModule = (d) => {
    let out = null;
    try {
      const c = d && d.code;
      if (memo.has(c)) out = memo.get(c);
      else if (kindOf(c)) {
        out = patch(first ? first(c) : c, texWGSL, d.label);
        memo.set(c, out);
      }
    } catch (e) {
      console.warn('tex hook', e);
    }
    if (!out) return make(d);
    const m = nat({ ...d, code: out }),
      r = { d, o: null };
    orig.set(m, r);
    const info = m.getCompilationInfo.bind(m);
    m.getCompilationInfo = async () => {
      const i = await info();
      const e = i.messages.filter((x) => x.type === 'error');
      if (e.length) {
        console.warn('tex: ' + e[0].message);
        return back(r).getCompilationInfo();
      }
      return i;
    };
    return m;
  };
  const ST = ['vertex', 'fragment', 'compute'];
  const fix = (d) => {
    if (!d || !ST.some((s) => d[s] && orig.get(d[s].module)?.o)) return d;
    const o = { ...d };
    for (const s of ST) {
      const r = d[s] && orig.get(d[s].module);
      if (r?.o) o[s] = { ...d[s], module: r.o };
    }
    return o;
  };
  for (const k of [
    'createRenderPipeline',
    'createRenderPipelineAsync',
    'createComputePipeline',
    'createComputePipelineAsync',
  ]) {
    const n = dev[k].bind(dev);
    dev[k] = (d) => n(fix(d));
  }
}
export function hookEngine(eng) {
  //
  if (eng && Object.hasOwn(eng, 'addDrawable')) {
    const add = eng.addDrawable;
    eng.addDrawable = function (d) {
      return d && JOINED.has(d.label) && kindOf(d.code) ? add.call(this, { ...d, texOwn: true }) : add.call(this, d);
    };
  }
}
