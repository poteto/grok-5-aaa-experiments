import { add, sub, madd, norm, mix, clamp, smooth, X, Y, Z, TAU, rrect, fillet } from './kit.js';
import { CHEST, CHEST_SIDE, creasesOf } from './form.js';
import { wells } from './wear.js';
const frontC = creasesOf(CHEST),
  sideC = creasesOf(CHEST_SIDE);
const rbox = (x, y, hx, hy, r = 0) => {
  const a = Math.abs(x) - hx + r,
    b = Math.abs(y) - hy + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
};

const D = 0.13;
const COVERS = {
  left: ['cloth', [-0.045, 0.026, D / 2], [0.1, 0.162, D], ['-z', '+x']],
  right: ['cloth3', [0.05, 0.031, D / 2 + 0.004], [0.095, 0.152, D + 0.008], ['-z', '-x']],
  side: ['cloth2', [-0.125, -0.045, D / 2 - 0.005], [0.07, 0.13, D - 0.01], ['-z', '+x']],
  low: ['cloth2', [0.0, -0.085, D / 2 - 0.022], [0.2, 0.05, D - 0.044], ['-z', '+y']],
  dial: ['cloth', [0.124, -0.035, D / 2 - 0.005], [0.094, 0.13, D - 0.01], ['-z', '-x']],
};

const WELL = {
  dial: { f: '+z', at: [0.124, -0.032], h: [0.032, 0.04], d: 0.012, r: 0.014 },
  sw: { f: '+z', at: [-0.125, -0.012], h: [0.019, 0.015], d: 0.014, r: 0.005 },
  sw2: { f: '+y', at: [-0.126, 0.07], h: [0.019, 0.021], d: 0.014, r: 0.005 },
};
const faceZ = (C) => C[1][2] + C[2][2] / 2,
  faceY = (C) => C[1][1] + C[2][1] / 2;
const wellBox = (W, C) =>
  W.f === '+z'
    ? {
        c: [W.at[0], W.at[1], faceZ(C) - W.d / 2],
        h: [W.h[0], W.h[1], W.d / 2 + 0.001],
        n: Z,
        d: W.d,
        o: [W.at[0], W.at[1], faceZ(C)],
      }
    : {
        c: [W.at[0], faceY(C) - W.d / 2, W.at[1]],
        h: [W.h[0], W.d / 2 + 0.001, W.h[1]],
        n: Y,
        d: W.d,
        o: [W.at[0], faceY(C), W.at[1]],
      };
