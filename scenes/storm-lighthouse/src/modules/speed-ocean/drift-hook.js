import { fastDrift } from './drift.js';
import { ENABLED } from './switch-drift-lod.js';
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
        .includes('-drift') ||
      l.includes('speed-ocean') ||
      l.includes('speed-ocean-drift')
    )
  );
};
export const driftHook = (src, o) => (on(o) ? fastDrift(src).code : src);
