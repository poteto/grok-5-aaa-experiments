import { clamp, mix, ss } from './noise.js';

function axis(len, cell, mult, edge = 0.6, reach = 0.03) {
  const dens = (x) => {
    const e = Math.min(x, len - x);
    return 1 / mix(edge, 1.25, ss(0, reach * 2, e));
  };
  const N = 400,
    acc = [0];
  for (let i = 0; i < N; i++) acc.push(acc[i] + dens(((i + 0.5) / N) * len));
  const n = Math.max(mult, Math.round(((acc[N] / N) * len) / cell / mult) * mult),
    o = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const t = (acc[N] * i) / n;
    while (j < N - 1 && acc[j + 1] < t) j++;
    o.push((len * (j + (t - acc[j]) / (acc[j + 1] - acc[j]))) / N);
  }
  o[n] = len;
  return o;
}

export function shell(C, cell, o = {}) {
  const { L, W, y0 } = C,
    mult = o.mult || 8,
    top = C.tmax;
  const X = axis(L, cell, mult, 0.7),
    Z = axis(W, cell, mult, 0.7, 0.02);
  const Hs = top - y0,
    ny = Math.max(mult, Math.round(Hs / (cell * 0.9) / mult) * mult);
  const foot = o.foot ?? -0.004,
    Y = [];
  for (let j = 0; j <= ny; j++) {
    const t = j / ny;
    Y.push(t);
  }
  const nx = X.length,
    nz = Z.length;
  const ring = [];
  for (let i = 0; i < nx - 1; i++) ring.push([i, 0]);
  for (let j = 0; j < nz - 1; j++) ring.push([nx - 1, j]);
  for (let i = nx - 1; i > 0; i--) ring.push([i, nz - 1]);
  for (let j = nz - 1; j > 0; j--) ring.push([0, j]);
  const nr = ring.length,
    nv = nx * nz + nr * ny;
  const P = new Float32Array(nv * 3),
    D = new Float32Array(nv * 3),
    O = new Float32Array(nv * 3),
    FR = new Float32Array(nv),
    KD = new Uint8Array(nv),
    FC = new Uint16Array(nv),
    UV = new Float32Array(nv * 2);
  const inset = Math.min(o.inset ?? 0.03, W * 0.4, L * 0.4),
    out = 0.02;
  const yAt = (x, z, t) => {
    const tp = C.top0(x, z),
      vis = tp - foot;
    return t < 0.8 ? tp - vis * Math.pow(t / 0.8, 1.15) : mix(foot, y0, (t - 0.8) / 0.2);
  };
  const deep = o.deep || (() => inset),
    deepX = [o.deep0 ?? inset, o.deep1 ?? inset];
  let last = 9;
  const cast = (k, x, y, z) => {
    const tp = C.top0(x, z),
      ins = Math.min(deep(x), W * 0.48),
      cy = Math.max(y0 + 0.005, tp - Math.max(ins, o.deepY ? o.deepY(x) : 0));
    const qx = clamp(x, Math.min(deepX[0], L * 0.45), L - Math.min(deepX[1], L * 0.45)),
      qz = clamp(z, ins, W - ins),
      qy = Math.min(y, cy);
    let dx = x - qx,
      dy = y - qy,
      dz = z - qz;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    let s = l + out;
    const smin = -0.01;
    let px,
      py,
      pz,
      d,
      prev = s;
    if (last < 1) {
      const s0 = l + last + 0.006;
      if (s0 < s && C.sdf(qx + dx * s0, qy + dy * s0, qz + dz * s0) > 0.003) s = prev = s0;
    }
    for (let it = 0; it < 80; it++) {
      px = qx + dx * s;
      py = qy + dy * s;
      pz = qz + dz * s;
      d = C.sdf(px, py, pz);
      if (d < 0.0001) break;
      prev = s;
      s -= Math.max(d * 0.9, 0.0006);
      if (s < smin) {
        s = smin;
        break;
      }
    }
    if (d < 0) {
      let a = s,
        b = prev;
      for (let it = 0; it < 6; it++) {
        const m = (a + b) / 2;
        if (C.sdf(qx + dx * m, qy + dy * m, qz + dz * m) < 0) a = m;
        else b = m;
      }
      s = (a + b) / 2;
    }
    last = s - l;
    px = qx + dx * s;
    py = qy + dy * s;
    pz = qz + dz * s;
    C.sdf(px - dx * 0.0002, py - dy * 0.0002, pz - dz * 0.0002);
    FR[k] = C.out.fresh;
    KD[k] = C.out.kind;
    FC[k] = C.out.face || 0;
    P[k * 3] = px;
    P[k * 3 + 1] = py;
    P[k * 3 + 2] = pz;
    D[k * 3] = dx;
    D[k * 3 + 1] = dy;
    D[k * 3 + 2] = dz;
    O[k * 3] = x;
    O[k * 3 + 1] = y;
    O[k * 3 + 2] = z;
  };
  for (let j = 0; j < nz; j++)
    for (let i = 0, _ = (last = 9); i < nx; i++) {
      const k = j * nx + i;
      cast(k, X[i], C.top0(X[i], Z[j]), Z[j]);
      UV[k * 2] = X[i];
      UV[k * 2 + 1] = Z[j];
    }
  for (let r = 1; r <= ny; r++)
    for (let q = 0, _ = (last = 9); q < nr; q++) {
      const [i, j] = ring[q],
        k = nx * nz + (r - 1) * nr + q,
        x = X[i],
        z = Z[j],
        y = yAt(x, z, Y[r]);
      cast(k, x, y, z);
      const dn = C.top0(x, z) - y;
      UV[k * 2] = x + (i === 0 ? -dn : i === nx - 1 ? dn : 0);
      UV[k * 2 + 1] = z + (j === 0 ? -dn : j === nz - 1 ? dn : 0);
    }
  const vid = (q, r) => (r === 0 ? ring[q % nr][1] * nx + ring[q % nr][0] : nx * nz + (r - 1) * nr + (q % nr));
  const indices = (st = 1) => {
    const I = [];
    const quad = (a, b, c, d) => {
      const e = (u, v) =>
        (P[u * 3] - P[v * 3]) ** 2 + (P[u * 3 + 1] - P[v * 3 + 1]) ** 2 + (P[u * 3 + 2] - P[v * 3 + 2]) ** 2;
      if (e(a, c) <= e(b, d)) I.push(a, b, c, a, c, d);
      else I.push(a, b, d, b, c, d);
    };
    for (let j = 0; j < nz - 1; j += st)
      for (let i = 0; i < nx - 1; i += st) quad(j * nx + i, (j + st) * nx + i, (j + st) * nx + i + st, j * nx + i + st);
    for (let r = 0; r < ny; r += st)
      for (let q = 0; q < nr; q += st) quad(vid(q, r), vid(q + st, r), vid(q + st, r + st), vid(q, r + st));
    return Uint32Array.from(I);
  };
  return { P, D, O, FR, KD, FC, UV, nv, nx, nz, ny, nr, ring, vid, X, Z, indices, cell };
}

