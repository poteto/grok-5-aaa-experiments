import { createRibbons } from './ribbon.js';
import { lensInfo } from '../../modules/forest/lens.js';
import { buildLibrary, librarySteps, addPatches } from './lib.js';
import { floraOf } from './env.js';
import { createRenderer, Instances, IW } from './render.js';
import { place } from './place.js';
import { VKEEP, vkeepOld } from '../rvalley/lead-keep.js';
import { isWide } from './util.js';
import { filmEnv, eventClearing } from './film.js';
import { dressKnob } from '../hero/dressknob.js';
import { denseTufts } from './dense-tufts.js';

function shotCams(F, r) {
  const out = [];
  try {
    for (const s of F.shots || []) {
      const a = Math.max(s.t0, F.cut?.t0 ?? s.t0),
        b = Math.min(s.t1, F.cut?.t1 ?? s.t1);
      if (b - a < 0.02) continue;
      let path = 0,
        last = null;
      for (let i = 0; i <= 8; i++) {
        const p = s.at(a + 0.01 + ((b - a - 0.02) * i) / 8).position;
        if (last) path += Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]);
        last = p;
      }
      const n = Math.max(3, Math.min(12, Math.ceil((b - a) / 0.6)), Math.min(24, Math.ceil(path / 0.5))),
        cams = [];
      for (let i = 0; i < n; i++) {
        const c = s.at(a + 0.01 + ((b - a - 0.02) * i) / (n - 1)),
          fovY = c.fovY > 3 ? (c.fovY * Math.PI) / 180 : c.fovY;
        const H = 1080,
          focal = 0.010125 / Math.tan(fovY / 2),
          focus = Math.max(
            focal * 1.5,
            c.focusDist ||
              Math.hypot(c.target[0] - c.position[0], c.target[1] - c.position[1], c.target[2] - c.position[2]),
          );
        const k = (r.height || H) / H;
        const fx = F.foxAt?.(a + 0.01 + ((b - a - 0.02) * i) / (n - 1));
        cams.push({
          fox: fx ? [fx[0], fx[1], fx[2]] : null,
          position: [...c.position],
          target: [...c.target],
          fovY,
          lens: {
            focus,
            cocInf: ((0.5 * focal * focal) / ((c.fStop || 8) * (focus - focal)) / 0.02025) * H * k,
            maxCoc: 0.03 * H * k,
          },
        });
      }
      const cp = F.layout?.calmPatch,
        first = !out.length,
        own = first || cp?.shot === s.id;
      const mc = cams[cams.length >> 1],
        wide = isWide(mc.fovY, (mc.lens.focus * Math.tan(mc.fovY / 2) * 16) / 9),
        calm = own || wide;
      const pa = own && cp && (!cp.shot || cp.shot === s.id) && typeof cp.at === 'function' ? cp.at : null;
      const sites =
        calm && Array.isArray(F.layout?.eventSites)
          ? F.layout.eventSites.filter(
              (e) =>
                e &&
                e.kind === 'calm' &&
                !/bare|lane/i.test((e.id || '') + ' ' + (e.note || '')) &&
                Number.isFinite(e.x) &&
                (e.shot === s.id || !(F.shots || []).some((q) => q.id === e.shot)),
            )
          : [];
      out.push({
        id: s.id,
        t0: out.length ? a : -1e9,
        t1: b,
        cams,
        calm,
        patch: sites.length
          ? (x, z) => (sites.some((e) => Math.hypot(x - e.x, z - e.z) < (e.r || 0.8)) ? 1 : pa ? pa(x, z) : 0)
          : pa,
      });
    }
    if (out.length) out[out.length - 1].t1 = 1e9;
  } catch (e) {
    return null;
  }
  return out;
}

let ahead = null,
  taken = false;
