import * as k from './kit.js';
import { turn, slabY, slabZ, rrect, fillet } from './fine.js';
import { outline } from './hull.js';
import { along as alongO } from './crew.js';
const { T, M, RY, RX, RZ, PI, TAU, X, Y, Z, lerp, madd, norm } = k;
import { blk, bx, gusset, surf, path as dpath, hose as dhose, along as dalong } from './deep.js';

const seg = (K, r) => (K.fine ? k.clamp(Math.round(r * 500), 8, 24) : k.clamp(Math.round(r * 300), 6, 12));
const at = (K, c, fn, rot = 0) => K.at(rot ? M(T(...c), RY(rot)) : T(...c), fn);
const rev = (K, m, prof, n) =>
  turn(K.g(m), prof, n ? Math.min(n, 24) : seg(K, Math.max(...prof.map((p) => p[0]))), { crease: 0.55 });
const plate = (K, m, w, d, y0, y1, c = [0, 0], r = 0.008, bev = 0.003) =>
  slabY(K, m, rrect(w, d, Math.min(r, w / 2 - 1e-3, d / 2 - 1e-3), K.L(3, 1), c[0], c[1]), y0, y1, K.fine ? bev : 0);
const rod = (K, m, a, b, r, n) => k.rod(K.g(m), a, b, r, n || seg(K, r), true);
const tube = (K, m, P, r, n) => k.tube(K.g(m), P, r, n || seg(K, r), { caps: true });
const bent = (K, m, P, r, bend = r * 2.5, n) => tube(K, m, k.filletPath(P, bend, K.L(4, 2)), r, n);
/*                              */
const along = (K, c, d, fn) => K.at(k.frameY(d, c, Math.abs(norm(d)[1]) < 0.9 ? Y : X), fn);
/*                    */
function bolt(K, c, r = 0.008, m = 'millT') {
  if (!K.fine && r < 0.007) return;
  at(
    K,
    c,
    () => {
      if (K.fine)
        turn(
          K.g('millK'),
          [
            [r * 1.6, 0],
            [r * 1.6, r * 0.25],
            [r, r * 0.3],
          ],
          10,
        );
      turn(
        K.g(m),
        [
          [r * 1.1, 0],
          [r * 1.1, r * 1.05],
          [r * 0.8, r * 1.3],
          [0, r * 1.3],
        ],
        6,
        { crease: 0.3 },
      );
    },
    c[0] * 37 + c[2] * 11,
  );
}
const bolts4 = (K, w, d, y, r, c = [0, 0]) => {
  for (const a of [-1, 1]) for (const b of [-1, 1]) bolt(K, [c[0] + (a * w) / 2, y, c[1] + (b * d) / 2], r);
};
/*                                  */
function fluted(K, m, r, y0, y1, n = 16, dep = 0.1, cap = true) {
  if (!K.fine) {
    turn(
      K.g(m),
      cap
        ? [
            [r, y0],
            [r, y1],
            [0, y1],
          ]
        : [
            [r, y0],
            [r, y1],
          ],
      10,
      { crease: 0.5 },
    );
    return;
  }
  const N = n * 4,
    e = Math.min((y1 - y0) * 0.15, r * 0.15),
    R = [0.9, 1, 1, 0.9],
    Ys = [y0, y0 + e, y1 - e, y1];
  surf(
    K.g(m),
    N,
    3,
    (i, j) => {
      const a = (i / N) * TAU,
        q = [1, 1, 1 - dep, 1 - dep][i % 4],
        rr = r * R[j] * (j % 3 ? q : 1);
      return [Math.cos(a) * rr, Ys[j], Math.sin(a) * rr, a * r, Ys[j]];
    },
    (x, y, z) => [x, 0, z],
    true,
  );
  if (cap)
    turn(
      K.g(m),
      [
        [r * 0.9, y1],
        [0, y1],
      ],
      n,
    );
}
/*                */
const band = (K, m, r, y0, y1, t = 0.004, n) =>
  rev(
    K,
    m,
    [
      [r - t, y0],
      [r, y0 + t * 0.6],
      [r, y1 - t * 0.6],
      [r - t, y1],
    ],
    n,
  );
/*                                                                                                    */
function plug(K, c, r, nut = 'millK', mark = 'pntY') {
  at(K, c, () => {
    plate(K, 'mill', r * 3.1, r * 3.1, 0, r * 0.3, [0, 0], r * 0.4, r * 0.08);
    if (K.fine) bolts4(K, r * 2.3, r * 2.3, r * 0.3, r * 0.2);
    rev(K, 'millT', [
      [r, r * 0.3],
      [r, r * 0.8],
    ]);
    fluted(K, nut, r * 1.35, r * 0.7, r * 1.9, 14, 0.1);
    band(K, mark, r * 1.4, r * 1.15, r * 1.45, r * 0.1);
    rev(K, 'millD', [
      [r, r * 1.9],
      [r, r * 2.4],
      [r * 0.7, r * 2.9],
      [r * 0.7, r * 3.3],
    ]);
    rev(K, 'rubber', [
      [r * 0.72, r * 3.2],
      [r * 0.6, r * 4.2],
      [0, r * 4.2],
    ]);
  });
  return [c[0], c[1] + r * 4.1, c[2]];
}
/*                                               */
function qd(K, c, r, m = 'millB') {
  at(K, c, () => {
    turn(
      K.g('millT'),
      [
        [r * 1.6, 0],
        [r * 1.6, r * 0.7],
        [r, r * 0.8],
      ],
      6,
      { crease: 0.3 },
    );
    rev(K, 'bright', [
      [r * 0.95, r * 0.7],
      [r * 0.95, r * 1.3],
    ]);
    fluted(K, m, r * 1.4, r * 1.2, r * 2.6, 12, 0.12);
    turn(
      K.g('brass'),
      [
        [r, r * 2.6],
        [r, r * 3.2],
        [r * 0.7, r * 3.3],
        [0, r * 3.3],
      ],
      6,
      { crease: 0.3 },
    );
  });
  return [c[0], c[1] + r * 3.2, c[2]];
}
/*                      */
const union = (K, c, d, r, m = 'brass') =>
  along(K, c, d, () => {
    turn(
      K.g(m),
      [
        [r * 1.1, -r * 1.2],
        [r * 1.7, -r],
        [r * 1.7, r],
        [r * 1.1, r * 1.2],
      ],
      6,
      { crease: 0.3 },
    );
    turn(
      K.g('millT'),
      [
        [r * 1.3, r * 1.1],
        [r * 1.4, r * 2],
        [r, r * 2.2],
      ],
      6,
      { crease: 0.3 },
    );
  });
