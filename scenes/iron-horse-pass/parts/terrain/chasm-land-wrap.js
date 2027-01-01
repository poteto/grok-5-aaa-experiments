//
//
//

const hyp = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

//
export const NW = 6;
export const FACES = (() => {
  const F = [];
  //
  const a0 = Math.atan2(0.98458, 0.17493);
  for (let i = 0; i < NW; i++) {
    const a = a0 + (i * 2 * Math.PI) / NW,
      nx = Math.cos(a),
      nz = Math.sin(a);
    F.push({ n: [nx, 0, nz], t: [nz, 0, -nx] });
  }
  F.push({ n: [0, 1, 0], t: [0.8, 0, 0.6] });
  return F;
})();

//
function table(cap) {
  let size = 1024;
  while (size < cap * 2) size <<= 1;
  let K = new Int32Array(size).fill(-1),
    V = new Int32Array(size),
    mask = size - 1;
  const grow = () => {
    const K0 = K,
      V0 = V;
    size <<= 1;
    mask = size - 1;
    K = new Int32Array(size).fill(-1);
    V = new Int32Array(size);
    for (let i = 0; i < K0.length; i++)
      if (K0[i] !== -1) {
        let h = (Math.imul(K0[i], 0x9e3779b1) >>> 8) & mask;
        while (K[h] !== -1) h = (h + 1) & mask;
        K[h] = K0[i];
        V[h] = V0[i];
      }
  };
  const T = {
    n: 0,
    id(key) {
      if (key === -1) key = -2;
      let h = (Math.imul(key, 0x9e3779b1) >>> 8) & mask;
      for (;;) {
        const k = K[h];
        if (k === key) return V[h];
        if (k === -1) {
          if (T.n * 2 > size) {
            grow();
            return T.id(key);
          }
          K[h] = key;
          return (V[h] = T.n++);
        }
        h = (h + 1) & mask;
      }
    },
    find(key) {
      let h = (Math.imul(key, 0x9e3779b1) >>> 8) & mask;
      for (;;) {
        const k = K[h];
        if (k === key) return V[h];
        if (k === -1) return -1;
        h = (h + 1) & mask;
      }
    },
  };
  return T;
}
const cube = (x, y, z, inv) =>
  (((x + 128) * inv) & 255) | ((((y + 256) * inv) & 255) << 8) | ((((z + 256) * inv) & 255) << 16);

