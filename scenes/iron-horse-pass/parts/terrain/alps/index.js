import * as __stale from '../../../core/lit/stale.js';
//
import { heightFrom, halfArray } from '../../../core/util.js';
import { MEDIUM, decodeMist } from '../../../core/lit/medium.js';
import { mistReach } from '../../../core/lit/mistreach.js';
import { FILM_SHOTS } from '../../../shots.js';
import { alpsAirWGSL } from './air.js';
import { joinValleyAir } from './valleyair.js';

//
import horn from './horn/index.js';
import bold from './bold/index.js';

export const ACTIVE = ['horn', 'bold'];
const MODS = { horn, bold };

//
export const SECTORS = { west: true, north: true };
const sectorOf = (n) => (n === 'horn' ? 'west' : 'north');
//
const BAKE = false;

//
export const PLAN = {
  rIn: 1500, //
  rOut: 4000, //
  azW0: 140,
  azW1: -128,
  azN0: -128, //
  azE1: 10, //
  blend: 500, //
};
export const azOf = (x, z) => (Math.atan2(z, x) * 180) / Math.PI;
export function regionOf(x, z) {
  const r = Math.hypot(x, z),
    a = azOf(x, z);
  const w = a >= PLAN.azW0 || a < PLAN.azW1,
    n = a >= PLAN.azW1 && a < PLAN.azE1;
  if (!w && !n) return null;
  if (r < PLAN.rIn) return null;
  return r < PLAN.rOut ? 'ridge' : w ? 'horn' : 'massif';
}

function pick(ctx) {
  if (ctx.baking && !BAKE) return [];
  const q = ctx.query?.get?.('alps');
  if (q === '0') return [];
  const names =
    q && q !== '1'
      ? q.split(',').flatMap((n) => (n in SECTORS ? ACTIVE.filter((m) => sectorOf(m) === n) : [n]))
      : ACTIVE.filter((m) => SECTORS[sectorOf(m)]);
  return names.map((n) => MODS[n]).filter((m) => m && m.build);
}

export function startAlps(ctx) {
  const mods = pick(ctx);
  return {
    mods,
    pre: mods.map((m) => {
      const p = Promise.resolve().then(() => m.preload?.(ctx));
      p.catch(() => {});
      return p;
    }),
  };
}
export const replacesSummit = (s) => s.mods.some((m) => m.replacesSummit);
//
export function alpsBegin(ctx, summit) {
  const s = startAlps(ctx);
  s.summit = replacesSummit(s) ? null : summit;
  return s;
}
export async function alpsDraw(ctx, land, s, draw, wrap, opts) {
  const A = await buildAlps(ctx, land, s);
  if (A.binds?.length) {
    const h = opts.shaderHook;
    opts = { ...opts, shaderHook: { ...(h || { wgsl: '// alps' }), bindings: [...(h?.bindings || []), ...A.binds] } };
  }
  const l = (await draw(wrap(ctx), A.land, opts)) || {};
  const both = [l, A.hooks],
    hooks = { ...l };
  for (const k of ['lateInit', 'update', 'prepare', 'post', 'resize', 'dispose'])
    if (A.hooks[k])
      hooks[k] =
        k === 'lateInit'
          ? async (c) => {
              for (const o of both) await o[k]?.(c);
            }
          : (...a) => {
              for (const o of both) o[k]?.(...a);
            };
  return hooks;
}

