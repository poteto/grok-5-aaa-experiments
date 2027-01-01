export const sumMs = (r) => (!r ? 0 : typeof r === 'number' ? r : Object.values(r).reduce((a, v) => a + (+v || 0), 0));
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const r3 = (x) => Math.round(x * 1000) / 1000;
const r2 = (x) => Math.round(x * 100) / 100;

export function makeCurve(samples) {
  const c = samples
    .map((s) =>
      Array.isArray(s)
        ? [+s[0], +s[1], s[2] == null ? +s[1] : Math.max(+s[1], +s[2])]
        : [+s.q, +(s.ms ?? s.meanMs), Math.max(+(s.ms ?? s.meanMs), +(s.p95 ?? s.p95Ms ?? 0))],
    )
    .filter((s) => isFinite(s[0]) && isFinite(s[1]))
    .sort((a, b) => a[0] - b[0]);
  if (!c.length) throw new Error('budget: empty cost curve');
  for (const j of [1, 2]) {
    const blocks = [];
    for (const s of c) {
      blocks.push({ v: s[j], n: 1 });
      while (blocks.length > 1 && blocks[blocks.length - 2].v > blocks[blocks.length - 1].v) {
        const b = blocks.pop(),
          a = blocks[blocks.length - 1];
        a.v = (a.v * a.n + b.v * b.n) / (a.n + b.n);
        a.n += b.n;
      }
    }
    let i = 0;
    for (const b of blocks) for (let n = 0; n < b.n; n++) c[i++][j] = b.v;
  }
  for (const s of c) s[2] = Math.max(s[1], s[2]);
  return c;
}

export function costAt(c, q, j = 1) {
  const n = c.length;
  if (n === 1) return c[0][j];
  let i = 1;
  while (i < n - 1 && c[i][0] < q) i++;
  const a = c[i - 1],
    b = c[i],
    d = b[0] - a[0];
  if (d <= 0) return b[j];
  return Math.max(0, a[j] + ((b[j] - a[j]) * (q - a[0])) / d);
}

export function slopeAt(c, q) {
  if (c.length < 2) return 0;
  const lo = c[0][0],
    hi = c[c.length - 1][0];
  const x = clamp(q, lo + 0.05, Math.max(lo + 0.05, hi - 0.05));
  return (costAt(c, x + 0.05) - costAt(c, x - 0.05)) / 0.1;
}

function highest(c, lim, j, lo, hi) {
  if (costAt(c, hi, j) <= lim) return hi;
  if (costAt(c, lo, j) > lim) return lo;
  let a = lo,
    b = hi;
  for (let i = 0; i < 30; i++) {
    const m = (a + b) / 2;
    if (costAt(c, m, j) <= lim) a = m;
    else b = m;
  }
  return a;
}

export function solveCurve(c, targetMs, limitMs, reserve, k, lo, hi) {
  return Math.min(highest(c, (targetMs - reserve) / k, 1, lo, hi), highest(c, (limitMs - reserve) / k, 2, lo, hi));
}

export function solveQ(samples, { targetMs = 15.5, limitMs = 16.7, reserveMs = 0, k = 1, min, max } = {}) {
  const c = makeCurve(samples);
  const lo = min ?? c[0][0],
    hi = max ?? c[c.length - 1][0];
  const q = solveCurve(c, targetMs, limitMs, sumMs(reserveMs), k, lo, hi);
  return {
    q,
    ms: costAt(c, q) * k,
    p95: costAt(c, q, 2) * k,
    fits: costAt(c, q) * k <= targetMs - sumMs(reserveMs) + 1e-6,
  };
}

export function envelope(ts, qs, downRate = 0.5, upRate = 0.1, holdS = 0.5) {
  const n = qs.length;
  if (n < 2) return qs;
  const src = qs.slice();
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n && ts[j] - ts[i] <= holdS + 1e-9; j++) src[i] = Math.min(src[i], qs[j]);
  for (let i = 0; i < n; i++) qs[i] = src[i];
  for (let i = n - 2; i >= 0; i--) qs[i] = Math.min(qs[i], qs[i + 1] + downRate * (ts[i + 1] - ts[i]));
  for (let i = 1; i < n; i++) qs[i] = Math.min(qs[i], qs[i - 1] + upRate * (ts[i] - ts[i - 1]));
  return qs;
}

