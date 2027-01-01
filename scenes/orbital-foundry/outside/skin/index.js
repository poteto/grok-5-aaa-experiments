import * as LM from '../layout.js';
import { readProfile } from './profile.js';
import { buildSkin, shieldPlan, user, K, GATE, ownPart, Buf, assemble } from './mesh.js';
import { skinCode, hookCode, LOOK } from './shader.js';
import * as REG from './modules.js';
import { splitResolve } from './split.js';
import {
  applyDense,
  applyShip,
  denseOn,
  lodLive,
  layoutOf,
  carry,
  camPath,
  camCtx,
  camMoved,
  tourCtx,
  extraViews,
  lodSettings,
  clearance,
  wideComesClose,
  sightOf,
} from './lod.js';
import { NAMES, DENSE, loadMods, setupMods, assembleCode, buildMods, envFor, call, fail } from './loader.js';
export { readProfile, LOOK, GATE, ownPart, Buf, assemble, K, user };
export const VERSION = 7;
let CODE = '',
  installed = false,
  SPLIT;

splitResolve(GATE, (src) => SPLIT ?? /\bfn\s+sk_dense_/.test(src));
function attach(FS) {
  if (!FS || FS.starSkin) return FS;
  const d = Object.getOwnPropertyDescriptor(FS, 'wgsl');
  let cur = d?.value;
  const get = d?.get ? () => d.get.call(FS) : () => cur;
  Object.defineProperty(FS, 'wgsl', {
    configurable: true,
    enumerable: true,
    get: () => (get() || '') + CODE,
    set: (v) => {
      const t = CODE && v ? v.replace(CODE, '') : v;
      if (d?.set) d.set.call(FS, t);
      else cur = t;
    },
  });
  const h = FS.hook;
  FS.hook = (src) => hookCode(h ? h.call(FS, src) : src);
  if (!FS.prepare) FS.prepare = (m, b) => b;
  if (!FS.transit) {
    const prev = FS.ids || [FS.id];
    FS.ids = { includes: (id) => prev.includes(id) || true };
  }
  FS.starSkin = true;
  return FS;
}
let CUR = null;
async function install(pr, look, S, ctx = {}) {
  S ||= CUR?.S || (await loadMods(cfgOf(ctx), ctx));
  const t0 = performance.now();
  CODE = await assembleCode(S, pr, look, ctx);
  if (typeof S.all?.split === 'boolean') SPLIT = S.all.split;
  {
    const T = (globalThis.__skinMods.ms ||= {});
    T.shader = Math.round((T.shader || 0) + performance.now() - t0);
  }
  CUR = { S, pr, look, ctx };
  if (installed) return;
  installed = true;
  let cur = globalThis.__forgeSurf;
  if (!cur) {
    try {
      (await import('../../adopted/fresh/geo-surf.js')).installSurfaces();
    } catch {}
    cur = globalThis.__forgeSurf;
  }
  if (cur?.fresh && !cur.transit && !cur.prev) {
    const ids = cur.ids,
      d = Object.getOwnPropertyDescriptor(cur, 'wgsl');
    cur.transit = true;
    cur.ids = {
      includes(id) {
        ids.includes(id);
        return true;
      },
    };
    Object.defineProperty(cur, 'wgsl', {
      configurable: true,
      enumerable: true,
      get() {
        const w = d.get ? d.get.call(cur) : d.value;
        return w.includes('fn fs_vessel') ? w : w + '\nfn fs_vessel(s: MkSurf, x: MkExtra) -> MkSurf { return s; }\n';
      },
      set(v) {
        d.get = null;
        d.value = v;
      },
    });
  }
  if (!cur)
    cur = {
      id: '*',
      ids: { includes: () => true },
      near: [],
      wgsl: '\nfn fs_vessel(s: MkSurf, x: MkExtra) -> MkSurf { return s; }\n',
      hook: (s) => s,
      prepare: (m, b) => b,
      transit: true,
    };
  cur = attach(cur);
  const d = Object.getOwnPropertyDescriptor(globalThis, '__forgeSurf');
  if (d && (d.get || !d.configurable)) {
    globalThis.__forgeSurf = cur;
    return;
  }
  Object.defineProperty(globalThis, '__forgeSurf', {
    configurable: true,
    enumerable: true,
    get: () => cur,
    set: (v) => {
      cur = attach(v);
    },
  });
}
let shipProfile;
/*                                                                                    */
export async function loadProfile(given, layout) {
  const L = layout?.ship ? layout : LM.L || LM.default || {};
  let src = given;
  if (!src) {
    if (shipProfile === undefined) {
      shipProfile = null;
      try {
        shipProfile = await import('../ship/profile.js');
      } catch (e) {
        shipProfile = null;
      }
    }
    src = shipProfile;
  }
  return readProfile(src, L, LM);
}
const cache = new Map(),
  later = new WeakMap();
