const memo = new Map();
export function schedule(n, lam, k, top = 1.6) {
  if (k >= n || n <= 0) return Array(Math.max(0, n)).fill(lam);
  const key = [n, lam, k, top].join();
  if (!memo.has(key)) memo.set(key, fitSchedule(n, lam, k, top));
  return memo.get(key);
}
function fitSchedule(n, lam, k, top) {
  const xs = [],
    tg = [];
  for (let i = 1; i <= 96; i++) {
    const x = top * (i / 96) ** 2;
    xs.push(x);
    tg.push((1 - lam * x) ** n);
  }
  const loss = (c) => {
    let s = 0;
    for (let i = 0; i < 96; i++) {
      let p = 1;
      for (let j = 0; j < k; j++) p *= 1 - c[j] * xs[i];
      const e = p - tg[i];
      s += e * e;
    }
    return s;
  };
  const rest = new Float64Array(96);
  const fit = (c) => {
    let L = loss(c),
      st = 0.4;
    for (let it = 0; it < 300 && st > 4e-3; it++) {
      let imp = false;
      for (let j = 0; j < k; j++) {
        for (let i = 0; i < 96; i++) {
          let p = 1;
          for (let q = 0; q < k; q++) if (q !== j) p *= 1 - c[q] * xs[i];
          rest[i] = p;
        }
        for (const s of [1 + st, 1 / (1 + st)]) {
          const v = Math.min(c[j] * s, n * lam);
          let l = 0;
          for (let i = 0; i < 96; i++) {
            const e = rest[i] * (1 - v * xs[i]) - tg[i];
            l += e * e;
          }
          if (l < L) {
            L = l;
            c[j] = v;
            imp = true;
          }
        }
      }
      if (!imp) st *= 0.5;
    }
    return { c, L };
  };
  const a = fit(Array.from({ length: k }, (_, j) => 2 / (top * (1 - Math.cos((Math.PI * (j + 0.5)) / k)) + 0.05)));
  const b = fit(Array(k).fill(Math.min(1.3, (n * lam) / k)));
  const c = (a.L < b.L ? a : b).c.sort((p, q) => p - q),
    o = [];
  for (let lo = 0, hi = k - 1; lo <= hi;) {
    o.push(c[lo++]);
    if (lo <= hi) o.push(c[hi--]);
  }
  return o;
}
