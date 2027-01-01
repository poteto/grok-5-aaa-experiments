import { slopeOf, sample, makeGrid, wx, wz } from './frame.js';
import { clamp, mix, sstep, sat, pl, smin, smax, vnoise, fbm, blur, rng, hash } from './util.js';
import { limits } from './site.js';
export const MASSING = {
  west: -96,
  east: 100,
  buttresses: [
    {
      n: 'w3',
      u0: -78,
      u1: -62,
      top: 4,
      plan: [
        [0.25, 90],
        [0.5, 78],
        [0.25, 40],
      ],
      skew: 0.08,
      calm: 0.5,
      age: 0.85,
      warm: 0.3,
      tiers: [
        [0, -4, 0.5, 3, 2],
        [0.38, 0, 0.45, 0, 4, -0.3],
        [0.7, 3, -0.3, -2, -2, 0.2],
      ],
    },
    {
      n: 'w2',
      u0: -58,
      u1: -34,
      top: -8,
      plan: [
        [0.18, 94],
        [0.52, 80],
        [0.3, 36],
      ],
      skew: -0.1,
      calm: 0.7,
      age: 0.8,
      warm: 0.5,
      slab: 0.6,
      flare: 0.08,
      tiers: [
        [0, 0, -0.3, 3, 2],
        [0.4, 2, 0.6, 0, 12, -0.4],
        [0.72, 3, 0.5, -2, 8, -0.25],
      ],
    },
    {
      n: 'w1',
      u0: -32,
      u1: -19,
      top: 14,
      plan: [
        [0.6, 88],
        [0.4, 40],
      ],
      skew: 0.14,
      calm: 0.4,
      age: 0.85,
      warm: 0.2,
      flare: 0.1,
      tiers: [
        [0, -5, 0.7, 3, 1],
        [0.5, 0, -0.5, -3, 0, 0.3],
      ],
    },
    {
      n: 'main',
      u0: -10,
      u1: 26,
      top: -11,
      plan: [
        [0.1, 100],
        [0.4, 88],
        [0.3, 82],
        [0.2, 36],
      ],
      skew: -0.1,
      calm: 0.75,
      age: 0.9,
      warm: 0.6,
      tone: -0.06,
      slab: 0.75,
      lean: 0.24,
      push: 5,
      flare: 0.07,
      tiers: [
        [0, 4, 0.1, 1, 2],
        [0.9, 8, 0.6, 22, -5, 0.4],
      ],
    },
    {
      n: 'e1',
      u0: 35,
      u1: 58,
      top: 6,
      plan: [
        [0.15, 96],
        [0.4, 86],
        [0.22, 92],
        [0.23, 40],
      ],
      skew: -0.12,
      push: -1,
      calm: 0.7,
      age: 0.8,
      warm: 0.4,
      slab: 0.6,
      lean: 0.22,
      flare: 0.08,
      tiers: [
        [0, -2, -0.4, 4, 5],
        [0.3, 1, 0.6, 0, 10, -0.3],
        [0.8, 3, 0.7, -3, 12, -0.4],
      ],
    },
    {
      n: 'e1b',
      u0: 47,
      u1: 61,
      top: 30,
      noHead: 1,
      plan: [
        [0.55, 92],
        [0.45, 40],
      ],
      skew: -0.1,
      calm: 0.45,
      age: 0.75,
      warm: 0.5,
      lean: 0.25,
      flare: 0.1,
      tiers: [
        [0.15, 0, 0.7, 3, 3],
        [0.6, 4, -0.45, 0, -6, 0.3],
      ],
    },
    {
      n: 'e2',
      u0: 63,
      u1: 82,
      top: 10,
      plan: [
        [0.4, 90],
        [0.25, 50],
        [0.2, 85],
        [0.15, 36],
      ],
      skew: -0.1,
      push: 0,
      calm: 0.45,
      age: 0.85,
      warm: 0.3,
      flare: 0.08,
      tiers: [
        [0, -4, 0.6, 2, 7],
        [0.3, 0, 0.5, 0, 3, 0.25],
        [0.62, 3, -0.4, 6, -2, 0.3],
      ],
    },
    {
      n: 'e3',
      u0: 82,
      u1: 104,
      top: 4,
      plan: [
        [0.3, 80],
        [0.4, 45],
        [0.3, 70],
      ],
      skew: 0,
      calm: 0.5,
      age: 0.85,
      warm: 0.2,
      tiers: [
        [0, -1, 0.2, 0, 0],
        [0.35, 0.5, 0.3, 0, 0],
        [0.7, 1, 0.2, 0, 0],
      ],
    },
    {
      n: 'w5',
      u0: -116,
      u1: -100,
      top: 3,
      plan: [
        [0.3, 90],
        [0.4, 80],
        [0.3, 40],
      ],
      skew: 0.05,
      calm: 0.5,
      age: 0.88,
      warm: 0.2,
      push: -2,
      tiers: [
        [0, -3, 0.3, 3, 2],
        [0.3, 0, 0.3, 0, 0],
        [0.6, 1, 0.2, 2, 0],
      ],
    },
    {
      n: 'w4',
      u0: -98,
      u1: -80,
      top: 4,
      plan: [
        [0.25, 92],
        [0.45, 80],
        [0.3, 38],
      ],
      skew: -0.05,
      calm: 0.6,
      age: 0.85,
      warm: 0.4,
      tiers: [
        [0, -4, -0.4, 4, 3],
        [0.3, 0, 0.4, 0, 0],
        [0.62, 2, 0.3, -2, 2],
      ],
    },
  ],
  gullies: [
    [
      -17,
      6,
      18,
      0.1,
      8,
      [
        [-200, -4],
        [-70, -4],
        [-66, -2],
        [-54, -3],
        [-49, 0],
        [-30, 1],
        [-26, 0],
        [20, 0],
      ],
    ],
    [
      30,
      5.5,
      15,
      0.06,
      7,
      [
        [-200, -5],
        [-72, -5],
        [-70, -3],
        [-52, -3],
        [-50, -0.5],
        [-36, -0.5],
        [-34, 0.5],
        [20, 0.5],
      ],
    ],
    [-60, 3, 12, 0.14, 4],
    [
      59,
      3.5,
      8,
      0.14,
      4,
      [
        [-200, 8],
        [-86, 8],
        [-84, 4],
        [-76, 4.5],
        [-73, 7],
        [-64, 6],
        [-61, 1],
        [-52, 1.5],
        [-50, 3.5],
        [-42, 3],
        [-39, -1.5],
        [-30, -1],
        [-28, 1],
        [20, 0.5],
      ],
    ],
  ],
  sky: [
    [-130, 0],
    [-96, 0],
    [-84, -3],
    [-72, -4],
    [-64, -8],
    [-60, -6],
    [-57, -2],
    [-55, 2],
    [-52, 4],
    [-50, 7],
    [-46, 8.5],
    [-41, 9],
    [-38, 8],
    [-35, 7.5],
    [-33, 4.5],
    [-30, 3],
    [-27, -2],
    [-23, -7],
    [-17, -10],
    [-14, -8],
    [-12, -3],
    [-10, 1.5],
    [-8, 4],
    [-5, 5],
    [-3, 8.5],
    [1, 10.5],
    [6, 11.5],
    [10, 11],
    [13, 9],
    [16, 8.5],
    [18, 5],
    [21, 3],
    [23, -1.5],
    [26, -7],
    [30, -10],
    [34, -8],
    [37, -4],
    [40, -1],
    [43, 1.5],
    [48, 2],
    [51, 0],
    [55, -3],
    [59, -6],
    [63, -7],
    [67, -5],
    [72, -2],
    [76, 0],
    [120, 0],
  ],
  notches: [
    [-43, 2.5, 1.5],
    [4, 2.5, 1.5],
    [14, 2.5, 1.4],
    [46, 2, 1.5],
    [54, 2.5, 2.5],
    [-29, 2.5, 2],
  ],
};
function steps(seed, lo, hi, a, b, soft = 0.3) {
  const r = rng(seed),
    K = [];
  let x = lo,
    v = 0;
  while (x < hi) {
    const L = a + (b - a) * r() * r();
    v = clamp(v * 0.4 + r.g() * 0.8, -1, 1);
    const t = r.g() * 0.25;
    K.push([x, v], [x + Math.max(0.1, L - Math.min(soft, L * 0.6)), v + t]);
    x += L;
  }
  const st = 0.25,
    T = new Float32Array(Math.ceil((hi - lo) / st) + 2);
  let q = 0;
  for (let i = 0; i < T.length; i++) {
    const xx = lo + i * st;
    while (q < K.length - 2 && K[q + 1][0] < xx) q++;
    const A = K[q],
      B = K[q + 1] || A;
    T[i] = A[1] + (B[1] - A[1]) * sat((xx - A[0]) / (B[0] - A[0] || 1));
  }
  return (x) => T[clamp(((x - lo) / st) | 0, 0, T.length - 1)];
}
export function survey(site, u0, u1) {
  if (site.survey) return site.survey;
  const n = Math.round(u1 - u0) + 41,
    a0 = u0 - 20,
    cy = new Float32Array(n),
    cd = new Float32Array(n),
    fy = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = a0 + i;
    let d = site.t(u, -60),
      best = d;
    let hiG = -1e9;
    for (let q = d; q > -66; q -= 2) hiG = Math.max(hiG, site.H(u, q));
    const fl = u < -40 ? mix(-34, Math.max(-34, Math.min(hiG, 0) - 14), sstep(-50, -80, u)) : -26;
    for (; d > -62; d -= 0.5) {
      best = d;
      const g = site.H(u, d);
      if (g > fl && (site.H(u, d - 8) - g) / 8 < 0.45) break;
    }
    for (let e = 0; e < 16 && (site.H(u, best - 2) - site.H(u, best)) / 2 > 0.35; e++) best -= 0.5;
    cd[i] = best;
    cy[i] = Math.max(site.H(u, best), site.H(u, best - 1.5));
    let f = -92;
    for (let y = u < -70 ? -50 : -70; y > -98; y -= 1) {
      f = y;
      if ((y < -84 || (u < -70 && y < -56)) && (site.ts(u, y - 3) - site.ts(u, y)) / 3 > 1.8) break;
    }
    fy[i] = f;
  }
  const med = (A) => {
    const o = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const w = [];
      for (let e = -4; e <= 4; e++) w.push(A[clamp(i + e, 0, n - 1)]);
      w.sort((p, q) => p - q);
      o[i] = w[4];
    }
    return o;
  };
  const CY = blur(med(cy), n, 1, 2, 2),
    CD = blur(med(cd), n, 1, 3, 2),
    FY = blur(fy, n, 1, 8, 2);
  const at = (A, u) => {
    const f = clamp(u - a0, 0, n - 1.001),
      i = f | 0;
    return A[i] + (A[i + 1] - A[i]) * (f - i);
  };
  return (site.survey = { cy: (u) => at(CY, u), cd: (u) => at(CD, u), fy: (u) => at(FY, u) });
}
export function buildMassing(site, G, C, MS = MASSING) {
  const { w, h, n, cell } = G,
    SV = survey(site, G.u0, G.U(w - 1));
  const E = makeGrid(G.u0 - 20, G.U(w - 1) + 20, G.y0 - 4, G.Y(h - 1) + 4, 1),
    env = new Float32Array(E.n),
    slp = new Float32Array(E.n);
  for (let i = 0; i < E.w; i++) {
    const u = E.U(i),
      c = SV.cy(u);
    for (let j = 0; j < E.h; j++) {
      const y = E.Y(j),
        yy = Math.min(y, c - 3);
      env[j * E.w + i] = site.ts(u, yy) - Math.max(0, y - yy) * 0.25;
    }
  }
  const envS = blur(env, E.w, E.h, 5, 2),
    envV = blur(env, E.w, E.h, 2, 2);
  for (let j = 0; j < E.h; j++)
    for (let i = 0; i < E.w; i++) {
      const a = envS[Math.max(0, j - 4) * E.w + i],
        b = envS[Math.min(E.h - 1, j + 4) * E.w + i];
      slp[j * E.w + i] = clamp((a - b) / 8, 0, 2);
    }
  const ev = (u, y) => sample(E, envV, u, y),
    es = (u, y) => sample(E, envS, u, y);
  const masses = [],
    B = MS.buttresses.map((b, bi) => {
      const r = rng(100 + bi * 17),
        uc = (b.u0 + b.u1) / 2,
        W = b.u1 - b.u0,
        cy = SV.cy(uc),
        fy = SV.fy(uc),
        H = cy - fy;
      const P = [[0, 0]];
      let x = 0,
        d = 0;
      for (const [s, az] of b.plan) {
        x += s * W;
        d += s * W * slopeOf(az);
        P.push([x, d]);
      }
      const mid = pl(P, W / 2),
        pk = Math.min(0.8, 9 / Math.max(1, Math.max(...P.map((p) => p[1])) - Math.min(...P.map((p) => p[1]))));
      for (const p of P) p[1] = (p[1] - mid) * pk;
      const trend = clamp((es(b.u1, cy - H / 2) - es(b.u0, cy - H / 2)) / W, -1, 1) * 0.6;
      const lean = b.lean ?? 0.14;
      const flare = b.flare ?? 0.05;
      const tiers = b.tiers.map(([f, off, dip, il, ir, tp = 0], ti) => {
        const y = cy - b.top - f * (H - b.top),
          yb = ti < b.tiers.length - 1 ? cy - b.top - b.tiers[ti + 1][0] * (H - b.top) : fy;
        const l = b.u0 + il,
          rr = b.u1 - ir,
          tc = (l + rr) / 2;
        let acc = 0,
          m = 0;
        for (let q = 0.1; q < 1; q += 0.2) {
          const yy = mix(y, yb, q);
          acc += es(tc, yy) - lean * (y - yy);
          m++;
        }
        const id = masses.length,
          sd = bi * 8 + ti;
        masses.push({
          name: b.n + ti,
          age: clamp(b.age - 0.1 + r.g() * 0.06, 0.4, 1),
          calm: b.calm,
          warm: b.warm,
          tone: (b.tone || 0) + r.g() * 0.04,
          slab: (b.slab || 0) * (ti > 0 && b.tiers[ti][5] ? 0.3 : 1),
          turf: hash(sd, 77) < 0.7 ? 1 : 0,
        });
        return {
          y,
          yb,
          base: acc / m + off,
          dip,
          tp,
          flare,
          l,
          r: rr,
          tc,
          id,
          sh: r.g() * 2.5,
          top: steps(300 + sd * 7, -60, 60, 2, 10, 0.8),
          sl: steps(400 + sd * 7, -130, 30, 8, 34, 3),
          sr: steps(500 + sd * 7, -130, 30, 8, 34, 3),
          topS: steps(300 + sd * 7, -60, 60, 2, 10, 3),
          bench: r.r(1.5, 2.4),
          amp: ti ? 2.6 : 3,
          side: r.r(1.0, 1.7),
          bite: steps(600 + sd, -130, 80, 6, 26, 2),
        };
      });
      for (const T of tiers) {
        const g = es(T.tc, T.y - 3);
        T.base = clamp(T.base + (b.push || 0), g - 6, g + 8);
      }
      for (let t = tiers.length - 2; t >= 0; t--) {
        const A = tiers[t],
          T = tiers[t + 1],
          cap = T.base - lean * (A.y - T.y) - 3.5;
        if (A.base > cap && T.r - T.l > (A.r - A.l) * 0.7 && !T.tp) A.base = Math.max(cap, es(A.tc, A.y - 3) - 6);
      }
      if (b.top > 3 && !b.noHead) {
        const A = tiers[0],
          id = masses.length,
          hw = A.r - A.l,
          c0 = mix(A.l, A.r, r.r(0.35, 0.65)),
          y = cy + 1;
        masses.push({ name: b.n + 'h', age: 0.92, calm: 0.3, warm: 0.2, tone: -0.04, slab: 0 });
        const mk = (y, l, rr, base, dip) => ({
          y,
          yb: A.y,
          base,
          dip,
          l,
          r: rr,
          tc: (l + rr) / 2,
          id,
          sh: r.g() * 3,
          top: steps(900 + id * 3 + (y | 0), -60, 60, 5, 14, 2),
          sl: steps(950 + id, -130, 30, 14, 30, 5),
          sr: steps(980 + id, -130, 30, 14, 30, 5),
          bench: 2.2,
          amp: 2,
          side: 1.4,
          bite: steps(990 + id, -130, 80, 10, 30, 3),
          head: 1,
        });
        const hb = Math.min(A.base - 4, SV.cd(c0) + 1);
        const heads = [mk(y, A.l - 4, A.r + 4, hb, r.g() * 0.2)];
        if (b.top > 9)
          heads.push(mk(mix(cy, A.y, 0.5), c0 - hw * 0.4, c0 + hw * 0.35, mix(hb, A.base, 0.5), r.g() * 0.4));
        tiers.unshift(...heads);
      }
      return { ...b, uc, W, cy, fy, H, P, trend, lean, tiers };
    });
  const backId = masses.length;
  masses.push({ name: 'back', age: 0.9, calm: 0.3, warm: 0.2, tone: -0.03, slab: 0 });
  const GU = MS.gullies.map(([u, hw, dep, ln, notch, jog], q) => ({
    u,
    hw,
    dep,
    ln,
    notch,
    jog,
    cy: SV.cy(u),
    wob: steps(800 + q, -130, 30, 10, 30, 5),
    wid: steps(820 + q, -130, 30, 8, 28, 4),
    wk: u === 30 ? 0.4 : 1,
    fl: steps(840 + q, -130, 30, 10, 30, 5),
    wl: steps(860 + q, -130, 30, 5, 18, 1.2),
    wr: steps(880 + q, -130, 30, 6, 20, 1.2),
  }));
  const gullyU = (g, y) => g.u + g.ln * (g.cy - y) + g.wob(y) * 2 * g.wk + (g.jog ? pl(g.jog, y) : 0);
  const D = new Float32Array(n),
    T = new Float32Array(n),
    id = new Uint8Array(n),
    lim = new Float32Array(n * 2),
    cw = new Float32Array(n),
    cleft = new Float32Array(n),
    bench = new Float32Array(n),
    head = new Float32Array(n);
  const L = [0, 0, 0];
  const bays = [];
  {
    const r = rng(55);
    for (let u = G.u0 - 20; u < G.U(w) + 20;) {
      const bw = 10 + 20 * r() * r();
      bays.push({ u1: u + bw, uc: u + bw / 2, o: r.g() * 1.5, ph: r() * 20, per: r.r(16, 28), sl: r.g() * 0.25 });
      u += bw;
    }
  }
  const topY = new Float32Array(w),
    notchA = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    const u = G.U(i),
      cy = SV.cy(u),
      fy = SV.fy(u);
    let bi = 0;
    while (bi < bays.length - 1 && u > bays[bi].u1) bi++;
    const bay = bays[bi];
    const act = B.filter((b) => u > b.u0 - 22 && u < b.u1 + 22);
    let nt = 0;
    for (const g of GU) {
      const x = Math.abs(u - g.u) / (g.hw * 2.2);
      if (x < 1) nt = Math.max(nt, g.notch * (1 - x * x) * (0.8 + 0.3 * vnoise(u / 2, 3)));
    }
    notchA[i] = nt;
    const west = 1 - sstep(-30, -10, u),
      outMax = mix(8, 5, west);
    const tTop = site.t(u, cy - 1.5);
    for (let j = 0; j < h; j++) {
      const y = G.Y(j),
        k = j * w + i,
        t = y > cy - 1.5 ? Math.max(site.t(u, y), tTop - (y - cy + 1.5) * 0.3) : site.t(u, y);
      if (y > cy + 30 || y < fy - 8) {
        T[k] = D[k] = t;
        id[k] = backId;
        continue;
      }
      const e = ev(u, y),
        s = es(u, y),
        sl = sample(E, slp, u, y);
      T[k] = t;
      limits(u, y, t, L);
      const room = Math.min(1.5, Math.sqrt(1 + sl * sl));
      const q = (y + bay.ph + (u - bay.uc) * 0.3) / bay.per,
        fq = q - Math.floor(q),
        amp = bay.per * Math.min(sl, 1) * 0.4;
      let d = s - 8 + bay.o + amp * (fq < 0.7 ? 0.5 - fq / 0.7 : -0.5 + (fq - 0.7) / 0.3) + bay.sl * (u - bay.uc),
        who = backId,
        bn = 0;
      for (let a = 0; a < act.length; a++) {
        const b = act[a];
        for (let ti = 0; ti < b.tiers.length; ti++) {
          const Tr = b.tiers[ti];
          const uu = u - b.skew * (y - b.cy + b.H / 2),
            x = uu - Tr.tc;
          const yt = Tr.y - Tr.dip * x + Tr.top(x) * Tr.amp;
          const fz = Tr.flare ? Tr.flare * clamp(Tr.y - y, 0, 50) : 0,
            l = Tr.l - fz + Tr.sl(y) * 2.2,
            r = Tr.r + fz + Tr.sr(y) * 2.2;
          const out = uu < l ? l - uu : uu > r ? uu - r : 0;
          if (out > 14) continue;
          const px = clamp(uu - b.u0 + Tr.sh, 0, b.W);
          let v =
            Tr.base +
            pl(b.P, px) +
            b.trend * (uu - b.uc) -
            (Tr.head
              ? 0.4 * Math.max(-14, Math.min(y, yt) - Tr.y) + b.lean * Math.min(0, y - Tr.y + 14)
              : b.lean * (Math.min(y, yt) - Tr.y));
          const ein = Math.min(uu - l, r - uu),
            bt = Math.max(0, Tr.bite(y + (uu < Tr.tc ? 0 : 40))) * 3;
          if (ein < bt) v -= (bt - Math.max(0, ein)) * 0.6;
          v -= out * Tr.side;
          if (Tr.tp) v += clamp(Tr.tp * x, -7, 3);
          let bb = 0;
          if (y > yt) {
            let up = y - yt;
            const bk = Tr.bench * 0.85;
            if (Tr.topS) up = Math.max(0, up + (Tr.top(x) - Tr.topS(x)) * Tr.amp * sstep(0, 1.5, up));
            v -= up * bk + Math.max(0, up - 6) * 2 + 0.5 * vnoise(u / 4, v / 4);
            bb = 1;
          }
          if (v > d) {
            d = v;
            who = Tr.id;
            bn = Tr.head && y > Tr.yb - 3 ? -1 : bb;
          }
        }
      }
      let gc = 0;
      for (let g = 0; g < GU.length; g++) {
        const Q = GU[g],
          x = (u - gullyU(Q, y)) / (Q.hw * (1 + 0.45 * Q.wid(y) * Q.wk) * (1 + 0.5 * sstep(Q.cy - 25, Q.cy, y)));
        const ax = Math.abs(x);
        if (ax > 2.5) continue;
        const fl =
          s -
          Q.dep *
            (Q.hw < 4 ? 0.6 + 0.75 * Q.fl(y) : 0.85 + 0.3 * Q.fl(y)) *
            mix(0.55, 1, sstep(fy, fy + 25, y)) *
            mix(0.3, 1, sstep(cy - 3, cy - 18, y));
        const wb = (x < 0 ? Q.wl(y) : Q.wr(y)) * (Q.u === 30 && x > 0 ? 0.12 : 0.28),
          bx = Math.max(0, ax - 0.25 + wb * sstep(0.2, 0.6, ax));
        const cutv = fl + (ax < 0.25 ? ax * 3 : 0.75) + bx * (x < 0 ? 24 : 16) * (1 + wb * 1.5);
        if (cutv < d) {
          gc = Math.max(gc, sat((d - cutv) / 6));
          d = cutv;
        }
      }
      const hi = Math.max(e, s) + outMax * room,
        lo = Math.min(e, s) - mix(12, 20, sat(gc * 2)) * Math.min(room, 1.2);
      d = Math.min(d, hi + 1);
      d = Math.max(d, lo);
      {
        const kw = sstep(4, -6, u);
        if (kw > 0) d = mix(d, Math.max(d, t + 1.5 - 6 * sstep(cy - 30, cy - 60, y)), kw);
      }
      const free = 1 - L[2];
      if (L[2] > 0) {
        const ts = Math.max(site.ts(u, y), t - 3);
        d = t + clamp(d - t, -mix(20, 1.0, L[2]), mix(12, 1.0, L[2]));
        if (L[2] >= 1) d = clamp(mix(d, ts, 0.3), t - 1, t + 1);
      }
      D[k] = d;
      id[k] = who;
      lim[k * 2] = L[0];
      lim[k * 2 + 1] = L[1];
      cw[k] = L[2];
      cleft[k] = gc * free;
      bench[k] = Math.max(0, bn) * free;
      if (bn < 0) head[k] = free;
    }
    topY[i] = cy;
  }
  const sky = (u) => {
    let o = MS.sky ? pl(MS.sky, u) : 0;
    for (const [nu, hw, nd] of MS.notches || []) {
      const x = (u - nu) / hw;
      if (x > -1 && x < 1) o -= nd * (x < 0 ? 1 + x : Math.min(1, (1 - x) * 1.8));
    }
    return o + (0.6 * vnoise(u / 4, 7.7) + 0.25 * vnoise(u / 1.3, 3.1)) * sstep(0, 3, Math.abs(o));
  };
  return {
    G,
    D,
    T,
    id,
    lim,
    cw,
    cleft,
    bench,
    head,
    masses,
    C,
    B,
    GU,
    gullyU,
    SV,
    sky,
    notch: notchA,
    cut: null,
    ring: null,
  };
}
export function buildMassingFast(site, G, C, f = 2) {
  f = Math.max(1, Math.round(0.375 / G.cell));
  const w2 = Math.ceil((G.w - 1) / f) + 1,
    h2 = Math.ceil((G.h - 1) / f) + 1,
    c2 = G.cell * f;
  const F = buildMassing(site, makeGrid(G.u0, G.u0 + (w2 - 1) * c2, G.y0, G.y0 + (h2 - 1) * c2, c2), C);
  const { w, h, n } = G,
    up = (A, s = 1) => {
      const O = new Float32Array(n * s);
      for (let j = 0; j < h; j++) {
        const fj = Math.min(h2 - 1.001, j / f),
          j0 = fj | 0,
          v = fj - j0;
        for (let i = 0; i < w; i++) {
          const fi = Math.min(w2 - 1.001, i / f),
            i0 = fi | 0,
            u = fi - i0,
            k = (j0 * w2 + i0) * s,
            o = (j * w + i) * s;
          for (let e = 0; e < s; e++) {
            const a = A[k + e],
              b = A[k + s + e],
              c = A[k + w2 * s + e],
              d = A[k + w2 * s + s + e];
            O[o + e] = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
          }
        }
      }
      return O;
    };
  const id = new Uint8Array(n);
  for (let j = 0; j < h; j++) {
    const j0 = Math.min(h2 - 1, Math.round(j / f)) * w2;
    for (let i = 0; i < w; i++) id[j * w + i] = F.id[j0 + Math.min(w2 - 1, Math.round(i / f))];
  }
  const notch = new Float32Array(w);
  for (let i = 0; i < w; i++) notch[i] = F.notch[Math.min(w2 - 1, Math.round(i / f))];
  return {
    ...F,
    G,
    D: up(F.D),
    T: up(F.T),
    lim: up(F.lim, 2),
    cw: up(F.cw),
    cleft: up(F.cleft),
    bench: up(F.bench),
    head: up(F.head),
    id,
    notch,
  };
}
export function anchors(F, C) {
  const A = { ...C, scars: [], tan: [], seeps: [], broken: [], talus: [], groves: [], seams: [], rim: [], falls: [] };
  const GU = F.GU.slice().sort((a, b) => a.u - b.u);
  for (const g of GU) {
    const fy = F.SV.fy(g.u),
      P = [];
    for (let y = -112; y <= 12; y += 6) P.push([y, F.gullyU(g, y)]);
    A.seams.push(P);
    A.talus.push([F.gullyU(g, fy), g.hw * 2.8, 7 + g.dep * 0.3, 14 + g.hw, 0.35]);
  }
  for (const b of F.B) {
    const r = rng(3024 + Math.round(b.u0) * 7);
    const T = b.tiers.filter((t) => !t.head),
      big = T.slice().sort((p, q) => (q.y - q.yb) * (q.r - q.l) - (p.y - p.yb) * (p.r - p.l))[0];
    const sk = (y) => b.skew * (y - b.cy + b.H / 2);
    A.seeps.push([b.u0 + b.W * (0.5 + r.g() * 0.1), null, 1.25, r.r(55, 75), r.r(2.0, 2.6)]);
    if (b.W > 18 && b.n !== 'main') A.seeps.push([b.u0 + b.W * 0.25, null, 1.15, 55, 2.0]);
    for (const t of T) {
      const ht = t.y - t.yb,
        wd = t.r - t.l,
        lit = t.l + wd * 0.38 + sk(t.y - ht / 2);
      if (ht < 8 || wd < 8) continue;
      if (r() < 0.55) A.tan.push([lit + r.g() * 3, t.y - ht * 0.45, r.r(3, 4), Math.min(13, ht * 0.4), r.r(0.5, 0.8)]);
      if (t !== T[0] && r() < 0.6)
        A.seeps.push([t.l + wd * r.r(0.2, 0.55) + sk(t.y), t.y - 1, 1.15, Math.min(45, ht + 14), 1.8]);
      if (t !== T[0] && r() < 0.5)
        A.groves.push([t.tc + sk(t.y) + r.g() * wd * 0.25, t.y + 1, Math.min(7, wd / 2.5), r() < 0.6 ? 1 : 2]);
      else if (t === T[0] && b.top > 3) A.groves.push([t.tc + sk(t.y), t.y + 1, 6, 1]);
      if (t === big && b.calm > 0.65 && b.n !== 'e1') {
        const hw = Math.min(4.5, wd * 0.16),
          fh = Math.min(16, ht * 0.5),
          y = t.y - ht * 0.55;
        A.scars.push([lit, y, hw, fh / 2, 0.5, 0.38]);
        A.falls.push({ u: lit, y: y + fh / 2, hw, ht: fh, age: 0.38 });
        A.talus.push([lit, hw * 2.8, 8, 15, 0.6]);
        A.broken.push([t.r - 3 + sk(t.yb), t.yb + ht * 0.25, 6, ht * 0.35, 1]);
        A.broken.push([t.l + 3 + sk(t.y), t.y - ht * 0.2, 4, ht * 0.18, 0.7]);
      }
    }
    A.broken.push([b.uc + r.g() * b.W * 0.2, b.fy + 8, b.W * 0.4, 9, 0.95]);
    if (b.calm < 0.6) A.broken.push([b.uc, b.cy - b.H * 0.55, b.W * 0.6, b.H * 0.4, 0.75]);
  }
  return A;
}
