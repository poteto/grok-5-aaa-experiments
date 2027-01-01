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
  hash,
  setc,
  keep,
  norm,
} = B;

const RED = [0.44, 0.21, 0.16],
  DUST = [0.52, 0.45, 0.38],
  SPILL = [0.55, 0.4, 0.28],
  BARE = [0.63, 0.63, 0.62];
const fy = 1.27,
  top = 2.5,
  hw = 1.3,
  NP = 6,
  NB = 9;
const ORES = [
  [0.52, 0.3, 0.19],
  [0.56, 0.4, 0.25],
  [0.38, 0.27, 0.2],
  [0.45, 0.44, 0.42],
  [0.35, 0.34, 0.33],
  [0.6, 0.5, 0.36],
  [0.47, 0.35, 0.26],
  [0.54, 0.52, 0.49],
];
const MAL = [0.38, 0.45, 0.41],
  GLINT = [0.62, 0.56, 0.46];
//
const CX = -6.5,
  CONES = [
    [CX + 3.3, 0.12, 1.5, 0.62, 0.8],
    [CX - 0.2, -0.1, 1.7, 0.62, 0.78],
    [CX - 3.5, 0.1, 1.4, 0.62, 0.8],
  ];
/*                                                                                   */
const paintLeft = (x) => {
  const t = CX - x;
  return t < 0 ? lerp(0.8, 0.04, sstep(1.4, 2.8, -t)) : lerp(0.8, 0.45, sstep(2.5, 5.5, t));
};

