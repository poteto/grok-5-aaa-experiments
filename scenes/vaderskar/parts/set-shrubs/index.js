import { Store, bakeSky, ST, area } from './store.js';
import { pack, createRenderer, KNOBS, FAR } from './render.js';
import { GROUPS } from './site.js';
import { GROUPS2 } from './site2.js';
import { loadPatches, rockField } from './edges.js';
import { LOD, PICK, buildLod, createLod } from './lod.js';

const GROWTH = 1;
const k = (value, min, max, label) => ({ value, min, max, label });
export const params = {
  gain: k(1, 0.3, 3, 'Shrub brightness'),
  tint: { value: [1, 1, 1], label: 'Foliage tint' },
  trans: k(1, 0, 3, 'Light through foliage'),
  occ: k(1, 0, 2, 'Occlusion inside crowns'),
  wind: k(1, 0, 3, 'Wind sway'),
  gloss: k(1, 0, 3, 'Gloss'),
  leaf: k(1, 0.3, 3, 'Broadleaf brightness'),
  growth: k(GROWTH, 0, 1, 'Multi-stemmed growth (0 = first growth; applies on load)'),
  far: k(FAR, 0, 1000, 'Distance beyond which groups simplify (0 = never)'),
  lod: k(1, 0, 1, 'Close detail on the nearest junipers'),
  lodErr: k(1, 0.25, 8, 'Allowed error of detail levels, pixels'),
  lodForce: k(-1, -1, 3, 'Pin one detail level (-1 = automatic)'),
  lodShow: k(0, 0, 1, 'Colour the detail levels'),
};
export const liveSun = true;
const scaled = (n, v) => (typeof v === 'number' ? v * KNOBS[n] : v);

export function buildGroups(ctx, only, patches = [], growth = GROWTH, rec = null) {
  const S = ctx.layout.stage || globalThis.__vkStage;
  const G = ctx.get?.('grass')?.ground;
  const height0 = G?.heightAt ? (x, z) => G.heightAt(x, z) : (x, z) => ctx.terrain.height(x, z);
  const out = [],
    defs = [];
  for (const def of growth >= 0.5 ? GROUPS2 : GROUPS) {
    if (only && !only.includes(def.name)) continue;
    if (!def.plan) {
      defs.push(def);
      continue;
    }
    const shot = S.shots[def.shot],
      F = rockField(ctx, S, shot, G, height0, patches);
    for (const q of def.plan(S, shot, { ctx, G, F })) defs.push({ shot: def.shot, F, ...q });
  }
  for (const def of defs) {
    const shot = S.shots[def.shot],
      height = def.F ? def.F.height : height0;
    const [x, z] = def.at(S, shot, { ctx, height, G });
    const y = height(x, z);
    const rl = Math.hypot(shot.r[0], shot.r[2]),
      rx = shot.r[0] / rl,
      rz = shot.r[2] / rl;
    const store = new Store(rx, rz);
    if (rec?.includes(def.name)) store.rec = [];
    const toW = (lx, lz) => [rx * lx + rz * lz, rz * lx - rx * lz];
    const cache = new Map();
    const ground = (lx, lz) => {
      const i = Math.round(lx * 10),
        j = Math.round(lz * 10),
        key = (i + 2048) * 4096 + j + 2048;
      let v = cache.get(key);
      if (v === undefined) {
        const [wx, wz] = toW(i / 10, j / 10);
        v = height(x + wx, z + wz) - y;
        cache.set(key, v);
      }
      return v;
    };
    const t0 = performance.now();
    const meta = def.build(store, ground, { S, shot, x, y, z, ctx, toW, G, height, F: def.F }) || {};
    if (!store.n) continue;
    const t1 = performance.now();
    bakeSky(store, (wx, wz) => height(x + wx, z + wz) - y, { sun: S.sun?.dir, ...(def.sky || {}) });
    out.push({
      name: def.name,
      store,
      origin: [x, y, z],
      eye: shot.cam.position,
      ...def.look,
      ...meta,
      ms: [Math.round(t1 - t0), Math.round(performance.now() - t1)],
      toW,
    });
  }
  return out;
}

