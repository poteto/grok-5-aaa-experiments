import { survey } from '../../anim/survey.js';
import { encode, classOf } from '../../focus/foliage/skin/occl-shade.js';
import { KINDS, kindName, complete, bakeXf, hashStr, clamp } from './util.js';
import { KITS } from './kits.js';
import { RECIPES, growRecipe } from './grow.js';
import { finishLate, remember } from './finish.js';
import { kitsOf } from './foliage.js';

export const KIT_SLOTS = Object.keys(KITS);

const BUDGET = {
  fern: 9000,
  maidenhair: 6000,
  treefern: 60000,
  palm: 16000,
  broadleaf: 9000,
  shrub: 8000,
  flower: 20000,
  climber: 25000,
  hanging: 6000,
  lily: 45000,
  cover: 3000,
  tree: 200000,
};
const FALLBACK = {
  wallfern: ['wallfern', 'rockfern', 'fern'],
  rockfern: ['rockfern', 'wallfern'],
  shrub: ['shrub', 'broadleaf'],
  broadleaf: ['broadleaf', 'shrub'],
  maidenhair: ['maidenhair', 'fern'],
  hanging: ['hanging', 'climber'],
  climber: ['climber', 'hanging'],
  tree: ['tree', 'treefern'],
  tallpalm: ['tallpalm', 'palm'],
  talltreefern: ['talltreefern', 'treefern'],
  bigfern: ['bigfern', 'fern:hero', 'fern'],
  fanpalm: ['tallpalm', 'palm'],
  bamboo: ['shrub'],
};
const NAMES = {
  'palm:tall': 'tallpalm',
  tallpalms: 'tallpalm',
  'tall-palm': 'tallpalm',
  'treefern:tall': 'talltreefern',
  talltreeferns: 'talltreefern',
  'fern:big': 'bigfern',
  'fern:large': 'bigfern',
  bigferns: 'bigfern',
  largefern: 'bigfern',
  'fern:wall': 'wallfern',
  wallferns: 'wallfern',
  crevice: 'wallfern',
};
export const stockName = (w) => NAMES[w] || w;

const JOIN = { fern: 'fern', maidenhair: 'maidenhair' };
const TALLER = {
  palm: ['tallpalm', 3.2],
  kentia: ['tallpalm', 3.2],
  areca: ['tallpalm', 3.0],
  treefern: ['talltreefern', 3.9],
  fern: ['bigfern', 1.05],
};
const GROWN_KIND = {
  kentia: 'palm',
  areca: 'palm',
  fanpalm: 'palm',
  treefern: 'treefern',
  fern: 'fern',
  maiden: 'maidenhair',
};

function merit(p) {
  const s = p.s,
    b = BUDGET[s.kind] || 10000,
    lean = Math.hypot(s.lean[0], s.lean[1]) / Math.max(0.1, s.radius);
  let q = 1 - 0.8 * Math.min(1, lean);
  q *= s.tris > b ? Math.pow(b / s.tris, 0.8) : 0.6 + 0.4 * Math.min(1, s.tris / (b * 0.3));
  if (s.small) q *= 0.3;
  if (s.pot) q *= 0.5;
  if (s.host) q *= 0.2;
  if (p.event) q *= 0.7;
  if (s.species === 'nest' || s.species === 'marginal') q *= 0.5;
  if (s.kind === 'fern' && s.nInst && !s.stamped && s.nInst < 6) q *= 0.4;
  return q;
}
const shapeKey = (s) =>
  s.stamped && s.groups.length === 1 && s.groups[0].inst.length ? 'i' + s.groups[0].inst[0].pi : 'p' + s.id;