/*                                    */
function rail(K, c, L, h, rot = 0, m = 'pntB', w = 0.03) {
  at(
    K,
    c,
    () => {
      k.sweep(
        K.g(m),
        k.filletPath(
          [
            [-L / 2, 0.01, 0],
            [-L / 2, h, 0],
            [L / 2, h, 0],
            [L / 2, 0.01, 0],
          ],
          Math.min(0.025, h * 0.5),
          K.L(5, 2),
        ),
        Z,
        w,
        w * 0.65,
        { ch: 0.45 },
      );
      for (const s of [-1, 1]) {
        plate(K, 'mill', w * 1.9, w * 1.6, 0, 0.01, [(s * L) / 2, 0], 0.008);
        plate(K, 'millD', w * 0.95, w * 1.2, 0.008, 0.03, [(s * L) / 2, 0], 0.005);
        for (const e of [-1, 1]) bolt(K, [s * (L / 2 + w * 0.7), 0.01, e * w * 0.45], 0.0045);
      }
    },
    rot,
  );
}
/*                                                                                              */
function stud(K, c, rot = 0, s = 1, m = 'millG') {
  at(
    K,
    c,
    () => {
      plate(K, m, 0.075 * s, 0.045 * s, 0, 0.018 * s, [0, 0], 0.01 * s);
      at(K, [0.018 * s, 0.018 * s, 0], () => fluted(K, 'millK', 0.014 * s, 0, 0.018 * s, 10, 0.18));
      blk(K, 'millD', 0.02 * s, 0.016 * s, 0.05 * s, [-0.015 * s, 0.022 * s, 0], 0.004);
      const R = 0.03 * s,
        x = -0.015 * s;
      bent(
        K,
        'bright',
        [
          [x - R * 0.6, 0.024 * s, 0.015],
          [x - R, 0.03 * s, 0.03 * s + R * 1.6],
          [x + R, 0.03 * s, 0.03 * s + R * 1.6],
          [x + R * 0.6, 0.024 * s, 0.015],
        ],
        0.0055 * s,
        0.014 * s,
      );
    },
    rot,
  );
}
/*                                                                            */
function track(K, x0, x1, y, z, w = 0.06) {
  const L = x1 - x0,
    cx = (x0 + x1) / 2;
  blk(K, 'millD', L, 0.006, w * 1.25, [cx, y + 0.003, z], 0.002);
  for (const e of [-1, 1]) blk(K, 'mill', L, 0.018, w * 0.3, [cx, y + 0.012, z + e * w * 0.33], 0.004);
  blk(K, 'dark', L - 0.006, 0.004, w * 0.4, [cx, y + 0.008, z], 0);
  const n = Math.floor(L / 0.0508);
  for (let i = 0; i < n; i++)
    at(K, [x0 + ((i + 0.5) * L) / n, y + 0.0215, z], () =>
      turn(
        K.g('dark'),
        [
          [w * 0.27, 0],
          [0, 0],
        ],
        K.L(12, 6),
      ),
    );
  for (const x of [x0, x1]) blk(K, 'millK', 0.016, 0.026, w * 1.1, [x, y + 0.013, z], 0.004);
}
/*                                                                */
function handle(K, top, a, b, lift = 0.05, m = 'webG', w = 0.04, grip = 'rubber') {
  const d = norm([b[0] - a[0], 0, b[1] - a[1]]),
    side = [-d[2], 0, d[0]],
    n = K.L(14, 6),
    P = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      x = lerp(a[0], b[0], t),
      z = lerp(a[1], b[1], t),
      e = Math.sin(t * PI);
    P.push([x, top(x, z) + 0.004 + lift * Math.min(1, e * 1.8), z]);
  }
  k.sweep(K.g(m), P, side, w, 0.008, { ch: 0.3 });
  if (grip)
    k.sweep(K.g(grip), P.slice(Math.round(n * 0.3), Math.round(n * 0.7) + 1), side, w + 0.008, 0.02, { ch: 0.5 });
  for (const [p, s] of [
    [a, -1],
    [b, 1],
  ]) {
    const Q = [0, 1, 2, 3].map((i) => {
      const x = p[0] + d[0] * s * (i * 0.012 - 0.01),
        z = p[1] + d[2] * s * (i * 0.012 - 0.01);
      return [x, top(x, z) + 0.006, z];
    });
    k.sweep(K.g(m), Q, side, w + 0.012, 0.008, { ch: 0.2 });
  }
}
/*                                                                   */
function zip(K, top, a, b, t0 = 0.7, tape = 'fabK', pull = 'pntY') {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
    d = [(b[0] - a[0]) / L, 0, (b[1] - a[1]) / L],
    side = [-d[2], 0, d[0]],
    n = Math.max(4, Math.round(L / K.L(0.02, 0.06)));
  const P = (t, o = 0.005) => {
    const x = lerp(a[0], b[0], t),
      z = lerp(a[1], b[1], t);
    return [x, top(x, z) + o, z];
  };
  const Q = Array.from({ length: n + 1 }, (_, i) => P(i / n, 0.009));
  k.sweep(K.g(tape), Q, side, 0.034, 0.008, { ch: 0.2 });
  k.sweep(
    K.g('millT'),
    Q.map((p) => [p[0], p[1] + 0.005, p[2]]),
    side,
    0.01,
    0.006,
    { ch: 0.3 },
  );
  const rot = Math.atan2(-d[2], d[0]);
  at(
    K,
    P(t0, 0.014),
    () => {
      blk(K, 'bright', 0.03, 0.014, 0.024, [0, 0.006, 0], 0.004);
      blk(K, pull, 0.045, 0.008, 0.02, [0.032, 0.01, 0.003], 0.003);
    },
    rot,
  );
}
/*                                       */
function web(K, top, a, b, m = 'webG', w = 0.04, o = 0.008) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
    d = [(b[0] - a[0]) / L, 0, (b[1] - a[1]) / L],
    n = Math.max(3, Math.round(L / K.L(0.02, 0.06)));
  k.sweep(
    K.g(m),
    Array.from({ length: n + 1 }, (_, i) => {
      const x = lerp(a[0], b[0], i / n),
        z = lerp(a[1], b[1], i / n);
      return [x, top(x, z) + o, z];
    }),
    [-d[2], 0, d[0]],
    w,
    0.008,
    { ch: 0.3 },
  );
}
/*                                        */
function buckle(K, c, w = 0.045, rot = 0, m = 'millK') {
  at(
    K,
    c,
    () => {
      for (const e of [-1, 1])
        K.at(M(T(e * (w / 2 + 0.007), 0, 0), RY(PI / 2)), () =>
          slabZ(
            K,
            'mill',
            fillet(
              [
                [-0.045, -0.006],
                [0.045, -0.006],
                [0.04, 0.016],
                [0.005, 0.03],
                [-0.04, 0.018],
              ],
              0.006,
              K.L(2, 1),
            ),
            0.008,
            0.002,
          ),
        );
      for (const e of [-1, 1])
        rod(K, 'bright', [-w / 2 - 0.012, 0.008, e * 0.036], [w / 2 + 0.012, 0.008, e * 0.036], 0.006, 8);
      blk(K, m, w, 0.014, 0.06, [0, 0.022, 0.008], 0.005);
      blk(K, 'pntY', w * 0.8, 0.008, 0.016, [0, 0.031, 0.03], 0.003);
    },
    rot,
  );
}
/*                                         */
function hook(K, c, rot = 0, s = 1.3) {
  at(
    K,
    c,
    () => {
      const S = (v) => v * s;
      plate(K, 'mill', S(0.06), S(0.03), 0, S(0.018), [0, 0], S(0.01));
      plate(K, 'millG', S(0.025), S(0.036), S(0.002), S(0.022), [-S(0.005), 0], S(0.005));
      tube(
        K,
        'bright',
        k.arr(K.L(14, 7), (t) => {
          const a = lerp(-PI / 2, PI * 0.85, t);
          return [S(0.05 + Math.cos(a) * 0.026), S(0.01), S(Math.sin(a) * 0.026)];
        }),
        S(0.0065),
      );
      at(K, [-S(0.045), S(0.01), 0], () => k.torus(K.g('bright'), S(0.014), S(0.005), K.L(12, 6), 5));
    },
    rot,
  );
}
/*                                                                                                                  */
function restraint(
  K,
  p,
  d,
  hw,
  hh,
  y0,
  { w = 0.05, m = 'millD', strap = 'mill', grip = 'pntY', legs = true, t = 1 } = {},
) {
  const dd = norm([d[0], 0, d[2]]);
  K.at(k.frameX(dd, Y, [p[0], 0, p[2]]), () => {
    const e = hw + 0.006 * t,
      top = p[1] - hh * 0.75,
      n = K.L(14, 6);
    if (legs) {
      plate(K, m, w * 1.7, 2 * e + 0.07 * t, y0, y0 + 0.012);
      for (const s of [-1, 1]) bolt(K, [0, y0 + 0.012, s * (e + 0.02 * t)], Math.min(0.008, w * 0.18));
      if (top - y0 > 0.02)
        for (const s of [-1, 1])
          K.at(M(T(s * w * 0.35, 0, 0), RY(PI / 2)), () =>
            slabZ(
              K,
              m,
              [
                [-e - 0.008, y0 + 0.01],
                [e + 0.008, y0 + 0.01],
                [hw * 0.85, top + 0.005],
                [-hw * 0.85, top + 0.005],
              ],
              Math.max(0.006, w * 0.2),
              0.002,
            ),
          );
      bx(K, m, -w * 0.6, Math.max(y0, top - 0.014), -e - 0.006, w * 0.6, p[1] - hh * 0.1, e + 0.006, 0.004);
    }
    const arc = (g, a0 = 0, a1 = PI) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const a = lerp(a0, a1, i / n);
        return [0, p[1] + Math.sin(a) * (hh + g), Math.cos(a) * (hw + g)];
      });
    const a0 = legs ? -0.3 : -PI / 2,
      a1 = legs ? PI + 0.3 : PI * 1.5;
    k.sweep(K.g('rubber'), arc(0.003 * t, a0, a1), X, w * 1.25, 0.008 * t, { ch: 0.2 });
    k.sweep(K.g(strap), arc(0.009 * t, a0, a1), X, w, 0.008 * t, { ch: 0.3 });
    const yc = p[1] + hh + 0.012 * t;
    blk(K, 'millK', w * 0.9, 0.012 * t, Math.min(0.06, hw * 1.1), [0, yc + 0.005 * t, 0], 0.003);
    blk(K, grip, w * 0.6, 0.01 * t, Math.min(0.04, hw * 0.7), [0, yc + 0.015 * t, hw * 0.15], 0.003);
    rod(K, 'bright', [-w * 0.55, yc + 0.01 * t, -hw * 0.2], [w * 0.55, yc + 0.01 * t, -hw * 0.2], 0.005 * t, 8);
  });
}
/*                                                        */
function sleeve(K, m, W, s0, s1, r, sides, squash = 1) {
  const j0 = Math.max(0, Math.round((s0 / W.L) * W.n)),
    j1 = Math.min(W.n, Math.max(j0 + 1, Math.round((s1 / W.L) * W.n))),
    n = j1 - j0;
  const S = {
    P: W.P.slice(j0, j1 + 1),
    n,
    L: ((j1 - j0) / W.n) * W.L,
    F: { T: W.F.T.slice(j0, j1 + 1), N: W.F.N.slice(j0, j1 + 1), B: W.F.B.slice(j0, j1 + 1) },
  };
  if (typeof r === 'number') {
    const e = Math.min(0.004, S.L * 0.2),
      P2 = [S.P[0], ...S.P, S.P[n]],
      F2 = {};
    for (const q of ['T', 'N', 'B']) F2[q] = [S.F[q][0], ...S.F[q], S.F[q][n]];
    P2[1] = madd(S.P[0], S.F.T[0], e);
    P2[n + 1] = madd(S.P[n], S.F.T[n], -e);
    dhose(K, m, { P: P2, F: F2, n: n + 2, L: S.L }, (s, a, j) => (j === 0 || j === n + 2 ? r * 0.8 : r), sides, {
      squash,
    });
    return S;
  }
  dhose(K, m, S, r, sides, { squash });
  return S;
}
const jAt = (W, t) => Math.max(0, Math.min(W.n, Math.round(t * W.n)));
/*                                                                                   */
export function umbilical(K, W, r, y0, o) {
  if (K.far || !o) return;
  const n = K.L(20, 10);
  if (o.boot) {
    const s0 = r * 2.6,
      s1 = s0 + o.boot;
    sleeve(
      K,
      'rubber',
      W,
      s0,
      s1,
      (s) => {
        const t = s / o.boot;
        return r * (1.2 - 0.05 * t + (K.fine ? 0.06 * Math.max(0, Math.sin((s / 0.06) * TAU)) : 0.03));
      },
      n,
    );
    sleeve(K, 'millG', W, s1 - 0.015, s1 + 0.025, r * 1.2, n);
  }
  for (const t of o.hold || []) {
    const j = jAt(W, t),
      p = W.P[j];
    restraint(K, p, W.F.T[j], r * 1.1, r * 1.1, typeof y0 === 'function' ? y0(p) : y0, {
      w: r * 1.3,
      m: 'millK',
      strap: 'millD',
      grip: 'pntY',
    });
  }
  for (const [t, m, l = 0.07] of o.ids || []) {
    const s = t * W.L;
    sleeve(K, m, W, s, s + l, r * 1.13, n);
    for (const e of [s - 0.012, s + l - 0.006]) sleeve(K, 'fabK', W, e, e + 0.018, r * 1.155, n);
  }
}
/*                                                                                            */
export function harness(K, W, hw, hh, y0, o) {
  if (K.far || !o) return;
  for (const t of o.hold || []) {
    const j = jAt(W, t),
      p = W.P[j];
    restraint(K, p, W.F.T[j], hw * 1.06, hh * 1.08, typeof y0 === 'function' ? y0(p) : y0, {
      t: o.t || 0.7,
      w: o.w || 0.035,
      m: 'millK',
      strap: o.strap || 'millT',
      grip: o.grip || 'millG',
      legs: o.legs ?? true,
    });
  }
  for (const [a, b, m = 'fabG'] of o.wrap || []) {
    const s0 = a * W.L,
      s1 = b * W.L,
      R = hw * 1.2;
    sleeve(K, m, W, s0, s1, (s) => R * (1 + (K.fine ? 0.05 * Math.sin(s * 160) : 0)), K.L(16, 8), (hh / hw) * 1.15);
    for (const s of [s0, s1 - 0.02]) sleeve(K, 'fabK', W, s, s + 0.02, R * 1.08, K.L(16, 8), (hh / hw) * 1.15);
  }
  for (const e of o.end || []) {
    const j = e ? W.n : 0,
      d = k.mul(W.F.T[j], e ? -1 : 1),
      R = Math.max(hh * 1.5, hw * 0.8);
    along(K, W.P[j], d, () => {
      plate(K, 'millS', R * 3, R * 3, -0.012, 0.004, [0, 0], 0.008);
      if (K.fine) bolts4(K, R * 2.4, R * 2.4, 0.004, 0.005);
      fluted(K, 'millK', R * 1.25, 0.004, 0.04, 16, 0.1);
      band(K, 'pntY', R * 1.3, 0.016, 0.026, 0.003);
      rev(K, 'millD', [
        [R * 1.1, 0.04],
        [R * 1.05, 0.07],
        [R * 0.9, 0.09],
      ]);
    });
  }
}

