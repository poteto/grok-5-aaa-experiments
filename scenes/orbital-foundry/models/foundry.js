//
//
//
//
import * as C from './core.js';
import {
  range,
  grid,
  wall,
  Body,
  band,
  run,
  about,
  bar,
  ibeam,
  plateGirder,
  hoopY,
  drum,
  vesselY,
  tube,
  panel,
  spar,
  ribbed,
  mergeParts,
  wob,
  gear,
  mast,
} from './foundry-kit.js';
const { add, sub, mul, madd, dot, cross, norm, mix, clamp, smooth, dist, keys, spline, circle, TAU } = C;

export const PARAMS = {
  age: 0.7, //
  coils: 3, //
  furnace: 14, //
  capacitorTiers: 3, //
  radiator: 30, //
  stock: 4, //
  backdrop: 1, //
};

const MATS = {
  crew: ['paint-safety', { name: 'crew-traverse-rail', age: 0.2, contact: 0.6, tint: [0.7, 0.62, 0.5] }],
  svc: ['paint-grey', { name: 'service-panel', age: 0.15, tint: [0.5, 0.5, 0.5] }],
  case: ['steel', { name: 'coil-casing', age: 0.15, tint: [0.86, 0.88, 0.92] }],
  case2: ['furnace-alloy', { name: 'coil-casing-refit', age: 0.2, tint: [0.84, 0.8, 0.78] }],
  ladle: ['furnace-alloy', { name: 'ladle-shell', age: 0.25, tint: [0.78, 0.7, 0.65] }],
  scorch: ['furnace-alloy', { name: 'scorched-lining', age: 0.3, contact: 0.5, tint: [0.78, 0.68, 0.61] }],
  crust: ['furnace-alloy', { name: 'worn-lip', age: 0.3, contact: 0.7, tint: [0.78, 0.72, 0.68] }],
  back: ['steel', { name: 'structure-rear', age: 0.2, tint: [0.55, 0.55, 0.57] }],
  gear: ['steel', { name: 'handling-gear', age: 0.2, contact: 0.35, tint: [0.95, 0.72, 0.58] }],
  hull: ['steel', { name: 'plating', age: 0.05, tint: [1.0, 0.98, 0.96] }],
  hull2: ['paint-grey', { name: 'paint', age: 0.15, tint: [0.72, 0.7, 0.68] }],
  hull3: ['furnace-alloy', { name: 'plating-heat', age: 0.15, tint: [0.78, 0.74, 0.72] }],
  hull4: ['steel', { name: 'plating-old', age: 0.22, tint: [0.82, 0.8, 0.8] }],
  steel: ['steel', { name: 'structure', age: 0.1, tint: [0.95, 0.95, 0.97] }],
  frame: ['steel', { name: 'frame', age: 0.1, tint: [1.05, 1.03, 1.02] }],
  alloy: ['furnace-alloy', { name: 'furnace', age: 0.15, tint: [0.92, 0.88, 0.86] }],
  liner: ['furnace-alloy', { name: 'refractory', age: 0.2, tint: [1.0, 0.9, 0.82] }],
  bright: ['brushed', { name: 'machined', age: -0.1, contact: 0.5, tint: [0.8, 0.8, 0.8] }],
  anod: ['anodised', { name: 'fittings', age: 0.1, contact: 0.2, tint: [0.75, 0.74, 0.72] }],
  pipe: ['furnace-alloy', { name: 'conduit', age: 0.15, tint: [1.0, 0.96, 0.92] }],
  copper: ['furnace-alloy', { name: 'conductor', age: 0.0, tint: [1.3, 0.88, 0.66] }],
  vessel: ['furnace-alloy', { name: 'vessel', age: 0.1, tint: [1.0, 1.0, 1.0] }],
  shade: ['steel', { name: 'structure-dark', age: 0.2, tint: [0.26, 0.26, 0.28] }],
  shade2: ['furnace-alloy', { name: 'machinery-dark', age: 0.2, tint: [0.22, 0.22, 0.225] }],
  acc: ['steel', { name: 'accumulator', age: 0.2, tint: [0.27, 0.28, 0.3] }],
  acc2: ['furnace-alloy', { name: 'accumulator-fittings', age: 0.2, tint: [0.25, 0.25, 0.26] }],
  shield2: ['steel', { name: 'heat-shield-back', age: 0.25, tint: [0.36, 0.35, 0.35] }],
  shield: ['carbon', { name: 'heat-shield', age: 0.2, tint: [0.7, 0.72, 0.78] }],
  shade3: ['steel', { name: 'plating-dark', age: 0.2, tint: [0.22, 0.22, 0.24] }],
  safe: ['paint-safety', { name: 'hazard', age: 0.2, contact: 0.3, tint: [0.6, 0.55, 0.5] }],
  grip: ['steel', { name: 'fittings-worn', age: 0.1, contact: 0.9, tint: [1.45, 1.45, 1.45] }],
  stock: ['steel', { name: 'product', age: -0.6, contact: 0.1, tint: [1.15, 1.13, 1.1] }],
  dark: ['carbon', { name: 'recess', age: 0.1 }],
  slag: ['slag', { name: 'slag', age: 0.3 }],
  rad: ['radiator', { name: 'radiator', age: 0.15, tint: [0.36, 0.355, 0.35] }],
  rad2: ['radiator', { name: 'radiator-aged', age: 0.25, tint: [0.3, 0.29, 0.28] }],
};

const Z0 = 60,
  XA = 0,
  XB = 28,
  RC = 2.5;

export function build({ lod = 0, seed = 1, params = {} } = {}) {
  const P = { ...PARAMS, ...params };
  lod = clamp(Math.round(lod), 0, 2);
  const b = new C.Builder('caster', { lod, seed, size: 140, minFeature: [0, 0.5, 1.8][lod] });
  b.baseAge = P.age;
  b.q = [1, 0.45, 0.28][lod];
  const R = C.rng(seed * 31 + 7);
  const M = {};
  for (const k in MATS) M[k] = [MATS[k][0], { ...MATS[k][1], age: clamp(P.age + MATS[k][1].age) }];
  let rear = 0;
  const use = (k, fn, o) => {
    if (rear && !o && (k === 'steel' || k === 'frame' || k === 'hull4')) k = 'back';
    return b.use(M[k][0], o ? { ...M[k][1], ...o } : M[k][1], fn);
  };
  const tone = (v, fn) => {
    rear = v;
    fn();
    rear = 0;
  };
  const set = (k, o) => b.mat(M[k][0], o ? { ...M[k][1], ...o } : M[k][1]);
  const d0 = (fn) => lod === 0 && fn(),
    d1 = (fn) => lod <= 1 && fn(),
    LV = (a, c, d) => [a, c, d][lod];
  set('steel');
  const X = { b, P, lod, R, M, use, set, d0, d1, LV, tone };
  X.sp = (...a) => spar(b, ...a);
  X.bm = (a, c, w, h, up) => bar(b, a, c, w, h, up);
  X.ib = (a, c, w, h, up) => ibeam(b, a, c, w, h, up);
  X.pg = (a, c, w, h, up, p) => plateGirder(b, a, c, w, h, up, p);
  X.ring = (ri, ro, y0, y1, n, bv) => hoopY(b, ri, ro, y0, y1, n, bv);
  X.cyl = (r, y0, y1, n, bv) => drum(b, r, y0, y1, n, bv);
  X.pipe = (p, r, n, f) => tube(b, p, r, n, f);
  X.rod = (a, c, r, n = 12) => b.rod(a, c, r, r, { n });
  X.pin = (c, ax, r, w, n = 16) =>
    b.on(madd(c, ax, -w / 2), ax, () =>
      b.lathe(
        r > 0.7 && n > 10
          ? [
              [r * 0.7, 0],
              [r, 0],
              [r, w],
              [r * 0.7, w],
            ]
          : [
              [r, 0],
              [r, w],
              [0, w],
            ],
        { n: Math.min(n, 14) },
      ),
    );
  //
  X.ax = (x, fn) => b.on([x, 0, Z0], [1, 0, 0], fn, [0, 0, 1]);
  X.bolts = (r, y, n, s = 0.14, dir = 1) =>
    d0(() => {
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.5) / n) * TAU;
        const x = r * Math.cos(a),
          z = r * Math.sin(a);
        b.rod([x, y - 0.03 * dir, z], [x, y + s * dir, z], s, s * 0.85, { n: 6 });
      }
    });
  X.lamp = (p, dir, r = 0.25, col = [1, 0.9, 0.75], k = 5) =>
    d1(() =>
      b.on(p, dir, () => {
        use('dark', () =>
          b.lathe(
            [
              [r * 1.4, -0.2],
              [r * 1.4, r * 0.6],
              [0, r * 0.6],
            ],
            { n: 10 },
          ),
        );
        b.with(() => {
          b.lamp(col, k);
          b.def = { ...b.def, keep: true };
          b.lathe(
            [
              [r, r * 0.5],
              [r, r * 0.9],
              [0, r * 1.1],
            ],
            { n: 10 },
          );
        });
      }),
    );
  //
  X.fins = (ri, ro, y0, y1, n, N = 64) => {
    if (lod === 2) return hoopY(b, ri, ro - (ro - ri) * 0.4, y0, y1, N);
    n = Math.max(1, lod ? Math.ceil(n / 2) : n);
    const st = (y1 - y0) / n,
      t = st * 0.42,
      pr = [[ri, y0]];
    for (let i = 0; i < n; i++) {
      const y = y0 + st * i + (st - t) / 2;
      pr.push([ri, y], [ro, y + t * 0.25], [ro, y + t * 0.75], [ri, y + t]);
    }
    pr.push([ri, y1]);
    b.lathe(pr, { n: N, crease: 0.5 });
  };
  tone(1, () => spine(X));
  launcher(X);
  mould(X);
  furnace(X);
  const q0 = b.q;
  if (lod === 1) b.q = 0.36;
  power(X);
  b.q = q0;
  cooling(X);
  b.q *= 0.8;
  tone(1, () => {
    radiators(X);
    mounts(X);
  });
  b.q /= 0.8;
  crew(X);
  melt(X);
  b.view('melt-shot', [-7, 9, 124], [17, 0, 60], 32);
  b.view('launcher', [22, 16, 104], [-16, -2, 58], 42);
  b.view('mould', [-6, 14, 100], [46, -2, 58], 40);
  b.view('plant', [125, 70, 85], [35, -8, -12], 52);
  b.body('root', { mass: 1.2e7, material: 'steel' });
  b.meta.stage = { position: [14, 0, 60], forward: [1, 0, 0], up: [0, 1, 0] };
  b.meta.melts = [
    { a: [XA, 0, Z0], b: [XB, 0, Z0], radius: RC, kelvin: 1900 },
    { a: [POOL, 0, Z0 - 1.5], b: [POOL, 0, Z0 + 1.5], radius: 3, kelvin: 1900, group: 'mould' },
  ];
  b.meta.meltPart = 'melt-column';
  b.meta.meltParts = ['melt-column', 'melt-pool'];
  b.meta.description = 'Induction coil launcher driving melt across a 28 m gap into a sprung mould';
  //
  const model = b.build({
    demo: (t) => {
      const u = ((t % 7) + 7) % 7;
      const coil = -COIL * (1 - smooth(0, 2.2, u) * (1 - smooth(3.6, 6.4, u)));
      const v = u - 1.34,
        m = v < 0 ? 0 : 1.3 * (v < 0.35 ? smooth(0, 0.35, v) : 1 - smooth(0.35, 4.6, v));
      return { coil, mould: m, gantry: -10 + 10 * Math.cos(t * 0.15) };
    },
  });
  mergeParts(model, 32);
  model.meta.meltPartId = model.parts.find((p) => p.name === 'melt-column').id;
  for (const bd of model.bodies) if (bd.material === 'assembly') bd.material = 'steel';
  return model;
}
const POOL = 30.6,
  COIL = 6;
const SY = -26,
  SZ = 22; //

//
//
const NODES = [-62, -44, -24, -6, 14, 34, 50, 64];
function spine(X) {
  const { b, lod, use, d0, d1, LV, bm, sp, cyl, ring, rod } = X;
  const r = 6.5;
  b.on([-73, SY, SZ], [1, 0, 0], () => {
    use(
      'hull4',
      () =>
        b.lathe(
          [
            [0, 0],
            [4, 0],
            [r, 4],
            [r, 142],
            [4, 146],
            [0, 146],
          ],
          { n: 64, crease: 0.5 },
        ),
      { name: 'spine' },
    );
    use('steel', () => {
      for (const x of NODES) ring(r - 0.3, r + 0.8, x + 73 - 1.1, x + 73 + 1.1, 48, 0.2);
    });
    d1(() => {
      const F = (u, v, h) => [(r + h) * Math.cos(u), v, -(r + h) * Math.sin(u)],
        W = [0, 0.2, 0.55, 0.75, 1];
      for (let s = 1; s < NODES.length - 1; s += 2)
        use('hull3', () => {
          for (let i = 0; i < 4; i++)
            panel(
              b,
              F,
              s + W[i] * TAU + 0.005,
              s + W[i + 1] * TAU - 0.005,
              NODES[s] + 74.5,
              NODES[s + 1] + 71.5,
              0.15,
              6,
              1,
            );
        });
    });
    use('pipe', () => {
      for (const a of [0.9, 1.25, 3.6, 5.0])
        rod(
          [(r + 1.9) * Math.cos(a), 8, (r + 1.9) * Math.sin(a)],
          [(r + 1.9) * Math.cos(a), 138, (r + 1.9) * Math.sin(a)],
          a > 3 ? 0.45 : 0.35,
          12,
        );
    });
  });
  //
  use('steel', () => {
    sp([-44, SY, SZ - 3], [-50, -14, -24], 4, 5, 3, 3.5);
    sp([-44, SY + 3, SZ - 4], [-44, -4, 0], 2.5, 3, 2, 2.4);
    sp([50, SY, SZ - 3], [56, -20, -50], 4.5, 5.5, 3.5, 4);
    sp([14, SY + 2, SZ - 4], [10, -3, -30], 6, 7, 5, 6);
    sp([-24, SY + 2, SZ - 4], [-24, -4, -26], 4, 4.5, 3, 3.5);
  });
  b.colCapsule([-67, SY, SZ], [67, SY, SZ], 7);
  b.colCapsule([50, SY, SZ], [56, -20, -50], 3);
  b.colCapsule([14, SY, SZ], [10, -6, -30], 3.5);
}

//
//
function openBed(X, x0, x1, top, hw, supports, kind = 0) {
  const { b, lod, use, bm, d0, d1 } = X;
  const near = (x) => {
    let q = supports[0];
    for (const s of supports) if (Math.abs(s - x) < Math.abs(q - x)) q = s;
    return q;
  };
  const dep = (x) => {
    const e = Math.min(x - x0, x1 - x),
      s = 1 - smooth(2, 9, Math.abs(x - near(x)));
    return 1.15 + (1.0 + 1.9 * s) * smooth(0, 5, e);
  };
  const xs = [x0];
  let k = kind * 3;
  while (x1 - xs[xs.length - 1] > 6.5) {
    const x = xs[xs.length - 1],
      d = Math.abs(x - near(x));
    xs.push(x + (d < 6 ? 2.3 : 3.3 + 1.5 * (((k * 7) % 5) / 4)) * (lod === 2 ? 1.6 : 1));
    k++;
  }
  xs.push(x1);
  const plated = (x) => Math.abs(x - near(x)) < (kind ? 4.2 : 3.4);
  const quad = (z, w, f0, f1) =>
    xs.map((x) => [
      [x, f0(x), z - w],
      [x, f0(x), z + w],
      [x, f1(x), z + w],
      [x, f1(x), z - w],
    ]);
  for (const s of [-1, 1]) {
    const z = Z0 + s * hw,
      tone = s < 0 ? { tint: [0.55, 0.55, 0.57] } : undefined;
    use(
      'steel',
      () => {
        bm([x0, top - 0.45, z], [x1, top - 0.45, z], 1.3, 0.5);
        b.loft(
          quad(
            z,
            0.55,
            (x) => top - dep(x) - 0.15,
            (x) => top - dep(x) + 0.2,
          ),
          { crease: 0.6 },
        );
        for (let i = 0; i < xs.length - 1; i++) {
          const u = xs[i],
            v = xs[i + 1],
            m = (u + v) / 2,
            q = near(m),
            du = top - dep(u),
            dv = top - dep(v),
            hi = top - 0.65;
          if (plated(m)) {
            b.loft(
              [u, v].map((x) => [
                [x, top - dep(x), z - 0.22],
                [x, top - dep(x), z + 0.22],
                [x, hi, z + 0.22],
                [x, hi, z - 0.22],
              ]),
              { crease: 0.6 },
            );
            d1(() => bm([u, hi, z], [u, du, z], 0.12, 0.95, [0, 0, 1]));
            continue;
          }
          bm([u, hi, z], [u, du, z], 0.3, 0.6, [0, 0, 1]);
          //
          const [p0, p1, h0, h1] = q < m ? [u, v, du, hi] : [v, u, dv, hi];
          bm([p0, h0, z], [p1, h1, z], 0.28, 0.5, [0, 0, 1]);
          if (kind && Math.abs(m - q) < 7.5) bm([p0, hi, z], [p1, top - dep(p1), z], 0.2, 0.35, [0, 0, 1]);
          d0(() => {
            const sg = p1 > p0 ? 1 : -1;
            b.extrude(
              [
                [p0, h0 - 0.1],
                [p0 + sg * 1.1, top - dep(p0 + sg * 1.1)],
                [p0 - sg * 0.2, h0 + 0.9],
              ],
              z - 0.36,
              z + 0.36,
            );
            b.extrude(
              [
                [p1, hi],
                [p1 - sg * 1.0, hi],
                [p1 + sg * 0.2, hi - 0.8],
              ],
              z - 0.36,
              z + 0.36,
            );
          });
        }
        bm([x1, top - 0.6, z], [x1, top - dep(x1), z], 0.4, 0.6, [0, 0, 1]);
      },
      tone,
    );
  }
  use(
    'steel',
    () => {
      for (let i = 0; i < xs.length; i += 2) bm([xs[i], top - 1.0, Z0 - hw], [xs[i], top - 1.0, Z0 + hw], 0.5, 0.6);
    },
    { tint: [0.62, 0.61, 0.61] },
  );
}

