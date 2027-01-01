import * as __L1 from '../../lib/l1snap.js';

import { placeWrap } from './wrap.js';
import { controls, makeShape, objFrame, seat, restOn, fitGrip, palmUnder, chain, ALL, fi, NC, CUP } from './rig.js';
import { ID3, clamp, dot, madd, add, sub, mm, tr, ap, toQ } from './math.js';
export const FREE = {
  relax: {
    thumb: [31, 44, 45, 18, 30, 0],
    f: [
      [-2.5, 26, 40, 25],
      [-0.8, 28, 42, 26],
      [1.2, 30, 44, 27],
      [3.2, 33, 46, 28],
    ],
    cup: 0.3,
  },
  reach: {
    thumb: [34, 40, 43, 14, 24, 0],
    f: [
      [-0.5, 22, 38, 24],
      [-0.3, 24, 40, 26],
      [0.6, 26, 42, 27],
      [1.8, 28, 44, 28],
    ],
    cup: 0.25,
  },
  fist: {
    thumb: [16, 54, 55, 30, 30, 0],
    f: [
      [-4, 66, 80, 48],
      [-1, 70, 84, 50],
      [2, 72, 84, 50],
      [6, 74, 82, 48],
    ],
    cup: 0.7,
    tuck: [0.1, 0.06, 0, 0.08],
  },
};