export function harvest(G, per = 8) {
  const pools = new Map(),
    add = (k, p) => {
      let L = pools.get(k);
      if (!L) pools.set(k, (L = []));
      L.push(p);
    };
  for (const p of G.orig) {
    const s = p.s;
    if (s.litter || s.stump || s.rough || s.wall || s.tris < 60) continue;
    if (p.added && G.orig.length > 200) continue;
    if (s.patch && s.nSpray < 14) continue;
    if ((!s.host && !s.small && !s.patch) || s.kind === 'cover' || s.kind === 'hanging' || s.kind === 'climber')
      add(s.kind, p);
    if (s.species && s.species !== s.kind) add(s.species, p);
    if (s.taxon) add(s.taxon, p);
    if (s.regrown) add(s.kind + ':hero', p);
  }
  const out = new Map();
  for (let [k, L] of pools) {
    if (G.planned && (k === 'hanging' || k === 'trail')) {
      const W = L.filter((p) => p.s.tris > 1200);
      if (W.length) L = W;
    }
    const n0 = k === 'fern' || k === 'maiden' || k === 'maidenhair' ? Math.max(per, 10) : per;
    const seen = new Set(),
      C = L.map((p) => [merit(p), p])
        .sort((a, b) => b[0] - a[0])
        .filter(([, p]) => {
          const q = shapeKey(p.s);
          if (seen.has(q)) return false;
          seen.add(q);
          return true;
        })
        .slice(0, n0 * 4)
        .map((e) => e[1]);
    C.sort((a, b) => a.s.height - b.s.height);
    const pick = [];
    const n = Math.min(n0, C.length);
    for (let i = 0; i < n; i++) {
      const a = Math.floor((i * C.length) / n),
        b = Math.max(a + 1, Math.floor(((i + 1) * C.length) / n));
      let best = C[a];
      for (let j = a + 1; j < b; j++) if (merit(C[j]) > merit(best)) best = C[j];
      pick.push(best);
    }
    out.set(
      k,
      pick.map((p, i) => ({
        id: `${k}#${i}`,
        kind: p.kind,
        species: p.species,
        height: p.s.height,
        radius: p.s.radius,
        tris: p.s.tris,
        from: p,
        s: p.s,
      })),
    );
  }
  return out;
}

const grownCache = new Map();

function grownSet(G, name) {
  const M = (G._grown ||= new Map());
  let L = M.get(name);
  if (L) return L;
  L = (RECIPES[name] || []).map((R, i) => {
    const [sp, o] = R,
      key = `${name}#${i}`,
      kind = GROWN_KIND[sp];
    const e = {
      id: key,
      kind,
      species: sp,
      taxon: o.taxon,
      grown: true,
      from: null,
      _h: o.h * (sp === 'areca' ? 0.95 : 1),
      _r: o.r ?? o.h * 0.8,
      _t: o.lace ? 52000 : o.cap,
      _s: undefined,
    };
    how.set(e, [G, key, R, kind]);
    Object.defineProperties(e, LAZY);
    return e;
  });
  M.set(name, L);
  return L;
}

const how = new WeakMap();
const LAZY = {
  s: {
    get() {
      if (this._s === undefined) {
        this._s = growStock(...how.get(this));
      }
      return this._s;
    },
    enumerable: true,
  },
  height: {
    get() {
      return this._s ? this._s.height : this._h;
    },
    enumerable: true,
  },
  radius: {
    get() {
      return this._s ? this._s.radius : this._r;
    },
    enumerable: true,
  },
  tris: {
    get() {
      return this._s ? this._s.tris : this._t;
    },
    enumerable: true,
  },
};
function growStock(G, key, R, kind) {
  const t = performance.now();
  try {
    let parts = grownCache.get(key);
    if (!parts) grownCache.set(key, (parts = growRecipe(R)));
    const [sp, o] = R,
      s = kitSource(G, { id: sp, kind, slot: 'grown', own: true }, parts, 'grown:' + key, 1);
    if (s) {
      s.src = 'grown';
      s.taxon = o.taxon;
      s.grown = true;
      if (o.wall) s.wall = true;
      if (kind === 'palm' || kind === 'treefern') {
        s.recipe = R;
        for (const k of s.kit) k.part.gen = 'canopy';
      }
    }
    G.stats.growMs = Math.round((G.stats.growMs || 0) + performance.now() - t);
    G.stats.grown = (G.stats.grown || 0) + 1;
    return s;
  } catch (e) {
    console.warn(`plant: could not grow ${key}: ${e.message || e}`);
    return null;
  }
}

