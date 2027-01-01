//
//
import { topology, gather, Solid } from './wind.js';
import { sampler, spreadIn, cells } from './faces.js';

const STEP = 0.0025;
const H = { d: 0, x: 0, y: 0, z: 0, t: -1 };

/*                                                                                               */
export function gloveBody(g) {
  if (g.clearBody) return g.clearBody;
  const P = g.rest?.P || g.P,
    topo = topology(P, g.idx),
    V = gather(topo, P),
    S = new Solid(topo, V, { one: true });
  const tris = [];
  for (let t = 0; t < S.nt; t++) if (S.tag[t] >= 0) tris.push(t);
  const F = sampler(
    V,
    S.I,
    tris,
    STEP,
    Int32Array.from(topo.src, (v) => g.weld[v]),
  );
  return (g.clearBody = { topo, V, S, F });
}

/*                                                                    */
export const cloud = (pts) => (pts.c ? pts : cells(pts));

function each(B, C, f, pad = 0) {
  const S = B.S,
    b = S.box(),
    { pts, st, c, n } = C;
  for (let j = 0; j < n; j++) {
    const x = c[j * 4],
      y = c[j * 4 + 1],
      z = c[j * 4 + 2],
      r = c[j * 4 + 3] + pad;
    if (x + r < b[0] || y + r < b[1] || z + r < b[2] || x - r > b[3] || y - r > b[4] || z - r > b[5]) continue;
    if (st[j + 1] - st[j] > 4 && S.near(x, y, z, r, H, 0).t < 0 && !S.inside(x, y, z)) continue;
    for (let i = st[j] * 3; i < st[j + 1] * 3; i += 3) f(pts[i], pts[i + 1], pts[i + 2]);
  }
}

/*                                                    */
export function inside(B, P, pts, tol, out = []) {
  out.length = 0;
  gather(B.topo, P, B.V);
  B.S.update(B.V);
  const S = B.S;
  each(B, cloud(pts), (x, y, z) => {
    if (!S.inside(x, y, z)) return;
    const h = S.near(x, y, z, 0.05, H, 0);
    if (h.t < 0 || h.d <= tol) return;
    out.push({ x, y, z, d: h.d, hx: h.x, hy: h.y, hz: h.z, t: h.t });
  });
  return out;
}

/*                                         */
export function deepest(B, P, pts) {
  gather(B.topo, P, B.V);
  B.S.update(B.V);
  const S = B.S;
  let best = 0;
  each(B, cloud(pts), (x, y, z) => {
    if (!S.inside(x, y, z)) return;
    if (best > 0 && S.near(x, y, z, best, H, 0).t >= 0) return;
    const h = S.near(x, y, z, 0.06, H, 0);
    if (h.t >= 0 && h.d > best) best = h.d;
  });
  return best;
}

