import { shieldPlan } from '../mesh.js';
import { reader, identity, REC, s8, fieldAt, jointAt, lotAt, spreadOf } from './field.js';
import { tileBuilder, fitEdge, edgeLines, taperT, SUB, CODE0, edgeRand } from './build.js';
import { tileCode } from './shade.js';
import { handOf, loadSmears, smearsOf } from './handover.js';
export const defaults = {
  relief: 1,
  vary: 1,
  broad: 1,
  quiet: 0.3,
  lively: 1.2,
  patchBias: 0.4,
  quietLean: 0.3,
  quietFlat: 0.6,
  region: null,
  solidPx: 0.0095,
  finePx: 0.006,
  coverSlant: 0.5,
  fine: null,
  depth: 3.2,
  pitch: 0.25,
  gap: 0.0035,
  gapVary: 0.14,
  bevel: 0.0026,
  bevelDepth: 0.0018,
  bevelSegs: 1,
  roll: 0.5,
  corner: 0.032,
  knotCorner: 0.036,
  cornerShade: 0.05,
  pocket: 0.12,
  knotR: 0.009,
  knotGain: 1.8,
  knotAll: 0.6,
  feltDepth: 0.002,
  knot: 0.004,
  feltSegs: 3,
  feltShade: 0.42,
  feltVary: 1,
  feltRun: 0.7,
  step: 0.0009,
  shift: 0.00015,
  tilt: 0.0235,
  geoTilt: 0.3,
  curve: 0.3,
  taper: 0.07,
  edgeLow: 0.006 / 0.035,
  ease: 0.012,
  rampShade: 0,
  rollW: 0.16,
  rollK: 0.05,
  rollVary: 0.7,
  chips: 1,
  fit: true,
  resets: true,
  albedo: [0.007, 0.007, 0.0075],
  felt: [0.076, 0.075, 0.073],
  body: [0.11, 0.107, 0.102],
  rough: 0.27,
  roughVary: 0.05,
  wearRough: 0.015,
  f0: 0.04,
  sheenVary: 0.45,
  broadRough: 0.025,
  broadSheen: 0.2,
  keep: 0.27,
  tail: 0.25,
  core: 1.2,
  grain: 0.0025,
  geoFade: [0.002, 0.006],
  grid: 0.8,
  farGrid: 0.7,
  drawGain: 0.9,
  drawW: 1.5,
  faceOn: 0.95,
  wallGain: 0.75,
  slant: 0.8,
  hold: 8,
  holdK: 0.55,
  soft: 0.006,
  halo: 0.1,
  haloW: 0.008,
  limb: [0.08, 0.24],
  limbFade: [0.6, 1.4],
  feltMatched: true,
  denseMatch: 0.75,
  denseWall: 0.5,
  denseSlant: 0.52,
  farRough: 0.32,
  farF0: 0.05,
  farVary: 0.8,
  farSettle: 0.5,
  lift: 2.0,
  breakup: 0.8,
  coat: 0.02,
  nearLift: 0.7,
  flapLift: 1.15,
  flapCoat: 0.12,
  satin: 1,
  coatRough: 0.3,
  rake: 0.8,
  rakeShade: 1.0,
  dist: 0.35,
  distGain: 1.5,
  distFloor: 0.5,
  distGrid: 1.0,
  distSky: 0.35,
  lotSky: 4.5,
  lotAt: [0.6, 0.78],
  distAt: [0.0065, 0.012],
  distLift: 0.6,
  distF0: 0.9,
  distSheen: 0.8,
  rich: 1,
  macro: 1,
  hand: true,
  lotSheen: 1,
};
const settings = (env) => {
  const S = { ...defaults, ...(env.cfg || {}) };
  S.wear = Math.max(0, Math.min(2, +(env.wear ?? 1)));
  S.pitch = env.profile?.size || env.look?.pitch || S.pitch;
  const k = Math.max(0, Math.min(2, +S.satin || 0)),
    dn = (v, a) => v * Math.max(0.2, 1 - a * k);
  S.rough += 0.07 * k;
  S.farRough += 0.07 * k;
  S.coatRough += 0.12 * k;
  S.f0 = dn(S.f0, 0.15);
  S.farF0 = dn(S.farF0, 0.2);
  S.keep = dn(S.keep, 0.2);
  S.core = dn(S.core, 0.4);
  S.coat = dn(S.coat, 0.5);
  S.flapCoat = dn(S.flapCoat, 0.5);
  S.sheenVary = dn(S.sheenVary, 0.3);
  S.broadSheen = dn(S.broadSheen, 0.3);
  S.distSheen = dn(S.distSheen, 0.2);
  S.lotSheen = dn(S.lotSheen, 0.2);
  S.roughVary = dn(S.roughVary, 0.25);
  return S;
};
let bytes = null;
export async function setup(env) {
  await loadSmears();
  try {
    const url = new URL('./assets/tiles.bin', import.meta.url);
    let b;
    if (url.protocol === 'file:') {
      const fs = globalThis.process?.getBuiltinModule?.('fs');
      if (fs) b = new Uint8Array(fs.readFileSync(url));
      if (b && b[0] === 0x1f && b[1] === 0x8b)
        b = new Uint8Array(globalThis.process.getBuiltinModule('zlib').gunzipSync(b));
    } else b = new Uint8Array(await env.loadBin(url));
    if (b && b.byteOffset % 4) b = b.slice();
    bytes = b || null;
  } catch (e) {
    console.warn('tiles: no baked table, computing it', e?.message || e);
    bytes = null;
  }
}

