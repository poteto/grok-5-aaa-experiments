import { buildAlloc, pick, costFn, costAt, solveCurve, envelope, sumMs, curveRange } from './core.js';

const GRID = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
const rnd = (x) => Math.round(x * 1000) / 1000;

export function adaptPlan(plan, list) {
  if (!plan?.shots?.length) return plan;
  const known = new Set(plan.known || []);
  const base = sumMs(plan.reserveMs);
  const inShot = (c, n) => !Array.isArray(c.shots) || c.shots.includes(n);
  const shots = plan.shots.map((s) => {
    const here = list.filter((c) => c.kind !== 'resolution' && inShot(c, s.name));
    const added = here.filter((c) => !c.own && !known.has(c.name) && c.cost != null);
    const taken = added.flatMap((c) => c.replaces || []).filter((c) => c.cost != null && inShot(c, s.name));
    const gone = (plan.with || []).filter(
      (c) => !list.some((x) => x.name === c.name && !x.own) && c.cost != null && inShot(c, s.name),
    );
    const drift = [];
    for (const c of here) {
      const w = !c.own && known.has(c.name) && (plan.with || []).find((x) => x.name === c.name);
      if (!w || !w.cost || !c.cost || !inShot(w, s.name)) continue;
      const a = costFn(pick(w.cost, s.name)),
        b = costFn(pick(c.cost, s.name)),
        lim = (q) => Math.max(c.min ?? -1, Math.min(c.max ?? 1, q));
      const d = (q) => b(lim(q)) - b(0) - (a(lim(q)) - a(0));
      if (GRID.some((q) => Math.abs(d(q)) > 0.05)) drift.push(d);
    }
    if (!added.length && !gone.length && !drift.length) return s;
    const al = (l) =>
      buildAlloc(
        l.map((c) => ({ ...c, enabled: true })),
        s.name,
        true,
      );
    const a0 = al(added),
      g0 = al(gone),
      t0 = al(taken);
    const total = (q) => a0.total(q) - t0.total(q) - g0.total(q) + drift.reduce((m, d) => m + d(q), 0);
    const res = s.reserveMs ?? base;
    let lo = s.min ?? -1,
      hi = s.max ?? 1;
    if (added.some((c) => (c.max ?? 1) > 0)) hi = 1;
    if (added.some((c) => (c.min ?? -1) < 0)) lo = -1;
    const keys = s.keys.map((key) => {
      const c0 = key.curve,
        x0 = c0[0][0],
        x1 = c0[c0.length - 1][0];
      const qs = [...new Set([...c0.map((p) => p[0]), ...GRID.filter((q) => q >= lo && q <= hi)])].sort(
        (x, y) => x - y,
      );
      const curve = qs.map((q) => {
        const x = Math.max(x0, Math.min(x1, q)),
          d = total(q);
        return [q, rnd(Math.max(0.5, costAt(c0, x) + d)), rnd(Math.max(0.5, costAt(c0, x, 2) + d))];
      });
      return { ...key, curve };
    });
    const qs = envelope(
      keys.map((k) => k.t),
      keys.map((k) =>
        solveCurve(
          k.curve,
          (plan.targetMs ?? 15.5) - (plan.marginMs || 0),
          plan.limitMs ?? 16.7,
          res,
          1,
          lo,
          Math.max(lo, hi),
        ),
      ),
      plan.downRate ?? 0.5,
      plan.upRate ?? 0.1,
      plan.holdS ?? 0.5,
    );
    keys.forEach((k, i) => {
      k.q = Math.floor(qs[i] * 1000) / 1000;
      k.ms = rnd(costAt(k.curve, k.q));
      k.p95 = rnd(costAt(k.curve, k.q, 2));
    });
    const rg = curveRange(keys[0].curve);
    return { ...s, min: lo, max: Math.max(lo, hi), keys, range: { upMs: rnd(rg.upMs), downMs: rnd(rg.downMs) } };
  });
  return { ...plan, shots };
}

export function freeCostOf(c, name, close = 1.5) {
  if (Array.isArray(c.closeCost)) return c.closeCost;
  if (typeof c.closeCost === 'number') close = c.closeCost;
  if (c.own || (c.kind || 'geometry') !== 'geometry' || !((c.max ?? 1) > 0)) return c.cost;
  const f = costFn(pick(c.cost, name)),
    z = f(0),
    hi = c.max ?? 1,
    lo = c.min ?? -1;
  if (f(hi) - z >= close) return c.cost;
  return [
    ...(lo < 0
      ? [
          [lo, f(lo) - z],
          [lo / 2, f(lo / 2) - z],
        ]
      : []),
    [0, 0],
    [hi / 2, close / 2],
    [hi, close],
  ];
}

export function freeCurve(c0, f, list, name) {
  const a = buildAlloc(
    list.filter((c) => c.kind !== 'resolution').map((c) => ({ ...c, enabled: true })),
    name,
    true,
  );
  const z = costAt(c0, 0) * f,
    tail = Math.min(0.6, Math.max(0, costAt(c0, 0, 2) - costAt(c0, 0)));
  return GRID.map((q) => {
    const m = Math.max(0.5, z + a.total(q));
    return [q, rnd(m), rnd(m + tail)];
  });
}
