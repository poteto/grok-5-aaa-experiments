import { DURATION } from './plan/timeline.js';
import { stageShot, CUT } from './stage/index.js';
import { ALT } from './plan/alt.js';
export { DURATION };

const staged = (n) => {
  const s = stageShot(n);
  if (!s) return s;
  const { haze, ev, trim, fill, ...rest } = s;
  return rest;
};

const FILM = ALT
  ? { film: { p0: [0.25, 1.1, 3.9], p1: [0.15, 1.12, 3.3], q0: [-0.85, 2.8, -4.1], q1: [-0.95, 2.9, -4.7], mm: 17 } }
  : {};

export const SHOTS = [
  {
    name: 'clearing',
    t0: CUT.clearing[0],
    t1: CUT.clearing[1],
    p0: [0.25, 1.25, 2.9],
    p1: [0.1, 1.27, 1.9],
    q0: [-0.8, 1.8, -4.1],
    q1: [-0.95, 1.82, -5.1],
    mm: 20,
    N: 8,
    keep: 0.5,
    shutter: 0.00833,
    sites: ['g-open'],
    ...FILM,
  },
  { ...staged('perch'), N: 16 },
  {
    name: 'doorway',
    t0: CUT.doorway[0],
    t1: CUT.doorway[1],
    p0: [1.4, 1.7, -4.6],
    p1: [1.45, 1.7, -3.7],
    q0: [1.75, 1.1, 6],
    q1: [1.8, 1.1, 6.9],
    mm: 23,
    N: 8,
    keep: 0.5,
    shutter: 0.00833,
  },
  {
    name: 'corridor',
    t0: CUT.corridor[0],
    t1: CUT.corridor[1],
    p0: [-2.4, 1.42, -16.0],
    p1: [-2.44, 1.43, -16.8],
    q0: [-4.0, 1.6, -26.6],
    q1: [-4.04, 1.61, -27.4],
    mm: 25,
    N: 8,
    keep: 0.5,
    shutter: 0.00833,
  },
  staged('drop'),
];

export function filmShots() {
  const out = [];
  for (const s of SHOTS)
    if (s?.film) {
      Object.assign(s, s.film);
      delete s.film;
      out.push(s);
    }
  return out;
}
