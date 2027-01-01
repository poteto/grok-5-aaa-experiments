const s8 = (v) => Math.max(-127, Math.min(127, Math.round(v * 127)));
let ACC = new Float32Array(3 * 16384);

export function limbDirections(pages, c, cell = 0.05) {
  const p0 = pages.find((p) => p.nv && p.v);
  if (!p0) return null;
  {
    const S = new Int8Array(p0.v);
    let any = false;
    for (let v = 0; v < p0.nv; v += Math.max(1, p0.nv >> 6))
      if (S[v * 32 + 15] > 0) {
        any = true;
        break;
      }
    if (!any) return null;
  }
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  {
    const F = new Float32Array(p0.v);
    for (let v = 0; v < p0.nv * 8; v += 16)
      for (let k = 0; k < 3; k++) {
        const q = F[v + k];
        if (q < lo[k]) lo[k] = q;
        if (q > hi[k]) hi[k] = q;
      }
  }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  cell = Math.max(cell, ext / 24);
  const inv = 1 / cell;
  for (let k = 0; k < 3; k++) lo[k] -= cell * 3;
  const nx = Math.ceil((hi[0] - lo[0]) * inv) + 4,
    ny = Math.ceil((hi[1] - lo[1]) * inv) + 4,
    nz = Math.ceil((hi[2] - lo[2]) * inv) + 4,
    nxy = nx * ny,
    N = nxy * nz;
  const G = new Float32Array(N * 4);
  const cl = (q, n) => (q < 1 ? 1 : q > n - 2 ? n - 2 : q);
  const at = (x, y, z) =>
    cl(((x - lo[0]) * inv) | 0, nx) + nx * cl(((y - lo[1]) * inv) | 0, ny) + nxy * cl(((z - lo[2]) * inv) | 0, nz);
  let total = 0;
  for (const p of pages) total += p.i ? p.i.length : 0;
  const skip = 3 * Math.max(0, Math.floor(total / 60000));
  for (const p of pages) {
    if (!p.nv || !p.v || !p.i) continue;
    const F = new Float32Array(p.v),
      U = new Uint8Array(p.v),
      S = new Int8Array(p.v),
      I = p.i;
    const val = (v) => U[v * 32 + 31] + U[v * 32 + 21] * 1.5;
    for (let t = 0; t + 5 < I.length; t += 3 + skip) {
      const a = I[t],
        b = I[t + 1],
        d = I[t + 2];
      if (S[a * 32 + 15] <= 0) continue;
      const ax = F[a * 8],
        ay = F[a * 8 + 1],
        az = F[a * 8 + 2];
      const o = at(ax, ay, az) * 4;
      if (I[t + 3] === a && I[t + 4] === d) {
        const e = I[t + 5];
        const ex = F[e * 8] - ax,
          ey = F[e * 8 + 1] - ay,
          ez = F[e * 8 + 2] - az,
          l = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
        const along =
          S[a * 32 + 12] * S[e * 32 + 12] + S[a * 32 + 13] * S[e * 32 + 13] + S[a * 32 + 14] * S[e * 32 + 14];
        const round =
          S[a * 32 + 12] * S[b * 32 + 12] + S[a * 32 + 13] * S[b * 32 + 13] + S[a * 32 + 14] * S[b * 32 + 14];
        const dv = val(e) - val(a);
        let w = along > round ? 1 : 0.3;
        if (dv > 2) w += 1.5;
        else if (dv < -2) w -= 1.5;
        G[o] += (ex / l) * w;
        G[o + 1] += (ey / l) * w;
        G[o + 2] += (ez / l) * w;
        G[o + 3] += Math.abs(w);
        t += 3;
        continue;
      }
      const g1 = val(b) - val(a),
        g2 = val(d) - val(a);
      if (g1 === 0 && g2 === 0) continue;
      const ux = F[b * 8] - ax,
        uy = F[b * 8 + 1] - ay,
        uz = F[b * 8 + 2] - az,
        vx = F[d * 8] - ax,
        vy = F[d * 8 + 1] - ay,
        vz = F[d * 8 + 2] - az;
      const mx = uy * vz - uz * vy,
        my = uz * vx - ux * vz,
        mz = ux * vy - uy * vx;
      const gx = g1 * (vy * mz - vz * my) + g2 * (my * uz - mz * uy),
        gy = g1 * (vz * mx - vx * mz) + g2 * (mz * ux - mx * uz),
        gz = g1 * (vx * my - vy * mx) + g2 * (mx * uy - my * ux);
      const gl = Math.sqrt(gx * gx + gy * gy + gz * gz);
      if (gl < 1e-24) continue;
      G[o] += gx / gl;
      G[o + 1] += gy / gl;
      G[o + 2] += gz / gl;
      G[o + 3] += 1;
    }
  }
  const R = new Float32Array(N * 3),
    nb = [-1, 1, -nx, nx, -nxy, nxy];
  for (let z = 1; z < nz - 1; z++)
    for (let y = 1; y < ny - 1; y++)
      for (let x = 1; x < nx - 1; x++) {
        const i = x + nx * y + nxy * z;
        let rx = lo[0] + (x + 0.5) * cell - c[0],
          ry = lo[1] + (y + 0.5) * cell - c[1],
          rz = lo[2] + (z + 0.5) * cell - c[2];
        let l = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
        rx /= l;
        ry = ry / l + 0.7;
        rz /= l;
        l = Math.sqrt(rx * rx + ry * ry + rz * rz);
        rx /= l;
        ry /= l;
        rz /= l;
        let gx = G[i * 4] * 2,
          gy = G[i * 4 + 1] * 2,
          gz = G[i * 4 + 2] * 2,
          gw = G[i * 4 + 3] * 2;
        for (let j = 0; j < 6; j++) {
          const o = (i + nb[j]) * 4;
          gx += G[o];
          gy += G[o + 1];
          gz += G[o + 2];
          gw += G[o + 3];
        }
        if (gw > 0) {
          const k = 4 / gw;
          rx += gx * k;
          ry += gy * k;
          rz += gz * k;
          l = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
          rx /= l;
          ry /= l;
          rz /= l;
        }
        R[i * 3] = rx;
        R[i * 3 + 1] = ry;
        R[i * 3 + 2] = rz;
      }
  return (p) => {
    if (!p.nv || !p.v || !p.x || !p.i) return;
    const F = new Float32Array(p.v),
      S = new Int8Array(p.v),
      X = new Int8Array(p.x),
      I = p.i,
      nv = p.nv;
    if (ACC.length < nv * 3) ACC = new Float32Array(nv * 6);
    const A = ACC;
    A.fill(0, 0, nv * 3);
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        d = I[t + 2];
      if (S[a * 32 + 15] <= 0) continue;
      const n0x = S[a * 32 + 12],
        n0y = S[a * 32 + 13],
        n0z = S[a * 32 + 14],
        n1x = S[b * 32 + 12],
        n1y = S[b * 32 + 13],
        n1z = S[b * 32 + 14],
        n2x = S[d * 32 + 12],
        n2y = S[d * 32 + 13],
        n2z = S[d * 32 + 14];
      let x = n0y * n1z - n0z * n1y,
        y = n0z * n1x - n0x * n1z,
        z = n0x * n1y - n0y * n1x,
        l = x * x + y * y + z * z;
      let u = n1y * n2z - n1z * n2y,
        v = n1z * n2x - n1x * n2z,
        w = n1x * n2y - n1y * n2x,
        m = u * u + v * v + w * w;
      if (m > l) {
        x = u;
        y = v;
        z = w;
        l = m;
      }
      u = n2y * n0z - n2z * n0y;
      v = n2z * n0x - n2x * n0z;
      w = n2x * n0y - n2y * n0x;
      m = u * u + v * v + w * w;
      if (m > l) {
        x = u;
        y = v;
        z = w;
        l = m;
      }
      if (l < 4e5) continue;
      l = 1 / Math.sqrt(l);
      x *= l;
      y *= l;
      z *= l;
      const o = at(F[a * 8], F[a * 8 + 1], F[a * 8 + 2]) * 3;
      if (x * R[o] + y * R[o + 1] + z * R[o + 2] < 0) {
        x = -x;
        y = -y;
        z = -z;
      }
      A[a * 3] += x;
      A[a * 3 + 1] += y;
      A[a * 3 + 2] += z;
      A[b * 3] += x;
      A[b * 3 + 1] += y;
      A[b * 3 + 2] += z;
      A[d * 3] += x;
      A[d * 3 + 1] += y;
      A[d * 3 + 2] += z;
    }
    for (let pass = 0; pass < 1; pass++)
      for (let t = 0; t + 2 < I.length; t += 3) {
        const a = I[t] * 3,
          b = I[t + 1] * 3,
          d = I[t + 2] * 3;
        for (let k = 0; k < 3; k++) {
          const s = (A[a + k] + A[b + k] + A[d + k]) / 3;
          A[a + k] += (s - A[a + k]) * 0.7;
          A[b + k] += (s - A[b + k]) * 0.7;
          A[d + k] += (s - A[d + k]) * 0.7;
        }
      }
    for (let v = 0; v < nv; v++) {
      if (S[v * 32 + 15] <= 0) continue;
      const o = at(F[v * 8], F[v * 8 + 1], F[v * 8 + 2]) * 3;
      let x = A[v * 3],
        y = A[v * 3 + 1],
        z = A[v * 3 + 2],
        l = Math.sqrt(x * x + y * y + z * z);
      if (l > 1e-3) {
        x = x / l + R[o] * 0.15;
        y = y / l + R[o + 1] * 0.15;
        z = z / l + R[o + 2] * 0.15;
        l = Math.sqrt(x * x + y * y + z * z) || 1;
        x /= l;
        y /= l;
        z /= l;
      } else {
        x = R[o];
        y = R[o + 1];
        z = R[o + 2];
      }
      X[v * 16 + 4] = s8(x);
      X[v * 16 + 5] = s8(y);
      X[v * 16 + 6] = s8(z);
    }
  };
}
