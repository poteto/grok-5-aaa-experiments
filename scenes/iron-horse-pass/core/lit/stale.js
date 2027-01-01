//
//
//
import * as CFG from './stale-config.js';
import { CACHE, DETAIL, GDETAIL, MEDIUM, ENV_N } from '../config.js';
import * as LM from '../light.js';
import { heightFrom, gridInner } from '../util.js';
import { makeMeta } from './ext.js';
import { decodeCompact } from './compact.js';

const DEF = {
  light: 1, //
  q: 0.12, //
  fine: 1, //
  meshes: 1, //
  hidden: 1, //
  canopy: 1, //
  rock: 1, //
  ahead: 1, //
};

const state = new WeakMap();
function st(ctx) {
  const host = ctx.engine || ctx;
  let S = state.get(host);
  if (!S) {
    S = { report: {}, meshes: [], jobs: [] };
    state.set(host, S);
    try {
      (ctx.engine?.ctx || ctx).stale = S.report;
    } catch {}
  }
  return S;
}
export function opt(ctx, k) {
  const q = ctx.query?.get?.('stale.' + k);
  if (q != null && q !== '' && Number.isFinite(+q)) return +q;
  return +(CFG.SET?.[k] ?? DEF[k]);
}
export const hashOf = (a) => {
  let h = 7;
  const s = Math.max(1, (a.length / 4096) | 0);
  for (let i = 0; i < a.length; i += s) h = (Math.imul(h, 31) + Math.round(a[i] * 8)) | 0;
  return h;
};

//
export const FN = 24;
const TOL = [6, 12, 40],
  SHARE = [0.06, 0.02, 0.015];
//
function groundOf(T) {
  const G = T?.grids;
  if (G?.length && G.every((g) => g?.heights && g.n && g.half))
    return (x, z, live) => {
      const m = Math.max(Math.abs(x), Math.abs(z));
      let g = G[G.length - 1];
      for (const o of G)
        if (m < gridInner(o)) {
          g = o;
          break;
        }
      const n = g.n,
        c = n / (2 * g.half),
        fx = Math.min(n - 1.001, Math.max(0, (x + g.half) * c - 0.5)),
        fz = Math.min(n - 1.001, Math.max(0, (z + g.half) * c - 0.5));
      const i = fx | 0,
        j = fz | 0,
        u = fx - i,
        v = fz - j,
        k = j * n + i,
        H = (!live && g.baseH) || g.heights;
      const h = (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + n] * (1 - u) + H[k + n + 1] * u) * v;
      return g.water ? Math.max(h, g.water[k]) : h;
    };
  if (typeof T?.heightAt === 'function')
    return (x, z) => {
      const h = T.heightAt(x, z),
        w = T.waterAt?.(x, z);
      return w && w.y > h ? w.y : h;
    };
  return null;
}
//
const span = (n, a) => [
  Math.floor((a * n) / FN),
  Math.max(Math.floor((a * n) / FN) + 1, Math.floor(((a + 1) * n) / FN)),
];
export function printOfBases(bases) {
  const o = new Float32Array(CACHE.length * FN * FN);
  CACHE.forEach((c, ci) => {
    const B = bases[ci];
    for (let b = 0; b < FN; b++)
      for (let a = 0; a < FN; a++) {
        const [i0, i1] = span(c.n, a),
          [j0, j1] = span(c.n, b);
        let s = 0;
        for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) s += B[j * c.n + i];
        o[(ci * FN + b) * FN + a] = s / ((i1 - i0) * (j1 - j0));
      }
  });
  return o;
}
export function printOf(T, live = false) {
  const at = groundOf(T);
  if (!at) return null;
  return printOfBases(
    CACHE.map((c) => {
      const n = c.n,
        cell = (2 * c.half) / n,
        b = new Float32Array(n * n);
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          let s = 0;
          for (let k = 0; k < 4; k++)
            s += at(-c.half + (i + 0.25 + 0.5 * (k & 1)) * cell, -c.half + (j + 0.25 + 0.5 * (k >> 1)) * cell, live);
          b[j * n + i] = s / 4;
        }
      return b;
    }),
  );
}
export const encPrint = (p) => Array.from(p, (v) => Math.round(v * 2) / 2);
export function decPrint(s) {
  if (!s) return null;
  if (typeof s !== 'string') return Float32Array.from(s);
  const b = atob(s),
    o = new Float32Array(b.length / 2);
  for (let i = 0; i < o.length; i++) o[i] = (((b.charCodeAt(2 * i) | (b.charCodeAt(2 * i + 1) << 8)) << 16) >> 16) / 4;
  return o;
}
//
export function compare(ref, now, alt) {
  const N = FN * FN,
    share = CACHE.map((_, ci) => {
      let m = 0;
      for (let i = ci * N; i < (ci + 1) * N; i++) {
        let d = Math.abs(ref[i] - now[i]);
        if (alt) d = Math.min(d, Math.abs(ref[i] - alt[i]));
        if (!(d <= TOL[ci])) m++;
      }
      return +(m / N).toFixed(3);
    });
  return { share, changed: share.some((s, i) => s > SHARE[i]) };
}
let KNOWN;
const known = () => (KNOWN ??= decPrint(CFG.PRINT));

