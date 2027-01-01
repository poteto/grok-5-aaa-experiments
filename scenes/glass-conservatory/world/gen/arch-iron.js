import { FRAME as FR } from './arch-frame-plan.js';

import * as Lay from '../layout.js';
import { L, COLUMNS, COLUMN_R, clamp, mix, ss, mainRoof, groundH } from '../layout.js';
import { MATS, X, add, sub, madd, norm, mix3, rotateAxis } from './kit.js';
import { D, mainCurve, wingCurve, blk, frame } from './arch-geo.js';
import {
  Iron,
  PI,
  TAU,
  PAINT,
  onXY,
  onZY,
  rotIn,
  section,
  rectS,
  boxS,
  mirrorP,
  iSec,
  bulbT,
  sweepS,
  beamS,
  rodS,
  cube,
  spinAt,
  spinAx,
  nut,
  cb,
  ring,
  leaf,
  boss,
  rosette,
  plate,
  arc,
  ell,
  bez,
  d2,
  l2,
  resamp,
  tendril,
  finish,
  emit,
  lod,
} from './arch-iron-geo.js';
import {
  proto,
  clearProtos,
  roundel,
  gore,
  rinceau,
  offset,
  bracket,
  frieze,
  crest,
  finial,
  fanlight,
  acanthus,
} from './arch-iron-cast.js';
import {
  ZS,
  TBAR,
  TB_IN,
  vbar,
  hbar,
  fsec,
  roofPath,
  along,
  extZ,
  roofXF,
  dirty,
  roofPanes,
  vPanes,
  gutter,
  downpipe,
  tieRod,
  clevis,
  gear,
  rack,
  handwheel,
} from './arch-iron-parts.js';
import { buildWing, wingLeaks } from './arch-iron-wing.js';
import { buildGables, buildArch } from './arch-iron-gables.js';

const Cv0 = mainCurve();
const LIGHTS = 12;
const TIE_Y = 6.3;
const REPAIR_RIB = 2;

const OUT0 = -0.03,
  OUT1 = -0.085,
  IN0 = -0.285,
  IN1 = -0.33;

const sR_ = Cv0.sAtX(L.ridgeX),
  NP = 5;
const PURLINS = [Cv0.sAtX(L.x0 + 1.15), sR_];
for (let i = 1; i < NP; i++) PURLINS.push(sR_ + ((Cv0.total - sR_) * i) / NP);
const r3 = (p) => p.map((v) => Math.round(v * 1000) / 1000);
const rz = D.ribs[REPAIR_RIB];
const crackS = PURLINS[5] - 0.9;

const FIG = (Lay.HEROES || []).find((h) => h.name === 'fig') || { x: L.x0 + 1.3, z: 4.3 };
const sHidden = (z) => (Math.abs(z - FIG.z) < 6 ? PURLINS[3] : PURLINS[2]);

export const LEAKS = [
  { p: r3([L.x0 + 0.14, L.wallTop - 0.08, -4.6]), r: 0.6, strength: 1.0, kind: 'gutter-overflow' },
  { p: r3([L.x0 + 0.14, L.wallTop - 0.08, -7.9]), r: 0.4, strength: 0.6, kind: 'gutter-joint' },
  { p: r3([L.x0 + 0.14, L.wallTop - 0.08, 1.9]), r: 0.4, strength: 0.6, kind: 'gutter-joint' },
  { p: r3(Cv0.p3(crackS, rz, IN1)), r: 0.35, strength: 0.9, kind: 'roof-leak' },
  { p: r3([L.x1 + 0.17, L.eave - 0.12, rz - L.bay * 0.45]), r: 0.4, strength: 0.8, kind: 'gutter-joint' },
  { p: r3([L.x1 - 0.16, L.plinth + 0.08, rz]), r: 0.25, strength: 0.7, kind: 'post-base' },
  { p: r3(Cv0.p3(PURLINS[3] + 0.05, D.ribs[1] + 1.5, -0.2)), r: 0.4, strength: 0.5, kind: 'vent-drip' },
  ...wingLeaks(),
];
export const REPAIRS = [
  { kind: 'settled-bay', p: [L.x1 - 0.6, 2.5, rz], note: 'jacked prop and extra raked tie under the rib at z = ' + rz },
  {
    kind: 'fishplates',
    p: r3(Cv0.p3(crackS, rz, -0.27)),
    note: 'bolted plates over a cracked chord; a second pair on the same haunch at y = 5',
  },
  {
    kind: 'replacement',
    p: r3(Cv0.p3(PURLINS[4], rz + 1.4, -0.1)),
    note: 'tube clamped in place of a bulb-tee purlin',
  },
  { kind: 'replacement', p: [L.x1, D.ventY0, D.ribs[1] + 1.75], note: 'angle iron let into the east transom' },
  {
    kind: 'repaint',
    p: [L.x1, 2.0, D.ribs[4] + 1.5],
    note: 'fresher green on one bay of bars, a frieze length, a purlin and one gable fanlight',
  },
];

const C3 = (P, z = 0) => P.map((p) => [p[0], p[1], z]);
const c2 = (Cv, s, off) => {
  const p = Cv.p3(s, 0, off);
  return [p[0], p[1]];
};

const S_H = Cv0.total - 4.6;
const SPRING = 1.95;
const POST_X = L.x1 - 0.13;
let HAUNCH_CACHE;
function haunchShape(Cv) {
  if (HAUNCH_CACHE) return HAUNCH_CACHE;
  const outer = Cv.stations(S_H, Cv.total, 0.15, 0.06).map((s) => c2(Cv, s, OUT1));
  const A = c2(Cv, S_H, (IN0 + IN1) / 2),
    q = Cv.at(S_H),
    t = [q[3], -q[2]],
    B = [POST_X - 0.03, SPRING];
  const inner = bez(A, [A[0] + t[0] * 0.9, A[1] + t[1] * 0.9 - 0.75], [B[0] - 0.75, B[1] + 1.5], B, 44);
  const outerAll = [...outer, [L.x1 + OUT1, SPRING]];
  return (HAUNCH_CACHE = { inner, outer: outerAll });
}
const chordOut = section(
  mirrorP([
    [0.014, OUT1],
    [0.014, OUT0 - 0.022, 0.4],
    [0.065, OUT0 - 0.02],
    [0.065, OUT0],
  ]),
  0.3,
  { skip: (p, q) => p[1] === OUT0 && q[1] === OUT0 },
);
const chordIn = section(
  mirrorP([
    [0.0, IN1 - 0.012],
    [0.03, IN1 - 0.006],
    [0.058, IN1 + 0.004],
    [0.058, IN0 - 0.012],
    [0.016, IN0],
  ]),
  0.3,
);

const haunchSec = section(
  chordIn.poly.map((p) => [p[0], p[1] - (IN0 + IN1) / 2]),
  0.3,
);

function webWork(m, Cv, s0, s1, gapAt = [], plain = 0) {
  const smid = (OUT1 + IN0) / 2,
    R = (OUT1 - IN0) / 2 + 0.006,
    n = Math.round((s1 - s0) / (R * 2 + 0.12));
  const ringP = proto('webring', (q) => {
    ring(q, 0, 0, R - 0.014, 0.03, 0.028, 12, { k: 4 });
  });
  const link = proto('weblink', (q) =>
    cb(
      q,
      [
        [-0.1, 0],
        [0.1, 0],
      ],
      0.035,
      0.022,
    ),
  );
  let east = false;
  for (let i = 0; i < n; i++) {
    const s = mix(s0, s1, (i + 0.5) / n);
    if (s < plain) {
      const a = mix(s0, s1, i / n),
        b = a + (s1 - s0) / n;
      east = !east;
      cb(m, [c2(Cv, a, east ? OUT1 + 0.01 : IN0 - 0.01), c2(Cv, b, east ? IN0 - 0.01 : OUT1 + 0.01)], 0.035, 0.024, {
        k: 4,
      });
      continue;
    }
    if (gapAt.some((g) => Math.abs(g - s) < 0.16)) {
      const c = c2(Cv, s, smid),
        a = Cv.at(s);
      const ang = Math.atan2(-a[2], a[3]);
      m.put(
        proto('solidpanel', (q) =>
          plate(
            q,
            [
              [-0.13, -R],
              [0.13, -R],
              [0.13, R],
              [-0.13, R],
            ],
            0.024,
          ),
        ),
        rotIn(onXY(c[0], c[1], 0), ang),
      );
      continue;
    }
    const c = c2(Cv, s, smid);
    m.put(ringP, onXY(c[0], c[1], 0));
    if (i < n - 1 && !gapAt.some((g) => Math.abs(g - mix(s0, s1, (i + 1.5) / n)) < 0.16)) {
      const s2 = mix(s0, s1, (i + 1) / n),
        e = c2(Cv, s2, smid),
        a = Cv.at(s2);
      m.put(link, rotIn(onXY(e[0], e[1], 0), Math.atan2(-a[2], a[3])));
    }
  }
}

