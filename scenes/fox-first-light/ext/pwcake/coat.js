export const STORE = 6;

export const SOFTK = {
  gain: 1.5,
  cover: 1.0,
  size: 1.0,
  head: 1.8,
  chest: 1.0,
  keep: 0.3,
  frost: 1.0,
  legs: 0.7,
  group: 1.0,
  body: 1.3,
  thick: 1.0,
  white: 0.65,
  most: 0.27,
  split: 0.0,
  tight: 1.0,
  gaps: 0.6,
  skin: 0.4,
  shared: 1.0,
  place: 1,
  pads: 0.0,
};

export const PLACES = [
  [34, 34, 34],
  [105, 46, 157],
  [124, 116, 179],
  [115, 144, 169],
];
export const log = { hit: [], miss: [] };
const rep = (c, a, b) => c.replace(a, () => b);
const FROST = 'fn cfFrostOn(r: vec3f, rnd: f32) -> bool {';
const FR = 'fn cfFrost(r: vec3f, load: f32, rnd: f32, Nr: vec3f) -> f32 {',
  CK = 'fn cfCake(r: vec3f, Nr: vec3f, fl: f32, rnd: f32) -> vec2f {';
const ALONG = 'gSnow = max(gSnow * cfF.x, cfF.w * (0.7 + 0.3 * smoothstep(0.0, 0.6, t)));';

