import { CULL } from '../../../../sprays/wgsl.js';
import { SPRAY_F } from '../../../../sprays/kit.js';

const AT = 'if (big > U.k.w) { lod = 2u; }';
export function earlier(src, lo, hi, px) {
  if (!src.includes(AT)) return null;
  return src.replace(
    AT,
    `if (big > select(U.k.w, min(U.k.w, ${px.toFixed(1)}), i >= ${lo}u && i < ${hi}u)) { lod = 2u; }`,
  );
}
export function sprayRange(recs, rec) {
  let lo = 0;
  for (const r of recs) {
    if (r === rec) return [lo, lo + rec.sprays.length / SPRAY_F];
    lo += r.sprays.length / SPRAY_F;
  }
  return null;
}

export function attach(engine, range, px) {
  const C = engine.canopy;
  if (!C || !range || !C.ready || !C.cbg) return;
  const src = earlier(CULL, range[0], range[1], px);
  if (!src) return;
  const d = C.d,
    r = C.r,
    V = GPUShaderStage.COMPUTE;
  const layout = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: V, buffer: {} },
      ...[1, 2, 3, 4, 5].map((binding) => ({
        binding,
        visibility: V,
        buffer: { type: binding === 1 || binding === 5 ? 'read-only-storage' : 'storage' },
      })),
    ],
  });
  const mine = d
    .createComputePipelineAsync({
      layout: d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, layout] }),
      compute: { module: d.createShaderModule({ code: src, label: 'cover.cull' }), entryPoint: 'main' },
    })
    .catch((e) => {
      console.warn('cover outline skipped: ' + e.message);
      return null;
    });
  C.ready = Promise.all([C.ready, mine]).then(([, p]) => {
    if (p) {
      C.pCull = p;
      if (globalThis.coverStats) globalThis.coverStats.outline = px;
    }
  });
}
