import { rng, gauss, clamp, sat } from './noise.js';
import {
  Plant,
  TAU,
  add,
  sub,
  mul,
  nrm,
  dir,
  spine,
  arc,
  at,
  tan,
  lerp,
  GRASS,
  LEAF,
  LEAF2,
  STEM,
  HEAD,
  BLOOM,
  CORE,
  BLOOM2,
} from './mesh.js';

const G2 = (R, s = 1) => [gauss(R) * s, gauss(R) * s];

const combAz = (az, k, jit = 0) => Math.atan2(Math.sin(az) * (1 - k), Math.cos(az) * (1 - k) + k) + jit;

function crowns(R, n, rad, gap = 0.1) {
  const C = [];
  for (let i = 0; i < 200 && C.length < n; i++) {
    const a = R() * TAU,
      r = C.length ? rad * Math.sqrt(0.15 + 0.85 * R()) : rad * 0.3 * R(),
      x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    if (C.every((c) => Math.hypot(c[0] - x, c[1] - z) > gap)) C.push([x, z, C.length ? 0.6 + 0.5 * R() : 1.1, R()]);
  }
  return C;
}

function spike(P, S, len, w, rnd, o = {}) {
  const b = S[S.length - 1],
    d = tan(S, 0.95),
    a = add(b, d, -len);
  P.strip([a, add(a, d, len * 0.3), add(a, d, len * 0.7), add(b, d, len * 0.15)], w, {
    part: HEAD,
    rnd,
    prof: (t) => 0.3 + 0.7 * Math.sin(Math.PI * Math.min(0.97, t * 0.95 + 0.05)),
    sg: [3, 2, 1],
    flex: (t) => 0.9 + 0.1 * t,
    ao: (t) => 0.85 + 0.15 * t,
    body: 0.5,
    ...o,
  });
}
function panicle(P, S, len, open, n, rnd, o = {}) {
  const R = P.R,
    b = S[S.length - 1],
    d = tan(S, 0.95),
    a = add(b, d, -len);
  const az0 = R() * TAU;
  for (let i = 0; i < n; i++) {
    const u = i / n,
      p = lerp(a, b, u * 0.85),
      az = az0 + i * 2.4 + R() * 0.5;
    const reach = len * open * (1 - 0.7 * u) * (0.7 + 0.5 * R());
    const out = [Math.cos(az), 0, Math.sin(az)];
    const e = add(add(p, d, len * (0.35 + 0.2 * R())), out, reach);
    e[1] -= reach * (o.nod ?? 0.5);
    const mid = add(add(p, d, len * 0.3), out, reach * 0.5);
    const rank = o.rank ?? P.rank;
    if (o.fine !== false)
      P.curve(p, mid, e, 0.0007, { part: HEAD, rnd, sg: [2, 0, 0], tip: 0.6, flex: 1, ao: 0.9, rank, maxL: 0 });
    const k = o.sp ?? 3;
    for (let j = 0; j < k; j++) {
      const q = lerp(mid, e, 0.3 + (0.7 * (j + R())) / k),
        dd = nrm(add(sub(e, mid), [gauss(R) * 0.02, -0.01, gauss(R) * 0.02]));
      P.leaf(q, dd, (o.sl ?? 0.014) * (0.8 + 0.5 * R()), (o.sw ?? 0.0028) * 0.75, {
        part: HEAD,
        rnd: sat(rnd + (R() - 0.5) * 0.3),
        flex: 1,
        ao: 0.7 + 0.2 * R(),
        det: j ? 0 : 0,
        body: 0.6,
        rank,
        maxL: j === 0 ? 2 : j === 1 ? 1 : 0,
        wk: [1, 1.5, 1.8],
        roll: R() * 3,
        arch: 0,
        fold: 0,
      });
    }
  }
}

