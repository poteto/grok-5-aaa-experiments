import { visorWgsl, shotTable, complete, prefix, TABLE_MARK, TRACKS } from './visor.js';
import { aimFor, camPath } from './aim.js';
import { clothWgsl } from './cloth.js';
import { fitMats } from './suit-fit.js';
export const VISOR_TINT = [1.0, 0.78, 0.55];

const cloth = (kind, color, o, pat, pitch, k = 1, onBody = 0) => ({
  kind,
  color,
  ...o,
  shader: 'gearCloth',
  params: [pat, pitch, k, onBody],
});
const CC = globalThis.__cfg?.gear?.cloth || {};
const WHITE = CC.white ?? 0.56;
export const MATS = {
  suit: cloth(
    'fabric',
    [WHITE, WHITE * 0.992, WHITE * 0.975],
    { rough: 0.9, sheen: 0.35, f0: 0.02, weave: 0.0012, bump: 0.6, wear: 0 },
    0,
    0.001,
    1,
    1,
  ),
  suitDark: cloth(
    'fabric',
    [0.058, 0.06, 0.065],
    { rough: 0.86, sheen: 0.3, f0: 0.02, weave: 0.0016, bump: 0.5, wear: 0 },
    1,
    0.0032,
    1,
    1,
  ),
  suitGrey: cloth(
    'fabric',
    [0.2, 0.205, 0.21],
    { rough: 0.9, sheen: 0.3, f0: 0.02, weave: 0.0015, bump: 0.6, wear: 0 },
    0,
    0.001,
    1,
    1,
  ),
  flex: cloth(
    'stretch',
    [0.066, 0.068, 0.072],
    { rough: 0.92, sheen: 0.3, f0: 0.02, weave: 0.0022, bump: 0.7, wear: 0 },
    2,
    0.0026,
    1,
    1,
  ),
  glove: cloth(
    'fabric',
    [WHITE, WHITE * 0.992, WHITE * 0.975],
    { rough: 0.88, sheen: 0.3, f0: 0.02, weave: 0.0012, bump: 0.6, wear: 0.1 },
    7,
    0.001,
    1,
  ),
  seam: { kind: 'fabric', color: [0.16, 0.165, 0.17], rough: 0.88, sheen: 0.25, f0: 0.02 },
  piping: { kind: 'fabric', color: [0.27, 0.27, 0.28], rough: 0.88, sheen: 0.25, f0: 0.02 },
  strap: cloth(
    'webbing',
    [0.05, 0.052, 0.056],
    { rough: 0.84, sheen: 0.3, f0: 0.025, weave: 0.0016, bump: 0.7 },
    3,
    0.0018,
    1,
  ),
  strapLight: cloth(
    'webbing',
    [0.27, 0.27, 0.28],
    { rough: 0.84, sheen: 0.3, f0: 0.025, weave: 0.0016, bump: 0.7 },
    3,
    0.0018,
    1,
  ),
  boot: cloth('rubber', [0.04, 0.041, 0.044], { rough: 0.5, weave: 0.002, bump: 0.5, wear: 0.25 }, 6, 0.004, 1),
  sole: cloth('rubber', [0.022, 0.022, 0.023], { rough: 0.85, weave: 0.002, bump: 0.5, wear: 0.2 }, 4, 0.0015, 0.5),
  shell: { kind: 'shell', color: [0.74, 0.74, 0.73], rough: 0.3, coat: 0.8, coatRough: 0.09, bump: 0.15, wear: 0.08 },
  shellDark: {
    kind: 'shell',
    color: [0.035, 0.036, 0.04],
    rough: 0.4,
    coat: 0.25,
    coatRough: 0.2,
    bump: 0.3,
    wear: 0.15,
  },
  visor: { kind: 'visor', color: VISOR_TINT, rough: 0.05, metal: 1, coat: 0, shader: 'gearVisor', fxSurface: false },
  metal: { kind: 'metal', color: [0.78, 0.78, 0.79], rough: 0.3, metal: 1, bump: 0.3, wear: 0.15 },
  metalDark: { kind: 'metal', color: [0.2, 0.205, 0.215], rough: 0.36, metal: 1, bump: 0.3, wear: 0.2 },
  rubber: cloth('rubber', [0.024, 0.024, 0.026], { rough: 0.52, weave: 0.0015, bump: 0.5, wear: 0.15 }, 5, 0.0012, 1),
  gearSteel: { kind: 'metal', color: [0.66, 0.66, 0.67], rough: 0.2, metal: 1, bump: 0.2, wear: 0.1 },
  gearGrey: { kind: 'shell', color: [0.26, 0.265, 0.27], rough: 0.45, coat: 0.1, bump: 0.3 },
  gearSatin: { kind: 'shell', color: [0.62, 0.62, 0.61], rough: 0.42, coat: 0.15, bump: 0.3, wear: 0.15 },
  gearWebLight: cloth(
    'webbing',
    [0.36, 0.36, 0.35],
    { rough: 0.84, sheen: 0.3, f0: 0.025, weave: 0.0016 },
    3,
    0.0018,
    1,
  ),
  gearPouch: cloth(
    'fabric',
    [WHITE * 0.9, WHITE * 0.9, WHITE * 0.86],
    { rough: 0.9, sheen: 0.3, f0: 0.02, weave: 0.002, wear: 0.2 },
    0,
    0.0015,
    1,
  ),
  gearCuff: cloth(
    'fabric',
    [0.058, 0.06, 0.065],
    { rough: 0.86, sheen: 0.3, f0: 0.02, weave: 0.0016, bump: 0.5, wear: 0.1 },
    1,
    0.0032,
    1,
  ),
  gearPiping: { kind: 'rubber', color: [0.36, 0.36, 0.37], rough: 0.45, bump: 0.2 },
  gearLens: {
    kind: 'shell',
    color: [0.01, 0.012, 0.02],
    rough: 0.06,
    coat: 1,
    coatRough: 0.03,
    f0: 0.08,
    bump: 0,
    wear: 0,
  },
  gearLamp: { kind: 'lamp', color: [0.9, 0.9, 0.88], emit: [5, 4.8, 4.4] },
  gearLed: { kind: 'lamp', color: [0.1, 0.8, 0.3], emit: [0.2, 1.6, 0.5] },
  gearAmber: { kind: 'lamp', color: [0.9, 0.45, 0.05], emit: [1.8, 0.8, 0.1] },
  gearScreen: {
    kind: 'shell',
    color: [0.01, 0.012, 0.015],
    rough: 0.1,
    coat: 1,
    coatRough: 0.05,
    bump: 0,
    wear: 0,
    shader: 'gearScreen',
  },
  gearBandA: cloth('webbing', [0.42, 0.04, 0.03], { rough: 0.84, sheen: 0.3, f0: 0.025, weave: 0.0016 }, 3, 0.0018, 1),
  gearBandB: cloth('webbing', [0.03, 0.11, 0.42], { rough: 0.84, sheen: 0.3, f0: 0.025, weave: 0.0016 }, 3, 0.0018, 1),
  gearBoot: {
    kind: 'rubber',
    color: [0.075, 0.077, 0.082],
    rough: 0.55,
    weave: 0.002,
    bump: 0.4,
    wear: 0.2,
    shader: 'gearBoot',
  },
  gearRed: { kind: 'shell', color: [0.5, 0.04, 0.025], rough: 0.4, coat: 0.3 },
  gearCollar: cloth(
    'stretch',
    [0.11, 0.113, 0.118],
    { rough: 0.92, sheen: 0.3, f0: 0.02, weave: 0.0024, bump: 0.8 },
    2,
    0.003,
    1,
  ),
};

