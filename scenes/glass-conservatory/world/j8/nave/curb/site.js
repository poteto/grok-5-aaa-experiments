import { buildCurbs } from '../../../focus/surfaces/nave/floor/curb.js';
import { views, seen } from '../../../focus/foliage/j7/geo.js';

let cache = null;
export const release = () => {
  cache = null;
};
export function oldStones() {
  if (cache) return cache;
  const V = views(3),
    size = (x, z) => seen(V, x, 0.05, z, 1, 0.3);
  const C = buildCurbs((x, z) => {
    const k = size(x, z);
    return k > 0.6 ? 0.012 : k > 0.25 ? 0.02 : 0.035;
  });
  const m = C.mesh,
    d = m.d,
    owner = new Int32Array(m.n);
  let k = 0,
    v0 = 0;
  for (let i = 1; i <= m.n; i++)
    if (i === m.n || d[i * 20 + 19] !== d[v0 * 20 + 19]) {
      const s = C.stones[k];
      s.v0 = v0;
      s.v1 = i;
      s.seed = d[v0 * 20 + 19];
      s.col = [d[v0 * 20 + 8], d[v0 * 20 + 9], d[v0 * 20 + 10]];
      s.wet = d[v0 * 20 + 13];
      for (let j = v0; j < i; j++) owner[j] = k;
      v0 = i;
      k++;
    }
  if (k !== C.stones.length) throw new Error('curb stones do not match');
  const tri0 = new Int32Array(k).fill(-1),
    tri1 = new Int32Array(k);
  for (let t = 0; t < m.ni; t += 3) {
    const o = owner[m.idx[t]];
    if (tri0[o] < 0) tri0[o] = t;
    tri1[o] = t + 3;
  }
  C.stones.forEach((s, i) => {
    s.i0 = tri0[i];
    s.i1 = tri1[i];
    s.tris = (s.i1 - s.i0) / 3;
  });
  return (cache = { ...C, owner });
}

export function frameOf(s) {
  const a = s.place(0, 0),
    b = s.place(s.L, 0),
    c = s.place(0, s.W);
  const eu = [(b[0] - a[0]) / s.L, (b[1] - a[1]) / s.L],
    ev = [(c[0] - a[0]) / s.W, (c[1] - a[1]) / s.W];
  const det = eu[0] * ev[1] - eu[1] * ev[0];
  return {
    o: a,
    eu,
    ev,
    det,
    to: (u, v) => [a[0] + eu[0] * u + ev[0] * v, a[1] + eu[1] * u + ev[1] * v],
    from: (x, z) => {
      const dx = x - a[0],
        dz = z - a[1];
      return [(dx * ev[1] - dz * ev[0]) / det, (eu[0] * dz - eu[1] * dx) / det];
    },
  };
}

export function pathOf(s) {
  const n = Math.max(2, Math.ceil(s.L / 0.02)),
    A = new Float64Array((n + 1) * 4);
  for (let i = 0; i <= n; i++) {
    const u = (s.L * i) / n,
      a = s.place(u, 0),
      b = s.place(u, s.W);
    A.set([a[0], a[1], (b[0] - a[0]) / s.W, (b[1] - a[1]) / s.W], i * 4);
  }
  const st = s.L / n,
    o = [0, 0, 0, 0, 0, 0];
  const at = (u, v) => {
    let f = u / st,
      i = Math.floor(f);
    i = i < 0 ? 0 : i > n - 1 ? n - 1 : i;
    f -= i;
    const p = i * 4,
      q = p + 4;
    const ex = A[p + 2] + (A[q + 2] - A[p + 2]) * f,
      ez = A[p + 3] + (A[q + 3] - A[p + 3]) * f;
    o[0] = A[p] + (A[q] - A[p]) * f + ex * v;
    o[1] = A[p + 1] + (A[q + 1] - A[p + 1]) * f + ez * v;
    o[2] = (A[q] - A[p]) / st;
    o[3] = (A[q + 1] - A[p + 1]) / st;
    o[4] = ex;
    o[5] = ez;
    return o;
  };
  const F = frameOf(s);
  const from = (x, z) => {
    let [u, v] = F.from(x, z);
    for (let k = 0; k < 3; k++) {
      at(u, v);
      const dx = x - o[0],
        dz = z - o[1],
        det = o[2] * o[5] - o[3] * o[4];
      u += (dx * o[5] - dz * o[4]) / det;
      v += (o[2] * dz - o[3] * dx) / det;
    }
    return [u, v];
  };
  return {
    at,
    from,
    to: (u, v) => {
      at(u, v);
      return [o[0], o[1]];
    },
    flip: F.det < 0,
  };
}

export function oldChannels(C, s) {
  const d = C.mesh.d,
    G = 0.01,
    map = new Map(),
    su = s.seed * 10,
    sv = s.seed * 7;
  const key = (i, j) => i * 4096 + j;
  for (let i = s.v0; i < s.v1; i++) {
    const u = d[i * 20 + 6] - su,
      v = d[i * 20 + 7] - sv,
      k = key(Math.floor(u / G), Math.floor(v / G));
    let c = map.get(k);
    if (!c) map.set(k, (c = [0, 0, 0, 0]));
    c[0] += d[i * 20 + 17];
    c[1] += d[i * 20 + 18];
    c[2] += d[i * 20 + 11];
    c[3]++;
  }
  const u0 = -0.2,
    v0 = -0.2,
    nu = Math.ceil((s.L + 0.4) / G),
    nv = Math.ceil((s.W + 0.4) / G),
    T = new Float32Array(nu * nv * 3),
    ok = new Uint8Array(nu * nv);
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const c = map.get(key(Math.floor((u0 + i * G) / G + 0.5), Math.floor((v0 + j * G) / G + 0.5)));
      if (c) {
        const k = j * nu + i;
        T[k * 3] = c[0] / c[3];
        T[k * 3 + 1] = c[1] / c[3];
        T[k * 3 + 2] = c[2] / c[3];
        ok[k] = 1;
      }
    }
  for (let pass = 0; pass < 40; pass++) {
    let left = 0;
    const nx = ok.slice();
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const k = j * nu + i;
        if (ok[k]) continue;
        let a = 0,
          b = 0,
          c = 0,
          m = 0;
        for (const [di, dj] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const I = i + di,
            J = j + dj;
          if (I < 0 || J < 0 || I >= nu || J >= nv) continue;
          const q = J * nu + I;
          if (ok[q]) {
            a += T[q * 3];
            b += T[q * 3 + 1];
            c += T[q * 3 + 2];
            m++;
          }
        }
        if (m) {
          T[k * 3] = a / m;
          T[k * 3 + 1] = b / m;
          T[k * 3 + 2] = c / m;
          nx[k] = 1;
        } else left++;
      }
    ok.set(nx);
    if (!left) break;
  }
  const o = [0, 0, 1];
  return (u, v) => {
    const x = Math.min(nu - 1.001, Math.max(0, (u - u0) / G - 0.5)),
      y = Math.min(nv - 1.001, Math.max(0, (v - v0) / G - 0.5)),
      i = x | 0,
      j = y | 0,
      a = x - i,
      b = y - j,
      k = (j * nu + i) * 3,
      k2 = k + nu * 3;
    for (let c = 0; c < 3; c++)
      o[c] = (T[k + c] * (1 - a) + T[k + 3 + c] * a) * (1 - b) + (T[k2 + c] * (1 - a) + T[k2 + 3 + c] * a) * b;
    return o;
  };
}
