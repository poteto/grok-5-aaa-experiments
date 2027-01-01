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
  frameY,
  frameZ,
  wall,
  azp,
  rrect,
  rect,
  circle,
} from './geo.js';
import * as P from './props.js';
import * as K from './structure-kit.js';
import * as DF from './structure-door.js';
const { block, bolt, stud, screw, rivet, bolts4, row, circleOf, on, pocket, pocketed, hole, pad } = K;
const SKIN = 4.38,
  RI = 3.86,
  W = 0.5;
const wrapA = (a) => (((a % 360) + 540) % 360) - 180;
const deg = (m, r = RI) => m / r / D2R;

export function latch(g) {
  if (!K.near(g, [0, 0, 0], 9)) return;
  pad(g, 'anod', -0.21, 0, 0, 0.23, 0.26, 0.01, 0.015);
  for (const a of [-1, 1]) for (const b of [-1, 1]) bolt(g, -0.21 + a * 0.085, b * 0.115, 0.009, 0.007);
  bolt(g, -0.125, 0.085, 0.07, 0.007);
  bolt(g, -0.125, -0.085, 0.07, 0.007);
  g.box('machD', 0.044, 0.044, 0.006, -0.275, 0.06, 0.071, 0);
  for (const s of [-1, 1]) {
    g.c('anod', 'y', 0.036, 0.012, -0.13, s * 0.072, 0.12, 16, { ch: 0 });
    g.c('machD', 'y', 0.028, 0.016, -0.13, s * 0.092, 0.12, 6, { exact: true });
    g.at(M(T(-0.17, s * 0.0675, 0.1), RX((-s * PI) / 2)), () => {
      hole(g, -0.045, s * 0.01, 0, 0.016, 'mach', 14);
    });
  }
  g.box('mach', 0.1, 0.03, 0.016, -0.27, -0.02, 0.09, 0.004);
  g.c('chrome', 'y', 0.012, 0.05, -0.3, -0.02, 0.09, 12);
  g.at(M(T(-0.13, 0, 0.12), RY(-0.35)), () => {
    for (const s of [-1, 1])
      g.at(M(T(0, s * 0.0375, 0), RX((-s * PI) / 2)), () => {
        pocket(g, 0.09, 0, 0, 0.1, 0.022, { mat: 'yellow', floor: 'brass', lip: 0.004, d: 0.004, n: 3 });
        screw(g, 0.19, s * 0.03, 0, 0.008);
      });
    pocket(g, 0.1, 0, 0.0275, 0.12, 0.03, { mat: 'yellow', floor: 'brass', lip: 0.005, d: 0.004, n: 3 });
    for (const s of [-1, 1]) g.c('machD', 'y', 0.022, 0.008, 0.19, s * 0.052, -0.09, 6, { exact: true });
    g.c('chrome', 'y', 0.012, 0.08, -0.1, 0, 0, 12);
  });
}
export function door(g, L, near, leaf) {
  const d = L.door,
    A0 = d.az - d.half,
    A1 = d.az + d.half,
    H = d.y1 - d.y0,
    wa = deg(W);
  const hdr = Array.from({ length: 5 }, (_, i) => lerp(A0 + 6, A1 - 6, i / 4));
  const sil = Array.from({ length: 5 }, (_, i) => lerp(A0 + 8, A1 - 8, i / 4));
  const pk = { web: 0.018, rad: 0.025, floor: 'frame', ao: 0.7 };
  for (const [y, s, ls] of [
    [d.y0, -1, sil],
    [d.y1, 1, hdr],
  ]) {
    for (const [r, w, h] of [
      [4.38, 0.02, 0.016],
      [4.285, 0.015, 0.012],
    ]) {
      const sec = [];
      for (let i = 0; i <= 4; i++) {
        const q = (i / 4) * PI;
        sec.push([r + Math.cos(q) * (w + 0.002), y - s * (0.004 + Math.sin(q) * (h - 0.002))]);
      }
      g.arc('rubber', sec, A0, A1, { step: 4 });
      for (const k of [-1, 1])
        g.arc(
          'anod',
          [
            [r + k * (w + 0.004), y],
            [r + k * (w + 0.016), y],
            [r + k * (w + 0.016), y - s * 0.009],
            [r + k * (w + 0.004), y - s * 0.009],
          ],
          A0,
          A1,
          { step: 4 },
        );
    }
    for (let a = A0 + 7; a < A1 - 6; a += 4.8)
      g.at(on(azp(a, 4.333, y - s * 0.004), [0, -s, 0], [Math.cos(a * D2R), 0, -Math.sin(a * D2R)]), () =>
        stud(g, 0, 0, 0, 0.008),
      );
    const has =
      s < 0
        ? (a) => !((L.deployer && azp(a, RI, 0)[0] < L.deployer.seat[0] + 1.0) || near(azp(a, RI, y)))
        : (a) => !leaf && !near(azp(a, RI, y));
    DF.edge(g, A0, A1, y, s, ls, has);
    for (let a = A0 - wa + 1; a < A1 + wa - 0.5; a += 4.4)
      g.at(wall(a, RI - 0.03, y + s * (W - 0.03)), () => stud(g, 0, 0, 0, 0.009, 'anod'));
    g.arc(
      'anod',
      [
        [RI + 0.012, y + s * 0.2],
        [RI + 0.048, y + s * 0.17],
        [RI + 0.052, y + s * 0.175],
        [RI + 0.016, y + s * 0.205],
      ],
      A0,
      A1,
    );
  }
  const jy = Array.from({ length: 6 }, (_, i) => lerp(d.y0 + 0.55, d.y1 - 0.55, i / 5));
  for (const [a, s] of [
    [A0, -1],
    [A1, 1],
  ]) {
    if (!K.near(g, azp(a, RI, (d.y0 + d.y1) / 2), 9)) continue;
    g.at(M(RY(a * D2R), S(s, 1, 1)), () => {
      for (const [r, w, h] of [
        [4.38, 0.02, 0.016],
        [4.285, 0.015, 0.012],
      ]) {
        g.rod('rubber', [-0.004, d.y0, r], [-0.004, d.y1, r], h - 0.002, 12, { caps: false });
        for (const k of [-1, 1]) g.box('anod', 0.009, H, 0.012, -0.0045, (d.y0 + d.y1) / 2, r + k * (w + 0.01), 0);
      }
      g.at(on([-0.004, 0, 4.333], [-1, 0, 0], Y), () => row(g, d.y0 + 0.5, 0, d.y1 - 0.5, 0, 0, 0.32, 0.008, stud));
      const FJ = M(wall(a, RI, 0), S(s, 1, 1));
      DF.jamb(g, d, jy, (y) => !near(xp(FJ, [-0.2, y, 0.1])), s);
      g.at(on([W - 0.03, 0, RI - 0.03], [0, 0, -1], Y), () =>
        row(g, d.y0 - 0.4, 0, d.y1 + 0.4, 0, 0, 0.3, 0.009, (g, x, y, z, r) => stud(g, x, y, z, r, 'anod')),
      );
      for (let y = d.y0; y <= d.y1 + 0.01; y += H / 6)
        g.at(on([W + 0.06, y + 0.01, SKIN - 0.13], Y, X), () => hole(g, 0, 0, 0, 0.03, 'steelD', 14));
    });
    const F = M(wall(a, RI, 0), S(s, 1, 1));
    g.at(F, () => {
      DF.jambFace(g, jy, s);
      for (let i = 0; i < 5; i++) {
        const y = (jy[i] + jy[i + 1]) / 2;
        if (i % 2 === 0) {
          g.c('machD', 'y', 0.028, 0.07, -0.41, y + 0.2, 0.06, 16);
          for (const k of [-1, 1]) g.c('mach', 'y', 0.031, 0.01, -0.41, y + 0.2 + k * 0.03, 0.06, 16, { ch: 0 });
        }
      }
      for (const y of jy) {
        for (const k of [-1, 1]) g.c('mach', 'y', 0.04, 0.012, -0.41, y + k * 0.045, 0.06, 16, { ch: 0 });
        if (!near(xp(F, [-0.2, y, 0.1]))) {
          g.rod('chrome', [-0.41, y - 0.02, 0.07], [-0.3, y - 0.02, 0.09], 0.01, 10);
          g.c('machD', 'x', 0.016, 0.02, -0.36, y - 0.02, 0.079, 6, { exact: true });
        }
      }
      for (let i = 0; i < 6; i++) g.c('machD', 'y', 0.078, 0.012, -0.41, d.y0 - 0.1 + i * 0.06, 0.09, 24, { ch: 0 });
      g.c('anod', 'y', 0.08, 0.03, -0.41, d.y0 + 0.25, 0.09, 24);
      bolts4(g, 0.11, 0.15, 0.14, 0.008, bolt, -0.41, d.y0 - 0.25);
    });
    for (const [y, t] of [
      [d.y0, -1],
      [d.y1, 1],
    ])
      g.at(M(wall(a, 4.3, y), S(-s, t, 1), T(0, 0, 0.3)), () => {
        if (!K.faces(g)) return;
        const c = 0.42;
        for (const i of [1, 2, 6, 7]) {
          const q = ((i / 8) * PI) / 2,
            r = c + 0.035;
          bolt(g, -c + r * Math.sin(q), -c + r * Math.cos(q), 0, 0.009);
        }
        DF.corner(g);
        const A = [],
          B = [];
        for (let i = 0; i <= 12; i++) {
          const q = ((i / 12) * PI) / 2;
          A.push([-c + (c + 0.012) * Math.sin(q), -c + (c + 0.012) * Math.cos(q), 0.002]);
          B.push([-c + (c + 0.004) * Math.sin(q), -c + (c + 0.004) * Math.cos(q), -0.16]);
        }
        g.tube('anod', A, 0.006, 6);
        g.tube(
          'rubber',
          B.map((p) => [p[0], p[1], -0.12]),
          0.007,
          6,
        );
      });
  }
  if (leaf) return;
  const top = d.y1 + W,
    yT = L.bay.y1 - 0.1;
  hdr.forEach((a, i) => {
    g.at(wall(a, RI, d.y1 + 0.41), () => {
      for (const k of [-1, 1]) g.c('mach', 'x', 0.03, 0.016, k * 0.048, 0, 0.06, 20);
      bolts4(g, 0.05, 0.05, 0.1, 0.006, screw);
    });
    if (i < 4)
      g.at(wall((a + hdr[i + 1]) / 2, RI, d.y1 + 0.41), () => {
        g.box('anod', 0.05, 0.1, 0.03, 0, 0, 0.015, 0.004);
        g.c('anod', 'x', 0.03, 0.04, 0, 0, 0.06, 20);
        g.box('anod', 0.04, 0.04, 0.03, 0, 0, 0.04, 0);
        for (const k of [-1, 1]) screw(g, 0, k * 0.038, 0.03, 0.006);
      });
  });
  for (const [a, s] of [
    [A0, -1],
    [A1, 1],
  ]) {
    g.at(wall(a + s * deg(0.41), RI, d.y1 + 0.41), () => {
      bolts4(g, 0.11, 0.11, 0.12, 0.008);
      g.at(M(T(0, 0, 0.12), RX(PI / 2)), () => g.cyl('anod', 0.04, 0, 0.012, 24));
      g.c('mach', 'y', 0.03, 0.02, 0, -0.09, 0.06, 20);
      g.c('mach', 'x', 0.03, 0.02, s * 0.09, 0, 0.06, 20);
    });
    const ac = a + s * wa * 0.55,
      dep = SKIN - RI;
    if (K.near(g, azp(ac, RI, top + 1), 9))
      g.at(wall(ac, SKIN, 0), () => {
        block(g, 'anod', 0, top + 0.25, dep - 0.001, 0.22, 0.13, 0.008, 0.003);
        for (const k of [-1, 1])
          row(g, -0.08, top + 0.25 + k * 0.035, 0.08, top + 0.25 + k * 0.035, dep + 0.007, 0.053, 0.008, bolt);
        for (const k of [-1, 1])
          g.at(M(T(k * 0.14, 0, 0), RY((k * PI) / 2)), () => {
            pocketed(g, 'frame', -k * 0.26, top + 0.25, 0, 0.36, 0.13, 1, 1, 0.012, pk);
          });
        g.at(T(0, top + 0.95, 0), () => {
          bolts4(g, 0.34, 0.38, 0.55, 0.01);
          g.at(M(T(0, 0.02, 0.55), RX(PI / 2)), () => {
            g.ring('machD', 0.1, 0.125, 0, 0.012, 40);
            g.ring('anod', 0.09, 0.1, 0, 0.03, 40);
          });
          circleOfAt(g, 0, 0.02, 0.112, 10, 0.562, 0.006);
          for (const k of [-1, 1])
            g.at(M(T(k * 0.21, 0, 0.3), RY((k * PI) / 2)), () => {
              pocketed(g, 'grey', 0, 0, 0, 0.4, 0.36, 2, 2, 0.012, { web: 0.02, rad: 0.03, floor: 'panelM' });
            });
          g.at(T(0, 0, 0.36), () => {
            g.cyl('anod', 0.16, 0.23, 0.26, 40);
            g.cyl('anod', 0.14, 0.74, 0.78, 40, { r1: 0.1 });
            g.at(M(T(0, 0.26, 0), RX(-PI / 2)), () => circleOf(g, 0.148, 10, 0, 0.007, stud));
            for (let i = 0; i < 4; i++)
              g.at(RY((i * PI) / 2 + PI / 4), () => g.box('anod', 0.02, 0.44, 0.02, 0.145, 0.5, 0, 0.004));
          });
          g.box('machD', 0.1, 0.14, 0.12, -s * 0.19, 0.5, 0.36, 0.01);
          g.at(T(-s * 0.19, 0.5, 0.42), () => K.connector(g, 0, 0, 0, 0.02));
          const l = yT - top - 1.7;
          K.thread(g, 'chrome', [0, 0.8, 0.36], [0, 0.75 + Math.min(l, 0.8), 0.36], 0.03, 0.04);
        });
      });
  }
  for (let i = 1; i < 6; i++) {
    const a = lerp(A0, A1, i / 6);
    if (K.near(g, azp(a, 4.1, top + 0.9), 9))
      g.at(wall(a, SKIN, 0), () => {
        for (const k of [-1, 1]) g.c('mach', 'x', 0.05, 0.02, k * 0.06, top + 0.95, 0.3, 24);
        bolts4(g, 0.06, 0.1, 0.36, 0.008, bolt, 0, top + 0.95);
        const e = [
          [-(SKIN - RI - 0.05), top - 0.02],
          [-0.12, top + 0.7],
          [-0.12, 7.3],
        ].map(([x, y]) => [0, y, -x]);
        g.sweep('steel', e, rect(0.07, 0.012, 0.003), { up: Z });
        for (const k of [-1, 1])
          g.at(M(T(k * 0.012, 0, 0), RY((k * PI) / 2)), () => {
            hole(g, -k * 0.14, top + 0.16, 0, 0.07, 'steel', 20);
            hole(g, -k * 0.08, top + 0.42, 0, 0.035, 'steel', 14);
          });
      });
  }
  g.at(wall(d.az + 6, SKIN - 0.1, top + 0.5), () => {
    bolts4(g, 0.54, 0.34, 0.2, 0.008);
    g.box('machD', 0.4, 0.06, 0.006, 0, -0.08, 0.201, 0);
    for (const k of [-1, 1]) K.hinge(g, -0.3, k * 0.11, 0.19, 0.08);
    g.at(M(T(0, -0.2, 0.1), RX(PI / 2)), () => {
      for (const u of [-0.15, -0.05, 0.05, 0.15]) K.connector(g, u, 0, 0, 0.018);
    });
  });
  g.at(wall(A1 - 12, SKIN - 0.36, top + 0.95), () => {
    for (const k of [-1, 1]) g.box('machD', 0.04, 0.1, 0.06, k * 0.25, 0, -0.04, 0.004);
  });
}
function circleOfAt(g, x, y, r, n, z, b) {
  g.at(T(x, y, 0), () => circleOf(g, r, n, z, b, screw));
}

