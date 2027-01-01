export function record(K, build, group = 'instinctM') {
  const list = [],
    at = K.at;
  let depth = 0;
  K.at = function (m, f) {
    if (depth || this.group !== group) return at.call(this, m, f);
    const m0 = new Map();
    for (const [k, b] of K.bufs) m0.set(k, b.n);
    const n = { r: [] };
    depth++;
    let res;
    try {
      res = at.call(this, m, () => {
        n.M = this.M.slice();
        f();
      });
    } finally {
      depth--;
    }
    let cnt = 0;
    for (const [k, b] of K.bufs) {
      const v0 = m0.get(k) || 0;
      if (b.n > v0) {
        n.r.push({ b, v0, v1: b.n });
        cnt += b.n - v0;
      }
    }
    if (cnt) {
      n.cnt = cnt;
      n.o = [n.M[3], n.M[7], n.M[11]];
      list.push(n);
    }
    return res;
  };
  try {
    build();
  } finally {
    delete K.at;
  }
  return list;
}
export function bothSides(from, to) {
  if (!from || !from.m) return;
  const n = from.n,
    v0 = to.n;
  while (v0 + 2 * n > to.cap) to.grow();
  for (let s = 0; s < 2; s++) {
    const o = v0 + s * n;
    for (const [k, w] of [
      ['P', 3],
      ['U', 2],
      ['V', 2],
      ['C', 4],
      ['W', 4],
    ])
      to[k].set(from[k].subarray(0, n * w), o * w);
    for (let i = 0; i < n * 3; i++) to.N[o * 3 + i] = s ? -from.N[i] : from.N[i];
    for (let i = 0; i < from.m; i += 3) {
      const a = o + from.I[i],
        b = o + from.I[i + 1],
        c = o + from.I[i + 2];
      if (s) to.tri(a, c, b);
      else to.tri(a, b, c);
    }
  }
  to.n += 2 * n;
  from.n = 0;
  from.m = 0;
}
