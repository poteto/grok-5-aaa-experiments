import { fetchAsset } from '../../engine/util.js';
const EXTRA = ['n', 'w', 'h'];
export function pack(v, move, seen = new Map()) {
  if (v === null || typeof v !== 'object') return v;
  if (seen.has(v)) return seen.get(v);
  if (ArrayBuffer.isView(v)) {
    const x = {};
    let any = false;
    for (const k of EXTRA)
      if (Object.prototype.hasOwnProperty.call(v, k)) {
        x[k] = v[k];
        any = true;
      }
    if (move && v.buffer instanceof ArrayBuffer) move.add(v.buffer);
    const o = any ? { __cw: 'view', v, x } : v;
    seen.set(v, o);
    return o;
  }
  if (v instanceof ArrayBuffer) {
    if (move) move.add(v);
    return v;
  }
  if (Array.isArray(v)) {
    const o = new Array(v.length);
    seen.set(v, o);
    for (let i = 0; i < v.length; i++) o[i] = pack(v[i], move, seen);
    return o;
  }
  if (v instanceof Map) {
    const o = new Map();
    seen.set(v, o);
    for (const [k, e] of v) o.set(k, pack(e, move, seen));
    return o;
  }
  const p = Object.getPrototypeOf(v);
  if (p !== Object.prototype && p !== null) return v;
  const o = {};
  seen.set(v, o);
  for (const k of Object.keys(v)) o[k] = pack(v[k], move, seen);
  return o;
}
export function unpack(v, seen = new Map()) {
  if (v === null || typeof v !== 'object' || ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return v;
  if (seen.has(v)) return seen.get(v);
  if (v.__cw === 'view') {
    Object.assign(v.v, v.x);
    seen.set(v, v.v);
    return v.v;
  }
  seen.set(v, v);
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) v[i] = unpack(v[i], seen);
    return v;
  }
  if (v instanceof Map) {
    for (const [k, e] of v) v.set(k, unpack(e, seen));
    return v;
  }
  if (Object.getPrototypeOf(v) === Object.prototype) for (const k of Object.keys(v)) v[k] = unpack(v[k], seen);
  return v;
}

const inWorker = typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope;
const usable = !inWorker && typeof Worker !== 'undefined' && typeof document !== 'undefined';
const MAX = usable ? Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2)) : 0;

const slots = [null, null, null, null];
const waiting = [],
  pinQueue = [];
const memo = new Map();
let broken = !usable,
  closed = false,
  active = false,
  nextId = 1,
  era = 0,
  reaper = 0;
let stateReady = null,
  stateEra = -1,
  coming = 0,
  held = 0;

function killSlot(idx) {
  const w = slots[idx];
  if (!w) return;
  slots[idx] = null;
  w.onmessage = w.onerror = null;
  w.terminate();
  const j = w.job;
  w.job = null;
  if (j) j.done({ err: 'ended' });
}

function spawn(idx) {
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  w.idx = idx;
  w.job = null;
  slots[idx] = w;
  w.onmessage = ({ data }) => {
    const j = w.job;
    w.job = null;
    dispatch(idx);
    j?.done(data);
  };
  w.onerror = (e) => {
    e.preventDefault?.();
    broken = true;
    killSlot(idx);
    failAll();
  };
  return w;
}

function failAll() {
  for (let i = 0; i < slots.length; i++) killSlot(i);
  for (const q of pinQueue.splice(0)) q.done({ err: 'worker' });
  for (const q of waiting.splice(0)) q.done({ err: 'worker' });
}

function dispatch(idx) {
  const w = slots[idx];
  if (!w || w.job) return;
  if (idx === 3) return;
  if (idx === 0 && pinQueue.length) {
    const j = pinQueue.shift();
    w.job = j;
    w.postMessage(j.msg, j.xfer);
    return;
  }
  if (waiting.length && coming && waiting[0].prio > 0 && held < 1) {
    held = 1;
    setTimeout(() => {
      held = 2;
      for (let i = 0; i < MAX; i++) dispatch(i);
    }, 60);
  }
  if (waiting.length && !(coming && held === 1 && waiting[0].prio > 0)) {
    const j = waiting.shift();
    w.job = j;
    w.postMessage(j.msg, j.xfer);
    return;
  }
  if (!active) {
    clearTimeout(reaper);
    reaper = setTimeout(() => {
      if (!active) endWorld();
    }, 15000);
  }
}

function insertByPrio(q, j) {
  let i = q.length;
  while (i > 0 && q[i - 1].prio > j.prio) i--;
  q.splice(i, 0, j);
}

