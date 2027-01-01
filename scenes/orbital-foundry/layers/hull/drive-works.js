//
//
import {
  T,
  M,
  RZ,
  frameY,
  lathe,
  tube,
  rod,
  cbox,
  box,
  beam,
  cyl,
  sphere,
  torus,
  quadN,
  extrude,
  filletPath,
  add,
  sub,
  norm,
  lerp,
  lerp3,
  TAU,
  X,
  Y,
  Z,
} from '../../models/yard-geo.js';
import { hash1 } from '../../models/yard-truss.js';
import { LAYOUT as L8 } from '../../models/yard-base.js';
import { VARIANT } from './drive-spec.js';

const A = VARIANT === 'regen';
const pipe = (g, pts, r, sides = 8, bend = r * 3) => tube(g, filletPath(pts, bend, 3), r, sides);
const bar = (g, a, b, w, h = w, up) =>
  beam(g, a, b, w, h, 0, up || (Math.abs(norm(sub(b, a))[1]) > 0.95 ? X : Y), false);
//
function vessel(g, a, b, r, n = 20, k = 0.6) {
  const L = Math.hypot(...sub(b, a)),
    d = r * k,
    pr = [];
  for (let i = 0; i <= 5; i++) {
    const t = -Math.PI / 2 + ((i / 5) * Math.PI) / 2;
    pr.push([i ? Math.cos(t) * r : 0, d + Math.sin(t) * d]);
  }
  for (let i = 0; i <= 5; i++) {
    const t = ((i / 5) * Math.PI) / 2;
    pr.push([i < 5 ? Math.cos(t) * r : 0, L - d + Math.sin(t) * d]);
  }
  g.with(frameY(sub(b, a), a), () => lathe(g, pr, n, { crease: 1.0 }));
}
const collar = (g, a, b, t, r, w, n = 20) => {
  const d = norm(sub(b, a)),
    c = lerp3(a, b, t);
  g.with(frameY(d, c), () =>
    lathe(
      g,
      [
        [r * 0.95, -w / 2],
        [r, -w / 2],
        [r, w / 2],
        [r * 0.95, w / 2],
      ],
      n,
      { crease: 0.4 },
    ),
  );
};
function kitOf(p) {
  const o = {};
  for (const k of ['Steel', 'Dark', 'Pale', 'Ochre', 'Bare', 'Copper', 'Cloth', 'Grey', 'Void', 'Lag'])
    o[k.toLowerCase()] = p.g('dv' + k);
  return o;
}

