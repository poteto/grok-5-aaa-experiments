import * as Lay from '../pinned/layout.js';
import { L, clamp, mix, wingRoof } from '../pinned/layout.js';
import { X } from './kit.js';
import { D, frame } from './arch-geo.js';
import {
  PI,
  PAINT,
  onXY,
  rotIn,
  onF,
  section,
  mirrorP,
  rectS,
  boxS,
  bulbT,
  sweepS,
  rodS,
  cube,
  spinAt,
  spinAx,
  nut,
  cb,
  ring,
  bez,
  ell,
  resamp,
  lod,
} from './arch-iron-geo.js';
import { proto, gore, offset } from './arch-iron-cast.js';
import {
  ZS,
  TCHEAP,
  TC_IN,
  vbar,
  hbar,
  fsec,
  roofPath,
  along,
  extZ,
  dirty,
  roofPanes,
  vPanes,
  gutter,
  downpipe,
  roofXF,
} from './arch-iron-parts.js';

const COR = Lay.CORRIDOR || {};
export function wingPlan() {
  const len = L.wz1 - L.wz0,
    n = COR.bays || Math.max(1, Math.round(len / 2.625)),
    bay = len / n;
  return {
    n,
    bay,
    ribs: Array.from({ length: n + 1 }, (_, i) => L.wz1 - i * bay),
    gate: COR.threshold?.z ?? L.wz1 - 4 * bay,
  };
}
const RD = 0.11,
  WEB = 0.14;

export const HANG = (Lay.SITES || []).find((s) => s.kind === 'hang')?.at || [-1.35, 2.7, -10.8];
export function wingLeaks() {
  const P = wingPlan(),
    out = [],
    r3 = (p) => p.map((v) => +v.toFixed(3));
  const src = (Lay.ROOF_LEAKS || []).filter((l) => l.p && l.p[2] < L.wz1 && l.p[2] > L.wz0);
  const base = src.length
    ? src.map((l) => [l.p[0], l.p[2], l.r ?? 0.6, l.strength ?? 0.8])
    : [[mix(L.wx0, L.wx1, 0.32), L.wz1 - P.bay * 2.3, 0.8, 0.8]];
  for (const [x, z, r, s] of base) out.push({ p: r3([x, wingRoof(x) - 0.12, z]), r, strength: s, kind: 'roof-leak' });
  out.push({ p: r3([L.wx0 + 0.15, L.wTop - 0.18, L.wz1 - 2.8]), r: 0.45, strength: 0.8, kind: 'gutter-joint' });
  out.push({
    p: r3([L.wx1 - 0.1, D.wingPlinth + 0.06, P.ribs[Math.min(2, P.n - 1)]]),
    r: 0.2,
    strength: 0.7,
    kind: 'post-base',
  });
  return out;
}

