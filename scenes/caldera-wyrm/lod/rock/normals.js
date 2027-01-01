export function splitCreases(P, h, deg, degFine = deg, fineEdge = 0.12) {
  const I = h.indices,
    U = h.u32,
    F = h.data,
    nv = P.length / 3,
    nt = I.length / 3;
  const FN = new Float32Array(nt * 3),
    FA = new Float32Array(nt),
    leaf = new Uint8Array(nt);
  for (let c = 0; c < h.count; c++)
    if (F[c * 16 + 12] === 0) leaf.fill(1, U[c * 16 + 14] / 3, (U[c * 16 + 14] + U[c * 16 + 15]) / 3);
  const start = new Int32Array(nv + 1);
  for (let t = 0; t < nt; t++) {
    const t3 = t * 3,
      ia = I[t3],
      ib = I[t3 + 1],
      ic = I[t3 + 2],
      a = ia * 3,
      b = ib * 3,
      c = ic * 3;
    const pa0 = P[a],
      pa1 = P[a + 1],
      pa2 = P[a + 2];
    const ux = P[b] - pa0,
      uy = P[b + 1] - pa1,
      uz = P[b + 2] - pa2,
      vx = P[c] - pa0,
      vy = P[c + 1] - pa1,
      vz = P[c + 2] - pa2;
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      l = Math.sqrt(x * x + y * y + z * z) || 1e-12;
    FN[t3] = x / l;
    FN[t3 + 1] = y / l;
    FN[t3 + 2] = z / l;
    FA[t] = Math.sqrt(l);
    if (leaf[t]) {
      start[ia + 1]++;
      start[ib + 1]++;
      start[ic + 1]++;
    }
  }
  for (let v = 0; v < nv; v++) start[v + 1] += start[v];
  const adj = new Int32Array(start[nv]),
    adjT = new Int32Array(start[nv]),
    fill = start.slice(0, nv);
  for (let t = 0; t < nt; t++)
    if (leaf[t]) {
      const t3 = t * 3;
      let p = fill[I[t3]]++;
      adj[p] = t3;
      adjT[p] = t;
      p = fill[I[t3 + 1]]++;
      adj[p] = t3 + 1;
      adjT[p] = t;
      p = fill[I[t3 + 2]]++;
      adj[p] = t3 + 2;
      adjT[p] = t;
    }
  const cap = Math.ceil(nv * 1.6) + 1024;
  let N = new Float32Array(cap * 3),
    src = new Uint32Array(cap),
    capN = cap;
  const g0s = new Int32Array(nv + 1),
    out = new Uint32Array(I.length),
    seed = new Int32Array(16);
  const limC = Math.cos((deg * Math.PI) / 180),
    limF = Math.cos((degFine * Math.PI) / 180);
  let n = 0;
  for (let v = 0; v < nv; v++) {
    const s0 = start[v],
      s1 = start[v + 1],
      g0 = n;
    g0s[v] = g0;
    if (n + 17 > capN) {
      capN = Math.ceil(capN * 1.5);
      const a = new Float32Array(capN * 3);
      a.set(N);
      N = a;
      const b = new Uint32Array(capN);
      b.set(src);
      src = b;
    }
    if (s0 === s1) {
      src[n] = v;
      N[n * 3 + 1] = 1;
      n++;
      continue;
    }
    let best = s0,
      bestA = FA[adjT[s0]];
    for (let k = s0 + 1; k < s1; k++) {
      const fa = FA[adjT[k]];
      if (fa > bestA) {
        bestA = fa;
        best = k;
      }
    }
    if (best !== s0) {
      const tmp = adj[s0];
      adj[s0] = adj[best];
      adj[best] = tmp;
      const tmpt = adjT[s0];
      adjT[s0] = adjT[best];
      adjT[best] = tmpt;
    }
    const lim = bestA < fineEdge ? limF : limC;
    for (let k = s0; k < s1; k++) {
      const c = adj[k],
        ti = adjT[k],
        t = ti * 3,
        w = FA[ti],
        fn0 = FN[t],
        fn1 = FN[t + 1],
        fn2 = FN[t + 2];
      let g = -1,
        bd = n - g0 >= 4 ? -2 : lim;
      for (let q = g0; q < n; q++) {
        const e = seed[q - g0],
          d = FN[e] * fn0 + FN[e + 1] * fn1 + FN[e + 2] * fn2;
        if (d > bd) {
          bd = d;
          g = q;
        }
      }
      if (g < 0) {
        if (n - g0 >= 4) g = g0;
        else {
          g = n++;
          seed[g - g0] = t;
          src[g] = v;
        }
      }
      N[g * 3] += fn0 * w;
      N[g * 3 + 1] += fn1 * w;
      N[g * 3 + 2] += fn2 * w;
      out[c] = g;
    }
    for (let g = g0 * 3; g < n * 3; g += 3) {
      const x = N[g],
        y = N[g + 1],
        z = N[g + 2],
        l = Math.sqrt(x * x + y * y + z * z) || 1;
      N[g] = x / l;
      N[g + 1] = y / l;
      N[g + 2] = z / l;
    }
  }
  g0s[nv] = n;
  for (let t = 0; t < nt; t++) {
    if (leaf[t]) continue;
    const t3 = t * 3,
      fn0 = FN[t3],
      fn1 = FN[t3 + 1],
      fn2 = FN[t3 + 2];
    for (let k = 0; k < 3; k++) {
      const v = I[t3 + k],
        a = g0s[v],
        b = g0s[v + 1];
      let g = a;
      if (b - a > 1) {
        let bd = -2;
        for (let q = a; q < b; q++) {
          const q3 = q * 3,
            d = N[q3] * fn0 + N[q3 + 1] * fn1 + N[q3 + 2] * fn2;
          if (d > bd) {
            bd = d;
            g = q;
          }
        }
      }
      out[t3 + k] = g;
    }
  }
  return { n, N: N.subarray(0, n * 3), src: src.subarray(0, n), I: out };
}