export async function init(ctx, opt = {}) {
  const t0 = performance.now();
  const S = ctx.layout.stage || globalThis.__vkStage;
  if (!S) return {};
  const growth = opt.growth ?? ctx.params?.growth ?? GROWTH;
  const useLod = LOD && growth >= 0.5 && ctx.options?.shrubsLod !== false && opt.lod !== false;
  const groups = buildGroups(ctx, opt.only, await loadPatches(ctx, 'chapel'), growth, useLod ? PICK : null);
  const packed = pack(groups);
  const knobs = { ...(opt.knobs || {}) };
  if (!opt.knobs)
    for (const key in params)
      if (key in KNOBS && ctx.params[key] !== undefined) knobs[key] = scaled(key, ctx.params[key]);
  const keep = [...new Set(GROUPS.map((g) => g.shot))].map((n) => S.shots[n]?.cam?.position).filter(Boolean);
  const far = { dist: opt.far ?? ctx.params?.far ?? FAR, keep };
  const r = await createRenderer(ctx, packed, knobs, far);
  let lod = null;
  const picked = packed.groups.map((g, gi) => ({ g, gi })).filter(({ g }) => g.store.rec);
  if (picked.length) {
    try {
      const P = (n) => opt[n] ?? ctx.params?.[n] ?? params[n].value;
      lod = await createLod(ctx, buildLod(picked), r, {
        on: P('lod') >= 0.5,
        err: P('lodErr'),
        force: P('lodForce'),
        show: P('lodShow'),
      });
      for (const { g } of picked) {
        g.store.rec = null;
        g.lod = { takes: (v, f) => lod.takes(v, f) && !(v.kind === 'main' && r.isFar(v, f, g)) };
        g.lodSkip = (v, f) => v.kind === 'main' && r.isFar(v, f, g);
      }
    } catch (e) {
      lod = null;
      for (const { g } of picked) {
        g.lod = null;
        g.store.rec = null;
      }
      ctx.warn?.('lod: ' + e.message);
    }
  }
  const occ = [];
  for (const g of groups)
    for (const o of g.occ || []) {
      const [wx, wz] = g.toW(o[0], o[1]);
      occ.push({ x: g.origin[0] + wx, y: g.origin[1], z: g.origin[2] + wz, h: o[2], r: o[3], density: o[4] ?? 0.5 });
    }
  if (occ.length && !opt.knobs) ctx.addOccluders(occ);
  if (!opt.knobs)
    ctx.share?.(
      'canopy.clouds',
      groups.map((g) => {
        const d = g.store.d,
          n = g.store.n,
          step = Math.max(1, Math.floor(n / 6000)),
          pts = new Float32Array(Math.ceil(n / step) * 4);
        for (let i = 0, q = 0; i < n; i += step, q += 4) {
          const o = i * ST,
            h = d[o + 6] * 0.55;
          pts[q] = g.origin[0] + d[o] + d[o + 3] * h;
          pts[q + 1] = g.origin[1] + d[o + 1] + d[o + 4] * h;
          pts[q + 2] = g.origin[2] + d[o + 2] + d[o + 5] * h;
          pts[q + 3] = area(d, o) * step;
        }
        return { owner: 'set-shrubs', pts };
      }),
    );
  packed.data = null;
  for (const g of groups) {
    g.store.d = null;
    g.store.cv = null;
  }
  const ms = Math.round(performance.now() - t0);
  return {
    ctx,
    r,
    onParam(n, v) {
      if (n in KNOBS) r.setK({ [n]: scaled(n, v) });
      else if (n === 'far') {
        far.dist = v;
        ctx.invalidateShadows?.();
      } else if (lod && n === 'lod') lod.set('on', v >= 0.5);
      else if (lod && n === 'lodErr') lod.set('err', v);
      else if (lod && n === 'lodForce') lod.set('force', v);
      else if (lod && n === 'lodShow') lod.set('show', v);
    },
    lod,
    stats: () => ({
      ...r.stats(),
      ms,
      ...(lod ? { lod: lod.stats() } : {}),
      groups: groups.map((g) => [g.name, g.store.n, ...g.ms, ...(g.where ? [g.where] : [])]),
    }),
    dispose: () => {
      lod?.dispose();
      r.dispose();
    },
  };
}
