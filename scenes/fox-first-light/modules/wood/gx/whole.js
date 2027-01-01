import { bark } from './whole-bark.js';
import { correct } from './whole-form.js';
import { regrow, muteRed } from './whole-grass.js';

let params = null,
  stool = null;

export const ext = {
  name: 'whole',
  order: 80,
  knobs: [2, { wholeFoot: 1, wholeGrass: 1 }],
  tune: { 'forest.barkVar': 1.4, 'forest.barkMarks': 1.25, 'forest.barkFoot': 1.2 },
  layout(L, S, C, api) {
    const t = L.items.find((t) => t.form?.role === 'stool' && C[t.a].hist);
    stool = t ? { x: t.x, z: t.z } : null;
    const i = S.cams.reduce((a, c, j) => (c.hold > S.cams[a].hold ? j : a), 0),
      cam = S.cams[i].p;
    const A = api.seen(i, 0, 0),
      B = api.seen(i, 1, 0),
      D = Math.hypot(A[0] - cam[0], A[1] - cam[2]),
      ux = (A[0] - cam[0]) / D,
      uz = (A[1] - cam[2]) / D,
      k = Math.hypot(B[0] - A[0], B[1] - A[1]) / D;
    const red = L.items
      .filter((q) => {
        if (C[q.a].cls !== 'brushEdge' || C[q.a].brush !== 'dogwood') return false;
        const px = q.x - cam[0],
          pz = q.z - cam[2],
          w = px * ux + pz * uz,
          u = (-px * uz + pz * ux) / (k * w);
        return w - D > 2 && w - D < 9 && u < -0.5 && u > -1.5;
      })
      .sort((p, q) => Math.hypot(p.x - cam[0], p.z - cam[2]) - Math.hypot(q.x - cam[0], q.z - cam[2]));
    const brown = (api.by.brushEdge || []).find((j) => C[j].brush === 'thorn');
    red.forEach((q, n) => {
      if (n === red.length - 1 && brown != null) {
        q.a = brown;
        q.s = 0.9;
        q.h = C[brown].h * 0.9;
      } else L.items.splice(L.items.indexOf(q), 1);
    });
    const hazel = (api.by.brush || []).filter((j) => C[j].brush === 'hazel');
    if (hazel.length)
      for (const q of L.items) {
        const c = C[q.a];
        if (c.cls !== 'brush' || c.brush !== 'dogwood') continue;
        const px = q.x - cam[0],
          pz = q.z - cam[2],
          w = px * ux + pz * uz,
          u = (-px * uz + pz * ux) / (k * w);
        if (w - D > 2 && w - D < 30 && u < -0.5 && u > -1.6)
          q.a = hazel.reduce((m, j) => (Math.abs(C[j].h - c.h) < Math.abs(C[m].h - c.h) ? j : m));
      }
    if (t) {
      const E = api.by.brushEdge || [],
        find = (sp) => E.find((j) => C[j].brush === sp);
      for (const [sp, o, e, sc] of [
        ['willow', -0.1, -0.45, 1.15],
        ['hazel', 0.14, -0.4, 0.7],
      ]) {
        const j = find(sp);
        if (j == null) continue;
        const x = t.x - uz * o + ux * e,
          z = t.z + ux * o + uz * e;
        if (!api.shadesFox(x, z, C[j].h * sc, 0.3)) api.make(x, z, j, sc, { tx: 0, tz: 0, r: 0.02, brushTag: 3 });
      }
    }
  },
  grow(c, F, next, Gr) {
    if (c.form) {
      const T = next();
      return T.formed ? correct(T, c, Gr) : T;
    }
  },
  init(ctx, mod) {
    params = mod.params;
    for (const t of mod.items) {
      const f = t.form;
      if (!f || t.crust < 4) continue;
      if (f.role === 'stool' && t.A.c.hist) {
        t.rec[15] = -1;
        ctx.world.wholeStool = { x: t.x, z: t.z };
      }
    }
  },
  wgsl: bark,
  plantsLate(g, env) {
    env.wholeStool = stool;
    try {
      muteRed(g, env);
      regrow(env);
    } catch (e) {
      console.warn('[whole] grass skipped', e?.stack || e);
    }
    return g;
  },
  field(env, add) {
    const W = env.wholeGrass;
    if (!W) return;
    const look = { ...W.look, ...(env.ctx?.options?.veg || {}) };
    add('wholeGrass', W.neu.data, W.neu.count, look);
    const gens = env.world?.splats?.gens;
    if (!gens || !params) return;
    add('wholeGrassOld', W.old.data, W.old.count, look);
    add('wholeTwigOld', W.wood.data, W.wood.count, { ...W.woodLook });
    const a = gens.find((q) => q.name === 'wholeGrass'),
      b = gens.find((q) => q.name === 'wholeGrassOld'),
      c = gens.find((q) => q.name === 'wholeTwigOld');
    const set = (v) => {
      if (a) a.on = v > 0.5;
      if (b) b.on = !(v > 0.5);
      if (c) c.on = !(v > 0.5);
    };
    let cur = params.wholeGrass;
    set(cur);
    Object.defineProperty(params, 'wholeGrass', {
      get: () => cur,
      set: (v) => {
        cur = v;
        set(v);
      },
      enumerable: true,
      configurable: true,
    });
  },
};
