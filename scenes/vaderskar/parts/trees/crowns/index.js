import { rng } from '../gen/util.js';
import { CATALOG } from '../catalog.js';
import { KITS, aspenShapes, willowShapes } from './shoots.js';
import { growCrown, seedOf } from './grow.js';
import { HABIT, FORMS, EXTRA_FORMS } from './forms.js';
import { openVariants, growOpen } from './openpine.js';

const SP_SEED = { birch: 11, aspen: 23, alder: 37, rowan: 41, willow: 53, pine: 67 };

function variantsOf(sp) {
  const out = [];
  const all = [...CATALOG, ...(EXTRA_FORMS || []).filter((e) => !CATALOG.some((c) => c.id === e.id))];
  for (const c of all) {
    if (c.species !== sp) continue;
    for (const id of [c.id, c.id + '-2', c.id + '-3']) {
      const F = FORMS[id];
      if (!F) continue;
      const { p, seed, ...rest } = F;
      out.push({
        id,
        height: c.height,
        radius: c.radius,
        age: 0.6,
        exposure: 0.3,
        crowd: 0.5,
        cover: [0, 1],
        ...rest,
        crown: 1,
      });
    }
  }
  if (sp === 'pine') out.push(...openVariants());
  return out;
}

function addKit(kit, sp, seed) {
  const mods = KITS[sp](rng((seed | 0) * 7919 + SP_SEED[sp]), kit.shapes),
    kinds = {};
  for (const m of mods) {
    (kinds[m.kind] ||= []).push(kit.modules.length);
    kit.modules.push(m);
  }
  return { kinds };
}

function grow(kit, K, sp, v) {
  const F = FORMS[v.id],
    P = { ...HABIT[sp], ...(F.p || {}) };
  const T = growCrown(kit, K, v, P, seedOf(v.id) + (F.seed || 1) * 101);
  T.variant = v.id;
  return T;
}

export function extend(G) {
  const sp = G.species;
  if (!KITS[sp] || G.crowns) return G;
  const mine = variantsOf(sp);
  if (!mine.length) return G;
  const base = new WeakMap();
  return {
    ...G,
    species: sp,
    crowns: 1,
    variants: [...G.variants, ...mine],
    buildKit(seed = 1) {
      const orig = G.buildKit(seed);
      const kit = { ...orig, shapes: orig.shapes.slice(), modules: orig.modules.slice() };
      base.set(kit, { orig, K: addKit(kit, sp, seed) });
      return kit;
    },
    growTree(kit, v, seed) {
      const e = base.get(kit);
      if (v && v.open) return growOpen(kit, e.K, v);
      if (v && v.crown && FORMS[v.id]) return grow(kit, e.K, sp, v);
      return G.growTree(e ? e.orig : kit, v, seed);
    },
  };
}

function species(sp, shapes, o) {
  const kits = new WeakMap(),
    variants = variantsOf(sp);
  return {
    species: sp,
    crowns: 1,
    variants,
    tune: o.tune,
    buildKit(seed = 1) {
      const kit = {
        species: sp,
        shapes: shapes(),
        modules: [],
        optics: o.optics,
        twigColor: o.twigColor,
        wind: o.wind,
        bark: o.bark,
      };
      kits.set(kit, addKit(kit, sp, seed));
      return kit;
    },
    growTree(kit, v) {
      return grow(
        kit,
        kits.get(kit),
        sp,
        typeof v === 'string'
          ? variants.find((q) => q.id === v)
          : typeof v === 'number'
            ? variants[v % variants.length]
            : v,
      );
    },
  };
}

export const MORE = {
  aspen: species('aspen', aspenShapes, {
    optics: {
      R: [0.078, 0.112, 0.042],
      T: [0.078, 0.12, 0.004],
      Rback: [0.12, 0.155, 0.08],
      rough: 0.6,
      young: [0.125, 0.165, 0.045],
    },
    twigColor: [0.11, 0.09, 0.07],
    wind: { trunkHz: 0.6, limbHz: 0.8, flutterHz: 4.5, flutter: 1.0, stiff: 0.45 },
    bark: { low: 'alder', high: 'rowan', split: 0.25, blend: 0.12 },
    tune: {
      cover: [0.72, 0.92],
      gain: [1.15, 1.1, 1.3],
      wood: 0.05,
      ext: 0.85,
      under: 0.12,
      swing: 0.05,
      swingUp: 0.3,
      wind: { limbHz: 0.6 },
    },
  }),
  willow: species('willow', willowShapes, {
    optics: {
      R: [0.08, 0.108, 0.046],
      T: [0.066, 0.1, 0.004],
      Rback: [0.13, 0.155, 0.095],
      rough: 0.72,
      young: [0.12, 0.155, 0.05],
    },
    twigColor: [0.12, 0.085, 0.06],
    wind: { trunkHz: 0.9, limbHz: 1.4, flutterHz: 6, flutter: 0.7, stiff: 0.4 },
    bark: { low: 'alder', high: 'rowan', split: 0.3, blend: 0.2 },
    tune: {
      cover: [0.78, 0.94],
      gain: [1.15, 1.1, 1.25],
      wood: 0.05,
      ext: 0.85,
      under: 0.12,
      swing: 0.045,
      swingUp: 0.3,
      wind: { limbHz: 0.75 },
    },
  }),
};
