//
//
//
//
import { buildFlat } from '../../model/cars/flat.js';
import {
  repaint,
  gain,
  desat,
  line,
  tag,
  ties,
  blocks,
  piece,
  K,
  MOVE,
  C,
  S,
  L,
  B,
  at,
  rot,
  begin,
  end,
  latheAt,
  latheZ,
  latheX,
  latheY,
  cylZ,
  cylX,
  cylY,
  rod,
  torus,
  rivet,
  rivets,
  rivetRing,
  bolt,
  nutSq,
  chain,
  tieDown,
  tail,
  strap,
  timber,
  chock,
  skid,
  crate,
  keg,
  ropeCoil,
  decal,
  sideDecal,
  endDecal,
  moving,
  PI,
  TAU,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  lerp,
  lerp3,
  shade,
  mixc,
  rng,
  xfT,
  xfRZ,
  xfRX,
  xfRY,
  xfMul,
  xfS,
  xfAlongX,
  xfAlongY,
  xfBasis,
  roundPath,
  sagPath,
  extrudeX,
  extrudeY,
  hash,
  noise2,
  sheet,
  hull2,
  clamp,
  sat,
  sstep,
  fbm,
  weather,
  fine,
} from './loads-kit.js';
import { iron, flywheel, gear, winding, handwheel, gauge, flange, bearing, spoke } from './loads-mach.js';
import { oil, oilAt, plateX, patchZ, wheelWear, OIL, SOOT } from './loads-wear.js';
import { rearCover } from './loads-cover.js';
import { cradle, strapX, baulk, prismZ, prismX, tangentChock, strutX, strapZ, stackZ, wedge } from './loads-block.js';

const F = 1.27;
//
//
//
const WHEEL = [0.105, 0.14, 0.195],
  TREAD = [0.42, 0.46, 0.52],
  GRN = [0.22, 0.36, 0.345],
  CYL = [0.275, 0.395, 0.365],
  JACKET = [0.8, 0.79, 0.765];
const R1 = (g, k = 1) => S(g, K.PAINT, shade(WHEEL, k), 0.3); //
const G1 = (g, k = 1) => S(g, K.PAINT, shade(GRN, k), 0.4); //
const E1 = (g, k = 1) => S(g, K.GLOSS, shade(CYL, k), 1.0); //
const J1 = (g, k = 1) => S(g, K.PAINT, shade(JACKET, k), 0.5); //
const D1 = (g, k = 1) => S(g, K.PAINT, shade(GRN, k), 0.4); //
const BAND = (g) => S(g, K.PAINT, [0.13, 0.135, 0.145], 0.5);
const FR = (g, k = 1) => S(g, K.PAINT, shade([0.15, 0.155, 0.165], k), 0.6);
const DARK = (g, k = 1) => S(g, K.PAINT, shade([0.15, 0.155, 0.165], k), 0.6);
const gold = (g, k = 1) => S(g, K.METAL, shade([0.46, 0.4, 0.31], k), 1.0); //
const bright = (g, k = 1) => S(g, K.METAL, shade([0.38, 0.385, 0.39], k), 1.0); //
const cast = (g, k = 1) => S(g, K.PAINT, shade([0.24, 0.25, 0.265], k), 0.5); //

//
const X0 = -7.98,
  X1 = -0.55;
const YB = F + 0.14,
  TOP = YB + 0.32,
  BW = 1.08;
const BX0 = -3.95,
  BX1 = -0.8,
  BY = 2.9,
  BR = 0.92; //
const CX = -4.55,
  CY = 3.0,
  RF = 1.35,
  WZ = 1.29; //
const EZ = 1.17,
  EY = 2.5,
  ER = 0.34,
  EX0 = -2.5,
  EX1 = -1.22; //
const CR1 = -0.1,
  CR2 = -0.6;
const DX0 = -7.66,
  DX1 = -5.02,
  DY = 2.92,
  DR = 0.88,
  DF = 1.06; //

function bandX(g, y, z, r, x, w, t = 0.012, segs = 48) {
  if (g.lod >= 1) {
    latheX(
      g,
      0,
      y,
      z,
      [
        [r + t, x - w / 2],
        [r + t, x + w / 2],
      ],
      segs,
    );
    return;
  }
  latheX(
    g,
    0,
    y,
    z,
    [
      [r - 0.005, x - w / 2],
      [r + t, x - w / 2 + 0.008, 1, 1],
      [r + t, x + w / 2 - 0.008, 1, 1],
      [r - 0.005, x + w / 2],
    ],
    segs,
  );
}
const onX = (y, z, r, x, a) => [x, y + Math.cos(a) * r, z + Math.sin(a) * r]; //
const ext = (g, poly, z0, z1, b = 0.02) => g.extrude(poly, Math.min(z0, z1), Math.max(z0, z1), b);

function skids(g, R) {
  for (const z of [-0.85, 0.85]) skid(g, R, X0, X1, F, z, 0.32, 0.14, C.timber);
}

function frameBed(g) {
  const lod = g.lod;
  for (const s of [-1, 1]) {
    const z = s * BW;
    FR(g);
    B(g, X0, YB, z - s * 0.22, X1, TOP, z, 0.02);
    if (lod < 2) {
      FR(g, 1.2);
      B(g, X0 - 0.02, YB, z - s * 0.26, X1 + 0.02, YB + 0.06, z + s * 0.05, 0.012);
      B(g, X0 - 0.02, TOP - 0.06, z - s * 0.26, X1 + 0.02, TOP, z + s * 0.05, 0.012);
      for (let x = X0 + 0.08; x < X1; x += 0.81)
        B(g, x - 0.04, YB + 0.06, z, x + 0.04, TOP - 0.06, z + s * 0.035, 0.008);
      FR(g, 1.6);
      rivets(g, [X0 + 0.2, TOP - 0.1, z], [X1 - 0.1, TOP - 0.1, z], [0, 0, s], 0.13, 0.017);
      rivets(g, [X0 + 0.2, YB + 0.1, z], [X1 - 0.1, YB + 0.1, z], [0, 0, s], 0.13, 0.017);
    }
  }
  FR(g, 0.9);
  for (const x of [X0 + 0.1, -6.3, CX, -3.3, -2.0, X1 - 0.1])
    B(g, x - 0.1, YB + 0.04, -BW + 0.2, x + 0.1, TOP - 0.02, BW - 0.2, 0.015);
  S(g, K.IRON, [0.2, 0.2, 0.2], 0.4);
  B(g, X0 + 0.1, TOP - 0.05, -BW + 0.2, X1 - 0.1, TOP, BW - 0.2, 0);
}

