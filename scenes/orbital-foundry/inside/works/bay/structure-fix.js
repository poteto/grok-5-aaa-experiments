import {
  TAU,
  PI,
  D2R,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  lerp,
  lerp3,
  clamp,
  X,
  Y,
  Z,
  T,
  S,
  RX,
  RY,
  RZ,
  M,
  basis,
  xp,
  frameX,
  frameY,
  frameZ,
  rrect,
  rect,
  circle,
  fillet,
  frames,
} from './geo.js';
import * as P from './props.js';
import * as K from './structure-kit.js';
import { rec } from './l2-frame-rec.js';
import { footScrews, straightKnurl, weldRing } from './structure-foot.js';
const {
  bolt,
  stud,
  screw,
  flush,
  rivet,
  bolts4,
  row,
  circleOf,
  on,
  pocket,
  pocketed,
  hole,
  pad,
  gusset,
  collar,
  rodEnd,
  pivot,
  knurl,
} = K;
const up = (x, y, z) => M(T(x, y, z), RX(-PI / 2));
const down = (x, y, z) => M(T(x, y, z), RX(PI / 2));

export function housing(g, c, zf, main) {
  const [cx, cy, cz] = c,
    t = 0.04,
    back = -cz;
  const busy = (side, v) =>
    side === 'x'
      ? Math.abs(Math.abs(v) - 0.3) < 0.08 || (main && Math.abs(v) < 0.18)
      : side === 't'
        ? Math.abs(v) < 0.13 || Math.abs(v - (main ? 0.38 : 0.35)) < 0.05
        : false;
  const pitchX = cx / 3.2,
    pitchY = cy / 3.2,
    o = { mat: 'mach', floor: 'steelD', lip: 0.004, d: 0.004, rad: 0.009, n: 3 };
  for (let i = -3; i < 3; i++)
    for (const s of [-1, 1]) {
      const u = (i + 0.5) * pitchX,
        v = (i + 0.5) * pitchY;
      if (!busy(s > 0 ? 't' : 'b', u) && !busy(s > 0 ? 't' : 'b', u - 0.05) && !busy(s > 0 ? 't' : 'b', u + 0.05))
        pocket(g, u, s * (cy + 0.056), zf, pitchX - 0.06, 0.022, o);
      if (!busy('x', v) && !busy('x', v - 0.06) && !busy('x', v + 0.06))
        pocket(g, s * (cx + 0.056), v, zf, 0.022, pitchY - 0.06, o);
    }
  for (const s of [-1, 1]) {
    g.box('rubber', cx * 2 + 0.02, 0.005, 0.004, 0, s * (cy + 0.0075), zf + 0.001, 0);
    g.box('rubber', 0.005, cy * 2 + 0.01, 0.004, s * (cx + 0.0075), 0, zf + 0.001, 0);
  }
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      g.at(M(T(a * cx, b * cy, zf), S(a, b, 1)), () => {
        g.plate(
          'anod',
          [
            [0.034, 0.034],
            [0.082, 0.034],
            [0.082, 0.082],
            [0.034, 0.082],
          ],
          -0.001,
          0.004,
          0.0015,
        );
        bolt(g, 0.058, 0.058, 0.004, 0.008);
      });
      g.at(M(T(a * (cx + 0.09), b * (cy + 0.09), zf - 0.02), S(a, b, 1)), () => {
        hole(g, 0.024, 0.024, 0, 0.011, 'mach', 12);
      });
    }
  for (const s of [-1, 1])
    for (const y of [-0.3, 0.3]) {
      const x = s * (cx + 0.05);
      rec(
        g,
        'bkeep',
        [x, y, zf, s],
        () => {
          for (const k of [-1, 1]) {
            g.box('mach', 0.034, 0.012, 0.022, x, y + k * 0.04, zf + 0.034, 0.003);
            g.c('machD', 'y', 0.014, 0.01, x, y + k * 0.064, zf + 0.03, 6, { exact: true });
            screw(g, x + s * 0.016, y + k * 0.022, zf + 0.027, 0.004);
          }
          g.c('anod', 'y', 0.0135, 0.04, x, y, zf + 0.03, 20);
        },
        true,
      );
    }
  if (main) {
    for (const s of [-1, 1]) {
      for (const k of [-1, 1]) g.box('machD', 0.005, 0.32, 0.009, s * (cx + 0.06) + k * 0.0095, 0, zf + 0.004, 0);
      for (const k of [-1, 1]) {
        g.box('machD', 0.026, 0.016, 0.01, s * (cx + 0.06), k * 0.162, zf + 0.005, 0);
        screw(g, s * (cx + 0.06), k * 0.163, zf + 0.01, 0.004);
      }
    }
    g.box('machD', 0.056, 0.026, 0.004, 0.38, cy + 0.06, zf + 0.001, 0);
  } else g.box('machD', 0.044, 0.024, 0.004, 0.35, cy + 0.055, zf + 0.001, 0);
  for (const s of [-1, 1]) g.box('machD', 0.212, 0.005, 0.007, 0, cy + 0.055 + s * 0.036, zf + 0.0035, 0);
  if (main) {
    const zA = zf - 0.06,
      zB = back + 0.05;
    const walls = [
      [[cx, 0, 0], [0, 0, 1], [-1, 0, 0], cy],
      [[-cx, 0, 0], [0, 0, 1], [1, 0, 0], cy],
      [[0, cy, 0], [0, 0, 1], [0, -1, 0], cx],
      [[0, -cy, 0], [0, 0, 1], [0, 1, 0], cx],
    ];
    for (const [p, t, n, hw] of walls)
      g.at(on(p, n, t), () => {
        const seam = (u, v, w, h) =>
          K.flat(
            g,
            'dark',
            [
              [u - w / 2, v - h / 2],
              [u + w / 2, v - h / 2],
              [u + w / 2, v + h / 2],
              [u - w / 2, v + h / 2],
            ],
            0.0003,
          );
        for (const u of [zA - 0.1, (zA + zB) / 2]) {
          seam(u, 0, 0.006, hw * 2);
          for (let v = -hw + 0.08; v < hw - 0.05; v += 0.16) flush(g, u + 0.025, v, -0.0004, 0.006, 'anod');
        }
        for (const v of [-hw / 3, hw / 3]) seam((zA + zB) / 2 - 0.05, v, zA - zB - 0.1, 0.006);
        for (let v = -hw + 0.08; v < hw - 0.05; v += 0.16) flush(g, zA - 0.03, v, -0.0004, 0.006, 'anod');
      });
  }
  for (const s of [-1, 1])
    g.at(M(T(s * (cx + t), 0, 0), RY((s * PI) / 2)), () => {
      if (!main || !K.faces(g)) return;
      const L = (z) => -s * z;
      for (const k of [-0.25, 0.25])
        for (const z of [back + 0.16, (back + zf) / 2 + 0.12, zf - 0.14]) {
          g.box('mach', 0.05, 0.07, 0.006, L(z), k, 0.003, 0);
          for (const j of [-1, 1]) stud(g, L(z), k + j * 0.026, 0.006, 0.006);
        }
      if (main) {
        for (const [za, zb] of [
          [back + 0.1, (back + zf) / 2 - 0.02],
          [(back + zf) / 2 + 0.05, zf - 0.08],
        ]) {
          const zm = (za + zb) / 2;
          pocketed(g, 'grey', L(zm), 0, 0, zb - za - 0.04, 0.4, 2, 2, 0.012, { web: 0.016, rad: 0.03, ao: 0.6 });
          for (const k of [-1, 1])
            row(g, L(za + 0.03), k * (cy - 0.04), L(zb - 0.03), k * (cy - 0.04), 0, 0.07, 0.005, rivet);
        }
      }
    });
  if (main)
    for (const [za, zb] of [
      [back + 0.1, (back + zf) / 2 - 0.02],
      [(back + zf) / 2 + 0.05, zf - 0.08],
    ])
      g.at(up(0, cy + t, (za + zb) / 2), () =>
        pocketed(g, 'grey', 0, 0, 0, cx * 2 - 0.1, zb - za - 0.04, 4, 2, 0.012, { web: 0.016, rad: 0.03, ao: 0.6 }),
      );
}
export function berthMounts(g, c, zf, wallZ) {
  const ox = c[0] + 0.09,
    oy = c[1] + 0.09;
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      const x = a * (ox + 0.15),
        y = b * (oy + 0.15),
        wz = g.wallZ(x, y, wallZ - 0.12);
      bolts4(g, 0.12, 0.12, wz + 0.04, 0.009, bolt, x, y);
      const p = [a * (ox - 0.03), b * (oy - 0.03), Math.max(-c[2] - 0.05, wz + 0.15)],
        q = [x, y, wz];
      g.at(frameY(sub(q, p), p), () => g.box('anod', 0.09, 0.06, 0.09, 0, 0.05, 0, 0.006));
    }
  g.at(M(T(-ox, 0.42, zf - 0.02), RY(-0.5)), () => {
    for (const k of [-1, 1]) {
      g.c('mach', 'y', 0.023, 0.018, 0, k * 0.03, 0, 20);
      g.c('chrome', 'y', 0.01, 0.012, 0, k * 0.046, 0, 6, { exact: true });
    }
    pocket(g, -0.07, 0, 0.0125, 0.06, 0.018, { mat: 'yellow', floor: 'brass', lip: 0.004, d: 0.003 });
    g.c('chrome', 'z', 0.008, 0.04, -0.03, 0, 0, 12);
  });
  g.at(M(T(-c[0] - 0.04, -0.4, -0.3), RY(-PI / 2)), () => {
    pad(g, 'anod', 0, 0, 0, 0.16, 0.1, 0.012);
    for (const u of [-0.045, 0, 0.045]) K.connector(g, u, 0, 0.011, 0.013);
    bolts4(g, 0.135, 0.078, 0.011, 0.004, screw);
  });
}
export function stowed(g) {
  const zf = 0.3,
    y = -0.22;
  for (const s of [-1, 1]) {
    pad(g, 'anod', s * 0.525, y, zf, 0.05, 0.09, 0.008, 0.008);
    g.box('mach', 0.014, 0.064, 0.014, s * 0.515, y, zf + 0.016, 0.003);
    for (const k of [-1, 1]) screw(g, s * 0.535, y + k * 0.036, zf + 0.007, 0.004);
  }
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      const p = [a * 0.5, b * 0.55, -0.45],
        q = [a * 0.62, b * 0.62, g.wallZ(a * 0.62, b * 0.62, -0.78)];
      g.at(frameY(sub(q, p), p), () => g.box('anod', 0.078, 0.05, 0.078, 0, 0.08, 0, 0.005));
    }
}

