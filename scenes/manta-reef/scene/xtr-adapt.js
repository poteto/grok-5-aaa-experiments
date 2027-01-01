import { bodies as bodies8, timelineOf } from '../modules/physics/xtr-performed.js';

import { REF, OPT } from './xtr-adapt-ref.js';
import { floorOf, unpack, compare, planFixed, planMerit, mapTime } from './xtr-adapt-core.js';

const cache = new WeakMap();
const PERF = { bodies: bodies8, timelineOf };

function live(ctx, floor) {
  const L = ctx.layout,
    S = ctx.shared,
    T = L.DURATION,
    P = S.physics,
    late = PERF ? PERF.timelineOf(S.timeline || ctx.timeline) : S.xtrlate?.timeline,
    tl = late || S.timeline || ctx.timeline;
  const camAt = late ? late.camera : S.cameraAt || L.cameraAt,
    n = Math.round(T * 4);
  const src = (t) => {
    const u = Math.min(Math.max(t, 0), T - 0.05);
    if (P && P.bodies)
      return [].concat(PERF ? PERF.bodies(u) : P.bodies(u)).map((b) => ({ pos: b.pos, span: b.span || 3.6 }));
    const m = (S.mantaAt || L.mantaAt)(u / T);
    return [
      { pos: m.position, span: L.MANTA_DISC_WIDTH || 3.6 },
      ...[].concat(S.physicsBodies || []).map((f) => {
        const b = f(u);
        return { pos: b.pos || b.position, span: b.span || f.span || 3.6 };
      }),
    ];
  };
  const B0 = src(0),
    pack = {
      T,
      shots: tl ? tl.shots.map((s) => ({ id: s.id, t0: s.start, t1: s.end })) : [{ id: 'all', t0: 0, t1: T }],
      spans: B0.map((b) => b.span),
      cam: [],
      bodies: B0.map(() => []),
    };
  const r3 = (v) => Math.round(v * 1000) / 1000;
  for (let i = 0; i < n; i++) {
    const t = i / 4,
      c = camAt(t),
      d = [0, 1, 2].map((k) => c.target[k] - c.position[k]),
      l = Math.hypot(...d) || 1;
    pack.cam.push(...[0, 1, 2].map((k) => r3(c.position[k])), ...d.map((x) => r3(x / l)), r3(c.fovY));
    src(t).forEach((b, k) => pack.bodies[k] && pack.bodies[k].push(r3(b.pos[0]), r3(b.pos[1]), r3(b.pos[2])));
  }
  return unpack(pack, floor);
}

export function state(ctx) {
  if (!ctx.shared || ctx.options?.xtradapt === false) return null;
  if (cache.has(ctx.shared)) return cache.get(ctx.shared);
  let st = null;
  try {
    const floor = floorOf(ctx.layout),
      A = unpack(REF, floor),
      B = live(ctx, floor),
      diff = compare(A, B),
      c = diff.changed;
    st = {
      A,
      B,
      diff,
      on: c.route || c.mates || c.camera || c.duration || !!OPT.force || Object.keys(OPT.meet || {}).length > 0,
      log: [],
    };
    ctx.shared.xtradapt = { diff, on: st.on, log: st.log };
  } catch (e) {
    console.warn('xtradapt skipped:', e);
  }
  cache.set(ctx.shared, st);
  return st;
}
const guard = (ctx, fallback, f) => {
  const st = state(ctx);
  if (!st || !st.on) return fallback;
  try {
    return f(st);
  } catch (e) {
    console.warn('xtradapt:', e);
    st.log.push('failed: ' + e.message);
    return fallback;
  }
};

export const adaptMerit = (ctx, merit) =>
  guard(ctx, merit, (s) =>
    planMerit(
      s.A,
      s.B,
      merit,
      (s.enc?.meets || []).filter((m) => !m.body),
      s.log,
      OPT.ownMeets,
    ),
  );
export const adaptTimes = (ctx, times) =>
  guard(ctx, times, (s) =>
    times.map((t) => {
      const q = (s.enc?.meets || []).find((m) => Math.abs(m.t0 - t) < 1.2);
      return q ? q.t + t - q.t0 : mapTime(s.A, s.B, t);
    }),
  );

export function adaptGrowth(ctx, D) {
  const H = D && D.head;
  if (!H || !H.contacts || !H.fish) return;
  guard(ctx, null, (s) => {
    const gone = OPT.goneSites || [];
    if (gone.length && H.sites) {
      const near = (p) => {
        let k = -1,
          d = 1e9;
        H.sites.forEach((q, i) => {
          const e = Math.hypot(q.pos[0] - p[0], q.pos[1] + (q.height || 0.5) / 2 - p[1], q.pos[2] - p[2]);
          if (e < d) {
            d = e;
            k = i;
          }
        });
        return gone.includes(k);
      };
      H.chunks = (H.chunks || []).filter((c) => {
        if (!near(c.c)) return true;
        if (c.bn) D.bidx.fill(D.bidx[c.bs], c.bs, c.bs + c.bn);
        return false;
      });
      for (const f of H.fish) if (near(f.home)) f.home = [0, -900, 0];
      H.contacts = H.contacts.filter((c) => !near(c.pos));
      if (H.events) H.events = H.events.filter((c) => !near(c.pos));
      H.sites = H.sites.filter((_, i) => !gone.includes(i));
      s.log.push(`soft growth: ${gone.length} sites removed`);
    }
    const plan = planFixed(s.A, s.B, H.contacts, s.log),
      T0 = s.A.T;
    H.fish.forEach((f) => {
      let best = null,
        bd = 2;
      for (const c of plan) {
        const d = Math.hypot(c.pos[0] - f.home[0], c.pos[1] - f.home[1], c.pos[2] - f.home[2]);
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      f.xtrshift = best ? best.t0 - best.t : 0;
      f.xtrT = T0;
    });
    H.contacts = plan.map(({ t0, ...c }) => c);
    if (H.events)
      H.events = H.events.map((e) => {
        const c = plan.find(
          (q) => Math.abs(q.t0 - e.t) < 1 && Math.hypot(q.pos[0] - e.pos[0], q.pos[2] - e.pos[2]) < 2,
        );
        return c ? { ...e, t: c.t + e.t - c.t0 } : e;
      });
  });
}
