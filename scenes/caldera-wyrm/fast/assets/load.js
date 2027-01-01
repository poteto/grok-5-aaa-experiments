const inWorker =
  (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) ||
  typeof document === 'undefined' ||
  !!globalThis.__cwWorker;
const usable = typeof Worker !== 'undefined';
const LIMIT = !usable ? 0 : inWorker ? 3 : Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
const all = new Set(),
  idle = [],
  queue = [];
let broken = !usable,
  next = 0,
  reaper = 0,
  codec = null;

const lib = () => (codec ||= import('./codec.js'));
const here = async (b, chunk) => {
  const k = await lib();
  return chunk ? (await k.decodeChunk(new Uint8Array(b))).buffer : k.decode(b);
};
function stop(w) {
  all.delete(w);
  w.onmessage = w.onerror = null;
  w.terminate();
}
function stopIdle() {
  for (const w of idle.splice(0)) stop(w);
}
function reap() {
  clearTimeout(reaper);
  reaper = setTimeout(stopIdle, 1000);
}
function give(w, j) {
  w.job = j;
  try {
    w.postMessage({ id: j.id, b: j.b, chunk: j.chunk });
  } catch {
    fail(w);
  }
}
function pump() {
  while (queue.length) {
    if (broken) {
      const j = queue.shift();
      j.done(here(j.b, j.chunk));
      continue;
    }
    let w = idle.pop();
    if (!w) {
      if (all.size >= LIMIT) return;
      try {
        w = spawn();
      } catch {
        broken = true;
        continue;
      }
    }
    give(w, queue.shift());
  }
  if (idle.length) reap();
}
function fail(w) {
  broken = true;
  stop(w);
  const i = idle.indexOf(w);
  if (i >= 0) idle.splice(i, 1);
  const j = w.job;
  w.job = null;
  if (j) j.done(here(j.b, j.chunk));
  stopIdle();
  pump();
}
function spawn() {
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  all.add(w);
  w.onmessage = ({ data }) => {
    if (data.warm) return;
    const j = w.job;
    w.job = null;
    if (broken) stop(w);
    else idle.push(w);
    if (j) j.done(data.err !== undefined ? here(j.b, j.chunk) : data.out);
    pump();
  };
  w.onerror = (e) => {
    e.preventDefault?.();
    fail(w);
  };
  w.onmessageerror = () => fail(w);
  return w;
}
const job = (b, chunk, prio) =>
  new Promise((done) => {
    clearTimeout(reaper);
    let i = queue.length;
    while (i > 0 && queue[i - 1].prio > prio) i--;
    queue.splice(i, 0, { id: next++, b, chunk, prio, done });
    pump();
  });
export async function unpack(b, url) {
  const name = String(url || '');
  if (broken || (inWorker && !/crag/.test(name))) return here(b, false);
  if (!inWorker && /relief|loose/.test(name)) await new Promise((r) => setTimeout(r, 60));
  const k = await lib(),
    ch = await k.chunksOf(b);
  const prio = /world-main|world-core|world-near|world-rocks/.test(name)
    ? 0
    : /crag/.test(name)
      ? 0.5
      : /relief/.test(name)
        ? 1
        : 2;
  if (!ch) return job(b, false, prio);
  const out = new Uint8Array(ch.total);
  if (inWorker) {
    const run = (c, p) => p.then((r) => k.place(out, c.w, new Uint8Array(r)));
    const helped = ch.list.slice(1, 1 + LIMIT).map((c) => run(c, job(b.slice(c.o, c.o + c.n), true, prio)));
    for (const c of [ch.list[0], ...ch.list.slice(1 + LIMIT)])
      k.place(out, c.w, await k.decodeChunk(new Uint8Array(b, c.o, c.n)));
    await Promise.all(helped);
    if (!queue.length) {
      clearTimeout(reaper);
      stopIdle();
    }
    return out.buffer;
  }
  await Promise.all(
    ch.list.map(async (c) => k.place(out, c.w, new Uint8Array(await job(b.slice(c.o, c.o + c.n), true, prio)))),
  );
  return out.buffer;
}

export function endDiet() {
  clearTimeout(reaper);
  for (const w of idle.splice(0)) stop(w);
  if (all.size) reap();
}

export function warmDiet() {
  if (broken || inWorker) return;
  lib().catch(() => {});
  try {
    while (all.size < LIMIT) {
      const w = spawn();
      w.postMessage({ id: 0, warm: 1 });
      idle.push(w);
    }
  } catch {}
  setTimeout(() => {
    if (idle.length && !queue.length) reap();
  }, 15000);
}
