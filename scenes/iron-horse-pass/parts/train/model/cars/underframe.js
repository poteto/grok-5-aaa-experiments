//
import { MAT } from '../mats.js';
import { xfT, xfRX, xfRY, xfRZ, xfMul, lerp } from '../geo.js';
import { coupler, airHose, latheX, latheZ } from '../parts.js';
import { CB, carSpec } from '../carKit.js';
import {
  M,
  bx,
  rod,
  nut,
  rivet,
  rivetRow,
  extrudeX,
  extrudeY,
  q,
  qh,
  PI,
  TAU,
  shade,
  rng,
  brakeWheel,
  chain,
  endFrame,
  wbox,
  grab,
} from './kit.js';
import { truckTop } from './trucks.js';

export const COUPLER_LEN = 0.4;
/*                                                                 */
export const LINK = 0.8;

/*                                                                */
export function makeSpec(o) {
  const L = o.length;
  const tc = o.truckCentres;
  return carSpec({
    length: L,
    truckF: (L - tc) / 2,
    truckR: (L + tc) / 2,
    truckWB: o.truckWB ?? 1.68,
    wheelR: o.wheelR ?? 0.419,
    pinF: COUPLER_LEN,
    pinR: L - COUPLER_LEN,
  });
}

/* 
                                                                              
                                                                                                                    
 */
export function woodUnderframe(g, x0, x1, o) {
  const hw = o.hw,
    top = o.top,
    d = o.depth ?? 0.24;
  const bot = top - d;
  const col = o.color || [0.16, 0.13, 0.11];
  const R = rng(o.seed || 5);
  const wood = (k = 1) => M.wood(g, shade(col, k), 2, Math.floor(R() * 200));
  //
  const es = o.endSill ?? 0.2;
  for (const [x, dir] of [
    [x0, 1],
    [x1, -1],
  ]) {
    wood(0.95);
    const xa = dir > 0 ? x - es : x,
      xb = dir > 0 ? x : x + es;
    bx(g, xa, bot - 0.03, -hw - 0.01, xb, top, hw + 0.01, 0.012, { grain: 2 });
    if (g.lod === 0) {
      //
      M.iron(g, 1);
      const xf = dir > 0 ? x : x - 0.008;
      bx(g, xf, bot - 0.02, -0.3, xf + 0.008, top - 0.02, 0.3, 0.002);
    }
  }
  //
  const sills = o.sills || [0.17, 0.62, hw - 0.07];
  for (const z of sills)
    for (const s of [-1, 1]) {
      const w = z > hw - 0.1 ? 0.13 : 0.12;
      wood(0.9 + R() * 0.2);
      if (g.lod === 2 && z < hw - 0.1 && z > 0.3) continue;
      bx(g, x1 + es, bot, s * z - w / 2, x0 - es, top, s * z + w / 2, 0.01, { grain: 0, sub: g.lod === 0 ? 1.5 : 0 });
    }
  //
  if (o.floor !== false) {
    M.wood(g, shade(col, 0.8), 2);
    bx(g, x1 + 0.02, top - 0.005, -hw + 0.02, x0 - 0.02, top + 0.04, hw - 0.02, 0, { skip: '+y' });
  }
  //
  const tt = truckTop(o.kind || 'archbar', o.wheelR ?? 0.419);
  for (const x of o.truck) bodyBolster(g, x, bot, tt, hw, o);
  //
  const needles = o.needles || [];
  for (const x of needles) {
    wood(0.9);
    bx(g, x - 0.06, bot - 0.13, -hw + 0.02, x + 0.06, bot, hw - 0.02, 0.01, { grain: 2 });
    if (g.lod === 0) {
      M.iron(g, 1);
      for (const s of [-1, 1])
        bx(g, x - 0.065, bot - 0.135, s * (hw - 0.02) - 0.01, x + 0.065, bot + 0.0, s * (hw - 0.02) + 0.01, 0.003);
    }
  }
  if (o.truss && needles.length >= 2) trussRods(g, x0, x1, o, bot);
  return { bot, top };
}

