import { rng, clamp, sat, mix } from '../snoise.js';
export const TW = 96,
  TH = 128,
  MIPS = 5,
  SPAN = 1.3;
export const NSINGLE = 8,
  NGROUP = 6,
  NCON = NSINGLE + NGROUP,
  NLAR = NCON,
  NTILE = NCON + NLAR;
export const GSPAN = 2.0;
const CON = [
  [0.06, 0.18, 1.0, 0.7, 13, 0.08, 0.1, 0.08],
  [0.03, 0.14, 1.05, 0.85, 14, 0.07, 0.06, 0.04],
  [0.12, 0.28, 0.9, 0.6, 12, 0.1, 0.16, 0.12],
  [0.06, 0.22, 0.98, 0.7, 13, 0.06, 0.25, 0.1],
  [0.1, 0.24, 0.95, 0.65, 11, 0.09, 0.12, 0.14],
  [0.05, 0.16, 1.15, 0.75, 15, 0.08, 0.08, 0.06],
  [0.14, 0.3, 0.95, 0.55, 12, 0.08, 0.14, 0.1],
  [0.08, 0.26, 0.88, 0.65, 12, 0.06, 0.18, 0.1],
];
const LAR = [
  [0.12, 0.3, 0.9, 0.55, 11, 0.1, 0.12, 0.14],
  [0.08, 0.26, 0.98, 0.7, 12, 0.08, 0.08, 0.1],
  [0.18, 0.38, 0.85, 0.5, 10, 0.12, 0.18, 0.18],
  [0.1, 0.3, 0.92, 0.6, 11, 0.1, 0.26, 0.14],
  [0.15, 0.34, 0.85, 0.55, 10, 0.12, 0.14, 0.2],
  [0.08, 0.26, 1.02, 0.65, 13, 0.09, 0.1, 0.1],
  [0.2, 0.4, 0.88, 0.5, 10, 0.11, 0.14, 0.16],
  [0.12, 0.32, 0.85, 0.6, 11, 0.1, 0.16, 0.16],
];
function growCrown(lar, k, lod = 1) {
  const P = lar ? LAR[k] : CON[k],
    R = rng(911 + k * 77 + (lar ? 5000 : 0));
  const [base, wide, pw, sh, tiers, droop, asym, gaps] = P;
  const A = 0.24;
  const prof = (u) => {
    const x = sat((u - base) / (1 - base)),
      w0 = (wide - base) / (1 - base);
    if (x < w0) return mix(sh, 1, Math.sqrt(x / w0));
    return Math.pow(sat(1 - (x - w0) / (1 - w0)), pw);
  };
  const side = R() < 0.5 ? -1 : 1,
    lean = (R() - 0.5) * 0.12;
  const T = [];
  const push = (x, y, z, rx, ry, rel, open, face) => T.push(x + lean * y * y, y, z, rx, ry, rel, open, face);
  let az = R() * 6.283;
  const nT = Math.round(tiers * 1.15);
  for (let i = 0; i < nT; i++) {
    const f = (i + R() * 0.7) / nT,
      u = mix(base + 0.03, 0.94, 1 - Math.pow(1 - f, 1.1));
    const nb = lar ? 5 + ((R() * 3) | 0) : 6 + ((R() * 2) | 0);
    az += 2.4 + R();
    const tierK = 0.85 + 0.3 * R();
    for (let b = 0; b < nb; b++) {
      const a = az + (b / nb) * 6.283 + (R() - 0.5) * 0.6,
        ca = Math.cos(a),
        sa = Math.sin(a);
      if (R() < gaps) continue;
      const uu = u + (R() - 0.5) * (lar ? 0.07 : 0.05);
      const L = prof(uu) * tierK * (0.75 + 0.42 * R()) * (1 + asym * side * ca);
      if (L < 0.04) continue;
      const dr = droop * (1.25 - uu) * (0.7 + 0.6 * R());
      const tone = (R() - 0.5) * 0.4;
      const n = Math.round((6 + L * 18) * lod);
      for (let s = 0; s < n; s++) {
        const t = 0.1 + 0.9 * Math.pow((s + R()) / n, 0.7);
        const sag = lar
          ? 0.025 * Math.sin(t * 3.1) - dr * 0.45 * t * t
          : -dr * 0.8 * Math.sin(t * 2.5) + 0.012 * t * t * t + 0.035 * uu * t;
        const spread = (lar ? 0.45 : 0.42) * Math.sin(Math.min(1, 0.15 + t * 0.95) * 3.0) * L + 0.03;
        const o = (R() - 0.5) * 2 * spread;
        const thick = (lar ? 0.034 : 0.028) * (1.15 - 0.65 * t);
        let v = (R() - 0.5) * 2;
        let hang = 0;
        if (lar && R() < 0.55) {
          hang = R() * (0.02 + 0.045 * t) * (1.2 - uu * 0.6);
          v = 0.5 - hang * 22;
        }
        const r = L * t,
          x = ca * r - sa * o,
          z = sa * r + ca * o,
          y = uu + sag + v * thick * 0.6 - hang;
        const pr = Math.max(prof(y), 0.1),
          rad = Math.hypot(x, z) / pr;
        const open = sat(0.1 + 0.95 * Math.pow(sat(rad * 1.05), 1.5) * (0.8 + 0.3 * uu));
        const rel = sat(0.5 + 0.45 * clamp(v, -1, 1) + 0.4 * (t - 0.6) + tone);
        const face = clamp((x / Math.max(pr, 0.25)) * 0.75 + ca * 0.35, -1, 1);
        const sz =
          ((lar ? 0.08 : 0.09) * (1.2 - 0.55 * t) * (0.7 + 0.6 * R()) * Math.min(1, 0.45 + L)) / Math.sqrt(lod);
        push(x, y, z, sz * (lar ? 0.85 : 1.3), sz * A * (lar ? 1.45 : 0.8), rel, open, face);
      }
    }
  }
  const core = Math.round((lar ? 200 : 320) * lod);
  for (let i = 0; i < core; i++) {
    const y = mix(base + 0.04, 0.92, R()),
      a = R() * 6.283,
      pr = prof(y),
      r = pr * (lar ? 0.5 : 0.62) * Math.sqrt(R());
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r * 0.6 - 0.1;
    push(
      x,
      y,
      z,
      (0.06 + 0.12 * pr) / Math.sqrt(lod),
      (0.012 + 0.02 * pr) / Math.sqrt(lod),
      0.2 + 0.25 * R(),
      0.1 + 0.35 * (r / Math.max(pr, 0.05)),
      clamp(x / Math.max(pr, 0.2), -1, 1),
    );
  }
  for (let i = 0; i < 26; i++) {
    const y = mix(0.82, 0.995, i / 26),
      w = (1 - y) * 0.9 + 0.02;
    push((R() - 0.5) * w, y, (R() - 0.5) * w, 0.035 + w * 0.4, 0.014, 0.75, 1, R() - 0.5);
  }
  for (let y = 0; y < base + 0.1; y += 0.02) push(0, y, -0.3, 0.04, 0.015, 0.2, 0.1, 0);
  return T;
}
const GROUPS = [
  [
    [-0.55, 0.8, 1.0, 1.0],
    [0.75, -0.8, 0.8, 0.92],
  ],
  [
    [0.6, 0.7, 1.0, 0.98],
    [-0.7, -0.8, 0.86, 0.92],
  ],
  [
    [-0.1, -1.2, 1.0, 0.92],
    [-0.95, 0.4, 0.74, 0.88],
    [0.9, 0.9, 0.82, 0.88],
  ],
  [
    [0.75, -1.0, 1.0, 0.92],
    [-0.8, -0.4, 0.88, 0.9],
    [0.0, 1.2, 0.68, 0.92],
  ],
  [
    [-0.85, -0.9, 0.95, 0.9],
    [0.85, -0.5, 1.0, 0.88],
    [0.05, 1.1, 0.76, 0.92],
  ],
  [
    [-0.3, 1.0, 1.0, 1.0],
    [0.9, -0.3, 0.72, 0.88],
    [-1.0, -1.1, 0.84, 0.85],
  ],
];
function growGroup(lar, g, cache) {
  const out = [],
    R = rng(77 + g * 13 + (lar ? 999 : 0));
  for (const [ox, oz, h, w] of GROUPS[g]) {
    const k = (R() * NSINGLE) | 0,
      T = cache[k],
      fl = R() < 0.5 ? -1 : 1,
      tn = (R() - 0.5) * 0.14;
    for (let i = 0; i < T.length; i += 8) {
      const u = T[i + 1],
        foot = 0.55 + 0.45 * sat((u - 0.15) / 0.6);
      out.push(
        ox + T[i] * w * fl,
        u * h,
        oz + T[i + 2] * w,
        T[i + 3] * w,
        T[i + 4] * h,
        sat(T[i + 5] + tn - 0.12 * (1 - foot) * 2),
        T[i + 6] * foot * (oz < 0 ? 0.9 : 1),
        clamp(T[i + 7] * fl * 1.15, -1, 1),
      );
    }
  }
  return out;
}
const OCC = [
    [0, -8],
    [0, -16],
    [-10, -6],
    [10, -6],
    [-12, 0],
    [12, 0],
  ],
  N4 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