//
//
export async function lightLoaded(ctx, P, L, assets = []) {
  const S = st(ctx);
  if (assets.includes('light-relit.bin') && opt(ctx, 'light') !== 0) {
    try {
      const b = await ctx.loadAsset('light-relit.bin', true),
        R = b && ctx.unpack(b);
      //
      const over = R?.beside != null && L && R.beside !== (hashOf(P.b0) ^ hashOf(P.b2));
      const C = R && !over && decodeCompact(R, P);
      if (over) console.warn('stale: light.bin was replaced after light-relit.bin was made; using light.bin');
      else if (C) {
        S.L = C;
        S.raw = { sky: C.sky, W: C.W, H: C.H, sunE: C.sunE };
        S.id = null;
        S.report.compact = true;
        return C;
      }
      console.warn('stale: light-relit.bin does not fit; ignored');
    } catch (e) {
      console.warn('stale: light-relit.bin unreadable', e?.message || e);
    }
  }
  if (L) {
    S.L = L;
    S.raw = { sky: L.sky, W: L.W, H: L.H, sunE: L.sunE };
    S.id = hashOf(P.b0) ^ hashOf(P.b2);
    return L;
  }
  //
  if (!opt(ctx, 'light') || opt(ctx, 'light') === 3 || !P?.sky || !P.skySize || !P.sunE) return L;
  try {
    const [W, H] = P.skySize,
      meta = makeMeta(),
      zero = CACHE.map((c) => new Float32Array(c.n * c.n));
    const g = () => new Float32Array(LM.GN * LM.GN * 4);
    const R = {
      W,
      H,
      sky: LM.decodeSky(P.sky, P.skyx, W * H, W),
      sunE: P.sunE,
      meta,
      bases: zero,
      mist: new Float32Array(MEDIUM.mistN * MEDIUM.mistN * 4),
      fields: CACHE.map((c) => new Float32Array(c.n * c.n * c.nz * 16)),
      det: new Float32Array(LM.DET_COUNT * 16),
      gdet: new Float32Array(GDETAIL.w * 4),
      gdetH: 1,
      ground: [g(), g(), g()],
      shadow: [g(), g(), g()],
      env: new Float32Array(meta.env.length * ENV_N * ENV_N * 4),
    };
    S.L = R;
    S.raw = { sky: R.sky, W, H, sunE: R.sunE };
    S.salvaged = true;
    return R;
  } catch (e) {
    console.warn('stale: light unreadable', e?.message || e);
    return L;
  }
}

