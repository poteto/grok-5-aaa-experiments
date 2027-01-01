import { add, sub, scale, dot, cross, len, norm, catmull, clamp } from '../../engine/math.js';

export const smin = (a, b, k) => {
  if (k <= 0) return a < b ? a : b;
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return (a < b ? a : b) - h * h * k * 0.25;
};
export const smax = (a, b, k) => -smin(-a, -b, k);
export const FAR = 1;

export function bounded(f, lo, hi, pad = 0.06) {
  const [x0, y0, z0] = lo,
    [x1, y1, z1] = hi;
  const g = (x, y, z) => {
    const dx = Math.max(x0 - x, x - x1, 0),
      dy = Math.max(y0 - y, y - y1, 0),
      dz = Math.max(z0 - z, z - z1, 0);
    const o = Math.max(dx, dy, dz);
    return o > pad ? o : f(x, y, z);
  };
  g.lo = lo;
  g.hi = hi;
  return g;
}

export const mirrored = (f) => {
  const g = (x, y, z) => f(x, y, z < 0 ? -z : z);
  if (f.lo) {
    g.lo = [f.lo[0], f.lo[1], -f.hi[2]];
    g.hi = f.hi;
  }
  return g;
};

export function combine(list, pad = 0.06) {
  const L = list.map((e) =>
    typeof e === 'function' ? [e, 0, 0] : [e[0], e[1] || 0, e[2] === 'sub' ? 1 : e[2] === 'cut' ? 2 : 0],
  );
  const g = (x, y, z) => {
    let d = L[0][0](x, y, z);
    for (let i = 1; i < L.length; i++) {
      const e = L[i],
        v = e[0](x, y, z);
      d = e[2] === 0 ? smin(d, v, e[1]) : e[2] === 1 ? smax(d, -v, e[1]) : smax(d, v, e[1]);
    }
    return d;
  };
  const adds = L.filter((e) => e[2] === 0);
  if (adds.every((e) => e[0].lo)) {
    const lo = [0, 1, 2].map((k) => Math.min(...adds.map((e) => e[0].lo[k]))),
      hi = [0, 1, 2].map((k) => Math.max(...adds.map((e) => e[0].hi[k])));
    return bounded(g, lo, hi, pad);
  }
  return g;
}

export function sphere(c, r) {
  const [cx, cy, cz] = c;
  return bounded(
    (x, y, z) => Math.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) - r,
    c.map((v) => v - r),
    c.map((v) => v + r),
  );
}

