import { stored, forget } from '../../fast/store.js';
import { colKey, recKey, cfgKey } from '../../fast/lodkey.js';

import { getPool } from '../lib/pool.js';
import { SPECIES } from '../corals/species.js';
import { H, STRIDE } from '../corals/site.js';
import { XW } from '../grown/plan.js';
import { RS, NLAYERS } from '../material/coral/relief.js';
import { BODY } from '../grown/common-look.js';
import { FILM } from '../monument/film.js';
import { LODCFG, TOUR } from './config.js';
import { GENS } from './gens.js';
import * as C from './cover.js';
import { makePipes, createDrawer } from './draw.js';
import * as FIT from './fit.js';
import { select as pickCut } from './adapt.js';

const WORK = new URL('./work.js', import.meta.url).href;
export const LOD_WORKERS = [WORK];
const KIND = {
  branch: 'branch',
  hispid: 'branch',
  corymb: 'branch',
  bush: 'branch',
  column: 'solid',
  massive: 'solid',
  crust: 'crust',
  table: 'plate',
  shelf: 'plate',
  whorl: 'plate',
};

export function lodOptions(ctx) {
  const o = ctx.options?.lod;
  if (o === 0 || o === false || (!LODCFG.on && !o)) return null;
  const c = { ...LODCFG, ...(typeof o === 'object' ? o : {}) };
  c.clod = { ...LODCFG.clod, ...(c.clod || {}) };
  if (c.tour === true || Array.isArray(c.tour)) c.tourOn = true;
  else if (c.tour === false) c.tourOn = false;
  return c;
}
const legsOf = (o) => (Array.isArray(o.tour) ? o.tour : TOUR);
const onlyOf = (o) => (o.only ? [].concat(o.only) : null);
const filmOn = (o) => !o.only || onlyOf(o).includes('film');

function cutFilm(ctx) {
  const cut = ctx.shared?.cut;
  return cut?.camera
    ? { camera: (t) => cut.camera(t), duration: cut.duration || FILM.DURATION, shots: cut.shots }
    : { camera: FILM.cameraAt, duration: FILM.DURATION, shots: null };
}
function tourFor(o) {
  const only = onlyOf(o),
    legs = legsOf(o);
  if (!only) return o.tourOn ? C.tourViews(legs, o) : [];
  return legs
    .filter((L) => only.includes(L.name))
    .map((L) => {
      const v = C.view({ position: L.to, target: L.target, fovY: L.fovY }, o.tourReach, 0.5, 'tour');
      v.tag = L.name;
      return v;
    });
}

export function lodBegin(ctx, src, tex) {
  try {
    const B = begin(ctx, src);
    if (B) fastBegin(ctx, B, tex);
    return B;
  } catch (e) {
    console.error('lod: left out,', e);
    return null;
  }
}
function begin(ctx, src) {
  const o = lodOptions(ctx);
  if (!o) return null;
  const cams = [...tourFor(o), ...(filmOn(o) ? C.filmViews(cutFilm(ctx), o) : [])];
  const coarse = cams.filter((_, i) => i % 3 === 0 || cams.length < 10);
  let extra = 0;
  for (const r of src.res) {
    if (!r.i.length) continue;
    const F = new Float32Array(r.v),
      a = r.i[r.i.length >> 1] * 8;
    if (coarse.some((c) => (c.x - F[a]) ** 2 + (c.y - F[a + 1]) ** 2 + (c.z - F[a + 2]) ** 2 < (c.reach + 22) ** 2)) {
      extra += r.i.length;
      r.lodNear = true;
    }
  }
  const groups = new WeakMap(),
    d = ctx.device || ctx.engine.device,
    mkG = d.createBindGroup;
  const own = Object.prototype.hasOwnProperty.call(d, 'createBindGroup');
  const hook = function (desc) {
    const g = mkG.call(d, desc);
    groups.set(g, desc);
    return g;
  };
  d.createBindGroup = hook;
  const unhook = () => {
    if (d.createBindGroup === hook) {
      if (own) d.createBindGroup = mkG;
      else delete d.createBindGroup;
    }
  };
  return { o, src, extra, groups, unhook };
}

async function earlyFilm(ctx, o) {
  const cut = cutFilm(ctx),
    A = C.filmViews(cut, o);
  if (!o.checkCamera && !ctx.options?.cameraModule) return { views: A, cut: A, from: 'cut', film: cut };
  let late = null;
  try {
    const m = await import('../../../scene/xtr-late.js');
    late = (await m.lateCamera?.(ctx))?.timeline;
  } catch {
    late = null;
  }
  if (ctx.options?.cameraModule && ctx.engine.timeline) late = ctx.engine.timeline;
  if (!late?.camera) return { views: A, cut: A, from: 'cut' };
  const B = C.filmViews(
    { camera: (t) => late.camera(t), duration: late.duration || cut.duration, shots: late.shots },
    o,
  );
  const diff = C.compare(A, B);
  return differs(diff) ? { views: B, cut: A, from: 'late', diff } : { views: A, cut: A, from: 'cut', diff };
}
const differs = (d) => d.move > 0.4 || d.turn > 4 || d.zoom > 1;

function groups(B, views) {
  const { res, jobs } = B.src,
    out = [];
  res.forEach((r, q) => {
    if (!r.i.length || jobs[q].only) return;
    const F = new Float32Array(r.v);
    if (!r.lodNear) {
      const a = r.i[r.i.length >> 1] * 8;
      if (
        !views.some(
          (c, i) =>
            i % 3 === 0 && (c.x - F[a]) ** 2 + (c.y - F[a + 1]) ** 2 + (c.z - F[a + 2]) ** 2 < (c.reach + 16) ** 2,
        )
      )
        return;
      r.lodNear = true;
    }
    if (r.lodG) {
      out.push(...r.lodG);
      return;
    }
    const W = new Uint32Array(r.v),
      S = new Int8Array(r.v),
      I = r.i,
      G = new Map();
    let g = null,
      b = null,
      lid = -1;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 8,
        id = W[a + 7] & 0xffff;
      if (id !== lid) {
        lid = id;
        g = G.get(id);
        if (!g) G.set(id, (g = { id, q, n: 0, b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], limb: 0, area: 0 }));
        b = g.b;
      }
      g.n++;
      const x = F[a],
        y = F[a + 1],
        z = F[a + 2];
      if (x < b[0]) b[0] = x;
      if (x > b[3]) b[3] = x;
      if (y < b[1]) b[1] = y;
      if (y > b[4]) b[4] = y;
      if (z < b[2]) b[2] = z;
      if (z > b[5]) b[5] = z;
      if (S[a * 4 + 15] > 0) g.limb++;
    }
    r.lodG = [...G.values()];
    r.lodMap = G;
    for (const g of r.lodG) {
      const b = g.b;
      g.c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
      g.rad = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2;
    }
    out.push(...r.lodG);
  });
  return out;
}