//
//
export function thinMist(ctx, k) {
  const S = st(ctx),
    lt = ctx.engine?.light;
  if (!S.mist && S.L?.mist && LM.mist4Of) S.mist = LM.mist4Of(S.L.mist);
  if (!S.mist || !lt?.mist || !LM.refillMist) return false;
  (S.thin ||= []).push(k);
  LM.refillMist(ctx.engine.device, lt, thinned(S, S.mist));
  return true;
}
function thinned(S, m) {
  if (!S.thin?.length) return m;
  const n = MEDIUM.mistN,
    half = MEDIUM.mistHalf,
    c = (2 * half) / n,
    o = Float32Array.from(m);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const q = (j * n + i) * 4;
      if (o[q] <= 0) continue;
      let s = 1;
      for (const k of S.thin)
        s *= Math.min(1, Math.max(0, k(-half + (i + 0.5) * c, -half + (j + 0.5) * c, o[q + 1]) ?? 1));
      o[q] *= s;
    }
  return o;
}

function gaugeLand(ctx, S) {
  if (S.land !== undefined) return S.land;
  const T = ctx.terrain;
  S.now = printOf(T);
  S.alt = T?.grids?.[0]?.baseH ? printOf(T, true) : null;
  S.land = S.now && known() ? compare(known(), S.now, S.alt) : null;
  if (S.land) S.report.land = S.land;
  return S.land;
}

const MOVING = ['physics', 'train', 'plume', 'fx', 'water', 'ride', 'lens'];
const skipped = (ctx, n) =>
  (ctx.query?.get?.('without') || '').split(',').includes(n) ||
  (ctx.query?.get?.('only') && !ctx.query.get('only').split(',').includes(n));

//
export async function afterPart(ctx, name, inst) {
  const S = st(ctx),
    eng = ctx.engine;
  try {
    if (name === 'terrain') {
      const land = gaugeLand(ctx, S),
        mode = opt(ctx, 'light');
      if (typeof ctx.terrain?.mistScale === 'function') thinMist(ctx, ctx.terrain.mistScale);
      if (!S.L || ctx.baking || !mode) return;
      const L = S.L;
      let why = null,
        cmp = null;
      if (S.salvaged) why = 'cache sizes changed';
      else if (mode === 2) why = 'forced';
      else if (S.now) {
        const stamp = decPrint(L.meta?.print);
        cmp = stamp
          ? compare(stamp, S.now, S.alt)
          : S.id === CFG.LIGHT
            ? land
            : compare(printOfBases(L.bases), S.alt || S.now, S.now);
        if (cmp?.changed) why = 'terrain changed';
        else if (L.meta?.sun && L.meta.sun.some((v, i) => Math.abs(v - ctx.layout.SUN_DIR[i]) > 0.01))
          why = 'sun moved';
        else if ((L.meta?.depth ?? 40) !== DETAIL.depth) why = 'fine volume depth changed';
        else if (
          L.meta?.det &&
          L.meta.det.some(
            (v, i) =>
              Math.abs(v - [DETAIL.s0, DETAIL.b0, DETAIL.b1, DETAIL.s1, DETAIL.u0, DETAIL.u1][i]) > (i < 4 ? 2 : 0.01),
          )
        )
          why = 'route changed';
        else if (CFG.RELIGHT && S.id === CFG.LIGHT) why = CFG.RELIGHT;
      }
      if (ctx.terrain?.relight === false && !S.salvaged) why = null;
      else if (ctx.terrain?.relight === true) why ||= 'asked by terrain';
      S.report.light = { stale: !!why, ...(why ? { why } : {}), ...(cmp ? { share: cmp.share } : {}) };
      if (!why || mode === 3) {
        if (why) console.warn('stale light: ' + why + '; the light bake is out of date now');
        S.L = null;
        return;
      }
      S.relight = Promise.reject(new Error('built without the tracer')).then((B) => ({ B, pre: B.prepare(ctx) }));
      S.relight.catch(() => {});
    }
    if (!S.relight || S.started) return;
    if (inst?.bakeInput && !inst.failed && opt(ctx, 'meshes') && !MOVING.includes(name)) {
      const t0 = performance.now();
      let m = [];
      try {
        m = ((await inst.bakeInput())?.meshes || []).filter(Boolean);
      } catch (e) {
        console.warn('stale: no meshes from ' + name, e?.message || e);
      }
      S.meshes.push({ name, m });
      S.meshMs = (S.meshMs || 0) + performance.now() - t0;
    }
    (S.done ||= new Set()).add(name);
    if ((CFG.AFTER || ['cover']).every((n) => S.done.has(n) || skipped(ctx, n))) start(ctx, S);
  } catch (e) {
    console.warn('stale:', e?.message || e);
    S.relight = null;
  }
}
function start(ctx, S) {
  if (S.started || !S.relight) return;
  S.started = (async () => {
    const t0 = performance.now(),
      { B, pre } = await S.relight;
    const r = await B.relight(ctx, {
      pre,
      L: S.L,
      raw: S.raw,
      parts: S.meshes,
      q: opt(ctx, 'q'),
      fine: opt(ctx, 'fine') > 0,
      meshes: opt(ctx, 'meshes') > 0,
      mist: (m) => thinned(S, LM.mist4Of(m)),
    });
    Object.assign(S.report.light, r, { ms: Math.round(performance.now() - t0 + (S.meshMs || 0)) });
  })().catch((e) => {
    console.warn('stale: relight failed', e?.stack || e);
    S.report.light.error = String(e?.message || e);
  });
}
//
export async function finish(ctx) {
  const S = st(ctx);
  if (S.relight) {
    const t0 = performance.now();
    start(ctx, S);
    await S.started;
    S.report.light.waited = Math.round(performance.now() - t0);
  }
  S.L = S.raw = S.meshes = S.mist = S.thin = null;
}