export function ellipsoid(c, r, axes) {
  const [A, B, C] = axes || [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const [cx, cy, cz] = c,
    [rx, ry, rz] = r;
  const m = Math.max(...r);
  return bounded(
    (x, y, z) => {
      x -= cx;
      y -= cy;
      z -= cz;
      const u = (x * A[0] + y * A[1] + z * A[2]) / rx,
        v = (x * B[0] + y * B[1] + z * B[2]) / ry,
        w = (x * C[0] + y * C[1] + z * C[2]) / rz;
      const k0 = Math.sqrt(u * u + v * v + w * w),
        k1 = Math.sqrt((u / rx) ** 2 + (v / ry) ** 2 + (w / rz) ** 2);
      return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
    },
    c.map((v) => v - m),
    c.map((v) => v + m),
  );
}

export function capsule(a, b, ra, rb = ra) {
  const d = sub(b, a),
    L2 = dot(d, d) || 1e-12,
    [ax, ay, az] = a,
    [dx, dy, dz] = d,
    m = Math.max(ra, rb);
  return bounded(
    (x, y, z) => {
      x -= ax;
      y -= ay;
      z -= az;
      let t = (x * dx + y * dy + z * dz) / L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - dx * t,
        ey = y - dy * t,
        ez = z - dz * t;
      return Math.sqrt(ex * ex + ey * ey + ez * ez) - (ra + (rb - ra) * t);
    },
    a.map((v, k) => Math.min(v, b[k]) - m),
    a.map((v, k) => Math.max(v, b[k]) + m),
  );
}

export function sweep(st, { side = [0, 0, 1], samples = 48, cap0, cap1 } = {}) {
  const rows = st.map((q) => {
    const f = q.f ?? q.r,
      b = q.b ?? f,
      o = q.o ?? q.r ?? f,
      i = q.i ?? o;
    return [...q.p, f, b, o, i, q.n ?? 2];
  });
  const N = samples,
    P = [],
    T = [],
    F = [],
    S = [];
  for (let k = 0; k <= N; k++) P.push(catmull(rows, k / N));
  for (let k = 0; k <= N; k++) {
    const a = P[Math.max(0, k - 1)],
      b = P[Math.min(N, k + 1)];
    const t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const s = norm(sub(side, scale(t, dot(side, t))));
    T.push(t);
    S.push(s);
    F.push(cross(s, t));
  }
  const rmax = Math.max(...P.map((q) => Math.max(q[3], q[4], q[5], q[6])));
  const c0 = cap0 ?? Math.min(P[0][3], P[0][4], P[0][5], P[0][6]),
    c1 = cap1 ?? Math.min(P[N][3], P[N][4], P[N][5], P[N][6]);
  const A = new Float64Array((N + 1) * 17);
  for (let k = 0; k <= N; k++) A.set([...P[k], ...T[k], ...F[k], ...S[k]], k * 17);
  const lo = [0, 1, 2].map((k) => Math.min(...P.map((q) => q[k])) - rmax),
    hi = [0, 1, 2].map((k) => Math.max(...P.map((q) => q[k])) + rmax);
  const G = 0.012,
    glo = lo.map((v) => v - 0.07),
    gn = lo.map((v, k) => Math.ceil((hi[k] + 0.07 - glo[k]) / G) + 1);
  const idx = new Uint8Array(gn[0] * gn[1] * gn[2]);
  const nearest = (x, y, z, a = 0, b = N) => {
    let best = a,
      bd = 1e9;
    for (let k = a; k <= b; k++) {
      const o = k * 17,
        d = (A[o] - x) ** 2 + (A[o + 1] - y) ** 2 + (A[o + 2] - z) ** 2;
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    return best;
  };
  for (let i = 0; i < gn[0]; i++)
    for (let j = 0; j < gn[1]; j++)
      for (let k = 0; k < gn[2]; k++)
        idx[(i * gn[1] + j) * gn[2] + k] = nearest(glo[0] + i * G, glo[1] + j * G, glo[2] + k * G);
  let total = 0;
  for (let k = 0; k < N; k++) total += Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1], P[k + 1][2] - P[k][2]);
  const win = Math.min(N, Math.ceil(0.02 / (total / N)) + 1);
  let K = 0,
    U = 0;
  const find = (x, y, z) => {
    const i = clamp(Math.round((x - glo[0]) / G), 0, gn[0] - 1),
      j = clamp(Math.round((y - glo[1]) / G), 0, gn[1] - 1),
      k = clamp(Math.round((z - glo[2]) / G), 0, gn[2] - 1);
    const g = idx[(i * gn[1] + j) * gn[2] + k];
    let m = nearest(x, y, z, Math.max(0, g - win), Math.min(N, g + win));
    if (m === N) m = N - 1;
    let o = m * 17,
      dx = A[o + 17] - A[o],
      dy = A[o + 18] - A[o + 1],
      dz = A[o + 19] - A[o + 2];
    let u = ((x - A[o]) * dx + (y - A[o + 1]) * dy + (z - A[o + 2]) * dz) / (dx * dx + dy * dy + dz * dz);
    if (u < 0 && m > 0) {
      m--;
      o -= 17;
      dx = A[o + 17] - A[o];
      dy = A[o + 18] - A[o + 1];
      dz = A[o + 19] - A[o + 2];
      u = ((x - A[o]) * dx + (y - A[o + 1]) * dy + (z - A[o + 2]) * dz) / (dx * dx + dy * dy + dz * dz);
    }
    K = m;
    U = u;
  };
  const L = (o, c, u) => A[o + c] + (A[o + 17 + c] - A[o + c]) * u;
  const f = (x, y, z) => {
    find(x, y, z);
    const o = K * 17,
      u = U < 0 ? 0 : U > 1 ? 1 : U;
    const ex = x - L(o, 0, u),
      ey = y - L(o, 1, u),
      ez = z - L(o, 2, u);
    let fu = ex * L(o, 11, u) + ey * L(o, 12, u) + ez * L(o, 13, u);
    let sw = ex * L(o, 14, u) + ey * L(o, 15, u) + ez * L(o, 16, u);
    const rf = Math.max(1e-4, L(o, fu > 0 ? 3 : 4, u)),
      rs = Math.max(1e-4, L(o, sw > 0 ? 5 : 6, u));
    let along = 0,
      rc = 1;
    if (U < 0 || U > 1) {
      along = ex * L(o, 8, u) + ey * L(o, 9, u) + ez * L(o, 10, u);
      rc = Math.max(1e-4, U < 0 ? c0 : c1);
    }
    const n = L(o, 7, u);
    const a = Math.abs(fu) / rf,
      b = Math.abs(sw) / rs,
      c = Math.abs(along) / rc;
    let k0;
    if (n > 1.97 && n < 2.03) k0 = Math.sqrt(a * a + b * b + c * c);
    else {
      const q = Math.pow(Math.pow(a, n) + Math.pow(b, n), 1 / n);
      k0 = Math.sqrt(q * q + c * c);
    }
    const rr = Math.sqrt(fu * fu + sw * sw + along * along);
    return k0 < 1e-6 ? -Math.min(rf, rs) : rr - rr / k0;
  };
  const g = bounded(f, lo, hi);
  g.locate = (x, y, z) => {
    find(x, y, z);
    const o = K * 17,
      u = clamp(U, 0, 1);
    const ex = x - L(o, 0, u),
      ey = y - L(o, 1, u),
      ez = z - L(o, 2, u);
    const fu = ex * L(o, 11, u) + ey * L(o, 12, u) + ez * L(o, 13, u),
      sw = ex * L(o, 14, u) + ey * L(o, 15, u) + ez * L(o, 16, u);
    return {
      s: (K + u) / N,
      u: fu / L(o, fu > 0 ? 3 : 4, u),
      w: sw / L(o, sw > 0 ? 5 : 6, u),
      c: [L(o, 0, u), L(o, 1, u), L(o, 2, u)],
      t: [L(o, 8, u), L(o, 9, u), L(o, 10, u)],
    };
  };
  return g;
}

