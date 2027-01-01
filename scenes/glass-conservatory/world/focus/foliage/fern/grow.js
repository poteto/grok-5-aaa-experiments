export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;

export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (x, y) => x + (y - x) * f();
  f.s = (k) => (f() + f() - 1) * k * 1.6;
  return f;
}

export class Out {
  constructor() {
    this.cap = 16384;
    this.d = new Float32Array(this.cap * 20);
    this.I = new Uint32Array(this.cap * 4);
    this.n = 0;
    this.ni = 0;
    this.area = 0;
    this.aov = 0;
    this.sum = [0, 0, 0];
    this.st = new Float32Array(12);
  }
  v(x, y, z, nx, ny, nz, u, w, k = 1) {
    if (this.n >= this.cap) {
      this.cap *= 2;
      const d = new Float32Array(this.cap * 20);
      d.set(this.d);
      this.d = d;
    }
    const d = this.d,
      o = this.n * 20,
      s = this.st,
      l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = nx * l;
    d[o + 4] = ny * l;
    d[o + 5] = nz * l;
    d[o + 6] = u;
    d[o + 7] = w;
    d[o + 8] = s[0] * k;
    d[o + 9] = s[1] * k;
    d[o + 10] = s[2] * k;
    for (let i = 3; i < 12; i++) d[o + 8 + i] = s[i];
    return this.n++;
  }
  t(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const I = new Uint32Array(this.I.length * 2);
      I.set(this.I);
      this.I = I;
    }
    const d = this.d,
      A = a * 20,
      B = b * 20,
      C = c * 20,
      ux = d[B] - d[A],
      uy = d[B + 1] - d[A + 1],
      uz = d[B + 2] - d[A + 2],
      vx = d[C] - d[A],
      vy = d[C + 1] - d[A + 1],
      vz = d[C + 2] - d[A + 2];
    const cx = uy * vz - uz * vy,
      cy = uz * vx - ux * vz,
      cz = ux * vy - uy * vx;
    if (d[A + 16] < 2) {
      const ar = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
      this.area += ar;
      this.aov += ar * d[A + 11];
      for (let k = 0; k < 3; k++) this.sum[k] += (ar * (d[A + 8 + k] + d[B + 8 + k] + d[C + 8 + k])) / 3;
    }
    const I = this.I;
    I[this.ni] = a;
    if (cx * d[A + 3] + cy * d[A + 4] + cz * d[A + 5] < 0) {
      I[this.ni + 1] = c;
      I[this.ni + 2] = b;
    } else {
      I[this.ni + 1] = b;
      I[this.ni + 2] = c;
    }
    this.ni += 3;
  }
  q(a, b, c, d) {
    this.t(a, b, c);
    this.t(a, c, d);
  }
  build() {
    const n = this.n,
      d = this.d,
      G = {
        position: new Float32Array(n * 3),
        normal: new Float32Array(n * 3),
        uv: new Float32Array(n * 2),
        color: new Float32Array(n * 4),
        wind: new Float32Array(n * 4),
        extra: new Float32Array(n * 4),
        index: this.I.slice(0, this.ni),
      };
    const P = G.position,
      N = G.normal,
      U = G.uv,
      C = G.color,
      Wd = G.wind,
      E = G.extra;
    for (let i = 0, o = 0, a = 0, b = 0, c = 0; i < n; i++, o += 20, a += 3, b += 2, c += 4) {
      P[a] = d[o];
      P[a + 1] = d[o + 1];
      P[a + 2] = d[o + 2];
      N[a] = d[o + 3];
      N[a + 1] = d[o + 4];
      N[a + 2] = d[o + 5];
      U[b] = d[o + 6];
      U[b + 1] = d[o + 7];
      for (let k = 0; k < 4; k++) {
        C[c + k] = d[o + 8 + k];
        Wd[c + k] = d[o + 12 + k];
        E[c + k] = d[o + 16 + k];
      }
    }
    return G;
  }
}