function sward(seed, o) {
  const P = new Plant(seed),
    R = P.R,
    C = crowns(R, o.nc, o.rad * 0.85, o.gap ?? 0.08);
  P.cores = C.map(([cx, cz, s, tone]) => [cx, cz, o.h * (0.55 + 0.45 * s), sat(0.5 + (tone - 0.5) * (o.vary ?? 0.4))]);
  P.body = o.body ?? 0.55;
  const NL = o.nl ?? 4,
    lo = o.aoLo ?? 0.08;
  const locks = C.map(() =>
    Array.from({ length: NL }, () => [R() * TAU, 1 + (R() - 0.5) * (o.lv ?? 0.6), (R() - 0.5) * 0.4, R(), R()]),
  );
  for (let i = 0; i < o.n; i++) {
    const ci = i % C.length,
      [cx, cz, s, tone] = C[ci],
      L = locks[ci][((i / C.length) | 0) % NL];
    const a = R() * TAU,
      rr = Math.sqrt(R()),
      r0 = o.root * rr;
    const x = cx + Math.cos(a) * r0,
      z = cz + Math.sin(a) * r0;
    const q = R(),
      q2 = R(),
      q3 = R();
    const fo = o.fan ? 1.6 : 0.6,
      fl = o.fan ? 0.6 : 1.2;
    const own = Math.atan2(Math.sin(a) * fo + Math.sin(L[0]) * fl, Math.cos(a) * fo + Math.cos(L[0]) * fl);
    const az = combAz(own, o.comb * (0.7 + 0.5 * L[3]), (q2 - 0.5) * (o.jit ?? 0.8));
    let len = o.h * (0.55 + 0.45 * s) * L[1] * (0.75 + 0.45 * q3) * (o.fan ? 1.15 - 0.35 * rr : 1);
    const tilt =
      o.tilt[0] +
      (o.tilt[1] - o.tilt[0]) * (o.fan ? 0.6 * rr + 0.2 * L[3] + 0.2 * q : 0.35 * rr + 0.4 * L[3] + 0.25 * q);
    const soft = o.soft * (0.7 + 0.6 * (0.5 * q2 + 0.5 * L[3]));
    let dry = 0.5 + (tone - 0.5) * (o.vary ?? 0.4) + L[2] * 0.7 + (R() - 0.5) * 0.25;
    const pick = R();
    if (pick < (o.dead ?? 0.08)) dry = 0.95 + 0.05 * R();
    else if (pick < (o.dead ?? 0.08) + (o.fresh ?? 0.08) * (0.5 + L[4])) {
      dry = 0.12 * R();
      len *= o.freshL ?? 0.8;
    }
    P.ctr = o.fan ? [cx, -o.h * 0.1, cz] : [cx * 0.8, -o.h * 0.2, cz * 0.8];
    P.top = o.h * (o.topK ?? 0.7) * (0.7 + 0.3 * s);
    const kink = R() < (o.kink ?? 0.08) ? 0.5 + 0.9 * R() : 0;
    const top = P.top,
      lk = 1 + (o.lk ?? 0.3) * (L[4] - 0.5);
    P.arch([x, -0.04, z], az, Math.min(1.2, tilt), soft, len + 0.04, o.w * (0.7 + 0.6 * R()), {
      curl: (R() - 0.5) * (o.curl ?? 1.0),
      kink,
      kinkAt: 0.3 + 0.4 * R(),
      rnd: sat(dry),
      part: GRASS,
      fx: 0.85,
      taper: o.taper ?? 0.6,
      ao: (t, p) =>
        sat(
          (lo +
            (1 - lo) *
              Math.pow(o.fan ? Math.max(sat(p[1] / top), 0.8 * t) : sat(p[1] / top), o.aoP ?? 1) *
              (0.75 + 0.25 * t)) *
            lk,
        ),
      root: o.fan ? [cx + (x - cx) * 0.3, cz + (z - cz) * 0.3] : undefined,
    });
  }
  for (let i = 0; i < (o.forbs ?? 0); i++) {
    const [cx, cz] = C[i % C.length],
      a = R() * TAU,
      r = o.rad * 0.8 * Math.sqrt(R()),
      x = cx * 0.6 + Math.cos(a) * r,
      z = cz * 0.6 + Math.sin(a) * r;
    const h = o.h * (0.25 + 0.45 * R()),
      l = (0.035 + 0.035 * R()) * (o.fs ?? 1);
    P.ctr = [x, -0.1, z];
    for (let j = 0; j < 3; j++)
      P.leaf([x, h * (0.7 + 0.3 * R()), z], dir(a + j * 2.1 + R(), 0.7 + 0.7 * R()), l, l * 0.3, {
        part: R() < 0.08 ? LEAF2 : LEAF,
        rnd: R(),
        flex: 0.4,
        ao: sat(0.2 + (0.7 * h) / o.h),
        det: 1,
        shape: 1,
        arch: 0.3,
        fold: 0.4,
        roll: R() - 0.5,
        maxL: 0,
        wk: [1, 1.2, 1.2],
        body: 0.3,
      });
  }
  for (let i = 0; i < (o.under ?? 0); i++) {
    const a = R() * TAU,
      r = o.rad * 1.15 * Math.sqrt(R()),
      x = Math.cos(a) * r,
      z = Math.sin(a) * r,
      l = o.h * (0.3 + 0.3 * R());
    P.ctr = [x, -0.3, z];
    P.top = o.h * 0.7;
    P.arch([x, -0.03, z], combAz(R() * TAU, o.comb * 0.6), 0.3 + 0.7 * R(), 0.8, l + 0.03, o.w * 1.1, {
      curl: (R() - 0.5) * 1.5,
      rnd: sat(0.5 + (R() - 0.5) * 0.7),
      fx: 0.4,
      sg: [2, 1, 0],
      ao: (t) => 0.1 + 0.3 * t,
    });
  }
  for (let i = 0; i < (o.thatch ?? 20); i++) {
    const a = R() * TAU,
      r = o.rad * Math.sqrt(R());
    P.ctr = [0, -0.5, 0];
    P.blade(
      [Math.cos(a) * r, 0.0, Math.sin(a) * r],
      combAz(R() * TAU, 0.4),
      1.1 + 0.4 * R(),
      1.5,
      o.h * (0.4 + 0.4 * R()),
      o.w * 1.3,
      { curl: (R() - 0.5) * 2, rnd: 0.7 + 0.3 * R(), sg: [2, 1, 0], fx: 0.1, ao: (t) => 0.2 + 0.25 * t, maxL: 1 },
    );
  }
  const cg = C.map(() => [R() * TAU, 0.8 + 0.4 * R(), 0.5 + R()]);
  for (let i = 0; i < (o.culms ?? 0); i++) {
    const ci = i % C.length,
      [cx, cz, s] = C[ci],
      g = cg[ci];
    if (R() > g[2]) continue;
    const [ox, oz] = G2(R, o.root * 0.6),
      x = cx + ox,
      z = cz + oz;
    const az = combAz(g[0], o.comb, (R() - 0.5) * 0.7),
      len = o.ch * g[1] * (0.85 + 0.3 * R()) * (0.8 + 0.2 * s);
    P.ctr = [cx, 0, cz];
    P.top = o.h;
    const rnd = sat(0.58 + (R() - 0.4) * 0.4);
    P.begin([x, z], -1, o.cpri ?? 1.0);
    const S = arc([x, -0.04, z], az, (o.ctilt ?? 0.08) + 0.3 * R(), (o.csoft ?? 0.4) * (0.5 + R()), len, {
      curl: (R() - 0.5) * 0.6,
      kink: R() < 0.06 ? 0.9 : 0,
    });
    P.strip(S, o.cw ?? 0.0012, {
      part: GRASS,
      rnd,
      tip: 0.6,
      fx: 0.95,
      ao: (t) => 0.3 + 0.7 * t,
      sg: [3, 2, 1],
      wk: [1, 1.0, 0.8],
    });
    const kind = o.head ? o.head[(R() * o.head.length) | 0] : 'spike';
    const rich = i < (o.rich ?? 8);
    if (kind === 'spike' || (!rich && kind === 'oat')) spike(P, S, (o.hl ?? 0.06) * 0.6, o.hw ?? 0.0025, rnd);
    else if (kind === 'oat') panicle(P, S, o.hl ?? 0.12, 0.35, 6, rnd, { sp: 2, sl: 0.016, sw: 0.0026, nod: 0.8 });
    else
      panicle(P, S, o.hl ?? 0.12, 0.55, rich ? 7 : 4, rnd, {
        sp: rich ? 3 : 2,
        sl: 0.012,
        sw: 0.0026,
        nod: 0.3,
        fine: rich,
      });
    if (R() < 0.35)
      P.arch(at(S, 0.3 + 0.2 * R()), az + 2 + R(), 0.5, 1.3, len * 0.35, o.w, {
        rnd: rnd * 0.8,
        f0: 0.35,
        fx: 0.5,
        sg: [2, 1, 0],
        maxL: 1,
      });
    P.end();
  }
  return P;
}

const lush = (s, v) =>
  sward(s, {
    under: 0,
    nc: 8,
    rad: 0.3,
    n: 390,
    root: 0.1,
    gap: 0.1,
    h: [0.15, 0.13, 0.18][v],
    w: 0.0036,
    comb: 0,
    tilt: [0.1, 0.85],
    soft: [0.75, 0.9, 0.65][v],
    vary: 0.2,
    dead: 0,
    fresh: 0.2,
    kink: 0.05,
    thatch: 0,
    culms: 0,
    body: 0.55,
    aoLo: 0.24,
    aoP: 0.85,
    lk: 0.4,
    topK: 0.75,
    nl: 4,
    lv: 0.7,
    jit: 1.6,
    forbs: [3, 5, 2][v],
    fs: 0.7,
    taper: 0.4,
  });
