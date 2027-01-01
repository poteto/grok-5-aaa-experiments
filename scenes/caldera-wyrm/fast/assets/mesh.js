export const MCTX = 320 + 24 * 24;
const C_I = 0,
  C_P = 256,
  C_A = 320;

export function indices(C, I, nv, ctx) {
  const E = C.enc,
    ni = I.length;
  const D = 8,
    inE = new Int32Array(nv * D),
    inN = new Uint8Array(nv),
    outE = new Int32Array(nv * D),
    outN = new Uint8Array(nv);
  const del = (L, N, a, b) => {
    const o = a * D,
      n = N[a];
    for (let i = 0; i < n; i++)
      if (L[o + i] === b) {
        for (let j = i; j < n - 1; j++) L[o + j] = L[o + j + 1];
        N[a] = n - 1;
        return true;
      }
    return false;
  };
  const add = (L, N, a, b) => {
    const n = N[a];
    if (n < D) {
      L[a * D + n] = b;
      N[a] = n + 1;
    }
  };
  const has = (L, N, a, b) => {
    const o = a * D,
      n = N[a];
    for (let i = 0; i < n; i++) if (L[o + i] === b) return true;
    return false;
  };
  let top = 0,
    p0 = 0,
    p1 = 0,
    p2 = 0,
    last = 0,
    pmode = 0;
  const cand = new Int32Array(32);
  const rel = (want, c, base) => {
    let s = 0;
    if (E) s = want === top ? 0 : 1 + (((want - base) << 1) ^ ((want - base) >> 31));
    s = C.u(ctx + c, s);
    if (s === 0) return top++;
    s--;
    return base + ((s >>> 1) ^ -(s & 1));
  };
  for (let t = 0; t < ni; t += 3) {
    let a = 0,
      b = 0,
      c = 0,
      mode = 0;
    if (E) {
      a = I[t];
      mode = a === top ? 0 : a === p0 ? 1 : a === p1 ? 2 : a === p2 ? 3 : 4;
    }
    mode = C.k(ctx + C_I + pmode, mode);
    if (mode === 0) a = top++;
    else if (mode === 1) a = p0;
    else if (mode === 2) a = p1;
    else if (mode === 3) a = p2;
    else {
      const d = C.s(ctx + 8 + pmode, E ? a - last : 0);
      a = last + d;
    }
    if (mode === 4 || mode > 0) last = a;
    else if (t === 0) last = a;
    let n = 0;
    const fresh0 = mode === 0;
    if (!fresh0) for (let i = inN[a] - 1; i >= 0; i--) cand[n++] = inE[a * D + i];
    let s = 0;
    if (E) {
      b = I[t + 1];
      s = b === top ? 0 : n + 1;
      if (s)
        for (let i = 0; i < n; i++)
          if (cand[i] === b) {
            s = i + 1;
            break;
          }
    }
    s = C.k(ctx + 16 + (n < 4 ? n : 4) * 5 + mode, s);
    const m1 = s === 0 ? 0 : s <= n ? 1 : 2;
    b = s === 0 ? top++ : s <= n ? cand[s - 1] : rel(b, 48 + mode, a);
    n = 0;
    if (m1)
      for (let i = inN[b] - 1; i >= 0; i--) {
        const x = inE[b * D + i];
        if (x !== a) cand[n++] = x;
      }
    const n1 = n;
    if (!fresh0)
      for (let i = outN[a] - 1; i >= 0; i--) {
        const x = outE[a * D + i];
        if (x === b) continue;
        let dup = false;
        for (let j = 0; j < n1; j++)
          if (cand[j] === x) {
            cand[j] |= 1 << 30;
            dup = true;
          }
        if (!dup) cand[n++] = x;
      }
    let w = 0;
    for (let i = 0; i < n1; i++)
      if (cand[i] >= 1 << 30) {
        const x = cand[i] & 0x3fffffff;
        for (let j = i; j > w; j--) cand[j] = cand[j - 1];
        cand[w++] = x;
      }
    s = 0;
    if (E) {
      c = I[t + 2];
      s = c === top ? 0 : n + 1;
      if (s)
        for (let i = 0; i < n; i++)
          if (cand[i] === c) {
            s = i + 1;
            break;
          }
    }
    s = C.k(ctx + 64 + ((w ? 1 : 0) * 3 + m1) * 8 + (n < 7 ? n : 7) + (fresh0 ? 48 : 0), s);
    c = s === 0 ? top++ : s <= n ? cand[s - 1] : rel(c, 160 + m1 * 2 + (fresh0 ? 1 : 0), b);
    I[t] = a;
    I[t + 1] = b;
    I[t + 2] = c;
    for (let j = 0; j < 3; j++) {
      const x = I[t + j],
        y = I[t + (j === 2 ? 0 : j + 1)];
      if (has(outE, outN, y, x)) {
        del(outE, outN, y, x);
        del(inE, inN, x, y);
      } else if (outN[x] < D && inN[y] < D) {
        add(outE, outN, x, y);
        add(inE, inN, y, x);
      }
    }
    p0 = a;
    p1 = b;
    p2 = c;
    pmode = mode;
  }
  return I;
}