//
//
export function occluders(ctx) {
  const S = st(ctx);
  gaugeLand(ctx, S);
  const labels = [
    ...new Set((ctx.engine?.drawables || []).filter((d) => d.owner === 'terrain' && !d.hidden).map((d) => d.label)),
  ]
    .sort()
    .join(',');
  const U = ctx.seams?.used || {},
    cut = Object.keys(U)
      .filter((k) => /^(rock|rockcut|land|landcut|far|farcut|treescut|debris)$/.test(k))
      .sort()
      .join(',');
  let n = 0;
  for (const t of ctx.forest?.trees || []) if (!t.skip) n++;
  return { labels, cut, n, src: CFG.OCCLUDERS || '' };
}
//
export function hiddenSeen(ctx) {
  const S = st(ctx);
  S.seen ||= occluders(ctx);
}
export function hiddenStamp(ctx) {
  const S = st(ctx);
  return { ...(S.seen || occluders(ctx)), print: encPrint(S.now || []) };
}
export function hiddenOk(ctx, D) {
  const mode = opt(ctx, 'hidden');
  if (!mode) return true;
  const S = st(ctx);
  if (S.hid !== undefined) return S.hid;
  const now = occluders(ctx),
    was = D.meta?.world || CFG.HIDDEN;
  let why = mode === 2 ? 'forced' : null;
  if (!why && was) {
    const ref = D.meta?.world ? decPrint(was.print) : known();
    if (ref?.length && S.now && compare(ref, S.now, S.alt).changed) why = 'terrain changed';
    else if (was.labels !== now.labels) why = 'terrain drawing changed';
    else if ((was.cut || '') !== now.cut) why = 'old content switched off: ' + now.cut;
    else if ((was.src || '') !== now.src) why = 'occluder code changed';
    else if (was.n && Math.abs(was.n - now.n) > 0.03 * was.n) why = 'forest changed';
  }
  S.report.hidden = why ? { dropped: why } : { kept: true };
  return (S.hid = !why);
}

