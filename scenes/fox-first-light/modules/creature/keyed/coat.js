import * as C0 from '../../forge/groomk/coat.js';
const L = [C0];
export const groomEdit = (...a) => {
  for (const c of L) c.groomEdit?.(...a);
};
export const coatEdit = (...a) => {
  for (const c of L) c.coatEdit?.(...a);
};
export const groomParams = Object.assign({}, ...L.map((c) => c.groomParams || {}));
export const look = Object.assign({}, ...L.map((c) => c.look || {}));
export const preload = () => Promise.all(L.map((c) => c.preload?.()));