const meadow = (s, v) =>
  sward(s, {
    under: 0,
    nc: 3,
    rad: 0.3,
    n: 240,
    root: 0.05,
    gap: 0.22,
    h: [0.18, 0.15, 0.21][v],
    w: 0.003,
    comb: 0,
    tilt: [0.05, 0.95],
    soft: 0.7,
    vary: 0.6,
    dead: 0.1,
    fresh: 0.2,
    kink: 0.08,
    thatch: 12,
    culms: [2, 1, 3][v],
    ch: 0.27,
    head: ['spike', 'pan'],
    hl: 0.06,
    hw: 0.0018,
    body: 0.7,
    aoLo: 0.08,
    aoP: 1.1,
    lk: 0.45,
    forbs: [2, 3, 1][v],
    fs: 0.8,
    curl: 0.8,
    jit: 0.8,
    lv: 0.6,
    fan: 1,
    nl: 6,
  });
const straw = (s, v) =>
  sward(s, {
    under: 0,
    nc: 4,
    rad: 0.3,
    n: 260,
    root: 0.06,
    gap: 0.18,
    h: [0.2, 0.22, 0.17][v],
    w: 0.003,
    aoLo: 0.1,
    aoP: 1.0,
    lk: 0.45,
    comb: 0,
    tilt: [
      [0.05, 0.95],
      [0.1, 1.0],
      [0.05, 0.9],
    ][v],
    soft: [0.7, 0.8, 0.6][v],
    vary: 0.6,
    dead: 0.1,
    fresh: [0.14, 0.1, 0.22][v],
    freshL: 0.75,
    kink: 0.1,
    thatch: 16,
    culms: [3, 2, 4][v],
    rich: 3,
    ch: [0.28, 0.3, 0.26][v],
    ctilt: 0.1,
    csoft: 0.5,
    head: [
      ['spike', 'pan'],
      ['spike', 'spike', 'pan'],
      ['pan', 'pan', 'spike'],
    ][v],
    hl: 0.07,
    hw: 0.0018,
    jit: 0.8,
    body: 0.7,
    lv: 0.6,
    fan: 1,
    nl: 6,
  });
const turf = (s) =>
  sward(s, {
    nc: 8,
    rad: 0.3,
    n: 320,
    root: 0.12,
    h: 0.08,
    w: 0.0036,
    comb: 0,
    tilt: [0.2, 0.9],
    soft: 0.6,
    vary: 0.2,
    dead: 0.01,
    fresh: 0.1,
    thatch: 0,
    body: 0.5,
    jit: 1.5,
    taper: 0.4,
    aoLo: 0.2,
  });

function fescue(seed, v) {
  const P = new Plant(seed),
    R = P.R,
    C = crowns(R, v === 2 ? 2 : 3, 0.22, 0.16);
  P.body = 0.6;
  P.cores = [];
  for (const [cx, cz, s, tone] of C) {
    const H = 0.19 * (0.7 + 0.4 * s) * (v === 2 ? 1.2 : 1),
      n = Math.round((v === 2 ? 110 : 85) * (0.6 + 0.4 * s));
    P.ctr = [cx, -0.06, cz];
    P.top = H * 0.8;
    P.cores.push([cx, cz, H, sat(0.55 + (tone - 0.5) * 0.4)]);
    const locks = Array.from({ length: 7 }, (_, i) => [((i + R()) / 7) * TAU, 0.3 + 0.7 * R(), 0.8 + 0.4 * R()]);
    for (let i = 0; i < n; i++) {
      const L = locks[i % 7],
        az = L[0] + (R() - 0.5) * 0.9,
        e = L[1] * (0.5 + 0.7 * R());
      const dry = R() < 0.25 + 0.3 * e ? 0.75 + 0.25 * R() : 0.25 + 0.3 * R() + (tone - 0.5) * 0.2;
      P.blade(
        [cx + Math.cos(az) * 0.025 * e, -0.02, cz + Math.sin(az) * 0.025 * e],
        az,
        0.05 + 0.85 * e,
        0.7 + 0.9 * R(),
        H * L[2] * (0.7 + 0.5 * R()),
        0.0026 * (0.8 + 0.5 * R()),
        {
          rnd: sat(dry),
          curl: R() - 0.5,
          fx: 0.7,
          taper: 0.5,
          root: [cx + Math.cos(az) * 0.03, cz + Math.sin(az) * 0.03],
        },
      );
    }
    for (let i = 0; i < 16; i++)
      P.blade([cx, 0.01, cz], R() * TAU, 1.2 + 0.3 * R(), 1.6, H * 0.7, 0.0018, {
        rnd: 0.9,
        sg: [2, 1, 0],
        fx: 0.2,
        ao: (t) => 0.3 + 0.3 * t,
        maxL: 1,
      });
    for (let i = 0; i < 2 * s; i++) {
      const az = combAz(R() * TAU, 0.25),
        rnd = 0.6 + 0.4 * R();
      P.begin([cx, cz], -1, 0.5);
      const S = spine([cx, -0.02, cz], az, 0.1 + 0.5 * R(), 0.6 + 0.6 * R(), H * (1.25 + 0.4 * R()), {
        curl: R() - 0.5,
      });
      P.strip(S, 0.0009, { rnd, tip: 0.6, fx: 1, ao: (t) => 0.4 + 0.6 * t, sg: [3, 2, 1] });
      if (v === 1) spike(P, S, 0.035, 0.0018, rnd);
      else panicle(P, S, 0.06, 0.6, 5, rnd, { sp: 2, sl: 0.008, sw: 0.002, nod: 0.2 });
      P.end();
    }
  }
  return P;
}

function heads(seed, v) {
  const P = new Plant(seed),
    R = P.R;
  P.body = 0.5;
  P.top = 0.5;
  P.ctr = [0, -0.3, 0];
  for (let i = 0; i < 6; i++) {
    const [x, z] = G2(R, 0.14),
      az = R() * TAU,
      rnd = 0.55 + 0.4 * R();
    P.begin([x, z]);
    const S = spine([x, -0.03, z], az, 0.08 + 0.35 * R(), 0.6 + 0.7 * R(), 0.5 + 0.25 * R(), {
      curl: (R() - 0.5) * 0.5,
    });
    P.strip(S, 0.0013, { rnd, tip: 0.6, fx: 1, ao: (t) => 0.3 + 0.7 * t, sg: [3, 2, 1] });
    if (v === 0) panicle(P, S, 0.16, 0.6, 9, rnd, { sp: 3, sl: 0.012, sw: 0.0026, nod: 0.35 });
    else if (v === 1) panicle(P, S, 0.14, 0.3, 8, rnd, { sp: 2, sl: 0.018, sw: 0.003, nod: 1.0 });
    else spike(P, S, 0.06, 0.0024, rnd);
    P.end();
  }
  return P;
}

