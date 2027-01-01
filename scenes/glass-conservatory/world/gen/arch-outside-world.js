import {
  L,
  Y0,
  X,
  add,
  sub,
  scale,
  dot,
  cross,
  norm,
  mix3,
  mix,
  ss,
  noise,
  fbm,
  SITE,
  DOOR_X,
  Out,
  qd,
  tr,
  bx,
  chb,
  bar,
  turn,
  piece,
  place,
  axis,
  terrain,
  quadFix,
} from './arch-outside-core.js';
import { Woods } from './arch-outside-trees.js';
import { BRICK, STONE, wall, estateWall, gatedWall, ridge } from './arch-outside-build.js';
const PAINT = [0.3, 0.3, 0.26];
const WX = L.x0,
  SW = L.z1 + 11;
const GX = SITE.gx + 14,
  BX = GX + 12;
const GZ0 = L.wz1,
  GZ1 = L.z1 - 1.5,
  GAZ = GZ0 + 7;
const NZ = SITE.gz;
const EX = Math.max(SITE.gx + 10, L.wx1 + 15.5);

const out = (x, z) => Math.max(WX - 2 - x, x - BX - 1, NZ + 2 - z, z - SW - 2, 0);
const edge = (z) => EX + 1.8 * Math.sin(z * 0.17 + 1) + 5 * ss(GZ0 - 12, GZ0, z) + (noise(z * 0.2, 3, 9) - 0.5) * 3;
const H = (x, z) => {
  const d = out(x, z);
  if (d <= 0) return Y0;
  return Y0 + (Math.max(0, fbm(x * 0.018 + 3, z * 0.018, 21, 3) - 0.35) * 8 + 14 * ss(0, 70, d)) * ss(0, 20, d);
};
const CX = L.wx1 + 3.2,
  CZ = L.wz0 + 4;
