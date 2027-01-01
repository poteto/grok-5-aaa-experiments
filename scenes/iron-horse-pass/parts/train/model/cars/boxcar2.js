//
import { lerp } from '../geo.js';
import { M, bx, wbox, nut, siding, sideDecal, endDecal, shade, board, rng } from './kit.js';

const FD = 0.07; //
const ED = 0.06; //
const LB = 0.025; //
import { makeSpec, LINK } from './underframe.js';
import { buildBoxcar } from './boxcar.js';

const COLOR = [0.34, 0.2, 0.12]; //
const WHITE = [0.85, 0.83, 0.76];

/*                                                                     */
function bracedSide(g, bodyL, fy, eave, doorW, R, color) {
  const t = FD; //
  const pw = 0.13; //
  const fc = shade(color, 0.93);
  const half = bodyL / 2;
  //
  const xs = [];
  const n = 4;
  for (let i = 0; i <= n; i++) xs.push(lerp(doorW / 2 + 0.07, half - 0.07, i / n));
  M.wood(g, fc, 2);
  //
  wbox(g, -half, eave - 0.16, half, eave, 0, t, 0.008, { grain: 0 });
  //
  for (const s of [-1, 1])
    wbox(g, s > 0 ? doorW / 2 : -half, fy - 0.06, s > 0 ? half : -doorW / 2, fy + 0.1, 0, t, 0.008, { grain: 0 });
  for (const s of [-1, 1]) {
    for (let i = 0; i <= n; i++) {
      const u = s * xs[i];
      M.wood(g, shade(fc, 0.92 + R() * 0.12), 2, i);
      wbox(g, u - pw / 2, fy + 0.1, u + pw / 2, eave - 0.16, 0, t, 0.008, { grain: 1 });
      if (g.lod === 0) {
        M.iron(g, 1);
        for (const y of [fy + 0.2, (fy + eave) / 2, eave - 0.25]) nut(g, [u, y, t], [0, 0, 1], 0.016);
      }
    }
    //
    for (let i = 0; i < n; i++) {
      const a = s * xs[i],
        b = s * xs[i + 1];
      const inner = Math.abs(a) < Math.abs(b) ? a : b,
        outer = inner === a ? b : a;
      M.wood(g, shade(fc, 0.9 + R() * 0.15), 2, i + 9);
      const y0 = fy + 0.12,
        y1 = eave - 0.18;
      const d = Math.sign(outer - inner) * pw * 0.5;
      g.beam([outer - d, y0 + 0.04, t / 2], [inner + d, y1 - 0.04, t / 2], 0.12, t * 0.9, 0.008, { up: [0, 0, 1] });
      if (g.lod === 0) {
        //
        M.iron(g, 1);
        g.rod([inner + d * 1.6, fy - 0.05, t - 0.014], [inner + d * 1.6, eave, t - 0.014], 0.011, 5, { caps: false });
      }
    }
  }
}

/*                                                                               */
function letterBoards(bodyL, fy, doorW) {
  const half = bodyL / 2;
  const lc = -(half + doorW / 2) / 2 + 0.05;
  return {
    road: [lc - 1.75, fy + 1.05, lc + 1.75, fy + 1.95],
    //
    data: [half - 2.0, fy + 0.3, half - 1.0, fy + 0.85],
  };
}

function letterBoard(g, [u0, v0, u1, v1], w0, color, R) {
  const n = g.lod === 0 ? Math.max(2, Math.round((v1 - v0) / 0.15)) : 1;
  for (let i = 0; i < n; i++) {
    const a = lerp(v0, v1, i / n),
      b = lerp(v0, v1, (i + 1) / n);
    M.wood(g, shade(color, 0.95 + R() * 0.06), g.lod === 0 ? 2 : 1, i + 3);
    wbox(g, u0, a, u1, b, w0, w0 + LB, 0.004, { grain: 0 });
  }
  if (g.lod === 0) {
    M.iron(g, 0);
    for (const u of [u0 + 0.05, u1 - 0.05])
      for (const v of [v0 + 0.05, v1 - 0.05]) nut(g, [u, v, w0 + LB], [0, 0, 1], 0.012);
  }
}

function bracedEnd(g, hw, fy, eave, color, R) {
  const t = ED;
  M.wood(g, shade(color, 0.93), 2);
  for (const u of [-hw + 0.07, -0.45, 0.45, hw - 0.07])
    wbox(g, u - 0.065, fy - 0.05, u + 0.065, eave, 0, t, 0.008, { grain: 1 });
  wbox(g, -hw, fy - 0.06, hw, fy + 0.1, 0, t, 0.008, { grain: 0 });
  for (const s of [-1, 1])
    g.beam([s * (hw - 0.14), fy + 0.15, t / 2], [s * 0.52, eave - 0.1, t / 2], 0.11, t * 0.9, 0.006, { up: [0, 0, 1] });
}

const spec = makeSpec({ length: 13, truckCentres: 9.36, truckWB: 1.68, wheelR: 0.42 });

