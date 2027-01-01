import { loadFollower } from './load-scale.js';

const now = () => performance.now();

const DEFAULTS = { timestamp: { scale: 1, offsetMs: 0.3 }, fence: { scale: 1, offsetMs: 1.0 } };
const MAX_PENDING = 16;
const POLL_GAP_MS = 0.25;
const BATCH_OVERHEAD_MS = 1.1;
const PAUSE_MS = 1000;
const NESTED_EXTRA_MS = 0.6;
const GIVE_UP_MS = 2000;

function median(a) {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length & 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function makeYield() {
  const ch = new MessageChannel();
  let cb = null;
  let last = 0;
  ch.port1.onmessage = () => {
    if (now() - last < POLL_GAP_MS) {
      ch.port2.postMessage(0);
      return;
    }
    last = now();
    const f = cb;
    cb = null;
    if (f) f();
  };
  return {
    post(f) {
      cb = f;
      ch.port2.postMessage(0);
    },
    close() {
      cb = null;
      ch.port1.onmessage = null;
      ch.port1.close();
      ch.port2.close();
    },
  };
}

function fenceDone(gl, s) {
  return gl.getSyncParameter(s, gl.SYNC_STATUS) !== gl.UNSIGNALED;
}

function makeFence(gl) {
  const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  return s;
}

function waitFence(gl, y, timeout = 5000) {
  const s = makeFence(gl);
  const t0 = now();
  return new Promise((res) => {
    const tick = () => {
      if (!s || gl.isContextLost() || fenceDone(gl, s) || now() - t0 > timeout) {
        const t = now();
        if (s) gl.deleteSync(s);
        res(t);
      } else y.post(tick);
    };
    y.post(tick);
  });
}

let issuing = false;

async function timeBatch(gl, y, renderFn, n) {
  await waitFence(gl, y);
  const t0 = now();
  issuing = true;
  try {
    for (let i = 0; i < n; i++) renderFn(i);
  } finally {
    issuing = false;
  }
  const t1 = await waitFence(gl, y);
  return (t1 - t0) / n;
}

export function createGlTimer(gl, opts = {}) {
  const hz = opts.hz > 0 ? opts.hz : 60;
  const interval = 1000 / hz;
  const ext = opts.timestamps === false ? null : gl.getExtension('EXT_disjoint_timer_query_webgl2');
  let mode = ext ? 'timestamp' : 'fence';
  let scale = Number.isFinite(opts.scale) ? opts.scale : DEFAULTS[mode].scale;
  let offsetMs = Number.isFinite(opts.offsetMs) ? opts.offsetMs : DEFAULTS[mode].offsetMs;
  const userCal = Number.isFinite(opts.scale) || Number.isFinite(opts.offsetMs);
  const y = makeYield();
  const yb = makeYield();
  const pending = [];
  const freeQueries = [];
  const recent = [];
  let polling = false;
  let disposed = false;
  let open = false;
  let curQuery = null;
  let tBegin = 0,
    tPrevBegin = -1,
    lastDone = 0;
  let cpuMs = 0,
    frameMs = interval,
    missed = false;
  let sample = null;
  let badQueries = 0,
    lostFrames = 0,
    nSample = 0;
  let busy = false;
  let timer = 0;
  let segs = null,
    hostQ = null,
    nested = 0;
  const rawBegin = gl.beginQuery,
    rawEnd = gl.endQuery,
    rawDelete = gl.deleteQuery;
  const ownBegin = Object.prototype.hasOwnProperty.call(gl, 'beginQuery'),
    ownEnd = Object.prototype.hasOwnProperty.call(gl, 'endQuery'),
    ownDel = Object.prototype.hasOwnProperty.call(gl, 'deleteQuery');
  const bq = (t, q) => rawBegin.call(gl, t, q),
    eq = (t) => rawEnd.call(gl, t);
  let hooked = false;
  const hostLive = new Map();
  const rawGet = gl.getQueryParameter,
    ownGet = Object.prototype.hasOwnProperty.call(gl, 'getQueryParameter');
  const gq = (q, pn) => rawGet.call(gl, q, pn);
  function forget(q) {
    const r = hostLive.get(q);
    if (!r) return;
    if (r.ns == null) {
      if (gq(q, gl.QUERY_RESULT_AVAILABLE)) r.ns = gq(q, gl.QUERY_RESULT);
      else r.lost = true;
    }
    hostLive.delete(q);
  }
  function segSum(list) {
    let ns = 0;
    for (const g of list) {
      if (g.ns != null) {
        ns += g.ns;
        continue;
      }
      if (g.lost || (!g.own && !gq(g.q, gl.QUERY_RESULT_AVAILABLE))) return -1;
      ns += gq(g.q, gl.QUERY_RESULT);
    }
    return ns;
  }
  const unnest = (ms) => Math.max(0.01, ms - NESTED_EXTRA_MS);
  if (ext) {
    try {
      gl.getQueryParameter = function (q, pn) {
        const v = rawGet.call(gl, q, pn);
        if (pn === gl.QUERY_RESULT && hostLive.size) {
          const r = hostLive.get(q);
          if (r) r.ns = v;
        }
        return v;
      };
      gl.beginQuery = function (target, q) {
        if (target === ext.TIME_ELAPSED_EXT) {
          forget(q);
          if (curQuery && !hostQ) {
            eq(target);
            (segs ||= []).push({ q: curQuery, own: true });
            curQuery = null;
            hostQ = q;
            const r = { q, own: false, lost: false };
            hostLive.set(q, r);
            segs.push(r);
            nested++;
          }
        }
        return rawBegin.call(gl, target, q);
      };
      gl.endQuery = function (target) {
        const r = rawEnd.call(gl, target);
        if (target === ext.TIME_ELAPSED_EXT && hostQ) {
          hostQ = null;
          curQuery = freeQueries.pop() || gl.createQuery();
          bq(target, curQuery);
        }
        return r;
      };
      gl.deleteQuery = function (q) {
        forget(q);
        return rawDelete.call(gl, q);
      };
      hooked = true;
    } catch {
      hooked = false;
    }
  }
  function unhook() {
    if (!hooked) return;
    hooked = false;
    const undo = (k, f, own) => {
      if (own) gl[k] = f;
      else delete gl[k];
    };
    undo('beginQuery', rawBegin, ownBegin);
    undo('endQuery', rawEnd, ownEnd);
    undo('deleteQuery', rawDelete, ownDel);
    undo('getQueryParameter', rawGet, ownGet);
  }
  const release = (p) => {
    freeQuery(p.query);
    p.query = null;
    if (p.segs) {
      for (const g of p.segs) {
        if (g.own) freeQuery(g.q);
        else if (hostLive.get(g.q) === g) hostLive.delete(g.q);
      }
      p.segs = null;
    }
  };
  const apply = (raw) => Math.max(0, (raw - offsetMs) * scale);
  function freeQuery(q) {
    if (q) freeQueries.push(q);
  }
  function fallback() {
    mode = 'fence';
    if (!userCal) {
      scale = DEFAULTS.fence.scale;
      offsetMs = DEFAULTS.fence.offsetMs;
    }
    for (const p of pending) release(p);
  }
  function poll() {
    polling = false;
    collect();
    schedule();
  }
  function collect() {
    if (disposed) return;
    const t = now();
    if (gl.isContextLost()) {
      pending.length = 0;
      return;
    }
    const fin = [];
    for (const p of pending) {
      if (p.done) continue;
      if (!fenceDone(gl, p.fence)) break;
      fin.push(p);
    }
    if (fin.length) {
      const queued = lastDone > fin[0].tEnd || fin.length > 1;
      const start = Math.max(fin[0].tEnd, lastDone);
      const each = Math.max(0, t - start) / fin.length;
      if (!queued) recent.length = 0;
      for (const p of fin) {
        gl.deleteSync(p.fence);
        p.done = true;
        p.tDone = t;
        p.lat = each;
        recent.push(each);
        if (recent.length > 4) recent.shift();
        if (queued) p.lat = recent.reduce((a, b) => a + b, 0) / recent.length;
      }
      lastDone = t;
    }
    while (pending.length) {
      const p = pending[0];
      if (!p.done) {
        if (t - p.tEnd > GIVE_UP_MS) {
          drop(p);
          pending.shift();
          continue;
        }
        break;
      }
      if (p.query) {
        if (!gl.getQueryParameter(p.query, gl.QUERY_RESULT_AVAILABLE)) {
          if (t - p.tDone > 250) {
            drop(p);
            pending.shift();
            if (++badQueries > 10) fallback();
            continue;
          }
          break;
        }
        const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
        let ns = gq(p.query, gl.QUERY_RESULT);
        const split = !!p.segs;
        if (split) {
          const more = segSum(p.segs);
          ns = more < 0 ? -1 : ns + more;
        }
        release(p);
        if (ns < 0) {
          if (++lostFrames > 90) fallback();
        } else if (!disjoint && ns > 0) {
          const v = split ? unnest(ns / 1e6) : ns / 1e6;
          sample = sample === null ? v : (sample * nSample + v) / (nSample + 1);
          nSample++;
          badQueries = 0;
          lostFrames = 0;
        } else if (!disjoint && ++badQueries > 30) fallback();
      } else if (mode === 'fence') {
        sample = p.lat;
      }
      pending.shift();
    }
  }
  function drop(p) {
    if (!p.done) gl.deleteSync(p.fence);
    if (p.query) rawDelete.call(gl, p.query);
    if (p.segs) {
      for (const g of p.segs) {
        if (g.own) rawDelete.call(gl, g.q);
        else if (hostLive.get(g.q) === g) hostLive.delete(g.q);
      }
      p.segs = null;
    }
  }
  function schedule() {
    if (polling || !pending.length || disposed) return;
    polling = true;
    if (mode === 'timestamp') timer = setTimeout(poll, 2);
    else y.post(poll);
  }
  function inFlight() {
    let n = 0;
    for (const p of pending) if (!p.done && !fenceDone(gl, p.fence)) n++;
    return n;
  }
  const timeline =
    opts.frameClock !== false && typeof document !== 'undefined' && document.timeline ? document.timeline : null;
  let prevClock = -1,
    flushed = false;
  function begin(stamp) {
    if (disposed || issuing) return;
    if (open) end();
    const t = now();
    const clock = Number.isFinite(stamp) ? stamp : timeline ? timeline.currentTime : NaN;
    if (tPrevBegin >= 0) {
      frameMs = t - tPrevBegin;
      const d = clock - prevClock;
      if (prevClock >= 0 && d > 0 && (Number.isFinite(stamp) || Math.abs(d - frameMs) < interval)) frameMs = d;
      if (frameMs > PAUSE_MS || (flushed && frameMs > 3 * interval)) frameMs = interval;
      missed = frameMs > 1.5 * interval;
    }
    flushed = false;
    prevClock = Number.isFinite(clock) ? clock : -1;
    tPrevBegin = tBegin = t;
    open = true;
    curQuery = null;
    segs = null;
    hostQ = null;
    if (mode === 'timestamp' && pending.length < MAX_PENDING) {
      if (!gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) {
        curQuery = freeQueries.pop() || gl.createQuery();
        bq(ext.TIME_ELAPSED_EXT, curQuery);
      } else if (++lostFrames > 20) fallback();
    }
  }
  function end() {
    if (disposed || !open) return;
    open = false;
    const t = now();
    cpuMs = t - tBegin;
    if (hostQ) {
      hostQ = null;
      release({ segs });
      segs = null;
      if (++lostFrames > 20) fallback();
    }
    if (curQuery) eq(ext.TIME_ELAPSED_EXT);
    const rec = { query: curQuery, segs, tBegin, tEnd: t, done: false };
    curQuery = null;
    segs = null;
    if (pending.length >= MAX_PENDING || gl.isContextLost()) {
      release(rec);
      return;
    }
    rec.fence = makeFence(gl);
    if (!rec.fence) {
      release(rec);
      return;
    }
    pending.push(rec);
    schedule();
  }
  function read() {
    if (pending.length) collect();
    const gpuMs = sample === null ? null : apply(sample);
    sample = null;
    nSample = 0;
    return { gpuMs, cpuMs, inFlight: inFlight(), frameMs, missed };
  }
  async function exclusive(fn) {
    while (busy) await new Promise((r) => setTimeout(r, 5));
    busy = true;
    try {
      return await fn();
    } finally {
      busy = false;
    }
  }
  function probe(renderFn, n = 3) {
    n = Math.max(1, Math.round(n));
    return exclusive(async () => {
      if (disposed) return NaN;
      const ms = await timeBatch(gl, yb, renderFn, n);
      return Math.max(0, ms - BATCH_OVERHEAD_MS / n);
    });
  }
  async function pacedSamples(renderFn, count) {
    const next = () =>
      new Promise((r) => {
        if (typeof requestAnimationFrame !== 'function' || (typeof document !== 'undefined' && document.hidden)) {
          setTimeout(r, interval);
          return;
        }
        const id = setTimeout(r, 100);
        requestAnimationFrame(() => {
          clearTimeout(id);
          r();
        });
      });
    const out = [];
    let last = 0;
    await waitFence(gl, yb);
    for (let i = 0; i < count + 10 && !disposed; i++) {
      await next();
      let q = null;
      if (mode === 'timestamp' && !gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) {
        q = gl.createQuery();
        bq(ext.TIME_ELAPSED_EXT, q);
        curQuery = q;
        segs = null;
        hostQ = null;
      }
      issuing = true;
      let parts = null;
      try {
        renderFn(i);
      } finally {
        issuing = false;
        if (q) {
          if (hostQ) {
            hostQ = null;
            release({ segs });
            segs = null;
            q = null;
          } else {
            eq(ext.TIME_ELAPSED_EXT);
            q = curQuery;
            parts = segs;
            curQuery = null;
            segs = null;
          }
        }
      }
      const t0 = now();
      const t1 = await waitFence(gl, yb);
      let v = t1 - Math.max(t0, last);
      last = t1;
      if (q) {
        v = NaN;
        for (let k = 0; k < 100; k++) {
          if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
            let ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
            if (parts) {
              const more = segSum(parts);
              ns = more < 0 ? 0 : unnest((ns + more) / 1e6) * 1e6;
            }
            if (!gl.getParameter(ext.GPU_DISJOINT_EXT) && ns > 0) v = ns / 1e6;
            break;
          }
          await new Promise((r) => setTimeout(r, 1));
        }
        if (parts) release({ segs: parts });
        rawDelete.call(gl, q);
      }
      if (i >= 10 && v > 0) out.push(v);
    }
    return out;
  }
  function calibrate(renderFn) {
    return exclusive(async () => {
      if (disposed) return { scale, offsetMs, mode, ok: false };
      let fn = renderFn,
        load = null,
        addedMs = 0;
      await timeBatch(gl, yb, fn, 2);
      let first = await timeBatch(gl, yb, fn, 4);
      if (first < 0.65 * interval) {
        load = createGlLoad(gl);
        addedMs = 0.75 * interval - first;
        await load.calibrate({ quick: true });
        fn = (i) => {
          renderFn(i);
          load.draw(addedMs);
        };
        first = await timeBatch(gl, yb, fn, 4);
      }
      const n = Math.max(4, Math.min(40, Math.round(120 / Math.max(first, 0.5))));
      await timeBatch(gl, yb, fn, n);
      const thr = [],
        raw = [];
      for (let round = 0; round < 2; round++) {
        thr.push((await timeBatch(gl, yb, fn, n)) - BATCH_OVERHEAD_MS / n);
        raw.push(...(await pacedSamples(fn, 15)));
        thr.push((await timeBatch(gl, yb, fn, n)) - BATCH_OVERHEAD_MS / n);
      }
      if (load) load.dispose();
      const rawMs = median(raw),
        throughputMs = median(thr);
      const res = {
        scale,
        offsetMs,
        mode,
        rawMs,
        throughputMs,
        ratio: throughputMs / rawMs,
        addedMs,
        samples: raw.length,
        ok: false,
      };
      if (!(rawMs > 0) || !(throughputMs > 0)) return res;
      const s = throughputMs / Math.max(rawMs - offsetMs, 0.1);
      if (s < 0.75 || s > 1.33) return res;
      scale = s;
      return { ...res, scale: s, ok: true };
    });
  }
  function dispose() {
    if (disposed) return;
    if (open && curQuery) {
      eq(ext.TIME_ELAPSED_EXT);
      rawDelete.call(gl, curQuery);
    }
    if (segs) {
      release({ segs });
      segs = null;
    }
    hostQ = null;
    curQuery = null;
    unhook();
    disposed = true;
    open = false;
    for (const p of pending) drop(p);
    pending.length = 0;
    for (const q of freeQueries) rawDelete.call(gl, q);
    freeQueries.length = 0;
    clearTimeout(timer);
    y.close();
    const closeB = () => (busy ? setTimeout(closeB, 20) : yb.close());
    closeB();
  }
  function flush() {
    for (const p of pending) drop(p);
    pending.length = 0;
    recent.length = 0;
    sample = null;
    nSample = 0;
    flushed = true;
    frameMs = interval;
    missed = false;
    lastDone = 0;
  }
  return {
    begin,
    end,
    read,
    flush,
    probe,
    calibrate,
    dispose,
    get mode() {
      return mode;
    },
    get nested() {
      return nested > 0;
    },
  };
}

