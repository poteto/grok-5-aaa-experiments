import { sampleWGSL, SID, SURF, LEVELS } from './pages.js';
import { LAND_WGSL } from './land.js';
import { LAND_SHADE } from './land-shade.js';
import { SCALE_WGSL, groundScale, bodyScale, bodyCalm } from './scale.js';
import { ROCK_SHADE, ROCK_O, ROCK_S, ROCK_BIAS } from './rock-shade.js';

export function anchor(a) {
  const toks = a.match(/[A-Za-z_0-9.]+|[^\sA-Za-z_0-9.]/g);
  return new RegExp(
    toks
      .map((t, i) => {
        const e = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const w = i && /\w/.test(t[0]) && /\w/.test(toks[i - 1].at(-1));
        return (i ? (w ? '\\s+' : '\\s*') : '') + e;
      })
      .join(''),
    'g',
  );
}
export function edit(src, list, tag) {
  for (const [a, b] of list) {
    const re = anchor(a),
      m = src.match(re);
    if (!m || m.length !== 1) throw new Error(`fine: ${tag} anchor ${m ? 'repeated' : 'missing'}: ${a.slice(0, 60)}`);
    src = src.replace(re, () => b);
  }
  return src;
}

const SIG =
  'r_in: vec3f, n: vec3f, a0: vec4f, a1: vec4f, a2: vec4f, kind: f32, fp: f32, du: vec2f, dv: vec2f, Lr: vec3f, comp: f32';