const DECK = { c: [0, 0.113, 0.05], s: [0.19, 0.014, 0.07] };
const DECKW = [
  { at: [0.05, 0.062], h: [0.039, 0.014] },
  { at: [0.05, 0.032], h: [0.016, 0.0135] },
];
wells([
  ...[
    [WELL.dial, COVERS.dial],
    [WELL.sw, COVERS.side],
    [WELL.sw2, COVERS.side],
  ].map(([W, C]) => {
    const b = wellBox(W, C);
    return { c: b.o, h: b.h, n: b.n, d: b.d };
  }),
  { c: [-0.005, -0.085, 0.13], h: [0.084, 0.028, 0.05], n: Z, d: 0.04, k: 0.6 },
  ...DECKW.map((W) => ({
    c: [W.at[0], DECK.c[1] + DECK.s[1] / 2, W.at[1]],
    h: [W.h[0], 0.012, W.h[1]],
    n: Y,
    d: 0.008,
  })),
]);
/*                                                       */
function cuts(L, step, extra = []) {
  const n = Math.max(1, Math.round((2 * L) / step)),
    out = [];
  for (let i = 0; i <= n; i++) out.push(-L + (2 * L * i) / n);
  const ex = extra.filter((v) => Math.abs(v) < L - 1e-4).sort((a, b) => a - b);
  const keep = out.filter(
    (v, i) => i === 0 || i === n || !ex.some((e) => Math.abs(e - v) < Math.min(step * 0.4, 0.003)),
  );
  const all = [...keep, ...ex].sort((a, b) => a - b),
    res = [all[0]];
  for (const v of all) if (v - res[res.length - 1] > 3e-4) res.push(v);
  return res;
}
/*                                                                          */
function cover(k, [m, c, s, hide], W = []) {
  const h = s.map((v) => v / 2),
    r = 0.008,
    inner = h.map((v) => v - r),
    fine = !!k.dense;
  const e = fine ? 3 : k.fine ? 2 : 1,
    wall = 0.0015;
  for (let ax = 0; ax < 3; ax++)
    for (const sg of [1, -1]) {
      const key = (sg > 0 ? '+' : '-') + 'xyz'[ax],
        [ia, ib] = [0, 1, 2].filter((i) => i !== ax);
      const n0 = [0, 0, 0];
      n0[ax] = sg;
      const hidden = hide.includes(key),
        seen = fine && !hidden && k.seen(n0);
      const step = hidden ? 1 : seen ? 0.006 / k.q : k.fine ? 0.022 : 0.05;
      const P = W.filter((w) => w.f === key).map((w) => ({ ...w, l: [w.at[0] - c[ia], w.at[1] - c[ib]] }));
      const axis = (A, q) => {
        const ex = [];
        for (const w of P)
          for (const g of [-1, 1]) {
            const ed = w.l[q] + g * w.h[q];
            ex.push(ed + g * 0.0004, ed - g * wall, ed - g * w.r * 0.45, ed - g * w.r);
          }
        const L = inner[A],
          out = [];
        for (let i = e; i >= 1; i--) out.push(-L - r * Math.tan(((i / e) * Math.PI) / 4));
        out.push(...cuts(L, step, ex));
        for (let i = 1; i <= e; i++) out.push(L + r * Math.tan(((i / e) * Math.PI) / 4));
        return out;
      };
      const A = axis(ia, 0),
        B = axis(ib, 1);
      k.mesh(
        m,
        A.length - 1,
        B.length - 1,
        (i, j, o) => {
          const q = [0, 0, 0];
          q[ax] = sg * h[ax];
          q[ia] = A[i];
          q[ib] = B[j];
          const kk = q.map((v, t) => clamp(v, -inner[t], inner[t])),
            n = norm(sub(q, kk));
          let p = add(c, madd(kk, n, r)),
            sd = Math.min(h[ia] - Math.abs(A[i]), h[ib] - Math.abs(B[j])) - 0.01,
            dep = 0,
            near = 1;
          for (const w of P) {
            const dd = rbox(A[i] - w.l[0], B[j] - w.l[1], w.h[0], w.h[1], w.r);
            dep = Math.max(dep, w.d * clamp(-dd / wall));
            near = Math.min(near, dd);
          }
          let rel = 0;
          if (!hidden && k.mid) {
            const flat = smooth(0.8, 1, Math.abs(n[ax])) * smooth(0.008, 0.016, near),
              wd = seen ? 1.3 : 2.5,
              amp = fine ? k.amp : 0.7;
            if (key === '+z') rel = frontC(p[0], p[1], wd) * flat * amp;
            else if (ax === 0) rel = sideC(p[2], p[1], wd) * flat * amp;
          }
          p = madd(p, n, rel - dep);
          o.p = p;
          o.u = A[i] + c[ia];
          o.v = B[j] + c[ib];
          o.e = Math.max(0, Math.min(sd, near - 0.008)) + 0.004;
        },
        { away: c, crease: P.length ? 0.7 : undefined },
      );
    }
}
/*                                                                                             */
function outline(w, h, r, nc, step) {
  const O = [],
    C4 = [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ];
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4);
  for (let q = 0; q < 4; q++) {
    const cx = C4[q][0] * (w / 2 - r),
      cy = C4[q][1] * (h / 2 - r);
    for (let i = 0; i < nc; i++) {
      const a = ((q + i / nc) * Math.PI) / 2;
      O.push([cx + r * Math.cos(a), cy + r * Math.sin(a), Math.cos(a), Math.sin(a)]);
    }
    const a = ((q + 1) * Math.PI) / 2,
      nx = Math.round(Math.cos(a)),
      ny = Math.round(Math.sin(a)),
      N = C4[(q + 1) % 4];
    const p0 = [cx + r * nx, cy + r * ny],
      p1 = [N[0] * (w / 2 - r) + r * nx, N[1] * (h / 2 - r) + r * ny];
    const m = Math.max(1, Math.round(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / step));
    for (let i = 0; i < m; i++) O.push([mix(p0[0], p1[0], i / m), mix(p0[1], p1[1], i / m), nx, ny]);
  }
  const U = [0];
  for (let i = 1; i <= O.length; i++) {
    const a = O[i - 1],
      b = O[i % O.length];
    U.push(U[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return { O, U };
}
/* 
                                                                                                                     
                                           
 */
function bindLoop(k, w, h, r, bw = 0.008, t = 0.002, drop = 0.008, fine = !!k.dense) {
  const { O, U } = outline(w, h, Math.max(r, 0.003), fine ? 4 : 2, 1);
  const prof = fine
    ? [
        [0.001, -drop],
        [0.001, t - 0.0012],
        [0.0004, t - 0.0003],
        [-0.0008, t],
        [-bw + 0.005, t],
        [-bw + 0.004, t - 0.0006],
        [-bw + 0.003, t],
        [-bw + 0.0008, t],
        [-bw, t - 0.0008],
        [-bw - 0.0004, -0.001],
      ]
    : [
        [0.0012, -drop],
        [0.0012, t],
        [-bw, t],
        [-bw, -0.001],
      ];
  k.mesh(
    'bind',
    O.length,
    prof.length - 1,
    (i, j, o, ii) => {
      const q = O[i],
        [g, z] = prof[j];
      o.p = [q[0] + q[2] * g, q[1] + q[3] * g, z];
      o.u = U[ii];
      o.v = j === 0 ? 0 : Math.max(0, -g) + 0.001;
      o.e = Math.max(0, bw + g);
    },
    { wrap: true, away: [0, 0, -0.05], crease: 0.7 },
  );
}
/*                                                             */
function bindWell(k, w, h, r, bw = 0.008, t = 0.0025, fine = !!k.dense) {
  const { O, U } = outline(w, h, r, fine ? 4 : 2, 1);
  const prof = fine
    ? [
        [-0.0018, -0.006],
        [-0.0018, t - 0.0012],
        [-0.0012, t - 0.0003],
        [0, t],
        [bw - 0.0008, t],
        [bw, t - 0.0008],
        [bw + 0.0004, -0.001],
      ]
    : [
        [-0.0018, -0.006],
        [-0.0018, t],
        [bw, t],
        [bw, -0.001],
      ];
  k.mesh(
    'bind',
    O.length,
    prof.length - 1,
    (i, j, o, ii) => {
      const q = O[i],
        [g, z] = prof[j];
      o.p = [q[0] + q[2] * g, q[1] + q[3] * g, z];
      o.u = U[ii];
      o.v = Math.max(0, g);
      o.e = Math.max(0, bw - g);
    },
    { wrap: true, sign: -1, crease: 0.7 },
  );
}
/*                                                */
function panel(k, m, c, w, h, t = 0.003) {
  const fine = !!k.dense && k.seen(Z);
  k.at(c, () => {
    const { O, U } = outline(w, h, 0.005, fine ? 3 : 1, 1);
    const prof = fine
      ? [
          [0, -0.002],
          [0, t - 0.001],
          [-0.0008, t],
          [-0.006, t],
        ]
      : [
          [0, -0.002],
          [-0.0005, t],
        ];
    k.mesh(
      m,
      O.length,
      prof.length - 1,
      (i, j, s, ii) => {
        const q = O[i],
          [g, z] = prof[j];
        s.p = [q[0] + q[2] * g, q[1] + q[3] * g, z];
        s.u = U[ii];
        s.v = -g;
        s.e = Math.max(0, -g);
      },
      { wrap: true, away: [0, 0, -0.05], crease: 0.7 },
    );
    const g = prof[prof.length - 1][0];
    k.m(m);
    k.b._part(2, [0, 0]);
    k.b.cap(
      O.map((q) => [q[0] + q[2] * g, q[1] + q[3] * g, t]),
      Z,
      true,
      { edge: 0.03 },
    );
  });
  return c[2] + t;
}
function pile(k, c, w, h) {
  k.plain(() =>
    k.ext(
      'velcro',
      rrect(w, h, 0.0015, 1).map(([x, y]) => [x + c[0], y + c[1]]),
      c[2] - 0.0005,
      c[2] + 0.0015,
      0,
    ),
  );
}
/*                                               */
const inWell = (k, W, C, fn) => {
  const b = wellBox(W, C);
  return k.face(b.o, b.n, fn, W.f === '+z' ? Y : [0, 0, -1]);
};
export function controlModule(k, { w, h, d }) {
  const y0 = -h / 2,
    zf = d,
    fine = !!k.dense;
  const on = (n, fn) => (!fine || k.seen(n) ? fn(fine) : k.plain(() => fn(false)));
  const turn = (m, P, n, o) => {
    k.m(m);
    k.b.lathe(P, { n, crease: 0.5, ...o });
  };
  const block = (hi, m, c, s, r, P) => (hi ? k.block(m, c, s, r, P) : k.box(m, c, s, r));
  k.plain(() =>
    k.side(
      'clothG',
      k.poly(
        [
          [0.004, y0 + 0.016],
          [d - 0.05, y0 + 0.016],
          [d - 0.05, y0 + 0.05],
          [d - 0.03, y0 + 0.06],
          [d - 0.03, 0.06],
          [d - 0.06, 0.096],
          [0.004, 0.096],
        ],
        0.012,
      ),
      -w / 2 + 0.06,
      w / 2 - 0.06,
      0.01,
    ),
  );
  cover(k, COVERS.left);
  cover(k, COVERS.right);
  cover(k, COVERS.side, [WELL.sw, WELL.sw2]);
  cover(k, COVERS.low);
  cover(k, COVERS.dial, [WELL.dial]);
  for (const key of ['left', 'right', 'side', 'dial']) {
    const C = COVERS[key];
    k.at([C[1][0], C[1][1], faceZ(C) - 0.0015], () =>
      bindLoop(k, C[2][0] - 0.002, C[2][1] - 0.002, 0.008, 0.008, 0.0028, 0.012, fine && k.seen(Z)),
    );
  }
  for (const [key, W] of [
    ['dial', WELL.dial],
    ['side', WELL.sw],
    ['side', WELL.sw2],
  ])
    inWell(k, W, COVERS[key], () => bindWell(k, W.h[0] * 2, W.h[1] * 2, W.r, 0.007, 0.0022, fine && k.seen(Z)));
  {
    const z = panel(k, 'flap', [-0.045, 0.008, zf], 0.076, 0.076, 0.0025);
    k.decal('emblem', [-0.045, 0.008, z], Z, 0.064, 0.064);
    const z2 = panel(k, 'flap', [-0.045, 0.074, zf], 0.072, 0.034, 0.0025);
    k.decal('tag', [-0.045, 0.074, z2], Z, 0.06, 0.022);
  }
  for (const y of [0.064, 0.0]) {
    const z = panel(k, 'flap', [0.05, y, zf + 0.008], 0.072, 0.06, 0.003),
      e0 = y > 0.05 ? -0.005 : 0.005;
    for (const e of [-1, 0, 1]) pile(k, [0.05 + e * 0.019, y + e0, z], 0.012, 0.03);
    pile(k, [0.05, y + (y > 0.05 ? 0.018 : -0.018), z], 0.05, 0.007);
  }
  const X13 = k.x13;
  inWell(k, WELL.dial, COVERS.dial, () => {
    const z = -WELL.dial.d;
    if (X13) {
      k.decal('dial', [0, 0, z + 0.0004], Z, 0.062, 0.076);
      return;
    }
    k.decal('dial', [0, 0, z + 0.0004], Z, 0.062, 0.076);
    on(Z, (hi) =>
      k.on(
        [0, 0, z],
        Z,
        () => {
          const n = hi ? 40 : k.n(24, 12);
          turn(
            'gun',
            [
              [0.027, -0.002],
              [0.027, 0.002],
              [0, 0.002],
            ],
            n,
          );
          if (hi) {
            turn(
              'steel',
              [
                [0.0295, 0],
                [0.0295, 0.004],
                [0.028, 0.0062],
                [0.0255, 0.0062],
                [0.0242, 0.005],
                [0.0236, 0.001],
              ],
              n,
            );
            turn(
              'aluS',
              [
                [0.0238, 0],
                [0.0238, 0.0035],
                [0.0225, 0.0042],
                [0.018, 0.0042],
                [0.017, 0.003],
                [0.014, 0.003],
                [0.013, 0.0045],
                [0, 0.005],
              ],
              n,
            );
            turn(
              'satin',
              [
                [0.009, 0.004],
                [0.009, 0.007],
                [0.0075, 0.008],
                [0.0075, 0.016],
                [0.0065, 0.0175],
                [0.0035, 0.0175],
                [0.003, 0.0165],
                [0, 0.0165],
              ],
              20,
            );
            k.radial(
              3,
              () => {
                const S = fillet(
                  [
                    [0.004, -0.0042],
                    [0.02, -0.0026],
                    [0.0232, -0.0018],
                    [0.0232, 0.0018],
                    [0.02, 0.0026],
                    [0.004, 0.0042],
                  ],
                  0.0012,
                  2,
                  true,
                );
                k.plan('satin', S, 0.006, 0.015, 0.0012);
                k.box('gun', [0.014, 0.0151, 0], [0.009, 0.0006, 0.002], 0);
              },
              0.4,
            );
          } else {
            k.ring('steel', 0.024, 0.029, 0, 0.006, 24);
            k.cyl('aluS', 0.022, 0, 0.004, 20, 0);
            k.cyl('satin', 0.008, 0.004, 0.017, 12);
            k.radial(3, () => k.box('satin', [0.012, 0.0105, 0], [0.022, 0.009, 0.006], 0.002), 0.4);
          }
        },
        Y,
      ),
    );
  });
  k.point('dial', [0.122, -0.03, zf + 0.012], Z, Y);
  const floor = (W, m = 'gun') =>
    k.plain(() => k.ext(m, rrect(W.h[0] * 2 - 0.002, W.h[1] * 2 - 0.002, W.r, 2), -W.d - 0.001, -W.d + 0.0015, 0));
  if (!X13)
    inWell(k, WELL.sw, COVERS.side, () =>
      on(Z, (hi) => {
        floor(WELL.sw);
        for (const x of [-0.0095, 0.0095]) k.toggle([x, 0, -WELL.sw.d + 0.0015], Z, 0.7, Y, true);
      }),
    );
  if (!X13)
    inWell(k, WELL.sw2, COVERS.side, () =>
      on(Z, (hi) => {
        floor(WELL.sw2);
        k.knob('knurl', [0, 0, -WELL.sw2.d + 0.0015], Z, 0.011, 0.02);
      }),
    );
  if (!X13)
    k.at([-0.01, -0.085, d - 0.04], () =>
      on(Z, (hi) => {
        block(hi, 'anod', [0, 0, 0.002], [0.17, 0.045, 0.006], 0.0015, [
          { f: '+z', at: [0.042, 0.011], half: [0.028, 0.006], r: 0.003, d: 0.002 },
        ]);
        block(
          hi,
          'alu',
          [-0.055, 0, 0.012],
          [0.05, 0.045, 0.016],
          0.003,
          [-1, 1].map((s) => ({ f: '+z', at: [s * 0.0155, 0], half: [0.0045, 0.014], r: 0.003, d: 0.004 })),
        );
        block(hi, 'aluS', [0.03, -0.008, 0.012], [0.11, 0.016, 0.016], 0.0025, [
          { f: '+z', at: [0, 0], half: [0.048, 0.0035], r: 0.003, d: 0.004 },
        ]);
        block(
          hi,
          'steel',
          [0.07, -0.008, 0.034],
          [0.022, 0.018, 0.018],
          0.0025,
          [-0.004, 0.004].map((x) => ({ f: '+z', at: [x, 0], half: [0.0018, 0.005], r: 0.0015, d: 0.002 })),
        );
        k.bar('alu', [-0.02, -0.008, 0.024], [0.075, -0.008, 0.03], 0.012, 0.009, Y);
        if (hi) {
          for (const [x, y] of [
            [-0.022, 0.015],
            [-0.022, -0.018],
            [0.081, 0.011],
          ])
            k.screw([x, y, 0.005], Z, 0.0026, 'steel');
          k.on([-0.055, -0.02, 0.024], Y, () =>
            turn(
              'steel',
              [
                [0, 0],
                [0.0085, 0],
                [0.0085, 0.006],
                [0.007, 0.007],
                [0.007, 0.016],
                [0.0085, 0.017],
                [0.0085, 0.023],
                [0.007, 0.024],
                [0.007, 0.033],
                [0.0085, 0.034],
                [0.0085, 0.04],
                [0, 0.04],
              ],
              16,
            ),
          );
          k.on([-0.018, -0.008, 0.019], Z, () =>
            turn(
              'alu',
              [
                [0.009, 0],
                [0.009, 0.009],
                [0.008, 0.0105],
                [0, 0.0105],
              ],
              16,
            ),
          );
          k.screw([-0.018, -0.008, 0.0295], Z, 0.0035, 'steel');
          k.on([0.0, 0.0, 0.014], Y, () => {
            k.hex('steel', 0.0095, 0, 0.005);
            k.knurled('knurl', 0.01, 0.005, 0.022);
            turn(
              'steel',
              [
                [0.006, 0.0215],
                [0.006, 0.0235],
                [0.005, 0.0245],
                [0, 0.0245],
              ],
              14,
            );
          });
        } else {
          k.post('steel', [-0.055, -0.02, 0.024], Y, 0.008, 0.04, 12);
          k.post('knurl', [0.0, 0.004, 0.014], Y, 0.01, 0.018, 12);
        }
      }),
    );
  k.point('o2Lever', [0.06, -0.093, d + 0.005], Z, Y);
  {
    const top = DECK.c[1] + DECK.s[1] / 2,
      dep = 0.008;
    const plate = (c, s) => k.plain(() => k.box('aluS', c, s, 0.0015));
    const [cx, cy, cz] = DECK.c,
      [sx, sy, sz] = DECK.s,
      x0 = cx - sx / 2,
      x1 = cx + sx / 2,
      z0 = cz - sz / 2,
      z1 = cz + sz / 2;
    const slab = (a, b, c0, c1) => plate([(a + b) / 2, cy, (c0 + c1) / 2], [b - a, sy, c1 - c0]);
    const [A, B] = DECKW,
      ax0 = A.at[0] - A.h[0],
      ax1 = A.at[0] + A.h[0],
      az0 = A.at[1] - A.h[1],
      az1 = A.at[1] + A.h[1];
    const bx0 = B.at[0] - B.h[0],
      bx1 = B.at[0] + B.h[0],
      bz0 = B.at[1] - B.h[1];
    slab(x0, ax0, z0, z1);
    slab(ax1, x1, z0, z1);
    slab(ax0, ax1, az1, z1);
    slab(ax0, bx0, z0, az0);
    slab(bx1, ax1, z0, az0);
    slab(bx0, bx1, z0, bz0);
    k.plain(() => k.box('gun', [(ax0 + ax1) / 2, top - dep - 0.002, (z0 + z1) / 2], [ax1 - ax0, 0.004, sz - 0.002], 0));
    k.plain(() => k.box('black', [-0.04, top + 0.001, 0.05], [0.09, 0.004, 0.03], 0.001));
    k.quad('screen', [-0.04, top + 0.0035, 0.05], Y, 0.08, 0.018, Z);
    k.point('display', [-0.04, 0.122, 0.05], Y, Z);
    on(Y, (hi) => {
      if (hi) {
        k.screws([cx, top, cz], Y, X, Z, 0.091, 0.031, 0.0022, 'steel');
        k.basis([-0.04, top, 0.05], X, [0, 0, -1], Y, () => {
          k.m('black');
          k.b.hoop(rrect(0.092, 0.032, 0.004, 3), rrect(0.082, 0.02, 0.002, 3), 0.002, 0.0055);
        });
      }
      if (X13) return;
      for (let i = 0; i < 3; i++) k.toggle([0.025 + i * 0.025, top - dep, 0.062], Y, 0.75, Z, true);
      k.knob('knurl', [0.05, top - dep, 0.032], Y, 0.011, 0.022);
    });
  }
  k.on([w / 2 - 0.002, -0.03, d * 0.5], [1, 0.25, 0], () => k.point('gauge', [0, 0.02, 0], Y, Z));
  k.on([w / 2 + 0.006, -0.03, d * 0.5], [1, 0.25, 0], () => {
    on(Y, (hi) => {
      const n = hi ? 36 : k.n(20, 12);
      if (hi) {
        turn(
          'alu',
          [
            [0.026, -0.005],
            [0.026, 0.006],
            [0.0245, 0.0075],
            [0.0245, 0.011],
            [0.026, 0.0125],
            [0.026, 0.016],
            [0, 0.016],
          ],
          n,
        );
        turn(
          'steel',
          [
            [0.0262, 0.016],
            [0.0262, 0.0185],
            [0.025, 0.0202],
            [0.0225, 0.0202],
            [0.0212, 0.019],
            [0.021, 0.016],
          ],
          n,
        );
      } else {
        k.cyl('alu', 0.026, -0.005, 0.016, 20);
        k.ring('steel', 0.021, 0.026, 0.016, 0.02, 20);
      }
    });
    k.decal('gauge', [0, 0.017, 0], Y, 0.043, 0.043, Z, 'decalH');
  });
  k.at([-0.05, y0, d * 0.45], () =>
    k.on([0, 0, 0], [0, -1, 0], () => {
      on(Y, (hi) => {
        if (hi) {
          turn(
            'alu',
            [
              [0.034, -0.005],
              [0.034, 0.004],
              [0.032, 0.005],
              [0.032, 0.008],
              [0.0335, 0.009],
              [0.0325, 0.012],
              [0, 0.012],
            ],
            28,
          );
          k.knurled('knurl', 0.03, 0.012, 0.026, { pitch: 0.008 });
          turn(
            'shellG',
            [
              [0.026, 0.026],
              [0.026, 0.0285],
              [0.0245, 0.03],
              [0.016, 0.03],
              [0.015, 0.029],
              [0, 0.029],
            ],
            28,
          );
        } else {
          k.cyl('alu', 0.034, -0.005, 0.012, 24);
          k.cyl('knurl', 0.03, 0.012, 0.026, 24);
          k.cyl('shellG', 0.026, 0.026, 0.03, 20);
        }
      });
      k.point('umbilical', [0, 0.03, 0], Y, Z, { r: 0.034 });
    }),
  );
  if (X13) X13();
  k.point('mount', [0, 0, 0], [0, 0, -1], Y);
  k.point('front', [0, 0, zf + 0.01], Z, Y);
}
