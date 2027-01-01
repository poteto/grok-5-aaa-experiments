// Hands the controller's context to warm.js and reports its counters.
const live = (cfg, o) => !o?.capture && !o?.noWarm && cfg?.opt?.warm !== false && cfg?.opt?.warm !== 'off';
import { page } from './warm.js';

export function setup(ctx) {
  if (live(ctx.cfg, ctx.opts)) page.ctx = ctx;
}
export function dispose(ctx) {
  if (page.ctx === ctx) page.ctx = null;
}

export function stats() {
  const s = globalThis.__warm;
  return s ? JSON.parse(JSON.stringify(s)) : undefined;
}
