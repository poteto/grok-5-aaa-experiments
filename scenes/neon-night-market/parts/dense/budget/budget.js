import { sumMs, clamp, costAt, slopeAt, solveCurve, envelope, makeCurve, curveRange, rangeWarnings } from './plan.js';
import { buildAlloc } from './alloc.js';

export const DEFAULTS = {
  windowS: 0.5,
  holdWindowS: 1.5,
  p95WindowS: 2,
  p95: 0.9,
  liveTail: 0.35,
  maxTail: 1.5,
  skipAfterCut: 3,
  bandMs: 0.7,
  overMs: 0.4,
  aimMs: 0.25,
  downRate: 0.5,
  upRate: 0.1,
  downWaitS: 0.1,
  softWaitS: 1.0,
  upWaitS: 1.5,
  maxUpWaitS: 10,
  gain: 0.5,
  stepS: 0.4,
  acquireS: 3.5,
  acquireUpRate: 0.35,
  acquireWaitS: 0.4,
  acquireGapMs: 1.5,
  freeUpRate: 0.25,
  emergencyFrames: 3,
  emergencyMs: 1.0,
  emergencyHoldS: 0.25,
  emergencyRate: 1.2,
  emergencyConfirmMs: 1.5,
  stuckDrop: 0.4,
  stuckRatio: 0.2,
  stuckRetryS: 8,
  kMin: 0.6,
  kMax: 3,
  kSlowS: 6,
  ceilingMargin: 0.04,
  missWindow: 60,
  missCount: 6,
  lateN: 6,
  lateWindowS: 1.5,
  lateHoldS: 6,
  lateKS: 1,
  lateSkipS: 1.5,
  lateCutS: 0.2,
  kTrustMs: 8.5,
  slowFrame: 1.06,
  lagFrames: 6,
  resK: 1.3,
  resKOff: 1.2,
  resSustainS: 2,
  resSteps: 4,
  resOverMs: 0.5,
  resRecoverMs: 1.0,
  resHoldS: 5,
  resFloorS: 1.5,
  resWaitS: 2.5,
  resRecoverS: 6,
  headroomMs: 0.5,
  trickleMs: 0.25,
  minRangeMs: 1,
  stuckMinMs: 2,
  flatMs: 0.1,
  upMsRate: 0.6,
  flatRate: 2,
  stallMs: 2.5,
  stallS: 0.3,
  earlyStallMs: 5,
  stuckHoldS: 0.4,
  resLingerS: 5,
  maxTrimUp: 0.05,
  keepK: 0.04,
  keepFadeK: 0.12,
  keepMs: 0.6,
  keepPrice: 1.0,
  keepMaxMs: 0.9,
  keepUpMs: 0.8,
  slew: 1.5,
};

export function mapQ(q, a, b, c) {
  return q < 0 ? b + (b - a) * Math.max(-1, q) : b + (c - b) * Math.min(1, q);
}
export function mapQLog(q, a, b, c) {
  return Math.exp(mapQ(q, Math.log(a), Math.log(b), Math.log(c)));
}

export function optionsFromUrl(search) {
  const s = new URLSearchParams(search ?? (typeof location !== 'undefined' ? location.search : ''));
  const o = {},
    num = (k) => (s.has(k) && s.get(k) !== '' && isFinite(+s.get(k)) ? +s.get(k) : undefined);
  if (num('q') !== undefined) o.q = num('q');
  if (num('reserve') !== undefined) o.reserveMs = num('reserve');
  if (num('k') !== undefined) o.k = num('k');
  if (s.has('capture') && s.get('capture') !== '0') o.capture = true;
  if (s.has('res')) {
    const v = s.get('res');
    o.resolution = v === '1' || v === 'allow' ? 'allow' : v === '0' || v === 'never' ? 'never' : 'auto';
  }
  if (s.get('budget') === '0' || s.get('budget') === 'off') o.off = true;
  return o;
}

function pct(arr, p) {
  const n = arr.length;
  if (!n) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(n - 1, Math.floor(p * n))];
}

function robust(arr) {
  const n = arr.length;
  if (!n) return 0;
  const s = arr.slice().sort((a, b) => a - b),
    c = Math.floor(n * 0.1);
  let t = 0;
  for (let i = c; i < n - c; i++) t += s[i];
  return t / (n - 2 * c);
}