export const BODY_WGSL =
  sampleWGSL('skinSampClamp') +
  SCALE_WGSL +
  /* wgsl */ `
var<private> st_post: f32 = 1.0; var<private> st_calm: f32 = 0.0;
fn hideMat(${SIG}) -> HideM {
  let K = st_gain() * st_k(0u);
  var bu = du; var bv = dv; var near = 0.0;
  let body = smoothstep(-7.9, -6.9, r_in.z + 20.0 * step(2.5, abs(r_in.x)));
  let k = K * (1.0 - smoothstep(0.3, 0.75, a2.w));

  if (kind <= 0.5 && K > 0.0 && fp < 0.016) {
    let ci = u32(a2.z + 0.5) * 2u;
    let l = u32(clamp(st_level(fp * c_ax[ci].w * 32768.0), 0.0, ${LEVELS - 1}.0));
    let q = a0.xy * 32768.0;
    var e = st_entry(${SID.hide}u, l, q);
    if (e == 0u) { e = st_entry(${SID.hide}u, min(l + 1u, ${LEVELS - 1}u), q); }
    if (e == 0u) { e = st_entry(${SID.hide}u, min(l + 2u, ${LEVELS - 1}u), q); }
    near = (1.0 - smoothstep(0.007, 0.016, fp)) * (f32((e >> 16u) & 255u) / 255.0) * body * sat(k) * sat(st_k(7u));

    near *= 1.0 - sat(-g_x.y * 1.5) * smoothstep(2.2, 3.2, abs(r_in.x)) * step(-1.2, r_in.y);
    if (near > 0.01) {
      let bl = log2(max(sqrt(length(du) * length(dv)) * 4096.0, 1e-3));
      let stretch = smoothstep(1.3, 3.0, max(length(du), length(dv)) / max(min(length(du), length(dv)), 1e-9));
      let sc = exp2((max(bl, 2.6 + 0.6 * stretch) - bl) * near);
      bu = du * sc; bv = dv * sc; st_calm = near * (1.0 - smoothstep(0.003, 0.008, fp));
    }
  }
  var m = st_hide0(r_in, n, a0, a1, a2, kind, fp, bu, bv, Lr, comp);
  if (kind > 0.5 || K <= 0.0) { return m; }
  let ci = u32(a2.z + 0.5) * 2u; let U = c_ax[ci]; let V = c_ax[ci + 1u].xyz;

  let lod = st_level(fp * U.w * 32768.0);
  if (st_end(lod) >= ${LEVELS}.0) { return m; }
  let la = dot(du, du); let lb = dot(dv, dv);

  let ax = select(vec2f(0), select(dv, du, la > lb) * 12000.0, max(la, lb) > 4.0 * min(la, lb));
  let q = a0.xy * 32768.0;
  let S = st_sampleA(${SID.hide}u, q, lod, ax);
  if (st_dbg() != 0u) {
    let c = select(vec3f(S.tone * 0.5 - S.slope.x * 0.4 - S.slope.y * 0.4), st_tint(S.lv), st_dbg() == 1u); m.alb = c;
    st_post = -1.0;
  }
  if (S.w <= 0.0 || st_post < 0.0) { return m; }
  near *= S.w;
  let close = near * (1.0 - smoothstep(0.003, 0.008, fp));
  let armw = sat(-g_x.y * 1.5) * smoothstep(2.2, 3.2, abs(r_in.x)) * step(-1.2, r_in.y);
  if (near > 0.01) {
    let rep = near * 0.5;
    let base = m.dn - g_dn;
    let keepb = base * (1.0 - rep);

    g_dn = g_dn * (0.5 + 0.5 * (1.0 - near)) * (1.0 - 0.4 * close) + base * (1.0 - rep);
    m.dn = g_dn;
    m.rk *= 1.0 - near;
    m.dn = mix(m.dn, keepb * 0.6, armw * near * 0.6);
    m.shadow = mix(m.shadow, 1.0, 0.5 * near);
  }
  if (body <= 0.0) {

    let ht = (S.tone - 1.0) * k * st_k(8u) * st_k(17u);
    m.alb *= (1.0 + ht) * vec3f(1.0 + 0.08 * sat(-ht * 2.0), 1.0, 1.0 - 0.12 * sat(-ht * 2.0));
    st_post = 1.0 + st_k(1u) * 1.0 * ht;
    return m;
  }
  let fk = mix(st_k(17u), 1.0, near);
  let dn = -(U.xyz * S.slope.x + V * S.slope.y) * (1.0 + 0.5 * near + 0.2 * close) * k * fk;
  g_dn += dn; m.dn += dn;
  let dt = (S.tone - 1.0) * k * st_k(8u) * (1.0 + 0.2 * near) * fk;
  let tone = max(0.3, 1.0 + dt);

  let warmT = vec3f(1.0 + 0.10 * sat(-dt * 2.0) + 0.04, 1.0, 1.0 - 0.18 * sat(-dt * 2.0) - 0.08 * sat(dt * 2.0) - 0.05);
  m.alb *= tone * mix(vec3f(1), warmT, sat(k) * S.w * body);
  let sh = S.aux * k;
  let gap = sat(-sh); let top = sat(sh);
  m.occ = sat(m.occ * (1.0 - 0.2 * gap) + 0.04 * top * near);
  m.rough = mix(m.rough, clamp(m.rough - 0.06 * sh + 0.06 * near, 0.45, 1.0), body);
  m.spec *= (1.0 + 0.2 * sh) * (1.0 - 0.25 * near);
  m.crown = sat(mix(m.crown, 0.25 + 0.6 * top, 0.6 * near));
  m.glint = mix(m.glint, 0.08 * top * top, 0.6 * near) * (1.0 - gap);
  m.sheen *= (1.0 + 0.2 * top) * (1.0 - 0.2 * near);

  let up = normalize(Lr + vec3f(0, 0.6, 0));
  var rel = 0.7 * dot(dn, up);

  if (st_rich() > 0.0 && st_x(2u) > 0.0) {
    let nl = dot(n, up);
    let X = st_relief(${SID.hide}u, q, S.lv, lod, vec2f(dot(up, U.xyz), dot(up, V)), clamp(nl, 0.15, 0.6), clamp(5.0 * st_x(2u), 1.0, 8.0)) * (k * S.w * body * st_x(3u));
    m.shadow *= clamp(1.0 + 0.6 * min(X.x, 0.0) + 0.04 * smoothstep(0.0, 0.6, st_rich()) * k * S.w * body, 0.5, 1.1);
    m.occ = sat(m.occ * (1.0 + 0.25 * X.y));
    rel += 0.35 * X.x + 0.3 * X.y + 0.02 * smoothstep(0.0, 0.6, st_rich()) * k * S.w * body;
  }
  st_post = clamp(1.0 + st_k(1u) * mix(1.6, 1.0, near) * (rel + 0.4 * dt), 0.5, 1.6) * (1.0 + (st_k(9u) - 1.0) * S.w * body * (1.0 - near));
  return m;
}
`;
export const bodyEdits = () => [
  ['fn hideMat(', 'fn st_hide0('],
  ['let dbg = lk_debug();', 'if (st_post < 0.0) { c = k.alb * 0.3; } else { c *= st_post; } let dbg = lk_debug();'],
];
export const hookBody = (src) => bodyCalm(bodyScale(edit(src, bodyEdits(), 'body'))) + BODY_WGSL;

