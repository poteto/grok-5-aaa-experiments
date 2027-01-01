const view = (A) =>
  A instanceof ArrayBuffer ? new Uint32Array(A) : new Uint32Array(A.buffer, A.byteOffset, A.byteLength >> 2);
function hash(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
const hyp = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const SQ = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);

function split(L, hf, max, out) {
  if (L.length <= max * 1.5) {
    out.push(L);
    return;
  }
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let i = 0; i < L.length; i++) {
    const o = 12 * L[i] + 4,
      x = hf[o],
      y = hf[o + 1],
      z = hf[o + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const lo = [x0, y0, z0],
    hi = [x1, y1, z1];
  const e = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]],
    ax = e[0] >= e[1] && e[0] >= e[2] ? 0 : e[1] >= e[2] ? 1 : 2;
  if (e[ax] < 0.03) {
    out.push(L);
    return;
  }
  const B = 256,
    hist = new Uint32Array(B),
    sc = (B - 1) / e[ax],
    bins = new Uint8Array(L.length),
    l0 = lo[ax];
  for (let i = 0; i < L.length; i++) {
    const q = ((hf[12 * L[i] + 4 + ax] - l0) * sc) | 0;
    bins[i] = q;
    hist[q]++;
  }
  let cut = 0,
    acc = 0;
  while (cut < B - 1 && acc + hist[cut] < L.length / 2) acc += hist[cut++];
  const S = new Uint32Array(L.length);
  let a = 0,
    b = L.length,
    h = L.length >> 1,
    tie = h - acc;
  for (let i = 0; i < L.length; i++) {
    const q = bins[i];
    if (q < cut || (q === cut && tie-- > 0)) S[a++] = L[i];
    else S[--b] = L[i];
  }
  split(S.subarray(0, h), hf, max, out);
  split(S.subarray(h), hf, max, out);
}