export const FORMS = {
  athyrium: {
    peak: 0.38,
    low: 0.38,
    w: 0.24,
    stipe: 0.17,
    a0: 1.32,
    a1: 0.85,
    asp: 0.27,
    pa: 0.45,
    vee: 0.22,
    droop: 0.6,
  },
  thelypteris: {
    peak: 0.3,
    low: 0.55,
    w: 0.25,
    stipe: 0.18,
    a0: 1.38,
    a1: 0.92,
    asp: 0.26,
    pa: 0.38,
    vee: 0.24,
    droop: 0.58,
  },
  dryopteris: {
    peak: 0.2,
    low: 0.8,
    w: 0.28,
    stipe: 0.22,
    a0: 1.28,
    a1: 0.85,
    asp: 0.28,
    pa: 0.45,
    vee: 0.18,
    droop: 0.58,
  },
  davallia: {
    peak: 0.18,
    low: 0.85,
    w: 0.29,
    stipe: 0.22,
    a0: 1.18,
    a1: 0.8,
    asp: 0.3,
    pa: 0.55,
    vee: 0.18,
    droop: 0.56,
  },
};
export function outline(F, u) {
  if (u < F.peak) {
    const x = u / F.peak;
    return F.low + (1 - F.low) * (1 - (1 - x) * (1 - x));
  }
  const x = (u - F.peak) / (1 - F.peak);
  return Math.max(0.06, Math.pow(1 - x, 0.85) * (1 + 0.25 * x));
}

const SHAPES = [
  [
    [0, 0.95],
    [0.7, 0.9],
  ],
  [
    [0, 0.9],
    [0.55, 1.0],
    [0.88, 0.62],
  ],
  [
    [0, 0.85],
    [0.3, 1.0],
    [0.68, 0.9],
    [0.91, 0.55],
  ],
];
const FILL = [0.78, 0.84, 0.83];
export const LODS = [
  { pairs: 15, pinn: 11, shape: 0, cost: 2000 },
  { pairs: 17, pinn: 13, shape: 0, cost: 2400 },
  { pairs: 18, pinn: 15, shape: 1, cost: 3800 },
  { pairs: 20, pinn: 18, shape: 2, cost: 6400 },
  { pairs: 13, pinn: 13, shape: 1, cost: 2400 },
];

