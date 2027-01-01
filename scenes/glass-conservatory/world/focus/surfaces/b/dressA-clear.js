const C = 0.04,
  LEAFY = /^(leaf|leav|foliag|blade|frond|fern|petal|flower|bloom|grass)/i,
  WOODY = /^bark/;

export function clearProps(parts, mine, log = {}) {
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const p of mine) {
    const P = p.geometry.position;
    for (let i = 0; i < P.length; i += 3) {
      x0 = Math.min(x0, P[i]);
      x1 = Math.max(x1, P[i]);
      z0 = Math.min(z0, P[i + 2]);
      z1 = Math.max(z1, P[i + 2]);
    }
  }
  x0 -= 2 * C;
  z0 -= 2 * C;
  const nx = Math.ceil((x1 - x0) / C) + 3,
    nz = Math.ceil((z1 - z0) / C) + 3;
  x1 = x0 + nx * C;
  z1 = z0 + nz * C;
  const lo = new Float32Array(nx * nz).fill(9),
    hi = new Float32Array(nx * nz).fill(-9);
  const cell = (x, z) =>
    x < x0 || z < z0 || x >= x1 || z >= z1 ? -1 : Math.floor((z - z0) / C) * nx + Math.floor((x - x0) / C);
  for (const p of mine) {
    const P = p.geometry.position,
      I = p.geometry.index,
      soil = p.mat === 'soil';
    for (let t = 0; t < I.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = I[t + e] * 3,
          b = I[t + ((e + 1) % 3)] * 3;
        if (soil && P[a + 1] < 0.08) continue;
        const n = Math.min(30, 1 + (((Math.abs(P[b] - P[a]) + Math.abs(P[b + 2] - P[a + 2])) / C) | 0));
        for (let s = 0; s < n; s++) {
          const f = s / n,
            y = P[a + 1] + (P[b + 1] - P[a + 1]) * f,
            k = cell(P[a] + (P[b] - P[a]) * f, P[a + 2] + (P[b + 2] - P[a + 2]) * f);
          if (k >= 0) {
            if (y < lo[k]) lo[k] = y;
            if (y > hi[k]) hi[k] = y;
          }
        }
      }
  }
  const L = lo.slice(),
    H = hi.slice();
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (hi[k] < -8) continue;
      const a = lo[k] < 0.12 ? -1 : lo[k] - 0.02,
        b = hi[k] + 0.03;
      for (let d = -1; d <= 1; d++)
        for (let e = -1; e <= 1; e++) {
          const q = k + d * nx + e;
          if (a < L[q]) L[q] = a;
          if (b > H[q]) H[q] = b;
        }
    }
  const hit = (x, y, z) => {
    const k = cell(x, z);
    return k >= 0 && y > L[k] && y < H[k];
  };
  const bx = (nx >> 3) + 1,
    bz = (nz >> 3) + 1,
    near = new Uint8Array(bx * bz);
  for (let k = 0; k < nx * nz; k++)
    if (H[k] > -8) {
      const i = (k % nx) >> 3,
        j = (k / nx) >> 3;
      for (let d = -1; d <= 1; d++)
        for (let e = -1; e <= 1; e++)
          if (i + e >= 0 && i + e < bx && j + d >= 0 && j + d < bz) near[(j + d) * bx + i + e] = 1;
    }
  const close = (x, z) => {
    const k = cell(x, z);
    return k >= 0 && near[(((k / nx) | 0) >> 3) * bx + ((k % nx) >> 3)] === 1;
  };
  const reach = (x, z, r) => {
    for (let j = Math.max(0, ((z - r - z0) / (C * 8)) | 0); j < bz && j * C * 8 + z0 <= z + r; j++)
      for (let i = Math.max(0, ((x - r - x0) / (C * 8)) | 0); i < bx && i * C * 8 + x0 <= x + r; i++)
        if (near[j * bx + i]) return true;
    return false;
  };
  const T = new Float64Array(9);
  const triHit = (P, I, t, M, o) => {
    for (let i = 0; i < 3; i++) {
      const a = I[t + i] * 3,
        x = P[a],
        y = P[a + 1],
        z = P[a + 2];
      if (M) {
        T[i * 3] = M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3];
        T[i * 3 + 1] = M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7];
        T[i * 3 + 2] = M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11];
      } else {
        T[i * 3] = x;
        T[i * 3 + 1] = y;
        T[i * 3 + 2] = z;
      }
      if (hit(T[i * 3], T[i * 3 + 1], T[i * 3 + 2])) return true;
    }
    const ux = T[3] - T[0],
      uy = T[4] - T[1],
      uz = T[5] - T[2],
      vx = T[6] - T[0],
      vy = T[7] - T[1],
      vz = T[8] - T[2];
    const n = Math.min(8, ((Math.max(Math.abs(ux) + Math.abs(uz), Math.abs(vx) + Math.abs(vz)) / C) | 0) + 1);
    if (n > 1)
      for (let i = 0; i <= n; i++)
        for (let j = i ? 0 : 1; i + j <= n; j++)
          if (hit(T[0] + (ux * i + vx * j) / n, T[1] + (uy * i + vy * j) / n, T[2] + (uz * i + vz * j) / n))
            return true;
    return false;
  };
  const note = (p, n) => {
    log[p.name] = (log[p.name] || 0) + n;
  };
  return parts.flatMap((p) => {
    const g = p?.geometry,
      litter = p?.meta?.soilA === 1 || p?.meta?.soilA === 3;
    if (
      !g?.position ||
      !g.index ||
      p.far ||
      p.rig ||
      p.skin ||
      p.bind ||
      p.keep ||
      p.dynamic ||
      p.records ||
      p.anchors ||
      g.skin
    )
      return [p];
    const mat = String(p.mat || '');
    if (!litter && !(LEAFY.test(mat) || (WOODY.test(mat) && p.gen === 'understory'))) return [p];
    if (!litter && /^(canopy|arch|wing|prop|struct|ground|blind|fx|phys|anim)/.test(p.gen || '')) return [p];
    const P = g.position,
      I = g.index,
      M = p.instances;
    if (M) {
      let R = 0;
      for (let i = 0; i < P.length; i += 3) R = Math.max(R, P[i] * P[i] + P[i + 1] * P[i + 1] + P[i + 2] * P[i + 2]);
      R = Math.sqrt(R);
      let out = null,
        n = 0;
      for (let o = 0; o < M.length; o += 16) {
        const r = R * Math.hypot(M[o], M[o + 4], M[o + 8]),
          x = M[o + 3],
          z = M[o + 11];
        if (
          r < 1e-4 ||
          r > 1.6 ||
          x + r < x0 ||
          x - r > x1 ||
          z + r < z0 ||
          z - r > z1 ||
          M[o + 7] > 2.2 ||
          !reach(x, z, r)
        )
          continue;
        for (let t = 0; t < I.length; t += 3) {
          const a = I[t] * 3,
            u = P[a],
            v = P[a + 1],
            w = P[a + 2];
          if (!close(M[o] * u + M[o + 1] * v + M[o + 2] * w + x, M[o + 8] * u + M[o + 9] * v + M[o + 10] * w + z))
            continue;
          if (triHit(P, I, t, M, o)) {
            out ||= M.slice();
            for (const j of [0, 1, 2, 4, 5, 6, 8, 9, 10]) out[o + j] = 0;
            n++;
            break;
          }
        }
      }
      if (!n) return [p];
      note(p, n);
      return [{ ...p, instances: out }];
    }
    const seeds = [];
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3;
      if (P[a + 2] > z1 || P[a + 2] < z0 || P[a + 1] > 3.2 || !close(P[a], P[a + 2])) continue;
      if (triHit(P, I, t)) seeds.push(I[t]);
    }
    if (!seeds.length) return [p];
    const nv = P.length / 3,
      U = new Int32Array(nv);
    for (let i = 0; i < nv; i++) U[i] = i;
    const f = (a) => {
      while (U[a] !== a) a = U[a] = U[U[a]];
      return a;
    };
    for (let t = 0; t < I.length; t += 3) {
      const a = f(I[t]);
      U[f(I[t + 1])] = a;
      U[f(I[t + 2])] = a;
    }
    const B = new Map();
    for (const s of seeds) B.set(f(s), [9e9, 9e9, 9e9, -9e9, -9e9, -9e9]);
    for (let v = 0; v < nv; v++) {
      const b = B.get(f(v));
      if (b)
        for (let c = 0; c < 3; c++) {
          const q = P[v * 3 + c];
          if (q < b[c]) b[c] = q;
          if (q > b[c + 3]) b[c + 3] = q;
        }
    }
    const J = new Uint32Array(I.length);
    let w = 0;
    for (let t = 0; t < I.length; t += 3) {
      const b = B.get(f(I[t]));
      if (b && (litter || Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) < 1.2 || triHit(P, I, t))) continue;
      J[w++] = I[t];
      J[w++] = I[t + 1];
      J[w++] = I[t + 2];
    }
    note(p, B.size);
    return w ? [{ ...p, geometry: { ...g, index: J.slice(0, w) } }] : [];
  });
}
