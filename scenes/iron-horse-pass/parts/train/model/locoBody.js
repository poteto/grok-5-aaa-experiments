import { retire } from '../wear/mach/map.js';
//
//
import { MAT } from './mats.js';
import {
  xfT,
  xfRX,
  xfRY,
  xfRZ,
  xfS,
  xfMul,
  xfAlongY,
  circlePts,
  roundRect,
  roundPath,
  sagPath,
  lerp3,
  add,
} from './geo.js';
import { latheZ, latheX, hull2, leafSpring, coilSpring, bolt, grabIrons, RAIL_C, coupler, airHose } from './parts.js';
import { LOCO } from './locoSpec.js';
import { TAG, tag } from './locoWheel.js';
import { smokeboxFront, strap } from './locoFront.js';
import { underBoard } from './locoPipes.js';
import { saddle, frontMass, cylinderNeck } from './locoSaddle.js';
import { frontEnd } from './locoPilot.js';
import * as H from './locoHero.js';
import { K } from '../hero/locoMap.js';
import { mikadoDetail, trailingRear, brakes, plumbing, furnishCab, barrelR } from './mikado.js';

const TAU = Math.PI * 2;
const X = (s) => -s; //
const lerp = (a, b, t) => a + (b - a) * t;
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a) => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

//
/*                                                                                                 */
function boilerY(z, R = LOCO.boilerR, cy = LOCO.boilerY) {
  return cy + Math.sqrt(Math.max(R * R - z * z, 0));
}

/*                                                                                                        */
function domeOnBoiler(g, x, prof, segs, bR, bY, o = {}) {
  //
  segs = g.seg(segs, 10);
  const n = prof.length;
  const base = g.nv;
  const skirt = o.skirt ?? 0.06;
  //
  for (let s = 0; s <= segs; s++) {
    const a = (s / segs) * TAU,
      ca = Math.cos(a),
      sa = Math.sin(a);
    for (let k = 0; k < n; k++) {
      let [r, y, hard, wear] = prof[k];
      const px = ca * r,
        pz = -sa * r;
      let py;
      const yb = boilerY(pz, bR, bY) - bY; //
      if (k === 0) py = yb - 0.02 + (o.baseDrop || 0);
      else py = Math.max(y + bR, yb + 0.005);
      if (k === 0) py = yb - 0.03;
      //
      const p0 = prof[Math.max(0, k - 1)],
        p1 = prof[Math.min(n - 1, k + 1)];
      let dr = p1[0] - p0[0],
        dy = p1[1] - p0[1];
      if (k === 0) {
        dr = prof[1][0] - prof[0][0];
        dy = 0.15;
      }
      const l = Math.hypot(dr, dy) || 1;
      let nr = dy / l,
        ny = -dr / l;
      if (hard) {
      }
      g.v([x + px, bY + py, pz], [ca * nr, ny, -sa * nr], a * r, py, wear || 0);
    }
  }
  for (let s = 0; s < segs; s++)
    for (let k = 0; k < n - 1; k++) {
      const i = base + s * n + k;
      g.quad(i, i + n, i + n + 1, i + 1);
    }
}

/*                                                           */
function ringOnCyl(g, x, R, width, th, segs, mat) {
  //
  latheX(
    g,
    [
      [R - 0.002, x - width / 2, 1],
      [R + th, x - width / 2 + 0.004, 1, 1],
      [R + th, x + width / 2 - 0.004, 1, 1],
      [R - 0.002, x + width / 2, 1],
    ],
    segs,
    { rRef: R },
  );
}

//
function frames(g) {
  const L = LOCO,
    xs = L.drivers;
  const frame = () => {
    g.m(MAT.PAINT, 1).tint(0.1, 0.1, 0.1);
    g.mat[2] = TAG.frame;
  };
  const zf = 0.55; //
  for (const side of [1, -1]) {
    g.push(xfT(0, 0, side * zf));
    const top = 1.24,
      bot = 0.4;
    frame();
    //
    g.boxMM([X(xs[3]) - 0.6, top - 0.15, -0.06], [X(L.lead - 0.6), top, 0.06], 0.012);
    g.boxMM([X(L.lead - 0.6), top - 0.22, -0.05], [X(L.frameFront + 0.15), top - 0.06, 0.05], 0.01);
    for (let i = 0; i < xs.length; i++) {
      const x = X(xs[i]);
      frame();
      for (const d of [-1, 1]) g.boxMM([x + d * 0.2 - 0.045, bot, -0.06], [x + d * 0.2 + 0.045, top - 0.1, 0.06], 0.01);
      g.boxMM([x - 0.33, bot - 0.06, -0.065], [x + 0.33, bot + 0.03, 0.065], 0.01);
      //
      g.m(MAT.IRON, 2);
      g.mat[2] = TAG.box;
      g.boxMM([x - 0.155, L.R - 0.2, -0.09], [x + 0.155, L.R + 0.2, 0.09], 0.015);
      //
      g.mat[2] = TAG.spring;
      g.push(xfT(x, 0.27, 0));
      leafSpring(g, 1.0, 7, { camber: 0.06, w: 0.13, t: 0.017, flip: true });
      g.pop();
      g.m(MAT.IRON, 0);
      for (const d of [-1, 1]) g.boxMM([x + d * 0.49 - 0.02, 0.22, -0.04], [x + d * 0.49 + 0.02, 0.55, 0.04], 0.004);
      g.boxMM([x - 0.06, 0.25, -0.07], [x + 0.06, L.R - 0.18, 0.07], 0.006);
    }
    for (let i = 0; i < xs.length - 1; i++) {
      const a = X(xs[i]) - 0.26,
        b = X(xs[i + 1]) + 0.26,
        mx = (a + b) / 2;
      frame();
      g.boxMM([b, 0.5, -0.05], [a, 0.58, 0.05], 0.01);
      g.beam([a - 0.02, top - 0.1, 0], [a - 0.22, 0.56, 0], 0.09, 0.08, 0.01);
      g.beam([b + 0.02, top - 0.1, 0], [b + 0.22, 0.56, 0], 0.09, 0.08, 0.01);
    }
    frame();
    g.boxMM([X(xs[0]) + 0.26, bot + 0.1, -0.055], [X(L.cyl - 0.6), bot + 0.22, 0.055], 0.01);
    g.beam([X(L.cyl - 0.6), bot + 0.16, 0], [X(L.lead - 0.9), top - 0.1, 0], 0.1, 0.1, 0.01);
    g.pop();
  }
  frame();
  for (const s of [
    L.lead - 0.9,
    L.d1 - 0.7,
    xs[0] + L.pitch / 2,
    xs[1] + L.pitch / 2,
    xs[2] + L.pitch / 2,
    xs[3] + 0.5,
  ])
    g.boxMM([X(s) - 0.05, 1.04, -0.52], [X(s) + 0.05, 1.2, 0.52], 0.01);
  g.mat[2] = 0;
  brakes(g);
  g.tint([1, 1, 1]);
}

