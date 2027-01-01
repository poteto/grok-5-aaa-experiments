//
import * as B from './bodies-kit.js';
import * as X from './bodies-props.js';
const {
  S,
  K,
  MOVE,
  moving,
  iron,
  bx,
  wbox,
  rod,
  lerp,
  shade,
  mixc,
  rng,
  PI,
  TAU,
  xfT,
  xfRX,
  xfRY,
  xfRZ,
  xfMul,
  xfS,
  wpanel,
  trim,
  wdecal,
  qh,
  polyW,
  sstep,
  fbm,
  vn,
  hash,
  setc,
  keep,
  norm,
} = B;

const RED = [0.52, 0.18, 0.135],
  CREAM = [0.62, 0.58, 0.49],
  ROOFC = [0.3, 0.28, 0.27],
  WARM = [1.0, 0.58, 0.22],
  DARK = [0.2, 0.13, 0.1],
  FADE = [0.57, 0.32, 0.25],
  BROWN = [0.36, 0.2, 0.15];
//
const pick = (u, c, wr, Q) => {
  const z = sstep(0.35, 0.7, fbm(u * 0.45, 3.3, 27)),
    r = Q(),
    m = Q();
  if (r < 0.12 + z * 0.45)
    return [mixc(c, mixc(FADE, [0.55, 0.35, 0.25], m * 0.6), 0.3 + m * 0.45), Math.min(1, wr + 0.2)];
  if (r > 0.88) return [mixc(c, BROWN, 0.5 + m * 0.3), wr];
  return [c, wr];
};
const fy = 1.27,
  eave = 3.36,
  hw = 1.4,
  plat = 1.05;

function glassPane(g, u0, v0, u1, v1, w, lit, lx = 0.5, seed = 0) {
  S(g, K.GLASS, WARM, 0.3);
  const n = g.lod === 0 ? 4 : g.lod === 1 ? 2 : 1,
    base = g.nv,
    W = u1 - u0,
    H = v1 - v0;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const s = i / n,
        t = j / n,
        r = Math.hypot((s - lx) * 1.1, t - 0.6);
      const k = n === 1 ? 0.85 : (0.3 + 1.0 * Math.exp(-r * r * 3.5)) * (0.55 + 0.45 * sstep(0, 0.4, t));
      setc(g, shade(WARM, k * lit));
      g.v([u0 + s * W, v0 + t * H, w], [0, 0, 1], s * W + seed, t * H);
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = base + j * (n + 1) + i;
      g.quad(k, k + 1, k + n + 2, k + n + 1);
    }
}
/*                                                                                           */
function room(g, lod, u0, v0, u1, v1, w0, depth, lit, Q, seed) {
  const W = u1 - u0,
    H = v1 - v0,
    e = 0.25,
    wb = w0 - depth,
    a = u0 - e,
    b = u1 + e,
    c = v0 - 0.15,
    d = v1 + e;
  glassPane(g, a, c, b, d, wb, lit * 1.3, 0.3 + Q() * 0.4, seed);
  S(g, K.GLASS, shade(WARM, 0.55 * lit), 0.3);
  B.reveal(g, a, c, b, d, w0, wb);
  //
  const dark = [0.16, 0.09, 0.05];
  S(g, K.WOOD, [0.3, 0.2, 0.12], 0.5, 0.6);
  const t = seed % 4,
    m = u0 + W * (0.3 + Q() * 0.4);
  //
  const sv = v0 + H * (0.45 + Q() * 0.2);
  bx(g, a, sv, wb, b, sv + 0.03, wb + 0.14, 0, { skip: '-z-x+x' });
  for (let i = 0; i < 5; i++) {
    const u = lerp(u0 - 0.1, u1 + 0.1, Q()),
      hh = 0.08 + Q() * 0.12;
    S(g, K.GLASS, i % 2 ? dark : [0.5, 0.25, 0.1]);
    if (lod) wpanel(g, u - 0.045, sv + 0.03, u + 0.045, sv + 0.03 + hh, wb + 0.08);
    else bx(g, u - 0.04, sv + 0.03, wb + 0.02, u + 0.04, sv + 0.03 + hh, wb + 0.1, 0, { skip: '-z-y' });
  }
  //
  S(g, K.GLASS, dark);
  bx(g, a, c, wb, b, v0 + H * 0.12, wb + 0.2, 0, { skip: '-z-x+x-y' });
  if (t === 1) {
    S(g, K.GLOW, [1, 0.7, 0.35]);
    B.latheAt(
      g,
      [m, v1 - 0.25, wb + 0.2],
      [
        [0, 0],
        [0.05, 0.03],
        [0.06, 0.1],
        [0.03, 0.16],
        [0, 0.17],
      ],
      8,
    );
  }
  if (t === 2) {
    S(g, K.GLOW, [1, 0.66, 0.3]);
    B.latheAt(
      g,
      [m, v0 + 0.3, wb + 0.15],
      [
        [0, 0],
        [0.05, 0.04],
        [0.055, 0.1],
        [0.025, 0.18],
        [0, 0.2],
      ],
      8,
    );
    S(g, K.GLASS, dark);
    bx(g, m - 0.2, v0 + 0.26, wb, m + 0.2, v0 + 0.3, wb + 0.25, 0, { skip: '-z' });
  }
  //
  const sw = w0 - 0.1;
  S(g, K.WOOD, [0.4, 0.28, 0.18], 0.5);
  bx(g, a, v0 - 0.04, sw - 0.12, b, v0 + 0.02, w0, 0, { skip: '-z-x+x-y+z' });
  const p = [m, v0 + 0.02, sw];
  if (t === 0 || t === 3) {
    S(g, K.GLOSS, [0.2, 0.3, 0.45], 0.3);
    B.latheAt(
      g,
      p,
      [
        [0, 0],
        [0.08, 0, 1],
        [0.07, 0.12],
        [0.04, 0.17],
        [0.045, 0.19, 1],
        [0, 0.22],
      ],
      10,
    );
    rod(g, [m + 0.06, p[1] + 0.06, sw], [m + 0.14, p[1] + 0.17, sw], 0.015, 5);
  } else {
    S(g, K.GLOSS, [0.15, 0.25, 0.12], 0.2);
    B.latheAt(
      g,
      p,
      [
        [0, 0],
        [0.04, 0, 1],
        [0.04, 0.16],
        [0.015, 0.2],
        [0.015, 0.27, 1],
        [0, 0.27],
      ],
      8,
    );
    S(g, K.GLOSS, [0.75, 0.72, 0.65], 0.3);
    B.cylY(g, p[1], p[1] + 0.09, m + 0.14, sw, 0.04, 8);
  }
}
function win(g, lod, u0, v0, u1, v1, seed, o = {}) {
  const Q = rng(seed),
    d = o.d ?? 0.14,
    lit = o.lit ?? 0.8 + Q() * 0.3,
    cw = o.cw ?? 0.075;
  const W = u1 - u0,
    H = v1 - v0,
    lx = 0.3 + Q() * 0.4,
    blind = o.blind ?? Q() * 0.35,
    cur = o.cur ?? Q() < 0.6,
    open = o.open || 0;
  if (lod === 2) {
    glassPane(g, u0, v0, u1, v1, 0.004, lit);
    S(g, K.PWOOD, CREAM, 0.5);
    const e = 0.08;
    wpanel(g, u0 - e, v0 - e, u1 + e, v0, 0.006);
    wpanel(g, u0 - e, v1, u1 + e, v1 + e, 0.006);
    wpanel(g, u0 - e, v0, u0, v1, 0.006);
    wpanel(g, u1, v0, u1 + e, v1, 0.006);
    return;
  }
  const mv = v0 + H * 0.52,
    s = 0.045;
  //
  S(g, K.PWOOD, shade(CREAM, 0.7), 0.5, 0.75);
  B.reveal(g, u0, v0, u1, v1, 0.03, -d - 0.05);
  if (open) {
    room(g, lod, u0, v0, u1, v1, -d - 0.05, 0.55, lit, Q, seed);
    //
    if (o.blow) {
      S(g, K.CLOTH, [0.78, 0.7, 0.55], 0.4);
      const aft = o.aft || -1,
        cu = aft > 0 ? u0 + 0.05 : u1 - 0.05,
        P0 = X.carP(g, [cu, mv, -d]);
      moving(
        g,
        MOVE.FLAG,
        (q) => Math.min(1, (P0[0] - q[0]) / 0.7) * 0.6,
        () => {
          S(g, K.CLOTH, [0.7, 0.66, 0.56], 0.4);
          B.sheet(
            g,
            lod ? 4 : 8,
            lod ? 2 : 4,
            (u, v) => [
              cu + aft * u * 0.7,
              mv - 0.08 - v * (H * 0.36) * (1 - 0.3 * u) - u * 0.08,
              lerp(-d - 0.03, 0.07, sstep(0.1, 0.6, u)) + 0.02 * Math.sin(v * 12 + u * 4),
            ],
            [0, 0, 1],
            { su: 0.7, sv: 0.26 },
          );
        },
        0.35,
      );
    }
  } else {
    const iw = -d - 0.05;
    //
    const back = iw - (o.box ?? 0.12);
    S(g, K.GLASS, shade(WARM, 0.45 * lit), 0.3);
    B.reveal(g, u0, v0, u1, v1, iw, back);
    glassPane(g, u0, v0, u1, v1, back, lit, lx, seed);
    if (blind > 0.08) {
      S(g, K.GLASS, [0.62 * lit, 0.5 * lit, 0.28 * lit]);
      wpanel(g, u0, v1 - blind * H, u1, v1, iw - 0.01);
      S(g, K.WOOD, B.OLDWOOD);
      if (lod) wpanel(g, u0, v1 - blind * H - 0.02, u1, v1 - blind * H + 0.005, iw, { dir: 'h' });
      else bx(g, u0, v1 - blind * H - 0.02, iw - 0.02, u1, v1 - blind * H + 0.005, iw, 0, { skip: '-z-x+x' });
    }
    if (cur) {
      S(g, K.GLASS, [0.85, 0.5, 0.32]);
      for (const k of [0, 1]) {
        const e = k ? u1 : u0,
          sg = k ? -1 : 1,
          cwid = W * 0.26;
        g.grid(
          lod ? 2 : 3,
          4,
          (p, q) => {
            const wd = cwid * (q < 0.4 ? lerp(0.8, 0.45, q / 0.4) : lerp(0.45, 1, (q - 0.4) / 0.6));
            return [e + sg * wd * p, v0 + q * H, iw - 0.04 - 0.015 * Math.sin(p * 12)];
          },
          { flip: sg < 0 },
        );
      }
    }
    S(g, K.GLASS, [0.14, 0.08, 0.04]);
    const t = seed % 3,
      m = u0 + W * (0.3 + Q() * 0.4),
      zw = iw - 0.07;
    if (lod && t === 0)
      B.card(g, m, v0, zw + 0.03, [
        [0.08, 0],
        [0.07, 0.12],
        [0.025, 0.19],
      ]);
    else if (lod && t === 1) {
      B.card(g, m, v0, zw + 0.02, [
        [0.035, 0],
        [0.035, 0.15],
        [0.013, 0.19],
        [0.013, 0.25],
      ]);
      wpanel(g, m + 0.06, v0, m + 0.14, v0 + 0.09, zw + 0.02);
    } else if (t === 0)
      B.latheAt(
        g,
        [m, v0, zw],
        [
          [0.08, 0],
          [0.07, 0.12],
          [0.03, 0.17],
          [0, 0.2],
        ],
        8,
      );
    else if (t === 1) {
      B.latheAt(
        g,
        [m, v0, zw],
        [
          [0.035, 0],
          [0.035, 0.15],
          [0.013, 0.19],
          [0.013, 0.25],
          [0, 0.25],
        ],
        8,
      );
      B.cylY(g, v0, v0 + 0.09, m + 0.1, zw, 0.04, 8);
    } else bx(g, u0, v0, back, u1, v0 + H * 0.18, zw, 0, { skip: '-z-x+x-y' });
  }
  //
  S(g, K.PWOOD, o.sash || [0.7, 0.62, 0.46], 0.45);
  const sash = (va, vb, w) => {
    //
    const sb = (p, q, r, t, w0, w1, bv, skip) => bx(g, p, q, w0, r, t, w1, bv, { skip });
    const low = open && w === -d ? '' : '-y';
    sb(u0, va, u0 + s, vb, w - 0.035, w, 0.005, '-z-x+y' + low);
    sb(u1 - s, va, u1, vb, w - 0.035, w, 0.005, '-z+x+y' + low);
    sb(u0 + s, vb - s, u1 - s, vb, w - 0.035, w, 0.005, '-z-x+x+y');
    sb(u0 + s, va, u1 - s, va + s * 1.2, w - 0.035, w, 0.005, '-z-x+x' + low);
    const n = o.mull ?? (W > 0.5 ? 1 : 0);
    for (let i = 1; i <= n; i++) {
      const mu = lerp(u0, u1, i / (n + 1));
      sb(mu - 0.014, va + s, mu + 0.014, vb - s, w - 0.03, w - 0.008, 0, lod ? '-z-y+y-x+x' : '-z-y+y');
    }
  };
  sash(mv - 0.02, v1, -d + 0.04);
  sash(lerp(v0, mv - 0.04, open), lerp(mv + 0.02, v1 - 0.04, open), -d);
  if (lod === 0 && !open) {
    S(g, K.METAL, B.BRASS, 0.4);
    for (const k of [0.25, 0.75])
      bx(g, u0 + W * k - 0.03, v0 + 0.015, -d, u0 + W * k + 0.03, v0 + 0.035, -d + 0.015, 0);
  }
  //
  S(g, K.PWOOD, CREAM, 0.5);
  trim(g, u0 - cw, v0, u0, v1 + cw, 0, 0.03);
  trim(g, u1, v0, u1 + cw, v1 + cw, 0, 0.03);
  trim(g, u0, v1, u1, v1 + cw, 0, 0.03);
  if (lod === 0) {
    S(g, K.PWOOD, shade(CREAM, 0.9), 0.5);
    trim(g, u0 - cw, v0, u0 - cw + 0.02, v1 + cw, 0.03, 0.042);
    trim(g, u1 + cw - 0.02, v0, u1 + cw, v1 + cw, 0.03, 0.042);
    trim(g, u0 - cw, v1 + cw - 0.02, u1 + cw, v1 + cw, 0.03, 0.042);
  }
  S(g, K.PWOOD, CREAM, 0.6);
  B.extrudeX(
    g,
    [
      [0, v0 - 0.06],
      [0.08, v0 - 0.06],
      [0.09, v0 - 0.02],
      [0, v0 + 0.005],
    ],
    u0 - cw - 0.04,
    u1 + cw + 0.04,
    0.005,
  );
  if (o.cap !== false) {
    for (const u of [u0 - cw + 0.04, u1 + cw - 0.04])
      B.extrudeX(
        g,
        lod
          ? [
              [0, v0 - 0.11],
              [0.07, v0 - 0.08],
              [0.07, v0 - 0.06],
              [0, v0 - 0.06],
            ]
          : [
              [0, v0 - 0.11],
              [0.03, v0 - 0.11],
              [0.07, v0 - 0.08],
              [0.07, v0 - 0.06],
              [0, v0 - 0.06],
            ],
        u - 0.03,
        u + 0.03,
        0,
      );
    trim(g, u0 - cw, v1 + cw, u1 + cw, v1 + cw + 0.05, 0, 0.035);
    B.extrudeX(
      g,
      [
        [0, v1 + cw + 0.05],
        [0.06, v1 + cw + 0.06],
        [0.075, v1 + cw + 0.09],
        [0, v1 + cw + 0.1],
      ],
      u0 - cw - 0.05,
      u1 + cw + 0.05,
      0.004,
    );
    if (lod === 0) {
      S(g, K.PWOOD, RED, 0.5);
      for (const u of [u0 - cw / 2, u1 + cw / 2]) B.disc(g, u, v1 + cw / 2, 0.022, 0.033, 8);
    }
  }
  //
  if (o.wing) {
    const u = o.wing > 0 ? u1 + cw : u0 - cw;
    S(g, K.PAINT, shade(RED, 0.8), 0.7);
    bx(g, u - 0.012, v0, 0.02, u + 0.012, v1, 0.15, 0.004);
    iron(g);
    for (const v of [v0 + 0.1, v1 - 0.1]) bx(g, u - 0.02, v - 0.02, 0, u + 0.02, v + 0.02, 0.08, 0);
  }
}

