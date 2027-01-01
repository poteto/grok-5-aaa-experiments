import { compilePlan, makeView, Selector } from './select.js';
export { build, createScene } from './gpu.js';
export { buildPlan, runJob, BUILD_DEFAULTS } from './build.js';
export { simplifyLevels } from './simplify.js';
export { DECODERS } from './format.js';
export { compilePlan, makeView, Selector };

export function worldMeshes(world) {
  const list = world.meshes.filter((m) => m.geo.ni > 0 && m.geo.nv > 0),
    total = list.reduce((s, m) => s + m.geo.nv, 0),
    vertices = new Uint8Array(total * 32);
  let o = 0;
  const meshes = list.map((m) => {
    const g = m.geo;
    vertices.set(g.b.subarray(0, g.nv * 32), o * 32);
    const e = {
      bytes: vertices.subarray(o * 32, (o + g.nv) * 32),
      nv: g.nv,
      idx: g.idx.subarray(0, g.ni),
      offset: o,
      vb: 0,
      inst: m.inst || null,
      shadow: m.shadow !== false,
      maxDist: m.lod || 0,
      fixed: !!(m.soft || m.noLod),
      tag: m,
    };
    o += g.nv;
    return e;
  });
  return { meshes, vertices };
}
