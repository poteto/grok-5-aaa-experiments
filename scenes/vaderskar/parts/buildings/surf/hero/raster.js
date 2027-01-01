import { VF } from '../../core/geo.js';

export function pieces(g, pid, P, accept) {
  const V = g.v,
    I = g.i,
    nv = g.nv,
    ni = g.ni,
    par = new Int32Array(nv).fill(-1);
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  const tris = [];
  let lo = nv,
    hi = -1;
  for (let t = 0; t < ni; t += 3) {
    const a = I[t],
      q = a * VF;
    if (V[q + 18] !== pid || !accept(V[q + 11], V[q + 20], q)) continue;
    const b = I[t + 1],
      c = I[t + 2];
    if (par[a] < 0) par[a] = a;
    if (par[b] < 0) par[b] = b;
    if (par[c] < 0) par[c] = c;
    const ra = find(a);
    par[find(b)] = ra;
    par[find(c)] = ra;
    tris.push(t);
    lo = Math.min(lo, a, b, c);
    hi = Math.max(hi, a, b, c);
  }
  const map = new Map(),
    list = [],
    of = new Int32Array(nv).fill(-1),
    Q = new Float32Array(nv * 3);
  const { o, U, V: W, N } = P;
  for (let k = lo; k <= hi; k++) {
    if (par[k] < 0) continue;
    const r = find(k);
    let id = map.get(r);
    if (id === undefined) {
      id = list.length;
      map.set(r, id);
      const q = k * VF;
      list.push({
        id,
        vs: [],
        x0: 1e9,
        x1: -1e9,
        y0: 1e9,
        y1: -1e9,
        z0: 1e9,
        z1: -1e9,
        seed: V[q + 13],
        aux: V[q + 21],
        mat: V[q + 11],
        mode: V[q + 20],
        u: 0,
        v: 0,
      });
    }
    const p = list[id],
      q = k * VF,
      dx = V[q] - o[0],
      dy = V[q + 1] - o[1],
      dz = V[q + 2] - o[2];
    const x = dx * U[0] + dy * U[1] + dz * U[2],
      y = dx * W[0] + dy * W[1] + dz * W[2],
      z = dx * N[0] + dy * N[1] + dz * N[2];
    Q[k * 3] = x;
    Q[k * 3 + 1] = y;
    Q[k * 3 + 2] = z;
    of[k] = id;
    p.vs.push(k);
    if (x < p.x0) p.x0 = x;
    if (x > p.x1) p.x1 = x;
    if (y < p.y0) p.y0 = y;
    if (y > p.y1) p.y1 = y;
    if (z < p.z0) p.z0 = z;
    if (z > p.z1) p.z1 = z;
    p.u += V[q + 9];
    p.v += V[q + 10];
  }
  for (const p of list) {
    p.u /= p.vs.length;
    p.v /= p.vs.length;
    p.cx = (p.x0 + p.x1) / 2;
    p.cy = (p.y0 + p.y1) / 2;
    p.w = p.x1 - p.x0;
    p.h = p.y1 - p.y0;
  }
  return { list, of, Q, tris };
}

export function move(g, P, S, p, f, tu = 0, tv = 0) {
  const V = g.v,
    { o, U, V: W, N } = P,
    out = [0, 0, 0];
  for (const k of p.vs) {
    out[0] = S.Q[k * 3];
    out[1] = S.Q[k * 3 + 1];
    out[2] = S.Q[k * 3 + 2];
    f(out);
    S.Q[k * 3] = out[0];
    S.Q[k * 3 + 1] = out[1];
    S.Q[k * 3 + 2] = out[2];
    const q = k * VF;
    for (let a = 0; a < 3; a++) V[q + a] = o[a] + U[a] * out[0] + W[a] * out[1] + N[a] * out[2];
    if (tu || tv) {
      let nx = V[q + 3] + U[0] * tu + W[0] * tv,
        ny = V[q + 4] + U[1] * tu + W[1] * tv,
        nz = V[q + 5] + U[2] * tu + W[2] * tv;
      const l = Math.hypot(nx, ny, nz) || 1;
      V[q + 3] = nx / l;
      V[q + 4] = ny / l;
      V[q + 5] = nz / l;
    }
  }
}

