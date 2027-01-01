//
//
import {
  basis,
  rbox,
  T,
  M,
  RY,
  RZ,
  cbox,
  box,
  rod,
  tube,
  cyl,
  lathe,
  beam,
  sphere,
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
  TAU,
  X,
  Y,
  Z,
  clamp,
  lerp,
} from './yard-geo.js';
import { unitFace, hash1, girder, taper, pinJoint, ram, strut, tone } from './yard-truss.js';
import * as P from './yard-parts.js';
import { surf, equipName } from './yard-greebles.js';
import { KEEL, KEEL_SPANS, keelBottom, keelHalf } from './yard-dock.js';

const PI = Math.PI;
const one = (ctx, at, fn, m = T(0, 0, 0)) => ctx.kit.merge(m, fn, { at });
const alongX = (x, y, z) => M(T(x, y, z), RZ(-PI / 2));
const lampG = (p, m) => p.g(m, { castShadow: false });

export function buildFitOut(ctx) {
  defineFitParts(ctx.kit);
  ctx.anchors.clamps = [];
  ctx.anchors.floodlights = [];
  ctx.anchors.platforms = [];
  ctx.anchors.manipulators = [];
  ctx.anchors.stagedPlates = [];
  buildPower(ctx);
  buildFittings(ctx);
}

//
//
export function pressureModule(p, r, L, o = {}) {
  const g = tone(p.g(o.mat || 'dModule')),
    gj = p.g('dJoint');
  const c = o.cone ?? r * 0.55,
    e = o.end ?? r * 0.55,
    segs = o.segs || 32;
  lathe(
    g,
    [
      [0, 0],
      [e, 0],
      [r * 0.97, c * 0.9],
      [r, c],
      [r, L - c],
      [r * 0.97, L - c * 0.9],
      [e, L],
      [0, L],
    ],
    segs,
    { crease: 0.4 },
  );
  const n = Math.max(1, Math.round((L - 2 * c) / (o.ring || 8)));
  for (let i = 0; i <= n; i++) {
    const y = lerp(c + 0.4, L - c - 0.4, i / n);
    lathe(
      gj,
      [
        [r - 0.05, y - 0.45],
        [r + 0.3, y - 0.3],
        [r + 0.3, y + 0.3],
        [r - 0.05, y + 0.45],
      ],
      segs,
      { crease: 0.5 },
    );
  }
  if (!o.mat) {
    //
    const f = p.g(hash1(r * 3 + L) < 0.6 ? 'dTankGold' : 'dTankSilver');
    lathe(
      f,
      [
        [e + 0.1, -0.06],
        [r * 0.97 + 0.08, c * 0.9],
        [r + 0.03, c],
      ],
      segs,
      { crease: 0.4 },
    );
  }
  for (const a of o.windows || []) {
    const rr = r + 0.12;
    for (let y = c + 2, k = 0; y < L - c - 2; y += 1.7, k++)
      for (const row of [-1, 1]) {
        const grp = hash1(Math.floor(k / 4) * 3.7 + L * 1.3 + a * 5 + row * 0.9),
          h = hash1(k * 1.91 + row * 7.3 + r);
        const lit = grp > 0.42 && h > 0.2;
        const gm = lit ? p.g(h > 0.75 ? 'gPaneDim' : 'gPane') : p.g('gGlass'),
          da = 0.55 / r,
          aa = a + (row * 1.0) / r;
        lathe(
          gm,
          [
            [rr, y],
            [rr, y + 1.1],
          ],
          1,
          { crease: 1, a0: aa - da, a1: aa + da },
        );
      }
  }
  //
  if (r > 4)
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + 0.4 + (i % 2) * 0.3,
          h = hash1(r * 7 + L + i * 3.3 + k * 1.9);
        if (h > 0.5 || (o.windows || []).some((w) => Math.abs(Math.atan2(Math.sin(a - w), Math.cos(a - w))) < 0.62))
          continue;
        const y0 = lerp(c + 0.4, L - c - 0.4, i / n) + 1.2,
          y1 = lerp(c + 0.4, L - c - 0.4, (i + 1) / n) - 1.2;
        if (y1 - y0 < 1.5) continue;
        if (h < 0.3)
          lathe(
            p.g(h < 0.17 ? 'dTankGold' : 'dTankSilver'),
            [
              [r + 0.12, y0],
              [r + 0.12, y1],
            ],
            6,
            { crease: 1, a0: a - 0.42, a1: a + 0.42 },
          );
        else
          g.with(M(RY(-a), T(r, (y0 + y1) / 2, 0)), () =>
            cbox(h < 0.4 ? gj : p.g('sRad'), 1.0, (y1 - y0) * 0.6, r * 0.35, 0.15, [0.3, 0, 0]),
          );
      }
  if (o.band)
    lathe(
      p.g(o.band),
      [
        [r + 0.06, c + 1.2],
        [r + 0.06, c + 2.6],
      ],
      segs,
      { crease: 1 },
    );
}

