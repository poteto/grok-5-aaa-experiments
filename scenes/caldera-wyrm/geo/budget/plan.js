export const sumMs = (r) => (!r ? 0 : typeof r === 'number' ? r : Object.values(r).reduce((a, v) => a + (+v || 0), 0));
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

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
