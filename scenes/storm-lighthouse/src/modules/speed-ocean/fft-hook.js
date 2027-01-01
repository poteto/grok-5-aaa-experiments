import { createLeanFFT, chopReaders, slope8Decode } from './fft.js';
import { ENABLED } from './switch-lean-fft.js';
const on = (o) => {
  const v = o?.speedOcean,
    l = String(o?.off || '').split(',');
  return (
    ENABLED &&
    !(
      v === false ||
      v === 'off' ||
      v === 'false' ||
      v === '0' ||
      v === 0 ||
      String(v || '')
        .split(',')
        .includes('-fft') ||
      l.includes('speed-ocean') ||
      l.includes('speed-ocean-fft')
    )
  );
};
export function fftPlan(dev, surface, emit, grid, bands, options) {
  const readers =
    on(options) &&
    dev.limits.maxStorageTexturesPerShaderStage >= 8 &&
    dev.limits.maxComputeWorkgroupStorageSize >= 16384 &&
    grid === 256 &&
    bands === 4
      ? chopReaders(surface, emit)
      : null;
  const plan = { readers, surface, slopeFormat: 'rgba16float', decode: slope8Decode };
  if (readers && !/\bslopeT\b/.test(emit)) {
    const d = slope8Decode(surface);
    if (d) {
      plan.surface = d;
      readers.slope8 = true;
      plan.slopeFormat = 'rgba8unorm';
    }
  }
  plan.create = (own, cfg) => (readers ? createLeanFFT(dev, own, { ...cfg, ...readers }) : null);
  return plan;
}
