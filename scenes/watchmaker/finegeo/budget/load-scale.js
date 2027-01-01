export function loadFollower(src, factor, { cost, getAdded } = {}) {
  let own = 0,
    last = 0;
  return () => {
    const f = typeof factor === 'function' ? factor() : factor;
    if (!(f > 1)) return (last = 0);
    let base = 0;
    if (typeof src === 'number') base = src;
    else if (typeof src === 'function') base = src();
    else if (src) {
      if (cost != null) base = typeof cost === 'function' ? cost(src.q) : cost;
      else base = src.expectedMs?.() ?? 0;
      if (!(base > 0)) {
        const m = src.measuredMs ?? src.stats?.().measuredMs ?? 0;
        if (m > 0) {
          const est = Math.max(0.5, m - (getAdded ? getAdded() : last));
          own = own ? own + (est - own) * 0.02 : est;
        }
        base = own;
      }
    }
    return (last = Math.max(0, (f - 1) * base));
  };
}
