//
import {
  Geo,
  T,
  M,
  RX,
  RY,
  RZ,
  S,
  cbox,
  rbox,
  box,
  rod,
  tube,
  cyl,
  lathe,
  beam,
  extrude,
  profRect,
  profI,
  profC,
  profT,
  sphere,
  torus,
  poly,
  quadN,
  patch,
  filletPath,
  sagPath,
  bezier,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  len,
  dist,
  lerp3,
  dot,
  neg,
  frameX,
  frameY,
  frameZ,
  rotAxis,
  TAU,
  X,
  Y,
  Z,
  clamp,
  lerp,
  smooth,
} from './yard-geo.js';
import { lattice, latticePier, unitFace, taper, pinJoint, strut, tone, resetTone } from './yard-truss.js';
import { KEEL, keelBottom } from './yard-dock.js';
import * as P from './yard-parts.js';
import { defineRadWing, wingFrame, edgeOnNormal } from './yard-arrays.js';
import { equipName } from './yard-greebles.js';
import { buildCastingLine } from './yard-casting.js';
import { transferLayout } from './yard-transfer.js';

const PI = Math.PI;

export function buildFoundry(ctx) {
  const { kit, layout: L, rand } = ctx;
  const F = L.foundry;
  const C = F.center,
    R = F.crucibleRadius;
  const A = ctx.anchors;
  //
  //
  const mouthR = transferLayout().mouthR;
  kit.define(
    'crucible',
    (p, lod) => {
      const gShell = p.g('hullPlates'),
        gCoil = p.g('copper'),
        gFrame = p.g('yTrussNode'),
        gGlow = p.g('yGlowDeep', { castShadow: false }),
        gRef = p.g('yRefractory');
      const segs = lod === 0 ? 72 : lod === 1 ? 40 : 20;
      //
      const mouthA = Math.asin(mouthR / R);
      const prof = [];
      const n = lod === 0 ? 28 : 14;
      for (let i = 0; i <= n; i++) {
        const a = -PI / 2 + ((PI - mouthA) * i) / n; //
        prof.push([Math.max(0, Math.cos(a) * R), Math.sin(a) * R]);
      }
      prof[0][0] = 0;
      lathe(gShell, prof, segs, { crease: 1.2 });
      //
      const inner = prof
        .slice(Math.floor(n * 0.35))
        .map(([r, y]) => [r * 0.93, y * 0.93])
        .reverse();
      lathe(gRef, inner.map(([r, y]) => [r, y]).reverse(), segs, { crease: 1.2, inward: true });
      //
      const lipY = Math.cos(mouthA) * R;
      lathe(
        gFrame,
        [
          [mouthR - 0.2, lipY - 0.6],
          [mouthR + 1.6, lipY - 0.6],
          [mouthR + 1.9, lipY + 0.4],
          [mouthR + 1.2, lipY + 1.6],
          [mouthR - 0.2, lipY + 1.4],
        ],
        segs,
        { crease: 0.5 },
      );
      //
      lathe(
        gGlow,
        [
          [0, lipY - 6],
          [mouthR * 1.6, lipY - 6.5],
          [mouthR * 1.05, lipY - 1.0],
        ],
        32,
        { crease: 1.2, inward: true },
      );
      //
      const coilLat = [-0.55, -0.38, -0.22, 0.22, 0.38, 0.55];
      for (const la of coilLat) {
        const rr = Math.cos(la) * R + 0.9,
          yy = Math.sin(la) * R;
        for (let k = 0; k < 3; k++) {
          const off = (k - 1) * 0.75;
          gCoil.with(T(0, yy + off * Math.cos(la) * 0.2, 0), () =>
            torus(gCoil, rr + 0.2 - Math.abs(off) * 0.25, 0.32, segs, lod ? 6 : 10),
          );
        }
        //
        if (lod === 0)
          for (let k = 0; k < 16; k++) {
            const a = (k * TAU) / 16;
            gFrame.with(M(RY(-a), T(rr + 0.2, yy, 0)), () => cbox(gFrame, 1.4, 2.6, 0.5, 0.06, [0, 0, 0]));
          }
      }
      //
      if (lod < 2)
        for (let k = 0; k < 12; k++) {
          const a = (k * TAU) / 12;
          const pts = [];
          for (let i = 0; i <= 16; i++) {
            const t = -PI / 2 + ((PI - mouthA) * i) / 16;
            pts.push([
              Math.cos(t) * (R + 0.35) * Math.cos(a),
              Math.sin(t) * (R + 0.35),
              Math.cos(t) * (R + 0.35) * Math.sin(a),
            ]);
          }
          tube(gFrame, pts, 0.28, lod ? 4 : 6);
        }
    },
    { lods: 3, lodDist: [200, 600] },
  );
  //
  kit.place('crucible', M(T(C[0], C[1], C[2]), RZ(-PI / 2)), { seed: 0.3 });
  A.crucibleMouth = {
    pos: [C[0] + Math.cos(Math.asin(mouthR / R)) * R + 1.4, C[1], C[2]],
    dir: [1, 0, 0],
    radius: mouthR,
  };
  A.crucibleCenter = { pos: C.slice(), radius: R };
  A.meltCenter = { pos: C.slice(), radius: R * 0.55 };
  //
  for (let i = 0; i < 9; i++) rand();
  buildCastingLine(ctx);
  buildHoppers(ctx);
  buildFoundryRadiators(ctx);
  buildPowerCabling(ctx);
  buildFoundryFrame(ctx);
  resetTone(1393); //
}

