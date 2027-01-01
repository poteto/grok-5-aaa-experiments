import { buildLibrary, createRenderer, DEFAULTS } from './render.js';
import { placeTrees, PLANT } from './place.js';
import { createHeroes } from './hero/index.js';
import { HEROES, KEEP_SHARED } from './heroes.js';
import { backdrop, BACKDROP_CFG } from './backdrop.js';

const knob = (value, min, max, label) => ({ value, min, max, label });
export const params = {
  albedo: knob(1, 0.3, 2.5, 'Foliage brightness'),
  tint: { value: [1, 1, 1], label: 'Foliage tint' },
  conifer: knob(1, 0.4, 2, 'Conifer brightness'),
  broadleaf: knob(1, 0.4, 2, 'Broadleaf brightness'),
  translucency: knob(1, 0, 3, 'Light through leaves'),
  occlusion: knob(1, 0, 1.6, 'Crown occlusion'),
  contrast: knob(1, 0.4, 2.5, 'Sun contrast inside crowns'),
  fullness: { ...knob(1, 0.6, 1.6, 'Crown fullness'), shadows: true },
  sway: knob(1, 0, 3, 'Wind sway'),
  density: knob(1, 0, 2, 'Tree density (at load)'),
};

function look(P, over = {}) {
  const t = P.tint || [1, 1, 1],
    a = P.albedo ?? 1,
    g = (k, d = 1) => P[k] ?? d;
  return {
    tint: DEFAULTS.tint.map((v, i) => v * t[i] * a),
    conifer: DEFAULTS.conifer * g('conifer'),
    broadleaf: DEFAULTS.broadleaf * g('broadleaf'),
    trans: DEFAULTS.trans * g('translucency'),
    occlusion: DEFAULTS.occlusion * g('occlusion'),
    contrast: DEFAULTS.contrast * g('contrast'),
    fullness: DEFAULTS.fullness * g('fullness'),
    wind: DEFAULTS.wind * g('sway'),
    ...over,
  };
}

