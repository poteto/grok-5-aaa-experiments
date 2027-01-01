import { bed as b0, opened } from './plants-bed-b0.js';
import { bed as b1 } from './plants-bed-b1.js';
import { bed as b2 } from './plants-bed-b2.js';
export * from './plants-bed-b0.js';

export function bed(plants, env, o = {}, sites = []) {
  return opened([b0, b1, b2].reduce((p, f, i) => f(p, env, o.passes?.[i] || {}, sites), plants));
}
