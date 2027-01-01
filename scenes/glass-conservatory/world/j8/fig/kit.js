export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const perp = (a, t) => norm(mad(a, t, -dot(a, t)));
export const anyPerp = (t) => norm(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
export const turn = (v, ax, a) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(ax, v) * (1 - c),
    x = cross(ax, v);
  return [v[0] * c + x[0] * s + ax[0] * d, v[1] * c + x[1] * s + ax[1] * d, v[2] * c + x[2] * s + ax[2] * d];
};
export const wrapA = (a) => {
  a = (a + Math.PI) % TAU;
  return (a < 0 ? a + TAU : a) - Math.PI;
};
export const gauss = (x) => Math.exp(-x * x);

export const xf = (M, p, o = 0) => [
  M[o] * p[0] + M[o + 1] * p[1] + M[o + 2] * p[2] + M[o + 3],
  M[o + 4] * p[0] + M[o + 5] * p[1] + M[o + 6] * p[2] + M[o + 7],
  M[o + 8] * p[0] + M[o + 9] * p[1] + M[o + 10] * p[2] + M[o + 11],
];
export const xd = (M, p, o = 0) => [
  M[o] * p[0] + M[o + 1] * p[1] + M[o + 2] * p[2],
  M[o + 4] * p[0] + M[o + 5] * p[1] + M[o + 6] * p[2],
  M[o + 8] * p[0] + M[o + 9] * p[1] + M[o + 10] * p[2],
];
export function mm(A, B, ao = 0, bo = 0) {
  const o = new Array(12);
  for (let r = 0; r < 12; r += 4)
    for (let j = 0; j < 4; j++)
      o[r + j] =
        A[ao + r] * B[bo + j] +
        A[ao + r + 1] * B[bo + 4 + j] +
        A[ao + r + 2] * B[bo + 8 + j] +
        (j === 3 ? A[ao + r + 3] : 0);
  return o;
}
export function inv(m, o = 0) {
  const a = m[o],
    b = m[o + 1],
    c = m[o + 2],
    d = m[o + 4],
    e = m[o + 5],
    f = m[o + 6],
    g = m[o + 8],
    h = m[o + 9],
    i = m[o + 10];
  const A = e * i - f * h,
    B = f * g - d * i,
    C = d * h - e * g,
    k = 1 / (a * A + b * B + c * C);
  const r = [
    A * k,
    (c * h - b * i) * k,
    (b * f - c * e) * k,
    0,
    B * k,
    (a * i - c * g) * k,
    (c * d - a * f) * k,
    0,
    C * k,
    (b * g - a * h) * k,
    (a * e - b * d) * k,
    0,
  ];
  for (let j = 0; j < 3; j++)
    r[j * 4 + 3] = -(r[j * 4] * m[o + 3] + r[j * 4 + 1] * m[o + 7] + r[j * 4 + 2] * m[o + 11]);
  return r;
}

export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (a, b) => a + (b - a) * r();
  r.g = () => (r() + r() + r() - 1.5) * 1.15;
  return r;
}

const TAB = new Float32Array(4096);
{
  const r = rng(99);
  for (let i = 0; i < 4096; i++) TAB[i] = r();
}
const H = (x, y, z) => TAB[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 20];
export function noise(x, y, z = 0.5) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = H(i, j, k),
    b = H(i + 1, j, k),
    c = H(i, j + 1, k),
    d = H(i + 1, j + 1, k),
    e = H(i, j, k + 1),
    f = H(i + 1, j, k + 1),
    g = H(i, j + 1, k + 1),
    h = H(i + 1, j + 1, k + 1);
  const p = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v,
    q = e + (f - e) * u + (g - e) * v + (e - f - g + h) * u * v;
  return p + (q - p) * w;
}
export const fbm = (x, y, z, o = 3) => {
  let s = 0,
    a = 0.5,
    n = 0;
  for (let i = 0; i < o; i++) {
    s += a * noise(x, y, z);
    n += a;
    a *= 0.5;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 5.3;
    z = z * 2.03 + 9.7;
  }
  return s / n;
};