export function bodyBolster(g, x, bot, tt, hw, o = {}) {
  //
  const yb = tt;
  const sec = [
    [-hw + 0.05, bot - 0.06],
    [-0.35, yb + 0.02],
    [0.35, yb + 0.02],
    [hw - 0.05, bot - 0.06],
    [hw - 0.05, bot],
    [-hw + 0.05, bot],
  ];
  if (o.steelBolster) M.paint(g, [0.12, 0.11, 0.1], 1);
  else M.wood(g, [0.15, 0.12, 0.1], 2);
  if (bot - yb < 0.08) {
    bx(g, x - 0.15, Math.min(yb, bot - 0.05), -hw + 0.05, x + 0.15, bot, hw - 0.05, 0.01);
  } else extrudeX(g, sec, x - 0.15, x + 0.15, 0.01);
  M.iron(g, 0);
  if (g.lod < 2) {
    g.push(xfT(x, 0, 0));
    g.cyl(0.17, yb - 0.005, yb + 0.03, 12, { b: 0 });
    g.pop();
    for (const s of [-1, 1])
      bx(g, x - 0.08, yb + 0.0, s * 0.62 - 0.06, x + 0.08, yb + 0.06 + (bot - yb) * 0.3, s * 0.62 + 0.06, 0.005);
  }
  if (g.lod === 0) {
    M.iron(g, 1);
    //
    for (const sx of [-1, 1])
      for (const z of [-0.9, -0.45, 0.45, 0.9]) nut(g, [x + sx * 0.15, bot - 0.05, z], [sx, 0, 0], 0.018);
  }
}

function trussRods(g, x0, x1, o, bot) {
  const needles = o.needles;
  const nA = Math.max(...needles),
    nB = Math.min(...needles);
  const qy = bot - 0.13 - (o.queen ?? 0.32);
  const [tA, tB] = o.truck; //
  for (const z of o.truss)
    for (const s of [-1, 1]) {
      const zz = s * z;
      M.iron(g, 1, [0.85, 0.8, 0.75]);
      //
      for (const x of [nA, nB]) {
        if (g.lod === 2) {
          bx(g, x - 0.03, qy, zz - 0.03, x + 0.03, bot - 0.13, zz + 0.03, 0);
          continue;
        }
        bx(g, x - 0.035, qy + 0.02, zz - 0.025, x + 0.035, bot - 0.13, zz + 0.025, 0.006);
        bx(g, x - 0.06, qy - 0.03, zz - 0.04, x + 0.06, qy + 0.03, zz + 0.04, 0.01); //
        if (g.lod === 0) bx(g, x - 0.07, bot - 0.15, zz - 0.05, x + 0.07, bot - 0.13, zz + 0.05, 0.004);
      }
      //
      const ey = bot + 0.08;
      const by = bot - 0.02;
      const pts = [
        [x0 + 0.02, ey, zz],
        [tA, by, zz],
        [nA, qy, zz],
        [nB, qy, zz],
        [tB, by, zz],
        [x1 - 0.02, ey, zz],
      ];
      const r = o.rodR ?? 0.016;
      if (g.lod === 2) {
        g.tube(pts.slice(1, 5), r * 1.3, 3, { caps: false });
        continue;
      }
      g.tube(pts, r, g.lod ? 4 : 6, { caps: false });
      if (g.lod === 0) {
        //
        const xm = (nA + nB) / 2 + (s > 0 ? 0.3 : -0.3);
        g.push(xfT(xm, qy, zz));
        latheX(
          g,
          [
            [0.02, -0.2],
            [0.035, -0.17],
            [0.035, 0.17],
            [0.02, 0.2],
          ],
          6,
        );
        g.pop();
        bx(g, xm - 0.12, qy - 0.012, zz - 0.04, xm + 0.12, qy + 0.012, zz + 0.04, 0.003);
        //
        for (const [x, dir] of [
          [x0, 1],
          [x1, -1],
        ]) {
          bx(g, dir > 0 ? x : x - 0.012, ey - 0.06, zz - 0.06, dir > 0 ? x + 0.012 : x, ey + 0.06, zz + 0.06, 0.003);
          nut(g, [x + dir * 0.012, ey, zz], [dir, 0, 0], 0.03, false);
        }
      }
    }
}

