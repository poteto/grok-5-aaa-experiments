export const GRADE = {
  wbKelvin: 5300,
  wbTint: 0.0,
  shadowTint: [0.9, 0.98, 1.12],
  shadowTintStrength: 1.0,
  highTint: [1.08, 1.01, 0.91],
  highTintStrength: 0.5,
  snowLift: 0.4,
  snowShadeTint: [0.9, 0.98, 1.14],
  snowShadeStrength: 1.0,
  snowContrast: 0.4,
  orangeSat: 0.55,
  orangeHue: 0.25,
  orangeLift: 0.45,
  brightChromaTame: 0.75,
  contrast: 1.3,
  shadowContrast: 1.2,
  saturation: 1.08,
  highlightDesat: 0.25,
  clarity: 0.78,
  blackPoint: 0.006,
  lift: 0.0,
  gain: 1.0,
  coatLift: 0.35,
  coatSat: 0.12,
  sideLitCoatCut: 0.25,
  orangeCompress: 0.1,
  midClarity: 0.6,
  midContrast: 0.2,
  hazeContrast: 0.55,
  hazeClarity: 0.75,
  hazeDesat: 0.06,
  hazeShadeTint: [0.86, 0.97, 1.16],
  hazeShadeStrength: 0.3,
  hazeGlowTint: [1.08, 1.0, 0.88],
  hazeGlowStrength: 0.4,
  hazeGlow: 1.0,
  hazeMid: 1.2,
  hazeOrangeCut: 0.25,
  toe: 1.0,
  shoulder: 1.0,
  subjClar: -1,
  neutralSat: 1,
  farEv: 0,
  midEv: 0,
  snowWarm: 0,
  snowGreen: 0,
  shadeWarm: 0,
  shadeGreen: 0,
  darkWarm: 0,
  fill: 0,
  farSnow: 1,
  vignette: 0.04,
  naturalVignette: 0.3,
  noiseShot: 0.00012,
  noiseRead: 0.000004,
};

function kelvinXY(K) {
  const T = Math.min(25000, Math.max(1667, K));
  const x =
    T <= 4000
      ? -0.2661239e9 / T ** 3 - 0.2343589e6 / T ** 2 + 0.8776956e3 / T + 0.17991
      : -3.0258469e9 / T ** 3 + 2.1070379e6 / T ** 2 + 0.2226347e3 / T + 0.24039;
  const y =
    T <= 2222
      ? -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - 0.20219683
      : T <= 4000
        ? -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
        : 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - 0.37001483;
  return [x, y];
}
const xyY = ([x, y]) => [x / y, 1, (1 - x - y) / y];
const M16 = [
  [0.401288, 0.650173, -0.051461],
  [-0.250268, 1.204414, 0.045854],
  [-0.002079, 0.048952, 0.953127],
];
const RGB2XYZ = [
  [0.4124564, 0.3575761, 0.1804375],
  [0.2126729, 0.7151522, 0.072175],
  [0.0193339, 0.119192, 0.9503041],
];
const mul = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
const mv = (A, v) => A.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
function inv(m) {
  const [a, b, c] = m[0],
    [d, e, f] = m[1],
    [g, h, i] = m[2];
  const A = e * i - f * h,
    B = -(d * i - f * g),
    C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}
const M16I = inv(M16),
  XYZ2RGB = inv(RGB2XYZ);

export function wbMatrix(K, tint = 0) {
  const src = kelvinXY(K),
    dst = kelvinXY(6500);
  src[1] += tint * 0.02;
  const ls = mv(M16, xyY(src)),
    ld = mv(M16, xyY(dst));
  const g = ld.map((v, i) => v / ls[i]);
  const D = [
    [g[0], 0, 0],
    [0, g[1], 0],
    [0, 0, g[2]],
  ];
  const m = mul(XYZ2RGB, mul(M16I, mul(D, mul(M16, RGB2XYZ))));
  const w = mv(m, [1, 1, 1]);
  const y = 0.2126 * w[0] + 0.7152 * w[1] + 0.0722 * w[2];
  return m.map((r) => r.map((v) => v / y));
}

export const GRADE_VEC4S = 20;
export function packGrade(G, out = new Float32Array(GRADE_VEC4S * 4)) {
  const m = wbMatrix(G.wbKelvin, G.wbTint);
  out.set([...m[0], 0, ...m[1], 0, ...m[2], 0], 0);
  out.set([...G.shadowTint, G.shadowTintStrength], 12);
  out.set([...G.highTint, G.highTintStrength], 16);
  out.set([G.contrast, G.saturation, G.orangeSat, G.brightChromaTame], 20);
  out.set([G.blackPoint, G.lift, G.gain, G.highlightDesat], 24);
  out.set([G.vignette, G.noiseShot, G.noiseRead, G.snowLift], 28);
  out.set([...G.snowShadeTint, G.snowShadeStrength], 32);
  out.set([G.snowContrast, G.orangeHue, G.orangeLift, G.shadowContrast], 36);
  out.set([G.clarity, G.coatLift, G.coatSat, G.hazeDesat], 40);
  out.set([...G.hazeShadeTint, G.hazeShadeStrength], 44);
  out.set([G.hazeContrast, G.hazeClarity, G.hazeGlow, G.hazeMid], 48);
  out.set([...G.hazeGlowTint, G.hazeGlowStrength], 52);
  out.set([G.midClarity, G.midContrast, 0, 0], 56);
  out.set([G.hazeOrangeCut, G.sideLitCoatCut, G.naturalVignette, G.orangeCompress], 60);
  out.set(
    [
      G.toe,
      G.shoulder,
      G.subjClar,
      G.neutralSat,
      G.farEv,
      G.midEv,
      G.snowWarm,
      G.snowGreen,
      G.shadeWarm,
      G.shadeGreen,
      G.darkWarm,
      G.fill,
      G.farSnow,
      0,
      0,
      0,
    ],
    64,
  );
  return out;
}
