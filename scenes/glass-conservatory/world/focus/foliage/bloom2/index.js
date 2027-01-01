import { Flora, Mesh, withGrad } from '../../../gen/plants-flora.js';
import { SPECIES, crownR, costOf } from '../../../gen/plants-cat.js';
import { CATALOG } from '../../../gen/plants-bloomB.js';
import { CATALOG as FERNS } from '../../../gen/plants-fernlace.js';
import { CFG } from '../../../gen/plants-config.js';
import { worldEnv } from '../../../gen/plants-world.js';
import { load, sites } from '../../../gen/plants-shared.js';
import { crownAO } from '../../../gen/plants-occl.js';
import { flutterFill } from '../../../gen/plants-motion.js';
import { finisher } from '../../../gen/plants-dress.js';
import { regrowParts } from './regrow.js';
import { norm, sub } from '../bloom/forms.js';

const CLASS = { fern: 8, maiden: 10, clivia: 16, impatiens: 21 };
const HALL = [-2.42, 1.42, -16.8];
const B1 = [-1.0, 2.29, -22.925],
  B2 = [-1.05, 2.38, -25.4],
  U1 = [-4.26, 0.433, -27.185],
  U2 = [-0.94, 0.433, -27.135];

export const PLAN = [
  ['fern', B1, 0.06, 0.04, 0.34, 0.46],
  ['maiden', B1, -0.07, 0.05, 0.3, 0.4],
  ['impatiens', B1, -0.06, 0.1, 0.3, 0.3, 6],
  ['fern', B2, -0.05, 0.05, 0.33, 0.45],
  ['maiden', B2, 0.07, 0.03, 0.3, 0.4],
  ['impatiens', B2, -0.08, 0.1, 0.3, 0.3, 5],
  ['fern', U1, 0.08, 0.06, 0.7, 0.8],
  ['maiden', U1, -0.08, 0.1, 0.55, 0.6],
  ['clivia', U1, 0.06, 0.1, 0.85, 0.45, 14],
  ['fern', U2, -0.08, 0.05, 0.75, 0.8],
  ['maiden', U2, 0.08, 0.1, 0.55, 0.6],
  ['clivia', U2, -0.05, 0.1, 0.85, 0.45, 14],
];
const SIZE = { clivia: 0.85, impatiens: 0.8 };

function mean(acc, g, v) {
  const C = g.color,
    E = g.extra,
    e = E[v * 4];
  const md = Math.floor(e + 0.005);
  if (md > 3 || (md === 3 && E[v * 4 + 3] <= 0.39) || e - md > 0.9) return;
  for (let k = 0; k < 4; k++) acc[k] += C[v * 4 + k];
  acc[4] += E[v * 4 + 3];
  acc[5]++;
}

const TONE = [0.022, 0.048, 0.025, 0.85, 0.42, 1];
function match(g, ref, share) {
  const C = g.color,
    E = g.extra,
    n = C.length / 4,
    m = [0, 0, 0, 0, 0, 0];
  for (let v = 0; v < n; v++) mean(m, g, v);
  if (!m[5]) return;
  const k = [0, 1, 2, 3, 4].map(
    (i) => 1 + share * (Math.min(1.1, Math.max(0.45, ref[i] / ref[5] / Math.max(1e-4, m[i] / m[5]))) - 1),
  );
  for (let v = 0; v < n; v++) {
    if (E[v * 4] >= 4) continue;
    for (let i = 0; i < 4; i++) C[v * 4 + i] *= k[i];
    E[v * 4 + 3] *= k[4];
  }
}

export async function plant(plan = PLAN) {
  await load();
  const env = worldEnv({ sites: sites() }),
    fin = finisher(env, CFG.fin || {}),
    CAT = {};
  for (const k in CLASS)
    CAT[k] = { ...SPECIES[k], ...(CATALOG[k] || FERNS[k]), r: (h) => crownR(k, h), group: SPECIES[k].group };
  const out = [],
    stats = { n: 0, tris: 0, leaves: 0, plants: 0 };
  env.mode(512 | 1 | 64);
  plan.forEach(([sp, at, dx, dz, h, r, keep], i) => {
    const [cx, y, cz] = at,
      x = cx + dx,
      z = cz + dz,
      seed = 52300 + i * 41,
      ph = (2 * 1365 + 200 + i * 37) / 4096,
      f = fin(sp, CAT[sp].group);
    const E = withGrad({
      ...env,
      mode() {},
      ground: () => y,
      floor: () => y - 0.3,
      soil: () => y,
      path: () => 5,
      pool: () => 5,
      plantable: () => true,
    });
    const F = new Flora('drift', E, {
      sites: [],
      lean: true,
      chunk: () => 'd',
      post: (m, v0, mat, B) => {
        const d = m.d;
        for (let v = v0; v < m.n; v++) {
          d[v * 20 + 13] = ph;
          d[v * 20 + 15] = B.stiff;
        }
        if (mat !== 'leaf') return;
        flutterFill(d, v0, m.n);
        crownAO(d, v0, m.n, B.p, 1, 0.74);
        for (let v = v0; v < m.n; v++) {
          const k = v * 20;
          if (d[k + 18] >= 1) continue;
          if (d[k + 16] === 3 && d[k + 19] <= 0.16 && Math.abs(d[k + 17] - 0.4) < 1e-3) d[k + 16] = 6;
          d[k + 18] = 32 * CLASS[sp] + (seed % 32) + Math.min(0.998, Math.max(0, d[k + 18]));
        }
        f(d, v0, m.n, !!B.env.heroes, B.S);
      },
    });
    F.guard = true;
    F.curClass = CLASS[sp];
    F.curSp = sp;
    const q = 0.7;
    try {
      F.grow(CAT, {
        species: sp,
        x,
        y,
        z,
        h,
        r,
        seed,
        q,
        cap: Math.max(costOf(sp, h, q) * 2, 9000),
        I: 0.6,
        L: [0, 1, 0],
        age: 0.7,
        stress: 0.05,
        care: 0.9,
        near: 3,
        pot: 1,
      });
    } catch (e) {
      console.warn('bloom2: ' + e);
      return;
    }
    const M = { leaf: new Mesh(4096), bark: new Mesh(1024) };
    for (const c of F.ch.values()) (M[c.mat] || M.leaf).add(c.m);
    for (const e of F.protos.values())
      for (const it of e.list)
        (M[e.mat] || M.leaf).add(e.mesh.src, it.xf, (d, k) => {
          d[k + 13] = ph;
        });
    const parts = Object.entries(M)
      .filter(([, m]) => m.ni)
      .map(([mat, m]) => ({
        name: `under-bloom2-${i}-${mat}`,
        mat,
        geometry: m.build(),
        doubleSided: mat === 'leaf',
        gen: 'understory',
      }));
    for (const p of parts) {
      stats.leaves += p.geometry.index.length / 3;
      if (p.mat === 'leaf') match(p.geometry, TONE, keep ? 0.7 : 1);
    }
    stats.plants++;
    out.push(...(keep ? regrowParts(parts, () => 1, stats, norm(sub([x, y + h, z], HALL)), SIZE[sp], keep) : parts));
  });
  return { parts: out, stats };
}

export default {
  async prepare(parts, ctx) {
    if (!parts.some((p) => p.gen === 'understory')) return parts;
    const t = performance.now();
    try {
      const r = await plant();
      globalThis.bloom2Stats = { ...r.stats, ms: Math.round(performance.now() - t) };
      return [...parts, ...r.parts];
    } catch (e) {
      console.warn('bloom2: ' + e);
      return parts;
    }
  },
};