export function haunchX(y) {
  const { inner } = haunchShape(Cv0);
  for (let i = 1; i < inner.length; i++)
    if (inner[i][1] <= y)
      return l2(inner[i - 1], inner[i], (inner[i - 1][1] - y) / (inner[i - 1][1] - inner[i][1] || 1))[0];
  return inner[inner.length - 1][0];
}

function ribProto(Cv, hid) {
  return proto('rib' + hid, (m) => {
    const s0 = 0.2;
    sweepS(m, roofPath(Cv, s0, Cv.total, 0, 0.8, 0.07).concat([[L.x1, L.eave - 0.3, 0]]), chordOut, ZS, { cap: true });
    sweepS(m, roofPath(Cv, s0 + 0.05, S_H + 0.01, 0, 0.8, 0.07), chordIn, ZS, { cap: true });
    webWork(m, Cv, 0.32, S_H - 0.02, PURLINS, hid);
    const { inner, outer } = haunchShape(Cv);
    sweepS(m, C3(inner.filter((_, i) => i % 2 === 0)), haunchSec, ZS, { cap: true });
    const Ai = offset(inner, 0.03),
      Bi = offset(outer, -0.02);
    cb(m, [Ai[7], Bi[Math.min(Bi.length - 1, 4)]], 0.03, 0.03);
    rinceau(m, Ai.slice(7, -2), Bi, {
      t: 0.036,
      w: 0.042,
      maxV: 0.3,
      roundel: { petals: 10, t: 0.055, w: 0.05, n: 32 },
    });
    const Q = resamp(inner.slice(8, 40), 11);
    for (let i = 0; i < 11; i++) {
      const a = Q[i],
        b = Q[i + 1],
        c = l2(a, b, 0.5),
        r = d2(a, b) / 2,
        ang = Math.atan2(b[1] - a[1], b[0] - a[0]),
        ca = Math.cos(ang),
        sa = Math.sin(ang);
      cb(
        m,
        ell(0, 0, r, r * 0.55, 0, -PI, 7).map(([u, v]) => [
          c[0] + u * ca - (v - 0.02) * sa,
          c[1] + u * sa + (v - 0.02) * ca,
        ]),
        0.022,
        0.024,
      );
      if (i) leaf(m, a, ang - PI / 2, 0.1, 0.05, 0.03, { n: 3 });
    }
    for (const s of [PURLINS[4] + 1.1]) splice(m, Cv, s);
    for (const s of PURLINS) {
      const xf = roofXF(Cv, s, 0, -0.1);
      for (const sd of [-1, 1]) {
        cube(m, [sd * 0.03, 0, 0], [0.04, 0.11, 0.12], xf);
      }
      if (s > hid)
        for (const sd of [-1, 1])
          for (const k of [-1, 1]) nut(m, Cv.p3(s + k * 0.09, sd * 0.012, (OUT1 + IN0) / 2), [0, 0, sd], 0.013);
    }
    const wA = [L.x0 + 0.235, 6.5],
      wS = 2.0,
      wB = c2(Cv, wS, IN1),
      qw = Cv.at(wS);
    const kn = bez(wA, [wA[0] + 0.05, 7.5], [wB[0] - qw[3] * 0.9 - 0.1, wB[1] + qw[2] * 0.9 - 0.35], wB, 26);
    cb(
      m,
      kn.filter((_, i) => i % 2 === 0),
      0.055,
      0.07,
      { k: 6, cap: true },
    );
    const wOut = [
      [L.x0 + 0.24, 6.5],
      [L.x0 + 0.24, 7.6],
      ...Cv.stations(0.35, wS, 0.2, 0.08).map((s) => c2(Cv, s, IN1)),
    ];
    cb(m, wOut.slice(0, 5), 0.05, 0.08, { k: 4, cap: true });
    lod(
      1,
      () => gore(m, offset(kn, 0.028).slice(3, -3), wOut, { t: 0.03, w: 0.036, maxN: 1, roundel: { style: 'wheel' } }),
      true,
    );
    stanchion(m);
    cube(m, [L.x0 + 0.3, L.wallTop - 0.05, 0], [0.16, 0.04, 0.22]);
  });
}

function splice(m, Cv, s) {
  const xf = roofXF(Cv, s, 0, (OUT0 + IN1) / 2),
    h = OUT0 - IN1;
  for (const sd of [-1, 1]) {
    cube(m, [0, 0, sd * 0.014], [0.17, h + 0.03, 0.024], xf);
    for (const a of [-1, 1])
      for (const b of [0]) nut(m, X.apply(xf, [a * 0.06, b * 0.1, sd * 0.026]), X.applyDir(xf, [0, 0, sd]), 0.014);
  }
}

function stanchion(m) {
  const y0 = L.plinth + 0.04,
    x = POST_X,
    top = SPRING;
  beamS(m, [x + 0.06, y0, 0], [x + 0.06, L.eave + 0.02, 0], boxS(0.13, 0.1), ZS, { step: 0.5 });
  m.wear = 0.55;
  m.joint = 0.5;
  cube(m, [L.x1 - 0.12, y0 + 0.015, 0], [0.3, 0.03, 0.26], null, { skip: '-y' });
  cube(m, [x + 0.03, y0 + 0.11, 0], [0.2, 0.16, 0.18], null, { skip: '-y' });
  for (const sd of [-1, 1]) {
    for (const dx of [-0.1, 0.06]) nut(m, [x + dx + 0.02, y0 + 0.03, sd * 0.11], [0, 1, 0], 0.014);
  }
  m.wear = 0.4;
  m.joint = 0.1;
  const c = [x - 0.07, 0, 0],
    hs = { a0: PI * 0.5, a1: PI * 1.5 },
    fl = { ...hs, mod: (a) => (Math.round((a / PI) * 16) % 2 ? -0.13 : 0.0) };
  spinAt(
    m,
    c,
    [
      [0.07, y0 + 0.03],
      [0.075, y0 + 0.2],
      [0.085, y0 + 0.215],
      [0.085, y0 + 0.245],
      [0.065, y0 + 0.27],
      [0.07, y0 + 0.29],
      [0.06, y0 + 0.32],
    ],
    12,
    hs,
  );
  cube(m, [x - 0.03, y0 + 0.11 + 0.0, 0], [0.085, 0.16, 0.15]);
  cube(m, [x - 0.025, (y0 + top) / 2 + 0.1, 0], [0.095, top - y0 - 0.2, 0.11]);
  spinAt(
    m,
    c,
    [
      [0.06, y0 + 0.32],
      [0.058, mix(y0, top, 0.6)],
      [0.056, top - 0.22],
    ],
    24,
    fl,
  );
  spinAt(
    m,
    c,
    [
      [0.056, top - 0.22],
      [0.07, top - 0.21],
      [0.07, top - 0.185],
      [0.056, top - 0.175],
      [0.058, top - 0.13],
      [0.075, top - 0.07],
      [0.1, top - 0.035],
      [0.1, top - 0.02],
    ],
    16,
    hs,
  );
  for (let k = 0; k < 3; k++) {
    const q = new Iron(256);
    q.paint(q.base, 0);
    acanthus(q, PI + (k - 1) * 0.95, 0.06, top - 0.17, 0.13, 0.05, 0.075, { nv: 4 });
    m.put(q, X.translate(c[0], 0, 0));
  }
  cube(m, [x - 0.04, top + 0.005, 0], [0.28, 0.05, 0.22]);
  m.joint = 0;
  m.wear = 0.3;
  const rp = proto('stanchboss', (q) => {
    const u = q.mark();
    rosette(q, 0, 0, 0.04, 0.015, 6, true);
    u();
  });
  for (const sd of [-1, 1]) m.put(rp, [sd, 0, 0, x + 0.04, 0, 1, 0, top + 0.3, 0, 0, sd, sd * 0.052]);
}

