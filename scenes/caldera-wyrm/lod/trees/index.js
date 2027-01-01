import * as TD from '../../treedetail/index.js';
import { detailTree } from '../../treedetail/grow.js';
import CFG from './config.js';
import { DEFAULTS } from './defaults.js';
import { create } from './runtime.js';
import { fetchCut } from './cut.js';

export const params = { ...TD.params };
const O = { ...DEFAULTS, off: [], ...CFG },
  on = (k) => !O.off.includes(k);

export async function attach(E, film, cfg, X) {
  const recs = [],
    cutFile = !X._pre?.lod && O.stored && E.lod ? fetchCut() : Promise.resolve(null);
  const td = await TD.attach(E, film, cfg, {
    ...X,
    grow: (sp, S) => {
      S.rec = {};
      const M = detailTree(sp, S);
      recs.push({ sp, S, M, rec: S.rec });
      return M;
    },
  });
  TD.ltRelease?.();
  const preLod = td.inner?._preLod || null;
  if (!E.lod || !td.inner || td.stats.quality !== 'rich' || (!recs.length && !preLod)) {
    E.lod?.register('trees', { stats: () => ({ active: false, tris: 0, levels: [] }) });
    return td;
  }
  let rt;
  try {
    rt = await create(
      E,
      { cfg, X, td, recs, tex: td.inner.tex, cutFile, preLod },
      {
        setPx: O.px,
        debug: O.debug,
        clay: O.clay,
        shadow: on('shadow'),
        bark: on('bark'),
        build: on('twigs') ? {} : { grow: { twigs: 0 }, dead: 0 },
      },
    );
  } catch (e) {
    console.error('lod/trees failed, keeping the earlier trees:', e?.stack || e);
    E.lod.register('trees', { stats: () => ({ active: false, tris: 0, levels: [], error: String(e?.message || e) }) });
    return td;
  }
  for (const R of recs) {
    R.rec = null;
    R.M = null;
    R.S.rec = null;
  }
  td.inner.cut = null;
  td.inner.tex = null;
  const old = td.passes.find((p) => p.kind === 'draw');
  td.retire?.();
  E.lodTrees = rt;
  return {
    ...td,
    stats: {
      ...td.stats,
      lod: {
        sourceTris: rt.info.sourceTris,
        shoots: rt.info.shoots,
        shotPx: rt.shotPx,
        ms: rt.info.ms,
        cutMs: rt.info.cutMs,
        cutStored: rt.info.cutStored,
        buildMs: rt.info.buildMs,
        pipeMs: rt.info.pipeMs,
      },
    },
    lod: rt,
    update(f) {
      td.update(f);
      const show = old.enabled !== false;
      old.enabled = false;
      for (const p of rt.passes) p.enabled = show;
      if (show) rt.update(f);
      else rt.hide();
    },
    dispose() {
      rt.dispose();
      td.dispose();
    },
  };
}