//
//
function buildHoppers(ctx) {
  const { kit, layout: L, rand } = ctx;
  const C = L.foundry.center,
    R = L.foundry.crucibleRadius;
  kit.define(
    'hopper',
    (p, lod) => {
      const g = p.g('yHullGrey'),
        gf = p.g('yTrussNode'),
        gs = p.g('dHot');
      const segs = lod === 0 ? 32 : 16;
      lathe(
        g,
        [
          [0.8, 0],
          [1.2, 0.2],
          [5.5, 7],
          [5.6, 7.4],
          [5.6, 20],
          [5.4, 20.6],
          [3, 22.4],
          [0.8, 22.8],
          [0, 22.8],
        ],
        segs,
        { crease: 0.6 },
      );
      for (let y = 9; y < 20; y += 3.5)
        lathe(
          gf,
          [
            [5.58, y],
            [5.85, y + 0.1],
            [5.85, y + 0.4],
            [5.58, y + 0.5],
          ],
          segs,
          { crease: 0.5 },
        );
      if (lod === 0)
        for (let k = 0; k < 12; k++) {
          const a = (k * TAU) / 12;
          box(gf, 0.18, 12.6, 0.18, [Math.cos(a) * 5.68, 13.7, Math.sin(a) * 5.68]);
        }
      //
      for (let k = 0; k < 4; k++) {
        const a = (k * PI) / 2 + PI / 4,
          b = a + PI / 2;
        rod(gs, [Math.cos(a) * 5.4, 8, Math.sin(a) * 5.4], [Math.cos(a) * 6.2, -6, Math.sin(a) * 6.2], 0.4, 10);
        rod(gs, [Math.cos(a) * 6.2, -6, Math.sin(a) * 6.2], [Math.cos(b) * 5.6, 4, Math.sin(b) * 5.6], 0.2, 8);
        rod(gs, [Math.cos(a) * 5.9, -1, Math.sin(a) * 5.9], [Math.cos(b) * 5.9, -1, Math.sin(b) * 5.9], 0.2, 8);
        cbox(gf, 1.4, 0.5, 1.4, 0.06, [Math.cos(a) * 6.2, -6, Math.sin(a) * 6.2]);
      }
      lathe(
        gf,
        [
          [5.5, 7.0],
          [6.0, 7.1],
          [6.0, 7.6],
          [5.5, 7.7],
        ],
        segs,
        { crease: 0.5 },
      );
      cyl(gf, 1.0, 22.6, 23.6, 12, { ch: 0.08 });
      if (lod === 0) gs.with(T(5.8, 7.5, 0), () => P.ladder(gs, 12.5, lod));
      if (lod < 2) {
        const ring = [];
        for (let k = 0; k < 24; k++) {
          const a = (k * TAU) / 24;
          ring.push([Math.cos(a) * 4.4, 22.6, Math.sin(a) * 4.4]);
        }
        tube(p.g('yPaintYellow'), ring, 0.05, 4, { closed: true });
        for (let k = 0; k < 8; k++) {
          const a = (k * TAU) / 8;
          rod(
            p.g('yPaintYellow'),
            [Math.cos(a) * 4.4, 21.4, Math.sin(a) * 4.4],
            [Math.cos(a) * 4.4, 22.6, Math.sin(a) * 4.4],
            0.04,
            4,
          );
        }
      }
      lathe(
        p.g('hazard'),
        [
          [5.62, 7.8],
          [5.62, 8.6],
        ],
        segs,
        { uScale: 0.15, vScale: 0.15 },
      );
      //
      cbox(gf, 1.6, 1.2, 1.6, 0.1, [2.2, 22.4, 0]);
    },
    { lods: 2, lodDist: [200] },
  );
  const deckY = 18;
  const spots = [
    [C[0] - 8, deckY + 6, -44],
    [C[0] + 10, deckY + 6, -50],
    [C[0] - 40, deckY + 6, 24],
  ];
  //
  kit.merge(
    T(0, 0, 0),
    (p) => {
      const gk = tone(p.g('dKeel')),
        gh = tone(p.g('dHot')),
        gj = p.g('dJoint'),
        gd = p.g('dDeck');
      const zf = KEEL.z - KEEL.hw;
      //
      const tx = C[0] + 1,
        tz = -47;
      lattice(
        p,
        [
          [tx, -66, zf + 4, 20, 16],
          [tx, -54, tz, 18, 14, 8],
          [tx, deckY - 4, tz, 14, 10],
        ],
        X,
        { brace: 'fBrace', core: 'dTankGold', coreK: 0.2, segs: 2, x: true },
      );
      latticePier(p, [tx - 18, deckY - 2.6, tz], [tx + 18, deckY - 2.6, tz], 20, 4, 20, 4, {
        brace: 'fBrace',
        bay: 6,
        lines: false,
      });
      cbox(gd, 35, 0.5, 21, 0.1, [tx, deckY - 0.2, tz]);
      for (const e of [-1, 1])
        for (const k of [-1, 1])
          strut(gh, gj, [tx + e * 7, deckY - 18, tz + k * 4.5], [tx + e * 16, deckY - 4.5, tz + k * 8], 0.45);
      //
      const s = spots[2];
      lattice(
        p,
        [
          [s[0] + 6, -56, 4, 11, 11],
          [s[0], -36, s[2] - 2, 8.5, 8.5, 6],
          [s[0], deckY - 2, s[2], 8, 8],
        ],
        norm([0.6, 0, 0.8]),
        { brace: 'fBrace', chord: 'fMast', core: 'dJoint', coreK: 0.12, segs: 2, bay: 6 },
      );
      latticePier(p, [s[0], deckY - 2, s[2]], [s[0], deckY + 24, s[2]], 14, 14, 14, 14, {
        brace: 'fBrace',
        chord: 'fMast',
        side: norm([0.6, 0, 0.8]),
        bay: 8.6,
        lines: false,
        rc: 0.5,
      });
      const gv = tone(p.g('dTankGold'));
      gv.with(T(s[0], s[1] + 9, s[2]), () => {
        P.tank(gv, 5.2, 9, 0, { domeK: 0.8 });
        for (const y of [-4.5, 0, 4.5])
          lathe(
            gj,
            [
              [5.15, y - 0.4],
              [5.5, y - 0.3],
              [5.5, y + 0.3],
              [5.15, y + 0.4],
            ],
            32,
            { crease: 0.5 },
          );
        for (let k = 0; k < 4; k++) {
          const a = Math.atan2(0.8, 0.6) + PI / 4 + (k * PI) / 2;
          for (const e of [-1, 1])
            rod(
              p.g('fBrace'),
              [Math.cos(a) * 5.3, e * 4.5, Math.sin(a) * 5.3],
              [Math.cos(a) * 9, e * 8.6 - 2, Math.sin(a) * 9],
              0.22,
              6,
            );
        }
      });
      for (const e of [-1, 1])
        for (const k of [-1, 1]) {
          const u = norm([0.6, 0, 0.8]),
            v = [-u[2], 0, u[0]];
          const o = (r) => add(mul(u, e * r), mul(v, k * r));
          rod(gh, add([s[0], deckY - 6, s[2]], o(3.6)), add([s[0], deckY - 2, s[2]], o(6.5)), 0.35, 8);
        }
      //
      for (const e of [-1, 1])
        P.pipe(
          p.g('dChord'),
          [
            [tx + e * 4, -60, zf],
            [tx + e * 4, -40, tz - 8],
            [tx + e * 4, deckY - 4, tz - 6.5],
          ],
          0.6,
          10,
          4,
        );
    },
    { at: [C[0], 0, 0] },
  );
  spots.forEach((s, k) => {
    if (k < 2) kit.place('hopper', T(s[0], s[1], s[2]), { seed: rand() });
    //
    const dirIn = norm([s[0] - C[0], 0, s[2] - C[2]]);
    const inletDir = norm(add(mul(dirIn, 0.75), [0, 0.65, 0]));
    const inlet = madd(C, inletDir, R + 0.2);
    const throat = [s[0], s[1] - 0.5, s[2]];
    kit.merge(
      T(0, 0, 0),
      (p) => {
        const g = p.g('fMast'),
          gf = p.g('yTrussNode');
        const mid = madd(inlet, inletDir, 6);
        P.pipe(g, [throat, [s[0], s[1] - 4, s[2]], mid, inlet], 0.9, 14, 3);
        P.flange(gf, madd(inlet, inletDir, 0.4), inletDir, 1.0, 16);
        P.flange(gf, [s[0], s[1] - 1.2, s[2]], Y, 1.0, 16);
        //
        cbox(p.g('yPaintOrange'), 2.6, 2.2, 2.6, 0.15, lerp3(mid, inlet, 0.3));
      },
      { at: inlet },
    );
  });
  ctx.anchors.hoppers = spots.map((s) => s.slice());
}