//
function cylinders(g) {
  const L = LOCO;
  const cx = X(L.cyl),
    cy = L.R,
    cz = L.cylZ;
  const cr = L.cylR; //
  for (const side of [1, -1]) {
    g.push(xfT(0, 0, 0));
    const z = side * cz;
    const hl = L.cylLen / 2,
      vy = cy + 0.58;
    H.cylinder(g, side);
    g.mat[2] = 0;
    //
    g.with(xfS(1, 1, side), () => cylinderNeck(g, cx, cy, vy, cz, hl));
    //
    for (const st of [L.cockF, L.cockB]) {
      g.m(MAT.BRASS, 1);
      g.tint(1, 1, 1);
      g.push(xfT(X(st), 0, z));
      g.cyl(0.028, L.cockY + 0.02, cy - cr + 0.02, 10);
      g.cyl(0.045, L.cockY + 0.03, L.cockY + 0.09, 6, { minSeg: 6 });
      g.pop();
      g.pipe(
        [
          [X(st), L.cockY + 0.06, z],
          [X(st) + 0.0, L.cockY + 0.0, z],
          [X(st), L.cockY, side * 1.17],
        ],
        0.022,
        0.05,
        8,
      );
      g.box([X(st), L.cockY + 0.06, z - side * 0.07], [0.03, 0.12, 0.1], 0.004);
    }
    g.m(MAT.IRON, 0);
    g.rod(
      [X(L.cockB) - 0.1, L.cockY + 0.02, z - side * 0.12],
      [X(L.cockF) + 0.05, L.cockY + 0.02, z - side * 0.12],
      0.012,
      6,
    );
    g.rod([X(L.cockB) - 0.1, L.cockY + 0.02, z - side * 0.12], [X(L.cockB) - 0.25, 1.0, z - side * 0.47], 0.012, 6);
    g.pop();
  }
  //
  saddle(g);
  frontMass(g);
  g.tint([1, 1, 1]);
}

//
function boiler(g) {
  const L = LOCO;
  const by = L.boilerY;
  H.smokeSeams(g);
  g.mat[2] = 0;
  g.push(xfT(0, by, 0));
  smokeboxFront(g, X(L.sbFront) + 0.015);
  g.pop();
  g.mat[2] = 0;
  H.jacket(g);
  H.firebox(g);
}
//
function topFittings(g) {
  const L = LOCO;
  const by = L.boilerY;
  //
  const sx = X(L.stack);
  g.m(MAT.SMOKEBOX, 2);
  const sR = L.smokeboxR;
  const stackH = L.stackTop - (by + sR);
  //
  const sprof = [
    [0.5, -0.12],
    [0.43, -0.01],
    [0.37, 0.05],
    [0.325, 0.12],
    [0.295, 0.2],
    [0.282, 0.3],
    [0.285, stackH - 0.24],
    [0.305, stackH - 0.15],
    [0.345, stackH - 0.1],
    [0.36, stackH - 0.07],
    [0.36, stackH - 0.025],
    [0.345, stackH, 1],
    [0.262, stackH, 1],
    [0.25, stackH - 0.04],
  ];
  domeOnBoiler(
    g,
    sx,
    sprof.map((p, i) => (i === 0 ? [p[0], 0] : [p[0], p[1]])),
    40,
    sR,
    by,
    {},
  );
  if (g.lod === 0)
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU,
        r = 0.41,
        pz = Math.sin(a) * r;
      g.rivet([sx + Math.cos(a) * r, boilerY(pz, sR, by) + 0.015, pz], [0, 1, pz / sR], 0.016, { hex: true, h: 0.9 });
    }
  //
  g.m(MAT.SOOT, 0);
  g.push(xfT(sx, by + sR, 0));
  g.lathe(
    [
      [0.25, stackH - 0.04],
      [0.24, stackH - 0.6],
      [0.0, stackH - 0.62],
    ]
      .reverse()
      .reverse(),
    32,
    { crease: 60 },
  );
  g.pop();
  //
  H.sandDome(g);
  g.mat[2] = 0;
  //
  g.m(MAT.JACKET, 0);
  g.mat[2] = K.dome;
  const stX = X(L.steamDome);
  domeOnBoiler(g, stX, domeProfile(0.46, 0.5, 0.04), 40, L.boilerR + 0.06, by);
  g.mat[2] = 0;
  //
  g.m(MAT.STEEL, 1);
  g.tint(0.8, 0.78, 0.74);
  g.mat[2] = TAG.band;
  g.push(xfT(stX, by + L.boilerR + 0.06 + 0.19, 0));
  g.lathe(
    [
      [0.465, 0.0, 1],
      [0.475, 0.01, 1],
      [0.475, 0.05, 1],
      [0.465, 0.06, 1],
    ],
    40,
  );
  g.pop();
  g.mat[2] = 0;
  g.tint([1, 1, 1]);
  //
  g.m(MAT.BRASS, 0);
  for (const dz of [-0.15, 0.15]) {
    g.push(xfT(stX - 0.12, by + L.boilerR + 0.06 + 0.44, dz));
    g.lathe(
      [
        [0.07, -0.05],
        [0.07, 0.05, 1],
        [0.05, 0.07, 1],
        [0.05, 0.2, 1],
        [0.065, 0.22, 1],
        [0.065, 0.3, 1],
        [0.04, 0.32, 1],
        [0, 0.32],
      ],
      16,
    );
    g.pop();
  }
  //
  g.push(xfT(stX - 0.3, by + L.boilerR + 0.06 + 0.3, 0.25));
  g.push(xfS(1, 0.75, 1));
  whistle(g);
  g.pop();
  g.pop();
  //
  bell(g, X(L.bell), by + L.smokeboxR - 0.01);
  //
  headlamp(g, X(L.sbFront) + 0.05, by + sR + 0.02);
  H.numberBoards(g);
  g.mat[2] = 0;
  //
  g.m(MAT.PAINT, 1);
  g.tint(0.12, 0.12, 0.12);
  retire(g, () => {
    g.push(xfT(X(11.3), by + L.boilerR + 0.06, 0.35));
    latheX(
      g,
      [
        [0, -0.25],
        [0.13, -0.25, 1],
        [0.14, -0.2],
        [0.14, 0.15],
        [0.12, 0.2, 1],
        [0, 0.22],
      ],
      20,
    );
    g.boxMM([-0.15, -0.2, -0.1], [0.15, 0, 0.1], 0.02);
    g.pop();
  });
  g.tint([1, 1, 1]);
}

