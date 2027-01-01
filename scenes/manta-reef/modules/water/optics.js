export const WATER_TYPES = {
  IB: {
    a: [0.294, 0.107, 0.072, 0.025],
    b: [0.047, 0.053, 0.055, 0.066],
    bb: [0.0013, 0.0017, 0.0018, 0.0028],
    Kd: [0.314, 0.101, 0.07, 0.035],
    betaD: [0.292, 0.104, 0.076, 0.045],
    c: [0.325, 0.143, 0.116, 0.091],
  },
  reefPlus: {
    a: [0.296, 0.096, 0.068, 0.024],
    b: [0.089, 0.1, 0.104, 0.123],
    bb: [0.002, 0.0026, 0.0027, 0.0038],
    Kd: [0.314, 0.096, 0.07, 0.036],
    betaD: [0.303, 0.111, 0.088, 0.061],
    c: [0.367, 0.184, 0.163, 0.147],
  },
};

export const M_BANDS_TO_RGB = [
  [0.844, 1.203, -1.034, -0.011],
  [-0.127, -0.03, 1.369, -0.211],
  [-0.027, 0.165, -0.414, 1.281],
];

export const A_RGB_TO_BANDS = [
  [0.776, 0.098, 0.105],
  [0.346, 0.613, 0.051],
  [0.08, 0.785, 0.134],
  [-0.012, 0.202, 0.808],
];

export const IOR = 1.34;
export const F10 = 0.69;

export function mixWater(t) {
  const A = WATER_TYPES.IB,
    B = WATER_TYPES.reefPlus,
    o = {};
  for (const k of Object.keys(A)) o[k] = A[k].map((v, i) => v + (B[k][i] - v) * t);
  return o;
}

export function rgbToBands(c) {
  return A_RGB_TO_BANDS.map((r) => Math.max(0, r[0] * c[0] + r[1] * c[1] + r[2] * c[2]));
}
export function bandsToRgb(b) {
  return M_BANDS_TO_RGB.map((r) => r[0] * b[0] + r[1] * b[1] + r[2] * b[2] + r[3] * b[3]);
}

export function fresnel(cosI, n1, n2) {
  const sinT2 = (n1 / n2) ** 2 * (1 - cosI * cosI);
  if (sinT2 >= 1) return 1;
  const cosT = Math.sqrt(1 - sinT2);
  const rs = (n1 * cosI - n2 * cosT) / (n1 * cosI + n2 * cosT);
  const rp = (n2 * cosI - n1 * cosT) / (n2 * cosI + n1 * cosT);
  return 0.5 * (rs * rs + rp * rp);
}

export function deriveCoefficients(w) {
  const cEff = w.a.map((a, i) => a + (1 - F10) * w.b[i]);
  const omega = w.b.map((b, i) => b / (w.a[i] + b));
  const msWeight = omega.map((o) => 0.33 * o * o);
  const R = w.bb.map((bb, i) => (0.33 * bb) / w.a[i]);
  return { cEff, cBeam: cEff, omega, msWeight, R };
}

export function bandWhiteBalance(K, depth, { strength = 0.8, cap = [6, 3, 2, 1], tint = [1, 1, 1, 1] } = {}) {
  return K.map((k, i) => Math.min(Math.exp(strength * depth * (k - K[3])), cap[i]) * tint[i]);
}

export function cameraMatrix({ redFill = 0.0, redFillBlue = 0.0 } = {}) {
  const M = M_BANDS_TO_RGB;
  const R = M[0].map((v, i) => v + redFill * (M[1][i] - redFillBlue * M[2][i]));
  return [R, M[1].slice(), M[2].slice()];
}

const SENSOR = [
  [0.55, 0.38, 0.07, 0],
  [0.02, 0.2, 0.66, 0.12],
  [0, 0.02, 0.16, 0.82],
];
export const sensorDecoder = (k) => SENSOR.map((r, i) => r.map((v, j) => k * v + (1 - k) * M_BANDS_TO_RGB[i][j]));
