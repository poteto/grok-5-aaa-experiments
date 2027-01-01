import { createBudget, planBudget, optionsFromUrl, createGlTimer, createGlLoad, createRunLog } from './budget/index.js';
import { costAt } from './budget/plan.js';
import { levers } from './levers.js';
import { SHOTS, FREE, RESERVE, LOD_COST, COSTS, TIMER, MARGIN, PROBE } from './plan.js';

function meter(r) {
  const T = r.timer,
    own = !!(T && T.enabled);
  const M = createGlTimer(r.gl, { hz: 60, ...(own ? TIMER : {}) });
  const saved = own ? { ...T.results } : null;
  let open = false;
  return {
    M,
    get mode() {
      return M.mode;
    },
    begin() {
      if (own) {
        if (T.active) T.end();
        T.enabled = false;
      }
      M.begin();
      open = true;
    },
    end() {
      if (!open) return;
      open = false;
      M.end();
      if (own) T.enabled = true;
    },
    read() {
      const m = M.read();
      if (own && m.gpuMs > 0) {
        const was = T.results.frame;
        T.results = { frame: was ? was * 0.9 + m.gpuMs * 0.1 : m.gpuMs };
      }
      return m;
    },
    flush() {
      M.flush();
    },
    rest() {
      if (own && T.results.frame !== undefined) T.results = { ...saved };
    },
    dispose() {
      this.end();
      M.dispose();
      if (own) {
        T.enabled = true;
        T.results = saved;
      }
    },
  };
}

