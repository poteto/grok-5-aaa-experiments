import { sub, add, scale, norm, cross, dot, len, lerp, clamp, catmull } from '../../engine/math.js';

export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return (a < b ? a : b) - h * h * k * 0.25;
};

export function loft(rows) {
  const C = 5,
    M = 480,
    tab = [];
  for (let i = 0; i <= M; i++) tab.push(catmull(rows, i / M));
  const xa = tab[0][0],
    xb = tab[M][0],
    K = 640,
    kk = K / (xb - xa),
    R = new Float64Array((K + 2) * 6);
  let j = 0;
  for (let i = 0; i <= K; i++) {
    const x = lerp(xa, xb, i / K);
    while (j < M - 1 && tab[j + 1][0] < x) j++;
    const u = clamp((x - tab[j][0]) / (tab[j + 1][0] - tab[j][0] || 1), 0, 1);
    for (let c = 0; c < C; c++) R[i * 6 + c] = lerp(tab[j][c + 1], tab[j + 1][c + 1], u);
  }
  R.copyWithin((K + 1) * 6, K * 6, K * 6 + 6);
  for (let i = 0; i <= K; i++) {
    const a = Math.max(0, i - 5) * 6,
      b = Math.min(K, i + 5) * 6;
    R[i * 6 + 5] = ((R[b] + R[b + 1] - (R[a] + R[a + 1])) * 0.5 * kk) / ((b - a) / 6);
  }
  const f = (x, y, z) => {
    let q = (x - xa) * kk;
    q = q < 0 ? 0 : q > K ? K : q;
    const i = q | 0,
      t = q - i,
      o = i * 6;
    const top = R[o] + (R[o + 6] - R[o]) * t,
      bot = R[o + 1] + (R[o + 7] - R[o + 1]) * t,
      w = Math.max(0.002, R[o + 2] + (R[o + 8] - R[o + 2]) * t);
    const mid = bot + (top - bot) * (R[o + 3] + (R[o + 9] - R[o + 3]) * t);
    const up = y > mid,
      h = Math.max(0.002, up ? top - mid : mid - bot);
    const a = (y - mid) / h;
    let ww = w;
    if (!up) {
      const s = Math.min(1, -a);
      ww = w * (1 - (R[o + 4] + (R[o + 10] - R[o + 4]) * t) * s * s);
    }
    const b = z / ww;
    const out = x < xa ? xa - x : x > xb ? x - xb : 0,
      rc = Math.min(h, w);
    const c = out / rc;
    const k0 = Math.sqrt(a * a + b * b + c * c);
    if (k0 < 1e-6) return -Math.min(h, w);
    const k1 = Math.sqrt((a / h) ** 2 + (b / ww) ** 2 + (c / rc) ** 2);
    const r = Math.sqrt((y - mid) ** 2 + z * z + out * out);
    const d = (k0 * (k0 - 1)) / k1;
    return k0 > 1 ? 0.5 * (d + (r - r / k0)) : d;
  };
  const at = (x, c) => {
    const q = clamp((x - xa) * kk, 0, K - 1e-6),
      i = q | 0;
    return R[i * 6 + c] + (R[i * 6 + 6 + c] - R[i * 6 + c]) * (q - i);
  };
  f.area = (x) => {
    const top = at(x, 0),
      bot = at(x, 1);
    let A = 0;
    const N = 48;
    for (let i = 0; i < N; i++) {
      const y = lerp(bot, top, (i + 0.5) / N),
        w = at(x, 2),
        mid = bot + (top - bot) * at(x, 3);
      const up = y > mid,
        h = up ? top - mid : mid - bot,
        a = (y - mid) / h,
        ww = up ? w : w * (1 - at(x, 4) * a * a);
      A += (2 * ww * Math.sqrt(Math.max(0, 1 - a * a)) * (top - bot)) / N;
    }
    return A;
  };
  f.volume = (x0 = xa, x1 = xb) => {
    let v = 0;
    const N = 200;
    for (let i = 0; i < N; i++) v += (f.area(lerp(x0, x1, (i + 0.5) / N)) * (x1 - x0)) / N;
    return v;
  };
  f.locate = (x, y, z) => {
    const top = at(x, 0),
      bot = at(x, 1),
      sl = at(x, 5),
      l = Math.hypot(1, sl);
    return { u: (y - (top + bot) / 2) / ((top - bot) / 2), w: z / at(x, 2), t: [1 / l, sl / l, 0], top, bot };
  };
  f.x0 = xa;
  f.x1 = xb;
  return f;
}