//
function outrigger(X, x, yTop, zEnd) {
  const { b, use, sp, d1 } = X;
  use('steel', () => {
    sp([x, yTop - 0.6, SZ + 8], [x, yTop - 0.5, zEnd], 2.0, 1.8, 1.5, 1.2, [0, 1, 0], 3);
    const A = [x, SY - 2, SZ + 4],
      Bq = [x, yTop - 0.8, zEnd - 4];
    X.ib(A, Bq, 1.6, 2.0, [1, 0, 0]);
    sp([x, SY + 3, SZ + 4], [x, yTop - 0.6, SZ + 10], 2.2, 2.6, 2, 2.2, [1, 0, 0], 0);
    d1(() => {
      const lo = (z) => mix(A, Bq, (z - A[2]) / (Bq[2] - A[2]));
      let z = SZ + 10,
        st = 8.5;
      //
      X.bm([x, yTop - 1.2, z], lo(z + 2.5), 0.5, 4, [0, 0, 1]);
      for (; z < Bq[2] - 9; z += st, st *= 0.86) {
        X.bm([x, yTop - 0.8, z], lo(z + st), 0.5, 0.6, [1, 0, 0]);
        X.bm([x, yTop - 0.8, z + st], lo(z + st), 0.4, 0.4, [1, 0, 0]);
      }
    });
  });
}

//
function rack(X, x0, x1, y, z, w = 0.5) {
  const { b, lod, bm } = X;
  bm([x0, y - 0.15, z], [x1, y - 0.15, z], w, 0.3);
  if (lod > 1) return;
  const p = lod ? 0.7 : 0.4;
  for (let x = x0 + 0.2; x < x1 - 0.1; x += p) bm([x, y - 0.02, z], [x, y + 0.16, z], 0.18, w * 0.95, [0, 0, 1]);
}

//
//
function cheek(X, rows, zc, t) {
  const { b, lod } = X,
    S = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const n = lod ? 1 : 3;
    for (let k = 0; k < n; k++) S.push(mix(rows[i], rows[i + 1], k / n));
  }
  S.push(rows[rows.length - 1]);
  b.loft(
    S.map(([y, l, r]) => {
      const z = zc(y),
        e = Math.min(0.08, (r - l) / 4);
      return [
        [l, y, z - t / 2 + 0.02],
        [l + e, y, z - t / 2],
        [r - e, y, z - t / 2],
        [r, y, z - t / 2 + 0.08],
        [r, y, z + t / 2 - 0.08],
        [r - e, y, z + t / 2],
        [l + e, y, z + t / 2],
        [l, y, z + t / 2 - 0.08],
      ];
    }),
    { crease: 0.6 },
  );
}
const crown = (x, y, r, from = 0.2) =>
  range(6).map((i) => {
    const a = mix(from, 1.45, i / 5),
      w = r * Math.cos(a);
    return [y + r * Math.sin(a), x - w, x + w];
  });
//
const relief = (q, a, s) => {
  const x = q * Math.cos(a),
    y = q * Math.sin(a);
  return 0.08 * wob(x * 0.45, y * 0.45, s) + 0.03 * wob(x * 1.6 + 3, y * 1.6, s) + 0.018 * wob(x * 4.3, y * 4.1, s + 1);
};

//
//
function coilBody(X, r, h, moving, vi = 0) {
  const { b, lod, use, d0, d1, LV, ring, bm, rod, bolts, ib } = X;
  const N = moving ? 112 : 72,
    ri = 3.7;
  const K = (k, fn, o) => use(k, fn, moving ? { keep: true, ...o } : o);
  const rot = (a, fn) =>
    b.with(() => {
      b.turn([0, 1, 0], a);
      fn();
    });
  //
  K('liner', () =>
    b.lathe(
      [
        [ri + 0.9, -h],
        [ri + 0.9, h],
        [ri, h - 0.4],
        [ri, -h + 0.5],
        [ri + 0.9, -h],
      ],
      { n: N, crease: 0.5 },
    ),
  );
  K('dark', () => ring(ri + 0.8, r * 0.72, -h + 0.8, h - 1.0, 36, 0));
  //
  const wa = -Math.PI / 2 + [-0.55, -0.2, -0.9, -0.35][vi % 4],
    ww = moving ? 0.8 : 0.7;
  K('copper', () => {
    const n = moving ? LV(10, 5, 1) : LV(8, 4, 1),
      y0 = -h + 0.9,
      st = (2 * h - 2.1) / n,
      o = { n: moving ? 72 : 48, a0: wa - 0.05, a1: wa + ww + 0.05, crease: 0.9, caps: false };
    for (let i = 0; i < n; i++) {
      const a = y0 + i * st + st * 0.1,
        c = y0 + (i + 1) * st - st * 0.1;
      b.lathe(
        lod === 2
          ? [
              [r * 0.85, a],
              [r * 0.85, c],
            ]
          : [
              [r * 0.71, a],
              [r * 0.85, a + 0.06],
              [r * 0.86, (a + c) / 2],
              [r * 0.85, c - 0.06],
              [r * 0.71, c],
            ],
        o,
      );
    }
  });
  //
  const a0 = wa + ww,
    span = TAU - ww,
    cuts = [0, 0.27, 0.62, 1],
    rc = r - 0.55;
  for (let i = 0; i < 3; i++)
    K(i === 1 ? 'case2' : 'case', () =>
      b.lathe(
        [
          [r * 0.72, -h + 0.7],
          [rc, -h + 0.7],
          [rc + 0.12, -h + 0.9],
          [rc + 0.12, h - 1.2],
          [rc, h - 1.0],
          [r * 0.72, h - 1.0],
          [r * 0.72, -h + 0.7],
        ],
        { n: moving ? 96 : 64, a0: a0 + span * cuts[i] + 0.004, a1: a0 + span * cuts[i + 1] - 0.004, crease: 0.5 },
      ),
    );
  d0(() =>
    K('steel', () => {
      for (const [c, y] of [
        [0.45, 0.9],
        [0.8, -1.6],
      ])
        b.lathe(
          [
            [rc + 0.1, y],
            [rc + 0.2, y + 0.02],
            [rc + 0.2, y + 0.12],
            [rc + 0.1, y + 0.14],
          ],
          { n: 72, a0: a0 + 0.02, a1: a0 + span * c, crease: 0.5, caps: false },
        );
    }),
  );
  //
  K('steel', () =>
    b.lathe(
      [
        [rc, -0.9],
        [rc + 0.4, -0.85],
        [rc + 0.4, -0.2],
        [rc, -0.15],
      ],
      { n: moving ? 96 : 64, a0, a1: a0 + span, crease: 0.5 },
    ),
  );
  d1(() =>
    K('steel', () => {
      for (const a of [-0.75, -0.6, 0.62, 0.78, 2.7, 3.5, wa - 0.03, wa + ww + 0.03, wa + ww * 0.3, wa + ww * 0.7])
        rot(a, () => {
          const open = a > wa && a < wa + ww;
          bm(
            [open ? r * 0.89 : rc + 0.25, -h + 0.8, 0],
            [open ? r * 0.89 : rc + 0.25, h - 1.1, 0],
            open ? 0.9 : 0.3,
            open ? 0.8 : 0.5,
            [1, 0, 0],
          );
        });
    }),
  );
  //
  K('steel', () =>
    b.lathe(
      [
        [ri + 1, -h + 0.2],
        [6.5, -h + 0.2],
        [r - 0.8, -h],
        [r, -h + 0.2],
        [r, -h + 0.9],
        [ri + 1, -h + 0.9],
        [ri + 1, -h + 0.2],
      ],
      { n: N, crease: 0.5 },
    ),
  );
  //
  const RF = 8.3; //
  K('steel', () =>
    b.lathe(
      [
        [ri + 0.8, h - 1.3],
        [r + 0.1, h - 1.3],
        [r + 0.1, h - 0.45],
        [r - 0.2, h - 0.2],
        [r - 0.7, h - 0.2],
        [r - 0.8, h - 0.55],
        [RF + 0.7, h - 0.55],
        [RF + 0.5, h - 0.3],
        [RF + 0.1, h - 0.3],
        [RF, h - 0.8],
        [ri + 0.8, h - 0.8],
        [ri + 0.8, h - 1.3],
      ],
      { n: N, crease: 0.5 },
    ),
  );
  d1(() =>
    K('case2', () => {
      for (const [a0, a1] of [
        [0.2, 2.3],
        [2.6, 3.9],
        [4.3, 6.2],
      ])
        b.lathe(
          [
            [r - 0.9, h - 0.5],
            [RF + 0.8, h - 0.5],
          ],
          { n: 72, a0: a0 + vi, a1: a1 + vi, crease: 0.5, caps: false },
        );
    }),
  );
  //
  const face = (q) => {
    const t = (q - ri) / (RF + 0.05 - ri);
    return h - 0.75 + 0.7 * smooth(0, 0.2, t) * (1 - 0.75 * smooth(0.55, 1, t));
  };
  const R0 = ri + 0.15,
    R1 = RF + 0.05,
    edges = [0.5, 2.3, 3.3, 5.2, 0.5 + TAU].map((e) => e + vi * 0.9),
    nn = Math.round((moving ? 160 : 96) * b.q),
    rows = LV(moving ? 22 : 10, 6, 3);
  const H = (a, q) => face(q) + relief(q, a, vi + 3) * (lod ? 0.7 : 1);
  for (let s = 0; s < 4; s++) {
    const e0 = edges[s] + 0.008,
      e1 = edges[s + 1] - 0.008,
      m = Math.max(3, Math.round((nn * (e1 - e0)) / TAU));
    const G = grid(m, rows, (u, v) => {
      const q = mix(R1, R0, v),
        a = mix(e0, e1, u) + 0.02 * (q - 6);
      const dip = u < 0.01 || u > 0.99 ? -0.12 : 0;
      return [q * Math.cos(a), H(a, q) + dip, -q * Math.sin(a)];
    });
    K(
      'liner',
      () => {
        b.skin(G, { away: [0, -80, 0], crease: 1.5, noEdge: true });
      },
      {
        tint: [
          [0.9, 0.8, 0.73],
          [0.83, 0.75, 0.7],
          [0.95, 0.85, 0.78],
          [0.86, 0.78, 0.72],
        ][(s + vi) % 4],
        contact: 0.4,
      },
    );
  }
  const F = (u, v, g) => [v * Math.cos(u), H(u, v) + g, -v * Math.sin(u)];
  K('scorch', () =>
    b.skin(
      grid(
        nn,
        LV(8, 4, 2),
        (u, v) => {
          const a = u * TAU,
            c = Math.cos(a),
            s = Math.sin(a),
            e = 4.7 + 0.7 * wob(c * 1.4, s * 1.4, vi) + 0.4 * wob(c * 5, s * 5, 2);
          const q = mix(R0, e, v);
          return F(a, q, 0.14 * Math.sin(Math.PI * v) - 0.04);
        },
        true,
      ),
      { wrapI: true, away: [0, -80, 0], crease: 1.5, noEdge: true },
    ),
  );
  //
  for (const s of [1, -1]) {
    const c0 = s * 1.05;
    K('gear', () =>
      b.lathe(
        [
          [RF + 0.75, h - 0.6],
          [r - 0.1, h - 0.6],
          [r - 0.1, h - 0.1],
          [RF + 0.9, h - 0.3],
          [RF + 0.75, h - 0.6],
        ],
        { n: 96, a0: c0 - 0.28, a1: c0 + 0.28, crease: 0.5 },
      ),
    );
    d1(() =>
      K('gear', () => {
        for (const [da, l] of [
          [-0.2, 1.4],
          [-0.08, 2.3],
          [0.08, 2.3],
          [0.2, 1.4],
        ])
          rot(c0 + da, () =>
            b.extrude(
              [
                [r - 0.3, h - 0.3],
                [r - 0.3, h + 0.3],
                [r - 0.3 - l, h - 0.05],
                [r - 0.3 - l, h - 0.4],
              ],
              -0.1,
              0.1,
            ),
          );
      }),
    );
  }
  d1(() =>
    K('steel', () => {
      for (const c of [2.2, 3.3, 4.1])
        for (const da of c === 3.3 ? [-0.12, 0, 0.12] : [-0.07, 0.07])
          rot(c + da, () => {
            b.extrude(
              [
                [RF - 0.6, h - 0.45],
                [RF - 0.5, h + 0.02],
                [RF + 1.5, h + 0.02],
                [RF + 1.6, h - 0.6],
              ],
              -0.28,
              0.28,
            );
            d0(() => b.rod([RF + 1.1, h, 0], [RF + 1.1, h + 0.22, 0], 0.16, 0.16, { n: 6 }));
          });
    }),
  );
  //
  d0(() =>
    K('pipe', () => {
      for (const [c, sg] of [
        [2.8, 1],
        [-1.75, -1],
      ])
        for (const o of [0, 0.35]) {
          const pts = range(9).map((i) => {
            const a = c + sg * i * 0.07,
              q = RF + 1.1 + o + (i === 0 || i === 8 ? 0 : 0.2 * Math.sin((i / 8) * Math.PI));
            return [q * Math.cos(a), h - (i === 0 || i === 8 ? 0.6 : 0.3), -q * Math.sin(a)];
          });
          X.pipe(pts, 0.11, 6, 0.5);
        }
    }),
  );
  d0(() =>
    K('grip', () => {
      bolts(r - 0.45, h - 0.22, moving ? 80 : 40, 0.08);
    }),
  );
  d1(() =>
    K('steel', () => {
      for (const [a, w] of [
        [wa - 0.42, 0.16],
        [wa - 0.55, 0.16],
        [wa + ww + 0.3, 0.4],
        [1.9, 0.3],
      ])
        rot(a, () => bm([rc + 0.3, -h + 0.8, 0], [rc + 0.3, h - 1.2, 0], w * 2, 0.45, [1, 0, 0]));
    }),
  );
  K(
    'hull2',
    () =>
      rot(wa - 0.25 + 0.1 * (vi % 2), () => {
        bm([rc + 0.4, -0.1, 0], [rc + 0.4, 1.3, 0], 2.2, 0.8, [1, 0, 0]);
        bm([rc + 0.85, 0.2, -0.6], [rc + 0.85, 0.2, 0.6], 0.12, 0.3);
      }),
    { tint: [0.5, 0.5, 0.5] },
  );
  //
  d1(() =>
    K('pipe', () => {
      for (const y of [0.35, 0.85]) b.torus(rc + 0.45, 0.16, { y, n: 72, k: 6, a0: Math.max(a0, 0.9), a1: 2.9 });
    }),
  );
}

//
function pedestal(X, x, r, bed, moving) {
  const { b, use, d1, d0, bm, pin, lod, rod, cyl } = X;
  const K = (k, fn, o) => use(k, fn, moving ? { keep: true, ...o } : o);
  const ty = -6.2,
    tz = Math.sqrt(r * r - ty * ty) + 0.9,
    zc = (s) => (y) => Z0 + s * mix(6.2, tz, clamp((y - bed - 1.5) / (ty - bed - 1.5)));
  K('steel', () =>
    X.ax(x, () =>
      b.lathe(
        [
          [r - 0.6, -1.1],
          [r + 0.9, -1.1],
          [r + 0.9, 1.1],
          [r - 0.6, 1.1],
          [r - 0.6, -1.1],
        ],
        { n: 80, a0: -1.05, a1: 1.05, crease: 0.5 },
      ),
    ),
  );
  for (const s of [-1, 1]) {
    const Z = zc(s);
    K('gear', () => {
      cheek(
        X,
        [
          [bed + 0.5, x - 2.7, x + 2.7],
          [bed + 2.4, x - 2.7, x + 2.7],
          [bed + 3.4, x - 2.3, x + 2.1],
          ...crown(x, ty, 1.5, -0.1),
        ],
        Z,
        0.8,
      );
      bm([x - 2.8, bed + 0.9, Z0 + s * 6.2], [x + 2.8, bed + 0.9, Z0 + s * 6.2], 1.6, 1.1);
      d1(() => {
        const o = 0.5;
        for (const [dx, f] of [
          [-1.3, -0.5],
          [1.4, 0.6],
        ])
          bm(
            [x + dx, bed + 1.6, Z0 + s * 6.2 + s * o],
            [x + f, ty - 1.4, Z(ty - 1.4) + s * (o - 0.05)],
            0.14,
            0.35,
            [0, 0, 1],
          );
        bm([x - 1.9, bed + 3.1, Z(bed + 3.1) + s * o], [x + 1.8, bed + 3.1, Z(bed + 3.1) + s * o], 0.35, 0.14);
      });
    });
    b.on([x, ty, Z0 + s * (tz - 1.6)], [0, 0, s], () => {
      K('steel', () =>
        b.lathe(
          [
            [0, 0],
            [1.9, 0],
            [1.9, 0.6],
            [1.2, 1.0],
            [1.1, 1.3],
            [0, 1.3],
          ],
          { n: 28, crease: 0.5 },
        ),
      );
      K('bright', () =>
        b.lathe(
          [
            [0, 1.9],
            [1.15, 1.9],
            [1.15, 2.25],
            [0.8, 2.3],
            [0.8, 2.6],
            [0, 2.65],
          ],
          { n: 28, crease: 0.5 },
        ),
      );
      d0(() => K('grip', () => X.bolts(0.98, 2.27, 12, 0.08)));
    });
  }
  K('gear', () => {
    for (const dx of [-1.6, 1.6]) bm([x + dx, bed + 1.1, Z0 - 6.2], [x + dx, bed + 1.1, Z0 + 6.2], 0.8, 0.9);
  });
  if (moving)
    d1(() =>
      K('bright', () => {
        for (const s of [-1, 1])
          for (const dx of [-2.1, -1.3, 1.3, 2.1])
            rod([x + dx, bed + 0.35, Z0 + s * 6.2 - 0.9], [x + dx, bed + 0.35, Z0 + s * 6.2 + 0.9], 0.42, 14);
      }),
    );
  //
  K('copper', () => {
    for (const dx of [-0.5, 0.5]) {
      bm([x + dx, -r * 0.3, Z0 - r - 2.4], [x + dx, bed + 2.5, Z0 - 9], 0.22, 0.7, [0, 0, 1]);
      bm([x + dx, -r * 0.3, Z0 - r + 0.5], [x + dx, -r * 0.3, Z0 - r - 2.6], 0.22, 0.7);
    }
  });
  d1(() =>
    K('anod', () => {
      const c = [x, bed + 2.4, Z0 - 9];
      bm([x - 1.1, c[1], c[2]], [x + 1.1, c[1], c[2]], 1.1, 0.4);
      for (const dx of [-0.5, 0.5]) {
        const n = lod ? 1 : 3;
        for (let i = 0; i < n; i++) {
          const t = 0.3 + i * 0.25 + (lod ? 0.25 : 0);
          pin(
            [x + dx, mix(-r * 0.3, bed + 2.5, t), mix(Z0 - r - 2.4, Z0 - 9, t)],
            [0, 1, 0],
            0.42,
            lod ? 0.8 : 0.5,
            10,
          );
        }
      }
    }),
  );
  d1(() => K('steel', () => bm([x, bed + 1.3, Z0 - 6.2], [x, bed + 2.1, Z0 - 9], 0.5, 0.5)));
}