export const def = {
  kind: 'boxcar2',
  spec,
  linkF: LINK,
  params: [0.63, 0.5, 0.7, 0.4, 0, 1, 0, 0],
  build(g, lod, decals) {
    const fy = 1.25,
      eave = 3.6,
      hw = 1.4,
      doorW = 1.83;
    buildBoxcar(g, lod, decals, {
      spec,
      seed: 17,
      color: COLOR,
      fy,
      eave,
      hw,
      doorW,
      doorH: 2.05,
      truck: 'cast',
      truss: [0.6, 1.15],
      noTrim: true,
      rise: 0.3,
      frameDepth: FD,
      endFrameDepth: ED,
      roofKind: 'metal',
      roofColor: [0.8, 0.75, 0.7],
      frameColor: [0.17, 0.13, 0.1],
      open: 0.3,
      sideBody(g, side, bodyL, holes, R) {
        siding(g, -bodyL / 2, fy - 0.05, bodyL / 2, eave, holes, {
          dir: 'h',
          bw: 0.14,
          color: COLOR,
          rnd: R,
          replace: 0.07,
          seed: side + 41,
          w: 0,
        });
        bracedSide(g, bodyL, fy, eave, doorW, R, COLOR);
        const lb = letterBoards(bodyL, fy, doorW);
        letterBoard(g, lb.road, FD, shade(COLOR, 0.88), R);
        letterBoard(g, lb.data, FD, shade(COLOR, 0.88), R);
      },
      endBody(g, dir, R) {
        siding(g, -hw, fy - 0.05, hw, eave, [], {
          dir: 'h',
          bw: 0.14,
          color: COLOR,
          rnd: R,
          replace: 0.05,
          seed: dir + 51,
        });
        bracedEnd(g, hw, fy, eave, COLOR, R);
        if (dir > 0) letterBoard(g, [-0.38, fy + 1.3, 0.38, fy + 1.7], ED, shade(COLOR, 0.88), R);
      },
      lettering(d, c) {
        const lb = letterBoards(c.bodyL, c.fy, c.doorW);
        const w = c.hw + FD + LB;
        for (const s of [1, -1]) {
          const rx = c.cxm + (s * (lb.road[0] + lb.road[2])) / 2;
          sideDecal(d, s, rx, c.fy + 1.7, 3.2, 0.42, w, 'box2Road', WHITE);
          sideDecal(d, s, rx, c.fy + 1.27, 1.4, 0.32, w, 'box2Num', WHITE);
          sideDecal(d, s, c.cxm + (s * (lb.data[0] + lb.data[2])) / 2, c.fy + 0.575, 0.9, 0.45, w, 'box2Data', WHITE);
        }
        endDecal(d, 1, c.x0, c.fy + 1.5, 0.0, 0.66, 0.28, 'box2End', WHITE, false, ED + LB + 0.004);
      },
    });
  },
};
export const variant = (COLOR, bseed) =>
  function build(g, lod, decals) {
    const fy = 1.25,
      eave = 3.6,
      hw = 1.4,
      doorW = 1.83;
    buildBoxcar(g, lod, decals, {
      spec,
      seed: bseed,
      color: COLOR,
      fy,
      eave,
      hw,
      doorW,
      doorH: 2.05,
      truck: 'cast',
      truss: [0.6, 1.15],
      noTrim: true,
      rise: 0.3,
      frameDepth: FD,
      endFrameDepth: ED,
      roofKind: 'metal',
      roofColor: [0.8, 0.75, 0.7],
      frameColor: [0.17, 0.13, 0.1],
      open: 0.0,
      sideBody(g, side, bodyL, holes, R) {
        siding(g, -bodyL / 2, fy - 0.05, bodyL / 2, eave, holes, {
          dir: 'h',
          bw: 0.14,
          color: COLOR,
          rnd: R,
          replace: 0.07,
          seed: side + 41 + bseed,
          w: 0,
        });
        bracedSide(g, bodyL, fy, eave, doorW, R, COLOR);
        const lb = letterBoards(bodyL, fy, doorW);
        letterBoard(g, lb.road, FD, shade(COLOR, 0.88), R);
        letterBoard(g, lb.data, FD, shade(COLOR, 0.88), R);
      },
      endBody(g, dir, R) {
        siding(g, -hw, fy - 0.05, hw, eave, [], {
          dir: 'h',
          bw: 0.14,
          color: COLOR,
          rnd: R,
          replace: 0.05,
          seed: dir + 51,
        });
        bracedEnd(g, hw, fy, eave, COLOR, R);
        if (dir > 0) letterBoard(g, [-0.38, fy + 1.3, 0.38, fy + 1.7], ED, shade(COLOR, 0.88), R);
      },
      lettering(d, c) {
        const lb = letterBoards(c.bodyL, c.fy, c.doorW);
        const w = c.hw + FD + LB;
        for (const s of [1, -1]) {
          const rx = c.cxm + (s * (lb.road[0] + lb.road[2])) / 2;
          sideDecal(d, s, rx, c.fy + 1.7, 2.2, 0.29, w, 'box4Road', [0.62, 0.6, 0.55]);
          sideDecal(d, s, rx, c.fy + 1.3, 1.0, 0.23, w, 'box4Num', [0.7, 0.68, 0.62]);
          sideDecal(d, s, c.cxm + (s * (lb.data[0] + lb.data[2])) / 2, c.fy + 0.575, 0.9, 0.45, w, 'box2Data', WHITE);
        }
        endDecal(d, 1, c.x0, c.fy + 1.5, 0.0, 0.66, 0.28, 'box4End', [0.7, 0.68, 0.62], false, ED + LB + 0.004);
      },
    });
  };
