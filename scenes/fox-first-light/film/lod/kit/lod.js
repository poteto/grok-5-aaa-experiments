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
  if (o.ignoreSeams) {
    const one = new Int32Array(W.count).fill(-1);
    const more = part ? new Map() : null;
    for (let i = 0; i < n; i++) {
      const v = T[i],
        w = W.id[v];
      let r = one[w];
      if (r < 0) one[w] = r = v;
      else if (part && part[r] !== part[v]) {
        const key = w + ':' + part[v];
        r = more.get(key);
        if (r === undefined) more.set(key, (r = v));
      }
      T[i] = r;
    }
  }
  for (let i = 0; i < n; i++) {
    const v = T[i];
    if (seen[v]) continue;
    seen[v] = 1;
    const w = W.id[v];
    if (seam[w] < 255) seam[w]++;
  }
  const maxCopies = o.maxCopies || 4;
  let used = 0,
    split = 0,
    locked = 0;
  for (let w = 0; w < W.count; w++) {
    const c = seam[w];
    if (c) used++;
    if (c > 1) split++;
    if (c > maxCopies) locked++;
    seam[w] = c > maxCopies ? 255 : Math.max(0, c - 1);
  }
  const seams = { split: used ? split / used : 0, locked: used ? locked / used : 0 };
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  return { W, X, poses, seam, part, T: T.subarray(0, n), nv, size, seams };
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
    const a = S.ha[0],
      b = S.hb[0],
      s = S.hs[0];
    pop();
    if (head[a] < 0 || head[b] < 0 || s !== stamp[a] * 4096 + (stamp[b] & 4095)) continue;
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
    const e = cost(a, b);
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

function partition(C, n, max) {
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  const cuts = [0];
  const select = (lo, hi, k, ax) => {
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1,
        a = C[order[lo] * 3 + ax],
        b = C[order[mid] * 3 + ax],
        c = C[order[hi - 1] * 3 + ax];
      const pv = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
      let i = lo,
        j = hi - 1;
      while (i <= j) {
        while (C[order[i] * 3 + ax] < pv) i++;
        while (C[order[j] * 3 + ax] > pv) j--;
        if (i <= j) {
          const t = order[i];
          order[i] = order[j];
          order[j] = t;
          i++;
          j--;
        }
      }
      if (k <= j) hi = j + 1;
      else if (k >= i) lo = i;
      else return;
    }
  };
  const rec = (lo, hi) => {
    const cnt = hi - lo;
    if (cnt <= max) {
      cuts.push(hi);
      return;
    }
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (let i = lo; i < hi; i++) {
      const p = order[i] * 3,
        x = C[p],
        y = C[p + 1],
        z = C[p + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const dx = x1 - x0,
      dy = y1 - y0,
      dz = z1 - z0,
      ax = dx >= dy && dx >= dz ? 0 : dy >= dz ? 1 : 2;
    const parts = Math.ceil(cnt / max),
      left = Math.round((cnt * Math.ceil(parts / 2)) / parts);
    select(lo, hi, lo + left, ax);
    rec(lo, lo + left);
    rec(lo + left, hi);
  };
  if (n) rec(0, n);
  return { order, cuts };
}

function splitClusters(G, I, max) {
  const n = I.length / 3,
    C = new Float64Array(n * 3),
    X = G.X,
    id = G.W.id;
  for (let t = 0; t < n; t++) {
    const a = id[I[t * 3]] * 3,
      b = id[I[t * 3 + 1]] * 3,
      c = id[I[t * 3 + 2]] * 3;
    for (let k = 0; k < 3; k++) C[t * 3 + k] = (X[a + k] + X[b + k] + X[c + k]) / 3;
  }
  const { order, cuts } = partition(C, n, max),
    out = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const r = new Uint32Array((cuts[i + 1] - cuts[i]) * 3);
    for (let j = cuts[i]; j < cuts[i + 1]; j++) {
      const t = order[j] * 3,
        w = (j - cuts[i]) * 3;
      r[w] = I[t];
      r[w + 1] = I[t + 1];
      r[w + 2] = I[t + 2];
    }
    out.push(r);
  }
  return out;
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
function enclose(list) {
  let lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const s of list)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], s[k] - s[3]);
      hi[k] = Math.max(hi[k], s[k] + s[3]);
    }
  const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  let r = 0;
  for (const s of list) r = Math.max(r, Math.hypot(s[0] - c[0], s[1] - c[1], s[2] - c[2]) + s[3]);
  return [c[0], c[1], c[2], r * 1.0001 + (Math.abs(c[0]) + Math.abs(c[1]) + Math.abs(c[2])) * 1e-6 + 1e-12];
}

