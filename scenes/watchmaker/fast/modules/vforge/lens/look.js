export const LUT = { n: 40, lo: -11, hi: 7 };
const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, k) => a + (b - a) * k;
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const srgb = (c) => (c <= 0 ? 0 : c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
export function curve({ mid = 0.17, slope = 1.5, toe = 1.65, shoulder = 2, white = 7 }) {
  const p = mid ** (1 / 2.4),
    s = (slope * p * Math.LN2) / 2.4,
    q = 1 - p,
    D = (white * s) / q,
    sc = (1 - D ** -shoulder) ** (-1 / shoulder);
  return (e) => {
    if (e < 0) {
      const d = (-e * s) / p;
      return p * (1 - d * (1 + d ** toe) ** (-1 / toe));
    }
    const d = (Math.min(e, white) * s) / (q * sc);
    return Math.min(1, p + q * sc * d * (1 + d ** shoulder) ** (-1 / shoulder));
  };
}
export function stopsAt(f, v) {
  let a = -10,
    b = 10;
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2;
    if (srgb(f(m) ** 2.4) < v) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
const toLab = (r, g, b, o) => {
  const l = Math.cbrt(Math.max(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b, 0)),
    m = Math.cbrt(Math.max(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b, 0)),
    s = Math.cbrt(Math.max(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b, 0));
  o[0] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  o[1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  o[2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return o;
};
const fromLab = (L, a, b, o) => {
  let l = L + 0.3963377774 * a + 0.2158037573 * b,
    m = L - 0.1055613458 * a - 0.0638541728 * b,
    s = L - 0.0894841775 * a - 1.291485548 * b;
  l = l * l * l;
  m = m * m * m;
  s = s * s * s;
  o[0] = Math.max(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, 0);
  o[1] = Math.max(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, 0);
  o[2] = Math.max(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s, 0);
  return o;
};
const IN = [0.842479, 0.078434, 0.079224, 0.042328, 0.878469, 0.079166, 0.042376, 0.078434, 0.879143];
const OUT = [1.196879, -0.098021, -0.09903, -0.052897, 1.151903, -0.098961, -0.052972, -0.098043, 1.151074];
const mul = (M, r, g, b, o) => {
  o[0] = M[0] * r + M[1] * g + M[2] * b;
  o[1] = M[3] * r + M[4] * g + M[5] * b;
  o[2] = M[6] * r + M[7] * g + M[8] * b;
  return o;
};
function gamut(o) {
  let [r, g, b] = o;
  const l = lum(r, g, b),
    mn = Math.min(r, g, b);
  if (mn < 0) {
    const k = l / Math.max(l - mn, 1e-6);
    r = l + (r - l) * k;
    g = l + (g - l) * k;
    b = l + (b - l) * k;
  }
  const mx = Math.max(r, g, b);
  if (mx > 1) {
    const k = cl((1 - l) / Math.max(mx - l, 1e-5)),
      L = Math.min(l, 1);
    r = mix(L, r, k);
    g = mix(L, g, k);
    b = mix(L, b, k);
  }
  o[0] = cl(r);
  o[1] = cl(g);
  o[2] = cl(b);
  return o;
}
const T = [0, 0, 0],
  V = [0, 0, 0],
  E = [0, 0, 0],
  C = [0, 0, 0];
export function baseForm(S = {}) {
  const f = curve(S.curve || {}),
    pur = S.purity ?? 1.12,
    hue = S.hueKeep ?? 0.45,
    lim = S.chromaLimit ?? 0.8;
  return (r, g, b, o) => {
    toLab(r, g, b, C);
    const L = Math.max(C[0], 1e-4),
      ch = Math.hypot(C[1], C[2]);
    if (ch >= 1e-6) {
      const ha = C[1] / ch,
        hb = C[2] / ch,
        rel = ch / L,
        bl = sm(0.6, 0.95, -0.25 * ha - 0.968 * hb),
        wa = sm(0.9, 0.99, 0.6 * ha + 0.8 * hb);
      const kn = 0.16 - 0.07 * bl - 0.05 * wa,
        sp = mix(0.8, 0.25 - 0.15 * bl - 0.1 * wa, cl(lim)),
        x = Math.max(rel - kn, 0),
        k = (Math.min(rel, kn) + x / (1 + x / sp)) * L;
      [r, g, b] = fromLab(C[0], ha * k, hb * k, C);
    }
    mul(IN, r, g, b, V);
    for (let i = 0; i < 3; i++) T[i] = f(Math.log2(Math.max(V[i], 1e-7) / 0.18));
    const imn = Math.min(V[0], V[1], V[2]),
      imx = Math.max(V[0], V[1], V[2]),
      omn = Math.min(T[0], T[1], T[2]),
      omx = Math.max(T[0], T[1], T[2]);
    for (let i = 0; i < 3; i++) T[i] = mix(T[i], omn + ((V[i] - imn) / Math.max(imx - imn, 1e-7)) * (omx - omn), hue);
    const y = lum(T[0], T[1], T[2]),
      k = pur * mix(0.72, 1, sm(0.02, 0.25, y)) * (1 - 0.3 * sm(0.7, 1, y));
    for (let i = 0; i < 3; i++) T[i] = Math.max(y + (T[i] - y) * k, 0) ** 2.4;
    return gamut(mul(OUT, T[0], T[1], T[2], o));
  };
}
export function form(K) {
  const f = curve(K),
    st = K.stock || 0;
  const fs =
    st > 0
      ? [
          curve({ ...K, toe: K.toe * (1 + 0.08 * st), shoulder: K.shoulder * (1 - 0.08 * st) }),
          f,
          curve({ ...K, toe: K.toe * (1 - 0.06 * st), shoulder: K.shoulder * (1 + 0.1 * st) }),
        ]
      : [f, f, f];
  const lo = K.loT,
    hi = K.hiT;
  const ins = K.inset,
    I = IN.map((v, i) => mix(i % 4 === 0 ? 1 : 0, v, ins));
  const O = invert(I);
  return (r, g, b, o) => {
    let e0 = Math.log2(Math.max(lum(r, g, b), 1e-7) / 0.18);
    const tw = sm(-3.5, 1.5, e0);
    r *= mix(lo[0], hi[0], tw);
    g *= mix(lo[1], hi[1], tw);
    b *= mix(lo[2], hi[2], tw);
    toLab(r, g, b, C);
    const L = Math.max(C[0], 1e-4),
      ch = Math.hypot(C[1], C[2]);
    let amber = 0;
    if (ch > 1e-6) {
      const ha = C[1] / ch,
        hb = C[2] / ch;
      const loose = K.loose || 0;
      const bl = sm(0.6, 0.95, -0.25 * ha - 0.968 * hb),
        wa = sm(mix(0.9, 0.85, loose), 0.99, 0.6 * ha + 0.8 * hb),
        gr = sm(0.5, 0.95, -0.62 * ha + 0.78 * hb),
        am = sm(0.9, 0.995, 0.72 * ha + 0.69 * hb);
      amber = am * sm(0.04, 0.1, ch / L);
      const aw = K.chroma > 1 && !loose ? sm(0.965, 0.99, 0.67 * ha + 0.74 * hb) : 0;
      let rel = (ch / L) * mix(K.chroma, 1, aw) * (1 - K.green * gr) * (1 - K.warm * wa);
      const kn = 0.16 - 0.07 * bl - 0.05 * wa,
        sp = mix(0.36 - 0.12 * bl - 0.08 * wa, 0.34 - 0.12 * bl - 0.08 * wa, loose),
        x = Math.max(rel - kn, 0);
      rel = Math.min(rel, kn) + x / (1 + x / sp);
      const dn = 1 - K.density * 0.3 * sm(0.06, 0.32, rel) * (1 - 0.5 * am);
      let a2 = ha,
        b2 = hb;
      if (K.olive && gr > 0) {
        const t = K.olive * gr,
          c = Math.cos(t),
          s = Math.sin(t);
        a2 = ha * c + hb * s;
        b2 = hb * c - ha * s;
      }
      [r, g, b] = fromLab(C[0] * dn, a2 * rel * L * dn, b2 * rel * L * dn, C);
    }
    mul(I, r, g, b, V);
    for (let i = 0; i < 3; i++) E[i] = Math.log2(Math.max(V[i], 1e-7) / 0.18);
    if (st > 0) {
      const em = 0.3 * E[0] + 0.55 * E[1] + 0.15 * E[2],
        il = 1 + K.inter * st * sm(-6, -2, em) * (1 - sm(2, 5, em));
      const tl = (1 - sm(-5, -0.5, em)) * K.cross * st * (1 - 0.4 * amber),
        th = sm(-0.5, 3, em) * K.cross * st * (1 - 0.85 * amber);
      const X0 = [-0.5, 0.12, 0.7],
        X1 = [0.5, 0.05, -0.6];
      for (let i = 0; i < 3; i++) E[i] = em + (E[i] - em) * il + tl * X0[i] + th * X1[i];
    }
    for (let i = 0; i < 3; i++) T[i] = fs[i](E[i]);
    const imn = Math.min(V[0], V[1], V[2]),
      imx = Math.max(V[0], V[1], V[2]),
      omn = Math.min(T[0], T[1], T[2]),
      omx = Math.max(T[0], T[1], T[2]);
    const nrm = Math.max(mix(lum(V[0], V[1], V[2]), imx, 0.4), 1e-7),
      en = Math.log2(nrm / 0.18),
      gn = f(en) ** 2.4 / nrm;
    const pc = cl(K.chan + sm(K.walk, K.walk + 3, en) * (1 - K.chan));
    const keepHue = mix(K.hue, 1, (K.amberHold || 0) * amber * sm(-1, 1, en));
    for (let i = 0; i < 3; i++) {
      const fx = omn + ((V[i] - imn) / Math.max(imx - imn, 1e-7)) * (omx - omn);
      T[i] = mix(Math.min((V[i] * gn) ** (1 / 2.4), 1.15), mix(T[i], fx, keepHue), pc);
    }
    const y = lum(T[0], T[1], T[2]),
      k =
        K.purity *
        mix(K.lowSat, 1, sm(mix(0.02, 0.03, K.loose || 0), mix(0.25, 0.28, K.loose || 0), y)) *
        (1 - K.bleach * sm(0.7, 1, y));
    for (let i = 0; i < 3; i++) T[i] = Math.max(y + (T[i] - y) * k, 0) ** 2.4;
    mul(O, T[0], T[1], T[2], o);
    if (st > 0) {
      const D = [0, 1, 2].map((i) => -Math.log(Math.max(o[i], 2e-3)));
      const d2 = [
        (0.92 * D[0] + 0.07 * D[1] + 0.02 * D[2]) / 1.01,
        (0.06 * D[0] + 0.88 * D[1] + 0.08 * D[2]) / 1.02,
        (0.02 * D[0] + 0.07 * D[1] + 0.9 * D[2]) / 0.99,
      ];
      for (let i = 0; i < 3; i++) o[i] = mix(o[i], Math.exp(-d2[i]), st * 0.6);
    }
    return gamut(o);
  };
}
function invert(m) {
  const [a, b, c, d, e, f, g, h, i] = m,
    A = e * i - f * h,
    B = f * g - d * i,
    Cc = d * h - e * g,
    k = 1 / (a * A + b * B + c * Cc);
  return [
    A * k,
    (c * h - b * i) * k,
    (b * f - c * e) * k,
    B * k,
    (a * i - c * g) * k,
    (c * d - a * f) * k,
    Cc * k,
    (b * g - a * h) * k,
    (a * e - b * d) * k,
  ];
}
export function bake(fn, { lift = 0, other = null, share = 1, n = LUT.n } = {}) {
  const out = new Float32Array(n * n * n * 4),
    ax = new Float32Array(n),
    o = [0, 0, 0],
    p = [0, 0, 0];
  for (let i = 0; i < n; i++) ax[i] = 0.18 * 2 ** (LUT.lo + ((LUT.hi - LUT.lo) * i) / (n - 1));
  let j = 0;
  for (let b = 0; b < n; b++)
    for (let g = 0; g < n; g++)
      for (let r = 0; r < n; r++) {
        fn(ax[r], ax[g], ax[b], o);
        if (other) other(ax[r], ax[g], ax[b], p);
        for (let i = 0; i < 3; i++) {
          let v = lift + srgb(o[i]) * (1 - lift);
          if (other) v = mix(srgb(p[i]), v, share);
          out[j++] = v;
        }
        out[j++] = 1;
      }
  return out;
}
export const lutK = (n = LUT.n) => [LUT.lo, 1 / (LUT.hi - LUT.lo), (n - 1) / n, 0.5 / n];
