import { leafSource } from './leaf.js';
import { bakeLeafAtlas } from '../skin/bake.js';

let src = null;
const isFig = (p) => {
  const E = p.geometry?.extra;
  if (p.mat !== 'leaf' || p.material || p.name !== 'drop-leaf' || !E) return false;
  for (let i = 0; i < E.length; i += 4)
    if (Math.floor(E[i] + 0.005) === 1 && Math.floor(E[i + 2] + 0.0001) === 7) return true;
  return false;
};

export function figLeaves(acts, base, from, device, tex) {
  let mat = null;
  for (const a of acts || []) {
    if (a.data?.meta?.owned) continue;
    if (!base || !from || !device || !a.parts?.some(isFig)) continue;
    if (!mat) {
      const wgsl = leafSource(from, 1);
      if (!wgsl) {
        console.warn('fig leaf layer skipped');
        return;
      }
      mat = { ...base, name: 'folfigleaf', wgsl, tex1: tex || bakeLeafAtlas(device), doubleSided: true, noMerge: true };
    }
    a.parts = a.parts.map((p) => (isFig(p) ? { ...p, material: mat } : p));
  }
}

export default {
  materials(M) {
    src = M.leaf?.folSrc ? null : M.leaf?.wgsl;
  },
  prepare(parts, ctx) {
    const e = ctx.engine;
    if (src && e?.mats?.leaf && !e.mats.leaf.folSrc) figLeaves(e.acts, e.mats.leaf, src, e.device);
    return parts;
  },
};