let seen = null,
  planned = null,
  probing = false;
function planFor(env, S) {
  try {
    const pr = seen && seen.x0 === env.profile.x0 && seen.x1 === env.profile.x1 ? seen : env.profile;
    const o = {
      ...(env.all || {}),
      ...planOpts(pr, { ...env.all, resets: S.resets }),
      pitch: env.look?.pitch || S.pitch,
    };
    const key = JSON.stringify([
      pr.x0,
      pr.x1,
      pr.R,
      o.pitch,
      o.bands,
      o.strip,
      o.breaks,
      o.capLen,
      S.fit,
      pr.half(pr.x0 + 1),
      pr.half(8),
      pr.half(16),
    ]);
    if (planned?.key === key) return planned.G;
    const plan = shieldPlan(pr, o),
      G = { edges: edgeLines(plan, S) };
    const bd = plan.B[0];
    if (bd && !bd.full) {
      const x0 = plan.M.xOf(bd.s0),
        x1 = plan.M.xOf(bd.s1),
        N = 128;
      const u = Array.from({ length: N + 1 }, (_, k) => bd.uOf(plan.M.sOf(x0 + ((x1 - x0) * k) / N)));
      G.map = { x0, x1, u, seed: bd.seed, kv: -bd.Rb / pr.R };
    }
    planned = { key, G };
    return G;
  } catch (e) {
    console.warn('tiles: no plan for the shader', e?.message || e);
    return {};
  }
}
/*                                                                                             */
function denseGain(env, S) {
  const m = env.mods?.['dense-tiles'];
  if (!m || m.legacy || typeof m.wgsl !== 'function' || probing) return 1;
  let gain = 1;
  probing = true;
  try {
    const cfg = {
      ...(m.defaults || {}),
      ...(env.all?.['dense-tiles'] && typeof env.all['dense-tiles'] === 'object' ? env.all['dense-tiles'] : {}),
    };
    const hit = /dt_GAIN\s*=\s*([0-9.]+)/.exec(String(m.wgsl({ ...env, cfg }) || ''));
    if (hit && +hit[1] > 0.05) gain = +hit[1];
  } catch {
  } finally {
    probing = false;
  }
  return S.denseMatch / gain;
}
export const wgsl = (env) => {
  if (probing)
    return 'fn sk_tiles(c: SkCtx) -> SkSurf { return sk_tile_base(c); }\nfn sk_tile_side(c: SkCtx) -> SkSurf { return sk_tile_base(c); }\n';
  const S = settings(env);
  const hand = handOf(env, S);
  return tileCode(S, { ...planFor(env, S), denseGain: denseGain(env, S), hand, smears: hand ? smearsOf(env) : [] });
};
export const look = (env) => {
  const S = settings(env);
  return { gap: S.gap };
};
/*                                                                                                               */
export function planOpts(pr, o = {}) {
  if ((o.resets ?? defaults.resets) === false || o.bands) return {};
  const cap = pr.capFixed;
  if (cap == null) return {};
  const r0 = pr.radius(cap, pr.centre);
  let x = cap;
  while (x < pr.x1 - 2 && pr.radius(x, pr.centre) > r0 * 0.74) x += 0.05;
  return x < pr.x1 - 2 ? { bands: { splits: [cap, x] } } : {};
}

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit3 = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/*                                                                              */
function camsOf(env) {
  const ctx = env.ctx || {},
    out = [],
    G = globalThis.__cfg || {};
  const L = env.lod && typeof env.lod === 'object' ? env.lod : G.lod && typeof G.lod === 'object' ? G.lod : {};
  const add = (c) => {
    const p = c?.position || c?.pos;
    if (!p) return;
    const f = unit3(c.fwd || (c.target ? sub3(c.target, p) : [1, 0, 0])),
      half = Math.tan(((c.fovY ?? c.fov ?? 45) * Math.PI) / 360);
    let r = c.up ? cross3(f, c.up) : null;
    r = r && Math.hypot(...r) > 1e-6 ? unit3(r) : null;
    out.push({ p: Array.from(p), f, r, u: r && cross3(r, f), half });
  };
  const X = []
    .concat(L.views || [], globalThis.__lod?.views || [])
    .filter((c) => c?.position && (c.shot == null || !ctx.shot || c.shot === ctx.shot));
  try {
    const d = ctx.duration || 5;
    if (typeof ctx.cam === 'function' && !(L.onlyViews && X.length))
      for (let k = 0; k <= 20; k++) add(ctx.cam((d * k) / 20));
  } catch {}
  for (const c of X) add({ ...c, fovY: c.fov ?? c.fovY ?? 45 });
  return out;
}
/*                                                                                                                          */
function sightOf(env, limit, slant = 0.5) {
  const pr = env.profile,
    cams = camsOf(env)
      .map((c) => ({ ...c, far: (limit * 540) / c.half }))
      .filter((c) => Math.hypot(c.p[1], c.p[2]) - pr.R < c.far);
  const memo = new Map();
  const at = (x, th) => {
    const key = Math.round(x * 100) * 1e5 + Math.round(th * 100);
    let b = memo.get(key);
    if (b !== undefined) return b;
    b = Infinity;
    let p = null,
      n = null;
    for (const c of cams) {
      if (Math.abs(x - c.p[0]) > c.far) continue;
      p ||= pr.point(x, th, 0);
      const dx = p[0] - c.p[0],
        dy = p[1] - c.p[1],
        dz = p[2] - c.p[2],
        d = Math.hypot(dx, dy, dz) || 1e-3;
      if (d > c.far) continue;
      let px = (2 * Math.max(d - 0.1, 0.05) * c.half) / 1080;
      if (px >= b) continue;
      const al = dx * c.f[0] + dy * c.f[1] + dz * c.f[2];
      if (al < -0.2) continue;
      const lim = Math.max(al, 0) * c.half * 1.1;
      if (c.r) {
        if (
          Math.abs(dx * c.r[0] + dy * c.r[1] + dz * c.r[2]) > (lim * 16) / 9 + 0.3 ||
          Math.abs(dx * c.u[0] + dy * c.u[1] + dz * c.u[2]) > lim + 0.3
        )
          continue;
      } else if (Math.sqrt(Math.max(0, d * d - al * al)) > lim * 1.8 + 0.4) continue;
      n ||= pr.normal ? pr.normal(x, th) : unit3([0, p[1], p[2]]);
      const nv = -(n[0] * dx + n[1] * dy + n[2] * dz) / d;
      if (nv < 0.02) continue;
      px /= Math.pow(Math.max(nv, 0.08), slant);
      if (px < b) b = px;
    }
    memo.set(key, b);
    return b;
  };
  at.any = cams.length > 0;
  at.known = camsOf(env).length > 0;
  return at;
}
/*                                                                                    */
function fineOf(env, S) {
  if (S.fine && typeof S.fine === 'object') {
    const F = S.fine,
      pr = env.profile,
      site = env.site || { th0: 25, th1: 100 };
    const wrap = (th) => ((((th - pr.centre) % 360) + 540) % 360) - 180,
      side = Math.sign(wrap((site.th0 + site.th1) / 2)) || -1;
    return (x, th) => x > F.x0 && x < F.x1 && Math.sign(wrap(th)) === side && -env.edgeDist(x, th) < F.depth;
  }
  if (S.fine === false || !(S.finePx > 0)) return () => false;
  const at = sightOf(env, S.finePx, S.coverSlant);
  return at.any ? (x, th) => at(x, th) < S.finePx : () => false;
}
/*                                                                                                                    */
function nearOf(env, S) {
  const pr = env.profile,
    all = env.all || {},
    ctx = env.ctx || {};
  const reg = S.region;
  if (reg === 'all') return 'all';
  if (reg && typeof reg === 'object') return reg;
  if (reg === false || all.near === false) return false;
  if (all.near && typeof all.near === 'object') return all.near;
  const at = sightOf(env, S.solidPx, S.coverSlant);
  const seenHere = (x, th) => at.any && at(x, th) < S.solidPx;
  const bench = all.near === 'all';
  if (at.known && !bench) return at.any ? seenHere : false;
  const lod =
    typeof all.lod === 'number' ? all.lod : (typeof ctx.lod === 'number' && ctx.lod) || (env.shot === 'wide' ? 1 : 0);
  if (lod && !bench) return false;
  const site = env.site || { x0: 2, x1: 17, th0: 25, th1: 100 };
  const side = Math.sign((((((site.th0 + site.th1) / 2 - pr.centre) % 360) + 540) % 360) - 180) || -1;
  const x0 = bench ? Math.min(site.x0, -12) : site.x0 - 1,
    x1 = site.x1 + 1;
  const depth = bench ? Math.max(S.depth, 4.4) : S.depth;
  return (x, th) => {
    const a = ((((th - pr.centre) % 360) + 540) % 360) - 180;
    return (x > x0 && x < x1 && Math.sign(a) === side && -env.edgeDist(x, th) < depth) || seenHere(x, th);
  };
}
export function opts(env) {
  const S = settings(env);
  seen = env.profile;
  return {
    near: nearOf(env, S),
    taper: S.taper,
    edgeLow: S.edgeLow,
    ...planOpts(env.profile, { ...env.all, resets: S.resets }),
  };
}

