//
import * as k from './kit.js';
import * as PR from './profile.js';
import { outline, hullUV, hullN } from './hull.js';
import { band, fillO, along, coaming } from './crew.js';
import * as HW from './hw.js';
import * as LF from './lockfit.js';
import { stowage } from './stow.js';
import { RIM_FINISHES, THROAT_FINISHES } from './rim.js';
/*                                                                */
export function lockStowage(K, spec) {
  const o = PR.OPENINGS[0];
  K.at(k.on(o.x, PR.radius(o.x), o.th * D2R), () => {
    K.fill = FILL;
    stowage(K, LOCK, o.depth, spec);
    K.fill = 0;
  });
}
const {
  rev,
  drum,
  ring,
  pipe,
  rod,
  tube,
  box,
  bar,
  collar,
  lerp,
  lerp3,
  add,
  madd,
  mul,
  norm,
  sub,
  cross,
  neg,
  TAU,
  PI,
  D2R,
  X,
  Y,
  Z,
  T,
  M,
  RX,
  RY,
  RZ,
  basis,
  sweep,
  cyl,
  lathe,
  frameY,
  arr,
  cb,
  bezier,
  hose,
  quadN,
  rbox,
  sphere,
  torus,
  loft,
  spline,
  extrude,
  poly,
} = k;

//
export const LOCK = { x0: -1.5, x1: 1.4, hw: 1.3, top: -0.3, clear: { x0: -1.05, x1: 0.95, hw: 0.9, y0: -2.3 } };

//
export const INSIDE = {
  machined: 'millW',
  anod: 'millS',
  ti: 'millT',
  gun: 'millK',
  alu: 'mill',
  gold: 'millG',
  white: 'pntW',
  cream: 'pntC',
  grey: 'pntG',
  slate: 'pntG',
  hold: 'pntB',
  yellow: 'pntY',
  red: 'pntR',
  cloth: 'fabW',
  clothG: 'qltG',
  web: 'webG',
  webT: 'webK',
  label: 'card',
  labelY: 'cardY',
};
export const FILL = 0.09;
//
const RIM_EXTRA = [...RIM_FINISHES.map((m) => [m, 0]), ...THROAT_FINISHES.map((m) => [m, FILL])];
const flat = (u, v, h) => [u, h, v],
  up = () => Y;
//
const wallF = (o, n, r) => basis(r, n, cross(r, n), o);