/*                                                                   */
export function steelUnderframe(g, x0, x1, o) {
  const hw = o.hw,
    top = o.top,
    bot = top - (o.depth ?? 0.3);
  const col = o.color || [0.12, 0.11, 0.1];
  M.paint(g, col, 1);
  //
  const [tA, tB] = o.truck;
  const fb = o.fishbelly ?? 0.15;
  for (const s of [-1, 1]) {
    const z = s * 0.17;
    const prof = [
      [x1, top],
      [x0, top],
      [x0, bot + 0.05],
      [tA + 0.3, bot + 0.05],
      [tA - 0.6, bot - fb],
      [tB + 0.6, bot - fb],
      [tB - 0.3, bot + 0.05],
      [x1, bot + 0.05],
    ];
    g.extrude(prof, z - 0.012, z + 0.012, 0.004);
    if (g.lod < 2) {
      //
      g.extrude(
        prof
          .map((p, i) => (i < 2 ? [p[0], p[1]] : [p[0], p[1] + 0.0]))
          .slice(0, 2)
          .concat([
            [x0, top - 0.02],
            [x1, top - 0.02],
          ]),
        z - 0.05,
        z + 0.05,
        0,
      );
      const lower = prof.slice(2).concat(
        prof
          .slice(2)
          .reverse()
          .map((p) => [p[0], p[1] + 0.02]),
      );
      g.extrude(lower, z - 0.05, z + 0.05, 0);
    }
  }
  if (g.lod < 2) bx(g, x1, top - 0.02, -0.25, x0, top, 0.25, 0.003); //
  //
  for (const s of [-1, 1]) {
    bx(g, x1, top - 0.2, s * hw - 0.06, x0, top, s * hw + 0.06, 0.006, { sub: g.lod === 0 ? 1.5 : 0 });
    if (g.lod === 0)
      rivetRow(
        g,
        [x1 + 0.2, top - 0.1, s * (hw + 0.06)],
        [x0 - 0.2, top - 0.1, s * (hw + 0.06)],
        [0, 0, s],
        0.3,
        0.012,
      );
  }
  //
  for (const [x, dir] of [
    [x0, 1],
    [x1, -1],
  ]) {
    const xa = dir > 0 ? x - 0.2 : x,
      xb = dir > 0 ? x : x + 0.2;
    bx(g, xa, bot, -hw - 0.06, xb, top, hw + 0.06, 0.01);
    if (g.lod === 0)
      for (let z = -hw + 0.1; z < hw; z += 0.25) rivet(g, [x + dir * 0.0, top - 0.08, z], [dir, 0, 0], 0.013);
  }
  const tt = truckTop(o.kind || 'archbar', o.wheelR ?? 0.419);
  for (const x of o.truck) bodyBolster(g, x, top - 0.2, tt, hw, { steelBolster: true });
  //
  for (const x of o.needles || []) {
    const sec = [
      [-hw, top - 0.18],
      [-0.2, bot - fb + 0.02],
      [0.2, bot - fb + 0.02],
      [hw, top - 0.18],
      [hw, top],
      [-hw, top],
    ];
    extrudeX(g, sec, x - 0.01, x + 0.01, 0);
    if (g.lod < 2) bx(g, x - 0.06, top - 0.02, -hw, x + 0.06, top, hw, 0);
  }
  return { bot, top };
}

