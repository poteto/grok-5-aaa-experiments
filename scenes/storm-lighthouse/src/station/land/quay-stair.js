import { LAYOUT as L, rockFloor, terraceR, towerRadius } from '../../teams/geometry/share.js';
import { MAT, rng, clamp, mix, ss, n2, attr, poly, hexa, bond, outline, segD } from './quay-kit.js';
import { STY, stone, block, wall, makeBeds, core } from './quay-stone.js';

const [TX, TZ] = L.tower.c,
  T = L.terrace,
  S = L.stair;
const pol = (a, r) => [TX + Math.cos(a) * r, TZ + Math.sin(a) * r];
const angOf = (p) => Math.atan2(p[1] - TZ, p[0] - TX),
  radOf = (p) => Math.hypot(p[0] - TX, p[1] - TZ);
const l2 = (p, q, u) => [mix(p[0], q[0], u), mix(p[1], q[1], u)];
const d2 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const V = (p, y) => [p[0], y, p[1]];

const shaftR = (y) => (y < L.tower.base ? 11.3 + 1.4 * (1 - Math.exp(-(L.tower.base - y) * 0.28)) : towerRadius(y));

STY.retain = {
  mat: MAT.GRANITE,
  ch: 0.04,
  pillow: 0.01,
  rough: 0.015,
  chip: 0.6,
  chipS: 1.2,
  gap: 0.02,
  push: 0.05,
  tilt: 0.025,
  dep: 0.18,
  step: 0.8,
  vary: 0.13,
  cut: true,
};
STY.ashl = {
  mat: MAT.DRESSED,
  ch: 0.035,
  pillow: 0.006,
  rough: 0.008,
  chip: 0.45,
  chipS: 1.1,
  gap: 0.018,
  push: 0.02,
  tilt: 0.012,
  dep: 0.16,
  step: 0.8,
  vary: 0.1,
  cut: true,
  tint: [1.0, 1.0, 1.0],
};
STY.step = {
  mat: MAT.DRESSED,
  ch: 0.035,
  pillow: -0.006,
  rough: 0.004,
  chip: 0.35,
  gap: 0.014,
  push: 0,
  tilt: 0,
  dep: 0.1,
  step: 1.4,
  vary: 0.08,
  tint: [1.25, 1.25, 1.25],
  wear: 0.9,
};
STY.kerb = {
  mat: MAT.DRESSED,
  ch: 0.06,
  pillow: 0.004,
  rough: 0.005,
  chip: 0.45,
  gap: 0.014,
  push: 0,
  tilt: 0,
  dep: 0.16,
  step: 1.2,
  vary: 0.1,
  wear: 0.5,
};

const CLEAR = S.width / 2 - 0.1,
  KERB = 0.55,
  INNER = 0.45;
const RISE = 0.32,
  BAT = 0.22;

