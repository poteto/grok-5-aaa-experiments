import * as __G from '../../../lib/l1gen.js';
import { print as __print } from '../../../lib/l1genh.js';
import * as __L1 from '../../../lib/l1snap.js';

import { Sheet, clamp, sm, mix, wrapC, rng, blur, twice, cavity } from './cloth.js';
import { trimPlan, trimField, SLEEVES } from './x13fabric-trim.js';
export const SLEEVE = {
  n: 512,
  amp: 1,
  crook: 1.0,
  pull: 1.0,
  shoulder: 1.0,
  fore: 1.0,
  fine: 1.0,
  pleat: 0.0045,
  pleatBend: 0.0012,
  pleatGain: 1,
  keep: [1, 5],
  seam: 1.0,
  tape: 0.0006,
  flap: 0.0035,
  mean: 0.3,
  rest: 0.4,
  mesh: 0.65,
  meshPleat: 0.8,
};
/*                                                          */
export function pleatSpan(b0 = 0.2, b1 = 0.41, keep = SLEEVE.keep) {
  const n = Math.max(1, Math.round((b1 - b0 - 0.03) / 0.03)),
    p = (b1 - b0 - 0.03) / n;
  return {
    v0: b0 + 0.015,
    p,
    n,
    k0: keep[0],
    k1: Math.min(n, keep[1]),
    lo: b0 + 0.015 + keep[0] * p,
    hi: b0 + 0.015 + Math.min(n, keep[1]) * p,
  };
}
export function sleeveForm(s, t) {
  return __G.take(
    'sleeve',
    __print([s, t]),
    () => [s, t],
    () => sleeveForm__0(s, t),
  );
}
export const l1run = (a) => sleeveForm__0(a[0], a[1]);
function sleeveForm__0(spec, tune = {}) {
  const T = { ...SLEEVE, ...tune };
  const C = spec.C || 0.56,
    v0 = -0.1,
    v1 = 0.5,
    side = spec.side || 0,
    who = spec.who || 0;
  const w = T.n,
    h = T.n,
    n = w * h,
    seed = 3 + side * 11 + who * 29;
  const A = new Sheet(C, v0, v1, w >> 1, h >> 1, seed),
    Bd = new Sheet(C, v0, v1, w >> 1, h >> 1, seed + 5);
  const dx = C / w,
    dy = (v1 - v0) / h,
    R = rng(seed * 7 + 1),
    jit = (a) => (R() - 0.5) * 2 * a;
  const sg = side ? -1 : 1,
    U = (u) => sg * u;
  const b0 = spec.seams?.[0] > 0 ? spec.seams[0] : 0.2,
    b1 = spec.seams?.[1] > 0 && spec.seams[1] < 1 ? spec.seams[1] : 0.41;
  const PS = pleatSpan(b0, b1, T.keep);
  const strap = spec.strap ?? (side ? 0.42 : 0.41),
    strapW = spec.strapW ?? 0.014;
  const pr =
    spec.patches?.[0]?.rect || (side ? [0.42 - 0.043, 0.01, 0.42 + 0.043, 0.11] : [0.092, 0.024, 0.188, 0.096]);
  const hero = !side && who === 1;
  const low0 = !side && who === 0,
    across = side === 1 && who === 1,
    ease = low0 ? 1.3 : 1;
  const amp = T.amp * (low0 ? 0.85 : across ? 1.15 : 1),
    lim = 0.02 * Math.max(1, amp);
  const more = clamp(T.amp - 1, 0, 1),
    dip = 0.3 + 0.15 * more,
    steep = ease * (1 - 0.25 * more);
  const band = spec.band,
    wav = band?.wa
      ? (u) => band.wa * (Math.sin(u * band.k1 + band.p1) + 0.45 * Math.sin(u * band.k2 + band.p2))
      : () => 0;
  const pk = T.pleatGain * (low0 ? 1.25 : across ? 1.4 : 1),
    NP = 512,
    PV0 = PS.lo - 0.01,
    PDV = (PS.hi - PS.lo + 0.02) / NP,
    PROF = new Float32Array(NP + 1);
  for (let q0 = 0; q0 <= NP; q0++) {
    const v = PV0 + q0 * PDV,
      inside = sm(PS.lo - 0.006, PS.lo, v) * (1 - sm(PS.hi, PS.hi + 0.006, v));
    const q = clamp((v - PS.v0) / PS.p, PS.k0, PS.k1),
      f = q - Math.floor(q),
      dl = Math.min(f, 1 - f) * PS.p;
    const rise = clamp((dl - 0.0015) / 0.007),
      crown = Math.sqrt(clamp((dl - 0.0015) / (PS.p * 0.5 - 0.0015)));
    PROF[q0] = (0.55 * rise * (2 - rise) + 0.45 * crown - 0.6) * inside * pk;
  }
  const WV = new Float32Array(w),
    FULL = new Float32Array(w),
    PACK = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    const u = (i + 0.5) * dx,
      cs = Math.cos((u / C) * 6.2832);
    WV[i] = wav(u);
    FULL[i] = T.pleat * (0.95 - 0.12 * cs);
    PACK[i] = T.pleatBend * (0.95 - 0.12 * cs) * Math.max(cs, 0);
  }
  const pleat = (v) => {
    const q = ((v - PV0) / PDV + 0.5) | 0;
    return q > 0 && q < NP ? PROF[q] : 0;
  };
  const fan = [
    [PS.lo - 0.012, PS.lo - 0.026, PS.lo - 0.085, 0.3, 0.018, 0.015, 0.045, 0.024, 1],
    [PS.hi + 0.008, PS.hi + 0.014, PS.hi + 0.022, 0.28, 0.012, 0.011, 0.02, 0.012, -1],
  ];
  for (const [c0, c1, e, r, d, a, b, c, lip] of fan) {
    const half = (s) => {
      const fixed = (hero || low0) && s > 0,
        rr = fixed ? r : r * (0.85 + 0.15 * R()),
        ee = fixed ? e : e + jit(0.005),
        mid = 0.1 + (rr - 0.1) * 0.5;
      return [
        [0.1, c1],
        [mid, c1 + (ee - c1) * 0.5],
        [rr, ee],
      ].map(([x, v]) => [U(x * s), v]);
    };
    Bd.fold([...half(-1).reverse(), [0, c0], ...half(1)], d * T.crook, a * steep, b, c, {
      in0: 0.32,
      out1: 0.32,
      lip,
      dip,
    });
  }
  const J2 = (pts) => pts.map(([u, v]) => [U(u + jit(hero ? 0 : 0.006)), v + jit(hero ? 0 : 0.003)]);
  const XL = [];
  const lay = (list, k, o = {}) => {
    for (const [p, d, a, b, c, fork] of list) {
      const dd = d * k * (hero ? 1 : 0.9 + 0.15 * R());
      const xp = J2(p);
      XL.push(xp);
      A.fold(xp, dd, a * steep, b, c, { dip, ...o });
      if (fork)
        A.fold(J2(fork), dd * 0.55, a * 0.85 * steep, b * 0.7, c * 0.8, { in0: 0.25, out1: 0.6, keep: false, dip });
    }
  };
  lay(
    [
      [
        [
          [0.46, -0.004],
          [0.38, 0.012],
          [0.31, 0.034],
          [0.26, 0.06],
          [0.222, 0.092],
          [0.198, 0.125],
        ],
        0.02,
        0.016,
        0.055,
        0.035,
        [
          [0.33, 0.028],
          [0.295, 0.062],
          [0.275, 0.108],
        ],
      ],
      [
        [
          [0.32, -0.036],
          [0.25, -0.024],
          [0.18, -0.01],
          [0.12, -0.002],
          [0.07, 0.014],
          [0.03, 0.036],
        ],
        0.017,
        0.016,
        0.05,
        0.03,
      ],
      [
        [
          [-0.2, 0.004],
          [-0.12, 0.022],
          [-0.05, 0.046],
          [0.01, 0.074],
          [0.06, 0.108],
        ],
        0.017,
        0.016,
        0.055,
        0.032,
        [
          [-0.07, 0.04],
          [-0.04, 0.075],
          [-0.025, 0.115],
        ],
      ],
    ],
    T.shoulder,
  );
  lay(
    [
      [
        [
          [0.17, 0.232],
          [0.23, 0.222],
          [0.29, 0.204],
          [0.35, 0.18],
          [0.39, 0.162],
        ],
        0.012,
        0.015,
        0.035,
        0.022,
      ],
      [
        [
          [-0.02, 0.196],
          [0.04, 0.186],
          [0.1, 0.172],
          [0.15, 0.16],
        ],
        low0 ? 0.008 : 0.011,
        0.013,
        0.026,
        0.018,
      ],
    ],
    T.pull,
  );
  const up = Math.min(0.378, strap - strapW - 0.018),
    dn = strap + strapW + 0.016;
  lay(
    [
      [
        [
          [0.22, up - 0.004],
          [0.28, up + 0.002],
          [0.34, up + 0.009],
          [0.4, up + 0.014],
        ],
        0.01,
        0.01,
        0.016,
        0.012,
      ],
      [
        [
          [-0.06, dn - 0.006],
          [0.02, dn - 0.001],
          [0.1, dn + 0.008],
          [0.17, dn + 0.022],
        ],
        0.011,
        0.01,
        0.016,
        0.013,
      ],
      [
        [
          [0.22, dn - 0.006],
          [0.29, dn],
          [0.36, dn + 0.01],
          [0.42, dn + 0.022],
        ],
        0.011,
        0.01,
        0.016,
        0.013,
      ],
    ],
    T.fore,
    { wob: 0.001 },
  );
  const FA = new Float32Array(n >> 2),
    FB = new Float32Array(n >> 2);
  if (T.fine > 0) {
    A.branches(FA, 3, 0.09 * T.fine, 0.007, 0.09);
    Bd.branches(FB, 2, 0.09 * T.fine, 0.007, 0.08);
  }
  const SEW = new Float32Array(n),
    RING = new Float32Array(h),
    HOLD = new Float32Array(h).fill(1),
    lines = { u: [], v: [] };
  const step = (d, e) => sm(-e / 2, e / 2, d);
  const feats = spec.features || [
    {
      kind: 'hem',
      name: 'elbow-top',
      width: 0.034,
      height: 0.0025,
      closed: true,
      side: -1,
      path: [
        [0, b0],
        [C, b0],
      ],
    },
    {
      kind: 'hem',
      name: 'bearing-top',
      width: 0.014,
      height: 0.0035,
      closed: true,
      side: -1,
      path: [
        [0, 0.121],
        [C, 0.121],
      ],
    },
    {
      kind: 'seam',
      name: 'elbow-low',
      width: 0.014,
      height: 0.0026,
      closed: true,
      side: 1,
      path: [
        [0, b1],
        [C, b1],
      ],
    },
    ...[0.25, 0.75].map((q) => ({
      kind: 'tape',
      width: 0.02,
      height: 0.001,
      closed: false,
      side: 0,
      path: [
        [q * C, b0 + 0.008],
        [q * C, b1 - 0.008],
      ],
    })),
  ];
  for (const f of feats) {
    if (f.kind === 'band' || f.kind === 'patch' || !f.path) continue;
    const P = f.path,
      W = f.width,
      dir = f.side || 1;
    if (f.closed) {
      const c = P[0][1],
        top = f.name === 'elbow-top',
        hh = top ? T.flap : f.height * T.seam;
      lines.v.push(c);
      for (let j = 0; j < h; j++) {
        const v = v0 + (j + 0.5) * dy,
          d = (v - c) * dir;
        if (d < -0.03 || d > W + 0.04) continue;
        RING[j] += top
          ? hh * step(d, 0.004) * (1 - sm(0.004, W + 0.012, d)) - 0.4 * hh * Math.exp(-(((d + 0.007) / 0.007) ** 2))
          : hh * step(d, 0.0035) * (1 - sm(W * 0.5, W * 1.3, d)) - 0.3 * hh * Math.exp(-(((d + 0.003) / 0.003) ** 2));
        HOLD[j] = Math.min(
          HOLD[j],
          1 - (top ? 0.15 : 0.5) * sm(-0.012, 0, d) * (1 - sm(W * (top ? 0.4 : 1), W + 0.015, d)),
        );
      }
    } else {
      const tape = f.kind === 'tape',
        hh = tape ? T.tape : f.height * T.seam,
        va = P[0][1],
        vb = P[P.length - 1][1];
      if (tape) lines.u.push((((P[0][0] - W / 2) % C) + C) % C, (((P[0][0] + W / 2) % C) + C) % C);
      const RR = Math.ceil((W * 1.5 + 0.012) / dx);
      for (let j = Math.max(0, Math.floor((va - 0.015 - v0) / dy)); j < h; j++) {
        const v = v0 + (j + 0.5) * dy;
        if (v > vb + 0.015) break;
        let q = 1;
        while (q < P.length - 1 && P[q][1] < v) q++;
        const t = clamp((v - P[q - 1][1]) / (P[q][1] - P[q - 1][1] || 1)),
          cu = P[q - 1][0] + (P[q][0] - P[q - 1][0]) * t;
        const m = sm(va - 0.012, va + 0.012, v) * (1 - sm(vb - 0.012, vb + 0.012, v)),
          ci = Math.round(cu / dx);
        for (let ii = ci - RR; ii <= ci + RR; ii++) {
          const i = ((ii % w) + w) % w,
            k = j * w + i,
            d = wrapC((i + 0.5) * dx - cu, C) * dir;
          if (tape) {
            const ad = Math.abs(d);
            SEW[k] += m * (hh * step(W / 2 - ad, 0.003) - 0.3 * hh * Math.exp(-(((ad - W / 2 - 0.003) / 0.003) ** 2)));
          } else
            SEW[k] +=
              m *
              (hh * step(d, 0.0035) * (1 - sm(W * 0.6, W * 1.4, d)) -
                0.3 * hh * Math.exp(-(((d + 0.003) / 0.003) ** 2)));
        }
      }
    }
  }
  for (let q = PS.k0; q <= PS.k1; q++) lines.v.push(PS.v0 + q * PS.p);
  const g = w >> 1,
    gn = g * g,
    gx = dx * 2,
    gy = dy * 2;
  const MA = A.field(0.3),
    MB = Bd.field(0.3),
    MASK = new Float32Array(gn);
  const pc = [(pr[0] + pr[2]) / 2, (pr[1] + pr[3]) / 2, (pr[2] - pr[0]) / 2, (pr[3] - pr[1]) / 2];
  const freeAt = (v) => 1 - sm(PS.lo - 0.016, PS.lo - 0.002, v) * (1 - sm(PS.hi + 0.002, PS.hi + 0.012, v));
  const rowMask = (v) =>
    sm(0.008, 0.026, Math.abs(v - 0.135)) *
    sm(strapW, strapW + 0.012, Math.abs(v - strap)) *
    sm(-0.08, -0.04, v) *
    (1 - sm(0.466, 0.484, v));
  const sewAt = (v) => 0.3 + 0.7 * sm(strapW, strapW + 0.015, Math.abs(v - strap));
  const nearPatch = (v) => Math.abs(v - pc[1]) < pc[3] + 0.03;
  const patchMask = (u, v) => {
    const du = wrapC(u - pc[0], C),
      dv = v - pc[1];
    return sm(
      0.002,
      0.025,
      side
        ? Math.max(0, Math.hypot(du / pc[2], dv / pc[3]) - 1) * pc[3]
        : Math.hypot(Math.max(Math.abs(du) - pc[2], 0), Math.max(Math.abs(dv) - pc[3], 0)),
    );
  };
  const H0 = new Float32Array(gn),
    B0 = new Float32Array(gn);
  for (let j = 0; j < g; j++) {
    const v = v0 + (j + 0.5) * gy,
      hd = HOLD[j * 2] * freeAt(v) * amp,
      rm = rowMask(v),
      np = nearPatch(v);
    for (let i = 0; i < g; i++) {
      const k = j * g + i;
      H0[k] = (MA[k] + MB[k] * T.rest) * hd;
      B0[k] = MB[k] * (1 - T.rest) * hd;
      FA[k] = (FA[k] + FB[k] * T.rest) * hd;
      FB[k] *= (1 - T.rest) * hd;
      MASK[k] = np ? rm * patchMask((i + 0.5) * gx, v) : rm;
    }
  }
  const aH = blur(H0, g, g, 0.08 / gx, 0.05 / gy),
    aB = blur(B0, g, g, 0.08 / gx, 0.05 / gy);
  const soft = (y, m) => {
    const a = Math.abs(y),
      k = m * 0.7;
    if (a <= k) return y;
    const r = k + (m - k) * Math.tanh((a - k) / (m - k));
    return y < 0 ? -r : r;
  };
  const mk = (T.mesh * (low0 ? 0.8 : 1)) / (1 + 0.4 * more);
  const GH = new Float32Array(gn),
    GB = new Float32Array(gn),
    CH0 = new Float32Array(gn),
    CB0 = new Float32Array(gn);
  for (let j = 0; j < g; j++) {
    const v = v0 + (j + 0.5) * gy,
      root = 1 - sm(0.06, 0.13, v),
      sewK = sewAt(v),
      out = freeAt(v),
      ring = 0.5 * (RING[j * 2] + RING[j * 2 + 1]);
    const inb = v > PV0 - 0.004 && v < PS.hi + 0.014;
    for (let i = 0; i < g; i++) {
      const k = j * g + i,
        m = MASK[k],
        K = j * 2 * w + i * 2;
      const f0 = soft((H0[k] - aH[k] * T.mean) * out, lim),
        f1 = soft((B0[k] - aB[k] * T.mean) * out, lim);
      H0[k] = f0;
      B0[k] = f1;
      const pl = inb ? pleat(v + WV[i * 2]) : 0,
        sw = (ring + SEW[K]) * sewK;
      let yg = f0 * mk + pl * FULL[i * 2] * T.meshPleat + sw;
      if (root > 0) yg = mix(yg, Math.max(yg + 0.002, -0.004), root);
      GH[k] = yg * m;
      GB[k] = (f1 * mk + pl * PACK[i * 2] * T.meshPleat) * m;
      CH0[k] = (f0 + pl * FULL[i * 2] + sw + FA[k]) * m;
      CB0[k] = (f1 + pl * PACK[i * 2] + FB[k]) * m;
    }
  }
  const XP = (SLEEVES[(side ? 1 : 0) + (who ? 2 : 0)] = trimPlan('arm', side, who, C, { fold: XL[1], patch: pr }));
  const XT = trimField(XP, C, v0, v1, g, g),
    XS = twice(XT.T, g, g);
  for (let k = 0; k < gn; k++) CH0[k] += XT.T[k] * MASK[k];
  const CH = twice(cavity(CH0, g, g, gx, gy, 0.006, 0.02, 0.003, 0.008), g, g),
    CB = twice(cavity(CB0, g, g, gx, gy, 0.006, 0.02, 0.003, 0.008), g, g);
  const SH = twice(H0, g, g),
    SB = twice(B0, g, g),
    H = twice(FA, g, g),
    B = twice(FB, g, g);
  for (let j = 0; j < h; j++) {
    const v = v0 + (j + 0.5) * dy,
      rm = rowMask(v),
      np = nearPatch(v),
      sewK = sewAt(v),
      ring = RING[j],
      inb = v > PV0 - 0.004 && v < PS.hi + 0.014;
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        m = np ? rm * patchMask((i + 0.5) * dx, v) : rm,
        pl = inb ? pleat(v + WV[i]) : 0;
      const y = (SH[k] + pl * FULL[i] + (SEW[k] + ring) * sewK) * m,
        yb = (SB[k] + pl * PACK[i]) * m;
      SH[k] = y + XS[k] * m;
      SB[k] = yb;
      H[k] = y + (H[k] + XS[k]) * m;
      B[k] = yb + B[k] * m;
    }
  }
  return { w, h, rect: [0, v0, C, v1], dx, dy, H, B, g, GH, GB, SH, SB, CH, CB, lines, kind: 'arm', span: PS };
}
