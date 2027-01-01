import { createSeen, motion as gcMotion } from './xtr-seen.js';
import { cullFor, cullStart } from '../modules/geolod/cull/index.js';
import { watchUniforms, leanTwins } from './xtr-lean.js';
import { createWarmer } from './warmup.js';

export const SAVE = { seen: true, lean: true, fold: true };

function parse(v) {
  if (v === undefined || v === null || v === '') return {};
  if (typeof v === 'object') return v;
  const s = String(v),
    val = (x) => !/^(0|off|false|no)$/i.test(x);
  if (!s.includes(':') && !s.includes('=') && !(s in SAVE)) return { all: val(s) };
  const o = {};
  for (const p of s.split(',').filter(Boolean)) {
    const [k, x = '1'] = p.split(/[:=]/);
    o[k.trim()] = val(x);
  }
  return o;
}

const leanOf = (S, src, later, was, opt) =>
  leanTwins(S.twin, src, (k, wgsl) => later(S.make, { ...S.kept[k], wgsl }), {
    ...opt,
    orig: was ? (k) => S.make(S.kept[k]) : null,
  });

export function createSave(engine, host = true) {
  const d = engine.device;
  const given = parse(
    engine.options?.save ?? (globalThis.location?.search ? new URLSearchParams(location.search).get('save') : null),
  );
  const cfg = { ...SAVE };
  if (given.all === false || given.all === 0) for (const k in cfg) cfg[k] = false;
  for (const k in given)
    if (k in cfg) cfg[k] = given[k];
    else if (k !== 'all') console.warn('unknown save switch:', k);
  if (!host) for (const k in cfg) cfg[k] = false;
  const status = {
    on: true,
    engaged: false,
    why: 'loading',
    loadMs: 0,
    gpuMB: 0,
    seen: {
      state: cfg.seen ? 'waiting' : 'off',
      engaged: false,
      why: '',
      offset: 0,
      drawn: 0,
      full: 0,
      missed: 0,
      frames: 0,
      fallbacks: 0,
    },
    lean: { state: cfg.lean ? 'waiting' : 'off', engaged: false, done: [], rewrites: [], folded: false },
  };
  let on = true,
    seenOn = !!cfg.seen,
    leanOn = !!cfg.lean,
    seen = null,
    lean = null,
    cur = null;
  const apply = () => {
    status.on = on;
    lean?.set(on && leanOn);
    sync();
  };
  const sync = () => {
    status.lean.engaged = !!lean?.live();
    if (lean)
      status.lean.state = !lean.done.length ? status.lean.state : !lean.holds() ? 'material settings changed' : 'ready';
    status.engaged = status.seen.engaged || status.lean.engaged;
  };
  const skip = (k, why) => {
    status[k].state = 'skipped: ' + why;
    console.warn(`save: ${k} left out, ${why}`);
  };
  const part = (get, set) => ({
    get on() {
      return get();
    },
    set on(v) {
      set(!!v);
      apply();
    },
  });
  const handle = {
    get on() {
      return on;
    },
    set on(v) {
      on = !!v;
      apply();
    },
    set(v) {
      on = !!v;
      apply();
      return on;
    },
    parts: {
      seen: part(
        () => seenOn,
        (v) => (seenOn = v),
      ),
      lean: part(
        () => leanOn,
        (v) => (leanOn = v),
      ),
    },
    status,
    config: cfg,
  };
  engine.save = globalThis.frameSave = handle;
  if (!host) {
    status.on = on = false;
    status.why = status.seen.state = status.lean.state = 'off: per-vertex shading is off';
    return null;
  }
  const watch = cfg.lean && cfg.fold ? watchUniforms(d) : null,
    srcs = new Map();
  const gc = cfg.seen ? cullFor(engine, gcMotion) : null;
  let mesh = null,
    leaning = null,
    held = !!cfg.lean;
  const HELD = { held: true };
  let warmer = null,
    busy = false,
    ahead = null;
  const later = (make, desc) => {
    const own = Object.prototype.hasOwnProperty.call(d, 'createRenderPipeline'),
      sync = d.createRenderPipeline;
    let raw = null;
    d.createRenderPipeline = (q) => (raw = q);
    try {
      make(desc);
    } finally {
      if (own) d.createRenderPipeline = sync;
      else delete d.createRenderPipeline;
    }
    if (!raw) return Promise.reject(new Error('no pipeline descriptor'));
    return d.createRenderPipelineAsync(raw).then((p) => {
      try {
        warmer?.warm(p, raw);
      } catch {}
      return p;
    });
  };
  const release = (S) => {
    for (const k in S.twin) if (S.twin[k] === HELD) S.twin[k] = S.make(S.kept[k]);
  };
  const releaseAll = () => {
    held = false;
    for (const S of srcs.values()) release(S);
  };
  const shown = () => (cur?.buf.fill ? (cur.view ||= { ...cur, buf: cur.buf.out }) : cur);
  const api = {
    handle,
    keep(make) {
      const kept = {};
      return {
        kept,
        make: (q) => {
          kept[/\.mid$/.test(q.label) ? 'm' : /Solid$/.test(q.label) ? 's' : 'v'] = q;
          return held ? HELD : make(q);
        },
      };
    },
    note(pipe, twin, desc, make, kept) {
      srcs.set(pipe, { twin, desc, make, kept });
      gc?.note(pipe, desc);
    },
    attach(m) {
      if (mesh || leaning) return;
      mesh = m;
      if (gc) queueMicrotask(() => gc.attach(m, seen));
      if (cfg.lean)
        leaning = startLean(m)
          .catch((err) => skip('lean', err?.message || String(err)))
          .finally(() => {
            busy = false;
            releaseAll();
            if (warmer) {
              const w = warmer;
              warmer = null;
              d.queue.onSubmittedWorkDone().then(
                () => w.dispose(),
                () => {},
              );
            }
          });
      if (cfg.seen) {
        seen = handle.seen = createSeen(
          engine,
          { ...m, descOf: (p) => srcs.get(p)?.desc },
          typeof cfg.seen === 'object' ? cfg.seen : {},
        );
      }
    },
    ahead(tl, duration) {
      if (!seen || ahead || typeof cfg.seen === 'object') return;
      seen.shotIndex = (t, free) => (free ? -1 : tl.shotAt(t).index);
      ahead = seen
        .build({
          camera: (t) => tl.camera(t),
          duration,
          shots: tl.shots.map(({ id, start, end }) => ({ id, start, end })),
          tl,
        })
        .finally(() => {
          seen.shotIndex = null;
        });
      ahead.catch(() => {});
    },
    prepare(tl, duration) {
      if (!seen || !seen.prepare || typeof cfg.seen === 'object') return;
      seen.prepare({
        camera: (t) => tl.camera(t),
        duration,
        shots: tl.shots.map(({ id, start, end }) => ({ id, start, end })),
        tl,
      });
    },
    pick(state) {
      if (held || busy) releaseAll();
      const S = status.seen;
      S.drawn = S.full = S.missed = 0;
      if (!seen) {
        S.engaged = false;
        S.why = S.state;
        status.why = on ? S.state : 'switched off';
        sync();
        return (cur = null);
      }
      seen.o.on = on && seenOn;
      cur = seen.pick(state);
      if (!cur && gc) {
        cur = gc.pick(state);
        if (cur) {
          S.why = status.why = 'live';
          S.engaged = false;
          sync();
          return cur;
        }
      }
      S.engaged = !!cur;
      S.why = seen.why;
      S.offset = +seen.off.toFixed(4);
      if (cur) S.frames++;
      else S.fallbacks++;
      status.why = on ? seen.why : 'switched off';
      sync();
      if (cur?.buf.fill) cur.buf.fill();
      return shown();
    },
    fits(pipe) {
      if (cur?.buf.live) return cur;
      if (cur && !seen.fits(pipe)) {
        cur = null;
        status.seen.engaged = false;
        status.seen.why = status.why = 'other pipeline';
        sync();
      }
      return shown();
    },
    fitsBuffer(i, b) {
      if (cur?.buf.live) return cur;
      if (cur && !seen.fitsBuffer(i, b)) {
        cur = null;
        status.seen.engaged = false;
        status.seen.why = status.why = 'other vertex buffer';
        sync();
      }
      return shown();
    },
    range(first, count) {
      const r = cur.map.get(first),
        S = status.seen;
      S.full += count / 3;
      if (r && r[3] === count) {
        S.drawn += (r[1] + r[2]) / 3;
        return r;
      }
      S.drawn += count / 3;
      S.missed++;
      return null;
    },
    dispose() {
      gc?.dispose();
      seen?.dispose();
      if (globalThis.frameSave === handle) delete globalThis.frameSave;
    },
  };
  async function startLean(m) {
    let pipe = null;
    const groups = [];
    const H = {
      setPipeline(p) {
        pipe = p;
      },
      setBindGroup(i, g) {
        groups[i] = m.groupOf(g);
      },
    };
    const vp0 = engine.viewProj;
    engine.viewProj = vp0 || new Float32Array(16);
    try {
      m.draw(new Proxy(H, { get: (h, k) => h[k] || (() => {}) }), {
        time: 0,
        dt: 1 / 60,
        camera: engine.camera,
        engine,
        frameIndex: 0,
      });
    } finally {
      engine.viewProj = vp0;
    }
    const S = srcs.get(pipe);
    if (!S) {
      skip('lean', 'material not recognised');
      return;
    }
    const src = {};
    for (const k in S.kept) src[k] = S.kept[k].wgsl;
    const opt = typeof cfg.lean === 'object' ? cfg.lean : {};
    const was = held;
    held = false;
    busy = true;
    try {
      warmer = createWarmer(d);
    } catch {
      warmer = null;
    }
    for (const T of srcs.values()) if (T !== S) release(T);
    lean = handle.lean = await leanOf(S, src, later, was, { fold: !!cfg.fold, groups, watch, ...opt });
    release(S);
    status.lean.done = lean.done.slice().sort();
    status.lean.rewrites = lean.rewrites;
    status.lean.folded = lean.folded;
    if (!lean.done.length) skip('lean', 'nothing recognised in the shaders');
    apply();
  }
  const prev = engine.afterBuild;
  engine.afterBuild = async (scene) => {
    await prev?.(scene);
    const t0 = performance.now();
    try {
      if (!mesh) {
        for (const k of ['seen', 'lean']) if (cfg[k]) skip(k, 'no recognised coral mesh');
        return;
      }
      let shots = null;
      try {
        shots = scene?.sceneInfo?.(0)?.shots;
      } catch {}
      const film = { camera: scene?.camera ? (t) => scene.camera(t) : null, duration: scene?.duration, shots };
      if (seen) {
        await (ahead || seen.build(film));
        const st = seen.stats;
        Object.assign(status.seen, {
          ms: st.ms,
          mb: st.mb,
          sets: st.sets,
          samples: st.samples,
          kept: st.all ? +(st.kept / st.all).toFixed(3) : 0,
        });
        status.seen.state = seen.sets.length ? 'ready' : 'skipped: ' + st.mode.replace(/^off: /, '');
        status.gpuMB = st.mb;
      }
      await leaning;
      await cullStart(engine, gc);
    } catch (err) {
      console.warn('save:', err?.message || err);
    } finally {
      status.loadMs = Math.round(performance.now() - t0);
      status.why = '';
      sync();
      if (mesh) mesh.P = mesh.I = mesh.Lb = null;
      mesh = null;
    }
  };
  handle.ahead = api.ahead;
  handle.prepare = api.prepare;
  return api;
}