function build(g, lod, dc, sp) {
  B.resetSeed(81);
  const L = sp.length,
    e0 = -0.34,
    e1 = -(L - 0.34),
    x0 = e0 - plat,
    x1 = e1 + plat,
    cx = (x0 + x1) / 2,
    half = (x0 - x1) / 2;
  B.chassis(g, sp, x0, x1, {
    fy,
    hw,
    depth: 0.25,
    frame: [0.22, 0.14, 0.11],
    seed: 44,
    needles: [cx + 1.1, cx - 1.1],
    queen: 0.24,
    truss: [0.55],
    brakeX: cx - 0.2,
    brakeZ: 0.0,
    span: 1.8,
    ex0: e0,
    ex1: e1,
  });
  const R = B.roofShape(hw, eave, 0.26, 0.1, 0.6, lod === 2 ? 3 : 8);
  const off = [0.006, 0.01, 0.02][lod];
  const tint = (u, v, c) => {
    const n = fbm(u * 0.8, v * 0.6, 21),
      st = vn(u * 6, 0.5, 22);
    let k = mixc(c, [0.29, 0.19, 0.15], sstep(fy + 0.7, fy, v + (n - 0.5) * 0.5 + (st - 0.5) * 0.3) * 0.65);
    k = shade(k, 0.9 + 0.2 * n - 0.22 * sstep(eave - 0.5, eave, v));
    return [...k, 1 - 0.4 * sstep(eave - 0.35, eave, v)];
  };
  const sill = fy + 0.95,
    wh = 0.72;
  B.bothSides(g, cx, hw, (side) => {
    //
    const wins = [
      [2.55, 0.66],
      [-2.75, 0.66],
      [-1.75, 0.66],
    ].map(([x, w]) => [x * side, w]);
    const holes = wins.map(([u, w]) => [u - w / 2, sill, u + w / 2, sill + wh]);
    const drip = X.bleed([...wins.map(([u, w]) => [u, w / 2 + 0.05, 0.9, 1])], sill - 0.05, 5 + side);
    const soot = X.bleed(
      [
        [-2.2 * side, 1.2, 0.7, 0.8],
        [3.9 * side, 0.5, 1.2, 0.7],
      ],
      eave - 0.12,
      9,
    );
    const under = (u, v, c) => {
      const k = tint(u, v, c),
        m = Math.max(v < sill ? drip(u, v) : 0, soot(u, v));
      return [...mixc(k, [0.23, 0.14, 0.11], m * 0.6), k[3]];
    };
    B.boards(g, -half, fy - 0.06, half, eave, holes, {
      bw: 0.085,
      col: RED,
      wear: 0.55,
      vary: 0.12,
      seed: side + 61,
      tint: under,
      pick,
      fine: true,
      far: 0.8,
      patch: 0.03,
      patchCol: [0.5, 0.17, 0.12],
      segs: [9, 6, 1][lod],
      tol: lod ? 0.03 : 0.02,
      gap: 3,
    });
    holes.forEach((h, i) =>
      win(
        g,
        lod,
        ...h,
        10 + i * 3 + side,
        i === 1 ? { open: 0.7, aft: -side } : i === 0 ? { wing: side, cur: true } : { blind: 0.3 },
      ),
    );
    //
    S(g, K.PWOOD, CREAM, 0.5);
    for (const s of [-1, 1]) {
      const a = s > 0 ? half - 0.15 : -half,
        b = a + 0.15;
      trim(g, a, fy - 0.06, b, eave, 0, 0.03);
      if (lod < 2) {
        trim(g, a - (s > 0 ? 0.02 : 0), fy - 0.08, b + (s < 0 ? 0.02 : 0), fy + 0.2, 0, 0.045);
        trim(g, a - (s > 0 ? 0.03 : 0), eave - 0.24, b + (s < 0 ? 0.03 : 0), eave - 0.14, 0, 0.05);
        S(g, K.PWOOD, shade(RED, 0.8), 0.5);
        wpanel(g, a + 0.05, fy + 0.3, b - 0.05, eave - 0.32, 0.033);
        S(g, K.PWOOD, CREAM, 0.5);
      }
    }
    //
    trim(g, -half, eave - 0.12, half, eave, 0, 0.035);
    if (lod < 2) {
      trim(g, -half, eave - 0.15, half, eave - 0.12, 0, 0.022);
      S(g, K.PWOOD, shade(CREAM, 0.9), 0.5);
      trim(g, -half, eave - 0.07, half, eave - 0.03, 0.035, 0.06);
    }
    S(g, K.PWOOD, shade(RED, 0.6), 0.7);
    trim(g, -half, fy - 0.1, half, fy + 0.1, 0, 0.03);
    if (lod < 2) {
      B.extrudeX(
        g,
        [
          [0, fy + 0.1],
          [0.05, fy + 0.1],
          [0.05, fy + 0.12],
          [0, fy + 0.16],
        ],
        -half + 0.15,
        half - 0.15,
        0,
      );
      iron(g, B.RUSTY);
      for (let u = -half + 0.4; u < half; u += 0.55) B.nut(g, [u, fy, 0.03], [0, 0, 1], 0.018);
    }
    //
    const mu = 0.4 * side;
    wdecal(g, dc, mu, fy + 1.45, 1.15, 0.32, 'hbCabRoad', [0.74, 0.71, 0.64], off);
    wdecal(g, dc, mu, fy + 1.08, 0.95, 0.34, 'hbCabNum', [0.74, 0.71, 0.64], off);
    //
    S(g, K.PAINT, [0.5, 0.46, 0.4], 0.7);
    keep(g, () => {
      if (lod === 2) rod(g, [-half + 0.2, fy + 0.55, 0.08], [half - 0.2, fy + 0.55, 0.08], 0.025, 3);
      else
        g.pipe(
          [
            [-half + 0.2, fy + 0.55, 0],
            [-half + 0.2, fy + 0.55, 0.08],
            [half - 0.2, fy + 0.55, 0.08],
            [half - 0.2, fy + 0.55, 0],
          ],
          0.018,
          0.04,
          6,
        );
    });
    if (lod < 2)
      for (let u = -half + 1.5; u < half - 1; u += 1.6) rod(g, [u, fy + 0.55, 0], [u, fy + 0.55, 0.08], 0.014, 5);
    //
    iron(g);
    const lu = (half - 0.55) * side;
    B.ladder(g, lu, fy + 0.1, eave + 0.02, 0.44, 0.38, 0.1);
    if (lod < 2)
      for (const s of [-1, 1]) {
        const u = lu + s * 0.22;
        keep(g, () =>
          g.pipe(
            [
              [u, eave - 0.05, 0.1],
              [u, eave + 0.25, 0.15],
              [u, eave + 0.35, 0.0],
              [u, R.y(hw - 0.3) + 0.1, -0.3],
              [u, R.y(hw - 0.35) - 0.01, -0.35],
            ],
            0.017,
            0.08,
            5,
          ),
        );
      }
    //
    if (lod < 2) {
      const a = -1.6 * side,
        b = 1.8 * side,
        lo = Math.min(a, b),
        hi = Math.max(a, b);
      S(g, K.WOOD, [0.55, 0.42, 0.28], 0.5);
      keep(g, () => rod(g, [lo, fy + 0.26, 0.06], [hi, fy + 0.26, 0.06], 0.035, 8, !lod));
      iron(g);
      for (const u of [a * 0.7, b * 0.7]) wbox(g, u - 0.03, fy + 0.2, u + 0.03, fy + 0.44, 0, 0.11, 0.004);
      B.cylX(g, hi, hi + 0.15, fy + 0.26, 0.06, 0.04, 8);
      B.cylX(g, lo - 0.1, lo, fy + 0.26, 0.06, 0.04, 8);
      keep(g, () => rod(g, [lo + 0.6, fy + 0.4, 0.06], [hi - 0.5, fy + 0.4, 0.06], 0.016, 5, !lod));
      g.beam([hi - 0.5, fy + 0.4, 0.06], [hi - 0.38, fy + 0.44, 0.06], 0.03, 0.015, 0);
      //
      const tu = -3.85 * side;
      S(g, K.PWOOD, shade(RED, 0.7), 0.7);
      for (const u of [tu - 0.25, tu + 0.05])
        wbox(g, u - 0.05, fy + 1.15, u + 0.05, fy + 1.7, 0, 0.02, 0.005, { grain: 1 });
      X.tool(g, [tu - 0.45, fy + 1.58, 0.05], [tu + 0.2, fy + 1.58, 0.05], 'shovel');
      X.tool(g, [tu + 0.4, fy + 1.25, 0.07], [tu - 0.3, fy + 1.25, 0.07], 'sledge');
      iron(g);
      for (const u of [tu - 0.25, tu + 0.05])
        for (const v of [1.25, 1.58]) wbox(g, u - 0.015, fy + v - 0.04, u + 0.015, fy + v + 0.03, 0.02, 0.1, 0);
      //
      X.hangCoil(g, [3.45 * side, fy + 1.75, 0.0], [0, 0, 1], 0.22, [0.16, 0.15, 0.14], K.RUBBER, 0.022, 2, 0.45);
      iron(g);
      wbox(g, 3.45 * side - 0.02, fy + 1.73, 3.45 * side + 0.02, fy + 1.77, 0, 0.12, 0);
    }
  });
  //
  B.bothEnds(g, x0, x1, (dir) => {
    const holes = [
      [-0.38, fy, 0.38, fy + 1.92],
      [-1.12, sill, -0.66, sill + wh],
      [0.66, sill, 1.12, sill + wh],
    ];
    B.boards(g, -hw, fy - 0.06, hw, eave, holes, {
      bw: 0.085,
      col: RED,
      wear: 0.55,
      vary: 0.12,
      seed: dir + 71,
      tint,
      pick,
    });
    B.gableFill(g, hw, R, RED);
    win(g, lod, ...holes[1], 30 + dir, { cw: 0.055, cap: false });
    win(g, lod, ...holes[2], 34 + dir, { cw: 0.055, cap: false, open: dir < 0 ? 0.6 : 0 });
    //
    S(g, K.PWOOD, shade(RED, 0.6), 0.5, 0.6);
    B.reveal(g, -0.38, fy, 0.38, fy + 1.92, 0.02, -0.12);
    S(g, K.PWOOD, [0.32, 0.2, 0.12], 0.55);
    wbox(g, -0.38, fy, 0.38, fy + 1.92, -0.16, -0.14, 0, { grain: 1 });
    if (lod < 2) {
      for (const u of [-0.38, 0.27])
        wbox(g, u, fy, u + 0.11, fy + 1.92, -0.14, -0.1, 0.006, { grain: 1, skip: u < 0 ? '-z-x-y+y' : '-z+x-y+y' });
      for (const [a, b] of [
        [0, 0.25],
        [0.85, 1.0],
        [1.8, 1.92],
      ])
        wbox(g, -0.27, fy + a, 0.27, fy + b, -0.14, -0.1, 0.006, { skip: '-z-x+x' });
      for (const u of [-0.22, 0.03]) wbox(g, u, fy + 0.31, u + 0.19, fy + 0.79, -0.14, -0.115, 0.014, { grain: 1 });
      S(g, K.METAL, B.BRASS, 0.5);
      wbox(g, -0.36, fy + 0.02, 0.36, fy + 0.2, -0.1, -0.092, 0);
      wbox(g, 0.29, fy + 0.85, 0.35, fy + 1.05, -0.1, -0.09, 0);
      B.latheAlong(
        g,
        [0.32, fy + 0.95, -0.09],
        [0, 0, 1],
        [
          [0.012, 0],
          [0.012, 0.04],
          [0.032, 0.05],
          [0.03, 0.08],
          [0, 0.09],
        ],
        8,
      );
      iron(g);
      for (const v of [0.3, 1.6]) wbox(g, -0.39, fy + v, -0.35, fy + v + 0.12, -0.1, -0.08, 0);
    }
    glassPane(g, -0.27, fy + 1.0, 0.27, fy + 1.8, -0.135, 1.0, 0.5, 3 + dir);
    if (lod < 2) {
      S(g, K.GLASS, [0.6, 0.48, 0.28]);
      wpanel(g, -0.27, fy + 1.6, 0.27, fy + 1.8, -0.13);
      S(g, K.PWOOD, CREAM, 0.4);
      wbox(g, -0.015, fy + 1.0, 0.015, fy + 1.8, -0.14, -0.11, 0, lod ? { skip: '-z-x+x-y+y' } : undefined);
      for (const v of [1.26, 1.53])
        wbox(g, -0.27, fy + v, 0.27, fy + v + 0.03, -0.14, -0.11, 0, lod ? { skip: '-z-x+x-y+y' } : undefined);
    }
    S(g, K.PWOOD, CREAM, 0.5);
    trim(g, -0.47, fy, -0.38, fy + 2.0, 0, 0.03);
    trim(g, 0.38, fy, 0.47, fy + 2.0, 0, 0.03);
    trim(g, -0.38, fy + 1.92, 0.38, fy + 2.0, 0, 0.03);
    if (lod < 2) trim(g, -0.52, fy + 2.0, 0.52, fy + 2.05, 0, 0.06);
    for (const s of [-1, 1]) trim(g, s > 0 ? hw - 0.13 : -hw, fy, s > 0 ? hw : -hw + 0.13, eave, 0, 0.03);
    //
    S(g, K.PWOOD, DARK, 0.5);
    trim(g, -0.34, eave - 0.02, 0.34, eave + 0.17, 0, 0.04);
    wdecal(g, dc, 0, eave + 0.075, 0.52, 0.18, 'hbCabNum', [0.88, 0.84, 0.74], off + 0.04);
    if (lod < 2) {
      iron(g);
      wbox(g, -0.4, fy - 0.02, 0.4, fy + 0.02, -0.1, 0.08, 0.004);
    }
  });
  //
  const stack = [-7.65, 4.5, 0.6];
  const ccx = -5.55,
    cl = 1.2,
    cw = 1.08,
    c0 = eave + 0.05,
    c1 = 4.3;
  const roofT = (x, z, c) => {
    const soot = sstep(2.6, 0.2, Math.hypot((x - stack[0] + 0.9) * 0.45, (z - stack[2]) * 1.1));
    let k = mixc(c, [0.5, 0.48, 0.45], 0.7 * sstep(0.42, 0.65, fbm(x * 0.7, z * 1.8, 31)));
    k = mixc(k, [0.42, 0.24, 0.14], 0.8 * sstep(0.5, 0.68, fbm(x * 1.6, z * 0.7, 33)) * sstep(0.2, 1.3, Math.abs(z)));
    k = mixc(k, [0.3, 0.2, 0.14], 0.6 * sstep(0.5, 0.1, Math.abs(x - stack[0])) * (z > stack[2] ? 1 : 0));
    return shade(k, (1 - 0.7 * soot) * (1 - 0.2 * sstep(0.8, 0.3, Math.abs(z))));
  };
  X.sheetRoof(g, e0 + 0.1, e1 - 0.1, R, {
    col: ROOFC,
    capCol: [0.4, 0.38, 0.36],
    fascia: CREAM,
    pitch: 0.7,
    cap: 0.045,
    capW: 0.035,
    seed: 21,
    nz: [8, 5],
    patch: 0.18,
    rust: 0.16,
    repairs: 12,
    vary: 0.35,
    patchCol: [0.55, 0.54, 0.52],
    tint: roofT,
    cleats: false,
  });
  //
  if (lod < 2)
    for (const [x, d] of [
      [e0 + 0.1, 1],
      [e1 - 0.1, -1],
    ]) {
      S(g, K.PWOOD, CREAM, 0.55);
      const n = lod ? 6 : 10;
      arch(g, R, x, R.W, n, -0.07, 0.035, 0.14, true);
      S(g, K.PWOOD, shade(RED, 0.8), 0.5);
      arch(g, R, x + d * 0.025, R.W, n, -0.1, 0, 0.03, false, d);
      //
      S(g, K.PWOOD, shade(CREAM, 0.7), 0.5, 0.7);
      for (const o of [0.4, 0.8]) arch(g, R, x - d * o, hw, lod ? 4 : 6, -0.1, 0.06, 0.08, false);
      S(g, K.PWOOD, CREAM, 0.5);
      for (const s of [1, -1]) {
        const wx = d > 0 ? x0 : x1,
          z = s * (hw - 0.06);
        g.extrude(
          [
            [wx, eave - 0.45],
            [wx, eave - 0.02],
            [wx + d * 0.4, eave - 0.02],
            [wx + d * 0.4, eave - 0.08],
            [wx + d * 0.2, eave - 0.14],
            [wx + d * 0.1, eave - 0.26],
            [wx + d * 0.06, eave - 0.45],
          ],
          z - 0.025,
          z + 0.025,
          0.005,
        );
      }
    }
  //
  const CR = B.roofShape(cw, c1, 0.16, 0.12, 0.7, lod === 2 ? 2 : 6);
  const ctint = (u, v, c) => shade(c, 0.85 + 0.25 * fbm(u * 2, v, 4) - 0.2 * sstep(3.75, 3.5, v));
  B.bothSides(g, ccx, cw, (s) => {
    const hs = [
      [-1.0, 3.74, -0.38, 4.18],
      [-0.3, 3.74, 0.3, 4.18],
      [0.38, 3.74, 1.0, 4.18],
    ];
    B.boards(g, -cl, c0 - 0.1, cl, c1, hs, {
      bw: 0.085,
      col: RED,
      wear: 0.55,
      vary: 0.12,
      seed: s + 81,
      segs: 3,
      tint: ctint,
      pick,
    });
    hs.forEach((h, i) =>
      win(g, lod, ...h, 50 + i + s * 5, {
        cw: 0.04,
        cap: false,
        cur: false,
        blind: 0.1 + 0.15 * i,
        d: 0.1,
        box: 0.2,
        open: i === 1 && s > 0 ? 0.7 : 0,
      }),
    );
    S(g, K.PWOOD, CREAM, 0.5);
    for (const e of [-1, 1]) trim(g, e > 0 ? cl - 0.11 : -cl, c0 - 0.1, e > 0 ? cl : -cl + 0.11, c1, 0, 0.025);
    trim(g, -cl, c1 - 0.07, cl, c1, 0, 0.03);
  });
  B.bothEnds(g, ccx + cl, ccx - cl, (d) => {
    const hs = [
      [-0.92, 3.76, -0.08, 4.18],
      [0.08, 3.76, 0.92, 4.18],
    ];
    B.boards(g, -cw, c0 - 0.1, cw, c1, hs, {
      bw: 0.085,
      col: RED,
      wear: 0.55,
      vary: 0.12,
      seed: d + 91,
      segs: 3,
      tint: ctint,
      pick,
    });
    B.gableFill(g, cw, CR, RED);
    hs.forEach((h, i) =>
      win(g, lod, ...h, 60 + i + d * 5, { cw: 0.04, cap: false, cur: false, blind: 0.2, d: 0.1, box: 0.2, mull: 2 }),
    );
    S(g, K.PWOOD, CREAM, 0.5);
    for (const e of [-1, 1]) trim(g, e > 0 ? cw - 0.1 : -cw, c0 - 0.1, e > 0 ? cw : -cw + 0.1, c1, 0, 0.025);
    //
    if (lod < 2) {
      S(g, K.PAINT, [0.3, 0.28, 0.27], 0.7);
      B.extrudeX(
        g,
        [
          [0, 4.27],
          [0.24, 4.2],
          [0.24, 4.18],
          [0, 4.24],
        ],
        -1.0,
        1.0,
        0,
      );
    }
  });
  //
  if (lod < 2) {
    S(g, K.PAINT, [0.32, 0.3, 0.29], 0.8);
    for (const s of [1, -1])
      X.roofPatch(g, R, ccx - cl - 0.12, ccx + cl + 0.12, s * cw, s * (cw + 0.14), 0.045, { nz: 1 });
    for (const e of [1, -1])
      X.roofPatch(g, R, ccx + e * cl, ccx + e * (cl + 0.12), -cw - 0.14, cw + 0.14, 0.045, { nz: 8 });
  }
  X.sheetRoof(g, ccx + cl + 0.16, ccx - cl - 0.16, CR, {
    col: ROOFC,
    capCol: [0.4, 0.38, 0.36],
    fascia: CREAM,
    pitch: 0.55,
    cap: 0.035,
    drop: 0.02,
    seed: 5,
    repairs: 3,
    patch: 0.2,
    rust: 0.15,
    vary: 0.35,
    patchCol: [0.55, 0.54, 0.52],
    tint: roofT,
    cleats: false,
  });
  if (lod < 2) {
    iron(g);
    B.latheAt(
      g,
      [ccx, CR.ridge - 0.02, 0],
      [
        [0.12, 0],
        [0.1, 0.05],
        [0.16, 0.07],
        [0.16, 0.09, 1],
        [0, 0.13],
      ],
      12,
    );
  }
  B.walk(g, ccx + cl + 0.1, e0 - 0.1, R.ridge + 0.07, 0, 0.56, 3, { drop: 0.14, pitch: 0.9, seed: 3, fresh: 0.15 });
  B.walk(g, e1 + 0.1, ccx - cl - 0.1, R.ridge + 0.07, 0, 0.56, 3, { drop: 0.14, pitch: 0.9, seed: 4, fresh: 0.15 });
  //
  if (lod < 2) {
    for (const s of [1, -1])
      B.walk(g, ccx - cl - 0.3, ccx + cl + 0.3, R.y(1.3) + 0.06, s * 1.3, 0.26, 2, {
        drop: 0.1,
        pitch: 1,
        seed: 9 + s,
      });
    for (let i = 0; i < 2; i++) {
      const xx = x0 - 0.65 + i * 0.2;
      S(g, K.WOOD, shade(B.GREYWOOD, 0.9 + i * 0.1), 0.6);
      for (const s of [1, -1])
        g.beam([xx, R.ridge + 0.09, s * 0.28], [xx, eave + 0.12, s * (hw - 0.05)], 0.17, 0.04, 0.005);
    }
  }
  //
  if (lod < 2) {
    iron(g);
    for (const s of [1, -1])
      keep(g, () =>
        g.pipe(
          [
            [ccx - 1.0, 3.64, s * cw],
            [ccx - 1.0, 3.64, s * (cw + 0.1)],
            [ccx + 1.0, 3.64, s * (cw + 0.1)],
            [ccx + 1.0, 3.64, s * cw],
          ],
          0.018,
          0.04,
          5,
        ),
      );
  }
  //
  {
    const [sx, sy, sz] = stack,
      by = R.y(sz) - 0.08,
      h = sy - by;
    S(g, K.RUST, [0.3, 0.22, 0.18], 0.8);
    if (lod < 2) X.roofPatch(g, R, sx - 0.35, sx + 0.35, sz - 0.32, sz + 0.32, 0.045);
    iron(g, [0.16, 0.15, 0.14], 0.7);
    B.latheAt(
      g,
      [sx, by, sz],
      [
        [0.22, 0],
        [0.22, 0.16, 1],
        [0.11, 0.28],
        [0.1, 0.3],
        [0.095, h - 0.12, 1],
        [0.12, h - 0.1],
        [0.12, h - 0.06, 1],
        [0.09, h - 0.06, 1],
        [0.085, h - 0.3],
      ],
      16,
    );
    S(g, K.RUST, [0.32, 0.22, 0.17], 0.8);
    for (const y of [h - 0.5, 0.45])
      B.latheAt(
        g,
        [sx, by, sz],
        lod === 1
          ? [
              [0.118, y],
              [0.118, y + 0.07],
            ]
          : [
              [0.095, y],
              [0.118, y + 0.01],
              [0.118, y + 0.06],
              [0.095, y + 0.07],
            ],
        16,
        { keepProf: true },
      );
    iron(g, [0.14, 0.13, 0.12], 0.7);
    B.latheAt(
      g,
      [sx, by + h + 0.0, sz],
      [
        [0, 0.0],
        [0.21, -0.02, 1],
        [0.21, 0.0, 1],
        [0.05, 0.07],
        [0, 0.08],
      ],
      16,
    );
    if (lod < 2) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU;
        rod(
          g,
          [sx + Math.cos(a) * 0.11, sy - 0.1, sz + Math.sin(a) * 0.11],
          [sx + Math.cos(a) * 0.15, sy - 0.01, sz + Math.sin(a) * 0.15],
          0.012,
          4,
        );
      }
      const G = [
        [0.7, 0.55],
        [-0.65, 0.6],
        [-0.5, -0.25],
        [0.6, -0.25],
      ];
      keep(g, () => {
        for (const [dx, dz] of G) {
          const z = sz + dz,
            x = sx + dx;
          rod(g, [sx, sy - 0.46, sz], [x, R.y(z), z], lod ? 0.011 : 0.007, 3);
        }
      });
      for (const [dx, dz] of G) {
        bx(
          g,
          sx + dx - 0.04,
          R.y(sz + dz) - 0.02,
          sz + dz - 0.04,
          sx + dx + 0.04,
          R.y(sz + dz) + 0.04,
          sz + dz + 0.04,
          0,
        );
        const m = B.lerp3([sx, sy - 0.46, sz], [sx + dx, R.y(sz + dz), sz + dz], 0.8);
        rod(g, m, B.lerp3(m, [sx, sy - 0.46, sz], 0.12), 0.018, 5);
      }
      const W = rng(5);
      S(g, K.RUST, [0.3, 0.2, 0.15], 0.8);
      for (let i = 0; i < 5; i++)
        X.rrun(g, R, sx + (W() - 0.5) * 0.5, sz + 0.3, 0.6, 0.08, [0.3, 0.2, 0.15], [0.2, 0.17, 0.15], W, { h: 0.012 });
    }
    //
    for (const [x, z, k] of [
      [-3.0, -0.75, 1],
      [-10.9, -0.95, 0.8],
    ]) {
      if (lod === 2 && k < 1) continue;
      iron(g, [0.25, 0.23, 0.22], 0.7);
      g.with(xfMul(xfT(x, R.y(z) - 0.05, z), xfS(k)), () =>
        g.lathe(
          [
            [0.16, 0],
            [0.16, 0.08, 1],
            [0.09, 0.1],
            [0.09, 0.24],
            [0.17, 0.28],
            [0.18, 0.36],
            [0.11, 0.44],
            [0, 0.47],
          ],
          12,
        ),
      );
    }
  }
  roofLife(g, lod, R, ccx, cl);
  //
  g.dc = dc;
  for (const [x, d] of [
    [x0, 1],
    [x1, -1],
  ])
    platform(g, lod, x, d, R);
  g.dc = null;
  //
  for (const s of [1, -1]) {
    const bxc = cx + (s > 0 ? 0.1 : -0.1),
      y0 = 0.55,
      y1 = fy - 0.3,
      z0 = s * 0.72,
      z1 = s * 1.36,
      hl = 0.85;
    S(g, K.PWOOD, shade(RED, 0.75), 0.7);
    bx(g, bxc - hl, y0, Math.min(z0, z1), bxc + hl, y1, Math.max(z0, z1), 0.012, { grain: 0 });
    g.push(B.sideFrame(s, bxc, 1.36));
    if (lod < 2) {
      B.boards(g, -hl, y0, hl, y1, [], {
        dir: 'h',
        bw: 0.14,
        col: shade(RED, 0.75),
        wear: 0.7,
        seed: 5 + s,
        w: 0.006,
        cheap: true,
        segs: 2,
      });
      iron(g, B.RUSTY);
      for (const u of [-hl + 0.05, 0, hl - 0.05]) B.plate(g, u - 0.03, y0, u + 0.03, y1 + 0.05, 0, 0.02, 0.003);
      for (const u of [-0.42, 0.42]) {
        wbox(g, u - 0.03, y1 - 0.16, u + 0.03, y1, 0.005, 0.03, 0.003);
        S(g, K.METAL, B.BRASS, 0.5);
        wbox(g, u - 0.035, y1 - 0.22, u + 0.035, y1 - 0.15, 0.02, 0.05, 0.006);
        iron(g, B.RUSTY);
      }
      wdecal(g, dc, -0.42, y0 + 0.13, 0.5, 0.12, 'hbTools', [0.9, 0.85, 0.7], 0.016);
      wdecal(g, dc, 0.42, y0 + 0.13, 0.5, 0.12, 'hbTools', [0.9, 0.85, 0.7], 0.016);
    }
    g.pop();
    iron(g);
    for (const u of [-0.6, 0.6])
      bx(g, bxc + u - 0.03, y0 - 0.02, Math.min(z0, z1), bxc + u + 0.03, y0, Math.max(z0, z1), 0);
  }
  //
  for (const s of [1, -1]) {
    const kx = cx + 1.75 * (s > 0 ? 1 : -1),
      kz = s * 1.45;
    iron(g, B.RUSTY, 0.8);
    if (lod < 2) {
      g.with(xfMul(xfT(kx, 0.98, kz), xfRZ(0.2)), () => {
        g.extrude(
          [
            [-0.06, 0.12],
            [0.05, 0.14],
            [0.1, 0.05],
            [0.2, 0.02],
            [0.22, -0.1],
            [0.12, -0.14],
            [0.06, -0.06],
            [-0.04, -0.08],
            [-0.1, 0.0],
          ],
          -0.07,
          0.07,
          0.015,
        );
        S(g, K.METAL, B.STEEL, 0.6);
        B.cylZ(g, -0.1, 0.1, 0, 0.04, 0.025, 8);
      });
      iron(g);
      bx(g, kx - 0.04, 1.05, Math.min(s * 1.38, kz), kx + 0.04, 1.2, Math.max(s * 1.38, kz), 0.005);
      //
      const a = cx - 2.3 * s,
        b = cx - 1.2 * s;
      iron(g, B.RUSTY, 0.8);
      moving(
        g,
        MOVE.SWING,
        (p) => (1.0 - p[1]) * 1.2,
        () => {
          B.links(g, B.sagPath([a, 1.0, s * 1.44], [b, 1.0, s * 1.44], 0.3, 8), 0.09, 0.012);
          B.links(g, B.sagPath([a, 1.0, s * 1.46], [lerp(a, b, 0.8), 1.0, s * 1.46], 0.4, 8), 0.09, 0.012);
        },
        0.6 + s * 0.1,
      );
    }
  }
  //
  for (const s of [1, -1]) marker(g, lod, [x1 - 0.16, eave - 0.42, s * 1.42]);
  B.gear(g, sp, 'archbar');
}

