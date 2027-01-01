import { fastSurface } from './surface.js';
import { ENABLED } from './switch-surface-skips.js';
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
        .includes('-surface') ||
      l.includes('speed-ocean') ||
      l.includes('speed-ocean-surface')
    )
  );
};
export const surfaceHook = (src, o) => (on(o) ? fastSurface(src).code : src);