//
const bolt = (K, c, r = 0.012) => HW.hexBolt(K, c, r * 0.8);
const gauge = (K, c, r = 0.04) => HW.dial(K, c, r);
const handwheel = (K, c, r, m = 'red') => HW.wheel(K, c, r, m);
//
function hatchDoor(K, len, w, c, { frame = true, lit = true, t = 0.1 } = {}) {
  const O = (d) => outline(len + 2 * d, w + 2 * d, Math.max(0.04, c + d), 6, 5);
  let y = 0;
  if (frame) {
    //
    band(K.g('primeY'), O(0.26), 0.005, O(0.1), 0.005, flat, up);
    band(K.g('machined'), O(0.27), 0, O(0.26), 0.06, flat, up, -1);
    band(K.g('machined'), O(0.26), 0.06, O(0.245), 0.06, flat, up);
    band(K.g('machined'), O(0.245), 0.06, O(0.245), 0.005, flat, up, 1);
    for (const [u, v, nu, nv] of along(O(0.18), 28))
      K.at(M(T(u, 0, v), RY(Math.atan2(-nv, nu))), () => box(K.g('machined'), 0.15, 0.05, 0.014, [0, 0.025, 0], 8));
    for (const [u, v] of along(O(0.18), 28, 0.5)) bolt(K, [u, 0.005, v], 0.014);
    band(K.g('machined'), O(0.11), 0, O(0.1), 0.12, flat, up, -1);
    band(K.g('machined'), O(0.1), 0.12, O(0.02), 0.12, flat, up);
    for (const d of [0.075, 0.05]) band(K.g('seal'), O(d), 0.123, O(d - 0.012), 0.123, flat, up);
    for (const [u, v] of along(O(0.035), 40)) HW.screw(K, [u, 0.12, v], 0.006);
    band(K.g('dark'), O(0.02), 0.12, O(0.02), 0.02, flat, up, 1);
    y = 0.02;
  }
  K.at(T(0, y, 0), () => {
    fillO(K.g('white'), O(0.015), t * 0.4, flat, up);
    band(K.g('white'), O(0.015), 0, O(0.015), t, flat, up, -1);
    band(K.g('white'), O(0.015), t, O(-0.05), t, flat, up);
    band(K.g('cream'), O(-0.05), t, O(-0.06), t * 0.4, flat, up, 1);
    if (!frame) fillO(K.g('ss'), O(0.015), 0, flat, up, -1);
    //
    band(K.g('white'), O(-0.2), t * 0.4, O(-0.2), t * 0.85, flat, up, -1);
    band(K.g('white'), O(-0.2), t * 0.85, O(-0.23), t * 0.85, flat, up);
    band(K.g('cream'), O(-0.23), t * 0.85, O(-0.23), t * 0.4, flat, up, 1);
    const A = along(O(-0.055), 12, 0.5),
      B = along(O(-0.2), 12, 0.5);
    A.forEach(([u, v], i) => bar(K.g('white'), [u, t * 0.6, v], [B[i][0], t * 0.6, B[i][1]], 0.018, t * 0.42, Y));
    //
    for (const [u, v, nu, nv] of along(O(-0.1), 8))
      K.at(M(T(u, t * 0.4, v), RY(Math.atan2(-nv, nu))), () => {
        cb(K, 'gun', 0.07, 0.05, 0.07, [0, 0.025, 0], 0.008);
        cb(K, 'ti', 0.14, 0.022, 0.035, [0.07, t * 0.6 + 0.012, 0], 0.006);
        cyl(K.g('gold'), 0.016, 0.05, t * 0.6 + 0.03, 12);
        HW.screw(K, [0, t * 0.6 + 0.03, 0], 0.007);
        rod(K.g('bright'), [-0.02, t * 0.35, 0], [-0.045, t * 0.35, 0.05], 0.007, 6, true);
      });
    tube(
      K.g('ti'),
      along(O(-0.14), 40).map(([u, v]) => [u, t * 0.75, v]),
      0.009,
      5,
      { closed: true },
    );
    //
    const vr = Math.min(len, w) * 0.15;
    K.at(T(0, t * 0.4, -w * 0.06), () => {
      lathe(
        K.g('machined'),
        [
          [vr * 1.45, 0],
          [vr * 1.45, 0.05],
          [vr * 1.35, 0.065],
          [vr * 1.05, 0.065],
          [vr, 0.03],
        ],
        28,
        { crease: 0.5 },
      );
      lathe(
        K.g(lit ? 'port' : 'glassD'),
        [
          [vr * 1.02, 0.035],
          [0, 0.035],
        ],
        28,
      );
      for (let i = 0; i < 10; i++)
        bolt(K, [Math.cos((i * TAU) / 10) * vr * 1.2, 0.065, Math.sin((i * TAU) / 10) * vr * 1.2], 0.01, 'gun');
    });
    //
    K.at(T(len * 0.2, t * 0.4, w * 0.2), () => {
      cyl(K.g('gun'), 0.08, 0, 0.07, 24, { ch: 0.01 });
      cyl(K.g('ti'), 0.03, 0.07, 0.12, 12);
      for (let i = 0; i < 6; i++)
        HW.screw(K, [Math.cos((i * TAU) / 6) * 0.06, 0.07, Math.sin((i * TAU) / 6) * 0.06], 0.006);
      HW.turnArrow(K, [0, 0.0705, 0], 0.045, 'inkL', 0.5, 3.5);
      K.at(RY(0.6), () => {
        cb(K, 'yellow', 0.34, 0.025, 0.04, [0.12, 0.12, 0], 0.008);
        K.at(T(0.27, 0.12, 0), () => cyl(K.g('rubber'), 0.02, 0, 0.1, 10));
      });
    });
    //
    handwheel(K, [-len * 0.2, t * 0.4, w * 0.2], 0.06, 'red');
    gauge(K, [-len * 0.22, t * 0.4, -w * 0.2], 0.045);
    HW.card(K, 0.16, 0.08, [len * 0.2, t * 0.4, -w * 0.2], 'cardY');
    HW.tag(K, frame ? 'IV HATCH' : 'EV HATCH', 0.02, [len * 0.2, t * 0.4, -w * 0.2 + 0.07]);
    HW.grab(K, 0.22, 0.07, [0, t * 0.4, w * 0.27], 'pntB', 0.013);
  });
}
//
function wallQ(g, o, U, V, n, ou = 0, ov = 0.02) {
  const nu = Math.max(1, Math.round(k.len(U) / 0.3)),
    nv = Math.max(1, Math.round(k.len(V) / 0.3)),
    t = norm(U),
    lu = k.len(U),
    lv = k.len(V);
  k.patch(g, nu, nv, (u, v) => [...add(add(o, mul(U, u)), mul(V, v)), ...n, u * lu + ou, v * lv + ov, ...t]);
}

