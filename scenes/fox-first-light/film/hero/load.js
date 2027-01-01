import { buildLayer, assemble, fields, setFields, bakeSprays } from './gen/gen.js';
import { build } from './pack.js';
import { preload } from './dense/hook.js';
import { growJob, assembleGrown, JOBS, GROWN } from './gen/grown.js';

function bakeMarks(T, K = T.normal, o = 3 * T.size * T.size * 4) {
  const n = T.size * T.size * 4;
  for (let i = 0; i < n; i += 4) T.albedo[3 * n + i] = K[o + i];
}

function spawn() {
  try {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    const pend = new Map();
    let id = 0,
      dead = null;
    const kill = (e) => {
      dead = e;
      for (const p of pend.values()) p.rej(e);
      pend.clear();
      w.terminate();
    };
    w.onmessage = (e) => {
      const p = pend.get(e.data.id);
      if (!p) return;
      pend.delete(e.data.id);
      e.data.error ? p.rej(new Error(e.data.error)) : p.res(e.data);
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      kill(new Error('worker: ' + (e.message || 'failed')));
    };
    return {
      call: (m, tr) =>
        new Promise((res, rej) => {
          if (dead) return rej(dead);
          const i = id++;
          pend.set(i, { res, rej });
          w.postMessage({ ...m, id: i }, tr || []);
        }),
      end: () => w.terminate(),
    };
  } catch {
    return null;
  }
}

export function startLoad(S = 1024, opts = {}) {
  const t0 = performance.now();
  const nw =
    typeof Worker === 'undefined' || opts.noWorkers
      ? 0
      : Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2));
  let W = [];
  for (let i = 0; i < nw; i++) {
    const w = spawn();
    if (w) W.push(w);
  }
  const stats = { workers: W.length };
  const drop = (e) => {
    console.warn('[herowood] building on the main thread: ' + e);
    W.forEach((w) => w.end());
    W = [];
    stats.fallback = String(e);
  };
  const quiet = (p) => {
    p.catch(() => {});
    return p;
  };
  let ready,
    sprays,
    grown = Promise.resolve(null);
  const GS = Math.min(1024, S),
    growLocal = (j) => growJob(j, GS);
  const growAll = (ps) =>
    Promise.all(ps).then(
      (P) => {
        stats.growMs = Math.round(performance.now() - t0);
        return { size: GS, count: GROWN, data: assembleGrown(GS, P) };
      },
      (e) => {
        console.warn('[herowood] grown surfaces skipped: ' + e);
        return null;
      },
    );
  let meshy;
  const pre = new Map();
  if (W.length) {
    const at = (k) => W[k % W.length];
    (opts.drifts || []).forEach((j, i) =>
      pre.set(
        j.key,
        at(i)
          .call({ op: 'drift', a: j.a })
          .then(
            (r) => r.f,
            () => null,
          ),
      ),
    );
    const p3 = quiet(at(0).call({ op: 'tex', l: 3, S })),
      p0 = quiet(at(1).call({ op: 'tex', l: 0, S }));
    const p1 = quiet(p3.then((m) => at(0).call({ op: 'tex', l: 1, S, mask: m.A }))),
      p2 = quiet(p3.then((m) => at(W.length > 2 ? 2 : 1).call({ op: 'tex', l: 2, S, mask: m.A })));
    const p4 = quiet(at(W.length > 3 ? 3 : 1).call({ op: 'tex', l: 4, S }));
    sprays = at(W.length > 4 ? 4 : W.length > 2 ? 2 : 1)
      .call({ op: 'sprays' })
      .then(
        (r) => r.m,
        () => bakeSprays().mips,
      );
    if (opts.grown)
      grown = growAll(
        JOBS.map((_, j) =>
          at(W.length - 1 - (j % W.length))
            .call({ op: 'grow', j, S: GS })
            .catch(() => growLocal(j)),
        ),
      );
    meshy = (async () => {
      try {
        const T = assemble(S, await Promise.all([p0, p1, p2, p3]));
        const F = (await W[0].call({ op: 'fields', t: { size: S, albedo: T.albedo, normal: T.normal } })).f;
        setFields(F);
        await Promise.all(W.map((w) => w.call({ op: 'set', f: F })));
        bakeMarks(T);
        return T;
      } catch (e) {
        drop(e);
        return null;
      }
    })();
    ready = meshy.then(async (T) => {
      if (T)
        try {
          const q = await p4,
            n = S * S * 4;
          T.albedo.set(q.A, 4 * n);
          T.normal.set(q.N, 4 * n);
          T.normal.set(q.D, 3 * n);
          stats.texMs = Math.round(performance.now() - t0);
          return T;
        } catch (e) {
          console.warn('[herowood] ' + e);
          const q = buildLayer(4, S),
            n = S * S * 4;
          T.albedo.set(q.A, 4 * n);
          T.normal.set(q.N, 4 * n);
          T.normal.set(q.D, 3 * n);
          return T;
        }
      return local();
    });
    meshy = meshy.then((T) => T || ready);
  } else {
    if (opts.grown) grown = growAll(JOBS.map((_, j) => Promise.resolve().then(() => growLocal(j))));
    ready = meshy = Promise.resolve().then(local);
    sprays = Promise.resolve().then(() => bakeSprays().mips);
  }
  function local() {
    const m = buildLayer(3, S),
      K = m.N.slice(),
      T = assemble(S, [buildLayer(0, S), buildLayer(1, S, m.A), buildLayer(2, S, m.A), m, buildLayer(4, S)]);
    stats.texMs = Math.round(performance.now() - t0);
    fields();
    bakeMarks(T, K, 0);
    return T;
  }
  quiet(ready);
  return {
    stats,
    ready,
    sprays,
    grown,
    async drifts() {
      const m = new Map();
      await Promise.all([...pre].map(async ([k, p]) => m.set(k, await p)));
      return m;
    },
    async run(jobs) {
      await meshy;
      const t1 = performance.now(),
        out = new Array(jobs.length);
      let next = 0;
      const order = jobs.map((j, i) => i).sort((a, b) => (jobs[b].cost || 0) - (jobs[a].cost || 0));
      const lane = async (w) => {
        while (next < order.length) {
          const i = order[next++];
          try {
            out[i] = (await w.call({ op: 'build', job: jobs[i] })).list;
          } catch (e) {
            console.warn('[herowood] ' + e);
            out[i] = null;
          }
        }
      };
      if (W.length) await Promise.all(W.map(lane));
      for (let i = 0; i < jobs.length; i++) if (jobs[i].lodx && !out[i]) await preload(jobs[i]);
      for (let i = 0; i < jobs.length; i++)
        if (!out[i]) {
          try {
            out[i] = build(jobs[i]);
          } catch (e) {
            console.error('[herowood] ' + jobs[i].kind + ': ' + (e.stack || e));
            out[i] = [];
          }
        }
      stats.buildMs = Math.round(performance.now() - t1);
      await ready.catch(() => {});
      await grown;
      W.forEach((w) => w.end());
      W = [];
      return out;
    },
    end() {
      W.forEach((w) => w.end());
      W = [];
    },
  };
}