export function spline(P) {
  const n = P.length - 1;
  return (t) => {
    const f = clamp(t) * n,
      i = Math.min(n - 1, f | 0),
      u = f - i,
      a = P[Math.max(0, i - 1)],
      b = P[i],
      c = P[i + 1],
      d = P[Math.min(n, i + 2)],
      o = [0, 0, 0];
    for (let k = 0; k < 3; k++)
      o[k] =
        0.5 *
        (2 * b[k] +
          (c[k] - a[k]) * u +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u +
          (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u);
    return o;
  };
}
export const unflat = (A, s = 3) => {
  const o = [];
  for (let i = 0; i < A.length; i += s) o.push(Array.from(A.subarray(i, i + s)));
  return o;
};

export const VF = 20;

export class Mesh {
  constructor(levels = 4, cap = 4096) {
    this.V = new Float32Array(cap * VF);
    this.n = 0;
    this.I = Array.from({ length: levels }, () => ({ a: new Uint32Array(cap * 3), n: 0 }));
    this.L = 0;
    this.bind = [0, 0, 1];
    this.w = 0;
  }
  v(p, n, u, w, c, ao, e0, e1, e2, e3) {
    if ((this.n + 1) * VF > this.V.length) {
      const V = new Float32Array(this.V.length * 2);
      V.set(this.V);
      this.V = V;
    }
    const V = this.V,
      o = this.n * VF,
      b = this.bind;
    V[o] = p[0];
    V[o + 1] = p[1];
    V[o + 2] = p[2];
    V[o + 3] = n[0];
    V[o + 4] = n[1];
    V[o + 5] = n[2];
    V[o + 6] = u;
    V[o + 7] = w;
    V[o + 8] = c[0];
    V[o + 9] = c[1];
    V[o + 10] = c[2];
    V[o + 11] = ao;
    V[o + 12] = b[0];
    V[o + 13] = b[1];
    V[o + 14] = b[2];
    V[o + 15] = this.w;
    V[o + 16] = e0;
    V[o + 17] = e1;
    V[o + 18] = e2;
    V[o + 19] = e3;
    return this.n++;
  }
  tri(a, b, c, L = this.L) {
    const I = this.I[L];
    if (I.n + 3 > I.a.length) {
      const A = new Uint32Array(I.a.length * 2);
      A.set(I.a);
      I.a = A;
    }
    I.a[I.n++] = a;
    I.a[I.n++] = b;
    I.a[I.n++] = c;
  }
  quad(a, b, c, d, flip, L = this.L) {
    if (flip) {
      this.tri(a, c, b, L);
      this.tri(a, d, c, L);
    } else {
      this.tri(a, b, c, L);
      this.tri(a, c, d, L);
    }
  }
  gridIdx(base, nu, nv, L, su = 1, sv = 1, flip = false) {
    const W = nu + 1;
    for (let j = 0; j < nv; j += sv) {
      const j1 = Math.min(nv, j + sv);
      for (let i = 0; i < nu; i += su) {
        const i1 = Math.min(nu, i + su);
        this.quad(base + j * W + i, base + j * W + i1, base + j1 * W + i1, base + j1 * W + i, flip, L);
      }
    }
  }
  normals(v0, from, L = this.L, weld = null) {
    const V = this.V,
      I = this.I[L].a,
      n1 = this.I[L].n;
    for (let v = v0; v < this.n; v++) {
      V[v * VF + 3] = V[v * VF + 4] = V[v * VF + 5] = 0;
    }
    for (let t = from; t < n1; t += 3) {
      const a = I[t] * VF,
        b = I[t + 1] * VF,
        c = I[t + 2] * VF;
      const ux = V[b] - V[a],
        uy = V[b + 1] - V[a + 1],
        uz = V[b + 2] - V[a + 2],
        wx = V[c] - V[a],
        wy = V[c + 1] - V[a + 1],
        wz = V[c + 2] - V[a + 2];
      const x = uy * wz - uz * wy,
        y = uz * wx - ux * wz,
        z = ux * wy - uy * wx;
      V[a + 3] += x;
      V[a + 4] += y;
      V[a + 5] += z;
      V[b + 3] += x;
      V[b + 4] += y;
      V[b + 5] += z;
      V[c + 3] += x;
      V[c + 4] += y;
      V[c + 5] += z;
    }
    if (weld)
      for (let j = 0; j <= weld[1]; j++) {
        const a = (v0 + j * (weld[0] + 1)) * VF + 3,
          b = a + weld[0] * VF;
        for (let k = 0; k < 3; k++) V[a + k] = V[b + k] = V[a + k] + V[b + k];
      }
    for (let v = v0; v < this.n; v++) {
      const o = v * VF + 3,
        l = Math.hypot(V[o], V[o + 1], V[o + 2]);
      if (l > 1e-20) {
        V[o] /= l;
        V[o + 1] /= l;
        V[o + 2] /= l;
      } else {
        V[o] = 0;
        V[o + 1] = 1;
        V[o + 2] = 0;
      }
    }
  }
  faces(base, nu, nv, out) {
    const V = this.V,
      W = nu + 1,
      i = nu >> 1,
      j = nv >> 1,
      P = (k) => [V[k * VF], V[k * VF + 1], V[k * VF + 2]];
    const a = P(base + j * W + i),
      b = P(base + j * W + i + 1),
      c = P(base + (j + 1) * W + i);
    return dot(cross(sub(b, a), sub(c, a)), out) < 0;
  }
}

export function piece(M, nu, nv, fn, steps, { wrap = false, out } = {}) {
  const base = M.n,
    from = M.I[0].n;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const q = fn(i / nu, j / nv);
      if (q.b) M.bind = q.b;
      M.v(
        q.p,
        [0, 1, 0],
        q.uv ? q.uv[0] : i / nu,
        q.uv ? q.uv[1] : j / nv,
        q.c,
        q.ao ?? 1,
        q.e[0],
        q.e[1],
        q.e[2],
        q.e[3],
      );
    }
  const flip = out ? M.faces(base, nu, nv, out(fn(0.5, 0.5).p)) : false;
  steps.forEach((s, l) => {
    if (s) M.gridIdx(base, nu, nv, l, Math.min(s, nu), Math.min(s, nv), flip);
  });
  M.normals(base, from, 0, wrap ? [nu, nv] : null);
  return base;
}

