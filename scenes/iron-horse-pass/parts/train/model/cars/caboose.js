//
import { MAT } from '../mats.js';
import { xfT, xfRX, xfRY, xfRZ, xfMul, lerp } from '../geo.js';
import { CB } from '../carKit.js';
import {
  M,
  bx,
  wbox,
  rod,
  nut,
  siding,
  windowUnit,
  sideDecal,
  endDecal,
  rng,
  shade,
  PI,
  grab,
  ladderW,
  stirrup,
  bothSides,
  endFrame,
  frameRing,
  glass,
  reveal,
  stripX,
  capX,
  extrudeX,
  ring,
} from './kit.js';
import { makeSpec, woodUnderframe, airBrake, trainLine, endGear, brakeStaff, LINK } from './underframe.js';
import { runningGear } from './trucks.js';
import { freightRoof, freightRoofSection, gable, roofWalk } from './freight.js';
import { platform, endDoor } from './passenger.js';

const RED = [0.55, 0.11, 0.07];
const CREAM = [0.66, 0.6, 0.5];

function markerLamp(g, x, y, z, dir) {
  M.paint(g, [0.08, 0.08, 0.08], 0);
  g.push(xfT(x, y, z));
  bx(g, -0.09, -0.14, -0.09, 0.09, 0.12, 0.09, 0.015);
  g.cyl(0.05, 0.12, 0.2, 8, { b: 0.005 });
  g.lathe(
    [
      [0.07, 0.2],
      [0.0, 0.26],
    ],
    8,
  );
  //
  for (const [ax, az, sub] of [
    [dir, 0, 1],
    [0, 1, 2],
    [0, -1, 2],
  ]) {
    g.m(MAT.LAMP, sub);
    const c = [ax * 0.095, 0, az * 0.095];
    const n = [ax, 0, az];
    const t = [-az, 0, ax];
    const r = 0.055;
    const ci = g.v(c, n, 0, 0);
    const b = g.nv;
    for (let k = 0; k <= 10; k++) {
      const a = (k / 10) * PI * 2;
      const u = Math.cos(a) * r,
        v = Math.sin(a) * r;
      g.v([c[0] + t[0] * u, c[1] + v, c[2] + t[2] * u], n, (u / r) * 0.5, (v / r) * 0.5);
    }
    for (let k = 0; k < 10; k++) g.tri(ci, b + k, b + k + 1);
  }
  g.pop();
}