export function planBudget({
  targetMs = 15.5,
  limitMs = 16.7,
  reserveMs = 0,
  shots = [],
  min,
  max,
  downRate = 0.5,
  upRate = 0.1,
  holdS = 0.5,
  marginMs = 0,
  minRangeMs = 1,
  warn = false,
} = {}) {
  const warnings = [];
  const reserve = sumMs(reserveMs);
  let clock = 0;
  const out = shots.map((s, i) => {
    const segs = (s.segments || [{ t: s.start ?? clock, samples: s.samples }])
      .map((g) => ({ t: g.t ?? s.start ?? clock, c: makeCurve(g.samples) }))
      .sort((a, b) => a.t - b.t);
    if (s.segments && s.start > 0 && segs[0].t < s.start - 1e-6) for (const g of segs) g.t += s.start;
    const start = s.start ?? segs[0].t ?? clock;
    const end = s.end ?? shots[i + 1]?.start ?? segs[segs.length - 1].t + 0.5;
    clock = end;
    const res = s.reserveMs != null ? sumMs(s.reserveMs) : reserve;
    const lo = s.min ?? min ?? Math.max(...segs.map((g) => g.c[0][0]));
    const hi = s.max ?? max ?? Math.min(...segs.map((g) => g.c[g.c.length - 1][0]));
    const qs = segs.map((g) => solveCurve(g.c, targetMs - marginMs, limitMs, res, 1, lo, Math.max(lo, hi)));
    envelope(
      segs.map((g) => g.t),
      qs,
      downRate,
      upRate,
      holdS,
    );
    const shot = {
      name: s.name ?? String(i),
      start,
      end,
      min: lo,
      max: Math.max(lo, hi),
      keys: segs.map((g, j) => ({
        t: r3(g.t),
        q: Math.floor(qs[j] * 1000) / 1000,
        ms: r2(costAt(g.c, qs[j])),
        p95: r2(costAt(g.c, qs[j], 2)),
        curve: g.c.map((p) => [r3(p[0]), r2(p[1]), r2(p[2])]),
      })),
    };
    if (s.reserveMs != null) shot.reserveMs = res;
    if (s.keep != null) shot.keep = !!s.keep;
    const rs = segs.map((g) => curveRange(g.c));
    shot.range = {
      upMs: r2(rs.reduce((a, r) => a + r.upMs, 0) / rs.length),
      downMs: r2(rs.reduce((a, r) => a + r.downMs, 0) / rs.length),
    };
    warnings.push(
      ...rangeWarnings({ upMs: shot.range.upMs, downMs: lo < 0 ? shot.range.downMs : Infinity }, minRangeMs, shot.name),
    );
    return shot;
  });
  if (warn) for (const w of warnings) (typeof warn === 'function' ? warn : console.warn)('budget: ' + w);
  return {
    version: 1,
    targetMs,
    limitMs,
    reserveMs: reserve,
    downRate,
    upRate,
    holdS,
    marginMs,
    resolution: 'full',
    warnings,
    shots: out,
  };
}

export async function measureShot(
  render,
  { qs = [-1, -0.5, 0, 0.5, 1], frames = 30, warmup = 6, batch = 1, done, rounds } = {},
) {
  const batched = batch > 1 && done;
  const R = rounds ?? (batched ? 3 : 1);
  const per = Math.max(batched ? batch : 1, Math.ceil(frames / R));
  const all = qs.map(() => []);
  for (let r = 0; r < R; r++)
    for (let n = 0; n < qs.length; n++) {
      const q = qs[n],
        ts = all[n];
      const w = r === 0 ? warmup : Math.min(warmup, 2);
      for (let i = 0; i < w; i++) await render(q, i, true);
      if (done) await done();
      if (batched) {
        for (let i = 0; i < per; i += batch) {
          const t0 = performance.now();
          for (let j = 0; j < batch; j++) render(q, i + j, false);
          await done();
          ts.push((performance.now() - t0) / batch);
        }
      } else {
        for (let i = 0; i < per; i++) {
          const t0 = performance.now();
          const v = await render(q, i, true);
          if (done) await done();
          ts.push(typeof v === 'number' ? v : performance.now() - t0);
        }
      }
    }
  return qs.map((q, n) => {
    const ts = all[n].sort((a, b) => a - b),
      L = ts.length;
    if (batched && L >= 3) {
      const med = L % 2 ? ts[L >> 1] : (ts[L / 2 - 1] + ts[L / 2]) / 2;
      const kept = ts.filter((v) => v < med * 1.25 + 0.5);
      const mean = kept.reduce((a, b) => a + b, 0) / kept.length;
      return [q, r2(mean), r2(kept[Math.min(kept.length - 1, Math.floor(kept.length * 0.9))])];
    }
    const cut = L >= 10 ? ts.slice(0, Math.ceil(L * 0.97)) : ts;
    return [q, r2(cut.reduce((a, b) => a + b, 0) / cut.length), r2(ts[Math.min(L - 1, Math.floor(L * 0.95))])];
  });
}

export function curveRange(c, lo = c[0][0], hi = c[c.length - 1][0]) {
  const at = costAt(c, 0);
  return { upMs: Math.max(0, costAt(c, Math.max(0, hi)) - at), downMs: Math.max(0, at - costAt(c, Math.min(0, lo))) };
}

export function rangeWarnings(r, minMs = 1, where = '') {
  const w = [],
    at = where !== '' && where != null ? `${where}: ` : '';
  if (r.upMs < minMs) w.push(`${at}q controls only ${r.upMs.toFixed(2)} ms above 0`);
  if (r.downMs < minMs) w.push(`${at}q controls only ${r.downMs.toFixed(2)} ms below 0`);
  return w;
}
