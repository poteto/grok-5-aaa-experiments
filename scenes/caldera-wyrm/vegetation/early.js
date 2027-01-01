const CELL = 64;

function buckets(sets, reach) {
  const map = new Map();
  for (const A of sets)
    for (let o = 0; o < A.length; o += 16) {
      const x = A[o],
        y = A[o + 1],
        z = A[o + 2],
        h = A[o + 3],
        r = reach(A, o);
      const k = (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;
      let b = map.get(k);
      if (!b) map.set(k, (b = { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], r: 0 }));
      const p = [x, y, z];
      for (let i = 0; i < 3; i++) {
        b.lo[i] = Math.min(b.lo[i], p[i]);
        b.hi[i] = Math.max(b.hi[i], p[i] + (i === 1 ? h * 1.1 : 0));
      }
      b.r = Math.max(b.r, r);
    }
  return [...map.values()].map((b) => ({
    c: b.lo.map((v, i) => (v + b.hi[i]) / 2),
    e: Math.hypot(...b.lo.map((v, i) => (b.hi[i] - v) / 2)),
    r: b.r,
    lo: b.lo,
    hi: b.hi,
  }));
}

export function scheduleForest(E, cull, draw, sets, models) {
  const P = E.passes;
  if (!Array.isArray(P) || E.ctx?.options?.noForestOrder) return null;
  const sort = () => P.sort((a, b) => a.st - b.st || a.order - b.order);
  const find = (n) => P.find((p) => p.name === n);
  const reach = (A, o) => (models[A[o + 7]]?.radius || 1) * A[o + 3] * A[o + 6] + 3;
  const B = buckets(sets.filter(Boolean), reach);
  const sun = E.lightConfig.sun,
    l = Math.hypot(...sun) || 1,
    f = sun.map((v) => -v / l),
    fl = Math.hypot(f[0], f[2]) || 1;
  const r = [-f[2] / fl, 0, f[0] / fl],
    w = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
  const A = E.light?.contactArea;
  const touched =
    !!A &&
    B.some(
      (b) =>
        b.hi[0] + b.r > A.c[0] - A.size / 2 &&
        b.lo[0] - b.r < A.c[0] + A.size / 2 &&
        b.hi[2] + b.r > A.c[1] - A.size / 2 &&
        b.lo[2] - b.r < A.c[1] + A.size / 2 &&
        b.lo[1] - b.r < A.y + 16 &&
        b.hi[1] + b.r > A.y - 16,
    );
  const relight = find('light/relight'),
    shadows = find('light/shadows');
  const can =
    !touched &&
    relight &&
    shadows &&
    relight.stage === cull.stage &&
    shadows.stage === cull.stage &&
    E.light?.castReach;
  const home = cull.order,
    early = can ? Math.min(...P.filter((p) => p.st === cull.st).map((p) => p.order)) - 1 : home;
  if (can) {
    relight.order = early - 1;
    sort();
  }
  let frames = 0;
  const t = find('world/terrain'),
    ground = t && t.st === draw.st && !P.some((p) => p.st === draw.st && p.kind !== 'draw') ? t : null;
  const reached = (scale) => {
    const V = E.light.castReach();
    if (!V) return false;
    for (const b of B) {
      const m = V.radius + b.e + b.r * scale + (scale > 1 ? 40 * (scale - 1) : 0) + 2,
        x = b.c[0] - V.center[0],
        y = b.c[1] - V.center[1],
        z = b.c[2] - V.center[2];
      if (Math.abs(dot(r, x, y, z)) < m && Math.abs(dot(w, x, y, z)) < m && Math.abs(dot(f, x, y, z)) < V.depth / 2 + m)
        return true;
    }
    return false;
  };
  return {
    stats: { early: 0, late: 0 },
    update(scale = 1) {
      if (ground && ground.order >= draw.order) {
        draw.order = ground.order + 0.5;
        sort();
      }
      if (!can) return;
      const go = ++frames > 4 && !reached(scale),
        o = go ? early : home;
      this.stats[go ? 'early' : 'late']++;
      if (cull.order !== o) {
        cull.order = o;
        sort();
      }
    },
  };
}
