const INF = 3.0e38;

function readMesh(mesh) {
  const P = mesh.positions,
    st = mesh.stride || 3,
    off = mesh.offset || 0;
  const nv = Math.floor(P.length / st);
  const I = mesh.indices || Uint32Array.from({ length: nv }, (_, i) => i);
  return { P, st, off, nv, I };
}

export function weld(mesh) {
  const { P, st, off, nv } = readMesh(mesh);
  let tol = mesh.weldTolerance;
  if (tol === undefined) {
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity,
      big = 0;
    for (let i = 0, p = off; i < nv; i++, p += st) {
      const x = P[p],
        y = P[p + 1],
        z = P[p + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    big = Math.max(Math.abs(x0), Math.abs(y0), Math.abs(z0), Math.abs(x1), Math.abs(y1), Math.abs(z1));
    tol = nv ? Math.max(Math.max(x1 - x0, y1 - y0, z1 - z0) * 1e-6, big * 3e-7) : 0;
  }
  let cap = 1024;
  while (cap < nv * 2) cap *= 2;
  const tab = new Int32Array(cap).fill(-1),
    mask = cap - 1;
  const id = new Int32Array(nv),
    src = new Int32Array(nv);
  let n = 0;
  if (!(tol > 0)) {
    const F = new Float32Array(3),
      U = new Uint32Array(F.buffer);
    for (let i = 0; i < nv; i++) {
      const p = i * st + off;
      F[0] = P[p] + 0;
      F[1] = P[p + 1] + 0;
      F[2] = P[p + 2] + 0;
      let h = Math.imul(U[0], 73856093) ^ Math.imul(U[1], 19349663) ^ Math.imul(U[2], 83492791);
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
        const s = src[q] * st + off;
        if (Math.fround(P[s]) === F[0] && Math.fround(P[s + 1]) === F[1] && Math.fround(P[s + 2]) === F[2]) {
          id[i] = q;
          break;
        }
        h = (h + 1) & mask;
      }
    }
    return { id, src: src.subarray(0, n), count: n };
  }
  const inv = 1 / (tol * 8),
    t2 = tol * tol;
  const slot = (a, b, c) => {
    let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    return (h ^ (h >>> 12)) & mask;
  };
  const find = (a, b, c, x, y, z) => {
    for (let h = slot(a, b, c); ; h = (h + 1) & mask) {
      const q = tab[h];
      if (q < 0) return -1;
      const s = src[q] * st + off;
      const dx = P[s] - x,
        dy = P[s + 1] - y,
        dz = P[s + 2] - z;
      if (dx * dx + dy * dy + dz * dz <= t2) return q;
    }
  };
  const side = (f) => (f < 0.125 ? -1 : f > 0.875 ? 1 : 0);
  for (let i = 0; i < nv; i++) {
    const p = i * st + off,
      x = P[p],
      y = P[p + 1],
      z = P[p + 2];
    const fx = x * inv,
      fy = y * inv,
      fz = z * inv,
      a = Math.floor(fx),
      b = Math.floor(fy),
      c = Math.floor(fz);
    let q = find(a, b, c, x, y, z);
    if (q < 0) {
      const sa = side(fx - a),
        sb = side(fy - b),
        sc = side(fz - c);
      if (sa | sb | sc)
        for (let k = 1; k < 8 && q < 0; k++) {
          const da = k & 1 ? sa : 0,
            db = k & 2 ? sb : 0,
            dc = k & 4 ? sc : 0;
          if ((k & 1 && !sa) || (k & 2 && !sb) || (k & 4 && !sc)) continue;
          q = find(a + da, b + db, c + dc, x, y, z);
        }
    }
    if (q < 0) {
      let h = slot(a, b, c);
      while (tab[h] >= 0) h = (h + 1) & mask;
      tab[h] = q = n;
      src[n++] = i;
    }
    id[i] = q;
  }
  return { id, src: src.subarray(0, n), count: n };
}
function prepare(mesh, o) {
  const { P, st, off, nv, I } = readMesh(mesh);
  const W = weld(mesh);
  const X = new Float64Array(W.count * 3);
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < W.count; i++) for (let k = 0; k < 3; k++) X[i * 3 + k] = P[W.src[i] * st + off + k];
  const T = new Uint32Array(I.length);
  let n = 0;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      A = W.id[a],
      B = W.id[b],
      C = W.id[c];
    if (A === B || B === C || A === C) continue;
    T[n++] = a;
    T[n++] = b;
    T[n++] = c;
  }
  for (let i = 0; i < n; i++) {
    const g = W.id[T[i]] * 3;
    for (let k = 0; k < 3; k++) {
      const v = X[g + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  }
  if (!n) (lo.fill(0), hi.fill(0));
  const poses = (o.poses || []).map((q) => {
    const A = q.positions || q,
      s = q.stride || st,
      f = q.offset ?? off,
      Y = new Float64Array(W.count * 3);
    for (let i = 0; i < W.count; i++) for (let k = 0; k < 3; k++) Y[i * 3 + k] = A[W.src[i] * s + f + k];
    return Y;
  });
  const seam = new Uint8Array(W.count),
    seen = new Uint8Array(nv);
  let part = null;
  if (o.separate)
    part = typeof o.separate === 'function' ? Float64Array.from({ length: nv }, (_, i) => o.separate(i)) : o.separate;
  for (let i = 0; i < n; i++) {
    const v = T[i];
    if (seen[v]) continue;
    seen[v] = 1;
    const w = W.id[v];
    if (seam[w] < 255) seam[w]++;
  }
  for (let w = 0; w < W.count; w++) seam[w] = seam[w] > (o.maxCopies || 4) ? 255 : Math.max(0, seam[w] - 1);
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  const at = o.attrs,
    NC = at && at.n > 0 && at.data && at.data.length >= nv * at.n ? at.n | 0 : 0;
  let E2 = 0;
  if (NC) {
    let c = 0;
    for (let t = 0, st = 3 * Math.max(1, (n / 6000) | 0); t < n; t += st) {
      const a = W.id[T[t]] * 3,
        b = W.id[T[t + 1]] * 3;
      E2 += (X[a] - X[b]) ** 2 + (X[a + 1] - X[b + 1]) ** 2 + (X[a + 2] - X[b + 2]) ** 2;
      c++;
    }
    E2 = c ? E2 / c : 0;
  }
  return { W, X, poses, seam, part, T: T.subarray(0, n), nv, size, NC, AV: NC ? at.data : null, E2 };
}

class Scratch {
  constructor(globalCount) {
    this.local = new Int32Array(globalCount).fill(-1);
    this.cap = 0;
    this.grow(4096);
  }
  grow(nt) {
    if (nt <= this.cap) return;
    this.cap = nt;
    const nc = nt * 3;
    this.T = new Int32Array(nc);
    this.A = new Uint32Array(nc);
    this.next = new Int32Array(nc);
    this.dead = new Uint8Array(nt);
    this.head = new Int32Array(nc);
    this.gid = new Int32Array(nc);
    this.lock = new Uint8Array(nc);
    this.border = new Uint8Array(nc);
    this.stamp = new Int32Array(nc);
    this.mark = new Int32Array(nc);
    this.hk = new Float64Array(nc * 4);
    this.ha = new Int32Array(nc * 4);
    this.hb = new Int32Array(nc * 4);
    this.hs = new Int32Array(nc * 4);
    this.Q = null;
  }
}

function collapse(G, S, I, target, maxErr, locked, o) {
  const nt = I.length / 3;
  S.grow(nt);
  const { T, A, next, dead, head, gid, lock, border, stamp, mark } = S,
    loc = S.local,
    id = G.W.id;
  let m = 0;
  for (let i = 0; i < I.length; i++) {
    const g = id[I[i]];
    let l = loc[g];
    if (l < 0) {
      l = loc[g] = m++;
      gid[l] = g;
      head[l] = -1;
      border[l] = 0;
      stamp[l] = 0;
      mark[l] = 0;
      lock[l] = (locked && locked(g)) || (G.seam[g] === 255 && !o.loose) ? 1 : 0;
    }
    T[i] = l;
    A[i] = I[i];
    next[i] = head[l];
    head[l] = i;
  }
  dead.fill(0, 0, nt);
  const shapes = [G.X, ...G.poses],
    NS = shapes.length,
    QS = 11 * NS;
  if (!S.Q || S.Q.length < S.cap * 3 * QS) {
    S.Q = new Float64Array(S.cap * 3 * QS);
    S.XS = shapes.map(() => new Float64Array(S.cap * 9));
  }
  const Q = S.Q,
    XS = S.XS;
  Q.fill(0, 0, m * QS);
  for (let s = 0; s < NS; s++) {
    const Y = shapes[s],
      Z = XS[s],
      g0 = gid[0] * 3,
      ox = Y[g0],
      oy = Y[g0 + 1],
      oz = Y[g0 + 2];
    for (let i = 0; i < m; i++) {
      const g = gid[i] * 3;
      Z[i * 3] = Y[g] - ox;
      Z[i * 3 + 1] = Y[g + 1] - oy;
      Z[i * 3 + 2] = Y[g + 2] - oz;
    }
  }
  const X = XS[0];
  const scale = 1 / (G.size * G.size);
  const addQ = (q, a, b, c, d, w) => {
    Q[q] += a * a * w;
    Q[q + 1] += a * b * w;
    Q[q + 2] += a * c * w;
    Q[q + 3] += a * d * w;
    Q[q + 4] += b * b * w;
    Q[q + 5] += b * c * w;
    Q[q + 6] += b * d * w;
    Q[q + 7] += c * c * w;
    Q[q + 8] += c * d * w;
    Q[q + 9] += d * d * w;
  };
  const open = new Uint8Array(nt);
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const a = T[t * 3 + k],
        b = T[t * 3 + ((k + 1) % 3)];
      let sh = false;
      for (let c = head[a]; c >= 0; c = next[c]) {
        const u = c - (c % 3);
        if (u !== t * 3 && (T[u] === b || T[u + 1] === b || T[u + 2] === b)) {
          sh = true;
          break;
        }
      }
      if (!sh) {
        open[t] |= 1 << k;
        border[a] = border[b] = 1;
      }
    }
  if (o.lockBorder) for (let i = 0; i < m; i++) if (border[i]) lock[i] = 1;
  const eps = G.size * G.size * 1e-14;
  for (let s = 0; s < NS; s++) {
    const Y = XS[s],
      qo = s * 11;
    for (let t = 0; t < nt; t++) {
      const a = T[t * 3] * 3,
        b = T[t * 3 + 1] * 3,
        c = T[t * 3 + 2] * 3;
      const ux = Y[b] - Y[a],
        uy = Y[b + 1] - Y[a + 1],
        uz = Y[b + 2] - Y[a + 2],
        vx = Y[c] - Y[a],
        vy = Y[c + 1] - Y[a + 1],
        vz = Y[c + 2] - Y[a + 2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l < eps) continue;
      nx /= l;
      ny /= l;
      nz /= l;
      const d = -(nx * Y[a] + ny * Y[a + 1] + nz * Y[a + 2]),
        w = l * scale;
      for (let k = 0; k < 3; k++) {
        const q = T[t * 3 + k] * QS + qo;
        addQ(q, nx, ny, nz, d, w);
        Q[q + 10] += w;
      }
      if (open[t])
        for (let k = 0; k < 3; k++) {
          if (!(open[t] & (1 << k))) continue;
          const e0 = T[t * 3 + k],
            e1 = T[t * 3 + ((k + 1) % 3)];
          const ex = Y[e1 * 3] - Y[e0 * 3],
            ey = Y[e1 * 3 + 1] - Y[e0 * 3 + 1],
            ez = Y[e1 * 3 + 2] - Y[e0 * 3 + 2];
          let bx = ey * nz - ez * ny,
            by = ez * nx - ex * nz,
            bz = ex * ny - ey * nx;
          const bl = Math.sqrt(bx * bx + by * by + bz * bz);
          if (bl < eps) continue;
          bx /= bl;
          by /= bl;
          bz /= bl;
          const bd = -(bx * Y[e0 * 3] + by * Y[e0 * 3 + 1] + bz * Y[e0 * 3 + 2]),
            bw = bl * bl * 10 * scale;
          addQ(e0 * QS + qo, bx, by, bz, bd, bw);
          addQ(e1 * QS + qo, bx, by, bz, bd, bw);
        }
    }
  }
  const lenW = o.lengthWeight ?? 0.0005;
  const NC = G.NC,
    AV = G.AV,
    attrErr = Math.max(0, +(o.attrError ?? 0.2) || 0);
  const attr = (a, b) => {
    const bx = X[b * 3],
      by = X[b * 3 + 1],
      bz = X[b * 3 + 2],
      px = X[a * 3] - bx,
      py = X[a * 3 + 1] - by,
      pz = X[a * 3 + 2] - bz;
    let best = -Infinity,
      bu = 0,
      bv = 0,
      cu = 0,
      cv = 0,
      ga = A[head[a]] * NC,
      gb = A[head[b]] * NC;
    for (let c = head[a]; c >= 0; c = next[c]) {
      const k = c % 3,
        t3 = c - k,
        i1 = t3 + (k === 2 ? 0 : k + 1),
        i2 = t3 + (k === 0 ? 2 : k - 1),
        u = T[i1],
        v = T[i2];
      if (u === b) {
        gb = A[i1] * NC;
        continue;
      }
      if (v === b) {
        gb = A[i2] * NC;
        continue;
      }
      const U = u * 3,
        V = v * 3,
        e1x = X[U] - bx,
        e1y = X[U + 1] - by,
        e1z = X[U + 2] - bz,
        e2x = X[V] - bx,
        e2y = X[V + 1] - by,
        e2z = X[V + 2] - bz;
      const d11 = e1x * e1x + e1y * e1y + e1z * e1z,
        d12 = e1x * e2x + e1y * e2y + e1z * e2z,
        d22 = e2x * e2x + e2y * e2y + e2z * e2z;
      const d1 = px * e1x + py * e1y + pz * e1z,
        d2 = px * e2x + py * e2y + pz * e2z,
        den = d11 * d22 - d12 * d12;
      if (!(den > 0)) continue;
      const s = (d22 * d1 - d12 * d2) / den,
        t = (d11 * d2 - d12 * d1) / den,
        r = 1 - s - t,
        lo = s < t ? (s < r ? s : r) : t < r ? t : r;
      if (lo > best) {
        best = lo;
        bu = s;
        bv = t;
        cu = A[i1] * NC;
        cv = A[i2] * NC;
        ga = A[c] * NC;
        if (lo >= 0) break;
      }
    }
    let e = 0;
    if (best < -0.5) {
      for (let k = 0; k < NC; k++) {
        const d = AV[ga + k] - AV[gb + k];
        e += d * d;
      }
      return e || 0;
    }
    let bw = 1 - bu - bv;
    if (best < 0) {
      if (bu < 0) bu = 0;
      if (bv < 0) bv = 0;
      if (bw < 0) bw = 0;
      const s = 1 / (bu + bv + bw);
      bu *= s;
      bv *= s;
      bw *= s;
    }
    for (let k = 0; k < NC; k++) {
      const d = AV[ga + k] - (AV[gb + k] * bw + AV[cu + k] * bu + AV[cv + k] * bv);
      e += d * d;
    }
    return e || 0;
  };
  const cost = (a, b) => {
    let worst = 0;
    for (let s = 0; s < NS; s++) {
      const Y = XS[s],
        p = a * QS + s * 11,
        q = b * QS + s * 11,
        x = Y[b * 3],
        y = Y[b * 3 + 1],
        z = Y[b * 3 + 2];
      const e =
        ((Q[p] + Q[q]) * x * x +
          2 * (Q[p + 1] + Q[q + 1]) * x * y +
          2 * (Q[p + 2] + Q[q + 2]) * x * z +
          2 * (Q[p + 3] + Q[q + 3]) * x +
          (Q[p + 4] + Q[q + 4]) * y * y +
          2 * (Q[p + 5] + Q[q + 5]) * y * z +
          2 * (Q[p + 6] + Q[q + 6]) * y +
          (Q[p + 7] + Q[q + 7]) * z * z +
          2 * (Q[p + 8] + Q[q + 8]) * z +
          Q[p + 9] +
          Q[q + 9]) /
        Math.max(1e-300, Q[p + 10] + Q[q + 10]);
      if (e > worst) worst = e;
    }
    return worst;
  };
  const len2 = (a, b) => {
    const dx = X[a * 3] - X[b * 3],
      dy = X[a * 3 + 1] - X[b * 3 + 1],
      dz = X[a * 3 + 2] - X[b * 3 + 2];
    return dx * dx + dy * dy + dz * dz;
  };
  let hn = 0;
  const push = (k, a, b) => {
    if (hn === S.hk.length)
      for (const f of ['hk', 'ha', 'hb', 'hs']) {
        const n = new S[f].constructor(hn * 2);
        n.set(S[f]);
        S[f] = n;
      }
    const { hk, ha, hb, hs } = S;
    let i = hn++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hk[p] <= k) break;
      hk[i] = hk[p];
      ha[i] = ha[p];
      hb[i] = hb[p];
      hs[i] = hs[p];
      i = p;
    }
    hk[i] = k;
    ha[i] = a;
    hb[i] = b;
    hs[i] = stamp[a] * 4096 + (stamp[b] & 4095);
  };
  const pop = () => {
    const { hk, ha, hb, hs } = S;
    hn--;
    const k = hk[hn];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= hn) break;
      if (c + 1 < hn && hk[c + 1] < hk[c]) c++;
      if (hk[c] >= k) break;
      hk[i] = hk[c];
      ha[i] = ha[c];
      hb[i] = hb[c];
      hs[i] = hs[c];
      i = c;
    }
    hk[i] = k;
    ha[i] = ha[hn];
    hb[i] = hb[hn];
    hs[i] = hs[hn];
  };
  const lim2 = maxErr * maxErr,
    loose = !!o.loose,
    part = G.part;
  const offer = (a, b) => {
    if (lock[a] || (border[a] && !border[b])) return;
    if (!loose && G.seam[gid[a]] && !G.seam[gid[b]] && !border[a]) return;
    const e = cost(a, b);
    if (e > lim2) return;
    push(e + len2(a, b) * lenW, a, b);
  };
  let tick = 0;
  const offerAll = (a) => {
    tick++;
    for (let c = head[a]; c >= 0; c = next[c]) {
      const t3 = c - (c % 3),
        k = c - t3;
      for (let j = 1; j < 3; j++) {
        const b = T[t3 + ((k + j) % 3)];
        if (mark[b] !== tick) {
          mark[b] = tick;
          offer(a, b);
          offer(b, a);
        }
      }
    }
  };
  for (let a = 0; a < m; a++) {
    if (lock[a]) continue;
    tick++;
    for (let c = head[a]; c >= 0; c = next[c]) {
      const t3 = c - (c % 3),
        k = c - t3;
      for (let j = 1; j < 3; j++) {
        const b = T[t3 + ((k + j) % 3)];
        if (mark[b] !== tick) {
          mark[b] = tick;
          offer(a, b);
        }
      }
    }
  }
  const from = new Int32Array(16),
    to = new Int32Array(16);
  const into = o.keepMap ? new Map() : null;
  let alive = nt,
    worst = 0;
  while (alive > target && hn > 0) {
    let a = S.ha[0];
    const b = S.hb[0],
      s = S.hs[0],
      key = S.hk[0];
    pop();
    const late = a < 0;
    if (late) a = ~a;
    if (head[a] < 0 || head[b] < 0 || s !== stamp[a] * 4096 + (stamp[b] & 4095)) continue;
    let ae = 0;
    if (NC && (ae = attr(a, b)) > 0) {
      const f = (G.E2 * 2.5) / (len2(a, b) + 1e-30);
      if (f < 1) ae *= f * f;
      if (!late && hn > 0 && key + ae > S.hk[0] * 1.1) {
        push(key + ae, ~a, b);
        continue;
      }
    }
    let nm = 0,
      ok = true,
      shared = 0,
      deg = 0;
    for (let c = head[a]; c >= 0; c = next[c]) {
      deg++;
      const t3 = c - (c % 3);
      for (let k = 0; k < 3; k++)
        if (T[t3 + k] === b) {
          shared++;
          const f = A[c],
            g = A[t3 + k];
          let j = 0;
          while (j < nm && from[j] !== f) j++;
          if (j < nm) {
            if (to[j] !== g) ok = false;
          } else if (nm < 16) {
            from[nm] = f;
            to[nm++] = g;
          } else ok = false;
        }
    }
    if ((!ok && !loose) || !shared || deg > 48) continue;
    ok = true;
    if (!loose && G.seam[gid[a]] && shared < 2 && !border[a]) continue;
    if (part) {
      for (let j = 0; j < nm; j++) if (part[from[j]] !== part[to[j]]) ok = false;
      if (!ok) continue;
    }
    for (let c = head[a]; c >= 0 && ok; c = next[c]) {
      const t3 = c - (c % 3),
        k = c - t3,
        u = T[t3 + ((k + 1) % 3)],
        v = T[t3 + ((k + 2) % 3)];
      if (u === b || v === b) continue;
      if (nm > 1 || from[0] !== A[c]) {
        let j = 0;
        while (j < nm && from[j] !== A[c]) j++;
        if (j === nm) {
          if (!loose || nm === 16) {
            ok = false;
            break;
          }
          let g = -1;
          for (let q = head[b]; q >= 0; q = next[q])
            if (!part || part[A[q]] === part[A[c]]) {
              g = A[q];
              break;
            }
          if (g < 0) {
            ok = false;
            break;
          }
          from[nm] = A[c];
          to[nm++] = g;
        }
      }
      for (let sh = 0; sh < NS; sh++) {
        const Y = XS[sh],
          B = b * 3,
          C = a * 3,
          U = u * 3,
          V = v * 3;
        const ux = Y[U] - Y[B],
          uy = Y[U + 1] - Y[B + 1],
          uz = Y[U + 2] - Y[B + 2],
          vx = Y[V] - Y[B],
          vy = Y[V + 1] - Y[B + 1],
          vz = Y[V + 2] - Y[B + 2];
        const nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx;
        const ox = Y[U] - Y[C],
          oy = Y[U + 1] - Y[C + 1],
          oz = Y[U + 2] - Y[C + 2],
          px = Y[V] - Y[C],
          py = Y[V + 1] - Y[C + 1],
          pz = Y[V + 2] - Y[C + 2];
        const mx = oy * pz - oz * py,
          my = oz * px - ox * pz,
          mz = ox * py - oy * px;
        const dd = nx * mx + ny * my + nz * mz;
        if (dd <= 0 || dd * dd < 0.2 * (nx * nx + ny * ny + nz * nz) * (mx * mx + my * my + mz * mz)) {
          ok = false;
          break;
        }
      }
    }
    if (!ok) continue;
    tick++;
    for (let c = head[b]; c >= 0; c = next[c]) {
      const t3 = c - (c % 3);
      mark[T[t3]] = mark[T[t3 + 1]] = mark[T[t3 + 2]] = tick;
    }
    let common = 0;
    const tk = tick;
    tick++;
    for (let c = head[a]; c >= 0; c = next[c]) {
      const t3 = c - (c % 3);
      for (let k = 0; k < 3; k++) {
        const w = T[t3 + k];
        if (w !== a && w !== b && mark[w] === tk) {
          mark[w] = tick;
          common++;
        }
      }
    }
    if (common > shared) continue;
    let e = cost(a, b);
    if (NC && attrErr > 0) e += ae * attrErr * attrErr;
    if (e > worst) worst = e;
    for (let c = head[a]; c >= 0;) {
      const nx = next[c],
        t3 = c - (c % 3);
      if (T[t3] === b || T[t3 + 1] === b || T[t3 + 2] === b) {
        dead[t3 / 3] = 1;
        alive--;
        for (let k = 0; k < 3; k++) {
          const w = T[t3 + k];
          if (w === a) continue;
          let pr = -1;
          for (let q = head[w]; q >= 0; pr = q, q = next[q])
            if (q === t3 + k) {
              if (pr < 0) head[w] = next[q];
              else next[pr] = next[q];
              break;
            }
        }
      } else {
        T[c] = b;
        let j = 0;
        while (from[j] !== A[c]) j++;
        A[c] = to[j];
        next[c] = head[b];
        head[b] = c;
      }
      c = nx;
    }
    head[a] = -1;
    stamp[b]++;
    for (let k = 0; k < QS; k++) Q[b * QS + k] += Q[a * QS + k];
    if (border[a]) border[b] = 1;
    if (into) for (let j = 0; j < nm; j++) into.set(from[j], to[j]);
    offerAll(b);
  }
  const idx = new Uint32Array(alive * 3);
  let n = 0;
  for (let t = 0; t < nt; t++)
    if (!dead[t]) {
      idx[n++] = A[t * 3];
      idx[n++] = A[t * 3 + 1];
      idx[n++] = A[t * 3 + 2];
    }
  for (let i = 0; i < m; i++) loc[gid[i]] = -1;
  return { idx, err: Math.sqrt(worst) * (o.errorScale ?? 1.5), into };
}
function sphereOf(G, I) {
  const X = G.X,
    id = G.W.id;
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let i = 0; i < I.length; i++) {
    const p = id[I[i]] * 3,
      x = X[p],
      y = X[p + 1],
      z = X[p + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2,
    cz = (z0 + z1) / 2;
  let r = 0;
  for (let i = 0; i < I.length; i++) {
    const p = id[I[i]] * 3,
      d = (X[p] - cx) ** 2 + (X[p + 1] - cy) ** 2 + (X[p + 2] - cz) ** 2;
    if (d > r) r = d;
  }
  return [cx, cy, cz, Math.sqrt(r)];
}

function dropPieces(G, I, target, locked) {
  const id = G.W.id,
    par = new Map();
  const find = (x) => {
    let r = x;
    while (par.get(r) !== r) r = par.get(r);
    while (x !== r) {
      const n = par.get(x);
      par.set(x, r);
      x = n;
    }
    return r;
  };
  for (let t = 0; t < I.length; t += 3) {
    const v = [id[I[t]], id[I[t + 1]], id[I[t + 2]]];
    for (const x of v) if (!par.has(x)) par.set(x, x);
    par.set(find(v[1]), find(v[0]));
    par.set(find(v[2]), find(v[0]));
  }
  const B = new Map();
  for (const x of par.keys()) {
    const r = find(x);
    let b = B.get(r);
    if (!b)
      B.set(
        r,
        (b = { r, b: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], fixed: false, n: 0, e: 0 }),
      );
    for (let k = 0; k < 3; k++) {
      const v = G.X[x * 3 + k];
      b.b[k] = Math.min(b.b[k], v);
      b.b[k + 3] = Math.max(b.b[k + 3], v);
    }
    if (locked && locked(x)) b.fixed = true;
  }
  if (B.size < 2) return { idx: I, err: 0 };
  for (let t = 0; t < I.length; t += 3) B.get(find(id[I[t]])).n++;
  const list = [...B.values()];
  for (const p of list) p.e = Math.hypot(p.b[3] - p.b[0], p.b[4] - p.b[1], p.b[5] - p.b[2]);
  list.sort((a, b) => a.e - b.e);
  list.pop();
  const gone = new Set();
  let left = I.length / 3,
    err = 0;
  for (const p of list) {
    if (left <= target) break;
    if (p.fixed) continue;
    gone.add(p.r);
    left -= p.n;
    err = p.e;
  }
  if (!gone.size) return { idx: I, err: 0 };
  const out = new Uint32Array(left * 3);
  let n = 0;
  for (let t = 0; t < I.length; t += 3)
    if (!gone.has(find(id[I[t]]))) {
      out[n++] = I[t];
      out[n++] = I[t + 1];
      out[n++] = I[t + 2];
    }
  return { idx: out, err };
}