function describe(B, g) {
  const { DG, X, count1, giantsN, count0 } = B.src;
  const id = g.id,
    s = id * STRIDE,
    giant = id >= giantsN && id < count0;
  let sp = DG[s + H.sp];
  const plan = X && !giant && id < count1 ? X.slice(id * XW, id * XW + XW) : null;
  if (plan && plan[6] >= 0 && SPECIES[plan[6]] && plan[0] > 0) sp = plan[6];
  const F0 = SPECIES[sp] || SPECIES[0],
    share = g.limb / g.n;
  let kind = KIND[F0.form] || 'solid';
  if (share > 0.6) kind = 'branch';
  else if (kind === 'branch' && share < 0.2) kind = 'solid';
  return { F0, plan, giant, share, kind };
}
const taken = (form) =>
  GENS.some((g) => g.mod.build && (!g.only || g.only.includes(form)) && (!g.mod.takes || g.mod.takes.includes(form)));

function plan(B, views) {
  const o = B.o,
    { res } = B.src,
    only = onlyOf(o),
    patch = only ? legsOf(o).filter((L) => only.includes(L.name)) : [];
  const pt = (B.pt = {});
  let tm = performance.now();
  const mark = (k) => {
    const n = performance.now();
    pt[k] = Math.round(n - tm);
    tm = n;
  };
  const G = groups(B, views),
    list = [];
  mark('groups');
  if (patch.length) {
    for (const g of G) {
      if (g.n < 8) continue;
      const L = patch.find(
        (L) =>
          Math.hypot(g.c[0] - L.target[0], g.c[1] - L.target[1], g.c[2] - L.target[2]) - Math.min(g.rad, 1) * 0.5 <
          o.patch,
      );
      if (!L) continue;
      const v = views.find((v) => v.tag === L.name),
        d = Math.max(0.3, Math.hypot(g.c[0] - v.x, g.c[1] - v.y, g.c[2] - v.z) - g.rad * 0.6);
      if (d > v.reach) continue;
      list.push({ g, d, eff: d, vw: v, seen: 1 });
    }
  } else {
    const pts = new C.Points(1 << 18);
    G.forEach((g, i) => (g.k = i));
    const qs = new Set(G.map((g) => g.q));
    for (const q of qs) {
      const r = res[q],
        F = new Float32Array(r.v),
        W = new Uint32Array(r.v),
        I = r.i;
      let id = -1,
        k = -1;
      let g = null,
        sum = 0;
      pts.mesh(
        F,
        I,
        (t) => {
          const c = W[I[t] * 8 + 7] & 0xffff;
          if (c !== id) {
            if (g) g.area += sum;
            sum = 0;
            id = c;
            g = r.lodMap.get(c);
            k = g.k;
          }
          return k;
        },
        o.cell || 0.12,
        (ar) => {
          sum += ar;
        },
      );
      if (g) g.area += sum;
    }
    mark('points');
    const T = B.terrain;
    if (T?.surfaceAt && o.occlude !== false) {
      let x0 = 1e9,
        x1 = -1e9,
        z0 = 1e9,
        z1 = -1e9;
      for (const v of views) {
        x0 = Math.min(x0, v.x);
        x1 = Math.max(x1, v.x);
        z0 = Math.min(z0, v.z);
        z1 = Math.max(z1, v.z);
      }
      const E = Math.max(12, Math.min(18, o.filmReach));
      x0 -= E;
      x1 += E;
      z0 -= E;
      z1 += E;
      const S = T.samples;
      if (S && S.length >= 6000) {
        const h = 0.4,
          nx = Math.ceil((x1 - x0) / h) + 1,
          nz = Math.ceil((z1 - z0) / h) + 1,
          top = new Float32Array(nx * nz).fill(-1e9);
        for (let i = 0; i < S.length; i += 12) {
          const x = S[i] - x0,
            z = S[i + 2] - z0;
          if (x < 0 || z < 0) continue;
          const a = (x / h) | 0,
            b = (z / h) | 0;
          if (a >= nx || b >= nz) continue;
          const c = b * nx + a;
          if (S[i + 1] > top[c]) top[c] = S[i + 1];
        }
        for (let c = 0; c < top.length; c++)
          if (top[c] > -1e8) pts.add(x0 + ((c % nx) + 0.5) * h, top[c] - 0.1, z0 + (((c / nx) | 0) + 0.5) * h, 0.4, -1);
      } else
        for (let x = x0; x < x1; x += 0.8)
          for (let z = z0; z < z1; z += 0.8) {
            const s = T.surfaceAt(x, z);
            if (s && Number.isFinite(s.y)) pts.add(x, s.y - 0.1, z, 1.6, -1);
          }
    }
    mark('rock');
    const R = C.measure(views, pts, G.length, o);
    mark('survey');
    const sideOf = (S, i) =>
      S.who[i] < 0
        ? null
        : {
            eff: S.eff[i],
            d: S.d[i],
            vw: views[S.who[i]],
            seen: S.seen[i],
            peak: S.peak[i],
            far: S.far[i],
            top: views[S.top[i]],
          };
    G.forEach((g, i) => {
      if (R.who[i] >= 0 && g.n >= 8)
        list.push({
          g,
          d: R.dist[i],
          eff: R.best[i],
          vw: views[R.who[i]],
          seen: R.seen[i],
          peak: R.peak[i],
          far: R.far[i],
          F: sideOf(R.F, i),
          T: sideOf(R.T, i),
          ffar: R.F.far[i],
        });
    });
  }
  const items = [];
  for (const it of list) {
    Object.assign(it, describe(B, it.g));
    if (it.giant && it.kind === 'solid' && KIND[it.F0.form] === 'branch' && !o.cores) continue;
    if (!o.dump && !taken(it.F0.form)) continue;
    it.tris = it.g.n;
    items.push(it);
  }
  if (o.top) {
    items.sort((a, b) => b.seen - a.seen);
    items.length = Math.min(items.length, o.top);
  }
  if (o.ids) {
    const S = new Set(o.ids);
    for (let i = items.length - 1; i >= 0; i--) if (!S.has(items[i].g.id)) items.splice(i, 1);
  }
  const quick = !!o.times || o.fit === 'old';
  if (patch.length || quick) extract(B, items);
  else for (const it of items) it.area = it.g.area;
  const wantAt = (it, d, curve) => {
    const dd = Math.max(d, 1.6),
      m = C.density(dd, curve),
      edge = C.edgeAt(dd);
    const byArea = (it.area / (edge * edge * 0.45)) * (it.kind === 'branch' ? 0.25 : 0.5);
    const want = patch.length
      ? Math.min(it.tris * 40 + 20000, Math.max(it.tris * m * 0.6, Math.min(byArea, it.tris * m * 3 + 30000)))
      : Math.max(it.tris * m * 0.75, Math.min(byArea, it.tris * m * 2 + 4000 * (m / 12)));
    return Math.max(it.tris * 1.2, want) * (o.density || 1);
  };
  const old = !!o.times || o.fit === 'old';
  for (const it of items) {
    it.budget = wantAt(it, it.eff);
    if (patch.length || old) continue;
    const most = Math.max(o.most || 3e5, it.tris * 1.5),
      kw = o.formWeight?.[it.F0.form] ?? 1;
    it.lit = litOf(it, B);
    const sw = (o.shadeWeight ?? 0.5) + (1 - (o.shadeWeight ?? 0.5)) * Math.min(1, Math.max(0, (it.lit - 0.1) / 0.5));
    it.fs = it.ts = 0;
    const needF = (o.minPeak ?? 0.0015) * (1 + (o.minPeakFar ?? 0) * Math.max(0, (it.F?.eff || 0) - 10));
    if (it.F && it.F.peak >= needF && it.tris >= 40) {
      it.fb = Math.min(most, wantAt(it, it.F.eff, o.filmCurve));
      it.shot = it.F.top.shot;
      it.fs = ((it.F.seen + it.F.peak * 3) * sw * kw) / Math.pow(it.fb, 0.5) / Math.sqrt(Math.max(3, it.F.eff));
    }
    if (it.T && it.T.peak >= (o.minPeakTour ?? o.minPeak ?? 0.0015) && it.tris >= 40) {
      it.tb = Math.min(most, wantAt(it, it.T.eff));
      it.leg = it.T.top.tag;
      it.ts = ((it.T.seen + it.T.peak * 3) * kw) / Math.pow(it.tb, 0.5) / Math.pow(Math.max(1.5, it.T.eff), 1.2);
    }
  }
  let kept = items,
    info;
  if (patch.length) {
    const want = items.reduce((s, c) => s + c.budget, 0),
      k = Math.min(1, Math.min(o.total, (o.patchTotal || 3e6) * only.length) / Math.max(1, want));
    for (const c of items) {
      c.budget = Math.round(Math.max(c.tris, c.budget * k));
      c.scale = 1;
    }
    info = { want, scale: k, dropped: 0 };
  } else {
    info = old ? C.fit(items, Math.max(o.total, 10e6), o) : C.split(items, o.total, o);
    kept = info.kept;
    kept.sort((a, b) => a.g.q - b.g.q || a.g.id - b.g.id);
    if (!old) extract(B, kept);
    if (!old)
      for (const it of kept) {
        const S = it.forTour && (!it.forFilm || it.T.eff <= it.F.eff) ? it.T : it.F;
        it.d = S.d;
        it.eff = S.eff;
        it.vw = S.vw;
      }
  }
  mark('choose');
  const { recs, DG, jobs } = B.src;
  const cols = kept.map((it) => {
    const g = it.g,
      id = g.id,
      s = id * STRIDE,
      rec = recs.slice(id * 32, id * 32 + 32),
      site = DG.slice(s, s + STRIDE);
    const edge = C.edgeAt(it.eff) / Math.sqrt(Math.max(0.25, it.scale));
    return {
      id,
      q: g.q,
      form: it.F0.form,
      species: it.F0.id,
      kind: it.kind,
      limbs: it.share,
      seed: site[H.seed] | 0 || id * 7919 + 1,
      v: it.v,
      i: it.i,
      nv: it.v.byteLength >> 5,
      tris: it.tris,
      area: it.area,
      c: g.c,
      rad: g.rad,
      box: g.b,
      base: it.giant ? [g.c[0], g.b[1], g.c[2]] : [site[0], site[1], site[2]],
      axis: [rec[4], rec[5], rec[6]],
      site,
      plan: it.plan,
      rec,
      look: recs.extra ? recs.extra.slice(id * 8, id * 8 + 8) : new Float32Array(8),
      giant: it.giant,
      wall: !!jobs[g.q].mon,
      dist: patch.length ? it.d : it.eff,
      foot: (2 * Math.max(it.d, 0.3) * it.vw.ty) / 1080,
      seen: it.seen,
      peak: it.peak,
      t: it.vw.t,
      shot: it.vw.shot,
      d: it.d,
      far: it.far || it.d,
      film: it.vw.src === 'film',
      eye: [it.vw.x, it.vw.y, it.vw.z],
      cam: it.vw.tag,
      sun: B.sun,
      opts: o.gen || {},
      edge,
      budget: it.budget,
      lit: it.lit,
      filmDist: it.F ? it.F.eff : null,
      filmEye: it.F ? [it.F.vw.x, it.F.vw.y, it.F.vw.z] : null,
      held: patch.length ? 0 : Math.max(it.ffar || 0, it.T && (old || it.forTour) ? it.T.far : 0),
    };
  });
  return { cols, info, offered: list.length };
}

