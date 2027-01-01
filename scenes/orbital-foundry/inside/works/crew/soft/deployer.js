import { model, G, T, M, RX, RY, RZ, TAU, xfP } from './hard.js';
import { SPEC } from './spec.js';
import { clamp, smooth, I4, m4pq } from './core.js';
import { ON } from './payload-surf.js';
import * as PD from './payload-detail.js';
import { cradle, CRADLE, PADS, SPRINGS, liftOf } from './cradle.js';
const D = SPEC.deployer,
  [sx, sy, sz] = D.seat,
  Rg = SPEC.ring,
  LV = SPEC.lever;
const rx0 = Math.min(...D.rails.x),
  rx1 = Math.max(...D.rails.x),
  yb = Math.max(1.4, D.rails.y + 0.1);
const HEAD = Array.from(m4pq(D.seat, D.quat));
const PIV = { r: Rg.r + 0.06, y: -0.05 },
  top = CRADLE.springY0,
  tail = -0.64;
const CLAMPS = [45, 135, 225, 315].map((d) => (-d * Math.PI) / 180);
const W = (p) => xfP(HEAD, p);
const fy = yb + 0.07;
const zA = W([0, tail, 0])[2] - 0.02,
  zB = sz + 0.4;
export function leverAngle(v) {
  return LV.a0 + (LV.a1 - LV.a0) * clamp(v || 0);
}
/*                                                             */
export function leverGrip(st = {}) {
  const a = leverAngle(st.lever),
    p = LV.pivot,
    dz = (st.slide || 0) * D.travel;
  return { at: [p[0], p[1] + LV.len * Math.cos(a), p[2] + LV.len * Math.sin(a) + dz], dir: [1, 0, 0], r: LV.r };
}

function strut(k, a, b, r = 0.018, m = 'hAlu') {
  const d = G.sub(b, a),
    l = G.len(d),
    u = G.mul(d, 1 / l),
    e = Math.min(0.05, l * 0.2);
  k.rod(m, G.madd(a, u, e * 0.8), G.madd(b, u, -e * 0.8), r, 12);
  if (!k.hi) {
    k.rod(m, a, b, r * 0.8, 6);
    return;
  }
  for (const [p, s] of [
    [a, 1],
    [b, -1],
  ]) {
    k.rod('hGun', p, G.madd(p, u, s * e), r * 0.6, 8);
    k.rod('hTi', G.madd(p, u, s * e * 0.7), G.madd(p, u, s * e * 1.3), r * 1.2, 6);
  }
  if (ON) PD.strutEnds(k, a, b, r, e, m === 'hFrame' && l > 0.3);
}
const node = (k, p, r = 0.03) => {
  k.ball('hGun', r, p[0], p[1], p[2], 12);
  if (ON && k.hi) PD.nodeCap(k, p, r);
};
function coil(k, m, R, r, y0, y1, turns, x = 0, z = 0) {
  if (!k.hi) {
    k.c(m, 'y', R, y1 - y0, x, (y0 + y1) / 2, z, 10);
    return;
  }
  const n = Math.round(turns * (ON ? 14 : 12)),
    p = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      a = t * turns * TAU;
    p.push([x + Math.cos(a) * R, y0 + (y1 - y0) * t, z + Math.sin(a) * R]);
  }
  k.tube(m, p, r, 6);
}
const polar = (r, y, a) => [Math.cos(a) * r, y, -Math.sin(a) * r];