function litter(seed) {
  const P = new Plant(seed),
    R = P.R;
  P.body = 0.6;
  P.ctr = [0, -0.6, 0];
  P.top = 0.08;
  const G = Array.from({ length: 6 }, () => [...G2(R, 0.13), (R() - 0.5) * 1.2, R()]);
  for (let i = 0; i < 260; i++) {
    const g = G[i % 6],
      [ox, oz] = G2(R, 0.1),
      x = g[0] + ox - 0.1,
      z = g[1] + oz,
      y = 0.005 + 0.05 * R() * R();
    const az = g[2] + (R() - 0.5) * (R() < 0.2 ? 3 : 0.8),
      len = 0.15 + 0.25 * R(),
      c = Math.cos(az),
      s = Math.sin(az),
      bend = (R() - 0.5) * 0.08;
    const a = [x, y, z],
      b = [x + c * len * 0.5 - s * bend, y + 0.02 + 0.04 * R(), z + s * len * 0.5 + c * bend],
      e = [x + c * len, 0.005 + 0.02 * R(), z + s * len];
    P.curve(a, b, e, 0.0028 * (0.7 + 0.6 * R()), {
      flat: true,
      rnd: sat(0.6 + 0.3 * g[3] + 0.2 * (R() - 0.5)),
      flex: 0,
      ao: (t) => 0.45 + 0.4 * sat(y / 0.05) + 0.1 * t,
      sg: [2, 2, 1],
      taper: 0.4,
    });
  }
  for (let i = 0; i < 40; i++) {
    const [x, z] = G2(R, 0.15);
    P.blade([x, -0.02, z], combAz(R() * TAU, 0.3), 0.2 + 0.5 * R(), 1.2, 0.1 + 0.12 * R(), 0.0022, {
      rnd: 0.1 + 0.3 * R(),
      top: 0.15,
      sg: [2, 1, 1],
    });
  }
  return P;
}

function herb(seed, v) {
  const P = new Plant(seed),
    R = P.R;
  P.body = 0.55;
  const C = crowns(R, 4, 0.24, 0.18);
  for (const [cx, cz, s, tone] of C) {
    const H = 0.28 * (0.7 + 0.35 * Math.min(s, 1.05)),
      r = 0.19 * (0.85 + 0.25 * s);
    P.top = H;
    P.ctr = [cx, H * 0.4, cz];
    P.dome([cx, -0.02, cz], r * 0.8, H * 0.8, r * 0.8, {
      part: CORE,
      ao: 0.5,
      jit: 0.3,
      rnd: tone,
      rank: 0,
      fixed: true,
      S: [7, 6, 5],
      K: [2, 2, 1],
    });
    if (v === 1) {
      for (let i = 0; i < 7; i++) {
        const [ox, oz] = G2(R, 0.08),
          az = R() * TAU;
        P.begin([cx + ox, cz + oz]);
        const S = arc([cx + ox, -0.02, cz + oz], az, 0.05 + 0.35 * R(), 0.3, H * (0.8 + 0.25 * R()));
        P.strip(S, 0.003, { part: STEM, tip: 0.5, sg: [2, 1, 0], fx: 0.6, ao: (t) => 0.2 + 0.5 * t });
        for (let j = 0; j < 6; j++)
          for (const sd of [0, 3.14]) {
            const t = 0.35 + (0.65 * j) / 5.5,
              l = 0.07 * (1.2 - 0.5 * t) * (0.8 + 0.4 * R());
            P.leaf(at(S, t), dir(az + j * 1.57 + sd, 1.4 - 0.7 * t + 0.3 * R()), l, l * 0.32, {
              part: R() < 0.1 ? LEAF2 : LEAF,
              rnd: sat(tone * 0.5 + R() * 0.5),
              flex: t * 0.6,
              ao: sat(0.2 + 0.85 * t * t + 0.2 * (R() - 0.5)),
              det: 1,
              shape: 0,
              arch: 0.3,
              fold: 0.5,
              roll: (R() - 0.5) * 1.2,
              maxL: j % 2 ? 1 : 2,
              wk: [1, 1.1, 1.5],
            });
          }
        P.end();
      }
    } else {
      for (let i = 0; i < 44; i++) {
        const az = R() * TAU,
          el = 1.5 * Math.sqrt(R()),
          d = dir(az, el),
          e = 0.85 + 0.2 * R();
        const top = [cx + d[0] * r * e, Math.max(0.05, H * (0.3 + 0.7 * Math.pow(d[1], 0.7)) * e), cz + d[2] * r * e];
        P.begin([cx, cz]);
        if (i % 4 === 0)
          P.curve([cx, -0.02, cz], [cx + d[0] * r * 0.5, top[1] * 0.7, cz + d[2] * r * 0.5], top, 0.0025, {
            part: STEM,
            tip: 0.6,
            sg: [2, 1, 0],
            fx: 0.5,
            ao: (t) => 0.1 + 0.4 * t,
          });
        const ao = sat(0.25 + 0.8 * (top[1] / 0.28)) * (0.6 + 0.6 * R()) * (0.7 + 2.0 * (e - 0.85)),
          part = R() < 0.08 ? LEAF2 : LEAF,
          big = 0.8 + 0.5 * R();
        for (let j = -1; j <= 1; j++) {
          const l = 0.05 * big * (0.8 + 0.4 * R()) * (j ? 0.85 : 1);
          P.leaf(top, dir(az + j * 1.1 + (R() - 0.5) * 0.8, 0.2 + el * 0.45 + 0.7 * R()), l, l * 0.4, {
            part,
            rnd: sat(tone * 0.5 + R() * 0.5),
            flex: 0.5,
            ao: sat(ao),
            det: 1,
            shape: v === 2 ? 2 : 0,
            arch: 0.4,
            fold: 0.7,
            roll: (R() - 0.5) * 2.0,
            maxL: j > 0 ? 1 : 2,
            wk: [1, 1.15, 1.6],
          });
        }
        P.end();
      }
    }
  }
  return P;
}