export function inHead(skel, f, lo, hi) {
  const [ax, ay] = skel.atlas,
    X = skel.headDir(1, 0),
    c = X[0],
    s = X[1];
  const g = (x, y, z) => {
    const dx = x - ax,
      dy = y - ay;
    return f(dx * c + dy * s, -dx * s + dy * c, z);
  };
  if (!lo) return g;
  const pts = [];
  for (const u of [lo[0], hi[0]])
    for (const v of [lo[1], hi[1]]) for (const w of [lo[2], hi[2]]) pts.push(skel.headPoint(u, v, w));
  return bounded(
    g,
    [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k]))),
    [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k]))),
  );
}

function axis(lo, hi, spacing) {
  const a = [lo];
  while (a[a.length - 1] < hi) {
    const v = a[a.length - 1];
    a.push(v + spacing(v));
  }
  return Float64Array.from(a);
}

export function meshField(f, lo, hi, spacing, { relax = 3 } = {}) {
  const X = axis(lo[0], hi[0], spacing[0]),
    Y = axis(lo[1], hi[1], spacing[1]),
    Z = axis(lo[2], hi[2], spacing[2]);
  const nx = X.length,
    ny = Y.length,
    nz = Z.length,
    sy = nz,
    sx = ny * nz;
  const V = new Float32Array(nx * ny * nz).fill(NaN);
  const B = 4;
  for (let i0 = 0; i0 < nx - 1; i0 += B)
    for (let j0 = 0; j0 < ny - 1; j0 += B)
      for (let k0 = 0; k0 < nz - 1; k0 += B) {
        const i1 = Math.min(nx - 1, i0 + B),
          j1 = Math.min(ny - 1, j0 + B),
          k1 = Math.min(nz - 1, k0 + B);
        const rad = 0.5 * Math.hypot(X[i1] - X[i0], Y[j1] - Y[j0], Z[k1] - Z[k0]);
        const d = f(0.5 * (X[i0] + X[i1]), 0.5 * (Y[j0] + Y[j1]), 0.5 * (Z[k0] + Z[k1]));
        const far = Math.abs(d) > rad * 1.6 + 0.004;
        for (let i = i0; i <= i1; i++)
          for (let j = j0; j <= j1; j++)
            for (let k = k0; k <= k1; k++) {
              const o = i * sx + j * sy + k;
              if (far) {
                if (V[o] !== V[o]) V[o] = d > 0 ? 1e3 : -1e3;
              } else if (V[o] !== V[o] || Math.abs(V[o]) >= 1e3) V[o] = f(X[i], Y[j], Z[k]);
            }
      }
  const cell = new Int32Array(nx * ny * nz).fill(-1),
    pos = [],
    tri = [];
  const off = [0, sx, sy, sx + sy, 1, sx + 1, sy + 1, sx + sy + 1];
  const E = [
    [0, 1],
    [2, 3],
    [4, 5],
    [6, 7],
    [0, 2],
    [1, 3],
    [4, 6],
    [5, 7],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  for (let i = 0; i < nx - 1; i++)
    for (let j = 0; j < ny - 1; j++)
      for (let k = 0; k < nz - 1; k++) {
        const o = i * sx + j * sy + k;
        let m = 0;
        for (let c = 0; c < 8; c++) if (V[o + off[c]] < 0) m |= 1 << c;
        if (m === 0 || m === 255) continue;
        let px = 0,
          py = 0,
          pz = 0,
          n = 0;
        for (const [a, b] of E) {
          const va = V[o + off[a]],
            vb = V[o + off[b]];
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          px += (a & 1) + ((b & 1) - (a & 1)) * t;
          py += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          pz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          n++;
        }
        cell[o] = pos.length / 3;
        pos.push(
          X[i] + ((X[i + 1] - X[i]) * px) / n,
          Y[j] + ((Y[j + 1] - Y[j]) * py) / n,
          Z[k] + ((Z[k + 1] - Z[k]) * pz) / n,
        );
        const quad = (a, b, c, d, flip) => {
          if (a < 0 || b < 0 || c < 0 || d < 0) return;
          if (flip) tri.push(a, c, b, a, d, c);
          else tri.push(a, b, c, a, c, d);
        };
        const s0 = V[o] < 0;
        if (j > 0 && k > 0 && s0 !== V[o + sx] < 0) quad(cell[o], cell[o - sy], cell[o - sy - 1], cell[o - 1], !s0);
        if (i > 0 && k > 0 && s0 !== V[o + sy] < 0) quad(cell[o], cell[o - 1], cell[o - 1 - sx], cell[o - sx], !s0);
        if (i > 0 && j > 0 && s0 !== V[o + 1] < 0) quad(cell[o], cell[o - sx], cell[o - sx - sy], cell[o - sy], !s0);
      }
  const P = Float32Array.from(pos),
    I = Uint32Array.from(tri),
    nv = P.length / 3;
  const nb = neighbors(nv, I);
  const N = new Float32Array(nv * 3);
  const grad = (x, y, z, out, o) => {
    const e = 0.0012;
    const gx = f(x + e, y, z) - f(x - e, y, z),
      gy = f(x, y + e, z) - f(x, y - e, z),
      gz = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    out[o] = gx / l;
    out[o + 1] = gy / l;
    out[o + 2] = gz / l;
  };
  for (let it = 0; it <= relax; it++) {
    if (it > 0) {
      const Q = P.slice();
      for (let v = 0; v < nv; v++) {
        const a = nb.start[v],
          b = nb.start[v + 1];
        if (b === a) continue;
        for (let c = 0; c < 3; c++) {
          let s = 0;
          for (let q = a; q < b; q++) s += Q[nb.list[q] * 3 + c];
          P[v * 3 + c] = Q[v * 3 + c] * 0.4 + (0.6 * s) / (b - a);
        }
      }
    }
    for (let v = 0; v < nv; v++) {
      const o = v * 3;
      grad(P[o], P[o + 1], P[o + 2], N, o);
      if (it < relax) {
        const d = clamp(f(P[o], P[o + 1], P[o + 2]), -0.004, 0.004);
        for (let c = 0; c < 3; c++) P[o + c] -= N[o + c] * d;
      }
    }
  }
  return { pos: P, nrm: N, idx: I, count: nv };
}

export function neighbors(nv, I) {
  const cnt = new Int32Array(nv + 1);
  for (let t = 0; t < I.length; t++) cnt[I[t] + 1] += 2;
  for (let v = 0; v < nv; v++) cnt[v + 1] += cnt[v];
  const fill = cnt.slice(0, nv),
    raw = new Int32Array(cnt[nv]);
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = I[t + k];
      raw[fill[a]++] = I[t + ((k + 1) % 3)];
      raw[fill[a]++] = I[t + ((k + 2) % 3)];
    }
  const start = new Int32Array(nv + 1),
    list = [];
  for (let v = 0; v < nv; v++) {
    const s = Array.from(raw.subarray(cnt[v], cnt[v + 1])).sort((a, b) => a - b);
    for (let q = 0; q < s.length; q++) if (q === 0 || s[q] !== s[q - 1]) list.push(s[q]);
    start[v + 1] = list.length;
  }
  return { start, list: Int32Array.from(list) };
}

export function computeNormals(P, I) {
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const o of [a, b, c]) {
      N[o] += n[0];
      N[o + 1] += n[1];
      N[o + 2] += n[2];
    }
  }
  for (let o = 0; o < N.length; o += 3) {
    const l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1;
    N[o] /= l;
    N[o + 1] /= l;
    N[o + 2] /= l;
  }
  return N;
}

export function gridMesh(nu, nv, fn, { wrapV = false, flip = false } = {}) {
  const cols = wrapV ? nv : nv + 1,
    pos = [],
    idx = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j < cols; j++) pos.push(...fn(i / nu, j / nv));
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const a = i * cols + j,
        b = (i + 1) * cols + j,
        c = (i + 1) * cols + ((j + 1) % cols),
        d = i * cols + ((j + 1) % cols);
      if (flip) idx.push(a, c, b, a, d, c);
      else idx.push(a, b, c, a, c, d);
    }
  const P = Float32Array.from(pos),
    I = Uint32Array.from(idx);
  return { pos: P, idx: I, nrm: computeNormals(P, I), count: P.length / 3 };
}