const BED = -16.5,
  COILX = -3.3,
  CR = 11;

function launcher(X) {
  const { b, P, lod, use, d0, d1, LV, bm, ib, pg, ring, cyl, pipe, rod, pin, ax, bolts, fins, sp } = X;
  const nFix = clamp(Math.round(P.coils), 2, 4),
    pitch = nFix > 3 ? 5.8 : 7.2,
    xEnd = -17.5 - (nFix - 1) * pitch,
    xr = xEnd - 4;
  //
  const b0 = xr - 12,
    b1 = -0.4;
  openBed(X, b0, b1, BED, 6.2, [-6, -24, -44]);
  d1(() =>
    use('steel', () => {
      for (let x = b0 + 1, i = 0; x < b1 - 9; x += 8, i++)
        if (i % 3 !== 1)
          bm([x, BED - 1.3, Z0 + (i % 2 ? 6 : -6)], [x + 7, BED - 1.3, Z0 + (i % 2 ? -6 : 6)], 0.25, 0.25);
    }),
  );
  use('bright', () => {
    for (const s of [-1, 1]) bm([b0, BED - 0.1, Z0 + s * 6.2], [b1, BED - 0.1, Z0 + s * 6.2], 0.35, 0.25);
  });
  for (const x of [-6, -24, -44]) outrigger(X, x, BED - 3.3, Z0 + 8);
  b.colBox([(b0 + b1) / 2, BED - 2.5, Z0], [b1 - b0, 5, 15]);
  //
  const RZ = Z0 + 8.3,
    RY = BED + 0.15;
  use('grip', () => rack(X, -15, -0.6, RY, RZ, 0.5));
  use('steel', () => {
    bm([-15, BED - 0.55, RZ], [-0.6, BED - 0.55, RZ], 0.8, 0.85);
    for (const x of [-14.5, -11, -6.5, -5.5, -1.2]) bm([x, BED - 0.7, Z0 + 6], [x, BED - 0.7, RZ], 0.4, 0.6);
  });
  //
  b.joint('coil', [COILX, 0, Z0], [1, 0, 0], { type: 'slider', limits: [-COIL, 0] }, () => {
    ax(COILX, () => {
      coilBody(X, CR, 2.9, true);
      //
      use(
        'crust',
        () =>
          b.lathe(
            [
              [3.9, 2.3],
              [5.1, 2.5],
              [5.0, 2.95],
              [4.7, 3.25],
              [4.1, 3.25],
              [3.8, 3.0],
              [3.7, 2.6],
            ],
            {
              n: 112,
              crease: 0.7,
              warp:
                lod < 2
                  ? (r, y, a) => {
                      const w =
                        wob(Math.cos(a) * 2.5, Math.sin(a) * 2.5, 5) +
                        0.5 * wob(Math.cos(a) * 9, Math.sin(a) * 9, y * 3);
                      const rr = r + 0.15 * w;
                      return [rr * Math.cos(a), Math.min(3.3, y + 0.1 * w), -rr * Math.sin(a)];
                    }
                  : undefined,
            },
          ),
        { keep: true },
      );
    });
    pedestal(X, COILX - 0.4, CR, BED + 0.3, true);
    //
    const gx = COILX - 1.2;
    use(
      'bright',
      () => {
        for (const dx of [-1.5, 1.5]) b.at([gx + dx, RY + 1.15, RZ], () => gear(b, 0.3, 0.95, 0.2, 16, -0.24, 0.24));
      },
      { keep: true, name: 'coil-drive' },
    );
    use(
      'gear',
      () => {
        b.extrude(
          [
            [gx - 2.3, RY + 1.2],
            [gx + 2.3, RY + 1.2],
            [gx + 2.3, RY + 1.9],
            [gx + 1.2, RY + 3.1],
            [gx - 1.0, RY + 3.1],
            [gx - 2.3, RY + 1.9],
          ],
          RZ + 0.32,
          RZ + 0.75,
          { b: 0.06 },
        );
        bm([gx - 2, RY + 1.6, RZ - 0.5], [gx + 2, RY + 1.6, RZ - 0.5], 0.4, 1.2);
        bm([gx, RY + 2, Z0 + 6.5], [gx, RY + 2, RZ - 0.4], 2.4, 1.2);
        b.on([gx, RY + 2.7, RZ + 0.3], [1, 0, 0], () => {
          cyl(0.75, -1.6, 1.0, 20);
        });
      },
      { keep: true },
    );
    use(
      'anod',
      () =>
        b.on([gx, RY + 3.6, RZ - 0.2], [1, 0, 0], () => {
          cyl(0.6, -2.2, 1.2, 20);
          X.fins(0.55, 0.72, -1.8, 0.6, 7, 20);
        }),
      { keep: true },
    );
    d1(() =>
      use(
        'bright',
        () => {
          for (const [dx, y, r] of [
            [-1.5, 1.15, 0.4],
            [1.5, 1.15, 0.4],
          ])
            rod([gx + dx, RY + y, RZ - 0.5], [gx + dx, RY + y, RZ + 0.95], r, 14);
        },
        { keep: true },
      ),
    );
    use('alloy', () => b.on([COILX - 3.4, BED + 2.3, Z0 - 7.7], [1, 0, 0], () => vesselY(b, 0.6, 0, 5, 20, 0.4)), {
      keep: true,
    });
    use(
      'bright',
      () => {
        for (const s of [-1, 1])
          rod([COILX - 1.4, BED + 1.4, Z0 + s * 2], [COILX - 1.4 - 12, BED + 1.4, Z0 + s * 2], 0.3, 16);
      },
      { keep: true },
    );
    use('steel', () => ib([COILX - 1.4, BED + 1.6, Z0 - 6.5], [COILX - 1.4, BED + 1.6, Z0 + 6.5], 0.7, 1.1), {
      keep: true,
    });
    b.colBox([COILX, 0, Z0], [6.4, 23, 23]);
    b.body('coil', { mass: 90000, material: 'steel' });
  });
  use('alloy', () => {
    for (const s of [-1, 1])
      b.on([-30, BED + 1.4, Z0 + s * 2], [1, 0, 0], () => {
        ring(0.35, 0.65, 0, 19, 20);
        ring(0.5, 0.85, 18.4, 19, 20);
      });
  });
  use('steel', () => {
    for (const x of [-28, -20, -12]) {
      bm([x, BED - 1.2, Z0 - 6], [x, BED - 1.2, Z0 + 6], 0.5, 0.6);
      for (const s of [-1, 1]) bm([x, BED - 1.2, Z0 + s * 2], [x, BED + 0.9, Z0 + s * 2], 0.5, 0.5, [1, 0, 0]);
    }
  });
  for (let i = 0; i < nFix; i++) {
    const x = -17.5 - i * pitch,
      r = CR - 0.4 + i * 0.35,
      h = Math.min(2.7, pitch * 0.4);
    ax(x, () => {
      coilBody(X, r, h, false, i + 1);
      if (i) {
        use('liner', () => ring(3.8, 4.4, 1.5, pitch - 1.5, 40, 0.05), { name: 'bore', emit: [0.9, 0.3, 0.06] });
        use('steel', () => b.radial(5, () => bm([5.2, 2.4, 0], [5.2, pitch - 2.4, 0], 0.4, 0.5), 0.2));
      }
    });
    pedestal(X, x, r, BED - 0.4, false);
  }
  use('liner', () => ax(-17.5, () => cyl(4.4, -2.5, -1.8, 32)), { name: 'bore', emit: [0.9, 0.3, 0.06] });
  b.colBox([(xr - 14) / 2, 0, Z0], [-14 - xr, 24, 24]);
  //
  ax(0, () =>
    use('steel', () =>
      b.radial(
        4,
        () => {
          sp([13.4, -14.8, 0], [13.4, xr - 8, 0], 1.5, 1.3, 2.4, 2.0, [1, 0, 0], 3.6);
          d1(() => {
            for (const s of [-1, 1]) rod([13.5, -14.7, s * 1.5], [13.5, xr - 7, s * 1.5], 0.25, 10);
          });
          for (let i = 0; i <= nFix; i++) {
            const x = i < nFix ? -17.5 - i * pitch : xr - 6;
            b.extrude(
              [
                [10.8, x - 1.3],
                [13.4, x - 0.8],
                [13.6, x + 0.8],
                [10.8, x + 1.3],
              ],
              -0.4,
              0.4,
            );
            d1(() => bm([13.4, x, -1.9], [13.4, x, 1.9], 0.5, 0.9, [1, 0, 0]));
          }
        },
        Math.PI / 4,
      ),
    ),
  );
  for (const [y, dz, r] of [
    [5, 13.3, 0.35],
    [4.1, 13.5, 0.25],
    [2.2, 13.8, 0.5],
    [-0.3, 14, 0.3],
  ]) {
    use('pipe', () =>
      pipe(
        [
          [-15.5, y, Z0 - dz],
          [xr - 4, y, Z0 - dz],
          [xr - 8, y * 0.5, Z0 - 10],
        ],
        r,
        14,
        3,
      ),
    );
    d1(() =>
      use('anod', () => {
        for (const t of [0.08, 0.41, 0.47, 0.85]) pin([mix(-16, xr - 3, t), y, Z0 - dz], [1, 0, 0], r * 1.4, 0.25, 16);
      }),
    );
  }
  use('copper', () => {
    for (let k = 0; k < 3; k++)
      bm([-2, BED + 1.2, Z0 - 10.4 - k * 0.8], [xr - 6, BED + 1.2, Z0 - 10.4 - k * 0.8], 0.22, 0.8);
  });
  use('steel', () => {
    for (let x = -4; x > xr - 5; x -= 7) {
      ib([x, BED - 2, Z0 - 7], [x, BED - 2, Z0 - 13], 0.45, 0.7);
      ib([x, BED - 0.5, Z0 - 7], [x, BED - 0.5, Z0 - 12.5], 0.45, 0.5);
      if (x < -15) ib([x, BED - 2, Z0 - 13.2], [x, 6, Z0 - 14.4], 0.45, 0.6, [0, 0, 1]);
    }
  });
  d1(() =>
    use('anod', () => {
      for (let x = -4; x > xr - 5; x -= 7)
        for (let k = 0; k < 3; k++)
          rod([x, BED - 0.3, Z0 - 10.4 - k * 0.8], [x, BED + 0.8, Z0 - 10.4 - k * 0.8], 0.22, 8);
    }),
  );
  //
  ax(xr - 14, () => {
    use('alloy', () =>
      b.lathe(
        [
          [0, 0],
          [7, 0.5],
          [10.5, 3],
          [11.5, 6],
          [11.5, 12],
          [10, 15],
          [5, 16],
          [0, 16],
        ],
        { n: 80, round: 0.4, rn: 2 },
      ),
    );
    use('steel', () => {
      ring(11, 12.3, 6, 6.9, 80);
      ring(11, 12.3, 11.1, 12, 80);
    });
    use('hull3', () => fins(11.4, 12.2, 7.6, 9.4, 5, 72));
    d1(() =>
      use('steel', () =>
        b.radial(
          4,
          () => {
            for (const z of [-1, 1])
              b.extrude(
                [
                  [10, 12],
                  [12.4, 11.8],
                  [10.5, 15.4],
                  [6, 16.2],
                ],
                z - 0.15,
                z + 0.15,
              );
          },
          Math.PI / 4,
        ),
      ),
    );
  });
  X.breech = xr - 8;
  use('steel', () => {
    for (const s of [-1, 1])
      sp([xr - 5, BED - 0.4, Z0 + s * 6.2], [xr - 5, -8, Z0 + s * 7.5], 5, 1.8, 3.4, 1.6, [0, 0, 1], 3);
  });
  b.colBox([xr - 7, 0, Z0], [14, 24, 24]);
}