function weed(seed, v) {
  const P = new Plant(seed),
    R = P.R;
  P.body = 0.5;
  P.top = 0.16;
  const C = crowns(R, v ? 2 : 3, 0.12, 0.1);
  for (const [cx, cz, s, tone] of C) {
    const H = 0.16 * (0.8 + 0.25 * Math.min(s, 1.05));
    P.ctr = [cx, 0.02, cz];
    for (let i = 0; i < 12; i++) {
      const az = i * 2.4 + R(),
        u = i / 12,
        h = H * (0.6 + 0.4 * u) * (0.9 + 0.2 * R());
      P.begin([cx, cz]);
      const top = [cx + Math.cos(az) * 0.09 * (1 - u), h, cz + Math.sin(az) * 0.09 * (1 - u)];
      if (i % 3 === 0)
        P.curve([cx, -0.02, cz], [cx, h * 0.6, cz], top, 0.002, {
          part: STEM,
          tip: 0.6,
          sg: [1, 1, 0],
          fx: 0.5,
          ao: 0.4,
        });
      for (let j = -1; j <= 1; j++) {
        if (v === 1 && j) continue;
        const l = (v === 1 ? 0.1 : 0.06) * (0.8 + 0.4 * R()) * (j ? 0.8 : 1);
        P.leaf(top, dir(az + j * 0.9, 1.4 - 0.6 * u + 0.3 * R()), l, l * (v === 1 ? 0.3 : 0.38), {
          part: R() < 0.12 ? LEAF2 : LEAF,
          rnd: sat(tone * 0.5 + R() * 0.5),
          flex: 0.5,
          ao: sat(0.45 + 0.55 * u),
          det: 2,
          shape: v === 1 ? 1 : 0,
          arch: 0.35,
          fold: 0.5,
          roll: (R() - 0.5) * 0.8,
          maxL: j > 0 ? 1 : 2,
          wk: [1, 1.15, 1.5],
        });
      }
      P.end();
    }
  }
  return P;
}

function rosette(seed, v) {
  const P = new Plant(seed),
    R = P.R;
  P.body = 0.4;
  P.top = 0.08;
  const C = crowns(R, v ? 8 : 4, 0.22, 0.08);
  for (const [cx, cz, s, tone] of C) {
    P.ctr = [cx, -0.1, cz];
    if (v === 0) {
      const n = 9;
      for (let i = 0; i < n; i++) {
        const u = i / n,
          l = (0.11 - 0.04 * u) * s * (0.8 + 0.4 * R());
        P.leaf([cx, 0.01 + 0.01 * u, cz], dir(i * 2.4 + tone * 6, 1.4 - 0.6 * u), l, l * 0.28, {
          part: R() < 0.12 ? LEAF2 : LEAF,
          rnd: sat(tone * 0.5 + R() * 0.5),
          flex: 0.1,
          ao: 0.55 + 0.4 * u,
          det: 2,
          shape: 2,
          arch: 0.15,
          fold: 0.3,
          rank: u * 0.9 + 0.05 * R(),
          fixed: true,
          wk: [1, 1.1, 1.4],
        });
      }
      for (let i = 0; i < 2; i++) {
        P.begin([cx, cz], 0.2 + 0.5 * R());
        const S = spine([cx, 0, cz], R() * TAU, 0.3, 0.6, 0.16);
        P.strip(S, 0.0015, { part: STEM, tip: 0.7, sg: [2, 1, 0], fx: 0.5, ao: 0.8, fixed: true });
        spike(P, S, 0.03, 0.004, 0.5, { part: STEM, fixed: true, flex: 0.5 });
        P.end();
      }
    } else {
      for (let i = 0; i < 10; i++) {
        const [ox, oz] = G2(R, 0.05),
          h = 0.03 + 0.07 * R(),
          p = [cx + ox, h, cz + oz],
          az = R() * TAU;
        P.begin([cx + ox, cz + oz]);
        P.curve([cx + ox, -0.01, cz + oz], [cx + ox, h * 0.5, cz + oz], p, 0.0012, {
          part: STEM,
          tip: 0.8,
          sg: [1, 0, 0],
          fx: 0.4,
          ao: 0.5,
        });
        for (let j = 0; j < 3; j++)
          P.leaf(p, dir(az + j * 2.09, 1.2 + 0.3 * R()), 0.022, 0.011, {
            part: R() < 0.1 ? LEAF2 : LEAF,
            rnd: sat(tone * 0.5 + R() * 0.5),
            flex: 0.4,
            ao: 0.5 + 5 * h,
            det: 1,
            shape: 2,
            arch: 0.1,
            maxL: j ? 1 : 2,
            wk: [1, 1.2, 2],
          });
        P.end();
      }
    }
  }
  return P;
}

function flower(seed, v) {
  const P = new Plant(seed),
    R = P.R;
  P.body = 0.5;
  P.ctr = [0, -0.2, 0];
  P.top = 0.3;
  const n = 3,
    fx = { fixed: true };
  for (let i = 0; i < n; i++) {
    const [x, z] = G2(R, 0.13),
      az = R() * TAU,
      H = (v === 1 ? 0.26 : 0.22) * (0.7 + 0.5 * R());
    P.begin([x, z], ((i + 0.5) / n) * 0.8);
    const S = spine([x, -0.02, z], combAz(az, 0.25), 0.05 + 0.35 * R(), 0.5, H);
    P.strip(S, 0.0016, { part: STEM, tip: 0.6, sg: [2, 1, 1], fx: 0.9, ao: (t) => 0.3 + 0.6 * t, ...fx });
    for (let j = 0; j < 3; j++)
      P.leaf(at(S, 0.2 + 0.2 * j), dir(az + j * 2.4, 0.9), 0.05, 0.01, {
        part: LEAF,
        flex: 0.3 + 0.2 * j,
        ao: 0.5 + 0.1 * j,
        det: 1,
        maxL: 1,
        ...fx,
      });
    const top = S[8];
    if (v === 1) {
      for (let j = 0; j < 28; j++) {
        const t = 0.65 + (0.35 * j) / 28,
          d = dir(j * 2.4, 1.0),
          r = 0.018 * (1.1 - (t - 0.65) * 2.2);
        P.floret(add(at(S, t), d, r), d, 0.0035, {
          part: BLOOM,
          flex: t * 0.9,
          ao: 0.6 + 0.3 * R(),
          det: 1,
          maxL: j % 4 === 0 ? 2 : j % 2 ? 0 : 1,
          wk: [1, 1.5, 2.4],
          ...fx,
        });
      }
    } else {
      const nb = v === 0 ? 2 : 1;
      for (let b = 0; b < nb; b++) {
        let q = top;
        const d = nrm([gauss(R) * 0.5, 1, gauss(R) * 0.5]);
        if (b) {
          const s0 = at(S, 0.7);
          q = add(s0, dir(az + 2, 0.6), 0.08);
          P.curve(s0, lerp(s0, q, 0.5), q, 0.0012, { part: STEM, tip: 0.8, sg: [1, 0, 0], flex: 0.8, ao: 0.8, ...fx });
        }
        if (v === 0)
          P.floret(q, d, 0.008, {
            part: BLOOM,
            eye: BLOOM2,
            flex: 0.9,
            ao: 0.85,
            det: 2,
            petals: 5,
            cup: 0.5,
            wk: [1, 1.3, 1.8],
            ...fx,
          });
        else
          for (let j = 0; j < 5; j++) {
            const e = dir(j * 2.4, 0.3 + j * 0.25);
            P.floret(add(q, e, 0.007), e, 0.0055, {
              part: BLOOM,
              flex: 0.9,
              ao: 0.8 + 0.2 * R(),
              det: 1,
              maxL: j < 1 ? 2 : j < 3 ? 1 : 0,
              wk: [1, 1.5, 2.2],
              ...fx,
            });
          }
      }
    }
    P.end();
  }
  return P;
}

