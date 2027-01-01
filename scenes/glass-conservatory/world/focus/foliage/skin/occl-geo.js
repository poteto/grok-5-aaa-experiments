const now = () => performance.now();
export { now };

export class Buf {
  constructor(n = 4096) {
    this.a = new Float32Array(n);
    this.n = 0;
  }
  need(k) {
    if (this.n + k > this.a.length) {
      const b = new Float32Array(Math.max(this.a.length * 2, this.n + k));
      b.set(this.a.subarray(0, this.n));
      this.a = b;
    }
  }
}

export function usable(g) {
  return !!g && g.position && g.position.length >= 9 && g.index && g.index.length >= 3;
}

export function boundsOf(P) {
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    if (!(x - x === 0 && y - y === 0 && z - z === 0)) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return [x0, y0, z0, x1, y1, z1];
}

function pieces(P, I, nv) {
  const par = new Int32Array(nv);
  for (let i = 0; i < nv; i++) par[i] = i;
  const find = (i) => {
    while (par[i] !== i) {
      par[i] = par[par[i]];
      i = par[i];
    }
    return i;
  };
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (a >= nv || b >= nv || c >= nv) continue;
    let ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      if (ra < rb) par[rb] = ra;
      else {
        par[ra] = rb;
        ra = rb;
      }
    }
    const rc = find(c);
    if (ra !== rc) {
      if (ra < rc) par[rc] = ra;
      else par[ra] = rc;
    }
  }
  let roots = 0;
  for (let i = 0; i < nv; i++) if (par[i] === i) roots++;
  if (roots * 3 < (I.length / 3) * 1.5) {
    for (let i = 0; i < nv; i++) par[i] = find(i);
    return par;
  }
  let cap = 1024;
  while (cap < nv * 1.6) cap *= 2;
  const H = new Int32Array(cap),
    mask = cap - 1,
    Q = 2000;
  const qx = new Int32Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    const o = i * 3,
      x = Math.round(P[o] * Q) | 0,
      y = Math.round(P[o + 1] * Q) | 0,
      z = Math.round(P[o + 2] * Q) | 0;
    qx[o] = x;
    qx[o + 1] = y;
    qx[o + 2] = z;
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & mask;
    for (;;) {
      const j = H[h] - 1;
      if (j < 0) {
        H[h] = i + 1;
        break;
      }
      const p = j * 3;
      if (qx[p] === x && qx[p + 1] === y && qx[p + 2] === z) {
        const ra = find(i),
          rb = find(j);
        if (ra !== rb) {
          if (ra < rb) par[rb] = ra;
          else par[ra] = rb;
        }
        break;
      }
      h = (h + 1) & mask;
    }
  }
  for (let i = 0; i < nv; i++) par[i] = find(i);
  return par;
}