/*                                                                                                                       */
function sootAt(x, y, z) {
  const up = (y - BY) / BR,
    sm = BX1 - 0.5,
    a = z * 1.2;
  const n = fbm(x * 1.1 + 4, a * 1.3 + y * 0.7),
    run = noise2(x * 5 + 3, z > 0 ? 1.5 : 7.5);
  const back = sstep(sm - 2.6, sm - 0.2, x + (n - 0.5) * 0.8);
  const edge = 0.72 - 0.3 * back + (n - 0.5) * 0.3 - 0.28 * sstep(0.6, 0.85, run) * (0.4 + 0.6 * back);
  return sat(sstep(edge - 0.15, edge + 0.4, up) * (0.3 + 0.35 * back)); //
}
/*                                                                                    */
function jacketCol(c, x, y, z) {
  const up = (y - BY) / BR,
    n2 = fbm(x * 2.3 - 7, z * 2 + y);
  c = mixc(c, [0.62, 0.59, 0.55], sstep(0.5, 0.75, n2) * 0.3);
  c = mixc(c, SOOT, sootAt(x, y, z));
  return mixc(c, [0.36, 0.35, 0.34], sstep(-0.5, -1.2, up) * 0.4);
}
const jacketWear = (g, v0) => repaint(g, v0, jacketCol);

