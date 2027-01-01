import * as LOD from '../lodstall/lod-contract.js';
import * as B from './budget/index.js';
import { pick, costFn } from './budget/alloc.js';
import PLAN from './plan.js';

const off = (v) => v === 0 || v === false || v === '0' || v === 'off';
const mapQ = B.mapQLog;
const reg = () => (globalThis.__geoQ ||= { list: [], q: {} });

function settings(opts) {
  let search = '';
  try {
    search = location.search || '';
    if (window.parent && window.parent !== window)
      search = (window.parent.location.search || '') + '&' + search.slice(1);
  } catch (e) {}
  const u = B.optionsFromUrl(search.replace(/^&/, '?')) || {};
  const o = { ...u };
  if (opts.q !== undefined && opts.q !== null && isFinite(+opts.q)) o.q = +opts.q;
  if (opts.reserve !== undefined && off(opts.reserve)) o.reserveMs = 0;
  if (opts.k !== undefined && +opts.k > 0) o.k = +opts.k;
  if (opts.capture || opts.follow) o.capture = true;
  if (opts.res !== undefined) o.resolution = off(opts.res) ? 'never' : 'allow';
  if (opts.budget !== undefined && off(opts.budget)) {
    o.q = 0;
    o.off = true;
  }
  if (opts.platesFast !== undefined && off(opts.platesFast) && o.q === undefined) {
    o.q = 1;
    o.baking = true;
  }
  return o;
}

export function prepare(opts) {
  if (off(opts.geo)) {
    globalThis.__geoQ = { list: [], q: {} };
    return null;
  }
  const o = settings(opts),
    G = (globalThis.__geoQ = { list: [], q: {} });
  const q0 = o.off ? 0 : (o.q ?? 1);
  G.q = new Proxy({}, { get: (_, k) => (typeof k === 'string' && k !== 'gi' ? q0 : undefined) });
  G.baking = !!o.baking;
  return o;
}

const planAt = (s, t) => {
  const K = s.keys;
  let i = 0;
  while (i < K.length - 1 && K[i + 1].t <= t) i++;
  const a = K[i],
    b = K[i + 1];
  return !b || t <= a.t ? a.q : a.q + ((b.q - a.q) * (t - a.t)) / (b.t - a.t || 1);
};
const zero = (c) =>
  !c || (Array.isArray(c) ? c.every((x) => !x[1]) : typeof c === 'object' && Object.values(c).every(zero));

function share(b, put, keep) {
  const G = { list: [], q: 0, shot: '', jump: true, enter: true, dt: 0, sum: -1 };
  const at = (e, shot) => {
    let k = e.k[shot];
    if (k === undefined) {
      const ms = Math.max(0, costFn(pick(e.cost, shot))(e.max)),
        w = pick(e.weight, shot) ?? 1;
      k = e.k[shot] = Math.min(3, Math.max(0.5, Math.pow((w * w) / Math.max(0.4, ms), 0.5)));
    }
    return k;
  };
  G.run = () => {
    const g = Math.max(0, Math.min(1, b.q));
    for (const e of G.list) {
      let v =
        g <= 0 ? 0 : g >= 1 ? e.max : e.max * Math.pow((g * at(e, G.shot)) / (1 + (at(e, G.shot) - 1) * g), e.ease);
      if (e.floor) {
        const want = (G.held ? g : Math.max(g, G.top || 0)) >= (PLAN.enterAt ?? 0.1) - 1e-6;
        if (G.enter || e.on === undefined) {
          e.on = want;
          e.rise = 1;
        } else if (!e.on && G.moved && want) {
          e.on = true;
          e.rise = 0;
          e.v = 0;
        }
        v = e.on ? e.floor + (e.max - e.floor) * (v / e.max) : 0;
        if (e.on && e.rise < 1) {
          e.rise = G.jump ? 1 : Math.min(1, e.rise + G.dt / 1.5);
          if (e.rise < 1) {
            v = e.keep ? v * e.rise : 0.25 * e.rise;
            e.v = v;
            if (e.keep && keep) keep(e);
            put(e, v);
            continue;
          }
        }
        if (e.keep && keep) keep(e);
      }
      if (e.onCut && !G.jump && e.v !== null) v = e.v;
      else if (!G.jump && e.v !== null) {
        const d = e.rate * G.dt;
        v = e.v + Math.max(-d * 1.5, Math.min(d, v - e.v));
      }
      if (v !== e.v) {
        e.v = v;
        put(e, v);
      }
    }
  };
  G.h = b.add({
    name: 'detail',
    kind: 'geometry',
    min: 0,
    max: 1,
    cost: [
      [0, 0],
      [1, 2],
    ],
    apply: () => G.run(),
  });
  G.add = (o, cost, weight, max, rate, onCut, ease = 1, floor = 0) => {
    const e = {
      o,
      cost,
      weight,
      max,
      rate,
      onCut,
      ease,
      floor,
      keep: !!(floor && typeof o.c.holdForm === 'function'),
      k: {},
      v: null,
    };
    G.list.push(e);
    G.total();
    G.run();
    return e;
  };
  G.drop = (e) => {
    G.list = G.list.filter((x) => x !== e);
    G.total();
  };
  G.total = () => {
    const s = G.list.reduce((a, e) => a + Math.max(0, costFn(pick(e.cost, ''))(e.max) || 0), 0);
    if (s !== G.sum) {
      G.sum = s;
      G.h.set({
        cost: [
          [0, 0],
          [1, Math.max(0.5, s)],
        ],
      });
    }
  };
  return G;
}

