export const ATLAS = { cols: 8, rows: 4, pad: 0.03 };
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  ss = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
const S = Math.sin,
  PI = Math.PI,
  P = Math.pow;

export const OUTLINE = {
  fig: (v) => P(Math.max(0, S(PI * P(v, 0.9))), 0.75) * (1 - 0.35 * ss(0.8, 1, v)),
  ovate: (v) => P(Math.max(0, S(PI * P(v, 0.7))), 0.8) * (1 - 0.3 * ss(0.75, 1, v)),
  lance: (v) => P(Math.max(0, S(PI * P(v, 0.8))), 0.95),
  obovate: (v) => P(Math.max(0, S(PI * P(v, 1.3))), 0.7),
  heart: (v) => P(Math.max(0, S(PI * (0.25 + 0.75 * P(v, 0.75)))), 0.9) * (1 - 0.3 * ss(0.7, 1, v)),
  paddle: (v) => P(Math.max(0, S(PI * P(v, 0.85))), 0.62) * (1 - 0.2 * ss(0.8, 1, v)),
  strap: (v) => Math.min(1, 0.4 + v * 5) * P(Math.max(0, 1 - v * v), 0.9),
  frond: (v) => P(Math.max(0, S(PI * (0.18 + 0.82 * v))), 0.8),
  petal: (v) => P(Math.max(0, S(PI * (0.04 + 0.96 * P(v, 1.5)))), 0.6) * (v > 0.97 ? (1 - v) / 0.03 : 1),
  disc: (v) => Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 2)),
};

export const CELLS = {
  fig: [0, 4, 'fig', 0.23, 0, 0.1],
  shrub: [4, 3, 'ovate', 0.24, 0, 0.1],
  shrub2: [7, 3, 'lance', 0.2, 0, 0.08],
  heart: [10, 4, 'heart', 0.32, 0, 0.12],
  broad: [14, 4, 'paddle', 0.2, 8, 0.1],
  fern: [18, 3, 'frond', 0.3, 2, 0.08],
  palm: [21, 2, 'strap', 0.11, 1, 0],
  petal: [23, 2, 'petal', 0.4, 3, 0],
  floret: [25, 2, 'disc', 0.5, 3, 0],
  scrap: [27, 2, 'disc', 0.5, 7, 0],
  fibre: [29, 1, 'disc', 0.5, 9, 0],
  solid: [31, 1, 'disc', 0.5, 10, 0],
};