/*                                       */
export function normals(g, R, P) {
  const N = (R.N3 ||= new Float32Array(g.n * 3)),
    I = g.idx,
    W = g.weld;
  N.fill(0);
  for (let t = 0; t < I.length; t += 3) {
    const a = W[I[t]] * 3,
      b = W[I[t + 1]] * 3,
      c = W[I[t + 2]] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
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
  for (const i of R.uniq) {
    const o = i * 3,
      l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1;
    N[o] /= l;
    N[o + 1] /= l;
    N[o + 2] /= l;
  }
  return N;
}
const weld = (g, R, P) => {
  for (const i of R.dup) {
    const w = g.weld[i] * 3;
    P[i * 3] = P[w];
    P[i * 3 + 1] = P[w + 1];
    P[i * 3 + 2] = P[w + 2];
  }
};

/* 
                                                                                                        
                                                                                                           
 */
export function dent(
  g,
  R,
  B,
  P,
  pts,
  W,
  { tol = 0.0006, gap = 0.0006, most = 0.014, total = 0.012, passes = 4, reach = 0.01 } = {},
) {
  const hits = [],
    U = R.uniq,
    src = B.topo.src,
    I = B.S.I,
    nv = B.topo.nv,
    C = cloud(pts);
  const D = (R.D2 ||= new Float32Array(g.n * 3)),
    M = (R.M2 ||= new Float32Array(g.n)),
    P0 = (R.P0 ||= new Float32Array(g.n * 3));
  let first = 0;
  for (let pass = 0; pass < passes; pass++) {
    inside(B, P, C, tol, hits);
    if (!hits.length) break;
    hits.sort((a, b) => b.d - a.d);
    if (!pass) {
      first = hits[0].d;
      P0.set(P);
    }
    const N = normals(g, R, P);
    D.fill(0);
    M.fill(0);
    const used = [];
    for (const h of hits) {
      if (h.d > most) continue;
      if (used.some((u) => (u.x - h.x) ** 2 + (u.y - h.y) ** 2 + (u.z - h.z) ** 2 < 0.000012)) continue;
      if (I[h.t * 3] >= nv || I[h.t * 3 + 1] >= nv || I[h.t * 3 + 2] >= nv) continue;
      used.push(h);
      if (used.length > 80) break;
      const nx = (h.x - h.hx) / h.d,
        ny = (h.y - h.hy) / h.d,
        nz = (h.z - h.hz) / h.d;
      //
      let m = h.d + gap;
      for (let s = 0; s < 4 && W.d(h.x + nx * (m - h.d), h.y + ny * (m - h.d), h.z + nz * (m - h.d)) < 0; s++)
        m += 0.001;
      m = Math.min(m, most);
      const rr = reach + m * 0.8,
        r2 = rr * rr,
        core = 0.005;
      for (let q = 0; q < U.length; q++) {
        const i = U[q],
          o = i * 3,
          dx = P[o] - h.hx,
          dy = P[o + 1] - h.hy,
          dz = P[o + 2] - h.hz,
          d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > r2) continue;
        const dn = dx * nx + dy * ny + dz * nz,
          along = h.d - dn + gap;
        if (along <= 0) continue;
        //
        const face = -(N[o] * nx + N[o + 1] * ny + N[o + 2] * nz);
        if (face < -0.1) continue;
        const back = dn < -0.004 ? Math.max(0, 1 + (dn + 0.004) / 0.008) : 1;
        if (back <= 0) continue;
        const lat = Math.sqrt(Math.max(0, d2 - dn * dn));
        const w = lat < core ? 1 : Math.max(0, 1 - (lat - core) / (rr - core));
        const v = Math.min(along, m) * w * w * (3 - 2 * w) * back * Math.min(1, 0.4 + face * 1.5);
        if (v > M[i]) {
          M[i] = v;
          D[o] = nx * v;
          D[o + 1] = ny * v;
          D[o + 2] = nz * v;
        }
      }
      for (let e = 0; e < 3; e++) {
        const i = g.weld[src[I[h.t * 3 + e]]],
          o = i * 3;
        if (m > M[i]) {
          M[i] = m;
          D[o] = nx * m;
          D[o + 1] = ny * m;
          D[o + 2] = nz * m;
        }
      }
    }
    if (!used.length) break;
    for (let q = 0; q < U.length; q++) {
      const i = U[q];
      if (!(M[i] > 0)) continue;
      const o = i * 3;
      let x = P[o] + D[o] - P0[o],
        y = P[o + 1] + D[o + 1] - P0[o + 1],
        z = P[o + 2] + D[o + 2] - P0[o + 2];
      const l = Math.hypot(x, y, z);
      if (l > total) {
        const k = total / l;
        x *= k;
        y *= k;
        z *= k;
      }
      P[o] = P0[o] + x;
      P[o + 1] = P0[o + 1] + y;
      P[o + 2] = P0[o + 2] + z;
    }
    weld(g, R, P);
  }
  return first;
}

