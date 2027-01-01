import { arm } from './wokfire/setup.js';

export function scene(S) {
  arm(S);
  const K = S.kitchen;
  if (K && K.O && K.user?.ladleClear === undefined) K.O.ladleClear = 0;
}
export function world(S) {
  arm(S);
}