//
/*                                                                                                     */
export function airBrake(g, cx, y, o = {}) {
  const z = o.z ?? 0.42;
  const L = o.span ?? 3;
  M.iron(g, 0, [0.85, 0.8, 0.75]);
  if (g.lod === 2) {
    bx(g, cx - 0.6, y - 0.3, z - 0.15, cx + 0.6, y, z + 0.15, 0);
    return;
  }
  //
  g.push(xfT(cx, y - 0.2, z));
  latheX(
    g,
    [
      [0, -0.75],
      [0.1, -0.73],
      [0.16, -0.66],
      [0.165, -0.6],
      [0.165, -0.05],
      [0.15, 0.0, 1],
      [0.13, 0.02],
      [0.13, 0.4],
      [0.14, 0.42, 1],
      [0.14, 0.46],
      [0.05, 0.48],
      [0.03, 0.5],
    ],
    g.lod ? 8 : 16,
  );
  //
  rod(g, [0.5, 0, 0], [0.85, 0, 0], 0.02, 6);
  if (g.lod === 0) {
    //
    bx(g, -0.95, -0.08, -0.08, -0.75, 0.08, 0.08, 0.015);
    g.push(xfT(-0.85, -0.08, 0));
    g.cyl(0.05, -0.12, 0, 8);
    g.pop();
    //
    for (const x of [-0.5, -0.15])
      latheX(
        g,
        [
          [0.172, x - 0.02],
          [0.172, x + 0.02],
        ],
        16,
      );
  }
  g.pop();
  //
  for (const x of [-0.5, -0.15, 0.3])
    bx(g, cx + x - 0.02, y - 0.06, z - 0.12, cx + x + 0.02, y + 0.02, z + 0.12, 0.003);
  //
  const ly = y - 0.2;
  M.iron(g, 1, [0.85, 0.8, 0.75]);
  g.beam([cx + 0.85, ly, z + 0.25], [cx + 0.85, ly, z - 0.75], 0.06, 0.02, 0.003, { up: [0, 1, 0] });
  g.beam([cx - 1.2, ly, z + 0.15], [cx - 1.2, ly, z - 0.75], 0.06, 0.02, 0.003, { up: [0, 1, 0] });
  rod(g, [cx + 0.85, ly, z - 0.3], [cx - 1.2, ly, z - 0.3], 0.013, 5);
  //
  rod(g, [cx + 0.85, ly, z - 0.7], [cx + L, ly - 0.05, 0.1], 0.013, 5);
  rod(g, [cx - 1.2, ly, z + 0.1], [cx - L, ly - 0.05, 0.1], 0.013, 5);
  if (g.lod === 0) {
    //
    bx(g, cx - 1.25, ly, z - 0.78, cx - 1.15, y, z - 0.72, 0.003);
    //
    rod(g, [cx - 0.85, y - 0.25, z + 0.05], [cx - 0.85, y - 0.25, o.hw ?? 1.3], 0.008, 4);
  }
}

/*                                          */
export function trainLine(g, x0, x1, y, z = 0.32) {
  if (g.lod === 2) return;
  M.iron(g, 1, [0.8, 0.75, 0.7]);
  rod(g, [x1, y, z], [x0, y, z], 0.017, 6);
  if (g.lod === 0)
    for (let x = x1 + 0.5; x < x0; x += 1.8) bx(g, x - 0.02, y - 0.025, z - 0.025, x + 0.02, y + 0.06, z + 0.025, 0);
}