//
//
export function domeWorks(p) {
  const R = L8.foundry.crucibleRadius,
    g = kitOf(p);
  const S = (l, a, d) => [
    Math.cos(l) * (R + d) * Math.cos(a),
    Math.sin(l) * (R + d),
    Math.cos(l) * (R + d) * Math.sin(a),
  ];
  const arc = (gg, l0, l1, a0, a1, d, r, n = 10) =>
    tube(
      gg,
      Array.from({ length: n + 1 }, (_, i) => S(lerp(l0, l1, i / n), lerp(a0, a1, i / n), d)),
      r,
      6,
    );
  const plate = (gg, l0, l1, a0, a1, d, th = 0.25) => {
    const pt = (l, e) => [Math.cos(l) * (R + e), Math.sin(l) * (R + e)],
      n = Math.max(2, Math.ceil((a1 - a0) * 22)),
      pr = [pt(l0, d - th)];
    for (let i = 0; i <= 3; i++) pr.push(pt(lerp(l0, l1, i / 3), d));
    pr.push(pt(l1, d - th));
    lathe(gg, pr, n, { a0, a1, crease: 0.5 });
    for (const [a, s] of [
      [a0, -1],
      [a1, 1],
    ])
      quadN(gg, S(l0, a, d), S(l1, a, d), S(l1, a, d - th), S(l0, a, d - th), [-Math.sin(a) * s, 0, Math.cos(a) * s]);
  };
  const on = (l, a, d, fn) => {
    const n = norm(S(l, a, 0));
    g.dark.with(frameY(n, S(l, a, d), Y), fn);
  }; //
  const G = TAU / 12;
  for (const side of [1, -1])
    for (let k = 0; k < 12; k++) {
      const a0 = k * G,
        a1 = a0 + G,
        am = a0 + G / 2,
        h = hash1(k * 3.7 + side * 11);
      const L = (v) => side * v,
        span = (u, v) => (side > 0 ? [u, v] : [-v, -u]);
      const cover = (mat, u, v, f0, f1, d = 1.95) => {
        const [l0, l1] = span(u, v);
        plate(mat, l0, l1, lerp(a0, a1, f0), lerp(a0, a1, f1), d, 0.5);
      };
      const header = (f, d = 2.45) => {
        const ah = lerp(a0, a1, f);
        arc(g.bare, L(0.1), L(0.7), ah, ah, d, 0.34, 10);
        arc(g.steel, L(0.1), L(0.7), ah + 0.05, ah + 0.05, d, 0.26, 10);
        for (const l of [0.22, 0.38, 0.55]) {
          pipe(g.bare, [S(L(l), ah, d), S(L(l), ah - 0.1, d), S(L(l), ah - 0.13, 1.6)], 0.17, 6);
          on(L(l), ah - 0.06, d, () => {
            cyl(g.ochre, 0.28, 0, 0.45, 10);
            cyl(g.dark, 0.4, 0.45, 0.55, 10);
          });
          on(L(l + 0.08), ah + 0.025, d, () => {
            box(g.dark, 0.3, 0.9, 2.0, [0, -0.25, 0]);
          });
        }
      };
      const station = (l, f) =>
        on(L(l), lerp(a0, a1, f), 1.9, () => {
          cbox(g.grey, 2.4, 1.2, 3.4, 0.12, [0, 0.6, 0]);
          cbox(g.dark, 2.0, 0.15, 3.0, 0.05, [0, 1.25, 0]);
          for (let j = -1; j <= 1; j++) {
            cylAt(g.pale, [0.5, 1.6, j * 0.8], 0.2, 0.7);
            rod(g.copper, [0.5, 1.9, j * 0.8], [-side * 6, 1.2, j * 0.8], 0.12, 6);
          }
          for (const e of [-1, 1])
            for (let j = 0; j < 5; j++) box(g.steel, 0.12, 0.9, 0.6, [-1 + j * 0.5, 0.6, e * 2.0]);
        });
      const zone = (k + (side > 0 ? 0 : 1)) % 3;
      if (A) {
        //
        cover(g.dark, 0.14, 0.65, 0.02, 0.98, 1.75);
        if (zone === 0) {
          cover(g.cloth, 0.15, 0.37, 0.05, 0.95);
          cover(g.cloth, 0.385, 0.63, 0.05, 0.95);
          for (const f of [0.2, 0.8]) arc(g.dark, L(0.14), L(0.64), lerp(a0, a1, f), lerp(a0, a1, f), 2.0, 0.12, 8);
          for (const l of [0.2, 0.32, 0.44, 0.56])
            for (const f of [0.2, 0.8]) on(L(l), lerp(a0, a1, f), 2.0, () => box(g.bare, 0.5, 0.3, 0.7, [0, 0.1, 0]));
          station(0.27, 0.5);
          //
          for (let j = 0; j < 3; j++)
            arc(j === 1 ? g.copper : g.dark, L(0.32), L(0.7), am - 0.03 + j * 0.03, am - 0.03 + j * 0.03, 2.3, 0.14, 8);
          for (const l of [0.42, 0.52, 0.62]) on(L(l), am, 2.1, () => box(g.steel, 0.3, 0.5, 2.2, [0, 0.1, 0]));
        } else if (zone === 1) {
          for (const [u, v] of [
            [0.16, 0.29],
            [0.32, 0.45],
            [0.48, 0.62],
          ]) {
            cover(g.lag, u, v, 0.08, 0.5, 2.0);
            const [l0, l1] = span(u, v);
            for (let j = 0; j < 6; j++) {
              const a = lerp(a0, a1, 0.11 + j * 0.072);
              plate(g.steel, l0 + 0.01, l1 - 0.01, a - 0.004, a + 0.004, 2.35, 0.35);
            }
          }
          header(0.8);
        } else {
          cover(g.grey, 0.15, 0.63, 0.05, 0.95, 1.95);
          for (let j = 0; j < 3; j++)
            on(L(0.24), lerp(a0, a1, 0.45 + j * 0.13), 1.95, () => {
              cbox(g.cloth, 2.2, 0.7, 2.0, 0.1, [0, 0.35, 0]);
              box(g.dark, 1.2, 0.15, 0.3, [0, 0.75, 0]);
            });
          for (const l of [0.27, 0.39, 0.51]) arc(g.dark, L(l), L(l), a0 + 0.03, a1 - 0.03, 1.97, 0.1, 8);
          //
          const ar = lerp(a0, a1, 0.25);
          arc(g.ochre, L(0.18), L(0.6), ar, ar, 2.7, 0.1, 8);
          for (const l of [0.2, 0.39, 0.58]) rod(g.ochre, S(L(l), ar, 1.9), S(L(l), ar, 2.7), 0.08, 5);
          on(L(0.45), lerp(a0, a1, 0.62), 1.95, () => {
            cyl(g.steel, 1.5, 0, 0.3, 24, { ch: 0.08 });
            cyl(g.dark, 1.1, 0.3, 0.45, 20);
            box(g.bare, 0.2, 0.2, 1.2, [0, 0.6, 0]);
          });
          for (let j = 0; j < 3; j++)
            arc(
              j === 1 ? g.copper : g.bare,
              L(0.12),
              L(0.66),
              lerp(a0, a1, 0.86 + j * 0.035),
              lerp(a0, a1, 0.86 + j * 0.035),
              2.2,
              0.13,
              8,
            );
        }
      } else {
        //
        cover(g.void, 0.14, 0.65, 0.0, 1.0, 1.72);
        for (const l of [0.22, 0.38, 0.55]) {
          const [l0, l1] = span(l - 0.065, l + 0.065),
            pt = (ll, e) => [Math.cos(ll) * (R + e), Math.sin(ll) * (R + e)];
          const pr = (e) => [pt(l0, 1.7), pt(l0 + 0.02, 2.2 + e), pt(l1 - 0.02, 2.2 + e), pt(l1, 1.7)];
          lathe(l === 0.38 ? g.lag : g.dark, pr(0), 10, { a0, a1, crease: 0.4 });
          if (l !== 0.38) for (const o of [-0.02, 0.02]) arc(g.copper, L(l + o), L(l + o), a0, a1, 2.25, 0.16, 8);
          const a = lerp(a0, a1, 0.5 + (h - 0.5) * 0.3);
          lathe(g.steel, pr(0.25), 1, { a0: a - 0.015, a1: a + 0.015, crease: 0.4 });
        }
        for (const l of [0.3, 0.465]) arc(g.bare, L(l), L(l), a0, a1, 2.1, 0.18, 8);
        if (zone === 0) header(0.6, 2.8);
        else if (zone === 2) {
          for (let j = 0; j < 4; j++) {
            const a = lerp(a0, a1, 0.3 + j * 0.04);
            arc(g.copper, L(0.1), L(0.66), a, a, 3.0, 0.14, 8);
          }
          for (const l of [0.3, 0.465])
            on(L(l), lerp(a0, a1, 0.36), 2.6, () => box(g.dark, 0.5, 1.2, 2.2, [0, 0.2, 0]));
        } else
          for (const l of [0.22, 0.55])
            on(L(l), am, 2.6, () => {
              cbox(g.grey, 1.8, 0.9, 4.5, 0.1, [0, 0.45, 0]);
              for (let j = -3; j <= 3; j++) box(g.dark, 1.4, 0.3, 0.15, [0, 1.0, j * 0.55]);
            });
      }
    }
  //
  for (const s of [-1, 1]) {
    arc(g.bare, s * 0.1, s * 0.1, 0, TAU, 1.6, 0.35, 96);
    arc(g.dark, s * 0.07, s * 0.07, 0, TAU, 1.3, 0.22, 96);
  }
}