const walks = [
  [L.x1 - 0.5, L.x1 + 1.3, L.wz1 - 1.3, L.z1 + 2],
  [L.x0 - 1, L.x1 + 1.3, L.z1 - 0.5, L.z1 + 2],
  [DOOR_X - 0.85, DOOR_X + 0.85, L.z1, SW + 10],
  [L.x1, BX - 3, GAZ - 0.9, GAZ + 0.9],
  [L.wx1 - 0.5, L.x1 + 1.3, L.wz1 - 1.3, L.wz1 + 0.3],
  [CX - 0.6, CX + 0.6, CZ - 0.6, L.wz1],
  [L.wx1 - 0.5, CX + 0.6, CZ - 0.6, CZ + 0.6],
];
export function build() {
  const O = new Out(1841);
  O.H = H;
  const r = O.r;
  const G0 = O.get('soil', 'ground'),
    B = O.get('brick'),
    S = O.get('stone'),
    M = O.get('matte'),
    GL = O.get('glossy', 'glazing');
  const W = new Woods(O, 420000),
    C = { O, B, S, M, GL, r };
  const leaf = (i) => (i % 4 === 2 ? W.K[1] : W.Y),
    deep = (i) => (i % 2 ? W.Y : 3);
  const E = (z, d) => [edge(z) + d, z];
  estateWall(O, NZ - 20, SW + 14, 2.8);
  gatedWall(O, M, [SITE.gx + 7, SW], [WX, SW], 2.1, SITE.gx + 7 - DOOR_X, 1.3);
  gatedWall(O, M, [GX, GZ0], [GX, GZ1], 1.5, GAZ - GZ0, 1.5);
  wall(O, [BX, GZ0 - 0.2], [BX, GZ1 + 0.2], 3, { face: 1, fine: 0, bay: 0 });
  wall(O, [GX, GZ0], [BX, GZ0], 2.6, { face: 1, fine: 0 });
  wall(O, [BX, GZ1], [GX, GZ1], 2.2, { face: -1, fine: 0 });
  vinery(C, place(BX - 0.2, Y0, GAZ - 6, -Math.PI / 2), 12, 3.6);
  W.border((u) => [CX + 1.4 + 0.4 * u, mix(L.wz1 - 2.5, mix(L.wz1, CZ, 0.45), u)], (L.wz1 - CZ) * 0.45 - 2.5, 0.75);
  W.border((u) => [CX + 1.5 + 1.5 * u * u, mix(mix(L.wz1, CZ, 0.55), CZ - 0.5, u)], (L.wz1 - CZ) * 0.5, 0.85);
  W.border((u) => [CX + 3.5 + 5 * u + 1 * Math.sin(u * 5), mix(L.wz1 - 7, L.wz0 - 1, u)], 15, 1.2);
  W.border((u) => [mix(L.wx1 + 1.5, CX + 7.5, u), CZ - 2.2 - 2.5 * u + 0.6 * Math.sin(u * 6)], 11, 1.1);
  W.nearTree(L.wx1 + 11.5, mix(L.wz1, L.wz0, 0.6), 10, 3);
  W.border((u) => [mix(CX + 2, EX - 4, u) + Math.sin(u * 4), mix(NZ + 4, L.wz0 - 4, u * u)], 13, 1.25);
  for (let x = WX + 2; x < SITE.gx + 10; x += r.range(7.5, 9))
    W.tree(x, NZ - r.range(3.5, 5), r.range(12, 17), r.range(3.6, 4.2), 0, 5, 3);
  W.scrub([WX - 3, NZ - 6], [EX - 2, NZ - 6], 7, { fine: 1 });
  W.scrub([EX - 2, NZ - 6], E(NZ + 6, 3), 7, { fine: 1 });
  for (let z = NZ + 1; z < GZ0 - 5; z += r.range(7.5, 9))
    W.tree(...E(z, r.range(1, 3)), r.range(11, 15), r.range(3.6, 4.4), 0, 4, 4);
  const zm = (NZ + GZ0) / 2 - 2;
  W.scrub(E(NZ + 6, 3), E(zm, 4), 6, { fine: 1, cheap: 1 });
  W.scrub(E(zm, 4), [GX + 5, GZ0 - 3], 6, { fine: 1, cheap: 1 });
  W.screen(
    [L.x0 + 2.9, 1.3, L.z1 - 8],
    16,
    66,
    58,
    (az) =>
      10 + 7 * Math.exp(-(((az - 32) / 14) ** 2)) + 5 * Math.exp(-(((az - 60) / 6) ** 2)) + 2 * Math.sin(az * 0.5),
  );
  W.thicket(DOOR_X + 4.2, SW - 1, 2.4, 1.8, leaf, 4);
  W.thicket(DOOR_X - 4, SW - 1, 2.4, 2.3, leaf, 4);
  W.thicket(SITE.gx + 7.5, SW - 1, 4, 4, deep, 5);
  W.thicket(GX + 1, GZ0 - 0.5, 4, 4, deep, 5);
  W.thicket(GX + 6, GZ0 - 2.5, 4, 4.5, 3, 4);
  W.thicket(GX - 0.5, GAZ + 5.5, 3.4, 2.2, leaf, 5);
  W.thicket(GX + 0.5, GZ1 + 1.5, 5, 4.5, deep, 5);
  W.thicket(L.wx1 + 11.5, mix(L.wz1, L.wz0, 0.6) - 1.5, 2.2, 1.6, W.B, 5);
  W.thicket(GX + 3.5, GAZ - 3, 2.2, 1.2, leaf, 3);
  W.thicket(GX + 3.5, GAZ + 3.2, 2.2, 1.3, leaf, 3);
  W.oak(DOOR_X + 6, SW + 14, 14);
  W.scrub([WX - 14, NZ - 19], [EX - 10, NZ - 19], 8, { deep: 1, cheap: 1 });
  W.row([WX - 8, NZ - 14], [EX - 8, NZ - 15], 10, 15, 22, 1);
  W.row([WX - 20, NZ - 30], [EX - 5, NZ - 28], 12, 18, 25, 2, { jit: 4 });
  W.scrub([BX + 8, GZ0 - 6], [BX + 8, GZ1 + 10], 8.5, { deep: 1, cheap: 1, step: 6.5 });
  W.row([BX + 11, GZ0 - 2], [BX + 11, GZ1 + 6], 11, 12, 17, 2);
  W.scrub([BX, GZ1 + 5], [SITE.gx + 12, SW + 7], 6, { deep: 1, cheap: 1 });
  W.row([GX + 8, GZ1 + 6], [SITE.gx + 14, SW + 6], 10, 10, 13, 2, { jit: 1 });
  W.scrub([WX - 6, SW + 18], [BX + 6, SW + 18], 6, { deep: 1, cheap: 1, step: 6.5 });
  W.row([WX - 2, SW + 22], [BX + 4, SW + 20], 13, 11, 17, 2);
  W.row([EX + 30, NZ - 16], [EX + 30, GZ0], 16, 18, 24, 2, { jit: 4 });
  W.row([WX - 20, NZ - 18], [WX - 24, NZ + 10], 14, 18, 24, 2);
  const hill = O.get('matte', 'hills');
  ridge(hill, {
    R: 220,
    a0: -180,
    a1: 180,
    step: 1.2,
    crest: (a) => 14 + 8 * Math.sin(a * 0.05),
    air: 0.3,
    trees: 3.5,
    seed: 4,
    depth: 30,
  });
  ridge(hill, {
    R: 330,
    a0: -180,
    a1: 180,
    step: 2.5,
    crest: (a) => 24 + 14 * Math.sin(a * 0.035 + 1),
    air: 0.55,
    seed: 7,
    depth: 40,
    rough: 12,
  });
  O.later(() => {
    const gr = [0.074, 0.065, 0.052],
      turf = [0.031, 0.052, 0.014],
      litter = [0.022, 0.03, 0.012];
    const cuts = (k) =>
      walks
        .flatMap((w) => [w[k], w[k + 1]])
        .flatMap((v) => [v - 0.04, v + 0.04])
        .sort((p, q) => p - q)
        .filter((v, i, A) => !i || v - A[i - 1] > 0.05);
    const xs = axis(WX - 1.5, GX, 1.2, -260, 300, 0.25, cuts(0)),
      zs = axis(NZ - 4, SW, 1.3, -300, 260, 0.25, cuts(2));
    terrain(O, G0, xs, zs, H, (x, z) => {
      const n = 0.8 + 0.4 * fbm(x * 0.25, z * 0.25, 5, 2);
      if (walks.some((w) => x > w[0] && x < w[1] && z > w[2] && z < w[3])) return scale(gr, n);
      const grass = scale(mix3(turf, [0.042, 0.054, 0.018], ss(0.45, 0.7, fbm(x * 0.12, z * 0.12, 8, 2))), n);
      const wood = Math.max(
        ss(NZ + 3, NZ - 8, z),
        ss(GZ0 + 2, GZ0 - 6, z) * ss(-4, 5, x - edge(z)),
        ss(0, 14, out(x, z)),
      );
      const plot = ss(0, 1, Math.min(x - GX, BX - x, z - GZ0, GZ1 - z)) * ss(3, 4.5, Math.abs(z - GAZ));
      return mix3(scale(grass, 1 - 0.3 * plot), scale(litter, n), wood);
    });
  });
  return O.done();
}

