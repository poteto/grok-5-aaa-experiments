//
import * as S from '../../world/geo/site.js';
import * as VY from './valley.js';
import { sampleShots, makeLine, trackRows } from './site.js';
import { dressed, coverReader, HANDOVER } from '../terrain/dress/cover.js';
import * as D from '../terrain/dress/plan.js';
import { canopyMaps } from './canopylight.js';

const cache = new WeakMap();

//
//
//
//
//
//
//
//
//
export async function valleyRules(ctx, E) {
  if (ctx.valleyRules) return ctx.valleyRules;
  const T = ctx.terrain;
  if (!dressed(ctx, T)) return null;
  if (cache.has(T)) return cache.get(T);
  const L = ctx.layout,
    H = T.baseHeightAt || T.heightAt;
  if (!E) {
    const shots = await sampleShots(L),
      { s0, s1 } = trackRows(L);
    let a0 = s0,
      a1 = s1;
    for (const p of S.PORTALS || []) {
      if (!Number.isFinite(p.s) || p.kind === 'open' || p.kind === 'snowshed') continue;
      const dir = typeof p.dir === 'number' ? Math.sign(p.dir) : Math.sign(p.s);
      if (dir > 0) a1 = Math.min(a1, p.s);
      else a0 = Math.max(a0, p.s);
    }
    const rows = [];
    for (let s = a0; s < a1 + 5; s += 5) {
      const q = Math.min(s, a1);
      rows.push([q, ...L.trackPos(q)]);
    }
    E = { shots, line: makeLine(rows) };
  }
  const q = {};
  const maps = (trees) => canopyMaps({ L, T, line: E.line }, trees, [], (k, d) => ctx.param?.(k, d) ?? d);
  if (VY.valleyQueries) {
    //
    const Q = await VY.valleyQueries(ctx, E);
    if (Q) {
      const R = {
        version: 2,
        Q,
        height: Q.params?.height ?? VY.VALLEY?.height ?? 22.5,
        handover: (Q.handover || HANDOVER).slice(),
        plan: D,
        shots: E.shots,
        line: E.line,
        cover: (x, z) => Q.coverAt(x, z),
        weight: (x, z) => Q.weightAt(x, z),
        room: (x, y, z) => Q.roomAt(x, y, z),
        blocked: (x, y, z, h) => Q.blocked(x, y, z, h),
        fits: (x, y, z, h) => Q.fits(x, y, z, h),
        backing: (x, z) => (Q.darkAt ? Q.darkAt(x, z) : 0),
        rulers: (Q.rulers || []).filter((r) => !r.kind || r.kind === 'ruler'),
        ground: (x, z) => (Q.groundAt ? Q.groundAt(x, z) : H(x, z)),
        canopyMaps: maps,
      };
      cache.set(T, R);
      return R;
    }
  }
  await VY.dressForest(ctx, { E, trees: [], api: {}, rules: q });
  if (!q.room) return null;
  const C = coverReader(T.grids);
  const wet = (x, z) => (D.riverK(z) > 0.1 && D.waterEdge(x, z) < 3) || (D.FALLS.length > 0 && D.fallAt(x, z)[0] > 0.4);
  const ham = D.V.CUES?.hamlet;
  const camp = (x, z) => !!ham && Math.hypot(x - ham.x, (z - ham.z) * 0.75) < ham.r * 0.8;
  const blocked = (x, y, z, h) => wet(x, z) || camp(x, z) || q.blocked(x, y, z, h);
  const R = {
    version: 1,
    height: q.height,
    handover: HANDOVER.slice(),
    plan: D,
    shots: E.shots,
    line: E.line,
    cover: (x, z) => C.at(x, z),
    weight: (x, z) => C.w(x, z),
    room: q.room,
    blocked,
    fits: (x, y, z, h) => !blocked(x, y, z, h) && q.room(x, y, z) >= 0.85 * h,
    backing: q.back,
    rulers: q.rulers,
    ground: H,
    //
    canopyMaps: maps,
  };
  cache.set(T, R);
  return R;
}

//
//
//
//
//
//
//
const seated = new WeakMap();
export function treeSeat(ctx, t) {
  const T = ctx.terrain;
  let y = t.y;
  //
  if (seated.has(t) && seated.get(t) === y) return y;
  const r = seatOnce(T, t, y);
  if (r != null && typeof t === 'object') seated.set(t, r);
  return r;
}
function seatOnce(T, t, y) {
  if (T.alpsDrop && T.alpsDrop(t)) {
    const a = T.alpsKeep && T.alpsKeep(t) && T.alpsHeightAt ? T.alpsHeightAt(t.x, t.z) : null;
    if (a == null) return null;
    y = a - 0.5;
  }
  if (T.farSeat) {
    const f = T.farSeat(t, y);
    if (f !== undefined) return f;
  }
  if (T.rockClaim) {
    const c = T.rockClaim(t.x, t.z) || 0;
    if (c > 0) {
      const u = Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453;
      if (c >= 1 || u - Math.floor(u) < c) return null;
    }
  }
  if (T.rockTopAt) {
    const r = T.rockTopAt(t.x, t.z);
    if (r != null && Number.isFinite(r)) {
      const b = (T.baseHeightAt || T.heightAt)(t.x, t.z),
        d = r - b;
      if (Math.abs(d) > 6) return null;
      y += d;
    }
  }
  return y;
}
export const hasSeams = (ctx) =>
  !!(ctx.terrain.alpsDrop || ctx.terrain.rockClaim || ctx.terrain.rockTopAt || ctx.terrain.farSeat);

//
export function seatTrees(ctx, trees) {
  if (ctx.seamsDone || !hasSeams(ctx) || !Array.isArray(trees)) return trees;
  let w = 0;
  for (const t of trees) {
    if (t.hero) {
      trees[w++] = t;
      continue;
    }
    const y = treeSeat(ctx, t);
    if (y == null) continue;
    t.y = y;
    trees[w++] = t;
  }
  trees.length = w;
  return trees;
}
