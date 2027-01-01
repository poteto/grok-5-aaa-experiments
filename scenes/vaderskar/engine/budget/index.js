import { createBudget, createRunLog, optionsFromUrl, solveCurve, costFn } from './core.js';
import { createPace, flowingCost } from './pace.js';
import { adaptPlan, freeCurve, freeCostOf } from './adapt.js';
import { createTriCounter, readableArgs } from './tris.js';
import { createKnobs } from './knobs.js';
import { snapshot, createTrace, isRecording, createReplay } from './replay.js';
import { PLAN, SETTINGS } from './plan.js';

const registry = () => {
  const R = (globalThis.__vkQuality ||= { list: [] });
  if (!Array.isArray(R.list)) R.list = [];
  return R;
};
const taken = new WeakSet();
const num = (v) => (v !== undefined && v !== null && v !== '' && Number.isFinite(+v) ? +v : undefined);

export function budgetOptions(options) {
  if (!options || typeof options !== 'object') return options;
  const keys = ['q', 'reserve', 'budget', 'k', 'levels', 'split'].filter((k) => k in options);
  if (!keys.length) return options;
  const o = { ...options },
    mine = {};
  for (const k of keys) {
    mine[k] = o[k];
    delete o[k];
  }
  Object.defineProperty(o, '__budget', { value: mine, enumerable: false, configurable: true });
  pendingOpts = mine;
  return o;
}
let pendingOpts = null;

function search() {
  let s = '';
  try {
    s = globalThis.location?.search || '';
  } catch {}
  try {
    if (globalThis.parent && globalThis.parent !== globalThis && globalThis.parent.location?.search) {
      const a = new URLSearchParams(globalThis.parent.location.search);
      for (const [k, v] of new URLSearchParams(s)) a.set(k, v);
      s = '?' + a;
    }
  } catch {}
  return s;
}

export function budgetBegin(host) {
  const mine = pendingOpts;
  pendingOpts = null;
  try {
    readableArgs(host.device);
  } catch {}
  return { mine, from: registry().list.length };
}

export function attachBudget(eng, ctx = {}) {
  try {
    return attach(eng, ctx);
  } catch (e) {
    try {
      eng.E.host.warn('budget off: ' + (e?.message || e));
    } catch {}
    return eng;
  }
}

const ZERO = [
  [-1, 0],
  [0, 0],
  [1, 0],
];
const costAt = (c, q) => {
  if (q <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++)
    if (q <= c[i][0]) {
      const a = c[i - 1],
        b = c[i];
      return a[1] + ((b[1] - a[1]) * (q - a[0])) / (b[0] - a[0] || 1);
    }
  return c[c.length - 1][1];
};
const rnd = (x) => (Number.isFinite(x) ? Math.round(x * 1000) / 1000 : x);

