//
import { MAT } from '../mats.js';
import { lerp } from '../geo.js';
import { CB } from '../carKit.js';
import {
  M,
  bx,
  wbox,
  rod,
  nut,
  siding,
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
  sideFrame,
  rivetRow,
  xfT,
} from './kit.js';
import { makeSpec, woodUnderframe, airBrake, trainLine, endGear, brakeStaff, LINK } from './underframe.js';
import { runningGear } from './trucks.js';
import {
  freightRoof,
  freightRoofSection,
  gable,
  roofWalk,
  latWalk,
  freightDoor,
  freightEnd,
  brakeStep,
} from './freight.js';

const RED = [0.43, 0.15, 0.1];
const WHITE = [0.86, 0.84, 0.78];

export function buildBoxcar(g, lod, decals, V) {
  const S = V.spec;
  const L = S.length;
  const endOff = 0.36;
  const x0 = -endOff,
    x1 = -(L - endOff);
  const hw = V.hw ?? 1.42,
    fy = V.fy ?? 1.25,
    eave = V.eave ?? 3.75;
  const color = V.color || RED;
  const cxm = (x0 + x1) / 2,
    bodyL = x0 - x1;
  const R = rng(V.seed || 3);
  g.setBone(CB.body);
  const tF = -S.truckF,
    tR = -S.truckR;
  //
  const uf = woodUnderframe(g, x0, x1, {
    hw: hw - 0.01,
    top: fy - 0.03,
    depth: 0.25,
    truck: [tF, tR],
    kind: V.truck || 'archbar',
    wheelR: S.wheelR,
    sills: [0.17, 0.6, 1.0, hw - 0.07],
    needles: [cxm + 1.6, cxm - 1.6],
    queen: 0.3,
    truss: V.truss ?? [0.6, 1.2],
    seed: V.seed || 3,
    color: V.frameColor || [0.2, 0.12, 0.09],
  });
  airBrake(g, cxm - 0.3, fy - 0.28, { z: 0.38, span: 3.2, hw });
  trainLine(g, x0, x1, fy - 0.33, -0.32);
  //
  const doorW = V.doorW ?? 1.83,
    doorH = V.doorH ?? 2.3;
  bothSides(g, cxm, hw, (side) => {
    const du = V.doorOffset ?? 0;
    const holes = [[du - doorW / 2, fy, du + doorW / 2, fy + doorH]];
    if (V.sideBody) V.sideBody(g, side, bodyL, holes, R);
    else
      siding(g, -bodyL / 2, fy - 0.05, bodyL / 2, eave, holes, {
        dir: V.sidingDir || 'v',
        bw: V.bw || 0.083,
        color,
        rnd: R,
        replace: V.replace ?? 0.05,
        seed: side + 11,
      });
    //
    M.wood(g, shade(color, 0.9), 2);
    if (!V.noTrim) {
      wbox(g, -bodyL / 2, eave - 0.12, bodyL / 2, eave, 0, 0.02, 0.006, { grain: 0 });
      wbox(g, -bodyL / 2, fy - 0.08, bodyL / 2, fy + 0.02, 0, 0.015, 0.005, { grain: 0 });
      //
      for (const s of [-1, 1]) {
        const a = s > 0 ? bodyL / 2 - 0.12 : -bodyL / 2;
        wbox(g, a, fy - 0.05, a + 0.12, eave, 0, 0.018, 0.005, { grain: 1 });
        if (g.lod === 0) {
          M.iron(g, 1);
          for (let y = fy + 0.2; y < eave - 0.2; y += 0.45) nut(g, [a + 0.06, y, 0.018], [0, 0, 1], 0.014);
          M.wood(g, shade(color, 0.9), 2);
        }
      }
    }
    //
    const fd = V.frameDepth ?? 0;
    if (fd) g.push(xfT(0, 0, fd));
    freightDoor(g, du - doorW / 2, fy, du + doorW / 2, fy + doorH, {
      color: shade(color, 0.97),
      dir: 1,
      open: side > 0 ? (V.open ?? 0) : 0,
      seed: side + 20,
      style: V.doorStyle,
      inner: hw * 2 - 0.1 + fd,
      depth: 0.1 + fd,
    });
    //
    M.iron(g, 1, [0.85, 0.8, 0.75]);
    const lu = bodyL / 2 - 0.38;
    ladderW(g, lu, fy + 0.05, eave - 0.05, 0.46, 0.42, { d: 0.08, back: fd });
    stirrup(g, lu, fy - 0.08, 0.5, 0.42, 0.05);
    //
    for (let i = 0; i < 2; i++)
      grab(g, -bodyL / 2 + 0.2, fy + 0.3 + i * 0.45, -bodyL / 2 + 0.65, fy + 0.3 + i * 0.45, 0.07, 0.011, fd);
    stirrup(g, -bodyL / 2 + 0.42, fy - 0.08, 0.5, 0.42, 0.05);
    if (fd) g.pop();
    if (V.sideExtra) V.sideExtra(g, side, bodyL);
  });
  //
  const sec = freightRoofSection(hw, eave, V.rise ?? 0.32, 0.07, 6, 0.3);
  for (const [x, dir] of [
    [x0, 1],
    [x1, -1],
  ]) {
    g.push(endFrame(dir, x));
    if (V.endBody) V.endBody(g, dir, R);
    else
      siding(g, -hw, fy - 0.05, hw, eave, [], {
        dir: V.endDir || 'h',
        bw: 0.14,
        color,
        rnd: R,
        replace: 0.04,
        seed: dir + 31,
      });
    gable(g, hw, eave, sec, color, V.endDir === 'v' ? 0 : 1);
    if (!V.noTrim) {
      M.wood(g, shade(color, 0.9), 2);
      for (const s of [-1, 1])
        wbox(g, s > 0 ? hw - 0.12 : -hw, fy - 0.05, s > 0 ? hw : -hw + 0.12, eave, 0, 0.018, 0.005, { grain: 1 });
    }
    //
    const ed = V.endFrameDepth ?? 0;
    if (ed) g.push(xfT(0, 0, ed));
    freightEnd(g, { hw, y0: fy, y1: eave + 0.05, ladderU: -hw + 0.38, grabU: hw - 0.45, grabs: 3, back: ed });
    //
    if (dir < 0 || V.brakeBoth) {
      brakeStep(g, 0.45, eave - 0.55);
      if (g.lod < 2) {
        M.iron(g, 1);
        wbox(g, 0.42, fy - 0.1, 0.48, eave - 0.5, 0.0, 0.03, 0.003);
      }
    }
    if (ed) g.pop();
    g.pop();
    if (dir < 0 || V.brakeBoth) {
      const bxp = x + dir * (0.16 + ed);
      const bz = dir > 0 ? -0.45 : 0.45;
      brakeStaff(g, bxp, fy - 0.45, eave + 0.55, bz, { ratchetY: eave - 0.5, guides: [fy + 0.5, fy + 1.5] });
      //
      if (g.lod < 2) {
        M.iron(g, 1);
        for (const y of [fy + 0.5, fy + 1.5, eave - 0.5])
          bx(g, Math.min(x, bxp), y - 0.02, bz - 0.02, Math.max(x, bxp), y + 0.02, bz + 0.02, 0.003);
      }
    }
  }
  //
  const rf = freightRoof(g, x0 + 0.04 + (V.endFrameDepth ?? 0), x1 - 0.04 - (V.endFrameDepth ?? 0), {
    hw: hw + (V.frameDepth ?? 0) * 0.8,
    eave,
    rise: V.rise ?? 0.32,
    kind: V.roofKind || 'metal',
    color: V.roofColor || [0.9, 0.85, 0.8],
    fascia: shade(color, 0.85),
  });
  roofWalk(g, x0 + 0.12, x1 - 0.12, rf.ridge + 0.05, { seed: V.seed });
  //
  for (const [x, dir] of [
    [x0, 1],
    [x1, -1],
  ]) {
    const zSide = dir > 0 ? 1 : -1; //
    latWalk(g, x - dir * 0.4, zSide * 0.3, zSide * (hw + 0.02), rf.ridge + 0.07, eave + 0.1);
  }
  endGear(g, S, x0, x1, { hw, leverY: fy - 0.12 });
  //
  if (V.lettering) V.lettering(decals, { cxm, bodyL, hw, fy, eave, x0, x1, doorW });
  runningGear(g, S, V.truck || 'archbar', { wheel: {} });
}

