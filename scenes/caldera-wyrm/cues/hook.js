import { parts } from './parts.js';

export function withScaleCues(mountEngine) {
  return (canvas, options, mods) => {
    let shown = null;
    const { world, film } = mods;
    const wrappedFilm = { ...film, create: (...a) => (shown = film.create(...a)) };
    const taken = new Set(Object.values(mods).flatMap((m) => (m?.objects || []).map((o) => o.id)));
    const objects = [
      ...(world.objects || []),
      ...parts.flatMap((p) => p.objects || []).filter((o) => !taken.has(o.id)),
    ];
    const wrappedWorld = {
      ...world,
      objects,
      async init(E) {
        const w = (await world.init(E)) || {},
          F = shown || E.film,
          live = [];
        for (const p of parts) live.push((await p.init(E, F)) || {});
        const r = w.ready,
          u = w.update,
          s = w.stats,
          d = w.dispose;
        E.cues = { parts: live, stats: {} };
        return Object.assign(w, {
          async ready(...a) {
            await r?.apply(w, a);
            for (const p of live) {
              await p.ready?.(E, F);
              Object.assign(E.cues.stats, p.stats);
            }
          },
          update(f) {
            u?.call(w, f);
            for (const p of live) p.update?.(f);
          },
          stats: () => ({ ...(s ? s.call(w) : {}), cues: E.cues.stats }),
          dispose() {
            for (const p of live) p.dispose?.();
            d?.call(w);
          },
        });
      },
    };
    return mountEngine(canvas, options, { ...mods, world: wrappedWorld, film: wrappedFilm });
  };
}
