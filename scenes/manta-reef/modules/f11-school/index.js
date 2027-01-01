import { cutOf } from '../../scene/b-cut.js';
import create, { preload } from './school.js';
import { makeWorld, viewOf } from './world.js';
import { shotField } from './field.js';
import { hostTracks, listen, STRIDE } from './host.js';
import { LEAD, REPLACES, HOST } from './layout.js';
import { figures } from './figures.js';
export { preload };

let other = false;
export function install(ctx) {
  other = false;
  if (ctx.options?.surge === false || ctx.options?.f11school?.host === false) return;
  if (!HOST && ctx.options?.f11school?.host !== true) return;
  if (ctx.shared?.flowTracks?.schools) other = true;
  listen(ctx);
  if (ctx.shared?.flowTracks) ctx.shared.flowTracks.f11 = true;
}
const yields = (ctx) =>
  ctx.options?.f11school?.host !== true &&
  (!HOST || other || !!(ctx.shared?.flowTracks?.schools && !ctx.shared.flowTracks.f11));

function adapt(ctx, S, K, B) {
  let H = null;
  return () => {
    if (H) return H;
    const last = S.SHOTS[S.SHOTS.length - 1],
      T = hostTracks(ctx, [0, last.t1])[0];
    if (!T) return null;
    const cache = new Map(),
      all = (t) => {
        let o = cache.get(t);
        if (!o) {
          o = new Float32Array(T.count * STRIDE);
          T.sample(t, o);
          cache.set(t, o);
        }
        return o;
      };
    const owner = new Int32Array(T.count),
      groups = T.groups.map((G, gi) => {
        owner.fill(gi, G.start, G.start + G.count);
        return {
          id: G.id,
          kind: G.cross ? 'cross' : G.kind,
          src: G.source === 'reef' ? 'reef' : 'wall',
          main: G.main,
          start: G.start,
          count: G.count,
          hidden: new Uint8Array(G.count),
          off: new Uint8Array(S.SHOTS.length),
          gone: S.SHOTS.map(() => new Uint8Array(G.count)),
        };
      });
    for (const g of groups)
      if (g.main)
        S.SHOTS.forEach((_, s) => {
          if ((B.replaces[s] || []).includes(g.id)) g.off[s] = 1;
        });
    let buf = new Float32Array(0),
      lastKey = '';
    const key = () => `${K.on}${K.flow}${K.schools}`;
    H = {
      groups,
      read(g, t) {
        const A = all(t),
          o = new Float32Array(g.count * 16);
        for (let i = 0; i < g.count; i++) {
          const a = (g.start + i) * STRIDE,
            b = i * 16;
          o[b] = A[a];
          o[b + 1] = A[a + 1];
          o[b + 2] = A[a + 2];
          o[b + 3] = A[a + 3];
          o[b + 4] = A[a + 4];
          o[b + 5] = A[a + 5];
          o[b + 6] = A[a + 6];
          o[b + 7] = A[a + 7];
        }
        return o;
      },
      hide(g, i, s) {
        if (i === undefined) g.hidden.fill(1);
        else if (s === undefined) g.hidden[i] = 1;
        else g.gone[s][i] = 1;
      },
      driveAll(fn) {
        cache.clear();
        const poll = () => {
          const k = key();
          if (k !== lastKey) {
            const f = lastKey === '';
            lastKey = k;
            if (!f) T.refresh();
          }
        };
        poll();
        T.attach(
          (t, D, st, from, to, off) => {
            if (!K.on) return;
            const g = groups[owner[from]],
              s = B.shotAt(t),
              n = to - from,
              gone = g.gone[s],
              j0 = from - g.start;
            if (g.off[s]) {
              for (let i = 0; i < n; i++) D[(from + i + off) * st + 3] = 0;
              return;
            }
            if (buf.length < n * 16) buf = new Float32Array(n * 16);
            for (let i = 0; i < n; i++) {
              const a = (from + i + off) * st,
                b = i * 16;
              buf[b] = D[a];
              buf[b + 1] = D[a + 1];
              buf[b + 2] = D[a + 2];
              buf[b + 4] = D[a + 4];
              buf[b + 5] = D[a + 5];
              buf[b + 6] = D[a + 6];
            }
            fn(t, buf, g);
            for (let i = 0; i < n; i++) {
              const a = (from + i + off) * st,
                b = i * 16;
              if (g.hidden[i] || gone[j0 + i]) {
                D[a + 3] = 0;
                continue;
              }
              D[a] = buf[b];
              D[a + 1] = buf[b + 1];
              D[a + 2] = buf[b + 2];
              D[a + 4] = buf[b + 4];
              D[a + 5] = buf[b + 5];
              D[a + 6] = buf[b + 6];
            }
          },
          [0, last.t1],
          poll,
        );
      },
      tick(t) {
        T.clock?.(t);
      },
    };
    return H;
  };
}