function reduce(G, S, I, target, locked, o) {
  const nt = I.length / 3;
  if (o.lock) {
    if (!G.held) {
      G.held = new Uint8Array(G.W.count);
      for (let i = 0; i < G.nv; i++) if (o.lock[i]) G.held[G.W.id[i]] = 1;
    }
    const H = G.held,
      l0 = locked;
    locked = l0 ? (g) => H[g] === 1 || l0(g) : (g) => H[g] === 1;
  }
  let r = collapse(G, S, I, target, Infinity, locked, o);
  const stalled = () => r.idx.length / 3 > target + (nt - target) * 0.6;
  if (stalled() && (o.looseFallback ?? true) && !o.keepMap) {
    const f = collapse(G, S, r.idx, target, Infinity, locked, { ...o, loose: true });
    r = { idx: f.idx, err: Math.max(r.err, f.err) };
  }
  const drop = o.dropSmall ?? 0.5;
  if (drop && stalled()) {
    const d = dropPieces(G, r.idx, target, locked);
    r = { idx: d.idx, err: Math.max(r.err, d.err * drop), into: r.into };
  }
  return r;
}
export function buildChain(mesh, o = {}) {
  const G = prepare(mesh, o),
    S = new Scratch(G.W.count),
    ratios = o.ratios || [0.5, 0.25, 0.12, 0.05];
  const box = G.T.length ? sphereOf(G, G.T) : [0, 0, 0, 0],
    n0 = G.T.length / 3;
  const levels = [{ indices: G.T.slice(), triangles: n0, error: 0 }];
  let cur = G.T,
    err = 0;
  for (const r of ratios) {
    const target = Math.max(4, Math.floor(n0 * r));
    const s = reduce(G, S, cur, target, null, {
      ...o,
      keepMap: !!o.morph,
      dropSmall: o.dropSmall ?? (o.morph ? 0 : 0.5),
    });
    if (s.idx.length > cur.length * 0.85 || !s.idx.length) break;
    err = Math.max(err, s.err);
    if (o.morph) {
      const prev = levels[levels.length - 1],
        map = new Uint32Array(G.nv);
      for (let i = 0; i < G.nv; i++) map[i] = i;
      for (const v of prev.indices) {
        let w = v,
          g = 0;
        while (s.into.has(w) && g++ < 100000) w = s.into.get(w);
        map[v] = w;
      }
      prev.morphTo = map;
    }
    levels.push({ indices: s.idx, triangles: s.idx.length / 3, error: err });
    cur = s.idx;
  }
  return { levels, sphere: box };
}
