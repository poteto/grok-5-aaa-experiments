//
//
//
//
import * as EXT from './train-ext.js';
export const MAT_TRAIN_GROUPS = { running: 1, centres: 2, wood: 16, logs: 32, cloth: 64 };
const G = MAT_TRAIN_GROUPS;
export const MAT_TRAIN_DEFAULT = G.running | (EXT.TRAIN_GROUPS || 0);

const SIDE = [
  'cpl0',
  'cpl1',
  'cpl2',
  'main',
  'xhead',
  'ecc',
  'link',
  'die',
  'radius',
  'lever',
  'union',
  'valve',
  'lift',
  'arm',
];
const PARTS = [
  'body',
  'driver0',
  'driver1',
  'driver2',
  'driver3',
  'leadTruck',
  'leadWheel',
  ...SIDE.map((s) => s + '.R'),
  ...SIDE.map((s) => s + '.L'),
  'trailTruck',
  'trailWheel',
];
//
const RODS = {
  cpl: [1.75, 0.905, 0.017, 0.055],
  main: [3.3, 1.07, 0.02, 0.07],
  xhead: [0, 1.07, 0, 0.1],
  ecc: [1.963, 1.185, 0, 0.035],
  link: [0.6, 1.235, 0, 0.05, 1],
  die: [0, 1.235, 0, 0],
  radius: [1.42, 1.235, 0, 0.03],
  lever: [0.95, 1.27, 0, 0.04, 1],
  union: [0.4, 1.27, 0, 0.025],
  valve: [0, 1.235, 0, 0],
  lift: [0.42, 1.195, 0, 0.025],
  arm: [0.3, 1.195, 0, 0.035],
};
const WHEELS = { driver: [0.381, 0.7493, 0.75], leadWheel: [0, 0.7493, 0.42], trailWheel: [0, 0.7493, 0.55] };

const v4 = (a) => `vec4f(${[0, 1, 2, 3].map((i) => (+(a[i] || 0)).toFixed(4)).join(', ')})`;
function table(names) {
  let run = '',
    wh = '';
  names.forEach((n, i) => {
    const k = String(n)
      .replace(/\.[LR]$/, '')
      .replace(/\d+$/, '');
    if (RODS[k]) run += `case ${i}u: { return MatTrPart(${v4(RODS[k])}, ${RODS[k][4] ? 2 : 1}u); }\n`;
    if (WHEELS[k]) wh += `case ${i}u: { return MatTrPart(${v4(WHEELS[k])}, 3u); }\n`;
  });
  return run + wh;
}

