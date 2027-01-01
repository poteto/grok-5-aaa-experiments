import { TAU, clamp, mix, sstep, hash, range, ID, T, RY, mm } from './lib.js';
import { read, refine, spin, nrm, pt, dist, rmaxOf, slotted } from './turn.js';
import { plate } from './cut.js';

const toneOf = (id) => (id === ID.knurl ? 0.8 : id === ID.flute || id === ID.thread ? 0.9 : 1.03);
const bare = (O, f, rough = 0.06) => {
  const id = O.s.id;
  if (id === ID.knurl || id === ID.flute || id === ID.thread) return O.with({ id: ID.metal, x: O.s.x + rough }, f);
  return f();
};

export function diamond(O, r, y0, y1, o = {}) {
  const L = y1 - y0;
  if (L <= 0.05) return;
  const cell = 1.1,
    most = (o.most || 900) * (O.lo ? 0.35 : 1);
  let mult = o.mult || 1;
  if (O.lo) mult = Math.max(mult, 2);
  while ((TAU * r * L) / (cell * cell * mult * mult * 0.5) > most && mult < 4) mult++;
  const p0 = cell * mult,
    n = Math.max(8, Math.round((TAU * r) / p0)),
    p = (TAU * r) / n;
  const rows = Math.max(2, Math.round(L / (p * 0.5))),
    dy = L / rows;
  const dep = Math.min(o.dep ?? p * 0.24, r * 0.14, L * 0.25),
    ch = Math.min(Math.max(0.45, p * 0.4), L / 4);
  const tone = o.tone ?? 1.08,
    W = n * 2,
    lift = dep * 0.4,
    h = (cell * mult) / 2;
  const uo = Math.round((O.s.uo || 0) / cell) * cell,
    vo = Math.round((O.s.vo || 0) / cell) * cell;
  const ids = new Int32Array((rows + 3) * (W + 1)).fill(-1);
  const cs = range(W + 1, (k) => Math.cos((k / W) * TAU)),
    ss = range(W + 1, (k) => Math.sin((k / W) * TAU));
  const V = (j, k) => {
    const key = (j + 1) * (W + 1) + k;
    if (ids[key] >= 0) return ids[key];
    const tip = ((j + k) & 1) === 1,
      y = clamp(y0 + j * dy, y0, y1),
      e = Math.min(y - y0, y1 - y);
    const env = e >= ch ? 0 : (1 - e / ch) * Math.max(dep, r * 0.06);
    const rr = r + lift - Math.max(tip ? 0 : dep, env),
      c = cs[k],
      s = ss[k];
    const ny = e >= ch ? 0 : (y - y0 < ch ? -0.6 : 0.6) * (1 - e / ch);
    return (ids[key] = O.v(
      rr * c,
      y,
      rr * s,
      c,
      ny,
      s,
      uo + k * h,
      vo + j * h,
      e >= ch ? 1 : 0.7,
      tip ? 1 : 0.95,
      tip ? tone * 1.04 : tone * 0.98,
    ));
  };
  const keep = O.raw;
  O.raw = true;
  O.with({ id: ID.knurl }, () => {
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i < n; i++) {
        const k = i * 2 + ((j + 1) & 1),
          km = k ? k - 1 : W - 1,
          q = k || W;
        if (O.hidden(cs[k], ss[k])) {
          if (k) O.quad(V(j - 1, k), V(j, k + 1), V(j + 1, k), V(j, km));
          else {
            O.t(V(j - 1, 0), V(j, 1), V(j + 1, 0));
            O.t(V(j + 1, W), V(j, W - 1), V(j - 1, W));
          }
          continue;
        }
        O.t(V(j - 1, k), V(j, k + 1), V(j, k));
        O.t(V(j, k + 1), V(j + 1, k), V(j, k));
        O.t(V(j + 1, q), V(j, km), V(j, q));
        O.t(V(j, km), V(j - 1, q), V(j, q));
      }
  });
  O.raw = keep;
  O.dev(dep);
  O.loss(dep * 0.5);
}