export function reorder(ctx, P, O) {
  const F = ctx.fur,
    R = F.rec,
    nc = P.nc,
    K = P.K;
  if (!P.order || !P.head || !P.pts || P.look?.live || K !== 5) return null;
  const hu = view(P.head),
    hf = new Float32Array(hu.buffer, hu.byteOffset, hu.length),
    pu = view(P.pts),
    total = nc + (P.nw || 0);
  const exAt = 12 * total,
    exN = hu.length - exAt,
    gAt = 4 * (nc * K + (P.nw || 0) * P.KW) + 16,
    gN = pu.length - gAt;
  if (exN !== 0 && exN !== 4 * nc) return null;
  if (gN !== 4 * nc && gN !== -16) return null;
  for (let i = 0; i < nc; i += 997) if (hu[12 * i + 7] !== K * i) return null;
  const area = new Float32Array(nc),
    len = new Float32Array(nc),
    lum = new Float32Array(nc),
    tp = (1 + (P.taper ?? 0.3)) / 2,
    L8 = (c) => 0.2126 * SQ[c & 255] + 0.7152 * SQ[(c >> 8) & 255] + 0.0722 * SQ[(c >> 16) & 255];
  const band = new Uint8Array(nc),
    lead = new Float32Array(nc);
  const C = ctx.C,
    RK = R.lock || new Int32Array(C.count).fill(-1),
    RO = R.open || new Float32Array(C.count).fill(0.5),
    RZ = R.zone || new Uint8Array(C.count);
  const lockOf = new Int32Array(nc).fill(-1),
    ids = new Map(),
    along = new Float32Array(nc);
  let nl = 0;
  const Q = C.pos,
    ord = P.order,
    RG = R.griz || new Float32Array(C.count),
    RD = R.dark || new Float32Array(C.count),
    RL = R.layer || new Uint8Array(C.count);
  for (let i = 0; i < nc; i++) {
    const s = ord[i];
    let L = 0;
    for (let o = 15 * s + 3, e = 15 * s + 15; o < e; o += 3) {
      const x = Q[o] - Q[o - 3],
        y = Q[o + 1] - Q[o - 2],
        z = Q[o + 2] - Q[o - 1];
      L += Math.sqrt(x * x + y * y + z * z);
    }
    len[i] = L;
    area[i] = L * hf[12 * i + 8] * ((hu[12 * i + 10] >>> 24) / 255) * tp;
    const o = 20 * i + 2,
      l2 = L8(pu[o + 8]),
      l3 = L8(pu[o + 12]),
      l4 = L8(pu[o + 16]);
    lum[i] = 0.25 * l2 + 0.45 * l3 + 0.3 * l4;
    const hi = Math.max(l2, l3),
      lo = Math.max(Math.min(l2, l3, l4), 0.01),
      swing = hi / lo;
    const tick =
      (l3 > 1.3 * Math.max(l2, 0.01) && l3 > 1.3 * Math.max(l4, 0.01)) ||
      (l4 < 0.5 * l3 && RG[s] > 0.3) ||
      (swing > 1.4 && l4 < 0.8 * hi && RG[s] > 0.2);
    band[i] = tick || RD[s] > 0.5 ? 1 : 0;
    if (tick && RZ[s] !== 3) band[i] = 2;
    const ly0 = RL[s] | 0,
      can = ly0 === 0 ? 0.6 : ly0 >= 3 ? 1 : ly0 === 2 ? 0.4 : 0;
    along[i] = Math.max(
      swing > 1.6 ? 1 : swing > 1.2 ? (swing - 1.2) / 0.4 : 0,
      L > 0.012 ? 0.5 * can * (RG[s] || 0) : 0,
    );
    const id = RK[s];
    if (id >= 0) {
      let q = ids.get(id);
      if (q === undefined) {
        q = nl++;
        ids.set(id, q);
      }
      lockOf[i] = q;
    }
    lead[i] = RO[s];
  }
  const tickK = O.keepTick ?? 1.25,
    openK = O.keepOpen ?? 0.3,
    byLock = O.locks !== 0 && nl > 0;
  const lph = new Float32Array(nl),
    lcnt = new Uint32Array(nl),
    lseen = new Uint32Array(nl);
  for (let q = 0; q < nl; q++) lph[q] = hash(q * 977 + 11);
  const bias = [1, O.keepUnder ?? 0.9, 1, O.keepGuard ?? 1.12, O.keepStray ?? 1.2];
  const NG = 30,
    NB = 4096,
    hist = new Uint32Array(NB + 1);
  let big = 0;
  for (const c of P.clusters) if (c.count > big) big = c.count;
  const S0 = new Uint32Array(big),
    G0 = new Uint8Array(big),
    K0 = new Uint16Array(big),
    cnt = new Uint32Array(NG),
    seen = new Uint32Array(NG),
    ph = new Float32Array(NG);
  const R0 = new Float32Array(big),
    T0 = new Uint32Array(big),
    sub = new Uint32Array(1025),
    goff = new Uint32Array(NG + 1),
    gfill = new Uint32Array(NG);
  const perm = new Uint32Array(nc),
    clusters = [];
  let at = 0;
  const max = Math.max(O.patch || 3000, Math.ceil(nc / 1500));
  for (const c of P.clusters) {
    const L0 = new Uint32Array(c.count);
    for (let i = 0; i < c.count; i++) L0[i] = c.start + i;
    const parts = [];
    if (O.split === 0) parts.push(L0);
    else split(L0, hf, max, parts);
    for (const L of parts) {
      const n = L.length;
      let m = 0,
        m2 = 0,
        mo = 0,
        ticks = 0,
        tw = 0;
      for (let i = 0; i < n; i++) {
        const q = L[i],
          l = lum[q];
        m += l;
        m2 += l * l;
        mo += lead[q];
        ticks += along[q] * area[q];
        tw += area[q];
      }
      m /= n;
      mo /= n;
      const sd = Math.sqrt(Math.max(0, m2 / n - m * m));
      const S = S0,
        grp = G0;
      S.set(L);
      cnt.fill(0);
      seen.fill(0);
      for (let i = n - 1; i > 0; i--) {
        const j = (hash(ord[S[i]] * 3 + i) * (i + 1)) | 0,
          t = S[i];
        S[i] = S[j];
        S[j] = t;
      }
      for (let i = 0; i < n; i++) {
        const q = S[i],
          ly = Math.min(4, RL[ord[q]] | 0),
          tb = lum[q] < m - 0.6 * sd ? 0 : lum[q] > m + 0.6 * sd ? 2 : 1;
        grp[i] = ly * 6 + tb * 2 + (band[q] ? 1 : 0);
        cnt[grp[i]]++;
      }
      if (byLock) {
        for (let i = 0; i < n; i++) {
          const k = lockOf[S[i]];
          if (k >= 0) {
            lcnt[k] = 0;
            lseen[k] = 0;
          }
        }
        for (let i = 0; i < n; i++) {
          const k = lockOf[S[i]];
          if (k >= 0) lcnt[k]++;
        }
        for (let i = 0; i < n; i++) {
          const q = S[i],
            k = lockOf[q];
          let u = k >= 0 ? (lseen[k]++ + lph[k]) / lcnt[k] : hash(ord[q] * 5 + 1);
          const o = lead[q] - mo;
          u -= openK * (o > 0.5 ? 0.5 : o < -0.5 ? -0.5 : o);
          R0[i] = u;
        }
        sub.fill(0);
        for (let i = 0; i < n; i++) {
          const b = Math.max(0, Math.min(1023, ((R0[i] + 0.15) * 780) | 0));
          K0[i] = b;
          sub[b + 1]++;
        }
        for (let i = 0; i < 1024; i++) sub[i + 1] += sub[i];
        for (let i = 0; i < n; i++) T0[sub[K0[i]]++] = i;
        for (let g = 0; g < NG; g++) {
          goff[g + 1] = goff[g] + cnt[g];
          gfill[g] = goff[g];
        }
        for (let i = 0; i < n; i++) {
          const j = T0[i];
          R0[j] = gfill[grp[j]]++ - goff[grp[j]];
        }
      }
      for (let g = 0; g < NG; g++) if (cnt[g]) ph[g] = hash(g * 131 + at * 7 + 3);
      const bk = K0;
      hist.fill(0);
      for (let i = 0; i < n; i++) {
        const g = grp[i],
          u = ((byLock ? R0[i] : seen[g]++) + ph[g]) / cnt[g];
        let b = bias[(g / 6) | 0];
        if (band[S[i]] === 2) b *= tickK;
        const k = b === 1 ? u : 1 - Math.pow(1 - u, b);
        bk[i] = Math.min(NB - 1, (k * NB) | 0);
        hist[bk[i] + 1]++;
      }
      for (let i = 0; i < NB; i++) hist[i + 1] += hist[i];
      const start = at;
      for (let i = 0; i < n; i++) perm[start + hist[bk[i]]++] = S[i];
      at += n;
      let cx = 0,
        cy = 0,
        cz = 0,
        Ls = 0,
        Ws = 0,
        A = 0;
      for (let i = 0; i < n; i++) {
        const q = perm[start + i],
          o = 12 * q;
        cx += hf[o + 4];
        cy += hf[o + 5];
        cz += hf[o + 6];
        Ls += hf[o + 9];
        Ws += hf[o + 8];
        A += area[q];
      }
      cx /= n;
      cy /= n;
      cz /= n;
      const c0 = [cx, cy, cz];
      let r = 0;
      if (parts.length > 1)
        for (let i = 0; i < n; i++) {
          const q = perm[start + i],
            o = 12 * q,
            d = hyp(hf[o + 4] - cx, hf[o + 5] - cy, hf[o + 6] - cz) + len[q];
          if (d > r) r = d;
        }
      const cum = new Float32Array(33);
      let acc = 0,
        jj = 0;
      for (let i = 0; i <= 32; i++) {
        const lim = Math.round((n * i) / 32);
        for (; jj < lim; jj++) acc += area[perm[start + jj]];
        cum[i] = A > 0 ? acc / A : i / 32;
      }
      clusters.push(
        parts.length === 1
          ? { ...c, start, count: n, cum, area: A, lodTick: tw > 0 ? ticks / tw : 0 }
          : {
              ...c,
              start,
              count: n,
              c: c0,
              r,
              len: Ls / n,
              width: Ws / n,
              area: A,
              cum,
              vis: c.vis,
              lodTick: tw > 0 ? ticks / tw : 0,
            },
      );
    }
  }
  if (at !== nc) return null;
  const mv = (A, off, w) => {
    const src = A.slice(off, off + w * nc);
    for (let i = 0, b = off; i < nc; i++) {
      let a = w * perm[i];
      for (let k = 0; k < w; k++) A[b++] = src[a++];
    }
  };
  mv(hu, 0, 12);
  mv(pu, 0, 4 * K);
  if (exN) mv(hu, exAt, 4);
  if (gN === 4 * nc) mv(pu, gAt, 4);
  for (let i = 0; i < nc; i++) hu[12 * i + 7] = K * i;
  const o2 = new Uint32Array(nc);
  for (let i = 0; i < nc; i++) o2[i] = ord[perm[i]];
  P.order = o2;
  P.clusters = clusters;
  return { clusters: clusters.length };
}

