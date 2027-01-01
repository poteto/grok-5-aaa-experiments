//
//
//
import * as C from './core.js';
import { makeKit, mix, clamp, AX, UP, TAU, RECT } from './vessel-kit.js';
import { layout, buildHull } from './vessel-hull.js';
import { buildDrive } from './vessel-drive.js';
import { buildRotor } from './vessel-rotor.js';
import { buildFitout } from './vessel-fitout.js';
import { buildBow } from './vessel-bow.js';
export { PARAMS } from './vessel-hull.js';

//
function buildCluster(K, H) {
  const { b, lod, X, k } = K;
  const ry = H.ry / k,
    rz = H.rz / k,
    x0 = H.x1 / k + 12,
    x1 = H.xh / k - 46;
  const V = (x, y, z) => [X(x), X(y), X(z)];
  const span = clamp(H.P.clusterSpan / k, rz + 18, rz + 70),
    tr = 8.5;
  const zc = rz * 0.42,
    yc = Math.min(ry * 0.36, 10.5),
    rc = Math.min(8, ry * 0.27);
  K.use(
    'paint-grey',
    'transit-core',
    () =>
      K.rev(
        [
          [x0 - 4, 8],
          [x1 + 4, 8],
        ],
        { n: 28 },
      ),
    { tint: [1.2, 1.2, 1.2] },
  );
  const xm = (x0 + x1) / 2,
    st = [x0 + 2, mix(x0, xm + 10, 0.4), xm + 10, mix(xm + 10, x1, 0.55), x1 - 4];
  //
  const hoop = (x, hy, hz, s = 1) =>
    [
      [1, 0.55],
      [0.6, 1],
      [-0.6, 1],
      [-1, 0.55],
      [-1, -0.55],
      [-0.6, -1],
      [0.6, -1],
      [1, -0.55],
    ].map(([a, c]) => V(x, a * hy * s, c * hz * s));
  const hy = yc + rc + 3,
    hz = zc + rc + 3;
  K.use(
    'paint-grey',
    'cluster-bulkhead',
    () =>
      b.loft([hoop(x1 - 4, hy, hz, 0.97), hoop(x1 - 3, hy, hz), hoop(x1 - 0.5, hy, hz), hoop(x1 + 6, 13, 13)], {
        crease: 0.5,
      }),
    { tint: [1.3, 1.3, 1.3] },
  );
  //
  for (const [q, [sy, sz]] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ].entries()) {
    const c = V(0, sy * yc, sz * zc),
      split = mix(x0 + 4, x1 - 8, [0.62, 0.44, 0.5, 0.68][q]);
    K.tank(x0 + 4, split - 1.5, rc, c, 'anodised', 'stores-tank', {
      wrap: q === 0 || q === 3 ? 'gold' : 'silver',
      n: 40,
    });
    K.tank(split + 1.5, x1 - 8, rc, c, q % 2 ? 'mli-cloth' : 'anodised', 'stores-tank', {
      tint: q % 2 ? [0.8, 0.8, 0.8] : [0.74, 0.75, 0.77],
    });
  }
  K.use(
    'paint-grey',
    'cluster-frames',
    () => {
      for (const [i, x] of st.entries()) {
        if (i === 1 || i === 3) {
          if (lod < 2) K.sweep(hoop(x, hy, hz), X(0.25), X(0.4), (p) => [0, p[1], p[2]], K.T, { closed: true });
          continue;
        }
        K.sweep(hoop(x, hy, hz), X(0.45), X(0.7), (p) => [0, p[1], p[2]], K.I, { closed: true });
        for (const a of [0, 1, 2, 3])
          K.beam(
            V(x, 7 * Math.cos((a * TAU) / 4), 7 * Math.sin((a * TAU) / 4)),
            V(x, hy * Math.cos((a * TAU) / 4), hz * Math.sin((a * TAU) / 4)),
            X(0.35),
            X(0.6),
            AX,
            K.I,
          );
      }
      hoop(0, hy, hz).forEach((p) => {
        K.beam([X(st[0]), p[1], p[2]], [X(st[4]), p[1], p[2]], X(0.35), X(0.5), [0, p[1], p[2]], K.I);
      });
      const Hr = hoop(0, hy, hz),
        P_ = (x, i) => [X(x), Hr[i % 8][1], Hr[i % 8][2]];
      if (lod < 2)
        for (const [j, i, f] of [
          [0, 1, 0],
          [0, 5, 1],
          [2, 3, 0],
          [2, 7, 1],
          [3, 1, 1],
          [1, 5, 0],
        ])
          K.rod(P_(st[j], i + f), P_(st[j + 1], i + 1 - f), X(0.18), K.C6);
    },
    { tint: [0.9, 0.9, 0.9] },
  );
  if (lod < 2)
    K.use(
      'anodised',
      'cluster-nodes',
      () => {
        for (const x of [st[0], st[2]])
          hoop(x, hy, hz).forEach((p, i) => {
            if (lod && i % 2) return;
            K.node(p, x === st[0] ? [AX] : [AX, [-1, 0, 0]], X(1.0), X(1.8));
          });
      },
      { tint: [0.9, 0.9, 0.9] },
    );
  b.colCapsule(V(x0 + 8, 0, 0), V(x1 - 8, 0, 0), X(hy * 0.9));
  //
  const oa = x0 + 6,
    ob = x1 - 4;
  for (const sg of [-1, 1]) {
    const Z = (z) => sg * z;
    const pod = Math.min(tr + 1.5, 10);
    //
    const zs = hz - 6,
      ze = span - pod + 1,
      xmS = st[2] - 4,
      xfS = x1 - 12;
    const zq = (f) => mix(zs, ze, f),
      fore = (f) => mix(xfS, xfS - 8, f);
    const spar = (xa, xb, h0, h1, w) => {
      const sec = (f, x) => {
        const h = mix(h0, h1, f);
        return [
          [x - w, -h],
          [x + w, -h],
          [x + w, h],
          [x - w, h],
        ].map(([u, y]) => V(u, y, Z(zq(f))));
      };
      b.loft([sec(0, xa), sec(0.25, mix(xa, xb, 0.25)), sec(1, xb)], { crease: 0.3 });
    };
    K.use(
      'paint-grey',
      'outrigger-spar',
      () => {
        spar(xmS, xmS + 6, 6, 3, 3.2);
        spar(xfS, fore(1), 3.2, 1.8, 1.6);
      },
      { tint: [1.0, 1.0, 1.02] },
    );
    const ribF = [0.2, 0.45, 0.72, 0.95],
      mainX = (f) => mix(xmS, xmS + 6, f);
    K.use(
      'steel',
      'outrigger-ribs',
      () => {
        for (const f of ribF) {
          const h = mix(5.6, 2.8, f);
          K.beam(V(mainX(f), 0, Z(zq(f))), V(fore(f), 0, Z(zq(f))), X(0.3), X(h * 0.55), UP, K.I, 0.55);
          K.beam(V(mainX(f) - 3, 0, Z(zq(f))), V(mainX(f) - 16, 0, Z(zq(f))), X(0.3), X(h * 0.6), UP, K.I, 0.4);
        }
        K.beam(V(mainX(0) - 16, 0, Z(zs)), V(mainX(1) - 16, 0, Z(ze)), X(0.4), X(0.7), UP, K.I);
        for (const [a, c] of [
          [0, 1],
          [2, 3],
        ])
          K.rod(V(fore(ribF[a]), 0, Z(zq(ribF[a]))), V(mainX(ribF[c]) + 3, 0, Z(zq(ribF[c]))), X(0.3), K.C6);
        //
        for (const sy of [-1, 1]) {
          K.rod(V(x0 - 4, sy * 14, Z(zc)), V(mainX(0.5) - 3, sy * 3, Z(zq(0.5))), X(0.7), K.C8);
          K.rod(V(x1 - 2, sy * (hy - 2), Z(hz * 0.6)), V(fore(0.7), sy * 1.5, Z(zq(0.7))), X(0.5), K.C8);
        }
      },
      { tint: [1.2, 1.2, 1.2] },
    );
    //
    if (lod < 2)
      K.use(
        'anodised',
        'outrigger-nodes',
        () => {
          for (const sy of [-1, 1])
            for (const [p, q, r] of [
              [V(x0 - 4, sy * 14, Z(zc)), V(mainX(0.5) - 3, sy * 3, Z(zq(0.5))), 1.35],
              [V(x1 - 2, sy * (hy - 2), Z(hz * 0.6)), V(fore(0.7), sy * 1.5, Z(zq(0.7))), 1.05],
            ]) {
              K.node(q, [[p[0] - q[0], p[1] - q[1], p[2] - q[2]]], X(r), X(r * 2.6));
              K.node(p, [[q[0] - p[0], q[1] - p[1], q[2] - p[2]]], X(r * 1.3), X(r * 3));
            }
          for (const f of ribF) {
            const p = V(mainX(f) - 16, 0, Z(zq(f)));
            K.node(p, [AX], X(0.9), X(1.8));
            K.box(p, X(0.6), X(0.9), X(0.7));
          }
        },
        { tint: [0.95, 0.95, 0.95] },
      );
    if (lod < 2)
      K.use(
        'anodised-gold',
        'wing-harness',
        () => K.rod(V(mainX(0) - 3.6, 2.4, Z(zq(0))), V(mainX(1) - 3.6, 1.5, Z(zq(1))), X(0.22), K.C6),
        { tint: [0.85, 0.65, 0.45] },
      );
    //
    K.use(
      'paint-white',
      'outrigger-skins',
      () => {
        for (const [f0, f1, sy, k3] of [
          [0, 0.45, 1, 1],
          [0.45, 0.6, 1, 0.5],
          [0, 0.3, -1, 1],
          [0.3, 0.45, -1, 0.6],
        ]) {
          const q = (f, u, d) => V(mix(mainX(f) + 3, fore(f) - 1.5, u), sy * (mix(3.2, 1.6, f) - d), Z(zq(f)));
          K.hex([
            q(f0, 0, 0.3),
            q(f0, k3, 0.3),
            q(f1, k3, 0.3),
            q(f1, 0, 0.3),
            q(f0, 0, 0),
            q(f0, k3, 0),
            q(f1, k3, 0),
            q(f1, 0, 0),
          ]);
        }
      },
      { tint: [0.8, 0.8, 0.8] },
    );
    if (lod < 2)
      K.use(
        'steel',
        'spar-stiffeners',
        () => {
          for (const f of [0.06, 0.1, 0.15, 0.32, 0.58, 0.84, 0.89]) {
            const h = mix(6, 3, f);
            K.box(V(mainX(f), 0, Z(zq(f))), X(3.5), X(h + 0.2), X(0.15));
          }
          for (const y of [-1.6, -0.6, 1.2])
            K.rod(V(mainX(0) - 3.7, y, Z(zq(0))), V(mainX(1) - 3.7, y * 0.6, Z(zq(1))), X(0.35), K.C6);
        },
        { tint: [1.1, 1.08, 1.05] },
      );
    //
    //
    const cpod = V(0, 0, Z(span)),
      ta = oa + 6,
      R0 = pod - 0.4;
    const W_ = (x, y, z) => V(x, y, Z(span + z)); //
    K.tank(ta, ob - 3, R0, cpod, 'anodised', 'outrigger-tank', {
      n: 48,
      dome: 0.6,
      tint: [0.74, 0.74, 0.75],
      lines: false,
      wrap: 'silver',
    });
    const NC = lod === 2 ? 16 : lod ? 28 : 48,
      xj = ta + R0 * 0.6 + 0.5;
    //
    const sec = (x, k3, h = 0) => Array.from({ length: NC }, (_, i) => fair(x, k3, (i / NC) * TAU, h));
    const fair = (x, k3, a, h = 0) => {
      const c = Math.cos(a),
        s = Math.sin(a),
        ry_ = mix(R0 + 0.15, 5.6, k3) + h,
        rz_ = mix(R0 + 0.15, 7.2, k3) + h,
        e = mix(1, 0.62, k3),
        sq = (v) => Math.sign(v) * Math.abs(v) ** e;
      return W_(x, sq(c) * ry_, sq(s) * rz_ - 3.4 * k3);
    };
    const xA = oa - 5,
      st4 = [
        [xA, 1],
        [xA + 3, 0.85],
        [mix(xA, xj, 0.55), 0.5],
        [xj - 2.5, 0.1],
        [xj, 0],
      ];
    const kAt = (x) => {
      let i = 0;
      while (i < st4.length - 2 && st4[i + 1][0] < x) i++;
      return mix(st4[i][1], st4[i + 1][1], clamp((x - st4[i][0]) / (st4[i + 1][0] - st4[i][0]), 0, 1));
    };
    const smoothSt = [];
    for (let i = 0; i <= (lod ? 5 : 10); i++) {
      const x = mix(xA, xj, i / (lod ? 5 : 10));
      smoothSt.push([x, kAt(x)]);
    }
    K.use(
      'mli-cloth',
      'interstage-fairing',
      () =>
        b.loft(
          smoothSt.map(([x, k3]) => sec(x, k3)),
          { crease: 0.7 },
        ),
      { tint: [0.9, 0.9, 0.9] },
    );
    //
    const hsec = (x, hy, hz, zc, e = 0.55) =>
      Array.from({ length: NC }, (_, i) => {
        const a = (i / NC) * TAU,
          c = Math.cos(a),
          s = Math.sin(a);
        return W_(x, Math.sign(c) * Math.abs(c) ** e * hy, Math.sign(s) * Math.abs(s) ** e * hz + zc);
      });
    K.use(
      'paint-grey',
      'aft-housing',
      () =>
        b.loft([hsec(xA - 4.5, 3.6, 6.2, -6.5), hsec(xA - 3.8, 4.2, 6.8, -6.5), hsec(xA + 1.5, 4.6, 7.4, -5.6)], {
          crease: 0.5,
        }),
      { tint: [1.25, 1.25, 1.27] },
    );
    K.use(
      'anodised',
      'interstage-collars',
      () => {
        b.loft([sec(xj - 1.2, 0.03, 0.1), sec(xj - 1.0, 0.02, 0.4), sec(xj + 1.2, 0, 0.4), sec(xj + 1.5, 0, 0)], {
          crease: 0.5,
        });
        b.loft([hsec(xA - 4.9, 2.6, 4.8, -6.5), hsec(xA - 4.3, 2.9, 5.1, -6.5)], { crease: 0.5 });
        K.rev(K.hoop(mainX(1), pod - 0.1, 4, 1.0), { n: 48 }, cpod);
        K.rev(K.hoop(Math.min(fore(1), ob - 3 - R0 * 0.6 - 2), pod - 0.1, 2.4, 0.9), { n: 48 }, cpod);
        K.box(V(mix(oa - 6, ob - 2, 0.5), pod - 0.1, Z(span)), X(2), X(1.0), X(2.6)); //
      },
      { tint: [0.85, 0.85, 0.87] },
    );
    //
    K.use(
      'paint-grey',
      'housing-web',
      () => {
        const w0 = [
          [xA - 3, -11],
          [ta + 12, -8],
          [ta + 12, -14],
          [xA + 2, -16],
        ];
        K.hex([...w0.map(([x, z]) => W_(x, -2.6, z)), ...w0.map(([x, z]) => W_(x, 2.6, z))]);
        K.beam(W_(ta + 10, 0, -13), V(mainX(1) - 15.5, 0, Z(zq(1) - 3.5)), X(1.6), X(2.2), UP, K.CH, 0.5);
        K.beam(W_(ta + 10, 0, -12), V(mainX(1) - 2, 0, Z(zq(1))), X(1.8), X(2.4), UP, K.CH);
      },
      { tint: [1.0, 1.0, 1.02] },
    );
    const Bt = K.batch();
    const k_ = (g, x, y, z, hx, hy, hz) => Bt.put(g, () => K.box(W_(x, y, z), X(hx), X(hy), X(hz), !lod));
    //
    k_(0, xA - 5.4, 0.7, -8.6, 0.7, 1.0, 1.6);
    k_(7, xA - 5.2, 0.7, -5.6, 0.5, 0.8, 0.9);
    k_(1, xA - 5.1, -1.2, -4.0, 0.4, 0.7, 1.2);
    k_(7, xA - 5.0, -1.3, -8.0, 0.25, 0.5, 2.4);
    if (lod < 2)
      for (const y of [-1.5, 0, 1.5])
        Bt.put(2, () => K.rod(W_(xA - 5 + (y ? 0.6 : 0), y, -2.6), W_(xA - 1.2, y * 1.3, 2.6), X(0.22), K.C6));
    k_(0, xA + 6, 7.2, -4.0, 2.6, 0.9, 1.8);
    Bt.put(2, () => {
      for (const y of [-1.6, 1.7]) feed(y);
    });
    const feed = (y) => {
      const end = V(mainX(1) - 15, y * 0.6, Z(zq(0.93))),
        pts = [
          W_(xA - 2, y, -12),
          W_(xA - 2, y, -14),
          W_(xA - 0.5, y, -14.9),
          W_(xA + 1.5, y, -15.3),
          W_(mix(xA, ta + 12, 0.8), y, -14.9),
          end,
        ];
      K.sweep(pts, X(y > 0 ? 0.5 : 0.35), X(y > 0 ? 0.5 : 0.35), UP, K.C8);
    };
    if (lod < 2) {
      //
      for (let i = 0; i < 10; i++) {
        const a0 = (i / 10) * TAU + 0.012,
          a1 = ((i + 1) / 10) * TAU - 0.012,
          mid = mix(xA, xj, i % 2 ? 0.45 : 0.6);
        for (const [p, q2, g] of [
          [xA + 0.4, mid, i % 3 ? 3 : 4],
          [mid + 0.25, xj - 1.4, i % 4 ? 3 : 4],
        ])
          Bt.put(g, () =>
            K.tile(
              (u, v, h) => {
                const x = mix(p, q2, v);
                return fair(x, kAt(x), mix(a0, a1, u), h / K.k);
              },
              X(0.1),
              3,
              4,
            ),
          );
      }
      Bt.put(5, () => {
        for (const y of [-1, 1]) K.box(W_(xA - 1.5, y * 4.45, -6.6), X(1.8), X(0.15), X(3.5));
      }); //
      Bt.put(7, () =>
        b.loft(
          [
            sec(xA + 5.2, kAt(xA + 5.2), 0.05),
            sec(xA + 5.3, kAt(xA + 5.3), 0.35),
            sec(xA + 6.1, kAt(xA + 6.1), 0.35),
            sec(xA + 6.3, kAt(xA + 6.3), 0.05),
          ],
          { crease: 0.5 },
        ),
      );
      for (const a of [0.7, 1.9, 2.5])
        Bt.put(2, () =>
          K.sweep(
            smoothSt.slice(0, -1).map(([x, k3]) => fair(x, k3, a, 0.35)),
            X(0.28),
            X(0.28),
            fair(xA, 1, a, 1).map((v, j) => v - fair(xA, 1, a, 0)[j]),
            K.C6,
          ),
        );
      if (!lod) {
        Bt.put(6, () => K.rod(W_(xA - 5.0, 3.3, -10), W_(xA - 5.0, 3.3, -3.4), X(0.1), K.C6));
        for (const z of [-10, -3.4]) Bt.put(6, () => K.rod(W_(xA - 4.3, 3.3, z), W_(xA - 5.0, 3.3, z), X(0.1), K.C6));
      }
    }
    Bt.flush([
      ['mli-gold', 'housing-avionics', { tint: [0.8, 0.76, 0.72] }],
      ['paint-white', 'housing-access', { tint: [0.8, 0.8, 0.8] }],
      ['steel', 'housing-feed', { tint: [1.3, 1.3, 1.3] }],
      ['mli-cloth', 'fairing-gores', { tint: [0.96, 0.96, 0.95] }],
      ['mli-cloth', 'fairing-gores-b', { tint: [0.88, 0.86, 0.83], age: 0.4 }],
      ['radiator', 'housing-radiators', { tint: [0.78, 0.8, 0.86] }],
      ['anodised-gold', 'housing-rail', {}],
      ['mli-silver', 'housing-silver', { tint: [0.75, 0.75, 0.77] }],
    ]);
    //
    {
      const sy = sg,
        zz = Z(zq(0.58)),
        xx = mainX(0.58);
      K.tank(xx - 13, xx + 7, 3.6, V(0, sy * 8.4, zz), 'mli-cloth', 'wing-tank', { n: 28, tint: [0.85, 0.85, 0.85] });
      K.use('steel', 'wing-cradles', () => {
        for (const d of [-8, 2.5]) {
          K.box(V(xx + d, sy * 5.6, zz), X(0.4), X(1.6), X(2.8));
          K.beam(V(xx + d, 0, zz), V(xx + d, sy * 4.4, zz), X(2.2), X(0.4), AX, K.CH);
        }
        K.beam(V(xx - 15.5, 0, zz), V(xx - 8, sy * 4.4, zz), X(0.3), X(0.4), AX, K.I);
      });
      const zr2 = Z(zq(0.4)),
        xr2 = mainX(0.4);
      K.use('paint-grey', 'wing-plant', () => K.box(V(xr2 + 9, -sy * 4.4, zr2), X(5), X(1.8), X(4.5), true), {
        tint: [1.3, 1.3, 1.3],
      });
      K.use('mli-silver', 'wing-plant-cover', () => K.box(V(xr2 + 1, -sy * 5.8, zr2), X(3), X(1.0), X(3.5), true), {
        tint: [0.8, 0.8, 0.8],
      });
    }
    b.colCapsule(V(oa + 4, 0, Z(span)), V(ob - 12, 0, Z(span)), X(pod));
    b.colBox(V((oa + ob) / 2 + 3, 0, Z(span / 2 + 10)), V((ob - oa) * 0.8, 20, span - 20));
    K.rcs(sg > 0 ? 'rcs-5' : 'rcs-6', V(mix(oa - 6, ob - 2, 0.5), pod + 1, Z(span)), UP, [0, 0, sg]);
  }
  K.berth('berth-3', V(x1 - 1, -1, hz - 1.5), [0, 0, 1]);
  K.berth('berth-4', V(x1 - 1, -1, -hz + 1.5), [0, 0, -1]);
}

