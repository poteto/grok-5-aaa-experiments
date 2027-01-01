import { constTables } from './tables.js';
import { foldWgsl, UV_STEP } from './folds.js';
import { dressWgsl, ROLE, DRESS } from './suit-dress.js';
import { suitCode as l2suit } from './l2-suittex.js';
const KINDS = [
  'fabric',
  'stretch',
  'webbing',
  'rubber',
  'shell',
  'metal',
  'visor',
  'lamp',
  'zip',
  'plain',
  'foil',
  'solar',
  'foam',
];
const ALIAS = {
  cloth: 'fabric',
  textile: 'fabric',
  knit: 'stretch',
  strap: 'webbing',
  plastic: 'shell',
  paint: 'shell',
  hard: 'shell',
  glass: 'visor',
  mirror: 'visor',
  emissive: 'lamp',
  light: 'lamp',
  matte: 'plain',
  mli: 'foil',
  blanket: 'foil',
  cell: 'solar',
  cushion: 'foam',
  pad: 'foam',
};
const DEF = {
  fabric: { rough: 0.9, sheen: 0.5, weave: 0.0012, bump: 1, wear: 0.15, f0: 0.02 },
  stretch: { rough: 0.85, sheen: 0.5, weave: 0.0018, bump: 1, wear: 0.1, f0: 0.03 },
  webbing: { rough: 0.7, sheen: 0.4, weave: 0.0016, bump: 1, wear: 0.15, f0: 0.035 },
  rubber: { rough: 0.55, weave: 0.002, bump: 0.6, wear: 0.2, f0: 0.04 },
  shell: { rough: 0.32, coat: 0.6, coatRough: 0.12, weave: 0.004, bump: 0.3, wear: 0.15, f0: 0.045 },
  metal: { rough: 0.32, metal: 1, weave: 0.002, bump: 0.4, wear: 0.2 },
  visor: { rough: 0.06, metal: 1, coat: 1, coatRough: 0.04, bump: 0, wear: 0.05 },
  lamp: { rough: 0.3, bump: 0, wear: 0 },
  zip: { rough: 0.45, metal: 0.5, weave: 0.004, bump: 1, wear: 0.1 },
  foil: { kind: 'foil', rough: 0.28, metal: 1, bump: 1, wear: 0.05 },
  solar: { rough: 0.18, metal: 0.3, coat: 1, coatRough: 0.06, weave: 0.04, bump: 0.5, wear: 0 },
  foam: { rough: 0.9, sheen: 0.3, weave: 0.003, bump: 1, wear: 0.2, f0: 0.03 },
  plain: { rough: 0.8, bump: 0, wear: 0 },
};
export const MATS = {
  suit: { kind: 'fabric', color: [0.58, 0.578, 0.565] },
  suitDark: { kind: 'fabric', color: [0.075, 0.077, 0.082], rough: 0.85, sheen: 0.6 },
  suitGrey: { kind: 'fabric', color: [0.2, 0.205, 0.21] },
  flex: { kind: 'stretch', color: [0.07, 0.072, 0.076] },
  seam: { kind: 'fabric', color: [0.11, 0.112, 0.118], folds: 0 },
  strap: { kind: 'webbing', color: [0.06, 0.06, 0.065], folds: 0 },
  strapLight: { kind: 'webbing', color: [0.3, 0.3, 0.31], folds: 0 },
  zip: { kind: 'zip', color: [0.12, 0.12, 0.13] },
  boot: { kind: 'rubber', color: [0.028, 0.028, 0.03], rough: 0.48 },
  sole: { kind: 'rubber', color: [0.03, 0.03, 0.03], rough: 0.8, weave: 0.006 },
  shell: { kind: 'shell', color: [0.7, 0.7, 0.69] },
  shellDark: { kind: 'shell', color: [0.04, 0.042, 0.046], rough: 0.4, coat: 0.3 },
  visor: { kind: 'visor', color: [1.0, 0.78, 0.55] },
  metal: { kind: 'metal', color: [0.75, 0.75, 0.76] },
  metalDark: { kind: 'metal', color: [0.22, 0.22, 0.24], rough: 0.38 },
  rubber: { kind: 'rubber', color: [0.03, 0.03, 0.032] },
  glove: { kind: 'fabric', color: [0.57, 0.568, 0.555] },
  palm: { kind: 'rubber', color: [0.08, 0.08, 0.085], rough: 0.65 },
  bag: { kind: 'fabric', color: [0.6, 0.58, 0.53], weave: 0.002, wear: 0.3 },
  bagStrap: { kind: 'webbing', color: [0.42, 0.36, 0.26] },
  line: { kind: 'rubber', color: [0.04, 0.04, 0.043], weave: 0.004 },
  tether: { kind: 'webbing', color: [0.5, 0.45, 0.36] },
  lamp: { kind: 'lamp', color: [0.8, 0.8, 0.8], emit: [6, 6, 5.5] },
  satBody: { kind: 'shell', color: [0.55, 0.56, 0.58], rough: 0.4, coat: 0.2 },
  foil: { kind: 'foil', color: [0.9, 0.62, 0.25] },
  solar: { kind: 'solar', color: [0.02, 0.03, 0.08] },
  handle: { kind: 'shell', color: [0.7, 0.45, 0.05], rough: 0.4, coat: 0.2 },
  foam: { kind: 'foam', color: [0.12, 0.12, 0.13] },
  liner: { kind: 'foam', color: [0.4, 0.38, 0.34], weave: 0.004 },
  piping: { kind: 'fabric', color: [0.36, 0.36, 0.37], folds: 0 },
  stitch: { kind: 'fabric', color: [0.27, 0.27, 0.28], folds: 0 },
  cord: { kind: 'fabric', color: [0.62, 0.62, 0.61], folds: 0 },
  patchLight: { kind: 'fabric', color: [0.6, 0.6, 0.59], folds: 0 },
  patch: { kind: 'fabric', color: [0.05, 0.1, 0.3] },
  accent: { kind: 'fabric', color: [0.45, 0.06, 0.04] },
};
const GATE = 23;
const table = [],
  keys = new Map(),
  named = { ...MATS },
  shaders = new Map();