export function reeds(O, P, o = {}) {
  if (P.length < 2) return;
  const rmax = rmaxOf(P),
    pitch = ((o.pitch || 1.4) / Math.sqrt(O.q)) * (O.lo ? 1.5 : 1);
  const n = o.count || clamp(Math.round((TAU * rmax) / pitch), 8, o.most || (O.lo ? 48 : 96));
  const dep = o.dep ?? Math.min(0.8, ((TAU * rmax) / n) * 0.38);
  const mask = o.mask || (() => 1),
    tone = o.tone ?? toneOf(O.s.id);
  const hi = tone * (o.hi ?? 1.06),
    lo = tone * (o.lo ?? 0.9),
    occ = o.occ ?? 0.2;
  const crest = o.crest ?? 0.25;
  const sec =
    o.sec ||
    (O.lo || !crest
      ? [
          [0, 0],
          [0.5, 1],
          [1, 0],
        ]
      : o.root
        ? [
            [crest / 2, 0],
            [0.5 - o.root, 1],
            [0.5 + o.root, 1],
            [1 - crest / 2, 0],
            [1 + crest / 2, 0],
          ]
        : [
            [crest / 2, 0],
            [0.5, 1],
            [1 - crest / 2, 0],
            [1 + crest / 2, 0],
          ]);
  const NN = P.map((p, j) => nrm(P[Math.max(0, j - 1)], P[Math.min(P.length - 1, j + 1)]));
  const M = P.map((p, j) => mask(p, j)),
    fl = o.uv === 'flat',
    R = o.rmax || rmax;
  bare(
    O,
    () => {
      for (let i = 0; i < n; i++) {
        const gap = o.slit ? o.slit(i, n) : 0;
        const tm = ((i + 0.5) / n) * TAU;
        if (!gap && O.hidden(Math.cos(tm), Math.sin(tm))) {
          let prev = null;
          P.forEach((p, j) => {
            const cur = [0, 1].map((f) => {
              const t = ((i + f) / n) * TAU,
                c = Math.cos(t),
                s = Math.sin(t),
                r = p.r - dep * 0.5 * M[j];
              return O.v(r * c, p.y, r * s, c, 0, s, t * R, p.s, 0, p.ao, tone);
            });
            O.strip(prev, cur);
            prev = cur;
          });
          continue;
        }
        const S = gap
          ? [
              [0.1, 0],
              [0.25, 1],
              [0.75, 1],
              [0.9, 0],
              [1.1 + crest / 2 - 0.1, 0],
            ]
          : sec;
        for (let s = 0; s < S.length - 1; s++) {
          const A = S[s],
            B = S[s + 1];
          let prev = null;
          const ta = ((i + A[0]) / n) * TAU,
            tb = ((i + B[0]) / n) * TAU,
            ca = Math.cos(ta),
            sa = Math.sin(ta),
            cb = Math.cos(tb),
            sb = Math.sin(tb);
          for (let j = 0; j < P.length; j++) {
            const p = P[j],
              m = M[j],
              [nr, ny] = NN[j],
              D = (gap || dep) * m;
            const q = clamp(
              (((B[1] - A[1]) * D) / Math.max(0.02, ((B[0] - A[0]) * TAU * Math.max(p.r, 0.2)) / n)) * (o.tilt || 0.6),
              -1.6,
              1.6,
            );
            const V = (d, t, c, z) => {
              const r = Math.max(0, p.r - nr * D * d),
                w = d * m;
              return O.v(
                r * c,
                p.y - ny * D * d,
                r * z,
                nr * c - z * q,
                ny,
                nr * z + c * q,
                fl ? r * c : t * R,
                fl ? r * z : p.s,
                d ? (o.worn ? 0.7 : 0) : o.worn ? 1 : Math.max(p.e * 0.6, 0.3 * m),
                p.ao * (1 - (gap ? 0.6 : occ) * w),
                p.k * mix(tone, mix(hi, gap ? 0.5 : lo, d), m),
              );
            };
            const cur = [V(A[1], ta, ca, sa), V(B[1], tb, cb, sb)];
            O.strip(prev, cur);
            prev = cur;
          }
        }
      }
    },
    0.08,
  );
  O.dev(dep);
  O.loss(dep * 0.5);
}