export function blur(A, W, H, rx, ry = rx) {
  const T = new Float32Array(W * H),
    O = new Float32Array(W * H);
  for (let j = 0; j < H; j++) {
    let s = 0;
    const r = j * W;
    for (let i = -rx; i <= rx; i++) s += A[r + (((i % W) + W) % W)];
    for (let i = 0; i < W; i++) {
      T[r + i] = s / (2 * rx + 1);
      s += A[r + ((i + rx + 1) % W)] - A[r + ((((i - rx) % W) + W) % W)];
    }
  }
  for (let i = 0; i < W; i++) {
    let s = 0;
    for (let j = -ry; j <= ry; j++) s += T[clamp(j, 0, H - 1) * W + i];
    for (let j = 0; j < H; j++) {
      O[j * W + i] = s / (2 * ry + 1);
      s += T[Math.min(H - 1, j + ry + 1) * W + i] - T[Math.max(0, j - ry) * W + i];
    }
  }
  return O;
}

export function horizons(h, W, H, dx, dy, reach = 12, dirs = 8) {
  const O = new Float32Array(W * H),
    D = Array.from({ length: dirs }, (_, k) => [Math.cos((k / dirs) * TAU + 0.3), Math.sin((k / dirs) * TAU + 0.3)]);
  const steps = [];
  for (let s = 1; s <= reach; s = s < 4 ? s + 1 : Math.ceil(s * 1.5)) steps.push(s);
  const off = D.map(([a, b]) => steps.map((s) => [Math.round(a * s), Math.round(b * s), a * s, b * s]));
  for (let j = 0; j < H; j++) {
    const cx = dx(j);
    for (let i = 0; i < W; i++) {
      const h0 = h[j * W + i];
      let occ = 0;
      for (let k = 0; k < dirs; k++) {
        let m = 0;
        const S = off[k];
        for (let q = 0; q < S.length; q++) {
          const s = S[q],
            jj = j + s[1];
          if (jj < 0 || jj >= H) break;
          const ii = (((i + s[0]) % W) + W) % W;
          const dh = h[jj * W + ii] - h0;
          if (dh <= 0) continue;
          const d = Math.sqrt(s[2] * cx * s[2] * cx + s[3] * dy * s[3] * dy) + 1e-6,
            t = dh / d;
          if (t > m) m = t;
        }
        occ += m / Math.sqrt(1 + m * m);
      }
      O[j * W + i] = 1 - occ / dirs;
    }
  }
  return O;
}
