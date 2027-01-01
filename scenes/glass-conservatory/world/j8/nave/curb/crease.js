export function snapCreases(C, S, I) {
  const { P, FC, nv } = S,
    f = C.sdf,
    e = 0.0002,
    moved = new Uint8Array(nv);
  const q = [0, 0, 0];
  const proj = (x, y, z) => {
    for (let it = 0; it < 4; it++) {
      const d = f(x, y, z);
      if (Math.abs(d) < 2e-5) break;
      const a = f(x + e, y - e, z - e),
        b = f(x - e, y - e, z + e),
        c = f(x - e, y + e, z - e),
        g = f(x + e, y + e, z + e);
      let nx = a - b - c + g,
        ny = -a - b + c + g,
        nz = -a + b - c + g;
      const l = Math.hypot(nx, ny, nz) || 1;
      x -= (nx / l) * d;
      y -= (ny / l) * d;
      z -= (nz / l) * d;
    }
    q[0] = x;
    q[1] = y;
    q[2] = z;
  };
  const faceAt = (x, y, z) => {
    f(x, y, z);
    return C.out.face;
  };
  const faceIn = (x, y, z) => {
    const a = f(x + e, y - e, z - e),
      b = f(x - e, y - e, z + e),
      c = f(x - e, y + e, z - e),
      g = f(x + e, y + e, z + e);
    let nx = a - b - c + g,
      ny = -a - b + c + g,
      nz = -a + b - c + g;
    const l = Math.hypot(nx, ny, nz) || 1;
    return faceAt(x - (nx / l) * e, y - (ny / l) * e, z - (nz / l) * e);
  };
  const seen = new Set();
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      let a = I[t + k],
        b = I[t + ((k + 1) % 3)];
      if (FC[a] === FC[b] || moved[a] || moved[b]) continue;
      const key = a < b ? a * nv + b : b * nv + a;
      if (seen.has(key)) continue;
      seen.add(key);
      const A = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]],
        B = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]];
      const len = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
      if (len > S.cell * 6) continue;
      let lo = 0,
        hi = 1;
      const fa = FC[a];
      for (let it = 0; it < 7; it++) {
        const m = (lo + hi) / 2;
        proj(A[0] + (B[0] - A[0]) * m, A[1] + (B[1] - A[1]) * m, A[2] + (B[2] - A[2]) * m);
        if (faceIn(q[0], q[1], q[2]) === fa) lo = m;
        else hi = m;
      }
      const m = (lo + hi) / 2;
      let X = [A[0] + (B[0] - A[0]) * m, A[1] + (B[1] - A[1]) * m, A[2] + (B[2] - A[2]) * m];
      const nA = nrmAt(C, A, fa),
        nB = nrmAt(C, B, FC[b]);
      const dA = nA[0] * A[0] + nA[1] * A[1] + nA[2] * A[2],
        dB = nB[0] * B[0] + nB[1] * B[1] + nB[2] * B[2];
      const cr = [nA[1] * nB[2] - nA[2] * nB[1], nA[2] * nB[0] - nA[0] * nB[2], nA[0] * nB[1] - nA[1] * nB[0]],
        c2 = cr[0] ** 2 + cr[1] ** 2 + cr[2] ** 2;
      if (c2 < 0.04) continue;
      const u = [nB[1] * cr[2] - nB[2] * cr[1], nB[2] * cr[0] - nB[0] * cr[2], nB[0] * cr[1] - nB[1] * cr[0]],
        v = [cr[1] * nA[2] - cr[2] * nA[1], cr[2] * nA[0] - cr[0] * nA[2], cr[0] * nA[1] - cr[1] * nA[0]];
      const L0 = [0, 1, 2].map((i) => (dA * u[i] + dB * v[i]) / c2),
        s = ((X[0] - L0[0]) * cr[0] + (X[1] - L0[1]) * cr[1] + (X[2] - L0[2]) * cr[2]) / c2;
      X = [0, 1, 2].map((i) => L0[i] + cr[i] * s);
      if (Math.abs(f(X[0], X[1], X[2])) > 0.0015) continue;
      const w = m < 0.5 ? a : b,
        W = w === a ? A : B;
      if (Math.hypot(X[0] - W[0], X[1] - W[1], X[2] - W[2]) > Math.max(len, S.cell * 1.5)) continue;
      P[w * 3] = X[0];
      P[w * 3 + 1] = X[1];
      P[w * 3 + 2] = X[2];
      moved[w] = 1;
    }
  return moved;
}
function nrmAt(C, p, face) {
  if (face) return C.faces[face];
  const f = C.sdf,
    e = 0.0004,
    [x, y, z] = p,
    a = f(x + e, y - e, z - e),
    b = f(x - e, y - e, z + e),
    c = f(x - e, y + e, z - e),
    g = f(x + e, y + e, z + e);
  const nx = a - b - c + g,
    ny = -a - b + c + g,
    nz = -a + b - c + g,
    l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

export function splitFaces(C, S, N0, I) {
  const { P, FC, nv } = S,
    nt = I.length / 3,
    TF = new Uint16Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3],
      b = I[t * 3 + 1],
      c = I[t * 3 + 2];
    if (FC[a] === FC[b] && FC[b] === FC[c]) {
      TF[t] = FC[a];
      continue;
    }
    const x = (P[a * 3] + P[b * 3] + P[c * 3]) / 3,
      y = (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3,
      z = (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3;
    const ux = P[b * 3] - P[a * 3],
      uy = P[b * 3 + 1] - P[a * 3 + 1],
      uz = P[b * 3 + 2] - P[a * 3 + 2],
      vx = P[c * 3] - P[a * 3],
      vy = P[c * 3 + 1] - P[a * 3 + 1],
      vz = P[c * 3 + 2] - P[a * 3 + 2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    let best = 0,
      bs = 0.8;
    for (const v of [a, b, c]) {
      const k = FC[v];
      if (!k) continue;
      const F = C.faces[k],
        cut = F[3],
        j = (k - cut.f0) * 4,
        p = cut.planes;
      const off = Math.abs(p[j] * x + p[j + 1] * y + p[j + 2] * z - p[j + 3]),
        d = nx * F[0] + ny * F[1] + nz * F[2] - off * 150;
      if (d > bs) {
        bs = d;
        best = k;
      }
    }
    if (!best && FC[a] && FC[b] && FC[c]) best = FC[a] === FC[b] || FC[a] === FC[c] ? FC[a] : FC[b];
    TF[t] = best;
  }
  const src = [],
    N = [],
    face = [],
    J = new Uint32Array(I.length),
    map = new Map();
  for (let v = 0; v < nv; v++) {
    src.push(v);
    N.push(N0[v * 3], N0[v * 3 + 1], N0[v * 3 + 2]);
    face.push(0);
  }
  const acc = new Float32Array(nv * 3),
    rim = new Uint8Array(nv);
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3],
      b = I[t * 3 + 1],
      c = I[t * 3 + 2];
    if (TF[t]) {
      rim[a] = rim[b] = rim[c] = 1;
      continue;
    }
    const ux = P[b * 3] - P[a * 3],
      uy = P[b * 3 + 1] - P[a * 3 + 1],
      uz = P[b * 3 + 2] - P[a * 3 + 2],
      vx = P[c * 3] - P[a * 3],
      vy = P[c * 3 + 1] - P[a * 3 + 1],
      vz = P[c * 3 + 2] - P[a * 3 + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (const v of [a, b, c]) {
      acc[v * 3] += x;
      acc[v * 3 + 1] += y;
      acc[v * 3 + 2] += z;
    }
  }
  for (let v = 0; v < nv; v++)
    if (rim[v]) {
      const l = Math.hypot(acc[v * 3], acc[v * 3 + 1], acc[v * 3 + 2]);
      if (l > 0) for (let c = 0; c < 3; c++) N[v * 3 + c] = acc[v * 3 + c] / l;
    }
  for (let t = 0; t < nt; t++) {
    const k = TF[t];
    for (let i = 0; i < 3; i++) {
      const v = I[t * 3 + i];
      if (!k) {
        J[t * 3 + i] = v;
        continue;
      }
      const key = v * 256 + k;
      let o = map.get(key);
      if (o === undefined) {
        o = src.length;
        map.set(key, o);
        src.push(v);
        const F = C.faces[k];
        N.push(F[0], F[1], F[2]);
        face.push(k);
      }
      J[t * 3 + i] = o;
    }
  }
  return { src: Int32Array.from(src), N: Float32Array.from(N), face: Uint16Array.from(face), index: J };
}
