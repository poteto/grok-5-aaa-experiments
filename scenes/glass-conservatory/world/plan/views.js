export const SPACES = [
  { name: 'south-walk', min: [0.7, 0.7, 5.8], max: [1.5, 2.0, 8.0] },
  { name: 'pool-landing', min: [1.9, 0.7, -1.8], max: [3.3, 2.1, 1.8] },
  { name: 'over-pool', min: [-1.3, 0.8, 0.0], max: [0.8, 2.6, 1.9] },
  { name: 'north-walk', min: [0.6, 0.9, -5.2], max: [1.7, 2.0, -4.0] },
  { name: 'upper-air', min: [-0.5, 3.0, -1.5], max: [2.2, 3.7, 1.6] },
  { name: 'arch-way', min: [-2.7, 0.9, -11.5], max: [-1.9, 2.0, -9.0] },
  { name: 'west-nook', min: [-2.95, 1.2, 0.6], max: [-2.5, 2.1, 1.5] },
  { name: 'north-pool', min: [-0.5, 1.1, -1.5], max: [0.7, 2.3, 0.0] },
  { name: 'arch-approach', min: [-2.25, 1.15, -8.4], max: [-1.75, 1.9, -7.5] },
  { name: 'fernery', min: [-3.0, 1.15, -16.8], max: [-2.5, 1.9, -14.0] },
  { name: 'gardeners-end', min: [-2.7, 1.2, -26.0], max: [-2.2, 1.9, -25.0] },
];
export function spaceDist(x, y, z) {
  let best = 1e9;
  for (const s of SPACES) {
    const dx = Math.max(s.min[0] - x, 0, x - s.max[0]),
      dy = Math.max(s.min[1] - y, 0, y - s.max[1]),
      dz = Math.max(s.min[2] - z, 0, z - s.max[2]);
    best = Math.min(best, Math.hypot(dx, dy, dz));
  }
  return best;
}

export const FOCUS = [
  { name: 'stone fountain', center: [-1.69, 1.3, -3.52], radius: 1.4 },
  { name: 'iron gallery and colonnade', center: [0.4, 4.9, -6.6], radius: 2.5 },
  { name: 'flowering head by the south walk', center: [0.8, 0.85, 3.15], radius: 0.6 },
  { name: 'pool', center: [-0.55, 0, -0.3], radius: 2.2 },
  { name: 'open doors in the south gable', center: [1.2, 1.6, 8.8], radius: 1.6 },
  { name: 'palm', center: [3.6, 4, -5.5], radius: 2 },
  { name: 'fern bed under the roof leak', center: [-4.3, 1.0, -15.6], radius: 1.2 },
  { name: 'potted staging', center: [-0.1, 1.3, -23.5], radius: 1.3 },
  { name: 'dipping tank', center: [-4.85, 0.9, -23.6], radius: 1.1 },
];

export const VIEWS_FOCUS = [
  { name: 'stone fountain', center: [-1.69, 1.3, -3.52], radius: 1.8 },
  { name: 'north side of the iron gallery', center: [0.4, 4.6, -6.6], radius: 2.8 },
  { name: 'south side of the iron gallery', center: [0.4, 4.6, 4.2], radius: 2.8 },
  { name: 'west colonnade and tree ferns', center: [-3.4, 2.6, -1.2], radius: 2.4 },
  { name: 'pool', center: [-0.55, 0.2, -0.3], radius: 2.6 },
  { name: 'open doors in the south gable', center: [1.2, 2.2, 8.8], radius: 2.4 },
  { name: 'fern bed under the roof leak', center: [-4.3, 1.2, -15.6], radius: 1.6 },
  { name: 'potted staging', center: [-0.1, 1.3, -23.5], radius: 1.6 },
  { name: 'dipping tank', center: [-4.85, 0.9, -23.6], radius: 1.4 },
];
