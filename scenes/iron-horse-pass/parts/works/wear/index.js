//
import { WEAR } from '../../../lib/wear/switch.js';
import { takeTrack } from './take.js';
import { drawTrack } from './draw.js';
import { dressPoles } from './poles.js';
import { takeHut } from './hut.js';
import { drawAscent } from '../ascent/index.js';

export function wearTrack(ctx, B) {
  drawAscent(ctx, B);
  if (!WEAR.track || ctx.baking || ctx.quality === 'ref' || !B.P.lib?.matWGSL) return null;
  const T = takeTrack(B.W, B.E, B.line);
  if (!T || T.ties.length < 2) return null;
  dressPoles(B.W);
  T.hut = takeHut(B.W, B.E);
  const d = (ctx.wearTrack = drawTrack(ctx, T, B.P.lib.matWGSL(ctx, [])));
  ctx.track?.(d.ready);
  return d;
}