function groupClusters(G, cl, size, owner, level) {
  const n = cl.length,
    id = G.W.id;
  const adj = Array.from({ length: n }, () => new Map());
  const head = owner,
    link = [],
    who = [];
  for (let i = 0; i < n; i++) {
    const I = cl[i].idx;
    for (let j = 0; j < I.length; j++) {
      const g = id[I[j]],
        h = head[g];
      if (h >= 0 && who[h] === i) continue;
      who.push(i);
      link.push(h);
      head[g] = who.length - 1;
    }
  }
  const touched = [];
  for (let i = 0; i < n; i++) {
    const I = cl[i].idx;
    for (let j = 0; j < I.length; j++) {
      const g = id[I[j]],
        h = head[g];
      if (h < 0) continue;
      head[g] = -1;
      if (link[h] < 0) continue;
      touched.length = 0;
      for (let q = h; q >= 0 && touched.length < 8; q = link[q]) touched.push(who[q]);
      for (let a = 0; a < touched.length; a++)
        for (let b = a + 1; b < touched.length; b++) {
          const A = adj[touched[a]],
            B = adj[touched[b]];
          A.set(touched[b], (A.get(touched[b]) || 0) + 1);
          B.set(touched[a], (B.get(touched[a]) || 0) + 1);
        }
    }
  }
  const C = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) C.set(cl[i].box.slice(0, 3), i * 3);
  const { order } = partition(C, n, 1);
  const seq = Array.from(order);
  if (level & 1) seq.reverse();
  const grp = new Int32Array(n).fill(-1),
    groups = [];
  for (const s of seq) {
    if (grp[s] >= 0) continue;
    const g = [s],
      gi = groups.length;
    grp[s] = gi;
    const cand = new Map(adj[s]);
    for (const k of cand.keys()) if (grp[k] >= 0) cand.delete(k);
    while (g.length < size && cand.size) {
      let best = -1,
        bw = -1;
      for (const [k, w] of cand)
        if (w > bw) {
          bw = w;
          best = k;
        }
      cand.delete(best);
      grp[best] = gi;
      g.push(best);
      for (const [k, w] of adj[best]) if (grp[k] < 0) cand.set(k, (cand.get(k) || 0) + w);
    }
    groups.push(g);
  }
  const out = [],
    loose = [];
  for (const g of groups) {
    if (g.length >= size / 2) {
      out.push(g);
      continue;
    }
    loose.push(g);
  }
  const where = new Int32Array(n).fill(-1);
  out.forEach((g, i) => g.forEach((c) => (where[c] = i)));
  const rest = [];
  for (const g of loose) {
    let best = -1,
      bw = 0;
    for (const c of g)
      for (const [k, w] of adj[c])
        if (where[k] >= 0 && out[where[k]].length + g.length <= size * 1.5 && w > bw) {
          bw = w;
          best = where[k];
        }
    if (best >= 0) out[best].push(...g);
    else rest.push(...g);
  }
  if (rest.length) {
    const R = new Float64Array(rest.length * 3);
    rest.forEach((c, i) => R.set(cl[c].box.slice(0, 3), i * 3));
    const p = partition(R, rest.length, size);
    for (let i = 0; i + 1 < p.cuts.length; i++)
      out.push(Array.from(p.order.subarray(p.cuts[i], p.cuts[i + 1]), (j) => rest[j]));
  }
  return out;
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