export const WING_WGSL = sampleWGSL('skinSampClamp');
export const wingEdits = () => [
  ['let vein = clamp(', 'let stOld = 1.0 - 0.15 * sat(st_gain() * st_k(2u)) * wdO; let vein = stOld * clamp('],
  [
    'if (hem) { dn = vec3f(0); }',
    `var stN = vec3f(0); var stT = 1.0; var stA = 0.0; var stB = 0.0; var stLv = 19.0; var stW = 0.0;
  let stK = st_gain() * select(1.0, 0.0, hem);
  if (stK > 0.0) {
    let stF = mix(1.0, st_k(18u), smoothstep(0.008, 0.025, fp));
    let ko = stK * st_k(2u) * wdO * stF; let ks = stK * st_k(3u) * wdS * stF;
    for (var j = 0; j < 2; j++) {
      let kk = select(ko, ks, j == 1); if (kk <= 0.01) { continue; }
      var q = i.s0.xy * vec2f(8192.0, 8192.0 * 11.0 / 18.0) + vec2f(0, f32(side) * 8192.0); var sid = ${SID.wing}u; var sc = 0.8;
      if (j == 1) { q = vec2f(clamp(i.s1.x, 0.0, 0.9999) * 8192.0, (f32(side) * 4.0 + wdPid) * 1024.0 + clamp(wdFu, 0.002, 0.998) * 1024.0); sid = ${SID.fold}u; sc = 0.9; }
      let S = st_sample(sid, q, st_level(fp / ST_TEX[sid] * sc));
      stT *= 1.0 + (S.tone - 1.0) * kk; stLv = S.lv; stW = max(stW, S.w * kk);
      if (st_rich() > 0.0 && st_x(2u) > 0.0) {
        //
        let Lw = normalize(vec3f(SUN.x, 0.0, SUN.z) * 0.8 + vec3f(0.0, 0.9, 0.0));
        var Ld = vec2f(dot(Lw, c_wdir(t0a)), dot(Lw, c_wdir(b0a)));
        if (j == 1) { Ld = vec2f(dot(Lw, Tv), dot(Lw, Tu)); }
        let X = st_relief(sid, q, S.lv, st_level(fp / ST_TEX[sid] * sc), Ld, 0.3, clamp(4.0 * st_x(2u), 1.0, 8.0)) * (kk * S.w * st_x(3u));
        stT *= 1.0 + 0.18 * X.x + 0.2 * X.y - 0.01 * smoothstep(0.0, 0.6, st_rich()) * kk * S.w;
      }
      if (j == 0) { stN += -(c_wdir(t0a) * S.slope.x + c_wdir(b0a) * S.slope.y) * kk; stA = S.aux * kk; }
      else { stN += -(Tv * S.slope.x + Tu * S.slope.y) * kk; stB = S.aux * kk; }
    }
    stN /= max(1.0, length(stN) / 0.8);
    dn += stN * 0.8;
  }
  if (hem) { dn = vec3f(0); }`,
  ],
  [
    'tr = max(mix(vec3f(c_wl(tr)), tr, c_wSAT), vec3f(0));',
    `{ let sv_ = max(stA, 0.0); let sf_ = max(-stA, 0.0);
    tr *= exp(-vec3f(0.7, 1.5, 1.6) * sv_) * exp(-vec3f(0.5, 0.7, 0.75) * sf_) * mix(1.0, stT, wdO); }
  tr = max(mix(vec3f(c_wl(tr)), tr, c_wSAT), vec3f(0));`,
  ],
  [
    'm.trans = max(tr * 0.36 * c_wTRANS * c_u.ch.w, vec3f(0.0005));',
    `let stSh = clamp(dot(stN, wdLt) * 1.2, -0.5, 0.5);
  m.albedo *= stT * (1.0 + 0.6 * stSh) * mix(vec3f(1), vec3f(0.75, 0.62, 0.62), max(stA, 0.0) * wdVk);
  m.rough = clamp(m.rough - 0.15 * stB, 0.34, 0.95); m.spec *= 1.0 + 0.6 * stB;
  m.trans = max(tr * 0.36 * c_wTRANS * c_u.ch.w, vec3f(0.0005));`,
  ],
  [
    'return so;',
    `so.c = vec4f(so.c.rgb * clamp(1.0 + 0.7 * stSh + 0.6 * (stT - 1.0), 0.5, 1.6) * mix(vec3f(1), vec3f(0.85, 0.75, 0.74), max(stA, 0.0) * 0.8) * (1.0 + (st_k(10u) - 1.0) * sat(stW) * wdO * smoothstep(0.008, 0.025, fp)), so.c.a);
  if (st_dbg() == 1u) { so.c = vec4f(st_tint(stLv) * 0.3, so.c.a); } if (st_dbg() == 2u) { so.c = vec4f(vec3f(stT * 0.5 + stSh - 0.3 * max(stA, 0.0)) * 0.25, so.c.a); }
  return so;`,
  ],
];
export const hookWing = (src) => edit(src, wingEdits(), 'wing') + WING_WGSL;