/*                                                                                               */
function valve(K, c, r = 0.06, rot = 0) {
  at(
    K,
    c,
    () => {
      rev(
        K,
        'millS',
        [
          [r * 1.45, 0],
          [r * 1.45, r * 0.16],
          [r * 1.38, r * 0.22],
          [r, r * 0.22],
        ],
        32,
      );
      for (let i = 0; i < 8; i++)
        bolt(K, [Math.cos((i * TAU) / 8) * r * 1.2, r * 0.22, Math.sin((i * TAU) / 8) * r * 1.2], r * 0.1);
      rev(K, 'dark', [
        [r * 0.92, r * 0.2],
        [r * 0.92, r * 0.75],
      ]);
      for (let i = 0; i < 12; i++)
        K.at(RY((i / 12) * TAU), () => k.box(K.g('mill'), r * 0.12, r * 0.55, r * 0.16, [r * 0.95, r * 0.48, 0]));
      rev(K, 'mill', [
        [r * 0.9, r * 0.72],
        [r * 1.05, r * 0.74],
        [r * 1.05, r * 0.9],
        [r * 0.8, r * 0.95],
      ]);
      fluted(K, 'millK', r * 0.75, r * 0.93, r * 1.35, 18, 0.1);
      rev(K, 'bright', [
        [r * 0.25, r * 1.3],
        [r * 0.25, r * 1.6],
        [0, r * 1.6],
      ]);
      blk(K, 'pntR', r * 2.1, r * 0.28, r * 0.42, [0, r * 1.6, 0], r * 0.1);
    },
    rot,
  );
}
/*                                 */
function gauge(K, c, r, a = 0.7) {
  at(K, c, () => {
    rev(
      K,
      'millK',
      [
        [r * 1.35, 0],
        [r * 1.35, r * 0.2],
        [r * 1.18, r * 0.25],
        [r * 1.18, r * 0.6],
        [r * 1.08, r * 0.7],
        [r, r * 0.6],
        [r, r * 0.45],
      ],
      28,
    );
    turn(
      K.g('pntW'),
      [
        [r * 1.02, r * 0.48],
        [0, r * 0.48],
      ],
      24,
    );
    for (let i = 0; i < 9; i++)
      K.at(RY(-0.6 + i * 0.55), () =>
        k.box(K.g(i > 6 ? 'pntR' : 'dark'), r * 0.22, 0.002, r * 0.08, [r * 0.78, r * 0.49, 0]),
      );
    K.at(RY(a), () => k.box(K.g('pntR'), r * 0.9, 0.004, r * 0.12, [r * 0.3, r * 0.53, 0]));
    rev(
      K,
      'dark',
      [
        [r * 0.14, r * 0.48],
        [r * 0.12, r * 0.58],
        [0, r * 0.58],
      ],
      10,
    );
  });
}
/*                                        */
function lever(K, c, rot, l = 0.12, m = 'pntY') {
  at(
    K,
    c,
    () => {
      rev(K, 'millS', [
        [0.04, 0],
        [0.04, 0.01],
        [0.03, 0.014],
      ]);
      turn(
        K.g('brass'),
        [
          [0.024, 0.01],
          [0.024, 0.035],
          [0.015, 0.04],
        ],
        6,
        { crease: 0.3 },
      );
      rev(K, 'millK', [
        [0.022, 0.035],
        [0.022, 0.058],
        [0, 0.06],
      ]);
      slabY(
        K,
        m,
        fillet(
          [
            [-0.015, -0.014],
            [l, -0.011],
            [l, 0.011],
            [-0.015, 0.014],
          ],
          0.005,
          2,
        ),
        0.044,
        0.058,
        0.003,
        { bot: true },
      );
      blk(K, 'rubber', l * 0.45, 0.024, 0.032, [l * 0.78, 0.051, 0], 0.008);
    },
    rot,
  );
}
/*                                                             */
export function socket(K, c, r, h) {
  if (K.far) return;
  at(K, c, () => {
    rev(
      K,
      'millD',
      [
        [r * 1.26, -0.004],
        [r * 1.26, 0.012],
        [r * 1.2, 0.02],
        [r * 1.1, 0.02],
      ],
      32,
    );
    for (let i = 0; i < 8; i++)
      bolt(K, [Math.cos((i * TAU) / 8 + 0.4) * r * 1.19, 0.02, Math.sin((i * TAU) / 8 + 0.4) * r * 1.19], 0.006);
    fluted(K, 'millG', r * 1.2, h * 0.4, h * 0.82, 20, 0.06, false);
    rev(K, 'millG', [
      [r * 1.0, h * 0.4],
      [r * 1.1, h * 0.4],
    ]);
    rev(K, 'millG', [
      [r * 1.1, h * 0.82],
      [r * 1.0, h * 0.82],
    ]);
    rev(
      K,
      'millK',
      [
        [r * 0.64, 0.02],
        [r * 0.64, h + 0.02],
        [r * 0.8, h + 0.025],
        [r * 0.8, h + 0.05],
        [r * 0.7, h + 0.06],
        [0, h + 0.06],
      ],
      28,
    );
    rev(K, 'bright', [
      [r * 0.3, h + 0.06],
      [r * 0.3, h + 0.1],
      [0, h + 0.1],
    ]);
    K.at(RY(0.5), () => {
      blk(K, 'pntY', r * 2.3, 0.026, 0.034, [0, h + 0.1, 0], 0.01);
      for (const s of [-1, 1]) blk(K, 'rubber', r * 0.6, 0.032, 0.04, [s * r * 0.85, h + 0.1, 0], 0.01);
    });
    K.at(RY(PI * 0.75), () => {
      blk(K, 'millK', 0.03, 0.03, 0.03, [r * 1.2, h * 0.6, 0], 0.006);
      bent(
        K,
        'pntR',
        [
          [r * 1.25, h * 0.6, 0],
          [r * 1.45, h * 0.6, 0],
          [r * 1.45, h * 0.6, 0.06],
        ],
        0.009,
        0.015,
      );
    });
  });
}
/*                                                                                                     */
const shelf = (K, c, fn) => K.at(M(T(...c), RX(-PI / 2)), fn);
/*                                                              */
function jbox(K, w, h, d, m = 'pntG', n = 2) {
  plate(K, 'millD', w + 0.04, d + 0.02, 0, 0.01, [0, 0], 0.008);
  for (const e of [-1, 1]) bolt(K, [e * (w / 2 + 0.01), 0.01, 0], 0.007);
  blk(K, m, w, h, d, [0, h / 2 + 0.008, 0], 0.01);
  blk(K, 'dark', w + 0.003, 0.005, d + 0.003, [0, h - 0.012, 0], 0);
  bolts4(K, w - 0.03, d - 0.03, h + 0.008, 0.006);
  const out = [];
  for (let i = 0; i < n; i++)
    out.push(
      plug(
        K,
        [((i - (n - 1) / 2) * w) / n, h + 0.008, 0],
        Math.min(0.02, d * 0.2),
        'millK',
        ['pntY', 'millB', 'pntR'][i % 3],
      ),
    );
  return out;
}
/*                                   */
function reel(K, c, r = 0.06, rot = 0) {
  at(
    K,
    c,
    () => {
      plate(K, 'millD', r * 1.2, r * 2.9, 0, 0.014, [0, 0], 0.01);
      for (const e of [-1, 1]) bolt(K, [0, 0.014, e * r * 1.2], 0.007);
      rev(
        K,
        'pntW',
        [
          [r * 0.9, 0.014],
          [r, 0.022],
          [r, 0.03],
        ],
        28,
      );
      rev(
        K,
        'cable',
        [
          [r * 0.85, 0.03],
          [r * 0.88, 0.045],
          [r * 0.85, 0.06],
        ],
        28,
      );
      rev(
        K,
        'pntW',
        [
          [r * 0.85, 0.06],
          [r, 0.062],
          [r, 0.072],
          [r * 0.9, 0.08],
          [0, 0.08],
        ],
        28,
      );
      band(K, 'millG', r * 1.02, 0.062, 0.072, 0.004, 28);
      fluted(K, 'millK', r * 0.4, 0.078, 0.1, 12, 0.15);
      hook(K, [r * 0.2, 0.02, r * 1.9], -PI / 2, 1.1);
      tube(
        K,
        'cable',
        k.spline(
          [
            [r * 0.8, 0.045, r * 0.3],
            [r * 0.9, 0.04, r * 1.1],
            [r * 0.2, 0.03, r * 1.3],
          ],
          4,
        ),
        0.005,
        6,
      );
    },
    rot,
  );
}
/*                    */
export function forward(K, up, lp, bags) {
  if (K.far) return;
  const cy = up + 0.095,
    cx = -0.53,
    cz = 0.9;
  rail(K, [-0.262, up + 0.09 + 0.04, 0.9], 0.26, 0.055, PI / 2, 'pntB', 0.028);
  for (const [f, a, m] of [
    [0.12, 0.6, 'millK'],
    [0.26, -0.8, 'millK'],
    [0.39, 1.4, 'millB'],
  ])
    at(K, [cx + 0.56 * f, cy, cz + 0.36 * 0.08], () => {
      rev(K, 'millG', [
        [0.027, 0],
        [0.027, 0.006],
        [0.02, 0.008],
      ]);
      fluted(K, m, 0.022, 0.006, 0.04, 12, 0.16);
      K.at(RY(a), () => {
        blk(K, m, 0.015, 0.022, 0.054, [0, 0.047, 0], 0.005);
        k.box(K.g('pntW'), 0.007, 0.003, 0.022, [0, 0.0585, -0.013]);
      });
    });
  at(K, [cx + 0.56 * 0.34, cy, cz + 0.36 * 0.32], () => {
    plate(K, 'pntY', 0.08, 0.08, 0, 0.006);
    for (const s of [-1, 1])
      K.at(M(T(s * 0.032, 0, 0), RY(PI / 2)), () =>
        slabZ(
          K,
          'millT',
          fillet(
            [
              [-0.036, 0],
              [0.036, 0],
              [0.032, 0.045],
              [-0.02, 0.055],
              [-0.036, 0.03],
            ],
            0.006,
            2,
          ),
          0.007,
          0.002,
        ),
      );
    rod(K, 'bright', [-0.038, 0.012, -0.03], [0.038, 0.012, -0.03], 0.005, 8);
    K.at(M(T(0, 0.012, -0.03), RX(-0.12)), () => blk(K, 'pntR', 0.052, 0.014, 0.07, [0, 0.032, 0.032], 0.006));
  });
  for (const i of [3, 4, 5]) {
    const x = cx - 0.56 * 0.36 + i * 0.056,
      z = cz + 0.36 * 0.32;
    for (const s of [-1, 1]) blk(K, 'millK', 0.007, 0.048, 0.052, [x + s * 0.022, cy + 0.024, z], 0.002);
    at(K, [x, cy + 0.026, z - 0.008], () =>
      rev(
        K,
        i === 4 ? 'pntW' : 'pntY',
        [
          [0.008, -0.01],
          [0.009, 0.014],
          [0, 0.018],
        ],
        10,
      ),
    );
  }
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 2; j++)
      at(K, [cx + 0.56 * 0.08 + i * 0.042, cy, cz - 0.108 + j * 0.06], () => {
        turn(
          K.g('millT'),
          [
            [0.015, 0],
            [0.015, 0.008],
            [0.01, 0.01],
          ],
          6,
          { crease: 0.3 },
        );
        rev(
          K,
          'rubber',
          [
            [0.01, 0.008],
            [0.01, 0.03],
            [0.008, 0.033],
            [0, 0.033],
          ],
          10,
        );
        band(K, (i + j) % 3 ? 'pntW' : 'pntR', 0.0108, 0.014, 0.022, 0.002, 10);
      });
  const uy = lp + 0.136,
    ux = 0.3 - 0.5 * 0.62 * 0.48;
  gauge(K, [ux - 0.07, uy, 1.33 - 0.44 * 0.17], 0.042, 2.2);
  for (let j = 0; j < 2; j++)
    at(K, [ux + 0.02 + j * 0.055, uy + 0.024, 1.33 - 0.44 * 0.2 + (j ? 0.008 : -0.008)], () =>
      rev(
        K,
        j ? 'pntR' : 'pntW',
        [
          [0.009, -0.012],
          [0.01, 0.016],
          [0, 0.02],
        ],
        10,
      ),
    );
  lever(K, [ux + 0.09, uy + 0.004, 1.33 + 0.44 * 0.16], -PI / 2, 0.1);
  K.at(M(T(-0.012, lp + 0.1, 1.38), RZ(PI / 2)), () => {
    plate(K, 'millD', 0.07, 0.18, -0.004, 0.01, [0, 0], 0.01);
    qd(K, [0, 0.01, -0.045], 0.014, 'pntR');
    qd(K, [0, 0.01, 0.045], 0.014, 'millB');
  });
  const fy = 0.12 * K.f(1.3);
  at(K, [-0.55, fy, 1.455], () => {
    for (const x of [-0.07, 0.09]) {
      plate(K, 'millK', 0.036, 0.07, -0.07, 0.012, [x, 0], 0.006);
      for (const e of [-1, 1]) blk(K, 'millK', 0.028, 0.04, 0.01, [x, 0.03, e * 0.026], 0.004);
    }
    along(K, [-0.15, 0.034, 0], X, () => {
      rev(K, 'bright', [
        [0, 0],
        [0.014, 0],
        [0.014, 0.18],
      ]);
      fluted(K, 'rubber', 0.019, 0.17, 0.31, 12, 0.12);
      rev(K, 'millG', [
        [0.014, 0.155],
        [0.021, 0.16],
        [0.021, 0.175],
        [0.018, 0.18],
      ]);
      rev(K, 'millD', [
        [0.019, 0.31],
        [0.02, 0.318],
        [0.016, 0.33],
        [0, 0.33],
      ]);
    });
    at(K, [-0.15, 0.014, 0], () => {
      rev(
        K,
        'millT',
        [
          [0, 0],
          [0.028, 0],
          [0.03, 0.03],
          [0.024, 0.04],
          [0, 0.04],
        ],
        20,
      );
      rev(
        K,
        'pntR',
        [
          [0.013, 0.04],
          [0.011, 0.05],
          [0, 0.05],
        ],
        12,
      );
    });
  });
  const hm = 0.15 * K.f(1.3);
  at(K, [-0.025, hm, 1.63], () => {
    plate(K, 'millD', 0.08, 0.12, -0.01, 0.012, [0, 0], 0.012);
    bolts4(K, 0.045, 0.08, 0.012, 0.009);
  });
  const hf = (0.15 / K.f(0.4)) * K.f(1.3);
  track(K, -0.45, 0.05, hf, 2.12, 0.07);
  for (const [x, m] of [
    [-0.3, 'millG'],
    [-0.14, 'millG'],
  ])
    stud(K, [x, hf + 0.02, 2.12], PI / 2, 1.1, m);
  shelf(K, [-0.16, 0.1, 2.06], () => {
    plate(K, 'millS', 0.3, 0.2, -0.01, 0.006, [0, 0], 0.01);
    at(K, [-0.06, 0.006, 0.01], () => jbox(K, 0.13, 0.04, 0.1, 'millW', 2));
    valve(K, [0.09, 0.006, 0.01], 0.04, 0.5);
  });
  const [b0, b1] = bags;
  handle(K, b1, [0.09, 2.33], [0.2, 2.33], 0.035, 'webK', 0.04);
  zip(K, b1, [0.09, 2.265], [0.2, 2.265], 0.3);
  web(K, b0, [-0.406, 2.23], [-0.406, 2.4], 'webG', 0.05, 0.014);
  buckle(K, [-0.406, b0(-0.406, 2.3) + 0.02, 2.3], 0.05);
  const hs = 0.12 * K.f(1.3);
  at(K, [0.935, hs, 1.22], () => {
    plate(K, 'millD', 0.11, 0.32, -0.01, 0.03, [0, 0], 0.012);
    bolts4(K, 0.08, 0.28, 0.03, 0.007);
    gauge(K, [0, 0.03, -0.075], 0.034, 1.0);
    lever(K, [0, 0.03, 0.03], -PI / 2, 0.1);
  });
  for (const [x, m] of [
    [0.92, 'pipe'],
    [0.965, 'pipeW'],
  ]) {
    rod(K, m, [x, hs + 0.016, 0.7], [x, hs + 0.016, 1.07], 0.013, 12);
    union(K, [x, hs + 0.016, 1.03], Z, 0.013);
  }
  at(K, [0.942, hs, 0.9], () => {
    blk(K, 'millK', 0.09, 0.036, 0.03, [0, 0.018, 0], 0.005);
    bolt(K, [0, 0.036, 0], 0.007);
  });
  reel(K, [0.735, 0, 1.3], 0.048);
}
/*                                                      */
export function side(K, bag, cs, bl) {
  if (K.far) return;
  const hs = 0.1 * K.f(1.3);
  {
    const P = [
      [-0.24, 0.14, 0.925],
      [-0.23, 0.19, 0.865],
      [-0.14, 0.22, 0.85],
      [-0.05, 0.19, 0.865],
      [-0.04, 0.14, 0.925],
    ];
    const Q = k.spline(P, 5);
    k.sweep(K.g('webG'), Q, Y, 0.045, 0.01, { ch: 0.3 });
    k.sweep(K.g('rubber'), Q.slice(6, 15), Y, 0.052, 0.024, { ch: 0.5 });
  }
  {
    const Q = k.spline(
      [
        [-0.25, 0.27, 0.912],
        [-0.14, 0.275, 0.905],
        [-0.03, 0.27, 0.912],
      ],
      5,
    );
    k.sweep(K.g('fabK'), Q, Y, 0.03, 0.014, { ch: 0.2 });
    k.sweep(
      K.g('millT'),
      Q.map((q) => [q[0], q[1], q[2] - 0.007]),
      Y,
      0.01,
      0.008,
      { ch: 0.2 },
    );
    blk(K, 'bright', 0.026, 0.022, 0.014, [-0.08, 0.273, 0.898], 0.004);
    blk(K, 'pntY', 0.045, 0.018, 0.008, [-0.115, 0.276, 0.893], 0.003);
  }
  handle(K, cs, [-0.62, 1.36], [-0.62, 1.2], 0.045, 'webG', 0.04);
  web(K, cs, [-0.532, 0.98], [-0.532, 1.42], 'webG', 0.05, 0.014);
  for (const z of [1.1, 1.3]) buckle(K, [-0.532, cs(-0.532, z) + 0.02, z], 0.05);
  for (const [z, zb] of [
    [1.07, 1.065],
    [1.32, 1.31],
  ]) {
    const a = [-0.5, cs(-0.5, z) + 0.012, z],
      a2 = [-0.43, cs(-0.43, z) + 0.012, z],
      b = [-0.27, bag(-0.27, zb) + 0.016, zb],
      m = [-0.36, (a2[1] + b[1]) / 2, (z + zb) / 2];
    k.sweep(K.g('webG'), k.spline([a, a2, m, b], 5), Z, 0.036, 0.008, { ch: 0.3 });
    hook(K, [m[0], m[1] + 0.002, m[2]], 0, 1.1);
  }
  stud(K, [0.1, hs + 0.018, 1.0], PI / 2, 0.9);
  stud(K, [0.1, hs + 0.018, 1.36], PI / 2, 0.9, 'millB');
  shelf(K, [0.02, 0.11, 1.565], () => {
    plate(K, 'millS', 0.3, 0.22, -0.01, 0.006, [0, 0], 0.01);
    at(K, [-0.06, 0.006, 0.05], () => jbox(K, 0.13, 0.025, 0.08, 'pntG', 2));
    at(K, [0.09, 0.006, 0.04], () => {
      plate(K, 'millD', 0.07, 0.11, 0, 0.015);
      qd(K, [0, 0.015, -0.027], 0.014, 'millB');
      qd(K, [0, 0.015, 0.027], 0.014, 'pntR');
    });
  });
  shelf(K, [-0.15, 0.09, 2.07], () => {
    plate(K, 'millS', 0.26, 0.18, -0.01, 0.006, [0, 0], 0.01);
    track(K, -0.11, 0.11, 0.006, -0.04, 0.055);
    stud(K, [-0.03, 0.026, -0.04], 0, 0.9);
  });
  buckle(K, [-0.13, bl(-0.13, 1.84) + 0.01, 1.84], 0.04, PI / 2);
}
/*                                          */
export function floor(K) {
  if (K.far) return;
  for (const y of [1.22, 1.5])
    at(K, [1.17, y, 1.1], () => {
      band(K, 'rubber', 0.094, -0.04, 0.04, 0.014, 28);
      band(K, 'mill', 0.101, -0.028, 0.028, 0.008, 28);
      K.at(RY(-PI * 0.8), () => {
        for (const s of [-1, 1]) blk(K, 'millD', 0.035, 0.056, 0.014, [0.112, 0, s * 0.024], 0.004);
        rod(K, 'bright', [0.118, 0, -0.05], [0.118, 0, 0.05], 0.006, 8);
        along(K, [0.118, 0, 0.034], Z, () => fluted(K, 'pntY', 0.016, 0, 0.02, 8, 0.2));
      });
      if (y < 1.4) {
        bx(K, 'millD', 0.09, -0.03, -0.05, 0.24, 0.03, 0.05, 0.006);
        bx(K, 'millS', 0.2, -0.1, -0.1, 0.24, 0.1, 0.1, 0.006);
        for (const s of [-1, 1])
          slabZ(
            K,
            'millS',
            [
              [0.21, s * 0.025],
              [0.11, s * 0.025],
              [0.21, s * 0.09],
            ],
            0.012,
            0.002,
          );
      }
    });
  at(K, [1.168, 1.36, 1.1], () => {
    band(K, 'fabW', 0.093, -0.05, 0.05, 0.012, 28);
    band(K, 'pntB', 0.096, -0.015, 0.015, 0.005, 28);
  });
  const O = (d) => outline(1.25 + 2 * d, 1.1 + 2 * d, Math.max(0.04, 0.3 + d), 10, 8);
  for (const [u, v] of alongO(O(-0.03), 40))
    if (u > 0.0 && u < 0.6 && v > 0.1 && Math.abs(u - 0.16) > 0.06) bolt(K, [u, 0.18, v], 0.012);
  for (const [u, v] of alongO(O(0.27), 48))
    if ((u > 0.6 && v > -0.35 && v < 0.15) || (u > 0.0 && u < 0.4 && v > 0.5)) bolt(K, [u, 0.11, v], 0.01);
  at(K, [0.25, 0.08, 0.22], () => {
    fluted(K, 'millG', 0.092, 0.03, 0.07, 24, 0.06, false);
    rev(K, 'millG', [
      [0.084, 0.07],
      [0.08, 0.07],
    ]);
  });
}

