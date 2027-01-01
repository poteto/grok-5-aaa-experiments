export const MAT = {
  ROCK: 0,
  GRANITE: 1,
  DRESSED: 2,
  MORTAR: 3,
  IRON: 4,
  PAINTED: 5,
  BRONZE: 6,
  WOOD: 7,
  SLATE: 8,
  TURF: 9,
  GRASS: 10,
  GLASS: 11,
  LENS: 12,
  WINDOW: 13,
  ROPE: 14,
  WEED: 15,
};
export const VLAYOUT = {
  arrayStride: 32,
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
    { shaderLocation: 2, offset: 16, format: 'float32x2' },
    { shaderLocation: 3, offset: 24, format: 'unorm8x4' },
    { shaderLocation: 4, offset: 28, format: 'unorm8x4' },
  ],
};
export const ILAYOUT = {
  arrayStride: 64,
  stepMode: 'instance',
  attributes: [0, 1, 2, 3].map((i) => ({ shaderLocation: 5 + i, offset: i * 16, format: 'float32x4' })),
};

const u8 = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);
const s8 = (x) => Math.round(Math.max(-1, Math.min(1, x)) * 127);

export class Geo {
  constructor(cap = 4096) {
    this.nv = 0;
    this.ni = 0;
    this._alloc(cap);
    this.idx = new Uint32Array(cap * 6);
    this.mat = 1;
    this.seed = 0.5;
    this.wear = 0.3;
    this.cavity = 0;
    this.ao = 1;
    this.sway = 0;
    this.tint = [1, 1, 1];
    this.xf = null;
    this._pack();
  }
  _alloc(cap) {
    const buf = new ArrayBuffer(cap * 32);
    if (this.buf) new Uint8Array(buf).set(new Uint8Array(this.buf, 0, this.nv * 32));
    this.buf = buf;
    this.cap = cap;
    this.f = new Float32Array(buf);
    this.u = new Uint32Array(buf);
    this.b = new Uint8Array(buf);
    this.s = new Int8Array(buf);
  }
  set(mat, o = {}) {
    this.mat = mat;
    this.seed = o.seed ?? 0.5;
    this.wear = o.wear ?? 0.3;
    this.cavity = o.cavity ?? 0;
    this.ao = o.ao ?? 1;
    this.sway = o.sway ?? 0;
    this.tint = o.tint ?? [1, 1, 1];
    return this._pack();
  }
  _pack() {
    const t = this.tint;
    this.p0 = (this.mat | (u8(this.seed) << 8) | (u8(this.wear) << 16) | (u8(this.cavity) << 24)) >>> 0;
    this.p1 = (u8(t[0] / 2) | (u8(t[1] / 2) << 8) | (u8(t[2] / 2) << 16) | (u8(this.ao) << 24)) >>> 0;
    return this;
  }
  v(x, y, z, nx, ny, nz, u = 0, w = 0) {
    if (this.nv === this.cap) this._alloc(this.cap * 2);
    const m = this.xf;
    if (m) {
      const X = m[0] * x + m[1] * y + m[2] * z + m[3],
        Y = m[4] * x + m[5] * y + m[6] * z + m[7],
        Z = m[8] * x + m[9] * y + m[10] * z + m[11];
      const A = m[0] * nx + m[1] * ny + m[2] * nz,
        B = m[4] * nx + m[5] * ny + m[6] * nz,
        C = m[8] * nx + m[9] * ny + m[10] * nz;
      x = X;
      y = Y;
      z = Z;
      nx = A;
      ny = B;
      nz = C;
    }
    const l = Math.hypot(nx, ny, nz) || 1,
      i = this.nv++,
      o = i * 8,
      q = i * 32 + 12;
    this.f[o] = x;
    this.f[o + 1] = y;
    this.f[o + 2] = z;
    this.f[o + 4] = u;
    this.f[o + 5] = w;
    this.s[q] = s8(nx / l);
    this.s[q + 1] = s8(ny / l);
    this.s[q + 2] = s8(nz / l);
    this.s[q + 3] = s8(this.sway);
    this.u[o + 6] = this.p0;
    this.u[o + 7] = this.p1;
    return i;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.idx.length) {
      const n = new Uint32Array(this.idx.length * 2);
      n.set(this.idx);
      this.idx = n;
    }
    this.idx[this.ni++] = a;
    this.idx[this.ni++] = b;
    this.idx[this.ni++] = c;
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  face(p, q, r, s) {
    const ax = q[0] - p[0],
      ay = q[1] - p[1],
      az = q[2] - p[2],
      bx = r[0] - p[0],
      by = r[1] - p[1],
      bz = r[2] - p[2];
    const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    const lu = Math.hypot(ax, ay, az),
      lv = Math.hypot(s[0] - p[0], s[1] - p[1], s[2] - p[2]);
    this.quad(
      this.v(...p, ...n, 0, 0),
      this.v(...q, ...n, lu, 0),
      this.v(...r, ...n, lu, lv),
      this.v(...s, ...n, 0, lv),
    );
  }
  box(x0, y0, z0, x1, y1, z1) {
    const P = (i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0];
    this.face(P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1));
    this.face(P(1, 0, 0), P(0, 0, 0), P(0, 1, 0), P(1, 1, 0));
    this.face(P(1, 0, 1), P(1, 0, 0), P(1, 1, 0), P(1, 1, 1));
    this.face(P(0, 0, 0), P(0, 0, 1), P(0, 1, 1), P(0, 1, 0));
    this.face(P(0, 1, 1), P(1, 1, 1), P(1, 1, 0), P(0, 1, 0));
    this.face(P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1));
  }
  lathe(cx, cz, prof, seg = 32) {
    const base = this.nv;
    for (let j = 0; j < prof.length; j++) {
      const a = prof[Math.max(0, j - 1)],
        b = prof[Math.min(prof.length - 1, j + 1)],
        dr = b[0] - a[0],
        dy = b[1] - a[1];
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * Math.PI * 2,
          c = Math.cos(t),
          s = Math.sin(t),
          [r, y] = prof[j];
        this.v(cx + c * r, y, cz + s * r, c * dy, -dr, s * dy, t * r, y);
      }
    }
    for (let j = 0; j < prof.length - 1; j++)
      for (let i = 0; i < seg; i++) {
        const k = base + j * (seg + 1) + i;
        this.quad(k, k + seg + 1, k + seg + 2, k + 1);
      }
  }
  tube(p, q, r0, r1 = r0, seg = 8) {
    let d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const L = Math.hypot(...d) || 1;
    d = d.map((x) => x / L);
    const h = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let a = [d[1] * h[2] - d[2] * h[1], d[2] * h[0] - d[0] * h[2], d[0] * h[1] - d[1] * h[0]];
    const la = Math.hypot(...a);
    a = a.map((x) => x / la);
    const b = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]],
      base = this.nv;
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2,
        c = Math.cos(t),
        s = Math.sin(t),
        n = [0, 1, 2].map((k) => a[k] * c + b[k] * s);
      this.v(p[0] + n[0] * r0, p[1] + n[1] * r0, p[2] + n[2] * r0, ...n, t * r0, 0);
      this.v(q[0] + n[0] * r1, q[1] + n[1] * r1, q[2] + n[2] * r1, ...n, t * r0, L);
    }
    for (let i = 0; i < seg; i++) {
      const k = base + i * 2;
      this.quad(k, k + 2, k + 3, k + 1);
    }
  }
  get tris() {
    return this.ni / 3;
  }
  bounds() {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < this.nv; i++)
      for (let k = 0; k < 3; k++) {
        const x = this.f[i * 8 + k];
        if (x < lo[k]) lo[k] = x;
        if (x > hi[k]) hi[k] = x;
      }
    return [lo, hi];
  }
}