export function railFeet(g, a, b, upv, o = {}) {
  return rec(g, 'railFeet', [a, b, upv, o], () => railFeet_(g, a, b, upv, o), true);
}
function railFeet_(g, a, b, upv, o) {
  const r = o.r ?? 0.016,
    off = o.off ?? 0.07,
    L = dist(a, b),
    d = norm(sub(b, a));
  const u = norm(madd(upv, d, -dot(upv, d)));
  const n = Math.max(1, Math.ceil(L / (o.span || 1.0) - 0.05)),
    oval = r >= 0.016 && L > 0.4,
    sp = Math.min(0.05, off * 0.5);
  for (let i = 0; i <= n; i++) {
    const p = lerp3(a, b, i / n),
      end = i === 0 || i === n,
      sg = i ? 1 : -1;
    const f = madd(p, u, -off);
    if (end && oval) {
      const q = madd(f, d, sg * sp),
        leg = norm(sub(p, q)),
        sd = norm(cross(d, u));
      const fw = mul(d, sg),
        ll = dist(p, q);
      g.at(frameY(u, q, d), () =>
        g.lathe(
          'anod',
          [
            [r * 2.3, 0],
            [r * 2.3, 0.008],
            [r * 1.6, 0.014],
            [r * 1.25, 0.026],
            [r * 0.9, 0.03],
          ],
          12,
          { noEdge: true },
        ),
      );
      for (const k of [-1, 1])
        g.at(on(madd(madd(q, u, 0.01), sd, k * (r * 1.5 + 0.003)), mul(sd, k), fw), () => {
          const lean = (-sp / ll) * 0.035,
            yy = dot(cross(mul(sd, k), fw), u) > 0 ? 1 : -1;
          g.plate(
            'anod',
            [
              [-0.026, 0],
              [0.026, 0],
              [0.012 + lean, yy * 0.034],
              [lean, yy * 0.042],
              [-0.012 + lean, yy * 0.034],
            ],
            -0.003,
            0.003,
          );
          g.c('chrome', 'z', 0.007, 0.008, lean * 0.75, yy * 0.026, 0.006, 8, { ch: 0 });
        });
    } else if (end) {
      g.at(frameY(u, f), () =>
        g.lathe(
          'anod',
          [
            [r * 1.5, 0.01],
            [r * 1.5, 0.018],
            [r * 1.15, 0.026],
            [r * 1.12, 0.04],
            [r * 0.95, 0.042],
          ],
          16,
          { noEdge: true },
        ),
      );
    } else {
      g.at(frameY(u, f), () => {
        g.cyl('anod', r * 1.3, 0.01, 0.03, 16, { r1: r * 0.9 });
        g.cyl('machD', r * 1.05, 0.03, 0.04, 6, { exact: true });
      });
    }
  }
}
export function grabBar(g, a, b, u, d, A2, B2, toWall) {
  railFeet(g, a, b, u, { off: 0.16, r: 0.018, span: 5, eyes: false });
  const L = dist(A2, B2);
  g.at(on(madd(lerp3(A2, B2, 0.5), u, 0.015), u, d), () => {
    for (let i = -1; i <= 1; i++)
      pocket(g, i * 0.1, 0, 0, 0.07, 0.026, { mat: 'mach', floor: 'steelD', lip: 0.004, d: 0.003 });
    for (const s of [-1, 1]) for (const k of [-1, 1]) screw(g, s * (L / 2 - 0.02), k * 0.016, 0, 0.005);
  });
  for (const p of [A2, B2]) {
    const q = toWall(p);
    K.clampBlock(g, madd(p, norm(sub(q, p)), 0.05), sub(q, p), d, 0.04, 0.05);
    K.nodePlate(g, 'anod', p, sub(q, p), d, 0.14, 0.1, 0.022);
  }
}

