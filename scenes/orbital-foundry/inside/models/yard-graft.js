//
import { T, M, RX, xfP, cbox, rbox, box, rod, add, madd, lerp3, frameY, X, Y, Z, norm } from './yard-geo.js';
import {
  girder,
  girderFrames,
  loft,
  secRect,
  taper,
  collar,
  pinJoint,
  ram,
  strut,
  tone,
  unitFace,
  hash1,
  resetTone,
} from './yard-truss.js';
import { pressureModule } from './yard-dockfit.js';
import { cylAlong } from './yard-parts.js';
import { moduleWorks } from '../layers/hull/drive-works.js';
const alongX = (x, y, z) => frameY(X, [x, y, z], Y);

export const OFF = [-300, -12, 0]; //
const one = (kit, at, fn) => kit.merge(T(0, 0, 0), fn, { at });

//
export function panes(p, c, along, up, n, cols, rows, seed, pitch = 1.9) {
  box2(p.g('dRecess'), c, along, up, n, cols * pitch + 1, rows * pitch + 0.8, 0.5);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const grp = hash1(seed * 3.1 + Math.floor(i / 3) * 5.7 + Math.floor(j / 2) * 1.3),
        h = hash1(seed + i * 2.17 + j * 9.1);
      const mat = grp > 0.4 && h > 0.18 ? (h > 0.7 ? 'gPaneDim' : 'gPane') : 'gGlass';
      const q = madd(madd(madd(c, along, (i - (cols - 1) / 2) * pitch), up, (j - (rows - 1) / 2) * pitch), n, 0.3);
      box2(p.g(mat), q, along, up, n, pitch * 0.62, pitch * 0.55, 0.2);
    }
}
const box2 = (g, c, a, u, n, w, h, d) =>
  box(g, ...[0, 1, 2].map((k) => Math.abs(a[k]) * w + Math.abs(u[k]) * h + Math.abs(n[k]) * d + 0.01), c);

//
//
export function service(p, c, [w, h, d], seed, mat = 'gCloth') {
  const gj = p.g('dJoint'),
    ch = Math.min(1.2, h * 0.12);
  cbox(gj, w - 0.8, h - 1.6, d - 1, 0.8, c);
  const k = (hash1(seed) - 0.5) * 0.1,
    cuts = [0, 0.3 + k, 0.54, 0.78 - k, 1];
  const mats = [mat, 'gClothB', seed % 2 ? 'dTankGold' : 'dTankSilver', seed % 2 ? 'dTankSilver' : 'dTankGold'];
  cuts.slice(1).forEach((t, i) => {
    const x0 = c[0] - w / 2 + w * cuts[i],
      x1 = c[0] - w / 2 + w * t;
    const hh = i === 3 ? h * 0.84 : h - (i === 2 ? 0.8 : 0),
      dd = i === 3 ? d - 1.2 : d - (i === 2 ? 0.5 : 0);
    rbox(tone(p.g(mats[i])), x1 - x0 - 0.4, hh, dd, ch, 2, [(x0 + x1) / 2, c[1], c[2]]);
    if (i === 2)
      for (const s of [0.3, 0.7])
        box(p.g('yCableOrange'), 0.35, hh + 0.16, dd + 0.16, [x0 + (x1 - x0) * s, c[1], c[2]]);
  });
  //
  for (const s of [-1, 1]) box(gj, w * 0.8, 0.9, d + 0.3, [c[0] - w * 0.1, c[1] + s * (h / 2 - 0.2), c[2]]);
  const mid = -w * 0.23,
    cols = Math.max(3, Math.floor((w * 0.44) / 1.8)),
    rows = h > 10 ? 2 : 1;
  panes(p, add(c, [mid, h * 0.12, d / 2 - 0.1]), X, Y, Z, cols, rows, seed, 1.8);
  panes(
    p,
    add(c, [-w / 2 + 0.15, h * 0.08, 0]),
    Z,
    Y,
    [-1, 0, 0],
    Math.max(3, Math.floor((d * 0.6) / 1.8)),
    rows,
    seed + 4,
    1.8,
  );
  if (h > 10) {
    //
    const y = c[1] - h * 0.22,
      z = c[2] + d / 2 + 0.8,
      a = c[0] + mid - cols * 0.9,
      b = c[0] + mid + cols * 0.9,
      g = p.g('dMech');
    rod(g, [a, y, z], [b, y, z], 0.2, 6);
    for (const x of [a, (a + b) / 2, b]) rod(g, [x, y, z], [x, y, z - 1], 0.16, 5);
    unitFace(
      p,
      frameY(Z, add(c, [w * 0.39 - (k * w) / 2, 0, d / 2 - 0.7]), X),
      w * (0.22 + k) - 2,
      h * 0.55,
      seed + 9,
      { cell: 2.6, depth: 1.3, mats: ['dJoint', 'sRad', 'dRib', 'dTankGold'] },
    );
  }
  unitFace(p, frameY(Y, add(c, [mid, h / 2 - 0.1, 0]), X), w * 0.5, d * 0.6, seed, {
    cell: 3.5,
    depth: 2,
    mats: ['dTankGold', 'gCloth', 'sRad', 'dTankSilver', 'dJoint'],
  });
}

