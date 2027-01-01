import { DEFAULT_VERTEX } from '../engine/shaders/materials.js';
import { S } from './materials/hard.js';
import { BARK } from './materials/bark.js';
import { LEAF } from './materials/leaf.js';
import { withOptics } from './materials/leafoptics.js';
import { FAR } from './materials/far.js';
import { bladeMaterial } from './materials/bladesmat.js';
import { applyMapped } from './materials/mapped/index.js';
export function makeMaterials(detail, veins, surf, mapped) {
  const M = {};
  for (const [k, w] of Object.entries(S))
    M[k] = {
      kind: 'custom',
      name: k,
      wgsl: w,
      ...(surf[k] ? { tex0: surf[k].c, tex1: surf[k].n } : { tex0: detail }),
      noMerge: false,
    };
  M.bark = { kind: 'custom', name: 'bark', wgsl: BARK, tex0: detail };
  M.leaf = {
    kind: 'custom',
    name: 'leaf',
    wgsl: withOptics(LEAF),
    tex0: detail,
    tex1: veins,
    doubleSided: true,
    noMerge: true,
    translucentShadow: true,
  };
  M.blade = M.bladecut = bladeMaterial(detail);
  M.far = {
    kind: 'custom',
    name: 'far',
    wgsl: FAR,
    tex0: detail,
    doubleSided: true,
    noMerge: true,
    translucentShadow: false,
  };
  M.glass = { kind: 'glass', params: [0.9, 0.95, 0.9, 0.03, 0.05, 0.04, 0.1, 0.05, 1, 0.5, 0, 0, 0, 0, 0, 0] };
  M.water = { kind: 'water', params: [0.02, 0.03, 0.02, 0.6, 0.05, 0.02, 1, 0, -0.5, -0.3, 2, 0, 0, 0, 0, 0] };
  return applyMapped(M, mapped);
}
export { DEFAULT_VERTEX };