const libOpts = (ctx, sun, flora) => ({
  seed: ctx.seed || 1,
  sunEl: Math.asin(Math.min(0.9, Math.max(0.05, sun[1]))),
  flora: ctx.options?.cover?.place?.flora || flora,
});
const sameLib = (a, b) => a.seed === b.seed && a.flora === b.flora && Math.abs(a.sunEl - b.sunEl) < 1e-4;
function startAhead(ctx) {
  const opt = ctx.options?.cover;
  if (opt === false || opt?.ahead === false) return null;
  const F = ctx.film || ctx.world?.film,
    sun = ctx.renderer?.sun?.dir || F?.sunDir;
  if (!F?.layout || !sun) return null;
  const o = libOpts(ctx, sun, opt?.env?.flora || floraOf({ flora: F.layout.flora, meta: F.meta }));
  if (ahead && sameLib(ahead.o, o)) return ahead;
  const A = (ahead = { o, g: librarySteps(o), lib: null, ms: 0, n: 0, fox: 0 });
  A.run = (budget) => {
    const t = performance.now();
    try {
      while (!A.lib) {
        const s = A.g.next();
        A.n++;
        if (s.done) A.lib = s.value;
        else if (performance.now() - t > budget) break;
      }
    } catch (e) {
      A.dead = true;
    }
    A.ms += performance.now() - t;
    return A.lib;
  };
  return A;
}

export function prebuild(ctx, ms = 1e9) {
  const A = startAhead(ctx);
  return A ? !!A.run(ms) : false;
}
export function early(ctx) {
  const opt = ctx.options?.cover;
  if (opt === false || opt?.ahead === false) return;
  const w = ctx.world,
    t0 = performance.now();
  let A = null;
  taken = false;
  ahead = null;
  const next = (f, ms = 0) => {
    const h = setTimeout(f, ms);
    h?.unref?.();
  };
  const tick = () => {
    if (taken || (A && ahead !== A) || performance.now() - t0 > 30000) return;
    if (!w.motion && !w.fox) return next(tick, 5);
    try {
      A ||= startAhead(ctx);
    } catch (e) {
      return;
    }
    if (!A || A.dead) return;
    const m0 = A.ms,
      done = A.run(25);
    if (!w.fox) A.fox += A.ms - m0;
    if (done || A.dead) return;
    next(tick);
  };
  next(tick);
}
function takeLibrary(o) {
  const A = ahead;
  ahead = null;
  taken = true;
  if (!A || A.dead || !sameLib(A.o, o)) return { lib: buildLibrary(o), pre: 0, fox: 0 };
  const pre = A.ms;
  const lib = A.lib || A.run(1e9);
  return lib ? { lib, pre: Math.round(pre), fox: Math.round(A.fox) } : { lib: buildLibrary(o), pre: 0, fox: 0 };
}

