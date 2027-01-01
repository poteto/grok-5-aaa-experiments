export const RANKS = 16;

const hash = (i) => {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
};

export function dissolve(H, P, src) {
  const S = new Int8Array(src.v),
    I = src.i,
    nt = I.length / 3,
    nv = src.v.byteLength >> 5;
  const up = new Int32Array(nv);
  for (let v = 0; v < nv; v++) up[v] = v;
  const find = (a) => {
    while (up[a] !== a) {
      up[a] = up[up[a]];
      a = up[a];
    }
    return a;
  };
  let any = false;
  for (let t = 0; t < I.length; t += 3) {
    if (S[I[t] * 32 + 15] <= 0) continue;
    any = true;
    const a = find(I[t]),
      b = find(I[t + 1]);
    if (a !== b) up[Math.max(a, b)] = Math.min(a, b);
    const c = find(I[t + 2]),
      d = find(a);
    if (c !== d) up[Math.max(c, d)] = Math.min(c, d);
  }
  if (!any) return null;
  const rank = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) rank[t] = hash(find(I[t * 3]) + (src.id | 0) * 7919) & (RANKS - 1);
  const U = H.u32,
    n = H.count,
    limb = new Uint8Array(n);
  const views = P.pages.map((p) => new Int8Array(p.v));
  for (let c = 0; c < n; c++) {
    const p = P.pages[P.cpage[c]],
      V = views[P.cpage[c]],
      f = P.coff[c],
      m = U[c * 16 + 15];
    let ok = m > 0 && m / 3 < 65535;
    for (let e = f; e < f + m && ok; e += 3) if (V[p.i[e] * 32 + 15] <= 0 || p.src[e / 3] >= nt) ok = false;
    limb[c] = ok ? 1 : 0;
  }
  const bad = new Uint8Array(H.groups);
  for (let c = 0; c < n; c++)
    if (!limb[c]) {
      if (H.group[c] >= 0) bad[H.group[c]] = 1;
      if (H.pgroup[c] >= 0) bad[H.pgroup[c]] = 1;
    }
  const at = new Int32Array(n).fill(-1);
  let cnt = 0;
  for (let c = 0; c < n; c++) if (limb[c]) at[c] = cnt++ * RANKS;
  if (!cnt) return null;
  const cdf = new Uint16Array(cnt * RANKS);
  let R = new Uint8Array(512),
    TI = new Uint32Array(1536),
    TS = new Uint32Array(512),
    L = new Int32Array(1024),
    M = new Int32Array(4096).fill(-1);
  const hist = new Uint32Array(RANKS);
  for (let c = 0; c < n; c++) {
    if (at[c] < 0) continue;
    const p = P.pages[P.cpage[c]],
      f = P.coff[c] / 3,
      m = U[c * 16 + 15] / 3;
    if (m > R.length) {
      R = new Uint8Array(m * 2);
      TI = new Uint32Array(m * 6);
      TS = new Uint32Array(m * 2);
      L = new Int32Array(m * 6);
    }
    if (p.nv > M.length) M = new Int32Array(p.nv * 2).fill(-1);
    let k = 0;
    const loc = (v) => {
      if (M[v] < 0) {
        M[v] = k;
        L[k] = k;
        k++;
      }
      return M[v];
    };
    const fd = (a) => {
      while (L[a] !== a) {
        L[a] = L[L[a]];
        a = L[a];
      }
      return a;
    };
    for (let t = 0; t < m; t++) {
      const e = (f + t) * 3,
        a = fd(loc(p.i[e]));
      let b = fd(loc(p.i[e + 1]));
      if (a !== b) L[Math.max(a, b)] = Math.min(a, b);
      b = fd(loc(p.i[e + 2]));
      const d = fd(a);
      if (b !== d) L[Math.max(b, d)] = Math.min(b, d);
    }
    const low = new Map();
    for (let t = 0; t < m; t++) {
      const r = fd(M[p.i[(f + t) * 3]]),
        s = p.src[f + t],
        o = low.get(r);
      if (o === undefined || s < o) low.set(r, s);
    }
    hist.fill(0);
    for (let t = 0; t < m; t++) {
      const q = rank[low.get(fd(M[p.i[(f + t) * 3]]))];
      R[t] = q;
      hist[q]++;
    }
    for (let e = f * 3; e < (f + m) * 3; e++) M[p.i[e]] = -1;
    let acc = 0;
    for (let r = 0; r < RANKS; r++) {
      const h = hist[r];
      hist[r] = acc;
      acc += h;
      cdf[at[c] + r] = acc;
    }
    for (let t = 0; t < m; t++) {
      const w = hist[R[t]]++,
        e = (f + t) * 3;
      TI[w * 3] = p.i[e];
      TI[w * 3 + 1] = p.i[e + 1];
      TI[w * 3 + 2] = p.i[e + 2];
      TS[w] = p.src[f + t];
    }
    p.i.set(TI.subarray(0, m * 3), f * 3);
    p.src.set(TS.subarray(0, m), f);
  }
  return { at, cdf, bad };
}