function boiler(g, D) {
  const lod = g.lod,
    sg = 56,
    r = BR,
    sm = BX1 - 0.5,
    fx1 = BX0 + 1.0;
  //
  const jv = g.nv;
  J1(g, 0.95);
  {
    const sec = [
      [-r - 0.04, TOP - 0.01],
      [r + 0.04, TOP - 0.01],
    ];
    const n = L(g, 20, 14, 10);
    for (let i = 0; i <= n; i++) {
      const a = PI / 2 - (i / n) * PI;
      sec.push([Math.sin(a) * (r + 0.04), BY + Math.cos(a) * (r + 0.04)]);
    }
    extrudeX(g, sec, BX0, fx1, 0.03);
  }
  //
  const nc = 3,
    cuts = Array.from({ length: nc + 1 }, (_, i) => lerp(fx1, sm, i / nc));
  for (let i = 0; i < nc; i++) {
    J1(g, [1.08, 1.1, 1.08][i]);
    const rr = r + (i % 2 ? 0.014 : 0);
    latheX(
      g,
      0,
      BY,
      0,
      fine(
        g,
        lod
          ? [
              [rr, cuts[i]],
              [rr, cuts[i + 1]],
            ]
          : [
              [rr - 0.02, cuts[i]],
              [rr, cuts[i] + 0.006, 1],
              [rr, cuts[i + 1] - 0.006, 1],
              [rr - 0.02, cuts[i + 1]],
            ],
        0.2,
        true,
      ),
      sg,
      { swapUV: true },
    );
  }
  jacketWear(g, jv);
  //
  plateX(
    g,
    BY,
    0,
    r + 0.046,
    BX0 + 0.03,
    fx1 - 0.03,
    -1.3,
    1.3,
    (u, v, x, a) => {
      const p = onX(BY, 0, r, x, a);
      return jacketCol(shade(JACKET, 0.95), p[0], p[1], p[2]);
    },
    { wear: 0.5, nu: L(g, 5, 3, 2), nv: L(g, 14, 10, 6) },
  );
  //
  DARK(g, 1.1);
  latheX(
    g,
    0,
    BY,
    0,
    lod === 2
      ? [
          [r + 0.03, sm],
          [r + 0.03, BX1, 1],
          [0, BX1 + 0.12],
        ]
      : [
          [r, sm],
          [r + 0.03, sm + 0.01, 1],
          [r + 0.03, BX1 - 0.03, 1, 1],
          [r + 0.05, BX1 - 0.02, 1],
          [r + 0.05, BX1 + 0.03, 1, 1],
          [r - 0.06, BX1 + 0.03, 1],
          [r - 0.1, BX1 + 0.05],
          [r * 0.6, BX1 + 0.12],
          [0.2, BX1 + 0.16],
          [0, BX1 + 0.17],
        ],
    sg,
  );
  if (lod === 2) {
    cast(g);
    latheX(
      g,
      0,
      BY,
      0,
      [
        [r + 0.056, BX1 - 0.025],
        [r + 0.056, BX1 + 0.036, 1],
        [r - 0.04, BX1 + 0.037],
      ],
      sg,
    );
    cast(g, 0.9);
    for (const k of [-1, 1])
      g.face(
        [BX1 + 0.13, BY + k * 0.38 - 0.035, -0.78],
        [BX1 + 0.13, BY + k * 0.38 - 0.035, 0.35],
        [BX1 + 0.13, BY + k * 0.38 + 0.035, 0.35],
        [BX1 + 0.13, BY + k * 0.38 + 0.035, -0.78],
        [1, 0, 0],
      );
  }
  if (lod < 2) {
    cast(g);
    latheX(
      g,
      0,
      BY,
      0,
      [
        [r + 0.056, BX1 - 0.025],
        [r + 0.056, BX1 + 0.036, 1],
        [r - 0.02, BX1 + 0.037],
      ],
      sg,
    );
    DARK(g, 1.6);
    cylX(g, BY, 0, 0.07, BX1 + 0.14, BX1 + 0.22, 12, 0.01);
    cast(g, 0.9);
    for (const k of [-1, 1])
      B(g, BX1 + 0.07, BY + k * 0.38 - 0.035, -0.78, BX1 + 0.12, BY + k * 0.38 + 0.035, 0.35, 0.008);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      bolt(g, [BX1 + 0.04, BY + Math.cos(a) * (r - 0.08), Math.sin(a) * (r - 0.08)], [1, 0, 0], 0.03);
    }
    DARK(g, 1.7);
    rivetRing(g, [sm + 0.08, BY, 0], [1, 0, 0], r + 0.03, 48, 0.018);
  }
  //
  FR(g, 1.15);
  B(g, fx1, TOP - 0.01, -0.72, BX1 - 0.06, BY - 0.45, 0.72, 0.03);
  if (lod < 2) {
    FR(g, 1.5);
    for (const s of [-1, 1]) {
      rivets(g, [fx1 + 0.1, TOP + 0.1, s * 0.72], [BX1 - 0.15, TOP + 0.1, s * 0.72], [0, 0, s], 0.12, 0.016);
      for (let x = fx1 + 0.3; x < BX1 - 0.2; x += 0.5)
        B(g, x - 0.03, TOP, s * 0.72, x + 0.03, BY - 0.6, s * 0.75, 0.005);
    }
  }
  //
  BAND(g);
  for (const x of [BX0 + 0.07, fx1]) bandX(g, BY, 0, r + 0.045, x, 0.1, 0.014, sg);
  for (const x of [cuts[1], cuts[2], sm - 0.03]) bandX(g, BY, 0, r + 0.014, x, 0.1, 0.014, sg);
  if (lod < 2)
    for (const x of [BX0 + 0.07, fx1 - 0.04])
      for (const s of [-1, 1]) B(g, x - 0.04, TOP, s * (r + 0.04), x + 0.04, BY, s * (r + 0.058), 0);
  //
  if (lod < 2) {
    for (let i = 0; i < nc; i++)
      for (const s of [-1, 1]) {
        const a = s * [1.25, 0.62, 1.2][i],
          rr = r + (i % 2 ? 0.014 : 0);
        S(g, K.PAINT, jacketCol(shade(JACKET, 0.9), ...onX(BY, 0, rr, (cuts[i] + cuts[i + 1]) / 2, a)), 0.5);
        g.push(xfMul(xfT(0, BY, 0), xfRX(a)));
        B(g, cuts[i] + 0.05, rr - 0.01, -0.07, cuts[i + 1] - 0.05, rr + 0.012, 0.07, 0.004);
        g.pop();
        for (const o of [-0.045, 0.045])
          rivets(
            g,
            onX(BY, 0, rr + 0.012, cuts[i] + 0.1, a + o),
            onX(BY, 0, rr + 0.012, cuts[i + 1] - 0.1, a + o),
            [0, Math.cos(a), Math.sin(a)],
            0.085,
            0.017,
          );
      }
    J1(g, 0.85);
    for (const x of cuts)
      for (const o of [-0.085, 0.085])
        if (x + o > fx1 && x + o < sm) rivetRing(g, [x + o, BY, 0], [1, 0, 0], r + 0.012, 52, 0.017);
    for (const s of [-1, 1])
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < 6; j++)
          rivet(g, [BX0 + 0.18 + i * 0.13, TOP + 0.14 + j * 0.17, s * (r + 0.04)], [0, 0, s], 0.02);
  }
  //
  const sx = BX1 - 0.31,
    st = 4.38,
    sb = BY + r - 0.1;
  DARK(g, 1.15);
  latheY(
    g,
    sx,
    0,
    0,
    lod === 2
      ? [
          [0.34, sb],
          [0.25, sb + 0.25],
          [0.26, st - 0.12],
          [0.32, st],
          [0, st],
        ]
      : [
          [0.4, sb],
          [0.32, sb + 0.15],
          [0.26, sb + 0.27],
          [0.255, st - 0.16],
          [0.29, st - 0.1],
          [0.32, st - 0.06],
          [0.32, st, 1, 1],
          [0.26, st, 1],
          [0.22, st - 0.1],
          [0.21, st - 0.4],
        ],
    32,
  );
  if (lod < 2) {
    S(g, K.COAL, [0.1, 0.1, 0.1]);
    latheY(
      g,
      sx,
      0,
      0,
      [
        [0.22, st - 0.35],
        [0, st - 0.35],
      ],
      16,
    );
  }
  //
  const dx = -2.4,
    db = BY + r - 0.12,
    dk = 0.68,
    dome = (pr) => pr.map((p) => [p[0] * dk, p[1] * dk + 0.06, ...p.slice(2)]);
  S(g, K.PAINT, [0.52, 0.52, 0.515], 0.6);
  latheY(
    g,
    dx,
    db,
    0,
    dome(
      lod === 2
        ? [
            [0.44, -0.08],
            [0.37, 0.2],
            [0.37, 0.44],
            [0.2, 0.6],
            [0, 0.62],
          ]
        : [
            [0.54, -0.08],
            [0.43, 0.14],
            [0.38, 0.24],
            [0.37, 0.42],
            [0.35, 0.5],
            [0.28, 0.58],
            [0.15, 0.63],
            [0, 0.64],
          ],
    ),
    40,
  );
  if (lod < 2) {
    S(g, K.PAINT, [0.3, 0.305, 0.31], 0.6);
    latheY(
      g,
      dx,
      db,
      0,
      dome([
        [0.375, 0.26],
        [0.39, 0.27],
        [0.39, 0.31],
        [0.372, 0.32],
      ]),
      40,
    );
    rivetRing(g, [dx, db + 0.06 + 0.29 * dk, 0], [0, 1, 0], 0.39 * dk, 20, 0.012);
  }
  //
  S(g, K.PAINT, [0.26, 0.265, 0.27], 0.6);
  latheY(
    g,
    -1.72,
    db + 0.04,
    0,
    [
      [0.24, 0],
      [0.2, 0.12, 1],
      [0.24, 0.13, 1],
      [0.24, 0.18, 1],
      [0.16, 0.22],
      [0, 0.24],
    ],
    28,
  );
  if (lod < 2) {
    bright(g, 0.8);
    rivetRing(g, [-1.72, db + 0.22, 0], [0, 1, 0], 0.215, 12, 0.02, 1, bolt);
    gold(g);
    for (const z of [-0.17, 0.17])
      latheY(
        g,
        BX0 + 0.4,
        BY + r,
        z,
        [
          [0.1, -0.05],
          [0.1, 0.12, 1],
          [0.13, 0.13],
          [0.13, 0.22],
          [0.07, 0.28, 1],
          [0.06, 0.38],
          [0, 0.41],
        ],
        14,
      );
    for (const s of [-1, 1]) {
      gauge(g, [BX0 - 0.06, BY + 0.5, s * 0.42], [-1, 0, 0], 0.15);
      gold(g, 0.9);
      for (const x of [BX0 + 0.25, fx1 - 0.2]) cylZ(g, x, TOP + 0.1, 0.05, s * (r + 0.04), s * (r + 0.09), 6, 0);
    }
  }
}