export async function create(ctx) {
  const opt = ctx.options?.cover;
  if (opt === false) {
    taken = true;
    return null;
  }
  const O = opt || {},
    w = ctx.world,
    r = ctx.renderer,
    F = ctx.film || w.film,
    t0 = performance.now();
  vkeepOld(true);
  const { env, sun, impact } = filmEnv(F, w, O, { seed: ctx.seed || 1, wind: r.settings?.wind, sun: r.sun?.dir });
  const L = F.layout;
  const t1 = performance.now();
  const { lib, pre, fox } = takeLibrary(libOpts(ctx, sun, env.flora));
  const t2 = performance.now();
  const I = new Instances(30000);
  I.sunAz = Math.atan2(sun[2], sun[0]);
  const res = place(lib, I, env, {
    flora: env.flora,
    ...(F.meta?.cover || {}),
    ...(L.coverOpts || {}),
    ...(F.rwood ? { undergrowth: F.rwood.under() } : {}),
    ...(O.place || {}),
  });
  for (const [A, p] of addPatches(lib, res.debris || [], ctx.seed || 1))
    I.add(A, p.x, p.y, p.z, 1, 0, { tint: [1, 1, 1], sway: 0 });
  if (F.rwood) {
    const n0 = I.n;
    try {
      res.stats.rwood = F.rwood.dress(lib, I, sun);
    } catch (e) {
      I.n = n0;
      console.warn('[rwood] dress skipped', e);
      if (ctx.options?.filmStrict) throw e;
    }
  }
  const t3 = performance.now();
  for (let i = 0; i < I.n; i++) {
    const q = i * IW,
      f = I.f,
      A = lib.arch[f[q + 15]],
      h = A.top * f[q + 3] * f[q + 10];
    if (h > 1.4 && !A.stand && !A.under && Math.hypot(f[q] - impact[0], f[q + 2] - impact[1]) < 40)
      F.addOccluder?.({ x: f[q], z: f[q + 2], r: A.foot * f[q + 3] * 0.4, h });
  }
  let extra = null;
  if (O.dense !== false && !O.splats && ctx.options?.lod !== false && ctx.options?.lod !== 0) {
    const n0 = I.n;
    try {
      extra = { from: n0, shot: 'catch', list: denseTufts(lib, I, env, res.guard, 'catch') };
    } catch (e) {
      I.n = n0;
      extra = null;
      console.warn('[cover dense] tufts', e);
    }
  }
  if (VKEEP.on) {
    vkeepOld(false);
    for (let i = 0; i < I.n; i++) {
      const q = i * IW;
      I.f[q + 1] += VKEEP.delta(I.f[q], I.f[q + 2]);
    }
  }
  let core = O.splats ? w.splats : null,
    own = false;
  if (!core?.add) {
    core = O.splats ? (await import('../../modules/splats/core.js')).createCore(ctx) : createRibbons(ctx);
    if (O.splats) w.splats = core;
    own = true;
  }
  const gen = createRenderer(ctx, core, lib, I, {
    extra,
    shots: shotCams(F, r),
    dress: L.heroWood?.dress,
    knob: dressKnob(w, F),
    look: { ...(F.meta?.coverLook || {}), ...(L.coverLook || {}), ...(res.look || {}), ...(O.look || {}) },
    lit: F.wgsl?.(),
    lens: (f) => lensInfo(f, r, w),
  });
  core.add(gen);
  const stats = {
    ...res.stats,
    libMs: Math.round(t2 - t1),
    preMs: pre,
    preFoxMs: fox,
    envMs: Math.round(t1 - t0),
    loadMs: Math.round(performance.now() - t0),
    views: env.views.length,
    trees: env.trees.length,
    corridors: res.guard.corridors.length,
  };
  gen.stats.load = stats;
  if (O.quality != null) gen.params.quality = O.quality;
  w.cover = {
    refix: () => {
      gen.replan?.(shotCams(F, r));
    },
    core,
    params: gen.params,
    stats,
    gen,
    guard: res.guard,
    clear: (x, z, rad = 1) => gen.clear((px, py, pz, pr) => Math.hypot(px - x, pz - z) < rad + pr * 0.5),
    plants(x, z, rad = 5) {
      const o = [];
      for (let i = 0; i < I.n; i++) {
        const q = i * IW,
          f = I.f;
        if (Math.hypot(f[q] - x, f[q + 2] - z) > rad || (extra && i >= extra.from)) continue;
        const A = lib.arch[f[q + 15]];
        o.push({
          group: A.group,
          x: f[q],
          y: f[q + 1],
          z: f[q + 2],
          h: A.top * f[q + 3] * f[q + 10],
          r: A.foot * f[q + 3],
        });
      }
      return o;
    },
  };
  console.log('[cover]', JSON.stringify(stats));
  if (!own) {
    (w.probeFeatures ||= {}).cover = (on) => {
      gen.on = !!on;
    };
    return { name: 'cover', stats: gen.stats, params: gen.params, plants: w.cover.plants };
  }
  const m = core.module;
  m.order = 1200;
  m.stats = gen.stats;
  m.params = gen.params;
  m.plants = w.cover.plants;
  m.staticShadow = true;
  m.shadowSource = () => [
    null,
    m._off ? 0 : 1,
    gen.params.shadow,
    gen.params.shadowK,
    gen.stats.cleared || 0,
    gen.params.ease *
      (gen.params.easeThin + 2 * gen.params.easeBow) *
      w.tunables.dress.strength *
      w.tunables.dress.grass,
  ];
  return m;
}

export function ready(ctx) {
  const w = ctx.world,
    c = w.cover;
  if (!c?.gen?.clear) return;
  const test0 = eventClearing(ctx.film || w.film, w),
    F_ = ctx.film || w.film,
    open = (F_?.meta || F_?.layout?.meta)?.coverOpen || [];
  const test = open.length
    ? (x, y, z, r, h) =>
        open.some((q) => Math.hypot(x - q[0], z - q[1]) < q[2]) || (test0 ? test0(x, y, z, r, h) : false)
    : test0;
  if (test) c.stats.cleared = c.gen.clear(test);
  c.refix?.();
}