function domeProfile(r, h, flare) {
  //
  const p = [[r + 0.16 + flare, 0]];
  p.push([r + 0.06, 0.06]);
  p.push([r + 0.01, 0.14]);
  p.push([r, 0.2]);
  p.push([r, h - r * 0.55]);
  const n = 7;
  for (let i = 1; i <= n; i++) {
    const a = ((i / n) * Math.PI) / 2;
    p.push([r * Math.cos(a) * 0.98 + 0.0, h - r * 0.55 + Math.sin(a) * r * 0.55]);
  }
  p[p.length - 1][0] = 0.0;
  return p;
}

function whistle(g) {
  g.m(MAT.BRASS, 0);
  g.cyl(0.025, -0.1, 0.12, 10);
  g.lathe(
    [
      [0.03, 0.12, 1],
      [0.06, 0.14, 1],
      [0.06, 0.16, 1],
      [0.045, 0.17, 1],
      [0.045, 0.42, 1],
      [0.05, 0.43, 1],
      [0.05, 0.46, 1],
      [0.02, 0.48],
      [0, 0.48],
    ],
    20,
  );
  //
  g.box([0.05, 0.05, 0], [0.12, 0.015, 0.02], 0.003);
}

function bell(g, x, yTop) {
  //
  g.m(MAT.IRON, 0);
  const yokeH = 0.55;
  for (const s of [-1, 1]) {
    g.beam([x, yTop - 0.05, s * 0.3], [x, yTop + yokeH, s * 0.24], 0.05, 0.05, 0.01);
    g.boxMM([x - 0.08, yTop - 0.06, s * 0.3 - 0.06], [x + 0.08, yTop + 0.0, s * 0.3 + 0.06], 0.01);
  }
  g.boxMM([x - 0.03, yTop + yokeH - 0.03, -0.27], [x + 0.03, yTop + yokeH + 0.03, 0.27], 0.01);
  //
  g.m(MAT.BRASS, 0);
  g.push(xfT(x, yTop + yokeH - 0.06, 0));
  const bp = [
    [0.0, 0.0],
    [0.06, -0.01],
    [0.1, -0.05],
    [0.12, -0.12],
    [0.13, -0.2],
    [0.15, -0.28],
    [0.19, -0.34],
    [0.2, -0.36, 1],
    [0.18, -0.36, 1],
    [0.14, -0.3],
    [0.11, -0.2],
    [0.08, -0.1],
    [0.0, -0.06],
  ];
  g.lathe(
    bp
      .slice()
      .reverse()
      .map((p) => [p[0], p[1], p[2]]),
    32,
    { crease: 50 },
  );
  g.lathe(
    bp.map((p) => [p[0], p[1], p[2]]),
    32,
    { crease: 50 },
  );
  g.pop();
  //
  g.m(MAT.IRON, 0);
  g.push(xfT(x, yTop + yokeH - 0.38, 0));
  g.lathe(
    [
      [0, -0.03],
      [0.03, 0],
      [0, 0.03],
    ],
    10,
  );
  g.pop();
  g.rod([x, yTop + yokeH, 0.27], [x - 0.15, yTop + yokeH + 0.12, 0.3], 0.012, 5);
}

