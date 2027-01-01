//
import { SEAM } from '../kit.js';
import { gunzip } from './pool.js';
import { forestMod } from './stored.js';
for (const lv of ['log', 'warn', 'error'])
  console[lv] = (...a) => postMessage({ lv, log: a.map((x) => (typeof x === 'string' ? x : String(x?.stack || x))) });
onmessage = async ({ data: m }) => {
  try {
    const [{ makeApi }, layout, F, mods] = await Promise.all([
      import('../../land.js'),
      import('../../../../layout.js'),
      forestMod(),
      Promise.all(m.names.map((n) => import(`../${n}/index.js`))),
    ]);
    const grids = m.grids,
      base = makeApi({ grids }),
      land = { grids, baseGrids: grids, base };
    const P = new Map(m.params.map(([k, , v]) => [k, v])),
      param = (k, d) => (k === 'headroom' ? (m.headroom ?? 1) : P.has(k) ? P.get(k) : d),
      ctx = { layout, seed: m.seed, quality: m.quality, baking: false, param },
      sets = {};
    const load = async (n) => {
      const r = await fetch(new URL('../../../../assets/' + n, import.meta.url));
      return r.ok ? gunzip(await r.arrayBuffer()) : null;
    };
    const copy = (s) => ({
      ...s,
      pieces: (s.pieces || []).map((P) => ({ ...P })),
      cover: s.cover && s.cover.top ? { ...s.cover } : s.cover,
    });
    const planted = {};
    for (const [i, owner] of m.names.entries()) {
      const env = {
        ctx,
        land,
        device: null,
        sun: m.sun,
        layout,
        baking: false,
        heightAt: base.heightAt,
        load,
        owner,
        SEAM,
        hasClose: m.hasClose,
        headroom: param('headroom'),
        offload: false,
        param,
        shared: async (n) =>
          sets[n] ? { ...copy(sets[n]), trees: sets[n].trees || (planted[n].length ? planted[n] : undefined) } : null,
      };
      const set = (sets[owner] = await mods[i].build(env));
      const { layout: _, seed, quality, baking, param: _p, ...extra } = ctx;
      const trees = (planted[owner] = F?.[owner + 'Spots'] || []);
      postMessage({ owner, set, ctx: extra, trees });
    }
  } catch (e) {
    postMessage({ err: String((e && e.stack) || e) });
  }
};