//
function mould(X) {
  const { b, lod, use, d0, d1, LV, bm, ib, pg, ring, cyl, pipe, rod, pin, ax, bolts, fins, sp } = X;
  const b0 = 28.6,
    b1 = 73,
    BEDM = -16.5,
    XF = 58,
    TRAVEL = 2.5;
  openBed(X, b0, b1, BEDM, 6.6, [34, 50, 64], 1);
  use('bright', () => {
    for (const s of [-1, 1]) bm([b0, BEDM - 0.1, Z0 + s * 6.6], [XF, BEDM - 0.1, Z0 + s * 6.6], 0.35, 0.25);
  });
  for (const x of [34, 50, 64]) outrigger(X, x, BEDM - 3.3, Z0 + 8.5);
  b.colBox([(b0 + b1) / 2, BEDM - 2.5, Z0], [b1 - b0, 5, 16]);
  const K = (k, fn, o) => use(k, fn, { keep: true, ...o });
  const RM = 12.2,
    cav = (r) => 4.0 * (1 - (r / 9.6) ** 2.4) + 0.5; //
  const rot = (a, fn) =>
    b.with(() => {
      b.turn([0, 1, 0], a);
      fn();
    });
  const posts = range(4).map((i) => {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    return [Math.cos(a) * 8.6, Z0 + Math.sin(a) * 8.6];
  });
  const S0 = 42.5,
    S1 = XF; //
  const N = 112;
  b.joint('mould', [XB, 0, Z0], [1, 0, 0], { type: 'slider', limits: [0, TRAVEL] }, () => {
    ax(XB, () => {
      //
      K('ladle', () =>
        b.lathe(
          [
            [0, cav(0) + 0.45],
            ...[2, 4, 6, 7, 8, 8.8].map((r) => [r, cav(r) + 0.4]),
            [9.4, cav(9.4) + 0.7],
            [10.8, 1.3],
            [11.6, 1.3],
            [12.1, 1.5],
            [12.1, 2.8],
            [11.0, 3.8],
            [10.6, 5.5],
            [9.4, 8.5],
            [6.5, 10.5],
            [0, 10.8],
          ],
          { n: N, crease: 0.6 },
        ),
      );
      //
      const depth = (q, a) => {
        const base = q < 9.6 ? cav(q) - 0.05 : mix(cav(9.6) - 0.05, 0.3, smooth(9.6, 10.5, q));
        const g = smooth(0.2, 1.0, 10.9 - q);
        return base + g * smooth(6.5, 8.5, q) * relief(q, a, 7) * (lod ? 0.8 : 1.3);
      };
      const F = (u, v, g) => [v * Math.cos(u), depth(v, u) - g, -v * Math.sin(u)];
      const nn = Math.round(160 * b.q);
      const sheet = (r0, r1, rows, lift, n = nn) => {
        const G = grid(
          n,
          rows,
          (u, v) => {
            const a = u * TAU,
              q = mix(typeof r0 === 'function' ? r0(a) : r0, typeof r1 === 'function' ? r1(a) : r1, v);
            return F(a, q, lift ? lift * Math.sin(Math.PI * v) - 0.06 : 0);
          },
          true,
        );
        b.skin(G, { wrapI: true, away: [0, 80, 0], crease: 1.5, noEdge: true });
      };
      K('liner', () => sheet(6, 10.8, LV(24, 10, 6), 0), { contact: 0.4 });
      K('liner', () =>
        b.lathe(
          [
            [0, cav(0) + 0.3],
            [3, cav(3) + 0.3],
            [5, cav(5) + 0.4],
          ],
          { n: 48 },
        ),
      );
      const edge = (a, k, s) =>
        k + s * wob(Math.cos(a) * 1.6, Math.sin(a) * 1.6, k) + 0.3 * s * wob(Math.cos(a) * 6.5, Math.sin(a) * 6.5, 3);
      K('scorch', () => sheet(6.5, (a) => edge(a, 8.0, 0.9) + 0.2, LV(12, 4, 2), 0.16));
      //
      d0(() =>
        K(
          'scorch',
          () => {
            const Q = C.rng(5);
            let a = 0;
            while (a < 2.6) {
              a += 0.05 + 0.25 * Q();
              const u = 0.6 + a,
                q0 = 8 + Q() * 0.5,
                q1 = q0 + 0.6 + 1.5 * Q(),
                w = 0.012 + 0.02 * Q();
              const G = grid(4, 10, (p, t) => {
                const q = mix(q0, Math.min(q1, 10.4), t),
                  k = Math.sin(Math.PI * t);
                return F(
                  u + (p - 0.5) * 2 * w * (0.3 + k) + 0.05 * Math.sin(t * 3 + a),
                  q,
                  0.045 * Math.sin(Math.PI * p) * k - 0.02,
                );
              });
              b.skin(G, { away: [0, 80, 0], crease: 1.5, noEdge: true });
            }
          },
          { tint: [0.9, 0.8, 0.73] },
        ),
      );
      //
      K('crust', () =>
        b.lathe(
          [
            [10.5, 1.2],
            [10.55, 0.75],
            [10.7, 0.4],
            [11.0, 0.18],
            [11.4, 0.15],
            [11.7, 0.3],
            [11.8, 0.9],
          ],
          {
            n: 160,
            crease: 1.3,
            warp:
              lod < 2
                ? (r, y, a) => {
                    const c = Math.cos(a),
                      s = Math.sin(a),
                      w = wob(c * 2.5, s * 2.5, 4),
                      f = wob(r * c * 1.8, r * s * 1.8, 1),
                      g = wob(r * c * 4, r * s * 4, 6);
                    const rr = r + 0.15 * w + 0.06 * f;
                    return [
                      rr * c,
                      mix(y, Math.max(0.02, y + 0.12 * w + 0.07 * f + 0.03 * g + 0.1), smooth(1.0, 0.5, y)),
                      -rr * s,
                    ];
                  }
                : undefined,
          },
        ),
      );
      K('steel', () =>
        b.lathe(
          [
            [11.6, 1.4],
            [11.65, 0.75],
            [11.8, 0.6],
            [12.4, 0.6],
            [12.55, 0.8],
            [12.55, 2.4],
            [12.0, 2.8],
          ],
          { n: N, crease: 0.5 },
        ),
      );
      d0(() => K('grip', () => bolts(12.12, 0.6, 84, 0.09, -1)));
      //
      d1(() =>
        K('gear', () => {
          for (const [c, n] of [
            [-1.25, 3],
            [1.25, 3],
            [3.4, 2],
            [2.3, 1],
          ])
            for (let i = 0; i < n; i++)
              rot(c + (i - (n - 1) / 2) * 0.13, () =>
                b.extrude(
                  [
                    [11.2, 0.6],
                    [11.25, 0.1],
                    [12.7, 0.3],
                    [12.8, 2.6],
                    [12.4, 2.8],
                    [12.3, 0.8],
                  ],
                  -0.3,
                  0.3,
                ),
              );
        }),
      );
      //
      K('steel', () => {
        for (const c of [-1.25, 1.25])
          b.lathe(
            [
              [10.3, 2.9],
              [12.1, 2.7],
              [12.0, 4.1],
              [10.3, 4.1],
              [10.3, 2.9],
            ],
            { n: 96, a0: c - 0.4, a1: c + 0.4, crease: 0.5 },
          );
      });
      //
      d1(() =>
        K(
          'ladle',
          () => {
            for (const c of [-0.5, -2.1, -2.75, 2.6, 0.6])
              rot(c, () => bm([12.58, 0.85, 0], [12.58, 2.35, 0], 1.0, 0.14, [1, 0, 0]));
          },
          { tint: [0.6, 0.56, 0.54] },
        ),
      );
      d0(() =>
        K('svc', () => {
          for (const c of [-2.3, -2.42, -1.95]) rot(c, () => bm([11.42, 4.8, 0], [11.42, 6.2, 0], 0.9, 0.3, [1, 0, 0]));
        }),
      );
      //
      K('gear', () =>
        b.lathe(
          lod < 2
            ? [
                [10.2, 4.0],
                [11.7, 4.0],
                [11.8, 4.3],
                [11.3, 4.35],
                [11.3, 6.65],
                [11.8, 6.7],
                [11.7, 7.0],
                [9.6, 7.0],
              ]
            : [
                [10.2, 4.0],
                [11.6, 4.0],
                [11.6, 7.0],
                [9.6, 7.0],
              ],
          { n: N, crease: 0.5 },
        ),
      );
      //
      d1(() =>
        K('gear', () => {
          for (const c of [-1.25, 1.25, 0])
            for (const da of [-0.42, -0.28, 0.28, 0.42])
              rot(c + da, () => {
                bm([11.5, 4.3, 0], [11.5, 6.7, 0], 0.14, 0.5, [1, 0, 0]);
              });
        }),
      );
      //
      for (let i = 0; i < 4; i++)
        K('steel', () =>
          rot(Math.PI / 4 + (i * Math.PI) / 2, () => {
            for (const z of lod < 2 ? [-0.8, 0.8] : [0])
              b.extrude(
                [
                  [10.0, 7],
                  [11.2, 7],
                  [9.0, 12.8],
                  [7.6, 12.8],
                  [8.6, 8.6],
                ],
                z - 0.14,
                z + 0.14,
              );
            bm([11.2, 7.2, 0], [9.0, 12.7, 0], 0.3, 2.3, [0, 0, 1]);
            d1(() => {
              for (const t of [0.3, 0.55])
                bm(
                  [mix(11.1, 9, t), mix(7.2, 12.7, t), 0],
                  [mix(9.4, 8, t), mix(7.6, 12.7, t), 0],
                  0.14,
                  2.1,
                  [0, 0, 1],
                );
            });
            if (lod < 2)
              for (const da of [-0.5, 0.5])
                rot(da, () =>
                  b.extrude(
                    [
                      [10.2, 6.9],
                      [11.0, 6.9],
                      [8.6, 9.2],
                      [8.4, 8.8],
                    ],
                    -0.1,
                    0.1,
                  ),
                );
          }),
        );
      d1(() =>
        K('steel', () =>
          b.lathe(
            [
              [9.6, 8.1],
              [9.95, 8.2],
              [9.8, 8.6],
              [9.2, 8.7],
            ],
            { n: 80, crease: 0.5 },
          ),
        ),
      );
      //
      d1(() =>
        K(
          'ladle',
          () => {
            for (const [a0, a1] of [
              [0.3, 2.4],
              [3.2, 5.6],
            ])
              b.lathe(
                [
                  [10.9, 2.9],
                  [10.95, 3.6],
                  [10.7, 3.9],
                ],
                { n: 80, a0, a1, crease: 0.6 },
              );
          },
          { tint: [0.62, 0.56, 0.52] },
        ),
      );
      d1(() =>
        K('pipe', () => {
          for (const [q, y] of [
            [12.0, 3.3],
            [11.6, 3.75],
          ])
            b.torus(q, 0.18, { y, n: 80, k: 6, a0: -2.9, a1: 2.9 });
        }),
      );
      //
      K('alloy', () => {
        cyl(4, 9.5, 15.5, 48, 0.3);
        ring(3.8, 4.7, 11.5, 12.2, 48);
      });
      K('steel', () =>
        b.lathe(
          [
            [5, 12.6],
            [10.0, 12.6],
            [10.2, 13],
            [10.0, 13.4],
            [5, 13.4],
            [5, 12.6],
          ],
          { n: 80, crease: 0.5 },
        ),
      );
      K('steel', () => b.radial(4, () => ib([3.8, 13.8, 0], [7, 13.8, 0], 1.6, 1.1, [0, 1, 0]), Math.PI / 4));
    });
    for (const [y, z] of posts)
      b.on([S0, y, z], [1, 0, 0], () => {
        K('steel', () =>
          b.lathe(
            [
              [0, -1.6],
              [2.2, -1.6],
              [3.0, -0.4],
              [3.0, 0.8],
              [2.85, 1.1],
              [2.6, 1.1],
              [2.6, 0.7],
              [0, 0.7],
            ],
            { n: 40, crease: 0.5 },
          ),
        );
        K('bright', () => {
          rod([0, 0.6, 0], [0, 12, 0], 1.15, 32);
        });
      });
    K('bright', () => rod([XB + 15, 0, Z0], [XB + 15 + 14, 0, Z0], 2.4, 40));
    //
    const TX = XB + 5.5,
      TY = -3.3,
      TZ = 11.9;
    for (const s of [-1, 1]) {
      const Z = (y) => Z0 + s * mix(6.7, TZ + 0.2, smooth(0, 1, (y - (BEDM + 2.5)) / (TY - 2 - BEDM - 2.5)));
      K('gear', () => {
        cheek(
          X,
          [
            [BEDM + 0.6, 30.4, 43.6],
            [BEDM + 2.4, 30.4, 43.6],
            [BEDM + 3.4, 30.5, 40.5],
            [TY - 3.4, TX - 2.2, TX + 2.8],
            ...crown(TX, TY, 1.95, 0),
          ],
          Z,
          1.0,
        );
        bm([30.2, BEDM + 1.25, Z0 + s * 6.6], [43.8, BEDM + 1.25, Z0 + s * 6.6], 1.7, 1.4);
      });
      d1(() =>
        K(
          'gear',
          () => {
            const rib = (p, q) => {
              const n = 4;
              for (let i = 0; i < n; i++) {
                const A = mix(p, q, i / n),
                  B = mix(p, q, (i + 1) / n);
                bm([A[0], A[1], Z(A[1]) + s * 0.55], [B[0], B[1], Z(B[1]) + s * 0.55], 0.16, 0.4, [0, 0, 1]);
              }
            };
            rib([31.4, BEDM + 2.6], [TX - 1.3, TY - 1.6]);
            rib([TX + 1.6, TY - 1.5], [38.5, BEDM + 2.6]);
            rib([TX, TY - 2], [34.2, BEDM + 2.2]);
            bm([31, -10, Z(-10) + s * 0.55], [36.8, -10, Z(-10) + s * 0.55], 0.4, 0.16);
          },
          { tint: [0.62, 0.5, 0.42] },
        ),
      );
      //
      b.on([TX, TY, Z0 + s * (TZ - 2.6)], [0, 0, s], () => {
        K('steel', () =>
          b.lathe(
            [
              [0, 0],
              [2.7, 0],
              [2.7, 1.2],
              [1.9, 1.9],
              [1.4, 2.4],
              [0, 2.4],
            ],
            { n: 32, crease: 0.5 },
          ),
        );
        K('bright', () =>
          b.lathe(
            [
              [0, 3.2],
              [1.5, 3.2],
              [1.5, 3.5],
              [1.0, 3.6],
              [1.0, 3.95],
              [0, 4.0],
            ],
            { n: 32, crease: 0.5 },
          ),
        );
        d0(() => K('grip', () => X.bolts(1.25, 3.55, 14, 0.09)));
      });
      d1(() =>
        K('bright', () => {
          for (const x0 of [31.4, 40.6])
            for (let i = 0; i < 3; i++)
              rod(
                [x0 + i * 1.05, BEDM + 0.5, Z0 + s * 6.6 - 1],
                [x0 + i * 1.05, BEDM + 0.5, Z0 + s * 6.6 + 1],
                0.5,
                14,
              );
        }),
      );
    }
    //
    b.at([TX, TY, Z0 + TZ + 0.75], () => {
      K('bright', () => gear(b, 3.5, 4.1, 0.28, lod === 2 ? 10 : 30, -0.2, 0.2, -2.5, 0.15));
      K('steel', () => {
        for (const a of [-2.45, -1.2, 0.1])
          bm(
            [1.2 * Math.cos(a), 1.2 * Math.sin(a), -0.05],
            [3.7 * Math.cos(a), 3.7 * Math.sin(a), -0.05],
            0.7,
            0.3,
            [0, 0, 1],
          );
      });
      const px = 5.2 * Math.cos(-0.95),
        py = 5.2 * Math.sin(-0.95);
      K('grip', () => b.at([px, py, 0], () => gear(b, 0.2, 0.85, 0.22, 14, -0.22, 0.22)), { name: 'mould-drive' });
      K('gear', () => {
        b.extrude(
          [
            [px + 0.6, py - 1.4],
            [px + 4.6, py - 2.2],
            [px + 5, py - 1.4],
            [px + 5, py + 0.6],
            [px + 3.8, py + 1.4],
            [px + 1.0, py + 1.0],
          ],
          -0.9,
          0.5,
          { b: 0.08 },
        );
        bm([px, py - 0.6, -0.6], [px + 1, py, -0.6], 1.0, 0.5, [0, 0, 1]);
      });
      K('anod', () =>
        b.on([px + 5, py - 0.8, -0.2], [1, 0, 0], () => {
          cyl(0.75, 0, 3, 20);
          X.fins(0.7, 0.9, 0.4, 2.6, 6, 20);
        }),
      );
      //
      K('steel', () => {
        bm([px + 3.5, py - 2, -0.3], [43 - TX, BEDM + 2 - TY, 6.8 - TZ - 0.75], 0.9, 1.1, [0, 0, 1]);
        bm([px + 1.5, py - 1, -0.6], [3.5, -7, -2.0], 0.7, 0.7, [0, 0, 1]);
      });
    });
    K('gear', () => {
      for (const x of [32, 41.7]) bm([x, BEDM + 1.4, Z0 - 6.6], [x, BEDM + 1.4, Z0 + 6.6], 1.2, 1.0);
      for (const s of [-1, 1])
        sp([41.7, BEDM + 2, Z0 + s * 6.4], [41.7, -8, Z0 + s * 6.2], 2.2, 1.2, 1.6, 1.0, [0, 0, 1], 2);
    });
    b.colBox([XB + 7.5, 0, Z0], [15, 24, 24]);
    b.body('mould', { mass: 400000, material: 'steel' });
    b.socket('melt-b', 'melt', [XB, 0, Z0], [-1, 0, 0], [0, 1, 0], RC);
    //
    b.use(
      'furnace-alloy',
      { role: 'melt', emit: [2.6, 0.95, 0.22], name: 'melt-pool', keep: true, age: 0, areal: 200 },
      () =>
        ax(XB, () => {
          const n = LV(12, 6, 3),
            top = (t) => 2.3 + 0.6 * t ** 2;
          const pr = [
            ...range(n + 1).map((i) => [(7.3 * i) / n, top(i / n)]),
            [7.9, 3.15],
            [8.0, cav(8) + 0.8],
            [0, cav(0) + 0.7],
          ];
          b.lathe(pr, {
            n: 72,
            crease: 1.2,
            warp:
              lod < 2
                ? (r, y, a) => {
                    const k = 1 + 0.04 * Math.sin(3 * a + 1) + 0.02 * Math.sin(7 * a);
                    return [
                      r * k * Math.cos(a),
                      y + 0.1 * Math.sin(r * 1.7 + a) * Math.max(0, 1 - r / 7),
                      -r * k * Math.sin(a),
                    ];
                  }
                : undefined,
          });
        }),
    );
    b.zone('heat', [XB + 2, 0, Z0], 30, 1);
    b.zone('slag', [XB + 3, -4, Z0], 16, 1);
  });
  //
  const L = S1 - S0;
  use(
    'bright',
    () => {
      for (const [y, z] of posts) {
        const a = S0 + 1.2,
          c = S0 + 9.2,
          turns = 8;
        if (lod === 2) {
          b.rod([a, y, z], [c, y, z], 1.9, 1.9, { n: 24 });
          continue;
        }
        const n = turns * LV(18, 9, 0);
        b.sweep(
          range(n + 1).map((i) => {
            const t = i / n,
              q = t * turns * TAU;
            return [mix(a, c, t), y + 1.95 * Math.cos(q), z + 1.95 * Math.sin(q)];
          }),
          circle(0.3, LV(7, 6, 4)),
          { crease: 1.4 },
        );
      }
    },
    { keep: true, name: 'spring', tint: [0.8, 0.78, 0.76] },
  );
  for (const [y, z] of posts)
    b.on(
      [S0, y, z],
      [1, 0, 0],
      () => {
        use(
          'alloy',
          () =>
            b.lathe(
              [
                [0, 8.4],
                [1.3, 8.4],
                [2.6, 8.5],
                [2.6, 9.4],
                [2.3, 9.6],
                [2.3, L + 0.5],
                [0, L + 0.5],
              ],
              { n: 40, crease: 0.5 },
            ),
          { name: 'damper' },
        );
        use('steel', () => {
          ring(2.2, 2.9, 9.4, 10.0, 36, 0.08);
          ring(2.2, 2.9, 14.6, L, 36, 0.08);
          d1(() => b.radial(6, () => rod([2.65, 9.8, 0], [2.65, 14.8, 0], 0.12, 6), 0.3));
        });
        d1(() =>
          use('pipe', () =>
            X.pipe(
              [
                [2.2, 11, 0],
                [3.4, 11, 0],
                [3.4, L + 0.8, 0],
              ],
              0.2,
              8,
              0.5,
            ),
          ),
        );
      },
      norm([0, y, z - Z0]),
    );
  //
  ax(XF, () => {
    use('alloy', () => {
      b.lathe(
        [
          [2.5, -7],
          [3.3, -7],
          [3.7, -6.4],
          [3.7, 6],
          [2.5, 6],
        ],
        { n: 48, crease: 0.5 },
      );
    });
    use('steel', () => {
      ring(3.6, 7.2, 0.2, 2.0, 72, 0.2);
      ring(3.6, 4.3, -5.6, -5, 48);
    });
    d1(() => use('dark', () => ring(5.0, 5.4, 0.12, 0.4, 64, 0.03)));
    d0(() => use('grip', () => bolts(6.5, 0.2, 48, 0.12, -1)));
    use('steel', () => {
      ring(5, 8.3, 12.6, 14.2, 72, 0.25);
      ring(10.6, 12.2, 0.8, 2.0, 96, 0.2);
    });
    use('alloy', () => {
      ribbed(b, 5.4, 2.0, 13, 6, 0.5, 56);
      cyl(5.6, 14, 15.5, 56, 0.6);
    });
    use('gear', () => {
      b.radial(
        4,
        () => {
          b.extrude(
            [
              [6, -0.2],
              [12.4, -0.2],
              [12.4, 2.6],
              [8.2, 13],
              [5.2, 13],
              [5.2, 2],
            ],
            -0.9,
            0.9,
            { b: 0.08 },
          );
          ib([12.4, 2.6, 0], [8.2, 13, 0], 2.4, 0.5, [1, 0.4, 0]);
          d1(() => {
            for (const y of [3.2, 4.2, 7.5, 11])
              bm([5.4, y, 0], [mix(12.4, 8.2, (y - 2.6) / 10.4) - 0.2, y, 0], 2.3, 0.14, [0, 1, 0]);
          });
        },
        Math.PI / 4,
      );
    });
    use('steel', () => b.radial(4, () => ib([7, 1.4, 0], [11, 1.4, 0], 1.0, 1.0, [0, 1, 0]), 0));
    use('pipe', () => b.torus(9.0, 0.3, { y: 5.5, n: 72, k: 8 }));
  });
  use('steel', () => {
    for (const s of [-1, 1]) {
      sp([59.8, BEDM - 0.5, Z0 + s * 6.6], [59.8, -8, Z0 + s * 8], 2.2, 1.6, 1.8, 1.4, [0, 0, 1], 3);
      sp([64, BEDM - 0.5, Z0 + s * 6.6], [60.8, -8, Z0 + s * 8], 1.4, 1.2, 1.2, 1.0, [0, 0, 1], 3);
      sp([72, BEDM - 0.5, Z0 + s * 6.6], [62, -6, Z0 + s * 9.5], 2, 1.4, 1.4, 1.2, [0, 0, 1], 3);
      X.ib([71, BEDM - 0.5, Z0 + s * 6.6], [71.5, -5, Z0 + s * 5.5], 1.4, 1.2, [0, 0, 1]);
    }
    sp([64, SY, SZ + 3], [68, -4, Z0 - 8], 3.5, 4, 2.6, 3, [1, 0, 0], 6);
  });
  //
  for (const [y, dz] of [
    [4, -13.8],
    [-1, -14.5],
    [-6, -13.5],
  ])
    b.on([59, y, Z0 + dz], [1, 0, 0], () => use('vessel', () => ribbed(b, 1.9, 0, 12, 3, 0.25, 28, 1)));
  use('frame', () => {
    for (const x of [62, 68]) sp([x, -8, Z0 - 13], [x, 6, Z0 - 12.5], 1, 1, 1, 1, [1, 0, 0], 0);
  });
  b.colBox([65.5, 0, Z0 - 2], [16, 26, 28]);
}

