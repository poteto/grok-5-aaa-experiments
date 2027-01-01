import { TAU, rng, mix, norm, clamp } from './util.js';

export const K = 24;
export const TV = K * 3;
export const TS = 12;

export const TUFT = 0,
  NTUFT = 6,
  BRUSH = 6,
  NBRUSH = 6,
  DEAD = 12,
  NDEAD = 4,
  BLOB = 16,
  NBLOB = 4,
  KB = 12,
  SPRAY = 20,
  NSPRAY = 4,
  NT = 24;

function order(k) {
  const idx = [...Array(k).keys()];
  return idx.sort((a, b) => ((a * 0.618034 + 0.31) % 1) - ((b * 0.618034 + 0.31) % 1));
}

export const KIT = {
  width: 0.12,
  bwidth: 0.25,
  reach: 1.08,
  vary: 0.5,
  open: 0.85,
  start: 0.35,
  fray: 0.35,
  tshoot: 0.5,
  bun: 2,
  bspread: 0.2,
  swidth: 0.18,
  sopen: 0.7,
};

export function buildKit(o = {}) {
  const P = { ...KIT, ...o };
  const V = new Float32Array(NT * TV * TS);
  for (let t = BLOB; t < SPRAY; t++) {
    const r = rng(500 + t * 31),
      ph = r() * TAU;
    for (let q = 0; q < KB; q++) {
      const y = 1 - (2 * (q + 0.5)) / KB,
        rr = Math.sqrt(1 - y * y),
        a = ph + q * 2.39996,
        k = r.r(0.8, 1.15);
      const e = [Math.cos(a) * rr * k, 0.5 + y * 0.5 * k, Math.sin(a) * rr * k],
        b = [-e[0] * 0.35, 0.5 - y * 0.15, -e[2] * 0.35];
      const d = norm([e[0], y * 2, e[2]]),
        tone = r(),
        fl = r();
      const put = (j, p, sw, al) =>
        V.set([p[0], p[1], p[2], sw, d[0], d[1], d[2], al, 0, tone, 1, fl], (t * TV + q * 3 + j) * TS);
      put(0, b, -0.75, 0.3);
      put(1, b, 0.75, 0.3);
      put(2, e, 0, 0.8);
    }
  }
  for (let t = 0; t < NT; t++) {
    if (t >= BLOB && t < SPRAY) continue;
    const r = rng(900 + t * 17),
      ph = r() * TAU;
    const fam = t < BRUSH ? 0 : t < DEAD ? 1 : t < BLOB ? 2 : 3,
      kind =
        fam === 0
          ? t / (NTUFT - 1)
          : fam === 1
            ? (t - BRUSH) / (NBRUSH - 1)
            : fam === 2
              ? (t - DEAD) / (NDEAD - 1)
              : (t - SPRAY) / (NSPRAY - 1);
    const lop = r() * TAU,
      lopK = r.r(0.05, 0.25);
    const NB = Math.floor(K / P.bun),
      bo = order(NB);
    for (let qb = 0; qb < NB; qb++) {
      const i = bo[qb],
        u = clamp((i + r()) / NB, 0, 1),
        a = ph + i * 2.39996 + r.s(0.4),
        ca = Math.cos(a),
        sa = Math.sin(a);
      const lk = 1 + lopK * Math.cos(a - lop),
        h = r();
      let b,
        e,
        w,
        al0 = 0;
      if (fam === 3) {
        const s0 = u * 0.4 * r.r(0.6, 1.1),
          y1 = clamp(mix(0.55, 1.08, u) + (h - 0.5) * 0.4, s0 + 0.4, 1.15);
        const env = mix(1.1, 0.15, Math.pow(u, 0.8)) * P.sopen * mix(1.15, 0.85, kind) * lk * r.r(0.7, 1.3);
        b = [ca * 0.1, s0, sa * 0.1];
        e = [ca * env, y1, sa * env];
        w = P.swidth * r.r(0.75, 1.3);
        al0 = s0 * 0.8;
      } else if (fam === 1) {
        const s0 = u * mix(0.55, 0.3, kind) * (P.start / 0.35) * r.r(0.7, 1.1);
        const y1 = clamp(mix(0.45, 1.0, Math.pow(u, 0.8)) + (h - 0.5) * P.vary * 0.6, s0 + 0.3, 1.15);
        const env = Math.max(0.12, 1.15 - y1 * 0.95) * P.reach * lk * r.r(1 - P.fray, 1 + P.fray);
        const r0 = 0.12 * r();
        b = [ca * r0, s0, sa * r0];
        e = [ca * env, y1, sa * env];
        w = P.bwidth * r.r(0.8, 1.25);
        al0 = s0 * 0.6;
      } else {
        const dead = fam === 2,
          sh = P.tshoot * mix(0.7, 1.4, kind);
        const op = mix(0.95, 0.2, u) * P.open * mix(1.15, 0.85, kind) * r.r(0.75, 1.25) + (dead ? 0.5 : 0);
        const l = (1 - P.vary * 0.5 + P.vary * h * h * 1.4 + (i % 6 === 0 ? 0.15 : 0)) * mix(1.05, 0.85, u) * 0.72 * lk;
        const y0 = sh * u * 0.9,
          so = Math.sin(op) * 1.9,
          co = Math.cos(op);
        b = [ca * 0.08, y0, sa * 0.08];
        e = [ca * (0.08 + so * l), y0 + co * l, sa * (0.08 + so * l)];
        w = P.width * r.r(0.8, 1.25) * (dead ? 0.8 : 1);
        al0 = u * 0.3;
      }
      const bt = r(),
        fl = r();
      for (let n = 0; n < P.bun; n++) {
        const q = qb * P.bun + n;
        let e2 = e;
        if (n) {
          const s = P.bspread * (fam === 1 || fam === 3 ? 1.6 : 1),
            k = r.r(0.75, 1.05);
          e2 = [
            b[0] + (e[0] - b[0]) * k + r.s(s),
            b[1] + (e[1] - b[1]) * k + r.s(s * 0.3),
            b[2] + (e[2] - b[2]) * k + r.s(s),
          ];
        }
        const d = norm([e2[0] - b[0], (e2[1] - b[1]) * 2, e2[2] - b[2]]),
          tone = clamp(bt + r.s(0.12)),
          rad = Math.min(1.2, Math.hypot(e2[0], e2[2]));
        const put = (j, p, sw, al) =>
          V.set(
            [p[0], p[1], p[2], sw, d[0], d[1], d[2], al, (qb + 0.5) / NB, tone, rad, fl],
            (t * TV + q * 3 + j) * TS,
          );
        put(0, b, -w, al0);
        put(1, b, w, al0);
        put(2, e2, 0, 1);
      }
    }
  }
  return V;
}
export function kitIndex() {
  const I = new Uint32Array(TV);
  for (let i = 0; i < TV; i++) I[i] = i;
  return I;
}
