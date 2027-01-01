//
//
//
//

export const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
//
export function knots(K) {
  const n = K.length,
    M = K.map((k, i) => {
      const a = K[Math.max(0, i - 1)],
        b = K[Math.min(n - 1, i + 1)];
      return (b[1] - a[1]) / (b[0] - a[0]);
    });
  return (t) => {
    if (t <= K[0][0]) return K[0][1];
    if (t >= K[n - 1][0]) return K[n - 1][1];
    let i = 0;
    while (K[i + 1][0] < t) i++;
    const L = K[i + 1][0] - K[i][0],
      u = (t - K[i][0]) / L,
      u2 = u * u,
      u3 = u2 * u;
    return (
      (2 * u3 - 3 * u2 + 1) * K[i][1] +
      (u3 - 2 * u2 + u) * M[i] * L +
      (3 * u2 - 2 * u3) * K[i + 1][1] +
      (u3 - u2) * M[i + 1] * L
    );
  };
}

//
export const troughZ = knots([
  [-11000, 10500],
  [-7500, 7400],
  [-5000, 5000],
  [-3000, 3100],
  [-1500, 2000],
  [0, 1550],
  [1800, 1350],
  [4000, 1500],
  [7000, 2300],
  [11000, 2600],
]);
export const troughY = (x) => -320 - x * 0.008;

//
export const basinX = knots([
  [-7000, -2600],
  [-5200, -2100],
  [-3800, -1300],
  [-2600, -950],
  [-1600, -480],
  [-900, -220],
  [-400, -50],
  [-150, 0],
  [300, 10],
  [900, 60],
]);
export const basinY = knots([
  [-7000, 900],
  [-5600, 620],
  [-4400, 330],
  [-3200, 150],
  [-2300, 70],
  [-1500, 25],
  [-800, 0],
  [-300, -4],
  [200, 0],
  [1400, -300],
]);
export const basinW = knots([
  [-6000, 150],
  [-4000, 250],
  [-2800, 600],
  [-1800, 900],
  [-1100, 1100],
  [-600, 1100],
  [-250, 1000],
  [300, 900],
]);

//
export const lipZ = knots([
  [-4000, 1900],
  [-2600, 1220],
  [-1600, 780],
  [-1170, 510],
  [-940, 315],
  [-670, 160],
  [-480, 152],
  [-280, 128],
  [-180, 92],
  [-75, 68],
  [0, 50],
  [60, 36],
  [120, 20],
  [220, -30],
  [400, -40],
  [800, 40],
  [1600, -60],
  [3000, -150],
  [5000, 300],
]);

//
export const polar = (az, r) => [Math.cos((az * Math.PI) / 180) * r, Math.sin((az * Math.PI) / 180) * r];

//
export const SUMMITS = [
  ['horn', -169, 6000, 1610, 'horn'],
  ['cirque massif', -86, 6200, 1750, 'ice'],
  ['stepped wall', -124, 5600, 1120, 'ridge'],
  ['saw crest', -58, 6400, 1400, 'saw'],
  ['far towers', -190, 7200, 1050, 'tower'],
  ['east twins', -38, 7000, 1400, 'ridge'],
  ['scarp', -14, 7000, 1300, 'scarp'],
  ['south horn', 62, 7800, 1350, 'horn'],
  ['south ice', 98, 8000, 1250, 'ice'],
  ['south saw', 28, 8200, 1100, 'saw'],
];