const EAVE_X = L.x1 - 0.1,
  FZ_T = L.eave - 0.06,
  FZ_H = 0.5;
function eaves(C, m, Cv) {
  const x = L.x1;
  m.paint();
  const g = section(
    [
      [x + 0.03, 2.94],
      [x + 0.03, 3.06],
      [x - 0.15, 3.06],
      [x - 0.16, 3.04],
      [x - 0.14, 3.02, 0.4],
      [x - 0.13, 2.98, 0.4],
      [x - 0.15, 2.96],
      [x - 0.15, 2.94],
    ].map((p) => [p[0], p[1] - 3.0 + L.eave, p[2]]),
    0.2,
  );
  extZ(m, g, L.z0, L.z1 + 0.05);
  gutter(m, x + 0.03, L.eave - 0.1, L.z0 - 0.3, L.z1 + 0.12);
  m.paint(PAINT.base, 0.05, 0.45, 0.4, 0.5);
  hbar(m, C.E, L.z0, L.z1, L.plinth + 0.025, fsec(0.05, 0.1, 0.025), 0, 1.5);
  m.wet = 0.8;
  hbar(
    m,
    C.E,
    L.z0,
    L.z1,
    L.plinth + 0.012,
    section([
      [0.07, -0.012],
      [0.12, -0.012],
      [0.12, 0.02],
      [0.105, 0.02],
      [0.105, 0.0, 0.8],
      [0.07, 0.0, 0.8],
    ]),
    0,
    3,
  );
  for (let b = 0; b < D.ribs.length - 1; b++) {
    const za = D.ribs[b] + 0.08,
      zb = D.ribs[b + 1] - 0.08;
    const vent = D.ventZ0 < zb && D.ventZ1 > za;
    const runs = vent
      ? [
          [za, D.ventZ0 - 0.03],
          [D.ventZ1 + 0.03, zb],
        ]
      : [[za, zb]];
    for (const [a, e] of runs) {
      const fresh = b === 3 && a > D.ventZ0,
        worn = b === 1;
      m.paint(fresh ? PAINT.fresh : PAINT.base, 0.06, fresh ? 0.12 : worn ? 0.5 : 0.3, 0.05);
      m.accent = !fresh;
      const P = frieze(+(e - a).toFixed(3), FZ_H, 0.044),
        yb = FZ_T - FZ_H;
      extZ(m, rectS(0.034, -0.026, 0.026), a, e, 0, true, EAVE_X, yb);
      m.put(P, onZY(EAVE_X, FZ_T - 0.0, (a + e) / 2));
      if (vent) {
        vbar(m, C.E, a === za ? e : a, yb - 0.02, FZ_T, fsec(0.045, 0.07, 0.1), 0, 0, false);
        m.put(eaveKnee(), onZY(EAVE_X, yb - 0.02, a === za ? a : e, a === za ? 1 : -1));
        continue;
      }
      const kb = eaveKnee();
      if (b > 0) m.put(kb, onZY(EAVE_X, yb - 0.02, a, 1));
      m.put(kb, onZY(EAVE_X, yb - 0.02, e, -1));
    }
  }
  m.accent = true;
  m.paint(PAINT.base, 0.05, 0.4, 0.2, 0.2);
  for (let i = 1; i < D.ribs.length; i++) {
    const z = D.ribs[i];
    cube(m, [x + 0.16, L.eave + 0.1, z], [0.26, 0.025, 0.1]);
    m.put(finial(0.55, 0.06), X.translate(x + 0.2, L.eave + 0.11, z));
  }
  for (const z of [D.ribs[1] + 0.5, D.ribs[5] + 0.5]) downpipe(m, x + 0.18, L.eave - 0.1, z, x + 0.06, x + 0.4);
}

const eaveKnee = () =>
  proto('eknee', (q) => {
    const W = 0.62,
      H = 0.44;
    cb(q, bez([0.02, -H], [0.08, -0.14], [0.22, -0.06], [W, -0.02], 12), 0.045, 0.048, { k: 6, cap: true });
    cb(
      q,
      [
        [0.015, -H - 0.02],
        [0.015, 0.01],
      ],
      0.04,
      0.044,
      { cap: true },
    );
    cb(
      q,
      [
        [-0.05, -H],
        [0.05, -H],
      ],
      0.04,
      0.05,
      { cap: true },
    );
    ring(q, 0.105, -0.072, 0.064, 0.028, 0.032, 14);
    cb(
      q,
      [
        [0.16, -0.07],
        [0.32, -0.06],
      ],
      0.028,
      0.026,
    );
    cb(
      q,
      [
        [0.25, -0.09],
        [0.25, 0],
      ],
      0.026,
      0.028,
    );
  });

function frameMain(C, m, Cv) {
  const footY = L.plinth + 0.04;
  D.ribs.forEach((z, i) => {
    m.paint(PAINT.base, 0.07);
    if (i > 0 && i < D.ribs.length - 1) {
      m.accent = i === 4 ? false : true;
      m.put(ribProto(Cv, sHidden(z)), X.translate(0, 0, z));
      m.accent = true;
    } else {
      const zz = i === 0 ? z + 0.07 : z - 0.04,
        s1 = i === 0 ? Cv.total - 1.3 : Cv.total - 0.05;
      const q = proto('endrib' + i, (e) => {
        sweepS(e, roofPath(Cv, 0.2, s1, 0, 0.8, 0.07), chordOut, ZS, { cap: true });
        sweepS(e, roofPath(Cv, 0.25, s1 - 0.02, 0, 0.8, 0.07), chordIn, ZS, { cap: true });
        let zig = false;
        for (let s = 0.4; s < s1 - 0.15; s += 0.2) {
          const a = c2(Cv, s, OUT1 + 0.01),
            b = c2(Cv, s + 0.2, IN0 - 0.01),
            c = c2(Cv, s + 0.2, OUT1 + 0.01),
            d = c2(Cv, s, IN0 - 0.01);
          cb(e, zig ? [a, b] : [d, c], 0.03, 0.022);
          zig = !zig;
        }
      });
      m.put(q, X.translate(0, 0, zz));
      if (i === D.ribs.length - 1) {
        beamS(m, [POST_X + 0.05, footY, zz], [POST_X + 0.05, L.eave + 0.05, zz], boxS(0.16, 0.16), ZS);
      }
    }
    if (i > 0)
      sweepS(
        m,
        roofPath(Cv, 0, Cv.total - 0.1, z, 1.2, 0.1),
        section(
          [
            [0.06, -0.01],
            [0.06, 0.015],
            [0, 0.04],
            [-0.06, 0.015],
            [-0.06, -0.01],
          ],
          0.5,
          { skip: (p, q, n) => n[1] < -0.9 },
        ),
        ZS,
      );
  });
  m.paint(PAINT.base, 0.05, 0.5, 0.5, 0.4);
  C.stone.piece(0.06);
  blk(C.stone, L.x1 - 0.32, L.partBrick - 0.1, L.z0 - 0.2, L.x1 + 0.2, L.partBrick + 0.06, L.z0 + 0.17, 0.015);
  cube(m, [L.x1 - 0.15, L.partBrick + 0.14, L.z0 + 0.07], [0.28, 0.18, 0.16]);
  const purl = bulbT(0.08, 0.1, -0.04);
  PURLINS.forEach((s, k) => {
    for (let b = 0; b < D.ribs.length - 1; b++) {
      const a = D.ribs[b] + 0.03,
        e = D.ribs[b + 1] - 0.03;
      if (k === 4 && b === 2) {
        m.paint();
        along(m, Cv, s, a, a + 0.45, purl, { cap: true });
        along(m, Cv, s, e - 0.7, e, purl, { cap: true });
        m.paint(PAINT.grey, 0.04, 0.5, 0.3);
        rodS(m, Cv.p3(s, a + 0.3, -0.1), Cv.p3(s, e - 0.55, -0.1), 0.04, 10);
        for (const z of [a + 0.4, e - 0.65]) {
          const xf = roofXF(Cv, s, z, -0.1);
          cube(m, [0, 0, 0], [0.16, 0.13, 0.13], xf);
          for (const d of [-1, 1]) nut(m, X.apply(xf, [0, -0.065, d * 0.045]), X.applyDir(xf, [0, -1, 0]), 0.016);
        }
        continue;
      }
      m.paint(k === 4 && b === 4 ? PAINT.fresh : PAINT.base, 0.08, k === 4 && b === 4 ? 0.1 : 0.3);
      along(m, Cv, s, a, e, k === 1 ? iSec(0.1, 0.14, -0.04, 0.016, 0.008, true) : purl);
    }
  });
  m.paint(PAINT.base, 0.05, 0.5, 0.8, 0.8);
  extZ(
    m,
    section([
      [0, -0.08],
      [0.25, -0.08],
      [0.27, 0],
      [0.27, 0.2],
      [0.24, 0.2],
      [0.22, -0.05, 0.9],
      [0.04, -0.05, 0.9],
      [0.04, 0.1],
      [0, 0.1],
    ]),
    L.wz1 + 0.15,
    L.z1 + 0.08,
    3,
    true,
    L.x0,
    L.wallTop,
  );
  m.paint();
  extZ(
    m,
    section(
      mirrorP([
        [0, -0.03],
        [0.16, -0.035],
        [0.16, -0.005],
        [0.06, 0.03],
        [0.04, 0.07],
      ]),
    ),
    L.wz1 + 0.1,
    L.z1 + 0.1,
    3,
    true,
    L.ridgeX,
    L.crown,
  );
  for (const z of [L.wz1 + 0.1, L.z1 + 0.1]) m.put(finial(0.8, 0.08), X.translate(L.ridgeX, L.crown + 0.03, z));
  m.paint(PAINT.base, 0.05, 0.35, 0.2);
  const cz0 = L.wz1 + 0.25,
    cz1 = L.z1 - 0.05,
    nc = Math.round((cz1 - cz0) / 0.75);
  rodS(m, [L.ridgeX, L.crown + 0.09, cz0], [L.ridgeX, L.crown + 0.09, cz1], 0.02, 4);
  for (let i = 0; i < nc; i++)
    m.put(
      proto('rcrest', (q) => lod(0.85, () => q.put(crest(0.75, 0.45, true), onXY(0, 0, 0)), true)),
      onZY(L.ridgeX, L.crown + 0.08, mix(cz0, cz1, (i + 0.5) / nc)),
    );
}