function heather(seed, v) {
  const P = new Plant(seed),
    R = P.R;
  P.body = 0.75;
  const C = crowns(R, 4, 0.2, 0.14);
  for (const [cx, cz, s, tone] of C) {
    const r = 0.17 * s,
      H = 0.28 * s * (0.8 + 0.4 * R());
    P.ctr = [cx, -0.02, cz];
    P.top = H;
    P.dome([cx, -0.02, cz], r * 0.7, H * 0.6, r * 0.65, {
      part: CORE,
      ao: 0.45,
      jit: 0.25,
      rnd: tone,
      rank: 0,
      fixed: true,
    });
    const bloom = v === 2 ? 0.05 : 0.1 + 0.35 * tone;
    for (let i = 0; i < 70 * s; i++) {
      const a = R() * TAU,
        el = 1.25 * Math.sqrt(R()),
        d = dir(a, el),
        e = 0.75 + 0.35 * R();
      const base = [cx + d[0] * r * 0.3, 0, cz + d[2] * r * 0.3],
        tip = [cx + d[0] * r * e * 1.2, H * (0.35 + 0.65 * d[1]) * e, cz + d[2] * r * e * 1.2];
      const mid = [cx + d[0] * r * e, H * 0.4 * e, cz + d[2] * r * e];
      P.begin([cx, cz]);
      const ao = sat(0.25 + 0.75 * (tip[1] / H) * e);
      const flowering = R() < bloom;
      P.curve(base, mid, tip, 0.006, {
        part: tone < 0.2 ? LEAF2 : LEAF,
        rnd: sat(tone * 0.5 + R() * 0.5),
        tip: 0.3,
        sg: [2, 1, 1],
        fx: 0.3,
        ao: (t) => ao * (0.4 + 0.6 * t),
        tw: a + 1.57,
      });
      const dd = nrm(sub(tip, mid));
      for (let j = 0; j < 3; j++)
        P.tuft(lerp(mid, tip, 0.2 + 0.3 * j), add(dd, [gauss(R) * 0.6, 0.2, gauss(R) * 0.6]), 0.05, 0.009, {
          part: LEAF,
          rnd: sat(tone * 0.5 + R() * 0.5),
          flex: 0.2,
          ao,
          det: 0,
          maxL: j ? 0 : 1,
          wk: [1, 1.5, 2],
        });
      if (flowering)
        P.strip([lerp(mid, tip, 0.6), tip, add(tip, dd, 0.02)], 0.005, {
          part: BLOOM,
          rnd: R(),
          prof: (t) => 0.6 + 0.5 * Math.sin(t * 3),
          sg: [2, 1, 1],
          flex: 0.3,
          ao: 1,
          tw: a,
        });
      P.end();
    }
  }
  return P;
}

function moss(seed, v) {
  const P = new Plant(seed),
    R = P.R;
  P.body = 0.3;
  P.ctr = [0, -0.2, 0];
  P.top = 0.06;
  for (let i = 0; i < 16; i++) {
    const [x, z] = G2(R, 0.1),
      r = 0.03 + 0.05 * R(),
      h = r * (0.4 + 0.3 * R()),
      tone = R();
    P.dome([x, -0.01, z], r, h, r * (0.8 + 0.3 * R()), {
      part: tone < 0.3 ? LEAF2 : LEAF,
      rnd: tone,
      ao: 0.8,
      jit: 0.25,
      rank: i / 20,
      fixed: true,
      S: [7, 6, 5],
      K: [2, 1, 1],
    });
    for (let j = 0; j < 30; j++) {
      const d = dir(R() * TAU, 1.4 * Math.sqrt(R()));
      P.leaf(add([x, -0.01, z], [d[0] * r, d[1] * h, d[2] * r], 0.9), add(d, [0, 0.5, 0]), 0.022, 0.005, {
        part: tone < 0.3 ? LEAF2 : LEAF,
        rnd: R(),
        flex: 0,
        ao: 0.5 + 0.5 * d[1],
        det: -1,
        maxL: j < 8 ? 1 : 0,
        wk: [1, 1.8, 2],
        roll: R() * 3,
        arch: 0,
      });
    }
  }
  return P;
}

function stonecrop(seed, v) {
  const P = new Plant(seed),
    R = P.R;
  P.body = 0.5;
  P.ctr = [0, -0.3, 0];
  P.top = 0.08;
  P.mat([0, 0, 0], 0.22, 0.09, 0.015, { part: CORE, ao: 0.55, lumps: 0.6, minL: 1 });
  const G = Array.from({ length: 6 }, (_, i) => [
    (i / 5 - 0.5) * 0.45 + gauss(R) * 0.03,
    gauss(R) * 0.05,
    R(),
    0.6 + 0.6 * R(),
  ]);
  for (let i = 0; i < 230; i++) {
    const g = G[i % 6],
      x = g[0] + gauss(R) * 0.06,
      z = g[1] + gauss(R) * 0.045,
      h = (0.03 + 0.05 * R()) * g[3];
    const d = dir(R() * TAU, 0.5 * R());
    P.begin([x, z]);
    P.tuft([x, -0.005, z], d, h, 0.008, {
      part: g[2] < 0.25 ? LEAF2 : LEAF,
      rnd: sat(g[2] * 0.6 + R() * 0.4),
      flex: 0.05,
      ao: 0.5 + 0.5 * R(),
      det: 0,
      wk: [1, 1.1, 1.3],
    });
    if (v === 1 && R() < 0.12)
      P.floret(add([x, 0, z], d, h), [0, 1, 0], 0.008, { part: BLOOM, flex: 0.05, ao: 1, det: 1, maxL: 1 });
    P.end();
  }
  return P;
}