/*                                                            */
function engine(g, s) {
  const lod = g.lod,
    z = s * EZ,
    r = ER,
    xm = (EX0 + EX1) / 2,
    rz = z;
  E1(g, 0.8);
  extrudeX(
    g,
    [
      [s * 0.6, TOP - 0.01],
      [s * (EZ + 0.22), TOP - 0.01],
      [s * (EZ + 0.14), EY - r * 0.6],
      [s * (EZ - 0.2), EY],
      [s * 0.6, EY + 0.2],
    ],
    EX0 + 0.12,
    EX1 - 0.12,
    0.02,
  );
  if (lod < 2) B(g, EX0 + 0.05, TOP, s * 0.7, EX1 - 0.05, TOP + 0.07, s * (EZ + 0.25), 0.012);
  //
  const src = [
    [EX0 + 0.05, EY - 0.12, z + s * 0.2, 0.32, 0.8, 0.8],
    [EX1 - 0.25, EY - 0.36, z + s * 0.25, 0.22, 0.5, 0.65],
  ];
  {
    const sad = shade(CYL, 0.8),
      zo = (y) => s * (lerp(EZ + 0.22, EZ + 0.14, (y - TOP) / (EY - r * 0.6 - TOP)) + 0.006);
    const b = patchZ(
      g,
      EX0 + 0.14,
      EX1 - 0.14,
      TOP + 0.07,
      EY - r * 0.6,
      0,
      s,
      (u, v, x, y) => mixc(mixc(sad, [0.2, 0.2, 0.19], (1 - v) * 0.3), OIL, oilAt(src, x, y, z + s * 0.2) * 0.7),
      { kind: K.GLOSS, wear: 1.0, nu: L(g, 10, 6, 4), nv: L(g, 5, 4, 2) },
    );
    for (let i = b; i < g.nv; i++) {
      g.P[i * 3 + 2] = zo(g.P[i * 3 + 1]);
      g.N[i * 3 + 1] = 0.14;
    }
  }
  const cv0 = g.nv;
  E1(g, 1.1);
  latheX(
    g,
    0,
    EY,
    z,
    fine(
      g,
      [
        [r, EX0 + 0.08],
        [r, EX1 - 0.08],
      ],
      0.16,
      true,
    ),
    40,
    { swapUV: true },
  );
  for (const k of [-1, 1]) {
    g.push(xfMul(xfT(k > 0 ? EX1 : EX0, EY, z), xfRZ((-k * PI) / 2)));
    E1(g, 0.9);
    if (lod === 2) {
      g.lathe(
        [
          [r + 0.04, -0.1],
          [r + 0.04, 0, 1],
          [r * 0.84, 0],
        ],
        32,
      );
      E1(g, 0.8);
      g.lathe(
        [
          [r * 0.84, 0],
          [0, 0.09],
        ],
        32,
      );
    } else {
      g.lathe(
        [
          [r, -0.1],
          [r + 0.04, -0.09, 1, 1],
          [r + 0.04, 0, 1, 1],
          [r * 0.86, 0, 1],
        ],
        40,
      );
      E1(g, 0.8);
      g.lathe(
        [
          [r * 0.86, 0],
          [r * 0.8, 0.04],
          [r * 0.5, 0.08],
          [r * 0.25, 0.1],
          [0, 0.105],
        ],
        40,
      );
      bright(g, 0.85);
      rivetRing(g, [0, 0, 0], [0, 1, 0], r * 1.0, 14, 0.024, 1, bolt);
    }
    g.pop();
  }
  BAND(g);
  for (const f of [0.2, 0.8]) bandX(g, EY, z, r, lerp(EX0, EX1, f), 0.055, 0.012, 40);
  //
  const vy = EY + r + 0.08,
    vz = z - s * 0.06,
    vr = 0.17;
  E1(g, 1.0);
  B(g, EX0 + 0.22, EY + r * 0.6, vz - 0.15, EX1 - 0.22, vy, vz + 0.15, 0.02);
  latheX(
    g,
    0,
    vy,
    vz,
    lod === 2
      ? [
          [0, EX0 + 0.12],
          [vr, EX0 + 0.12, 1],
          [vr, EX1 - 0.12, 1],
          [0, EX1 - 0.12],
        ]
      : [
          [0, EX0 + 0.06],
          [vr * 0.7, EX0 + 0.08],
          [vr * 1.15, EX0 + 0.12, 1, 1],
          [vr * 1.15, EX0 + 0.18, 1, 1],
          [vr, EX0 + 0.19, 1],
          [vr, EX1 - 0.19, 1],
          [vr * 1.15, EX1 - 0.18, 1, 1],
          [vr * 1.15, EX1 - 0.12, 1, 1],
          [vr * 0.7, EX1 - 0.08],
          [0, EX1 - 0.06],
        ],
    24,
  );
  BAND(g);
  bandX(g, vy, vz, vr, xm, 0.06, 0.012, 24);
  oil(g, cv0, src);
  //
  S(g, K.PAINT, [0.17, 0.18, 0.195], 0.5);
  const px = -2.36;
  g.pipe(
    [
      [px, BY + r + 0.08, s * 0.2],
      [px, BY + r + 0.08, s * 0.72],
      [px, BY + 0.6, s * 1.06],
      [px, vy + 0.1, vz],
    ],
    0.08,
    0.25,
    14,
    { caps: false },
  );
  if (lod < 2) {
    cast(g, 0.85);
    flange(g, [px, vy + 0.22, vz], [0, 1, 0], 0.085);
    flange(g, [px, BY + r + 0.08, s * 0.46], [0, 0, s], 0.085);
    gold(g);
    latheY(
      g,
      EX1 - 0.32,
      vy + vr - 0.02,
      vz,
      [
        [0.02, 0],
        [0.02, 0.08, 1],
        [0.07, 0.1],
        [0.07, 0.22],
        [0.03, 0.26, 1],
        [0.03, 0.3],
        [0, 0.3],
      ],
      12,
    );
    for (const x of [EX0 + 0.25, EX1 - 0.25]) {
      rod(g, [x, EY - r + 0.05, z + s * 0.2], [x, EY - r - 0.1, z + s * 0.26], 0.02, 6);
    }
  }
  //
  const chx = -2.93;
  tag(g, 'rod', 'piston rod', () => 0, {
    path: [
      [chx, EY, rz],
      [EX0, EY, rz],
    ],
    skip: ['engine'],
    trim: 0,
  });
  const g0 = CX + RF + 0.04,
    g1 = EX0 - 0.16,
    mv0 = g.nv;
  cast(g, 1.1);
  B(g, chx - 0.13, EY - 0.145, rz - 0.1, chx + 0.13, EY + 0.145, rz + 0.1, 0.02);
  if (lod < 2) {
    E1(g, 0.9);
    ext(
      g,
      [
        [chx - 0.12, EY - 0.12],
        [chx + 0.12, EY - 0.12],
        [chx + 0.09, EY + 0.12],
        [chx - 0.09, EY + 0.12],
      ],
      rz + s * 0.1,
      rz + s * 0.16,
      0.01,
    );
  }
  bright(g);
  rod(g, [chx, EY, rz], [EX0, EY, rz], 0.055, 12, false);
  cast(g, 1.0);
  for (const k of [-1, 1]) B(g, g0, EY + k * 0.15, rz - 0.08, g1, EY + k * 0.22, rz + 0.08, 0.01);
  gold(g);
  if (lod < 2)
    latheX(
      g,
      0,
      EY,
      rz,
      [
        [0, EX0 - 0.2],
        [0.1, EX0 - 0.2, 1],
        [0.1, EX0 - 0.16, 1],
        [0.08, EX0 - 0.16, 1],
        [0.14, EX0 - 0.08],
      ],
      16,
    );
  E1(g, 0.9);
  B(g, g1 - 0.03, EY - 0.28, rz - 0.1, g1 + 0.05, EY + 0.28, rz + 0.1, 0.012);
  B(g, g1 - 0.03, TOP - 0.01, rz - 0.1, g1 + 0.05, EY - 0.28, rz + 0.1, 0.012);
  B(g, g0, TOP - 0.01, rz - 0.1, g0 + 0.08, EY - 0.22, rz + 0.1, 0.012);
  B(g, g0, EY - 0.28, rz - s * 0.1, g0 + 0.06, EY + 0.28, rz + s * 0.1, 0.01);
  oil(g, mv0, [
    [chx, EY, rz, 0.3, 0.5, 0.75],
    [g1, EY - 0.2, rz, 0.3, 0.6, 0.9],
    [g0, EY - 0.2, rz, 0.25, 0.6, 0.8],
  ]);
}

