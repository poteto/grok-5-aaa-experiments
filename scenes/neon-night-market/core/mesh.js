export const VF = 16;

export function rng(seed = 1) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 8; i++) f();
  f.r = (a, b) => a + (b - a) * f();
  f.i = (n) => Math.floor(f() * n);
  f.pick = (a) => a[Math.floor(f() * a.length)];
  return f;
}
export const hex = (h) => {
  const n = parseInt(h.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
};
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const I34 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export function m34mul(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 4; c++)
      o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
  return o;
}

export function trs(p = [0, 0, 0], ry = 0, rx = 0, rz = 0, s = 1) {
  const [sx, sy, sz] = typeof s === 'number' ? [s, s, s] : s;
  const cy = Math.cos(ry),
    ny = Math.sin(ry),
    cx = Math.cos(rx),
    nx = Math.sin(rx),
    cz = Math.cos(rz),
    nz = Math.sin(rz);
  const Y = [cy, 0, ny, 0, 0, 1, 0, 0, -ny, 0, cy, 0],
    X = [1, 0, 0, 0, 0, cx, -nx, 0, 0, nx, cx, 0],
    Z = [cz, -nz, 0, 0, nz, cz, 0, 0, 0, 0, 1, 0];
  const m = m34mul(m34mul(Y, X), Z);
  for (let r = 0; r < 3; r++) {
    m[r * 4] *= sx;
    m[r * 4 + 1] *= sy;
    m[r * 4 + 2] *= sz;
    m[r * 4 + 3] = p[r];
  }
  return m;
}
export const xf = (m, p) => [
  m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
  m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
  m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
];