export function helix(O, r, y0, y1, pitch, o = {}) {
  const L = y1 - y0;
  if (L <= 0.05) return;
  pitch = pitch * (O.lo ? 1.4 : 1);
  const N = o.n || (O.lo ? 8 : clamp(Math.round(r * 4), 10, 20));
  const cap = (o.cap || 900) * (O.lo ? 0.35 : 1);
  if ((L / pitch) * N > cap) pitch = (L * N) / cap;
  const dep = Math.min(o.dep ?? pitch * 0.55, r * 0.35),
    turns = Math.ceil(L / pitch) + 1,
    tone = o.tone ?? toneOf(O.s.id);
  const sec = o.round
    ? O.lo
      ? [
          [0, 1],
          [0.5, 0],
          [1, 1],
        ]
      : [
          [0, 1],
          [0.22, 0.25],
          [0.5, 0],
          [0.78, 0.25],
          [1, 1],
        ]
    : O.lo
      ? [
          [0, 1],
          [0.5, 0],
          [1, 1],
        ]
      : [
          [0, 1],
          [0.42, 0],
          [0.58, 0],
          [1, 1],
        ];
  const R = o.rad || (() => r);
  bare(
    O,
    () => {
      const groups = o.round ? [sec] : sec.slice(1).map((b, i) => [sec[i], b]);
      for (const g of groups) {
        let prev = null;
        const slope = o.round
          ? 0
          : clamp(((g[0][1] - g[1][1]) * dep) / ((g[1][0] - g[0][0]) * pitch), -1.6, 1.6) * -0.6;
        for (let k = 0; k <= turns * N; k++) {
          const t = (k / N) * TAU,
            c = Math.cos(t),
            s = Math.sin(t),
            f0 = k / N - 1;
          const cur = g.map(([f, d]) => {
            const y = clamp(y0 + (f0 + f) * pitch, y0, y1),
              run = clamp(Math.min(y - y0, y1 - y) / pitch + 0.35);
            const rr = R(y) - dep * d * run,
              ny = o.round ? (f - 0.5) * 2.2 : slope;
            return o.round
              ? O.v(
                  rr * c,
                  y,
                  rr * s,
                  c,
                  ny * (o.soft ? 0.4 : 0.7),
                  s,
                  t * r,
                  y - y0,
                  0,
                  1 - (o.soft ? 0.1 : 0.25) * d,
                  tone * mix(1.06, o.soft ? 0.97 : 0.92, d),
                )
              : O.v(
                  rr * c,
                  y,
                  rr * s,
                  c,
                  ny,
                  s,
                  t * r,
                  y - y0,
                  d < 0.3 ? 0.4 : 0,
                  1 - 0.28 * d,
                  tone * mix(1.08, 0.9, d),
                );
          });
          O.strip(prev, cur);
          prev = cur;
        }
      }
    },
    0.02,
  );
  O.dev(dep);
  O.loss(dep * 0.5);
}

