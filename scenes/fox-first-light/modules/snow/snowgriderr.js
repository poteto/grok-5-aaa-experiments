export const L0 = -2,
  NL = 11;
export const NA = 7,
  A0 = -12,
  DA = 1.6;
export const sp = (l) => Math.pow(2, l) / 64;
const MIN_STEP = 0.4,
  MAX_STEP = 2.0;

function measure(S, G, n, m, s, sh, cn, sum, pk, cnt, st, i0 = 0, j0 = 0, i1 = n - 1, j1 = m - 1) {
  const inv = 1 / s,
    rs = s * n;
  for (let J = j0; J + s <= j1; J += s)
    for (let K = i0; K + s <= i1; K += s) {
      const o = J * n + K,
        a = G[o],
        b = G[o + s],
        c = G[o + rs],
        d = G[o + rs + s];
      const ca = c - a,
        dc = d - c,
        ba = b - a,
        db = d - b;
      if (s <= 1 << sh) {
        let q = 0,
          p = 0,
          k = 0;
        for (let j = 0; j < s; j += st) {
          const v = j * inv,
            row = o + j * n;
          for (let i = 0; i < s; i += st) {
            const u = i * inv;
            let e = (j >= i ? a + ca * v + dc * u : a + ba * u + db * v) - S[row + i];
            if (e < 0) e = -e;
            q += e * e;
            if (e > p) p = e;
            k++;
          }
        }
        const w = (J >> sh) * cn + (K >> sh);
        sum[w] += q;
        cnt[w] += k;
        if (p > pk[w]) pk[w] = p;
      } else {
        for (let j = 0; j < s; j += st) {
          const v = j * inv,
            row = o + j * n,
            cr = ((J + j) >> sh) * cn;
          for (let i = 0; i < s; i += st) {
            const u = i * inv;
            let e = (j >= i ? a + ca * v + dc * u : a + ba * u + db * v) - S[row + i];
            if (e < 0) e = -e;
            const w = cr + ((K + i) >> sh);
            sum[w] += e * e;
            cnt[w]++;
            if (e > pk[w]) pk[w] = e;
          }
        }
      }
    }
}
const acc = (N) => ({ sum: new Float32Array(N), pk: new Float32Array(N), cnt: new Float32Array(N) });
const stat = (o, k, w) => {
  const c = o.cnt[k];
  if (!c) return 0;
  const r = Math.sqrt(o.sum[k] / c) * w;
  return r < o.pk[k] ? r : o.pk[k];
};

const lg = new Float64Array(NL);

export function curve(e, out, o, floor = -20) {
  let f = 0;
  while (f < NL && !(e[f] >= 0)) f++;
  if (f === NL) {
    for (let k = 0; k < NA; k++) out[o + k] = 20;
    return;
  }
  let g = NL - 1;
  while (!(e[g] >= 0)) g--;
  for (let i = f; i <= g; i++) lg[i] = Math.log2(e[i] > 2e-5 ? e[i] : 2e-5);
  for (let i = f - 1; i >= 0; i--) lg[i] = lg[i + 1] - 1.7;
  for (let i = g + 1; i < NL; i++) lg[i] = lg[i - 1] + 1.0;
  for (let i = 1; i < NL; i++) if (lg[i] < lg[i - 1] + MIN_STEP) lg[i] = lg[i - 1] + MIN_STEP;
  for (let i = NL - 2; i >= 0; i--) if (lg[i] < lg[i + 1] - MAX_STEP) lg[i] = lg[i + 1] - MAX_STEP;
  let i = 0;
  for (let k = 0; k < NA; k++) {
    const A = A0 + DA * k;
    let L;
    if (A <= lg[0]) L = L0 + (A - lg[0]) / 1.5;
    else if (A >= lg[NL - 1]) L = L0 + NL - 1 + (A - lg[NL - 1]);
    else {
      while (lg[i + 1] < A) i++;
      L = L0 + i + (A - lg[i]) / (lg[i + 1] - lg[i]);
    }
    out[o + k] = L < floor ? floor : L;
  }
}