const FN = /* wgsl */ `
fn pkOn() -> bool { return ex_pwcake_store(0).x > 0.5; }
var<private> pkO: vec4f = vec4f(0.0);          // offset of the hair's middle from its root, length of the hair
var<private> pkG: vec3f = vec3f(0.6, 0.0, 0.0);   // where the grain sits along the hair, 1 / its half length there, long fur
// Share of the grain at t along a hair of n segments. Tight: held to about one point of the hair.
fn pkAlong(t: f32, n: f32) -> f32 {
  let k = saturate(ex_pwcake_store(3).w);
  let c = mix(pkG.x, clamp(round(pkG.x * n), 1.0, n) / n, k);
  let wide = saturate(1.5 - abs(t - c) * min(pkG.y, 1.6 * n));
  let narrow = saturate(1.25 - abs(t - c) * min(pkG.y, 1.25 * n));
  return mix(wide, narrow, k);
}
`;
const SOFT = (nz) => /* wgsl */ `
fn pkCake(r: vec3f, Nr: vec3f, fl: f32, rnd: f32) -> vec2f {
  let g = ex_pwcake_store(0); let K = ex_pwcake_store(1); let K2 = ex_pwcake_store(2);
  let q = r / K.x;
  if (q.x < 0.02 || max(max(g.y, g.z), K2.x) <= 0.001) { return vec2f(0.0); }
  let z2 = cfCakeZone(r, Nr);
  // the bridge of the muzzle and the brow between the ears take most; clear of the eyes
  var brow = smoothstep(0.28, 0.31, q.x) * (1.0 - smoothstep(0.40, 0.42, q.x)) * smoothstep(0.36, 0.385, q.y) * smoothstep(0.25, 0.65, Nr.y);
  let e0 = u.eyes[0].center;
  if (e0.w > 0.0) { brow *= smoothstep(1.6, 2.8, distance(vec3f(r.xy, abs(r.z)), vec3f(e0.xy, abs(e0.z))) / e0.w); }
  brow *= 1.0 - smoothstep(0.026, 0.046, abs(q.z));
  // chest, shoulders and the sides of the neck, thinning out behind the shoulders
  let front = smoothstep(0.06, 0.14, q.x) * (1.0 - smoothstep(0.27, 0.31, q.x)) * smoothstep(0.17, 0.22, q.y) * (1.0 - smoothstep(0.37, 0.41, q.y));
  let chest = front * (0.7 + 0.3 * smoothstep(-0.3, 0.4, Nr.x - 0.2 * Nr.y + 0.1));
  let legs = smoothstep(0.04, 0.08, q.x) * (1.0 - smoothstep(0.17, 0.23, q.y)) * (1.0 - smoothstep(0.2, 0.24, q.x));
  let zh = max(z2.x, brow * 1.1); let zc = max(z2.y * 0.8, chest);
  let z = max(max(zh, zc), legs);
  if (z <= 0.0) { return vec2f(0.0); }
  // where the measured contact load is high a little more holds
  let amt = max(max(zc * g.z, zh * g.y), legs * K2.x) * K.y * (0.9 + 0.25 * fl);
  if (amt <= 0.001) { return vec2f(0.0); }
  // loose groups a few centimetres across, with nearly bare fur between
  let w = 0.6 * ${nz}(q * 32.0 + select(vec3f(34.0), ex_pwcake_store(5).xyz, q.x > 0.29)) + 0.4 * ${nz}(q * 75.0 + 9.0);
  let gp = saturate(ex_pwcake_store(4).x);
  let grp = mix(0.65, mix(0.4, 0.2, gp) + mix(0.75, 1.05, gp) * smoothstep(0.45 + 0.03 * gp, 0.68 - 0.02 * gp, w), K2.y);
  // crumbs read out along the hair, so each stays one compact, irregular piece. In long fur they sit nearer
  // the tips and are a little larger, and the field is drawn out through the depth of the coat.
  var lng = smoothstep(0.012, 0.028, pkO.w);
  var tc = mix(0.6, 0.68, lng);
  var o = pkO.xyz / K.x * (2.0 * tc);
  var sz = max(K.w, 0.4) * mix(1.0, max(K2.z, 0.5), lng);
  if (ex_pwcake_store(4).z > 0.5) {
    // Hairs of one tuft differ in length. Read the field at one distance from the skin for all of them, laid
    // flat on the skin, and size crumbs by region, so that every hair through a crumb agrees on it.
    lng = (1.0 - smoothstep(0.27, 0.33, q.x)) * smoothstep(0.12, 0.2, q.y);
    let far = mix(0.007, 0.02, smoothstep(0.33, 0.24, q.x));
    let hl = max(pkO.w, 0.003);
    tc = clamp(far / hl, 0.4, 0.85);
    o = pkO.xyz / K.x * (2.0 * tc);
    o -= Nr * (0.9 * dot(o, Nr));
    sz = max(K.w, 0.4) * select(1.0, max(K2.z, 0.5), q.x < 0.29);
  } else { o -= Nr * (0.4 * lng * dot(o, Nr)); }
  let s = (q + o) * (150.0 / sz);
  let n = 0.6 * ${nz}(s + 11.0) + 0.4 * ${nz}(s * 2.35 + 7.0);
  // a ceiling keeps crumbs in the fullest groups from merging into patches
  let K3 = ex_pwcake_store(3);
  let sp = saturate(K3.z);
  let th = 0.84 - min(mix(0.2, 0.26, sp) * sqrt(min(amt, 3.0)) * grp, K2.w * mix(1.0, 1.23, sp));
  var x = n + 0.03 * (rnd - 0.5) - th;
  // gaps of bare fur between crumbs that would touch
  if (sp > 0.0 && x > -0.02) { x = min(x, ${nz}(s * 1.6 + 23.0) - mix(0.0, 0.45, sp)); }
  let c = smoothstep(-0.02, 0.04, x) * saturate(amt * 6.0);
  // a few millimetres along the hair
  pkG = vec3f(tc, 1.0 / clamp(0.0026 * sz / max(pkO.w, 0.003), 0.16, 1.0), lng);
  return vec2f(saturate(c * K.z * (0.9 + 0.1 * rnd)), z);
}
`;

