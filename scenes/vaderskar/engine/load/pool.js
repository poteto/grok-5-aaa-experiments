import { decode, hashValue, unpack } from './codec.js';
import { ROOT, unchanged } from './jobs.js';

const now = () => performance.now();
const isThenable = (x) => x && typeof x.then === 'function';
const isAsync = (f) => f?.constructor?.name === 'AsyncFunction';

export function createWorkers({ size, Real = globalThis.Worker } = {}) {
  const N = Math.max(1, size || Math.min(6, (navigator.hardwareConcurrency || 4) >> 1));
  const lanes = [],
    Q = [],
    ahead = [];
  let id = 0,
    broken = typeof Real !== 'function',
    dead = false,
    idleT = 0;
  const inline = async (j) => {
    const f = j.f || (j.src ? (0, eval)(`(${j.src})`) : (await import(j.mod))[j.fn]);
    if (typeof f !== 'function') throw new Error(`${j.mod} has no exported function '${j.fn}'`);
    const t0 = now();
    const r = await f(...j.args);
    j.ms = now() - t0;
    j.inline = 1;
    return r;
  };
  const spawn = () => {
    const w = new Real(new URL('./worker.js', import.meta.url), { type: 'module' });
    const L = { w, job: null };
    w.onmessage = ({ data }) => {
      const j = L.job;
      if (!j || data.id !== j.id) return;
      L.job = null;
      if (data.err === undefined) {
        j.ms = data.ms;
        j.res(data.r);
      } else if (data.load || data.clone || (data.ref && j.src)) {
        if (j.strict) j.rej(new Error(data.err));
        else inline(j).then(j.res, j.rej);
      } else j.rej(new Error(data.err));
      pump();
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      broken = true;
      const j = L.job;
      L.job = null;
      w.terminate();
      lanes.splice(lanes.indexOf(L), 1);
      if (j) {
        if (j.strict) j.rej(new Error(e.message || 'worker failed'));
        else inline(j).then(j.res, j.rej);
      }
      pump();
    };
    lanes.push(L);
    return L;
  };
  const pump = () => {
    for (;;) {
      const j = Q[0] || ahead[0];
      if (!j) break;
      const src = Q[0] ? Q : ahead;
      if (j.skip) {
        src.shift();
        continue;
      }
      if (broken || dead) {
        src.shift();
        if (j.strict) j.rej(new Error('no workers'));
        else inline(j).then(j.res, j.rej);
        continue;
      }
      let L = lanes.find((l) => !l.job);
      if (!L && lanes.length < N) {
        try {
          L = spawn();
        } catch {
          broken = true;
          continue;
        }
      }
      if (!L) break;
      src.shift();
      L.job = j;
      j.started = true;
      try {
        L.w.postMessage({ id: j.id, mod: j.mod, fn: j.fn, src: j.src, args: j.args, move: j.move });
      } catch (e) {
        L.job = null;
        if (j.strict) j.rej(e);
        else inline(j).then(j.res, j.rej);
      }
    }
    clearTimeout(idleT);
    if (lanes.length && lanes.every((l) => !l.job))
      idleT = setTimeout(() => {
        if (lanes.every((l) => !l.job)) stop();
      }, 4000);
  };
  const stop = () => {
    clearTimeout(idleT);
    for (const l of lanes.splice(0)) {
      l.w.terminate();
      if (l.job) {
        const j = l.job;
        l.job = null;
        j.rej(new Error('pool stopped'));
      }
    }
  };
  return {
    size: broken ? 1 : N,
    inline,
    run(j, low = false) {
      j.id = ++id;
      j.p = new Promise((res, rej) => {
        j.res = res;
        j.rej = rej;
      });
      j.p.catch(() => {});
      (low ? ahead : Q).push(j);
      pump();
      return j;
    },
    promote(j) {
      const i = ahead.indexOf(j);
      if (i >= 0) {
        ahead.splice(i, 1);
        Q.push(j);
        pump();
      }
    },
    dropAhead() {
      for (const j of ahead.splice(0)) j.rej(new Error('dropped'));
    },
    idle() {
      if (lanes.every((l) => !l.job) && !Q.length) stop();
    },
    dispose() {
      dead = true;
      for (const j of [...Q.splice(0), ...ahead.splice(0)]) j.rej(new Error('pool stopped'));
      stop();
    },
  };
}