export default async function (ctx) {
  const S = ctx.shared?.surge;
  if (!S?.K || !S.velocity || !S.SHOTS?.length) return { name: 'f11-school' };
  const O = ctx.options?.f11school || {},
    K = S.K;
  K.fish ??= 1;
  K.fishRide ??= 1;
  K.schools ??= 1;
  const cut = cutOf(ctx),
    sdf = (x, y, z) => cut.canyon.sdf(x, y, z);
  const SHOTS = S.SHOTS.map((sh, index) => ({ ...sh, index, served: true }));
  const camera = (t) => S.camera(Math.min(35.999, Math.max(0, t)));
  const world = makeWorld({ camera, bodies: cut.bodies, shots: SHOTS, sdf, duration: 36 });
  world.held = (s) => viewOf(camera(SHOTS[s].t0 + (SHOTS[s].hold ?? SHOTS[s].len / 2)));
  const shotAt = (t) => {
    let s = 0;
    while (s < SHOTS.length - 1 && t >= SHOTS[s + 1].t0 - 1e-6) s++;
    return s;
  };
  const KB = {
    get on() {
      return K.on;
    },
    get flow() {
      return K.flow;
    },
    get fish() {
      return K.fishRide;
    },
    get stock() {
      return K.schools;
    },
    get school() {
      return K.on && K.fish > 0 ? 1 : 0;
    },
  };
  const B = {
    K: KB,
    amp: S.amp ?? 1,
    SHOTS,
    stats: S.stats,
    world,
    cut,
    sdf,
    camera,
    shotAt,
    top: S.top,
    carriers: [],
    sites: [],
    shots: S.shots,
    lead: O.lead ?? LEAD,
    clear: O.clear,
    replaces: O.replaces || REPLACES,
  };
  const F = SHOTS.map((_, s) => shotField({ ...S, lead: B.lead }, s));
  B.fieldOf = (s) => F[s];
  B.field = F[0];
  const host = O.host === false ? () => null : yields(ctx) ? () => null : adapt(ctx, S, K, B);
  Object.defineProperty(B, 'hostFish', { get: host });
  const mod = await create({
    ...ctx,
    shared: Object.assign(Object.create(ctx.shared), { surge: B }),
    options: { ...ctx.options, f11school: O },
  });
  mod.name = 'f11-school';
  const sync = () => {
    const shots = SHOTS.map(() => null);
    for (const q of B.school3.list) shots[q.G.shot] = figures(B, q);
    S.stats.fish = { f11: 1, count: S.stats.school.n, loadMs: S.stats.school.ms, shots };
    S.school = B.school3.list.map((q) => ({
      id: q.G.id,
      shot: q.G.shot,
      n: q.g.n,
      ext: q.G.ext,
      home: q.home,
      L: q.G.L,
      at: (t) => Array.from(q.g.at(t)),
      ride: (t) => q.at(t),
    }));
  };
  sync();
  const make = B.school3.make;
  B.school3.make = async (o) => {
    const r = await make(o);
    sync();
    return r;
  };
  Object.defineProperty(S, 'school3', { value: B.school3, enumerable: false, configurable: true });
  Object.defineProperty(S, 'schoolBridge', { value: B, enumerable: false, configurable: true });
  mod.preUpdate = (st) => host()?.tick(st.time);
  return mod;
}
