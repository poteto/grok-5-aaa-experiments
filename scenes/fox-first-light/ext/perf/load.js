import { canAside, start } from './aside.js';
import { bodyKey } from './standin.js';
import * as body from '../../modules/creature/slot.js';

export function startLoad(ctx) {
  const o = ctx.options;
  if (!canAside(o)) return;
  if (body.BODY && !['legacy', 'proxy'].includes(o.body) && o.isolate !== false && !o.hero?.ownHost)
    start('body', 'body', { seed: ctx.seed || 1, form: o.fox?.form }, bodyKey(ctx.seed, o.fox?.form));
}

export async function finishLoad() {}