export function normals(P, I, nv = P.length / 3) {
  const N = new Float32Array(nv * 3);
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
  for (let i = 0; i < nv * 3; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return N;
}

export function fieldNormals(C, S, e = 0.0005) {
  const { P, D, nv } = S,
    N = new Float32Array(nv * 3),
    f = C.sdf;
  for (let i = 0; i < nv * 3; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    const a = f(x + e, y - e, z - e),
      b = f(x - e, y - e, z + e),
      c = f(x - e, y + e, z - e),
      d = f(x + e, y + e, z + e);
    let nx = a - b - c + d,
      ny = -a - b + c + d,
      nz = -a + b - c + d;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) {
      N[i] = D[i];
      N[i + 1] = D[i + 1];
      N[i + 2] = D[i + 2];
    } else {
      N[i] = nx / l;
      N[i + 1] = ny / l;
      N[i + 2] = nz / l;
    }
  }
  return N;
}

export function coreFor(C, base = 0.016) {
  const { L, W } = C,
    n = Math.ceil(L / 0.01) + 1,
    D = new Float32Array(n).fill(base),
    Y = new Float32Array(n).fill(base);
  let d0 = base,
    d1 = base;
  const cutDepth = (f, max, st) => {
    let t = 0,
      hit = false;
    while (t < max && f(t) > 0) {
      if (C.out.kind) hit = true;
      t += st;
    }
    return hit ? t : 0;
  };
  for (let i = 0; i < n; i++) {
    const x = clamp(i * 0.01, 0.004, L - 0.004),
      tp = C.top0(x, W / 2);
    for (const side of [0, 1])
      for (const f of [0.008, 0.016, 0.026]) {
        const z = cutDepth((t) => C.sdf(x, tp - f, side ? W - t : t), W / 2, 0.003);
        if (z > 0.01) D[i] = Math.max(D[i], z + 0.012);
      }
    for (const z of [0.015, 0.025, 0.035, W - 0.015, W - 0.03]) {
      const y = cutDepth((t) => C.sdf(x, tp - t, z), 0.05, 0.003);
      if (y > 0.008) Y[i] = Math.max(Y[i], y + 0.012);
    }
  }
  for (const z of [0.015, 0.025, 0.04, W / 2])
    for (const f of [0.01, 0.02]) {
      const tp = C.top0(L / 2, z);
      d0 = Math.max(d0, cutDepth((t) => C.sdf(t, tp - f, z), L / 4, 0.004) + 0.015);
      d1 = Math.max(d1, cutDepth((t) => C.sdf(L - t, tp - f, z), L / 4, 0.004) + 0.015);
    }
  const spread = (A) => {
    const B = A.slice();
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) B[i] = Math.max(B[i], A[j] - Math.max(0, Math.abs(i - j) - 2) * 0.006);
    return (x) => {
      const f = clamp(x / 0.01, 0, n - 1.001),
        i = f | 0;
      return mix(B[i], B[i + 1], f - i);
    };
  };
  return { inset: base, deep: spread(D), deepY: spread(Y), deep0: d0, deep1: d1 };
}