function pane(GL, r, a, b, c, d, n, o = {}) {
  const k = r(),
    wash = o.wash;
  let lo = [0.025, 0.035, 0.025],
    hi = [0.07, 0.09, 0.1];
  if (o.roof) {
    lo = [0.07, 0.085, 0.09];
    hi = [0.12, 0.14, 0.15];
  }
  if (wash) {
    lo = [0.12, 0.125, 0.12];
    hi = [0.15, 0.15, 0.14];
  }
  const j = 0.7 + 0.6 * k;
  GL.ex = [wash ? 0.8 : r() * 0.3, 0, 0, k];
  GL.ao = 1;
  const tilt = norm(add(n, [r.range(-0.06, 0.06), r.range(-0.06, 0.06), r.range(-0.06, 0.06)]));
  GL.col = scale(lo, j);
  const A = GL.vp(a, tilt, 0, 0),
    Bq = GL.vp(b, tilt, 1, 0);
  GL.col = scale(hi, j);
  const Cq = GL.vp(c, tilt, 1, 1),
    D = GL.vp(d, tilt, 0, 1);
  quadFix(GL, A, Bq, Cq, D);
}

function strip(M, a, b, side, w, n, lift = 0.015) {
  const o = scale(n, lift),
    h = scale(norm(side), w / 2);
  qd(M, sub(add(a, o), h), add(add(a, o), h), add(add(b, o), h), sub(add(b, o), h), n);
}

