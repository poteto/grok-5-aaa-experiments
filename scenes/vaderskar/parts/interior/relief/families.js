export const KIND = { floor: 0, panel: 3, boards: 5 };
export const FAMILIES = [
  {
    re: /^floor:/,
    kind: KIND.floor,
    name: 'floor',
    link: true,
    lift: 0.008,
    price: 1.2,
    keep: (n) => n[1] > 0.9,
    baseX: 0.1,
    baseY: 0.03,
    tile: [0.5, 0.4],
    fine: 0.004,
    aniso: 3,
    tex: [0.005, 0.002],
    gain: 0.8,
    tilt: 0.75,
    broad: 1.0,
    cav: 0.7,
    shadow: 0.6,
    tone: 0.03,
    drop: true,
    weight: 3.0,
  },
  {
    re: /^paint:wall/,
    kind: KIND.panel,
    name: 'panels',
    minSide: 0.1,
    minWidth: 0.1,
    pieces: true,
    inset: 0.0005,
    tile: [0.8, 0.8],
    fine: 0.008,
    aniso: 1,
    tex: [0.016, 0.004],
    gain: 1,
    tilt: 1.0,
    broad: 1.6,
    cav: 0.8,
    shadow: 0.8,
    tone: 0.06,
    drop: true,
    weight: 0.6,
  },
  {
    re: /^wood:ceiling/,
    kind: KIND.boards,
    name: 'ceiling',
    bunch: 0.5,
    minSide: 0.1,
    tile: [0.8, 0.3],
    fine: 0.01,
    aniso: 2.5,
    tex: [0.02, 0.005],
    gain: 1,
    tilt: 0.8,
    cav: 0.8,
    shadow: 0.8,
    tone: 0.04,
    drop: true,
    weight: 0.5,
  },
];

export const sculpted = (key) => /^(wood:(pews|benches)|paint:beam_paint)/.test(key || '');
export const familyOf = (key) => FAMILIES.find((f) => f.re.test(key || '')) || null;

export function coarsen(fam, c, n) {
  const [x, y, z] = c,
    ax = Math.abs(x);
  if (fam.kind === KIND.floor) return z > -0.6 && ax > 1.1 ? 1.8 : ax > 2.6 ? 1.4 : 1;
  if (fam.kind === KIND.panel) return z > 4 ? 3 : y > 2.2 && Math.abs(n[1]) > 0.3 ? 1.6 : x < -3.5 ? 1.6 : 1;
  return 1;
}