function headlamp(g, x, y) {
  //
  g.m(MAT.PAINT, 0);
  g.tint(0.1, 0.1, 0.1);
  //
  g.boxMM([x - 0.35, y - 0.05, -0.25], [x + 0.05, y + 0.02, 0.25], 0.01);
  g.beam([x - 0.3, y - 0.3, 0.2], [x - 0.05, y - 0.02, 0.2], 0.04, 0.04, 0.005);
  g.beam([x - 0.3, y - 0.3, -0.2], [x - 0.05, y - 0.02, -0.2], 0.04, 0.04, 0.005);
  const cy = y + 0.3;
  //
  g.m(MAT.PAINT, 0);
  g.boxMM([x - 0.3, y, -0.12], [x - 0.08, y + 0.14, 0.12], 0.01);
  g.beam([x - 0.3, y, 0.2], [x - 0.22, y + 0.2, 0.16], 0.05, 0.04, 0.005);
  g.beam([x - 0.3, y, -0.2], [x - 0.22, y + 0.2, -0.16], 0.05, 0.04, 0.005);
  g.push(xfMul(xfT(x + 0.105, cy, 0), xfMul(xfS(0.8), xfT(-(x + 0.105), -cy, 0))));
  g.push(xfT(x - 0.15, cy, 0));
  latheX(
    g,
    [
      [0, -0.28],
      [0.18, -0.28, 1],
      [0.24, -0.22],
      [0.26, -0.1],
      [0.26, 0.18, 1],
      [0.28, 0.2, 1],
      [0.28, 0.24, 1],
      [0.25, 0.25, 1],
    ],
    36,
    { rRef: 0.26 },
  );
  //
  {
    const hood = [];
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI * (0.05 + (0.9 * i) / 12);
      hood.push([Math.cos(a) * 0.285, Math.sin(a) * 0.285]);
    }
    const outer = hood,
      inner = hood
        .slice()
        .reverse()
        .map((p) => [p[0] * 0.97, p[1] * 0.97]);
    g.push(xfMul(xfT(0.2, 0, 0), xfRY(Math.PI / 2)));
    //
    g.extrude(
      [...outer, ...inner].map((p) => [p[0], p[1]]),
      -0.0,
      0.16,
      0.0,
      { crease: 50 },
    );
    g.pop();
  }
  g.m(MAT.BRASS, 1);
  latheX(
    g,
    [
      [0.25, 0.245, 1],
      [0.255, 0.26, 1],
      [0.235, 0.265, 1],
    ],
    36,
  );
  //
  g.m(MAT.LAMP, 0);
  const lr = 0.235;
  const nl = 6;
  const base = g.nv;
  //
  lensDisc(g, 0.255, lr);
  g.pop();
  g.pop();
  g.tint([1, 1, 1]);
}

function lensDisc(g, x, r) {
  const segs = g.seg(36, 12);
  const c0 = g.v([x - 0.02, 0, 0], [1, 0, 0], 0, 0);
  const base = g.nv;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * TAU;
    g.v([x, Math.cos(a) * r, Math.sin(a) * r], [1, Math.cos(a) * 0.15, Math.sin(a) * 0.15], Math.cos(a), Math.sin(a));
  }
  for (let i = 0; i < segs; i++) g.tri(c0, base + i, base + i + 1);
}

//
function cab(g) {
  const L = LOCO;
  const x0 = X(L.cabBack),
    x1 = X(L.cabFront);
  const w = 1.5,
    fy = 1.72,
    eave = 3.95,
    crown = 4.32;
  const t = 0.04;
  g.m(MAT.JACKET, 2);
  g.tint([1, 1, 1]);
  //
  for (const side of [1, -1]) {
    const z = side * w;
    //
    const sill = 2.75,
      wtop = 3.6;
    g.boxMM([x0 + 0.55, fy, z - t / 2], [x1, sill, z + t / 2], 0.008);
    //
    g.boxMM([x0, wtop, z - t / 2], [x1, eave, z + t / 2], 0.008);
    //
    const wins = cabWindows();
    let cx = x1;
    const edges = [];
    for (const [a, b] of wins) {
      edges.push([b, cx]);
      cx = a;
    }
    edges.push([x0 + 0.55, cx]);
    for (const [a, b] of edges) if (b - a > 0.005) g.boxMM([a, sill, z - t / 2], [b, wtop, z + t / 2], 0.006);
    //
    //
    g.m(MAT.STEEL, 1);
    g.mat[2] = TAG.grab;
    g.rod([x0 + 0.58, fy + 0.3, z + side * 0.06], [x0 + 0.58, sill + 0.6, z + side * 0.06], 0.016, 8);
    g.rod([x0 + 0.02, fy + 0.3, z + side * 0.06], [x0 + 0.02, sill + 0.6, z + side * 0.06], 0.02, 8);
    g.mat[2] = 0;
    g.m(MAT.JACKET, 2);
  }
  //
  const fz = x1;
  g.boxMM([fz - t / 2, fy, -w], [fz + t / 2, 2.95, -1.02], 0.006);
  g.boxMM([fz - t / 2, fy, 1.02], [fz + t / 2, 2.95, w], 0.006);
  for (const side of [1, -1]) {
    //
    const za = side * 1.08,
      zb = side * 1.42;
    g.boxMM([fz - t / 2, 2.95, Math.min(za, zb)], [fz + t / 2, 3.05, Math.max(za, zb)], 0.005);
    g.boxMM([fz - t / 2, 3.55, Math.min(za, zb)], [fz + t / 2, eave, Math.max(za, zb)], 0.005);
    g.boxMM(
      [fz - t / 2, 3.05, Math.min(side * 1.42, side * w)],
      [fz + t / 2, 3.55, Math.max(side * 1.42, side * w)],
      0.005,
    );
    g.boxMM(
      [fz - t / 2, 3.05, Math.min(side * 1.02, side * 1.08)],
      [fz + t / 2, 3.55, Math.max(side * 1.02, side * 1.08)],
      0.005,
    );
  }
  //
  g.boxMM([fz - t / 2, 3.6, -1.02], [fz + t / 2, eave, 1.02], 0.006);
  //
  cabRoof(g, x0 - 0.25, x1 + 0.15, w + 0.1, eave, crown);
  H.cabDetail(g, cabWindows());
  //
  g.m(MAT.BARE, 0);
  g.tint(0.6, 0.55, 0.5);
  g.boxMM([x0, fy - 0.06, -w], [x1, fy, w], 0.01);
  g.m(MAT.IRON, 0);
  g.tint([1, 1, 1]);
  //
  cabInterior(g);
  furnishCab(g);
  //
  for (const side of [1, -1]) {
    g.m(MAT.IRON, 0);
    for (let i = 0; i < 3; i++) {
      const y = fy - 0.38 - i * 0.4;
      tag(g, TAG.step, () => {
        g.boxMM([x0 + 0.08, y - 0.015, side * (w - 0.02)], [x0 + 0.5, y + 0.015, side * (w + 0.2)], 0.004);
        g.boxMM([x0 + 0.08, y - 0.05, side * (w + 0.185)], [x0 + 0.5, y + 0.012, side * (w + 0.205)], 0.003);
      });
    }
    for (const sx of [x0 + 0.08, x0 + 0.5])
      g.boxMM([sx - 0.012, fy - 1.25, side * (w - 0.02)], [sx + 0.012, fy - 0.05, side * (w + 0.2)], 0.003);
  }
  g.tint([1, 1, 1]);
}