export function growInPlace(G, s, at, k, free, roof, seed = 0) {
  if (!s.recipe || (G.stats.fitted || 0) >= (G.o.maxFitted ?? 24)) return null;
  const [sp, o] = s.recipe,
    t = performance.now(),
    want = s.height * k;
  const key = `${s.id}@${at.map((v) => v.toFixed(2)).join(',')}@${k.toFixed(2)}@${seed}`;
  try {
    let parts = grownCache.get(key);
    if (!parts) {
      const q = {
        ...o,
        h: o.h * k,
        r: o.r * k,
        seed: o.seed + seed,
        cap: Math.round(o.cap * clamp(k, 0.7, 1.2)),
        free: (x, y, z) => free(x + at[0], y + at[1], z + at[2]),
        roof: (x, z) => roof(x + at[0], z + at[2]) - at[1],
      };
      parts = growRecipe([sp, q]);
      if (grownCache.size < 400) grownCache.set(key, parts);
    }
    const n = kitSource(G, { id: sp, kind: s.kind, slot: 'grown', own: true }, parts, key, 1);
    if (n) n.fit = clamp(want / n.height, 0.85, 1.15);
    G.stats.growMs = Math.round((G.stats.growMs || 0) + performance.now() - t);
    G.stats.fitted = (G.stats.fitted || 0) + 1;
    if (!n || n.tris < s.tris * 0.25) return null;
    n.src = 'grown';
    n.taxon = s.taxon;
    n.grown = true;
    for (const c of n.kit) c.part.gen = 'canopy';
    return n;
  } catch (e) {
    console.warn(`plant: could not fit ${key}: ${e.message || e}`);
    return null;
  }
}

export function stockFor(G, what, h) {
  G.stock ||= harvest(G, G.o.stockPer || 8);
  if (typeof what !== 'string') return [];
  const grow = G.o.grow !== false;
  const m = /^(.+)#(\d+)$/.exec(what);
  if (m) {
    const L = stockFor(G, m[1]);
    return L.length ? [L[+m[2] % L.length]] : [];
  }
  if (/[-+][\d.]+$/.test(what) && G.get(what)) {
    const p = G.get(what);
    return [
      {
        id: what,
        kind: p.kind,
        species: p.species,
        height: p.s.height,
        radius: p.s.radius,
        tris: p.s.tris,
        from: p,
        s: p.s,
      },
    ];
  }
  const w = stockName(what);
  const pool = (k) => {
    const ck = k;
    G._pools ||= new Map();
    if (G._pools.has(ck)) return G._pools.get(ck);
    let L = G.stock.get(k) || [];
    if (grow) {
      if (JOIN[k]) L = L.concat(grownSet(G, JOIN[k]));
      else if (RECIPES[k]) L = grownSet(G, k);
      else if (k === 'maiden') L = L.concat(grownSet(G, 'maidenhair'));
    }
    G._pools.set(ck, L);
    return L;
  };
  const T = grow && h ? TALLER[w] || (w === 'palms' ? TALLER.palm : null) : null;
  if (T && h >= T[1]) {
    const L = pool(T[0]).filter((e) => (w === 'kentia' || w === 'areca' ? e.species === w : true));
    if (L.length) return L;
  }
  for (const k of [w, ...(FALLBACK[w] || []), kindName(w), ...(FALLBACK[kindName(w)] || [])]) {
    const L = pool(k);
    if (L?.length) return L;
  }
  return [];
}
export const GROWN = Object.keys(RECIPES);

const registered = new Map();
export function registerKit(name, mod) {
  registered.set(name, mod);
}

export function isKitId(G, what) {
  if (typeof what !== 'string') return false;
  for (const [slot, m] of kitsOf(G.engine))
    if (
      m.SPECIES.some(
        (s) =>
          s && (s.id === what || `${slot}/${s.id}` === what || (m.alias || []).some((a) => `${a}/${s.id}` === what)),
      )
    )
      return true;
  if (KINDS.includes(kindName(what)) || RECIPES[stockName(what)]) return false;
  for (const [slot, m] of [
    ...Object.entries(KITS),
    ...kitsOf(G.engine),
    ...registered,
    ...Object.entries(G.o.kits || {}),
  ]) {
    const k = asKit(m);
    if (k?.SPECIES.some((s) => s && (s.id === what || `${slot}/${s.id}` === what))) {
      G.stock ||= harvest(G, G.o.stockPer || 8);
      return !G.stock.has(what);
    }
  }
  return false;
}
const asKit = (m) => {
  const k = m && (m.SPECIES ? m : m.default);
  return k && Array.isArray(k.SPECIES) && typeof k.grow === 'function' ? k : null;
};