function attach(eng, ctx) {
  const E = eng.E,
    host = E.host,
    L = E.layout,
    dev = E.device;
  const S = {
    targetMs: 15.5,
    limitMs: 16.7,
    reserveMs: { gi: 0, physics: 0 },
    scales: [1, 0.86, 0.72],
    closeMs: { default: 1.5 },
    ...SETTINGS,
  };
  const url = optionsFromUrl(search()),
    m = ctx.mine || {};
  if (num(m.q) !== undefined) url.q = +m.q;
  if (num(m.k) !== undefined) url.k = +m.k;
  const asLive = m.k === 'live' || /[?&]k=live\b/.test(search());
  if (num(m.reserve) !== undefined) url.reserveMs = Math.max(0, +m.reserve);
  if (m.budget === 0 || m.budget === false || m.budget === '0') url.off = true;
  if (url.q !== undefined) url.q = Math.max(-1, Math.min(1, url.q));
  const query = new URLSearchParams(search());
  const given = m.levels ?? query.get('levels') ?? undefined;
  let replay = null,
    trace = null,
    lastLive = null,
    lastTrace = null,
    keptAt = 0;
  const stored = (k) => {
    try {
      return JSON.parse(localStorage.getItem('frame-budget-' + k + ':vaderskar'));
    } catch {
      return null;
    }
  };
  const keep = (k, v) => {
    try {
      localStorage.setItem('frame-budget-' + k + ':vaderskar', JSON.stringify(v));
    } catch {}
  };
  const recording = (x, o) => {
    if (x === 'last' || x === 'levels' || x === '1' || x === true) x = lastLive || stored('levels');
    else if (x === 'trace') x = lastTrace || stored('trace');
    if (!x) {
      host.warn('[budget] no recorded levels to replay');
      return null;
    }
    try {
      return createReplay(x, o);
    } catch (e) {
      host.warn('[budget] levels: ' + (e?.message || e));
      return null;
    }
  };
  if (given !== undefined && given !== null && given !== '0') replay = recording(given);
  const splitFree = (m.split ?? query.get('split') ?? S.split ?? 'free') !== 'film';
  let capture = !!(host.capture || url.capture || replay),
    fixedQ = replay ? replay.now.q : (url.q ?? null);
  let measured = PLAN && PLAN.shots?.length ? PLAN : null,
    plan = measured;
  const warn = (n, e) => host.warn(`[budget] ${n}: ${e?.message || e}`);
  const shots = L.shots || [],
    names = shots.map((s) => s.name);
  const indoor = shots.find((s) => s.name === 'interior');
  const levels = S.scales.map((x, i) => (i && E.scale !== 1 && Math.abs(E.scale * x - 1) < 0.01 ? x - 0.02 : x)),
    canScale = levels.length > 1 && !host.options?.scale;
  let gate = canScale ? url.resolution || 'auto' : 'never';
  let k0 = url.k ?? remembered() ?? S.k0 ?? 1,
    probed = null,
    perShot = {};
  const FREE = '~free';
  const freeCost = (n) => (typeof S.freeCost === 'number' ? S.freeCost : (S.freeCost?.[n] ?? 1.1));
  const own = (s) => {
    const c = s.keys[0].curve;
    if (costAt(c, 0) - costAt(c, -1) < 0.1) s = { ...s, floor: Math.min(0, ...s.keys.map((k) => k.q)) };
    return scaled(s);
  };
  const scaled = (s) => {
    const f = perShot[s.name];
    return f
      ? { ...s, keys: s.keys.map((k) => ({ ...k, curve: k.curve.map(([q, a, c]) => [q, a * f, (c ?? a) * f]) })) }
      : s;
  };
  let capK = url.k;
  const recall = () => {
    try {
      const v = JSON.parse(localStorage.getItem('frame-budget-live:vaderskar'));
      if (v?.k > 0) {
        capK = v.k;
        perShot = v.perShot || {};
      }
    } catch {}
  };
  if (capture && asLive) recall();
  const freeTune = {
    kSlowS: 1,
    holdWindowS: 0.6,
    p95WindowS: 1,
    upWaitS: 0.4,
    maxUpWaitS: 4,
    upRate: 0.6,
    downRate: 1,
    acquireUpRate: 0.8,
    freeUpRate: 0.8,
    upMsRate: 2.5,
    resWaitS: 1,
    stuckMinMs: 1e9,
    ...(S.freeTune || {}),
  };
  const freeCurves = {};
  const livePlan = () => {
    if (!plan || (fixedQ !== null && !splitFree && !replay)) return plan;
    if (capture && fixedQ === null) return Object.keys(perShot).length ? { ...plan, shots: plan.shots.map(own) } : plan;
    return {
      ...plan,
      shots: [
        ...plan.shots.map(own),
        ...plan.shots.map((s) => {
          const here = [...live.values()]
            .map((e) => e.def)
            .filter((d) => active(d, s.name) || roams(d, s.name))
            .map((d) => ({ ...spec(d), max: d.max ?? 1, cost: costIn(d, s.name, true), weight: both(d.weight ?? 1) }));
          const curve = freeCurve(s.keys[s.keys.length >> 1].curve, freeCost(s.name), here, s.name + FREE);
          const lo = curve[4][1] - curve[0][1] < (S.freeFloorMs ?? 0.4) ? 0 : -1;
          freeCurves[s.name] = { curve, lo };
          const fq =
            Math.floor(solveCurve(curve, S.targetMs - (plan.marginMs || 0), S.limitMs, 0, 1, lo, 1) * 1000) / 1000;
          return {
            name: s.name + FREE,
            start: 1e6 + s.start,
            end: 1e6 + s.end,
            min: lo,
            max: 1,
            keep: false,
            own: true,
            tune: freeTune,
            ...(lo > -1 && { floor: lo }),
            keys: [{ t: 0, q: fq, ms: costAt(curve, fq), p95: curve[4][2], curve }],
          };
        }),
      ],
    };
  };
  const tuning = { lagFrames: 0, acquireS: 0.6, kTrustMs: 0, resK: 1.12, resKOff: 1.08, ...(S.tuning || {}) };
  const make = () => {
    const c = createBudget({
      targetMs: S.targetMs,
      limitMs: S.limitMs,
      reserveMs: S.reserveMs,
      plan: livePlan(),
      key: 'vaderskar',
      tuning,
      ...url,
      resolution: gate,
      capture,
      q: fixedQ ?? undefined,
      ...(capture ? (capK ? { k: capK } : {}) : { k: k0 }),
    });
    if (!capture && plan) c.setK(k0);
    return c;
  };
  const live = new Map(),
    claimed = new Set();
  let b = make();
  let pace = null;
  const counter = createTriCounter(E, { every: capture ? 0 : 30 });
  const knobs = createKnobs(E, eng, () => counter.last, S.knobs);
  let shotNow = names[0],
    roaming = false,
    extraCosts = {};
  const costOf = (def) => {
    let c = def.cost;
    if (typeof c === 'number' && Number.isFinite(c))
      c = [
        [-1, 0],
        [0, 0],
        [1, c],
      ];
    if (def.costAt && typeof def.costAt === 'object')
      c = { ...def.costAt, ...(Array.isArray(def.cost) && { default: def.cost }) };
    if (def.even ?? def.name === 'harbour-reflections') {
      const hi = def.max ?? 1,
        even = (v) => {
          const f = costFn(v),
            z = f(0),
            top = f(hi) - z;
          return top > 0
            ? [
                [0, 0],
                [hi, top],
              ]
            : v;
        };
      c = Array.isArray(c) ? even(c) : c && Object.fromEntries(Object.entries(c).map(([k, v]) => [k, even(v)]));
    }
    const got =
      !def.fixedCost &&
      !def.gi &&
      !def.even &&
      def.name !== 'harbour-reflections' &&
      (extraCosts[def.name] || measured?.costs?.[def.name]);
    if (got)
      c = { ...(c && typeof c === 'object' && !Array.isArray(c) ? c : Array.isArray(c) ? { default: c } : {}), ...got };
    if (Array.isArray(def.shots)) {
      const o = { default: ZERO };
      for (const n of def.shots) {
        const v =
          typeof c === 'function'
            ? [-1, 0, 0.5, 1].map((q) => [q, c(q)])
            : Array.isArray(c)
              ? c
              : (c?.[n] ?? c?.default);
        o[n] = v || [
          [-1, -1],
          [0, 0],
          [1, 1],
        ];
      }
      return o;
    }
    if (c && typeof c === 'object' && !Array.isArray(c) && !c.default) c = { ...c, default: ZERO };
    return c;
  };
  const active = (def, shot) => !Array.isArray(def.shots) || def.shots.includes(shot);
  const inside = (n) => n === (indoor?.name || 'interior');
  const roams = (def, shot) =>
    !def.own && !def.stay && Array.isArray(def.shots) && def.shots.some((n) => inside(n) === inside(shot));
  const both = (c, def) => {
    if (!c || typeof c !== 'object' || Array.isArray(c)) return c;
    const o = { ...c };
    for (const k in c) if (k !== 'default') o[k + FREE] = c[k];
    if (def && !def.own && Array.isArray(def.shots)) {
      const any = Array.isArray(def.cost) ? def.cost : def.shots.map((n) => c[n]).find(Boolean);
      for (const n of names) if (!def.shots.includes(n) && roams(def, n) && any) o[n + FREE] = any;
    }
    return o;
  };
  const spec = (def) => ({
    name: def.name,
    kind: def.kind || 'geometry',
    cost: costOf(def),
    weight: def.weight ?? 1,
    min: def.min ?? -1,
    max: def.max ?? 1,
    shots: def.shots,
    own: !!def.own,
    ...(!def.own && { replaces: replaced(def) }),
  });
  const covers = (d, n) =>
    d.name === n ||
    []
      .concat(d.claims || [])
      .map(String)
      .some((c) => c === n || c === n.split('.')[0] || c === n.split('.')[0] + '.*');
  const replaced = (def) =>
    knobs.list
      .filter((k) => {
        const now = live.get(k.name)?.def;
        if (now?.own) return false;
        const by = now || [...live.values()].map((e) => e.def).find((d) => !d.own && covers(d, k.name));
        return by === def;
      })
      .map((k) => ({
        name: k.name,
        kind: k.kind,
        cost: costOf(k),
        weight: k.weight,
        min: k.min,
        max: k.max,
        shots: k.shots,
      }));
  const costIn = (def, shot, free) => {
    const c = both(costOf(def), def);
    return free
      ? freeCostOf(
          { ...spec(def), cost: c, closeCost: def.closeCost },
          shot + FREE,
          typeof S.closeMs === 'number' ? S.closeMs : (S.closeMs[def.name] ?? S.closeMs.default ?? 1.5),
        )
      : c;
  };
  const sharesFree = (free) => free && !url.off && (replay ? replay.free : fixedQ !== null ? splitFree : !capture);
  const giHeld = () => !roaming && fixedQ === null && (capture ? (capK ?? 1) : pace ? pace.k : k0) < (S.giK ?? 1.08);
  const put = (e, q) => {
    if (e.dead) return;
    e.q = q;
    if (e.def.gi && q < 0 && giHeld()) q = 0;
    e.sent = q;
    try {
      e.def.apply(q);
    } catch (err) {
      e.dead = true;
      e.error = String(err?.message || err);
      warn(e.def.name, err);
    }
  };
  const register = (e) => {
    const def = e.def;
    e.on = active(def, shotNow) || (roaming && roams(def, shotNow));
    e.free = sharesFree(roaming);
    e.h = b.add({
      name: def.name,
      kind: def.kind || 'geometry',
      cost: costIn(def, shotNow, e.free),
      weight: both(def.weight ?? 1),
      min: def.min ?? -1,
      max: def.max ?? 1,
      enabled: e.on,
      onCut: !!(def.onCut ?? def.cached ?? def.kind === 'resolution'),
      ...(def.rate && { rate: def.rate }),
      ...(def.steps && { steps: def.steps }),
      apply: (q) => {
        e.core = q;
        put(e, replay ? replayed(def.name, q) : q);
      },
    });
  };
  const replayed = (n, q) => replay.now.levels[n] ?? (replay.whole ? 0 : q);
  const impose = () => {
    const L = replay.now.levels;
    for (const [n, e] of live) {
      const v = replayed(n, e.core ?? 0);
      if (v !== e.q) put(e, v);
    }
    if (levels.length > 1 && (L.resolution !== undefined || level)) resDef.apply(L.resolution ?? 0);
  };
  const levelsNow = () => {
    const o = {};
    for (const [n, e] of live) o[n] = (e.def.gi ? e.sent : e.q) || 0;
    if (levels.length > 1) o.resolution = -level / nL;
    return o;
  };
  const snap = () => snapshot(b.q, levelsNow(), { shot: lastShot, free: wasFree, k: rnd(b.k) });
  const add = (def) => {
    if (!def || typeof def.apply !== 'function' || !def.name) return null;
    if (!def.own && !def.gi && (def.kind === 'gi' || def.name === 'gi')) def = traced(def);
    const old = live.get(def.name);
    if (old) {
      if (!old.def.own || def.own) return null;
      drop(def.name);
    }
    if (def.name === 'ground-textures' && (def.min ?? -1) < 0) def.min = 0;
    const e = { def, src: def.src || def, q: 0 };
    live.set(def.name, e);
    register(e);
    return e;
  };
  const drop = (name) => {
    const e = live.get(name);
    if (!e) return;
    e.h.remove();
    live.delete(name);
    if (e.q !== 0)
      try {
        e.def.apply(0);
      } catch {}
  };
  const isClaimed = (n) => {
    const f = n.split('.')[0];
    return claimed.has(n) || claimed.has(f) || claimed.has(f + '.*');
  };
  const scale0 = E.scale,
    render0 = eng.render,
    resize0 = eng.resize,
    stats0 = eng.stats,
    dispose0 = eng.dispose;
  let level = 0;
  const nL = Math.max(1, levels.length - 1);
  const area = (i) => (1 - levels[i] * levels[i]) / (1 - levels[levels.length - 1] ** 2 || 1);
  const scaleSaved = (shot, i) => (i ? (S.scaleSaved?.[shot] ?? 2) * area(i) : 0);
  const putScale = () => {
    const want = scale0 * levels[level];
    if (E.T && Math.abs(want - E.scale) > 1e-6) {
      E.scale = want;
      resize0(E.T.outW, E.T.outH);
    }
  };
  const resCost = () => {
    const o = {
      default: [
        [-1, -2],
        [0, 0],
      ],
    };
    for (const n of names) o[n] = levels.map((_, i) => [-i / nL, -scaleSaved(n, i)]).reverse();
    return o;
  };
  const resDef = {
    name: 'resolution',
    kind: 'resolution',
    own: true,
    weight: 4,
    min: -1,
    max: 0,
    onCut: true,
    cost: [
      [-1, -2],
      [0, 0],
    ],
    apply(q) {
      level = Math.round(Math.max(0, Math.min(1, -q)) * nL);
      putScale();
    },
  };
  const addRes = () => {
    if (levels.length > 1)
      b.add({
        name: resDef.name,
        kind: 'resolution',
        cost: both(resCost()),
        weight: resDef.weight,
        min: -1,
        max: 0,
        onCut: true,
        steps: levels.slice(1).map((_, i) => -(i + 1) / nL),
        apply: resDef.apply,
      });
  };
  const R = registry();
  let seen = -1;
  const mine = (c) =>
    c &&
    typeof c === 'object' &&
    !taken.has(c) &&
    (!c.device || c.device === dev) &&
    (!c.ctx?.device || c.ctx.device === dev);
  const savesBelow = (c) => {
    const one = (v) => {
      try {
        return typeof v === 'function' ? v(0) - v(-1) : Array.isArray(v) && v.length ? costAt(v, 0) - costAt(v, -1) : 0;
      } catch {
        return 0;
      }
    };
    const all = [c.cost, c.costAt].flatMap((v) =>
      v && typeof v === 'object' && !Array.isArray(v) ? Object.values(v) : [v],
    );
    return Math.max(0, ...all.map(one));
  };
  const claim = (c) => {
    const list = [].concat(c.claims || []).map(String);
    if (
      !c.claims &&
      (c.kind || 'geometry') === 'geometry' &&
      /rock|set-lod|granite/i.test(c.name || '') &&
      (c.min ?? -1) < 0 &&
      savesBelow(c) > 0.4
    )
      list.push('set-lod.error');
    let src = '';
    try {
      src = String(c.apply);
    } catch {}
    if (/set-lod\.error/.test(src)) list.push('set-lod.error');
    for (const k of list) claimed.add(k);
    for (const [n, e] of [...live]) if (e.def.own && isClaimed(n)) drop(n);
  };
  function discover() {
    const list = registry().list;
    if (list.length === seen) return false;
    seen = list.length;
    let ch = false;
    for (const [n, e] of [...live])
      if (e.listed && !list.includes(e.src)) {
        e.h.remove();
        live.delete(n);
        ch = true;
      }
    for (const c of list) {
      if (!mine(c) || c.removed || c.disposed) continue;
      taken.add(c);
      claim(c);
      const e = add(c);
      if (e) {
        e.listed = true;
        ch = true;
      }
    }
    return ch;
  }
  discover();
  const adopt = (o, name, shotsOf) => {
    if (!o || typeof o.apply !== 'function' || taken.has(o) || o.baked) return;
    taken.add(o);
    if ([...live.values()].some((e) => e.def.apply === o.apply || e.def.name === (o.name || name))) return;
    const d = { name, kind: 'texture', shots: shotsOf, ...pick(o) };
    claim(d);
    add(d);
  };
  if (globalThis.__vkGI && !taken.has(globalThis.__vkGI) && !live.has('gi'))
    adopt(globalThis.__vkGI, 'gi', ['interior']);
  adopt(E.shared?.interiorDetail, 'interiorDetail', ['interior']);
  adopt(E.outdoorDetail, 'ground-textures', ['shore', 'chapel']);
  for (const k of knobs.list) if (!isClaimed(k.name) && !live.has(k.name)) add(k);
  addRes();
  const refit = () => {
    if (!measured) return;
    try {
      plan = adaptPlan(
        measured,
        [...live.values()].map((e) => spec(e.def)),
      );
    } catch (e) {
      plan = measured;
      warn('plan', e);
    }
    b.setPlan(livePlan());
  };
  refit();
  const enter = (shot, free) => {
    shotNow = shot;
    roaming = free;
    const lf = sharesFree(free);
    for (const e of live.values()) {
      const on = active(e.def, shot) || (free && roams(e.def, shot)),
        swap = !e.def.own && (lf || e.free);
      if (on !== e.on || swap) {
        e.on = on;
        e.free = lf;
        e.h.set(swap ? { enabled: on, cost: costIn(e.def, shot, lf) } : { enabled: on });
      }
    }
  };
  const expect = (shot, t, free, q) => {
    const s = plan?.shots.find((x) => x.name === shot);
    if (!s) {
      let c = S.targetMs - 1;
      for (const e of live.values()) c += e.h.ms || 0;
      return c - scaleSaved(shot, level);
    }
    const K = s.keys;
    let i = 0;
    if (!free) while (i < K.length - 1 && K[i + 1].t <= t) i++;
    const at = (c) => costAt(c, q);
    let c = at(K[i].curve);
    if (!free && K[i + 1] && t > K[i].t) c += (at(K[i + 1].curve) - c) * ((t - K[i].t) / (K[i + 1].t - K[i].t || 1));
    if (free) c *= freeCost(shot);
    if (level)
      c *= Math.max(0.2, 1 - scaleSaved(shot, level) / Math.max(1, at0(K[0].curve) * (free ? freeCost(shot) : 1)));
    return c;
  };
  const at0 = (c) => costAt(c, 0);
  const expectNow = (shot, t, free) => b.expectedMs?.() || expect(shot, t, free, b.q);
  let dead = false,
    broken = false,
    lastT = 0,
    lastShot = null,
    held = false,
    heldS = 0,
    restS = 0,
    told = null,
    frames = 0,
    pages = 0,
    warm = true,
    force = false,
    log = null,
    wasFree = false;
  let probing = false,
    exp = 0,
    mode = 0,
    nextProbe = 0,
    probesLeft = 0,
    freeSeen = {},
    seenAt = null,
    jumped = false;
  const shotOf = (f) => {
    const s = L.shotAt ? L.shotAt(f.t) : null;
    if (!f.override) return s ? s.name : 'flight';
    let ins = false;
    try {
      ins = !!E.interior?.lookFor?.(f.view);
    } catch {}
    if (ins) return indoor ? indoor.name : 'interior';
    return s && s !== indoor ? s.name : shots.find((x) => x !== indoor)?.name || 'flight';
  };
  let opened = false,
    guarded = '',
    slowFor = 0;
  const shed = { t: 0, calm: 0, back: 0, tries: 0, released: false, res: false, n: 0 };
  const guard = (free, dt = 0) => {
    let g = gate;
    if (gate === 'auto' && plan) {
      const k = pace.k,
        on = tuning.resK ?? 1.12;
      const sure = on + (S.resSure ?? 0.13);
      if (opened) opened = k >= (tuning.resKOff ?? 1.08);
      else if (k0 >= sure) opened = k >= on;
      else {
        slowFor = k >= on && pace.full ? slowFor + dt : Math.max(0, slowFor - dt * (k >= on ? 0.25 : 1));
        opened = slowFor > (k > sure ? 0.5 : (S.resAfterS ?? 1.5));
      }
      g = !opened ? 'never' : free || k0 < sure ? 'allow' : 'auto';
      if (free) g = shed.res || level > 0 ? 'allow' : 'never';
    }
    if (g !== guarded) {
      guarded = g;
      b.setResolutionGate(g);
    }
  };
  const hold = (on) => {
    if (on === held) return;
    held = on;
    heldS = 0;
    for (const e of live.values())
      if (typeof e.def.hold === 'function')
        try {
          e.def.hold(on);
        } catch (err) {
          warn(e.def.name, err);
        }
  };
  const hosted = () => !host.capture && (typeof globalThis.__gallery?.draw === 'function' || !!registry().hosted);
  let arrivedAt = -1e9,
    anchor = null,
    filling = false,
    seating = false;
  const arrive = (now) => {
    arrivedAt = now;
    seating = true;
    pace.hush(S.hushMs ?? 700);
    shed.t = 0;
    shed.calm = 0;
    shed.back = 0;
    shed.tries = 0;
    shed.released = false;
    shed.res = false;
    probesLeft = 6;
    nextProbe = now + 200;
  };
  const pending = () => {
    let n = 0;
    try {
      n +=
        +(inside(shotNow)
          ? E.parts.find((x) => x.name === 'interior')?.api?.pages?.stats?.()?.pending
          : E.outdoorDetail?.stats?.()?.pending) || 0;
    } catch {}
    for (const e of live.values())
      if (e.on && typeof e.def.pending === 'function')
        try {
          n += +e.def.pending() || 0;
        } catch {}
    return n;
  };
  const watchArrival = (f, now) => {
    const p = f.view?.position,
      d = f.view?.fwd;
    if (!p || !d) return;
    const here = [p[0], p[1], p[2], d[0], d[1], d[2]];
    if (!anchor) anchor = here;
    const far = Math.hypot(p[0] - anchor[0], p[1] - anchor[1], p[2] - anchor[2]),
      turn = d[0] * anchor[3] + d[1] * anchor[4] + d[2] * anchor[5];
    if (far > Math.max(0.5, 0.4 * (f.view.dist || 2)) || turn < 0.9) {
      anchor = here;
      if (now - arrivedAt > 2500) {
        pace.moved();
        arrive(now);
      } else if (now - arrivedAt < 1000) {
        pace.hush(400);
        seating = true;
        probesLeft = Math.max(probesLeft, 4);
      }
    }
    if (frames % 10 === 0) filling = now - arrivedAt < 1400 && pending() > 0;
    if (filling && now - arrivedAt < 1400) pace.hush(100);
  };
  const shedLoad = (dt) => {
    const F = freeCurves[shotNow];
    if (!F) return;
    shed.t = pace.full ? shed.t + dt : Math.max(0, shed.t - dt * 0.5);
    shed.calm = pace.full ? 0 : shed.calm + dt;
    if (shed.calm > 3) {
      shed.res = false;
      shed.released = false;
    }
    if (shed.calm > 1 + 2 * shed.tries && pace.sure && (shed.back += dt) > 0.4) {
      shed.back = 0;
      if (b.regain(pace.scale, 3 * (1 + shed.tries))) {
        shed.tries++;
        shed.calm = 0;
        shed.res = false;
        jumped = true;
        pace.forget();
        return;
      }
      if (shed.calm > 2.5 && b.q === shed.last && b.lag(pace.scale) > 0.4) {
        b.seat(pace.scale, b.q + 0.5);
        shed.calm = 1;
      }
      shed.last = b.q;
    }
    if (shed.t < (S.shedAfterS ?? 1.3)) return;
    if (!shed.released) {
      shed.released = true;
      shed.t = 0;
      const want = solveCurve(F.curve, S.targetMs - 0.3, S.limitMs, 0, pace.scale, F.lo, 1);
      const to = Math.min(b.q, want, b.q - 0.3);
      if (b.heldMs(to) > 0.05) {
        b.seat(pace.scale, Math.max(F.lo, to));
        shed.n++;
        jumped = true;
        pace.forget();
        return;
      }
      shed.t = (S.shedAfterS ?? 1.3) - 0.5;
      return;
    }
    if (b.heldMs(F.lo) > 0.05) {
      b.seat(pace.scale, F.lo);
      shed.n++;
      shed.t = 0;
      jumped = true;
      pace.forget();
      return;
    }
    if (b.q <= F.lo + 0.25 || shed.t > 3) shed.res = true;
  };
  let idle = 0,
    fed = 0,
    rested = false,
    crawl = false;
  const same3 = (a, b) => a === b || (!!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2]);
  const again = (f) =>
    !!f.still &&
    f.continuous &&
    (!f.override ||
      (same3(f.view?.position, f.prevView?.position) &&
        same3(f.view?.fwd, f.prevView?.fwd) &&
        f.view?.fov === f.prevView?.fov));
  function before(f) {
    mode = 0;
    if (probing) return;
    if (registry().list.length !== seen && discover()) {
      refit();
      force = true;
    }
    const now = performance.now(),
      wall = lastT ? (now - lastT) / 1000 : 1 / 60;
    const shot = shotOf(f),
      free = !!f.override;
    let cut = !f.continuous || !!f.cut || shot !== lastShot || force;
    force = false;
    jumped = false;
    if (replay && !f.settling) {
      if (replay.step(f.t, f.dt > 0 ? f.dt : 1 / 60, replayNew)) cut = true;
      replayNew = false;
      if (Math.abs(replay.now.q - fixedQ) > 1e-4) {
        fixedQ = replay.now.q;
        b.setFixed(fixedQ);
      }
    }
    if (free !== wasFree) {
      wasFree = free;
      cut = true;
      if (plan && !capture && !free) b.setK(pace.k);
    }
    const exact = capture || fixedQ !== null || !!url.off;
    if (!exact && !cut && (f.settling || (again(f) && hosted()))) {
      counter.begin(f, false);
      idle++;
      rested = true;
      return;
    }
    lastT = now;
    const paused = wall > 1 || (wall > 0.25 && !(pace.inFlight > 0 || crawl));
    crawl = wall > 0.25 && wall <= 1;
    const quiet = warm || f.settling || paused || rested;
    const dt = exact || quiet ? (f.dt > 0 ? f.dt : 1 / 60) : Math.min(wall, 0.1);
    const t = free ? (shots.find((s) => s.name === shot)?.t0 ?? f.t) : f.t;
    if (cut) {
      jumped = true;
      enter(shot, free);
      hold(false);
      if (!exact) {
        pace.enter(free, free ? Math.max(0.85, Math.min(1.15, freeSeen[shot] ?? 1)) : 1);
        probesLeft = 0;
        anchor = null;
        seating = false;
        if (free) {
          arrive(now);
          if (plan) b.setK(pace.scale);
        } else shed.res = false;
      }
    } else if ((paused || rested) && !exact) {
      const keep = pace.scale / pace.k;
      pace.enter(free, keep);
    }
    rested = false;
    let r = {};
    if (free && !exact && !warm) watchArrival(f, now);
    if (!exact) {
      r = quiet
        ? { gpuMs: null, inFlight: 0, frameMs: 1000 / 60, missed: false, saturated: false }
        : pace.read(expectNow(shot, f.t, free));
    }
    if (free && !exact && r.gpuMs != null && !pace.full) {
      r.missed = false;
      r.saturated = false;
      r.frameMs = Math.min(r.frameMs, 1000 / 60);
      r.inFlight = Math.min(r.inFlight, 1);
      if (pace.hushed || b.q <= 0.05) r.gpuMs = Math.min(r.gpuMs, S.targetMs);
    } else if (!free && !exact && r.gpuMs != null && pace.steady && !pace.full) {
      r.missed = false;
      r.saturated = false;
      r.frameMs = Math.min(r.frameMs, 1000 / 60);
      r.inFlight = Math.min(r.inFlight, 1);
    }
    if (++frames % 15 === 1 || cut) {
      pages = 0;
      for (const e of live.values())
        if (typeof e.def.pages === 'function')
          try {
            const p = e.def.pages();
            pages += +(typeof p === 'object' && p ? (p.used ?? p.count ?? 0) : p) || 0;
          } catch {}
    }
    const F = {
      ...r,
      t,
      dt: exact || !warm ? dt : 0,
      shot: sharesFree(free) && plan ? shot + FREE : shot,
      cut,
      seek: f.reset === 'seek',
      gpuMs: r.gpuMs ?? null,
      inFlight: r.inFlight || 0,
      missed: !!r.missed,
      triangles: counter.total,
      pages,
    };
    const lv = level;
    if (!exact) {
      if (free && !cut && !quiet) shedLoad(dt);
      guard(free, quiet ? 0 : dt);
    }
    b.frame(F);
    if (!exact && !warm && plan) {
      if (free && cut) {
        if (b.q < 0) b.seat(pace.scale, 1, 0);
      } else if (free && seating && pace.sure && !pace.full) {
        seating = false;
        if (now - arrivedAt < 3000) {
          b.seat(pace.scale, 1, 0);
          jumped = true;
        }
      }
      if (!free) for (const e of live.values()) if (e.def.gi && e.q < 0 && (e.sent === 0) !== giHeld()) put(e, e.q);
    }
    if (!exact) fed++;
    if (replay) impose();
    if (lv !== level && !cut) pace.forget();
    log?.push(b, F);
    lastShot = shot;
    if (!exact && !warm) {
      if (trace) trace.push(dt, f.t, b.q, levelsNow(), cut, shot);
      if (free && now - keptAt > 1000) {
        keptAt = now;
        lastLive = snap();
        keep('levels', lastLive);
      }
    }
    if (!exact && !cut) {
      if (held) {
        heldS += dt;
        if (heldS > 0.6 || (heldS > 0.2 && b.generating)) {
          hold(false);
          restS = 1;
        }
      } else if (restS > 0) restS -= dt;
      else if (!b.generating) hold(true);
    }
    if (!free && plan && !held) {
      const s = L.shotAt?.(f.t);
      if (s && s.t1 - f.t <= 1 && told !== s.name) {
        told = s.name;
        const a = b.ahead(s.t1 - f.t + 0.01);
        for (const [n, e] of live)
          if (typeof e.def.prefetch === 'function')
            try {
              e.def.prefetch(a.perConsumer?.[n] ?? a.q, a.shot);
            } catch (err) {
              warn(n, err);
            }
      } else if (s && s.t1 - f.t > 1) told = null;
    }
    counter.begin(f, cut);
    if (!exact && !warm && !f.settling) {
      exp = expectNow(shot, f.t, free);
      mode = 1;
      pace.begin();
      if (free) {
        freeSeen[shot] = pace.scale / pace.k;
        const eye = f.view?.position;
        if (
          eye &&
          seenAt &&
          probesLeft <= 0 &&
          Math.hypot(eye[0] - seenAt[0], eye[1] - seenAt[1], eye[2] - seenAt[2]) > 1.5
        ) {
          probesLeft = 5;
          pace.moved();
          nextProbe = Math.min(nextProbe, now + 300);
        }
        if (pace.eased()) {
          seating = false;
          probesLeft = Math.max(probesLeft, 5);
          nextProbe = Math.min(nextProbe, now + 200);
        }
        if (pace.full) seating = false;
        if (probesLeft <= 0 && !pace.sure && now - arrivedAt < 4000 && now > nextProbe) {
          probesLeft = 3;
          nextProbe = now;
        }
        if (
          S.freeProbe !== false &&
          !cut &&
          !quiet &&
          now > nextProbe &&
          !pace.full &&
          pace.inFlight < 3 &&
          f.outputView
        ) {
          mode = 3;
          probesLeft--;
          if (eye) seenAt = [eye[0], eye[1], eye[2]];
          nextProbe = now + (probesLeft > 0 ? 120 : 1500);
        }
      }
    }
  }
  const fail = (e) => {
    if (broken) return;
    broken = true;
    warn('off', e);
    hold(false);
    for (const x of live.values())
      try {
        x.def.apply(0);
      } catch {}
  };
  let open = null,
    armed = false;
  const Q = dev.queue;
  let sub0 = Q.submit,
    hooked = null;
  const twice = (f) => {
    const g = {
      ...f,
      encoder: dev.createCommandEncoder(),
      dt: 0,
      still: true,
      continuous: true,
      historyValid: true,
      cut: false,
      reset: null,
      prevT: f.t,
      prevView: f.view,
      accum: f.accum + 1,
      index: f.index + 1,
    };
    g.pass = (name, fn) => fn(g.encoder);
    const r = render0(g);
    if (r && typeof r.then === 'function') {
      S.freeProbe = false;
      return;
    }
    sub0.call(Q, [g.encoder.finish()]);
    pace.extra(exp, probesLeft >= 1 ? 0.8 : 0.5);
  };
  const after = (f) => {
    try {
      counter.submitted();
      if (mode) {
        pace.end(exp);
        if (mode === 3) twice(f);
      }
      mode = 0;
    } catch (e) {
      fail(e);
    }
  };
  const hook = () => {
    pace ||= createPace(dev, { k: k0 });
    if (Q.submit === hooked) return;
    const s0 = (sub0 = Q.submit);
    Q.submit = hooked = function (list) {
      const r = s0.call(this, list);
      if (open && armed) {
        armed = false;
        const f = open;
        open = null;
        queueMicrotask(() => {
          if (!f.encoder) after(f);
        });
      }
      return r;
    };
  };
  const encoded = (f) => {
    armed = !!open;
    try {
      counter.end(f);
    } catch (e) {
      fail(e);
    }
  };
  const run = (f) => {
    open = null;
    armed = false;
    if (dead || broken || E.profiling) return render0(f);
    try {
      hook();
      before(f);
      open = f;
    } catch (e) {
      fail(e);
    }
    const r = render0(f);
    if (r && typeof r.then === 'function') {
      if (mode === 3) mode = 1;
      return r.then((v) => {
        encoded(f);
        return v;
      });
    }
    encoded(f);
    return r;
  };
  eng.render = function (f) {
    return run(f);
  };
  E.budgetView = (F) => {
    if (broken) return;
    if (jumped) {
      F.cut = true;
      jumped = false;
    }
    knobs.frame(F);
  };
  eng.resize = (w, h) => {
    E.scale = scale0 * levels[level];
    return resize0(w, h);
  };
  const stats = () => {
    counter.touch();
    const s = b.stats(),
      c = counter.last,
      per = {},
      pc = {};
    for (const [n, e] of live) {
      const v = s.perConsumer[n] || {};
      pc[n] = {
        q: rnd((replay ? e.q : v.q) ?? 0),
        ...(e.def.gi && { level: rnd(e.def.level(e.sent ?? 0)) }),
        ms: rnd(v.ms ?? 0),
        kind: e.def.kind || 'geometry',
        ...(e.error && { error: e.error }),
      };
      if (typeof e.def.tris === 'function')
        try {
          const x = +e.def.tris();
          if (Number.isFinite(x)) per[n] = x;
        } catch {}
    }
    if (levels.length > 1)
      pc.resolution = { q: rnd(-level / nL), ms: rnd(-scaleSaved(lastShot, level)), kind: 'resolution' };
    const o = { ...s, perConsumer: pc };
    for (const k in o) if (typeof o[k] === 'number') o[k] = rnd(o[k]);
    return {
      ...o,
      shot: lastShot,
      held,
      ...(replay && { state: 'replay' }),
      triangles: c.triangles,
      pages,
      scale: rnd(E.scale),
      claimed: [...claimed],
      timing: pace
        ? {
            fed,
            idle,
            shed: shed.n,
            hosted: hosted(),
            source: pace.info.source,
            scale: rnd(pace.scale),
            gapMs: rnd(pace.info.gap),
            probeMs: rnd(pace.info.probe ?? 0),
            load: probed,
          }
        : { load: probed },
      triangleDetail: {
        direct: c.direct,
        indirect: c.indirect,
        draws: c.draws,
        unread: c.unread,
        parts: c.parts,
        consumers: per,
        t: c.t,
      },
    };
  };
  eng.stats = (f) => {
    const s = stats0(f);
    try {
      const q = stats();
      s.budget = q;
      s.triangles = q.triangles;
    } catch {}
    return s;
  };
  const tris = () => counter.touch();
  eng.dispose = () => {
    dead = true;
    counter.dispose();
    pace?.dispose();
    const list = registry().list;
    for (let i = list.length - 1; i >= 0; i--) if ([...live.values()].some((e) => e.src === list[i])) list.splice(i, 1);
    if (R.budget === api) {
      delete R.budget;
      if (R.tris === tris) delete R.tris;
    }
    return dispose0();
  };
  let replayNew = true;
  const rebuild = () => {
    level = 0;
    putScale();
    b = make();
    for (const e of live.values()) register(e);
    addRes();
    opened = false;
    guarded = '';
    slowFor = 0;
    replayNew = true;
    pace?.setK(k0);
    freeSeen = {};
    force = true;
    hold(false);
  };
  let ctl = null,
    probeTook = 0,
    twiceRead = false;
  const measureK = async (all = false) => {
    if (!ctl || probing || !plan || !b.measureK) return null;
    const t = ctl.getTime(),
      playing = ctl.host?.playing;
    if (playing) ctl.pause();
    probing = true;
    try {
      if (level) {
        level = 0;
        putScale();
      }
      const rank = (s) => {
        const c = s.keys[0].curve,
          m = costAt(c, 0);
        return (costAt(c, 1) - costAt(c, -1) > 0.3 ? 0 : 100) + Math.abs(m - S.targetMs);
      };
      const outdoor = plan.shots.filter((s) => !inside(s.name));
      const first = S.probeShots || ['shore', 'meadow', 'island', 'harbour', 'chapel'];
      const order = (s) => {
        const i = first.indexOf(s.name);
        return i < 0 ? 1000 + rank(s) : i;
      };
      const list = all
        ? plan.shots
        : S.probeShots
          ? S.probeShots.map((n) => plan.shots.find((s) => s.name === n)).filter(Boolean)
          : [...(outdoor.length >= 3 ? outdoor : plan.shots)].sort((x, y) => order(x) - order(y));
      const most = S.probeMs ?? 600,
        same = S.sameK ?? 0.06,
        N = S.probeFrames ?? 6;
      const got = {},
        t0 = performance.now(),
        spent = () => performance.now() - t0;
      const time = async (s, n, warm) => {
        enter(s.name, false);
        ctl.resetHistory();
        const at =
          s.keys.length > 1
            ? Math.min(s.end - 0.6, Math.max(s.start + 0.3, s.keys[s.keys.length >> 1].t))
            : (s.start + s.end) / 2;
        let i = 0,
          calls = 0,
          best = Infinity;
        const draw = (_, t = at) => {
          ctl.setTime(t - 0.3 + (i++ % 48) / 60);
          return ctl.renderFrame(1 / 60);
        };
        const timer = {
          probe: async (fn) => {
            if (calls++ === 0) best = await flowingCost(dev, fn, { n, warm });
            return best;
          },
        };
        const k = await b.measureK(timer, draw, { shot: s.name, t: at, frames: n });
        return k > 0 ? (all ? k : k / (s.cal || S.cal || 0.96)) : 0;
      };
      const W = all ? 6 : 3,
        F = all ? 10 : N;
      for (const [n, s] of list.entries()) {
        const v = Object.values(got);
        if (!all && ((spent() > most && v.length >= 2) || n > 2 || (v.length >= 2 && v.every((x) => x < 1 + same))))
          break;
        const k = await time(s, F, all || n ? W : W + 2);
        if (k) got[s.name] = k;
      }
      const middle = () => {
        const ks = Object.values(got).sort((x, y) => x - y);
        return ks[ks.length >> 1];
      };
      const mid = middle(),
        high = !all && mid > 1 + same;
      twiceRead = high;
      if (high) {
        await Q.onSubmittedWorkDone();
        await new Promise((f) => setTimeout(f, 100));
      }
      const low = list.filter((x) => got[x.name]).sort((x, y) => got[x.name] - got[y.name]);
      for (const [i, s] of low.entries()) {
        if (high ? i > 1 || spent() > most + 500 : !(got[s.name] > mid * 1.1 && (all || spent() < most + 200)))
          continue;
        const k = await time(s, F, W);
        if (k) got[s.name] = Math.min(got[s.name], k);
      }
      if (high && middle() > 1 + same && middle() < mid - 0.03 && spent() < most + 600) {
        await new Promise((f) => setTimeout(f, 200));
        for (const s of low.slice(0, 2)) {
          const k = await time(s, F, W);
          if (k) got[s.name] = Math.min(got[s.name], k);
        }
      }
      probeTook = performance.now() - t0;
      return got;
    } finally {
      probing = false;
      ctl.setTime(t);
      ctl.resetHistory();
      force = true;
      if (playing) ctl.play();
    }
  };
  const fit = async () => {
    perShot = {};
    if (!plan || capture || url.off || url.k !== undefined || S.probe === false || ctl.host?.override) return;
    try {
      b.setPlan(livePlan());
      const got = await measureK(),
        ks = Object.values(got || {}).sort((x, y) => x - y);
      if (!ks.length) return;
      let k = ks.length % 2 ? ks[ks.length >> 1] : (ks[ks.length / 2 - 1] + ks[ks.length / 2]) / 2;
      const raw = k;
      if (Math.abs(k - 1) < (S.sameK ?? 0.06)) k = 1;
      for (const n in got) {
        const f = Math.max(0.75, Math.min(1.3, got[n] / k));
        if (Math.abs(f - 1) > (Math.abs(k - 1) < 0.08 ? 0.12 : 0.08)) perShot[n] = rnd(f);
      }
      try {
        localStorage.setItem('frame-budget-live:vaderskar', JSON.stringify({ k, perShot }));
      } catch {}
      probed = {
        k: rnd(k),
        raw: rnd(raw),
        ms: Math.round(probeTook),
        again: twiceRead,
        shots: Object.fromEntries(Object.entries(got).map(([n, v]) => [n, rnd(v)])),
      };
      k0 = k;
      b.setPlan(livePlan());
      b.setK(k);
    } catch (e) {
      warn('probe', e);
    }
  };
  const api = (E.budget = {
    get core() {
      return b;
    },
    get timer() {
      return pace;
    },
    stats,
    counter,
    settings: S,
    get q() {
      return b.q;
    },
    get k() {
      return b.k;
    },
    get measuredMs() {
      return b.measuredMs;
    },
    expectedMs: (q) => b.expectedMs?.(q) ?? null,
    get plan() {
      return plan;
    },
    spareMs: () => b.spareMs(),
    ahead: (s) => {
      const a = b.ahead(s);
      return replay ? { ...a, perConsumer: { ...a.perConsumer, ...levelsNow() } } : a;
    },
    qOf: (n) => (replay && live.has(n) ? live.get(n).q : b.qOf(n)),
    ranges: () => Object.fromEntries(Object.entries(b.ranges()).filter(([n]) => !n.endsWith(FREE))),
    consumers: () =>
      [...live.values()]
        .map((e) => ({
          name: e.def.name,
          kind: e.def.kind || 'geometry',
          own: !!e.def.own,
          min: e.def.min ?? -1,
          max: e.def.max ?? 1,
          weight: e.def.weight ?? 1,
          shots: e.def.shots || null,
          cost: costOf(e.def),
          onCut: !!e.def.onCut,
          q: replay ? e.q : e.h.q,
        }))
        .concat(
          levels.length > 1
            ? [
                {
                  name: 'resolution',
                  kind: 'resolution',
                  own: true,
                  min: -1,
                  max: 0,
                  onCut: true,
                  shots: null,
                  cost: resDef.cost,
                  q: -level / nL,
                },
              ]
            : [],
        ),
    def: (n) =>
      n === 'resolution'
        ? {
            ...resDef,
            apply: (q) => {
              if (fixedQ !== null) b.setFixed(fixedQ, q);
              else resDef.apply(q);
            },
          }
        : live.get(n)?.def,
    handle: (n) => live.get(n)?.h,
    add: (d) => {
      claim(d);
      const e = add(d);
      if (e) {
        refit();
        force = true;
      }
      return e?.h;
    },
    set(q, smooth) {
      if (replay) {
        replay = null;
        fixedQ = Number.isFinite(q) ? q : null;
        rebuild();
        return;
      }
      const was = fixedQ;
      fixedQ = Number.isFinite(q) ? q : null;
      if (!capture && (was === null) !== (fixedQ === null) && plan) {
        if (fixedQ === null) {
          rebuild();
          return;
        }
      }
      b.setFixed(fixedQ);
      if (!smooth) force = true;
    },
    levels() {
      const s = snap();
      if (!capture && fixedQ === null) {
        lastLive = s;
        keep('levels', s);
      }
      return s;
    },
    trace(o) {
      trace = createTrace(o);
      return true;
    },
    endTrace() {
      if (!trace) return lastTrace;
      const s = snap();
      lastTrace = trace.end(s);
      trace = null;
      lastLive = s;
      keep('levels', s);
      keep('trace', lastTrace);
      return lastTrace;
    },
    replayAt(s) {
      if (replay) {
        replay.seek(s);
        replayNew = true;
      }
    },
    follow(k, o) {
      if (isRecording(k)) {
        if (!capture && fixedQ === null && lastShot) lastLive = snap();
        const r = recording(k, o);
        if (!r) return false;
        replay = r;
        fixedQ = r.now.q;
        capture = true;
        rebuild();
        return true;
      }
      replay = null;
      fixedQ = null;
      if (k && typeof k === 'object') {
        capK = k.k;
        perShot = { ...k.perShot };
      } else if (k === 'live') {
        capK = k0;
        if (!probed) {
          perShot = {};
          recall();
        }
      } else {
        capK = k > 0 ? +k : url.k;
        perShot = {};
      }
      capture = true;
      rebuild();
    },
    get machine() {
      return { k: k0, perShot: { ...perShot } };
    },
    async restart() {
      replay = null;
      fixedQ = null;
      capture = false;
      try {
        localStorage.removeItem('frame-budget-k:vaderskar');
      } catch {}
      k0 = url.k ?? S.k0 ?? 1;
      perShot = {};
      rebuild();
      await fit();
      pace?.setK(k0);
      return k0;
    },
    async calibrate() {
      const keep = fixedQ;
      replay = null;
      fixedQ = null;
      capture = false;
      perShot = {};
      rebuild();
      const r = await measureK(true);
      if (keep !== null) {
        fixedQ = keep;
        rebuild();
      }
      return r;
    },
    setCosts(c) {
      extraCosts = c;
      for (const n in c) {
        const e = live.get(n);
        if (e) e.h.set({ cost: costIn(e.def, shotNow, e.free) });
      }
    },
    setPlan(p) {
      measured = p;
      refit();
      force = true;
    },
    allowScale(on) {
      gate = on && canScale ? url.resolution || 'auto' : 'never';
      guarded = '';
      b.setResolutionGate(gate);
      if (!on) {
        level = 0;
        putScale();
      }
    },
    record() {
      log = createRunLog();
      return log;
    },
    stop() {
      const l = log;
      log = null;
      return l;
    },
    async count(draw) {
      const p = counter.next();
      await draw();
      return p;
    },
    async started(c) {
      ctl = c;
      if (discover()) refit();
      if (!capture && fixedQ === null) {
        rebuild();
        await fit();
        pace?.setK(k0);
      }
      warm = false;
      lastT = 0;
      force = true;
    },
  });
  R.budget = api;
  R.tris = tris;
  return eng;
}
function remembered() {
  try {
    const k = +localStorage.getItem('frame-budget-k:vaderskar');
    return k >= 0.6 && k <= 3 ? k : undefined;
  } catch {
    return undefined;
  }
}
function pick(o) {
  const r = {};
  for (const k of [
    'name',
    'kind',
    'cost',
    'costAt',
    'closeCost',
    'weight',
    'min',
    'max',
    'shots',
    'claims',
    'onCut',
    'rate',
    'stay',
    'even',
  ])
    if (o[k] !== undefined) r[k] = o[k];
  for (const k of ['apply', 'hold', 'pages', 'tris', 'prefetch']) if (typeof o[k] === 'function') r[k] = o[k].bind(o);
  return r;
}