export function coined(O, P, ya, yb, o = {}) {
  const cut = (y) => {
    let i = 0;
    while (i < P.length - 2 && !(P[i].y <= y && P[i + 1].y >= y && P[i + 1].y > P[i].y)) i++;
    const a = P[i],
      b = P[i + 1];
    return [i, pt(a, b, clamp((y - a.y) / (b.y - a.y || 1)), { h: true, e: 0.6 })];
  };
  const [i, A] = cut(ya),
    [j, B] = cut(yb);
  if (j < i) return spin(O, P, o);
  const mid = [A, ...P.slice(i + 1, j + 1).filter((p) => p.y > ya + 0.05 && p.y < yb - 0.05), B];
  const r = rmaxOf(mid),
    e = Math.min(0.35, (yb - ya) * 0.2);
  const lerp = (p, q) => {
    const t = e / (q.y - p.y || 1);
    return t < 0.9 && t > 0 ? [pt(p, q, t)] : [];
  };
  const M = [
    mid[0],
    ...lerp(mid[0], mid[1]),
    ...mid.slice(1, -1),
    ...lerp(mid[mid.length - 1], mid[mid.length - 2]),
    mid[mid.length - 1],
  ];
  const so = { ...o, rmax: o.rmax || r };
  spin(O, [...P.slice(0, i + 1), A], so);
  reeds(O, M, {
    pitch: o.pitch || 1.6,
    dep: o.dep ?? 0.35,
    crest: 0.3,
    hi: 1.05,
    lo: 0.9,
    uv: o.uv,
    rmax: so.rmax,
    mask: (p, k) => (k === 0 || k === M.length - 1 ? 0 : 1),
  });
  spin(O, [B, ...P.slice(j + 1)], so);
}

const half = (L) => [
  ...L,
  ...L.slice(1, -1)
    .reverse()
    .map(([f, h]) => [1 - f, h]),
];
const TEETH = {
  gear: [
    half([
      [0, 0],
      [0.2, 0.05],
      [0.26, 0.5],
      [0.34, 0.88],
      [0.5, 1],
    ]),
    half([
      [0, 0],
      [0.22, 0.1],
      [0.31, 0.82],
      [0.5, 1],
    ]),
    [
      [0.1, 0],
      [0.32, 0.95],
      [0.5, 1],
      [0.68, 0.95],
    ],
  ],
  leaf: [
    half([
      [0, 0],
      [0.24, 0.1],
      [0.3, 0.5],
      [0.37, 0.9],
      [0.5, 1],
    ]),
    half([
      [0, 0],
      [0.26, 0.15],
      [0.34, 0.8],
      [0.5, 1],
    ]),
    [
      [0.05, 0],
      [0.35, 0.85],
      [0.5, 1],
      [0.65, 0.85],
    ],
  ],
  wolf: [
    [
      [0, 0],
      [0.3, 0.18],
      [0.58, 0.52],
      [0.82, 1],
      [0.9, 1],
      [0.93, 0.12],
    ],
    [
      [0, 0],
      [0.4, 0.25],
      [0.7, 0.65],
      [0.88, 1],
      [0.92, 0.1],
    ],
    [
      [0, 0],
      [0.5, 0.4],
      [0.88, 1],
    ],
  ],
};