//
function defineFitParts(kit) {
  kit.define(
    'dWalk',
    (p, lod) => {
      P.deckSegment(p.g('deck'), p.g('dJoint'), 12, 2.4, lod, { th: 0.12 });
      const g = p.g('yPaintYellow');
      g.with(T(0, 0, 1.15), () => P.guardRail(g, null, 12, lod, { post: 2, r: 0.035 }));
    },
    { lods: 2, lodDist: [120], cullDist: 420 },
  );
  //
  kit.define(
    'dFlood',
    (p, lod) => {
      const gh = p.g('dJoint'),
        gl = lampG(p, 'yLampWhite');
      cbox(gh, 6.4, 2.6, 1.0, lod ? 0 : 0.15, [0, 0, -0.2]);
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 2; j++) box(gl, 1.2, 0.85, 0.1, [-2.25 + i * 1.5, -0.55 + j * 1.1, 0.33], 32);
    },
    { lods: 2, lodDist: [150] },
  );
  //
  kit.define('dShoe', (p) => {
    const gp = p.g('yRubber'),
      gh = p.g('dMech'),
      gj = p.g('dJoint');
    cbox(gp, 0.8, 9, 10, 0.2, [-0.4, 0, 0]);
    cbox(gh, 1.4, 9.6, 10.6, 0.3, [-1.5, 0, 0]);
    taper(gj, [-2.1, 0, 0], [-4.2, 0, 0], 8, 7, 4.5, 4.5);
  });
  //
  kit.define(
    'dBoxA',
    (p, lod) => {
      const g = p.g('dCargoA'),
        gj = p.g('dJoint');
      box(gj, 12, 0.5, 5, [0, 0.25, 0]);
      for (const e of [-1, 1])
        for (const k of [-1, 1])
          cbox(g, 5.4, 2.0, 4.4 - (k > 0 ? 0.4 : 0), lod ? 0 : 0.25, [e * 2.95, 1.6 + k * 1.1 + 1.0, 0]);
      for (const e of [-1, 1]) box(gj, 0.6, 5, 5, [e * 5.8, 2.5, 0]);
    },
    { lods: 2, lodDist: [350] },
  );
  kit.define(
    'dBoxB',
    (p, lod) => {
      const g = p.g('dTankSilver'),
        gj = p.g('dJoint');
      for (const k of [-1, 1])
        for (const e of [-1, 1]) g.with(alongX(0, 2.5 + e * 1.2, k * 1.2), () => P.tank(g, 1.15, 10, 2));
      for (const e of [-1, 1]) cbox(gj, 1.2, 5, 5, lod ? 0 : 0.3, [e * 3.6, 2.5, 0]);
    },
    { lods: 2, lodDist: [350] },
  );
  kit.define(
    'dBoxC',
    (p, lod) => {
      const g = p.g('dCargoC'),
        gj = p.g('dJoint');
      box(gj, 12, 0.6, 5, [0, 0.3, 0]);
      box(gj, 12, 0.5, 5, [0, 4.75, 0]);
      for (const e of [-1.5, -0.5, 0.5, 1.5])
        for (const k of [-1, 1]) cbox(g, 2.5, 3.9, 2.0, lod ? 0 : 0.2, [e * 2.95, 2.55, k * 1.15]);
    },
    { lods: 2, lodDist: [350] },
  );
  //
  kit.define(
    'dPad',
    (p, lod) => {
      const g = p.g('dDeck'),
        gl = lampG(p, 'yLampCool');
      lathe(
        g,
        [
          [0, -0.8],
          [2.6, -0.8],
          [2.8, -0.5],
          [2.8, 0],
          [0, 0],
        ],
        8,
        { crease: 0.3 },
      );
      lathe(
        gl,
        [
          [2.0, 0.03],
          [1.7, 0.03],
        ],
        16,
      );
      for (let k = 0; k < 3; k++) g.with(RY((k * TAU) / 3), () => box(p.g('dMech'), 0.5, 1.2, 0.5, [2.4, 0.6, 0]));
    },
    { lods: 2, lodDist: [100] },
  );
}

