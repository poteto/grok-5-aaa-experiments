//

import { tieSeams } from './seams.js';

//
export function weld(F, st, nv) {
  let cap = 1024;
  while (cap < nv * 2) cap *= 2;
  const tab = new Int32Array(cap).fill(-1),
    mask = cap - 1,
    id = new Int32Array(nv),
    src = new Int32Array(nv);
  let n = 0;
  const U = new Uint32Array(F.buffer, F.byteOffset, F.length);
  for (let i = 0; i < nv; i++) {
    const p = i * st;
    let h = Math.imul(U[p], 73856093) ^ Math.imul(U[p + 1], 19349663) ^ Math.imul(U[p + 2], 83492791);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = (h ^ (h >>> 12)) & mask;
    for (;;) {
      const q = tab[h];
      if (q < 0) {
        tab[h] = n;
        src[n] = i;
        id[i] = n++;
        break;
      }
      const s = src[q] * st;
      if (F[s] === F[p] && F[s + 1] === F[p + 1] && F[s + 2] === F[p + 2]) {
        id[i] = q;
        break;
      }
      h = (h + 1) & mask;
    }
  }
  return { id, src, count: n };
}

export function octEnc(x, y, z) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z);
  if (!(l > 1e-9)) {
    x = 0;
    y = 1;
    z = 0;
  } else {
    x /= l;
    y /= l;
    z /= l;
  }
  if (z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
    y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
  }
  return ((Math.round(x * 32767) & 0xffff) | ((Math.round(y * 32767) & 0xffff) << 16)) >>> 0;
}
const F1 = new Float32Array(1),
  U1 = new Uint32Array(F1.buffer);
export function half(v) {
  F1[0] = v;
  const x = U1[0];
  const s = (x >> 16) & 0x8000,
    e = ((x >> 23) & 0xff) - 112,
    m = x & 0x7fffff;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | (e << 10) | (m >> 13);
}
const spread10 = (v) => {
  v &= 1023;
  v = (v | (v << 16)) & 0x030000ff;
  v = (v | (v << 8)) & 0x0300f00f;
  v = (v | (v << 4)) & 0x030c30c3;
  v = (v | (v << 2)) & 0x09249249;
  return v;
};

//
export function edgeOf(P, I, st = 3) {
  const n = I.length / 3,
    step = Math.max(1, (n / 2000) | 0),
    L = [];
  for (let t = 0; t < n; t += step) {
    const a = I[t * 3] * st,
      b = I[t * 3 + 1] * st;
    L.push(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]));
  }
  L.sort((x, y) => x - y);
  return L.length ? L[L.length >> 1] || 0.1 : 0.1;
}