export function analyse(g, cell) {
  const P = g.position,
    N = g.normal && g.normal.length >= P.length ? g.normal : null,
    I = g.index,
    nv = (P.length / 3) | 0;
  const par = pieces(P, I, nv);
  const va = new Float32Array(nv),
    ca = new Float32Array(nv);
  const fn = N ? null : new Float32Array(nv * 3);
  let total = 0;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (a >= nv || b >= nv || c >= nv) continue;
    const A = a * 3,
      B = b * 3,
      C = c * 3;
    const ux = P[B] - P[A],
      uy = P[B + 1] - P[A + 1],
      uz = P[B + 2] - P[A + 2],
      vx = P[C] - P[A],
      vy = P[C + 1] - P[A + 1],
      vz = P[C + 2] - P[A + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const ar = 0.5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(ar > 0 && ar < 1e6)) continue;
    const s = ar / 3;
    va[a] += s;
    va[b] += s;
    va[c] += s;
    ca[par[a]] += ar;
    total += ar;
    if (fn)
      for (const k of [A, B, C]) {
        fn[k] += nx;
        fn[k + 1] += ny;
        fn[k + 2] += nz;
      }
  }
  const NN = N || fn;
  const of = new Int32Array(nv).fill(-1),
    first = new Int32Array(nv).fill(-1);
  const lim = cell * cell * 1.5,
    inv = 1 / cell;
  let cap = 1024;
  while (cap < nv / 2) cap *= 2;
  const HK = new Int32Array(cap * 4),
    HV = new Int32Array(cap),
    mask = cap - 1;
  let max = 1024,
    acc = new Float32Array(max * 7),
    n = 0,
    anySplit = false;
  const grow = () => {
    if (n >= max) {
      max *= 2;
      const b = new Float32Array(max * 7);
      b.set(acc);
      acc = b;
    }
  };
  let used = 0;
  for (let i = 0; i < nv; i++) {
    const r = par[i],
      A = ca[r];
    if (!(A > 0)) continue;
    const o = i * 3,
      x = P[o],
      y = P[o + 1],
      z = P[o + 2];
    let k;
    if (A <= lim || used > cap * 0.8) {
      k = first[r];
      if (k < 0) {
        grow();
        k = first[r] = n++;
      }
    } else {
      anySplit = true;
      const cx = Math.floor(x * inv) | 0,
        cy = Math.floor(y * inv) | 0,
        cz = Math.floor(z * inv) | 0;
      let h =
        (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791) ^ Math.imul(r, 2654435761)) & mask;
      for (;;) {
        const v = HV[h];
        const q = h * 4;
        if (v === 0) {
          grow();
          k = n++;
          HV[h] = k + 1;
          HK[q] = cx;
          HK[q + 1] = cy;
          HK[q + 2] = cz;
          HK[q + 3] = r;
          used++;
          break;
        }
        if (HK[q] === cx && HK[q + 1] === cy && HK[q + 2] === cz && HK[q + 3] === r) {
          k = v - 1;
          break;
        }
        h = (h + 1) & mask;
      }
    }
    of[i] = k;
    const w = va[i] + 1e-12,
      q = k * 7;
    let nx = NN[o],
      ny = NN[o + 1],
      nz = NN[o + 2];
    if (fn) {
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
    }
    if (nx * acc[q + 3] + ny * acc[q + 4] + nz * acc[q + 5] < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    acc[q] += x * w;
    acc[q + 1] += y * w;
    acc[q + 2] += z * w;
    acc[q + 3] += nx * w;
    acc[q + 4] += ny * w;
    acc[q + 5] += nz * w;
    acc[q + 6] += w;
  }
  const pos = new Float32Array(n * 3),
    nrm = new Float32Array(n * 3),
    area = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const q = k * 7,
      w = acc[q + 6],
      o = k * 3;
    pos[o] = acc[q] / w;
    pos[o + 1] = acc[q + 1] / w;
    pos[o + 2] = acc[q + 2] / w;
    const l = Math.sqrt(acc[q + 3] ** 2 + acc[q + 4] ** 2 + acc[q + 5] ** 2);
    if (l > 0) {
      nrm[o] = acc[q + 3] / l;
      nrm[o + 1] = acc[q + 4] / l;
      nrm[o + 2] = acc[q + 5] / l;
    } else nrm[o + 1] = 1;
    area[k] = w;
  }
  return { n, nv, pos, nrm, area, of, va, total, split: anySplit ? { par, ca, lim } : null, cell };
}

