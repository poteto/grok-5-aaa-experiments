export const EFFECTS = {
  surfaceRelief: true,
  surfaceWaves: true,
  surfaceTune: true,
  windowEdge: true,
  shaftRoots: true,
  causticNet: 0.7,
  causticReach: 0.7,
  causticColour: 0.7,
  edgeBlend: true,
  coralVariety: true,
  coralTips: true,
};
export const SAVINGS = { vertexShade: true, coralFirst: true, earlyShadow: true, halfResWater: true, leanMips: true };

const ALL = { ...EFFECTS, ...SAVINGS };
export const XTRFX = { ...ALL };

export function parseXtrfx(v) {
  if (!v) return {};
  if (typeof v !== 'string') return v;
  const o = {};
  for (const part of v.split(',').filter(Boolean)) {
    const [k, s = '1'] = part.split(/[:=]/);
    o[k.trim()] = /^(off|false|no)$/i.test(s) ? false : /^(on|true|yes)$/i.test(s) ? true : Number(s);
  }
  return o;
}
export function setXtrfx(v) {
  const o = parseXtrfx(v);
  Object.assign(XTRFX, ALL);
  for (const [g, set] of [
    ['effects', EFFECTS],
    ['savings', SAVINGS],
  ])
    if (o[g] !== undefined) for (const k in set) XTRFX[k] = o[g] ? ALL[k] || true : false;
  for (const k in o) {
    if (k in ALL) XTRFX[k] = o[k];
    else if (k !== 'effects' && k !== 'savings') console.warn('unknown xtrfx switch:', k);
  }
  return XTRFX;
}
export const fxOn = (k) => !!XTRFX[k];
export const fxGain = (k) => (typeof XTRFX[k] === 'number' ? Math.max(0, Math.min(2, XTRFX[k])) : XTRFX[k] ? 1 : 0);

if (globalThis.location?.search) setXtrfx(new URLSearchParams(location.search).get('xtrfx'));
