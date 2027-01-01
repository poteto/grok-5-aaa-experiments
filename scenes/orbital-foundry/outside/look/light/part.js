//
import { describe } from './scene.js';
export const SHOTS = {};
export async function build(ctx, rec, S) {
  if (S.light === false) return {};
  rec.lightScene = describe(ctx, rec, S.light || {});
  //
  const G = globalThis.__cfg || {},
    c = ctx.cfg || {};
  const asked = [G.alt, G.outsideLook?.alt, G.outside?.alt, G.skinAlt, G.skin?.alt, c.alt, c.skin?.alt].flatMap((v) =>
    v == null ? [] : [].concat(v).join(',').split(','),
  );
  const mir = [G.mirror, G.skin?.mirror, G.outside?.mirror, G.outside?.skin?.mirror, c.mirror].some(
    (m) => m && m.duller === true,
  );
  if (mir || asked.some((a) => /^\s*(alt-)?duller\s*$/i.test(a))) rec.lightScene.finish = 'duller';
  return {};
}
export async function create(device, c, view) {
  return null;
}
