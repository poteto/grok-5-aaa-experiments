import { __fitIn, spent } from './fit-twin-4.js';
const G = globalThis;
const ROOT = new URL('.', import.meta.url).href;
const reg = () => G.__streamRegs?.[ROOT] || G.__streamReg;
const api = () => reg()?.api || G.__stream;
const NONE = [];
let mounting = null;
let current = null;
const idle = () => Promise.resolve();
const expose = () => {
  const S = api();
  if (S && !S.prepare) S.prepare = (t) => (current?.stream ? current.stream.prepare(t) : idle());
  if (S && !S.measure) S.measure = (o) => (current?.stream ? current.stream.measure(o) : Promise.resolve({}));
};
expose();
/*                                                                                               */
export async function hookMount(mount, canvas, options = {}) {
  const M = (mounting = { capture: !!options?.capture, eng: null });
  let ctl;
  try {
    ctl = await mount(canvas, options);
  } finally {
    if (mounting === M) mounting = null;
  }
  const eng = ctl?.engine?.stream ? ctl.engine : M.eng;
  if (!__fitIn) {
    if (M.eng) spent(M.eng);
  }
  expose();
  if (ctl) ctl.prepareStream = eng?.stream ? (t) => eng.stream.prepare(t) : idle;
  if (ctl && eng?.stream) {
    if ((await eng.stream.mounted()) && options?.autoplay === false) ctl.renderFrame?.();
    const s0 = ctl.stats;
    if (s0)
      ctl.stats = function (...a) {
        const r = s0.apply(this, a);
        return r && typeof r === 'object' ? { ...r, stream: eng.stream.stats() } : r;
      };
  }
  return ctl;
}
const cfgOf = (eng, opts) => ({
  ...(reg()?.opts || {}),
  ...(eng.config?.stream || {}),
  ...(G.__cfg?.config?.stream || {}),
  ...(G.__cfg?.stream || {}),
  ...opts,
});
/*                                                 */
export function coreFor(device, materials) {
  const sb = materials?.__texkit?.sb;
  const own = materials?.__streamCore || sb?.core || sb?.streamCore;
  if (own) return own;
  if (sb || materials?.__texkit) return null;
  if (reg()?.live !== undefined && reg()?.api) return reg().live?.core || null;
  const all = G.__streamCores,
    hit = all && device && (typeof all.get === 'function' ? all.get(device) : null);
  if (hit) return hit;
  const c = G.__streamCore;
  if (!c) return null;
  return !device || !c.device || c.device === device ? c : null;
}
const list = (k) => (!k ? NONE : Array.isArray(k) ? k : Array.from(k));
const same = (a, b) => a === b || (a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2]);
const sameView = (v, t, c, free) =>
  !!v &&
  v.t === t &&
  v.free === free &&
  v.fov === c.fovY &&
  same(v.pos, c.position) &&
  same(v.tgt, c.target) &&
  same(v.up, c.up);
const viewOf = (t, c, free) => ({
  t,
  free,
  fov: c.fovY,
  pos: [...c.position],
  tgt: [...c.target],
  up: c.up && [...c.up],
});
const copyCam = (c) => ({ ...c, position: [...c.position], target: [...c.target], up: c.up && [...c.up] });
/* 
                                                                                              
                                                                                              
 */
