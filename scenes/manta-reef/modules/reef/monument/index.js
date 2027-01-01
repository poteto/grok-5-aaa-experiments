import { getPool } from '../lib/pool.js';
import { MONUMENT, SITES } from './sites.js';
import { groundAt } from './ground.js';
import { camsOf, shotCams, makeView } from './view.js';
import { DRESS } from './dress.js';
import { makeField } from './field.js';
import { SEA } from './sea.js';
import { FILM } from './film.js';
import { faceAt, flankAt } from './great.js';
import { RANKS } from './land-shape.js';
import { routesSouth, giveWay } from './land-south.js';
import { cutOf } from '../../../scene/b-cut.js';

export const MONUMENT_WORKER = new URL('./worker.js', import.meta.url).href;
export { MONUMENT };

export function prepareSites(cams, layout, cut = null) {
  const all = makeView(cams);
  const routes = routesSouth(cut, cams);
  const sites = SITES.map((s, id) => {
    if (s.rank !== undefined && RANKS[s.rank].south && routes.length) {
      const g = giveWay(RANKS[s.rank], routes, groundAt);
      if (g === null) return null;
      if (g) s = { ...s, ...g, top: Math.max(...g.spurs.flatMap((q) => q.pts.map((p) => p[2]))) };
    }
    let own = s.only && layout ? shotCams(layout, layout.cuts || MONUMENT.cuts, s.only) : null;
    if (own && !own.length) own = null;
    const { view, share } = own ? makeView(own) : all;
    const R = (s.len || 0) + s.r;
    let lo = 1e9,
      sum = 0,
      n = 0;
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++) {
        const c = Math.cos(s.yaw || 0),
          d = Math.sin(s.yaw || 0),
          u = (a / 2) * R,
          v = (b / 2) * s.r;
        const g = groundAt(s.x + c * u - d * v, s.z + d * u + c * v);
        lo = Math.min(lo, g);
        sum += g;
        n++;
      }
    const base = s.base ?? sum / n - 0.5;
    let dist = view(s.x, (base + s.top) / 2, s.z) - s.r,
      sh = Math.max(share(s.x, (base + s.top) / 2, s.z), share(s.x, s.top, s.z));
    if (s.kind === 'great' || s.wall) {
      const at = s.wall ? flankAt : faceAt,
        yy = s.wall ? Math.min(-4, s.top - 3) : -4;
      let d2 = 0,
        s2 = 0;
      for (let q = 0; q < 5; q++) {
        const f = at(s.s0 + ((s.s1 - s.s0) * (q + 0.5)) / 5, 1);
        d2 += view(f.x, yy, f.z) / 5;
        s2 += share(f.x, yy, f.z) / 5;
      }
      dist = d2;
      sh = s2;
    }
    const cell = s.cell || (dist < 16 ? 0.25 : dist < 28 ? 0.3 : 0.4);
    if (s.channel) {
      let d2 = 0,
        s2 = 0;
      const hs = RANKS[s.rank].heads;
      for (const q of hs) {
        d2 += view(q[0], q[3], q[1]) / hs.length;
        s2 += share(q[0], q[3], q[1]) / hs.length;
      }
      dist = d2;
      sh = s2;
    }
    const area = s.channel
      ? 300
      : s.kind === 'great' || s.wall
        ? s.len * 2 * (s.top - base)
        : s.kind === 'wall'
          ? s.len * 4 * (s.top - base)
          : 6.3 * (s.r + (s.len || 0) * 0.6) * (s.top - base);
    return {
      ...s,
      cams: own,
      id,
      base,
      sea: SEA,
      low: Math.min(lo, base) - 0.5,
      face: s.face ?? Math.atan2(2 - s.z, 1 - s.x),
      dist,
      cell,
      weight:
        (s.dress ?? 1) *
        (0.08 + Math.min(1, (own ? 1.5 : 4) * sh)) *
        (dist < Math.min(DRESS.far, MONUMENT.dressFar) ? area / Math.max(10, dist) ** 1.5 : 0),
    };
  }).filter(Boolean);
  for (const s of sites)
    if (s.extra) {
      s.weight = 0;
      s.budget = MONUMENT.dress ? s.extra : 0;
    }
  const tot = sites.reduce((a, s) => a + s.weight, 0) || 1;
  for (const s of sites) {
    s.budget = s.budget ?? (MONUMENT.dress ? (Math.min(DRESS.budget, MONUMENT.budget) * s.weight) / tot : 0);
    if (MONUMENT.dress && DRESS.floor && !(s.budget > 0)) s.budget = 1;
  }
  return sites;
}

export const shownIn = (s, k) => !s.only || s.only.includes(k);
let job = null;
export function startMonument(ctx) {
  if (!MONUMENT.on || ctx.options?.monument === false) return Promise.resolve(null);
  if (job) return job;
  const cams = camsOf(FILM),
    sites = prepareSites(cams, FILM, ctx.shared?.cut || cutOf(ctx)),
    pool = getPool();
  const order = sites.slice().sort((a, b) => b.budget - a.budget);
  const t0 = performance.now();
  job = Promise.all(
    order.map((site) => pool.run(MONUMENT_WORKER, { site, cams: site.cams || cams, budget: site.budget })),
  ).then((res) => {
    const list = sites.map((s) => res[order.indexOf(s)]);
    const perm = list.filter((r, i) => shownIn(sites[i], -1)),
      field = makeField(perm);
    const fields = FILM.cuts
      .concat(0)
      .map((_, k) => (perm.length < list.length ? makeField(list.filter((r, i) => shownIn(sites[i], k))) : field));
    return { sites, list, field, fields, ms: Math.round(performance.now() - t0) };
  });
  job.catch((e) => console.error('monument', e));
  return job;
}