export function build({ lod = 0, seed = 1, params = {} } = {}) {
  const H = layout(params),
    { P, k } = H;
  const b = new C.Builder('vessel', { lod, seed, size: P.length });
  const K = makeKit(b, lod, k);
  buildDrive(K, H);
  buildHull(K, H);
  buildFitout(K, H);
  buildCluster(K, H);
  for (const [n, c] of [
    ['berth-1', 6.0],
    ['berth-2', 9.6],
  ]) {
    const a = H.A(c);
    K.berth(n, H.surf(H.E[2], a, -0.5), H.nrm(a));
  }
  K.flushWindows();
  buildRotor(K, P, H.xh);
  //
  const start = H.xh + 50 * k,
    bs = k;
  const KB = makeKit(b, lod, bs);
  b.with(() => {
    b.move(start - 200 * bs, 0, 0);
    buildBow(KB, P, 200);
    KB.flushWindows();
  });
  b.body('root', { mass: 4.5e7 * k ** 3, material: 'assembly' });
  b.meta.spinRpm = 1;
  b.views.sort(
    (p, q) =>
      ['construction-bay', 'cassette-row', 'drive', 'bow'].indexOf(p.name) -
      ['construction-bay', 'cassette-row', 'drive', 'bow'].indexOf(q.name),
  );
  return b.build({ demo: (t) => ({ spin: (t * TAU) / 60 }) });
}
