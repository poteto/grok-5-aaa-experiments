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
  f.r = (a = 0, b = 1) => a + (b - a) * f();
  f.i = (a, b) => a + Math.floor(f() * (b - a + 1));
  f.pick = (a) => a[Math.floor(f() * a.length) % a.length];
  f.g = () => (f() + f() + f() - 1.5) * 1.15;
  f.chance = (p) => f() < p;
  return f;
}
export const D2R = Math.PI / 180;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a, b, t) => (typeof a === 'number' ? a + (b - a) * t : a.map((v, i) => v + (b[i] - v) * t));
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const tint = (c, k, j = 0, R) => c.map((v) => v * k * (j ? 1 + (R() - 0.5) * j : 1));
export const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export function mm(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 4; c++)
      o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
  return o;
}
export const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export const S = (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0];
export const RX = (d) => {
  const c = Math.cos(d * D2R),
    s = Math.sin(d * D2R);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0];
};
export const RY = (d) => {
  const c = Math.cos(d * D2R),
    s = Math.sin(d * D2R);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0];
};
export const RZ = (d) => {
  const c = Math.cos(d * D2R),
    s = Math.sin(d * D2R);
  return [c, s * -1, 0, 0, s, c, 0, 0, 0, 0, 1, 0];
};
export function along(a, b, up = [0, 1, 0]) {
  const y = norm(sub(b, a));
  let x = cross(y, Math.abs(dot(y, up)) > 0.98 ? [1, 0, 0] : up);
  x = norm(x);
  const z = cross(x, y);
  return [x[0], y[0], z[0], a[0], x[1], y[1], z[1], a[1], x[2], y[2], z[2], a[2]];
}
export const chain = (...m) => m.reduce(mm);
class Buf {
  constructor(cap = 4096) {
    this.cap = cap;
    this.n = 0;
    this.P = new Float32Array(this.cap * 3);
    this.N = new Float32Array(this.cap * 3);
    this.U = new Float32Array(this.cap * 2);
    this.V = new Float32Array(this.cap * 2);
    this.C = new Float32Array(this.cap * 4);
    this.W = new Float32Array(this.cap * 4);
    this.I = new Uint32Array(this.cap * 6);
    this.m = 0;
  }
  grow(need = 0) {
    let c = this.cap * 2;
    while (c < need) c *= 2;
    this.cap = c;
    const g = (a, n) => {
      const o = new Float32Array(n);
      o.set(a);
      return o;
    };
    this.P = g(this.P, c * 3);
    this.N = g(this.N, c * 3);
    this.U = g(this.U, c * 2);
    this.V = g(this.V, c * 2);
    this.C = g(this.C, c * 4);
    this.W = g(this.W, c * 4);
  }
  tri(a, b, c) {
    if (this.m + 3 > this.I.length) {
      const a2 = new Uint32Array(this.I.length * 2);
      a2.set(this.I);
      this.I = a2;
    }
    this.I[this.m++] = a;
    this.I[this.m++] = b;
    this.I[this.m++] = c;
  }
  data() {
    const n = this.n;
    return {
      positions: this.P.slice(0, n * 3),
      normals: this.N.slice(0, n * 3),
      uvs: this.U.slice(0, n * 2),
      uvs2: this.V.slice(0, n * 2),
      colors: this.C.slice(0, n * 4),
      tangents: this.W.slice(0, n * 4),
      indices: this.I.slice(0, this.m),
    };
  }
}
export const MAT = {
  plain: 0,
  wood: 1,
  metal: 2,
  paint: 3,
  plaster: 4,
  paper: 5,
  cloth: 6,
  leather: 7,
  glaze: 8,
  stone: 9,
  print: 10,
  floor: 11,
  rubber: 12,
  leaf: 13,
  knurl: 14,
  blind: 15,
};
let hA = NaN,
  hB = NaN,
  hC = NaN,
  hL = 1;
