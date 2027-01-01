//
//
//
import { T, M, RZ, basis, cbox, box, rod, cyl, beam, add, lerp3, frameY, TAU, X, Z, lerp, clamp } from './yard-geo.js';
import {
  unitFace,
  hash1,
  knuckles,
  girder,
  girderFrames,
  loft,
  secRect,
  taper,
  collar,
  pinJoint,
  strut,
  tone,
  resetTone,
  smoothPath,
  pathSampler,
} from './yard-truss.js';
import * as P from './yard-parts.js';
import { rng } from './yard-base.js';
import { buildFitOut } from './yard-dockfit.js';

const PI = Math.PI;

//
export const KEEL = { x0: -478, x1: 316, top: -50, z: -8, hw: 19 };

//
export const STATIONS = [
  { id: 'main', x: -150, w: 20, kind: 'main' },
  { id: 'gantry', x: -62, w: 18, kind: 'gantry' },
  { id: 'mast', x: 26, w: 18, kind: 'mast' },
];

//
const DEPTH = [
  [-478, 36],
  [-400, 42],
  [-270, 38],
  [-150, 34],
  [-62, 32],
  [120, 30],
  [316, 24],
];
export function keelDepth(x) {
  for (let i = 1; i < DEPTH.length; i++)
    if (x <= DEPTH[i][0])
      return lerp(DEPTH[i - 1][1], DEPTH[i][1], clamp((x - DEPTH[i - 1][0]) / (DEPTH[i][0] - DEPTH[i - 1][0]), 0, 1));
  return DEPTH[DEPTH.length - 1][1];
}
export const keelBottom = (x) => KEEL.top - keelDepth(x);
export const keelHalf = (x) => KEEL.hw;

export function dockDims(L) {
  const d = L.dock;
  const hx = d.length / 2,
    hz = d.width / 2,
    hy = d.height / 2;
  return {
    hx,
    hy,
    hz,
    bay: d.trussBay,
    g: 10,
    cy: hy - 5,
    cz: hz - 5,
    x0: -hx,
    x1: hx,
    keel: KEEL,
    stations: STATIONS,
  };
}

export function buildDock(ctx) {
  resetTone();
  const D = dockDims(ctx.layout);
  ctx.dock = D;
  ctx.dockOut = { clamps: [], floodlights: [], platforms: [], cranes: [] };
  ctx.dockRand = rng(9173);
  ctx.ribs = [];
  ctx.cranes = [];
  buildKeel(ctx);
  ctx.movers = []; //
  buildFitOut(ctx);
  return ctx.dockOut;
}

const one = (ctx, at, fn) => ctx.kit.merge(T(0, 0, 0), fn, { at });

//
//
function keelSec(hw, h, inset = 0) {
  const t = h / 2,
    b = -h / 2 + inset,
    w = hw - inset,
    c = Math.min(9, h * 0.36);
  return [
    [-w + c, b],
    [w - c, b],
    [w, b + c],
    [w, t - 1.2],
    [w - 1.2, t],
    [-w + 1.2, t],
    [-w, t - 1.2],
    [-w, b + c],
  ];
}
function keelFrames(xs, grow = 0) {
  const F = girderFrames(
    xs.map((x) => [x, KEEL.top - keelDepth(x) / 2, KEEL.z]),
    Z,
  );
  F.forEach((f, i) => {
    f.hw = keelHalf(xs[i]) + grow;
    f.hh = keelDepth(xs[i]);
  });
  return F;
}

//
export const KEEL_SPANS = [
  { a: -478, b: -392, kind: 'clad', mat: 'dHot' },
  { a: -392, b: -290, kind: 'clad', mat: 'dKeel' },
  { a: -290, b: -205, kind: 'open' },
  { a: -205, b: -120, kind: 'clad', mat: 'dKeel' },
  { a: -120, b: 20, kind: 'open' },
  { a: 20, b: 150, kind: 'clad', mat: 'dKeel' },
  { a: 150, b: 240, kind: 'open' },
  { a: 240, b: 316, kind: 'clad', mat: 'dKeel' },
];