function cabWindows() {
  const L = LOCO;
  const x1 = X(L.cabFront),
    x0 = X(L.cabBack);
  //
  return [
    [x1 - 0.75, x1 - 0.12],
    [x1 - 1.55, x1 - 0.85],
  ];
}

function cabRoof(g, xa, xb, w, eave, crown) {
  const n = g.lod === 0 ? 16 : 6;
  const sec = [];
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * 2 - 1;
    const z = u * w;
    const y = eave + (crown - eave) * (1 - u * u);
    sec.push([z, y]);
  }
  //
  g.m(MAT.PAINT, 2);
  g.tint(0.4, 0.15, 0.1);
  g.mat[2] = K.roof;
  const top = sec.map((p) => [p[0], p[1]]);
  const bot = sec
    .slice()
    .reverse()
    .map((p) => [p[0] * 0.995, p[1] - 0.05]);
  const prof = [...top.map((p) => [-p[0], p[1]]), ...bot.map((p) => [-p[0], p[1]])];
  //
  g.sweep(
    [
      [xb, 0, 0],
      [xa, 0, 0],
    ],
    prof.map((p) => [p[0], p[1]]),
    { closedSec: true, crease: 30 },
  );
  g.mat[2] = 0;
  g.m(MAT.JACKET, 2);
  g.tint([1, 1, 1]);
  //
  g.boxMM([(xa + xb) / 2 - 0.4, crown - 0.02, -0.35], [(xa + xb) / 2 + 0.3, crown + 0.08, 0.35], 0.02);
  //
}

function cabInterior(g) {
  const L = LOCO;
  const xb = X(L.fireboxBack);
  //
  g.m(MAT.INTERIOR, 0);
  g.tint(1.4, 1.3, 1.2);
  g.boxMM([xb - 0.05, 1.72, -1.0], [xb, 3.7, 1.0], 0.02);
  //
  g.m(MAT.IRON, 0);
  g.tint([1, 1, 1]);
  g.boxMM([xb - 0.1, 2.05, -0.3], [xb - 0.04, 2.5, 0.3], 0.02);
  g.m(MAT.INTERIOR, 1);
  g.boxMM([xb - 0.115, 2.12, -0.2], [xb - 0.1, 2.42, 0.2], 0.0);
  //
  g.m(MAT.BRASS, 0);
  for (let i = 0; i < 7; i++) {
    const z = -0.75 + i * 0.25,
      y = 3.0 + (i % 2) * 0.25;
    g.push(xfMul(xfT(xb - 0.06, y, z), xfRZ(Math.PI / 2)));
    g.cyl(0.025, 0, 0.12, 8);
    g.pop();
    g.push(xfMul(xfT(xb - 0.19, y, z), xfRZ(Math.PI / 2)));
    g.m(MAT.PAINT, 2).tint(0.4, 0.12, 0.08);
    g.cyl(0.055, 0, 0.015, 12);
    g.pop();
    g.m(MAT.BRASS, 0);
  }
  g.m(MAT.LAMP, 3);
  for (const [z, y, r] of [
    [-0.4, 3.35, 0.09],
    [0.4, 3.35, 0.08],
    [0.0, 3.45, 0.07],
  ]) {
    const c0 = g.v([xb - 0.1, y, z], [-1, 0, 0], 0, 0);
    const base = g.nv;
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * TAU;
      g.v([xb - 0.1, y + Math.cos(a) * r, z + Math.sin(a) * r], [-1, 0, 0], Math.cos(a), Math.sin(a));
    }
    for (let i = 0; i < 16; i++) g.tri(c0, base + i, base + i + 1);
  }
  //
  g.m(MAT.STEEL, 1);
  g.rod([xb - 0.1, 3.1, 0.2], [xb - 0.6, 3.0, 0.55], 0.02, 6);
  g.rod([xb - 0.5, 1.75, 0.85], [xb - 0.75, 2.9, 0.85], 0.022, 6);
  g.m(MAT.IRON, 0);
  g.boxMM([xb - 0.6, 1.72, 0.75], [xb - 0.4, 2.2, 0.95], 0.02);
  for (const s of [-1, 1]) {
    g.m(MAT.INTERIOR, 2).tint(1, 1, 1);
    g.boxMM([X(L.cabBack) + 0.62, 1.72, s * 1.25 - 0.2], [X(L.cabBack) + 1.03, 2.3, s * 1.25 + 0.2], 0.01);
  }
  //
  g.m(MAT.CLOTH, 1);
  for (const s of [-1, 1]) {
    g.boxMM([X(L.cabBack) + 0.6, 2.3, s * 1.25 - 0.21], [X(L.cabBack) + 1.05, 2.4, s * 1.25 + 0.21], 0.03);
    g.boxMM([X(L.cabBack) + 0.58, 2.4, s * 1.25 - 0.2], [X(L.cabBack) + 0.64, 2.72, s * 1.25 + 0.2], 0.02);
  }
  g.tint([1, 1, 1]);
}