export function levelAt(V, o, A) {
  const t = (A - A0) / DA;
  if (t <= 0) return V[o] + t * DA;
  if (t >= NA - 1) return V[o + NA - 1] + (t - NA + 1) * DA;
  const k = t | 0;
  return V[o + k] + (V[o + k + 1] - V[o + k]) * (t - k);
}

export function relax(V, n, m, cell, g) {
  const W = new Float32Array(n * m),
    W0 = new Float32Array(n * m),
    a = g * cell * 64,
    b = a * Math.SQRT2;
  for (let k = 0; k < NA; k++) {
    for (let i = 0, q = k; i < n * m; i++, q += NA) W[i] = Math.pow(2, V[q]);
    W0.set(W);
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        const q = j * n + i;
        let v = W[q],
          c;
        if (i > 0 && (c = W[q - 1] + a) < v) v = c;
        if (j > 0) {
          if ((c = W[q - n] + a) < v) v = c;
          if (i > 0 && (c = W[q - n - 1] + b) < v) v = c;
          if (i < n - 1 && (c = W[q - n + 1] + b) < v) v = c;
        }
        W[q] = v;
      }
    for (let j = m - 1; j >= 0; j--)
      for (let i = n - 1; i >= 0; i--) {
        const q = j * n + i;
        let v = W[q],
          c;
        if (i < n - 1 && (c = W[q + 1] + a) < v) v = c;
        if (j < m - 1) {
          if ((c = W[q + n] + a) < v) v = c;
          if (i < n - 1 && (c = W[q + n + 1] + b) < v) v = c;
          if (i > 0 && (c = W[q + n - 1] + b) < v) v = c;
        }
        W[q] = v;
      }
    for (let i = 0, q = k; i < n * m; i++, q += NA) if (W[i] < W0[i]) V[q] = Math.log2(W[i]);
  }
}

function lattice(hf, near, x0, z0, g, n, S) {
  const N = near.n,
    NS = near.size,
    A = hf.near,
    F = hf.far,
    FN = hf.FAR?.n || 1024,
    FS = hf.FAR?.size || 1024,
    lim = (0.995 * NS) / 2;
  const tab = (o, nn, size) => {
    const I = new Int32Array(n),
      U = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let f = ((o + i * g + size / 2) / size) * nn - 0.5;
      f = f < 0 ? 0 : f > nn - 1.001 ? nn - 1.001 : f;
      I[i] = f | 0;
      U[i] = f - I[i];
    }
    return [I, U];
  };
  const [ai, au] = tab(x0, N, NS),
    [aj, av] = tab(z0, N, NS),
    [bi, bu] = tab(x0, FN, FS),
    [bj, bv] = tab(z0, FN, FS);
  for (let j = 0; j < n; j++) {
    const z = z0 + j * g,
      zin = z > -lim && z < lim,
      ra = aj[j] * N,
      va = av[j],
      rb = bj[j] * FN,
      vb = bv[j];
    for (let i = 0; i < n; i++) {
      const x = x0 + i * g;
      if (zin && x > -lim && x < lim) {
        const k = ra + ai[i],
          u = au[i],
          a = A[k] + (A[k + 1] - A[k]) * u,
          b = A[k + N] + (A[k + N + 1] - A[k + N]) * u;
        S[j * n + i] = a + (b - a) * va;
      } else {
        const k = rb + bi[i],
          u = bu[i],
          a = F[k] + (F[k + 1] - F[k]) * u,
          b = F[k + FN] + (F[k + FN + 1] - F[k + FN]) * u;
        S[j * n + i] = a + (b - a) * vb;
      }
    }
  }
}
export function sampler(hf, near) {
  const N = near.n,
    NS = near.size,
    A = hf.near,
    F = hf.far,
    FN = hf.FAR?.n || 1024,
    FS = hf.FAR?.size || 1024,
    lim = (0.995 * NS) / 2;
  const rd = (S, n, size, x, z) => {
    let fx = ((x + size / 2) / size) * n - 0.5,
      fz = ((z + size / 2) / size) * n - 0.5;
    fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
    fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * n + i;
    const a = S[k] + (S[k + 1] - S[k]) * u,
      b = S[k + n] + (S[k + n + 1] - S[k + n]) * u;
    return a + (b - a) * v;
  };
  const h = (x, z) => (x > -lim && x < lim && z > -lim && z < lim ? rd(A, N, NS, x, z) : rd(F, FN, FS, x, z));
  h.fill = (x0, z0, g, n, S) => lattice(hf, near, x0, z0, g, n, S);
  return h;
}

