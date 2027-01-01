const g = (x, m, a, b) => {
  const t = (x - m) * (x < m ? a : b);
  return Math.exp(-0.5 * t * t);
};
export function planck(T, soot = 1) {
  let X = 0,
    Y = 0,
    Z = 0;
  for (let l = 390; l <= 720; l += 10) {
    const e = (1 / (Math.pow(l / 550, 5) * (Math.exp(1.4388e7 / (l * T)) - 1))) * Math.pow(550 / l, soot);
    X +=
      e *
      (1.056 * g(l, 599.8, 0.0264, 0.0323) + 0.362 * g(l, 442.0, 0.0624, 0.0374) - 0.065 * g(l, 501.1, 0.049, 0.0382));
    Y += e * (0.821 * g(l, 568.8, 0.0213, 0.0247) + 0.286 * g(l, 530.9, 0.0613, 0.0322));
    Z += e * (1.217 * g(l, 437.0, 0.0845, 0.0278) + 0.681 * g(l, 459.0, 0.0385, 0.0725));
  }
  return [
    Math.max(0, 3.2406 * X - 1.5372 * Y - 0.4986 * Z),
    Math.max(0, -0.9689 * X + 1.8758 * Y + 0.0415 * Z),
    Math.max(0, 0.0557 * X - 0.204 * Y + 1.057 * Z),
    Y,
  ];
}

const LOCUS = [
  [45, 0.064, 0.294, 0.093],
  [70, 0.098, 0.305, 0.074],
  [86, 0.126, 0.303, 0.063],
  [100, 0.146, 0.32, 0.061],
  [116, 0.168, 0.346, 0.063],
  [132, 0.193, 0.374, 0.065],
  [146, 0.224, 0.386, 0.059],
  [160, 0.264, 0.394, 0.049],
  [174, 0.309, 0.408, 0.042],
  [188, 0.355, 0.435, 0.038],
  [202, 0.408, 0.471, 0.029],
  [216, 0.466, 0.526, 0.014],
  [230, 0.547, 0.606, 0.016],
  [240, 0.662, 0.679, 0.028],
  [246, 0.778, 0.757, 0.049],
  [251, 1.061, 0.822, 0.081],
  [254, 1.466, 0.967, 0.166],
  [256, 2.2, 1.0, 0.3],
];

const LOCUS2 = [
  [50, 0.12, 0.36, 0.12],
  [70, 0.16, 0.36, 0.08],
  [90, 0.225, 0.35, 0.03],
  [110, 0.3, 0.34, 0.0],
  [130, 0.37, 0.36, 0.0],
  [150, 0.43, 0.4, 0.0],
  [170, 0.5, 0.45, 0.0],
  [190, 0.6, 0.5, 0.0],
  [205, 0.75, 0.54, 0.0],
  [220, 0.98, 0.58, 0.0],
  [232, 1.25, 0.61, 0.0],
  [242, 1.5, 0.63, 0.02],
  [250, 1.9, 0.65, 0.06],
  [256, 2.6, 0.66, 0.1],
];

export function locus(g, L = {}) {
  const expo = L.expo ?? 1.1,
    sat = L.sat ?? 1,
    bl = L.blueK ?? 1,
    LOCUS_ = L.rich ? LOCUS2 : LOCUS;
  let k = 0;
  while (k < LOCUS_.length - 2 && LOCUS_[k + 1][0] < g) k++;
  const a = LOCUS_[k],
    b = LOCUS_[k + 1],
    u = Math.min(1, Math.max(0, (g - a[0]) / (b[0] - a[0])));
  let r = Math.exp(Math.log(a[1]) * (1 - u) + Math.log(b[1]) * u);
  if (g < 45) r *= Math.max(0, g / 45) ** 1.5;
  const gr = (a[2] + (b[2] - a[2]) * u) / sat,
    br = (a[3] + (b[3] - a[3]) * u) * bl;
  r *= expo;
  return [r, r * gr, r * br];
}

const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function responseRamp(L, n = 256) {
  const C = L.curve || [
      [-4, 80],
      [-2, 130],
      [-0.5, 190],
      [1, 240],
      [2.5, 256],
    ],
    sh = L.shift ?? 0,
    out = new Float32Array(n * 4);
  const c0 = L.covLo ?? 0.3,
    c1 = L.covHi ?? 0.85,
    g0 = L.covG0 ?? 90,
    g1 = L.covG1 ?? 245,
    toe = L.toe ?? 1.5;
  for (let i = 0; i < n; i++) {
    const le = -8 + (16 * i) / (n - 1) + sh;
    let g;
    if (le <= C[0][0]) g = C[0][1] * Math.max(0, 1 - (C[0][0] - le) / toe);
    else if (le >= C[C.length - 1][0]) g = C[C.length - 1][1];
    else {
      let k = 0;
      while (C[k + 1][0] < le) k++;
      const u = (le - C[k][0]) / Math.max(1e-6, C[k + 1][0] - C[k][0]);
      g = C[k][1] + (C[k + 1][1] - C[k][1]) * u;
    }
    const fl = L.floor ?? 0,
      top = L.floorTop ?? 215,
      g2 = fl > 0 && g < top ? fl + ((top - fl) * Math.max(0, g - 80)) / (top - 80) : g;
    const c = locus(g2, L),
      dim = fl > 0 ? Math.min(1, g / 80) ** (L.floorG ?? 1.5) : 1;
    const cov = (c0 + (c1 - c0) * sstep(g0, g1, g)) * sstep(10, 80, g) * (fl > 0 ? dim : 1);
    out.set([c[0] * dim, c[1] * dim, c[2] * dim, cov], i * 4);
  }
  return out;
}
