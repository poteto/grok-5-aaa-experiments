const HZ = 10;

export function still(code) {
  const used = (code || '').match(/\bu\.\w+(\.\w+)?/g) || [];
  return (
    used.length > 0 &&
    used.every((k) => /^u\.(lw|sw\.y|alb)\b/.test(k)) &&
    !/\b(liveAt|defA|defB|hAll|bodyVis|cacheAt|fA|fB|cache)\b/.test(code)
  );
}
export function keeper(r, on, stats, code) {
  const ok = still(code);
  if (!ok && on()) console.warn('[sps1] keep: the wide gather reads more than its window, left as is');
  let key = '',
    tick = -1,
    at = 0;
  stats.kept = 0;
  stats.solved = 0;
  return {
    hold(f, wide, rays, full, far) {
      if (!ok || !on()) {
        key = '';
        return false;
      }
      const L = r.sun.dir,
        t = f.time;
      const k =
        wide[0] +
        ',' +
        wide[1] +
        ',' +
        rays +
        ',' +
        L[0] +
        ',' +
        L[1] +
        ',' +
        L[2] +
        ',' +
        (f.cam?.shotId ?? '') +
        ',' +
        (far || 0);
      const n = Math.floor(t * HZ + 1e-4);
      const hold = !full && f.historyValid !== false && k === key && n === tick && t >= at;
      if (hold) {
        stats.kept++;
        return true;
      }
      key = k;
      tick = n;
      at = t;
      stats.solved++;
      return false;
    },
    drop() {
      key = '';
    },
  };
}
