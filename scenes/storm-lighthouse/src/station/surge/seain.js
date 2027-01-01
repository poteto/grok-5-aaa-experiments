import { WORLD } from '../../core/world.js';
import { LOOP, ND, DT_D, fin } from './coast.js';
import { logSeaGrid } from '../../legacy/sealog.js';
import { smoothstep, clamp } from '../../lib/math.js';
import { CYCLE } from '../../modules/gale/cycle.js';

export function gateReach(sites) {
  for (const e of CYCLE)
    for (const s of sites) {
      const w = 1 - smoothstep(45, 70, Math.hypot(s.x - e.flood[0], s.z - e.flood[1]));
      if (w <= 0) continue;
      for (let q = 0; q < ND; q++) {
        const a = ((q * DT_D - e.t + 240 + 10) % 24) - 10;
        const k = w * smoothstep(-4.5, -3.0, a) * (1 - smoothstep(-0.8, -0.2, a));
        if (k > 0) {
          s.reach[q] += (Math.min(s.reach[q], s.eta[q]) - s.reach[q]) * k;
          s.hit[q] *= 1 - k;
        }
      }
    }
}
export const cycleImpacts = (I) =>
  I.flatMap((e) => {
    const c = CYCLE.find((c) => c.id === e.id);
    return c
      ? [
          { ...e, t: c.t - 0.6, radius: 34, overtop: 1.2 },
          { ...e, t: c.t - 0.2, pos: [c.flood[0], 0, c.flood[1] + 12], radius: 30, overtop: 1.1 },
        ]
      : [e];
  });
export const cycleLandings = () =>
  CYCLE.map((c) => ({ t: c.landT, x: c.land[0], z: c.land[1], r: c.landR, dose: c.dose }));

const early = new WeakMap();
export function logEarly(ctx, kit, ocean) {
  if (!early.has(ctx.engine)) {
    const p = logSeaGrid(ctx, kit, ocean);
    p.catch(() => {});
    early.set(ctx.engine, p);
  }
}
export async function readSea(ctx, kit, ahead = false) {
  const b = ctx.services.sea;
  let g = b?.grid?.at ? b.grid : null;
  const first = early.get(ctx.engine);
  if (!ahead) early.delete(ctx.engine);
  if (!g && first) {
    try {
      g = await first;
    } catch {
      g = null;
    }
  }
  if (!g && b?.log) {
    try {
      g = await b.log();
    } catch (e) {
      console.warn('[surge] sea log failed', e);
      g = null;
    }
  }
  const ocean = b?.module || ctx.engine.modules.find((m) => m.constructor.id === 'ocean');
  if (!g?.at && ocean?.prepare) g = await logSeaGrid(ctx, kit, ocean);
  if (g?.at && ocean?.prepare && !ahead && b?.grid !== g) {
    const br = (ctx.services.sea ||= {});
    br.module ||= ocean;
    if (!br.grid) br.grid = g;
  }
  if (!g?.at) return null;
  const ticks = Number.isFinite(g.ticks) && g.ticks >= 24 ? Math.min(480, Math.round(g.ticks)) : 144;
  return { ...g, ticks, at: (x, z, t, c = 0) => fin(g.at(x, z, t / CLOCK, c), c ? 30 : 40) };
}
export const CLOCK = LOOP / (WORLD.loop || LOOP);

export const impactsOf = (ctx) => {
  const l = ctx.services.impacts || WORLD.impacts || [];
  return Array.isArray(l)
    ? l
        .filter((e) => e && Number.isFinite(e.t) && e.pos && Number.isFinite(e.pos[0]) && Number.isFinite(e.pos[2]))
        .map((e) => (CLOCK === 1 ? e : { ...e, t: e.t * CLOCK }))
    : [];
};
export const landingsOf = (ctx) => {
  const l = ctx.services.effects?.landings;
  return Array.isArray(l)
    ? l
        .filter((e) => e && Number.isFinite(e.t + e.x + e.z + e.radius + e.volume) && e.volume > 0 && e.radius > 1)
        .map((e) => ({ ...e, t: e.t * CLOCK }))
    : [];
};

export function washOf(impacts) {
  impacts = impacts.map((e) => {
    const c = CYCLE.find((c) => c.id === e.id);
    return c ? { ...e, t: c.t - 0.1, washK: 0.9 } : e;
  });
  return impacts
    .filter((e) => e.wash !== false)
    .map((e) => {
      const s = (e.washK ?? 1) * clamp(fin(e.strength ?? e.energy ?? 1, 2), 0, 1.2),
        R = clamp(fin(e.width || e.radius * 2, 99) || 20, 8, 40);
      let dx = e.dir?.[0],
        dz = e.dir?.length === 3 ? e.dir[2] : e.dir?.[1];
      const l = Math.hypot(dx, dz);
      if (!(l > 0.1)) {
        dx = 0.94;
        dz = 0.34;
      } else {
        dx /= l;
        dz /= l;
      }
      return {
        t: e.t,
        x: e.pos[0],
        z: e.pos[2],
        s,
        R: e.kind === 'overtop' ? R : R * 0.8,
        dx,
        dz,
        top: e.kind === 'overtop' ? clamp(Number.isFinite(e.crest) ? e.crest + 8 : 11, 10, 18) : 10,
      };
    })
    .filter((e) => e.s > 0.2)
    .sort((a, b) => b.s - a.s)
    .slice(0, 12);
}

export function reinforce(sites, impacts, gain = 1) {
  for (const e of impacts) {
    const [x, , z] = e.pos,
      R = clamp(fin(e.width ? e.width * 0.6 : e.radius, 99) || 20, 6, 50),
      s0 = clamp(fin(e.strength ?? e.energy ?? 1, 2), 0, 1.5);
    if (e.kind === 'reef' || s0 <= 0) continue;
    for (const s of sites) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d > R || s.inc < 0.15) continue;
      const w = (1 - smoothstep(R * 0.4, R, d)) * Math.min(1, s0) * gain,
        lip = s.shelves[0]?.lip;
      if (lip === undefined) continue;
      const want = Number.isFinite(e.overtop)
        ? clamp(e.overtop, 0, 1.5)
        : ({ overtop: 1.3, wall: 0.8 }[e.kind] ?? (e.crest !== undefined ? 0.6 : 0.6));
      const top = Math.max(lip + 1.5 * want, Math.min(Number.isFinite(e.crest) ? e.crest : -9, lip + 2.5));
      for (let k = -5; k < 30; k++) {
        const q = (((Math.round(e.t / DT_D) + k) % ND) + ND) % ND,
          tt = k * DT_D - 0.8;
        const env = Math.exp(-(tt * tt) / (tt < 0 ? 0.25 : 1.2)) * w * want;
        if (env < 0.05) continue;
        const target =
          s.eta[q] + Math.max(0, top - s.eta[q]) * Math.min(1, env * 1.6) * (0.85 + 0.15 * Math.min(1.5, s.tongue));
        if (target > s.reach[q]) {
          s.reach[q] = target;
          s.maxReach = Math.max(s.maxReach, target);
        }
        s.hit[q] = Math.max(s.hit[q], Math.min(1, env * 1.3));
        s.speed[q] = Math.max(s.speed[q], 6 * env);
      }
    }
  }
}
