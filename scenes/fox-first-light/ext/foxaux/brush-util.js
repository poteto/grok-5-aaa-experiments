import { ZONE, hash, rnd } from './furlib.js';
export const hyp = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);

export const area = (C, s) => {
  const K = C.k,
    P = C.pos;
  let L = 0;
  for (let i = 1, o = 3 * K * s + 3; i < K; i++, o += 3)
    L += hyp(P[o] - P[o - 3], P[o + 1] - P[o - 2], P[o + 2] - P[o - 1]);
  return L;
};
export const fibre = (C, L) => {
  let a = 0;
  for (const s of L) a += area(C, s) * C.width[s] * (C.opacity ? C.opacity[s] : 1);
  return a;
};

export function stock(ctx, F, z, count) {
  let L = F.list(z);
  if (!L.length) return L;
  count = Math.max(1, Math.round(count));
  if (count > L.length) {
    const n = count - L.length,
      s0 = F.grow(n, L, z);
    for (let i = 0; i < n; i++) L.push(s0 + i);
  } else if (count < L.length) {
    const C = ctx.C;
    for (let i = count; i < L.length; i++) {
      const s = L[i];
      F.take(s);
      C.width[s] = 0;
      C.opacity[s] = 0;
    }
    L = L.slice(0, count);
  }
  return L;
}