function groundPatch(height, x0, z0, size, base, Q, cell, w, E, EC, oi, oj, st) {
  const g = sp(base),
    N = Math.round(size / g) + 1,
    S = new Float32Array(N * N);
  height.fill(x0, z0, g, N, S);
  const cs = Math.round(cell / g),
    sh = Math.round(Math.log2(cs)),
    C = (N - 1) / cs;
  const o = acc(C * C);
  for (let q = 1; q <= Q; q++) {
    o.sum.fill(0);
    o.pk.fill(0);
    o.cnt.fill(0);
    const s = 1 << q;
    measure(S, S, N, N, s, sh, C, o.sum, o.pk, o.cnt, Math.max(1, Math.min(st, s >> 1)));
    for (let j = 0; j < C; j++)
      for (let i = 0; i < C; i++) E[((j + oj) * EC + i + oi) * NL + base + q - L0] = stat(o, j * C + i, w);
  }
  return { S, N, g };
}

export function groundErrors(height, R, { cell = 0.5, w = 1.5, fine = null, base = 3, top = 8 } = {}) {
  const C = Math.round((2 * R) / cell),
    E = new Float32Array(C * C * NL).fill(-1);
  const P = groundPatch(height, -R, -R, 2 * R, base, top - base, cell, w, E, C, 0, 0, 4);
  let tiles = 0;
  if (fine) {
    const T = 4;
    for (let z = -R; z < R; z += T)
      for (let x = -R; x < R; x += T)
        if (fine(x, z, T)) {
          tiles++;
          groundPatch(
            height,
            x,
            z,
            T,
            1,
            base - 1,
            cell,
            w,
            E,
            C,
            Math.round((x + R) / cell),
            Math.round((z + R) / cell),
            2,
          );
        }
  }
  return { E, C, cell, R, P, tiles };
}

function corners(E, cn, cm, gain) {
  const n = cn + 1,
    m = cm + 1,
    O = new Float32Array(n * m * NL).fill(-1);
  for (let j = 0; j < cm; j++)
    for (let i = 0; i < cn; i++) {
      const s = (j * cn + i) * NL,
        k = gain ? gain[j * cn + i] : 1;
      for (let l = 0; l < NL; l++) {
        const e = E[s + l];
        if (e < 0) continue;
        const v = e * k;
        let d = (j * n + i) * NL + l;
        if (v > O[d]) O[d] = v;
        if (v > O[d + NL]) O[d + NL] = v;
        d += n * NL;
        if (v > O[d]) O[d] = v;
        if (v > O[d + NL]) O[d + NL] = v;
      }
    }
  return O;
}

export function openField(G, { gain = 1, floor = 0, g = 0.1, shift = 0 } = {}) {
  const O = corners(G.E, G.C, G.C),
    n = G.C + 1,
    V = new Float32Array(n * n * NA),
    e = new Float64Array(NL);
  for (let k = 0; k < n * n; k++) {
    for (let l = 0; l < NL; l++) {
      const v = O[k * NL + l];
      e[l] = v < 0 ? -1 : v * gain;
    }
    curve(e, V, k * NA, -20);
    for (let a = 0; a < NA; a++) {
      const v = V[k * NA + a] + shift;
      V[k * NA + a] = v < floor ? floor : v;
    }
  }
  relax(V, n, n, G.cell, g);
  return finish({ x0: -G.R, z0: -G.R, cell: G.cell, n, m: n, V });
}

const PB = -1,
  PG = sp(PB),
  BS = 64,
  CS = 16,
  PQ = 6;