const GIRDER_X = COLUMNS[0][0],
  G_TOP = mainRoof(GIRDER_X) - 0.3,
  G_DEP = 0.42,
  G_BOT = G_TOP - G_DEP;
function girder(C, m, Cv) {
  const x = GIRDER_X;
  m.paint();
  const fT = boxS(0.17, 0.035);
  extZ(m, fT, D.gableZ, L.z1 - 0.05, 3, true, x, G_TOP - 0.017);
  extZ(m, fT, D.gableZ, L.z1 - 0.05, 3, true, x, G_BOT + 0.017);
  extZ(m, rectS(0.01, 0, 0.14), D.gableZ, L.z1 - 0.05, 6, false, x, G_TOP);
  const R = (G_DEP - 0.07) / 2,
    pl = proto('gring2', (q) => lod(1, () => ring(q, 0, 0, R - 0.014, 0.034, 0.03, 14), true));
  for (let b = 0; b < D.ribs.length - 1; b++) {
    m.paint();
    const n = 8;
    for (let i = 0; i < n; i++) {
      const z = mix(D.ribs[b] + 0.05, D.ribs[b + 1] - 0.05, (i + 0.5) / n);
      m.put(pl, onZY(x, G_TOP - G_DEP / 2, z));
    }
  }
  for (let i = 1; i < D.ribs.length - 1; i++) {
    const z = D.ribs[i],
      col = COLUMNS.some((c) => Math.abs(c[1] - z) < 0.1);
    m.paint(PAINT.base, 0.05, 0.45, 0.35);
    cube(m, [x, G_TOP - G_DEP / 2, z], [0.05, G_DEP, 0.16]);
    cube(m, [x, G_TOP + 0.03, z], [0.3, 0.06, 0.18]);
    for (const a of [-1, 1]) nut(m, [x + a * 0.12, G_TOP - 0.0, z], [0, -1, 0], 0.015);
    if (col) continue;
    m.paint();
    m.put(finial(0.42, 0.065), [1, 0, 0, x, 0, -1, 0, G_BOT + 0.005, 0, 0, 1, z]);
    cube(m, [x, G_BOT - 0.03, z], [0.12, 0.06, 0.14], null, { skip: '+y' });
  }
  for (const [cx, cz] of COLUMNS) column(C, m, Cv, cx, cz);
  for (const i of FR.drop.includes('ties') ? [] : [2, 3, 4]) {
    const z = D.ribs[i],
      y = TIE_Y,
      x1 = haunchX(y) - 0.15,
      x0 = L.x0 + 0.36;
    m.paint(PAINT.base, 0.06, 0.3);
    tieRod(m, [x0, y, z], [x1, y, z], { at: 0.62, k: 1.1, r: 0.018 });
    cube(m, [L.x0 + 0.2, y, z], [0.04, 0.36, 0.3]);
    if (sHidden(z) < PURLINS[3])
      for (const a of [-1, 1])
        for (const b of [-1, 1]) nut(m, [L.x0 + 0.22, y + a * 0.13, z + b * 0.1], [1, 0, 0], 0.018);
    const hx = -0.6,
      s = Cv.sAtX(hx),
      top = Cv.p3(s, z, IN1 + 0.01);
    m.put(tieHub(sHidden(z) >= PURLINS[3]), onXY(hx, y, z));
    rodS(m, [hx, y + 0.3, z], [hx, top[1], z], 0.012, 6, { step: 3 });
    m.put(clevis(0.8), X.basis([0, -1, 0], [1, 0, 0], [0, 0, 1], [hx, top[1] - 0.1, z]));
    m.paint();
  }
}
const tieHub = (hid) =>
  hid
    ? proto('hub2', (q) =>
        lod(
          0.8,
          () => {
            roundel(q, 0, 0, 0.3, { t: 0.05, petals: 8, style: 'wheel', n: 20 });
            spinAx(
              q,
              [0, 0.28, 0],
              [0, 1, 0],
              [
                [0.04, 0],
                [0.04, 0.04],
                [0.015, 0.08],
              ],
              6,
            );
          },
          true,
        ),
      )
    : proto('hub', (q) => lod(0.85, () => hub(q)));
function hub(q) {
  roundel(q, 0, 0, 0.3, { t: 0.05, petals: 8, rot: PI / 8 });
  for (const s of [-1, 1]) {
    spinAx(
      q,
      [s * 0.26, 0, 0],
      [s, 0, 0],
      [
        [0.03, 0],
        [0.05, 0.06],
        [0.05, 0.1],
        [0.025, 0.18],
      ],
      8,
    );
    tendril(q, [s * 0.62, 0], s > 0 ? PI - 0.5 : 0.5, [s * 0.36, 0.17, 0.075], -s, 0.026, 0.03, { turns: 1 });
    tendril(q, [s * 0.62, 0], s > 0 ? PI + 0.5 : -0.5, [s * 0.36, -0.17, 0.075], s, 0.026, 0.03, { turns: 1 });
  }
  spinAx(
    q,
    [0, 0.28, 0],
    [0, 1, 0],
    [
      [0.04, 0],
      [0.04, 0.04],
      [0.015, 0.08],
    ],
    8,
  );
  q.put(finial(0.32, 0.05), [1, 0, 0, 0, 0, -1, 0, -0.28, 0, 0, 1, 0]);
}

