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
  wpanel,
  trim,
  wdecal,
  disc,
  polyW,
  qh,
  sstep,
  fbm,
  keep,
  vn,
  setc,
} = B;

const OCHRE = [0.78, 0.6, 0.29],
  OXIDE = [0.33, 0.16, 0.11],
  ROOFC = [0.27, 0.17, 0.13];
//
const INK = [0.08, 0.065, 0.06],
  INK2 = [0.33, 0.1, 0.07],
  ENDC = [0.36, 0.22, 0.16];
const fy = 1.27,
  eave = 3.78,
  FR = 0.12,
  LB = 0.18,
  hw = 1.43,
  doorW = 1.5,
  doorH = 2.02;
const GRIME = [0.4, 0.3, 0.18],
  MELT = [0.42, 0.33, 0.2],
  RUSTC = [0.5, 0.32, 0.18],
  BLEED = [0.56, 0.38, 0.22],
  HINGES = [0.28, 0.78, 1.28, 1.76];
//
const BLEEDS = [
  [-5.8, 0.34, 1.3, 1],
  [-4.5, 0.75, 0.6, 1],
  [-1.08, 0.26, 1.1, 0.95],
  [1.1, 0.3, 1.5, 1],
  [3.42, 0.3, 1.3, 1],
  [4.5, 0.6, 0.6, 1],
  [5.72, 0.38, 1.7, 1],
];