export const CLUSTER_FLOATS = 16;

export function buildHierarchy(mesh, o = {}) {
  const G = prepare(mesh, o),
    S = new Scratch(G.W.count);
  const max = o.clusterSize || 256,
    gsize = o.groupSize || 8,
    maxLevels = o.maxLevels || 16;
  const all = [];
  let cur = splitClusters(G, G.T, max).map((idx) => {
    const box = sphereOf(G, idx);
    return { idx, box, own: box, err: 0, par: box, perr: INF, level: 0 };
  });
  all.push(...cur);
  const owner = new Int32Array(G.W.count).fill(-1),
    cnt = new Int32Array(G.W.count).fill(-1),
    multi = new Uint8Array(G.W.count);
  const levels = [G.T.length / 3];
  for (let L = 0; L < maxLevels && cur.length > 1; L++) {
    const groups = groupClusters(G, cur, gsize, owner, L);
    const merged = groups.map((g, gi) => {
      let n = 0;
      for (const c of g) n += cur[c].idx.length;
      const I = new Uint32Array(n);
      n = 0;
      for (const c of g) {
        I.set(cur[c].idx, n);
        n += cur[c].idx.length;
      }
      for (let i = 0; i < I.length; i++) {
        const v = G.W.id[I[i]];
        if (cnt[v] < 0) cnt[v] = gi;
        else if (cnt[v] !== gi) multi[v] = 1;
      }
      return I;
    });
    const locked = (v) => multi[v] === 1,
      next = [];
    let before = 0,
      after = 0;
    groups.forEach((g, gi) => {
      const I = merged[gi],
        nt = I.length / 3;
      before += nt;
      const target = Math.floor(nt / 2);
      const r = reduce(G, S, I, target, locked, o);
      if (r.idx.length / 3 > nt * 0.85 || !r.idx.length) {
        after += nt;
        for (const c of g) next.push(cur[c]);
        return;
      }
      after += r.idx.length / 3;
      let err = r.err;
      const sph = [];
      for (const c of g) {
        err = Math.max(err, cur[c].err);
        sph.push(cur[c].err > 0 ? cur[c].own : cur[c].box);
      }
      err = Math.fround(Math.max(err, G.size * 1e-7));
      const sph2 = enclose(sph).map(Math.fround);
      for (const c of g) {
        cur[c].par = sph2;
        cur[c].perr = err;
      }
      for (const idx of splitClusters(G, r.idx, max)) {
        const c = { idx, box: sphereOf(G, idx), own: sph2, err, par: sph2, perr: INF, level: L + 1 };
        next.push(c);
        all.push(c);
      }
    });
    for (const I of merged)
      for (let i = 0; i < I.length; i++) {
        const v = G.W.id[I[i]];
        cnt[v] = -1;
        multi[v] = 0;
      }
    cur = next;
    if (after === before) break;
    levels.push(after);
    if (after > before * 0.9) break;
  }
  all.sort((a, b) => b.level - a.level);
  let total = 0;
  for (const c of all) total += c.idx.length;
  const indices = new Uint32Array(total),
    buf = new ArrayBuffer(all.length * 64),
    F = new Float32Array(buf),
    U = new Uint32Array(buf),
    level = new Uint8Array(all.length);
  let at = 0;
  all.forEach((c, i) => {
    const p = i * 16;
    F.set(c.box, p);
    F.set(c.own, p + 4);
    F.set(c.par, p + 8);
    F[p + 12] = c.err;
    F[p + 13] = c.perr;
    U[p + 14] = at;
    U[p + 15] = c.idx.length;
    indices.set(c.idx, at);
    at += c.idx.length;
    level[i] = c.level;
  });
  return wrap({ count: all.length, data: F, indices, level, sourceTriangles: G.T.length / 3, levels, seams: G.seams });
}
function wrap(h) {
  h.u32 = new Uint32Array(h.data.buffer, h.data.byteOffset, h.data.length);
  let r = 0,
    n = 0;
  for (let i = 0; i < h.count; i++)
    if (h.data[i * 16 + 12] === 0) {
      r += h.data[i * 16 + 3];
      n++;
    }
  h.near = Math.fround(Math.max(n ? (r / n) * 0.25 : 0, 1e-9));
  return h;
}