//
export function matTrainSource(code, groups = -1, names = PARTS) {
  const g = groups == null || groups < 0 ? MAT_TRAIN_DEFAULT : +groups,
    on = (k) => (g & G[k]) !== 0;
  if (!g) return null;
  const when = (k, s) => (on(k) ? s : '');
  const mask = (k, s) => ((EXT.TRAIN_SKIP || 0) & G[k] ? '' : when(k, s));
  const post = Object.entries(EXT.TRAIN_POST || {})
    .filter(([k]) => on(k))
    .map(([, v]) => v)
    .join('\n');
  const cars = ['wood', 'logs', 'cloth'].some((k) => mask(k, 1));
  const fams = [
    'cloth',
    ...(on('running') || on('centres') ? ['metal'] : []),
    ...(cars && (mask('wood', 1) || mask('logs', 1) || EXT.TRAIN_CASES) ? ['wood'] : []),
    ...(post ? EXT.TRAIN_FAMS || [] : []),
  ];
  const lib = code(fams.length > 1 ? fams : [...fams, 'metal']),
    ref = /const MAT_REF = true/.test(lib);
  const pick =
    when('running', `case 3u, 4u: { return true; }`) +
    when('centres', `case 2u: { return sub == 3u && isL && matTrainPart(bone).k == 3u; }`) +
    mask('wood', `case 7u, 13u: { return true; }`) +
    mask('logs', `case 14u, 19u: { return true; }`) +
    mask('cloth', `${EXT.TRAIN_CLOTH || 'case 20u: { return sub == 0u || sub == 4u; }'}`);
  const gear =
    on('running') || on('centres')
      ? /*wgsl*/ `
  var o: Surf; var done = false; o = matBase(MAT_steel, m);
  if (mid == 3u || mid == 4u || mid == 2u) {
    let P = matTrainPart(bone); if (host.w > 0.0) { matMRunHost(host.xyz, hw); } var kind = 0u; var d = P.d; var k = P.k; m.seed = fract(f32(bone) * 0.37 + H.a.x); m.ao = 1.0 - 0.5 * cav;
    if (!isL) { k = 4u; d = vec4f(0.0, 0.7493, 0.42, 0.0); }
    if (k == 2u) { m.q = vec3f(-lp.y, lp.x, lp.z); m.qn = vec3f(-ln.y, ln.x, ln.z); m.ax = -ay; m.ay = ax; }
    if (k == 3u) { d.w = select(0.0, 1.5708, lp.z < 0.0); }
    if (mid == 2u) { kind = 6u; m.ao = 1.0 - 0.8 * cav; }
    else if (mid == 4u) { kind = select(select(3u, 5u, sub == 1u), 4u, sub == 2u); if (k < 3u) { d = vec4f(0.0, 0.7493, 0.42, 0.0); } m.tint = select(vec3f(0.85), vec3f(1.0), isL); }
    else {
      m.tint = clamp(tint, vec3f(0.6), vec3f(1.1));
      kind = select(select(0u, 1u, sub == 1u || k == 3u || k == 4u), 2u, sub == 2u);
      if (k == 0u && sub != 2u) { kind = 7u; }
      if (sub == 2u && moving && abs(ln.z) > 0.8 && lp.x < 0.3) { kind = 0u; }
    }
    o = matRunGear(m, kind, d); done = true;
  }`
      : `var o = matBase(MAT_woodPaint, m); var done = false;`;
  if (!pick && !post) return null;
  const call = (h) =>
    `{ let pk = matTrainPart(i.bi.x - i.bi.z).k; ${h} matTrainSurf(&s, i, B, H, ng, ln, t.vis, wdx, wdy, uvx, uvy, hn, hw); }`;
  const take = 'if (matTrainTakes(mid, sub, isL, i.bi.x - i.bi.z)) { mtk = 255u; }';
  const hook = (host) => `var mtk = mid; ${take}\n  switch mtk {\n    case 255u: ${call(host)}`;
  const out = { lib };
  out.patch = (src) => {
    const f = src.indexOf('@fragment fn fs'),
      k = src.indexOf('switch mid {', f),
      e = src.indexOf('let n = rlBump', k);
    if (f < 0 || k < 0 || e < 0) return src;
    const pre = src.slice(f, k),
      host =
        !ref &&
        ['let Bq =', 'let W =', 'let wipe =', 'let st =', 'let so2 ='].every((x) => pre.includes(x)) &&
        src.includes('fn rlS(');
    const hn = host
      ? `let br = rlS(select(vec2f(0.15, 6.0), vec2f(6.0, 0.15), pk == 2u), so2, 0).g; let hn = vec4f(br, saturate(mix(Bq.r, select(wipe.r, st, pk == 2u), 0.5) * 1.3 - 0.15), Bq.g, 1.0); let hw = W.rg;`
      : 'let hn = vec4f(0.0); let hw = vec2f(0.0);';
    let r = pick ? src.slice(0, k) + hook(hn) + src.slice(k + 12) : src;
    if (post) r = r.replace('let n = rlBump(ng,', post + '\n  let n = rlBump(ng,');
    if (!pick) return r;
    r = r
      .replace('let n = rlBump(ng,', 'if (matTr.on) { tang = matTr.t; }\n  let n = select(rlBump(ng,')
      .replace('farK));\n', 'farK)), s.n, matTr.on);\n');
    return r.replace(
      'so_ = mix(rlSat(so_ * 1.6 - 0.1), rlSat(so_ * 1.2), r); }',
      'so_ = mix(rlSat(so_ * 1.6 - 0.1), rlSat(so_ * 1.2), r); if (matTr.on && f0.g > 0.1) { so_ = rlSat(so_ * 1.1 - 0.05); } }',
    );
  };
  out.wgsl = /*wgsl*/ `
${cars || post ? EXT.TRAIN_WGSL || '' : ''}
struct MatTr { t: vec3f, on: bool };
var<private> matTr: MatTr;
struct MatTrPart { d: vec4f, k: u32 };
fn matTrainPart(b: u32) -> MatTrPart { switch (b) { ${table(Array.isArray(names) && names.length ? names.map((n) => n?.name || n) : PARTS)} default: { return MatTrPart(vec4f(0.0), 0u); } } }
fn matTrainTakes(mid: u32, sub: u32, isL: bool, bone: u32) -> bool { switch (mid) { ${pick} default: {} } return false; }
// world directions of +u and +v
fn matTrainT(n: vec3f, dx: vec3f, dy: vec3f, ux: vec2f, uy: vec2f) -> mat2x3f {
  let d1 = cross(dy, n); let d2 = cross(n, dx);
  var T = d1 * ux.x + d2 * uy.x; var S = d1 * ux.y + d2 * uy.y;
  if (dot(T, T) < 1e-24 || dot(S, S) < 1e-24) { T = normalize(cross(n, vec3f(0.01, 1, 0.02))); S = cross(n, T); }
  T = normalize(T); S = normalize(cross(n, T)) * select(1.0, -1.0, dot(cross(n, T), S) < 0.0);
  return mat2x3f(T, S);
}
// flat frame from uv: q = (u, 0, v), or (v, 0, u) when swapped
fn matTrainSheet(p: vec3f, n: vec3f, uv: vec2f, F: mat2x3f, swap: bool) -> MatIn {
  var u = F[0]; var v = F[1]; var w = uv; if (swap) { u = F[1]; v = F[0]; w = uv.yx; }
  let sg = select(-1.0, 1.0, dot(cross(u, n), v) > 0.0);
  return matInLocal(p, n, vec3f(w.x, 0.0, w.y * sg), vec3f(0, 1, 0), u, n);
}
fn matTrainSurf(s: ptr<function, Sf>, i: VO, B: Bn, H: Vh, ng: vec3f, ln: vec3f, vis: f32, dx: vec3f, dy: vec3f, ux: vec2f, uy: vec2f, host: vec4f, hw: vec2f) {
  let mid = i.mat.x; let sub = i.mat.y; let lp = i.lp.xyz; let vp = i.vp; let tint = i.col.rgb; let bone = i.bi.x - i.bi.z;
  let isL = H.b.w < 0.5; let moving = bone != 0u && bone < u32(H.ext.y);
  let ax = rlXd(B, vec3f(1, 0, 0)); let ay = rlXd(B, vec3f(0, 1, 0));
  let cav = saturate((0.75 - vis) * 1.6); let seed = fract(f32(i.mat.w) * 0.618 + H.a.x);
  var m = matInLocal(i.wp, ng, lp, ln, ax, ay); let px = max(matPx(i.wp) * 1.1, 2e-4);
  m.px = px; m.seed = seed; m.age = H.a.w; m.edge = i.lp.w;
  var keepN = 1.0;
  ${gear}
  ${when2(
    cars,
    `if (!done) {
    var id = MAT_canvas;
    ${EXT.TRAIN_FRAME || FRAME}
    let lin = pow(tint, vec3f(2.2));
    switch mid {
${EXT.TRAIN_CASES || CASES}
      default: {}
    }
    o = matSurface(id, m);
    ${EXT.TRAIN_AFTER || ''}
  }`,
  )}
  (*s).alb = o.albedo; (*s).f0 = o.f0; (*s).r = o.rough; (*s).n = normalize(mix(ng, o.n, keepN)); (*s).ao = saturate(o.ao / max(m.ao, 0.2));
  (*s).coat = o.coat; (*s).cr = max(o.coatR, 0.12); (*s).fuzz = saturate(o.fuzz * 2.0); (*s).trans = o.trans;
  if (o.aniso > 0.2) { (*s).aniso = 1.0; }
  matTr.t = rlXi(B, o.tang); matTr.on = true;
}
`;
  return out;
}
const when2 = (c, s) => (c ? s : '');
const FRAME = `if (mid == 7u || mid == 13u || mid == 20u) { m = matTrainSheet(i.wp, ng, i.uv.xy, matTrainT(ng, dx, dy, ux, uy), mid == 20u && sub == 0u); }
    if (mid == 14u) { m.q = vec3f(i.uv.x / 0.35, ln.yz * 0.22); m.qn = vec3f(0.0, normalize(ln.yz + vec2f(1e-3, 0))); if (abs(ln.x) > 0.7) { m.qn = vec3f(0, 1, 0); } }
    if (mid == 19u) { m.q = vec3f(0.0, i.uv.xy * 2.0); m.qn = vec3f(1, 0, 0); }`;
