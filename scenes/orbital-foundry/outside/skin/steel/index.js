import { LAYOUT, WELDS } from './layout.js';
import { KINDS, GRID, FAR, DOM, BEND, sites, place, grid, variant, bend, far as farMap } from './marks.js';
import { welds } from './welds.js';
import { caps, CAP_TAG } from './cap.js';
import { macroOf, register, apply } from './macro.js';
import { richOf, unpack, RW, RG, RVAR, enrich } from './rich.js';
export { welds };
const files = {};
(globalThis.__spent ||= []).push([
  'steelFiles',
  () => {
    for (const k in files) {
      files[k].then(
        (__f) => {
          globalThis.__mf?.(__f);
        },
        () => {},
      );
      delete files[k];
    }
    return 0;
  },
]);
const get = (env, n) => {
  const [f, o, len] = LAYOUT[n];
  return (files[f] ||= env.loadBin(new URL(`./assets/${f}.bin`, import.meta.url))).then((b) => b.slice(o, o + len));
};
export const defaults = {
  relief: 0.9,
  wave: 0.8,
  kink: 1,
  fine: 1,
  tint: 0,
  grain: 1.3,
  marks: 1,
  dark: 0.3,
  quiet: 0,
  rough: 0.16,
  beadRough: 0.3,
  markRough: 0.26,
  scatter: 0.08,
  breaks: 1,
  color: [0.62, 0.62, 0.63],
  aniso: 0.4,
  hold: 1.5,
  flapRough: 0.3,
  flapTone: 0.95,
  flapRib: 0.7,
  flapMetal: 1,
  flapDish: 1.05,
  flapSheen: 0.08,
  caps: true,
  flapSmooth: 1,
  macro: 1,
  rich: 1.5,
  plain: false,
};

export const mirror = (env) => {
  const c = { ...defaults, ...env?.cfg };
  return { roughBase: 0.16, weldBreak: 0, wave: c.plain ? 1 : Math.max(0.4, 1 - 0.6 * Math.min(1, +c.wave / 0.8)) };
};
/*                                                                               */
export const surrounds = false;
/*                                                                                                                   */
export const finish = {
  grey: true,
  broken: true,
  dark: 0.4,
  rough: [0.22, 0.3],
  crown: 0.0008,
  ripple: 0.0035,
  dot: 0.3,
  wave: { rms: 0.0069, bay: 0.0084, p95: 0.0134, max: 0.036, across: [0.15, 0.4], along: [0.6, 1.3] },
};

/*                                                            */
export const alts = { duller: { wave: 0.65 } };

const VAR = [
  [0.86, 0.9, 0.06, 0.1],
  [1.0, 1.0, -0.04, 0.4],
  [1.12, 1.15, 0.03, 0.6],
  [0.92, 1.3, -0.08, 0.25],
  [1.05, 0.75, 0.09, 0.5],
  [0.82, 1.05, 0.0, 0.0],
  [1.16, 0.95, -0.06, 0.35],
  [0.96, 1.2, 0.05, 0.9],
];
const shapeOf = (k, n, V = VAR) => {
  const [, r, len, ang, , , sh] = KINDS[k],
    [s, st, t] = V[n];
  if (sh) return [r * (0.9 + (0.2 * (s - 0.75)) / 0.45), len, ang];
  const long = len > 0.012;
  return [r * s, len * (long ? 0.85 + (0.3 * (st - 0.6)) / 0.9 : st), ang + (t * (long ? 0.3 : 2.5) * 180) / Math.PI];
};
let MARKS = null,
  SITES = null,
  MAC = null;
export async function setup(env) {
  const baked = new Float32Array(await get(env, 'marks'));
  SITES = sites(env);
  MARKS = place(baked, env);
  MAC = macroOf(env.cfg) > 0 && richOf(env.cfg) > 0 ? register(await env.texkit(), env.cfg) : null;
}
/*                                                                                                                 */
export function marks(env = {}, o = {}) {
  if (!MARKS) return [];
  const pr = env.profile || {},
    R = pr.R || WELDS.R,
    lee = ((pr.centre ?? 180) + 180) % 360,
    out = [];
  for (let i = 0; i < MARKS.length; i += 4) {
    const x = MARKS[i + 1];
    if ((o.x0 !== undefined && x < o.x0) || (o.x1 !== undefined && x > o.x1)) continue;
    const k = MARKS[i + 3],
      [kind, , , , , , sh] = KINDS[k],
      [radius, len, angle] = shapeOf(k, variant(MARKS[i], x));
    out.push({
      x,
      th: lee + ((MARKS[i] / R) * 180) / Math.PI,
      kind,
      strength: MARKS[i + 2],
      radius,
      length: sh === 1 || sh === 2 ? 2 * len : 2 * (len + radius),
      angle,
    });
  }
  return out;
}
export function build(ctx, env) {
  const c = { ...defaults, ...env.cfg };
  return c.plain || !c.caps ? {} : { statics: caps(ctx, env, Math.min(1, +c.flapSmooth)) };
}
export const textures = (env) => {
  const T = (width, height, wrap, fallback, data) => ({
    width,
    height,
    wrap,
    fallback,
    format: 'rgba8',
    kind: 'data',
    compress: false,
    data,
  });
  const raw = (n) => () => get(env, n).then((b) => new Uint8Array(b));
  const rich = richOf(env.cfg) > 0,
    R = (n) => () =>
      (files.rich ||= env.loadBin(new URL('./assets/rich.bin', import.meta.url))).then((b) => unpack(b)[n]);
  const all = {
    bend: T(768, 2560, 'clamp', [0.5, 0.5, 0.5, 0.5], () => {
      const c = { ...defaults, ...env.cfg };
      return Promise.all([get(env, 'bend'), get(env, 'wave')]).then(([b, w]) => {
        const o = bend(new Uint8Array(b), new Uint8Array(w), +c.relief, +c.wave);
        globalThis.__mf?.(b, w);
        return o;
      });
    }),
    far: T(FAR.w, FAR.h, 'clamp', [0, 0, 0, 0.5], () =>
      get(env, 'far').then((b) => {
        const o = farMap(MARKS, SITES, new Uint8Array(b));
        globalThis.__mf?.(b);
        return o;
      }),
    ),
    welds: rich
      ? T(RW.w, RW.h, 'repeat', [0.5, 0.5, 0.5, 0], R('welds'))
      : T(4096, 1024, 'repeat', [0.5, 0.5, 0, 0], raw('welds')),
    grain: rich
      ? T(RG.w, RG.h, 'repeat', [0.5, 0.5, 0.5, 0.5], R('grain'))
      : T(2048, 1024, 'repeat', [0.5, 0.5, 0.5, 0.5], raw('grain')),
    cells: T(GRID.tw, GRID.th, 'clamp', [0, 0, 0, 0], () => grid(MARKS, SITES)),
  };
  return MAC ? { ...all, ...MAC } : all;
};

