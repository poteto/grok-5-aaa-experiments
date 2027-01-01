import { EVENTS, BASE_EVENTS } from './config.js';
import { buildBough } from './bough.js';
import { buildBrush } from './brush.js';
import { buildArch } from './arch.js';
import { createRenderer, pipelines, LOOK } from './render.js';
import { stageShed, stageBrush, stageArch } from './stage.js';
import { calmBehind } from './sight.js';
import { clearShots } from './clear.js';

const BUILD = { arch: buildArch, bough: buildBough, brush: buildBrush };

export const authored = false;

export function early(ctx) {
  const F = ctx.film,
    O = ctx.options || {},
    list = O.events || F?.meta?.options?.events || F?.layout?.events || EVENTS;
  if (
    !F?.wgsl ||
    !ctx.renderer?.device ||
    O.earlyGpu === false ||
    O.eventsLate ||
    !Array.isArray(list) ||
    !list.some((e) => e && !e.off)
  )
    return;
  try {
    pipelines(ctx.renderer, { wgsl: F.wgsl(), hosted: true });
  } catch (e) {
    console.warn('events early pipelines: ' + e);
  }
}

export async function create(ctx) {
  const F = ctx.film,
    O = ctx.options || {};
  let list = O.events || F.meta?.options?.events || F.layout?.events;
  if (!list) {
    list = EVENTS.slice();
    for (const h of F.heroesOf?.('event-shed', 'event-brush') || []) {
      const kind = h.kind === 'event-shed' ? 'arch' : 'brush',
        e = { id: h.id || h.kind, kind, pos: [h.x, h.y ?? F.height(h.x, h.z), h.z], ...h };
      if (h.rot != null && !h.dir) e.dir = [Math.cos(h.rot), 0, Math.sin(h.rot)];
      if (h.size && !h.scale) e.scale = kind === 'arch' ? h.size / 1.2 : h.size;
      if (kind === 'brush') e.follow = false;
      else {
        e.cause = h.cause || 'gust';
        e.t ??= F.leap.gather - 3;
      }
      list = list.filter((q) => q.kind !== kind || q.hero);
      e.hero = true;
      list.push(e);
    }
  }
  if (!list || !list.length) return null;
  const staged = [];
  for (const c of list) {
    if (!c || c.off) continue;
    let e = c;
    try {
      if (c.kind === 'arch' && !(c.pos && c.t != null)) e = stageArch(F, c, ctx.world);
      else if (c.kind === 'bough' && (!c.pos || c.t == null)) {
        const s = stageShed(F, c);
        e = !s ? null : c.pos ? { ...c, t: s.t } : s;
      } else if (c.kind === 'brush')
        e = stageBrush(
          F,
          c,
          staged
            .filter((q) => q.cause === 'touch')
            .flatMap((q) => {
              const p = F.foxAt(q.t);
              return (
                q.reach ? [0.6, 1.2, q.reach] : q.fan ? [0.6 * q.back, 1.05 * q.back] : [0.6 * q.scale, 1.1 * q.scale]
              ).map((k) => [p[0] - q.dir[0] * k, 0, p[2] - q.dir[2] * k, q.t]);
            }),
        );
    } catch (err) {
      console.error('events staging: ' + (err.stack || err));
      e = null;
    }
    if (e) staged.push(e);
  }
  const quality = O.eventsQuality ?? F.meta?.options?.eventsQuality ?? F.meta?.eventsQuality ?? 1;
  const out = await createEvents(ctx, {
    events: staged,
    quality,
    t0: 0,
    film0: F.cut?.t0 || 0,
    ground: (x, z) => F.height(x, z),
    wgsl: F.wgsl?.(),
    hosted: true,
  });
  if (!out) return null;
  settle = () => {
    for (const e of out.solid.events) clearShots(F, e);
  };
  for (const e of out.solid.events)
    if (e.kind === 'bough' && e.cfg.staged && (e.cfg.calm ?? !e.cfg.fan)) {
      const f = e.focus,
        g = F.height(f[0], f[2]);
      e.stats.calmed = calmBehind(
        ctx.world,
        F.cameraAt(e.at + 0.5),
        [f[0], g, f[2]],
        0.6 * (e.stats.spanM || 1.2),
        1.0,
        8,
      );
    }
  for (const e of out.solid.events)
    if (e.kind === 'bough')
      F.addOccluder?.({
        x: e.focus[0],
        z: e.focus[2],
        r: (e.cfg.kind === 'arch' ? 0.3 : 0.6) * (e.cfg.scale || 1),
        h: Math.max(0.5, e.focus[1] - F.height(e.focus[0], e.focus[2]) + 0.4),
      });
  return [out.solid, out.air];
}

