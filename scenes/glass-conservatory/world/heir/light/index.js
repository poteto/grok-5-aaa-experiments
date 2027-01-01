import { growCover } from './cover.js';

export default {
  pre(parts, { engine }) {
    const t = engine.options.tune || {},
      R = engine.canopyRecs;
    if (
      !R ||
      t.hrcover === 0 ||
      t.veil === 0 ||
      engine.genOpts?.draft ||
      engine.genOpts?.veil === 0 ||
      engine.hrCovers ||
      R.some((r) => r?.hrCovers)
    )
      return parts;
    const rec = growCover(R, +(t.hrcover ?? 1));
    if (rec) {
      R.push(rec);
      engine.loadLog?.push(`hrLight.cover: ${rec.leaves.length / 16} leaves`);
    }
    return parts;
  },
};