function build(g, lod, dc, sp) {
  B.resetSeed(31);
  const L = sp.length,
    x0 = -0.36,
    x1 = -(L - 0.36),
    cx = (x0 + x1) / 2,
    half = (x0 - x1) / 2;
  B.chassis(g, sp, x0, x1, { fy, hw, frame: [0.3, 0.15, 0.11], seed: 3, truck: 'cast' });
  const R = B.roofShape(hw, eave, 0.3, 0.08, 0.35, lod === 2 ? 3 : 8);
  const off = [0.006, 0.01, 0.02][lod];
  //
  const bleed = X.bleed(BLEEDS, eave - FR, 7);
  const bunker = (u, v) => {
    const n = fbm(u * 1.2, v * 0.7, 17) - 0.5,
      e = half - Math.abs(u),
      st = vn(u * 7, 1.7, 18);
    return sstep(2.8, 1.9, e + n * 1.0) * sstep(fy + 0.95 + n * 0.6 + (st - 0.5) * 0.4, fy + 0.25, v);
  };
  const tint = (u, v, c) => {
    const n = fbm(u * 0.9, v * 0.5, 7),
      au = Math.abs(u),
      truck = sstep(2.4, 0.6, Math.abs(au - 4.6));
    const low = sstep(fy + 0.35 + truck * 0.12, fy + 0.1, v + (n - 0.5) * 0.3);
    let k = shade(c, 0.98 + 0.05 * n);
    k = mixc(k, BLEED, Math.min(1, bleed(u, v) * 1.15));
    k = mixc(k, MELT, bunker(u, v) * 0.65);
    k = mixc(k, GRIME, low * 0.4);
    return [k[0], k[1], k[2], 1 - 0.15 * sstep(eave - 0.25, eave, v)];
  };
  B.bothSides(g, cx, hw, (side) => {
    const Q = rng(side + 20);
    B.boards(g, -half, fy - 0.06, half, eave, [[-doorW / 2, fy, doorW / 2, fy + doorH]], {
      bw: 0.09,
      col: OCHRE,
      wear: 0.3,
      vary: 0.06,
      seed: side + 11,
      tint,
      patch: 0.01,
      patchCol: [0.74, 0.6, 0.36],
      segs: [14, 12, 1][lod],
      tol: lod ? 0.03 : 0.02,
      gap: lod ? 4 : 3,
      fine: true,
      far: 0.6,
    });
    //
    S(g, K.PWOOD, OXIDE, 0.35);
    trim(g, -half, eave - FR, half, eave, 0, 0.022);
    trim(g, -half, fy - 0.1, half, fy + 0.05, 0, 0.022);
    for (const s of [-1, 1])
      trim(g, s > 0 ? half - 0.1 : -half, fy + 0.05, s > 0 ? half : -half + 0.1, eave - FR, 0, 0.022);
    //
    S(g, lod ? K.BOARDS : K.PWOOD, OXIDE, 0.45);
    for (const s of [-1, 1]) {
      const a = s > 0 ? doorW / 2 : -half,
        b = s > 0 ? half : -doorW / 2;
      wpanel(g, a, fy + 0.03, b, fy + LB, 0.004, {
        nu: [24, 12, 6][lod],
        nv: lod < 2 ? 1 : 2,
        uvk: 1.11,
        col: (u, v) =>
          shade(mixc(OXIDE, [0.22, 0.15, 0.12], sstep(fy + LB, fy + 0.03, v) * 0.3), 1 - 0.4 * bunker(u, v)),
      });
    }
    if (lod < 2) {
      const W = rng(side + 70);
      S(g, K.GLOSS, [0.14, 0.09, 0.07], 0.3);
      for (const e of [-1, 1])
        for (let i = 0; i < 10; i++) {
          const u = e * (half - 0.4 - W() * 2.2);
          X.wrun(g, u, fy + LB, 0.1 + W() * 0.05, 0.1 + W() * 0.15, 0.006, [0.13, 0.08, 0.06], [0.16, 0.09, 0.07], W, {
            n: 3,
          });
        }
    }
    const pw = lod === 2 ? 0.006 : 0.005;
    //
    if (lod < 2) {
      iron(g, B.RUSTY, 0.8);
      for (let u = -half + 0.5; u < half - 0.3; u += 0.62) {
        if (lod === 0) {
          B.nut(g, [u, eave - FR / 2, 0.022], [0, 0, 1], 0.018);
          if (Math.abs(u) > 1) B.nut(g, [u, fy, 0.022], [0, 0, 1], 0.018);
        }
      }
      //
      for (const u of [-2.2, 1.15, 3.45, -5.6]) {
        wbox(g, u - 0.045, fy + 0.07, u + 0.045, fy + 0.16, 0, 0.03, 0.006);
        B.nut(g, [u, fy + 0.115, 0.03], [0, 0, 1], 0.025, false);
      }
    }
    doors(g, lod, dc, Q);
    //
    iron(g, B.RUSTY);
    const lu = half - 0.45;
    B.ladder(g, lu, fy + 0.05, eave - 0.02, 0.46, 0.4, 0.075);
    if (lod < 2)
      for (const s of [-1, 1]) {
        const u = lu + s * 0.23;
        keep(g, () =>
          g.pipe(
            [
              [u, eave - 0.05, 0.075],
              [u, eave + 0.22, 0.11],
              [u, eave + 0.3, 0.02],
              [u, R.y(hw - 0.25) + 0.1, -0.25],
              [u, R.y(hw - 0.3) - 0.01, -0.3],
            ],
            0.017,
            0.07,
            5,
          ),
        );
      }
    B.step(g, lu, fy - 0.1, 0.5);
    B.step(g, -half + 0.45, fy - 0.1, 0.5);
    B.step(g, 0, fy - 0.1, 0.42, 0.7);
    for (let i = 0; i < 2; i++) B.grabI(g, -half + 0.25, fy + 0.4 + i * 0.45, -half + 0.7, fy + 0.4 + i * 0.45);
    //
    if (lod < 2)
      for (const s of [-1, 1])
        for (const v of [fy + 0.15, fy + 0.9, eave - 0.5]) {
          const a = s * half;
          B.plate(g, Math.min(a, a - s * 0.3), v, Math.max(a, a - s * 0.3), v + 0.07, 0.02, 0.03, 0.003);
          for (let i = 0; i < 3; i++) B.nut(g, [a - s * (0.05 + i * 0.1), v + 0.035, 0.03], [0, 0, 1], 0.012);
        }
    //
    if (lod < 2) {
      iron(g, B.RUSTY, 0.8);
      for (let u = -half + 1.1; u < half - 1; u += 1.3) {
        if (Math.abs(u) < 1.1) continue;
        wbox(g, u - 0.07, fy - 0.26, u + 0.07, fy - 0.08, -0.04, 0.05, 0.008);
        B.nut(g, [u, fy - 0.17, 0.05], [0, 0, 1], 0.02);
      }
    }
    //
    if (lod < 2) {
      S(g, K.WOOD, B.OLDWOOD, 0.6);
      wbox(g, -doorW / 2 - 0.75, fy + 0.4, -doorW / 2 - 0.35, fy + 0.62, 0, 0.025);
      S(g, K.CLOTH, [0.72, 0.68, 0.58], 0.5);
      wpanel(g, -doorW / 2 - 0.7, fy + 0.45, -doorW / 2 - 0.56, fy + 0.59, 0.028);
      S(g, K.CLOTH, [0.68, 0.55, 0.32], 0.5);
      wpanel(g, -doorW / 2 - 0.52, fy + 0.43, -doorW / 2 - 0.4, fy + 0.55, 0.03);
    }
    //
    if (lod < 2) {
      const W = rng(side + 300),
        d = 0.004;
      S(g, K.PWOOD, RUSTC, 0.6);
      for (const e of [-1, 1])
        for (const h of HINGES)
          for (let i = 0; i < 2; i++) {
            const u = e * (doorW / 2 + 0.13 + i * 0.05);
            X.wrun(g, u, fy + h - 0.08, 0.2 + W() * 0.3, 0.03 + W() * 0.03, d, RUSTC, tint(u, fy + h - 0.4, OCHRE), W, {
              n: 6,
            });
          }
      for (let i = 0; i < 4; i++) {
        const u = -half + 0.25 + (i % 2) * 0.45,
          v = fy + 0.38 + (i >> 1) * 0.45;
        X.wrun(g, u, v, 0.3 + W() * 0.2, 0.04, d, RUSTC, tint(u, v - 0.3, OCHRE), W, { n: 5 });
      }
      for (let i = 0; i < 5; i++) {
        const u = lu + (i % 2 ? 0.23 : -0.23) + (W() - 0.5) * 0.04,
          v = fy + 0.5 + W() * 1.9;
        X.wrun(g, u, v, 0.3 + W() * 0.4, 0.035, d, RUSTC, tint(u, v - 0.4, OCHRE), W, { n: 5 });
      }
    }
    //
    const lu0 = -3.3,
      hw0 = 2.0,
      hy = 2.95,
      hh = 0.36;
    if (lod === 2) {
      //
      S(g, K.PWOOD, mixc(INK, OCHRE, 0.45), 0.4);
      wpanel(g, lu0 - 1.9, hy - 0.26, lu0 + 1.9, hy + 0.26, pw, { dir: 'h' });
      S(g, K.PWOOD, mixc(INK2, OCHRE, 0.55), 0.4);
      wpanel(g, lu0 - 1.7, 2.22, lu0 + 1.7, 2.5, pw, { dir: 'h' });
    }
    wdecal(g, dc, lu0, hy, 4.0, 0.72, 'hbHigh', INK, off + 0.004);
    wdecal(g, dc, lu0, 2.36, 3.6, 0.46, 'hbFruit', INK2, off + 0.004);
    wdecal(g, dc, lu0 - 0.9, 1.8, 1.7, 0.3, 'hbNum', INK, off + 0.004);
    if (lod < 2) wdecal(g, dc, lu0 + 0.6, 1.8, 0.6, 0.3, 'hbData', INK, off + 0.004);
    const eu = 2.4,
      ev = 2.62,
      er = 0.64;
    emblem(g, lod, dc, eu, ev, er, pw + 0.002, off);
    const su = 4.25;
    wdecal(g, dc, su, 2.95, 1.6, 0.24, 'hbSub', INK, off + 0.004);
    wdecal(g, dc, su, 2.58, 1.6, 0.3, 'hbNum', INK, off + 0.004);
    if (lod < 2) wdecal(g, dc, su, 2.1, 0.6, 0.3, 'hbData', INK, off + 0.004);
    //
    if (lod < 2) {
      const W = rng(side + 400),
        t0 = eave - FR;
      S(g, K.PWOOD, BLEED, 0.3);
      for (const [c, w, D] of BLEEDS)
        for (let i = 0; i < (lod ? 5 : 10) * Math.max(0.7, w * 1.6); i++) {
          const u = c + (W() + W() - 1) * w;
          if (Math.abs(u) > half - 0.14) continue;
          let L = D * (0.6 + W() * 0.7);
          if (Math.abs(u - lu0) < hw0 + 0.1) L = Math.min(L, t0 - (hy + hh + 0.03));
          const de = Math.abs(u - eu);
          if (de < er) L = Math.min(L, t0 - (ev + Math.sqrt(er * er - de * de)) + 0.02);
          if (Math.abs(u) < doorW / 2 + 0.2) L = Math.min(L, 0.2);
          L = Math.min(L, t0 - fy - LB - 0.05);
          X.wrun(g, u, t0, L, 0.07 + W() * 0.12, 0.004, RUSTC, tint(u, t0 - L, OCHRE), W, {
            drift: -side * 0.03,
            k: 1.1,
            n: lod ? 6 : 10,
          });
        }
      //
      S(g, K.PWOOD, MELT, 0.3);
      for (const e of [-1, 1])
        for (let i = 0; i < (lod ? 7 : 14); i++) {
          const u = e * (half - 0.25 - W() * 2.2),
            v = Math.min(fy + 0.45 + W() * 0.4, 1.95);
          if (Math.hypot(u - eu, v - ev) < er + 0.05) continue;
          X.wrun(g, u, v, v - fy - LB, 0.06 + W() * 0.1, 0.0045, mixc(MELT, OCHRE, 0.5), MELT, W, { n: 5 });
        }
    }
  });
  //
  B.bothEnds(g, x0, x1, (dir) => {
    //
    const EC = dir > 0 ? shade(ENDC, 1.12) : ENDC,
      eu = dir > 0 ? 0.22 : -0.16;
    const EB = [
      [-0.95, 0.3, 1.1, 0.9],
      [0.15, 0.35, 0.55, 0.85],
      [1.05, 0.28, 1.0, 0.9],
    ];
    const eb = X.bleed(EB, eave - FR, 21 + dir);
    const et = (u, v, c) => {
      const n = fbm(u, v, 3);
      let k = shade(c, 0.97 + 0.06 * n);
      k = mixc(k, [0.4, 0.27, 0.18], eb(u, v) * 0.6);
      return mixc(k, MELT, sstep(fy + 0.7, fy + 0.1, v + (n - 0.5) * 0.4) * 0.4);
    };
    B.boards(g, -hw, fy - 0.06, hw, eave, [], {
      dir: 'h',
      bw: 0.15,
      col: EC,
      wear: 0.4,
      vary: 0.05,
      seed: dir + 40,
      tint: et,
      segs: [12, 10, 1][lod],
      tol: lod ? 0.03 : 0.02,
      gap: lod ? 4 : 3,
      fine: true,
      far: 0.5,
    });
    B.gableFill(g, hw, R, shade(EC, 0.97));
    S(g, K.PWOOD, OXIDE, 0.5);
    for (const s of [-1, 1]) trim(g, s > 0 ? hw - 0.12 : -hw, fy - 0.06, s > 0 ? hw : -hw + 0.12, eave, 0, 0.025);
    trim(g, -hw + 0.12, fy - 0.06, hw - 0.12, fy + LB, 0, 0.025);
    trim(g, -hw + 0.12, eave - FR, hw - 0.12, eave, 0, 0.025);
    for (const v of [fy + 0.45, fy + 0.95]) trim(g, -hw + 0.12, v, hw - 0.12, v + 0.1, 0, 0.05);
    //
    if (lod < 2) {
      for (const s of [-1, 1]) {
        B.bar(g, [s * 1.25, fy + 0.2, 0.03], [s * 0.65, fy + 0.47, 0.03], 0.1, 0.04);
        B.bar(g, [s * 1.2, fy + 0.58, 0.03], [s * 0.15, fy + 0.95, 0.03], 0.11, 0.04);
      }
      trim(g, -0.06, fy + 0.15, 0.06, fy + 1.05, 0, 0.06);
      iron(g, B.BLACK, 0.6);
      for (const u of [-0.68, 1.12]) {
        keep(g, () => rod(g, [u, fy - 0.1, 0.07], [u, eave - 0.1, 0.07], 0.014, 5));
        for (const v of [fy + 0.08, eave - 0.2]) {
          wbox(g, u - 0.06, v - 0.06, u + 0.06, v + 0.06, 0, 0.09, 0.008);
          B.nut(g, [u, v, 0.09], [0, 0, 1], 0.025, false);
        }
      }
      for (const s of [-1, 1])
        for (const v of [fy + 0.51, fy + 1.01, eave - 0.06])
          B.plate(
            g,
            Math.min(s * hw, s * (hw - 0.35)),
            v - 0.04,
            Math.max(s * hw, s * (hw - 0.35)),
            v + 0.04,
            0.05,
            0.062,
            0.003,
          );
      //
      const W = rng(dir + 500);
      S(g, K.PWOOD, BLEED, 0.3);
      for (const [c, w, D] of EB)
        for (let i = 0; i < (lod ? 4 : 8); i++) {
          const u = c + (W() + W() - 1) * w;
          let L = D * (0.6 + W() * 0.6);
          X.wrun(
            g,
            u,
            eave - FR,
            Math.max(0.06, L),
            0.06 + W() * 0.1,
            0.004,
            [0.42, 0.27, 0.17],
            et(u, eave - FR - L, EC),
            W,
            { k: 1.1, n: lod ? 5 : 8 },
          );
        }
    }
    iron(g, B.BLACK, 0.5);
    B.ladder(g, -hw + 0.42, fy + 0.05, eave + 0.05, 0.46, 0.4, 0.09);
    for (let i = 0; i < 2; i++) B.grabI(g, hw - 0.7, fy + 0.3 + i * 0.45, hw - 0.25, fy + 0.3 + i * 0.45, 0.09);
    wdecal(g, dc, eu, 2.95, 0.8, 0.4, 'hbEnd', [0.7, 0.66, 0.58], off + 0.004);
    if (dir < 0) {
      S(g, K.WOOD, B.GREYWOOD, 0.6);
      wbox(g, 0.36, eave - 0.62, 1.1, eave - 0.57, 0, 0.28);
      iron(g);
      for (const u of [0.44, 1.02])
        g.beam([u, eave - 0.62, 0.25], [u, eave - 0.95, 0.02], 0.03, 0.015, 0, { up: [1, 0, 0] });
      if (lod < 2) {
        rod(g, [-0.58, eave - 0.2, 0.1], [-0.58, fy + 0.2, 0.1], 0.012, 5);
        wbox(g, -0.64, eave - 0.3, -0.52, eave - 0.1, 0, 0.14);
      }
    }
  });
  B.brake(g, x1 - 0.16, fy - 0.4, eave + 0.45, 0.5);
  if (lod < 2)
    for (const y of [fy + 0.4, fy + 1.4, eave - 0.6]) bx(g, x1 - 0.18, y - 0.02, 0.48, x1, y + 0.02, 0.52, 0);
  //
  const hatches = [];
  for (const e of [1, -1])
    for (const s of [1, -1]) {
      const hx = e > 0 ? x0 - 1.6 : x1 + 1.6;
      hatches.push({ x: hx, s, e, open: e > 0 && s > 0 ? -0.42 : e < 0 && s < 0 ? -0.28 : 0 });
    }
  const HL = 0.58,
    HZ0 = 0.46,
    HZ1 = 1.2;
  const nearH = (x, z) =>
    Math.max(
      ...hatches.map(
        (h) =>
          sstep(1.3, 0.3, Math.hypot((x - h.x) * 0.8, (z - h.s * 0.9) * 1.2)) *
          (Math.abs(z) > 0.4 && Math.sign(z) === h.s ? 1 : 0.3),
      ),
    );
  X.sheetRoof(g, x0 + 0.06, x1 - 0.06, R, {
    col: ROOFC,
    capCol: [0.31, 0.22, 0.18],
    fascia: OXIDE,
    th: 0.05,
    pitch: 0.7,
    cap: 0.06,
    capW: 0.045,
    seed: 12,
    nz: [8, 5],
    patch: 0.04,
    rust: 0.04,
    vary: 0.16,
    repairs: 3,
    patchCol: [0.36, 0.3, 0.27],
    holes: hatches
      .filter((h) => h.open)
      .map((h) => [h.x - HL, h.x + HL, Math.min(h.s * HZ0, h.s * HZ1), Math.max(h.s * HZ0, h.s * HZ1)]),
    tint: (x, z, c) => {
      let k = shade(c, 1 - 0.25 * sstep(0.9, 0.3, Math.abs(z)));
      k = mixc(k, [0.14, 0.12, 0.11], 0.5 * sstep(x1, x0, x) * (0.5 + fbm(x * 0.4, z * 1.5, 8)));
      return mixc(k, [0.13, 0.1, 0.09], nearH(x, z) * 0.6);
    },
  });
  const Q = rng(91);
  //
  if (lod < 2) {
    S(g, K.PAINT, shade(ROOFC, 0.8), 0.7);
    B.extrudeX(
      g,
      [
        [-0.2, R.y(0.2) - 0.01],
        [-0.18, R.y(0.18) + 0.03],
        [0, R.ridge + 0.05],
        [0.18, R.y(0.18) + 0.03],
        [0.2, R.y(0.2) - 0.01],
      ],
      x1 - 0.06,
      x0 + 0.06,
      0,
    );
    for (const s of [1, -1])
      bx(g, x1 - 0.06, eave - 0.02, s * R.W - 0.02, x0 + 0.06, eave + 0.02, s * R.W + 0.02, 0.004);
  }
  //
  for (const h of hatches) {
    const e = -h.e,
      px = h.x + e * (HL + 0.55);
    if (lod === 2) {
      S(g, K.WOOD, B.GREYWOOD, 0.6);
      g.beam([px, R.y(0.35) + 0.1, h.s * 0.35], [px, R.y(1.35) + 0.1, h.s * 1.35], 0.6, 0.04, 0);
      continue;
    }
    for (let i = 0; i < 3; i++) {
      const xx = px + (i - 1) * 0.2;
      S(g, K.WOOD, i === 1 && h.e > 0 ? mixc(B.GREYWOOD, B.FRESH, 0.5) : shade(B.GREYWOOD, 0.85 + Q() * 0.25), 0.6);
      g.beam([xx, R.y(0.32) + 0.11, h.s * 0.32], [xx, R.y(1.36) + 0.11, h.s * 1.36], 0.17, 0.04, 0.006);
    }
    S(g, K.WOOD, B.OLDWOOD, 0.6);
    for (const z of [0.5, 0.85, 1.2])
      bx(
        g,
        px - 0.3,
        R.y(z) - 0.03,
        h.s * z - 0.035,
        px + 0.3,
        R.y(z) + 0.095,
        h.s * z + 0.035,
        0.004,
        lod ? { skip: '-y+y' } : undefined,
      );
    //
    S(g, K.GLOSS, [0.14, 0.12, 0.11], 0.2);
    for (let i = 0; i < (lod ? 4 : 9); i++)
      X.rrun(
        g,
        R,
        h.x + (Q() - 0.5) * 1.2,
        h.s * (HZ1 + 0.05),
        0.3,
        0.06 + Q() * 0.1,
        [0.12, 0.1, 0.1],
        [0.2, 0.14, 0.12],
        Q,
        { n: 4, h: 0.01 },
      );
  }
  B.walk(g, x1 - 0.14, x0 + 0.14, R.ridge + 0.1, 0, 0.62, 3, {
    drop: 0.2,
    pitch: 1.0,
    seed: 8,
    th: 0.045,
    fresh: 0.12,
  });
  if (lod === 0) {
    iron(g);
    for (let x = x1 + 0.1; x < x0; x += 1.04)
      for (const z of [-0.2, 0, 0.2]) B.nut(g, [x, R.ridge + 0.148, z], [0, 1, 0], 0.014);
  }
  //
  for (const [x, s] of [
    [x0 - 0.45, 1],
    [x1 + 0.45, -1],
  ]) {
    if (lod === 2) {
      S(g, K.WOOD, B.GREYWOOD, 0.6);
      g.beam([x, R.ridge + 0.12, s * 0.3], [x, eave + 0.14, s * hw], 0.55, 0.04, 0);
      continue;
    }
    for (let i = 0; i < 3; i++) {
      S(g, K.WOOD, shade(B.GREYWOOD, 0.9 + i * 0.07), 0.6);
      const xx = x - 0.2 + i * 0.2;
      g.beam([xx, R.ridge + 0.12, s * 0.3], [xx, eave + 0.14, s * (hw + 0.02)], 0.17, 0.04, 0.005);
    }
    for (const t of [0.3, 0.6, 0.88]) {
      const z = lerp(0.3, hw, t),
        y = lerp(R.ridge + 0.1, eave + 0.12, t);
      S(g, K.WOOD, B.OLDWOOD, 0.6);
      bx(g, x - 0.28, R.y(z) - 0.03, s * z - 0.03, x + 0.28, y, s * z + 0.03, 0, lod ? { skip: '-y+y' } : undefined);
    }
  }
  for (const h of hatches) hatch(g, lod, R, h, HL, HZ0, HZ1);
  //
  if (lod < 2)
    for (const s of [1, -1]) {
      iron(g, B.RUSTY, 0.7);
      const a = cx + 1.2 * s,
        b = cx + 2.4 * s,
        z = s * (hw - 0.04);
      X.swing(g, [a, fy - 0.25, z], 3, 0.3 + s * 0.2, () =>
        X.heavyChain(g, B.sagPath([a, fy - 0.25, z], [b, fy - 0.25, z], 0.28, 8), 0.1, 0.015),
      );
    }
  //
  for (const e of [1, -1])
    for (const s of [1, -1]) {
      const x = e > 0 ? x0 - 3.3 : x1 + 3.3,
        z = s * 1.2;
      iron(g, B.RUSTY, 0.8);
      B.latheAt(
        g,
        [x, fy - 0.55, z],
        [
          [0.04, 0],
          [0.045, 0.15, 1],
          [0.11, 0.25],
          [0.12, 0.3, 1],
          [0, 0.3],
        ],
        10,
      );
      if (lod < 2) {
        g.pipe(
          [
            [x, fy - 0.53, z],
            [x, fy - 0.62, z],
            [x, fy - 0.64, z + s * 0.2],
          ],
          0.035,
          0.05,
          6,
        );
        bx(g, x - 0.03, fy - 0.3, z - 0.03, x + 0.03, fy - 0.26, s * (hw - 0.05), 0);
        //
        const hx = x + 0.02,
          hz = z + s * 0.2,
          hy = fy - 0.64;
        X.swing(g, [hx, hy, hz], 3, 0.5 + e * 0.2 + s * 0.1, () => {
          keep(g, () => rod(g, [hx, hy, hz], [hx, hy - 0.12, hz], 0.01, 4));
          B.latheAt(
            g,
            [hx, hy - 0.2, hz],
            [
              [0, 0],
              [0.07, 0.02],
              [0.09, 0.09, 1],
              [0, 0.06],
            ],
            8,
          );
        });
      }
    }
  B.gear(g, sp, 'cast');
}

