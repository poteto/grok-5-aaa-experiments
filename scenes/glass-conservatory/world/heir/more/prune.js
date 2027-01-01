export const PRUNE = [5, 1];

function runs(I, stop) {
  const out = [];
  let t = 0;
  while (t < I.length) {
    const t0 = t;
    let lo = I[t],
      hi = I[t];
    for (; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        l = Math.min(a, b, c),
        h = Math.max(a, b, c);
      if (t > t0 && (l > hi || h < lo)) break;
      if (l < lo) lo = l;
      if (h > hi) hi = h;
    }
    const r = [lo, hi + 1, t0, t];
    if (stop(r, out)) break;
    out.push(r);
  }
  return out;
}

const still = (p, v) => p.bind[v * 3] === 0 && p.bind[v * 3 + 1] === 0;
const centre = (P, v0, n) => {
  let x = 0,
    y = 0,
    z = 0;
  for (let v = v0; v < v0 + n; v++) {
    x += P[v * 3];
    y += P[v * 3 + 1];
    z += P[v * 3 + 2];
  }
  return [x / n, y / n, z / n];
};

function onLine(C, p) {
  let best = 1e9,
    at = 0;
  for (let i = 0; i < C.length - 1; i++) {
    const a = C[i],
      b = C[i + 1],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2];
    const t = Math.max(
      0,
      Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy + (p[2] - a[2]) * dz) / (dx * dx + dy * dy + dz * dz || 1)),
    );
    const d = Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t, p[2] - a[2] - dz * t);
    if (d < best) {
      best = d;
      at = (i + t) / (C.length - 1);
    }
  }
  return [best, at];
}

export function figShoots(act) {
  const bark = act?.parts?.find((p) => p.name === 'drop-bark'),
    leaf = act?.parts?.find((p) => p.name === 'drop-leaf');
  const M = act?.data?.pose;
  if (!bark?.bind || !leaf?.bind || !bark.geometry?.index || !leaf.geometry?.index || !leaf.geometry.extra || !M)
    return null;
  for (let i = 0; i < 12; i++) if (Math.abs(M[i] - (i % 5 === 0 ? 1 : 0)) > 1e-4) return null;
  const ROWS = 19,
    ring = (n) => (n === 9 * ROWS ? 9 : n === 7 * ROWS ? 7 : 0);
  const wood = runs(bark.geometry.index, (r, out) => !still(bark, r[0]) || (out.length > 0 && !ring(r[1] - r[0])));
  if (wood.length < 2 || (wood[0][1] - wood[0][0]) % 15) return null;
  const BP = bark.geometry.position,
    line = (r, w, n) => Array.from({ length: n }, (_, j) => centre(BP, r[0] + j * w, w - 1));
  const trunk = line(wood[0], 15, (wood[0][1] - wood[0][0]) / 15 - 2);
  const stems = [],
    shoots = [];
  for (const r of wood.slice(1)) {
    const C = line(r, ring(r[1] - r[0]), 17),
      s = { wood: r, line: C, leaves: [] };
    const top = shoots[shoots.length - 1],
      dt = onLine(trunk, C[0])[0],
      dp = top ? onLine(top.stems[0].line, C[0])[0] : 1e9;
    if (top && dp < dt) top.stems.push(s);
    else if (dt < 0.12) shoots.push({ stems: [s] });
    else return null;
    stems.push(s);
  }
  const LP = leaf.geometry.position,
    E = leaf.geometry.extra,
    leaves = [];
  let ok = true;
  runs(leaf.geometry.index, (r) => {
    if (!still(leaf, r[0])) return true;
    if (E[r[0] * 4] === 3) {
      if (r[1] - r[0] !== 18) {
        ok = false;
        return true;
      }
      leaves.push({ v0: r[0], v1: r[1], i0: r[2], i1: r[3], p: centre(LP, r[0], 5) });
      return false;
    }
    const l = leaves[leaves.length - 1];
    if (!l) {
      ok = false;
      return true;
    }
    l.v1 = r[1];
    l.i1 = r[3];
    return false;
  });
  if (!ok || !leaves.length) return null;
  const n = leaves.length,
    m = stems.length,
    F = stems.map((s) => leaves.map((l) => onLine(s.line, l.p)));
  const cost = (j, i) => {
    const [d, u] = F[j][i];
    return d + (u < 0.36 ? 1 : 0);
  };
  const acc = Array.from({ length: m }, () => new Float64Array(n).fill(1e9)),
    from = Array.from({ length: m }, () => new Int32Array(n));
  for (let i = 0; i < n; i++) {
    let best = i ? 1e9 : 0,
      bj = -1;
    for (let j = 0; j < m; j++) {
      let c = best + cost(j, i),
        f = bj;
      if (i > 0) {
        const k = acc[j][i - 1] + cost(j, i) + (F[j][i][1] < F[j][i - 1][1] - 0.01 ? 1 : 0);
        if (k <= c) {
          c = k;
          f = j;
        }
      }
      acc[j][i] = c;
      from[j][i] = f;
      if (i > 0 && acc[j][i - 1] < best) {
        best = acc[j][i - 1];
        bj = j;
      }
    }
  }
  let j = 0;
  for (let q = 1; q < m; q++) if (acc[q][n - 1] < acc[j][n - 1]) j = q;
  for (let i = n - 1; i >= 0; i--) {
    if (F[j][i][0] > 0.06) return null;
    stems[j].leaves.push(leaves[i]);
    j = from[j][i];
  }
  for (const s of shoots) {
    s.root = s.stems[0].line[0];
    s.tip = s.stems[0].line[16];
    s.up = onLine(trunk, s.root)[1];
  }
  return { bark, leaf, shoots, trunk };
}