export function muscle(a, b, r, { peak = 0.5, ends = 0.35, side = [0, 0, 1], bow = [0, 0, 0] } = {}) {
  const d = sub(b, a),
    L = len(d),
    T = scale(d, 1 / L);
  const S = norm(sub(side, scale(T, dot(side, T)))),
    F = cross(S, T);
  const [ax, ay, az] = a,
    rmax = Math.max(r[0], r[1]) + len(bow);
  const cx = (a[0] + b[0]) / 2,
    cy = (a[1] + b[1]) / 2,
    cz = (a[2] + b[2]) / 2;
  const skew = Math.log(0.5) / Math.log(clamp(peak, 0.15, 0.85));
  const prof = new Float64Array(66);
  for (let i = 0; i <= 65; i++) {
    const u = Math.min(1, i / 64);
    prof[i] = ends + (1 - ends) * Math.sin(Math.PI * Math.pow(u, skew)) ** 0.8;
  }
  const g = (x, y, z) => {
    const far = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) - L / 2 - rmax;
    if (far > 0.06) return far;
    let px = x - ax,
      py = y - ay,
      pz = z - az;
    const s = (px * T[0] + py * T[1] + pz * T[2]) / L,
      u = s < 0 ? 0 : s > 1 ? 1 : s;
    const bw = 4 * u * (1 - u);
    px -= bw * bow[0];
    py -= bw * bow[1];
    pz -= bw * bow[2];
    const q = u * 64,
      i = q | 0,
      k = prof[i] + (prof[i + 1] - prof[i]) * (q - i);
    const r0 = r[0] * k,
      r1 = r[1] * k,
      rc = Math.min(r0, r1);
    const e = (px * F[0] + py * F[1] + pz * F[2]) / r0,
      w = (px * S[0] + py * S[1] + pz * S[2]) / r1,
      c = ((s - u) * L) / rc;
    const k0 = Math.sqrt(e * e + w * w + c * c),
      k1 = Math.sqrt((e / r0) ** 2 + (w / r1) ** 2 + (c / rc) ** 2);
    return k1 < 1e-9 ? -rc : (k0 * (k0 - 1)) / k1;
  };
  return g;
}

export function bakeHalf(f, lo, hi, h = 0.004) {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1,
    ny = Math.ceil((hi[1] - lo[1]) / h) + 1,
    nz = Math.ceil(hi[2] / h) + 1;
  const V = new Float32Array(nx * ny * nz),
    sy = nz,
    sx = ny * nz;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++)
      for (let k = 0; k < nz; k++) V[i * sx + j * sy + k] = f(lo[0] + i * h, lo[1] + j * h, k * h);
  const [x0, y0] = lo,
    inv = 1 / h;
  const g = (x, y, z) => {
    let a = (x - x0) * inv,
      b = (y - y0) * inv,
      c = (z < 0 ? -z : z) * inv;
    const A = a < 0 ? 0 : a > nx - 1.001 ? nx - 1.001 : a,
      B = b < 0 ? 0 : b > ny - 1.001 ? ny - 1.001 : b,
      C = c > nz - 1.001 ? nz - 1.001 : c;
    const out = Math.max(Math.abs(a - A), Math.abs(b - B), c - C) * h;
    const i = A | 0,
      j = B | 0,
      k = C | 0;
    a = A - i;
    b = B - j;
    c = C - k;
    const o = i * sx + j * sy + k;
    const x00 = V[o] + (V[o + 1] - V[o]) * c,
      x01 = V[o + sy] + (V[o + sy + 1] - V[o + sy]) * c;
    const p = o + sx,
      x10 = V[p] + (V[p + 1] - V[p]) * c,
      x11 = V[p + sy] + (V[p + sy + 1] - V[p + sy]) * c;
    const d0 = x00 + (x01 - x00) * b,
      d1 = x10 + (x11 - x10) * b;
    const d = d0 + (d1 - d0) * a;
    return out > 0 ? Math.max(d, 0) + out : d;
  };
  g.volume = () => {
    let v = 0;
    for (let i = 0; i < nx * ny; i++)
      for (let k = 0; k < nz; k++) {
        const cov = clamp(0.5 - V[i * nz + k] * inv, 0, 1);
        v += cov * (k ? 2 : 1);
      }
    return v * h * h * h;
  };
  return g;
}