function wall(g, lod, dc, half, bays, seed, isSide, side) {
  const Q = rng(seed),
    y0 = fy - 0.08,
    ph = (top - y0) / NP;
  const st = Array.from({ length: bays + 1 }, (_, i) => lerp(-half + 0.08, half - 0.08, i / bays));
  const amp = isSide ? 0.13 : 0.04;
  const cxOf = (u) => (isSide ? CX + side * u : side > 0 ? -0.4 : -12.6);
  const heapAt = (u) => {
    if (!isSide) return 0.3;
    const x = CX + side * u;
    let m = 0;
    for (const c of CONES) m = Math.max(m, Math.exp(-(((x - c[0]) / 1.6) ** 2)));
    return m;
  };
  const left = (u, v) =>
    paintLeft(cxOf(u)) + (fbm(cxOf(u) * 0.7 + u * 0.3, v * 1.2, seed) - 0.5) * 0.4 - 0.12 * sstep(top - 0.5, top, v);
  //
  const glob = (u, v) => {
    const t = (u + half) / (2 * half),
      h = (v - y0) / (top - y0);
    return (
      amp *
      Math.min(1, Math.sin(PI * Math.min(1, Math.max(0, t))) * 1.8) *
      (0.2 + 0.8 * Math.min(1.1, h)) *
      (0.45 + 0.55 * heapAt(u))
    );
  };
  const bayOf = (u) => {
    let k = 0;
    while (k < bays - 1 && u > st[k + 1]) k++;
    return k;
  };
  const bow = (u, v) => {
    const k = bayOf(u),
      t = Math.min(1, Math.max(0, (u - st[k]) / (st[k + 1] - st[k])));
    return glob(u, v) + 0.035 * Math.sin(PI * t) * (0.4 + 0.8 * hash(k, Math.floor((v - y0) / ph), seed));
  };
  const dust = (u, v, c) => {
    const n = fbm(u * 1.3, v * 0.8, seed),
      run = vn(u * 5, 0.3, seed + 1);
    const hp = heapAt(u),
      d =
        sstep(top - 0.4 - hp * 0.6, top, v + (run - 0.5) * 0.8) * (0.2 + 0.3 * hp) +
        sstep(fy + 0.4, fy - 0.1, v) * 0.25 +
        (n - 0.5) * 0.25;
    return shade(mixc(c, mixc(DUST, SPILL, hp * 0.6), Math.max(0, Math.min(0.7, d))), 0.88 + 0.24 * n);
  };
  const doors = isSide ? [2, 4, 6] : [];
  const letterBays = isSide ? [3, 5] : [];
  const isLet = (k, p) => letterBays.includes(k) && p >= 1 && p <= 4;
  if (lod === 2) {
    S(g, K.BOARDS, RED, 0.8);
    wpanel(g, -half, y0, half, top, 0, {
      dir: 'h',
      uvk: 0.1 / ph,
      nu: isSide ? 12 : 1,
      nv: 3,
      warp: glob,
      col: (u, v) => dust(u, v, mixc(BARE, RED, Math.min(1, left(u, v) * 1.2))),
    });
  } else {
    S(g, K.WOOD, [0.15, 0.12, 0.1], 0.8, 0.4);
    wpanel(g, -half, y0, half, top, -0.03, { dir: 'h', nu: bays, nv: 1, warp: glob });
    for (let p = 0; p < NP; p++) {
      let k = 0;
      while (k < bays) {
        let e = Math.min(bays, k + 1 + Math.floor(Q() * 2.6));
        const clean = isLet(k, p);
        if (clean) e = k + 1;
        else
          for (let m = k + 1; m < e; m++)
            if (isLet(m, p)) {
              e = m;
              break;
            }
        const u0 = k ? st[k] : -half,
          u1 = e < bays ? st[e] : half;
        const r = Q(),
          r2 = Q(),
          keepP = left((u0 + u1) / 2, y0 + (p + 0.5) * ph);
        let c,
          kind = K.PWOOD,
          wr = 0.8 + Q() * 0.2,
          dk = 1,
          scour = 0.5;
        if (clean || r < keepP) {
          c = shade(mixc(RED, [0.52, 0.33, 0.28], r2 * 0.5), 0.88 + Q() * 0.24);
          scour = clean ? 0.15 : 0.25 + (1 - keepP) * 0.5;
          if (clean) wr = 0.6;
        } else if (r2 < 0.07 && !clean) {
          kind = K.WOOD;
          c = shade([0.66, 0.54, 0.4], 0.9 + Q() * 0.15);
          wr = 0.5;
          dk = 0.6;
        } else if (r2 < 0.14) {
          c = [0.36, 0.27, 0.22];
          wr = 0.7;
          scour = 0.2;
        } else {
          kind = K.WOOD;
          c = shade(mixc(BARE, [0.52, 0.48, 0.44], Q() * 0.6), 0.88 + Q() * 0.22);
          wr = 0.95;
          dk = 0.6;
        }
        S(g, kind, c, wr);
        const a = y0 + p * ph + 0.008,
          b = a + ph - 0.016,
          ch = 0.014,
          tilt = (Q() - 0.5) * 0.03,
          uo = Q() * 9,
          sag = (Q() - 0.5) * 0.025;
        const rows =
          lod === 0
            ? [
                [a, -ch, -0.7, 0.5],
                [a + ch, 0, 0, 1],
                [(a + b) / 2, 0, 0, 1],
                [b - ch, 0, 0, 1],
                [b, -ch, 0.7, 0.6],
              ]
            : [
                [a - 0.004, 0, 0, 1],
                [b + 0.004, 0, 0, 1],
              ];
        const n = (e - k) * (lod === 0 ? 6 : 3);
        //
        const tone = (u, v) => {
          let cc = c;
          if (kind === K.PWOOD)
            cc = mixc(c, BARE, sstep(0.62 - scour * 0.5, 0.8 - scour * 0.4, vn(u * 1.6 + uo, v * 9, seed)) * 0.75);
          else cc = mixc(c, RED, sstep(0.68, 0.85, vn(u * 2 + uo, v * 8, seed + 3)) * 0.5 * keepP * 2);
          return mixc(cc, dust(u, v, cc), dk);
        };
        const vm = (a + b) / 2,
          st5 = [];
        for (let i = 0; i <= n; i++) {
          const u = lerp(u0, u1, i / n);
          st5.push([
            u,
            bow(u, vm),
            (bow(u + 0.05, vm) - bow(u - 0.05, vm)) / 0.1,
            (glob(u, vm + 0.1) - glob(u, vm - 0.1)) / 0.2,
            sag * Math.sin((i / n) * PI),
          ]);
        }
        const strip = (r0, r1, step = 1) => {
          const base = g.nv,
            m = r1 - r0 + 1;
          let cnt = 0;
          for (let i = 0; ; i = Math.min(n, i + step)) {
            const [u, w, dw, dv, sg] = st5[i];
            cnt++;
            for (let rr = r0; rr <= r1; rr++) {
              const q = rows[rr],
                f = (q[0] - a) / (b - a) - 0.5,
                cc = tone(u, q[0]);
              setc(g, q[2] ? shade(cc, 0.75) : cc, q[3]);
              B.V(g, u, q[0] + sg, w + q[1] + f * tilt, -dw, q[2] - dv - tilt * 5, 1, u + uo, q[0], q[2] ? 0.8 : 0);
            }
            if (i === n) break;
          }
          for (let i = 0; i < cnt - 1; i++)
            for (let j = 0; j < m - 1; j++) {
              const kk = base + i * m + j;
              g.quad(kk, kk + m, kk + m + 1, kk + 1);
            }
        };
        if (lod === 0) {
          strip(0, 1, 2);
          strip(1, 3);
          strip(3, 4, 2);
        } else strip(0, 1);
        k = e;
      }
    }
  }
  //
  S(g, K.WOOD, mixc(B.OLDWOOD, DUST, 0.4), 0.8, 0.7);
  wpanel(g, -half, top - 0.6, half, top, -0.07, { dir: 'h', back: true, nu: lod < 2 ? bays : 1, warp: glob });
  //
  const capN = lod === 2 ? 1 : bays;
  for (let i = 0; i < capN; i++) {
    const u0 = lerp(-half - 0.02, half + 0.02, i / capN),
      u1 = lerp(-half - 0.02, half + 0.02, (i + 1) / capN);
    S(g, K.WOOD, mixc(shade(B.OLDWOOD, 0.9 + Q() * 0.2), DUST, 0.45), 0.8);
    const w0 = glob(u0, top) - 0.02,
      w1 = glob(u1, top) - 0.02;
    g.beam(
      [u0, top + 0.03, w0],
      [u1, top + 0.03, w1],
      0.18,
      0.07,
      0.014,
      lod === 1 ? { ext: 0.005, skip: (i ? '-x' : '') + (i < capN - 1 ? '+x' : '') } : { ext: 0.005 },
    );
  }
  //
  const SQ = rng(seed * 7 + 1);
  st.forEach((u, i) => {
    const lean = (SQ() - 0.5) * 0.08,
      wb = glob(u, fy) + 0.055,
      wt = glob(u, top) + 0.06,
      kindI = Math.floor(SQ() * 5),
      ht = top + 0.04 + SQ() * 0.14,
      wd = 0.13 + SQ() * 0.05;
    const at = (v) => {
      const t = (v - fy + 0.36) / (ht + 0.36 - fy);
      return [u + lean * t, v, lerp(wb, wt, t)];
    };
    const pick = () => {
      const r = SQ() + (0.5 - paintLeft(cxOf(u))) * 0.5;
      return r < 0.4
        ? [K.PWOOD, shade(RED, 0.8 + SQ() * 0.35)]
        : r < 0.75
          ? [K.WOOD, shade(BARE, 0.85 + SQ() * 0.2)]
          : r < 0.9
            ? [K.WOOD, [0.64, 0.52, 0.38]]
            : [K.PWOOD, [0.33, 0.25, 0.2]];
    };
    const seg = (va, vb, m, w = wd, d = 0.11) => {
      S(g, m[0], m[1], 0.85);
      const v0 = g.nv;
      g.beam(at(va), at(vb), w, d, 0.016, { up: [0, 0, 1], sub: lod === 0 ? 0.9 : 0 });
      B.recolor(g, v0, (p, n, cc) => dust(u, p[1], cc));
    };
    const m1 = pick(),
      m2 = pick(),
      sv = fy + 0.3 + SQ() * 0.5;
    if (kindI === 0 && lod < 2) {
      //
      S(g, K.RUST, [0.42, 0.3, 0.24], 0.8);
      g.beam(at(fy - 0.36), at(ht), 0.16, 0.03, 0.004, { up: [0, 0, 1] });
      for (const o of [-0.07, 0.07]) {
        const A = at(fy - 0.36),
          Bp = at(ht);
        g.beam([A[0] + o, A[1], A[2] + 0.02], [Bp[0] + o, Bp[1], Bp[2] + 0.02], 0.025, 0.1, 0.004, { up: [0, 0, 1] });
      }
    } else if (kindI <= 2 && lod < 2) {
      //
      seg(fy - 0.36, sv, m1);
      seg(sv + 0.01, ht, m2, wd * 0.9);
      iron(g, B.RUSTY, 0.8);
      const M = at(sv);
      for (const o of [-1, 1])
        bx(
          g,
          M[0] + (o * wd) / 2 - 0.008,
          sv - 0.22,
          M[2] - 0.05,
          M[0] + (o * wd) / 2 + 0.008,
          sv + 0.22,
          M[2] + 0.05,
          0,
          lod ? { skip: (o > 0 ? '-x' : '+x') + '-z+y-y' } : undefined,
        );
      bx(
        g,
        M[0] - wd * 0.4,
        sv - 0.18,
        M[2] + 0.05,
        M[0] + wd * 0.4,
        sv + 0.18,
        M[2] + 0.065,
        0.003,
        lod ? { skip: '-z-x+x-y' } : undefined,
      );
      for (const o of [-0.12, 0.12]) B.nut(g, [M[0], sv + o, M[2] + 0.065], [0, 0, 1], 0.02);
    } else if (kindI === 3 && lod < 2) {
      //
      seg(fy - 0.36, ht, m1, wd * 0.85);
      S(g, m2[0], m2[1], 0.8);
      const A = at(fy - 0.2),
        Bp = at(top - 0.25);
      g.beam([A[0] - 0.12, A[1], A[2] - 0.01], [Bp[0] - 0.12, Bp[1], Bp[2] - 0.01], 0.1, 0.08, 0.012, {
        up: [0, 0, 1],
      });
    } else seg(fy - 0.36, ht, m1);
    iron(g, B.RUSTY, 0.8);
    if (lod < 2) {
      wbox(g, u - 0.095, fy - 0.33, u + 0.095, fy - 0.1, -0.02, wb + 0.07, 0.008, { skip: '-z' });
      const T = at(top - 0.1);
      wbox(g, T[0] - 0.085, top - 0.13, T[0] + 0.085, top - 0.06, T[2] - 0.06, T[2] + 0.068, 0.004, { skip: '-z' });
      if (lod === 0)
        for (let p = 0; p < NP; p++) {
          const M = at(y0 + (p + 0.5) * ph);
          B.nut(g, [M[0], M[1], M[2] + 0.055], [0, 0, 1], 0.018);
        }
      if (i > 0 && i < bays) {
        const tu = u + 0.12;
        keep(g, () => rod(g, [tu, fy - 0.4, wb - 0.01], [tu, top + 0.1, wt - 0.01], lod ? 0.016 : 0.013, 5));
        bx(
          g,
          tu - 0.04,
          top + 0.05,
          wt - 0.08,
          tu + 0.04,
          top + 0.075,
          wt + 0.03,
          0,
          lod ? { skip: '-y-z' } : undefined,
        );
        bx(g, tu - 0.04, fy - 0.4, -0.05, tu + 0.04, fy - 0.36, wb + 0.03, 0, lod ? { skip: '-z' } : undefined);
      }
    }
  });
  if (!isSide) {
    iron(g, B.RUSTY);
    for (let i = 0; i < 3; i++) B.grabI(g, -1.05, fy + 0.2 + i * 0.38, -0.62, fy + 0.2 + i * 0.38, 0.14);
    wdecal(g, dc, 0, fy + 0.85, 0.6, 0.2, 'hbGonNum', [0.85, 0.82, 0.75], 0.03, { nu: 3, warp: (u, v) => bow(u, v) });
    return st;
  }
  //
  for (const [k, d] of [
    [0, 1],
    [bays - 1, -1],
  ]) {
    const ua = d > 0 ? st[k] + 0.1 : st[k + 1] - 0.1,
      ub = d > 0 ? st[k + 1] - 0.1 : st[k] + 0.1;
    if (paintLeft(cxOf(ua)) < 0.3) S(g, K.WOOD, BARE, 0.9);
    else S(g, K.PWOOD, shade(RED, 0.9), 0.85);
    g.beam([ua, fy + 0.05, glob(ua, fy) + 0.05], [ub, top - 0.1, glob(ub, top) + 0.05], 0.13, 0.07, 0.012, {
      up: [0, 0, 1],
    });
  }
  //
  for (const k of doors) {
    const a = st[k] + 0.16,
      b = st[k + 1] - 0.12,
      v0 = fy + 0.02,
      v1 = fy + 0.66,
      w = bow((a + b) / 2, fy + 0.4) + 0.012;
    S(g, K.RUBBER, [0.08, 0.06, 0.05], 0.5, 0.5);
    wpanel(g, a - 0.02, v0 - 0.02, b + 0.02, v1 + 0.02, w);
    const n = lod === 2 ? 1 : 4;
    for (let i = 0; i < n; i++) {
      const bare = Q() > paintLeft(cxOf(a)) + 0.1;
      S(g, bare ? K.WOOD : K.PWOOD, dust(a, v0 + 0.3, shade(bare ? BARE : RED, 0.85 + Q() * 0.25)), 0.85);
      const p0 = lerp(v0, v1, i / n),
        p1 = lerp(v0, v1, (i + 1) / n);
      wbox(g, a, p0 + 0.005, b, p1 - 0.005, w - 0.03, w + 0.03, 0.008, {
        grain: 0,
        skip: lod === 1 ? '-z' + (i ? '-y' : '') + (i < n - 1 ? '+y' : '') : '-z',
      });
    }
    iron(g, B.RUSTY, 0.7);
    for (const u of [a + 0.18, b - 0.18]) {
      if (lod === 2) {
        wpanel(g, u - 0.04, v0, u + 0.04, v1 + 0.1, w + 0.04);
        continue;
      }
      wbox(g, u - 0.035, v0 + 0.05, u + 0.035, v1 + 0.14, w + 0.03, w + 0.045, 0.004);
      B.cylX(g, u - 0.07, u + 0.07, v1 + 0.02, w + 0.06, 0.03, 8, lod ? { caps: false, n: 4 } : undefined);
      wbox(g, u - 0.06, v0 - 0.14, u + 0.06, v0 + 0.06, w - 0.02, w + 0.08, 0.008);
      for (let i = 0; i < 4; i++) B.nut(g, [u, v0 + 0.15 + i * 0.15, w + 0.045], [0, 0, 1], 0.015);
    }
    if (lod < 2) {
      wbox(g, a, v0 + 0.3, b, v0 + 0.36, w + 0.03, w + 0.042, 0.003);
    }
  }
  //
  if (lod < 2) {
    iron(g, B.IRON, 0.7);
    keep(g, () => rod(g, [st[2] - 0.3, fy - 0.42, 0.0], [st[7] + 0.5, fy - 0.42, 0.0], 0.028, 6, true));
    for (let k = 2; k <= 7; k++)
      bx(g, st[k] - 0.03, fy - 0.46, -0.06, st[k] + 0.03, fy - 0.3, 0.04, 0, lod ? { skip: '+y-z' } : undefined);
    B.cylX(g, st[7] + 0.4, st[7] + 0.46, fy - 0.42, 0, 0.1, 10);
    g.beam([st[7] + 0.48, fy - 0.42, 0.02], [st[7] + 0.9, fy - 0.2, 0.06], 0.04, 0.03, 0.004);
    for (const k of doors) {
      const u = (st[k] + st[k + 1]) / 2;
      B.links(
        g,
        [
          [u, fy - 0.42, 0.02],
          [u, fy - 0.2, 0.1],
          [u, fy + 0.05, bow(u, fy) + 0.06],
        ],
        0.07,
        0.01,
      );
    }
  }
  //
  if (lod < 2)
    [
      [7, 0.5, 0],
      [4, 0.98, 1],
      [1, 0.7, 2],
      [6, 0.98, 0],
      [1, 0.3, 1],
      [7, 0.95, 1],
    ].forEach(([k, dv, t], i) => {
      const u = lerp(st[k] + 0.4, st[k + 1] - 0.4, Q()),
        v = fy + dv,
        w = bow(u, v) + 0.005;
      g.with(xfMul(xfT(u, v, w), xfRZ((Q() - 0.5) * (t === 1 ? 0.9 : 0.12))), () => {
        if (t === 0) {
          S(g, K.RUST, [0.42, 0.3, 0.24], 0.8);
          wbox(g, -0.32, -0.15, 0.32, 0.15, -0.02, 0.015, 0.003);
          iron(g);
          for (const a of [-0.27, 0, 0.27]) for (const b of [-0.11, 0.11]) B.nut(g, [a, b, 0.015], [0, 0, 1], 0.016);
        } else if (t === 1) {
          S(g, K.WOOD, [0.66, 0.54, 0.4], 0.5);
          wbox(g, -0.45, -0.08, 0.45, 0.08, -0.02, 0.035, 0.006, { grain: 0 });
          iron(g);
          for (const a of [-0.38, 0.38]) B.nut(g, [a, 0, 0.035], [0, 0, 1], 0.014);
        } else {
          S(g, K.WOOD, [0.55, 0.52, 0.47], 0.8);
          for (const a of [-0.25, 0.25]) wbox(g, a - 0.07, -0.24, a + 0.07, 0.24, -0.02, 0.035, 0.006, { grain: 1 });
        }
      });
    });
  //
  if (lod < 2) {
    S(g, K.GRAVEL, SPILL, 0.5);
    for (let i = 0; i < (lod ? 26 : 60); i++) {
      const u = lerp(-half + 0.3, half - 0.3, Q()),
        hp = heapAt(u);
      if (Q() > hp * 1.1 + 0.1) continue;
      const inL = letterBays.some((k) => u > st[k] && u < st[k + 1]);
      if (inL && Q() < 0.6) continue;
      if (paintLeft(cxOf(u)) < 0.3 && Q() < 0.6) continue;
      const L = inL ? 0.15 + Q() * 0.15 : 0.25 + Q() * (0.4 + hp * 0.8),
        c = mixc(SPILL, Q() < 0.5 ? [0.52, 0.32, 0.2] : [0.48, 0.45, 0.41], 0.3 + Q() * 0.4);
      X.run(
        g,
        (s, t) => {
          const uu = u + s,
            v = top - t * L;
          return [
            [uu, v, bow(uu, v) + 0.016],
            [0, 0, 1],
          ];
        },
        0.07 + Q() * 0.16,
        Q,
        { col: (t) => mixc(c, mixc(mixc(BARE, RED, paintLeft(cxOf(u))), DUST, 0.4), t * 0.8), drift: -side * 0.06, L },
      );
    }
  }
  //
  iron(g, B.RUSTY);
  const gu = (st[bays - 1] + st[bays]) / 2;
  for (let i = 0; i < 3; i++) B.grabI(g, gu - 0.22, fy + 0.2 + i * 0.38, gu + 0.22, fy + 0.2 + i * 0.38, 0.2);
  B.step(g, gu, fy - 0.33, 0.42, 0.42, 0.08);
  B.step(g, -gu, fy - 0.33, 0.42, 0.42, 0.08);
  //
  const mid = (k) => (st[k] + st[k + 1]) / 2 + 0.03,
    o = { nu: lod === 2 ? 1 : 4, nv: 2, warp: (u, v) => (lod === 2 ? glob(u, v) : bow(u, v)) },
    off = [0.022, 0.03, 0.04][lod],
    INK = [0.78, 0.75, 0.68];
  wdecal(g, dc, mid(3), fy + 0.82, 0.95, 0.32, 'hbGonRoad', INK, off, o);
  wdecal(g, dc, mid(3), fy + 0.45, 0.9, 0.3, 'hbGonNum', INK, off, o);
  wdecal(g, dc, mid(5), fy + 0.75, 0.8, 0.4, 'hbGonData', INK, off, o);
  if (lod < 2) wdecal(g, dc, mid(5), fy + 0.35, 0.55, 0.27, 'hbChalk', [0.8, 0.8, 0.76], off, o);
  return st;
}