function doors(g, lod, dc, Q) {
  const a = -doorW / 2,
    b = doorW / 2,
    v0 = fy,
    v1 = fy + doorH;
  S(g, K.RUBBER, [0.08, 0.07, 0.06], 0.5, 0.4);
  wpanel(g, a, v0, b, v1, -0.04);
  //
  S(g, K.PWOOD, OXIDE, 0.5);
  trim(g, a - 0.09, v0, a, v1 + 0.09, 0, 0.045);
  trim(g, b, v0, b + 0.09, v1 + 0.09, 0, 0.045);
  trim(g, a, v1, b, v1 + 0.09, 0, 0.045);
  if (lod < 2) {
    S(g, K.PAINT, shade(OXIDE, 0.8), 0.7);
    B.extrudeX(
      g,
      [
        [0, v1 + 0.16],
        [0.1, v1 + 0.11],
        [0.1, v1 + 0.085],
        [0, v1 + 0.09],
      ],
      a - 0.16,
      b + 0.16,
      0,
    );
  }
  const fw = 0.035;
  for (const s of [-1, 1]) {
    const u0 = s < 0 ? a + 0.015 : 0.015,
      u1 = s < 0 ? -0.015 : b - 0.015;
    S(g, K.PWOOD, shade(OCHRE, 0.8), 0.6);
    wbox(g, u0, v0 + 0.01, u1, v1 - 0.015, -0.04, fw - 0.005, 0, { grain: 1 });
    B.boards(g, u0, v0 + 0.01, u1, v1 - 0.015, [], {
      bw: 0.09,
      col: shade(OCHRE, 0.97),
      wear: 0.3,
      seed: 50 + s,
      w: fw,
      segs: 5,
      tint: (u, v, c) => mixc(mixc(c, GRIME, sstep(fy + 0.6, fy, v) * 0.5), MELT, sstep(0.4, 0.1, Math.abs(u)) * 0.15),
    });
    //
    if (lod < 2) {
      S(g, K.PWOOD, shade(OCHRE, 0.92), 0.35);
      const e = 0.09;
      trim(g, u0, v0 + 0.01, u0 + e, v1 - 0.015, fw, fw + 0.012);
      trim(g, u1 - e, v0 + 0.01, u1, v1 - 0.015, fw, fw + 0.012);
      for (const v of [v0 + 0.01, v0 + 0.98, v1 - 0.13]) trim(g, u0 + e, v, u1 - e, v + 0.11, fw, fw + 0.012);
    }
    //
    S(g, K.PAINT, OXIDE, 0.6);
    trim(g, u0, v0 + 0.01, u1, v0 + 0.2, fw, fw + 0.018, 0.004);
    iron(g, B.IRON, 0.6);
    if (lod === 0)
      for (let i = 0; i < 6; i++)
        B.rivet(g, [lerp(u0 + 0.06, u1 - 0.06, i / 5), v0 + 0.1, fw + 0.018], [0, 0, 1], 0.012);
    //
    const hu = s * (doorW / 2 + 0.03);
    for (const h of HINGES) {
      const v = v0 + h,
        tip = hu - s * 0.56;
      if (lod === 2) {
        wpanel(g, Math.min(hu, tip), v - 0.05, Math.max(hu, tip), v + 0.05, fw + 0.02);
        continue;
      }
      if (lod)
        polyW(
          g,
          [
            [hu, v - 0.075],
            [hu - s * 0.12, v - 0.05],
            [tip + s * 0.08, v - 0.03],
            [tip + s * 0.04, v - 0.05],
            [tip - s * 0.04, v],
            [tip + s * 0.04, v + 0.05],
            [tip + s * 0.08, v + 0.03],
            [hu - s * 0.12, v + 0.05],
            [hu, v + 0.075],
          ],
          fw + 0.032,
          (p) => [p[0], p[1]],
        );
      else
        B.wext(
          g,
          [
            [hu, v - 0.075],
            [hu - s * 0.12, v - 0.05],
            [tip + s * 0.08, v - 0.03],
            [tip + s * 0.04, v - 0.05],
            [tip - s * 0.04, v],
            [tip + s * 0.04, v + 0.05],
            [tip + s * 0.08, v + 0.03],
            [hu - s * 0.12, v + 0.05],
            [hu, v + 0.075],
          ],
          fw + 0.01,
          fw + 0.032,
          0.005,
        );
      B.wext(
        g,
        [
          [hu, v - 0.1],
          [hu + s * 0.22, v - 0.06],
          [hu + s * 0.22, v + 0.06],
          [hu, v + 0.1],
        ],
        0,
        0.06,
        0.006,
      );
      B.cylY(g, v - 0.11, v + 0.11, hu, 0.07, 0.032, 8);
      if (lod === 0) {
        B.latheAt(
          g,
          [hu, v + 0.11, 0.07],
          [
            [0.04, 0],
            [0.04, 0.015],
            [0.02, 0.04],
            [0, 0.045],
          ],
          8,
        );
        B.cylY(g, v - 0.14, v - 0.11, hu, 0.07, 0.018, 6);
        for (let i = 1; i < 5; i++) B.nut(g, [hu - s * i * 0.11, v, fw + 0.032], [0, 0, 1], 0.015);
        for (const k of [-1, 1]) B.nut(g, [hu + s * 0.17, v + k * 0.035, 0.06], [0, 0, 1], 0.014);
      }
    }
  }
  //
  iron(g, B.BLACK, 0.55);
  const lw = fw + 0.045;
  for (const s of [-1, 1]) {
    const u = s * 0.12;
    keep(g, () => rod(g, [u, v0 - 0.1, lw], [u, v1 + 0.1, lw], lod === 2 ? 0.035 : 0.026, 8, lod !== 1));
    if (lod < 2) {
      for (const v of [v0 + 0.4, v0 + 1.2, v1 - 0.3]) {
        B.plate(g, u - 0.08, v - 0.05, u + 0.08, v + 0.05, fw, fw + 0.025, 0.005);
        wbox(g, u - 0.045, v - 0.04, u + 0.045, v + 0.04, fw, lw + 0.04, 0.01);
        if (!lod) for (const k of [-1, 1]) B.nut(g, [u + k * 0.062, v, fw + 0.025], [0, 0, 1], 0.01);
      }
      for (const [v, k] of [
        [v0 - 0.08, -1],
        [v1 + 0.07, 1],
      ]) {
        wbox(g, u - 0.09, v - 0.05, u + 0.09, v + 0.05, 0, lw + 0.04, 0.01);
        g.with(xfMul(xfT(u, v - k * 0.1, lw), xfRY(s * 0.5)), () => bx(g, -0.04, -0.03, -0.04, 0.1, 0.03, 0.04, 0.008));
      }
    }
    //
    const lv = v0 + 0.6 + (s > 0 ? 0 : 0.06),
      le = s * 0.62;
    g.beam([u, lv, lw + 0.02], [le, lv - 0.04, lw + 0.02], 0.055, 0.025, 0.006, { up: [0, 0, 1] });
    if (lod < 2) {
      B.cylY(g, lv - 0.07, lv + 0.07, u, lw, 0.045, 8);
      B.plate(g, le - 0.06, lv - 0.16, le + 0.04, lv + 0.1, fw, fw + 0.03, 0.006);
      wbox(g, le - 0.04, lv - 0.12, le + 0.02, lv + 0.04, fw, lw + 0.05, 0.006);
      wbox(g, le - 0.04, lv + 0.0, le + 0.02, lv + 0.05, fw, lw + 0.05, 0.006);
    }
  }
  if (lod < 2) {
    //
    S(g, K.METAL, B.BRASS, 0.5);
    wbox(g, 0.57, v0 + 0.38, 0.65, v0 + 0.46, lw + 0.03, lw + 0.05, 0.008);
    g.tube(
      [
        [0.59, v0 + 0.46, lw + 0.045],
        [0.59, v0 + 0.5, lw + 0.045],
        [0.63, v0 + 0.5, lw + 0.045],
        [0.63, v0 + 0.46, lw + 0.045],
      ],
      0.008,
      4,
    );
    S(g, K.PAINT, [0.5, 0.25, 0.18], 0.3);
    X.swing(g, [-0.6, v0 + 0.56, lw + 0.05], 4, 0.3, () => {
      rod(g, [-0.6, v0 + 0.56, lw + 0.05], [-0.6, v0 + 0.44, lw + 0.05], 0.006, 3);
      bx(g, -0.64, v0 + 0.32, lw + 0.045, -0.56, v0 + 0.44, lw + 0.05, 0);
    });
    //
    iron(g, B.RUSTY);
    for (const s of [-1, 1]) {
      wbox(g, s * 1.02 - 0.04, v0 + 1.52, s * 1.02 + 0.04, v0 + 1.6, 0, 0.05, 0.005);
    }
    //
    S(g, K.GLOSS, MELT, 0.3);
    for (let i = 0; i < 5; i++) {
      const u = (i % 2 ? 1 : -1) * (0.22 + Q() * 0.4),
        v = v0 + HINGES[i % 4] - 0.04;
      X.wrun(g, u, v, 0.15 + Q() * 0.25, 0.03, fw + 0.004, i % 3 ? MELT : RUSTC, shade(OCHRE, 0.85), Q, { n: 4 });
    }
  }
  //
  iron(g, B.RUSTY, 0.8);
  bx(g, a - 0.14, v0 - 0.13, 0, b + 0.14, v0, 0.07, 0.008);
  if (lod < 2) wdecal(g, dc, 0.45, v0 + 1.52, 0.42, 0.09, 'hbDoor', [0.1, 0.08, 0.07], fw + 0.016);
}

