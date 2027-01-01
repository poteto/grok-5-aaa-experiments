// Stand-in for the stock gas-giant sky when the Earth layer draws every shot and answers every light query.
// It keeps the stock sky's interface and constants. If Earth turns out not to cover a shot, the stock sky is built.
import { resolve } from '../layers/earth/stage.js';
import { wholeOf } from '../lib/whole.js';

const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export function standIn(device, config = {}) {
  const c = Object.fromEntries(Object.entries(config || {}).filter(([, v]) => v != null));
  const dir = norm(c.centerDirection || [0, -1, 0]),
    R = Math.asin((c.radius ?? 58000) / (c.distance ?? 62200));
  const sunR = ((c.sunAngularRadius ?? 0.2665) * Math.PI) / 180,
    ex = c.exposureScale ?? 1;
  const sh = Array.from({ length: 9 }, () => [0, 0, 0]);
  return {
    joinStandIn: true,
    render() {
      return false;
    },
    async settle() {},
    reset() {},
    setRotation() {},
    sunLight: (d) => ({
      transmittance: [1, 1, 1],
      visibility: 1,
      irradiance: [1, 1, 1],
      color: [1, 1, 1],
      direction: Array.from(d),
    }),
    irradiance: () => [0, 0, 0],
    irradianceSH: () => sh,
    updateEnvironment: () => ({}),
    meter: () => 0,
    get centerDirection() {
      return dir.slice();
    },
    planetAngularRadius: R,
    limbDistance: (d) => {
      const l = norm(d);
      return Math.acos(Math.max(-1, Math.min(1, l[0] * dir[0] + l[1] * dir[1] + l[2] * dir[2]))) - R;
    },
    ready: () => Promise.resolve(true),
    encoding: {
      sunIrradiance: ex,
      exposureScale: ex,
      sunDiskScale: c.sunDiskScale ?? 1 / 128,
      sunDiskRadiance: 1 / (Math.PI * sunR * sunR),
      sunAngularRadius: sunR,
    },
    stats: () => ({ skyLoadMs: 0, skyBakeMs: 0 }),
    dispose() {},
  };
}

function covered(ctx) {
  const shots = ctx?.film?.shots,
    recs = globalThis.__earthHost?.recs;
  if (!shots?.length || !recs || !globalThis.__star?.sky) return false;
  const hostEarth = shots.some((s) => s.earth);
  return shots.every((s) => {
    const w = wholeOf(s.id) || (s.adopted && wholeOf(s.adopted)) || null;
    let rec = recs.get(s.id) || recs.get(s.adopted);
    if (hostEarth && !s.earth) rec = { ...rec, noEarth: true };
    const K = resolve(s, ctx.config, w, rec)?.K;
    return !!K && K.earthshine !== false && +(K.earthshine ?? K.env ?? 1) > 0;
  });
}

/** Dresses the stand-in; builds the stock sky instead whenever Earth leaves a shot uncovered. */
export async function dress(sky, config, ctx, dressSky, stock) {
  if (!sky?.joinStandIn) return dressSky(sky, config, ctx);
  let ok = false;
  try {
    ok = covered(ctx);
  } catch {}
  if (ok) {
    const out = await dressSky(sky, config, ctx),
      E = globalThis.__earthHost?.impl;
    if (E && ctx.film.shots.every((_, i) => E.shots[i]?.cube)) {
      globalThis.__joinTrimSky = 'stand-in';
      return out;
    }
    out.dispose?.();
  }
  globalThis.__joinTrimSky = 'stock';
  const real = await stock(ctx.device, { seed: ctx.seed, baseUrl: ctx.baseUrl, config });
  await real.ready?.('reversed');
  return dressSky(real, config, ctx);
}