export const THRESHOLDS = Object.freeze({ vertex: 0.25, map: 1, splitMap: 2 });

export function makeView(v) {
  const ppu = v.pixelsPerUnit ?? (v.height || 1080) / (2 * Math.tan((v.fovY || 0.9) / 2));
  if (v.shading !== undefined && !Object.hasOwn(THRESHOLDS, v.shading))
    throw new Error('unknown shading ' + v.shading + '; use ' + Object.keys(THRESHOLDS).join(', '));
  return {
    eye: v.eye,
    ppu,
    ortho: !!v.ortho,
    threshold: v.threshold ?? (v.shading ? THRESHOLDS[v.shading] : 1),
    planes: v.viewProj ? frustum(v.viewProj) : v.planes || null,
    pad: v.pad || 0,
  };
}

export function frustum(m) {
  const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]],
    w = r(3),
    out = [];
  for (const i of [0, 1]) {
    const a = r(i);
    for (const s of [1, -1]) {
      const p = w.map((x, k) => x + s * a[k]),
        l = Math.hypot(p[0], p[1], p[2]);
      out.push(p.map((x) => x / l));
    }
  }
  return out;
}

export function toLocal(view, model) {
  const m = model,
    s2 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2],
    s = Math.sqrt(s2);
  const d = [view.eye[0] - m[12], view.eye[1] - m[13], view.eye[2] - m[14]];
  const rot = (x, y, z) => [
    m[0] * x + m[1] * y + m[2] * z,
    m[4] * x + m[5] * y + m[6] * z,
    m[8] * x + m[9] * y + m[10] * z,
  ];
  const eye = rot(...d).map((x) => x / s2);
  const planes =
    view.planes &&
    view.planes.map((p) => {
      const n = rot(p[0], p[1], p[2]).map((x) => x / s);
      return [...n, (p[0] * m[12] + p[1] * m[13] + p[2] * m[14] + p[3]) / s];
    });
  return { ...view, eye, planes, ppu: view.ortho ? view.ppu * s : view.ppu, pad: view.pad / s };
}
function proj(F, p, e, v, near) {
  if (v.ortho) return e * v.ppu;
  const d = Math.max(Math.hypot(F[p] - v.eye[0], F[p + 1] - v.eye[1], F[p + 2] - v.eye[2]) - F[p + 3], near);
  return (e / d) * v.ppu;
}
function visible(F, p, v) {
  if (!v.planes) return true;
  const r = F[p + 3] + v.pad;
  for (const q of v.planes) if (q[0] * F[p] + q[1] * F[p + 1] + q[2] * F[p + 2] + q[3] < -r) return false;
  return true;
}

export function select(h, views, o = {}) {
  const V = (Array.isArray(views) ? views : [views]).map((v) => (v.ppu ? v : makeView(v)));
  const F = h.data,
    U = h.u32,
    out = new Uint32Array(h.count),
    thr = o.threshold ?? V[0].threshold,
    cull = o.cull ?? true;
  let n = 0,
    tris = 0;
  for (let i = 0; i < h.count; i++) {
    const p = i * 16,
      e = F[p + 12],
      pe = F[p + 13];
    if (pe < 1e38) {
      let need = false;
      for (const v of V)
        if (proj(F, p + 8, pe, v, h.near) > thr) {
          need = true;
          break;
        }
      if (!need) continue;
    }
    if (e > 0) {
      let coarse = false;
      for (const v of V)
        if (proj(F, p + 4, e, v, h.near) > thr) {
          coarse = true;
          break;
        }
      if (coarse) continue;
    }
    if (cull) {
      let vis = false;
      for (const v of V)
        if (visible(F, p, v)) {
          vis = true;
          break;
        }
      if (!vis) continue;
    }
    out[n++] = i;
    tris += U[p + 15] / 3;
  }
  return { clusters: out.subarray(0, n), triangles: tris, threshold: thr };
}

