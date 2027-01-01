import {
  rng,
  clamp,
  sat,
  mix,
  add,
  sub,
  mul,
  mad,
  norm,
  len,
  lerp3,
  quatFrom,
  qrot,
  TreeBuilder,
  vnoise3,
} from '../gen/util.js';

const UP = [0, 1, 0];

const at = (H, x, d, z = 0) => [-z, H - d, x];

export const OPEN = {
  'tl-open-a': {
    H: 13,
    seed: 5,
    o: { core: 0.8, dens: 5.5, gap: 1.2 },
    stem: [
      [0, 0],
      [1.2, 0.15],
      [2.6, 0.15],
      [4, 0.3],
      [7, 0.45],
      [13, 0.5],
    ],
    boughs: [
      [0.75, 0.4, 0.5, 0.12, 0.8],
      [1.0, -0.3, 0.5, 0.14, 0.8],
      [1.2, 0.75, 0.6, 0.18, 1.0, 0.2],
      [1.55, -0.55, 0.55, 0.18, 1.0, -0.2],
      [1.75, 0.85, 0.6, 0.2, 1.0, 0.2],
      [2.05, -0.7, 0.55, 0.18, 1.0, 0.2],
      [2.3, 1.0, 0.6, 0.2, 1.0, -0.3],
      [2.65, -1.0, 0.65, 0.22, 1.1, 0.1],
      [2.75, 0.8, 0.5, 0.22, 1.0, 0.5],
      [3.05, 1.6, 0.9, 0.26, 1.1, -0.2],
      [3.4, -1.4, 0.8, 0.26, 1.1, 0.3],
      [3.6, 0.7, 0.5, 0.34, 1.2, 0.9],
      [3.95, 2.0, 0.8, 0.32, 1.2, 0.1],
      [4.25, -1.8, 0.8, 0.32, 1.2, -0.3],
      [4.6, 0.0, 0.5, 0.4, 1.3, 1.1],
      [4.9, 2.4, 0.7, 0.4, 1.2, -0.3],
      [5.3, -2.3, 0.7, 0.42, 1.2, 0.4],
      [5.7, 1.3, 0.5, 0.45, 1.3, 1.1],
      [6.2, -1.0, 0.5, 0.45, 1.3, 1.1],
      [6.6, 2.6, 0.5, 0.45, 1.2, 0.3],
      [7.1, -2.4, 0.5, 0.45, 1.2, -0.3],
      [7.7, 1.2, 0.4, 0.5, 1.2, 1.0],
      [8.4, -1.6, 0.4, 0.5, 1.1, 0.6],
      [9.2, 2.0, 0.4, 0.5, 1.0, 0.2],
    ],
    core: [
      [0.5, 0.06],
      [1.2, 0.25],
      [2.2, 0.4],
      [3.0, 0.6],
      [3.8, 0.9],
      [5, 1.3],
      [9, 1.3],
    ],
    gaps: [
      [1.95, 0.6, 0.25],
      [2.35, -0.4, 0.25],
      [2.7, 0.75, 0.25],
      [3.1, -0.7, 0.28],
      [3.6, 1.25, 0.28],
    ],
  },
  'tl-open-b': {
    H: 11.4,
    seed: 9,
    o: { core: 0.8, dens: 5.5, gap: 1.2 },
    stem: [
      [0, 0],
      [1, 0.3],
      [2, 0.55],
      [3.2, 0.8],
      [5, 1.1],
      [11.4, 1.5],
    ],
    boughs: [
      [0.65, 0.45, 0.5, 0.12, 0.8],
      [0.9, -0.2, 0.5, 0.14, 0.9],
      [1.2, 0.85, 0.55, 0.17, 1.0, 0.2],
      [1.5, -0.35, 0.55, 0.18, 1.0, -0.2],
      [1.8, 1.1, 0.6, 0.2, 1.0, 0.2],
      [2.1, 0.1, 0.5, 0.16, 0.8, 0.3],
      [2.45, -0.35, 0.6, 0.2, 1.0, 0.1],
      [2.8, 1.7, 0.75, 0.26, 1.2, -0.2],
      [3.25, 0.05, 0.6, 0.24, 1.0, 0.3],
      [3.55, 2.0, 0.7, 0.3, 1.1, 0.2],
      [3.85, 0.9, 0.4, 0.36, 1.2, 0.9],
      [4.2, -0.5, 0.6, 0.34, 1.2, -0.2],
      [4.6, 2.6, 0.6, 0.38, 1.2, 0.3],
      [5.1, 0.5, 0.5, 0.42, 1.3, 1.0],
      [5.6, -0.8, 0.5, 0.42, 1.2, 0.2],
      [6.2, 2.8, 0.5, 0.45, 1.2, -0.3],
      [6.8, 1.3, 0.4, 0.5, 1.2, 1.0],
      [7.5, -0.5, 0.4, 0.5, 1.1, 0.3],
      [8.3, 2.5, 0.4, 0.5, 1.0, 0.3],
    ],
    core: [
      [0.5, 0.06],
      [1.2, 0.22],
      [2.2, 0.32],
      [3.2, 0.55],
      [4.5, 1.1],
      [8, 1.2],
    ],
    gaps: [
      [2.05, 0.15, 0.25],
      [2.3, 1.05, 0.26],
      [2.95, 0.35, 0.24],
      [1.45, 0.55, 0.16],
    ],
  },
  'tl-open-c': {
    H: 12,
    seed: 13,
    stem: [
      [0, 0],
      [1, 0.1],
      [2.4, 0.15],
      [3.5, 0.3],
      [6, 0.4],
      [12, 0.4],
    ],
    boughs: [
      [0.55, 0.45, 0.5, 0.14, 0.9],
      [0.8, -0.4, 0.5, 0.16, 0.9],
      [0.95, 0.85, 0.6, 0.2, 1.1, -0.2],
      [0.75, -1.5, 1.0, 0.16, 1.0, 0.1],
      [1.25, -1.1, 0.7, 0.22, 1.1, 0.2],
      [1.4, 0.95, 0.6, 0.24, 1.1, 0.3],
      [1.75, -1.0, 0.6, 0.26, 1.1, 0.2],
      [1.8, 0.2, 0.4, 0.28, 1.1, 0.7],
      [2.1, 1.25, 0.65, 0.26, 1.1, 0.1],
      [2.6, 1.1, 0.55, 0.2, 0.9, -0.2],
      [2.75, -0.3, 0.45, 0.18, 0.7, 0.3],
      [3.05, 1.8, 0.75, 0.26, 1.1, -0.1],
      [3.4, -0.5, 0.5, 0.26, 1.0, 0.3],
      [3.65, 0.7, 0.4, 0.38, 1.3, 1.0],
      [3.9, 2.3, 0.7, 0.36, 1.2, 0.2],
      [4.4, 1.2, 0.5, 0.42, 1.3, 0.9],
      [4.9, 2.7, 0.6, 0.42, 1.2, 0.2],
      [5.4, -1.2, 0.5, 0.45, 1.3, 0.8],
      [6.0, 1.0, 0.5, 0.5, 1.3, 1.1],
      [6.6, 2.6, 0.5, 0.45, 1.2, -0.3],
      [7.3, -0.8, 0.4, 0.5, 1.2, 0.8],
      [8.2, 1.8, 0.4, 0.5, 1.1, 0.3],
      [9, -0.8, 0.4, 0.5, 1.0, 0.3],
    ],
    core: [
      [0.5, 0.08],
      [1.0, 0.35],
      [1.8, 0.5],
      [2.4, 0.22],
      [2.9, 0.3],
      [3.6, 0.8],
      [5, 1.4],
      [9, 1.3],
    ],
    gaps: [
      [1.0, -0.75, 0.25],
      [1.2, 0.45, 0.22],
      [2.05, -0.3, 0.28],
      [2.45, -0.1, 0.3],
      [2.85, 0.75, 0.25],
      [3.4, 1.3, 0.26],
    ],
    side: {
      stem: [
        [2.1, -1.5],
        [3.2, -1.45],
        [4.5, -1.1],
        [6, 0.4],
      ],
      boughs: [
        [2.55, -1.15, 0.45, 0.15, 0.9],
        [2.8, -2.0, 0.5, 0.2, 1.0, 0.2],
        [3.15, -0.95, 0.5, 0.22, 1.0, -0.2],
        [3.4, -2.4, 0.6, 0.26, 1.1, 0.1],
        [3.85, -1.5, 0.4, 0.36, 1.3, 0.9],
        [4.3, -2.9, 0.6, 0.38, 1.2, -0.1],
        [4.9, -1.8, 0.5, 0.45, 1.3, 0.9],
        [5.6, -3.0, 0.5, 0.45, 1.2, 0.2],
      ],
      core: [
        [2.4, 0.08],
        [3, 0.35],
        [4, 0.8],
        [5.5, 1.0],
      ],
    },
  },
};

