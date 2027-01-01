import { ROOT } from './jobs.js';

export const TEX_CALLS = ['load', 'array', 'loadAll', 'loadSet', 'decode'];
const MARK = '\u0001';

export function norm(v, d = 0, n = { k: 0 }) {
  if (++n.k > 5000) throw new Error('too large');
  if (v === undefined) return { [MARK]: 0 };
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error('number');
    return v;
  }
  if (typeof URL !== 'undefined' && v instanceof URL) v = v.href;
  if (typeof v === 'string') return v.startsWith(ROOT) ? MARK + v.slice(ROOT.length) : v;
  if (typeof v !== 'object' || d > 8) throw new Error('not plain');
  if (Array.isArray(v)) {
    if (v.length > 5000) throw new Error('too large');
    return v.map((x) => norm(x, d + 1, n));
  }
  const p = Object.getPrototypeOf(v);
  if (p !== Object.prototype && p !== null) throw new Error('not plain');
  const o = {};
  for (const k of Object.keys(v)) if (v[k] !== undefined) o[k] = norm(v[k], d + 1);
  return o;
}
export function denorm(v) {
  if (typeof v === 'string') return v[0] === MARK ? ROOT + v.slice(1) : v;
  if (!v || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(denorm);
  if (MARK in v) return undefined;
  const o = {};
  for (const k of Object.keys(v)) o[k] = denorm(v[k]);
  return o;
}
export const relBase = (b) => (typeof b === 'string' && b.startsWith(ROOT) ? b.slice(ROOT.length) : null);
export const texKey = (base, fn, args) => JSON.stringify([base, fn, args]);

export const argsOf = (a) => {
  const L = Array.from(a);
  while (L.length && L[L.length - 1] === undefined) L.pop();
  const n = { k: 0 };
  return L.map((x) => norm(x, 0, n));
};

export function handles(r) {
  if (!r || typeof r !== 'object') return [];
  if (typeof r.destroy === 'function') return [r];
  return Object.values(r).flatMap((x) => (x && typeof x === 'object' && typeof x.destroy === 'function' ? [x] : []));
}

export function hookTex(tex, wrap) {
  const seen = new WeakSet(),
    undo = [];
  const patch = (A, base) => {
    if (!A || typeof A !== 'object' || seen.has(A)) return A;
    seen.add(A);
    base = A.base || base;
    for (const fn of TEX_CALLS) {
      const o = A[fn];
      if (typeof o !== 'function') continue;
      const w = function (...a) {
        return wrap(fn, base, o, a);
      };
      try {
        A[fn] = w;
        undo.push(() => {
          if (A[fn] === w) A[fn] = o;
        });
      } catch {}
    }
    const at = A.at;
    if (typeof at === 'function') {
      const w = (u) => patch(at(u), String(u));
      try {
        A.at = w;
        undo.push(() => {
          if (A.at === w) A.at = at;
        });
      } catch {}
    }
    return A;
  };
  const c0 = tex.ctx;
  const c1 = function (part, ctx) {
    const r = c0.call(this, part, ctx);
    try {
      if (r && r.textures) patch(r.textures, part?.url);
      const ds = ctx && Object.getOwnPropertyDescriptor(ctx, 'textures');
      if (ds?.get) {
        Object.defineProperty(ctx, 'textures', {
          ...ds,
          get() {
            const A = ds.get.call(this);
            return seen.has(A) ? A : patch(A, part?.url);
          },
        });
      } else if (ds?.value) patch(ds.value, part?.url);
    } catch {}
    return r;
  };
  tex.ctx = c1;
  return () => {
    if (tex.ctx === c1) tex.ctx = c0;
    for (const u of undo.splice(0)) u();
  };
}

export function hookLib(lib, wrap) {
  const o = lib && lib.load;
  if (typeof o !== 'function') return () => {};
  const w = function (...a) {
    return wrap('lib', ROOT, (...x) => o.apply(lib, x), a);
  };
  try {
    lib.load = w;
  } catch {
    return () => {};
  }
  if (lib.load !== w) return () => {};
  return () => {
    if (lib.load === w) lib.load = o;
  };
}

export function preloadTex(tex, list, cfg = {}) {
  if (!tex || typeof tex.api !== 'function' || typeof tex.ctx !== 'function') return null;
  const S = { total: list.length, hits: 0, started: 0, failed: 0 };
  const table = new Map(),
    queue = [];
  let open = true,
    flying = 0,
    go = !cfg.after;
  let width = cfg.width || 4;
  const start = (e) => {
    if (e.p) return e.p;
    S.started++;
    try {
      e.p = Promise.resolve(
        e.f === 'lib' ? lib0(...denorm(e.a)) : tex.api({ name: 'load', url: ROOT + e.b })[e.f](...denorm(e.a)),
      );
    } catch (x) {
      e.p = Promise.reject(x);
    }
    e.p.catch(() => {
      e.bad = true;
      S.failed++;
    });
    return e.p;
  };
  let calm = false;
  const busy = new Set();
  const pump = () => {
    while (open && go && !calm && flying < width && queue.length) {
      const e = queue.shift();
      if (e.p || e.used) continue;
      flying++;
      const q = start(e)
        .catch(() => {})
        .then(() => {
          flying--;
          busy.delete(q);
          pump();
        });
      busy.add(q);
    }
  };
  const lib = cfg.lib,
    lib0 = lib && typeof lib.load === 'function' ? lib.load.bind(lib) : null;
  for (const x of list) {
    if (x.f === 'lib' && !lib0) continue;
    const e = { ...x };
    table.set(texKey(x.b, x.f, x.a), e);
    queue.push(e);
  }
  const wrap = (fn, base, o, a) => {
    if (open) {
      let e = null;
      try {
        const b = relBase(base);
        if (b !== null) e = table.get(texKey(b, fn, argsOf(a)));
      } catch {}
      if (!e && fn !== 'decode') S.other = (S.other || 0) + 1;
      if (e && !e.used) {
        e.used = true;
        if (e.p && !e.bad) {
          S.hits++;
          if (e.own) return e.p.catch(() => o(...a));
        }
      }
    }
    return o(...a);
  };
  const u1 = hookTex(tex, wrap),
    u2 = lib0 ? hookLib(lib, wrap) : () => {},
    unhook = () => {
      u1();
      u2();
    };
  const begin = () => {
    if (!go) {
      go = true;
      clearTimeout(timer);
      pump();
    }
  };
  const timer = cfg.after ? setTimeout(begin, cfg.after) : 0;
  cfg.when?.then?.(begin, begin);
  pump();
  return {
    stats: S,
    begin,
    pause(ms = 3000) {
      calm = true;
      let t;
      return Promise.race([
        Promise.all([...busy]),
        new Promise((r) => {
          t = setTimeout(r, ms);
        }),
      ]).finally(() => clearTimeout(t));
    },
    resume() {
      calm = false;
      pump();
    },
    widen(n) {
      if (n > width) {
        width = n;
        pump();
      }
    },
    done() {
      if (!open) return;
      open = false;
      clearTimeout(timer);
      queue.length = 0;
      unhook();
      if (!S.other) {
        const kept = new Set(),
          L = [...table.values()].filter((e) => e.p && !e.own && e.f !== 'lib');
        Promise.all(
          L.filter((e) => e.used).map((e) =>
            e.p.then(
              (r) => handles(r).forEach((h) => kept.add(h)),
              () => {},
            ),
          ),
        ).then(() => {
          for (const e of L)
            if (!e.used)
              e.p.then(
                (r) => {
                  for (const h of handles(r))
                    if (!kept.has(h))
                      try {
                        h.destroy();
                      } catch {}
                },
                () => {},
              );
        });
      }
      table.clear();
    },
  };
}
