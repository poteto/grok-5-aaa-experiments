//
//
import { print, plain } from './l1genh.js';
import { trace, skip } from './l1snap.js';
const G = globalThis,
  OPT = G.__l1opt || {};
const st = (G.__l1gen = { jobs: 0, hits: 0, late: 0, miss: 0, ms: 0, errs: [], by: {} });
const REC = G.__l1genRec || null;
const on = typeof document !== 'undefined' && typeof Worker !== 'undefined' && !OPT.nogen3 && !OPT.off;
const jobs = new Map(),
  hints = new Map(),
  queue = [];
let ws = [],
  dead = false,
  open = 0,
  waiters = [];
const key = (kind, k) => kind + '|' + k;

function settle(j, r) {
  j.state = r ? 'done' : 'lost';
  j.r = r;
  open--;
  j.end?.(r);
  if (!open) {
    const w = waiters;
    waiters = [];
    w.forEach((f) => f());
  }
}
function kill(err) {
  if (err) st.errs.push(err);
  dead = true;
  for (const w of ws) {
    if (w.j) settle(w.j, null);
    w.j = null;
    w.terminate();
  }
  ws = [];
  for (const j of queue.splice(0)) settle(j, null);
}
function pump() {
  for (const w of ws) {
    if (w.j || !queue.length) continue;
    let i = queue.findIndex((j) => j.urgent);
    if (i < 0) i = 0;
    const j = queue.splice(i, 1)[0];
    w.j = j;
    j.state = 'run';
    try {
      w.postMessage({ id: 0, kind: j.kind, args: j.args, cfg: G.__cfg, check: !!j.check });
    } catch (e) {
      w.j = null;
      st.errs.push(String(e));
      settle(j, null);
    }
  }
}
function grow() {
  if (ws.length || dead) return;
  try {
    const n = Math.max(1, Math.min(OPT.genw || 2, (navigator.hardwareConcurrency || 4) - 2));
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./l1genw.js', import.meta.url), { type: 'module' });
      w.j = null;
      w.onmessage = ({ data: d }) => {
        const j = w.j;
        w.j = null;
        if (!j) return;
        if (d.err) {
          st.errs.push(j.kind + ': ' + d.err.slice(0, 200));
          settle(j, null);
        } else {
          st.ms += Math.round(d.ms);
          j.h = d.h;
          j.ms = d.ms;
          settle(j, d.r);
        }
        pump();
      };
      w.onerror = w.onmessageerror = (e) => {
        e.preventDefault?.();
        kill('worker: ' + (e.message || 'failed'));
      };
      ws.push(w);
    }
  } catch (e) {
    kill(String(e));
  }
}
function add(kind, k, args, o = {}) {
  const id = key(kind, k);
  if (jobs.has(id)) return jobs.get(id);
  const j = { kind, k, args, state: 'wait', r: null, ...o };
  j.p = new Promise((r) => {
    j.end = r;
  });
  jobs.set(id, j);
  queue.push(j);
  if (j.at !== undefined) queue.sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  open++;
  st.jobs++;
  grow();
  if (dead) {
    queue.splice(queue.indexOf(j), 1);
    settle(j, null);
  } else pump();
  return j;
}
/*                            */
export function start(list) {
  if (!on || !list) return;
  for (const e of list) {
    if (e.hint) hints.set(key(e.kind, e.k), e);
    else add(e.kind, e.k, e.args, { tr: e.tr, at: e.at });
  }
}
/*                                           */
export function early(kind, k, args) {
  if (!on || REC) return;
  const e = hints.get(key(kind, k));
  if (e) add(kind, k, args(e.hint), { tr: e.tr, sun: e.sun, at: e.at });
}
/*                                                                     */
export function take(kind, k, args, fn, o, sun) {
  if (REC) {
    let a = null,
      ok = true;
    try {
      a = args();
      ok = plain(a);
      if (ok) a = structuredClone(a);
    } catch {
      ok = false;
    }
    const tr = (trace.on = []),
      t = performance.now(),
      r = fn(),
      ms = performance.now() - t;
    trace.on = null;
    if (ok && plain(r)) REC.push({ kind, k, args: a, ms, h: print(r), tr, at: t, ...(o || {}) });
    else REC.push({ kind, k, bad: 1, ms });
    return r;
  }
  const id = key(kind, k),
    j = jobs.get(id);
  if (j && j.sun !== sun) {
    st.miss++;
    return fn();
  }
  if (!j) {
    if (on && jobs.size) st.miss++;
    return fn();
  }
  jobs.delete(id);
  if (j.state !== 'done') {
    st.late++;
    st.by['late ' + kind] = (st.by['late ' + kind] || 0) + 1;
    if (j.state === 'wait') {
      const i = queue.indexOf(j);
      if (i >= 0) {
        queue.splice(i, 1);
        settle(j, null);
      }
    }
    return fn();
  }
  st.hits++;
  st.by[kind] = (st.by[kind] || 0) + 1;
  if (j.tr) skip(j.tr);
  return j.r;
}
/*                              */
export function run(kind, args) {
  if (!on || REC || dead) return Promise.resolve(null);
  const k = 'now' + st.jobs,
    j = add(kind, k, args, { urgent: true });
  return j.p.then((r) => {
    jobs.delete(key(kind, k));
    if (r) {
      st.hits++;
      st.by[kind] = (st.by[kind] || 0) + 1;
    }
    return r;
  });
}
/*                                          */
export function wait(kinds, ms = 400) {
  const l = [...jobs.values()].filter((j) => kinds.includes(j.kind) && (j.state === 'wait' || j.state === 'run'));
  if (!l.length) return null;
  for (const j of l) j.urgent = true;
  let t;
  return Promise.race([
    Promise.all(l.map((j) => j.p)),
    new Promise((r) => {
      t = setTimeout(r, ms);
    }),
  ]).then(() => clearTimeout(t));
}
export function stop() {
  if (REC) return;
  kill();
  jobs.clear();
}
export const active = () => on || !!REC;
export const verify = (kind, k, args) => {
  const j = add(kind, k, args, { check: 1 });
  return j.p.then(() => ({ h: j.h, ms: j.ms }));
};
