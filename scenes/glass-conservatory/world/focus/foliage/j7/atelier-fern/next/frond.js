import { sub, madd, cross, len, norm, lerp3, clamp, mix, ss, rot, perp, wave, curve, RAD } from './lib.js';
import { tagFor } from './form.js';

const tagAt = (age, tag) => clamp(age) + 128 + 2 * tag;

export const grownTag = (age, look = 0, plain = false, open = false, fresh = false) =>
  tagFor(Math.round(clamp(age) * 15) + (open ? 16 : 0), 4 + look + (plain ? 2 : 0) + (fresh ? 4 : 0));

export const cellU = (along, side) => 2 * Math.round(clamp(along) * 31) + (side > 0 ? 1 : 0) + 0.05;
export const cellV = (reach) => clamp(Math.round((reach - 0.4) / 0.2), 0, 3) + 0.05;

const env = (w, peak, low) => [
  [0, w * low],
  [peak * 0.5, w * (low + (1 - low) * 0.75)],
  [peak, w],
  [peak + (1 - peak) * 0.3, w * 0.79],
  [peak + (1 - peak) * 0.6, w * 0.53],
  [peak + (1 - peak) * 0.85, w * 0.24],
  [1, w * 0.06],
];
const TAP = [
  [0, 0.88],
  [0.12, 1],
  [0.4, 0.78],
  [0.65, 0.55],
  [0.85, 0.32],
  [1, 0.12],
];
export const FORMS = {
  athyrium: {
    stipe: 0.17,
    env: env(0.24, 0.38, 0.38),
    ang: [
      [0, 76],
      [1, 49],
    ],
    tap: TAP,
    asp: 0.162,
    gap: 0.62,
    sweep: 0.48,
    pairs: 19,
    pinn: 16,
    vee: 0.22,
    droop: 0.36,
    hang: 0.28,
    sickle: 0.1,
    shape: [
      [0, 0.85],
      [0.3, 1],
      [0.68, 0.9],
      [0.91, 0.58],
    ],
    hue: 0,
    tr: 1.0,
    look: 0,
  },
  thelypteris: {
    stipe: 0.18,
    env: env(0.25, 0.3, 0.55),
    ang: [
      [0, 79],
      [1, 53],
    ],
    tap: TAP,
    asp: 0.156,
    gap: 0.62,
    sweep: 0.42,
    pairs: 19,
    pinn: 16,
    vee: 0.24,
    droop: 0.35,
    hang: 0.27,
    sickle: 0.1,
    shape: [
      [0, 0.95],
      [0.4, 1],
      [0.74, 0.9],
      [0.93, 0.6],
    ],
    hue: 0.08,
    tr: 1.03,
    look: 0,
  },
  dryopteris: {
    stipe: 0.22,
    env: env(0.28, 0.2, 0.8),
    ang: [
      [0, 73],
      [1, 49],
    ],
    tap: TAP,
    asp: 0.168,
    gap: 0.62,
    sweep: 0.46,
    pairs: 18,
    pinn: 15,
    vee: 0.18,
    droop: 0.35,
    hang: 0.3,
    sickle: 0.09,
    shape: [
      [0, 0.95],
      [0.45, 1],
      [0.78, 0.92],
      [0.94, 0.62],
    ],
    hue: -0.2,
    tr: 0.94,
    look: 1,
  },
  woodwardia: {
    stipe: 0.14,
    env: [
      [0, 0.1],
      [0.15, 0.17],
      [0.32, 0.2],
      [0.55, 0.17],
      [0.8, 0.1],
      [1, 0.02],
    ],
    ang: [
      [0, 74],
      [0.5, 64],
      [1, 46],
    ],
    tap: [
      [0, 0.8],
      [0.15, 1],
      [0.5, 0.85],
      [0.8, 0.55],
      [1, 0.2],
    ],
    asp: 0.19,
    gap: 0.56,
    sweep: 0.7,
    pairs: 18,
    pinn: 13,
    vee: 0.3,
    droop: 0.4,
    hang: 0.4,
    sickle: 0.18,
    shape: [
      [0, 1.0],
      [0.35, 0.95],
      [0.7, 0.75],
      [0.92, 0.4],
    ],
    hue: 0.05,
    tr: 1.0,
    look: 1,
    web: 0.26,
    minPairs: 7,
  },
  nephrolepis: {
    once: true,
    stipe: 0.1,
    env: [
      [0, 0.045],
      [0.15, 0.08],
      [0.35, 0.1],
      [0.6, 0.095],
      [0.85, 0.06],
      [1, 0.015],
    ],
    ang: [
      [0, 88],
      [0.6, 78],
      [1, 55],
    ],
    tap: TAP,
    asp: 0.14,
    gap: 0.56,
    pairs: 40,
    pinn: 1,
    vee: 0.22,
    droop: 0.36,
    hang: 0.22,
    sickle: 0.14,
    shape: [
      [0, 0.7],
      [0.1, 1.05],
      [0.25, 1],
      [0.6, 0.85],
      [0.85, 0.6],
      [1, 0.15],
    ],
    ear: 0.3,
    hue: 0.08,
    tr: 1.0,
    look: 0,
    minPairs: 14,
  },
  blechnum: {
    once: true,
    stipe: 0.08,
    env: [
      [0, 0.03],
      [0.2, 0.09],
      [0.45, 0.15],
      [0.7, 0.13],
      [0.9, 0.07],
      [1, 0.02],
    ],
    ang: [
      [0, 75],
      [0.5, 60],
      [1, 42],
    ],
    tap: TAP,
    asp: 0.1,
    gap: 0.47,
    pairs: 30,
    pinn: 1,
    vee: 0.4,
    droop: 0.32,
    hang: 0.3,
    sickle: 0.22,
    shape: [
      [0, 1.2],
      [0.12, 1],
      [0.5, 0.9],
      [0.8, 0.6],
      [1, 0.1],
    ],
    ear: 0,
    hue: -0.05,
    tr: 0.85,
    look: 1,
    minPairs: 12,
  },
  cyrtomium: {
    once: true,
    stipe: 0.2,
    env: [
      [0, 0.15],
      [0.2, 0.19],
      [0.5, 0.17],
      [0.8, 0.12],
      [1, 0.06],
    ],
    ang: [
      [0, 72],
      [0.5, 62],
      [1, 45],
    ],
    tap: TAP,
    asp: 0.24,
    gap: 0.5,
    pairs: 11,
    pinn: 1,
    vee: 0.3,
    droop: 0.3,
    hang: 0.3,
    sickle: 0.2,
    shape: [
      [0, 0.35],
      [0.12, 0.95],
      [0.3, 1],
      [0.6, 0.75],
      [0.85, 0.38],
      [1, 0.05],
    ],
    ear: 0.35,
    hue: -0.1,
    tr: 0.8,
    look: 1,
    minPairs: 6,
    tip: 0.14,
    tipw: 0.035,
  },
  davallia: {
    stipe: 0.22,
    env: env(0.29, 0.18, 0.85),
    ang: [
      [0, 68],
      [1, 46],
    ],
    tap: TAP,
    asp: 0.18,
    gap: 0.62,
    sweep: 0.56,
    pairs: 17,
    pinn: 14,
    vee: 0.18,
    droop: 0.34,
    hang: 0.28,
    sickle: 0.1,
    shape: [
      [0, 0.75],
      [0.38, 1],
      [0.7, 0.86],
      [0.92, 0.55],
    ],
    hue: -0.08,
    tr: 0.97,
    look: 1,
  },
};
const prep = (F) => {
  F.max = Math.max(...F.env.map((e) => e[1]));
  F.E = Float32Array.from({ length: 33 }, (_, i) => curve(F.env, i / 32) / F.max);
  F.A = Float32Array.from({ length: 33 }, (_, i) => curve(F.ang, i / 32) * RAD);
  F.T = Float32Array.from({ length: 33 }, (_, i) => curve(F.tap, i / 32));
  if (F.once) F.S = Float32Array.from({ length: 33 }, (_, i) => curve(F.shape, i / 32));
  return F;
};
for (const F of Object.values(FORMS)) prep(F);
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const tab = (T, x) => {
  const y = clamp(x) * 32,
    i = Math.min(31, y | 0);
  return T[i] + (T[i + 1] - T[i]) * (y - i);
};