//
export function hoodWorks(p, L, w) {
  const g = kitOf(p),
    x0 = L,
    x1 = L + 13.5;
  box(g.dark, 13.5, 1.0, 2 * w, [x0 + 6.75, -5.7, 0]);
  box(g.void, 0.5, 9, 2 * w - 1, [x1 - 1.2, -0.6, 0]);
  if (A) {
    //
    const sec = (e, k = 1) => {
      const o = [];
      for (let i = 0; i <= 16; i++) {
        const t = (i / 16) * Math.PI,
          c = Math.cos(t),
          s = Math.sin(t);
        o.push([Math.sign(c) * Math.abs(c) ** 0.6 * (w + e), -1 + Math.abs(s) ** 0.7 * (6.2 + e)]);
      }
      return [[w + e, -5.4], ...o, [-w - e, -5.4]];
    };
    const shell = (gg, a, b, e, th) => {
      const o = sec(e),
        i = sec(e - th).reverse();
      extrude(gg, [...o, ...i], [a, 0, 0], [b, 0, 0], { up: Y, smoothAng: 0.6 });
    };
    for (let b = 0; b < 3; b++) shell(b === 1 ? g.lag : g.pale, x0 + 0.3 + b * 4.4, x0 + 4.5 + b * 4.4, -0.3, 0.4);
    for (let b = 0; b <= 3; b++) shell(b === 0 ? g.ochre : g.dark, x0 + b * 4.4 - 0.1, x0 + b * 4.4 + 0.7, 0.35, 0.9);
    extrude(g.dark, sec(-0.2), [x1 - 0.6, 0, 0], [x1, 0, 0], { up: Y });
    for (const e of [-1, 1]) {
      //
      rod(g.bare, [x0 + 0.5, 1.6, e * (w + 1.1)], [x1, 1.6, e * (w + 1.1)], 0.5, 10, true);
      rod(g.steel, [x0 + 0.5, -3.6, e * (w + 1.0)], [x1, -3.6, e * (w + 1.0)], 0.4, 8, true);
      for (let j = 0; j < 6; j++) {
        const x = x0 + 1.8 + Math.floor(j / 2) * 4.4 + (j % 2) * 1.6;
        pipe(
          g.bare,
          [
            [x, 1.6, e * (w + 1.1)],
            [x, 0.4, e * (w + 1.1)],
            [x, -0.2, e * (w - 0.4)],
          ],
          0.18,
          6,
        );
        pipe(
          g.steel,
          [
            [x, -3.6, e * (w + 1.0)],
            [x, -2.6, e * (w + 1.0)],
            [x, -2.2, e * (w - 0.4)],
          ],
          0.16,
          6,
        );
        cylAt(g.ochre, [x, 0.9, e * (w + 1.1)], 0.32, 0.4);
      }
    }
    //
    for (const x of [x0 + 2.6, x0 + 7.0])
      g.dark.with(T(x, 4.6, 0), () => {
        cyl(g.steel, 1.5, 0, 1.6, 20, { ch: 0.1 });
        cyl(g.dark, 1.7, 1.6, 1.9, 20);
        cyl(g.void, 1.3, 1.85, 1.95, 20);
        for (let j = -2; j <= 2; j++) box(g.bare, 0.1, 0.1, 2.4, [j * 0.5, 2.0, 0]);
      });
    pipe(
      g.lag,
      [
        [x0 + 11.2, 4.5, 0],
        [x0 + 11.2, 7.2, 0],
        [x0 + 11.2, 7.2, -w - 1.5],
        [x0 + 11.2, -6, -w - 1.5],
      ],
      0.8,
      12,
      1.5,
    );
    //
    box(g.dark, 13, 0.2, 1.6, [x0 + 6.7, -5.3, w + 1.4]);
    rod(g.ochre, [x0 + 0.3, -4.1, w + 2.1], [x1 - 0.3, -4.1, w + 2.1], 0.08, 5);
    for (let j = 0; j <= 6; j++)
      rod(g.ochre, [x0 + 0.3 + j * 2.15, -5.3, w + 2.1], [x0 + 0.3 + j * 2.15, -4.1, w + 2.1], 0.07, 4);
  } else {
    //
    for (let j = 0; j < 6; j++) {
      const x = x0 + 1.2 + j * 2.2;
      g.dark.with(M(T(x, -0.4, 0), RZ(-Math.PI / 2)), () => {
        lathe(
          g.dark,
          [
            [4.3, -0.6],
            [5.2, -0.6],
            [5.4, -0.4],
            [5.4, 0.4],
            [5.2, 0.6],
            [4.3, 0.6],
            [4.3, -0.6],
          ],
          32,
          { crease: 0.5 },
        );
        for (const o of [-0.25, 0.25]) g.copper.with(T(0, o, 0), () => torus(g.copper, 5.45, 0.2, 32, 6));
      });
      for (const e of [-1, 1]) bar(g.steel, [x, -5.3, e * 4.5], [x, -3.5, e * 3.6], 0.5);
    }
    for (const e of [-1, 1]) {
      for (const y of [-5, 5.4]) bar(g.ochre, [x0, y, e * (w + 0.4)], [x1, y, e * (w + 0.4)], 0.6, 0.8);
      for (let j = 0; j <= 3; j++) {
        const x = x0 + 0.3 + j * 4.3;
        bar(g.grey, [x, -5.2, e * (w + 0.4)], [x, 5.6, e * (w + 0.4)], 0.6);
        if (j < 3) bar(g.steel, [x, -5, e * (w + 0.4)], [x + 4.3, 5.4, e * (w + 0.4)], 0.3, 0.3, Z);
      }
    }
    for (let j = 0; j <= 3; j++)
      bar(g.grey, [x0 + 0.3 + j * 4.3, 5.6, -w - 0.4], [x0 + 0.3 + j * 4.3, 5.6, w + 0.4], 0.6);
    vessel(g.pale, [x0 + 1, 7.6, -1.5], [x1 - 1, 7.6, -1.5], 1.6, 20);
    for (const t of [0.25, 0.75]) {
      collar(g.dark, [x0 + 1, 7.6, -1.5], [x1 - 1, 7.6, -1.5], t, 1.75, 0.5);
      box(g.dark, 0.6, 1.2, 2.4, [lerp(x0 + 1, x1 - 1, t), 6.1, -1.5]);
    }
    for (let j = 0; j < 3; j++) {
      const x = x0 + 3.4 + j * 4.4;
      pipe(
        g.bare,
        [
          [x, 7.6, 0],
          [x, 7.6, 2.5],
          [x, 4.6, 2.5],
        ],
        0.25,
        6,
      );
    }
    rod(g.bare, [x0, -2.5, w + 1.2], [x1, -2.5, w + 1.2], 0.4, 8, true);
    box(g.dark, 0.8, 10.5, 2 * w, [x1 - 0.4, -0.3, 0]);
  }
}
function cylAt(g, c, r, h) {
  g.with(T(...c), () => cyl(g, r, -h / 2, h / 2, 10));
}

