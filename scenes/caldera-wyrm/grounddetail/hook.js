import { createGroundDetail, prepareGroundDetail, startGroundDetailSeat, objects as own } from './index.js';
import OPT from './opt.js';
import { endWorld } from '../fast/world/pool.js';

export function withGroundDetail(mountEngine) {
  return (canvas, options, mods) => {
    let shown = null,
      part = null,
      eng = null;
    const { world, film, materials } = mods;
    const taken = new Set(Object.values(mods).flatMap((m) => (m?.objects || []).map((o) => o.id)));
    const build = async () => {
      if (!eng || part) return;
      try {
        part = await createGroundDetail(eng, shown || eng.film, OPT);
        eng.groundDetail = part;
      } catch (e) {
        console.error('ground detail failed:', e?.stack || e);
        if (OPT.strict) throw e;
      }
    };
    const wrappedFilm = film && {
      ...film,
      create: (...a) => (shown = film.create(...a)),
      async init(E, ...a) {
        const h = (film.init ? await film.init(E, ...a) : {}) || {};
        const r = h.ready;
        return Object.assign(h, {
          async ready(...b) {
            await r?.apply(h, b);
            await build();
          },
        });
      },
    };
    const wrappedMaterials = materials?.init
      ? {
          ...materials,
          async init(E, ...a) {
            const h = await materials.init(E, ...a);
            if (eng) startGroundDetailSeat(eng, shown || eng.film, OPT);
            return h;
          },
        }
      : materials;
    const wrappedWorld = {
      ...world,
      objects: [...(world.objects || []), ...(own || []).filter((o) => !taken.has(o.id))],
      params: { ...(world.params || {}), 'grounddetail.show': { value: 1, min: 0, max: 1 } },
      async init(E, ...a) {
        const w = (await world.init(E, ...a)) || {};
        eng = E;
        part = null;
        if (E.g?.defer?.active && E.perf?.batches?.length) prepareGroundDetail(E, shown || E.film, OPT);
        const r = w.ready,
          u = w.update,
          s = w.stats,
          d = w.dispose;
        return Object.assign(w, {
          async ready(...b) {
            await r?.apply(w, b);
            if (!film) await build();
          },
          update(f) {
            u?.call(w, f);
            part?.update?.(f);
          },
          stats: () => ({ ...(s ? s.call(w) : {}), groundDetail: part?.stats }),
          dispose() {
            part?.dispose?.();
            part = null;
            d?.call(w);
          },
        });
      },
    };
    return Promise.resolve(
      mountEngine(canvas, options, {
        ...mods,
        ...(materials ? { materials: wrappedMaterials } : {}),
        world: wrappedWorld,
        film: wrappedFilm || film,
      }),
    ).finally(endWorld);
  };
}