export function buildWing(C, m, Cv) {
  const { n, bay, ribs, gate } = wingPlan(),
    G = C.glass,
    F = frame([L.wx1, 0, 0], [0, 0, 1], [-1, 0, 0]),
    pl = D.wingPlinth,
    tr = mix(pl, L.wEave, 0.62);
  const old = m.base;
  m.base = PAINT.old;
  m.accent = false;
  const wet = (z) => (z > gate ? 1 : 0);
  const paint = (z, wear = 0.35) =>
    m.paint(wet(z) ? PAINT.old : [0.08, 0.11, 0.095], 0.1, wear, wet(z) ? 0.45 : 0.15, wet(z) ? 0.15 : 0);
  const chordA = section(
    mirrorP([
      [0.012, -RD],
      [0.012, -0.07, 0.5],
      [0.055, -0.06],
      [0.055, -0.035],
    ]),
    0.2,
  );
  const chordB = section(
    mirrorP([
      [0.04, -RD - WEB - 0.035],
      [0.045, -RD - WEB - 0.015],
      [0.012, -RD - WEB],
    ]).map((p) => [p[0], p[1] + RD + WEB + 0.015]),
    0.2,
  );
  const post = section(
    mirrorP([
      [0.05, -RD],
      [0.05, -RD + 0.025],
      [0.014, -RD + 0.03, 0.5],
      [0.014, -0.055, 0.5],
      [0.05, -0.05],
      [0.05, -0.03],
    ]),
    0.2,
  );
  const at = (s, off) => Cv.p3(s, 0, off).slice(0, 2),
    mid = -RD - WEB - 0.012,
    s0 = 0.3,
    sH = Cv.total - 1.35,
    nC = Math.max(4, Math.round((sH - s0) / 0.32));
  const cell = (sH - s0) / nC;
  const eyelet = proto('weye', (q) =>
    cb(q, ell(0, 0, cell / 2 - 0.012, WEB / 2 - 0.006, 0, PI * 2, 14), 0.028, 0.026, { loop: true, k: 4 }),
  );
  const roofOnly = proto('wroof', (q) =>
    sweepS(q, roofPath(Cv, 0.12, Cv.total, 0, 1.0, 0.08), post, ZS, { cap: true }),
  );
  const full = (orn) =>
    proto('wfull' + orn, (q) => {
      sweepS(q, roofPath(Cv, 0.12, Cv.total, 0, 1.0, 0.06), chordA, ZS, { cap: true });
      sweepS(
        q,
        [
          [L.wx1, L.wEave + 0.04, 0],
          [L.wx1, 1.6, 0],
          [L.wx1, pl, 0],
        ],
        post,
        ZS,
        { cap: true },
      );
      const A = at(sH, mid),
        c = Cv.at(sH),
        dx = c[3],
        dy = -c[2],
        B = [L.wx1 - RD - 0.02, L.wEave - 0.8];
      const K = bez(A, [A[0] + dx * 0.55, A[1] + dy * 0.55 - 0.12], [B[0] - 0.42, B[1] + 0.45], B, 24);
      sweepS(q, [...roofPath(Cv, 0.15, sH, 0, 1.0, 0.06, mid), ...K.slice(1).map((p) => [...p, 0])], chordB, ZS, {
        cap: true,
      });
      for (let i = 0; i < nC; i++) {
        const s = s0 + cell * (i + 0.5);
        const p = at(s, -RD - WEB / 2),
          c1 = Cv.at(s),
          g = Math.atan2(-c1[2], c1[3]);
        q.put(eyelet, rotIn(onXY(p[0], p[1], 0), g));
        cb(q, [at(s + cell / 2, -RD + 0.01), at(s + cell / 2, mid)], 0.028, 0.022);
      }
      const O = [at(sH, -RD), at(Cv.total - 0.05, -RD), [L.wx1 - RD, B[1]]];
      const fill = (Ch, Out, sg) => {
        lod(
          1,
          () =>
            gore(q, offset(resamp(Ch, 30), sg * 0.02).slice(5, -2), offset(Out, -sg * 0.01), {
              t: 0.028,
              w: 0.038,
              tall: 0.17,
            }),
          !orn,
          orn ? 1.4 : 0.3,
        );
      };
      fill(K, O, 1);
      cube(q, [B[0], B[1] - 0.02, 0], [0.07, 0.08, 0.12]);
      q.joint = 0.5;
      q.wear = 0.55;
      cube(q, [L.wx1 - 0.06, pl + 0.015, 0], [0.16, 0.03, 0.2], null, { skip: '-y' });
      cube(q, [L.wx1 - 0.07, pl + 0.1, 0], [0.12, 0.15, 0.13], null, { skip: '-y' });
      for (const s of [-1, 1]) nut(q, [L.wx1 - 0.1, pl + 0.03, s * 0.083], [0, 1, 0], 0.012);
      cube(q, [L.wx0 + 0.18, L.wTop - 0.2, 0], [0.16, 0.24, 0.14]);
    });
  ribs.forEach((z0, i) => {
    paint(z0);
    const z = i === 0 ? z0 - 0.05 : i === n ? z0 + 0.05 : z0,
      end = i === 0 || i === n || Math.abs(z0 - gate) < 0.05;
    m.put(end ? roofOnly : full(!!wet(z0)), X.translate(0, 0, z));
    if (i === 0)
      sweepS(
        m,
        [
          [L.wx1, L.wEave + 0.04, z],
          [L.wx1, pl, z],
        ],
        post,
        ZS,
        { cap: true },
      );
  });
  const np = Math.max(2, Math.round(Cv.total / 2.2) - 1),
    ps = bulbT(0.08, 0.1, -0.035),
    PS = [],
    hangHere = HANG[0] > L.wx0 + 0.5 && HANG[0] < L.wx1 - 0.3 && HANG[2] < L.wz1 && HANG[2] > L.wz0;
  for (let k = 1; k <= np; k++) PS.push((Cv.total * k) / (np + 1));
  let hp = 0;
  if (hangHere) {
    const s = Cv.sAtX(HANG[0]);
    hp = PS.reduce((b, v, i) => (Math.abs(v - s) < Math.abs(PS[b] - s) ? i : b), 0);
    if (Math.abs(PS[hp] - s) < 0.5) PS[hp] = Cv.sAtX(HANG[0] + Cv.at(s)[2] * 0.13);
  }
  const cleat = proto('wcleat', (q) => {
    for (const sd of [-1, 1]) cube(q, [sd * 0.03, -0.0, 0], [0.05, 0.07, 0.08]);
  });
  for (const s of PS) {
    for (let b = 0; b < n; b++) {
      paint(ribs[b] - 1);
      along(m, Cv, s, ribs[b + 1], ribs[b], ps);
    }
    for (let i = 1; i < n; i++) {
      paint(ribs[i]);
      m.put(cleat, roofXF(Cv, s, ribs[i], -0.09));
    }
  }
  if (hangHere) {
    paint(HANG[2]);
    hanger(m, HANG, Cv.p3(PS[hp], HANG[2], -0.13));
  }
  paint(L.wz1 - 1);
  extZ(
    m,
    section([
      [0.02, -0.1],
      [0.02, 0.04],
      [-0.1, 0.04],
      [-0.11, 0],
      [-0.09, -0.1],
    ]),
    L.wz0,
    L.wz1,
    2.6,
    true,
    L.wx1,
    L.wEave,
  );
  gutter(m, L.wx1 + 0.02, L.wEave - 0.1, L.wz0 - 0.1, L.wz1, 0.85);
  for (let i = 2; i < n; i += 3)
    downpipe(m, L.wx1 + 0.15, L.wEave - 0.1, ribs[i] - 0.6, L.wx1 + 0.06, L.wx1 + 0.38, pl, false);
  paint(L.wz1 - 1, 0.45);
  m.wet = 0.6;
  m.joint = 0.7;
  extZ(m, boxS(0.16, 0.2), L.wz0, L.wz1, 3, true, L.wx0 + 0.08, L.wTop - 0.08);
  const nl = 6 * Math.max(1, Math.round(bay / 2.6)),
    pitch = bay / nl;
  const TB = section(
    [
      [0.011, -0.05],
      [0.02, -0.006],
      [0, 0.014],
      [-0.02, -0.006],
      [-0.011, -0.05],
    ],
    -0.1,
  );
  const grp = 3,
    aw = pitch * grp,
    ah = L.wEave - 0.1 - tr,
    head = proto('warch', (q) => {
      cb(q, ell(0, 0, aw / 2 - 0.02, ah, 0, PI, 20), 0.032, 0.03);
      for (const s of [-1, 1]) ring(q, s * (aw / 2 - 0.12), ah - 0.1, Math.min(0.095, ah * 0.2), 0.022, 0.026, 18);
    });
  for (let b = 0; b < n; b++) {
    const z0 = ribs[b + 1];
    paint(z0 + 0.1);
    hbar(m, F, z0, z0 + bay, pl + 0.025, fsec(0.05, 0.08, 0.02, true));
    hbar(m, F, z0, z0 + bay, tr, fsec(0.045, 0.05, 0.015, true));
    for (let k = 0; k < nl; k += grp) m.put(head, onF(F, z0 + (k + grp / 2) * pitch, tr, 0.016));
    for (let k = 0; k < nl; k++) {
      const za = z0 + k * pitch,
        zb = za + pitch,
        d = wet(za) ? 0.3 : 0.12;
      if (k % 3 === 0) paint(za, 0.3);
      if (k) {
        sweepS(m, roofPath(Cv, 0.05, Cv.total, za, 1.3, 0.08), wet(za) ? TB : TCHEAP, ZS);
        vbar(m, F, za, pl, L.wEave, TC_IN);
      }
      roofPanes(
        G,
        Cv,
        za,
        zb,
        Cv.total,
        0.08,
        1.3,
        (i) =>
          !wet(za) && b % 3 === 0 && k === 2 && i === 1 ? 1 : dirty(G.i + 9, i === 0 ? d + 0.15 : d, za, i * 1.3),
        2,
      );
      vPanes(G, F, za, zb, pl + 0.04, tr, tr, 1.2, d * 0.5);
      vPanes(G, F, za, zb, tr, L.wEave, L.wEave, 1.2, d * 0.35);
    }
  }
  paint(L.wz1 - 1);
  sweepS(m, roofPath(Cv, 0.1, Cv.total, L.wz1 + 0.1, 1.2, 0.12), rectS(0.12, -0.02, 0.03), ZS, { cap: true });
  m.base = old;
  m.accent = true;
}

