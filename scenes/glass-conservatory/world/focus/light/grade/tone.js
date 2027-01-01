export const TONE = {
  ev: 0.3,
  wb: 0.3,
  src: [1.17, 0.98, 0.7],
  p: 0.48,
  k: 0.23,
  hi: 3.2,
  lo: 9,
  klo: 0.205,
  black: 0.006,
  inset: 0.1,
  hold: 0.6,
  hp: 0.5,
  mant: 1,
  csh: 1.25,
  cmd: 1.15,
  chi: 1.1,
  frot: 5,
  frotSh: 0,
  fspread: 1.1,
  fcen: 124,
  fcap: 145,
  fknee: 0.13,
  fcomp: 0.5,
  flum: 0,
  wsat: 0.85,
  psat: 0.95,
  knee: 0.85,
  white: 0.4,
  fsh: 1,
  fmd: 1,
  fsu: 1,
  lime: 1,
  wbSh: 1,
  tsh: [0, 0],
  thi: [0, 0],
};

export const LUT_N = 40,
  LUT_LO = -10,
  LUT_SPAN = 16;

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const enc = (c) => {
  c = Math.min(1, Math.max(0, c));
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
};
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const mul = (A, B) =>
  A.map((_, i) => {
    const r = (i / 3) | 0,
      c = i % 3;
    return A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
  });
const inv = (m) => {
  const [a, b, c, d, e, f, g, h, i] = m,
    A = e * i - f * h,
    B = f * g - d * i,
    C = d * h - e * g,
    s = 1 / (a * A + b * B + c * C);
  return [
    A * s,
    (c * h - b * i) * s,
    (b * f - c * e) * s,
    B * s,
    (a * i - c * g) * s,
    (c * d - a * f) * s,
    C * s,
    (b * g - a * h) * s,
    (a * e - b * d) * s,
  ];
};
const ap = (m, v) => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];

const M1 = [
  0.4122214708, 0.5363325363, 0.0514459929, 0.2119034982, 0.6806995451, 0.1073969566, 0.0883024619, 0.2817188376,
  0.6299787005,
];
const M2 = [
  0.2104542553, 0.793617785, -0.0040720468, 1.9779984951, -2.428592205, 0.4505937099, 0.0259040371, 0.7827717662,
  -0.808675766,
];
const M1i = inv(M1),
  M2i = inv(M2);
const WIDE = [0.6274, 0.3293, 0.0433, 0.0691, 0.9195, 0.0114, 0.0164, 0.088, 0.8956],
  NARROW = inv(WIDE);
const BRAD = [0.8951, 0.2664, -0.1614, -0.7502, 1.7135, 0.0367, 0.0389, -0.0685, 1.0296];
const XYZ = [0.4124, 0.3576, 0.1805, 0.2126, 0.7152, 0.0722, 0.0193, 0.1192, 0.9505];

const toLab = (r, g, b) => {
  const l = Math.cbrt(Math.max(0, M1[0] * r + M1[1] * g + M1[2] * b)),
    m = Math.cbrt(Math.max(0, M1[3] * r + M1[4] * g + M1[5] * b)),
    s = Math.cbrt(Math.max(0, M1[6] * r + M1[7] * g + M1[8] * b));
  return [M2[0] * l + M2[1] * m + M2[2] * s, M2[3] * l + M2[4] * m + M2[5] * s, M2[6] * l + M2[7] * m + M2[8] * s];
};
const toRgb = (L, a, b) => {
  let l = M2i[0] * L + M2i[1] * a + M2i[2] * b,
    m = M2i[3] * L + M2i[4] * a + M2i[5] * b,
    s = M2i[6] * L + M2i[7] * a + M2i[8] * b;
  l = l * l * l;
  m = m * m * m;
  s = s * s * s;
  return [
    M1i[0] * l + M1i[1] * m + M1i[2] * s,
    M1i[3] * l + M1i[4] * m + M1i[5] * s,
    M1i[6] * l + M1i[7] * m + M1i[8] * s,
  ];
};

