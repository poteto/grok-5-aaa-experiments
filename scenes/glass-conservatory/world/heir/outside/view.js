import * as LOOKS from '../../focus/light/grade/looks.js';

export const VIEW = {
  air: { ext: 0.0025, start: 10, outMax: 0.35, outAmb: 0.15 },
  tone: { gain: 0.8, con: 1.35, pivot: 0.8, sat: 1.15, north: 0 },
};

const pick = (o, tune) =>
  Object.fromEntries(
    Object.entries(o).map(([k, v]) => [k, typeof tune['out_' + k] === 'number' ? tune['out_' + k] : v]),
  );
export const toneOf = (tune) => pick(VIEW.tone, tune || {});

export function applyView(tune = {}) {
  const o = pick(VIEW.air, tune),
    parts = Object.values(LOOKS).filter((v) => v && typeof v === 'object' && v.air && typeof v.air === 'object');
  for (const p of parts) for (const k in o) if (p === parts[0] || k in p.air) p.air[k] = o[k];
  return o;
}