/*                                                                                                                       */
function arch(g, R, x, W, n, dy, t, h, top, d = 1) {
  const face = (fa, fb, nrm) => {
    const b = g.nv;
    for (let i = 0; i <= n; i++) {
      const z = lerp(-W, W, i / n),
        y = R.y(z) + dy;
      B.V(g, x + fa[0], y + fa[1], z, nrm[0], nrm[1], 0, z, fa[0] + fa[1]);
      B.V(g, x + fb[0], y + fb[1], z, nrm[0], nrm[1], 0, z, fb[0] + fb[1]);
    }
    for (let i = 0; i < n; i++) {
      const k = b + i * 2;
      g.quad(k, k + 1, k + 3, k + 2);
    }
  };
  if (!t) {
    face([0, -h / 2], [0, h / 2], [d, 0]);
    return;
  }
  for (const s of [-1, 1]) face([(s * t) / 2, -h / 2], [(s * t) / 2, h / 2], [s, 0]);
  face([-t / 2, -h / 2], [t / 2, -h / 2], [0, -1]);
  if (top) {
    face([-t / 2, h / 2], [t / 2, h / 2], [0, 1]);
    for (const s of [-1, 1]) {
      const y = R.y(W) + dy;
      qh(
        g,
        [x - t / 2, y - h / 2, s * W],
        [x + t / 2, y - h / 2, s * W],
        [x + t / 2, y + h / 2, s * W],
        [x - t / 2, y + h / 2, s * W],
        [0, 0, s],
        (p) => [p[1], p[0]],
      );
    }
  }
}

