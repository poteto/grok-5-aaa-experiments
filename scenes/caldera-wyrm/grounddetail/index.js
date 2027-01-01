import { makeSite, baseHeight } from './site.js';
import { drawnSurface, prepareSeat, startSeatEarly } from './seat.js';
import { buildCover } from './cover.js';
import { buildScatter } from './scatter.js';

export const CONFIG = { quality: 'rich', radius: 48, cover: undefined, scatter: true };
export const objects = [{ id: 222, name: 'ground-detail', kind: 'static' }];

export function prepareGroundDetail(E, film, opt = {}) {
  const cfg = { ...CONFIG, ...opt };
  if (E.W?.height && cfg.drawn !== false) prepareSeat(E, (E.W.perch || film?.perch)?.position || [320, 90, 250], cfg);
}
export function startGroundDetailSeat(E, film, opt = {}) {
  startSeatEarly(E, film, { ...CONFIG, ...opt });
}

export async function createGroundDetail(E, film, opt = {}) {
  const cfg = { ...CONFIG, ...opt },
    t0 = performance.now();
  if (!E.W?.height) return { stats: { off: 'no world' } };
  const P = (E.W.perch || film?.perch)?.position || [320, 90, 250];
  const drawn = cfg.drawn === false ? null : await drawnSurface(E, P, cfg.radius, baseHeight(E.W), cfg);
  const site = makeSite(E, film, { ...cfg, drawn }),
    layers = [],
    stats = { quality: cfg.quality, seat: site.seat, siteMs: Math.round(performance.now() - t0) };
  for (const [name, build] of [
    ['scatter', buildScatter],
    ['cover', buildCover],
  ]) {
    if (!(cfg[name] ?? cfg.quality !== 'cheap')) continue;
    try {
      const L = await build(E, site, { ...cfg, ...(cfg[name + 'Opt'] || {}) }, film);
      if (L) {
        layers.push(L);
        stats[name] = L.stats || {};
      }
    } catch (e) {
      console.error(`ground detail ${name} failed:`, e?.stack || e);
      stats[name] = { error: String(e) };
      if (cfg.strict) throw e;
    }
  }
  stats.ms = Math.round(performance.now() - t0);
  let on = true;
  return {
    cfg,
    site,
    stats,
    layers,
    update(f) {
      const v = (f.params?.['grounddetail.show'] ?? 1) > 0.5;
      if (v !== on) {
        on = v;
        for (const L of layers) L.show?.(on);
      }
      if (on) for (const L of layers) L.update?.(f);
    },
    dispose() {
      for (const L of layers) L.dispose?.();
    },
  };
}