//
function emblem(g, lod, dc, u, v, r, w, off) {
  const n = [40, 28, 14][lod],
    k = r / 256;
  const P = (x, y) => [u + (x - 256) * k, v + (256 - y) * k];
  const RING = [0.16, 0.27, 0.21],
    PALE = [0.8, 0.75, 0.63];
  S(g, K.PWOOD, RING, 0.4);
  disc(g, u, v, r * 0.99, w, n);
  S(g, K.PWOOD, PALE, 0.4);
  disc(g, u, v, 180 * k, w + 0.002, n);
  if (lod === 2) {
    //
    S(g, K.PWOOD, [0.36, 0.38, 0.38], 0.4);
    polyW(g, [P(90, 330), P(232, 130), P(422, 330)], w + 0.006);
    const [ax, ay] = P(256, 330);
    S(g, K.PWOOD, [0.5, 0.2, 0.13], 0.4);
    disc(g, ax, ay, 88 * k, w + 0.01, 10);
    return;
  }
  const d = 2 * r,
    o = w + off,
    st = lod ? 0.006 : 0.003;
  wdecal(g, dc, u, v, d, d, 'hbEmRing', PALE, o);
  wdecal(g, dc, u, v, d, d, 'hbEmMtn', [0.4, 0.47, 0.52], o + st);
  wdecal(g, dc, u, v, d, d, 'hbEmApple', [0.66, 0.2, 0.12], o + st * 2);
}

