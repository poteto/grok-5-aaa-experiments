export const CRAG = {
  hero: false,
  coast: true,
  debris: true,
  mat: false,
  stone: false,
  surf: true,
  spray: true,
  waveScale: 1,
};

export function cragConfig(opts = {}) {
  const o = opts.crag,
    c = { ...CRAG };
  if (o === false || o === 0 || o === 'off') for (const k in c) if (typeof c[k] === 'boolean') c[k] = false;
  if (o && typeof o === 'object') Object.assign(c, o);
  if (opts.waveScale !== undefined) c.waveScale = +opts.waveScale;
  try {
    const q = new URLSearchParams(globalThis.location?.search || '');
    if (q.has('waveScale')) c.waveScale = +q.get('waveScale');
    if (q.get('crag') === '0') for (const k in c) if (typeof c[k] === 'boolean') c[k] = false;
  } catch (e) {}
  return c;
}