//
//
export function buildHolds(ctx) {
  const { kit, H } = ctx;
  for (const R of ctx.ribs) {
    for (const [G, s, u] of R.holds) {
      const f = G.at(G.L * s);
      const contact = H.P(R.x, u, 0.1),
        n = H.N(R.x, u);
      const wrist = madd(contact, n, 4.6);
      const heavy = R.kind === 'main' ? 1.35 : 1;
      const offs = G.half && G.half(f.d) > 9 ? [-G.half(f.d), G.half(f.d)] : [0];
      for (const o of offs) {
        const c = add(contact, [o, 0, 0]),
          w = add(wrist, [o, 0, 0]);
        const base = add(f.p, [o, 0, 0]);
        kit.place('dShoe', frameX(neg(n), Math.abs(n[1]) > 0.9 ? X : Y, c), { seed: 0.3 });
        one(ctx, c, (p) => {
          const r = 1.9 * heavy * (offs.length > 1 ? 0.8 : 1);
          ram(p.g('dMech'), p.g('dRam'), p.g('dJoint'), base, w, r, X);
          //
          const d = norm(sub(w, base)),
            q = norm(cross(d, X));
          if (offs.length === 1)
            for (const e of [-1, 1])
              strut(
                p.g('dJoint'),
                p.g('dJoint'),
                add(madd(base, q, e * 3.5), [e * f.w * 0.35, 0, 0]),
                lerp3(base, w, 0.5),
                0.7,
              );
        });
        ctx.anchors.clamps.push({ base, contact: c, normal: n });
        ctx.dockOut.clamps.push({ base, contact: c });
      }
    }
    //
    if (R.kind !== 'gantry') {
      const contact = H.P(R.x, 0.75, 0.1),
        n = H.N(R.x, 0.75),
        base = [R.x, KEEL.top + 1, 0];
      kit.place('dShoe', frameX(neg(n), X, contact), { seed: 0.6 });
      one(ctx, contact, (p) => {
        const hb = contact[1] - 12;
        girder(
          p,
          [
            [R.x, KEEL.top, 0, 16, 16],
            [R.x, hb, 0, 12, 12],
          ],
          Z,
          { chord: 'dKeel', bay: 8, clad: [[0, 1]] },
        );
        for (const e of [-1, 1])
          ram(
            p.g('dMech'),
            p.g('dRam'),
            p.g('dJoint'),
            [R.x + e * 4, hb, 0],
            madd(add(contact, [e * 4, 0, 0]), n, 4.4),
            2.2,
            Z,
          );
      });
      ctx.anchors.clamps.push({ base, contact, normal: n });
    }
  }
}

