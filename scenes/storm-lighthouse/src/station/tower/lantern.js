import {
  G,
  MAT,
  IDENT,
  TAU,
  mix,
  ss,
  rng,
  T,
  rad,
  cat,
  rotX,
  rotY,
  rotZ,
  cbox,
  beam,
  lathe,
  rod,
  ball,
  sweep,
  rectSec,
  extrude,
  grid,
  proto,
  hoop,
  spline,
} from './kit.js';
import { seg, rivetAt } from './fittings.js';
import { S } from './stone.js';
import { TW } from './tower.js';

const el = (a, e, rx = 1) => [Math.cos(a) * rx, e, Math.sin(a) * rx];

export function buildLantern(B) {
  const R = rng(77),
    { cx, cz, deck, lamp, lr } = TW;
  const g = B.g;
  const f = B.cage;
  const L0 = { x: cx, z: cz };
  const N = seg(144, 48),
    bays = 18;
  const paint = [1.3, 1.05, 0.9];
  const setP = (q, wear = 0.45, seed = 0.5) => q.set(MAT.PAINTED, { tint: paint, wear, seed });
  const yS = deck + 1.3,
    yE = lamp + 2.8;
  globalThis.INVLOD?.note('invLanternMark', { key: 'murette', geo: g, i: g.ni });
  setP(g, 0.4);
  lathe(
    g,
    [
      [lr + 0.3, deck],
      [lr + 0.3, deck + 0.12],
      [lr + 0.15, deck + 0.2, 0.3],
      [lr, deck + 0.3],
      [lr, yS - 0.25],
      [lr + 0.12, yS - 0.18],
      [lr + 0.22, yS - 0.12],
      [lr + 0.22, yS - 0.04],
      [lr + 0.12, yS],
      [lr - 0.2, yS],
      [lr - 0.2, deck + 0.1, 0.5, 0.2, 0.6],
    ],
    N,
    L0,
  );
  const panel = proto(
    'tw-murette',
    (p) => {
      setP(p);
      const w = (TAU * lr) / bays;
      cbox(p, w / 2 - 0.07, 0.25, -0.05, w / 2 + 0.07, 1.1, 0.1, 0.02);
      cbox(p, -w / 2 + 0.18, 0.4, -0.05, w / 2 - 0.18, 0.98, 0.04, 0.03);
      setP(p, 0.75);
      for (let i = 0; i <= 8; i++)
        for (const y of [0.46, 0.92]) rivetAt(p, mix(-w / 2 + 0.26, w / 2 - 0.26, i / 8), y, 0.04, 0.022);
      p.set(MAT.BRONZE, { wear: 0.6 });
      p.at(cat(T(0, 0.69, 0.04), rotX(Math.PI / 2)), () => {
        lathe(
          p,
          [
            [0.19, 0],
            [0.19, 0.03],
            [0.15, 0.05],
            [0.13, 0.02],
            [0.05, 0.06],
            [0.01, 0.07],
          ],
          16,
        );
      });
    },
    { noHeight: true, shadow: false },
  );
  for (let i = 0; i < bays; i++) {
    const a = (i / bays) * TAU;
    B.bins.add(panel, rad(TW.at(a, lr, deck), a), R(), 0.5);
  }
  g.at(rad(TW.at(TW.door + TAU / bays / 2, lr, deck), TW.door + TAU / bays / 2), () => {
    setP(g, 0.5, 0.8);
    cbox(g, -0.55, 0.05, -0.1, 0.55, 1.28, 0.25, 0.03);
    g.set(MAT.IRON, { wear: 0.6 });
    for (const y of [0.3, 1.0]) cbox(g, -0.52, y, 0.25, 0.2, y + 0.08, 0.29, 0.01);
  });
  const H = yE - yS,
    twist = (TAU / bays) * 2;
  const sec = [
    [-0.035, -0.06],
    [0.035, -0.06],
    [0.048, 0.0],
    [0.028, 0.07],
    [-0.028, 0.07],
    [-0.048, 0.0],
  ];
  setP(f, 0.5);
  for (const d of [-1, 1])
    for (let i = 0; i < bays; i++) {
      const pts = [],
        n = seg(24, 8),
        a = (i / bays) * TAU;
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        pts.push(TW.at(a + d * twist * t, lr + d * 0.015, yS + H * t));
      }
      sweep(f, pts, sec, { up: el(a + (d * twist) / 2, 0) });
    }
  f.set(MAT.BRONZE, { wear: 0.7, tint: [1.4, 1.0, 0.6] });
  for (let k = 1; k < 4; k++)
    for (let i = 0; i < bays; i++) {
      const t = k / 4;
      ball(f, TW.at((i / bays) * TAU + twist * t, lr + 0.04, yS + H * t), 0.075, 8);
    }
  setP(f);
  for (const y of [yS + 0.03, yE - 0.05])
    lathe(
      f,
      [
        [lr - 0.1, y - 0.06],
        [lr + 0.1, y - 0.06],
        [lr + 0.1, y + 0.06],
        [lr - 0.1, y + 0.06],
        [lr - 0.1, y - 0.06],
      ],
      N,
      L0,
    );
  globalThis.INVLOD?.note('invLanternMark', { key: 'eave', geo: g, i: g.ni });
  setP(g, 0.5);
  lathe(
    g,
    [
      [lr - 0.25, yE - 0.1],
      [lr + 0.1, yE - 0.1],
      [lr + 0.12, yE + 0.2, 0.2],
      [lr + 0.3, yE + 0.3],
      [lr + 0.45, yE + 0.42],
      [lr + 0.62, yE + 0.5],
      [lr + 0.66, yE + 0.62],
      [lr + 0.6, yE + 0.72],
      [lr + 0.5, yE + 0.64, 0.8],
      [lr + 0.2, yE + 0.62, 0.6],
    ],
    N,
    L0,
  );
  const brk = proto(
    'tw-eave',
    (p) => {
      setP(p, 0.6);
      p.push(rotY(-Math.PI / 2));
      extrude(
        p,
        [
          [-0.05, -0.25],
          [0.08, -0.25],
          [0.15, -0.1],
          [0.3, 0.05],
          [0.55, 0.12],
          [0.58, 0.2],
          [-0.05, 0.2],
        ],
        -0.05,
        0.05,
        { ch: 0.015 },
      );
      p.pop();
    },
    { shadow: false, noHeight: true },
  );
  for (let i = 0; i < bays * 2; i++) {
    const a = (i / (bays * 2)) * TAU + 0.08;
    B.bins.add(brk, rad(TW.at(a, lr + 0.05, yE + 0.3), a), R(), 0.6);
  }
  globalThis.INVLOD?.note('invLanternMark', { key: 'ceiling', geo: g, i: g.ni });
  g.set(MAT.PAINTED, { tint: [1.7, 1.6, 1.45], ao: 0.8 });
  lathe(
    g,
    [
      [0.01, yE + 1.0],
      [2.5, yE + 0.75],
      [lr - 0.2, yE - 0.05],
    ],
    48,
    L0,
  );
  globalThis.INVLOD?.note('invLanternMark', { key: 'dome', geo: g, i: g.ni });
  const yD = yE + 0.6,
    rD = lr + 0.25,
    hD = 3.1,
    ribs = 24;
  g.set(MAT.BRONZE, { wear: 0.5 });
  lathe(
    g,
    [
      [rD - 0.05, yD - 0.1],
      [rD - 0.05, yD + 0.35],
    ],
    N,
    L0,
  );
  const dome = (t) => {
    const th = t * 1.42,
      c1 = Math.cos(1.42);
    return [
      0.78 + ((rD - 0.95) * (Math.cos(th) - c1)) / (1 - c1) + 0.17 * Math.max(0, 1 - t * 10) ** 2,
      yD + 0.3 + (hD * Math.sin(th)) / Math.sin(1.42),
    ];
  };
  const prof = [],
    M = 36;
  for (let i = 0; i <= M; i++) prof.push(dome(i / M));
  for (let i = 0; i < ribs; i++) {
    const t = 0.95 + R() * 0.1;
    g.set(MAT.BRONZE, { seed: R(), wear: 0.5, tint: [t * 1.0, t * 1.0, t * 1.0] });
    const ni = seg(8, 3);
    grid(
      g,
      ni,
      M,
      (a, b) => {
        const u = a / ni,
          [r0, y] = prof[b],
          ang = ((i + u) / ribs) * TAU,
          seam = b % 7 === 0 && b > 0 ? 1 : 0,
          edge = Math.min(u, 1 - u);
        const r = r0 + Math.sin(u * Math.PI) * 0.06 * (r0 / rD) - seam * 0.012;
        return [
          cx + Math.cos(ang) * r,
          y,
          cz + Math.sin(ang) * r,
          ang * rD,
          (b / M) * 6,
          0.3 + 0.5 * (b / M),
          edge < 0.01 ? 0.6 : seam * 0.4,
          0.85 + 0.15 * ss(0, 0.2, edge),
        ];
      },
      { flip: true },
    );
  }
  g.set(MAT.BRONZE, { wear: 0.85 });
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * TAU;
    sweep(
      g,
      prof.map(([r, y]) => TW.at(a, r + 0.02, y + 0.01)),
      [
        [-0.07, -0.08],
        [0.07, -0.08],
        [0.05, 0.06],
        [0, 0.1],
        [-0.05, 0.06],
      ],
      { up: el(a, 0.8) },
    );
  }
  hoop(g, cx, yD + 0.33, cz, rD - 0.1, 0.08, N, 6);
  const ga = TW.door - 0.9;
  g.set(MAT.IRON, { wear: 0.6 });
  for (let k = 2; k < 22; k += 3) {
    const [r, y] = dome(k / M),
      w = 0.28 / r;
    sweep(
      g,
      [TW.at(ga - w, r, y), TW.at(ga - w, r + 0.14, y + 0.1), TW.at(ga + w, r + 0.14, y + 0.1), TW.at(ga + w, r, y)],
      0.025,
      { seg: 6 },
    );
  }
  globalThis.INVLOD?.note('invLanternMark', { key: 'vent', geo: g, i: g.ni });
  const yt = prof[M][1];
  g.set(MAT.BRONZE, { wear: 0.6 });
  lathe(
    g,
    [
      [0.85, yt - 0.1],
      [0.95, yt],
      [0.95, yt + 0.1],
      [0.7, yt + 0.2, 0.5],
      [0.62, yt + 0.35],
      [0.62, yt + 0.8],
      [0.8, yt + 0.9],
      [0.9, yt + 1.0],
      [0.3, yt + 1.08],
      [0.2, yt + 1.1],
    ],
    40,
    L0,
  );
  g.set(MAT.IRON, { cavity: 1, ao: 0.3 });
  lathe(
    g,
    [
      [0.5, yt + 0.3],
      [0.5, yt + 0.9],
    ],
    16,
    L0,
  );
  g.set(MAT.BRONZE, { wear: 0.8, tint: [1.3, 1.05, 0.8] });
  for (let i = 0; i < 5; i++) hoop(g, cx, yt + 0.38 + i * 0.1, cz, 0.66, 0.03, 32, 5);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    rod(g, TW.at(a, 0.68, yt + 0.3), TW.at(a, 0.68, yt + 0.9), 0.03, 0.03, 6);
  }
  ball(g, [cx, yt + 1.6, cz], 0.62, seg(40, 16));
  hoop(g, cx, yt + 1.6, cz, 0.62, 0.04, 40, 6);
  g.set(MAT.IRON, { wear: 0.6 });
  const [rp, yp] = dome(0.8);
  hoop(g, cx, yp + 0.75, cz, rp, 0.035, 64, 6);
  hoop(g, cx, yp + 0.4, cz, rp + 0.02, 0.025, 64, 5);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    rod(g, TW.at(a, rp, yp - 0.05), TW.at(a, rp, yp + 0.75), 0.035, 0.03, 6);
  }
  rod(g, [cx, yt + 2.1, cz], [cx, yt + 4.3, cz], 0.07, 0.03, 8);
  ball(g, [cx, yt + 2.35, cz], 0.16, 12);
  ball(g, [cx, yt + 3.95, cz], 0.11, 10);
  rod(g, [cx, yt + 4.3, cz], [cx, yt + 4.8, cz], 0.04, 0.003, 6);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    rod(g, [cx, yt + 2.7, cz], TW.at(a, 1.0, yt + 2.7), 0.03, 0.025, 6);
    ball(g, TW.at(a, 1.0, yt + 2.7), 0.08, 8);
  }
  const wa = Math.atan2(0.34, 0.94);
  g.at(cat(T(cx, yt + 3.35, cz), rotY(-wa)), () => {
    g.set(MAT.IRON, { wear: 0.7 });
    rod(g, [-1.5, 0, 0], [1.5, 0, 0], 0.04, 0.04, 6);
    g.set(MAT.BRONZE, { wear: 0.8, tint: [1.6, 1.1, 0.6] });
    extrude(
      g,
      [
        [-1.9, 0],
        [-1.3, 0.22],
        [-1.4, 0],
        [-1.3, -0.22],
      ],
      -0.02,
      0.02,
    );
    extrude(
      g,
      [
        [0.6, -0.06],
        [1.0, -0.38],
        [2.0, -0.45],
        [1.7, 0],
        [2.0, 0.45],
        [1.0, 0.38],
        [0.6, 0.06],
      ],
      -0.025,
      0.025,
    );
    ball(g, [-0.9, 0, 0], 0.13, 10);
  });
  const out = lr + 0.5,
    yc = deck + 0.75;
  f.set(MAT.IRON, { wear: 0.6 });
  lathe(
    f,
    [
      [out - 0.3, yc - 0.04],
      [out + 0.1, yc - 0.04],
      [out + 0.1, yc + 0.02],
      [out - 0.3, yc + 0.02],
      [out - 0.3, yc - 0.04],
    ],
    N,
    L0,
  );
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    beam(f, TW.at(a, lr, deck + 0.35), TW.at(a, out, yc - 0.05), 0.06);
    rod(f, TW.at(a, out + 0.05, yc), TW.at(a, out + 0.05, yc + 1.0), 0.03, 0.03, 6);
  }
  hoop(f, cx, yc + 1.0, cz, out + 0.05, 0.035, N, 6);
  hoop(f, cx, yc + 0.55, cz, out + 0.05, 0.022, N, 5);
  hoop(f, cx, yE + 0.25, cz, out + 0.1, 0.05, N, 6);
  for (let i = 0; i < bays; i++) {
    const a = (i / bays) * TAU;
    beam(f, TW.at(a, lr + 0.1, yE + 0.15), TW.at(a, out + 0.1, yE + 0.25), 0.06, 0.06, 0, [0, 1, 0]);
  }
  const la = TW.door + 4.6;
  f.at(rad(TW.at(la, out + 0.15, deck), la), () => {
    const top = yE + 0.35 - deck,
      bot = yc - deck + 0.05;
    for (const s of [-0.3, 0.3]) {
      sweep(
        f,
        spline([
          [s, bot, -0.05],
          [s, bot + 0.5, 0.05],
          [s, top - 0.6, 0.02],
          [s, top, -0.05],
          [s, top + 0.05, -0.25],
        ]),
        rectSec(0.05, 0.09),
        { up: [1, 0, 0] },
      );
      f.at(cat(T(s, top - 0.02, -0.05), rotZ(Math.PI / 2)), () =>
        lathe(
          f,
          [
            [0, -0.04],
            [0.1, -0.04],
            [0.1, 0.04],
            [0, 0.04],
          ],
          12,
        ),
      );
      f.at(cat(T(s, bot - 0.02, -0.05), rotZ(Math.PI / 2)), () =>
        lathe(
          f,
          [
            [0, -0.04],
            [0.08, -0.04],
            [0.08, 0.04],
            [0, 0.04],
          ],
          10,
        ),
      );
    }
    for (let y = bot + 0.3; y < top - 0.1; y += 0.32) rod(f, [-0.3, y, 0.03], [0.3, y, 0.03], 0.022, 0.022, 6);
  });
  globalThis.INVLOD?.note('invLanternMark', { key: 'inside', geo: g, i: g.ni });
  g.set(MAT.PAINTED, { tint: [1.2, 1.2, 1.15], wear: 0.4 });
  const yl = lamp - 2.35;
  lathe(
    g,
    [
      [1.5, deck + 0.05],
      [1.5, deck + 0.3],
      [0.9, deck + 0.5],
      [0.6, deck + 0.8],
      [0.55, yl - 0.5],
      [1.1, yl - 0.3],
      [1.9, yl - 0.12],
      [1.9, yl],
      [0, yl],
    ],
    40,
    L0,
  );
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    sweep(
      g,
      spline([
        TW.at(a, 1.4, deck + 0.3),
        TW.at(a, 0.85, deck + 0.5),
        TW.at(a, 0.7, yl - 0.6),
        TW.at(a, 1.6, yl - 0.22),
      ]),
      0.07,
      { up: el(a + 1.57, 0) },
    );
  }
  g.set(MAT.BRONZE);
  lathe(
    g,
    [
      [0.3, lamp + 2.6],
      [0.22, lamp + 2.9],
      [0.22, yE + 1.1],
    ],
    12,
    L0,
  );
  buildLens(B, yl);
}