function marker(g, lod, p) {
  g.with(xfMul(xfT(...p), xfS(1.15)), () => {
    iron(g, B.BLACK);
    keep(g, () => {
      g.lathe(
        [
          [0, -0.16],
          [0.07, -0.16, 1],
          [0.1, -0.1],
          [0.1, 0.1],
          [0.06, 0.15, 1],
          [0.06, 0.22, 1],
          [0.09, 0.23],
          [0, 0.29],
        ],
        12,
      );
      rod(g, [0, -0.1, 0], [0.14, -0.1, -Math.sign(p[2]) * 0.08], 0.015, 4);
    });
    const lens = (dir, col) => {
      S(g, K.GLOW, col);
      keep(g, () =>
        B.latheAlong(
          g,
          [dir[0] * 0.09, 0, dir[2] * 0.09],
          dir,
          lod === 1
            ? [
                [0.062, 0.005],
                [0, 0.035],
              ]
            : [
                [0.06, 0],
                [0.055, 0.02],
                [0.03, 0.03],
                [0, 0.035],
              ],
          10,
          lod === 1 ? { n: 6, keepProf: true } : undefined,
        ),
      );
    };
    lens([-1, 0, 0], [0.8, 0.12, 0.06]);
    lens([0, 0, Math.sign(p[2])], [0.8, 0.5, 0.15]);
    lens([1, 0, 0], [0.2, 0.7, 0.3]);
  });
}

