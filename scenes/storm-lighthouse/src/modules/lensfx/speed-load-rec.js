export const N = 128,
  SIZE = 256,
  CELL = SIZE / N;
export let X0 = -150,
  Z0 = -90;
export const T0 = -3,
  RATE = 8,
  NF = 80,
  DT = 1 / RATE;

export const DRIVE = {
  reflect: 1.3,
  wash: 0.8,
  next: 1,
  boil: 1,
  wing: 1,
  emit: 1,
  ambient: 0.5,
  crestRoll: 1,
  reach: 1,
  inside: 0.8,
  pre: 0.5,
  crestW: 0.7,
  tEnd: 6.2,
  tStart: -2.6,
  lobes: 380,
  flank: 0,
  line: 0,
  fan: 1,
  measW: 2.4,
  guard: 13,
  lateAt: 2.4,
  lateIn: 0.8,
  gather: 0,
  patch: 30,
  calm: 0,
  keepTr: 1,
  keepRoll: 1,
};

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const NN = N * N;
const X = (i) => X0 + (i + 0.5) * CELL,
  Z = (k) => Z0 + (k + 0.5) * CELL,
  T = (f) => T0 + f * DT;
const fIdx = (t) => clamp(Math.round((t - T0) * RATE), 0, NF - 1);