export function printPlan(cache, cuts, { t1 = Infinity } = {}) {
  const { nx, nz, tnx, tnz, tileOff, keyT, keyI, data, cell } = cache;
  let a0 = 1e9,
    a1 = -1,
    b0 = 1e9,
    b1 = -1;
  const used = [];
  for (let ti = 0; ti < tnx * tnz; ti++)
    if (tileOff[ti + 1] > tileOff[ti]) {
      used.push(ti);
      const x = ti % tnx,
        z = (ti / tnx) | 0;
      a0 = Math.min(a0, x);
      a1 = Math.max(a1, x + 1);
      b0 = Math.min(b0, z);
      b1 = Math.max(b1, z + 1);
    }
  if (!used.length) return null;
  const T = 32 * cell,
    M = 1.0,
    B = 0.5;
  const x0 = Math.floor((cache.x0 + a0 * T - M) / B) * B,
    z0 = Math.floor((cache.z0 + b0 * T - M) / B) * B;
  const bn = Math.ceil((cache.x0 + a1 * T + M - x0) / B),
    bm = Math.ceil((cache.z0 + b1 * T + M - z0) / B);
  return { cache, used, cuts, t1, x0, z0, bn, bm, n: bn * BS + 1, m: bm * BS + 1 };
}

function span(cache, ti, ta, tb) {
  const { tileOff, keyT } = cache,
    a = tileOff[ti],
    b = tileOff[ti + 1];
  let s = a;
  while (s + 1 < b && keyT[s + 1] <= ta) s++;
  let e = s;
  while (e + 1 < b && keyT[e] < tb) e++;
  return [s, e];
}

function tileEnv(cache, s, e, out) {
  const { keyI, data } = cache;
  out.fill(0);
  const step = Math.max(1, Math.ceil((e - s + 1) / 6));
  for (let k = s; ; k = Math.min(e, k + step)) {
    const o = keyI[k] * 1024;
    for (let q = 0; q < 1024; q++) {
      const w = data[o + q] & 0xffff;
      if (!w) continue;
      const v = (w > 32767 ? w - 65536 : w) * 5e-5,
        c = out[q];
      if ((v < 0 ? -v : v) > (c < 0 ? -c : c)) out[q] = v;
    }
    if (k === e) break;
  }
}