let settle = null;

export function ready() {
  try {
    settle?.();
  } catch (e) {
    console.warn('events clearance: ' + e);
  }
}

async function clock() {
  try {
    const L = await import('../../world/layout.js');
    return L.CUT?.t0 ?? 0;
  } catch {
    return 0;
  }
}

export async function createEvents(ctx, opts = {}) {
  const r = ctx.renderer,
    W = ctx.world,
    O = ctx.options || {};
  const list = opts.events || O.events || BASE_EVENTS;
  if (!list || !list.length) return null;
  const t0 = opts.t0 ?? O.eventsT0 ?? (O.fullClock ? 0 : await clock());
  const ground = opts.ground || ((x, z) => W.terrain.height(x, z));
  let wind = opts.wind;
  if (!wind) {
    const w = W.physics?.wind?.(0) || r.settings.wind || [0.8, 0.6];
    wind = [w[0], 0, w[1]];
  }
  const mo = W.fox?.evaluate ? W.fox : W.motion;
  const built = [],
    stats = [];
  const quality = opts.quality ?? O.eventsQuality ?? 1;
  for (const c0 of list) {
    const cfg = quality !== 1 ? { quality, ...c0 } : c0;
    if (cfg.off || !BUILD[cfg.kind]) continue;
    const at = t0 + (cfg.t || 0),
      s = performance.now();
    const env = {
      ground,
      wind,
      body: (t) => W.physics?.colliders?.(at + t) || [],
      com: mo ? (t) => mo.evaluate(at + t).com : null,
    };
    try {
      const e = BUILD[cfg.kind](cfg, env);
      e.at = at;
      e.air.u = e.air.u2 = e.air.mom = null;
      e.stats.id = cfg.id || cfg.kind;
      e.stats.t = +(at - (opts.film0 ?? t0)).toFixed(2);
      e.stats.bakeMs = Math.round(performance.now() - s);
      if (cfg.pos) e.stats.pos = cfg.pos.map((v) => +v.toFixed(2));
      if (cfg.staged) e.stats.staged = cfg.staged;
      if (Array.isArray(cfg.unseen)) e.hide = [cfg.unseen];
      if (opts.hosted && ctx.film?.shots && ctx.film.foxAt)
        try {
          clearShots(ctx.film, e);
        } catch (err) {
          console.warn('events clearance: ' + err);
        }
      built.push(e);
      stats.push(e.stats);
    } catch (err) {
      console.error('events ' + (cfg.id || cfg.kind) + ': ' + (err.stack || err));
    }
  }
  if (!built.length) return null;
  const P = Object.assign(opts.params || {}, LOOK, { quality }, O.eventsLook || {});
  const { solid, air } = createRenderer(r, built, P, ground, opts);
  solid.stats = stats;
  W.filmEvents = {
    list: built.map((e) => ({
      id: e.stats.id,
      kind: e.kind,
      t: e.at - (opts.film0 ?? t0),
      at: e.at,
      t0: e.at + e.tStart,
      t1: e.at + e.tEnd,
      focus: e.focus,
      lo: e.lo,
      hi: e.hi,
      stats: e.stats,
    })),
    module: solid,
  };
  console.log('events ' + JSON.stringify(stats));
  return { solid, air };
}