export function pruneFig(engine, id, { which = PRUNE, keep = null } = {}) {
  const act = (engine?.acts || []).find((a) => a && (a.id === id || a.data?.meta?.id === id));
  if (!act?.parts || act.hrPruned) return null;
  const fig = figShoots(act);
  if (!fig || fig.shoots.length !== 6 || fig.shoots[5].up > 0.1 || fig.shoots[4].up < 0.9) return { shoots: 0 };
  const cut = new Map([
    [fig.bark, []],
    [fig.leaf, []],
  ]);
  let n = 0,
    tris = 0;
  for (const k of which) {
    const s = fig.shoots[k];
    if (!s) continue;
    const spans = s.stems.flatMap((q) => [
      [fig.bark, q.wood[0], q.wood[1], q.wood[2], q.wood[3]],
      ...q.leaves.map((l) => [fig.leaf, l.v0, l.v1, l.i0, l.i1]),
    ]);
    if (
      keep &&
      spans.some(([p, v0, v1]) => {
        const P = p.geometry.position;
        for (let v = v0; v < v1; v += 2) if (keep(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])) return true;
        return false;
      })
    )
      continue;
    for (const [p, , , i0, i1] of spans) {
      cut.get(p).push([i0, i1]);
      tris += (i1 - i0) / 3;
    }
    n++;
  }
  if (!n) return { shoots: 0 };
  act.hrPruned = true;
  act.parts = act.parts.map((p) => {
    const S = cut.get(p);
    if (!S?.length) return p;
    S.sort((a, b) => a[0] - b[0]);
    const I = p.geometry.index,
      J = new I.constructor(I.length - S.reduce((a, s) => a + s[1] - s[0], 0));
    let o = 0,
      at = 0;
    for (const [a, b] of S) {
      J.set(I.subarray(at, a), o);
      o += a - at;
      at = b;
    }
    J.set(I.subarray(at), o);
    return { ...p, geometry: { ...p.geometry, index: J } };
  });
  return { shoots: n, tris };
}
