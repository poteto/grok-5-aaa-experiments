export function cableRun(W, E, wood = 0, farOnly = 4) {
  const F = W.frame,
    T = E.truss;
  if (!F || F.old || !F.sOf || !F.lOf || !F.uOf || !E.C || !T || !E.bents?.length) return null;
  const first = E.bents.find((b) => b.height > 0);
  if (!first) return null;
  const caps = [];
  for (const p of W.parts) {
    if (p.role !== 'cap' || p.mat !== wood || !(F.uOf(p.c) > -2.5)) continue;
    const s = F.sOf(p.c);
    if (s < first.s - 1.5 || s > T.s0 - 1) continue;
    const q = [p.o[0] + p.ax[0] * p.L, p.o[1] + p.ax[1] * p.L, p.o[2] + p.ax[2] * p.L],
      l0 = F.lOf(p.o),
      l1 = F.lOf(q);
    if (Math.abs(F.sOf(q) - F.sOf(p.o)) > Math.abs(l1 - l0)) continue;
    caps.push({ s, l0: Math.min(l0, l1), end: Math.max(l0, l1), up: F.uOf(p.c) - p.hy + 0.02, p });
  }
  caps.sort((a, b) => a.s - b.s || b.end - a.end);
  const run = [];
  for (const c of caps) {
    const q = run[run.length - 1];
    if (q && c.s - q.s < 1.5) {
      q.seg.push(c);
      q.end = Math.max(q.end, c.end);
      continue;
    }
    if (q && (c.s - q.s > 8 || run.length >= 25)) break;
    if (c.end < 1.2 && !caps.some((o) => Math.abs(o.s - c.s) < 1.5 && o.end >= 1.2)) {
      if (run.length) break;
      continue;
    }
    run.push({ s: c.s, end: c.end, seg: [c] });
  }
  if (run.length < 2) return null;
  const under = (c, l) => {
    let u = null;
    for (const g of c.seg) if (l > g.l0 + 0.08 - 1e-6 && l < g.end - 0.08 + 1e-6 && (u === null || g.up < u)) u = g.up;
    return u;
  };
  const s0 = run[0].s,
    s1 = run[run.length - 1].s,
    top = Math.max(...caps.map((c) => c.up)),
    low = Math.min(...caps.map((c) => c.up)),
    reach = Math.min(3.2, Math.max(...run.map((c) => c.end)) - 0.08);
  const own = new Set(caps.map((c) => c.p)),
    near = [],
    A = E.C(s0, 0, top),
    B = E.C(s1, 0, top),
    S = E.C(s0, 1, top);
  const len = Math.hypot(B[0] - A[0], B[2] - A[2]) || 1,
    fx = (B[0] - A[0]) / len,
    fz = (B[2] - A[2]) / len,
    rx = S[0] - A[0],
    rz = S[2] - A[2];
  for (const p of W.parts) {
    if (!(p.L > 0.25) || Math.max(p.hy, p.hz) < 0.04 || p.cl === farOnly || !p.az || own.has(p)) continue;
    const r = p.L / 2,
      x = p.c[0] - A[0],
      y = p.c[1] - A[1],
      z = p.c[2] - A[2];
    const ext = (i, j, k) =>
      Math.abs(p.ax[0] * i + p.ax[1] * j + p.ax[2] * k) * r +
      Math.abs(p.ay[0] * i + p.ay[1] * j + p.ay[2] * k) * p.hy +
      Math.abs(p.az[0] * i + p.az[1] * j + p.az[2] * k) * p.hz;
    const ey = ext(0, 1, 0);
    if (y - ey > 0.1 || y + ey < low - top - 1.6 - len * 0.03) continue;
    const l = x * rx + z * rz,
      el = ext(rx, 0, rz);
    if (l + el < 0.6 || l - el > reach + 0.6) continue;
    near.push({ p, s: s0 + x * fx + z * fz, eh: ext(fx, 0, fz) });
  }
  const hit = (list, q, m) => {
    for (const p of list) {
      const x = q[0] - p.c[0],
        y = q[1] - p.c[1],
        z = q[2] - p.c[2];
      if (
        Math.abs(x * p.ax[0] + y * p.ax[1] + z * p.ax[2]) < p.L / 2 + m &&
        Math.abs(x * p.ay[0] + y * p.ay[1] + z * p.ay[2]) < p.hy + m &&
        Math.abs(x * p.az[0] + y * p.az[1] + z * p.az[2]) < p.hz + m
      )
        return true;
    }
    return false;
  };
  const bays = run
    .slice(1)
    .map((b, i) => near.filter((o) => o.s + o.eh > run[i].s - 0.5 && o.s - o.eh < b.s + 0.5).map((o) => o.p));
  const hits = (i, l) => {
    const ua = under(run[i], l),
      ub = under(run[i + 1], l);
    if (ua === null || ub === null) return true;
    const a = E.C(run[i].s, l, ua),
      b = E.C(run[i + 1].s, l, ub),
      q = [0, 0, 0];
    for (let k = 1; k < 24; k++) {
      const u = k / 24,
        w = 4 * u * (1 - u);
      for (let j = 0; j < 3; j++) {
        const dl = (j === 0 ? 0 : j === 1 ? 0.07 : -0.07) * w,
          sag = j === 0 ? 0.52 : j === 1 ? 0.58 : 0.46;
        q[0] = a[0] + (b[0] - a[0]) * u + rx * dl;
        q[1] = a[1] + (b[1] - a[1]) * u - sag * w;
        q[2] = a[2] + (b[2] - a[2]) * u + rz * dl;
        if (hit(bays[i], q, 0.02)) return true;
      }
    }
    return false;
  };
  const base = Math.min(run[0].end - 0.08, 1.95),
    lines = [base],
    N = bays.length,
    least = Math.min(3, N);
  for (let l = base + 0.05; l <= reach + 1e-6; l += 0.05) lines.push(l);
  for (let l = base - 0.05; l > 1.0; l -= 0.05) lines.push(l);
  const enough = Math.max(least, Math.ceil(N * 0.7)),
    clear = (i, l) => {
      let n = 0;
      while (i + n < N && !hits(i + n, l)) n++;
      return n;
    };
  let best = null;
  for (let i = 0; i <= Math.min(4, N - least) && !(best && best.n >= least); i++)
    for (const l of lines) {
      const n = clear(i, l);
      if (!best || n > best.n) best = { i, l, n };
      if (n >= enough) {
        best = { i, l, n };
        break;
      }
    }
  if (best.n < least) return null;
  let l = best.l > base + 1e-6 ? Math.min(reach, best.l + 0.04) : best.l < base - 1e-6 ? best.l - 0.04 : base;
  if (l !== best.l && clear(best.i, l) < best.n) l = best.l;
  return run.slice(best.i, best.i + best.n + 1).map((c) => ({ s: c.s, p: E.C(c.s, l, under(c, l)) }));
}