export async function buildAlps(ctx, land, s) {
  if (!s.mods.length) return { land, hooks: {} };
  const orig = land.grids.map((g) => ({ ...g }));
  const out = [],
    stats = {};
  const api = {
    PLAN,
    regionOf,
    azOf,
    clay: !!ctx.param?.('alpclay', 0),
    groundAt: (x, z) => heightFrom(orig, x, z), //
    grids: orig,
    active: s.mods.map((m) => m.name),
    shared: {},
    //
    heightAt: (x, z) => {
      let b = null;
      for (const r of out) {
        const h = r.heightAt ? r.heightAt(x, z) : r.sink ? r.sink(x, z, 1) : null;
        if (h != null && (b == null || h > b)) b = h;
      }
      return b;
    },
  };
  const valley = ctx.terrain?.valley || null;
  Object.assign(api, {
    valley, //
    claim: valley?.plan?.valleyClaim ? (x, z) => valley.plan.valleyClaim(x, z) : () => 0, //
    airWGSL: alpsAirWGSL(ctx), //
    cams: (FILM_SHOTS || []).flatMap((S, i) =>
      (S.keys || [])
        .filter((_, k, a) => k % Math.max(1, Math.floor(a.length / 4)) === 0 || k === a.length - 1)
        .map((k) => ({
          shot: i + 1,
          t: k[0],
          p: [k[1], k[2], k[3]],
          q: [k[4], k[5], k[6]],
          fov: S.fov > 3.2 ? S.fov : (S.fov * 180) / Math.PI,
        })),
    ),
    coverAt: (x, z) => {
      for (const r of out) {
        const c = r.coverAt?.(x, z);
        if (c != null) return c;
      }
      return null;
    },
  });
  for (let i = 0; i < s.mods.length; i++) {
    const t0 = performance.now(),
      m = s.mods[i];
    const mc = new Proxy(ctx, {
      get: (o, k) =>
        k === 'addDrawable'
          ? (d) => {
              const r = o.addDrawable(d);
              if (r) r.alps = m.name;
              return r;
            }
          : o[k],
    });
    const r = (await m.build(mc, land, await s.pre[i], api)) || {};
    if (r.land) land = { ...land, ...r.land }; //
    out.push(r);
    stats[m.name] = { ms: Math.round(performance.now() - t0), ...(r.stats || {}) };
  }
  ctx.terrain.alpsStats = stats;
  ctx.terrain.alpsHeightAt = api.heightAt; //
  ctx.terrain.alpsCoverAt = api.coverAt; //
  if (ctx.baking) return bakeOnly(ctx, land, out, api);
  //
  const edits = out.filter((r) => r.landCode);
  const eng = ctx.engine;
  if (edits.length && eng?.addDrawable) {
    const add = eng.addDrawable;
    eng.addDrawable = function (desc, ...a) {
      if (desc?.label === 'land' && desc.code) {
        eng.addDrawable = add;
        let code = desc.code;
        for (const r of edits) code = r.landCode(code) || code;
        desc = { ...desc, code };
      }
      return add.call(this, desc, ...a);
    };
  }
  if (valley && out.some((r) => r.heightAt) && (ctx.param?.('alpair', 1) ?? 1))
    await joinValleyAir(
      ctx,
      api.heightAt,
      out.map((r) => r.clouds).filter(Boolean),
      out.find((r) => r.valleyMist)?.valleyMist,
    );
  const sinks = out.filter((r) => r.sink);
  let grids = land.grids;
  if (sinks.length)
    grids = land.grids.map((g, gi) => {
      if (gi === 0) return g;
      const n = g.n,
        c = (2 * g.half) / n,
        H = g.heights.slice();
      let hit = false;
      for (const r of sinks) {
        const [x0, z0, x1, z1] = r.box || [-1e9, -1e9, 1e9, 1e9];
        const i0 = Math.max(0, Math.floor((x0 + g.half) / c)),
          i1 = Math.min(n - 1, Math.ceil((x1 + g.half) / c));
        const j0 = Math.max(0, Math.floor((z0 + g.half) / c)),
          j1 = Math.min(n - 1, Math.ceil((z1 + g.half) / c));
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const v = r.sink(-g.half + (i + 0.5) * c, -g.half + (j + 0.5) * c, c);
            if (v != null && v < H[j * n + i]) {
              H[j * n + i] = v;
              hit = true;
            }
          }
      }
      return hit ? { ...g, heights: H, baseH: null } : g;
    });
  //
  const thin = out.filter((r) => r.mist);
  const lt = ctx.engine?.light;
  if (
    thin.length &&
    __stale.thinMist(ctx, (x, z, top) => {
      let k = 1;
      for (const r of thin) k *= Math.min(1, Math.max(0, r.mist(x, z, top) ?? 1));
      return k;
    })
  ) {
  } else if (thin.length && lt?.mist && !ctx.query?.has('nolight')) {
    const lb = await ctx.loadAsset('light.bin', true),
      m = lb && decodeMist(ctx.unpack(lb));
    if (m) {
      const n = MEDIUM.mistN,
        half = MEDIUM.mistHalf,
        c = (2 * half) / n;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const o = (j * n + i) * 4;
          if (m[o] <= 0) continue;
          let k = 1;
          for (const r of thin)
            k *= Math.min(1, Math.max(0, r.mist(-half + (i + 0.5) * c, -half + (j + 0.5) * c, m[o + 1]) ?? 1));
          m[o] *= k;
        }
      ctx.device.queue.writeTexture({ texture: lt.mist }, halfArray(m), { bytesPerRow: n * 8, rowsPerImage: n }, [
        n,
        n,
      ]);
      lt.mistReach = mistReach(m, n, half);
    }
  }
  const cuts = out.filter((r) => r.dropTree);
  if (cuts.length) ctx.terrain.alpsDrop = (t) => cuts.some((r) => r.dropTree(t)); //
  const keeps = out.filter((r) => r.keepTree);
  if (keeps.length) {
    ctx.terrain.alpsKeep = (t) => keeps.some((r) => r.keepTree(t));
    ctx.terrain.alpsDrop = (t) => cuts.some((r) => r.dropTree(t)) || ctx.terrain.alpsKeep(t);
  }
  //
  if (cuts.length || keeps.length)
    ctx.terrain.alpsTrees = (trees) => {
      if (!Array.isArray(trees)) return trees;
      let w = 0;
      for (const t of trees) {
        if (!t.hero && ctx.terrain.alpsDrop(t)) {
          const y = ctx.terrain.alpsKeep?.(t) ? api.heightAt(t.x, t.z) : null;
          if (y == null) continue;
          t.y = y - 0.5;
        }
        trees[w++] = t;
      }
      trees.length = w;
      return trees;
    };
  const hooks = {};
  for (const k of ['lateInit', 'update', 'prepare', 'post', 'resize', 'dispose'])
    if (out.some((o) => o[k]))
      hooks[k] =
        k === 'lateInit'
          ? async (c) => {
              for (const o of out) await o[k]?.(c);
            }
          : (...a) => {
              for (const o of out) o[k]?.(...a);
            };
  const bakes = out.filter((r) => r.bakeInput);
  if (bakes.length) hooks.bakeInput = () => gather(bakes);
  const binds = out.flatMap((r) => r.landBindings || []);
  return { land: { ...land, grids }, hooks, binds };
}