//
//
function furnace(X) {
  const { b, P, lod, use, d0, d1, LV, bm, ib, sp, ring, cyl, pipe, rod, pin, bolts, fins } = X;
  const r = clamp(P.furnace, 11, 15),
    fx = -73 + r + 2.2,
    fy = -2,
    za = 34,
    L = 62; //
  //
  const bx = X.breech;
  b.on([fx, fy, za], [0, 0, -1], () => {
    const H = [
      [0, 0],
      [r * 0.45, 0.8],
      [r * 0.75, 3],
      [r * 0.93, 6.2],
      [r, 10],
      [r, L - 10],
      [r * 0.93, L - 6.2],
      [r * 0.75, L - 3],
      [r * 0.45, L - 0.8],
      [0, L],
    ];
    use('hull4', () => b.lathe(H, { n: 80, smooth: 3, crease: 1 }));
    const F = (u, v, h) => [(r + h) * Math.cos(u), v, -(r + h) * Math.sin(u)];
    const bays = [
      [11, 20, 0],
      [21.5, 29.5, 1],
      [31, 40, 0],
      [41.5, 51, 1],
    ];
    for (const y of [10.5, 20.75, 30.25, 40.75, 51.75])
      use('steel', () => {
        ring(r - 0.5, r + 1.0, y - 0.55, y + 0.55, 64, 0.12);
      });
    for (const [a, c, k] of bays) {
      if (k) {
        use('copper', () => {
          if (lod) ring(r - 0.2, r + 0.8, a + 0.6, c - 0.6, 72);
          else
            for (let i = 0; i < 9; i++) {
              const y = mix(a + 0.6, c - 0.6, i / 9),
                e = y + (c - a - 1.2) / 9;
              b.lathe(
                [
                  [r - 0.1, y],
                  [r + 0.6, y + 0.1],
                  [r + 0.85, (y + e) / 2],
                  [r + 0.6, e - 0.1],
                  [r - 0.1, e],
                ],
                { n: 52, crease: 1 },
              );
            }
        });
        use('steel', () =>
          b.radial(6, () => {
            for (const z of [-0.7, 0.7]) ib([r + 1.2, a - 0.5, z], [r + 1.2, c + 0.5, z], 0.5, 0.9, [1, 0, 0]);
          }),
        );
      } else if (lod < 2) {
        const W = a < 20 ? [0, 0.16, 0.42, 0.55, 0.8, 1] : [0, 0.25, 0.38, 0.66, 1],
          cutv = mix(a, c, a < 20 ? 0.62 : 0.4);
        for (let j = 0; j < 2; j++)
          for (let i = 0; i < W.length - 1; i++)
            use(j && i === 1 ? 'alloy' : 'hull3', () =>
              panel(
                b,
                F,
                a + j * 0.7 + W[i] * TAU + 0.004,
                a + j * 0.7 + W[i + 1] * TAU - 0.004,
                (j ? cutv : a) + 0.06,
                (j ? c : cutv) - 0.06,
                0.25,
                8,
                1,
              ),
            );
      }
    }
    d1(() =>
      use('steel', () => {
        for (const [s, o] of [
          [1, 0],
          [-1, L],
        ])
          b.radial(LV(6, 4, 0), () => {
            const q = [
              [r * 0.4, 0.2],
              [r * 0.75, 2.2],
              [r * 0.98, 5.6],
              [r + 1.2, 10],
            ].map(([rr, y]) => [rr, o + s * y, 0]);
            b.sweep(
              q,
              [
                [-0.5, -0.12],
                [0.6, -0.12],
                [0.6, 0.12],
                [-0.5, 0.12],
              ],
              { up: [0, 0, 1], crease: 0.5 },
            );
          });
      }),
    );
    d1(() => {
      for (const [s, o] of [
        [1, 0],
        [-1, L],
      ])
        use('hull3', () => {
          const Q = [
            [r * 0.95, o + s * 6.8],
            [r * 0.985 + 0.2, o + s * 7.0],
            [r + 0.25, o + s * 10],
            [r * 0.98, o + s * 10],
          ];
          b.lathe(s > 0 ? Q : Q.slice().reverse(), { n: 72, a0: 0.4, a1: 5.2, crease: 0.6 });
        });
    });
    use('alloy', () => {
      cyl(5.5, -1.5, 2.5, 48, 0.4);
      ring(5, 6.6, 0.5, 1.6, 48);
      cyl(6, L - 2, L + 1.2, 48, 0.4);
      ring(5.5, 7, L - 1.4, L - 0.3, 48);
      cyl(2.6, L + 1, L + 2.6, 32, 0.2);
    });
    d1(() =>
      use('steel', () => {
        for (const a of [0.4, 0.75, 2.6, 4.3, 4.6])
          b.with(() => {
            b.turn([0, 1, 0], a);
            b.extrude(
              [
                [2.4, L + 1],
                [5.6, L + 1],
                [2.4, L + 2.4],
              ],
              -0.12,
              0.12,
            );
          });
        bm([-2, L + 2.8, 0], [2, L + 2.8, 0], 0.6, 0.5);
        X.bolts(4.6, L + 1.2, 24, 0.15);
      }),
    );
    d1(() =>
      use('pipe', () => {
        for (const a of [1.5, 1.75])
          X.pipe(
            [
              [2 * Math.cos(a), L + 2, -2 * Math.sin(a)],
              [4 * Math.cos(a), L + 2.4, -4 * Math.sin(a)],
              [9 * Math.cos(a), L, -9 * Math.sin(a)],
              [10.5 * Math.cos(a), L - 3.5, -10.5 * Math.sin(a)],
            ],
            0.35,
            10,
            1.5,
          );
      }),
    );
  });
  d1(() => {
    for (const [a, o] of [
      [0.3, 0],
      [0.42, 0],
    ]) {
      const q = (y) => [fx + (r + 2.6) * Math.cos(a), fy + (r + 2.6) * Math.sin(a), za - y];
      use('pipe', () =>
        pipe(
          [
            [fx + (r - 1) * Math.cos(a), fy + (r - 1) * Math.sin(a), za - 12],
            q(13),
            q(50),
            [fx + r * 0.9 * Math.cos(a), fy + r * 0.9 * Math.sin(a), za - 51],
          ],
          0.5,
          12,
        ),
      );
    }
  });
  b.colCapsule([fx, fy, za - r], [fx, fy, za - L + r], r + 1);
  //
  use('steel', () => {
    for (const x of [-62, -50]) sp([x, SY + 2, SZ], [x, fy - r * 0.8, SZ - 2], 6, 3, 4, 2.4, [1, 0, 0], 3);
    sp([-50, -14, -24], [-52, fy - r * 0.6, -14], 3, 3, 3, 3, [1, 0, 0], 0);
  });
  //
  const D = new Body(
    [
      [fx, fy, za - 2],
      [fx + 1, fy + 0.5, za + 12],
      [bx - 3, -0.5, Z0 - 8],
      [bx, 0, Z0 - 4],
      [bx, 0, Z0],
    ],
    [0, 1, 0],
    () => circle(4.4, LV(40, 20, 10)),
  );
  use('alloy', () => b.loft(D.rings(0, D.len, LV(30, 14, 6)), { crease: 1.2 }), { name: 'transfer-duct' });
  for (const t of [0.18, 0.5, 0.56, 0.8]) {
    const f = D.F(D.len * t);
    b.on(f.p, f.d, () => {
      use('steel', () => ring(4.2, 5.1, -0.25, 0.25, 40, 0.08));
    });
  }
  use('liner', () => b.loft(D.rings(D.len * 0.24, D.len * 0.44, LV(6, 3, 2), 0.25), { crease: 1.2 }));
  use('steel', () => ib([fx + 2, BED - 3, Z0 - 8], [fx + 2, -5, za + 12], 1, 1.2));
  b.colCapsule([fx, fy, za], [bx, 0, Z0], 5);
  //
  const dz = za - 35.5,
    dd = norm([0.42, 0.9, -0.1]);
  b.on(
    madd([fx, fy, dz], dd, r - 2),
    dd,
    () => {
      const top = 26;
      use('steel', () =>
        b.lathe(
          [
            [0, -3],
            [7.5, -3],
            [7.2, 2.5],
            [5, 5],
            [4.6, 6],
            [4.6, top - 7],
            [8.5, top - 3],
            [9, top - 2.5],
            [9, top - 1.5],
            [7.5, top - 1.5],
            [4, top - 5],
            [0, top - 5],
          ],
          { n: 64, round: 0.2 },
        ),
      );
      use('dark', () => cyl(4.3, top - 5.5, top - 4.6, 32, 0.05));
      use('frame', () => {
        for (const y of [7, 16.5]) ring(4.4, 5.1, y, y + 0.5, 48);
        b.radial(LV(6, 6, 6), () =>
          b.extrude(
            [
              [4.5, top - 10],
              [8.9, top - 2.8],
              [4.5, top - 6],
            ],
            -0.15,
            0.15,
          ),
        );
      });
      use('grip', () => ring(7.6, 9.4, top - 1.5, top - 0.6, 72, 0.1), { name: 'capture-ring' });
      use('alloy', () =>
        b.radial(6, () =>
          b.extrude(
            [
              [7.9, -0.7 + top],
              [8.5, top - 0.7],
              [9.5, top + 1.4],
              [9.2, top + 1.5],
            ],
            -1.1,
            1.1,
            { b: 0.06 },
          ),
        ),
      );
      d1(() =>
        use('steel', () =>
          b.radial(
            8,
            () => {
              bm([8.9, top - 2, 0], [9.9, top - 2, 0], 0.8, 0.6, [0, 1, 0]);
              bm([9.8, top - 2.2, 0], [9.8, top + 0.6, 0], 0.5, 0.4, [1, 0, 0]);
            },
            0.4,
          ),
        ),
      );
      d1(() => use('frame', () => b.radial(4, () => ib([10.5, -8, 0], [5, top - 12, 0], 0.8, 1.0, [1, 0, 0]), 0.78)));
      for (let i = 0; i < 4; i++) {
        const a = (i * TAU) / 4 + 0.8;
        X.lamp([9.6 * Math.cos(a), top - 2, 9.6 * Math.sin(a)], [Math.cos(a), 0, Math.sin(a)], 0.22);
      }
      b.socket('feed-dock', 'dock', [0, top, 0], [0, 1, 0], [0, 0, 1], 9);
      b.zone('handling', [0, top + 4, 0], 28, 1);
      b.zone('deposit', [0, top, 0], 26, 0.7);
      b.colBox([0, top / 2 - 1, 0], [14, top + 2, 14]);
    },
    [1, 0, 0],
  );
  b.zone('heat', [fx + r, fy, 0], 45, 0.6);
  b.zone('soot', [fx, fy + 8, 10], 50, 0.6);
}

//
function cabin(X, c, L, decks) {
  const { b, lod, R, use, set, d1, bm } = X;
  b.at(c, () => {
    const h = decks * 3 + 0.4,
      a = L / 2,
      w = 2.4;
    set('hull2');
    const G = run(b, [
      [-a - 1, [3.4, h * 0.7, 0.5]],
      [-a, [4.8, h, 0.6]],
      [a, [4.8, h, 0.6]],
      [a + 1, [3.4, h * 0.7, 0.5]],
    ]);
    set('steel');
    use('frame', () => {
      for (const x of [-a, 0, a - 0.4]) band(b, G, x, x + 0.4, 0.15, 0.08);
      for (let d = 1; d < decks; d++)
        bm([-a, -decks * 1.5 + d * 3, w], [a, -decks * 1.5 + d * 3, w], 0.2, 0.25, [0, 0, 1]);
    });
    if (lod < 2)
      for (let d = 0; d < decks; d++) {
        let i = 0;
        for (let x = -a + 1.5; x < a - 1; x += 1.5, i++) {
          if (Math.abs(x) < 1) continue;
          if (d === 0 && decks > 1 && i === 0) {
            b.on(
              [x, -decks * 1.5 + 1.4, w],
              [0, 0, 1],
              () => b.hatch(1, 2, { finish: 'steel', door: 'paint-grey' }),
              [0, 1, 0],
            );
            continue;
          }
          b.on(
            [x, -decks * 1.5 + 1.7 + d * 3, w],
            [0, 0, 1],
            () => b.window(0.6, 0.9, (i * 5 + d * 3) % 4 < 2 ? 1.5 : 0),
            [0, 1, 0],
          );
        }
      }
    b.colBox([0, 0, 0], [L + 2, h, 5]);
  });
}