export function gear(O, r, n, dep, ri, y0, y1, o = {}) {
  const th = y1 - y0,
    pitch = ((TAU * r) / n) * O.scale * O.q,
    wolf = o.kind === 'wolf';
  dep = Math.min(dep, (r - ri) * 0.7);
  const lvl = o.lvl ?? (O.lo ? 2 : pitch > 3.2 ? 0 : pitch > 1.5 ? 1 : 2);
  const per = TEETH[o.kind || 'gear'][lvl],
    L = per.length;
  const root = r - dep,
    bv = O.lo || o.bv === 0 ? 0 : Math.min(o.bv ?? clamp(th * 0.22, 0.08, 0.45), th * 0.3, dep * 0.3),
    sh = o.shift || 0;
  const m = n * L,
    C = new Float32Array(m),
    S = new Float32Array(m),
    Q = new Float32Array(m),
    Hh = new Float32Array(m);
  for (let i = 0, k = 0; i < n; i++)
    for (const [f, h] of per) {
      const a = ((i + f + sh) / n) * TAU;
      C[k] = Math.cos(a);
      S[k] = Math.sin(a);
      Q[k] = root + dep * h;
      Hh[k++] = h;
    }
  const web = root - ri;
  const ib = o.inner ? Math.max(bv, o.ibv || 0) : 0;
  let r0 = ri + ib;
  const rec = o.recess && web > 1.2 ? Math.min(o.recess, th * 0.4) : 0;
  const nseg = O.seg(r, 20, 56);
  if (rec) {
    const a = ri + web * 0.3,
      b = root - Math.max(0.4, web * 0.3),
      w = Math.min(rec * 1.2, web * 0.1);
    spin(
      O,
      read(
        [
          [b, y1, 0.8],
          [b - w, y1 - rec, 0, 0.7, 0.8],
          [a + w, y1 - rec, 0, 0.8, 0.92],
          [a, y1, 0.8],
          [r0, y1, 0.5],
        ],
        30,
      ),
      { n: nseg, uv: 'flat' },
    );
    r0 = b;
  }
  const NX = new Float32Array(m),
    NZ = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    const a = (i + m - 1) % m,
      b = (i + 1) % m,
      dx = C[b] * Q[b] - C[a] * Q[a],
      dz = S[b] * Q[b] - S[a] * Q[a],
      l = Math.hypot(dx, dz) || 1;
    NX[i] = dz / l;
    NZ[i] = -dx / l;
  }
  const E = new Array(m);
  for (let i = 0; i < m; i++) {
    const x = C[i] * Q[i] - NX[i] * bv,
      z = S[i] * Q[i] - NZ[i] * bv;
    E[i] = O.v(x, y1, z, 0, 1, 0, x, z, o.e ?? 0.3, 1, 1.04);
  }
  const fan = root - r0 > dep * 1.2;
  if (fan) {
    const I = range(n, (i) => {
      const k = i * L,
        x = C[k] * r0,
        z = S[k] * r0;
      return O.v(x, y1, z, 0, 1, 0, x, z, 0, o.aoIn ?? 1);
    });
    const h = Math.ceil(L / 2);
    for (let i = 0; i < n; i++) {
      const A = I[i],
        B = I[(i + 1) % n];
      for (let j = 0; j < L; j++) O.t(j < h ? A : B, E[i * L + j], E[(i * L + j + 1) % m]);
      O.t(A, E[i * L + h], B);
    }
  } else
    O.strip(
      range(m, (i) => O.v(C[i] * r0, y1, S[i] * r0, 0, 1, 0, C[i] * r0, S[i] * r0, 0, o.aoIn ?? 1)),
      E,
      true,
    );
  const aoB = o.aoB ?? 0.7;
  const W0 = (i, nx, nz) =>
    O.v(
      C[i] * Q[i],
      y0,
      S[i] * Q[i],
      nx,
      0.25,
      nz,
      C[i] * Q[i],
      S[i] * Q[i] + th,
      0.5,
      aoB * (0.9 + 0.1 * Hh[i]),
      0.95 + 0.1 * Hh[i],
    );
  const W1 = (i, nx, nz) =>
    O.v(
      C[i] * Q[i],
      y1 - bv,
      S[i] * Q[i],
      nx,
      0.45,
      nz,
      C[i] * Q[i],
      S[i] * Q[i],
      1,
      0.92 + 0.08 * Hh[i],
      0.97 + 0.1 * Hh[i],
    );
  let B1 = null;
  if (bv) {
    const B0 = range(m, (i) => {
      const x = C[i] * Q[i] - NX[i] * bv,
        z = S[i] * Q[i] - NZ[i] * bv;
      return O.v(x, y1, z, NX[i] * 0.6, 0.8, NZ[i] * 0.6, x, z, 0.9, 1, 1.08);
    });
    B1 = range(m, (i) => W1(i, NX[i], NZ[i]));
    O.strip(B0, B1, true);
  }
  const L0 = range(m, (i) => W0(i, NX[i], NZ[i])),
    L1 = B1 || range(m, (i) => W1(i, NX[i], NZ[i]));
  if (wolf) {
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      if (Hh[j] < Hh[i] - 0.5) {
        const dx = C[j] * Q[j] - C[i] * Q[i],
          dz = S[j] * Q[j] - S[i] * Q[i],
          l = Math.hypot(dx, dz) || 1,
          fx = dz / l,
          fz = -dx / l;
        O.quad(W0(i, fx, fz), W0(j, fx, fz), W1(j, fx, fz), W1(i, fx, fz));
      } else O.quad(L0[i], L0[j], L1[j], L1[i]);
    }
  } else O.strip(L0, L1, true);
  if (o.inner) {
    spin(
      O,
      read(
        ib > 0
          ? [
              [ri + ib, y1, 0.9],
              [ri, y1 - ib, 0.6, 0.9],
              [ri, y0, 0, 0.6],
            ]
          : [
              [ri, y1, 0.6],
              [ri, y0, 0, 0.6],
            ],
        30,
      ),
      { n: O.seg(ri, 16, 48), uv: 'flat' },
    );
  }
  if (o.under)
    spin(
      O,
      read([
        [ri, y0],
        [root, y0],
      ]),
      { n: 16, uv: 'flat' },
    );
  O.dev(Math.max(dep * 0.5, bv, rec));
  O.loss(Math.max(bv, dep * 0.2));
}