function platform(g, lod, x, d, R) {
  //
  g.push(xfMul(xfT(x, 0, 0), xfRY(d > 0 ? 0 : PI)));
  const Q = rng(d + 100),
    sw = 0.55,
    pw = hw - sw; //
  //
  const nb = lod === 0 ? 8 : 1;
  for (let i = 0; i < nb; i++) {
    S(g, lod ? K.SLATS : K.WOOD, shade(B.GREYWOOD, 0.85 + Q() * 0.25), 0.7);
    bx(g, (i * plat) / nb + (lod ? 0 : 0.005), fy - 0.05, -pw, ((i + 1) * plat) / nb, fy, pw, 0.005, { grain: 2 });
  }
  //
  const sd = 0.42;
  S(g, K.WOOD, shade(B.GREYWOOD, 0.9), 0.7);
  for (const s of [1, -1])
    bx(g, 0, fy - 0.05, Math.min(s * pw, s * hw), sd, fy, Math.max(s * pw, s * hw), 0.005, { grain: 2 });
  S(g, K.PWOOD, [0.25, 0.15, 0.11], 0.7);
  bx(g, plat - 0.18, fy - 0.34, -hw, plat, fy - 0.04, hw, 0.012, { grain: 2 });
  for (const s of [1, -1]) {
    bx(g, 0, fy - 0.3, s * 0.25 - 0.07, plat - 0.18, fy - 0.05, s * 0.25 + 0.07, 0.01);
    bx(
      g,
      0,
      fy - 0.25,
      Math.min(s * (pw - 0.1), s * pw),
      plat - 0.18,
      fy - 0.05,
      Math.max(s * (pw - 0.1), s * pw),
      0.01,
    );
    bx(g, 0, fy - 0.25, Math.min(s * (hw - 0.1), s * hw), sd, fy - 0.05, Math.max(s * (hw - 0.1), s * hw), 0.01);
  }
  //
  const full = d < 0 ? -1 : 0;
  for (const s of [1, -1]) {
    if (s === full) {
      S(g, K.PWOOD, [0.25, 0.15, 0.11], 0.7);
      bx(
        g,
        sd,
        fy - 0.25,
        Math.min(s * (hw - 0.1), s * hw),
        plat - 0.18,
        fy - 0.05,
        Math.max(s * (hw - 0.1), s * hw),
        0.01,
      );
      continue;
    }
    const Z = (a, b) => [Math.min(s * a, s * b), Math.max(s * a, s * b)];
    for (let k = 0; k < 3; k++) {
      const y = fy - 0.27 * (k + 1),
        [za, zb] = Z(pw + k * 0.19, pw + (k + 1) * 0.19 + 0.04);
      S(g, K.WOOD, shade(B.GREYWOOD, 0.8 + Q() * 0.25), 0.7);
      bx(g, sd + 0.04, y - 0.04, za, plat - 0.2, y, zb, 0.006, { grain: 0 });
      if (lod < 2) {
        S(g, K.PWOOD, CREAM, 0.7);
        const [na, nb2] = Z(pw + (k + 1) * 0.19, pw + (k + 1) * 0.19 + 0.045);
        bx(
          g,
          sd + 0.04,
          y - 0.045,
          na,
          plat - 0.2,
          y + 0.004,
          nb2,
          0,
          lod ? { skip: (s > 0 ? '-z' : '+z') + '-y-x+x' } : undefined,
        );
      }
    }
    S(g, K.PWOOD, [0.25, 0.15, 0.11], 0.7);
    for (const xx of [sd + 0.02, plat - 0.2])
      g.beam([xx, fy - 0.1, s * (pw - 0.05)], [xx, fy - 0.9, s * (hw + 0.02)], 0.04, 0.16, 0.005, { up: [0, 1, 0] });
  }
  //
  const rx = plat - 0.08,
    rt = fy + 1.0,
    rr = [0.02, 0.024, 0.03][lod];
  S(g, K.PAINT, [0.16, 0.15, 0.14], 0.6);
  keep(g, () => {
    for (const s of [1, -1]) {
      const pts = [
        [rx, fy, s * 0.35],
        [rx, rt, s * 0.35],
        [rx, rt, s * (hw - 0.05)],
        [rx, fy - 0.1, s * (hw - 0.05)],
      ];
      if (lod === 2) g.tube(pts, rr, 3, { caps: false, minSeg: 3 });
      else g.pipe(pts, rr, 0.07, 6);
      rod(g, [rx, rt, s * 0.85], [rx, R.y(0.85) - 0.04, s * 0.85], rr * 1.2, 6);
      if (lod < 2) {
        rod(g, [rx, fy + 0.5, s * 0.35], [rx, fy + 0.5, s * (hw - 0.05)], rr * 0.8, 5);
        for (const z of [0.6, 1.1]) rod(g, [rx, fy, s * z], [rx, rt, s * z], rr * 0.7, 5);
      }
      //
      if (s === full) {
        g.tube(
          [
            [0, rt, s * (hw - 0.02)],
            [rx, rt, s * (hw - 0.02)],
          ],
          rr,
          5,
          { caps: false },
        );
        rod(g, [0, fy + 0.45, s * (hw - 0.02)], [rx, fy + 0.45, s * (hw - 0.02)], rr * 0.8, 5);
      } else
        g.tube(
          [
            [0, rt, s * (hw - 0.03)],
            [sd, rt, s * (hw - 0.03)],
            [sd, fy, s * (hw - 0.03)],
          ],
          rr,
          5,
          { caps: false },
        );
    }
  });
  //
  if (lod < 2) {
    S(g, K.PAINT, CREAM, 0.5);
    for (const s of [1, -1])
      keep(g, () => rod(g, [rx, fy + 0.2, s * (hw - 0.05)], [rx, rt - 0.05, s * (hw - 0.05)], rr * 1.25, 6));
  }
  //
  iron(g, B.RUSTY);
  moving(
    g,
    MOVE.SWING,
    (p) => (rt - p[1]) * 2.5,
    () => B.links(g, B.sagPath([rx, rt - 0.05, -0.35], [rx, rt - 0.05, 0.35], 0.18, 8), 0.07, 0.01),
    0.5,
  );
  //
  B.brake(g, rx - 0.12, fy - 0.3, rt + 0.08, -0.6, 0.2);
  //
  for (const s of [1, -1]) {
    const z = s * 1.15,
      y = R.y(z) - 0.06;
    if (lod === 2 && s < 0) continue;
    B.lantern(g, [0.62, y, z], {
      drop: 0.25,
      s: 1.3,
      amp: 1.0,
      phase: 0.3 + s * 0.2 + d * 0.1,
      col: s > 0 ? [0.45, 0.1, 0.07] : [0.2, 0.2, 0.2],
      glow: d < 0 && s < 0 ? [1, 0.3, 0.15] : [1, 0.68, 0.3],
    });
  }
  //
  const zs = d > 0 ? 1 : -1; //
  if (d < 0) {
    //
    g.with(xfMul(xfT(0.06, 0, zs * 0.9), xfRY(zs > 0 ? -PI / 2 : PI / 2)), () =>
      firewood(g, lod, 0, zs > 0 ? -0.82 : 0, zs > 0 ? 0 : 0.82, 0.8, Q),
    );
    S(g, K.WOOD, shade(B.GREYWOOD, 0.85), 0.7);
    bx(g, sd, fy - 0.05, Math.min(zs * pw, zs * hw), plat - 0.18, fy, Math.max(zs * pw, zs * hw), 0.005, { grain: 0 });
    coalBox(g, lod, -zs, Q);
    //
    g.at(0.6, fy, zs * 0.62, () => {
      S(g, K.BARK, [0.36, 0.27, 0.2], 0.4);
      g.cyl(0.17, 0, 0.36, 12, { b: 0, caps: false });
      S(g, K.ENDGRAIN, [0.7, 0.55, 0.38], 0.4);
      g.lathe(
        [
          [0.17, 0.36],
          [0, 0.36],
        ],
        12,
      );
    });
    X.tool(g, [0.85, fy + 0.85, zs * 0.5], [0.62, fy + 0.42, zs * 0.62], 'axe', [0, 0, 1]);
    if (lod < 2)
      for (let i = 0; i < 6; i++) {
        S(g, K.WOOD, shade([0.68, 0.52, 0.34], 0.8 + Q() * 0.3), 0.4);
        g.with(
          xfMul(
            xfT(0.25 + Q() * 0.5, fy + 0.03 + (i > 3 ? 0.06 : 0), zs * (0.3 + Q() * 0.2) + (i - 3) * 0.05),
            xfRY(Q() * 3),
          ),
          () => g.box([0, 0, 0], [0.36, 0.06, 0.08], 0.008),
        );
      }
    //
    bedroll(g, lod, [0.45, fy + 0.92, zs * 1.1], 0.7, [0.35, 0.38, 0.3]);
    X.tool(g, [0.1, fy + 1.85, -zs * 1.27], [0.55, fy + 0.85, -zs * 0.95], 'shovel', [1, 0.5, 0]);
    //
    if (lod < 2) {
      g.at(0.72, fy, -zs * 0.75, () => {
        iron(g, B.BLACK, 0.6);
        g.lathe(
          [
            [0, 0],
            [0.12, 0, 1],
            [0.16, 0.3, 1],
            [0.14, 0.24],
          ],
          12,
          { keepProf: true },
        );
        S(g, K.COAL, [0.1, 0.1, 0.1]);
        g.lathe(
          [
            [0.15, 0.26],
            [0.08, 0.32],
            [0, 0.34],
          ],
          10,
        );
      });
      S(g, K.GLOSS, [0.75, 0.74, 0.7], 0.5);
      B.latheAlong(
        g,
        [0.04, fy + 1.55, zs * 1.27],
        [1, 0, 0],
        [
          [0, 0],
          [0.12, 0, 1],
          [0.17, 0.07, 1],
          [0.16, 0.07],
          [0.11, 0.01],
          [0, 0.01],
        ],
        14,
      );
      //
      X.tool(g, [0.08, fy + 1.5, -zs * 0.52], [0.3, fy + 0.38, -zs * 0.42], 'broom', [1, 0, 0]);
    }
    //
    X.rag(g, [0.55, rt, zs * (hw + 0.01)], [0.9, rt, zs * (hw + 0.01)], 0.45, [0.7, 0.66, 0.58], {
      n: [0, 0, 1],
      aft: 0.35,
      amp: 0.5,
      phase: 0.2,
      col2: [0.5, 0.25, 0.2],
      far: true,
    });
  } else {
    B.barrel(g, [0.33, fy, zs * 0.95], 0.3, 0.88, [0.42, 0.3, 0.2], { top: [0.35, 0.27, 0.2] });
    if (lod < 2) {
      X.bucket(g, [0.33, fy + 0.86, zs * 0.95], 0.13, 0.22);
      iron(g);
      g.tube(
        [
          [0.02, fy + 0.6, zs * 0.6],
          [0.5, fy + 0.6, zs * 0.68],
          [0.66, fy + 0.6, zs * 0.95],
          [0.5, fy + 0.6, zs * 1.22],
          [0.02, fy + 0.6, zs * 1.3],
        ],
        0.012,
        4,
      );
      g.push(B.sideFrame(1, 0.33, zs * 0.95 + 0.3));
      wdecal(g, g.dc, 0, fy + 0.45, 0.36, 0.09, 'hbWater', [0.9, 0.85, 0.7], 0.012);
      g.pop();
      //
      S(g, K.METAL, B.STEEL, 0.5);
      rod(g, [0.4, fy + 0.95, zs * 0.95], [0.6, fy + 1.2, zs * 1.05], 0.008, 4);
    }
    firewood(g, lod, 0.04, -zs * 0.5, -zs * 1.33, 0.6, Q);
    B.crate(g, [0.22, fy + 0.62, -zs * 1.0], [0.36, 0.3, 0.45], B.FRESH, 0.1, 4);
    X.sack(g, [0.24, fy + 0.92, -zs * 1.0], [0.16, 0.1, 0.22], 0.2, [0.62, 0.52, 0.38], 2);
    if (lod < 2) X.sack(g, [0.68, fy, -zs * 0.3], [0.2, 0.13, 0.28], 0.4, [0.58, 0.5, 0.38], 3);
    //
    if (lod < 2) {
      g.at(0.7, fy, zs * 0.45, () => {
        S(g, K.WOOD, [0.5, 0.38, 0.26], 0.6);
        g.cyl(0.16, 0.42, 0.46, 12, { b: 0.005 });
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU;
          rod(g, [Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17], [Math.cos(a) * 0.1, 0.43, Math.sin(a) * 0.1], 0.018, 5);
        }
      });
      S(g, K.METAL, [0.62, 0.62, 0.6], 0.6);
      B.latheAt(
        g,
        [0.2, fy, zs * 0.5],
        [
          [0, 0],
          [0.14, 0, 1],
          [0.14, 0.36],
          [0.08, 0.46],
          [0.08, 0.54, 1],
          [0.1, 0.56],
          [0.1, 0.6, 1],
          [0, 0.62],
        ],
        12,
      );
    }
    X.hangCoil(g, [0.03, fy + 1.85, -zs * 1.27], [1, 0, 0], 0.2, [0.62, 0.52, 0.36], K.ROPE, 0.018, 4, 0.8);
    //
    if (lod < 2) {
      S(g, K.CANVAS, [0.45, 0.36, 0.24], 0.6);
      g.with(xfT(0.08, fy + 1.05, -zs * 0.55), () =>
        g.lathe(
          [
            [0.16, 0],
            [0.15, 0.3],
            [0.17, 0.6],
            [0.06, 0.75],
            [0, 0.78],
          ],
          10,
          { sx: 0.5 },
        ),
      );
    }
  }
  //
  if (lod < 2) {
    S(g, K.PAINT, [0.25, 0.32, 0.22], 0.7);
    const p = [0.78, fy, d < 0 ? -zs * 0.4 : -zs * 0.72];
    B.latheAt(
      g,
      p,
      [
        [0, 0],
        [0.11, 0, 1],
        [0.11, 0.24],
        [0.04, 0.32],
        [0.03, 0.37],
        [0, 0.37],
      ],
      10,
    );
    rod(g, [p[0] + 0.08, p[1] + 0.15, p[2]], [p[0] + 0.2, p[1] + 0.4, p[2]], 0.012, 4);
  }
  g.pop();
}

