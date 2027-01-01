import { MAT } from './mats.js';
import { xfT, lerp, norm, cross, sub, dot } from './geo.js';
import { latheX, bolt, coupler, airHose, grabIrons } from './parts.js';
import { LOCO } from './locoSpec.js';
import { TAG } from './locoWheel.js';
import { K } from '../hero/locoMap.js';
const X = (s) => -s;
export const PILOT = {
  beamX: X(LOCO.frameFront),
  deckY: LOCO.beamY + 0.23,
  deckBack: X(LOCO.sbFront + 0.3),
  stairTop: X(LOCO.sbFront + 0.15),
  zi: 0.9,
  zo: 1.4,
};
function tread(g, x0, x1, y, z0, z1, o = {}) {
  const th = o.th ?? 0.022;
  g.mat[2] = TAG.step;
  g.boxMM([x0, y - th, z0], [x1, y, z1], 0.004);
  const m0 = g.mat.slice(),
    c0 = g.col.slice();
  g.mat[2] = K.bright;
  g.boxMM([x1 - 0.035, y - th - 0.01, z0], [x1 + 0.006, y + 0.008, z1], 0.004);
  g.mat = m0;
  g.col = c0;
  if (g.lod > 0) {
    g.mat[2] = 0;
    return;
  }
  const n = Math.max(2, Math.round((x1 - x0) / 0.045));
  for (let i = 0; i < n; i++) {
    const x = lerp(x0 + 0.025, x1 - 0.025, n === 1 ? 0.5 : i / (n - 1));
    g.boxMM([x - 0.006, y - 0.002, z0 + 0.02], [x + 0.006, y + 0.007, z1 - 0.02], 0.002);
  }
  g.mat[2] = 0;
}
function stair(g) {
  const L = LOCO,
    P = PILOT;
  const yTop = L.runY + 0.012,
    yBot = P.deckY;
  const nr = 4,
    rise = (yTop - yBot) / nr,
    go = 0.19;
  const x0 = P.stairTop;
  const zi = P.zi,
    zo = P.zo;
  g.m(MAT.PAINT, 1);
  g.tint(0.1, 0.1, 0.1);
  const nose = (k) => [x0 + k * go + 0.03, yTop - k * rise];
  const slope = rise / go;
  const lineY = (x) => yTop + 0.03 - (x - (x0 + 0.03)) * slope;
  const xFoot = x0 + 0.03 + (yTop + 0.03 - yBot) / slope;
  const depth = 0.16;
  for (const z of [zi, zo]) {
    const xa = x0 - 0.14;
    const pr = [
      [xa, yTop - 0.015],
      [x0 + 0.03 + 0.045 / slope, yTop - 0.015],
      [xFoot, yBot],
      [xFoot - depth / slope, yBot],
      [xa, Math.min(lineY(xa) - depth, yTop - 0.06)],
    ];
    g.push(xfT(0, 0, z));
    g.extrude(pr, -0.014, 0.014, 0.005);
    g.pop();
    g.boxMM([xFoot - depth / slope - 0.02, yBot, z - 0.04], [xFoot + 0.03, yBot + 0.012, z + 0.04], 0.003);
    if (g.lod === 0)
      for (const dx of [-0.1, 0.0])
        bolt(g, [xFoot + dx, yBot + 0.012, z + (z > 1.2 ? -0.025 : 0.025)], [0, 1, 0], 0.011);
  }
  for (let k = 1; k < nr; k++) {
    const y = yTop - k * rise;
    const xb = nose(k)[0],
      xa = xb - go - 0.04;
    tread(g, xa, xb, y, zi + 0.008, zo - 0.008);
    if (g.lod === 0)
      for (const z of [zi + 0.008, zo - 0.008]) {
        const s = z < 1.2 ? 1 : -1;
        g.boxMM(
          [xa + 0.03, y - 0.06, Math.min(z, z + s * 0.03)],
          [xb - 0.04, y - 0.022, Math.max(z, z + s * 0.03)],
          0.003,
        );
      }
  }
  g.m(MAT.STEEL, 1);
  g.tint(0.55, 0.55, 0.55);
  g.mat[2] = TAG.grab;
  const rz = zo + 0.035,
    rh = 0.8;
  const xr0 = x0 - 0.1,
    xr1 = xFoot - 0.05;
  const ry = (x) => lineY(x) + rh;
  g.pipe(
    [
      [xr0, yTop - 0.03, rz],
      [xr0, ry(x0 + 0.03), rz],
      [x0 + 0.03, ry(x0 + 0.03), rz],
      [xr1, ry(xr1), rz],
      [xr1, yBot, rz],
    ],
    0.022,
    0.07,
    8,
  );
  g.pipe(
    [
      [xr0, yTop - 0.03, zi - 0.03],
      [xr0, ry(x0 + 0.03) - 0.1, zi - 0.03],
      [xr1, ry(xr1) - 0.1, zi - 0.03],
      [PILOT.beamX - 0.08, yBot + 0.75, zi - 0.03],
      [PILOT.beamX - 0.08, yBot + 0.75, 0.35],
      [PILOT.beamX - 0.08, yBot, 0.35],
    ],
    0.022,
    0.08,
    8,
  );
  g.rod([PILOT.beamX - 0.08, yBot, zi - 0.03], [PILOT.beamX - 0.08, yBot + 0.75, zi - 0.03], 0.02, 6);
  const xm = (x0 + xr1) / 2;
  g.rod([xm, lineY(xm) - 0.08, rz], [xm, ry(xm), rz], 0.02, 6);
  g.rod([xm, lineY(xm) - 0.08, rz], [xm, lineY(xm) - 0.08, zo], 0.013, 6);
  g.mat[2] = 0;
  g.tint([1, 1, 1]);
}
export function frontEnd(g) {
  const L = LOCO,
    P = PILOT;
  const bx = P.beamX;
  g.m(MAT.PAINT, 4);
  g.tint(0.27, 0.14, 0.12);
  g.mat[2] = K.red;
  g.boxMM([bx - 0.2, L.beamY - 0.2, -1.45], [bx, L.beamY + 0.2, 1.45], 0.015, { sub: 0.4 });
  g.mat[2] = 0;
  g.m(MAT.IRON, 0);
  g.tint([1, 1, 1]);
  for (const y of [L.beamY + 0.17, L.beamY - 0.17])
    g.boxMM([bx - 0.005, y - 0.025, -1.45], [bx + 0.008, y + 0.025, 1.45], 0.003);
  for (let i = 0; i < 9; i++) {
    const z = -1.32 + i * 0.33;
    if (Math.abs(z) < 0.3) continue;
    for (const y of [L.beamY + 0.17, L.beamY - 0.17]) bolt(g, [bx + 0.008, y, z], [1, 0, 0], 0.018);
  }
  for (const s of [-1, 1])
    g.boxMM([bx - 0.21, L.beamY - 0.21, s * 1.45 - 0.01], [bx + 0.01, L.beamY + 0.21, s * 1.45 + 0.01], 0.004);
  for (const s of [-1, 1])
    g.with(xfT(bx, L.beamY, s * 1.25), () => {
      g.mat[2] = K.cover;
      latheX(
        g,
        [
          [0.12, 0, 1],
          [0.12, 0.03, 1],
          [0.09, 0.05, 1],
          [0.06, 0.05, 1],
          [0.03, 0.02],
          [0, 0.02],
        ],
        16,
      );
      g.mat[2] = 0;
    });
  g.m(MAT.PAINT, 1);
  g.tint(0.1, 0.1, 0.1);
  g.boxMM([P.deckBack, P.deckY - 0.03, -1.42], [bx, P.deckY, 1.42], 0.005, { sub: 0.5 });
  if (g.lod === 0) {
    for (let i = 0; i < 14; i++) {
      const x = lerp(P.deckBack + 0.05, bx - 0.05, i / 13);
      for (const s of [-1, 1])
        g.boxMM([x - 0.005, P.deckY - 0.002, s * 0.95 - 0.4], [x + 0.005, P.deckY + 0.005, s * 0.95 + 0.4], 0.002);
    }
  }
  for (const s of [-1, 1]) {
    g.boxMM([P.deckBack, P.deckY - 0.07, s * 1.42 - 0.012], [bx - 0.2, P.deckY, s * 1.42 + 0.012], 0.003);
    g.beam([P.deckBack + 0.1, P.deckY - 0.03, s * 1.3], [P.deckBack + 0.1, 1.0, s * 0.6], 0.05, 0.05, 0.005);
  }
  g.sides(() => stair(g));
  pilotSlats(g);
  g.m(MAT.IRON, 1);
  g.tint([1, 1, 1]);
  const cy = L.couplerY;
  g.boxMM([bx - 0.15, cy - 0.17, -0.27], [bx + 0.06, cy + 0.15, 0.27], 0.012);
  g.m(MAT.SOOT, 0);
  g.boxMM([bx + 0.055, cy - 0.1, -0.17], [bx + 0.065, cy + 0.09, 0.17], 0.002);
  g.m(MAT.IRON, 1);
  if (g.lod === 0)
    for (const z of [-0.22, 0.22]) for (const y of [cy - 0.12, cy + 0.1]) bolt(g, [bx + 0.06, y, z], [1, 0, 0], 0.016);
  g.push(xfT(bx - 0.25, cy, 0));
  coupler(g, 0.25 - bx);
  g.pop();
  g.m(MAT.STEEL, 1);
  g.tint(0.6, 0.6, 0.6);
  g.pipe(
    [
      [bx + 0.03, L.beamY + 0.15, -1.38],
      [bx + 0.07, L.beamY + 0.15, -1.3],
      [bx + 0.07, L.beamY + 0.15, -0.3],
      [bx + 0.14, cy + 0.2, -0.05],
    ],
    0.012,
    0.05,
    6,
  );
  g.rod([bx + 0.07, L.beamY + 0.15, -1.38], [bx + 0.07, L.beamY - 0.05, -1.42], 0.012, 6);
  for (const z of [-1.1, -0.5]) g.boxMM([bx, L.beamY + 0.12, z - 0.015], [bx + 0.08, L.beamY + 0.18, z + 0.015], 0.003);
  g.tint([1, 1, 1]);
  airHose(g, [bx + 0.02, L.beamY - 0.15, 0.42], 1, 0.5);
  g.sides(() => footboard(g));
}
function pilotSlats(g) {
  const L = LOCO,
    bx = PILOT.beamX;
  const tipX = bx + 0.95,
    tipY = 0.12,
    backY = L.beamY - 0.2;
  const nb = g.lod === 2 ? 11 : 15;
  const openZ = 0.3;
  const openY = L.couplerY - 0.2;
  g.m(MAT.PAINT, 1);
  g.tint(0.12, 0.12, 0.12);
  g.mat[2] = TAG.pilot;
  const dent = (u) => Math.max(0, 1 - Math.abs(u - 0.62) / 0.35);
  const botAt = (u) => [tipX - Math.abs(u) * 0.55 - 0.07 * dent(u), tipY + 0.05 + 0.03 * dent(u), u * 1.25];
  const mix3 = (a, b, t) => a.map((v, k) => lerp(v, b[k], t));
  for (let i = 0; i < nb; i++) {
    const u = (i / (nb - 1)) * 2 - 1;
    const zTop = u * 1.35;
    let top = [bx + 0.02, backY, zTop];
    const bot = botAt(u);
    if (Math.abs(zTop) < openZ) {
      const t = (backY - openY) / (backY - bot[1]);
      top = [lerp(top[0], bot[0], t), openY, lerp(top[2], bot[2], t)];
    }
    if (nb === 17 && (i === 12 || i === 13)) {
      const mid = mix3(top, bot, i === 13 ? 0.62 : 0.5);
      mid[0] -= 0.03;
      mid[1] -= 0.02;
      mid[2] += i === 12 ? -0.04 : 0.03;
      g.beam(top, mid, 0.06, 0.1, 0.008, { up: [0, 0, 1] });
      g.beam(mid, bot, 0.06, 0.1, 0.008, { up: [0, 0, 1] });
    } else if (nb === 17 && i === 3) {
      g.mat[2] = TAG.mended;
      g.beam(top, bot, 0.06, 0.1, 0.008, { up: [0, 0, 1] });
      g.mat[2] = TAG.pilot;
    } else g.beam(top, bot, 0.09, 0.06, 0.012, { up: [0, 0, 1] });
  }
  const plate = (a, b, c, d, out) => {
    let n = norm(cross(sub(c, a), sub(d, b)));
    if (dot(n, out) < 0) n = n.map((v) => -v);
    g.face(a, b, c, d, n);
  };
  const inset = (p) => [p[0] - 0.05, p[1] - 0.04, p[2]];
  for (const s of [-1, 1]) {
    const uj = (s * openZ) / 1.35;
    const jT = [bx + 0.02, backY, s * openZ],
      oT = [bx + 0.02, backY, s * 1.35];
    const ob = botAt(s),
      rear = [bx - 0.12, ob[1], s * 1.3],
      rT = [bx - 0.12, backY + 0.02, s * 1.36];
    for (const t of [0.35, 0.7])
      g.beam(mix3(oT, ob, t), [rear[0], lerp(rT[1], rear[1], t), rear[2]], 0.05, 0.06, 0.008);
    g.beam([rear[0], rear[1] - 0.01, rear[2]], [ob[0], ob[1] - 0.01, ob[2]], 0.09, 0.12, 0.01, { ext: 0.02 });
    g.beam(rT, rear, 0.08, 0.08, 0.008);
    if (g.lod < 2) g.beam(mix3(jT, botAt(uj), 0.55), mix3(oT, ob, 0.55), 0.07, 0.05, 0.008);
  }
  if (g.lod < 2) {
    g.beam([tipX + 0.05, tipY - 0.02, 0], [tipX - 0.12, tipY + 0.2, 0], 0.16, 0.03, 0.006, { up: [0.8, 0.6, 0] });
  }
  for (const s of [-1, 1]) {
    const bar = [0, 0.3, 0.62, 1.016].map((t) => {
      const p = botAt(s * t);
      return [p[0], p[1] - 0.01, p[2]];
    });
    for (let k = 0; k < 3; k++) g.beam(bar[k], bar[k + 1], 0.1, 0.13, 0.01, { ext: 0.02 });
    g.beam([bx + 0.02, backY - 0.02, s * openZ], [bx + 0.02, backY - 0.02, s * 1.4], 0.1, 0.1, 0.01);
    const uj = (s * openZ) / 1.35;
    const tj = (backY - openY) / (backY - botAt(uj)[1]);
    const jb = [lerp(bx + 0.02, botAt(uj)[0], tj), openY, lerp(s * openZ, botAt(uj)[2], tj)];
    g.beam([bx + 0.02, backY, s * openZ], jb, 0.08, 0.1, 0.008, { up: [0, 0, 1] });
  }
  {
    const t = (backY - openY) / (backY - tipY - 0.05);
    const lx = lerp(bx + 0.02, tipX, t);
    g.beam([lx, openY, -openZ - 0.03], [lx, openY, openZ + 0.05], 0.1, 0.1, 0.01);
  }
  {
    const t = (backY - openY) / (backY - tipY - 0.05);
    g.beam([tipX + 0.02, tipY, 0], [lerp(bx + 0.02, tipX, t), openY, 0], 0.11, 0.12, 0.012);
  }
  for (const s of [-1, 1]) g.beam([tipX - 0.3, tipY + 0.08, s * 0.5], [bx - 0.3, 0.75, s * 0.55], 0.05, 0.05, 0.005);
  g.mat[2] = 0;
}
function footboard(g) {
  const L = LOCO,
    bx = PILOT.beamX;
  g.m(MAT.PAINT, 1);
  g.tint(0.1, 0.1, 0.1);
  const y1 = 0.62,
    y2 = 0.3;
  for (const x of [bx - 0.17, bx - 0.03]) {
    g.boxMM([x - 0.025, y2 - 0.03, 1.44], [x + 0.025, L.beamY - 0.1, 1.465], 0.004);
    if (g.lod === 0) bolt(g, [x, L.beamY - 0.14, 1.465], [0, 0, 1], 0.013);
  }
  tread(g, bx - 0.24, bx + 0.06, y1, 1.3, 1.62);
  g.boxMM([bx - 0.24, y1 - 0.06, 1.6], [bx + 0.06, y1 - 0.02, 1.62], 0.003);
  tread(g, bx - 0.22, bx + 0.02, y2, 1.38, 1.6, { th: 0.02 });
  g.beam([bx - 0.22, y2 - 0.02, 1.6], [bx - 0.22, y1 - 0.03, 1.6], 0.03, 0.012, 0.003);
  g.beam([bx + 0.02, y2 - 0.02, 1.6], [bx + 0.02, y1 - 0.03, 1.6], 0.03, 0.012, 0.003);
  g.m(MAT.STEEL, 1);
  g.tint(0.55, 0.55, 0.55);
  g.mat[2] = TAG.grab;
  grabIrons(g, [bx - 0.1, L.beamY - 0.12, 1.465], [bx - 0.1, L.beamY + 0.14, 1.465], [0, 0, 1], 0.06, 0.016);
  g.mat[2] = 0;
  g.tint([1, 1, 1]);
}