export const GRIPS = {
  rail: {
    shape: { kind: 'oval', size: [0.035, 0.022], length: 0.6 },
    at: [0.0, -0.05, 0.081],
    tilt: 12,
    roll: 6,
    lean: 0.03,
    ease: 0.5,
    thumb: [36, 44, 50, 20, 40, 0],
    tuck: [0.22, 0.12, 0.008, 0.2],
    f: [
      [-3, 70, 70, 48],
      [-1, 72, 70, 48],
      [1, 74, 70, 48],
      [4, 74, 70, 48],
    ],
    cup: 0.3,
    give: { place: true, tilts: [6, 14], turn: 14, reach: 0.025, clear: 0.084 },
    fit: {
      close: { press: 0.005, soft: 0.003, mcp: 68, pip: 82, dip: 55, curl: 2, reach: 3, hang: 1.5, wrap: 240 },
      press: 0.003,
      root: 1.2,
      thumbLimits: [
        [-2, 54],
        [12, 66],
        [18, 72],
        [0, 65],
        [10, 65],
        [-35, 35],
      ],
      thumbAt: { ang: 185, along: 0.06, w: 0.12, aw: 0.2 },
      thumbPrior: 1.8,
    },
  },
  hook: {
    shape: { kind: 'oval', size: [0.035, 0.022], length: 0.6 },
    at: [0.0, -0.05, 0.118],
    tilt: 6,
    roll: -10,
    fixed: false,
    thumb: [30, 36, 38, 12, 15, 0],
    f: [
      [-3, 25, 80, 55],
      [-1, 27, 82, 55],
      [2, 29, 82, 55],
      [5, 30, 80, 52],
    ],
    cup: 0.25,
    fit: { segW: [0.3, 1, 1], wrap: 190, thumbWeight: 0.3, thumbPrior: 3 },
  },
  tips: {
    shape: { kind: 'oval', size: [0.035, 0.022], length: 0.6 },
    at: [0.0, -0.072, 0.144],
    tilt: 8,
    roll: -20,
    fixed: true,
    thumb: [20, 50, 55, 20, 15, 0],
    f: [
      [-2, 40, 40, 25],
      [0, 42, 42, 25],
      [2, 44, 44, 26],
      [5, 46, 46, 28],
    ],
    cup: 0.3,
    fit: { segW: [0, 0.2, 1.5], wrap: 110, thumbAt: { ang: 250, along: 0.03 } },
  },
  tool: {
    shape: { size: [0.048, 0.034], round: 0.014, length: 0.15 },
    at: [0.004, -0.05, 0.082],
    tilt: 20,
    roll: -6,
    thumb: [16, 52, 58, 25, 25, 0],
    f: [
      [3, 40, 50, 30],
      [-1, 55, 68, 42],
      [2, 58, 70, 42],
      [6, 60, 70, 42],
    ],
    cup: 0.4,
    fit: {
      weight: [0.5, 1, 1, 1],
      prior: [6, 1, 1, 1],
      together: [0, 1, 1, 1],
      wrap: [150, 200, 200, 200],
      thumbAt: { ang: 220, along: 0.03 },
    },
  },
  strap: {
    shape: { size: [0.026, 0.009], round: 0.0045, length: 0.16 },
    at: [0.0, -0.05, 0.092],
    tilt: 8,
    roll: -20,
    lean: 0.03,
    thumb: [18, 50, 55, 30, 30, 0],
    tuck: [0.12, 0.08, 0.003, 0.1],
    f: [
      [-3, 68, 82, 55],
      [-1, 70, 84, 55],
      [1, 72, 84, 55],
      [4, 72, 82, 55],
    ],
    cup: 0.35,
    give: { place: true, reach: 0.015 },
    fit: {
      close: { press: 0.004, mcp: 62, pip: 85, dip: 55, curl: 1.3, wrap: 250, most: 250 },
      thumbAt: { ang: 230, along: 0.035 },
    },
  },
  webbing: {
    shape: { size: [0.026, 0.009], round: 0.0045, length: 0.22 },
    held: { size: [0.02, 0.012], round: 0.006, length: 0.3, bend: [-5, 0], flat: 0.02 },
    at: [0.0, -0.05, 0.092],
    tilt: 8,
    roll: -20,
    lean: 0.03,
    seatAs: 'strap',
    thumb: [30, 46, 52, 25, 38, 0],
    tuck: [0.16, 0.1, 0.005, 0.14],
    f: [
      [-3, 72, 88, 58],
      [-1, 74, 90, 58],
      [1, 76, 90, 58],
      [4, 76, 88, 58],
    ],
    cup: 0.35,
    give: { place: true, reach: 0.018, press: 0.005 },
    fit: {
      close: {
        press: 0.006,
        soft: 0.005,
        mcp: 68,
        pip: 90,
        dip: 60,
        curl: 1.8,
        reach: 2,
        hang: 1.3,
        wrap: 265,
        most: 262,
        tipRoom: 0.2,
      },
      thumbLimits: [
        [-2, 50],
        [20, 68],
        [18, 75],
        [5, 65],
        [10, 70],
        [-35, 35],
      ],
      thumbAt: { ang: 200, along: 0.05, w: 0.12, aw: 0.2 },
      thumbPrior: 1.5,
    },
  },
  cushion: {
    shape: { kind: 'plane' },
    wrist: { flex: -25 },
    at: [0.0, -0.03, 0.07],
    tilt: 0,
    roll: -6,
    press: 0.004,
    sink: 0.02,
    thumb: [30, 20, 34, 12, 18, 0],
    f: [
      [-5, 6, 22, 14],
      [-1.5, 6, 24, 15],
      [2.5, 8, 25, 16],
      [7, 10, 26, 16],
    ],
    cup: 0.3,
    fit: {
      hold: [-10, 22],
      thumbLimits: [
        [24, 40],
        [12, 30],
        [20, 48],
        [0, 30],
        [5, 35],
        [-25, 25],
      ],
      press: 0.009,
      thumbPrior: 4,
      thumbWeight: 0.5,
    },
  },
  push: {
    shape: { kind: 'plane' },
    wrist: { flex: -35 },
    at: [0.0, -0.03, 0.07],
    tilt: 0,
    roll: -6,
    press: 0.002,
    thumb: [36, 14, 25, 4, 10, 0],
    f: [
      [0, 2, 8, 5],
      [0, 1, 8, 5],
      [0.5, 2, 9, 6],
      [2, 4, 10, 6],
    ],
    cup: 0.1,
    fit: {
      limits: [
        [-15, 15],
        [-15, 20],
        [0, 25],
        [-5, 20],
        [-10, 10],
      ],
      thumbLimits: [
        [28, 44],
        [6, 30],
        [18, 45],
        [-10, 25],
        [-10, 25],
        [-25, 25],
      ],
      press: 0.0025,
      thumbPrior: 2,
    },
  },
};
const cache = new Map();

