//
//
//
//
//
//
import * as A from './loco.js';
import * as B0 from './freight.js';
import * as C0 from './cars.js';
import * as W0 from '../wear/freight/index.js';
import { legacy } from '../haul/load/legacy.js';
const B = legacy(B0, 'freight'),
  C = legacy(C0, 'cars'),
  W = legacy(W0, 'wear');
import { WEAR } from '../../../lib/wear/switch.js';
const WF = WEAR.freight ? [W] : [];
import * as HU from '../haul/core/surf.js';
const MODS = [A, B, C, ...WF, HU];
//
const TRANSFER = ['train-loco-light.bin', 'train-freight-light.bin'];
TRANSFER.push(HU.lightFile);
import { readContainer } from '../container.js';
import { ASSETS } from '../../../parts.js';
export async function heroTransfer(ctx, base) {
  const names = [...new Set([...MODS.map((m) => m.transfer), ...TRANSFER].filter((n) => n && ASSETS.includes(n)))];
  if (!base || !names.length) return base;
  const meta = Float32Array.from(base(0, Float32Array)),
    over = {};
  for (const n of names) {
    try {
      const b = await ctx.loadAsset(n, true);
      if (!b) continue;
      const S = await readContainer(b),
        m = S(0, Float32Array);
      for (let v = 0; v < meta.length / 8; v++)
        if (m[v * 8 + 4]) {
          meta.set(m.subarray(v * 8, v * 8 + 8), v * 8);
          over[v + 1] = S;
        }
    } catch (e) {
      console.warn('train: transfer override unavailable', e?.message || e);
    }
  }
  return (i, T) => (i === 0 ? meta : (over[i] || base)(i, T));
}
export const heroLoad = (ctx, dev) =>
  Promise.all(
    MODS.map((m) =>
      Promise.resolve()
        .then(() => m.load?.(ctx, dev))
        .catch((e) => {
          console.warn('train: baked assets unavailable', e?.message || e);
          return null;
        }),
    ),
  );
export function heroHook(k, o, loco) {
  const q = { ...o, loco };
  return (o.far ? MODS : [loco ? A : B, ...(loco ? [] : [C, ...WF, HU])]).map((m) => m[k]?.(q) || '').join('\n');
}