export async function loadKits(o = {}) {
  const src = new Map(Object.entries(KITS));
  for (const [n, s] of o.engine?.fol7?.list || []) if (s?.kit && !src.has(n)) src.set(n, s.kit);
  for (const [n, m] of kitsOf(o.engine)) src.set(n, m);
  for (const [n, m] of registered) src.set(n, m);
  for (const [n, m] of Object.entries(o.kits || {})) src.set(n, m);
  if (o.slots) for (const n of [...src.keys()]) if (!o.slots.includes(n)) src.delete(n);
  const K = { kits: [], species: [], cache: new Map(), ms: 0, installed: new Map() };
  for (const [slot, m] of src) {
    const mod = asKit(m);
    if (!mod) {
      console.warn(`plant: kit ${slot} lacks SPECIES or grow`);
      continue;
    }
    K.kits.push({ slot, mod });
    for (const sp of mod.SPECIES)
      if (sp && sp.id != null)
        K.species.push({ ...sp, slot, mod, kit: true, key: `${slot}/${sp.id}`, alias: mod.alias });
  }
  return K;
}
const span = (s) =>
  Array.isArray(s.heights) && s.heights.length
    ? [Math.min(...s.heights), Math.max(...s.heights)]
    : s.height
      ? [s.height * 0.7, s.height * 1.4]
      : [0, 1e9];
export function kitFor(K, what, o = {}) {
  if (!K?.species.length || typeof what !== 'string') return [];
  let L = K.species;
  const slot = typeof o.kit === 'string' && o.kit !== 'auto' && o.kit !== 'only' ? o.kit : o.slot;
  if (slot) L = L.filter((s) => s.slot === slot || s.alias?.includes(slot));
  const exact = L.filter((s) => s.id === what || s.key === what || s.alias?.some((a) => `${a}/${s.id}` === what));
  if (exact.length) return exact;
  const w = stockName(what);
  if (L.some((s) => s.hero)) {
    const plain = L.filter((s) => !s.hero);
    if (plain.some((s) => s.kind === what || s.kind === w || kindName(s.kind) === kindName(w))) L = plain;
  }
  let same = L.filter((s) => s.kind === what || s.kind === w);
  const fits = (s) => {
    const [a, b] = span(s);
    return o.height >= a * 0.8 && o.height <= b * 1.25;
  };
  if (o.height && same.length && !same.some(fits)) {
    const kin = L.filter((s) => kindName(s.kind) === kindName(w) && s.kind !== 'wallfern' && fits(s));
    if (kin.length) return kin;
  }
  if (!same.length) {
    same = L.filter((s) => kindName(s.kind) === kindName(w) && !(s.kind === 'wallfern' && w !== 'wallfern'));
    const tall = w === 'tallpalm' || w === 'talltreefern' ? 4 : w === 'bigfern' ? 1 : 0;
    if (tall) same = same.filter((s) => span(s)[1] >= tall);
    else if (!o.height) {
      const mid = same.filter((s) => s.kind !== 'tallpalm');
      if (mid.length) same = mid;
    }
  }
  if (o.height && same.length > 1) {
    const fit = same.filter((s) => {
      const [a, b] = span(s);
      return o.height >= a * 0.8 && o.height <= b * 1.25;
    });
    if (fit.length) same = fit;
  }
  return same;
}

const installed = new WeakMap();
export async function installKit(engine, mod, ctx) {
  if (typeof mod.install !== 'function' || !engine) return true;
  if (
    !engine.device &&
    !ctx?.device &&
    globalThis.process?.versions?.node &&
    !ctx?.installHeadless &&
    engine.hrInstall !== true
  )
    return true;
  let M = installed.get(engine);
  if (!M) installed.set(engine, (M = new Map()));
  if (!M.has(mod))
    M.set(
      mod,
      Promise.resolve()
        .then(async () => {
          const hid = !engine.folSwap && engine.hrPlantSwap;
          if (hid) engine.folSwap = hid;
          try {
            await mod.install(engine, {
              ...(ctx || {}),
              engine,
              renderer: ctx?.renderer || engine.renderer,
              device: ctx?.device || engine.device,
              fol: engine.fol7?.k,
              mats: ctx?.mats || engine.mats,
              M: ctx?.mats || engine.mats,
            });
          } finally {
            remember(engine);
            if (hid) engine.folSwap = null;
          }
        })
        .then(
          () => true,
          (e) => {
            console.warn('plant: kit install failed: ' + (e.message || e));
            return false;
          },
        ),
    );
  return M.get(mod);
}

