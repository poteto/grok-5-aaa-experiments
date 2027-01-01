import { buildSprays } from './sprays.js';
export const groveJob = (j) => buildSprays(j.spec, j.sunEl, j.opt || {});
export const groveTransfers = (r) => [r.buf];