const state = (g) =>
  (g.tlState ||= (() => {
    const S = settings(g),
      get = reader(g.profile, g.plan, bytes);
    Object.defineProperty(S, 'fineAt', { value: fineOf(g, S), enumerable: false });
    const hand = handOf(g, S),
      shot = g.shot || g.ctx?.shot;
    if (hand && shot && hand.shots.includes(shot) && S.region == null) {
      const at = sightOf(g, hand.reach, 0);
      if (at.any && hand.mid) Object.defineProperty(S, 'midFar', { value: true, enumerable: false });
      if (at.any)
        Object.defineProperty(S, 'handAt', {
          value: (x, th) => {
            const p = at(x, th);
            return p < hand.offer ? 2 : p < hand.reach ? 1 : 0;
          },
          enumerable: false,
        });
    }
    const b = tileBuilder(g, S, get);
    b.stats.baked = get.baked;
    const later = ['features', 'weathering']
      .map((n) => [n, g.mods?.[n]])
      .filter(([, m]) => m && !m.legacy && typeof m.cell === 'function')
      .map(([n, m]) => ({
        n,
        f: m.cell,
        cfg: { ...(m.defaults || {}), ...(g.all?.[n] && typeof g.all[n] === 'object' ? g.all[n] : {}) },
      }));
    return { S, b, get, later, claimed: new Map(), taken: new Set() };
  })());