export function ring(g, y, a0, a1, depth, w, mat) {
  const ri = SKIN - depth;
  if (depth > 0.3) {
    for (let a = a0 + 4; a < a1 - 2; a += 7.5) {
      const p = azp(a, ri + 0.1, y);
      if (!K.near(g, p, 6.2)) continue;
      for (const s of [-1, 1])
        g.at(on([p[0], y + s * 0.008, p[2]], [0, s, 0]), () => {
          if (K.faces(g)) K.band(g, 'steel', circle(0.062, 14), -0.002, circle(0.046, 14), 0.006);
        });
    }
    for (let a = a0 + 1; a < a1 - 0.5; a += 3.75) {
      const p = azp(a, ri, y);
      if (!K.near(g, p, 6.2)) continue;
      g.at(wall(a, ri, y), () => {
        for (const s of [-1, 1]) stud(g, 0, s * 0.032, 0, 0.008, 'anod');
      });
    }
    if (a1 - a0 < 359)
      for (const [a, s] of [
        [a0, 1],
        [a1, -1],
      ]) {
        if (Math.abs(Math.abs(a) - 180) < 0.01 || !K.seen(azp(a, ri, y))) continue;
        g.at(wall(a + s * 1.2, ri, y), () => {
          pad(g, 'steelD', 0, 0, 0, 0.16, 0.14, 0.012, 0.01);
          bolts4(g, 0.1, 0.08, 0.011, 0.009);
        });
      }
  }
}

export function stringer(g, a, s0, s1, lift = 0) {
  if (!K.near(g, azp(a, SKIN, (s0 + s1) / 2), 5.6)) return;
  g.at(wall(a, SKIN, 0), () => {
    for (const [y, s] of [
      [s0, 1],
      [s1, -1],
    ]) {
      g.box('steelD', 0.05, 0.12, 0.008, 0, y + s * 0.06, 0.054 + lift, 0);
    }
    for (const y of [0.915, 2.745, 4.575, 6.405, 8.235])
      if (y > s0 + 0.1 && y < s1 - 0.1) {
        g.box('steelD', 0.06, 0.09, 0.01, 0, y, 0.124, 0);
      }
  });
}
