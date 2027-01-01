import { J8 } from './list.js';
const val = (v) => (v == null || v === '' ? null : +v);
export function entries(tune = {}) {
  if (val(tune.j8) === 0) return [];
  return J8.filter(
    (e) => e && val(tune['j8_' + e.team]) !== 0 && (val(tune[`j8_${e.team}_${e.part}`]) ?? (e.off ? 0 : 1)) !== 0,
  );
}
export const keyOf = (e) => `${e.team}_${e.part}`;

export function report(engine, e) {
  const R = (engine.j8 ||= {});
  return (R[keyOf(e)] ||= { removed: 0, added: 0 });
}
