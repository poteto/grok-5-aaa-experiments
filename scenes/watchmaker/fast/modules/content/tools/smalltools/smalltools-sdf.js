export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a, b, k) => -smin(-a, -b, k);
export function compileShape(blobs, chainPts, dents, kb, kc) {
  const pack = (list) => {
    const o = new Float64Array(list.length * 11);
    list.forEach((b, i) => {
      const [x, y, z] = b.c,
        [rx, ry, rz] = b.r,
        k = b.k || kb;
      o.set(
        [x, y, z, 1 / rx, 1 / ry, 1 / rz, 1 / (rx * rx), 1 / (ry * ry), 1 / (rz * rz), k, Math.max(rx, ry, rz)],
        i * 11,
      );
    });
    return o;
  };
  const B = pack(blobs),
    D = pack(dents);
  const nc = chainPts.length - 1,
    C = new Float64Array(nc * 16);
  for (let i = 0; i < nc; i++) {
    const a = chainPts[i],
      b = chainPts[i + 1];
    const bx = b[0] - a[0],
      by = b[1] - a[1],
      bz = b[2] - a[2],
      l2 = bx * bx + by * by + bz * bz,
      rr = a[3] - b[3];
    C.set(
      [
        a[0],
        a[1],
        a[2],
        bx,
        by,
        bz,
        l2,
        1 / l2,
        rr,
        l2 - rr * rr,
        a[3],
        b[3],
        a[0] + bx / 2,
        a[1] + by / 2,
        a[2] + bz / 2,
        Math.sqrt(l2) / 2 + Math.max(a[3], b[3]),
      ],
      i * 16,
    );
  }
  const ell = (E, i, x, y, z) => {
    const px = x - E[i],
      py = y - E[i + 1],
      pz = z - E[i + 2];
    const ax = px * E[i + 3],
      ay = py * E[i + 4],
      az = pz * E[i + 5],
      bx = px * E[i + 6],
      by = py * E[i + 7],
      bz = pz * E[i + 8];
    const k0 = Math.sqrt(ax * ax + ay * ay + az * az),
      k1 = Math.sqrt(bx * bx + by * by + bz * bz);
    return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -1 / E[i + 3];
  };
  return (x, y, z) => {
    let d = ell(B, 0, x, y, z);
    for (let i = 11; i < B.length; i += 11) {
      const e = ell(B, i, x, y, z),
        h = kb - Math.abs(d - e);
      d = (d < e ? d : e) - (h > 0 ? (h * h) / (4 * kb) : 0);
    }
    for (let i = 0; i < C.length; i += 16) {
      const mx = x - C[i + 12],
        my = y - C[i + 13],
        mz = z - C[i + 14],
        lim = d + kc + C[i + 15];
      if (lim < 0 || mx * mx + my * my + mz * mz > lim * lim) continue;
      const bx = C[i + 3],
        by = C[i + 4],
        bz = C[i + 5],
        l2 = C[i + 6],
        il2 = C[i + 7],
        rr = C[i + 8],
        a2 = C[i + 9];
      const px = x - C[i],
        py = y - C[i + 1],
        pz = z - C[i + 2];
      const t = px * bx + py * by + pz * bz,
        u = t - l2;
      const xv = px * l2 - bx * t,
        yv = py * l2 - by * t,
        zv = pz * l2 - bz * t;
      const x2 = xv * xv + yv * yv + zv * zv,
        t2 = t * t * l2,
        u2 = u * u * l2,
        k = Math.sign(rr) * rr * rr * x2;
      let e;
      if (Math.sign(u) * a2 * u2 > k) e = Math.sqrt(x2 + u2) * il2 - C[i + 11];
      else if (Math.sign(t) * a2 * t2 < k) e = Math.sqrt(x2 + t2) * il2 - C[i + 10];
      else e = (Math.sqrt(x2 * a2 * il2) + t * rr) * il2 - C[i + 10];
      const h = kc - Math.abs(d - e);
      d = (d < e ? d : e) - (h > 0 ? (h * h) / (4 * kc) : 0);
    }
    for (let i = 0; i < D.length; i += 11) {
      const k = D[i + 9],
        mx = x - D[i],
        my = y - D[i + 1],
        mz = z - D[i + 2],
        lim = D[i + 10] + k - d;
      if (lim < 0 || mx * mx + my * my + mz * mz > lim * lim) continue;
      const e = -ell(D, i, x, y, z),
        h = k - Math.abs(d - e);
      d = (d > e ? d : e) + (h > 0 ? (h * h) / (4 * k) : 0);
    }
    return d;
  };
}
export function surfaceNets(f, min, max, h, opts = {}) {
  const nx = Math.ceil((max[0] - min[0]) / h) + 1,
    ny = Math.ceil((max[1] - min[1]) / h) + 1,
    nz = Math.ceil((max[2] - min[2]) / h) + 1;
  const V = new Float32Array(nx * ny * nz);
  const sxy = nx * ny;
  const id = (i, j, k) => i + nx * j + sxy * k;
  const C2 = opts.coarse || 2,
    cx = Math.ceil((nx - 1) / C2) + 1,
    cy = Math.ceil((ny - 1) / C2) + 1,
    cz = Math.ceil((nz - 1) / C2) + 1;
  const CV = new Float32Array(cx * cy * cz);
  const cid = (i, j, k) => i + cx * (j + cy * k);
  for (let k = 0; k < cz; k++)
    for (let j = 0; j < cy; j++)
      for (let i = 0; i < cx; i++) CV[cid(i, j, k)] = f(min[0] + i * C2 * h, min[1] + j * C2 * h, min[2] + k * C2 * h);
  const band = h * C2 * 1.75 * (opts.lipschitz || 1.0);
  const cellSign = new Int8Array(cx * cy * cz);
  for (let k = 0; k < cz; k++)
    for (let j = 0; j < cy; j++)
      for (let i = 0; i < cx; i++) {
        let near = false,
          sgn = 0;
        for (let c = 0; c < 8; c++) {
          const v =
            CV[
              cid(
                Math.min(cx - 1, i + (c & 1)),
                Math.min(cy - 1, j + ((c >> 1) & 1)),
                Math.min(cz - 1, k + ((c >> 2) & 1)),
              )
            ];
          if (Math.abs(v) < band) {
            near = true;
            break;
          }
          sgn += v < 0 ? -1 : 1;
        }
        cellSign[cid(i, j, k)] = !near && Math.abs(sgn) === 8 ? sgn : 0;
      }
  for (let k = 0; k < nz; k++) {
    const k0 = Math.min(cz - 1, Math.floor(k / C2)),
      z = min[2] + k * h;
    for (let j = 0; j < ny; j++) {
      const j0 = Math.min(cy - 1, Math.floor(j / C2)),
        y = min[1] + j * h;
      for (let i = 0; i < nx; i++) {
        const i0 = Math.min(cx - 1, Math.floor(i / C2));
        const cs = cellSign[cid(i0, j0, k0)];
        if (cs !== 0) {
          V[id(i, j, k)] = cs;
          continue;
        }
        if (i % C2 === 0 && j % C2 === 0 && k % C2 === 0) {
          V[id(i, j, k)] = CV[cid(i / C2, j / C2, k / C2)];
          continue;
        }
        V[id(i, j, k)] = f(min[0] + i * h, y, z);
      }
    }
  }
  const tiny = h * 1e-3;
  const eps = h * 0.02;
  for (let i = 0; i < V.length; i++) if (V[i] < eps && V[i] > -eps) V[i] = V[i] < 0 ? -eps : eps;
  const fixFace = (a, b, c, d) => {
    const ia = V[a] < 0;
    if (ia === V[b] < 0 || ia !== V[c] < 0 || ia === V[d] < 0) return false;
    let m = a;
    if (Math.abs(V[b]) < Math.abs(V[m])) m = b;
    if (Math.abs(V[c]) < Math.abs(V[m])) m = c;
    if (Math.abs(V[d]) < Math.abs(V[m])) m = d;
    V[m] = V[m] < 0 ? tiny : -tiny;
    return true;
  };
  const CO = [0, 1, nx, nx + 1, sxy, sxy + 1, sxy + nx, sxy + nx + 1];
  for (let pass = 0; pass < 8; pass++) {
    let changed = false;
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const o = id(i, j, k);
          if (i < nx - 1 && j < ny - 1 && fixFace(o, o + 1, o + 1 + nx, o + nx)) changed = true;
          if (i < nx - 1 && k < nz - 1 && fixFace(o, o + 1, o + 1 + sxy, o + sxy)) changed = true;
          if (j < ny - 1 && k < nz - 1 && fixFace(o, o + nx, o + nx + sxy, o + sxy)) changed = true;
        }
    if (!changed) break;
  }
  const cellV = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const EA = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3],
    EB = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const base = id(i, j, k);
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const v = V[base + CO[c]];
          cv[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0,
          sy = 0,
          sz = 0,
          n = 0;
        for (let e = 0; e < 12; e++) {
          const a = EA[e],
            b = EB[e];
          if (cv[a] < 0 === cv[b] < 0) continue;
          const t = cv[a] / (cv[a] - cv[b]);
          const ax = a & 1,
            ay = (a >> 1) & 1,
            az = (a >> 2) & 1;
          sx += ax + ((b & 1) - ax) * t;
          sy += ay + (((b >> 1) & 1) - ay) * t;
          sz += az + (((b >> 2) & 1) - az) * t;
          n++;
        }
        cellV[base] = pos.length / 3;
        pos.push(min[0] + (i + sx / n) * h, min[1] + (j + sy / n) * h, min[2] + (k + sz / n) * h);
      }
  const idx = [];
  const P = pos;
  const d2 = (a, b) => {
    const x = P[a * 3] - P[b * 3],
      y = P[a * 3 + 1] - P[b * 3 + 1],
      z = P[a * 3 + 2] - P[b * 3 + 2];
    return x * x + y * y + z * z;
  };
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) {
      const t = b;
      b = d;
      d = t;
    }
    if (d2(a, c) <= d2(b, d)) idx.push(a, b, c, a, c, d);
    else idx.push(a, b, d, b, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const b0 = id(i, j, k);
        const v0 = V[b0] < 0;
        if (v0 !== V[b0 + 1] < 0) quad(cellV[b0 - nx - sxy], cellV[b0 - sxy], cellV[b0], cellV[b0 - nx], !v0);
        if (v0 !== V[b0 + nx] < 0) quad(cellV[b0 - 1 - sxy], cellV[b0 - 1], cellV[b0], cellV[b0 - sxy], !v0);
        if (v0 !== V[b0 + sxy] < 0) quad(cellV[b0 - 1 - nx], cellV[b0 - nx], cellV[b0], cellV[b0 - 1], !v0);
      }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}