function fluted(m, y0, y1, r0, r1, NF = 16, cable = false) {
  const per = cable
    ? [
        [0, 0.95, -0.6, 0.6],
        [0.2, 1.02, 0.3, 0],
        [0.5, 1.06, 0.5, 0],
        [0.8, 1.02, 0.3, 0],
      ]
    : [
        [0, 1, 0.6, 0],
        [0.22, 0.91, -0.3, 0.45],
        [0.5, 0.88, -0.5, 0.6],
        [0.78, 0.91, -0.3, 0.45],
      ];
  const K = NF * 4,
    H = y1 - y0,
    ys = [
      0,
      0.06,
      ...Array.from(
        { length: Math.max(0, Math.floor(H / 0.9)) },
        (_, i) => ((i + 0.5) * H) / Math.floor(H / 0.9),
      ).filter((v) => v > 0.15 && v < H - 0.15),
      H - 0.06,
      H,
    ],
    b = m.n;
  for (const yy of ys) {
    const u = yy / H,
      r = mix(r0, r1, u) + 0.004 * Math.sin(u * PI),
      f = ss(0, 0.06, Math.min(yy, H - yy));
    for (let k = 0; k < K; k++) {
      const q = per[k % 4],
        a = ((Math.floor(k / 4) + q[0]) / NF) * TAU,
        rr = r * mix(1, q[1], f),
        c = Math.cos(a),
        s = Math.sin(a),
        sl = [0, 0.6, 0, -0.6][k % 4] * f * (cable ? -1 : 1),
        nl = Math.hypot(1, sl);
      m.V([c * rr, y0 + yy, s * rr], [(c - s * sl) / nl, 0, (s + c * sl) / nl], a * r, y0 + yy, q[2] * f, q[3] * f);
    }
  }
  for (let j = 0; j < ys.length - 1; j++)
    for (let k = 0; k < K; k++) {
      const a = b + j * K + k,
        c = b + j * K + ((k + 1) % K);
      m.F4(a, c, c + K, a + K);
    }
}
function column(C, m, Cv, x, z) {
  const g = Math.max(0.25, groundH(x, z) + 0.12),
    R = COLUMN_R,
    top = G_BOT,
    H = top - g,
    stone = C.stone;
  stone.piece(0.06, 0.1);
  blk(stone, x - 0.27, -0.3, z - 0.27, x + 0.27, g, z + 0.27, 0.025, { noBottom: true });
  blk(stone, x - 0.3, -0.3, z - 0.3, x + 0.3, g - 0.14, z + 0.3, 0.02, { noBottom: true });
  const hid = sHidden(z) >= PURLINS[3],
    Lk = hid ? 0.75 : 0.85;
  const P = proto('col' + H.toFixed(3) + hid, (q) => {
    const c = [0, 0, 0],
      rmid = 4.4 - g;
    q.wear = 0.5;
    q.joint = 0.5;
    q.wet = 0.2;
    cube(q, [0, 0.045, 0], [0.44, 0.09, 0.44], null, { skip: '-y' });
    cube(q, [0, 0.1, 0], [0.41, 0.03, 0.41], null, { skip: '-y' });
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        nut(q, [a * 0.175, 0.115, b * 0.175], [0, 1, 0], 0.018);
      }
    q.joint = 0.2;
    q.wet = 0;
    spinAt(
      q,
      c,
      [
        [0.19, 0.11],
        [0.205, 0.13],
        [0.21, 0.155],
        [0.2, 0.18],
        [0.178, 0.195],
        [0.162, 0.2, 0.6],
        [0.155, 0.225, 0.6],
        [0.165, 0.245],
        [0.172, 0.262],
        [0.165, 0.28],
        [0.142, 0.295, 0.5],
        [0.132, 0.32],
      ],
      24,
      { crease: 0.3 },
    );
    for (let k = 0; k < 10; k++) acanthus(q, (k / 10) * TAU, 0.128, 0.31, 0.17, 0.035, 0.085, { nv: 4, lobes: false });
    q.wear = 0.45;
    q.joint = 0;
    spinAt(
      q,
      c,
      [
        [0.128, 0.31],
        [0.126, 0.82],
      ],
      28,
    );
    fluted(q, 0.46, 0.84, 0.128, 0.126, 16, true);
    spinAt(
      q,
      c,
      [
        [0.128, 0.83],
        [0.145, 0.845],
        [0.148, 0.87],
        [0.135, 0.885, 0.5],
        [0.135, 0.96, 0.3],
        [0.148, 0.975],
        [0.145, 1.0],
        [0.12, 1.02],
        [R, 1.07],
      ],
      24,
      { crease: 0.2 },
    );
    const sb = proto('sboss', (e) => {
      const u = e.mark();
      boss(e, 0, 0, 0.026, 0.016, 6);
      u();
    });
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU,
        n = [Math.cos(a), 0, Math.sin(a)];
      q.put(sb, X.basis([n[2], 0, -n[0]], [0, 1, 0], n, [n[0] * 0.136, 0.922, n[2] * 0.136]));
    }
    q.wear = 0.3;
    fluted(q, 1.06, 2.05, R, R * 0.985, 16, true);
    spinAt(
      q,
      c,
      [
        [R, 2.04],
        [R + 0.012, 2.055],
        [R + 0.012, 2.09],
        [R, 2.105],
      ],
      20,
      { crease: 0 },
    );
    fluted(q, 2.1, rmid - 0.12, R * 0.985, R * 0.96, 16);
    q.joint = 0.3;
    q.wear = 0.45;
    spinAt(
      q,
      c,
      [
        [R * 0.96, rmid - 0.13],
        [0.12, rmid - 0.1],
        [0.12, rmid - 0.05],
        [0.15, rmid - 0.04],
        [0.15, rmid - 0.005],
        [0.14, rmid, 0.8],
        [0.15, rmid + 0.005],
        [0.15, rmid + 0.04],
        [0.118, rmid + 0.05],
        [0.118, rmid + 0.1],
        [R * 0.95, rmid + 0.13],
      ],
      20,
      { crease: 0.2 },
    );
    for (let k = 0; k < (hid ? 0 : 8); k++) {
      const a = (k / 8) * TAU;
      for (const s of [-1, 1]) nut(q, [Math.cos(a) * 0.135, rmid + s * 0.042, Math.sin(a) * 0.135], [0, s, 0], 0.011);
    }
    q.joint = 0;
    q.wear = 0.3;
    const yc = H - 0.72,
      rt = R * 0.86;
    fluted(q, rmid + 0.12, yc, R * 0.95, rt, hid ? 12 : 16);
    spinAt(
      q,
      c,
      [
        [rt, yc - 0.01],
        [rt + 0.025, yc],
        [rt + 0.03, yc + 0.02],
        [rt + 0.025, yc + 0.04],
        [rt, yc + 0.05, 0.6],
        [rt, yc + 0.3, 0.7],
        [rt + 0.03, yc + 0.45, 0.7],
        [rt + 0.09, yc + 0.56, 0.6],
        [rt + 0.1, yc + 0.6],
      ],
      24,
      { crease: -1 },
    );
    for (let k = 0; k < 8; k++) {
      acanthus(q, (k / 8) * TAU, rt + 0.005, yc + 0.05, 0.27, 0.08, 0.1, { nv: hid ? 4 : 5 });
      acanthus(q, ((k + 0.5) / 8) * TAU, rt + 0.01, yc + 0.2, 0.33, 0.12, 0.12, { nv: hid ? 4 : 5 });
    }
    const vol = proto('cvol', (e) =>
      tendril(e, [0.1, 0.42], 1.2, [0.23, 0.53, 0.05], -1, 0.03, 0.04, { turns: 1.2, per: 10 }),
    );
    for (let k = 0; k < 4; k++) q.put(vol, X.mul(X.translate(0, yc, 0), X.rotY((k * PI) / 2 + PI / 4)));
    cube(q, [0, H - 0.1, 0], [0.42, 0.06, 0.42]);
    cube(q, [0, H - 0.055, 0], [0.36, 0.04, 0.36], null, { skip: '-y+y' });
    q.joint = 0.3;
    cube(q, [0, H - 0.02, 0], [0.26, 0.045, 0.5]);
    for (const a of [-1, 1]) for (const b of [-1, 1]) nut(q, [a * 0.105, H - 0.042, b * 0.21], [0, -1, 0], 0.016);
    q.joint = 0;
    const yb = H - 1.75;
    spinAt(
      q,
      c,
      [
        [0.09, yb - 0.1],
        [0.13, yb - 0.08],
        [0.135, yb - 0.02],
        [0.12, yb],
        [0.09, yb + 0.01],
      ],
      24,
    );
    for (const s of [-1, 1])
      q.put(
        lod(
          Lk,
          () => bracket(1.8, 1.75, hid ? { maxN: 2, t: 0.036, roundel: { style: 'leaf' } } : { maxN: 3, t: 0.036 }),
          hid,
        ),
        onZY(0, H, s * 0.1, s),
      );
  });
  m.paint(PAINT.base, 0.04, 0.32);
  m.put(P, X.translate(x, g, z));
  for (const s of [-1, 1]) {
    const yb = top - 1.5,
      Wd = s > 0 ? 1.9 : 1.1;
    const P2 = proto('tr' + s + hid, (q) => {
      const x0 = x + s * 0.1,
        sx = Cv.sAtX(x0 + s * Wd),
        B = c2(Cv, sx, IN1),
        A = [x0, yb];
      const K = bez(A, [x0 + s * 0.1, yb + 1.2], [B[0] - s * Wd * 0.5, B[1] - 0.15], B, 24);
      cb(q, K, 0.06, 0.07, { k: 6, cap: true });
      const sa = Cv.sAtX(x0 + s * 0.1),
        up = [];
      for (let i = 0; i <= 10; i++) up.push(c2(Cv, mix(sa, sx, i / 10), IN1));
      cb(q, [[x0 + s * 0.02, yb], up[0]], 0.04, 0.05);
      lod(
        Lk,
        () =>
          gore(
            q,
            offset(K, s * 0.03).slice(3, -3),
            [[x0 + s * 0.03, yb], ...up],
            hid
              ? { t: 0.034, w: 0.04, maxN: 2, roundel: { style: 'leaf' } }
              : { t: 0.034, w: 0.038, maxN: 4, corner: up[0] },
          ),
        hid,
      );
    });
    m.put(P2, X.translate(0, 0, z));
  }
}