//
//
//
function buildControl(ctx) {
  const R = ctx.ribs.find((r) => r.kind === 'mast');
  const c = [R.x, 84, -74];
  one(ctx, c, (p) => {
    const g = tone(p.g('dModule')),
      gj = p.g('dJoint'),
      gk = tone(p.g('dKeel'));
    taper(gj, [R.x, 68, -74], [R.x, 77, -74], 15, 16, 12, 12, { up: X });
    //
    g.with(T(c[0], c[1] - 9, c[2]), () => {
      lathe(
        g,
        [
          [0, 0],
          [6, 0],
          [9, 3],
          [9, 15],
          [6, 18],
          [0, 18],
        ],
        40,
        { crease: 0.4 },
      );
      for (const y of [3.5, 14.5])
        lathe(
          gj,
          [
            [8.9, y - 0.6],
            [9.5, y - 0.4],
            [9.5, y + 0.4],
            [8.9, y + 0.6],
          ],
          40,
          { crease: 0.5 },
        );
    });
    g.with(alongX(c[0] + 7, c[1], c[2]), () =>
      pressureModule(p, 6.5, 36, { windows: [PI / 2 - 0.3, PI / 2 + 0.5], ring: 8 }),
    );
    g.with(alongX(c[0] - 33, c[1], c[2]), () =>
      pressureModule(p, 6, 26, { windows: [PI / 2], ring: 8, band: 'dMarkRed' }),
    );
    g.with(alongX(c[0] + 43, c[1], c[2]), () => P.dockingPort(p.g('white'), gj, gj, 3, 0));
    g.with(frameY([0, 0, -1], add(c, [0, 0, -7])), () => pressureModule(p, 5, 18, { ring: 7, mat: 'dTankSilver' }));
    //
    const cab = add(c, [0, 0, 20]);
    g.with(frameY(Z, add(c, [0, 0, 7])), () => {
      pressureModule(p, 5, 16, { ring: 6, cone: 1.5, end: 4.2 });
      for (let k = 0; k < 16; k++)
        lathe(
          p.g((k * 7) % 11 < 5 ? 'gPane' : 'gGlass'),
          [
            [4.3, 16],
            [4.3, 18],
          ],
          2,
          { crease: 1, a0: (k * TAU) / 16 + 0.04, a1: ((k + 1) * TAU) / 16 - 0.04 },
        );
      lathe(
        gj,
        [
          [4.6, 15.6],
          [4.6, 16.1],
          [4.2, 16.1],
        ],
        32,
        { crease: 0.5 },
      );
      lathe(
        gk,
        [
          [4.2, 18],
          [4.6, 18],
          [4.6, 18.6],
          [2.5, 20],
          [0, 20],
        ],
        32,
        { crease: 0.5 },
      );
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU;
        rod(gj, [Math.cos(a) * 4.4, 16, Math.sin(a) * 4.4], [Math.cos(a) * 4.4, 18, Math.sin(a) * 4.4], 0.2, 6);
      }
    });
    g.with(T(c[0], c[1] + 8, c[2]), () => pressureModule(p, 4, 12, { ring: 6 }));
    //
    const G = R.far,
      pts = [];
    for (let i = 0; i <= 12; i++) {
      const f = G.at(lerp(8, G.L, i / 12));
      const sg = f.n[2] < 0 || f.n[1] < -0.5 ? 1 : -1;
      pts.push(G.pt(f, 0, sg * (f.h / 2 + 2.6)));
    }
    tube(g, pts, 2.8, 16, { caps: true });
    for (let i = 1; i < 12; i += 2) {
      const d = norm(sub(pts[i + 1], pts[i - 1]));
      P.cylAlong(gj, madd(pts[i], d, -0.6), madd(pts[i], d, 0.6), 3.3, 16);
    }
    taper(gj, [c[0] - 22, c[1] + 4, c[2]], [c[0] - 22, c[1] + 26, c[2]], 2.4, 2.4, 1.2, 1.2, { up: Z });
    box(gj, 9, 1, 1, [c[0] - 22, c[1] + 20, c[2]]);
    box(lampG(p, 'dLampRed'), 1.0, 1.0, 1.0, [c[0] - 22, c[1] + 26.5, c[2]]);
    R.cab = cab;
  });
  ctx.kit.place('gDishBig', M(T(c[0] + 28, c[1] + 6, c[2]), RY(2.4)), { seed: 0.2 });
  ctx.kit.place('gDish', M(T(c[0], c[1] + 19.8, c[2]), RY(0.8)), { seed: 0.5 });
  R.control = c;
}

