import { leafIndices, VS, XS } from './prep.js';
import { LEVELS } from './gen.js';
import { makeHost } from './build.js';
import { setFields } from './field.js';

const DEF = { on: 1, px: 8, reach: 0.003, cap: 250000, pool: 60, lodScale: 1 };
const K = { ...DEF };
let S = null;

export function begin(ctx) {
  S?.dispose?.();
  const o = ctx.options?.finewood;
  for (const k in K) delete K[k];
  Object.assign(K, DEF, typeof o === 'object' ? o : {});
  S = { ctx, off: o === false || o === 0, src: new Map() };
}
const enabled = () => !!S && !S.off;
const scaleOf = () => (+K.lodScale > 0 ? +K.lodScale : 1);

export function frame(f) {
  if (!enabled()) return 1;
  S.view = null;
  S.probe =
    !!f?.cam &&
    f.cam.shotId == null &&
    !!((f.skipPost && !S.ctx.renderer?.refSample) || S.ctx.world.light?.state?.metering);
  return scaleOf();
}
export const dispose = () => {
  S?.dispose?.();
  S = null;
};

export function keep(list) {
  if (!enabled()) return;
  for (const d of list) {
    const s = d.it.dense?.solid;
    if (s?.vb && s.xb) S.src.set(d.it, { vb: s.vb, xb: s.xb, nv: s.nv });
  }
}

function arena(size) {
  const free = [[0, size]];
  return {
    used: 0,
    size,
    get(n, min = 0) {
      for (let i = 0; i < free.length; i++) {
        const f = free[i],
          a = Math.max(f[0], min),
          end = f[0] + f[1];
        if (end - a < n) continue;
        const pre = a - f[0],
          post = end - a - n;
        free.splice(i, 1, ...(pre ? [[f[0], pre]] : []), ...(post ? [[a + n, post]] : []));
        this.used += n;
        return a;
      }
      return -1;
    },
    put(a, n) {
      this.used -= n;
      let i = 0;
      while (i < free.length && free[i][0] < a) i++;
      free.splice(i, 0, [a, n]);
      if (i + 1 < free.length && free[i][0] + free[i][1] === free[i + 1][0]) {
        free[i][1] += free[i + 1][1];
        free.splice(i + 1, 1);
      }
      if (i > 0 && free[i - 1][0] + free[i - 1][1] === free[i][0]) {
        free[i - 1][1] += free[i][1];
        free.splice(i, 1);
      }
    },
  };
}

export function attach(L, r, list, vb, xb) {
  if (!S) return;
  const W = S.ctx.world;
  (W.tunables ||= {}).finewood = K;
  const stats = {
    items: 0,
    tiles: 0,
    drawn: 0,
    resident: 0,
    mb: 0,
    buildMs: 0,
    built: 0,
    pending: 0,
    workers: 0,
    restMs: 0,
    error: '',
  };
  W.finewood = { stats, params: K, dispose };
  if (S.off) return;
  try {
    setup(L, r, list, vb, xb, stats);
  } catch (e) {
    stats.error = String(e?.message || e);
    console.warn('[finewood] ' + (e?.stack || e));
  }
}

