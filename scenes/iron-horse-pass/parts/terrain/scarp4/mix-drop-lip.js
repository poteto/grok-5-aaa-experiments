//
//
//

const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  ss = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  mix = (a, b, t) => a + (b - a) * t;
export const key = (K, u) => {
  if (u <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++)
    if (u <= K[i][0]) {
      const a = K[i - 1],
        b = K[i];
      return mix(a[1], b[1], ss(a[0], b[0], u));
    }
  return K[K.length - 1][1];
};

export const LIP = { y0: -102.2, y1: -130, x0: 11, x1: 45 };
export const H = LIP.y0 - LIP.y1;

//
const TAKE = [
  [8, 28.6],
  [12, 28.4],
  [14.5, 27.4],
  [18, 28.2],
  [21, 26.4],
  [23.5, 24.8],
  [26, 25.4],
  [28, 26.8],
  [30.5, 25.6],
  [33, 26.2],
  [35.5, 27.4],
  [38, 26.8],
  [40.5, 25.0],
  [43, 25.8],
  [47, 25.4],
];
export const takeZ = (x) => key(TAKE, x);
//
const SAG = [
  [10, 0.2],
  [13.5, 0.9],
  [16, 0.1],
  [20, 0.3],
  [22.5, 1.9],
  [25, 1.5],
  [27, 0.2],
  [29.5, 0.5],
  [31.5, 1.4],
  [34, 0.1],
  [37.5, 0.3],
  [40.5, 1.5],
  [43, 0.4],
  [46, 0.3],
];
export const sagAt = (x) => key(SAG, x);

//
export const throwAt = (h, k = 1) => (h <= 0 ? 0 : k * 3.9 * Math.sqrt((2 * h) / 9.81) * (1 - 0.004 * h));

//
export const KNOBS = [
  { x: 18.2, r: 2.6, up: 1.8, down: 0.2, lean: -1.0 },
  { x: 35.6, r: 1.9, up: 1.2, down: 0.12, lean: 0.6 },
  { x: 27.6, r: 1.2, up: 0.7, down: 0.05, lean: 0.2, small: 1 },
];

//
const EDGE = {
  '-1': [
    [-0.2, 12.4],
    [0, 12.2],
    [0.1, 12.8],
    [0.25, 12.5],
    [0.36, 10.8],
    [0.54, 10.6],
    [0.66, 9.0],
    [1.1, 7.6],
  ],
  1: [
    [-0.2, 43.6],
    [0, 43.8],
    [0.12, 43.2],
    [0.38, 43.6],
    [0.5, 45.6],
    [0.68, 45.9],
    [0.8, 47.8],
    [1.1, 49.4],
  ],
};
//
export const LEDGES = {
  '-1': [
    [0.3, 1.5],
    [0.59, 1.8],
  ],
  1: [
    [0.43, 2.0],
    [0.73, 1.6],
  ],
};
export const edgeX = (sg, u) => key(EDGE[sg], u);
export const ledgeZ = (sg, u) => {
  let z = 0;
  for (const [a, f] of LEDGES[sg]) z += f * ss(a - 0.02, a + 0.1, u);
  return z;
};
/*                                   */
export const edgeZ = (sg, u) => takeZ(edgeX(sg, 0)) + throwAt(Math.max(0, u) * H, 0.95) + ledgeZ(sg, u);

//
export const ROPES = [
  [12, 16.4, 0.9, 1.4, 0.7, -1, 0],
  [20.0, 28.2, 1.0, 3.8, 1.0, 0, -1],
  [27.4, 34.3, 0.9, 1.2, 0.8, -1, 1],
  [36.9, 44, 0.9, 2.4, 0.75, 1, -1],
];

/*                                 */
export function ropeAt(i, u) {
  const [a, b, , , , kl, kr] = ROPES[i],
    n = ROPES.length,
    uu = Math.max(0, u);
  const side = (x, k, sg) => {
    if (k >= 0) {
      const K = KNOBS[k];
      return x + sg * ((K.r + 1.4) * ss(K.down * 0.3, K.down + 0.3, uu) + 1.2 * uu);
    }
    return x + sg * (0.6 * ss(0, 0.2, uu) + 1.5 * uu);
  };
  return [i === 0 ? edgeX(-1, u) : side(a, kl, -1), i === n - 1 ? edgeX(1, u) : side(b, kr, 1)];
}
