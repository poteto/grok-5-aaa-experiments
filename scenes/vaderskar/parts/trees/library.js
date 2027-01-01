import * as pine from './gen/pine.js';
import * as spruce from './gen/spruce.js';
import { makeSpecies } from './gen/broadleaf-base.js';
import { layer, MORE_SPECIES, moreGen } from './gens.js';
import * as barkBase from './mat/bark-base.js';
import { shapeTiles, splitModule, bakeTuft, NV, TS, SH } from './tufts.js';
import { compileTree, TSTRIDE } from './model.js';
import { LEAF, TWIG, sat, hash } from './gen/util.js';
import { CRISP, CARVE } from './carve.js';

export const SPECIES = ['pine', 'spruce', 'birch', 'rowan', 'alder', ...MORE_SPECIES];
export const BSTRIDE = 12;
const SPRIGS = 96,
  BUNDLES = 64;

export const TUNE = {
  pine: { cover: [0.7, 0.88], wood: 0.06, ext: 0.92, swing: 0.022, swingUp: 0.5, wind: { limbHz: 1.1 } },
  spruce: { cover: [0.8, 0.95], wood: 0.05, swing: 0.02, swingUp: 0.5, wind: { limbHz: 0.9 } },
  birch: {
    cover: [0.72, 0.92],
    gain: [1.1, 1.05, 1.4],
    wood: 0.05,
    ext: 0.8,
    thin: 0.85,
    swing: 0.065,
    swingUp: 0.2,
    wind: { limbHz: 0.47 },
  },
  rowan: {
    swing: 0.045,
    swingUp: 0.3,
    wind: { limbHz: 0.7 },
    cover: [0.78, 0.93],
    gain: [1.3, 1.25, 1.35],
    wood: 0.05,
    ext: 0.8,
    under: 0.25,
    optics: { Rback: [0.14, 0.173, 0.098] },
  },
  alder: {
    swing: 0.04,
    swingUp: 0.3,
    wind: { limbHz: 0.65 },
    cover: [0.82, 0.95],
    gain: [1.12, 1.08, 1.3],
    wood: 0.04,
    ext: 0.9,
  },
};

export async function loadGen(sp, extra = {}) {
  const G = await loadRaw(sp, extra);
  const g = extra.own === false ? G : layer(G);
  if (g.tune && !TUNE[sp]) TUNE[sp] = g.tune;
  return g;
}
async function loadRaw(sp, extra = {}) {
  if (extra[sp]) {
    try {
      return await import(extra[sp]);
    } catch (e) {
      console.warn('gen fallback', sp, e.message);
    }
  }
  if (moreGen(sp)) return moreGen(sp);
  if (sp === 'pine') return pine;
  if (sp === 'spruce') return spruce;
  return makeSpecies(sp);
}
export async function loadBark(extra = {}) {
  if (extra.bark) {
    try {
      return await import(extra.bark);
    } catch (e) {
      console.warn('bark fallback', e.message);
    }
  }
  return barkBase;
}

const b8 = (v) => (sat(v) * 255 + 0.5) | 0;
const p4 = (a, b, c, d) => (b8(a) | (b8(b) << 8) | (b8(c) << 16) | (b8(d) << 24)) >>> 0;