export function crossing(O, a, b, wa, wb, y0, y1, flare = 1.9, o = {}) {
  const k = O.lo ? 4 : o.k || 7,
    S = range(k + 1, (i) => {
      const u = 0.5 - 0.5 * Math.cos((i / k) * Math.PI),
        f = (1 - sstep(0, 0.32, u)) ** 2 + sstep(0.7, 1, u) ** 2;
      return [mix(a, b, u), Math.max(0.15, mix(wa, wb, u)) * (1 + (flare - 1) * f)];
    });
  plate(O, [...S.map(([x, w]) => [x, -w]), ...S.reverse().map(([x, w]) => [x, w])], y0, y1, {
    ch: Math.min((y1 - y0) * 0.28, clamp(wb * 0.3, 0.12, 0.45)),
    k: 1,
    flat: true,
    aoB: 0.7,
    ...o,
  });
}

export function pinion(O, r, y0, y1, top, n = 10) {
  gear(O, r, n, r * 0.42, r * 0.3, y0, y1, { kind: 'leaf', lvl: O.lo ? 2 : 1, bv: O.lo ? 0 : r * 0.08 });
  const a = r * 0.36,
    L = top - y1;
  spin(
    O,
    read(
      [
        [r * 0.62, y1 - 0.05, 0, 0.7],
        [r * 0.6, y1 + L * 0.12, 0.8],
        [a * 1.2, y1 + L * 0.2, 0.3, 0.8],
        [a, y1 + L * 0.6],
        [a * 0.55, y1 + L * 0.68, 0.6],
        [a * 0.5, top, 1],
        [0, top],
      ],
      40,
    ),
    { n: O.lo ? 6 : 10 },
  );
}

export const head = (O, r, y, h, o = {}) =>
  slotted(
    O,
    O.lo
      ? [
          [r, y, 0.5],
          [r, y + h * 0.7, 1],
          [r * 0.8, y + h, 0.6],
          [0, y + h * 1.04],
        ]
      : [
          [r, y, 0.5],
          [r, y + h * 0.55, 1],
          [r * 0.93, y + h * 0.82, 1],
          [r * 0.75, y + h, 0.6],
          [0, y + h * 1.06],
        ],
    { under: false, n: O.lo ? 8 : 14, ...o },
  );

export function screw(O, rs, y0, ys, hr, hh, o = {}) {
  if (o.shank !== false) {
    if (O.lo || rs < 0.75)
      spin(
        O,
        read([
          [0, y0],
          [rs * 0.8, y0],
          [rs, y0 + rs * 0.4],
          [rs, ys],
        ]),
        { n: 6 },
      );
    else {
      spin(
        O,
        read([
          [0, y0],
          [rs * 0.72, y0],
          [rs * 0.72, ys],
        ]),
        { n: 6 },
      );
      helix(O, rs, y0, ys, Math.max(0.5, rs * 0.85), { n: 8 });
    }
  }
  head(O, hr, ys, hh, { under: true, w: hr * 0.4, dep: hh * 0.65, n: O.lo ? 8 : 10 });
  O.dev(hh * 0.6);
  O.loss(rs * 0.3);
}