const wallB = (K, c, n, fn) => K.at(k.basis(k.cross(n, [0, -1, 0]), n, [0, -1, 0], c), fn);
/*                                                   */
function rodEnd(K, c, r, rot = 0, m = 'millG') {
  at(
    K,
    c,
    () => {
      rev(K, m, [
        [r, -r * 0.4],
        [r, r * 0.4],
        [r * 0.55, r * 0.45],
      ]);
      rev(K, 'bright', [
        [r * 0.55, r * 0.3],
        [r * 0.5, r * 0.7],
        [0, r * 0.75],
      ]);
      along(K, [0, 0, 0], X, () => {
        rev(K, m, [
          [r * 0.5, r * 0.7],
          [r * 0.35, r * 2.2],
        ]);
        turn(
          K.g('millK'),
          [
            [r * 0.6, r * 1.8],
            [r * 0.6, r * 2.5],
            [0, r * 2.5],
          ],
          6,
          { crease: 0.3 },
        );
      });
    },
    rot,
  );
}
/*                                                                                 */
function link(K, a, b, y, r = 0.012) {
  dalong(K, a, b, (l) => {
    rodEnd(K, [0, y, 0], r, 0);
    rodEnd(K, [l, y, 0], r, PI);
    rod(K, 'bright', [r * 2, y, 0], [l - r * 2, y, 0], r * 0.4, 8);
    along(K, [l / 2, y, 0], X, () =>
      turn(
        K.g('millT'),
        [
          [r * 0.4, -l * 0.16],
          [r * 0.75, -l * 0.13],
          [r * 0.75, l * 0.13],
          [r * 0.4, l * 0.16],
        ],
        6,
        { crease: 0.3 },
      ),
    );
  });
}
/*                                                                                                           */
function bridge(K, c, l, h, dep) {
  at(K, c, () => {
    plate(K, 'millK', l, h, -0.004, 0.006, [0, 0], h * 0.3);
    for (const s of [-1, 1]) {
      plate(K, 'millT', l * 0.16, h * 0.8, 0, dep, [s * l * 0.24, 0], 0.006);
      bolt(K, [s * l * 0.41, 0.006, 0], Math.min(0.007, h * 0.13));
    }
    along(K, [0, dep * 0.62, 0], X, () => {
      rev(K, 'bright', [
        [h * 0.2, -l * 0.36],
        [h * 0.2, l * 0.36],
      ]);
      for (const s of [-1, 1])
        turn(
          K.g('millT'),
          s > 0
            ? [
                [h * 0.28, l * 0.32],
                [h * 0.28, l * 0.37],
                [0, l * 0.37],
              ]
            : [
                [0, -l * 0.37],
                [h * 0.28, -l * 0.37],
                [h * 0.28, -l * 0.32],
              ],
          6,
          { crease: 0.3 },
        );
      band(K, 'millG', h * 0.3, -l * 0.1, l * 0.1, 0.004);
    });
  });
}
/*                                                                                                    */
function bulkhead(K, c, n, r, s = 1, lead = 0.12, cols = ['cableW', 'cable', 'cableO']) {
  at(K, c, () => {
    const w = n * r * 3.6;
    plate(K, 'millD', 0.05, w + 0.03, -0.08, 0.008, [0, 0], 0.006);
    for (const e of [-1, 1]) bolt(K, [-s * 0.012, 0.008, e * (w / 2 + 0.004)], 0.006);
    blk(K, 'millS', 0.01, r * 3.6, w, [0, 0.008 + r * 1.8, 0], 0.003);
    for (const e of [-1, 1]) gusset(K, 'millS', 0, 0.006, e * (w / 2), 0.022, r * 3, -s, 0.006, false);
    for (let i = 0; i < n; i++) {
      const z = (i - (n - 1) / 2) * r * 3.6,
        y = 0.008 + r * 1.8;
      along(K, [s * 0.005, y, z], [s, 0, 0], () => plug(K, [0, 0, 0], r, 'millK', ['pntY', 'millB', 'pntR'][i % 3]));
      const x0 = s * (0.005 + r * 4);
      tube(
        K,
        cols[i % cols.length],
        k.spline(
          [
            [x0, y, z],
            [x0 + s * lead * 0.4, y, z],
            [x0 + s * lead, y * 0.8, z * 0.4],
          ],
          K.L(5, 2),
        ),
        r * 0.6,
      );
    }
  });
}
export function bay(K, W, deck, hl, hw, S, R) {
  if (K.far) return;
  const dep = Math.min(0.034, 0.024 * K.f(0.8)),
    ph = Math.min(0.084, 0.068 * K.f(0.45));
  const P = (u, v, h) => {
    const a = v / R,
      r = R + h;
    return [u, r * Math.cos(a) - R, r * Math.sin(a)];
  };
  wallB(K, P(hl + dep, 0.165, -0.04), [-1, 0, 0], () => bridge(K, [0, 0, 0], 0.12, ph * 0.7 - 0.018, dep + 0.012));
  const a = hw / R,
    ca = Math.cos(a),
    sa = Math.sin(a);
  const sideF = (u, h, w, fn) => {
    const p = P(u, hw, h),
      n = [0, sa, -ca],
      dn = [0, -ca, -sa];
    K.at(k.basis(k.cross(n, dn), n, dn, [p[0], p[1] + sa * w, p[2] - ca * w]), fn);
  };
  sideF(-0.13, -0.04, -dep, () => bridge(K, [0, 0, 0], 0.09, ph * 0.7 - 0.018, dep + 0.015));
  for (const z of [-0.52, -0.4, -0.2, -0.08, 0.04, 0.16, 0.4, 0.52])
    wallB(K, P(hl, z, 0.012), [-1, 0, 0], () => bolt(K, [0, 0, 0], 0.0055));
  for (const x of [-0.7, -0.48, -0.36, -0.24, -0.12, 0.7]) sideF(x, 0.012, 0, () => bolt(K, [0, 0, 0], 0.0055));
  const { x, w, top } = W.beam,
    ch = 0.08 * K.f(1.0),
    tw = Math.max(0.012, 0.024 / K.f(0.6)),
    y0 = top - 0.016 - ch;
  wallB(K, [x - tw / 2, y0 + ch / 2, 0], [-1, 0, 0], () => {
    const st = [-0.42, -0.23, -0.05, 0.16, 0.4, 0.6],
      yl = w / 2 - tw / 2 - 0.016;
    for (let i = 0; i < st.length - 1; i++) {
      const p = st[i] + 0.035,
        q = st[i + 1] - 0.035;
      for (const [u, v] of [
        [p, 0.012],
        [q, -0.012],
      ]) {
        at(K, [u, 0, v], () =>
          rev(
            K,
            'millK',
            [
              [0.016, 0],
              [0.014, yl - 0.004],
              [0, yl - 0.004],
            ],
            12,
          ),
        );
      }
      link(K, [p, 0.012], [q, -0.012], yl, 0.012);
    }
    for (const z of st.slice(0, -1)) {
      plate(K, 'millD', 0.03, ch * 0.8, w / 2 - tw / 2 - 0.008, w / 2 - tw / 2 + 0.002, [z, 0], 0.005);
      for (const e of [-1, 1]) bolt(K, [z, w / 2 - tw / 2 + 0.002, e * ch * 0.25], 0.006);
    }
  });
  for (const z of [0.17, 0.34, 0.52, 0.58]) for (const s of [-1, 1]) bolt(K, [x + s * (w / 2 - 0.011), top, z], 0.0055);
  K.at(T(0, deck, 0), () => {
    wallB(K, [hl, 0, 0], [-1, 0, 0], () => {
      bulkhead(K, [0.5, 0.0, -0.2], 2, 0.011, -1, 0.06);
      for (const [z, r, m] of [
        [-0.165, 0.011, 'pipe'],
        [-0.135, 0.008, 'pipeW'],
      ]) {
        const y = 0.035,
          xe = 0.2 - (z + 0.165) * 1.2;
        bent(
          K,
          m,
          [
            [-0.2, y - 0.1, z],
            [-0.2, y, z],
            [xe, y, z],
            [xe, y - 0.1, z],
          ],
          r,
          0.025,
          K.L(12, 6),
        );
        union(K, [0.0 + (z + 0.165) * 2.5, y, z], X, r);
      }
      for (const u of [-0.1, 0.12])
        at(K, [u, 0, -0.15], () => {
          blk(K, 'millK', 0.025, 0.14, 0.065, [0, -0.02, 0], 0.004);
          bolt(K, [0, 0.05, 0], 0.006);
        });
    });
    union(K, [0.46, 0.235, 0.69], X, 0.011);
    wallB(K, [0.54, 0.235, 0.69], [0, 0, -1], () => {
      plate(K, 'brass', 0.05, 0.045, -0.02, 0.025);
      lever(K, [0, 0.02, 0], 0, 0.07);
    });
    for (let i = 0; i < 3; i++)
      at(K, [W.S.cx + 0.02 - 0.15 + i * 0.15, 0.07, 0.625], () => {
        fluted(K, 'millT', 0.027, 0.095, 0.12, 12, 0.12);
      });
  });
}