export function printEpochs(P, { w = 1.5, pre = 0.6, zone = null } = {}) {
  const { cache, n, m, x0, z0, bn, bm, cuts } = P,
    { nx, nz, cell, tnx } = cache;
  const cn = bn * 4,
    cm = bm * 4;
  const S = new Float32Array(nx * nz),
    D = new Float32Array(n * m);
  const sig = new Float64Array(P.used.length).fill(-1),
    tmp = new Float32Array(1024);
  const E = new Float32Array(cn * cm * NL),
    deep = new Float32Array(cn * cm),
    out = [];
  const MG = 16,
    LN = BS + 2 * MG + 1,
    loc = new Float32Array(LN * LN),
    filt = new Float32Array(LN * LN),
    tmpb = new Float32Array(LN * LN);
  const rad = [];
  for (let q = 1; q <= PQ; q++) {
    const mip = Math.min(5, Math.max(0, Math.log2((PG * (1 << q) * pre) / (cell * 1.2))));
    rad.push(pre > 0 ? Math.max(0, Math.min(MG, Math.round((cell * Math.pow(2, mip)) / PG / 2 - 0.5))) : 0);
  }
  const blur = (r, s) => {
    const iw = 1 / ((2 * r + 1) * (2 * r + 1)),
      j0 = MG - r,
      j1 = MG + BS + r;
    for (let j = j0; j <= j1; j++) {
      const o = j * LN;
      let t = 0;
      for (let i = MG - r; i <= MG + r; i++) t += loc[o + i];
      tmpb[o + MG] = t;
      for (let i = MG + 1; i <= MG + BS; i++) {
        t += loc[o + i + r] - loc[o + i - r - 1];
        if (((i - MG) & (s - 1)) === 0) tmpb[o + i] = t;
      }
    }
    for (let i = MG; i <= MG + BS; i += s)
      for (let j = MG; j <= MG + BS; j += s) {
        let t = 0;
        for (let b = j - r; b <= j + r; b++) t += tmpb[b * LN + i];
        filt[j * LN + i] = t * iw;
      }
    return filt;
  };
  const sum = new Float32Array(16),
    pk = new Float32Array(16),
    L1 = PB + 1 - L0;
  const doBlock = (bi, bj) => {
    let any = false;
    const I0 = bi * BS - MG,
      J0 = bj * BS - MG;
    for (let j = 0; j < LN; j++) {
      const J = J0 + j,
        o = j * LN;
      if (J < 0 || J >= m) {
        loc.fill(0, o, o + LN);
        continue;
      }
      for (let i = 0; i < LN; i++) {
        const I = I0 + i,
          v = I < 0 || I >= n ? 0 : D[J * n + I];
        loc[o + i] = v;
        if (v > 0.0005 || v < -0.0005) any = true;
      }
    }
    for (let q = 1; q <= PQ; q++) {
      const l = L1 + q - 1;
      if (!any) {
        for (let c = 0; c < 16; c++) E[((bj * 4 + (c >> 2)) * cn + bi * 4 + (c & 3)) * NL + l] = 0;
        continue;
      }
      sum.fill(0);
      pk.fill(0);
      const s = 1 << q,
        G = rad[q - 1] > 0 ? blur(rad[q - 1], s) : loc,
        st = s > 8 ? 4 : s > 2 ? 2 : 1,
        inv = 1 / s,
        per = 256 / (st * st);
      for (let J = 0; J < BS; J += s)
        for (let K = 0; K < BS; K += s) {
          const o = (J + MG) * LN + K + MG,
            a = G[o],
            b = G[o + s],
            c = G[o + s * LN],
            d = G[o + s * LN + s];
          const ca = (c - a) * inv,
            dc = (d - c) * inv,
            ba = (b - a) * inv,
            db = (d - b) * inv;
          for (let j = 0; j < s; j += st) {
            const row = o + j * LN,
              cr = ((J + j) >> 4) * 4,
              lo = a + ca * j,
              hi = a + db * j;
            for (let i = 0; i < s; i += st) {
              let e = (j >= i ? lo + dc * i : hi + ba * i) - loc[row + i];
              if (e < 0) e = -e;
              const k = cr + ((K + i) >> 4);
              sum[k] += e * e;
              if (e > pk[k]) pk[k] = e;
            }
          }
        }
      for (let c = 0; c < 16; c++) {
        const r = Math.sqrt(sum[c] / per) * w;
        E[((bj * 4 + (c >> 2)) * cn + bi * 4 + (c & 3)) * NL + l] = r < pk[c] ? r : pk[c];
      }
    }
  };
  const dirty = new Uint8Array(bn * bm),
    T = 32 * cell;
  const ci = new Int32Array(n),
    cu = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const f = (x0 + i * PG - cache.x0) / cell - 0.5;
    ci[i] = f < 2 || f >= nx - 3 ? -1 : f | 0;
    cu[i] = f - (f | 0);
  }
  const tent = (k) =>
    (4 * S[k] +
      2 * (S[k - 1] + S[k + 1] + S[k - nx] + S[k + nx]) +
      S[k - nx - 1] +
      S[k - nx + 1] +
      S[k + nx - 1] +
      S[k + nx + 1]) /
    16;
  let depth = 0,
    rise = 0;
  for (let ep = 0; ep < cuts.length; ep++) {
    const ta = cuts[ep],
      tb = ep + 1 < cuts.length ? cuts[ep + 1] : P.t1;
    dirty.fill(0);
    for (let u = 0; u < P.used.length; u++) {
      const ti = P.used[u],
        [s, e] = span(cache, ti, ta, tb),
        g = s * 65536 + e;
      if (g === sig[u]) continue;
      sig[u] = g;
      tileEnv(cache, s, e, tmp);
      const tx = (ti % tnx) * 32,
        tz = ((ti / tnx) | 0) * 32;
      let ch = false;
      for (let q = 0; q < 1024; q++) {
        const k = (tz + (q >> 5)) * nx + tx + (q & 31),
          v = tmp[q],
          d = v - S[k];
        if (d > 0.001 || d < -0.001) ch = true;
        if (v < depth) depth = v;
        if (v > rise) rise = v;
      }
      if (!ch) continue;
      for (let q = 0; q < 32; q++) S.set(tmp.subarray(q * 32, q * 32 + 32), (tz + q) * nx + tx);
      const X = cache.x0 + tx * cell,
        Z = cache.z0 + tz * cell,
        r = 0.13;
      for (
        let j = Math.max(0, Math.floor((Z - r - z0) / 0.5));
        j <= Math.min(bm - 1, Math.floor((Z + T + r - z0) / 0.5));
        j++
      )
        for (
          let i = Math.max(0, Math.floor((X - r - x0) / 0.5));
          i <= Math.min(bn - 1, Math.floor((X + T + r - x0) / 0.5));
          i++
        )
          dirty[j * bn + i] = 1;
    }
    for (let bj = 0; bj < bm; bj++)
      for (let bi = 0; bi < bn; bi++) {
        if (!dirty[bj * bn + bi]) continue;
        const bx = x0 + bi * 0.5 + 0.25,
          bz = z0 + bj * 0.5 + 0.25,
          nearZ = zone && Math.hypot(bx - zone.x, bz - zone.z) < zone.r + 0.4;
        for (let j = bj * BS; j <= bj * BS + BS; j++) {
          const z = z0 + j * PG,
            fz = (z - cache.z0) / cell - 0.5;
          if (fz < 2 || fz >= nz - 3) continue;
          const b = fz | 0,
            v = fz - b,
            row = b * nx;
          for (let i = bi * BS; i <= bi * BS + BS; i++) {
            const a = ci[i];
            if (a < 0) continue;
            const k = row + a,
              u = cu[i];
            const s00 = S[k],
              s10 = S[k + 1],
              s01 = S[k + nx],
              s11 = S[k + nx + 1];
            if (
              s00 === 0 &&
              s10 === 0 &&
              s01 === 0 &&
              s11 === 0 &&
              S[k - 1] === 0 &&
              S[k + 2] === 0 &&
              S[k - nx] === 0 &&
              S[k + 2 * nx] === 0
            ) {
              D[j * n + i] = 0;
              continue;
            }
            const c = (s00 + (s10 - s00) * u) * (1 - v) + (s01 + (s11 - s01) * u) * v;
            const f =
              (tent(k) * (1 - u) + tent(k + 1) * u) * (1 - v) + (tent(k + nx) * (1 - u) + tent(k + nx + 1) * u) * v;
            let h = 0.5 * (c + f);
            if (nearZ) {
              const t =
                1 -
                Math.min(
                  1,
                  Math.max(0, (Math.hypot(x0 + i * PG - zone.x, z - zone.z) - zone.r * 0.7) / (zone.r * 0.3)),
                );
              if (t > 0) h += ((f + (S[k - 2] + S[k + 3] + S[k - 2 * nx] + S[k + 3 * nx + 1]) / 4) / 2 - h) * t;
            }
            D[j * n + i] = h;
            if (h < 0 && i < n - 1 && j < m - 1) {
              const q = (j >> 4) * cn + (i >> 4);
              if (-h > deep[q]) deep[q] = -h;
            }
          }
        }
      }
    for (let bj = 0; bj < bm; bj++) for (let bi = 0; bi < bn; bi++) if (dirty[bj * bn + bi]) doBlock(bi, bj);
    out.push({ t: ta, E: E.slice() });
  }
  return { x0, z0, cell: CS * PG, cn, cm, epochs: out, depth, rise, deep };
}