export function spread(g, R, val) {
  const out = new Float32Array(R.nv),
    of = R.of;
  for (let i = 0; i < R.nv; i++) out[i] = of[i] >= 0 ? val[of[i]] : 0;
  const S = R.split;
  if (!S) return out;
  const I = g.index,
    nv = R.nv,
    idx = new Int32Array(nv).fill(-1),
    back = [];
  for (let i = 0; i < nv; i++)
    if (S.ca[S.par[i]] > S.lim) {
      idx[i] = back.length;
      back.push(i);
    }
  const m = back.length;
  if (!m) return out;
  const T = new Int32Array(I.length);
  let nt = 0;
  for (let t = 0; t + 2 < I.length; t += 3)
    if (I[t] < nv && idx[I[t]] >= 0) {
      T[nt++] = idx[I[t]];
      T[nt++] = idx[I[t + 1]];
      T[nt++] = idx[I[t + 2]];
    }
  const val2 = new Float32Array(m),
    sum = new Float32Array(m),
    cnt = new Float32Array(m);
  for (let i = 0; i < m; i++) val2[i] = out[back[i]];
  for (let it = 0; it < 4; it++) {
    sum.fill(0);
    cnt.fill(0);
    for (let t = 0; t < nt; t += 3) {
      const a = T[t],
        b = T[t + 1],
        c = T[t + 2],
        s = val2[a] + val2[b] + val2[c];
      sum[a] += s;
      sum[b] += s;
      sum[c] += s;
      cnt[a] += 3;
      cnt[b] += 3;
      cnt[c] += 3;
    }
    for (let i = 0; i < m; i++) if (cnt[i] > 0) val2[i] = sum[i] / cnt[i];
  }
  for (let i = 0; i < m; i++) out[back[i]] = val2[i];
  return out;
}

export function samples(g, spacing, maxPer = 64, clip = null) {
  const c0 = clip ? clip.o : null,
    c1 = clip
      ? [clip.o[0] + clip.nx * clip.cell, clip.o[1] + clip.ny * clip.cell, clip.o[2] + clip.nz * clip.cell]
      : null;
  const P = g.position,
    I = g.index,
    nv = (P.length / 3) | 0,
    B = new Buf(Math.max(64, ((I.length / 3) * 4) | 0));
  const s2 = spacing * spacing;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (a >= nv || b >= nv || c >= nv) continue;
    const A = a * 3,
      Bb = b * 3,
      C = c * 3,
      ax = P[A],
      ay = P[A + 1],
      az = P[A + 2];
    const ux = P[Bb] - ax,
      uy = P[Bb + 1] - ay,
      uz = P[Bb + 2] - az,
      vx = P[C] - ax,
      vy = P[C + 1] - ay,
      vz = P[C + 2] - az;
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      ar = 0.5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(ar > 0 && ar < 1e5)) continue;
    const e1 = ux * ux + uy * uy + uz * uz,
      e2 = vx * vx + vy * vy + vz * vz,
      el = e1 > e2 ? e1 : e2;
    if (el <= s2 * 2.5) {
      B.need(4);
      const D = B.a,
        o = B.n;
      D[o] = ax + (ux + vx) / 3;
      D[o + 1] = ay + (uy + vy) / 3;
      D[o + 2] = az + (uz + vz) / 3;
      D[o + 3] = ar;
      B.n += 4;
      continue;
    }
    if (c0) {
      let out = false;
      for (let r = 0; r < 3; r++) {
        const a0 = P[A + r],
          b0 = P[Bb + r],
          d0 = P[C + r];
        if (Math.max(a0, b0, d0) < c0[r] || Math.min(a0, b0, d0) > c1[r]) {
          out = true;
          break;
        }
      }
      if (out) continue;
    }
    const k = Math.min(maxPer, Math.max(2, Math.ceil(Math.max(ar / s2, Math.sqrt(el / s2)))));
    B.need(k * 4);
    const D = B.a;
    let o = B.n;
    for (let j = 0; j < k; j++) {
      let u = (j * 0.7548776662 + 0.5) % 1,
        v = (j * 0.569840291 + 0.5) % 1;
      if (u + v > 1) {
        u = 1 - u;
        v = 1 - v;
      }
      D[o] = ax + ux * u + vx * v;
      D[o + 1] = ay + uy * u + vy * v;
      D[o + 2] = az + uz * u + vz * v;
      D[o + 3] = ar / k;
      o += 4;
    }
    B.n = o;
  }
  return B.a.subarray(0, B.n);
}