let installed = null;
export function addMats(m) {
  for (const [k, v] of Object.entries(m || {}))
    if (v && typeof v === 'object')
      named[k] = (v.k != null || v.finish || v.nat) && !v.color ? v : { ...(MATS[k] || {}), ...v };
}
export function addShaders(s) {
  for (const [k, v] of Object.entries(s || {}))
    if (typeof v === 'string' && /^[A-Za-z_]\w*$/.test(k)) shaders.set(k, v);
}
const c3 = (c) =>
  typeof c === 'number'
    ? [c, c, c]
    : Array.isArray(c) || ArrayBuffer.isView(c)
      ? [+c[0] || 0, +c[1] || 0, +c[2] || 0]
      : typeof c === 'string' && /^#?[0-9a-f]{6}$/i.test(c)
        ? [0, 2, 4].map((i) => Math.pow(parseInt(c.replace('#', '').substr(i, 2), 16) / 255, 2.2))
        : [0.5, 0.5, 0.5];
const b8 = (v, n) => Math.round(Math.min(1, Math.max(0, v)) * n);
function resolve(m, fallback) {
  if (typeof m === 'string') {
    if (named[m]) return named[m];
    if (KINDS.includes(m) || ALIAS[m]) return { kind: m, color: [0.5, 0.5, 0.5] };
    return named[fallback] || MATS.suitGrey;
  }
  if (!m || typeof m !== 'object') return named[fallback] || MATS.suitGrey;
  const base = m.base || m.mat || m.name;
  return typeof base === 'string' && named[base] ? { ...named[base], ...m } : m;
}

export const CLOTH = {
  albedo: 0.9,
  hold: 0.3,
  holdStar: 0.12,
  relief: 0.75,
  cavity: 1.15,
  dark: 0.26,
  shadow: 0.5,
  grain: 1.0,
  wear: 0.5,
  rough: 0.9,
  sheen: 0.6,
  rim: 0.12,
  starFolds: 0.3,
  own: 1,
};
const CLOTH0 = { ...CLOTH };
/*                                                               */
export function setCloth(o, base) {
  Object.assign(CLOTH, CLOTH0, base || {});
  for (const k in CLOTH)
    if (typeof o?.[k] === 'number') CLOTH[k] = o[k];
    else if (typeof o?.[k] === 'boolean') CLOTH[k] = +o[k];
}

let tagging = 'off';
export const setTagging = (m) => {
  tagging = m === false || m === 'off' ? 'off' : m === 'only' ? 'only' : 'over';
};
export const starOn = () => tagging !== 'off' && !!globalThis.__suitMat;
const SUITED =
  /^(suit|suitDark|suitGrey|flex|seam|strap|strapLight|glove|palm|piping|stitch|cord|patchLight|patch|accent|white|fabric|charcoal|panel|webbing|gearWeb|gearPouch|gearBand|gearCollar)/;
