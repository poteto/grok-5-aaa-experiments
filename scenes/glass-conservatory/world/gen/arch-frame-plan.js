const EAVE = 6.2,
  CROWN = 11.0,
  RIDGE = -0.4,
  WT = 8.0;
const roof = (x) => {
  if (x < RIDGE) {
    const u = Math.min(1, Math.max(0, (RIDGE - x) / (RIDGE + 5.5)));
    return WT + (CROWN - WT) * (1 - u * u);
  }
  const u = Math.min(1, (x - RIDGE) / (5.5 - RIDGE)),
    p = 2.2;
  return EAVE + (CROWN - EAVE) * Math.pow(Math.max(0, 1 - Math.pow(u, p)), 1 / p);
};
const rad = (d) => (d * Math.PI) / 180;

const u0 = 12,
  v0 = 46;
export const RING = {
  cx: 0.4,
  cz: -1.2,
  a: 4.0,
  b: 6.0,
  ai: 3.1,
  bi: 4.9,
  out: 0.14,
  y: 4.7,
  g: 0.36,
  rise: 0.95,
  yU: 6.75,
  dome: 1.9,
  ang: [u0, v0, 180 - v0, 180 - u0, 180 + u0, 180 + v0, 360 - v0, 360 - u0].map(rad),
  up: Array.from({ length: 12 }, (_, i) => rad(15 + i * 30)),
};
const COLS = RING.ang.map((t) => [RING.cx + RING.a * Math.cos(t), RING.cz + RING.b * Math.sin(t), 0.09]);

export const STAYS = [
  [-3, 1],
  [0, 1],
  [3, 1],
  [-3, -1],
  [0, -1],
  [3, -1],
];

const PALM = [
  [4.0, -5.8],
  [4.6, 6.0],
];

export const FRAME = {
  L: { eave: EAVE, crown: CROWN, ridgeX: RIDGE },
  roof,
  roof3: null,
  top: 12.5,
  drop: ['frame', 'eaves', 'girder', 'ties', 'glazing', 'repairs', 'gables'],
  columns: COLS,
  solid: STAYS.map(([z, s]) =>
    s > 0 ? [3.2, RING.y - 0.5, z - 0.1, 5.5, RING.y, z + 0.1] : [-5.5, RING.y - 0.5, z - 0.1, -2.4, RING.y, z + 0.1],
  ),
  solidD: (x, y, z) => {
    if (y < 2.8) return 9;
    const R = RING,
      dx = x - R.cx,
      dz = z - R.cz,
      d = Math.hypot(dx, dz) || 1e-3;
    const ei = Math.hypot(dx / (R.ai - 0.12), dz / (R.bi - 0.12)),
      eo = Math.hypot(dx / (R.a + 0.3), dz / (R.b + 0.3));
    return Math.max(R.y - R.g - 0.6 - y, y - R.yU - 0.1, d / ei - d, d - d / eo);
  },
  open: [],
  cull: null,
  paint: null,
  wingOpen: [],
  plant: (p, sp, T) => {
    if (p.mine) return p;
    if (p.species === 'kentia' && PALM.some((q) => T.near(p, q[0], q[1], 0.2))) return p;
    if (p.species === 'fig' && p.crown)
      return {
        ...p,
        r: 2.4,
        crown: p.crown
          .filter((c) => c[0] < -3 && c[2] > 3)
          .map((c) => [Math.min(c[0], -4.0), Math.min(c[1], 4.0), Math.max(c[2], 4.6), c[3] * 0.7]),
      };
    return T.thin(p, sp);
  },
  add: [
    ['treefern', 0.9, -7.9, 3.6],
    ['areca', 4.8, -3.3, 2.6],
    ['areca', 4.9, -6.8, 3.0],
    ['kentia', -4.6, -3.6, 3.3],
    ['areca', 4.7, -4.3, 2.2],
    ['areca', 4.9, 1.6, 2.4],
  ].map(([species, x, z, h], i) => ({ species, x, z, h, seed: 3100 + i * 71, mine: 1, q: 0.6, age: 0.8 })),
  limbProp: false,
};
