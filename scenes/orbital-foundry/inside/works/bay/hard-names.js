import { MATS, NAMES } from './mats.js';
export const HARD_NAMES = {
  footPlate: 'gold',
  toeBar: 'gold',
  gripPad: 'rubber',
  holdY: 'railY',
  jamb: 'frame',
  milled: 'mach',
};
export const HARD_MARK = 0.25;

const mark = (n) => (n === 'toeBar' ? 0.125 : HARD_MARK);
const own = Object.keys(HARD_NAMES).filter((n) => MATS.get(HARD_NAMES[n]) && !MATS.get(n));
if (own.length) {
  const first = NAMES.length,
    { id, get, table, fallback } = MATS,
    idx = {};
  own.forEach((n, i) => {
    idx[n] = first + i;
    NAMES.push(n);
  });
  const row = (n) => {
    const r = [...get(HARD_NAMES[n])];
    r[5] += mark(n);
    return r;
  };
  MATS.id = (n) => idx[n] ?? id(n);
  MATS.get = (n) => (n in idx ? row(n) : get(n));
  MATS.fallback = (n) => fallback(n in idx ? HARD_NAMES[n] : n);
  MATS.table = (over = {}) => {
    NAMES.length = first;
    let a;
    try {
      a = table(over);
    } finally {
      NAMES.push(...own);
    }
    const b = new Float32Array(a.length + own.length * 8);
    b.set(a);
    own.forEach((n, i) => {
      const k = id(HARD_NAMES[n]) * 8,
        o = a.length + i * 8;
      b.set(a.subarray(k, k + 8), o);
      b[o + 7] += mark(n);
    });
    return b;
  };
}