let claimed = false;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const OPTS = [
  'lod',
  'near',
  'steel',
  'inner',
  'look',
  'fxSteel',
  'fxTiles',
  'star',
  'seat',
  'bands',
  'stepCols',
  'base',
  'openings',
  'flaps',
  'force',
  'off',
  'strip',
  'breaks',
  'smallBands',
  'taper',
  'reach',
  'ease',
  'flapFrame',
  'capLen',
  'wear',
  'alt',
  'duller',
  'satin',
  'proto',
  'flat',
  'bare',
  'detail',
  'site',
  'check',
  'cap',
  'edgeLow',
  'tiles',
  'features',
  'weathering',
  'mirror',
  'dense',
  'dense-tiles',
  'dense-steel',
  'farFrom',
];

export const SHARED = 'none';
let SET = {};
try {
  SET = (await import('../host/registry.js')).SETTINGS || {};
} catch {}
function cfgOf(ctx) {
  const c = isObj(ctx?.cfg) ? ctx.cfg : {},
    o = {};
  const G = globalThis.__cfg || {};
  for (const s of [SET.skin, SET.parts?.skin, G.outside?.skin, G.outside?.parts?.skin, c.skin, G.skin])
    if (isObj(s) && !s.material && !s.omit) Object.assign(o, s);
  if (ctx?.part === 'skin') for (const k of [...Object.keys(LOOK), ...OPTS]) if (c[k] !== undefined) o[k] = c[k];
  if (isObj(o.lod) || o.lod === false) {
    o.dense = o.lod;
    delete o.lod;
  }
  return o;
}

const FAR = 1 << 16;
const farOf = (ctx, cfg) => (cfg.detail === undefined ? /^wide/.test(String(ctx?.shot ?? '')) : !cfg.detail);
const markFar = (u) => [(u[0] | (FAR << 4)) >>> 0, u[1]];

const comesClose = (ctx) => typeof ctx?.cam === 'function' && clearance((t) => ctx.cam(t), ctx.duration) < 3;
const lodOf = (ctx, cfg) =>
  (typeof cfg.lod === 'number' ? cfg.lod : undefined) ??
  (comesClose(ctx) ? 0 : ctx?.lod || (ctx?.shot === 'wide' ? 1 : 0));

function geoEnv(env, ctx, S, pr) {
  let sg;
  const get = () => (sg ||= sightOf(ctx, S.lod, pr));
  const def = (k, g) =>
    Object.defineProperty(env, k, {
      get: g,
      set(v) {
        Object.defineProperty(this, k, { value: v, writable: true, enumerable: true, configurable: true });
      },
      enumerable: true,
      configurable: true,
    });
  for (const k of ['views', 'pixelAt', 'edgeAt', 'seen', 'seenAt', 'seenBox']) def(k, () => get()[k]);
  def('sight', get);
  return env;
}
const cfgMixed = (o, ctx, pr) => (o.farFrom === false ? false : wideComesClose(ctx, pr.R));
const frameOf = (pr) => ({
  axis: [1, 0, 0],
  origin: [pr.x0, 0, 0],
  radius: pr.R,
  length: pr.x1 - pr.x0,
  belly: [0, -1, 0],
});
/* 
                                                 
                                                                                                  
                                                                                                                 
 */