export function fineField(
  open,
  R,
  E,
  { gain = 1, gains = null, floor = -2, g = 0.15, shift = 0, fade = 0.5, base = null } = {},
) {
  const O = corners(E, R.cn, R.cm, gains),
    n = R.cn + 1,
    m = R.cm + 1,
    V = new Float32Array(n * m * NA),
    e = new Float64Array(NL);
  for (let k = 0; k < n * m; k++) {
    let any = false;
    for (let l = 0; l < NL; l++) {
      const q = l - (PB + 1 - L0);
      const v = q >= 0 && q < PQ ? O[k * NL + l] : -1;
      e[l] = v < 0 ? -1 : v * gain;
      if (v > 1e-4) any = true;
    }
    if (!any) {
      V.fill(20, k * NA, k * NA + NA);
      continue;
    }
    curve(e, V, k * NA);
    for (let a = 0; a < NA; a++) {
      const v = V[k * NA + a] + shift;
      V[k * NA + a] = v < floor ? floor : v;
    }
  }
  relax(V, n, m, R.cell, g);
  const B = base || openUnder(open, R);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const edge = Math.min(i, j, n - 1 - i, m - 1 - j) * R.cell,
        t = edge >= fade ? 1 : edge / fade,
        o = (j * n + i) * NA;
      for (let a = 0; a < NA; a++) {
        const b = B[o + a],
          v = V[o + a];
        V[o + a] = v < b ? b + (v - b) * t : b;
      }
    }
  return finish({ x0: R.x0, z0: R.z0, cell: R.cell, n, m, V });
}
export function openUnder(open, R) {
  const n = R.cn + 1,
    m = R.cm + 1,
    B = new Float32Array(n * m * NA);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) sampleV(open, R.x0 + i * R.cell, R.z0 + j * R.cell, B, (j * n + i) * NA);
  return B;
}