//
//
function buildFoundryRadiators(ctx) {
  const { kit, rand } = ctx;
  defineRadWing(kit, 'radWingF', 56, 18, { strips: 3, n: 8, mat: 'yRadWarm' });
  //
  const root = [-466, -62, -50];
  kit.merge(
    T(0, 0, 0),
    (p) => {
      latticePier(p, [-466, -62, -24], root, 6, 6, 4, 4, { brace: 'fBrace', bay: 5 });
      cbox(p.g('dJoint'), 5, 5, 5, 0.6, root);
    },
    { at: root },
  );
  for (const e of [1, -1]) {
    const a = norm([-0.8, e * 0.45 + 0.15, -0.7]);
    kit.place('radWingF', wingFrame(a, edgeOnNormal(a, 0.35), madd(root, a, 3)), { seed: rand() });
  }
}

//
function buildPowerCabling(ctx) {
  const { kit, rand } = ctx;
  const C = ctx.layout.foundry.center;
  //
  const fy = -58;
  const pcu = [
    [C[0] + 22, fy, 24],
    [C[0] + 36, fy, 24],
    [C[0] + 50, fy, 24],
  ];
  kit.merge(
    T(0, 0, 0),
    (p) => {
      const gk = tone(p.g('dKeel'));
      const gj = p.g('dJoint'),
        gb = p.g('dBrace');
      cbox(p.g('dDeck'), 46, 0.6, 24, 0.15, [C[0] + 36, fy - 0.3, 22]);
      for (let k = 0; k <= 11; k++) box(gk, 0.4, 1.0, 24, [C[0] + 14 + k * 4, fy - 1.1, 22]);
      for (const z of [16, 22, 28]) box(gj, 46, 0.5, 0.4, [C[0] + 36, fy - 1.8, z]);
      latticePier(p, [C[0] + 13, fy - 1.8, 34], [C[0] + 59, fy - 1.8, 34], 2, 3, 2, 3, {
        brace: 'fBrace',
        bay: 4,
        lines: false,
        chord: 'dKeel',
      });
      for (const dx of [16, 36, 56]) {
        latticePier(p, [C[0] + dx, fy - 3, 8], [C[0] + dx, fy - 2.6, 33], 2.4, 3.6, 2.4, 2.4, {
          brace: 'fBrace',
          side: X,
          bay: 4,
          lines: false,
          chord: 'dKeel',
        });
        for (const e of [-1, 1]) strut(gb, gj, [C[0] + dx + e * 5, fy - 20, 8], [C[0] + dx + e, fy - 4, 28], 0.5);
      }
    },
    { at: [C[0] + 36, fy, 22] },
  );
  kit.define(
    'pcu',
    (p, lod) => {
      const g = p.g('dModule'),
        gf = p.g('dJoint'),
        gl = p.g('yLampGreen', { castShadow: false });
      cbox(g, 10, 6, 7, 0.3, [0, 3.4, 0]);
      cbox(gf, 11, 0.5, 8, 0.08, [0, 0.25, 0]);
      for (let k = 0; k < 9; k++) box(gf, 0.15, 5, 7.4, [-4 + k, 3.4, 0]);
      box(gl, 0.3, 0.3, 0.1, [3.5, 5.6, 3.75]);
      for (let k = 0; k < 3; k++)
        gf.with(T(-3 + k * 3, 6.4, 0), () => {
          cyl(gf, 0.55, 0, 1.6, 12, { ch: 0.05 });
          for (let j = 0; j < 4; j++) cyl(p.g('white'), 0.75, 0.2 + j * 0.35, 0.35 + j * 0.35, 12);
        });
      if (lod === 0)
        p.g('yPaintYellow').with(M(T(0, 1.5, 3.52), RY(0)), () =>
          P.hazardStripes(p.g('hazard'), 8, 0.6, { pitch: 0.6 }),
        );
    },
    { lods: 2, lodDist: [200] },
  );
  pcu.forEach((p, k) => {
    kit.place('pcu', T(p[0], p[1], p[2]), { seed: k * 0.3 });
    for (let c = 0; c < 2; c++) {
      const g = kit.sink(c === 1 ? 'yCableOrange' : 'yCable', p, { tag: 'cable' });
      const a = [p[0] - 3 + c * 3, p[1] + 8, p[2]];
      const b = [C[0] + 6, -30 + c * 2 + k, 14 + k * 3];
      const path = bezier(a, add(a, [0, 12, 0]), add(b, [10, -4, 2]), b, 20);
      tube(g, path, 0.4 - c * 0.08, 8);
    }
    kit.place(equipName(rand), T(p[0], p[1], p[2] + 6.5), { seed: rand() });
  });
  ctx.anchors.powerUnits = pcu.map((p) => p.slice());
}