function bloom(seed, v) {
  const P = new Plant(seed),
    R = P.R;
  P.body = 0.4;
  P.ctr = [0, -0.2, 0];
  P.top = 0.2;
  const n = v ? 10 : 16;
  for (let i = 0; i < n; i++) {
    const [x, z] = G2(R, 0.22),
      az = R() * TAU,
      H = 0.16 + 0.1 * R();
    P.begin([x, z], ((i + 0.5) / n) * 0.9);
    const S = arc([x, -0.02, z], az, 0.1 + 0.4 * R(), 0.3, H);
    P.strip(S, 0.0013, { part: STEM, tip: 0.7, sg: [2, 1, 0], fx: 0.9, ao: (t) => 0.3 + 0.6 * t, fixed: true });
    const top = S[8];
    if (v === 0)
      for (let j = 0; j < 4; j++) {
        const d = dir(j * 1.57 + R(), 0.8 + 0.5 * R());
        P.floret(add(top, d, 0.008 + 0.01 * R()), d, 0.006, {
          part: BLOOM,
          flex: 0.9,
          ao: 0.8 + 0.2 * R(),
          det: 1,
          maxL: j < 1 ? 2 : j < 3 ? 1 : 0,
          wk: [1, 1.4, 2],
          fixed: true,
        });
      }
    else
      P.floret(top, [gauss(R) * 0.5, 1, gauss(R) * 0.5], 0.008, {
        part: BLOOM,
        flex: 0.9,
        ao: 0.95,
        det: 1,
        cup: 0.8,
        dome: 0.8,
        wk: [1, 1.3, 1.7],
        fixed: true,
      });
    P.end();
  }
  return P;
}

function locks(seed, v) {
  const P = new Plant(seed),
    R = P.R;
  P.body = 1;
  P.top = 0.3;
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + R(),
      r = 0.46 * Math.sqrt((((i * 5) % n) + 0.5) / n),
      wide = i % 2 === 0;
    const H = 0.36;
    P.lock([Math.cos(a) * r, -0.03, Math.sin(a) * r], H * (wide ? 0.6 : 0.5), H, (wide ? 4 : 0) + ((R() * 4) | 0), {
      rnd: sat(0.5 + (R() - 0.5) * 0.8),
      rank: (i + 0.5) / n,
      fixed: true,
    });
  }
  return P;
}

function core(src) {
  return (seed, v) => {
    const k = KINDS[K[src]],
      S = k.make(100 + k.i * 10 + v, v),
      P = new Plant(seed),
      R = P.R,
      lawn = src === 'lush';
    P.body = 1;
    P.top = 0.3;
    const n = S.cores.length;
    S.cores.forEach(([x, z, h, dry], i) => {
      const m = lawn ? 1 : 3;
      for (let j = 0; j < m; j++) {
        const a = R() * TAU,
          o = [0, h * 0.5, h * 1.1][j],
          H = h * (lawn ? 0.8 : [1.0, 0.8, 0.6][j]) * (0.85 + 0.3 * R());
        const wide = lawn || j > 0;
        P.lock(
          [x + Math.cos(a) * o, -0.02, z + Math.sin(a) * o],
          H * (wide ? 0.8 : 0.65),
          H,
          (lawn ? 4 : wide ? 10 : 8) + ((R() * (lawn ? 4 : 2)) | 0),
          {
            rnd: sat(dry + (R() - 0.5) * 0.3),
            tone: R() - 0.5 - (j === 2 ? 0.3 : 0),
            rank: (i + j * n + 0.5) / (n * m),
            fixed: true,
          },
        );
      }
    });
    return P;
  };
}

const GL = [
  [0.08, 0.125, 0.03],
  [0.12, 0.165, 0.04],
  [0.2, 0.19, 0.06],
  [0.16, 0.15, 0.05],
  [0.1, 0.13, 0.04],
  [0.6, 0.6, 0.55],
  [0.4, 0.33, 0.2],
  [0.05, 0.06, 0.02],
];
const pal = (o) => GL.map((c, i) => o[i] || c);
const grassK = {
  pal: GL,
  flex: 1,
  cls: 0,
  comb: 0,
  tr: 1,
  form: 0.5,
  drape: 1,
  r: 0.3,
  keep: [1, 0.55, 0.36],
  segs: [4, 2, 1],
  widen: 0.6,
  grass: 1,
  spread: 1,
};