function litOf(it, B) {
  const r = B.src.res[it.g.q],
    g = it.g;
  if (!r.lodL) {
    const U = new Uint16Array(r.v),
      W = new Uint32Array(r.v),
      S = new Int8Array(r.v),
      n = r.v.byteLength >> 5,
      L = B.sun,
      acc = new Map();
    let id = -1,
      e = null;
    for (let v = 0; v < n; v += 3) {
      const c = W[v * 8 + 7] & 0xffff;
      if (c !== id) {
        id = c;
        e = acc.get(c);
        if (!e) acc.set(c, (e = [0, 0]));
      }
      const b = U[v * 16 + 9];
      if (!(b & 0x1000) || (S[v * 32 + 12] * L[0] + S[v * 32 + 13] * L[1] + S[v * 32 + 14] * L[2]) / 127 < -0.1)
        continue;
      e[0] += ((b >> 6) & 63) / 63;
      e[1]++;
    }
    r.lodL = acc;
  }
  const e = r.lodL.get(g.id);
  if (e && e[1] > 3) return e[0] / e[1];
  const l = B.src.DG[g.id * STRIDE + H.light];
  return Number.isFinite(l) ? Math.min(1, Math.max(0, l)) : 0.5;
}

function extract(B, items) {
  const byQ = new Map();
  for (const it of items) {
    if (!byQ.has(it.g.q)) byQ.set(it.g.q, new Map());
    byQ.get(it.g.q).set(it.g.id, it);
    it.i = new Uint32Array(it.g.n * 3);
    it.n = 0;
    it.lo = 1e9;
    it.hi = -1;
  }
  let map = new Int32Array(0);
  for (const [q, M] of byQ) {
    const r = B.src.res[q],
      W = new Uint32Array(r.v);
    if (map.length < W.length >> 3) map = new Int32Array(W.length >> 3);
    gatherTris(W, r.i, M);
    for (const it of M.values()) extractOne(it, W, map);
  }
}
function gatherTris(W, I, M) {
  let id = -1,
    it;
  for (let t = 0; t < I.length; t += 3) {
    const c = W[I[t] * 8 + 7] & 0xffff;
    if (c !== id) {
      id = c;
      it = M.get(c);
    }
    if (!it) continue;
    const O = it.i;
    let n = it.n,
      lo = it.lo,
      hi = it.hi;
    for (let e = 0; e < 3; e++) {
      const v = I[t + e];
      O[n++] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    it.n = n;
    it.lo = lo;
    it.hi = hi;
  }
}
function extractOne(it, W, map) {
  const I = it.i,
    lo = it.lo,
    span = it.hi - lo + 1;
  let n = 0;
  const own = new Uint8Array(span);
  for (let e = 0; e < I.length; e++) own[I[e] - lo] = 1;
  for (let v = 0; v < span; v++) if (own[v]) map[lo + v] = n++;
  const V = new Uint32Array(n * 8);
  for (let v = 0, b = 0; v < span; v++)
    if (own[v]) {
      const a = (lo + v) * 8;
      V[b] = W[a];
      V[b + 1] = W[a + 1];
      V[b + 2] = W[a + 2];
      V[b + 3] = W[a + 3];
      V[b + 4] = W[a + 4];
      V[b + 5] = W[a + 5];
      V[b + 6] = W[a + 6];
      V[b + 7] = W[a + 7];
      b += 8;
    }
  for (let e = 0; e < I.length; e++) I[e] = map[I[e]];
  const F = new Float32Array(V.buffer);
  let area = 0;
  for (let e = 0; e < I.length; e += 3) {
    const A = I[e] * 8,
      Bq = I[e + 1] * 8,
      Cc = I[e + 2] * 8,
      ux = F[Bq] - F[A],
      uy = F[Bq + 1] - F[A + 1],
      uz = F[Bq + 2] - F[A + 2],
      vx = F[Cc] - F[A],
      vy = F[Cc + 1] - F[A + 1],
      vz = F[Cc + 2] - F[A + 2];
    {
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      area += 0.5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
    }
  }
  it.v = V.buffer;
  it.area = area;
}

function tiles(B, cols, views, terrain) {
  const o = B.o,
    T = o.tile,
    n = 17,
    seen = new Set(),
    out = [];
  const Cc = 0.125,
    top = new Map(),
    who = new Map(),
    key = (i, j) => (i + 4096) * 8192 + (j + 4096);
  for (const r of B.src.res) {
    if (!r.lodNear) continue;
    const F = new Float32Array(r.v),
      W = new Uint32Array(r.v);
    for (let t = 0; t < r.i.length; t += 3) {
      const a = r.i[t] * 8,
        k = key(Math.floor(F[a] / Cc), Math.floor(F[a + 2] / Cc));
      if (!(top.get(k) > F[a + 1])) {
        top.set(k, F[a + 1]);
        who.set(k, W[a + 7] & 0xffff);
      }
    }
  }
  const only = onlyOf(o) ? legsOf(o).filter((L) => onlyOf(o).includes(L.name)) : [];
  const nearest = (c, rad) => {
    let best = 1e9,
      bv = null;
    for (const k of views) {
      const x = c[0] - k.x,
        y = c[1] - k.y,
        z = c[2] - k.z,
        e = Math.max(0.3, Math.hypot(x, y, z) - rad * 0.6);
      if (e >= best || e > Math.min(k.reach, o.groundReach || 1e9)) continue;
      const f = x * k.fx + y * k.fy + z * k.fz;
      if (f < -rad) continue;
      if (
        Math.abs(x * k.rx + y * k.ry + z * k.rz) > f * k.tx + rad * 1.5 + 0.5 ||
        Math.abs(x * k.ux + y * k.uy + z * k.uz) > f * k.ty + rad * 1.5 + 0.5
      )
        continue;
      best = e;
      bv = k;
    }
    return bv && { d: best, v: bv };
  };
  for (const k of views) {
    const R = Math.ceil(Math.min(k.reach, o.groundReach || 1e9) / T);
    for (let i = -R; i <= R; i++)
      for (let j = -R; j <= R; j++) {
        const ti = Math.floor(k.x / T) + i,
          tj = Math.floor(k.z / T) + j,
          K = key(ti, tj);
        if (seen.has(K)) continue;
        seen.add(K);
        const x0 = ti * T,
          z0 = tj * T,
          cx = x0 + T / 2,
          cz = z0 + T / 2;
        if (only.length && !only.some((L) => Math.hypot(cx - L.target[0], cz - L.target[2]) < o.patch + 1)) continue;
        const s = terrain.surfaceAt(cx, cz);
        if (!s || !Number.isFinite(s.y)) continue;
        const hit = nearest([cx, s.y, cz], T * 0.7);
        if (!hit) continue;
        const h = new Float32Array(n * n),
          sand = new Uint8Array(n * n),
          cover = new Float32Array(n * n),
          near = new Int32Array(n * n).fill(-1);
        for (let b = 0; b < n; b++)
          for (let a = 0; a < n; a++) {
            const x = x0 + (a / (n - 1)) * T,
              z = z0 + (b / (n - 1)) * T,
              q = terrain.surfaceAt(x, z),
              e = b * n + a,
              kk = key(Math.floor(x / Cc), Math.floor(z / Cc));
            h[e] = q.y;
            sand[e] = q.kind === 'sand' ? 1 : 0;
            const tp = top.get(kk);
            if (tp !== undefined && tp > q.y && tp - q.y < 4) {
              cover[e] = tp - q.y;
              near[e] = who.get(kk);
            }
          }
        let best = null,
          bd = 1e9;
        for (const c of cols) {
          const d = Math.hypot(c.c[0] - cx, c.c[2] - cz);
          if (d < bd) {
            bd = d;
            best = c;
          }
        }
        if (!best) continue;
        out.push({
          ground: true,
          id: best.id,
          form: 'ground',
          kind: 'ground',
          x0,
          z0,
          size: T,
          n,
          h,
          sand,
          cover,
          near,
          tmpl: best.v.slice(0, 32),
          rec: best.rec,
          c: [cx, s.y, cz],
          rad: T * 0.75,
          dist: hit.d,
          foot: (2 * hit.d * hit.v.ty) / 1080,
          eye: [hit.v.x, hit.v.y, hit.v.z],
          cam: hit.v.tag,
          seed: (ti * 73856093) ^ (tj * 19349663),
          sun: B.sun,
          opts: o.gen || {},
          edge: C.edgeAt(hit.d),
          budget: 4000 * C.density(hit.d),
        });
      }
  }
  const gw = out.reduce((s, g) => s + g.budget, 0);
  for (const g of out) g.budget = Math.round(g.budget * Math.min(1, o.groundTotal / Math.max(1, gw)));
  return out;
}

function reliefOf(parts) {
  const mips = [];
  for (let m = 0; m < parts[0].a.length; m++) {
    const s = RS >> m,
      A = new Uint8Array(s * s * 4 * NLAYERS);
    parts.forEach((p, j) =>
      A.set(p.a[m].subarray(0, Math.min(p.a[m].length, A.length - j * 3 * s * s * 4)), j * 3 * s * s * 4),
    );
    mips.push(A);
  }
  return { size: RS, mips };
}

async function run(all, env, o) {
  const out = new Array(all.length).fill(null);
  if (!GENS.length || !all.length) return out;
  const pack = {};
  for (const k of [
    'morph',
    'backK',
    'reducer',
    'tree',
    'treeMin',
    'splitMin',
    'clusterTris',
    'lift',
    'floor',
    'back',
    'keep',
    'span',
    'reachK',
    'errK',
    'keepTail',
    'noLevels',
    'layout',
    'ease',
    'lastBand',
    'stagger',
    'bridge',
    'split',
    'tau',
  ])
    pack[k] = o[k];
  pack.clod = o.clod;
  if (o.fade) pack.morph = false;
  const idx = all.map((_, i) => i).sort((a, b) => all[b].budget - all[a].budget || a - b);
  const total = all.reduce((s, c) => s + c.budget, 0),
    nb = Math.max(1, Math.min(80, Math.ceil(all.length / 2), Math.max(12, Math.ceil(total / 150000))));
  const bins = Array.from({ length: nb }, () => ({ w: 0, l: [] }));
  for (const i of idx) {
    let m = bins[0];
    for (const b of bins) if (b.w < m.w) m = b;
    m.l.push(i);
    m.w += all[i].budget;
  }
  const pool = getPool();
  await Promise.all(Array.from({ length: pool.n || 1 }, () => pool.run(WORK, { env, cols: [] })));
  await Promise.all(
    bins
      .filter((b) => b.l.length)
      .map(async (b) => {
        const job = { pack, cols: b.l.map((i) => all[i]) };
        const r = (await pool.run(WORK, job)) || (await pool.run(WORK, { ...job, env }));
        b.l.forEach((i, j) => (out[i] = r[j]));
      }),
  );
  return out;
}

function tally(stats, all, out, chunkOf) {
  const items = [];
  out.forEach((r, i) => {
    if (!r) return;
    const c = all[i];
    if (r.broken) {
      (stats.broken ||= []).push(c.id);
      return;
    }
    if (r.error) {
      if (stats.errors.length < 8) stats.errors.push(`${r.gen} ${c.form}#${c.id}: ${r.error}`);
      return;
    }
    items.push({ c, r, ch: c.ground || r.add ? null : chunkOf.get(c.q) });
    stats.built++;
    stats.source += r.tris;
    stats.replaced += c.ground || r.add ? 0 : c.tris;
    stats.cpuMs += r.ms;
    stats.finMs += r.fin;
    stats.redMs += r.red;
    stats.clustered++;
    {
      const H = r.H,
        W = new Uint32Array(H.data.buffer, H.data.byteOffset, H.data.length);
      for (let k = 0; k < H.count; k++) {
        const l = H.level[k];
        stats.stored[l] = (stats.stored[l] || 0) + W[k * 16 + 15] / 3;
      }
    }
    for (const [M, key] of [
      [stats.byForm, c.form],
      [stats.byGen, r.gen],
      [stats.byCam, c.cam],
    ]) {
      const e = (M[key] ||= { n: 0, before: 0, after: 0, ms: 0 });
      e.n++;
      e.before += c.tris || 0;
      e.after += r.tris;
      e.ms += Math.round(r.ms);
    }
  });
  for (const k of ['cpuMs', 'finMs', 'redMs']) stats[k] = Math.round(stats[k]);
  if (stats.errors.length) console.error('lod errors', stats.errors.join('\n'));
  return items;
}
const pathOf = (views) =>
  Float32Array.from(views.filter((v) => v.src === 'film').flatMap((v) => [v.x, v.y, v.z, v.fx, v.fy, v.fz]));

const subset = (cols, C0, views, o) => FIT.subset(cols, C0, views, o.tourOn && !o.only ? legsOf(o) : [], o.tau);
const hookSet = (mat, G) => {
  const set0 = mat.set;
  if (set0)
    mat.set = (m) => {
      G.unfold();
      return set0(m);
    };
};
const noop = () => {};

function regroup(IA, io, r, vo, M, ch, first, count) {
  const W = new Uint32Array(r.v),
    I = r.i,
    S = new Int8Array(r.v),
    slot = new Map(),
    G = M.size;
  for (const id of M.keys()) slot.set(id, slot.size);
  const who = new Int32Array(Math.ceil(I.length / 3)),
    n = new Int32Array(G * 2);
  const H = { ch, first: io, count: 0, whole: [first, count], groups: [] };
  io = sortTris(IA, io, W, S, I, vo, slot, who, n);
  H.count = io - H.first;
  let k = 0;
  for (const [id, it] of M) {
    const c = n[k * 2] + n[k * 2 + 1],
      g = { first: io, count: c, at: io, item: null, id };
    H.groups.push(g);
    (it.hosts ||= []).push(g);
    n[k * 2 + 1] = io + n[k * 2];
    n[k * 2] = io;
    io += c;
    k++;
  }
  for (let t = 0, q = 0; t < I.length; t += 3, q++) {
    const s = who[q];
    if (s < 0) continue;
    const a = n[s];
    IA[a] = I[t] + vo;
    IA[a + 1] = I[t + 1] + vo;
    IA[a + 2] = I[t + 2] + vo;
    n[s] = a + 3;
  }
  for (k = 0; k < G; k++) {
    const g = H.groups[k];
    g.limbs = n[k * 2] - g.first;
    g.at = n[k * 2 + 1];
  }
  return [H, io];
}
function sortTris(IA, io, W, S, I, vo, slot, who, n) {
  let id = -1,
    s = -1;
  for (let t = 0, q = 0; t < I.length; t += 3, q++) {
    const v = I[t],
      c = W[v * 8 + 7] & 0xffff;
    if (c !== id) {
      id = c;
      s = slot.get(c) ?? -1;
    }
    if (s < 0) {
      who[q] = -1;
      IA[io++] = v + vo;
      IA[io++] = I[t + 1] + vo;
      IA[io++] = I[t + 2] + vo;
      continue;
    }
    const k = s * 2 + (S[v * 32 + 15] > 0 ? 0 : 1);
    who[q] = k;
    n[k] += 3;
  }
  return io;
}

export async function lodBuild(ctx, B, args) {
  B.unhook();
  if (B.fast) {
    try {
      return fastBuild(ctx, B, args);
    } catch (e) {
      console.error('lod: left out,', e?.stack || e);
      for (const ch of args.chunks) ch.lod = null;
      release(B);
      globalThis.lod = {
        on: false,
        failed: String(e?.message || e),
        stats: { errors: [String(e?.stack || e)] },
        items: [],
        knobs: noop,
        update: noop,
        draw: noop,
        dispose: noop,
      };
      return null;
    }
  }
  try {
    return await build(ctx, B, args);
  } catch (e) {
    console.error('lod: left out,', e?.stack || e);
    for (const ch of args.chunks) ch.lod = null;
    try {
      B.D?.dispose();
    } catch {}
    globalThis.lod = {
      on: false,
      failed: String(e?.message || e),
      stats: { errors: [String(e?.stack || e)] },
      items: [],
      knobs: noop,
      update: noop,
      draw: noop,
      dispose: noop,
    };
    return null;
  } finally {
    release(B);
  }
}
function release(B) {
  if (B.src)
    for (const r of B.src.res) {
      delete r.lodG;
      delete r.lodMap;
      delete r.lodNear;
      delete r.lodL;
    }
  B.src = B.D = B.groups = B.vo = B.far = B.terrain = null;
}
async function build(ctx, B, { recs, mat, P, tex, terrain, chunks, vbuf, ibuf, far, far2 }) {
  const t0 = performance.now(),
    o = B.o,
    engine = ctx.engine,
    d = ctx.device || engine.device;
  B.src.recs = recs;
  B.terrain = terrain;
  B.sun = [...(engine.sunDirWater ? engine.sunDirWater() : [0, 1, 0])];
  const pipes = GENS.length && !o.dump ? makePipes(engine, d, P, o, recs.canopy, B.groups.get(mat.bg)) : null;
  pipes?.catch(() => {});
  const film = filmOn(o) ? await earlyFilm(ctx, o) : { views: [], cut: [], from: 'none' };
  const views = [...tourFor(o), ...film.views];
  const { cols: planned, info, offered } = plan(B, views);
  let cols = planned;
  const C0 = o.clod,
    fitOn = C0.source !== 'stock' && !o.only;
  if (C0.cams) cols = cols.filter((c) => C0.cams.includes(c.cam));
  if (C0.drop) {
    const D = new Set(C0.drop);
    cols = cols.filter((c) => !D.has(c.id));
  }
  if (fitOn && FIT.wantsSubset(C0)) cols = subset(cols, C0, views, o);
  const ground = (o.dump && !o.noGround) || GENS.some((g) => g.mod.ground) ? tiles(B, cols, views, terrain) : [];
  const env = {
    sun: B.sun,
    opts: o.gen || {},
    relief: reliefOf(await tex),
    grain: BODY.grain,
    bake: o.bake || {},
    deepen: o.deepen,
  };
  const all = [...cols, ...ground];
  const stats = {
    colonies: cols.length,
    planned: planned.length,
    seen: offered,
    dropped: info.dropped,
    tiles: ground.length,
    offered: cols.reduce((a, c) => a + c.tris, 0),
    want: Math.round(info.want),
    scale: +info.scale.toFixed(2),
    filmTris: info.film,
    tourTris: info.tour,
    built: 0,
    replaced: 0,
    source: 0,
    units0: 0,
    clustered: 0,
    stored: [],
    how: {},
    cpuMs: 0,
    finMs: 0,
    redMs: 0,
    planMs: Math.round(performance.now() - t0),
    pt: B.pt,
    mb: 0,
    errors: [],
    byForm: {},
    byGen: {},
    byCam: {},
    camera: { from: film.from, early: film.diff || null },
  };
  const api = {
    on: true,
    tau: o.tau,
    full: !!o.full,
    view: o.view || 'lit',
    hide: false,
    near: false,
    hold: null,
    failed: null,
    stats,
    items: [],
    path: pathOf(views),
    config: o,
  };
  globalThis.lod = api;
  if (o.dump) api.dump = { cols: all, env };
  api.draw = api.update = api.knobs = api.dispose = noop;
  api.late = async () => {};
  if (!pipes) return api;
  const t1 = performance.now();
  const out = await run(all, env, o);
  stats.wallMs = stats.buildMs = Math.round(performance.now() - t1);
  const chunkOf = new Map(chunks.map((c) => [c.q, c]));
  let items = tally(stats, all, out, chunkOf);
  if (C0.debug) {
    const its = items.map((it) => ({
      c: { ...it.c, v: null, i: null },
      r: { H: it.r.H, box: it.r.box, tris: it.r.tris },
    }));
    api.fit = (q) => {
      const F = FIT.fit(its, { ...C0, ...q }, { views, legs: legsOf(o), tau: o.tau, select: pickCut });
      const k = new Set(F.items);
      return {
        info: F.info,
        drop: its
          .filter((i) => !k.has(i))
          .map((i) => ({ id: i.c.id, cam: i.c.cam, kind: i.c.kind, d: +i.c.d.toFixed(1), tris: i.r.tris })),
      };
    };
  }
  if (fitOn && FIT.wantsFit(C0)) {
    const F = FIT.fit(items, C0, { views, legs: o.tourOn ? legsOf(o) : [], tau: o.tau, select: pickCut });
    items = F.items;
    stats.fit = F.info;
    stats.built = stats.clustered = items.length;
    stats.source = F.info.source;
    stats.replaced = items.reduce((t, it) => t + (it.c.tris || 0), 0);
  }
  const G = await pipes;
  await G.ready;
  stats.folded = G.folded;
  stats.pipes = Object.keys(G.pipes).filter((k) => G.pipes[k] && k !== 'fade');
  hookSet(mat, G);
  const frame = {};
  const D = (B.D = createDrawer(engine, d, G, mat, o, api, { vbuf, ibuf, frame }));
  const byQ = new Map();
  for (const it of items)
    if (it.ch) {
      if (!byQ.has(it.c.q)) byQ.set(it.c.q, new Map());
      byQ.get(it.c.q).set(it.c.id, it);
    }
  const IA = B.IA;
  let io = B.io;
  const low = (first, count) => {
    let m = 0xffffffff;
    for (let e = first; e < first + count; e++) if (IA[e] < m) m = IA[e];
    return m;
  };
  const lowOf = (I) => {
    let m = 0xffffffff;
    for (let e = 0; e < I.length; e++) if (I[e] < m) m = I[e];
    return m;
  };
  for (const [q, M] of byQ) {
    const ch = chunkOf.get(q),
      r = B.src.res[q],
      W = new Uint32Array(r.v),
      vo = B.vo.get(q);
    if (io + r.i.length > IA.length) {
      for (const it of M.values()) it.r.H = null;
      stats.errors.push('no room for chunk ' + q);
      continue;
    }
    let H;
    [H, io] = regroup(IA, io, r, vo, M, ch, ch.first, ch.count);
    for (const it of M.values()) it.host = it.hosts[0];
    for (const [key, map, f0, c0] of [
      ['l', far, ch.lf, ch.lc],
      ['m', far2, ch.mf, ch.mc],
    ]) {
      const c = map?.get(q);
      if (!c || !c0 || o.splitFar === false || io + c.i.length > IA.length) continue;
      [H[key], io] = regroup(IA, io, c, low(f0, c0) - lowOf(c.i), M, ch, f0, c0);
    }
    D.hostChunk(H);
  }
  const t2 = performance.now();
  D.add(items);
  stats.uploadMs = Math.round(performance.now() - t2);
  for (const it of items) {
    it.r = null;
    it.c = null;
  }
  const t3 = performance.now();
  api.update = D.update;
  api.draw = D.draw;
  api.dispose = D.dispose;
  api.unfold = G.unfold;
  api.drawShadow = D.drawShadow;
  api.casts = D.casts;
  api.hostFrame = (f) => D.hostFrame(f.tris);
  stats.ms = Math.round(performance.now() - t0);
  console.log('lod', JSON.stringify(stats));
  return api;
}

const BATCH = 120;
let storedPlan = null,
  relief = null;
export async function lodStored(tex) {
  storedPlan = await stored('lod');
  forget('lod');
  if (storedPlan && tex) relief = reliefOf(await tex);
  return storedPlan;
}

function countTris(W, I, M) {
  let id = -1,
    n = 0,
    hit = false;
  for (let t = 0; t < I.length; t += 3) {
    const c = W[I[t] * 8 + 7] & 0xffff;
    if (c !== id) {
      if (hit) M.set(id, M.get(id) + n);
      id = c;
      n = 0;
      hit = M.has(id);
    }
    n++;
  }
  if (hit) M.set(id, M.get(id) + n);
}
function fastBegin(ctx, B, tex) {
  const S = storedPlan,
    src = B.src;
  if (
    !S ||
    !relief ||
    src.res.length !== S.nres ||
    src.count !== S.count ||
    src.count0 !== S.count0 ||
    B.extra !== S.extra
  )
    return;
  const sun = [...(ctx.engine.sunDirWater ? ctx.engine.sunDirWater() : [0, 1, 0])];
  if (sun.some((v, k) => Math.abs(v - S.sun[k]) > 1e-9)) return;
  try {
    if (cfgKey(B.o, [...tourFor(B.o), ...C.filmViews(cutFilm(ctx), B.o)]) !== S.cfg) return;
    const items = S.cols.map((m) => ({ g: { id: m.id, q: m.q, n: m.tris } }));
    const want = new Map();
    for (const it of items) {
      const r = src.res[it.g.q];
      if (!r || !r.i.length) return;
      if (!want.has(it.g.q)) want.set(it.g.q, new Map());
      want.get(it.g.q).set(it.g.id, 0);
    }
    for (const [q, M] of want) {
      const r = src.res[q];
      countTris(new Uint32Array(r.v), r.i, M);
    }
    for (const it of items) if (want.get(it.g.q).get(it.g.id) !== it.g.n) return;
    extract(B, items);
    const o = B.o,
      opts = o.gen || {};
    const cols = S.cols.map((m, k) => {
      const it = items[k],
        id = m.id,
        s = id * STRIDE,
        giant = id >= src.giantsN && id < src.count0;
      const { key, cost, hasPlan, ...rest } = m;
      const c = {
        ...rest,
        v: it.v,
        i: it.i,
        nv: it.v.byteLength >> 5,
        area: it.area,
        axis: [m.rec[4], m.rec[5], m.rec[6]],
        site: src.DG.slice(s, s + STRIDE),
        plan: src.X && !giant && id < src.count1 ? src.X.slice(id * XW, id * XW + XW) : null,
        sun,
        opts,
      };
      return colKey(c) === key && !!c.plan === hasPlan ? c : null;
    });
    if (cols.some((c) => !c)) return;
    B.sun = sun;
    const F = (B.fast = { S, cols, t0: performance.now() });
    F.out = new Array(cols.length).fill(null);
    F.jobs = new Array(cols.length);
    const pack = {};
    for (const k of [
      'morph',
      'backK',
      'reducer',
      'tree',
      'treeMin',
      'splitMin',
      'clusterTris',
      'lift',
      'floor',
      'back',
      'keep',
      'span',
      'reachK',
      'errK',
      'keepTail',
      'noLevels',
      'layout',
      'ease',
      'lastBand',
      'stagger',
      'bridge',
      'split',
      'tau',
    ])
      pack[k] = o[k];
    pack.clod = o.clod;
    if (o.fade) pack.morph = false;
    const env = { sun, opts, relief, grain: BODY.grain, bake: o.bake || {}, deepen: o.deepen };
    relief = null;
    const pool = getPool();
    F.launch = (ids, cost = S.cols[ids[0]].cost) => {
      const j = pool
        .run(WORK, { pack, cols: ids.map((i) => cols[i]) }, [], undefined, +cost || 1, env, false, cols[ids[0]].kind)
        .then(
          (r) => {
            ids.forEach((i, k) => {
              if (F.jobs && F.jobs[i] === j) F.out[i] = r ? r[k] : null;
            });
          },
          (e) => {
            ids.forEach((i) => {
              if (F.jobs && F.jobs[i] === j)
                F.out[i] = { id: cols[i].id, gen: 'worker', error: String(e?.message || e) };
            });
          },
        );
      for (const i of ids) F.jobs[i] = j;
    };
    F.start = () => {
      F.start = null;
      const bins = new Map(),
        out = [];
      for (const i of cols.map((_, i) => i).sort((a, b) => S.cols[b].cost - S.cols[a].cost || a - b)) {
        const k = cols[i].kind;
        let b = bins.get(k);
        if (!b) bins.set(k, (b = { ids: [], w: 0, top: S.cols[i].cost }));
        b.ids.push(i);
        b.w += S.cols[i].cost;
        if (b.w >= BATCH) {
          out.push(b);
          bins.delete(k);
        }
      }
      out.push(...bins.values());
      for (const b of out.sort((a, c) => c.top - a.top)) F.launch(b.ids, b.w);
    };
    queueMicrotask(() => F.start?.());
    let need = 0;
    for (const q of want.keys()) need += src.res[q].i.length;
    F.need = need;
    F.qs = new Set(want.keys());
  } catch {
    B.fast = null;
  }
}

function fastBuild(ctx, B, { recs, mat, P, chunks, vbuf, ibuf, far, far2 }) {
  const F = B.fast,
    S = F.S,
    o = B.o,
    engine = ctx.engine,
    d = ctx.device || engine.device,
    cols = F.cols;
  F.start?.();
  cols.forEach((c, i) => {
    const rec = recs.slice(c.id * 32, c.id * 32 + 32),
      look = recs.extra ? recs.extra.slice(c.id * 8, c.id * 8 + 8) : new Float32Array(8);
    if (recKey({ rec, look }) !== recKey(c)) {
      cols[i] = { ...c, rec, look, axis: [rec[4], rec[5], rec[6]] };
      F.launch([i]);
    }
  });
  const pipes = makePipes(engine, d, P, o, recs.canopy, B.groups.get(mat.bg));
  pipes?.catch(() => {});
  const views = [...tourFor(o), ...C.filmViews(cutFilm(ctx), o)];
  const stats = {
    ...S.stats,
    built: 0,
    replaced: 0,
    source: 0,
    units0: 0,
    clustered: 0,
    stored: [],
    how: {},
    cpuMs: 0,
    finMs: 0,
    redMs: 0,
    planMs: 0,
    pt: {},
    mb: 0,
    errors: [],
    byForm: {},
    byGen: {},
    byCam: {},
    camera: { from: 'cut', early: null },
  };
  stats.storedPlan = true;
  const api = {
    on: true,
    tau: o.tau,
    full: !!o.full,
    view: o.view || 'lit',
    hide: false,
    near: false,
    hold: null,
    failed: null,
    stats,
    items: [],
    path: pathOf(views),
    config: o,
  };
  globalThis.lod = api;
  let gone = false;
  api.draw = api.update = api.knobs = noop;
  api.late = async () => {};
  api.dispose = () => {
    gone = true;
  };
  const chunkOf = new Map(chunks.map((c) => [c.q, c]));
  const pre = cols.map((c) => ({ c, ch: chunkOf.get(c.q) }));
  const byQ = new Map();
  for (const it of pre)
    if (it.ch) {
      if (!byQ.has(it.c.q)) byQ.set(it.c.q, new Map());
      byQ.get(it.c.q).set(it.c.id, it);
    }
  const IA = B.IA;
  let io = B.io;
  const low = (first, count) => {
    let m = 0xffffffff;
    for (let e = first; e < first + count; e++) if (IA[e] < m) m = IA[e];
    return m;
  };
  const lowOf = (I) => {
    let m = 0xffffffff;
    for (let e = 0; e < I.length; e++) if (I[e] < m) m = I[e];
    return m;
  };
  const hosts = [];
  for (const [q, M] of byQ) {
    const ch = chunkOf.get(q),
      r = B.src.res[q],
      vo = B.vo.get(q);
    if (io + r.i.length > IA.length) {
      for (const it of M.values()) it.none = true;
      stats.errors.push('no room for chunk ' + q);
      continue;
    }
    let H;
    [H, io] = regroup(IA, io, r, vo, M, ch, ch.first, ch.count);
    for (const it of M.values()) it.host = it.hosts[0];
    for (const [key, map, f0, c0] of [
      ['l', far, ch.lf, ch.lc],
      ['m', far2, ch.mf, ch.mc],
    ]) {
      const c = map?.get(q);
      if (!c || !c0 || o.splitFar === false || io + c.i.length > IA.length) continue;
      [H[key], io] = regroup(IA, io, c, low(f0, c0) - lowOf(c.i), M, ch, f0, c0);
    }
    hosts.push(H);
  }
  release(B);
  api.built = (f) => {
    if (F.over) f();
    else F.built = f;
  };
  api.pending = (async () => {
    try {
      await Promise.all(F.jobs);
      F.over = true;
      F.built?.();
      if (gone) return null;
      stats.wallMs = stats.buildMs = Math.round(performance.now() - F.t0);
      const built = tally(stats, cols, F.out, chunkOf);
      const at = new Map(cols.map((c, i) => [c, pre[i]]));
      const items = [],
        lost = new Set(cols.map((c) => c.id));
      for (const it of built) {
        const p = at.get(it.c);
        if (p.none) continue;
        it.hosts = p.hosts;
        it.host = p.host;
        items.push(it);
        lost.delete(it.c.id);
      }
      if (S.broken.length) stats.broken = S.broken;
      stats.fit = S.fit;
      stats.built = stats.clustered = items.length;
      stats.source = items.reduce((t, it) => t + it.r.tris, 0);
      stats.replaced = items.reduce((t, it) => t + (it.c.tris || 0), 0);
      const G = await pipes;
      await G.ready;
      if (gone) return null;
      stats.folded = G.folded;
      stats.pipes = Object.keys(G.pipes).filter((k) => G.pipes[k] && k !== 'fade');
      hookSet(mat, G);
      const D = createDrawer(engine, d, G, mat, o, api, { vbuf, ibuf, frame: {} });
      B.D = D;
      for (const H of hosts) D.hostChunk(H);
      if (lost.size) api.dropped = lost;
      const t2 = performance.now();
      D.add(items);
      stats.uploadMs = Math.round(performance.now() - t2);
      for (const it of items) {
        it.r = null;
        it.c = null;
      }
      for (const p of pre) p.c = null;
      pre.length = 0;
      items.length = 0;
      at.clear();
      byQ.clear();
      F.launch = null;
      F.built = null;
      cols.length = 0;
      F.out = F.jobs = F.cols = null;
      storedPlan = null;
      api.update = D.update;
      api.draw = D.draw;
      api.dispose = D.dispose;
      api.unfold = G.unfold;
      api.drawShadow = D.drawShadow;
      api.casts = D.casts;
      api.hostFrame = (f) => D.hostFrame(f.tris);
      stats.ms = Math.round(performance.now() - F.t0);
      console.log('lod', JSON.stringify(stats));
      return api;
    } catch (e) {
      console.error('lod: left out,', e?.stack || e);
      for (const ch of chunks) ch.lod = null;
      try {
        B.D?.dispose();
      } catch {}
      api.draw = api.update = api.knobs = api.dispose = noop;
      api.casts = null;
      globalThis.lod = {
        on: false,
        failed: String(e?.message || e),
        stats: { errors: [String(e?.stack || e)] },
        items: [],
        knobs: noop,
        update: noop,
        draw: noop,
        dispose: noop,
      };
      return null;
    } finally {
      B.D = null;
      B.IA = null;
    }
  })();
  return api;
}