export async function init(ctx) {
  const L = ctx.layout,
    T = ctx.terrain,
    O = (ctx.options && ctx.options.trees) || {};
  const H = (x, z) => T.height(x, z);
  let t0 = performance.now();
  const lib = await buildLibrary(ctx.sun.dir, {
    seed: O.seed || 1,
    species: O.species,
    only: O.only,
    tune: O.tune,
    barkSize: O.bark,
    extra: O.extra,
    maxTufts: O.maxTufts,
  });
  const libMs = Math.round(performance.now() - t0);
  t0 = performance.now();
  let trees = [],
    stats = {};
  if (!O.debug || !O.empty) {
    const site = {
      ...L,
      height: L.baseHeight || L.height,
      cover: L.cover,
      coastDist: L.coastDist || ((x, z) => T.coastDist(x, z)),
      wind: ctx.wind,
    };
    ({ trees, stats } = placeTrees(
      site,
      lib.models.some((m) => m.v.set) ? lib.models.filter((m) => !m.v.set) : lib.models,
      {
        height: H,
        plant: { seed: (ctx.seed || 1) * 7, density: PLANT.density * (ctx.params.density ?? 1), ...(O.plant || {}) },
      },
    ));
  }
  trees = trees.filter((t) => !(t.hero === 't15' && Math.hypot((t.cx ?? t.x) - 89.69, (t.cz ?? t.z) + 66.59) < 1.5));
  const staged = L.stage?.shots?.chapel && trees.length && O.backdrop !== 0;
  if (staged) trees = backdrop(trees, lib.models, L.stage, H, L);
  const cfg0 = staged ? { ...BACKDROP_CFG, ...(O.cfg || {}) } : O.cfg;
  const placeMs = Math.round(performance.now() - t0);
  let vkBoth = null;
  let hero = null;
  if (O.hero !== 0 && trees.length) {
    const keep = O.keepShared || KEEP_SHARED;
    const list = trees
      .filter((t) => t.hero && !keep.includes(t.hero))
      .map((t) => {
        const m = lib.models[t.m],
          l = { ...((L.trees || []).find((q) => q.id === t.hero) || {}), ...(HEROES[t.hero]?.force || {}) };
        return {
          id: t.hero,
          species: m.species,
          x: t.cx,
          y: t.y,
          z: t.cz,
          h: t.given?.h ?? t.h,
          r: t.given?.r ?? t.r,
          base: m.cb * t.s,
          view: l.view,
          layout: l,
        };
      });
    const vkHero = async (c) => {
      try {
        return await createHeroes(c, list, { look: look(ctx.params, cfg0), options: O, sun: [...ctx.sun.dir] });
      } catch (e) {
        console.error('trees: heroes failed', e);
        ctx.warn?.('heroes failed: ' + e.message);
        if (O.debug) throw e;
      }
      return null;
    };
    if (ctx.vkTrees)
      vkBoth = await ctx.vkTrees.both(ctx, list, O, vkHero, (c, taken) =>
        createRenderer(c, lib, taken.size ? trees.filter((t) => !taken.has(t.hero)) : trees, look(ctx.params, cfg0)),
      );
    else hero = await vkHero(ctx);
  }
  if (vkBoth) hero = vkBoth.hero;
  const taken = new Set(hero?.ids || []);
  const r = vkBoth
    ? vkBoth.r
    : await createRenderer(
        ctx,
        lib,
        taken.size ? trees.filter((t) => !taken.has(t.hero)) : trees,
        look(ctx.params, cfg0),
      );
  if (O.hide) for (const d of r.draws) if (O.hide.includes(d.label)) d.visible = () => false;
  const crowns = trees.map((t) => {
    const m = lib.models[t.m];
    return {
      x: t.cx ?? t.x,
      y: t.y,
      z: t.cz ?? t.z,
      h: m.H * t.s,
      r: m.cr * t.s * (t.w || 1),
      base: m.cb * t.s,
      species: m.species,
      trunk: [t.x, t.z, (m.trunkR || 0.15) * t.s],
      hero: t.hero,
    };
  });
  ctx.share?.('trees.crowns', crowns);
  ctx.addOccluders?.(
    crowns
      .filter((c) => c.h > 4)
      .map((c) => ({
        center: [c.x, c.y + (c.h + c.base) / 2, c.z],
        radii: [c.r, Math.max(0.5, (c.h - c.base) / 2), c.r],
        rotY: 0,
        shape: 'ellipsoid',
        density: 0.6,
        albedo: [0.05, 0.07, 0.03],
      })),
  );
  if (O.debug) globalThis.__trees = { r, lib, trees, ctx, placeTrees, hero };
  else {
    for (const l of lib.libs) {
      l.A = l.B = l.shape = null;
      if (l.prims) l.blades = null;
    }
    for (const t of lib.bark.tiles) t.albedo = t.normal = null;
  }
  const dirOf = (s) => {
    const d = s?.dir || s?.sunDir || s;
    return d && d.length >= 3 && typeof d[0] === 'number' ? [d[0], d[1], d[2]] : null;
  };
  let cur = dirOf(ctx.sun.dir),
    busy = null;
  const differ = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0.9999 * Math.hypot(...a) * Math.hypot(...b);
  const setSun = (sun) => {
    const d = dirOf(sun);
    if (!d || !differ(d, cur)) return busy || undefined;
    cur = d;
    const t1 = performance.now();
    const p = (busy = (busy || Promise.resolve())
      .then(() => Promise.all([r.setSun(d), hero?.setSun?.(d)]))
      .then(() => {
        r.stats.sunMs = Math.round(performance.now() - t1);
      })
      .finally(() => {
        if (busy === p) busy = null;
      }));
    return p;
  };
  return {
    crowns,
    setSun,
    prepare: (cam) => setSun(cam?.sunDir || cam?.sun || ctx.sun),
    update(F) {
      if (!F.bake) setSun(F.sunDir || F.sun || ctx.sun);
      hero?.update?.(F);
    },
    onParam(name, v, P) {
      const l = look(P, cfg0);
      Object.assign(r.cfg, l);
      hero?.onLook?.(l);
    },
    stats: () => ({
      ...stats,
      ...r.stats,
      libMs,
      placeMs,
      ...(hero ? { heroTrees: hero.stats?.() || [...taken] } : {}),
    }),
    dispose() {
      r.dispose();
      hero?.dispose?.();
    },
  };
}
