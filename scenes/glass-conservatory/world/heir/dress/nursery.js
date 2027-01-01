import { Mesh } from '../../gen/kit.js';
import { Flora, openEnv } from '../../gen/plants-flora.js';
import { SPECIES, costOf } from '../../gen/plants-cat.js';
import { crownAO } from '../../gen/plants-occl.js';
import { flutterFill } from '../../gen/plants-motion.js';
import * as D0 from '../../gen/plants-dress.js';
import { CFG, DRESS2 } from '../../gen/plants-config.js';
import { catalog, prepare } from '../../gen/plants-grow.js';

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
function tagV(d, o, cls, id) {
  if (d[o + 18] >= 1) return;
  const e = d[o + 16];
  if (e === 3 && d[o + 19] <= 0.16 && Math.abs(d[o + 17] - 0.4) < 1e-3) d[o + 16] = 6;
  d[o + 18] = 32 * cls + id + Math.min(0.998, Math.max(0, d[o + 18]));
}

let NURSERY = null;
export async function nursery() {
  if (NURSERY) return NURSERY;
  await prepare();
  const { C } = catalog(),
    env = openEnv(),
    oc = CFG.occl || {};
  const mk = CFG.ownFin ? D0.finisher : DRESS2?.finisher || D0.finisher,
    fin = CFG.fin ? mk(env, CFG.fin) : null;
  const post = (m, v0, mat, B) => {
    if (B.def.legacy) return;
    const sp = SPECIES[B.S.species] ? B.S.species : B.F.curSp;
    if (mat === 'bark') for (let i = v0; i < m.n; i++) m.d[i * 20 + 11] *= oc.bark ?? 0.92;
    if (mat !== 'leaf') return;
    flutterFill(m.d, v0, m.n);
    crownAO(m.d, v0, m.n, B.p, oc.k ?? 1, oc.lo ?? 0.66);
    const cls = CLASS[B.S.species] ?? B.F.curClass ?? 0,
      id = (B.S.seed >>> 0) % 32;
    for (let i = v0; i < m.n; i++) tagV(m.d, i * 20, cls, id);
    if (fin && sp) fin(sp, SPECIES[sp].group)(m.d, v0, m.n, false, B.S);
  };
  NURSERY = {
    C,
    grow(species, h, seed, o = {}) {
      const sp = SPECIES[species];
      if (!C[species]) return null;
      const q = o.q ?? 0.45,
        r = o.r ?? C[species].r(h);
      const E = o.drop ? openEnv({ ground: (x, z) => (Math.hypot(x, z) < (o.rim ?? 0.1) ? 0 : -o.drop) }) : env;
      const T = new Flora('bank', E, { sites: [], lean: true, chunk: () => 'k', post });
      T.curClass = C[species].cls2 ?? CLASS[species] ?? 0;
      T.curSp = species;
      T.fin = fin;
      T.guard = true;
      const set = T.protos.set.bind(T.protos);
      T.protos.set = (k, e) => {
        if (e.mat === 'leaf') {
          const m = e.mesh.src;
          flutterFill(m.d, 0, m.n);
          crownAO(m.d, 0, m.n, null, (oc.k ?? 1) * 0.6, oc.lo ?? 0.66);
          for (let i = 0; i < m.n; i++) tagV(m.d, i * 20, T.curClass || 0, 3);
          if (fin) fin(species, sp.group)(m.d, 0, m.n, false);
        }
        return set(k, e);
      };
      try {
        T.grow(C, {
          species,
          x: 0,
          y: 0,
          z: 0,
          h,
          r,
          q,
          cap: o.cap ?? costOf(species, h, q) * (o.k ?? 0.8),
          seed,
          moist: sp.niche.moist,
          I: sp.niche.I,
          care: 0.85,
          stress: 0.1,
          age: 0.6,
          ...(o.S || {}),
        });
      } catch (e) {
        console.warn('nursery ' + species + ': ' + e.message);
        return null;
      }
      const byMat = {};
      const get = (m) => (byMat[m] ||= new Mesh(2048));
      for (const c of T.ch.values()) if (c.m.ni) get(c.mat).add(c.m);
      for (const pe of T.protos.values()) for (const it of pe.list) get(pe.mat).add(pe.mesh.src, it.xf);
      const L = byMat.leaf;
      if (byMat.bark && L && (o.fold ?? byMat.bark.tris < 4000)) {
        const k = byMat.bark;
        for (let i = 0; i < k.n; i++) {
          const p = i * 20;
          k.d[p + 6] = 0.5;
          k.d[p + 7] = 0.5;
          k.d[p + 16] = 6;
          k.d[p + 17] = 0.4;
          k.d[p + 18] = 32 * (T.curClass || 0) + 5 + 0.5;
          k.d[p + 19] = 0.02;
        }
        L.add(k);
        delete byMat.bark;
      }
      if (L && (species === 'fern' || species === 'maiden')) {
        let s = 0,
          n = 0;
        for (let i = 0; i < L.n; i++)
          if (L.d[i * 20 + 16] < 2) {
            s += L.d[i * 20 + 9];
            n++;
          }
        if (n) {
          const k = Math.min(1.45, Math.max(1, 0.064 / Math.max(1e-3, s / n)));
          for (let i = 0; i < L.n; i++) {
            const j = i * 20;
            if (L.d[j + 16] < 2) {
              L.d[j + 8] *= k * 1.05;
              L.d[j + 9] *= k;
              L.d[j + 10] *= k;
            }
          }
        }
      }
      return byMat;
    },
  };
  return NURSERY;
}