function seatAt(name, g) {
  const B = GRIPS[g.seatAs || name];
  if (!g.lean || g.fixed || !B) return g.at;
  const d = ((g.tilt - B.tilt) * Math.PI) / 180;
  return [g.at[0], g.at[1], g.at[2] - g.lean * Math.sin(d)];
}
export function solveGrip(name, over = {}, under) {
  const key = name + JSON.stringify(over) + (under ? under.key : '');
  if (cache.has(key)) return cache.get(key);
  const g = { ...(GRIPS[name] || GRIPS.rail), ...over };
  const spec = { ...(GRIPS[name] || GRIPS.rail).shape, ...(over.shape || {}) };
  const outer = makeShape(spec);
  const shape = g.held ? makeShape({ ...spec, ...g.held }) : outer;
  const { c, F, out, give } = __L1.once('grip', key, () => {
    let F = g.frame || objFrame(seatAt(name, g), g.tilt, g.roll, g.pitch || 0);
    if (!g.fixed) F = seat(F, outer, g.press ?? 0.002, under, g.cup || 0);
    if (!g.fixed && g.pitch > 0 && shape.kind === 'oval') F = { o: madd(F.o, F.R[1], -0.0006 * g.pitch), R: F.R };
    let give = null,
      out = F;
    if (g.give?.place && g.fit?.close && shape.kind !== 'plane' && shape.kind !== 'solid') {
      const G = g.give,
        t0 = g.tilt || 0,
        p0 = g.pitch || 0,
        roll = G.roll ?? (g.roll || 0);
      const want = clamp(t0, ...(G.tilts || [4, 18])),
        dt = clamp(want - t0, -(G.turn ?? 12), G.turn ?? 12);
      const make = (z, t) =>
        objFrame([F.o[0] + (G.slide || 0), -0.04, z], t, roll, G.pitch != null ? p0 + G.pitch : p0 * 0.5);
      const zs = [];
      for (let z = G.zs ? G.zs[0] : F.o[2] - 0.024; z <= (G.zs ? G.zs[1] : F.o[2] + 0.024) + 0.0001; z += 0.006)
        zs.push(z);
      const B = placeWrap(controls(g), F, make, shape, under || palmUnder, g.fit.close, {
        zs,
        tilts: dt ? (G.only ? [dt] : [dt, dt / 2]) : [0],
        tilt: t0,
        reach: G.reach ?? 0.022,
        press: G.press ?? 0.004,
        cup: g.cup || 0,
        clear: G.clear || 0,
        across: !!G.slide,
        free: G.free ?? 0.8,
      });
      const I = B ? B.F : F,
        R = mm(F.R, tr(I.R)),
        t = sub(F.o, ap(R, I.o));
      give = { R, q: toQ(R), from: I.o, to: F.o, t };
      F = I;
    } else if (g.give?.rest) {
      const I = restOn(F, shape, under, g.give),
        R = mm(F.R, tr(I.R)),
        t = sub(F.o, ap(R, I.o));
      give = { R, q: toQ(R), from: I.o, to: F.o, t };
      F = I;
    } else if (g.give && !g.give.place) {
      const G = g.give,
        at = add(F.o, G.move || [0, 0, 0]);
      let I = objFrame(at, (g.tilt || 0) + (G.tilt || 0), G.roll ?? (g.roll || 0), (g.pitch || 0) + (G.pitch || 0));
      if (G.seat !== false) {
        const J = seat(I, shape, G.press ?? g.press ?? 0.002, under, g.cup || 0);
        if (G.out) {
          const d = clamp(-dot(sub(J.o, I.o), I.R[1]), -(G.in || 0), G.max ?? 0.008);
          I = { o: madd(I.o, I.R[1], -d), R: I.R };
        } else I = J;
      }
      const R = mm(F.R, tr(I.R)),
        t = sub(F.o, ap(R, I.o));
      give = { R, q: toQ(R), from: I.o, to: F.o, t };
      F = I;
    }
    const c = fitGrip(controls(g), F, shape, g.fit?.close && under ? { ...g.fit, under } : g.fit);
    return { c, F, out, give };
  });
  const r = { name, c, F, out, give, shape, spec, def: g };
  cache.set(key, r);
  return r;
}
export const freeControls = (name) => controls(FREE[name]);
/*                                                                                                                          */
export const easeTilt = (name, tilt) => {
  const B = GRIPS[name];
  if (!B?.ease || tilt == null || tilt <= B.tilt) return tilt;
  return Math.round((B.tilt + (tilt - B.tilt) * B.ease) * 10) / 10;
};
const seats = new Map();
/*                                                                                   */
export function seatFrame(def, over, under) {
  const g = { ...def, ...over },
    key = [g.tilt, g.roll, g.pitch || 0, g.at, g.press, g.fixed, g.cup, JSON.stringify(g.shape)].join();
  let F = seats.get(key);
  if (F) return F;
  F = objFrame(
    seatAt(def.base || Object.keys(GRIPS).find((k) => GRIPS[k].at === g.at), g),
    g.tilt,
    g.roll,
    g.pitch || 0,
  );
  if (!g.fixed) F = seat(F, makeShape(g.shape), g.press ?? 0.002, under, g.cup || 0);
  if (!g.fixed && g.pitch > 0 && g.shape.kind === 'oval') F = { o: madd(F.o, F.R[1], -0.0006 * g.pitch), R: F.R };
  seats.set(key, F);
  return F;
}