//
//
//
function buildFoundryFrame(ctx) {
  const { kit, layout: L } = ctx;
  const C = L.foundry.center,
    R = L.foundry.crucibleRadius;
  kit.merge(
    T(0, 0, 0),
    (p) => {
      const gn = p.g('yTrussNode'),
        gh = tone(p.g('dHot')),
        gj = p.g('dJoint'),
        gk = tone(p.g('dKeel'));
      //
      const ringR = R + 3.2;
      gn.with(M(T(C[0], C[1], C[2]), RZ(-PI / 2)), () =>
        lathe(
          gn,
          [
            [ringR - 1.2, -1.4],
            [ringR + 1.2, -1.4],
            [ringR + 1.5, -1.0],
            [ringR + 1.5, 1.0],
            [ringR + 1.2, 1.4],
            [ringR - 1.2, 1.4],
            [ringR - 1.2, -1.4],
          ],
          72,
          { crease: 0.5 },
        ),
      );
      for (let k = 0; k < 16; k++) {
        const a = (k * TAU) / 16;
        const d = [0, Math.cos(a), Math.sin(a)];
        rod(gn, madd(C, d, R + 0.2), madd(C, d, ringR - 1), 0.35, 8);
      }
      //
      const x = C[0];
      latticePier(p, [x, KEEL.top - 2, KEEL.z], [x, -36, -2], 14, 18, 10, 14, {
        brace: 'fBrace',
        side: X,
        core: 'dTankGold',
        bay: 5,
        x: true,
      });
      cbox(gj, 11, 5, 18, 0.8, [x + 1, -35, 0]);
      for (const e of [-1, 1])
        unitFace(p, frameY([e, 0, 0], [x + 1 + e * 5.4, -35, 0], Z), 16, 4, 11 + e, { cell: 2, depth: 0.8 });
      for (const s of [-1, 1]) {
        lattice(
          p,
          [
            [x, -35, s * 7, 9, 8],
            [x, -29, s * 22, 8, 7, 6],
            [x, -16, s * 29, 6, 5.5],
          ],
          X,
          { brace: 'fBrace', bay: 4.5, segs: 2, x: true, rc: 0.6 },
        );
        const tr = [x, -15.5, s * 25.5];
        pinJoint(gj, p.g('dChord'), [x, -16, s * 26], X, 2.6, 4);
        //
        strut(gh, gj, [x - 22, KEEL.top, KEEL.z + s * 12], [x - 3.5, -28, s * 22], 0.8);
        strut(gh, gj, [x + 22, KEEL.top, KEEL.z + s * 12], [x + 3.5, -28, s * 22], 0.8);
      }
      //
      const hx = KEEL.x0,
        kb = keelBottom(hx),
        km = (KEEL.top + kb) / 2;
      taper(
        gk,
        [hx + 4, km, KEEL.z],
        [hx - 14, km, KEEL.z],
        2 * KEEL.hw + 4,
        KEEL.top - kb + 4,
        2 * KEEL.hw - 8,
        KEEL.top - kb - 8,
        { ch: 4 },
      );
      cbox(gj, 5, KEEL.top - kb + 5, 2 * KEEL.hw + 5, 1.5, [hx + 3, km, KEEL.z]);
      for (const s of [-1, 1])
        P.latheAlong(
          p.g('dJoint'),
          [hx - 13, km, KEEL.z + s * 7],
          [-1, 0, 0],
          [
            [3, 0],
            [3.2, 2],
            [6, 10],
            [5.6, 10],
            [2.6, 3],
            [0, 3],
          ],
          24,
          { crease: 0.6 },
        );
      //
      latticePier(p, [hx + 8, KEEL.top - 2, -20], [-462, -38, -20], 9, 9, 7, 7, { brace: 'fBrace', bay: 4.5 });
      cbox(gj, 7.5, 2, 7.5, 0.4, [-462, -38, -20]);
      strut(gh, gj, [-460, -39, -18], [x - 5, -35, -8], 1.0);
      //
      for (const s of [-1, 1])
        unitFace(p, frameY([0, 0, s], [hx + 3, km, KEEL.z + s * (KEEL.hw + 2.4)], Y), 26, 4, 5 + s, {
          cell: 2.5,
          depth: 1,
        });
    },
    { at: C },
  );
  //
  for (let i = 0; i < 3; i++) kit.place('dWalk', T(C[0] + 18 + i * 12, -57.9, 32.5), { seed: 0.2 });
  for (let i = 0; i < 3; i++) kit.place('dWalk', T(C[0] - 17 + i * 12, 18.3, -37.5), { seed: 0.2 });
  for (let i = 0; i < 6; i++)
    kit.place('dWalk', T(-404 + i * 12 + (i > 2 ? 24 : 0), KEEL.top + 0.4, KEEL.z + KEEL.hw - 6), { seed: 0.2 });
  for (const [dx, dz] of [
    [-30, 4],
    [-14, 6],
    [14, 4],
    [40, 2],
    [60, -14],
    [70, 6],
  ])
    kit.place('gTankPair', T(C[0] + dx, KEEL.top + 0.1, KEEL.z + dz), { seed: 0.4 });
  for (let i = 0; i < 10; i++)
    kit.place('gEquip' + (i % 6), T(C[0] - 40 + i * 13, KEEL.top + 0.1, KEEL.z - 13 + (i % 2) * 9), { seed: i / 10 });
}