function build(g, lod, dc, sp) {
  B.resetSeed(61);
  const L = sp.length,
    x0 = -0.42,
    x1 = -(L - 0.42),
    cx = (x0 + x1) / 2,
    half = (x0 - x1) / 2;
  B.chassis(g, sp, x0, x1, { fy, hw, depth: 0.3, frame: [0.3, 0.17, 0.12], seed: 31, truck: 'cast', queen: 0.26 });
  B.bothSides(g, cx, hw, (s) => wall(g, lod, dc, half, NB, 17 + s, true, s));
  B.bothEnds(g, x0, x1, (d) => wall(g, lod, dc, hw, 3, 29 + d, false, d));
  //
  if (lod < 2) {
    iron(g, B.RUSTY, 0.7);
    for (const x of [x0, x1])
      for (const s of [-1, 1])
        for (const y of [fy + 0.25, fy + 0.7, top - 0.2])
          bx(
            g,
            x - 0.13,
            y - 0.05,
            s * hw - 0.13,
            x + 0.13,
            y + 0.05,
            s * hw + 0.13,
            0.006,
            lod ? { skip: (x === x0 ? '-x' : '+x') + (s > 0 ? '-z' : '+z') } : undefined,
          );
  }
  //
  const a = x0 - 0.06,
    b = x1 + 0.06,
    w = hw - 0.06;
  const base = top - 0.22;
  const subs = CONES.flatMap((c, i) => [
    [c[0] + 1.2 * (i % 2 ? -1 : 1), c[1] + 0.4, c[2] * 0.7, 0.62, 0.9],
    [c[0] - 1.3 * (i % 2 ? -1 : 1), c[1] - 0.45, c[2] * 0.62, 0.62, 0.9],
  ]);
  const all = [...CONES, ...subs];
  const H = (x, z) => {
    let h = 0.25 + 0.15 * vn(x * 0.8, z, 2);
    for (let i = 0; i < all.length; i++) {
      const C = all[i],
        px = C[0],
        pz = C[1],
        A = C[2],
        s = C[3],
        dx = (x - px) * C[4],
        dz = (z - pz) * 0.85,
        r2 = dx * dx + dz * dz;
      //
      const lim = (A + 0.12 + 0.35 - h) / s;
      if (lim < 0 || r2 * 0.59 + 0.08 > lim * lim) continue;
      const an = Math.atan2(dz, dx);
      const d =
        Math.sqrt(r2) *
        (1 + 0.1 * Math.sin(an * 3 + px) + 0.07 * Math.sin(an * 5 + pz * 9) + 0.12 * (vn(an * 2 + 9, px, 4) - 0.5));
      const c = A - s * Math.sqrt(d * d + 0.08) + 0.12,
        k = 0.35,
        m = Math.max(k - Math.abs(h - c), 0) / k;
      h = Math.max(h, c) + m * m * k * 0.25;
    }
    const edge = Math.min(x - b, a - x, w - Math.abs(z));
    h = Math.min(h, 0.22 + edge * 1.3);
    return base + h + (fbm(x * 1.7, z * 1.7, 5) - 0.5) * 0.22 * Math.min(1, h * 2);
  };
  //
  const ZC = [
    [0.58, 0.31, 0.18],
    [0.37, 0.37, 0.38],
    [0.72, 0.6, 0.43],
  ];
  const zoneW = (x, z) => {
    const q = x + (fbm(x * 0.9, z * 1.1, 11) - 0.5) * 3;
    return [sstep(CX + 1.0, CX + 2.2, q), sstep(CX - 1.4, CX - 2.6, q)];
  };
  const green = (x, z) => sstep(0.63, 0.71, fbm(x * 1.6 + 3, z * 1.8, 21));
  const oreCol = (x, z, hh, gr) => {
    const [r, t] = zoneW(x, z),
      m = fbm(x * 2.1, z * 2.3, 12);
    let c = mixc(mixc(ZC[1], ZC[0], r), ZC[2], t);
    c = mixc(c, [0.34, 0.27, 0.22], sstep(0.5, 0.72, m) * 0.5);
    //
    const val =
      lerp(0.76, 1.18, sstep(0.4, 1.5, (hh ?? H(x, z)) - base)) *
      lerp(0.8, 1.2, sstep(0.35, 0.65, fbm(x * 1.1 + 7, z * 1.4, 31)));
    return shade(mixc(c, mixc(MAL, c, 0.3), (gr ?? green(x, z)) * 0.8), val);
  };
  const nx = [80, 44, 24][lod],
    nz = [18, 10, 6][lod];
  S(g, K.GRAVEL, [0.45, 0.33, 0.25], 0.5);
  const v0 = g.nv;
  if (lod < 2) {
    //
    const G = (x, z) => (vn(x * 9, z * 9, 9) - 0.5) * 0.08,
      ex = 1e-3 * (a - b),
      ez = 2e-3 * w,
      W = nx + 1;
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const x = lerp(b, a, i / nx),
          z = lerp(-w, w, j / nz),
          h = H(x, z),
          y = h + G(x, z),
          q = 0.02;
        const xa_ = Math.max(b, x - ex),
          xb_ = Math.min(a, x + ex),
          za_ = Math.max(-w, z - ez),
          zb_ = Math.min(w, z + ez);
        const sx = (H(x + q, z) - H(x - q, z)) / (2 * q) + (G(xb_, z) - G(xa_, z)) / (xb_ - xa_),
          sz = (H(x, z + q) - H(x, z - q)) / (2 * q) + (G(x, zb_) - G(x, za_)) / (zb_ - za_);
        const e = Math.min(x - b, a - x, w - Math.abs(z)),
          c = oreCol(x, z, h);
        B.setc4(g, c[0] * 0.85, c[1] * 0.85, c[2] * 0.85, 0.6 + 0.4 * sstep(0, 0.6, e));
        B.V(g, x, y, z, -sx, 1, -sz, x + y * 0.5, z + y * 0.6);
      }
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = v0 + j * W + i;
        g.quad(k, k + 1, k + W + 1, k + W);
      }
  } else {
    g.grid(
      nx,
      nz,
      (u, v) => {
        const x = lerp(b, a, u),
          z = lerp(-w, w, v);
        return [
          x,
          H(x, z) + (lod < 2 ? (vn(x * 9, z * 9, 9) - 0.5) * 0.08 : (hash(u * 99, v * 99, 1) - 0.5) * 0.12),
          z,
        ];
      },
      { flip: true, uv: (u, v, p) => [p[0] + p[1] * 0.5, p[2] + p[1] * 0.6] },
    );
    B.recolor(g, v0, (p) => {
      const e = Math.min(p[0] - b, a - p[0], w - Math.abs(p[2]));
      let c = oreCol(p[0], p[2]);
      if (lod === 2) c = shade(c, 0.85 + 0.35 * hash(p[0] * 10, p[2] * 10, 3));
      return [...shade(c, lod === 2 ? 1.0 : 0.85), 0.6 + 0.4 * sstep(0, 0.6, e)];
    });
  }
  for (const s of [1, -1]) {
    const n = lod === 2 ? 6 : 16,
      bb = g.nv;
    for (let i = 0; i <= n; i++) {
      const x = lerp(b, a, i / n);
      setc(g, shade(oreCol(x, s * w), 0.8));
      g.v([x, H(x, s * w), s * w], [0, 1, 0], x, 0);
      g.v([x, top - 0.4, s * (hw + 0.1)], [0, 1, 0], x, 0.2);
    }
    for (let i = 0; i < n; i++) g.quad(bb + i * 2, bb + i * 2 + 1, bb + i * 2 + 3, bb + i * 2 + 2);
  }
  const lib = B.rockLib(7, lod === 0 ? 20 : 12, lod),
    libS = lod === 0 ? B.rockLib(8, 12, 1) : lib;
  //
  const BIG = [
    [3.0, 0.5, 0.24],
    [4.3, -0.3, 0.2],
    [0.5, 0.55, 0.26],
    [-0.6, -0.2, 0.22],
    [-1.6, 0.6, 0.19],
    [-3.2, 0.45, 0.23],
    [-4.4, -0.4, 0.2],
  ];
  BIG.forEach(([x, z, r], k) => {
    const X0 = CX + x,
      c = oreCol(X0, z),
      R2 = rng(300 + k);
    const pal = {
      a: shade(c, 1.15),
      b: shade(mixc(c, [0.4, 0.36, 0.32], 0.4), 0.75),
      c: k === 2 || k === 5 ? mixc(MAL, c, 0.35) : [0.62, 0.52, 0.4],
      ck: k === 2 || k === 5 ? 0.2 : 0.2,
      g: GLINT,
      gk: 0.03,
    };
    X.boulder(g, [X0, H(X0, z) + r * 0.2, z], r, R2, lib, pal, { ymax: 4.5, parts: 2, sc: [1.2, 0.85, 1] });
  });
  //
  const Q = rng(606),
    N = [1900, 560, 60][lod];
  for (let i = 0; i < N; i++) {
    const x = lerp(b + 0.08, a - 0.08, Q()),
      z = lerp(-w + 0.08, w - 0.08, Q()),
      h = H(x, z);
    const low = 1 - sstep(0.3, 1.2, h - base);
    const r = (0.035 + 0.085 * Q() ** 1.8) * (0.85 + 0.35 * low) * [1, 1.5, 2.6][lod];
    const gn = green(x, z),
      oc = oreCol(x, z, h, gn);
    let c = Q() < 0.75 ? mixc(oc, ORES[Math.floor(Q() * ORES.length)], 0.35) : ORES[Math.floor(Q() * ORES.length)];
    let c2 = ORES[Math.floor(Q() * ORES.length)],
      mx = 0.3;
    const gr = Q(),
      gk = 0.02 + gn * 0.5;
    if (gr < gk) {
      c = mixc(MAL, c, 0.3 + Q() * 0.3);
      c2 = [0.45, 0.4, 0.34];
      mx = 0.5;
    } else if (gr < gk + 0.03) {
      c2 = MAL;
      mx = 0.4;
    }
    c = shade(c, 0.78 + Q() * 0.54);
    const gl = Q() < 0.025 && lod < 2;
    if (gl) {
      c = mixc(GLINT, [0.6, 0.58, 0.55], Q() * 0.5);
      S(g, K.METAL, c, 0.35);
      c2 = c;
    } else S(g, K.STONE, c, 0.3);
    const L2 = r > 0.12 ? lib : libS,
      T = L2[Math.floor(Q() * L2.length)];
    const zz = Math.max(-w + r, Math.min(w - r, z));
    B.rock(
      g,
      T,
      [x, h - r * 0.2, zz],
      B.rockM(Q, r, 0.8),
      c,
      Q,
      lod === 2
        ? { r, col2: c2, mix: mx }
        : {
            r,
            col2: c2,
            mix: mx,
            k: lod ? (r > 0.14 ? 3 : 2) : r > 0.11 ? 99 : r > 0.08 ? 4 : 3,
            cut2: -0.4,
            floor: h - r * 0.3,
          },
    );
  }
  //
  if (lod < 2)
    for (let i = 0; i < 16; i++) {
      const c = CONES[i % 3],
        x = c[0] + (Q() - 0.5) * 2.4,
        s = i % 2 ? 1 : -1,
        col = oreCol(x, s);
      S(g, K.STONE, col, 0.5);
      B.rock(g, libS[i % libS.length], [x, top + 0.1, s * (hw + 0.08)], B.rockM(Q, 0.05, 0.4), col, Q, {
        r: 0.05,
        k: lod ? 2 : 3,
      });
    }
  B.brake(g, x1 - 0.22, fy - 0.45, top + 0.85, 0.85, 0.21);
  if (lod < 2) {
    S(g, K.WOOD, B.GREYWOOD, 0.7);
    bx(g, x1 - 0.36, fy + 0.5, 0.5, x1 - 0.1, fy + 0.55, 1.2, 0.005);
    iron(g);
    for (const y of [fy + 0.3, top - 0.3]) bx(g, x1 - 0.24, y, 0.83, x1, y + 0.04, 0.87, 0);
  }
  //
  for (const s of [1, -1]) {
    iron(g, B.RUSTY, 0.7);
    for (const [k, x] of [
      [0, cx + 2.6],
      [1, cx - 2.9],
    ])
      X.swing(g, [x, fy - 0.4, s * (hw + 0.02)], 2.5, 0.1 + k * 0.4 + s * 0.1, () =>
        X.heavyChain(
          g,
          [
            [x, fy - 0.4, s * (hw + 0.02)],
            [x - 0.02, fy - 0.65, s * (hw + 0.03)],
            [x - 0.05, fy - 0.9, s * (hw + 0.03)],
          ],
          0.12,
          0.016,
        ),
      );
  }
  B.gear(g, sp, 'cast');
}
const runs = [];
for (const s of [1, -1]) {
  for (const c of CONES) {
    const k = c[0] > -4 ? 0.3 : 0.9;
    runs.push(
      [c[0], top - 0.05, s * (hw + 0.1), 2.6, 1.3, 's', k],
      [c[0] - 0.6, top - 0.05, s * (hw + 0.1), 1.4, 1.1, 'g', 0.6],
    );
  }
  for (let i = 3; i < 9; i++)
    runs.push([-1.1 - i * 1.35, top - 0.05, s * (hw + 0.08), 0.7, 0.8, i % 3 ? 's' : 'g', 0.7]);
  for (const k of [2, 4, 6]) {
    const u = lerp(-6.0, 6.0, (k + 0.5) / 9);
    runs.push([CX + s * u, fy + 0.02, s * (hw + 0.05), 0.9, 0.6, 's', 1.0]);
  }
}
export const car = {
  kind: 'gondola',
  runs,
  weather: 1.15,
  height: 4.0,
  halfW: 1.55,
  params: [0.44, 0.25, 0.7, 0.85, 0, 1, 0],
  build: B.lighter(build),
};