export function frond(M, f) {
  const { pts, L, form: F, r } = f,
    Q = LODS[f.lod],
    K = pts.length - 1,
    st = M.st;
  const T = [],
    S = [],
    N = [];
  let side0 = cross([0, 1, 0], sub(pts[K], pts[0]));
  if (len(side0) < L * 0.05) side0 = [1, 0, 0];
  side0 = norm(side0);
  for (let i = 0; i <= K; i++) {
    const t = norm(sub(pts[Math.min(K, i + 1)], pts[Math.max(0, i - 1)]));
    let s = madd(side0, t, -dot(side0, t));
    s = norm(s);
    let n = cross(t, s);
    const a = f.roll,
      c = Math.cos(a),
      sn = Math.sin(a);
    const s2 = add(mul(s, c), mul(n, sn)),
      n2 = add(mul(n, c), mul(s, -sn));
    T.push(t);
    S.push(s2);
    N.push(n2);
  }
  const at = (u) => {
    const x = clamp(u) * K,
      i = Math.min(K - 1, x | 0),
      w = x - i;
    return [
      lerp3(pts[i], pts[i + 1], w),
      norm(lerp3(T[i], T[i + 1], w)),
      norm(lerp3(S[i], S[i + 1], w)),
      norm(lerp3(N[i], N[i + 1], w)),
    ];
  };
  const wind = (u, fl) => {
    const a = clamp(u);
    st[4] = f.wmax * a * a * (0.6 + 0.4 * a);
    st[5] = f.ph;
    st[6] = fl;
    if (f.code !== undefined) {
      if (fl > 0) {
        st[5] = -(f.code + 1 + 65536 * 64);
        st[6] = Math.max(1 / 256, fl * a * (0.8 + 0.2 * a));
      } else {
        st[5] = (f.code >> 10) / 4096;
        st[6] = 0;
      }
    }
    st[7] = (f.wcls + 0.04 + 0.92 * clamp(a * f.wal)) / 16;
  };
  const col = (c) => {
    st[0] = c[0];
    st[1] = c[1];
    st[2] = c[2];
  };
  const ex = (m, age, rnd, tr) => {
    st[8] = m;
    st[9] = age;
    st[10] = f.tag + 0.02 + 0.96 * rnd;
    st[11] = tr;
  };
  col(f.stem);
  st[3] = f.ao * 0.95;
  ex(3, 0.4, 0.5, 0.3);
  const r0 = clamp(L * 0.0055, 0.0014, 0.005),
    step = f.lod ? 1 : 2;
  let prev = -1;
  for (let i = 0; i <= K; i += step) {
    const u = i / K,
      w = r0 * (1 - 0.8 * u),
      p = pts[i],
      s = S[i],
      n = N[i];
    wind(u, 0);
    const a = M.v(
      p[0] - s[0] * w,
      p[1] - s[1] * w,
      p[2] - s[2] * w,
      n[0] - s[0] * 0.8,
      n[1] - s[1] * 0.8,
      n[2] - s[2] * 0.8,
      0.4,
      0.4,
    );
    M.v(p[0] + n[0] * w, p[1] + n[1] * w, p[2] + n[2] * w, n[0], n[1], n[2], 0.5, 0.4);
    M.v(
      p[0] + s[0] * w,
      p[1] + s[1] * w,
      p[2] + s[2] * w,
      n[0] + s[0] * 0.8,
      n[1] + s[1] * 0.8,
      n[2] + s[2] * 0.8,
      0.6,
      0.4,
    );
    if (prev >= 0) {
      M.q(prev, prev + 1, a + 1, a);
      M.q(prev + 1, prev + 2, a + 2, a + 1);
    }
    prev = a;
  }
  const Lmax = L * F.w * f.wk,
    span = 1 - F.stipe - 0.03;
  const pairs = Math.round(Q.pairs * (f.pk || 1));
  const uAt = (x) => F.stipe + span * (1 - Math.pow(1 - x, 1.25));
  const vee = F.vee + f.vee,
    droop = F.droop * f.droop,
    ph = r() * 6.28,
    ph2 = r() * 6.28;
  const tap = (q) => (q < 0.12 ? 0.88 + q : Math.pow(Math.max(0.05, 1 - (q - 0.12) / 0.93), 0.7));
  for (let i = 0; i < pairs; i++)
    for (const sd of [-1, 1]) {
      const x = (i + (sd > 0 ? 0.4 : 0)) / pairs,
        u = uAt(x),
        gap = (uAt(Math.min(1, x + 1 / pairs)) - u) * L;
      const [p, t, s, n] = at(u);
      const grp = Math.sin(x * 7 + (sd > 0 ? ph : ph2));
      const o = outline(F, x),
        pl = Lmax * o * (1 + r.s(0.025) + grp * 0.02);
      const ang = mix(F.a0, F.a1, x) + r.s(0.03) + grp * 0.03;
      const lift = vee + grp * 0.06;
      const out = mul(s, sd),
        D0 = norm(add(add(mul(t, Math.cos(ang)), mul(out, Math.sin(ang))), mul(n, lift)));
      let A = norm(cross(n, D0)),
        Nn = cross(D0, A);
      A = norm(madd(A, Nn, sd * (f.tilt ?? 0.14)));
      Nn = cross(D0, A);
      const hw = f.open
        ? Math.max(0.004, Math.min(pl * F.asp * 0.7, gap * Math.sin(ang) * f.open) * f.fill)
        : Math.max(0.004, Math.min(pl * F.asp * 0.6, Math.max(gap * 0.68, pl * 0.09)) * f.fill);
      const dr = droop * (0.7 + 0.3 * o) * 0.6,
        falc = 0.1,
        hang = f.hang;
      const put = (a, c, k, tw = 0) => {
        const al = a * pl * (1 - 0.4 * dr * a * a),
          e = c / hw,
          h = -dr * pl * a * a + (0.1 - hang * Math.abs(e)) * Math.abs(c) + tw,
          fw = falc * pl * a * a;
        const ga = 2 * dr * a,
          gc = (hang * 2 * Math.abs(e) - 0.1) * Math.sign(c) * 0.8;
        return M.v(
          p[0] + D0[0] * al + Nn[0] * h + t[0] * fw + A[0] * c,
          p[1] + D0[1] * al + Nn[1] * h + t[1] * fw + A[1] * c,
          p[2] + D0[2] * al + Nn[2] * h + t[2] * fw + A[2] * c,
          Nn[0] + D0[0] * ga + A[0] * gc,
          Nn[1] + D0[1] * ga + A[1] * gc,
          Nn[2] + D0[2] * ga + A[2] * gc,
          f.open ? 0.5 + 0.46 * clamp(e, -1.05, 1.05) : 0.5 + 0.36 * clamp(e, -1.1, 1.1),
          f.open ? 0.08 + 0.84 * clamp(a) : 0.14 + 0.5 * clamp(a),
          k,
        );
      };
      const kv = 1 + r.s(0.035),
        shade = (f.open ? mix(0.93, 1.05, clamp(x * 1.6)) : mix(0.8, 1.07, clamp(x * 1.6))) * kv;
      col(f.col);
      st[3] = clamp(f.ao * mix(0.88, 1.06, x), 0, 1);
      ex(1, f.age, r(), f.tr);
      const np = clamp(
        Math.round(Math.min(Q.pinn * (0.45 + 0.55 * o) * clamp(Lmax / 0.17, 0.8, 1.25), (1.6 * pl) / hw)),
        3,
        Math.round(Q.pinn * 1.25),
      );
      const end = 0.93,
        pitch = end / np;
      const segs = f.open ? 3 : f.lod >= 2 ? 4 : 3,
        cw = Math.max(0.0007, hw * 0.12);
      let pa = -1;
      for (let j = 0; j <= segs; j++) {
        const q = (j / segs) * 0.92,
          w = cw * (1 - 0.6 * q);
        wind(u + 0.1 * q, f.fl * (0.3 + 0.7 * q));
        const a0 = put(q, -w, shade * 0.8),
          a1 = put(q, w, shade * 0.8);
        if (pa >= 0) M.q(pa, pa + 1, a1, a0);
        pa = a0;
      }
      for (const e of [-1, 1])
        for (let j = 0; j < np; j++) {
          const q = (j + (e > 0 ? 0.95 : 0.5)) * pitch,
            tp = tap(q),
            w = hw * tp * (1 + r.s(0.03));
          wind(u + 0.1 * q, f.fl * (0.3 + 0.7 * q));
          const sh = Q.shape && (np < 6 || q > 0.7) ? Q.shape - 1 : Q.shape,
            rows = SHAPES[sh];
          const half = Math.min(
            ((pitch * 0.5 * f.dense * 0.77) / FILL[sh]) * clamp(0.75 + 0.3 * tp, 0.85, 1.02),
            (w * 0.45) / pl,
          );
          const sw = ((F.pa + 0.45 * q * q) * w) / pl,
            k = shade * (0.92 + 0.14 * q),
            tw = half * pl * 0.18;
          const at2 = (v, sd2) =>
            put(
              q + sd2 * half + sw * (v * 0.75 + v * v * 0.3),
              e * w * v,
              k * (0.86 + 0.24 * v),
              sd2 * tw * Math.min(1, v * 3),
            );
          let A0 = at2(0, -rows[0][1]),
            B0 = at2(0, rows[0][1]);
          for (let m = 1; m < rows.length; m++) {
            const a1 = at2(rows[m][0], -rows[m][1]),
              b1 = at2(rows[m][0] - 0.03, rows[m][1]);
            M.q(A0, B0, b1, a1);
            A0 = a1;
            B0 = b1;
          }
          M.t(A0, B0, at2(sh ? 1.03 : 1.04, 0.2));
        }
      wind(u + 0.1, f.fl);
      {
        const w = Math.min(hw * 0.3, Math.max(hw * 0.16, pitch * pl * 0.3)),
          k = shade * 1.05,
          c0 = put(end - 0.06, 0, k),
          l1 = put(end + 0.01, -w, k * 1.05),
          r1 = put(end + 0.01, w, k * 1.05),
          l2 = put(end + 0.07, -w * 0.65, k * 1.1),
          r2 = put(end + 0.07, w * 0.65, k * 1.1),
          tp2 = put(end + 0.11, 0, k * 1.1);
        M.t(c0, l1, r1);
        M.q(l1, r1, r2, l2);
        M.t(l2, r2, tp2);
      }
    }
  {
    const [p, t, s, n] = at(0.95);
    col(f.col);
    st[3] = f.ao;
    ex(1, f.age, r(), f.tr);
    wind(1, f.fl);
    const l = L * 0.06,
      w = L * 0.007,
      P2 = (a, c) =>
        M.v(
          p[0] + t[0] * a + s[0] * c,
          p[1] + t[1] * a + s[1] * c,
          p[2] + t[2] * a + s[2] * c,
          n[0],
          n[1],
          n[2],
          0.5 + (c / w) * 0.4,
          0.3 + (a / l) * 0.4,
          1.05,
        );
    const a = P2(0, 0),
      b = P2(l * 0.35, -w),
      c = P2(l * 0.35, w),
      d = P2(l * 0.75, -w * 0.7),
      e = P2(l * 0.75, w * 0.7),
      g = P2(l, 0);
    M.t(a, b, c);
    M.q(b, c, e, d);
    M.t(d, e, g);
  }
}