const bared = (o) => o.it.kind === 'log' && o.it.form === 'short' && o.it.seed === 7;
function setup(L, r, list, hvb, hxb, stats) {
  const st = S,
    ctx = S.ctx,
    W = ctx.world,
    dev = r.device,
    F = ctx.film || W.film;
  const sun = [...(F.sunDir || F.layout?.sun?.dir || r.sun?.dir || [0.8, 0.12, -0.5])];
  const objs = [],
    owned = [];
  for (const d of list) {
    const s = S.src.get(d.it);
    if (!s) continue;
    const so = d.it.dense.solid;
    objs.push({
      id: objs.length,
      d,
      it: d.it,
      s,
      lo: so.lo,
      hi: so.hi,
      state: 0,
      tiles: null,
      base: d.cut,
      mode: 0,
      tris: 0,
      draws: [],
      restN: 0,
      homes: [],
      kb: 0,
    });
  }
  for (const o of objs) o.kb = o.it.kind === 'log' && !bared(o) ? 4096 : o.d.part === 'dead' ? 8192 : 0;
  S.src.clear();
  if (!objs.length) return;
  stats.items = objs.length;
  const mk = (size, usage, label) => {
    const b = dev.createBuffer({ size: Math.max(16, size), usage: usage | GPUBufferUsage.COPY_DST, label });
    owned.push(b);
    return b;
  };
  const fail = (o, e) => {
    stats.error = String(e?.message || e);
    console.warn('[finewood] ' + (e?.stack || e));
    if (o) o.state = -1;
  };
  const srcOf = (o) => {
    const it = o.it,
      s = it.seat;
    return {
      vb: o.s.vb,
      xb: o.s.xb,
      nv: o.s.nv,
      I: (o.I ||= leafIndices(o.d.h)),
      kind: it.kind,
      part: o.d.part,
      seat: { x: s.x, y: s.y, z: s.z, s: s.s, c: s.c, sn: s.sn },
      cols: (it.info?.colliders || []).map((c) => ({ a: [...c.a], b: [...c.b], r: c.r })),
      sun,
      seed: (it.seed || 1) + o.id * 13,
      off: o.d.off,
      bared: bared(o),
    };
  };
  const inView = (v, c, rad) => {
    if (v.planes) for (const p of v.planes) if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] < -rad) return false;
    return true;
  };
  const boxDist = (e, o) =>
    Math.hypot(
      Math.max(o.lo[0] - e[0], 0, e[0] - o.hi[0]),
      Math.max(o.lo[1] - e[1], 0, e[1] - o.hi[1]),
      Math.max(o.lo[2] - e[2], 0, e[2] - o.hi[2]),
    );
  const workers = [];
  let fieldsP = null,
    dead = false;
  const spawn = () => {
    try {
      if (typeof Worker === 'undefined' || ctx.options?.noWorkers) return null;
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }),
        pend = new Map();
      let id = 0;
      const Wk = {
        load: 0,
        objs: new Map(),
        call: (m) =>
          new Promise((res, rej) => {
            if (Wk.dead) return rej(new Error('worker gone'));
            pend.set(++id, { res, rej });
            Wk.load++;
            w.postMessage({ ...m, id });
          }),
        end: () => {
          Wk.dead = true;
          w.terminate();
        },
      };
      const take = (e) => {
        const p = pend.get(e.data.id);
        if (!p) return;
        pend.delete(e.data.id);
        Wk.load--;
        e.data.error ? p.rej(new Error(e.data.error)) : p.res(e.data.r);
      };
      w.onmessage = (e) => {
        const q = W.rest?.quiet;
        if (q) q.then(() => take(e));
        else take(e);
      };
      w.onerror = (e) => {
        e.preventDefault?.();
        Wk.dead = true;
        for (const p of pend.values()) p.rej(new Error(e.message || 'worker failed'));
        pend.clear();
      };
      return Wk;
    } catch {
      return null;
    }
  };
  const crew = () => {
    if (!workers.length && !dead) {
      const n = (globalThis.navigator?.hardwareConcurrency || 4) > 12 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const w = spawn();
        if (w) workers.push(w);
      }
      stats.workers = workers.length;
      if (!workers.length) dead = true;
    }
    return workers;
  };
  const getFields = () =>
    (fieldsP ||= crew()[0]
      .call({ op: 'fields' })
      .then((f) => {
        setFields(f);
        for (const w of workers.slice(1)) w.call({ op: 'set', f }).catch(() => {});
        return f;
      }));
  st.dispose = () => {
    if (st.gone) return;
    st.gone = true;
    for (const [rw, f] of [
      [W.restWork, rest],
      [W.restEnd, restEnd],
    ]) {
      const at = rw ? rw.indexOf(f) : -1;
      if (at >= 0) rw.splice(at, 1);
    }
    wake();
    for (const w of workers) w.end();
    for (const b of owned) b.destroy();
    workers.length = owned.length = 0;
    for (const o of objs) {
      o.d.cut = o.base;
      o.s = o.tiles = o.I = null;
      o.draws.length = 0;
    }
  };
  let pool = null;
  const getPool = () => {
    if (pool) return pool;
    const nv = Math.floor((K.pool * 1e6) / 96),
      ni = nv * 6;
    pool = {
      vb: mk(nv * VS, GPUBufferUsage.VERTEX, 'fineV'),
      xb: mk(nv * XS, GPUBufferUsage.VERTEX, 'fineX'),
      ib: mk(ni * 4, GPUBufferUsage.INDEX, 'fineI'),
      va: arena(nv),
      ia: arena(ni),
    };
    stats.mb = +((nv * 96) / 1e6).toFixed(1);
    return pool;
  };
  const filmViews = [];
  for (const s of L.shots(13))
    for (const q of s.views) filmViews.push({ v: L.shotView(q, s.id, 1, 1.1), k: q.ty / 540 });
  const nearOf = (e, o) => {
    const P = o.pts;
    let m = 1e18;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i] - e[0],
        y = P[i + 1] - e[1],
        z = P[i + 2] - e[2],
        d = x * x + y * y + z * z;
      if (d < m) m = d;
    }
    return Math.sqrt(m);
  };
  for (const o of objs) {
    const Fv = new Float32Array(o.s.vb, 0, o.s.nv * 10),
      cells = new Set(),
      pts = [],
      y0 = o.it.seat?.y ?? o.lo[1];
    for (let i = 0; i < o.s.nv; i++) {
      const x = Fv[i * 10],
        y = Fv[i * 10 + 1],
        z = Fv[i * 10 + 2];
      if (o.it.kind !== 'log' && (y - y0 > 4.2 || y - y0 < -0.25)) continue;
      const key =
        (Math.floor((x - o.lo[0]) / 0.12) * 1024 + Math.floor((y - o.lo[1]) / 0.12)) * 1024 +
        Math.floor((z - o.lo[2]) / 0.12);
      if (!cells.has(key)) {
        cells.add(key);
        pts.push(x, y, z);
      }
    }
    o.pts = Float32Array.from(pts.length ? pts : o.d.c);
    o.seen = 1;
    o.held = [];
    for (const { v, k } of filmViews) {
      if (!inView(v, o.d.c, o.d.r) || boxDist(v.eye, o) * k > 0.02) continue;
      const d = nearOf(v.eye, o);
      o.seen = Math.min(o.seen, d * k);
      if (d * k < 0.02) o.held.push({ e: v.eye, lim: d * k * 0.95, d });
    }
  }
  const limitOf = (o, v) => {
    const full = +K.reach;
    if (o.seen * 0.95 >= full) return o.seen * 0.95;
    if (v.shot != null) return o.seen * 0.95;
    let lim = 1;
    for (const h of o.held) {
      if (h.lim >= full) continue;
      const away = Math.max(0, Math.hypot(v.eye[0] - h.e[0], v.eye[1] - h.e[1], v.eye[2] - h.e[2]) - 0.3),
        u = Math.min(1, away / Math.max(1, h.d * 0.2));
      lim = Math.min(lim, h.lim + (full - h.lim) * u * u * (3 - 2 * u));
    }
    return lim;
  };
  const resident = new Set();
  let clock = 1;
  const evict = (e) => {
    pool.va.put(e.v, e.nv);
    pool.ia.put(e.i, e.ni);
    resident.delete(e);
    if (e.T.res[e.level] === e) e.T.res[e.level] = null;
    if (e.T.cur === e) e.T.cur = null;
  };
  const store = (o, T, level, m) => {
    const P = getPool(),
      ni = m.I.length;
    if (!ni) return (T.res[level] = { empty: true, level, tris: 0, T });
    let v, i;
    for (;;) {
      v = P.va.get(m.nv, o.d.off);
      i = v < 0 ? -1 : P.ia.get(ni);
      if (v >= 0 && i >= 0) break;
      if (v >= 0) P.va.put(v, m.nv);
      let old = null;
      for (const e of resident)
        if (
          !(stillKey && e.T.cur === e) &&
          (e.used < clock - (exact() || resting ? 0 : 1) || (e.used < clock && e.T.want < 0 && e.T.cur !== e)) &&
          (!old || e.used < old.used)
        )
          old = e;
      if (!old) return null;
      evict(old);
    }
    dev.queue.writeBuffer(P.vb, v * VS, m.vb, 0, m.nv * VS);
    dev.queue.writeBuffer(P.xb, v * XS, m.xb, 0, m.nv * XS);
    dev.queue.writeBuffer(P.ib, i * 4, m.I.buffer, m.I.byteOffset, ni * 4);
    const e = { v, i, nv: m.nv, ni, tris: ni / 3, runs: m.runs, level, T, used: clock };
    resident.add(e);
    T.res[level] = e;
    stats.built++;
    return e;
  };
  const exact = () => !!ctx.options?.capture;
  let host = null;
  const adopt = (o, p) => {
    if (o.state === 2) return;
    o.tiles = p.tiles.map((t, i) => ({
      ...t,
      i,
      o,
      res: [null, null, null, null],
      want: -1,
      busy: -1,
      cur: null,
      held: -1,
    }));
    o.rest = p.rest;
    o.state = 2;
    let n = p.rest.length;
    for (const t of o.tiles) n += t.idx.length;
    o.cpu = new Uint32Array(Math.max(3, n));
    o.ib = mk(n * 4, GPUBufferUsage.INDEX, 'fineRest');
    o.sig = '';
  };
  let sending = Promise.resolve();
  const turnOf = () => (sending = sending.then(() => new Promise((ok) => setTimeout(ok, 8))));
  const home = (o, w) => {
    let p = w.objs.get(o.id);
    if (!p) {
      p = getFields()
        .then(turnOf)
        .then(() => w.call({ op: 'prep', obj: o.id, src: srcOf(o) }));
      w.objs.set(o.id, p);
      o.homes.push(w);
      p.then(
        () => {
          (o.homed ||= new Set()).add(w);
          wake();
        },
        () => wake(),
      );
    }
    return p;
  };
  const ensure = (o) => {
    if (o.state < 0) return false;
    if (exact() || !crew().length) {
      if (!o.local) {
        const t0 = performance.now();
        try {
          host ||= makeHost();
          adopt(o, host.prep(o.id, srcOf(o)));
          o.local = true;
        } catch (e) {
          fail(o, e);
          return false;
        }
        stats.buildMs += Math.round(performance.now() - t0);
      }
      return true;
    }
    if (o.state === 2) return true;
    if (o.state === 0) {
      o.state = 1;
      const t0 = performance.now(),
        ws = workers
          .slice()
          .sort((a, b) => a.objs.size - b.objs.size)
          .slice(0, 3);
      for (const w of ws)
        home(o, w).then(
          (p) => {
            if (o.state === 1) stats.buildMs += Math.round(performance.now() - t0);
            adopt(o, p);
            pump();
          },
          (e) => {
            fail(o, e);
            wake();
          },
        );
    }
    return false;
  };
  const request = (o, T, level) => {
    if (T.res[level]) return T.res[level];
    if (exact() || !workers.length) {
      const t0 = performance.now();
      try {
        const e = store(o, T, level, host.tile(o.id, T.i, level));
        stats.buildMs += Math.round(performance.now() - t0);
        return e;
      } catch (e) {
        fail(o, e);
        return null;
      }
    }
    if (T.busy >= 0 || (T.full > clock && !resting)) return null;
    let w = null;
    for (const h of o.homes) if (o.homed?.has(h) && h.load < 2 && (!w || h.load < w.load)) w = h;
    if (!w) {
      if (o.homes.length < workers.length) {
        const f = workers.find((h) => !h.objs.has(o.id));
        if (f) home(o, f).then(pump, (e) => fail(o, e));
      }
      return null;
    }
    T.busy = level;
    stats.pending++;
    const t0 = performance.now();
    w.call({ op: 'tile', obj: o.id, t: T.i, level }).then(
      (m) => {
        T.busy = -1;
        stats.pending--;
        stats.buildMs += Math.round(performance.now() - t0);
        if (st.gone) return;
        if (store(o, T, level, m)) pump();
        else {
          T.full = clock + 30;
          T.lost = resting;
        }
        wake();
      },
      (e) => {
        T.busy = -1;
        stats.pending--;
        fail(o, e);
        wake();
      },
    );
    return null;
  };
  let queue = [],
    resting = false,
    wakers = [];
  const wake = () => {
    const L = wakers;
    wakers = [];
    for (const f of L) f();
  };
  const pump = () => {
    if (st.gone) return;
    if (resting) {
      for (const T of queue) if (T.want > -1 && !T.res[T.want] && !T.lost && T.o.state === 2) request(T.o, T, T.want);
      return;
    }
    for (const T of queue) if (T.want > -1 && T.want < NL - 1 && !T.res.some(Boolean)) request(T.o, T, NL - 1);
    for (const T of queue) if (T.want > -1 && !T.res[T.want]) request(T.o, T, T.want);
  };
  const NL = LEVELS.length - 1;
  const levelAt = (want) => {
    for (let l = 0; l < NL; l++) if (LEVELS[l] * 1.3 >= want) return l;
    return NL - 1;
  };
  const est = (T, l) =>
    (T.idx.length / 3) * 0.9 +
    (T.area / (LEVELS[l] * LEVELS[l])) * (T.o.d.part === 'dead' ? (l ? 3.6 : 2.4) : 3.0) +
    1500;
  let plan = null,
    lastKey = '',
    kk = 1,
    stillKey = '';
  const seenNow = new Set();
  function makePlan(v, still = false) {
    const scale = (L.height() / 1080) * scaleOf(),
      ex = exact(),
      fix = ex || still,
      waits = [];
    const k0 = L.params.err > 0 ? Math.max(0.5, Math.min(2, L.params.err)) : 0.5;
    const act = [],
      on = new Set();
    for (const o of objs) {
      if (o.state < 0 || !inView(v, o.d.c, o.d.r)) continue;
      const lim = limitOf(o, v),
        R = (o.R = Math.min(+K.reach, lim));
      const ahead = !fix && v.shot == null && o.state === 0 ? 2.5 : 1;
      const G = Math.min(R + (0.4 / v.ppu) * scale, lim * 1.02);
      if ((boxDist(v.eye, o) / v.ppu) * scale > G * ahead) continue;
      const near = (nearOf(v.eye, o) / v.ppu) * scale;
      if (near >= G) {
        if (near < G * ahead) ensure(o);
        continue;
      }
      if (!ensure(o)) {
        if (o.state === 1) waits.push(o);
        continue;
      }
      let any = false;
      for (const T of o.tiles) {
        const d = Math.hypot(T.c[0] - v.eye[0], T.c[1] - v.eye[1], T.c[2] - v.eye[2]);
        T.m = (Math.max(0.25, d - T.r * 0.5) / v.ppu) * scale;
        T.m0 = (Math.max(0, d - T.r - 0.1) / v.ppu) * scale;
        T.vis = inView(v, T.c, T.r + 0.2);
        T.want = -1;
        if (T.m0 < R && (T.vis || (!fix && inView(v, T.c, T.r + d * 0.15)))) {
          act.push(T);
          if (T.vis) any = true;
        }
      }
      if (any) on.add(o);
    }
    const use = act.filter((T) => on.has(T.o));
    const cap = K.cap,
      cost = (k) => {
        let s = 0;
        for (const T of use) if (T.vis) s += est(T, levelAt(T.m * K.px * k));
        return s;
      };
    let k = k0;
    if (cost(k) > cap) {
      let hi = k;
      for (let i = 0; i < 16 && cost(hi) > cap; i++) {
        k = hi;
        hi *= 1.25;
      }
      for (let i = 0; i < 5; i++) {
        const m = (k + hi) / 2;
        if (cost(m) > cap) k = m;
        else hi = m;
      }
      k = hi;
    }
    if (still) kk = k;
    else if (!ex) {
      kk = k > kk || kk < k * 1.03 ? k : Math.max(k, kk * 0.9);
      k = kk;
    }
    for (const T of use) {
      const want = T.m * K.px * k;
      let l = levelAt(want);
      if (!fix && T.held >= 0 && l > T.held && levelAt(want * 0.95) <= T.held) l = T.held;
      T.want = T.held = l;
      T.edge = want;
    }
    use.sort((a, b) => b.vis - a.vis || a.m - b.m || a.o.id - b.o.id || a.i - b.i);
    for (const T of use)
      for (const e of T.res)
        if (e && !e.empty)
          e.used = e.level === T.want || (!fix && !T.res[T.want]) ? clock : Math.min(e.used, clock - 2);
    for (const o of on) for (const T of o.tiles) T.cur = null;
    for (const e of resident)
      if (!on.has(e.T.o)) {
        e.T.want = -1;
        e.T.cur = null;
      }
    for (const o of on) o.missing = 0;
    if (!ex) {
      queue = use;
      pump();
    }
    for (const T of use) {
      let e = ex ? request(T.o, T, T.want) : T.res[T.want];
      if (!e) {
        for (let d = 1; d < NL && !e; d++) e = T.res[T.want + d] || T.res[T.want - d] || null;
      }
      if (e) {
        T.cur = e;
        if (!e.empty) e.used = clock;
      } else if (T.vis) T.o.missing++;
    }
    if (still && !ex) {
      for (const o of objs) {
        o.shown = on.has(o) ? 1 : 0;
        o.wait = 0;
        o.fade = 1;
      }
    } else if (!ex) {
      const now = performance.now();
      for (const o of [...on]) {
        if (!o.shown) {
          o.wait ||= now;
          if (o.missing && now - o.wait < 1500) {
            on.delete(o);
            continue;
          }
          o.shown = now - o.wait > 120 ? now : 1;
        }
        o.fade = o.shown > 1 ? Math.min(1, (now - o.shown) / 350) : 1;
      }
      for (const o of objs)
        if (!on.has(o)) {
          o.shown = 0;
          if (!act.some((T) => T.o === o)) o.wait = 0;
        }
    } else for (const o of on) o.fade = 1;
    return { on, use, waits };
  }
  const keyOf = (v) =>
    v.eye[0] +
    ',' +
    v.eye[1] +
    ',' +
    v.eye[2] +
    ',' +
    v.ppu +
    ',' +
    (v.planes ? v.planes[0][0] + v.planes[1][2] : 0) +
    ',' +
    K.px +
    ',' +
    K.reach +
    ',' +
    K.cap +
    ',' +
    K.lodScale +
    ',' +
    L.params.err;
  let turn = 0,
    restKey = '';
  const hold = (v) => {
    clock++;
    plan = makePlan(v, true);
    lastKey = restKey = keyOf(v);
    stillKey = plan.waits.length || plan.use.some((T) => !T.res[T.want] && !T.lost) ? '' : lastKey;
    seenNow.clear();
  };
  const restEnd = () => {
    const v = st.view;
    if (!v || st.gone || exact() || !(K.on > 0)) return;
    try {
      hold(v);
    } catch (e) {
      fail(null, e);
    }
  };
  async function rest() {
    const v = st.view;
    if (!v || st.gone || exact() || !(K.on > 0)) return;
    const key = keyOf(v);
    const me = ++turn,
      t0 = performance.now(),
      end = t0 + 2500;
    const next = () =>
      new Promise((ok) => {
        const t = setTimeout(ok, Math.max(0, Math.min(200, end - performance.now())));
        wakers.push(() => {
          clearTimeout(t);
          ok();
        });
      });
    resting = true;
    stillKey = '';
    restKey = key;
    wake();
    try {
      for (const o of objs) if (o.tiles) for (const T of o.tiles) T.lost = false;
      for (;;) {
        clock++;
        const p = (plan = makePlan(v, true));
        lastKey = key;
        const open =
          p.waits.length > 0 ||
          p.use.some(
            (T) => !T.res[T.want] && !T.lost && T.o.state === 2 && (T.busy >= 0 || T.o.homes.some((w) => !w.dead)),
          );
        if (!open || performance.now() >= end) break;
        await next();
        if (st.gone || me !== turn) return;
        if (!resting) return;
      }
    } catch (e) {
      fail(null, e);
    } finally {
      if (me === turn) {
        resting = false;
        stats.restMs = Math.round(performance.now() - t0);
        if (!st.gone && st.view && keyOf(st.view) === key)
          try {
            hold(v);
          } catch (e) {
            fail(null, e);
          }
      }
    }
  }
  const report = () => {
    let t = 0,
      n = 0;
    for (const o of objs)
      if (o.mode === 1) {
        t += o.tris;
        n += o.draws.length;
      }
    stats.drawn = t;
    stats.tiles = n;
    stats.resident = resident.size;
    L.report('finewood', { drawn: 0, held: t, clusters: 0, draws: 0, source: 0, mb: stats.mb, buildMs: stats.buildMs });
  };
  function update(o, v) {
    if (!(K.on > 0) || !v.ppu || v.wide || st.probe || st.gone) return 0;
    st.view ||= v;
    const key = keyOf(v);
    if (key !== stillKey) stillKey = '';
    if (key !== restKey) {
      restKey = '';
      if (resting) {
        resting = false;
        plan = null;
        wake();
      }
    }
    if (!plan || key !== lastKey || (seenNow.has(o) && !exact() && !stillKey && !resting)) {
      clock++;
      seenNow.clear();
      lastKey = key;
      plan = makePlan(v, !!restKey);
    }
    seenNow.add(o);
    if (!plan.on.has(o) || o.state < 0) return 0;
    o.draws.length = 0;
    o.tris = 0;
    o.nd = 0;
    let sig = '';
    for (const T of o.tiles) {
      const e = T.cur;
      if (e && !e.empty && T.vis) {
        o.draws.push(e);
        o.tris += e.tris;
        o.nd += e.runs.length;
      }
      sig += e ? 'x' : T.vis ? 'o' : '.';
    }
    if (!o.draws.length) return 0;
    if (sig !== o.sig) {
      o.sig = sig;
      let n = 0;
      const off = o.d.off,
        put = (A) => {
          for (let i = 0; i < A.length; i++) o.cpu[n++] = A[i] + off;
        };
      put(o.rest);
      for (const T of o.tiles) if (!T.cur && T.vis) put(T.idx);
      o.restN = n;
      if (n) dev.queue.writeBuffer(o.ib, 0, o.cpu, 0, n);
    }
    return 1;
  }
  const code = (e) => {
    const T = e.T;
    let m = 0;
    if (e.level < NL - 1) {
      const hi = LEVELS[e.level] * 1.3,
        lo = e.level ? LEVELS[e.level - 1] * 1.3 : hi * 0.62;
      m = Math.min(1, Math.max(0, ((T.edge - lo) / (hi - lo)) * 1.6 - 0.6));
    }
    return (
      256 +
      Math.round(Math.min(T.o.R, 0.1) * 64000) * 16384 +
      T.o.kb +
      Math.round((T.o.fade ?? 1) * 63) * 64 +
      Math.round(m * 63)
    );
  };
  for (const o of objs) {
    const base = o.base,
      d = o.d;
    d.cut = {
      h: base.h,
      get n() {
        return o.mode === 1 ? o.tris * 3 + o.restN : base.n;
      },
      get tris() {
        return o.mode === 1 ? o.tris + o.restN / 3 : base.tris;
      },
      get clusters() {
        return o.mode === 1 ? o.draws.length : base.clusters;
      },
      get culled() {
        return o.mode === 1 ? 0 : base.culled;
      },
      get runs() {
        return o.mode === 1 ? null : base.runs;
      },
      get sel() {
        return base.sel;
      },
      update(v, opt = {}) {
        let m = 0;
        try {
          m = update(o, v);
        } catch (e) {
          fail(o, e);
          m = 0;
        }
        const was = o.mode;
        if (m === 1 && !was) base.clear();
        o.mode = m;
        o.dbg = !!opt.debug;
        if (m !== 1) {
          o.tris = 0;
          o.draws.length = 0;
          base.update(v, opt);
        }
        if (o.mode || was) report();
        return d.cut;
      },
      clear() {
        if (o.mode) {
          o.mode = 0;
          o.tris = 0;
          o.draws.length = 0;
          report();
        }
        base.clear();
      },
      draw(p, ...a) {
        if (o.mode !== 1) return base.draw(p, ...a);
        if (o.restN) {
          p.setIndexBuffer(o.ib, 'uint32');
          p.drawIndexed(o.restN, 1, 0, 0, o.dbg ? 6 : 0);
        }
        p.setIndexBuffer(pool.ib, 'uint32');
        for (const e of o.draws)
          for (const R of e.runs) {
            const at = e.v + R[0] - d.off;
            p.setVertexBuffer(0, pool.vb, at * VS);
            p.setVertexBuffer(1, pool.xb, at * XS);
            p.drawIndexed(R[3], 1, e.i + R[2], 0, o.dbg ? e.level + 1 : code(e));
          }
        p.setVertexBuffer(0, hvb);
        p.setVertexBuffer(1, hxb);
      },
    };
  }
  (W.restWork ||= []).push(rest);
  (W.restEnd ||= []).push(restEnd);
  L.report('finewood', { source: 0, drawn: 0, items: objs.length });
}