export async function install(ctrl, options, F, query) {
  const r = ctrl.renderer,
    vl = ctrl.vlod,
    cuts = ctrl.shots || vl.inner.cuts || [];
  const url = optionsFromUrl('?' + query.toString());
  const capture = !!(url.capture || options.capture);
  const shots = SHOTS.map((s) => ({ min: -1, max: 1, ...s }));
  const sum = (v) => (typeof v === 'number' ? v : Object.values(v || {}).reduce((a, x) => a + x, 0));
  const held_ = sum(RESERVE),
    kept_ = Object.fromEntries(shots.map((s) => [s.name, sum(s.reserveMs ?? RESERVE)]));
  const end = shots[shots.length - 1].end;
  if (FREE)
    shots.push({ name: 'free', start: end + 100, end: end + 200, reserveMs: RESERVE, min: -1, max: 1, ...FREE });
  const RUNGS = [1, 0.65, 0.4, 0.2, 0, -0.4, -0.7, -1];
  const rungCost = (q) => costAt(FREE.samples, q);
  if (FREE)
    for (let i = 1; i < RUNGS.length; i++)
      shots.push({
        name: 'free' + i,
        start: end + 300 + i * 10,
        end: end + 305 + i * 10,
        reserveMs: RESERVE,
        min: -1,
        max: RUNGS[i],
        keep: false,
        samples: FREE.samples,
      });
  const plan = planBudget({ targetMs: 15.5, limitMs: 16.7, reserveMs: RESERVE, marginMs: MARGIN, shots });
  let fixed = url.q !== undefined;
  const b = createBudget({
    targetMs: 15.5,
    limitMs: 16.7,
    reserveMs: RESERVE,
    plan,
    key: 'watchmaker',
    ...url,
    capture,
  });
  const setFixed = b.setFixed;
  b.setFixed = (q, res, shot) => {
    fixed = q != null;
    F.S.exact = capture || fixed;
    if (shot != null) here = shot;
    if (fixed) tier = 0;
    if (fixed) F.admit();
    setFixed(q, res, shot);
  };
  F.S.exact = capture || fixed;
  const C = { b, plan, handles: {}, hold: false, on: true, shot: null, log: null, consumers: [], k0: null };
  const live = () => !capture && !fixed && !url.off;
  let jump = true,
    roam = false;
  const held = [],
    kept = {};
  let undoGi = null;
  const holds = (n) => held.includes(n);
  const reg = (c, keep) => {
    let rec = c;
    if (keep) {
      let now = 0;
      kept[c.name] = (q, free) => {
        if (free && now > 0.001 && c.kind === 'geometry') q = Math.max(q, 0.02);
        now = q;
        c.apply(q);
      };
      rec = {
        ...c,
        onCut: true,
        apply(q) {
          kept[c.name](q, !jump && roam && live());
        },
      };
      held.push(c.name);
    }
    C.handles[c.name] = b.add(rec);
    C.consumers.push(c);
  };
  let here = null;
  for (const c of F.consumers) {
    if (COSTS[c.name]) c.cost = COSTS[c.name];
    reg(c, true);
  }
  const tau0 = vl.cfg.tau;
  const lod = {
    name: 'geo.lod',
    kind: 'geometry',
    cost: LOD_COST,
    weight: 1,
    min: -1,
    max: 0,
    apply(q) {
      vl.cfg.tau = q > -1e-3 ? tau0 : tau0 * Math.pow(2, -q);
    },
  };
  F.consumers.push(lod);
  reg(lod, true);
  let L = { list: [], scale: 1, dispose() {} };
  try {
    L = await levers(ctrl, F.api);
  } catch (e) {
    console.warn('[finegeo] shading: ' + e.message);
  }
  C.levers = L;
  for (const c of L.list) reg(c, !!c.onCut && c.kind !== 'resolution');
  const GI = ctrl.gi;
  if (GI && GI.consumer && typeof GI.attach === 'function')
    try {
      const own = () => {
        const s = GI.cur || (GI.shots && GI.shots[here]);
        return s && s.look && s.look.q != null ? s.look.q : 1;
      };
      const put = GI.consumer.apply.bind(GI.consumer),
        EASE = 0.6;
      const down = (t) => {
        const top = costAt(t, 1);
        return [
          [-1, costAt(t, 1 - EASE) - top],
          [-0.5, costAt(t, 1 - EASE / 2) - top],
          [0, 0],
        ];
      };
      const T = GI.consumer.cost || [
        [0, 0],
        [1, 1],
      ];
      const cost = Array.isArray(T)
        ? {
            default: down(T),
            ...Object.fromEntries(
              F.S.rest.map((s) => [
                s,
                [
                  [-1, 0],
                  [0, 0],
                ],
              ]),
            ),
          }
        : Object.fromEntries(Object.entries(T).map(([k, t]) => [k, down(t)]));
      let ease = 0,
        mine = null;
      const give = () => {
        if (mine && GI.budget !== mine) return;
        if (ease > -1e-3) GI.q = null;
        else put(own() * (1 + EASE * ease));
      };
      const c = {
        name: 'gi',
        kind: 'gi',
        cost,
        weight: 1,
        min: -1,
        max: 0,
        apply(q) {
          ease = Math.max(-1, Math.min(0, q));
          give();
        },
      };
      GI.joined = C;
      const host = {
        add: () => {
          reg(c, true);
          return C.handles.gi;
        },
      };
      GI.attach(host);
      if (GI.budget === host) mine = host;
      c.apply(C.handles.gi.q || 0);
      C.light = give;
      undoGi = () => {
        GI.joined = null;
        if (!mine || GI.budget === mine) {
          if (GI.handle) GI.attach(null);
          GI.q = null;
        }
      };
    } catch (e) {
      console.warn('[finegeo] light: ' + e.message);
    }
  const M = capture ? null : meter(r);
  C.meter = M;
  let load = null,
    loaded = false;
  C.addLoad = async (f) => {
    if (!load) {
      load = createGlLoad(r.gl);
      await load.calibrate();
      r.state.reset();
    }
    load.setScale(f, b);
    loaded = f > 1;
  };
  C.record = () => (C.log = createRunLog());
  C.held = held;
  C.holds = holds;
  C.put = (n, q, free) => {
    if (kept[n]) kept[n](q, free);
    else C.consumers.find((c) => c.name === n).apply(q);
  };
  const shotAt = (t) => {
    for (const c of cuts) if (t < c.t1) return c.id;
    return cuts.length ? cuts[cuts.length - 1].id : null;
  };
  let settling = false,
    lastSeen = null,
    pinned = 0,
    freed = 0,
    heavy = [],
    idle = 0,
    seated = 1,
    tier = 0,
    kFilm = 1,
    recent = [],
    spent = false,
    droppedAt = null,
    bounces = 0,
    rose = false;
  let grace = 0,
    graceOn = true,
    late = [],
    raised = 0,
    seen = [];
  const median = (a) => {
    const v = a.slice().sort((x, y) => x - y);
    return v[v.length >> 1];
  };
  const away = (a, b) => {
    if (!a || !b) return 0;
    const d = Math.hypot(b.target[0] - b.position[0], b.target[1] - b.position[1], b.target[2] - b.position[2]) || 1;
    const d0 = Math.hypot(a.target[0] - a.position[0], a.target[1] - a.position[1], a.target[2] - a.position[2]) || 1;
    return Math.max(
      Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]) /
        Math.min(d, d0),
      Math.abs(Math.log((a.fovY || 40) / (b.fovY || 40))) * 2,
    );
  };
  const leapt = (a, b) => {
    if (!a || !b || a === b) return false;
    const d = Math.hypot(b.target[0] - b.position[0], b.target[1] - b.position[1], b.target[2] - b.position[2]) || 1;
    return (
      Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]) > d * 0.5
    );
  };
  const sameCam = (a, b) =>
    !!a &&
    !!b &&
    a.fovY === b.fovY &&
    a.position.every((v, i) => v === b.position[i]) &&
    a.target.every((v, i) => v === b.target[i]);
  let entered = 0,
    lastT = null,
    lastNow = 0,
    lastShot,
    joined = false,
    lastCam = null,
    probing = false;
  const join = () => {
    if (joined) return;
    joined = true;
    const X = ctrl.finetex;
    if (X)
      try {
        C.handles.finetex = X.attach ? X.attach(b) : X.consumer ? b.add(X.consumer) : null;
        if (X.consumer) C.consumers.push(X.consumer);
      } catch (e) {
        console.warn('[finegeo] textures: ' + e.message);
      }
    lastShot = undefined;
  };
  F.late = join;
  const spare0 = b.spareMs;
  let real = 0,
    calmed = false;
  if (spare0)
    b.spareMs = function (...a) {
      const s = spare0.apply(b, a);
      if (!calmed || !live() || !(real > 0) || s <= 0) return s;
      return Math.max(0.25, 16.7 - held_ - 0.5 - real);
    };
  const step = (force) => {
    if (!C.on || C.hold) return false;
    if (!joined && ctrl.finetex) join();
    const t = ctrl.time,
      now = performance.now(),
      cam = ctrl.cameraOverride,
      free = !!cam;
    const shot = free ? 'free' : shotAt(t);
    const still = lastT === t && (cam === lastCam || sameCam(cam, lastCam));
    lastCam = cam;
    if (still && !force && shot === lastShot && live()) {
      lastNow = now;
      return false;
    }
    const gap = lastT === null ? 0 : t - lastT,
      seek = gap < -1e-6 ? !(lastT - t > ctrl.duration - 0.5) : gap > 0.5;
    let cut = force || shot !== lastShot || (free && leapt(lastSeen, cam));
    lastSeen = cam;
    if (cut && raised && live() && seen.length >= 30) {
      const got = median(seen);
      if (got < b.k * 0.93) {
        b.setK(Math.max(raised, got));
        if (b.k <= raised * 1.05) raised = 0;
      }
    }
    if (cut) {
      spent = false;
      freed = 0;
      pinned = 0;
      idle = 0;
      heavy = [];
      recent = [];
      seen = [];
      bounces = 0;
      rose = false;
      droppedAt = null;
      if (free) {
        if (!roam) kFilm = b.k;
        tier = 0;
      } else tier = 0;
    } else if (live() && !free && !freed && !C.grace && now - entered > 400) {
      const lim = 16.7 - (kept_[shot] || 0),
        ms = b.measuredMs,
        want = b.expectedMs();
      const ratio = want > 0 && ms > 0 ? ms / want : 0;
      if (ms > lim + 0.5 && ratio > b.k * 1.25) heavy.push([now, ratio]);
      else if (heavy.length && ratio < b.k * 1.15) heavy = [];
      if (b.q < -0.5 && ms > lim + 0.5) {
        if (!pinned) pinned = now;
      } else pinned = 0;
      const slow = heavy.length > 30 && now - heavy[0][0] > 1000;
      if (slow || (pinned && now - pinned > 600)) {
        if (slow) {
          const v = heavy.map((h) => h[1]).sort((x, y) => x - y);
          if (!raised) raised = b.k;
          seen = [];
          b.setK(v[v.length >> 1]);
        }
        cut = true;
        freed++;
        pinned = 0;
        heavy = [];
        C.freed = (C.freed || 0) + 1;
      }
    }
    let calm = null;
    roam = free;
    const rested = live() && M && lastNow && (now - lastNow > 250 || settling);
    if (rested && M) M.flush();
    const m = live() && M ? M.read() : {};
    if (rested) {
      m.gpuMs = null;
      m.missed = false;
      m.frameMs = 1000 / 60;
    }
    const dt = !live()
      ? gap > 0 && gap < 0.5
        ? gap
        : 1 / 60
      : m.frameMs > 0
        ? Math.min(0.1, m.frameMs / 1000)
        : lastNow
          ? Math.min(0.1, (now - lastNow) / 1000)
          : 1 / 60;
    if ((cut || seek) && M) {
      M.flush();
      m.gpuMs = null;
    }
    if (live() && m.gpuMs > 0 && F.lacking) {
      const lack = F.lacking((n) => (b.qOf('geo.' + n) > 0 ? C.handles['geo.' + n].ms : 0));
      const full = b.expectedMs();
      if (lack > 0 && full > lack) m.gpuMs *= full / (full - lack);
    }
    if (raised && live() && !free && !cut && m.gpuMs > 0 && now - entered > 400) {
      const want = b.expectedMs();
      if (want > 0) {
        seen.push(m.gpuMs / want);
        if (seen.length > 120) seen.shift();
      }
    }
    C.grace = false;
    if (graceOn && live() && !free && !cut && !seek && C.k0 && C.k0 < 1.12 && b.k < 1.15) {
      grace += dt;
      if (grace > (ctrl.duration || 25)) graceOn = false;
      else {
        const want = b.expectedMs() * b.k;
        if (now - entered > 200)
          late.push([
            now,
            m.gpuMs > 0 ? m.gpuMs : 0,
            m.missed ? 1 : 0,
            m.gpuMs > 0 && want > 0 ? (m.gpuMs / want) * b.k : 0,
          ]);
        while (late.length && now - late[0][0] > 2000) late.shift();
        const over = (span, ms, share) => {
          const w = late.filter((x) => now - x[0] <= span),
            g = w.filter((x) => x[1] > 0);
          if (g.length < 15 || now - w[0][0] < span * 0.85) return false;
          return median(g.map((x) => x[1])) > ms && w.reduce((x, y) => x + y[2], 0) / w.length >= share;
        };
        if (F.done && (over(1000, 19, 0.15) || over(2000, 17.2, 0.12) || over(2000, 19, 0))) {
          graceOn = false;
          const got = median(late.filter((x) => x[3] > 0 && now - x[0] <= 1000).map((x) => x[3]));
          if (got > b.k * 1.15) {
            raised = b.k;
            seen = [];
            b.setK(got);
            cut = true;
            freed++;
          }
        }
        if (graceOn && want > 0) {
          C.grace = true;
          calm = m.gpuMs > 0 ? Math.min(m.gpuMs, want) : want;
        }
      }
    }
    if (free && FREE && live() && !cut) {
      if (now - entered > 300 && (m.gpuMs > 0 || m.missed))
        recent.push([now, m.gpuMs > 0 ? m.gpuMs : 0, m.missed ? 1 : 0]);
      while (recent.length && now - recent[0][0] > 1000) recent.shift();
      const tgt = 15.5 - held_;
      calm = tgt - 0.3;
      const g = recent.filter((x) => x[1] > 0).map((x) => x[1]);
      if (g.length >= 15 && now - entered > 1000) {
        const ms = (C.ms = median(g));
        const resF = b.resolutionStep ? b.stats().resolution.factor || 1 : 1;
        const at = (i) => ms + (rungCost(RUNGS[i]) - rungCost(seated)) * kFilm * resF;
        const last = RUNGS.length - 1,
          lost = recent.reduce((a, x) => a + x[2], 0) > 6;
        const moved = droppedAt && away(droppedAt, cam) > 0.35;
        if (moved) bounces = 0;
        let to = tier;
        if (ms > tgt + 1.8 || (lost && ms > tgt + 0.5)) {
          if (!pinned) pinned = now;
        } else pinned = 0;
        if (tier > 0 && at(tier - 1) < tgt + 0.6) {
          if (!idle) idle = now;
        } else idle = 0;
        if (pinned && now - pinned > 800 && tier < last) {
          const hard = lost || ms > 17.5;
          let from = tier;
          while (from < last - 1 && RUNGS[from + 1] >= seated - 0.05) from++;
          to = from + 1;
          while (to < last && at(to) > tgt + (hard ? 0 : 1)) to++;
          if (!hard) to = Math.min(to, from < 3 ? Math.min(3, from + 2) : from + 1);
          else to = Math.min(to, from + 3);
          if (rose && !moved) bounces++;
          rose = false;
          droppedAt = cam;
        } else if (idle && now - idle > (moved ? 400 : 1000 * Math.min(8, 2 ** bounces))) {
          to = tier - 1;
          while (to > 0 && at(to - 1) < tgt + 0.3) to--;
          rose = true;
        }
        if (to === tier && seated <= -0.95 && ms > tgt + 1) spent = true;
        if (spent && ms < tgt - 1.5 && !b.resolutionStep) spent = false;
        if (spent) calm = null;
        if (to !== tier) {
          tier = to;
          spent = false;
          cut = true;
          freed++;
          pinned = 0;
          idle = 0;
          recent = [];
          calm = null;
          C.freed = (C.freed || 0) + 1;
        }
      }
    }
    calmed = !!calm;
    if (cut || seek) real = 0;
    else if (m.gpuMs > 0) real = real ? real + (Math.min(m.gpuMs, real + 4) - real) * 0.2 : m.gpuMs;
    const fed = calm
      ? { ...m, gpuMs: calm, missed: false, frameMs: 1000 / 60, inFlight: Math.min(m.inFlight || 0, 1) }
      : m;
    const f = {
      t: free ? (tier ? end + 302 + tier * 10 : end + 150) : t,
      dt,
      shot: free && tier ? 'free' + tier : shot,
      cut,
      seek: seek && !cut,
      triangles: r.stats.triangles,
      holdK: free || C.grace,
      ...fed,
    };
    jump = cut || seek;
    here = shot;
    if (jump) {
      F.admit();
      entered = now;
    }
    try {
      b.frame(f);
    } finally {
      jump = false;
      settling = false;
    }
    if (C.light) C.light();
    if (f.cut || f.seek) seated = b.q;
    if (C.log) C.log.push(b, free || calm ? { ...f, ...m, shot } : f);
    lastT = t;
    lastNow = now;
    lastShot = C.shot = shot;
    return true;
  };
  C.step = step;
  C.midShot = (n) => {
    if (!live() || C.hold || roam || lastShot === undefined || lastShot === null) return false;
    const now = performance.now();
    if (now - lastNow > 250 || now - entered < 150) return false;
    const c = (COSTS['geo.' + n] || {})[lastShot];
    if (F.S.rest.includes(lastShot)) return false;
    return !c || c[c.length - 1][1] > 0.02;
  };
  const f0 = ctrl.renderFrame;
  const f1 = function (...a) {
    if (probing) return;
    let go = false;
    try {
      go = step(false);
    } catch (e) {
      C.on = false;
      console.warn('[finegeo] control: ' + e.message);
    }
    const timed = go && M && (live() || C.timing);
    if (!timed && M && !live()) M.rest();
    if (timed) M.begin();
    try {
      return f0.apply(this, a);
    } finally {
      if (loaded) load.draw();
      if (timed) M.end();
    }
  };
  ctrl.renderFrame = f1;
  const s0 = ctrl.settle;
  const s1 = function (...a) {
    try {
      if (!live() || shotAt(ctrl.time) !== lastShot || !!ctrl.cameraOverride !== roam) {
        if (live() && M) M.flush();
        step(false);
      }
    } catch (e) {
      /* keep */
    }
    settling = true;
    return s0.apply(this, a);
  };
  ctrl.settle = s1;
  C.probe = async (frames = 3) => {
    const k = cuts.find((c) => c.id === PROBE);
    if (!M || !k || !live() || url.k !== undefined || !b.measureK || ctrl.cameraOverride) return null;
    const t0 = ctrl.time,
      X = ctrl.finetex,
      was = performance.now(),
      playing = ctrl.playing;
    if (playing) ctrl.pause();
    const t = (k.t0 + k.t1) / 2 - 0.2;
    let n = 0;
    const draw = (i, at) => {
      ctrl.setTime(at + ++n * 0.002);
      f0.call(ctrl);
      if (loaded) load.draw();
      r.gl.flush();
    };
    let least = Infinity,
      most = 0,
      calls = 0;
    const timer = {
      async probe(fn, c) {
        const i = calls++;
        if (i === 3 && most < least * 1.08) return least;
        let lack = 0;
        const full = b.expectedMs();
        if (!F.done)
          for (const [name, v] of Object.entries(b.stats().perConsumer))
            if (name.startsWith('geo.') && name !== 'geo.lod') lack += v.ms;
        let ms = await M.M.probe(fn, i ? c : 1);
        if (full > lack) ms = (ms * full) / (full - lack);
        if (i && ms > 0) {
          least = Math.min(least, ms);
          most = Math.max(most, ms);
        }
        return least < Infinity ? least : ms;
      },
    };
    probing = true;
    jump = true;
    F.S.exact = true;
    here = k.id;
    try {
      if (X && X.set) X.set({ fixed: true });
      ctrl.setTime(t);
      f0.call(ctrl);
      C.k0 = await b.measureK(timer, draw, { shot: k.id, t, frames });
      if (C.k0 > 1.1 && !loaded) {
        least = Infinity;
        most = 0;
        calls = 1;
        C.k0 = await b.measureK(timer, draw, { shot: k.id, t, frames: 2 });
      }
    } catch (e) {
      console.warn('[finegeo] probe: ' + e.message);
    } finally {
      if (X && X.set) X.set({ fixed: false });
      ctrl.setTime(t0);
      ctrl.resetHistory();
      probing = false;
      jump = false;
      F.S.exact = capture || fixed;
      lastShot = undefined;
      lastT = null;
      M.flush();
      C.probeMs = performance.now() - was;
      if (playing) ctrl.play();
    }
    return C.k0;
  };
  C.restart = async () => {
    b.setFixed(null);
    b.reset();
    graceOn = !F.done;
    grace = 0;
    late = [];
    raised = 0;
    lastShot = undefined;
    return C.probe();
  };
  const all = F.apply;
  F.apply = (q) => {
    C.hold = true;
    F.S.exact = true;
    here = null;
    for (const c of L.list) c.apply(0);
    all(q);
  };
  C.resume = () => {
    C.hold = false;
    F.S.exact = capture || fixed;
    b.reset();
    if (C.k0) b.setK(C.k0);
    lastShot = undefined;
    for (const c of F.consumers) c.apply(0);
  };
  C.dispose = () => {
    C.on = false;
    if (ctrl.renderFrame === f1) ctrl.renderFrame = f0;
    if (ctrl.settle === s1) ctrl.settle = s0;
    vl.cfg.tau = tau0;
    if (undoGi) undoGi();
    L.dispose();
    if (M) M.dispose();
    if (load) load.dispose();
    if (ctrl.finetex && ctrl.finetex.attach)
      try {
        ctrl.finetex.attach(null);
      } catch (e) {
        /* gone */
      }
  };
  return C;
}