//
function runningBoards(g) {
  const L = LOCO;
  g.m(MAT.PAINT, 1);
  g.tint(0.1, 0.1, 0.1);
  g.mat[2] = TAG.board;
  const y = L.runY;
  for (const side of [1, -1]) {
    const zi = side * 0.55,
      zo = side * 1.42,
      zm = side * 1.02;
    g.boxMM([X(L.barrelBack), y - 0.012, zi], [X(L.sbFront + 0.15), y + 0.012, zo], 0.004);
    g.boxMM([X(L.cabFront), y - 0.012, zm], [X(L.barrelBack), y + 0.012, zo], 0.004);
    g.boxMM([X(L.cabFront), y - 0.09, zo - side * 0.012 - 0.006], [X(L.sbFront + 0.15), y + 0.012, zo + 0.006], 0.003);
    for (let s = L.sbFront + 0.5; s < L.cabFront - 0.1; s += 1.2) {
      g.beam([X(s), y - 0.035, side * 0.7], [X(s), y - 0.035, side * 1.4], 0.04, 0.04, 0.005);
      if (s < L.barrelBack) {
        g.beam([X(s), 1.72, side * 0.62], [X(s), y - 0.04, side * 1.3], 0.035, 0.03, 0.005);
        if (s > L.cyl + 0.7) g.boxMM([X(s) - 0.03, 1.1, side * 0.58], [X(s) + 0.03, y - 0.02, side * 0.64], 0.005);
        else g.boxMM([X(s) - 0.03, 1.1, side * 0.58], [X(s) + 0.03, y - 0.02, side * 0.64], 0.005);
      } else g.beam([X(s), 1.8, side * 1.02], [X(s), y - 0.04, side * 1.38], 0.035, 0.03, 0.005);
    }
  }
  g.mat[2] = 0;
  g.tint([1, 1, 1]);
}

function handrails(g) {
  const L = LOCO;
  g.m(MAT.STEEL, 1);
  g.tint(0.55, 0.55, 0.55);
  g.mat[2] = TAG.rail;
  const y = 3.28,
    z = 1.09;
  for (const side of [1, -1]) {
    const pts = [];
    //
    //
    const zb = Math.sqrt(L.smokeboxR ** 2 - (y - L.boilerY) ** 2);
    const path = [
      [X(L.sbFront) - 0.2, y, side * (zb - 0.01)],
      [X(L.sbFront) - 0.2, y, side * z],
      [X(L.cabFront) + 0.05, y, side * z],
    ];
    g.pipe(path, 0.017, 0.06, 8);
    g.push(xfAlongY([0, y - L.boilerY, side * zb], [X(L.sbFront) - 0.2, y, side * (zb - 0.005)]));
    g.cyl(0.035, 0, 0.02, 12);
    g.pop();
    //
    for (let s = L.sbFront + 0.4; s < L.cabFront; s += 1.05) {
      const r = barrelR(s);
      const zb = s > L.barrelBack ? 1.01 : Math.sqrt(Math.max(r * r - (y - L.boilerY) ** 2, 0));
      g.rod([X(s), y, side * z], [X(s), y, side * (zb - 0.01)], 0.012, 6);
      g.push(xfT(X(s), y, side * z));
      g.lathe(
        [
          [0.0, -0.03],
          [0.03, 0],
          [0, 0.03],
        ],
        8,
      );
      g.pop();
    }
  }
  g.mat[2] = 0;
  g.tint([1, 1, 1]);
}

function piping(g) {
  plumbing(g);
  underBoard(g);
  airPump(g, X(LOCO.pump), side1(), 1.25);
  H.compressor(g);
  H.coolingBank(g, 1);
  H.coolingBank(g, -1, { s0: 7.5, s1: 9.9, y0: 1.62, y1: 2.1, z: 1.44, n: 7 });
  H.brakeGear(g);
  g.mat[2] = 0;
  g.tint([1, 1, 1]);
}
function side1() {
  return -1;
}

function airPump(g, x, side, y0) {
  const z = side * 1.3;
  g.m(MAT.PAINT, 1);
  g.tint(0.1, 0.1, 0.1);
  //
  g.boxMM([x - 0.25, y0 + 0.3, side * 0.95], [x + 0.25, y0 + 0.4, z], 0.01);
  g.push(xfT(x, y0, z));
  //
  const prof = [];
  g.lathe(
    [
      [0, 0],
      [0.17, 0, 1],
      [0.17, 0.05, 1],
      [0.15, 0.06],
    ],
    24,
  );
  for (let i = 0; i < 9; i++) {
    const y = 0.08 + i * 0.045;
    g.lathe(
      [
        [0.15, y],
        [0.19, y + 0.005, 1],
        [0.19, y + 0.02, 1],
        [0.15, y + 0.025],
      ],
      24,
    );
  }
  g.lathe(
    [
      [0.15, 0.06],
      [0.15, 0.5],
    ],
    24,
  );
  g.lathe(
    [
      [0.15, 0.5, 1],
      [0.17, 0.52, 1],
      [0.17, 0.56, 1],
      [0.08, 0.58, 1],
      [0.08, 0.75, 1],
      [0.14, 0.77, 1],
      [0.14, 1.15, 1],
      [0.12, 1.18, 1],
      [0, 1.2],
    ],
    24,
  );
  g.m(MAT.BRASS, 1);
  g.push(xfT(0, 1.2, 0));
  g.cyl(0.03, 0, 0.08, 8);
  g.pop();
  g.pop();
  g.tint([1, 1, 1]);
}

