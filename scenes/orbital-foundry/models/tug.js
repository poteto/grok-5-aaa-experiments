//
//
import {
  Builder,
  spline,
  add,
  sub,
  mul,
  madd,
  cross,
  norm,
  mix,
  dist,
  clamp,
  smooth,
  rrect,
  perp,
  PI,
  round,
  oct,
  panel,
  axial,
  along,
  tools,
  bell,
  domeProfile,
} from './tug-kit.js';
import { buildArm, head } from './tug-arm.js';
import { poseModel, applyPoint } from './core.js';

//
//
const POSES = {
  stow: {
    'shoulder-yaw': -3.1416,
    'shoulder-pitch': -0.7879,
    elbow: 4.4369,
    'forearm-roll': 0.5804,
    'wrist-pitch': 0,
    'wrist-yaw': 0.414,
    'wrist-roll': 0,
    spread: -0.95,
    bumper: 0,
    'latch-1': 0,
  },
  push: {
    'shoulder-yaw': -0.5274,
    'shoulder-pitch': 0.2811,
    elbow: -0.7121,
    'forearm-roll': 0,
    'wrist-pitch': 0.431,
    'wrist-yaw': 0.5274,
    'wrist-roll': 0,
    spread: 0,
    bumper: 0,
    'latch-1': 0,
  },
  tow: {
    'shoulder-yaw': -0.6101,
    'shoulder-pitch': -0.403,
    elbow: -0.8864,
    'forearm-roll': -0.7591,
    'wrist-pitch': -1.9936,
    'wrist-yaw': 0,
    'wrist-roll': 0,
    spread: -0.95,
    bumper: 0,
    'latch-1': 0,
  },
};

export const PARAMS = {
  length: 14, //
  beam: 1, //
  cabinRadius: 1.15, //
  tankRadius: 0.82, //
  armReach: 11, //
  rcsSpan: 7, //
  gripRadius: 0.3,
};

//
const hullSec = (cz, wp, wm, cy, t, d, k = 0.52) => [
  [cz + wp, cy - 0.08 * d],
  [cz + wp * 0.87, cy + t * 0.55],
  [cz + wp * k, cy + t],
  [cz - wm * k, cy + t],
  [cz - wm * 0.87, cy + t * 0.55],
  [cz - wm, cy - 0.08 * d],
  [cz - wm * 0.84, cy - d * 0.64],
  [cz - wm * 0.5, cy - d],
  [cz + wp * 0.5, cy - d],
  [cz + wp * 0.84, cy - d * 0.64],
];
const sparSec = (w, h) => oct(w, h, 0.45);