/*                                                                                          */
export function baseRim(K) {
  const o = PR.OPENINGS[0],
    { top } = LOCK,
    R = PR.radius(o.x);
  coaming(K, o, 0.05, 0);
  const O = (d) => outline(o.len + 2 * d, o.w + 2 * d, o.corner + d, 6, 6);
  const F = k.on(o.x, R, o.th * D2R);
  //
  const hf = hullUV(o.x, o.th);
  {
    const A = O(0),
      g = K.g('machined'),
      W = ([u, v]) => k.G.xfP(F, [u, top, v]);
    loft(
      g,
      A.length,
      1,
      (i, j) => {
        const q = A[i % A.length];
        return [...(j ? W(q) : hf(q[0], q[1], 0.025)), i * 0.12, j * 0.3];
      },
      (p) => sub(k.G.xfP(F, [0, top / 2, 0]), p),
      { wrapU: true },
    );
  }
  K.at(F, () => {
    K.fill = FILL;
    K.remap = INSIDE;
    //
    const lip = (m, y, d, t) => {
      band(K.g(m), O(0.002), y, O(-d), y - 0.004, flat, up);
      band(K.g(m), O(-d), y - 0.004, O(-d), y - t + 0.004, flat, up, 1);
      band(K.g(m), O(-d), y - t + 0.004, O(0.002), y - t, flat, () => [0, -1, 0]);
    };
    lip('millD', -0.1, 0.012, 0.02);
    band(K.g('bright'), O(-0.002), -0.125, O(-0.002), -0.195, flat, up, 1);
    for (const y of [-0.138, -0.168]) lip('seal', y, 0.007, 0.014);
    lip('millS', -0.2, 0.014, 0.025);
    for (const [u, v, nu, nv] of along(O(0), 12, 0.5))
      K.at(M(T(u, -0.262, v), RY(Math.atan2(-nv, nu))), () => {
        //
        cb(K, 'millK', 0.02, 0.056, 0.1, [-0.006, 0, 0], 0.004);
        for (const e of [-1, 1]) cb(K, 'millT', 0.022, 0.036, 0.014, [-0.02, 0, e * 0.036], 0.003);
        rod(K.g('bright'), [-0.024, 0, -0.03], [-0.024, 0, 0.03], 0.008, 10, true);
      });
    if (K.near)
      for (const [u, v, nu, nv] of along(O(0), 48))
        K.at(frameY([-nu, 0, -nv], [u, -0.075, v]), () => HW.screw(K, [0, 0, 0], 0.006));
    if (K.near)
      for (const [u, v, nu, nv] of along(O(0), 12, 0))
        K.at(
          basis(cross([-nu, 0, -nv], [0, -1, 0]), [-nu, 0, -nv], [0, -1, 0], [u - nu * 0.001, -0.262, v - nv * 0.001]),
          () => {
            HW.pocket(K, 0.16, 0.03, [0, 0, 0], 'millW', 0.004, 0.006, 'millS');
          },
        );
    K.fill = 0;
    K.remap = null;
  });
}

