export const GRID = 256,
  LOOP = 600,
  G = 9.81;
const TAU = Math.PI * 2,
  W0 = TAU / LOOP;

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r) => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-9))) * Math.cos(TAU * r());
const omega = (k) => Math.sqrt(G * k + 7.4e-5 * k * k * k);
const dwdk = (k) => (0.5 * (G + 3 * 7.4e-5 * k * k)) / omega(k);
const wrap = (a) => a - TAU * Math.round(a / TAU);
const sech2 = (x) => {
  const c = Math.cosh(Math.min(Math.abs(x), 20));
  return 1 / (c * c);
};
function jonswap(w, wp, gamma, tail) {
  const r = w / wp;
  if (r < 0.55) return 0;
  const sig = r <= 1 ? 0.07 : 0.09;
  const peak = Math.pow(gamma, Math.exp(-((r - 1) ** 2) / (2 * sig * sig)));
  const ex = r > 1.6 ? Math.pow(1.6, -5) * Math.pow(r / 1.6, -tail) : Math.pow(r, -5);
  return ex * Math.exp(-1.25 / r ** 4) * peak;
}

export function seaState(U, F) {
  const X = (G * F) / (U * U);
  const E = Math.min(5.2e-7 * Math.pow(X, 0.9), 3.6e-3),
    nu = Math.max(2.18 * Math.pow(X, -0.27), 0.13);
  const hs = (4 * Math.sqrt(E) * U * U) / G,
    tp = U / (G * nu);
  return { hs, tp, len: (G * tp * tp) / TAU };
}

export const DEFAULT_SEA = {
  U: 5.5,
  fetch: 1000,
  lenScale: 0.85,
  cross: 0.3,
  crossAng: 1.25,
  turn0: 0.1,
  beta: 1.4,
  betaMin: 1.0,
  lobe: 0.6,
  tail: 4.4,
  gamma: 3.0,
  mss0: 0.0115,
  mss1: 0.0185,
  mss2: 0.006,
  tile0: 9.5,
  rep1: 4,
  cut0: 5.5,
  cut1: 6.0,
  chop: [1.6, 1.6, 1.2],
  lean: [0.15, 0.15, 0.1],
  crest: [0.14, 0.14, 0.1],
};

export function buildSpectrum(o, windAng, seed = 1) {
  const S = { ...DEFAULT_SEA, ...o };
  const len = seaState(S.U, S.fetch).len * S.lenScale,
    tp = Math.sqrt((len * TAU) / G),
    wp = TAU / tp,
    kp = TAU / len;
  const L0 = len * S.tile0;
  const sizes = [L0, L0 / S.rep1, len * 0.83];
  const turns = [0, 0, -0.71];
  const cuts = [0, (TAU * S.cut0) / sizes[1], (TAU * S.cut1) / sizes[2], (TAU * 90) / sizes[2]];
  const spread = (r, th) => {
    const beta = Math.max(S.beta * Math.max(r, 1) ** -0.6, S.betaMin) * (r < 1 ? 1 + (1 - r) * 2 : 1);
    const lobe = S.lobe * Math.min(1, Math.max(0, (r - 1.2) / 1.8));
    const t = wrap(th - windAng - S.turn0);
    return 0.5 * (sech2(beta * wrap(t - lobe)) + sech2(beta * wrap(t + lobe)));
  };
  const n = GRID,
    nb = 3,
    data = new Float32Array(n * n * 8 * nb),
    bands = [];
  const mssT = [S.mss0, S.mss1, S.mss2];
  for (let b = 0; b < nb; b++) {
    const L = sizes[b],
      dk = TAU / L,
      r = rng(seed * 7919 + b * 131 + 17);
    const re = new Float32Array(n * n),
      im = new Float32Array(n * n),
      cyc = new Float32Array(n * n);
    let m0 = 0,
      m1 = 0,
      m2 = 0;
    const kmax = Math.min(cuts[b + 1], dk * 100);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const mi = i < n / 2 ? i : i - n,
          mj = j < n / 2 ? j : j - n,
          k = Math.hypot(mi, mj) * dk;
        if (k < cuts[b] || k >= kmax || k === 0) continue;
        const w = omega(k),
          th = Math.atan2(mj, mi) + turns[b];
        const v = jonswap(w, wp, S.gamma, S.tail);
        if (!(v > 0)) continue;
        const rk = Math.sqrt(k / kp);
        const e =
          (1 - S.cross) * v * spread(rk, th) +
          S.cross * jonswap(w, wp / 0.93, S.gamma, S.tail) * spread(rk, th + S.crossAng);
        const vr = ((e * dwdk(k)) / k) * dk * dk;
        if (!(vr > 0)) continue;
        const amp = Math.sqrt(vr / 4),
          q = j * n + i;
        re[q] = gauss(r) * amp;
        im[q] = gauss(r) * amp;
        cyc[q] = Math.max(1, Math.round(w / W0));
        const en = 2 * (re[q] ** 2 + im[q] ** 2);
        m0 += en;
        m1 += en * k;
        m2 += en * k * k;
      }
    const f = Math.sqrt(mssT[b] / m2);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const q = j * n + i,
          p = ((n - j) % n) * n + ((n - i) % n),
          o8 = (b * n * n + q) * 8;
        const mi = i < n / 2 ? i : i - n,
          mj = j < n / 2 ? j : j - n;
        data[o8] = re[q] * f;
        data[o8 + 1] = im[q] * f;
        data[o8 + 2] = re[p] * f;
        data[o8 + 3] = -im[p] * f;
        data[o8 + 4] = mi * dk;
        data[o8 + 5] = mj * dk;
        data[o8 + 6] = cyc[q] || cyc[p];
      }
    bands.push({
      size: L,
      turn: turns[b],
      chop: S.chop[b],
      lean: S.lean[b],
      crest: S.crest[b],
      var: m0 * f * f,
      m1: m1 * f * f,
      mss: m2 * f * f,
      kmin: cuts[b],
      kmax,
    });
  }
  const v = bands[0].var + bands[1].var;
  return { data, bands, hs: 4 * Math.sqrt(v), tp, len, hsd: Math.sqrt(v), rep: S.rep1 };
}