const lightArch = (w, kind = 0) =>
  proto(`la${w.toFixed(3)},${kind}`, (q) => {
    const r = w / 2;
    if (kind === 0) cb(q, arc(0, 0, r, 0, PI, 6), 0.022, 0.03);
    else {
      for (const s of [-1, 1]) cb(q, arc(s * r, 0, w, s > 0 ? PI : 0, s > 0 ? PI * 0.62 : PI * 0.38, 5), 0.022, 0.028);
    }
  });

function glazing(C, m, Cv) {
  const G = C.glass,
    F = C.E,
    sR = sR_,
    pitch = L.bay / LIGHTS,
    pv = PURLINS;
  const vs0 = pv[2] + 0.1,
    vs1 = pv[3] - 0.25,
    ventBays = [1, 3, 4],
    va = (2 * L.bay) / 9,
    vb = (7 * L.bay) / 9,
    open = 0.3;
  const sW = 0.25,
    sE = Cv.total - 0.02,
    target = 1.3;
  for (let b = 0; b < D.ribs.length - 1; b++) {
    const z0 = D.ribs[b],
      hasV = ventBays.includes(b);
    m.paint(PAINT.base, 0.1, 0.25);
    const cuts = [];
    for (let k = 0; k <= LIGHTS; k++) cuts.push(k * pitch);
    let rc = cuts;
    if (hasV) rc = [...cuts.filter((c) => c < va - 0.08 || c > vb + 0.08), va, vb].sort((p, q) => p - q);
    rc.forEach((c, k) => {
      if (!k || k === rc.length - 1) return;
      const z = z0 + c,
        inV = hasV && c > va - 0.01 && c < vb + 0.01;
      if (k % 3 === 0) m.paint(PAINT.base, 0.12, 0.25);
      if (b === 2 && k >= 4 && k <= 8) {
        const ph = (sE - sR - 0.06) / Math.round((sE - sR - 0.06) / target),
          r0 = sE - ph,
          r1 = sE - 3 * ph;
        sweepS(m, roofPath(Cv, sW, r1, z), TBAR, ZS);
        sweepS(m, roofPath(Cv, r0, sE, z), TBAR, ZS);
        const keep = m.col;
        m.paint(PAINT.fresh, 0.03, 0.08);
        sweepS(m, roofPath(Cv, r1, r0, z), TBAR, ZS);
        m.col = keep;
        return;
      }
      if (inV) {
        sweepS(m, roofPath(Cv, sW, vs0, z), TBAR, ZS);
        sweepS(m, roofPath(Cv, vs1, sE, z), TBAR, ZS);
      } else sweepS(m, roofPath(Cv, sW, sE, z), TBAR, ZS);
    });
    for (let k = 0; k < rc.length - 1; k++) {
      const za = z0 + rc[k],
        zb = z0 + rc[k + 1],
        inV = hasV && rc[k] > va - 0.01 && rc[k + 1] < vb + 0.01;
      roofPanes(G, Cv, za, zb, sW, sR - 0.06, target, (i) => dirty(G.i + 3, i === 0 ? 0.4 : 0.12, za + 40, i * 1.3), 2);
      const ek = (i, n, len0) =>
        b === 2 && k >= 4 && k < 8 && i >= 1 && i <= 2
          ? 1
          : dirty(G.i + 5, i === 0 ? 0.3 : len0 > 5 && n - i < 2 ? 0.14 : 0.08, za, i * 1.3);
      if (inV) {
        roofPanes(G, Cv, za, zb, vs0, sR + 0.06, target, (i, n) => ek(i, n, 3), 2);
        roofPanes(G, Cv, za, zb, sE, vs1, target, (i, n) => ek(i, n, 9));
      } else roofPanes(G, Cv, za, zb, sE, sR + 0.06, target, (i, n) => ek(i, n, 9));
    }
    m.paint(b === 4 ? PAINT.fresh : PAINT.base, 0.1, b === 4 ? 0.1 : 0.35);
    for (let k = 0; k < LIGHTS; k++) {
      const za = z0 + k * pitch,
        zb = za + pitch,
        sv = za > D.ventZ0 - 0.01 && zb < D.ventZ1 + 0.01;
      if (k)
        vbar(m, F, za, L.plinth + 0.03, za > D.ventZ0 + 0.01 && za < D.ventZ1 - 0.01 ? D.ventY0 : FZ_T, TB_IN, 0, 1.1);
      vPanes(G, F, za, zb, L.plinth + 0.04, D.ventY0, D.ventY0, 0.8, 0.1);
      if (!sv) vPanes(G, F, za, zb, D.ventY0, FZ_T + 0.01, FZ_T + 0.01, 1.4, 0.05);
    }
    m.paint(PAINT.base, 0.08, 0.45, 0.2, 0.25);
    if (b === 1) {
      hbar(m, F, z0 + 0.06, z0 + 1.1, D.ventY0, fsec(0.055, 0.06, 0.02));
      hbar(m, F, z0 + 2.4, z0 + L.bay - 0.06, D.ventY0, fsec(0.055, 0.06, 0.02));
      m.paint(PAINT.grey, 0.03, 0.5, 0.2);
      hbar(
        m,
        F,
        z0 + 1.0,
        z0 + 2.5,
        D.ventY0,
        section([
          [0.05, -0.04],
          [0.068, -0.04],
          [0.068, 0.04],
          [-0.005, 0.04],
          [-0.005, 0.022],
          [0.05, 0.022, 0.5],
        ]),
        0,
        0,
        true,
      );
      for (const u of [1.05, 2.45]) nut(m, F.p(z0 + u, D.ventY0, 0.068), F.N, 0.014);
    } else hbar(m, F, z0 + 0.06, z0 + L.bay - 0.06, D.ventY0, fsec(0.055, 0.06, 0.02), 0, 1.5);
  }
  sideLight(C, m);
  roofVents(C, m, Cv, vs0, vs1, ventBays, va, vb, open);
}
function sideLight(C, m) {
  const G = C.glass,
    br = C.br,
    F = C.E,
    { ventZ0: a, ventZ1: b, ventY0: y0, ventY1: y1 } = D;
  m.paint();
  for (const u of [a, b]) vbar(m, F, u, y0, FZ_T, fsec(0.045, 0.07, 0.02));
  hbar(m, F, a, b, (y1 + FZ_T) / 2 + 0.005, fsec(FZ_T - y1 + 0.01, 0.06, 0.015));
  const ang = 0.55,
    H = [L.x1 + 0.04, y1, 0],
    R = (p) => add(H, rotateAxis(sub(p, H), ZS, ang)),
    P = (u, y, o = 0) => R([L.x1 + 0.04 + o, y, u]);
  m.paint(PAINT.base, 0.05, 0.5);
  const fr = rectS(0.022, -0.022, 0.022),
    yr = y0 + 0.05,
    yt = y1 - 0.02,
    up = sub(P(0, 1), P(0, 0));
  for (const u of [a + 0.045, b - 0.045]) beamS(m, P(u, yr), P(u, yt), fr, ZS, { cap: true });
  for (const y of [yr, yt]) beamS(m, P(a + 0.025, y), P(b - 0.025, y), rectS(0.024, -0.02, 0.02), up, { cap: true });
  const nn = rotateAxis([-1, 0, 0], ZS, ang);
  for (let k = 0; k < 4; k++) {
    const u = mix(a + 0.05, b - 0.05, k / 4),
      v = u + (b - a - 0.1) / 4;
    if (k) beamS(m, P(u, yr), P(u, yt), rectS(0.012, -0.015, 0.015), ZS);
    G.pane(
      [0, 0.5, 1].map((t) => ({ a: P(u, mix(yr, yt, t)), b: P(v, mix(yr, yt, t)), n: nn, v: t * (yt - yr) })),
      v - u,
      0,
    );
    m.put(lightArch((b - a - 0.1) / 4), X.basis(ZS, up, nn, P((u + v) / 2, yt - 0.15)));
  }
  for (const u of [a + 0.2, b - 0.2])
    rodS(m, [L.x1 + 0.06, y1, u - 0.06], [L.x1 + 0.06, y1, u + 0.06], 0.015, 6, { cap: true });
  const zm = (a + b) / 2 + 0.1,
    pin = [L.x1 - 0.05, y0 + 0.03, zm],
    eye = P(zm, yr, -0.025),
    dir = norm(sub(pin, eye)),
    tail = madd(pin, dir, 0.12);
  br.paint(br.base, 0.05, 0.6);
  beamS(br, eye, tail, rectS(0.012, -0.006, 0.006), ZS, { cap: true });
  spinAx(
    br,
    tail,
    dir,
    [
      [0.012, 0],
      [0.018, 0.02],
      [0, 0.04],
    ],
    8,
  );
  rodS(br, [pin[0], y0, zm], [pin[0], pin[1] + 0.03, zm], 0.008, 6, { cap: true });
  cube(br, [pin[0] + 0.02, y0 + 0.025, zm], [0.1, 0.012, 0.1]);
  cube(br, eye, [0.03, 0.04, 0.03], null, { soft: true });
}
function roofVents(C, m, Cv, vs0, vs1, bays, va, vb, open) {
  const G = C.glass,
    H = Cv.p3(vs0, 0, 0.05);
  const E = Cv.p3(vs1, 0, 0.06),
    a0 = Math.atan2(E[1] - H[1], E[0] - H[0]),
    rr = d2(E, H) - 0.2,
    sa = a0 - 0.2,
    pr = 0.06;
  const sh = [H[0] + (rr - pr - 0.02) * Math.cos(sa), H[1] + (rr - pr - 0.02) * Math.sin(sa)];
  m.paint();
  const zA = D.ribs[1] + 0.25,
    zB = D.ribs[5] - 0.3;
  rodS(m, [sh[0], sh[1], zA], [sh[0], sh[1], zB], 0.018, 8, { step: 3 });
  const onRoof = [sh[0], mainRoof(sh[0]) - 0.27, 0];
  for (const z of D.ribs.slice(2, 5)) {
    const p = [sh[0], sh[1], z];
    beamS(m, p, [sh[0], Math.max(sh[1] + 0.05, onRoof[1]), z], boxS(0.04, 0.05), ZS);
    rodS(m, [sh[0], sh[1], z - 0.05], [sh[0], sh[1], z + 0.05], 0.035, 8, { cap: true });
  }
  const rk = proto('rack', (q) => {
    q.wear = 0.5;
    rack(q, arc(0, 0, rr, a0 + 0.03 - (a0 + open + 0.04 - sa), a0 + 0.03, 14), 0.055, 0.03, 0.022, 1);
  });
  for (const b of bays) {
    const za = D.ribs[b] + va,
      zb = D.ribs[b] + vb;
    m.paint(PAINT.base, 0.05, 0.4, 0.3, 0.4);
    const cs = rectS(0.025, -0.07, 0.03);
    for (const s of [vs0, vs1]) along(m, Cv, s, za, zb, cs, { cap: true });
    for (const z of [za, zb]) sweepS(m, roofPath(Cv, vs0, vs1, z), cs, ZS, { cap: true });
    const P = (s, z, o = 0) => add(H, rotateAxis(sub(Cv.p3(s, z, 0.06 + o), [H[0], H[1], 0]), ZS, open));
    m.paint();
    for (const z of [za + 0.02, zb - 0.02])
      sweepS(
        m,
        [0, 0.5, 1].map((t) => P(mix(vs0, vs1, t), z)),
        rectS(0.02, -0.02, 0.02),
        ZS,
        { cap: true },
      );
    for (const s of [vs0, vs1]) beamS(m, P(s, za), P(s, zb), rectS(0.022, -0.02, 0.02), [1, 0, 0], { cap: true });
    const n = 6,
      w = (zb - za) / n;
    for (let k = 0; k < n; k++) {
      const a = za + k * w;
      if (k)
        sweepS(
          m,
          [0, 0.5, 1].map((t) => P(mix(vs0, vs1, t), a)),
          TBAR,
          ZS,
        );
      G.pane(
        [1, 0.66, 0.33, 0].map((t) => {
          const s = mix(vs0, vs1, t),
            q = Cv.at(s);
          return {
            a: P(s, a + 0.006),
            b: P(s, a + w - 0.006),
            n: rotateAxis([-q[2], -q[3], 0], ZS, open),
            v: (1 - t) * (vs1 - vs0),
          };
        }),
        w - 0.012,
        0,
      );
    }
    for (const z of [za + 0.25, zb - 0.25]) {
      rodS(m, [H[0], H[1] - 0.01, z - 0.05], [H[0], H[1] - 0.01, z + 0.05], 0.022, 6, { cap: true });
      m.put(rk, rotIn(onXY(H[0], H[1], z), open));
      m.put(gear(pr, 10, 0.03), onXY(sh[0], sh[1], z));
      const zs = z + 0.07,
        att = Cv.p3(vs1, zs, -0.06);
      beamS(m, [sh[0], sh[1], zs], att, boxS(0.025, 0.04), ZS);
      rodS(m, [sh[0], sh[1], zs - 0.02], [sh[0], sh[1], zs + 0.02], 0.032, 8, { cap: true });
      cube(m, [H[0] + rr * Math.cos(a0 + open), H[1] + rr * Math.sin(a0 + open), z], [0.06, 0.08, 0.05], null, {
        soft: true,
      });
    }
  }
  const [cx, cz] = COLUMNS[0],
    zr = cz + 0.24,
    gy = 1.25,
    ky = sh[1] - 0.3;
  m.paint(PAINT.base, 0.04, 0.6, 0.2);
  cube(m, [cx, gy + 0.06, cz + 0.16], [0.16, 0.42, 0.07]);
  for (const y of [gy - 0.1, gy + 0.22])
    spinAt(
      m,
      [cx, y, cz],
      [
        [0.12, 0],
        [0.145, 0],
        [0.145, 0.04],
        [0.12, 0.04],
      ],
      24,
    );
  const gc = [cx + 0.03, gy + 0.2, zr];
  m.put(gear(0.13, 20, 0.028, 5), onXY(gc[0], gc[1], gc[2]));
  const pc = [gc[0] + 0.02, gc[1] - 0.175, zr];
  m.put(gear(0.05, 9, 0.04), onXY(...pc));
  rodS(m, [gc[0], gc[1], cz + 0.18], [gc[0], gc[1], zr + 0.04], 0.014, 6, { cap: true });
  rodS(m, [pc[0], pc[1], cz + 0.15], [pc[0], pc[1], zr + 0.09], 0.014, 6);
  m.put(handwheel(0.15), onXY(pc[0], pc[1], zr + 0.09));
  m.paint(PAINT.base, 0.05, 0.4, 0.1);
  const crank = [gc[0] + 0.08, gc[1] + 0.05, zr + 0.04];
  const top = [crank[0], ky - 0.25, crank[2]];
  rodS(m, crank, top, 0.012, 6, { step: 2.5 });
  nut(m, crank, ZS, 0.02);
  for (const y of [3.3, 5.6]) {
    spinAt(
      m,
      [cx, y, cz],
      [
        [0.1, 0],
        [0.118, 0],
        [0.118, 0.04],
        [0.1, 0.04],
      ],
      20,
    );
    beamS(
      m,
      [cx + 0.05, y + 0.02, cz + 0.1],
      [crank[0], y + 0.02, crank[2] + 0.02],
      rectS(0.02, -0.015, 0.015),
      [1, 0, 0],
      { cap: true },
    );
  }
  const bc = [crank[0] - 0.25, ky - 0.25 + 0.0, crank[2]],
    lev = [sh[0] + 0.06, sh[1] - 0.28, crank[2]];
  m.put(
    proto('crank', (q) =>
      plate(
        q,
        [
          [-0.05, -0.05],
          [0.28, -0.025],
          [0.28, 0.025],
          [0.05, 0.05],
          [0.025, 0.28],
          [-0.025, 0.28],
        ],
        0.02,
      ),
    ),
    onXY(bc[0], bc[1], bc[2]),
  );
  nut(m, bc, ZS, 0.025);
  beamS(m, [bc[0], bc[1] + 0.25, bc[2]], lev, rectS(0.012, -0.018, 0.018), ZS, { cap: true });
  beamS(m, [sh[0], sh[1], bc[2]], [lev[0] + 0.006, lev[1] - 0.03, lev[2]], rectS(0.014, -0.025, 0.025), ZS, {
    cap: true,
  });
  beamS(m, [bc[0], bc[1], bc[2] - 0.02], [cx - 0.06, bc[1], cz + 0.08], boxS(0.04, 0.05), [0, 1, 0]);
}