export async function budgetReady(ctl) {
  const B = ctl?.engine?.budget;
  if (!B) return ctl;
  try {
    await B.started(ctl);
  } catch (e) {
    console.warn('[budget] ' + (e?.message || e));
  }
  ctl.budget = B;
  return ctl;
}

function traced(c) {
  const lo = c.min ?? 0,
    hi = c.max ?? 1,
    top = c.home ?? c.default ?? hi;
  const at = (q) => (q >= 0 ? top : top + (top - lo) * Math.max(-1, q));
  const map = (v) => {
    const f = costFn(v),
      z = f(top);
    return [-1, -0.75, -0.5, -0.25, 0].map((q) => [q, rnd(f(at(q)) - z)]);
  };
  let cost =
    c.costAt && typeof c.costAt === 'object'
      ? { ...c.costAt, ...(Array.isArray(c.cost) && { default: c.cost }) }
      : c.cost;
  if (typeof cost === 'number')
    cost = [
      [lo, 0],
      [hi, cost],
    ];
  cost =
    cost && typeof cost === 'object' && !Array.isArray(cost)
      ? Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, map(v)]))
      : map(cost);
  return {
    src: c,
    gi: true,
    name: c.name,
    kind: 'gi',
    cost,
    weight: c.weight ?? 1,
    min: -1,
    max: 0,
    shots: c.shots,
    claims: c.claims,
    onCut: c.onCut,
    rate: c.rate,
    apply: (q) => c.apply(at(q)),
    level: at,
    ...(typeof c.hold === 'function' && { hold: (v) => c.hold(v) }),
  };
}