export function radAt(P, y) {
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i],
      b = P[i + 1];
    if (b.y > a.y && y >= a.y && y <= b.y) return mix(a.r, b.r, (y - a.y) / (b.y - a.y));
  }
  return null;
}
export function arcAt(P, y) {
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i],
      b = P[i + 1];
    if (b.y > a.y && y >= a.y && y <= b.y) return pt(a, b, (y - a.y) / (b.y - a.y));
  }
  return null;
}

const EASE = 0.4;

export function carve(O, P, feats) {
  let out = P;
  for (const F of feats) {
    const A = arcAt(out, F.y0),
      B = arcAt(out, F.y1);
    if (!A || !B || B.s <= A.s) continue;
    const mid = F.rows.map(([t, dr, ao = 1, k = 1, e = 0, h = false]) => {
      const y = mix(F.y0, F.y1, t),
        q = arcAt(out, y) || A;
      return {
        ...q,
        r: Math.max(0.05, q.r + dr * EASE),
        ao: q.ao * mix(1, ao, EASE),
        k: q.k * mix(1, k, EASE),
        e: Math.max(q.e, e * EASE),
        h,
      };
    });
    out = [...out.filter((p) => p.s < A.s - 1e-4), ...mid, ...out.filter((p) => p.s > B.s + 1e-4)];
  }
  return out;
}

export const vcut = (y, w, d) => ({
  y0: y - w / 2,
  y1: y + w / 2,
  rows: [
    [0, 0, 1, 1, 0.7, true],
    [0.5, -d, 0.55, 0.72, 0, true],
    [1, 0, 1, 1, 0.7, true],
  ],
});
export const bead = (y, w, d, lo) => ({
  y0: y - w / 2,
  y1: y + w / 2,
  rows: lo
    ? [
        [0, -d, 0.6, 0.75, 0, true],
        [0.3, d * 0.3, 1, 1.05, 0.6],
        [0.7, d * 0.3, 1, 1.05, 0.6],
        [1, -d, 0.6, 0.75, 0, true],
      ]
    : [
        [0, 0, 1, 1, 0.4, true],
        [0.12, -d, 0.55, 0.72, 0, true],
        [0.25, -d * 0.1, 0.9, 0.95, 0.3],
        [0.38, d * 0.35, 1, 1.06, 0.7],
        [0.62, d * 0.35, 1, 1.06, 0.7],
        [0.75, -d * 0.1, 0.9, 0.95, 0.3],
        [0.88, -d, 0.55, 0.72, 0, true],
        [1, 0, 1, 1, 0.4, true],
      ],
});
export const cove = (y, w, d, lo) => ({
  y0: y - w / 2,
  y1: y + w / 2,
  rows: lo
    ? [
        [0, 0, 1, 1, 0.6, true],
        [0.5, -d, 0.65, 0.8, 0],
        [1, 0, 1, 1, 0.6, true],
      ]
    : [
        [0, 0, 1, 1, 0.6, true],
        [0.2, -d * 0.7, 0.8, 0.88, 0],
        [0.5, -d, 0.65, 0.8, 0],
        [0.8, -d * 0.7, 0.8, 0.88, 0],
        [1, 0, 1, 1, 0.6, true],
      ],
});

export const grooves =
  (dep, w, min = 3, both = true) =>
  (a, b, i, L) => {
    if (L < min || Math.abs(b.r - a.r) > L * 0.25 || Math.min(a.r, b.r) < 1.5 || b.y < a.y) return null;
    const d = Math.min(dep, a.r * 0.12) * 0.5,
      e = Math.min(w * 2, L * 0.28) / L;
    if (!both) return [[0.5, d, w]];
    return L > w * 5
      ? [
          [e, d, w],
          [1 - e, d, w],
        ]
      : [[0.5, d, w]];
  };

