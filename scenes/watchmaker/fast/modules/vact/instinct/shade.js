const avg = (A, s, i, j, k) => {
  for (let c = 0; c < s; c++) A[k * s + c] = (A[i * s + c] + A[j * s + c]) / 2;
};
export function subdivide(b, maxE = 160, limit = 400000) {
  const out = [];
  const P = () => b.P;
  const mid = (i, j) => {
    if (b.n >= b.cap) b.grow();
    const k = b.n++;
    avg(b.P, 3, i, j, k);
    avg(b.N, 3, i, j, k);
    avg(b.U, 2, i, j, k);
    avg(b.V, 2, i, j, k);
    avg(b.C, 4, i, j, k);
    avg(b.W, 4, i, j, k);
    return k;
  };
  const cache = new Map();
  const M = (i, j) => {
    const key = i < j ? i * 4194304 + j : j * 4194304 + i;
    let k = cache.get(key);
    if (k === undefined) {
      k = mid(i, j);
      cache.set(key, k);
    }
    return k;
  };
  const d2 = (i, j) => {
    const p = P(),
      x = p[i * 3] - p[j * 3],
      y = p[i * 3 + 1] - p[j * 3 + 1],
      z = p[i * 3 + 2] - p[j * 3 + 2];
    return x * x + y * y + z * z;
  };
  const m2 = maxE * maxE,
    stack = [];
  for (let t = 0; t < b.m; t += 3) {
    const i = b.I[t],
      j = b.I[t + 1],
      k = b.I[t + 2];
    const l0 = d2(i, j),
      l1 = d2(j, k),
      l2 = d2(k, i),
      lm = Math.max(l0, l1, l2);
    if (lm <= m2) {
      out.push(i, j, k);
      continue;
    }
    {
      const p = b.P,
        ux = p[j * 3] - p[i * 3],
        uy = p[j * 3 + 1] - p[i * 3 + 1],
        uz = p[j * 3 + 2] - p[i * 3 + 2],
        vx = p[k * 3] - p[i * 3],
        vy = p[k * 3 + 1] - p[i * 3 + 1],
        vz = p[k * 3 + 2] - p[i * 3 + 2];
      const area2 = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      if (
        area2 / Math.sqrt(lm) < maxE * 0.3 ||
        (p[i * 3 + 1] > (b.yMax ?? 1e9) && p[j * 3 + 1] > b.yMax && p[k * 3 + 1] > b.yMax)
      ) {
        out.push(i, j, k);
        continue;
      }
    }
    stack.push(i, j, k);
    while (stack.length) {
      const c = stack.pop(),
        bb = stack.pop(),
        a = stack.pop();
      const e0 = d2(a, bb),
        e1 = d2(bb, c),
        e2 = d2(c, a),
        e = Math.max(e0, e1, e2);
      if (e <= m2 || b.n > limit) {
        out.push(a, bb, c);
        continue;
      }
      if (e === e0) {
        const m = M(a, bb);
        stack.push(a, m, c, m, bb, c);
      } else if (e === e1) {
        const m = M(bb, c);
        stack.push(a, bb, m, a, m, c);
      } else {
        const m = M(c, a);
        stack.push(a, bb, m, m, bb, c);
      }
    }
  }
  const I = new Uint32Array(out.length);
  for (let t = 0; t < out.length; t++) I[t] = out[t];
  b.I = I;
  b.m = out.length;
}
function voxelize(G, p, I, m, lx, ly, lz, vs, nx, ny, nz) {
  const FR = new Float64Array(81),
    nxy = nx * ny;
  let fn = 0;
  for (let t = 0; t < m; t += 3) {
    const a = I[t] * 3,
      c = I[t + 1] * 3,
      d = I[t + 2] * 3;
    const ax = p[a],
      ay = p[a + 1],
      az = p[a + 2];
    const ux = p[c] - ax,
      uy = p[c + 1] - ay,
      uz = p[c + 2] - az,
      vx = p[d] - ax,
      vy = p[d + 1] - ay,
      vz = p[d + 2] - az;
    const L = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz));
    const n = Math.min(80, Math.ceil(L / (vs * 0.7)));
    if (n <= 1) {
      const i = ((ax - lx) / vs) | 0,
        j = ((ay - ly) / vs) | 0,
        k = ((az - lz) / vs) | 0;
      if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) G[i + nx * j + nxy * k] = 1;
      continue;
    }
    {
      const x0 = ax + Math.min(0, ux, vx),
        x1 = ax + Math.max(0, ux, vx),
        y0 = ay + Math.min(0, uy, vy),
        y1 = ay + Math.max(0, uy, vy),
        z0 = az + Math.min(0, uz, vz),
        z1 = az + Math.max(0, uz, vz),
        e = 1e-3;
      const i = ((x0 - e - lx) / vs) | 0,
        j = ((y0 - e - ly) / vs) | 0,
        k = ((z0 - e - lz) / vs) | 0;
      if (i === (((x1 + e - lx) / vs) | 0) && j === (((y1 + e - ly) / vs) | 0) && k === (((z1 + e - lz) / vs) | 0)) {
        if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) G[i + nx * j + nxy * k] = 1;
        continue;
      }
    }
    if (fn !== n) {
      for (let i = 0; i <= n; i++) FR[i] = i / n;
      fn = n;
    }
    for (let i = 0; i <= n; i++) {
      const s = FR[i],
        bx = ax + ux * s,
        by = ay + uy * s,
        bz = az + uz * s;
      for (let j = 0, je = n - i; j <= je; j++) {
        const r = FR[j],
          ci = ((bx + vx * r - lx) / vs) | 0,
          cj = ((by + vy * r - ly) / vs) | 0,
          ck = ((bz + vz * r - lz) / vs) | 0;
        if (ci >= 0 && cj >= 0 && ck >= 0 && ci < nx && cj < ny && ck < nz) G[ci + nx * cj + nxy * ck] = 1;
      }
    }
  }
}
export function occlude(bufs, lo, hi, o = {}) {
  const vs = o.vs || 40,
    reach = o.reach || 520,
    strength = o.k ?? 0.8;
  const nx = Math.ceil((hi[0] - lo[0]) / vs),
    ny = Math.ceil((hi[1] - lo[1]) / vs),
    nz = Math.ceil((hi[2] - lo[2]) / vs),
    N = nx * ny * nz;
  const G = new Uint8Array(N),
    lx = lo[0],
    ly = lo[1],
    lz = lo[2];
  const idx = (x, y, z) => {
    const i = ((x - lx) / vs) | 0,
      j = ((y - ly) / vs) | 0,
      k = ((z - lz) / vs) | 0;
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : i + nx * (j + ny * k);
  };
  for (const b of bufs) voxelize(G, b.P, b.I, b.m, lx, ly, lz, vs, nx, ny, nz);
  const nd = 26,
    DX = new Float64Array(nd),
    DY = new Float64Array(nd),
    DZ = new Float64Array(nd);
  {
    let d = 0;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++)
          if (i || j || k) {
            const l = Math.hypot(i, j, k);
            DX[d] = i / l;
            DY[d] = j / l;
            DZ[d] = k / l;
            d++;
          }
  }
  const steps = Math.round(reach / vs);
  const fall = new Float32Array(steps + 1);
  for (let s = 0; s <= steps; s++) fall[s] = 1 - (s / steps) ** 1.5;
  const W = steps + 1,
    OI = new Int32Array(nd * W),
    OJ = new Int32Array(nd * W),
    OK = new Int32Array(nd * W),
    OQ = new Int32Array(nd * W),
    FAR = new Int32Array(nd * 3);
  let exact = Math.max(nx, ny, nz) < 1e6;
  const off = (v) => {
    const f = v - Math.floor(v);
    if (Math.abs(f - 0.5) < 1e-6) exact = false;
    return Math.round(v);
  };
  for (let d = 0; d < nd; d++) {
    for (let s = 1; s <= steps; s++) {
      const q = d * W + s;
      OI[q] = off(DX[d] * s);
      OJ[q] = off(DY[d] * s);
      OK[q] = off(DZ[d] * s);
      OQ[q] = OI[q] + nx * (OJ[q] + ny * OK[q]);
    }
    if (steps > 0) {
      FAR[d * 3] = OI[d * W + steps];
      FAR[d * 3 + 1] = OJ[d * W + steps];
      FAR[d * 3 + 2] = OK[d * W + steps];
    }
  }
  const slot = new Int32Array(N);
  let R = new Float32Array(nd * 1024),
    used = 0;
  const ray = (q, ci, cj, ck, d) => {
    const base = d * W;
    if (exact && steps > 0) {
      const fi = ci + FAR[d * 3],
        fj = cj + FAR[d * 3 + 1],
        fk = ck + FAR[d * 3 + 2];
      if (fi >= 0 && fj >= 0 && fk >= 0 && fi < nx && fj < ny && fk < nz) {
        for (let s = 1; s <= steps; s++) if (G[q + OQ[base + s]]) return fall[s];
        return 0;
      }
      for (let s = 1; s <= steps; s++) {
        const i = ci + OI[base + s],
          j = cj + OJ[base + s],
          k = ck + OK[base + s];
        if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return 0;
        if (G[q + OQ[base + s]]) return fall[s];
      }
      return 0;
    }
    for (let s = 1; s <= steps; s++) {
      const i = Math.round(ci + DX[d] * s),
        j = Math.round(cj + DY[d] * s),
        k = Math.round(ck + DZ[d] * s);
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return 0;
      if (G[i + nx * (j + ny * k)]) return fall[s];
    }
    return 0;
  };
  const memo = new Map();
  for (const b of bufs) {
    if (b.noAO) continue;
    const P = b.P,
      Nn = b.N,
      C = b.C;
    for (let i = 0; i < b.n; i++) {
      const x = P[i * 3],
        y = P[i * 3 + 1],
        z = P[i * 3 + 2],
        ax = Nn[i * 3],
        ay = Nn[i * 3 + 1],
        az = Nn[i * 3 + 2];
      let q = -1;
      for (let s = 1; s <= 3; s++) {
        const c = idx(x + ax * vs * s, y + ay * vs * s, z + az * vs * s);
        if (c < 0) break;
        q = c;
        if (!G[c]) break;
      }
      if (q < 0) continue;
      const key = q * 27 + (Math.round(ax) + 1) * 9 + (Math.round(ay) + 1) * 3 + Math.round(az) + 1;
      let ao = memo.get(key);
      if (ao === undefined) {
        let at = slot[q];
        if (!at) {
          if ((used + 1) * nd > R.length) {
            const R2 = new Float32Array(R.length * 2);
            R2.set(R);
            R = R2;
          }
          at = slot[q] = ++used;
          R.fill(-1, (at - 1) * nd, at * nd);
        }
        const r0 = (at - 1) * nd,
          ci = q % nx,
          cj = ((q / nx) | 0) % ny,
          ck = (q / (nx * ny)) | 0;
        let sum = 0,
          w = 0;
        for (let d = 0; d < nd; d++) {
          const c = DX[d] * ax + DY[d] * ay + DZ[d] * az;
          if (c > 0.45) {
            let r = R[r0 + d];
            if (r < 0) r = R[r0 + d] = ray(q, ci, cj, ck, d);
            sum += c * c * r;
            w += c * c;
          }
        }
        ao = 1 - (strength * Math.max(0, (w ? sum / w : 0) - 0.12)) / 0.88;
        memo.set(key, ao);
      }
      C[i * 4 + 3] *= ao;
    }
  }
  return used;
}
