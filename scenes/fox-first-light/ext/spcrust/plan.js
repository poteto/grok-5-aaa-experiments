export function sieve(D, T) {
  const B = new Uint8Array(D.length),
    H = new Uint8Array(D.length),
    dr = T.drift * 4,
    mn = T.mean * 4,
    dr3 = dr * 3,
    bg = T.big;
  for (let i = 0; i < D.length; i++) {
    const w = D[i],
      cnt = (w >> 25) & 31;
    if (!cnt) continue;
    if (w & 0xc0000000) {
      B[i] = H[i] = 1;
      continue;
    }
    const a = w & 1023,
      big = (w >> 20) & 31;
    if (a > dr || ((w >> 10) & 1023) > mn || (big >= 2 && big >= cnt * bg)) {
      B[i] = 1;
      if (a > dr3 || big >= cnt * 0.5) H[i] = 1;
    }
  }
  return [B, H];
}

export function widen(G, bad, g, h) {
  const { n, S, tx, ty, at } = G,
    N = tx * ty,
    out = [];
  const raw = [];
  for (let k = 0; k < S; k++) {
    const m = new Uint8Array(N),
      o = k * n;
    for (let i = 0; i < n; i++) if (bad[o + i]) m[at[i]] = 1;
    raw.push(m);
  }
  for (let k = 0; k < S; k++) {
    const m = raw[Math.max(0, k - h)].slice();
    for (let j = Math.max(0, k - h) + 1; j <= Math.min(S - 1, k + h); j++) {
      const r = raw[j];
      for (let i = 0; i < N; i++) m[i] |= r[i];
    }
    out.push(g > 0 ? growGrid(m, tx, ty, g) : m);
  }
  return out;
}
function growGrid(M, w, h, g) {
  if (g === 1) {
    const A = new Uint8Array(M.length),
      B = new Uint8Array(M.length);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let p = 0,
        c = M[o];
      for (let x = 0; x < w; x++) {
        const q = x + 1 < w ? M[o + x + 1] : 0;
        A[o + x] = p | c | q;
        p = c;
        c = q;
      }
    }
    for (let i = 0; i < w; i++) B[i] = A[i] | (h > 1 ? A[i + w] : 0);
    for (let i = w; i < w * (h - 1); i++) B[i] = A[i - w] | A[i] | A[i + w];
    if (h > 1) for (let i = w * (h - 1); i < w * h; i++) B[i] = A[i - w] | A[i];
    return B;
  }
  const A = new Uint8Array(M.length),
    B = new Uint8Array(M.length);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let l = -1e9;
    for (let x = 0; x < w; x++) {
      if (M[o + x]) l = x;
      if (x - l <= g) A[o + x] = 1;
    }
    l = 1e9;
    for (let x = w - 1; x >= 0; x--) {
      if (M[o + x]) l = x;
      if (l - x <= g) A[o + x] = 1;
    }
  }
  for (let x = 0; x < w; x++) {
    let l = -1e9;
    for (let y = 0; y < h; y++) {
      if (A[y * w + x]) l = y;
      if (y - l <= g) B[y * w + x] = 1;
    }
    l = 1e9;
    for (let y = h - 1; y >= 0; y--) {
      if (A[y * w + x]) l = y;
      if (l - y <= g) B[y * w + x] = 1;
    }
  }
  return B;
}

export function assign(G, W, extra, least) {
  const { n, S, at } = G,
    V = W.length,
    pick = new Uint8Array(n * S),
    use = new Uint8Array(n * V);
  const gain = new Uint16Array(n);
  for (let v = 0; v < V; v++) {
    const Wv = W[v];
    gain.fill(0);
    for (let k = 0; k < S; k++) {
      const m = Wv[k],
        x = extra && extra[k],
        o = k * n;
      for (let i = 0; i < n; i++) {
        const t = at[i];
        if (!pick[o + i] && !m[t] && !(x && x[t])) gain[i]++;
      }
    }
    const need = v ? least : 1;
    for (let i = 0; i < n; i++) if (gain[i] >= need) use[i * V + v] = 1;
    for (let k = 0; k < S; k++) {
      const m = Wv[k],
        x = extra && extra[k],
        o = k * n;
      for (let i = 0; i < n; i++) {
        const t = at[i];
        if (use[i * V + v] && !pick[o + i] && !m[t] && !(x && x[t])) pick[o + i] = v + 1;
      }
    }
  }
  return { pick, use };
}

export function shares(G, pick, wt) {
  const { n, S } = G,
    out = new Float32Array(S);
  let tot = 0;
  for (let i = 0; i < n; i++) tot += wt ? wt[i] : 1;
  for (let k = 0; k < S; k++) {
    let s = 0;
    for (let i = 0; i < n; i++) if (pick[k * n + i]) s += wt ? wt[i] : 1;
    out[k] = tot ? s / tot : 0;
  }
  return out;
}

export function despeckle(G, bad, hard, need = 2) {
  const { n, S, tx, ty, at, idx } = G,
    out = new Uint8Array(bad.length);
  for (let k = 0; k < S; k++) {
    const o = k * n;
    for (let i = 0; i < n; i++) {
      if (!bad[o + i]) continue;
      if (hard && hard[o + i]) {
        out[o + i] = 1;
        continue;
      }
      const x = at[i] % tx,
        y = (at[i] / tx) | 0;
      let c = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const X = x + dx,
            Y = y + dy;
          if (X < 0 || Y < 0 || X >= tx || Y >= ty) continue;
          const j = idx[Y * tx + X];
          if (j >= 0 && bad[o + j]) c++;
        }
      if (c >= need) out[o + i] = 1;
    }
  }
  return out;
}