export function brace(g, p, q, nrm, s) {
  const e = norm(sub(q, p)),
    L = dist(p, q),
    F = frames([p, q], nrm);
  for (const [o, dir] of [[p, e]])
    g.at(frameX(dir, F.n[0], madd(o, dir, 0.1)), () => {
      g.box('anod', 0.08, s + 0.01, s + 0.01, 0, 0, 0, 0.004);
      for (const k of [-1, 1])
        g.at(on([0, k * (s / 2 + 0.005), 0], [0, k, 0], X), () => {
          if (!K.faces(g)) return;
          screw(g, -0.022, 0, 0, 0.005);
          screw(g, 0.022, 0, 0, 0.005);
        });
    });
  const n = Math.floor((L - 0.36) / 0.1);
  if (n > 0)
    for (const k of [-1, 1])
      g.at(on(madd(lerp3(p, q, 0.5), F.n[0], (k * s) / 2), mul(F.n[0], k), e), () => {
        if (K.faces(g))
          pocket(g, 0, 0, 0, n * 0.1 - 0.03, s * 0.45, { mat: 'steelD', floor: 'darkG', lip: 0.003, d: 0.002, n: 1 });
      });
}
export function rail(g, R, u, d, a, b, toWall) {
  const rr = R.r || 0.018,
    n = Math.max(1, Math.round(dist(R.a, R.b) / 1.2));
  for (let i = 0; i <= n; i++) {
    const p = lerp3(R.a, R.b, i / n),
      f = madd(p, u, -0.125);
    g.at(frameY(u, f, d), () =>
      rec(
        g,
        'standoff',
        [rr],
        () => {
          g.lathe(
            'anod',
            [
              [0.022, 0.03],
              [0.022, 0.038],
              [0.019, 0.041],
              [0.015, 0.05],
              [0.0125, 0.07],
              [0.0125, 0.088],
              [0.014, 0.094],
              [0.014, 0.1],
              [0.011, 0.104],
            ],
            40,
          );
          g.cyl('machD', 0.018, 0.052, 0.064, 6, { exact: true, ch: 0.002 });
          g.cyl('mach', 0.016, 0.064, 0.067, 24, { ch: 0 });
          g.lathe(
            'mach',
            Array.from({ length: 11 }, (_, k) => [k % 2 ? 0.0136 : 0.0122, 0.067 + k * 0.002]),
            16,
            { noEdge: true, crease: 0.2 },
          );
          g.box('anod', 0.11, 0.012, 0.064, 0, 0.006, 0, 0.004);
          g.box('anod', 0.056, 0.03, 0.056, 0, 0.022, 0, 0.006);
          g.at(up(0, 0.012, 0), () => {
            for (const k of [-1, 1]) for (const j of [-1, 1]) screw(g, k * 0.042, j * 0.017, 0, 0.0055);
          });
          for (const s of [-1, 1])
            g.at(M(RY(s > 0 ? 0 : PI), T(0.012, 0.037, 0)), () =>
              g.plate(
                'anod',
                [
                  [0, 0],
                  [0.016, 0],
                  [0, 0.022],
                ],
                -0.003,
                0.003,
              ),
            );
        },
        true,
      ),
    );
  }
  const m = Math.max(2, Math.round(dist(a, b) / 1.2)),
    side = norm(cross(d, u));
  for (let i = 0; i <= m; i++) {
    const p = lerp3(a, b, i / m);
    g.at(on(madd(p, u, -0.025), mul(u, -1), d), () => {
      g.plate(
        'anod',
        [
          [-0.08, 0],
          [-0.03, -0.1],
          [0.03, -0.1],
          [0.08, 0],
          [0.03, 0.1],
          [-0.03, 0.1],
        ],
        -0.002,
        0.008,
        0.002,
      );
      for (const k of [-1, 1]) {
        bolt(g, 0, k * 0.075, 0.008, 0.008);
        bolt(g, k * 0.055, 0, 0.008, 0.007);
      }
    });
    for (const s of [-1, 1]) {
      const q = toWall(madd(p, side, s * 0.2), 4.32),
        e = norm(sub(q, p));
      brace(g, p, q, d, 0.03);
    }
  }
  const L = dist(a, b);
  for (const s of [-1, 1])
    g.at(on(madd(lerp3(a, b, 0.5), side, s * 0.025), mul(side, s), d), () => {
      if (K.faces(g))
        for (let v = -L / 2 + 0.25; v < L / 2 - 0.2; v += 0.2) {
          K.block(g, 'anod', v, 0, -0.006, 0.03, 0.022, 0.008, 0.002);
          screw(g, v, 0, 0.002, 0.005);
        }
    });
}