export function airlock(K, L, split = false) {
  const o = PR.OPENINGS[0],
    D = o.depth,
    { x0, x1, hw, top } = LOCK,
    R = PR.radius(o.x);
  //
  const zone = (on) => {
    if (split) K.zone = on ? 'inside' : null;
  };
  if (split && split !== 'inside') {
    K.zone = 'rim';
    for (const [m, fl] of RIM_EXTRA) {
      K.fill = fl;
      const g = K.g(m),
        p = k.G.xfP(k.on(o.x, R, o.th * D2R), [o.len / 2 + 0.05, -0.2, 0]);
      k.box(g, 0.001, 0.001, 0.001, p);
    }
    K.fill = 0;
  }
  if (split !== 'inside') baseRim(K);
  K.zone = null;
  const O = (d) => outline(o.len + 2 * d, o.w + 2 * d, o.corner + d, 6, 6);
  const F = k.on(o.x, R, o.th * D2R);
  K.at(F, () => {
    K.fill = FILL;
    K.remap = INSIDE;
    const len = x1 - x0,
      H = D + top,
      cx = (x0 + x1) / 2;
    //
    const dn = () => [0, -1, 0];
    const A = O(0),
      rect = A.map(([u, v]) => {
        const hx = u > 0 ? x1 : -x0,
          s = Math.min(hx / Math.max(Math.abs(u), 1e-6), hw / Math.max(Math.abs(v), 1e-6));
        return [u * s, v * s];
      });
    band(K.g('wallF'), A, top, rect, top, flat, dn);
    for (const [su, sv] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      const hx = su > 0 ? x1 : x0;
      poly(
        K.g('wallF'),
        [
          [hx, top, sv * hw],
          [hx, top, sv * (hw - 0.7)],
          [hx - su * 0.8, top, sv * hw],
        ],
        [0, -1, 0],
      );
    }
    wallQ(K.g('wall'), [x0, -D, -hw], [len, 0, 0], [0, 0, 2 * hw], Y);
    //
    zone(1);
    wallQ(K.g('wall'), [x1, -D, -hw], [0, 0, 2 * hw], [0, H, 0], [-1, 0, 0], 0.3);
    zone(0);
    wallQ(K.g('wall'), [x0, -D, -hw], [0, 0, 2 * hw], [0, H, 0], X, 0.3);
    for (const s of [-1, 1]) {
      if (split && s > 0) {
        wallQ(K.g('wall'), [x0, -D, hw], [0.9, 0, 0], [0, H, 0], [0, 0, -1], 0.55);
        zone(1);
        wallQ(K.g('wall'), [-0.6, -D, hw], [2.0, 0, 0], [0, H, 0], [0, 0, -1], 1.45);
        zone(0);
        continue;
      }
      wallQ(K.g('wall'), [x0, -D, s * hw], [len, 0, 0], [0, H, 0], [0, 0, -s], s > 0 ? 0.55 : 0);
    }
    //
    K.at(M(T(0, top, 0), RX(PI)), () => {
      band(K.g('machined'), O(0), 0, O(0), 0.07, flat, up, 1);
      band(K.g('machined'), O(0), 0.07, O(0.08), 0.07, flat, up);
      band(K.g('machined'), O(0.08), 0.07, O(0.09), 0, flat, up, -1);
      band(K.g('anod'), O(0.09), 0.004, O(0.3), 0.004, flat, up);
      for (const [u, v, nu, nv] of along(O(0.19), 32))
        K.at(M(T(u, 0, v), RY(Math.atan2(-nv, nu))), () => box(K.g('machined'), 0.21, 0.05, 0.016, [0, 0.025, 0], 8));
      band(K.g('machined'), O(0.3), 0.05, O(0.32), 0.05, flat, up);
      band(K.g('machined'), O(0.3), 0.05, O(0.3), 0, flat, up, 1);
      band(K.g('machined'), O(0.32), 0.05, O(0.32), 0, flat, up, -1);
      for (const [u, v] of along(O(0.04), 24)) bolt(K, [u, 0.07, v], 0.012, 'gun');
      //
      LF.rail(K, [-1.25, 0, -(o.w / 2 + 0.42)], [-0.6, 0, -(o.w / 2 + 0.42)], 0.08, 'millG'); //
      LF.rail(K, [o.len / 2 + 0.4, 0, -0.3], [o.len / 2 + 0.4, 0, 0.3], 0.08, 'millG');
      for (const s of [-1, 1]) LF.lamp(K, 1.0, [0.3, 0, s * (hw - 0.16)], 0, 'lamp');
    });
    //
    for (const x of [x0 + 0.05, x1 - 0.05])
      for (const s of [-1, 1]) {
        zone(x > 0);
        cb(K, 'wallF', 0.1, H, 0.1, [x, top - H / 2, s * (hw - 0.05)], 0.02);
      }
    zone(1);
    const at = (x, z, fn, y = 0) => K.at(T(x, y, z), fn);
    //
    K.at(wallF([x1, 0, 0], [-1, 0, 0], Z), () => {
      //
      for (const z of [0.62, 1.62, 2.12]) LF.frame(K, -1.2, 1.2, z);
      for (const x of [-0.95, 0.95]) LF.stringer(K, x, 0.35, 2.55);
      //
      LF.line(
        K,
        [
          [-1.2, 0.06, 0.45],
          [1.2, 0.06, 0.45],
        ],
        0.018,
      );
      LF.line(
        K,
        [
          [-1.2, 0.06, 0.52],
          [1.2, 0.06, 0.52],
        ],
        0.022,
        'pipeW',
      );
      //
      at(-0.5, 0.9, () => LF.controls(K, 0.56, 0.36));
      at(0.42, 0.88, () => LF.pressure(K, 0.52, 0.3));
      LF.cue(K, [-0.06, 0, 0.86], 0.13, 0.17, 0.05);
      LF.dots(K, [
        [-0.06, 0, 1.02],
        [0.95, 0.05, 1.05],
      ]);
      //
      let ports;
      at(0.3, 1.33, () => {
        ports = LF.uia(K, 0.62, 0.44).map((p) => [p[0] + 0.3, p[1], p[2] + 1.33]);
      });
      at(-0.52, 1.34, () => LF.fixturePlate(K, 0.5, 0.36, 0.05, 3));
      LF.rail(K, [-0.86, 0, 1.15], [-0.86, 0, 1.55]);
      LF.rail(K, [0.82, 0, 1.12], [0.82, 0, 1.52]);
      LF.tetherReel(K, [0.8, 0, 0.86], 0.3);
      //
      const [p0, p1] = ports,
        y = 0.07;
      LF.umbilical(K, [
        p0,
        [p0[0], 0.27, p0[2] + 0.06],
        [p0[0] - 0.05, 0.16, 1.66],
        [p0[0] - 0.3, y, 1.74],
        [-0.6, y, 1.74],
        [-0.85, y, 1.8],
        [-1.08, y, 1.95],
        [-1.1, y, 2.4],
      ]);
      LF.umbilical(
        K,
        [
          p1,
          [p1[0], 0.27, p1[2] + 0.06],
          [p1[0] + 0.05, 0.16, 1.68],
          [p1[0] + 0.25, y, 1.76],
          [0.9, y, 1.78],
          [1.08, y, 1.7],
          [1.1, y, 1.2],
          [1.1, y, 0.7],
        ],
        { tracer: 'pntR' },
      );
      LF.umbilical(
        K,
        [
          [-0.75, y, 1.9],
          [-0.3, y, 1.92],
          [0.3, y, 1.9],
          [0.75, y, 1.93],
          [0.95, y, 2.05],
          [1.0, y, 2.45],
        ],
        { r: 0.024, tracer: 'millB', every: 0.4 },
      );
      HW.bundle(
        K,
        [
          [-1.1, 0.05, 0.6],
          [-1.1, 0.05, 1.0],
          [-1.0, 0.06, 1.12],
          [-0.8, 0.05, 1.12],
        ],
        { n: 5, r: 0.009, every: 0.14 },
      );
      HW.bundle(
        K,
        [
          [-0.3, 0.05, 1.08],
          [-0.2, 0.06, 1.12],
          [-0.05, 0.06, 1.2],
        ],
        { n: 3, r: 0.008, every: 0.1 },
      );
      LF.cue(K, [-0.45, 0, 2.03], 0.16, 0.08, -0.03, 'cardY');
      HW.tag(K, 'EV LOCK', 0.025, [0.1, 0, 2.03]);
      //
      LF.stowed(K, [-0.55, 0, 2.36], 0.6, 0.3, 0.26, { seed: 11, ties: false });
      LF.stowed(K, [0.12, 0, 2.36], 0.55, 0.3, 0.24, { seed: 12, m: 'fabN', web: 'webK', ties: false });
      LF.stowed(K, [0.66, 0, 2.36], 0.4, 0.3, 0.22, { seed: 13, m: 'fabC', ties: false });
      LF.cord(K, [-0.95, 0.06, 2.14], [-0.24, 0.27, 2.4]);
      LF.cord(K, [-0.24, 0.27, 2.4], [0.43, 0.25, 2.3]);
      LF.cord(K, [0.43, 0.25, 2.3], [0.95, 0.06, 2.5]);
    });
    zone(0);
    //
    K.at(wallF([x0, 0, 0], X, [0, 0, -1]), () => {
      K.at(T(0, 0.1, 1.2), () =>
        K.at(RY(PI / 2), () => hatchDoor(K, o.len, o.w, o.corner, { frame: false, lit: false, t: 0.12 })),
      );
      for (const s of [-1, 1]) {
        const z = s * 0.35;
        cb(K, 'ti', 0.1, 0.12, 0.12, [z, 0.06, 0.42], 0.01);
        bar(K.g('ti'), [z, 0.1, 0.4], [z, -x0 - o.len / 2 - 0.1, 0.36], 0.05, 0.06, X);
        rod(K.g('gun'), [z - 0.08, 0.12, 0.42], [z + 0.08, 0.12, 0.42], 0.03, 10, true);
        for (let j = 0; j < 3; j++)
          at(s * 0.93, 0.8 + j * 0.42, () => LF.locker(K, 0.36, 0.4, 0.24, j + (s > 0 ? 3 : 0)));
      }
      at(0, 2.3, () => LF.rack(K, 1.9, 0.42, 0.3, 4, 2));
    });
    //
    K.at(wallF([0, 0, hw], [0, 0, -1], [-1, 0, 0]), () => {
      if (split) {
        for (const z of [0.62, 1.62, 2.12]) {
          LF.frame(K, 0.6, 1.4, z);
          zone(1);
          LF.frame(K, -1.3, 0.6, z);
          zone(0);
        }
        LF.stringer(K, 1.05, 0.35, 2.55);
        LF.umbilical(
          K,
          [
            [0.6, 0.07, 0.5],
            [1.0, 0.07, 0.6],
            [1.15, 0.07, 1.0],
            [1.15, 0.07, 2.4],
          ],
          { every: 0.4 },
        );
        zone(1);
        for (const x of [-1.2, 0.1]) LF.stringer(K, x, 0.35, 2.55);
        LF.umbilical(
          K,
          [
            [-1.3, 0.07, 0.7],
            [-1.1, 0.07, 0.5],
            [-0.4, 0.07, 0.48],
            [0.6, 0.07, 0.5],
          ],
          { every: 0.4 },
        );
      } else {
        for (const z of [0.62, 1.62, 2.12]) LF.frame(K, -1.3, 1.4, z);
        for (const x of [-1.2, 0.1, 1.05]) LF.stringer(K, x, 0.35, 2.55);
        LF.umbilical(
          K,
          [
            [-1.3, 0.07, 0.7],
            [-1.1, 0.07, 0.5],
            [-0.4, 0.07, 0.48],
            [0.5, 0.07, 0.5],
            [1.0, 0.07, 0.6],
            [1.15, 0.07, 1.0],
            [1.15, 0.07, 2.4],
          ],
          { every: 0.4 },
        );
      }
      LF.rail(K, [-1.0, 0, 0.75], [-0.3, 0, 0.75]);
      //
      LF.softCase(K, [-0.72, 0, 1.2], 0.62, 0.62, 0.2, { name: 'SAFER', grid: [-0.32, 0.32] });
      LF.stowed(K, [-0.14, 0, 1.18], 0.36, 0.55, 0.24, { seed: 21, rot: 0, straps: [-0.25, 0.25] });
      for (const z of [0.97, 1.43]) {
        LF.cord(K, [-1.2, 0.06, z], [-0.98, 0.212, z], 0);
        LF.cord(K, [-0.98, 0.212, z], [-0.46, 0.212, z], 0);
        LF.cord(K, [-0.46, 0.212, z], [-0.36, 0.02, z], 0);
      }
      //
      LF.tethers(K, [-1.0, 0, 1.68], 3);
      at(-0.62, 1.87, () => LF.fixturePlate(K, 0.34, 0.34, 0.04, 8));
      LF.cue(K, [-0.2, 0, 1.8], 0.14, 0.18, 0.06);
      LF.cue(K, [-0.05, 0, 1.98], 0.12, 0.1, -0.08, 'cardY');
      LF.dots(K, [
        [-0.3, 0, 2.0],
        [-0.05, 0, 1.75],
        [-1.1, 0, 0.75],
      ]);
      LF.stowed(K, [-0.85, 0, 2.36], 0.6, 0.3, 0.26, { seed: 22, m: 'fabC', ties: false });
      LF.stowed(K, [-0.15, 0, 2.36], 0.6, 0.3, 0.24, { seed: 23, ties: false });
      zone(0);
      //
      for (let i = 0; i < 2; i++)
        for (let j = 0; j < 2; j++)
          at(0.36 + i * 0.42, 0.95 + j * 0.4, () => LF.locker(K, 0.4, 0.38, 0.24, 5 + i * 2 + j));
      at(0.58, 2.0, () => LF.bottles(K, 2, 0.11, 0.8));
      LF.extinguisher(K, [0.55, 0, 2.42]);
    });
    //
    K.at(wallF([0, 0, -hw], Z, X), () => {
      for (const z of [0.62, 1.62]) LF.frame(K, -1.4, 1.3, z);
      LF.rail(K, [-0.9, 0, 0.75], [-0.2, 0, 0.75]);
      for (let i = 0; i < 2; i++)
        for (let j = 0; j < 2; j++)
          at(-1.0 + i * 0.46, 1.05 + j * 0.38 - 0.05, () => LF.locker(K, 0.44, 0.36, 0.24, 9 + i + j * 2));
      at(0.55, 2.15, () => LF.rack(K, 1.1, 0.6, 0.3, 2, 4));
      at(-0.75, 2.1, () => {
        cb(K, 'millS', 1.0, 0.03, 0.7, [0, 0.015, 0], 0.008);
        K.at(T(-0.1, 0.2, 0.08), () => {
          drum(K.g('pntG'), 0.14, -0.3, 0.25, 20, { ch: 0.02 });
          for (let i = 0; i < 6; i++) ring(K.g('mill'), -0.25 + i * 0.07, 0.14, 0.16, 0.02, 20);
          drum(K.g('millK'), 0.1, 0.25, 0.4, 14);
        });
        for (const x of [-0.3, 0.1]) cb(K, 'millS', 0.05, 0.1, 0.26, [x, 0.07, 0.08], 0.006);
        pipe(
          K.g('pipe'),
          [
            [0.3, 0.2, 0.08],
            [0.42, 0.2, 0.08],
            [0.42, 0.12, -0.25],
            [0.5, 0.08, -0.3],
          ],
          0.03,
        );
        HW.wheel(K, [-0.35, 0.03, -0.22], 0.06, 'millG');
        HW.dial(K, [-0.1, 0.03, -0.22], 0.045);
        HW.dial(K, [0.05, 0.03, -0.22], 0.045);
        HW.lever(K, [0.2, 0.03, -0.24], 0.4);
      });
      //
      LF.track(K, [-0.2, 0, 0.75], [-0.2, 0, 1.55]);
      LF.track(K, [1.15, 0, 0.75], [1.15, 0, 1.55]);
      at(0.25, 1.12, () => LF.fixturePlate(K, 0.5, 0.4, 0.05, 17));
      at(0.82, 0.98, () => LF.pressure(K, 0.42, 0.28));
      HW.blanket(K, 0.42, 0.3, [0.82, 0, 1.36], 'qltW', { t: 0.03, cell: 0.2, seed: 5 });
      LF.rail(K, [0.0, 0, 1.45], [0.5, 0, 1.45]);
      LF.cue(K, [0.25, 0, 0.8], 0.16, 0.1, 0.04);
      LF.dots(K, [
        [-0.08, 0, 0.8],
        [0.55, 0, 0.78],
        [1.05, 0, 0.75],
      ]);
      LF.umbilical(
        K,
        [
          [1.3, 0.06, 1.56],
          [0.6, 0.06, 1.56],
          [0.0, 0.06, 1.57],
          [-0.3, 0.06, 1.57],
        ],
        { r: 0.022, every: 0.4 },
      );
      HW.bundle(
        K,
        [
          [-1.35, 0.05, 2.5],
          [-1.35, 0.05, 1.6],
          [-1.3, 0.06, 0.8],
          [-1.1, 0.05, 0.5],
          [0.2, 0.05, 0.5],
        ],
        { n: 5, r: 0.01, every: 0.18 },
      );
      LF.line(
        K,
        [
          [-1.3, 0.07, 1.72],
          [1.3, 0.07, 1.72],
        ],
        0.025,
        'pipeW',
      );
    });
    //
    K.at(T(0.05, -D, 0), () => {
      zone(1);
      hatchDoor(K, 1.25, 1.1, 0.3);
      zone(0);
      for (const s of [-1, 1]) {
        cb(K, 'ti', 0.16, 0.16, 0.12, [-0.72, 0.1, s * 0.3], 0.015);
        rod(K.g('gun'), [-0.74, 0.17, s * 0.3 - 0.1], [-0.74, 0.17, s * 0.3 + 0.1], 0.03, 10, true);
      }
      for (const s of [-1, 1]) LF.lamp(K, 0.8, [-0.1, 0, s * 0.95], 0, 'lampW');
      LF.rail(K, [1.0, 0, -0.35], [1.0, 0, 0.35]);
      K.at(M(T(1.12, 0, 0.75), RY(-PI / 2)), () => {
        cb(K, 'pntW', 0.3, 0.07, 0.2, [0, 0.035, 0], 0.01);
        HW.lampDot(K, [-0.09, 0.07, -0.03], 'ledR', 0.012);
        HW.lampDot(K, [-0.04, 0.07, -0.03], 'ledG', 0.012);
        HW.sw(K, [0.03, 0.07, -0.02]);
        HW.sw(K, [0.09, 0.07, -0.02], -1);
        HW.stencil(K, 'HATCH', 0.016, [0, 0.07, 0.05]);
      });
      K.at(T(-1.25, 0, 0), () => HW.perfGrille(K, 0.25, 0.9, [0, 0, 0]));
      zone(1);
      LF.stowed(K, [1.1, 0, -0.78], 0.5, 0.3, 0.2, { seed: 31, rot: PI / 2, ties: false });
      //
      HW.duct(
        K,
        [
          [0.75, 0.1, 1.08],
          [0.95, 0.12, 1.1],
          [1.15, 0.3, 1.12],
          [1.2, 0.8, 1.13],
          [1.2, 1.5, 1.13],
          [1.18, 2.0, 1.1],
        ],
        0.07,
      );
      for (const y of [0.8, 1.5])
        K.at(T(1.2, y, 1.13), () => {
          cyl(K.g('webK'), 0.08, -0.015, 0.015, 14, { caps: false });
          box(K.g('millS'), 0.12, 0.03, 0.03, [0.1, 0, 0]);
        });
      cb(K, 'wallF', 0.2, 0.2, 0.2, [0.7, 0.1, 1.08], 0.02);
      cb(K, 'wallF', 0.2, 0.12, 0.2, [1.18, 2.04, 1.1], 0.02);
      zone(0);
    });
    K.fill = 0;
    K.remap = null;
  });
}