//
//
function power(X) {
  const { b, P, lod, use, d0, d1, LV, bm, sp, ring, cyl, pipe, rod, pin } = X;
  const back = (clamp(P.backdrop, 0.8, 1.2) - 1) * 20;
  const tiers = clamp(Math.round(P.capacitorTiers), 2, 4);
  const FX = (o, x, y) => {
    const a = norm(x),
      c = C.perp(a, y),
      d = cross(a, c);
    return (i, j, k) => madd(madd(madd(o, a, i), c, j), d, k);
  };
  const zc = 24 - back * 0.5;
  const spool = (c, ax, r, L, k = 3) =>
    b.on(madd(c, ax, -L / 2), ax, () => {
      const h = Math.min(r * 0.4, L * 0.15);
      ribbed(b, r, 0, L, Math.min(lod ? Math.min(k, 3) : k, Math.floor((L - 2 * h - 0.6) / 1.3)), r * 0.18, 24, h);
    });
  //
  const standoff = (from, to, ax, r) =>
    d1(() =>
      use('shade', () => {
        rod(from, to, Math.max(0.2, r * 0.35), 8);
        b.on(madd(to, ax, -0.2), ax, () => ring(r * 0.9, r * 1.35, 0, 0.4, 16, 0));
      }),
    );
  const bundle = (a, c, off, list, ts = [0.14, 0.46, 0.88]) => {
    //
    const ax = norm(sub(c, a));
    for (let [o, r] of list) {
      r = r * 0.62;
      use('shade2', () => rod(add(a, o), add(c, o), r, 16));
      d0(() =>
        use('shade', () => {
          const p = mix(a, c, 0.3 + ((r * 7) % 0.3));
          rod(add(p, o), add(madd(p, ax, 1.2), o), r * 1.45, 14);
        }),
      );
      if (off)
        for (const t of ts) {
          const p = mix(a, c, t);
          standoff(p, add(p, o), ax, r);
        }
    }
  };
  const box = (a, c, w, h, up) => sp(a, c, w, h, w, h, up, 0);
  const cu = { tint: [0.46, 0.35, 0.3] };
  //
  //
  const CO = [-11, 0, zc - 9],
    CD = norm([1, 0.1, 0.08]);
  const CF = FX(CO, CD, [0, 1, 0]); //
  about(b, CO, CD, [0, 1, 0], () => {
    b.on([-26, 0, 0], [1, 0, 0], () => use('shade', () => ribbed(b, 3.6, 0, 50, 8, 0.7, 32, 1.5)));
    const pitchA = tiers > 3 ? 0.62 : 0.78;
    for (let i = 0; i < tiers; i++)
      b.with(() => {
        b.turn([1, 0, 0], Math.PI / 2 - 0.05 - (i - (tiers - 1) / 2) * pitchA); //
        const mid = Math.abs(i - (tiers - 1) / 2) < 0.6,
          rr = mid ? 16 : 15.5,
          x0 = -25 + (mid ? 0 : 3),
          x1 = mid ? 22 : 17,
          n = 4,
          cuts = [
            [0, 0.3, 0.5, 0.62, 1],
            [0, 0.2, 0.52, 0.78, 1],
            [0, 0.34, 0.5, 0.75, 1],
          ][i % 3],
          cut = (k) => x0 + (x1 - x0) * cuts[k];
        use('shade', () => {
          box([x0 - 0.6, rr - 4.6, 0], [x1 + 0.6, rr - 4.6, 0], 8, 1.4, [0, 1, 0]);
          for (const x of [x0 + 5, (x0 + x1) / 2, x1 - 5])
            sp([x, 1, 0], [x, rr - 4.5, 0], 2.4, 3, 1.8, 2, [0, 0, 1], 0);
          for (const x of [x0, x1]) box([x - 0.7, rr, 0], [x + 0.7, rr, 0], 10.4, 10, [0, 1, 0]);
        });
        for (let k = 0; k < n; k++) {
          const a = cut(k) + 0.9,
            c = cut(k + 1) - 0.9;
          use('shade3', () =>
            box(
              [a - 0.5, rr - 0.4 - (k % 2) * 0.3, 0],
              [c + 0.5, rr - 0.4 - (k % 2) * 0.3, 0],
              8.6,
              7 - (k % 2) * 0.6,
              [0, 1, 0],
            ),
          );
          //
          d1(() => use('shade', () => box([a + 0.4, rr + 3.2, -0.6], [c - 0.4, rr + 3.2, -0.6], 6.2, 0.5, [0, 1, 0])));
          if ((k + i) % 4 === 1)
            d0(() =>
              use('shade3', () => {
                for (let j = 0; j < 10; j++) {
                  const x = mix(a + 1, c - 1.5, j / 9);
                  bm([x, rr + 3.6, -3.2], [x, rr + 3.6, 2.0], 0.14, 0.4);
                }
              }),
            );
        }
        //
        if (lod < 2)
          for (const s of [-2.3, 2.3]) {
            use('copper', () => bm([x0, rr + 4.9, s], [x1, rr + 4.9, s], 0.5, 0.3), cu);
            use('shade', () => {
              for (let k = 0; k < n; k++)
                b.at([(cut(k) + cut(k + 1)) / 2, 0, s], () => {
                  cyl(0.35, rr + 3, rr + 4.8, 10, 0.02);
                  X.fins(0.35, 0.8, rr + 3.6, rr + 4.6, 2, 12);
                });
            });
          }
      });
    use('shade3', () => spool([24, 0, 3], [1, 0, 0], 5.2, 8, 4));
    b.colBox([-2, 2, 9], [48, 38, 24]);
  });
  //
  use('shade', () => {
    sp([-24, SY + 4, SZ - 3], CF(-15, -1, -1), 2.8, 3.2, 2.2, 2.6, [1, 0, 0], 5);
    sp([14, SY + 4, SZ - 4], CF(18, -1, -2), 2.8, 3.2, 2.2, 2.6, [1, 0, 0], 5);
  });
  //
  const fd = CF(-13, -16, 10);
  use('shade', () => {
    box(CF(-13, -2, 0), fd, 3.2, 3, [1, 0, 0]);
    sp(fd, [-23, -17.5, Z0 - 12], 2.8, 1.8, 2.4, 1.4, [0, 1, 0], 4);
    box(
      fd.map((v, i) => v - (i ? 0 : 2)),
      fd.map((v, i) => v + (i ? 0 : 2)),
      4.4,
      4,
      [0, 1, 0],
    );
  });
  //
  //
  const AO = [31, -3.5, zc + 9],
    AD = norm([0.72, 0.5, 0.48]);
  const AXc = FX(AO, AD, [-0.5, 0.85, 0]);
  about(b, AO, AD, [-0.5, 0.85, 0], () => {
    b.on([-18, 0, 0], [1, 0, 0], () => use('shade3', () => ribbed(b, 3.4, 0, 34, 7, 0.6, 32, 1.2)));
    use('shade', () => {
      spool([-13, 0, 0], [1, 0, 0], 5, 5, 2);
      spool([12, 0, 0], [1, 0, 0], 4.6, 5, 2);
    });
    for (const [a, r, x0, x1] of [
      [0.15, 4.8, -12, 10],
      [2.5, 4.2, -10, 11],
      [4.45, 4.6, -12, 8],
    ]) {
      const rd = norm([0, Math.cos(a), Math.sin(a)]),
        d = 5 + r + 1.5,
        P = (x, q = d) => madd([x, 0, 0], rd, q);
      const L = x1 - x0,
        hd = r * 0.85,
        ys = [hd + 1.1, L - hd - 1.1],
        face = a < 1.3 ? 1 : -1;
      //
      about(b, P(x0), [1, 0, 0], rd, () => {
        //
        for (const y of ys)
          about(b, [y, 0, 0], [0, 0, 1], [0, 1, 0], () =>
            use('shade', () => {
              const w = r * 0.8,
                hgt = d - 2.6,
                q = (t) => [w * t, -Math.sqrt(r * r - (w * t) ** 2) + 0.25];
              const O = [
                q(-1),
                [-r * 0.62, -r - 0.6],
                [-1.4, -hgt],
                [1.4, -hgt],
                [r * 0.62, -r - 0.6],
                q(1),
                ...range(5).map((i) => q(0.6 - i * 0.3)),
              ];
              if (lod === 2) {
                bm([0, -r + 0.5, 0], [0, -hgt, 0], 3, 1.2, [0, 0, 1]);
                return;
              }
              for (const z of [-0.8, 0.8]) b.extrude(O, z - 0.18, z + 0.18);
              bm([-r * 0.66, -r - 0.6, 0], [r * 0.66, -r - 0.6, 0], 2.2, 0.4);
              bm([0, -r - 0.6, 0], [0, -hgt, 0], 0.5, 1.6, [0, 0, 1]);
            }),
          );
        b.on(
          [0, 0, 0],
          [1, 0, 0],
          () => {
            //
            const out = -Math.PI / 2,
              seg = 48;
            use('acc', () => vesselY(b, r, 0, L, seg, hd, 7));
            const rad = (t) => r * Math.sqrt(Math.max(0, 1 - (1 - t / hd) ** 2));
            use('acc2', () => {
              for (const y of ys) {
                const hp = r + 0.6;
                b.lathe(
                  lod
                    ? [
                        [r - 0.2, y - 0.7],
                        [hp, y - 0.7],
                        [hp, y + 0.7],
                        [r - 0.2, y + 0.7],
                      ]
                    : [
                        [r - 0.2, y - 0.8],
                        [hp, y - 0.8],
                        [hp, y - 0.5],
                        [r + 0.3, y - 0.45],
                        [r + 0.3, y + 0.45],
                        [hp, y + 0.5],
                        [hp, y + 0.8],
                        [r - 0.2, y + 0.8],
                      ],
                  { n: seg, crease: 0.5 },
                );
              }
              for (const s of [-1, 1]) cyl(1.25, s < 0 ? -0.6 : L - 0.5, s < 0 ? 0.5 : L + 0.6, 20, 0);
            });
            d1(() => {
              const nb = lod ? 3 : 4,
                yA = ys[0] + 0.9,
                yB = ys[1] - 0.9,
                st = (yB - yA) / nb;
              use('shade', () => {
                for (const t of [0.28, 0.7]) {
                  const y = mix(yA, yB, t);
                  b.lathe(
                    [
                      [r - 0.1, y - 0.12],
                      [r + 0.14, y - 0.08],
                      [r + 0.14, y + 0.08],
                      [r - 0.1, y + 0.12],
                    ],
                    { n: seg, crease: 0.5 },
                  );
                }
              });
              use('shade3', () =>
                b.lathe(
                  [
                    [r - 0.05, mix(yA, yB, 0.3)],
                    [r + 0.08, mix(yA, yB, 0.3)],
                    [r + 0.08, mix(yA, yB, 0.68)],
                    [r - 0.05, mix(yA, yB, 0.68)],
                  ],
                  { n: 32, a0: out - 2.2, a1: out + 0.6, crease: 0.6 },
                ),
              );
              d1(() => {
                use(
                  'acc',
                  () => {
                    for (let i = 0; i < 2; i++) {
                      const u = out + 0.7 + i * 1.2;
                      b.lathe(
                        [
                          [r - 0.05, yA + 0.2 + i],
                          [r + 0.1, yA + 0.3 + i],
                          [r + 0.1, yB - 0.4 - 2 * i],
                          [r - 0.05, yB - 0.3 - 2 * i],
                        ],
                        { n: 32, a0: u, a1: u + 1.1, crease: 0.6 },
                      );
                    }
                  },
                  { tint: [0.24, 0.245, 0.26] },
                );
                //
                use('acc2', () => {
                  const t = hd * 0.45,
                    q = rad(t);
                  b.lathe(
                    [
                      [q + 0.5, L - t - 0.35],
                      [q + 0.25, L - t],
                      [q - 0.2, L - t + 0.05],
                    ],
                    { n: seg, crease: 0.6 },
                  );
                });
              });
              //
              const mw = (u, y, m) =>
                b.on(
                  [r * Math.cos(u), y, -r * Math.sin(u)],
                  [Math.cos(u), 0, -Math.sin(u)],
                  () => {
                    use('acc2', () => {
                      b.lathe(
                        [
                          [m, -0.7],
                          [m, 0.55],
                          [m + 0.35, 0.55],
                          [m + 0.35, 0.85],
                          [m + 0.1, 0.9],
                          [m * 0.6, 1.2],
                          [0, 1.25],
                        ],
                        { n: 24, crease: 0.6 },
                      );
                      d0(() => b.radial(10, () => bm([m + 0.18, 0.8, 0], [m + 0.18, 1.05, 0], 0.14, 0.14, [1, 0, 0])));
                    });
                    use('shade', () => {
                      bm([-m * 0.4, 0.7, m + 0.3], [m * 0.4, 0.7, m + 0.3], 0.4, 0.4, [0, 1, 0]);
                      bm([-0.5, 1.45, 0], [0.5, 1.45, 0], 0.15, 0.2, [0, 1, 0]);
                      bm([0, 1.1, 0], [0, 1.45, 0], 0.2, 0.9, [0, 0, 1]);
                    });
                  },
                  [0, 1, 0],
                );
              mw(out + face * 0.95, yA + st * (nb > 3 ? 1 : 0.5), 1.15);
              mw(out + face * 0.45, yB - st * (nb > 3 ? 1 : 0.5), 0.9);
              //
              const u = out - face * 0.2,
                at = (q, y) => [q * Math.cos(u), y, -q * Math.sin(u)];
              use('shade2', () =>
                pipe(
                  [at(r - 0.3, yA + 0.5), at(r + 1.1, yA + 1.2), at(r + 1.1, yB - 1.2), at(r - 0.3, yB - 0.5)],
                  0.32,
                  10,
                  0.8,
                ),
              );
              use('shade', () => {
                for (let i = 1; i < nb; i++) bm(at(r, yA + i * st), at(r + 1.1, yA + i * st), 0.3, 0.3, [0, 1, 0]);
              });
            });
          },
          [0, 1, 0],
        );
      });
      d1(() =>
        use('shade2', () => {
          pipe([P(x1 - 1), P(x1 + 2.8), P(13, 3)], 0.75, 16, 2);
          pipe([P(x0 + 1), P(x0 - 3), P(-14, 3.5)], 0.75, 16, 2);
        }),
      );
    }
    //
    {
      const rd = [0, Math.cos(1.3), Math.sin(1.3)],
        sd = [0, -Math.sin(1.3), Math.cos(1.3)],
        o = (q, s) => madd(mul(rd, q), sd, s);
      use('shade', () => {
        for (const x of [-12, 11]) rod([x, 0, 0], add([x, 0, 0], o(7, 0)), 1.3, 18);
      });
      bundle([-12, 0, 0], [11, 0, 0], true, [
        [o(6.5, 1), 0.8],
        [o(6.5, -1), 0.8],
      ]);
    }
    b.colCapsule([-4, 0, 0], [4, 0, 0], 14);
  });
  use('shade', () => {
    sp([34, SY + 4, SZ - 3], AXc(-4, -1, 0), 3, 3.4, 2.4, 2.8, [1, 0, 0], 5);
    sp([50, SY + 4, SZ - 2], AXc(8, -1, 0), 2.4, 2.8, 2, 2.2, [0, 1, 0], 5);
  });
  //
  //
  const runway = (U, V, list) => {
    use('shade', () => {
      X.pg(U, V, 1.2, 2.0, [0, 1, 0], 6);
      for (const p of [U, V]) spool(p, norm(sub(V, U)), 2.3, 4, 2);
    });
    use('shade2', () => {
      for (const p of [U, V]) spool(add(p, [0, 0, 3.2]), norm(sub(V, U)), 1.7 + 0.3, 5, 3);
    });
    use('shade', () => {
      for (const p of [U, V]) box(p, add(p, [0, 0, 3]), 3, 2.4, [0, 1, 0]);
    });
    bundle(U, V, true, list);
  };
  const three = [
    [[0, 1.6, 3.2], 0.55],
    [[0, 0, 3.6], 0.8],
    [[0, -1.6, 3.2], 0.55],
  ];
  const U0 = [-4, 17, zc - 8],
    U1 = [38, 19, zc - 9];
  runway(U0, U1, three);
  use('shade', () => {
    sp(U0, CF(5, 2, -2), 2.2, 2.4, 2.6, 2.8, [0, 0, 1], 0);
    sp(U1, AXc(6, 0, -1), 2.2, 2.4, 2.6, 2.8, [0, 0, 1], 0);
  });
  use('shade2', () => {
    pipe([add(U1, [0, 0, 3.2]), [U1[0] + 6, U1[1] - 3, U1[2] + 10], AXc(13, 0, 0)], 0.55, 16, 4);
    pipe([add(U0, [0, 0, 3.2]), [U0[0] - 5, U0[1] - 5, U0[2] + 3], CF(-2, 0, 2)], 0.55, 16, 4);
  });
  const S = CF(25, 0, 3),
    T = AXc(-14, 0, 0);
  use('shade3', () => b.along(S, T, (L) => ribbed(b, 3, -2, L + 1, 3, 0.5, 28)));
  bundle(S, T, false, [
    [[0, 0, 0], 1.6],
    [[0, 2.6, 1], 0.7],
    [[0, -2.6, 1], 0.7],
  ]);
  const L0 = [6, -19.5, zc + 11],
    L1 = [30, -19.5, zc + 13];
  runway(L0, L1, [
    [[0, 0.9, 3.4], 0.8],
    [[0, -0.9, 3.2], 0.6],
  ]);
  use('shade2', () => {
    pipe([add(L0, [0, 0, 3.2]), [1, -19, zc + 10], CF(8, -2, 2)], 0.55, 16, 3);
    pipe([add(L1, [0, 0, 3.2]), [39, -17, zc + 14], AXc(2, -1, 0)], 0.55, 16, 3);
  });
  use('shade', () => {
    for (const [p, x] of [
      [L0, 4],
      [L1, 34],
    ])
      sp(p, [x, SY + 4, SZ], 1.6, 1.8, 1.8, 2, [0, 0, 1], 0);
  });
  //
  const H0 = AXc(14, 0, 0);
  use('shade2', () => {
    for (const [o, q] of [
      [-1, 0.55],
      [1, 0.38],
    ])
      pipe(
        [add(H0, [0, o, o * 0.5]), [52 + o, 0, 46 + o * 0.5], [55, -11 + o, 48 + o], [59.5, -8 + o * 1.5, Z0 - 9]],
        q,
        16,
        3.5,
      );
  });
  //
  for (const [z, y, r] of [
    [55, -24, 0.65],
    [56.4, -23.6, 0.4],
    [63, -24, 0.55],
    [64.1, -24.1, 0.3],
  ]) {
    use('shade2', () =>
      pipe(
        [
          [-10, -18.5, z],
          [-6, y, z],
          [30, y, z],
          [36, -18.5, z],
        ],
        r,
        16,
        3,
      ),
    );
    d1(() =>
      use('shade', () => {
        for (const x of r > 0.5 ? [-1.5, 15.5 + (z % 3)] : [9 + (z % 5)]) rod([x, y, z], [x + 0.5, y, z], r * 1.45, 16);
      }),
    );
  }
  use('shade', () => rod([11, -23.9, 55], [12.6, -24, 55], 1.0, 16));
  use('steel', () => rod([-6, -25.4, 59], [33, -25.4, 59], 0.5, 10), { tint: [0.3, 0.3, 0.32] });
  use('shade', () => {
    for (const x of [2, 6.5, 19, 26]) {
      bm([x, -25, 54], [x, -25, 65], 0.6, 0.6);
      bm([x, -25, 55], [x, -24, 55], 0.4, 0.4, [1, 0, 0]);
      bm([x, -25, 63], [x, -24, 63], 0.4, 0.4, [1, 0, 0]);
    }
  });
  //
  const zv = 2 - back;
  {
    const F = (u, v, h) => {
      const a = mix(-0.7, 0.72, v),
        R1 = 46 + h,
        w = mix(0.08, 0, smooth(0, 0.3, v) * (1 - smooth(0.7, 1, v)));
      const x = mix(-30, 52, mix(w, 1 - w, u));
      return [x, -4 + R1 * Math.sin(a) * 0.95, zv - 40 + R1 * Math.cos(a) - 0.004 * (x - 8) ** 2];
    };
    const nm = lod === 2 ? 2 : 7,
      Wd = lod === 2 ? [0, 0.5, 1] : [0, 0.11, 0.27, 0.4, 0.58, 0.7, 0.86, 1];
    for (let i = 0; i < nm; i++)
      use(
        'shield',
        () => {
          const vc = lod === 2 ? [0, 1] : [0, [0.62, 0.4, 0.55, 0.7, 0.45, 0.6, 0.5][i], 1];
          for (let j = 0; j < vc.length - 1; j++) {
            const G = (h) =>
              grid(LV(3, 2, 4), LV(5, 3, 6), (p, q) =>
                F(mix(Wd[i] + 0.002, Wd[i + 1] - 0.002, p), mix(vc[j] + 0.004, vc[j + 1] - 0.004, q), h),
              );
            wall(b, G(0.4), G(0), { inner: X.M.shield2 });
          }
        },
        i % 3 === 1 ? { tint: [0.6, 0.61, 0.66] } : undefined,
      );
    //
    if (lod < 2) {
      const sec = (w, h) => [
          [w, -h],
          [w, h],
          [-w, h],
          [-w, -h],
        ],
        V = (u, v0, v1, h, k = 6) => range(k + 1).map((i) => F(u, mix(v0, v1, i / k), h)),
        U = (v, u0, u1, h, k = 12) => range(k + 1).map((i) => F(mix(u0, u1, i / k), v, h));
      const nj = lod ? 0 : 12;
      use('shield', () => {
        for (const j of [0, 0.5, 1])
          b.sweep(U(clamp(j, 0.012, 0.988), 0.008, 0.992, -0.4, 12), sec(0.3, 0.3), { up: [0, 0, 1], crease: 0.6 });
        for (let i = 0; i <= 6; i += 6)
          b.sweep(V(clamp(i / 6, 0.008, 0.992), 0.012, 0.988, -0.62, 10), sec(0.5, 0.5), {
            up: [0, 0, 1],
            crease: 0.6,
          });
      });
      use('shade', () => {
        for (let j = 1; j < nj; j++)
          if (j % 4)
            b.sweep(U(j / nj, j % 2 ? 0.17 : 0.33, j % 2 ? 0.83 : 0.67, -0.25, 10), sec(0.12, 0.2), {
              up: [0, 0, 1],
              crease: 0.6,
            });
        for (let i = 0; i < 5; i += 2) {
          const u = (i + 0.5) / 6,
            e = u + 1 / 6;
          bm(F(u, 0.25, -1.6), F(e, 0.7, -1.9), 0.4, 0.4, [0, 0, 1]);
        }
      });
      use('shade2', () => {
        for (const v of [0.42, 0.47]) pipe(U(v, 0.06, 0.94, -1.1, lod ? 6 : 10), 0.45, 10, 6);
        for (const i of [0, 5])
          pipe(
            [F((i + 0.5) / 6, 0.45, -1.1), F((i + 0.5) / 6 + 0.03, 0.3, -2), F((i + 0.5) / 6 + 0.03, 0.12, -1.1)],
            0.4,
            10,
            3,
          );
      });
      use('shade', () => {
        for (let i = 0; i < 6; i++) {
          const u = (i + 0.5) / 6;
          bm(F(u, 0.4, -1.0), F(u, 0.49, -1.0), 0.8, 1.0, [0, 0, 1]);
        }
      });
    }
    d1(() =>
      use('shade', () => {
        for (const j of [2, 7])
          b.sweep(
            range(13).map((k) => F(mix(0.1, 0.9, k / 12), j / 9, 0.55)),
            [
              [0.15, -0.2],
              [0.15, 0.2],
              [-0.15, 0.2],
              [-0.15, -0.2],
            ],
            { up: [0, 0, 1], crease: 0.6 },
          );
      }),
    );
    use('shade', () => {
      for (let i = 0; i < 6; i++) {
        const u = (i + 0.5) / 6;
        b.sweep(
          range(9).map((k) => F(u, k / 8, -0.8)),
          [
            [0.4, -0.8],
            [0.4, 0.8],
            [-0.4, 0.8],
            [-0.4, -0.8],
          ],
          { up: [0, 0, 1], crease: 0.6 },
        );
      }
      sp(CF(-10, 0, -2), [CF(-10, 0, 0)[0], -4, zv + 7], 1.6, 2, 1.6, 2, [0, 1, 0], 0);
      sp(AXc(-12, 0, 0), [22, -4, zv + 7], 1.6, 2, 1.6, 2, [0, 1, 0], 0);
      //
      for (const v of [0.25, 0.7])
        b.sweep(
          range(9).map((k) => F(k / 8, v, -1.6)),
          [
            [0.7, -0.6],
            [0.7, 0.6],
            [-0.7, 0.6],
            [-0.7, -0.6],
          ],
          { up: [0, 0, 1], crease: 0.6 },
        );
      const f1 = (u, v, p) => sp(p, F(u / 12, v, -1.6), 1.7, 2.2, 1.1, 1.4, [1, 0, 0], 5);
      for (const v of [0.25, 0.7]) {
        f1(1, v, [-36, -8, -21]);
        f1(3, v, [-18, -4, -25]);
        f1(7, v, [12, -2, -28]);
        f1(11, v, [52.5, -23.5, -10]);
      }
    });
    b.colBox([7, 0, zv + 2], [72, 56, 10]);
  }
  //
  about(b, [-8, -2, -26], norm([1, 0.25, -0.15]), [0, 1, 0], () => {
    b.on(
      [-30, 0, 0],
      [1, 0, 0],
      () => {
        use('shield2', () => ribbed(b, 4, 0, 56, 6, 0.8, 32, 2));
        //
        const RC2 = { tint: [0.46, 0.45, 0.45] };
        for (const [k, r, rad, y0, y1] of [
          [0, 5.6, 9.0, 7, 48],
          [1.45, 4.0, 10, 14, 43],
          [4.2, 4.6, 9.6, 11, 46],
        ])
          b.with(() => {
            b.turn([0, 1, 0], 0.3 + (k / 5) * TAU);
            b.at([rad, 0, 0], () => {
              use('shade2', () => vesselY(b, r, y0, y1, 40, r * 0.55), RC2);
              use(
                'shade',
                () => {
                  for (const y of [19, 35]) {
                    b.lathe(
                      [
                        [r - 0.2, y],
                        [r + 0.6, y],
                        [r + 0.6, y + 1.8],
                        [r - 0.2, y + 1.8],
                      ],
                      { n: 40, crease: 0.5 },
                    );
                    bm([-r + 0.8, y + 0.9, 0], [-rad + 3, y + 0.9, 0], 1.6, r * 1.2, [0, 0, 1]);
                  }
                },
                { tint: [0.34, 0.34, 0.36] },
              );
              d1(() =>
                use(
                  'shade3',
                  () => {
                    b.lathe(
                      [
                        [r, 22],
                        [r + 0.12, 22.1],
                        [r + 0.12, 30 + k * 0.8],
                        [r, 30.1 + k * 0.8],
                      ],
                      { n: 40, a0: -1.6, a1: 2.2, crease: 0.6 },
                    );
                    for (const a of [-1.1, 1.3])
                      b.with(() => {
                        b.turn([0, 1, 0], a);
                        rod([r + 0.9, y0 + 4, 0], [r + 0.9, y1 - 4, 0], 0.3, 8);
                        for (const y of [y0 + 4, 26, y1 - 4]) rod([r - 0.3, y, 0], [r + 0.9, y, 0], 0.22, 6);
                      });
                  },
                  { tint: [0.36, 0.36, 0.38] },
                ),
              );
            });
          });
        b.with(() => {
          b.turn([0, 1, 0], 0.3 + (2.8 / 5) * TAU);
          use('shade', () => {
            X.sp([8.5, 16, 0], [8.5, 38, 0], 8, 9, 8, 9, [0, 0, 1], 0);
            bm([13, 20, 0], [13, 31, 0], 2, 6, [0, 0, 1]);
            for (const y of [19.8, 35.8]) bm([3, y, 0], [13, y, 0], 1.8, 10, [0, 0, 1]);
          });
        });
      },
      [0, 0, 1],
    );
    b.colCapsule([-16, 0, 0], [12, 0, 0], 14);
  });
  cabin(X, [-43, 20, 6], 10, 1);
  use('steel', () => {
    for (const x of [-45, -41]) sp([x, 19, 6], [-48, 6, 8], 1.3, 1.3, 1.8, 1.8, [0, 0, 1], 0);
  });
  b.zone('soot', [8, 0, zc], 45, 0.7);
  b.zone('soot', [-5, 20, zv], 40, 0.8);
}