for (const [a, n] of Object.entries({
  fabric: 'suit',
  white: 'suit',
  charcoal: 'gearCuff',
  panel: 'suitDark',
  webbing: 'strap',
}))
  MATS[a] = MATS[n];

const SHARED_CLOTH = ['suit', 'suitDark', 'suitGrey', 'flex', 'seam', 'piping', 'strap', 'strapLight'];
const bodyCloth = globalThis.__cfg?.gear?.bodyCloth !== false;
if (!bodyCloth) {
  MATS.gearStrap = MATS.strap;
  for (const n of [...SHARED_CLOTH, 'fabric', 'white', 'panel', 'webbing']) delete MATS[n];
}
fitMats(MATS);
/*                                        */
export const NAMES = {
  fabric: 'suit',
  charcoal: 'gearCuff',
  knit: 'flex',
  grey: 'gearGrey',
  rubber: 'rubber',
  webbing: bodyCloth ? 'strap' : 'gearStrap',
  webbingLight: 'gearWebLight',
  pouch: 'gearPouch',
  metal: 'metal',
  steel: 'gearSteel',
  dark: 'metalDark',
  shell: 'shell',
  polymer: 'gearSatin',
  trim: 'shellDark',
  boot: 'boot',
  felt: 'sole',
  pipingLight: 'gearPiping',
  visor: 'visor',
  lens: 'gearLens',
  lamp: 'gearLamp',
  led: 'gearLed',
  amber: 'gearAmber',
  screen: 'gearScreen',
  zip: 'zip',
  cuff: 'gearCuff',
  overboot: 'gearBoot',
  red: 'gearRed',
  collar: 'gearCollar',
};
const BOOT = /* wgsl */ `
fn gearBoot_h(p: vec2f) -> f32 { var q = fract(vec3f(p.x, p.y, p.x) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn gearBoot_n(p: vec2f) -> vec3f { let i = floor(p); let u = fract(p); let w = u * u * (3.0 - 2.0 * u); let dw = 6.0 * u * (1.0 - u);
  let a = gearBoot_h(i); let b = gearBoot_h(i + vec2f(1, 0)); let c = gearBoot_h(i + vec2f(0, 1)); let d = gearBoot_h(i + vec2f(1, 1)); let k = a - b - c + d;
  return vec3f(a + (b - a) * w.x + (c - a) * w.y + k * w.x * w.y, dw * (vec2f(b - a, c - a) + k * w.yx)); }
fn gearBoot_ln(x: f32, w: f32, f: f32) -> f32 { let e = max(f, 2e-4); let ww = max(w, e * 0.5); return (1.0 - smoothstep(ww - e * 0.5, ww + e * 0.5, abs(x))) * (w / ww); }
fn gearBoot_box(p: vec2f, b: vec2f, r: f32) -> f32 { let q = abs(p) - b + r; return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r; }
fn gearBoot(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {
  var s = s0;
  let la = length(i.dpx); let lb = length(i.dpy);
  let f = clamp(max(sqrt(la * lb), max(la, lb) / 6.0), 2e-5, 1.0);
  let T = normalize(i.tangent - i.ng * dot(i.tangent, i.ng) + vec3f(1e-6));
  let B = cross(i.ng, T) * select(1.0, -1.0, dot(cross(i.ng, T), i.btan) < 0.0);
  let uv = i.uv; //                                                                      
  var c = s0.albedo; var r = s0.rough; var g = vec2f(0.0);
  //                                           
  let vis = 1.0 - smoothstep(0.0005, 0.0015, f);
  let wv = uv / 0.0022 * 6.2832;
  g += vec2f(cos(wv.x), cos(wv.y)) * 0.05 * vis; c *= 1.0 + 0.07 * sin(wv.x) * sin(wv.y) * vis;
  let broad = gearBoot_n(uv * 9.0);
  let cr = gearBoot_n(vec2f(uv.x * 16.0, uv.y * 55.0) + broad.x * 2.0);
  let ank = exp(-pow((uv.y - 0.25) / 0.07, 2.0)) * (0.4 + 0.6 * (1.0 - smoothstep(0.03, 0.12, abs(uv.x))));
  g += cr.yz * vec2f(0.03, 0.10) * (0.25 + ank);
  c *= 0.92 + 0.16 * broad.x; r += (cr.x - 0.5) * 0.1;
  //                                                    
  let cuff = uv.y - 0.455;
  let front = select(1.0, uv.x, uv.y < 0.455);
  let toe = uv.y - 0.035 - 0.03 * (1.0 - smoothstep(0.0, 0.1, abs(uv.x)));
  let flap = gearBoot_box(uv - vec2f(0.085, 0.375), vec2f(0.04, 0.075), 0.015);
  let sd = min(min(abs(cuff), abs(front)), min(abs(toe), abs(flap)));
  let seam = gearBoot_ln(sd, 0.0011, f);
  let stitch = gearBoot_ln(sd - 0.005, 0.0006, f) * mix(step(0.4, fract((uv.x + uv.y) / 0.005)), 0.6, smoothstep(0.001, 0.003, f));
  c *= 1.0 - 0.55 * seam; c = mix(c, c * 1.9 + 0.02, stitch * 0.8);
  let inFlap = 1.0 - smoothstep(-f, f, flap); let inToe = 1.0 - smoothstep(-f, f, toe);
  c *= 1.0 + 0.12 * inFlap; c *= 1.0 - 0.2 * inToe; r -= 0.08 * inToe;
  g += vec2f(0.0, 0.3) * gearBoot_ln(cuff + 0.003, 0.002, f);
  //                                 
  let tab = 1.0 - smoothstep(-f, f, gearBoot_box(uv - vec2f(0.085, 0.425), vec2f(0.014, 0.006), 0.001));
  c = mix(c, vec3f(0.42), tab); r = mix(r, 0.35, tab);
  //                        
  let zx = uv.x + 0.1225; let zon = smoothstep(0.1, 0.11, uv.y);
  let tape = gearBoot_ln(zx, 0.008, f) * zon; let teeth = gearBoot_ln(zx, 0.0035, f) * zon;
  let tt = mix(step(0.5, fract(uv.y / 0.004 + step(0.0, zx) * 0.5)), 0.5, smoothstep(0.001, 0.003, f));
  c = mix(c, vec3f(0.018), tape); c = mix(c, vec3f(0.05 + 0.08 * tt), teeth);
  r = mix(r, 0.4, teeth); g.y += (tt - 0.5) * 0.5 * teeth;
  s.albedo = c; s.rough = clamp(r, 0.05, 1.0); s.cavity = s0.cavity * (1.0 - 0.4 * seam);
  s.n = normalize(s0.n + T * g.x + B * g.y);
  return s;
}`;
const SCREEN = /* wgsl */ `
fn gearScreen(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf { var s = s0; s.albedo = vec3f(0.01); s.n = i.ng; return s; }
fn gearScreen_emit(s: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> vec3f {
  //                                                 
  let u = i.uv; var e = vec3f(0.004, 0.008, 0.012);
  for (var k = 0; k < 3; k++) {
    let y = 0.52 - f32(k) * 0.52; let lv = 0.8 - f32(k) * 0.2;
    let row = step(abs(u.y - y), 0.12);
    let bar = row * step(-0.3, u.x) * step(u.x, 0.82);
    let on = step((u.x + 0.3) / 1.12, lv) * step(0.22, fract(u.x * 8.0));
    let col = select(vec3f(0.35, 0.8, 1.0), vec3f(0.4, 1.0, 0.55), k == 0);
    e += col * bar * (0.08 + on);
    e += vec3f(0.7) * step(abs(u.y - y), 0.07) * step(abs(u.x + 0.62), 0.18) * step(0.35, fract(u.x * 13.0 + f32(k) * 0.37));
  }
  return e * 0.35;
}`;
const VISOR_MAIN = /* wgsl */ `
fn gearVisor(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {
  var s = s0; s.albedo = vec3f(0.0); s.metal = 1.0; s.rough = 0.6; s.coat = 0.0; s.sheen = 0.0; s.aniso = 0.0; s.f0 = 0.0; s.n = i.ng; s.cavity = 1.0; return s;
}
fn gearVisor_emit(s: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> vec3f {
  let la = length(i.dpx); let lb = length(i.dpy);
  let foot = clamp(max(sqrt(la * lb), max(la, lb) / 6.0), 2e-5, 1.0);
  let unit = max(dot(OF.sunE.rgb, vec3f(0.3333)), 0.5) / 3.14159;
  var taps = 1; if (foot < 0.008) { taps = 2; } if (foot < 0.003) { taps = 4; } if (foot < 0.0012) { taps = 6; }
  let edge = select(i.edge, 1.0, i.edge <= 0.0 && (i.flags & 1u) != 0u);
  return gearVisor_visor(x.pos + OF.cam.xyz, normalize(i.ng), -normalize(x.pos), i.pos, x.toWorld, x.time, foot, edge, taps, clamp(i32(x.extra.x + 0.5), 0, 1)) * unit;
}`;