//
function graph(n) {
  return {
    n,
    x: new Float64Array(n * 2),
    x0: new Float64Array(n * 2),
    an: new Float64Array(n),
    p: new Float64Array(n * 3),
    g: new Int32Array(n),
    w: new Float64Array(n),
  };
}
//
function edges(cap, once) {
  const E = {
      m: 0,
      a: new Int32Array(cap),
      b: new Int32Array(cap),
      w: new Float64Array(cap),
      d: new Float64Array(cap * 2),
    },
    T = once ? null : table(cap);
  E.add = (a, b, w, du, dv) => {
    if (a > b) {
      const t = a;
      a = b;
      b = t;
      du = -du;
      dv = -dv;
    }
    const k = T ? T.id(a * 32768 + b) : E.m;
    if (k >= cap) return;
    if (k === E.m) {
      E.a[k] = a;
      E.b[k] = b;
      E.m++;
    }
    E.w[k] += w;
    E.d[2 * k] += w * du;
    E.d[2 * k + 1] += w * dv;
  };
  return E;
}
function link(G, E) {
  const n = G.n,
    m = E.m,
    cnt = new Int32Array(n + 1);
  for (let e = 0; e < m; e++) {
    cnt[E.a[e] + 1]++;
    cnt[E.b[e] + 1]++;
    E.d[2 * e] /= E.w[e];
    E.d[2 * e + 1] /= E.w[e];
  }
  for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
  const fill = cnt.slice(0, n),
    to = new Int32Array(2 * m),
    W = new Float64Array(2 * m),
    D = new Float64Array(4 * m),
    S = new Float64Array(n);
  for (let e = 0; e < m; e++) {
    const a = E.a[e],
      b = E.b[e],
      w = E.w[e],
      du = E.d[2 * e],
      dv = E.d[2 * e + 1];
    let k = fill[a]++;
    to[k] = b;
    W[k] = w;
    D[2 * k] = -du;
    D[2 * k + 1] = -dv;
    k = fill[b]++;
    to[k] = a;
    W[k] = w;
    D[2 * k] = du;
    D[2 * k + 1] = dv;
    S[a] += w;
    S[b] += w;
  }
  for (let i = 0; i < n; i++) S[i] = 1 / Math.max(1e-12, S[i] + G.an[i]);
  Object.assign(G, { cnt, to, W, D, S, E });
  return G;
}
function relax(G, it, om = 1.6) {
  const { n, x, x0, an, cnt, to, W, D, S } = G;
  for (let r = 0; r < it; r++) {
    const back = r & 1;
    for (let ii = 0; ii < n; ii++) {
      const i = back ? n - 1 - ii : ii,
        o = 2 * i;
      let su = an[i] * x0[o],
        sv = an[i] * x0[o + 1];
      for (let k = cnt[i], e = cnt[i + 1]; k < e; k++) {
        const j = 2 * to[k],
          w = W[k];
        su += w * (x[j] + D[2 * k]);
        sv += w * (x[j + 1] + D[2 * k + 1]);
      }
      x[o] += om * (su * S[i] - x[o]);
      x[o + 1] += om * (sv * S[i] - x[o + 1]);
    }
  }
}
function settle(C) {
  for (let c = 0; c < C.n; c++) {
    const w = 1 / C.w[c];
    C.x0[2 * c] *= w;
    C.x0[2 * c + 1] *= w;
    for (let a = 0; a < 3; a++) C.p[3 * c + a] *= w;
  }
  C.x.set(C.x0);
}
//
function coarsen(G, size) {
  const T = table(G.n),
    up = new Int32Array(G.n),
    inv = 1 / size;
  for (let i = 0; i < G.n; i++)
    up[i] = T.id(((G.g[i] & 127) << 24) | cube(G.p[3 * i], G.p[3 * i + 1], G.p[3 * i + 2], inv));
  const C = graph(T.n);
  for (let i = 0; i < G.n; i++) {
    const c = up[i],
      w = G.w[i];
    C.w[c] += w;
    C.g[c] = G.g[i];
    C.an[c] += G.an[i];
    C.x0[2 * c] += w * G.x0[2 * i];
    C.x0[2 * c + 1] += w * G.x0[2 * i + 1];
    for (let a = 0; a < 3; a++) C.p[3 * c + a] += w * G.p[3 * i + a];
  }
  settle(C);
  const E = edges(G.E.m),
    F = G.E;
  for (let e = 0; e < F.m; e++) {
    const a = F.a[e],
      b = F.b[e],
      A = up[a],
      B = up[b];
    if (A === B) continue;
    E.add(
      A,
      B,
      F.w[e],
      F.d[2 * e] - (G.x0[2 * b] - C.x0[2 * B]) + (G.x0[2 * a] - C.x0[2 * A]),
      F.d[2 * e + 1] - (G.x0[2 * b + 1] - C.x0[2 * B + 1]) + (G.x0[2 * a + 1] - C.x0[2 * A + 1]),
    );
  }
  return { C: link(C, E), up };
}
function solve(G, sizes, its) {
  const L = [G],
    U = [];
  for (const s of sizes) {
    const { C, up } = coarsen(L[L.length - 1], s);
    L.push(C);
    U.push(up);
  }
  relax(L[L.length - 1], 160, 1.7);
  for (let l = L.length - 2; l >= 0; l--) {
    const F = L[l],
      C = L[l + 1],
      up = U[l];
    for (let i = 0; i < F.n; i++) {
      const c = up[i];
      F.x[2 * i] = F.x0[2 * i] + C.x[2 * c] - C.x0[2 * c];
      F.x[2 * i + 1] = F.x0[2 * i + 1] + C.x[2 * c + 1] - C.x0[2 * c + 1];
    }
    relax(F, its[l], 1.5);
  }
}