export function padFace(g, pw, ph, ox, oy) {
  for (const s of [-1, 1]) {
    for (const v of [-0.13, 0, 0.13]) flush(g, s * (pw / 2 - 0.1), v, 0.003, 0.007);
    for (const v of [-0.2, 0, 0.2]) flush(g, v, s * (ph / 2 - 0.09), 0.003, 0.007);
  }
  g.use('rubberG', 0, 0);
  for (let i = -8; i <= 8; i++)
    for (let j = -5; j <= 6; j++) {
      const x = i * 0.045 + (j % 2) * 0.0225,
        y = j * 0.045;
      if (Math.abs(x) > 0.37 || y > 0.27) continue;
      if (Math.abs(Math.abs(x + ox) - 0.14) < 0.1 && Math.abs(y + oy - 0.02) < 0.185) continue;
      if (Math.abs(x) < 0.2 && Math.abs(y + 0.2) < 0.08) continue;
      if (Math.abs(Math.abs(x) - 0.32) < 0.03 && Math.abs(y - 0.05) < 0.2) continue;
      if (Math.abs(Math.abs(x) - 0.38) < 0.03 && Math.abs(Math.abs(y) - 0.26) < 0.03) continue;
      K.frustum(g, x, y, 0.008, 0.003, 0.006, 0.0055, 6);
      K.disc(g, x, y, 0.0055, 0.006, 6);
    }
  const rim = rrect(pw + 0.002, ph + 0.002, 0.101, 10);
  K.band(g, 'dark', rim, -0.036, rim, -0.031);
  for (const s of [-1, 1]) {
    g.at(M(T((s * pw) / 2, 0, -0.052), RY((s * PI) / 2)), () => row(g, -0.24, 0, 0.24, 0, 0, 0.12, 0.006, screw));
    g.at(M(T(0, (s * ph) / 2, -0.052), RX((-s * PI) / 2)), () => row(g, -0.36, 0, 0.36, 0, 0, 0.12, 0.006, screw));
  }
  for (const x of [-0.35, 0, 0.35])
    for (const k of [-1, 1])
      g.at(M(T(x + k * 0.015, 0, -0.1), RY((k * PI) / 2)), () => {
        for (const v of [-0.24, -0.14, 0.14, 0.24]) hole(g, 0, v, 0, 0.016, 'machD', 12);
      });
}
export function padTruss(g, n, hub, knee, C4, ties, props) {
  g.at(frameY(n, hub), () => {
    g.cyl('anod', 0.15, 0.07, 0.09, 40);
    g.at(down(0, -0.04, 0), () => circleOf(g, 0.105, 10, 0, 0.008));
    g.cyl('machD', 0.085, -0.08, -0.04, 32, { r1: 0.1 });
  });
  collar(g, 'anod', hub, knee, 0.6, 0.078, 0.05, 32);
  for (const q of C4) {
    const L = dist(knee, q);
    collar(g, 'anod', knee, q, 0.12 - 0.015 / L, 0.05, 0.03, 24);
    collar(g, 'anod', knee, q, 0.22 + 0.015 / L, 0.05, 0.03, 24);
    rodEnd(g, lerp3(knee, q, 1 - 0.1 / L), knee, 0.036, { l: 0.12, clevis: false, mat: 'anod' });
  }
  for (const [p, q] of ties) {
    const L = dist(p, q);
    rodEnd(g, lerp3(p, q, 0.05 / L), q, 0.028, { l: 0.1, clevis: false, mat: 'anod' });
    rodEnd(g, lerp3(q, p, 0.1 / L), p, 0.028, { l: 0.1, clevis: false, mat: 'anod' });
  }
  for (const q of props) {
    rodEnd(g, madd(q, norm(sub(knee, q)), 0.05), knee, 0.028, { l: 0.1, clevis: false, mat: 'anod' });
    K.foot(g, [q[0], q[1] - 0.01, q[2]], Y, 0.14);
  }
}

