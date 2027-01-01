import { createResolver, HOST, TAA } from './taa.js';
import { createMeshes, lodChain } from './meshes.js';
import { createGeo } from '../geo/index.js';
import { createShadeCache } from './shadecache.js';
import { createFine } from '../fine/index.js';

export const config = { scale: 1, jitter: 16, temporal: true, near: 0.5 };

export const params = {
  'perf.lodBias': { value: 1, min: 0.25, max: 4, reset: false },
  'perf.taaKeep': { value: TAA.keep, min: 0.5, max: 0.98 },
  'perf.taaSharpen': { value: TAA.sharpen, min: 0, max: 1 },
};

function orderDraws(E) {
  const P = E.passes;
  if (!Array.isArray(P)) return;
  const draws = P.filter((p) => p.kind === 'draw' && p.stage === 'opaque');
  if (P.some((p) => p.stage === 'opaque' && p.kind !== 'draw')) return;
  const lo = Math.min(0, ...draws.map((p) => p.order)),
    hi = Math.max(0, ...draws.map((p) => p.order)),
    span = hi - lo + 1;
  for (const p of draws) {
    if (p.name.startsWith('creature/')) p.order = lo - span + (p.order - lo);
    else if (p.name === 'world/terrain') p.order = hi + 1;
  }
  P.sort((a, b) => a.st - b.st || a.order - b.order);
}

export async function init(E) {
  const { g } = E,
    cfg = { ...TAA },
    M = createMeshes(E);
  const K =
    E.ctx?.options?.noShadeCache || !E.device
      ? null
      : (E.shadeCache = createShadeCache(E, E.ctx?.options?.shadeCache || {}));
  if (K)
    E.pass({
      stage: 'postOpaque',
      name: 'perf/shade',
      order: -200,
      run(enc, f) {
        K.run(enc, f);
      },
    });
  E.fine = createFine(E);
  const GEO = createGeo(E);
  const R = await createResolver(g, E.wgsl(), HOST, cfg, undefined, (E.perfConfig?.scale ?? config.scale) === 1);
  let distort = null,
    ordered = false;
  E.pass({
    stage: 'pre',
    name: 'perf/cull',
    order: 50,
    prof: { skip: false },
    run(enc) {
      M.cull(enc);
    },
  });
  E.pass({
    stage: 'postOpaque',
    name: 'perf/motion',
    order: -100,
    run(enc, f) {
      R.encodeMotion(enc, f.ping);
    },
  });
  E.pass({
    stage: 'resolve',
    name: 'perf/taa',
    run(enc, f) {
      R.encodeResolve(enc, f.ping);
    },
  });
  const exposure = E.lightConfig?.exposure || 1;
  const host = (d) => d && { code: E.wgsl(...(d.parts || [])) + '\n' + d.wgsl + '\n', bind: d.bind };
  return {
    features: {
      lod: true,
      instanceAttrs: true,
      dynamic: true,
      customSurface: true,
      chunks: true,
      motion: true,
      distortion: true,
    },
    taa: cfg,
    resolver: R,
    batches: M.batches,
    addMeshes: M.addMeshes,
    buildLods: lodChain,
    get motion() {
      return R.motion;
    },
    setDistortion(d) {
      distort = d;
    },
    shadeCache: K,
    upscaler: () => (R.upscale ? R.upscale(host(distort)) : false),
    ready: () => Promise.all([M.ready(), R.compile(host(distort))]),
    loaded: M.loaded,
    resetHistory() {
      K?.reset();
    },
    resize(T) {
      M.resize(T);
      K?.resize(T);
      R.resize({
        w: T.w,
        h: T.h,
        ow: T.outW,
        oh: T.outH,
        color: T.color,
        depth: T.depth,
        vel: T.vel,
        resolved: T.resolved,
      });
    },
    update(f) {
      if (!ordered) {
        ordered = true;
        orderDraws(E);
      }
      const p = f.params || {};
      if (p['perf.taaKeep'] !== undefined) cfg.keep = p['perf.taaKeep'];
      if (p['perf.taaSharpen'] !== undefined) cfg.sharpen = p['perf.taaSharpen'];
      M.setLodScale(1 / (p['perf.lodBias'] || 1));
      M.update(f);
      const T = f.T || E.T;
      R.update((f.jitter[0] * 2) / T.w, (-f.jitter[1] * 2) / T.h, !f.historyValid, exposure, !f.continuous);
    },
    stats: () => ({
      ...(GEO && { geo: GEO.stats() }),
      scale: E.perfConfig?.scale ?? config.scale,
      batches: M.batches.length,
      instances: M.batches.reduce((a, b) => a + b.count, 0),
      meshMB: +(M.batches.reduce((a, b) => a + b.bytes, 0) / 1048576).toFixed(1),
      ...(E.fine && { fine: E.fine.stats() }),
      ...(K && { shadeCache: K.parts.length, shadeCacheMB: Math.round((K.bytes || 0) / 1048576) }),
    }),
    dispose() {
      E.fine?.dispose();
      K?.dispose();
      M.dispose();
      R.dispose();
      GEO?.dispose();
    },
  };
}