export function buildGraft(kit, at) {
  resetTone(311);
  //
  one(kit, [-690, -100, -90], (p) => {
    const gj = p.g('dJoint'),
      lo = -56;
    const posts = [
      [-70, -50, -39],
      [-20, -35, -34],
      [-10, -50, -40],
      [40, -50, -37],
      [0, -50, -33],
      [-60, -110, -26],
      [30, -110, -32],
    ];
    const A = at([-80, lo, -45]),
      B = at([50, lo, -45]);
    girder(
      p,
      [
        [...A, 12, 12],
        [...B, 12, 12],
      ],
      at.z,
      {
        bay: 14,
        cw: 3,
        chord: 'dKeel',
        clad: [
          [0.1, 0.4],
          [0.7, 0.9],
        ],
        core: 'dKeel',
        coreK: 0.7,
      },
    );
    for (const sx of [-62, 30]) {
      const q = at([sx, lo, -50]),
        a = [q[0], -100, -18],
        k = [q[0], q[1] - 2, -95];
      girder(
        p,
        [
          [...a, 14, 16],
          [...k, 13, 13],
          [...q, 12, 12],
        ],
        X,
        { r: 14, segs: 3, bay: 13, cw: 3, chord: 'dKeel', clad: [] },
      );
      strut(p.g('dRib'), gj, [a[0] + (sx < 0 ? 45 : -40), -100, -14], add(k, [0, -2, 0]), 2);
      const [px, pz, py] = posts.find((s) => s[1] < -100 && Math.abs(s[0] - sx) < 8),
        f = [q[0], q[1] - 1, at([sx, lo, pz])[2]];
      taper(gj, f, at([px, py - 6, pz]), 5, 5, 4, 4);
    }
    for (const [px, pz, py] of posts.slice(0, 5)) {
      taper(gj, at([px, lo + 3, -45]), at([px, py - 6, pz]), 5, 5, 3.5, 3.5);
      cbox(p.g('dMech'), 5, 2.5, 5, 0.3, at([px, py - 5.5, pz]));
    }
  });
  //
  one(kit, [-560, -80, 20], (p) => {
    moduleWorks(p, [-569, -83, 19], [32, 14, 14], 3);
    for (const x of [-578, -560]) taper(p.g('dJoint'), [x, -92, 6], [x, -88, 22], 3, 4, 2, 2);
    moduleWorks(p, [-496, -82, 18], [28, 13, 12], 8);
    for (const x of [-504, -488]) taper(p.g('dJoint'), [x, -92, 6], [x, -88, 21], 3, 4, 2, 2);
  });
  one(kit, [-120, -80, 20], (p) => {
    service(p, [-150, -78, 18], [26, 11, 12], 21);
    for (const x of [-158, -142]) taper(p.g('dJoint'), [x, -86, 6], [x, -83, 21], 3, 4, 2, 2);
  });
}
