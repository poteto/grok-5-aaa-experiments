const peek = (ctx, k, d) => {
  const v = ctx.params?.get?.(k);
  if (v !== undefined) return v;
  const q = ctx.query?.get?.(k);
  return q != null && Number.isFinite(+q) ? +q : d;
};
const QUIET = { terrain: () => true, cover: (ctx) => !!peek(ctx, 'cvmotion', 1) };
function watchGround(T) {
  if (!T) return { view: T, same: () => true };
  const log = [],
    own = {};
  let on = true;
  for (const k of ['surfaceAt', 'heightAt'])
    if (typeof T[k] === 'function') {
      const f = T[k],
        L = [];
      log.push([k, f, L]);
      own[k] = function (x, z) {
        const h = arguments.length > 2 ? f.apply(T, arguments) : f.call(T, x, z);
        if (on && arguments.length <= 2) L.push(x, z, h);
        return h;
      };
    }
  const view = new Proxy(T, { get: (o, k) => (typeof k === 'string' && Object.hasOwn(own, k) ? own[k] : o[k]) });
  return {
    view,
    stop() {
      on = false;
      for (const [k] of log) delete own[k];
      log.length = 0;
    },
    same() {
      for (const [k, f, L] of log) {
        if (T[k] !== f) return false;
        for (let i = 0; i < L.length; i += 3) if (!Object.is(f.call(T, L[i], L[i + 1]), L[i + 2])) return false;
      }
      return true;
    },
  };
}
export function physAhead(ctx, { mid, loaded, specs, init }) {
  if (ctx.query?.get?.('physahead') === '0' || !loaded('physics')) return null;
  const quiet = (n) => !!loaded(n)?.physicsFree || (Object.hasOwn(QUIET, n) && !!QUIET[n](ctx));
  let job = null;
  const begin = (after, same) => {
    if (job) return;
    const i = mid.indexOf(after);
    if (i < 0 || !mid.slice(i + 1).every(quiet)) return;
    const n = ctx.physicsInputs.length;
    specs();
    const more = ctx.physicsInputs.splice(n),
      T = ctx.terrain,
      G = watchGround(T);
    const held = {
      physics: ctx.physics,
      train: ctx.train,
      physicsInputs: [...ctx.physicsInputs, ...more],
      terrain: G.view,
    };
    const own = (k) => k === 'physics' || k === 'train' || k === 'physicsInputs' || k === 'terrain';
    const view = new Proxy(ctx, {
      get: (o, k) => (own(k) ? held[k] : o[k]),
      set: (o, k, v) => {
        if (own(k)) held[k] = v;
        else o[k] = v;
        return true;
      },
    });
    const t0 = performance.now();
    job = {
      n,
      more,
      held,
      same,
      T,
      G,
      later: [],
      done: (async () => {
        const r = await init(view);
        return { r, ms: performance.now() - t0 };
      })(),
    };
    job.done.catch(() => {});
    ctx.physicsLater = (f) => job.later.push(f);
  };
  const ready = (part, same) => {
    try {
      begin(part, same);
    } catch (e) {
      console.warn('physics ahead:', e);
    }
  };
  return {
    ready,
    before(n) {
      const i = mid.indexOf(n);
      if (i > 0) ready(mid[i - 1]);
    },
    async join() {
      if (!job) return null;
      const stale = () => ctx.physicsInputs.length !== job.n || ctx.terrain !== job.T || (job.same && !job.same());
      let out = null;
      if (stale()) await job.done.catch(() => {});
      else {
        out = await job.done;
        if (stale() || !job.G.same()) out = null;
      }
      job.G.stop?.();
      delete ctx.physicsLater;
      if (!out) {
        console.warn('physics ahead: inputs changed, building again');
        job = null;
        return null;
      }
      for (const f of job.later) f();
      ctx.physicsInputs.push(...job.more);
      ctx.physics = job.held.physics;
      ctx.train = job.held.train;
      return out;
    },
  };
}
export function unchanged(list, keys) {
  const K = keys.length,
    N = list.length,
    v = new Array(N * K);
  for (let i = 0; i < N; i++) for (let k = 0; k < K; k++) v[i * K + k] = list[i][keys[k]];
  return () => {
    for (let i = 0; i < N; i++)
      for (let k = 0; k < K; k++) if (!Object.is(v[i * K + k], list[i][keys[k]])) return false;
    return true;
  };
}