function hanger(m, end, top) {
  const [x, y, z] = end,
    q = proto('hangfit', (e) => {
      spinAx(
        e,
        [0, 0, 0],
        [1, 0, 0],
        [
          [0, -0.2],
          [0.016, -0.19],
          [0.018, -0.175],
          [0.012, -0.16],
          [0.012, 0.16],
          [0.018, 0.175],
          [0.016, 0.19],
          [0, 0.2],
        ],
        8,
      );
      spinAt(
        e,
        [0, 0, 0],
        [
          [0.012, -0.012],
          [0.022, 0],
          [0.016, 0.03],
          [0.01, 0.05],
        ],
        8,
      );
      ring(e, 0, 0.1, 0.05, 0.02, 0.02, 16, { k: 6 });
      for (const s of [-1, 1])
        cb(e, bez([s * 0.04, 0.075], [s * 0.07, 0.03], [s * 0.1, 0.008], [s * 0.14, 0.005], 6), 0.02, 0.018);
    });
  m.put(q, onXY(x, y, z));
  const a = [x, y + 0.15, z];
  rodS(m, a, top, 0.011, 8);
  cube(m, [top[0], top[1] + 0.005, z], [0.07, 0.05, 0.07]);
  spinAt(
    m,
    [top[0], top[1] - 0.08, z],
    [
      [0.011, 0],
      [0.02, 0.03],
      [0.02, 0.06],
    ],
    8,
  );
}