function lights(C, p00, p10, p11, p01, nu, nv, o = {}) {
  const { M, GL, r } = C;
  let n = norm(cross(sub(p10, p00), sub(p01, p00)));
  if (o.n && dot(n, o.n) < 0) n = scale(n, -1);
  const P = (u, v) => mix3(mix3(p00, p10, u), mix3(p01, p11, u), v),
    side = sub(p10, p00),
    up = sub(p01, p00);
  piece(M, o.paint || PAINT, r, 0.2);
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++)
      pane(
        GL,
        r,
        P(i / nu, j / nv),
        P((i + 1) / nu, j / nv),
        P((i + 1) / nu, (j + 1) / nv),
        P(i / nu, (j + 1) / nv),
        n,
        { roof: o.roof, wash: o.wash !== undefined ? o.wash && r() < 0.8 : false },
      );
  for (let i = 1; i < nu; i++) strip(M, P(i / nu, 0), P(i / nu, 1), side, o.w ?? 0.045, n);
  for (let j = 1; j < nv; j++) strip(M, P(0, j / nv), P(1, j / nv), up, (o.w ?? 0.045) * 1.2, n);
  for (const [a, b, s] of [
    [p00, p10, up],
    [p01, p11, up],
    [p00, p01, side],
    [p10, p11, side],
  ])
    strip(M, a, b, s, (o.w ?? 0.045) * 2, n, 0.02);
}

