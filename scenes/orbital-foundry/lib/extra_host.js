import { SLOTS } from '../outside/look/shader.js';
const at = (n) => SLOTS.indexOf(n) * 4;
const BX = at('bx'),
  SUN = at('sun'),
  DR = at('drift'),
  F0 = at('far0'),
  F3 = at('far3');
export const cost = [0.45, 0.85];
export const weight = 2;

export const tune = [
  [1.4, 0.9, 2.5, 1, 4, 0.2, 2, 0.3, 0.2, 0, 0, 0],
  [1.4, 0.9, 3.2, 1, 5, 0.5, 2, 0.3, 0.3, 0, 0, 0],
];
export function drift(f, U, o) {
  const V = globalThis.__outsideLook?.views;
  if (!V || F0 < 0 || F3 < 0 || BX < 0 || SUN < 0 || DR < 0) return false;
  const v = V[f.shot?.id];
  if (!v || v.gone) return false;
  const q = v.earth?.shots?.[v.i];
  if (!q || q.world || !q.track || !q.U || !q.K || q.U[F0] < 0.5 || v.now?.().earth === false) return false;
  const E = q.U,
    k = q.K.speed * (f.t - f.tPrev);
  for (let i = 0; i < 12; i++) U[o + i] = E[BX + i];
  U[o + 7] = E[F0 + 1];
  U[o + 11] = E[F0 + 2];
  U[o + 12] = E[SUN + 3];
  U[o + 13] = E[F0 + 3];
  U[o + 14] = E[F3];
  U[o + 16] = q.track[0] * k;
  U[o + 17] = q.track[1] * k;
  U[o + 18] = E[DR + 2];
  U[o + 19] = E[DR + 3];
  return true;
}