export function bend(ctx, P, c) {
  const Q = ctx.C.pos,
    step = Math.max(1, (c.count / 64) | 0),
    m = Math.ceil(c.count / step),
    e3 = new Float32Array(m),
    e4 = new Float32Array(m),
    e9 = new Float32Array(m);
  let j = 0;
  for (let i = c.start; i < c.start + c.count; i += step, j++) {
    const o = 15 * P.order[i];
    let a3 = 0,
      b3 = 0,
      a4 = 0,
      b4 = 0,
      c4 = 0,
      d0 = 0,
      d1 = 0,
      d2 = 0,
      d3 = 0;
    for (let k = o; k < o + 3; k++) {
      const p0 = Q[k],
        p1 = Q[k + 3],
        p2 = Q[k + 6],
        p3 = Q[k + 9],
        p4 = Q[k + 12];
      let d = (p0 + p2) * 0.5 - p1;
      a3 += d * d;
      d = (p2 + p4) * 0.5 - p3;
      b3 += d * d;
      const s1 = p1 + (p2 - p1) / 3,
        s2 = p2 + ((p3 - p2) * 2) / 3;
      d = p0 + (s1 - p0) * 0.75 - p1;
      a4 += d * d;
      d = (s1 + s2) * 0.5 - p2;
      b4 += d * d;
      d = s2 + (p4 - s2) * 0.25 - p3;
      c4 += d * d;
      d = p1 - p2;
      d0 += d * d;
      d = p1 + p2 - p0 - p3;
      d1 += d * d;
      d = p2 + p3 - p1 - p4;
      d2 += d * d;
      d = p3 - p2;
      d3 += d * d;
    }
    e3[j] = Math.sqrt(Math.max(a3, b3));
    e4[j] = Math.sqrt(Math.max(a4, b4, c4));
    e9[j] = Math.sqrt(Math.max(d0, d1, d2, d3)) / 16;
  }
  const q = (a) => {
    a.sort();
    return a[Math.floor(a.length * 0.75)] || 0;
  };
  return [q(e3), q(e4), q(e9)];
}