export function buildStair(C, deckAt) {
  const R = (C.R = rng(4242)),
    g = C.g,
    rock = C.rock;
  const P = S.path;
  const deep = (x, z, y) => Math.max(-6, Math.min(y - 12, rockFloor(x, z) - 3, rock(x, z) - 3));
  const heart = (Q, y, inset = 0.1) => {
    core(g, MAT.GRANITE);
    const c = [(Q[0][0] + Q[1][0] + Q[2][0] + Q[3][0]) / 4, (Q[0][1] + Q[1][1] + Q[2][1] + Q[3][1]) / 4];
    const K = Q.map((p) => l2(p, c, Math.min(0.3, inset / (d2(p, c) || 1)))),
      yb = deep(c[0], c[1], typeof y === 'number' ? y : y[0]);
    hexa(g, [...K.map((p) => V(p, yb)), ...K.map((p, i) => V(p, (typeof y === 'number' ? y : y[i]) - 0.08))]);
  };
  const retain = (pts, top, o = {}) => {
    const O = outline(pts, o.right ?? true),
      ref = o.ref,
      lo = ref - (o.depth ?? 9);
    const topF = typeof top === 'function' ? top : () => top,
      bat = o.bat ?? BAT;
    const offAt = (s, y) => clamp(topF(s) - y, 0, 9) * bat - 0.03;
    const gnd = (s) => {
      let m = 1e9;
      for (const d of [0.8, 2.0, 3.5]) {
        const q = O.f(s, d);
        m = Math.min(m, rock(q.x, q.z), rockFloor(q.x, q.z));
      }
      return m;
    };
    const cache = [];
    for (let s = 0; s <= O.L + 1; s += 1) {
      const q = Math.min(s, O.L);
      cache.push(clamp(gnd(q) - 1, lo, Math.min(topF(q) - 5.5, topF(q))));
    }
    const bot = (s) => cache[clamp(Math.round(s), 0, cache.length - 1)];
    const beds = o.beds || makeBeds(R, ref, lo, o.course ?? 0.75, -99, 0);
    const st = o.st ?? 'retain';
    wall(C, O, {
      beds,
      top: topF,
      bot,
      foot: (s) => {
        const q = O.f(s);
        return deep(q.x, q.z, topF(s));
      },
      mean: o.mean ?? 1.8,
      core: 0.14,
      coreMat: MAT.GRANITE,
      coreStep: 1.2,
      offAt,
      minH: 0.12,
      style: (s, y, ci) => {
        const q = O.f(s),
          band_ = 1 + 0.07 * Math.sin(Math.floor(ci / 2) * 2.4 + ref);
        return {
          st,
          tone: (0.92 + 0.18 * n2(q.x * 0.13 + 5, y * 0.35 + q.z * 0.1) - 0.12 * ss(1, 6, topF(s) - y)) * band_,
        };
      },
      jump: typeof top === 'function' ? 0 : 0.12,
      vary: 0.42,
      meanAt: (y) => 0.8 + 0.12 * ((((Math.floor(y * 1.7) * 7) % 5) + 5) % 5),
      breaks: o.breaks ?? O.acc.slice(1, -1),
    });
    return O;
  };
  const flags = (A, B, Cc, D, y, o = {}) => {
    const len = Math.max(d2(A, D), d2(B, Cc)),
      n = Math.max(1, Math.round(len / (o.row ?? 1.1)));
    for (let i = 0; i < n; i++) {
      const a = l2(A, D, i / n),
        b = l2(B, Cc, i / n),
        c = l2(B, Cc, (i + 1) / n),
        d = l2(A, D, (i + 1) / n),
        w = d2(a, b);
      if (w < 0.1) continue;
      let f = 0;
      for (const k of bond(R, w, 1.7, 0.35, 0.05)) {
        const f0 = f,
          f1 = (f += k / w);
        stone(C, 'pave', V(l2(a, b, f0), y), V(l2(a, b, f1), y), V(l2(d, c, f1), y), V(l2(d, c, f0), y), [0, 1, 0], {
          back: [0, -1, 0],
          tone: 1.15,
        });
      }
    }
    heart([A, B, Cc, D], y);
  };
  const kerb = (O, s0, s1, base, h, w = KERB, o = {}) => {
    let s = s0;
    const cuts = [s0, ...(o.breaks || []).filter((c) => c > s0 + 0.4 && c < s1 - 0.4), s1];
    for (let i = 0; i < cuts.length - 1; i++) {
      s = cuts[i];
      for (const k of bond(R, cuts[i + 1] - cuts[i], o.len ?? 1.9, 0.3, 0)) {
        const p = s,
          q = (s += k),
          X = (u, d) => {
            const f = O.f(u, d);
            return [f.x, f.z];
          };
        const Q = [X(p, 0.04), X(q, 0.04), X(q, -w), X(p, -w)];
        const hp = base(p) + h(p),
          hq = base(q) + h(q),
          bp = base(p) - 0.62,
          bq = base(q) - 0.62;
        const sd = 5 | (p < s0 + 0.01 ? 8 : 0) | (q > s1 - 0.01 ? 2 : 0);
        block(C, 'kerb', Q, [bp, bq, bq, bp], [hp, hq, hq, hp], sd, { dmg: 0.8 + R(), tone: 1.18, ch: o.ch ?? 0.06 });
        attr(g, MAT.GRANITE, 0.4, 0.2, 0.4, 0.7);
        const c = l2(Q[0], Q[2], 0.5),
          K = Q.map((v) => l2(v, c, 0.12));
        hexa(g, [
          V(K[0], bp - 0.6),
          V(K[1], bq - 0.6),
          V(K[2], bq - 0.6),
          V(K[3], bp - 0.6),
          V(K[0], hp - 0.12),
          V(K[1], hq - 0.12),
          V(K[2], hq - 0.12),
          V(K[3], hp - 0.12),
        ]);
      }
    }
  };
  const pier = (c, tx, tz, y, h, r = 0.48) => {
    const Q = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([a, b]) => [c[0] + (tx * a - tz * b) * r, c[1] + (tz * a + tx * b) * r]);
    block(C, 'kerb', Q, y - 0.6, y + h, 15, { ch: 0.08, dmg: 1 });
    heart(Q, y + h - 0.05, 0.15);
  };
  const frame = (A, B, sg) => {
    const l = Math.hypot(B[0] - A[0], B[2] - A[2]),
      tx = (B[0] - A[0]) / l,
      tz = (B[2] - A[2]) / l,
      nx = -tz * sg,
      nz = tx * sg;
    return {
      x: A[0],
      z: A[2],
      tx,
      tz,
      nx,
      nz,
      l,
      y0: A[1],
      y1: B[1],
      at: (s, t) => [A[0] + tx * s + nx * t, A[2] + tz * s + nz * t],
    };
  };
  const OUT = CLEAR + KERB,
    IN = -CLEAR - INNER;
  const flight = (n, y0, y1, lineA, lineB) => {
    const r = (y1 - y0) / n,
      L_ = (u) => {
        const a = lineA,
          b = lineB;
        return { i: l2(a.i, b.i, u), m: l2(a.m, b.m, u), o: l2(a.o, b.o, u) };
      };
    for (let k = 0; k < n; k++) {
      const a = L_(k / n),
        b = L_((k + 1) / n),
        y = y0 + (k + 1) * r,
        len = d2(a.i, b.i);
      const e = 0.06 / len,
        A0 = l2(a.i, b.i, -e),
        A1 = l2(a.m, b.m, -e),
        B0 = l2(b.i, a.i, -e),
        B1 = l2(b.m, a.m, -e);
      const th = r + 0.16,
        w = d2(A0, A1);
      let f = 0;
      const ks = R() < 0.25 ? [w] : bond(R, w, R.r(1.3, 2.1), 0.3, 0);
      ks.forEach((kk, j) => {
        const f0 = f,
          f1 = (f += kk / w);
        block(
          C,
          'step',
          [l2(A0, A1, f0), l2(A0, A1, f1), l2(B0, B1, f1), l2(B0, B1, f0)],
          y - th,
          y,
          1 | (j === 0 ? 8 : 0),
          { tight: 6, side: 0.62, dmg: R() < 0.2 ? 2 : 0.8 },
        );
      });
      heart([a.i, a.o, l2(b.o, a.o, -0.1), l2(b.i, a.i, -0.1)], y, 0.08);
    }
    return r;
  };
  const U = S.turn,
    ux0 = Math.min(...U.poly.map((p) => p[0])),
    ux1 = Math.max(...U.poly.map((p) => p[0]));
  const f1 = frame(P[0], P[1], 1);
  const X = (f, s) => ({ i: f.at(s, IN), m: f.at(s, CLEAR), o: f.at(s, OUT) });
  f1.a = -0.4;
  f1.b = (ux0 - f1.x) / f1.tx;
  f1.y0 = deckAt(...f1.at(f1.a - 0.5, 0));
  const uz1 = f1.at(f1.b, OUT)[1];
  {
    const A = X(f1, f1.a),
      B = X(f1, f1.b),
      n = Math.round((U.y - f1.y0) / RISE),
      r = flight(n, f1.y0, U.y, A, B);
    const len = d2(A.o, B.o),
      lv = (s) => f1.y0 + r + (U.y - f1.y0 - r) * clamp(s / len);
    const O = retain([A.o, B.o], (s) => lv(s) - r - 0.1, { ref: U.y - 0.4, breaks: [] });
    retain([A.i, B.i], (s) => lv(s) - r * 0.9, { ref: U.y - 0.4, right: false, breaks: [], depth: 8 });
    const kh = (s) => mix(0.18, 0.34, ss(0, 5, s));
    kerb(O, 0.9, len, lv, kh);
    pier(f1.at(f1.a + 0.5, CLEAR + KERB / 2 - 0.05), f1.tx, f1.tz, lv(0.5), 0.55, 0.42);
    f1.end = B;
  }
  const E = [P[3][0] - 0.2, P[3][1], P[3][2] + 0.9];
  const f2 = frame(P[2], E, -1),
    f3 = frame(E, P[4], -1);
  const aJ = angOf([P[4][0], P[4][2]]) - 0.03;
  const sJ = (t) => {
    let s = 0;
    while (angOf(f3.at(s, t)) < aJ && s < 20) s += 0.005;
    return s;
  };
  const onU = (t) => f2.at((ux0 + 0.02 - f2.x - f2.nx * t) / f2.tx, t);
  let J;
  {
    let mx = f2.nx + f3.nx,
      mz = f2.nz + f3.nz;
    const ml = Math.hypot(mx, mz);
    mx /= ml;
    mz /= ml;
    const k = 1 / (mx * f2.nx + mz * f2.nz),
      M_ = (t) => [f3.x + mx * t * k, f3.z + mz * t * k];
    const A = { i: onU(IN), m: onU(CLEAR), o: onU(OUT) },
      Mi = { i: M_(IN), m: M_(CLEAR), o: M_(OUT) },
      Y = S.head.y;
    J = { i: f3.at(sJ(IN), IN), m: f3.at(sJ(CLEAR), CLEAR), o: f3.at(sJ(OUT), OUT) };
    const n2_ = Math.round((E[1] - U.y) / RISE),
      n3_ = Math.round((Y - E[1]) / RISE);
    const r2 = flight(n2_, U.y, E[1], A, Mi),
      r3 = flight(n3_, E[1], Y, Mi, J);
    const lA = d2(A.o, Mi.o),
      lB = d2(Mi.o, J.o);
    const lv = (s) => (s < lA ? mix(U.y + r2, E[1], clamp(s / lA)) : mix(E[1] + r3, Y, clamp((s - lA) / lB)));
    const O = retain([A.o, Mi.o, J.o], (s) => lv(s) - r2 - 0.1, { ref: Y - 0.4, right: false });
    const iA = d2(A.i, Mi.i),
      iB = d2(Mi.i, J.i);
    const li = (s) => (s < iA ? mix(U.y + r2, E[1], clamp(s / iA)) : mix(E[1] + r3, Y, clamp((s - iA) / iB)));
    retain([A.i, Mi.i, J.i], (s) => li(s) - r2 * 0.9, { ref: Y - 0.4, right: true, bat: 0.08 });
    f3.i = [A.i, Mi.i, J.i];
    kerb(O, 0, lA + lB, lv, () => 0.34, KERB, { breaks: [lA] });
    f2.start = A;
  }
  {
    const y = U.y,
      b = U.poly,
      zN = Math.min(...b.map((p) => p[1]));
    const s0 = [ux0, Math.min(zN, f2.start.i[1] - 0.1)];
    const K = [s0, [ux0, uz1], [ux1, uz1], [ux1, b[1][1]]];
    flags(K[0], K[3], K[2], K[1], y);
    heart(
      [
        [ux0 - 0.2, f1.end.i[1] + 0.2],
        [ux0 + 0.3, f1.end.i[1] + 0.2],
        [ux0 + 0.3, f1.end.o[1] - 0.2],
        [ux0 - 0.2, f1.end.o[1] - 0.2],
      ],
      y,
      0,
    );
    const west = [
      [ux0, f2.start.o[1] - 0.1],
      [ux0, f1.end.i[1] + 0.1],
    ];
    if (west[1][1] - west[0][1] > 0.2) {
      retain(west, y - 0.1, { ref: y - 0.1, bat: 0.1 });
      heart(
        [
          [ux0, west[0][1]],
          [ux0 + 1, west[0][1]],
          [ux0 + 1, west[1][1]],
          [ux0, west[1][1]],
        ],
        y - 0.02,
      );
    }
    const O = retain([[ux0, uz1], [ux1, uz1], [ux1, b[1][1]], s0, [ux0, f2.start.i[1] + 0.1]], y - 0.4, {
      ref: y - 0.4,
    });
    kerb(
      O,
      -0.05,
      O.L,
      () => y,
      () => 0.5,
      KERB,
      { breaks: O.acc },
    );
    pier([ux1 - 0.4, uz1 - 0.4], 1, 0, y, 0.8, 0.5);
    pier([ux1 - 0.4, b[1][1] + 0.4], 1, 0, y, 0.8, 0.5);
  }
  terrace(C, { retain, kerb, pier, aJ, J, heart, inner: f3.i });
}