export class Mesh {
  constructor(cap = 4096) {
    this.v = new Float32Array(cap * VF);
    this.idx = new Uint32Array(cap * 6);
    this.nv = 0;
    this.ni = 0;
    this.m = I34;
    this.stack = [];
    this.col = [0.5, 0.5, 0.5];
    this.mat = 0;
    this.wear = 0.3;
    this.wet = 0;
    this.aux = 0;
    this.uvOff = [0, 0];
  }
  s(mat, col = this.col, o = {}) {
    this.mat = typeof mat === 'string' ? matId(mat) : mat;
    this.col = typeof col === 'string' ? hex(col) : col;
    this.wear = o.wear ?? 0.3;
    this.wet = o.wet ?? 0;
    this.aux = o.aux ?? 0;
    return this;
  }
  push(m) {
    this.stack.push(this.m);
    this.m = m34mul(this.m, m);
    return this;
  }
  at(p, ry = 0, rx = 0, rz = 0, s = 1) {
    return this.push(trs(p, ry, rx, rz, s));
  }
  pop() {
    this.m = this.stack.pop();
    return this;
  }
  vert(x, y, z, nx, ny, nz, u = 0, w = 0) {
    if ((this.nv + 1) * VF > this.v.length) {
      const n = new Float32Array(this.v.length * 2);
      n.set(this.v);
      this.v = n;
    }
    const m = this.m,
      v = this.v,
      o = this.nv * VF;
    v[o] = m[0] * x + m[1] * y + m[2] * z + m[3];
    v[o + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
    v[o + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
    let a = m[0] * nx + m[1] * ny + m[2] * nz,
      b = m[4] * nx + m[5] * ny + m[6] * nz,
      c = m[8] * nx + m[9] * ny + m[10] * nz;
    const l = Math.hypot(a, b, c) || 1;
    v[o + 3] = a / l;
    v[o + 4] = b / l;
    v[o + 5] = c / l;
    v[o + 6] = u + this.uvOff[0];
    v[o + 7] = w + this.uvOff[1];
    v[o + 8] = this.col[0];
    v[o + 9] = this.col[1];
    v[o + 10] = this.col[2];
    v[o + 11] = this.mat;
    v[o + 12] = this.wear;
    v[o + 13] = this.wet;
    v[o + 14] = this.aux;
    v[o + 15] = 1;
    return this.nv++;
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
  quadI(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  quad(a, b, c, d, uv) {
    const n = norm(cross(sub(b, a), sub(d, a)));
    const lu = len(sub(b, a)),
      lv = len(sub(d, a));
    uv = uv || [
      [0, 0],
      [lu, 0],
      [lu, lv],
      [0, lv],
    ];
    const i = [a, b, c, d].map((p, k) => this.vert(p[0], p[1], p[2], n[0], n[1], n[2], uv[k][0], uv[k][1]));
    this.quadI(i[0], i[1], i[2], i[3]);
  }
  box(x0, y0, z0, x1, y1, z1, r = 0) {
    if (r > 0) return this.rbox(x0, y0, z0, x1, y1, z1, r);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  }
  cbox(cx, cy, cz, sx, sy, sz, r = 0) {
    this.box(cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2, r);
  }
  rbox(x0, y0, z0, x1, y1, z1, r) {
    const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
      h = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
    r = Math.min(r, h[0] * 0.95, h[1] * 0.95, h[2] * 0.95);
    const k = 0.4142;
    const st = (H) => [-H, -H + r * (1 - k), -H + r, H - r, H - r * (1 - k), H];
    for (let ax = 0; ax < 3; ax++)
      for (const sg of [1, -1]) {
        const ua = (ax + 1) % 3,
          va = (ax + 2) % 3,
          U = st(h[ua]),
          V = st(h[va]),
          base = this.nv;
        for (let j = 0; j < 6; j++)
          for (let i = 0; i < 6; i++) {
            const p = [0, 0, 0];
            p[ax] = sg * h[ax];
            p[ua] = U[i];
            p[va] = V[j];
            const q = p.map((e, t) => clamp(e, -h[t] + r, h[t] - r)),
              n = norm(sub(p, q));
            this.vert(
              c[0] + q[0] + n[0] * r,
              c[1] + q[1] + n[1] * r,
              c[2] + q[2] + n[2] * r,
              n[0],
              n[1],
              n[2],
              U[i] + h[ua],
              V[j] + h[va],
            );
          }
        for (let j = 0; j < 5; j++)
          for (let i = 0; i < 5; i++) {
            const a = base + j * 6 + i;
            if (sg > 0) this.quadI(a, a + 1, a + 7, a + 6);
            else this.quadI(a, a + 6, a + 7, a + 1);
          }
      }
  }
  grid(nu, nv, fn, su = 1, sv = 1, wrapU = false) {
    const P = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(fn(i / nu, j / nv));
    const g = (i, j) => {
      if (wrapU) i = (i + nu) % nu;
      else i = clamp(i, 0, nu);
      return P[clamp(j, 0, nv) * (nu + 1) + i];
    };
    const base = this.nv;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const p = g(i, j);
        let n = cross(sub(g(i + 1, j), g(i - 1, j)), sub(g(i, j + 1), g(i, j - 1)));
        if (len(n) < 1e-12) {
          const jj = j === 0 ? 1 : j - 1;
          n = cross(sub(g(i + 1, jj), g(i - 1, jj)), sub(g(i, j + 1), g(i, j - 1)));
        }
        n = norm(n);
        this.vert(p[0], p[1], p[2], n[0], n[1], n[2], (i / nu) * su, (j / nv) * sv);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i;
        this.quadI(a, a + 1, a + nu + 2, a + nu + 1);
      }
  }
  lathe(prof, seg = 20, cx = 0, cy = 0, cz = 0) {
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        const L = [0];
        for (let k = 1; k < run.length; k++)
          L.push(L[k - 1] + Math.hypot(run[k][0] - run[k - 1][0], run[k][1] - run[k - 1][1]));
        const base = this.nv,
          n = run.length,
          R = Math.max(...run.map((q) => q[0]));
        for (let k = 0; k < n; k++) {
          const a = run[Math.max(0, k - 1)],
            b = run[Math.min(n - 1, k + 1)];
          let nr = b[1] - a[1],
            ny = -(b[0] - a[0]);
          const l = Math.hypot(nr, ny) || 1;
          nr /= l;
          ny /= l;
          for (let i = 0; i <= seg; i++) {
            const t = (i / seg) * Math.PI * 2,
              c = Math.cos(t),
              s = Math.sin(t);
            this.vert(
              cx + run[k][0] * c,
              cy + run[k][1],
              cz - run[k][0] * s,
              nr * c,
              ny,
              -nr * s,
              (i / seg) * 6.2832 * R,
              L[k],
            );
          }
        }
        for (let k = 0; k < n - 1; k++)
          for (let i = 0; i < seg; i++) {
            const a = base + k * (seg + 1) + i;
            this.quadI(a, a + 1, a + seg + 2, a + seg + 1);
          }
      }
      run = [];
    };
    for (const q of prof) {
      const l = run[run.length - 1];
      if (l && l[0] === q[0] && l[1] === q[1]) flush();
      run.push(q);
    }
    flush();
  }
  cyl(x, y, z, r, h, seg = 16, r2 = r) {
    this.lathe(
      [
        [0, 0],
        [r, 0],
        [r, 0],
        [r2, h],
        [r2, h],
        [0, h],
      ],
      seg,
      x,
      y,
      z,
    );
  }
  sphere(x, y, z, rx, ry = rx, rz = rx, seg = 12) {
    this.grid(
      seg,
      Math.max(4, seg >> 1),
      (u, v) => {
        const t = u * 6.283185,
          p = (v - 0.5) * Math.PI;
        return [x + rx * Math.cos(p) * Math.cos(t), y + ry * Math.sin(p), z - rz * Math.cos(p) * Math.sin(t)];
      },
      6.28 * rx,
      3.14 * ry,
      true,
    );
  }
  tube(pts, r, seg = 8, caps = false) {
    const n = pts.length;
    if (n < 2) return;
    const T = pts.map((p, i) => norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])));
    let N = norm(cross(T[0], Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const base = this.nv;
    let L = 0;
    for (let i = 0; i < n; i++) {
      if (i) L += len(sub(pts[i], pts[i - 1]));
      const t = T[i];
      N = norm(sub(N, mul(t, dot(N, t))));
      const B = cross(t, N);
      const rr = typeof r === 'function' ? r(i / (n - 1)) : r;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * 6.283185,
          c = Math.cos(a),
          s = Math.sin(a),
          d = [N[0] * c + B[0] * s, N[1] * c + B[1] * s, N[2] * c + B[2] * s];
        this.vert(pts[i][0] + d[0] * rr, pts[i][1] + d[1] * rr, pts[i][2] + d[2] * rr, d[0], d[1], d[2], a * rr, L);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < seg; k++) {
        const a = base + i * (seg + 1) + k;
        this.quadI(a, a + 1, a + seg + 2, a + seg + 1);
      }
    if (caps)
      for (const e of [0, n - 1]) {
        const t = mul(T[e], e ? 1 : -1),
          o = (base + e * (seg + 1)) * VF,
          c = this.vert(pts[e][0], pts[e][1], pts[e][2], t[0], t[1], t[2]);
        const c0 = this.nv;
        for (let k = 0; k <= seg; k++) {
          const q = o + k * VF;
          const w = this.vert(0, 0, 0, t[0], t[1], t[2]) * VF;
          this.v[w] = this.v[q];
          this.v[w + 1] = this.v[q + 1];
          this.v[w + 2] = this.v[q + 2];
        }
        for (let k = 0; k < seg; k++) e ? this.tri(c, c0 + k, c0 + k + 1) : this.tri(c, c0 + k + 1, c0 + k);
      }
  }
  rod(a, b, r, seg = 8) {
    this.tube([a, b], r, seg, true);
  }
  append(o) {
    const base = this.nv,
      sv = [this.col, this.mat, this.wear, this.wet, this.aux, this.uvOff];
    this.uvOff = [0, 0];
    for (let i = 0; i < o.nv; i++) {
      const q = i * VF,
        v = o.v;
      this.col = [v[q + 8], v[q + 9], v[q + 10]];
      this.mat = v[q + 11];
      this.wear = v[q + 12];
      this.wet = v[q + 13];
      this.aux = v[q + 14];
      this.vert(v[q], v[q + 1], v[q + 2], v[q + 3], v[q + 4], v[q + 5], v[q + 6], v[q + 7]);
    }
    [this.col, this.mat, this.wear, this.wet, this.aux, this.uvOff] = sv;
    for (let i = 0; i < o.ni; i += 3) this.tri(o.idx[i] + base, o.idx[i + 1] + base, o.idx[i + 2] + base);
  }
  renorm(v0 = 0, v1 = this.nv, i0 = 0, i1 = this.ni) {
    renorm(this.v, VF, this.idx, v0, v1, i0, i1);
  }
  data() {
    return { v: this.v.subarray(0, this.nv * VF), idx: this.idx.subarray(0, this.ni), nv: this.nv, ni: this.ni };
  }
}
export function renorm(v, st, idx, v0, v1, i0 = 0, i1 = idx.length) {
  for (let i = v0; i < v1; i++) {
    v[i * st + 3] = v[i * st + 4] = v[i * st + 5] = 0;
  }
  for (let i = i0; i < i1; i += 3) {
    const a = idx[i] * st,
      b = idx[i + 1] * st,
      c = idx[i + 2] * st;
    const ux = v[b] - v[a],
      uy = v[b + 1] - v[a + 1],
      uz = v[b + 2] - v[a + 2],
      wx = v[c] - v[a],
      wy = v[c + 1] - v[a + 1],
      wz = v[c + 2] - v[a + 2];
    const x = uy * wz - uz * wy,
      y = uz * wx - ux * wz,
      z = ux * wy - uy * wx;
    v[a + 3] += x;
    v[a + 4] += y;
    v[a + 5] += z;
    v[b + 3] += x;
    v[b + 4] += y;
    v[b + 5] += z;
    v[c + 3] += x;
    v[c + 4] += y;
    v[c + 5] += z;
  }
  for (let i = v0; i < v1; i++) {
    const o = i * st + 3,
      l = Math.hypot(v[o], v[o + 1], v[o + 2]) || 1;
    v[o] /= l;
    v[o + 1] /= l;
    v[o + 2] /= l;
  }
}
export function catenary(a, b, sag, n = 12) {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      p = mix3(a, b, t);
    p[1] -= sag * 4 * t * (1 - t);
    o.push(p);
  }
  return o;
}