/*                                                                                                                */
export function cell(t, g) {
  const st = state(g);
  for (const m of st.later) {
    let v;
    const mine = g.cfg;
    try {
      g.cfg = m.cfg;
      v = m.f(t, g);
    } catch (e) {
      console.error(`skin/${m.n} geometry:`, e?.stack || e);
      st.later = st.later.filter((q) => q !== m);
    }
    g.cfg = mine;
    if (v === true || v === false) {
      st.taken.add(t.band.idx * 1e6 + t.i * 1024 + t.j);
      return v;
    }
  }
  let L = st.claimed.get(t.band);
  if (!L) st.claimed.set(t.band, (L = []));
  L.push(t);
  return true;
}

const takers = [];
/* 
                                                                                                             
                                                                                                   
                                                      
 */
export function take(f) {
  takers.push(f);
  return () => {
    const k = takers.indexOf(f);
    if (k >= 0) takers.splice(k, 1);
  };
}
function collect(g) {
  const st = state(g);
  if (st.layout) return st.layout;
  const B = g.plan.B,
    bands = [];
  for (const [bd, L] of st.claimed) {
    const fit = st.S.fit && !g.plan.swA ? fitEdge(bd, st.S, g.near) : null;
    const ctx = fit ? { ...bd, ...fit } : bd;
    const tb = st.b.band(bd, ctx);
    let list = L.map((t) => [t, t.outer]);
    if (fit) {
      const first = bd.idx === 0,
        last = bd.idx === B.length - 1;
      list = fit.cells
        .filter((c) => !(st.taken.size && st.taken.has(bd.idx * 1e6 + c.i * 1024 + c.j)))
        .map((c) => [
          c,
          c.poly.map((A, k) => {
            const C = c.poly[(k + 1) % c.poly.length];
            if (c.cut && Math.abs(c.cut.dist(A)) < 1e-6 && Math.abs(c.cut.dist(C)) < 1e-6) return 2;
            if ((c.i <= 1 || c.i >= bd.cols - 1) && Math.abs(A[0] - C[0]) < 1e-6)
              return (c.i <= 1 ? first : last) ? 2 : 0;
            const mu = (A[0] + C[0]) / 2 - c.u,
              mv = (A[1] + C[1]) / 2 - c.v;
            return fit.nb(c, ((Math.round(((Math.atan2(mv, mu) * 180) / Math.PI - 30) / 60) % 6) + 6) % 6) ? 0 : 2;
          }),
        ]);
    }
    let cells = null,
      index = null,
      gen = leanGen;
    leanBands.push(() => {
      cells = null;
      index = null;
    });
    const band = {
      idx: bd.idx,
      seed: bd.seed,
      P: bd.P,
      du: bd.du,
      sc: bd.sc,
      N: bd.N,
      cols: bd.cols,
      u1: bd.u1,
      full: bd.full,
      top: bd.top,
      base: bd.base,
      thick: bd.thick,
      pt: bd.pt,
      nm: bd.nm,
      dirOf: bd.dirOf,
      at: bd.at,
      edge: ctx.ew,
      get cells() {
        return (cells ||= list.map(([c, o]) => tb.describe(c, o)));
      },
      cell(i, j) {
        index ||= new Map(band.cells.map((c) => [c.i * 4096 + c.j, c]));
        return index.get(i * 4096 + j) || null;
      },
      record: (i, j) => st.get(bd.idx, i, j, bd.at(i * bd.du, 0)[0], (j + 0.5 * (i & 1)) * bd.P),
      part: (name = 'dense', solid = true, more = {}) =>
        g.part('tiles', { ...more, name: `tiles-${name}-${bd.idx}`, tag: solid ? SUB.near : SUB.far, band: bd }),
    };
    Object.defineProperty(band, 'build', { value: { tb, list } });
    band.extra = bd.extra;
    band.low = g.base + g.thick * st.S.edgeLow;
    band.taper = st.S.taper;
    /*                                                                                                                  */
    band.frame = (c, h = bd.top + (c.seat || 0)) => frameOf(bd, c.u, c.v, h);
    /*                                                            */
    band.parts = ['near-', 'far-', 'edge-', 'near-edge-'].map((n) => `tiles-${n}${bd.idx}`);
    if (fit) {
      bd.cells = fit.cells;
      bd.nb = fit.nb;
      bd.ew = fit.ew;
    }
    const raws = fit ? null : new Map(bd.cells.map((r) => [r.i * 4096 + r.j, r]));
    for (const [c, o] of list) {
      const raw = raws ? raws.get(c.i * 4096 + c.j) : c;
      if (raw) {
        let memo = null,
          mg = leanGen;
        Object.defineProperty(raw, 'tile', {
          get: () => {
            if (mg !== leanGen) {
              memo = null;
              mg = leanGen;
            }
            return (memo ||= tb.describe(c, o));
          },
          configurable: true,
        });
      }
    }
    bands.push(band);
  }
  return (st.layout = {
    settings: st.S,
    plan: g.plan,
    pitch: g.plan.P,
    top: g.top,
    base: g.base,
    thick: g.thick,
    baked: st.get.baked,
    bands,
    /*                                              */
    where(test) {
      const out = [];
      for (const b of bands)
        b.build.list.forEach(([c, o], k) => {
          if (test(c.x, g.profile.centre + (c.a ?? b.at(c.u, c.v)[1] - g.profile.centre)))
            out.push(b.build.tb.describe(c, o));
        });
      return out;
    },
    /*                                                                      */
    of(c) {
      if (!c) return null;
      if (c.edges) return c;
      if (c.raw?.tile) return c.raw.tile;
      const bi = typeof c.band === 'object' ? c.band.idx : c.band;
      return bands.find((b) => b.idx === bi)?.cell(c.i, c.j) || null;
    },
    /*                                                                                                                                                */
    part: (kind, name = 'dense', more = {}) =>
      g.part(kind === 'felt' ? g.K.felt : g.K.wall, {
        ...more,
        name: `tiles-${name}-${kind}`,
        tag: SUB[kind],
        seed: kind === 'felt' ? 101 : 7,
        extra: [g.thick, 0, 0, 1],
      }),
  });
}
/* 
                                                                                                                   
                                                                            
 */
