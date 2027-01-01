export const canWork = () =>
  typeof Worker === 'function' && typeof document !== 'undefined' && /^https?:/.test(import.meta.url);
const LIVE = new Set();

export function track(stop) {
  LIVE.add(stop);
  return () => {
    LIVE.delete(stop);
    stop();
  };
}
export function job(file, msg, transfer = []) {
  return new Promise((res) => {
    let w = null;
    const end = (v) => {
      LIVE.delete(end);
      if (w) {
        w.terminate();
        w = null;
      }
      res(v ?? null);
    };
    LIVE.add(end);
    try {
      w = new Worker(new URL(file, import.meta.url), { type: 'module' });
      w.onmessage = (e) => end(e.data);
      w.onerror = (e) => {
        e.preventDefault?.();
        end(null);
      };
      w.onmessageerror = () => end(null);
      w.postMessage(msg, transfer);
    } catch {
      end(null);
    }
  });
}

export function buffers(o, out = new Set(), top = true) {
  if (o && typeof o === 'object') {
    if (ArrayBuffer.isView(o)) {
      if (o.buffer instanceof ArrayBuffer) out.add(o.buffer);
    } else if (o instanceof ArrayBuffer) out.add(o);
    else if (o instanceof Map) {
      for (const v of o.values()) buffers(v, out, false);
    } else for (const k in o) buffers(o[k], out, false);
  }
  return top ? [...out] : out;
}

let held = false,
  idle = 0,
  helping = false,
  left = () => 1e9;
const waiting = [];

export function holdBack(until, rest) {
  held = true;
  idle = 0;
  helping = false;
  if (rest) left = rest;
  Promise.resolve(until).then(release, release);
}

export function afterGens(here = 0) {
  if (!held) return Promise.resolve(false);
  if (idle > 0) {
    idle--;
    return Promise.resolve(false);
  }
  return new Promise((r) => {
    waiting.push({ r, here });
    if (helping) help();
  });
}

export function helpWith(fn, ms = 20) {
  if (!held) return;
  waiting.unshift({ r: () => {}, here: ms, fn });
  if (helping) help();
}
export function genIdle() {
  if (!held) return;
  const i = waiting.findIndex((w) => !w.fn);
  if (i >= 0) waiting.splice(i, 1)[0].r(false);
  else idle++;
}
export function release() {
  held = false;
  idle = 0;
  for (const w of waiting.splice(0)) w.r(false);
}

export function later(file, msg, inline, ms = 200, transfer) {
  return afterGens(inline ? ms : 0)
    .then((here) => (here ? inlineJob(inline, msg) : job(file, msg, transfer)))
    .catch(() => null);
}

let busy = false;
const yieldNow = () =>
  new Promise((r) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      r();
    };
    c.port2.postMessage(0);
  });
export function helpGens() {
  helping = true;
  help();
}
async function help() {
  if (busy) return;
  busy = true;
  await yieldNow();
  while (held) {
    const ms = left() * 0.8,
      i = waiting.findIndex((w) => w.here && w.here <= ms);
    if (i < 0) break;
    const w = waiting.splice(i, 1)[0];
    if (w.fn) {
      try {
        w.fn();
      } catch {}
      await yieldNow();
      continue;
    }
    const done = new Promise((r) => {
      finished = r;
    });
    w.r(true);
    await done;
    await yieldNow();
  }
  busy = false;
}
let finished = null;
export async function inlineJob(inline, msg) {
  try {
    return await inline(msg);
  } finally {
    finished?.();
    finished = null;
  }
}

export function stopJobs() {
  for (const end of [...LIVE]) end(null);
}