export function sharpenNormals(S, h, X, k, iters = 12) {
  if (!k || !X) return;
  const nv = X.length / 4,
    I = h.indices,
    U = h.u32,
    F = h.data,
    B = new Float32Array(nv * 3);
  for (let i = 0; i < S.n; i++) {
    const v = S.src[i] * 3;
    B[v] += S.N[i * 3];
    B[v + 1] += S.N[i * 3 + 1];
    B[v + 2] += S.N[i * 3 + 2];
  }
  const t = new Uint32Array(h.sourceTriangles * 3);
  let m = 0;
  for (let c = 0; c < h.count; c++)
    if (F[c * 16 + 12] === 0)
      for (let q = U[c * 16 + 14], e = q + U[c * 16 + 15]; q < e; q += 3)
        if (X[I[q] * 4 + 2] > 0) {
          t[m++] = I[q] * 3;
          t[m++] = I[q + 1] * 3;
          t[m++] = I[q + 2] * 3;
        }
  let a = B,
    b = new Float32Array(nv * 3);
  for (let it = 0; it < iters; it++) {
    b.set(a);
    for (let q = 0; q < m; q += 3) {
      const i = t[q],
        j = t[q + 1],
        l = t[q + 2];
      const x = a[i] + a[j] + a[l],
        y = a[i + 1] + a[j + 1] + a[l + 1],
        z = a[i + 2] + a[j + 2] + a[l + 2];
      b[i] += x;
      b[i + 1] += y;
      b[i + 2] += z;
      b[j] += x;
      b[j + 1] += y;
      b[j + 2] += z;
      b[l] += x;
      b[l + 1] += y;
      b[l + 2] += z;
    }
    for (let v = 0; v < nv * 3; v += 3) {
      const x = b[v],
        y = b[v + 1],
        z = b[v + 2],
        l = Math.sqrt(x * x + y * y + z * z) || 1;
      b[v] = x / l;
      b[v + 1] = y / l;
      b[v + 2] = z / l;
    }
    const w = a;
    a = b;
    b = w;
  }
  const N = S.N;
  for (let i = 0; i < S.n; i++) {
    const v = S.src[i],
      w = X[v * 4 + 2] * k;
    if (w <= 0) continue;
    const o = i * 3,
      p = v * 3;
    const x = N[o] + (N[o] - a[p]) * w,
      y = N[o + 1] + (N[o + 1] - a[p + 1]) * w,
      z = N[o + 2] + (N[o + 2] - a[p + 2]) * w,
      l = Math.sqrt(x * x + y * y + z * z) || 1;
    N[o] = x / l;
    N[o + 1] = y / l;
    N[o + 2] = z / l;
  }
}
