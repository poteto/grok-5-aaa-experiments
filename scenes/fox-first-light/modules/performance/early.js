import { trimHook } from './snowtrim.js';
import { shelf } from '../../engine/compile.js';

export async function create(ctx) {
  ctx.renderer.subjectFirst = ctx.options.subjectFirst !== false;
  if (ctx.options.snowTrim !== false) trimHook(ctx.renderer.device);
  if (ctx.options.earlyGpu === false) return null;
  const r = ctx.renderer,
    dev = r.device,
    seed = ctx.seed || 1;
  const { resolveModules, MODULES } = await import('../registry.js');
  const now = new Map(await resolveModules()),
    orig = new Map(MODULES);
  const kept = (n) => now.has(n) && now.get(n) === orig.get(n);
  const jobs = [];
  if ((kept('splats') || (ctx.options.perfLoad && now.has('splats'))) && ctx.options.splatUndergrowth)
    jobs.push(import('../splats/core.js').then((m) => shelf.put(r, 'core', true, () => m.createCore(ctx))));
  if (kept('fx'))
    jobs.push(
      Promise.all([import('../fx/noise.js'), import('../fx/cloud.js'), import('../fx/ambient.js')]).then(
        ([N, C, A]) => {
          const k = seed * 101 + 7,
            noise = shelf.put(dev, 'noise', k, () => N.makeNoiseVolumes(dev, k));
          shelf.put(r, 'ambient', seed, () => A.createAmbient(r, seed));
          shelf.put(r, 'cloud', noise, () => C.createCloudRenderer(r, noise));
        },
      ),
    );
  if (kept('snow'))
    jobs.push(
      import('../terrain/detail.js').then((m) => {
        const k = seed * 31 + 7,
          d = [...r.sun.dir];
        shelf.put(dev, 'detail', k + ':' + d.join(), () => m.buildDetailTextures(dev, k, d));
      }),
    );
  await Promise.all(jobs);
  return null;
}