export const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export function xform(t, yaw = 0, s = 1) {
  const [sx, sy, sz] = Array.isArray(s) ? s : [s, s, s],
    c = Math.cos(yaw),
    n = Math.sin(yaw);
  return [c * sx, 0, n * sz, t[0], 0, sy, 0, t[1], -n * sx, 0, c * sz, t[2]];
}

export class World {
  constructor() {
    this.meshes = [];
    this.lights = [];
    this.emitters = [];
    this.info = {};
  }
  add(geo, flags = {}) {
    if (geo.ni) this.meshes.push({ geo, inst: null, ...flags });
    return this;
  }
  addInstanced(geo, list, flags = {}) {
    if (!geo.ni || !list.length) return this;
    const a = new Float32Array(list.length * 16);
    list.forEach((o, i) => {
      a.set(o.m || IDENT, i * 16);
      a.set([o.seed ?? -1, o.wear ?? -1, o.sway ?? 0, o.spin ?? 0], i * 16 + 12);
    });
    this.meshes.push({ geo, inst: a, ...flags });
    return this;
  }
  light(pos, color = [1, 0.6, 0.3], power = 1, radius = 12) {
    this.lights.push({ pos, color, power, radius });
  }
  emitter(e) {
    this.emitters.push(e);
  }
  merge(o) {
    this.meshes.push(...o.meshes);
    this.lights.push(...o.lights);
    this.emitters.push(...o.emitters);
    Object.assign(this.info, o.info);
    return this;
  }
  get tris() {
    return this.meshes.reduce((s, m) => s + m.geo.tris * (m.inst ? m.inst.length / 16 : 1), 0);
  }
}