//
export const POWER = { x: -236, y: -93, z: -8 };
function buildPower(ctx) {
  const { x, y, z } = POWER;
  one(ctx, [x, y, z], (p) => {
    const g = tone(p.g('dModule')),
      gj = p.g('dJoint'),
      gk = tone(p.g('dKeel'));
    cbox(gk, 64, 10, 22, 0.8, [x, -84, z]);
    for (let i = 0; i < 4; i++) {
      const xx = x - 22.5 + i * 15;
      tone(g);
      cbox(['dModule', 'dTankGold', 'dModule', 'dTankSilver'].map((n) => p.g(n))[i], 12, 13, 18, 0.8, [xx, y + 1.5, z]);
      cbox(gj, 12.6, 1.6, 18.6, 0.3, [xx, y - 2, z]);
      for (const s of [-1, 1])
        unitFace(p, frameY([0, 0, s], [xx, y + 3.2, z + s * 8.9], X), 11, 8, xx + s, {
          cell: 3,
          depth: 1.6,
          mats: ['dTankGold', 'dRib', 'dTankGold', 'dJoint'],
        });
    }
    //
    for (const e of [-1, 1])
      for (const s of [-1, 1])
        strut(p.g('dRib'), gj, [x + e * 26, y - 4, z + s * 7], [x + e * 2, y - 15, z - 14 + s * 2], 1.1);
    cbox(gj, 12, 6, 12, 0.6, [x, y - 5, z]);
  });
}

//
function outriggerDeck(ctx, x0, x1, side, reach, y = KEEL.top - 4) {
  const zi = KEEL.z + side * (KEEL.hw - 2),
    zo = zi + side * reach;
  one(ctx, [(x0 + x1) / 2, y, (zi + zo) / 2], (p) => {
    const gd = tone(p.g('dDeck')),
      gk = tone(p.g('dKeel')),
      gj = p.g('dJoint');
    cbox(gd, x1 - x0, 1.2, reach, 0.2, [(x0 + x1) / 2, y - 0.8, (zi + zo) / 2]);
    cbox(gk, x1 - x0 + 0.6, 2.6, 2, 0.3, [(x0 + x1) / 2, y - 1.9, zo]);
    const n = Math.max(2, Math.round((x1 - x0) / 16));
    for (let i = 0; i <= n; i++) {
      const x = lerp(x0 + 1.5, x1 - 1.5, i / n);
      taper(gk, [x, y - 4, zi], [x, y - 2.4, zo], 2, 5, 1.8, 2.2);
      if (i % 2 === 0 || i === n)
        strut(
          p.g('dBrace'),
          gj,
          [x, keelBottom(x) + 3, KEEL.z + side * (KEEL.hw - 6)],
          [x, y - 3.5, zi + side * reach * 0.7],
          1.0,
        );
    }
    //
    const q = [x0 + 3, y + 9, zo - side * 2];
    taper(gj, [q[0], y, q[2]], q, 1.2, 1.2, 0.9, 0.9, { up: X });
    ctx.deckLights = (ctx.deckLights || []).concat([[q, [(x0 + x1) / 2, y, (zi + zo) / 2]]]);
  });
  ctx.anchors.platforms.push({ root: [(x0 + x1) / 2, y, zi], tip: [(x0 + x1) / 2, y, zo] });
  return { x0, x1, y, zi, zo, side };
}

function buildCargoDeck(ctx) {
  const { kit, dockRand: rand } = ctx;
  const stack = (D, fill) => {
    const rows = Math.floor(Math.abs(D.zo - D.zi) / 6.2) - 1;
    for (let x = D.x0 + 8; x < D.x1 - 12; x += 13.5)
      for (let r = 0; r < rows; r++) {
        if (rand() > fill) continue;
        const h = 1 + Math.floor(rand() * 1.8);
        const k = 'ABC'[Math.floor(rand() * 3)];
        for (let j = 0; j < h; j++)
          kit.place(
            'dBox' + (rand() < 0.7 ? k : 'ABC'[Math.floor(rand() * 3)]),
            T(x, D.y + j * 5, D.zo - D.side * (5 + r * 6)),
            { seed: rand() },
          );
      }
  };
  stack(outriggerDeck(ctx, -118, -84, 1, 32, KEEL.top - 12), 0.7);
  //
  const D = outriggerDeck(ctx, -38, 12, 1, 30, KEEL.top - 10);
  ctx.stageDeck = D;
  one(ctx, [-13, D.y, 30], (p) => {
    const gj = p.g('dJoint');
    for (let r = 0; r < 3; r++) {
      const x = -29 + r * 16,
        z = D.zo - 9;
      for (const e of [-1, 1]) for (const s of [-1, 1]) box(gj, 1.2, 12, 1.2, [x + e * 6.5, D.y + 6, z + s * 5]);
      const n = 5 - r;
      for (let i = 0; i < n; i++)
        cbox(p.g(i % 3 === 2 ? 'dChord' : 'yPrimer'), 11.5, 1.3, 9, 0.2, [x, D.y + 1.2 + i * 2.1, z]);
      ctx.anchors.stagedPlates.push({ pos: [x, D.y, z] });
    }
  });
}

