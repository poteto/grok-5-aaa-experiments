import { CORRIDOR, L } from '../../layout.js';

const K = CORRIDOR || {
  tank: { c: [-4.85, -23.6], size: [1.1, 1.6] },
  staging: { x0: -0.5, z0: -26.5, z1: -21 },
  bench: { x1: -4.75, z0: -26.8, z1: -25.2 },
  end: { x: -2.6, z: -27.875 },
};
const st = K.staging.x0 - 0.08,
  tx = K.tank.c[0] + K.tank.size[0] / 2,
  bx = K.bench.x1 + 0.1,
  ez = K.end.z,
  ex = K.end.x;

export const LAYOUT = [
  { id: 'potting', kind: 'potting', at: [bx + 0.2, K.bench.z0 + 1.02], face: [1, 0] },
  {
    id: 'stores',
    kind: 'stores',
    at: [L.wx0 + 0.12, (K.tank.c[1] - K.tank.size[1] / 2 + K.bench.z1) / 2 - 0.1],
    face: [1, 0],
    y: 0,
  },
  { id: 'sacks', kind: 'sacks', at: [ex - 1.2, ez + 1.36], face: [0.5, 1] },
  { id: 'watering', kind: 'watering', at: [tx + 0.08, K.tank.c[1] - 0.45], face: [1, 0] },
  { id: 'raising', kind: 'raising', at: [st, K.staging.z1 - 0.75], face: [-1, 0] },
  { id: 'stock', kind: 'stock', at: [st - 0.42, K.staging.z1 - 2.05], face: [-1, 0] },
  { id: 'dispatch', kind: 'dispatch', at: [ex + 1.2, ez + 1.7], face: [-0.8, 0.6] },
  { id: 'round', kind: 'round', at: [3.78, 0.8], face: [-1, 0] },
  { id: 'tub-walk', kind: 'tub', at: [2.45, 4.6], face: [-1, -0.4], crop: 'kentia', k: 0.95, side: 1, clear: 0.6 },
  { id: 'urn-north', kind: 'urn', at: [2.8, -3.55], face: [-1, 0.4], clear: 0.75 },
  { id: 'case-east', kind: 'case', at: [2.05, 8.25], face: [-0.3, -1], crop: 'fan', k: 1.0 },
  { id: 'case-west', kind: 'case', at: [0.05, 8.2], face: [0.3, -1], crop: 'fan', k: 1.0 },
  { id: 'hang-north', kind: 'hang', deg: 297, y: 2.8, v: 0, k: 1.1 },
  { id: 'hang-south', kind: 'hang', deg: 103, y: 2.65, v: 2, k: 1.1 },
];
