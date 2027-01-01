import { loadWear, aheadWear } from './kit.js';
import floor from './floor.js';
import masonry from './masonry.js';
import wood from './wood.js';
import glass from './glass.js';
import rock from './rock.js';
import { LAYERS_B, SLOT_B } from './b/index.js';
import { knobsFor, guard } from './bkit.js';
import { GEN_OWNER } from './b/gens.js';
import { naveSurfaces, naveTextures, naveReplaces, naveOff, naveActive } from './nave/index.js';
import { NAVE_GEN_OWNER } from './nave/gens.js';
import { j8Textures } from '../../j8/nave/host.js';

export const LAYERS = { floor, masonry, wood, glass, rock };
const on = (t, k, l) => (t['srf_' + k] ?? (l.off ? 0 : 1)) !== 0;
const cache = new WeakMap();
export const active = (engine) => {
  if (engine && cache.has(engine)) return cache.get(engine);
  const t = engine?.options?.tune || {};
  if (t.srf === 0) return [];
  const B =
    t.srfb === 0
      ? []
      : Object.entries(LAYERS_B)
          .map(([k, l]) => [k, l, SLOT_B[k]])
          .filter(([k, l]) => on(t, k, l) && Object.keys(l).length && !naveOff(engine).has(k));
  const drop = new Set([...B.flatMap(([, l]) => l.replaces || []), ...naveReplaces(engine)]);
  const L = [
    ...Object.entries(LAYERS)
      .filter(([k, l]) => on(t, k, l) && !drop.has(k))
      .map(([, l]) => l),
    ...B.map(([k, l, i]) => guard(k, l, i)),
  ];
  if (engine) cache.set(engine, L);
  return L;
};
export default {
  ahead(engine) {
    aheadWear([...active(engine).flatMap((l) => l.textures || []), ...naveTextures(engine), ...j8Textures(engine)]);
    for (const { p } of naveActive(engine)) p.ahead?.(engine);
  },
  async env(engine, r) {
    const L = active(engine),
      t = engine.options?.tune || {};
    r.srf = new Float32Array(16);
    for (let k = 0; k < 8; k++) {
      if (t['k' + k] != null) r.srf[k] = t['k' + k] - 1;
      if (t['d' + k] != null) r.srf[8 + k] = t['d' + k];
    }
    r.srfB = new Float32Array(192);
    r.srfBuf = r.ext?.find((e) => e.binding === 37)?.resource.buffer;
    r.srfBDirty = true;
    r.srfSet = (i, v) => {
      r.srfB[i] = v;
      r.srfBDirty = true;
      if (r.srfBuf) engine.device.queue.writeBuffer(r.srfBuf, 0, r.srfB);
    };
    for (const [k, v] of Object.entries(t)) {
      const q = /^b(\d+)$/.exec(k);
      if (q && +q[1] < 192) r.srfB[+q[1]] = v;
    }
    engine.srf = {
      knobs: (i) => knobsFor(r, i),
      engine,
      r,
      tune: t,
      tex: await loadWear(engine.device, r, [
        ...L.flatMap((l) => l.textures || []),
        ...naveTextures(engine),
        ...j8Textures(engine),
      ]),
    };
    await naveSurfaces.env(engine, r);
  },
  async materials(M, engine) {
    for (const l of active(engine)) await l.materials?.(M, engine.srf);
    await naveSurfaces.materials(M, engine);
  },
  async prepare(parts, ctx) {
    const t = ctx.engine?.options?.tune || {};
    parts = parts.filter((p) => {
      const o = GEN_OWNER[p.gen];
      return !o || (t.srf !== 0 && t.srfb !== 0 && on(t, o, LAYERS_B[o]));
    });
    for (const l of active(ctx.engine))
      if (l.prepare) parts = (await l.prepare(parts, { ...ctx, ...ctx.engine.srf })) || parts;
    const live = new Set(naveActive(ctx.engine).map((x) => x.n));
    parts = parts.filter((p) => !NAVE_GEN_OWNER[p.gen] || live.has(NAVE_GEN_OWNER[p.gen]));
    return naveSurfaces.run('prepare', parts, ctx);
  },
  object(p, o, engine) {
    for (const l of active(engine)) if (o && l.object) o = l.object(p, o, engine);
    return naveSurfaces.object(p, o, engine);
  },
  async build(ctx) {
    const R = [];
    for (const l of active(ctx.engine))
      if (l.build) {
        const x = await l.build({ ...ctx, ...ctx.engine.srf });
        if (x) R.push(x);
      }
    R.push(...(await naveSurfaces.build(ctx)));
    if (!R.length) return null;
    return {
      objects: R.flatMap((x) => x.objects || []),
      update: (t) => R.forEach((x) => x.update?.(t)),
      ...(R.some((x) => x.finalize)
        ? {
            finalize: async (c) => {
              for (const x of R) await x.finalize?.(c);
            },
          }
        : {}),
      dispose: () => R.forEach((x) => x.dispose?.()),
    };
  },
  async afterLoad(engine, r) {
    await naveSurfaces.afterLoad(engine, r);
  },
};