export function raster(g, S, M) {
  const { w, h, x0, y0, ppm } = M,
    n = w * h;
  const Z = new Float32Array(n).fill(-1),
    ID = new Int32Array(n).fill(-1),
    Q = S.Q,
    I = g.i;
  for (const t of S.tris) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      id = S.of[I[t]];
    if (S.list[id].skip) continue;
    const ax = (Q[a] - x0) * ppm - 0.5,
      ay = (Q[a + 1] - y0) * ppm - 0.5,
      bx = (Q[b] - x0) * ppm - 0.5,
      by = (Q[b + 1] - y0) * ppm - 0.5,
      cx = (Q[c] - x0) * ppm - 0.5,
      cy = (Q[c + 1] - y0) * ppm - 0.5;
    const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(d) < 1e-6) continue;
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
      i1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx)));
    const j0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
      j1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)));
    if (i0 > i1 || j0 > j1) continue;
    const inv = 1 / d,
      ex = cx - ax,
      ey = cy - ay,
      fx = bx - ax,
      fy = by - ay,
      az = Q[a + 2],
      ez = Q[b + 2] - az,
      fz = Q[c + 2] - az;
    for (let j = j0; j <= j1; j++) {
      const pu = (j - ay) * ex,
        pv = fx * (j - ay),
        row = j * w;
      for (let i = i0; i <= i1; i++) {
        const u = ((i - ax) * ey - pu) * inv;
        if (u < -1e-4) continue;
        const v = (pv - fy * (i - ax)) * inv;
        if (v < -1e-4 || u + v > 1.0001) continue;
        const z = az + ez * u + fz * v,
          k = row + i;
        if (z > Z[k]) {
          Z[k] = z;
          ID[k] = id;
        }
      }
    }
  }
  M.Z = Z;
  M.ID = ID;
  return M;
}

export function blur(A, w, h, r) {
  r = Math.max(1, Math.round(r));
  const T = new Float32Array(A.length),
    O = new Float32Array(A.length),
    k = 1 / (2 * r + 1);
  for (let j = 0; j < h; j++) {
    let s = 0;
    const o = j * w;
    for (let i = -r; i <= r; i++) s += A[o + Math.min(w - 1, Math.max(0, i))];
    for (let i = 0; i < w; i++) {
      T[o + i] = s * k;
      s += A[o + Math.min(w - 1, i + r + 1)] - A[o + Math.max(0, i - r)];
    }
  }
  const S = new Float64Array(w);
  for (let j = -r; j <= r; j++) {
    const o = Math.min(h - 1, Math.max(0, j)) * w;
    for (let i = 0; i < w; i++) S[i] += T[o + i];
  }
  for (let j = 0; j < h; j++) {
    const o = j * w,
      p = Math.min(h - 1, j + r + 1) * w,
      q = Math.max(0, j - r) * w;
    for (let i = 0; i < w; i++) {
      const s = S[i];
      O[o + i] = s * k;
      S[i] = s + (T[p + i] - T[q + i]);
    }
  }
  return O;
}

export function shadow(Z, w, h, ppm, L, reach = 0.4, soft = 0.004) {
  const O = new Float32Array(w * h).fill(1);
  const l = Math.hypot(L[0], L[1]);
  if (l < 1e-3) return O;
  const dx = L[0] / l,
    dy = L[1] / l,
    rise = Math.max(L[2], 0.06) / l / ppm,
    n = Math.ceil(reach * ppm);
  const N = Math.max(0, n),
    DX = new Float64Array(N + 1),
    DY = new Float64Array(N + 1),
    UP = new Float64Array(N + 1);
  for (let s = 1; s <= N; s++) {
    DX[s] = dx * s;
    DY[s] = dy * s;
    UP[s] = rise * s;
  }
  let top = -Infinity;
  for (let k = 0; k < Z.length; k++) if (Z[k] > top) top = Z[k];
  top += 1e-6;
  const ROW = new Int32Array(N + 1);
  for (let j = 0; j < h; j++) {
    let last = N;
    for (let s = 1; s <= N; s++) {
      const y = Math.round(j + DY[s]);
      if (y < 0 || y >= h) {
        last = s - 1;
        break;
      }
      ROW[s] = y * w;
    }
    for (let i = 0; i < w; i++) {
      const z0 = Z[j * w + i];
      let m = -1;
      for (let s = 1; s <= last; s++) {
        const ray = z0 + UP[s];
        if (top - ray <= (m > 0 ? m : 0)) break;
        const x = Math.round(i + DX[s]);
        if (x < 0 || x >= w) break;
        const e = Z[ROW[s] + x] - ray;
        if (e > m) {
          m = e;
          if (m / soft >= 1) break;
        }
      }
      O[j * w + i] = 1 - Math.min(1, Math.max(0, m / soft));
    }
  }
  return O;
}

export function floored(Z, v) {
  const o = new Float32Array(Z.length);
  for (let k = 0; k < Z.length; k++) o[k] = Z[k] < -0.5 ? v : Z[k];
  return o;
}