function hatch(g, lod, R, h, HL, Z0, Z1) {
  const zc = (Z0 + Z1) / 2,
    D = (Z1 - Z0) / 2,
    slope = Math.atan2(R.y(Z0) - R.y(Z1), Z1 - Z0);
  //
  g.push(xfMul(xfT(h.x, R.y(zc), h.s * zc), xfMul(xfRY(h.s > 0 ? 0 : PI), xfRX(slope))));
  const ch = 0.16,
    t = 0.06;
  S(g, K.PWOOD, shade(OXIDE, 0.9), 0.7);
  if (lod === 2) bx(g, -HL - t, -0.05, -D - t, HL + t, ch, D + t, 0, { skip: '-y' });
  else {
    if (lod && !h.open) bx(g, -HL - t, -0.06, -D - t, HL + t, ch, D + t, 0, { skip: '-y+y', grain: 0 });
    else {
      bx(g, -HL - t, -0.06, -D - t, HL + t, ch, -D, 0.008);
      bx(g, -HL - t, -0.06, D, HL + t, ch, D + t, 0.008);
      bx(g, -HL - t, -0.06, -D, -HL, ch, D, 0.008);
      bx(g, HL, -0.06, -D, HL + t, ch, D, 0.008);
    }
    //
    S(g, K.PAINT, [0.3, 0.27, 0.25], 0.8);
    const f = 0.14,
      A = HL + t,
      Bz = D + t;
    qh(g, [-A, 0.07, Bz], [A, 0.07, Bz], [A + f, 0.01, Bz + f], [-A - f, 0.01, Bz + f], [0, 1, 1]);
    qh(g, [-A, 0.07, -Bz], [A, 0.07, -Bz], [A + f, 0.01, -Bz - f], [-A - f, 0.01, -Bz - f], [0, 1, -1]);
    for (const k of [-1, 1])
      qh(
        g,
        [k * A, 0.07, -Bz],
        [k * A, 0.07, Bz],
        [k * (A + f), 0.01, Bz + f],
        [k * (A + f), 0.01, -Bz - f],
        [k, 1, 0],
      );
    iron(g, B.RUSTY);
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        bx(
          g,
          i * A - 0.05,
          0.02,
          j * Bz - 0.05,
          i * A + 0.05,
          ch - 0.01,
          j * Bz + 0.05,
          0.005,
          lod ? { skip: '-y+y' + (i > 0 ? '-x' : '+x') + (j > 0 ? '-z' : '+z') } : undefined,
        );
  }
  if (h.open) {
    if (lod === 2) {
      S(g, K.RUBBER, [0.1, 0.1, 0.1]);
      g.face([-HL, ch + 0.005, -D], [HL, ch + 0.005, -D], [HL, ch + 0.005, D], [-HL, ch + 0.005, D], [0, 1, 0]);
    } else {
      S(g, K.WOOD, [0.3, 0.27, 0.24], 0.7, 0.5);
      const dp = -0.7;
      qh(g, [-HL, ch, -D], [HL, ch, -D], [HL, dp, -D], [-HL, dp, -D], [0, 0, 1]);
      qh(g, [-HL, ch, D], [HL, ch, D], [HL, dp, D], [-HL, dp, -D], [0, 0, -1]);
      qh(g, [-HL, ch, -D], [-HL, ch, D], [-HL, dp, D], [-HL, dp, -D], [1, 0, 0]);
      qh(g, [HL, ch, -D], [HL, ch, D], [HL, dp, D], [HL, dp, -D], [-1, 0, 0]);
      iron(g, B.RUSTY);
      for (let i = 0; i < 6; i++) {
        const x = lerp(-HL + 0.1, HL - 0.1, i / 5);
        bx(g, x - 0.015, dp, -D, x + 0.015, dp + 0.2, D, 0, { skip: '-y-z+z' });
      }
      const Q = rng(77 + h.s);
      for (let i = 0; i < 8; i++) {
        S(g, K.GLOSS, shade([0.62, 0.7, 0.72], 0.85 + Q() * 0.2), 0.05, 0.75);
        const x = -0.38 + (i % 3) * 0.38 + (i > 5 ? 0.2 : 0),
          z = i % 2 ? 0.17 : -0.17;
        g.with(
          xfMul(xfT(x, -0.36 + (i > 5 ? 0.24 : Q() * 0.1), z), xfMul(xfRY(Q() - 0.5), xfRX((Q() - 0.5) * 0.5))),
          () => g.box([0, 0, 0], [0.34, 0.26, 0.28], 0.04, lod ? { skip: '-y' } : undefined),
        );
      }
    }
  }
  //
  const ang = h.open;
  g.push(xfMul(xfT(0, ch, -D - t), xfRX(ang)));
  const LL = 2 * D + 2 * t + 0.04,
    W = HL + t + 0.04;
  S(g, K.PAINT, [0.36, 0.22, 0.17], 0.55);
  bx(g, -W, 0, -0.01, W, 0.07, LL, 0.015, lod === 1 && !h.open ? { grain: 0, skip: '-y' } : { grain: 0 });
  if (lod < 2) {
    //
    S(g, K.PAINT, [0.4, 0.27, 0.21], 0.55);
    bx(g, -W + 0.08, 0.07, 0.08, W - 0.08, 0.1, LL - 0.08, 0.02, lod ? { skip: '-y' } : undefined);
    for (const x of [-0.2, 0, 0.2])
      bx(g, x - 0.025, 0.1, 0.14, x + 0.025, 0.125, LL - 0.24, 0.008, lod ? { skip: '-y-z+z' } : undefined);
    S(g, K.PAINT, [0.3, 0.2, 0.16], 0.8);
    bx(g, -W - 0.005, -0.03, LL - 0.02, W + 0.005, 0.02, LL + 0.01, 0);
  }
  if (h.open) {
    S(g, K.WOOD, [0.55, 0.48, 0.4], 0.5);
    bx(g, -HL + 0.03, -0.1, t + 0.03, HL - 0.03, 0, LL - t - 0.07, 0.012);
    if (lod < 2) {
      S(g, K.WOOD, [0.45, 0.39, 0.32], 0.5);
      for (const x of [-0.3, 0.3]) bx(g, x - 0.04, -0.13, t + 0.05, x + 0.04, -0.1, LL - t - 0.1, 0.005);
    }
  }
  iron(g, B.IRON, 0.65);
  if (lod < 2) {
    for (const x of [-0.42, 0.42]) {
      bx(g, x - 0.04, 0.07, -0.02, x + 0.04, 0.115, LL * 0.72, 0.005, lod ? { skip: '-y' } : undefined);
      B.cylX(g, x - 0.07, x + 0.07, 0.03, -0.04, 0.032, 8);
      if (!lod) for (let i = 0; i < 4; i++) B.nut(g, [x, 0.115, 0.12 + i * 0.15], [0, 1, 0], 0.015);
    }
    //
    keep(g, () => {
      rod(g, [-W - 0.1, 0.14, LL - 0.14], [W + 0.14, 0.14, LL - 0.14], 0.022, 6, !lod);
      g.beam([W + 0.14, 0.14, LL - 0.14], [W + 0.16, 0.2, LL - 0.62], 0.045, 0.025, 0.005);
    });
    for (const x of [-0.45, 0, 0.45])
      bx(g, x - 0.04, 0.07, LL - 0.19, x + 0.04, 0.17, LL - 0.09, 0.006, lod ? { skip: '-y' } : undefined);
    for (const x of [-0.3, 0.3]) bx(g, x - 0.03, -0.06, LL - 0.02, x + 0.03, 0.15, LL + 0.04, 0.005);
    B.cylX(g, W + 0.13, W + 0.19, 0.2, LL - 0.62, 0.03, 6);
    //
    g.pipe(
      [
        [-0.15, 0.1, LL - 0.3],
        [-0.15, 0.18, LL - 0.3],
        [0.15, 0.18, LL - 0.3],
        [0.15, 0.1, LL - 0.3],
      ],
      0.014,
      0.03,
      5,
    );
  }
  g.pop();
  iron(g, B.RUSTY, 0.7);
  if (h.open) {
    //
    const pz = -D - t + Math.cos(ang) * LL * 0.8,
      py = ch - Math.sin(ang) * LL * 0.8;
    for (const x of [-W - 0.03, W + 0.03])
      keep(g, () => {
        g.beam([x, 0.04, D - 0.05], [x, py + 0.08, pz + 0.06], 0.05, 0.03, 0.005, { up: [1, 0, 0] });
        if (lod < 2) {
          bx(g, x - 0.04, -0.02, D - 0.12, x + 0.04, 0.1, D + 0.02, 0.005);
          B.cylX(g, x - 0.06, x + 0.06, py, pz, 0.025, 6);
        }
      });
    if (lod < 2)
      X.swing(g, [-0.2, py, pz], 3, 0.4 + h.s * 0.1, () =>
        X.heavyChain(g, B.sagPath([-0.2, ch, D + t], [-0.2, py - 0.05, pz], 0.14, 6), 0.08, 0.012),
      );
  } else if (lod < 2) {
    bx(g, W + 0.08, -0.03, -0.25, W + 0.22, 0.12, -0.05, 0.008);
    bx(g, W + 0.12, 0.1, -0.2, W + 0.2, 0.38, -0.12, 0.006);
    for (const x of [-0.3, 0.3]) bx(g, x - 0.06, 0.02, D + t, x + 0.06, 0.12, D + t + 0.08, 0.006);
  }
  //
  if (lod < 2) {
    iron(g);
    keep(g, () =>
      g.pipe(
        [
          [-0.3, 0, D + 0.2],
          [-0.3, 0.1, D + 0.2],
          [0.3, 0.1, D + 0.2],
          [0.3, 0, D + 0.2],
        ],
        0.016,
        0.04,
        5,
      ),
    );
  }
  g.pop();
}

