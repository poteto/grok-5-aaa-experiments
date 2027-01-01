export const MELLOR = [
  { rho: 100, E: null, strength: [2e3, 4e3], shear: null, collapse: [1.5e3, 3e3] },
  { rho: 150, E: [0.3e6, 1e6], strength: [2e3, 7e3], shear: [0.3e3, 1e3], collapse: [2e3, 5e3] },
  { rho: 200, E: [0.9e6, 3e6], strength: [4e3, 15e3], shear: [0.5e3, 3e3], collapse: [5e3, 10e3] },
  { rho: 250, E: [3e6, 8e6], strength: [10e3, 30e3], shear: [1e3, 7e3], collapse: [10e3, 18e3] },
];

export const ABELE_GOW = {
  stresses: [1e4, 1e5, 1e6],
  rows: [
    [100, 130, 300, 500],
    [150, 190, 340, 550],
    [200, 235, 395, 600],
    [250, 280, 430, 630],
  ],
};

function agRow(rho0) {
  const R = ABELE_GOW.rows;
  const top = R[R.length - 1][0];
  if (rho0 < R[0][0] || rho0 > top) {
    const r = rho0 < R[0][0] ? R[0] : R[R.length - 1],
      fade = rho0 > top ? Math.max(0, 1 - (rho0 - top) / (917 - top)) : 1;
    return [1, 2, 3].map((i) => rho0 * Math.pow(r[i] / r[0], fade));
  }
  let i = 0;
  while (i < R.length - 2 && rho0 > R[i + 1][0]) i++;
  const u = (rho0 - R[i][0]) / (R[i + 1][0] - R[i][0]);
  return [1, 2, 3].map((j) => R[i][j] + u * (R[i + 1][j] - R[i][j]));
}

export function abeleGowDensity(rho0, p) {
  if (!(p > 0)) return rho0;
  const [a, b, c] = agRow(rho0),
    x = Math.log10(p / 1e4);
  const rho = x <= 1 ? a * Math.pow(b / a, x) : b * Math.pow(c / b, x - 1);
  return Math.min(917, Math.max(rho0, rho));
}

export function abeleGowStress(rho0, rho) {
  const [a, b, c] = agRow(rho0);
  rho = Math.max(rho, rho0);
  return rho <= b
    ? 1e4 * Math.pow(10, Math.log(rho / a) / Math.log(b / a))
    : 1e5 * Math.pow(10, Math.log(rho / b) / Math.log(c / b));
}
export const abeleGowSink = (h, rho0, p) => h * (1 - rho0 / abeleGowDensity(rho0, p));

export function abeleGowColumn(rho0) {
  const [a, b] = agRow(rho0),
    n = Math.log(10) / Math.log(b / a);
  return { strength: 1e4 / Math.pow(a / rho0, n), hardening: n };
}

export function abeleGowPreset(name, rho0, layer = 0.1, base = 'snow.fresh') {
  const { strength, hardening } = abeleGowColumn(rho0),
    src = `fitted to Abele & Gow 1975 confined compression at 10 and 100 kPa, rho0 ${rho0}`;
  const d = (value, unit) => ({ value, unit, basis: 'derived', source: src });
  return {
    [name]: {
      base,
      density: d(rho0, 'kg/m3'),
      strength: d(strength, 'Pa'),
      hardening: d(hardening, '-'),
      depthGain: d(0, '1/m'),
      bulb: d(0, '-'),
      layer: {
        value: layer,
        unit: 'm',
        basis: 'estimate',
        source: 'column height; the tests used 2.5-12.7 cm samples',
      },
    },
  };
}

export const richmondTraction = (p) => (p > 0 ? 851 * Math.pow(p / 1000, 0.823) : 0);

export const richmondTractionAt = (p, slip) => richmondTraction(p) * Math.min(1, Math.max(0, slip) / 0.2);
export function richmondSink(h, rho0, p) {
  const rf = p > 7e5 ? 650 : p > 3.5e5 ? 600 : p > 2.1e5 ? 550 : 500;
  return h * Math.max(0, 1 - rho0 / rf);
}