export function projectToSurface(P, f, iters = 2, eps = 0.01, maxStep = 0.5) {
  const G = new Float32Array(P.length);
  for (let v = 0; v < P.length; v += 3) {
    const x0 = P[v],
      y0 = P[v + 1],
      z0 = P[v + 2];
    let x = x0,
      y = y0,
      z = z0,
      gx = 0,
      gy = 1,
      gz = 0;
    for (let it = 0; it < iters; it++) {
      const a = f(x + eps, y - eps, z - eps),
        b = f(x - eps, y - eps, z + eps),
        c = f(x - eps, y + eps, z - eps),
        d = f(x + eps, y + eps, z + eps);
      gx = (a - b - c + d) / (4 * eps);
      gy = (-a - b + c + d) / (4 * eps);
      gz = (-a + b - c + d) / (4 * eps);
      const val = (a + b + c + d) * 0.25;
      const g2 = gx * gx + gy * gy + gz * gz;
      if (g2 < 1e-12) break;
      const s = val / g2;
      x -= gx * s;
      y -= gy * s;
      z -= gz * s;
      const dx = x - x0,
        dy = y - y0,
        dz = z - z0,
        dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dl > maxStep) {
        const k = maxStep / dl;
        x = x0 + dx * k;
        y = y0 + dy * k;
        z = z0 + dz * k;
      }
      if (Math.abs(val) < 1e-4) break;
    }
    P[v] = x;
    P[v + 1] = y;
    P[v + 2] = z;
    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    G[v] = gx / gl;
    G[v + 1] = gy / gl;
    G[v + 2] = gz / gl;
  }
  return G;
}