function drive(g) {
  const lod = g.lod,
    dv0 = g.nv;
  //
  G1(g, 0.95);
  ext(
    g,
    [
      [DX1 + 0.12, TOP - 0.01],
      [BX0 + 0.02, TOP - 0.01],
      [BX0 + 0.02, CY + 0.1],
      [CX + 0.25, CY + 0.42],
      [CX - 0.25, CY + 0.42],
      [DX1 + 0.12, CY + 0.15],
    ],
    -0.78,
    0.78,
    0.04,
  );
  G1(g, 1.1);
  cylZ(g, CX, CY, 0.5, -0.84, 0.84, 40, 0.03);
  if (lod < 2)
    for (const s of [-1, 1]) {
      bearing(g, CX, CY, s * 0.95, 0.26, 0.3, (g) => G1(g, 1.15));
      G1(g, 1.25);
      for (const x of [CX - 0.3, CX, CX + 0.3]) B(g, x - 0.035, TOP, s * 0.78, x + 0.035, CY - 0.4, s * 0.82, 0.008);
    }
  //
  G1(g);
  latheY(
    g,
    CX,
    CY + 0.4,
    0,
    [
      [0.3, 0],
      [0.28, 0.12, 1],
      [0.2, 0.2],
      [0, 0.22],
    ],
    24,
  );
  cast(g);
  cylZ(g, CX, CY, 0.14, -WZ, WZ, 24);
  const src = [-1, 1].map((s) => [CX, CY - 0.1, s * 1.0, 0.5, 1.1, 0.8]);
  oil(g, dv0, src);
  for (const s of [-1, 1]) {
    //
    G1(g, 0.9);
    ext(
      g,
      [
        [CX - 0.75, TOP - 0.01],
        [CX + 0.75, TOP - 0.01],
        [CX + 0.3, CY - 0.2],
        [CX - 0.3, CY - 0.2],
      ],
      s * 0.78,
      s * 1.1,
      0.03,
    );
    patchZ(
      g,
      CX - 0.72,
      CX + 0.72,
      TOP + 0.02,
      CY - 0.22,
      s * 1.106,
      s,
      (u, v, x, y) => mixc(shade(GRN, 1.0), OIL, oilAt(src, x, y, s) * 0.7),
      { wear: 0.4, inset: (y) => ((y - TOP) / (CY - 0.2 - TOP)) * 0.45 },
    );
    const wv = g.nv;
    tag(g, 'load', 'wheel', () =>
      flywheel(g, CX, CY, s * WZ, RF, s, s > 0 ? CR1 : CR2, {
        paint: (g) => R1(g, L(g, 1.15, 1.12, 1.05)),
        w: 0.24,
        d: 0.34,
        n: 6,
        th: 1.35,
        rim: 0.1,
        rimC: TREAD,
        flat: true,
      }),
    );
    wheelWear(g, wv, CX, CY, RF, s);
  }
}

