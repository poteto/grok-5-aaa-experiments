import { norm, cross } from './util.js';

export class Volume {
  constructor(lo, hi, cs) {
    this.lo = lo;
    this.lo0 = lo[0];
    this.lo1 = lo[1];
    this.lo2 = lo[2];
    this.cs = cs;
    this.inv = 1 / cs;
    this.n = [0, 1, 2].map((i) => Math.max(2, Math.ceil((hi[i] - lo[i]) / cs) + 1));
    this.nx = this.n[0];
    this.ny = this.n[1];
    this.nz = this.n[2];
    this.nxy = this.nx * this.ny;
    this.D = new Float32Array(this.nxy * this.nz);
  }
  ball(x, y, z, R, mass) {
    const nx = this.nx,
      ny = this.ny,
      nz = this.nz,
      nxy = this.nxy,
      inv = this.inv,
      D = this.D;
    const fx = (x - this.lo0) * inv,
      fy = (y - this.lo1) * inv,
      fz = (z - this.lo2) * inv,
      rr = Math.max(R * inv, 1),
      r2 = rr * rr;
    const x0 = Math.max(0, Math.floor(fx - rr)),
      x1 = Math.min(nx - 1, Math.ceil(fx + rr)),
      y0 = Math.max(0, Math.floor(fy - rr)),
      y1 = Math.min(ny - 1, Math.ceil(fy + rr)),
      z0 = Math.max(0, Math.floor(fz - rr)),
      z1 = Math.min(nz - 1, Math.ceil(fz + rr));
    const k = mass / ((8 / 15) * Math.PI * r2 * rr) / (this.cs * this.cs);
    for (let k3 = z0; k3 <= z1; k3++) {
      const dz = k3 - fz,
        dz2 = dz * dz;
      if (dz2 >= r2) continue;
      const zOff = k3 * nxy;
      for (let j = y0; j <= y1; j++) {
        const dy = j - fy,
          dyz2 = dy * dy + dz2;
        if (dyz2 >= r2) continue;
        const rx = Math.sqrt(r2 - dyz2);
        const ix0 = Math.max(x0, Math.ceil(fx - rx)),
          ix1 = Math.min(x1, Math.floor(fx + rx));
        let o = zOff + j * nx + ix0;
        for (let i = ix0; i <= ix1; i++, o++) {
          const dx = i - fx,
            d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < r2) D[o] += k * (1 - d2 / r2);
        }
      }
    }
  }
  at(x, y, z) {
    const i = Math.round((x - this.lo0) * this.inv),
      j = Math.round((y - this.lo1) * this.inv),
      k = Math.round((z - this.lo2) * this.inv);
    return i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz
      ? 0
      : this.D[k * this.nxy + j * this.nx + i];
  }
  depth(x, y, z, d, a, b, step = 1) {
    const nx = this.nx,
      ny = this.ny,
      nz = this.nz,
      nxy = this.nxy,
      inv = this.inv,
      D = this.D,
      st = this.cs * step;
    const d0 = d[0],
      d1 = d[1],
      d2 = d[2];
    let fx = (x + d0 * a - this.lo0) * inv + 0.5,
      fy = (y + d1 * a - this.lo1) * inv + 0.5,
      fz = (z + d2 * a - this.lo2) * inv + 0.5;
    const dx = d0 * step,
      dy = d1 * step,
      dz = d2 * step,
      N = Math.ceil((b - a) / st);
    let s = 0;
    for (let q = 0; q < N; q++) {
      if (fx < 0 || fy < 0 || fz < 0) break;
      const i = fx | 0,
        j = fy | 0,
        k = fz | 0;
      if (i >= nx || j >= ny || k >= nz) break;
      s += D[k * nxy + j * nx + i];
      if (s * st > 6) break;
      fx += dx;
      fy += dy;
      fz += dz;
    }
    return s * st;
  }
}

const SKY = [];
for (let i = 0; i < 14; i++) {
  const y = 1 - ((i + 0.5) / 14) * 1.5,
    r = Math.sqrt(1 - y * y),
    a = i * 2.39996;
  SKY.push([Math.cos(a) * r, y, Math.sin(a) * r]);
}

export function sunFan(sun, spread = 0.05) {
  const u = norm(cross(sun, [0, 1, 0])),
    v = cross(u, sun),
    out = [sun];
  for (let i = 0; i < 4; i++) {
    const a = i * 1.5708 + 0.4,
      c = Math.cos(a) * spread,
      s = Math.sin(a) * spread;
    out.push(norm([sun[0] + u[0] * c + v[0] * s, sun[1] + u[1] * c + v[1] * s, sun[2] + u[2] * c + v[2] * s]));
  }
  return out;
}
export function sunVis(V, p, fan, a = 0.08, b = 6) {
  let s = 0;
  for (const d of fan) s += Math.exp(-V.depth(p[0], p[1], p[2], d, a, b, 1.3));
  return s / fan.length;
}

export function skyVis(V, p, out, a = 0.08, b = 2.5) {
  let s = 0,
    w = 0,
    gx = 0,
    gy = 0,
    gz = 0;
  for (const d of SKY) {
    const k = d[1] > 0 ? 1 + d[1] : 0.5,
      t = Math.exp(-V.depth(p[0], p[1], p[2], d, a, b, 2));
    s += t * k;
    w += k;
    gx += d[0] * t * k;
    gy += d[1] * t * k;
    gz += d[2] * t * k;
  }
  if (out) {
    out[0] = gx / w;
    out[1] = gy / w;
    out[2] = gz / w;
  }
  return s / w;
}