//
/*                                                                                    */
export function endGear(g, spec, x0, x1, o = {}) {
  const cy = spec.couplerY;
  for (const [b, x, dir] of [
    [CB.couplerF, x0, 1],
    [CB.couplerR, x1, -1],
  ]) {
    g.setBone(b);
    coupler(g, COUPLER_LEN);
    //
    M.iron(g, 1, [0.9, 0.85, 0.8]);
    bx(g, -0.45, -0.06, -0.06, 0.02, 0.06, 0.06, 0.008);
    g.setBone(CB.body);
    //
    const pin = dir > 0 ? -spec.pinF : -spec.pinR;
    M.iron(g, 1, [0.8, 0.75, 0.7]);
    const inward = -dir;
    const xa = Math.min(x, x + inward * 0.9),
      xb = Math.max(x, x + inward * 0.9);
    if (!o.noDraft) {
      for (const s of [-1, 1]) bx(g, xa, cy - 0.1, s * 0.17 - 0.03, xb, cy + 0.12, s * 0.17 + 0.03, 0.006);
      bx(g, Math.min(x, x + inward * 0.12), cy - 0.13, -0.22, Math.max(x, x + inward * 0.12), cy - 0.08, 0.22, 0.005); //
      if (g.lod < 2)
        bx(
          g,
          Math.min(pin + inward * 0.1, pin + inward * 0.7),
          cy - 0.09,
          -0.14,
          Math.max(pin + inward * 0.1, pin + inward * 0.7),
          cy + 0.09,
          0.14,
          0.01,
        );
    }
    //
    if (g.lod < 2) {
      const sx0 = dir > 0 ? x : x - 0.05,
        sx1 = dir > 0 ? x + 0.05 : x;
      bx(g, sx0, cy + 0.08, -0.2, sx1, cy + 0.16, 0.2, 0.008);
      for (const s of [-1, 1]) bx(g, sx0, cy - 0.1, s * 0.2 - 0.04, sx1, cy + 0.16, s * 0.2 + 0.04, 0.008);
    }
    //
    const hz = dir > 0 ? -0.33 : 0.33;
    if (g.lod < 2) {
      airHose(g, [x + dir * 0.04, cy + 0.05, hz], dir, 0.5, { dz: -Math.sign(hz) * 0.12 });
      M.iron(g, 1);
      rod(g, [x, cy + 0.07, hz], [x + inward * 0.6, cy + 0.07, hz * 0.95], 0.017, 5);
    }
    //
    if (g.lod < 2 && o.cutLever !== false) {
      const lz = dir > 0 ? 1 : -1;
      const hw = o.hw ?? 1.35;
      const ly = o.leverY ?? cy + 0.25;
      M.iron(g, 0, [0.9, 0.85, 0.8]);
      const xo = x + dir * 0.06;
      g.pipe(
        [
          [xo, cy + 0.2, 0.0],
          [xo, ly, lz * 0.15],
          [xo, ly, lz * (hw - 0.1)],
          [xo + dir * 0.02, ly - 0.05, lz * (hw + 0.02)],
          [xo + dir * 0.02, ly - 0.3, lz * (hw + 0.02)],
        ],
        0.011,
        0.04,
        5,
      );
      if (g.lod === 0)
        for (const zz of [0.4, hw - 0.2])
          bx(g, Math.min(x, xo), ly - 0.03, lz * zz - 0.015, Math.max(x, xo) + 0.0, ly + 0.03, lz * zz + 0.015, 0);
    }
  }
  g.setBone(CB.body);
}

/*                                                                                     */
export function brakeStaff(g, x, y0, y1, z, o = {}) {
  M.iron(g, 0, [0.9, 0.85, 0.8]);
  rod(g, [x, y0, z], [x, y1, z], 0.02, g.lod ? 4 : 6, true);
  if (g.lod < 2) {
    g.push(xfT(x, y1, z));
    brakeWheel(g, o.r ?? 0.2, o.spokes ?? 5);
    g.pop();
  } else {
    g.push(xfT(x, y1, z));
    g.cyl(0.2, -0.01, 0.01, 8, { b: 0 });
    g.pop();
  }
  if (g.lod === 0) {
    //
    const ry = o.ratchetY ?? y0 + 0.4;
    g.push(xfT(x, ry, z));
    g.cyl(0.07, -0.015, 0.015, 10, { b: 0 });
    g.pop();
    bx(g, x - 0.02, ry - 0.01, z + 0.05, x + 0.12, ry + 0.01, z + 0.08, 0);
    //
    g.push(xfT(x, y0, z));
    g.cyl(0.04, 0, 0.15, 8, { b: 0 });
    g.pop();
    for (const y of o.guides || []) bx(g, x - 0.04, y - 0.02, z - 0.04, x + 0.04, y + 0.02, z + 0.04, 0.004);
  }
}