//
function cooling(X) {
  const { b, P, lod, use, set, d0, d1, LV, bm, ib, pg, sp: spr, ring, cyl, pipe, rod, pin } = X;
  const SL = 14,
    SR = 10.5,
    SA = 0.68,
    half = SR * Math.sin(SA);
  const sp = (x, u, g = 0) => {
    const a = u * SA,
      r = SR + g;
    return [x, SR - 2 - r * Math.cos(a), r * Math.sin(a)];
  }; //
  const glow = (k) => (k <= 0 ? [0, 0, 0] : [1.2 * k, 0.36 * k * k + 0.03 * k, 0.05 * k * k]);
  const piece = (x, k) => {
    set('stock', { emit: glow(k), keep: true });
    const na = LV(24, 10, 5);
    wall(
      b,
      grid(na, 1, (u, v) => sp(x + v * SL, u * 2 - 1)),
      grid(na, 1, (u, v) => sp(x + v * SL, u * 2 - 1, 0.35)),
      { crease: 0.6 },
    );
    const nl = LV(9, 5, 0);
    for (let i = 0; i < nl; i++) {
      const u = -0.9 + (1.8 * i) / (nl - 1);
      bm(sp(x + 0.3, u, -0.2), sp(x + SL - 0.3, u, -0.2), 0.16, 0.45, sub(sp(x, u, -1), sp(x, u, 0)));
    }
    if (lod < 2)
      for (let i = 0; i < 5; i++) {
        const xx = x + 1 + i * 3,
          n = LV(12, 6, 3);
        b.loft(
          range(n + 1).map((j) => {
            const q = -0.97 + (1.94 * j) / n;
            return [sp(xx - 0.15, q, 0.05), sp(xx + 0.15, q, 0.05), sp(xx + 0.15, q, -0.8), sp(xx - 0.15, q, -0.8)];
          }),
          { crease: 0.6 },
        );
      }
    set('steel');
  };
  const cradleArc = (x, w = 1) => {
    const n = LV(14, 7, 4);
    b.loft(
      range(n + 1).map((i) => {
        const u = -w + (2 * w * i) / n;
        return [sp(x - 0.4, u, 0.4), sp(x + 0.4, u, 0.4), sp(x + 0.4, u, 1.6), sp(x - 0.4, u, 1.6)];
      }),
      { crease: 0.6 },
    );
  };
  //
  const LO = [58, -12, 38],
    LD = norm([-0.04, 0.2, -1]),
    LU = C.perp(LD, [0.5, 0.87, 0]),
    LS = cross(LD, LU);
  const LP = (x, y, z) => add(LO, add(mul(LD, x), add(mul(LU, y), mul(LS, z))));
  about(b, LO, LD, LU, () => {
    const n = clamp(Math.round(P.stock), 3, 5),
      pitch = n > 4 ? 16 : n > 3 ? 18 : 22,
      LEN = 8 + n * pitch,
      RY = -4.5,
      RZ = 9.5;
    use('steel', () => {
      for (const s of [-1, 1]) {
        pg([0, RY - 1.2, s * RZ], [LEN * 0.4, RY - 1.2, s * RZ], 1.2, 2.2, [0, 1, 0], 3);
        pg([LEN * 0.4, RY - 1.0, s * RZ], [LEN, RY - 1.0, s * RZ], 1.0, 1.8, [0, 1, 0], 5);
      }
      for (let x = 1; x < LEN; x += x < LEN * 0.4 ? 4.5 : 9) ib([x, RY - 1.4, -RZ], [x, RY - 1.4, RZ], 0.6, 1.0);
      for (const s of [-1, 1]) ib([0, RY - 1.2 + 1.6, s * 3.2], [LEN, RY - 1.2 + 1.6, s * 3.2], 0.6, 0.6);
      spr([-2, RY - 5, 0], [LEN, RY - 4, 0], 3, 3, 2.2, 2.4, [0, 1, 0], 8);
      for (let x = 4; x < LEN; x += 13.5)
        for (const s of [-1, 1]) spr([x, RY - 4.5, 0], [x, RY - 2, s * RZ], 1.2, 1.4, 1, 1.2, [1, 0, 0], 0);
    });
    b.colBox([LEN / 2, -2, 0], [LEN, 8, 21]);
    for (let i = 0; i < n; i++) {
      const x = 7 + i * pitch,
        k = [0.85, 0.4, 0.14, 0.04, 0][i];
      piece(x, k);
      use('alloy', () => {
        cradleArc(x + 3);
        cradleArc(x + SL - 3);
      });
      d1(() =>
        use('frame', () => {
          for (const d of [3, SL - 3])
            for (const s of [-1, 1]) {
              bm([x + d, RY - 1, s * 6], [x + d, -1.6, s * 6], 0.5, 0.7, [1, 0, 0]);
            }
        }),
      );
      //
      if (i < 3)
        for (const s of [-1, 1]) {
          const z = s * 11.5;
          use('pipe', () =>
            pipe(
              [
                [x - 1, -5, s * 10],
                [x - 1, 2.5, z],
                [x + SL + 1, 2.5, z],
                [x + SL + 1, -5, s * 10],
              ],
              0.32,
              12,
              1.2,
            ),
          );
          d1(() =>
            use('anod', () => {
              for (let j = 1; j < 7; j += lod + 1) rod([x + j * 2, 2.5, z], [x + j * 2, 1.6, s * 8.2], 0.16, 8);
            }),
          );
          d1(() =>
            use('frame', () => {
              for (let j = 0; j < 4; j++)
                bm([x + 1 + j * 4, -4.5, s * 10.6], [x + 1 + j * 4, 2.3, z], 0.25, 0.4, [1, 0, 0]);
            }),
          );
        }
    }
    //
    const gx = Math.min(LEN - 10, 7 + (n - 1) * pitch + SL / 2),
      GZ = 9;
    b.joint('gantry', [gx, RY, 0], [1, 0, 0], { type: 'slider', limits: [-24, 0] }, () => {
      use(
        'steel',
        () => {
          for (const s of [-1, 1]) {
            ib([gx - 4, RY + 0.6, s * RZ], [gx + 4, RY + 0.6, s * RZ], 1.0, 1.0);
            for (const d of [-1, 1])
              ib([gx + d * 3.2, RY + 1, s * RZ], [gx + d * 1.3, GZ, s * RZ], 0.8, 1.0, [0, 0, 1]);
            bm([gx - 2.2, 2.5, s * RZ], [gx + 2.2, 2.5, s * RZ], 0.5, 0.6);
            pg([gx - 2.2, GZ, s * RZ], [gx + 2.2, GZ, s * RZ], 1.2, 1.6);
          }
          for (const d of [-1, 1])
            pg([gx + d * 1.4, GZ, -RZ - 0.6], [gx + d * 1.4, GZ, RZ + 0.6], 0.9, 1.8, [0, 1, 0], 2);
        },
        { keep: true, name: 'gantry' },
      );
      use(
        'alloy',
        () => {
          ib([gx - 5, GZ + 1.4, 0], [gx + 5, GZ + 1.4, 0], 1.6, 1.0);
          bm([gx, GZ + 1.2, -2], [gx, GZ + 1.2, 2], 4.4, 0.6);
          for (const d of [-1, 1]) {
            for (const s of [-1, 1]) {
              rod([gx + d * 4.5, 2.2, s * 1.8], [gx + d * 4.5, 5.5, s * 1.8], 0.22, 10);
              rod([gx + d * 4.5, 5, s * 1.8], [gx + d * 4.5, GZ + 1, s * 1.8], 0.4, 12);
            }
            bm([gx + d * 4.5, GZ + 1.2, -2.3], [gx + d * 4.5, GZ + 1.2, 2.3], 0.8, 0.8);
            bm([gx + d * 4.5, 2.4, -2.3], [gx + d * 4.5, 2.4, 2.3], 1.0, 0.8);
            const m = LV(12, 6, 4);
            b.loft(
              range(m + 1).map((i) => {
                const u = -0.75 + (1.5 * i) / m;
                return [
                  sp(gx + d * 4.5 - 0.4, u, -4.4),
                  sp(gx + d * 4.5 + 0.4, u, -4.4),
                  sp(gx + d * 4.5 + 0.4, u, -3.6),
                  sp(gx + d * 4.5 - 0.4, u, -3.6),
                ];
              }),
            );
          }
          ib([gx - 4.5, 2.6, 0], [gx + 4.5, 2.6, 0], 0.8, 1);
        },
        { keep: true, name: 'gantry-hoist' },
      );
      b.colBox([gx, GZ, 0], [5, 2.5, 20]);
      for (const s of [-1, 1]) b.colBox([gx, 2, s * RZ], [6, 14, 1.2]);
      b.body('gantry', { mass: 50000, material: 'steel' });
    });
    b.zone('heat', [14, 0, 0], 30, 0.7);
    b.zone('soot', [20, 6, 0], 30, 0.5);
  });
  //
  X.tone(1, () =>
    use('steel', () => {
      spr([52, -14, 46], LP(4, -6, 0), 2.4, 3, 2, 2.4, [0, 1, 0], 3);
      spr([64, BED - 3, 54], LP(6, -7, 6), 2, 2.4, 1.8, 2, [0, 1, 0], 3);
      spr([50, SY + 3, SZ], LP(18, -7, -4), 2.2, 2.6, 1.8, 2, [0, 0, 1], 3);
      [34, 54, 74].forEach((t, i) => {
        const q = [mix(50, 56, 0.45 + i * 0.27), mix(SY, -20, 0.45 + i * 0.27), mix(SZ, -50, 0.45 + i * 0.27)];
        for (const s of [-5, 5]) if (s < 0 || i !== 1) spr(q, LP(t, -7, s), 1.8, 2, 1.4, 1.6, [0, 0, 1], s < 0 ? 4 : 0);
      });
    }),
  );
  //
  use('frame', () => {
    for (const x of [45, 51]) spr([x, -14, 53], LP(0, -4, x - 54), 1, 1.2, 1, 1.2, [0, 1, 0], 0);
  });
  //
  about(b, [30, -12, -50], [1, 0, 0], [0, 1, 0], () => {
    b.turn([1, 0, 0], 0.5);
    b.on([-6, 0, 0], [1, 0, 0], () => {
      use('steel', () => ribbed(b, 2.6, 0, 26, 4, 0.6, 28, 1));
      use('frame', () => {
        for (const y of [9, 17]) ring(2.5, 7.2, y, y + 0.8, 40, 0.15);
      });
    });
    for (let i = 0; i < 6; i++)
      b.with(() => {
        b.turn([1, 0, 0], (i / 6) * TAU);
        b.at([0, 12, 0], () => {
          piece(0, 0);
          use('frame', () => {
            for (const d of [3.4, 11.4]) {
              cradleArc(d, 0.7);
              spr([d, -3.2, 0], [d, -5.2, 0], 1.2, 1.2, 1.2, 1.2, [1, 0, 0], 0);
            }
          });
        });
      });
    b.colCapsule([2, 0, 0], [12, 0, 0], 13);
    b.socket('output', 'hold', [-6.5, 0, 0], [-1, 0, 0], [0, 1, 0], 8);
    b.zone('handling', [7, 0, 0], 30, 0.9);
  });
  use('steel', () => {
    spr([49, -12, -50], [56, -20, -50], 3, 3, 3.4, 3.6, [0, 1, 0], 0);
    spr([48, -12, -50], [54, -22, -30], 1.6, 2, 2, 2.2, [0, 1, 0], 4);
  });
  X.lamp([24, -9, -50], [-1, 0, 0], 0.3, [0.3, 1, 0.5]);
}