//
function gather(P, I, of, A, C, FN, ea, eb, ew) {
  const cap = ea.length;
  let m = 0;
  let ts = 1024;
  while (ts < cap * 2) ts <<= 1;
  const TK = new Int32Array(ts).fill(-1),
    TV = new Int32Array(ts),
    tm = ts - 1;
  const join = (a, b, w) => {
    if (a > b) {
      const t = a;
      a = b;
      b = t;
    }
    const key = a * 32768 + b;
    let h = (Math.imul(key, 0x9e3779b1) >>> 7) & tm;
    for (;;) {
      const k = TK[h];
      if (k === key) {
        ew[TV[h]] += w;
        return;
      }
      if (k === -1) break;
      h = (h + 1) & tm;
    }
    if (m >= cap) return;
    TK[h] = key;
    TV[h] = m;
    ea[m] = a;
    eb[m] = b;
    ew[m++] = w;
  };
  for (let t = 0, n = I.length; t < n; t += 3) {
    const ia = I[t],
      ib = I[t + 1],
      ic = I[t + 2],
      a = ia * 3,
      b = ib * 3,
      c = ic * 3;
    const ax = P[a],
      ay = P[a + 1],
      az = P[a + 2],
      bx = P[b],
      by = P[b + 1],
      bz = P[b + 2],
      cx = P[c],
      cy = P[c + 1],
      cz = P[c + 2];
    const ux = bx - ax,
      uy = by - ay,
      uz = bz - az,
      vx = cx - ax,
      vy = cy - ay,
      vz = cz - az;
    const x = (uy * vz - uz * vy) / 6,
      y = (uz * vx - ux * vz) / 6,
      z = (ux * vy - uy * vx) / 6,
      w = Math.sqrt(x * x + y * y + z * z) + 1e-6;
    const p = of[ia],
      q = of[ib],
      r = of[ic],
      p3 = 3 * p;
    if (p === q && q === r) {
      A[p] += 3 * w;
      C[p3] += w * (ax + bx + cx);
      C[p3 + 1] += w * (ay + by + cy);
      C[p3 + 2] += w * (az + bz + cz);
      FN[p3] += 3 * x;
      FN[p3 + 1] += 3 * y;
      FN[p3 + 2] += 3 * z;
      continue;
    }
    const q3 = 3 * q,
      r3 = 3 * r;
    A[p] += w;
    C[p3] += w * ax;
    C[p3 + 1] += w * ay;
    C[p3 + 2] += w * az;
    FN[p3] += x;
    FN[p3 + 1] += y;
    FN[p3 + 2] += z;
    A[q] += w;
    C[q3] += w * bx;
    C[q3 + 1] += w * by;
    C[q3 + 2] += w * bz;
    FN[q3] += x;
    FN[q3 + 1] += y;
    FN[q3 + 2] += z;
    A[r] += w;
    C[r3] += w * cx;
    C[r3 + 1] += w * cy;
    C[r3 + 2] += w * cz;
    FN[r3] += x;
    FN[r3 + 1] += y;
    FN[r3 + 2] += z;
    if (p !== q) join(p, q, w);
    if (q !== r) join(q, r, w);
    if (r !== p) join(r, p, w);
  }
  return m;
}
function assign(np, cnt, adj, TG, node, vert, patch) {
  let nn = 0;
  for (let v = 0; v < np; v++) {
    const e0 = cnt[v],
      e1 = cnt[v + 1],
      f0 = nn;
    if (e0 === e1) continue;
    const h0 = adj[e0],
      g0 = TG[(h0 / 3) | 0];
    vert[nn] = v;
    patch[nn] = g0;
    node[h0] = nn++;
    for (let e = e0 + 1; e < e1; e++) {
      const h = adj[e],
        g = TG[(h / 3) | 0];
      if (g === g0) {
        node[h] = f0;
        continue;
      }
      let id = -1;
      for (let q = f0 + 1; q < nn; q++)
        if (patch[q] === g) {
          id = q;
          break;
        }
      if (id < 0) {
        id = nn++;
        vert[id] = v;
        patch[id] = g;
      }
      node[h] = id;
    }
  }
  return nn;
}
function blend(src, o, a, b, c, acc) {
  for (let d = 0, s = o; d < 8; d++, s++) {
    const l0 = src[s] + (src[s + 8] - src[s]) * a,
      l1 = src[s + 16] + (src[s + 24] - src[s + 16]) * a,
      l2 = src[s + 32] + (src[s + 40] - src[s + 32]) * a,
      l3 = src[s + 48] + (src[s + 56] - src[s + 48]) * a;
    const m0 = l0 + (l1 - l0) * b,
      m1 = l2 + (l3 - l2) * b;
    acc[d] = m0 + (m1 - m0) * c;
  }
}
function votePatch(P, np, of, border, G, grid, C, K8, x0, y0, z0, inv, gx, gxy, R2) {
  const vote = new Float64Array(8),
    VG = new Int32Array(np),
    vid = new Int32Array(8);
  for (let v = 0; v < np; v++) {
    const i = of[v];
    if (!border[i]) {
      VG[v] = G[i];
      continue;
    }
    const x = P[3 * v],
      y = P[3 * v + 1],
      z = P[3 * v + 2];
    let nv = 0;
    //
    const c = (((x - x0) * inv + 0.5) | 0) + (((y - y0) * inv + 0.5) | 0) * gx + (((z - z0) * inv + 0.5) | 0) * gxy;
    for (let e = 0; e < 8; e++) {
      const t = grid[c - K8[e]];
      if (t < 0) continue;
      const dx = C[3 * t] - x,
        dy = C[3 * t + 1] - y,
        dz = C[3 * t + 2] - z;
      let w = 1.05 - (dx * dx + dy * dy + dz * dz) * R2;
      if (w <= 0) continue;
      w *= w;
      const g = G[t];
      let s = 0;
      while (s < nv && vid[s] !== g) s++;
      if (s === nv) {
        vid[nv] = g;
        vote[nv++] = 0;
      }
      vote[s] += w;
    }
    let b = 0;
    for (let s = 1; s < nv; s++) if (vote[s] > vote[b]) b = s;
    VG[v] = nv ? vid[b] : G[i];
  }
  return VG;
}
function triPatch(I, nt, VG, gf, TG, face) {
  for (let t = 0; t < nt; t++) {
    const a = VG[I[3 * t]],
      b = VG[I[3 * t + 1]],
      c = VG[I[3 * t + 2]];
    const g = (TG[t] = b === c ? b : a);
    face[t] = gf[g];
  }
}
function diffuse(A1, A2, W1, pa, pb, pm, hn, it) {
  for (let r = 0; r < it; r++) {
    A2.set(A1);
    W1.fill(1);
    for (let e = 0; e < pm; e++) {
      const a = pa[e],
        b = pb[e],
        p = 3 * a,
        q = 3 * b;
      W1[a]++;
      W1[b]++;
      A2[p] += A1[q];
      A2[p + 1] += A1[q + 1];
      A2[p + 2] += A1[q + 2];
      A2[q] += A1[p];
      A2[q + 1] += A1[p + 1];
      A2[q + 2] += A1[p + 2];
    }
    for (let h = 0; h < hn; h++) {
      const w = 1 / W1[h];
      A1[3 * h] = A2[3 * h] * w;
      A1[3 * h + 1] = A2[3 * h + 1] * w;
      A1[3 * h + 2] = A2[3 * h + 2] * w;
    }
  }
}