//
export function moduleWorks(p, c, [w, h, d], seed) {
  const g = kitOf(p),
    [cx, cy, cz] = c,
    x0 = cx - w / 2,
    x1 = cx + w / 2,
    y0 = cy - h / 2,
    y1 = cy + h / 2,
    z0 = cz - d / 2,
    z1 = cz + d / 2;
  const r = Math.min(h, d) * 0.36,
    hull = A ? 0.58 : 0.45,
    xm = x0 + w * hull;
  const a = [x0, cy, cz + 0.5],
    b = [xm, cy, cz + 0.5];
  //
  vessel(A ? g.cloth : g.lag, a, b, r, 28, 0.5);
  for (const t of [0.15, 0.22, 0.5, 0.78, 0.85]) collar(g.dark, a, b, t, r + 0.18, 0.5, 28);
  for (const an of [0.9, 2.2, -2.0])
    rod(
      g.steel,
      add(lerp3(a, b, 0.15), [0, Math.cos(an) * r, Math.sin(an) * r]),
      add(lerp3(a, b, 0.85), [0, Math.cos(an) * r, Math.sin(an) * r]),
      0.22,
      6,
    );
  collar(g.lag, a, b, 0.64, r + 0.1, w * hull * 0.22, 28);
  box(g.dark, w * hull * 0.24, 1.5, 1.0, [lerp(x0, xm, 0.36), cy + r * 0.25, cz + 0.5 + r * 0.95]);
  for (let j = 0; j < 4; j++)
    box(p.g(hash1(seed + j * 3) > 0.3 ? 'gPane' : 'gPaneDim', { castShadow: false }), 0.75, 0.8, 0.2, [
      lerp(x0, xm, 0.36) + (j - 1.5) * w * hull * 0.055,
      cy + r * 0.25,
      cz + 1.0 + r * 0.95,
    ]);
  rod(g.ochre, [x0 + r * 0.6, cy - r * 0.4, cz + r + 1.0], [xm - r * 0.6, cy - r * 0.4, cz + r + 1.0], 0.14, 5);
  for (let j = 0; j < 4; j++) {
    const x = lerp(x0 + r * 0.7, xm - r * 0.7, j / 3);
    rod(g.ochre, [x, cy - r * 0.4, cz + r + 1.0], [x, cy - r * 0.4, cz + r * 0.9], 0.1, 4);
  }
  //
  g.dark.with(frameY([-1, 0, 0], a), () => {
    cyl(g.steel, r * 0.45, -0.6, 0.8, 20, { ch: 0.1 });
    cyl(g.dark, r * 0.3, 0.8, 1.0, 16);
  });
  //
  bar(g.grey, [x0 + 2, y0 + 0.6, cz], [x1, y0 + 0.6, cz], 2.0, 1.2);
  for (const t of [0.22, 0.78])
    box(g.dark, 1.2, h / 2 - r + 1, r * 1.2, [lerp(x0, xm, t), y0 + (h / 2 - r + 1) / 2 + 0.4, cz + 0.5]);
  //
  const bw = x1 - xm,
    bx = (xm + x1) / 2;
  for (const y of [y0 + 0.4, y1 - 0.4]) for (const z of [z0 + 1, z1 - 1]) bar(g.steel, [xm, y, z], [x1, y, z], 0.6);
  for (const x of [xm + 0.3, bx, x1 - 0.3]) {
    for (const z of [z0 + 1, z1 - 1]) bar(g.steel, [x, y0, z], [x, y1, z], 0.6);
    for (const y of [y0 + 0.4, y1 - 0.4]) bar(g.steel, [x, y, z0 + 1], [x, y, z1 - 1], 0.6);
  }
  if (A) {
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) {
        const q = [xm + bw * (0.27 + i * 0.48), cy + (j - 0.5) * h * 0.42, cz + 1.5],
          rr = Math.min(h * 0.2, bw * 0.21);
        sphere(j ? g.pale : g.lag, rr, 18, 10, q);
        g.dark.with(T(...q), () => torus(g.dark, rr, 0.2, 20, 5));
      }
  } else {
    for (let i = 0; i < 4; i++) {
      const q = [xm + bw * (0.14 + i * 0.24), y0 + 1, cz + 2],
        e = [q[0], y1 - 1.2, q[2]],
        rr = bw * 0.1;
      vessel(g.pale, q, e, rr, 14);
      collar(g.dark, q, e, 0.5, rr + 0.12, 0.5, 14);
    }
  }
  box(g.dark, bw - 1, h - 2, 2.5, [bx, cy, z0 + 3]);
  for (const [o, rr, m] of [
    [0, 0.35, g.bare],
    [0.9, 0.28, g.copper],
  ])
    pipe(
      m,
      [
        [x0 + 3, cy + r + 0.5, cz - o],
        [x1 - 1, cy + r + 0.5, cz - o],
        [x1 - 1, cy, cz - o],
      ],
      rr,
      8,
    );
  for (let j = 0; j < 6; j++) box(g.lag, 0.2, 2.2, d * 0.55, [xm + 1.5 + (j * (bw - 3)) / 5, y1 + 1.0, cz]);
}

