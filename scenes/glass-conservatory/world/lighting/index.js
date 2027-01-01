import { bakeGI, createBakeCompiler, bakeObjects } from './bake/bake.js';
import { L } from '../layout.js';
import * as bakes from '../../fast/bakes/index.js';
import * as traced from './traced.js';
import { setup as engMSetup } from '../../engine/up/movers/index.js';

export function lightingOptions() {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  const o = {};
  for (const [k, v] of q) if (k.startsWith('l.')) o[k.slice(2)] = v !== '' && !isNaN(+v) ? +v : v;
  return o;
}

export const DEFAULTS = {
  voxelSize: 0.25,
  probeSpacing: 0.8,
  probeBaseY: 0.35,
  rays: 128,
  bounceRays: 64,
  bounces: 3,
  aoRadius: 1.5,
  foliageTransmit: 0.5,
  foliageScatter: 0.5,
  shadow: { softness: 1.0, pcss: 1, maxRadius: 12, foliage: 1, normalOffset: 1.0, planeBias: 1.0, searchRadius: 0.25 },
};

export default {
  name: 'lighting',
  setup(ctx) {
    const engine = ctx.engine,
      opts = { ...DEFAULTS, ...lightingOptions(), ...(engine.options.lighting || {}) };
    if (opts.gi === 0) return;
    const compile = () => {
      const C = (engine.lightingCompiler = createBakeCompiler(engine)),
        prev = engine.onModuleBuilt;
      engine.onModuleBuilt = (n) => {
        try {
          C.prepare(opts);
        } catch (e) {}
        prev?.(n);
      };
      engine.preheatGI = (list) => {
        const skip = opts.skipModules || ['butterflies', 'atmosphere', 'lighting'];
        C.add(list.filter((o) => !skip.includes(o.module)));
      };
    };
    if (engine.traced) {
      engine.traced.job?.then((S) => {
        if (!S && !engine.lightingBake) compile();
      });
      return;
    }
    if (!bakes.expect(engine, 'gi')) {
      compile();
      return;
    }
    let open = true;
    engine.bakes.closeGI = () => {
      open = false;
    };
    bakes
      .get(engine, 'gi')
      .then((S) => {
        if (!S && open) compile();
      })
      .catch(() => {});
  },
  async build(ctx) {
    const engine = ctx.engine;
    const r = engine.renderer;
    const opts = { ...DEFAULTS, ...lightingOptions(), ...(engine.options.lighting || {}) };
    r.env.shadow = { ...DEFAULTS.shadow, ...(r.env.shadow || {}), ...(opts.shadow || {}) };
    if (opts.shadows === 0) r.env.shadowStrength = 0;
    let current = null;
    const bake = async (extra = {}) => {
      r._writeFrame({ position: [0, 1.6, 10], target: [0, 2, 0], fovY: 1 }, 0);
      const t0 = performance.now();
      const o = { layout: L, ...opts, ...extra };
      let res = null;
      if (!current && engine.traced) {
        res = await traced.load(engine, o.during);
        if (res && engine.bakes) engine.bakes.graded = { tex: res.probeTex, key: '', brick: null };
      }
      if (!res) r.env.giStrength = 1.65;
      if (!res && !current && bakes.expect(engine, 'gi')) {
        const objs = bakeObjects(r, o);
        let tris = 0;
        for (const b of objs) tris += (b.indexCount / 3) * b.instCount;
        res = await bakes.gi(engine, o, objs.length, tris);
      }
      engine.bakes?.closeGI?.();
      const compiler = engine.lightingCompiler;
      engine.lightingCompiler = null;
      if (!res) {
        if (engine.bakes) engine.bakes.graded = engine.bakes.meter = engine.bakes.bounce = null;
        res = await bakeGI(engine, { ...o, compiler });
      }
      current = res;
      r.cache = res.cache
        ? { tex: res.cache, min: res.bounds.min, size: res.dims.map((d) => d * res.vs), vs: res.vs }
        : null;
      r.setProbes({ texture: res.probeTex, min: res.pmin, spacing: res.spacing, dims: res.pdims });
      engine.lightingStats = {
        bakeMs: Math.round(performance.now() - t0),
        ...res.T,
        probes: res.nprobes,
        voxels: res.nvox,
        tris: res.triTotal,
        probeDims: res.pdims,
      };
      engine.lightingBake = res;
      return res;
    };
    let fogBefore = null;
    const setDebug = (mode) => {
      r.env.debugView = mode | 0;
      if (!r.post) return;
      if (r.env.debugView && fogBefore === null) {
        fogBefore = r.post.fogEnabled;
        r.post.fogEnabled = false;
      } else if (!r.env.debugView && fogBefore !== null) {
        r.post.fogEnabled = fogBefore;
        fogBefore = null;
      }
    };
    engine.lighting = { rebake: bake, setEnabled: (on) => r.setProbesEnabled(on), setDebug, options: opts };
    return {
      objects: [],
      finalizeOrder: 100,
      noMaterialDraw: true,
      hostsCpuWork: opts.gi !== 0,
      async finalize(ctx, during) {
        if (opts.gi === 0) {
          if (opts.debug) setDebug(opts.debug);
          return;
        }
        try {
          await bake({ during });
        } catch (e) {
          console.error('lighting: GI bake failed, falling back to unoccluded sky ambient:', (e && e.message) || e);
          r.setProbes(null);
        }
        if (opts.debug) setDebug(opts.debug);
        await engMSetup(engine, r);
        if (engine.lightingStats) console.log('lighting bake', JSON.stringify(engine.lightingStats));
      },
      dispose() {
        current = null;
      },
    };
  },
};