function finish(F) {
  F.x1 = F.x0 + (F.n - 1) * F.cell;
  F.z1 = F.z0 + (F.m - 1) * F.cell;
  quant(F.V);
  F.pyr = pyramid(F);
  return F;
}

export const Q0 = -8,
  QS = 128;
export const qz = (v) => {
  const q = Math.round((v - Q0) * QS);
  return q < 0 ? 0 : q > 4095 ? 4095 : q;
};
function quant(V) {
  for (let i = 0; i < V.length; i++) V[i] = qz(V[i]) / QS + Q0;
}

export function sampleV(F, x, z, O, at = 0) {
  let gx = (x - F.x0) / F.cell,
    gz = (z - F.z0) / F.cell;
  gx = gx < 0 ? 0 : gx > F.n - 1 ? F.n - 1 : gx;
  gz = gz < 0 ? 0 : gz > F.m - 1 ? F.m - 1 : gz;
  const i = Math.min(F.n - 2, gx | 0),
    j = Math.min(F.m - 2, gz | 0),
    u = gx - i,
    v = gz - j,
    o = (j * F.n + i) * NA,
    r = F.n * NA,
    V = F.V;
  for (let a = 0; a < NA; a++)
    O[at + a] =
      (V[o + a] * (1 - u) + V[o + NA + a] * u) * (1 - v) + (V[o + r + a] * (1 - u) + V[o + r + NA + a] * u) * v;
  return O;
}
export function fieldAt(F, x, z, A) {
  let gx = (x - F.x0) / F.cell,
    gz = (z - F.z0) / F.cell;
  gx = gx < 0 ? 0 : gx > F.n - 1 ? F.n - 1 : gx;
  gz = gz < 0 ? 0 : gz > F.m - 1 ? F.m - 1 : gz;
  const i = Math.min(F.n - 2, gx | 0),
    j = Math.min(F.m - 2, gz | 0),
    u = gx - i,
    v = gz - j,
    o = (j * F.n + i) * NA,
    r = F.n * NA,
    V = F.V;
  return (
    (levelAt(V, o, A) * (1 - u) + levelAt(V, o + NA, A) * u) * (1 - v) +
    (levelAt(V, o + r, A) * (1 - u) + levelAt(V, o + r + NA, A) * u) * v
  );
}

function pyramid(F) {
  const P = [{ n: F.n, m: F.m, V: F.V }];
  while (P[P.length - 1].n > 1 || P[P.length - 1].m > 1) {
    const q = P[P.length - 1],
      n = (q.n + 1) >> 1,
      m = (q.m + 1) >> 1,
      V = new Float32Array(n * m * NA).fill(1e9);
    for (let j = 0; j < q.m; j++)
      for (let i = 0; i < q.n; i++) {
        const s = (j * q.n + i) * NA,
          d = ((j >> 1) * n + (i >> 1)) * NA;
        for (let a = 0; a < NA; a++) if (q.V[s + a] < V[d + a]) V[d + a] = q.V[s + a];
      }
    P.push({ n, m, V });
  }
  return P;
}

