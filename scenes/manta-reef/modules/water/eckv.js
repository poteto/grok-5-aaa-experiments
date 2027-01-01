export const G = 9.81,
  SURF_T = 7.4e-5;
export function omega(k, d) {
  return Math.sqrt((G * k + SURF_T * k * k * k) * Math.tanh(Math.min(k * d, 20)));
}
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
export function gauss(r) {
  const u = Math.max(r(), 1e-12),
    v = r();
  const m = Math.sqrt(-2 * Math.log(u));
  return [m * Math.cos(2 * Math.PI * v), m * Math.sin(2 * Math.PI * v)];
}

export function buildCascade({ N, L, kMin, kMax, spec, depth, loopT, seed }) {
  const r = rng(seed);
  const h0 = new Float32Array(N * N * 2);
  const dk = (2 * Math.PI) / L;
  let varSum = 0,
    slopeVar = 0,
    curvVar = 0;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const kx = dk * (i < N / 2 ? i : i - N),
        kz = dk * (j < N / 2 ? j : j - N);
      const k = Math.hypot(kx, kz);
      const [a, b] = gauss(r);
      if (k < kMin || k >= kMax || k === 0) continue;
      const P = spec(kx, kz) * dk * dk;
      const amp = Math.sqrt(P) / 2;
      h0[(j * N + i) * 2] = a * amp;
      h0[(j * N + i) * 2 + 1] = b * amp;
      varSum += P;
      slopeVar += P * k * k;
      curvVar += P * k ** 4;
    }
  const out = new Float32Array(N * N * 4),
    om = new Float32Array(N * N);
  const w0 = (2 * Math.PI) / loopT;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const kx = dk * (i < N / 2 ? i : i - N),
        kz = dk * (j < N / 2 ? j : j - N);
      const k = Math.hypot(kx, kz);
      const ni = (N - i) % N,
        nj = (N - j) % N;
      const idx = j * N + i;
      out[idx * 4] = h0[idx * 2];
      out[idx * 4 + 1] = h0[idx * 2 + 1];
      out[idx * 4 + 2] = h0[(nj * N + ni) * 2];
      out[idx * 4 + 3] = -h0[(nj * N + ni) * 2 + 1];
      om[idx] = k === 0 ? 0 : Math.max(1, Math.round(omega(k, depth) / w0)) * w0;
    }
  return { h0: out, omega: om, Hs: 4 * Math.sqrt(varSum), mss: slopeVar, curvVar };
}

export function eckv({ U10, F, gammaOverride }) {
  const X = (G * F) / (U10 * U10);
  const Omega = 0.84 * Math.pow(Math.tanh(Math.pow(X / 2.2e4, 0.4)), -0.75);
  const kp = (G * Omega * Omega) / (U10 * U10);
  const cp = Math.sqrt(G / kp);
  const km = 370,
    cm = 0.23;
  const Cd = 1e-5 * (-0.16 * U10 * U10 + 9.67 * U10 + 80.58);
  const ustar = U10 * Math.sqrt(Cd);
  const ap = 0.006 * Math.sqrt(Omega);
  const am = Math.max(0, ustar < cm ? 0.01 * (1 + Math.log(ustar / cm)) : 0.01 * (1 + 3 * Math.log(ustar / cm)));
  const gamma = gammaOverride ?? (Omega < 1 ? 1.7 : 1.7 + 6 * Math.log10(Omega));
  const sig = 0.08 * (1 + 4 / Omega ** 3);
  const c = (k) => Math.sqrt((G / k) * (1 + (k / km) ** 2));
  function B(k) {
    const Lpm = Math.exp(-1.25 * (kp / k) ** 2);
    const Jp = Math.pow(gamma, Math.exp(-((Math.sqrt(k / kp) - 1) ** 2) / (2 * sig * sig)));
    const Bl = 0.5 * ap * (cp / c(k)) * Lpm * Jp * Math.exp(-(Omega / Math.sqrt(10)) * (Math.sqrt(k / kp) - 1));
    const Bh = 0.5 * am * (cm / c(k)) * Lpm * Jp * Math.exp(-0.25 * (k / km - 1) ** 2);
    return Bl + Bh;
  }
  function Delta(k) {
    return Math.tanh(Math.log(2) / 4 + 4 * Math.pow(c(k) / cp, 2.5) + ((0.13 * ustar) / cm) * Math.pow(cm / c(k), 2.5));
  }
  function psi(kx, kz, dir = 0) {
    const k = Math.hypot(kx, kz);
    let th = Math.atan2(kz, kx) - dir;
    th = Math.atan2(Math.sin(th), Math.cos(th));
    if (Math.abs(th) > Math.PI / 2) return 0;
    const D = 2 * (1 / (2 * Math.PI)) * (1 + Delta(k) * Math.cos(2 * th));
    return ((B(k) / k ** 3) * D) / k;
  }
  return { B, psi, Delta, Omega, kp, cp, ustar, am, ap, gamma };
}