export function buildSpecies(G, sun, opt = {}) {
  const t0 = performance.now();
  const kit = G.buildKit(opt.seed || 1);
  const tiles = shapeTiles(kit);
  const needle = kit.shapes[0].kind === 'needle';
  const tufts = [],
    mods = [];
  let nb = 0;
  const bundles = needle && CRISP && G.species === 'pine';
  for (const m of kit.modules) {
    const s = splitModule(kit, m, needle ? 0.36 : 0.34, opt.maxSplit || 4);
    s.src = m;
    mods.push(s);
    for (const t of s.tufts) {
      t.id = tufts.length;
      t.mod = m;
      tufts.push(t);
      nb += t.idx.length + t.twigs.length;
      t.cap = m.loose ? 160 : SPRIGS;
      if (!needle) nb += Math.min(t.idx.length, t.cap);
      else if (bundles) nb += BUNDLES;
    }
  }
  const per = NV * TS * TS * 4;
  const A = new Uint8Array(tufts.length * per),
    Bm = new Uint8Array(tufts.length * per);
  const fa = new Float32Array(per),
    fb = new Float32Array(per);
  const blades = new Float32Array(nb * BSTRIDE),
    bu = new Uint32Array(blades.buffer);
  let bi = 0;
  const kindOf = (s) => (s.kind === 'needle' ? 1 : s.kind === 'fruit' ? 2 : 0);
  for (const t of tufts) {
    fa.fill(0);
    fb.fill(0);
    bakeTuft(kit, t.mod, tiles, t, fa, fb, 2);
    t.fat = 1;
    if (!needle && t.cover < 0.2 && !t.mod.loose) {
      t.fat = Math.min(1.45, Math.sqrt(0.2 / Math.max(t.cover, 0.02)));
      fa.fill(0);
      fb.fill(0);
      bakeTuft(kit, t.mod, tiles, t, fa, fb, 2, t.fat);
      t.area *= t.fat * t.fat;
    }
    for (let i = 0; i < per; i++) {
      A[t.id * per + i] = b8(fa[i]);
      Bm[t.id * per + i] = b8(fb[i]);
    }
    t.first = bi;
    const L = t.mod.leaves,
      T = t.mod.twigs,
      nl = t.idx.length,
      nt = t.twigs.length;
    let li = 0,
      ti = 0;
    const openAt = (x, y, z) => sat(0.15 + (0.95 * Math.hypot(x, y, z)) / Math.max(t.r, 0.03));
    const ext4 = (fold, curl, open, fill) => p4(fold * 0.5 + 0.5, curl * 0.5 + 0.5, open, fill);
    for (let k = 0; k < nl + nt; k++) {
      const o = bi * BSTRIDE;
      bi++;
      if (ti < nt && (li >= nl || ti * nl < li * nt)) {
        const q = t.twigs[ti++] * TWIG;
        blades[o] = T[q] - t.c[0];
        blades[o + 1] = T[q + 1] - t.c[1];
        blades[o + 2] = T[q + 2] - t.c[2];
        blades[o + 3] = T[q + 3] + T[q + 7];
        blades[o + 4] = T[q + 4] - T[q];
        blades[o + 5] = T[q + 5] - T[q + 1];
        blades[o + 6] = T[q + 6] - T[q + 2];
        bu[o + 7] = p4(0.5, 0.5, 1, 0.5);
        bu[o + 8] = 3;
        blades[o + 9] = hash(k, t.id);
        bu[o + 10] = ext4(0, 0, 0.6, 1);
        continue;
      }
      const q = t.idx[li++] * LEAF,
        si = L[q + 10] | 0,
        sh = kit.shapes[si] || kit.shapes[0];
      blades[o] = L[q] - t.c[0];
      blades[o + 1] = L[q + 1] - t.c[1];
      blades[o + 2] = L[q + 2] - t.c[2];
      blades[o + 3] = L[q + 9] * t.fat;
      blades[o + 4] = L[q + 3] * t.fat;
      blades[o + 5] = L[q + 4] * t.fat;
      blades[o + 6] = L[q + 5] * t.fat;
      bu[o + 7] = p4(L[q + 6] * 0.5 + 0.5, L[q + 7] * 0.5 + 0.5, L[q + 8] * 0.5 + 0.5, L[q + 11]);
      bu[o + 8] = kindOf(sh) | (si << 4);
      blades[o + 9] = hash(k, t.id);
      bu[o + 10] = ext4(
        sh.fold || 0,
        sh.curl || 0,
        openAt(blades[o] + blades[o + 4] / 2, blades[o + 1] + blades[o + 5] / 2, blades[o + 2] + blades[o + 6] / 2),
        sh.fill ?? 0.7,
      );
    }
    t.n = bi - t.first;
    t.cfirst = bi;
    t.cn = 0;
    if (!needle) {
      const src = [];
      for (let k = t.first; k < bi; k++) if ((bu[k * BSTRIDE + 8] & 15) !== 3) src.push(k);
      const n = Math.min(src.length, t.cap),
        g = Math.min(1.35, Math.pow(src.length / Math.max(1, n), 0.4));
      for (let k = 0; k < n; k++) {
        const s = src[k] * BSTRIDE,
          o = bi * BSTRIDE;
        bi++;
        bu.copyWithin(o, s, s + BSTRIDE);
        for (let c = 3; c < 7; c++) blades[o + c] *= g;
      }
      t.cn = n;
    } else if (bundles) {
      const src = [];
      let area = 0;
      for (let k = t.first; k < bi; k++)
        if ((bu[k * BSTRIDE + 8] & 15) === 1) {
          const s = k * BSTRIDE;
          src.push(s);
          area += Math.hypot(blades[s + 4], blades[s + 5], blades[s + 6]) * blades[s + 3] * 0.85;
        }
      const n = Math.min(BUNDLES, src.length),
        each = (Math.min(area, t.sil * 1.8) / Math.max(1, n)) * 2.2;
      for (let k = 0; k < n; k++) {
        const s = src[k],
          o = bi * BSTRIDE;
        bi++;
        bu.copyWithin(o, s, s + BSTRIDE);
        const l = Math.hypot(blades[s + 4], blades[s + 5], blades[s + 6]) || 1e-3,
          L2 = Math.max(l * 1.2, Math.sqrt(each / 0.6));
        for (let c = 0; c < 3; c++) {
          blades[o + 4 + c] = (blades[s + 4 + c] / l) * L2;
          blades[o + c] = blades[s + c] + blades[s + 4 + c] / 2 - blades[o + 4 + c] / 2;
        }
        blades[o + 3] = Math.min(L2 * 0.8, each / L2);
        bu[o + 8] = 4;
      }
      t.cn = n;
    }
  }
  const t1 = performance.now();
  let vars = G.variants;
  if (opt.maxVar && vars.length > opt.maxVar)
    vars = vars.filter((_, i) => i % Math.ceil(vars.length / opt.maxVar) === 0 || opt.keep?.(vars[i]));
  if (opt.only) vars = vars.filter((v) => opt.only.includes(v.id));
  const tune = { ...(TUNE[G.species] || { cover: [0.75, 0.92] }), ...((opt.tune || {})[G.species] || {}) };
  const models = vars.map((v, i) => {
    const vi = Math.max(0, G.variants.indexOf(v));
    const tree = G.growTree(kit, v, (opt.seed || 1) + vi * 17);
    tree.species ||= G.species;
    const hero = v.hero || v.open || String(v.id).startsWith('hero') || (G.species === 'birch' && v.id === 'twin'),
      cv =
        CRISP && !hero && !v.dead && v.carve !== 0
          ? { ...(CARVE[G.species] || CARVE.alder), ...(v.carve || {}) }
          : null;
    const m = compileTree(kit, mods, tree, sun, {
      carve: cv,
      seed: v.seedOf ?? vi,
      maxTufts: opt.maxTufts || v.maxTufts || (v.hero ? 3200 : 2400),
      ext: v.ext ?? opt.ext ?? tune.ext,
      cover: v.cover || (v.hero ? [0.7, 0.97] : tune.cover),
    });
    const segs = m.wood.segs,
      sd = new Float32Array(segs.length * TSTRIDE),
      su = new Uint32Array(sd.buffer);
    segs.forEach((s, k) => {
      const o = k * TSTRIDE;
      sd.set(s.a, o);
      sd.set(s.b, o + 4);
      const T4 = s.L[0];
      su[o + 8] = p4(T4[0], T4[1], T4[2], T4[3]);
      su[o + 9] = p4(s.hm, s.dead, s.thin || 0, s.L[1]);
      su[o + 11] = 0xffffffff;
    });
    m.segs = sd;
    m.nseg = segs.length;
    delete m.wood.segs;
    m.v = { ...v };
    delete m.v.p;
    if (needle && !v.fine) m.elems = 0;
    else {
      const u = new Uint32Array(m.data.buffer);
      let s = 0;
      for (let k = 0; k < m.count; k++) s += tufts[u[k * TSTRIDE + 11]].cn;
      m.elems = s / Math.max(1, m.count);
    }
    return m;
  });
  const shape = new Uint8Array(tiles.length * SH * SH * 4);
  tiles.forEach((t, i) => {
    for (let k = 0; k < t.length; k++) shape[i * t.length + k] = b8(t[k]);
  });
  const fruit = kit.shapes.find((s) => s.kind === 'fruit');
  const g3 = (c, g) => (!c || g === undefined ? c : c.map((x, i) => x * (Array.isArray(g) ? g[i] : g)));
  const O = { ...kit.optics, ...(tune.optics || {}) };
  O.R ||= [0.08, 0.1, 0.04];
  O.T ||= O.R.map((v, i) => v * (needle ? 0.4 : 0.7) * (i === 2 ? 0.2 : 1));
  const optics = {
    ...O,
    R: g3(O.R, tune.gain),
    Rback: g3(O.Rback || O.R, tune.gain),
    young: g3(O.young || O.R, tune.gain),
    T: g3(O.T, tune.trans),
  };
  return {
    species: G.species,
    needle,
    optics,
    twigColor: kit.twigColor || [0.1, 0.07, 0.05],
    wind: kit.wind || {},
    fruit: fruit?.color || [0.3, 0.05, 0.02],
    bark: kit.bark,
    tune: G.tune ? { ...G.tune, ...((opt.tune || {})[G.species] || {}) } : (opt.tune || {})[G.species],
    tufts: tufts.map((t) => ({
      R: t.R,
      first: t.first,
      n: t.n,
      cfirst: t.cfirst,
      cn: t.cn,
      cover: t.cover,
      sil: t.sil,
      tone: t.tone,
    })),
    A,
    B: Bm,
    blades,
    shape,
    nshape: tiles.length,
    models,
    ms: [t1 - t0, performance.now() - t1],
  };
}

export const barkNames = (BK) => BK.BARKS || barkBase.BARKS;
function barkMap(BK) {
  const map = {};
  for (const s of [...SPECIES, 'dead']) map[s] = BK.barkFor(s);
  return map;
}

export function buildBarkTile(BK, size, i) {
  const name = barkNames(BK)[i];
  return { tile: { name, ...BK.barkTile(name, size) }, map: i === 0 ? barkMap(BK) : null };
}
export function buildBark(BK, size = 512) {
  const names = BK.BARKS || barkBase.BARKS;
  const tiles = names.map((n) => ({ name: n, ...BK.barkTile(n, size) }));
  return { tiles, map: barkMap(BK), size };
}