export function selectWithin(h, views, budget, o = {}) {
  const V = (Array.isArray(views) ? views : [views]).map((v) => (v.ppu ? v : makeView(v)));
  let lo = Math.max(o.threshold ?? V[0].threshold, 1e-3),
    r = select(h, V, { ...o, threshold: lo });
  if (r.triangles <= budget) return r;
  let hi = lo * 2,
    best = select(h, V, { ...o, threshold: hi });
  for (let i = 0; i < 40 && best.triangles > budget; i++) {
    lo = hi;
    hi *= 2;
    best = select(h, V, { ...o, threshold: hi });
  }
  for (let i = 0; i < 8; i++) {
    const mid = Math.sqrt(lo * hi),
      s = select(h, V, { ...o, threshold: mid });
    if (s.triangles <= budget) {
      hi = mid;
      best = s;
    } else lo = mid;
  }
  return best;
}

export function gather(h, sel, out) {
  out = out && out.length >= sel.triangles * 3 ? out : new Uint32Array(sel.triangles * 3);
  let n = 0;
  for (const c of sel.clusters) {
    const f = h.u32[c * 16 + 14],
      k = h.u32[c * 16 + 15];
    out.set(h.indices.subarray(f, f + k), n);
    n += k;
  }
  return out.subarray(0, n);
}

export function tracker(h, o = {}) {
  let prev = null,
    buf = new Uint32Array(h.sourceTriangles * 3);
  return {
    update(view, budget) {
      const s = budget ? selectWithin(h, view, budget, o) : select(h, view, o);
      let same = prev && prev.clusters.length === s.clusters.length;
      if (same)
        for (let i = 0; i < s.clusters.length; i++)
          if (prev.clusters[i] !== s.clusters[i]) {
            same = false;
            break;
          }
      if (!same) {
        gather(h, s, buf);
        prev = s;
      }
      return {
        changed: !same,
        indices: buf.subarray(0, s.triangles * 3),
        triangles: s.triangles,
        threshold: s.threshold,
      };
    },
  };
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
  return { levels, sphere: box, seams: G.seams };
}

export function pickLevel(chain, view, center = chain.sphere, scale = 1, prev = -1, hysteresis = 0.15) {
  const v = view.ppu ? view : makeView(view);
  const d = Math.max(
    Math.hypot(center[0] - v.eye[0], center[1] - v.eye[1], center[2] - v.eye[2]) - chain.sphere[3] * scale,
    1e-6,
  );
  const k = ((v.ortho ? v.ppu : v.ppu / d) * scale) / v.threshold;
  let l = 0;
  while (l + 1 < chain.levels.length && chain.levels[l + 1].error * k <= 1) l++;
  if (prev >= 0 && l > prev && chain.levels[prev + 1] && chain.levels[prev + 1].error * k > 1 - hysteresis) return prev;
  return l;
}

export function morphWeight(chain, l, view, center = chain.sphere, scale = 1) {
  if (l + 1 >= chain.levels.length) return 0;
  const v = view.ppu ? view : makeView(view);
  const d = Math.max(
    Math.hypot(center[0] - v.eye[0], center[1] - v.eye[1], center[2] - v.eye[2]) - chain.sphere[3] * scale,
    1e-6,
  );
  const k = ((v.ortho ? v.ppu : v.ppu / d) * scale) / v.threshold;
  const a = chain.levels[l].error * k,
    b = chain.levels[l + 1].error * k;
  const start = l ? 1 : 2,
    t = l ? (1 - a) / Math.max(1e-6, 1 - a / Math.max(b, 1e-9)) : (start - b) / (start - 1);
  return Math.min(1, Math.max(0, t));
}

