import { createBudget, createGpuTimer, optionsFromUrl, mapQ } from '../budget/index.js';
import { makeLevers } from './levers.js';
import { createPace } from './pace.js';
import { compileEarly } from './early.js';
import { PLAN, RESERVE } from './plan.js';

export { RESERVE };
const TEXTURES = ['finetex', 'skinDetail'];
const WEIGHT = { film: 3.0 };
const FREE = 'free';

const RATE = { film: 0.3 };

const SHARE = { film: 0.9 };

const driven = (o) => o.geolod !== false && o.budget !== false;

export function geoBegin(engine, options) {
  globalThis.geolod = { parts: {} };
  if (options.geolod === false) return;
  compileEarly(engine, options);
}

export async function geoAttach(engine, scene, options) {
  if (options.geolod === false) return null;
  const G = globalThis.geolod;
  await Promise.all(
    Object.values(G.parts).map((p) =>
      Promise.resolve()
        .then(() => p.ready)
        .then(() => p.settle?.())
        .catch(() => {}),
    ),
  );
  if (!driven(options)) return null;
  try {
    return await drive(engine, scene, options, G);
  } catch (e) {
    console.warn('frame budget left out:', e);
    return null;
  }
}

async function drive(engine, scene, options, G) {
  const opt = options.budget && typeof options.budget === 'object' ? options.budget : {};
  const tl = engine.timeline,
    shots = (tl?.shots || []).map((s) => ({ name: String(s.id), start: s.start, end: s.end }));
  const plan = opt.plan === undefined ? PLAN : opt.plan;
  const cfg = {
    targetMs: 15.5,
    limitMs: 16.7,
    reserveMs: RESERVE,
    plan: plan || undefined,
    key: 'manta-reef',
    resolution: 'auto',
    tuning: { stuckMinMs: Infinity },
    capture: !!options.capture,
    ...opt,
    ...optionsFromUrl(),
  };
  if (cfg.plan == null) delete cfg.plan;
  const b = createBudget(cfg);
  const still = !!cfg.capture || cfg.q != null || !!cfg.off;
  const freeQ = opt.freeQ ?? plan?.freeQ ?? 0.8;
  const list = [],
    handles = {},
    seen = new Set();
  const perShot = (arr) =>
    Array.isArray(arr) && Array.isArray(arr[0])
      ? Object.fromEntries(shots.map((s, i) => [s.name, arr[i]]).filter((x) => x[1]))
      : null;
  const register = (c, src) => {
    if (!c || seen.has(c.name) || typeof c.apply !== 'function') return;
    seen.add(c.name);
    const rec = {
      name: c.name,
      kind: c.kind || 'geometry',
      weight: c.weight ?? 1,
      min: c.min ?? -1,
      max: c.max ?? 1,
      cost: c.cost,
      onCut: c.onCut,
      rate: c.rate,
      steps: c.steps,
      scale: c.scale,
      apply: (q) => {
        try {
          c.apply(q);
        } catch (e) {
          if (!rec.failed) {
            rec.failed = true;
            console.warn(`budget: ${c.name}`, e);
          }
        }
      },
    };
    if (typeof c.tris === 'function') rec.tris = () => c.tris();
    if (typeof c.pages === 'function') rec.pages = () => c.pages();
    if (rec.onCut === undefined) delete rec.onCut;
    list.push({ rec, src: src || c });
    return (handles[c.name] = b.add(rec));
  };
  const addParts = () => {
    for (const k in G.parts) {
      const p = G.parts[k];
      if (!p || seen.has(p.name || k) || k === 'cull' || p.fixed) continue;
      if (handles[p.name || k]) {
        seen.add(p.name || k);
        continue;
      }
      const cost = perShot(p.perShot),
        n = p.name || k,
        share = SHARE[n] ?? 1;
      register(
        {
          name: n,
          kind: p.kind || 'geometry',
          weight: WEIGHT[n] ?? p.weight ?? 1,
          min: p.min ?? 0,
          max: p.max ?? 1,
          cost: cost ? { ...cost, ...(p.cost ? { default: p.cost } : {}) } : p.cost,
          onCut: p.onCut,
          rate: p.rate ?? RATE[n],
          apply: (q) => p.apply(q * share),
          tris: p.tris ? () => p.tris() : undefined,
        },
        p,
      );
    }
  };
  addParts();
  const ft = globalThis.finetex;
  if (typeof ft?.register === 'function') {
    try {
      ft.register({ add: (c) => register(c) });
      if (ft.budget) ft.budget = b;
    } catch (e) {
      console.warn('budget: textures left out', e);
    }
  }
  const addTex = () => {
    for (const k of TEXTURES) {
      const t = globalThis[k];
      if (!t) continue;
      const c = t.consumer;
      if (c) {
        if (!seen.has(c.name)) register(c);
      } else if (!seen.has(k) && typeof t.apply === 'function')
        register({ name: k, kind: 'texture', cost: t.cost, apply: (q) => t.apply(q) });
    }
  };
  addTex();
  if (opt.levers !== false) for (const c of makeLevers(engine)) register(c);
  let full = [engine.width, engine.height],
    scale = 1;
  const size = () => engine.resize(Math.max(1, Math.round(full[0] * scale)), Math.max(1, Math.round(full[1] * scale)));
  register({
    name: 'resolution',
    kind: 'resolution',
    steps: [-0.25, -0.5, -0.75, -1],
    cost: [
      [-1, -3.2],
      [-0.5, -1.7],
      [0, 0],
    ],
    apply: (q) => {
      const s = mapQ(q, 0.67, 1, 1);
      if (s !== scale) {
        scale = s;
        size();
        pace.flush();
      }
    },
  });
  const settle = () => {
    for (const k in G.parts)
      try {
        G.parts[k].settle?.()?.catch?.(() => {});
      } catch {}
  };
  const tris = () => {
    let n = 0;
    for (const { rec } of list) if (rec.tris) n += +rec.tris() || 0;
    return n;
  };
  let timer = null;
  const pace = createPace(engine.device);
  pace.onEase = (v) => b.setK(v);
  let lastShot = null,
    lastT = -1,
    lastP = null,
    held = false,
    pinned = false,
    dead = false;
  const shotNow = () => (engine.cameraIsOverride || !tl ? FREE : String(tl.shotAt(engine.time).id));
  const jumped = () => {
    const p = engine.camera.position,
      t = engine.time;
    const j =
      !lastP ||
      t < lastT - 1e-6 ||
      t - lastT > 0.25 ||
      Math.hypot(p[0] - lastP[0], p[1] - lastP[1], p[2] - lastP[2]) > 1.5;
    lastP = [p[0], p[1], p[2]];
    lastT = t;
    return j;
  };
  const spare = () => {
    if (ft && 'spare' in ft) ft.spare = still ? null : b.spareMs();
  };
  const pin = (shot) => {
    if (shot === FREE && cfg.q == null && !cfg.off) {
      if (!pinned) {
        pinned = true;
        b.setFixed(freeQ, null, FREE);
      }
    } else if (pinned) {
      pinned = false;
      b.setFixed(null);
    }
  };
  const offline = () => {
    if (held || dead) return;
    addParts();
    addTex();
    const shot = shotNow(),
      t = engine.time;
    pin(shot);
    b.frame({ t, dt: 1 / 60, shot, cut: true });
    spare();
    settle();
    lastShot = null;
  };
  const gate0 = cfg.resolution,
    auto = gate0 === 'auto' || gate0 == null;
  const aim =
    cfg.targetMs -
    (typeof cfg.reserveMs === 'number'
      ? cfg.reserveMs
      : Object.values(cfg.reserveMs || {}).reduce((a, v) => a + (+v || 0), 0));
  let floored = 0,
    opened = false;
  const freeGate = (shot, dt) => {
    if (!auto || !b.setResolutionGate) return;
    if (shot !== FREE) {
      floored = 0;
      if (opened) {
        opened = false;
        b.setResolutionGate('auto');
      }
      return;
    }
    if (opened) return;
    floored = b.q <= -0.97 && (b.measuredMs > aim + 0.5 || pace.behind) ? floored + dt : Math.max(0, floored - dt);
    if (floored > 3) {
      opened = true;
      b.setResolutionGate('allow');
    }
  };
  const step = (now, dt, fresh, viaHost = false) => {
    timer ||= createGpuTimer(engine.device, { trackSubmits: false, ...(opt.timer || {}) });
    addParts();
    addTex();
    const shot = shotNow(),
      t = engine.time,
      cut = jumped() || shot !== lastShot;
    lastShot = shot;
    if (cut || fresh) {
      timer.flush();
      pace.flush();
    }
    if (still) offline();
    else if (!held) {
      if (pinned) {
        pinned = false;
        b.setFixed(null);
      }
      const f = { t, dt, shot, cut, ...timer.read() };
      if (fresh) {
        f.gpuMs = null;
        f.missed = false;
        f.frameMs = 1000 / 60;
      }
      if (
        viaHost &&
        f.frameMs > 20 &&
        !(f.inFlight > 1) &&
        !(timer.rawMs > f.frameMs * 0.8) &&
        !(f.cpuMs > f.frameMs * 0.8)
      ) {
        f.missed = false;
        f.frameMs = 1000 / 60;
        f.saturated = false;
      }
      const expect = !cut && shot !== FREE ? b.expectedMs() : null;
      if (shot === FREE || !cfg.plan) Object.assign(f, pace.read(f, timer.rawMs, null, dt));
      else if (expect == null || fresh) f.gpuMs = null;
      else Object.assign(f, pace.read(f, timer.rawMs, expect, dt, b.q));
      freeGate(shot, dt);
      b.frame(f);
      spare();
      if (cut) settle();
    }
    timer.begin(now);
    pace.begin();
  };
  const host = { at: -1e9, run: 0, live: 0 };
  const hosted = opt.hosted ?? typeof globalThis.__gallery?.draw === 'function';
  let resting = false;
  const drawn = (draw, ctrl) => {
    if (resting) {
      draw.call(ctrl);
      return;
    }
    if (still) {
      try {
        offline();
      } catch (e) {
        dead = true;
        console.warn('frame budget stopped:', e);
      }
      draw.call(ctrl);
      return;
    }
    if (dead || held) {
      draw.call(ctrl);
      return;
    }
    const now = performance.now(),
      gap = now - host.at,
      t = engine.time;
    if (
      lastShot !== null &&
      t === lastT &&
      lastP &&
      shotNow() === lastShot &&
      (lastShot !== FREE ||
        (engine.camera.position[0] === lastP[0] &&
          engine.camera.position[1] === lastP[1] &&
          engine.camera.position[2] === lastP[2]))
    ) {
      draw.call(ctrl);
      return;
    }
    const fresh = gap > 250;
    host.at = now;
    host.run = fresh ? 0 : host.run + 1;
    let on = false;
    try {
      step(undefined, fresh ? 1 / 60 : Math.min(0.1, gap / 1000), fresh, hosted);
      on = true;
    } catch (e) {
      dead = true;
      console.warn('frame budget stopped:', e);
    }
    const stream = on && hosted && host.run > 2;
    if (stream) engine.clodLive = true;
    try {
      draw.call(ctrl);
    } finally {
      if (stream) engine.clodLive = false;
    }
    if (on) {
      host.live++;
      api.after();
    }
  };
  const api = {
    b,
    get timer() {
      return timer;
    },
    pace,
    handles,
    list,
    shots,
    plan,
    reserve: cfg.reserveMs,
    still,
    hosted,
    get driven() {
      return host.live;
    },
    hold(v = true) {
      if (held && !v) b.setFixed(cfg.q ?? null);
      held = !!v;
      pinned = false;
      lastShot = null;
    },
    settle,
    tris,
    tick(now, dt) {
      if (dead) return;
      try {
        step(now, dt, false);
      } catch (e) {
        dead = true;
        console.warn('frame budget stopped:', e);
      }
    },
    after() {
      if (dead) return;
      if (timer) {
        timer.end();
        pace.end();
      }
    },
    wrap(ctrl) {
      const draw = ctrl.renderFrame,
        resize = ctrl.resize,
        stats = ctrl.stats,
        dispose = ctrl.dispose,
        play = ctrl.play,
        rest = ctrl.settle;
      ctrl.renderFrame = function () {
        drawn(draw, ctrl);
      };
      if (rest)
        ctrl.settle = function (n) {
          if (still || dead || held || lastShot === null || engine.time !== lastT) return rest.call(ctrl, n);
          resting = true;
          try {
            return rest.call(ctrl, n);
          } finally {
            resting = false;
          }
        };
      ctrl.resize = function (w, h, dpr = 1) {
        full = [Math.round(w * dpr), Math.round(h * dpr)];
        if (scale === 1) resize.call(ctrl, w, h, dpr);
        else size();
      };
      ctrl.stats = function () {
        const s = stats.call(ctrl);
        s.budget = b.stats();
        return s;
      };
      ctrl.play = function () {
        if (!ctrl.isPlaying()) {
          timer?.flush();
        }
        play.call(ctrl);
      };
      ctrl.dispose = function () {
        dead = true;
        timer?.dispose();
        if (globalThis.budget === api) delete globalThis.budget;
        return dispose.call(ctrl);
      };
      ctrl.budget = api;
    },
    async warm() {
      if (still || !cfg.plan?.shots?.length || opt.measure === false || cfg.k != null) return;
      const d = engine.device,
        s = cfg.plan.shots[0],
        t0 = engine.time,
        cam = engine.camera,
        over = engine.cameraIsOverride,
        index = engine.frameIndex;
      const tex = d.createTexture({
        label: 'budget.probe',
        size: [engine.width, engine.height],
        format: engine.outFormat,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
      });
      let probe = null;
      const began = performance.now();
      try {
        const t = s.keys[Math.min(1, s.keys.length - 1)]?.t ?? s.start;
        engine.cameraIsOverride = false;
        engine.offscreen = tex;
        let first = true;
        probe = createGpuTimer(d, opt.timer || {});
        const draw = (i, at) => {
          engine.time = at;
          engine.setCamera(scene.camera(at));
          if (first) {
            first = false;
            settle();
          }
          engine.renderFrame(1 / 60);
        };
        const short = () => {
          const got = [];
          let i = 0;
          return {
            probe: async (fn, n) => {
              if (i++ === 0) return probe.probe(fn, 3);
              if (got.length === 2) return Math.min(...got);
              got.push(await probe.probe(fn, n));
              return got[got.length - 1];
            },
          };
        };
        api.k = await b.measureK(short(), draw, { shot: s.name, t, frames: 6 });
        if (api.k > 1.06) {
          const again = await b.measureK(short(), draw, { shot: s.name, t, frames: 6 });
          api.k = Math.min(api.k, again || api.k);
          b.setK(api.k);
        }
        pace.setK(b.k);
      } catch (e) {
        console.warn('budget probe left out:', e);
      } finally {
        probe?.dispose();
        engine.offscreen = null;
        engine.time = t0;
        engine.cameraIsOverride = over;
        engine.setCamera(cam);
        engine.frameIndex = index;
        engine.resetHistory?.();
        tex.destroy();
      }
      if (still) offline();
      else {
        const shot = shotNow();
        b.frame({ t: engine.time, dt: 1 / 60, shot, cut: true });
        settle();
      }
      engine.renderFrame(1 / 60);
      await d.queue.onSubmittedWorkDone();
      api.probeMs = performance.now() - began;
    },
  };
  globalThis.budget = G.budget = api;
  return api;
}
