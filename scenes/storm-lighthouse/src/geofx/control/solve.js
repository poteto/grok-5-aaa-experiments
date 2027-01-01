export const TARGET = 15.5,
  LIMIT = 16.7;

export const RESERVE = { gi: 0, giHeavy: 0, physics: 0 };

export const MARGIN = 0.5;

export const SHAPE = { downRate: 0.45, upRate: 0.3, holdS: 0.5 };

export const PEAK = 0.5;

export const ROOM = 0.9;
export const CLOSE = 'close',
  CLOSE_AT = 1000,
  CLOSE_SPAN = 100;

const r3 = (x) => Math.round(x * 1000) / 1000;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const total = (r) => (typeof r === 'number' ? r : Object.values(r || {}).reduce((a, b) => a + (+b || 0), 0));

export function curveAt(c, q, i = 1) {
  const v = (s) => s[i] ?? s[1];
  if (q <= c[0][0]) return v(c[0]);
  for (let j = 1; j < c.length; j++)
    if (q <= c[j][0]) {
      const a = c[j - 1],
        b = c[j];
      return v(a) + ((v(b) - v(a)) * (q - a[0])) / (b[0] - a[0] || 1);
    }
  return v(c[c.length - 1]);
}

export const spare = (ms, p95, target = TARGET, limit = LIMIT) => Math.max(0, Math.min(target - ms, limit - p95));

export function reserves(shots, R = RESERVE, target = TARGET, limit = LIMIT) {
  const D = shots.reduce((a, s) => a + (s.dur || 1), 0) || 1;
  const mean = shots.reduce((a, s) => a + s.ms * (s.dur || 1), 0) / D;
  const sp = shots.map((s) => spare(s.ms, s.p95, target, limit));
  const lo = Math.min(...sp),
    hi = Math.max(lo + 0.1, target - mean);
  const one = (x) => {
    let gi = R.giHeavy + (R.gi - R.giHeavy) * clamp((x - lo) / (hi - lo), 0, 1),
      physics = R.physics;
    const all = gi + physics;
    if (all > x && all > 0) {
      gi *= x / all;
      physics *= x / all;
    }
    return { gi: r3(gi), physics: r3(physics) };
  };
  return {
    shots: Object.fromEntries(shots.map((s, i) => [s.name, one(sp[i])])),
    at: one,
    mean: { gi: R.gi, physics: R.physics },
  };
}

export function fit(c, reserve = 0, { target = TARGET, limit = LIMIT, min = -1, max = 1, k = 1 } = {}) {
  const R = total(reserve),
    over = (q) => Math.max(curveAt(c, q, 1) * k - (target - R), curveAt(c, q, 2) * k - (limit - R));
  const lo = Math.max(min, c[0][0]),
    hi = Math.min(max, c[c.length - 1][0]);
  if (over(lo) > 0) return lo;
  let a = lo;
  for (const q of [...c.map((s) => s[0]).filter((q) => q > lo && q < hi), hi]) {
    if (over(q) > 0) {
      let b = q;
      for (let i = 0; i < 24; i++) {
        const m = (a + b) / 2;
        if (over(m) > 0) b = m;
        else a = m;
      }
      return Math.floor(a * 1000) / 1000;
    }
    a = q;
  }
  return hi;
}

export function ladder(views, n = 9) {
  const V = views.slice().sort((a, b) => curveAt(a.samples, 0) - curveAt(b.samples, 0));
  const lo = curveAt(V[0].samples, 0),
    hi = Math.max(lo + 0.5, curveAt(V[V.length - 1].samples, 0));
  const keys = [];
  for (let i = 0; i < n; i++) {
    const x = lo + ((hi - lo) * i) / (n - 1),
      c = V[0].samples.map((s) => [s[0], 0, 0]);
    let j = 0;
    while (j < V.length - 2 && curveAt(V[j + 1].samples, 0) < x) j++;
    const A = V[j].samples,
      B = V[Math.min(j + 1, V.length - 1)].samples,
      a = curveAt(A, 0),
      b = curveAt(B, 0),
      u = clamp((x - a) / (b - a || 1), 0, 1);
    c.forEach((s, m) => {
      s[1] = r3(A[m][1] + (B[m][1] - A[m][1]) * u);
      s[2] = r3(A[m][2] + (B[m][2] - A[m][2]) * u);
    });
    keys.push({ t: CLOSE_AT + (CLOSE_SPAN * i) / (n - 1), samples: c });
  }
  return { lo: r3(lo), hi: r3(hi), keys };
}
export const ladderAt = (L, ms) => CLOSE_AT + CLOSE_SPAN * clamp((ms - L.lo) / (L.hi - L.lo), 0, 1);