/*                                   */
function tagFor(kind, color, d, f, nm) {
  if (kind === 'visor') return { family: 'visor', tint: color, rough: d.rough };
  if (kind === 'shell') return { family: 'shell', color, rough: d.rough, coat: d.coat };
  if (kind === 'fabric' || kind === 'stretch' || kind === 'webbing' || kind === 'rubber') {
    const body = f.pattern === 1,
      base = {
        family: 'suit',
        kind,
        color,
        weave: d.weave,
        sheen: Math.max(d.sheen || 0, kind === 'rubber' ? 0.1 : CLOTH.sheen),
        bump: d.bump,
      };
    if (tagging === 'only')
      return {
        ...base,
        keep: false,
        rough: kind === 'rubber' ? d.rough : CLOTH.rough,
        ...(body ? {} : { folds: 0.2 }),
      };
    return {
      ...base,
      keep: true,
      rough: kind === 'rubber' ? d.rough : Math.max(d.rough, CLOTH.rough),
      wear: 0,
      folds: f.folds ?? (body ? CLOTH.starFolds : 0),
    };
  }
}
/*                                   */
export function partFor(m, fallback = 'suitGrey') {
  const f = resolve(m, fallback);
  const raw = {
    group: 'root',
    finish: 'paint-grey',
    finishId: 1,
    tint: [1, 1, 1],
    emit: [0, 0, 0],
    age: 0.2,
    contact: 0,
    flags: 2 | 8,
    extent: [0, 0],
  };
  if (f.nat) return { ...raw, ...f.nat };
  if (f.k != null && f.c)
    return {
      ...raw,
      user: [
        ((3 << 24) | f.k | (b8(f.m, 63) << 4) | (b8(f.w, 63) << 10) | (b8(f.v * 2, 255) << 16)) >>> 0,
        (b8(f.c[0], 255) | (b8(f.c[1], 255) << 8) | (b8(f.c[2], 255) << 16) | (b8(f.r, 255) << 24)) >>> 0,
      ],
      extra: [f.s ?? 1, f.p ?? 0, f.q ?? 0, 0],
    };
  if (f.part && (f.part.finish || f.part.user || f.part.skin) && !f.color)
    return { ...raw, finishId: undefined, ...f.part };
  if ((f.finish || f.user || f.skin) && !f.color && !f.kind) return { ...raw, finishId: undefined, ...f };
  let kind = ALIAS[f.kind] || f.kind;
  if (!KINDS.includes(kind)) kind = (f.metal ?? f.metalness ?? 0) > 0.5 ? 'metal' : 'fabric';
  const d = {
    metal: 0,
    sheen: 0,
    coat: 0,
    coatRough: 0.1,
    weave: 0.002,
    bump: 1,
    wear: 0.1,
    f0: 0.04,
    ...DEF[kind],
    ...f,
  };
  if (f.roughness != null && f.rough == null) d.rough = f.roughness;
  if (f.metalness != null && f.metal == null) d.metal = f.metalness;
  let col = c3(f.color ?? f.albedo ?? f.baseColor ?? f.tint);
  const nm = typeof m === 'string' ? m : m?.base || m?.mat || m?.name;
  const white =
    kind === 'fabric' &&
    (nm === 'suit' ||
      nm === 'glove' ||
      nm === 'white' ||
      nm === 'fabric' ||
      nm === 'patchLight' ||
      nm === 'cord' ||
      nm === 'gearPouch' ||
      f.pattern === 1) &&
    Math.min(...col) > 0.3;
  const own = CLOTH.own > 0;
  if (white && own) col = col.map((v) => v * CLOTH.albedo);
  const holdK = white && own ? 1 : 0;
  const suited =
    own &&
    (kind === 'fabric' || kind === 'stretch') &&
    (f.pattern === 1 || (typeof nm === 'string' && SUITED.test(nm)));
  const col2 = f.color2 ? c3(f.color2) : col;
  const sh = f.shader && shaders.has(f.shader) ? f.shader : null;
  const e = [
    KINDS.indexOf(kind),
    ...col,
    d.rough,
    d.metal,
    d.sheen,
    d.coat,
    d.coatRough,
    Math.max(1e-4, d.weave),
    d.bump,
    d.wear,
    d.f0,
    ...col2,
    f.pattern || 0,
    f.pitch || 0,
    f.seam ?? 1,
    f.rough2 ?? d.rough,
  ].map((v) => +v || 0);
  const role =
    DRESS.k > 0 && own
      ? f.pattern === 1
        ? (f.lead ? ROLE.lead : ROLE.body) + (f.form ? 4 : 0)
        : ROLE[f.suit] || 0
      : 0;
  const key = e.join() + '|' + sh + holdK + suited + '|' + role;
  let id = keys.get(key);
  if (id == null) {
    id = table.length;
    table.push({ e, sh, holdK, suited, role });
    keys.set(key, id);
  }
  const em = f.emit ?? f.emissive ?? (kind === 'lamp' ? col.map((v) => v * 4) : [0, 0, 0]);
  const pr = f.params || [];
  const out = {
    ...raw,
    emit: typeof em === 'number' ? [em, em, em] : Array.from(em),
    user: [((GATE << 24) | id) >>> 0, 0],
    extra: [0, 1, 2, 3].map((i) => +pr[i] || 0),
  };
  const clothSh =
    sh &&
    (kind === 'fabric' || kind === 'stretch' || kind === 'webbing') &&
    (f.pattern === 1 || (typeof nm === 'string' && (SUITED.test(nm) || /^glove/.test(nm))));
  const tag =
    f.fxSurface !== undefined
      ? f.fxSurface
      : tagging === 'off' || (sh && !clothSh)
        ? undefined
        : tagFor(kind, col, d, f, nm);
  if (tag !== undefined) out.fxSurface = tag;
  return { ...out, ...(f.part || {}) };
}
const fl = (v) => {
  const s = (+v).toPrecision(6);
  return /[.e]/.test(s) ? s : s + '.0';
};
export const EXTRA = { wgsl: '' };
function code() {
  const rows = table.length ? table : [{ e: new Array(20).fill(0.5), sh: null }];
  const used = [...new Set(rows.map((r) => r.sh).filter(Boolean))];
  const star = starOn(),
    holdK = star ? CLOTH.holdStar : CLOTH.hold;
  const tab = rows
    .map(({ e, sh, holdK, suited, role }) => {
      const v = [...e, sh ? used.indexOf(sh) + 1 : 0, holdK || 0, suited ? 1 : 0, role || 0];
      return [0, 4, 8, 12, 16, 20]
        .map(
          (o) =>
            `vec4f(${v
              .slice(o, o + 4)
              .map(fl)
              .join(', ')})`,
        )
        .join(', ');
    })
    .join(',\n');
  const calls = used
    .map(
      (n, k) =>
        `case ${k + 1}u: { s = ${n}(s, mi, V, mx); ${new RegExp(`fn\\s+${n}_emit\\s*\\(`).test(shaders.get(n)) ? `em += ${n}_emit(s, mi, V, mx);` : ''} }`,
    )
    .join('\n');
  return `
const cw_tab = array<vec4f, ${rows.length * 6}>(${tab});
${constTables(used.map((n) => shaders.get(n)).join('\n'))}
${foldWgsl()}
${dressWgsl()}
${EXTRA.wgsl}
fn cw_n(p: vec2f, s: u32) -> f32 { return mk_vn(p, s); }
//                              
fn cw_n2(p: vec2f, s: u32) -> vec3f {
  let c = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); let du = 6.0 * f * (1.0 - f);
  let a = mk_h2(c, s); let b = mk_h2(c + vec2i(1, 0), s); let d = mk_h2(c + vec2i(0, 1), s); let e = mk_h2(c + vec2i(1, 1), s); let k = a - b - d + e;
  return vec3f(a + (b - a) * u.x + (d - a) * u.y + k * u.x * u.y, du * vec2f(b - a + k * u.y, d - a + k * u.x));
}
//                                                                                            
fn cw_crinkle(p: vec2f, f: f32, amt: f32) -> vec3f {
  let k = amt * (1.0 - mk_ss(0.004, 0.012, f)); if (k < 0.02) { return vec3f(0.0); }
  let gap = 0.03; let w = cw_n2(p / vec2f(0.2, 0.16), 41u);
  let ph = p.y / gap + (w.x - 0.5) * 1.6;
  let row = floor(ph); let h = mk_h2v(vec2i(i32(row), 5), 42u);
  let on = mk_ss(0.78 - 0.3 * amt, 0.98 - 0.3 * amt, mk_vn(vec2f(p.x / (0.05 + 0.05 * h.x) + h.y * 30.0, row * 1.7), 43u));
  let t = (fract(ph) - 0.5 + (h.y - 0.5) * 0.25) / max(0.13 + 0.08 * h.x, f / gap);
  let e = exp(-t * t) * on * k * (0.5 + h.x);
  return vec3f(w.y * 0.05, 2.0 * t * 0.16, 1.0) * e;
}
fn cw_eval(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  let id = min(x.user.x & 0xffffu, ${rows.length - 1}u) * 6u;
  let r0 = cw_tab[id]; let r1 = cw_tab[id + 1u]; let r2 = cw_tab[id + 2u]; let r3 = cw_tab[id + 3u]; let r4 = cw_tab[id + 4u]; let r5 = cw_tab[id + 5u];
  let kind = u32(r0.x + 0.5);
  var c = r0.yzw; var r = r1.x; var met = r1.y; let sheen = r1.z; let coat = r1.w; let cr = r2.x; let wv = r2.y; let bump = r2.z; let wear = r2.w;
  let pat = u32(r4.x + 0.5); let pitch = r4.y; let seamK = r4.z;
  var s = mk_default_surf(i.ng);
  let la = length(i.dpx); let lb = length(i.dpy);
  let f = clamp(max(sqrt(la * lb), max(la, lb) / 6.0), 2e-5, 1.0);
  var uv = i.uv; var gx = i.duvx; var gy = i.duvy;
  var mi = i; var mx = x;
  if (pat == 1u && uv.y > 4.0) { uv.y -= floor((uv.y + 4.0) / ${UV_STEP}.0) * ${UV_STEP}.0; mi.uv = uv; }
  var F: CwFold; var SM: CwSeam; var pn = vec2f(0.5);
  let mine = pat == 1u && ${CLOTH.own > 0};
  if (mine) {
    F = cw_fold(i.uv, x.state, x.kelvin, f); SM = cw_seam(F.at);
    pn = mk_h2v(vec2i(i32(SM.panel), 3), 77u);
    //                                                       
    let an = (pn.y - 0.5) * 0.5; let cs = vec2f(cos(an), sin(an));
    let q = F.at.xy + F.shift * 1.5;
    uv = vec2f(q.x * cs.x - q.y * cs.y, q.x * cs.y + q.y * cs.x) + pn * 3.0;
  }
  var whk = r5.y; var base = r0.yzw; var lit0 = -1.0;
  if (mine && ${DRESS.k > 0 && DRESS.light > 0} && kind == 0u && r5.y < 0.5) {
    lit0 = sd_lighten(F.at);
    if (lit0 > 0.0) { base = vec3f(${fl(0.56 * 0.9)}, ${fl(0.56 * 0.992 * 0.9)}, ${fl(0.56 * 0.975 * 0.9)}); c = base; whk = 1.0; mx.extra = vec4f(0.0, 0.001, 1.0, 1.0); }
  }
  if (x.kelvin < 0.0) { mx.kelvin = 0.0; mx.state = 1.0; }
  let T = normalize(i.tangent - i.ng * dot(i.tangent, i.ng) + vec3f(1e-6));
  let B = cross(i.ng, T) * select(1.0, -1.0, dot(cross(i.ng, T), i.btan) < 0.0);
  if ((i.flags & 1u) != 0u) { uv = vec2f(dot(i.pos, T), dot(i.pos, B)); }
  var sl = vec2f(0.0); var cav = 1.0;
  let lim = max(min(length(gx), length(gy)), 1e-5) * 10.0;
  if (length(gx) > lim) { gx *= lim / length(gx); } if (length(gy) > lim) { gy *= lim / length(gy); }
  let ms = 0.9; let M = textureSampleGrad(mk_tU, mk_s, uv / ms + i.seed * 3.0, 1, gx / ms, gy / ms) - 0.5;
  let ws = 0.5; let W = textureSampleGrad(mk_tU, mk_s, uv / ws + 0.37, 0, gx / ws, gy / ws);
  //                                        
  let vis = 1.0 - mk_ss(wv * 0.25, wv * 0.8, f);
  ${EXTRA.body || ''}
  if (pat == 1u) {
    //                                                                        
    let sk = seamK * select(1.0, 0.5, lit0 > 0.0);
    let d = i.edge; let ln = mk_line(d, 0.0016, f) * sk;
    c *= 1.0 - 0.45 * ln; cav *= 1.0 - 0.4 * ln;
    c *= 1.0 - 0.06 * (1.0 - mk_ss(0.0, 0.015, d)) * sk;
  }
  if (kind <= 2u) {
    let q = uv / wv;
    if (kind == 0u) {
      //      
      let tw = sin((q.x + q.y) * 3.14159) * vis; let cr2 = sin((q.x - q.y) * 6.2831) * vis;
      sl += vec2f(tw, tw) * 0.10 * bump + vec2f(cr2, -cr2) * 0.04 * bump;
      c *= 1.0 + tw * 0.03;
      //                                   
      let ts = 0.35; let tb = textureSampleGrad(mk_tB, mk_s, uv / ts, 4, gx / ts, gy / ts);
      sl += tb.xy * 0.12 * bump;
      c *= 1.0 + M.x * 0.03; r += M.y * 0.06;
    } else if (kind == 1u) {
      let rib = sin(q.x * 6.2831) * vis;
      sl.x += rib * 0.25 * bump; c *= 1.0 + rib * 0.08; c *= 1.0 + M.x * 0.1;
    } else {
      let rib = sin(q.y * 6.2831) * vis;
      sl.y += rib * 0.3 * bump; c *= 1.0 + rib * 0.1 + M.x * 0.1;
      s.aniso = 0.3; s.anisoDir = B;
    }
    let soil = mk_ss(0.45, 0.8, W.x) * wear * select(1.0, 0.0, mine);
    c *= mix(vec3f(1.0), vec3f(0.8, 0.79, 0.77), soil * 0.5);
    s.sheen = sheen;
  } else if (kind == 3u) {
    let ts = wv * 60.0; let tb = textureSampleGrad(mk_tB, mk_s, uv / ts, 10, gx / ts, gy / ts);
    sl += tb.xy * 0.3 * bump; r += M.x * 0.12 + (W.y - 0.5) * wear * 0.4; c *= 1.0 + M.y * 0.15 + W.x * wear * 0.5;
  } else if (kind == 4u) {
    let ts = 0.3; let tb = textureSampleGrad(mk_tB, mk_s, uv / ts, 0, gx / ts, gy / ts);
    sl += tb.xy * 0.05 * bump; r += M.x * 0.06 + mk_ss(0.5, 0.9, W.y) * wear * 0.5; c *= 1.0 - mk_ss(0.6, 0.95, W.x) * wear * 0.3;
  } else if (kind == 5u) {
    let ts = vec2f(0.4, 0.08); let tb = textureSampleGrad(mk_tB, mk_s, uv / ts, 9, gx / ts, gy / ts);
    sl += tb.xy * 0.15 * bump; r += M.x * 0.1 + (W.y - 0.5) * wear * 0.5; s.aniso = 0.4; s.anisoDir = T;
  } else if (kind == 6u) {
    r += mk_ss(0.55, 0.95, W.x) * wear * 0.6;
  } else if (kind == 8u) {
    let t = mk_pulses(uv.y / wv, 0.55, f / wv);
    let side = sin(uv.y / wv * 6.2831) * vis;
    sl.y += side * 0.5; c *= 0.6 + 0.6 * t; cav = 0.6 + 0.4 * t;
  } else if (kind == 10u) {
    let ts = 0.6; let tb = textureSampleGrad(mk_tB, mk_s, uv / ts, 5, gx / ts, gy / ts);
    r += M.x * 0.0;
  } else if (kind == 11u) {
    let q = uv / wv; let g = max(mk_pulses(q.x, 0.06, f / wv), mk_pulses(q.y, 0.06, f / wv));
    c = mix(c * (0.9 + 0.2 * mk_h2(vec2i(floor(q)), 7u)), vec3f(0.5), g * 0.6); met = mix(met, 1.0, g * 0.6);
  } else if (kind == 12u) {
    let ts = wv * 80.0; let tb = textureSampleGrad(mk_tB, mk_s, uv / ts, 4, gx / ts, gy / ts);
    sl += tb.xy * 0.4 * bump; c *= 1.0 + M.x * 0.12 - mk_ss(0.5, 0.9, W.x) * wear * 0.3; s.sheen = sheen;
  }
  s.albedo = c * i.tint; s.rough = clamp(r, 0.03, 1.0); s.metal = met; s.coat = coat; s.coatRough = cr; s.f0 = r3.x; s.cavity = cav;
  s.n = normalize(i.ng - (T * sl.x + B * sl.y));
  var em = vec3f(0.0);
  ${used.length ? `switch u32(r5.x + 0.5) { ${calls} default: {} }` : ''}
  var sunK = 1.0 - ${fl(holdK)} * whk;
  let role = u32(r5.w + 0.5);
  var dress = role != 0u; var oshade = 1.0;
  let pale = smoothstep(0.15, 0.35, mk_lum(base));
  sd_init(uv);
  if (role >= 20u) { sd_fit(role, uv, i.edge, f, x.extra); }
  else if (role >= 10u) { sunK = 1.0 - ${fl(holdK)}; sd_glove(role, i.uv, i.edge, r0.yzw, f); }
  else if (role > 0u) {
    if (F.at.z < 0.0) { dress = false; } else {
      sd_body(vec3f(F.at.xy + F.shift * 0.6, F.at.z), base, pale, f, f32((role & 3u) - 1u), F.bend, F.free);
      sdtone *= ${fl(DRESS.gain)};
      if (sdhard < 0.5) {
        let r1 = SM.d - 0.004; let r2 = SM.d - 0.0095;
        sd_row(SM.along, select(r2, r1, abs(r1) < abs(r2)), SM.n, SM.k * max(SM.lap, 0.5));
        let zw = max(0.003, f * 1.5); let z2 = (SM.d - 0.012) / zw; let e2 = exp(-z2 * z2) * SM.k * SM.lap;
        sdg += SM.n * z2 * e2 * 0.8 * min(1.0, 0.004 / zw); sdcav = max(sdcav, e2 * 0.5);
        if (lit0 <= 0.0) { sd_row(F.at.x + F.at.y, i.edge - 0.006, vec2f(0.707, -0.707), 0.8 * (1.0 - smoothstep(0.001, 0.002, f))); }
      }
    }
  }
  if (r5.z > 0.5) {
    //                                                                            
    s.rough = max(s.rough, ${fl(CLOTH.rough)}); s.f0 = min(s.f0, 0.02); s.coat = 0.0; s.metal = 0.0;
    s.sheen = max(s.sheen, ${fl(CLOTH.sheen)});
  }
  if (mine) {
    let wh = whk;
    let cv = 1.0 - exp(-F.cav * 190.0 * ${fl(CLOTH.cavity)});
    let hl = 1.0 - exp(-F.halo * 110.0 * ${fl(CLOTH.cavity)});
    let rl = 1.0 - exp(-F.roll * 260.0);
    var g = F.g * ${fl(CLOTH.relief)};
    let P = F.at.xy + vec2f(F.at.z * 3.7, 0.0);
    //                                      
    let b1 = cw_n2(P / vec2f(0.16, 0.11), 11u); let b2 = cw_n2(P / vec2f(0.07, 0.045) + 5.0, 12u);
    g += (b1.yz * 0.10 + b2.yz * 0.07) * ${fl(CLOTH.grain)} * (0.4 + 0.6 * F.free);
    //                                             
    let sm = cw_crinkle(P, f, F.bend * F.free) * ${fl(CLOTH.grain)};
    g += sm.xy;
    var tone = 1.0 + ((b1.x - 0.5) * 0.10 + (b2.x - 0.5) * 0.05) * ${fl(CLOTH.grain)};
    var occ = 1.0; var shade = 1.0;
    //                                        
    tone *= 0.975 + 0.05 * pn.x;
    //                                          
    if (SM.k > 0.0) {
      let d = SM.d; let ad = abs(d);
      let gr = mk_line(d + 0.0012, 0.0013, f) * SM.k;
      let near = (1.0 - mk_ss(0.0, 0.03, ad)) * SM.k;
      let lapE = mk_line(d - 0.011, 0.0012, f) * SM.k * SM.lap;
      let pv = 1.0 - mk_ss(0.004, 0.012, f);
      let pw = cw_n2(vec2f(SM.along / 0.022, d / 0.05), 21u);
      let pk = (1.0 - mk_ss(0.006, 0.04, ad)) * SM.k * (0.5 + 0.8 * cw_n(vec2f(SM.along / 0.12, 3.0), 22u));
      let tg = vec2f(-SM.n.y, SM.n.x);
      g += tg * pw.y * 0.22 * pk * pv * ${fl(CLOTH.grain)} + SM.n * sign(d) * -0.25 * (1.0 - mk_ss(0.0, 0.008, ad)) * SM.k;
      tone *= 1.0 - (0.30 * gr + 0.10 * lapE + 0.0) * mix(0.6, 1.0, wh) - 0.05 * near - 0.10 * pk * pv * (0.5 - pw.x);
      occ *= 1.0 - 0.35 * gr - 0.12 * near;
      shade *= 1.0 - 0.15 * gr;
    }
    // ease steep slopes so no flank turns fully away from the sun
    g = g / (1.0 + length(g) / 0.6) * (1.0 - 0.6 * sdstiff);
    s.n = normalize(mix(s.n, i.ng, 0.7 * sdstiff));
    s.n = normalize(s.n - (T * g.x + B * g.y));
    //                                                                        
    let ck = mix(0.7, 1.0, wh);
    s.cavity *= occ * (1.0 - 0.45 * cv) * (1.0 - 0.25 * hl) * (1.0 - 0.2 * sm.z);
    let dk = (1.0 - ${fl(CLOTH.dark)} * cv * ck) * (1.0 - 0.13 * hl * ck) * (1.0 - 0.08 * sm.z * ck);
    var col = s.albedo * tone * dk;
    // wear where the suit rubs: knees, elbows, forearms, seat
    let wr = saturate(F.wear) * ${fl(CLOTH.wear)} * (0.45 + 0.9 * cw_n(P / 0.035, 31u)) * (0.7 + 0.6 * cw_n(P / vec2f(0.012, 0.03), 32u));
    col = mix(col, col * vec3f(0.80, 0.78, 0.74) + vec3f(0.012), saturate(wr) * 0.8);
    s.albedo = col;
    oshade = mix(tone * dk, 1.0, 0.5 * sdhard);
    sunK *= shade * (1.0 - ${fl(CLOTH.shadow)} * (0.65 * cv + 0.35 * hl) * ck) * (1.0 - 0.12 * sm.z * ck);
    sunK = min(1.0, sunK * (1.0 + 0.10 * rl * wh));
    s.sheen *= 1.0 - 0.7 * cv;
    s.rough = clamp(s.rough - 0.06 * saturate(wr), 0.6, 1.0);
  }
  if (dress) {
    s = sd_finish(s, i, V, normalize(transpose(x.toWorld) * OF.sun.xyz), T, B, f, pale, oshade); sunK *= sdsh;
    if (role > 4u && role < 10u) {
      let k = mix(1.0, sd_form(F.at, dot(normalize(x.wn), normalize(OF.sun.xyz))), mix(0.5, 1.0, pale));
      s.albedo *= k; s.sheen *= k;
    }
  }
  if (r5.z > 0.5) {
    //                                                                          
    let q = 1.0 - saturate(dot(s.n, V)); let rim = q * q * q * ${fl(CLOTH.rim)};
    s.albedo = min(s.albedo * (1.0 + rim) + vec3f(0.05) * rim, vec3f(1.0));
  }
  let nv = dot(s.n, V); if (nv < 0.03) { s.n = normalize(s.n + V * (0.03 - nv)); }
  ${EXTRA.wgsl.includes('fn pt_extra(') ? 's = pt_extra(s, mi, V, mx);' : ''}
  var o = ofm_out(mi, mx, s); o.emit += em; o.selfShadow = 1.0 - sunK;
  return o;
}
`;
}
/*                                                        */
const shots = new Set(['wide', 'work', 'work2']);
export function install(shot) {
  if (shot) shots.add(shot);
  let prev = globalThis.__forgeSurf;
  for (let q = prev, k = 0; q && k < 8; q = q.prev, k++) if (q.crewMine) return;
  const head = 'if (ofm_special(x)) { return ofm_role(i, x); }';
  const mine = `if ((x.user.x >> 24u) == ${GATE}u) { return cw_eval(i, V, x); }`;
  const pids = prev ? prev.ids || [prev.id] : [];
  const ids = [...shots];
  ids.includes = (id) => {
    const a = prev ? pids.includes(id) : false;
    if (a) me.on = true;
    return true;
  };
  const me = {
    ...(prev || {}),
    crewMine: true,
    prev,
    id: prev?.id || 'work',
    ids,
    on: false,
    film(l) {
      me.on = false;
      prev?.film?.(l);
    },
    get near() {
      return prev?.near;
    },
    get wgsl() {
      return (prev && me.on ? prev.wgsl : '') + l2suit(code());
    },
    prepare(model, base) {
      return prev && me.on && prev.prepare ? prev.prepare(model, base) : base;
    },
    hook(src) {
      let h = prev && me.on && prev.hook ? prev.hook(src) : src;
      if (h.includes(head)) return h.replace(head, head + '\n  ' + mine);
      const o = 'fn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {';
      return (
        h.replace(o, 'fn cw_base(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {') +
        `\n${o} ${mine} return cw_base(i, V, x); }\n`
      );
    },
  };
  globalThis.__forgeSurf = installed = me;
  globalThis.__l2qWrap?.(me);
}
/*foil-hook*/
