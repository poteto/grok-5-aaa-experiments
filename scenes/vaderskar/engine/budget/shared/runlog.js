const r2 = (x) => Math.round(x * 100) / 100;

function pct(a, p) {
  if (!a.length) return 0;
  const s = a.slice().sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

export function settleTime(rows, tol = 0.05) {
  if (!rows.length) return 0;
  const end = rows[rows.length - 1].q;
  let i = rows.length - 1;
  while (i > 0 && Math.abs(rows[i - 1].q - end) <= tol) i--;
  return rows[i].t - rows[0].t;
}

export function countReversals(rows, hyst = 0.02) {
  let n = 0,
    dir = 0,
    ext = rows[0]?.q ?? 0;
  for (const { q } of rows) {
    if (dir >= 0 && q > ext && dir > 0) ext = q;
    else if (dir < 0 && q < ext) ext = q;
    else if (q - ext > hyst) {
      if (dir < 0) n++;
      dir = 1;
      ext = q;
    } else if (ext - q > hyst) {
      if (dir > 0) n++;
      dir = -1;
      ext = q;
    }
  }
  return n;
}

export function createRunLog({ limitMs = 16.7, keep = true, pauseMs = 1000 } = {}) {
  const rows = [];
  let t = 0,
    seg = 0,
    lastShot;
  function sum(rs) {
    const g = rs.map((r) => r.ms).filter((v) => v > 0),
      iv = rs.map((r) => r.iv).filter((v) => v > 0);
    const total = iv.reduce((a, b) => a + b, 0);
    const m = mean(g);
    return {
      frames: rs.length,
      meanMs: r2(m),
      p95Ms: r2(pct(g, 0.95)),
      usedPct: r2((m / limitMs) * 100),
      fps: total ? r2((1000 * iv.length) / total) : 0,
      over16: g.filter((v) => v > limitMs).length,
      over33: iv.filter((v) => v > 33).length,
      missed: rs.filter((r) => r.missed).length,
      q: r2(mean(rs.map((r) => r.q))),
      settleS: r2(settleTime(rs)),
      reversals: rs.length && rs[0].rev != null ? rs[rs.length - 1].rev - rs[0].rev : countReversals(rs),
    };
  }
  return {
    rows,
    push(b, f = {}) {
      let iv = f.frameMs ?? (f.dt != null ? f.dt * 1000 : 1000 / 60);
      const paused = !(iv > 0) || iv > pauseMs;
      if (paused) iv = 0;
      t += iv / 1000;
      const shot = f.shot ?? 'all';
      if (rows.length && (f.cut || shot !== lastShot)) seg++;
      lastShot = shot;
      const st = b.stats();
      rows.push({
        t,
        seg,
        shot,
        q: b.q,
        rev: st.reversals,
        ms: f.gpuMs ?? 0,
        iv,
        missed: paused ? false : (f.missed ?? iv > limitMs * 1.5),
      });
      if (!keep && rows.length > 100000) rows.splice(0, 50000);
    },
    summary() {
      const all = sum(rows),
        shots = {},
        segs = new Map();
      for (const r of rows) {
        (shots[r.shot] ||= []).push(r);
        if (!segs.has(r.seg)) segs.set(r.seg, []);
        segs.get(r.seg).push(r);
      }
      const ss = [...segs.values()].map(sum);
      all.settleS = r2(Math.max(0, ...ss.map((s) => s.settleS)));
      all.reversals = ss.reduce((a, s) => a + s.reversals, 0);
      for (const k in shots) shots[k] = sum(shots[k]);
      return { ...all, shots };
    },
    csv() {
      return (
        't,shot,q,ms,frameMs\n' +
        rows
          .map((r) => `${r.t.toFixed(3)},${r.shot},${r.q.toFixed(3)},${r.ms.toFixed(2)},${r.iv.toFixed(2)}`)
          .join('\n')
      );
    },
  };
}
