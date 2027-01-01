import { exposureAt } from './clouds.js';
import { setupTrim } from './trim.js';
import { SHOTS } from '../shots.js';
import lighting, { lightingOptions } from './index.js';
import { Meter } from '../../engine/light/exposure.js';
import { cameraAt, DURATION } from '../camera.js';
import { stirAt } from './motion.js';
import { windowGuide } from './windows.js';
import { buildSky } from '../sky.js';
import { SUN_DIR, WORLD_BOUNDS } from '../sunlayout.js';
import * as plan from '../sunlayout.js';
import { start as startTraced } from './traced.js';
import { start as startBakes } from '../../fast/bakes/index.js';
export default {
  env(engine, r) {
    startBakes(engine);
    startTraced(engine);
    r.env.glassSun = [0.84, 0.875, 0.86, 1];
    buildSky(r, SUN_DIR);
    r.env.exposure = 0.38;
    r.env.giStrength = 1.0;
    r.env.giSat = 1.0;
    r.env.farDim = 0.8;
    engine.options.lighting = {
      bounds: WORLD_BOUNDS,
      voxelSize: 0.2,
      probeSpacing: 0.5,
      probeBaseY: 0.25,
      aoRadius: 1.0,
      rays: 256,
      bounceRays: 96,
      bounces: 4,
      ...(engine.options.tune?.vs ? { voxelSize: engine.options.tune.vs, probeSpacing: engine.options.tune.ps } : {}),
      ...(engine.options.lighting || {}),
    };
    engine.dynShadowWindow = { center: [-0.8, 0.5, -0.8], radius: 4.5 };
    r.shadows.liveWanted = lightingOptions().live !== 0;
  },
  setup: (ctx) => lighting.setup?.(ctx),
  build: (ctx) => lighting.build(ctx),
  async afterLoad(engine, r) {
    if (r.shadows.liveWanted)
      r.setupLiveShadows(engine.liveShadowGain || (lightingOptions().live === 1 ? stirAt : () => 1));
    const w = engine.dynShadowWindow;
    if (engine.dynShadowWindows) r.setupDynamicShadowWindows(engine.dynShadowWindows);
    else if (w) {
      const sun = r.env.sunDir,
        off = (a, b) => {
          const q = a.map((v, k) => v - b[k]),
            s = q[0] * sun[0] + q[1] * sun[1] + q[2] * sun[2];
          return Math.sqrt(Math.max(0, q[0] ** 2 + q[1] ** 2 + q[2] ** 2 - s * s));
        };
      r.followDynamicShadows(windowGuide(w, plan.SITES, cameraAt, DURATION, off), w);
    }
    if (r.probeInfo && r.renderView && lightingOptions().meter !== 0) {
      const t0 = performance.now();
      try {
        r.meter = await Meter.make(r, cameraAt, DURATION, engine.meterOptions, engine.bakes?.meter);
        engine.loadLog?.push(`lighting.meter: ${(performance.now() - t0).toFixed(0)} ms`);
      } catch (e) {
        console.warn('lighting: metering off:', e.message);
      }
      if (engine.bakes) engine.bakes.meter = null;
    }
    setupTrim(r, SHOTS, plan.SITES);
    const T = engine.options.tune || {};
    r.cloudsOn = T.clouds !== 0;
    r.cloudGain = T.cloudgain ?? 1;
    r.stormWet = T.wet ?? 1;
    r.rainGain = T.raink ?? 1;
    if (T.storm != null) r.stormHold = T.storm;
    if (r.cloudsOn) r.stormExposure = (t) => exposureAt(t, T, r.stormHold);
  },
};