export const MATS = [
  'plain',
  'steel',
  'iron',
  'paint',
  'wood',
  'brick',
  'concrete',
  'tile',
  'plastic',
  'ceramic',
  'rubber',
  'cloth',
  'tarp',
  'spare0',
  'spare1',
  'food',
  'paper',
  'glass',
  'clear',
  'emit',
  'sign',
  'ground',
  'leaf',
  'decal',
  'lantern',
  'corrugated',
  'nylon',
  'cardboard',
  'spare2',
  'spare3',
  'spare4',
  'spare5',
  'spare6',
];

export const matId = (n) => {
  const i = MATS.indexOf(n);
  if (i < 0) throw new Error('unknown material ' + n);
  return i;
};

export class Atlas {
  constructor(size = 2048) {
    this.size = size;
    this.canvas = new OffscreenCanvas(size, size);
    this.g = this.canvas.getContext('2d');
    this.x = 0;
    this.y = 0;
    this.row = 0;
  }
  alloc(w, h, draw) {
    if (this.x + w + 4 > this.size) {
      this.x = 0;
      this.y += this.row + 4;
      this.row = 0;
    }
    if (this.y + h > this.size) throw new Error('atlas full');
    const x = this.x,
      y = this.y;
    this.x += w + 4;
    this.row = Math.max(this.row, h);
    const g = this.g;
    g.save();
    g.translate(x, y);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    draw(g, w, h);
    g.restore();
    const S = this.size,
      u0 = (x + 1) / S,
      u1 = (x + w - 1) / S,
      v0 = (y + 1) / S,
      v1 = (y + h - 1) / S;
    return [
      [u0, v1],
      [u1, v1],
      [u1, v0],
      [u0, v0],
    ];
  }
}