export async function skin(profile, opts = {}) {
  claimed = true;
  return make(profile, opts);
}
async function make(profile, opts = {}) {
  const pr = profile?.radius && profile?.half ? profile : await loadProfile(profile, opts.layout);
  const ctx = opts.ctx || {};
  const S = await loadMods(opts, ctx);
  const knobs = {},
    geo = {};
  await setupMods(S, pr, LOOK, ctx);
  for (const n of NAMES) {
    const M = S.mods[n];
    if (M.m.legacy) continue;
    const env = envFor(S, M, pr, LOOK, ctx);
    Object.assign(knobs, (await call(M, 'look', env)) || {});
    Object.assign(geo, (await call(M, 'opts', env)) || {});
  }
  const look = {
    ...LOOK,
    ...(pr.size ? { pitch: pr.size } : {}),
    ...(pr.thick ? { thick: pr.thick } : {}),
    ...knobs,
    ...Object.fromEntries(
      Object.entries({ ...opts, ...(opts.look || {}) }).filter(
        ([k, v]) => k in LOOK && typeof v === typeof LOOK[k] && Array.isArray(v) === Array.isArray(LOOK[k]),
      ),
    ),
  };
  if (opts.openings) pr.openings = readProfile({ openings: opts.openings, r: pr.R }, {}, {}).openings;
  const { ctx: _c, ...given } = opts;
  for (const n of NAMES) if (isObj(given[n])) delete given[n];
  opts = { ...given, ...geo };
  for (const n of ['steel', 'tiles']) {
    const M = S.mods[n];
    if (M.m.legacy || !M.m.carry || S.flat.includes(n)) continue;
    const { far, near, camKey, ...o } = given;
    if (near !== undefined && camKey === undefined) o.near = near;
    try {
      M.carried = await M.m.carry.run(envFor(S, M, pr, look, ctx), o);
    } catch (e) {
      M.fail('setup', e);
    }
  }
  const CT = S.mods.tiles.carried?.model ? S.mods.tiles.carried : null;
  const plan = CT?.plan || shieldPlan(pr, { ...opts, ...look });
  if (S.flat.includes('tiles')) opts.near = false;
  S.mixed = cfgMixed(opts, ctx, pr);
  await install({ ...pr, half: plan.outer, capAt: plan.capX ?? undefined }, look, S, ctx);
  const isD = (n) => n.startsWith('dense-'),
    tm = S.mods.tiles.m,
    taker = !tm.legacy && typeof tm.take === 'function' ? tm.take : null;
  const hooks = NAMES.map((n) => S.mods[n])
    .filter(
      (M) =>
        !M.m.legacy &&
        !S.flat.includes(M.name) &&
        (!isD(M.name) || denseOn(S.lod, M.name)) &&
        (M.m.cell || M.m.geometry || M.m.take),
    )
    .map((M) => ({
      name: M.name,
      cfg: M.cfg,
      cell: M.m.cell,
      geometry: M.m.geometry,
      fail: (e) => fail(M.name, 'geometry', e),
    }));
  if (taker) {
    const early = hooks.filter((h) => isD(h.name) && h.cell);
    for (const h of early) {
      hooks.unshift({ cfg: h.cfg, cell: h.cell, fail: h.fail });
      h.cell = undefined;
    }
  }
  const takes = taker
    ? NAMES.map((n) => S.mods[n]).filter(
        (M) =>
          M.name !== 'tiles' &&
          !M.m.legacy &&
          typeof M.m.take === 'function' &&
          !S.flat.includes(M.name) &&
          denseOn(S.lod, M.name),
      )
    : [];
  const prD = { ...pr, half: plan.outer, capAt: plan.capX ?? undefined };
  const dense = NAMES.map((n) => S.mods[n])
    .filter((M) => !M.m.legacy && typeof M.m.dense === 'function' && denseOn(S.lod, M.name) && !S.flat.includes(M.name))
    .map((M) => ({
      name: M.name,
      dense: M.m.dense,
      cfg: M.cfg,
      env: envFor(S, M, prD, look, ctx),
      fail: (e) => fail(M.name, 'dense', e),
    }));
  if (dense.length) hooks.push({ cfg: {}, geometry: () => {}, fail: () => {} });
  const lod = opts.lod ?? 0;
  let near = opts.near;
  if (near === undefined) near = lod ? false : 'all';
  const star = String(opts.star ?? SHARED);
  const o2 = { ...opts, plan };
  if (/steel|both|true/.test(star))
    o2.fxSteel ??= {
      family: 'steel',
      kind: 'hull',
      ...frameOf(pr),
      ring: pr.ring,
      wave: 0.6 * look.wave,
      tint: look.tint,
      soot: look.soot ? { amount: look.soot, from: 0, to: 5 } : 0,
    };
  if (/tiles|both/.test(star)) {
    o2.fxTiles ??= { family: 'tiles', kind: 'hull', ...frameOf(pr), size: look.pitch, wear: 0.3 * look.tileWear };
    if (globalThis.__star?.tiles || opts.starOn?.includes?.('tiles')) near = false;
  }
  if (near === 'all' || near === true) near = () => true;
  else if (near && typeof near === 'object') {
    const n = near;
    near = (x, th) => x > n.x0 && x < n.x1 && th > (n.th0 ?? -1e9) && th < (n.th1 ?? 1e9);
  }
  const late = !!(
    ctx.mods?.steel?.skinLate &&
    ctx.live?.('steel') &&
    typeof ctx.add === 'function' &&
    S.lod.early !== true
  );
  const inGeo =
    late &&
    !CT &&
    DENSE.some((n) => {
      const m = S.mods[n].m;
      return !m.legacy && denseOn(S.lod, n) && (m.cell || m.geometry || m.take || (m.opts && !m.dense));
    });
  const G0 = globalThis.__cfg || {},
    known =
      inGeo &&
      !ctx.camHeld &&
      !ctx.tune?.camera &&
      !ctx.tune?.cam &&
      !G0.hold &&
      !G0.outside?.hold &&
      !G0.outside?.shots &&
      REG.CAMS?.[ctx.shot];
  const gctx = tourCtx(known ? camCtx(ctx, known) : ctx, S.lod);
  const key = JSON.stringify([
    inGeo ? ctx.shot : 0,
    S.wear,
    S.alts,
    NAMES.map((n) => [S.mods[n].from, S.mods[n].cfg]),
    lod,
    typeof opts.near === 'function' ? Math.random() : opts.near,
    opts.steel,
    opts.inner,
    look,
    o2.fxSteel,
    o2.fxTiles,
    pr.x0,
    pr.x1,
    pr.R,
    pr.noseX,
    pr.openings,
    opts.strip,
    opts.reach,
    opts.camKey,
    !!opts.far,
    S.lod,
    late,
    dense.length && !late ? ctx.shot : 0,
    inGeo ? extraViews(ctx, S.lod) : 0,
  ]);
  const t0 = performance.now(),
    fresh = !cache.has(key);
  const once = async (gctx, name) => {
    const undo = takes.map((M) =>
      taker((c, band, g) => {
        const keep = g.cfg;
        g.cfg = M.cfg;
        try {
          return M.m.take(c, band, g);
        } catch (e) {
          fail(M.name, 'take', e);
        } finally {
          g.cfg = keep;
        }
      }),
    );
    return await (async (m) => {
      for (const u of undo) if (typeof u === 'function') u();
      let geo = m.geo;
      if (CT && hooks.length) {
        const g = buildSkin(pr, {
          ...o2,
          ...look,
          geo: { env: envFor(S, S.mods.tiles, pr, look, ctx), mods: hooks },
          lod,
          near: near || null,
          name: m.name + '-own',
          onlyOwn: true,
        });
        geo = g.geo;
        for (const p of g.parts) p.user = [(p.user[0] | (1 << 21)) >>> 0, p.user[1]];
        if (g.parts.length) m.extra = [{ id: 'skin-own', model: g }];
      }
      const far = (q) => {
        if (opts.far)
          for (const w of [q, ...(q.extra || []).map((e) => e.model)])
            for (const p of w.parts || []) if (p.user) p.user = markFar(p.user);
        return q;
      };
      if (S.lod.on && (dense.length || m.parts.some((p) => p.dense) || m.dense || geo?.pending?.length)) {
        const layouts = {};
        let read = false;
        const run = async (base, c) => {
          const envs = {};
          for (const n of ['steel', 'tiles', 'features', 'weathering']) {
            const M = S.mods[n];
            envs[n] = envFor(S, M, prD, look, c);
            if (!dense.length || read) continue;
            try {
              const l = await layoutOf(M.m, n === 'tiles' && geo ? geo : { ...envs[n], geo, model: base }, n);
              if (l) layouts[n] = l;
            } catch (e) {
              fail(n, 'layout', e);
            }
          }
          read = true;
          const H = dense.map((h) => ({ ...h, env: envFor(S, S.mods[h.name], prD, look, c) }));
          try {
            return far(
              await applyDense(base, geo, H, {
                S: S.lod,
                pr: prD,
                ctx: c,
                layouts,
                envs,
                live: await lodLive(S.lod, REG.LOD),
                fail: (e) => fail('skin', 'dense', e),
              }),
            );
          } catch (e) {
            fail('skin', 'dense', e);
            return base;
          }
        };
        if (late) {
          const held = m.parts.map((p) => p.dense),
            whole = m.dense;
          if (held.some(Boolean) || whole) {
            m = { ...m, parts: m.parts.map(({ dense, ...p }) => p) };
            delete m.dense;
          }
          later.set(m, (placed, c) =>
            run(
              held.some(Boolean) || whole
                ? {
                    ...placed,
                    ...(whole ? { dense: whole } : {}),
                    parts: placed.parts.map((p, i) => (held[i] ? { ...p, dense: held[i] } : p)),
                  }
                : placed,
              c,
            ),
          );
        } else m = await run(m, ctx);
      } else if (m.parts.some((p) => p.dense) || m.dense) {
        m = { ...m, parts: m.parts.map(({ dense, ...p }) => p) };
        delete m.dense;
      }
      return far(m);
    })(
      CT
        ? { ...CT.model, parts: CT.model.parts.map((p) => ({ ...p })) }
        : buildSkin(pr, {
            ...o2,
            ...look,
            geo: hooks.length
              ? { env: geoEnv(envFor(S, S.mods.tiles, pr, look, gctx), ctx, S, prD), mods: hooks }
              : null,
            lod,
            near: near || null,
            name,
          }),
    );
  };
  if (fresh) {
    const m = await once(gctx, opts.name || `starship-skin-${cache.size}`);
    if (inGeo) {
      const used = camPath(gctx),
        run = later.get(m);
      later.set(m, async (placed, c) => {
        if (!camMoved(used, camPath(tourCtx(c, S.lod)))) return run ? run(placed, c) : placed;
        const t1 = performance.now();
        const tc = tourCtx(c, S.lod);
        for (const n of DENSE) {
          const M = S.mods[n];
          if (!M.m.legacy && M.m.opts) await call(M, 'opts', envFor(S, M, pr, LOOK, tc));
        }
        const again = await once(tc, m.name + '-final'),
          r2 = later.get(again);
        const T = (globalThis.__skinMods.ms ||= {});
        T.rebuild = Math.round((T.rebuild || 0) + performance.now() - t1);
        return r2 ? r2(again, c) : again;
      });
    }
    cache.set(key, m);
  }
  if (fresh) {
    const T = (globalThis.__skinMods.ms ||= {});
    T.geometry = Math.round((T.geometry || 0) + performance.now() - t0);
  }
  return cache.get(key);
}
/* 
                                                                                                    
                                                                                                     
                                                                       
 */
