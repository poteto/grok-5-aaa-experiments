export const DROP2 = { fireStyle: 'soft', fireCheap: 0, fireFast: 1, steam: 1, softLook: {}, grade: {} };

const soft = () => import('./fire/soft/index.js');
const FIRES = { soft };
export const pickFire = (s) => (Object.hasOwn(FIRES, s) ? FIRES[s] : null);

export function tune(O, U) {
  if (O.fireCheap) O.fireOpts = { ...O.fireOpts, cheap: 1 };
  if (O.fireFast !== undefined && O.fireOpts && O.fireOpts.fast === undefined)
    O.fireOpts = { ...O.fireOpts, fast: O.fireFast };
}

export function tuneFire(O, U, fire) {
  if (!fire || fire.meta?.style !== 'soft') return;
  const T = { ...(O.softLook || {}) };
  if ((O.steam ?? 1) !== 1) T.xStm = (T.xStm ?? fire.look?.xStm ?? 3) * O.steam;
  O.fireLook = { ...O.fireLook, ...T, ...(U.fireLook || {}) };
}