function vinery(C, xf, length, D) {
  const { O, B, S, M, GL, r } = C,
    nb = Math.max(3, Math.round(length / 4) | 1),
    bw = length / nb,
    mid = nb >> 1;
  O.at([B, S, M, GL], xf, () => {
    const section = (a, b, d, knee, eave, top, zr, fine, wash, ends) => {
      piece(B, BRICK, r, 0, 0.1);
      bx(B, a, -0.3, 0, b, knee, d, 'yzY' + (ends[0] ? '' : 'x') + (ends[1] ? '' : 'X'));
      piece(S, STONE, r, 0.2, 0.2);
      bx(
        S,
        a - (ends[0] ? 0.04 : 0),
        knee - 0.08,
        ends[0] || ends[1] ? 0 : d - 0.2,
        b + (ends[1] ? 0.04 : 0),
        knee,
        d + 0.05,
        'zy',
      );
      const nl = Math.max(2, Math.round((b - a) / fine));
      lights(C, [a, knee, d - 0.03], [b, knee, d - 0.03], [b, eave, d - 0.03], [a, eave, d - 0.03], nl, 2, {
        n: [0, 0, 1],
      });
      lights(C, [a, eave, d], [b, eave, d], [b, top, zr], [a, top, zr], nl, 4, { roof: 1, n: [0, 1, 1], wash });
      lights(C, [a, top - 0.7, 0], [b, top - 0.7, 0], [b, top, zr], [a, top, zr], nl, 1, {
        roof: 1,
        n: [0, 1, -1],
        wash,
      });
      piece(M, PAINT, r, 0.2);
      bx(M, a, eave - 0.1, d - 0.06, b, eave + 0.04, d + 0.14, 'zxX');
      bar(M, [a, top + 0.05, zr], [b, top + 0.05, zr], 0.14, 0.16);
      piece(M, [0.2, 0.21, 0.2], r);
      for (let x = a + 0.2; x < b; x += 0.4) {
        for (const f of [1, -1])
          tr(M, [x - 0.07, top + 0.12, zr], [x + 0.07, top + 0.12, zr], [x, top + 0.36, zr], [0, 0, f]);
      }
      for (const [x, s, on] of [
        [a, -1, ends[0]],
        [b, 1, ends[1]],
      ]) {
        if (!on) {
          strip(M, [x, eave, d], [x, top, zr], [1, 0, 0], 0.12, [0, 0.8, 0.6], 0.03);
          continue;
        }
        const outline = [
          [0, knee],
          [d - 0.03, knee],
          [d - 0.03, eave],
          [zr, top],
          [0, top - 0.7],
        ];
        GL.ex = [0.1, 0, 0, r()];
        GL.ao = 1;
        for (let i = 1; i < 4; i++) {
          GL.col = [0.04, 0.055, 0.05];
          tr(GL, [x, knee, 0], [x, outline[i][1], outline[i][0]], [x, outline[i + 1][1], outline[i + 1][0]], [s, 0, 0]);
        }
        piece(M, PAINT, r, 0.2);
        for (let z = fine; z < d - 0.1; z += fine) {
          const t = z > zr ? mix(top, eave, (z - zr) / (d - zr)) : mix(top - 0.7, top, z / zr);
          strip(M, [x, knee, z], [x, t, z], [0, 0, 1], 0.05, [s, 0, 0]);
        }
        bar(M, [x, eave, d + 0.05], [x, top + 0.04, zr], 0.1, 0.14, [0, 1, 0]);
        bar(M, [x, top + 0.04, zr], [x, top - 0.7, 0], 0.1, 0.14);
        bx(M, x - 0.06, knee, d - 0.08, x + 0.06, eave, d + 0.04, 'yY');
        turn(
          M,
          x,
          top + 0.05,
          zr,
          [
            [0.07, 0],
            [0.04, 0.2],
            [0.08, 0.28],
            [0, 0.6],
          ],
          6,
        );
      }
    };
    for (let i = 0; i < nb; i++) {
      const a = i * bw,
        b = a + bw,
        fine = i < nb * 0.6 ? 0.5 : 0.75;
      if (i === mid) section(a, b, D + 1.2, 0.75, 3.0, 5.6, 1.9, 0.5, false, [1, 1]);
      else section(a, b, D, 0.7, 1.85, 3.7, 1.2, fine, i % 3 === 1, [i === 0, i === nb - 1]);
      if (i !== mid && r() < 0.7) {
        const x = a + bw * 0.5;
        piece(M, PAINT, r);
        const p = (dx, t, l) => [x + dx, mix(3.7, 1.85, t) + l, mix(1.2, D, t)];
        qd(M, p(-0.7, 0.05, 0.05), p(0.7, 0.05, 0.05), p(0.7, 0.4, 0.45), p(-0.7, 0.4, 0.45), [0, 1, 0.3]);
        piece(M, [0.3, 0.3, 0.27], r);
        qd(M, p(-0.7, 0.05, 0.04), p(0.7, 0.05, 0.04), p(0.7, 0.4, 0.44), p(-0.7, 0.4, 0.44), [0, -1, -0.3]);
      }
    }
    const xc = (mid + 0.5) * bw,
      zd = D + 1.2;
    piece(M, [0.3, 0.31, 0.28], r, 0.3);
    bx(M, xc - 0.6, 0, zd, xc + 0.6, 0.8, zd + 0.08);
    for (const s of [-0.6, 0, 0.6]) bx(M, xc + s - 0.05, 0.8, zd - 0.02, xc + s + 0.05, 2.5, zd + 0.08);
    piece(S, STONE, r, 0.4);
    chb(S, xc - 0.8, -0.1, zd, xc + 0.8, 0.1, zd + 0.5);
    {
      piece(B, BRICK, r);
      bx(B, -0.3, -0.3, -0.36, length + 0.3, 3.6, 0.02, 'y');
    }
  });
  const c = X.apply(xf, [length / 2, 0, D / 2]);
  O.sh.box(c[0], c[2], length / 2, D / 2, 2.8, Math.atan2(-xf[8], xf[0]), 0.6);
}