export function finish(kind = 'tiles', o = {}) {
  if (!installed)
    install(readProfile(null, LM.L || LM.default || {}, LM), { ...LOOK, ...(globalThis.__cfg?.skin || {}) });
  const seed = (o.seed ?? 7) * 7919;
  if (kind === 'steel')
    return {
      user: user(K.psteel, (o.flap || 0) | ((o.sub || 0) << 8), seed),
      extra: [o.rough ?? 0, o.heat ?? 0, o.soot ?? 0, o.panel ?? 0],
      finish: 'brushed',
      finishId: 9,
      flags: 2,
      tint: o.tint || [1, 1, 1],
      skin: 'steel',
      fxSurface: o.fx ?? false,
    };
  return {
    user: user(K.ptiles, (o.flap || 0) | ((o.sub || 0) << 8), seed),
    extra: [o.scale ?? 1, o.heat ?? 0.5, 0, 0],
    finish: 'paint-black',
    finishId: 3,
    flags: 2,
    tint: o.tint || [1, 1, 1],
    skin: 'tiles',
    fxSurface: o.fx ?? false,
  };
}
/*                                                                */
export function dress(model, test, kind, o) {
  for (const p of model.parts || [])
    if (typeof test === 'function' ? test(p) : test instanceof RegExp ? test.test(p.name || '') : p.name === test) {
      const keepUv = p.flags !== undefined && p.flags & 1;
      Object.assign(p, finish(kind, o));
      if (keepUv) p.flags |= 1;
      delete p.color;
      delete p.zone;
      delete p.material;
    }
  return model;
}
const hashOf = (s) => {
  let h = 7;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return h;
};
const served = new WeakSet();
/*                                                                           */
function nearFor(ctx, cfg, lod, pr) {
  if (cfg.near !== undefined) return {};
  let cams = [];
  try {
    const d = ctx.duration || 5;
    if (typeof ctx.cam === 'function')
      cams = [0, 0.25, 0.5, 0.75, 1].map((t) => ctx.cam(t * d)?.position).filter(Boolean);
  } catch {}
  if (!cams.length) return {};
  for (const v of extraViews(ctx, lodSettings(cfg, ctx))) cams.push(v.position);
  const reach = cfg.reach ?? 10;
  const close = cams.filter((c) => Math.hypot(c[1], c[2]) - pr.R < reach);
  if (!close.length && lod) return { near: false };
  for (const o of pr.openings) close.push(pr.point((o.x0 + o.x1) / 2, (o.th0 + o.th1) / 2, 2));
  if (!close.length) return {};
  return {
    camKey: close.map((c) => c.map((v) => Math.round(v))),
    near: (x, th) => {
      const p = pr.point(x, th, 0);
      return close.some((c) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) < reach);
    },
  };
}
/*                                                            */
export async function shipSkin({ profile, ctx = {} } = {}) {
  const cfg = cfgOf(ctx);
  if (cfg.off || cfg.bare || (ctx.live && !ctx.live('skin'))) return null;
  try {
    return await hooksFor(profile, ctx, cfg);
  } catch (e) {
    console.error('skin:', e?.stack || e);
    failed = e;
    return null;
  }
}
let failed = null;
const perCtx = new WeakMap(),
  models = new WeakMap();