export function coatCode(code, label) {
  if (!code.includes('fn ex_pwcake_store(') || code.includes('fn pkOn(')) return code;
  const nz = code.includes('fn fxn(') ? 'fxn' : 'vnoise3';
  const has = code.includes(FROST) && code.includes(FR) && code.includes(CK) && code.includes('fn cfCakeZone(');
  const wrap = (c, k = '1.0') =>
    rep(
      c,
      CK,
      `fn cfCake(r: vec3f, Nr: vec3f, fl: f32, rnd: f32) -> vec2f { if (pkOn()) { return pkCake(r, Nr, fl, rnd) * vec2f(${k}, 1.0); } return cfCake0(r, Nr, fl, rnd); }\nfn cfCake0(r: vec3f, Nr: vec3f, fl: f32, rnd: f32) -> vec2f {`,
    ) +
    FN +
    SOFT(nz);
  if (label === 'heroBody') {
    if (!has) return code;
    return wrap(
      rep(code, 'i.r.x > 0.27 && cfP(19).x > 0.0 &&', 'i.r.x > 0.27 && (cfP(19).x > 0.0 || pkOn()) &&'),
      'ex_pwcake_store(4).y',
    );
  }
  if (label !== 'heroStrand') return code;
  if (has) {
    let c = rep(
      code,
      FR,
      'fn cfFrost(r: vec3f, load: f32, rnd: f32, Nr: vec3f) -> f32 { if (pkOn()) { return cfFrost0(r, load, rnd, Nr) * ex_pwcake_store(0).w; } return cfFrost0(r, load, rnd, Nr); }\nfn cfFrost0(r: vec3f, load: f32, rnd: f32, Nr: vec3f) -> f32 {',
    );
    const call = 'snowK = cfFrost(anr,';
    if (c.includes(ALONG) && c.includes(call) && ['let wl ', 'let mid ', 'let Mm '].every((k) => c.includes(k))) {
      c = rep(c, call, 'pkO = vec4f(mid.o, wl.y); ' + call);
      c = rep(
        c,
        ALONG,
        'gSnow = max(gSnow * cfF.x, cfF.w * select(0.7 + 0.3 * smoothstep(0.0, 0.6, t), pkAlong(t, f32(max(Mm, 2u) - 1u)), pkOn()));',
      );
    } else log.miss.push('along');
    const WH = 'cfF.w *= mix(1.0, cfP(21).x, cfWhite(mid.c.rgb));',
      WD = 'cfW = 1.0 + cfP(21).y * cfF.w * (1.0 - smoothstep(0.008, 0.02, wl.y));';
    if (c.includes(WH))
      c = rep(c, WH, 'cfF.w *= mix(1.0, select(cfP(21).x, ex_pwcake_store(3).y, pkOn()), cfWhite(mid.c.rgb));');
    else log.miss.push('white');
    if (c.includes(WD))
      c = rep(
        c,
        WD,
        WD + ' if (pkOn()) { cfW = 1.0 + cfP(21).y * cfF.w * ex_pwcake_store(3).x * mix(1.0, 0.25, pkG.z); }',
      );
    else log.miss.push('wide');
    log.hit.push('coatfin');
    return wrap(c);
  }
  const c0 = 'let c0 = inert[cr];',
    c3 = 'let c3 = inert[cr + 3u];',
    pt = 'gSnow = snowK * smoothstep(0.15 + 0.3 * seed, 0.8, t);';
  let c = code;
  if (c.includes(c0) && c.includes(c3)) {
    c = rep(
      c,
      c0,
      'let pkH0 = select(1.0, ex_pwcake_store(0).w, pkOn()); let c0h = inert[cr]; let c0 = select(c0h * pkH0, vec4f(c0h.x, 0.0, 0.0, 0.0) * step(0.001, pkH0), c0h.x < 0.0);',
    );
    c = rep(c, c3, 'let c3 = inert[cr + 3u] * vec4f(1.0, 1.0, 1.0, pkH0);');
  } else if (c.includes(pt)) c = rep(c, pt, pt + ' gSnow *= select(1.0, ex_pwcake_store(0).w, pkOn());');
  else {
    log.miss.push('coatfin');
    return code;
  }
  log.miss.push('coatfin');
  return c + FN;
}