const runs = [];
for (const s of [1, -1]) {
  const X_ = (u) => -6.5 + s * u;
  for (const e of [-1, 1])
    for (const h of HINGES) runs.push([X_(e * (doorW / 2 + 0.16)), fy + h - 0.1, s * hw, 0.15, 0.4, 's', 0.5]);
  runs.push([X_(0), fy - 0.12, s * hw, 1.6, 0.5, 'g', 1.0], [X_(0), fy + 0.4, s * hw, 1.2, 0.4, 'g', 0.5]);
  //
  for (const [u, w, D, k] of BLEEDS)
    runs.push([X_(u), eave - FR, s * hw, w * 1.8, D < 1 ? 0.35 : D * 1.1, 's', 0.75 * k]);
  //
  for (const e of [-1, 1]) {
    runs.push(
      [X_(e * 4.9), fy + 0.4, s * hw, 2.2, 0.7, 'g', 0.7],
      [X_(e * 4.9), fy - 0.05, s * hw, 2.6, 0.8, 'g', 1.0],
      [X_(e * 2.84), fy - 0.1, s * hw, 0.6, 0.6, 's', 1.0],
    );
  }
  runs.push([X_(5.69), eave - 0.3, s * hw, 0.4, 1.6, 'g', 0.5], [X_(-5.66), fy + 0.85, s * hw, 0.4, 0.6, 's', 0.7]);
}
for (const x of [-0.36, -12.64])
  for (const z of [-0.4, 0.4]) runs.push([x, eave - FR, z, 0.5, 0.4, 's', 0.4], [x, fy + 0.4, z, 1.0, 0.6, 'g', 0.6]);
export const car = {
  kind: 'reefer',
  runs,
  weather: 0.45,
  height: 4.3,
  halfW: 1.55,
  eave,
  params: [0.29, 0.2, 0.25, 0.2, 0, 1, 0],
  build: B.lighter(build, [{ bev: 0.0075, xbev: 0.0055, k: 0.9, bend: 3 }, {}]),
};