export function build({ lod = 0, seed = 1, params = {} } = {}) {
  const P = { ...PARAMS, ...params };
  const b = new Builder('tug', { lod, seed, size: 14 });
  b.baseAge = 0.5;
  if (lod) b.q = lod > 1 ? 0.24 : 0.46;
  const K = tools(b),
    { N, mat } = K;
  const sx = P.length / 14,
    sz = P.beam,
    R = P.cabinRadius,
    T = P.tankRadius,
    gr = P.gripRadius;
  const X = (x) => x * sx,
    FW = [1, 0, 0],
    UP = [0, 1, 0];
  const white = (n, o) => mat('paint-white', n, { age: 0.45, ...o });
  const white2 = (n, o) => mat('paint-white', n, { age: 0.55, tint: [0.93, 0.93, 0.92], ...o });
  const grey = (n, o) => mat('paint-grey', n, { age: 0.5, ...o });
  const alloy = (n, o) => mat('anodised', n, { age: 0.5, contact: 0.12, ...o });
  const bare = (n, o) => mat('brushed', n, { age: 0.45, contact: 0.25, ...o });
  const dark = (n, o) => mat('carbon', n, { age: 0.5, ...o });
  const acc = (n, o) => mat('paint-safety', n, { age: 0.5, contact: 0.3, ...o });
  const ochre = (n, o) => mat('paint-safety', n, { age: 0.5, tint: [1, 0.95, 0.85], ...o });
  const B = sz; //
  //
  const tether = (p, n) => {
    if (lod) return;
    K.ax(p, n, Math.abs(n[1]) > 0.9 ? FW : UP, () => {
      alloy('tether-boss', { contact: 0.8 });
      K.drum(0.07, -0.03, 0.03, 0.01, 10);
      acc('tether-eye', { contact: 1 });
      b.with(() => {
        b.move(0, 0.08, 0);
        b.turn([0, 0, 1], PI / 2);
        b.torus(0.055, 0.016, { n: 12, k: 6 });
      });
    });
  };
  //
  const cover = (w, l, fin) => {
    if (lod) return;
    b.with(() => {
      b.turn([1, 0, 0], -PI / 2);
      grey('cover-seam');
      b.extrude(rrect(w + 0.05, l + 0.05, 0.06, 1), -0.04, 0.012);
      (fin || white2)('access-cover', { contact: 0.25 });
      b.extrude(rrect(w, l, 0.04, 1), -0.03, 0.03);
      alloy('cover-latch', { contact: 0.6 });
      for (const sx_ of [1, -1])
        for (const sy of [1, -1]) b.box([sx_ * (w / 2 - 0.06), sy * (l / 2 - 0.06), 0.032], [0.05, 0.05, 0.015], 0);
    });
  };
  //
  const bowY = -0.3;
  const c0 = X(-1.45); //
  //
  const core = axial(
    b,
    [
      [c0, 0, 1.7 * B, 1.7 * B, 0, 1.1, 1.0, 0.55],
      [c0 + 0.3, 0, 1.85 * B, 1.8 * B, 0, 1.2, 1.1, 0.6],
      [X(0.6), 0.12, 1.85 * B, 1.6 * B, 0, 1.2, 1.1, 0.62],
      [X(1.3), 0.45, 1.25 * B, 1.1 * B, -0.15, 0.9, 0.85, 0.6],
    ],
    hullSec,
  );
  grey('chassis-substructure', { age: 0.55, tint: [0.8, 0.8, 0.82] });
  core.loft(0, 0, 1, { step: 0.6, r: 0.05 });
  const tx = (x) => core.tx(x);
  const onCore = (t0, t1, groups, fn) =>
    groups.forEach((g, i) => {
      fn(i);
      core.patch(t0 + 0.015 / core.len, t1 - 0.015 / core.len, g[0], g[1], 0.035);
    });
  const bays = [c0 + 0.32, X(-0.15), X(0.6), X(1.28)].map(tx);
  if (lod < 2)
    for (let i = 0; i < bays.length - 1; i++) {
      onCore(
        bays[i],
        bays[i + 1],
        [
          [0.02, 1.97],
          [2.03, 2.97],
          [3.03, 4.98],
          [5.03, 6.97],
          [8.03, 9.97],
          [7.05, 7.95],
        ],
        (k) => {
          if (i === 2) return ochre('livery-collar');
          if (k >= 3) return grey('keel-plate', { tint: [1.25, 1.25, 1.25] });
          if (i === 0) return ochre('livery-service', { keep: true });
          white('chassis-skin');
        },
      );
    }
  else {
    ochre('livery-service');
    core.loft(0.03, bays[0], bays[1]);
    white('chassis-skin');
    core.loft(0.03, bays[1], bays[2]);
    ochre('livery-collar');
    core.loft(0.03, bays[2], bays[3]);
  }
  mat('radiator', 'body-radiator', { age: 0.4 });
  core.patch(tx(c0 + 0.45), tx(X(-0.25)), 0.12, 0.9, 0.06);
  core.patch(tx(X(-0.05)), tx(X(0.5)), 0.12, 0.9, 0.06);
  alloy('frame-ring');
  core.loft(0.05, 0, tx(c0 + 0.3), { ch: 0.02 });
  core.loft(0.06, tx(X(0.55)), tx(X(0.65)), { ch: 0.015 });
  if (lod < 2) {
    alloy('radiator-manifold');
    core.patch(tx(c0 + 0.45), tx(X(0.5)), 1.05, 1.3, 0.1);
    if (!lod)
      for (let x = c0 + 0.52; x < X(0.45); x += 0.14) {
        mat('radiator', 'radiator-tube', { tint: [0.9, 0.9, 0.9] });
        core.patch(tx(x), tx(x + 0.05), 0.17, 0.85, 0.075, 0.03);
      }
  }
  //
  {
    const onH = (x, e, fn) => {
      const { p, n } = core.at(tx(x), e, 0.035);
      K.ax(p, n, FW, fn);
    };
    const g2 = (nm, o) => grey(nm, { tint: [1.7, 1.7, 1.7], ...o });
    onH(c0 + 0.75, 6.5, () => cover(0.6, 0.4, g2));
    onH(X(0.1), 6.5, () => cover(0.5, 0.4, g2));
    onH(c0 + 0.7, 8.5, () => cover(0.5, 0.4, g2));
    onH(X(0.15), 8.5, () => cover(0.7, 0.4, g2));
    onH(c0 + 0.8, 5.5, () => cover(0.55, 0.35, g2));
    onH(X(0.1), 9.5, () => cover(0.6, 0.35, g2));
    onH(c0 + 0.9, 1.65, () => cover(0.7, 0.35, ochre));
    onH(X(0.25), 1.65, () => cover(0.4, 0.3));
    onH(c0 + 0.85, 2.75, () => cover(0.6, 0.45, ochre));
    onH(X(0.25), 3.6, () => cover(0.45, 0.4));
    for (const [x, e, l] of [
      [X(0.15), 7.9, 0.5],
      [c0 + 0.3 + 0.9, 2.4, 0.5],
      [X(0.25), 4.4, 0.5],
      [c0 + 0.8, 9.45, 0.6],
    ]) {
      const { p, n } = core.at(tx(x), e, 0.04);
      K.rail(add(p, [-l / 2, 0, 0]), add(p, [l / 2, 0, 0]), n);
    }
    for (const [x, e] of [
      [c0 + 0.45, 1.65],
      [X(0.45), 9.5],
      [c0 + 0.45, 8.5],
      [X(0.45), 5.5],
    ]) {
      const { p, n } = core.at(tx(x), e, 0.04);
      tether(p, n);
    }
    //
    if (lod < 2)
      K.ax([X(1.3), -0.25, -0.15], FW, UP, () =>
        b.with(() => {
          grey('service-hatch-frame');
          b.with(() => {
            b.turn([1, 0, 0], -PI / 2);
            b.hoop(rrect(1.0, 0.7, 0.12, 2), rrect(0.86, 0.56, 0.07, 2), -0.05, 0.06);
            white2('service-hatch', { contact: 0.6 });
            b.extrude(rrect(0.86, 0.56, 0.07, 2), -0.05, 0.03);
          });
        }),
      );
  }
  //
  const xb = X(5.35) + 0.1;
  let frameNode, frameAt;
  {
    const A = [X(1.2), -0.2, 0.5],
      E = [xb - 0.25, bowY, 0],
      lenF = dist(A, E),
      d = norm(sub(E, A));
    const up = perp(d, UP),
      sd = cross(d, up);
    //
    const at = (t, i, k = 1) => {
      const w = mix(0.74, 0.42, t) * k,
        h = mix(0.6, 0.4, t) * k;
      const [u, v] = [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ][i % 4];
      return madd(madd(madd(A, d, t * lenF), sd, u * w), up, v * h);
    };
    const nb = 3,
      tsB = [0, 0.38, 0.71, 1];
    white('frame-chord');
    for (let i = 0; i < 4; i++) {
      if (lod > 1) {
        along(
          b,
          [
            [...at(-0.05, i), 0.12, 0.13],
            [...at(1.03, i), 0.1, 0.11],
          ],
          sparSec,
        ).loft();
        continue;
      }
      const m = along(
        b,
        [
          [...at(-0.05, i), 0.15, 0.16],
          [...at(0.14, i), 0.11, 0.12],
          [...at(0.86, i), 0.1, 0.11],
          [...at(1.03, i), 0.13, 0.14],
        ],
        sparSec,
      );
      m.loft();
    }
    alloy('frame-web');
    for (let j = 0; j <= nb; j++)
      for (let i = 0; i < 4; i++) {
        const t = tsB[j];
        if (j > 0) {
          alloy('frame-web');
          K.taper(at(t, i), at(t, i + 1), 0.08, 0.09, 1, { up: d });
        }
        if (j < nb && !(lod > 1 && i % 2)) {
          grey('frame-diagonal', { tint: [1.4, 1.4, 1.4] });
          const f = (j + i) % 2;
          K.taper(at(t, i + f), at(tsB[j + 1], i + 1 - f), 0.07, 0.1, 1, { up: i % 2 ? sd : up });
        }
        if (!lod && j > 0) {
          alloy('frame-node');
          const c = at(t, i);
          K.ax(c, d, up, () =>
            K.prism([
              [-0.13, 0.12, 0.12],
              [0.13, 0.12, 0.12],
            ]),
          );
        }
      }
    //
    mat('mli-silver', 'service-trunk', { age: 0.5 });
    b.rod(madd(A, d, -0.1), E, 0.2, 0.17, { n: 24 });
    if (!lod) {
      for (const [o, f] of [
        [0.32, bare],
        [-0.32, acc],
      ]) {
        f('trunk-line');
        b.rod(madd(at(0, 0, 0), sd, o), madd(madd(A, d, lenF), sd, o * 0.7), 0.035, 0.035);
      }
      dark('trunk-clamp');
      for (let j = 1; j < nb; j++) {
        const c = add(A, mul(d, tsB[j] * lenF));
        b.rod(madd(c, d, -0.05), madd(c, d, 0.05), 0.25);
        b.rod(c, at(tsB[j], 2), 0.03);
        b.rod(c, at(tsB[j], 0), 0.03);
      }
    }
    //
    ochre('bow-node');
    K.frame([xb - 0.45, bowY, 0], UP, FW, () => {
      K.prism(
        [
          [0, 0.56, 0.58],
          [0.15, 0.64, 0.64],
          [0.45, 0.62, 0.62],
        ],
        (w, h) => oct(w, h, 0.6),
      );
      alloy('bow-node-ring');
      K.prism(
        [
          [-0.04, 0.5, 0.52],
          [0.06, 0.56, 0.58],
        ],
        (w, h) => oct(w, h, 0.6),
      );
    });
    b.colCapsule(A, E, 0.65);
    frameNode = at(0.38, 0);
    frameAt = at;
  }
  //
  //
  //
  const cab = [X(-0.1), 1.0, -(1.1 * B + R * 0.8)],
    CL = 3.9;
  {
    const ys = [cab[0] + 0.5, cab[0] + 2.4],
      low = cab[1] - R - 0.22;
    //
    const L0 = [c0 + 0.5, -0.6, -1.2 * B],
      L1p = [ys[0], low, cab[2]],
      L2p = [ys[1], low, cab[2]],
      L3 = frameAt(0.71, 2);
    grey('cradle-longeron', { tint: [1.3, 1.3, 1.3] });
    const cr = along(
      b,
      [
        [...L0, 0.24, 0.26],
        [...L1p, 0.18, 0.18],
        [...L2p, 0.17, 0.17],
        [...L3, 0.14, 0.15],
      ],
      sparSec,
    );
    cr.loft();
    if (lod < 2) {
      alloy('cradle-fitting');
      cr.loft(0.035, 0.88, 1, { ch: 0.02, n: 0 });
      cr.loft(0.035, 0, 0.12, { ch: 0.02, n: 0 });
    }
    b.colCapsule(L0, L2p, 0.25);
    b.colCapsule(L2p, L3, 0.25);
    for (const [k, x] of ys.entries()) {
      //
      K.frame([x, cab[1], cab[2]], UP, FW, () => {
        alloy('cabin-saddle', { keep: true });
        //
        const m = N(20, 10, 5),
          G = [-0.14, 0.14].map((dy) =>
            [...Array(m + 1)].map((_, i) => {
              const a = mix(1.75, 3.75, i / m),
                r = R + 0.13;
              return [r * Math.cos(a), dy, -r * Math.sin(a)];
            }),
          );
        panel(b, G, 0.16, (p) => [p[0], 0, p[2]], 0.8);
        if (!lod) {
          alloy('saddle-strap');
          b.lathe(
            [
              [R - 0.01, -0.04],
              [R + 0.065, -0.04],
              [R + 0.065, 0.04],
              [R - 0.01, 0.04],
            ],
            { n: 56 },
          );
        }
      });
      const foot = [x, low, cab[2]],
        inner = [x, cab[1] - 0.3, cab[2] + R + 0.12],
        outer = [x, cab[1] - 0.95, cab[2] - 0.55 * R];
      grey('saddle-web', { tint: [1.3, 1.3, 1.3] });
      K.taper(foot, outer, 0.16, 0.16);
      K.taper([x - (k ? 0.4 : 0.1), -0.55, -1.2 * B], foot, 0.24, 0.2);
      alloy('saddle-strut');
      const anchor = k ? frameAt(0.38, 1) : [x + 0.1, 0.5, -1.4 * B];
      K.strut(inner, anchor, 0.075);
      if (k) K.strut(foot, frameAt(0.38, 2), 0.08);
      K.strut([x, cab[1] - 0.75, cab[2] + 0.8], k ? frameAt(0.2, 1) : [x, -0.1, -1.5 * B], 0.07);
    }
    //
    const t0 = [c0 + 0.75, 0.45, -1.0 * B],
      t1 = [cab[0] - 0.15, cab[1] - 0.1, cab[2] + 0.1];
    b.along(t0, t1, (L) => {
      white2('transfer-tunnel');
      K.drum(0.5, 0, L, 0, 32);
      alloy('tunnel-flange');
      K.drum(0.58, L * 0.45, L * 0.45 + 0.1, 0.02, 32);
      K.drum(0.6, L * 0.2, L * 0.2 + 0.1, 0.02, 32);
    });
    b.colCapsule(t0, t1, 0.5);
    //
    for (const t of [0.1, 0.55]) {
      const p = add(mix(L1p, L2p, t), [0, 0, -0.17]);
      K.rail(p, add(p, [0.55, 0, 0]), [0, 0, -1]);
    }
    tether(add(L1p, [-0.1, -0.17, 0]), [0, -1, 0]);
    tether(add(L2p, [0.25, -0.17, 0.05]), [0, -1, 0]);
  }
  //
  //
  K.frame(cab, UP, FW, () => {
    const seg = N(64, 48, 48),
      yb = CL - 1.25,
      rn = R * 0.55;
    white('crew-module', { age: 0.4 });
    //
    const c0y = yb - 0.1,
      c1y = CL - 0.25,
      droop = (R - rn) / (c1y - c0y),
      prof = [],
      kb = N(8, 4, 2);
    for (let i = 0; i <= kb; i++) {
      const a = ((i / kb) * PI) / 2;
      prof.push([R * Math.sin(a), -R * 0.5 * Math.cos(a)]);
    }
    if (lod > 1) prof.push([R, c0y], [rn, c1y], [rn * 0.6, CL + 0.02], [0, CL + 0.08]);
    else {
      const sm = spline(
        [
          [R, c0y - 0.25],
          [R, c0y - 0.08],
          [R - droop * 0.12, c0y + 0.12],
          [mix(R, rn, 0.5), mix(c0y, c1y, 0.5)],
          [rn + droop * 0.12, c1y - 0.12],
          [rn * 0.95, c1y + 0.06],
          [rn * 0.78, c1y + 0.2],
          [rn * 0.45, c1y + 0.3],
          [0, c1y + 0.34],
        ],
        N(4, 2, 1),
      );
      prof.push(...sm);
    }
    b.lathe(prof, { n: seg, crease: 1.2 });
    alloy('cabin-flange');
    K.band(R * 0.98, R * 1.05, -0.06, 0.06, seg);
    ochre('livery-cabin');
    K.band(R * 0.99, R + 0.025, 0.06, 1.0, seg);
    //
    ochre('livery-dome');
    b.lathe(
      prof.slice(0, kb + 1).map(([r, y]) => [r * 1.012 + 0.004, y * 1.012 - 0.006]),
      { n: seg, crease: 1.2 },
    );
    if (lod < 2) {
      alloy('cabin-frame-ring');
      for (const y of [1.0, yb - 0.38]) K.band(R, R + 0.03, y, y + 0.06, seg);
    }
    //
    const rad = (a, y, r = R) => [r * Math.cos(a), y, -r * Math.sin(a)];
    const dirA = (a) => [Math.cos(a), 0, -Math.sin(a)];
    const slope = Math.atan(droop);
    const port = (a, y, r, tilt, w, h, glow) => {
      const n = norm(add(mul(dirA(a), Math.cos(tilt)), [0, Math.sin(tilt), 0]));
      K.ax(rad(a, y, r), n, [0, 1, 0], () =>
        b.with(() => {
          b.turn([1, 0, 0], -PI / 2); //
          const k = N(4, 2, 1),
            In = rrect(w, h, 0.1, k),
            O = rrect(w + 0.1, h + 0.1, 0.14, k);
          if (lod < 2) {
            grey('viewport-frame', { contact: 0.3, keep: true });
            b.hoop(O, In, -0.12, 0.05);
            if (!lod) {
              dark('viewport-reveal');
              b.hoop(rrect(w + 0.01, h + 0.01, 0.105, k), rrect(w - 0.03, h - 0.03, 0.09, k), -0.1, 0.035);
            }
          }
          b.glass(glow, [1, 0.82, 0.62]);
          b.def.keep = true;
          b.extrude(In, -0.1, lod < 2 ? 0.025 : 0.03);
        }),
      );
    };
    //
    const va = 0.7;
    port(va, c0y + 0.5, R - droop * 0.5, slope, 0.56, 0.42, 0.03);
    port(va, 1.96, R, 0, 0.46, 0.36, 0);
    port(va, 1.37, R, 0, 0.46, 0.36, 0);
    //
    {
      const a = -1.35,
        y = 1.68;
      K.ax(rad(a, y, R - 0.1), dirA(a), [0, 1, 0], () => {
        alloy('hatch-coaming', { contact: 0.6, keep: true });
        b.lathe(
          [
            [0, -0.1],
            [0.62, -0.1],
            [0.62, 0.14],
            [0.56, 0.2],
            [0.46, 0.2],
            [0.46, 0.13],
            [0, 0.13],
          ],
          { n: 40 },
        );
        grey('hatch', { contact: 0.8, keep: true, tint: [1.3, 1.3, 1.3] });
        K.drum(0.44, 0.1, 0.17, 0.02, 40);
        if (!lod) {
          acc('hatch-handle');
          b.box([0, 0.2, 0], [0.05, 0.04, 0.3], 0);
          b.box([0, 0.18, 0.12], [0.04, 0.04, 0.04], 0);
          bare('hatch-rim');
          K.bolts(0.53, 0.2, 20, 0.016);
        }
        b.zone('handling', [0, 0.2, 0], 1.1, 0.8);
      });
      for (const da of [-0.64, 0.64]) K.rail(rad(a + da, y - 0.4), rad(a + da, y + 0.4), dirA(a + da));
      //
      for (const [b0, y0] of [
        [-0.35, 1.15],
        [-0.35, 1.75],
        [1.15, 1.2],
      ])
        K.rail(rad(b0, y0), rad(b0, y0 + 0.42), dirA(b0));
      tether(rad(a + 0.8, y - 0.45), dirA(a + 0.8));
      tether(rad(a - 0.8, y - 0.45), dirA(a - 0.8));
      tether(rad(-0.1, 1.65), dirA(-0.1));
      K.ax(rad(1.55, 1.65, R - 0.01), dirA(1.55), [0, 1, 0], () => cover(0.55, 0.36));
      K.ax(rad(-0.1, 1.3, R - 0.01), dirA(-0.1), [0, 1, 0], () => cover(0.3, 0.22));
    }
    b.colCapsule([0, 0.6, 0], [0, CL - 1.1, 0], R);
    b.colSphere([0, CL - 0.6, 0], 0.65);
  });
  //
  const stabBearings = [];
  K.frame([xb, bowY, 0], UP, FW, () => {
    const seg = N(64, 48, 40);
    alloy('bow-adapter', { contact: 0.3 });
    b.lathe(
      [
        [0, -0.1],
        [0.56, -0.1],
        [0.6, 0],
        [0.6, 0.08],
        [0.55, 0.1],
        [0.6, 0.55],
        [0.8, 0.72],
        [0.8, 0.8],
        [0.6, 0.8],
        [0.58, 0.6],
        [0, 0.6],
      ],
      { n: seg },
    );
    if (lod < 2) {
      //
      dark('dock-bellows');
      b.lathe(
        [
          [0.7, 0.75],
          [0.69, 1.0],
          [0.58, 1.0],
          [0.58, 0.75],
          [0.7, 0.75],
        ],
        { n: seg },
      );
      if (!lod) {
        alloy('adapter-rib');
        b.radial(12, () =>
          K.plate(
            [
              [0.5, 0.1],
              [0.62, 0.12],
              [0.78, 0.72],
              [0.58, 0.6],
            ],
            0.04,
            0,
          ),
        );
      }
    }
    bare('dock-ring', { contact: 0.9 });
    {
      const y = lod < 2 ? 0.92 : 0.78;
      b.lathe(
        [
          [0.6, y],
          [0.84, y],
          [0.86, y + 0.03],
          [0.86, 1.06],
          [0.83, 1.1],
          [0.64, 1.1],
          [0.6, 1.05],
          [0.6, y],
        ],
        { n: seg },
      );
    }
    dark('dock-hatch', { contact: 0.5 });
    K.drum(0.59, 0.58, 0.7, 0.04, seg);
    b.zone('handling', [0, 1.0, 0], 1.4, 1);
    b.socket('push', 'dock', [0, 1.1, 0], [0, 1, 0], [1, 0, 0], 0.85);
    b.colCapsule([0, 0, 0], [0, 0.3, 0], 0.75);
    //
    if (lod < 2) {
      alloy('damper-sleeve');
      b.radial(3, () => b.at([0.36, 0.68, 0], () => K.drum(0.1, 0, 0.36, 0.015, 16)));
    }
    alloy('damper-sleeve');
    K.drum(0.22, 0.65, 1.0, 0.02, 24);
    b.joint('bumper', [0, 1.2, 0], [0, -1, 0], { type: 'slider', limits: [0, 0.14] }, () => {
      bare('damper-rod', { contact: 0.6 });
      K.drum(0.16, 0.8, 1.2, 0, 20);
      if (lod < 2) b.radial(3, () => b.at([0.36, 0.85, 0], () => K.drum(0.065, 0, 0.36, 0, 12)));
      grey('bumper-platen', { contact: 0.6 });
      K.drum(0.62, 1.18, 1.27, 0.02, seg);
      mat('mli-cloth', 'bumper-pad', { age: 0.6, contact: 1, tint: [0.45, 0.42, 0.4] });
      if (lod > 1) mat('paint-grey', 'bumper-pad', { tint: [0.8, 0.8, 0.8] });
      K.drum(0.58, 1.26, 1.4, 0.04, seg);
      if (!lod) {
        dark('bumper-groove');
        for (const r of [0.2, 0.4]) K.band(r, r + 0.03, 1.395, 1.408, 40);
      }
      b.socket('bumper', 'hold', [0, 1.4, 0], [0, 1, 0], [1, 0, 0], 0.6);
      b.zone('handling', [0, 1.4, 0], 1, 1);
      b.colBox([0, 1.32, 0], [1.0, 0.16, 1.0]);
    });
    b.body('bumper', { mass: 120, material: 'rubber' });
    //
    //
    const reachS = 2.9,
      bearings = [];
    b.radial(
      4,
      (i) => {
        const H = [0.95, -0.15, 0],
          Tip = [reachS, 1.68, 0],
          nm = i ? 'spread-' + (i + 1) : 'spread';
        bearings.push(b.W([reachS, 2.0, 0]).map((v) => +v.toFixed(3)));
        alloy('stabiliser-hinge');
        b.at(H, () => {
          K.plate(
            lod > 1
              ? [
                  [-0.5, -0.2],
                  [0, -0.15],
                  [0, 0.15],
                  [-0.5, 0.25],
                ]
              : [
                  [-0.55, -0.25],
                  [0.08, -0.16],
                  [0.14, 0],
                  [0.08, 0.16],
                  [-0.55, 0.3],
                ],
            0.56,
            lod ? 0 : 0.05,
          );
        });
        b.joint(
          nm,
          H,
          [0, 0, 1],
          { limits: [-0.95, 0.1], ...(i ? { follow: { joint: 'spread', scale: 1, offset: 0 } } : {}) },
          () => {
            white('stabiliser-strut', { keep: true });
            //
            const top = [reachS, 1.42, 0];
            for (const z of [-1, 1]) {
              const a = add(H, [0, 0, z * 0.3]),
                c = add(top, [0, 0, z * 0.1]);
              K.ax(a, sub(c, a), [0, 0, 1], () => {
                const L = dist(a, c);
                K.prism(
                  lod > 1
                    ? [
                        [0, 0.09, 0.15],
                        [L, 0.07, 0.1],
                      ]
                    : [
                        [0, 0.08, 0.16],
                        [0.35, 0.08, 0.16],
                        [L, 0.065, 0.1],
                      ],
                );
              });
            }
            if (lod < 2) {
              grey('stabiliser-web', { tint: [1.3, 1.3, 1.3] });
              for (const t of [0.4, 0.7]) {
                const m = mix(H, top, t),
                  w = mix(0.3, 0.1, t);
                K.taper(add(m, [0, 0, -w]), add(m, [0, 0, w]), 0.08, 0.08);
              }
              bare('stabiliser-pin', { contact: 0.7 });
              b.rod(add(H, [0, 0, -0.42]), add(H, [0, 0, 0.42]), 0.12, 0.12, { n: 16 });
            }
            b.at(Tip, () => {
              //
              alloy('stabiliser-shoe', { keep: true });
              if (lod < 2) {
                K.drum(0.46, -0.02, 0.2, 0.04, 28);
                b.lathe(
                  [
                    [0, -0.34],
                    [0.16, -0.34],
                    [0.2, -0.2],
                    [0.4, 0],
                    [0, 0],
                  ],
                  { n: 20 },
                );
              }
              mat('carbon', 'stabiliser-pad', { age: 0.6, contact: 1, keep: true });
              if (lod > 1) mat('steel', 'stabiliser-pad', { keep: true });
              K.drum(0.42, lod > 1 ? -0.05 : 0.19, 0.32, 0.03, 28);
              if (lod < 2) {
                mat('steel', 'shoe-dog', { contact: 1, keep: true });
                b.radial(3, () =>
                  K.plate(
                    [
                      [0.4, -0.05],
                      [0.56, -0.02],
                      [0.6, 0.3],
                      [0.47, 0.3],
                      [0.44, 0.1],
                    ],
                    0.16,
                    0.02,
                  ),
                );
              }
              b.zone('handling', [0, 0.32, 0], 0.7, 0.8);
              b.colSphere([0, -0.12, 0], 0.42);
            });
            b.colCapsule(H, Tip, 0.2);
          },
        );
        b.body(nm, { mass: 110 });
      },
      PI / 4,
    );
    stabBearings.push(...bearings);
  });
  //
  const xa = X(-5.45); //
  const tz = T + 0.5,
    tL = c0 - xa - 0.1,
    tx0 = xa + 0.05;
  //
  {
    const tc = axial(
      b,
      [
        [xa - 0.1, 0, 0.42, 0.42, 0, 0.8, 0.75],
        [mix(xa, c0, 0.5), 0, 0.4, 0.4, 0, 0.7, 0.68],
        [c0 + 0.1, 0, 0.5, 0.5, 0, 0.95, 0.9],
      ],
      hullSec,
    );
    grey('thrust-core');
    tc.loft();
    white2('core-cover');
    tc.patch(0.1, 0.9, 1.05, 3.95, 0.03);
    if (lod < 2) {
      mat('mli-cloth', 'core-blanket');
      K.ax(tc.at(0.5, 7.5, 0.03).p, [0, -1, 0], FW, () => cover(1.0, 0.5));
      K.ax(tc.at(0.2, 7.5, 0.03).p, [0, -1, 0], FW, () => cover(0.4, 0.4));
      mat('mli-cloth', 'core-blanket');
      tc.patch(0.15, 0.85, 6.1, 8.9, 0.03);
    }
    b.colBox([mix(xa, c0, 0.5), 0, 0], [c0 - xa, 1.5, 2 * (tz + T)]);
  }
  for (const s of [1, -1]) {
    //
    K.frame([tx0, 0, s * tz], UP, FW, () => {
      const h = T * 0.72,
        k = N(10, 5, 3),
        { p, q } = domeProfile(T, tL, h, k);
      const straps = [h + 0.1, tL - h - 0.1];
      const ys = [];
      const ny = N(28, 6, 1);
      for (let i = 1; i < ny; i++) ys.push(mix(h, tL - h, i / ny));
      const prof = [...p, ...ys.map((y) => [T, y]), ...q];
      mat('mli-cloth', 'tank-blanket', { age: 0.55 });
      const puff = (a, y) => {
        if (lod) return 0;
        const gore = Math.abs(Math.sin(a * 5)),
          inb = clamp((y - straps[0]) / (straps[1] - straps[0]));
        const along =
          y > straps[0] && y < straps[1]
            ? Math.sin(PI * ((inb * 3) % 1))
            : 0.8 * smooth(0, 0.3, Math.min(Math.abs(y - straps[0]), Math.abs(y - straps[1])));
        return 0.026 * Math.pow(gore, 0.5) * (0.4 + 0.6 * along) - 0.008;
      };
      if (lod) b.lathe(prof, { n: 40, crease: 1 });
      else K.rev(prof, 50, puff);
      if (lod < 2) {
        alloy('tank-strap');
        for (const y of straps) K.band(T - 0.02, T + 0.035, y - 0.06, y + 0.06, 56);
        mat('paint-grey', 'blanket-lacing', { tint: [1.2, 1.2, 1.2] });
        for (const f of [1 / 3, 2 / 3]) {
          const y = mix(straps[0], straps[1], f);
          K.band(T - 0.02, T + 0.022, y - 0.02, y + 0.02, 40);
        }
        grey('tank-boss');
        K.drum(0.2, -0.08, 0.1, 0.02, 20);
        K.drum(0.2, tL - 0.1, tL + 0.08, 0.02, 20);
        //
        grey('tank-saddle');
        for (const y of straps)
          K.prism([
            [y - 0.05, 0.3, 0.5, 0, s * (T + 0.15)],
            [y + 0.05, 0.3, 0.5, 0, s * (T + 0.15)],
          ]);
      }
    });
    //
    const zo = s * (tz + T * 0.78),
      yo = T * 0.82;
    alloy('longeron');
    for (const v of [1, -1]) {
      const A = [xa, v * yo * 0.9, zo],
        Cc = [c0, v * yo, s * 1.65 * B];
      if (lod < 2) {
        b.girder(A, Cc, 0.1, 0.13, { kind: 'I', flare: 0.5, flareLen: 0.3, up: UP });
      } else K.taper(A, Cc, 0.12, 0.14);
    }
    if (!lod) {
      grey('bay-diagonal');
      K.strut([xa + 0.1, -yo * 0.9, zo], [c0 - 0.1, yo, s * 1.65 * B], 0.035);
    }
    //
    if (lod === 0) {
      bare('feed-line');
      K.pipe(
        [
          [tx0 + 0.05, 0, s * tz],
          [xa - 0.25, 0, s * tz],
        ],
        0.06,
      );
    }
  }
  //
  const ye = 0,
    ze = 1.3; //
  {
    const hw = tz + T * 0.85;
    const fr = axial(
      b,
      [
        [xa - 0.42, 0, hw * 0.86, hw * 0.86, 0, 0.62, 0.62, 0.7],
        [xa - 0.18, 0, hw, hw, 0, T * 0.9, T * 0.9, 0.75],
        [xa + 0.02, 0, hw, hw, 0, T * 0.9, T * 0.9, 0.75],
      ],
      hullSec,
    );
    grey('thrust-bulkhead', { age: 0.6 });
    fr.loft();
    if (lod < 2) {
      mat('steel', 'heat-shield', { age: 0.65, tint: [1.2, 1.2, 1.2] });
      axial(
        b,
        [
          [xa - 0.46, 0, hw * 0.8, hw * 0.8, 0, 0.55, 0.55, 0.7],
          [xa - 0.4, 0, hw * 0.82, hw * 0.82, 0, 0.57, 0.57, 0.7],
        ],
        hullSec,
      ).loft();
      alloy('bulkhead-flange');
      fr.loft(0.03, 0.72, 1, { ch: 0.012 });
    }
    b.colBox([xa - 0.2, 0, 0], [0.5, T * 1.8, hw * 2]);
  }
  //
  K.frame([xa - 0.45, 0, 0], UP, [-1, 0, 0], () => {
    alloy('tow-fitting', { contact: 0.6 });
    b.lathe(
      [
        [0, -0.05],
        [0.42, -0.05],
        [0.42, 0.04],
        [0.25, 0.2],
        [0.16, 0.45],
        [0, 0.45],
      ],
      { n: 24 },
    );
    if (lod < 2)
      b.radial(
        4,
        () =>
          K.plate(
            [
              [0.15, 0],
              [0.5, -0.02],
              [0.17, 0.4],
            ],
            0.05,
            0,
          ),
        PI / 4,
      );
    bare('tow-eye', { contact: 1 });
    b.with(() => {
      b.move(0, 0.62, 0);
      b.turn([0, 0, 1], PI / 2);
      b.torus(0.2, 0.06, { n: 28 });
    });
    b.socket('tow', 'tether', [0, 0.82, 0], [0, 1, 0], [1, 0, 0], 0.26);
    b.zone('handling', [0, 0.6, 0], 0.7, 0.9);
  });
  //
  let th = 0;
  const thrusters = {};
  const nozzleSock = (role, p, size) => {
    const n = 'thruster-' + ++th;
    b.socket(n, 'thruster', p, [0, 1, 0], [1, 0, 0], size);
    (thrusters[role] ||= []).push(n);
  };
  const eL = clamp(xa - 0.45 - 0.35 + X(7.15), 0.8, 2);
  for (const s of [1, -1])
    K.frame([xa - 0.45, ye, s * ze], UP, [-1, 0, 0], () => {
      alloy('gimbal-mount');
      K.drum(0.5, -0.05, 0.06, 0.02, 32);
      K.bolts(0.44, 0.06, 16, 0.018);
      if (lod < 2) {
        alloy('thrust-strut');
        b.radial(N(6, 4, 0), () => K.strut([0.42, 0.05, 0], [0.17, 0.36, 0.08], 0.03, false));
      }
      mat('steel', 'engine-chamber', { age: 0.6, tint: [1.3, 1.3, 1.3] });
      b.lathe(
        [
          [0, 0.12],
          [0.2, 0.14],
          [0.23, 0.2],
          [0.23, 0.32],
          [0.15, 0.45],
          [0.14, 0.5],
          [0, 0.5],
        ],
        { n: 28 },
      );
      b.at([0, 0.45, 0], () => {
        const er = 0.46;
        mat('furnace-alloy', 'engine-bell', { age: 0.65 });
        const out = bell(b, er, eL, { n: N(40, 36, 34), th: 0.022, k: N(10, 5, 2) });
        if (lod < 2) {
          alloy('bell-stiffener', { age: 0.65 });
          for (const f of lod ? [0.3, 0.55, 0.78, 0.97] : [0.3, 0.52, 0.74, 0.95]) {
            const i = Math.min(out.length - 2, Math.floor(f * (out.length - 1))),
              u = f * (out.length - 1) - i,
              [r, y] = mix(out[i], out[i + 1], u);
            K.band(r - 0.015, r + 0.04, y - 0.028, y + 0.028, 32);
          }
          if (!lod)
            b.radial(8, () => {
              const pts = out
                .slice(2, -1)
                .filter((_, q) => q % 2 == 0)
                .map(([r, y]) => [r + 0.005, y, 0]);
              b.sweep(
                pts,
                [
                  [0.012, -0.01],
                  [0.012, 0.015],
                  [-0.012, 0.015],
                  [-0.012, -0.01],
                ],
                { up: [1, 0, 0], crease: 0.5 },
              );
            });
        }
        if (!lod) {
          bare('prop-line');
          for (const k of [0, 2.1, 4.2])
            b.with(() => {
              b.turn([0, 1, 0], k);
              K.pipe(
                [
                  [0.36, -0.42, 0.1],
                  [0.3, -0.3, 0.1],
                  [0.2, -0.22, 0.05],
                ],
                0.025,
                0.08,
              );
            });
          alloy('gimbal-actuator');
          b.radial(
            2,
            () => {
              b.rod([0.4, -0.4, 0], [0.2, 0.12, 0], 0.035);
            },
            PI / 4,
          );
        }
        nozzleSock('main', [0, eL, 0], +er.toFixed(3));
        b.zone('heat', [0, eL * 0.4, 0], 1.3, 1);
        b.colCapsule([0, 0.1, 0], [0, eL - 0.4, 0], 0.42);
      });
      b.zone('soot', [0, 0, 0], 1.6, 0.8);
    });
  //
  const rcsNoz = (p, d, role) =>
    K.ax(p, d, Math.abs(d[1]) > 0.9 ? FW : UP, () => {
      alloy('rcs-mount');
      if (lod < 2)
        b.lathe(
          [
            [0, -0.12],
            [0.12, -0.12],
            [0.1, 0.02],
            [0.065, 0.07],
            [0, 0.07],
          ],
          { n: 14 },
        );
      mat('furnace-alloy', 'rcs-nozzle', { age: 0.65, keep: true });
      b.at([0, 0.04, 0], () => {
        if (lod > 1)
          b.lathe(
            [
              [0, 0],
              [0.11, 0.26],
              [0, 0.2],
            ],
            { n: 20 },
          );
        else bell(b, 0.11, 0.26, { n: N(14, 11, 20), k: N(3, 1, 1), th: 0.01, t0: 0.35 });
        nozzleSock(role, [0, 0.26, 0], 0.11);
      });
    });
  const pod = (c, s, axialDir) => {
    b.at(c, () => {
      alloy('rcs-pod', { age: 0.6 });
      K.prism(
        lod > 1
          ? [
              [-0.24, 0.26, 0.2],
              [0.24, 0.26, 0.2],
            ]
          : [
              [-0.26, 0.17, 0.15],
              [-0.18, 0.28, 0.22],
              [0.18, 0.28, 0.22],
              [0.26, 0.17, 0.15],
            ],
        (w, h) => oct(w, h, 0.5),
      );
      if (lod < 2) {
        white2('pod-cover');
        K.prism(
          [
            [-0.12, 0.295, 0.235],
            [0.12, 0.295, 0.235],
          ],
          (w, h) => oct(w, h, 0.5),
        );
      }
    });
    rcsNoz(add(c, [0, 0.24, 0]), UP, 'up');
    rcsNoz(add(c, [0, -0.24, 0]), [0, -1, 0], 'down');
    rcsNoz(add(c, [0, 0, s * 0.23]), [0, 0, s], s > 0 ? 'starboard' : 'port');
    rcsNoz(add(c, [axialDir[0] > 0 ? 0.28 : -0.28, 0, 0]), norm(axialDir), axialDir[0] > 0 ? 'forward' : 'aft');
    b.zone('soot', c, 0.9, 0.7);
    b.colSphere(c, 0.35);
  };
  const half = P.rcsSpan / 2;
  for (const s of [1, -1]) {
    //
    const zr = s * (tz + T * 0.75),
      cA = [xa - 0.12, 0.15, s * half];
    const eA = add(cA, [0, 0, -s * 0.2]);
    grey('aft-outrigger', { tint: [1.3, 1.3, 1.3] });
    const sp = along(
      b,
      [
        [xa - 0.12, 0.1, zr, 0.22, 0.3],
        [...eA, 0.12, 0.13],
      ],
      sparSec,
      FW,
    );
    sp.loft();
    if (lod < 2) {
      alloy('outrigger-web');
      K.strut([xa - 0.1, T * 0.75, zr - s * 0.3], eA, 0.05);
      K.strut([xa - 0.1, -T * 0.75, zr - s * 0.3], eA, 0.05);
      K.strut(
        [mix(xa, c0, 0.35), mix(T * 0.82 * 0.9, T * 0.82, 0.35), s * mix(tz + T * 0.78, 1.65 * B, 0.35)],
        eA,
        0.04,
      );
    }
    b.colCapsule([xa - 0.12, 0.1, zr], cA, 0.25);
    pod(cA, s, [-1, 0, s * 0.85]); //
    //
    const cF = s > 0 ? [X(0.6), -0.55, half - 0.3] : [X(-0.3), -1.0, -(half - 0.3)];
    const eF = add(cF, [0, 0, -s * 0.15]),
      rF = [cF[0] - 0.3, -0.6, s * 1.3 * B];
    grey('forward-outrigger', { tint: [1.3, 1.3, 1.3] });
    along(
      b,
      [
        [...rF, 0.22, 0.25],
        [...eF, 0.12, 0.12],
      ],
      sparSec,
    ).loft();
    if (lod < 2) {
      alloy('outrigger-web');
      K.strut([c0 + 0.3, -0.9, s * 1.0 * B], eF, 0.05);
      K.strut([Math.min(X(1.1), cF[0] + 1.2), -0.85, s * 1.0 * B], eF, 0.05);
    }
    b.colCapsule(rF, cF, 0.22);
    pod(cF, s, [1, -0.15, s * 0.9]);
  }
  //
  //
  //
  const towY = 0.3,
    cant = (34 * PI) / 180,
    towNames = [];
  for (const s of [1, -1]) {
    const d = [-Math.cos(cant), 0, s * Math.sin(cant)],
      er = 0.68,
      bl = 1.55;
    const throat = [xa - 1.75, towY, s * (tz + 1.55)];
    const head = madd(throat, d, -0.76);
    //
    const root = [xa - 0.1, 0.15, s * (tz + T * 0.6)];
    white2('tow-yoke', { keep: true });
    const yk = along(
      b,
      lod > 1
        ? [
            [...root, 0.45, 0.45],
            [...head, 0.4, 0.36],
          ]
        : [
            [...add(root, [0.1, 0, -s * 0.35]), 0.42, 0.45],
            [...mix(root, head, 0.5), 0.3, 0.3],
            [...head, 0.3, 0.3],
          ],
      (w, h) => oct(w, h, 0.4),
      [0, 1, 0],
    );
    yk.loft();
    if (lod < 2) {
      alloy('tow-yoke-brace');
      const rh = madd(throat, d, -0.95);
      K.strut([xa - 0.2, -0.45, s * (ze + 0.62)], add(rh, [0, -0.3, 0]), 0.1);
      K.strut([xa - 0.2, 0.55, s * (ze + 0.62)], add(rh, [0, 0.3, 0]), 0.1);
    }
    b.colCapsule(root, head, 0.4);
    K.ax(head, d, UP, () => {
      //
      grey('tow-engine-pod', { keep: true, age: 0.55, tint: [1.25, 1.25, 1.25] });
      const n = N(28, 24, 32);
      if (lod > 1)
        b.lathe(
          [
            [0, -0.55],
            [0.42, -0.4],
            [0.45, 0.45],
            [0, 0.5],
          ],
          { n },
        );
      else {
        b.lathe(
          [
            [0, -0.62],
            [0.22, -0.58],
            [0.38, -0.38],
            [0.46, -0.05],
            [0.46, 0.38],
            [0.4, 0.46],
            [0, 0.46],
          ],
          { n },
        );
        ochre('tow-pod-band');
        K.band(0.455, 0.475, 0, 0.22, n);
        alloy('tow-pod-flange');
        K.band(0.39, 0.5, 0.34, 0.42, n);
        K.bolts(0.47, 0.42, 12, 0.018);
        b.radial(N(6, 4, 0), () => K.strut([0.38, 0.45, 0], [0.2, 0.82, 0.1], 0.035, false));
      }
      mat('steel', 'tow-chamber', { age: 0.6, tint: [1.3, 1.3, 1.3], keep: true });
      if (lod < 2)
        b.lathe(
          [
            [0, 0.4],
            [0.27, 0.44],
            [0.3, 0.55],
            [0.28, 0.66],
            [0.2, 0.8],
            [0, 0.8],
          ],
          { n: 24 },
        );
      else
        b.lathe(
          [
            [0.3, 0.45],
            [0.25, 0.8],
          ],
          { n: 24 },
        );
      b.at([0, 0.76, 0], () => {
        mat('furnace-alloy', 'tow-bell', { age: 0.65, keep: true });
        const out = bell(b, er, bl, { n: N(36, 30, 44), th: 0.03, k: N(8, 4, 2), t0: 0.28 });
        if (lod < 2) {
          alloy('tow-bell-stiffener', { age: 0.65 });
          for (const f of lod ? [0.35, 0.65, 0.95] : [0.3, 0.52, 0.74, 0.95]) {
            const i = Math.min(out.length - 2, Math.floor(f * (out.length - 1))),
              u = f * (out.length - 1) - i,
              [r, y] = mix(out[i], out[i + 1], u);
            K.band(r - 0.02, r + 0.05, y - 0.035, y + 0.035, 32);
          }
        }
        const nm = 'thruster-tow-' + (towNames.length + 1);
        towNames.push(nm);
        b.socket(nm, 'thruster', [0, bl, 0], [0, 1, 0], [1, 0, 0], er);
        b.zone('heat', [0, bl * 0.5, 0], 1.6, 1);
        b.colCapsule([0, 0.2, 0], [0, bl - 0.55, 0], 0.55);
      });
      b.zone('soot', [0, 0.4, 0], 1.3, 0.7);
    });
  }
  //
  {
    const low = -1.45;
    K.frame([X(-0.4), low, 0], FW, [0, -1, 0], () => {
      const Lh = -0.55;
      grey('carry-plinth');
      K.prism(
        [
          [Lh, 0.85, 0.7],
          [Lh + 0.2, 0.8, 0.65],
          [0, 0.45, 0.45],
        ],
        (w, h) => oct(w, h, 0.6),
      );
      if (lod < 2) {
        alloy('plinth-gusset');
        b.radial(4, () =>
          K.plate(
            [
              [0.4, Lh + 0.1],
              [0.95, Lh + 0.1],
              [0.42, -0.08],
            ],
            0.05,
            0,
          ),
        );
      }
      head(K, gr, 1, true);
      b.colCapsule([0, Lh, 0], [0, 0.2, 0], 0.5);
    });
  }
  //
  const G = 1.3,
    base = [X(-0.1), 1.95, 1.05 * B];
  b.at(base, () => {
    //
    grey('shoulder-tower', { tint: [1.2, 1.2, 1.2] });
    b.lathe(
      [
        [0, -1.9],
        [1.05, -1.9],
        [1.05, -1.5],
        [0.92, -1.2],
        [0.72, -0.5],
        [0.72, -0.4],
        [0, -0.4],
      ],
      { n: N(48, 48, 40) },
    );
    alloy('tower-flange');
    K.drum(1.15, -1.55, -1.42, 0.03, 48);
    K.drum(0.82, -0.5, -0.38, 0.03, 48);
    K.bolts(0.76, -0.38, 28, 0.022);
    if (lod < 2) {
      alloy('tower-gusset');
      b.radial(
        8,
        () =>
          K.plate(
            [
              [0.7, -0.55],
              [0.8, -0.6],
              [1.1, -1.43],
              [0.85, -1.43],
            ],
            0.07,
            0,
          ),
        PI / 8,
      );
    }
    b.zone('handling', [0, 0, 0], 1.2, 0.5);
    b.colCapsule([0, -1.2, 0], [0, 0, 0], 0.8);
  });
  {
    const top = (dx, dz) => [base[0] + dx, base[1] - 0.62, base[2] + dz];
    const legs = [
      [top(0.75, -0.1), frameNode], //
      [top(-0.75, -0.25), [c0 + 0.15, 1.05, 0.2]], //
      [top(-0.1, -0.75), [X(0), 1.15, -0.9 * B]], //
      [top(0.1, 0.75), [X(-0.05), -0.75, 1.75 * B]], //
    ];
    for (const [a, c] of legs) {
      white2('tower-strut');
      const m = along(
        b,
        lod > 1
          ? [
              [...a, 0.15, 0.17],
              [...c, 0.17, 0.19],
            ]
          : [
              [...a, 0.15, 0.17],
              [...mix(a, c, 0.5), 0.13, 0.15],
              [...c, 0.18, 0.2],
            ],
        sparSec,
      );
      m.loft();
      if (lod < 2) {
        alloy('strut-clevis');
        m.loft(0.035, 0, 0.18, { ch: 0.02, n: 0 });
        m.loft(0.035, 0.82, 1, { ch: 0.02, n: 0 });
        bare('clevis-pin');
        const sd = norm(cross(sub(c, a), UP));
        const q = mix(a, c, 0.1);
        b.rod(madd(q, sd, -0.24), madd(q, sd, 0.24), 0.08, 0.08, { n: 16 });
      }
    }
  }
  const arm = buildArm(K, {
    base,
    L1: P.armReach * 0.5,
    L2: P.armReach * 0.5,
    target: [xb + 2.5, 2.8, 0.3],
    gr,
    girth: G,
    aim: FW,
  });
  //
  if (lod < 2) {
    b.at([c0 + 0.45, 1.18, 0.15], () => {
      alloy('sensor-plinth');
      K.prism([
        [-0.1, 0.22, 0.3],
        [0.12, 0.2, 0.26],
      ]);
      K.ax([0, 0.12, -0.1], [-0.3, 1, -0.5], FW, () => {
        dark('star-tracker');
        b.lathe(
          [
            [0, 0],
            [0.09, 0],
            [0.09, 0.2],
            [0.13, 0.34],
            [0.11, 0.34],
            [0.06, 0.18],
            [0, 0.18],
          ],
          { n: 16 },
        );
      });
    });
  }
  //
  b.colBox([mix(c0, X(1.2), 0.5), 0.05, 0.1], [X(1.2) - c0, 2.1, 3.3 * B]);
  b.body('root', { mass: 7916 }); //
  b.view('crew-module', add(cab, [4.5, -1.2, -8]), add(cab, [1.4, -0.6, 0.3]), 34);
  b.view('thrust-structure', [xa - 6, 2.4, 4.8], [xa + 0.6, 0, 0.4], 35);
  b.view('shoulder', add(base, [5.2, 2.8, 6.4]), add(base, [0.3, 0.3, 0]), 35);
  b.view('bow-restraint', [xb + 7.5, bowY - 1.5, 7], [xb + 0.6, bowY + 0.3, 0], 35);
  b.meta = { thrusters };
  thrusters.tow = towNames;
  b.meta.towEngines = { cantDeg: 34, thrustLine: { point: [+(xa - 1.75).toFixed(3), towY, 0], dir: [1, 0, 0] } };
  const poses = Object.fromEntries(Object.entries(POSES).map(([k, v]) => [k, { ...v }]));
  b.meta.poses = poses;
  //
  const bp = b.sockets.find((s) => s.name === 'bumper').position,
    gp = b.sockets.find((s) => s.name === 'grip');
  const centre = [+(bp[0] + 7.6).toFixed(3), bp[1], bp[2]];
  const M = poseModel({ joints: b.joints }, poses.push)['wrist-roll'];
  const brace = applyPoint(M, gp.position).map((v) => +v.toFixed(3));
  b.socket('brace', 'hold', brace, FW, UP, gr);
  b.meta.load = {
    size: [14, 8, 12],
    mass: 16000,
    centre,
    padStandoff: 0.6,
    bearings: stabBearings,
    brace: {
      position: brace,
      cassetteFrame: [+(brace[0] - centre[0]).toFixed(3), +(brace[1] - centre[1]).toFixed(3), brace[2]],
      note: 'where grip sits in meta.poses.push; latch tips stop 3 cm short of the trailing face',
    },
    towDistance: 22,
  };
  b.meta.note =
    'latch-1 opens all four latches (positive = open). spread: 0 deployed, negative folds all four bow stabilisers aft. Presets in meta.poses. Tow with meta.thrusters.tow. bumper: slider in metres, positive compresses (max 0.14). forward thrusters are canted outboard to clear a load held ahead.';
  return b.build({
    demo: (t) => {
      const w = t * 0.25,
        S = Math.sin;
      return {
        'shoulder-yaw': 0.12 * S(w),
        'shoulder-pitch': 0.06 * S(w * 0.8 + 0.3) - 0.02,
        elbow: -0.08 * S(w * 0.8 + 0.3) + 0.02,
        'forearm-roll': 0.1 * S(w * 0.6 + 1) - 0.08,
        'wrist-pitch': 0.1 * S(w * 1.1 + 2) - 0.09,
        'wrist-yaw': 0.12 * Math.sin(w * 0.7 + 1) - 0.1,
        'wrist-roll': 0.3 * S(w * 0.5),
        'latch-1': 0.25 + 0.25 * S(w * 1.3 - PI / 2),
      };
    },
  });
}