async function hooksFor(profile, ctx, cfg) {
  const pr = await loadProfile(profile, ctx.layout);
  const lod = lodOf(ctx, cfg);
  const steel = isObj(cfg.steel) ? 'under' : (cfg.steel ?? 'under');
  const model = await make(pr, {
    ...nearFor(ctx, cfg, lod, pr),
    ...cfg,
    steel,
    ...(isObj(cfg.steel) ? { steel: cfg.steel } : {}),
    lod,
    far: farOf(ctx, cfg),
    inner: cfg.inner ?? false,
    starOn: ctx.star,
    ctx,
  });
  const far = farOf(ctx, cfg);
  const S = CUR.S;
  perCtx.set(ctx, CUR);
  models.set(ctx, model);
  const own = NAMES.map((n) => S.mods[n]).filter((M) => !M.m.legacy);
  const hfx = /steel|both|true/.test(String(cfg.star ?? SHARED))
    ? { family: 'steel', kind: 'hull', ...frameOf(pr), ring: pr.ring }
    : false;
  const shared = String(cfg.star ?? SHARED),
    star = /steel|both|true/.test(shared);
  const sfx = star ? { family: 'steel', kind: 'flap' } : false,
    tfx = /tiles|both/.test(shared) ? { family: 'tiles', kind: 'flap', size: pr.size || LOOK.pitch } : false;
  served.add(ctx);
  globalThis.__starSkin = model.meta.skin;
  const hooks = {
    omit: (region, info) => {
      for (const M of own)
        if (M.m.omit) {
          try {
            const v = M.m.omit(region, info || {});
            if (v !== undefined && v !== null) return v;
          } catch (e) {
            M.fail('omit', e);
          }
        }
      return region === 'hullTile' || (region === 'hullSteel' && steel === true);
    },
    material(region, info = {}) {
      let v = base(region, info);
      const cm = S.mods[/Tile/.test(region) ? 'tiles' : 'steel'];
      if (cm.m.carry && cm.carried?.hooks) {
        try {
          const w = cm.carried.hooks.material(region, info);
          if (w !== undefined) v = w && { ...w };
        } catch (e) {
          fail(cm.name, 'material', e);
        }
      }
      for (const M of own)
        if (M.m.material) {
          try {
            const w = M.m.material(region, info, v);
            if (w !== undefined) v = w;
          } catch (e) {
            M.fail('material', e);
          }
        }
      if (v?.dense) {
        v = { ...v };
        carry({ parts: [v] }, S.lod.on);
      }
      if (far && v?.user) v = { ...v, user: markFar(v.user) };
      return v;
    },
    build: (region, info) => {
      let v =
        region === 'hullTile'
          ? [
              { id: 'skin', model },
              ...(model.extra || []),
              ...(S.mods.tiles.m.carry ? S.mods.tiles.carried?.more || [] : []),
            ]
          : null;
      for (const M of own)
        if (M.m.region) {
          try {
            const w = M.m.region(region, info || {}, v);
            if (w !== undefined) {
              v = w;
              for (const it of [].concat(w || []))
                if (it && (it.model || it) !== model) carry(it.model || it, S.lod.on);
            }
          } catch (e) {
            M.fail('region', e);
          }
        }
      return v;
    },
  };
  function base(region, info) {
    if (region === 'hullSteel')
      return steel === false
        ? null
        : {
            user: user(K.steel),
            extra: [0, 0, 0, 0],
            finish: 'brushed',
            finishId: 9,
            tint: [1, 1, 1],
            skin: 'steel',
            fxSurface: cfg.fxSteel ?? (hfx && info.part?.fxSurface ? info.part.fxSurface : hfx),
          };
    if (cfg.flaps === false) return null;
    const seed = hashOf(info.of),
      fwd = /fwd|fore/i.test(String(info.of));
    const FL = pr.flaps.filter((q) => q.outline?.length === 4 && q.dir && q.up).slice(0, 4);
    let flap = cfg.flapFrame === false ? 0 : FL.findIndex((q) => q.id === info.of) + 1;
    const bb = info.part?.bounds;
    if (flap && bb?.min && bb?.max) {
      const a = FL[flap - 1].a,
        m = bb.min.map((v, i) => (v + bb.max[i]) / 2);
      if (
        Math.hypot(m[0] - a[0], m[1] - a[1], m[2] - a[2]) > (FL[flap - 1].len || 12) + 2 ||
        Math.hypot(m[1], m[2]) < 1.5
      )
        flap = 0;
    }
    const fin = String(info.part?.name || '')
        .replace(/^ss-/, '')
        .split('@')[0],
      F = FL[flap - 1];
    switch (region) {
      case 'flapTile': {
        const sub = !F ? 0 : /rim/i.test(fin) ? 1 : /edge/i.test(fin) ? 2 : fin === 'tileS' ? 3 : 0;
        const rim = F?.rimTile || 0.15;
        return finish('tiles', {
          seed,
          flap,
          sub,
          scale: sub >= 2 ? (F.rimTile || 0.16) / LOOK.pitch : 1,
          heat: fwd ? 0.7 : 0.6,
          fx: tfx && sub ? { ...tfx, size: rim } : tfx,
        });
      }
      case 'coverTile':
        return finish('tiles', {
          seed: seed + 1,
          heat: 0.8,
          scale: 0.65,
          fx: tfx && { ...tfx, size: tfx.size * 0.65 },
        });
      case 'flapSteel': {
        const sub = /edge/i.test(fin) ? 2 : 0;
        return finish('steel', {
          seed,
          flap,
          sub,
          heat: flap ? 0.15 : 0.3,
          soot: fwd ? 0 : 0.12,
          panel: sub ? 2 : 1,
          fx: sfx,
        });
      }
      case 'coverSteel':
        return F && F.xa !== undefined
          ? finish('steel', { seed: seed + 1, sub: 4, rough: F.xa + 0.9, heat: 0.3, panel: 2, fx: sfx })
          : finish('steel', { seed: seed + 1, heat: 0.4, panel: 2, fx: sfx });
      case 'door':
        return finish('steel', { seed, rough: 0.25, panel: 2, fx: sfx });
    }
    return null;
  }
  return hooks;
}

