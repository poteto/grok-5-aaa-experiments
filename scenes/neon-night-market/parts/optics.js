const optOf = (S) => S && S.opts && S.opts.optics;

export async function world(S) {
  const o = optOf(S);
  if (o === 0 || o === false || o === '0' || !S.stall2 || typeof GPUDevice === 'undefined') {
    if (globalThis.__optics) {
      const H = globalThis.__optics;
      H.on = false;
      H.lay = H.grp = H.scene = null;
    }
    return;
  }
  try {
    const M = await import('./optics/main.js');
    const cfg =
      typeof o === 'number'
        ? { strength: o }
        : typeof o === 'string' && !isNaN(+o)
          ? { strength: +o }
          : o && typeof o === 'object'
            ? o
            : {};
    if (M.install(S, cfg))
      S.optics = {
        info: M.STATE.info,
        set: (v) => M.STATE.set(typeof v === 'number' ? { strength: v } : v),
        cfg: () => M.STATE.cfg,
      };
  } catch (e) {
    console.warn('optics: unavailable (' + (e.stack || e) + ')');
  }
}