//
//
//
export function unwrap(S, R, o = {}) {
  const { P, I, np, nt, cnt, adj } = S;
  const cs = o.cell || 2.5,
    inv = 1 / cs;
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let i = 0; i < np * 3; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  x0 -= cs;
  y0 -= cs;
  z0 -= cs;
  const gx = (((x1 - x0) * inv) | 0) + 3,
    gy = (((y1 - y0) * inv) | 0) + 3,
    gz = (((z1 - z0) * inv) | 0) + 3,
    gxy = gx * gy;
  const grid = new Int32Array(gxy * gz).fill(-1),
    of = new Int32Array(np);
  let n = 0;
  const cellOf = new Int32Array(Math.min(np, gxy * gz));
  for (let v = 0; v < np; v++) {
    const c =
      (((P[3 * v] - x0) * inv) | 0) + (((P[3 * v + 1] - y0) * inv) | 0) * gx + (((P[3 * v + 2] - z0) * inv) | 0) * gxy;
    let id = grid[c];
    if (id < 0) {
      id = grid[c] = n++;
      cellOf[id] = c;
    }
    of[v] = id;
  }
  //
  const A = new Float64Array(n),
    C = new Float64Array(n * 3),
    FN = new Float64Array(n * 3);
  const cap = n * 8,
    ea = new Int32Array(cap),
    eb = new Int32Array(cap),
    ew = new Float32Array(cap),
    m = gather(P, I, of, A, C, FN, ea, eb, ew);
  for (let i = 0; i < n; i++) {
    const w = 1 / (A[i] || 1);
    C[3 * i] *= w;
    C[3 * i + 1] *= w;
    C[3 * i + 2] *= w;
  }
  const ec = new Int32Array(n + 1);
  for (let e = 0; e < m; e++) {
    ec[ea[e] + 1]++;
    ec[eb[e] + 1]++;
  }
  for (let i = 0; i < n; i++) ec[i + 1] += ec[i];
  const en = new Int32Array(2 * m),
    ef = ec.slice(0, n);
  for (let e = 0; e < m; e++) {
    en[ef[ea[e]]++] = eb[e];
    en[ef[eb[e]]++] = ea[e];
  }
  //
  const Bf = new Float64Array(n * 3);
  {
    const hx = (gx >> 1) + 1,
      hy = (gy >> 1) + 1,
      hz = (gz >> 1) + 1,
      hg = new Int32Array(hx * hy * hz).fill(-1),
      up = new Int32Array(n);
    let hn = 0;
    for (let i = 0; i < n; i++) {
      const c = cellOf[i],
        a = (c % gx) >> 1,
        b = (((c / gx) | 0) % gy) >> 1,
        d = ((c / gxy) | 0) >> 1,
        k = a + b * hx + d * hx * hy;
      if (hg[k] < 0) hg[k] = hn++;
      up[i] = hg[k];
    }
    let A1 = new Float64Array(hn * 3),
      A2 = new Float64Array(hn * 3);
    const W1 = new Float64Array(hn);
    for (let i = 0; i < n; i++) {
      const h = 3 * up[i];
      A1[h] += FN[3 * i];
      A1[h + 1] += FN[3 * i + 1];
      A1[h + 2] += FN[3 * i + 2];
    }
    const T2 = table(m + 1),
      pa = new Int32Array(m),
      pb = new Int32Array(m);
    let pm = 0;
    for (let e = 0; e < m; e++) {
      let a = up[ea[e]],
        b = up[eb[e]];
      if (a === b) continue;
      if (a > b) {
        const t = a;
        a = b;
        b = t;
      }
      if (T2.id(a * 32768 + b) === pm) {
        pa[pm] = a;
        pb[pm++] = b;
      }
    }
    diffuse(A1, A2, W1, pa, pb, pm, hn, o.spread || 8);
    for (let h = 0; h < 3 * hn; h += 3) {
      const l = hyp(A1[h], A1[h + 1], A1[h + 2]) || 1;
      A1[h] /= l;
      A1[h + 1] /= l;
      A1[h + 2] /= l;
    }
    for (let i = 0; i < n; i++) {
      const h = 3 * up[i];
      let x = A1[h],
        y = A1[h + 1],
        z = A1[h + 2];
      for (let e = ec[i]; e < ec[i + 1]; e++) {
        const j = 3 * up[en[e]];
        x += A1[j];
        y += A1[j + 1];
        z += A1[j + 2];
      }
      Bf[3 * i] = x;
      Bf[3 * i + 1] = y;
      Bf[3 * i + 2] = z;
    }
  }
  for (let i = 0; i < 3 * n; i += 3) {
    const l = hyp(Bf[i], Bf[i + 1], Bf[i + 2]) || 1;
    Bf[i] /= l;
    Bf[i + 1] /= l;
    Bf[i + 2] /= l;
  }
  const flat = o.flat || 0.86,
    front = o.front ?? 0.04,
    FX = FACES.map((f) => f.n[0]),
    FZ = FACES.map((f) => f.n[2]);
  const faceOf = (x, y, z) => {
    const l = hyp(x, y, z) || 1;
    if (y / l > flat) return NW;
    let best = 0,
      bs = -1e9;
    for (let f = 0; f < NW; f++) {
      const s = (x * FX[f] + z * FZ[f]) / l + (f === 0 ? front : 0);
      if (s > bs) {
        bs = s;
        best = f;
      }
    }
    return best;
  };
  const F = new Uint8Array(n);
  for (let i = 0; i < n; i++) F[i] = faceOf(Bf[3 * i], Bf[3 * i + 1], Bf[3 * i + 2]);
  //
  const G = new Int32Array(n),
    stack = new Int32Array(n);
  let ng = 0,
    area = [];
  const flood = () => {
    G.fill(-1);
    ng = 0;
    area = [];
    for (let s = 0; s < n; s++) {
      if (G[s] >= 0) continue;
      let sp = 0,
        ar = 0;
      stack[sp++] = s;
      G[s] = ng;
      while (sp) {
        const i = stack[--sp];
        ar += A[i];
        for (let e = ec[i]; e < ec[i + 1]; e++) {
          const j = en[e];
          if (G[j] < 0 && F[j] === F[s]) {
            G[j] = ng;
            stack[sp++] = j;
          }
        }
      }
      area.push(ar);
      ng++;
    }
  };
  const least = o.least || 250,
    moved = new Uint8Array(n);
  for (let r = 0; r < 3; r++) {
    flood();
    const votes = new Float32Array(ng * 8);
    let any = false;
    for (let e = 0; e < m; e++) {
      const a = ea[e],
        b = eb[e],
        ga = G[a],
        gb = G[b];
      if (ga === gb) continue;
      if (area[ga] < least) {
        votes[ga * 8 + F[b]] += area[gb] >= least ? 2 : 1;
        any = true;
      }
      if (area[gb] < least) {
        votes[gb * 8 + F[a]] += area[ga] >= least ? 2 : 1;
        any = true;
      }
    }
    if (!any) break;
    const to = new Int8Array(ng).fill(-1);
    for (let g = 0; g < ng; g++) {
      if (area[g] >= least) continue;
      let b = 0;
      for (let f = 1; f <= NW; f++) if (votes[g * 8 + f] > votes[g * 8 + b]) b = f;
      if (votes[g * 8 + b] > 0) to[g] = b;
    }
    for (let i = 0; i < n; i++)
      if (to[G[i]] >= 0) {
        F[i] = to[G[i]];
        moved[i] = 1;
      }
  }
  flood();
  //
  const gf = new Uint8Array(ng),
    MN = new Float64Array(ng * 3),
    MC = new Float64Array(ng * 3);
  for (let i = 0; i < n; i++) {
    const g = G[i];
    gf[g] = F[i];
    for (let c = 0; c < 3; c++) {
      MN[3 * g + c] += FN[3 * i + c];
      MC[3 * g + c] += C[3 * i + c] * A[i];
    }
  }
  const FT = new Float64Array(ng * 6);
  for (let g = 0; g < ng; g++) {
    for (let c = 0; c < 3; c++) MC[3 * g + c] /= area[g] || 1;
    const Fc = FACES[gf[g]];
    let [tx, ty, tz] = Fc.t;
    let nx = MN[3 * g],
      ny = MN[3 * g + 1],
      nz = MN[3 * g + 2],
      l = hyp(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    nx += Fc.n[0] * 0.5;
    ny += Fc.n[1] * 0.5;
    nz += Fc.n[2] * 0.5;
    l = hyp(nx, ny, nz);
    nx /= l;
    ny /= l;
    nz /= l;
    const d = tx * nx + ty * ny + tz * nz;
    tx -= nx * d;
    ty -= ny * d;
    tz -= nz * d;
    l = hyp(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    FT.set([tx, ty, tz, ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx], 6 * g);
  }
  //
  //
  const SN = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    let x = 2 * FN[3 * i],
      y = 2 * FN[3 * i + 1],
      z = 2 * FN[3 * i + 2];
    for (let e = ec[i]; e < ec[i + 1]; e++) {
      const j = 3 * en[e];
      x += FN[j];
      y += FN[j + 1];
      z += FN[j + 2];
    }
    const l = hyp(x, y, z) || 1;
    SN[3 * i] = x / l;
    SN[3 * i + 1] = y / l;
    SN[3 * i + 2] = z / l;
  }
  const LT = new Float64Array(n * 6);
  const frameAt = (f, g, nx, ny, nz, out, q) => {
    let l = hyp(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const Fc = FACES[f].t;
    let tx = Fc[0],
      ty = 0,
      tz = Fc[2];
    const hl = Math.sqrt(nx * nx + nz * nz);
    if (hl > 0.2) {
      const cx = nz / hl,
        cz = -nx / hl,
        al = cx * tx + cz * tz;
      if (al > 0.2) {
        const w = Math.min(1, (hl - 0.2) / 0.4) * Math.min(1, (al - 0.2) / 0.3);
        tx += (cx - tx) * w;
        tz += (cz - tz) * w;
      }
    }
    const d = tx * nx + tz * nz;
    tx -= nx * d;
    ty -= ny * d;
    tz -= nz * d;
    l = hyp(tx, ty, tz);
    if (l < 0.2) {
      const k = 6 * g;
      tx = FT[k];
      ty = FT[k + 1];
      tz = FT[k + 2];
      l = 1;
    }
    tx /= l;
    ty /= l;
    tz /= l;
    out[q] = tx;
    out[q + 1] = ty;
    out[q + 2] = tz;
    if (out === LT) {
      out[q + 3] = ny * tz - nz * ty;
      out[q + 4] = nz * tx - nx * tz;
      out[q + 5] = nx * ty - ny * tx;
    }
  };
  for (let i = 0; i < n; i++) if (F[i] < NW) frameAt(F[i], G[i], SN[3 * i], SN[3 * i + 1], SN[3 * i + 2], LT, 6 * i);
  //
  const hold = o.hold ?? 2e-4,
    unfold = o.unfold ?? 0.6,
    Gr = graph(n),
    E = edges(m + 1, true);
  for (let i = 0; i < n; i++) {
    Gr.w[i] = A[i];
    Gr.g[i] = G[i];
    Gr.an[i] = hold * A[i] + (F[i] < NW ? 0 : 1);
    Gr.p[3 * i] = C[3 * i];
    Gr.p[3 * i + 1] = C[3 * i + 1];
    Gr.p[3 * i + 2] = C[3 * i + 2];
  }
  for (let e = 0; e < m; e++) {
    const a = ea[e],
      b = eb[e],
      g = G[a];
    if (g !== G[b] || gf[g] >= NW) continue;
    const ex = C[3 * b] - C[3 * a],
      ey = C[3 * b + 1] - C[3 * a + 1],
      ez = C[3 * b + 2] - C[3 * a + 2],
      L2 = ex * ex + ey * ey + ez * ez;
    if (L2 < 0.04) continue;
    const p = 6 * a,
      q = 6 * b,
      f = 6 * g;
    let du = 0.5 * (ex * (LT[p] + LT[q]) + ey * (LT[p + 1] + LT[q + 1]) + ez * (LT[p + 2] + LT[q + 2]));
    let dv = 0.5 * (ex * (LT[p + 3] + LT[q + 3]) + ey * (LT[p + 4] + LT[q + 4]) + ez * (LT[p + 5] + LT[q + 5]));
    const Q2 = du * du + dv * dv;
    if (Q2 > 1e-12) {
      const s = 1 + unfold * (Math.min(Math.sqrt(L2 / Q2), 2) - 1);
      du *= s;
      dv *= s;
    }
    E.add(
      a,
      b,
      Math.min(20, (ew[e] * 4) / (L2 + 0.1)) + 1e-3,
      du - (ex * FT[f] + ey * FT[f + 1] + ez * FT[f + 2]),
      dv - (ex * FT[f + 3] + ey * FT[f + 4] + ez * FT[f + 5]),
    );
  }
  link(Gr, E);
  solve(Gr, [6, 14, 32], [12, 16, 24]);
  //
  const X = Gr.x,
    lo = new Float64Array(ng * 2).fill(1e9),
    hi = new Float64Array(ng * 2).fill(-1e9);
  for (let i = 0; i < n; i++) {
    const g = G[i],
      f = 6 * g,
      x = C[3 * i],
      y = C[3 * i + 1],
      z = C[3 * i + 2];
    const u = x * FT[f] + y * FT[f + 1] + z * FT[f + 2] + X[2 * i],
      w = x * FT[f + 3] + y * FT[f + 4] + z * FT[f + 5] + X[2 * i + 1];
    if (u < lo[2 * g]) lo[2 * g] = u;
    if (u > hi[2 * g]) hi[2 * g] = u;
    if (w < lo[2 * g + 1]) lo[2 * g + 1] = w;
    if (w > hi[2 * g + 1]) hi[2 * g + 1] = w;
  }
  const off = new Float64Array(ng * 2),
    seat = o.seat || [0, 0, 0, 0, 0, 0];
  for (let g = 0; g < ng; g++) {
    const f = gf[g],
      w = hi[2 * g] - lo[2 * g],
      h = hi[2 * g + 1] - lo[2 * g + 1];
    if (f >= NW) {
      off[2 * g] = -lo[2 * g];
      off[2 * g + 1] = -lo[2 * g + 1];
      continue;
    }
    const Fc = FACES[f].t,
      cu = MC[3 * g] * Fc[0] + MC[3 * g + 2] * Fc[2] + seat[f];
    let u0 = cu - w / 2;
    u0 -= Math.floor(u0 / R.Wm) * R.Wm;
    off[2 * g] = u0 - lo[2 * g];
    const v0 = MC[3 * g + 1] - (o.v0 ?? -120) - h / 2;
    off[2 * g + 1] = (h < R.Hm - 4 ? Math.max(2, Math.min(R.Hm - 2 - h, v0)) : 0) - lo[2 * g + 1];
  }
  //
  const K8 = [0, 1, gx, gx + 1, gxy, gxy + 1, gxy + gx, gxy + gx + 1];
  const CV = new Float32Array(n * 8 * 8),
    border = new Uint8Array(n);
  const CT = table(n * 2),
    CS = new Float32Array((n * 3 + 64) * 9);
  const cornerVal = (c, g) => {
    const before = CT.n,
      id = CT.id(c * 128 + (g & 127)),
      q = id * 9;
    if (id === before && q + 9 <= CS.length) {
      let su = 0,
        sv = 0,
        sx = 0,
        sy = 0,
        sz = 0,
        tx = 0,
        ty = 0,
        tz = 0,
        sw = 0;
      for (let e = 0; e < 8; e++) {
        const t = grid[c - K8[e]];
        if (t < 0 || G[t] !== g) continue;
        const w = A[t] + 0.5;
        su += w * X[2 * t];
        sv += w * X[2 * t + 1];
        sx += w * SN[3 * t];
        sy += w * SN[3 * t + 1];
        sz += w * SN[3 * t + 2];
        tx += w * LT[6 * t];
        ty += w * LT[6 * t + 1];
        tz += w * LT[6 * t + 2];
        sw += w;
      }
      if (sw > 0) {
        const iw = 1 / sw;
        CS[q] = su * iw;
        CS[q + 1] = sv * iw;
        CS[q + 2] = sx * iw;
        CS[q + 3] = sy * iw;
        CS[q + 4] = sz * iw;
        CS[q + 5] = tx * iw;
        CS[q + 6] = ty * iw;
        CS[q + 7] = tz * iw;
        CS[q + 8] = 1;
      }
    }
    return q;
  };
  for (let i = 0; i < n; i++) {
    const c = cellOf[i],
      g = G[i];
    for (let e = 0; e < 8; e++) {
      const cc = c + K8[e],
        q = cornerVal(cc, g),
        o8 = (i * 8 + e) * 8;
      if (q + 9 <= CS.length && CS[q + 8]) for (let d = 0; d < 8; d++) CV[o8 + d] = CS[q + d];
      else {
        CV[o8] = X[2 * i];
        CV[o8 + 1] = X[2 * i + 1];
        for (let d = 0; d < 3; d++) {
          CV[o8 + 2 + d] = SN[3 * i + d];
          CV[o8 + 5 + d] = LT[6 * i + d];
        }
      }
      if (!border[i])
        for (let f = 0; f < 8; f++) {
          const t = grid[cc - K8[f]];
          if (t >= 0 && G[t] !== g) {
            border[i] = 1;
            break;
          }
        }
    }
  }
  //
  const VG = votePatch(P, np, of, border, G, grid, C, K8, x0, y0, z0, inv, gx, gxy, 1 / (1.6 * cs * cs));
  const TG = new Int32Array(nt),
    face = new Uint8Array(nt);
  triPatch(I, nt, VG, gf, TG, face);
  //
  const ncap = np + (np >> 1) + 1024,
    node = new Int32Array(I.length),
    vert = new Int32Array(ncap),
    patch = new Int32Array(ncap);
  const nn = assign(np, cnt, adj, TG, node, vert, patch);
  const uv = new Float32Array(nn * 2),
    T = new Float32Array(nn * 3),
    NS = new Float32Array(np * 3),
    acc = new Float64Array(8),
    tmp = new Float32Array(64);
  for (let i = 0; i < nn; i++) {
    const v = vert[i],
      g = patch[i],
      f = 6 * g,
      x = P[3 * v],
      y = P[3 * v + 1],
      z = P[3 * v + 2],
      c0 = of[v];
    let u = x * FT[f] + y * FT[f + 1] + z * FT[f + 2] + off[2 * g],
      w = x * FT[f + 3] + y * FT[f + 4] + z * FT[f + 5] + off[2 * g + 1];
    const fx = (x - x0) * inv,
      fy = (y - y0) * inv,
      fz = (z - z0) * inv,
      a = fx - (fx | 0),
      b = fy - (fy | 0),
      c = fz - (fz | 0);
    let src = CV,
      base = c0 * 64;
    const own = G[c0] === g;
    if (!own) {
      src = tmp;
      base = 0;
      let any = -1;
      for (let e = 0; e < 8; e++) {
        const q = cornerVal(cellOf[c0] + K8[e], g);
        if (q + 9 <= CS.length && CS[q + 8]) {
          for (let d = 0; d < 8; d++) tmp[e * 8 + d] = CS[q + d];
          if (any < 0) any = e;
        } else tmp[e * 8] = NaN;
      }
      for (let e = 0; e < 8; e++)
        if (tmp[e * 8] !== tmp[e * 8])
          for (let d = 0; d < 8; d++)
            tmp[e * 8 + d] = any >= 0 ? tmp[any * 8 + d] : d < 2 ? 0 : d < 5 ? CV[c0 * 64 + e * 8 + d] : FT[f + d - 5];
    }
    blend(src, base, a, b, c, acc);
    if (own || (NS[3 * v] === 0 && NS[3 * v + 1] === 0 && NS[3 * v + 2] === 0)) {
      const l = 1 / (hyp(acc[2], acc[3], acc[4]) || 1);
      NS[3 * v] = acc[2] * l;
      NS[3 * v + 1] = acc[3] * l;
      NS[3 * v + 2] = acc[4] * l;
    }
    const l = gf[g] < NW ? hyp(acc[5], acc[6], acc[7]) : 0;
    if (gf[g] < NW) {
      u += acc[0];
      w += acc[1];
    }
    if (l > 1e-6) {
      T[3 * i] = acc[5] / l;
      T[3 * i + 1] = acc[6] / l;
      T[3 * i + 2] = acc[7] / l;
    } else {
      T[3 * i] = FT[f];
      T[3 * i + 1] = FT[f + 1];
      T[3 * i + 2] = FT[f + 2];
    }
    uv[2 * i] = u;
    uv[2 * i + 1] = w;
  }
  //
  const shift = (g, du, dv = 0) => {
    for (let i = 0; i < nn; i++)
      if (patch[i] === g) {
        uv[2 * i] += du;
        uv[2 * i + 1] += dv;
      }
  };
  return { shift, node, vert, patch, uv, T, NS, n: nn, face, gf, ng, area, MC };
}