export function wholeShot(shot, input, planBudget, peak = PEAK) {
  const R = total(shot.reserveMs ?? input.reserveMs),
    goal = input.targetMs - R - (input.marginMs || 0);
  peak = Math.max(0, Math.min(peak, LIMIT - ROOM - goal));
  const at = (a) => planBudget({ ...input, targetMs: input.targetMs + a, shots: [shot] }).shots[0];
  const meanOf = (p) => p.keys.reduce((x, k, i) => x + curveAt(k.curve, k.q) * span(p, i), 0) / (p.end - p.start || 1);
  const span = (p, i) => (i + 1 < p.keys.length ? p.keys[i + 1].t : p.end) - (i ? p.keys[i].t : p.start);
  let best = at(peak);
  if (meanOf(best) <= goal) return best;
  let lo = 0,
    hi = peak;
  best = at(0);
  if (meanOf(best) > goal) return best;
  for (let i = 0; i < 7; i++) {
    const m = (lo + hi) / 2,
      p = at(m);
    if (meanOf(p) <= goal) {
      lo = m;
      best = p;
    } else hi = m;
  }
  return best;
}

export function trackAt(track, t) {
  let i = 0;
  while (i < track.length - 2 && track[i + 1][0] <= t) i++;
  const a = track[i],
    b = track[i + 1] || a,
    u = b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0]), 0, 1) : 0;
  return a[1] + (b[1] - a[1]) * u;
}
function withTrack(p, track) {
  return {
    ...p,
    keys: p.keys.map((k) => {
      const q = r3(trackAt(track, k.t));
      return { ...k, q, ms: r3(curveAt(k.curve, q)), p95: r3(curveAt(k.curve, q, 2)) };
    }),
  };
}

function cap(p, max) {
  if (!(max < 1)) return p;
  p.capped = true;
  p.max = max;
  for (const k of p.keys)
    if (k.q > max) {
      k.q = max;
      k.ms = r3(curveAt(k.curve, max));
      k.p95 = r3(curveAt(k.curve, max, 2));
    }
  return p;
}
const quiet = (plan) => {
  const names = plan.shots.filter((p) => p.capped).map((p) => p.name + ': ');
  plan.warnings = (plan.warnings || []).filter((w) => !(w.endsWith('above 0') && names.some((n) => w.startsWith(n))));
  return plan;
};

export function build(
  data,
  planBudget,
  { lift = false, reserve = data.reserve || RESERVE, min = data.min ?? 0, max = 1, live = false } = {},
) {
  const target = data.targetMs ?? TARGET,
    limit = data.limitMs ?? LIMIT;
  const stat = data.shots.map((s) => {
    const m = s.segments.map((g) => curveAt(g.samples, 0)),
      p = s.segments.map((g) => curveAt(g.samples, 0, 2)).sort((a, b) => a - b);
    return {
      name: s.name,
      dur: s.end - s.start,
      ms: s.ms ?? m.reduce((a, b) => a + b, 0) / m.length,
      p95: s.p95 ?? p[Math.min(p.length - 1, Math.floor(p.length * 0.9))],
    };
  });
  const R = reserves(stat, reserve, target, limit),
    none = { gi: 0, physics: 0 };
  const floor = (f) => (live ? -1 : (f ?? min));
  const shots = data.shots.map((s) => ({
    name: s.name,
    start: s.start,
    end: s.end,
    segments: s.segments,
    reserveMs: lift ? none : R.shots[s.name],
    min: floor(s.min),
    max: Math.min(max, s.max ?? 1),
  }));
  const margin = data.marginMs ?? MARGIN;
  const input = {
    targetMs: target,
    limitMs: limit,
    reserveMs: lift ? none : R.mean,
    shots,
    marginMs: margin,
    ...SHAPE,
    ...(data.shape || {}),
  };
  const plan = planBudget(input);
  if (!live && data.whole !== false) {
    plan.shots = plan.shots.map((p, i) => {
      const rec = data.shots[i].live;
      const one = wholeShot(shots[i], { ...input, limitMs: limit - margin / 2 }, planBudget, data.peakMs ?? PEAK);
      return rec && !lift ? withTrack(one, rec) : one;
    });
  }
  if (!live) plan.shots = plan.shots.map((p) => ({ ...p, keep: true, min: -1 }));
  plan.shots.forEach((p, i) => cap(p, data.shots[i].max));
  let L = null,
    closeRes = null;
  if (data.close?.views?.length) {
    L = ladder(data.close.views);
    const mid = L.keys[L.keys.length >> 1].samples;
    closeRes = lift ? none : R.at(spare(curveAt(mid, 0), curveAt(mid, 0, 2), target, limit));
    const shot = {
      name: CLOSE,
      start: CLOSE_AT,
      end: CLOSE_AT + CLOSE_SPAN + 1,
      segments: L.keys,
      reserveMs: closeRes,
      min: floor(data.closeMin),
      max: Math.min(max, data.closeMax ?? 1),
    };
    const one = planBudget({ ...input, shots: [shot], downRate: 1e9, upRate: 1e9, holdS: 0 }).shots[0];
    plan.shots = [...plan.shots, cap(one, data.closeMax)];
  }
  quiet(plan);
  return {
    plan,
    ladder: L && { lo: L.lo, hi: L.hi },
    reserves: R.shots,
    closeRes,
    closeMin: floor(data.closeMin),
    closeMax: Math.min(max, data.closeMax ?? 1),
    input,
  };
}