//
/*                                        */
export function exactBody(P, I, { cap = true, rings = false, sheets = false } = {}) {
  const topo = topology(P, I),
    V = gather(topo, P),
    S = new Solid(topo, V, { cap, rings });
  S.expose();
  const T = [],
    K = [];
  for (let t = 0; t < S.nt; t++)
    if (!S.hid[t] && S.tag[t] >= 0) {
      T.push(S.I[t * 3], S.I[t * 3 + 1], S.I[t * 3 + 2]);
      K.push(1);
    }
  if (sheets)
    for (const d of S.dropped)
      for (const t of d.s.tris) {
        T.push(topo.T[t * 3], topo.T[t * 3 + 1], topo.T[t * 3 + 2]);
        K.push(0);
      }
  const box = new Float32Array(K.length * 6);
  const E = { topo, V, S, T: Int32Array.from(T), K: Uint8Array.from(K), box, t: null, regions: [] };
  boxes(E);
  return E;
}
function boxes(E) {
  const { T, V, box } = E;
  for (let t = 0; t < T.length / 3; t++) {
    const a = T[t * 3] * 3,
      b = T[t * 3 + 1] * 3,
      c = T[t * 3 + 2] * 3;
    for (let k = 0; k < 3; k++) {
      box[t * 6 + k] = Math.min(V[a + k], V[b + k], V[c + k]);
      box[t * 6 + 3 + k] = Math.max(V[a + k], V[b + k], V[c + k]);
    }
  }
}
export function poseExact(E, P, t) {
  if (E.t === t) return E;
  gather(E.topo, P, E.V);
  E.S.update(E.V);
  E.t = t;
  E.moved = true;
  for (const r of E.regions) r.fresh = false;
  return E;
}

/*                                                                */
function region(E, c) {
  let r = E.regions.find((q) => Math.hypot(q.c[0] - c[0], q.c[1] - c[1], q.c[2] - c[2]) < 0.06);
  if (r) return r;
  const R = 0.24,
    lo = c.map((v) => v - R),
    hi = c.map((v) => v + R),
    { T, V, box, S, K } = E,
    tri = [],
    w = [],
    seen = new Set(),
    q = 1 / 0.0015;
  const take = (t, x, y, z, u, v) => {
    const key = (Math.round((x - lo[0]) * q) * 4096 + Math.round((y - lo[1]) * q)) * 4096 + Math.round((z - lo[2]) * q);
    if (seen.has(key)) return;
    seen.add(key);
    tri.push(t);
    w.push(u, v);
  };
  for (let t = 0; t < K.length; t++) {
    const o = t * 6;
    if (
      box[o] > hi[0] ||
      box[o + 1] > hi[1] ||
      box[o + 2] > hi[2] ||
      box[o + 3] < lo[0] ||
      box[o + 4] < lo[1] ||
      box[o + 5] < lo[2]
    )
      continue;
    const a = T[t * 3] * 3,
      b = T[t * 3 + 1] * 3,
      cc = T[t * 3 + 2] * 3;
    let nx = 0,
      ny = 0,
      nz = 0;
    if (K[t] && S.groups.length > 1) {
      const ux = V[b] - V[a],
        uy = V[b + 1] - V[a + 1],
        uz = V[b + 2] - V[a + 2],
        vx = V[cc] - V[a],
        vy = V[cc + 1] - V[a + 1],
        vz = V[cc + 2] - V[a + 2];
      nx = uy * vz - uz * vy;
      ny = uz * vx - ux * vz;
      nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx *= 0.0005 / l;
      ny *= 0.0005 / l;
      nz *= 0.0005 / l;
    }
    const buried = nx || ny || nz ? (x, y, z) => S.inside(x + nx, y + ny, z + nz) : () => false;
    [
      [a, 0, 0],
      [b, 1, 0],
      [cc, 0, 1],
    ].forEach(([p, u, v]) => {
      const x = V[p],
        y = V[p + 1],
        z = V[p + 2];
      if (x >= lo[0] && y >= lo[1] && z >= lo[2] && x <= hi[0] && y <= hi[1] && z <= hi[2] && !buried(x, y, z))
        take(t, x, y, z, u, v);
    });
    spreadIn(V, a, b, cc, STEP, lo, hi, (x, y, z, u, v) => {
      if (!buried(x, y, z)) take(t, x, y, z, u, v);
    });
  }
  r = { c: c.slice(), tri: Int32Array.from(tri), w: Float32Array.from(w), fresh: false, G: null };
  E.regions.push(r);
  return r;
}
function placed(E, r) {
  if (r.fresh) return r.G;
  const { T, V } = E,
    n = r.tri.length,
    pts = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const t = r.tri[i] * 3,
      a = T[t] * 3,
      b = T[t + 1] * 3,
      c = T[t + 2] * 3,
      u = r.w[i * 2],
      v = r.w[i * 2 + 1],
      w = 1 - u - v;
    for (let k = 0; k < 3; k++) pts[i * 3 + k] = V[a + k] * w + V[b + k] * u + V[c + k] * v;
  }
  r.G = cells(pts);
  r.fresh = true;
  return r.G;
}

