import * as __L1 from '../../lib/l1snap.js';

export const FITTED = 'crew routes and film plan';

export const WHOLE = ['fwd', 'aft', 'sill'];
const AT_X = {
  fwd: { held: [13.25, 12.87, 12.49, 12.08, 11.71], also: [13.45], clear: [] },
  aft: {
    held: [9.0, 8.62, 8.28, 6.58],
    also: [7.2, 6.5, 6.4],
    clear: [
      [99, 7.85],
      [7.25, 6.4],
    ],
  },
  sill: { held: [12.25, 12.8], also: [], clear: [] },
};

const ALONG = { push: { held: [0.11, 0.52], also: [], clear: [[0.04, 0.6]] } };

let SPANS = {};
/*                                                                                                     */
export function spansOf(film) {
  const out = {};
  const put = (on, s) => {
    const id = typeof on === 'string' && on.startsWith('rail:') ? on.slice(5) : null;
    if (!id || !Array.isArray(s) || s.length !== 2 || !s.every(Number.isFinite) || Math.abs(s[1] - s[0]) > 1.2) return;
    (out[id] ||= []).push([Math.min(...s), Math.max(...s)]);
  };
  for (const sh of Object.values(film?.shots || {})) {
    for (const c of Array.isArray(sh?.contacts) ? sh.contacts : []) put(c?.on, c?.span);
    put(sh?.anchor?.on, sh?.anchor?.x);
  }
  return out;
}
/*                                                                                                       */
export function tablesFor(L) {
  const out = { held: {}, also: {}, clear: {} };
  for (const r of L?.rails || []) {
    const A = AT_X[r.id],
      B = ALONG[r.id];
    if (B) {
      out.held[r.id] = B.held;
      out.also[r.id] = B.also;
      out.clear[r.id] = B.clear;
      continue;
    }
    if (!A) continue;
    const x0 = r.from[0],
      dx = r.to[0] - x0,
      len = Math.abs(dx);
    if (len < 0.1) continue;
    const s = (x) => +((x - x0) * Math.sign(dx)).toFixed(3),
      on = (v) => v >= -0.02 && v <= len + 0.02;
    out.held[r.id] = A.held.map(s).filter(on);
    out.also[r.id] = A.also.map(s).filter(on);
    out.clear[r.id] = [...A.clear, ...(SPANS[r.id] || [])]
      .map(([p, q]) => [s(p), s(q)].sort((a, b) => a - b))
      .map(([p, q]) => [Math.max(0, p), Math.min(len, q)])
      .filter(([p, q]) => q > p);
  }
  return out;
}
/*                                                                    */
export function alongRail(r, p, at) {
  const a = at(...r.from, r.h),
    b = at(...r.to, r.h),
    d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  const v = [p[0] - a[0], p[1] - a[1], p[2] - a[2]],
    t = (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / L2;
  if (t < -0.02 || t > 1.02) return null;
  const off = Math.hypot(v[0] - d[0] * t, v[1] - d[1] * t, v[2] - d[2] * t);
  return off < 0.08 ? t * Math.sqrt(L2) : null;
}
const isV = (p) => p && p.length === 3 && typeof p[0] === 'number';
/*                                                                         */
export function collect(L, perfs, at, dur = 6, out = {}) {
  const put = (p) => {
    if (p && !isV(p) && p.at) p = p.at;
    if (!isV(p)) return;
    for (const r of L.rails) {
      const s = alongRail(r, p, at);
      if (s == null) continue;
      const l = (out[r.id] ||= []);
      if (!l.some((q) => Math.abs(q - s) < 0.02)) l.push(+s.toFixed(3));
      return;
    }
  };
  for (const perf of perfs) {
    if (!perf) continue;
    for (const c of [
      ...(Array.isArray(perf.contacts) ? perf.contacts : []),
      ...(Array.isArray(perf.holds) ? perf.holds : []),
    ]) {
      if (!c || c.hand > 1 || c.t1 < 0 || c.t0 > dur) continue;
      try {
        const p = c.p ?? c.at ?? c.point ?? c.position;
        put(
          typeof p === 'function'
            ? p(Math.max(0, Math.min(dur, (Math.max(c.t0 ?? 0, 0) + Math.min(c.t1 ?? dur, dur)) / 2)))
            : p,
        );
      } catch {}
    }
    for (const c of [
      ...(Array.isArray(perf.softContacts) ? perf.softContacts : []),
      ...(Array.isArray(perf.tethers) ? perf.tethers : []),
    ])
      if (c) put(c.anchor ?? c.at);
  }
  for (const k in out) out[k].sort((a, b) => a - b);
  return out;
}
const live = new Map();
const cfgOf = (ctx) => (ctx.cfg?.astro && typeof ctx.cfg.astro === 'object' ? ctx.cfg.astro : null);
/*                                                                                                                    */
export async function heldNow(ctx, L, at) {
  if (ctx.cfg?.held) return ctx.cfg.held;
  try {
    SPANS = spansOf(ctx.film);
  } catch {
    SPANS = {};
  }
  const key = JSON.stringify([L.rails, ctx.cfg?.energy ?? 1]);
  if (live.has(key)) return live.get(key);
  const HELD = tablesFor(L).held;
  live.set(key, HELD);
  const HK = key + JSON.stringify(L.shots || 0);
  const now = __L1.REC || __L1.active('held') ? __L1.peekG('held', HK) : null;
  if (now) {
    try {
      const A = await import(new URL('../astro/acts.js', import.meta.url).href);
      A.layoutOf({ ...L, hull: at });
      if (ctx.cfg?.crew2 !== false) await A.loadCrew2?.();
    } catch {}
    const out = { ...HELD };
    for (const id in now) out[id] = [...new Set([...(HELD[id] || []), ...now[id]])].sort((a, b) => a - b);
    live.set(key, out);
    return out;
  }
  const t0h = performance.now();
  return heldRest(ctx, L, at, key, HELD, HK, t0h);
}
async function heldRest(ctx, L, at, key, HELD, HK, t0h) {
  const now = {};
  try {
    if (ctx.film?.shots) collect(L, Object.values(ctx.film.shots), at, 10, now);
  } catch {}
  if (ctx.cfg?.fitGrips !== false && !(ctx.slots && ctx.slots.astro && ctx.slots.astro !== 'live'))
    try {
      const A = await import(new URL('../astro/acts.js', import.meta.url).href);
      if (A.layoutOf && A.traverse && A.cruise) {
        const G = A.layoutOf({ ...L, hull: at }),
          E = ctx.cfg?.energy ?? 1;
        const av = (globalThis.__cfg?.outside?.parts?.astro || cfgOf(ctx))?.variant;
        const tm = (shot, o = {}) => {
          const d = L.shots?.[shot] || 5;
          G.duration = G.dur = d;
          return { ...o, duration: d, dur: d };
        };
        collect(L, [A.traverse(G, E, tm('work', av ? { variant: av } : {}))], at, 10, now);
        tm('wide');
        collect(L, [A.cruise(G, E)], at, 10, now);
        let C2 = null;
        try {
          C2 = ctx.cfg?.crew2 === false ? null : await A.loadCrew2?.();
        } catch {}
        try {
          let C = null;
          if (typeof C2?.aboard === 'function')
            try {
              C = await C2.aboard(G, E, 0, tm('wide', { shot: 'wide' }));
            } catch {}
          if (!C?.sample && !C?.absent && A.aboard) C = A.aboard(G, E, 0);
          collect(L, [C], at, 10, now);
        } catch {}
        try {
          if (typeof C2?.handoff === 'function') {
            const h = await C2.handoff(G, E, tm('work-2', { shot: 'work-2' }));
            collect(L, [h?.A, h], at, 10, now);
          }
        } catch {}
      }
    } catch {}
  if (__L1.REC) __L1.putG('held', HK, now, performance.now() - t0h);
  const out = { ...HELD };
  for (const id in now) out[id] = [...new Set([...(HELD[id] || []), ...now[id]])].sort((a, b) => a - b);
  live.set(key, out);
  return out;
}