const fnSource = (f) => {
  const s = String(f);
  return /^(async\s+)?function\b|^(async\s*)?(\(|[\w$]+\s*=>)/.test(s) ? s : s.replace(/^(async\s+)?/, '$1function ');
};
const argsOf = (a) => (a === undefined ? [] : Array.isArray(a) ? a : [a]);

export function createCache({ data = null, rec = null, workers, useMemo = true, useAhead = true } = {}) {
  const S = { hits: 0, misses: 0, stored: 0, ahead: 0, savedMs: 0, jobs: 0, inline: 0 };
  const table = new Map();
  let open = true,
    W = null;
  const pool = () => (W ||= createWorkers(workers));
  const t0 = now();
  const ready = (async () => {
    if (!data) return;
    const C = unpack(await data);
    if (C.meta.v !== 1 || !open) return;
    const ok = await Promise.all((C.meta.code || []).map((c) => unchanged(c)));
    for (const e of C.meta.entries) {
      const E = { ...e };
      if (e.k === 's') {
        if (!useMemo) continue;
        if (!ok[e.c]) {
          S.stale = (S.stale || 0) + 1;
          continue;
        }
        E.bytes = C['e' + e.d];
      } else {
        if (!useAhead) continue;
        E.job = pool().run(
          {
            mod: e.mod ? new URL(e.mod, ROOT).href : undefined,
            fn: e.fn,
            src: e.src,
            args: decode(C['e' + e.d]),
            strict: true,
          },
          true,
        );
        E.job.p.then(
          (r) => {
            E.val = r;
            E.done = true;
          },
          () => {
            E.bad = true;
          },
        );
      }
      table.set(e.key, E);
    }
  })().catch((e) => {
    S.error = String(e?.message || e);
  });
  const take = (key) => {
    const e = table.get(key);
    if (e) table.delete(key);
    return e;
  };
  const value = (e) => {
    const v = e.k === 's' ? decode(e.bytes) : e.val;
    e.bytes = e.val = null;
    S.hits++;
    S[e.k === 's' ? 'stored' : 'ahead']++;
    S.savedMs += e.ms || 0;
    return v;
  };
  const keyOf = (part, name, inputs) => {
    try {
      return part + '|' + name + '|' + hashValue(inputs);
    } catch {
      return null;
    }
  };
  const memoFor = (part, env = null) =>
    function memo(name, inputs, fn, opts) {
      if (typeof inputs === 'function' && fn === undefined) {
        fn = inputs;
        inputs = null;
      }
      if (typeof fn !== 'function') throw new TypeError('ctx.memo(name, inputs, fn): fn must be a function');
      const scope = env && !opts?.shared ? part + '@' + (typeof env === 'function' ? env() : env) : part;
      if (rec) return rec.memo(part, name, inputs, fn, opts || {}, keyOf(scope, name, inputs));
      if (!open || !table.size) return fn();
      const key = keyOf(scope, name, inputs),
        e = key && take(key);
      if (!e) {
        S.misses++;
        return fn();
      }
      const wrap = (v) => (e.async || isAsync(fn) ? Promise.resolve(v) : v);
      if (e.k === 's' || e.done) {
        try {
          return wrap(value(e));
        } catch {
          S.misses++;
          return fn();
        }
      }
      if (e.bad) {
        S.misses++;
        return fn();
      }
      if (e.async || isAsync(fn)) {
        pool().promote(e.job);
        return e.job.p.then(
          () => value(e),
          () => {
            S.misses++;
            return fn();
          },
        );
      }
      e.job.skip = true;
      S.misses++;
      return fn();
    };
  const rel = (u) => (u.startsWith(ROOT) ? u.slice(ROOT.length) : null);
  const poolFor = (part, base) => {
    const spec = (a, b, c, d) => {
      if (typeof a === 'function')
        return { j: { src: fnSource(a), f: a, args: argsOf(b) }, o: c || {}, name: 'fn:' + hashValue(fnSource(a)) };
      const mod =
        typeof base === 'function' && typeof a === 'string' && !/^([a-z]+:|\/)/i.test(a)
          ? new URL(base(a)).href
          : new URL(a, typeof base === 'function' ? base('./') : base).href;
      return { j: { mod, fn: b, args: argsOf(c) }, o: d || {}, name: (rel(mod) || mod) + '#' + b };
    };
    const exec = async (j, o, name) => {
      S.jobs++;
      j.move = !!o.transfer;
      const key = keyOf(part, 'pool:' + name, j.args);
      if (rec) return rec.job(part, name, key, j, o, (x) => pool().run(x));
      if (open && key) {
        await ready;
        const e = take(key);
        if (e && e.k === 's') {
          try {
            return value(e);
          } catch {}
        } else if (e && !e.bad) {
          pool().promote(e.job);
          try {
            await e.job.p;
            return value(e);
          } catch {}
        }
        if (table.size || S.hits) S.misses++;
      }
      const r = await pool().run(j).p;
      if (j.inline) S.inline++;
      return r;
    };
    const run = (a, b, c, d) => {
      const { j, o, name } = spec(a, b, c, d);
      return exec(j, o, name);
    };
    const map = (a, b, c, d) => {
      const list = typeof a === 'function' ? b : c;
      return Promise.all(Array.from(list, (x) => (typeof a === 'function' ? run(a, x, c) : run(a, b, x, d))));
    };
    return {
      run,
      map,
      get size() {
        return pool().size;
      },
    };
  };
  return {
    stats: S,
    ready,
    memoFor,
    poolFor,
    pool,
    async before(part) {
      await ready;
      const w = [];
      for (const e of table.values())
        if (e.part === part && e.job && !e.async && !e.done && !e.bad && e.wait) {
          pool().promote(e.job);
          w.push(e.job.p.catch(() => {}));
        }
      if (w.length) await Promise.all(w);
    },
    has(part) {
      for (const e of table.values()) if (e.part === part && e.wait) return true;
      return false;
    },
    done() {
      if (!open) return;
      open = false;
      table.clear();
      W?.dropAhead();
      W?.idle();
      S.doneMs = Math.round(now() - t0);
    },
    dispose() {
      open = false;
      table.clear();
      W?.dispose();
    },
  };
}