const VS = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const FS = `#version 300 es
precision highp float;
uniform int uIter;
uniform float uSeed;
out uvec4 o;
void main() {
  vec4 v = vec4(gl_FragCoord.xy * 0.013, uSeed, 0.37);
  vec4 w = v.wzyx + 0.21;
  for (int i = 0; i < uIter; i++) {
    v = fract(v.wxyz * 1.618 + w.yzwx * 0.731 + 0.113);
    w = fract(w.zwxy * 1.414 + v.xwzy * 0.577 + 0.271);
  }
  o = uvec4((v + w) * 100.0);
}`;

const LOAD_SIZE = 1024;

export function createGlLoad(gl) {
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('gl load: ' + gl.getShaderInfoLog(s));
    return s;
  };
  const vs = sh(gl.VERTEX_SHADER, VS),
    fs = sh(gl.FRAGMENT_SHADER, FS);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('gl load: ' + gl.getProgramInfoLog(prog));
  const uIter = gl.getUniformLocation(prog, 'uIter');
  const uSeed = gl.getUniformLocation(prog, 'uSeed');
  const vao = gl.createVertexArray();
  const rb = gl.createRenderbuffer();
  const fb = gl.createFramebuffer();
  {
    const prevRb = gl.getParameter(gl.RENDERBUFFER_BINDING);
    const prevFb = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8UI, LOAD_SIZE, LOAD_SIZE);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb);
    gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, prevFb);
    gl.bindRenderbuffer(gl.RENDERBUFFER, prevRb);
  }
  const caps = [
    gl.DEPTH_TEST,
    gl.STENCIL_TEST,
    gl.CULL_FACE,
    gl.SCISSOR_TEST,
    gl.RASTERIZER_DISCARD,
    gl.SAMPLE_ALPHA_TO_COVERAGE,
    gl.SAMPLE_COVERAGE,
  ];
  let msPerIter = 1 / 150;
  let fixedMs = 0,
    follow = null,
    added = 0;
  let seed = 0;
  let disposed = false;
  function run(iters) {
    if (disposed || !(iters >= 1)) return;
    const prevProg = gl.getParameter(gl.CURRENT_PROGRAM);
    const prevVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    const prevFb = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
    const prevVp = gl.getParameter(gl.VIEWPORT);
    let on = null;
    for (const c of caps)
      if (gl.isEnabled(c)) {
        (on || (on = [])).push(c);
        gl.disable(c);
      }
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb);
    gl.viewport(0, 0, LOAD_SIZE, LOAD_SIZE);
    gl.useProgram(prog);
    gl.bindVertexArray(vao);
    seed = (seed + 0.173) % 1;
    gl.uniform1i(uIter, Math.round(iters));
    gl.uniform1f(uSeed, seed);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(prevVao);
    gl.useProgram(prevProg);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, prevFb);
    gl.viewport(prevVp[0], prevVp[1], prevVp[2], prevVp[3]);
    if (on) for (const c of on) gl.enable(c);
  }
  async function calibrate({ quick = false } = {}) {
    if (disposed) return { msPerIter };
    const y = makeYield();
    try {
      let it = 64;
      await timeBatch(gl, y, () => run(it), 1);
      let ms = await timeBatch(gl, y, () => run(it), 4);
      for (let i = 0; i < 8 && ms < 3; i++) {
        it = Math.round(Math.min(it * Math.min(6, Math.max(2, 4 / Math.max(ms, 0.05))), 200000));
        ms = await timeBatch(gl, y, () => run(it), 3);
      }
      const t0 = now();
      while (now() - t0 < (quick ? 100 : 400)) ms = await timeBatch(gl, y, () => run(it), 6);
      let est = Math.max(ms, 0.2) / it;
      for (let r = 0; r < (quick ? 1 : 2); r++) {
        const lo = Math.max(4, Math.round(4 / est)),
          hi = lo * 3;
        const A = [],
          B = [];
        for (let k = 0; k < (quick ? 1 : 3); k++) {
          A.push((await timeBatch(gl, y, () => run(lo), 8)) - BATCH_OVERHEAD_MS / 8);
          B.push((await timeBatch(gl, y, () => run(hi), 8)) - BATCH_OVERHEAD_MS / 8);
        }
        const a = median(A),
          b = median(B);
        if (b > a + 0.5) {
          est = (b - a) / (hi - lo);
          fixedMs = Math.min(2, Math.max(0, a - est * lo));
        }
      }
      msPerIter = est;
      return { msPerIter, itersPerMs: 1 / msPerIter, fixedMs };
    } finally {
      y.close();
    }
  }
  return {
    draw(ms) {
      if (ms === undefined && follow) ms = added = follow();
      if (ms > 0) run(Math.max(1, (Math.min(ms, 200) - fixedMs) / msPerIter));
    },
    setScale(factor, src, opts) {
      follow = factor > 1 || typeof factor === 'function' ? loadFollower(src, factor, opts) : null;
      added = 0;
    },
    get ms() {
      return added;
    },
    calibrate,
    dispose() {
      if (disposed) return;
      disposed = true;
      gl.deleteProgram(prog);
      gl.deleteVertexArray(vao);
      gl.deleteFramebuffer(fb);
      gl.deleteRenderbuffer(rb);
    },
  };
}
