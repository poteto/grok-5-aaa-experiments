import { hasLight, withLight } from '../core/fl.js';
import * as LAY from '../core/layout.js';
import { plan, assemble, stampDrifts } from './place.js';
import { vistasOf } from './lip.js';
import { patchFn, toLocal } from './fit.js';
import { runJobs } from './kit.js';
import { createRockDraw } from './draw.js';
import { geoFrame } from './geo.js';

let state = null;
const cfgOf = (ctx) => ({
  ...(LAY.meta.rockKit || {}),
  ...(LAY.raw.rockKit || {}),
  ...(ctx.options?.rockQuality != null ? { quality: ctx.options.rockQuality } : {}),
  ...(ctx.options?.rockKit || {}),
});

async function prepare(ctx, height, canEdit) {
  const F = ctx.film,
    t0 = performance.now(),
    cfg = cfgOf(ctx);
  const texP = Promise.resolve(null);
  const rt = Array.isArray(LAY.raw.route)
    ? LAY.raw.route
        .map((p) => (Array.isArray(p) ? (p.length > 2 ? [p[0], p[2]] : p) : [p.x, p.z]))
        .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))
    : [];
  const routeDist = (x, z) => {
    let b = F.routeDist(x, z);
    if (Math.hypot(x, z) > 80) return b;
    for (let i = 0; i + 1 < rt.length; i++) {
      const a = rt[i],
        c = rt[i + 1],
        dx = c[0] - a[0],
        dz = c[1] - a[1],
        t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      b = Math.min(b, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
    }
    return b;
  };
  const env = {
    height,
    rock: (x, z) => (F.ground ? F.mask(x, z).rock : F.rock(x, z)),
    heroes: F.heroes,
    shots: F.shots,
    seenPx: F.seenPx,
    blocksView: F.blocksView,
    blocksSun: F.blocksSun,
    routeDist,
    stageDist: F.stageDist,
    sunDir: F.sunDir,
    sunVisible: F.sunVisible,
    meta: F.meta,
    cfg,
    canEdit,
    foxAt: F.foxAt ? (t) => F.foxAt(t) : null,
    cover: (x, z) => LAY.cover(x, z),
    sites: [].concat(LAY.raw.eventSites || LAY.meta.eventSites || []),
    vistas: vistasOf(LAY.raw),
    leap: F.leap || null,
    geology: LAY.raw.geology || F.geology || null,
    massRock:
      typeof LAY.raw.rock === 'function'
        ? (x, z) => {
            const v = LAY.raw.rock(x, z);
            return +(typeof v === 'number' ? v : (v?.rock ?? v?.density ?? 0)) || 0;
          }
        : null,
  };
  const P = plan(env),
    t1 = performance.now(),
    wo = { noWorkers: ctx.options?.noWorkers };
  const now = P.jobs.map((j) => !!j.opts?.driftField),
    built = new Array(P.jobs.length).fill(null),
    S = { P, built, cfg, ms: { plan: Math.round(t1 - t0) } };
  const part = (want, extra = []) => {
    const ids = P.jobs.map((j, i) => i).filter((i) => now[i] === want && !P.jobs[i].skip),
      jobs = ids.map((i) => (want ? { ...P.jobs[i], lods: 1 } : P.jobs[i]));
    const more = want ? [] : P.jobs.map((j, i) => i).filter((i) => now[i] && !P.jobs[i].skip && P.jobs[i].lods > 1);
    for (const i of more)
      jobs.push({ ...P.jobs[i], lods: P.jobs[i].lods - 1, lod0: 1, opts: { ...P.jobs[i].opts, driftField: false } });
    return runJobs([...extra, ...jobs], wo).then((res) => {
      ids.forEach((i, k) => (built[i] = res[k + extra.length]));
      if (!want) S.more = more.map((i, k) => [i, res[k + extra.length + ids.length]]);
      return res[0];
    });
  };
  S.later = texP
    .then(() => part(false, [{ skip: true }]))
    .then((tex) => {
      S.tex = tex;
      S.ms.gen = Math.round(performance.now() - t1);
    });
  S.later.catch(() => {});
  await part(true);
  S.ms.now = Math.round(performance.now() - t1);
  return S;
}

export async function ground(g, ctx) {
  state = null;
  const F = ctx.film,
    cfg = cfgOf(ctx);
  if (cfg.groundDrift === false) return;
  const lim = g.h0 - 1;
  const height = (x, z) => (Math.max(Math.abs(x), Math.abs(z)) < lim ? g.at(x, z) : LAY.height(x, z));
  const W = ctx.world,
    prev = W.terrain;
  W.terrain = { ...prev, height };
  try {
    F._refresh?.();
    state = await prepare(ctx, height, true);
  } finally {
    W.terrain = prev;
    F._refresh?.();
  }
  stampDrifts(state.P, state.built, g);
}