//
//
export function arm(p, a, b, pole, o = {}) {
  const r = o.r || 1.5,
    bend = o.bend ?? 0.25;
  const d = sub(b, a),
    L = len(d),
    dir = mul(d, 1 / L);
  const pp = norm(sub(pole, mul(dir, dot(pole, dir))));
  const elbow = madd(lerp3(a, b, o.split ?? 0.5), pp, L * bend);
  const side = norm(cross(dir, pp));
  const g = p.g(o.mat || 'dModule'),
    gj = p.g('dJoint'),
    gm = p.g('dMech');
  for (const [u, v, k] of [
    [a, elbow, 1],
    [elbow, b, 0.85],
  ]) {
    const rr = r * k,
      l = dist(u, v),
      e = (rr * 1.6) / l;
    rod(g, lerp3(u, v, e), lerp3(u, v, 1 - e), rr, 14, true);
    rod(gj, u, lerp3(u, v, e * 1.2), rr * 0.8, 10);
    rod(gj, lerp3(u, v, 1 - e * 1.2), v, rr * 0.8, 10);
    rod(gm, lerp3(u, v, 0.47), lerp3(u, v, 0.53), rr * 1.1, 14, true);
  }
  for (const [q, k] of [
    [a, 1.5],
    [elbow, 1.35],
    [b, 1.15],
  ])
    pinJoint(gj, gm, q, side, r * k, r * 1.5, { segs: 16 });
  return { elbow, side };
}

//
export function heavyArm(p, a, b, pole) {
  const d = sub(b, a),
    L = len(d),
    dir = mul(d, 1 / L);
  const pp = norm(sub(pole, mul(dir, dot(pole, dir))));
  const elbow = madd(lerp3(a, b, 0.5), pp, L * 0.3),
    side = norm(cross(dir, pp));
  for (const [u, v, w] of [
    [a, elbow, 6],
    [elbow, b, 4.6],
  ])
    girder(
      p,
      [
        [...lerp3(u, v, 0.06), w, w],
        [...lerp3(u, v, 0.94), w * 0.85, w * 0.85],
      ],
      side,
      {
        chord: 'dModule',
        clad: [
          [0, 0.15],
          [0.85, 1],
        ],
        bay: 7,
      },
    );
  for (const [q, k] of [
    [a, 5],
    [elbow, 4.4],
    [b, 3.4],
  ])
    pinJoint(p.g('dJoint'), p.g('dMech'), q, side, k, k * 1.05);
  return { elbow };
}

function buildManipulators(ctx) {
  const { H } = ctx;
  //
  const gan = ctx.ribs.find((r) => r.kind === 'gantry'),
    main = ctx.ribs.find((r) => r.kind === 'main');
  const spots = [
    { base: add(main.far.at(main.far.L).p, [10, -4, -6]), tip: H.P(main.x + 34, 0.27, 8), pole: [0.3, 1, 0.2], r: 1.8 },
    {
      base: add(gan.far.at(gan.far.L * 0.7).p, [gan.far.half(gan.far.L * 0.7), 0, 0]),
      tip: H.P(gan.x - 40, 0.42, 12),
      pole: [0, 1, -0.4],
      r: 1.6,
    },
  ];
  for (const s of spots) {
    one(ctx, lerp3(s.base, s.tip, 0.5), (p) => {
      cbox(p.g('dJoint'), 6, 6, 6, 0.6, s.base);
      arm(p, s.base, s.tip, s.pole, { r: s.r, bend: 0.22 });
      const n = norm([0, s.tip[1], s.tip[2]]);
      p.g('dMech').with(frameY(neg(n), s.tip, X), () => {
        cyl(p.g('dMech'), 2.0, 0.5, 4, 14, { ch: 0.3 });
        box(lampG(p, 'yLampWhite'), 1.2, 0.2, 1.2, [0, 4.05, 0]);
      });
    });
    const n = norm([0, -s.tip[1], -s.tip[2]]);
    addLight(ctx, madd(s.tip, n, 4.5), n, 500, 30, { radius: 0.4, kind: 'work', dist: 8, push: 0.2 });
    ctx.anchors.manipulators.push({ base: s.base, tip: s.tip });
  }
  const mast = ctx.ribs.find((q) => q.kind === 'mast');
  one(ctx, mast.deck, (p) => {
    const d = mast.deck;
    p.g('dModule').with(alongX(d[0] - 9, d[1] + 4, d[2] + 5), () =>
      pressureModule(p, 3.6, 18, { ring: 6, windows: [PI / 2], segs: 20 }),
    );
    for (const e of [-1, 1]) cbox(p.g('dJoint'), 2, 2, 6, 0.2, [d[0] + e * 5, d[1] + 0.8, d[2] + 5]);
    cbox(p.g('dMech'), 5, 4, 5, 0.4, [d[0] - 5, d[1] + 2, d[2] - 7]);
  });
  ctx.anchors.platforms.push({ root: mast.deck, tip: mast.deck });
}

