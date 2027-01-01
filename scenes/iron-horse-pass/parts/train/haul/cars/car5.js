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
  qh,
  sstep,
  fbm,
  vn,
  setc,
  keep,
  pdecal,
} = B;

//
const BODY = [0.15, 0.29, 0.31],
  ACC = [0.34, 0.2, 0.15],
  INK = [0.8, 0.77, 0.69],
  OIL = [0.03, 0.028, 0.026],
  FRAME = [0.17, 0.16, 0.15],
  CROWN = [0.29, 0.39, 0.4],
  FLANK = [0.18, 0.32, 0.34],
  BELLY = [0.17, 0.15, 0.13];
const deck = 1.22,
  R = 1.08,
  cy = deck + 0.13 + R,
  hw = 1.4;
const HALF = 5.0,
  NC = 6,
  CL = (2 * HALF) / NC,
  DR = 0.8,
  DY1 = cy + R + 0.46;

function build(g, lod, dc, sp) {
  B.resetSeed(51);
  const L = sp.length,
    x0 = -0.36,
    x1 = -(L - 0.36),
    cx = (x0 + x1) / 2;
  const tF = -sp.truckF,
    tR = -sp.truckR;
  g.setBone(0);
  B.old(g, () => {
    B.steelUnderframe(g, x0, x1, {
      hw,
      top: deck - 0.04,
      depth: 0.28,
      truck: [tF, tR],
      kind: 'cast',
      wheelR: sp.wheelR,
      needles: [cx + 2.2, cx - 2.2],
      fishbelly: 0.16,
    });
    B.airBrake(g, cx - 2.0, deck - 0.2, { z: 0.8, span: 2.6, hw });
    B.trainLine(g, x0, x1, deck - 0.3, -0.4);
    B.endGear(g, sp, x0, x1, { hw, leverY: deck - 0.12 });
  });
  const half = HALF,
    xa = cx - half,
    xb = cx + half,
    dish = 0.45;
  const cl = CL; //
  const courseR = (i) => R + (i % 2 ? 0.016 : 0);
  const rAt = (x) => courseR(Math.max(0, Math.min(NC - 1, Math.floor((x - xa) / cl))));
  const P = (x, a, r) => [x, cy + Math.sin(a) * r, Math.cos(a) * r]; //
  //
  const paint = (x, a, c, i) => {
    const n = fbm(x * 0.6, a * 1.1, 4),
      up = Math.sin(a),
      dx = x - cx;
    const low = sstep(-0.46, -0.7, up + (n - 0.5) * 0.16),
      high = sstep(0.82, 1.0, up + (n - 0.5) * 0.1);
    let k = shade(c, (0.95 + 0.1 * n) * (1 + (((i * 37) % 5) - 2) * 0.02));
    if (c === BODY) {
      k = mixc(k, FLANK, sstep(0.4, 0.7, up));
      k = mixc(k, CROWN, high * 0.4);
      const seam = Math.abs((((x - xa) / cl + 0.5) % 1) - 0.5) * cl;
      const strap = sstep(0.45, 0.15, Math.min(Math.abs(x - tF), Math.abs(x - tR)));
      k = mixc(
        k,
        [0.36, 0.23, 0.15],
        Math.min(0.4, sstep(0.2, 0.03, seam) * sstep(0.5, 0.75, vn(x * 2, a * 4, 12)) * 0.3 + strap * 0.25 * (0.5 + n)),
      );
    }
    k = mixc(k, BELLY, low * 0.9);
    k = mixc(k, OIL, sstep(0.6, 0.3, Math.abs(dx + 0.1) - (1 - up) * 0.15) * sstep(0.1, 0.4, up) * 0.8);
    return [...k, 1 - 0.35 * sstep(-0.6, -1, up)];
  };
  //
  const segs = [56, 34, 16][lod];
  //
  const b0 = -0.1,
    b1 = 0.5,
    pin = 0.05;
  const zone = (a) => {
    const e = Math.asin(Math.sin(a));
    return e > b0 && e < b1 ? 1 : (e > b1 && e < b1 + pin) || (e < b0 && e > b0 - pin) ? 2 : 0;
  };
  let angs = [];
  for (let i = 0; i <= segs; i++) angs.push(-PI / 2 + (i / segs) * TAU);
  const edges = lod === 2 ? [b0, b1] : [b0 - pin, b0, b1, b1 + pin];
  if (lod < 2) {
    //
    const E2 = edges.flatMap((e) => [e, PI - e]);
    angs = angs.filter(
      (a, i) => (i === 0 || i === segs || !E2.some((e) => Math.abs(e - a) < 0.03)) && !(Math.sin(a) < -0.8 && i % 2),
    );
  }
  for (const e of edges) angs.push(e, PI - e);
  angs.sort((p, q) => p - q);
  angs = angs.filter((v, i, A) => i === 0 || v - A[i - 1] > 0.004);
  const zc = [BODY, BODY, BODY];
  for (let i = 0; i < NC; i++) {
    const c0 = xa + i * cl,
      c1 = c0 + cl,
      r = courseR(i);
    const near = Math.abs((c0 + c1) / 2 - cx) < 2.5;
    let nx = lod === 0 ? (near ? 14 : 10) : lod === 1 ? (near ? 7 : 5) : 2;
    let xs = null;
    if (lod < 2) {
      //
      const tr = [tF, tR].some((t) => t > c0 - 0.45 && t < c1 + 0.45),
        oil = c1 > cx - 1.1 && c0 < cx + 0.9;
      const f = lod
        ? oil
          ? [0, 0.12, 0.3, 0.45, 0.6, 0.8, 1]
          : tr
            ? [0, 0.12, 0.35, 0.65, 0.88, 1]
            : [0, 0.12, 0.5, 0.88, 1]
        : oil
          ? [0, 0.06, 0.12, 0.22, 0.32, 0.42, 0.52, 0.62, 0.72, 0.82, 0.9, 1]
          : tr
            ? [0, 0.06, 0.12, 0.25, 0.38, 0.5, 0.62, 0.75, 0.88, 0.94, 1]
            : [0, 0.06, 0.12, 0.3, 0.5, 0.7, 0.88, 0.94, 1];
      xs = f.map((t) => lerp(c0, c1, t));
      nx = xs.length - 1;
    }
    for (let z = 0; z < 3; z++) {
      S(g, K.PAINT, zc[z], z === 0 ? 0.3 : 0.25);
      g.mat[3] = 20 + i * 30;
      for (let j = 0; j < angs.length - 1; j++) {
        const am = (angs[j] + angs[j + 1]) / 2;
        let zz = zone(am);
        if (lod === 2 && zz === 2) zz = 0;
        if (zz !== z) continue;
        const base = g.nv;
        g.mat[2] = Math.round(255 * (Math.sin(am) < -0.55 ? 0.9 : Math.sin(am) > 0.85 ? 0.5 : 0.4));
        if (xs) {
          for (let k = 0; k <= nx; k++)
            for (let e = 0; e < 2; e++) {
              const x = xs[k],
                a = angs[j + e],
                c = paint(x, a, zc[z], i),
                sa = Math.sin(a),
                ca = Math.cos(a);
              setc(g, c, c[3]);
              B.V(g, x, cy + sa * r, ca * r, lod === 0 ? (vn(x * 2.5, a * 3, 8) - 0.5) * 0.03 : 0, sa, ca, x, a * R);
            }
        } else
          for (let k = 0; k <= nx; k++)
            for (let e = 0; e < 2; e++) {
              const x = lerp(c0, c1, k / nx),
                a = angs[j + e];
              const c = paint(x, a, zc[z], i);
              setc(g, c, c[3]);
              const dent = lod === 0 ? (vn(x * 2.5, a * 3, 8) - 0.5) * 0.03 : 0;
              g.v(P(x, a, r), [dent, Math.sin(a), Math.cos(a)], x, a * R);
            }
        for (let k = 0; k < nx; k++) {
          const q = base + k * 2;
          g.quad(q, q + 1, q + 3, q + 2);
        }
      }
    }
    //
    if (lod < 2) {
      S(g, K.PAINT, shade(BODY, 0.8), 0.8);
      if (i > 0) {
        const rr = R + 0.016,
          d = i % 2 ? -1 : 1;
        const base = g.nv,
          n = segs,
          nl = lod ? 0 : 40;
        for (let j = 0; nl && j <= nl; j++) {
          const a = (j / nl) * TAU;
          g.v(P(c0, a, R), [d, 0, 0], 0, a);
          g.v(P(c0, a, rr), [d, Math.sin(a) * 0.5, Math.cos(a) * 0.5], 0.01, a, 1);
        }
        for (let j = 0; j < nl; j++) g.quad(base + j * 2, base + j * 2 + 1, base + j * 2 + 3, base + j * 2 + 2);
        const sx = c0 + (i % 2 ? 0.07 : -0.07);
        for (const [za, zb, zz] of [
          [b1 + pin, PI - b1 - pin, 0],
          [PI + pin - b0, TAU + b0 - pin, 0],
          [b0, b1, 1],
          [PI - b1, PI - b0, 1],
          [b1, b1 + pin, 2],
          [b0 - pin, b0, 2],
          [PI - b1 - pin, PI - b1, 2],
          [PI - b0, PI - b0 + pin, 2],
        ]) {
          S(g, K.PAINT, shade(zc[zz], 0.88), 0.4);
          const sv = g.nv;
          ringStrip(g, P, sx, R + 0.022, 0.16, Math.max(1, Math.round(((zb - za) / TAU) * n)), za, zb, true);
          B.recolor(g, sv, (p) => shade(paint(p[0], Math.atan2(p[1] - cy, p[2]), zc[zz], i), 0.86));
        }
      }
      if (lod < 2) {
        const a = -0.72;
        for (const aa of [a, PI - a]) {
          S(g, K.PAINT, mixc(BODY, BELLY, 0.6), 0.8);
          ringStrip(g, P, (c0 + c1) / 2, r + 0.008, cl - 0.2, 2, aa - 0.07, aa + 0.07, true);
        }
      }
      if (lod === 0) {
        S(g, K.PAINT, shade(BODY, 0.8), 0.8);
        //
        const a = -0.72;
        for (const s of [0, 1]) {
          const aa = s ? PI - a : a;
          for (let k = 0; k < 12; k++)
            for (const o of [-0.035, 0.035]) {
              const x = c0 + 0.1 + (k * (cl - 0.2)) / 11,
                an = aa + o;
              setc(g, paint(x, an, BODY, i));
              B.rivet(g, P(x, an, r + 0.008), [0, Math.sin(an), Math.cos(an)], 0.015);
            }
        }
      }
    }
  }
  if (lod === 0)
    for (let i = 0; i <= NC; i++) {
      S(g, K.PAINT, BODY, 0.7);
      const xs =
          i === 0
            ? [xa + 0.08, xa + 0.16]
            : i === NC
              ? [xb - 0.08, xb - 0.16]
              : [xa + i * cl + (i % 2 ? 0.03 : -0.03), xa + i * cl + (i % 2 ? 0.11 : -0.11)],
        r = i === 0 || i === NC ? rAt(xs[0]) : R + 0.022,
        n = 72;
      xs.forEach((x, q) => {
        for (let j = 0; j < n; j++) {
          const a = ((j + q * 0.5) / n) * TAU;
          if (Math.sin(a) < -0.7) continue;
          setc(g, paint(x, a, zc[zone(a)], i));
          B.rivet(g, P(x, a, r), [0, Math.sin(a), Math.cos(a)], 0.017);
        }
      });
    }
  //
  if (lod < 2)
    for (const [x, a, s] of [
      [cx + 0.9, -0.8, 1],
      [cx - 3.9, -0.85, 1],
      [cx - 0.8, -0.8, -1],
    ]) {
      S(g, K.PAINT, shade(BODY, 0.8), 0.9);
      const r = Math.max(rAt(x - 0.3), rAt(x + 0.3)) + 0.008,
        aa = s > 0 ? a : PI - a;
      ringStrip(g, P, x, r, 0.6, 4, aa - 0.2, aa + 0.2);
      for (let k = 0; k < 6; k++)
        for (const e of [-0.17, 0.17])
          B.rivet(g, P(x - 0.26 + k * 0.104, aa + e, r), [0, Math.sin(aa + e), Math.cos(aa + e)], 0.015);
    }
  //
  for (const [x, d] of [
    [xb, 1],
    [xa, -1],
  ]) {
    S(g, K.PAINT, shade(BODY, 0.95), 0.25);
    const prof = [],
      n = [8, 5, 3][lod];
    for (let i = 0; i <= n; i++) {
      const t = ((i / n) * PI) / 2;
      prof.push([R * Math.cos(t) ** 0.8, dish * Math.sin(t) ** 1.1]);
    }
    prof[n][0] = 0;
    const v0 = g.nv;
    B.latheAlong(
      g,
      [x, cy, 0],
      [d, 0, 0],
      prof,
      segs,
      lod < 2 ? { crease: 60, n: lod ? 28 : 44, keepProf: true } : { crease: 60, minSeg: segs },
    );
    B.recolor(g, v0, (p, nn, c) => {
      const a = Math.atan2(p[1] - cy, p[2]);
      return paint(p[0], a, BODY, 2);
    });
    if (lod < 2) {
      S(g, K.PAINT, shade(BODY, 0.75), 0.8);
      ringStrip(g, P, x - d * 0.02, R + 0.02, 0.06, lod ? 28 : 44);
    }
    //
    const ex = x + d * (dish + 0.004);
    pdecal(dc, 'hbTankEnd', INK, 6, 4, (s, t) => {
      const zz = -d * (s - 0.5) * 0.9,
        yy = (t - 0.5) * 0.45 + 0.1,
        rr = Math.hypot(zz, yy) / R;
      const tt = Math.acos(Math.min(1, rr ** 1.25));
      return [
        [x + d * (dish * Math.sin(tt) ** 1.1 + 0.012), cy + yy, zz],
        [d, yy * 0.4, zz * 0.4],
      ];
    });
  }
  //
  const rd = R + 0.022 + [0.008, 0.012, 0.025][lod];
  for (const s of [1, -1]) {
    const wrap = (key, col, u, a, w, h, extra = 0) =>
      pdecal(dc, key, col, 1, lod === 2 ? 4 : 8, (p, t) => {
        const an = a + ((t - 0.5) * h) / R;
        return [
          [cx + s * (u + (p - 0.5) * w), cy + Math.sin(an) * (rd + extra), s * Math.cos(an) * (rd + extra)],
          [0, Math.sin(an), s * Math.cos(an)],
        ];
      });
    wrap('hbSummit', INK, -2.8, 0.2, 2.6, 0.5);
    wrap('hbRefin', INK, 2.8, 0.2, 2.8, 0.5);
    wrap('hbTankNum', INK, -2.8, -0.25, 1.4, 0.27);
    if (lod < 2) {
      wrap('hbTankData', INK, 3.2, -0.27, 0.64, 0.32);
      wrap('hbFlam', INK, 2.2, -0.24, 0.95, 0.18);
    }
  }
  //
  {
    const Q = rng(808),
      on = (x, s, a0, L, r) => (d, t) => {
        const a = a0 - (L * t) / R;
        return [
          [x + d, cy + Math.sin(a) * r, s * Math.cos(a) * r],
          [0, Math.sin(a), s * Math.cos(a)],
        ];
      };
    for (const s of [1, -1]) {
      S(g, K.RUBBER, OIL, 0.05, 0.65);
      const r = rd + 0.012,
        a0 = 1.58;
      X.spillFan(
        g,
        (d, t) => {
          const a = a0 - t / R;
          return [
            [cx + d, cy + Math.sin(a) * r, s * Math.cos(a) * r],
            [0, Math.sin(a), s * Math.cos(a)],
          ];
        },
        rng(s > 0 ? 41 : 57),
        { w0: 0.5, w1: 0.98, body: 1.72, tail: 1.35, drift: -0.08, n: 26, fat: 1.5, jag: 1 },
      );
      if (lod === 2) continue;
      S(g, K.RUST, [0.5, 0.3, 0.2], 0.8);
      for (let i = 0; i < (lod ? 6 : 12); i++) {
        const k = [0, 1, 5, 6][i % 4],
          x = Math.max(xa + 0.15, Math.min(xb - 0.15, xa + k * cl + (Q() - 0.5) * 0.3));
        const Lr = 0.3 + Q() * 0.5;
        X.run(g, on(x, s, b0 - pin - 0.02, Lr, R + 0.028), 0.03 + Q() * 0.05, Q, { drift: -0.05, L: Lr });
      }
    }
  }
  //
  const dr = DR,
    dy0 = cy + R - 0.38,
    dy1 = DY1;
  {
    S(g, K.PAINT, BODY, 0.3);
    const v0 = g.nv;
    B.latheAt(
      g,
      [cx, 0, 0],
      [
        [dr + 0.1, dy0],
        [dr + 0.08, cy + R - 0.14],
        [dr, cy + R + 0.0],
        [dr, dy1 - 0.25],
        [dr, dy1, 1],
        [dr * 0.96, dy1 + 0.06],
        [dr * 0.8, dy1 + 0.11],
        [dr * 0.5, dy1 + 0.14],
        [0, dy1 + 0.15],
      ],
      40,
      { crease: 50, n: lod ? 22 : 32, keepProf: true },
    );
    B.recolor(g, v0, (p, n, c) => {
      const a = Math.atan2(p[2], p[0] - cx),
        side = sstep(0.5, 0.9, Math.abs(Math.sin(a))),
        run = vn(a * 6 + 20, 1, 3);
      const o = side * sstep(0.4, 0.65, run) * 0.85 + (p[1] > dy1 ? 0.7 : 0);
      return mixc(mixc(c, CROWN, 0.15), OIL, Math.min(0.95, o));
    });
    S(g, K.PAINT, ACC, 0.6);
    B.latheAt(
      g,
      [cx, 0, 0],
      [
        [dr + 0.006, dy1 - 0.26],
        [dr + 0.006, dy1 - 0.08],
      ],
      40,
      { n: lod ? 22 : 32 },
    );
    if (lod < 2) {
      S(g, K.PAINT, shade(BODY, 0.7), 0.9);
      B.latheAt(
        g,
        [cx, 0, 0],
        lod
          ? [
              [dr + 0.02, dy1 - 0.06],
              [dr + 0.02, dy1 + 0.005],
            ]
          : [
              [dr, dy1 - 0.06],
              [dr + 0.02, dy1 - 0.05],
              [dr + 0.02, dy1],
              [dr, dy1 + 0.01],
            ],
        40,
        { n: lod ? 22 : 32, keepProf: true },
      );
      B.latheAt(
        g,
        [cx, 0, 0],
        lod
          ? [
              [dr + 0.015, dy1 - 0.36],
              [dr + 0.015, dy1 - 0.28],
            ]
          : [
              [dr, dy1 - 0.36],
              [dr + 0.015, dy1 - 0.35],
              [dr + 0.015, dy1 - 0.29],
              [dr, dy1 - 0.28],
            ],
        40,
        { n: lod ? 22 : 32, keepProf: true },
      );
      if (lod === 0)
        for (let i = 0; i < 44; i++) {
          const a = (i / 44) * TAU;
          for (const y of [dy1 - 0.32, dy1 - 0.025])
            B.rivet(
              g,
              [cx + Math.cos(a) * (dr + 0.018), y, Math.sin(a) * (dr + 0.018)],
              [Math.cos(a), 0, Math.sin(a)],
              0.015,
            );
        }
      const Q = rng(77);
      S(g, K.RUBBER, OIL, 0.05, 0.7);
      for (let i = 0; i < 16; i++) {
        const a = ((i % 2 ? 1 : -1) * PI) / 2 + (Q() - 0.5) * 1.3,
          L = 0.3 + Q() * 0.4;
        X.run(
          g,
          (d, t) => {
            const aa = a + d / dr,
              r = dr + 0.024;
            return [
              [cx + Math.cos(aa) * r, dy1 + 0.02 - t * L, Math.sin(aa) * r],
              [Math.cos(aa), 0, Math.sin(aa)],
            ];
          },
          0.06 + Q() * 0.14,
          Q,
          { n: 5, L },
        );
      }
    }
    //
    const my = dy1 + 0.13;
    iron(g, B.BLACK, 0.6);
    B.latheAt(
      g,
      [cx, my, 0],
      [
        [0.36, -0.06],
        [0.33, 0.02, 1],
        [0.29, 0.03],
        [0.29, 0.1, 1],
        [0.34, 0.1, 1],
        [0.34, 0.15, 1],
        [0.27, 0.16],
        [0.16, 0.2],
        [0.06, 0.21, 1],
        [0.05, 0.3, 1],
        [0, 0.3],
      ],
      24,
    );
    if (lod < 2) {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU;
        B.cylY(
          g,
          my + 0.04,
          my + 0.19,
          cx + Math.cos(a) * 0.315,
          Math.sin(a) * 0.315,
          0.02,
          5,
          lod ? { caps: false, n: 3 } : undefined,
        );
      }
      bx(g, cx - 0.46, my + 0.05, -0.1, cx - 0.3, my + 0.17, 0.1, 0.012);
      B.cylZ(g, -0.13, 0.13, cx - 0.42, my + 0.13, 0.03, 8);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.4;
        g.beam([cx, my + 0.24, 0], [cx + Math.cos(a) * 0.3, my + 0.17, Math.sin(a) * 0.3], 0.04, 0.03, 0.004);
      }
    }
    S(g, K.PAINT, ACC, 0.6);
    keep(g, () =>
      g.at(cx, my + 0.3, 0, () => {
        if (lod === 2) {
          g.cyl(0.2, -0.02, 0.02, 8, { b: 0 });
          return;
        }
        B.ring(g, 0.2, 0.022, 16, 5);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU;
          rod(g, [0, 0, 0], [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], 0.014, 4);
        }
      }),
    );
    //
    for (const s of [-1, 1]) {
      const vx = cx + s * 0.56,
        vz = 0.18 * s,
        vy = dy1 + 0.1;
      keep(g, () => {
        iron(g, B.BLACK, 0.6);
        B.latheAt(
          g,
          [vx, vy, vz],
          [
            [0.15, -0.06],
            [0.15, 0.04, 1],
            [0.1, 0.05],
            [0.1, 0.12, 1],
            [0.14, 0.13],
            [0.14, 0.17, 1],
            [0, 0.17],
          ],
          14,
        );
        S(g, K.METAL, B.BRASS, 0.5);
        B.latheAt(
          g,
          [vx, vy + 0.17, vz],
          [
            [0.12, 0],
            [0.13, 0.04],
            [0.12, 0.17, 1],
            [0.16, 0.18],
            [0.16, 0.22, 1],
            [0.08, 0.26],
            [0.035, 0.27, 1],
            [0.03, 0.31, 1],
            [0, 0.31],
          ],
          14,
        );
        if (lod < 2) {
          iron(g);
          g.beam([vx, vy + 0.46, vz], [vx + s * 0.3, vy + 0.38, vz], 0.03, 0.025, 0.004);
          if (!lod)
            for (let i = 0; i < 4; i++)
              g.at(vx, vy + 0.21 + i * 0.035, vz, () =>
                g.lathe(
                  [
                    [0.124, -0.01],
                    [0.142, 0],
                    [0.124, 0.01],
                  ],
                  12,
                  { keepProf: true, n: 12, crease: 100 },
                ),
              );
        }
      });
    }
    //
    keep(g, () => {
      iron(g, B.RUSTY, 0.7);
      B.latheAt(
        g,
        [cx + 0.1, dy1 + 0.1, -0.55],
        [
          [0.1, -0.05],
          [0.1, 0.03, 1],
          [0.06, 0.04],
          [0.06, 0.36, 1],
          [0.13, 0.38],
          [0.13, 0.43, 1],
          [0, 0.49],
        ],
        10,
      );
      B.latheAt(
        g,
        [cx - 0.15, dy1 + 0.1, 0.55],
        [
          [0.13, -0.05],
          [0.12, 0.08, 1],
          [0.14, 0.09],
          [0.14, 0.13, 1],
          [0, 0.16],
        ],
        12,
      );
    });
  }
  //
  if (lod < 2) {
    const ty0 = cy + R;
    //
    for (const [x, z] of [
      [cx + 2.6, 0],
      [cx - 2.6, 0],
    ]) {
      iron(g, B.BLACK, 0.7);
      B.latheAt(
        g,
        [x, ty0 - 0.06, z],
        [
          [0.22, 0],
          [0.22, 0.1, 1],
          [0.15, 0.11],
          [0.15, 0.2, 1],
          [0.19, 0.21],
          [0.19, 0.26, 1],
          [0.08, 0.3],
          [0, 0.31],
        ],
        14,
      );
      if (!lod)
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          B.nut(g, [x + Math.cos(a) * 0.17, ty0 + 0.2, z + Math.sin(a) * 0.17], [0, 1, 0], 0.014);
        }
    }
  }
  //
  for (const x of [tF, tR]) {
    const zE = 0.92,
      sec = [
        [-1.05, deck - 0.05],
        [1.05, deck - 0.05],
        [1.0, cy - Math.sqrt(R * R - zE * zE) + 0.02],
      ];
    const ns = lod === 2 ? 8 : lod ? 4 : 6;
    for (let i = 0; i <= ns; i++) {
      const z = lerp(zE, -zE, i / ns);
      sec.push([z, cy - Math.sqrt(R * R - z * z) + 0.01]);
    }
    sec.push([-1.0, sec[2][1]]);
    S(g, K.WOOD, [0.36, 0.3, 0.25], 0.7, 0.8);
    B.extrudeX(g, sec, x - 0.18, x + 0.18, 0.01, lod === 1 ? { capBottom: false, capTop: false } : undefined);
    S(g, K.PAINT, FRAME, 0.8);
    for (const d of [-1, 1])
      if (lod < 2) {
        B.extrudeX(
          g,
          sec.map((p) => [p[0] * 1.02, p[1] - 0.03]),
          x + d * 0.18 - 0.014,
          x + d * 0.18 + 0.014,
          0,
          d > 0 ? { capTop: false } : { capBottom: false },
        );
        if (!lod) for (const z of [-0.8, -0.5, 0.5, 0.8]) B.nut(g, [x + d * 0.195, deck + 0.15, z], [d, 0, 0], 0.022);
      }
    bx(g, x - 0.28, deck - 0.06, -1.1, x + 0.28, deck + 0.03, 1.1, 0.01);
  }
  for (const [x, d] of [
    [xb, 1],
    [xa, -1],
  ]) {
    S(g, K.PAINT, FRAME, 0.8);
    const hx = x + d * 0.25;
    g.extrude(
      [
        [hx - d * 0.5, deck - 0.04],
        [hx + d * 0.35, deck - 0.04],
        [hx + d * 0.35, deck + 0.12],
        [hx + d * 0.14, cy - R + 0.5],
        [hx - d * 0.02, cy - R + 0.5],
        [hx - d * 0.2, cy - R + 0.1],
        [hx - d * 0.5, cy - R + 0.05],
      ],
      -0.5,
      0.5,
      0.015,
    );
    if (lod < 2) {
      iron(g, B.RUSTY);
      for (const z of [-0.3, 0.3]) rod(g, [hx + d * 0.1, cy - R + 0.4, z], [hx + d * 0.55, deck, z], 0.022, 6);
    }
  }
  //
  for (const x of [tF + 0.14, tF - 0.18, tR + 0.18, tR - 0.14]) {
    iron(g, B.BLACK, 0.7);
    const rb = R + 0.05;
    ringStrip(g, P, x, rb, lod === 2 ? 0.16 : 0.14, [36, 22, 16][lod], -0.3, PI + 0.3);
    for (const s of [1, -1]) {
      const p = [x, cy + Math.sin(-0.3) * rb, s * Math.cos(-0.3) * rb],
        q = [x, deck - 0.28, s * 0.98];
      keep(g, () => rod(g, p, q, lod === 2 ? 0.035 : 0.026, 6));
      if (lod < 2) {
        const m = B.lerp3(p, q, 0.55);
        B.latheAlong(
          g,
          m,
          [0, 1, 0],
          lod
            ? [
                [0.048, -0.14],
                [0.048, 0.14],
              ]
            : [
                [0.03, -0.16],
                [0.05, -0.12],
                [0.05, 0.12],
                [0.03, 0.16],
              ],
          6,
          { keepProf: true, n: lod ? 4 : 6 },
        );
        bx(g, x - 0.07, p[1] - 0.08, p[2] - 0.04, x + 0.07, p[1] + 0.08, p[2] + 0.04, 0.008);
        bx(g, x - 0.09, deck - 0.34, s * 0.98 - 0.07, x + 0.09, deck - 0.22, s * 0.98 + 0.07, 0.006);
      }
    }
  }
  //
  S(g, K.PAINT, FRAME, 0.8);
  for (const s of [1, -1]) {
    const z = s * 0.45,
      yt = cy - Math.sqrt(R * R - 0.45 * 0.45);
    bx(g, cx - 1.1, deck - 0.1, z - 0.02, cx + 1.1, yt + 0.03, z + 0.02, 0.005);
    if (lod < 2) {
      g.extrude(
        [
          [cx - 1.4, yt + 0.1],
          [cx + 1.4, yt + 0.1],
          [cx + 1.1, deck - 0.05],
          [cx - 1.1, deck - 0.05],
        ],
        Math.min(z, z + s * 0.04),
        Math.max(z, z + s * 0.04),
        0,
      );
      for (const u of [-0.8, 0, 0.8]) g.beam([cx + u, deck - 0.05, s * 0.75], [cx + u, yt, z], 0.05, 0.05, 0.005);
      if (lod === 0)
        for (let i = 0; i < 13; i++)
          for (const y of [deck + 0.06, yt - 0.02])
            B.rivet(g, [cx - 1.03 + i * 0.172, y, z + s * 0.04], [0, 0, s], 0.018);
    }
  }
  //
  iron(g, B.BLACK, 0.7);
  const ox = cx + 0.5,
    oy = cy - R - 0.62;
  B.latheAt(
    g,
    [ox, cy - R - 0.02, 0],
    [
      [0, -0.78],
      [0.15, -0.78, 1],
      [0.15, -0.7, 1],
      [0.12, -0.68],
      [0.12, -0.1],
      [0.22, -0.02],
      [0.25, 0.06],
    ],
    14,
  );
  for (const s of [1, -1]) {
    iron(g, B.BLACK, 0.7);
    B.cylZ(g, 0, s * 1.1, ox, oy, 0.08, 10, lod < 2 ? { caps: false } : undefined);
    if (lod < 2) {
      B.cylZ(g, s * 1.1, s * 1.2, ox, oy, 0.13, 12);
      B.cylZ(g, s * 0.62, s * 0.8, ox, oy, 0.14, 10);
      B.cylZ(g, s * 0.95, s * 0.99, ox, oy, 0.12, 10);
      bx(g, ox - 0.2, oy - 0.02, s * 1.2 - 0.02, ox + 0.2, oy + 0.02, s * 1.2 + 0.02, 0.005);
      rod(g, [ox, oy, s * 0.71], [ox, oy + 0.3, s * 0.71], 0.018, 5);
      S(g, K.PAINT, ACC, 0.6);
      g.at(ox, oy + 0.3, s * 0.71, () => {
        B.ring(g, 0.14, 0.018, 12, 4);
        rod(g, [-0.14, 0, 0], [0.14, 0, 0], 0.012, 4);
        rod(g, [0, 0, -0.14], [0, 0, 0.14], 0.012, 4);
      });
      iron(g, B.RUSTY);
      X.swing(g, [ox, oy - 0.05, s * 1.15], 2.5, 0.3 + s * 0.1, () =>
        X.heavyChain(
          g,
          [
            [ox, oy - 0.05, s * 1.15],
            [ox, oy - 0.25, s * 1.1],
            [ox, oy - 0.32, s * 0.98],
            [ox, oy - 0.22, s * 0.88],
            [ox, oy - 0.06, s * 0.85],
          ],
          0.08,
          0.011,
        ),
      );
      //
      for (const d of [-1, 1]) {
        iron(g, B.RUSTY, 0.8);
        const hx = cx - 0.6 + d * 0.15;
        g.pipe(
          [
            [hx, cy - R + 0.05, s * 0.3],
            [hx, oy + 0.05, s * 0.3],
            [hx, oy + 0.05, s * 1.05],
          ],
          0.035,
          0.08,
          8,
        );
        B.cylZ(g, s * 1.0, s * 1.08, hx, oy + 0.05, 0.06, 8);
      }
    }
  }
  //
  if (lod < 2)
    for (const s of [1, -1]) {
      iron(g, B.IRON, 0.7);
      const z = s * 1.05,
        y = deck - 0.42;
      if (s < 0) {
        B.latheAlong(
          g,
          [cx + 2.2, y, s * 0.85],
          [1, 0, 0],
          [
            [0, -0.6],
            [0.12, -0.58],
            [0.17, -0.5],
            [0.17, 0.5],
            [0.12, 0.58],
            [0, 0.6],
          ],
          14,
        );
        for (const d of [-0.35, 0.35])
          bx(g, cx + 2.2 + d - 0.025, y, s * 0.85 - 0.18, cx + 2.2 + d + 0.025, deck - 0.1, s * 0.85 + 0.18, 0);
      } else {
        B.latheAlong(
          g,
          [cx + 2.4, y, s * 0.85],
          [1, 0, 0],
          [
            [0, -0.3],
            [0.15, -0.3, 1],
            [0.15, 0.2, 1],
            [0.17, 0.21],
            [0.17, 0.25, 1],
            [0.05, 0.3],
            [0.03, 0.6],
            [0, 0.6],
          ],
          12,
        );
        bx(g, cx + 2.2, y + 0.1, s * 0.85 - 0.1, cx + 2.5, deck - 0.1, s * 0.85 + 0.1, 0);
      }
      keep(g, () => {
        rod(g, [tR + 0.9, y - 0.05, z], [tF - 0.9, y - 0.05, z], 0.016, 5);
        rod(g, [x1 + 0.3, y + 0.05, s * 0.6], [cx - 3, y - 0.05, z], 0.016, 5);
      });
      for (const x of [cx - 3, cx - 1.2, cx + 1.5, cx + 3.1]) {
        g.beam([x, deck - 0.15, z], [x + 0.12, y - 0.2, z], 0.07, 0.025, 0.004, { up: [0, 0, 1] });
        B.cylZ(g, z - 0.04, z + 0.04, x + 0.06, y - 0.05, 0.03, 6, lod ? { n: 4 } : undefined);
      }
      for (const x of [cx - 2.2, cx + 0.0]) bx(g, x - 0.1, y - 0.08, z - 0.03, x + 0.1, y - 0.02, z + 0.03, 0.005);
    }
  //
  const wv = g.nv;
  for (const s of [1, -1]) {
    B.walk(g, x1, x0, deck - 0.06, s * 1.25, 0.56, 3, { seed: 11 + s, col: [0.48, 0.42, 0.35], th: 0.06, fresh: 0.12 });
    S(g, K.PAINT, [0.2, 0.18, 0.17], 0.8);
    bx(g, x1, deck - 0.26, s * 1.52 - 0.02, x0, deck - 0.03, s * 1.52 + 0.02, 0.005);
    if (lod < 2) bx(g, x1, deck - 0.27, Math.min(s * 1.4, s * 1.54), x0, deck - 0.24, Math.max(s * 1.4, s * 1.54), 0);
    if (lod < 2) {
      for (let x = x1 + 0.6; x < x0 - 0.4; x += 1.25) {
        bx(
          g,
          x - 0.05,
          deck - 0.16,
          Math.min(s * 0.2, s * 1.52),
          x + 0.05,
          deck - 0.06,
          Math.max(s * 0.2, s * 1.52),
          0,
          lod ? { skip: '+y-z+z' } : undefined,
        );
        g.beam([x, deck - 0.14, s * 1.45], [x, deck - 0.4, s * 0.3], 0.05, 0.05, 0, lod ? { skip: '-x+x' } : undefined);
      }
      if (!lod)
        B.rivetRow(g, [x1 + 0.2, deck - 0.12, s * 1.535], [x0 - 0.2, deck - 0.12, s * 1.535], [0, 0, s], 0.3, 0.014);
    }
  }
  B.recolor(g, wv, (p, n, c) => {
    if (c[0] < 0.25) return null;
    const o = sstep(1.8, 0.3, Math.abs(p[0] - cx + 0.2));
    return mixc(c, OIL, o * 0.7);
  });
  for (const [x, d] of [
    [x0, 1],
    [x1, -1],
  ])
    for (let i = 0; i < (lod === 2 ? 1 : 3); i++) {
      const n = lod === 2 ? 1 : 3,
        w = 0.6 / n;
      S(g, K.WOOD, shade(B.GREYWOOD, 0.85 + i * 0.08), 0.6);
      const a = x - d * i * w,
        b = x - d * (i + 1) * w;
      bx(g, Math.min(a, b) + 0.008, deck - 0.06, -0.98, Math.max(a, b) - 0.008, deck, 0.98, 0.006, { grain: 2 });
    }
  //
  const ry = deck + 0.7,
    rz = 1.5,
    rr = [0.024, 0.028, 0.04][lod];
  S(g, K.PAINT, [0.2, 0.19, 0.18], 0.7);
  keep(g, () => {
    for (const s of [1, -1]) {
      const pts = [
        [x1 + 0.12, ry, s * 0.5],
        [x1 + 0.12, ry, s * rz],
        [x0 - 0.12, ry, s * rz],
        [x0 - 0.12, ry, s * 0.5],
      ];
      if (lod === 2) g.tube(pts, rr, 3, { caps: false, minSeg: 3 });
      else g.pipe(pts, rr, 0.2, 8);
      const n = 8;
      for (let i = 0; i <= n; i++) {
        if (lod === 2 && i % 2) continue;
        const x = lerp(x1 + 0.35, x0 - 0.35, i / n);
        rod(g, [x, deck - 0.18, s * rz], [x, ry, s * rz], rr * 0.95, 6);
        if (lod < 2) {
          bx(
            g,
            x - 0.05,
            deck - 0.22,
            s * rz - 0.035,
            x + 0.05,
            deck + 0.02,
            s * rz + 0.035,
            0.005,
            lod ? { skip: (s > 0 ? '-z' : '+z') + '-y' } : undefined,
          );
          B.latheAt(
            g,
            [x, ry - 0.04, s * rz],
            lod
              ? [
                  [0.042, 0],
                  [0.042, 0.08],
                ]
              : [
                  [0, 0],
                  [0.04, 0.01],
                  [0.04, 0.07],
                  [0, 0.08],
                ],
            8,
            { keepProf: true, n: lod ? 4 : 6 },
          );
        }
      }
      for (const x of [x0 - 0.12, x1 + 0.12]) rod(g, [x, deck - 0.1, s * 0.5], [x, ry, s * 0.5], rr * 0.9, 6);
    }
  });
  //
  const py = cy + R - 0.04,
    px0 = cx - 1.35,
    px1 = cx + 1.35,
    z0 = 0.88,
    z1 = 1.26,
    ty = py + 0.72;
  for (const s of [1, -1]) {
    iron(g, B.IRON, 0.6);
    const lx = cx + s * 1.08,
      w = 0.21;
    const path = (o) => [
      [lx + o, deck - 0.15, s * 1.3],
      [lx + o, cy, s * (R + 0.16)],
      [lx + o, py + 0.04, s * (z1 + 0.02)],
      [lx + o, ty - 0.1, s * (z1 + 0.02)],
      [lx + o, ty, s * (z1 - 0.15)],
    ];
    keep(g, () => {
      for (const o of [-w, w]) {
        if (lod === 2) g.tube(path(o).slice(0, 4), 0.035, 3, { caps: false, minSeg: 3 });
        else g.tube(path(o), 0.026, 6, { caps: false });
      }
      if (lod < 2) {
        for (let y = deck + 0.3; y < py; y += 0.34) {
          const z =
            y < cy ? lerp(1.3, R + 0.16, (y - deck) / (cy - deck)) : lerp(R + 0.16, z1 + 0.02, (y - cy) / (py - cy));
          rod(g, [lx - w, y, s * z], [lx + w, y, s * z], 0.018, 5);
        }
        for (const o of [-w, w]) rod(g, [lx + o, cy, s * R], [lx + o, cy, s * (R + 0.16)], 0.02, 5);
      }
    });
    B.walk(g, px0, px1, py, (s * (z0 + z1)) / 2, z1 - z0, 2, { seed: 30 + s, col: [0.36, 0.32, 0.28], th: 0.05 });
    iron(g, B.IRON, 0.7);
    bx(g, px0, py - 0.12, s * z1 - 0.025, px1, py + 0.14, s * z1 + 0.025, 0.005);
    keep(g, () => {
      for (const x of [px0 + 0.1, cx, px1 - 0.1]) {
        g.beam([x, py - 0.03, s * 0.4], [x, py - 0.03, s * z1], 0.06, 0.06, 0);
        g.beam([x, py - 0.03, s * (z1 - 0.03)], [x, cy + Math.sin(0.72) * R, s * Math.cos(0.72) * R], 0.05, 0.05, 0);
      }
      const gx = lx - s * 0.3,
        ex = s > 0 ? px0 + 0.05 : px1 - 0.05,
        r2 = [0.026, 0.03, 0.04][lod];
      g.tube(
        [
          [gx, py, s * z1],
          [gx, ty, s * z1],
          [ex, ty, s * z1],
          [ex, ty, -s * 0.0],
        ],
        r2,
        5,
        { caps: false },
      );
      rod(g, [ex, py, s * z1], [ex, ty, s * z1], r2, 5);
      rod(g, [ex, cy + R - 0.02, 0], [ex, ty, 0], r2, 5);
      if (lod < 2) {
        rod(g, [gx, py + 0.38, s * z1], [ex, py + 0.38, s * z1], r2 * 0.8, 4);
        rod(g, [ex, py + 0.38, s * z1], [ex, py + 0.38, 0], r2 * 0.8, 4);
        rod(g, [(gx + ex) / 2, py, s * z1], [(gx + ex) / 2, ty, s * z1], r2 * 0.8, 4);
      }
    });
  }
  //
  for (const x of [px0 + 0.22, px1 - 0.22]) {
    S(g, K.WOOD, [0.38, 0.34, 0.3], 0.7);
    bx(g, x - 0.22, py, -z0, x + 0.22, py + 0.05, z0, 0.005, { grain: 2 });
  }
  //
  if (lod < 2)
    for (const s of [1, -1]) {
      iron(g);
      rod(g, [cx - 3.9 * s, ry, s * rz], [cx - 3.9 * s, ry, s * 1.34], 0.015, 4);
      rod(g, [cx + 4.9 * s, ry, s * rz], [cx + 4.9 * s, ry - 0.02, s * 1.28], 0.015, 4);
      X.hangBucket(g, [cx - 3.9 * s, ry, s * 1.36], 0.12, [0.45, 0.44, 0.42], K.METAL, 0.4 + s * 0.2, 0.14);
      X.hangCoil(g, [cx + 4.9 * s, ry - 0.02, s * 1.3], [0, 0, s], 0.26, [0.2, 0.17, 0.14], K.RUBBER, 0.03, 3, 0.8);
    }
  //
  B.bothSides(g, cx, hw + 0.13, (s) => {
    iron(g);
    B.step(g, 5.6, deck - 0.2, 0.5, 0.45, 0);
    B.step(g, -5.6, deck - 0.2, 0.5, 0.45, 0);
    if (lod < 2) {
      S(g, K.PAINT, [0.15, 0.15, 0.15], 0.6);
      wbox(g, -3.0, deck + 0.2, -2.1, deck + 0.62, -0.06, -0.03);
      for (const u of [-2.9, -2.2]) wbox(g, u - 0.02, deck - 0.1, u + 0.02, deck + 0.3, -0.06, -0.035, 0);
      wdecal(g, dc, -2.55, deck + 0.41, 0.8, 0.38, 'hbTankData', INK, -0.024);
      g.with(xfMul(xfT(3.3, deck + 0.42, -0.05), xfRZ(PI / 4)), () => {
        S(g, K.PAINT, [0.4, 0.22, 0.16], 0.5);
        wbox(g, -0.17, -0.17, 0.17, 0.17, 0, 0.02);
        S(g, K.PAINT, [0.72, 0.7, 0.64], 0.5);
        wpanel(g, -0.1, -0.1, 0.1, 0.1, 0.024);
      });
      iron(g);
      wbox(g, 3.28, deck - 0.1, 3.32, deck + 0.3, -0.08, -0.05, 0);
    }
  });
  //
  if (lod < 2) {
    S(g, K.PAINT, shade(BODY, 0.8), 0.8);
    bx(g, x0 - 0.55, deck, -1.0, x0 - 0.2, deck + 0.4, -0.45, 0.012);
    iron(g);
    bx(g, x0 - 0.57, deck + 0.4, -1.02, x0 - 0.18, deck + 0.44, -0.43, 0.006);
    bx(g, x0 - 0.2, deck + 0.25, -0.76, x0 - 0.17, deck + 0.38, -0.69, 0);
    X.coil(g, [x0 - 0.4, deck, 0.72], 0.22, 3, 0.035, [0.16, 0.14, 0.13], K.RUBBER);
    X.bucket(g, [x1 + 0.4, deck, -0.7], 0.15, 0.28, [0.38, 0.22, 0.16], K.PAINT);
    //
    S(g, K.PAINT, shade(BODY, 0.75), 0.9);
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * TAU;
      g.with(xfMul(xfT(cx, cy + R - 0.1, 0), xfRY(a)), () => {
        const z = Math.sin(a) * (dr + 0.25),
          yb = Math.sqrt(R * R - z * z) - R + 0.08;
        g.extrude(
          [
            [dr - 0.02, yb - 0.1],
            [dr + 0.25, yb - 0.02],
            [dr - 0.02, 0.3],
          ],
          -0.012,
          0.012,
          0,
        );
      });
    }
  }
  //
  B.brake(g, x1 + 0.22, deck - 0.5, deck + 1.5, 0.75, 0.24);
  if (lod < 2) {
    S(g, K.WOOD, B.GREYWOOD, 0.7);
    bx(g, x1 + 0.05, deck + 0.45, 0.55, x1 + 0.45, deck + 0.5, 1.3, 0.005);
    iron(g);
    for (const z of [0.6, 1.25]) rod(g, [x1 + 0.4, deck, z], [x1 + 0.4, deck + 0.45, z], 0.02, 5);
  }
  B.gear(g, sp, 'cast');
}
function ringStrip(g, P, x, r, w, n, a0 = 0, a1 = TAU, flat) {
  const base = g.nv,
    th = 0.015;
  const prof =
    g.lod === 0 && flat
      ? [
          [-w / 2, r, -0.5],
          [w / 2, r, 0.5],
        ]
      : g.lod === 0
        ? [
            [-w / 2, r - th - 0.01, -1],
            [-w / 2, r, -0.5],
            [w / 2, r, 0.5],
            [w / 2, r - th - 0.01, 1],
          ]
        : [
            [-w / 2, r, 0],
            [w / 2, r, 0],
          ];
  const m = prof.length;
  for (let j = 0; j <= n; j++) {
    const a = lerp(a0, a1, j / n);
    for (const [dx, rr, k] of prof) g.v(P(x + dx, a, rr), [k, Math.sin(a), Math.cos(a)], a * r, dx, k ? 0.6 : 0);
  }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < m - 1; i++) {
      const q = base + j * m + i;
      g.quad(q, q + 1, q + m + 1, q + m);
    }
}
const runs = [];
for (const s of [1, -1]) {
  const at = (x, a, w, l, k, m) => runs.push([x, cy + Math.sin(a) * R, s * Math.cos(a) * R, w, l, k, m]);
  at(-6.6, -0.6, 2.0, 0.6, 'g', 0.6);
  for (const i of [1, 5]) {
    const x = -6.5 - HALF + i * CL;
    at(x, -0.2, 0.4, 0.7, 's', 0.6);
  }
  for (const i of [1, 2, 4, 5]) at(-6.5 - HALF + (i + (i < 3 ? -0.5 : 0.5)) * CL, -0.55, 1.2, 0.6, 'g', 0.8);
  for (const x of [-1.82, -11.18]) at(x, -0.2, 0.4, 0.7, 's', 0.7);
}
export const car = {
  kind: 'tank',
  runs,
  weather: 0.45,
  height: 4.4,
  halfW: 1.55,
  params: [0.63, 0.15, 0.35, 0.3, 0, 1, 0],
  build: B.lighter(build),
};
