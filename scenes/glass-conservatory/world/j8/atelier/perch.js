import { Mesh } from './perch-mesh.js';
import { index, readHead } from './perch-read.js';
import { growHead, FORM } from './perch-head.js';
import { extract } from '../mesh.js';

export const HEADS = {
  main: { hero: true, O: { crown: 1 } },
  second: { hero: true },
  head2: { hero: false },
  head3: { hero: false },
};

const LOOK = { bump: 0.4 };

const LIVE = { kind: 'petal', reach: 0.02, ao: 0.15, strength: 0.8 };

export function buildHeads(P, { over = {}, only = null, all = index(P.plant) } = {}) {
  const M = new Mesh(90000),
    info = [];
  let grp = 0;
  for (const h of P.heads) {
    const C = HEADS[h.id];
    if (!C || (only && h.id !== only)) continue;
    const H = readHead(P.plant, all, h),
      t0 = M.tris;
    const r = growHead(M, P.plant, H, h, {
      O: { ...FORM, ...C.O, ...over },
      hero: C.hero,
      grp,
      feet: P.feet.filter((f) => f.head === h.id),
      probes: P.probe.filter((q) => q.head === h.id).map((q) => q.pos),
    });
    grp = r.grp;
    info.push({ h, H, ...r, tris: M.tris - t0 });
  }
  return { M, info };
}

export function heads(P, o) {
  const { M } = buildHeads(P, o),
    m = M.out();
  M.free();
  return m;
}

export default {
  headsAhead: true,
  dlod: { kind: 'petal', hero: true, vertexShade: true, ratios: [0.5, 0.25, 0.14], live: LIVE },
  perch(P) {
    const g = P.plant.geometry,
      S = P.plant.skin,
      all = index(P.plant);
    const gone = new Set(P.heads.filter((h) => HEADS[h.id]).flatMap((h) => h.bones)),
      keep = [];
    for (let t = 0; t < g.index.length; t += 3) {
      const v = g.index[t];
      if (!gone.has(S[v * 4 + 2] >= 0.5 ? S[v * 4] : S[v * 4 + 1])) keep.push(t);
    }
    const m = P.headsMade || heads(P, { all });
    const Q = P.engine ? (P.engine.j8shade ||= []) : [];
    Q.push({ match: 'crt-pentas-heads', ...LIVE }, { match: 'crt-pentas-rest', shade: false });
    const meshes = [
      { ...extract(g, keep, { skin: [S, 4] }), name: 'pentas-rest', dlod: false },
      { ...m, name: 'pentas-heads', look: LOOK },
    ];
    return { meshes };
  },
};
