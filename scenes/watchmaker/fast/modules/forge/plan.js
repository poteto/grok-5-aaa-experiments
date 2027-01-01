const n = (v) => {
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
};
export const PLAN = {
  duration: 35,
  room: { x0: -1700, x1: 2000, z0: -700, z1: 2800, floor: -950, ceil: 1900 },
  bench: { x0: -1100, x1: 700, z0: -650, z1: 200, top: 0 },
  sun: { dir: n([-0.64, 0.42, -0.64]), kelvin: 3900, rgb: [1.0, 0.78, 0.56], angleDeg: 1.2 },
  sky: { kelvin: 7500, rgb: [0.72, 0.84, 1.0] },
  bounce: { rgb: [1.0, 0.74, 0.52] },
  windows: [
    {
      id: 'front',
      axis: 'z',
      at: -700,
      rect: [-1640, 60, 240, 1500],
      bars: [-1460, -1150, -840, -530, -220, 90],
      rails: [330, 600, 870, 1200],
      barHalf: 9,
    },
    {
      id: 'side',
      axis: 'x',
      at: -1700,
      rect: [-620, 60, 900, 1500],
      bars: [-320, -10, 290, 600],
      rails: [330, 600, 870, 1200],
      barHalf: 9,
    },
  ],
  clear: [-300, -110, 300, 200],
  start: 22.8,
};
PLAN.mood = 'sun';
