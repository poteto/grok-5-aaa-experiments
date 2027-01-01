import { createBudget, createGpuTimer, optionsFromUrl, mapQ, mapQLog, DEFAULTS } from './budget/index.js';
import { costFn } from './budget/alloc.js';
import { createSignal } from './signal.js';
import {
  PLANS,
  COSTS,
  WEIGHTS,
  FIRST,
  RES_COST,
  TIMER,
  TUNING,
  SIGNAL,
  FREE_Q,
  FREE,
  FREE_COST,
  VIEW,
} from './plan.js';

export const RESERVE = { physics: 0.3 };
const now = () => performance.now();

const closer = (z) => (c, s) => ({
  position: c.position,
  target: s,
  fovY: c.fovY / z,
  focusDistance: Math.hypot(...s.map((v, i) => v - c.position[i])),
});
const NEAR = [[18.5, closer(4)]];
const LATCH = { body: { floor: 0.01 } };
const r2 = (x) => Math.round(x * 100) / 100;

const SHOTS = [...Array.from({ length: 10 }, (_, i) => 's' + i), 'free', 'default'];
const pickOf = (v, k) =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v[k] ?? v.default ?? Object.values(v)[0]) : v;

function spreadAll(list) {
  const rows = list.filter((c) => c.cost && c.kind !== 'resolution');
  const out = rows.map(() => ({}));
  for (const k of SHOTS) {
    const v = rows.map((c) => {
      const f = costFn(pickOf(c.cost, k)),
        z = f(0);
      return {
        off: c.max <= 0,
        top: Math.max(0.05, f(1) - z),
        low: Math.min(-0.02, f(-1) - z),
        mid: f(-0.5) - z,
        w: Math.sqrt(pickOf(FIRST[c.name], k) ?? 1),
      };
    });
    const sum = v.reduce((a, x) => a + (x.off ? 0 : x.top), 0),
      priced = v.reduce((a, x) => a + (x.off ? 0 : x.top / x.w), 0),
      g = sum / (priced || 1);
    v.forEach((x, i) => {
      out[i][k] = [
        [-1, x.low],
        [-0.5, Math.min(x.low * 0.25, Math.max(x.low * 0.75, x.mid))],
        [0, 0],
        [1, x.off ? 0 : (x.top / x.w) * g],
      ];
    });
    if (k === 'free')
      v.forEach((x, i) => {
        const u = 1 / rows.length;
        out[i][k] = [out[i][k][0], out[i][k][1], [0, 0], ...FREE_COST.map(([q, ms]) => [q, ms * u])];
      });
  }
  rows.forEach((c, i) => {
    c.cost = out[i];
    c.weight = Object.fromEntries(SHOTS.map((k) => [k, k === 'free' ? 1 : (pickOf(c.weight, k) ?? 1)]));
  });
  return list;
}