export function buildCaboose(g, lod, decals, V = {}) {
  const S = V.spec || spec;
  const L = S.length;
  const platLen = 0.8,
    endOff = 0.34;
  const x0 = -(endOff + platLen),
    x1 = -(L - endOff - platLen);
  const cxm = (x0 + x1) / 2,
    bodyL = x0 - x1;
  const hw = 1.42,
    fy = 1.27,
    eave = 3.45;
  const color = V.color || RED;
  const trim = V.trim || [0.2, 0.08, 0.06];
  const R = rng(V.seed || 44);
  g.setBone(CB.body);
  const tF = -S.truckF,
    tR = -S.truckR;
  woodUnderframe(g, x0, x1, {
    hw: hw - 0.02,
    top: fy - 0.04,
    depth: 0.24,
    truck: [tF, tR],
    kind: 'archbar',
    wheelR: S.wheelR,
    sills: [0.17, 0.6, 1.0, hw - 0.07],
    needles: [cxm + 1.0, cxm - 1.0],
    queen: 0.26,
    truss: [0.6, 1.15],
    seed: 44,
    color: [0.16, 0.12, 0.1],
  });
  airBrake(g, cxm - 0.2, fy - 0.28, { z: 0.38, span: 1.8, hw });
  trainLine(g, x0 + platLen, x1 - platLen, fy - 0.33, -0.32);
  //
  M.wood(g, shade(color, 0.7), 2);
  if (g.lod < 2) bx(g, cxm - 0.7, fy - 0.62, 0.75, cxm + 0.7, fy - 0.3, 1.3, 0.01);
  //
  const wins = [-bodyL * 0.27, bodyL * 0.27];
  const ww = 0.62,
    wh = 0.72,
    sill = fy + 0.95;
  bothSides(g, cxm, hw, (side) => {
    const holes = wins.map((u) => [u - ww / 2, sill, u + ww / 2, sill + wh]);
    siding(g, -bodyL / 2, fy - 0.05, bodyL / 2, eave, holes, {
      dir: 'v',
      bw: 0.083,
      color,
      rnd: R,
      replace: 0.03,
      seed: side + 61,
    });
    for (const u of wins)
      windowUnit(g, u - ww / 2, sill, u + ww / 2, sill + wh, {
        kind: 3,
        seed: Math.floor(u * 7) + side * 5 + 20,
        trim,
        sash: V.sash || CREAM,
        transom: 0,
        casingW: 0.05,
      });
    M.wood(g, trim, 2);
    wbox(g, -bodyL / 2, eave - 0.1, bodyL / 2, eave, 0, 0.02, 0.006, { grain: 0 });
    wbox(g, -bodyL / 2, fy - 0.08, bodyL / 2, fy + 0.04, 0, 0.02, 0.006, { grain: 0 });
    for (const s of [-1, 1]) {
      const a = s > 0 ? bodyL / 2 - 0.11 : -bodyL / 2;
      wbox(g, a, fy - 0.05, a + 0.11, eave, 0, 0.02, 0.005, { grain: 1 });
    }
    //
    M.iron(g, 0);
    if (g.lod < 2)
      g.pipe(
        [
          [-bodyL / 2 + 0.15, fy + 0.55, 0],
          [-bodyL / 2 + 0.15, fy + 0.55, 0.07],
          [bodyL / 2 - 0.75, fy + 0.55, 0.07],
          [bodyL / 2 - 0.75, fy + 0.55, 0],
        ],
        0.014,
        0.03,
        5,
      );
    if (g.lod === 0)
      for (let u = -bodyL / 2 + 1.2; u < bodyL / 2 - 1.2; u += 1.4)
        rod(g, [u, fy + 0.55, 0], [u, fy + 0.55, 0.07], 0.012, 4);
  });
  //
  const sec = freightRoofSection(hw, eave, 0.28, 0.08, 6, 0.6);
  for (const [x, dir] of [
    [x0, 1],
    [x1, -1],
  ]) {
    g.push(endFrame(dir, x));
    const holes = [
      [-0.36, fy, 0.36, fy + 1.95],
      [-1.0, sill, -0.62, sill + wh],
      [0.62, sill, 0.98, sill + wh],
    ];
    siding(g, -hw, fy - 0.05, hw, eave, holes, { dir: 'v', bw: 0.083, color, rnd: R, replace: 0.02, seed: dir + 71 });
    gable(g, hw, eave, sec, color, 0);
    endDoor(g, 0, fy, 0.72, 1.95, { color: shade(color, 0.85), trim, kind: 3, seed: dir + 30 });
    for (const s of [-1, 1])
      windowUnit(g, s > 0 ? 0.62 : -1.0, sill, s > 0 ? 0.98 : -0.62, sill + wh, {
        kind: 3,
        seed: 40 + s + dir,
        trim,
        sash: V.sash || CREAM,
        casingW: 0.04,
      });
    g.pop();
  }
  //
  const rf = freightRoof(g, x0 + platLen + 0.08, x1 - platLen - 0.08, {
    hw,
    eave,
    rise: 0.28,
    arch: 0.6,
    kind: 'metal',
    color: [0.75, 0.72, 0.7],
    fascia: trim,
    ov: 0.08,
  });
  const cupL = 2.1,
    cupW = 1.05,
    cupY0 = eave + 0.05,
    cupY1 = eave + 1.05;
  const cx0 = cxm + cupL / 2 + 0.3,
    cx1 = cxm - cupL / 2 + 0.3;
  {
    //
    const cwins = [
      [-0.75, -0.15],
      [0.15, 0.75],
    ];
    for (const s of [1, -1]) {
      g.push(s > 0 ? xfT((cx0 + cx1) / 2, 0, cupW) : xfMul(xfT((cx0 + cx1) / 2, 0, -cupW), xfRY(PI)));
      const holes = cwins.map(([a, b]) => [a, cupY0 + 0.42, b, cupY1 - 0.1]);
      siding(g, -cupL / 2, cupY0 - 0.1, cupL / 2, cupY1, holes, {
        dir: 'v',
        bw: 0.083,
        color,
        rnd: R,
        replace: 0,
        seed: s + 81,
      });
      for (const h of holes)
        windowUnit(g, h[0], h[1], h[2], h[3], {
          kind: 3,
          seed: 50 + s + h[0] * 3,
          trim,
          sash: V.sash || CREAM,
          casingW: 0.04,
          cap: false,
        });
      M.wood(g, trim, 2);
      for (const e of [-1, 1])
        wbox(
          g,
          e > 0 ? cupL / 2 - 0.08 : -cupL / 2,
          cupY0 - 0.1,
          e > 0 ? cupL / 2 : -cupL / 2 + 0.08,
          cupY1,
          0,
          0.015,
          0.004,
        );
      g.pop();
    }
    for (const [x, dir] of [
      [cx0, 1],
      [cx1, -1],
    ]) {
      g.push(endFrame(dir, x));
      const holes = [
        [-0.85, cupY0 + 0.42, -0.1, cupY1 - 0.1],
        [0.1, cupY0 + 0.42, 0.85, cupY1 - 0.1],
      ];
      siding(g, -cupW, cupY0 - 0.1, cupW, cupY1, holes, {
        dir: 'v',
        bw: 0.083,
        color,
        rnd: R,
        replace: 0,
        seed: dir + 91,
      });
      for (const h of holes)
        windowUnit(g, h[0], h[1], h[2], h[3], {
          kind: 3,
          seed: 60 + dir + h[0] * 3,
          trim,
          sash: V.sash || CREAM,
          casingW: 0.04,
          cap: false,
        });
      g.pop();
    }
    //
    freightRoof(g, cx0 + 0.1, cx1 - 0.1, {
      hw: cupW,
      eave: cupY1,
      rise: 0.14,
      arch: 0.7,
      kind: 'metal',
      color: [0.75, 0.72, 0.7],
      fascia: trim,
      ov: 0.08,
    });
    //
    const csec = freightRoofSection(cupW, cupY1, 0.14, 0.08, 6, 0.7);
    for (const [x, dir] of [
      [cx0, 1],
      [cx1, -1],
    ]) {
      g.push(endFrame(dir, x));
      gable(g, cupW, cupY1, csec, color, 0);
      g.pop();
    }
  }
  //
  roofWalk(g, x0 - 0.05, cx0 + 0.05, rf.ridge + 0.03, { seed: 3, pitch: 0.7 });
  roofWalk(g, cx1 - 0.05, x1 + 0.05, rf.ridge + 0.03, { seed: 4, pitch: 0.7 });
  //
  M.iron(g, 0, [0.6, 0.6, 0.6]);
  const roofY = (z) => {
    const t = 1 - Math.abs(z) / (hw + 0.08);
    return eave + 0.28 * (0.4 * t + 0.6 * Math.sin((t * PI) / 2));
  };
  g.push(xfT(cx1 - 0.9, roofY(0.6) - 0.08, 0.6));
  g.lathe(
    [
      [0.17, 0.0],
      [0.17, 0.12],
      [0.08, 0.2],
      [0.075, 0.85],
      [0.16, 0.92],
      [0.16, 0.96],
      [0.0, 1.06],
    ],
    14,
  );
  if (g.lod === 0) {
    g.lathe(
      [
        [0.075, 0.6],
        [0.09, 0.6],
        [0.09, 0.64],
        [0.075, 0.64],
      ],
      12,
    );
  }
  g.pop();
  //
  for (const [x, dir] of [
    [x0, 1],
    [x1, -1],
  ]) {
    platform(g, x, dir, platLen, {
      hw,
      floor: fy,
      roofY: eave + 0.02,
      seed: dir + 14,
      railCol: [0.08, 0.08, 0.08],
      sillCol: [0.14, 0.12, 0.1],
      steps: 3,
      posts: true,
    });
    brakeStaff(g, x + dir * (platLen - 0.2), fy - 0.3, fy + 1.05, dir * 0.55, { ratchetY: fy + 0.05 });
  }
  //
  bothSides(g, cxm, hw, (side) => {
    M.iron(g, 0, [0.9, 0.88, 0.85]);
    const lu = bodyL / 2 - 0.4;
    ladderW(g, lu, fy + 0.1, eave + 0.05, 0.42, 0.4, { d: 0.09 });
    //
    if (g.lod < 2)
      for (const s of [-1, 1]) {
        const u = lu + s * 0.21;
        g.pipe(
          [
            [u, eave - 0.05, 0.085],
            [u, eave + 0.2, 0.12],
            [u, eave + 0.3, 0.0],
            [u, roofY(hw - 0.25) + 0.12, -0.25],
            [u, roofY(hw - 0.3) - 0.01, -0.3],
          ],
          0.014,
          0.08,
          5,
        );
      }
  });
  //
  for (const s of [-1, 1]) {
    M.iron(g, 0);
    rod(g, [x1 - 0.05, eave - 0.4, s * (hw + 0.02)], [x1 - 0.12, eave - 0.4, s * (hw + 0.12)], 0.012, 4);
    markerLamp(g, x1 - 0.15, eave - 0.3, s * (hw + 0.15), -1);
  }
  endGear(g, S, x0 + platLen, x1 - platLen, { hw, leverY: fy - 0.15 });
  for (const s of [1, -1]) {
    sideDecal(decals, s, cxm, fy + 1.55, 2.0, 0.28, hw, 'cabooseRoad', CREAM);
    sideDecal(decals, s, cxm, fy + 1.05, 0.6, 0.28, hw, 'cabooseNum', CREAM);
  }
  runningGear(g, S, 'archbar', { wheel: {} });
}

const spec = makeSpec({ length: 12, truckCentres: 7.4, truckWB: 1.68, wheelR: 0.42 });

export const def = {
  kind: 'caboose',
  spec,
  linkF: LINK,
  params: [0.37, 0.55, 0.55, 0.25, 0, 1, 0.4, 0],
  build(g, lod, decals) {
    buildCaboose(g, lod, decals, { spec });
  },
};