export const rings =
  (dep, w, at = [0.3, 0.65], min = 4) =>
  (a, b, i, L) => {
    if (L < min || a.r - b.r < L * 0.8) return null;
    return at.filter((t) => (1 - t) * L > w).map((t) => [t, dep * 0.5, w]);
  };

export function faceted(O, prof, n, o = {}) {
  const P = read(prof, 30),
    rmax = rmaxOf(P),
    br = o.br ?? 0.1;
  const ring = [];
  for (let f = 0; f < n; f++) {
    const a = (f / n) * TAU,
      b = ((f + 1) / n) * TAU,
      A = [Math.cos(a), Math.sin(a)],
      B = [Math.cos(b), Math.sin(b)];
    ring.push([mix(A[0], B[0], br), mix(A[1], B[1], br)], [mix(A[0], B[0], 1 - br), mix(A[1], B[1], 1 - br)]);
  }
  const m = ring.length;
  for (let f = 0; f < m; f++) {
    const A = ring[f],
      B = ring[(f + 1) % m];
    let mx = B[1] - A[1],
      mz = -(B[0] - A[0]);
    const l = Math.hypot(mx, mz) || 1;
    mx /= l;
    mz /= l;
    for (let j = 0; j < P.length - 1; j++) {
      const p = P[j],
        q = P[j + 1],
        [nr, ny] = nrm(p, q);
      const V = (v, D, k) =>
        O.v(
          v.r * D[0],
          v.y,
          v.r * D[1],
          nr * mx,
          ny,
          nr * mz,
          ((f + k) / m) * TAU * rmax,
          v.s,
          f & 1 ? 1 : Math.max(0.3, v.e),
          v.ao,
          v.k,
        );
      O.quad(V(p, A, 0), V(p, B, 1), V(q, B, 1), V(q, A, 0));
    }
  }
}

export function lathe(O, prof, n, o = {}) {
  spin(O, read(prof, o.crease ?? 35), { n, ...o });
}

export function split3(O, P, n, width, dep, o = {}) {
  const R = rmaxOf(P),
    per = O.lo ? 4 : 8,
    gap = width / R,
    mask = o.mask || (() => 1);
  const NN = P.map((p, j) => nrm(P[Math.max(0, j - 1)], P[Math.min(P.length - 1, j + 1)]));
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU,
      a1 = ((i + 1) / n) * TAU;
    spin(O, P, { ang: range(per + 1, (k) => mix(a0 + gap / 2, a1 - gap / 2, k / per)), rmax: R });
    for (const [a, s] of [
      [a0 + gap / 2, -1],
      [a1 - gap / 2, 1],
    ]) {
      const c = Math.cos(a),
        z = Math.sin(a);
      let prev = null;
      P.forEach((p, j) => {
        const [nr, ny] = NN[j],
          d = dep * mask(p, j),
          r2 = Math.max(0, p.r - nr * d),
          y2 = p.y - ny * d;
        const cur = [
          O.v(p.r * c, p.y, p.r * z, -z * s, 0, c * s, p.s, 0, 0, 0.8, 0.8),
          O.v(r2 * c, y2, r2 * z, -z * s, 0, c * s, p.s, d, 0, 0.5, 0.6),
        ];
        O.strip(prev, cur);
        prev = cur;
      });
    }
  }
  spin(
    O,
    P.map((p, j) => {
      const [nr, ny] = NN[j],
        d = dep * mask(p, j);
      return { ...p, r: Math.max(0, p.r - nr * d), y: p.y - ny * d, ao: 0.5, k: 0.55, e: 0 };
    }),
    { n: n * 4, rmax: R },
  );
  O.dev(dep);
  O.loss(dep * 0.3);
}