export async function growKit(G, sp, { seed = 1, lod = 1, height, more } = {}) {
  const K = G.kits,
    nv = Math.max(1, Math.min(sp.variants || 4, G.o.kitVariants || 6)),
    v = (hashStr(seed) % nv) + 1;
  let h = height;
  if (h && Array.isArray(sp.heights) && sp.heights.length) {
    if (sp.heights.length > 2) h = sp.heights.reduce((a, b) => (Math.abs(b - h) < Math.abs(a - h) ? b : a));
    else h = clamp(h, sp.heights[0], sp.heights[sp.heights.length - 1]);
  }
  if (h && sp.height && !(sp.heights?.length > 2)) {
    h = sp.height * Math.pow(1.25, Math.round(Math.log(h / sp.height) / Math.log(1.25)));
    if (sp.heights?.length === 2) h = clamp(h, Math.min(...sp.heights), Math.max(...sp.heights));
  }
  const key = `${sp.key}|${v}|${lod}|${h ? h.toFixed(2) : ''}${more ? '|' + JSON.stringify(more) : ''}`;
  if (!K.cache.has(key))
    K.cache.set(
      key,
      (async () => {
        const t = performance.now();
        try {
          if (!(await installKit(G.engine, sp.mod, G.o.ctx))) return null;
          let parts = await sp.mod.grow(sp.id, { ...(more || {}), seed: v, lod, height: h || sp.height });
          parts = [].concat(parts?.parts || parts || []).filter(Boolean);
          const mats = G.engine?.mats;
          if (mats && Object.keys(mats).length) {
            const miss = parts.find((p) => p.geometry && !p.material && p.mat && !mats[p.mat]);
            if (miss) throw new Error(`material '${miss.mat}' is not registered`);
          }
          const s = kitSource(G, sp, parts, key, v);
          if (s && G.late && G.engine && G.o.finishKits !== false) await finishSource(G, s);
          K.ms += performance.now() - t;
          return s;
        } catch (e) {
          G.warn(`kit ${sp.key} failed: ${e.message || e}`);
          return null;
        }
      })(),
    );
  return K.cache.get(key);
}

async function finishSource(G, s) {
  const src = s.kit.map((k, i) => ({ ...k.part, name: 'hrkit-' + i, geometry: { ...k.geometry }, hrKitI: i }));
  const out = await finishLate(src, G.o.ctx?.engine ? G.o.ctx : { engine: G.engine });
  if (out === src || (out.length === src.length && out.every((q, i) => q === src[i]))) return;
  const next = [];
  for (const q of out) {
    const k = s.kit[q?.hrKitI];
    if (!k) {
      if (q?.geometry?.position)
        next.push({ part: { ...q }, geometry: complete(q.geometry), wood: false, fam: 'kit', placed: null });
      continue;
    }
    const part = { ...q };
    delete part.name;
    delete part.geometry;
    delete part.hrKitI;
    if (part.perf === undefined) delete part.perf;
    if (part.mat !== k.part.mat && part.gen === 'understory') part.gen = 'extra';
    next.push({ ...k, part, geometry: complete(q.geometry) });
  }
  if (next.length) s.kit = next;
}

function surveyed(meshes, mod) {
  const w = mod?.WIND ?? mod?.wind;
  if (typeof w === 'string') return /survey|final|coded|baked/i.test(w);
  if (w === true) return true;
  if (w === false) return false;
  let cls = -1,
    lo = 1,
    hi = 0,
    mx = 0,
    n = 0;
  for (const { g } of meshes) {
    const W = g.wind,
      st = Math.max(4, ((W.length / 4000) | 0) * 4);
    for (let i = 0; i < W.length; i += st) {
      if (W[i] <= 0 && W[i + 2] <= 0) continue;
      const c = W[i + 3] * 16,
        k = Math.floor(c),
        f = c - k;
      if (cls < 0) cls = k;
      else if (k !== cls) return false;
      if (f < 0.035 || f > 0.965) return false;
      lo = Math.min(lo, f);
      hi = Math.max(hi, f);
      mx = Math.max(mx, W[i]);
      n++;
    }
  }
  return n > 8 && hi - lo > 0.4 && mx <= 0.8;
}