function terrace(C, { retain, kerb, pier, aJ, J, heart, inner }) {
  const R = C.R,
    y = T.y,
    rIn = 10.0,
    PK = 0.6;
  const rJo = radOf(J.o),
    rJi = radOf(J.i);
  const H = S.head,
    bulge = (a) => {
      const c = Math.cos(a),
        s = Math.sin(a),
        dx = H.c[0] - TX,
        dz = H.c[1] - TZ,
        t = dx * c + dz * s,
        q = H.r * H.r - (dx * dx + dz * dz - t * t);
      return q > 0 ? t + Math.sqrt(q) : 0;
    };
  const aE = T.a0 - 0.08,
    aT = T.a0 + 0.28,
    aW = T.a1;
  const clearR = (a) => {
    let r = 12.5;
    while (r < 19) {
      const [x, z] = pol(a, r + mix(0.7, 0.1, ss(aJ - 0.15, aJ - 0.03, a)));
      if (segD(x, z, ...inner[0], ...inner[1])[0] < 0.2 || segD(x, z, ...inner[1], ...inner[2])[0] < 0.2) break;
      r += 0.05;
    }
    return r;
  };
  const tab = [];
  for (let a = aE - 0.05; a <= aJ + 0.06; a += 0.025) tab.push([a, clearR(a)]);
  const lim = (a) => {
    let m = 99;
    for (const [b, r] of tab) m = Math.min(m, r + Math.abs(b - a) * 5);
    return m;
  };
  const east0 = (a) => {
    let r = terraceR(a) + 0.9 * ss(0.32, 0.1, Math.abs(a - L.tower.doorYaw));
    r = mix(11.6, r, ss(aE, aT, a) ** 0.7);
    return Math.max(11.6, Math.min(r, lim(a), rJi + (aJ - a) * 12));
  };
  const NS = 60,
    sm = [];
  for (let i = 0; i <= NS; i++) sm.push(east0(mix(aE, aJ, i / NS)));
  for (let it = 0; it < 12; it++)
    for (let i = 1; i < NS; i++)
      sm[i] = Math.min(east0(mix(aE, aJ, i / NS)) + 0.1, (sm[i - 1] + 2 * sm[i] + sm[i + 1]) / 4);
  sm[NS] = Math.min(sm[NS], rJi);
  const east = (a) => {
    const t = clamp((a - aE) / (aJ - aE)) * NS,
      i = Math.min(NS - 1, Math.floor(t));
    return mix(sm[i], sm[i + 1], t - i);
  };
  const west = (a) => {
    const u = (a - aJ) / (aW - aJ),
      base = mix(terraceR(a), Math.max(terraceR(a), bulge(a)), 0.5);
    let r = Math.max(base, mix(rJo, terraceR(a), ss(0.25, 0.75, u)));
    r = mix(rJo, r, ss(0, 0.25, u));
    return mix(r, terraceR(a) - 1.6, ss(0.75, 1, u));
  };
  const flagFan = (a0, a1, rE) => {
    const rows = [rIn + 0.8];
    let r = rows[0];
    while (r < 19.5) rows.push((r += R.r(1.0, 1.3)));
    for (let k = 0; k < rows.length - 1; k++) {
      const ra = rows[k],
        rb = rows[k + 1];
      let a = a0;
      for (const w of bond(R, (a1 - a0) * rb, 1.8, 0.35, 0.05)) {
        const p = a,
          q = (a += w / rb);
        if (Math.max(rE(p), rE(q)) < ra - 0.2) continue;
        const e = (t) => pol(t, Math.max(ra + 0.02, Math.min(rb, rE(t) - 0.1)));
        stone(C, 'pave', V(pol(p, ra), y), V(pol(q, ra), y), V(e(q), y), V(e(p), y), [0, 1, 0], {
          back: [0, -1, 0],
          tone: 1.15,
        });
      }
    }
    const n = Math.ceil(((a1 - a0) * 16) / 1.0);
    for (let i = 0; i < n; i++) {
      const p = mix(a0, a1, i / n),
        q = mix(a0, a1, (i + 1) / n);
      heart([pol(p, rIn), pol(q + 0.002, rIn), pol(q + 0.002, rE(q) - 0.05), pol(p, rE(p) - 0.05)], y, 0.0);
    }
  };
  flagFan(aE, aJ, east);
  flagFan(aJ, aW, west);
  const beds = makeBeds(R, y - 0.5, 7, 0.8);
  const arc = (a0, a1, rE) => {
    const n = Math.max(2, Math.ceil(((a1 - a0) * 16) / 1.1)),
      o = [];
    for (let i = 0; i <= n; i++) {
      const a = mix(a0, a1, i / n);
      o.push(pol(a, rE(a)));
    }
    return o;
  };
  const opt = { st: 'ashl', beds, ref: y - 0.5, depth: 11, bat: 0.12, mean: 2.0, breaks: [], right: false };
  const OE = retain(arc(aE, aJ, east), y - 0.5, opt);
  const OW = retain(arc(aJ, aW, west), y - 0.5, opt);
  const OX = retain([pol(aW, west(aW)), pol(aW, rIn)], y - 0.5, opt);
  heart([pol(aJ - 0.02, 12), pol(aJ - 0.02, rJo - 0.4), pol(aJ + 0.02, rJo - 0.4), pol(aJ + 0.02, 12)], y - 0.7, 0);
  const sAt = (O, a) => {
    let best = 0,
      bd = 1e9;
    for (let s = 0; s <= O.L; s += 0.1) {
      const f = O.f(s),
        d = Math.abs(angOf([f.x, f.z]) - a);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  };
  const kh = () => 0.5,
    lv = () => y;
  const gapAt = sAt(OE, 1.5),
    e0 = sAt(OE, T.a0 + 0.08);
  const sd_ = sAt(OE, L.tower.doorYaw),
    kd = (s) => kh() - 0.3 * ss(4.5, 2.5, Math.abs(s - sd_));
  kerb(OE, e0, gapAt - 0.3, lv, (s) => mix(0.15, 0.5, ss(e0, e0 + 4, s)), PK);
  kerb(OE, gapAt + 0.3, OE.L - 0.1, lv, kd, PK);
  kerb(OW, -0.05, OW.L, lv, kh, PK);
  kerb(OX, -0.04, OX.L, lv, kh, PK);
  const c = Math.cos(aJ),
    s = Math.sin(aJ);
  pier(pol(aJ + 0.02, rJo - 0.3), -s, c, y, 0.75, 0.48);
  pier(pol(aW - 0.025, west(aW) - 0.35), -Math.sin(aW), Math.cos(aW), y, 0.75, 0.48);
  stoop(C);
}

function stoop(C) {
  const g = C.g,
    y0 = T.y,
    y1 = T.sill,
    a = L.tower.doorYaw,
    rs = shaftR(y1);
  const c = Math.cos(a),
    s = Math.sin(a),
    at = (r, w) => [TX + c * r - s * w, TZ + s * r + c * w];
  const n = 7,
    r = (y1 - y0) / n,
    go = 0.36,
    front = rs + 1.0;
  for (let k = 0; k < n; k++) {
    const top = y0 + (k + 1) * r,
      j = n - 1 - k,
      f = front + j * go,
      hw = 1.75,
      back = k === n - 1 ? rs - 1.2 : f - go - 0.1;
    const cut = (k % 2 ? 0.45 : -0.5) * hw,
      W4 = [-hw, cut, hw];
    for (let i = 0; i < 2; i++)
      block(
        C,
        'step',
        [at(f, W4[i]), at(f, W4[i + 1]), at(back, W4[i + 1]), at(back, W4[i])],
        Math.max(y0 - 0.1, top - 0.5),
        top,
        1 | (i ? 2 : 8),
        { tight: 4, side: 0.7, dmg: 0.7 },
      );
    const Q = [at(f - 0.06, -hw + 0.06), at(f - 0.06, hw - 0.06), at(rs - 1.3, hw - 0.06), at(rs - 1.3, -hw + 0.06)];
    attr(g, MAT.GRANITE, 0.3 + k * 0.08, 0.3, 0.2, 0.9, [1.05, 1.05, 1.05]);
    hexa(g, [...Q.map((v) => V(v, y0 - 0.3)), ...Q.map((v) => V(v, top - 0.1))]);
  }
  for (const sg of [-1, 1]) {
    const w0 = 1.7 * sg,
      w1 = 2.3 * sg,
      foot = front + (n - 1) * go + 0.2;
    const run = [
      [rs - 1.2, y1 + 0.25],
      [front + 0.1, y1 + 0.25],
      [foot, y0 + 0.6],
    ];
    for (let i = 0; i < 2; i++) {
      const [ra, ya] = run[i],
        [rb, yb] = run[i + 1],
        m = i ? 2 : 1;
      for (let k = 0; k < m; k++) {
        const r0 = mix(ra, rb, k / m),
          r1 = mix(ra, rb, (k + 1) / m),
          h0 = mix(ya, yb, k / m),
          h1 = mix(ya, yb, (k + 1) / m),
          Q = [at(r0, w1), at(r1, w1), at(r1, w0), at(r0, w0)];
        block(C, 'kerb', Q, y0 - 0.1, [h0, h1, h1, h0], 5 | (i && k === m - 1 ? 2 : 0), { dmg: 0.8 });
        core(g, MAT.GRANITE);
        const cc = l2(Q[0], Q[2], 0.5),
          K = Q.map((v) => l2(v, cc, 0.1));
        hexa(g, [...K.map((v) => V(v, y0 - 0.1)), ...K.map((v) => V(v, Math.min(h0, h1) - 0.1))]);
      }
    }
  }
}