/*                                                                                                            */
export function gatherCloud(list, lo, hi) {
  let n = 0,
    m = 0;
  const pick = [];
  for (const { G, B } of list)
    for (let j = 0; j < G.n; j++) {
      const c = G.c,
        a = c[j * 4],
        b = c[j * 4 + 1],
        d = c[j * 4 + 2],
        r = c[j * 4 + 3];
      const x = B[0] * a + B[4] * b + B[8] * d + B[12];
      if (x + r < lo[0] || x - r > hi[0]) continue;
      const y = B[1] * a + B[5] * b + B[9] * d + B[13];
      if (y + r < lo[1] || y - r > hi[1]) continue;
      const z = B[2] * a + B[6] * b + B[10] * d + B[14];
      if (z + r < lo[2] || z - r > hi[2]) continue;
      pick.push(G, B, j, x, y, z, r);
      n += G.st[j + 1] - G.st[j];
      m++;
    }
  const pts = new Float32Array(n * 3),
    st = new Int32Array(m + 1),
    c = new Float32Array(m * 4);
  let q = 0;
  for (let k = 0; k < m; k++) {
    const o = k * 7,
      G = pick[o],
      B = pick[o + 1],
      j = pick[o + 2],
      V = G.pts;
    c[k * 4] = pick[o + 3];
    c[k * 4 + 1] = pick[o + 4];
    c[k * 4 + 2] = pick[o + 5];
    c[k * 4 + 3] = pick[o + 6];
    for (let i = G.st[j] * 3; i < G.st[j + 1] * 3; i += 3, q += 3) {
      const a = V[i],
        b = V[i + 1],
        d = V[i + 2];
      pts[q] = B[0] * a + B[4] * b + B[8] * d + B[12];
      pts[q + 1] = B[1] * a + B[5] * b + B[9] * d + B[13];
      pts[q + 2] = B[2] * a + B[6] * b + B[10] * d + B[14];
    }
    st[k + 1] = q / 3;
  }
  return { pts, st, c, n: m };
}
export function boxOf(P, R, pad = 0.002) {
  const lo = [9, 9, 9],
    hi = [-9, -9, -9];
  for (let q = 0; q < R.uniq.length; q++) {
    const i = R.uniq[q] * 3;
    for (let k = 0; k < 3; k++) {
      const v = P[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  }
  return [lo.map((v) => v - pad), hi.map((v) => v + pad)];
}

/*                                                                            */
export function exactPoints(L, P, R, pad = 0.002) {
  const [lo, hi] = boxOf(P, R, pad);
  return gatherCloud(
    L.map(({ E, A, B }) => ({
      B,
      G: placed(
        E,
        region(E, [
          A[8] * 0.07 + A[4] * -0.03 + A[12],
          A[9] * 0.07 + A[5] * -0.03 + A[13],
          A[10] * 0.07 + A[6] * -0.03 + A[14],
        ]),
      ),
    })),
    lo,
    hi,
  );
}

/*                                                                                      */
export function exactIn(L, P, R, tol, out = [], F = null, stop = Infinity) {
  out.length = 0;
  const dist = (R.dist ||= new Float32Array(R.uniq.length ? P.length / 3 : 0));
  for (const { E, A } of L) {
    const S = E.S;
    if (!S.nn) continue;
    const B = L.find((q) => q.E === E).B;
    const hit = (i, j, x, y, z) => {
      const a = A[0] * x + A[4] * y + A[8] * z + A[12],
        b = A[1] * x + A[5] * y + A[9] * z + A[13],
        c = A[2] * x + A[6] * y + A[10] * z + A[14];
      if (!S.inside(a, b, c)) {
        if (j < 0 && F) {
          const h = S.near(a, b, c, 0.012, H, 1);
          dist[i] = h.t < 0 ? 1 : h.d;
        }
        return;
      }
      if (j < 0) dist[i] = -1;
      if (tol > 0.002 && S.near(a, b, c, tol, H, 1).t >= 0) return;
      const h = S.depth(a, b, c, 0.06, H);
      if (h.d <= tol || h.t < 0) return;
      const u = (h.x - a) / h.d,
        v = (h.y - b) / h.d,
        w = (h.z - c) / h.d;
      out.push({
        i,
        j,
        d: h.d,
        x: B[0] * u + B[4] * v + B[8] * w,
        y: B[1] * u + B[5] * v + B[9] * w,
        z: B[2] * u + B[6] * v + B[10] * w,
      });
    };
    for (let q = 0; q < R.uniq.length; q++) {
      const i = R.uniq[q],
        o = i * 3;
      hit(i, -1, P[o], P[o + 1], P[o + 2]);
      if (out.length && out[out.length - 1].d > stop) return out;
    }
    if (!F) continue;
    const { T, W, n } = F;
    for (let j = 0; j < n; j++) {
      const a = T[j * 3],
        b = T[j * 3 + 1],
        c = T[j * 3 + 2];
      if (dist[a] > 0.5 && dist[b] > 0.5 && dist[c] > 0.5) continue;
      const u = W[j * 2],
        v = W[j * 2 + 1],
        w = 1 - u - v,
        A3 = a * 3,
        B3 = b * 3,
        C3 = c * 3;
      hit(
        a,
        j,
        P[A3] * w + P[B3] * u + P[C3] * v,
        P[A3 + 1] * w + P[B3 + 1] * u + P[C3 + 1] * v,
        P[A3 + 2] * w + P[B3 + 2] * u + P[C3 + 2] * v,
      );
      if (out.length && out[out.length - 1].d > stop) return out;
    }
  }
  return out;
}

/*                                                                                                  */
export function liftOut(g, R, L, P, { tol = 0.0004, gap = 0.0004, most = 0.012, F = null, passes = 3 } = {}) {
  const D = (R.D4 ||= new Float32Array(g.n * 3)),
    E = (R.E4 ||= new Float32Array(g.n * 3)),
    M = (R.M4 ||= new Float32Array(g.n)),
    hit = (R.h4 ||= new Uint8Array(g.n)),
    hits = [];
  let first = 0;
  const put = (i, h, m) => {
    if (m <= M[i]) return;
    M[i] = m;
    D[i * 3] = h.x * m;
    D[i * 3 + 1] = h.y * m;
    D[i * 3 + 2] = h.z * m;
    hit[i] = 1;
  };
  for (let pass = 0; pass < passes; pass++) {
    exactIn(L, P, R, tol, hits, F);
    if (!hits.length) break;
    D.fill(0);
    M.fill(0);
    hit.fill(0);
    for (const h of hits) {
      if (!pass && h.d > first) first = h.d;
      if (h.d > most) continue;
      const m = h.d + gap;
      if (h.j < 0) put(h.i, h, m);
      else for (let k = 0; k < 3; k++) put(F.T[h.j * 3 + k], h, m);
    }
    for (let k = 0; k < 2; k++) {
      E.set(D);
      for (const i of R.uniq) {
        if (hit[i] === 1) continue;
        const a = R.st[i],
          b = R.st[i + 1];
        if (a === b) continue;
        let x = 0,
          y = 0,
          z = 0,
          c = 0;
        for (let j = a; j < b; j++) {
          const v = R.adj[j];
          if (hit[v]) {
            x += E[v * 3];
            y += E[v * 3 + 1];
            z += E[v * 3 + 2];
            c++;
          }
        }
        if (c) {
          const s = 0.9 / (b - a);
          D[i * 3] = x * s;
          D[i * 3 + 1] = y * s;
          D[i * 3 + 2] = z * s;
          hit[i] = 2;
        }
      }
    }
    for (const i of R.uniq)
      if (hit[i]) {
        P[i * 3] += D[i * 3];
        P[i * 3 + 1] += D[i * 3 + 1];
        P[i * 3 + 2] += D[i * 3 + 2];
      }
    weld(g, R, P);
  }
  return first;
}

/*                                              */
export function thinCloud(C, step = 0.004) {
  const seen = new Set(),
    out = [],
    P = C.pts,
    q = 1 / step;
  for (let i = 0; i < P.length; i += 3) {
    const k =
      (Math.floor(P[i] * q) + 2048) * 16777216 +
      (Math.floor(P[i + 1] * q) + 2048) * 4096 +
      Math.floor(P[i + 2] * q) +
      2048;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(P[i], P[i + 1], P[i + 2]);
  }
  return cells(out, 0.016);
}
