import * as S from './site.js';
import { survey } from './survey.js';
import { gather } from './stock.js';
import { roomAt } from '../plant/world.js';
import { clamp, rng, aboutUp } from '../plant/util.js';

export function composer(G, o = {}) {
  const t0 = performance.now(),
    W = survey(G),
    r = rng(o.seed || 7),
    stock = gather(G);
  const stats = {
    surveyMs: Math.round(performance.now() - t0),
    placed: 0,
    refused: 0,
    removed: 0,
    tris: 0,
    saved: 0,
    by: {},
    marks: [],
  };
  const views = ['clearing', 'perch', 'doorway'].map((n) => S.view(n));
  const guards = [];
  const blooms = W.standing
    .filter((p) => p.kind === 'flower' && !p.s.patch)
    .map((p) => [p.root[0], p.root[2], Math.min(0.5, p.radius * 0.8), p.root[1] + p.height])
    .concat(W.flowers);
  const show = (x, y, z, rad) => {
    for (const V of [views[0], views[2]]) {
      const q = V.see(x, y, z);
      if (q[2] < 2 || Math.abs(q[0]) > 1.05 || Math.abs(q[1]) > 1.05) continue;
      const wx = rad / (q[2] * V.tx),
        wy = (rad * 0.8) / (q[2] * V.ty);
      guards.push(V.win([q[0] - wx, q[0] + wx, q[1] - wy, q[1] + wy], 0.3, q[2] - 0.35));
    }
  };
  for (const b of W.flowers) if (S.eventD(b[0], b[1]) > 0.5) show(b[0], b[3] - 0.15, b[1], 0.3);
  for (const s of W.sites)
    if (s[3] < 1 && s[4] - s[3] > 1.2) {
      show(s[0], (s[3] + s[4]) / 2 + 0.2, s[1], Math.min(0.4, s[2]));
      const V = views[1],
        q = V.see(s[0], s[4] - 0.4, s[1]);
      if (q[2] > 2 && Math.abs(q[0]) < 1.2) {
        const wx = Math.min(0.35, s[2]) / (q[2] * V.tx),
          lo = V.see(s[0], s[4] - 0.75, s[1])[1];
        guards.push(V.win([q[0] - wx, q[0] + wx, lo, 1.5], 0.3, q[2] - 0.3));
      }
    }
  const keep = (G.keepOut || []).filter((R) => R?.d && R.box && R.box[5] > -9.5);
  const evR = (G.events || []).filter((e) => e.c[2] > -9).flatMap((e) => [...e.sight, ...e.sun]);
  const inR = (R, x, y, z) => {
    const b = R.box;
    return !(x < b[0] || x > b[3] || z < b[2] || z > b[5] || y < b[1] || y > b[4]) && R.d(x, y, z) <= 0;
  };
  const bloomD = (x, y, z) => {
    let d = 1;
    for (const b of blooms) {
      const dx = x - b[0],
        dz = z - b[1];
      if (dx > 1.2 || dx < -1.2 || dz > 1.2 || dz < -1.2) continue;
      d = Math.min(d, Math.max(Math.hypot(dx, dz) - b[2] * 0.7, y - b[3] - 0.1));
    }
    return d;
  };
  const arch = (x, y, z) => z < -8.2 && y < 2.8 && Math.abs(x - S.HOUSE.archX) < 0.9;
  const lens = (x, y, z) =>
    Math.min(S.lensD(views[0], x, y, z), S.lensD(views[1], x, y, z), S.lensD(views[2], x, y, z));
  const guardD = (x, y, z) => {
    let d = 9;
    for (const g of guards) {
      const q = g(x, y, z);
      if (q < d) d = q;
    }
    return d;
  };
  function clash(s, M, q, stop) {
    const A = s.pts,
      st = 3 * Math.max(1, Math.floor(A.length / 3 / 160)),
      n = Math.ceil(A.length / st),
      lim = stop * n,
      spill = q.spill ?? 0.3,
      over = q.over ?? 0.6,
      lit = q.lit ?? -9;
    let k = 0;
    for (let i = 0; i < A.length; i += st) {
      const a = A[i],
        b = A[i + 1],
        c = A[i + 2];
      const x = M[0] * a + M[1] * b + M[2] * c + M[3],
        y = M[4] * a + M[5] * b + M[6] * c + M[7],
        z = M[8] * a + M[9] * b + M[10] * c + M[11];
      const up = b - s.root[1],
        crown = !q.tall || up > 1;
      const bad =
        (y < 2.2 && (!q.tall || up > 0.6) && S.pathD(x, z) < -spill) ||
        (y < 0.9 && S.poolD(x, z) < -over) ||
        S.sunD(x, y, z) < 0.1 ||
        (lit > -9 && S.litD(x, y, z) < lit) ||
        S.clearD(x, y, z) < 0 ||
        S.solidD(x, y, z) < 0 ||
        W.siteD(x, y, z) < 0 ||
        lens(x, y, z) < 0.8 ||
        (crown && guardD(x, y, z) < 0) ||
        arch(x, y, z) ||
        (y < 3 && S.eventD(x, z) < -0.25) ||
        S.eventSunD(x, y, z) < 0 ||
        bloomD(x, y, z) < 0 ||
        (q.bad && q.bad(x, y, z)) ||
        evR.some((R) => inR(R, x, y, z)) ||
        keep.some((R) => inR(R, x, y, z)) ||
        (q.tall && crown && roomAt(x, y, z, true) < 0.05) ||
        (y < 2.8 && W.propD(x, y, z) < 0);
      if (bad && ++k > lim) return 1;
    }
    return k / n;
  }
  const occ = [],
    used = new Map();
  const removable = (p) =>
    !p.dead &&
    !p.copy &&
    !p.added &&
    !p.event &&
    !p.host &&
    !p.s.pot &&
    !p.s.patch &&
    !p.s.comp &&
    !p.tags?.length &&
    !['flower', 'tree', 'climber', 'lily', 'hanging'].includes(p.kind) &&
    !p.guests.length &&
    S.eventD(p.root[0], p.root[2]) > 0;
  const remove = (p) => {
    if (!removable(p) || !G.remove(p)) return 0;
    stats.removed++;
    stats.saved += p.tris;
    W.forget(p);
    return 1;
  };
  const nearTrunk = (x, z, d) => W.trunks.some((t) => Math.hypot(t[0] - x, t[1] - z) < d + t[2]);
  const nearBloom = (x, z, d) => blooms.some((b) => Math.hypot(b[0] - x, b[1] - z) < d + b[2]);
  const spaced = (x, z, rad, gap) => !occ.some((q) => Math.hypot(q[0] - x, q[1] - z) < (q[2] + rad) * gap);
  const root = (x, z, q = {}) => {
    if (!(q.any ? S.inHall(x, z) && S.eventD(x, z) > 0.1 : S.soil(x, z, q.edge))) return false;
    const g = S.ground(x, z);
    return (
      W.propD(x, g + 0.2, z) > 0.05 &&
      W.siteD(x, g + 0.2, z) > 0.05 &&
      !keep.some((R) => inR(R, x, g + 0.3, z)) &&
      !nearTrunk(x, z, q.trunk ?? 0.05) &&
      !nearBloom(x, z, q.bloom ?? 0.05)
    );
  };
  function put(group, pool, x, z, h, q = {}) {
    if (!pool.length || stats.tris > (o.budget || 4e5)) return null;
    const g = S.ground(x, z) - (q.sink ?? 0.03),
      fit = q.fit || [0.8, 1.3],
      tol = q.tol ?? 0.05;
    const order = pool
      .map((e, i) => [
        i * 0.12 + Math.abs(Math.log(e.s.height / h)) * 2.5 + (used.get(e) || 0) * (q.reuse ?? 0.5) + r() * 0.3,
        e,
      ])
      .sort((a, b) => a[0] - b[0])
      .slice(0, q.tries || 3);
    let up = [0, 1, 0];
    if (q.lean) {
      const [dx, dz, a] = q.lean,
        l = Math.hypot(dx, dz) || 1;
      up = [(dx / l) * Math.sin(a), Math.cos(a), (dz / l) * Math.sin(a)];
    }
    for (const [, e] of order) {
      const s = e.s,
        k0 = clamp(h / s.height, fit[0], fit[1]);
      const y0 = q.lean ? Math.atan2(-q.lean[1], q.lean[0]) - Math.atan2(-s.lean[1], s.lean[0]) : r() * 6.283;
      for (const f of q.shrink || [1, 0.88])
        for (const t of q.turns || [0, 1.1, -1.1, 2.4, -2.4, 3.1]) {
          const M = aboutUp(s.root, [x, g, z], y0 + t, k0 * f, up);
          if (clash(s, M, q, tol) > tol) continue;
          const p = G.clone(s, M, { tag: ['beds', group], guests: false, vary: false });
          if (!p) continue;
          used.set(e, (used.get(e) || 0) + 1);
          occ.push([x, z, q.tall ? 0.3 : p.radius]);
          const b = (stats.by[group] ||= [0, 0]);
          b[0]++;
          b[1] += s.tris;
          stats.placed++;
          stats.tris += s.tris;
          if (q.mark) stats.marks.push([group, e.id, +x.toFixed(2), +z.toFixed(2), +p.height.toFixed(2)]);
          return p;
        }
    }
    stats.refused++;
    return null;
  }
  return {
    G,
    W,
    r,
    stock,
    stats,
    views,
    guards,
    put,
    root,
    remove,
    removable,
    nearTrunk,
    nearBloom,
    spaced,
    occ,
    clash,
  };
}