export const bumpShear = (aspect) => 1e3 * (4.8 * aspect + 1.5);

export const CHI_ROTH = [
  ['dog', 9.1, 947, 10.6, 7.0, 39.8, 28.8],
  ['dog', 10, 2412, 12.0, 9.5, 56.2, 45.7],
  ['dog', 25, 3419, 12.6, 12.5, 139.8, 103.1],
  ['maned wolf', 20, 2335, 10.3, 13.8, 108.1, 54.0],
  ['cat', 4.2, 641, 6.5, 6.5, 18.7, 18.5],
].map(([animal, mass, A, tf, th, kf, kh]) => ({
  animal,
  mass,
  area: A * 1e-6,
  fore: { thickness: tf / 1e3, k: kf * 1e3 },
  hind: { thickness: th / 1e3, k: kh * 1e3 },
}));

export const chiRothStiffness = (mass, side = 'fore') => mass * (side === 'hind' ? 3200 : 4500);

export function padCurve(k, F0, toe = 0.05) {
  const a = toe * F0;
  return { a, b: k / (F0 + a), k, F0 };
}
export const padForce = (C, y) => (y > 0 ? C.a * Math.expm1(C.b * y) : 0);
export const padDepth = (C, F) => (F > 0 ? Math.log1p(F / C.a) / C.b : 0);
export const padTangent = (C, F) => C.b * (Math.max(0, F) + C.a);
export const chiRothPad = (mass, side = 'fore', load = (mass * 9.81) / 4, toe = 0.05) =>
  padCurve(chiRothStiffness(mass, side), load, toe);

export const MIAO = { stroke: 0.007, k: [2100, 3000, 8900, 25000, 75000], curve: { a: 1.65, b: 640 } };

export const ITO_MAMIYA = { p0: 49, pMax: 4900, T0: 0.0218, strainMax: 0.5, linearity: 0.31 };

export const itoExponent = (F = ITO_MAMIYA) => 2 / F.linearity - 1;

export const itoStrain = (p, F = ITO_MAMIYA) => (p > 0 ? F.strainMax * Math.pow(p / F.pMax, 1 / itoExponent(F)) : 0);
export const itoPressure = (e, F = ITO_MAMIYA) => (e > 0 ? F.pMax * Math.pow(e / F.strainMax, itoExponent(F)) : 0);
export const itoWork = (F = ITO_MAMIYA) => F.linearity * 0.5 * F.pMax * F.strainMax * F.T0;

export function coatStrain(p, toe = 0.25, F = ITO_MAMIYA) {
  if (!(p > 0)) return 0;
  return toe * Math.min(1, p / F.p0) + (1 - toe) * Math.min(0.9, itoStrain(Math.max(0, p - F.p0), F));
}

export function fitCoatK(toe = 0.25, lo = 50, hi = 5000, F = ITO_MAMIYA) {
  const ps = [],
    cs = [];
  for (let i = 0; i <= 40; i++) {
    const p = lo * Math.pow(hi / lo, i / 40);
    ps.push(p);
    cs.push(coatStrain(p, toe, F));
  }
  let best = 0,
    err = Infinity;
  for (let K = 5; K <= 1500; K += 1) {
    let e = 0;
    for (let i = 0; i < ps.length; i++) {
      const d = 1 - Math.pow(1 + ps[i] / K, -1 / 3) - cs[i];
      e += d * d;
    }
    if (e < err) {
      err = e;
      best = K;
    }
  }
  return best;
}
export const vanWyk = (phi, E = 4e9, k = 0.01) => k * E * phi ** 3;

export const BIRCH_WOOD = { paper: [8.1e9, 44e6], yellow: [10.3e9, 57e6], sweet: [11.4e9, 65e6] };

export const BARLEY_STRAW = { D: 3.84e-3, wall: 0.49e-3, E: 2.49e9, EI: 17.9e-3, strength: 46e6, moment: 0.18 };
export function tubeSection(D, wall) {
  const d = Math.max(0, D - 2 * wall),
    I = (Math.PI / 64) * (D ** 4 - d ** 4);
  return { I, fill: I / ((Math.PI / 64) * D ** 4) };
}
