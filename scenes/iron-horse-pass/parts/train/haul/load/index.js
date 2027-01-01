//
//
//
//
import './carpack.js';
import { shareMips, texStats } from './texload.js';
import { legacyCheck, resetLegacy, legacyStats, undo } from './legacy.js';
import { applyLite, liteStats } from './lite.js';
export { haulLiteTable } from './lite.js';

export const stats = (globalThis.__haulLoad = { tex: texStats, legacy: legacyStats, lite: liteStats });
let C = null;

/*                                   */
export function haulTextures(ctx, make, dev) {
  C = ctx;
  resetLegacy();
  applyLite(ctx);
  return shareMips(ctx, make, dev);
}

const drop = (A, x) => {
  const i = A.indexOf(x);
  if (i >= 0) A.splice(i, 1);
};

/* 
                                                                                                       
                                                                           
                                            
 */
export async function haulCheck(meshes, cloth, T) {
  try {
    const r = await legacyCheck(meshes, cloth);
    if (!r) return;
    const { G, made, list, bind, keep, rigBuf } = T,
      dev = C.device,
      E = C.engine;
    const sw = new Map(
      r.more.flatMap((h) => {
        (h.res || []).forEach(keep);
        return h.bindings.map((b) => [b.entry.binding, b.entry]);
      }),
    );
    bind.entries = bind.entries.map((e) => sw.get(e.binding) || e);
    const g0 = dev.createBindGroup({
      layout: G.bindGroupLayout,
      entries: [
        ...list.map(([binding, , , resource]) => ({
          binding,
          resource: binding || !rigBuf ? resource : { buffer: rigBuf },
        })),
        ...bind.entries,
      ],
    });
    const all = [...new Set([...made, ...(E?.drawables || []).filter((d) => d.bindGroup === G.bindGroup)])].filter(
      (h) => h.bindGroup === G.bindGroup,
    );
    for (const h of all) h.bindGroup = g0;
    G.bindGroup = g0;
    if (!r.names.length || !E?.pending || !E.bgl) return;
    for (const dr of all) {
      if (!dr.code || !dr.job) continue;
      const code = undo(dr.code, r.names);
      if (code === dr.code) continue;
      const { label, topology, cullMode, layer, vertexBuffers, bindGroupLayout, depthWrite } = dr;
      const o = C.addDrawable({
        label,
        topology,
        cullMode,
        layer,
        vertexBuffers,
        bindGroupLayout,
        depthWrite,
        bindGroup: g0,
        code,
        castsStaticShadow: false,
        castsDynamicShadow: false,
        draw() {},
      });
      drop(E.drawables, o);
      drop(E.pending, o.job);
      const job = Promise.all([dr.job.catch(() => {}), o.job])
        .then(() => {
          if (o.pipe && dr.pipe) {
            dr.pipe = o.pipe;
            dr.code = code;
          }
        })
        .catch((e) => console.warn('train: haul load', e?.message || e));
      dr.job = job;
      E.pending.push(job);
    }
  } catch (e) {
    console.warn('train: haul load check', e?.message || e);
  }
}