const CASES = `case 7u: { id = MAT_woodPaint; m.col = max(matSat(lin, 0.85), vec3f(0.025)); m.vary = -0.5; m.seed = H.a.x;
        m.ext = vec4f(select(select(-1.0, 0.14, sub == 1u), 0.083, sub == 0u), max(vp.y - 1.25, 0.001), max(3.7 - vp.y, 0.001) * step(abs(ng.y), 0.6), 0.0);
        m.soot = H.a.y * 0.35 * smoothstep(2.6, 3.8, vp.y); }
      case 13u: { id = MAT_deck; m.tint = clamp(tint, vec3f(0.5), vec3f(1.3)) * 0.9; m.ext.w = select(0.0, 0.16, sub == 0u); m.soot = H.a.y * 0.25 * saturate(ng.y); m.p.y += 100.0; keepN = 0.6; }
      case 14u, 19u: { id = MAT_log; m.ext.x = 0.26; m.tint = select(vec3f(1.0), clamp(tint, vec3f(0.6), vec3f(1.3)), mid == 14u); m.soot = H.a.y * 0.3 * saturate(ng.y); if (mid == 19u) { m.vary = 0.3; m.tint = vec3f(0.8); } }
      case 20u: { id = select(MAT_canvas, MAT_sacking, sub == 4u); m.tint = tint * select(vec3f(0.78, 0.8, 0.86), vec3f(0.85), sub == 4u);
        m.soot = H.a.y * 0.3 * saturate(ng.y); m.vary = 0.2; if (sub == 4u) { m.ext.x = -1.0; } }`;

