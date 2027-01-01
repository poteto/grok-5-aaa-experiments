const OW = 128,
  OH = 72;

export function occluderOf(f, s, idx, a, e, out) {
  let nx = 0,
    ny = 0,
    nz = 0,
    cx = 0,
    cy = 0,
    cz = 0,
    tot = 0,
    bx = 0,
    by = 0,
    bz = 0,
    best = 0;
  const n = (e - a) / 3,
    st = Math.max(1, (n / 48) | 0) * 3;
  for (let i = a; i < e; i += st) {
    const p = idx[i] * 8,
      q = idx[i + 1] * 8,
      r = idx[i + 2] * 8;
    const ux = f[q] - f[p],
      uy = f[q + 1] - f[p + 1],
      uz = f[q + 2] - f[p + 2],
      vx = f[r] - f[p],
      vy = f[r + 1] - f[p + 1],
      vz = f[r + 2] - f[p + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      l = Math.hypot(x, y, z);
    if (l > best) {
      best = l;
      bx = x / l;
      by = y / l;
      bz = z / l;
    }
  }
  if (!best) return;
  for (let i = a; i < e; i += st) {
    const p = idx[i] * 8,
      q = idx[i + 1] * 8,
      r = idx[i + 2] * 8;
    const ux = f[q] - f[p],
      uy = f[q + 1] - f[p + 1],
      uz = f[q + 2] - f[p + 2],
      vx = f[r] - f[p],
      vy = f[r + 1] - f[p + 1],
      vz = f[r + 2] - f[p + 2];
    let x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    const l = Math.sqrt(x * x + y * y + z * z);
    if (l < 1e-9) continue;
    let d = (x * bx + y * by + z * bz) / l;
    if (Math.abs(d) < 0.85) continue;
    if (d < 0) {
      x = -x;
      y = -y;
      z = -z;
    }
    nx += x;
    ny += y;
    nz += z;
    tot += l;
    cx += f[p] * l;
    cy += f[p + 1] * l;
    cz += f[p + 2] * l;
  }
  const area = (tot / 2) * (st / 3);
  if (area < 0.25) return;
  const l = Math.hypot(nx, ny, nz);
  nx /= l;
  ny /= l;
  nz /= l;
  cx /= tot;
  cy /= tot;
  cz /= tot;
  let ux, uy, uz;
  if (Math.abs(ny) < 0.8) {
    ux = nz;
    uy = 0;
    uz = -nx;
  } else {
    ux = 1;
    uy = 0;
    uz = 0;
    const d = nx;
    ux -= nx * d;
    uy -= ny * d;
    uz -= nz * d;
  }
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul;
  uy /= ul;
  uz /= ul;
  const vx = ny * uz - nz * uy,
    vy = nz * ux - nx * uz,
    vz = nx * uy - ny * ux;
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9;
  const vs = Math.max(1, ((e - a) / 200) | 0);
  for (let i = a; i < e; i += vs) {
    const p = idx[i] * 8,
      x = f[p] - cx,
      y = f[p + 1] - cy,
      z = f[p + 2] - cz,
      u = x * ux + y * uy + z * uz,
      v = x * vx + y * vy + z * vz;
    if (u < u0) u0 = u;
    if (u > u1) u1 = u;
    if (v < v0) v0 = v;
    if (v > v1) v1 = v;
  }
  const w = u1 - u0,
    h = v1 - v0;
  if (w * h <= 0 || area < 0.6 * w * h) return;
  const k = -0.03;
  u0 += k;
  u1 -= k;
  v0 += k;
  v1 -= k;
  for (const [u, v] of [
    [u0, v0],
    [u1, v0],
    [u1, v1],
    [u0, v1],
  ])
    out.push(cx + ux * u + vx * v, cy + uy * u + vy * v, cz + uz * u + vz * v);
}

export class Occlusion {
  constructor() {
    this.D = new Float32Array(OW * OH);
    this.m = null;
    this.P = new Float64Array(16);
  }
  begin(m) {
    this.m = m;
    this.D.fill(Infinity);
  }
  add(Q) {
    const m = this.m,
      P = this.P,
      D = this.D;
    for (let o = 0; o < Q.length; o += 12) {
      let ok = true,
        far = 0;
      for (let k = 0; k < 4; k++) {
        const x = Q[o + k * 3],
          y = Q[o + k * 3 + 1],
          z = Q[o + k * 3 + 2];
        const w = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (w < 0.5) {
          ok = false;
          break;
        }
        P[k * 2] = (((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 + 0.5) * OW;
        P[k * 2 + 1] = (((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5 + 0.5) * OH;
        if (w > far) far = w;
      }
      if (!ok) continue;
      const x0 = Math.max(0, Math.floor(Math.min(P[0], P[2], P[4], P[6]))),
        x1 = Math.min(OW - 1, Math.floor(Math.max(P[0], P[2], P[4], P[6])));
      const y0 = Math.max(0, Math.floor(Math.min(P[1], P[3], P[5], P[7]))),
        y1 = Math.min(OH - 1, Math.floor(Math.max(P[1], P[3], P[5], P[7])));
      if (x0 > x1 || y0 > y1) continue;
      const sg = (P[2] - P[0]) * (P[5] - P[1]) - (P[3] - P[1]) * (P[4] - P[0]) < 0 ? -1 : 1;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const c = y * OW + x;
          if (D[c] <= far) continue;
          const px = x + 0.5,
            py = y + 0.5;
          let inside = true;
          for (let k = 0; k < 4; k++) {
            const a = k * 2,
              b = ((k + 1) & 3) * 2;
            if (((P[b] - P[a]) * (py - P[a + 1]) - (P[b + 1] - P[a + 1]) * (px - P[a])) * sg < 0) {
              inside = false;
              break;
            }
          }
          if (inside) D[c] = far;
        }
    }
  }
  hidden(b) {
    const m = this.m,
      D = this.D;
    let x0 = 1e9,
      x1 = -1e9,
      y0 = 1e9,
      y1 = -1e9,
      near = 1e9;
    for (let k = 0; k < 8; k++) {
      const x = b[k & 1 ? 3 : 0],
        y = b[k & 2 ? 4 : 1],
        z = b[k & 4 ? 5 : 2],
        w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w < 0.5) return false;
      const sx = (((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 + 0.5) * OW,
        sy = (((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5 + 0.5) * OH;
      if (sx < x0) x0 = sx;
      if (sx > x1) x1 = sx;
      if (sy < y0) y0 = sy;
      if (sy > y1) y1 = sy;
      if (w < near) near = w;
    }
    const i0 = Math.max(0, Math.floor(x0)),
      i1 = Math.min(OW - 1, Math.floor(x1)),
      j0 = Math.max(0, Math.floor(y0)),
      j1 = Math.min(OH - 1, Math.floor(y1));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (D[j * OW + i] > near - 0.3) return false;
    return true;
  }
}

export function behindGround(at, e, b) {
  for (let k = 0; k < 5; k++) {
    const x = k === 4 ? (b[0] + b[3]) / 2 : b[k & 1 ? 3 : 0],
      z = k === 4 ? (b[2] + b[5]) / 2 : b[k & 2 ? 5 : 2],
      y = b[4] + 0.5;
    const dx = x - e[0],
      dy = y - e[1],
      dz = z - e[2],
      L = Math.hypot(dx, dz),
      n = Math.min(40, Math.floor((L - 4) / 1.5));
    let hit = false;
    for (let i = 1; i <= n; i++) {
      const t = (i * (L - 4)) / n / L;
      if (at(e[0] + dx * t, e[2] + dz * t) > e[1] + dy * t + 1.5) {
        hit = true;
        break;
      }
    }
    if (!hit) return false;
  }
  return true;
}