export function layout(g, o = {}) {
  if (g) return collect(g);
  return (async () => {
    const { skin } = await import('../index.js');
    last = null;
    await skin(null, { steel: false, ...o, camKey: Math.random() });
    return last;
  })();
}
let last = null;
export { identity, reader, REC, s8, SUB, CODE0, edgeRand, fieldAt, jointAt, lotAt, spreadOf, taperT };
function frameOf(bd, u0, v, h) {
  const un = (a) => {
      const l = Math.hypot(...a) || 1;
      return a.map((q) => q / l);
    },
    cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const u = Math.min(bd.u1, Math.max(0, u0)),
    [T, B] = bd.dirOf(u, v),
    Z = un(bd.nm(u, v)),
    s = bd.sc,
    o = bd.pt(u, v, h);
  let X = un(cr(B, Z));
  if (dt(X, T) < 0) X = X.map((q) => -q);
  let Y = cr(Z, X);
  if (dt(Y, B) < 0) Y = Y.map((q) => -q);
  return new Float32Array([...X.map((q) => q * s), 0, ...Y.map((q) => q * s), 0, ...Z.map((q) => q * s), 0, ...o, 1]);
}
export function geometry(g) {
  const st = state(g),
    L = (last = collect(g));
  g.tileLayout = L;
  for (const band of L.bands) {
    const { tb, list } = band.build;
    list.forEach(([c, o], k) => {
      if (takers.length) {
        const d = band.cells[k];
        for (const f of takers) if (f(d, band, g) === true) return;
      }
      tb.cell(c, o);
    });
  }
  globalThis.__tiles = st.b.finish();
  (globalThis.__tilesShots ||= {})[g.shot || 'skin'] = globalThis.__tiles;
}
/*leanmem*/ var leanGen = 0,
  leanBands = [];
(globalThis.__leanMem ||= []).push([
  'tiles',
  () => {
    leanGen++;
    for (const f of leanBands.splice(0)) f();
    last = null;
  },
]);