function blur(a, r = 1, passes = 2) {
  const tmp = new Float32Array(NN),
    w = 1 / (2 * r + 1);
  for (let p = 0; p < passes; p++) {
    for (let k = 0; k < N; k++) {
      const o = k * N;
      let s = 0;
      for (let i = -r; i <= r; i++) s += a[o + clamp(i, 0, N - 1)];
      for (let i = 0; i < N; i++) {
        tmp[o + i] = s * w;
        s += a[o + Math.min(N - 1, i + r + 1)] - a[o + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += tmp[clamp(k, 0, N - 1) * N + i];
      for (let k = 0; k < N; k++) {
        a[k * N + i] = s * w;
        s += tmp[Math.min(N - 1, k + r + 1) * N + i] - tmp[Math.max(0, k - r) * N + i];
      }
    }
  }
  return a;
}
function pct(arr, q) {
  if (!arr.length) return 0;
  const a = Float32Array.from(arr).sort();
  return a[Math.min(a.length - 1, Math.floor(q * a.length))];
}

const NF0 = NF;
let NFX = NF;
export function buildDrive(src, bedAt, opt = {}) {
  const NM = NF0,
    NF = (NFX = src.tail ? clamp(Math.ceil((src.tail.end + 0.25 - T0) * RATE) + 1, NF0, 128) : NF0);
  const fIdx = (t) => clamp(Math.round((t - T0) * RATE), 0, NF - 1);
  const O = { ...DRIVE, ...(src.tune || {}), ...opt };
  [X0, Z0] = src.origin || [-150, -90];
  const box = src.box;
  const bed = new Float32Array(NN),
    shore = new Float32Array(NN);
  for (let k = 0; k < N; k++)
    for (let i = 0; i < N; i++) {
      const b = bedAt(X(i), Z(k));
      bed[k * N + i] = Number.isFinite(b) ? b : -20;
    }
  const rock = new Float32Array(NN);
  for (let q = 0; q < NN; q++) rock[q] = bed[q] > -0.5 ? 1 : 0;
  const rockB = blur(Float32Array.from(rock), 2, 1);
  for (let q = 0; q < NN; q++) shore[q] = rock[q] && rockB[q] > 0.3 ? 0 : 1e3;
  const d1 = CELL,
    d2 = CELL * 1.4142;
  for (let k = 0; k < N; k++)
    for (let i = 0; i < N; i++) {
      const q = k * N + i;
      let s = shore[q];
      if (i > 0) s = Math.min(s, shore[q - 1] + d1);
      if (k > 0) {
        s = Math.min(s, shore[q - N] + d1);
        if (i > 0) s = Math.min(s, shore[q - N - 1] + d2);
        if (i < N - 1) s = Math.min(s, shore[q - N + 1] + d2);
      }
      shore[q] = s;
    }
  for (let k = N - 1; k >= 0; k--)
    for (let i = N - 1; i >= 0; i--) {
      const q = k * N + i;
      let s = shore[q];
      if (i < N - 1) s = Math.min(s, shore[q + 1] + d1);
      if (k < N - 1) {
        s = Math.min(s, shore[q + N] + d1);
        if (i < N - 1) s = Math.min(s, shore[q + N + 1] + d2);
        if (i > 0) s = Math.min(s, shore[q + N - 1] + d2);
      }
      shore[q] = s;
    }
  for (let q = 0; q < NN; q++) shore[q] = Math.min(shore[q], 150);
  const shs = blur(Float32Array.from(shore), 3, 2);
  const nx_ = new Float32Array(NN),
    nz_ = new Float32Array(NN);
  for (let k = 1; k < N - 1; k++)
    for (let i = 1; i < N - 1; i++) {
      const q = k * N + i,
        gx = shs[q + 1] - shs[q - 1],
        gz = shs[q + N] - shs[q - N],
        l = Math.hypot(gx, gz) || 1;
      nx_[q] = gx / l;
      nz_[q] = gz / l;
    }
  const inside = new Float32Array(NN),
    outD = new Float32Array(NN);
  for (let k = 0; k < N; k++)
    for (let i = 0; i < N; i++) {
      const q = k * N + i,
        x = X(i),
        z = Z(k);
      const ex = Math.max(box[0] - x, x - box[2]),
        ez = Math.max(box[1] - z, z - box[3]);
      const d = src.outAt
        ? src.outAt(x, z)
        : Math.hypot(Math.max(ex, 0), Math.max(ez, 0)) + Math.min(Math.max(ex, ez), 0);
      outD[q] = d;
      inside[q] = 1 - sm(-8, 4, d);
    }
  const F = NF * NN;
  const H = new Float32Array(F),
    U = new Float32Array(F),
    V = new Float32Array(F),
    FO = new Float32Array(F),
    FR = new Float32Array(F),
    TR = new Float32Array(F),
    OWN = new Float32Array(F);
  const o = new Float32Array(8);
  const [s0, s1] = src.span;
  const active = [];
  for (let q = 0; q < NN; q++) if (src.carried || outD[q] < 6) active.push(q);
  for (let f = 0; f < NF; f++) {
    const t = clamp(T(f), s0, s1),
      b = f * NN;
    for (const q of active) {
      src.sample(X(q % N), Z((q / N) | 0), t, o);
      H[b + q] = o[0];
      U[b + q] = o[1];
      V[b + q] = o[2];
      FO[b + q] = o[3];
      FR[b + q] = o[4];
      TR[b + q] = o[5];
      OWN[b + q] = o[6];
    }
  }
  const open = (q) => shore[q] > 3;
  const lipOf = (f, k, xa, xb, needW) => {
    const b = f * NN + k * N;
    let best = -1e9,
      bi = -1,
      lo = 1e9;
    const i0 = clamp(Math.floor((xa - X0) / CELL), 0, N - 1),
      i1 = clamp(Math.floor((xb - X0) / CELL), 0, N - 1);
    for (let i = i0; i <= i1; i++) {
      const q = k * N + i;
      if (shore[q] < 3) continue;
      if (needW && Math.max(TR[b + i], OWN[b + i]) < 0.3) continue;
      const h = H[b + i];
      if (h > best) {
        best = h;
        bi = i;
      }
      if (h < lo) lo = h;
    }
    if (bi < 0) return null;
    let i = bi;
    const thr = best - Math.max(0.8, 0.12 * (best - Math.min(lo, 0)));
    while (i < N - 2 && H[b + i + 1] > thr && shore[k * N + i + 1] >= 3 && i - bi < 15) i++;
    const h0 = H[b + i],
      h1_ = H[b + i + 1],
      fr = h0 > h1_ ? clamp((h0 - thr) / (h0 - h1_)) : 0;
    return [X(i) + fr * CELL, best, lo];
  };
  const ta = Math.max(s0 + 0.1, -1.6),
    tb = -0.4;
  const track = [];
  for (let f = fIdx(ta); f <= fIdx(tb); f++) {
    let sx = 0,
      sw = 0,
      top = 0,
      low = 1e9;
    for (let k = 0; k < N; k++) {
      const z = Z(k);
      if (z < box[1] + 6 || z > box[3] - 6) continue;
      const L = lipOf(f, k, box[0] + 2, 8, false);
      if (!L) continue;
      if (L[2] < low) low = L[2];
      if (L[1] > 1) {
        sx += L[0] * L[1];
        sw += L[1];
        top = Math.max(top, L[1]);
      }
    }
    if (sw > 0) track.push([T(f), sx / sw, top, low]);
  }
  let c = src.wave?.c || 12,
    xc0 = -8,
    top = src.wave?.H || 12,
    low = -4;
  if (track.length >= 3) {
    let mt = 0,
      mx = 0;
    for (const [t, x] of track) {
      mt += t;
      mx += x;
    }
    mt /= track.length;
    mx /= track.length;
    let a = 0,
      b = 0;
    for (const [t, x] of track) {
      a += (t - mt) * (x - mx);
      b += (t - mt) ** 2;
    }
    const cf = b > 0 ? a / b : c;
    if (cf > 6 && cf < 22) c = src.carried && src.wave?.c ? src.wave.c : clamp(cf, c * 0.85, c * 1.15);
    xc0 = clamp(mx - c * mt, -40, 10);
    top = clamp(
      pct(
        track.map((r) => r[2]),
        0.7,
      ),
      5,
      20,
    );
    low = clamp(
      pct(
        track.map((r) => r[3]),
        0.5,
      ),
      -10,
      0,
    );
  }
  const Hw = clamp(top - low, 8, 24);
  const depth = src.wave?.depth || 14;
  const cRef = clamp(Math.min(Math.sqrt(9.81 * depth), Math.max(c, 10.5)), 8, 13);
  const rowX = new Float32Array(NF * N),
    rowH = new Float32Array(NF * N),
    rowK = new Float32Array(NF * N);
  const zc = (box[1] + box[3]) / 2,
    zHalf = (box[3] - box[1]) / 2;
  const wing = (z) => Math.max(0, Math.abs(z - zc) - zHalf * 0.6);
  const HL = O.line > 0 && src.hostLine ? src.hostLine : null;
  const hostX = new Float32Array(N);
  if (HL) for (let k = 0; k < N; k++) hostX[k] = HL.x(Z(k));
  return null;
}