export function feet(g, sp) {
  g.at(up(0, 0, 0), () => footScrews(g, sp));
  for (const s of [-1, 1]) {
    const x = s * sp;
    for (const k of [-1, 1]) {
      g.at(T(x + k * 0.085, 0, 0.15), () =>
        g.lathe(
          'anod',
          [
            [0.017, 0],
            [0.017, 0.006],
            [0.0135, 0.012],
            [0.013, 0.026],
            [0.011, 0.03],
          ],
          16,
          { noEdge: true },
        ),
      );
      const hx = x + k * 0.085;
      g.c('chrome', 'x', 0.007, 0.006, hx + k * 0.012, 0.03, -0.085, 12);
      g.c('chrome', 'x', 0.005, 0.006, hx + k * 0.012, 0.03, -0.05, 10);
      g.box('mach', 0.004, 0.012, 0.05, hx + k * 0.0115, 0.014, -0.07, 0);
    }
    g.at(M(T(x, 0.02, -0.14), RY(PI)), () => {
      for (const k of [-1, 1]) screw(g, k * 0.05, 0, 0, 0.006);
    });
    for (let i = -2; i <= 2; i++) g.box('mach', 0.04, 0.004, 0.006, s * 0.335, -0.004, 0.05 + i * 0.018, 0);
    g.c('chrome', 'z', 0.008, 0.12, s * 0.31, -0.02, 0.05, 12);
  }
  knurl(g, 'anod', 0.124, -0.075, -0.058, 36, 0.05);
  g.at(down(0, -0.1, 0), () => circleOf(g, 0.1, 10, 0, 0.007));
  g.at(M(T(0.175, -0.07, 0), RZ(-PI / 2)), () => {
    straightKnurl(g, 'mach', 0.043, -0.022, 0.022, 0.006, 0.02);
    g.cyl('yellow', 0.024, 0.02, 0.03, 24);
  });
  for (const s of [-1, 1])
    for (const z of [-0.08, 0.05, 0.18]) g.box('machD', 0.16, 0.016, 0.012, s * 0.19, -0.043, z, 0.003);
  g.at(down(0, -0.035, 0.05), () => {
    for (const s of [-1, 1])
      pocket(g, s * 0.2, 0.065, 0, 0.12, 0.08, { mat: K.hm('footPlate', 'gold'), floor: 'machD', d: 0.004 });
  });
}
export function feetArm(g, A) {
  const { hub, elbow, mount, mid, foot, up: u, rx, s, sy, zc, z2, top, bl } = A;
  let ax = cross(sub(elbow, hub), sub(mount, elbow));
  ax = len(ax) < 1e-3 ? Z : norm(ax);
  pivot(g, hub, ax, 0.07, 0.13);
  pivot(g, elbow, ax, 0.068, 0.13);
  g.at(on(madd(elbow, ax, 0.085), ax, sub(mount, elbow)), () => {
    g.box('machD', 0.12, 0.022, 0.012, 0.05, 0, 0, 0.004);
    g.box('yellow', 0.04, 0.028, 0.02, 0.11, 0, 0, 0.006);
  });
  const hl = dist(hub, elbow);
  if (hl > 0.2) collar(g, 'machD', hub, elbow, 0.5, 0.052, 0.04, 28);
  const t1 = Math.min(0.6, 0.35 + 0.12 / Math.max(bl, 0.2)),
    cl = (t1 - 0.35) * bl;
  g.at(frameY(sub(mount, elbow), lerp3(elbow, mount, 0.35)), () => {
    straightKnurl(g, 'machD', 0.066, cl * 0.12, cl * 0.88, 0.008, 0.06);
    g.cyl('mach', 0.064, -0.006, 0.006, 28);
    g.cyl('mach', 0.064, cl - 0.006, cl + 0.006, 28);
  });
  if (bl > 0.7) {
    collar(g, 'machD', elbow, mount, 0.56 + 0.02 / bl, 0.066, 0.03, 28);
    collar(g, 'machD', elbow, mount, 1 - 0.14 / bl, 0.066, 0.04, 28);
  }
  collar(g, 'mach', elbow, mount, 0.1 / bl, 0.05, 0.03, 28);
  g.at(M(T(mount[0] + s * 0.07, sy, zc), RY((s * PI) / 2)), () => {
    pocketed(g, 'anod', 0, 0, 0, 0.17, 0.17, 2, 2, 0.008, { web: 0.016, floor: 'machD' });
    bolts4(g, 0.15, 0.15, 0.008, 0.007);
  });
  g.c('chrome', 'z', 0.012, 0.25, mount[0], sy + 0.05, zc, 12);
  g.at(M(T(mount[0], sy + 0.05, zc + 0.14), RX(PI / 2)), () => g.torus('yellow', 0.022, 0.005, 16, 6));
  const fl = dist(mid, foot);
  rodEnd(g, lerp3(mid, foot, 0.08 / fl), foot, 0.036, { l: 0.12, clevis: false, mat: 'anod' });
  const e2 = [rx + s * 0.06, 0.3, z2],
    e1 = lerp3(mid, foot, 0.5),
    e3 = [rx, 0.3, zc];
  for (const [p, q, r] of [
    [mid, e2, 0.026],
    [e1, e3, 0.028],
  ]) {
    const L = dist(p, q);
    rodEnd(g, lerp3(p, q, 0.08 / L), q, r, { l: 0.1, clevis: false, mat: 'anod' });
  }
  collar(g, 'machD', mid, foot, 0.5, 0.048, 0.08, 24);
  g.at(frameY(sub(foot, mid), mid), () => {
    for (const k of [-1, 1]) weldRing(g, 0.04, fl / 2 + k * 0.046, 0.014);
    weldRing(g, 0.04, 0.08 + 0.12 + 0.036 * 2.2 + 0.007, 0.014);
  });
  for (const [p, q, r, t] of [
    [mid, e2, 0.026, 0.028],
    [e1, e3, 0.028, 0.03],
  ])
    g.at(frameY(sub(q, p), p), () => {
      weldRing(g, t, 0.18 + r * 2.2 + 0.006, 0.012);
      weldRing(g, t, dist(p, q) - 0.316, 0.012);
    });
  g.at(M(T(rx + s * 0.1, 0.3, z2), RY((s * PI) / 2)), () => bolts4(g, 0.08, 0.06, 0, 0.007));
  g.box('anod', 0.1, 0.05, 0.12, rx, top - 0.23, zc, 0.006);
  for (const k of [-1, 1])
    g.at(M(T(rx + k * 0.05, top - 0.23, zc), RY((k * PI) / 2)), () => {
      for (const j of [-1, 1]) bolt(g, j * 0.035, 0, 0, 0.007);
    });
}
export function tetherPost(g, an, pts) {
  const e = madd(an, Y, -0.03),
    d = norm(sub(e, pts[pts.length - 2]));
  g.at(frameY(d, e), () =>
    g.lathe(
      'mach',
      [
        [0.024, -0.07],
        [0.026, -0.06],
        [0.026, -0.03],
        [0.016, -0.015],
        [0.012, -0.008],
      ],
      20,
    ),
  );
  collar(g, 'machD', pts[0], pts[1], 0.15, 0.027, 0.05, 20);
}

