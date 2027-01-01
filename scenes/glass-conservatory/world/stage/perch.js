export const CFG = {
  x: 0.8,
  z: 3.5,
  ground: 0.1,
  h: 0.74,
  yaw: -12,
  len: 4,
  seed: 1,
  name: 'butterfly lands on a flower, hops across it, and flies off',
  land: 1.1,
  leave: 3,
  show: [0.5, 3.5],
  focus: [-0.055, 0.061, 0.001],
  radius: 0.152,
  eye: [0.12, 0.36, 2.2],
  aim: [0.12, 0.07, 0],
  width: 1.3,
  move: [0.06, 0, 0],
  N: 8,
  haze: 0.35,
  shutter: 0.008,
  air: 0.3,
  clear: { r: 0.16, body: 0, sight: 0.2, lane: 0.5, sun: 0, sunReach: 4 },
  sim: {
    grow: { compact: true },
    dress: { r: 0.16, drop: 0.25, side: false, cx: 0.05, bare: 1 },
    ease: [
      { on: 'land', at: -0.04, hold: 0.05, ramp: 0.15, lift: 0.004, tilt: 0.3 },
      { on: 'leave', at: 0.06, hold: 0.03, ramp: 0.12, lift: 0.004, tilt: 0.25 },
    ],
  },
  look: { leaf: 0.6, petal: 0.6, bump: 0.6, sky: 0.3, spec: 0.25, vary: 0.7 },
  ev: 1.25,
  lv: 3,
  thin: { r: 1, drop: 0.6, sat: 0.75, gain: 0.92 },
};

const r3 = (v) => Math.round(v * 1000) / 1000,
  R3 = (a) => a.map(r3);
const SUN = [0.718, 0.559, -0.4145];
const yaw = (CFG.yaw * Math.PI) / 180,
  c = Math.cos(yaw),
  s = Math.sin(yaw);
const O = [CFG.x, CFG.ground + CFG.h, CFG.z];
const dir = (p) => [c * p[0] + s * p[2], p[1], -s * p[0] + c * p[2]];
const inv = (p) => [c * p[0] - s * p[2], p[1], s * p[0] + c * p[2]];
const pos = (p) => {
  const d = dir(p);
  return R3([O[0] + d[0], O[1] + d[1], O[2] + d[2]]);
};
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);

export const T0 = 0,
  T1 = CFG.len,
  LEN = CFG.len,
  LEAD = 0;
const eye = pos(CFG.eye),
  aim = pos(CFG.aim),
  dist = Math.hypot(...CFG.eye.map((v, i) => v - CFG.aim[i]));
const vol = (v) =>
  v.a ? { a: pos(v.a), b: pos(v.b), radius: v.r, radius1: v.r1 ?? v.r } : { center: pos(v.c), radius: v.r };
const K = CFG.clear;
const also = [
  { center: pos([0.03, 0.06, 0]), radius: K.r },
  ...(K.body
    ? [{ a: pos([0.03, -0.1, 0]), b: pos([0.03, -CFG.h + 0.25, 0]), radius: K.body, radius1: K.body * 0.7 }]
    : []),
  { a: eye, b: pos([0, 0.05, 0.15]), radius: 0.12, radius1: K.sight },
  ...(K.lane ? [{ a: pos([-K.lane, 0.16, 0]), b: pos([K.lane, 0.16, 0]), radius: 0.12, radius1: 0.12 }] : []),
  ...(K.sun
    ? [{ a: R3(add(O, SUN, 0.15)), b: R3(add(O, SUN, K.sunReach || 5)), radius: K.sun, radius1: K.sun * 1.8 }]
    : []),
  ...(K.more || []).map(vol),
];

export const SITES = [
  {
    id: 'perch',
    kind: 'event',
    act: 'crt-visit',
    owned: true,
    name: CFG.name,
    center: R3(O),
    radius: 0.5,
    t0: T0,
    t1: T1,
    start: T0,
    duration: T1,
    event: CFG.ev ?? CFG.land,
    leaveAt: CFG.lv ?? CFG.leave,
    eye,
    frameWidth: CFG.width,
    external: true,
    clear: 0.3,
    sight: false,
    air: CFG.air,
    also,
    show: {
      span: [r3(CFG.show[0] - (CFG.ev ?? CFG.land)), r3(CFG.show[1] - (CFG.ev ?? CFG.land))],
      center: pos(CFG.focus),
      radius: CFG.radius,
    },
    shot: 1,
    opts: {
      stage: {
        o: R3(O),
        c,
        s,
        seed: CFG.seed,
        ...(CFG.sim || {}),
        act: {
          t0: 0,
          t1: T1,
          height: CFG.h,
          sun: R3(inv(SUN)),
          eye: CFG.eye,
          aim: CFG.aim,
          width: CFG.width,
          event: CFG.land,
          land: CFG.land,
          leave: CFG.leave,
          ...(CFG.act || {}),
        },
      },
    },
  },
];
const mv = CFG.move,
  am = CFG.aimMove || [0, 0, 0],
  fc = pos(CFG.focus);
export const SHOT = {
  name: 'perch',
  t0: T0,
  t1: T1,
  p0: pos(add(CFG.eye, mv, -0.5)),
  p1: pos(add(CFG.eye, mv, 0.5)),
  q0: pos(add(CFG.aim, am, -0.5)),
  q1: pos(add(CFG.aim, am, 0.5)),
  mm: r3((36 * dist) / CFG.width),
  N: CFG.N,
  haze: CFG.haze,
  keep: 0.5,
  shutter: CFG.shutter,
  focus: [fc, fc],
  sites: ['perch'],
  ...(CFG.shot || {}),
};
export const SIGHTLINES = [{ shot: 1, from: eye, to: pos([0, 0.05, 0.5]), r: 0.25 }];
export const VISITS = [];
export const SHELTERS = [[CFG.x, CFG.z, 0.7, 1.6]];
export const SHAFTS = [{ id: 'perch', site: 'perch', at: R3(O), r: 0.35, beam: 0, fleck: 0.1 }];
export const SHADE = [
  { id: 'perch-ground', site: 'perch', at: [CFG.x, 0.35, CFG.z - 0.15], r: 0.5, k: 0.8, from: 1.0 },
];
export const TRIM = CFG.trim || null;