//
//
//
const TONE = /*wgsl*/ `
fn matCanvasTone(id: u32, m: MatIn) -> vec3f {
  if (id == MAT_canvasFlap) { return vec3f(1.0); }   // simulated cloth: raw positions would slide over it
  let q = m.q + m.seed * vec3f(13.1, 7.3, 3.7);
  let a = clamp((noise3(q / vec3f(3.2, 9.0, 9.0)).xyz - 0.5) * 3.4, vec3f(-1.2), vec3f(1.2));
  let k = 1.0 - smoothstep(0.02, 0.12, m.px);
  var b = 0.5; if (k > 0.0) { b = mix(0.5, noise3(q / vec3f(0.7, 5.0, 5.0)).x, k); }
  let c = clamp((b - 0.5) * 3.0, -1.2, 1.2);
  // rain carries cinder down the sides; crowns bleach
  let run = saturate(0.4 + 0.55 * a.x + 0.4 * c) * (1.0 - 0.5 * saturate(m.qn.y));
  let crown = saturate(m.qn.y) * saturate(0.6 + a.y * 0.5);
  let v = mix(vec3f(1.09), vec3f(0.86, 0.85, 0.84), run) * (1.0 + 0.04 * a.z);
  return mix(v, v * vec3f(0.99, 1.03, 1.1), crown);
}`;
export function matTrainTone(code) {
  const i = code.indexOf('fn matSurface(');
  if (i < 0) return code;
  return (
    code.slice(0, i) +
    (/fn matCanvasTone\(/.test(code) ? '' : TONE) +
    `
fn matSurface(id: u32, m: MatIn) -> Surf { var s: Surf; s.albedo = select(MATC_canvas, MATC_canvasFlap, id == MAT_canvasFlap) * matCanvasTone(id, m); return s; }
// ---- end materials
`
  );
}