function hoistDrum(g) {
  const lod = g.lod,
    len = DX1 - DX0,
    xm = (DX0 + DX1) / 2,
    h = len / 2;
  g.push(xfMul(xfT(xm, DY, 0), xfRZ(-PI / 2)));
  const wv = g.nv;
  winding(g, DR, -h, h, 0.09);
  //
  repaint(g, wv, (c, x, y, z) => {
    const u = x - DX0,
      n = noise2(u * 1.3 + 2, y * 1.2 + z);
    return mixc(
      [c[0] * 0.82, c[1] * 0.88, c[2] * 0.96],
      [0.17, 0.17, 0.175],
      sstep(0.6, 0.15, Math.abs(u - 1.75) + (n - 0.5) * 0.5) * 0.4,
    );
  });
  for (const s of [-1, 1]) {
    g.push(s > 0 ? xfT(0, h, 0) : xfMul(xfT(0, -h, 0), xfRX(PI)));
    D1(g);
    const t = 0.11;
    if (lod === 2)
      g.lathe(
        [
          [DR - 0.05, 0],
          [DF, 0, 1],
          [DF, t, 1],
          [0, t],
        ],
        48,
      );
    else {
      g.lathe(
        [
          [DR - 0.1, -0.01],
          [DF - 0.03, 0],
          [DF, 0.02, 1, 1],
          [DF, t, 1, 1],
          [DF - 0.07, t, 1],
          [DF - 0.1, t - 0.04, 1],
          [0.36, t - 0.04, 1],
          [0.3, t + 0.05],
          [0.26, t + 0.1, 1, 1],
          [0, t + 0.1],
        ],
        56,
      );
      for (let i = 0; i < 10; i++) {
        g.push(xfRY((i / 10) * TAU + 0.2));
        g.extrude(
          [
            [0.26, t - 0.05],
            [DF - 0.09, t - 0.05],
            [DF - 0.09, t],
            [0.28, t + 0.08],
          ],
          -0.03,
          0.03,
          0,
        );
        g.pop();
      }
      bright(g, 0.85);
      rivetRing(g, [0, t - 0.04, 0], [0, 1, 0], DF * 0.62, 10, 0.03, 1, bolt);
    }
    D1(g, 1.1);
    g.lathe(
      [
        [DF + 0.008, 0.01],
        [DF + 0.008, t - 0.005],
      ],
      56,
    );
    g.pop();
  }
  //
  D1(g, 0.95);
  g.lathe(
    lod === 2
      ? [
          [DR, -0.04],
          [DR + 0.1, -0.04, 1],
          [DR + 0.1, 0.04, 1],
          [DR, 0.04],
        ]
      : [
          [DR - 0.03, -0.05],
          [DR + 0.1, -0.04, 1, 1],
          [DR + 0.1, 0.04, 1, 1],
          [DR - 0.03, 0.05],
        ],
    56,
  );
  g.pop();
  repaint(
    g,
    wv,
    (c, x, y, z) => {
      const rr = Math.hypot(y - DY, z),
        a = Math.atan2(z, y - DY),
        n = fbm(Math.cos(a) * 1.5 + x * 3, Math.sin(a) * 1.5 + rr);
      return mixc(desat(c, 0.9), OIL, sstep(0.55, 0.3, rr + (n - 0.5) * 0.3) * 0.6);
    },
    [K.PAINT],
  );
  //
  const x = DX0 - 0.2,
    sv = g.nv;
  G1(g);
  extrudeX(
    g,
    [
      [-1.04, TOP - 0.01],
      [-0.5, TOP - 0.01],
      [0, DY - 0.62],
      [0.5, TOP - 0.01],
      [1.04, TOP - 0.01],
      [0.32, DY + 0.05],
      [-0.32, DY + 0.05],
    ],
    x - 0.1,
    x + 0.1,
    0.025,
  );
  cylX(g, DY, 0, 0.32, x - 0.13, x + 0.12, 28, 0.02);
  if (lod < 2) {
    cast(g);
    cylX(g, DY, 0, 0.2, x - 0.18, x - 0.13, 20, 0.015);
    G1(g);
    B(g, x - 0.13, TOP, -1.12, x + 0.13, TOP + 0.08, 1.12, 0.012);
  }
  bright(g);
  cylX(g, DY, 0, 0.14, DX0 - 0.3, DX1 + 0.2, 16);
  //
  for (const s of [-1, 1]) {
    G1(g, 0.85);
    B(g, -7.22, TOP - 0.01, s * 0.55, -5.74, DY - DR + 0.12, s * 0.8, 0.02);
    if (lod < 2) {
      G1(g, 1.15);
      for (let i = 0; i < 4; i++) {
        const xx = lerp(-7.12, -5.84, i / 3);
        B(g, xx - 0.035, TOP, s * 0.8, xx + 0.035, DY - DR + 0.1, s * 0.84, 0.006);
      }
    }
  }
  oil(g, sv, [[x, DY, 0, 0.45, 1.0, 0.8]]);
}