function deck(k) {
  const y1 = CRADLE.springY1;
  k.lathe(
    'hAlu',
    'y',
    [
      [Rg.ri - 0.03, y1],
      [Rg.r + 0.025, y1],
      [Rg.r + 0.03, y1 + 0.008],
      [Rg.r + 0.03, -0.014],
      [Rg.r + 0.006, 0],
      [Rg.ri, 0],
      [Rg.ri - 0.03, -0.012],
      [Rg.ri - 0.03, y1],
    ],
    0,
    0,
    0,
    64,
  );
  k.lathe(
    'hTi',
    'y',
    [
      [Rg.ri - 0.004, -0.01],
      [Rg.ri - 0.004, 0.008],
      [Rg.ri - 0.018, 0.02],
      [Rg.ri - 0.03, 0.02],
      [Rg.ri - 0.03, -0.03],
    ],
    0,
    0,
    0,
    48,
  );
  k.ring('hGrip', 'y', Rg.r + 0.028, Rg.r + 0.035, 0.016, 0, -0.026, 0, 64);
  k.c('hGun', 'y', Rg.ri - 0.028, 0.016, 0, -0.03, 0, 40);
  k.c('hTi', 'y', 0.05, 0.012, 0, -0.018, 0, 24);
  k.c('hAlu', 'y', 0.022, 0.5, 0, -0.28, 0, 16);
  for (const [x, z] of SPRINGS) k.c('hGun', 'y', 0.044, 0.01, x, y1 - 0.003, z, 16);
  for (const a of CLAMPS)
    k.at(RY(a), () => {
      for (const e of [-1, 1])
        k.pxy(
          'hGun',
          [
            [PIV.r - 0.06, y1],
            [PIV.r + 0.03, y1 - 0.02],
            [PIV.r + 0.022, PIV.y + 0.02],
            [PIV.r - 0.06, -0.01],
          ],
          e * 0.036 - 0.006,
          e * 0.036 + 0.006,
        );
      k.c('hAlu', 'z', 0.009, 0.1, PIV.r, PIV.y, 0, 12);
    });
  if (ON && k.hi) PD.deck(k, { Rg, PIV, y1, CLAMPS, SPRINGS });
}
function head(k) {
  k.lathe(
    'hFrame',
    'y',
    [
      [0.06, top - 0.05],
      [Rg.r + 0.03, top - 0.05],
      [Rg.r + 0.045, top - 0.035],
      [Rg.r + 0.045, top - 0.008],
      [Rg.r + 0.037, top],
      [0.06, top],
      [0.06, top - 0.05],
    ],
    0,
    0,
    0,
    64,
  );
  k.bolts('hGun', 'y', Rg.r + 0.03, 24, 0.006, 0, top, 0);
  for (const [x, z] of SPRINGS) {
    k.c('hGun', 'y', 0.044, 0.01, x, top + 0.003, z, 16);
    k.c('hTi', 'y', 0.012, 0.15, x, top + 0.075, z, 10);
  }
  coil(k, 'hSpring', 0.1, 0.017, tail + 0.06, top - 0.07, 7);
  k.c('hGun', 'y', 0.125, 0.025, 0, top - 0.062, 0, 32);
  k.c('hGun', 'y', 0.04, 0.3, 0, tail + 0.18, 0, 16);
  k.lathe(
    'hFrame',
    'y',
    [
      [0, tail - 0.05],
      [0.1, tail - 0.05],
      [0.17, tail - 0.01],
      [0.17, tail + 0.04],
      [0.13, tail + 0.06],
      [0, tail + 0.06],
    ],
    0,
    0,
    0,
    40,
  );
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) / 4) * TAU;
    strut(k, polar(0.155, tail + 0.03, a), polar(0.2, top - 0.04, a), 0.022, 'hFrame');
    k.rod('hTi', polar(0.15, tail + 0.04, a + 0.785), polar(0.15, top - 0.04, a + 0.785), 0.01, 10);
  }
  k.torus('hAluD', 'y', 0.178, 0.014, 0, (tail + top) / 2, 0, 48, 8);
  for (const P of PADS)
    k.at(RY(-P.a), () => {
      const y = CRADLE.base,
        r = P.r;
      k.b('hFrame', P.hr * 1.8, 0.022, P.ht * 1.8, r, y - 0.008, 0, 0.008);
      k.b('hAluD', 0.012, 0.035, P.ht * 1.5, r + P.hr * 0.9, y + 0.008, 0, 0.004);
      for (const e of [-1, 1]) {
        strut(k, [r + 0.04, y - 0.02, e * P.ht * 0.6], [0.2, top - 0.03, e * 0.1], 0.016, 'hFrame');
        k.beam('hAluD', [r - P.hr * 0.8, y - 0.01, e * P.ht * 0.5], [0.22, top - 0.02, e * 0.08], 0.03, 0.02);
      }
      strut(k, [r + 0.05, y - 0.02, 0], [0.17, (tail + top) / 2 - 0.05, 0], 0.016);
    });
  if (ON && k.hi) PD.head(k, { Rg, top, tail, SPRINGS, PADS, CRADLE });
}
function carriage(k) {
  for (const x of [rx0, rx1]) {
    for (const z of [zA, zB]) {
      k.b('hGun', 0.11, 0.06, 0.22, x, yb + 0.03, z, 0.008);
      k.b('hFrame', 0.13, 0.03, 0.16, x, yb + 0.075, z, 0.006);
      for (const e of [-1, 1]) {
        k.c('hTi', 'x', 0.024, 0.12, x, yb + 0.03, z + e * 0.07, 12);
        k.bolt('hAlu', 'y', x + e * 0.045, yb + 0.09, z, 0.008);
      }
    }
    strut(k, [x, fy, zA + 0.07], [x, fy, zB - 0.07], 0.026, 'hFrame');
  }
  for (const z of [zA, zB]) strut(k, [rx0 + 0.05, fy, z], [rx1 - 0.05, fy, z], 0.03, 'hFrame');
  strut(k, [rx0 + 0.05, fy, zA], [rx1 - 0.05, fy, zB], 0.016, 'hTi');
  k.at(HEAD, () => head(k));
  const rear = (e) => W([e * 0.16, tail, 0.02]),
    mid = (e) => W([e * 0.2, top - 0.04, 0.12]),
    low = (e) => W([e * 0.1, CRADLE.base - 0.03, 0.4]);
  for (const e of [-1, 1]) {
    const bx = sx + e * 0.44,
      b0 = [bx, fy, zA],
      b1 = [bx, fy, zB];
    node(k, b0, 0.045);
    node(k, b1, 0.045);
    strut(k, b0, rear(e), 0.024, 'hFrame');
    strut(k, b0, mid(e), 0.024, 'hFrame');
    strut(k, b1, mid(e), 0.024, 'hFrame');
    strut(k, b1, low(e), 0.02, 'hFrame');
    strut(k, b1, W([e * 0.41, CRADLE.base - 0.02, 0.03]), 0.018);
    strut(k, b0, W([e * 0.39, CRADLE.base - 0.02, -0.18]), 0.018);
    node(k, rear(e), 0.035);
    node(k, mid(e), 0.035);
    node(k, low(e), 0.03);
  }
  const a0 = [sx, fy, zB],
    a1 = W([0, top - 0.05, 0.2]),
    am = G.lerp3(a0, a1, 0.55);
  node(k, a0, 0.04);
  k.rod('hGun', a0, am, 0.034, 16);
  k.rod('hAlu', am, a1, 0.017, 12);
  k.c('hGun', 'x', 0.05, 0.16, rx1 - 0.16, fy + 0.02, zA + 0.12, 20);
  k.c('hAluD', 'x', 0.055, 0.03, rx1 - 0.08, fy + 0.02, zA + 0.12, 20);
  k.b('hFrame', 0.12, 0.1, 0.2, rx1 - 0.14, fy + 0.04, zB - 0.2, 0.01);
  k.beam('hGun', [rx1 - 0.14, fy, zB - 0.2], [rx1, fy, zB - 0.2], 0.04, 0.03);
  k.c('hLampG', 'y', 0.008, 0.01, rx1 - 0.14, fy + 0.095, zB - 0.25, 8);
  k.tube(
    'hCable',
    [[rx1 - 0.2, fy + 0.04, zB - 0.2], [sx + 0.44, fy + 0.03, zB - 0.05], G.lerp3([sx + 0.44, fy, zB], mid(1), 0.9)],
    0.01,
    8,
    0.08,
  );
  const [px, py, pz] = LV.pivot,
    hx = px - LV.grip / 2 - 0.08;
  const f0 = [rx0, fy, zB];
  strut(k, f0, [hx, py - 0.04, pz], 0.022, 'hFrame');
  strut(k, [rx0 + 0.2, fy, zB], [hx, py - 0.04, pz], 0.016, 'hFrame');
  strut(k, [rx0, fy, zB - 0.35], [hx, py - 0.04, pz], 0.014, 'hTi');
  k.c('hAluD', 'x', 0.055, 0.05, hx, py, pz, 28);
  k.c('hGun', 'x', 0.03, 0.05, hx + 0.04, py, pz, 16);
  k.at(T(hx + 0.01, py, pz), () => {
    const lo = Math.min(LV.a0, LV.a1) - 0.2,
      hi = Math.max(LV.a0, LV.a1) + 0.2,
      arc = [];
    for (let i = 0; i <= 10; i++) {
      const a = lo + (i / 10) * (hi - lo);
      arc.push([0, Math.cos(a) * 0.12, Math.sin(a) * 0.12]);
    }
    k.tube('hTi', arc, 0.01, 8);
    for (const a of [lo, hi]) k.rod('hTi', [0, 0, 0], [0, Math.cos(a) * 0.12, Math.sin(a) * 0.12], 0.008, 8);
  });
  k.tube('hCable', [[hx + 0.02, py - 0.03, pz], [rx0 + 0.25, fy + 0.05, zB], mid(-1)], 0.007, 6, 0.05);
  if (ON && k.hi) PD.carriage(k, { rx0, rx1, yb, fy, zA, zB, sx, a0, a1, am, hx, py, pz, LV });
}
function jaw(k) {
  const dx = Rg.r - PIV.r,
    dy = -PIV.y,
    lip = Rg.lip;
  k.c('hAluD', 'z', 0.02, 0.058, 0, 0, 0, 16);
  k.pxy(
    'hGrip',
    [
      [0.022, -0.02],
      [0.026, dy + lip + 0.025],
      [0.0, dy + lip + 0.04],
      [dx - 0.022, dy + lip + 0.03],
      [dx - 0.022, dy + lip + 0.004],
      [dx + 0.004, dy + lip - 0.004],
      [dx + 0.006, dy - 0.01],
      [-0.022, -0.02],
    ],
    -0.025,
    0.025,
  );
  k.b('hTi', 0.026, 0.008, 0.054, dx - 0.008, dy + lip + 0.004, 0, 0.002);
  k.c('hAlu', 'z', 0.009, 0.06, 0.01, dy + 0.02, 0, 10);
  if (ON && k.hi) PD.jaw(k, dx, dy, lip);
}
function lever(k) {
  const ax = -(LV.grip / 2 + 0.025);
  k.c('hGun', 'x', 0.03, 0.03, ax, 0, 0, 20);
  k.beam('hAlu', [ax, 0, 0], [ax, LV.len, 0], 0.03, 0.022, [1, 0, 0], 0.005);
  k.c('hAlu', 'x', 0.022, 0.03, ax, LV.len, 0, 20);
  k.c('hGrip', 'x', LV.r, LV.grip, 0, LV.len, 0, 20);
  k.c('hDark', 'x', LV.r + 0.004, 0.012, LV.grip / 2 + 0.006, LV.len, 0, 20);
  if (ON && k.hi) PD.lever(k, LV);
}
export function deployer(o = {}) {
  const lod = o.lod ? 1 : 0;
  const models = {
    'dep-carriage': model('dep-carriage', lod, carriage),
    'dep-deck': model('dep-deck', lod, deck),
    'dep-jaw': model('dep-jaw', lod, jaw),
    'dep-lever': model('dep-lever', lod, lever),
  };
  if (!lod) PD.pgDep?.(models, { carriage, deck, jaw });
  const jawAt = (a, st) => {
    const c = smooth(0, 1, clamp(+st?.clamp || 0));
    return M(HEAD, T(0, liftOf(st), 0), RY(a), T(PIV.r, PIV.y, 0), RZ(-(1 - c) * 0.7));
  };
  const levAt = (st) => M(T(...LV.pivot), RX(leverAngle(+st?.lever || 0)));
  const I = Array.from(I4());
  const movers = [
    { id: 'dep-carriage', model: 'dep-carriage', at: () => I },
    { id: 'dep-deck', model: 'dep-deck', at: (st) => M(HEAD, T(0, liftOf(st), 0)) },
    ...CLAMPS.map((a, i) => ({ id: 'dep-jaw' + i, model: 'dep-jaw', at: (st) => jawAt(a, st) })),
    { id: 'dep-lever', model: 'dep-lever', at: levAt },
  ];
  return { space: 'local', models, movers, meshes: [cradle(o, HEAD)] };
}