//
function pilot(g) {
  const L = LOCO;
  frontEnd(g);
  //
  retire(g, () => {
    for (const s of [-1, 1]) {
      g.m(MAT.PAINT, 0);
      g.tint(0.1, 0.1, 0.1);
      g.push(xfT(X(L.sbFront) - 0.25, L.boilerY + 0.55, s * 0.85));
      g.boxMM([-0.1, -0.12, -0.08], [0.1, 0.12, 0.08], 0.02);
      g.m(MAT.LAMP, 2);
      g.push(xfT(0.1, 0, 0));
      g.push(xfRZ(-Math.PI / 2));
      g.cyl(0.05, 0, 0.01, 12);
      g.pop();
      g.pop();
      g.pop();
    }
  });
  g.tint([1, 1, 1]);
}

//
export function leadTruckFrame(g) {
  const L = LOCO;
  //
  g.m(MAT.PAINT, 1);
  g.tint(0.1, 0.1, 0.1);
  const arm = L.truckArm || 1.9;
  for (const s of [-1, 1]) {
    g.beam([0, 0.62, s * 0.3], [arm, 0.55, s * 0.52], 0.08, 0.14, 0.01);
    //
    g.boxMM([arm - 0.15, L.Rl - 0.15, s * 0.52 - 0.08], [arm + 0.15, L.Rl + 0.15, s * 0.52 + 0.08], 0.01);
    g.push(xfT(arm, L.Rl + 0.25, s * 0.52));
    leafSpring(g, 0.8, 8, { camber: 0.05, w: 0.1, t: 0.012 });
    g.pop();
  }
  g.boxMM([arm - 0.1, 0.5, -0.55], [arm + 0.1, 0.62, 0.55], 0.01);
  g.boxMM([-0.15, 0.55, -0.35], [0.15, 0.7, 0.35], 0.01);
  g.cyl(0.08, 0.5, 0.75, 12);
  g.tint([1, 1, 1]);
}