export function mast(g, { top, knee, foot, f2, rx, s, D }) {
  const ax = (() => {
    const c = cross(sub(knee, top), sub(foot, knee));
    return len(c) < 0.02 * dist(top, knee) * dist(knee, foot) ? Z : norm(c);
  })();
  pivot(g, knee, ax, 0.046, 0.085);
  const seg = (a, b, k0, k1) => {
    const F = frames([a, b], Z),
      L = dist(a, b),
      hw = (t) => 0.025 * lerp(k0, k1, t);
    for (const t of [0.12, 0.88])
      g.at(frameX(F.t[0], F.n[0], lerp3(a, b, t)), () => {
        const w = hw(t) * 2 + 0.01;
        g.box('anod', 0.05, w, w, 0, 0, 0, 0.006);
        for (const k of [-1, 1]) g.at(on([0, 0, (k * w) / 2], [0, 0, k], X), () => screw(g, 0, 0, 0, 0.006));
      });
    const n = Math.floor((L * 0.6) / 0.09);
    for (const nn of [F.n[0], mul(F.n[0], -1), F.b[0], mul(F.b[0], -1)])
      if (g.at(on(lerp3(a, b, 0.5), nn, F.t[0]), () => K.faces(g)))
        for (let i = 0; i < n; i++) {
          const t = lerp(0.22, 0.78, n > 1 ? i / (n - 1) : 0.5);
          g.at(on(madd(lerp3(a, b, t), nn, hw(t) - 0.001), nn, F.t[0]), () =>
            pocket(g, 0, 0, 0, 0.06, hw(t) * 0.9, { mat: 'greyL', floor: 'panelM', lip: 0.004, d: 0.004, n: 2 }),
          );
        }
  };
  seg(lerp3(top, knee, 0.1), knee, 0.9, 1.3);
  seg(knee, foot, 1.3, 1.8);
  collar(g, 'mach', top, knee, 0.15, 0.03, 0.02, 24);
  const b0 = lerp3(knee, foot, 0.45),
    L = dist(b0, f2);
  rodEnd(g, lerp3(b0, f2, 0.05 / L), f2, 0.018, { l: 0.07, clevis: false });
  g.at(frameX(sub(foot, knee), Z, b0), () => g.box('machD', 0.06, 0.09, 0.09, 0, 0, 0, 0.008));
  for (const f of [foot, f2]) {
    g.at(M(T(f[0] + s * 0.065, f[1], f[2]), RY((s * PI) / 2)), () => {
      g.at(RX(PI / 2), () => g.cyl('machD', 0.03, -0.002, 0.012, 6, { exact: true }));
    });
    g.at(M(T(f[0] + s * 0.05, f[1], f[2]), RY((s * PI) / 2)), () => bolts4(g, 0.085, 0.085, 0, 0.006));
    for (const y of [0.3, D.rails.y - 0.14]) {
      g.box('anod', 0.085, 0.05, 0.1, rx, y, f[2], 0.005);
      g.at(M(T(rx + s * 0.0425, y, f[2]), RY((s * PI) / 2)), () => {
        for (const j of [-1, 1]) bolt(g, j * 0.03, 0, 0, 0.006);
      });
    }
  }
}

