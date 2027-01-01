import * as S from './sim.js';
import { state } from './look.js';
export * from './sim.js';

export function build(scene, ...a) {
  const L = state.now;
  L?.built(scene, a[1]);
  const W = S.build(scene, ...a);
  if (L && W && typeof W === 'object') owner.set(W, L);
  return W;
}
export function run(W, ...a) {
  const R = S.run(W, ...a);
  owner.get(W)?.ran(R, W);
  return R;
}
const owner = new WeakMap();
