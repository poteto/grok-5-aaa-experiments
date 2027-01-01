//
import { rng } from './core.js';
import {
  perp,
  lin,
  add,
  sub,
  mul,
  madd,
  norm,
  mix,
  clamp,
  polar,
  radial,
  tangent,
  cross,
  AX,
  TAU,
  RECT,
} from './vessel-kit.js';

const XH = 150; //

export function buildRotor(K, P, station) {
  K.b.with(() => {
    K.b.move(station - K.X(XH), 0, 0);
    rotor(K, P);
  });
  K.b.body('spin', { mass: 1.8e7 * K.k ** 3, material: 'assembly' });
}
function rotor(K, P) {
  const { b, lod, pick, X } = K,
    xH = XH;
  const R = clamp(P.habitatRadius, 80, 170),
    SW = clamp(P.arcSweep, 1.0, 1.85),
    GAP = TAU / 3 - SW;
  const W = X(20),
    D = X(15),
    helix = X(26);
  const a0 = -1.25;
  //
  const H0 = [
    [0, 0],
    [0.62, 0],
    [0.93, 0.16],
    [1, 0.42],
    [1, 0.78],
    [0.62, 1],
    [0.3, 1],
    [0, 1],
  ];
  const SEC = [
    ...H0,
    ...H0.slice(1, -1)
      .reverse()
      .map(([u, v]) => [-u, v]),
  ];
  const Q = (x, r, a) => polar(X(x), X(r), a);
  K.use('anodised', 'bearing-shaft', () =>
    K.rev([
      [xH - 52, 0],
      [xH - 52, 10],
      [xH - 46, 10],
      [xH - 45, 14],
      [xH - 41, 14],
      [xH - 40, 9.5],
      [xH + 44, 9.5],
      [xH + 45, 14],
      [xH + 49, 14],
      [xH + 50, 10],
      [xH + 56, 10],
      [xH + 56, 0],
    ]),
  );
  if (lod < 2)
    K.use('steel', 'bearing-stators', () => {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        K.obox(Q(xH - 43, 14.6, a), AX, radial(a), X(1.6), X(1.0), X(1.4), K.CH);
        K.obox(Q(xH + 47, 14.6, a), AX, radial(a), X(1.6), X(1.0), X(1.4), K.CH);
      }
    });
  b.joint('spin', [X(xH), 0, 0], AX, { limits: [-1e6, 1e6] }, () => {
    const dA = xH - 26,
      dF = xH + 30,
      dr = 21;
    K.use(
      'paint-grey',
      'rotor-drum',
      () =>
        K.rev(
          [
            [xH - 39, 10.5],
            [xH - 39, 13],
            [xH - 34, 13.5],
            [dA - 3, dr],
            [dF + 3, dr],
            [xH + 38, 13.5],
            [xH + 43, 13],
            [xH + 43, 10.5],
            [xH - 39, 10.5],
          ],
          { n: 48 },
        ),
      { tint: [1.15, 1.15, 1.17], age: 0.35 },
    );
    //
    K.use(
      'mli-cloth',
      'drum-courses',
      () =>
        K.rev(
          [
            [dA + 1, dr + 0.2],
            [xH - 1, dr + 0.2],
          ],
          { n: 48 },
        ),
      { tint: [0.88, 0.88, 0.87], age: 0.35 },
    );
    K.use(
      'anodised',
      'drum-bearing-skin',
      () =>
        K.rev(
          [
            [xH + 14, dr + 0.2],
            [dF - 1, dr + 0.2],
          ],
          { n: 48 },
        ),
      { tint: [0.8, 0.8, 0.8], age: 0.35 },
    );
    const RB = K.batch(),
      rr = rng(2024);
    if (lod < 2)
      for (let i = 0; i < 3; i++) {
        const a = a0 + (i * TAU) / 3 + 0.9;
        RB.put('gold', () => K.obox(Q(xH + 12, dr + 2.6, a), AX, radial(a), X(4), X(0.5), X(2), K.CH));
        RB.put('rad', () =>
          K.tile(
            (u, v, h) => polar(X(mix(xH + 17, dF - 2, v)), X(dr + 0.4) + h, a + mix(-0.2, 0.2, u)),
            0.1,
            4,
            1,
            0,
            (u) => radial(a + mix(-0.2, 0.2, u)),
          ),
        );
      }
    K.use(
      'steel',
      'drum-flanges',
      () => {
        for (const x of [dA, dF]) K.rev(K.hoop(x, dr + 0.5, 2.0, 2.4), { n: 48 });
        K.rev(K.hoop(xH + 2, dr + 0.8, 6, 2.6), { n: 48 });
        K.rev(K.hoop(xH - 37, 13.8, 3, 2));
        K.rev(K.hoop(xH + 41, 13.8, 3, 2));
      },
      { tint: [1.2, 1.2, 1.2] },
    );
    if (lod < 2)
      K.use(
        'paint-grey',
        'drum-ribs',
        () => {
          for (let i = 0; i < 18; i++) {
            const a = (i / 18) * TAU + 0.1,
              s = i % 6 === 0 ? 2 : 1;
            if (lod && i % 2) continue;
            K.beam(Q(xH - 34, 13.6, a), Q(dA - 2.6, dr + 0.3, a), X(0.25 * s), X(0.5 * s), radial(a), K.T);
            K.beam(Q(xH + 38, 13.6, a), Q(dF + 2.6, dr + 0.3, a), X(0.25 * s), X(0.5 * s), radial(a), K.T);
          }
          for (let i = 0; i < 9; i++) {
            const a = (i / 9) * TAU;
            K.rod(Q(dA + 3, dr + 0.7, a), Q(xH - 1, dr + 0.7, a + 0.02), X(i % 3 ? 0.35 : 0.6), K.C6);
          }
          for (let i = 0; i < 3; i++)
            for (const [o, l] of [
              [0.9, 6],
              [1.15, 4],
            ]) {
              const a = a0 + (i * TAU) / 3 + o;
              K.obox(Q(xH + 12, dr + 1, a), AX, radial(a), X(l), X(1.4), X(2.6 - (l < 5)), K.CH);
            }
        },
        { tint: [0.8, 0.8, 0.82] },
      );
    b.colCapsule(Q(xH - 25, 0, 0), Q(xH + 28, 0, 0), X(21));
    for (let arc = 0; arc < 3; arc++) {
      const ang = (t) => a0 + (arc * TAU) / 3 + t * SW;
      //
      const cx = (t) => X(xH + 6) + helix * (t - 0.5) * 1.4;
      //
      const ease = (x) => {
        const q = clamp(x, 0, 1);
        return q * q * (3 - 2 * q);
      };
      const fine = (t) =>
        (arc === 1 ? 1 : mix(0.68, 1, ease(t / 0.2))) * (arc === 0 ? 1 : mix(0.68, 1, ease((1 - t) / 0.24)));
      const sc = (t) => (1 + 0.12 * Math.sin(Math.PI * clamp(t, 0, 1))) * fine(t);
      const dp = (t) => D * (0.7 + 0.3 * (sc(t) / fine(t))) * mix(1, fine(t), 0.8);
      const P3 = (t, u, v, g = 0, dt = 0) => {
        const w = W * sc(t),
          d = dp(t);
        const uu = u * (w + g),
          vv = mix(g, -(d + g), v);
        return polar(cx(t) + uu, R + vv, ang(t) + dt / R);
      };
      const ring = (t, g = 0, dt = 0, S = SEC) => S.map(([u, v]) => P3(t, u, v, g, dt));
      const nseg = (f) => Math.max(2, Math.round(f * pick(70, 40, 16)));
      const cuts = [0, 0.24, 0.4, 0.62, 1];
      //
      const tones = [
        ['mli-cloth', [0.95, 0.95, 0.94], 0.3],
        ['anodised', [1.05, 1.05, 1.06], 0.3],
        ['paint-white', [0.84, 0.84, 0.83], 0.3],
        arc === 0 ? ['anodised', [1.0, 0.99, 0.98], 0.15] : ['mli-cloth', [0.9, 0.91, 0.92], 0.35],
      ];
      if (arc === 1) tones[0] = ['paint-grey', [1.9, 1.9, 1.85], 0.2];
      for (let m = 0; m < cuts.length - 1; m++) {
        const t0 = cuts[m],
          t1 = cuts[m + 1],
          [fin, tint, age] = tones[m];
        K.use(
          fin,
          'habitat-module',
          () =>
            b.loft(
              lin(nseg(t1 - t0), (f) => ring(mix(t0, t1, f))),
              { crease: 0.35 },
            ),
          { age, tint: lod ? tint : tint.map((v) => v * 0.88) },
        );
      }
      //
      const shrink = (t, f, dt) => SEC.map(([u, v]) => P3(t, u * f, 0.5 + (v - 0.5) * f, 0, dt));
      K.use(
        'paint-grey',
        'end-bulkheads',
        () => {
          for (const [t, s] of [
            [0, -1],
            [1, 1],
          ])
            b.loft([shrink(t, 1, -s * 0.5), shrink(t, 0.93, s * X(2)), shrink(t, 0.75, s * X(3.4))], { crease: 0.4 });
        },
        { tint: [1.7, 1.7, 1.7] },
      );
      K.use('anodised', 'end-vestibule', () => {
        for (const [t, s] of [
          [0, -1],
          [1, 1],
        ]) {
          K.beam(
            P3(t, 0, 0.45, 0, s * X(3)),
            P3(t, 0, 0.45, 0, s * X(5.5)),
            X(4.5) * fine(t),
            X(2.2),
            radial(ang(t)),
            K.CH,
          );
          K.rod(P3(t, 0.45, 0.35, 0, s * X(3)), P3(t, 0.45, 0.35, 0, s * X(4.4)), X(1.4), K.C12);
        }
      });
      if (lod === 0)
        K.use('paint-grey', 'end-deck-lines', () => {
          for (const [t, s] of [
            [0, -1],
            [1, 1],
          ])
            for (const v of [0.3, 0.45, 0.6, 0.72])
              for (const g of [-1, 1])
                K.beam(
                  P3(t, g * 0.25, v, 0, s * X(3.5)),
                  P3(t, g * 0.65, v, 0, s * X(3.5)),
                  0.2,
                  0.15,
                  mul(tangent(ang(t)), s),
                  RECT,
                );
        });
      const E2 = SEC.length; //
      //
      K.use(
        'steel',
        'module-splices',
        () => {
          for (const t of cuts.slice(1, -1)) b.loft([ring(t, 0.3, -0.5), ring(t, 0.3, 0.5)], { crease: 0.35 });
        },
        { tint: [1.3, 1.3, 1.3] },
      );
      const arcLen = SW * R,
        dt = (m) => m / arcLen;
      //
      //
      const edgeCourse = (e, r) => (e === 0 ? r === 2 : r === 0); //
      const fpt = (e, t, f, g) => {
        const A = SEC[e],
          B = SEC[(e + 1) % E2],
          w = W * sc(t),
          d = dp(t),
          ax = A[0] * w,
          ay = A[1] * d,
          bx = B[0] * w,
          by = B[1] * d,
          l = Math.hypot(bx - ax, by - ay);
        return polar(cx(t) + mix(ax, bx, f) + ((by - ay) / l) * g, R - (mix(ay, by, f) - ((bx - ax) / l) * g), ang(t));
      };
      const facet = (e, t0, t1, f0, f1, out, nv = 1) =>
        K.tile(
          (u, v, h) => fpt(e, mix(t0, t1, v), mix(f0, f1, u), h),
          out,
          1,
          nv,
          0,
          (u, v) => {
            const t = mix(t0, t1, v),
              f = mix(f0, f1, u);
            return norm(sub(fpt(e, t, f, 1), fpt(e, t, f, 0)));
          },
        );
      if (lod === 2)
        RB.put('plate1', () => {
          facet(0, 0.02, 0.98, 0, 0.6, 0.5, 12);
          facet(E2 - 1, 0.02, 0.98, 0.4, 1, 0.5, 12);
        });
      else
        for (let m = 0; m < cuts.length - 1; m++)
          for (const e0 of [0, 1, 2, 4, 5, 6])
            for (const e of [e0, E2 - 1 - e0]) {
              const outer = e0 < 2,
                rows = outer ? (e0 === 0 ? 3 : 2) : (e0 === 4 || e0 === 5) && !lod ? 2 : 1;
              const [fin] = tones[m];
              if (lod && e0 === 1) continue;
              for (let r = 0; r < rows; r++) {
                const key = outer
                  ? fin === 'anodised'
                    ? 'plate'
                    : e0 === 1 || edgeCourse(e, r)
                      ? 'cloth'
                      : 'shield'
                  : fin === 'mli-cloth'
                    ? 'cloth'
                    : fin === 'anodised'
                      ? 'plate'
                      : 'paint';
                const end = cuts[m + 1] - dt(0.9),
                  base = (key === 'cloth' ? 6 : key === 'shield' ? 14 : 14) * (lod ? 1.8 : 1);
                let t = cuts[m] + dt(0.9),
                  q = 0;
                while (t < end - dt(1)) {
                  let w = dt(base * (0.75 + rr() * 0.6) * (q++ ? 1 : 0.6 + rr() * 0.4));
                  if (end - t - w < dt(base * 0.5)) w = end - t;
                  const z = rr(),
                    g = key + (z < 0.55 ? 0 : z < 0.8 ? 1 : 2),
                    a = t + dt(0.12),
                    c = t + w - dt(0.12),
                    gapf = 0.2 / ((e0 === 0 ? 12 : e0 === 4 ? 8 : 6) * K.k);
                  const lift = lod ? 0.3 : outer ? 0.3 : 0.14;
                  if (!lod || z >= 0.55 || outer)
                    RB.put(g, () =>
                      facet(
                        e,
                        a,
                        c,
                        r / rows + gapf,
                        (r + 1) / rows - gapf,
                        lift,
                        Math.max(1, Math.round(w * pick(45, 20, 10))),
                      ),
                    );
                  t += w;
                }
              }
            }
      //
      if (lod < 2)
        for (const sgn of [1, -1])
          for (const [t, kind] of sgn > 0
            ? [
                [0.33, 'gold'],
                [0.55, 'rad'],
              ]
            : [
                [0.45, 'silver'],
                [0.7, 'rad'],
                [0.12, 'gold'],
              ]) {
            const e = sgn > 0 ? 4 : E2 - 5,
              c = fpt(e, t, 0.5, 0.4),
              n = norm(sub(fpt(e, t, 0.5, 1), fpt(e, t, 0.5, 0))),
              al = norm(sub(fpt(e, t + 0.01, 0.5, 0), fpt(e, t - 0.01, 0.5, 0)));
            if (kind === 'rad')
              for (let i = 0; i < 3; i++)
                RB.put('rad', () => facet(e, t + dt(i * 4.4), t + dt(i * 4.4 + 4.1), 0.2, 0.8, lod ? 0.45 : 0.3));
            else {
              RB.put(kind, () => K.obox(c, al, perp(al, n), X(1.6), X(0.6), X(1.1), K.CH));
              RB.put('fix', () => K.obox(madd(c, al, X(3.2)), al, perp(al, n), X(0.7), X(0.45), X(0.8)));
            }
          }
      //
      const GAL = [
        [0.55, 0],
        [0.5, 0.45],
        [0.36, 0.55],
        [0.3, 1],
        [-0.3, 1],
        [-0.36, 0.55],
        [-0.5, 0.45],
        [-0.55, 0],
      ];
      const crownD = dp;
      const gal = (t0, t1, hgt, wf) => {
        const r = (t, f) =>
          GAL.map(([u, v]) => polar(cx(t) + u * W * wf * sc(t), R - crownD(t) + 1 - (X(hgt) + 1) * v * f, ang(t)));
        const e = 0.03;
        b.loft([r(t0, 0.35), ...lin(nseg(t1 - t0), (f) => r(mix(t0 + e, t1 - e, f), 1)), r(t1, 0.35)], { crease: 0.3 });
      };
      K.use('paint-white', 'crown-gallery', () => gal(0.68, 0.86, 5, 1.1), { tint: [0.8, 0.79, 0.77] });
      K.use('mli-cloth', 'observation-gallery', () => gal(0.14, 0.33, 5, 1.1), { tint: [0.95, 0.95, 0.95] });
      K.use('paint-grey', 'gallery-ribs', () => {
        if (lod < 2)
          for (const [t0, t1, h, wf] of [
            [0.68, 0.86, 5, 1.1],
            [0.14, 0.33, 5, 1.1],
          ])
            for (let t = t0 + 0.07; t < t1 - 0.03; t += 0.11)
              K.sweep(
                GAL.map(([u, v]) =>
                  polar(cx(t) + u * W * wf * sc(t) * 1.01, R - crownD(t) + 1 - (X(h) + 1) * v - 0.15, ang(t)),
                ),
                0.2,
                0.15,
                (p) => sub(p, polar(cx(t), R - crownD(t) + 3, ang(t))),
                RECT,
              );
      });
      for (const [t0, t1, h, wf] of [
        [0.68, 0.86, 5, 1.1],
        [0.14, 0.33, 5, 1.1],
      ])
        for (const [o, m] of [
          [0.07, 9],
          [0.13, 6],
        ])
          K.windows(
            polar(cx(t0 + o), R - crownD(t0 + o) - X(h), ang(t0 + o)),
            tangent(ang(t0 + o)),
            AX,
            mul(radial(ang(t0 + o)), -1),
            m,
            3,
            1.1,
            2.6,
            0.4,
          );
      //
      //
      //
      const fl = (t, sgn, v, o) => madd(P3(t, sgn, v), AX, sgn * o);
      const nB = pick(36, 18, 10);
      const band = (t0, t1, sgn, v0, v1, o) =>
        K.patch(
          (u, w) => fl(mix(t0, t1, w), sgn, mix(v0, v1, u), o),
          (u, w) => fl(mix(t0, t1, w), sgn, mix(v0, v1, u), -0.2),
          1,
          Math.max(1, Math.round((t1 - t0) * nB * 1.6)),
        );
      const reaches = [
        [0.04, 0.2],
        [0.21, 0.365],
        [0.4, 0.6],
        [0.64, 0.8],
        [0.83, 0.97],
      ];
      K.use(
        'paint-black',
        'cabin-reveals',
        () => {
          for (const sgn of [1, -1])
            reaches.forEach(([u, w], i) => {
              band(u, w, sgn, 0.5, 0.57, lod ? 0.15 : 0.04);
              if (i !== 1 && i !== 3) band(u + 0.01, w - 0.03, sgn, 0.66, 0.73, lod ? 0.15 : 0.04);
            });
        },
        { tint: [1.2, 1.2, 1.25] },
      );
      K.use(
        'paint-white',
        'cabin-sills',
        () => {
          for (const sgn of [1, -1])
            reaches.forEach(([u, w]) => {
              band(u, w, sgn, 0.58, 0.6, 0.35);
              if (lod < 2) band(u, w, sgn, 0.47, 0.49, 0.3);
            });
        },
        { tint: [0.7, 0.7, 0.7] },
      );
      K.use(
        'steel',
        'coolant-main',
        () => {
          for (const sgn of [1, -1]) {
            K.sweep(
              lin(nB, (f) => fl(mix(0.02, 0.98, f), sgn, 0.44, X(0.5))),
              X(pick(0.4, 0.5, 0.7)),
              X(pick(0.4, 0.5, 0.7)),
              AX,
              K.C6,
            );
            if (!lod)
              K.sweep(
                lin(nB, (f) => fl(mix(0.15, 0.98, f), sgn, 0.765, 0.3)),
                0.22,
                0.22,
                AX,
                K.C6,
              );
          }
        },
        { tint: [0.9, 0.9, 0.92] },
      );
      if (lod < 2)
        for (const sgn of [1, -1])
          reaches.forEach(([u, w], i) => {
            const len = (w - u) * arcLen,
              groups = Math.max(1, Math.floor(len / 11));
            for (let g = 0; g < groups; g++) {
              if ((g + i + (sgn > 0)) % 4 === 3) continue;
              const tc = mix(u, w, (g + 0.5) / groups),
                al = norm(add(mul(tangent(ang(tc)), R - crownD(tc) * 0.6), mul(AX, (cx(1) - cx(0)) / SW)));
              const upv = mul(radial(ang(tc)), -1),
                nn = norm(cross(al, upv)),
                n3 = mul(nn, nn[0] * sgn < 0 ? -1 : 1),
                m = 5 + ((g * 3 + i) % 4);
              K.windows(fl(tc, sgn, 0.535, 0.05), al, upv, n3, m, 1, 1.15, 3, 0.65);
              if (i !== 1 && i !== 3 && tc < w - 0.045)
                K.windows(fl(tc, sgn, 0.695, 0.05), al, upv, n3, m - 1, 1, 1.15, 3, 0.5);
            }
          });
      //
      K.use(
        'paint-grey',
        'arc-keel',
        () =>
          K.sweep(
            lin(nB, (f) => P3(mix(0.03, 0.97, f), 0.66, 0.02, X(0.4) * Math.min(1, f * 8, (1 - f) * 8))),
            X(0.7),
            X(0.5),
            (p) => [0, p[1], p[2]],
            K.CH,
          ),
        { tint: [0.8, 0.8, 0.82] },
      );
      if (lod < 2)
        K.use(
          'radiator',
          'arc-rejectors',
          () => {
            for (const [a, c] of [
              [0.43, 0.5],
              [0.505, 0.59],
            ]) {
              facet(0, a, c, 0.1, 0.95, 0.6, 3);
              facet(E2 - 1, a + 0.02, c - 0.03, 0.05, 0.9, 0.6, 3);
            }
          },
          { tint: [0.7, 0.73, 0.8] },
        );
      //
      if (lod < 2)
        for (const [e, sgn] of [
          [4, 1],
          [E2 - 5, -1],
        ])
          for (const tc of [0.2, 0.5, 0.82]) {
            const A = SEC[4],
              B = SEC[5],
              w = W * sc(tc),
              d = crownD(tc);
            const du = (B[0] - A[0]) * w,
              dv = (B[1] - A[1]) * d;
            const up = mul(radial(ang(tc)), -1),
              across = norm(add(mul(AX, du * sgn), mul(up, dv))),
              n = norm(add(mul(AX, dv * sgn), mul(up, -du)));
            const c = madd(P3(tc, (sgn * (A[0] + B[0])) / 2, (A[1] + B[1]) / 2), n, 0.55);
            const al = norm(add(mul(tangent(ang(tc)), R - crownD(tc) * 0.86), mul(AX, (cx(1) - cx(0)) / SW))),
              n2 = norm(cross(al, across)),
              nn2 = mul(n2, n2[0] * n[0] + n2[1] * n[1] + n2[2] * n[2] < 0 ? -1 : 1),
              ac2 = cross(nn2, al);
            K.use('paint-grey', 'window-band', () => K.obox(c, al, ac2, Math.min(8.5, R * 0.07), 0.7, 0.5), {
              tint: [0.5, 0.5, 0.5],
            });
            K.windows(madd(c, nn2, 0.5), al, ac2, nn2, Math.min(11, Math.floor(R * 0.09)), 1, 1.4, 3, 0.3);
          }
      if (lod === 0)
        for (const [t, sg] of [
          [0.15, 1],
          [0.6, -1],
          [0.86, 1],
        ]) {
          const o = madd(P3(t, sg * 0.2, 0), radial(ang(t)), X(0.5));
          b.on(o, radial(ang(t)), () => b.hatch(1.1, 2), AX);
        }
      //
      const crown = (t, u = 0, o = 1) => polar(cx(t) + u, R - crownD(t) - X(o), ang(t));
      const tL = 0.5,
        lean = 0.3,
        am = ang(tL);
      const rEnd = R - crownD(tL) - X(30),
        rRoot = X(dr - 2);
      const root = polar(X(xH + 2), rRoot, am - lean),
        node = polar(cx(tL), rEnd, am),
        d = norm(sub(node, root));
      const line = (f, o = 0, s = 0) => madd(madd(mix(root, node, f), AX, o), side, s);
      const side = norm(cross(AX, d)),
        deep = perp(d, AX);
      //
      const gap = (f) => X(mix(6.5, 3.2, f));
      K.use(
        'anodised',
        'lift-shaft',
        () => {
          K.rod(line(0), line(1), X(2.6), K.C20, X(2.2));
        },
        { tint: [0.95, 0.95, 0.95] },
      );
      K.use(
        'paint-white',
        'tension-chords',
        () => {
          for (const s of [-1, 1])
            K.beam(line(0, 0, s * gap(0)), line(1, 0, s * gap(1)), X(1.8), X(lod > 1 ? 1.3 : 1.0), deep, K.CH, 0.75);
        },
        { tint: [0.76, 0.76, 0.75] },
      );
      const ties = [0.14, 0.3, 0.52, 0.78, 0.96];
      K.use(
        'steel',
        'chord-ties',
        () => {
          for (const f of ties)
            K.beam(line(f, 0, -gap(f)), line(f, 0, gap(f)), X(pick(0.9, 1.1, 1.6)), X(pick(0.5, 0.6, 1)), d, K.I);
          if (lod < 2)
            for (const [f0, f1, s] of [
              [0.14, 0.3, 1],
              [0.52, 0.78, -1],
            ])
              for (const o of [-1, 1])
                K.rod(line(f0, o * X(1.5), s * gap(f0)), line(f1, o * X(1.3), -s * gap(f1)), X(0.22), K.C6);
          if (lod < 2)
            for (const [o, z] of [
              [2.9, 1.4],
              [3.0, -0.6],
              [-2.9, 1.0],
            ])
              K.rod(line(0.05, o * X(1), X(z)), line(0.98, o * X(0.88), X(z)), X(0.3), K.C6);
          if (lod < 2)
            for (const f of [0.22, 0.41, 0.66, 0.87]) K.rod(line(f - 0.004), line(f + 0.004), X(2.75 - 0.4 * f), K.C12);
        },
        { tint: [1.15, 1.15, 1.15] },
      );
      if (lod < 2)
        RB.put('node', () => {
          for (const f of ties.slice(0, -1))
            for (const s of [-1, 1]) {
              const p = line(f, 0, s * gap(f));
              K.obox(p, d, deep, X(1.1), X(1.95), X(1.15), K.CH);
              if (!lod) K.node(madd(p, side, -s * X(1)), [mul(side, -s)], X(1.0), X(1.4));
            }
        });
      if (lod < 2)
        RB.put('harn', () => K.rod(line(0.05, -X(3.0), X(-0.9)), line(0.95, -X(2.6), X(-0.9)), X(0.25), K.C6));
      const tF = [0.38, 0.62];
      const tS = [0.12, 0.27, 0.73, 0.88];
      K.use('paint-grey', 'anchor-saddles', () => {
        for (const t of tF)
          b.loft([ring(t, -0.2, -X(1.4)), ring(t, X(0.5), -X(1.0)), ring(t, X(0.5), X(1.0)), ring(t, -0.2, X(1.4))], {
            crease: 0.35,
          });
        for (const t of tS)
          for (const s of [-1, 1])
            K.obox(
              polar(cx(t) + s * W * 0.3, R - dp(t) - X(0.4), ang(t)),
              tangent(ang(t)),
              radial(ang(t)),
              X(2.6),
              X(1.0),
              X(1.6),
              K.CH,
            );
      });
      //
      const fork = (t, f, o = 0) =>
        madd(mix(line(0.97, 0, (t < 0.5 ? -1 : 1) * Math.sign(dotS) * X(2.5)), crown(t, 0, 1), f), deep, o);
      const dotS = (() => {
        const q = sub(crown(0.62, 0, 1), node);
        return q[1] * side[1] + q[2] * side[2];
      })();
      K.use(
        'paint-white',
        'pylon-fork',
        () => {
          for (const t of tF)
            for (const o of [-1, 1])
              K.beam(fork(t, 0, o * X(1.2)), madd(fork(t, 1), AX, o * X(5)), X(0.9), X(0.9), deep, K.CH, 0.7);
        },
        { tint: [0.76, 0.76, 0.75] },
      );
      K.use('anodised', 'fork-shaft', () => K.rod(fork(tF[1], 0), fork(tF[1], 1.05), X(1.9), K.C12, X(1.7)), {
        tint: [0.95, 0.95, 0.95],
      });
      K.use(
        'paint-grey',
        'pylon-nodes',
        () => {
          //
          for (const o of [-1, 1])
            K.beam(line(-0.05, o * X(2.6)), line(0.16, o * X(2.6), 0), X(7.6), X(0.6), deep, K.CH, 0.75);
          K.beam(line(0.93), line(1.05), X(4.4), X(3.6), deep, K.CH, 1.15);
          for (const t of tF) K.beam(crown(t, 0, 4), crown(t, 0, -2), X(5.5), X(3), AX, K.CH, 1.3);
          if (lod < 2)
            for (const f of [0.5])
              K.beam(madd(fork(tF[0], f), AX, -X(3)), madd(fork(tF[0], f), AX, X(3)), X(0.4), X(0.4), d);
        },
        { tint: [1.1, 1.1, 1.12] },
      );
      //
      K.use(
        'steel',
        'sway-stays',
        () => {
          for (const [x, s] of [
            [dA, -1],
            [dF, 1],
          ]) {
            const p = Q(x, dr + 2, am - lean * 0.8),
              q = line(0.78, s * 2.5 * K.k);
            K.rod(p, q, X(pick(0.55, 0.7, 1.1)), K.C6);
            if (lod < 2) K.rod(p, madd(p, norm(sub(q, p)), X(6)), X(1.4), K.C8, X(0.8));
          }
        },
        { keep: true },
      );
      K.use('anodised', 'stay-lugs', () => {
        for (const x of [dA, dF])
          K.obox(Q(x, dr + 2.2, am - lean * 0.8), AX, radial(am - lean * 0.8), X(2.4), X(1.6), X(2.2), K.CH);
      });
      //
      const stayRoot = (t, s) => Q(s < 0 ? dA + 4 : dF - 4, dr + 1.5, mix(am - lean * 0.6, ang(t), 0.35));
      K.use(
        'steel',
        'fan-stays',
        () => {
          for (const t of tS)
            for (const s of [-1, 1]) {
              const p = stayRoot(t, s),
                q = crown(t, s * W * 0.3, 0.5),
                cr = pick(0.4, 0.65, 1.3) * (t < 0.2 || t > 0.8 ? 1.2 : 1);
              if (lod === 2) {
                K.rod(p, q, X(cr), K.C6);
                continue;
              }
              K.rod(p, q, X(cr), K.C6);
              if (!lod) K.rod(madd(p, AX, -s * X(2.4)), madd(q, AX, -s * X(2.4)), X(cr * 0.8), K.C6);
            }
        },
        { keep: true, tint: [1.3, 1.3, 1.3] },
      );
      if (lod < 2)
        K.use('anodised', 'stay-anchors', () => {
          for (const t of tS)
            for (const s of [-1, 1]) {
              const p = stayRoot(t, s),
                q = crown(t, s * W * 0.3, 0.5),
                d2 = norm(sub(q, p));
              K.rod(madd(p, d2, -X(3)), madd(p, d2, X(5)), X(1.8), K.C8, X(0.8));
              K.rod(madd(q, d2, X(2)), madd(q, d2, -X(4)), X(1.8), K.C8, X(0.7));
            }
        });
      const end = node;
      const col = (t) => polar(cx(t), R - D * (0.7 + 0.3 * (1 + 0.12 * Math.sin(Math.PI * t))) * 0.5, ang(t));
      for (let i = 0; i < 4; i++) b.colCapsule(col((i + 0.15) / 4), col((i + 0.85) / 4), X(10));
      b.colCapsule(root, end, X(4));
      //
      if (arc === 0) {
        const g0 = 1 + X(3) / R / SW,
          g1 = (SW + GAP) / SW - X(3) / R / SW;
        const bx = (f) => mix(cx(1), cx(0), f),
          ba = (f) => ang(mix(g0, g1, f));
        const B3 = (f, u, v, inset = 0) =>
          polar(bx(f) + u * (W - inset), R - inset - v * (D * 1 - inset * 2) * 0.95, ba(f));
        const glen = GAP * R - X(6),
          nf = Math.max(3, Math.round(glen / X(pick(7, 10, 20)))),
          nr = SEC.length;
        const S2 = pick(1.15, 1.4, 2.4);
        K.use(
          'paint-white',
          'bridge-frames',
          () => {
            for (let i = 1; i < nf; i++) {
              const k2 = i % 3 === 0 ? 1.5 : 1;
              K.sweep(
                SEC.map(([u, v]) => B3(i / nf, u, v, X(0.9))),
                X(0.22 * S2 * k2),
                X(0.5 * S2 * k2),
                (p) => sub(p, B3(i / nf, 0, 0.5)),
                K.I,
                { closed: true },
              );
            }
            for (let j = 0; j < nr; j++) {
              const [u, v] = SEC[j];
              if (Math.abs(u) === 0.3 || (lod === 2 && !u)) continue;
              K.sweep(
                lin(pick(8, 5, 3), (f) => B3(mix(-0.03, 1.03, f), u, v, X(1.0))),
                X(0.2 * S2),
                X(0.35 * S2),
                (p) => sub(p, B3(0.5, 0, 0.5)),
                K.T,
              );
            }
            if (lod === 0)
              for (const i of [2, Math.floor(nf / 2), nf - 3])
                for (const [p, q] of [
                  [2, 4],
                  [10, 12],
                ]) {
                  const A = SEC[p],
                    B = SEC[q];
                  K.rod(B3(i / nf, A[0], A[1], X(1)), B3((i + 1) / nf, B[0], B[1], X(1)), 0.14, K.C6);
                }
          },
          { keep: true, age: 0.15, tint: [0.85, 0.85, 0.85] },
        );
        //
        if (lod < 2)
          for (let i = 1; i < nf; i++) {
            const f = i / nf,
              tg = norm(sub(B3(f + 0.02, 0, 0), B3(f - 0.02, 0, 0)));
            if (i % 3 === 0 || (!lod && (i === 1 || i === nf - 1)))
              for (const j of [1, 3, 4, 5, 9, 10, 11, 13]) {
                const [u, v] = SEC[j],
                  p = B3(f, u, v, X(0.9));
                RB.put('node', () =>
                  lod ? K.obox(p, tg, perp(tg, AX), X(1), X(1), X(1)) : K.node(p, [tg, mul(tg, -1)], X(0.85), X(1.3)),
                );
              }
            if (!lod && (i === 3 || i === nf - 4))
              K.use(
                'paint-white',
                'bridge-frames-fine',
                () => {
                  for (const o of [0.5])
                    K.sweep(
                      SEC.map(([u, v]) => B3((i + o) / nf, u, v, X(0.9))),
                      X(0.14),
                      X(0.3),
                      (p) => sub(p, B3(f, 0, 0.5)),
                      K.T,
                      { closed: true },
                    );
                },
                { tint: [0.8, 0.8, 0.8] },
              );
          }
        //
        for (const [f0, f1, g] of [
          [0.28, 0.45, 'silver'],
          [0.6, 0.7, 'gold'],
        ])
          RB.put(g, () =>
            K.sweep(
              lin(3, (f) => B3(mix(f0, f1, f), 0, 0.45)),
              X(3.3),
              X(2.2),
              (p) => [0, p[1], p[2]],
              K.CH,
            ),
          );
        if (lod < 2)
          for (const u of [-0.55, 0.5])
            RB.put('harn', () =>
              K.sweep(
                lin(pick(8, 5, 3), (f) => B3(f, u, 0.86 - (u > 0) * 0.05)),
                X(0.22),
                X(0.22),
                (p) => [0, p[1], p[2]],
                K.C6,
              ),
            );
        K.use(
          'anodised',
          'bridge-core',
          () =>
            K.sweep(
              lin(pick(10, 6, 3), (f) => B3(mix(-0.05, 1.05, f), 0, 0.45)),
              X(3.0),
              X(1.9),
              (p) => [0, p[1], p[2]],
              K.CH,
            ),
          { age: 0.15 },
        );
        //
        const gl0 = Math.max(3, Math.round(glen / X(7)));
        const strake = (e, f0, f1, a, c) => {
          const A = SEC[e],
            B = SEC[(e + 1) % E2];
          const pt = (u, v, o) => {
            const w = mix(a, c, u);
            return B3(mix(f0, f1, v), mix(A[0], B[0], w), mix(A[1], B[1], w), o);
          };
          K.patch(
            (u, v) => pt(u, v, 0),
            (u, v) => pt(u, v, 0.3),
            1,
            3,
          );
        };
        K.use(
          'anodised',
          'bridge-plating',
          () => {
            for (const [e, mir] of [
              [0, 0],
              [E2 - 1, 1],
            ])
              [
                [0, 0.33, 0.6, 0.8],
                [0.33, 0.7, 0, 0],
                [0.7, 1, -0.8, 1.2],
              ].forEach(([a, c, da, dc], i) => {
                const o = mir ? [1 - c, 1 - a] : [a, c],
                  j = mir && i !== 1 ? -0.5 : 1;
                strake(e, -0.04, (2 + da * j) / gl0, ...o);
                strake(e, 1 - Math.max(0.6, 1 + dc * j * 0.6) / gl0, 1.04, ...o);
              });
            for (const [e, n1, n2] of [
              [1, 2.6, 1.6],
              [2, 3.4, 0],
              [4, 1.2, 1.8],
              [5, 0, 2.2],
              [E2 - 2, 1.6, 2.4],
              [E2 - 3, 2.2, 1],
              [E2 - 5, 3, 0],
            ]) {
              if (n1) strake(e, -0.04, Math.min(0.45, n1 / gl0), 0, 1);
              if (n2) strake(e, 1 - Math.min(0.45, n2 / gl0), 1.04, 0, 1);
            }
          },
          { age: 0.1, tint: [1.1, 1.1, 1.1] },
        );
        const gl = Math.max(3, Math.round(glen / X(7)));
        for (let i = 1; i <= 4; i++) {
          const f = i < 3 ? 2 / gl : 1 - 1 / gl;
          b.socket(
            'weld-bridge-' + i,
            'weld',
            B3(f, i % 2 ? 0.3 : -0.3, 0),
            radial(ba(f)),
            i % 2 ? AX : [-1, 0, 0],
            0.2,
          );
        }
        b.colCapsule(B3(0.1, 0, 0.5), B3(0.9, 0, 0.5), X(6));
        //
        if (lod < 2)
          K.use(
            'paint-grey',
            'bridge-decks',
            () => {
              for (const [v, w, f0, f1] of [
                [0.22, 0.7, 0, 0.4],
                [0.22, 0.7, 0.8, 1],
                [0.42, 0.75, 0, 0.25],
                [0.62, 0.75, 0.78, 1],
                [0.82, 0.55, 0, 0.3],
                [0.82, 0.4, 0.3, 0.7],
              ])
                K.sweep(
                  lin(pick(8, 4, 2), (f) => B3(mix(f0, f1, f), 0, v)),
                  W * w,
                  0.14,
                  (p) => [0, -p[1], -p[2]],
                  RECT,
                );
            },
            { tint: [0.9, 0.9, 0.9] },
          );
      }
    }
    const lad = (fin, nm, t) =>
      Object.fromEntries(
        [
          [1, 1, 1],
          [0.94, 0.95, 0.97],
          [1.03, 1.0, 0.95],
        ].map((m, i) => [nm + i, [fin, `arc-${nm}-${i}`, { tint: t.map((v, q) => v * m[q]), age: 0.28 + i * 0.04 }]]),
      );
    RB.flush({
      ...lad('mli-cloth', 'cloth', [0.95, 0.95, 0.94]),
      ...lad('paint-white', 'paint', [0.85, 0.85, 0.84]),
      ...lad('anodised', 'plate', [1.05, 1.05, 1.06]),
      ...lad('paint-white', 'shield', [0.74, 0.75, 0.77]),
      gold: ['mli-gold', 'arc-foil-gold', { tint: [0.8, 0.76, 0.72] }],
      silver: ['mli-silver', 'arc-foil-silver', { tint: [0.8, 0.8, 0.82] }],
      rad: ['radiator', 'arc-radiators', { tint: [0.75, 0.78, 0.85] }],
      fix: ['paint-grey', 'arc-fittings', { tint: [1.2, 1.2, 1.2] }],
      node: ['anodised', 'machined-nodes', { tint: [1.2, 1.2, 1.2], keep: true }],
      harn: ['anodised-gold', 'arc-harness', { tint: [0.85, 0.65, 0.45] }],
    });
    K.flushWindows();
  });
}