export const DETAIL = [
  { pairs: 1.05, pinn: 1.1, rows: 4, costa: 4, cost: 7000 },
  { pairs: 0.95, pinn: 0.95, rows: 3, costa: 4, cost: 4300 },
  { pairs: 0.9, pinn: 0.8, rows: 2, costa: 3, cost: 2300 },
  { pairs: 0.8, pinn: 0.7, rows: 2, costa: 3, cost: 1700 },
  { pairs: 0.7, pinn: 0.6, rows: 2, costa: 2, cost: 1300 },
  { pairs: 0.6, pinn: 0.5, rows: 2, costa: 2, cost: 900 },
];

const rowsOf = (S, n) =>
  n >= 4
    ? S
    : n === 3
      ? [S[0], [0.55, S[1][1] * 0.98], [0.88, S[3][1] * 1.25]]
      : [
          [0, S[0][1]],
          [0.74, S[2][1] * 1.02],
        ];
const rows = (F) => {
  F.R = { 2: rowsOf(F.shape, 2), 3: rowsOf(F.shape, 3), 4: rowsOf(F.shape, 4) };
  return F;
};
for (const F of Object.values(FORMS)) rows(F);

export const formOf = (name, over = {}) => rows(prep({ ...FORMS[name], ...over }));

export function heading(pts, L, dir) {
  const K = pts.length - 1;
  let x = pts[K][0] - pts[0][0],
    z = pts[K][2] - pts[0][2];
  if (Math.hypot(x, z) < L * 0.12) {
    x = 0;
    z = 0;
    for (let i = 2; i <= K; i++) {
      x += pts[i][0] - pts[0][0];
      z += pts[i][2] - pts[0][2];
    }
    if (Math.hypot(x, z) < L * 0.1) return dir || [1, 0, 0];
  }
  const l = Math.hypot(x, z);
  return [x / l, 0, z / l];
}