export function balance(src, k) {
  const T = mul(BRAD, XYZ),
    s = ap(T, src),
    w = ap(T, [1, 1, 1]),
    g = s.map((v, i) => (w[i] / v) ** k);
  const m = mul(inv(T), mul([g[0], 0, 0, 0, g[1], 0, 0, 0, g[2]], T));
  const y = lum(...ap(m, [1, 1, 1]));
  return m.map((v) => v / y);
}

export function curveFn(P) {
  const { p, k, hi, lo, klo, black } = P,
    m = Math.max((k * hi) / (1 - p), 1),
    ml = Math.max((klo * lo) / p, 1),
    m0 = (k * lo) / p;
  return (e) => {
    let o;
    if (e >= 0) o = p + (1 - p) * (1 - (1 - Math.min(e / hi, 1)) ** m);
    else {
      const t = 1 - Math.min(-e / lo, 1),
        d0 = p * t ** m0,
        d = p * t ** ml;
      o = d0 + (d - d0) * ss(0, 1.5, -e);
    }
    return black + (1 - black) * o;
  };
}

export function makeTone(o = {}) {
  const P = { ...TONE, ...o },
    tc = curveFn(P),
    W = balance(P.src, P.wb),
    gain = 2 ** P.ev;
  const NT = 2048,
    tab = new Float32Array(NT + 1),
    sat = new Float32Array(NT + 1),
    E0 = -16,
    ES = 28;
  for (let i = 0; i <= NT; i++) {
    const e = E0 + (ES * i) / NT,
      d = 0.25;
    tab[i] = lin(tc(e));
    const c =
      Math.min(1.6, Math.max(0.05, (Math.log2(lin(tc(e + d)) + 1e-6) - Math.log2(lin(tc(e - d)) + 1e-6)) / (2 * d))) **
      0.8552;
    sat[i] = Math.min(1.15, 1 + ((3.3892 * c) / (1 + 2.3892 * c) - 1) * P.mant);
  }
  const look = (T, e) => {
    const x = Math.min(NT - 1e-3, Math.max(0, ((e - E0) / ES) * NT)),
      i = x | 0;
    return T[i] + (T[i + 1] - T[i]) * (x - i);
  };
  const ev = (v) => Math.log2(Math.max(v, 1e-7) / 0.18);
  const s = P.inset;
  return (r, g, b) => {
    r *= gain;
    g *= gain;
    b *= gain;
    const wk = P.wbSh + (1 - P.wbSh) * ss(-2.5, 0.5, ev(lum(r, g, b)));
    const c0 = Math.max(0, r + (W[0] * r + W[1] * g + W[2] * b - r) * wk),
      c1 = Math.max(0, g + (W[3] * r + W[4] * g + W[5] * b - g) * wk),
      c2 = Math.max(0, b + (W[6] * r + W[7] * g + W[8] * b - b) * wk);
    const Y = Math.max(lum(c0, c1, c2), 1e-6),
      e = ev(Y);
    const w = ap(WIDE, [c0, c1, c2]),
      Yw = 0.2627 * w[0] + 0.678 * w[1] + 0.0593 * w[2];
    const q = w.map((v) => look(tab, ev(v * (1 - s) + Yw * s))),
      Yo = 0.2627 * q[0] + 0.678 * q[1] + 0.0593 * q[2];
    const pc = ap(
      NARROW,
      q.map((v) => Math.max(0, (v - s * Yo) / (1 - s))),
    );
    const Lo = look(tab, e),
      sm = look(sat, e),
      C3 = [c0, c1, c2];
    const out = C3.map((v, i) => Math.max(0, pc[i]) * (1 - P.hp) + Math.max(0, ((v / Y - 1) * sm + 1) * Lo) * P.hp);
    const li = toLab((c0 / Y) * 0.18, (c1 / Y) * 0.18, (c2 / Y) * 0.18),
      lo = toLab(out[0], out[1], out[2]);
    let L = lo[0],
      C = Math.hypot(lo[1], lo[2]) + 1e-7;
    const ci = Math.hypot(li[1], li[2]) + 1e-7;
    const hx = (lo[1] / C) * (1 - P.hold) + (li[1] / ci) * P.hold,
      hy = (lo[2] / C) * (1 - P.hold) + (li[2] / ci) * P.hold;
    const h = ((Math.atan2(hy, hx) * 180) / Math.PI + 360) % 360;
    let cg = P.csh + (P.cmd - P.csh) * ss(0.25, 0.5, L);
    cg += (P.chi - cg) * ss(0.6, 0.85, L);
    C *= cg;
    const fw = ss(98, 110, h) * (1 - ss(160, 180, h)) * ss(0.005, 0.02, C);
    let rot = P.frotSh + (P.frot - P.frotSh) * ss(0.3, 0.7, L);
    let dh = (h - P.fcen) * (P.fspread - 1) + rot;
    if (dh > 0) dh *= 1 - ss(P.fcap - 15, P.fcap, h);
    const h2 = h + dh * fw;
    let fg = P.fsh + (P.fmd - P.fsh) * ss(0.25, 0.5, L);
    fg += (P.fsu - fg) * ss(0.55, 0.8, L);
    fg *= 1 + (P.lime - 1) * (1 - ss(112, 128, h)) * ss(0.4, 0.65, L);
    const Cf = C * fg,
      over = Math.max(Cf - P.fknee, 0);
    C += (Math.min(Cf, P.fknee) + over / (1 + (over / P.fknee) * P.fcomp * 4) - C) * fw;
    L += P.flum * fw * L * (1 - L);
    const ww = ss(35, 55, h) * (1 - ss(100, 112, h)) * (1 - ss(0.08, 0.14, C));
    C *= 1 + (P.wsat - 1) * ww;
    const pw = Math.max(ss(320, 345, h), 1 - ss(20, 40, h));
    C *= 1 + (P.psat - 1) * pw;
    const fade = 1 - P.white * ss(0.82, 1, L);
    C *= fade;
    const hr = (h2 * Math.PI) / 180,
      ts = (1 - ss(0.2, 0.55, L)) * ss(0.02, 0.15, L),
      th = ss(0.55, 0.85, L) * (1 - ss(0.93, 1, L));
    const o3 = toRgb(
      L,
      C * Math.cos(hr) + P.tsh[0] * ts + P.thi[0] * th,
      C * Math.sin(hr) + P.tsh[1] * ts + P.thi[1] * th,
    );
    const y = Math.min(0.99999, Math.max(1e-5, lum(o3[0], o3[1], o3[2])));
    let qq = 1e-6;
    for (const v of o3) {
      const d = v - y;
      qq = Math.max(qq, d > 0 ? d / (1 - y) : -d / y);
    }
    let k = 1;
    if (qq > P.knee) {
      const u = (qq - P.knee) / (1 - P.knee);
      k = (P.knee + ((1 - P.knee) * u) / (1 + u)) / qq;
    }
    return o3.map((v) => enc(y + (v - y) * k));
  };
}

export function bakeLut(o, toHalf) {
  const f = makeTone(o),
    N = LUT_N,
    A = new Uint16Array(N * N * N * 4),
    ax = Array.from({ length: N }, (_, i) => 0.18 * 2 ** (LUT_LO + (LUT_SPAN * i) / (N - 1)));
  let j = 0;
  const one = toHalf(1);
  for (let b = 0; b < N; b++)
    for (let g = 0; g < N; g++)
      for (let r = 0; r < N; r++) {
        const c = f(ax[r], ax[g], ax[b]);
        A[j++] = toHalf(c[0]);
        A[j++] = toHalf(c[1]);
        A[j++] = toHalf(c[2]);
        A[j++] = one;
      }
  return A;
}