function repairs(C, m, Cv) {
  const z = rz,
    { inner } = haunchShape(Cv);
  const at = (y) => {
    for (let i = 1; i < inner.length; i++) if (inner[i][1] <= y) return i;
    return inner.length - 1;
  };
  const i0 = at(5.0),
    pc = inner[i0],
    ta = Math.atan2(inner[i0 + 1][1] - inner[i0 - 1][1], inner[i0 + 1][0] - inner[i0 - 1][0]);
  const fish = proto('fish', (q) => {
    q.joint = 0.5;
    q.wear = 0.6;
    for (const s of [-1, 1]) {
      for (const h of [-1, 1])
        plate(
          q,
          [
            [h * 0.012, -0.06],
            [h * 0.3, -0.06],
            [h * 0.34, -0.03],
            [h * 0.34, 0.06],
            [h * 0.3, 0.1],
            [h * 0.012, 0.1],
          ],
          0.016,
          { z: s * 0.066 },
        );
    }
    for (const s of [-1, 1]) {
      for (const u of [-0.24, -0.1, 0.1, 0.24])
        for (const v of [-0.025, 0.065]) nut(q, [u, v, s * 0.074], [0, 0, s], 0.017);
    }
    for (const u of [-0.17, 0.17]) cube(q, [u, -0.07, 0], [0.05, 0.025, 0.16]);
    q.paint(PAINT.dark, 0, 1, 0.8, 1);
    cube(q, [0, 0.02, 0], [0.1, 0.15, 0.138]);
  });
  m.paint(PAINT.oxide, 0.04, 0.3, 0.4, 0.6);
  m.put(fish, rotIn(onXY(pc[0], pc[1], z), ta), false);
  const cp = c2(Cv, crackS, -0.27),
    ca = Cv.at(crackS);
  m.put(fish, rotIn(onXY(cp[0], cp[1], z), Math.atan2(-ca[2], ca[3])), false);
  const i1 = at(3.9),
    head = [inner[i1][0] - 0.06, inner[i1][1] - 0.03, z],
    y0 = L.plinth + 0.04,
    foot = [L.x1 - 0.42, y0 + 0.3, z];
  m.paint([0.085, 0.07, 0.056], 0.05, 0.6, 0.4, 0.2);
  const T = norm(sub(head, foot));
  cube(m, [foot[0] + 0.12, foot[1] - 0.11, z], [0.4, 0.03, 0.2]);
  for (const s of [-1, 1])
    beamS(
      m,
      [foot[0] - 0.04, foot[1] - 0.13, z + s * 0.07],
      [L.x1 - 0.26, y0 + 0.03, z + s * 0.07],
      boxS(0.03, 0.04),
      ZS,
      { cap: true },
    );
  cube(m, [L.x1 - 0.25, y0 + 0.02, z], [0.08, 0.04, 0.24], null, { skip: '-y' });
  for (const s of [-1, 1]) nut(m, [foot[0] - 0.02, foot[1] - 0.095, z + s * 0.075], [0, 1, 0], 0.013);
  spinAx(
    m,
    foot,
    T,
    [
      [0.06, -0.1],
      [0.06, 0.0],
      [0.035, 0.04],
      [0.026, 0.06],
    ],
    10,
  );
  rodS(m, foot, madd(foot, T, 0.4), 0.024, 8);
  spinAx(
    m,
    madd(foot, T, 0.2),
    T,
    [
      [0.02, 0],
      [0.05, 0],
      [0.05, 0.05],
      [0.02, 0.05],
    ],
    6,
  );
  rodS(m, madd(madd(foot, T, 0.22), [0, 0, 1], -0.13), madd(madd(foot, T, 0.22), [0, 0, 1], 0.13), 0.011, 6, {
    cap: true,
  });
  spinAx(
    m,
    madd(foot, T, 0.34),
    T,
    [
      [0.03, 0],
      [0.05, 0.03],
      [0.05, 0.1],
      [0.042, 0.12],
    ],
    10,
  );
  rodS(m, madd(foot, T, 0.44), madd(head, T, -0.12), 0.042, 10, { step: 1.5 });
  for (const s of [-1, 1]) cube(m, [head[0] + 0.03, head[1] - 0.03, z + s * 0.07], [0.16, 0.2, 0.016]);
  cube(m, madd(head, T, -0.11), [0.12, 0.05, 0.14], null, { soft: true });
  nut(m, [head[0] + 0.03, head[1] - 0.03, z + 0.078], ZS, 0.02);
  nut(m, [head[0] + 0.03, head[1] - 0.03, z - 0.078], [0, 0, -1], 0.02);
  const mid = mix3(foot, head, 0.25);
  beamS(m, mid, [POST_X - 0.1, mid[1], z], boxS(0.05, 0.016), [0, 1, 0], { cap: true });
  spinAx(
    m,
    madd(mid, T, -0.04),
    T,
    [
      [0.042, 0],
      [0.055, 0.005],
      [0.055, 0.075],
      [0.042, 0.08],
    ],
    10,
  );
  const ya = 5.2,
    yb = 5.9;
  m.paint(PAINT.grey, 0.04, 0.45, 0.2);
  tieRod(m, [L.x0 + 0.36, yb, z + 0.0], [haunchX(ya) - 0.15, ya, z], { at: 0.78, k: 1.0, r: 0.017 });
  cube(m, [L.x0 + 0.2, yb, z], [0.04, 0.32, 0.32]);
  for (const a of [-1, 1]) for (const b of [-1, 1]) nut(m, [L.x0 + 0.22, yb + a * 0.11, z + b * 0.11], [1, 0, 0], 0.02);
}