const st = { L: null, H: [0, 1.7, 0], shots: new Map(), earth: null, film: null, fixtures: {} };
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cfg = () => globalThis.__cfg?.gear || {};
function lightFor(earth, sun) {
  const Z = earth.map((v) => -v),
    el = Math.asin(Math.max(-1, Math.min(1, dt(sun, Z)))),
    want = Math.max(el, (38 * Math.PI) / 180);
  let p = sun.map((v, i) => v - Z[i] * dt(sun, Z));
  if (Math.hypot(...p) < 1e-4) p = [1, 0, 0];
  p = nrm(p);
  return nrm(p.map((v, i) => v * Math.cos(want) + Z[i] * Math.sin(want)));
}
function defaultEarth(L) {
  const g = nrm([0.18, -0.95, 0.23]);
  return L.earth?.dir ? nrm(L.earth.dir) : g;
}
const I3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
function baseShot(id, o = {}) {
  const L = st.L,
    sun = nrm(o.sun || L.sun),
    earth = defaultEarth(L);
  return {
    id,
    t0: o.t0 ?? 0,
    t1: (o.t0 ?? 0) + (o.dur ?? 1e4),
    toLocal: I3,
    origin: [0, 0, 0],
    sun,
    earth,
    earthR: Math.asin(6371 / 6791),
    light: lightFor(earth, sun),
    track: null,
  };
}
export function shaders(L, H, pane, SK) {
  st.L = complete(L);
  st.H = H;
  st.pane = pane;
  const tune = { ...(cfg().tune || {}) };
  return {
    gearVisor: visorWgsl(st.L, [baseShot('*')], H, tune) + VISOR_MAIN,
    gearCloth: clothWgsl(SK, CC),
    gearBoot: BOOT,
    gearScreen: SCREEN,
  };
}
/*                                                                      */
export async function noteShot(o, solve, headC) {
  const ctx = o.ctx || {},
    id = o.shot || ctx.shot || 'work';
  if (o.fixtures && Object.keys(o.fixtures).length) st.L = complete(st.L, o.fixtures);
  if (!st.tried) {
    st.tried = true;
    try {
      st.crewMats = await import(new URL('../mats.js', import.meta.url).href);
    } catch {
      st.crewMats = null;
    }
    try {
      st.earth = await import(new URL('../../stage/earth.js', import.meta.url).href);
    } catch {
      st.earth = null;
    }
  }
  if (st.shots.has(id)) return;
  const dur = o.duration || ctx.duration || st.L.shots?.[id] || 5;
  let t0 = ctx.start;
  if (t0 == null) {
    t0 = 0;
    for (const k in st.L.shots || {}) {
      if (k === id) break;
      t0 += st.L.shots[k];
    }
  }
  const S = baseShot(id, { sun: ctx.sun, t0, dur });
  S.ctx = { cam: ctx.cam, camKeys: ctx.camKeys, frame: ctx.frame };
  S.dur = dur;
  if (ctx.earth?.length === 3) {
    S.earth = nrm(ctx.earth);
    S.light = lightFor(S.earth, S.sun);
  }
  if (typeof o.perform === 'function')
    sample(S, (t) => {
      const r = o.perform(t) || {};
      return { a: r.a && solve(r.a), b: r.b && solve(r.b), sat: r.sat || r.bag };
    });
  st.shots.set(id, S);
}
function sample(S, at) {
  const dur = S.dur || 5,
    headC = st.H;
  try {
    const track = [],
      heads = [[], []];
    for (let i = 0; i < TRACKS; i++) {
      const r = at((dur * i) / (TRACKS - 1)) || {},
        row = [];
      const own = [];
      for (const w of ['a', 'b']) {
        heads[w === 'a' ? 0 : 1].push(r[w]?.skin?.head ? Array.from(r[w].skin.head) : null);
        if (!r[w]) {
          row.push(null, null);
          for (let k = 0; k < 8; k++) own.push(null);
          continue;
        }
        const s = r[w],
          J = (n) => s.joint[n].pos;
        row.push(
          s.point('pelvis', [0, 0.25, 0]).map((v, k) => (v + J('shinL')[k] + J('shinR')[k]) / 3),
          s.point('head', headC),
        );
        const m = s.skin.head,
          inv = (p) => {
            const d = [p[0] - m[12], p[1] - m[13], p[2] - m[14]];
            return [0, 4, 8].map((c) => m[c] * d[0] + m[c + 1] * d[1] + m[c + 2] * d[2]);
          };
        for (const p of [
          J('armL'),
          J('armR'),
          J('foreL'),
          J('foreR'),
          J('handL'),
          J('handR'),
          s.point('chest', [0, 1.34, -0.01]),
          J('pelvis'),
        ])
          own.push(inv(p));
      }
      const sat = r.sat || r.bag;
      row.push(sat?.pos ? Array.from(sat.pos) : null, ...own);
      track.push(row);
    }
    S.track = track;
    S.heads = heads;
  } catch (e) {
    console.warn('gear: track', e);
  }
}
/*                                        */
export function noteAssembled(q, F, crew) {
  const id = q.works?.id || q.id;
  let S = st.shots.get(id);
  if (!S) {
    S = baseShot(id, { dur: q.shot?.duration || 5 });
    S.dur = q.works?.duration || q.shot?.duration || 5;
    st.shots.set(id, S);
  }
  S.q = q;
  S.F = F || q.works?.frame;
  S.qid = q.id;
  if (typeof crew?.at === 'function') sample(S, (t) => crew.at(t));
  S.aimed = null;
}
function resolveShot(S, fs, idx) {
  const q = S.q || globalThis.__works?.[S.id],
    F = S.F || q?.works?.frame || S.ctx?.frame;
  const out = { ...S };
  let tl = (v) => v;
  if (F?.matrix) {
    const M = Array.from(F.matrix),
      ax = [nrm(M.slice(0, 3)), nrm(M.slice(4, 7)), nrm(M.slice(8, 11))];
    out.toLocal = [0, 1, 2].map((c) => [ax[0][c], ax[1][c], ax[2][c]]);
    out.origin = M.slice(12, 15);
    tl = (v) => nrm(ax.map((a) => dt(a, v)));
  }
  const sh = fs || q?.shot || {};
  if (fs) {
    out.t0 = fs.start;
    out.t1 = fs.end ?? fs.start + fs.duration;
  }
  if (q?.works?.sun) out.sun = nrm(q.works.sun);
  else if (sh.sun?.dir) out.sun = tl(sh.sun.dir);
  out.light = lightFor(out.earth, out.sun);
  const setE = (c, r, l) => {
    out.earth = tl(nrm(c));
    if (r) out.earthR = r > 3.2 ? (r * Math.PI) / 180 : r;
    out.light = l ? tl(nrm(l)) : lightFor(out.earth, out.sun);
  };
  try {
    let info = null;
    if (idx != null) info = globalThis.__star?.sky?.info?.(idx) || globalThis.__earth?.info?.(idx);
    if (info?.center && Math.hypot(...info.center) > 0) setE(info.center, info.radius, info.light);
    else if (sh.earth && st.earth?.place && sh.camera?.keys?.length) {
      const K = sh.camera.keys,
        a = K[0],
        b = K[K.length - 1],
        mid = (u, v) => u.map((x, i) => (x + v[i]) / 2);
      const E = { ...st.earth.DEFAULTS, ...sh.earth };
      const G = st.earth.place(
        E,
        {
          position: mid(a.position, b.position),
          target: mid(a.target, b.target),
          up: a.up || [0, 1, 0],
          fovY: a.fovY || sh.camera.fovY || 50,
        },
        sh.sun?.dir || out.sun,
      );
      setE(
        G.Z.map((v) => -v),
        Math.asin(6371 / (6371 + E.alt)),
        G.L,
      );
    } else {
      const ss = sh.look?.skyStage;
      const d = ss?.dir || ss?.earth?.dir || q?.fxKit?.earth?.dir;
      if (d?.length === 3) setE(d);
    }
  } catch (e) {
    console.warn('gear: earth placement', e);
  }
  if (cfg().earth) {
    out.earth = nrm(cfg().earth);
    out.light = lightFor(out.earth, out.sun);
  } else if (cfg().trueEarth === false) frameEarth(out);
  out.aim = cfg().trueEarth === true || cfg().aim === false ? null : aimShot(S, q, out, F);
  return out;
}
function aimShot(S, q, out, F) {
  if (!S.heads || !st.pane) return null;
  const key = out.earth.join();
  if (S.aimed?.key === key) return S.aimed.aim;
  let aim = null;
  try {
    const dur = q?.works?.duration || S.dur || 5;
    let keys = q?.works?.camera;
    if (!keys?.length && q?.shot?.camera?.keys?.length) {
      const M = F?.matrix ? Array.from(F.matrix) : null,
        ax = M && [M.slice(0, 3), M.slice(4, 7), M.slice(8, 11)];
      const ld = (v) => (M ? ax.map((a) => dt(a, v)) : v),
        lp = (p) => (M ? ld([p[0] - M[12], p[1] - M[13], p[2] - M[14]]) : p);
      keys = q.shot.camera.keys.map((k) => ({
        ...k,
        position: lp(k.position),
        target: lp(k.target),
        up: ld(k.up || [0, 1, 0]),
      }));
    }
    keys ||= S.ctx?.camKeys || S.ctx?.cam || st.L.cams?.[S.id];
    const cam = camPath(keys, dur);
    if (!st.paneS) st.paneS = st.pane();
    const T = cfg().aim || {};
    aim = S.heads.map((heads, who) =>
      aimFor({
        L: st.L,
        H: st.H,
        pane: st.paneS,
        heads,
        arms: S.track.map((r) => r.slice(5 + who * 8, 13 + who * 8)),
        cam,
        earth: out.earth,
        earthR: out.earthR,
        sun: out.sun,
        who,
        cv: cfg().tune?.curve ?? 1,
        T: { ...T, ...(T[S.id] || {}), ...(T[S.id]?.[who ? 'b' : 'a'] || {}) },
      }),
    );
    (globalThis.__gearAim ||= {})[S.id] = aim;
  } catch (e) {
    console.warn('gear: aim', e);
  }
  S.aimed = { key, aim };
  return aim;
}
/*                                                                                                                                       */
function frameEarth(S) {
  const L = st.L,
    a = ((L.door.az || 0) * Math.PI) / 180,
    g = [Math.sin(a), 0, Math.cos(a)];
  const heads = (S.track || []).flatMap((r) => [r[1], r[3]]).filter(Boolean);
  if (heads.length && heads.every((p) => Math.hypot(p[0], p[2]) > L.bay.r)) return;
  const ang = Math.acos(Math.max(-1, Math.min(1, dt(S.earth, g))));
  const lo = S.earthR - 0.22,
    hi = S.earthR + 0.06;
  if (ang > lo && ang < hi) return;
  let side = S.earth.map((v, i) => v - g[i] * dt(S.earth, g));
  if (Math.hypot(...side) < 0.05) side = [0, -1, 0];
  side = nrm(side);
  if (side[1] > -0.3) side = nrm([side[0] * 0.5, -1, side[2] * 0.5]);
  const want = ang <= lo ? lo + 0.06 : hi - 0.06;
  S.earth = nrm(g.map((v, i) => v * Math.cos(want) + side[i] * Math.sin(want)));
  S.light = lightFor(S.earth, S.sun);
}
function table() {
  const list = [];
  if (st.film?.length)
    st.film.forEach((fs, i) => {
      const S = [...st.shots.values()].find((s) => s.qid === fs.id || s.id === fs.id) || [...st.shots.values()][0];
      if (S) list.push(resolveShot(S, fs, i));
    });
  if (!list.length) for (const S of st.shots.values()) list.push(resolveShot(S));
  if (!list.length) list.push(baseShot('*'));
  return prefix(shotTable(list, st.H));
}
/*                                                                                         */
export function hookLate() {
  const prev = globalThis.__forgeSurf;
  if (!prev) return false;
  for (let q = prev, k = 0; q && k < 12; q = q.prev || q.gearPrev, k++) if (q.gearMine) return true;
  const OUT = 'var o = ofm_out(i, x, s);',
    HAS = 'const gearCloth_HAS = false;';
  const sunHook = (src) => {
    const k = src.indexOf(HAS);
    if (k < 0) return src;
    const o = src.indexOf(OUT, k);
    if (o < 0) return src;
    return (
      src.slice(0, o + OUT.length) +
      ' o.selfShadow = max(o.selfShadow, gearCloth_sun);' +
      src.slice(o + OUT.length)
    ).replace(HAS, 'const gearCloth_HAS = true;');
  };
  const layerHook = (src) => {
    const LAY = 'const gearCloth_LAYERED = false;';
    if (!src.includes(LAY)) return src;
    const C = st.crewMats?.CLOTH,
      has = C && typeof C === 'object' && 'own' in C;
    if (!has && !src.includes('fn cw_fold(')) return src;
    const on = has ? C.own > 0 : !/let mine = pat == 1u && false;/.test(src);
    src = src.replace('const gearCloth_BARE = false;', 'const gearCloth_BARE = true;');
    return on ? src.replace(LAY, 'const gearCloth_LAYERED = true;') : src;
  };
  const swap = (src0) => {
    const src = layerHook(sunHook(src0));
    const a = src.indexOf(TABLE_MARK[0]),
      b = src.indexOf(TABLE_MARK[1]);
    if (a < 0 || b < 0) return src;
    try {
      return src.slice(0, a) + table() + src.slice(b + TABLE_MARK[1].length);
    } catch (e) {
      console.warn('gear: shot table', e);
      return src;
    }
  };
  const me = Object.create(prev);
  Object.defineProperties(
    me,
    Object.getOwnPropertyDescriptors({
      gearMine: true,
      gearPrev: prev,
      prev,
      film(l) {
        st.film = l;
        return prev.film?.(l);
      },
      get wgsl() {
        return swap(prev.wgsl);
      },
      get near() {
        return prev.near;
      },
      prepare(m, b) {
        return prev.prepare ? prev.prepare(m, b) : b;
      },
      hook(src) {
        return prev.hook ? prev.hook(src) : src;
      },
    }),
  );
  for (const k of ['id', 'ids']) Object.defineProperty(me, k, { get: () => prev[k], enumerable: true });
  globalThis.__forgeSurf = me;
  return true;
}
