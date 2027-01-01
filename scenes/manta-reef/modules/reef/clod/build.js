import { buildDag } from './dag.js';
import { coralMesh, coralOut } from './coral.js';

export const BUILD = {
  cluster: 128,
  group: 8,
  aggGroup: 4,
  ratio: 0.5,
  maxErr: 0.15,
  maxLevels: 14,
  floor: 0,
  spacing: 1,
};

export function build(src, opt = {}) {
  const o = { ...BUILD, ...opt };
  const mesh = coralMesh(src, { ...o, aggregate: o.noAgg ? false : o.aggregate });
  const agg = { ...(o.agg || {}) };
  if (o.limbScale) agg.scale = (agg.scale ?? 1.3) * o.limbScale;
  const H = buildDag(mesh, {
    cluster: o.cluster,
    group: o.group,
    aggGroup: o.aggGroup ?? o.limbGroup,
    ratio: o.ratio,
    maxErr: o.maxErr,
    maxLevels: o.maxLevels,
    floor: o.floor,
    spacing: o.spacing,
    stagger: o.stagger || 0,
    near: 0.25,
    morph: !!o.morph,
    morphOnto: o.morphOnto ?? true,
    samples: o.samples || 48,
    simplify: o.simplify || {},
    aggregate: agg,
  });
  if (H.broken > H.sourceTriangles * (o.maxBroken ?? 0.1)) {
    const e = new Error(`${H.broken} of ${H.sourceTriangles} source triangles have non-finite positions`);
    e.stack = e.message;
    throw e;
  }
  coralOut(src, H);
  if (!o.keepExtra) delete H.extra;
  return H;
}