export function rasterHeights(world, base, n = 512, ext = 128) {
  const h = new Float32Array(n * n),
    k = n / (2 * ext);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = base((i + 0.5) / k - ext, (j + 0.5) / k - ext);
  const put = (x, y, z) => {
    const i = Math.floor((x + ext) * k),
      j = Math.floor((z + ext) * k);
    if (i >= 0 && j >= 0 && i < n && j < n && y > h[j * n + i]) h[j * n + i] = y;
  };
  for (const m of world.meshes) {
    if (m.noHeight) continue;
    const { f, idx, ni, nv } = m.geo,
      cnt = m.inst ? m.inst.length / 16 : 1,
      P = new Float32Array(nv * 3);
    for (let q = 0; q < cnt; q++) {
      const T = m.inst ? m.inst.subarray(q * 16, q * 16 + 12) : IDENT;
      for (let i = 0; i < nv; i++) {
        const x = f[i * 8],
          y = f[i * 8 + 1],
          z = f[i * 8 + 2];
        P[i * 3] = T[0] * x + T[1] * y + T[2] * z + T[3];
        P[i * 3 + 1] = T[4] * x + T[5] * y + T[6] * z + T[7];
        P[i * 3 + 2] = T[8] * x + T[9] * y + T[10] * z + T[11];
        put(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      }
      for (let t = 0; t < ni; t += 3) {
        const a = idx[t] * 3,
          b = idx[t + 1] * 3,
          c = idx[t + 2] * 3;
        const L =
          Math.max(
            Math.abs(P[a] - P[b]),
            Math.abs(P[a + 2] - P[b + 2]),
            Math.abs(P[a] - P[c]),
            Math.abs(P[a + 2] - P[c + 2]),
            Math.abs(P[b] - P[c]),
            Math.abs(P[b + 2] - P[c + 2]),
          ) * k;
        if (L < 1) continue;
        const N = Math.min(200, Math.ceil(L));
        for (let i = 0; i <= N; i++)
          for (let j = 0; j <= N - i; j++) {
            const u = i / N,
              v = j / N;
            put(
              P[a] + (P[b] - P[a]) * u + (P[c] - P[a]) * v,
              P[a + 1] + (P[b + 1] - P[a + 1]) * u + (P[c + 1] - P[a + 1]) * v,
              P[a + 2] + (P[b + 2] - P[a + 2]) * u + (P[c + 2] - P[a + 2]) * v,
            );
          }
      }
    }
  }
  return {
    n,
    ext,
    data: h,
    at(x, z) {
      const i = Math.floor((x + ext) * k),
        j = Math.floor((z + ext) * k);
      return i >= 0 && j >= 0 && i < n && j < n ? h[j * n + i] : base(x, z);
    },
  };
}