export function predictors(I, nv) {
  const P = new Int32Array(nv * 3).fill(-1);
  let hc = 64;
  while (hc < I.length * 2) hc <<= 1;
  const hm = hc - 1,
    K1 = new Int32Array(hc).fill(-1),
    K2 = new Int32Array(hc),
    V = new Int32Array(hc);
  const put = (x, y, z) => {
    let h = (Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca6b)) & hm;
    while (K1[h] >= 0) {
      if (K1[h] === x && K2[h] === y) return;
      h = (h + 1) & hm;
    }
    K1[h] = x;
    K2[h] = y;
    V[h] = z;
  };
  const get = (x, y) => {
    let h = (Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca6b)) & hm;
    while (K1[h] >= 0) {
      if (K1[h] === x && K2[h] === y) return V[h];
      h = (h + 1) & hm;
    }
    return -1;
  };
  for (let t = 0; t < I.length; t += 3) {
    put(I[t], I[t + 1], I[t + 2]);
    put(I[t + 1], I[t + 2], I[t]);
    put(I[t + 2], I[t], I[t + 1]);
  }
  for (let t = 0; t < I.length; t += 3)
    for (let j = 0; j < 3; j++) {
      const v = I[t + j],
        x = I[t + ((j + 1) % 3)],
        y = I[t + ((j + 2) % 3)];
      if (P[v * 3 + 2] >= 0) continue;
      if (x < v && y < v) {
        const o = get(y, x);
        if (o >= 0 && o < v && o !== v) {
          P[v * 3] = x;
          P[v * 3 + 1] = y;
          P[v * 3 + 2] = o;
        } else if (P[v * 3 + 1] < 0) {
          P[v * 3] = x;
          P[v * 3 + 1] = y;
        }
      } else if (P[v * 3] < 0) {
        if (x < v) P[v * 3] = x;
        else if (y < v) P[v * 3] = y;
      }
    }
  for (let v = 1; v < nv; v++) if (P[v * 3] < 0) P[v * 3] = v - 1;
  return P;
}
const lq = (x) => {
  x |= 0;
  return x < 2 ? x : Math.min(11, 31 - Math.clz32(x) + 1);
};

export function positions(C, pos, P, nv, ctx, mode, st) {
  const E = C.enc;
  for (let v = 0; v < nv; v++) {
    let a = P[v * 3],
      b = P[v * 3 + 1],
      o = P[v * 3 + 2];
    if (mode === 2) {
      a = v - 1;
      b = -1;
      o = -1;
    } else if (mode === 1) o = -1;
    let pm = 0;
    for (let c = 0; c < 3; c++) {
      const Q = pos[c];
      const p = a < 0 ? 0 : b < 0 ? Q[a] : o < 0 ? (Q[a] + Q[b]) >> 1 : Q[a] + Q[b] - Q[o];
      const k =
        a < 0
          ? 60
          : o < 0
            ? 48 + (lq(st.acc) >> 1) + (b < 0 ? 6 : 0)
            : c === 0
              ? lq(st.acc)
              : 12 + (c - 1) * 12 + lq(pm / c);
      const e = C.s(ctx + C_P + k, E ? Q[v] - p : 0);
      Q[v] = p + e;
      pm += e < 0 ? -e : e;
    }
    if (a >= 0) st.acc = st.acc * 0.8 + pm * 0.2;
  }
}
export function attribute(C, A, P, nv, ctx, ch, mode) {
  const E = C.enc,
    base = ctx + C_A + (ch % 24) * 24;
  let acc = 0;
  if (mode === 3) {
    let pr = 0;
    for (let v = 0; v < nv; v++) {
      const a = P[v * 3],
        b = P[v * 3 + 1],
        x = a >= 0 ? A[a] : 0,
        y = b >= 0 ? A[b] : x;
      const s = C.k(base + pr * 2 + (x === y ? 0 : 1), E ? (A[v] === x ? 0 : A[v] === y ? 1 : 2) : 0);
      A[v] = s === 0 ? x : s === 1 ? y : C.u(base + 8, E ? A[v] : 0);
      pr = s;
    }
    return;
  }
  for (let v = 0; v < nv; v++) {
    let a = P[v * 3],
      b = P[v * 3 + 1];
    if (mode === 2) {
      a = v - 1;
      b = -1;
    }
    let p = 0,
      df = 0;
    if (a >= 0) {
      if (b >= 0) {
        p = (A[a] + A[b] + 1) >> 1;
        df = Math.abs(A[a] - A[b]);
        if (df > 2) df = 2;
      } else p = A[a];
    }
    let q = (acc * 2) | 0;
    q = q < 4 ? q : q < 8 ? 4 : q < 16 ? 5 : 6;
    const e = C.s(base + (a < 0 ? 23 : q * 3 + df), E ? A[v] - p : 0);
    A[v] = p + e;
    acc = acc * 0.8 + (e < 0 ? -e : e) * 0.2;
  }
}