export function deployer(g, { x0, x1, cx, top, z0, z1, lim, by, posts, socks, zc }) {
  const len = z1 - z0;
  for (const [x, s] of [
    [x0, -1],
    [x1, 1],
  ]) {
    for (let z = z0 + 0.2; z < z1 - 0.1; z += 0.4)
      for (const k of [-1, 1]) {
        g.at(up(x + k * 0.042, top - 0.07, z), () => {
          K.block(g, 'anod', 0, 0, 0, 0.028, 0.04, 0.006, 0.002);
          g.use('dark', 0, 0);
          K.disc(g, 0, 0, 0.0066, 0.006, 6);
        });
      }
    for (let z = z0 + 0.02; z + 0.3 < z1 + 0.01; z += 0.3)
      for (const k of [-1, 1]) {
        const ym = (by + 0.025 + top - 0.095) / 2,
          hh = top - 0.095 - by - 0.025;
        g.at(M(T(x + k * 0.012, ym, z + 0.1625), RY((k * PI) / 2)), () => {
          if (!K.faces(g)) return;
          pocket(g, 0, 0, 0, 0.17, hh - 0.04, { mat: 'anod', floor: 'dark', lip: 0.006, d: 0.006, rad: 0.02 });
          for (const j of [-1, 1]) stud(g, j * 0.115, 0, 0, 0.008);
        });
        g.box('anod', 0.006, hh - 0.01, 0.03, x + k * 0.057, ym, z + 0.0125, 0);
      }
    if (s < 0)
      for (let z = z0 + 0.12; z < z1 - 0.1; z += 0.03)
        g.box('mach', 0.03, 0.012, 0.014, x - s * 0.075, top - 0.095, z, 0);
    g.at(M(T(x - s * 0.09, top - 0.115, 0), RY((-s * PI) / 2)), () => {
      for (let z = z0 + 0.25; z < z1 - 0.2; z += 0.3) screw(g, s * z, 0, 0, 0.006);
    });
    for (const [z, k] of [
      [z0 + 0.03, 1],
      [z1 - 0.03, -1],
    ]) {
      g.c('machD', 'z', 0.04, 0.02, x, lim - 0.08, z + k * 0.035, 24);
      g.at(M(T(x, lim - 0.18, z + k * 0.03), RY(k > 0 ? 0 : PI)), () => {
        bolts4(g, 0.09, 0.07, 0, 0.008, bolt, 0, -0.06);
        for (const j of [-1, 1]) bolt(g, j * 0.05, 0.05, 0, 0.007);
      });
      g.at(M(T(x, lim - 0.18, z - k * 0.03), RY(k > 0 ? PI : 0)), () => {
        bolts4(g, 0.09, 0.2, 0, 0.008);
        pocket(g, 0, -0.03, 0, 0.05, 0.1, { mat: 'yellow', floor: 'brass', lip: 0.005, d: 0.003 });
      });
    }
    for (const z of posts)
      for (const k of [-1, 1])
        g.at(M(T(x + k * 0.05, 0, z), RY((k * PI) / 2)), () => {
          const h = by - 0.36 - 0.46;
          if (h > 0.15)
            pocketed(g, 'grey', 0, 0.46 + h / 2, 0, 0.08, h, 1, 1, 0.008, {
              web: 0.012,
              rad: 0.02,
              floor: 'darkG',
              ao: 0.8,
            });
        });
    g.at(M(T(x + s * 0.035, 0.285, 0), RY((s * PI) / 2)), () => {
      if (K.faces(g, [-s * 2, 0, 0]))
        for (let z = posts[0] + 0.15; z < posts[3]; z += 0.25)
          if (!(s > 0 && Math.abs(z - 1.3) < 0.2)) stud(g, -s * z, 0, 0, 0.008);
    });
  }
  const sy = by + 0.06;
  K.thread(g, 'chrome', [cx, sy, z0 + 0.42], [cx, sy, z1 - 0.18], 0.022, 0.03);
  for (const [z, k] of [
    [z0 + 0.35, 1],
    [z1 - 0.12, -1],
  ]) {
    g.at(M(T(cx, sy, z + k * 0.05), RY(k > 0 ? 0 : PI)), () => {
      g.at(RX(PI / 2), () => {
        g.cyl('anod', 0.05, 0, 0.015, 32);
        g.cyl('rubber', 0.03, 0.015, 0.02, 24, { ch: 0 });
      });
      circleOf(g, 0.04, 6, 0.015, 0.005, screw);
    });
  }
  for (const k of [-1, 1])
    g.at(M(T(cx + k * 0.13, by - 0.02, z0 + 0.2), RY((k * PI) / 2)), () => {
      g.at(RX(PI / 2), () => g.cyl('anod', 0.07, 0, 0.015, 32));
      circleOf(g, 0.055, 8, 0.015, 0.006, screw);
      bolts4(g, 0.15, 0.19, 0, 0.008);
    });
  g.at(T(cx, by - 0.14, z0 + 0.2), () => {
    g.cyl('anod', 0.115, -0.03, 0, 32);
    g.cyl('machD', 0.07, -0.42, -0.36, 28);
    g.at(down(0, -0.03, 0), () => circleOf(g, 0.105, 8, 0, 0.006, stud));
  });
  g.box('machD', 0.08, 0.1, 0.1, cx + 0.13, by - 0.3, z0 + 0.2, 0.008);
  g.at(M(T(cx + 0.17, by - 0.3, z0 + 0.2), RY(PI / 2)), () => K.connector(g, 0, 0, 0, 0.016));
  const link = (y, z, a, l) => rec(g, 'link', [y, z, a, l], () => link_(y, z, a, l), true);
  const link_ = (y, z, a, l) =>
    g.at(M(T(x0 + 0.18, y, z), RX(a)), () => {
      for (const k of [-1, 1]) {
        g.box('plasticG', 0.012, 0.046, l, k * 0.064, 0, 0, 0);
        if (k > 0)
          g.at(M(T(k * 0.07, 0, 0), RY((k * PI) / 2)), () => {
            g.use('anod', 0, 0);
            K.disc(g, 0, 0, 0.001, 0.011, 6);
          });
      }
      g.box('plasticG', 0.116, 0.006, l * 0.5, 0, 0.022, 0, 0);
    });
  for (let z = z0 + 0.4; z < zc + 0.6; z += 0.05) link(by - 0.03, z, 0, 0.044);
  for (let i = 0; i <= 6; i++) {
    const a = -PI / 2 + (i / 6) * PI;
    link(by + 0.04 + Math.sin(a) * 0.07, zc + 0.6 + Math.cos(a) * 0.07, -a, 0.036);
  }
  for (let z = zc; z < zc + 0.6; z += 0.05) link(by + 0.11, z, 0, 0.044);
  for (const k of [0.1, 0.26]) g.box('anod', 0.008, 0.04, len - 0.7, x0 + k, by - 0.04, (z0 + 0.2 + z1 - 0.5) / 2, 0);
  for (let z = z0 + 0.4; z < z1 - 0.5; z += 0.6) g.box('grey', 0.24, 0.03, 0.04, x0 + 0.15, by - 0.075, z, 0.004);
  for (const q of socks || []) {
    const s = q[0] < cx ? -1 : 1,
      x = s < 0 ? x0 : x1;
    if (Math.abs(q[0] - x) > 0.7 || q[2] < z0 || q[2] > z1 || q[1] > top + 0.3) continue;
    const cy = q[1] - 0.145,
      z = q[2],
      uy = Math.max(0.5, cy - 0.62);
    g.at(M(T(x + s * 0.16, uy, z - 0.1), RY((s * PI) / 2)), () => {
      K.connector(g, 0.0, -0.065, 0, 0.016);
      K.connector(g, 0.05, -0.065, 0, 0.011);
      g.at(M(T(-0.08, -0.06, 0), RX(PI / 2)), () => g.ring('yellow', 0.026, 0.036, 0, 0.006, 24));
      g.box('machD', 0.032, 0.032, 0.004, 0.1, -0.07, 0.001, 0);
    });
    g.at(M(T(x + s * 0.056, (uy + 0.13 + by) / 2, z), RY((s * PI) / 2)), () => {
      const h = by - uy - 0.17;
      if (h > 0.1)
        pocketed(g, 'grey', 0, 0, 0, 0.2, h, 2, Math.max(1, Math.round(h / 0.12)), 0.01, {
          web: 0.014,
          floor: 'darkG',
          ao: 0.8,
        });
    });
  }
  g.at(M(T(cx - 0.35, by - 0.02, z0 + 0.06), RY(PI)), () => {
    for (const k of [-1, 1]) g.box('anod', 0.03, 0.2, 0.012, k * 0.15, 0.03, -0.012, 0.003);
  });
  for (const x of [x0, x1]) g.box('machD', 0.056, 0.034, 0.008, x, top - 0.12, z0 - 0.003, 0);
}