export function createControl(E, parts) {
  const ctx = E.ctx,
    O = (typeof ctx.options?.geo === 'object' && ctx.options.geo) || {};
  const url = optionsFromUrl();
  const search = new URLSearchParams(globalThis.location?.search || '');
  const opt = { targetMs: 15.5, limitMs: 16.7, reserveMs: RESERVE, capture: !!E.capture, ...(O.budget || {}), ...url };
  const fixedMode = !!opt.capture || opt.q != null || !!opt.off;
  let b = null,
    timer = null,
    plan = null,
    phase = 'wait',
    dead = false,
    timed = false;
  let lastShot = null,
    lastAt = 0,
    idle = true,
    k0 = null,
    kMs = 0,
    resWant = 1,
    resNow = 1,
    resReady = false,
    resPrep = null,
    gateFree = false;
  const sig = createSignal(SIGNAL || {});
  let sigOn = false,
    settleT = 0,
    moveT = 0,
    heldT = 0,
    gen = 0,
    genTot = 0,
    zoomIn = 0,
    spd = 0,
    tuned = false,
    lastV = null,
    tgt = 15.2;
  const filmTune = { ...DEFAULTS, ...TUNING, ...(opt.tuning || {}), startQ: null };
  const tuneFor = (free) => {
    if (free === tuned || !b.tune) return;
    tuned = free;
    const o = {};
    for (const k in VIEW.tune) o[k] = free ? VIEW.tune[k] : filmTune[k];
    const near = free && b.k < 1.2;
    o.startQ = near ? Math.min(VIEW.start[1], Math.max(VIEW.start[0], b.q * 0.8)) : null;
    o.softFloor = near ? VIEW.floor : null;
    o.softMs = VIEW.floorMs;
    b.tune(o);
  };
  const motion = (f, dt) => {
    const a = f.view,
      p = lastV;
    lastV = a;
    if (!a || !p || !(dt > 0)) return [0, 0];
    const turn = Math.hypot(a.fwd[0] - p.fwd[0], a.fwd[1] - p.fwd[1], a.fwd[2] - p.fwd[2]) / (2 * a.tanY);
    const fwd =
      ((a.position[0] - p.position[0]) * a.fwd[0] +
        (a.position[1] - p.position[1]) * a.fwd[1] +
        (a.position[2] - p.position[2]) * a.fwd[2]) /
      Math.max(1, a.focusDistance || 100);
    const z = Math.log(p.tanY / a.tanY) + fwd;
    return [Math.max(turn, Math.abs(z)) / dt, z / dt];
  };
  let capped = false,
    tick = 0,
    tris = 0,
    jump = true;
  const handles = {},
    raw = {},
    info = {},
    restore = [];
  const scale0 = E.perfConfig?.scale ?? 1;
  const guard = (name, fn) => (q) => {
    try {
      fn(q);
    } catch (e) {
      if (!info.failed) {
        info.failed = name + ': ' + e.message;
        console.warn('geo control: ' + info.failed);
      }
    }
  };
  const add = (c) => {
    const name = c.name;
    raw[name] = c;
    let cost = COSTS[name] ?? c.cost;
    const near = COSTS[name]?.free ?? c.closeCost;
    if (near && cost) cost = { ...(Array.isArray(cost) ? { default: cost } : cost), free: near };
    queue.push({
      name,
      kind: c.kind || 'geometry',
      cost,
      weight: WEIGHTS[name] ?? c.weight ?? 1,
      min: c.min ?? -1,
      max: c.max ?? 1,
      ...(c.onCut !== undefined && { onCut: c.onCut }),
      ...(c.rate && { rate: c.rate }),
      ...(c.steps && { steps: c.steps }),
      ...(c.scale && { scale: c.scale }),
      apply: guard(name, (q) => {
        if (!(name in api.manual)) c.apply(latch(name, sched(name, q)));
      }),
    });
  };
  const queue = [];
  let inFree = false;
  const sched = (name, q) => {
    const s = inFree && q > 0 && FREE[name];
    return s ? Math.pow(Math.min(1, Math.max(0, (q - s[0]) / (s[1] - s[0]))), s[2] || 1) : q;
  };
  const enter = (shot) => {
    inFree = shot === 'free';
  };
  const side = {};
  const latch = (name, q, force) => {
    const L = LATCH[name];
    if (!L) return q;
    let s = side[name];
    const set = () => (side[name] = { on: q > 0, low: Math.min(0, q), wait: 0, free: false });
    if (jump || force || !s || phase !== 'live' || (api.fixed && !api.latchFixed)) s = set();
    else if (!s.free) {
      const low = L.low !== undefined;
      if (inFree) {
        const up = low ? s.low < 0 && q >= 0 : !s.on && q > 0.03,
          down = (low ? q : Math.min(q, b.q)) < -0.2 && (low ? s.low === 0 : s.on);
        if (!up && !down) s.wait = 0;
        else if (!s.wait) s.wait = now();
        else if (now() - s.wait > (up ? 100 : 400)) {
          s = set();
          if (down) s.on = false;
        }
      } else {
        const shed = q < -0.1 && (low ? q < s.low - 0.1 : s.on);
        if (!shed) s.wait = 0;
        else if (!s.wait) s.wait = now();
        else if (now() - s.wait > 150) {
          s = set();
          s.free = true;
        }
      }
    }
    if (s.free || (inFree && L.low !== undefined && s.low < 0)) return Math.min(q, 0);
    if (L.low !== undefined) return s.low < 0 ? s.low : Math.max(0, q);
    return s.on ? Math.max(q, L.floor) : Math.min(q, 0);
  };
  const relatch = () => {
    for (const n in LATCH) {
      const s = side[n];
      if (s?.wait && !(n in api.manual) && now() - s.wait > 100) raw[n].apply(latch(n, sched(n, handles[n].q ?? 0)));
    }
  };
  function register() {
    const owned = new Set();
    for (const p of parts()) {
      if (p.ownsLod) for (const t of [].concat(p.ownsLod)) owned.add(t);
      if (p.apply) add(p);
      for (const l of p.levers || [])
        add({
          name: l.name,
          kind: l.kind || 'shading',
          cost: l.cost,
          weight: l.weight,
          min: l.min,
          max: l.max,
          onCut: l.onCut,
          rate: l.rate,
          closeCost: l.closeCost,
          apply: (q) => l.apply(q),
        });
    }
    const F = E.fine;
    if (F?.apply && ctx.options?.fine?.q === undefined && !search.has('fineq'))
      add({
        name: 'fine',
        kind: 'texture',
        closeCost: [
          [-1, -0.3],
          [0, 0],
          [1, 1.8],
        ],
        ...(F.consumer || {}),
        apply: (q) => F.apply(q),
      });
    if (E.lod?.px) {
      let s = 1;
      const px = E.lod.px;
      E.lod.px = (team, f) => {
        const v = px(team, f);
        return s === 1 || owned.has(team) ? v : Math.max(0.05, v * s);
      };
      add({
        name: 'lod',
        kind: 'geometry',
        weight: 0.6,
        min: -1,
        max: 0,
        cost: [
          [-1, -0.4],
          [0, 0],
        ],
        apply: (q) => {
          s = q >= 0 ? 1 : mapQLog(q, 2.2, 1, 1);
        },
      });
    }
    const W = E.fx?.wisp?.K,
      P = ctx.params?.values;
    if (W && W.wpStep > 0) {
      const s0 = W.wpStep,
        r0 = W.wpRaySteps,
        g0 = P?.['atmo.gstep'];
      let S = null,
        hz0 = 0,
        now_ = 0;
      const set = (q) => {
        now_ = q = Math.min(0, q);
        W.wpStep = q === 0 ? s0 : s0 * mapQLog(q, 2.2, 1, 1);
        if (r0 > 0) W.wpRaySteps = q === 0 ? r0 : Math.round(r0 * mapQ(q, 0.5, 1, 1));
        if (g0 > 0) P['atmo.gstep'] = q === 0 ? g0 : g0 * mapQLog(q, 1.8, 1, 1);
        if (S) S.hz = q < -0.6 ? Math.min(hz0, 15) : q < -0.25 ? Math.min(hz0, 20) : hz0;
      };
      import('../fx/wisp/settings.js').then(
        (m) => {
          if (m.SETTINGS?.hz > 0) {
            S = m.SETTINGS;
            hz0 = S.hz;
            restore.push(() => {
              S.hz = hz0;
            });
            set(now_);
          }
        },
        () => {},
      );
      restore.push(() => set(0));
      add({
        name: 'volume',
        kind: 'shading',
        weight: 0.5,
        min: -1,
        max: 0,
        cost: [
          [-1, -0.8],
          [-0.5, -0.45],
          [0, 0],
        ],
        apply: set,
      });
    }
    if (E.perf?.upscaler && scale0 === 1 && !opt.capture) {
      add({
        name: 'resolution',
        kind: 'resolution',
        steps: [-0.25, -0.5, -0.75, -1],
        scale: (q) => 1 + RES_COST.share * q,
        apply: (q) => {
          resWant = mapQ(q, 0.6, 1, 1);
          if (resWant < 1) prepare();
        },
      });
    }
    for (const c of spreadAll(queue)) handles[c.name] = b.add(c);
  }
  const prepare = () =>
    (resPrep ||= Promise.resolve()
      .then(() => E.perf.upscaler())
      .then(
        (ok) => {
          resReady = ok !== false;
        },
        (e) => {
          info.failed = 'upscaler: ' + e.message;
        },
      ));
  function setup() {
    const key = E.fine ? 'full' : 'geo';
    plan = O.plan !== undefined ? O.plan : PLANS[key] || null;
    let use = plan;
    if (opt.capture && plan)
      use = {
        ...plan,
        shots: [
          ...plan.shots,
          { name: 'free', start: 1000, end: 1001, min: -1, max: 1, keys: [{ t: 1000, q: FREE_Q, ms: 12, p95: 12.5 }] },
        ],
      };
    b = createBudget({
      plan: use,
      key: O.fresh ? undefined : 'caldera-wyrm-2',
      ...opt,
      tuning: { ...TUNING, ...(opt.tuning || {}) },
    });
    register();
    {
      const s = b.stats();
      tgt = s.targetMs;
    }
    if (fixedMode || ctx.options?.rehearse === false) {
      phase = 'live';
      return;
    }
    phase = 'rehearse';
    b.setFixed(1);
  }
  function ensureTimer() {
    if (!timer && !E.g?.defer?.active) timer = createGpuTimer(E.device, { ...TIMER, ...(O.timer || {}) });
    return timer;
  }
  const shotOf = (f) => (f.override ? 'free' : 's' + f.shot);
  const sameView = (f) => {
    const a = f.view,
      p = f.prevView;
    if (!a || !p) return true;
    if (a === p) return true;
    for (let i = 0; i < 3; i++)
      if (Math.abs(a.position[i] - p.position[i]) > 1e-6 || Math.abs(a.fwd[i] - p.fwd[i]) > 1e-7) return false;
    return Math.abs(a.tanY - p.tanY) < 1e-9;
  };
  function count() {
    let n = 0;
    try {
      const L = E.lod?.stats?.() || {};
      for (const t of ['land', 'rock', 'trees', 'dragon']) n += +L[t]?.tris || 0;
      for (const p of parts()) n += +(p.added ? p.added() : p.tris?.()) || 0;
    } catch {}
    return Math.round(n);
  }
  function begin(f, cpuOnly, resize) {
    if (dead) return;
    if (!b) setup();
    timed = false;
    if (cpuOnly) return;
    if (!ensureTimer()) return;
    const shot = shotOf(f);
    if (!api.fixed || !api.fixedShot) enter(shot);
    if (phase === 'rehearse' || phase === 'probe') {
      if (phase === 'rehearse') b.frame({ t: f.t, dt: 1 / 60, shot, cut: true });
      return;
    }
    const t = now(),
      gap = t - lastAt;
    const cut = shot !== lastShot || !!f.cut || (!f.continuous && f.reset !== 'resize');
    if (fixedMode || api.fixed) {
      jump = cut || !f.continuous || api.fixed;
      b.frame({ t: f.t, dt: f.dt || 1 / 60, shot, cut: cut || !f.continuous });
    } else if (f.settling || (f.still && !cut && sameView(f))) {
      if (shot !== lastShot) {
        jump = true;
        b.frame({ t: f.t, dt: 0, shot, cut: true });
      }
      idle = true;
    } else {
      if (idle || gap > 250) {
        timer.flush();
        idle = false;
      }
      if (cut) timer.flush();
      const r = timer.read();
      if (gap > 250) {
        r.gpuMs = null;
        r.frameMs = 1000 / 60;
        r.missed = false;
        r.saturated = false;
      }
      if (shot === 'free' && !opt.resolution) {
        const slow = b.k >= 1.3;
        if (slow !== gateFree) {
          gateFree = slow;
          b.setResolutionGate(slow ? 'allow' : 'auto');
        }
      } else if (gateFree) {
        gateFree = false;
        b.setResolutionGate('auto');
      }
      jump = cut;
      const dt = Math.min(gap, 250) / 1000 || 1 / 60;
      if (sigOn && shot !== 'free') sig.feed(r, cut ? 0 : b.expectedMs(), dt, cut, shot, f.t);
      tuneFor(shot === 'free');
      const PS = E.fine?.P?.stats;
      if (PS) {
        gen += (Math.max(0, PS.total - genTot) - gen) * 0.25;
        genTot = PS.total;
      }
      if (shot === 'free') {
        const iv = Math.max(1 / 120, (r.frameMs || dt * 1000) / 1000);
        if (cut) {
          settleT = 0.25;
          heldT = 0;
          moveT = 0;
          zoomIn = 0;
          spd = 0;
          lastV = null;
        }
        settleT -= dt;
        const [sp, zi] = motion(f, iv),
          w = 1 - Math.exp(-iv / 0.1);
        spd += (Math.min(sp, 10) - spd) * w;
        zoomIn += (Math.max(-3, Math.min(3, zi)) - zoomIn) * w;
        moveT = spd > VIEW.fast ? 0.2 : moveT - dt;
        if (r.gpuMs > 0) {
          r.raw = r.gpuMs;
          r.gpuMs = Math.max(1, r.gpuMs / VIEW.bias - Math.min(VIEW.genMax, gen * VIEW.genMs));
        }
        if ((settleT > 0 || moveT > 0) && heldT < 1.5) {
          heldT += dt;
          r.gpuMs = null;
          r.missed = false;
          r.inFlight = Math.min(r.inFlight || 0, 1);
          r.saturated = false;
        } else {
          if (moveT <= 0) heldT = Math.max(0, heldT - dt * 0.5);
          if (zoomIn > 0.2 && b.q > VIEW.keep && b.measuredMs > 0) {
            const over = b.measuredMs + VIEW.lead * Math.min(1, zoomIn) * 4 - (tgt - 0.3);
            if (over > 0) b.ease(Math.min(b.q - VIEW.keep, Math.min(0.8, over * 0.35) * dt));
          }
        }
      } else lastV = null;
      const fr = { t: f.t, dt, shot, cut, ...r };
      b.frame(fr);
      relatch();
      jump = false;
      api.onFrame?.(b, fr);
      if (E.fine?.budget) {
        const hold = !b.generating && !(shot === 'free' && (settleT > 0 || moveT > 0) && heldT < 1.5);
        if (hold !== capped) {
          capped = hold;
          E.fine.budget(hold ? 0 : null);
        }
        if (!hold && PS && shot === 'free' && PS.pending > 150 && ctx.options?.fine?.perFrame === undefined)
          E.fine.P.cfg.perFrame = Math.max(E.fine.P.cfg.perFrame, b.measuredMs > 15 ? 10 : VIEW.pages);
      }
      if (b.k >= 1.25 && !resPrep && handles.resolution) prepare();
      timer.begin(api.stamp ?? (typeof f.stamp === 'number' ? f.stamp : undefined));
      timed = true;
    }
    lastShot = shot;
    lastAt = t;
    if (resWant !== resNow && (resReady || resWant === 1) && E.T) {
      resNow = resWant;
      E.perfConfig.scale = resNow;
      resize(E.T.outW, E.T.outH);
      f.historyValid = false;
      f.continuous = false;
      f.prevView = f.view;
      f.dt = 0;
      timer.flush();
    }
    if (++tick % 30 === 1) {
      tris = count();
      b.report({ triangles: tris, pages: E.fine?.P?.stats?.used || 0 });
    }
  }
  function end() {
    if (dead || !b) return;
    if (timed) {
      timer.end();
      timed = false;
    }
  }
  async function measure(draw, done, look) {
    if (dead) return;
    try {
      if (!b) setup();
      ensureTimer();
      if (fixedMode) {
        phase = 'live';
        return;
      }
      if (plan && look && O.warm !== false) {
        const a = now();
        try {
          for (const [t, c] of NEAR) {
            look(t, c);
            await draw(t);
          }
        } finally {
          look(0, null);
        }
        info.warmMs = Math.round(now() - a);
      }
      b.setFixed(null);
      b.reset();
      phase = 'probe';
      if (plan && timer && opt.k == null && O.probe !== false) {
        const P = typeof plan.probe === 'object' ? plan.probe : { shot: plan.probe || 's5' };
        const s = plan.shots.find((x) => x.name === P.shot) || plan.shots[0];
        const t = P.t ?? (s.keys[0].t + s.keys[Math.min(1, s.keys.length - 1)].t) / 2,
          a = now();
        let i = 0;
        const one = (_, at = t) => draw(at + (i++ % 30) / 60);
        one();
        await done();
        i = 0;
        k0 = await b.measureK(timer, one, { shot: s.name, t, frames: 5 });
        if (k0 > 1.08 && k0 < 2.5) {
          const k1 = await b.measureK(timer, one, { shot: s.name, t, frames: 5 });
          if (k1) {
            k0 = Math.min(k0, k1);
            b.setK(k0);
          }
        }
        kMs = Math.round(now() - a);
        if (k0 >= 1.25 && handles.resolution) await prepare();
      }
      await done();
    } catch (e) {
      console.warn('geo control: probe skipped:', e?.message || e);
    }
    if (plan && k0 > 0 && SIGNAL && O.signal !== false) {
      sig.set(k0);
      sigOn = true;
    }
    phase = 'live';
    lastShot = null;
    idle = true;
    timer?.flush();
  }
  const safe =
    (fn) =>
    (...a) => {
      try {
        return fn(...a);
      } catch (e) {
        dead = true;
        info.failed = String(e?.message || e);
        console.warn('geo control: off:', info.failed);
        try {
          b?.setFixed(0);
        } catch {}
      }
    };
  const api = {
    fixed: false,
    onFrame: null,
    stamp: undefined,
    handles,
    raw,
    get b() {
      if (!b) setup();
      return b;
    },
    get timer() {
      return dead ? null : ensureTimer();
    },
    get plan() {
      return plan;
    },
    get scale() {
      return resNow;
    },
    begin: safe(begin),
    end: safe(end),
    measure,
    prepare,
    count,
    manual: {},
    drive(name, q) {
      if (!raw[name]) return;
      if (q == null) {
        delete api.manual[name];
        raw[name].apply(latch(name, sched(name, handles[name].q ?? 0), true));
      } else {
        api.manual[name] = q;
        raw[name].apply(q);
      }
    },
    hold(q, resQ, shot) {
      api.fixed = q != null;
      jump = true;
      api.fixedShot = q != null ? shot : null;
      if (shot != null) enter(shot);
      api.b.setFixed(q, resQ, shot);
      if (q == null) {
        lastShot = null;
        idle = true;
      }
    },
    stats() {
      if (!b) return { state: 'wait', ...info };
      const s = b.stats(),
        per = {};
      for (const k in s.perConsumer) per[k] = r2(sched(k, s.perConsumer[k].q ?? 0));
      return {
        q: r2(s.q),
        plannedQ: r2(s.plannedQ),
        state: s.state,
        k: r2(s.k),
        k0: k0 && r2(k0),
        ...(sigOn && { sigK: r2(sig.k), ...(sig.open && { sigOpen: true }) }),
        probeMs: kMs,
        targetMs: r2(s.targetMs),
        measuredMs: r2(s.measuredMs),
        usedPct: Math.round(s.usedPct),
        reserveMs: s.reserveMs,
        triangles: s.triangles,
        pages: s.pages,
        missed: s.missed,
        reversals: s.reversals,
        stalls: s.stalls,
        kept: s.kept,
        scale: resNow,
        perConsumer: per,
        range: { upMs: r2(s.range.upMs), downMs: r2(s.range.downMs) },
        ...info,
      };
    },
    dispose() {
      dead = true;
      restore.forEach((f) => f());
      timer?.dispose();
      if (E.perfConfig) E.perfConfig.scale = scale0;
    },
  };
  return api;
}