function store() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function createBudget(opts = {}) {
  const T = { ...DEFAULTS, ...(opts.tuning || {}) };
  const targetMs = opts.targetMs ?? 15.5,
    limitMs = opts.limitMs ?? 16.7;
  const gmin = clamp(opts.min ?? -1, -1, 1),
    gmax = clamp(opts.max ?? 1, gmin, 1);
  const capture = !!opts.capture,
    off = !!opts.off;
  const storeKey = opts.key ? 'frame-budget-k:' + opts.key : null;
  let reserve = sumMs(opts.reserveMs ?? opts.plan?.reserveMs ?? 0);
  let reserveForced = opts.reserveMs !== undefined && opts.plan && sumMs(opts.reserveMs) !== sumMs(opts.plan.reserveMs);
  let fixed = opts.q != null && isFinite(opts.q) ? +opts.q : null;
  let plan = null;
  const consumers = [];
  const normGate = (g) =>
    g === true ? 'allow' : g === false ? 'never' : g === 'allow' || g === 'never' || g === 'inline' ? g : 'auto';
  let gateMode = normGate(opts.resolution);
  const gated = gateMode !== 'inline';
  let alloc = buildAlloc(consumers, undefined, gated),
    allocDirty = false;
  const warned = new Set();
  const warn = (msg) => {
    if (warned.has(msg)) return;
    warned.add(msg);
    if (typeof opts.onWarn === 'function') opts.onWarn(msg);
    else if (opts.warn) console.warn('budget: ' + msg);
  };
  const counters = { triangles: 0, pages: 0 };
  const startK = () => {
    if (opts.k != null && isFinite(opts.k)) return +opts.k;
    if (capture) return 1;
    const m = storeKey && store() ? +store().getItem(storeKey) : 0;
    return m >= T.kMin && m <= T.kMax ? m : 1.15;
  };
  let S;
  function reset() {
    S = {
      q: clamp(fixed ?? 0, gmin, gmax),
      k: startK(),
      kUsed: 0,
      kN: 0,
      clock: 0,
      t: 0,
      shot: undefined,
      ps: null,
      first: true,
      skip: T.skipAfterCut,
      win: [],
      long: [],
      cpu: [],
      iv: [],
      miss: [],
      hist: [],
      med: 0,
      hi: 0,
      cpuMed: 0,
      last: 0,
      trim: 0,
      goal: 0,
      dir: 0,
      lastDir: 0,
      lastMove: -99,
      overT: 0,
      underT: 0,
      stepT: 0,
      upWait: T.upWaitS,
      ceiling: Infinity,
      ceilT: 0,
      reversals: 0,
      missed: 0,
      streak: 0,
      emerg: 0,
      pause: 0,
      state: 'warmup',
      shotT: 0,
      probe: null,
      stuck: 0,
      stuckRef: 0,
      slopeObs: 0,
      savedT: 0,
      frames: 0,
      inflAvg: 0,
      noSample: 0,
      acquired: false,
      acqT: 0,
      planQ: 0,
      kGate: null,
      gate: false,
      gateT: 0,
      kGiven: false,
      resStep: 0,
      resF: 1,
      resDropT: -99,
      resDrops: 0,
      resFloorT: 0,
      resFreeT: 0,
      resOver: false,
      resLingerT: 0,
      burst: null,
      burstOk: -99,
      stallT: -99,
      stalls: 0,
      slowMiss: [],
      maxSeen: 0,
      prior: null,
      early: true,
    };
    if (plan) for (const s of plan.shots) s.solvedK = -1;
  }
  function giveK(k) {
    S.k0 = k;
    S.k = k;
    S.kGate = k;
    S.kGiven = true;
    S.late = [];
    S.pressUntil = -99;
    S.lateFrom = S.clock + T.lateSkipS;
    S.gate = k >= T.resK;
    S.gateT = 0;
  }
  function setPlan(p) {
    plan = null;
    if (p && p.shots && p.shots.length) {
      plan = {
        ...p,
        shots: p.shots.map((s) => ({
          ...s,
          keys: s.keys.map((k) => ({ ...k, curve: k.curve ? makeCurve(k.curve) : [[k.q, k.ms, k.p95 ?? k.ms]] })),
          ts: s.keys.map((k) => k.t),
          solvedK: -1,
          qs: [],
          hold: undefined,
          extended: false,
        })),
      };
      for (const s of plan.shots) {
        s.min ??= Math.min(0, ...s.keys.map((k) => Math.min(k.q, k.curve[0][0])));
        s.max ??= Math.max(...s.keys.map((k) => Math.max(k.q, k.curve[k.curve.length - 1][0])));
      }
      plan.byName = new Map(plan.shots.map((s) => [String(s.name), s]));
    }
    if (S) {
      S.ps = null;
      S.first = true;
    }
  }
  setPlan(opts.plan);
  reset();
  const resOf = (s) => (s && s.reserveMs != null && !reserveForced ? s.reserveMs : reserve);
  const findShot = (name, t) => {
    if (!plan) return null;
    if (name != null) return plan.byName.get(String(name)) || null;
    for (const s of plan.shots) if (t >= s.start && t < s.end) return s;
    return t < plan.shots[0].start ? plan.shots[0] : plan.shots[plan.shots.length - 1];
  };
  const keyIdx = (s, t) => {
    let i = 0;
    while (i < s.keys.length - 1 && s.keys[i + 1].t <= t) i++;
    return i;
  };
  const scaled = new WeakMap();
  const atRes = (c, f = S.resF) => {
    if (f === 1) return c;
    let m = scaled.get(c);
    if (!m) scaled.set(c, (m = new Map()));
    let o = m.get(f);
    if (!o) m.set(f, (o = c.map(([q, a, b]) => [q, a * f, b * f])));
    return o;
  };
  let frozen = null;
  let frozenId = 0;
  const adjCache = new WeakMap();
  function freeze() {
    frozen = null;
    if (capture || off || fixed != null) return;
    const list = consumers.filter((c) => c.onCut && !isRes(c) && c.applied != null && c.enabled !== false);
    if (!list.length) return;
    const held = list.reduce((a, c) => a + alloc.ms(c, c.applied), 0);
    const adj = [];
    let any = false;
    for (let i = 0; i <= 40; i++) {
      const q = -1 + i / 20;
      const d = (held - list.reduce((a, c) => a + alloc.ms(c, alloc.q(c, q)), 0)) * S.resF;
      if (Math.abs(d) > 0.02) any = true;
      adj.push([q, d]);
    }
    if (any) frozen = { id: ++frozenId, adj };
  }
  const adjAt = (q) => {
    const x = (clamp(q, -1, 1) + 1) * 20,
      i = Math.min(39, Math.floor(x)),
      a = frozen.adj;
    return a[i][1] + (a[i + 1][1] - a[i][1]) * (x - i);
  };
  const curveAt = (s, t) => {
    const c = atRes(fullCurveAt(s, t));
    if (!frozen || s !== S.ps) return c;
    let e = adjCache.get(c);
    if (!e || e.id !== frozen.id) {
      const qs = [
        ...new Set([
          ...c.map((p) => p[0]),
          ...frozen.adj.map((p) => p[0]).filter((q) => q > c[0][0] && q < c[c.length - 1][0]),
        ]),
      ].sort((a, b) => a - b);
      e = {
        id: frozen.id,
        c: makeCurve(
          qs.map((q) => [q, Math.max(0.5, costAt(c, q) + adjAt(q)), Math.max(0.5, costAt(c, q, 2) + adjAt(q))]),
        ),
      };
      adjCache.set(c, e);
    }
    return e.c;
  };
  const fullCurveAt = (s, t) => {
    const i = keyIdx(s, t),
      a = s.keys[i],
      b = s.keys[i + 1];
    if (!b || t <= a.t) return a.curve;
    const u = Math.round(((t - a.t) / (b.t - a.t)) * 16) / 16;
    if (u <= 0) return a.curve;
    const id = i * 32 + u * 16;
    s.blend ||= new Map();
    let c = s.blend.get(id);
    if (!c) {
      c = a.curve.map(([q, m, h]) => [q, m + (costAt(b.curve, q) - m) * u, h + (costAt(b.curve, q, 2) - h) * u]);
      if (s.blend.size > 4000) s.blend.clear();
      s.blend.set(id, c);
    }
    return c;
  };
  const fit = (s, r, k, lo, hi, res = true) =>
    envelope(
      s.ts,
      s.keys.map((key) =>
        solveCurve(res ? atRes(key.curve) : key.curve, targetMs - (plan.marginMs || 0), limitMs, r, k, lo, hi),
      ),
      plan.downRate ?? 0.5,
      plan.upRate ?? 0.1,
      plan.holdS ?? 0.5,
    );
  const nominal = (s, r) =>
    r === (s.reserveMs ?? sumMs(plan.reserveMs)) &&
    targetMs === (plan.targetMs ?? 15.5) &&
    limitMs === (plan.limitMs ?? 16.7);
  const FREE = /free|roam|~|^close([-_:]|$)/i;
  function holdable(s) {
    if (s.hold !== undefined) return s.hold;
    s.hold = false;
    s.holdLo = Math.max(gmin, s.min);
    if (!(T.keepK > 0) || s.keep === false) return false;
    if (s.keep !== true && (FREE.test(String(s.name)) || s.start >= 1e5)) return false;
    if (s.keys.some((k) => k.curve.length < 2)) return false;
    const r = s.reserveMs ?? sumMs(plan.reserveMs),
      lo = Math.max(gmin, s.min),
      hi = Math.max(lo, Math.min(gmax, s.max));
    const near = (qs) => qs.every((q, i) => Math.abs(q - s.keys[i].q) < 0.03);
    if (near(fit(s, r, 1, lo, hi, false))) s.hold = true;
    else if (lo < 0 && hi >= 0 && s.keys.every((k) => k.q >= 0) && near(fit(s, r, 1, 0, hi, false))) {
      s.hold = true;
      s.holdLo = 0;
    } else if (s.keep === true) s.hold = true;
    return s.hold;
  }
  const trust = (k) => {
    const d = Math.abs(k - 1);
    return d <= T.keepK ? 1 : d >= T.keepFadeK ? 0 : 1 - (d - T.keepK) / (T.keepFadeK - T.keepK);
  };
  const held = (s, k = S.k) =>
    !!s && S.resF === 1 && !S.letGo && nominal(s, resOf(s)) && holdable(s)
      ? s.whole && (S.k0 || 1) < (T.wholeK0 ?? 1.1) && k < (T.wholeK ?? 1.25)
        ? 1
        : trust(k)
      : 0;
  const slack = (d, w) => w * Math.min(T.keepMaxMs, T.keepMs + T.keepPrice * Math.max(0, d));
  const room = (r) => Math.max(0, limitMs - 0.7 - (targetMs - r));
  function keepQ(c, at, r, k, lo, hi, w) {
    const tgt = targetMs - r,
      lim = limitMs - r,
      m = plan.marginMs || 0;
    const over = (q) => Math.max(costAt(c, q) * k - tgt, costAt(c, q, 2) * k - lim);
    const full = solveCurve(c, targetMs - m, limitMs, r, k, lo, hi);
    if (full < at) {
      const most = room(r),
        ok = (q) => over(q) <= Math.min(most, slack(at - q, w));
      if (ok(at)) return at;
      let a = full,
        b = at;
      for (let i = 0; i < 20; i++) {
        const q = (a + b) / 2;
        if (ok(q)) a = q;
        else b = q;
      }
      return a;
    }
    if (full > at) {
      const up = solveCurve(c, targetMs - m - T.keepUpMs * w, limitMs - T.keepUpMs * w, r, k, lo, hi);
      return Math.max(at, Math.min(full, up));
    }
    return at;
  }
  function solved(s, k) {
    const r = resOf(s);
    const w = held(s, k);
    if (Math.abs(s.solvedK - k) < 0.004 && s.solvedR === r && s.solvedF === S.resF && s.solvedW === w) return s.qs;
    s.solvedF = S.resF;
    s.solvedW = w;
    const same = S.resF === 1 && Math.abs(k - 1) < 1e-6 && nominal(s, r);
    const lo = Math.max(gmin, s.min),
      hi = Math.max(lo, Math.min(gmax, s.max));
    if (same || w >= 1) s.qs = s.keys.map((k) => k.q);
    else if (w > 0) {
      const fl = s.holdLo,
        ref = fit(s, r, 1, fl, hi);
      const raw = s.keys.map((key, i) => {
        const base = solveCurve(key.curve, targetMs - (plan.marginMs || 0), limitMs, r, 1, fl, hi);
        return keepQ(key.curve, base, r, k, fl, hi, w);
      });
      envelope(s.ts, raw, plan.downRate ?? 0.5, plan.upRate ?? 0.1, plan.holdS ?? 0.5);
      const full = fit(s, r, k, lo, hi);
      s.qs = s.keys.map((key, i) => {
        const q = clamp(key.q + raw[i] - ref[i], Math.min(fl, key.q), Math.max(hi, key.q));
        let u = clamp(w * 2, 0, 1);
        if (full[i] < q) u *= clamp((limitMs - 0.2 - costAt(key.curve, q) * k) / 0.5, 0, 1);
        return full[i] + (q - full[i]) * u;
      });
    } else s.qs = fit(s, r, k, lo, hi);
    s.solvedK = k;
    s.solvedR = r;
    return s.qs;
  }
  function planAt(s, t, k) {
    const qs = solved(s, k),
      i = keyIdx(s, t);
    if (i >= qs.length - 1 || t <= s.ts[i]) return qs[i];
    const u = (t - s.ts[i]) / (s.ts[i + 1] - s.ts[i] || 1);
    return qs[i] + (qs[i + 1] - qs[i]) * u;
  }
  function homeAt(s, t) {
    const i = keyIdx(s, t),
      a = s.keys[i],
      b = s.keys[i + 1];
    return !b || t <= a.t ? a.q : a.q + (b.q - a.q) * ((t - a.t) / (b.t - a.t || 1));
  }
  function refreshAlloc() {
    alloc = buildAlloc(consumers, S.shot, gated);
    allocDirty = false;
  }
  const isRes = (c) => gated && c.kind === 'resolution';
  const resList = () => consumers.filter((c) => isRes(c) && c.enabled !== false);
  function stepsOf(c) {
    const lo = clamp(c.min ?? -1, -1, 0);
    if (Array.isArray(c.steps))
      return c.steps
        .map(Number)
        .filter((v) => v < 0 && v >= -1)
        .sort((a, b) => b - a);
    const n = Math.max(1, Math.round(c.steps || T.resSteps));
    return Array.from({ length: n }, (_, i) => (lo * (i + 1)) / n);
  }
  const nSteps = () => Math.max(0, ...resList().map((c) => stepsOf(c).length));
  const resQ = (c, i) => {
    if (i <= 0 || c.enabled === false) return 0;
    const st = stepsOf(c);
    return st[Math.min(i, st.length) - 1] ?? 0;
  };
  function resFactor(i, s = S.ps, a = alloc) {
    if (i <= 0) return 1;
    let f = 1;
    for (const c of resList()) {
      const q = resQ(c, i);
      if (typeof c.scale === 'function') {
        f *= c.scale(q);
        continue;
      }
      if (c.cost == null) {
        f *= 1 + 0.35 * q;
        continue;
      }
      const ref = s ? costAt(s.keys[0].curve, 0) : S.med ? S.med / S.resF : targetMs;
      f *= 1 + a.ms(c, q) / Math.max(1, ref);
    }
    return Math.round(clamp(f, 0.2, 1) * 1000) / 1000;
  }
  const gateOpen = () =>
    gated && !capture && !off && fixed == null && (gateMode === 'allow' || (gateMode === 'auto' && S.gate));
  function setRes(i) {
    if (i > S.resStep) {
      S.resDropT = S.clock;
      S.resDrops++;
      if (S.resUpIn && S.resUpIn === S.ps) (S.resBounced ||= new Set()).add(S.ps);
    } else if (i < S.resStep) S.resUpIn = S.ps;
    S.resStep = i;
    S.resF = resFactor(i);
    S.resFloorT = S.resFreeT = S.resLingerT = 0;
    S.slowMiss = [];
  }
  const resHold = () => T.resHoldS * Math.min(8, 2 ** Math.max(0, S.resDrops - 1));
  function pickRes(s) {
    const N = nSteps();
    if (!N) return 0;
    const r = resOf(s),
      a = s === S.ps ? alloc : buildAlloc(consumers, s.name, gated);
    const bottom = Math.max(gmin, s.min);
    const over = (i) => {
      const f = resFactor(i, s, a) * S.k;
      return Math.max(
        ...s.keys.map((k) =>
          Math.max(costAt(k.curve, bottom) * f - (targetMs - r), costAt(k.curve, bottom, 2) * f - (limitMs - r)),
        ),
      );
    };
    let i = Math.min(S.resStep, N);
    if (!gateOpen()) return S.clock - S.resDropT >= T.resHoldS || gateMode === 'never' ? 0 : i;
    if (over(i) > T.resOverMs) {
      while (i < N && over(i) > 0) i++;
      return i;
    }
    const fresh = s !== S.prevPs && !S.resBounced?.has(s);
    if (fresh || S.clock - S.resDropT >= resHold()) while (i > 0 && over(i - 1) < -T.resRecoverMs) i--;
    return i;
  }
  function trackGate(dt) {
    if (!gated) return;
    if (pinK) {
      const spent = S.win.length >= 10 && S.q <= gmin + 0.05 && S.med > targetMs - resOf(S.ps) + 1;
      S.gateT = spent ? S.gateT + dt : Math.max(0, S.gateT - dt);
      if (!S.gate && S.gateT > 1.5) {
        S.gate = true;
        S.gateT = 0;
      } else if (S.gate && S.k < T.resKOff && S.resStep === 0 && S.q > -0.5) S.gate = false;
    } else if (S.ps && S.win.length >= 10 && S.med >= T.kTrustMs) {
      let r = clamp(robust(S.win.map((w) => w.r)), T.kMin, T.kMax);
      if (calm()) r = Math.min(r, S.kGate ?? S.k);
      S.kGate = S.kGate == null ? r : S.kGate + (r - S.kGate) * (1 - Math.exp(-dt / 1.5));
      const flip = S.gate ? S.kGate < T.resKOff : S.kGate >= T.resK;
      S.gateT = flip ? S.gateT + dt : Math.max(0, S.gateT - dt);
      if (S.gateT >= (!S.gate && S.kGate > T.resK + 0.15 ? T.resSustainS / 2 : T.resSustainS)) {
        S.gate = !S.gate;
        S.gateT = 0;
      }
    }
    const N = nSteps();
    if (!N || S.win.length < 10) return;
    const r = resOf(S.ps),
      tgt = targetMs - r;
    const left = modelKnown() ? savingBelow() : S.q <= lo() + 0.02 ? 0 : Infinity;
    const atFloor = S.q <= lo() + 0.02 || S.stuck > 0 || alloc.count === 0;
    const bottom = atFloor ? S.med : S.med - left;
    const over = bottom > tgt + T.resOverMs && S.med > tgt && !cpuBound();
    const near = bottom > tgt && !cpuBound();
    S.resOver = over;
    if (S.resStep < N && over) S.resFloorT += dt;
    else if (S.resStep < N && near && S.resFloorT > 0) S.resFloorT += dt * 0.25;
    else S.resFloorT = Math.max(0, S.resFloorT - dt);
    while (S.slowMiss.length && S.clock - S.slowMiss[0] > 6) S.slowMiss.shift();
    const pinned = atFloor && !(S.stuck > 0) && S.resStep < N && !cpuBound() && S.clock - S.resDropT > 1.5;
    S.lingerMed =
      pinned && S.lingerMed ? S.lingerMed + (S.med - S.lingerMed) * (1 - Math.exp(-dt / 2)) : pinned ? S.med : 0;
    const linger = pinned && (S.lingerMed > tgt + 0.05 || (S.slowMiss.length >= 3 && S.lingerMed > tgt - 0.7));
    S.resLingerT = linger ? S.resLingerT + dt : Math.max(0, S.resLingerT - dt * (pinned ? 0.25 : 1));
    const list = resList(),
      free = list.every((c) => !c.onCut);
    let next = S.resStep,
      kept = false;
    const heavy = bottom > tgt + 3 ? 0.6 : 1;
    if (
      near &&
      bottom > tgt + T.resOverMs * 0.5 &&
      gateOpen() &&
      S.resStep < N &&
      S.clock - S.resDropT > 1.5 &&
      S.resFloorT > (free ? T.resFloorS : T.resWaitS) * heavy
    ) {
      next = S.resStep + 1;
      while (next < N && (bottom * resFactor(next)) / S.resF > tgt + T.resOverMs * 0.5) next++;
    } else if (S.resLingerT > (isFinite(T.resWaitS) || free ? T.resLingerS : Infinity) && gateOpen() && S.resStep < N) {
      next = S.resStep + 1;
      kept = true;
    } else if (S.resStep > 0) {
      const up = (S.med * resFactor(S.resStep - 1)) / S.resF;
      const can =
        !gateOpen() ||
        up < tgt - T.resRecoverMs ||
        (S.q > -0.3 && S.med < tgt + T.overMs && alloc.count > 0 && up - savingBelow() < tgt - T.resRecoverMs);
      S.resFreeT = can ? S.resFreeT + dt : 0;
      if (
        S.resFreeT > (free ? T.resFloorS * 2 : isFinite(T.resWaitS) ? T.resRecoverS : Infinity) &&
        S.clock - S.resDropT >= resHold()
      )
        next = S.resStep - 1;
    }
    if (next !== S.resStep) {
      const before = S.resF,
        was = S.q;
      setRes(next);
      const ratio = S.resF / before;
      frozen = null;
      S.refreeze = true;
      clearWin();
      S.skip = T.skipAfterCut + 2 * T.lagFrames;
      S.emerg = 0;
      S.cool = 1;
      S.stuck = 0;
      S.chain = null;
      S.floorCheck = null;
      S.dir = 0;
      S.ceiling = Infinity;
      S.med *= ratio;
      S.hi *= ratio;
      S.last = S.med;
      if (S.ps) {
        S.kUsed = S.k;
        S.trim = 0;
        S.planQ = planAt(S.ps, S.t, S.kUsed);
        S.q = S.goal = clamp(S.planQ, lo(), hi());
      } else S.goal = S.q;
      S.keepCap = kept ? { q: was, med: S.med } : null;
      if (kept) {
        S.q = Math.min(S.q, was);
        setGoal(S.q);
      }
    }
  }
  const savingBelow = () => Math.max(0, model(S.q) - model(lo()));
  function applyAll(dt, jump) {
    if (allocDirty) refreshAlloc();
    for (const c of consumers) {
      if (isRes(c)) {
        const v = capture || off ? 0 : fixed != null ? (S.resFixed ?? 0) : resQ(c, S.resStep);
        if (v !== c.applied) {
          c.applied = v;
          c.apply?.(v);
        }
        continue;
      }
      let v = alloc.q(c, S.q);
      if (c.applied != null && !jump) {
        if (c.onCut) continue;
        if (c.rate > 0) v = c.applied + clamp(v - c.applied, -c.rate * dt, c.rate * dt);
        else if (T.slew > 0 && dt > 0 && c.rate !== 0 && !off && fixed == null && S.emerg <= 0 && v !== c.applied) {
          const lim = T.slew * dt;
          if (Math.abs(v - c.applied) > lim && Math.abs(alloc.ms(c, v) - alloc.ms(c, c.applied)) < 0.5)
            v = c.applied + clamp(v - c.applied, -lim, lim);
        }
      }
      if (c.applied == null || Math.abs(v - c.applied) > 1e-4 || (v !== c.applied && (jump || v === 0))) {
        c.applied = v;
        c.apply?.(v);
      }
    }
  }
  function model(q) {
    return S.ps ? costAt(curveAt(S.ps, S.t), q) * S.k : alloc.total(clamp(q, -1, 1)) + (frozen ? adjAt(q) : 0);
  }
  function crossFlat(from, to) {
    if (!modelKnown() || from === to) return from;
    const dir = to > from ? 1 : -1,
      m0 = model(from);
    let q = from;
    while ((to - q) * dir > 0.05 && Math.abs(model(q + dir * 0.05) - m0) < T.flatMs) q += dir * 0.05;
    return Math.abs(q - from) >= 0.15 ? q : from;
  }
  const modelKnown = () => !!S.ps || alloc.known;
  function slope(q) {
    let s = 0;
    if (S.ps) s = slopeAt(curveAt(S.ps, S.t), q) * S.k;
    if (s < 0.3)
      s = ((alloc.total(clamp(q + 0.1, -1, 1)) - alloc.total(clamp(q - 0.1, -1, 1))) / 0.2) * (S.ps ? S.k : 1);
    if (S.slopeObs > 0 && !S.ps) s = s < 0.3 ? S.slopeObs : 0.5 * (s + S.slopeObs);
    if (s < 1.5 && !S.ps && alloc.known) {
      const a = q > 0 ? 0 : -1,
        wide = alloc.total(a + 1) - alloc.total(a);
      if (wide > 0.05) return clamp(Math.max(s, wide), 0.5, 40);
    }
    return clamp(s || 4, 1.5, 40);
  }
  const lo = () => gmin,
    hi = () => gmax;
  function clearWin() {
    if (S.win.length >= 10) {
      const w = S.win.slice(-30);
      S.prior = {
        r: S.ps
          ? pct(
              w.map((x) => x.r),
              0.5,
            )
          : 0,
        g: pct(
          w.map((x) => x.g),
          0.5,
        ),
        t: S.clock,
      };
    }
    S.early = true;
    S.win.length = 0;
    S.long.length = 0;
    S.miss.length = 0;
    S.streak = 0;
    S.overT = 0;
    S.underT = 0;
    S.stepT = 0;
    S.probe = null;
    S.hist.length = 0;
    S.burst = null;
    S.noRespT = 0;
  }
  function extendBelow(s) {
    if (s.extended || !consumers.length) return;
    s.extended = true;
    holdable(s);
    const q0 = s.keys[0].curve[0][0];
    if (q0 <= gmin + 1e-6 || s.min > q0 + 1e-6) return;
    const at0 = alloc.total(q0);
    if (alloc.total(gmin) > at0 - 0.05) return;
    for (const k of s.keys) {
      const [q, m, h] = k.curve[0],
        add = [];
      for (let i = 0; i < 4; i++) {
        const x = gmin + ((q - gmin) * i) / 4,
          d = Math.min(0, alloc.total(x) - alloc.total(q));
        add.push([x, Math.max(0.5, m + d), Math.max(0.5, h + d)]);
      }
      k.curve = add.concat(k.curve);
    }
    s.min = gmin;
    s.blend = null;
    s.solvedK = -1;
  }
  function enterShot(ps) {
    S.prevPs = S.ps;
    S.ps = ps;
    S.shotT = 0;
    S.trim = 0;
    S.dir = 0;
    S.lastDir = 0;
    S.ceiling = Infinity;
    S.ceilN = 0;
    S.upWait = T.upWaitS;
    S.letGo = false;
    S.nearT = 0;
    S.back = false;
    S.emerg = 0;
    S.pause = 0;
    S.stuck = 0;
    S.stuckN = 0;
    S.floorCheck = null;
    S.chain = null;
    S.keepCap = null;
    S.skip = T.skipAfterCut;
    S.inflAvg = 0;
    clearWin();
    frozen = null;
    refreshAlloc();
    if (ps && !capture) extendBelow(ps);
    if (gated && !capture && !off && fixed == null) {
      if (ps) {
        const i = pickRes(ps);
        if (i !== S.resStep) setRes(i);
        else S.resF = resFactor(i);
      } else if (nSteps()) {
        if (S.resOver && gateOpen() && S.resStep < nSteps()) setRes(S.resStep + 1);
        else if (S.resStep > 0 && (!gateOpen() || (S.resFreeT > 0.5 && S.clock - S.resDropT >= resHold())))
          setRes(S.resStep - 1);
      }
      S.resOver = false;
      S.resFloorT = S.resFreeT = S.resLingerT = 0;
      S.slowMiss = [];
    }
    if (consumers.length || ps) for (const w of rangeNow().warnings) warn(w);
    if (ps) {
      S.kUsed = S.k;
      S.planQ = planAt(ps, S.t, S.kUsed);
      S.q = S.goal = clamp(S.planQ, lo(), hi());
    } else {
      S.planQ = 0;
      S.goal = S.q;
    }
  }
  function move(dir, hard) {
    if (S.lastDir && dir !== S.lastDir && S.clock - S.lastMove < 10 && !(dir > 0 && !S.acquired)) {
      S.reversals++;
      S.upWait = Math.min(T.maxUpWaitS, S.upWait * 2);
      if (dir < 0 && !hard && !(S.ps && S.ps.keys.length > 1)) {
        S.ceilN = (S.ceilN || 0) + 1;
        const lim = targetMs - resOf(S.ps);
        const bad = S.win.filter((w) => w.g > lim).map((w) => w.q);
        const at = bad.length ? Math.min(S.q, pct(bad, 0.1)) : S.q;
        S.ceiling = Math.min(S.ceiling, at - T.ceilingMargin * S.ceilN);
        S.ceilT = S.clock;
        S.ceilMed = 0;
      }
      S.acquired = true;
    }
    S.lastDir = dir;
    S.lastMove = S.clock;
    S.dir = dir;
  }
  function setGoal(g) {
    S.goal = clamp(g, lo(), hi());
    if (S.ps) S.trim = S.goal - S.planQ;
  }
  const pinK = !!opts.pinK;
  const missK = !!opts.missK && !pinK;
  const pressed = () => missK && S.clock < S.pressUntil;
  const calm = () => missK && !!S.k0 && !pressed();
  function watchLate(iv, missed, cut) {
    if (!missK || !S.k0) return;
    if (cut) S.lateFrom = Math.max(S.lateFrom, S.clock + T.lateCutS);
    if (!(iv > 0) || S.clock < S.lateFrom) return;
    const L = S.late;
    L.push([S.clock, clamp(iv - limitMs, -limitMs, 2 * limitMs), missed || iv > limitMs * 1.5 ? 1 : 0]);
    while (L.length && S.clock - L[0][0] > T.lateWindowS) L.shift();
    let sum = 0,
      n = 0;
    for (const l of L) {
      sum += l[1];
      n += l[2];
    }
    if (
      sum > T.lateN * limitMs * 0.8 &&
      (n >= T.lateN || (L.length >= 40 && sum > L.length * limitMs * (T.slowFrame - 1) && sum > T.lateN * limitMs))
    )
      S.pressUntil = S.clock + T.lateHoldS;
  }
  function learnK(dt) {
    if (!S.ps || S.win.length < 6) return;
    if (pinK) {
      S.kN++;
      return;
    }
    const ratios = S.win.map((w) => w.r);
    let r = clamp(robust(ratios), T.kMin, T.kMax);
    if (S.med < T.kTrustMs && r > S.k) r = S.k;
    if (opts.floorK && S.k0 && r < S.k0) r = S.k0;
    if (calm() && r > S.k) r = S.k;
    const fast = !S.acquired;
    const a = 1 - Math.exp(-dt / (fast ? 0.5 : pressed() && r > S.k ? T.lateKS : T.kSlowS));
    S.k += (r - S.k) * a;
    S.kN++;
    if (storeKey && S.kN > 120 && S.clock - S.savedT > 5) {
      S.savedT = S.clock;
      try {
        store()?.setItem(storeKey, S.k.toFixed(3));
      } catch {}
    }
  }
  const cpuBound = () => S.cpuMed > (targetMs - resOf(S.ps)) * 0.9 && S.cpuMed > S.med + 1 && S.inflAvg < 1.8;
  function control(dt, f) {
    const res = resOf(S.ps),
      tgt = targetMs - res,
      lim = limitMs - res;
    const n = S.win.length;
    if (!S.acquired) {
      S.acqT += dt;
      if (S.acqT > T.acquireS && !(S.dir !== 0 && S.acqT < T.acquireS + 1)) {
        S.acquired = true;
        if (S.ps && S.ps.keys.length === 1) {
          S.dir = 0;
          S.lastDir = 1;
          S.lastMove = S.clock;
        }
      }
    }
    if (S.pause > 0) S.pause -= dt;
    if (S.ps) {
      if (
        S.ps.keys.length === 1 &&
        !S.acquired &&
        S.kN > 12 &&
        n >= 6 &&
        S.emerg <= 0 &&
        S.streak < T.emergencyFrames &&
        !(S.stuck > 0) &&
        !cpuBound()
      ) {
        const w = held(S.ps);
        let want = solveCurve(
          curveAt(S.ps, S.t),
          targetMs - (plan.marginMs || 0) - T.aimMs * 0.6,
          limitMs,
          res,
          S.k,
          lo(),
          hi(),
        );
        if (w > 0) {
          if (Math.abs(S.k - S.kUsed) > 0.01 || w >= 1) S.kUsed = S.k;
          S.planQ = planAt(S.ps, S.t, S.kUsed);
          S.trim = S.goal - S.planQ;
          want = clamp(S.planQ, lo(), hi());
          if (w < 1 && frozen)
            want = Math.min(
              want,
              keepQ(curveAt(S.ps, S.t), S.ps.keys[0].q, res, S.k, Math.min(S.ps.holdLo, want), hi(), w),
            );
        }
        const cur = clamp(S.planQ + S.trim, lo(), hi());
        if (Math.abs(want - cur) > 0.03 || (S.dir !== 0 && Math.abs(want - cur) > 0.01)) {
          const d = want > cur ? 1 : -1;
          if (d !== S.dir && Math.abs(want - S.q) > 0.03) {
            S.lastDir = d;
            S.lastMove = S.clock;
            S.dir = d;
          }
          setGoal(want);
        }
        S.fast = tgt - S.med > 2 ? T.acquireUpRate : 0.2;
        S.back = w > 0 && want > S.q;
        if (Math.abs(S.goal - S.q) < 0.005) {
          S.dir = 0;
          S.state = 'hold';
        } else S.state = S.goal > S.q ? 'up' : 'down';
        S.acqGlide = true;
        glide(dt);
        S.acqGlide = false;
        return;
      }
      if (S.ps.keys.length > 1) {
        if (S.kN > 10 && Math.abs(S.k - S.kUsed) > (S.acquired ? 0.04 : 0.02)) {
          S.kUsed = S.k;
          S.trim *= 0.3;
        } else if (S.kN > 10 && S.k > S.kUsed + 0.01 && held(S.ps, S.kUsed) > 0 && held(S.ps) < 0.5) S.kUsed = S.k;
        else if (S.kUsed !== S.k && held(S.ps) >= 1 && held(S.ps, S.kUsed) < 1) S.kUsed = S.k;
        if (S.dir === 0 && !pinK) S.trim *= Math.exp(-dt / 4);
      }
      S.planQ = planAt(S.ps, S.t, S.kUsed);
      S.goal = clamp(S.planQ + S.trim, lo(), hi());
    }
    if (S.emerg > 0) {
      S.emerg += dt;
      S.state = 'emergency';
      if (S.emerg > T.emergencyHoldS) {
        const dropped = S.emergFrom - S.q;
        const recent = robust(S.win.slice(-6).map((w) => w.g));
        const est = S.ps ? robust(S.win.slice(-8).map((w) => w.r)) * costAt(curveAt(S.ps, S.t), S.q) : recent;
        if (
          (S.streak === 0 && recent <= lim - 0.3) ||
          (S.ps && dropped > 0.05 && (est <= tgt + 0.3 || (S.acquired && S.q <= S.emergTo)))
        ) {
          if (!S.acquired && S.ps && !pinK && !calm())
            S.k = clamp(robust(S.win.slice(-8).map((w) => w.r)), opts.floorK && S.k0 ? S.k0 : T.kMin, T.kMax);
          S.emerg = 0;
          S.streak = 0;
          S.cool = S.acquired ? 1.5 : 0.5;
          S.miss.length = 0;
          S.win.splice(0, Math.max(0, n - 6));
          S.long.length = 0;
          S.overT = 0;
        } else if (
          dropped >= 0.6 &&
          S.emerg > 0.9 &&
          persists(noResponse(S.emergFrom, S.emergMed - robust(S.win.slice(-12).map((w) => w.g))), dt)
        ) {
          S.emerg = 0;
          S.streak = 0;
          S.cool = 3;
          setGoal(S.emergFrom);
          enterStuck();
          S.stuckRef = recent;
        } else if (S.emerg > T.emergencyHoldS + 1.5 + T.stuckHoldS || S.q <= lo()) {
          S.emerg = 0;
          S.streak = 0;
          S.cool = 3;
          if (S.q <= lo()) {
            S.chain.done = true;
            S.floorCheck = { from: S.chain.from, med: S.chain.med, t: S.clock };
          }
        } else {
          if (S.dir >= 0) move(-1, true);
          setGoal(S.q - (crossFlat(S.q, lo()) < S.q ? Math.max(T.flatRate, T.emergencyRate) : T.emergencyRate) * dt);
          S.q = S.goal;
        }
      }
      return;
    }
    if (S.cool > 0) S.cool -= dt;
    if (
      S.streak >= T.emergencyFrames &&
      !(S.cool > 0) &&
      !(S.stuck > 0) &&
      S.q > lo() &&
      !(calm() && held(S.ps) >= 1)
    ) {
      const recentMiss = S.miss.slice(-20).reduce((a, b) => a + b, 0);
      const hasQueue = f.inFlight != null || f.missed != null;
      const settled = S.acquired && hasQueue && res < 1;
      const confirmed =
        (S.inflAvg > 1.9 && S.streak >= (settled ? 15 : 8) && (!settled || S.med > lim + 0.5)) ||
        recentMiss >= (settled ? 3 : 2) ||
        (S.streak >= (hasQueue && res < 1 ? 30 : 12) && S.med > lim + T.emergencyConfirmMs) ||
        (!S.acquired && S.streak >= 8 && S.med > lim + 3);
      if (confirmed) {
        S.letGo = true;
        S.emerg = 1e-6;
        S.emergFrom = S.q;
        S.emergMed = robust(S.win.slice(-6).map((w) => w.g));
        S.pause = 1.0;
        const ch = S.chain && S.clock - S.chain.t < 3 && S.chain.from > S.q ? S.chain : { from: S.q, med: S.emergMed };
        S.chain = { ...ch, t: S.clock };
        S.noRespT = 0;
        S.emergTo = lo();
        if (S.ps) {
          const c = curveAt(S.ps, S.t);
          S.emergTo = Math.min(
            S.q - 0.05,
            solveCurve(
              c,
              targetMs,
              limitMs,
              res,
              Math.max(S.med, S.emergMed * 0.97) / Math.max(0.5, costAt(c, S.q)),
              lo(),
              S.q,
            ),
          );
        }
        S.state = 'emergency';
        return;
      }
    }
    if (n < 6 || (pinK && S.ps && S.ps.cycle && S.win[n - 1].t - S.win[0].t < S.ps.cycle * 0.8)) {
      if (S.frames < 30 || S.state === 'warmup') S.state = 'warmup';
      glide(dt);
      return;
    }
    const eMean = tgt - S.med,
      eHi = lim - S.hi;
    let e = Math.min(eMean, eHi + 0.3);
    const misses = S.miss.reduce((a, b) => a + b, 0);
    const recentIv = S.iv.slice(-30);
    const slow =
      recentIv.length >= 30 && S.shotT > 0.7 && recentIv.reduce((a, b) => a + b, 0) / 30 > limitMs * T.slowFrame;
    const missing =
      pinK && S.ps && S.ps.cycle
        ? S.med > tgt && (misses >= T.missCount * 2 || slow)
        : pinK && S.med < tgt - 3
          ? false
          : misses >= T.missCount || slow;
    if (cpuBound()) {
      S.state = 'cpu';
      S.overT = S.underT = 0;
      S.dir = 0;
      setGoal(S.q);
      return;
    }
    if (S.stuck > 0) {
      S.stuck -= dt;
      S.state = 'stuck';
      if (Math.abs(S.med - S.stuckRef) > 2.5 && S.clock - S.stuckT > 1.5) S.stuck = 0;
      if (S.stuck <= 0) {
        S.stuck = 0;
        S.probe = null;
        S.cool = 0;
      }
      return;
    }
    if (missing && e > -0.5 && S.cpuMed < S.med + 1) e = -1;
    let w = held(S.ps);
    if (S.k > 1 && !(S.ps && S.ps.whole && w >= 1)) w = Math.max(0, w * 2 - 1);
    if (w > 0) {
      S.nearT =
        S.med > limitMs - 0.4 &&
        S.q > lo() + 0.01 &&
        (w < 1 || S.med > costAt(curveAt(S.ps, S.t), homeAt(S.ps, S.t)) + 0.4)
          ? (S.nearT || 0) + dt
          : Math.max(0, (S.nearT || 0) - dt);
      if ((missing || S.nearT > 0.75) && !(calm() && w >= 1)) {
        S.letGo = true;
        w = 0;
        S.kUsed = S.k;
      }
    }
    const home = w > 0 ? (S.ps.keys.length > 1 ? homeAt(S.ps, S.t) : S.ps.keys[0].q) : 0;
    if (w > 0) {
      const planned = costAt(curveAt(S.ps, S.t), home),
        plannedHi = costAt(curveAt(S.ps, S.t), home, 2);
      const own = Math.max(0, planned - tgt, plannedHi - lim - 0.3) * (w >= 1 ? 1 : 0);
      const tol = Math.max(T.overMs, Math.min(room(res), slack(home - S.q, w)) + own);
      if (e < 0) e = w >= 1 && calm() ? 0 : Math.min(0, e + tol - T.overMs);
      else if (S.q >= home - 0.01) e = Math.max(0, e - Math.max(0, T.keepUpMs - T.bandMs + 0.3) * w);
    }
    if (S.floorCheck && S.clock - S.floorCheck.t > 1 && !S.burst) {
      const fc = S.floorCheck;
      const bad = e < -0.5 && S.q <= lo() + 1e-6 && noResponse(fc.from, fc.med - S.med);
      if (bad && persists(true, dt)) {
        S.floorCheck = null;
        setGoal(fc.from);
        enterStuck();
        return;
      }
      if (!bad && S.clock - fc.t > 2.5) {
        S.floorCheck = null;
        S.noRespT = 0;
      }
    }
    if (S.probe && S.probe.q - S.q >= T.stuckDrop) {
      S.probe.wait = (S.probe.wait || 0) + dt;
      if (S.probe.wait > 1.0 && !S.burst) {
        const drop = S.probe.med - S.med;
        if (drop > 0.2) S.slopeObs = drop / (S.probe.q - S.q);
        const bad = e < -0.5 && noResponse(S.probe.q, drop);
        if (bad) {
          if (persists(true, dt)) {
            setGoal(S.probe.q);
            enterStuck();
            return;
          }
        } else {
          S.noRespT = 0;
          if (drop > 0.5 || expected(S.probe.q) >= T.stuckMinMs) S.probe = null;
          else S.probe.wait = 0;
        }
      }
    }
    if (w > 0 && S.ps.keys.length === 1 && S.kN > 10 && S.ceiling === Infinity && !S.keepCap) {
      if (Math.abs(S.k - S.kUsed) > 0.02 || (w >= 1 && S.kUsed !== S.k)) {
        S.kUsed = S.k;
        S.planQ = planAt(S.ps, S.t, S.kUsed);
        S.trim = S.goal - S.planQ;
      }
      const back = Math.min(home, S.planQ);
      if (back > S.q + 0.01 && e > -T.overMs * 0.5 && (S.back || !S.acquired || S.clock - S.lastMove > 1.5)) {
        if (!S.back) {
          S.back = true;
          S.dir = 1;
        }
        setGoal(back);
        S.state = 'up';
        S.overT = 0;
        glide(dt);
        if (S.q >= back - 1e-6) {
          S.back = false;
          S.dir = 0;
          S.lastDir = 0;
        }
        return;
      }
      if (S.back) {
        S.back = false;
        S.dir = 0;
        setGoal(S.q);
      }
    }
    const acquiring = !S.acquired && e > T.bandMs;
    if (e < -T.overMs) {
      S.overT += dt;
      S.underT = 0;
    } else if (e > T.bandMs) {
      S.underT += dt;
      S.overT = 0;
    } else {
      S.overT = Math.max(0, S.overT - dt);
      S.underT = Math.max(0, S.underT - dt * 2);
    }
    if (S.ceiling < Infinity) {
      if (!S.ceilMed && S.clock - S.ceilT > 3 && S.dir === 0 && S.clock - S.lastMove > 1) {
        S.ceilMed = S.med;
        S.ceilQ = S.q;
      }
      if (S.ceilMed && S.clock - S.ceilT > 6) {
        const cheaper = S.ceilMed - (S.med - (S.q - S.ceilQ) * slope(S.q));
        if (cheaper > 1.5 * S.ceilN) S.ceiling = Infinity;
        else if (S.ceilN < 2 && e > 1.2 && S.clock - S.ceilT > 6 * S.ceilN) {
          S.ceiling += 0.03 * dt;
        }
      }
    }
    S.stepT -= dt;
    const wait = e < -1 || !S.acquired ? T.downWaitS : T.softWaitS;
    if (S.overT >= wait || (S.dir < 0 && e < 0)) {
      if (S.q <= lo() + 1e-6) {
        if (S.chain && !S.chain.done && !S.floorCheck && S.clock - S.chain.t < 6) {
          S.chain.done = true;
          S.floorCheck = { from: S.chain.from, med: S.chain.med, t: S.clock };
        }
        S.state = 'floor';
        setGoal(lo());
        return;
      }
      if (S.dir >= 0) move(-1);
      if (!S.probe) S.probe = { q: S.q, med: S.med, expect: 0 };
      if (S.stepT <= 0 && e < -0.05) {
        S.stepT = T.stepS;
        const sl = slope(S.q);
        const need = -e + T.aimMs + 0.15;
        let d = clamp((need / sl) * (S.ps ? 0.9 : T.gain + 0.2), 0.01, 0.5);
        if (S.ps) {
          const c = curveAt(S.ps, S.t),
            kk = S.med / Math.max(0.5, costAt(c, S.q));
          d = clamp(S.q - solveCurve(c, S.med - need, 1e9, 0, kk, lo(), S.q), 0.01, 0.6);
        }
        if (w > 0) {
          const c = curveAt(S.ps, S.t),
            kk = S.med / Math.max(0.5, costAt(c, S.q)),
            fl = S.med > limitMs - 0.7 || w < 0.5 ? lo() : Math.min(S.q, S.ps.holdLo);
          d = clamp(S.q - solveCurve(c, S.med + e - 0.1, 1e9, 0, kk, fl, S.q), 0, 0.6);
          if (d < 0.01) {
            S.dir = 0;
            S.overT = 0;
            S.state = 'hold';
            setGoal(S.q);
            glide(dt);
            return;
          }
        }
        if (!S.ps && modelKnown()) {
          const x = crossFlat(S.q, lo());
          if (x < S.q) d = Math.max(d, S.q - x + 0.05);
        }
        setGoal(S.q - d);
      }
      S.state = 'down';
    } else if (
      S.underT >= (acquiring ? T.acquireWaitS : S.upWait) ||
      (S.dir > 0 && (e > T.aimMs || (S.goal - S.q > 0.005 && e > 0.1)))
    ) {
      if (S.keepCap && S.med < S.keepCap.med - 2.5) S.keepCap = null;
      const top = Math.min(hi(), S.ceiling, S.keepCap ? S.keepCap.q : Infinity);
      if (S.q >= top - 1e-6) {
        S.state = top >= hi() ? 'max' : 'hold';
        setGoal(Math.min(S.q, hi()));
        S.dir = 0;
        return;
      }
      if (S.dir <= 0) move(1);
      S.probe = null;
      if (S.stepT <= 0 && e > T.aimMs) {
        S.stepT = T.stepS;
        let d = clamp(((e - T.aimMs * 0.5) / slope(S.q)) * T.gain, 0.01, 0.5);
        if (S.ps) {
          const c = curveAt(S.ps, S.t),
            kk = S.med / Math.max(0.5, costAt(c, S.q));
          d = clamp((solveCurve(c, S.med + e - T.aimMs, 1e9, 0, kk, S.q, hi()) - S.q) * 0.75, 0.01, 0.5);
        }
        let cap =
          S.ps && S.ps.keys.length > 1
            ? Math.min(top, S.planQ + (pinK && S.ps.cycle && S.ps.keep ? 0.1 : T.maxTrimUp))
            : top;
        if (w >= 1 && e < 1.5) cap = Math.min(cap, Math.max(home, S.planQ));
        if (S.q >= cap - 1e-6) {
          setGoal(Math.min(S.goal, Math.max(S.q, cap)));
          S.dir = 0;
          S.state = 'hold';
          glide(dt);
          return;
        }
        if (modelKnown()) {
          const x = crossFlat(S.q, cap);
          if (x > S.q) d = Math.max(d, x - S.q + (x < cap ? 0.03 : 0));
        }
        setGoal(Math.min(cap, S.q + d));
      }
      S.state = 'up';
    } else {
      if (S.dir !== 0 && Math.abs(S.goal - S.q) < 0.005) S.dir = 0;
      if (S.dir < 0 && e > 0) {
        setGoal(S.q);
        S.dir = 0;
      }
      if (S.dir > 0 && e < T.aimMs * 0.5) {
        setGoal(S.q);
        S.dir = 0;
      }
      if (S.dir === 0) {
        S.state = S.q >= hi() - 1e-6 ? 'max' : S.q <= lo() + 1e-6 && e < 0 ? 'floor' : 'hold';
        if (e > -T.overMs) S.probe = null;
      }
    }
    S.fast = !S.acquired ? (e > 2.5 ? T.acquireUpRate : 0.15) : !S.ps && e > 2.5 ? T.freeUpRate : T.upRate;
    glide(dt);
  }
  function expected(from) {
    return modelKnown() ? model(from) - model(S.q) : (from - S.q) * slope(S.q);
  }
  function persists(c, dt) {
    if (!c) {
      S.noRespT = 0;
      return false;
    }
    if (S.burst) return false;
    S.noRespT = (S.noRespT || 0) + dt;
    if (S.noRespT < T.stuckHoldS) return false;
    S.noRespT = 0;
    return true;
  }
  function noResponse(from, drop) {
    const ex = expected(from);
    if (ex < T.stuckMinMs || drop >= ex * T.stuckRatio) return false;
    if (modelKnown() && savingBelow() > Math.max(0.5, ex * (S.ps ? 0.5 : 0.15))) return false;
    return true;
  }
  function enterStuck() {
    S.stuckN = (S.stuckN || 0) + 1;
    S.stuck = T.stuckRetryS * S.stuckN * S.stuckN;
    S.stuckT = S.clock;
    S.stuckRef = S.med;
    S.probe = null;
    S.dir = 0;
    S.overT = 0;
    S.state = 'stuck';
    S.ceiling = Infinity;
  }
  function glide(dt) {
    if (S.keepCap && S.goal > S.keepCap.q && S.goal > S.q) S.goal = Math.max(S.q, S.keepCap.q);
    const d = S.goal - S.q;
    if (d === 0) {
      S.back = false;
      return;
    }
    if (S.back) {
      if (d > 0 && (S.dir > 0 || S.acqGlide)) {
        S.q = clamp(S.q + Math.min(d, 1 * dt), lo(), hi());
        return;
      }
      S.back = false;
    }
    if ((S.dir !== 0 || S.acqGlide) && !(S.ps && S.ps.keys.length > 1) && crossFlat(S.q, S.goal) !== S.q) {
      S.q = clamp(S.q + clamp(d, -T.flatRate * dt, T.flatRate * dt), lo(), hi());
      return;
    }
    const down = S.acqGlide ? 1 : Math.max(T.downRate, S.ps ? (plan.downRate ?? 0.5) * 1.5 : 0);
    const up =
      S.dir > 0
        ? S.fast || T.upRate
        : (!S.acquired && S.ps ? T.acquireUpRate : 0) ||
          (S.stuck > 0 ? T.acquireUpRate : Math.max(T.upRate, S.ps ? (plan.upRate ?? 0.1) * 1.5 : 0));
    let u = up;
    if (d > 0 && u < 1 && modelKnown() && (S.dir > 0 || S.acqGlide))
      u = clamp(Math.max(u, T.upMsRate / Math.max(0.2, (model(S.goal) - model(S.q)) / d)), u, Math.max(u, 1));
    S.q = clamp(S.q + clamp(d, -down * dt, u * dt), lo(), hi());
  }
  function screen(g, ps) {
    const h = S.hist[0];
    const ref = h.c ? costAt(h.c, h.q) : 1;
    const val = h.c ? g / Math.max(0.5, ref) : g - (modelKnown() ? model(h.q) : 0);
    const unit = h.c ? ref : 1;
    let B = S.burst;
    if (!B && S.win.length < 10) {
      if (!S.early || !(T.earlyStallMs > 0) || S.clock - S.burstOk < 1) return g;
      const P = S.prior && S.clock - S.prior.t < 3 ? S.prior : null;
      if (!P) return g;
      let base, lim;
      if (h.c) {
        base = Math.max(S.k, P.r);
        if (S.win.length >= 4)
          base = Math.max(
            base,
            pct(
              S.win.map((w) => w.r),
              0.5,
            ),
          );
        lim = Math.max(T.earlyStallMs, 0.4 * base * ref);
      } else {
        const off = g - val;
        base = P.g - off;
        if (S.win.length >= 4)
          base = Math.max(
            base,
            pct(
              S.win.map((w) => w.v),
              0.5,
            ),
          );
        lim = Math.max(T.earlyStallMs * 2, 0.8 * (base + off));
      }
      if ((val - base) * unit <= lim) return g;
      B = S.burst = { t: S.clock, base, lim, s: [], miss: 0, low: 0, early: true, top: (val - base) * unit };
      for (let i = Math.max(0, S.miss.length - 3); i < S.miss.length; i++)
        if (S.miss[i]) {
          S.miss[i] = 0;
          B.miss++;
          S.slowMiss.pop();
        }
    }
    if (!B) {
      if (S.clock - S.burstOk < 1) return g;
      const all = S.win.slice(-40).map((w) => w.v ?? (h.c ? w.r : w.g));
      const tail = all.length > 16 ? all.slice(0, -6) : all;
      const base = pct(tail, 0.5);
      const noise = (pct(tail, 0.8) - base) * unit;
      const lim = clamp(noise * 2.5, T.stallMs, T.stallMs * 2);
      if ((val - base) * unit <= lim) return g;
      B = S.burst = { t: S.clock, base, lim, s: [], miss: 0, low: 0 };
      for (let i = Math.max(0, S.miss.length - 3); i < S.miss.length; i++)
        if (S.miss[i]) {
          S.miss[i] = 0;
          B.miss++;
          S.slowMiss.pop();
        }
    }
    const ex = (val - B.base) * unit;
    B.s.push({ t: S.clock, g, r: h.c ? val : 1, q: h.q, v: val });
    if (B.early) {
      B.top = Math.max(B.top, ex);
      B.low = ex < B.lim * 0.5 || (B.top > 2 * B.lim && ex < B.top * 0.3) ? B.low + 1 : 0;
      if (B.low >= 2) {
        S.burst = null;
        S.early = false;
        S.stalls++;
        S.stallT = S.clock - T.stallS + 0.1;
        return g;
      }
      const flat = B.s.length >= (B.top < 2 * B.lim ? 8 : 11) && ex > B.top * 0.8;
      if (S.clock - B.t < (flat ? T.stallS * 0.6 : T.stallS)) return null;
      S.early = false;
    } else {
      B.low = ex < B.lim * 0.5 ? B.low + 1 : 0;
      if (B.low >= 2) {
        S.burst = null;
        S.stalls++;
        S.stallT = S.clock - T.stallS + 0.1;
        return g;
      }
      if (S.clock - B.t < T.stallS) {
        S.pause = Math.max(S.pause, 0.05);
        return null;
      }
    }
    S.burst = null;
    S.burstOk = S.clock;
    const lim = limitMs - resOf(ps);
    for (const w of B.s.slice(0, -1)) {
      S.win.push(w);
      S.long.push(w);
      S.streak = w.g > lim + T.emergencyMs ? S.streak + 1 : 0;
    }
    for (let i = 0; i < B.miss; i++) {
      S.miss.push(1);
      S.slowMiss.push(S.clock);
    }
    return g;
  }
  function frame(f = {}) {
    let dtIn = f.dt ?? (f.frameMs ? f.frameMs / 1000 : 1 / 60);
    if (!capture && fixed == null) {
      const wall = f.frameMs > 0 && f.frameMs < 1000 ? f.frameMs / 1000 : 0;
      if (wall && (Math.abs(dtIn - f.frameMs) < f.frameMs * 0.2 || dtIn < wall * 0.5)) dtIn = wall;
      else if (!wall && dtIn > 2 && dtIn < 250) dtIn /= 1000;
    }
    const dt = clamp(dtIn, 0, 0.25);
    S.clock += dt;
    S.shotT += dt;
    S.frames++;
    S.t = f.t ?? S.clock;
    if (f.triangles != null) {
      counters.triangles = f.triangles;
      S.ownTris = true;
    }
    if (f.pages != null) {
      counters.pages = f.pages;
      S.ownPages = true;
    }
    const ps = findShot(f.shot, S.t);
    const shot = f.shot ?? ps?.name;
    const cut = S.first || !!f.cut || !!f.seek || shot !== S.shot;
    S.first = false;
    if (cut) {
      S.shot = shot;
      enterShot(ps);
    }
    if (off || fixed != null || capture) {
      if (ps) S.planQ = planAt(ps, S.t, S.k);
      S.q = off ? 0 : fixed != null ? clamp(fixed, gmin, gmax) : ps ? clamp(S.planQ, gmin, gmax) : 0;
      S.state = off ? 'off' : fixed != null ? 'fixed' : 'capture';
      if (f.gpuMs > 0) {
        S.med = S.med ? S.med + (f.gpuMs - S.med) * 0.1 : f.gpuMs;
        S.hi = Math.max(S.med, S.hi + (f.gpuMs - S.hi) * (f.gpuMs > S.hi ? 0.2 : 0.02));
      }
      applyAll(dt, cut || fixed != null);
      return S.q;
    }
    let iv = f.frameMs ?? dt * 1000;
    const paused = iv > 1000;
    if (paused) iv = 0;
    if (iv > 0) {
      S.iv.push(iv);
      if (S.iv.length > 60) S.iv.shift();
    }
    const missed = paused ? false : f.missed != null ? !!f.missed : iv > limitMs * 1.5;
    if (missed) S.missed++;
    watchLate(iv, missed, cut);
    if (f.cpuMs != null) {
      S.cpu.push(f.cpuMs);
      if (S.cpu.length > 30) S.cpu.shift();
      S.cpuMed = pct(S.cpu, 0.5);
    }
    let infl = f.inFlight ?? 0;
    const cap = f.maxInFlight ?? opts.maxInFlight ?? 0;
    if (infl > S.maxSeen) S.maxSeen = infl;
    if (cap > 0 && cap <= 3) {
      const full = infl >= Math.max(0, cap - 1);
      infl = full && (f.saturated ?? S.last > limitMs * 0.97) ? 3 : Math.min(infl, 1);
    } else if (f.saturated && S.maxSeen <= 2) infl = Math.max(infl, 3);
    S.inflAvg += (infl - S.inflAvg) * 0.1;
    S.hist.push({ q: S.q, c: ps ? curveAt(ps, S.t) : null });
    if (S.hist.length > T.lagFrames + 1) S.hist.shift();
    if (S.skip > 0) {
      if (f.gpuMs != null || ++S.noSample > 4) {
        S.skip--;
        S.noSample = 0;
      }
    } else {
      if (f.stall) S.stallT = S.clock;
      const inStall = !!S.burst || S.clock - S.stallT < T.stallS;
      if (missed && inStall) {
        if (S.burst) S.burst.miss++;
      } else {
        S.miss.push(missed ? 1 : 0);
        if (S.miss.length > T.missWindow) S.miss.shift();
        if (missed) S.slowMiss.push(S.clock);
      }
      let g = f.gpuMs;
      if (g == null || !(g > 0)) {
        if (++S.noSample > 10 && (S.inflAvg > 1.5 || missed) && S.iv.length > 10)
          g = Math.max(limitMs + 0.5, S.iv.reduce((a, b) => a + b, 0) / S.iv.length);
        else g = null;
      } else S.noSample = 0;
      if (
        g != null &&
        T.stallS > 0 &&
        !(pinK && ps && ps.cycle) &&
        (S.win.length >= 10 || S.burst || (S.early && f.gpuMs > 0))
      )
        g = screen(g, ps);
      if (g != null) {
        const h = S.hist[0];
        const r = h.c ? g / Math.max(0.5, costAt(h.c, h.q)) : 1;
        S.last = g;
        S.win.push({ t: S.clock, g, r, q: h.q, v: h.c ? r : g - (modelKnown() ? model(h.q) : 0) });
        S.long.push({ t: S.clock, g, r, q: h.q });
        const W = pinK && ps && ps.cycle ? ps.cycle : S.acquired ? T.holdWindowS : T.windowS;
        while (S.win.length > 8 && S.clock - S.win[0].t > W) S.win.shift();
        while (S.long.length > 8 && S.clock - S.long[0].t > T.p95WindowS) S.long.shift();
        const lim = limitMs - resOf(ps);
        S.streak = g > lim + T.emergencyMs ? S.streak + 1 : 0;
        if (
          S.streak >= T.emergencyFrames &&
          S.streak < T.emergencyFrames + 30 &&
          !(S.cool > 0) &&
          !(S.stuck > 0) &&
          S.q > lo()
        )
          S.pause = Math.max(S.pause, 0.3);
        let spread = 0,
          tail = 0,
          vals;
        if (ps) {
          const c = curveAt(ps, S.t),
            now = costAt(c, S.q);
          vals = S.win.map((w) => w.r * now);
          tail = (costAt(c, S.q, 2) - now) * S.k;
          if (S.long.length >= 30) {
            const a = S.long.map((w) => w.r);
            spread = (pct(a, T.p95) - robust(a)) * now;
          }
        } else {
          if (!S.slopeC || (S.frames & 15) === 0) S.slopeC = slope(S.q);
          const sl = S.slopeC;
          vals = S.win.map((w) => w.g + (S.q - w.q) * sl * 0.7);
          if (S.long.length >= 30) {
            const a = S.long.filter((w) => Math.abs(w.q - S.q) < 0.05).map((w) => w.g);
            if (a.length >= 30) spread = pct(a, T.p95) - robust(a);
          }
        }
        S.med = robust(vals);
        const cyc = pinK && ps && ps.cycle;
        if (cyc) {
          const id = S.q.toFixed(2) + ':' + S.resF;
          if (ps.cycId !== id) {
            ps.cycId = id;
            ps.cycC = ps.keys.reduce((a, k) => a + costAt(atRes(k.curve), S.q), 0) / ps.keys.length;
          }
          S.med = (S.win.reduce((a, w) => a + w.r, 0) / S.win.length) * ps.cycC;
        }
        if (S.acquired && vals.length > 12 && !cyc) {
          let i0 = S.win.findIndex((w) => S.clock - w.t <= T.windowS);
          if (i0 > 0 && vals.length - i0 >= 8) {
            const m2 = robust(vals.slice(i0));
            if (m2 > S.med + 1.2 && m2 > targetMs - resOf(ps) + 1.2) S.med = m2;
          }
        }
        S.hi = cyc ? S.med : S.med + Math.max(tail, clamp(spread * T.liveTail, 0, T.maxTail));
        if (
          ps &&
          ps.whole &&
          S.resF === 1 &&
          (calm() || S.med < costAt(curveAt(ps, S.t), S.q) * (T.wholeOver ?? 1.2) + 1.0) &&
          (S.k0 || 1) < (T.wholeK0 ?? 1.1) &&
          S.k < (T.wholeK ?? 1.25)
        ) {
          S.hi = Math.min(S.hi, lim);
          S.med = Math.min(S.med, targetMs - resOf(ps));
          S.streak = 0;
        }
        if (cyc) S.streak = S.med > lim + T.emergencyMs && S.win[S.win.length - 1].t - S.win[0].t > 1 ? S.streak : 0;
      }
    }
    if (cut) {
      applyAll(dt, true);
      freeze();
    }
    learnK(dt);
    trackGate(dt);
    if (S.refreeze) {
      S.refreeze = false;
      freeze();
    }
    control(dt, f);
    applyAll(dt, cut);
    return S.q;
  }
  function rangeOf(s, t) {
    let r, source;
    const fromC = (a) => ({
      upMs: Math.max(0, a.knownTotal(Math.max(0, gmax))),
      downMs: Math.max(0, -a.knownTotal(Math.min(0, gmin))),
    });
    if (s) {
      const keys = t == null ? s.keys : [{ curve: fullCurveAt(s, t) }];
      const a = s === S.ps ? alloc : buildAlloc(consumers, s.name, gated);
      r = { upMs: 0, downMs: 0 };
      for (const k of keys) {
        const c = k.curve,
          x = curveRange(c, Math.max(gmin, c[0][0]), Math.min(gmax, c[c.length - 1][0]));
        if (c[0][0] >= 0 && a.known) x.downMs = fromC(a).downMs;
        r.upMs += x.upMs / keys.length;
        r.downMs += x.downMs / keys.length;
      }
      source = 'plan';
    } else {
      r = fromC(alloc);
      source = 'consumers';
    }
    const known = !!s || alloc.known;
    const name = s ? s.name : S.shot;
    return {
      upMs: r.upMs,
      downMs: r.downMs,
      source: known ? source : 'none',
      warnings: known ? rangeWarnings(r, T.minRangeMs, name) : [],
    };
  }
  const rangeNow = () => rangeOf(S.ps, null);
  function add(c) {
    const rec = { kind: 'geometry', weight: 1, min: -1, max: 1, enabled: true, ...c, applied: null };
    for (const [k, d] of [
      ['kind', 'geometry'],
      ['weight', 1],
      ['min', -1],
      ['max', 1],
      ['enabled', true],
    ])
      if (rec[k] == null) rec[k] = d;
    for (const k of ['name', 'cost', 'steps', 'scale', 'rate'])
      if (rec[k] === undefined && c[k] !== undefined) rec[k] = c[k];
    for (const k of ['kind', 'weight', 'min', 'max']) if (!Object.hasOwn(c, k) && c[k] != null) rec[k] = c[k];
    for (const k of ['apply', 'tris', 'pages']) if (typeof c[k] === 'function') rec[k] = c[k].bind(c);
    rec.onCut = c.onCut ?? rec.kind === 'resolution';
    consumers.push(rec);
    refreshAlloc();
    rec.applied = isRes(rec) ? 0 : alloc.q(rec, S.q);
    rec.apply?.(rec.applied);
    return {
      get q() {
        return rec.applied;
      },
      get ms() {
        return alloc.ms(rec, rec.applied);
      },
      set(fields) {
        Object.assign(rec, fields);
        if (typeof fields.apply === 'function') rec.apply = fields.apply.bind(c);
        refreshAlloc();
        if (fixed != null || capture || off) applyAll(0, true);
      },
      remove() {
        const i = consumers.indexOf(rec);
        if (i >= 0) consumers.splice(i, 1);
        refreshAlloc();
      },
    };
  }
  const spare = () => {
    if (off) return Math.max(0, targetMs - reserve - S.med);
    const lim = limitMs - resOf(S.ps) - T.headroomMs;
    if (fixed != null || capture)
      return S.ps ? Math.max(T.trickleMs, lim - costAt(fullCurveAt(S.ps, S.t), S.q) * S.k) : Math.max(T.trickleMs, lim);
    if (S.emerg > 0 || S.pause > 0) return 0;
    if (!S.med) return Math.max(T.trickleMs, 1);
    return Math.max(T.trickleMs, lim - Math.max(S.med, Math.min(S.last, S.med + 2)));
  };
  return {
    add,
    frame,
    get q() {
      return S.q;
    },
    get k() {
      return S.k;
    },
    qOf(name) {
      const c = consumers.find((c) => c.name === name);
      return c ? c.applied : S.q;
    },
    ahead(sec = 1) {
      const t = S.t + sec,
        ps = findShot(null, t);
      let q = S.q;
      if (off) q = 0;
      else if (fixed != null) q = clamp(fixed, gmin, gmax);
      let step = S.resStep;
      if (ps && ps !== S.ps && gated && !capture && !off && fixed == null && nSteps()) {
        step = pickRes(ps);
        const keep = S.resF;
        S.resF = resFactor(step, ps, buildAlloc(consumers, ps.name, gated));
        q = clamp(planAt(ps, t, S.k), gmin, gmax);
        S.resF = keep;
      } else if (ps)
        q = clamp(
          capture ? planAt(ps, t, S.k) : ps === S.ps ? planAt(ps, t, S.kUsed) + S.trim : planAt(ps, t, S.k),
          gmin,
          gmax,
        );
      const a = ps && ps !== S.ps ? buildAlloc(consumers, ps.name, gated) : alloc;
      const perConsumer = {};
      for (const c of consumers)
        perConsumer[c.name] = isRes(c) ? (capture || off || fixed != null ? c.applied : resQ(c, step)) : a.q(c, q);
      return { shot: ps ? ps.name : S.shot, q, perConsumer };
    },
    spareMs: spare,
    get generating() {
      return spare() > 0.05;
    },
    setReserve(r) {
      reserve = sumMs(r);
      reserveForced = true;
    },
    setPlan(p) {
      setPlan(p);
    },
    setFixed(q, resQ, shot) {
      fixed = q == null ? null : +q;
      frozen = null;
      if (shot != null) {
        S.shot = shot;
        S.ps = findShot(shot, S.t);
        if (S.ps) S.t = S.ps.start;
        refreshAlloc();
      }
      S.resFixed = fixed != null && resQ != null ? clamp(+resQ, -1, 0) : 0;
      if (fixed != null) {
        S.resStep = 0;
        S.resF = 1;
        S.q = clamp(fixed, gmin, gmax);
        S.state = 'fixed';
        applyAll(0, true);
      } else {
        S.goal = S.q;
        S.trim = S.ps ? S.q - S.planQ : 0;
        clearWin();
        applyAll(0, false);
      }
    },
    setResolutionGate(mode) {
      if (gated) gateMode = normGate(mode) === 'inline' ? 'auto' : normGate(mode);
    },
    setK(k) {
      if (k > 0 && isFinite(k) && !capture) {
        giveK(clamp(+k, T.kMin, T.kMax));
        if (S.ps) {
          S.kUsed = S.k;
          S.trim = 0;
        }
      }
    },
    async measureK(timer, render, { shot, t, frames = 8 } = {}) {
      if (!plan || capture || off || fixed != null) return null;
      const ps = findShot(shot ?? (t == null ? plan.shots[0].name : null), t ?? 0);
      if (!ps) return null;
      if (t == null && ps.keys.length > 1) {
        const cs = ps.keys.map((k) => costAt(k.curve, 0));
        if (Math.max(...cs) > Math.min(...cs) * 1.05) {
          const msg = `measureK: shot ${ps.name} has segments, pass { t } for the frame being drawn`;
          if (!warned.has(msg)) {
            if (typeof opts.onWarn === 'function') warn(msg);
            else {
              warned.add(msg);
              console.warn('budget: ' + msg);
            }
          }
          return null;
        }
      }
      const keep = { shot: S.shot, ps: S.ps, t: S.t, q: S.q };
      S.shot = ps.name;
      S.ps = ps;
      S.t = t ?? ps.start;
      frozen = null;
      refreshAlloc();
      const c = fullCurveAt(ps, S.t);
      S.q = clamp(planAt(ps, S.t, 1), gmin, gmax);
      applyAll(0, true);
      const at = S.t,
        draw = (i) => render(i, at);
      await timer.probe(draw, frames);
      const a = [
        await timer.probe(draw, frames),
        await timer.probe(draw, frames),
        await timer.probe(draw, frames),
      ].sort((x, y) => x - y);
      const k = a[1] / Math.max(0.5, costAt(c, S.q));
      Object.assign(S, keep);
      S.first = true;
      refreshAlloc();
      if (k > 0 && isFinite(k)) giveK(clamp(k, T.kMin, T.kMax));
      return S.k;
    },
    get resolutionStep() {
      return S.resStep;
    },
    expectedMs(q = S.q) {
      return S.ps ? costAt(curveAt(S.ps, S.t), q) : null;
    },
    get measuredMs() {
      return S.med;
    },
    ranges() {
      const o = {};
      if (plan) for (const s of plan.shots) o[s.name] = rangeOf(s, null);
      else o[S.shot ?? 'all'] = rangeNow();
      return o;
    },
    reset() {
      reset();
      for (const c of consumers) c.applied = null;
    },
    report(o) {
      Object.assign(counters, o);
      if (o.triangles != null) S.ownTris = true;
      if (o.pages != null) S.ownPages = true;
    },
    stats() {
      const perConsumer = {};
      for (const c of consumers) perConsumer[c.name] = { q: c.applied, ms: alloc.ms(c, c.applied) };
      const res = resOf(S.ps);
      const planned = S.ps ? costAt(curveAt(S.ps, S.t), S.q) * S.k : 0;
      const m = capture || (fixed != null && !S.med) ? planned : S.med;
      const ivSum = S.iv.reduce((a, b) => a + b, 0),
        rg = rangeNow();
      for (const [hook, key, own] of [
        ['tris', 'triangles', S.ownTris],
        ['pages', 'pages', S.ownPages],
      ]) {
        if (own) continue;
        let sum = 0,
          any = false;
        for (const c of consumers)
          if (typeof c[hook] === 'function') {
            sum += +c[hook]() || 0;
            any = true;
          }
        if (any) counters[key] = sum;
      }
      return {
        ...counters,
        q: S.q,
        perConsumer,
        targetMs: targetMs - res,
        measuredMs: m,
        p95Ms: capture && S.ps ? costAt(curveAt(S.ps, S.t), S.q, 2) * S.k : S.hi,
        usedPct: (m / limitMs) * 100,
        reserveMs: res,
        state: S.state,
        k: S.k,
        fps: ivSum ? (1000 * S.iv.length) / ivSum : 0,
        missed: S.missed,
        reversals: S.reversals,
        plannedQ: S.planQ,
        cpuMs: S.cpuMed,
        moving: !!S.ps && S.ps.keys.length > 1,
        stalls: S.stalls,
        kept: capture || off || fixed != null ? 0 : held(S.ps),
        range: { upMs: rg.upMs, downMs: rg.downMs, source: rg.source },
        warnings: rg.warnings,
        resolution: {
          mode: gateMode,
          allowed: gateOpen(),
          step: S.resStep,
          steps: gated ? nSteps() : 0,
          k: S.kGate,
          factor: S.resF,
        },
      };
    },
  };
}
