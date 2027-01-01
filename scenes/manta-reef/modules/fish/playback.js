const TAU = Math.PI * 2,
  HI = Math.fround(TAU),
  LO = TAU - HI,
  INV = 1 / TAU;

export function turn(x) {
  if (x >= 0 && x < 4096) {
    const k = (x * INV) | 0,
      r = x - k * HI - k * LO;
    if (r > 1e-6 && r < TAU - 1e-6) return r;
  }
  return x % TAU;
}

export function byKey(D, n, K, ch) {
  const T = new Float32Array(n * K * ch);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < K; k++) {
      const a = (i * K + k) * ch,
        b = (k * n + i) * ch;
      for (let c = 0; c < ch; c++) T[b + c] = D[a + c];
    }
  return T;
}

export function fishKeys(g, ch) {
  if (g.keys) return g.keys;
  const n = g.n,
    K = g.K,
    users = new Set();
  let D = null;
  return (g.keys = {
    get(who) {
      users.add(who);
      if (!D) {
        const T = g.D;
        D = new Float32Array(n * K * ch);
        for (let k = 0; k < K; k++)
          for (let i = 0; i < n; i++) {
            const a = (k * n + i) * ch,
              b = (i * K + k) * ch;
            for (let c = 0; c < ch; c++) D[b + c] = T[a + c];
          }
      }
      return D;
    },
    sync(i, k) {
      if (!D) return;
      const T = g.D;
      if (i !== undefined) {
        const a = (k * n + i) * ch,
          b = (i * K + k) * ch;
        for (let c = 0; c < ch; c++) T[a + c] = D[b + c];
        return;
      }
      for (let k = 0; k < K; k++)
        for (let i = 0; i < n; i++) {
          const a = (k * n + i) * ch,
            b = (i * K + k) * ch;
          for (let c = 0; c < ch; c++) T[a + c] = D[b + c];
        }
    },
    hold(who, A) {
      users.add(who);
      D = A;
    },
    drop(who) {
      users.delete(who);
      if (!users.size) D = null;
    },
  });
}
