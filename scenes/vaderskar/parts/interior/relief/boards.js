const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function findBoards({ a, n, m, span, len }) {
  const st = span / n,
    d = Math.max(2, Math.round(0.012 / st));
  const dip = new Float32Array(n * m);
  for (let j = 0; j < m; j++)
    for (let i = d; i < n - d; i++) {
      const o = j * n + i,
        c = Math.min(a[o], a[o - 1], a[o + 1]);
      dip[o] = smooth(0.015, 0.05, Math.min(a[o - d], a[o + d]) - c);
    }
  const mean = (j0, j1) => {
    const p = new Float32Array(n);
    for (let j = j0; j < j1; j++) for (let i = 0; i < n; i++) p[i] += dip[j * n + i] / (j1 - j0);
    return p;
  };
  const like = (p, q) => {
    let xy = 0,
      xx = 1e-6,
      yy = 1e-6,
      mp = 0,
      mq = 0;
    for (let i = 0; i < n; i++) {
      mp += p[i] / n;
      mq += q[i] / n;
    }
    for (let i = 0; i < n; i++) {
      xy += (p[i] - mp) * (q[i] - mq);
      xx += (p[i] - mp) ** 2;
      yy += (q[i] - mq) ** 2;
    }
    return xy / Math.sqrt(xx * yy);
  };
  const w = Math.max(3, Math.round(0.6 / (len / m))),
    cuts = [0];
  if (m > 3 * w) {
    const L = new Float32Array(m).fill(1);
    for (let j = w; j <= m - w; j++) L[j] = like(mean(j - w, j), mean(j, j + w));
    for (let j = w; j <= m - w; j++) {
      if (L[j] > 0.25 || j - cuts[cuts.length - 1] < w) continue;
      let low = true;
      for (let k = Math.max(0, j - w); k <= Math.min(m - 1, j + w); k++)
        if (L[k] < L[j]) {
          low = false;
          break;
        }
      if (low) cuts.push(j);
    }
  }
  cuts.push(m);
  const gap = Math.round(0.14 / st),
    rows = Math.min(2048, Math.ceil(span / 0.002)),
    ns = cuts.length - 1,
    head = 1 + Math.ceil(ns / 4);
  const table = new Float32Array((head + ns * rows) * 4),
    joints = [];
  let strength = 0,
    id = 0;
  table[0] = ns;
  table[1] = rows;
  for (let k = 0; k < ns; k++) {
    table[4 + k] = (cuts[k + 1] / m) * len;
    const p = mean(cuts[k], cuts[k + 1]),
      cand = [];
    for (let i = 1; i < n - 1; i++) if (p[i] > 0.12 && p[i] >= p[i - 1] && p[i] > p[i + 1]) cand.push(i);
    cand.sort((x, y) => p[y] - p[x]);
    const top = cand.length ? p[cand[Math.min(cand.length - 1, 2)]] : 0,
      keep = [];
    for (const i of cand)
      if (p[i] > top * 0.35 && i > gap * 0.5 && i < n - gap * 0.5 && keep.every((q) => Math.abs(q - i) >= gap))
        keep.push(i);
    keep.sort((x, y) => x - y);
    for (const i of keep) strength += (p[i] * (cuts[k + 1] - cuts[k])) / m;
    if (keep.length < 2) continue;
    const J = keep.map((i) => (i + 0.5) * st);
    joints.push(...J);
    const ws = J.slice(1)
        .map((x, i) => x - J[i])
        .sort((x, y) => x - y),
      med = ws[ws.length >> 1];
    const E = [0];
    for (const x of [...J, span]) {
      const l = E[E.length - 1],
        parts = Math.max(1, Math.round((x - l) / med - 0.1));
      for (let q = 1; q < parts; q++) E.push(l + ((x - l) * q) / parts);
      E.push(x);
    }
    let b = 0;
    for (let i = 0; i < rows; i++) {
      const c = (i / (rows - 1)) * span;
      while (b < E.length - 2 && c > E[b + 1]) b++;
      const l = E[b],
        r = E[b + 1],
        dl = b === 0 ? 9 : c - l,
        dr = b === E.length - 2 ? 9 : r - c;
      table.set([dl < dr ? dl : -dr, id + b, (c - l) / (r - l), r - l], (head + k * rows + i) * 4);
    }
    id += E.length;
  }
  return {
    table: joints.length ? table : new Float32Array(8),
    joints,
    strength: strength / span,
    cuts: cuts.map((c) => (c / m) * len),
  };
}
