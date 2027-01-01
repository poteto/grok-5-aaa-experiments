import { installLive, SHADE } from './live.js';
import { finder } from './find.js';
import { regionsOf } from './regions.js';
import { LOD_SHADE } from './material.js';

export function settings(t = {}) {
  const o = {};
  for (const k in SHADE) {
    const v = t['j8_shade_' + k];
    if (v != null && Number.isFinite(+v)) o[k] = +v;
  }
  const a = +t.j8_shade;
  if (t.j8_shade != null && a > 0) o.amount = a;
  return o;
}

export async function attach(E, F) {
  const r = E.renderer,
    t0 = performance.now(),
    find = finder(E, r);
  find.scan(true);
  F.find = find;
  F.scan = () => find.scan();
  F.held = () => !!E.j8scene?.before || !!r.lod?.view;
  const st = ((E.j8 ||= {}).heir_shade ||= { removed: 0, added: 0 });
  Object.assign(st, { objects: find.count, regions: regionsOf(r).length, findMs: Math.round(performance.now() - t0) });
  if (st.regions) F.warm?.();
  E.j8shadeLive = F;
  E.loadLog?.push(`j8 shade: ${find.count} objects, ${st.regions} regions, ${st.findMs} ms`);
  return F;
}

export const install = {
  start(E) {
    const r = E.renderer;
    if (E.only || !r.post?.mk || !(E.options?.tune?.j8_shade > 0)) return Promise.resolve(null);
    r.lodShade ||= LOD_SHADE;
    const t0 = performance.now();
    const job = installLive(r, settings(E.options?.tune), r.post, true).then(
      (F) =>
        F &&
        Object.assign(F, {
          compileMs: Math.round(performance.now() - t0),
          attach: () => {
            F.attachNow();
            return attach(E, F);
          },
        }),
    );
    job.catch(() => {});
    return job;
  },
  async finish(E, job) {
    try {
      const t0 = performance.now(),
        F = await job;
      if (F) {
        const wait = Math.round(performance.now() - t0);
        await F.attach();
        Object.assign(E.j8.heir_shade, { waitMs: wait, gpuMB: +(F.bytes / 1e6).toFixed(1) });
      }
    } catch (e) {
      ((E.j8 ||= {}).heir_shade ||= {}).error = String(e?.message || e);
      if (E.options?.tune?.hstrict) throw e;
      console.warn('j8 shade skipped: ' + (e?.stack || e));
    }
  },
};