function firewood(g, lod, x, za, zb, h, Q) {
  const z0 = Math.min(za, zb),
    z1 = Math.max(za, zb),
    len = 0.38;
  if (lod === 2) {
    S(g, K.ENDGRAIN, [0.62, 0.48, 0.32], 0.5);
    bx(g, x, fy, z0, x + len, fy + h, z1, 0);
    return;
  }
  S(g, K.WOOD, [0.2, 0.15, 0.1], 0.8, 0.4);
  bx(g, x, fy, z0 + 0.03, x + len - 0.06, fy + h - 0.08, z1 - 0.03, 0);
  const r = lod ? 0.085 : 0.065;
  for (let row = 0, y = fy + r; y < fy + h; row++, y += r * 1.6) {
    const shrink = row > 3 ? (row - 3) * 0.05 : 0;
    for (let z = z0 + r + (row % 2) * r * 0.8 + shrink; z < z1 - r * 0.6 - shrink * 0.5; z += r * (1.8 + Q() * 0.4)) {
      const rr = r * (0.8 + Q() * 0.35),
        n = lod ? 5 : 6,
        a0 = Q() * TAU,
        split = Q() < 0.6,
        L2 = len * (0.85 + Q() * 0.25);
      const P = [];
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * (split ? PI * 1.3 : TAU);
        P.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.9]);
      }
      if (split) P.push([0, 0]);
      const xe = x + L2,
        yy = y + (Q() - 0.5) * 0.02;
      S(g, K.BARK, shade([0.36, 0.27, 0.2], 0.8 + Q() * 0.4), 0.4);
      const inner = lod && y < fy + h - r * 3.4 && z > z0 + r * 2.6 && z < z1 - r * 2.6,
        xs_ = inner ? x + len - 0.08 : x;
      for (let i = 0; i < P.length; i++) {
        const p = P[i],
          q = P[(i + 1) % P.length];
        if (split && i >= n - 1) S(g, K.WOOD, [0.62, 0.48, 0.32], 0.4);
        if (inner && p[1] + q[1] < 0) continue;
        qh(
          g,
          [xs_, yy + p[1], z + p[0]],
          [xe, yy + p[1], z + p[0]],
          [xe, yy + q[1], z + q[0]],
          [xs_, yy + q[1], z + q[0]],
          [
            0,
            (p[1] + q[1]) / 2 + (split && i >= n - 1 ? 0 : 0) - (split ? Math.sin(a0 + 2) * rr * 0.4 : 0),
            (p[0] + q[0]) / 2 - (split ? Math.cos(a0 + 2) * rr * 0.4 : 0),
          ],
          (w) => [w[0], w[1] + w[2]],
        );
      }
      S(g, K.ENDGRAIN, shade([0.72, 0.56, 0.38], 0.75 + Q() * 0.35), 0.4);
      if (lod) {
        const b = g.nv;
        for (const p of P) B.V(g, xe, yy + p[1], z + p[0], 1, 0, 0, p[0] * 2 + 0.02, p[1] * 2);
        const o0 = split ? n : 0;
        for (let i = 1; i < P.length - 1; i++) g.tri(b + o0, b + ((o0 + i) % P.length), b + ((o0 + i + 1) % P.length));
        continue;
      }
      const c = g.v([xe, yy, z], [1, 0, 0], 0.02, 0.01),
        b = g.nv;
      for (const p of P) g.v([xe, yy + p[1], z + p[0]], [1, 0, 0], p[0] * 2 + 0.02, p[1] * 2);
      for (let i = 0; i < P.length; i++) g.tri(c, b + i, b + ((i + 1) % P.length));
    }
  }
  //
  S(g, K.WOOD, B.OLDWOOD, 0.7);
  for (const z of [z0 - 0.02, z1 + 0.02])
    bx(g, x + 0.15, fy, z - 0.025, x + 0.22, fy + h, z + 0.025, 0.005, { grain: 1 });
}
function coalBox(g, lod, s, Q) {
  const z0 = Math.min(s * 0.55, s * 1.32),
    z1 = Math.max(s * 0.55, s * 1.32),
    xa = 0.04,
    xb = 0.5,
    h = 0.62;
  S(g, K.PWOOD, [0.3, 0.2, 0.15], 0.8);
  bx(g, xa, fy, z0, xb, fy + 0.1, z1, 0);
  bx(g, xb - 0.04, fy, z0, xb, fy + h, z1, 0.008, { grain: 2 });
  bx(g, xa, fy, z0, xb, fy + h + 0.1, z0 + 0.04, 0.008);
  bx(g, xa, fy, z1 - 0.04, xb, fy + h + 0.1, z1, 0.008);
  bx(g, xa, fy, z0, xa + 0.04, fy + h + 0.15, z1, 0.008);
  iron(g);
  if (lod < 2) for (const y of [0.15, 0.5]) bx(g, xb, fy + y, z0, xb + 0.012, fy + y + 0.05, z1, 0);
  S(g, K.COAL, [0.1, 0.1, 0.1]);
  g.grid(
    lod ? 3 : 6,
    lod ? 4 : 8,
    (u, v) => [
      lerp(xa + 0.03, xb - 0.03, u),
      fy + h - 0.08 + 0.16 * Math.sin(u * PI) * Math.sin(v * PI) + (1 - u) * 0.08,
      lerp(z0 + 0.03, z1 - 0.03, v),
    ],
    { flip: true, uv: (u, v) => [u, v] },
  );
  if (lod < 2) {
    const lib = B.rockLib(3, 6, lod + 1);
    for (let i = 0; i < (lod ? 10 : 30); i++) {
      const u = 0.1 + Q() * 0.8,
        v = 0.1 + Q() * 0.8;
      B.rock(
        g,
        lib[i % 6],
        [
          lerp(xa + 0.03, xb - 0.03, u),
          fy + h - 0.06 + 0.16 * Math.sin(u * PI) * Math.sin(v * PI) + (1 - u) * 0.08,
          lerp(z0 + 0.03, z1 - 0.03, v),
        ],
        B.rockM(Q, 0.05 + Q() * 0.03),
        [0.1, 0.1, 0.1],
        Q,
        { r: 0.06, k: lod ? 1 : 3, cut2: -0.2 },
      );
    }
  }
}
function bedroll(g, lod, p, L, col) {
  S(g, K.CANVAS, col, 0.6);
  B.latheAlong(
    g,
    p,
    [1, 0, 0],
    [
      [0, -L / 2],
      [0.11, -L / 2],
      [0.14, -L / 2 + 0.04],
      [0.14, L / 2 - 0.04],
      [0.11, L / 2],
      [0, L / 2],
    ],
    12,
  );
  if (lod < 2) {
    S(g, K.RUBBER, [0.3, 0.18, 0.1], 0.5);
    for (const o of [-0.2, 0.2])
      B.latheAlong(
        g,
        p,
        [1, 0, 0],
        [
          [0.148, o - 0.02],
          [0.148, o + 0.02],
        ],
        12,
      );
    S(g, K.CLOTH, [0.6, 0.2, 0.15], 0.5);
    B.latheAlong(
      g,
      p,
      [1, 0, 0],
      [
        [0.1, L / 2 + 0.005],
        [0, L / 2 + 0.01],
      ],
      10,
    );
  }
}
/*                                   */
function roofLife(g, lod, R, ccx, cl) {
  const on = (x, z, fn, lift = 0) => {
    const sl = Math.atan((R.y(z - 0.1) - R.y(z + 0.1)) / 0.2);
    g.with(xfMul(xfT(x, R.y(z) + lift, z), xfRX(sl)), fn);
  };
  const lash = (x, w, h) => {
    if (lod === 2) return;
    S(g, K.ROPE, [0.62, 0.52, 0.38], 0.5);
    keep(g, () =>
      g.tube(
        [
          [x, -0.05, -w - 0.12],
          [x, h, -w],
          [x, h + 0.01, w],
          [x, -0.05, w + 0.12],
        ],
        0.014,
        4,
        { caps: false, keepPath: true },
      ),
    );
  };
  //
  on(-3.25, 0.85, () => {
    const Q = rng(8);
    if (lod === 2) {
      S(g, K.WOOD, [0.62, 0.5, 0.36], 0.5);
      bx(g, -0.8, 0, -0.25, 0.8, 0.16, 0.25, 0);
      return;
    }
    for (let i = 0; i < 6; i++) {
      const r = i < 3 ? 0 : i < 5 ? 1 : 2,
        k = i < 3 ? i - 1 : i < 5 ? i - 3.5 : 0,
        l = 0.7 + Q() * 0.2,
        o = (Q() - 0.5) * 0.15;
      S(g, K.WOOD, i % 3 ? shade(mixc(B.FRESH, B.GREYWOOD, 0.5), 0.85 + Q() * 0.2) : B.GREYWOOD, 0.5);
      bx(g, o - l, r * 0.06 + 0.02, k * 0.17 - 0.08, o + l, r * 0.06 + 0.075, k * 0.17 + 0.08, 0.006, {
        grain: 0,
        skip: '-y',
      });
    }
    lash(-0.45, 0.2, 0.2);
    lash(0.45, 0.2, 0.2);
  });
  //
  on(-8.0, -0.85, () => {
    S(g, K.CANVAS, [0.36, 0.31, 0.25], 0.7);
    g.grid(
      lod ? 4 : 6,
      lod ? 4 : 6,
      (u, v) => {
        const a = u * 2 - 1,
          b = v * 2 - 1,
          e = Math.max(Math.abs(a), Math.abs(b));
        return [a * 0.5, 0.42 * (1 - sstep(0.6, 1.05, e)) - 0.03 + 0.02 * Math.sin(u * 20 + v * 9), b * 0.36];
      },
      { flip: true, uv: (u, v) => [u, v] },
    );
    lash(-0.2, 0.24, 0.42);
    lash(0.2, 0.24, 0.42);
  });
  if (lod < 2) {
    //
    on(-9.4, 0.9, () => {
      S(g, K.WOOD, [0.6, 0.48, 0.34], 0.5);
      for (const z of [-0.2, 0.2]) bx(g, -1.0, 0.03, z - 0.025, 1.0, 0.1, z + 0.025, 0.006, { grain: 0 });
      for (let i = 0; i < 7; i++) rod(g, [-0.9 + i * 0.3, 0.065, -0.2], [-0.9 + i * 0.3, 0.065, 0.2], 0.016, 5);
      lash(-0.6, 0.22, 0.11);
      lash(0.6, 0.22, 0.11);
    });
    on(-2.3, -0.85, () => {
      X.coil(g, [0, 0, 0], 0.26, 4, 0.025);
    });
    //
    on(ccx + cl + 0.4, -0.75, () => {
      S(g, K.WOOD, B.OLDWOOD, 0.6);
      bx(g, -0.2, -0.03, -0.35, 0.2, 0.04, 0.35, 0.005);
      for (const z of [-0.17, 0.17]) X.bucket(g, [0, 0.04, z], 0.13, 0.26, [0.5, 0.18, 0.13], K.PAINT);
    });
    //
    on(-1.2, -0.85, () => {
      S(g, K.PAINT, [0.45, 0.18, 0.13], 0.7);
      bx(g, -0.3, -0.03, -0.18, 0.3, 0.25, 0.18, 0.012);
      S(g, K.PAINT, CREAM, 0.6);
      bx(g, -0.32, 0.25, -0.2, 0.32, 0.29, 0.2, 0.008);
    });
  }
}
const runs = [];
for (const s of [1, -1]) {
  for (const x of [2.55, -2.75, -1.75]) {
    runs.push([-6 + x, fy + 0.88, s * hw, 0.8, 1.0, 'g', 1.0]);
    for (const e of [-0.4, 0.4]) runs.push([-6 + x + e, fy + 0.88, s * hw, 0.15, 0.9, 'g', 1.0]);
  }
  runs.push([-5.55, 3.68, s * 1.08, 2.0, 0.4, 'g', 0.9]);
  runs.push(
    [-6 + 4.06, eave - 0.2, s * hw, 0.5, 1.8, 's', 0.8],
    [-6 - 3.8, fy + 1.2, s * hw, 0.6, 1.0, 's', 0.9],
    [-6 + 3.4, fy + 1.72, s * hw, 0.2, 1.0, 's', 0.9],
  );
  for (const x of [-1.12, 1.26]) runs.push([-6 + x, fy + 0.2, s * hw, 0.15, 0.5, 's', 1.0]);
  for (let u = -4; u < 4; u += 1.6) runs.push([-6 + u, fy + 0.54, s * hw, 0.2, 0.5, 's', 0.8]);
  for (const x of [-10.2, -9.6, -2.0]) runs.push([x, eave - 0.15, s * hw, 0.8, 1.2, 'g', 0.8]);
  for (const x of [-9.5, -6.5, -3.5]) runs.push([x, fy + 0.4, s * hw, 2.6, 0.7, 'g', 1.0]);
  runs.push([-4.6, eave - 0.15, s * hw, 1.0, 1.0, 's', 0.6]);
}
runs.push([-8.4, eave - 0.15, hw, 2.0, 0.8, 'g', 1.0]);
export const car = {
  kind: 'caboose',
  runs,
  weather: 0.9,
  height: 4.5,
  halfW: 1.55,
  eave,
  params: [0.37, 0.4, 0.55, 0.5, 0, 1, 1.0],
  build: B.lighter(build, [{ bev: 0.008, xbev: 0.008, k: 0.9 }, {}]),
};
