import { packedAhead } from './table.js';

import { buildDrive as record } from './speed-load-rec.js';

const STOP = {};
const READS = new Set([
  'tail',
  'tune',
  'origin',
  'box',
  'outAt',
  'span',
  'carried',
  'sample',
  'wave',
  'hostLine',
  'land',
  'view',
  'breakers',
  'team',
]);
let mode = null,
  held = null;
const jobs = new Map();
export const stats = (globalThis.__slBake = {
  workers: 0,
  fallback: 0,
  early: 0,
  rebaked: 0,
  recMs: 0,
  waitMs: 0,
  why: [],
});
let on = false,
  early = null,
  stop = () => {},
  release = null;
export function enable(v = true) {
  on = v && typeof Worker === 'function';
}

class Grow {
  constructor(n = 1 << 18) {
    this.a = new Float64Array(n);
    this.n = 0;
  }
  room(k) {
    if (this.n + k > this.a.length) {
      const b = new Float64Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
  }
  push(v) {
    if (this.n === this.a.length) this.room(1);
    this.a[this.n++] = v;
  }
  out() {
    return this.a.slice(0, this.n);
  }
}

const data = (o) => {
  const r = {};
  for (const k of Object.keys(o)) if (typeof o[k] !== 'function') r[k] = o[k];
  return r;
};

function inputs(src, bedAt, opt) {
  const t = performance.now();
  const A = new Grow(),
    V = new Grow();
  const two = (f) => (a, b) => {
    const v = f(a, b);
    A.push(a);
    A.push(b);
    V.push(v);
    return v;
  };
  const S = { ...src };
  if (src.outAt) S.outAt = two(src.outAt);
  S.sample = (x, z, tt, o) => {
    src.sample(x, z, tt, o);
    A.room(3);
    const a = A.a;
    let i = A.n;
    a[i] = x;
    a[i + 1] = z;
    a[i + 2] = tt;
    A.n = i + 3;
    const L = o.length;
    V.room(L);
    const b = V.a;
    i = V.n;
    for (let k = 0; k < L; k++) b[i + k] = o[k];
    V.n = i + L;
  };
  if (src.hostLine)
    S.hostLine = {
      ...src.hostLine,
      x: (a) => {
        const v = src.hostLine.x(a);
        A.push(a);
        V.push(v);
        return v;
      },
    };
  record(S, two(bedAt), opt);
  for (const k of READS)
    if (typeof src[k] === 'function' && k !== 'outAt' && k !== 'sample') throw new Error('callback ' + k);
  if (src.hostLine)
    for (const k of Object.keys(src.hostLine))
      if (typeof src.hostLine[k] === 'function' && k !== 'x') throw new Error('callback ' + k);
  const plain = data(src);
  delete plain.owner;
  delete plain.ownerSet;
  delete plain.FR;
  if (src.hostLine) plain.hostLine = data(src.hostLine);
  const msg = structuredClone({ src: plain, opt, fns: { outAt: !!src.outAt, hl: !!src.hostLine } });
  stats.recMs += Math.round(performance.now() - t);
  return { ...msg, R: { args: A.out(), vals: V.out() } };
}

function run(I) {
  return new Promise((res) => {
    let w,
      over = false;
    const timer = setTimeout(() => end({ error: 'timeout' }), 30000);
    const end = (r) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      try {
        w?.terminate();
      } catch {}
      if (r?.error) {
        stats.why.push(r.error);
        r = null;
      }
      res(r);
    };
    try {
      w = new Worker(new URL('./speed-load-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => end(e.data);
      w.onerror = (e) => {
        e.preventDefault?.();
        end({ error: e.message || 'worker' });
      };
      w.onmessageerror = () => end({ error: 'message' });
      w.postMessage(I);
    } catch (e) {
      end({ error: String(e?.message || e) });
    }
  });
}

function inputsOf(J, opt, K) {
  let I = null;
  mode = (src, bedAt, o) => {
    I = inputs(src, bedAt, o);
    throw STOP;
  };
  try {
    J.bake(opt, K);
  } catch (e) {
    if (e !== STOP) throw e;
  } finally {
    mode = null;
    if (Array.isArray(K.list)) for (const c of K.list) if (c?.fitted && c.orig) Object.assign(c, c.orig);
  }
  return I;
}

const same = (a, b) => {
  if (a.R.args.length !== b.R.args.length || a.R.vals.length !== b.R.vals.length) return false;
  for (const k of ['args', 'vals']) {
    const x = a.R[k],
      y = b.R[k];
    for (let i = 0; i < x.length; i++) if (!Object.is(x[i], y[i])) return false;
  }
  const key = (I) => JSON.stringify([I.src, I.opt, I.fns], (k, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v));
  return key(a) === key(b);
};

export function ahead(J, id, opt, K) {
  if (!on) return;
  early ||= new Map();
  if (early.has(id)) return;
  try {
    const I = inputsOf(J, opt, K);
    if (I) {
      early.set(id, { I, job: run(I) });
      stats.early++;
    }
  } catch (e) {
    stats.why.push(String(e?.message || e));
  }
}

export const api = {
  defer(J, opt, K) {
    if (!on) return false;
    stop();
    try {
      const I = inputsOf(J, opt, K);
      if (!I) return false;
      const E = early?.get(K.src.owner);
      let job;
      if (E && same(E.I, I)) {
        job = E.job;
        early.delete(K.src.owner);
      } else {
        if (E) stats.rebaked++;
        job = run(I);
      }
      jobs.set(K, { opt, job });
      return true;
    } catch (e) {
      stats.why.push(String(e?.message || e));
      return false;
    }
  },
  async finish(J) {
    stop();
    if (!jobs.size) {
      early = null;
      return;
    }
    const t = performance.now();
    const L = [...jobs];
    jobs.clear();
    early = null;
    if (release) release();
    const R = await Promise.all(L.map(([, q]) => q.job));
    stats.waitMs += Math.round(performance.now() - t);
    L.forEach(([K, q], i) => {
      held = R[i];
      if (held) stats.workers++;
      else stats.fallback++;
      try {
        try {
          J.bake(q.opt, K);
          if (R[i] && K.D?.info) K.D.info.ms = R[i].ms;
        } catch (e) {
          if (!R[i]) throw e;
          held = null;
          stats.workers--;
          stats.fallback++;
          stats.why.push(String(e?.message || e));
          J.bake(q.opt, K);
        }
      } catch (e) {
        console.warn('lens-fx: liquid not readable', K.src?.name, e);
        const n = J.strikes.indexOf(K);
        if (n >= 0) J.strikes.splice(n, 1);
      } finally {
        held = null;
      }
    });
  },
  build(src, bedAt, opt) {
    if (mode) return mode(src, bedAt, opt);
    return held ? held.D : null;
  },
  half() {
    if (held?.table) packedAhead.set(held.half, held.table);
    return held ? held.half : null;
  },
};

export function detach(mods, id) {
  const out = [];
  const m = mods.find((q) => q?.constructor?.id === id);
  if (!m || typeof m.init !== 'function' || Array.isArray(m.constructor.needs)) return out;
  const init = m.init,
    had = Object.hasOwn(m, 'init');
  m.init = function (...a) {
    if (had) m.init = init;
    else delete m.init;
    let go;
    const gate = new Promise((r) => {
      go = r;
    });
    release = () => {
      release = null;
      stats.beside = true;
      go();
    };
    const job = Promise.resolve(init.apply(this, a));
    out.push(
      job.then(
        () => {},
        () => {},
      ),
    );
    return Promise.race([job, gate]).finally(() => {
      release = null;
    });
  };
  return out;
}

export function starter() {
  return (E, mods) => {
    enable(true);
    const isSeam = (m) => typeof m?.interpolate === 'function' && typeof m?.envelope === 'function';
    const tried = new Set();
    let ctx = null,
      busy = false,
      again = false,
      over = false;
    const look = async () => {
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        do {
          again = false;
          const sea = (E.modules || []).find((m) => m?.fx?.join),
            J = sea?.fx?.join;
          if (
            over ||
            !ctx ||
            !J ||
            J.ready ||
            J.strikes?.length ||
            typeof J.bake !== 'function' ||
            typeof J.__slAhead !== 'function'
          )
            return;
          const P = Object.create(J);
          P.strikes = [];
          let keep = [];
          const back = () => {
            for (const [a, b] of keep) a.set(b);
            keep = [];
          };
          const pick = (api) => {
            back();
            const M = api?.module;
            if (over || !M || M.ready === false || tried.has(M)) return false;
            tried.add(M);
            keep = ['cur', 'cur2', 'cur3'].filter((k) => ArrayBuffer.isView(M[k])).map((k) => [M[k], M[k].slice()]);
            return true;
          };
          const take = (opt, K, err) => {
            try {
              if (err) stats.why.push(String(err?.message || err));
              else if (K?.src && !over) ahead(P, K.src.owner, opt, K);
            } finally {
              back();
            }
          };
          try {
            await P.__slAhead(ctx, pick, take);
          } finally {
            back();
          }
        } while (again);
      } catch (e) {
        stats.why.push(String(e?.message || e));
      } finally {
        busy = false;
      }
    };
    stop = () => {
      over = true;
    };
    let seen = false;
    for (const m of mods) {
      if (typeof m?.init !== 'function') continue;
      const seam = isSeam(m);
      if (!seam && m.constructor?.id !== 'ocean') continue;
      const init = m.init,
        had = Object.hasOwn(m, 'init');
      m.init = async function (...a) {
        if (had) m.init = init;
        else delete m.init;
        const r = await init.apply(this, a);
        if (seam) {
          seen = true;
          ctx ||= a[0];
        }
        if (seen && !over) setTimeout(look, 0);
        return r;
      };
    }
  };
}

export const start = starter();