const along = (S, d) => {
  if (d <= S[0][0]) return S[0][1];
  for (let i = 1; i < S.length; i++)
    if (d <= S[i][0]) return mix(S[i - 1][1], S[i][1], (d - S[i - 1][0]) / (S[i][0] - S[i - 1][0]));
  return S[S.length - 1][1];
};

export function openVariants() {
  return Object.keys(OPEN)
    .map((id) => ({ id, form: id }))
    .map((e) => ({
      height: OPEN[e.form].H,
      radius: 2.2,
      age: 0.7,
      exposure: 0.4,
      crowd: 0.5,
      cover: [0, 1],
      scatter: false,
      role: 'open',
      face: [-1, 0],
      gain: [1.12, 1.08, 0.95],
      ...e,
      crown: 1,
      open: 1,
    }));
}

export function growOpen(kit, K, v) {
  const F = OPEN[v.form],
    H = F.H,
    R = rng(F.seed);
  const o = F.o || {},
    dens = o.dens ?? 6.2,
    thick = 1,
    reach = 1,
    sc0 = 0.95,
    back = 0.5,
    core = o.core ?? 1.1,
    gap = o.gap ?? 1.1,
    fine = 0.35;
  const tb = new TreeBuilder(kit.species);
  const mid = K.kinds.mid,
    tip = K.kinds.tip[0],
    wisp = K.kinds.wisp[0];
  let area = 0;
  const inGap = (c) => (F.gaps || []).some(([d, x, r]) => Math.hypot(c[2] - x, (H - c[1] - d) * 1.2) < r * gap);
  const put = (mod, c, dir, s, b, tone, flex = 0.8) => {
    const a = kit.modules[mod].area * s * s;
    if (inGap(c)) return a;
    const q = quatFrom(dir, UP, R.g() * 0.5),
      o = qrot(q, kit.modules[mod].center);
    tb.place(mod, mad(c, o, -s), q, s, b, sat(tone), flex);
    area += a;
    return a;
  };
  const stemPts = (S, r0, r1, z0 = 0) => {
    const d0 = S[0][0] + 0.3,
      d1 = S[S.length - 1][0],
      n = Math.ceil((d1 - d0) / 0.8),
      P = [];
    for (let i = n; i >= 0; i--) {
      const t = i / n,
        d = mix(d0, d1, t),
        wob = 0.06 * Math.sin(d * 1.3 + F.seed) * sat(t * 5);
      P.push([
        ...at(H, along(S, d) + wob, d, z0 * (1 - t) + 0.05 * Math.cos(d + F.seed)),
        mix(r1, r0, Math.pow(t, 0.8)),
      ]);
    }
    return P;
  };
  const leader = (b, S, k = 1) => {
    const d0 = S[0][0];
    for (let i = 0; i < 14; i++) {
      const d = d0 + 0.25 + i * 0.08,
        a = i * 2.4,
        r = i * 0.022 * k,
        sp = 0.05 + i * 0.045;
      put(
        i > 7 && i % 3 === 2 ? mid[0] : tip,
        at(H, along(S, d) + Math.cos(a) * r, d, Math.sin(a) * r),
        [-Math.sin(a) * sp, 1, Math.cos(a) * sp],
        (0.65 + i * 0.035) * k,
        b,
        0.62 + R.g() * 0.08,
      );
    }
  };
  const bough = (b, S, [d, x, rise, th, w, z = 0], z0 = 0) => {
    const sx = along(S, d + rise),
      ex = sx + (x - sx) * reach;
    const A = at(H, sx, d + rise, z0),
      E = at(H, ex, d, z + z0),
      L = len(sub(E, A));
    const out = norm([E[0] - A[0], 0, E[2] - A[2]]),
      side = [-out[2], 0, out[0]];
    const P = [],
      n = 5,
      r0 = clamp(0.016 + L * 0.014, 0.018, 0.055),
      bend = (R() - 0.5) * 0.2 * L;
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        q = lerp3(A, E, t);
      q[1] = A[1] + (E[1] - A[1]) * (0.3 * t + 0.7 * t * t) - 0.05 * L * Math.sin(Math.PI * t);
      P.push([...mad(q, side, bend * Math.sin(Math.PI * t)), mix(r0, 0.008, t)]);
    }
    const bi = tb.branch(P, b, 1);
    const T = th * thick,
      tone = 0.5 + R.g() * 0.14 + (z > 0.3 ? 0.06 : 0),
      high = 1 - sat((d - 3) / 2);
    const from = L > 1.4 ? 0.15 : 0.05,
      span = L * (1 - from),
      wide = Math.max(0.3, span * 0.5);
    const want = dens * w * span * (2 * T + 0.25) * mix(0.7, 1.3, high);
    const clumps = Math.max(1, Math.round(span / 0.55));
    const C = Array.from({ length: clumps }, (_, i) => ({
      t: mix(from, 1, (i + 0.5 + R.g() * 0.25) / clumps),
      o: R.g() * wide * 0.5,
      y: R.g() * T * 0.5,
    }));
    let got = 0,
      guard = 0;
    while (got < want && guard++ < 300) {
      const c = C[guard % clumps],
        t = clamp(c.t + R.g() * 0.12, from * 0.8, 1.05),
        S0 = tb.at(bi, Math.min(1, t)),
        q = S0.p;
      const taper = 1.15 - 0.85 * sat((t - 0.3) / 0.75);
      const p = add(mad(q, side, c.o + R.g() * wide * 0.55 * taper), [0, (R() - 0.4) * 2 * T * taper + c.y, 0]);
      const dir = norm(add(add(mul(S0.d, 1.0), mul(side, R.g() * 0.6)), [0, R.r(0.0, 0.6), 0]));
      const s = clamp(
        sc0 * R.r(0.8, 1.2) * mix(0.85, 1.1, sat(L / 2.2)) * mix(1.3, 1, high) * mix(1, 0.85, sat((t - 0.6) / 0.4)),
        0.6,
        1.4,
      );
      const m = R() < fine * (0.4 + high) * (0.5 + t) ? (R() < 0.6 ? wisp : tip) : R.pick(mid);
      got += put(m, p, dir, s, bi, tone + R.g() * 0.08 + (p[1] - q[1]) * 0.3);
    }
    for (let i = 0; i < (high > 0.3 && d > 1.2 ? 3 : 1); i++) {
      const q = i < 2 ? E : tb.at(bi, R.r(0.4, 0.9)).p;
      put(
        i % 2 ? tip : wisp,
        add(mad(q, side, R.g() * 0.2), [0, i < 2 ? R.r(0, 0.15) : T + 0.1, 0]),
        norm(add(add(mul(out, i < 2 ? 1 : 0.5), mul(side, R.g() * 0.4)), [0, R.r(0.5, 1.3), 0])),
        R.r(0.8, 1.15),
        bi,
        tone + 0.1,
        1,
      );
    }
  };
  const fillCore = (b, S, C, z0) => {
    if (!C || core <= 0) return;
    let acc = 0;
    for (let d = C[0][0]; d < C[C.length - 1][0]; d += 0.1) {
      const r = along(C, d);
      acc += (Math.min(r, 0.8) * 1.4 * core * dens) / 6.5;
      for (; acc >= 1; acc--) {
        const a = R() * 6.283,
          q = r * Math.sqrt(R()),
          x = Math.cos(a) * q,
          z = Math.sin(a) * q;
        if (vnoise3(x * 1.8 + 9, d * 2.4, z * 1.8 + 9, F.seed) < 0.42 && r < 0.9) continue;
        put(
          R.pick(mid),
          at(H, along(S, d) + x, d + R.g() * 0.08, z + z0),
          norm([-z, 0.6 + R() * 0.6, x + 1e-3]),
          clamp(sc0 * R.r(0.8, 1.1) * (r > 0.8 ? 1.3 : 1), 0.6, 1.4),
          b,
          0.45 + R.g() * 0.1,
          0.5,
        );
      }
    }
  };
  const grow = (b, S, list, z0, C) => {
    leader(b, S);
    fillCore(b, S, C, z0);
    list.forEach((B, i) => {
      bough(b, S, B, z0);
      if (B[0] > 1 && back > 0) {
        const sx = along(S, B[0]),
          l = Math.max(0.7, Math.abs(B[1] - sx)) * 0.9,
          sg = i % 2 ? 1 : -1;
        bough(b, S, [B[0] + 0.1, sx + (B[1] - sx) * 0.45, B[2], B[3], B[4] * back, sg * l], z0);
      }
    });
  };
  const main = tb.branch([[...at(H, along(F.stem, H), H + 0.4), 0.2], ...stemPts(F.stem, 0.17, 0.012)], -1, 0);
  grow(main, F.stem, F.boughs, 0, F.core);
  if (F.side) {
    const s = tb.branch(stemPts(F.side.stem, 0.09, 0.012, 0.3), main, 1);
    grow(s, F.side.stem, F.side.boughs, 0.2, F.side.core);
  }
  return tb.build({ leafArea: area, variant: v.id });
}