export { ROCK_O, ROCK_S, ROCK_BIAS };

const LAND_LATE = !/\(\*m\)\.\w+(\.\w+)?\s*[-+*/]?=[^=]/.test(LAND_SHADE) && !/\*m\s*=/.test(LAND_SHADE);
export const ROCK_WGSL =
  sampleWGSL('sLin') +
  SCALE_WGSL +
  LAND_WGSL +
  ROCK_SHADE +
  LAND_SHADE +
  /* wgsl */ `
fn shadeSurface(s: SurfacePoint, m0: Material, motion: vec4f) -> SurfaceOut {
  var m = m0;
  let G = st_gain();
  let R = st_rock(s, &m, G * st_k(4u));
  //
${LAND_LATE ? '  let r = lightSurfaceVis(s, m);\n  let L = st_ground(s, &m, G, R.share, st_rk);' : '  let L = st_ground(s, &m, G, R.share, st_rk);\n  let r = lightSurfaceVis(s, m);'}
  var o = st_out(s, m, motion, r);
  o.c = vec4f(st_rockPost(st_groundPost(o.c.rgb, s, L, r.a, luma(m.emission)), R), o.c.a);
  return o;
}
`;
export const rockEdits = () => [
  [
    'fn shadeSurface(s: SurfacePoint, m: Material, motion: vec4f) -> SurfaceOut {',
    'fn st_shade0(s: SurfacePoint, m: Material, motion: vec4f) -> SurfaceOut {',
  ],
];

export const rockHints = [
  ['var m = b_finish(s, T, col, occ,', 'st_rk = select(1.0, 0.6 * near, loose); var m = b_finish(s, T, col, occ,'],
  [
    'T.g *= 1.0 - 0.75 * K.w; T.sh = mix(T.sh, 1.0, K.w);',
    'T.g *= 1.0 - 0.75 * K.w; T.sh = mix(T.sh, 1.0, K.w); st_rk = 1.0 - 0.6 * sat(K.w);',
  ],
];

function outFn(src) {
  const m = anchor('fn st_shade0(s: SurfacePoint, m: Material, motion: vec4f) -> SurfaceOut {').exec(src);
  if (!m) return null;
  const a = m.index + m[0].length,
    b = src.indexOf('}', a),
    body = src.slice(a, b);
  const re = anchor('let r = lightSurfaceVis(s, m);');
  return re.test(body)
    ? `\nfn st_out(s: SurfacePoint, m: Material, motion: vec4f, r: vec4f) -> SurfaceOut {${body.replace(anchor('let r = lightSurfaceVis(s, m);'), '')}}\n`
    : null;
}
export const hookRock = (src) => {
  src = edit(src, rockEdits(), 'rock');
  for (const h of rockHints) {
    try {
      src = edit(src, [h], 'rock');
    } catch {}
  }
  const o = outFn(src);
  if (!o) throw new Error('fine: rock anchor missing: lightSurfaceVis');
  const broad = !/st_broad/.test(LAND_SHADE + LAND_WGSL)
    ? ''
    : /fn\s+worldHeightCoarse\s*\(/.test(src)
      ? `fn st_broad(s: SurfacePoint, rock: bool) -> vec3f { if (rock) { return s.n; } let e = clamp(s.fp * 24.0, 1.5, 60.0); var h = vec3f(0);
  for (var i = 0; i < 3; i++) {
    h[i] = worldHeightCoarse(s.p.xz + vec2f(select(0.0, e, i == 1), select(0.0, e, i == 2)), e * 0.5);
  }
  return normalize(mix(s.n, normalize(vec3f(h.x - h.y, e, h.x - h.z)), 0.8)); }`
      : 'fn st_broad(s: SurfacePoint, rock: bool) -> vec3f { return s.n; }';
  return groundScale(src) + o + broad + ROCK_WGSL;
};
