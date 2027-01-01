export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function frame(f = [0, 0, 1], u = [0, 1, 0]) {
  f = norm(f);
  let r = cross(f, u);
  if (Math.hypot(...r) < 1e-6) r = cross(f, Math.abs(f[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]);
  r = norm(r);
  return { f, u: cross(r, f), r };
}

export function makeShape(d) {
  const s = {
    kind: 0,
    cx: 0,
    cy: 0,
    cz: 0,
    rx: 1,
    ry: 0,
    rz: 0,
    ux: 0,
    uy: 1,
    uz: 0,
    fx: 0,
    fy: 0,
    fz: 1,
    hr: 0.1,
    hu: 0.1,
    hf: 0,
    round: 0,
    bound: 0.1,
    shape: 'capsule',
  };
  let c = d.center || [0, 0, 0];
  if (d.shape === 'sphere' || d.shape === undefined) {
    s.shape = 'capsule';
    s.hr = s.hu = d.radius;
    s.hf = 0;
    setFrame(s, c, d.forward || [0, 0, 1], d.up || [0, 1, 0]);
  } else if (d.shape === 'capsule') {
    s.hr = s.hu = d.radius;
    if (d.end) {
      const a = [d.end[0] - c[0], d.end[1] - c[1], d.end[2] - c[2]];
      s.hf = 0.5 * Math.hypot(...a);
      setFrame(s, [c[0] + a[0] / 2, c[1] + a[1] / 2, c[2] + a[2] / 2], a, [0, 1, 0]);
    } else {
      s.hf = Math.max(0, (d.length ?? 2 * d.radius) / 2 - d.radius);
      setFrame(s, c, d.forward || [0, 0, 1], d.up || [0, 1, 0]);
    }
  } else if (d.shape === 'wing') {
    s.kind = 2;
    s.shape = 'wing';
    s.hu = Math.max(0.002, (d.thickness ?? 0.12 * d.chord) / 2);
    s.hr = d.span / 2;
    s.hf = d.chord / 2;
    s.round = Math.min(s.hu, s.hr, s.hf);
    setFrame(s, c, d.forward || [0, 0, 1], d.up || [0, 1, 0]);
  } else {
    s.kind = d.shape === 'box' ? 2 : 1;
    s.shape = d.shape === 'box' ? 'box' : 'ellipsoid';
    [s.hr, s.hu, s.hf] = d.radii;
    s.round = Math.min(d.round ?? 0, s.hr, s.hu, s.hf);
    setFrame(s, c, d.forward || [0, 0, 1], d.up || [0, 1, 0]);
  }
  s.bound = s.kind === 0 ? s.hf + s.hr : s.kind === 1 ? Math.max(s.hr, s.hu, s.hf) : Math.hypot(s.hr, s.hu, s.hf);
  return s;
}

export function setFrame(s, c, f0, u0) {
  const { f, u, r } = frame(f0, u0);
  s.cx = c[0];
  s.cy = c[1];
  s.cz = c[2];
  s.fx = f[0];
  s.fy = f[1];
  s.fz = f[2];
  s.ux = u[0];
  s.uy = u[1];
  s.uz = u[2];
  s.rx = r[0];
  s.ry = r[1];
  s.rz = r[2];
}

export function shapeDist(s, x, y, z, out) {
  x -= s.cx;
  y -= s.cy;
  z -= s.cz;
  let o0, o1, o2, d;
  if (s.kind === 0) {
    let t = x * s.fx + y * s.fy + z * s.fz;
    t = t > s.hf ? s.hf : t < -s.hf ? -s.hf : t;
    o0 = x - s.fx * t;
    o1 = y - s.fy * t;
    o2 = z - s.fz * t;
    const l = Math.sqrt(o0 * o0 + o1 * o1 + o2 * o2);
    d = l - s.hr;
    if (out) {
      if (l > 1e-9) {
        out[0] = o0 / l;
        out[1] = o1 / l;
        out[2] = o2 / l;
      } else {
        out[0] = s.ux;
        out[1] = s.uy;
        out[2] = s.uz;
      }
    }
    return d;
  }
  const a = x * s.rx + y * s.ry + z * s.rz,
    b = x * s.ux + y * s.uy + z * s.uz,
    c = x * s.fx + y * s.fy + z * s.fz;
  if (s.kind === 1) {
    const ia = 1 / s.hr,
      ib = 1 / s.hu,
      ic = 1 / s.hf;
    const k0 = Math.sqrt(a * a * ia * ia + b * b * ib * ib + c * c * ic * ic);
    if (k0 < 1e-6) {
      d = -Math.min(s.hr, s.hu, s.hf);
      o0 = 0;
      o1 = 1;
      o2 = 0;
    } else {
      o0 = a * ia * ia;
      o1 = b * ib * ib;
      o2 = c * ic * ic;
      const k1 = Math.sqrt(o0 * o0 + o1 * o1 + o2 * o2);
      d = (k0 * (k0 - 1)) / k1;
      o0 /= k1;
      o1 /= k1;
      o2 /= k1;
    }
  } else {
    const R = s.round;
    const qa = Math.abs(a) - (s.hr - R),
      qb = Math.abs(b) - (s.hu - R),
      qc = Math.abs(c) - (s.hf - R);
    const sa = a < 0 ? -1 : 1,
      sb = b < 0 ? -1 : 1,
      sc = c < 0 ? -1 : 1;
    const pa = qa > 0 ? qa : 0,
      pb = qb > 0 ? qb : 0,
      pc = qc > 0 ? qc : 0;
    const l = Math.sqrt(pa * pa + pb * pb + pc * pc);
    if (l > 1e-9) {
      d = l - R;
      o0 = (sa * pa) / l;
      o1 = (sb * pb) / l;
      o2 = (sc * pc) / l;
    } else if (qa >= qb && qa >= qc) {
      d = qa - R;
      o0 = sa;
      o1 = 0;
      o2 = 0;
    } else if (qb >= qc) {
      d = qb - R;
      o0 = 0;
      o1 = sb;
      o2 = 0;
    } else {
      d = qc - R;
      o0 = 0;
      o1 = 0;
      o2 = sc;
    }
  }
  if (out) {
    out[0] = s.rx * o0 + s.ux * o1 + s.fx * o2;
    out[1] = s.ry * o0 + s.uy * o1 + s.fy * o2;
    out[2] = s.rz * o0 + s.uz * o1 + s.fz * o2;
  }
  return d;
}

export class StaticWorld {
  constructor(bounds) {
    this.bounds = bounds;
    this.shapes = [];
    this.fields = [];
    this.hf = null;
    this.floor = -1e6;
    this._n = [0, 0, 0];
    this.grid = null;
  }
  addHeightfield(h) {
    this.hf = { ...h, x0: h.origin[0], z0: h.origin[1], ix: (h.nx - 1) / h.size[0], iz: (h.nz - 1) / h.size[1] };
    let mx = -1e9;
    for (let i = 0; i < h.heights.length; i++) mx = Math.max(mx, h.heights[i]);
    this.hf.max = mx;
  }
  _bil(A, x, z) {
    const h = this.hf;
    let fx = (x - h.x0) * h.ix,
      fz = (z - h.z0) * h.iz;
    fx = fx < 0 ? 0 : fx > h.nx - 1.000001 ? h.nx - 1.000001 : fx;
    fz = fz < 0 ? 0 : fz > h.nz - 1.000001 ? h.nz - 1.000001 : fz;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * h.nx + i;
    const a = A[k] + (A[k + 1] - A[k]) * u,
      b = A[k + h.nx] + (A[k + h.nx + 1] - A[k + h.nx]) * u;
    return a + (b - a) * v;
  }
  ground(x, z) {
    return this.hf ? this._bil(this.hf.heights, x, z) : this.bounds ? this.bounds.min[1] : 0;
  }
  sandAt(x, z) {
    const h = this.hf;
    if (!h) return 0;
    if (x < h.x0 || z < h.z0 || x > h.x0 + h.size[0] || z > h.z0 + h.size[1]) return 0;
    const s = h.sand ? this._bil(h.sand, x, z) : 1;
    if (s <= 0) return 0;
    if ((this.shapes.length || this.fields.length) && this.dist(x, this.ground(x, z) + 0.05, z, true) < 0) return 0;
    return s;
  }
  _field(F, x, y, z) {
    let fx = (x - F.ox) * F.inv,
      fy = (y - F.oy) * F.inv,
      fz = (z - F.oz) * F.inv;
    const cx = Math.min(F.nx - 1.000001, Math.max(0, fx)),
      cy = Math.min(F.ny - 1.000001, Math.max(0, fy)),
      cz = Math.min(F.nz - 1.000001, Math.max(0, fz));
    const i = cx | 0,
      j = cy | 0,
      k = cz | 0,
      u = cx - i,
      v = cy - j,
      w = cz - k,
      A = F.sdf,
      sy = F.nx,
      sz = F.nx * F.ny;
    const q = (k * F.ny + j) * F.nx + i;
    const a0 = A[q] + (A[q + 1] - A[q]) * u,
      a1 = A[q + sy] + (A[q + sy + 1] - A[q + sy]) * u;
    const b0 = A[q + sz] + (A[q + sz + 1] - A[q + sz]) * u,
      b1 = A[q + sz + sy] + (A[q + sz + sy + 1] - A[q + sz + sy]) * u;
    const d0 = a0 + (a1 - a0) * v,
      d1 = b0 + (b1 - b0) * v,
      d = d0 + (d1 - d0) * w;
    const ex = fx - cx,
      ey = fy - cy,
      ez = fz - cz;
    return ex || ey || ez ? Math.max(d, 0) + Math.sqrt(ex * ex + ey * ey + ez * ez) * F.cell : d;
  }
  addField(f) {
    this.fields.push({
      ox: f.origin[0],
      oy: f.origin[1],
      oz: f.origin[2],
      cell: f.cell,
      inv: 1 / f.cell,
      nx: f.dims[0],
      ny: f.dims[1],
      nz: f.dims[2],
      sdf: f.sdf,
    });
  }
  dist(x, y, z, skipGround = false) {
    let d = 1e6;
    const h = this.hf;
    if (!skipGround) {
      if (h) {
        d = y - this._bil(h.heights, x, z);
        if (d < 1.0 && d > -1.0) {
          const e = 0.5 / h.ix;
          const gx = (this._bil(h.heights, x + e, z) - this._bil(h.heights, x - e, z)) / (2 * e);
          const gz = (this._bil(h.heights, x, z + e) - this._bil(h.heights, x, z - e)) / (2 * e);
          d /= Math.sqrt(1 + gx * gx + gz * gz);
        }
      } else d = y - this.floor;
    }
    const sh = this.shapes;
    for (let i = 0; i < sh.length; i++) {
      const s = sh[i],
        dx = x - s.cx,
        dy = y - s.cy,
        dz = z - s.cz,
        l = Math.sqrt(dx * dx + dy * dy + dz * dz) - s.bound;
      if (l < d) {
        const e = shapeDist(s, x, y, z, null);
        if (e < d) d = e;
      }
    }
    for (let i = 0; i < this.fields.length; i++) {
      const e = this._field(this.fields[i], x, y, z);
      if (e < d) d = e;
    }
    return d;
  }
  near(x, y, z, R) {
    const list = this.shapes.filter((s) => Math.hypot(x - s.cx, y - s.cy, z - s.cz) < s.bound + R);
    const fields = this.fields.filter((F) => this._field(F, x, y, z) < R + 2 * F.cell + 0.2);
    const g = this.dist(x, y, z);
    return { list, fields, any: list.length > 0 || fields.length > 0 || g < R + 0.3 };
  }
  normal(x, y, z, out) {
    const d = this.dist(x, y, z),
      e = 0.004;
    const a = this.dist(x + e, y - e, z - e),
      b = this.dist(x - e, y - e, z + e),
      c = this.dist(x - e, y + e, z - e),
      f = this.dist(x + e, y + e, z + e);
    let nx = a - b - c + f,
      ny = -a - b + c + f,
      nz = -a + b - c + f;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 1e-12) {
      out[0] = 0;
      out[1] = 1;
      out[2] = 0;
    } else {
      out[0] = nx / l;
      out[1] = ny / l;
      out[2] = nz / l;
    }
    return d;
  }
}
