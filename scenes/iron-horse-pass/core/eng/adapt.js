//
//
//
import * as CFG from './adapt-config.js';
import { heightFrom, gridInner, sampleGrid, clamp, smooth, mix } from '../util.js';
import { canopyMaps } from './adapt-canopy.js';

const DEF = {
  terrain: 1, //
  grids: 1, //
  turf: 0, //
  rebase: 1, //
  own: 1, //
  forest: 1, //
  adopt: 1, //
  follow: 1, //
  plants: 1, //
};

const state = new WeakMap();
let lastCtx = null;
function st(ctx) {
  const host = ctx.engine || ctx;
  let S = state.get(host);
  if (!S) {
    S = { report: {} };
    state.set(host, S);
    try {
      (ctx.engine?.ctx || ctx).adapted = S.report;
    } catch {}
  }
  return S;
}
export function opt(ctx, k) {
  const q = ctx.query?.get?.('adapt.' + k);
  if (q != null && q !== '' && Number.isFinite(+q)) return +q;
  return +(CFG.SET?.[k] ?? DEF[k]);
}
const note = (ctx, k, v) => {
  const r = st(ctx).report;
  if (typeof v === 'string') (r[k] ||= []).push(v);
  else r[k] = v;
};
const fn = (f) => typeof f === 'function';
const hash = (x, z, s = 0) => {
  let h = Math.imul((x * 16) | 0, 374761393) ^ Math.imul((z * 16) | 0, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const writable = (o) => {
  if (!Object.isExtensible(o)) return Object.assign(Object.create(Object.getPrototypeOf(o)), o);
  return o;
};

//
const srgb = (v) => Math.round(255 * Math.pow(clamp(v, 0, 1), 1 / 2.2));
function sampleGrids(T, L, n = 512) {
  return (L.GRIDS || [{ half: 256 }, { half: 2048 }, { half: 10240 }]).map(({ half }) => {
    const c = (2 * half) / n,
      H = new Float32Array(n * n),
      W = new Float32Array(n * n).fill(-1e9),
      A = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = -half + (i + 0.5) * c,
          z = -half + (j + 0.5) * c,
          k = j * n + i;
        H[k] = T.heightAt(x, z);
        const w = T.waterAt?.(x, z);
        if (w) W[k] = typeof w === 'number' ? w : w.y;
        const cv = T.coverAt?.(x, z) || {},
          r = cv.rock || 0,
          s = cv.snow || 0,
          f = cv.forest || 0;
        const col = [0.16, 0.13, 0.07].map((v, e) =>
          mix(mix(mix(v, [0.07, 0.08, 0.05][e], f), [0.2, 0.19, 0.18][e], r), 0.8, s),
        );
        A[k * 4] = srgb(col[0]);
        A[k * 4 + 1] = srgb(col[1]);
        A[k * 4 + 2] = srgb(col[2]);
        A[k * 4 + 3] = 255;
      }
    return { n, half, heights: H, water: W, albedo: A, adapted: true };
  });
}
//
export function gridsFor(ctx, grids) {
  if (grids?.length) return grids;
  const T = ctx.terrain;
  if (!fn(T?.heightAt)) return grids;
  const S = st(ctx);
  return (S.grids ||= sampleGrids(T, ctx.layout));
}

function fillTerrain(ctx) {
  let T = ctx.terrain;
  if (!T || !opt(ctx, 'terrain')) return;
  T = ctx.terrain = writable(T);
  const L = ctx.layout,
    add = (k, v) => {
      if (T[k] == null) {
        T[k] = v;
        note(ctx, 'terrain', k);
      }
    };
  if (!fn(T.heightAt) && T.grids?.length) add('heightAt', (x, z) => heightFrom(T.grids, x, z));
  if (!fn(T.heightAt)) return;
  const H = (x, z) => T.heightAt(x, z);
  add('normalAt', (x, z) => {
    const e = Math.max(0.75, Math.max(Math.abs(x), Math.abs(z)) / 400),
      a = H(x - e, z) - H(x + e, z),
      b = H(x, z - e) - H(x, z + e),
      l = Math.hypot(a, 2 * e, b);
    return [a / l, (2 * e) / l, b / l];
  });
  add('surfaceAt', H);
  if (T.waterAt == null) {
    const g = T.grids?.[0];
    if (g?.water)
      add('waterAt', (x, z) => {
        const m = Math.max(Math.abs(x), Math.abs(z)),
          q = T.grids.find((o) => m < gridInner(o)) || g;
        if (!q.water) return null;
        const n = q.n,
          i = clamp(((((x + q.half) / q.half) * n) / 2) | 0, 0, n - 1),
          j = clamp(((((z + q.half) / q.half) * n) / 2) | 0, 0, n - 1),
          y = q.water[j * n + i],
          h = H(x, z);
        return y > h ? { y, depth: y - h } : null;
      });
    else if (L.riverGuideX)
      add('waterAt', (x, z) => {
        if (z < L.RIVER_Z[0] || z > L.RIVER_Z[1] || Math.abs(x - L.riverGuideX(z)) > L.riverGuideHalfWidth(z) + 3)
          return null;
        const y = L.riverGuideY(z),
          h = H(x, z);
        return h < y ? { y, depth: y - h } : null;
      });
  } else if (fn(T.waterAt)) {
    //
    const w0 = T.waterAt;
    let num = false;
    for (const p of (L.RIVER || []).filter((_, i, a) => i % Math.max(1, (a.length / 12) | 0) === 0)) {
      const w = w0.call(T, p[0], p[2]);
      if (typeof w === 'number') {
        num = true;
        break;
      }
      if (w) break;
    }
    if (num) {
      T.waterAt = (x, z) => {
        const w = w0.call(T, x, z);
        if (typeof w !== 'number') return w;
        const h = H(x, z);
        return w > h ? { y: w, depth: w - h } : null;
      };
      note(ctx, 'terrain', 'waterAt(object)');
    }
  }
  if (T.coverAt == null) {
    const rail = L.trackPos ? L.trackPos(0)[1] : 0;
    add('coverAt', (x, z) => {
      const n = T.normalAt(x, z),
        y = H(x, z) - rail,
        rock = smooth(0.86, 0.68, n[1]),
        snow = smooth(900, 1300, y) * (1 - rock * 0.7);
      const w = T.waterAt?.(x, z),
        wet = w ? 1 : 0,
        soft = 1 - rock;
      return {
        rock,
        soil: 0.3 * soft,
        grass: 0.7 * soft,
        wet,
        scree: 0,
        snow,
        forest: soft * (1 - smooth(350, 600, y)) * 0.8,
        lush: 0.5,
        sward: 0.5,
      };
    });
  }
  const cv0 = T.coverAt(0, 60) || T.coverAt(50, 50) || {};
  if (T.rockAt == null)
    add('rockAt', (x, z) => {
      const c = T.coverAt(x, z) || {};
      return Math.max(0, (c.rock || 0) - (c.scree || 0));
    });
  if (T.forestAt == null && typeof cv0.forest === 'number') add('forestAt', (x, z) => T.coverAt(x, z)?.forest || 0);
  if (T.screeAt == null && typeof cv0.scree === 'number') add('screeAt', (x, z) => T.coverAt(x, z)?.scree || 0);
  add('boulders', []);
  if (opt(ctx, 'turf') && T.paintsTurf == null) add('paintsTurf', true);
  if (!T.grids?.length && opt(ctx, 'grids')) add('grids', gridsFor(ctx));
  else if (T.grids?.length)
    for (const g of T.grids)
      if (g.heights && !g.albedo) {
        g.albedo = new Uint8Array(g.n * g.n * 4).fill(110);
        note(ctx, 'terrain', 'albedo');
      }
  rebase(ctx, T);
}

//
function rebase(ctx, T) {
  const mode = opt(ctx, 'rebase'),
    G = T.grids;
  if (!mode || !fn(T.baseHeightAt) || !G?.length) return;
  let moved = 0,
    seen = 0;
  for (const [gi, g] of G.entries()) {
    if (!g.baseH || g.baseH === g.heights) continue;
    for (let k = 0; k < g.heights.length; k += 7) {
      const d = g.heights[k] - g.baseH[k];
      seen++;
      if (gi ? Math.abs(d) > 1 : d > 12) moved++;
    }
  }
  //
  let off = 0;
  if (G[0]?.heights)
    for (let i = 0; i < 400; i++) {
      const x = (hash(i, 1) - 0.5) * 3000,
        z = (hash(i, 2) - 0.5) * 3000;
      if (Math.abs(T.heightAt(x, z) - heightFrom(G, x, z)) > 2) off++;
    }
  if (mode < 2 && moved < Math.max(20, seen * 0.002) && off < 8) return;
  note(ctx, 'rebase', { moved, off });
  if (off >= 8) {
    T.baseHeightAt = T.heightAt;
    T.adaptedBase = true;
    return;
  }
  for (const g of G) if (g.baseH) g.baseH = g.heights.slice();
  const snap = G.map((g) => ({ n: g.n, half: g.half, heights: g.baseH || g.heights }));
  T.baseHeightAt = (x, z) => heightFrom(snap, x, z);
}

//
export function ownQueries(ctx, T, base) {
  if (!base || !opt(ctx, 'own')) return base;
  const src = (f) => (fn(f) ? Function.prototype.toString.call(f) : '');
  const o = { ...base };
  if (fn(T.waterAt) && src(T.waterAt) !== src(base.waterAt)) {
    o.waterAt = null;
    note(ctx, 'own', 'waterAt');
  }
  if (T.adaptedBase) {
    o.normalAt = null;
    if (o.waterAt) o.waterAt = null;
  }
  return o;
}
//
export function ownGorge(T, at) {
  if (!opt({ query: lastCtx?.query }, 'own') || !fn(T.gorgeAt)) return false;
  const R = T.gorge?.ranges;
  let diff = 0,
    n = 0;
  const zs = [];
  if (Array.isArray(R)) for (const [a, b] of R) for (let i = 0; i < 12; i++) zs.push(a + ((b - a) * (i + 0.5)) / 12);
  else for (let z = -300; z <= 300; z += 25) zs.push(z);
  for (const z of zs) {
    let a, b;
    try {
      a = T.gorgeAt(z);
    } catch {
      return false;
    }
    try {
      b = at(z);
    } catch {
      b = null;
    }
    if (!a && !b) continue;
    n++;
    if (
      !a ||
      !b ||
      Math.abs((a.x || 0) - (b.x || 0)) > 0.5 ||
      Math.abs((a.half || 0) - (b.half || 0)) > 0.5 ||
      Math.abs((a.y || 0) - (b.y || 0)) > 0.5
    )
      diff++;
  }
  const own = n > 0 && diff > n * 0.2;
  if (own && lastCtx) note(lastCtx, 'ownGorge', diff);
  return own;
}

//
const SPECIES = ['larch', 'fir', 'spruce', 'pine'];
const spOf = (s) => {
  const i = SPECIES.indexOf(s);
  if (i >= 0) return i;
  if (s === 'log' || s === 'snag' || /dead|stump/.test(s || '')) return -1;
  return /larch|gold|aspen|birch/.test(s || '') ? 0 : 1;
};
const crownR = (h, sp) => 0.3 + 0.33 * Math.pow(Math.max(h, 0.1), 0.72) * 1.05;

//
export function fillTrees(trees, T, ctx) {
  if (!Array.isArray(trees) || !opt(ctx || lastCtx || {}, 'forest')) return 0;
  let n = 0,
    id = 0;
  for (const t of trees) if (t.id > id) id = t.id;
  for (const t of trees) {
    if (
      t.radius != null &&
      t.id != null &&
      t.tint &&
      t.hue != null &&
      t.species != null &&
      t.y != null &&
      t.yaw != null
    )
      continue;
    if (!Object.isExtensible(t)) continue;
    n++;
    const q = (k) => hash(t.x, t.z, k);
    if (t.height == null) t.height = t.h ?? 12;
    if (t.y == null) t.y = T?.heightAt ? T.heightAt(t.x, t.z) : 0;
    t.species ??= 'fir';
    t.id ??= ++id;
    t.yaw ??= q(1) * 6.2832;
    t.openYaw ??= t.yaw;
    t.age ??= clamp(0.2 + t.height / 40, 0.1, 1);
    t.hue ??= 0.3 + 0.4 * q(2);
    t.vigor ??= 0.75;
    t.crowd ??= 0.5;
    t.form ??= 'normal';
    t.hero ??= false;
    if (!t.tint) {
      const v = 0.9 + 0.16 * q(3);
      t.tint = [v, v, v];
    }
    t.radius ??= t.species === 'log' ? 0.4 : t.species === 'snag' ? 0.8 : crownR(t.height) * 0.9;
  }
  return n;
}

//
export function adopt(last, trees, ctx) {
  if (!last || last.trees === trees || !Array.isArray(trees)) return;
  if (!opt(ctx || lastCtx || {}, 'adopt')) return;
  const was = new Set(last.trees);
  let hit = 0;
  for (const t of trees) if (was.has(t)) hit++;
  if (!hit && trees.length) {
    const ids = new Map(last.trees.map((t) => [t.id, t]));
    for (const t of trees) {
      const o = ids.get(t.id);
      if (o && o.x === t.x && o.z === t.z) hit++;
    }
  }
  if (trees.length && hit < 0.5 * trees.length) return;
  last.trees = trees;
  if (ctx || lastCtx) note(ctx || lastCtx, 'adopted', trees.length);
}

const keyOf = (t) => Math.round(t.x * 4) * 65536 + Math.round(t.z * 4);
const snap = (trees) => {
  const o = [];
  for (const t of trees)
    if (!t.skip) o.push({ x: t.x, y: t.y, z: t.z, height: t.height, species: t.species, hero: t.hero });
  return o;
};
let before = null,
  mapped = null,
  kept0 = null,
  env = null;
//
export function markGrown(trees) {
  before = snap(trees);
  mapped = null;
  kept0 = null;
}
export function markMapped(trees, api) {
  mapped = { sig: sig(trees), api };
}
//
export function markKept(last) {
  const a = last?.api;
  if (!a) return;
  env = last.E;
  kept0 = { cover: new Set((a.coverTrees || []).map(keyOf)), maps: mapped?.api?.canopyMaps };
}
const sig = (trees) => {
  let h = 0,
    n = 0;
  for (const t of trees) {
    if (Math.abs(t.x) > 900 || Math.abs(t.z) > 900) continue;
    n++;
    h = (h + Math.imul(Math.round(t.x * 2) ^ Math.imul(Math.round(t.z * 2), 7919), 31) + Math.round(t.height)) | 0;
  }
  return n + ':' + h;
};

class Grid {
  constructor(n, half) {
    this.n = n;
    this.half = half;
    this.c = (2 * half) / n;
    this.d = new Float32Array(n * n);
  }
  inside(x, z) {
    return Math.abs(x) < this.half && Math.abs(z) < this.half;
  }
  splat(x, z, r, v) {
    const { n, c, half, d } = this,
      ci = ((x + half) / c) | 0,
      cj = ((z + half) / c) | 0,
      rr = Math.ceil(r / c);
    for (let j = Math.max(0, cj - rr); j <= Math.min(n - 1, cj + rr); j++)
      for (let i = Math.max(0, ci - rr); i <= Math.min(n - 1, ci + rr); i++) {
        const q = (((i - ci) ** 2 + (j - cj) ** 2) * c * c) / (r * r);
        if (q < 1) d[j * n + i] += v * (1 - q);
      }
  }
  at(x, z) {
    return sampleGrid(this, this.d, x, z);
  }
}
function fields(L) {
  const can = new Grid(512, 512),
    lit = new Grid(512, 512),
    w = L.WIND || [0.6, 0, 1.4],
    wl = Math.hypot(w[0], w[2]) || 1,
    wx = w[0] / wl,
    wz = w[2] / wl;
  const mark = (t, sg) => {
    const sp = spOf(t.species);
    if (sp < 0 || t.skip || !can.inside(t.x, t.z)) return;
    const r = crownR(t.height);
    can.splat(t.x, t.z, r * 1.5 + 1, sg * (sp ? 0.9 : 0.55));
    if (sp === 0 && t.height > 5)
      lit.splat(t.x + wx * t.height * 0.15, t.z + wz * t.height * 0.15, r * 1.8 + 2, sg * (t.hero ? 1.6 : 0.6));
  };
  return { can, lit, mark };
}
function lineOf(L) {
  //
  const P = [];
  for (let s = Math.max(L.TRACK_S_MIN ?? -1500, -1500); s <= Math.min(L.TRACK_S_MAX ?? 1500, 1500); s += 8)
    P.push(L.trackPos(s));
  const G = new Grid(256, 800);
  for (let j = 0; j < 256; j++)
    for (let i = 0; i < 256; i++) {
      const x = -800 + (i + 0.5) * G.c,
        z = -800 + (j + 0.5) * G.c;
      let b = 1e9;
      for (let k = 0; k < P.length; k++) {
        const d = (P[k][0] - x) ** 2 + (P[k][2] - z) ** 2;
        if (d < b) b = d;
      }
      G.d[j * 256 + i] = Math.sqrt(b);
    }
  const o = { d: 0 };
  return (x, z) => {
    o.d = G.inside(x, z) ? G.at(x, z) : 100;
    return o;
  };
}
function mapsFor(ctx, trees, under) {
  const list = trees.map((t) => {
    const sp = spOf(t.species);
    return sp < 0 || SPECIES.includes(t.species) ? t : { ...t, species: SPECIES[sp] };
  });
  const E = env?.line ? env : { T: ctx.terrain, L: ctx.layout, line: (st(ctx).line ||= lineOf(ctx.layout)) };
  return canopyMaps(E, list, under || [], (k, d) => ctx.param?.(k, d) ?? d);
}

//
function findHeroes(ctx, trees, heroes) {
  if (!heroes?.length || trees.some((t) => t.hero) || !ctx.layout.trackAt) return;
  for (const H of heroes) {
    const p = ctx.layout.trackAt(H.s, H.lat, 0);
    let best = null,
      bd = 36;
    for (const t of trees) {
      if (t.skip || t.height < 6 || spOf(t.species) < 0) continue;
      const d = (t.x - p[0]) ** 2 + (t.z - p[2]) ** 2;
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    if (best) {
      best.hero = true;
      best.name ??= H.name;
      if (H.sheds) best.sheds = true;
      note(ctx, 'forest', 'hero');
    }
  }
}

async function fillForest(ctx, inst) {
  let F = ctx.forest;
  const was = before,
    map0 = mapped,
    k0 = kept0;
  before = mapped = kept0 = null;
  if (!F || !opt(ctx, 'forest')) return;
  F = ctx.forest = writable(F);
  if (!Array.isArray(F.trees)) {
    F.trees = F.trees ? Array.from(F.trees) : [];
    note(ctx, 'forest', 'trees');
  }
  const n = fillTrees(F.trees, ctx.terrain);
  if (n) note(ctx, 'treeFields', n);
  const L = ctx.layout,
    add = (k, v) => {
      if (F[k] == null) {
        F[k] = v;
        note(ctx, 'forest', k);
      }
    };
  const follow = opt(ctx, 'follow');
  //
  if (follow && F.coverTrees && (was || follow > 1)) {
    const ref = follow > 1 ? F.coverTrees : was,
      now = snap(F.trees);
    const A = new Map(ref.map((t) => [keyOf(t), t])),
      B = new Set(now.map(keyOf));
    let gone = ref.filter((t) => !B.has(keyOf(t))),
      came = now.filter((t) => !A.has(keyOf(t)));
    //
    if (follow < 2 && k0) {
      const C = new Set(F.coverTrees.map(keyOf)),
        cell = (t) => (Math.floor(t.x / 24) + 512) * 1024 + Math.floor(t.z / 24) + 512,
        own = new Set();
      for (const t of F.coverTrees) if (!k0.cover.has(keyOf(t))) own.add(cell(t));
      for (const k of k0.cover)
        if (!C.has(k)) {
          const z = (((k % 65536) + 65536 + 32768) % 65536) - 32768;
          own.add(cell({ x: (k - z) / 65536 / 4, z: z / 4 }));
        }
      if (own.size) {
        const free = (t) => {
          const c = cell(t);
          for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (own.has(c + a * 1024 + b)) return false;
          return true;
        };
        gone = gone.filter(free);
        came = came.filter(free);
        note(ctx, 'followedElsewhere', own.size);
      }
    }
    const lim = Math.max(10, ref.length * 0.01);
    if (follow > 1 || gone.length + came.length > lim) {
      note(ctx, 'followed', { gone: gone.length, came: came.length });
      const G = new Set(gone.map(keyOf));
      const kept = follow > 1 ? [] : F.coverTrees.filter((t) => !G.has(keyOf(t)));
      const list = follow > 1 ? now : kept.concat(came);
      //
      if (Array.isArray(F.coverTrees) && F.coverTrees !== F.trees) {
        F.coverTrees.length = 0;
        for (const t of list) F.coverTrees.push(t);
      } else F.coverTrees = list;
      const D = fields(L);
      for (const t of gone) D.mark(t, -1);
      for (const t of came) D.mark(t, 1);
      const c0 = F.canopyAt || (() => 0),
        l0 = F.litterAt || (() => 0);
      F.canopyAt = (x, z) => {
        const v = c0(x, z);
        if (!D.can.inside(x, z)) return v;
        const d = D.can.at(x, z);
        return d ? 1 - Math.exp(-1.3 * Math.max(0, -Math.log(1 - Math.min(v, 0.999)) / 1.3 + d)) : v;
      };
      F.litterAt = (x, z) => {
        const v = l0(x, z);
        return D.lit.inside(x, z) ? clamp(v + D.lit.at(x, z), 0, 1) : v;
      };
    }
  }
  if (follow && F.canopyMaps && map0 && (!k0 || F.canopyMaps === k0.maps) && map0.sig !== sig(F.trees)) {
    F.canopyMaps = mapsFor(ctx, F.trees, F.canopyUnder);
    const M = F.canopyMaps;
    F.canopyLightAt = (x, z) => M.at(x, z);
    note(ctx, 'forest', 'canopyMaps(rebuilt)');
  }
  //
  const stub = !F.litterAt && !F.moistAt && !F.coverTrees && !F.stats;
  if (stub && F.trees.length) {
    if (n) findHeroes(ctx, F.trees, (await import('../../world/geo/site.js').catch(() => null))?.HERO_TREES);
    const D = fields(L);
    for (const t of F.trees) D.mark(t, 1);
    F.canopyAt = (x, z) =>
      D.can.inside(x, z) ? 1 - Math.exp(-1.3 * D.can.at(x, z)) : (ctx.terrain?.forestAt?.(x, z) || 0) * 0.6;
    F.litterAt = (x, z) => (D.lit.inside(x, z) ? clamp(D.lit.at(x, z), 0, 1) : 0);
    note(ctx, 'forest', 'canopyAt');
    note(ctx, 'forest', 'litterAt');
    if (!F.stumps) {
      const line = (st(ctx).line ||= lineOf(L)),
        S = [];
      for (const t of F.trees) {
        if (t.skip || t.height < 9 || Math.abs(t.x) > 300 || Math.abs(t.z) > 300) continue;
        const q = hash(t.x, t.z, 7);
        if (q > 0.14) continue;
        const a = hash(t.x, t.z, 8) * 6.283,
          x = t.x + Math.cos(a) * 6,
          z = t.z + Math.sin(a) * 6;
        if (line(x, z).d < 6) continue;
        S.push({
          x,
          y: ctx.terrain.heightAt(x, z),
          z,
          r: 0.08 + t.height * 0.012,
          char: 0,
          tall: 0.3 + 0.6 * hash(x, z, 9),
        });
      }
      add('stumps', S);
    }
    if (!F.canopyMaps && (ctx.param?.('canopy', 1) ?? 1)) {
      const M = mapsFor(ctx, F.trees, F.canopyUnder);
      add('canopyMaps', M);
      add('canopyLightAt', (x, z) => M.at(x, z));
    }
    if (opt(ctx, 'plants') && !ctx.baking && !F.trees.some((t) => t.plant != null)) {
      plants(ctx, F.trees);
      note(ctx, 'forest', 'plants');
    }
  }
}
function plants(ctx, trees) {
  const L = ctx.layout,
    f0 = (L.trainFrontS?.(0) ?? -130) - 60,
    f1 = (L.trainFrontS?.(L.DURATION || 35) ?? 100) + 30,
    line = (st(ctx).line ||= lineOf(L));
  const near = trees
    .filter((t) => !t.skip && spOf(t.species) >= 0 && t.height > 5 && (t.hero || line(t.x, t.z).d < 40))
    .map((t) => {
      const [s, l] = L.trackProject(t.x, t.z);
      return { t, s, d: Math.abs(l) };
    })
    .filter((o) => o.t.hero || (o.s > f0 && o.s < f1 && o.d < 40))
    .sort((a, b) => !!b.t.hero - !!a.t.hero || a.d - b.d)
    .slice(0, 160);
  ctx.contributePhysics?.((desc) => {
    if (desc.plants && !Array.isArray(desc.plants)) return;
    desc.plants ||= [];
    const claimed = new Set();
    for (const { t } of near) {
      const spec = { kind: 'tree', position: [t.x, t.y, t.z], height: t.height, radius: t.radius };
      if (t.hero) {
        const i = desc.plants.findIndex(
          (p, j) => p.kind === 'tree' && !claimed.has(j) && Math.hypot(p.position[0] - t.x, p.position[2] - t.z) < 15,
        );
        Object.assign(spec, { shed: t.sheds ? 10 : 0, shedKind: 'needle', shedByTrain: true });
        if (i >= 0) {
          desc.plants[i] = { ...desc.plants[i], ...spec };
          t.plant = i;
          claimed.add(i);
          continue;
        }
      } else if (spOf(t.species) === 0 && t.height > 12) Object.assign(spec, { shed: 0.6, shedKind: 'needle' });
      t.plant = desc.plants.push(spec) - 1;
      claimed.add(t.plant);
    }
    for (const p of desc.plants)
      if (p.kind === 'tree' && !near.some((o) => desc.plants[o.t.plant] === p) && p.shedByTrain) p.shed = 0;
  });
}

//
export async function afterPart(ctx, name, inst) {
  try {
    lastCtx = ctx;
    if (name === 'terrain') {
      env = null;
      fillTerrain(ctx);
    } else if (name === 'forest' || (ctx.forest && !st(ctx).seen)) {
      if (ctx.forest) {
        st(ctx).seen = true;
        await fillForest(ctx, inst);
      }
    }
  } catch (e) {
    console.warn('adapt:', e?.stack || e);
  }
}

export function __bgState(v) {
  if (!v) return { before, mapped, kept0, env };
  ({ before, mapped, kept0, env } = v);
}
