const DEFAULT_ROUTE = [
  [-2.5, -0.35],
  [-1.6, -0.15],
  [-0.85, 0.05],
  [-0.2, 0.17],
  [1.2, 0.0],
  [3.05, -0.43],
];

export function fromLayout(L, o = {}) {
  const height = o.height || L.height;
  const route = o.route || DEFAULT_ROUTE;
  const impact = o.impact || [-0.2, 0.17, height(-0.2, 0.17)];
  const track =
    o.track ||
    DEFAULT_ROUTE.map((p, i) => [
      [0, 2.5, 6.8, 7.95, 13, 15][i],
      p[0],
      height(p[0], p[1]) + 0.3,
      p[1],
      i === 2 || i === 3 ? 1.5 : 0.6,
    ]);
  const leap = o.leap || [6.8, 8.2];
  let views = o.views;
  if (!views) {
    views = [];
    for (const s of L.shots || []) {
      const mk = (c, k) => ({
        id: s.id,
        position: c.position || s.position,
        target: c.target || s.target,
        fovY: c.fovY || s.fovY,
        t0: s.t0,
        t1: s.t1,
        k,
        pan: s.follow ? 0.3 * s.follow : 0,
      });
      views.push(mk(s, 0));
      if (s.to) views.push(mk(s.to, 1));
    }
  }
  for (const v of views)
    if (!v.watch) {
      v.watch = track
        .filter((q) => q[0] >= v.t0 - 0.3 && q[0] <= v.t1 + 0.3)
        .map((q) => [q[1], q[2], q[3], 0.75, q[4]]);
      if (v.t1 > leap[0] && v.t0 < leap[1])
        for (const q of track)
          if (q[0] >= leap[0] - 0.5 && q[0] <= leap[1] + 0.3)
            v.watch.push([q[1], q[2], q[3], 1.0, Math.max(1.6, q[4] || 0), 1]);
      if (!v.watch.length && v.t1 <= track[0][0] + 0.5) {
        const q = track[0];
        v.watch.push([q[1], q[2], q[3], 0.75, 0.6]);
      }
    }
  const trees = [...(o.trees || [])],
    logs = [...(o.logs || [])],
    rocks = [...(o.rocks || [])];
  for (const h of L.heroes || []) {
    const k = String(h.kind || '').toLowerCase(),
      size = h.size || 1;
    if (/^(opening|vista|gap|clearing|window|view|grove|stand|event)/.test(k)) continue;
    if (Math.hypot(h.x, h.z) > 150 || h.inHeight) continue;
    if (/tangle|brushpile|deadwood/.test(k)) {
      rocks.push({ x: h.x, z: h.z, r: Math.min(1.5, size * 0.35) });
      continue;
    }
    if (/log|fallen|trunk-down|deadfall/.test(k)) {
      if (!o.logs) logs.push({ x: h.x, z: h.z, L: size, ang: h.rot || 0, r: 0.2 });
    } else if (/birch|pine|spruce|larch|tree|snag|willow|aspen/.test(k)) {
      if (!o.trees || !trees.some((t) => Math.hypot(t.x - h.x, t.z - h.z) < 1.5))
        trees.push({ x: h.x, z: h.z, r: clampR(size), h: size });
    } else if (/rock|erratic|boulder|stone|outcrop|stump|root/.test(k) && size < 12)
      rocks.push({ x: h.x, z: h.z, r: h.radius || size * 0.5 });
  }
  const ice = L.ICE_Y ?? L.iceY ?? L.waterY ?? L.WATER_Y ?? L.meta?.waterY;
  const bare =
    o.bare || ((x, z, y, c) => (ice != null && y < ice + 0.25) || (c.water || 0) > 0.5 || (c.ice || 0) > 0.5);
  const flora = o.flora || floraOf(L);
  const clumps = (Array.isArray(L.clumps) ? L.clumps : [])
    .map((c) =>
      Array.isArray(c)
        ? { x: c[0], z: c[1], r: c[2] || 1 }
        : c && { x: c.x, z: c.z, r: c.r || c.radius || 1, kind: c.kind },
    )
    .filter((c) => c && Number.isFinite(c.x) && Number.isFinite(c.z));
  const VS = [];
  const takeV = (v) => {
    if (Array.isArray(v)) v.forEach(takeV);
    else if (v && typeof v === 'object' && typeof v.at === 'function' && !VS.includes(v)) VS.push(v);
  };
  for (const k of Object.keys(L)) if (/vista|opening/i.test(k)) takeV(L[k]);
  for (const s of Array.isArray(L.shots) ? L.shots : []) if (s) takeV(s.vista);
  const mkV = (L2) => (x, z, y) => {
    let c = 99;
    for (const V of L2) {
      const m = +V.at(x, z) || 0;
      if (m < 0.3) continue;
      let top = typeof V.ceiling === 'function' ? V.ceiling(x, z) - y : 0.7;
      if (top !== top) top = 0.7;
      c = Math.min(c, Math.max(0.7, top) + (1 - m) * 2);
    }
    return c;
  };
  const vista = VS.length ? mkV(VS) : null;
  const VN = VS.filter((V) => V === L.vista || /hunt/.test(V.shot || '') || (!V.shot && VS.length === 1)),
    opening = VN.length ? mkV(VN) : vista;
  return {
    clumps,
    vista,
    opening,
    height,
    cover: o.cover || L.cover,
    rock: o.rock || L.rock,
    sun: o.sun || L.sun.dir,
    views,
    route,
    impact,
    trees,
    logs,
    rocks,
    bare,
    room: o.room,
    seed: o.seed || 1,
    windAz: o.windAz ?? 0.5,
    center: [impact[0], impact[1]],
    flora,
  };
}
const clampR = (s) => Math.min(0.6, Math.max(0.1, s * 0.012));

export const floraOf = (L) =>
  L.flora ||
  (/karel|finn|abisko|troms|scandinav|subarctic|saimaa/.test(JSON.stringify(L.meta || {}).toLowerCase())
    ? 'boreal'
    : 'altai');