function buildLens(B, yl) {
  const g = new G(40000),
    { cx, cz, lamp } = TW;
  const rr = 3.0,
    belt = 1.6,
    top = 2.7,
    bot = yl - lamp + 0.08;
  const brass = () => g.set(MAT.BRONZE, { wear: 0.6, tint: [1.6, 1.1, 0.6] });
  const hot = (k = 1) => g.set(MAT.LENS, { seed: k, tint: [k, k, k] });
  const dim = (k = 1) => g.set(MAT.WINDOW, { seed: k, tint: [k, k * 1.25, k * 1.7].map((v) => Math.min(2, v)) });
  const dark = () => g.set(MAT.GLASS, { ao: 0.6 });
  g.push(T(cx, lamp, cz));
  const panels = 6,
    span = TAU / panels;
  const E = (y) => {
    const q = Math.max(0, Math.abs(y) - belt);
    return y > 0 ? rr - 0.8 * q * q - 0.15 * q : rr - 0.5 * q * q;
  };
  const P = (a, y, o = 0) => {
    const r = E(y) + o;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  dim(0.8);
  lathe(
    g,
    [
      [E(bot) - 0.35, bot],
      [rr - 0.35, -belt],
      [rr - 0.3, 0],
      [rr - 0.35, belt],
      [E(2.1) - 0.35, 2.1],
      [E(top) - 0.35, top],
    ],
    32,
  );
  const nseg = Math.max(24, Math.round(64 * S.lod));
  const hw = (span / 2) * rr - 0.06,
    hh = belt - 0.06;
  const limit = (th) =>
    Math.min(hw / Math.max(1e-4, Math.abs(Math.cos(th))), hh / Math.max(1e-4, Math.abs(Math.sin(th))));
  for (let i = 0; i < panels; i++) {
    const ac = i * span,
      main = i % 3 === 0;
    const Q = (rho, th, o = 0) => P(ac + (rho * Math.cos(th)) / rr, rho * Math.sin(th), o);
    const rings = 12,
      r0 = main ? 0.5 : 0.4,
      pitch = 0.17;
    hot(1);
    grid(
      g,
      nseg,
      4,
      (a, b) => {
        const th = (a / nseg) * TAU,
          rho = Math.max(0.002, (r0 * b) / 4);
        return [...Q(rho, th, 0.16 * (1 - (b / 4) ** 2) + 0.02), rho * Math.cos(th), rho * Math.sin(th)];
      },
      { flip: true },
    );
    for (let k = 0; k < rings; k++) {
      const ra = r0 + k * pitch,
        rb = ra + pitch;
      const band = (u0, o0, u1, o1) =>
        grid(
          g,
          nseg,
          1,
          (a, b) => {
            const th = (a / nseg) * TAU,
              rho = Math.min(mix(ra, rb, b ? u1 : u0), limit(th));
            return [...Q(rho, th, b ? o1 : o0), th * rho, rho];
          },
          { flip: true, skip: (a) => ra >= limit(((a + 0.5) / nseg) * TAU) },
        );
      const gap = 0.28;
      dark();
      band(0, 0.0, 0.02, 0.12);
      band(0.02, 0.12, gap, 0.12);
      const bright = main ? k % 3 !== 2 : k === 0 || k === 3 || k === 6;
      bright ? hot(1 - k * 0.05) : dim(1.1 - k * 0.04);
      band(gap, 0.12, 1, 0.0);
    }
    brass();
    sweep(
      g,
      Array.from({ length: 41 }, (_, a) => Q(r0, (a / 40) * TAU, 0.12)),
      0.035,
      { up: el(ac, 0), seg: 6 },
    );
    const tiers = (y0, y1, n, up) => {
      for (let k = 0; k < n; k++) {
        const lo = Math.min(mix(y0, y1, k / n), mix(y0, y1, (k + 1) / n)),
          d = Math.abs(y1 - y0) / n,
          m = Math.max(6, Math.round(14 * S.lod));
        const strip = (u0, o0, u1, o1) =>
          grid(
            g,
            m,
            1,
            (s, t) => [
              ...P(ac - span / 2 + 0.02 + ((span - 0.04) * s) / m, lo + d * (t ? u1 : u0), t ? o1 : o0),
              s * 0.2,
              lo,
            ],
            { flip: true },
          );
        dark();
        strip(0, -0.02, 0.35, 0.1);
        (main && k % 2 === 0) || (!main && up && k === 1) ? hot(0.9 - k * 0.06) : dim(1 - k * 0.06);
        strip(0.35, 0.1, 1, 0.0);
      }
    };
    tiers(belt, top, 7, true);
    tiers(-belt, bot, 5, false);
    brass();
    const ab = ac + span / 2;
    sweep(
      g,
      Array.from({ length: 21 }, (_, k) => P(ab, mix(bot, top, k / 20), 0.1)),
      rectSec(0.08, 0.2),
      { up: el(ab, 0), caps: true },
    );
    if (!main)
      sweep(
        g,
        Array.from({ length: 9 }, (_, k) =>
          P(mix(ac - span / 2, ac + span / 2, k / 8), mix(belt, top - 0.1, k / 8), 0.14),
        ),
        0.025,
        { seg: 5, caps: true },
      );
  }
  brass();
  for (const y of [belt, -belt, top, bot]) hoop(g, 0, y, 0, E(y) + 0.1, 0.06, 72, 6);
  g.set(MAT.PAINTED, { tint: [1.3, 1.3, 1.2] });
  lathe(
    g,
    [
      [0, top],
      [E(top), top],
      [E(top) * 0.6, top + 0.15],
      [0.3, top + 0.3],
      [0.01, top + 0.35],
    ],
    32,
  );
  g.set(MAT.IRON, { wear: 0.5 });
  lathe(
    g,
    [
      [0, bot - 0.1],
      [E(bot) + 0.15, bot - 0.1],
      [E(bot) + 0.15, bot],
      [0, bot],
    ],
    48,
  );
  g.pop();
  B.W.addInstanced(g, [{ m: IDENT, spin: 1 }], { name: 'tw-lens', noHeight: true });
}