export function growFrond(M, f) {
  const F = f.form,
    Q = DETAIL[f.detail ?? 1],
    r = f.r,
    pts = f.pts,
    K = pts.length - 1,
    L = f.L,
    st = M.st;
  const d = heading(pts, L, f.dir);
  const s0 = [-d[2], 0, d[0]],
    T = [],
    S = [],
    N = [];
  if (f.frames) {
    T.push(...f.frames.T);
    S.push(...f.frames.S);
    N.push(...f.frames.N);
  } else
    for (let i = 0; i <= K; i++) {
      const t = norm(sub(pts[Math.min(K, i + 1)], pts[Math.max(0, i - 1)])),
        a = (f.roll || 0) + (f.twist || 0) * (i / K);
      let s = perp(s0, t),
        n = cross(s, t);
      s = rot(s, t, a);
      n = rot(n, t, a);
      T.push(t);
      S.push(s);
      N.push(n);
    }
  const at = (u) => {
    const x = clamp(u) * K,
      i = Math.min(K - 1, x | 0),
      w = x - i;
    return [
      lerp3(pts[i], pts[i + 1], w),
      norm(lerp3(T[i], T[i + 1], w)),
      norm(lerp3(S[i], S[i + 1], w)),
      norm(lerp3(N[i], N[i + 1], w)),
    ];
  };
  const plant = 256 + ((f.plant || 0) & 31),
    lk = f.spec ? 128 : 0,
    tagP = grownTag(f.age, F.look, true, !!f.open && !f.spec, true) + lk,
    tag = grownTag(f.age, F.look, false, !!f.open, true) + lk,
    age0 = f.age0 ?? mix(0.15, 0.5, f.age);
  const wind = (u, fl) => {
    const a = Math.round(clamp(u) * 16) / 16;
    st[4] = 0.7 * a * (0.5 + 0.5 * a);
    st[5] = 0;
    st[6] = Math.round(clamp(fl, 0, 0.45) * 20) / 20;
    st[7] = 0.3;
  };
  const ex = (m, age, tg, rnd, tr) => {
    st[8] = m;
    st[9] = tagAt(age, tg);
    st[10] = plant + 0.02 + 0.96 * rnd;
    st[11] = tr;
  };
  const G0 = f.gain ?? 0,
    gainAt = f.gainAt || (() => G0);
  const r0 = clamp(L * (f.stalk ?? 0.0058), 0.0015, 0.006),
    stem = f.stem || f.col,
    stem2 = lerp3(stem, f.col, 0.5).map((x) => x * (f.spec ? 0.85 : 1.2));
  ex(3, 0.4, tagP, 0.5, 0.3);
  st[3] = G0 - 0.1;
  {
    let prev = -1;
    const step = Q.rows >= 3 ? 1 : 2;
    for (let i = 0; i <= K; i += step) {
      const u = i / K,
        w = r0 * (1 - 0.8 * u),
        p = pts[i],
        s = S[i],
        n = N[i];
      wind(u, 0);
      M.col(lerp3(stem, stem2, ss(0.05, 0.4, u)));
      const b = M.v(
        p[0] - s[0] * w,
        p[1] - s[1] * w,
        p[2] - s[2] * w,
        n[0] - s[0] * 0.8,
        n[1] - s[1] * 0.8,
        n[2] - s[2] * 0.8,
        0.4,
        0.4,
      );
      M.v(p[0] + n[0] * w, p[1] + n[1] * w, p[2] + n[2] * w, n[0], n[1], n[2], 0.5, 0.4);
      M.v(
        p[0] + s[0] * w,
        p[1] + s[1] * w,
        p[2] + s[2] * w,
        n[0] + s[0] * 0.8,
        n[1] + s[1] * 0.8,
        n[2] + s[2] * 0.8,
        0.6,
        0.4,
      );
      if (prev >= 0) {
        M.q(prev, prev + 1, b + 1, b);
        M.q(prev + 1, prev + 2, b + 2, b + 1);
      }
      prev = b;
    }
  }
  const stipe = f.stipe ?? F.stipe,
    span = 0.97 - stipe,
    Lmax = L * F.max * (f.wide ?? 1);
  const pk = clamp(0.8 + L * 0.3, 0.85, 1.08),
    pairs = Math.max(
      F.minPairs ?? 7,
      Math.round((f.pairs ?? F.pairs) * (F.minPairs && F.minPairs < 7 ? 1 : Q.pairs) * pk),
    );
  const uAt = (x) => stipe + span * (1 - Math.pow(1 - x, 1.25));
  const vee = F.vee + (f.vee || 0),
    droop = F.droop * (f.droop ?? 1),
    hang = F.hang * (f.hang ?? 1),
    grp = r() * 40,
    rnd0 = r();
  const fill = f.fill ?? 1,
    gapK = f.gap ?? F.gap,
    fl = f.flutter ?? 0.3,
    dense = f.dense ?? 1,
    loose = f.loose ?? 0.7,
    asym = r.s(0.04);
  const area0 = M.area;
  for (let i = 0; i < pairs; i++)
    for (let sd = -1; sd <= 1; sd += 2) {
      const x = (i + (sd > 0 ? 0.4 : 0)) / pairs;
      if (x > 0.99) continue;
      const u = uAt(x),
        gap = (uAt(Math.min(1, x + 1 / pairs)) - u) * L,
        [p, t, s, n] = at(u);
      const g = wave(x * 3 + sd * 7, grp),
        g2 = wave(x * 5 + sd * 3, grp + 9),
        o = tab(F.E, x);
      const short = r() < 0.04 * loose ? 0.82 : 1;
      let pl = Lmax * o * (1 + (asym + (f.asym || 0)) * sd + g * 0.05 * loose + r.s(0.025)) * short;
      let bend = 0;
      if (f.fan) {
        const ta = at(u - 0.08)[1],
          tb = at(u + 0.08)[1];
        bend = clamp(
          ((((tb[0] - ta[0]) * s[0] + (tb[1] - ta[1]) * s[1] + (tb[2] - ta[2]) * s[2]) * sd) / (0.16 * L)) * pl * f.fan,
          -0.5,
          0.6,
        );
      }
      let spread = 0;
      if (f.spread) {
        const ta = at(u - 0.15)[1],
          tb = at(u + 0.15)[1],
          cv2 = ((((tb[0] - ta[0]) * s[0] + (tb[1] - ta[1]) * s[1] + (tb[2] - ta[2]) * s[2]) * sd) / (0.3 * L)) * pl;
        if (cv2 > 0) {
          spread = clamp(cv2 * f.spread * (0.45 - x) * 1.6, -0.6, 0.6);
          pl *= 1 - clamp(cv2 * 0.4, 0, 0.35);
        }
      }
      const ang = tab(F.A, x) + g * 0.05 * loose + r.s(0.025) - (f.fan ? Math.max(0, bend) * 0.5 : 0) + spread,
        ca = Math.cos(ang),
        sa = Math.sin(ang),
        lift = vee + g2 * 0.08 * loose;
      const D = norm([
        t[0] * ca + s[0] * sd * sa + n[0] * lift,
        t[1] * ca + s[1] * sd * sa + n[1] * lift,
        t[2] * ca + s[2] * sd * sa + n[2] * lift,
      ]);
      if (f.ok) {
        let k = 1;
        for (; k > 0.4; k -= 0.12) {
          const e = pl * k;
          if (
            f.ok(p[0] + D[0] * e, p[1] + D[1] * e - droop * e * 0.5, p[2] + D[2] * e) &&
            f.ok(p[0] + D[0] * e, p[1] + D[1] * e, p[2] + D[2] * e)
          )
            break;
        }
        if (k <= 0.4) continue;
        pl *= k;
      }
      let A = norm(cross(n, D)),
        Nn = cross(D, A);
      A = norm(madd(A, Nn, sd * ((f.shingle ?? 0.14) + g2 * 0.06 * loose)));
      Nn = cross(D, A);
      const hw =
        Math.max(0.004, Math.min(pl * F.asp, Math.max(gap * gapK, pl * (F.once ? 0.07 : 0.09))) * fill) *
        (bend ? clamp(1 - bend * 0.8, 0.6, 1.2) : 1);
      const dr = droop * (0.7 + 0.3 * o) * (1 + g * 0.15 * loose),
        fk = F.sickle * (1 + g2 * 0.25),
        tw = (f.ptwist ?? 0.08) * g2 * loose;
      const kv =
        (f.fall ? curve(f.fall, x) : mix(f.k0 ?? 0.84, f.k1 ?? 1.1, clamp(x * 1.6))) * (1 + r.s(0.025) + g * 0.02);
      const wear = f.wear ? clamp(f.wear * ss(0.45, 1, x + r.s(0.1))) : 0;
      M.col(f.col);
      st[3] = gainAt(null, u) + mix(-0.14, 0.08, x);
      const rnd = (rnd0 + 1 + r.s(f.vary ?? 0.3)) % 1;
      ex(1 + (wear > 0.1 ? wear * 0.5 : 0), age0, tagP, rnd, f.tr);
      const ihw = 1 / hw;
      let cu = -1,
        cv = 0;
      const put = (a, c, k, h2 = 0, lu = 0, lv = 0) => {
        const e = c * ihw,
          ae = e < 0 ? -e : e,
          ac = c < 0 ? -c : c,
          a2 = a * a,
          al = a * pl * (1 - 0.4 * dr * a2),
          fw = fk * pl * a2;
        const h = -dr * pl * a2 + (0.1 - hang * ae) * ac + tw * c * a + h2;
        const ga = 2 * dr * a,
          gc = (hang * 2 * ae - 0.1) * (c < 0 ? -1 : 1) * 0.8 - tw * a;
        return M.v(
          p[0] + D[0] * al + Nn[0] * h + t[0] * fw + A[0] * c,
          p[1] + D[1] * al + Nn[1] * h + t[1] * fw + A[1] * c,
          p[2] + D[2] * al + Nn[2] * h + t[2] * fw + A[2] * c,
          Nn[0] + D[0] * ga + A[0] * gc,
          Nn[1] + D[1] * ga + A[1] * gc,
          Nn[2] + D[2] * ga + A[2] * gc,
          cu < 0 ? 0.5 + 0.36 * clamp(e, -1.1, 1.1) : cu + 0.9 * lu,
          cu < 0 ? 0.14 + 0.5 * clamp(a) : cv + 0.9 * lv,
          k,
        );
      };
      if (f.flat && (F.once || f.far)) {
        st[9] = tagAt(age0, tag);
        cu = cellU(F.once ? x : 0.5, sd);
        cv = cellV(0.8);
        const fwd = dot3(A, t) >= 0 ? 1 : -1,
          R2 = f.rows || [0, 0.15, 0.5, 0.85];
        let pa = -1;
        for (let j = 0; j < R2.length; j++) {
          const a = R2[j],
            k = kv * (0.88 + 0.22 * a);
          wind(u + 0.08 * a, fl * (0.3 + 0.7 * a));
          let wl, wr;
          if (F.once) {
            const w = hw * tab(F.S, a),
              ear = (F.ear || 0) * hw * Math.max(0, 1 - Math.abs(a - 0.1) / 0.15);
            wl = w + (fwd < 0 ? ear : 0);
            wr = w + (fwd > 0 ? ear : 0);
          } else wl = wr = hw * tab(F.T, a) * (j & 1 ? 0.66 : 1.1);
          const a0 = put(a, -wl, k, 0, 0, a);
          put(a, wr, k, 0, 1, a);
          if (pa >= 0) M.q(pa, pa + 1, a0 + 1, a0);
          pa = a0;
        }
        M.t(pa, pa + 1, put(1.03, 0, kv * 1.12, 0, 0.5, 1));
        continue;
      }
      if (F.once) {
        st[9] = tagAt(age0, tag);
        cu = cellU(x, sd);
        cv = cellV(0.8);
        const fwd = dot3(A, t) >= 0 ? 1 : -1,
          R2 =
            f.rows ||
            (Q.rows >= 4
              ? [0, 0.1, 0.25, 0.45, 0.65, 0.82, 0.93]
              : Q.rows === 3
                ? [0, 0.12, 0.4, 0.7, 0.9]
                : [0, 0.2, 0.6, 0.88]);
        let pa = -1;
        const cr = F.hang * 1.2;
        for (const a of R2) {
          const w = hw * tab(F.S, a),
            ear = (F.ear || 0) * hw * Math.max(0, 1 - Math.abs(a - 0.1) / 0.15),
            k = kv * (0.85 + 0.25 * a);
          wind(u + 0.08 * a, fl * (0.3 + 0.7 * a));
          const wl = w + (fwd < 0 ? ear : 0),
            wr = w + (fwd > 0 ? ear : 0);
          const a0 = put(a, -wl, k, -cr * wl, 0, a);
          put(a, 0, k * 0.95, 0, 0.5, a);
          put(a, wr, k, -cr * wr, 1, a);
          if (pa >= 0) {
            M.q(pa, pa + 1, a0 + 1, a0);
            M.q(pa + 1, pa + 2, a0 + 2, a0 + 1);
          }
          pa = a0;
        }
        const tp = put(1.02, 0, kv * 1.12, 0, 0.5, 1);
        M.t(pa, pa + 1, tp);
        M.t(pa + 1, pa + 2, tp);
        continue;
      }
      if (f.far) {
        st[9] = tagAt(age0, tag);
        cu = cellU(0.5, sd);
        cv = cellV(0.8);
        const n = f.far > 1 ? 3 : 5;
        let pa = -1;
        for (let j = 0; j <= n; j++) {
          const a = (j / n) * 0.9,
            w = hw * tab(F.T, a) * (j & 1 ? 0.62 : 1.12),
            k = kv * (0.9 + 0.2 * a);
          wind(u + 0.1 * a, 0);
          const a0 = put(a, -w, k, 0, 0, a);
          put(a, 0, k * 0.95, 0, 0.5, a);
          put(a + (j ? 0.04 : 0), w, k, 0, 1, a);
          if (pa >= 0) {
            M.q(pa, pa + 1, a0 + 1, a0);
            M.q(pa + 1, pa + 2, a0 + 2, a0 + 1);
          }
          pa = a0;
        }
        const tp = put(1.05, 0, kv * 1.1, 0, 0.5, 1);
        M.t(pa, pa + 1, tp);
        M.t(pa + 1, pa + 2, tp);
        continue;
      }
      const np = clamp(
          Math.round(
            Math.min(
              F.pinn * Q.pinn * (f.pinn ?? 1) * (0.45 + 0.55 * o) * clamp(Lmax / 0.17, 0.8, 1.25),
              (1.6 * pl) / hw,
            ),
          ),
          3,
          22,
        ),
        end = 0.93,
        pitch = end / np;
      {
        let pa = -1;
        const cw = Math.max(0.0007, hw * (F.web ?? 0.12));
        for (let j = 0; j <= Q.costa; j++) {
          const a = (j / Q.costa) * 0.92,
            w = cw * (1 - 0.6 * a) * (F.web ? Math.min(1, 0.4 + a * 6) : 1);
          wind(u + 0.1 * a, fl * (0.3 + 0.7 * a));
          const a0 = put(a, -w, kv * 0.8),
            a1 = put(a, w, kv * 0.8);
          if (pa >= 0) M.q(pa, pa + 1, a1, a0);
          pa = a0;
        }
      }
      st[9] = tagAt(age0, tag);
      for (let e = -1; e <= 1; e += 2)
        for (let j = 0; j < np; j++) {
          const q = (j + (e > 0 ? 0.95 : 0.5)) * pitch,
            tp = tab(F.T, q),
            w = hw * tp * (1 + r.s(0.035));
          wind(u + 0.1 * q, fl * (0.3 + 0.7 * q));
          const nr = Q.rows > 2 && (np < 6 || q > 0.72) ? Q.rows - 1 : Q.rows,
            R2 = F.R[nr];
          const half = Math.min(
            pitch * 0.5 * dense * (nr > 2 ? 0.93 : 0.99) * clamp(0.75 + 0.3 * tp, 0.85, 1.02),
            (w * 0.45) / pl,
          );
          const sw = ((F.sweep + 0.45 * q * q) * w) / pl,
            k = kv * (0.92 + 0.14 * q),
            lift2 = half * pl * 0.18;
          let a0 = -1,
            b0 = -1;
          cu = cellU(q, e);
          cv = cellV(tp);
          for (let m = 0; m < R2.length; m++) {
            const v = R2[m][0],
              ww = R2[m][1],
              qa = q + sw * (v * 0.75 + v * v * 0.3),
              kk = k * (0.86 + 0.24 * v),
              hh = lift2 * Math.min(1, v * 3);
            const a1 = put(qa - half * ww, e * w * v, kk, -hh, 0.5 - 0.5 * ww, v),
              b1 = put(qa + half * ww - (m ? (0.02 * w) / pl : 0), e * w * v, kk, hh, 0.5 + 0.5 * ww, v);
            if (a0 >= 0) M.q(a0, b0, b1, a1);
            a0 = a1;
            b0 = b1;
          }
          M.t(a0, b0, put(q + sw * 1.05 + half * 0.2, e * w * 1.03, k * 1.1, 0, 0.6, 1));
        }
      cu = -1;
      st[9] = tagAt(age0, tagP);
      {
        wind(u + 0.1, fl);
        const w = Math.min(hw * 0.3, Math.max(hw * 0.16, pitch * pl * 0.3)),
          k = kv * 1.05;
        const c0 = put(end - 0.06, 0, k),
          l1 = put(end + 0.01, -w, k * 1.05),
          r1 = put(end + 0.01, w, k * 1.05),
          l2 = put(end + 0.07, -w * 0.65, k * 1.1),
          r2 = put(end + 0.07, w * 0.65, k * 1.1),
          t2 = put(end + 0.11, 0, k * 1.1);
        M.t(c0, l1, r1);
        M.q(l1, r1, r2, l2);
        M.t(l2, r2, t2);
      }
    }
  {
    const [p, t, s, n] = at(0.95);
    M.col(f.col);
    st[3] = gainAt(null, 1);
    ex(1, age0, tagP, rnd0, f.tr);
    wind(1, fl);
    const l = L * (F.tip ?? 0.06),
      w = L * (F.tipw ?? (F.tip ? 0.016 : 0.008)),
      P2 = (a, c) =>
        M.v(
          p[0] + t[0] * a * l + s[0] * c * w,
          p[1] + t[1] * a * l + s[1] * c * w,
          p[2] + t[2] * a * l + s[2] * c * w,
          n[0],
          n[1],
          n[2],
          0.5 + c * 0.4,
          0.3 + a * 0.4,
          1.05,
        );
    const a = P2(0, 0),
      b = P2(0.35, -1),
      c = P2(0.35, 1),
      d2 = P2(0.75, -0.7),
      e = P2(0.75, 0.7),
      g = P2(1, 0);
    M.t(a, b, c);
    M.q(b, c, e, d2);
    M.t(d2, e, g);
  }
  return M.area - area0;
}