//
export function standWorks(p) {
  const g = kitOf(p);
  //
  const riser = (x, z, y0, y1, n) => {
    for (let i = 0; i < n; i++) {
      const r = [0.9, 0.6, 0.45, 0.45][i % 4],
        zz = z + i * 2.0;
      rod(i === 0 ? g.lag : i === 2 ? g.ochre : g.bare, [x, y0, zz], [x, y1 - i * 6, zz], r, 10, true);
      pipe(
        g.bare,
        [
          [x, y1 - i * 6 - 0.2, zz],
          [x, y1 - i * 6 + 1.5, zz],
          [x + 3, y1 - i * 6 + 1.5, zz],
        ],
        r * 0.9,
        8,
      );
    }
    for (let y = y0 + 4; y < y1; y += 9) box(g.dark, 2.4, 0.7, n * 2 + 0.6, [x + 0.6, y, z + (n - 1)]);
  };
  //
  const floor = (x, y, z, w, d) => {
    box(g.dark, w, 0.6, d, [x, y, z]);
    box(g.grey, w + 0.3, 1.0, 0.4, [x, y, z + d / 2]);
    box(g.grey, 0.4, 1.0, d, [x - w / 2, y, z]);
    rod(g.ochre, [x - w / 2, y + 1.6, z + d / 2], [x + w / 2, y + 1.6, z + d / 2], 0.14, 4);
    rod(g.ochre, [x - w / 2, y + 1.6, z - d / 2], [x - w / 2, y + 1.6, z + d / 2], 0.14, 4);
    for (let i = 0; i <= 4; i++) {
      rod(g.ochre, [x - w / 2 + (i * w) / 4, y, z + d / 2], [x - w / 2 + (i * w) / 4, y + 1.6, z + d / 2], 0.12, 4);
      rod(g.ochre, [x - w / 2, y, z - d / 2 + (i * d) / 4], [x - w / 2, y + 1.6, z - d / 2 + (i * d) / 4], 0.12, 4);
    }
  };
  //
  const arm = (a, b) => {
    for (const e of [-1, 1]) {
      bar(g.ochre, add(a, [e * 1.4, 0, 0]), add(b, [e * 1.0, 0, 0]), 0.5, 0.7);
      bar(g.steel, add(a, [e * 1.4, -2.5, 0]), add(b, [e, -1, 0]), 0.4);
    }
    for (let i = 1; i < 6; i++) {
      const q = lerp3(a, b, i / 6);
      bar(g.steel, add(q, [-1.3, 0, 0]), add(q, [1.3, 0, 0]), 0.35);
    }
    for (const e of [-0.5, 0.5]) rod(g.bare, add(a, [e, 0.7, 0]), add(b, [e, 0.7, 0]), 0.35, 8, true);
    cbox(g.pale, 3, 3, 1.6, 0.3, b);
  };
  const bottles = (x, y, z, n, r, hgt, m) => {
    for (let i = 0; i < n; i++) {
      const a = [x + (i - (n - 1) / 2) * (2 * r + 0.6), y, z],
        b = add(a, [0, hgt, 0]);
      vessel(m, a, b, r, 16);
      collar(g.dark, a, b, 0.35, r + 0.2, 0.6, 16);
      collar(g.dark, a, b, 0.7, r + 0.2, 0.6, 16);
      pipe(g.bare, [add(b, [0, -0.4, 0]), add(b, [0, 1.5, 0]), add(b, [0, 1.5, -r - 1])], 0.3, 6);
    }
    rod(g.bare, [x - n * r - 1, y + hgt + 1.5, z - r - 1], [x + n * r + 1, y + hgt + 1.5, z - r - 1], 0.45, 8, true);
  };
  const drum = (x, y, z, l, r, m) => {
    const a = [x - l / 2, y + r + 1, z],
      b = [x + l / 2, y + r + 1, z];
    vessel(m, a, b, r, 24, 0.5);
    for (const t of [0.25, 0.5, 0.75]) collar(t === 0.5 ? g.steel : g.dark, a, b, t, r + 0.2, 0.7, 24);
    for (const t of [0.25, 0.75]) box(g.dark, 1.2, r + 1, r * 1.5, [lerp(a[0], b[0], t), y + (r + 1) / 2, z]);
    pipe(
      g.bare,
      [
        [x + l * 0.1, y + 2 * r + 0.8, z],
        [x + l * 0.1, y + 2 * r + 3, z],
        [x + l * 0.1, y + 2 * r + 3, z - r - 3],
        [x + l * 0.1, y, z - r - 3],
      ],
      0.6,
      8,
      1.5,
    );
  };
  const ball = (x, y, z, r, m) => {
    const c = [x, y + r + 2, z];
    sphere(m, r, 24, 12, c);
    g.dark.with(T(...c), () => torus(g.dark, r, 0.45, 32, 6));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU,
        o = [Math.cos(a) * r, 0, Math.sin(a) * r];
      rod(g.steel, add(c, o), add([x, y, z], o), 0.4, 6);
      const a2 = a + TAU / 6;
      rod(g.steel, add(c, o), [x + Math.cos(a2) * r, y, z + Math.sin(a2) * r], 0.2, 4);
    }
    pipe(
      g.bare,
      [
        [x, y + 2.3, z],
        [x, y + 1, z],
        [x + r + 4, y + 1, z],
      ],
      0.6,
      8,
    );
  };
  const rack = (x, y, z, w, h, d) => {
    //
    const n = Math.round(w / 7);
    for (let i = 0; i <= n; i++) {
      const xx = x - w / 2 + (i * w) / n;
      for (const e of [-1, 1]) bar(g.grey, [xx, y, z + (e * d) / 2], [xx, y + h, z + (e * d) / 2], 0.7);
      for (const t of [0.5, 1]) bar(g.grey, [xx, y + h * t, z - d / 2], [xx, y + h * t, z + d / 2], 0.6);
    }
    [
      [0.5, -0.3, 0.9, g.lag],
      [0.5, 0.05, 0.7, g.bare],
      [0.5, 0.32, 0.5, g.steel],
      [1, -0.25, 0.6, g.bare],
      [1, 0.0, 0.5, g.ochre],
    ].forEach(([t, o, r, m]) =>
      rod(
        m,
        [x - w / 2 - 2, y + h * t + r + 0.3, z + o * d],
        [x + w / 2 + 2, y + h * t + r + 0.3, z + o * d],
        r,
        10,
        true,
      ),
    );
    box(g.dark, w, 0.4, 2, [x, y + h + 0.5, z + d * 0.3]);
  };
  const cabin = (x, y, z, l, r) => {
    const a = [x - l / 2, y + r + 0.8, z],
      b = [x + l / 2, y + r + 0.8, z];
    vessel(g.pale, a, b, r, 24, 0.45);
    for (const t of [0.2, 0.8]) {
      collar(g.dark, a, b, t, r + 0.2, 0.8, 24);
      box(g.dark, 1.2, r, r * 1.4, [lerp(a[0], b[0], t), y + r / 2, z]);
    }
    box(g.dark, l * 0.45, 1.6, 1, [x, y + r * 1.3 + 0.8, z + r * 0.93]);
    for (let i = 0; i < 5; i++)
      box(p.g(i === 3 ? 'gPaneDim' : 'gPane', { castShadow: false }), 1.1, 0.9, 0.3, [
        x + (i - 2) * l * 0.085,
        y + r * 1.3 + 0.8,
        z + r * 0.93 + 0.5,
      ]);
  };
  const fins = (x, y, z, w, h) => {
    for (let i = 0; i < 4; i++) box(g.lag, w / 4 - 0.5, h, 0.3, [x - w / 2 + ((i + 0.5) * w) / 4, y + h / 2 + 1, z]);
    for (const t of [1, h + 1]) rod(g.bare, [x - w / 2, y + t, z], [x + w / 2, y + t, z], 0.4, 8, true);
    for (const e of [-0.4, 0.4]) bar(g.dark, [x + e * w, y, z - 0.5], [x + e * w, y + h + 1, z - 0.5], 0.6);
  };
  if (A) {
    riser(-463.6, -61.5, -60, 44, 4);
    riser(-441.6, -61, -34, 58, 3);
    for (const y of [-22, -10, 24]) floor(-458, y, -58, 13, 15);
    floor(-436, 24, -58, 13, 15);
    floor(-414, -46, -58, 12, 14);
    bottles(-458, -21.7, -51.5, 3, 1.4, 8, g.lag);
    bottles(-436, 24.3, -51.5, 3, 1.5, 8, g.pale);
    arm([-458, 26, -51], [-462, 26, -24]);
    arm([-436, -12, -53], [-436, -12, -33]);
    drum(-449, 13.3, -46, 20, 4.2, g.pale);
    rack(-474, 13.3, -50, 14, 6, 10);
    cabin(-430, 36.3, -45, 20, 4.2);
    moduleWorks(p, [-460, -30.2, -47], [26, 11, 14], 2);
    //
    for (const [ya, yb] of [
      [-35.7, -22],
      [-3.7, 13],
    ]) {
      const za = -52.2;
      for (const e of [0, 1.6]) bar(g.steel, [-462, ya, za + e], [-454, yb, za + e], 0.3, 0.6, Z);
    }
  } else {
    riser(-463.6, -60, -60, 40, 2);
    ball(-450, 13.3, -46, 6, g.pale);
    ball(-473, 13.3, -50, 4.5, g.lag);
    rack(-432, 36.3, -45, 26, 7, 9);
    fins(-458, -24, -51.8, 12, 14);
    fins(-436, 16, -51.8, 12, 14);
    fins(-414, -58, -51.8, 10, 12);
    for (const y of [-26, 4]) floor(-458, y, -58, 13, 15);
    arm([-458, 6, -51], [-460, 8, -27]);
    cabin(-460, -35.7, -47, 22, 4.6);
  }
}
