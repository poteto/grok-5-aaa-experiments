import * as __joinSky from '../join-trim/sky.js';
import { wrap as kitWrap } from '../works/stage/earth.js';

import { createSky as create } from './sky.js';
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
const ownOf = (config) => Object.fromEntries(Object.entries(config || {}).filter(([, v]) => v != null));
export async function createSky(device, { seed = 1, baseUrl = new URL('./', import.meta.url), config = {}, ctx } = {}) {
  return dressSky(await createRaw(device, { seed, baseUrl, config }), config, ctx);
}

const __stockRaw = (device, { seed = 1, baseUrl, config = {} }) =>
  create(device, { seed, baseUrl, config: { ...HOST_DEFAULTS, ...ownOf(config) } });
export const createRaw = async (device, { config = {} } = {}) =>
  __joinSky.standIn(device, { ...HOST_DEFAULTS, ...ownOf(config) });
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
  return __joinSky.dress(sky, config, ctx, __dressSky, __stockRaw);
}
async function __dressSky(sky, config, ctx) {
  return earthAround(
    async (sky, config, ctx) => {
      return kitWrap(await dressStock(sky, config, ctx), ctx);
    },
    sky,
    config,
    ctx,
  );
}
import { around as earthAround } from '../layers/earth/index.js';
