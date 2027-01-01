//
import { prepare, createNow, settings } from './generator.js';
import { prepareRaster } from './raster2.js';
import { coverResolve } from './cover.js';
import { startTiles } from '../lib/tiles.js';
const plugins = [];
let last = null;
const keep = (f) => (a) => {
  const g = f(a);
  if (g) last = g.stats;
  return g;
};
export function tune(ctx) {
  return {};
}
export function createGenerator(a) {
  return keep((x) => createNow(x, plugins))(a);
}
const swLimit = (c, S) => S.swMax ?? (c?.grains?.swMax == null ? 0 : null);
const soft = (p) =>
  p.catch((e) => {
    console.warn('fast raster disabled: ' + e.message);
    return null;
  });

//
export function resolveCover(code, config) {
  const S = settings(config);
  return S.raster !== false && S.cover !== false && swLimit(config, S) === 0 ? coverResolve(code) : null;
}

export async function prepareGenerator(a) {
  const S = settings(a.config),
    sw = swLimit(a.config, S);
  let tiles = null;
  if (S.earlyTiles !== false)
    try {
      tiles = startTiles();
    } catch {
      /*                      */
    }
  const [r, raster] = await Promise.all([
    prepare(a, plugins),
    S.raster === false ? null : soft(prepareRaster(a.device)),
    tiles,
  ]);
  return r && { create: keep((x) => withRaster(r.create(x), raster, x, sw)) };
}

//
function withRaster(g, raster, x, sw) {
  if (!g || !raster) return g;
  g.createRaster = raster;
  g.stats.fastRaster = true;
  const at = x.frameLayout?.misc + 3;
  if (sw != null && at > 3) {
    const v = new Float32Array([sw]);
    g.onMain((d) => x.device.queue.writeBuffer(d.frameBuf, at * 4, v));
  }
  return g;
}
export const generatorStats = () => last;