export function minLevel(F, x0, z0, s, A) {
  const c = F.cell,
    P = F.pyr;
  let l = 0;
  while (l < P.length - 1 && c * (8 << l) <= s) l++;
  const Q = P[l],
    V = Q.V,
    N = F.n - 1,
    M = F.m - 1;
  let i0 = Math.floor((x0 - F.x0) / c + 1e-6),
    i1 = Math.ceil((x0 + s - F.x0) / c - 1e-6),
    j0 = Math.floor((z0 - F.z0) / c + 1e-6),
    j1 = Math.ceil((z0 + s - F.z0) / c - 1e-6);
  i0 = (i0 < 0 ? 0 : i0 > N ? N : i0) >> l;
  i1 = (i1 < 0 ? 0 : i1 > N ? N : i1) >> l;
  j0 = (j0 < 0 ? 0 : j0 > M ? M : j0) >> l;
  j1 = (j1 < 0 ? 0 : j1 > M ? M : j1) >> l;
  const t = (A - A0) / DA;
  let k,
    f,
    x = 0;
  if (t <= 0) {
    k = 0;
    f = 0;
    x = t * DA;
  } else if (t >= NA - 1) {
    k = NA - 2;
    f = 1;
    x = (t - NA + 1) * DA;
  } else {
    k = t | 0;
    f = t - k;
  }
  let r = 1e9;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const o = (j * Q.n + i) * NA + k,
        v = V[o] + (V[o + 1] - V[o]) * f;
      if (v < r) r = v;
    }
  return r + x;
}

export function bounds(G, hf, near) {
  const { S, N, g } = G.P,
    C = G.C,
    cs = Math.round(G.cell / g);
  let lo = new Float32Array(C * C).fill(1e9),
    hi = new Float32Array(C * C).fill(-1e9);
  for (let j = 0; j < N; j++) {
    const cj = Math.min(C - 1, (j / cs) | 0),
      ej = j % cs === 0 && j > 0;
    for (let i = 0; i < N; i++) {
      const h = S[j * N + i],
        ci = Math.min(C - 1, (i / cs) | 0),
        ei = i % cs === 0 && i > 0;
      for (let b = ej ? cj - 1 : cj; b <= cj; b++)
        for (let a = ei ? ci - 1 : ci; a <= ci; a++) {
          const k = b * C + a;
          if (h < lo[k]) lo[k] = h;
          if (h > hi[k]) hi[k] = h;
        }
    }
  }
  const A = hf.near,
    n = near.n,
    ts = near.size / n,
    h0 = near.size / 2;
  for (let j = 0; j < n; j++) {
    const cj = Math.floor(((j + 0.5) * ts - h0 + G.R) / G.cell);
    if (cj < 0 || cj >= C) continue;
    for (let i = 0; i < n; i++) {
      const ci = Math.floor(((i + 0.5) * ts - h0 + G.R) / G.cell);
      if (ci < 0 || ci >= C) continue;
      const h = A[j * n + i],
        k = cj * C + ci;
      if (h < lo[k]) lo[k] = h;
      if (h > hi[k]) hi[k] = h;
    }
  }
  const P = [{ n: C, lo, hi }];
  while (P[P.length - 1].n > 1) {
    const q = P[P.length - 1],
      m = q.n >> 1,
      a = new Float32Array(m * m),
      b = new Float32Array(m * m);
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++) {
        const k = 2 * j * q.n + 2 * i;
        a[j * m + i] = Math.min(q.lo[k], q.lo[k + 1], q.lo[k + q.n], q.lo[k + q.n + 1]);
        b[j * m + i] = Math.max(q.hi[k], q.hi[k + 1], q.hi[k + q.n], q.hi[k + q.n + 1]);
      }
    P.push({ n: m, lo: a, hi: b });
  }
  const out = [0, 0];
  return (x0, z0, s) => {
    const l = s <= G.cell ? 0 : Math.min(P.length - 1, Math.round(Math.log2(s / G.cell))),
      Q = P[l],
      c = G.cell * (1 << l);
    const i = Math.min(Q.n - 1, Math.max(0, Math.floor((x0 + G.R) / c + 1e-6))),
      j = Math.min(Q.n - 1, Math.max(0, Math.floor((z0 + G.R) / c + 1e-6)));
    out[0] = Q.lo[j * Q.n + i];
    out[1] = Q.hi[j * Q.n + i];
    return out;
  };
}