function pickFree(pin, own) {
  if (own && !slots[3]?.job) return slots[3] || spawn(3);
  if (pin) return slots[0] ? (slots[0].job ? null : slots[0]) : spawn(0);
  for (let i = 1; i < MAX; i++) if (slots[i] && !slots[i].job) return slots[i];
  for (let i = 1; i < MAX; i++) if (!slots[i]) return spawn(i);
  if (slots[0] && !slots[0].job && !pinQueue.length) return slots[0];
  if (!slots[0]) return spawn(0);
  return null;
}

function enqueue(fn, args, o = {}) {
  if (broken || closed || !MAX || typeof args[0] !== 'string' || !/\.bin(\.gz)?$/.test(args[0]))
    return enqueueNow(fn, args, o);
  const e = era;
  if (fn === 'prepRockUrl' || fn === 'worldMain') o = { ...o, prio: -1 };
  const top = (o.prio ?? 1) <= 0;
  if (top) coming++;
  const land = (b) => {
    if (top) coming--;
    const r = e === era ? enqueueNow(fn, args, o, b) : { err: 'stale' };
    if (top && !coming) for (let i = 0; i < MAX; i++) dispatch(i);
    return r;
  };
  return fetchAsset(args[0]).then(land, () => land(undefined));
}
function enqueueNow(fn, args, { prio = 1, transfer = null, pin = false } = {}, raw) {
  return new Promise((done) => {
    if (broken || closed || !MAX) return done({ err: 'worker' });
    const msg = { id: nextId++, fn, args: pack(args, null), raw };
    if (raw) transfer = [raw];
    const xfer = transfer ? [...new Set(transfer.filter((b) => b instanceof ArrayBuffer))] : [];
    const j = { prio, pin, msg, xfer, done };
    try {
      const w = !pin && coming && j.prio > 0 && held < 2 ? null : pickFree(pin, fn === 'physGroundRims');
      if (!w && coming && held === 0) {
        held = 1;
        setTimeout(() => {
          held = 2;
          for (let i = 0; i < MAX; i++) dispatch(i);
        }, 60);
      }
      if (!w && !pin && coming) for (let i = 0; i < MAX; i++) if (!slots[i]) spawn(i);
      if (w) {
        w.job = j;
        w.postMessage(j.msg, j.xfer);
      } else insertByPrio(pin ? pinQueue : waiting, j);
    } catch {
      broken = true;
      done({ err: 'worker' });
    }
  });
}

export function beginWorld() {
  active = true;
  closed = false;
  era++;
  clearTimeout(reaper);
  held = 0;
  memo.clear();
  stateReady = null;
  stateEra = -1;
}

export function endWorld() {
  active = false;
  closed = true;
  era++;
  clearTimeout(reaper);
  memo.clear();
  stateReady = null;
  stateEra = -1;
  failAll();
}

export function worldJob(fn, args, { prio = 1, transfer = null, pin = false, local } = {}) {
  return enqueue(fn, args, { prio, transfer, pin }).then((r) => {
    if (r && r.err === undefined) return unpack(r.out);
    if (r?.err && r.err !== 'worker' && r.err !== 'ended' && r.err !== 'stale') console.warn('[cw-worker]', fn, r.err);
    return local ? local(...args) : Promise.reject(new Error(r?.err || 'worker'));
  });
}

export function worldSoon(key, fn, args, { prio = 2, pin = false, local, defer = false } = {}) {
  if (memo.has(key) || broken || closed || !MAX) return;
  const e = era;
  const run = () =>
    e === era && !closed && !broken ? enqueue(fn, args, { prio, pin }) : Promise.resolve({ err: 'stale' });
  const p = defer ? new Promise((r) => setTimeout(r, 0)).then(run) : run();
  p.catch(() => {});
  memo.set(key, { p, local: () => local(...args) });
}

export async function worldTake(key, local) {
  const m = memo.get(key);
  if (!m) return local();
  memo.delete(key);
  try {
    const r = await m.p;
    return r && r.err === undefined ? unpack(r.out) : await m.local();
  } catch {
    return local();
  }
}

export function setWorldState(payload, transfer = null) {
  if (broken || closed || !MAX) {
    stateReady = null;
    return Promise.resolve(false);
  }
  const e = era;
  stateEra = e;
  stateReady = enqueue('setWorldState', [payload], { prio: 0, transfer, pin: true })
    .then((r) => e === era && r && r.err === undefined)
    .catch(() => false);
  return stateReady;
}

export async function worldStateJob(fn, args, { prio = 1, transfer = null, local } = {}) {
  if (broken || closed || !MAX || !stateReady || stateEra !== era) return local();
  const ok = await stateReady;
  if (!ok || broken || closed || stateEra !== era) return local();
  const r = await enqueue(fn, args, { prio, transfer, pin: true });
  return r && r.err === undefined ? unpack(r.out) : local();
}