export const KINDS = [
  {
    ...grassK,
    name: 'lush',
    nv: 3,
    make: lush,
    h: 0.13,
    dry: 0.0,
    cls: 1,
    form: 0.7,
    flex: 0.7,
    segs: [3, 2, 1],
    crisp: 0.25,
    self: 0.55,
    keep: [1, 0.55, 0.3],
    widen: 0.8,
  },
  {
    ...grassK,
    name: 'meadow',
    nv: 3,
    make: meadow,
    h: 0.18,
    dry: 0,
    form: 0.75,
    spread: 0.6,
    crisp: 0.7,
    segs: [3, 2, 1],
    keep: [1, 0.5, 0.3],
  },
  {
    ...grassK,
    name: 'straw',
    nv: 3,
    make: straw,
    h: 0.21,
    dry: 0.05,
    flex: 1.1,
    form: 0.75,
    spread: 0.7,
    crisp: 0.65,
    segs: [3, 2, 1],
    keep: [1, 0.5, 0.3],
  },
  {
    ...grassK,
    name: 'turf',
    nv: 2,
    make: turf,
    h: 0.065,
    dry: 0,
    flex: 0.5,
    cls: 1,
    segs: [3, 2, 1],
    far: 0.6,
    crisp: 0.2,
    self: 0.5,
  },
  {
    ...grassK,
    name: 'fescue',
    nv: 3,
    make: fescue,
    h: 0.18,
    dry: 0.05,
    form: 0.6,
    flex: 0.8,
    cls: 1,
    segs: [3, 2, 1],
    spread: 0.6,
    crisp: 0.7,
  },
  {
    ...grassK,
    name: 'litter',
    nv: 2,
    make: litter,
    h: 0.05,
    dry: 0.25,
    comb: 0.8,
    flex: 0.2,
    tr: 0.5,
    form: 0.2,
    far: 0.6,
    solid: 0.5,
  },
  {
    ...grassK,
    name: 'herb',
    nv: 3,
    make: herb,
    h: 0.28,
    grass: 0,
    spread: 0.5,
    flex: 0.5,
    cls: 2,
    comb: 0,
    form: 1.0,
    tr: 1.0,
    keep: [1, 0.7, 0.45],
    widen: 0.3,
    det: [1, 1, 0],
    crisp: 1.0,
    gloss: 1,
    pal: pal({
      0: [0.06, 0.11, 0.03],
      1: [0.12, 0.19, 0.045],
      2: [0.16, 0.2, 0.045],
      3: [0.14, 0.17, 0.04],
      4: [0.1, 0.14, 0.04],
      7: [0.05, 0.08, 0.02],
    }),
  },
  {
    ...grassK,
    name: 'weed',
    nv: 2,
    make: weed,
    h: 0.16,
    over: 1,
    grass: 0,
    spread: 0.5,
    flex: 0.6,
    cls: 2,
    comb: 0,
    form: 1.0,
    tr: 1.0,
    keep: [1, 0.7, 0.5],
    widen: 0.3,
    det: [2, 1, 0],
    far: 0.5,
    crisp: 0.8,
    pal: pal({
      0: [0.07, 0.13, 0.03],
      1: [0.13, 0.2, 0.045],
      2: [0.15, 0.19, 0.045],
      3: [0.14, 0.17, 0.04],
      4: [0.1, 0.14, 0.04],
    }),
  },
  {
    ...grassK,
    name: 'rosette',
    nv: 2,
    make: rosette,
    h: 0.07,
    grass: 0,
    spread: 0.5,
    flex: 0.2,
    cls: 2,
    comb: 0,
    form: 0.4,
    far: 0.45,
    keep: [1, 0.6, 0.35],
    widen: 0.3,
    pal: pal({ 0: [0.08, 0.14, 0.035], 1: [0.12, 0.18, 0.045], 5: [0.62, 0.58, 0.55] }),
  },
  {
    ...grassK,
    name: 'heather',
    nv: 3,
    make: heather,
    h: 0.26,
    grass: 0,
    spread: 0,
    flex: 0.25,
    cls: 2,
    comb: 0,
    form: 0.9,
    tr: 0.5,
    keep: [1, 0.5, 0.25],
    widen: 0.6,
    drape: 0.8,
    pal: pal({
      0: [0.075, 0.085, 0.035],
      1: [0.12, 0.11, 0.045],
      2: [0.14, 0.09, 0.05],
      3: [0.11, 0.08, 0.045],
      5: [0.24, 0.13, 0.19],
      7: [0.06, 0.055, 0.03],
    }),
  },
  {
    ...grassK,
    name: 'moss',
    nv: 2,
    make: moss,
    h: 0.05,
    grass: 0,
    spread: 0,
    flex: 0,
    comb: 0,
    form: 0.8,
    tr: 0.2,
    far: 0.5,
    keep: [1, 0.7, 0.5],
    widen: 0,
    solid: 1,
    pal: pal({
      0: [0.1, 0.12, 0.04],
      1: [0.15, 0.16, 0.055],
      2: [0.16, 0.13, 0.06],
      3: [0.19, 0.18, 0.11],
      7: [0.08, 0.09, 0.03],
    }),
  },
  {
    ...grassK,
    name: 'stonecrop',
    nv: 2,
    make: stonecrop,
    h: 0.06,
    grass: 0,
    spread: 0.3,
    flex: 0.1,
    comb: 1,
    form: 0.6,
    tr: 0.5,
    far: 0.6,
    keep: [1, 0.5, 0.25],
    widen: 0.6,
    pal: pal({
      0: [0.17, 0.08, 0.05],
      1: [0.22, 0.115, 0.07],
      2: [0.16, 0.12, 0.06],
      3: [0.19, 0.11, 0.065],
      5: [0.55, 0.42, 0.08],
      7: [0.13, 0.08, 0.05],
    }),
  },
  {
    ...grassK,
    name: 'locks',
    nv: 3,
    make: locks,
    h: 0.23,
    dry: 0,
    form: 0.6,
    keep: [1, 0.75, 0.5],
    widen: 0.5,
    spread: 1,
    r: 0.45,
    locks: 1,
  },
  ...['lush', 'meadow', 'straw', 'fescue'].map((s) => ({
    ...grassK,
    name: s + 'Core',
    nv: 3,
    make: core(s),
    h: 0.2,
    keep: [1, 1, 0.5],
    locks: 1,
    core: s,
    flex: s === 'lush' ? 0.7 : 1,
    cls: s === 'lush' || s === 'fescue' ? 1 : 0,
  })),
  {
    ...grassK,
    name: 'heads',
    nv: 3,
    make: heads,
    h: 0.55,
    dry: 0.15,
    flex: 1.2,
    keep: [1, 0.6, 0.35],
    widen: 0.5,
    over: 1,
  },
  {
    ...grassK,
    name: 'yellow',
    nv: 2,
    make: flower,
    h: 0.24,
    grass: 0,
    flex: 0.8,
    comb: 0.2,
    keep: [1, 0.7, 0.45],
    widen: 0.2,
    over: 1,
    far: 0.6,
    pal: pal({ 5: [0.6, 0.42, 0.04], 6: [0.45, 0.28, 0.03] }),
  },
  {
    ...grassK,
    name: 'white',
    nv: 2,
    make: bloom,
    h: 0.22,
    grass: 0,
    flex: 0.8,
    keep: [1, 0.7, 0.45],
    widen: 0.2,
    over: 1,
    far: 0.5,
    pal: pal({ 4: [0.12, 0.17, 0.05], 5: [0.75, 0.75, 0.7], 6: [0.5, 0.45, 0.3] }),
  },
  {
    ...grassK,
    name: 'pink',
    nv: 1,
    make: (s) => flower(s, 2),
    h: 0.22,
    grass: 0,
    flex: 0.8,
    comb: 0.2,
    keep: [1, 0.7, 0.45],
    widen: 0.2,
    over: 1,
    far: 0.6,
    pal: pal({ 5: [0.36, 0.17, 0.25], 6: [0.3, 0.12, 0.2] }),
  },
];
KINDS.forEach((k, i) => {
  k.i = i;
  k.far ??= 1;
  k.dry ??= 0;
});
export const K = Object.fromEntries(KINDS.map((k) => [k.name, k.i]));

export const RAMP = [
  [0.0, [0.105, 0.155, 0.036]],
  [0.15, [0.144, 0.195, 0.041]],
  [0.3, [0.158, 0.19, 0.058]],
  [0.4, [0.165, 0.18, 0.066]],
  [0.6, [0.225, 0.202, 0.098]],
  [0.8, [0.3, 0.24, 0.125]],
  [1.0, [0.355, 0.278, 0.152]],
];
export function ramp(t) {
  t = sat(t);
  for (let i = 1; i < RAMP.length; i++)
    if (t <= RAMP[i][0]) {
      const [a, A] = RAMP[i - 1],
        [b, B] = RAMP[i],
        u = (t - a) / (b - a);
      return A.map((v, j) => v + (B[j] - v) * u);
    }
  return RAMP[RAMP.length - 1][1];
}
