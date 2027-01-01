// Deformer bake prepared off the critical path.
// The facts the bake derives from all frames (welded points, ranges, bounds, visibility) come from a recording.
// The frames themselves are computed by workers from the start of load, or on the main thread while it waits for
// the GPU, and every frame is in place before mount resolves. Each frame is checked against a recorded checksum.
const G = globalThis;
import { hashWords, hashArray, quantize, decodeFrames } from './codec.js';
import { decodeBasis, applyFix } from './basis.js';
import * as Su from './setup.js';
import { expander } from './expand.js';

export const M = {
  rec: null,
  data: null,
  stats: {},
  crews: {},
  jobs: new Map(),
  workers: [],
  queue: [],
  pumping: false,
  open: 0,
  waiters: [],
};

/** Called by works/crew/index.js while recording. */
export function crewCtx(ctx, cfg) {
  if (!M.rec) return;
  const c = {};
  for (const k of ['shot', 'duration', 'start', 'sun', 'earth', 'cam', 'camKeys'])
    try {
      if (ctx[k] !== undefined)
        c[k] = JSON.parse(JSON.stringify(ctx[k], (n, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v)));
    } catch {}
  M.crews[ctx.shot] = {
    ctx: c,
    matrix: ctx.frame?.matrix ? Array.from(ctx.frame.matrix) : null,
    cfg: G.__cfg && Object.keys(G.__cfg).length ? JSON.parse(JSON.stringify(G.__cfg)) : null,
    as: ctx.shot,
  };
}

const keyOf = (R, spans, fps) =>
  `${R.X.d.id}|${R.G.n}|${hashArray(R.G.rest)}|${fps}|${spans.map((s) => s.si + ':' + s.k).join(',')}`;

function srcOf(have, spans) {
  const src = new Int32Array(have.length);
  const g = have.indexOf(1);
  for (const sp of spans) {
    let last = -1;
    for (let j = 0; j < sp.k; j++)
      if (have[sp.f0 + j]) {
        last = sp.f0 + j;
        break;
      }
    for (let j = 0; j < sp.k; j++) {
      const f = sp.f0 + j;
      if (sp.empty) {
        src[f] = g;
        continue;
      }
      if (have[f]) last = f;
      src[f] = last;
    }
  }
  return src;
}

// ------------------------------------------------------------------ recording
export function recordBake(R, spans, fps, frameAt, ms) {
  const C = R.cache,
    g = R.G,
    n = g.n,
    frames = C.have.length,
    w = C.np * 2;
  const reps = new Int32Array(C.np).fill(-1);
  for (let i = 0; i < n; i++) if (reps[C.pt[i]] < 0) reps[C.pt[i]] = i;
  const times = new Float64Array(frames),
    sums = new Uint32Array(C.frames);
  for (const sp of spans) for (let j = 0; j < sp.k; j++) times[sp.f0 + j] = frameAt(sp.si, j / sp.rate).local ?? 0;
  for (let f = 0; f < C.frames; f++) sums[f] = hashWords(C.out, f * w, w);
  const rest = new Float32Array(C.np * 3);
  for (let c = 0; c < C.np; c++) rest.set(g.rest.subarray(reps[c] * 3, reps[c] * 3 + 3), c * 3);
  const key = keyOf(R, spans, fps);
  const e = {
    key,
    id: String(R.X.d.id),
    ms,
    n,
    np: C.np,
    pt: C.pt,
    reps,
    rest,
    mid: C.mid,
    sc: C.sc,
    spans: spans.map((s) => ({ ...s })),
    t0: Math.min(...spans.map((s) => frameAt(s.si, 0).t)),
    t1: Math.max(...spans.map((s) => frameAt(s.si, 0).t + (s.k - 1) / s.rate)),
    have: C.have,
    seen: C.seen,
    boxes: C.boxes,
    mats: C.mats,
    still: C.still,
    smooth: C.smooth,
    fps: C.fps,
    frames: C.frames,
    err: C.err,
    given: R.given,
    bytes: C.out.byteLength,
    times,
    sums,
    held: C.held
      ? Array.from({ length: frames }, (_, f) =>
          C.held[f] ? { ok: C.held[f].ok, x: C.held[f].x ? Array.from(C.held[f].x) : null } : null,
        )
      : null,
  };
  const it = R.X.d.chItem;
  if (it?.bufs && spans.length === 1 && e.held && e.held.every((h) => h && h.ok && !h.x))
    e.free = it.id + '|' + it.bufs[0].P.length;
  if (it && it.src && !g.direct && !R.X.drive && spans.length === 1) {
    const map = (g.given ?? n) !== it.src.length ? it.alt : it.src;
    const shot = Object.keys(M.crews).find((s) => it.id.startsWith(`crew-${s}:`));
    if (map && shot) {
      const given = g.given ?? n;
      e.crew = {
        shot,
        item: it.id,
        len: it.bufs[0].P.length,
        src: Int32Array.from(reps, (i) => map[i < given ? i : g.more[i - given]] * 3),
      };
      M.crews[shot].as = R.X.d.adopted || shot;
    }
  }
  R.jf = e;
  M.rec.defs.push(e);
  if (M.rec.keep) M.rec.keep(e, C.out);
}

