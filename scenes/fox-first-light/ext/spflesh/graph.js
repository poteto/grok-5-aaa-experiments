const words = (a) => (a instanceof Uint32Array ? a : new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2));

export function readGraph(G, cap, L, K) {
  const m = G.m,
    U = words(G.nodes),
    S = 4 * L.NR;
  if (!(m > 0) || U.length < S * m || !G.edges || !G.map) throw new Error('anchor: graph layout');
  const F = new Float32Array(U.buffer, U.byteOffset, U.length),
    E = words(G.edges);
  const st = new Int32Array(m + 1),
    deg = new Int32Array(m),
    first = new Uint32Array(m),
    pin = new Uint8Array(m),
    bi = new Uint8Array(4 * m),
    bw = new Float32Array(4 * m),
    X = new Float32Array(3 * m);
  let NB = G.NB || 0;
  for (let i = 0; i < m; i++) {
    const o = S * i;
    deg[i] = U[o + L.count];
    first[i] = U[o + L.start];
    if (deg[i] > 0xffff || first[i] + Math.min(cap, deg[i]) > E.length) throw new Error('anchor: edge range');
    st[i + 1] = st[i] + Math.min(cap, deg[i]);
    pin[i] = L.pin === undefined || F[o + L.pin] > 0 ? 0 : 1;
    if (!K) continue;
    for (let k = 0; k < 4; k++) {
      bi[4 * i + k] = (U[o + K.b] >>> (8 * k)) & 255;
      bw[4 * i + k] = F[o + K.w + k];
      if (bw[4 * i + k] > 0 && bi[4 * i + k] >= NB) {
        if (G.NB) throw new Error('anchor: bone');
        NB = bi[4 * i + k] + 1;
      }
    }
    for (let k = 0; k < 3; k++) X[3 * i + k] = F[o + K.X + k];
  }
  const nb = new Int32Array(st[m]);
  for (let i = 0; i < m; i++)
    for (let e = st[i]; e < st[i + 1]; e++) {
      const j = E[first[i] + e - st[i]];
      if (j >= m) throw new Error('anchor: edge');
      nb[e] = j;
    }
  return { m, S, NB, nodes: U, F, edges: E, map: words(G.map), st, nb, deg, first, pin, bi, bw, X };
}