function buildKeel(ctx) {
  const { top, z: kz } = KEEL;
  for (const sp of KEEL_SPANS) {
    const n = Math.max(1, Math.round((sp.b - sp.a) / 20));
    const xs = [...Array(n + 1).keys()].map((i) => lerp(sp.a, sp.b, i / n));
    one(ctx, [(sp.a + sp.b) / 2, top, kz], (p) => {
      const gJ = p.g('dJoint'),
        gC = tone(p.g('dChord')),
        gD = tone(p.g('dDeck'));
      //
      const F = keelFrames(xs);
      loft(gD, F, (i, f) => secRect(2 * f.hw - 3, 1.0, 0, [0, f.hh / 2 - 0.55]), { width: 30 });
      for (const s of [-1, 1])
        loft(gC, F, (i, f) => secRect(6, 6.5, 0.8, [s * (f.hw - 1.5), f.hh / 2 - 3]), { wearEdges: [1, 3, 5, 7] });
      //
      for (const s of [-1, 1]) loft(p.g('dRam'), F, (i, f) => secRect(1.3, 0.9, 0.15, [s * 9, f.hh / 2 + 0.5]));
      {
        //
        //
        const clad = sp.kind === 'clad';
        const gR = tone(p.g(clad ? 'dKeel' : 'dRecess')),
          gB = p.g(sp.mat === 'dHot' ? 'dHot' : 'dBrace');
        loft(gR, F, (i, f) => secRect(2 * f.hw - (clad ? 8 : 24), f.hh - (clad ? 6 : 18), 3, [0, 0.5]), {
          width: 20,
          ao: () => 0.75,
        });
        loft(tone(p.g('dKeel')), F, (i, f) => secRect(2 * f.hw - 4, 3, 0.4, [0, f.hh / 2 - 2.4]), { width: 20 });
        const nb = Math.max(1, Math.round((sp.b - sp.a) / 13));
        const lo = (x, s) => [x, keelBottom(x) + 2.2, kz + s * (keelHalf(x) - (clad ? 3.5 : 6))];
        const hi = (x, s) => [x, top - 3.5, kz + s * (keelHalf(x) - 2)];
        for (const s of [-1, 1])
          loft(
            gC,
            girderFrames(
              xs.map((x) => lo(x, s)),
              Z,
            ),
            secRect(5.5, 5.5, 0.7),
          );
        //
        const wt = [...Array(nb).keys()].map(
            (i) => [0.7, 1.5, 0.9, 1.2, 0.65, 1.35][(i + Math.round(-sp.a / 7) + 60) % 6],
          ),
          sw = wt.reduce((u, v) => u + v, 0);
        const bx = [sp.a + 1.5];
        for (const v of wt) bx.push(bx[bx.length - 1] + (v / sw) * (sp.b - sp.a - 3));
        bx.push(bx[nb] + 1);
        for (let i = 0; i <= nb; i++) {
          const x = bx[i],
            x2 = bx[i + 1];
          for (const s of [-1, 1]) {
            cbox(gJ, 4.4, 4.6, 4.6, 0.5, lo(x, s));
            cbox(gJ, 4.4, 3, 4.6, 0.4, add(hi(x, s), [0, -1.2, 0]));
            taper(gB, lo(x, s), hi(x, s), 3, 3, 3, 3, { up: X, caps: false });
            if (i < nb) {
              const h = hash1(x * 1.37 + s * 5.1),
                xm = (x + x2) / 2,
                bl = x2 - x - 4,
                zc = kz + s * (keelHalf(xm) - 4.5);
              const y0 = keelBottom(xm) + 6,
                y1 = top - 6,
                ym = (y0 + y1) / 2,
                bh = y1 - y0;
              const near = sp.a < -280; //
              if (clad && h < (near ? 0.7 : 0.6)) {
                //
                const face = frameY([0, 0, s], [xm, ym, zc - s * 0.1], X);
                if (!near && h < 0.34 && h > 0.2) {
                  const g = tone(p.g(h < 0.28 ? 'dTankGold' : 'dTankSilver'));
                  for (const e of [-1, 1])
                    g.with(M(T(xm, ym + e * bh * 0.24, zc), RZ(-PI / 2)), () =>
                      P.tank(g, Math.min(3.2, bh * 0.2), bl - 4, 1),
                    );
                } else if (!near && h <= 0.2) {
                  cbox(tone(p.g(h < 0.1 ? 'dModule' : 'gClothB')), bl, bh * 0.8, 5, 0.6, [xm, ym, zc + s * 0.5]);
                  for (const e of [-1, 1]) box(gJ, 1, bh * 0.84, 5.4, [xm + e * bl * 0.3, ym, zc + s * 0.5]);
                  box(p.g('dRecess'), bl * 0.4, bh * 0.3, 5.3, [xm, ym, zc + s * 0.5]);
                } else
                  unitFace(
                    p,
                    face,
                    bl + 1.5,
                    bh + 2,
                    x * 0.37 + s,
                    near
                      ? {
                          cell: 3,
                          depth: 1.6,
                          mats: ['dModule', 'dHot', 'dTankGold', 'dKeel', 'dTankSilver', 'dRib', 'dRecess'],
                        }
                      : {
                          cell: 4.5,
                          depth: 2.2,
                          mats: ['dModule', 'gCloth', 'dTankGold', 'dTankSilver', 'dModule', 'dRib', 'dRecess'],
                        },
                  );
                if (near) taper(gB, lo(x, s), hi(x2, s), 1.2, 1.2, 1.2, 1.2, { caps: false });
              } else {
                taper(
                  gB,
                  i & 1 ? hi(x, s) : lo(x, s),
                  i & 1 ? lo(x2, s) : hi(x2, s),
                  near ? 1.4 : 2.0,
                  near ? 1.4 : 2.0,
                  near ? 1.4 : 2.0,
                  near ? 1.4 : 2.0,
                  { caps: false },
                );
                const m0 = lerp3(lo(x, s), hi(x, s), 0.5),
                  m1 = lerp3(lo(x2, s), hi(x2, s), 0.5);
                if (h > 0.3) taper(gB, m0, m1, 0.9, 0.9, 0.9, 0.9, { caps: false });
                if (near) {
                  taper(gB, i & 1 ? lo(x, s) : hi(x, s), i & 1 ? hi(x2, s) : lo(x2, s), 0.8, 0.8, 0.8, 0.8, {
                    caps: false,
                  });
                  unitFace(p, frameY([0, 0, s], [xm, ym - bh * 0.2, zc - s * 0.1], X), bl, bh * 0.5, x * 0.91 + s, {
                    cell: 2.5,
                    depth: 1.2,
                  });
                } else if (!clad && h < 0.5) {
                  //
                  unitFace(
                    p,
                    frameY([0, 0, s], [xm, ym, kz + s * (keelHalf(xm) - 6.6)], X),
                    bl,
                    bh * 0.8,
                    x * 0.53 + s,
                    { cell: 4.5, depth: 2 },
                  );
                }
              }
            }
          }
          taper(gB, lo(x, -1), lo(x, 1), 2.2, 2.2, 2.2, 2.2, { caps: false });
          if (i < nb) taper(gB, lo(x, i & 1 ? 1 : -1), lo(x2, i & 1 ? -1 : 1), 1.8, 1.8, 1.8, 1.8, { caps: false });
          if (i < nb && sp.a < -280) {
            const xm = (x + x2) / 2;
            unitFace(
              p,
              frameY([0, -1, 0], [xm, keelBottom(xm) + 4.1, kz], X),
              x2 - x - 2,
              2 * keelHalf(xm) - 16,
              x * 1.9,
              { cell: 3.5, depth: 1.2 },
            );
          }
        }
      }
    });
  }
}
