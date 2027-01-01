import * as W from '../layout.js';
import { Flora, openEnv, withGrad } from '../gen/plants-flora.js';
import { SPECIES, costOf } from '../gen/plants-cat.js';
import { catalog, prepare } from '../gen/plants-grow.js';
import { CFG, DRESS2 } from '../gen/plants-config.js';
import * as D0 from '../gen/plants-dress.js';
import { worldEnv } from '../gen/plants-world.js';
import { crownAO } from '../gen/plants-occl.js';
import { flutterFill } from '../gen/plants-motion.js';

const CLASS = {
  kentia: 1,
  areca: 2,
  fanpalm: 3,
  banana: 4,
  strelitzia: 5,
  monstera: 6,
  philodendron: 6,
  alocasia: 6,
  colocasia: 7,
  fern: 8,
  treefern: 9,
  maiden: 10,
  nest: 11,
  fig: 12,
  ficus2: 12,
  lyrata: 12,
  pothos: 13,
  creeper: 13,
  hanging: 13,
  calathea: 14,
  shrub: 15,
  lantana: 15,
  marginal: 16,
  begonia: 21,
  impatiens: 21,
  bromeliad: 18,
  orchid: 19,
  staghorn: 8,
  airfern: 8,
  canna: 4,
  clivia: 16,
  cover: 21,
};
let world = null,
  CAT = null,
  fin = null;

export async function nursery({ env: extra = {}, id = 'cast' } = {}) {
  if (!world) {
    await prepare();
    world = worldEnv({ sites: [] });
    CAT = catalog().C;
    fin = CFG.fin ? (DRESS2?.finisher || D0.finisher)(world, CFG.fin) : null;
  }
  let y0 = 0,
    I0 = 0.6;
  const env = withGrad(
    openEnv({ ground: () => y0, env: { sun: W.SUN_DIR || [0.6, 0.7, -0.3], light: () => I0, ...extra } }),
  );
  const oc = CFG.occl || {};
  const post = (m, v0, mat, B) => {
    if (mat !== 'leaf' || B.def.legacy) return;
    const sp = B.S.species,
      d = m.d,
      cls = B.def.cls2 ?? CLASS[sp] ?? 0,
      n = (B.S.seed >>> 0) % 32;
    flutterFill(d, v0, m.n);
    crownAO(d, v0, m.n, B.p, (oc.k ?? 1) * 0.5, oc.lo ?? 0.66);
    for (let i = v0; i < m.n; i++) {
      const o = i * 20;
      if (d[o + 18] >= 1) continue;
      if (d[o + 16] === 3 && d[o + 19] <= 0.16 && Math.abs(d[o + 17] - 0.4) < 1e-3) d[o + 16] = 6;
      d[o + 18] = 32 * cls + n + Math.min(0.998, Math.max(0, d[o + 18]));
    }
    if (fin) fin(sp, SPECIES[sp].group)(d, v0, m.n, true, B.S);
  };
  const F = new Flora('cast-' + id, env, { rigAll: true, blades: null, post });
  return {
    env,
    species: Object.keys(CAT),
    F,
    flora: F,
    grow(S) {
      const sp = SPECIES[S.species],
        q = S.q ?? 0.9,
        h = S.h ?? (sp.h[0] + sp.h[1]) / 2;
      y0 = S.y ?? 0;
      I0 = S.I ?? sp.niche.I;
      F.curClass = CLASS[S.species] ?? 0;
      F.curSp = S.species;
      return F.grow(CAT, {
        y: y0,
        seed: 1,
        moist: sp.niche.moist,
        I: I0,
        care: CFG.cond?.care?.[sp.group] ?? 0.5,
        hero: true,
        near: 1,
        cap: costOf(S.species, h, q),
        ...S,
        h,
        q,
        r: S.r ?? CAT[S.species].r(h),
      });
    },
    done() {
      const seen = new Map(),
        plants = [],
        parts = [];
      let n = 0;
      for (const p of F.done()) {
        if (!p.rig) continue;
        let off = seen.get(p.rig.flat);
        if (off === undefined) {
          seen.set(p.rig.flat, (off = n));
          plants.push(...p.rig.plants);
          n += p.rig.flat.length;
        }
        const { skin, ...geometry } = p.geometry;
        for (let i = 0; i < skin.length; i += 2) skin[i] += off;
        parts.push({ name: p.name, mat: p.mat, geometry, skin, doubleSided: true });
      }
      return { rig: { plants }, parts, keys: [], anchors: F.anchors.slice() };
    },
  };
}