const gather = (bakes) => {
  const b = bakes.map((r) => r.bakeInput() || {});
  return { meshes: b.flatMap((x) => x.meshes || []), probes: b.flatMap((x) => x.probes || []) };
};

//
function bakeOnly(ctx, land, out, api) {
  const T = ctx.terrain;
  const grids = T.grids.map((g, gi) => {
    if (gi === 0) return g;
    const n = g.n,
      c = (2 * g.half) / n,
      H = g.heights.slice();
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const h = api.heightAt(-g.half + (i + 0.5) * c, -g.half + (j + 0.5) * c);
        if (h != null && Number.isFinite(h)) H[j * n + i] = h;
      }
    return { ...g, heights: H };
  });
  grids.forEach((g, gi) => {
    if (gi) T.grids[gi].heights.set(g.heights);
  });
  T.lightGrids = grids;
  const bakes = out.filter((r) => r.bakeInput);
  return { land, hooks: bakes.length ? { bakeInput: () => gather(bakes) } : {} };
}

//
export function alpsStart(ctx, start) {
  const s = startAlps(ctx);
  s.alps = true;
  s.summit = replacesSummit(s) ? null : start(ctx);
  return s;
}
export async function alpsBuild(ctx, land, s, build) {
  const A = await buildAlps(ctx, await build(ctx, land, s.summit), s);
  ctx.terrain.alpsHooks = A.hooks;
  if (A.binds?.length && s.rock) {
    const h = s.rock.shaderHook;
    s.rock.shaderHook = { ...(h || { wgsl: '// alps' }), bindings: [...(h?.bindings || []), ...A.binds] };
  }
  return A.land;
}
export function alpsHold(s, r) {
  s.rock = r;
}