function overPath(g, x, circ) {
  const H = hull2(
    [
      ...circ,
      [-1.47, F - 0.1, 0.01],
      [1.47, F - 0.1, 0.01],
      [-BW - 0.1, TOP + 0.02, 0.03],
      [BW + 0.1, TOP + 0.02, 0.03],
    ],
    L(g, 32, 20, 12),
  );
  let s0 = 0;
  H.forEach((p, i) => {
    if (p[1] < F && p[0] > H[s0][0]) s0 = i;
  });
  const out = [];
  for (let q = 0; q < H.length; q++) {
    const p = H[(s0 + q) % H.length];
    out.push([x, p[1], p[0]]);
    if (q > 2 && p[1] < F) break;
  }
  return out;
}
const ch = (g) => S(g, K.IRON, [0.24, 0.21, 0.19], 0.5);
const DRUMCH = [-6.15, -7.05];
const zOn = (P, y, s) => {
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1],
      b = P[i];
    if (a[2] * s > 0 && b[2] * s > 0 && (a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1])
      return lerp(a[2], b[2], (y - a[1]) / (b[1] - a[1]));
  }
  return s * 1.2;
};
const drumPath = (g, x) => overPath(g, x, [[0, DY, DR + 0.1]]);
function lashings(g, R) {
  for (const x of DRUMCH) {
    ch(g);
    chain(g, drumPath(g, x), 0.19, { up: [1, 0, 0] });
  }
  for (const s of [-1, 1]) {
    //
    const a = [-0.7, F + 0.02, s * 1.36],
      b = [-0.9, BY - 0.25, s * 0.97];
    S(g, K.IRON, C.iron, 0.5);
    B(g, b[0] - 0.06, b[1] - 0.06, s * 0.9, b[0] + 0.06, b[1] + 0.06, s * 0.99, 0.01);
    tieDown(g, a, b, { u: 0.4, size: 0.17, tbL: 0.5, tbR: 0.034 });
    //
    if (g.lod < 2) {
      S(g, K.PAINT, [0.3, 0.26, 0.22], 0.9);
      const x = s > 0 ? DRUMCH[0] : DRUMCH[1],
        P = drumPath(g, x);
      g.beam([x, 1.95, zOn(P, 1.95, s)], [x, 2.3, zOn(P, 2.3, s)], 0.13, 0.11, 0.01, { up: [0, 0, s] });
      rod(
        g,
        ...line(
          g,
          'binder handle',
          [
            [x, 2.0, zOn(P, 2.0, s) + s * 0.07],
            [x + 0.04, 2.7, zOn(P, 2.7, s) + s * 0.09],
          ],
          { trim: 0 },
        ),
        0.03,
        6,
      );
    }
  }
  //
  for (const s of [-1, 1]) {
    const a = [-8.12, F + 0.02, s * 1.36],
      b = [-7.86, 2.45, s * 0.72];
    S(g, K.IRON, C.iron, 0.5);
    B(g, b[0] - 0.06, b[1] - 0.06, s * 0.6, b[0] + 0.06, b[1] + 0.06, s * 0.74, 0.01);
    tieDown(g, a, b, { u: 0.45, size: 0.17, tbL: 0.5, tbR: 0.034 });
  }
}

/*                                                                                                     */
function blocking(g, R) {
  const lod = g.lod,
    T = (a, b, c, d, e, f) => baulk(g, R, a, b, c, d, e, f);
  const ZO = BW + 0.06,
    ZE = 1.4; //
  //
  T(X1 + 0.02, F, -1.3, -0.4, F + 0.24, 1.3);
  T(X1 + 0.02, F + 0.24, -0.75, -0.4, TOP, 0.75);
  T(-8.2, F, -1.2, X0 - 0.02, F + 0.24, 1.2);
  T(-8.2, F + 0.24, -0.8, X0 - 0.02, TOP, 0.8);
  for (const z of [-0.55, 0.55]) {
    strapX(g, z, F + 0.02, TOP - 0.03, -0.4, 1);
    strapX(g, z, F + 0.02, TOP - 0.03, -8.2, -1);
  }
  for (const s of [-1, 1]) {
    //
    T(-0.84, TOP, s * 0.02, -0.6, TOP + 0.1, s * 0.74);
    prismX(g, R, tangentChock(0, BY, BR + 0.06, s, TOP + 0.1, 0.74, 2.3, 1.05, 0.12), -0.84, -0.62);
    wedge(g, R, -0.4, -0.6, TOP, 0.1, s * 0.3, s * 0.55);
    strapX(g, s * 0.66, TOP + 0.02, TOP + 0.36, -0.6, 1);
    //
    T(-1.1, TOP, s * 0.76, -0.98, TOP + 0.12, s * 1.12);
    strutX(g, R, [s * 1.04, TOP + 0.12], [s * 0.86, 2.36], 0.13, -1.1, -0.99);
    //
    {
      //
      T(-3.02, F, s * ZO, -2.42, F + 0.16, s * ZE);
      for (const x of [-2.95, -2.78]) T(x - 0.07, F + 0.16, s * ZO, x + 0.07, F + 0.32, s * ZE);
      T(-3.02, F + 0.32, s * ZO, -2.71, TOP, s * (ZE - 0.02));
      const y = stackZ(g, R, -3.06, -2.71, TOP, 2, 0.17, s * 0.985, s * 1.34, 0.0);
      wedge(g, R, -3.06, -2.73, y, 0.12, s * 0.985, s * 1.3);
      strapZ(g, -2.885, TOP + 0.02, y - 0.02, s * 1.34, s);
    }
    //
    T(-2.4, F, s * (ZO - 0.01), -1.3, F + 0.2, s * ZE);
    T(-2.3, F + 0.2, s * (ZO - 0.01), -1.4, TOP - 0.01, s * (ZE - 0.02));
    strapZ(g, -2.15, F + 0.03, TOP - 0.04, s * ZE, s);
    strapZ(g, -1.55, F + 0.03, TOP - 0.04, s * ZE, s);
    //
    const zw = s * WZ;
    for (const k of [-1, 1]) {
      const X = (d) => CX + k * d;
      T(X(0.5), F, s * (ZO + 0.02), X(1.32), F + 0.16, s * ZE);
      for (const d of [0.72, 1.18]) T(X(d - 0.09), F + 0.16, s * ZO, X(d + 0.09), F + 0.32, s * (ZE + 0.01));
      T(X(0.62), F + 0.32, zw - 0.11, X(1.32), F + 0.46, zw + 0.11);
      const [lo, hi] = cradle(CX, CY, RF + 0.012, k, F + 0.46, 1.32, F + 1.02, 1.0, 0.66, 0.62);
      prismZ(g, R, lo, zw - 0.11, zw + 0.11, 0.85);
      prismZ(g, R, hi, zw - 0.085, zw + 0.085, 1.15);
      if (k < 0) wedge(g, R, X(1.32), X(1.52), F, 0.14, s * (ZO + 0.04), s * (ZE - 0.02));
      strapZ(g, X(1.18), F + 0.02, lo[2][1] - 0.02, s * (ZE + 0.01), s, 0.11);
    }
    //
    for (const [xa, xb] of [
      [-7.62, -7.24],
      [-5.72, -5.34],
    ]) {
      T(xa, TOP, s * 0.3, xb, TOP + 0.2, s * 1.12);
      for (const p of cradle(0, DY, DR + 0.05, s, TOP + 0.2, 1.12, 2.55, 0.95, 0.6, 0.3))
        prismX(g, R, p, xa + 0.02, xb - 0.02);
      strapZ(g, (xa + xb) / 2, TOP + 0.03, TOP + 0.6, s * 1.12, s);
    }
    //
    for (const [xa, xb] of [
      [-7.75, -7.25],
      [-6.85, -6.35],
    ]) {
      T(xa, F, s * (ZO - 0.01), xb, F + 0.18, s * (ZE - 0.02));
      if (lod < 2) {
        S(g, K.IRON, C.iron, 0.6);
        for (const x of [xa + 0.12, xb - 0.12]) B(g, x - 0.03, F + 0.18, s * 1.24, x + 0.03, F + 0.21, s * 1.3, 0);
      }
    }
  }
}