export function buildIron(C) {
  clearProtos();
  HAUNCH_CACHE = null;
  const Cv = Cv0;
  D.TIES = [D.ribs[2], D.ribs[3], D.ribs[4]];
  C.ground = groundH;
  C.purlins = PURLINS;
  C.E = frame([L.x1, 0, 0], [0, 0, 1], [-1, 0, 0]);
  const m = new Iron(1 << 18),
    br = new Iron(2048, [0.48, 0.35, 0.17]);
  C.br = br;
  const mark = (k, f) => {
    if (FR.drop.includes(k)) return;
    const v = m.n,
      t = m.tris;
    f();
    if (C.ironStats) C.ironStats[k] = [m.n - v, m.tris - t];
  };
  mark('frame', () => frameMain(C, m, Cv));
  mark('eaves', () => eaves(C, m, Cv));
  mark('girder', () => girder(C, m, Cv));
  mark('glazing', () => glazing(C, m, Cv));
  mark('repairs', () => repairs(C, m, Cv));
  mark('gables', () => buildGables(C, m, Cv, { arch: lightArch, girderX: GIRDER_X, girderY: G_BOT }));
  mark('arch', () => buildArch(C, m));
  mark('wing', () => buildWing(C, m, wingCurve()));
  finish(m, 0, m.n, LEAKS);
  emit(m, C.iron, [0.05, 0.072, 0.061]);
  if (C.brass) emit(br, C.brass, MATS.brass || br.base);
  else emit(br, C.metal, MATS.metal);
  C.leaks = LEAKS;
}