function away(A, cam) {
  const P = cam.position,
    T = cam.target;
  let x = T[0] - P[0],
    y = T[1] - P[1],
    z = T[2] - P[2];
  const L = Math.hypot(x, y, z) || 1;
  x /= L;
  y /= L;
  z /= L;
  let dp = Math.hypot(P[0] - A.p[0], P[1] - A.p[1], P[2] - A.p[2]) / A.r;
  if (A.t) dp = Math.max(dp * 0.7, Math.hypot(T[0] - A.t[0], T[1] - A.t[1], T[2] - A.t[2]) / A.rt);
  const turn = Math.acos(Math.max(-1, Math.min(1, x * A.d[0] + y * A.d[1] + z * A.d[2]))) / A.a;
  const size = Math.log((L * Math.tan(cam.fovY / 2)) / A.s) / A.z;
  return Math.max(dp, turn, Math.abs(size));
}

export function start(o, { S, R, shots, scale }) {
  if (!o) return null;
  const G = reg(),
    dev = (R.host && R.host.d) || null;
  const common = { targetMs: 15.5, limitMs: 16.7, resolution: 'auto', ...(PLAN.tuning ? { tuning: PLAN.tuning } : {}) };
  for (const k of ['q', 'capture', 'k', 'off', 'reserveMs', 'resolution']) if (o[k] !== undefined) common[k] = o[k];
  const film = B.createBudget({
    ...common,
    ...(PLAN.filmTuning ? { tuning: { ...PLAN.tuning, ...PLAN.filmTuning } } : {}),
    floorK: true,
    missK: true,
    plan: PLAN.film,
    key: 'night-market-lit',
  });
  const free = B.createBudget({
    ...common,
    pinK: true,
    tuning: { maxTrimUp: 2, ...PLAN.tuning, ...PLAN.freeTuning },
    plan: PLAN.free,
  });
  if (!o.capture && o.k === undefined) free.setK(1);
  const anchors = PLAN.anchors || null;
  let anchor = null,
    lastP = null,
    lastD = null;
  const timed = !!(dev && dev.queue && !o.capture);
  let timer = null;
  const mkTimer = () =>
    (timer ||= timed ? B.createGpuTimer(dev, { trackSubmits: false, ...(PLAN.timer || {}) }) : null);
  let again = false,
    lastSig = '',
    calm = 0,
    filling = 0,
    calmShot = '';
  const fills = () => {
    const V = globalThis.__shade;
    return !!(V && V.info && V.info.state === 'compiling');
  };
  const hosted = typeof globalThis.__gallery?.draw === 'function' && !o.capture;
  const knob = (area, lo, hi) => {
    let last = 1;
    return (q) => {
      const e = Math.round(mapQ(q, lo, 1, hi) * 50) / 50;
      if (e === last) return;
      last = e;
      LOD.set(S, e === 1 ? null : { err: e }, area);
    };
  };
  const own = [
    {
      name: 'food-lod',
      kind: 'geometry',
      weight: 1.2,
      cost: PLAN.cost.food,
      filmCost: PLAN.cost.foodFilm,
      max: 0,
      apply: knob('food', 2, 1),
    },
    {
      name: 'stall-lod',
      kind: 'geometry',
      weight: 0.8,
      cost: PLAN.cost.stall,
      filmCost: null,
      max: 0,
      apply: knob('stall', 2, 1),
    },
    {
      name: 'props-lod',
      kind: 'geometry',
      weight: 1,
      cost: PLAN.cost.props,
      filmCost: null,
      max: 0,
      apply: knob('props', 2, 1),
    },
  ];
  if (LOD.cfg(S).on && !(S.opts && S.opts.lod !== undefined)) G.list.push(...own);
  if (scale) {
    const RS = PLAN.res || { lo: 0.7, free: 0.75, film: 0.5 },
      px = (q) => B.mapQ(q, RS.lo, 1, 1);
    let last = 1;
    G.list.push({
      name: 'resolution',
      kind: 'resolution',
      own: true,
      min: -1,
      max: 0,
      steps: [-1 / 3, -2 / 3, -1],
      scale: (q) => 1 - RS.free * (1 - px(q) ** 2),
      filmScale: (q) => 1 - RS.film * (1 - px(q) ** 2),
      apply: (q) => {
        const k = Math.round(px(q) * 100) / 100;
        if (k !== last) {
          last = k;
          scale(k);
        }
      },
    });
  }
  const keepForm = (x, on) => {
    const v = on === true ? 1 : on ? Math.max(0.01, Math.round(on * 60) / 60) : 0;
    if (x.kept === v) return;
    x.kept = v;
    try {
      x.c.holdForm(v);
    } catch (err) {
      console.warn(err);
    }
  };
  const upA = share(
    film,
    (e, v) => {
      const x = e.o;
      x.ua = v;
      x.qa = v > 0 ? v : x.da;
      if (mode === 'film') x.safe(x.qa);
    },
    (e) => {
      if (mode === 'film') keepForm(e.o, e.on);
    },
  );
  const upB = share(
    free,
    (e, v) => {
      const x = e.o;
      x.ub = v;
      x.qb = v > 0 ? v : x.db;
      if (mode === 'free') x.put(x.qb);
    },
    (e) => {
      if (mode === 'free') keepForm(e.o, e.on && e.rise < 1 ? Math.max(0.01, e.rise) : e.on);
    },
  );
  const known = new Map(),
    has = new Set(PLAN.free.shots.map((s) => s.name)),
    startOf = Object.fromEntries(PLAN.free.shots.map((s) => [s.name, s.start || 0]));
  let seen = [],
    mode = 'film',
    list = null,
    count = -1,
    lastNow = 0,
    cur = film,
    frames = 0,
    tris = 0,
    dead = false,
    pinned = null;
  let gi = null,
    giAt = -1,
    heavy = 1;
  const light = (view, q) => {
    const L = S.gi;
    if (!gi || !L) return;
    const own = (view && L.plan && L.plan[view]) ?? 0;
    const v =
      Math.round(
        own *
          (q >= 0 || o.off || (mode === 'film' && !api.held && (api.k0 || o.k || 1) < (PLAN.lightK ?? 1.5))
            ? 1
            : Math.max(0, 1 + q * 1.5)) *
          50,
      ) / 50;
    if (v !== giAt) {
      giAt = v;
      try {
        gi.apply(v);
      } catch (err) {
        console.warn('frame budget: light left alone (' + err + ')');
        gi = null;
      }
    }
  };
  const adopt = () => {
    const F = globalThis.__fine;
    if (F && (F.consumer || F.apply) && !G.list.some((c) => c.kind === 'texture'))
      G.list.push(
        F.consumer || {
          name: 'fine-textures',
          kind: 'texture',
          cost: [
            [-1, -0.5],
            [0, 0],
            [1, 0.5],
          ],
          apply: (q) => F.apply(q),
        },
      );
    let same = list === G.list && count === G.list.length;
    if (same)
      for (let i = 0; i < count; i++)
        if (seen[i] !== list[i]) {
          same = false;
          break;
        }
    if (same) return;
    list = G.list;
    count = list.length;
    seen = list.slice();
    const other = list.some((c) => c && c.kind === 'resolution' && !c.own);
    for (const [n, e] of known) {
      if (!list.includes(e.c)) {
        e.a && e.a.remove();
        e.b && e.b.remove();
        e.sa && upA.drop(e.sa);
        e.sb && upB.drop(e.sb);
        known.delete(n);
      } else if (other && e.c.own && e.b) {
        e.b.remove();
        e.b = null;
        e.qb = 0;
        if (mode === 'free') e.safe(0);
      }
    }
    for (const c of list) {
      if (!c || known.has(c.name) || typeof c.apply !== 'function') continue;
      if (c.kind === 'gi' && S.gi && S.gi.plan) {
        gi = c;
        giAt = -1;
        continue;
      }
      const e = { c, qa: null, qb: null, ua: 0, ub: 0, da: 0, db: 0 };
      known.set(c.name, e);
      const over = (PLAN.over || {})[c.name] || {};
      const base = {
        name: c.name,
        kind: c.kind || 'geometry',
        weight: over.weight ?? c.weight ?? 1,
        min: over.min ?? c.min ?? -1,
        max: over.max ?? c.max ?? 1,
        onCut: false,
        ...((over.rate ?? c.rate) ? { rate: over.rate ?? c.rate } : {}),
      };
      const res = c.kind === 'resolution';
      if (res) {
        delete base.rate;
        if (c.steps) base.steps = c.steps;
        if (c.scale) base.scale = c.scale;
      } else if (c.onCut) base.rate = c.rate || 0.5;
      const safe = (q) => {
        if (e.bad) return;
        try {
          c.apply(q);
        } catch (err) {
          e.bad = true;
          console.warn('frame budget: ' + c.name + ' left alone (' + err + ')');
        }
      };
      e.safe = safe;
      const fc = over.filmCost ?? c.filmCostByShot ?? c.filmCost;
      let lc = over.cost ?? c.cost;
      if (!over.cost && Array.isArray(lc) && fc && typeof fc === 'object' && !Array.isArray(fc) && fc.default) {
        const T = { default: lc };
        for (const sh of shots) {
          T['free-' + sh.name] = fc[sh.name] || fc.default;
          if (fc[sh.name]) T['close-' + sh.name] = lc;
          else T['close-' + sh.name] = fc.default;
        }
        lc = T;
      }
      e.fixedInFilm = res ? !c.filmScale && zero(fc) : zero(fc);
      const rate = over.rate ?? c.rate ?? (base.kind === 'geometry' ? 0.4 : 0.6);
      if (!e.fixedInFilm) {
        if (res)
          e.a = film.add({
            ...base,
            onCut: true,
            ...(c.filmScale ? { scale: c.filmScale } : {}),
            ...(fc ? { cost: fc } : {}),
            apply: (q) => {
              e.qa = q;
              if (mode === 'film') safe(q);
            },
          });
        else {
          const w = over.filmWeight ?? base.weight;
          e.qa = 0;
          if (base.min < 0)
            e.a = film.add({
              ...base,
              max: 0,
              cost: fc,
              weight: w,
              ...(c.onCut ? { onCut: true } : {}),
              apply: (q) => {
                e.da = q;
                e.qa = e.ua > 0 ? e.ua : q;
                if (mode === 'film') safe(e.qa);
              },
            });
          if (base.max > 0) e.sa = upA.add(e, fc, w, base.max, rate, !!c.onCut, over.ease, over.floor ?? c.floor);
          else if (mode === 'film') safe(e.qa);
        }
      }
      if (other && c.own) e.qb = 0;
      else if (over.skip) {
        e.qb = 0;
        if (mode === 'free') safe(0);
      } else if (over.hold !== undefined) {
        e.qb = o.off ? 0 : over.hold;
        if (mode === 'free') safe(e.qb);
      } else if (!(c.min === 0 && c.max === 0)) {
        e.put = safe;
        if (res)
          e.b = free.add({
            ...base,
            onCut: false,
            ...(lc ? { cost: lc } : {}),
            apply: (q) => {
              e.qb = q;
              if (mode === 'free') e.put(q);
            },
          });
        else {
          const lo = over.freeMin ?? base.min;
          e.qb = 0;
          if (lo < 0)
            e.b = free.add({
              ...base,
              min: lo,
              max: 0,
              rate: 1.5,
              onCut: false,
              ...(lc ? { cost: lc } : {}),
              apply: (q) => {
                e.db = q;
                e.qb = e.ub > 0 ? e.ub : q;
                if (mode === 'free') e.put(e.qb);
              },
            });
          if (base.max > 0) e.sb = upB.add(e, lc, base.weight, base.max, rate, false, over.ease, over.floor ?? c.floor);
          else if (mode === 'free') e.put(e.qb);
        }
      }
      if (e.fixedInFilm && mode === 'film') hold(e);
    }
  };
  const hold = (e) => {
    if (e.c.kind === 'resolution') return e.safe(0);
    try {
      e.safe(o.off ? 0 : o.q !== undefined ? Math.max(e.c.min ?? -1, Math.min(e.c.max ?? 1, o.q)) : (e.c.max ?? 1));
    } catch (err) {
      console.warn(err);
    }
  };
  const count3 = () => {
    let n = 0;
    const P = globalThis.__lod && globalThis.__lod.parts;
    if (P)
      for (const k in P) {
        try {
          const r = P[k]();
          if (r && r.drawn) n += r.drawn;
        } catch (e) {}
      }
    return n;
  };
  const api = {
    film,
    free,
    o,
    get timer() {
      return mkTimer();
    },
    get b() {
      return cur;
    },
    get mode() {
      return mode;
    },
    before(t, i, live, cut, still, cam) {
      if (dead) return;
      try {
        const P = cam && cam.position,
          Tg = cam && cam.target,
          sig = P && Tg ? t + ',' + P[0] + ',' + P[1] + ',' + P[2] + ',' + Tg[0] + ',' + Tg[1] + ',' + cam.fovY : '';
        again = hosted && !cut && !still && sig !== '' && sig === lastSig && !api.held && !pinned;
        lastSig = sig;
        if (again) return;
        if (hosted && lastNow && performance.now() - lastNow > 250 && timer) timer.flush();
        mkTimer();
        if (timer && PLAN.filmOffset !== undefined && ((live ? 'free' : 'film') !== mode || !frames))
          timer.offsetMs = live ? ((PLAN.timer && PLAN.timer.offsetMs) ?? null) : PLAN.filmOffset;
        const m = live ? 'free' : 'film',
          now = performance.now();
        if (live && anchors && P && Tg) {
          const D = [Tg[0] - P[0], Tg[1] - P[1], Tg[2] - P[2]],
            L = Math.hypot(D[0], D[1], D[2]) || 1;
          D[0] /= L;
          D[1] /= L;
          D[2] /= L;
          if (m === mode && lastP && cut && api.cuts !== -1)
            cut =
              Math.hypot(P[0] - lastP[0], P[1] - lastP[1], P[2] - lastP[2]) > 1 ||
              D[0] * lastD[0] + D[1] * lastD[1] + D[2] * lastD[2] < 0.7;
          else if (m === mode && lastP && D[0] * lastD[0] + D[1] * lastD[1] + D[2] * lastD[2] < 0.7) cut = true;
          lastP = [P[0], P[1], P[2]];
          lastD = D;
        } else lastP = null;
        if (m !== mode) {
          mode = m;
          cur = live ? free : film;
          cut = true;
          for (const e of known.values()) {
            const q = live ? e.qb : e.qa,
              s = live ? e.sb : e.sa;
            if (s && s.keep) keepForm(e, s.on);
            else if (e.kept !== undefined) keepForm(e, false);
            if (!live && e.fixedInFilm) hold(e);
            else if (q !== null) (live && e.put ? e.put : e.safe)(q);
          }
        }
        adopt();
        const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 1 / 60;
        lastNow = now;
        if (cut && timer) timer.flush();
        const r = timer ? timer.read() : { gpuMs: null };
        if (r.frameMs > 250) {
          r.frameMs = 16.7;
          r.missed = false;
        }
        const name = (shots[i] && shots[i].name) || 'film';
        let shot = name;
        if (live && anchors) {
          let best = null,
            bd = 1;
          if (P && Tg) {
            for (const A of anchors) {
              const v = away(A, cam);
              if (v < bd) {
                bd = v;
                best = A;
              }
            }
            if (anchor && !cut && best !== anchor) {
              const v = away(anchor, cam);
              if (v < 1.25 && v < bd + 0.3) best = anchor;
            }
          }
          anchor = best;
          shot = best ? best.name : 'free';
        } else if (live) {
          const near = cam && PLAN.close && cam.fovY < (PLAN.close[name] || 0);
          shot = has.has((near ? 'close-' : 'free-') + name) ? (near ? 'close-' : 'free-') + name : 'free';
        }
        if (frames++ % 30 === 0) tris = count3();
        const f = { t: live ? (startOf[shot] || 0) + (anchors ? t : 0) : t, dt, shot, cut, ...r, triangles: tris };
        if (live && timer && !api.held) {
          if (cut || shot !== calmShot) {
            calm = PLAN.calmS ?? 0.4;
            filling = 0;
            calmShot = shot;
          }
          const busy = calm <= 0 && filling < 1.5 && fills();
          if (busy) filling += dt;
          if (calm > 0 || busy) {
            calm -= dt;
            f.gpuMs = null;
            f.missed = false;
            f.inFlight = 0;
            f.saturated = false;
            f.stall = false;
            f.frameMs = 16.7;
          }
        } else if (!live) calmShot = '';
        heavy = (live && PLAN.heavy && PLAN.heavy[shot]) || 1;
        if (heavy !== 1) {
          if (f.gpuMs > 0) f.gpuMs *= heavy;
          if (f.cpuMs > 0) f.cpuMs *= heavy;
          if (f.frameMs > 0) {
            f.frameMs = Math.max(Math.min(f.frameMs, 16.7), f.frameMs * heavy);
            if (f.missed && f.frameMs < 25) f.missed = false;
          }
        }
        if (api.feed) Object.assign(f, api.feed(f));
        const auto = o.q === undefined && !o.capture && !o.off && !api.held;
        if (auto && still) {
          const P = (live ? PLAN.free : PLAN.film).shots.find((x) => x.name === shot);
          cur.setFixed(P ? planAt(P, f.t) : 0);
          pinned = cur;
          f.cut = true;
        } else if (pinned) {
          pinned.setFixed(null);
          pinned = null;
          f.cut = true;
        }
        G.live = auto && !still;
        const U = live ? upB : upA;
        const glide = G.live && live && !f.cut && U.shot !== '';
        U.jump = !G.live || !!f.cut || (U.shot !== shot && !glide);
        U.enter = U.jump && !(api.held && (U.seen === shot || (live && anchors)) && !cut);
        U.moved = glide && U.shot !== shot;
        U.seen = shot;
        U.shot = shot;
        U.dt = dt;
        U.held = !!api.held;
        U.top =
          live && anchors && (U.enter || U.moved) && !api.held
            ? Math.max(0, ...(PLAN.free.shots.find((x) => x.name === shot) || { keys: [] }).keys.map((x) => x.q)) -
              (free.k > 1.12 ? 9 : 0)
            : 0;
        cur.frame(f);
        U.run();
        light(cam ? cam.view : name, cur.q);
        U.jump = U.enter = true;
        U.moved = false;
        U.top = 0;
        if (api.log) api.log(cur, f);
        if (timer) timer.begin();
      } catch (e) {
        dead = true;
        console.warn('frame budget off: ' + (e.stack || e));
      }
    },
    after() {
      if (again) return;
      if (api.load) api.load();
      if (timer && !dead)
        try {
          timer.end();
        } catch (e) {
          dead = true;
        }
    },
    stats() {
      const s = cur.stats(),
        per = { ...s.perConsumer };
      delete per.detail;
      for (const [n, e] of known) {
        const q = mode === 'free' ? e.qb : e.qa;
        if (q !== null && (per[n] || (mode === 'free' ? e.sb : e.sa))) per[n] = { q, ms: per[n] ? per[n].ms : 0 };
      }
      if (mode === 'free' && heavy !== 1)
        for (const k of ['measuredMs', 'p95Ms', 'targetMs', 'cpuMs']) if (s[k] > 0) s[k] /= heavy;
      return { mode, ...s, perConsumer: gi ? { ...per, gi: { q: giAt, ms: 0 } } : per };
    },
    triangles: count3,
    async probe(draw, px) {
      api.drawAt = draw;
      if (!timed || o.q !== undefined || o.capture || o.off || o.k !== undefined || !PLAN.probed || !shots[0])
        return null;
      const P = PLAN.film.shots.find((s) => s.name === shots[0].name),
        pl = S.speed && S.speed.plates;
      if (!P || (pl && pl.shots && !pl.shots().some((s) => s.name === P.name))) return null;
      try {
        adopt();
        mode = 'film';
        upA.shot = P.name;
        const size = (px ? Math.min(1.5, Math.max(0.6, 0.5 + 0.5 * (px / (1920 * 1080)))) : 1) * (PLAN.probeK || 1);
        const tm = mkTimer();
        let best = 0;
        let more = 3;
        const t = {
          probe: async (fn, n) => {
            if (more) {
              if (!best) {
                await tm.probe(fn, 4);
                best = Infinity;
              }
              for (let i = 0; i < more; i++) best = Math.min(best, await tm.probe(fn, n));
              more = 0;
              api.probeMs = best;
            }
            return best / size;
          },
        };
        const once = () =>
          film.measureK(
            t,
            (i, at) => {
              light(P.name, film.q);
              draw(at - P.start + i / 240);
              if (api.load) api.load();
            },
            { shot: P.name, t: P.start + (PLAN.probeAt ?? 0.25), frames: 5 },
          );
        let k = await once();
        if (k > 1.06) {
          await new Promise((r) => setTimeout(r, 100));
          more = 6;
          const k2 = await once();
          if (k2) k = Math.min(k, k2);
        }
        const k1 = k && k > 0.94 && k < (PLAN.nearK ?? 1.25) ? 1 : k;
        if (k1) film.setK(k1);
        if (k1) {
          free.setK(k1);
          api.k0 = k1;
        }
        return k1;
      } catch (e) {
        mode = 'film';
        console.warn('frame budget: no measure of this machine (' + e + ')');
        return null;
      }
    },
    form(on) {
      const U = mode === 'free' ? upB : upA,
        e = U.list.find((x) => x.floor);
      if (on === undefined) return e ? !!e.on : null;
      for (const x of U.list) if (x.floor) x.on = on;
      U.enter = false;
      U.run();
      U.enter = true;
      return on;
    },
    fix(q, r, shot, stay) {
      api.held = q !== null;
      upA.held = upB.held = api.held;
      pinned = null;
      if (shot) (mode === 'free' ? upB : upA).shot = shot;
      upA.enter = upB.enter = !stay;
      film.setFixed(q, r, shot);
      free.setFixed(q, r, shot);
      upA.run();
      upB.run();
      upA.enter = upB.enter = true;
    },
    dispose() {
      dead = true;
      if (timer && timer.dispose) timer.dispose();
      if (globalThis.__budget === api) delete globalThis.__budget;
    },
  };
  adopt();
  globalThis.__budget = api;
  S.budget = api;
  return api;
}
