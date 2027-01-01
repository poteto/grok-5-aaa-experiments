import { Out, frond, FORMS, LODS, rng, clamp, mix } from '../../focus/foliage/fern/grow.js';

const K = 14,
  TAU = Math.PI * 2;
const LOOK = { col: [0.041, 0.078, 0.02], stem: [0.045, 0.055, 0.022], ao: 0.95, tr: 0.66, age: 0.22 };
const LOD = { pairs: 15, pinn: 7, shape: 0, cost: 1200 };

const KINDS = [
  {
    form: { ...FORMS.athyrium, w: 0.22, stipe: 0.08, peak: 0.34, low: 0.45 },
    n: 40,
    L: 0.78,
    fall: 1.0,
    tone: [1.02, 1.03, 0.97],
  },
  { form: { ...FORMS.davallia, w: 0.27, stipe: 0.16 }, n: 32, L: 0.68, fall: 0.8, tone: [0.95, 1.0, 1.02] },
  { form: { ...FORMS.thelypteris, w: 0.23, stipe: 0.1 }, n: 38, L: 0.74, fall: 0.9, tone: [1.06, 1.04, 0.94] },
];

function stalk(b, az, L, e0, e1, bend, curl, wave, ph, c, R, H) {
  const N = 42,
    ds = L / N,
    S = [b.slice()];
  let p = b.slice(),
    a = az;
  for (let i = 1; i <= N; i++) {
    const u = i / N;
    const t = clamp(u / bend),
      e = mix(e0, e1, t * t * (3 - 2 * t) * 0.5 + 0.5 * (1 - (1 - t) * (1 - t)));
    a += ((curl * u + 0.5 * wave * Math.sin(u * 5 + ph)) * ds) / L;
    const ee = e + 0.12 * wave * Math.sin(u * 4 + ph * 2) * u;
    p = [p[0] + Math.cos(a) * Math.cos(ee) * ds, p[1] + Math.sin(ee) * ds, p[2] + Math.sin(a) * Math.cos(ee) * ds];
    const dx = p[0] - c[0],
      dz = p[2] - c[2],
      r = Math.hypot(dx, dz) || 1e-4,
      dy = p[1] - c[1];
    if (dy < 0.03 && dy > -H - 0.05) {
      const t = clamp(1 + dy / H),
        need = R * Math.sqrt(Math.max(0.05, 1 - (1 - t) ** 2 * 0.95)) + 0.035;
      if (r < need && u > 0.15) {
        const k = mix(r, need, 0.6) / r;
        p[0] = c[0] + dx * k;
        p[2] = c[2] + dz * k;
      }
    }
    S.push(p);
  }
  const o = [];
  for (let k = 0; k <= K; k++) o.push(S[Math.round((k / K) * N)]);
  return o;
}

export function basketFern(out, c, R, H, { kind = 0, seed = 1, k = 1, n } = {}) {
  const T = KINDS[kind % KINDS.length],
    r = rng(seed * 7919 + 17),
    N = n || T.n,
    M = new Out();
  const mean = LOOK.col.map((v, i) => v * T.tone[i]),
    tag = 256 + ((r() * 32) | 0),
    ph = 0.05 + 0.9 * r(),
    az0 = r() * TAU;
  const heavy = r() * TAU,
    lod = LODS.length;
  LODS.push(LOD);
  try {
    for (let i = 0; i < N; i++) {
      const rank = i / (N - 1),
        az = az0 + i * 2.39996 + r.s(0.25),
        side = Math.cos(az - heavy);
      const L = T.L * k * mix(1.08, 0.62, Math.pow(rank, 1.1)) * r.r(0.82, 1.15) * (1 + 0.15 * side);
      const e0 = mix(0.6, 1.4, Math.pow(rank, 0.8)) + r.s(0.12);
      const e1 = Math.max(
        -1.5,
        mix(-1.45, 0.45, Math.pow(rank, 1.4)) + (1 - T.fall) * 1.5 * (1 - rank) + r.s(0.15) - 0.12 * side,
      );
      const bend = mix(0.5, 1.0, rank) * r.r(0.85, 1.15);
      const d0 = R * mix(0.62, 0.12, rank) * r.r(0.8, 1.1),
        b = [c[0] + Math.cos(az) * d0, c[1] - 0.03 * (1 - rank), c[2] + Math.sin(az) * d0];
      const pts = stalk(b, az, L, e0, e1, bend, r.s(0.9), r.r(0.3, 1), r() * TAU, c, R, H);
      const v = mix(0.86, 1.12, rank) * (1 + r.s(0.05)),
        hue = r.s(0.05) + (rank - 0.5) * 0.06;
      frond(M, {
        pts,
        L,
        form: T.form,
        r: rng((r() * 4294967295) >>> 0),
        col: [mean[0] * v * (1 + hue), mean[1] * v, mean[2] * v * (1 - hue)],
        stem: LOOK.stem.map((x, j) => mix(x, mean[j], 0.35) * 1.15),
        ao: clamp(LOOK.ao * mix(0.9, 1.05, rank), 0.3, 1),
        age: clamp(LOOK.age + (0.5 - rank) * 0.15, 0.1, 0.75),
        tr: LOOK.tr,
        tag,
        ph,
        wmax: 0.5 * clamp(L / 0.7, 0.4, 1.3),
        wcls: 1,
        wal: 0.6,
        fl: 0.3,
        lod,
        pk: clamp(0.8 + L * 0.4, 0.9, 1.25),
        fill: 1.1,
        dense: 1.15,
        open: 0.56,
        tilt: 0.16,
        wk: r.r(0.92, 1.08),
        roll: r.s(0.45),
        vee: r.s(0.06) - 0.05,
        droop: r.r(1.1, 1.5),
        hang: r.r(0.25, 0.4),
      });
    }
  } finally {
    LODS.length = lod;
  }
  const g = [0, 1, 2].map((i) => (mean[i] * M.area) / Math.max(1e-9, M.sum[i])),
    ga = clamp((LOOK.ao * M.area) / Math.max(1e-9, M.aov), 0.8, 1.25);
  for (let i = 0; i < M.n; i++) {
    const q = i * 20;
    M.d[q + 15] = 0.3;
    if (M.d[q + 16] < 2) {
      for (let j = 0; j < 3; j++) M.d[q + 8 + j] *= g[j];
      M.d[q + 11] = Math.min(1, M.d[q + 11] * ga);
    }
  }
  out.add({ d: M.d, n: M.n, idx: M.I, ni: M.ni });
  return M.ni / 3;
}