function project(T, el, span) {
  const S = 2,
    W = TW * S,
    H = TH * S,
    n = W * H;
  const zb = new Float32Array(n).fill(-1e9),
    g = new Float32Array(n),
    b = new Float32Array(n),
    a = new Float32Array(n),
    c = new Float32Array(n);
  const A = 0.24,
    ce = Math.cos(el),
    se = Math.sin(el);
  for (let i = 0; i < T.length; i += 8) {
    const x = T[i],
      y = T[i + 1],
      z = T[i + 2];
    const py = y * ce - z * A * se + 0.0,
      pz = z * ce + (y / A) * se;
    const cx = ((x / span) * 0.5 + 0.5) * W,
      cy = (1 - (py * 0.97 + 0.015)) * H;
    const rx = Math.max(0.8, (T[i + 3] / span) * 0.5 * W),
      ry = Math.max(0.8, T[i + 4] * H);
    const x0 = Math.max(0, Math.floor(cx - rx)),
      x1 = Math.min(W - 1, Math.ceil(cx + rx)),
      y0 = Math.max(0, Math.floor(cy - ry)),
      y1 = Math.min(H - 1, Math.ceil(cy + ry));
    for (let j = y0; j <= y1; j++)
      for (let q = x0; q <= x1; q++) {
        const dx = (q + 0.5 - cx) / rx,
          dy = (j + 0.5 - cy) / ry,
          d = dx * dx + dy * dy;
        if (d > 1) continue;
        const k = j * W + q,
          zz = pz + (1 - d) * 0.05;
        c[k] = 1;
        if (zz > zb[k]) {
          zb[k] = zz;
          g[k] = sat(T[i + 5] - dy * 0.18);
          b[k] = T[i + 6];
          a[k] = T[i + 7];
        }
      }
  }
  const out = new Float32Array(TW * TH * 4);
  for (let j = 0; j < TH; j++)
    for (let i = 0; i < TW; i++) {
      let cs = 0,
        gs = 0,
        bs = 0,
        as = 0;
      for (let v = 0; v < S; v++)
        for (let u = 0; u < S; u++) {
          const k = (j * S + v) * W + i * S + u;
          if (!c[k]) continue;
          let occ = 0;
          const X = i * S + u,
            Y = j * S + v;
          for (const [ox, oy] of OCC) {
            const xx = X + ox,
              yy = Y + oy;
            if (xx < 0 || yy < 0 || xx >= W) continue;
            const kk = yy * W + xx;
            if (c[kk] && zb[kk] > zb[k] + 0.08) occ++;
          }
          cs++;
          gs += g[k];
          bs += b[k] * (1 - occ * 0.09);
          as += a[k];
        }
      const o = (j * TW + i) * 4;
      out[o] = cs / (S * S);
      if (cs) {
        out[o + 1] = gs / cs;
        out[o + 2] = bs / cs;
        out[o + 3] = (as / cs) * 0.5 + 0.5;
      }
    }
  return out;
}
function bleed(d, w, h) {
  const filled = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) filled[i] = d[i * 4] > 0 ? 1 : 0;
  for (let pass = 0; pass < 6; pass++) {
    const nx = filled.slice();
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        if (filled[k]) continue;
        let s1 = 0,
          s2 = 0,
          s3 = 0,
          m = 0;
        for (const [ox, oy] of N4) {
          const x = i + ox,
            y = j + oy;
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const q = y * w + x;
          if (!filled[q]) continue;
          s1 += d[q * 4 + 1];
          s2 += d[q * 4 + 2];
          s3 += d[q * 4 + 3];
          m++;
        }
        if (m) {
          d[k * 4 + 1] = s1 / m;
          d[k * 4 + 2] = s2 / m;
          d[k * 4 + 3] = s3 / m;
          nx[k] = 1;
        }
      }
    filled.set(nx);
  }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (!filled[k]) {
        d[k * 4 + 1] = 0.6;
        d[k * 4 + 2] = 0.9;
        d[k * 4 + 3] = 0.5 + (i / w - 0.5);
      }
    }
}
let built = null;
export function buildAtlas(keep = 0.6) {
  if (built && built.keep === keep) return built;
  const levels = [];
  for (let m = 0; m < MIPS; m++) levels.push(new Uint8Array((TW >> m) * (TH >> m) * 4 * NTILE));
  const stats = [];
  const lib = [false, true].map((l) => Array.from({ length: NSINGLE }, (_, k) => growCrown(l, k, 0.8)));
  for (let t = 0; t < NTILE; t++) {
    const lar = t >= NCON,
      k = t % NCON,
      C = lib[lar ? 1 : 0];
    let d = k < NSINGLE ? project(C[k], 0.16, SPAN) : project(growGroup(lar, k - NSINGLE, C), 0.16, GSPAN);
    bleed(d, TW, TH);
    let w = TW,
      h = TH,
      area = 0,
      mg = 0,
      mb = 0;
    for (let i = 0; i < w * h; i++) {
      const c = d[i * 4];
      area += c;
      mg += d[i * 4 + 1] * c;
      mb += d[i * 4 + 2] * c;
    }
    stats.push({ area: area / (w * h), g: mg / area, b: mb / area });
    const dg = 0.52 - mg / area,
      db = 0.58 - mb / area;
    for (let i = 0; i < w * h; i++) {
      d[i * 4 + 1] = sat(d[i * 4 + 1] + dg);
      d[i * 4 + 2] = sat(d[i * 4 + 2] + db);
    }
    const mu = [0, 0.52, 0.58, 0.5];
    const dev = (q, n) => {
      const s = [0, 0, 0, 0];
      let a = 1e-6;
      for (let i = 0; i < n; i++) {
        const c = q[i * 4];
        a += c;
        for (let j = 1; j < 4; j++) s[j] += c * (q[i * 4 + j] - mu[j]) ** 2;
      }
      return s.map((v) => Math.sqrt(v / a) + 1e-4);
    };
    const sd0 = dev(d, w * h);
    const target = area / (w * h);
    for (let m = 0; m < MIPS; m++) {
      let sc = 1;
      if (m > 0) {
        let lo = 0.5,
          hi = 4;
        for (let it = 0; it < 12; it++) {
          sc = (lo + hi) / 2;
          let s = 0;
          for (let i = 0; i < w * h; i++) if (d[i * 4] * sc > 0.5) s++;
          if (s / (w * h) < target) lo = sc;
          else hi = sc;
        }
        sc = Math.min(sc, 1.8);
      }
      const L = levels[m],
        off = t * w * h * 4;
      const sd = m > 0 && keep > 0 ? dev(d, w * h) : sd0,
        gain = sd.map((v, c) => (c ? clamp(mix(1, sd0[c] / v, keep), 1, 2.2) : 1));
      for (let i = 0; i < w * h; i++) {
        const e = i % w === 0 || i % w === w - 1;
        L[off + i * 4] = e && m === 0 ? 0 : Math.round(255 * sat(d[i * 4] * sc));
        for (let c = 1; c < 4; c++)
          L[off + i * 4 + c] = Math.round(255 * sat(mu[c] + (d[i * 4 + c] - mu[c]) * gain[c]));
      }
      if (m === MIPS - 1) break;
      const w2 = w >> 1,
        h2 = h >> 1,
        n = new Float32Array(w2 * h2 * 4);
      for (let j = 0; j < h2; j++)
        for (let i = 0; i < w2; i++) {
          let c = 0,
            s = [0, 0, 0],
            ws = 0;
          for (let q = 0; q < 4; q++) {
            const o = ((j * 2 + (q >> 1)) * w + i * 2 + (q & 1)) * 4,
              wt = d[o] + 0.01;
            c += d[o];
            ws += wt;
            for (let k = 0; k < 3; k++) s[k] += d[o + 1 + k] * wt;
          }
          const o = (j * w2 + i) * 4;
          n[o] = c / 4;
          for (let k = 0; k < 3; k++) n[o + 1 + k] = s[k] / ws;
        }
      d = n;
      w = w2;
      h = h2;
    }
  }
  return (built = { levels, stats, keep });
}