const spec = makeSpec({ length: 13, truckCentres: 9.36, truckWB: 1.68, wheelR: 0.42 });

export const def = {
  kind: 'boxcar',
  spec,
  linkF: LINK,
  params: [0.29, 0.55, 0.6, 0.3, 0, 1, 0, 0],
  build(g, lod, decals) {
    buildBoxcar(g, lod, decals, {
      spec,
      seed: 3,
      color: RED,
      open: 0.0,
      lettering(d, c) {
        for (const s of [1, -1]) {
          const lx = c.cxm - s * (c.bodyL / 4 + 0.45); //
          const rx = c.cxm + s * (c.bodyL / 4 + 0.45);
          sideDecal(d, s, lx, c.fy + 1.75, 3.6, 0.45, c.hw, 'boxRoadLong', WHITE);
          sideDecal(d, s, lx, c.fy + 1.15, 1.5, 0.38, c.hw, 'boxNum', WHITE);
          sideDecal(d, s, rx + s * 0.6, c.fy + 0.75, 0.95, 0.48, c.hw, 'boxData', WHITE);
          sideDecal(d, s, rx + s * 0.4, c.fy + 1.75, 1.0, 1.0, c.hw, 'herald', WHITE);
        }
        endDecal(d, 1, c.x0, c.fy + 1.6, -0.1, 0.8, 0.34, 'boxEnd', WHITE);
        endDecal(d, -1, c.x1, c.fy + 1.6, -0.15, 0.8, 0.34, 'boxEnd', WHITE);
      },
    });
  },
};