export function kitSource(G, sp, parts, key, v = 1) {
  const meshes = [],
    extraSprays = [];
  for (const p of parts) {
    if (p.records?.kind === 'sprays') {
      extraSprays.push({ rec: p.records, extra: true });
      continue;
    }
    if (!p.geometry?.position) continue;
    let g = complete(p.geometry);
    g = { ...g, wind: g.wind.slice() };
    if (p.instances) {
      const I = p.instances instanceof Float32Array ? p.instances : Float32Array.from(p.instances);
      for (let i = 0; i < I.length; i += 16) {
        const c = { ...g, position: g.position.slice(), normal: g.normal.slice(), wind: g.wind.slice() };
        meshes.push({ p, g: bakeXf(c, Array.from(I.subarray(i, i + 12))) });
      }
      continue;
    }
    meshes.push({ p, g });
  }
  if (!meshes.length && !extraSprays.length) return null;
  const mod = sp.mod;
  let placed = typeof mod?.placed === 'function' && G.o.placed !== false ? mod.placed : null;
  const done = !sp.own && (sp.wind === 'surveyed' || surveyed(meshes, mod));
  const tmp = meshes.map((m) => ({ mat: m.p.mat === 'bark' || m.p.mat === 'blade' ? m.p.mat : 'leaf', geometry: m.g }));
  if (!sp.own && !done)
    for (const t of tmp) {
      const W = t.geometry.wind;
      for (let i = 0; i < W.length; i += 4) if (W[i] > 0 || W[i + 2] > 0) W[i + 1] = 0.5 + v * 0.01;
    }
  if (G.late && !done) survey(tmp);
  const resp = G.late && !G.engine?.hrPlantPlain ? G.engine?.occl?.resp?.get('leaf') : null;
  let enc = null;
  if (resp?.wrap)
    enc = resp.hrEnc ||= resp.R.cls.map((c) =>
      Float32Array.from({ length: 1025 }, (_, i) => encode(c.toU(c.log(i / 1024)))),
    );
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9],
    pts = [];
  let tris = 0,
    total = 0;
  for (const m of meshes) total += m.g.position.length / 3;
  const st = Math.max(1, Math.floor(total / 140));
  const kit = meshes.map(({ p, g }) => {
    const P = g.position,
      mat = p.mat || 'leaf';
    for (let i = 0, n = P.length / 3; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        const c = P[i * 3 + k];
        if (c < lo[k]) lo[k] = c;
        if (c > hi[k]) hi[k] = c;
      }
      if (i % st === 0) pts.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    }
    tris += g.index.length / 3;
    const part = sp.own ? {} : { ...p };
    for (const f of [
      'name',
      'geometry',
      'instances',
      'perf',
      'anchors',
      'hosts',
      'records',
      'rig',
      'previewGeometry',
      'bkWas',
      'atWas',
      'hrPlant',
    ])
      delete part[f];
    Object.assign(part, {
      mat,
      gen: mat === 'bark' ? 'canopy' : mat === 'leaf' && !p.material ? 'understory' : 'extra',
      doubleSided: p.doubleSided ?? mat !== 'bark',
    });
    if (!sp.own && !G.late) {
      part.gen = 'extra';
      part.keep = true;
    }
    if (G.late && remember(G.engine)?.bot?.own?.has?.(mat)) part.botTag = 1;
    if (enc && mat === 'leaf' && !p.material && !p.occlCoded) {
      const C = (g.color = g.color.slice());
      for (let i = 0, n = C.length >> 2; i < n; i++)
        C[i * 4 + 3] = enc[classOf(g.extra, i)][(clamp(C[i * 4 + 3]) * 1024 + 0.5) | 0];
      part.occlCoded = 1;
    } else if (p.occlCoded) part.occlCoded = 1;
    return { part, geometry: g, wood: mat === 'bark', fam: 'kit', placed };
  });
  if (placed && G.o.placed !== true) {
    let only = probed.get(placed);
    if (only === undefined) probed.set(placed, (only = kit.every((k) => phaseOnly(placed, k))));
    if (only) for (const k of kit) k.placed = null;
  }
  for (const S of extraSprays) {
    const A = S.rec.leaves,
      n = A.length / 16,
      q = Math.max(1, Math.floor(n / 100));
    tris += n * 2;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        const c = A[i * 16 + k];
        if (c < lo[k]) lo[k] = c;
        if (c > hi[k]) hi[k] = c;
      }
      if (i % q === 0) pts.push(A[i * 16], A[i * 16 + 1], A[i * 16 + 2]);
    }
  }
  const d = [];
  for (let i = 0; i < pts.length; i += 3) d.push(Math.hypot(pts[i], pts[i + 2]));
  d.sort((a, b) => a - b);
  const kind = KINDS.includes(kindName(sp.kind)) ? kindName(sp.kind) : 'shrub';
  let wall = false;
  if (!sp.own && sp.kind === 'wallfern' && pts.length) {
    let cx = 0,
      cz = 0;
    for (let i = 0; i < pts.length; i += 3) {
      cx += pts[i];
      cz += pts[i + 2];
    }
    cx /= pts.length / 3;
    cz /= pts.length / 3;
    const ext = Math.max(hi[0] - lo[0], hi[2] - lo[2]) * 0.5,
      off = Math.hypot(cx, cz),
      dir = sp.out || sp.facing || mod?.out;
    if (dir || off > ext * 0.3) {
      const a = dir ? Math.atan2(dir[dir.length - 1], dir[0]) : Math.atan2(cz, cx),
        c = Math.cos(a),
        s = Math.sin(a),
        m = [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0];
      for (const k of kit) {
        k.geometry = bakeXf(
          { ...k.geometry, position: k.geometry.position.slice(), normal: k.geometry.normal.slice() },
          m,
        );
      }
      for (let i = 0; i < pts.length; i += 3) {
        const x = pts[i],
          z = pts[i + 2];
        pts[i] = c * x + s * z;
        pts[i + 2] = -s * x + c * z;
      }
      wall = true;
    }
  }
  return {
    id: key,
    name: key,
    kind,
    species: String(sp.id),
    src: 'kit:' + (sp.slot || ''),
    root: [0, 0, 0],
    lo,
    hi,
    pts: Float32Array.from(pts),
    groups: [],
    guests: [],
    kit,
    extraSprays,
    wall,
    height: Math.max(0.02, kind === 'hanging' ? hi[1] - lo[1] : hi[1]),
    radius: Math.max(0.03, d[Math.floor(d.length * 0.92)] || sp.radius || 0.2),
    tris,
    lean: [0, 0],
  };
}