export class Kit {
  constructor(seed = 7) {
    this.bufs = new Map();
    this.group = 'main';
    this.M = I();
    this.stack = [];
    this.R = rng(seed);
    this.st = {
      id: 0,
      c: [0.5, 0.5, 0.5],
      seed: 0,
      ao: 1,
      wear: 0,
      cav: 0,
      pol: 0,
      x: 0,
      batch: 'solid',
      uo: 0,
      vo: 0,
      ground: null,
      gr: 0,
    };
    this.lod = 1;
    this.prints = [];
  }
  get buf() {
    const k = this.group + '|' + this.st.batch;
    let b = this.bufs.get(k);
    if (!b) this.bufs.set(k, (b = new Buf(this.group === 'cap' ? 512 : 4096)));
    return b;
  }
  mat(kind, c, o = {}) {
    const s = this.st;
    s.id = MAT[kind] ?? kind;
    s.c = c;
    s.seed = o.seed ?? this.R() * 100;
    s.ao = o.ao ?? 1;
    s.wear = o.wear ?? 0.5;
    s.cav = o.cav ?? 0;
    s.pol = o.pol ?? 0.3;
    s.x = o.x ?? 0;
    s.batch = o.batch || 'solid';
    s.uo = this.R() * 2000;
    s.vo = this.R() * 2000;
    return this;
  }
  set(o) {
    Object.assign(this.st, o);
    return this;
  }
  push(...m) {
    this.stack.push(this.M);
    for (const x of m) this.M = mm(this.M, x);
    return this;
  }
  pop() {
    this.M = this.stack.pop();
    return this;
  }
  at(m, f) {
    this.push(...(Array.isArray(m[0]) ? m : [m]));
    f();
    this.pop();
    return this;
  }
  wp(x, y, z) {
    const M = this.M;
    return [
      M[0] * x + M[1] * y + M[2] * z + M[3],
      M[4] * x + M[5] * y + M[6] * z + M[7],
      M[8] * x + M[9] * y + M[10] * z + M[11],
    ];
  }
  ground(y, r = 20) {
    this.st.ground = y;
    this.st.gr = r;
    return this;
  }
  v(x, y, z, nx, ny, nz, u, w, e = 0, ao = 1) {
    const b = this.b || (this.b = this.buf),
      s = this.st,
      M = this.M;
    if (b.n >= b.cap) b.grow();
    const i = b.n++,
      i3 = i * 3,
      i2 = i * 2,
      i4 = i * 4;
    const X = M[0] * x + M[1] * y + M[2] * z + M[3],
      Y = M[4] * x + M[5] * y + M[6] * z + M[7],
      Z = M[8] * x + M[9] * y + M[10] * z + M[11];
    let A = M[0] * nx + M[1] * ny + M[2] * nz,
      B = M[4] * nx + M[5] * ny + M[6] * nz,
      C = M[8] * nx + M[9] * ny + M[10] * nz;
    const l = A === hA && B === hB && C === hC ? hL : ((hA = A), (hB = B), (hC = C), (hL = Math.hypot(A, B, C) || 1));
    b.P[i3] = X;
    b.P[i3 + 1] = Y;
    b.P[i3 + 2] = Z;
    b.N[i3] = A / l;
    b.N[i3 + 1] = B / l;
    b.N[i3 + 2] = C / l;
    if (s.id === 10) {
      b.U[i2] = u;
      b.U[i2 + 1] = w;
    } else {
      b.U[i2] = u + s.uo;
      b.U[i2 + 1] = w + s.vo;
    }
    b.V[i2] = s.id;
    b.V[i2 + 1] = s.seed;
    let o = s.ao * ao;
    if (s.ground !== null) {
      const h = (Y - s.ground) / s.gr;
      if (h < 1) o *= 0.45 + 0.55 * Math.sqrt(Math.max(h, 0));
    }
    b.C[i4] = s.c[0];
    b.C[i4 + 1] = s.c[1];
    b.C[i4 + 2] = s.c[2];
    b.C[i4 + 3] = o;
    b.W[i4] = s.wear * e;
    b.W[i4 + 1] = s.cav + (1 - ao);
    b.W[i4 + 2] = s.pol;
    b.W[i4 + 3] = s.x;
    return i;
  }
  begin() {
    this.b = this.buf;
    return this.b;
  }
  end() {
    this.b = null;
  }
  tri(a, b, c) {
    const B = this.b,
      P = B.P,
      N = B.N,
      i = a * 3,
      j = b * 3,
      k = c * 3;
    const ux = P[j] - P[i],
      uy = P[j + 1] - P[i + 1],
      uz = P[j + 2] - P[i + 2],
      vx = P[k] - P[i],
      vy = P[k + 1] - P[i + 1],
      vz = P[k + 2] - P[i + 2];
    const d =
      (uy * vz - uz * vy) * (N[i] + N[j] + N[k]) +
      (uz * vx - ux * vz) * (N[i + 1] + N[j + 1] + N[k + 1]) +
      (ux * vy - uy * vx) * (N[i + 2] + N[j + 2] + N[k + 2]);
    if (d < 0) B.tri(a, c, b);
    else B.tri(a, b, c);
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  face(p0, p1, p2, p3, o = {}) {
    this.begin();
    const n = o.n || norm(cross(sub(p1, p0), sub(p3, p0)));
    const lu = len(sub(p1, p0)),
      lv = len(sub(p3, p0));
    const uv =
      o.uv ||
      (lu >= lv
        ? [
            [0, 0],
            [lu, 0],
            [lu, lv],
            [0, lv],
          ]
        : [
            [0, 0],
            [0, lu],
            [lv, lu],
            [lv, 0],
          ]);
    const q = [p0, p1, p2, p3].map((p, i) =>
      this.v(p[0], p[1], p[2], n[0], n[1], n[2], uv[i][0], uv[i][1], o.e || 0, o.ao ?? 1),
    );
    this.quad(...q);
    this.end();
  }
  box(cx, cy, cz, sx, sy, sz, bev = 1, o = {}) {
    const h = [sx / 2, sy / 2, sz / 2],
      c = [cx, cy, cz];
    const b = Math.min(bev, Math.min(sx, sy, sz) * 0.45);
    const g = o.grain ?? (sx >= sy && sx >= sz ? 0 : sy >= sz ? 1 : 2);
    const seg = b <= 0 ? 0 : (o.seg ?? (this.lod > 1.2 && b > 0.6 ? 2 : 1));
    const band = o.band ?? Math.min(Math.max(b * 2.5, 0.8), 14);
    this.begin();
    const skip = o.skip || '';
    const soft = this.st.id === 1 && seg > 1 ? b * 0.9 : 0;
    for (let a = 0; a < 3; a++)
      for (const s of [-1, 1]) {
        if (skip.includes((s > 0 ? '+' : '-') + 'xyz'[a])) continue;
        let u = (a + 1) % 3,
          w = (a + 2) % 3;
        if (w === g || (u !== g && h[w] > h[u])) [u, w] = [w, u];
        const axis = (k) => {
          const H = h[k],
            inn = H - b,
            out = [];
          if (seg === 0)
            return [
              [-H, 0],
              [H, 0],
            ];
          for (let i = seg; i >= 1; i--) out.push([-inn, -i / seg]);
          out.push([-inn, 0]);
          const bd = Math.min(band, inn * 0.8);
          if (o.bands !== false && this.lod > 0.6 && inn > bd * 1.3) {
            out.push([-inn + bd, 0, 1]);
            out.push([inn - bd, 0, 1]);
          }
          out.push([inn, 0]);
          for (let i = 1; i <= seg; i++) out.push([inn, i / seg]);
          return out;
        };
        const A = axis(u),
          B = axis(w),
          idx = [];
        for (let j = 0; j < B.length; j++)
          for (let i = 0; i < A.length; i++) {
            const p = [0, 0, 0],
              n = [0, 0, 0];
            p[a] = h[a] - b;
            n[a] = 1;
            p[u] = A[i][0];
            p[w] = B[j][0];
            n[u] = Math.tan((A[i][1] * Math.PI) / 4);
            n[w] = Math.tan((B[j][1] * Math.PI) / 4);
            const l = Math.hypot(n[0], n[1], n[2]);
            n[0] /= l;
            n[1] /= l;
            n[2] /= l;
            p[a] *= s;
            n[a] *= s;
            const P = [c[0] + p[0] + n[0] * b, c[1] + p[1] + n[1] * b, c[2] + p[2] + n[2] * b];
            if (soft && A[i][1] && B[j][1] && P[1] > c[1]) {
              const k =
                soft * (0.6 + 0.4 * Math.sin(this.st.seed * 7 + Math.sign(P[0] - c[0]) * 2 + Math.sign(P[2] - c[2])));
              for (let q = 0; q < 3; q++) P[q] -= n[q] * k;
            }
            const e = seg === 0 ? 0 : A[i][1] || B[j][1] ? 1 : A[i][2] && B[j][2] ? 0 : 0.7;
            const tu = P[u] - c[u] + n[u] * b * 0.5,
              tv = P[w] - c[w] + n[w] * b * 0.5 + a * 137 + s * 61;
            const vi = this.v(P[0], P[1], P[2], n[0], n[1], n[2], tu, tv, e, o.ao ?? 1);
            idx.push(vi);
            if (o.pull && a === 2 && s > 0) {
              const B_ = this.b,
                [py, gap] = o.pull;
              B_.U[vi * 2] = P[0] - cx;
              B_.U[vi * 2 + 1] = P[1] - cy - py;
              B_.V[vi * 2] = 23;
              B_.W.set([h[0], h[1] + py, h[1] - py, gap], vi * 4);
            }
          }
        const na = A.length;
        for (let j = 0; j < B.length - 1; j++)
          for (let i = 0; i < na - 1; i++) {
            const q = j * na + i;
            this.quad(idx[q], idx[q + 1], idx[q + na + 1], idx[q + na]);
          }
      }
    this.end();
  }
  bb(x0, y0, z0, x1, y1, z1, bev = 1, o) {
    this.box(
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      (z0 + z1) / 2,
      Math.abs(x1 - x0),
      Math.abs(y1 - y0),
      Math.abs(z1 - z0),
      bev,
      o,
    );
  }
  segs(r, n) {
    if (n) return Math.max(5, Math.round(n * Math.min(1.3, Math.max(0.5, this.lod))));
    return clamp(Math.round((10 + Math.sqrt(r) * 5) * this.lod), 6, 64);
  }
  lathe(prof, n, o = {}) {
    let rmax = 0;
    for (const p of prof) rmax = Math.max(rmax, p[0]);
    const N = this.segs(rmax, n),
      a0 = (o.a0 || 0) * D2R,
      a1 = (o.a1 ?? 360) * D2R,
      full = !o.a1;
    const m = prof.length,
      sn = [];
    for (let i = 0; i < m - 1; i++) {
      const dr = prof[i + 1][0] - prof[i][0],
        dy = prof[i + 1][1] - prof[i][1],
        l = Math.hypot(dr, dy) || 1;
      sn.push([dy / l, -dr / l]);
    }
    const arc = [0];
    for (let i = 1; i < m; i++)
      arc.push(arc[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
    this.begin();
    const crease = Math.cos((o.crease ?? 42) * D2R),
      lobes = o.lobes,
      amp = o.amp || 0,
      grain = o.axial !== false;
    const ring = (i, nr, ny, e) => {
      const out = [],
        [r, y] = prof[i],
        ao = prof[i][3] ?? 1;
      for (let k = 0; k <= N; k++) {
        const t = a0 + (a1 - a0) * (k / N),
          ca = Math.cos(t),
          sa = Math.sin(t);
        let rr = r,
          tx = 0;
        if (lobes && r > 0 && !(o.lobeMask && !o.lobeMask(i))) {
          rr = r * (1 + amp * Math.cos(lobes * t));
          tx = amp * lobes * Math.sin(lobes * t);
        }
        if (o.wob) rr *= 1 + o.wob * Math.sin(t * 2 + y * 0.05 + this.st.seed);
        const nx = nr * ca + tx * sa,
          nz = nr * sa - tx * ca;
        const around = (t - a0) * Math.max(rmax, 0.5);
        let u = grain ? arc[i] : around,
          w = grain ? around : arc[i];
        if (o.uvr) {
          const q = o.uvr;
          u = q[0] + (q[2] - q[0]) * (1 - k / N);
          w = q[1] + (q[3] - q[1]) * (arc[i] / arc[m - 1]);
        }
        out.push(this.v(rr * ca, y, rr * sa, nx, ny, nz, u, w, e, ao));
      }
      return out;
    };
    const info = (i, side) => {
      const A = sn[i - 1],
        B = sn[i];
      if (!A) return [B[0], B[1], prof[i][2] ?? 0, false];
      if (!B) return [A[0], A[1], prof[i][2] ?? 0, false];
      const d = A[0] * B[0] + A[1] * B[1],
        turn = A[0] * B[1] - A[1] * B[0];
      const e = prof[i][2] ?? (turn > 0.35 ? 1 : 0);
      if (d < crease) {
        const q = side ? B : A;
        return [q[0], q[1], e, true];
      }
      const x = A[0] + B[0],
        y = A[1] + B[1],
        l = Math.hypot(x, y) || 1;
      return [x / l, y / l, e, false];
    };
    let prev = ring(0, ...info(0, 1).slice(0, 3));
    for (let i = 1; i < m; i++) {
      const q = info(i, 0),
        cur = ring(i, q[0], q[1], q[2]);
      for (let k = 0; k < N; k++) {
        if (prof[i - 1][0] === 0) this.tri(prev[k], cur[k], cur[k + 1]);
        else if (prof[i][0] === 0) this.tri(prev[k], prev[k + 1], cur[k]);
        else this.quad(prev[k], prev[k + 1], cur[k + 1], cur[k]);
      }
      prev = q[3] && i < m - 1 ? ring(i, ...info(i, 1).slice(0, 3)) : cur;
    }
    this.end();
    void full;
  }
  cyl(r, h, bev = 0, n, o) {
    bev = Math.min(bev, r * 0.5, h * 0.4);
    if (bev > 0)
      this.lathe(
        [
          [0, 0],
          [r - bev, 0, 0.6],
          [r, bev, 1],
          [r, h - bev, 1],
          [r - bev, h, 0.6],
          [0, h],
        ],
        n,
        o,
      );
    else
      this.lathe(
        [
          [0, 0],
          [r, 0, 1],
          [r, h, 1],
          [0, h],
        ],
        n,
        o,
      );
  }
  ball(r, n, sy = 1) {
    const p = [],
      k = Math.max(4, Math.round(this.segs(r, n) / 2));
    for (let i = 0; i <= k; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / k;
      p.push([i === 0 || i === k ? 0 : r * Math.cos(a), r * sy * Math.sin(a)]);
    }
    this.lathe(p, n);
  }
  torus(R, r, n, k = 8, o) {
    const p = [];
    for (let i = 0; i <= k; i++) {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / k;
      p.push([R + r * Math.cos(a), r * Math.sin(a), 0]);
    }
    this.lathe(p, n, { axial: false, ...o });
  }
  rod(a, b, r0, r1 = r0, n = 8, caps = true) {
    const L = len(sub(b, a));
    if (L < 1e-6) return;
    this.push(along(a, b));
    this.lathe(
      caps
        ? [
            [0, 0],
            [r0, 0, 0.5],
            [r1, L, 0.5],
            [0, L],
          ]
        : [
            [r0, 0],
            [r1, L],
          ],
      n,
    );
    this.pop();
  }
  beam(a, b, w, d, bev = 1, up) {
    const L = len(sub(b, a));
    this.push(along(a, b, up));
    this.box(0, L / 2, 0, w, L, d, bev, { grain: 1 });
    this.pop();
  }
  tube(pts, r, n = 8, o = {}) {
    const m = pts.length;
    if (m < 2) return this;
    const N = o.sec ? o.sec.length : this.segs(typeof r === 'number' ? r : r(0.5), n);
    const sec =
      o.sec || Array.from({ length: N }, (_, k) => [Math.cos((2 * Math.PI * k) / N), Math.sin((2 * Math.PI * k) / N)]);
    this.begin();
    let t0 = norm(sub(pts[1], pts[0]));
    let nx = norm(cross(t0, o.up || (Math.abs(t0[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])));
    let acc = 0,
      prev = null,
      first = null,
      lastF = null;
    const closed = !!o.closed;
    for (let i = 0; i < m; i++) {
      const a = pts[Math.max(0, i - 1)],
        b = pts[Math.min(m - 1, i + 1)];
      let t = norm(sub(b, a));
      if (closed && (i === 0 || i === m - 1)) t = norm(sub(pts[1], pts[m - 2]));
      nx = norm(sub(nx, mul(t, dot(nx, t))));
      const ny = cross(t, nx);
      if (i) acc += len(sub(pts[i], pts[i - 1]));
      const s = typeof r === 'number' ? r : r(i / (m - 1));
      const cur = [];
      for (let k = 0; k <= N; k++) {
        const q = sec[k % N];
        let ex = q[0],
          ey = q[1];
        if (o.sec) {
          const p0 = sec[(k + N - 1) % N],
            p1 = sec[(k + 1) % N];
          ex = p1[1] - p0[1];
          ey = -(p1[0] - p0[0]);
          const l = Math.hypot(ex, ey) || 1;
          ex /= l;
          ey /= l;
        }
        const P = [0, 1, 2].map((c) => pts[i][c] + (nx[c] * q[0] + ny[c] * q[1]) * s);
        cur.push(
          this.v(
            P[0],
            P[1],
            P[2],
            nx[0] * ex + ny[0] * ey,
            nx[1] * ex + ny[1] * ey,
            nx[2] * ex + ny[2] * ey,
            acc,
            (k / N) * 6.28 * s * (o.sec ? 0.2 : 1),
            q[2] || 0,
          ),
        );
      }
      if (prev) for (let k = 0; k < N; k++) this.quad(prev[k], prev[k + 1], cur[k + 1], cur[k]);
      else first = { t, s, nx, ny };
      prev = cur;
      lastF = { t, s, nx, ny };
    }
    if (o.caps !== false && !closed)
      for (const [i, F, sg] of [
        [0, first, -1],
        [m - 1, lastF, 1],
      ]) {
        const c = pts[i],
          nn = mul(F.t, sg),
          ci = this.v(c[0], c[1], c[2], ...nn, 0, 0);
        const ring = sec.map((q) =>
          this.v(
            ...[0, 1, 2].map((k) => c[k] + (F.nx[k] * q[0] + F.ny[k] * q[1]) * F.s),
            ...nn,
            q[0] * F.s,
            q[1] * F.s,
            0.5,
          ),
        );
        for (let k = 0; k < N; k++) this.tri(ci, ring[k], ring[(k + 1) % N]);
      }
    this.end();
  }
  extrude(poly, h, bev = 0, o = {}) {
    let P = poly.slice();
    let area = 0;
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    if (area < 0) P.reverse();
    const n = P.length,
      y0 = o.y0 || 0,
      y1 = y0 + h;
    bev = Math.min(bev, h * 0.45);
    const en = P.map((a, i) => {
      const b = P[(i + 1) % n],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        l = Math.hypot(dx, dz) || 1;
      return [dz / l, -dx / l];
    });
    const vn = P.map((_, i) => {
      const a = en[(i + n - 1) % n],
        b = en[i];
      const x = a[0] + b[0],
        z = a[1] + b[1],
        l = Math.hypot(x, z) || 1;
      const k = 1 / Math.max(0.5, (x / l) * a[0] + (z / l) * a[1]);
      return [x / l, z / l, Math.min(k, 2)];
    });
    const inset = P.map((p, i) => [p[0] - vn[i][0] * bev * vn[i][2], p[1] - vn[i][1] * bev * vn[i][2]]);
    const tris = o.tris || earcut(P);
    this.begin();
    const gu = o.swap ? (p) => [p[1], p[0]] : (p) => [p[0], p[1]];
    const cap = (Q, y, s) => {
      const id = Q.map((p) => {
        const [u, w] = o.uvf ? o.uvf(p) : gu(p);
        return this.v(p[0], y, p[1], 0, s, 0, u, w, o.capE || 0);
      });
      for (let i = 0; i < tris.length; i += 3) this.tri(id[tris[i]], id[tris[i + 1]], id[tris[i + 2]]);
    };
    cap(bev ? inset : P, y1, 1);
    if (o.bottom !== false) cap(bev && o.both ? inset : P, y0, -1);
    const crease = Math.cos((o.crease ?? 40) * D2R);
    let acc = 0;
    const yb = bev && o.both ? y0 + bev : y0,
      yt = y1 - bev;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        e = en[i],
        L = Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]);
      const sm = (k, other) => (e[0] * other[0] + e[1] * other[1] > crease ? vn[k] : e);
      const na = sm(i, en[(i + n - 1) % n]),
        nb = sm(j, en[j]);
      const strip = (A0, A1, ya, B0, B1, yb2, ta, tb) => {
        const mk = (p, y, nn, u, t, ee) => this.v(p[0], y, p[1], nn[0], t, nn[1], u, y, ee);
        this.quad(
          mk(A0, ya, na, acc, ta, 0.8),
          mk(A1, ya, nb, acc + L, ta, 0.8),
          mk(B1, yb2, nb, acc + L, tb, 0.8),
          mk(B0, yb2, na, acc, tb, 0.8),
        );
      };
      if (yt - yb > 1e-5) {
        const ea = bev ? 0.3 : 0.6;
        this.quad(
          this.v(P[i][0], yb, P[i][1], na[0], 0, na[1], acc, yb, ea),
          this.v(P[j][0], yb, P[j][1], nb[0], 0, nb[1], acc + L, yb, ea),
          this.v(P[j][0], yt, P[j][1], nb[0], 0, nb[1], acc + L, yt, ea),
          this.v(P[i][0], yt, P[i][1], na[0], 0, na[1], acc, yt, ea),
        );
      }
      if (bev) {
        strip(P[i], P[j], yt, inset[i], inset[j], y1, 0.3, 2.5);
        if (o.both) strip(inset[i], inset[j], y0, P[i], P[j], yb, -2.5, -0.3);
      }
      acc += L;
    }
    this.end();
  }
  grid(nu, nv, f, o = {}) {
    this.begin();
    const pts = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(f(i / nu, j / nv));
    const g = (i, j) => pts[clamp(j, 0, nv) * (nu + 1) + clamp(i, 0, nu)];
    const su = o.su ?? len(sub(g(nu, 0), g(0, 0))),
      sv = o.sv ?? len(sub(g(0, nv), g(0, 0)));
    const base = this.b.n,
      flip = o.flip ? -1 : 1;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const p = g(i, j),
          du = sub(g(i + 1, j), g(i - 1, j)),
          dv = sub(g(i, j + 1), g(i, j - 1));
        let n = o.n ? o.n(i / nu, j / nv, p) : mul(norm(cross(du, dv)), flip);
        const u = i / nu,
          v = j / nv;
        const uv = o.uvr ? [mix(o.uvr[0], o.uvr[2], u), mix(o.uvr[1], o.uvr[3], v)] : [u * su, v * sv];
        this.v(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], o.e ? o.e(u, v) : 0, o.ao ? o.ao(u, v, p) : 1);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const q = base + j * (nu + 1) + i;
        this.quad(q, q + 1, q + nu + 2, q + nu + 1);
      }
    this.end();
  }
}
export function earcut(P) {
  const n = P.length,
    idx = P.map((_, i) => i),
    out = [];
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (idx.length > 3 && guard++ < n * n) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length],
        ib = idx[i],
        ic = idx[(i + 1) % idx.length],
        a = P[ia],
        b = P[ib],
        c = P[ic];
      if (cr(a, b, c) <= 1e-9) continue;
      let inside = false;
      for (const k of idx) {
        if (k === ia || k === ib || k === ic) continue;
        const p = P[k];
        if (cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0) {
          inside = true;
          break;
        }
      }
      if (inside) continue;
      out.push(ia, ib, ic);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  for (let i = 1; i < idx.length - 1; i++) out.push(idx[0], idx[i], idx[i + 1]);
  return out;
}
export function rrect(w, d, r, k = 4) {
  const o = [];
  r = Math.min(r, w / 2, d / 2);
  for (const [sx, sz, a0] of [
    [1, 1, 0],
    [-1, 1, 90],
    [-1, -1, 180],
    [1, -1, 270],
  ])
    for (let i = 0; i <= k; i++) {
      const a = (a0 + (90 * i) / k) * D2R;
      o.push([sx * (w / 2 - r) + r * Math.cos(a), sz * (d / 2 - r) + r * Math.sin(a)]);
    }
  return o;
}
export function circle(r, n = 24, cx = 0, cz = 0) {
  return Array.from({ length: n }, (_, i) => [
    cx + r * Math.cos((2 * Math.PI * i) / n),
    cz + r * Math.sin((2 * Math.PI * i) / n),
  ]);
}
export function spline(pts, k = 6) {
  const o = [],
    n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)],
      p1 = pts[i],
      p2 = pts[i + 1],
      p3 = pts[Math.min(n - 1, i + 2)];
    for (let j = 0; j < k; j++) {
      const t = j / k,
        t2 = t * t,
        t3 = t2 * t;
      o.push(
        p1.map(
          (_, c) =>
            0.5 *
            (2 * p1[c] +
              (p2[c] - p0[c]) * t +
              (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 +
              (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3),
        ),
      );
    }
  }
  o.push(pts[n - 1].slice());
  return o;
}
export const smooth = (p, k = 4) => spline(p, k).map((q) => [Math.max(0, q[0]), q[1]]);
Kit.prototype.capture = function (f) {
  const keep = [this.bufs, this.M, this.stack, this.group, this.st.ground];
  this.bufs = new Map();
  this.M = I();
  this.stack = [];
  this.group = 'cap';
  this.st.ground = null;
  f();
  const parts = [...this.bufs].map(([k, b]) => [k.split('|')[1], b]);
  [this.bufs, this.M, this.stack, this.group, this.st.ground] = keep;
  const min = [1e9, 1e9, 1e9],
    max = [-1e9, -1e9, -1e9];
  for (const [, b] of parts) {
    const P = b.P;
    let a0 = min[0],
      a1 = min[1],
      a2 = min[2],
      z0 = max[0],
      z1 = max[1],
      z2 = max[2];
    for (let i = 0, e = b.n * 3; i < e; i += 3) {
      const x = P[i],
        y = P[i + 1],
        z = P[i + 2];
      if (x < a0) a0 = x;
      if (x > z0) z0 = x;
      if (y < a1) a1 = y;
      if (y > z1) z1 = y;
      if (z < a2) a2 = z;
      if (z > z2) z2 = z;
    }
    min[0] = a0;
    min[1] = a1;
    min[2] = a2;
    max[0] = z0;
    max[1] = z1;
    max[2] = z2;
  }
  return { parts, min, max };
};
function xf(S, D, n, o, M, move) {
  const a = M[0],
    b = M[1],
    c = M[2],
    d = M[4],
    e = M[5],
    f = M[6],
    g = M[8],
    h = M[9],
    k = M[10];
  if (move) {
    const tx = M[3],
      ty = M[7],
      tz = M[11];
    for (let i = 0, j = o * 3, end = n * 3; i < end; i += 3, j += 3) {
      const x = S[i],
        y = S[i + 1],
        z = S[i + 2];
      D[j] = a * x + b * y + c * z + tx;
      D[j + 1] = d * x + e * y + f * z + ty;
      D[j + 2] = g * x + h * y + k * z + tz;
    }
  } else
    for (let i = 0, j = o * 3, end = n * 3; i < end; i += 3, j += 3) {
      const x = S[i],
        y = S[i + 1],
        z = S[i + 2];
      D[j] = a * x + b * y + c * z;
      D[j + 1] = d * x + e * y + f * z;
      D[j + 2] = g * x + h * y + k * z;
    }
}
Kit.prototype.place = function (cap, M, ground = null, reach = 15) {
  for (const [batch, s] of cap.parts) {
    const key = this.group + '|' + batch;
    let b = this.bufs.get(key);
    if (!b) this.bufs.set(key, (b = new Buf()));
    if (b.n + s.n > b.cap) {
      if (b.grow === Buf.prototype.grow) b.grow(b.n + s.n);
      else while (b.n + s.n > b.cap) b.grow();
    }
    const o = b.n;
    xf(s.P, b.P, s.n, o, M, true);
    xf(s.N, b.N, s.n, o, M, false);
    b.U.set(s.U.subarray(0, s.n * 2), o * 2);
    b.V.set(s.V.subarray(0, s.n * 2), o * 2);
    b.C.set(s.C.subarray(0, s.n * 4), o * 4);
    b.W.set(s.W.subarray(0, s.n * 4), o * 4);
    if (ground !== null && batch !== 'glass') {
      const P = b.P,
        C = b.C;
      for (let i = 0; i < s.n; i++) {
        const h = (P[(o + i) * 3 + 1] - ground) / reach;
        if (h < 1) C[(o + i) * 4 + 3] *= 0.5 + 0.5 * Math.sqrt(Math.max(h, 0));
      }
    }
    if (b.m + s.m > b.I.length) {
      let L = b.I.length * 2;
      while (b.m + s.m > L) L *= 2;
      const a2 = new Uint32Array(L);
      a2.set(b.I);
      b.I = a2;
    }
    const I0 = s.I,
      I1 = b.I,
      m0 = b.m;
    for (let i = 0, e = s.m; i < e; i++) I1[m0 + i] = I0[i] + o;
    b.n += s.n;
    b.m += s.m;
  }
};
