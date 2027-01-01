import { FL_WGSL, FL_MAP } from '../film/light/api.js';
export const KEY_WGSL = FL_WGSL;
export const KEY_MAP = FL_MAP;

function route(n, a, code, label) {
  const p = a[0],
    raw = `${n}Raw(${a.join(', ')})`;
  if (n === 'sunShadowCheap') {
    if (code.includes('fn hostLandVis(') && !code.includes('fn landSnow('))
      return `flKeyFast(${p}) * flLiftC(${p}, ${raw})`;
    if (/^(fx|snowair|plume|clods)/.test(label) || code.includes('fn openSun(') || code.includes('fn fxShadowSoft('))
      return `flMedia(${p}, ${raw})`;
    return `flKeyFast(${p}) * flLiftF(${p}, ${raw})`;
  }
  if (n === 'sunShadow') return `flKeyFast(${p}) * ${raw}`;
  if (n === 'sceneShadow') return `keyVisCoat(${p}) * flLiftF(${p}, ${raw})`;
  if (n === 'cShadow') return `flKeyFast(${p}) * flLiftF(${p}, ${raw})`;
  return null;
}
export const KEY_SITES = {
  route,
  splice: [
    [
      'textureStore(dstV, g.xy, vec4f(s / 8.0));',
      's = max(s, 8.0 * flHunt(p)) * keyVisCoat(p); textureStore(dstV, g.xy, vec4f(s / 8.0));',
    ],
  ],
  lift: { fn: 'flLift', sites: ['cShadow', 'sunShadowCheap', 'sceneShadow'], by: { sunShadowCheap: 'flLiftC' } },
  shield: [['const LAND_ROCK', 'fn baseGrad(']],
  skip: [
    'flTap',
    'flCasc',
    'flSunVisCheap',
    'flSunVis',
    'flVolVis',
    'flGVis',
    'flLift',
    'flLiftC',
    'flLiftF',
    'flMedia',
  ],
};
