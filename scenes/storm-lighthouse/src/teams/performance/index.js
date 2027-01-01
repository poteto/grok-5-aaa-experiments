import { register as registerVolumetrics } from './volumetrics/index.js';
import { build, createScene, worldMeshes } from './geometry/index.js';
import { startStationGeometry } from './geometry/station.js';

export default {
  modules: [],
  disable: [],
  setup(engine, profile) {
    const perf = (engine.services.perf = { profile: profile.name });
    registerVolumetrics(engine);
    perf.geometry = { build, createScene, worldMeshes, startStation: startStationGeometry };
  },
};
