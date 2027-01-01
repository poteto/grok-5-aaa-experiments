import { gunzip, unpackCodes, entries, rebuilder, binder, create, compileOrder } from './pipes.js';

let dev = null,
  queue = [],
  bq = [],
  flying = 0,
  binding = 0,
  width = 6,
  binds = 1,
  held = true,
  halted = false,
  over = false,
  t0 = 0,
  nC = 0,
  nB = 0,
  bind;
const byI = [];
let paused = false,
  told = false;

const still = () => {
  if (paused && !told && !flying && !binding) {
    told = true;
    post({ still: 1 });
  }
};
const post = (m) => self.postMessage(m);
const end = () => {
  over = true;
  try {
    bind?.dispose();
    dev?.destroy();
  } catch {}
  self.close();
};
const check = () => {
  if (!over && dev && !flying && !binding && !bq.length && (!queue.length || halted)) {
    post({ done: { ms: Math.round(performance.now() - t0), compiled: nC, bound: nB } });
  }
};

function pumpBind() {
  while (!over && !paused && binding < binds && bq.length) {
    const e = bq.shift();
    binding++;
    try {
      bind(e.pipe, e.d);
    } catch {}
    dev.queue
      .onSubmittedWorkDone()
      .catch(() => {})
      .then(() => {
        binding--;
        nB++;
        e.pipe = null;
        post({ b: e.i });
        pumpBind();
        still();
        check();
      });
  }
}
function pump() {
  while (!over && !halted && !paused && flying < width && queue.length) {
    if (held) break;
    const e = queue.shift();
    flying++;
    let p;
    try {
      p = create(dev, e.make());
    } catch (x) {
      p = Promise.reject(x);
    }
    p.then(
      (pipe) => {
        nC++;
        post({ c: e.i });
        if (!e.d.compute && !e.q.nb && !e.gone) {
          e.pipe = pipe;
          bq.push(e);
          bq.sort((a, b) => (a.q.r ?? a.i) - (b.q.r ?? b.i));
          pumpBind();
        }
      },
      () => post({ f: e.i }),
    ).finally(() => {
      flying--;
      pump();
      still();
      check();
    });
  }
}

async function start(m) {
  t0 = performance.now();
  width = Math.min(m.width || 3, 3);
  binds = m.binds;
  if (!m.hold) held = false;
  const r = await fetch(m.file);
  if (!r.ok) throw new Error('recording ' + r.status);
  const M = JSON.parse(new TextDecoder().decode(await gunzip(await r.arrayBuffer())));
  if (M.v !== 1 || !M.dev) throw new Error('no device description');
  const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!a) throw new Error('no adapter');
  const requiredLimits = {};
  for (const k in M.dev.requiredLimits || {})
    if (a.limits[k] !== undefined) requiredLimits[k] = Math.min(M.dev.requiredLimits[k], a.limits[k]);
  dev = await a.requestDevice({
    requiredFeatures: (M.dev.requiredFeatures || []).filter((f) => a.features.has(f)),
    requiredLimits,
  });
  dev.addEventListener('uncapturederror', (e) => e.preventDefault());
  dev.lost.then(() => {
    if (!over) {
      post({ err: 'device lost' });
      end();
    }
  });
  if (over) {
    dev.destroy();
    return;
  }
  bind = binder(dev);
  const B = rebuilder(dev, unpackCodes(M));
  const setup = [],
    rest = [];
  for (const e of compileOrder(entries(M, m.trim))) {
    if (e.q.s && (e.d.compute || e.q.nb)) continue;
    e.make = () => B({ d: e.alt || e.d, label: e.q.l });
    byI[e.i] = e;
    (e.q.s ? setup : rest).push(e);
  }
  queue = [...rest.slice(0, 8), ...setup, ...rest.slice(8)];
  post({ up: 1 });
  pump();
  check();
}

self.onmessage = ({ data: m }) => {
  if (m.file)
    start(m).catch((e) => {
      post({ err: String(e?.message || e) });
      end();
    });
  else if (m.go) {
    held = false;
    if (m.width) width = Math.min(m.width, 3);
    if (dev) pump();
  } else if (m.now !== undefined) {
    const e = byI[m.now],
      i = e ? queue.indexOf(e) : -1;
    if (i >= 0) {
      queue.splice(i, 1);
      if (!e.d.compute && !e.q.nb) queue.unshift(e);
    }
  } else if (m.drop) {
    const D = new Set(m.drop);
    for (const i of D) if (byI[i]) byI[i].gone = true;
    queue = queue.filter((e) => !D.has(e.i));
    check();
  } else if (m.halt) {
    halted = true;
    queue = [];
    check();
  } else if (m.pause) {
    paused = true;
    told = false;
    still();
  } else if (m.resume) {
    paused = false;
    pump();
    pumpBind();
  } else if (m.stop) end();
};
