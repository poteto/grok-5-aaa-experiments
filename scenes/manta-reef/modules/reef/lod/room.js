export function layRoom(sizes, slots, most = 4) {
  const n = sizes.length,
    order = Array.from({ length: n }, (_, k) => k).sort((a, b) => sizes[b] - sizes[a] || a - b);
  const S = order.map((k) => sizes[k]);
  const need = (a, b) => Math.min(b - a, slots),
    cost = (a, b) => need(a, b) * S[a];
  const cuts = [0],
    step = Math.max(1, Math.floor(n / 160));
  for (let i = 1; i < n; i++) if (S[i] !== S[i - 1] && (i < 48 || i - cuts[cuts.length - 1] >= step)) cuts.push(i);
  cuts.push(n);
  const m = cuts.length,
    G = Math.max(1, Math.min(most, m - 1));
  const best = Array.from({ length: G + 1 }, () => new Float64Array(m).fill(Infinity)),
    from = Array.from({ length: G + 1 }, () => new Int32Array(m));
  best[0][0] = 0;
  for (let g = 1; g <= G; g++)
    for (let j = 1; j < m; j++)
      for (let i = 0; i < j; i++) {
        const c = best[g - 1][i] + cost(cuts[i], cuts[j]);
        if (c < best[g][j]) {
          best[g][j] = c;
          from[g][j] = i;
        }
      }
  let g = 1;
  for (let q = 2; q <= G; q++) if (best[q][m - 1] < best[g][m - 1] * 0.995) g = q;
  const spans = [];
  for (let j = m - 1; g > 0; g--) {
    const i = from[g][j];
    spans.unshift([cuts[i], cuts[j]]);
    j = i;
  }
  const cls = new Uint8Array(n),
    free = [],
    held = new Float64Array(n).fill(-1);
  let total = 0;
  spans.forEach(([a, b], c) => {
    const list = [];
    for (let q = need(a, b); q > 0; q--) {
      list.push(total);
      total += S[a];
    }
    free.push(list);
    for (let r = a; r < b; r++) cls[order[r]] = c;
  });
  return {
    total,
    groups: spans.map(([a, b]) => [S[a], need(a, b)]),
    take(k) {
      return (held[k] = free[cls[k]].pop());
    },
    give(k) {
      if (held[k] >= 0) {
        free[cls[k]].push(held[k]);
        held[k] = -1;
      }
    },
  };
}
