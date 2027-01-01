//
import {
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
  sphere,
  torus,
  filletPath,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  len,
  dot,
  frameX,
  frameY,
  frameZ,
  basis,
  TAU,
  X,
  Y,
  Z,
  lerp,
} from './yard-geo.js';
import { triTruss, boxTruss } from './yard-truss.js';
import * as P from './yard-parts.js';
import { rng } from './yard-base.js';

const PI = Math.PI;
const SMALL = { lods: 3, lodDist: [35, 110], cullDist: 420, shadowLod: 1 };
const MED = { lods: 3, lodDist: [70, 220], cullDist: 900, shadowLod: 1 };

//
export const surf = (p, n, hint = X) => frameY(n, p, hint);

export function defineGreebles(kit) {
  //
  kit.define(
    'gRcs',
    (p, lod) => {
      const gb = p.g('yPaintGrey'),
        gn = p.g('engineBell');
      P.rcsQuad(gb, gn, 1.6, lod);
      if (lod === 0) {
        for (const s of [-1, 1])
          p.g('hazard').with(M(T(0, 0, s * 0.62), RX(-PI / 2)), () =>
            P.hazardStripes(p.g('hazard'), 1.1, 0.12, { pitch: 0.16 }),
          );
      }
    },
    MED,
  );
  kit.define(
    'gRcsBig',
    (p, lod) => {
      //
      const gb = p.g('yPaintWhite'),
        gn = p.g('engineBell'),
        gd = p.g('yTrussNode');
      cbox(gb, 4.2, 1.6, 2.6, lod ? 0 : 0.25, [0, 0.8, 0]);
      cbox(gd, 4.6, 0.25, 3.0, 0.05, [0, 0.12, 0]);
      const prof = [
        [0.12, 0],
        [0.14, 0.15],
        [0.32, 0.7],
        [0.29, 0.7],
        [0.12, 0.2],
      ];
      const segs = lod ? 6 : 12;
      for (const s of [-1, 1]) {
        P.latheAlong(gn, [s * 2.1, 0.9, 0], [s, 0, 0], prof, segs, { crease: 0.7 });
        P.latheAlong(gn, [0.8, 0.9, s * 1.3], [0, 0, s], prof, segs, { crease: 0.7 });
        P.latheAlong(gn, [-0.8, 0.9, s * 1.3], [0, 0, s], prof, segs, { crease: 0.7 });
      }
      P.latheAlong(gn, [0, 1.6, 0], Y, prof, segs, { crease: 0.7 });
      if (lod === 0) for (const s of [-1, 1]) box(p.g('yPaintRed'), 0.3, 0.03, 1.6, [s * 1.5, 1.615, 0], 8);
    },
    MED,
  );
  //
  const r = rng(4242);
  for (let v = 0; v < 6; v++) {
    const seed = 100 + v * 17;
    kit.define(
      'gEquip' + v,
      (p, lod) => {
        const rr = rng(seed);
        const mats = ['yPaintGrey', 'yPaintWhite', 'yBeta', 'yTrussNode', 'yPaintGrey', 'mliBlack', 'gold'];
        const gd = p.g('ySteelDark');
        //
        const W = 2.2 + rr() * 2.4,
          D = 1.4 + rr() * 1.2;
        box(gd, W, 0.06, D, [0, 0.03, 0], 8);
        //
        let x = -W / 2 + 0.1;
        while (x < W / 2 - 0.4) {
          const w = Math.min(W / 2 - 0.1 - x, 0.4 + rr() * 1.1);
          if (w < 0.3) break;
          const h = D * (0.45 + rr() * 0.45),
            d = 0.25 + rr() * 0.7;
          const mat = mats[Math.floor(rr() * mats.length)];
          const g = p.g(mat);
          const z = (rr() - 0.5) * (D - h) * 0.8;
          g.with(T(x + w / 2, 0.06, z), () => {
            if (rr() < 0.3) P.equipmentRack(g, gd, w * 0.92, h, d, lod, rr);
            else P.junctionBox(g, gd, w * 0.92, h, d, lod);
          });
          if (lod === 0 && rr() < 0.5) {
            //
            const gc = p.g(rr() < 0.3 ? 'yCableOrange' : 'yCable');
            tube(
              gc,
              filletPath(
                [
                  [x + w / 2, 0.06 + d * 0.5, z + h / 2],
                  [x + w / 2, 0.06 + d * 0.5, D / 2 + 0.1],
                  [x + w / 2, 0.08, D / 2 + 0.25],
                ],
                0.1,
                2,
              ),
              0.04,
              5,
            );
          }
          if (lod === 0 && rr() < 0.25)
            box(p.g('yLampGreen', { castShadow: false }), 0.05, 0.02, 0.05, [x + w * 0.3, 0.06 + d + 0.03, z], 8);
          x += w + 0.08;
        }
        if (lod < 2 && rr() < 0.5) {
          //
          const gt = p.g(rr() < 0.5 ? 'yPaintWhite' : 'yPaintGreen');
          gt.with(M(T(0, 0.3, -D / 2 - 0.3), RZ(PI / 2)), () => P.tank(gt, 0.22, W * 0.6, lod + 1));
        }
      },
      SMALL,
    );
  }
  void r;
  kit.define(
    'gJbox',
    (p, lod) => {
      P.junctionBox(p.g('yPaintGrey'), p.g('ySteelDark'), 0.7, 0.9, 0.4, lod);
      if (lod === 0) box(p.g('yPaintYellow'), 0.3, 0.01, 0.12, [0, 0.425, -0.2], 8);
    },
    SMALL,
  );
  //
  kit.define(
    'gTankPair',
    (p, lod) => {
      const gt = p.g('gold'),
        gf = p.g('yTrussNode');
      for (const s of [-1, 1]) {
        gt.with(M(T(0, 0.85, s * 0.75), RZ(PI / 2)), () => P.tank(gt, 0.62, 3.2, lod));
        for (const x of [-1.1, 1.1]) {
          box(gf, 0.15, 0.5, 1.3, [x, 0.25, s * 0.75]);
          if (lod < 2)
            gf.with(M(T(x, 0.85, s * 0.75), RZ(PI / 2)), () =>
              lathe(
                gf,
                [
                  [0.62, -0.06],
                  [0.66, -0.05],
                  [0.66, 0.05],
                  [0.62, 0.06],
                ],
                lod ? 10 : 20,
              ),
            );
        }
      }
      if (lod < 2)
        P.pipe(
          p.g('yAlu'),
          [
            [2.0, 0.85, 0.75],
            [2.4, 0.85, 0.75],
            [2.4, 0.85, -0.75],
            [2.0, 0.85, -0.75],
          ],
          0.06,
          6,
          0.2,
        );
      if (lod === 0)
        P.pipe(
          p.g('yAlu'),
          [
            [2.4, 0.85, 0],
            [2.6, 0.85, 0],
            [2.6, 0.0, 0],
          ],
          0.07,
          6,
          0.2,
        );
    },
    MED,
  );
  kit.define(
    'gTankSphere',
    (p, lod) => {
      const gt = p.g('silver'),
        gf = p.g('yTrussNode');
      gt.with(T(0, 1.5, 0), () => P.sphereTank(gt, gf, 1.3, lod));
      for (let k = 0; k < 4; k++) {
        const a = (k * PI) / 2 + PI / 4;
        rod(gf, [Math.cos(a) * 1.2, 0, Math.sin(a) * 1.2], [Math.cos(a) * 1.25, 1.5, Math.sin(a) * 1.25], 0.06, 6);
      }
      box(gf, 2.2, 0.1, 2.2, [0, 0.05, 0], 8);
      if (lod < 2)
        P.pipe(
          p.g('yAlu'),
          [
            [0, 0.25, 0],
            [0, 0.15, 0],
            [1.6, 0.15, 0],
          ],
          0.08,
          6,
          0.1,
        );
    },
    MED,
  );
  kit.define(
    'gTankBig',
    (p, lod) => {
      //
      const gt = p.g('gold'),
        gf = p.g('yTrussNode'),
        gs = p.g('silver');
      gt.with(M(T(0, 2.6, 0), RZ(PI / 2)), () => P.tank(gt, 2.2, 8, lod));
      if (lod < 2)
        for (let x = -3.5; x <= 3.6; x += 1.75)
          gs.with(M(T(x, 2.6, 0), RZ(PI / 2)), () =>
            lathe(
              gs,
              [
                [2.21, -0.05],
                [2.23, -0.04],
                [2.23, 0.04],
                [2.21, 0.05],
              ],
              lod ? 12 : 28,
            ),
          );
      for (const x of [-3, 3]) {
        cbox(gf, 0.5, 1.6, 4.0, 0.05, [x, 0.8, 0]);
        gf.with(M(T(x, 2.6, 0), RZ(PI / 2)), () =>
          lathe(
            gf,
            [
              [2.2, -0.2],
              [2.3, -0.15],
              [2.3, 0.15],
              [2.2, 0.2],
            ],
            lod ? 12 : 28,
          ),
        );
      }
      if (lod < 2)
        P.pipe(
          p.g('yAlu'),
          [
            [5.1, 2.6, 0],
            [5.8, 2.6, 0],
            [5.8, 0.3, 0],
            [6.5, 0.3, 0],
          ],
          0.15,
          8,
          0.4,
        );
    },
    MED,
  );
  //
  kit.define(
    'gRail',
    (p, lod) => {
      const g = p.g('yPaintYellow');
      for (let i = 0; i < 4; i++) g.with(T(i * 1.6, 0, 0), () => P.handrail(g, 1.1, lod, { standoff: 0.12 }));
    },
    { lods: 2, lodDist: [40], cullDist: 160 },
  );
  kit.define(
    'gRailLong',
    (p, lod) => {
      const g = p.g('yPaintYellow');
      for (let i = 0; i < 8; i++) g.with(T(i * 1.6, 0, 0), () => P.handrail(g, 1.1, lod, { standoff: 0.12 }));
    },
    { lods: 2, lodDist: [40], cullDist: 160 },
  );
  //
  kit.define(
    'gWhip',
    (p, lod) => {
      const g = p.g('yTrussNode');
      P.whipAntenna(g, 4, lod);
      g.with(T(0.6, 0, 0.3), () => P.whipAntenna(g, 2.5, lod));
      cbox(p.g('yPaintGrey'), 1.2, 0.3, 0.8, 0.04, [0.3, 0.15, 0.15]);
    },
    { lods: 2, lodDist: [60], cullDist: 300 },
  );
  kit.define(
    'gDish',
    (p, lod) => {
      const gd = p.g('yPaintWhite'),
        gf = p.g('yTrussNode');
      cyl(gf, 0.5, 0, 0.6, lod ? 8 : 16, { ch: 0.05 });
      rod(gf, [0, 0.6, 0], [0, 2.2, 0], 0.15, 8);
      cbox(gf, 0.8, 0.6, 0.8, 0.05, [0, 2.3, 0]);
      gd.with(M(T(0, 2.8, 0), RZ(-0.6)), () => P.dishAntenna(gd, gf, 2.4, lod));
    },
    MED,
  );
  kit.define(
    'gDishBig',
    (p, lod) => {
      const gd = p.g('yPaintWhite'),
        gf = p.g('yTrussNode'),
        gt = p.g('yTruss');
      gt.with(RZ(PI / 2), () => triTruss(gt, gf, 8, 0.8, 6, { lod, rl: 0.08 }));
      cbox(gf, 2.2, 0.4, 2.2, 0.05, [0, 0.2, 0]);
      cyl(gf, 0.9, 8, 9, lod ? 10 : 20, { ch: 0.08 });
      gd.with(M(T(0, 9.8, 0), RZ(-0.5)), () => P.dishAntenna(gd, gf, 5.5, lod));
    },
    { lods: 3, lodDist: [120, 350] },
  );
  kit.define(
    'gYagi',
    (p, lod) => {
      const g = p.g('yTrussNode');
      rod(g, [0, 0, 0], [0, 3, 0], 0.06, 6);
      g.with(M(T(0, 3, 0), RZ(0.2)), () => P.yagiAntenna(g, 3, lod));
      g.with(M(T(0, 2.2, 0), RY(1.4)), () => P.yagiAntenna(g, 2.2, lod));
      cbox(g, 0.5, 0.3, 0.5, 0.04, [0, 0.15, 0]);
    },
    { lods: 2, lodDist: [60], cullDist: 300 },
  );
  //
  kit.define(
    'gHatch',
    (p, lod) => {
      P.hatch(p.g('yPaintGrey'), p.g('ySteelDark'), 0.7, lod);
      if (lod < 2) {
        const gy = p.g('yPaintYellow');
        lathe(
          gy,
          [
            [1.0, 0.0],
            [1.0, 0.015],
            [1.15, 0.015],
            [1.15, 0.0],
          ],
          lod ? 12 : 24,
        );
        gy.with(T(0, 0, 1.35), () => P.handrail(gy, 0.9, lod));
      }
    },
    SMALL,
  );
  kit.define('gVent', (p, lod) => P.ventGrille(p.g('yPaintGrey'), p.g('ySteelDark'), 1.6, 1.1, lod), SMALL);
  kit.define('gGrapple', (p, lod) => P.grapple(p.g('yPaintGrey'), p.g('ySteelDark'), 1.4, lod), {
    lods: 2,
    lodDist: [40],
    cullDist: 150,
  });
  for (const [k, mat] of [
    ['R', 'yLampRed'],
    ['G', 'yLampGreen'],
    ['A', 'yLampAmber'],
    ['W', 'yLampWhite'],
  ]) {
    kit.define('gBeacon' + k, (p, lod) => P.beacon(p.g('yTrussNode'), p.g(mat, { castShadow: false }), 2.2, lod), {
      lods: 2,
      lodDist: [60],
      cullDist: 1500,
      shadowLod: 1,
    });
  }
  //
  kit.define(
    'gHazard',
    (p, lod) => {
      const gh = p.g('hazard');
      gh.with(RX(-PI / 2), () => P.hazardStripes(gh, 4, 0.4, { pitch: 0.5 }));
    },
    { lods: 2, lodDist: [50], cullDist: 200 },
  );
  //
  kit.define(
    'gPipes15',
    (p, lod) => {
      P.pipeRun(
        [p.g('yAlu'), p.g('yPaintWhite'), p.g('copper')],
        p.g('yTrussNode'),
        15,
        [
          { z: -0.5, y: 0.35, r: 0.16, m: 0 },
          { z: -0.1, y: 0.3, r: 0.1, m: 1 },
          { z: 0.25, y: 0.4, r: 0.2, m: 1 },
          { z: 0.6, y: 0.28, r: 0.07, m: 2 },
        ],
        lod,
        { support: 3.75 },
      );
      if (lod === 0) {
        //
        const gv = p.g('yPaintRed');
        cbox(gv, 0.5, 0.5, 0.5, 0.05, [7.5, 0.4, 0.25]);
        gv.with(T(7.5, 0.65, 0.25), () => {
          cyl(gv, 0.04, 0, 0.3, 6);
          torus(gv, 0.2, 0.025, 12, 4);
        });
      }
    },
    { lods: 3, lodDist: [60, 200], cullDist: 700 },
  );
  kit.define(
    'gTray15',
    (p, lod) => {
      P.cableTray(p.g('yGalv'), [p.g('yCable'), p.g('yCable'), p.g('yCableOrange'), p.g('yCable')], 15, 0.9, lod, {
        n: 6,
        h: 0.18,
      });
      if (lod < 2) for (let x = 1.5; x < 15; x += 3) box(p.g('yTrussNode'), 0.08, 0.3, 1.0, [x, -0.15, 0]);
    },
    { lods: 3, lodDist: [50, 160], cullDist: 600 },
  );
  kit.define(
    'gTray15b',
    (p, lod) => {
      P.cableTray(p.g('yGalv'), [p.g('yCable'), p.g('yCableOrange')], 15, 0.5, lod, { n: 3, h: 0.14 });
      p.g('yGalv').with(T(0, 0, 0.75), () =>
        P.cableTray(p.g('yGalv'), [p.g('yCable')], 15, 0.5, lod, { n: 3, h: 0.14 }),
      );
      if (lod < 2) for (let x = 1.5; x < 15; x += 3) box(p.g('yTrussNode'), 0.08, 0.3, 1.4, [x, -0.15, 0.37]);
    },
    { lods: 3, lodDist: [50, 160], cullDist: 600 },
  );
  //
  kit.define(
    'gCrate',
    (p, lod) => {
      const g = p.g('yPaintWhite', { paint: true }),
        gf = p.g('yTrussNode');
      cbox(g, 2.4, 1.6, 1.6, lod ? 0 : 0.06, [0, 0.8, 0]);
      if (lod < 2) {
        for (const x of [-0.8, 0.8]) box(gf, 0.1, 1.64, 1.64, [x, 0.8, 0]);
        box(gf, 2.44, 0.1, 1.64, [0, 0.05, 0]);
      }
      if (lod === 0) box(p.g('yPaintOrange'), 0.6, 0.3, 0.02, [0, 1.0, 0.81], 32);
    },
    MED,
  );
  kit.define(
    'gOru',
    (p, lod) => {
      //
      const g = p.g('yBeta'),
        gf = p.g('yTrussNode');
      cbox(g, 1.8, 1.2, 1.2, lod ? 0 : 0.08, [0, 0.6, 0]);
      if (lod < 2) {
        box(gf, 1.9, 0.08, 1.3, [0, 0.04, 0]);
        g.with(T(0, 1.2, 0), () => P.handrail(p.g('yPaintYellow'), 0.6, lod));
      }
      if (lod === 0) g.with(T(0.5, 1.2, 0.3), () => P.grapple(gf, gf, 0.8, 1));
    },
    SMALL,
  );
  //
  kit.define(
    'gWorkLight',
    (p, lod) => {
      const gh = p.g('yPaintGrey'),
        gl = p.g('yLampWhite', { castShadow: false });
      rod(gh, [0, 0, 0], [0, 1.2, 0], 0.05, 6);
      gh.with(M(T(0, 1.3, 0), RX(0.5)), () => P.floodHead(gh, gl, 0.7, lod));
    },
    SMALL,
  );
}

//
export const equipName = (rand) => 'gEquip' + Math.floor(rand() * 6);