globalThis.__shipSkin = shipSkin;
export async function build(ctx = {}) {
  const cfg = cfgOf(ctx);
  if (cfg.off || ctx.cfg?.skin === false) return { statics: [] };
  if (cfg.bare) return { statics: [], steel: 'own' };
  const out = await buildBase(ctx, cfg),
    cur = perCtx.get(ctx) || (out.anchors || out.skinned ? CUR : null);
  delete out.skinned;
  if (!cur) return out;
  if (models.has(ctx)) {
    const more = await applyShip(models.get(ctx), ctx);
    if (more.length) out.statics = [...(out.statics || []), ...more];
  }
  const late = !!(ctx.mods?.steel?.skinLate && ctx.live?.('steel'));
  if (late) perCtx.set(ctx, cur);
  const after = (n) => n === 'mirror' || (DENSE.includes(n) && cur.S.lod.early !== true);
  return buildMods(cur.S, ctx, out, cur.pr, cur.look, late ? NAMES.filter((n) => !after(n)) : NAMES);
}
/*                                    */
export async function buildLate(ctx) {
  const cur = perCtx.get(ctx);
  if (!cur) return {};
  const base = models.get(ctx),
    run = base && later.get(base);
  if (run) {
    const it = ctx.items.find(
      (q) => q.model === base || (q.model?.mesh && q.model.mesh.positions === base.mesh?.positions),
    );
    if (it) {
      const m = await run(it.model, ctx);
      if (m !== it.model) {
        const put = (id, model) => {
          const k = ctx.add(id, model);
          const q = ctx.byId?.get(k) || ctx.items[ctx.items.length - 1];
          q.rest = it.rest;
          q.xf = it.xf;
        };
        it.model = m.mesh.positions === base.mesh?.positions || !ctx._model ? m : ctx._model(m, it.id, {});
        for (const e of m.extra || []) if (!(base.extra || []).includes(e)) put(e.id, e.model);
        for (const e of await applyShip(m, ctx)) put(e.id, e.model);
      }
    }
  }
  const r = await buildMods(
    cur.S,
    ctx,
    {},
    cur.pr,
    cur.look,
    cur.S.lod.early !== true ? [...DENSE, 'mirror'] : ['mirror'],
  );
  if (!r.statics?.length) delete r.statics;
  return r;
}
async function buildBase(ctx, cfg) {
  const built = ctx.built?.ship || ctx.parts?.ship;
  if (failed) {
    const e = failed;
    failed = null;
    throw e;
  }
  if (served.has(ctx)) {
    served.delete(ctx);
    return { statics: [], anchors: { skin: globalThis.__starSkin } };
  }
  if (built?.skin || (claimed && cfg.force !== true)) return { statics: [] };
  const lod = lodOf(ctx, cfg);
  const items = (ctx.items || []).filter((it) => it.slot === 'ship' || /^ship-/.test(it.id));
  const tagged = items.some((it) => it.model?.parts?.some((p) => p.shipSkin));
  if (tagged) {
    const hooks = await hooksFor(ctx.mods?.ship?.profile, ctx, cfg);
    served.delete(ctx);
    for (const it of items) {
      const m = it.model;
      if (!m?.parts?.some((p) => p.shipSkin)) continue;
      const I = m.mesh.indices.slice();
      const parts = m.parts.map((p) => {
        if (!p.shipSkin) return p;
        const info = { of: p.shipSkinOf, model: m.name, part: p };
        if (hooks.omit(p.shipSkin, info)) {
          I.fill(I[p.start], p.start, p.start + p.count);
          return p;
        }
        const o = hooks.material(p.shipSkin, info);
        return o ? { ...p, ...o } : p;
      });
      it.model = { ...m, name: m.name + '-skinned', parts, mesh: { ...m.mesh, indices: I } };
    }
    return { statics: hooks.build('hullTile') || [], anchors: { skin: globalThis.__starSkin } };
  }
  if (ctx.standin?.('ship')) {
    const pr = await loadProfile(null, ctx.layout);
    await install(
      pr,
      {
        ...LOOK,
        ...Object.fromEntries(Object.entries(cfg).filter(([k, v]) => k in LOOK && typeof v === typeof LOOK[k])),
      },
      await loadMods(cfg, ctx),
      ctx,
    );
    for (const it of items)
      for (const p of it.model?.parts || []) {
        const big = p.bounds && p.bounds.max[0] - p.bounds.min[0] > 20;
        if (p.skin === 'steel' && big) Object.assign(p, { user: user(K.steel), extra: [0, 0, 0, 0], tint: [1, 1, 1] });
        else if (p.skin === 'steel') Object.assign(p, finish('steel', { heat: 0.3, panel: 1 }), { flags: p.flags });
        else if (p.skin === 'tiles') Object.assign(p, finish('tiles'), { flags: p.flags });
      }
    return { statics: [], skinned: true };
  }
  const pr = await loadProfile(ctx.profile || built?.profile || null, ctx.layout);
  const model = await make(pr, { ...nearFor(ctx, cfg, lod, pr), ...cfg, lod, far: farOf(ctx, cfg), ctx });
  globalThis.__starSkin = model.meta.skin;
  return { statics: [{ id: 'skin', model }, ...(model.extra || [])], anchors: { skin: model.meta.skin } };
}
export default { build, skin, shipSkin, finish, dress, loadProfile, LOOK, VERSION, SHARED };
/*leanmem*/ (globalThis.__leanMem ||= []).push([
  'skin-cache',
  () => {
    cache.clear();
  },
]);