function flapPlan(F, pitch, gap) {
  const nrm = (a) => {
      const l = Math.hypot(...a) || 1;
      return a.map((v) => v / l);
    },
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const ax = nrm(F.b.map((v, i) => v - F.a[i])),
    dt = dot(F.dir, ax),
    D = nrm(F.dir.map((v, i) => v - ax[i] * dt));
  const al = F.along || [1, 0, 0];
  const O = F.outline.map(([x, y]) => {
    const r = al.map((v, i) => v * x + F.dir[i] * y);
    return [dot(r, ax), dot(r, D)];
  });
  const aft = F.a[0] < 0,
    len = O[1][0],
    span = Math.max(O[2][1], O[3][1]);
  const root = gap + 0.25;
  const out = (t) => [O[3][0] + (O[2][0] - O[3][0]) * t, O[3][1] + (O[2][1] - O[3][1]) * t];
  const lo = Math.min(O[0][0], O[3][0]);
  let braces, spar;
  if (aft) {
    spar = span * 0.56;
    braces = [
      [
        [3.0, root],
        [5.0, span - 0.5],
      ],
      [
        [6.1, root],
        [4.6, spar],
      ],
      [
        [6.1, root],
        [7.6, span - 0.6],
      ],
      [
        [9.2, root],
        [8.0, spar],
      ],
      [
        [2.6, spar],
        [1.2, span - 0.4],
      ],
    ];
  } else {
    spar = span * 0.62;
    const m = [len * 0.47, root];
    braces = [
      [m, out(0.12)],
      [m, out(0.95)],
    ];
  }
  const P3 = ([x, y]) => al.map((v, i) => F.a[i] + v * x + F.dir[i] * y);
  const t0 = P3(F.outline[0]),
    t1 = P3(F.outline[3]),
    up = nrm(F.up),
    te = nrm(t1.map((v, i) => v - t0[i]));
  let tn = nrm([te[1] * up[2] - te[2] * up[1], te[2] * up[0] - te[0] * up[2], te[0] * up[1] - te[1] * up[0]]);
  if (tn[0] > 0) tn = tn.map((v) => -v);
  const T0 = (F.thick || 0.5) / 2,
    T1 = T0 * (F.tipK || 0.7);
  const ab = F.b.map((v, i) => v - F.a[i]),
    L = ab[0] || 1,
    wB = dot(ab, up),
    reach = F.reach || span;
  const face = nrm(up.map((v, i) => v - (al[i] * wB) / L + (D[i] * (T0 - T1)) / reach));
  return {
    ax,
    D,
    aft,
    len,
    span,
    root,
    spar,
    braces,
    lo,
    pitch,
    plate: [
      [...t0, T0],
      [...te, T1],
      [...tn, Math.hypot(...t1.map((v, i) => v - t0[i]))],
      [...up, 0],
      [...face, 0],
    ],
  };
}
export function wgsl(env) {
  const c = { ...defaults, ...env.cfg },
    f = env.f;
  if (c.plain) return 'fn sk_steel(c: SkCtx) -> SkSurf { return sk_steel_base(c); }';
  const W = WELDS,
    N = W.seams.length,
    top = W.x0 + N * W.ring;
  const wear = Math.min(2, Math.max(0, Number.isFinite(+env.wear) ? +env.wear : 1));
  const tri = (a, b, d) => (wear <= 1 ? a + (b - a) * wear : b + (d - b) * (wear - 1));
  const v4 = (a) => `vec4f(${a.map(f).join(', ')})`;
  const skirtEnd = W.x0 + 4 * W.ring;
  const feat = !!(env.mods?.features && !env.mods.features.legacy);
  const FL = (env.profile?.flaps || []).filter((q) => q.outline?.length === 4 && q.dir && q.up).slice(0, 4);
  const NB = 6,
    FS = 9 + NB;
  const flT = FL.flatMap((F) => {
    const P = flapPlan(F, c.flapRib, feat ? (F.a[0] < 0 ? 0.32 : 0.24) : 0);
    const B = Array.from({ length: NB }, (_, i) =>
      P.braces[i] ? [...P.braces[i][0], ...P.braces[i][1]] : [0, -50, 0, -49],
    );
    return [
      [...F.a, P.aft ? 1 : 0],
      [...P.ax, P.len],
      [...P.D, P.span],
      [P.root, P.spar, P.lo, P.braces.length],
      ...B,
      ...P.plate,
    ];
  });
  const kA = [],
    kB = [],
    rich = richOf(c),
    V = rich > 0 ? VAR.map((v, i) => v.map((x, j) => x + (RVAR[i][j] - x) * Math.min(1, rich))) : VAR;
  for (let n = 0; n < 8; n++)
    KINDS.forEach(([, , l0, , h, t, s], k) => {
      const [r, l, a] = shapeOf(k, n, V),
        fin = V[n][3];
      kA.push([r, l, Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)]);
      kB.push([h * (0.7 + 0.6 * fin), t * (0.3 + 1.2 * fin), s + (l0 > 0.012 ? 4 : 0), fin]);
    });
  const code = /* wgsl */ `
const st_RELIEF = ${f(c.relief)}; const st_FINE = ${f(c.fine)}; const st_GRAIN = ${f(c.grain)}; const st_MARKS = ${f(c.marks)};
const st_TINT = ${f(c.tint * tri(0.6, 1, 1.5))}; const st_TRACE = ${f(tri(0, 0.7, 1.3))};
const st_R0 = ${f(c.rough + tri(-0.005, 0, 0.01))}; const st_RB = ${f(c.beadRough)}; const st_RM = ${f(c.markRough)}; const st_AN = ${f(c.aniso)}; const st_HOLD = ${f(c.hold)};
const st_FSM = ${f(Math.min(1, Math.max(0, +c.flapSmooth)))}; const st_SCAT = ${f(c.scatter)}; const st_KINK = ${f((c.kink * c.relief) / 0.9)}; const st_BRK = ${f(c.breaks)};
const st_DARK = ${f(c.dark)};
const st_F0 = vec3f(${c.color.map(f).join(', ')});
${env.arr(
  'st_seam',
  W.seams.map((s) => [s[0] ?? 100, s[1] ?? 100, 100, s.length]),
)}
${env.arr('st_welds', W.welds)}
${env.arr('st_sheet', W.sheets)}
${env.arr(
  'st_strip',
  W.strips.map(([w, h]) => [w * 0.5, h, 0, 0]),
)}
${env.arr('st_ka', kA)}
${env.arr('st_kb', kB)}
${env.arr('st_fl', flT)}
const st_O = vec2f(${f(DOM.u0)}, ${f(DOM.v0)});
const st_S = vec2f(${f(DOM.uw)}, ${f(DOM.vh)});
const st_X0 = ${f(W.x0)}; const st_RING = ${f(W.ring)}; const st_NR = ${N}; const st_NOSE = ${f(top)}; const st_DBL = ${f(W.dbl)};
const st_TIER = ${f(W.tier)}; const st_GORE = ${v4([...W.gores[0], ...W.gores[1]])}; const st_SKIRT = ${f(skirtEnd)};
const st_CELL = ${f(GRID.cell)}; const st_REACH = ${f(GRID.reach)}; const st_GW = ${f(GRID.w)}; const st_GH = ${f(GRID.h)};

fn st_s(v: vec2f) -> vec2f { return (v * 255.0 - 128.0) / 127.0; }
fn st_s1(v: f32) -> f32 { return (v * 255.0 - 128.0) / 127.0; }

//                                                                  
fn st_temper(t: f32) -> vec3f {
  var c = mix(vec3f(1.0), vec3f(0.985, 0.97, 0.945), smoothstep(0.02, 0.35, t));
  c = mix(c, vec3f(0.95, 0.925, 0.905), smoothstep(0.35, 0.7, t));
  return mix(c, vec3f(0.92, 0.905, 0.915), smoothstep(0.7, 1.0, t));
}

//                                                                                                                 
struct StF { sl: vec2f, cov: f32, heat: f32, bead: f32, lost: f32, lit: f32, core: f32 };
fn st_add(m: StF, w: StF, sw: bool) -> StF {
  return StF(m.sl + select(w.sl, w.sl.yx, sw), max(m.cov, w.cov), max(m.heat, w.heat), max(m.bead, w.bead), m.lost + w.lost, m.lit + w.lit, max(m.core, w.core));
}

//               
fn st_n1(x: f32, s: u32) -> f32 {
  let i = floor(x); let t = x - i; let k = bitcast<u32>(i32(i)) * 2654435761u + s * 40503u;
  let a = f32(mk_pcg(k) >> 16u) / 65535.0; let b = f32(mk_pcg(k + 2654435761u) >> 16u) / 65535.0;
  return mix(a, b, t * t * (3.0 - 2.0 * t));
}

//                                                                                                       
//                                   
fn st_weld(a: f32, d: f32, strip: i32, ga: vec2f, gd: vec2f, k: f32, hot: f32, key: f32, seed: u32) -> StF {
  var o: StF;
  let fd = max(abs(gd.x) + abs(gd.y), 2e-4); let fa = max(abs(ga.x) + abs(ga.y), 2e-4);
  let ad = abs(d);
  if (ad > 0.09 + fd * 2.0) { return o; }
  //                               
  let n1 = st_n1(a * 1.7, seed); let n2 = st_n1(a * 6.3 + 17.0, seed + 7u); let n3 = st_n1(a * 23.0 + 5.0, seed + 19u);
  let fine2 = mix(n3, 0.5, mk_ss(0.008, 0.03, fa));
  let run = mk_ss(0.36, 0.62, n1 * 0.45 + n2 * 0.4 + fine2 * 0.15);
  let show = mix(1.0, 0.06 + 1.0 * run * (0.7 + 0.5 * fine2), saturate(st_BRK));
  //                                             
  let glint = mix(1.0, mk_ss(0.5, 0.8, st_n1(a * 4.1 + 31.0, seed + 3u) * 0.7 + fine2 * 0.3), saturate(st_BRK));
  //                               
  let kw = max(0.028, fd * 1.5);
  let kx = d / kw;
  let kk = st_KINK * (0.028 / kw) * (0.7 * run * run) * (1.0 - mk_ss(0.06, 0.09, ad));
  o.sl = vec2f((n1 - 0.5) * 0.01, 0.02 * kx) * exp(-kx * kx) * kk;
  if (ad > 0.034 + fd * 2.0) { return o; }
  let hw = st_strip[strip].x * (0.75 + 0.4 * saturate(show));
  let near = 1.0 - mk_ss(0.003, 0.007, fd);
  //                                                
  let cw = max(hw, min(fd * 1.1, hw * 5.0));
  let u = clamp(d / cw, -1.0, 1.0);
  let inside = 1.0 - mk_ss(cw * 0.85, cw * 1.25 + fd * 0.5, ad);
  let res = saturate(hw * 2.5 / fd - 0.3);
  let flank = clamp(u * 1.5, -1.0, 1.0) * inside;
  //                                             
  o.sl.y -= u * inside * (2.0 * st_strip[strip].y / cw) * (0.5 + 0.5 * res) * (0.2 * show * show * (0.2 + 0.8 * glint));
  let fl = flank * key * res * show * k;
  o.lit = select(fl, fl * glint, fl > 0.0);
  var cov: f32; var heat = 0.0;
  let bw = max(hw * 1.1, min(fd * 0.5, hw * (1.5 + 1.5 * st_HOLD)));
  cov = mk_line(d, bw, fd) * mix(1.0, 0.6, saturate((bw / hw - 1.1) / 4.0));
  let rw = max(0.02, fd);
  heat = saturate(1.0 - ad / (rw * 1.3)) * 0.7 * min(1.0, 0.025 / rw + 0.25);
  o.lost = cov * (1.0 - min(hw / max(fd, 1e-4), 1.0)) * 0.03;
  if (near > 0.0) {
    var t = vec4f(0.0); var s = vec2f(0.0);
    if (ad < 0.032) {
      let sz = vec2f(4.096, 1.024);
      let uv = vec2f(a / 4.096, (f32(strip) + clamp(d / 0.064 + 0.5, 0.02, 0.98)) / 16.0);
      let lim = vec2f(0.03, 0.006);
      t = tx_sample(TX_skin_steel_welds, uv, clamp(vec2f(ga.x, gd.x), -lim, lim) / sz, clamp(vec2f(ga.y, gd.y), -lim, lim) / sz);
      s = st_s(t.xy) * 0.6;
      t = vec4f(0.0, 0.0, t.zw * (1.0 - mk_ss(0.026, 0.032, ad)));
    }
    o.sl.x += s.x * near * 0.6 * (1.0 - mk_ss(0.0008, 0.002, fa)) * show;
    cov = mix(cov, max(t.z * 0.9, mk_line(d, hw, fd) * 0.85), near); heat = mix(heat, t.w, near); o.lost *= 1.0 - near;
  }
  o.bead = saturate(cov * k * show); o.lost *= show; o.heat = saturate(heat * hot * show);
  return o;
}

//                                                                                       
fn st_cap(o: vec2f, r: f32, len: f32, f: vec2f, long: bool) -> f32 {
  let hs = vec2f(r, len + r);
  //                                                   
  let g = clamp(f * 0.75 / hs, vec2f(1.0), vec2f(2.4));
  let h = hs * g;
  let sp = h + f * 0.2;
  let keep = pow((h.x * h.y) / (sp.x * sp.y), 0.3) * pow(g.x * g.y, -0.05);
  var e: f32;
  if (long) {
    let q = vec2f(o.x, max(abs(o.y) - len * g.y, 0.0)) / vec2f(sp.x, r * g.y + f.y * 0.2);
    e = length(q);
  } else { e = length(o / sp); }
  //                                                           
  let w = clamp(0.1 + 0.55 * max(f.x / sp.x, f.y / sp.y), 0.12, 0.7);
  return (1.0 - smoothstep(1.0 - w, 1.0 + w * 0.6, e)) * keep;
}

//                                                                                          
fn st_mark(o: vec2f, k: i32, f: vec2f, s: f32) -> StF {
  var m: StF;
  let A = st_ka[k]; let B = st_kb[k];
  let r = A.x; let len = A.y; let code = i32(B.z); let sh = code & 3; let long = code >= 4;
  var e: vec2f; var cv: f32;
  if (sh != 0) {
    //                             
    let sg = select(1.0, -1.0, sh == 2);
    let q = vec2f(o.x, o.y * sg - len * 0.5);
    if (q.y > 0.0) { e = vec2f(abs(q.x) - len, q.y); e.x *= sign(q.x); }
    else { e = q - q / max(length(q), 1e-5) * len; }
    e.y *= sg;
    let d = length(e); let n = e / max(d, 1e-6);
    let w = max(dot(abs(n), f), 0.003);
    let g = clamp(w * 0.7 / r, 1.0, 2.2);
    cv = mk_line(d, r * g, w) * pow(g, -0.12);
  } else {
    let ax = A.zw; let ac = vec2f(ax.y, -ax.x);
    let l = vec2f(dot(o, ac), dot(o, ax));
    let fl = vec2f(dot(abs(ac), f), dot(abs(ax), f));
    if (abs(l.x) > r * 2.4 + B.x + fl.x || abs(l.y) > (len + r) * 2.4 + B.x + fl.y) { return m; }
    // dots are slightly lopsided, each its own way
    var lc = l;
    if (!long) {
      let ph = B.w * 11.0 + r * 900.0;
      lc = l * vec2f(1.0 + 0.1 * clamp(l.y / r, -1.5, 1.5) * sin(ph), 1.0) + vec2f(0.0, 0.07 * r * cos(ph * 1.7) * clamp(l.x / r, -1.5, 1.5));
    }
    cv = st_cap(lc, r, len, fl, long);
    let el = vec2f(l.x, l.y - clamp(l.y, -len, len));
    e = ac * el.x + ax * el.y;
    let rk = 1.0 - mk_ss(0.002, 0.005, max(fl.x, fl.y));
    if (rk > 0.0) {
      if (long) {
        //                       
        cv *= 1.0 - 0.25 * rk * (0.5 + 0.5 * sin(l.y * 1300.0 + l.x * l.x * 12000.0 + B.w * 9.0));
      }
      //                                                      
      let ce = length(vec2f(el.x, el.y * 0.8) - vec2f(0.0, r * 0.25 * (B.w - 0.5))) / r;
      m.core = (1.0 - mk_ss(0.15, 0.7, ce)) * mk_ss(0.55, 1.0, B.w) * rk * cv * select(0.0, 1.0, long);
    }
  }
  let d = length(e);
  let fm = max(f.x, f.y);
  let halo = max(B.x, min(fm, 0.02));
  let t = saturate(1.0 - max(d - r * 0.7, 0.0) / halo);
  m.heat = t * t * (3.0 - 2.0 * t) * B.y * s * min(1.0, B.x / halo + 0.3);
  m.cov = cv * s;
  //                                                      
  let vis = 1.0 - mk_ss(0.003, 0.01, fm);
  if (vis > 0.0) {
    let sg = r * 1.8 + 0.003;
    let dim = exp(-d * d / (sg * sg));
    m.sl = e / sg * dim * 0.002 * vis * s;
    if (long) { m.sl -= e / r * 0.012 * (1.0 - mk_ss(r * 0.6, r * 1.3, d)) * vis * min(s * 1.4, 1.0); }
  }
  return m;
}

struct StOut { n2: vec2f, alb: vec3f, rough: f32, aniso: f32, id: vec2i, aux: vec4f, sheen: f32, metal: f32 };
struct StFin { alb: vec3f, rough: f32, sheen: f32, metal: f32 };

fn st_finish(alb0: vec3f, r0: f32, m: StF, k: f32) -> StFin {
  var o: StFin;
  var alb = alb0; var r = r0;
  let ht = saturate(m.heat);
  alb *= max(vec3f(1.0) + (st_temper(ht) - 1.0) * st_TINT, vec3f(0.3));
  r += 0.06 * ht;
  //                                                                                      
  let cv = saturate(m.cov * k);
  let core = saturate(m.core * k);
  alb *= mix(1.0, st_DARK, cv * (1.0 - 0.25 * core));
  r = mix(r, max(r, st_RM), saturate(cv * 1.5));
  var sh = st_SCAT * 0.3 * cv * core;
  var mt = 1.0 - 0.02 * cv;
  //                                                                                   
  let bd = saturate(m.bead * k);
  let lit = clamp(m.lit * k, -1.0, 1.0);
  let up = max(lit, 0.0); let dn = max(-lit, 0.0);
  alb *= (1.0 - 0.4 * bd) * (1.0 + 0.6 * up) * (1.0 - 0.3 * dn);
  alb = mix(alb, min(alb, vec3f(0.75)), saturate(up * 4.0));
  r = mix(r, max(r, mix(0.22, st_RB, bd)), saturate(bd * 1.5));
  sh += st_SCAT * (bd * 0.3 + up * 1.2) * (1.0 - dn);
  mt -= 0.04 * bd;
  let a2 = r * r; r = sqrt(sqrt(a2 * a2 + 2.0 * m.lost * m.lost));
  o.alb = alb; o.rough = r; o.sheen = min(sh, 1.0); o.metal = mt;
  return o;
}

//                                                                                                     
fn st_key(l: f32, v: f32) -> f32 { let q = l + 0.35 * v + 0.12; return clamp(q * 3.0, -1.0, 1.0); }

fn st_eval(p: vec2f, dx: vec2f, dy: vec2f, ks: f32, key: vec2f) -> StOut {
  var o: StOut;
  let uv = (p - st_O) / st_S;
  let la = length(dx); let lb = length(dy);
  let fp = max(sqrt(la * lb), max(la, lb) / 6.0);
  //                                           
  let fpx = max(vec2f((abs(dx.x) + abs(dy.x)) * ks, abs(dx.y) + abs(dy.y)), vec2f(2e-4));
  let B = tx_sample(TX_skin_steel_bend, uv, dx / st_S, dy / st_S);
  let F = tx_sample(TX_skin_steel_far, uv, dx / st_S, dy / st_S);
  let sl = st_s(B.xy) * ${f(BEND)};
  let barrel = p.y < st_NOSE;

  //            
  let fr = (p.y - st_X0) / st_RING;
  let ri = clamp(i32(floor(fr)), 0, st_NR - 1);
  var g = vec4f(0.0, 0.0, 1.0, 0.0);
  var seams = vec4f(100.0, 100.0, 100.0, 0.0);
  var dsm = 9.0; var dring = (fr - round(fr)) * st_RING; var gi = 0.0;
  if (barrel) {
    seams = st_seam[ri];
    let k = i32(step(seams.x, p.x) + step(seams.y, p.x));
    g = st_sheet[ri * 3 + k];
    o.id = vec2i(ri, k);
    let ds = p.x - seams.xy; dsm = select(ds.y, ds.x, abs(ds.x) < abs(ds.y)); gi = select(1.0, 0.0, abs(ds.x) < abs(ds.y));
  } else {
    let up = p.y > st_TIER;
    let G2 = select(st_GORE.xy, st_GORE.zw, up);
    let gf = (p.x - G2.y) / G2.x; let id = floor(gf);
    gi = round(gf); dsm = (gf - gi) * G2.x;
    o.id = vec2i(40 + i32(up), i32(id));
    g = vec4f(fract(id * 0.618034), fract(id * 0.754878 + 0.3), 0.8 + 0.4 * fract(id * 0.4142), f32(i32(id + 64.0) & 3));
    let dt = p.y - st_TIER; dring = select(dt, p.y - st_NOSE, abs(p.y - st_NOSE) < abs(dt));
  }
  let bits = u32(g.w + 0.5);
  let flip = vec2f(select(1.0, -1.0, (bits & 1u) != 0u), select(1.0, -1.0, (bits & 2u) != 0u));

  //                                                             
  let gs = vec2f(2.048, 1.024);
  var gq = p; var gx = dx; var gy = dy;
  if (!barrel) { gq = p.yx; gx = dx.yx; gy = dy.yx; }
  let G = tx_sample(TX_skin_steel_grain, gq * flip / gs + g.xy, gx * flip / gs, gy * flip / gs);
  let gk = g.z * st_GRAIN;
  var gsl = st_s(G.xy) * 0.02 * flip * gk;
  if (!barrel) { gsl = gsl.yx; }
  let gr = st_s1(G.z) * gk;
  let gt = st_s1(G.w) * gk;

  //                      
  var m: StF;
  let gu = vec2f(dx.x, dy.x) * ks; let gv = vec2f(dx.y, dy.y);
  let wi = clamp(i32(floor(fr + 0.5)), 1, st_NR);
  let d = p.y - (st_X0 + f32(wi) * st_RING);
  if (abs(d) < 0.18 + fpx.y * 2.0) {
    let W = st_welds[wi];
    let wb = i32(W.w + 0.5); let fl = select(1.0, -1.0, (wb & 16) != 0);
    var w = st_weld(p.x * fl + W.z * 4.096, d, wb & 15, gu * fl, gv, min(W.x * 1.1, 1.0), W.y, key.y, u32(wi) * 13u);
    w.sl.x *= fl;
    m = st_add(m, w, false);
    if ((wb & 32) != 0) { m = st_add(m, st_weld(-p.x * fl + W.z * 9.1, d - st_DBL, (wb + 3) & 7, -gu * fl, gv, 0.85, 0.8, key.y, u32(wi) * 13u + 5u), false); }
  }
  if (barrel) {
    if (abs(dsm) < 0.09 + fpx.x * 2.0) {
      var w = st_weld(p.y + f32(ri) * 1.37, dsm, 12 + ((ri + i32(gi)) & 3), gv, gu, 0.9, 0.85, key.x, u32(ri) * 31u + u32(gi));
      w.sl *= mk_ss(0.0, 0.06, abs(d));
      m = st_add(m, w, true);
    }
  } else {
    m = st_add(m, st_weld(p.y + gi * 1.37, dsm * ks, 12 + ((i32(gi) + 64) & 3), gv, gu, 0.75, 0.7, key.x, u32(i32(gi) + 64) * 7u), true);
    m = st_add(m, st_weld(p.x * ks, p.y - st_TIER, 5, gu, gv, 0.8, 0.75, key.y, 911u), false);
  }

  //                                                         
  let fm = max(min(fpx.x, fpx.y), max(fpx.x, fpx.y) * 0.4);
  //                                                            
  let lim = vec2f(0.01, 0.02);
  let near = 1.0 - mk_ss(lim.x, lim.y, fm);
  var ground = 0.0;
  var mk: StF;
  if (near < 1.0) {
    let hold = 1.5 + st_HOLD * 0.7 * smoothstep(0.01, 0.06, fp);
    mk.cov = saturate(F.x * hold); mk.heat = saturate(F.y * hold);
    mk.lost = saturate(F.x * 3.0 + F.y * 2.0) * 0.04;
  }
  if (near > 0.0) {
    var n2: StF;
    let cc = clamp(floor((p - st_O) / st_CELL), vec2f(0.0), vec2f(st_GW - 1.0, st_GH - 1.0));
    let gain = mix(1.15, 1.35, mk_ss(0.0015, 0.006, fm));
    for (var i = 0; i < ${GRID.slots}; i++) {
      let M = tx_lod(TX_skin_steel_cells, (cc + vec2f(0.5 + f32(i) * st_GW, 0.5)) / vec2f(${GRID.tw}.0, ${GRID.th}.0), 0.0);
      let id = i32(M.z * 255.0 + 0.5) - 1;
      if (id < 0) { break; }
      let q = (p - st_O - (cc * st_CELL + M.xy * (st_CELL + 2.0 * st_REACH) - st_REACH)) * vec2f(ks, 1.0);
      if ((id & 15) == 14) {
        let e = length(q); let sw = 0.75 + 0.25 * sin(length(q - vec2f(0.01, 0.03)) * 1400.0);
        ground = max(ground, (1.0 - mk_ss(0.018, 0.028, e)) * sw * M.w);
        continue;
      }
      var ms = M.w * gain;
      //                                          
      if ((id & 15) < 2) { ms = min(ms, 0.78 + 0.22 * fract(f32(id >> 4) * 0.618 + 0.3)); }
      n2 = st_add(n2, st_mark(q, id, fpx, ms), false);
    }
    mk = StF(n2.sl * near, mix(mk.cov, n2.cov, near), mix(mk.heat, n2.heat, near), 0.0, mk.lost * (1.0 - near), 0.0, n2.core * near);
  }
  m = st_add(m, mk, false);
  m.lost += smoothstep(0.02, 0.1, fp) * 0.006 * st_RELIEF;

  //         
  var alb = st_F0 * (1.0 + st_s1(B.w) * 0.1 + gt * 0.045);
  let warm = st_s1(F.w) * 2.0;
  alb *= vec3f(1.0 + 0.004 * warm, 1.0, 1.0 - 0.005 * warm);
  var r = st_R0 + st_s1(B.z) * 0.08 + gr * 0.03;
  //                                            
  let sk = (1.0 - mk_ss(st_SKIRT - 0.05, st_SKIRT + 0.05, p.y)) * mix(0.4, 1.0, mk_ss(0.008, 0.04, fp));
  alb *= 1.0 - 0.07 * sk; r += 0.02 * sk;
  //                              
  let wm = saturate(F.z * st_TRACE);
  alb *= 1.0 - 0.17 * wm;
  r += 0.08 * wm;
  alb *= 1.0 + 0.04 * ground; r += 0.08 * ground * near;
  let fin = st_finish(alb, r, m, st_MARKS);
  o.aux = vec4f(dring, dsm * ks, m.bead * 0.9, max(m.heat, m.cov));
  o.sheen = max(fin.sheen, 0.08 * wm); o.metal = fin.metal;
  o.n2 = sl + m.sl * st_FINE + gsl * (1.0 - saturate(m.cov + m.bead));
  o.alb = fin.alb; o.rough = clamp(fin.rough, 0.06, 0.8);
  o.aniso = max(st_AN * (1.0 - saturate(m.cov + m.bead)) * (1.0 - 0.6 * wm), 0.02);
  return o;
}

//                                                                                   
fn st_rib(m: StF, d: f32, a: f32, fd: f32, fa: f32, k: f32, sw: bool, stitches: bool) -> StF {
  var o: StF;
  let w = max(0.045, fd);
  let x = d / w;
  o.sl = vec2f(0.0, 0.12 * x * exp(-x * x) * (0.045 / w)) * k;
  let bw = max(0.012, min(fd * 0.6, 0.05));
  o.cov = mk_line(d, bw, max(fd, 0.012)) * 0.7 * k * mix(1.0, 0.75, saturate(bw / 0.06));
  o.heat = saturate(1.0 - abs(d) / max(0.04, fd)) * 0.3 * k;
  if (stitches && abs(d) < 0.06 + fd) {
    let j = round(a / 0.1); let l = vec2f(d, a - j * 0.1);
    let nr = 1.0 - mk_ss(0.015, 0.04, max(fd, fa));
    if (nr > 0.0) { o.cov = max(o.cov, st_cap(l, 0.006, 0.016, vec2f(fd, fa), true) * 0.9 * k * nr); }
  }
  return st_add(m, o, sw);
}

//                                             
fn st_ribAt(i: f32, s: f32) -> f32 {
  let h = fract(sin(i * 12.9898 + s) * 43758.5453);
  return (i + (h - 0.5) * 0.3) * ${f(c.flapRib)};
}

//                                                                  
fn st_flap(c: SkCtx, b: i32) -> SkSurf {
  var s = sk_steel_base(c);
  let O = st_fl[b]; let A4 = st_fl[b + 1]; let D4 = st_fl[b + 2]; let Q = st_fl[b + 3];
  let A = A4.xyz; let D = D4.xyz; let rel = c.pos - O.xyz; let aft = O.w > 0.5;
  let p = vec2f(dot(rel, A), dot(rel, D));
  let gx = vec2f(dot(c.dpx, A), dot(c.dpx, D)); let gy = vec2f(dot(c.dpy, A), dot(c.dpy, D));
  let fpx = max(abs(gx) + abs(gy), vec2f(2e-4));
  let fp = c.fp;
  let pitch = ${f(c.flapRib)};
  let root = Q.x; let spar = Q.y; let span = D4.w;
  let outer = p.y > spar;
  //                                                                        
  let sd = select(3.1, 7.7, aft) + select(0.0, 11.3, outer && aft);
  let sc = select(1.0, 1.25, outer && aft);
  let x = (p.x - Q.z) / sc;
  var i = floor(x / pitch);
  if (x < st_ribAt(i, sd)) { i -= 1.0; } else if (x > st_ribAt(i + 1.0, sd)) { i += 1.0; }
  let x0 = st_ribAt(i, sd); let x1 = st_ribAt(i + 1.0, sd);
  let bw = (x1 - x0) * sc; let lx = (x - x0) * sc;
  let dxr = select(lx, lx - bw, lx > bw * 0.5);
  let rid = select(i, i + 1.0, lx > bw * 0.5);
  //                 
  var y0 = select(root, spar, outer); var y1 = select(spar, span, outer);
  let id = skn_r4(skn_h(vec2i(i32(i), i32(outer) + b), 177u));
  let id2 = skn_r4(skn_h(vec2i(i32(i), i32(outer) + b), 911u));
  let rr = skn_r4(skn_h(vec2i(i32(rid), b), 313u));
  //                                                
  var dsub = 9.0;
  if (aft && !outer && id.w > 0.7) {
    let ym = mix(y0, y1, 0.45 + 0.2 * id2.w); dsub = p.y - ym;
    if (dsub > 0.0) { y0 = ym; } else { y1 = ym; }
  }
  let bh = max(y1 - y0, 0.2);
  let u = vec2f(lx / bw, saturate((p.y - y0) / bh));
  let inb = mk_ss(root - 0.02, root + 0.12, p.y);
  let pv = skn_vis(pitch, fp);

  //                                                             
  let N1 = skn_nd(p * vec2f(0.7, 1.6) + f32(b) * 1.7, 41u);
  let N2 = skn_nd(p * vec2f(2.2, 3.1) + f32(b) * 2.3, 43u);
  let gs = vec2f(2.048, 1.024);
  let G = tx_sample(TX_skin_steel_grain, p.yx / gs + id.zw, gx.yx / gs, gy.yx / gs);

  //                                                                               
  let dish = ${f(c.flapDish)} * (0.55 + 0.9 * id2.x) * inb * mix(0.5, 1.0, pv);
  let cx = u.x * 2.0 - 1.0; let cy = u.y * 2.0 - 1.0;
  let env_y = 1.0 - cy * cy * cy * cy;
  let env_x = 1.0 - cx * cx * cx * cx;
  let soft = mk_ss(1.0, 0.85, abs(cx)); let softy = mk_ss(1.0, 0.9, abs(cy));
  //                                                               
  let nh = max(1.0, round(bh / 0.6)); let hy = fract(u.y * nh) * 2.0 - 1.0;
  let hollow = hy * mk_ss(1.0, 0.7, abs(hy));
  var sl = vec2f(cx * 0.13 * env_y * soft, (cy * 0.08 * softy + hollow * 0.07) * (0.55 + 0.45 * env_x)) * dish;
  sl += (id2.yz - 0.5) * vec2f(0.02, 0.04) * env_x * env_y * inb * ${f(c.flapDish)};
  sl += (N1.yz * vec2f(0.7, 1.6) * 0.025 + N2.yz * vec2f(2.2, 3.1) * 0.006) * ${f(c.flapDish)};
  sl += st_s(G.xy).yx * 0.02;

  var m: StF;
  let L2 = vec2f(dot(c.L, A), dot(c.L, D)); let V2 = vec2f(dot(c.V, A), dot(c.V, D));
  let key = vec2f(st_key(L2.x, V2.x), st_key(L2.y, V2.y));
  // ribs vary in strength; every third or so is a welded seam between sheets
  let rk = (0.7 + 0.7 * rr.x) * inb;
  m = st_rib(m, dxr, p.y, fpx.x, fpx.y, rk, true, rr.y > 0.4);
  if (rr.z > 0.62 && inb > 0.5) { m = st_add(m, st_weld(p.y + rid, dxr, 12 + (i32(rid) & 3), vec2f(gx.y, gy.y), vec2f(gx.x, gy.x), 0.9, 0.5, key.x, u32(i32(rid) + 100)), true); }
  //                            
  m = st_add(m, st_weld(p.x, p.y - root, 9, vec2f(gx.x, gy.x), vec2f(gx.y, gy.y), 1.0, 0.6, key.y, 77u), false);
  m = st_rib(m, p.y - root, p.x, fpx.y, fpx.x, 0.8, false, false);
  //     
  let sk = select(0.45, 0.9, aft);
  m = st_rib(m, p.y - spar, p.x, fpx.y, fpx.x, sk, false, aft);
  if (aft) { m = st_add(m, st_weld(p.x, p.y - spar, 13, vec2f(gx.x, gy.x), vec2f(gx.y, gy.y), 0.9, 0.5, key.y, 78u), false); }
  if (abs(dsub) < 1.0) { m = st_rib(m, dsub, p.x, fpx.y, fpx.x, 0.6, false, false); }
  //                                        
  let nb = i32(Q.w + 0.5);
  for (var j = 0; j < nb; j++) {
    let S = st_fl[b + 4 + j]; let e = S.zw - S.xy; let L = length(e); let t = e / L; let n = vec2f(-t.y, t.x);
    let q = p - S.xy; let al = dot(q, t); let dd = dot(q, n);
    if (abs(dd) > 0.5 || al < -0.1 || al > L + 0.1) { continue; }
    let ends = mk_ss(-0.05, 0.1, al) * mk_ss(L + 0.05, L - 0.1, al);
    let fd = dot(abs(n), fpx);
    //                                                
    let w = dd / 0.09;
    sl = mix(sl, sl * 0.6, exp(-w * w) * ends) + n * (w * exp(-w * w) * 0.12 * ends * ${f(c.flapDish)});
    var o: StF;
    o = st_rib(o, dd, al, fd, fd, 1.3 * ends, false, true);
    o.sl = n * o.sl.y * 1.5;
    m = st_add(m, o, false);
  }

  var alb = st_F0 * ${f(c.flapTone)} * (1.0 + (id.x - 0.5) * 0.08 * pv + st_s1(G.w) * 0.04 + N1.x * 0.04);
  var r = ${f(c.flapRough)} + (id.y - 0.5) * 0.06 * pv + st_s1(G.z) * 0.04 + N2.x * 0.04;
  let n2 = sl + m.sl * st_FINE;
  //                                                                                         
  let kd = normalize(L2 + V2 * 0.6 + vec2f(0.25, 0.35));
  let face = clamp(-dot(n2, kd) * 9.0, -1.0, 1.0);
  alb *= 1.0 + 0.25 * ${f(c.flapDish / 0.85)} * face;
  m.cov *= ${f(Math.min(1.5, 0.52 / Math.max(0.1, 1 - c.dark)))};
  let fin = st_finish(alb, r, m, st_MARKS);
  s.albedo = fin.alb; s.rough = clamp(fin.rough, 0.12, 0.8); s.metal = min(${f(c.flapMetal)}, fin.metal);
  s.sheen = min(${f(c.flapSheen)} * (1.0 + 1.0 * face) + fin.sheen * 0.6, 1.0);
  let gg = A * n2.x + D * n2.y;
  //                                                                                                       
  var nf = c.ng;
  if (dot(c.ng, st_fl[b + ${7 + NB}].xyz) > 0.2) {
    let FN = st_fl[b + ${8 + NB}].xyz; let TN = st_fl[b + ${6 + NB}].xyz;
    let te = -dot(c.pos - st_fl[b + ${4 + NB}].xyz, TN);
    let rnd = 1.0 - mk_ss(0.0, max(0.07, fp * 2.0), te);
    nf = normalize(mix(c.ng, normalize(FN + TN * rnd * rnd * 1.2), st_FSM));
  }
  s.n = normalize(nf - (gg - nf * dot(gg, nf)));
  s.aniso = max(0.35 * (1.0 - saturate(m.cov + m.bead)), 0.02); s.anisoDir = D;
  s.id = vec2i(i32(i), i32(outer)) + vec2i(1000, 0); s.rnd = id;
  s.aux = vec4f(dxr, select(p.y - root, p.y - spar, abs(p.y - spar) < abs(p.y - root)), m.bead, max(m.heat, m.cov));
  return s;
}

//                                                                                                
fn st_plate(c: SkCtx, b: i32) -> SkSurf {
  var s = sk_steel_base(c);
  let T0 = st_fl[b + ${4 + NB}]; let E = st_fl[b + ${5 + NB}]; let Nn = st_fl[b + ${6 + NB}]; let U = st_fl[b + ${7 + NB}].xyz;
  let rel = c.pos - T0.xyz;
  let al = dot(rel, E.xyz);
  let t = saturate(al / Nn.w);
  let th = mix(T0.w, E.w, t);
  let w = clamp(dot(rel, U) / th, -1.0, 1.0);
  //                                                                                         
  let onPlate = (1.0 - mk_ss(0.06, 0.09, abs(dot(rel, Nn.xyz)))) * mk_ss(0.05, 0.2, al) * mk_ss(0.6, 0.85, dot(c.ng, Nn.xyz));
  let n = normalize(mix(c.ng, normalize(Nn.xyz + U * (0.45 * w * abs(w) + 0.12 * w)), st_FSM * onPlate));
  let gs = vec2f(2.048, 1.024);
  let q = vec2f(al, w * th);
  let G = tx_sample(TX_skin_steel_grain, q / gs, vec2f(c.fp, 0.0) / gs, vec2f(0.0, c.fp) / gs);
  let N1 = skn_nd(vec2f(al * 1.3, w * 0.8) + f32(b), 61u);
  s.n = normalize(n + E.xyz * N1.y * 0.01);
  s.albedo = st_F0 * 0.9 * (1.0 + st_s1(G.w) * 0.04);
  s.rough = 0.32 + st_s1(G.z) * 0.03;
  s.aniso = 0.2; s.anisoDir = E.xyz;
  s.sheen = 0.06;
  return s;
}

//                                           
fn st_part(c: SkCtx) -> SkSurf {
  var s = sk_steel_base(c);
  if (c.kind == SK_OWN_STEEL && c.tag == ${CAP_TAG}u) {
    let gs = vec2f(2.048, 1.024);
    //                                                                                          
    let G = tx_sample(TX_skin_steel_grain, c.uv / gs, c.dpx.yz / gs, c.dpy.yz / gs);
    s.albedo = st_F0 * 0.55 * (1.0 + st_s1(G.w) * 0.05);
    s.rough = 0.42 + st_s1(G.z) * 0.03; s.metal = 0.9; s.aniso = 0.15; s.sheen = 0.06;
    s.anisoDir = vec3f(0.0, 1.0, 0.0);
    s.n = normalize(c.ng + vec3f(0.0, c.uv * 0.25 + st_s(G.xy) * 0.02));
    return s;
  }
  if (c.kind == SK_PSTEEL && c.sub == 2u && c.tag > 0u && c.tag <= ${FL.length}u) { return st_plate(c, i32(c.tag - 1u) * ${FS}); }
  let cover = c.sub == 4u;
  let flap = c.kind == SK_PSTEEL && c.sub == 0u && c.seams > 0.0;
  if (flap && c.tag > 0u && c.tag <= ${FL.length}u) { return st_flap(c, i32(c.tag - 1u) * ${FS}); }
  let door = c.kind == SK_PSTEEL && c.sub == 0u && c.seams <= 0.0 && c.extra.x > 0.0;
  var p = c.q; var gx = c.gx; var gy = c.gy; var T = c.T; var Bt = c.B;
  if (cover) {
    p = c.h; gx = c.hgx; gy = c.hgy;
    let a = atan2(c.pos.z, c.pos.y); let tg = vec3f(0.0, -sin(a), cos(a));
    Bt = normalize(tg - c.ng * dot(tg, c.ng) + vec3f(1e-5)); T = normalize(cross(Bt, c.ng)); if (T.x < 0.0) { T = -T; }
  }
  let fpx = max(abs(gx) + abs(gy), vec2f(2e-4));
  let fp = c.fp;
  var pitch = vec2f(0.7, 1.4); var off = vec2f(0.0);
  if (cover) { pitch = vec2f(st_RING, 40.0); off = vec2f(c.pitch.y, 20.0); }
  else if (door) { pitch = vec2f(0.45, 0.7); off = vec2f(0.225, 0.35); p -= 7.0; }
  let g0 = (p - off) / pitch; let ci = floor(g0); let l = (g0 - ci) * pitch;
  let id = skn_r4(skn_h(vec2i(ci), 177u + c.seed)); let id2 = skn_r4(skn_h(vec2i(ci), 911u));
  let d = select(l, l - pitch, l > pitch * 0.5);
  let pv = skn_vis(pitch.x, fp);
  let gs = vec2f(2.048, 1.024);
  let G = tx_sample(TX_skin_steel_grain, p.yx / gs + id.zw, gx.yx / gs, gy.yx / gs);
  var alb = st_F0 * (1.0 + st_s1(G.w) * 0.04);
  var r = st_R0 + 0.03 + st_s1(G.z) * 0.03;
  var sl = st_s(G.xy).yx * 0.02;
  var m: StF; var an = st_AN; var metal = 1.0; var sheen = 0.0;
  let u = l / pitch;
  let key = st_key(dot(c.L, T), dot(c.V, T));
  if (flap) {
    alb = st_F0 * ${f(c.flapTone)}; r = ${f(c.flapRough)}; metal = ${f(c.flapMetal)}; sheen = ${f(c.flapSheen)};
    sl += vec2f(-cos(u.x * 3.14159) * 0.12, -cos(u.y * 3.14159) * 0.05) * (0.6 + 0.8 * id2.x) * pv;
    m = st_rib(m, d.x, p.y, fpx.x, fpx.y, 0.6 + 0.6 * id.x, true, true);
    m = st_rib(m, d.y, p.x, fpx.y, fpx.x, 0.6, false, false);
  } else if (cover) {
    alb *= 0.95 * (1.0 + (id.x - 0.5) * 0.03);
    r += 0.03;
    sl.x += cos(u.x * 3.14159) * 0.004 * (id2.x - 0.5) * 2.0;
    m = st_add(m, st_weld(p.y, d.x, 12 + (i32(round(g0.x)) & 3), vec2f(gx.y, gy.y), vec2f(gx.x, gy.x), 0.85, 0.7, key, u32(i32(round(g0.x)) + 200)), true);
    let rp = st_RING / 3.0; let dr = l.x - clamp(round(l.x / rp), 1.0, 2.0) * rp;
    m = st_rib(m, dr, p.y, fpx.x, fpx.y, 0.45, true, true);
  } else if (door) {
    alb *= 1.0 + (id.x - 0.5) * 0.02 * pv; r += 0.04;
    sl += vec2f(-cos(u.x * 3.14159), -cos(u.y * 3.14159)) * 0.005 * pv;
    m = st_rib(m, d.x, p.y, fpx.x, fpx.y, 0.5, true, true);
    m = st_rib(m, d.y, p.x, fpx.y, fpx.x, 0.4, false, false);
  } else {
    r += 0.05; alb = st_F0 * 0.95 * (1.0 + st_s1(G.w) * 0.04);
  }
  m.cov *= ${f(Math.min(1.5, 0.52 / Math.max(0.1, 1 - c.dark)))};
  let fin = st_finish(alb, r, m, st_MARKS);
  s.albedo = fin.alb; s.rough = clamp(fin.rough, 0.06, 0.8); s.metal = min(metal, fin.metal); s.sheen = min(sheen + fin.sheen, 1.0);
  let n2 = sl + m.sl * st_FINE;
  let gg = T * n2.x + Bt * n2.y;
  s.n = normalize(c.ng - (gg - c.ng * dot(gg, c.ng)));
  s.aniso = max(an * (1.0 - saturate(m.cov + m.bead)), 0.02); s.anisoDir = Bt;
  s.id = vec2i(ci) + vec2i(1000, 0); s.rnd = id;
  s.aux = select(vec4f(9.0, 9.0, 0.0, 0.0), vec4f(d.x, d.y, m.bead, max(m.heat, m.cov)), flap || cover || door);
  return s;
}

fn sk_steel(c: SkCtx) -> SkSurf {
  if (!c.hull) { return st_part(c); }
  var s = sk_steel_base(c);
  let key = vec2f(st_key(c.L2.y, c.V2.y), st_key(c.L2.x, c.V2.x));
  let o = st_eval(c.q.yx, c.gx.yx, c.gy.yx, clamp(c.rad / skn_R, 0.3, 1.0), key);
  s.albedo = o.alb; s.rough = o.rough; s.metal = o.metal; s.aniso = o.aniso;
  s.slope = o.n2.yx;
  s.sheen = o.sheen;
  s.id = o.id; s.rnd = skn_r4(skn_h(o.id, 57u)); s.aux = o.aux;
  return s;
}
`;
  return rich > 0 ? (MAC ? apply(enrich(code, rich, f), macroOf(c), f, rich) : enrich(code, rich, f)) : code;
}