export function scatter(ctx, F, L, z, dens, seed) {
  const { m, C } = ctx,
    I = m.index,
    P = m.pos,
    nt = I.length / 3,
    T = [],
    acc = [];
  let tot = 0;
  for (let t = 0; t < nt; t++) {
    const a = I[3 * t],
      b = I[3 * t + 1],
      c = I[3 * t + 2];
    if (ctx.part[a] || a === b) continue;
    const sh = (F.share(a, z) + F.share(b, z) + F.share(c, z)) / 3;
    if (sh <= 0.002) continue;
    const ux = P[3 * b] - P[3 * a],
      uy = P[3 * b + 1] - P[3 * a + 1],
      uz = P[3 * b + 2] - P[3 * a + 2],
      vx = P[3 * c] - P[3 * a],
      vy = P[3 * c + 1] - P[3 * a + 1],
      vz = P[3 * c + 2] - P[3 * a + 2];
    const w = (hyp(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * sh * (dens(a) + dens(b) + dens(c))) / 3;
    if (w <= 0) continue;
    tot += w;
    T.push(t);
    acc.push(tot);
  }
  if (!T.length) return 0;
  for (let i = 0; i < L.length; i++) {
    const s = L[i],
      q = ((i + rnd(s, seed)) / L.length) * tot;
    let lo = 0,
      hi = acc.length - 1;
    while (lo < hi) {
      const md = (lo + hi) >> 1;
      if (acc[md] < q) lo = md + 1;
      else hi = md;
    }
    let b1 = rnd(s, seed + 1),
      b2 = rnd(s, seed + 2);
    if (b1 + b2 > 1) {
      b1 = 1 - b1;
      b2 = 1 - b2;
    }
    const t = T[lo];
    C.tri[s] = t;
    C.bary[2 * s] = b1;
    C.bary[2 * s + 1] = b2;
  }
  return tot / 2;
}

export function rootOf(ctx, s, o) {
  const { m, C } = ctx,
    I = m.index,
    t = 3 * C.tri[s],
    a = 3 * I[t],
    b = 3 * I[t + 1],
    c = 3 * I[t + 2],
    b1 = C.bary[2 * s],
    b2 = C.bary[2 * s + 1],
    b0 = 1 - b1 - b2;
  for (let k = 0; k < 3; k++) {
    o[k] = m.pos[a + k] * b0 + m.pos[b + k] * b1 + m.pos[c + k] * b2;
    o[3 + k] = m.nrm[a + k] * b0 + m.nrm[b + k] * b1 + m.nrm[c + k] * b2;
  }
  const l = hyp(o[3], o[4], o[5]) || 1;
  o[3] /= l;
  o[4] /= l;
  o[5] /= l;
  return o;
}

export function cell(x, y, z, seed, out) {
  const ix = Math.floor(x - 0.5),
    iy = Math.floor(y - 0.5),
    iz = Math.floor(z - 0.5);
  let best = 9,
    id = 0;
  for (let c = 0; c < 8; c++) {
    const cx = ix + (c & 1),
      cy = iy + ((c >> 1) & 1),
      cz = iz + (c >> 2),
      h =
        (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791) ^ Math.imul(seed, 2654435761)) | 0;
    const px = cx + 0.1 + 0.8 * hash(h + 31),
      py = cy + 0.1 + 0.8 * hash(h + 32),
      pz = cz + 0.1 + 0.8 * hash(h + 33),
      d = (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2;
    if (d < best) {
      best = d;
      id = h;
      if (out) {
        out[0] = px;
        out[1] = py;
        out[2] = pz;
      }
    }
  }
  return id;
}
export const lr = (id, k) => hash(id + Math.imul(k + 1, 0x27d4eb2d));
export const lg = (id, k) => (lr(id, k) + lr(id, k + 50) + lr(id, k + 90) - 1.5) * 2;

export function beside(ctx, F, near, it = 14) {
  const { m, C, K, n } = ctx,
    I = m.index,
    P = C.pos,
    R = F.rec,
    W = 13,
    A = new Float32Array(W * n),
    CC = C.color;
  let grown = 0,
    all = 0;
  for (let s = 0; s < C.count; s++) {
    if (R.zone[s] !== ZONE.body) continue;
    const t = 3 * C.tri[s],
      v = I[t];
    if (!near(v) || C.width[s] <= 0) continue;
    if (R.on[s] && s & 1) continue;
    const o = 3 * K * s,
      e = o + 3 * (K - 1),
      L = area(C, s),
      dx = P[e] - P[o],
      dy = P[e + 1] - P[o + 1],
      dz = P[e + 2] - P[o + 2];
    const d = Math.max(0, dx * C.nrm[3 * s] + dy * C.nrm[3 * s + 1] + dz * C.nrm[3 * s + 2]);
    all++;
    if (R.on[s]) grown++;
    const r = (CC[o + 6] + 2 * CC[o + 9] + CC[o + 12]) / 4,
      g = (CC[o + 7] + 2 * CC[o + 10] + CC[o + 13]) / 4,
      b = (CC[o + 8] + 2 * CC[o + 11] + CC[o + 14]) / 4;
    const dk = R.on[s] ? (R.dark[s] > 0.7 ? 1 : 0) : 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.07 ? 1 : 0;
    for (let j = 0; j < 3; j++) {
      const q = W * I[t + j];
      A[q + 12]++;
      A[q] += L;
      A[q + 1] += d;
      if (dk) A[q + 10]++;
      else {
        A[q + 2] += r;
        A[q + 3] += g;
        A[q + 4] += b;
        A[q + 11]++;
      }
      A[q + 5] += dx;
      A[q + 6] += dy;
      A[q + 7] += dz;
      A[q + 8] += C.ao[K * s];
      A[q + 9] += C.ao[K * s + K - 1];
    }
  }
  const { S, act } = diffuse(ctx, A, W, it);
  for (const v of act) {
    const q = W * v,
      c = S[q + 12],
      l = S[q + 11];
    if (c <= 1e-7) continue;
    for (let k = 0; k < 11; k++) S[q + k] = k >= 2 && k <= 4 ? (l > 1e-7 ? S[q + k] / l : 0) : S[q + k] / c;
  }
  return {
    grown: all ? grown / all : 0,
    all,
    at(s, out) {
      const C = ctx.C,
        t = 3 * C.tri[s],
        b1 = C.bary[2 * s],
        b2 = C.bary[2 * s + 1],
        a = W * I[t],
        b = W * I[t + 1],
        d = W * I[t + 2];
      for (let k = 0; k < 11; k++) out[k] = S[a + k] * (1 - b1 - b2) + S[b + k] * b1 + S[d + k] * b2;
      return S[a + 12] * (1 - b1 - b2) + S[b + 12] * b1 + S[d + 12] * b2;
    },
  };
}

export function fitArea(C, L, want, len) {
  let a = 0;
  if (len) for (let i = 0; i < L.length; i++) a += len[L[i]] * C.width[L[i]];
  else a = fibre(C, L);
  if (a <= 0 || want <= 0) return a;
  const k = want / a;
  for (const s of L) C.width[s] *= k;
  return want;
}

export function skin(ctx, F, L, z, gain, it = 4) {
  const { m, C, K, n } = ctx,
    I = m.index,
    W = 8,
    A = new Float32Array(W * n),
    R = F.rec;
  const step = L.length > 20000 ? 2 : 1;
  for (let i = 0; i < L.length; i += step) {
    const s = L[i],
      t = 3 * C.tri[s],
      o = 3 * K * s,
      e = o + 3 * (K - 1);
    for (let j = 0; j < 3; j++) {
      const q = W * I[t + j];
      A[q + 7]++;
      for (let k = 0; k < 3; k++) {
        A[q + k] += (C.color[o + 3 + k] + C.color[o + 6 + k] + C.color[o + 9 + k]) / 3;
        A[q + 3 + k] += C.pos[e + k] - C.pos[o + k];
      }
      A[q + 6] += R.depth[s];
    }
  }
  const { S, act } = diffuse(ctx, A, W, it);
  for (const v of act) {
    const q = W * v,
      c = S[q + 7];
    if (ctx.part[v] || c < 1e-3) continue;
    const w = F.share(v, z);
    if (w <= 0) continue;
    for (let k = 0; k < 3; k++) m.color[3 * v + k] += ((S[q + k] / c) * gain - m.color[3 * v + k]) * w;
    m.mat[4 * v + 2] += (S[q + 6] / c - m.mat[4 * v + 2]) * w;
    if (m.comb) {
      let x = S[q + 3],
        y = S[q + 4],
        zz = S[q + 5];
      const l = hyp(x, y, zz) || 1;
      x = m.comb[3 * v] + (x / l - m.comb[3 * v]) * w;
      y = m.comb[3 * v + 1] + (y / l - m.comb[3 * v + 1]) * w;
      zz = m.comb[3 * v + 2] + (zz / l - m.comb[3 * v + 2]) * w;
      const l2 = hyp(x, y, zz) || 1;
      m.comb[3 * v] = x / l2;
      m.comb[3 * v + 1] = y / l2;
      m.comb[3 * v + 2] = zz / l2;
    }
  }
}

export function diffuse(ctx, X, c, it, lam = 0.6) {
  const { off, A } = ctx.getAdj(),
    n = ctx.n,
    on = new Uint8Array(n);
  let act = [];
  for (let v = 0; v < n; v++)
    if (X[c * v + c - 1] > 0) {
      on[v] = 1;
      act.push(v);
    }
  let src = X,
    dst = new Float32Array(X.length),
    front = act.slice();
  const acc = new Float64Array(c);
  for (let i = 0; i < it; i++) {
    const nf = [];
    for (const v of front)
      for (let e = off[v]; e < off[v + 1]; e++) {
        const u = A[e];
        if (!on[u]) {
          on[u] = 1;
          nf.push(u);
          act.push(u);
        }
      }
    front = nf;
    for (let i2 = 0; i2 < act.length; i2++) {
      const v = act[i2],
        a = off[v],
        b = off[v + 1],
        o = c * v;
      if (a === b) {
        for (let q = 0; q < c; q++) dst[o + q] = src[o + q];
        continue;
      }
      const inv = 1 / (b - a);
      acc.fill(0);
      for (let e = a; e < b; e++) {
        const w = A[e];
        if (!on[w]) continue;
        const u = c * w;
        for (let q = 0; q < c; q++) acc[q] += src[u + q];
      }
      for (let q = 0; q < c; q++) dst[o + q] = src[o + q] + (acc[q] * inv - src[o + q]) * lam;
    }
    [src, dst] = [dst, src];
  }
  return { S: src, act };
}