//
export function prepare(F, I, nv, W, box, o = {}) {
  const st = 7,
    nt = I.length / 3;
  const Wd = weld(F, st, nv),
    id = Wd.id,
    nw = Wd.count;
  const X = new Float32Array(nw * 3);
  for (let w = 0; w < nw; w++) {
    const s = Wd.src[w] * st;
    X[w * 3] = F[s];
    X[w * 3 + 1] = F[s + 1];
    X[w * 3 + 2] = F[s + 2];
  }
  //
  const N = new Float32Array(nw * 3);
  for (let t = 0; t < nt; t++) {
    const a = id[I[t * 3]] * 3,
      b = id[I[t * 3 + 1]] * 3,
      c = id[I[t * 3 + 2]] * 3;
    const ux = X[b] - X[a],
      uy = X[b + 1] - X[a + 1],
      uz = X[b + 2] - X[a + 2],
      vx = X[c] - X[a],
      vy = X[c + 1] - X[a + 1],
      vz = X[c + 2] - X[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    N[a] += x;
    N[a + 1] += y;
    N[a + 2] += z;
    N[b] += x;
    N[b + 1] += y;
    N[b + 2] += z;
    N[c] += x;
    N[c + 1] += y;
    N[c + 2] += z;
  }
  const flip = o.flip ? -1 : 1;
  for (let k = 0; k < nw * 3; k += 3) {
    const l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1;
    N[k] *= flip / l;
    N[k + 1] *= flip / l;
    N[k + 2] *= flip / l;
  }
  //
  let cap = 1024;
  while (cap < nt * 3) cap *= 2;
  const EA = new Int32Array(cap).fill(-1),
    EB = new Int32Array(cap),
    EC = new Uint8Array(cap),
    mask = cap - 1,
    TE = new Int32Array(nt * 3);
  const slot = (a, b) => {
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) & mask;
    for (;;) {
      if (EA[h] < 0) {
        EA[h] = a;
        EB[h] = b;
        return h;
      }
      if (EA[h] === a && EB[h] === b) return h;
      h = (h + 1) & mask;
    }
  };
  const C = new Float32Array(nw),
    CN = new Float32Array(nw);
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      let a = id[I[t * 3 + k]],
        b = id[I[t * 3 + ((k + 1) % 3)]];
      if (a === b) {
        TE[t * 3 + k] = -1;
        continue;
      }
      if (a > b) {
        const q = a;
        a = b;
        b = q;
      }
      const h = slot(a, b);
      TE[t * 3 + k] = h;
      if (EC[h] < 255) EC[h]++;
      if (EC[h] === 1) {
        const A = a * 3,
          B = b * 3,
          dx = X[B] - X[A],
          dy = X[B + 1] - X[A + 1],
          dz = X[B + 2] - X[A + 2],
          l2 = dx * dx + dy * dy + dz * dz;
        if (l2 > 1e-12) {
          const c = ((N[B] - N[A]) * dx + (N[B + 1] - N[A + 1]) * dy + (N[B + 2] - N[A + 2]) * dz) / l2;
          C[a] += c;
          C[b] += c;
          CN[a]++;
          CN[b]++;
        }
      }
    }
  const M = new Float32Array(nw).fill(1),
    seam = new Uint8Array(nw),
    copies = new Uint8Array(nw);
  for (let i = 0; i < nv; i++) {
    const w = id[i];
    if (W[i] < M[w]) M[w] = W[i];
    if (copies[w] < 2) copies[w]++;
  }
  for (let w = 0; w < nw; w++) {
    C[w] = CN[w] ? Math.max(-60, Math.min(60, C[w] / CN[w])) : 0;
    if (copies[w] > 1) seam[w] = 1;
  }
  //
  const FP = o.seen ? o.seen(X, N, nw) : new Float32Array(nw).fill(o.e0 / 3 || 0.01);
  for (let w = 0; w < nw; w++) if (!(FP[w] < 1e8)) M[w] = 0;
  let open = 0;
  let ne = 0;
  const EL = new Int32Array(nt * 3);
  for (let h = 0; h < cap; h++) if (EA[h] >= 0) EL[ne++] = h;
  //
  let ties = [],
    tieE = null;
  if (o.fade !== 0) {
    const OH = [];
    for (let i = 0; i < ne; i++) if (EC[EL[i]] === 1) OH.push(EL[i]);
    let sm = null;
    if (o.ties !== 0 && OH.length > 8) {
      const R = tieSeams(
        X,
        nw,
        OH.map((h) => EA[h]),
        OH.map((h) => EB[h]),
        OH.length,
        o.tieTol || 0.01,
      );
      ties = R.ties;
      sm = R.seam;
      tieE = new Uint8Array(cap);
    }
    OH.forEach((h, i) => {
      if (sm && sm[i]) {
        tieE[h] = 1;
        return;
      }
      M[EA[h]] = 0;
      M[EB[h]] = 0;
      open++;
    });
  }
  const tie = (A, s = 1) => {
    for (const q of ties)
      for (let k = 0; k < s; k++) {
        const a = A[q.a * s + k],
          b = A[q.b * s + k];
        A[q.v * s + k] = a === b ? a : a + (b - a) * q.t;
      }
  };
  tie(M);
  tie(C);
  tie(N, 3);
  for (const q of ties) {
    const k = q.v * 3,
      l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1;
    N[k] /= l;
    N[k + 1] /= l;
    N[k + 2] /= l;
    FP[q.v] = Math.min(FP[q.a], FP[q.b]);
  }
  //
  const rings = o.rings ?? 3,
    fadeW = o.fadeW || 1.2;
  const S = new Float32Array(nw),
    Q = new Float32Array(nw),
    M2 = new Float32Array(nw);
  for (let r = 0; r < rings; r++) {
    S.fill(0);
    Q.fill(0);
    M2.set(M);
    for (let i = 0; i < ne; i++) {
      const h = EL[i],
        a = EA[h],
        b = EB[h];
      S[a] += C[b];
      Q[a]++;
      S[b] += C[a];
      Q[b]++;
      if (M[a] === M[b]) continue;
      const A = a * 3,
        B = b * 3,
        lim = Math.min(
          1,
          Math.max(
            0.25,
            Math.sqrt((X[B] - X[A]) ** 2 + (X[B + 1] - X[A + 1]) ** 2 + (X[B + 2] - X[A + 2]) ** 2) / fadeW,
          ),
        );
      if (M[a] + lim < M2[b]) M2[b] = M[a] + lim;
      if (M[b] + lim < M2[a]) M2[a] = M[b] + lim;
    }
    for (let w = 0; w < nw; w++) if (Q[w]) C[w] = 0.5 * C[w] + (0.5 * S[w]) / Q[w];
    M.set(M2);
    tie(M);
    tie(C);
  }
  //
  const e0 = o.e0 || 0.012,
    JM = o.jmax || 6,
    JT = new Uint8Array(nt),
    JE = new Uint8Array(cap).fill(15),
    JV = new Uint8Array(nw).fill(15);
  const EV = new Float32Array(nw),
    EN = new Float32Array(nw),
    ppe = o.ppe || 3;
  for (let t = 0; t < nt; t++) {
    const a = id[I[t * 3]],
      b = id[I[t * 3 + 1]],
      c = id[I[t * 3 + 2]];
    const ux = X[b * 3] - X[a * 3],
      uy = X[b * 3 + 1] - X[a * 3 + 1],
      uz = X[b * 3 + 2] - X[a * 3 + 2],
      vx = X[c * 3] - X[a * 3],
      vy = X[c * 3 + 1] - X[a * 3 + 1],
      vz = X[c * 3 + 2] - X[a * 3 + 2];
    const ar = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    const lmax = Math.sqrt(
      Math.max(
        ux * ux + uy * uy + uz * uz,
        vx * vx + vy * vy + vz * vz,
        (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2,
      ),
    );
    const E = Math.max(Math.sqrt(ar * 2.31), lmax * 0.6);
    let J = Math.max(0, Math.min(JM, Math.round(Math.log2(Math.max(E, 1e-6) / e0))));
    if (a === b || b === c || a === c) J = 0;
    else {
      EV[a] += E;
      EV[b] += E;
      EV[c] += E;
      EN[a]++;
      EN[b]++;
      EN[c]++;
    }
    JT[t] = J;
  }
  for (let t = 0; t < nt; t++) {
    if (TE[t * 3] < 0 || TE[t * 3 + 1] < 0 || TE[t * 3 + 2] < 0) continue;
    for (let k = 0; k < 3; k++) {
      const h = TE[t * 3 + k],
        w = id[I[t * 3 + k]];
      if (h >= 0 && JT[t] < JE[h]) JE[h] = JT[t];
      if (JT[t] < JV[w]) JV[w] = JT[t];
    }
  }
  if (tieE) for (let i = 0; i < ne; i++) if (tieE[EL[i]]) JE[EL[i]] = 0;
  if (o.reg) {
    const ER = new Int16Array(cap).fill(-1);
    for (let t = 0; t < nt; t++)
      for (let k = 0; k < 3; k++) {
        const h = TE[t * 3 + k];
        if (h < 0) continue;
        if (ER[h] < 0) ER[h] = o.reg[t];
        else if (ER[h] !== o.reg[t]) JE[h] = 0;
      }
  }
  //
  const LM = new Float32Array(nw);
  for (let w = 0; w < nw; w++) {
    EV[w] = EN[w] ? EV[w] / EN[w] : e0;
    LM[w] = FP[w] < 1e8 ? Math.max(0, Math.min(12, Math.log2((FP[w] * ppe) / e0))) : 12;
  }
  for (let r = 0; r < (o.rings === 0 ? 0 : 3); r++) {
    M2.set(LM);
    for (let i = 0; i < ne; i++) {
      const h = EL[i],
        a = EA[h],
        b = EB[h];
      if (LM[a] + 0.5 < M2[b]) M2[b] = LM[a] + 0.5;
      if (LM[b] + 0.5 < M2[a]) M2[a] = LM[b] + 0.5;
    }
    LM.set(M2);
    tie(LM);
  }
  const reach = o.reach ?? 99;
  //
  let FN = null;
  if (o.fine) {
    FN = new Uint8Array(nw);
    for (let i = 0; i < nv; i++) if (o.fine[i] > 0.5) FN[id[i]] = 1;
  }
  tie(EV);
  const ext = new Uint32Array(o.rings === 0 ? 0 : nv * 6);
  for (let i = 0; i < ext.length / 6; i++) {
    const w = id[i],
      k = w * 3,
      o6 = i * 6;
    ext[o6] = octEnc(N[k], N[k + 1], N[k + 2]);
    ext[o6 + 1] = (half(C[w]) | (half(M[w]) << 16)) >>> 0;
    ext[o6 + 2] = Wd.src[w];
    ext[o6 + 3] = seam[w] | (Math.min(JV[w], 15) << 4);
    ext[o6 + 4] = (half(Math.min(FP[w], 100)) | (half(EV[w]) << 16)) >>> 0;
    ext[o6 + 5] = half(LM[w]);
  }
  //
  const size = Math.max(box.hi[0] - box.lo[0], box.hi[1] - box.lo[1], box.hi[2] - box.lo[2], 1e-3),
    q = 1023 / size;
  const key = new Uint32Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * st,
      b = I[t * 3 + 1] * st,
      c = I[t * 3 + 2] * st;
    const x = ((F[a] + F[b] + F[c]) / 3 - box.lo[0]) * q,
      y = ((F[a + 1] + F[b + 1] + F[c + 1]) / 3 - box.lo[1]) * q,
      z = ((F[a + 2] + F[b + 2] + F[c + 2]) / 3 - box.lo[2]) * q;
    const wa = id[I[t * 3]],
      wb = id[I[t * 3 + 1]],
      wc = id[I[t * 3 + 2]];
    const lm = Math.min(LM[wa], LM[wb], LM[wc]),
      live =
        (M[wa] > 0.01 || M[wb] > 0.01 || M[wc] > 0.01) &&
        lm < JT[t] - 0.15 &&
        lm < reach &&
        (!FN || FN[wa] || FN[wb] || FN[wc]);
    const cls = live ? JT[t] : 0;
    const mo = (spread10(x | 0) | (spread10(y | 0) << 1) | (spread10(z | 0) << 2)) >>> 0;
    key[t] = o.reg ? ((o.reg[t] << 26) | (cls << 23) | (mo >>> 7)) >>> 0 : ((cls << 27) | (mo >>> 3)) >>> 0;
  }
  const sh0 = o.reg ? 23 : 27,
    clsOf = (k) => (k >>> sh0) & 7;
  let src = new Uint32Array(nt),
    dst = new Uint32Array(nt);
  for (let t = 0; t < nt; t++) src[t] = t;
  const cnt = new Uint32Array(1024);
  for (let sh = 0; sh < 32; sh += 10) {
    cnt.fill(0);
    for (let t = 0; t < nt; t++) cnt[(key[src[t]] >>> sh) & 1023]++;
    let s = 0;
    for (let i = 0; i < 1024; i++) {
      const c = cnt[i];
      cnt[i] = s;
      s += c;
    }
    for (let t = 0; t < nt; t++) dst[cnt[(key[src[t]] >>> sh) & 1023]++] = src[t];
    const tmp = src;
    src = dst;
    dst = tmp;
  }
  const idx = new Uint32Array(nt * 3),
    tri = new Uint32Array(nt);
  for (let t = 0; t < nt; t++) {
    const s = src[t];
    let f = JT[s];
    for (let k = 0; k < 3; k++) {
      idx[t * 3 + k] = I[s * 3 + k];
      const h = TE[s * 3 + k];
      f |= (h >= 0 ? JE[h] : 0) << (4 + 4 * k);
    }
    tri[t] = f;
  }
  //
  const first = [],
    count = [],
    cls = [],
    creg = [],
    want = o.want || 1500,
    rmax = o.rmax || 6;
  for (let t = 0; t < nt;) {
    const K0 = key[src[t]] >>> sh0,
      J = clsOf(key[src[t]]);
    let e = t,
      load = 0;
    const p0 = idx[t * 3] * st,
      x0 = F[p0],
      y0 = F[p0 + 1],
      z0 = F[p0 + 2];
    while (e < nt && key[src[e]] >>> sh0 === K0) {
      if (!J) {
        if (e - t >= 512) break;
      } else {
        const lm = Math.min(LM[id[idx[e * 3]]], LM[id[idx[e * 3 + 1]]], LM[id[idx[e * 3 + 2]]]),
          L = Math.max(1, Math.min(J, Math.ceil(J - lm - (o.slack || 0))));
        const c = 1 << (2 * L);
        if (e > t && (load + c > want || e - t >= 128)) break;
        const p = idx[e * 3] * st,
          R = Math.max(rmax, e0 * (1 << J) * 4);
        if (e > t && (F[p] - x0) ** 2 + (F[p + 1] - y0) ** 2 + (F[p + 2] - z0) ** 2 > R * R) break;
        load += c;
      }
      e++;
    }
    first.push(t);
    count.push(e - t);
    cls.push(J);
    if (o.reg) creg.push(o.reg[src[t]]);
    t = e;
  }
  const nc = first.length,
    sph = new Float32Array(nc * 4),
    cone = new Float32Array(nc * 4),
    lmin = new Float32Array(nc);
  for (let c = 0; c < nc; c++) {
    const a = first[c] * 3,
      b = a + count[c] * 3;
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9,
      nx = 0,
      ny = 0,
      nz = 0,
      lm = 99;
    for (let i = a; i < b; i++) {
      const v = idx[i],
        p = v * st,
        w = id[v];
      const x = F[p],
        y = F[p + 1],
        z = F[p + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
      nx += N[w * 3];
      ny += N[w * 3 + 1];
      nz += N[w * 3 + 2];
      if (LM[w] < lm) lm = LM[w];
    }
    lmin[c] = lm;
    const cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2,
      cz = (z0 + z1) / 2;
    let r = 0;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    let md = 1;
    for (let i = a; i < b; i += 3) {
      const p = idx[i] * st,
        p1 = idx[i + 1] * st,
        p2 = idx[i + 2] * st;
      for (let k = 0; k < 3; k++) {
        const v = idx[i + k] * st;
        const d = (F[v] - cx) ** 2 + (F[v + 1] - cy) ** 2 + (F[v + 2] - cz) ** 2;
        if (d > r) r = d;
      }
      const ux = F[p1] - F[p],
        uy = F[p1 + 1] - F[p + 1],
        uz = F[p1 + 2] - F[p + 2],
        vx = F[p2] - F[p],
        vy = F[p2 + 1] - F[p + 1],
        vz = F[p2 + 2] - F[p + 2];
      const fx = uy * vz - uz * vy,
        fy = uz * vx - ux * vz,
        fz = ux * vy - uy * vx,
        fl = Math.hypot(fx, fy, fz);
      if (fl > 1e-12) {
        const d = (fx * nx + fy * ny + fz * nz) / fl;
        if (d < md) md = d;
      }
    }
    sph[c * 4] = cx;
    sph[c * 4 + 1] = cy;
    sph[c * 4 + 2] = cz;
    sph[c * 4 + 3] = Math.sqrt(r);
    cone[c * 4] = nx;
    cone[c * 4 + 1] = ny;
    cone[c * 4 + 2] = nz;
    cone[c * 4 + 3] = md;
  }
  //
  const NSMP = 16,
    smp = new Float32Array(nc * NSMP * 3);
  for (let c = 0; c < nc; c++) {
    if (!cls[c]) continue;
    const n = count[c];
    for (let k = 0; k < NSMP; k++) {
      const t = (first[c] + Math.min(n - 1, Math.floor(((k + 0.5) * n) / NSMP))) * 3,
        a = idx[t] * st,
        b = idx[t + 1] * st,
        q = idx[t + 2] * st,
        o3 = (c * NSMP + k) * 3;
      const wa = n >= NSMP ? 1 / 3 : [1 / 3, 0.8, 0.1, 0.1][k & 3],
        wb = n >= NSMP ? 1 / 3 : [1 / 3, 0.1, 0.8, 0.1][k & 3],
        wc = 1 - wa - wb;
      for (let j = 0; j < 3; j++) smp[o3 + j] = F[a + j] * wa + F[b + j] * wb + F[q + j] * wc;
    }
  }
  //
  let cm = null;
  if (o.chunks) {
    const tm = new Uint8Array(nt).fill(0xff);
    for (const c of o.chunks) tm.fill(c.mask ?? 0xff, c.first / 3, (c.first + c.count) / 3);
    cm = new Uint8Array(nc);
    for (let c = 0; c < nc; c++) {
      let m = 0;
      for (let t = first[c], z = t + count[c]; t < z; t++) m |= tm[src[t]];
      cm[c] = m;
    }
  }
  //
  let T = null;
  if (ties.length) {
    const of = new Int32Array(nw).fill(-1);
    ties.forEach((q, i) => (of[q.v] = i));
    const L = [];
    for (let i = 0; i < nv; i++) {
      const j = of[id[i]];
      if (j < 0) continue;
      const q = ties[j];
      L.push(i, Wd.src[q.a], Wd.src[q.b], Math.round(q.t * 65535));
    }
    T = Uint32Array.from(L);
  }
  let seenN = 0;
  for (let w = 0; w < nw; w++) if (M[w] > 0.01) seenN++;
  return {
    idx,
    tri,
    ext,
    src,
    cm,
    ties: T,
    smp,
    NSMP,
    creg: o.reg ? Uint8Array.from(creg) : null,
    sph,
    cone,
    lmin,
    nc,
    nt,
    open,
    seen: seenN / Math.max(1, nw),
    first: Uint32Array.from(first),
    count: Uint32Array.from(count),
    cls: Uint8Array.from(cls),
  };
}