export function heldPlan(b, samples, planBudget) {
  const one = cap(
    planBudget({
      ...b.input,
      shots: [
        {
          name: CLOSE,
          start: CLOSE_AT,
          end: CLOSE_AT + CLOSE_SPAN + 1,
          samples,
          reserveMs: b.closeRes,
          min: b.closeMin,
          max: b.closeMax ?? 1,
        },
      ],
    }).shots[0],
    b.closeMax,
  );
  return { ...b.plan, shots: [...b.plan.shots.filter((s) => s.name !== CLOSE), one] };
}

export function roamPlan(b, samples, planBudget, n = 9) {
  const c0 = curveAt(samples, 0),
    lo = Math.min(c0, b.ladder?.lo ?? c0) - 1.5,
    hi = Math.max(c0, b.ladder?.hi ?? c0) + 3;
  const keys = [];
  for (let i = 0; i < n; i++) {
    const d = lo + ((hi - lo) * i) / (n - 1) - c0;
    keys.push({
      t: CLOSE_AT + (CLOSE_SPAN * i) / (n - 1),
      samples: samples.map((s) => [s[0], r3(Math.max(1, s[1] + d)), r3(Math.max(1, (s[2] ?? s[1]) + d))]),
    });
  }
  const one = cap(
    planBudget({
      ...b.input,
      shots: [
        {
          name: CLOSE,
          start: CLOSE_AT,
          end: CLOSE_AT + CLOSE_SPAN + 1,
          segments: keys,
          reserveMs: b.closeRes,
          min: b.closeMin,
          max: b.closeMax ?? 1,
        },
      ],
      downRate: 1e9,
      upRate: 1e9,
      holdS: 0,
    }).shots[0],
    b.closeMax,
  );
  return { plan: { ...b.plan, shots: [...b.plan.shots.filter((s) => s.name !== CLOSE), one] }, ladder: { lo, hi } };
}

export function planned(shot, t) {
  const K = shot.keys;
  let i = 0;
  while (i < K.length - 1 && K[i + 1].t <= t) i++;
  const a = K[i],
    b = K[i + 1];
  if (!b || t <= a.t) return { q: a.q, ms: curveAt(a.curve, a.q) };
  const u = (t - a.t) / (b.t - a.t || 1),
    q = a.q + (b.q - a.q) * u;
  return { q, ms: curveAt(a.curve, q) * (1 - u) + curveAt(b.curve, q) * u };
}

export function viewQ(b, samples, dq = 0) {
  const I = b.input,
    q = fit(samples, b.closeRes, {
      target: I.targetMs - (I.marginMs || 0),
      limit: I.limitMs - (I.marginMs || 0) / 2,
      min: b.closeMin,
      max: b.closeMax ?? 1,
    });
  return r3(clamp(q + dq, b.closeMin, b.closeMax ?? 1));
}