//
//
function radiators(X) {
  const { b, P, lod, M, use, d0, d1, bm, sp, ring, cyl, rod } = X;
  const L = clamp(P.radiator, 15, 32),
    w = 13;
  about(b, [-34, 0, -46], norm([0.55, 0.83, -0.1]), norm([-0.55, 0.4, -0.75]), () => {
    //
    b.on([-28, 0, 0], [1, 0, 0], () => use('steel', () => ribbed(b, 2.2, 0, 60, 5, 0.5, 24, 1)));
    use('pipe', () => rod([-26, -1.5, 3.2], [30, -1.5, 3.2], 0.45, 12));
    use('anod', () => rod([-26, 0, -3.2], [30, 0, -3.2], 0.45, 12));
    for (let i = 0; i < 4; i++) {
      const x = -20 + i * 15.5,
        ya = 7,
        yb = ya + L;
      b.at([x, 1.5, 0], () => {
        use('steel', () => cyl(2.2, 0, 2, 28, 0.2));
        use('bright', () => cyl(1.9, 2, 2.8, 28, 0.05));
        use('alloy', () => cyl(2.0, 2.8, 4, 28, 0.2));
      });
      use('steel', () => {
        for (const s of [-1, 1]) bm([x + s * 1, 5, 0], [x + s * w * 0.42, ya, 0], 0.6, 0.6, [0, 0, 1]);
        rod([x - w / 2, ya, 0], [x + w / 2, ya, 0], 0.5, 12);
        bm([x, 5, 0], [x, yb, 0], 0.6, 0.9, [0, 0, 1]);
      });
      const ns = lod === 2 ? 1 : 5;
      for (const hot of [true, false]) {
        if (ns === 1 && hot) continue;
        b.use('radiator', { ...M.rad[1], ...(hot ? { emit: [0.14, 0.025, 0.01], name: 'radiator-hot' } : {}) }, () => {
          for (let k = hot || ns === 1 ? 0 : 1; k < (hot ? 1 : ns); k++)
            bm([x, mix(ya, yb, k / ns) + 0.12, 0], [x, mix(ya, yb, (k + 1) / ns) - 0.12, 0], w, 0.3, [0, 0, 1]);
        });
      }
      d1(() =>
        use('frame', () => {
          for (let k = 1; k <= ns; k++) {
            const y = mix(ya, yb, k / ns);
            bm([x - w / 2, y, 0], [x + w / 2, y, 0], 0.45, 0.3);
          }
        }),
      );
      d0(() =>
        use('rad2', () => {
          for (let j = 1; j < 8; j++)
            if (j !== 4) {
              const xx = x - w / 2 + (j * w) / 8;
              bm([xx, ya, 0], [xx, yb, 0], 0.14, 0.44, [0, 0, 1]);
            }
        }),
      );
      b.colBox([x, (ya + yb) / 2, 0], [w, L, 1]);
      //
      use('steel', () => {
        bm([x, 3.5, -1.2], [x, 5, -4], 0.9, 0.9, [1, 0, 0]);
        rod([x, 5, -3.8], [x, ya + L * 0.55, -0.3], 0.35, 10);
      });
    }
    //
    use('steel', () => {
      sp([-26, -4.5, -1], [30, -4.5, -1], 1.6, 2, 1.2, 1.5, [0, 1, 0], 8);
      for (const x of [-24, -12, 2, 16, 28]) bm([x, -4.5, -1], [x, -1, 0], 1.2, 1.4, [1, 0, 0]);
      d1(() => {
        for (const x of [-24, 2, 16]) bm([x, -4.5, -1], [x + 12, -1, 0], 0.7, 0.8, [0, 0, 1]);
      });
    });
  });
  {
    const a = norm([0.55, 0.83, -0.1]),
      c = C.perp(a, [-0.55, 0.4, -0.75]),
      d = cross(a, c),
      Q = (i, j, k) => madd(madd(madd([-34, 0, -46], a, i), c, j), d, k);
    const knee = [-30, -6, -34];
    use('steel', () => {
      sp([-36, -9, -21], knee, 4.4, 4.8, 3.4, 3.8, [0, 1, 0], 5);
      sp(knee, Q(4, -4.5, -1), 3, 3.4, 2, 2.4, [0, 0, 1], 5);
      sp(knee, Q(26, -4.5, -1), 2.4, 2.8, 1.4, 1.6, [1, 0, 0], 6);
      sp([-50, -14, -24], Q(-24, -4.5, -1), 3, 3.4, 2, 2.2, [0, 1, 0], 5);
      sp([-52, -4, -26], Q(-6, -4.5, -1), 2.4, 2.8, 1.6, 1.8, [0, 1, 0], 5);
    });
    use('hull4', () => b.at(knee, () => X.cyl(3.6, -3, 3, 28, 1)));
    use('pipe', () => X.pipe([Q(10, -1.5, 3.2), Q(10, -7, 4.5), [-22, -2, -36], [-18, -3, -26]], 0.55, 14, 3));
    b.colCapsule([-36, -9, -21], Q(4, -4.5, -1), 2.5);
  }
}

//
function mounts(X) {
  const { b, use, d0, set, sp, ring, LV } = X;
  set('steel');
  const anchor = (c, top, main, k = 1) => {
    const dir = norm(sub(top, c)),
      L = dist(c, top);
    b.on(c, dir, () => {
      //
      use('alloy', () =>
        b.lathe(
          [
            [0, 0],
            [0.6 * k, 0.8],
            [1.6 * k, 3],
            [2.8 * k, 4],
            [2.8 * k, 7],
            [2.2 * k, 8],
            [0, 8],
          ],
          { n: 32, crease: 0.6 },
        ),
      );
      use('steel', () => {
        ring(2.6 * k, 3.4 * k, 5, 6.2, 32, 0.2);
        ring(1.5 * k, 2.4 * k, 3, 3.8, 24, 0.1);
      });
      use('frame', () =>
        b.radial(
          3,
          () => {
            sp([3 * k, 6.5, 0], [4.6 * k, 3, 0], 0.9 * k, 1.1 * k, 0.8 * k, 0.9 * k, [0, 0, 1], 0);
            sp([4.7 * k, 3.3, 0], [3 * k, 0.3, 0], 0.8 * k, 0.9 * k, 0.35 * k, 0.4 * k, [0, 0, 1], 0);
          },
          0.4,
        ),
      );
      d0(() => use('grip', () => X.bolts(2.5 * k, 7.9, 10, 0.18)));
      mast(b, [0, 7.5, 0], [0, L - 1, 0], 3.6 * k, 0.7 * k, c[2] < -60 ? 0 : c[0] > 0 ? 1 : 2);
      use('hull4', () => X.cyl(1.1 * k, 7.5, L - 1, 16, 0.05));
      if (main) {
        b.socket('mount', 'mount', [0, 0, 0], [0, -1, 0], [1, 0, 0], 8);
        b.zone('handling', [0, 4, 0], 20, 0.6);
      }
      b.colCapsule([0, 4, 0], [0, L, 0], 3.5);
    });
    //
    b.on(madd(top, dir, -8), dir, () =>
      use('steel', () =>
        b.lathe(
          [
            [0, 0],
            [2.8 * k, 0],
            [3.4 * k, 2],
            [4.6 * k, 5],
            [4.6 * k, 9],
            [0, 9],
          ],
          { n: 32, crease: 0.6 },
        ),
      ),
    );
  };
  anchor([-55, -37, 4], [-46, SY, SZ - 1], 0);
  anchor([2, -32, -69], [-6, -4, -28], 1, 1.3);
  anchor([2, -39, 2], [14, SY, SZ], 0);
  anchor([60, -36, 4], [51, SY, SZ - 1], 0);
  anchor([56, -27, -71], [56, -20, -49], 0, 1.1);
}

//
//
function crew(X) {
  const { b, P, lod, use, d0, bm, sp } = X;
  if (lod === 2) return;
  //
  const rail = (a, c, up) =>
    use(
      'crew',
      () => {
        const L = dist(a, c),
          h = 0.22,
          n = Math.max(1, Math.round(L / (lod ? 6 : 2.4)));
        const A = madd(a, up, h),
          B = madd(c, up, h);
        bm(A, B, 0.09, 0.09, up);
        for (let i = 0; i <= n; i++) {
          const p = mix(a, c, i / n);
          bm(madd(p, up, -0.2), madd(p, up, h), 0.08, 0.08, sub(c, a));
        }
      },
      { keep: true },
    );
  //
  const on = (p, along, out, fn) => about(b, p, along, cross(out, along), fn);
  const hatch = (x = 0, y = 0) =>
    b.on([x, y, 0.05], [0, 0, 1], () => b.hatch(1, 2, { finish: 'steel', door: 'paint-grey' }), [0, 1, 0]);
  const panels = (x, y, nx, ny, w = 0.9, h = 1.2) =>
    d0(() => {
      use('dark', () => bm([x - 0.1, y, 0.02], [x + nx * (w + 0.2), y, 0.02], 0.08, ny * (h + 0.2) + 0.1, [0, 1, 0]));
      use('svc', () => {
        for (let i = 0; i < nx; i++)
          for (let j = 0; j < ny; j++) {
            const yy = y + (j - (ny - 1) / 2) * (h + 0.2),
              xx = x + 0.05 + i * (w + 0.2);
            bm([xx, yy, 0.08], [xx + w, yy, 0.08], 0.1, h, [0, 1, 0]);
          }
      });
    });
  const ports = (x, y, n) => {
    for (let i = 0; i < n; i++)
      b.on(
        [x + i * 1.5, y, 0.05],
        [0, 0, 1],
        () => {
          b.mat('steel', { name: 'porthole-frame' });
          b.lathe(
            [
              [0.3, -0.2],
              [0.46, -0.2],
              [0.46, 0.1],
              [0.32, 0.14],
              [0.3, 0.05],
              [0.3, -0.2],
            ],
            { n: 16, crease: 0.7 },
          );
          b.glass(i === 1 ? 1.6 : 0.5);
          b.def = { ...b.def, keep: true };
          b.lathe(
            [
              [0.31, 0],
              [0.31, 0.04],
              [0, 0.06],
            ],
            { n: 16 },
          );
        },
        [0, 1, 0],
      );
  };
  const locker = (p, along, out, L, H, D, fn) =>
    on(p, along, out, () => {
      use('steel', () => sp([-L / 2, 0, -D / 2], [L / 2, 0, -D / 2], D, H, D, H, [0, 1, 0], 0));
      fn(L, H);
    });
  //
  const xr = X.breech + 8,
    b0 = xr - 11;
  rail([b0, BED - 0.6, Z0 + 7.05], [-13.5, BED - 0.6, Z0 + 7.05], [0, 0, 1]);
  rail([xr - 7.5, BED + 0.2, Z0 + 7.1], [xr - 6.8, -9, Z0 + 8.3], [0, 0, 1]);
  locker([xr - 3, BED - 2.6, Z0 + 9.6], [1, 0, 0], [0, 0, 1], 7, 3.4, 2.6, () => {
    hatch(-1.8);
    panels(-0.4, 0, 3, 2, 0.9, 1.0);
    rail([-3.2, -1.45, 0], [3.2, -1.45, 0], [0, 0, 1]);
  });
  locker([-21, BED - 2.2, Z0 + 8.2], [1, 0, 0], [0, 0, 1], 3.2, 2.2, 1.4, () => panels(-1.1, 0, 2, 1, 1.0, 1.4));
  on([xr - 4, -3, Z0 + 11.55], [1, 0, 0], norm([0, -0.26, 0.97]), () => panels(-1.5, 0, 3, 1, 0.8, 1.1));
  //
  rail([47, BED - 0.6, Z0 + 7.45], [70, BED - 0.6, Z0 + 7.45], [0, 0, 1]);
  rail([64.2, BED, Z0 + 7.6], [61.3, -9.5, Z0 + 8.8], [0, 0, 1]);
  locker([67.5, BED - 1.2, Z0 + 9.8], [1, 0, 0], [0, 0, 1], 6.4, 3.4, 2.6, () => {
    hatch(1.7);
    panels(-2.6, 0, 3, 2, 0.8, 1.0);
    rail([-3, 1.45, 0], [3, 1.45, 0], [0, 0, 1]);
  });
  use('steel', () => {
    for (const x of [66, 69.5]) bm([x, BED - 0.6, Z0 + 7], [x, BED - 0.6, Z0 + 8], 0.5, 0.6);
  });
  //
  locker([-11.5, BED - 2.6, Z0 + 8.6], [1, 0, 0], [0, 0, 1], 3.4, 2.0, 1.6, () => panels(-1.3, 0, 3, 1, 0.75, 1.2));
  rail([47, BED + 0.6, Z0 + 8.2], [56, BED + 0.6, Z0 + 8.2], [0, 0, 1]);
  use('steel', () => {
    for (const x of [47, 50, 56]) bm([x, BED - 0.5, Z0 + 7], [x, BED + 0.6, Z0 + 8.1], 0.2, 0.2, [1, 0, 0]);
  });
  locker([53, BED - 2.4, Z0 + 9.0], [1, 0, 0], [0, 0, 1], 5, 2.8, 2.0, () => {
    hatch(1.3, 0);
    panels(-2.0, 0, 2, 2, 0.8, 0.8);
  });
  //
  const SP = (x, a, g = 0) => [x, SY + (6.5 + g) * Math.sin(a), SZ + (6.5 + g) * Math.cos(a)],
    SN = (a) => [0, Math.sin(a), Math.cos(a)];
  locker(SP(-14, 0.45, 1.5), [1, 0, 0], SN(0.45), 12, 3.2, 3, () => {
    hatch(-4);
    ports(-1.5, 0.4, 3);
    panels(2.8, -0.2, 2, 1, 0.9, 1.1);
    rail([-5.6, -1.3, 0], [5.6, -1.3, 0], [0, 0, 1]);
  });
  locker(SP(24, Math.PI - 0.15, 1.3), [-1, 0, 0], SN(Math.PI - 0.15), 12, 3.2, 3, () => {
    hatch(-4);
    ports(-1, 0.3, 4);
    rail([-5.6, -1.3, 0], [5.6, -1.3, 0], [0, 0, 1]);
  });
  //
  const fr = clamp(P.furnace, 11, 15),
    dd = norm([0.42, 0.9, -0.1]),
    base = madd([-73 + fr + 2.2, -2, 34 - 35.5], dd, fr - 2);
  const out = C.perp(dd, [-0.6, 0, 0.8]),
    side = cross(dd, out);
  locker(madd(madd(base, dd, 13), out, 5.6), side, out, 7.5, 8, 2.4, () => {
    hatch(-1.2, -1.5);
    ports(-0.2, 2.2, 2);
    panels(0.8, -1.6, 2, 1, 0.8, 1.1);
    rail([-3, -3.6, 0], [-3, 3.6, 0], [0, 0, 1]);
  });
  rail(madd(madd(base, dd, 6.2), out, 4.62), madd(madd(base, dd, 9), out, 4.62), out);
}

//
function melt(X) {
  const { b, lod, LV, ax } = X;
  b.use(
    'furnace-alloy',
    { role: 'melt', emit: [2.8, 1.05, 0.26], name: 'melt-column', keep: true, age: 0, areal: 300 },
    () =>
      ax(XA, () => {
        const n = LV(48, 20, 6),
          pr = [
            [0, -3],
            [RC * 0.8, -3],
          ];
        for (let i = 0; i <= n; i++) {
          const x = mix(-2.5, POOL - 0.2, i / n);
          pr.push([
            RC * (x < 0 ? mix(0.9, 1, smooth(-2.5, 2, x)) : mix(1, 0.94, smooth(4, 22, x)) + 0.35 * smooth(26, 30, x)),
            x,
          ]);
        }
        pr.push([0, POOL - 0.1]);
        b.lathe(pr, {
          n: 48,
          crease: 1.3,
          warp: (r, y, a) => {
            const k = 1 + 0.03 * Math.sin(3 * a + y * 0.5) + 0.02 * Math.sin(y * 1.3 + 2 * a);
            return [r * k * Math.cos(a), y, -r * k * Math.sin(a)];
          },
        });
      }),
  );
  b.socket('melt-a', 'melt', [XA, 0, Z0], [1, 0, 0], [0, 1, 0], RC);
  b.socket('melt', 'melt', [14, 0, Z0], [0, 0, 1], [0, 1, 0], RC);
  for (const x of [4, 14, 24]) b.light([x, 0, Z0], [100, 42, 13], 45, 4);
  b.zone('heat', [-6, 0, Z0], 32, 0.9);
  b.zone('heat', [14, 0, 45], 40, 0.5);
  b.zone('soot', [14, 8, 45], 55, 0.7);
  b.zone('slag', [-2, -6, Z0], 16, 0.7);
}