const _binMemo = new Map();
export async function loadBin(url) {
  const k = String(url);
  if (k.endsWith('speed-host-pipes.bin')) {
    if (!_binMemo.has(k)) _binMemo.set(k, prodLoadBin(url));
    return _binMemo.get(k);
  }
  return prodLoadBin(url);
}
async function prodLoadBin(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url);
  const b = await r.arrayBuffer(),
    h = new Uint8Array(b, 0, 2);
  if (h[0] !== 0x1f || h[1] !== 0x8b) return b;
  return await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

export function makeScene(layout) {
  return {
    layout,
    mesh: new Mesh(1 << 18),
    atlas: null,
    getAtlas() {
      return this.atlas || (this.atlas = new Atlas());
    },
    lights: [],
    light(l) {
      this.lights.push({ radius: 0.05, power: 1, color: [1, 0.7, 0.4], role: 'stall', ...l });
      return l;
    },
    movers: [],
    mover(a) {
      this.movers.push(a);
      return a;
    },
    carve(x0, y0, z0, x1, y1, z1) {
      const m = this.mesh,
        v = m.v,
        I = m.idx;
      let n = 0;
      for (let i = 0; i < m.ni; i += 3) {
        const a = I[i] * VF,
          b = I[i + 1] * VF,
          c = I[i + 2] * VF;
        const x = (v[a] + v[b] + v[c]) / 3,
          y = (v[a + 1] + v[b + 1] + v[c + 1]) / 3,
          z = (v[a + 2] + v[b + 2] + v[c + 2]) / 3;
        if (x > x0 && x < x1 && y > y0 && y < y1 && z > z0 && z < z1 && v[a + 11] !== 21) continue;
        I[n++] = I[i];
        I[n++] = I[i + 1];
        I[n++] = I[i + 2];
      }
      m.ni = n;
    },
    emitters: [],
    emit(e) {
      this.emitters.push(e);
      return e;
    },
    holos: [],
    roofs: [],
    drips: [],
    anchors: {},
  };
}