//
export const LIGHT_GAIN = 0.32;
export function addLight(ctx, pos, aim, power, range, o = {}) {
  const c = o.color || [1.0, 0.93, 0.84];
  const dist_ = o.dist || 50,
    push = o.push ?? 0.45;
  const p = madd(pos, aim, dist_ * push);
  const k = (1 - push) * (1 - push) * LIGHT_GAIN;
  ctx.lights.push({
    pos: p,
    color: [c[0] * power * k, c[1] * power * k, c[2] * power * k],
    range: range * (1 - push * 0.5),
    radius: o.radius ?? 1.5,
    aim,
    kind: o.kind || 'flood',
    fixture: pos,
    push,
    cone: o.cone,
  });
}

//
//
export function flood(ctx, mount, pos, target, gain = 1, o = {}) {
  const d = dist(pos, target),
    aim = norm(sub(target, pos));
  ctx.kit.place('dFlood', frameZ(aim, Math.abs(aim[1]) > 0.95 ? X : Y, pos), { seed: 0.5 });
  if (dist(mount, pos) > 0.5)
    one(ctx, pos, (p) => taper(p.g('dJoint'), mount, madd(pos, aim, -0.6), 1.4, 1.4, 1.0, 1.0));
  const power = ((5200 * (d * d)) / (75 * 75)) * gain;
  addLight(ctx, pos, aim, power, d * 2, { dist: d, cone: o.cone, color: o.color });
  ctx.anchors.floodlights.push({ pos, aim });
}

function buildFloodlights(ctx) {
  for (const R of ctx.ribs) {
    const x = R.x;
    //
    const hi = R.over
      ? add(R.over, [0, -7, 0])
      : R.kind === 'gantry'
        ? [x, 58, -58]
        : R.kind === 'mast'
          ? add(R.cab, [0, -9, 0])
          : R.tip.p;
    const hm = R.over
      ? R.over
      : R.kind === 'gantry'
        ? [x, 60, -62]
        : R.kind === 'mast'
          ? add(R.cab, [0, -5, 0])
          : R.tip.p;
    const hw = (R.kind === 'gantry' ? 12 : R.over || R.cab ? 6 : R.tip.w / 2) + 2.5;
    for (const e of [1]) flood(ctx, hm, add(hi, [e * hw, -2, 3]), [x + e * 48, 22, 12], 1.5, { cone: 50 });
    //
    const f = R.far.at(R.far.L * (R.kind === 'gantry' ? 0.62 : R.over ? 0.45 : 0.6));
    const fm = f.p;
    for (const e of [-1])
      flood(
        ctx,
        add(fm, [e * f.w * 0.4, 0, 0]),
        add(fm, [e * (f.w / 2 + 2), 3, f.h / 2 + 2]),
        [x + e * 50, 0, -30],
        0.8,
        { cone: 48 },
      );
    //
    const n = R.near.at(R.near.L);
    for (const e of [-1])
      flood(ctx, n.p, add(n.p, [e * (n.w / 2 + 1.5), 2, 0]), [x + e * 42, -6, 30], 0.75, { cone: 44 });
  }
  for (const [q, t] of ctx.deckLights || [])
    flood(ctx, q, add(q, [1.5, 0.5, 0]), t, 0.9, { cone: 40, color: [1, 0.9, 0.78] });
  //
  for (const x of [-205])
    flood(ctx, [x, KEEL.top, KEEL.z + 16], [x, KEEL.top + 3, KEEL.z + 17], [x + 10, -26, 22], 0.35, {
      cone: 50,
      color: [1, 0.86, 0.7],
    });
}