function story(g, R, D) {
  const lod = g.lod;
  //
  tail(g, [DRUMCH[0] - 0.04, 2.0, zOn(drumPath(g, 0), 2.0, 1) + 0.1], 1.1, {
    size: 0.18,
    phase: 0.55,
    dz: 0.16,
    far: true,
  });
  tail(g, [DRUMCH[1] - 0.04, 2.0, zOn(drumPath(g, 0), 2.0, -1) - 0.1], 1.1, { size: 0.18, phase: 0.9, dz: -0.16 });
  //
  if (lod < 2)
    for (const s of [-1, 1]) {
      S(g, K.PWOOD, [0.55, 0.52, 0.47], 0.85);
      B(g, -7.75, YB + 0.06, s * (BW + 0.05), -6.35, TOP - 0.06, s * (BW + 0.07), 0.005);
      sideDecal(D, s, -7.05, (YB + TOP) / 2, 1.3, 0.19, BW + 0.07, 'laHeavy', [0.22, 0.16, 0.14], false, 0.006);
    }
}

/*                                                                  */
function spare(g, R, D) {
  const lod = g.lod,
    x0 = -12.5,
    x1 = -11.72;
  blocks('spare bearer', () => {
    for (const z of [-0.9, 0.3]) timber(g, R, x0 - 0.03, F, z - 0.1, x1 + 0.03, F + 0.12, z + 0.1, C.timberOld);
  });
  tag(g, 'load', 'spare', () => {
    crate(g, R, x0, F + 0.12, -1.25, x1, 2.25, 0.62, [0.56, 0.49, 0.41], { straps: true });
    crate(g, R, x0 + 0.05, 2.25, -1.15, x1 - 0.05, 2.95, 0.1, [0.54, 0.47, 0.39], { straps: true });
    ropeCoil(g, -12.2, 2.95, -0.5, 0.26, 4, 3, 0.024);
    //
    for (const zz of [0.98]) {
      cast(g, 0.9);
      latheY(
        g,
        -11.98,
        F,
        zz,
        [
          [0.3, 0],
          [0.3, 0.9, 1],
          [0.27, 0.9, 1],
          [0.27, 0.87, 1],
          [0, 0.87],
        ],
        24,
      );
      if (lod < 2) {
        cast(g, 0.75);
        for (const h of [0.3, 0.6])
          latheY(
            g,
            -11.98,
            F + h,
            zz,
            [
              [0.3, 0],
              [0.315, 0.02],
              [0.3, 0.04],
            ],
            24,
          );
      }
    }
  });
  if (lod < 2) {
    sideDecal(D, -1, -12.11, 1.85, 0.56, 0.28, 1.228, 'laCrate', [0.14, 0.11, 0.09], false, 0.006);
    sideDecal(D, 1, -12.11, 2.05, 0.5, 0.25, 0.598, 'laCrate2', [0.14, 0.11, 0.09], false, 0.006);
  }
  ch(g);
  ties('spare chain', () =>
    chain(
      g,
      [
        [-11.85, F - 0.1, -1.46],
        [-11.85, 2.27, -1.27],
        [-11.85, 2.99, -1.17],
        [-11.85, 2.99, 0.12],
        [-11.85, 2.27, 0.64],
        [-11.85, 2.2, 1.25],
        [-11.85, F - 0.1, 1.46],
      ],
      0.15,
    ),
  );
}

export const car = {
  kind: 'machinery',
  height: 4.4,
  params: [0.22, 0.45, 0.65, 0.65, 0, 1, 0],
  build(g, lod, decals, spec) {
    buildFlat(g, lod, decals, {
      spec,
      seed: 5,
      num: 'laNum2',
      load: (g, c) => {
        begin(g, 23, [{ seg: 0.9, bev: 0.012 }, { seg: 0.38, bev: 0.03 }, null][lod]);
        const gv = g.nv;
        const R = rng(77);
        tag(g, 'load', 'cover', () => rearCover(g, R, decals));
        blocks('skid', () => skids(g, R));
        const v0 = g.nv;
        const wo = { seed: 5, y0: 1.7, k: 0.4 };
        tag(g, 'load', 'bed', () => frameBed(g));
        weather(g, v0, wo);
        tag(g, 'load', 'boiler', () => boiler(g, decals));
        const v1 = g.nv;
        tag(g, 'load', 'drive', () => drive(g));
        weather(g, v1, { ...wo, k: 0.25 });
        const v2 = g.nv;
        tag(g, 'load', 'drum', () => hoistDrum(g));
        weather(g, v2, { ...wo, k: 0.3 });
        const v3 = g.nv;
        tag(g, 'load', 'engine+', () => engine(g, 1));
        tag(g, 'load', 'engine-', () => engine(g, -1));
        weather(g, v3, { ...wo, k: 0.3 });
        const v4 = g.nv;
        blocks('block', () => blocking(g, R));
        repaint(g, v4, (c) => shade(desat(c, 0.6), 0.9), [K.WOOD]);
        ties('chain', () => lashings(g, R));
        story(g, R, decals);
        spare(g, R, decals);
        gain(g, gv, [1.0, 1.01, 0.98][lod]);
        end(g);
        (g.deck ||= []).push([X0, X1, 1.2], [-11.2, -8.3, 1.1]);
      },
    });
  },
};