export async function create(ctx) {
  const F = ctx.film,
    r = ctx.renderer;
  const S = state || (await prepare(ctx, F.height, false));
  state = null;
  await S.later;
  for (const [i, o] of S.more || []) if (S.built[i] && o) S.built[i].lods.push(...o.lods);
  const { assets, insts } = assemble(S.P, S.built);
  if (!insts.length) {
    console.log('[rock] nothing to place');
    return null;
  }
  for (const q of S.P.places)
    if (q.hunt) F.addOccluder({ x: q.p[0], z: q.p[2], r: Math.min(0.8, q.size * 0.45), h: q.size * 0.4 });
    else if (q.size > 1)
      F.addOccluder({
        x: q.p[0],
        z: q.p[2],
        r: q.size * 0.45,
        h: q.kind === 'cliff' || q.kind === 'mass' ? q.size : q.kind === 'slab' ? q.size * 0.32 : q.size * 0.5,
      });
  let hosted = '';
  if (!hasLight(r.commonWGSL)) {
    try {
      const [{ OPTICS_WGSL, OPT_BOUNCE }, { LAND_WGSL }] = await Promise.all([
        import('../../modules/snow/optics.js'),
        import('../core/terrain.js'),
      ]);
      if (!r.commonWGSL.includes('fn optBrdf(') && !r.commonWGSL.includes('fn landSnow('))
        hosted = OPTICS_WGSL + OPT_BOUNCE + LAND_WGSL;
    } catch (e) {
      console.warn('[rock] host snow shading unavailable', e);
    }
  }
  const gains = hosted
    ? () => {
        const U = F.ground?.U;
        const Lk = F.land || {};
        return U ? [U[8] * U[5], U[9] * U[6], U[10], Lk.roll || 0, ((Lk.rockAmb || 1.3) / 1.5) * 1.25] : [1, 1, 1];
      }
    : null;
  const shots = [];
  try {
    for (const s of F.shots || []) {
      if (!s.at || !(s.t1 > s.t0)) continue;
      const cams = [];
      for (let i = 0; i <= 12; i++) {
        const c = s.at(s.t0 + (s.t1 - s.t0) * (0.005 + (0.99 * i) / 12));
        cams.push({ p: [...c.position], fov: (c.fovY * Math.PI) / 180 });
      }
      shots.push({ id: s.id, t0: s.t0, t1: s.t1, cams });
    }
  } catch (e) {
    shots.length = 0;
  }
  const mod = createRockDraw(r, F.wgsl ? F.wgsl() : withLight(r.commonWGSL), S.P.geo, S.tex, assets, insts, {
    hosted,
    gains,
    shots,
    params: {
      ...(hasLight(r.commonWGSL) || F.ownLight ? { warm: 0.3 } : {}),
      ...(S.cfg.quality != null ? { quality: +S.cfg.quality } : {}),
      ...(S.cfg.params || {}),
    },
  });
  Object.assign(mod.stats, {
    geo: S.P.kind,
    ms: S.ms,
    pieces: S.P.places
      .filter((q) => !q.loose)
      .map((q) => `${q.kind} ${q.size.toFixed(1)} @${q.p.map((v) => v.toFixed(1)).join(',')}`),
  });
  const foot = S.P.places
    .filter((q) => !q.loose)
    .map((q) => {
      const L = S.built[q.job]?.lods[0],
        big = q.kind === 'mass' || q.kind === 'cliff';
      if (!L) return null;
      const G = L.foot;
      if (G) {
        const e = (G.n - 1) * G.st,
          at = patchFn(G);
        return {
          x: q.p[0],
          z: q.p[2],
          r: Math.hypot(Math.max(-G.x0, G.x0 + e), Math.max(-G.z0, G.z0 + e)),
          at: (dx, dz) => {
            const [u, v] = toLocal(q.yaw, dx, dz);
            return u > G.x0 && v > G.z0 && u < G.x0 + e && v < G.z0 + e ? at(u, v) : 0;
          },
        };
      }
      return { x: q.p[0], z: q.p[2], r: big ? q.size * 1.3 : q.size * 0.6 };
    })
    .filter(Boolean);
  if (typeof F.rock === 'function' && foot.length) {
    const prev = F.rock;
    F.rock = (x, z) => {
      let k = 0;
      for (const f of foot) {
        const dx = x - f.x,
          dz = z - f.z;
        if (dx * dx + dz * dz < f.r * f.r) {
          if (!f.at) return 1;
          k = Math.max(k, f.at(dx, dz));
        }
      }
      return k >= 1 ? 1 : Math.max(k, prev(x, z));
    };
  }
  ctx.world.rock = {
    places: S.P.places.map(({ kind, p, size, yaw }) => ({ kind, p, size, yaw })),
    geo: S.P.kind,
    geology: { dip: S.P.geo.dip, azimuth: S.P.geo.strike, ...geoFrame(S.P.geo.n) },
  };
  console.log('[rock] ' + JSON.stringify(mod.stats));
  return mod;
}