export function hookEngine(eng, opts = {}) {
  if (!eng || eng.stream) return eng;
  const B = opts.bridge || eng.__txh || {};
  if ('__txh' in eng) delete eng.__txh;
  const core = opts.core || coreFor(B.device || opts.device, B.materials);
  if (!core) return eng;
  const { bridge, core: _, device: _d, ...rest } = opts;
  const cfg = cfgOf(eng, rest),
    M = mounting;
  if (cfg.host === false) return eng;
  const E = {
    render: eng.render,
    read: eng.read,
    reset: eng.reset,
    resize: eng.resize,
    settle: eng.settle,
    setDebug: eng.setDebug,
    dispose: eng.dispose,
    counters: eng.counters,
  };
  const readyOf = Object.getOwnPropertyDescriptor(eng, 'ready');
  const film = eng.film,
    shots = film.shots || [];
  const idOf = (i) => shots[i]?.id ?? i;
  const lead = cfg.lead ?? 1,
    learnOn = cfg.prefetch !== false && lead > 0 && shots.length > 1 && !(M?.capture && !cfg.learnInCapture);
  const H = { fromWarm: 0, lazy: 0, probes: 0, applied: 0, learned: 0, learnMs: 0, ahead: 0, errors: 0 };
  let warmed = 0,
    dead = false,
    warm = cfg.warm !== false,
    capture = !!(cfg.capture ?? M?.capture),
    aspect = 16 / 9,
    exact = null,
    dbg = !!cfg.debug;
  const fail = (e) => {
    if (!H.errors++ && !dead) console.error('stream host: ' + (e?.stack || e));
  };
  const probe = B.probe
    ? (t, c, free) => B.probe(t, c, free)
    : async (t, c, free) => {
        E.reset();
        await E.render(t, c, null, false, free);
        E.reset();
      };
  const Q = core.q;
  async function ask(t, c, free, q) {
    H.probes++;
    await core.beginFeedback(q);
    try {
      await probe(t, c, free);
    } catch (e) {
      try {
        await core.endFeedback();
      } catch {}
      throw e;
    }
    return list(await core.endFeedback());
  }
  const filled = (t, c, free, q) => sameView(exact, t, c, free) && Q.same(exact.q, q);
  async function fill(t, c, free, q = Q.want(t)) {
    Q.set(q);
    if (filled(t, c, free, q)) return;
    const v = viewOf(t, c, free);
    v.q = q;
    exact = null;
    const keys = await ask(t, c, free);
    await hold(keys);
    cur = film.shotIndexAt(t);
    H.applied++;
    exact = v;
  }
  let chain = Promise.resolve(),
    busy = 0;
  function later(fn) {
    busy++;
    const p = chain.then(() => (dead ? undefined : fn()));
    chain = p.catch(fail).then(() => {
      busy--;
    });
    return p;
  }
  const inOrder = (fn) => (busy && (capture || !B.probe) ? later(fn) : fn());
  const known = new Map();
  const seen = new Set();
  const learnedQ = new Map();
  let tries = 0,
    triedAt = -9;
  const planQ = (i) => {
    const u = probeAt(i);
    return Q.plan(u, lastT < 0 ? undefined : u < lastT ? lastT - film.duration : lastT);
  };
  const remember = (i, keys, q) => {
    seen.add(i);
    known.set(i, keys);
    learnedQ.set(i, q.detail);
    try {
      core.remember?.(idOf(i), keys);
    } catch (e) {
      fail(e);
    }
  };
  const recall = (i) => {
    let k = known.get(i);
    if (!k) {
      try {
        k = list(core.recall?.(idOf(i)));
      } catch {
        k = NONE;
      }
      known.set(i, k);
    }
    return k;
  };
  const start = cfg.learnAt ?? 0.05;
  let cur = -1,
    lo = 0,
    opened = null;
  const quick = !!core.takesAhead;
  async function hold(keys) {
    exact = null;
    await core.apply(keys, { exact: true, ahead: NONE });
    if (!capture && !quick) await core.apply(keys, { exact: false, ahead: NONE });
  }
  const interior = B.interior ?? (idOf(0) === 'wide' && idOf(1) === 'work' && idOf(2) === 'work2');
  const firstAt = () => film.shotIndexAt(cfg.first ?? (opened > 0 ? opened : interior && film.duration > 4 ? 4 : 0));
  const late = !!M && cfg.learnLate !== false,
    learning = learnOn && cfg.learn !== false;
  const caught = new Map();
  const probeAt = (i) => {
    const s = shots[i];
    return s.start + Math.min(start, (s.end - s.start) / 2);
  };
  function around(i, draw, begun, q = planQ(i)) {
    if (!begun) core.beginFeedback(q);
    let r;
    try {
      r = draw();
    } catch (e) {
      Promise.resolve(core.endFeedback()).catch(() => {});
      throw e;
    }
    let j;
    try {
      j = Promise.resolve(core.endFeedback());
    } catch (e) {
      j = Promise.reject(e);
    }
    caught.set(
      i,
      j.then((k) => {
        remember(i, list(k), q);
        H.learned++;
      }, fail),
    );
    return r;
  }
  function warmDraw(t, c, target, profile, free) {
    if (quick && late && learning && !profile && cfg.fromWarm !== false) {
      const i = film.shotIndexAt(t);
      if (!caught.has(i) && i >= firstAt() && t - shots[i].start < 0.2) {
        let on = false;
        const q = planQ(i);
        try {
          core.beginFeedback(q);
          on = true;
        } catch (e) {
          fail(e);
        }
        if (on) {
          H.fromWarm++;
          return around(i, () => E.render(t, c, target, profile, free), true, q);
        }
      }
    }
    return E.render(t, c, target, profile, free);
  }
  async function learn() {
    const t0 = performance.now(),
      a = B.aspect?.() || aspect;
    const first = (lo = firstAt());
    const eager = cfg.learnAll || !quick || !B.probe;
    for (let i = lo; i < shots.length && !dead; i++) {
      const s = shots[i],
        t = s.start + Math.min(start, (s.end - s.start) / 2);
      if (__fitIn) {
        if ((s.end ?? s.start + s.duration) <= 4 + 1e-6 || s.start >= 14 - 1e-6) continue;
      }
      if (caught.has(i) || (!eager && (i !== first || cfg.prime === false))) continue;
      const c = camAt(t, a);
      if (quick && B.probe) {
        H.probes++;
        Promise.resolve(around(i, () => probe(t, c, false))).catch(fail);
      } else {
        const q = planQ(i);
        remember(i, await ask(t, c, false, q), q);
        H.learned++;
      }
    }
    await Promise.all(caught.values());
    caught.clear();
    const open = known.get(first) || NONE;
    let primed = false;
    if (cfg.prime !== false && !dead && open.length) {
      Q.set(planQ(first));
      await hold(open);
      cur = first;
      primed = film.shotIndexAt(opened ?? 0) === first;
    }
    exact = null;
    E.reset();
    H.learnMs = Math.round(performance.now() - t0);
    return primed;
  }
  const camAt = (t, a) => {
    const c = eng.camAt(t, a);
    return { position: [...c.position], target: [...c.target], up: [...c.up], fovY: c.fovY };
  };
  const perFrame = Math.max(1, +cfg.perFrame || 8),
    maxLead = cfg.maxLead ?? (cfg.lead != null ? lead : 3.5);
  const far = Math.max(lead, maxLead),
    scout = cfg.scout ?? far + 1;
  let dt = 1 / 60,
    lastT = -1,
    begun = -1;
  const cutAfter = (i) => (i + 1 < shots.length ? shots[i + 1].start : film.duration);
  const nextOf = __fitIn
    ? (i) => {
        const j = (i + 1) % shots.length;
        if (
          shots[j] &&
          ((shots[j].end ?? shots[j].start + shots[j].duration) <= 4 + 1e-6 || shots[j].start >= 14 - 1e-6)
        )
          return -1;
        return j;
      }
    : (i) => {
        const j = (i + 1) % shots.length;
        return j;
      };
  const after = (i) => {
    const j = nextOf(i);
    return j < 0 ? -1 : i + 1 < shots.length ? j : lo;
  };
  function learnNext(t, i) {
    if (!learning || !quick || !B.probe || busy) return;
    const j = after(i),
      left = cutAfter(i) - t;
    if (j < 0 || j === i || !(left > 0.2 && left <= scout) || caught.has(j) || seen.has(j)) return;
    seen.add(j);
    H.probes++;
    H.lazy++;
    const u = probeAt(j),
      c = camAt(u, B.aspect?.() || aspect);
    Promise.resolve(around(j, () => B.probe(u, c, false, true))).catch(fail);
  }
  function stale(t, i) {
    const j = after(i),
      left = cutAfter(i) - t;
    if (!learnedQ.has(j) || tries >= 4 || !(left > 0.4 && left <= scout) || Math.abs(t - triedAt) < 0.3) return;
    const d = planQ(j).detail - learnedQ.get(j);
    if (d > (left < 1.2 ? 0.02 : 0.1)) {
      tries++;
      triedAt = t;
      learnedQ.delete(j);
      seen.delete(j);
      caught.delete(j);
    }
  }
  function nextAt(t, i) {
    if (!learnOn) return -1;
    const left = cutAfter(i) - t;
    if (!(left > 0) || left > far) {
      begun = -1;
      return -1;
    }
    const j = after(i);
    if (j < 0) return -1;
    if (begun === j) return j;
    const pace = Math.min(perFrame, Math.max(Q.now().detail < 0 ? 2 : 4, +core.pace?.() || perFrame));
    if (left > Math.min(far, Math.max(lead, ((recall(j).length * 1.4) / pace) * dt + 0.4))) return -1;
    return (begun = j);
  }
  const viaApply = cfg.aheadVia
    ? cfg.aheadVia === 'apply'
    : !(core.takesAhead || core.prefetch || core.setAhead || /\bahead\b/.test(String(core.frame)));
  let sending = false,
    tick = 0;
  function live(t, free) {
    exact = null;
    const i = film.shotIndexAt(t),
      d = t - lastT;
    if (d > 0 && d < 0.1) dt += (Math.max(1 / 120, d) - dt) * 0.1;
    lastT = t;
    if (i !== cur || d < -0.01 || d > 0.5) {
      Q.set(Q.want(t));
      tries = 0;
    }
    if (!free) {
      stale(t, i);
      learnNext(t, i);
    }
    const j = free ? -1 : nextAt(t, i),
      ahead = j < 0 ? NONE : recall(j);
    H.ahead = ahead.length;
    if (i !== cur) {
      if (cur >= 0 && !free && learnOn && cfg.keep !== false && t - shots[i].start < 0.5 && recall(i).length)
        Promise.resolve(core.apply(recall(i), { exact: false, ahead })).catch(fail);
      cur = i;
    }
    core.frame?.({
      t,
      shot: idOf(i),
      shotIndex: i,
      free,
      capture: false,
      ahead,
      next: j < 0 ? null : idOf(j),
      due: ahead.length ? Math.max(1, (cutAfter(i) - t - 0.7) / dt) : 0,
    });
    if (!ahead.length) return;
    if (core.prefetch) core.prefetch(ahead, idOf(j));
    else if (viaApply && !sending && tick++ % 4 === 0) {
      sending = true;
      Promise.resolve(core.apply(recall(i), { exact: false, ahead }))
        .catch(fail)
        .finally(() => {
          sending = false;
        });
    }
  }
  eng.render = (t, c, target, profile, free) => {
    core.h5done?.();
    if (dead) return E.render(t, c, target, profile, free);
    if (warm) {
      if (!target && ++warmed < 400) return warmDraw(t, c, target, profile, free);
      warm = false;
    }
    free = !!free;
    if (target && !capture) {
      if (opened == null) opened = t;
      try {
        if (!busy) live(t, free);
      } catch (e) {
        fail(e);
      }
      return E.render(t, c, target, profile, free);
    }
    if (profile && !capture) return E.render(t, c, target, profile, free);
    capture = true;
    let cam = c,
      q;
    try {
      q = Q.want(t);
    } catch (e) {
      fail(e);
      q = { ...Q.now() };
    }
    const draw = () => {
      try {
        const i = film.shotIndexAt(t);
        if (!Q.same(Q.now(), q)) Q.set(q);
        core.frame?.({ t, shot: idOf(i), shotIndex: i, free, capture: true, ahead: NONE, next: null, q });
      } catch (e) {
        fail(e);
      }
      return E.render(t, cam, target, profile, free);
    };
    if (!busy && filled(t, c, free, q)) return draw();
    cam = copyCam(c);
    const p = later(async () => {
      try {
        await fill(t, cam, free, q);
      } catch (e) {
        fail(e);
      }
      if (!dead) return draw();
    });
    p.catch(() => {});
    return p;
  };
  eng.read = () => (busy ? later(() => E.read()) : E.read());
  eng.reset = () => {
    warm = false;
    return inOrder(() => E.reset());
  };
  eng.resize = (w, h) => {
    aspect = w / h || aspect;
    return inOrder(() => {
      exact = null;
      return E.resize(w, h);
    });
  };
  eng.settle = (t, c) => {
    warm = false;
    const cam = copyCam(c);
    let q;
    try {
      q = Q.want(t);
    } catch (e) {
      fail(e);
    }
    return later(async () => {
      await E.settle(t, cam);
      const a = camAt(t, B.aspect?.() || aspect),
        free = !(same(a.position, cam.position) && same(a.target, cam.target) && a.fovY === cam.fovY);
      try {
        await fill(t, cam, free, q);
      } catch (e) {
        fail(e);
      }
    });
  };
  let byView = false;
  const debug = (on) => {
    dbg = on === undefined ? true : !!on;
    if (core.debug) core.debug(dbg);
    else api()?.debug?.(dbg);
    return dbg;
  };
  eng.setDebug = (v) =>
    inOrder(() => {
      if (v === 'stream') {
        if (!dbg) {
          debug(true);
          byView = true;
        }
        return E.setDebug(null);
      }
      if (byView) {
        byView = false;
        debug(false);
      }
      return E.setDebug(v);
    });
  if (E.counters) eng.counters = () => (busy ? later(() => E.counters()) : E.counters());
  eng.dispose = () => {
    dead = true;
    if (current === eng) current = null;
    return E.dispose();
  };
  if (learning && !late) {
    let job = null;
    Object.defineProperty(eng, 'ready', {
      configurable: true,
      enumerable: true,
      get() {
        const r = readyOf?.get ? readyOf.get.call(eng) : readyOf?.value;
        return (job ||= Promise.resolve(r).then(() => learn().catch(fail)));
      },
    });
  }
  const stats = () => {
    let s = {};
    try {
      s = (reg()?.live && api()?.stats ? api().stats() : core.stats?.()) || {};
    } catch (e) {
      fail(e);
    }
    return { ...s, host: { ...H, capture } };
  };
  eng.stream = {
    core,
    stats,
    debug,
    recall: (id) => recall(shots.findIndex((s, i) => idOf(i) === id)),
    /*                                                                                             */
    prepare: (t = 0) =>
      later(async () => {
        t = Math.min(film.duration, Math.max(0, +t || 0));
        const i = film.shotIndexAt(t),
          k = recall(i);
        Q.set(Q.plan(t));
        /*hitch5s*/ const h5k =
          k.length && t - shots[i].start < 0.5 && !(Q.now().detail > learnedQ.get(i) + 0.1)
            ? k
            : await ask(t, camAt(t, B.aspect?.() || aspect), false);
        if (quick && !capture && core.h5done && lastT >= 0) {
          exact = null;
          await core.apply(h5k, { exact: true, ahead: NONE, sliced: true });
        } else await hold(h5k); /*/hitch5s*/
        cur = i;
      }).catch(fail),
    /*                                                                 */
    measure: ({ step = 0.5, q = 1 } = {}) =>
      later(async () => {
        const mq = (t) =>
          core.q ? { ...core.q.want(t), detail: q, pages: q, user: q, relief: Math.max(0, q) } : undefined;
        const a = B.aspect?.() || aspect,
          lo = firstAt(),
          end = interior && film.duration >= 14 ? 14 : film.duration,
          ids = [];
        for (let i = lo; i < shots.length && shots[i].start < end; i++) ids.push(i);
        const at = (i) => Math.max(probeAt(i), interior ? 4.05 : 0),
          open = [],
          out = {};
        for (const i of ids) open.push(await ask(at(i), camAt(at(i), a), false, mq(at(i))));
        for (const [n, i] of ids.entries()) {
          const next = ids.length > 1 ? open[(n + 1) % ids.length] : NONE,
            stop = Math.min(shots[i].end, end);
          for (let t = at(i); ; t += step) {
            const u = Math.min(t, stop - 0.03),
              k = u === at(i) ? open[n] : await ask(u, camAt(u, a), false, mq(u));
            const got = core.need?.(k.concat(next)) || {};
            for (const s in got) {
              const r = (out[s] ||= ids.map(() => 0));
              r[n] = Math.max(r[n], got[s]);
            }
            if (u >= stop - 0.03) break;
          }
        }
        exact = null;
        E.reset();
        return out;
      }).catch((e) => {
        fail(e);
        return {};
      }),
    idle: () => chain,
    async mounted() {
      warm = false;
      if (!late || !learning) return false;
      try {
        return await later(learn);
      } catch (e) {
        fail(e);
        return false;
      }
    },
  };
  if (M) M.eng = eng;
  current = eng;
  expose();
  return eng;
}
