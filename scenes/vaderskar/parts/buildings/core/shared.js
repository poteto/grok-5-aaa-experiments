import { TX_WGSL } from './vktex/wgsl.js';

export { TX_WGSL };

export async function textures(dev, ctx) {
  if (ctx && ctx.textures && ctx.textures.version) return ctx.textures;
  throw new Error('no texture loader');
}

export async function library(dev, ctx, ids, o = {}) {
  if (!ids.length) return null;
  throw new Error('no material library');
}
export const rawMaterial = (ctx, id, o) => Promise.reject(new Error('no material library'));
export const libraryCode = (lib, binding) => '';
export const libraryCloth = (lib, binding) => '';
