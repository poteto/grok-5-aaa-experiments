//
//
//
//
import { weights } from './bakekeys.js';
import { gather, packAt, pack, blend } from './l1kern.js';

const G0 = globalThis,
  OPT = G0.__l1opt || {};
const WIN = 32; //
const BUDGET = OPT.budget ?? 1.2; //
const FRESH = { fresh: 1 };
const now = () => performance.now();
const stats = (G0.__l1bake = {
  tracks: 0,
  fills: 0,
  samples: 0,
  sync: 0,
  syncMs: 0,
  aheadMs: 0,
  aheadMax: 0,
  worked: 0,
  MB: 0,
  errs: [],
});
let inAhead = false;

//
let pool = null;
function getPool() {
  if (pool) return pool;
  const P = (pool = { ws: [], dead: false });
  P.kill = (err) => {
    if (err) stats.errs.push(err);
    P.dead = true;
    for (const w of P.ws) {
      if (w.t) w.t.T.drop(w.t);
      w.t = null;
      w.terminate();
    }
    P.ws = [];
  };
  if (typeof Worker === 'undefined' || OPT.noworkers) {
    P.dead = true;
    return P;
  }
  try {
    const n = Math.max(1, Math.min(2, (navigator.hardwareConcurrency || 4) - 2));
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./l1bakew.js', import.meta.url), { type: 'module' });
      w.has = new Set();
      w.t = null;
      w.onmessage = ({ data: d }) => {
        const t = w.t;
        w.t = null;
        if (!t) return;
        if (d.err) {
          stats.errs.push(d.err);
          t.T.drop(t, true);
        } else t.T.got(t, d.out);
        feed();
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
  return P;
}
const freeWorker = () => {
  if (!pool || pool.dead) return null;
  for (const w of pool.ws) if (!w.t) return w;
  return null;
};

let nextId = 0;

/* 
                                                                                                                           
 */
export function track(E, spans, G, fn, frameAt, slow, device) {
  const n = G.n,
    np = E.np,
    N3 = np * 3,
    nf = E.frames,
    W2 = np * 2,
    R0 = G.rest;
  let pt = E.pt;
  if (!pt) {
    pt = new Int32Array(n);
    for (let i = 0; i < n; i++) pt[i] = i;
  }
  const rp = new Int32Array(np).fill(-1);
  for (let i = 0; i < n; i++) {
    const c = pt[i];
    if (rp[c] < 0) rp[c] = i * 3;
  }
  const RR = gather(new Float32Array(N3), R0, rp, np);
  const Q = new Float64Array(6);
  for (let k = 0; k < 3; k++) {
    Q[k] = E.mid[k];
    Q[3 + k] = 32767 / E.sc[k];
  }
  //
  const TI = new Int32Array(nf * 4).fill(-1),
    want = [];
  const keyed = !!spans[0]?.keys;
  let TW = null;
  if (keyed) {
    TW = new Float64Array(nf * 4);
    for (const sp of spans) {
      const K = sp.keys,
        base = want.length;
      for (const j of K) want.push(sp.f0 + j);
      for (let i = 0; i < K.length; i++) {
        const b = K[i],
          f = sp.f0 + b;
        if (f < nf) TI[f * 4 + 1] = base + i;
        if (i === K.length - 1) break;
        const c = K[i + 1];
        if (c - b < 2) continue;
        const ia = Math.max(0, i - 1),
          id = Math.min(K.length - 1, i + 2);
        for (let j = b + 1; j < c; j++) {
          const g = sp.f0 + j;
          if (g >= nf) break;
          TI[g * 4] = base + ia;
          TI[g * 4 + 1] = base + i;
          TI[g * 4 + 2] = base + i + 1;
          TI[g * 4 + 3] = base + id;
          TW.set(weights(K[ia], b, c, K[id], (j - b) / (c - b)), g * 4);
        }
      }
    }
  } else {
    const at = new Int32Array(Math.max(nf, E.full)).fill(-1);
    for (let f = 0; f < nf; f++) {
      const g = E.src ? E.src[f] : f;
      if (g < 0) continue;
      if (at[g] < 0) {
        at[g] = want.length;
        want.push(g);
      }
      TI[f * 4 + 1] = at[g];
    }
  }
  const ns = want.length;
  const time = (i) => {
    const f = want[i];
    for (const sp of spans) if (f >= sp.f0 && f < sp.f0 + sp.k) return frameAt(sp.si, (f - sp.f0) / sp.rate);
  };
  //
  const buf = new Float32Array(n * 3);
  let direct = fn;
  const raw = (i) => {
    const f = time(i);
    stats.samples++;
    G0.__noN = 1;
    if (E.glove) G0.__l1g = FRESH;
    try {
      if (direct) {
        const r = direct(f.local, buf, R0);
        if (
          r &&
          typeof r === 'object' &&
          r.normals &&
          !r.rest &&
          !r.warp &&
          !r.cage &&
          r.squeeze == null &&
          !r.shift &&
          !r.presses
        )
          return buf;
        direct = null;
      }
      return slow(f) || R0;
    } finally {
      G0.__noN = 0;
      G0.__l1g = null;
    }
  };
  //
  const len = keyed ? N3 : W2,
    cap = Math.min(ns, keyed ? 24 : 48),
    kept = new Array(ns).fill(null),
    sent = new Uint8Array(ns),
    used = new Float64Array(ns);
  const heldK = [],
    freeK = [];
  let clock = 0,
    pool0 = null,
    cut = 0;
  const fresh = () => {
    if (freeK.length) return freeK.pop();
    pool0 ||= keyed ? new Float32Array(cap * len) : new Uint32Array(cap * len);
    if (cut < cap) {
      const o = cut++ * len;
      stats.MB += (len * 4) / 1048576;
      return pool0.subarray(o, o + len);
    }
    let v = 0;
    for (let k = 1; k < heldK.length; k++) if (used[heldK[k]] < used[heldK[v]]) v = k;
    const i = heldK[v],
      b = kept[i];
    heldK[v] = heldK[heldK.length - 1];
    heldK.pop();
    kept[i] = null;
    return b;
  };
  const hold = (i, v) => {
    kept[i] = v;
    used[i] = ++clock;
    heldK.push(i);
  };
  const key = (i) => {
    let v = kept[i];
    if (!v) {
      v = fresh();
      gather(v, raw(i), rp, np);
      hold(i, v);
    }
    used[i] = ++clock;
    return v;
  };
  const pose = (i) => {
    let v = kept[i];
    if (v) {
      used[i] = ++clock;
      return v;
    }
    v = fresh();
    packAt(raw(i), rp, RR, new Int16Array(v.buffer, v.byteOffset, len * 2), 0, np, Q);
    hold(i, v);
    return v;
  };
  //
  const win = Math.min(WIN, nf),
    out = new Uint32Array(Math.max(2, win * W2)),
    O = new Int16Array(out.buffer);
  const held = new Int32Array(win).fill(-1),
    slotOf = new Int16Array(nf).fill(-1),
    up = new Uint8Array(win),
    pin = new Int32Array(win);
  let stamp = 1,
    gpu = null;
  const DQ = device.queue;
  const age = new Float64Array(win);
  let tick = 0,
    lo = -1,
    hi = -1;
  //
  const victim = () => {
    let v = -1;
    for (let s = 0; s < win; s++) {
      if (held[s] < 0) return s;
      if (pin[s] === stamp || (held[s] >= lo && held[s] <= hi)) continue;
      if (v < 0 || age[s] < age[v]) v = s;
    }
    if (v < 0) for (let s = 0; s < win; s++) if (pin[s] !== stamp && (v < 0 || age[s] < age[v])) v = s;
    return v;
  };
  const make = (f, s) => {
    const a = TI[f * 4],
      b = TI[f * 4 + 1];
    if (a >= 0) {
      for (let k = 0; k < 4; k++) used[TI[f * 4 + k]] = ++clock;
      const pa = key(a),
        pb = key(b),
        pc = key(TI[f * 4 + 2]),
        pd = key(TI[f * 4 + 3]);
      blend(pa, pb, pc, pd, TW[f * 4], TW[f * 4 + 1], TW[f * 4 + 2], TW[f * 4 + 3], RR, O, s * np * 4, np, Q);
    } else if (b < 0) out.set(E.pre, s * W2);
    else if (keyed) pack(key(b), RR, O, s * np * 4, np, Q);
    else out.set(pose(b), s * W2);
  };
  const slot = (f) => {
    let s = slotOf[f];
    if (s >= 0) {
      age[s] = ++tick;
      return s;
    }
    s = victim();
    const t1 = inAhead ? 0 : now();
    if (held[s] >= 0) slotOf[held[s]] = -1;
    held[s] = -1;
    up[s] = 0;
    make(f, s);
    held[s] = f;
    slotOf[f] = s;
    age[s] = ++tick;
    stats.fills++;
    if (!inAhead) {
      stats.sync++;
      stats.syncMs += now() - t1;
    }
    return s;
  };
  const send = (s) => {
    if (!up[s] && gpu) {
      up[s] = 1;
      DQ.writeBuffer(gpu, s * W2 * 4, out.buffer, s * W2 * 4, W2 * 4);
    }
  };
  /*                                              */
  const missing = (f) => {
    const o = f * 4;
    if (TI[o] < 0) {
      const b = TI[o + 1];
      return b >= 0 && !kept[b] ? b : -1;
    }
    for (let k = 0; k < 4; k++) {
      const i = TI[o + k];
      if (!kept[i]) return i;
    }
    return -1;
  };
  const take = (i) => (keyed ? key(i) : pose(i));
  let glove = !keyed && fn?.l1glove && !OPT.noglove && !OPT.noworkers ? fn.l1glove : null;
  let base = null;
  const id = nextId++;
  const T = {
    pt,
    spans,
    out,
    keyed,
    still: nf === 1,
    bytes: win * W2 * 4,
    slots: win,
    si: spans[0].si,
    get glove() {
      return !!glove;
    },
    reserve() {
      if (!pool0) pool0 = keyed ? new Float32Array(cap * len) : new Uint32Array(cap * len);
    },
    attach(b) {
      gpu = b;
      up.fill(0);
      return b;
    },
    /*                              */
    fill: (f) => slot(f) * W2,
    /*                                                  */
    pair(f, g, o) {
      const s = slot(f),
        p = pin[s];
      pin[s] = stamp;
      const r = slot(g);
      pin[s] = p;
      o[0] = s * W2;
      o[1] = r * W2;
      return o;
    },
    /*                                          */
    bind(U) {
      stamp++;
      for (let k = 8; k <= 16; k++) {
        if (k === 12) continue;
        const s = slotOf[U[k]];
        if (s >= 0) pin[s] = stamp;
      }
      for (let k = 8; k <= 16; k++) {
        if (k === 12) continue;
        const s = slot(U[k]);
        pin[s] = stamp;
        send(s);
        U[k] = s;
      }
    },
    keep(a, b) {
      lo = a;
      hi = b;
    },
    /*                                              */
    prep(f) {
      let s = slotOf[f];
      if (s >= 0) {
        age[s] = ++tick;
        if (up[s] || !gpu) return false;
        send(s);
        return true;
      }
      s = slot(f);
      send(s);
      return true;
    },
    ready: (f) => slotOf[f] >= 0,
    cheap: (f) => slotOf[f] >= 0 || missing(f) < 0,
    /*                                                   */
    warm(f, z) {
      let seen = 0,
        last = -1;
      for (let x = f; x <= z; x++) {
        if (slotOf[x] >= 0) continue;
        const o = x * 4;
        if (TI[o + 1] !== last) {
          last = TI[o + 1];
          if (++seen > cap - 8) return false;
        }
        if (TI[o] >= 0) {
          let m = -1;
          for (let k = 0; k < 4; k++) {
            const i = TI[o + k];
            if (kept[i]) used[i] = ++clock;
            else if (m < 0) m = i;
          }
          if (m >= 0) {
            take(m);
            return true;
          }
        } else {
          const i = TI[o + 1];
          if (i < 0) continue;
          if (kept[i]) used[i] = ++clock;
          else {
            take(i);
            return true;
          }
        }
      }
      return false;
    },
    /*                                                               */
    batch(w, f, z) {
      if (!glove) return false;
      const idx = [],
        ts = [],
        cap0 = np > 3000 ? 6 : 12;
      for (let x = f; x <= z && idx.length < cap0; x++) {
        const i = TI[x * 4 + 1];
        if (i < 0 || sent[i] || slotOf[x] >= 0) continue;
        if (kept[i]) {
          used[i] = ++clock;
          continue;
        }
        if (idx.includes(i)) continue;
        idx.push(i);
        ts.push(time(i).local);
      }
      if (!idx.length) return false;
      let J = null;
      try {
        J = glove(ts, rp);
      } catch (e) {
        stats.errs.push(String(e));
      }
      if (!J) {
        glove = null;
        return false;
      }
      const t = { T, idx };
      const b = w.has.has(id)
        ? null
        : (base ||= { np, RR, Q, g: J.g, inv: J.inv, cheap: J.cheap, all: J.all, map: J.map, X: J.X });
      try {
        w.postMessage({ id, base: b, n: idx.length, job: { grips: J.grips, fits: J.fits, states: J.states } });
      } catch (e) {
        stats.errs.push(String(e));
        glove = null;
        return false;
      }
      w.has.add(id);
      w.t = t;
      for (const i of idx) sent[i] = 1;
      return true;
    },
    got(t, res) {
      for (let k = 0; k < t.idx.length; k++) {
        const i = t.idx[k];
        sent[i] = 0;
        if (!kept[i]) {
          const v = fresh();
          v.set(res.subarray(k * W2, (k + 1) * W2));
          hold(i, v);
          stats.worked++;
        }
      }
    },
    drop(t, off) {
      for (const i of t.idx) sent[i] = 0;
      if (off) glove = null;
    },
  };
  stats.tracks++;
  return T;
}

//
const live = new Set();
let lastT = -1,
  step = 1 / 60,
  peak = 1 / 60,
  cur = null,
  running = false;

/*                                                                               */
export function join(set) {
  set.by = set.film.shots.map((_, si) => set.list.filter((e) => e.T.si === si));
  live.add(set);
  lastT = -1;
  step = peak = 1 / 60;
  return () => {
    live.delete(set);
    if (cur?.set === set) cur = null;
    if (!live.size) stop();
  };
}
function stop() {
  running = false;
  if (pool) {
    pool.kill();
    pool = null;
  }
}
export function start() {
  if (!OPT.noworkers && !OPT.noglove) getPool();
}

const frameIn = (sp, local) => sp.f0 + Math.min(sp.k - 2, Math.max(0, Math.floor(local * sp.rate)));

/*                                                             */
function feed() {
  if (!running || !cur || !pool || pool.dead) return;
  let w = freeWorker();
  if (!w) return;
  const { set, si, local } = cur,
    nS = set.by.length,
    shot = set.film.shots[si];
  for (let d = 0; d < 2; d++) {
    if (d && shot.duration - local > 2.5) break;
    for (const e of set.by[(si + d) % nS]) {
      const T = e.T;
      if (!T.glove) continue;
      const sp = T.spans[0],
        f = d ? sp.f0 : frameIn(sp, local) + 4,
        z = Math.min(sp.f0 + sp.k - 1, f + 30);
      while (w && T.batch(w, f, z)) w = freeWorker();
      if (!w) return;
    }
  }
}

/*                                                                      */
export function begin() {
  if (!live.size) return;
  inAhead = true;
  try {
    for (const set of live) {
      for (const e of set.list) {
        e.T.reserve();
        const sp = e.T.spans[0];
        if (e.T.still) {
          e.T.prep(0);
          continue;
        }
        for (let i = 0; i < 6 && i < sp.k; i++) e.T.prep(sp.f0 + i);
      }
      cur = { set, si: 0, local: 0 };
    }
  } catch (e) {
    fail(e);
    return;
  } finally {
    inAhead = false;
  }
  running = true;
  start();
}
function fail(e) {
  stats.errs.push(String(e?.stack || e));
  live.clear();
  stop();
  console.warn('motion: ' + (e?.message || e));
}

/*                                                  */
export function ahead(t, budget = BUDGET, spent = 0) {
  if (!live.size || OPT.noahead) return;
  const t0 = now();
  inAhead = true;
  //
  try {
    prepare(t, t0, spent > 6 ? 0 : budget);
  } catch (e) {
    fail(e);
  } finally {
    inAhead = false;
  }
  const d = now() - t0;
  stats.aheadMs += d;
  if (d > stats.aheadMax) stats.aheadMax = d;
}

const list = [];
function prepare(t, t0, budget) {
  let dt = t - lastT;
  if (lastT >= 0 && dt < 0 && cur && dt + cur.set.film.duration <= 0.25) dt += cur.set.film.duration;
  lastT = t;
  if (dt > 0 && dt <= 0.25) {
    step += (Math.min(dt, 0.1) - step) * 0.3;
    peak = Math.max(Math.min(dt, 0.1), peak * 0.95);
  } else if (dt !== 0) step = peak = 1 / 60;
  const end = t0 + (dt > 0.022 && dt < 0.25 ? budget * 0.4 : budget),
    late = () => now() > end;
  //
  const need = Math.min(8, Math.max(3, Math.ceil(Math.max(step * 1.5, peak) * 60) + 1));
  const workers = running && pool && !pool.dead;
  for (const set of live) {
    const film = set.film,
      si = film.shotIndexAt(t),
      shot = film.shots[si],
      local = t - shot.start,
      nS = film.shots.length,
      left = shot.duration - local;
    cur = { set, si, local };
    list.length = 0;
    for (const e of set.by[si]) {
      const T = e.T;
      if (T.still) continue;
      const sp = T.spans[0],
        f = frameIn(sp, local);
      e.f = f;
      e.z = sp.f0 + sp.k - 1;
      T.keep(f - 6, f + need + 8);
      list.push(e);
    }
    const nx = set.by[(si + 1) % nS];
    //
    for (let i = 1; i <= need; i++)
      for (const e of list) {
        const f = e.f + i;
        if (f <= e.z) e.T.prep(f);
      }
    if (left * 60 <= need + 2)
      for (const e of nx) {
        const sp = e.T.spans[0];
        if (e.T.still) continue;
        e.T.keep(sp.f0, sp.f0 + need + 4);
        for (let i = 0; i <= need && i < sp.k; i++) e.T.prep(sp.f0 + i);
      }
    if (late()) return;
    if (workers) {
      feed();
      if (late()) return;
    }
    const opening = () => {
      for (const e of nx) {
        const sp = e.T.spans[0];
        if (e.T.still) continue;
        e.T.keep(sp.f0, sp.f0 + 12);
      }
      for (const e of nx) {
        const sp = e.T.spans[0];
        if (e.T.still || (workers && e.T.glove)) continue;
        for (let r = 0; r < 8 && e.T.warm(sp.f0, sp.f0 + Math.min(sp.k - 1, 8)); r++) if (late()) return false;
      }
      for (let i = 0; i <= 8; i++)
        for (const e of nx) {
          const sp = e.T.spans[0];
          if (e.T.still || i >= sp.k || (workers && e.T.glove && !e.T.cheap(sp.f0 + i))) continue;
          if (e.T.prep(sp.f0 + i) && late()) return false;
        }
      return true;
    };
    if (left < 0.8 && !opening()) return;
    for (let more = true, r = 0; more && r < 8; r++) {
      more = false;
      for (const e of list) {
        if (workers && e.T.glove) continue;
        if (e.T.warm(e.f, Math.min(e.z, e.f + (e.T.keyed ? 24 : 10)))) {
          more = true;
          if (late()) return;
        }
      }
    }
    for (let i = need + 1; i <= need + 4; i++)
      for (const e of list) {
        const f = e.f + i;
        if (f > e.z || (workers && e.T.glove && !e.T.cheap(f))) continue;
        if (e.T.prep(f) && late()) return;
      }
    if (left < 2 && left >= 0.8) opening();
  }
}
