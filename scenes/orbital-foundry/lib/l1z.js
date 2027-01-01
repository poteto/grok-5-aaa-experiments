//
//
import * as __zl from './l1zlist.js';
import { ORDER, CODED } from './l1zlist.js';
import { unz, unpack, isZ } from './l1codec.js';

const G = globalThis,
  st = (G.__l1z = { files: 0, ms: 0, errs: [], at: {} });
const root = new URL('../', import.meta.url).href;
const t0 = performance.now();
const raw = G.fetch.bind(G);
const held = new Map();
let pool = null;

function getPool() {
  if (pool) return pool;
  const P = (pool = { ws: [], q: [], dead: false });
  const local = (t) =>
    unz(new Uint8Array(t.b))
      .then((r) => t.ok(t.snap ? unpack(r.buffer) : r.buffer))
      .catch(t.no);
  P.kill = (err) => {
    if (err) st.errs.push(err);
    P.dead = true;
    const left = [...P.ws.map((w) => w.t).filter(Boolean), ...P.q];
    P.q = [];
    for (const w of P.ws) {
      w.t = null;
      w.terminate();
    }
    P.ws = [];
    for (const t of left) {
      if (t.b.byteLength) local(t);
      else t.again();
    }
  };
  P.pump = () => {
    for (const w of P.ws) {
      if (w.t || !P.q.length) continue;
      const t = (w.t = P.q.shift());
      w.postMessage({ id: 0, b: t.b, snap: t.snap }, [t.b]);
    }
  };
  try {
    for (let i = 0; i < 3; i++) {
      const w = new Worker(new URL('./l1zw.js', import.meta.url), { type: 'module' });
      w.t = null;
      w.onmessage = ({ data: d }) => {
        const t = w.t;
        w.t = null;
        if (!t) return;
        if (d.err) t.no(new Error(d.err));
        else {
          st.ms += Math.round(d.ms);
          t.ok(t.snap ? d.o : d.b);
        }
        P.pump();
        if (!P.q.length && P.ws.every((x) => !x.t) && P.end) {
          P.kill();
          pool = null;
        }
      };
      w.onerror = w.onmessageerror = (e) => {
        e.preventDefault?.();
        P.kill('worker: ' + (e.message || 'failed'));
      };
      P.ws.push(w);
    }
  } catch (e) {
    P.kill(String(e));
  }
  P.add = (t) => {
    if (P.dead) {
      local(t);
      return;
    }
    P.q.push(t);
    P.pump();
  };
  return P;
}

function load(url, snap) {
  const get = () =>
    raw(url).then((r) => {
      if (!r.ok) throw new Error('cannot load ' + url);
      return r.arrayBuffer();
    });
  return get().then((b) => {
    if (!isZ(new Uint8Array(b, 0, Math.min(4, b.byteLength)))) return b;
    return new Promise((ok, no) => {
      const t = {
        b,
        snap,
        ok,
        no,
        local: () =>
          unz(new Uint8Array(b))
            .then((r) => ok(r.buffer))
            .catch(no),
        again: () =>
          get()
            .then((c) => {
              t.b = c;
              return unz(new Uint8Array(c));
            })
            .then((r) => ok(snap ? unpack(r.buffer) : r.buffer))
            .catch(no),
      };
      if (!snap && new Uint8Array(b, 4, 1)[0] === 0) t.local();
      else getPool().add(t);
    });
  });
}

const reply = (b) => {
  let used = false;
  const take = () => {
    const x = used ? b.slice(0) : b;
    used = true;
    return x;
  };
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: new Headers({ 'content-type': 'application/octet-stream', 'content-length': String(b.byteLength) }),
    arrayBuffer: async () => take(),
    get body() {
      return new Blob([take()]).stream();
    },
    blob: async () => new Blob([b]),
    text: async () => new TextDecoder().decode(b),
    clone() {
      return reply(b);
    },
  };
};

const known = new Set(ORDER.map((f) => root + f)),
  coded = new Set(CODED.map((f) => root + f));
const start = (url) => {
  let p = held.get(url);
  if (!p) {
    const snap = url.includes('/snap/');
    p = load(url, snap).then((r) => {
      st.files++;
      st.at[url.slice(root.length)] = Math.round(performance.now() - t0);
      return r;
    });
    p.catch(() => {});
    held.set(url, p);
  }
  return p;
};
const urlOf = (u) => (typeof u === 'string' || u instanceof URL ? new URL(u, location.href).href : null);
const isSnap = (url) => url.startsWith(root + 'snap/');
if (typeof document !== 'undefined') {
  // <trim>
  if (!G.__l1opt?.nopre) {
    const late = new Set(__zl.LATE || []),
      first = ORDER.filter((f) => !late.has(f)).map((f) => start(root + f)),
      q = ORDER.filter((f) => late.has(f)).map((f) => root + f),
      asked = new Set();
    G.__trimAsked = asked;
    const next = () => {
      let u;
      while ((u = q.shift()) && (held.has(u) || asked.has(u)));
      if (u) {
        asked.add(u);
        start(u).then(next, next);
      }
    };
    let go = false;
    const begin = () => {
      if (go) return;
      go = true;
      for (let i = 0; i < (__zl.LATE_N || 2); i++) next();
    };
    Promise.allSettled(first).then(begin);
  }
  // </trim>
  G.fetch = function (u, o) {
    const url = urlOf(u);
    if (!url || !known.has(url) || isSnap(url) || o) return raw(u, o);
    G.__trimAsked?.add(url);
    if (!held.has(url) && !coded.has(url)) return raw(u, o);
    const p = start(url);
    held.delete(url);
    return p.then(reply, () => raw(u, o));
  };
} else if (typeof WorkerGlobalScope !== 'undefined') {
  G.fetch = function (u, o) {
    const url = urlOf(u);
    if (!url || !coded.has(url)) return raw(u, o);
    if (held.has(url)) {
      const p = held.get(url);
      held.delete(url);
      return p.then(reply);
    }
    return raw(u, o).then(async (r) => {
      if (!r.ok) return r;
      const b = new Uint8Array(await r.arrayBuffer());
      return reply(isZ(b) ? (await unz(b)).buffer : b.buffer);
    });
  };
}
/*                           */
export const snapPart = (f) => {
  const url = root + f,
    p = start(url);
  held.delete(url);
  return p;
};
/*                                         */
export const given = (f, b) => {
  held.set(root + f, Promise.resolve(b));
};
/*                                              */
export const dataFile = (f) => {
  const url = root + f,
    p = start(url);
  held.delete(url);
  return p;
};
/*                                          */
export function zDone() {
  if (!pool) return;
  pool.end = true;
  if (!pool.q.length && pool.ws.every((x) => !x.t)) {
    pool.kill();
    pool = null;
  }
}

/*leanmem*/ // Prefetched files nobody asked for during load. A later fetch reads them again.
(globalThis.__leanMem ||= []).push([
  'prefetch',
  () => {
    held.clear();
  },
]);