export function bucketInstances(chain, view, centers, scales = 1, prev = null, { cull = true } = {}) {
  const v = view.ppu ? view : makeView(view),
    n = centers.length / 3,
    L = chain.levels.length;
  const pick = new Int8Array(n).fill(-1),
    count = new Uint32Array(L),
    c = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const s = typeof scales === 'number' ? scales : scales[i];
    c[0] = centers[i * 3];
    c[1] = centers[i * 3 + 1];
    c[2] = centers[i * 3 + 2];
    c[3] = chain.sphere[3] * s;
    if (cull && !visible(c, 0, v)) continue;
    const l = pickLevel(chain, v, c, s, prev ? prev.pick[i] : -1);
    pick[i] = l;
    count[l]++;
  }
  const ranges = [];
  let at = 0;
  for (let l = 0; l < L; l++) {
    ranges.push([at, count[l]]);
    at += count[l];
  }
  const order = new Uint32Array(at),
    fill = ranges.map((r) => r[0]);
  for (let i = 0; i < n; i++) if (pick[i] >= 0) order[fill[pick[i]]++] = i;
  return { order, ranges, pick };
}

export function pack(h) {
  const head = new Uint32Array([0x31444f4c, h.count, h.indices.length, h.sourceTriangles]);
  const out = new Uint8Array(16 + h.data.byteLength + h.indices.byteLength + h.count);
  out.set(new Uint8Array(head.buffer), 0);
  out.set(new Uint8Array(h.data.buffer, h.data.byteOffset, h.data.byteLength), 16);
  out.set(new Uint8Array(h.indices.buffer, h.indices.byteOffset, h.indices.byteLength), 16 + h.data.byteLength);
  out.set(h.level, 16 + h.data.byteLength + h.indices.byteLength);
  return out;
}
export function unpack(bytes) {
  const b =
    bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const [magic, count, ni, src] = new Uint32Array(b, 0, 4);
  if (magic !== 0x31444f4c) throw new Error('not a packed LOD hierarchy');
  return wrap({
    count,
    data: new Float32Array(b, 16, count * 16),
    indices: new Uint32Array(b, 16 + count * 64, ni),
    level: new Uint8Array(b, 16 + count * 64 + ni * 4, count),
    sourceTriangles: src,
  });
}

