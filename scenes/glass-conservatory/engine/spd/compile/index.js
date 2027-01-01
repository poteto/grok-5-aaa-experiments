import { PLAN } from './plan.js';
import { installShare } from './share.js';

export function spdGroups(r, until, G) {
  if (globalThis.__spdRecord || r.opts?.tune?.spd_share === 0 || !Object.keys(PLAN.weight).length) return false;
  return installShare(r, until, PLAN, G);
}
