import { settings, DEFAULTS } from './adapter.js';
import { buildLive } from './live.js';
import { hookCode } from './shade.js';
import { ERRORS } from './kit.js';
import { clamp } from './util.js';
import { SEAT, HAND } from './seat.js';
import { richMaps } from './rich.js';
import { macroMaps } from './macro.js';
import { x13h4Code } from './x13h4-tiles.js';
export { generate, describe, FORM, MAT } from './gen.js';
export { makeKit, place, ERRORS } from './kit.js';
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const usable = (m) => !!m && !m.legacy && typeof m.layout === 'function' && !!m.SUB;

export const defaults = Object.fromEntries(
  Object.entries(DEFAULTS).filter(([k]) => !['strength', 'error', 'level', 'dense'].includes(k)),
);

defaults.seat = {
  shots: SEAT.shots,
  gap: SEAT.gap,
  felt: SEAT.felt,
  knot: SEAT.knot,
  hot: SEAT.hot,
  taper: SEAT.taper,
  hand: HAND,
};

export const alts = { duller: { duller: true } };
export async function textures(env) {
  const O = settings(env, true);
  if (!(O.rich > 0)) return {};
  if (!(O.macro > 0)) return richMaps(env);
  const K = await env.texkit?.();
  globalThis.__tileStream = !!K?.streamSurface && O.stream !== false;
  return { face: richMaps(env).face, ...macroMaps(globalThis.__tileStream, O.mid) };
}
function baseCfg(env, base) {
  const G = globalThis.__cfg || {},
    c = isObj(env.ctx?.cfg) ? env.ctx.cfg : {};
  return Object.assign(
    {},
    base.defaults || {},
    ...[env.all?.tiles, G.outside?.tiles, G.outside?.parts?.tiles, c.tiles, G.tiles].filter(isObj),
  );
}
export function wgsl(env) {
  const base = env.mods?.tiles,
    O = settings(env, true);
  if (!usable(base) || !O.dense) return '';
  const cfg = baseCfg(env, base);
  const code = String((typeof base.wgsl === 'function' ? base.wgsl({ ...env, cfg }) : base.wgsl) || '');
  const own = typeof cfg.satin === 'number';
  const baseDulls =
    (isObj(base.alts) && !!base.alts.duller) || (own && +cfg.satin > +(base.defaults?.satin ?? 1) + 0.01);
  const step = O.duller ? 1 : 0;
  const satin = clamp(typeof O.satin === 'number' ? O.satin : (own ? 0 : 1) + (baseDulls ? 0 : step), 0, 2.5);
  const edgeDull = clamp(
    satin + (baseDulls && typeof O.satin !== 'number' ? step : 0) + (own ? 0.5 * cfg.satin : 0),
    0,
    3,
  );
  return x13h4Code(
    (() => {
      return hookCode(code, { ...cfg, wear: clamp(+(env.wear ?? 1), 0, 2) }, base.SUB, {
        ...O,
        satin,
        edgeDull,
        errors: O.errors || ERRORS,
        code0: base.CODE0,
      });
    })(),
  );
}
export function dense(d) {
  const base = d.mods?.tiles,
    O = settings(d, true);
  if (!usable(base) || !O.dense || O.clay === 'old') return;
  if (d.strength !== undefined) O.strength = clamp(+d.strength || 0, 0, 3);
  buildLive(d, base, O);
}
