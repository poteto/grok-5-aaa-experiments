import { KINDS } from './regions.js';
import './bake.js';
import { kindOf } from './find.js';
export { addRegion, KINDS, boxOf } from './regions.js';
export * from './bake.js';
export { LOD_SHADE } from './material.js';
export { kindOf };

const engineOf = (x) => x?.engine || x;
const tuneOf = (x) => engineOf(x)?.options?.tune || engineOf(x)?.opts?.tune || x?.tune || {};
export const shadeOn = (x) => {
  const t = tuneOf(x);
  return [t.j8, t.j8_heir, t.j8_heir_shade, t.j8_shade].every((v) => v == null || v === '' || +v !== 0);
};

export default {
  async materials(M, E) {
    if (!shadeOn(E) || !E?.renderer) return;
    const { link } = await import('../hook.js');
    const { install } = await import('./install.js');
    const job = install.start(E);
    if (!link.ORDER) {
      (await job)?.attach();
      return;
    }
    const i = link.ORDER.findIndex((e) => e[0] === 'j8shade');
    if (i >= 0) link.ORDER.splice(i, 1);
    link.ORDER.push([
      'j8shade',
      {
        afterLoad: async (e) => {
          if (e === E) await install.finish(E, job);
        },
      },
    ]);
  },
};
