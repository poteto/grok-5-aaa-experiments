const grow = (a, n) => {
  const b = new a.constructor(n);
  b.set(a);
  return b;
};
export class MeshBuilder {
  constructor(cap = 256) {
    this.cap = cap;
    this.nv = 0;
    this.p = new Float64Array(cap * 3);
    this.n = new Float64Array(cap * 3);
    this.uv = new Float64Array(cap * 2);
    this.uv2 = new Float64Array(cap * 2);
    this.t = new Float64Array(cap * 4);
    this.c = new Float64Array(cap * 4);
    this.groups = new Map();
    this.slot = 'default';
    this.g = null;
    this.hasT = false;
    this.zone = 0;
    this.cav = 0;
    this.seed = 0;
    this.wet = 0;
  }
  get count() {
    return this.nv;
  }
  reserve(n) {
    if (n <= this.cap) return;
    const cap = Math.max(n, this.cap * 2);
    this.cap = cap;
    this.p = grow(this.p, cap * 3);
    this.n = grow(this.n, cap * 3);
    this.uv = grow(this.uv, cap * 2);
    this.uv2 = grow(this.uv2, cap * 2);
    this.t = grow(this.t, cap * 4);
    this.c = grow(this.c, cap * 4);
  }
  group(slot) {
    let g = this.groups.get(slot);
    if (!g) {
      g = { idx: new Uint32Array(768), n: 0 };
      this.groups.set(slot, g);
    }
    return g;
  }
  use(slot) {
    const k = slot.indexOf('|');
    this.zone = k < 0 ? 0 : +slot.slice(k + 1);
    this.slot = k < 0 ? slot : slot.slice(0, k);
    this.g = this.group(this.slot);
    return this;
  }
  v(x, y, h, nx, ny, nh, u = 0, v = 0, u2 = 0, v2 = 0, tan = null, col = null) {
    const i = this.nv;
    if (i === this.cap) this.reserve(i + 1);
    this.nv = i + 1;
    const i2 = i * 2,
      i3 = i * 3,
      i4 = i * 4;
    const l = Math.sqrt(nx * nx + ny * ny + nh * nh) || 1;
    const P = this.p,
      N = this.n,
      T = this.t;
    P[i3] = x;
    P[i3 + 1] = h;
    P[i3 + 2] = -y;
    N[i3] = nx / l;
    N[i3 + 1] = nh / l;
    N[i3 + 2] = -ny / l;
    this.uv[i2] = u;
    this.uv[i2 + 1] = v;
    this.uv2[i2] = u2;
    this.uv2[i2 + 1] = v2;
    if (tan) {
      this.hasT = true;
      const tx = tan[0],
        ty = tan[1],
        tz = tan[2];
      const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
      T[i4] = tx / tl;
      T[i4 + 1] = tz / tl;
      T[i4 + 2] = -ty / tl;
      T[i4 + 3] = tan[3] ?? 1;
    } else {
      T[i4] = 1;
      T[i4 + 3] = 1;
    }
    const C = this.c;
    C[i4] = this.zone;
    C[i4 + 1] = Math.max(this.cav, col ? col[1] : 0);
    C[i4 + 2] = this.seed;
    C[i4 + 3] = Math.max(this.wet, col ? col[3] : 0);
    return i;
  }
  tri(a, b, c) {
    const P = this.p;
    const ax = P[a * 3],
      ay = P[a * 3 + 1],
      az = P[a * 3 + 2];
    const ux = P[b * 3] - ax,
      uy = P[b * 3 + 1] - ay,
      uz = P[b * 3 + 2] - az;
    const vx = P[c * 3] - ax,
      vy = P[c * 3 + 1] - ay,
      vz = P[c * 3 + 2] - az;
    const cx = uy * vz - uz * vy,
      cy = uz * vx - ux * vz,
      cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz < 1e-20) return;
    const g = this.g || (this.g = this.group(this.slot));
    if (g.n + 3 > g.idx.length) g.idx = grow(g.idx, g.idx.length * 2);
    g.idx[g.n] = a;
    g.idx[g.n + 1] = b;
    g.idx[g.n + 2] = c;
    g.n += 3;
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  append(o, xf = null, slotMap = null) {
    const base = this.nv,
      n = o.nv;
    this.reserve(base + n);
    const P = this.p,
      N = this.n,
      T = this.t,
      oP = o.p,
      oN = o.n,
      oT = o.t;
    this.uv.set(o.uv.subarray(0, n * 2), base * 2);
    this.uv2.set(o.uv2.subarray(0, n * 2), base * 2);
    this.c.set(o.c.subarray(0, n * 4), base * 4);
    if (!xf) {
      P.set(oP.subarray(0, n * 3), base * 3);
      N.set(oN.subarray(0, n * 3), base * 3);
      T.set(oT.subarray(0, n * 4), base * 4);
    } else {
      const O = xf.point(0, 0, 0),
        X = xf.dir(1, 0, 0),
        Y = xf.dir(0, 1, 0),
        Z = xf.dir(0, 0, 1);
      const put = (src, dst, si, di, ox, oy, oz) => {
        const x = src[si],
          h = src[si + 1],
          y = -src[si + 2];
        dst[di] = ox + X[0] * x + Y[0] * y + Z[0] * h;
        dst[di + 1] = oz + X[2] * x + Y[2] * y + Z[2] * h;
        dst[di + 2] = -(oy + X[1] * x + Y[1] * y + Z[1] * h);
      };
      for (let i = 0; i < n; i++) {
        const s3 = i * 3,
          d3 = (base + i) * 3,
          s4 = i * 4,
          d4 = (base + i) * 4;
        put(oP, P, s3, d3, O[0], O[1], O[2]);
        put(oN, N, s3, d3, 0, 0, 0);
        put(oT, T, s4, d4, 0, 0, 0);
        T[d4 + 3] = oT[s4 + 3];
      }
    }
    this.nv = base + n;
    if (o.hasT) this.hasT = true;
    const flip = xf && xf.flip;
    for (const [slot, og] of o.groups) {
      const g = this.group(slotMap ? (slotMap[slot] ?? slot) : slot);
      if (g.n + og.n > g.idx.length) g.idx = grow(g.idx, Math.max(g.idx.length * 2, g.n + og.n));
      const src = og.idx,
        dst = g.idx;
      for (let k = 0; k < og.n; k += 3) {
        dst[g.n] = src[k] + base;
        dst[g.n + 1] = src[k + (flip ? 2 : 1)] + base;
        dst[g.n + 2] = src[k + (flip ? 1 : 2)] + base;
        g.n += 3;
      }
    }
    return this;
  }
  clear() {
    this.p = this.n = this.uv = this.uv2 = this.t = this.c = null;
    this.groups = new Map();
    this.cap = this.nv = 0;
  }
  build() {
    const out = {};
    for (const [slot, g] of this.groups) {
      if (!g.n) continue;
      out[slot] = this.extract(g.idx.subarray(0, g.n));
    }
    return out;
  }
  extract(idx) {
    const remap = new Int32Array(this.nv).fill(-1);
    const indices = new Uint32Array(idx.length);
    let n = 0;
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k];
      let j = remap[i];
      if (j < 0) j = remap[i] = n++;
      indices[k] = j;
    }
    const positions = new Float32Array(n * 3),
      normals = new Float32Array(n * 3);
    const uvs = new Float32Array(n * 2),
      uvs2 = new Float32Array(n * 2);
    const tangents = new Float32Array(n * 4),
      colors = new Float32Array(n * 4);
    const { p, n: nn, uv, uv2, t, c } = this;
    for (let i = 0; i < this.nv; i++) {
      const j = remap[i];
      if (j < 0) continue;
      let a = i * 3,
        b = j * 3;
      positions[b] = p[a];
      positions[b + 1] = p[a + 1];
      positions[b + 2] = p[a + 2];
      normals[b] = nn[a];
      normals[b + 1] = nn[a + 1];
      normals[b + 2] = nn[a + 2];
      a = i * 2;
      b = j * 2;
      uvs[b] = uv[a];
      uvs[b + 1] = uv[a + 1];
      uvs2[b] = uv2[a];
      uvs2[b + 1] = uv2[a + 1];
      a = i * 4;
      b = j * 4;
      tangents[b] = t[a];
      tangents[b + 1] = t[a + 1];
      tangents[b + 2] = t[a + 2];
      tangents[b + 3] = t[a + 3];
      colors[b] = c[a];
      colors[b + 1] = c[a + 1];
      colors[b + 2] = c[a + 2];
      colors[b + 3] = c[a + 3];
    }
    const mesh = { positions, normals, uvs, tangents, masks: colors, indices };
    return mesh;
  }
}
export function xf2(tx = 0, ty = 0, th = 0, ang = 0) {
  const c = Math.cos(ang),
    s = Math.sin(ang);
  return {
    point: (x, y, h) => [tx + c * x - s * y, ty + s * x + c * y, th + h],
    dir: (x, y, h) => [c * x - s * y, s * x + c * y, h],
  };
}
export function xf3(m, t = [0, 0, 0]) {
  const det =
    m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
  const dir = (x, y, h) => [
    m[0] * x + m[1] * y + m[2] * h,
    m[3] * x + m[4] * y + m[5] * h,
    m[6] * x + m[7] * y + m[8] * h,
  ];
  return {
    point: (x, y, h) => {
      const d = dir(x, y, h);
      return [d[0] + t[0], d[1] + t[1], d[2] + t[2]];
    },
    dir,
    flip: det < 0,
  };
}
export function xfAxis(d, t = [0, 0, 0], spin = 0) {
  const l = Math.hypot(d[0], d[1], d[2]);
  const z = [d[0] / l, d[1] / l, d[2] / l];
  let a = Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let x = [a[1] * z[2] - a[2] * z[1], a[2] * z[0] - a[0] * z[2], a[0] * z[1] - a[1] * z[0]];
  const xl = Math.hypot(...x);
  x = x.map((v) => v / xl);
  let y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const c = Math.cos(spin),
    s = Math.sin(spin);
  const x2 = x.map((v, i) => v * c + y[i] * s),
    y2 = y.map((v, i) => v * c - x[i] * s);
  return xf3([x2[0], y2[0], z[0], x2[1], y2[1], z[1], x2[2], y2[2], z[2]], t);
}