export function creaseNormals(mesh, o = {}) {
  const { P, st, off, nv, I: I0 } = readMesh(mesh),
    I = o.indices || I0,
    nt = Math.floor(I.length / 3);
  const angle = o.angle ?? 40,
    lim = angle >= 180 ? -2 : Math.cos((angle * Math.PI) / 180),
    maxCopies = o.maxCopies || 4;
  const W = weld(mesh),
    part = typeof o.separate === 'function' ? Float64Array.from({ length: nv }, (_, i) => o.separate(i)) : o.separate;
  const FN = new Float32Array(nt * 3),
    FW = new Float32Array(nt * 3);
  const start = new Uint32Array(W.count + 1);
  let agree = 0;
  const N0 = mesh.normals,
    ns = mesh.normalStride || (N0 === P ? st : 3),
    no = mesh.normalOffset ?? (N0 === P ? off + 3 : 0);
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * st + off,
      b = I[t * 3 + 1] * st + off,
      c = I[t * 3 + 2] * st + off;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      l = Math.sqrt(x * x + y * y + z * z);
    if (l > 0) {
      FN[t * 3] = x / l;
      FN[t * 3 + 1] = y / l;
      FN[t * 3 + 2] = z / l;
    }
    const wx = P[c] - P[b],
      wy = P[c + 1] - P[b + 1],
      wz = P[c + 2] - P[b + 2];
    const lu = Math.sqrt(ux * ux + uy * uy + uz * uz),
      lv = Math.sqrt(vx * vx + vy * vy + vz * vz),
      lw = Math.sqrt(wx * wx + wy * wy + wz * wz);
    const ang = (d, p, q) => (l > 0 ? Math.acos(Math.max(-1, Math.min(1, d / (p * q)))) : 0);
    FW[t * 3] = ang(ux * vx + uy * vy + uz * vz, lu, lv);
    FW[t * 3 + 1] = ang(-(ux * wx + uy * wy + uz * wz), lu, lw);
    FW[t * 3 + 2] = ang(vx * wx + vy * wy + vz * wz, lv, lw);
    if (N0) {
      const q = I[t * 3] * ns + no;
      agree += FN[t * 3] * N0[q] + FN[t * 3 + 1] * N0[q + 1] + FN[t * 3 + 2] * N0[q + 2];
    }
    for (let k = 0; k < 3; k++) start[W.id[I[t * 3 + k]] + 1]++;
  }
  if (agree < 0) for (let i = 0; i < FN.length; i++) FN[i] = -FN[i];
  for (let g = 0; g < W.count; g++) start[g + 1] += start[g];
  const fill = start.slice(0, W.count),
    list = new Uint32Array(nt * 3);
  let widest = 0;
  for (let c = 0; c < nt * 3; c++) list[fill[W.id[I[c]]]++] = c;
  for (let g = 0; g < W.count; g++) widest = Math.max(widest, start[g + 1] - start[g]);
  const out = new Uint32Array(nt * 3),
    src = new Uint32Array(nt * 3),
    N = new Float32Array(nt * 9);
  const grp = new Int32Array(widest),
    ord = new Int32Array(widest),
    GN = new Float64Array(widest * 3),
    GS = new Int32Array(widest);
  const same = (u, v) => u === v || (o.merge && (!part || part[u] === part[v]));
  let n = 0;
  for (let g = 0; g < W.count; g++) {
    const s0 = start[g],
      k = start[g + 1] - s0;
    if (!k) continue;
    for (let i = 0; i < k; i++) {
      let j = i;
      const w = FW[list[s0 + i]];
      while (j > 0 && FW[list[s0 + ord[j - 1]]] < w) {
        ord[j] = ord[j - 1];
        j--;
      }
      ord[j] = i;
    }
    let ng = 0;
    for (let q = 0; q < k; q++) {
      const i = ord[q],
        c = list[s0 + i],
        f = c - (c % 3),
        v = I[c],
        w = FW[c];
      let best = -1,
        bd = -3;
      for (let j = 0; j < ng; j++) {
        if (!same(GS[j], v)) continue;
        const x = GN[j * 3],
          y = GN[j * 3 + 1],
          z = GN[j * 3 + 2],
          l = Math.sqrt(x * x + y * y + z * z);
        const d = l > 0 && w > 0 ? (x * FN[f] + y * FN[f + 1] + z * FN[f + 2]) / l : 1;
        if (d > bd) {
          bd = d;
          best = j;
        }
      }
      if (best < 0 || (bd < lim && ng < maxCopies)) {
        best = ng++;
        GS[best] = v;
        GN[best * 3] = GN[best * 3 + 1] = GN[best * 3 + 2] = 0;
      }
      grp[i] = best;
      GN[best * 3] += FN[f] * w;
      GN[best * 3 + 1] += FN[f + 1] * w;
      GN[best * 3 + 2] += FN[f + 2] * w;
    }
    for (let j = 0; j < ng; j++) {
      const x = GN[j * 3],
        y = GN[j * 3 + 1],
        z = GN[j * 3 + 2],
        l = Math.sqrt(x * x + y * y + z * z),
        m = (n + j) * 3;
      src[n + j] = GS[j];
      if (l > 1e-9) {
        N[m] = x / l;
        N[m + 1] = y / l;
        N[m + 2] = z / l;
      } else if (N0) for (let e = 0; e < 3; e++) N[m + e] = N0[GS[j] * ns + no + e];
      else N[m + 1] = 1;
    }
    for (let i = 0; i < k; i++) out[list[s0 + i]] = n + grp[i];
    n += ng;
  }
  const X = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = W.src[W.id[src[i]]] * st + off;
    X[i * 3] = P[p];
    X[i * 3 + 1] = P[p + 1];
    X[i * 3 + 2] = P[p + 2];
  }
  return { positions: X, normals: N.slice(0, n * 3), indices: out, source: src.slice(0, n) };
}
