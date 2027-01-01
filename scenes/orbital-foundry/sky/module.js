import { wrap as kitWrap } from '../layers/kitsky/index.js';

import { createSky as giStockSky } from './sky.js';
import { wrapSky, checkHidden } from '../outside/gi/save/sky.js';
const create = wrapSky(giStockSky);
export const HOST_DEFAULTS = {
  outputAlpha: 0,
  maxRadiance: 16000,
  depthModes: ['reversed'],
  liveDetail: false,
  glowCore: 1,
  sunFocus: 0,
  calmDeck: 1,
  ringBands: 1,
  lowSun: 1,
  taper: 0.8,
  ringShape: 1,
  dayLimb: 0.6,
  starGain: 600,
};
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);

function clearSky(sky, rows, dirs) {
  const f = Array.from(rows).flatMap((v) => (typeof v === 'number' ? [v] : Array.from(v))),
    R = [f.slice(0, 3), f.slice(3, 6), f.slice(6, 9)];
  const vis = (M) => {
    sky.setRotation(M);
    return Math.min(...dirs.map((d) => sky.sunLight(d).visibility ?? 1));
  };
  const v0 = vis(R);
  if (v0 > 0.95) return null;
  sky.setRotation(null);
  const c0 = sky.centerDirection || [0, -1, 0],
    l = Math.hypot(...c0) || 1,
    a = c0.map((v) => v / l);
  const turn = (deg) => {
    const t = (deg * Math.PI) / 180,
      c = Math.cos(t),
      s = Math.sin(t);
    const col = [0, 1, 2].map((j) => {
      const e = [0, 0, 0];
      e[j] = 1;
      const x = [a[1] * e[2] - a[2] * e[1], a[2] * e[0] - a[0] * e[2], a[0] * e[1] - a[1] * e[0]];
      return e.map((v, k) => v * c + x[k] * s + a[k] * a[j] * (1 - c));
    });
    return [0, 1, 2].map((i) => [0, 1, 2].map((j) => R[0][j] * col[0][i] + R[1][j] * col[1][i] + R[2][j] * col[2][i]));
  };
  let best = null,
    bv = v0;
  for (let k = 10; k <= 180; k += 10)
    for (const sg of [1, -1]) {
      const M = turn(sg * k),
        v = vis(M);
      if (v > 0.95) return M;
      if (v > bv + 0.05) {
        best = M;
        bv = v;
      }
    }
  return best;
}
function clearStaged(sky, film, ctx) {
  const turned = new Map(),
    key = (R) => String(Array.from(R).flat());
  if (!sky.setRotation || ctx.config?.clearRings === false) return {};
  for (const s of film.shots) {
    const R = s.planet?.rotation;
    if (!R || !s.stageLight || s.stageLight.keepSky) continue;
    const k = key(R);
    if (!turned.has(k)) turned.set(k, { R, dirs: [] });
    turned.get(k).dirs.push(...[0, 0.5, 0.999].map((u) => film.sunAt(s.start + s.duration * u).dir));
  }
  if (!turned.size) return {};
  for (const [k, q] of turned) {
    const M = clearSky(sky, q.R, q.dirs);
    if (M) turned.set(k, M);
    else turned.delete(k);
  }
  sky.setRotation(null);
  return turned.size ? { setRotation: (R) => sky.setRotation((R && turned.get(key(R))) || R) } : {};
}
const ownOf = (config) => Object.fromEntries(Object.entries(config || {}).filter(([, v]) => v != null));
export async function createSky(device, { seed = 1, baseUrl = new URL('./', import.meta.url), config = {}, ctx } = {}) {
  return dressSky(await createRaw(device, { seed, baseUrl, config }), config, ctx);
}

export const createRaw = (device, { seed = 1, baseUrl, config = {} }) =>
  create(device, { seed, baseUrl, config: { ...HOST_DEFAULTS, ...ownOf(config) } });
async function dressStock(sky, config, ctx) {
  const own = ownOf(config);
  const film = ctx?.film;
  if (!film?.shots) return sky;
  const shots = film.shots.map((s) => {
    const mid = film.sunAt(s.start + s.duration / 2).dir;
    const look = (s.look && typeof s.look.sky === 'object' && s.look.sky) || {};
    const gain = num(s.sky, 1) * num(s.look?.sky, 1) * num(look.gain, 1);
    return {
      s,
      gain,
      reliefSun: mid,
      lowSun: num(look.lowSun, 1),
      taper: num(look.taper, 1),
      aureole: num(look.aureole, 1),
      glowCore: num(look.glowCore, 1),
      starGain: num(look.stars, 1) / Math.max(gain, 1e-3) / Math.sqrt(num(s.exposure, 1)),
    };
  });
  const find = (f) => {
    if (f.shotIndex != null && shots[f.shotIndex]) return shots[f.shotIndex];
    if (f.t != null) return shots[film.shotIndexAt(f.t)];
    if (f.shot) return shots.find((q) => q.s === f.shot || q.s.id === f.shot.id);
    return null;
  };
  const dress = (f, q = find(f)) => {
    if (!q) return f;
    return {
      ...f,
      shot: null,
      reliefSun: q.reliefSun,
      gain: q.gain,
      lowSun: q.lowSun,
      taper: q.taper,
      aureole: q.aureole,
      glowCore: q.glowCore,
      starGain: q.starGain,
    };
  };
  return Object.defineProperties(
    {
      ...sky,
      ...clearStaged(sky, film, ctx),
      render: (f) => sky.render(dress(f)),
      settle: async (f) => {
        if (find(f)) await sky.settle(dress(f));
        else if (own.detailTile) await sky.settle(f);
        else sky.reset();
      },
      reset: (f) => sky.reset(f && f.camera ? (find(f) ? dress(f) : null) : f),
    },
    Object.getOwnPropertyDescriptors({
      get centerDirection() {
        return sky.centerDirection;
      },
    }),
  );
}
export async function dressSky(sky, config, ctx) {
  sky = await checkHidden(sky, ctx);
  return kitWrap(await dressStock(sky, config, ctx), ctx);
}
