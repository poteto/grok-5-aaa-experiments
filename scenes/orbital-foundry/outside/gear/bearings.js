import { add, mul, madd, mix, norm, X, Y, Z, TAU, D2R } from './kit.js';
import * as DB from './dense-bearings.js';
import { frameWord, touches, ZONE } from './wear.js';
import * as XF from './x13helmet-fit.js';

ZONE.x13bearing = 7;
touches('x13bearing', [], { base: 0.25, dir: 0.2 });
const mark = (k, v) => {
  k.frame = frameWord(k.b.m, 7, v);
};
export const BEARINGS = {
  neck: { r: 0.14, ro: 0.16, h: 0.03 },
  shoulder: { r: 0.098, ro: 0.112, h: 0.04 },
  arm: { r: 0.076, ro: 0.086, h: 0.03 },
  wrist: { r: 0.047, ro: 0.058, h: 0.05 },
  waist: { r: 0.2, ro: 0.218, h: 0.06, sz: 0.8 },
};

function cuff(k, r, y0, y1, flare = 0.01, o = {}) {
  const n = k.n(40, 12),
    m = k.n(6, 2),
    sz = o.sz || 1;
  const G = k.grid(
    (u, v) => {
      const a = u * TAU,
        rr =
          r +
          flare * v +
          0.0015 * Math.max(0, Math.sin(a * 5 + 1.3 * Math.sin(a * 2) + v * 2)) * v +
          0.003 * Math.sin(v * Math.PI);
      return [Math.cos(a) * rr, mix(y0, y1, v), Math.sin(a) * rr * sz];
    },
    n,
    m,
    true,
  );
  k.skin('clothS', G, { wrapI: true, away: [0, (y0 + y1) / 2, 0], noEdge: true });
}
export function neckRing(k, o = {}) {
  mark(k, 1);
  XF.finishes(k);
  XF.neckFit(k, (BEARINGS.neck.ro * (o.r || BEARINGS.neck.r)) / BEARINGS.neck.r);
  if (k.dense) return DB.denseNeckRing(k, o, BEARINGS.neck);
  const { r, ro } = BEARINGS.neck,
    R = o.r || r,
    q = R / r;
  k.lathe(
    'shellG',
    [
      [R - 0.004, -0.03],
      [R + 0.016 * q, -0.03],
      [ro * q, -0.022],
      [ro * q, -0.006],
      [R + 0.016, 0],
      [R - 0.004, 0],
      [R - 0.004, -0.03],
    ],
    64,
    { crease: 0.5 },
  );
  k.ring('anod', R, ro * q + 0.001, -0.016, -0.012, 64, 0);
  k.ring('black', R - 0.006, R + 0.002, -0.03, 0.001, 48, 0);
  k.lathe(
    'shell',
    [
      [ro * q - 0.002, -0.026],
      [ro * q + 0.008, -0.024],
      [ro * q + 0.008, -0.006],
      [ro * q - 0.002, -0.004],
    ],
    64,
    { a0: -Math.PI / 2 - 0.9, a1: -Math.PI / 2 + 0.9, crease: 0.5 },
  );
  k.rot(Y, -25, () =>
    k.at([0, -0.015, ro * q + 0.008], () => {
      k.box('shell', [0, 0, 0.008], [0.07, 0.026, 0.02], 0.005);
      k.box('alu', [0.012, 0, 0.02], [0.05, 0.016, 0.008], 0.003);
      k.post('redP', [-0.024, 0, 0.017], Z, 0.006, 0.006, 10);
      k.point('latch', [0, 0, 0.025], Z, Y);
    }),
  );
  if (k.fine)
    k.radial(24, (i) => {
      if (i % 2) return;
      k.screw([ro * q, -0.02, 0], X, 0.0025, 'gun');
      k.screw([ro * q, -0.009, 0.008], X, 0.0025, 'gun');
    });
  if (o.cuff !== false) cuff(k, ro * q - 0.006, -0.028, -0.06, 0.012);
  k.point('center', [0, 0, 0], Y, Z, { r: R });
}
export function shoulderBearing(k, o = {}) {
  mark(k, 2);
  if (k.dense) return DB.denseShoulder(k, o, BEARINGS.shoulder);
  const B = BEARINGS.shoulder,
    R = o.r || B.r,
    t = B.ro - B.r,
    h = B.h;
  k.lathe(
    'aluS',
    [
      [R, -h / 2],
      [R + t, -h / 2],
      [R + t, -h * 0.15],
      [R + t * 0.6, -h * 0.1],
      [R + t * 0.6, h * 0.1],
      [R + t * 0.85, h * 0.15],
      [R + t * 0.85, h / 2],
      [R, h / 2],
      [R, -h / 2],
    ],
    48,
    { crease: 0.5 },
  );
  k.ring('gun', R, R + t * 0.7, -0.003, 0.003, 48, 0);
  k.ring('black', R - 0.004, R + 0.002, -h / 2, h / 2, 32, 0);
  if (k.fine) k.radial(16, () => k.screw([R + t, -h * 0.32, 0], X, 0.003));
  for (let i = 0; i < 3; i++)
    k.rot(Y, i * 120 + 30, () => k.box('anod', [R + t, -h * 0.1, 0], [0.01, 0.02, 0.04], 0.003));
  if (o.cuff !== false) {
    cuff(k, R + t * 0.8, h / 2 - 0.004, h / 2 + 0.03, 0.004);
    cuff(k, R + t - 0.002, -h / 2 + 0.004, -h / 2 - 0.025, 0.015);
  }
  k.point('center', [0, 0, 0], Y, Z, { r: R });
}
export function armBearing(k, o = {}) {
  mark(k, 3);
  if (k.dense) return DB.denseArm(k, o, BEARINGS.arm);
  const B = BEARINGS.arm,
    R = o.r || B.r,
    t = B.ro - B.r,
    h = B.h;
  k.lathe(
    'alu',
    [
      [R, -h / 2],
      [R + t, -h / 2],
      [R + t, -0.004],
      [R + t * 0.5, -0.002],
      [R + t * 0.5, 0.002],
      [R + t, 0.004],
      [R + t, h / 2],
      [R, h / 2],
      [R, -h / 2],
    ],
    40,
    { crease: 0.5 },
  );
  k.ring('gun', R - 0.003, R + t * 0.6, -0.003, 0.003, 40, 0);
  if (o.cuff !== false) {
    cuff(k, R + t - 0.002, h / 2 - 0.003, h / 2 + 0.02, 0.002);
    cuff(k, R + t - 0.002, -h / 2 + 0.003, -h / 2 - 0.02, 0.004);
  }
  k.point('center', [0, 0, 0], Y, Z, { r: R });
}
export function wristBearing(k, o = {}) {
  if (o.x13) {
    XF.finishes(k);
    k.x13hi = !!o.x13hi;
    return XF.wristFit(k, o.x13);
  }
  mark(k, 4);
  if (k.dense) return DB.denseWrist(k, o, BEARINGS.wrist);
  const B = BEARINGS.wrist,
    R = o.r || B.r,
    t = B.ro - B.r;
  k.lathe(
    'alu',
    [
      [R, -0.026],
      [R + t * 0.7, -0.026],
      [R + t, -0.02],
      [R + t, -0.004],
      [R + t * 0.7, 0],
      [R, 0],
      [R, -0.026],
    ],
    40,
    { crease: 0.5 },
  );
  k.ring(o.ring || 'blue', R, R + t + 0.0015, -0.016, -0.008, 40);
  k.lathe(
    'steel',
    [
      [R, 0.001],
      [R + t * 0.8, 0.001],
      [R + t * 0.9, 0.005],
      [R + t * 0.9, 0.016],
      [R + t * 0.5, 0.024],
      [R, 0.024],
      [R, 0.001],
    ],
    40,
    { crease: 0.5 },
  );
  k.ring('black', R - 0.003, R + t * 0.6, -0.026, 0.024, 32, 0);
  for (let i = 0; i < 3; i++)
    k.rot(Y, i * 120, () => {
      k.box('anod', [0, -0.012, R + t + 0.002], [0.026, 0.016, 0.008], 0.002);
      k.box('knurl', [0, -0.012, R + t + 0.007], [0.018, 0.011, 0.004], 0.001);
    });
  if (o.cuff !== false) cuff(k, R + t * 0.7, -0.024, -0.05, 0.008);
  k.point('center', [0, 0, 0], Y, Z, { r: R });
}
export function waistBearing(k, o = {}) {
  mark(k, 5);
  if (k.dense) return DB.denseWaist(k, o, BEARINGS.waist);
  const B = BEARINGS.waist,
    R = o.r || B.r,
    sz = o.sz || B.sz,
    t = B.ro - B.r,
    h = B.h,
    E = { sz, crease: 0.5 };
  k.lathe(
    'aluS',
    [
      [R, -h / 2],
      [R + t, -h / 2],
      [R + t, -0.006],
      [R + t * 0.6, -0.003],
      [R + t * 0.6, 0.004],
      [R + t * 0.9, 0.008],
      [R + t * 0.9, h / 2],
      [R, h / 2],
      [R, -h / 2],
    ],
    72,
    E,
  );
  k.lathe(
    'gun',
    [
      [R - 0.004, -0.004],
      [R + t * 0.7, -0.004],
      [R + t * 0.7, 0.005],
      [R - 0.004, 0.005],
    ],
    72,
    E,
  );
  k.lathe(
    'black',
    [
      [R - 0.005, h / 2],
      [R - 0.005, -h / 2],
    ],
    48,
    E,
  );
  const at = (a, rr) => [Math.sin(a) * rr, 0, Math.cos(a) * rr * sz];
  const nAt = (a) => [Math.sin(a) * sz, 0, Math.cos(a)];
  k.face(add(at(0, R + t), [0, -0.016, 0]), Z, () => {
    k.box('alu', [0, 0, 0.008], [0.11, 0.03, 0.02], 0.005);
    k.box('anod', [0.02, 0, 0.022], [0.08, 0.018, 0.01], 0.004);
    k.post('redP', [-0.04, 0, 0.017], Z, 0.007, 0.006, 10);
    k.point('latch', [0, 0, 0.03], Z, Y);
  });
  for (const s of [-1, 1]) {
    const own = o.rings && [o.rings[0] * s, o.rings[1], o.rings[2]];
    if (own) k.point(s > 0 ? 'tetherL' : 'tetherR', own, norm([s, 0, 1]), Y);
    const a = s * 62 * D2R;
    k.face(add(at(a, R + t), [0, -0.012, 0]), nAt(a), () => {
      k.box('aluS', [0, 0, 0.006], [0.05, 0.04, 0.016], 0.004);
      k.box('web', [0, 0, 0.03], [0.026, 0.006, 0.04], 0.002);
      k.loop('steel', [0, 0, 0.045], X, Z, 0.05, 0.04, 0.0045);
      if (!own) k.point(s > 0 ? 'tetherL' : 'tetherR', [0, 0, 0.085], Z, Y);
    });
  }
  if (k.fine)
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU + 0.15;
      k.screw(add(at(a, R + t * 0.9), [0, 0.019, 0]), nAt(a), 0.003);
    }
  if (o.cuff !== false) {
    cuff(k, R + t * 0.85, h / 2 - 0.004, h / 2 + 0.03, 0.006, { sz });
    cuff(k, R + t - 0.003, -h / 2 + 0.004, -h / 2 - 0.03, 0.008, { sz });
  }
  k.point('center', [0, 0, 0], Y, Z, { r: R, rz: R * sz });
}