//
function motionStatics(g, gear) {
  const L = LOCO;
  const mx = X(L.main); //
  for (const side of [1, -1]) {
    const z = side * L.zMain;
    //
    const cyA = L.R,
      gd = L.guide;
    const xFront = X(L.cyl + L.cylLen / 2) - 0.05,
      xBack = mx + gear.xb - 0.38;
    for (const sy of [-1, 1]) {
      g.m(MAT.STEEL, 2);
      g.mat[2] = TAG.slide;
      g.boxMM([xBack, cyA + sy * gd, z - 0.075], [xFront, cyA + sy * (gd + 0.05), z + 0.09], 0.008);
      //
      g.m(MAT.STEEL, 3);
      g.mat[2] = TAG.guide;
      const zi = z - side * 0.075,
        zo = z + side * (sy > 0 ? 0.085 : 0.07),
        dp = sy > 0 ? 0.13 : 0.1;
      g.boxMM([xBack, cyA + sy * (gd + 0.045), zi], [xFront, cyA + sy * (gd + dp), zo], 0.014);
      if (g.lod === 0) {
        g.m(MAT.STEEL, 1);
        for (let x = xBack + 0.12; x < xFront - 0.05; x += 0.3)
          bolt(g, [x, cyA + sy * (gd + 0.04 + dp / 2 - 0.02), zo], [0, 0, side], 0.022);
      }
      g.mat[2] = 0;
    }
    //
    g.m(MAT.PAINT, 1);
    g.tint(0.1, 0.1, 0.1);
    retire(g, () => {
      g.with(xfS(1, 1, side), () =>
        g.extrude(
          hull2(
            [
              [xBack - 0.06, cyA + 0.19, 0.07],
              [xBack - 0.06, cyA + 0.6, 0.09],
              [xBack - 0.2, cyA + 0.62, 0.06],
            ],
            g.lod ? 8 : 16,
          ),
          1.02,
          1.16,
          0.02,
          { crease: 40 },
        ),
      );
    });
    g.boxMM([xBack - 0.13, cyA - gd - 0.13, z - 0.07], [xBack + 0.01, cyA - 0.17, z + 0.07], 0.01);
    g.boxMM([xBack - 0.13, cyA - gd - 0.13, z + side * 0.085], [xBack + 0.01, cyA + 0.3, z + side * 0.125], 0.008);
    g.boxMM([xBack - 0.13, cyA - gd - 0.13, z], [xBack + 0.01, cyA - gd - 0.08, z + side * 0.12], 0.006);
    g.boxMM([xBack - 0.14, cyA + 0.54, side * 0.6], [xBack + 0.02, cyA + 0.7, side * 1.12], 0.03);
    if (g.lod < 2) g.boxMM([xBack - 0.17, cyA + 0.5, side * 0.6], [xBack + 0.05, cyA + 0.74, side * 0.66], 0.012);
    g.m(MAT.IRON, 0);
    for (const dy of [-0.26, -0.12, 0.12, 0.26])
      for (const dx of [-0.095, -0.03]) bolt(g, [xBack + dx, cyA + dy, z + side * 0.125], [0, 0, side], 0.02);
    g.m(MAT.PAINT, 1);
    //
    const tx = mx + gear.T[0],
      ty = cyA + gear.T[1];
    g.with(xfMul(xfT(tx, ty, 0), xfS(1, 1, side)), () =>
      latheZ(
        g,
        [
          [0.16, 0.62, 1],
          [0.16, 0.7, 1],
          [0.12, 0.74],
          [0.1, L.zLink - 0.14],
          [0.13, L.zLink - 0.12, 1],
          [0.13, L.zLink - 0.07, 1],
          [0, L.zLink - 0.07],
        ],
        20,
      ),
    );
    g.boxMM([tx - 0.09, ty - 0.05, side * 0.58], [tx + 0.09, L.runY - 0.02, side * 0.66], 0.01);
    //
    const wx = mx + gear.W[0],
      wy = cyA + gear.W[1];
    g.with(xfS(1, 1, side), () =>
      g.extrude(
        hull2(
          [
            [wx, wy, 0.1],
            [wx, wy + 0.12, 0.12],
          ],
          16,
        ),
        0.9,
        1.06,
        0.015,
        { crease: 40 },
      ),
    );
    g.boxMM([wx - 0.13, wy, side * 0.93], [wx + 0.13, L.runY, side * 1.03], 0.01);
    //
    retire(g, () => {
      g.push(xfT(0, 0, side * 1.0));
      g.extrude(
        [
          [tx - 0.16, ty + 0.02],
          [tx - 0.08, ty - 0.14],
          [tx + 0.12, ty - 0.12],
          [xBack - 0.1, cyA + 0.52],
          [xBack, cyA + 0.52],
          [xBack, cyA + 0.72],
          [wx + 0.16, wy - 0.1],
          [wx + 0.25, L.runY],
          [tx - 0.55, L.runY],
          [tx - 0.2, ty + 0.2],
        ],
        -0.035,
        0.035,
        0.01,
      );
      //
      const gy = cyA + 0.95,
        gx0 = tx - 0.7,
        gx1 = xBack + 0.9;
      g.extrude(
        hull2(
          [
            [gx0 + 0.08, gy + 0.03, 0.09],
            [gx0 + 0.3, gy + 0.02, 0.15],
            [xBack, gy + 0.02, 0.2],
            [gx1 - 0.12, gy + 0.1, 0.14],
            [gx1 - 0.14, gy - 0.02, 0.13],
          ],
          g.lod ? 8 : 20,
        ),
        -0.04,
        0.04,
        0.012,
        { crease: 40 },
      );
      g.boxMM([gx1 - 0.12, gy + 0.2, -0.045], [gx1 - 0.0, L.runY, 0.045], 0.008);
      if (g.lod < 2) {
        for (const o of [0, 0.22])
          g.boxMM([gx0 + 0.25, gy - 0.11 + o, -0.075], [gx1 - 0.1, gy - 0.06 + o, 0.075], 0.012);
        for (let k = 0; k < 5; k++) {
          const rx = lerp(gx0 + 0.3, gx1 - 0.1, (k + 0.5) / 5);
          g.boxMM([rx - 0.018, gy - 0.08, -0.065], [rx + 0.018, gy + 0.13, 0.065], 0.006);
        }
        g.m(MAT.IRON, 0);
        for (let k = 0; k < 6; k++)
          bolt(g, [lerp(gx0 + 0.3, gx1 - 0.1, k / 5), gy + 0.02, 0.04 * side], [0, 0, side], 0.026);
      }
      g.m(MAT.IRON, 0);
      if (g.lod === 0)
        for (let k = 0; k < 5; k++)
          bolt(g, [lerp(tx - 0.3, wx, k / 4), L.runY - 0.08, 0.035 * side], [0, 0, side], 0.022);
      g.m(MAT.PAINT, 1);
      g.pop();
    });
    //
    g.m(MAT.IRON, 0);
    const vx = mx + gear.vmid + 0.25;
    g.boxMM(
      [vx - 0.05, cyA + gear.zv - 0.07, side * (L.zLink - 0.05)],
      [vx + 0.05, cyA + gear.zv + 0.07, side * (L.zLink + 0.05)],
      0.01,
    );
    g.boxMM(
      [vx - 0.04, cyA + gear.zv - 0.16, side * (L.zLink - 0.03)],
      [X(L.cyl + L.cylLen / 2) - 0.0, cyA + gear.zv - 0.07, side * (L.zLink + 0.03)],
      0.008,
    );
    g.boxMM([vx - 0.05, cyA + gear.zv - 0.12, side * 1.0], [vx + 0.05, cyA + gear.zv - 0.08, side * L.zLink], 0.005);
  }
  //
  g.m(MAT.STEEL, 1);
  const wx = mx + gear.W[0],
    wy = L.R + gear.W[1];
  g.rod([wx, wy, -L.zLink], [wx, wy, L.zLink], 0.04, 10);
  //
  g.tint([1, 1, 1]);
}

//
export function buildLocoBody(g, gear) {
  frames(g);
  cylinders(g);
  boiler(g);
  topFittings(g);
  cab(g);
  runningBoards(g);
  handrails(g);
  piping(g);
  pilot(g);
  motionStatics(g, gear);
  rearEnd(g);
  trailingRear(g);
  mikadoDetail(g, gear);
}

function rearEnd(g) {
  const L = LOCO;
  //
  g.m(MAT.PAINT, 1);
  g.tint(0.1, 0.1, 0.1);
  g.boxMM([X(L.frameBack), 0.78, -1.0], [X(L.frameBack) + 0.3, 1.5, 1.0], 0.015);
  g.m(MAT.IRON, 0);
  g.boxMM([X(L.frameBack) - 0.35, 1.68, -0.6], [X(L.cabBack) + 0.1, 1.72, 0.6], 0.005);
  g.tint([1, 1, 1]);
}

export { cabWindows };
