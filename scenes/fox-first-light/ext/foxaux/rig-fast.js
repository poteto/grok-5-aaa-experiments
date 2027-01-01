import { smooth as hostSmooth, normals as hostNormals } from '../../modules/creature/keyed/meshutil.js';

export function smooth(X, c, adj, iters, lam = 0.5, w = null) {
  const off = adj.off,
    A = adj.A,
    n = off.length - 1;
  if (!(X instanceof Float32Array) || X.length !== c * n || !(iters >= 1) || !(c >= 1) || (w && w.length < n))
    return hostSmooth(X, c, adj, iters, lam, w);
  const list = new Int32Array(n);
  let cnt = 0,
    front = null;
  if (w) {
    for (let i = 0; i < n; i++) if (w[i] !== 0 && off[i] !== off[i + 1]) list[cnt++] = i;
  } else {
    const on = new Uint8Array(n);
    if (c === 1) {
      for (let i = 0; i < n; i++)
        if (X[i] !== 0) {
          on[i] = 1;
          list[cnt++] = i;
        }
    } else
      for (let i = 0, o = 0; i < n; i++, o += c)
        for (let q = 0; q < c; q++)
          if (X[o + q] !== 0) {
            on[i] = 1;
            list[cnt++] = i;
            break;
          }
    if (cnt < n * 0.6) front = { on, a0: 0 };
    else cnt = -1;
  }
  let src = X,
    dst = new Float32Array(X.length);
  dst.set(X);
  for (let it = 0; it < iters; it++) {
    const L = typeof lam === 'number' ? lam : lam[it & 1];
    if (front) {
      const on = front.on,
        a1 = cnt;
      for (let j = front.a0; j < a1; j++) {
        const i = list[j];
        for (let e = off[i], e1 = off[i + 1]; e < e1; e++) {
          const u = A[e];
          if (!on[u]) {
            on[u] = 1;
            list[cnt++] = u;
          }
        }
      }
      front.a0 = a1;
      if (cnt > n * 0.75) {
        front = null;
        cnt = -1;
      }
    }
    const all = cnt < 0,
      m = all ? n : cnt;
    if (c === 1) {
      for (let j = 0; j < m; j++) {
        const i = all ? j : list[j],
          a = off[i],
          b = off[i + 1];
        if (a === b) continue;
        let s = 0;
        for (let e = a; e < b; e++) s += src[A[e]];
        const v = src[i];
        dst[i] = v + (s / (b - a) - v) * (w ? L * w[i] : L);
      }
    } else if (c !== 3) wide(src, dst, c, off, A, all ? null : list, m, L, w);
    else {
      for (let j = 0; j < m; j++) {
        const i = all ? j : list[j],
          a = off[i],
          b = off[i + 1];
        if (a === b) continue;
        let x = 0,
          y = 0,
          z = 0;
        for (let e = a; e < b; e++) {
          const q = 3 * A[e];
          x += src[q];
          y += src[q + 1];
          z += src[q + 2];
        }
        const o = 3 * i,
          k = b - a,
          l = w ? L * w[i] : L,
          v0 = src[o],
          v1 = src[o + 1],
          v2 = src[o + 2];
        dst[o] = v0 + (x / k - v0) * l;
        dst[o + 1] = v1 + (y / k - v1) * l;
        dst[o + 2] = v2 + (z / k - v2) * l;
      }
    }
    const t = src;
    src = dst;
    dst = t;
  }
  return src;
}

function wide(src, dst, c, off, A, list, m, L, w) {
  for (let j = 0; j < m; j++) {
    const i = list ? list[j] : j,
      a = off[i],
      b = off[i + 1];
    if (a === b) continue;
    const o = c * i,
      k = b - a,
      l = w ? L * w[i] : L;
    let q = 0;
    for (; q + 2 < c; q += 3) {
      let x = 0,
        y = 0,
        z = 0;
      for (let e = a; e < b; e++) {
        const p = c * A[e] + q;
        x += src[p];
        y += src[p + 1];
        z += src[p + 2];
      }
      const r = o + q,
        v0 = src[r],
        v1 = src[r + 1],
        v2 = src[r + 2];
      dst[r] = v0 + (x / k - v0) * l;
      dst[r + 1] = v1 + (y / k - v1) * l;
      dst[r + 2] = v2 + (z / k - v2) * l;
    }
    for (; q < c; q++) {
      let x = 0;
      for (let e = a; e < b; e++) x += src[c * A[e] + q];
      const v = src[o + q];
      dst[o + q] = v + (x / k - v) * l;
    }
  }
}

export function normals(P, I, mask) {
  if (!mask) return hostNormals(P, I);
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const i = I[t],
      j = I[t + 1],
      k = I[t + 2];
    if (!(mask[i] || mask[j] || mask[k])) continue;
    const a = 3 * i,
      b = 3 * j,
      c = 3 * k;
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
  for (let v = 0, i = 0; i < N.length; v++, i += 3) {
    if (!mask[v]) continue;
    const x = N[i],
      y = N[i + 1],
      z = N[i + 2],
      l = Math.hypot(x, y, z) || 1;
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return N;
}