const probed = new WeakMap();
function phaseOnly(placed, k) {
  try {
    for (const at of [
      [1.3, 0.4, -2.1],
      [-3.7, 1.1, 5.2],
    ]) {
      const m = [0.8, 0, 0.6, at[0], 0, 1, 0, at[1], -0.6, 0, 0.8, at[2]],
        g = {};
      for (const c in k.geometry) g[c] = ArrayBuffer.isView(k.geometry[c]) ? k.geometry[c].slice() : k.geometry[c];
      bakeXf(g, m);
      const ref = {};
      for (const c in g) ref[c] = ArrayBuffer.isView(g[c]) ? g[c].slice() : g[c];
      const q = { ...k.part, name: 'probe', geometry: g },
        r = placed(q, { at, yaw: 0.64, scale: 1, matrix: m }) || q;
      for (const f in r) if (f !== 'geometry' && f !== 'name' && r[f] !== k.part[f]) return false;
      const o = r.geometry || g;
      for (const c in ref) {
        const A = ref[c],
          B = o[c];
        if (!ArrayBuffer.isView(A)) continue;
        if (!B || B.length !== A.length) return false;
        for (let i = 0; i < A.length; i++) if (A[i] !== B[i] && !(c === 'wind' && (i & 3) === 1)) return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}