// ------------------------------------------------------------------ decoding stored frames
const expand = (e) =>
  e.basis
    ? applyFix(e.basis, e.np, e.frames, decodeBasis(e.basis, e.np, e.frames))
    : decodeFrames(e.packed, e.np, new Uint32Array(e.frames * e.np * 2));
function decoded(j, out) {
  if (j.fin) return;
  j.out = out;
  j.fin = true;
  j.e.packed = j.e.basis = null;
  if (j.gpu) {
    j.gpu.q.writeBuffer(j.gpu.b, 0, out);
    j.out = null;
  } else if (M.dev) upload(j);
}
// Stored frames go to the GPU one deformer at a time as soon as the device exists.
function upload(j) {
  if (j.pre || !j.out || j.gpu || M.noearly) return;
  try {
    const b = M.dev.createBuffer({
      label: 'chars deformer cache',
      size: Math.max(256, Math.ceil(j.out.byteLength / 16) * 16),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    M.dev.queue.writeBuffer(b, 0, j.out);
    j.pre = b;
    j.out = null;
    M.stats.early = (M.stats.early || 0) + 1;
  } catch {}
}
export function early(device) {
  if (!M.data || M.dev || !device?.createBuffer) return;
  M.dev = device;
  const G2 = [...M.jobs.values()].filter((j) => j.ongpu && !j.fin);
  if (G2.length) {
    const t = performance.now();
    expander(device)
      .then((X) => {
        for (const j of G2) {
          if (j.fin || !M.data) continue;
          try {
            if (j.gpu) X.run(j.e.basis, j.e.np, j.e.frames, j.gpu.b);
            else j.pre = X.run(j.e.basis, j.e.np, j.e.frames);
            j.fin = true;
            {
              const __s = j.e.basis;
              if (
                ![...M.jobs.values()].some(
                  (k) =>
                    k !== j &&
                    k.e.basis &&
                    (k.e.basis.rows === __s.rows || k.e.basis.w === __s.w || (__s.res && k.e.basis.res === __s.res)),
                )
              )
                globalThis.__mf?.(__s.rows, __s.w, __s.res);
            }
            j.e.basis = null;
            M.stats.onGpu = (M.stats.onGpu || 0) + 1;
          } catch {
            decodeNow(j);
          }
        }
        X.done();
        M.stats.gpuMs = Math.round(performance.now() - t);
        settle();
      })
      .catch((e) => {
        M.stats.gpuErr = String(e?.message || e);
        for (const j of G2) if (!j.fin) decodeNow(j);
        settle();
      });
  }
  if (M.opt?.noearly) {
    M.noearly = true;
    return;
  }
  const todo = [...M.jobs.values()].filter((j) => j.stored && j.fin && j.out);
  const step = () => {
    if (!M.data) return;
    const j = todo.shift();
    if (!j) return;
    upload(j);
    setTimeout(step, 0);
  };
  setTimeout(step, 0);
}
/** The buffer for a restored deformer. */
export function bufferFor(j, q, make, owned) {
  if (j.pre) {
    const b = j.pre;
    j.pre = null;
    j.gpu = { q, b };
    owned.push(b);
    return b;
  }
  return attach(j, q, make());
}
function decodeNow(j) {
  const t = performance.now();
  decoded(j, expand(j.e));
  M.stats.decodeMainMs += performance.now() - t;
}
function decodeAll(opt) {
  for (const j of M.jobs.values()) if (j.stored && j.e.basis && !opt.nogpu && j.e.frames < 65536) j.ongpu = true;
  const todo = [...M.jobs.values()].filter((j) => j.stored && !j.ongpu).sort((a, b) => b.e.bytes - a.e.bytes);
  if (!todo.length) return;
  const n = 0; // no helper workers: they would compete with the exterior
  M.dec = [];
  const fallback = () => {
    for (const j of M.jobs.values()) if (j.stored && !j.fin && !j.ongpu) decodeNow(j);
    settle();
  };
  if (!n) return fallback();
  let alive = 0;
  for (let i = 0; i < n; i++) {
    let w;
    try {
      w = new Worker(new URL('./motiond.js', import.meta.url), { type: 'module' });
    } catch {
      break;
    }
    const W = { w, cur: null, left: true };
    M.dec.push(W);
    alive++;
    const end = () => {
      if (!W.left) return;
      W.left = false;
      w.terminate();
      alive--;
      if (W.cur && !W.cur.fin) decodeNow(W.cur);
      if (!alive) {
        M.stats.decodeMs = Math.round(performance.now() - M.t0);
        fallback();
      }
      settle();
    };
    W.end = end;
    const next = () => {
      const j = todo.shift();
      W.cur = j || null;
      if (!j) return end();
      w.postMessage({
        key: j.e.key,
        np: j.e.np,
        frames: j.e.frames,
        basis: j.e.basis || null,
        packed: j.e.packed || null,
      });
    };
    w.onerror = (ev) => {
      ev.preventDefault?.();
      M.stats.decodeErr = String(ev.message || 'worker');
      end();
    };
    w.onmessage = ({ data: m }) => {
      const j = M.jobs.get(m.key);
      if (j && !j.fin) {
        if (m.out) decoded(j, m.out);
        else decodeNow(j);
      }
      settle();
      next();
    };
    next();
  }
  if (!alive) fallback();
}

// ------------------------------------------------------------------ playback
function spawn(jobs) {
  let w;
  try {
    w = new Worker(new URL('./motionw.js', import.meta.url), { type: 'module' });
  } catch {
    return false;
  }
  const defs = jobs.flatMap((J) => J.defs);
  const W = { w, left: true };
  M.workers.push(W);
  const end = () => {
    if (!W.left) return;
    W.left = false;
    w.terminate();
    for (const d of defs) {
      const j = M.jobs.get(d.key);
      if (j && --j.workers === 0) orphan(j);
    }
    settle();
  };
  W.end = end;
  w.onerror = (ev) => {
    ev.preventDefault?.();
    M.stats.workerErr = String(ev.message || 'worker');
    for (const d of defs) flag('worker', d.key);
    end();
  };
  w.onmessage = ({ data: m }) => {
    if (m.ready) {
      M.stats.workerReadyMs ??= Math.round(performance.now() - M.t0);
      return;
    }
    if (m.error) {
      M.stats.workerErr = m.error;
      for (const k of m.keys) {
        flag('worker', k);
        const j = M.jobs.get(k);
        j.bad = true;
        if (j.R && !j.queued && !j.fin) enqueue(j);
      }
      return;
    }
    if (m.done) {
      M.stats.workerDoneMs = Math.round(performance.now() - M.t0);
      end();
      return;
    }
    if (m.bad) {
      const j = M.jobs.get(m.bad);
      j.bad = true;
      flag('worker', m.bad);
      if (j.R && !j.queued && !j.fin) enqueue(j);
      return;
    }
    for (const o of m.out) {
      const j = M.jobs.get(o.key),
        wd = j.e.np * 2;
      for (let i = 0; i < m.frames.length; i++) {
        const f = m.frames[i];
        if (f >= j.e.frames || j.done[f] || !j.e.have[f]) continue;
        if (o.ok[i] === 1) {
          put(j, f, o.buf, i * wd);
          M.stats.fromWorkers++;
        } else {
          M.stats.workerMiss++;
          j.bad = true;
          flag('worker', o.key);
        }
      }
      if (j.bad && j.R && !j.queued && !j.fin) enqueue(j);
    }
    settle();
  };
  for (const d of defs) M.jobs.get(d.key).workers++;
  w.postMessage(
    jobs.map((J) => ({
      crew: J.crew,
      only: J.only,
      frames: J.frames,
      defs: J.defs.map((d) => ({
        key: d.key,
        item: d.crew.item,
        len: d.crew.len,
        src: d.crew.src,
        rest: d.rest,
        mid: d.mid,
        sc: d.sc,
        np: d.np,
        frames: d.frames,
        have: d.have,
        times: d.times,
        sums: d.sums,
      })),
    })),
  );
  return true;
}

export function start(data, stats, opt = {}) {
  M.opt = opt;
  M.verify = !!opt.verify;
  if (M.verify) G.__fastMotion.bad = { worker: [], main: [] };
  M.data = data;
  M.stats = stats;
  M.t0 = performance.now();
  Object.assign(stats, {
    defs: 0,
    missed: 0,
    decodeMainMs: 0,
    decodeMs: 0,
    fromWorkers: 0,
    fromMain: 0,
    stored: 0,
    workerMiss: 0,
    mainMiss: 0,
    mainMs: 0,
    waitMs: 0,
    workers: 0,
  });
  M.byKey = new Map(data.defs.map((d) => [d.key, d]));
  for (const e of data.defs) {
    if (!e.pt) {
      e.pt = new Int32Array(e.n);
      for (let i = 0; i < e.n; i++) e.pt[i] = i;
    }
    if (!e.reps) {
      e.reps = new Int32Array(e.np).fill(-1);
      for (let i = 0; i < e.pt.length; i++) if (e.reps[e.pt[i]] < 0) e.reps[e.pt[i]] = i;
    }
    if (e.heldOk) e.held = Array.from(e.heldOk, (v) => (v === 2 ? null : { ok: !!v, x: null }));
    const j = {
      e,
      out: null,
      done: new Uint8Array(e.frames),
      left: 0,
      workers: 0,
      R: null,
      src: srcOf(e.have, e.spans),
      inv: e.sc.map((v) => 32767 / v),
      gsrc: Int32Array.from(e.reps, (i) => i * 3),
    };
    if (e.packed || e.basis) {
      j.stored = true;
    } else {
      for (let f = 0; f < e.frames; f++) if (e.still || j.src[f] === f) j.left++;
      if (!e.idle) j.out = new Uint32Array(e.frames * e.np * 2);
    }
    M.jobs.set(e.key, j);
  }
  M.emit = data.emit || null;
  decodeAll(opt);
  return;
  const cores = navigator.hardwareConcurrency || 4,
    most = Math.max(1, Math.min(opt.workers || data.workers || 2, cores - 2));
  const groups = Object.entries(data.crews)
    .map(([s, c]) => ({ c, defs: data.defs.filter((d) => d.crew?.shot === s && !d.still && !d.packed && !d.idle) }))
    .filter((g) => g.defs.length);
  if (!groups.length) return;
  // every worker takes a slice of each shot, so the shared setup is paid once per worker
  const go = () => {
    for (let i = 0; i < most; i++) {
      const jobs = groups
        .map((g) => {
          const nf = Math.max(...g.defs.map((d) => d.frames)),
            a = Math.floor((nf * i) / most),
            b = Math.floor((nf * (i + 1)) / most),
            fr = [];
          for (let f = a; f < b; f++) fr.push(f);
          const bodies = g.defs.every((d) => /:[ab]-body\d+$/.test(d.crew.item));
          return { crew: g.c, defs: g.defs, frames: fr, only: bodies ? 'body' : null };
        })
        .filter((J) => J.frames.length);
      if (jobs.length && spawn(jobs)) stats.workers++;
    }
  };
  if (opt.delay) setTimeout(go, opt.delay);
  else go();
}

function flag(k, key) {
  if (M.verify && !G.__fastMotion.bad[k].includes(key)) G.__fastMotion.bad[k].push(key);
}
function put(j, f, buf, o) {
  const w = j.e.np * 2;
  if (buf !== j.out) j.out.set(buf.subarray(o, o + w), f * w);
  j.done[f] = 1;
  j.left--;
  if (j.gpu) j.gpu.q.writeBuffer(j.gpu.b, f * w * 4, j.out, f * w, w);
  if (j.left === 0) {
    for (let k = 0; k < j.e.frames; k++)
      if (j.src[k] !== k) {
        const s = j.src[k];
        j.out.copyWithin(k * w, s * w, s * w + w);
        j.done[k] = 1;
        if (j.gpu) j.gpu.q.writeBuffer(j.gpu.b, k * w * 4, j.out, k * w, w);
      }
    j.fin = true;
    if (j.gpu) {
      j.out = null;
    }
    if (j.workers) for (const W of M.workers) if (W.left) W.w.postMessage({ stop: j.e.key });
  }
}

function fillMain(j, f) {
  const __memInE = j.e;
  if (!j.out && !j.done[f] && __memInE.idle) j.out = new Uint32Array(__memInE.frames * __memInE.np * 2);
  if (j.done[f]) return;
  const { R, e, ctx } = j,
    g = e.still ? j.src[0] : f,
    sp = e.spans.find((s) => g >= s.f0 && g < s.f0 + s.k),
    w = e.np * 2;
  const t = performance.now();
  G.__jfNoNormals = true;
  let s = null;
  try {
    const st = ctx.W.evaluate(ctx.frameAt(sp.si, (g - sp.f0) / sp.rate));
    s = ctx.W.soft.sample(R.X, st, R.G, 2);
  } catch {}
  G.__jfNoNormals = false;
  if (s) quantize(s.P, j.gsrc, e.rest, e.mid, j.inv, j.out, f * w);
  if (!s || hashWords(j.out, f * w, w) !== e.sums[f]) {
    M.stats.mainMiss++;
    flag('main', e.key);
  }
  M.stats.fromMain++;
  M.stats.mainMs += performance.now() - t;
  put(j, f, j.out, f * w);
}

// the main thread works backwards through the frames that workers take forwards
function enqueue(j) {
  j.queued = true;
  j.next = j.e.frames - 1;
  M.queue.push(j);
  pump();
}
function orphan(j) {
  if (!j.fin && j.R && !j.queued) enqueue(j);
}

const ch = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null;
let tick = null;
if (ch)
  ch.port1.onmessage = () => {
    const t = tick;
    tick = null;
    t?.();
  };
const soon = (f) => {
  tick = f;
  ch.port2.postMessage(0);
};
function pump() {
  if (M.pumping || !ch) return;
  M.pumping = true;
  const step = () => {
    const t = performance.now();
    // frame by frame across deformers, so they share each evaluated scene state
    while (M.queue.length && performance.now() - t < 12) {
      for (const j of M.queue) {
        while (j.next >= 0 && (j.done[j.next] || (!j.e.still && j.src[j.next] !== j.next))) j.next--;
        if (j.next >= 0 && !j.fin) fillMain(j, j.next--);
      }
      M.queue = M.queue.filter((j) => !j.fin);
    }
    settle();
    if (M.queue.length) setTimeout(() => soon(step), 0);
    else M.pumping = false;
  };
  setTimeout(() => soon(step), 20);
}

/** Replaces the bake of one deformer. Returns true when the recorded facts were used. */
export function restore(R, spans, fps, ctx, stats) {
  if (!M.data) return false;
  const j = M.jobs.get(keyOf(R, spans, fps));
  if (!j || j.R) {
    M.stats.missed++;
    return false;
  }
  const e = j.e;
  j.R = R;
  j.ctx = ctx;
  if (!e.rest && !j.stored) {
    e.rest = new Float32Array(e.np * 3);
    for (let c = 0; c < e.np; c++) e.rest.set(R.G.rest.subarray(e.reps[c] * 3, e.reps[c] * 3 + 3), c * 3);
  }
  if (j.stored) M.stats.stored++;
  else if (!j.out && !e.idle) j.out = new Uint32Array(e.frames * e.np * 2);
  // one frame checked now, so that a changed scene takes the ordinary path
  if (!j.fin && !j.stored && !e.idle && !e.crew) {
    const f = e.still
      ? 0
      : e.have.indexOf(1, Math.floor(e.frames / 2)) >= 0
        ? e.have.indexOf(1, Math.floor(e.frames / 2))
        : e.have.indexOf(1);
    const before = M.stats.mainMiss;
    if (!j.done[f]) fillMain(j, f);
    if (M.stats.mainMiss > before) {
      j.R = null;
      j.dead = true;
      M.stats.missed++;
      return false;
    }
  }
  M.stats.defs++;
  if (M.verify && !e.still && !j.stored && !e.idle) {
    const w = e.np * 2,
      tmp = new Uint32Array(w);
    for (const u of [0.9, 0.1, 0.6, 0.3]) {
      const f = e.have.indexOf(1, Math.floor(e.frames * u));
      if (f < 0) continue;
      const sp = e.spans.find((s) => f >= s.f0 && f < s.f0 + s.k);
      G.__jfNoNormals = true;
      let s = null;
      try {
        s = ctx.W.soft.sample(R.X, ctx.W.evaluate(ctx.frameAt(sp.si, (f - sp.f0) / sp.rate)), R.G, 2);
      } catch {}
      G.__jfNoNormals = false;
      if (s) quantize(s.P, j.gsrc, e.rest, e.mid, j.inv, tmp, 0);
      if (!s || hashWords(tmp, 0, w) !== e.sums[f]) flag('main', e.key);
    }
  }
  R.given = e.given;
  R.jfN = e.nmode;
  R.cache = {
    held: e.held ? e.held.map((h) => h || undefined) : null,
    out: { byteLength: e.bytes, jf: j },
    np: e.np,
    pt: e.pt,
    mid: e.mid,
    sc: e.sc,
    spans: new Map(e.spans.map((s) => [s.si, { ...s }])),
    have: e.have,
    seen: e.seen,
    boxes: e.boxes,
    mats: e.mats,
    still: e.still,
    smooth: e.smooth,
    fps: e.fps,
    frames: e.frames,
    err: e.err,
    jf: j,
  };
  stats.bytes += e.bytes;
  if (!j.fin && !j.stored && !e.idle && (!M.verify || !j.workers || j.bad)) enqueue(j);
  return true;
}

export function attach(j, q, b) {
  j.gpu = { q, b };
  const w = j.e.np * 2;
  if (j.stored && !j.fin) return b;
  if (j.fin) {
    q.writeBuffer(b, 0, j.out);
    j.out = null;
    return b;
  }
  for (let f = 0; f < j.e.frames;) {
    if (!j.done[f]) {
      f++;
      continue;
    }
    let k = f;
    while (k < j.e.frames && j.done[k]) k++;
    q.writeBuffer(b, f * w * 4, j.out, f * w, (k - f) * w);
    f = k;
  }
  return b;
}

/** Makes sure the frames about to be drawn exist. */
export function need(j, a, b) {
  if (j.fin) return;
  if (j.stored) return decodeNow(j);
  if (j.e.still) return fillMain(j, 0);
  for (const f of [a.a, a.b, a.c, a.d, b.a, b.b, b.c, b.d]) {
    const s = j.src[f];
    if (!j.done[s]) fillMain(j, s);
    if (!j.done[f] && !j.fin) {
      const w = j.e.np * 2;
      j.gpu.q.writeBuffer(j.gpu.b, f * w * 4, j.out, s * w, w);
    }
  }
}

const pending = () => [...M.jobs.values()].some((j) => j.R && !j.fin && !j.e.idle);
function settle() {
  if (M.waiters.length && !pending()) {
    const w = M.waiters;
    M.waiters = [];
    w.forEach((f) => f());
  }
}

export async function finish() {
  if (!M.data) return;
  const t = performance.now();
  for (const j of M.jobs.values()) if (j.R && !j.fin && !j.stored && !j.e.idle && !j.queued && !j.workers) enqueue(j);
  if (pending()) {
    // workers that take too long give way to the main thread
    const lim = setTimeout(() => {
      for (const W of M.workers) W.end();
      for (const W of M.dec || []) W.end();
      for (const j of M.jobs.values()) if (j.stored && !j.fin && j.R) decodeNow(j);
      settle();
    }, 8000);
    await new Promise((r) => M.waiters.push(r));
    clearTimeout(lim);
  }
  for (const W of M.workers) W.end();
  for (const W of M.dec || []) {
    W.cur = null;
    W.left = false;
    W.w.terminate();
  }
  M.stats.decodeMainMs = Math.round(M.stats.decodeMainMs);
  M.stats.waitMs = Math.round(performance.now() - t);
  M.stats.mainMs = Math.round(M.stats.mainMs);
  for (const j of M.jobs.values())
    if (j.pre) {
      j.pre.destroy();
      j.pre = null;
    }
  M.dev = null;
  M.jobs = new Map();
  M.data = null;
  M.byKey = null;
  M.emit = null;
}

// ------------------------------------------------------------------ first placement of crew items
/** works/crew/draw.js evaluates each deformer once only to learn where it first shows. */
export function emitAt(it, find) {
  if (!it.soft) return find();
  const k = it.id + '|' + it.bufs[0].P.length;
  // an item that always shows where `at` puts it needs no evaluation to be placed
  if (!M.rec && !G.__jfOpt?.nofree && it.place) {
    M.free ||= new Set(Su.peek('free') || []);
    if (M.free.has(k)) {
      it.place = it.at;
      const st = G.__fastMotion.stats;
      st.free = (st.free || 0) + 1;
    }
  }
  if (M.rec) {
    const m = find();
    (M.rec.emit ||= {})[k] = m ? Array.from(m) : null;
    return m;
  }
  if (M.emit && Object.hasOwn(M.emit, k)) return M.emit[k];
  return find();
}
export function stop() {
  for (const j of M.jobs.values())
    if (j.pre) {
      j.pre.destroy();
      j.pre = null;
    }
  M.dev = null;
  for (const W of M.dec || []) {
    W.left = false;
    W.w.terminate();
  }
  for (const W of M.workers) {
    W.left = false;
    W.w.terminate();
  }
  M.queue = [];
}
