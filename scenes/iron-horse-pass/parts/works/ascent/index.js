//
//
import * as G from '../../../world/geo/ascent.js';
import { MAT } from '../kit.js';
import { makeCtx } from './ctx.js';
import { planViaduct, buildViaduct } from './viaduct.js';
import { buildGallery } from './gallery.js';
import { buildWalls } from './retain.js';
import { props, buildYard } from './yard.js';
import { GAP } from './bed.js';
import { VW } from './geo.js';
import { drawWorks } from './draw.js';

const PLAN = G.PLAN;

export function shelfReserve(X) {
  for (let s = PLAN.s0; s <= PLAN.s1; s += 6) X.take(s, 0, 12);
}

export function shelfWorks(X) {
  const { W, E } = X,
    t0 = performance.now(),
    errors = [];
  //
  const gone = X.poles.filter((p) => p.s > PLAN.s0 - 60 && p.s < PLAN.s1 + 10),
    pins = new Set(gone.flatMap((p) => [...p.pins, p.head]));
  W.wires = W.wires.filter((w) => !pins.has(w.a) && !pins.has(w.b));
  W.parts = W.parts.filter(
    (q) => !(q.lineside && gone.some((p) => q.s === p.s && Math.hypot(q.c[0] - p.base[0], q.c[2] - p.base[2]) < 9)),
  );
  X.poles = X.poles.filter((p) => !gone.includes(p));
  X.info.poles = X.poles.map((p) => ({ s: p.s, lat: p.l, base: p.base, head: p.head }));
  const C = makeCtx(X),
    ms = {};
  const step = (name, fn) => {
    const t = performance.now();
    try {
      fn();
    } catch (e) {
      errors.push(name + ': ' + (e?.stack || e));
      console.warn('ascent works ' + name, e?.stack || e);
    }
    ms[name] = Math.round(performance.now() - t);
  };
  props(C);
  let V = null;
  step('plan', () => {
    V = C.via = planViaduct(C);
  });
  if (V) step('viaduct', () => buildViaduct(C, V));
  step('gallery', () => buildGallery(C));
  step('walls', () => buildWalls(C));
  step('yard', () => buildYard(C));
  const walled = E.walled;
  E.walled = (s) =>
    (s > GAP[0] - 2 && s < GAP[1] + 2) ||
    (C.walls || []).some((w) => s > w.s0 - 1 && s < w.s1 + 1) ||
    (walled ? walled(s) : false);
  E.ascentGap = GAP;
  const gal = { s0: PLAN.gallery.s0, s1: PLAN.gallery.s1 };
  step('physics2', () => {
    if (C.gal)
      for (let s = C.gal.s0; s < C.gal.s1 - 1; s += 10)
        for (const l of [-2, 2])
          E.solids.push({ a: T3(C, s, l), b: T3(C, Math.min(C.gal.s1, s + 10), l), radius: 1.3 });
  });
  if (V) {
    step('physics', () => physics(C, V));
    //
    for (let s = V.s0; s < V.s1; s += 8) if (C.gR(s, 0) > -6) C.foot(s, 0, 4.2, V.dh + 0.5);
  }
  X.info.ascent = {
    s0: PLAN.viaduct.s0,
    s1: PLAN.viaduct.s1,
    deckHalf: V ? V.dh : PLAN.viaduct.deckHalf,
    deckTop: V ? V.top : -0.1,
    open: [GAP[0], GAP[1]],
    solid: true,
    gallery: gal,
    arches: V ? V.arches.map((a) => ({ s: a.c, r: a.r, spring: a.cy - C.T.rail(a.c) })) : [],
    piers: V ? V.piers.map((p) => p.s) : [],
    ...C.info,
    anchors: C.anchors,
    ms,
    inst: C.g.count,
    ...(errors.length ? { errors } : {}),
  };
  X.info.shelf = {
    shed: { s0: gal.s0, s1: gal.s1, halfWidth: PLAN.gallery.halfWidth, height: PLAN.gallery.height },
    anchors: C.anchors,
  };
  ms.total = Math.round(performance.now() - t0);
  const A = (W.ascent = C.finish());
  //
  const m = W.mesh('ascentProxy', 0, false);
  Object.defineProperty(m, 'i', {
    configurable: true,
    get() {
      const idx = [],
        a = C.g.V.a,
        I = C.g.I.a,
        map = new Int32Array(C.g.nv).fill(-1),
        A4 = [MAT.MASONRY, 5, 60, 0.45],
        B3 = [0.5, 1, 0];
      Object.defineProperty(m, 'i', { value: idx, writable: true, configurable: true, enumerable: true });
      for (const r of C.ranges) {
        if (!r.cast) continue;
        for (let k = r.i; k < r.i + r.n; k++) {
          const v = I[k];
          let q = map[v];
          if (q < 0) {
            const o = v * VW;
            q = map[v] = m.vert([a[o], a[o + 1], a[o + 2]], [a[o + 4], a[o + 5], a[o + 6]], 0, 0, A4, B3);
          }
          idx.push(q);
        }
      }
      return idx;
    },
  });
}

const T3 = (C, s, l) => C.T.P(s, l, C.gal.crown + 1.4);

function physics(C, V) {
  const { E } = C.X,
    { T } = C;
  const sol = (a, b, radius) => E.solids.push({ a, b, radius });
  for (let s = V.s0; s < V.s1 - 1; s += 8)
    for (const l of [-1.3, 1.3]) sol(T.P(s, l, -1.6), T.P(Math.min(V.s1, s + 8), l, -1.6), 1.2);
  for (const p of V.piers)
    if (!p.end && p.foot < p.top - 2) sol(T.A(p.s, 0, p.foot), T.A(p.s, 0, p.top), V.th / 2 + 0.4);
  for (const a of V.arches)
    for (const k of [-0.6, 0, 0.6]) {
      const s = a.c + k * a.r,
        drop = T.rail(s) - (a.cy + Math.sqrt(a.r * a.r - (k * a.r) ** 2));
      E.ledges.push({ s, lat: V.hw, drop, where: 'viaduct' });
    }
}

export function drawAscent(ctx, B) {
  const W = B.W,
    A = W.ascent;
  if (!A) return null;
  W.meshes.delete('ascentProxy:0');
  if (ctx.baking || !B.P.lib?.matWGSL) return null;
  try {
    const d = (ctx.ascentWorks = drawWorks(ctx, A, B.P.lib.matWGSL(ctx, [])));
    ctx.track?.(d.ready);
    return d;
  } catch (e) {
    console.warn('ascent works draw', e?.stack || e);
    return null;
  }
}