export function bakeSkin(g, it, lam, { keep = 12, thr = 1.5e-4 } = {}) {
  const { m, st, nb, deg, pin, bi, bw, X, NB } = g;
  const cntB = new Int32Array(NB + 1);
  for (let i = 0; i < 4 * m; i++) if (bw[i] > 0) cntB[bi[i] + 1]++;
  for (let b = 0; b < NB; b++) cntB[b + 1] += cntB[b];
  const byB = new Int32Array(cntB[NB]),
    fill = cntB.slice(0, NB);
  for (let i = 0; i < 4 * m; i++) if (bw[i] > 0) byB[fill[bi[i]]++] = i >> 2;
  const loc = new Int32Array(m).fill(-1),
    reg = new Int32Array(m),
    dist = new Int32Array(m),
    ls = new Int32Array(m + 1),
    ln = new Int32Array(nb.length),
    inv = new Float32Array(m);
  let A = new Float32Array(4 * m),
    B = new Float32Array(4 * m);
  let cap = 6 * m,
    tot = 0,
    rN = new Int32Array(cap),
    rB = new Uint8Array(cap),
    rC = new Float32Array(4 * cap);
  const lim = new Int32Array(it + 2),
    keepA = 1 - lam;
  for (let b = 0; b < NB; b++) {
    if (cntB[b] === cntB[b + 1]) continue;
    let n = 0;
    for (let k = cntB[b]; k < cntB[b + 1]; k++) {
      const i = byB[k];
      if (loc[i] < 0) {
        loc[i] = n;
        dist[n] = 0;
        reg[n++] = i;
      }
    }
    const n0 = n;
    for (let q = 0; q < n; q++) {
      if (dist[q] >= it) break;
      const i = reg[q];
      for (let e = st[i]; e < st[i + 1]; e++) {
        const j = nb[e];
        if (loc[j] < 0 && !pin[j]) {
          loc[j] = n;
          dist[n] = dist[q] + 1;
          reg[n++] = j;
        }
      }
    }
    A.fill(0, 0, 4 * n);
    for (let q = 0; q < n0; q++) {
      const i = reg[q];
      let w = 0;
      for (let k = 0; k < 4; k++) if (bi[4 * i + k] === b && bw[4 * i + k] > 0) w += bw[4 * i + k];
      A[4 * q] = w * X[3 * i];
      A[4 * q + 1] = w * X[3 * i + 1];
      A[4 * q + 2] = w * X[3 * i + 2];
      A[4 * q + 3] = w;
    }
    ls[0] = 0;
    for (let q = 0; q < n; q++) {
      const i = reg[q];
      let e2 = ls[q];
      if (!pin[i] && deg[i]) {
        inv[q] = lam / deg[i];
        for (let e = st[i]; e < st[i + 1]; e++) {
          const j = loc[nb[e]];
          if (j >= 0) ln[e2++] = 4 * j;
        }
      } else inv[q] = 0;
      ls[q + 1] = e2;
    }
    for (let d = 0, q = 0; d <= it; d++) {
      while (q < n && dist[q] <= d) q++;
      lim[d] = q;
    }
    for (let t = 0; t < it; t++) {
      const L = lim[t + 1],
        L0 = lim[t];
      A.fill(0, 4 * L0, 4 * lim[Math.min(t + 2, it)]);
      for (let q = 0; q < L; q++) {
        const o = 4 * q,
          f = inv[q];
        if (f === 0) {
          B[o] = A[o];
          B[o + 1] = A[o + 1];
          B[o + 2] = A[o + 2];
          B[o + 3] = A[o + 3];
          continue;
        }
        let x = 0,
          y = 0,
          z = 0,
          w = 0;
        for (let e = ls[q], e1 = ls[q + 1]; e < e1; e++) {
          const p = ln[e];
          x += A[p];
          y += A[p + 1];
          z += A[p + 2];
          w += A[p + 3];
        }
        B[o] = keepA * A[o] + f * x;
        B[o + 1] = keepA * A[o + 1] + f * y;
        B[o + 2] = keepA * A[o + 2] + f * z;
        B[o + 3] = keepA * A[o + 3] + f * w;
      }
      const T = A;
      A = B;
      B = T;
    }
    if (tot + n > cap) {
      cap = Math.max(2 * cap, tot + n);
      const a = new Int32Array(cap);
      a.set(rN);
      rN = a;
      const c = new Uint8Array(cap);
      c.set(rB);
      rB = c;
      const d = new Float32Array(4 * cap);
      d.set(rC);
      rC = d;
    }
    for (let q = 0; q < n; q++) {
      const i = reg[q];
      loc[i] = -1;
      if (pin[i] || !(A[4 * q + 3] > 0)) continue;
      rN[tot] = i;
      rB[tot] = b;
      rC[4 * tot] = A[4 * q];
      rC[4 * tot + 1] = A[4 * q + 1];
      rC[4 * tot + 2] = A[4 * q + 2];
      rC[4 * tot + 3] = A[4 * q + 3];
      tot++;
    }
  }
  const s0 = new Int32Array(m + 1);
  for (let k = 0; k < tot; k++) s0[rN[k] + 1]++;
  for (let i = 0; i < m; i++) s0[i + 1] += s0[i];
  const at = s0.slice(0, m),
    idx = new Int32Array(tot);
  for (let k = 0; k < tot; k++) idx[at[rN[k]]++] = k;
  const start = new Uint32Array(m + 1),
    bone = new Uint8Array(tot),
    c = new Float32Array(4 * tot);
  let w = 0;
  for (let i = 0; i < m; i++) {
    const a = s0[i],
      e = s0[i + 1];
    for (let k = a + 1; k < e; k++) {
      const v = idx[k];
      let j = k - 1;
      while (j >= a && rC[4 * idx[j] + 3] < rC[4 * v + 3]) {
        idx[j + 1] = idx[j];
        j--;
      }
      idx[j + 1] = v;
    }
    const first = w;
    for (let k = a; k < e; k++) {
      const r = idx[k];
      if (k - a < keep && (k === a || rC[4 * r + 3] >= thr)) {
        bone[w] = rB[r];
        for (let d = 0; d < 4; d++) c[4 * w + d] = rC[4 * r + d];
        w++;
      } else for (let d = 0; d < 4; d++) c[4 * first + d] += rC[4 * r + d];
    }
    start[i + 1] = w;
  }
  return { start, bone: bone.subarray(0, w), c: c.subarray(0, 4 * w) };
}