//
function buildFittings(ctx) {
  const { kit, dockRand: rand } = ctx;
  //
  for (const R of ctx.ribs)
    if (R.kind === 'main' || R.over) {
      const q = add(R.far.at(R.far.L).p, [0, 5, 0]);
      one(ctx, q, (p) => box(lampG(p, 'dLampRed'), 1.0, 1.0, 1.0, q));
    }
  for (const sp of KEEL_SPANS) {
    one(ctx, [(sp.a + sp.b) / 2, KEEL.top, 0], (p) => {
      //
      const pts = [sp.a, sp.b].map((x) => [x, KEEL.top - 5.2, KEEL.z + keelHalf(x) - 3.6]);
      rod(p.g('dChord'), pts[0], pts[1], 0.6, 8);
      rod(p.g('yCableOrange'), add(pts[0], [0, -1.3, -0.4]), add(pts[1], [0, -1.3, -0.4]), 0.45, 6);
    });
    //
    for (let x = sp.a + 6; x < sp.b - 6; x += 9) {
      if (rand() < (hash1(Math.floor(x / 60)) > 0.5 ? 0.7 : 0.1))
        kit.place(
          equipName(rand),
          M(T(x, KEEL.top + 0.1, KEEL.z + (rand() < 0.5 ? -4 : 4)), RY(rand() < 0.5 ? 0 : PI)),
          { seed: rand() },
        );
      if (rand() < 0.3) kit.place('gHatch', T(x + 4, KEEL.top + 0.1, KEEL.z - 13), { seed: rand() });
    }
  }
  //
  const busy = (x) => ctx.ribs.some((R) => Math.abs(R.x - x) < 16);
  for (let x = -270; x < 300; x += 11) {
    if (busy(x) || rand() < (hash1(Math.floor(x / 50) + 3) > 0.45 ? 0.2 : 0.85)) continue;
    const z = KEEL.z + (rand() < 0.5 ? -1 : 1) * (3 + rand() * 2),
      L = 4 + rand() * 5,
      H = 1.5 + rand() * 2.5,
      W = 3 + rand() * 2;
    const mat = ['dModule', 'dRib', 'dJoint', 'dTankGold', 'dKeel'][Math.floor(rand() * 5)];
    one(ctx, [x, KEEL.top, z], (p) => {
      unitFace(p, T(x, KEEL.top - 0.1, z), L + 2, W + 2, x * 0.77, {
        cell: 2.8,
        depth: H * 0.8,
        mats: [mat, 'dModule', 'dRib', 'dJoint', 'dTankGold'],
      });
    });
  }
  //
  for (const [x, k] of [
    [-104, 1],
    [60, 1],
    [-330, 1],
    [-182, 0],
    [210, 0],
  ]) {
    const y = keelBottom(x);
    one(ctx, [x, y, KEEL.z], (p) => {
      const gj = p.g('dJoint');
      cbox(gj, 30, 2.5, 24, 0.4, [x, y + 1, KEEL.z]);
      if (k)
        p.g('dModule').with(alongX(x - 16, y - 6, KEEL.z), () =>
          pressureModule(p, 5.5, 32, { ring: 8, windows: [PI / 2 + 0.6] }),
        );
      else unitFace(p, frameY([0, -1, 0], [x, y - 0.2, KEEL.z], X), 28, 22, x * 1.3, { cell: 5, depth: 5 });
      if (k) for (const e of [-1, 1]) box(gj, 2, 5, 6, [x + e * 8, y - 1.5, KEEL.z]);
    });
  }
  //
  for (const x of [-300, 310])
    for (const s of [-1, 1])
      kit.place('gRcsBig', surf([x, KEEL.top - 2, KEEL.z + s * (keelHalf(x) + 0.3)], [0, 0, s], X), { seed: rand() });
}
