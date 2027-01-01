//
import { add, sub, mul, mad, dot, cross, norm, clamp, len, dist, fromMat, toL } from './math.js';

const DEF = {
  ship: { x0: -26, x1: 26, r: 4.5, noseX: 9 },
  hatch: { x: 6.5, th: 50, w: 1.2, len: 1.5, depth: 2.6 },
  bay: { x: 0.5, th: 55, w: 1.4, len: 1.8, depth: 0.5 },
  foot: { x: 1.9, th: 58, h: 0.35 },
  rails: [
    { id: 'fwd', from: [7.6, 63], to: [4.6, 63], h: 0.12 },
    { id: 'aft', from: [2.8, 67], to: [-1.0, 67], h: 0.12 },
    { id: 'sill', from: [5.6, 41], to: [7.4, 41], h: 0.12 },
  ],
};

export function site(layout) {
  const M = layout || {},
    L = M.L || M.LAYOUT || M.layout || M.default || M;
  const ship = { ...DEF.ship, ...(L.ship || {}) };
  const radius =
    typeof M.radius === 'function'
      ? M.radius
      : typeof L.radius === 'function'
        ? L.radius
        : ship.noseArc
          ? (x) => {
              const R0 = ship.r,
                RHO = ship.noseArc,
                TIP = ship.tipR || 0.8,
                CY = R0 - RHO,
                DC = Math.sqrt((RHO - TIP) ** 2 - CY ** 2),
                X0 = ship.x1 - (DC + TIP),
                XJ = X0 + (DC * RHO) / (RHO - TIP);
              if (x <= X0) return R0;
              if (x <= XJ) {
                const d = x - X0;
                return Math.sqrt(RHO * RHO - d * d) + CY;
              }
              const d = Math.min(TIP, x - (X0 + DC));
              return Math.sqrt(Math.max(0, TIP * TIP - d * d));
            }
          : (x) => {
              const { r, noseX, x1 } = ship;
              if (x <= noseX) return r;
              const l = x1 - noseX,
                rho = (r * r + l * l) / (2 * r),
                d = Math.min(x - noseX, l);
              return Math.max(0, Math.sqrt(rho * rho - d * d) + r - rho);
            };
  const normal = (th) => {
    const a = (th * Math.PI) / 180;
    return [0, Math.cos(a), Math.sin(a)];
  };
  const hull = (x, th, h = 0) => {
    const n = normal(th),
      r = radius(x) + h;
    return [x, n[1] * r, n[2] * r];
  };
  const thOf = (p) => (Math.atan2(p[2], p[1]) * 180) / Math.PI;
  const heightOf = (p) => Math.hypot(p[1], p[2]) - radius(p[0]);
  const upAt = (p) => norm([0, p[1], p[2]]);
  const hatch = { ...DEF.hatch, ...(L.hatch || {}) },
    bay = { ...DEF.bay, ...(L.bay || {}) },
    foot = { ...DEF.foot, ...(L.foot || {}) };
  const rails = (Array.isArray(L.rails) ? L.rails : DEF.rails).map((r) => ({
    ...r,
    a: r.a || hull(r.from[0], r.from[1], r.h ?? 0.12),
    b: r.b || hull(r.to[0], r.to[1], r.h ?? 0.12),
  }));
  const holes = [hatch, bay].map((o) => ({
    x: o.x,
    th: o.th,
    hx: (o.len || 1.5) / 2,
    hs: (o.w || 1.2) / 2,
    depth: o.depth || 0.5,
  }));
  const inHole = (x, th, pad = 0) =>
    holes.find(
      (o) =>
        Math.abs(x - o.x) < o.hx + pad &&
        Math.abs((((((th - o.th + 540) % 360) - 180) * Math.PI) / 180) * ship.r) < o.hs + pad,
    );
  /*                                                            */
  const collide = (X, q, m) => {
    const x = X[q],
      y = X[q + 1],
      z = X[q + 2],
      r = Math.hypot(y, z),
      R = radius(x) + m;
    if (r >= R || r < 1e-6 || x < ship.x0 || x > ship.x1) return 0;
    const o = inHole(x, (Math.atan2(z, y) * 180) / Math.PI, -m);
    let lim = R;
    if (o) {
      lim = R - o.depth;
      if (r >= lim) return 0;
    }
    //
    if (out.room) {
      const l = toL(out.room.F, [x, y, z]),
        { min, max } = out.room;
      if (l[0] > min[0] && l[0] < max[0] && l[1] > min[1] && l[1] < max[1] + 0.35 && l[2] > min[2] && l[2] < max[2])
        return 0;
    }
    X[q + 1] = (y * lim) / r;
    X[q + 2] = (z * lim) / r;
    return lim - r;
  };
  const rail = (id) => rails.find((r) => r.id === id);
  /*                           */
  const onRail = (r, p) => {
    const d = sub(r.b, r.a),
      u = clamp(dot(sub(p, r.a), d) / (dot(d, d) || 1));
    return mad(r.a, d, u);
  };
  const out = {
    L,
    ship,
    radius,
    normal,
    hull,
    thOf,
    heightOf,
    upAt,
    hatch,
    bay,
    foot,
    rails,
    rail,
    onRail,
    holes,
    inHole,
    collide,
    slot: null,
    room: null,
    ties: [],
  };
  const vec = (v) => (v && v.length === 3 && typeof v[0] === 'number' ? Array.from(v) : null);
  /*                                                                             */
  out.adopt = (ship, anchors, mod) => {
    try {
      const A = { ...(anchors || {}), ...(ship?.anchors || {}) };
      let slot = A.baySlot || A.slot;
      if (!slot && mod?.baySlot) slot = mod.baySlot(L);
      if (slot?.matrix?.length === 16) out.slot = fromMat(slot.matrix);
      const sp = ship?.airlockSpace;
      if (sp?.matrix?.length === 16 && (sp.room || sp.clear))
        out.room = { F: fromMat(sp.matrix), ...(sp.room || sp.clear) };
      const more = [];
      const take = (r, id) => {
        if (!r || typeof r !== 'object') return;
        const a = vec(r.a) || vec(r.from) || vec(r[0]),
          b = vec(r.b) || vec(r.to) || vec(r[1]);
        if (a && b) {
          if (dist(a, b) > 0.15) more.push({ id: r.id || id, run: r.run || r.id || id, a, b });
          else out.ties.push(a);
        } else {
          const p = vec(r) || vec(r.position) || vec(r.at) || vec(r.p) || vec(r.point);
          if (p) out.ties.push(p);
        }
      };
      for (const k of ['handrails', 'rails', 'handholds', 'holds', 'tetherPoints', 'tetherAnchors', 'ties'])
        for (const src of [ship?.[k], A[k]]) if (Array.isArray(src)) src.forEach((r, i) => take(r, k + i));
      for (const r of ship?.equipment?.tethers || []) take(r, 'tie');
      for (const [k, r] of Object.entries(A))
        if (/^(rail|hold|handhold|tether|tie)[-_.]/i.test(k)) take(r, k.replace(/^rail-/, ''));
      if (more.length) {
        //
        const runs = rails.slice();
        rails.length = 0;
        for (const r of more)
          if (
            !rails.some((q) => dist(q.a, r.a) < 0.02 && dist(q.b, r.b) < 0.02) &&
            !(r.id === r.run && more.some((q) => q !== r && q.run === r.id))
          )
            rails.push(r);
        out.runs = runs;
      }
    } catch (e) {
      console.warn('[soft] ship anchors:', e.message);
    }
    return out;
  };
  out.rail = (id) =>
    rails.find((r) => r.id === id) || out.runs?.find((r) => r.id === id) || rails.find((r) => r.run === id);
  return out;
}