//
//
export function canopyFit(ctx, D, trees, species) {
  if (!opt(ctx, 'canopy') || !D?.fid) return D;
  const byId = new Map();
  for (const t of trees)
    if (!(t.skip || t.scrub || t.hero || t.framing || !species.includes(t.species))) byId.set(t.id, t);
  const mode = opt(ctx, 'canopy');
  const S = st(ctx),
    M = D.meta,
    X = (i) => M.X0 + (D.x[i] / 65535) * M.W,
    Z = (i) => M.Z0 + (D.z[i] / 65535) * M.D;
  let nf = 0,
    hit = 0;
  for (let i = 0; i < M.n; i++)
    if (D.fid[i]) {
      nf++;
      const f = byId.get(D.fid[i]);
      if (f && Math.abs(f.x - X(i)) < 0.5 && Math.abs(f.z - Z(i)) < 0.5) hit++;
    }
  if (!nf || hit > 0.8 * nf) return D;
  const land = gaugeLand(ctx, S),
    moved = !!land && (land.share[0] > SHARE[0] || land.share[1] > SHARE[1]);
  const rep = (S.report.canopy = { matched: hit, founders: nf });
  if (mode === 2 || (mode === 3 && moved)) {
    rep.dropped = moved ? 'terrain changed' : 'forest changed';
    return null;
  }
  //
  //
  const C = 8,
    key = (i, j) => (i + 4096) * 8192 + j + 4096,
    cells = new Map(),
    cover = new Map();
  for (const t of byId.values()) {
    const k = key(Math.floor(t.x / C), Math.floor(t.z / C));
    let l = cells.get(k);
    if (!l) cells.set(k, (l = []));
    l.push(t);
  }
  const fid = new Uint32Array(M.n),
    taken = new Set();
  let again = 0;
  for (let i = 0; i < M.n; i++) {
    const x = X(i),
      z = Z(i),
      ci = Math.floor(x / C),
      cj = Math.floor(z / C),
      k0 = key(ci, cj);
    cover.set(k0, (cover.get(k0) || 0) + 1);
    if (!D.fid[i]) continue;
    let best = null,
      bd = 0.25;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++)
        for (const t of cells.get(key(ci + a, cj + b)) || []) {
          const d = (t.x - x) ** 2 + (t.z - z) ** 2;
          if (d < bd && !taken.has(t)) {
            bd = d;
            best = t;
          }
        }
    if (best) {
      taken.add(best);
      fid[i] = best.id;
      again++;
    }
  }
  //
  let reach = 0;
  for (let i = 0; i < M.n && !moved; i++) {
    if (!D.fid[i] || fid[i]) continue;
    const ci = Math.floor(X(i) / C),
      cj = Math.floor(Z(i) / C);
    let f = 0;
    for (let b = -1; b <= 1 && !f; b++)
      for (let a = -1; a <= 1; a++)
        if (cells.has(key(ci + a, cj + b))) {
          f = 1;
          break;
        }
    reach += f;
  }
  const cand = [];
  for (const [k, l] of cells) {
    let w = 0;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) w += (cover.get(k + a * 8192 + b) || 0) * (a || b ? 1 : 3);
    if (w >= 4)
      for (const t of l)
        if (!taken.has(t) && t.s2 !== 2 && !t.seat && !t.sheds && !t.fitted) cand.push([w + (cover.get(k) ? 6 : 0), t]);
  }
  cand.sort((p, q) => q[0] - p[0] || p[1].id - q[1].id);
  const drop = Uint32Array.from(cand.slice(0, Math.max(0, D.drop.length - nf) + reach), (c) => c[1].id);
  Object.assign(rep, { remapped: again, cleared: drop.length });
  return { ...D, fid, drop };
}

//
export function rockFit(ctx, sim, sig) {
  const mode = opt(ctx, 'rock');
  if (!mode || !sim || sim.sig === sig) return sim;
  const S = st(ctx);
  if (mode === 2) {
    S.report.rock = { dropped: 'all' };
    return null;
  }
  S.report.rock = { dropped: 'plants' };
  return { ...sim, plants: new Float32Array(0) };
}
