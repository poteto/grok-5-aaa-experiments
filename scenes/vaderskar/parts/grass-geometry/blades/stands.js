import { clamp, sat, ss, mix, ih, fbm } from './noise.js';
import { K } from './plants.js';
import { TYPES, TY } from './swardfmt.js';
import { aerialStands } from './aerial.js';

export const STANDS = [
  ['grazed', 95, 17, 8, 22, 0.2, { h: 1.05, dry: 0.55, soft: 2, w: 1.01 }],
  ['seeding', 99.2, 13.0, 1.0, 0.85, 0.3, { h: 0.95, dry: 0.52, rag: 1 }],
  ['hollow', 100.4, 16.3, 2.5, 3.0, 0.25, { h: 0.95, dry: 0.2, tone: 1.0, rag: 1 }],
  ['hollow', 102.4, 17.6, 1.7, 1.5, 0.6, { h: 0.9, dry: 0.22, tone: 1.0, rag: 1 }],
  ['hollow', 99.3, 14.2, 1.1, 1.0, 0, { h: 0.85, dry: 0.23, rag: 1 }],
  ['hollow', 104.2, 17.6, 1.7, 1.3, 0.3, { h: 0.9, dry: 0.28, rag: 1 }],
  ['hollow', 111, 7, 2.5, 2.5, 0, { h: 1.0, dry: 0.4, rag: 1 }],
  ['straw', 98.2, 16.8, 0.75, 0.6, 0.4, { h: 1.0, dry: 0.66, tone: 0.97, rag: 1 }],
  ['straw', 97.4, 14.5, 0.6, 0.5, 0.2, { h: 0.9, dry: 0.65, tone: 0.96, rag: 1 }],
  ['hair', 96.6, 18.3, 0.55, 0.5, 0.2, { h: 0.8, dry: 0.5, rag: 1 }],
  ['straw', 96.9, 15.9, 0.5, 0.45, 0.5, { h: 0.85, dry: 0.63, tone: 0.96, rag: 1 }],
  ['hair', 99.0, 18.9, 0.9, 0.8, -0.3, { h: 0.9, dry: 0.48, rag: 1 }],
  ['hollow', 97.5, 8, 2.2, 2.2, 0, { h: 0.85, dry: 0.28, rag: 1 }],
  ['hair', 96.6, 10.2, 0.9, 0.8, 0, { h: 0.85, dry: 0.5, rag: 1 }],
  ['straw', 97.2, 11.8, 0.7, 0.6, 0, { h: 0.85, dry: 0.65, tone: 0.96, rag: 1 }],
  ['hollow', 99.5, 29.5, 2.0, 1.8, 0, { h: 0.85, dry: 0.28, rag: 1 }],
  ['hair', 98.6, 24.8, 0.9, 0.8, 0, { h: 0.85, dry: 0.5, rag: 1 }],
  ['straw', 99.6, 21.6, 0.7, 0.6, 0.3, { h: 0.95, dry: 0.65, tone: 0.96, rag: 1 }],
];

const GREEN4 = [
  [62.3, 46.7, 1.7, 1.3, 0.2],
  [63.2, 48.0, 1.0, 0.85, 0],
  [61.3, 47.6, 0.8, 0.8, 0.4],
];

const TALL2 = [
  [61.8, 43.4, 3.2, 3.0, 0],
  [60.3, 45.0, 1.8, 1.4, 0],
  [64.5, 40.5, 3.5, 2.6, 0],
  [60.0, 40.3, 2.5, 2.3, 0],
  [68, 45.5, 3, 2.2, 0],
];
function inAny(list, x, z, sd) {
  let e = -9;
  for (const [sx, sz, rx, rz, rot] of list) {
    const dx = x - sx,
      dz = z - sz;
    if (Math.abs(dx) > 6 || Math.abs(dz) > 6) continue;
    const c = Math.cos(rot),
      s = Math.sin(rot),
      u = (dx * c + dz * s) / rx,
      v = (-dx * s + dz * c) / rz;
    e = Math.max(e, (1 - Math.hypot(u, v)) * Math.min(rx, rz));
  }
  return e > -2 ? e + 0.5 * fbm(x / 1.2, z / 1.2, 3, sd) : e;
}

const MASSES = [
  ['straw', 103.5, -1.5, 3.0, 2.2, 0.3, 1.9, 0.68, 1.12],
  ['seeding', 108.0, 0.0, 2.4, 1.6, -0.2, 1.3, 0.62, 1.05],
  ['straw', 101.5, 1.8, 2.2, 1.2, 0.3, 1.6, 0.6, 0.88],
  ['hair', 104.5, 3.4, 1.6, 0.9, 0, 1.4, 0.55, 0.85],
  ['straw', 110.5, 2.8, 2.6, 1.5, 0, 1.9, 0.72, 1.2],
  ['straw', 104.3, 5.7, 2.8, 1.76, -0.73, 2, 0.74, 1.25],
  ['straw', 101.0, 9.8, 1.8, 0.73, -0.66, 1.8, 0.7, 1.15],
  ['straw', 107.5, 6.6, 2.2, 1.16, -0.59, 1.5, 0.64, 0.95],
  ['seeding', 106.4, 8.5, 2.4, 1.5, -0.54, 1.45, 0.66, 1.12],
  ['straw', 102.7, 11.6, 2.1, 1.14, -0.48, 1.9, 0.6, 0.84],
  ['hair', 106.0, 11.3, 1.8, 1.01, -0.41, 1.6, 0.55, 0.82],
  ['straw', 103.9, 13.8, 2.3, 1.11, -0.3, 2, 0.74, 1.25],
  ['straw', 107.5, 14.0, 2.2, 1.39, -0.23, 1.6, 0.64, 1],
  ['straw', 105.9, 15.9, 1.2, 0.76, -0.13, 1.3, 0.64, 1.05],
  ['straw', 104.5, 20.0, 1.2, 0.81, 0.15, 1.4, 0.64, 1.05],
  ['straw', 104.1, 22.2, 1.6, 1.07, 0.3, 1.9, 0.7, 1.15],
  ['seeding', 115.4, 24.9, 2.5, 2.25, 0.27, 1.2, 0.62, 1.1],
  ['straw', 110, 26.5, 2.8, 2.0, 0.3, 1.9, 0.68, 1.1],
  ['straw', 101, 26.5, 2.6, 1.7, 0.2, 1.8, 0.66, 1.05],
  ['hair', 104.5, 29, 2.2, 1.6, 0, 1.5, 0.55, 0.95],
  ['straw', 108, 30.5, 3.2, 2.2, 0.2, 1.9, 0.7, 1.15],
];

const TONGUES = [
  [-8, -2.5, 1.6],
  [-4, 4, 1.5],
  [34, -2.5, 1.6],
  [37, 3, 1.4],
];
const GAPS = [
  [114, 7, 2.4, 1.6, 0.3],
  [116, 0, 2.5, 1.6, 0.2],
  [112, -6, 2.4, 1.6, -0.3],
  [118, 28, 2.4, 1.6, 0.4],
];

function bandAt(x, z) {
  if (Math.min(128 - x, z + 12, 40 - z) < -2.1 || x - (102.8 + (z - 15) * 0.12 - 2.1 - 5) < -2.1) return -1;
  let front = 102.8 + (z - 15) * 0.12 + 1.2 * fbm(z / 4, 3.3, 2, 81);
  for (const [tz, reach, w] of TONGUES) {
    const q = (z - tz + 0.5 * fbm(x / 2, tz, 1, 82)) / w;
    front += reach * Math.exp(-q * q);
  }
  let e = Math.min(x - front, 128 - x, z + 12, 40 - z) + 0.7 * fbm(x / 1.3, z / 1.3, 3, 83);
  for (const [gx, gz, rx, rz, rot] of GAPS) {
    const dx = x - gx,
      dz = z - gz;
    if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
    const c = Math.cos(rot),
      s = Math.sin(rot),
      u = (dx * c + dz * s) / rx,
      v = (-dx * s + dz * c) / rz;
    e = Math.min(e, (Math.hypot(u, v) - 1) * Math.min(rx, rz) + 0.4 * fbm(x, z, 2, 84));
  }
  return e;
}

function massAt(x, z, out) {
  const n = 0.4 * fbm(x / 1.4, z / 1.4, 3, 86) + 0.2 * fbm(x / 0.6, z / 0.6, 1, 87);
  out[0] = -1;
  out[1] = -9;
  for (let i = 0; i < MASSES.length; i++) {
    const M = MASSES[i],
      dx = x - M[1],
      dz = z - M[2];
    if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue;
    const c = Math.cos(M[5]),
      s = Math.sin(M[5]),
      u = (dx * c + dz * s) / M[3],
      v = (-dx * s + dz * c) / M[4];
    const e = (1 - Math.hypot(u, v)) * Math.min(M[3], M[4]) + n;
    if (e > out[1]) {
      out[0] = i;
      out[1] = e;
    }
  }
  return out;
}

function cellFinder(S, seed) {
  const PX = new Float64Array(9),
    PZ = new Float64Array(9),
    CI = new Float64Array(9),
    CJ = new Float64Array(9);
  let li = NaN,
    lj = NaN,
    lb = -1,
    id = 0,
    r1 = 0,
    r2 = 0;
  return (x, z, out) => {
    const wx = x + 1.6 * fbm(x / 5, z / 5, 2, seed + 3),
      wz = z + 1.6 * fbm(x / 5, z / 5, 2, seed + 4);
    const fx = wx / S,
      fz = wz / (S * 1.4),
      i = Math.floor(fx),
      j = Math.floor(fz);
    if (i !== li || j !== lj) {
      li = i;
      lj = j;
      lb = -1;
      for (let b = -1, q = 0; b <= 1; b++)
        for (let a = -1; a <= 1; a++, q++) {
          const ci = i + a,
            cj = j + b;
          CI[q] = ci;
          CJ[q] = cj;
          PX[q] = ci + 0.15 + 0.7 * ih(ci, cj, seed);
          PZ[q] = cj + 0.15 + 0.7 * ih(ci, cj, seed + 1);
        }
    }
    let d1 = 9,
      d2 = 9,
      bq = -1;
    for (let q = 0; q < 9; q++) {
      const dx = PX[q] - fx,
        dz = PZ[q] - fz,
        d = dx * dx + dz * dz;
      if (d < d1) {
        d2 = d1;
        d1 = d;
        bq = q;
      } else if (d < d2) d2 = d;
    }
    if (bq !== lb || bq < 0) {
      const bi = bq < 0 ? 0 : CI[bq],
        bj = bq < 0 ? 0 : CJ[bq];
      lb = bq;
      id = ih(bi, bj, seed + 7);
      r1 = ih(bi, bj, seed + 8);
      r2 = ih(bi, bj, seed + 9);
    }
    out[0] = id;
    out[1] = Math.sqrt(d2) - Math.sqrt(d1);
    out[2] = r1;
    out[3] = r2;
    return out;
  };
}

const PRE = STANDS.map(([t, sx, sz, rx, rz, rot, q]) => ({
  T: TY[t],
  sx,
  sz,
  rx,
  rz,
  q,
  R: Math.max(rx, rz) * 1.5 + 4,
  co: Math.cos(rot),
  si: Math.sin(rot),
}));

export function growStands(E, seed, real, herbs, only = -1, nearAt = null, trackAt = null, chapel = null) {
  const n = E.n,
    N = n * n,
    cell = E.size / n;
  const S0 = new Uint8Array(N * 4),
    S1 = new Uint8Array(N * 4),
    S2 = new Uint8Array(N * 4),
    q8 = (v) => (sat(v) * 255 + 0.5) | 0;
  const c = new Float64Array(4),
    c2 = new Float64Array(4);
  const H = new Float32Array(N),
    cells = cellFinder(3.6, seed),
    cells2 = cellFinder(2.3, seed + 40);
  const Z = 64,
    zone = new Float32Array(Z * Z).fill(1);
  if (nearAt)
    for (let j = 0; j < Z; j++)
      for (let i = 0; i < Z; i++)
        zone[j * Z + i] = nearAt(E.minX + ((i + 0.5) / Z) * E.size, E.minZ + ((j + 0.5) / Z) * E.size);
  const zoneAt = (i, j) => {
    const fx = clamp((i / n) * Z - 0.5, 0, Z - 1.001),
      fz = clamp((j / n) * Z - 0.5, 0, Z - 1.001),
      a = fx | 0,
      b = fz | 0,
      u = fx - a,
      v = fz - b,
      q = b * Z + a;
    return mix(mix(zone[q], zone[q + 1], u), mix(zone[q + Z], zone[q + Z + 1], u), v);
  };
  for (let k = 0; k < N; k++) {
    const o = k * 4;
    S0[o] = S0[o + 1] = TY.grazed;
    S0[o + 3] = 255;
    S1[o] = 64;
    S1[o + 1] = 140;
    S1[o + 2] = 128;
    S1[o + 3] = 255;
  }
  const row = (j) => {
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        o = k * 4;
      if (!E.E[o + 3]) continue;
      const x = E.minX + (i + 0.5) * cell,
        z = E.minZ + (j + 0.5) * cell;
      const kind = E.B[o],
        d0 = E.A[o + 1] / 255,
        held = E.held[k],
        keepDry = E.keepDry[k];
      cells(x, z, c);
      const r = c[0],
        edge = c[1],
        r2 = c[2],
        r3 = c[3];
      let a,
        b,
        m = 0.12,
        hs = 0.8 + 0.35 * r2,
        dry = d0,
        tone = 0.9 + 0.2 * r3 + (E.E[o + 3] / 255 - 0.5) * 0.3,
        dens = 1,
        tallK = 0,
        calm = 0,
        coastK = 0,
        closeK = 0;
      const near = E.dBuilt[k] < 22;
      if (kind === K.lush || (kind === K.turf && d0 < 0.35) || ((kind === K.herb || kind === K.rosette) && d0 < 0.4)) {
        a = TY.lawn;
        b = TY.lawn;
        m = 0;
        hs = 1;
        dry = d0 * 0.85;
        tone = 1 + (E.E[o + 3] / 255 - 0.5) * 0.25;
        if (kind === K.turf) hs = 0.85;
        if (!near && kind === K.lush && E.hard[k] > 50) {
          a = TY.hollow;
          b = TY.grazed;
          m = 0.3;
        }
      } else if (E.hard[k] < 50 && d0 < 0.6 && keepDry < 0.5) {
        a = b = TY.lawn;
        m = 0;
        hs = 1;
        dry = Math.min(d0, 0.26) * 0.85;
        tone = 1;
      } else if (keepDry > 0.5 || (held > 0.5 && kind === K.straw)) {
        a = r < 0.65 ? TY.straw : r < 0.85 ? TY.grazed : TY.fescue;
        b = r < 0.35 ? TY.fescue : TY.thatch;
        m = 0.18;
        hs = 0.85 + 0.2 * r2;
      } else if (kind === K.turf || kind === K.rosette) {
        a = TY.grazed;
        b = TY.thatch;
        m = 0.15;
      } else if (kind === K.fescue || kind === K.moss || kind === K.heather) {
        a = r < 0.7 ? TY.fescue : TY.grazed;
        b = r < 0.4 ? TY.hair : TY.grazed;
        m = 0.2;
      } else if (kind === K.litter) {
        a = r < 0.45 ? TY.thatch : r < 0.75 ? TY.grazed : TY.hair;
        b = TY.fescue;
        m = 0.25;
      } else if (kind === K.herb) {
        a = TY.hollow;
        b = TY.grazed;
        m = 0.2;
      } else if (kind === K.straw || d0 > 0.68) {
        a =
          r < 0.5
            ? TY.straw
            : r < 0.66
              ? TY.seeding
              : r < 0.8
                ? TY.grazed
                : r < 0.87
                  ? TY.thatch
                  : r < 0.93
                    ? TY.fescue
                    : TY.hair;
        b = a === TY.straw ? TY.seeding : TY.straw;
        m = 0.15;
        hs *= 1.2;
      } else {
        a =
          r < 0.2
            ? TY.grazed
            : r < 0.38
              ? TY.seeding
              : r < 0.54
                ? TY.hollow
                : r < 0.66
                  ? TY.hair
                  : r < 0.9
                    ? TY.straw
                    : r < 0.96
                      ? TY.thatch
                      : TY.fescue;
        b = d0 < 0.5 ? TY.hollow : TY.straw;
        if (b === a) b = TY.grazed;
        m = 0.18;
        hs *= 1.15;
      }
      const dr = E.dRock[k];
      if (a === TY.lawn && real) {
        const yard = Math.hypot(x - 70, z - 58);
        if (yard <= 32) {
          const rimL = ss(3, 0.8, dr + 1.0 * (r3 - 0.5));
          dry = mix(dry, 0.14, 0.65) + 0.04 * rimL;
          tone = mix(tone, 1, 0.7) * (1 + 0.06 * rimL);
        }
        if (yard > 32) {
          a = TY.grazed;
          b = TY.hollow;
          m = 0.3;
          hs = 1.1;
        } else if (held < 0.2 && E.hard[k] > 50) {
          const away = ss(9, 14, E.dBuilt[k] + 2 * (r2 - 0.5));
          if (away > 0) {
            dry = mix(dry, 0.4 + 0.06 * r3, away);
            tone *= mix(1, 0.78, away);
            if (away > 0.3) {
              b = TY.grazed;
              m = 0.4 * away;
            }
          }
        }
      }
      if (a !== TY.lawn) {
        dry = mix(d0, TYPES[a].dry, 0.55) + (r3 - 0.5) * 0.12;
        if (keepDry > 0.5) dry = Math.max(dry, 0.74);
        else if (held < 0.5 && kind === K.lush) dry = Math.max(dry, 0.36);
        if (held < 0.5 && dr < 1.0 + r2 * 0.8 && a !== TY.fescue) {
          b = a;
          a = TY.fescue;
          m = 0.25;
        }
        m += 0.3 * ss(0.25, 0, edge);
        const hol = clamp((E.b1[k] - E.Hc[k]) / E.hsig, -2, 2),
          rim = ss(4, 0.5, dr);
        if (held < 0.5) {
          dry += -0.07 * hol + 0.08 * rim;
          hs *= 1 + 0.12 * hol - 0.15 * rim;
          tone *= 1 - 0.08 * rim;
        }
        const coast = E.Hc[k] >= 16 ? 0 : (1 - zoneAt(i, j)) * ss(16, 9, E.Hc[k]);
        coastK = coast;
        if (coast > 0) {
          dry = mix(dry, 0.24 + 0.14 * r3 + 0.06 * rim, coast * 0.95);
          tone *= mix(1, 0.55, coast);
          if (coast > 0.5) {
            if (a === TY.straw || a === TY.thatch || a === TY.seeding) a = r2 < 0.5 ? TY.grazed : TY.hollow;
            if (b === TY.straw || b === TY.thatch || b === TY.seeding) b = TY.grazed;
          }
        }
      }
      if (herbs && kind === K.herb) {
        dens = 0.5;
        hs *= 0.8;
      }
      let bed = 0;
      if (!herbs && chapel && chapel.weedAt) {
        bed = chapel.weedAt(x, z);
        if (bed > 0) {
          a = b = TY.lawn;
          m = 0;
          dry = Math.min(dry, 0.25);
          hs = mix(hs, 0.55, sat(bed * 2));
          dens = mix(dens, 0.5, bed);
        }
      }
      if (real && a !== TY.lawn && (keepDry > 0.3 || (Math.abs(x - 39.5) < 151 && Math.abs(z - 51.16) < 151))) {
        const d4 = Math.hypot(x - 55.96, z - 51.84),
          d2 = Math.hypot(x - 39.5, z - 51.16);
        const low = Math.max(ss(16, 10, d4), ss(30, 22, d2));
        if (keepDry > 0.3) {
          const far = ss(13, 17, d4);
          tone *= mix(1, mix(1.0, 1.33, far), keepDry);
          dry += 0.04 * far * keepDry;
        } else if (held > 0.3 && d2 < 32) tone *= 1 + 0.22 * held;
        if (low > 0) {
          hs = mix(hs, Math.max(0.8, hs * 0.85), low);
          if (low > 0.5 && a === TY.seeding) a = TY.straw;
          if (low > 0.5 && b === TY.seeding) b = TY.grazed;
        }
        const fwd = ((x - 39.5) * 0.762 - (z - 51.16) * 0.648) / Math.max(d2, 1);
        let mid =
          d2 >= 150 || d2 <= 24 || d4 <= 10 || fwd <= 0.6
            ? 0
            : ss(150, 115, d2) * ss(24, 32, d2) * ss(10, 16, d4) * ss(0.6, 0.75, fwd) * (1 - held);
        const t2 = d2 < 45 && x > 54 ? ss(-1, 1, inAny(TALL2, x, z, 91)) : 0;
        mid = Math.max(mid, t2);
        if (mid > 0) {
          const ax4 = (x - 55.96) * 0.99 - (z - 51.84) * 0.138,
            lf4 = -((x - 55.96) * 0.138 + (z - 51.84) * 0.99);
          const strip4 = ax4 > 0 ? ss(24, 17, ax4) * ss(-1, 2, lf4) * ss(1.9, 1.3, lf4 / Math.max(ax4, 1)) : 0;
          mid *= 1 - strip4 * (1 - 0.4 * t2);
        }
        if (mid > 0) {
          const open = r > 0.8 && t2 < 0.5;
          if (!open) {
            const T = t2 > 0.5 ? TY.straw : r < 0.18 ? TY.seeding : r < 0.3 ? TY.hollow : r < 0.38 ? TY.hair : TY.straw;
            if (mid > 0.5) {
              b = T === TY.straw ? (r3 < 0.5 ? TY.seeding : TY.hollow) : TY.straw;
              a = T;
              m = 0.12 + 0.2 * ss(0.25, 0, edge);
            }
            const hh = T === TY.seeding ? 1.4 + 0.5 * r2 : T === TY.straw ? 2.1 + 1.2 * r2 : 1.8 + 0.7 * r2;
            hs = mix(hs, Math.min(hh, mix(9, mix(1.75, 2.3, ss(8, 14, d4)), t2)) * mix(0.8, 1, ss(0, 0.3, edge)), mid);
            tone *= mix(1, 0.9 + 0.2 * ih(r * 991, r2 * 977, 9), mid);
            dry = mix(dry, T === TY.hollow ? 0.44 : T === TY.hair ? 0.55 : 0.62 + 0.14 * r3, mid * 0.85);
            tallK = mid;
          } else hs = mix(hs, Math.max(hs, 1.0) * 1.2, mid);
        }
        if (d4 < 16) {
          const g4 = ss(-0.4, 0.4, inAny(GREEN4, x, z, 92));
          if (g4 > 0) {
            if (g4 > 0.5) {
              b = TY.grazed;
              a = TY.hollow;
              m = 0.08 + 0.3 * (1 - g4);
            } else {
              b = TY.hollow;
              m = g4 * 0.7;
            }
            hs = mix(hs, 1.1, g4);
            dry = mix(dry, 0.24 + 0.06 * r3, g4);
            tone = mix(tone, 0.93, g4);
            tallK *= 1 - g4;
          }
        }
      }
      if (chapel && keepDry < 0.3 && Math.abs(x - chapel.x) < 24 && Math.abs(z - chapel.z) < 24) {
        const [lx, lz] = chapel.toLocal(x, z),
          e = Math.min(lz + chapel.halfD + 12, -chapel.halfD - 2.5 - lz, 10 - Math.abs(lx - 3)) + (r2 - 0.5) * 2;
        const w = ss(-1, 1.5, e);
        if (w > 0) {
          if (w > 0.5) {
            a = r < 0.55 ? TY.seeding : TY.hollow;
            b = a === TY.seeding ? TY.hollow : TY.seeding;
            m = 0.3;
          }
          hs = mix(hs, 1.15, w);
          dry = mix(dry, 0.45 + 0.15 * r3, w);
        }
      }
      const inMeadow = real && x > 70 && x < 135 && z > -25 && z < 55;
      if (inMeadow) closeK = ss(108, 104, x) * ss(84, 88, x) * ss(-6, 0, z) * ss(40, 34, z);
      if (inMeadow)
        for (let sn = 0; sn < STANDS.length; sn++) {
          if (sn === 1 && x > 96 && x < 132 && z > -16 && z < 44) {
            const dc = Math.hypot(x - 112.9, z - 18),
              thin = dc > 14.2 ? 0 : ss(11.5, 6.5, dc + 1.5 * fbm(x / 3, z / 3, 2, 85));
            const laid = ss(114, 110, x) * ss(-6, -3, z) * ss(34, 31, z);
            if (laid < 1) {
              const e = bandAt(x, z),
                w = ss(-0.8, 1.2, e) * (1 - laid);
              if (w > 0) {
                cells2(x, z, c2);
                const q1 = c2[0],
                  qe = c2[1],
                  q2 = c2[2],
                  q3 = c2[3];
                const low = q1 > 0.84;
                const T = low
                  ? q3 < 0.6
                    ? TY.grazed
                    : TY.thatch
                  : q1 < 0.14
                    ? TY.seeding
                    : q1 < 0.2
                      ? TY.hair
                      : q1 < 0.3
                        ? TY.hollow
                        : TY.straw;
                let hh = low ? 0.9 : T === TY.seeding ? 0.95 + 0.3 * q2 : 1.05 + 0.8 * q2;
                hh *= mix(0.75, 1, ss(0, 0.3, qe)) * mix(0.8, 1, ss(0, 2.5, e));
                const dd = T === TY.hollow ? 0.4 : T === TY.hair ? 0.52 : low ? 0.52 : 0.58 + 0.14 * q3;
                if (w > 0.5) {
                  b = T === TY.straw ? (q3 < 0.5 ? TY.grazed : TY.hollow) : TY.straw;
                  a = T;
                  m = 0.08 + 0.25 * ss(0.25, 0, qe);
                  if (thin > 0.4 && q2 < 0.85) {
                    b = a;
                    a = q3 < 0.5 ? TY.fescue : TY.grazed;
                    m = 0.15;
                  }
                } else {
                  b = T;
                  m = Math.max(m, w * 0.7);
                }
                hs = mix(hs, mix(hh, 0.75, thin), w);
                dry = mix(dry, dd, w);
                tone = mix(tone, low ? 0.78 : 0.8 + 0.3 * ih(q2 * 997, q3 * 991, 5), w);
                dens = mix(dens, mix(1, 0.5, thin), w);
              } else if (x > 100 && x < 128 && z > -12 && z < 40) {
                const g = ss(100, 103, x) * (1 - laid);
                if (g > 0.5) {
                  b = a;
                  a = r < 0.6 ? TY.grazed : TY.hollow;
                  m = 0.2;
                }
                hs = mix(hs, 0.85, g);
                tone = mix(tone, 0.8, g);
                dry = mix(dry, 0.48, g * 0.7);
              }
            }
            if (laid > 0) {
              const g = ss(99.5, 102.5, x) * laid;
              if (g > 0) {
                if (g > 0.5) {
                  a = TY.grazed;
                  b = r3 < 0.4 ? TY.hollow : TY.straw;
                  m = 0.12;
                }
                tallK *= 1 - g;
                calm *= 1 - g * 0.5;
                hs = mix(hs, 1.0, g);
                tone = mix(tone, 0.7 + 0.1 * r3, g);
                dry = mix(dry, 0.48 + 0.08 * r2, g);
              }
              massAt(x, z, c2);
              const mi = c2[0],
                e = c2[1];
              const w = ss(-0.35, 0.35, e) * laid;
              if (mi >= 0 && w > 0) {
                const M = MASSES[mi],
                  T = TY[M[0]];
                if (w > 0.5) {
                  b = T === TY.straw ? (M[7] < 0.64 ? TY.hollow : TY.grazed) : TY.straw;
                  a = T;
                  m = 0.06 + 0.3 * (1 - w);
                } else {
                  b = T;
                  m = w * 0.8;
                }
                tallK = mix(tallK, 0.6, w);
                calm *= 1 - w;
                hs = mix(hs, M[6] * mix(0.8, 1.05, ss(0, 1.2, e)), w);
                dry = mix(dry, M[7], w);
                tone = mix(tone, M[8] * mix(0.88, 1.05, ss(0, 1.0, e)), w);
              }
              dens = mix(dens, mix(1, 0.6, thin), laid);
            }
          }
          const P = PRE[sn],
            dx = x - P.sx,
            dz = z - P.sz,
            R = P.R;
          if (Math.abs(dx) > R || Math.abs(dz) > R) continue;
          const rx = P.rx,
            rz = P.rz,
            q = P.q,
            co = P.co,
            si = P.si,
            u = (dx * co + dz * si) / rx,
            v = (-dx * si + dz * co) / rz;
          const e0 = (1 - Math.hypot(u, v)) * Math.min(rx, rz),
            soft = q.soft || (q.rag ? 0.4 : 0.3);
          if (e0 + (q.rag ? 4.5 : 1.6) < -soft) continue;
          let e = e0 + 0.6 * fbm(x / 1.6, z / 1.6, 3, 71) + 0.25 * fbm(x / 0.5, z / 0.5, 1, 72);
          if (q.rag)
            e +=
              0.15 +
              0.6 * fbm(x / 0.9, z / 0.9, 3, 73) * Math.min(1.2, Math.min(rx, rz)) +
              0.35 * fbm(x / 0.35, z / 0.35, 1, 74);
          let w = ss(-soft, soft, e);
          if (w <= 0) continue;
          const T = P.T;
          if (q.w) {
            if (r < q.w) {
              if (w > 0.5) {
                b = T;
                a = T;
                m = 0;
              }
              dry = mix(dry, q.dry + (r3 - 0.5) * 0.12, w);
              hs = mix(hs, q.h * (0.9 + 0.2 * r2), w);
              tone = mix(tone, 0.95 + 0.1 * r2, w);
              tallK *= 1 - w;
              calm = Math.max(calm, w);
            } else hs = mix(hs, hs * 0.7, w);
            continue;
          }
          if (w >= 0.5) {
            if (T !== a) {
              b = a;
              m = (1 - w) * 0.8 + (q.rag ? 0.06 : 0.05);
            } else m = q.rag ? 0.1 : 0.05;
            a = T;
          } else {
            b = T;
            m = w * 0.8;
          }
          calm *= 1 - w * 0.8;
          tallK *= 1 - w;
          hs = mix(hs, (q.h ?? 1) * (0.92 + 0.16 * r2), w);
          dry = mix(dry, q.dry ?? TYPES[T].dry, w);
          tone = mix(tone, q.tone ?? 1, w);
          dens = mix(dens, q.dens ?? 1, w);
        }
      if (trackAt && keepDry < 0.5) {
        const tr = trackAt(x, z);
        if (tr) {
          const t = tr.track,
            half = Math.max(0.3, t.tread / 2),
            vw = Math.max(half + 0.5, t.verge / 2);
          const w = ss(vw + 0.6, vw * 0.6, tr.d + 0.3 * (r2 - 0.5));
          if (w > 0) {
            if (t.mown) hs = mix(hs, 0.6, w);
            else {
              if (a !== TY.lawn && w > 0.5) {
                b = a === TY.grazed ? TY.thatch : a;
                a = TY.grazed;
                m = 0.15;
              }
              hs = mix(hs, 0.75, w);
              dry = mix(dry, Math.min(1, dry + 0.12), w);
              dens *= mix(1, 0.25 + 0.75 * (1 - tr.wear), ss(half + 0.5, half * 0.5, tr.d));
            }
          }
        }
      }
      if (only >= 0) {
        a = b = only;
        m = 0;
        hs = 1;
        dry = TYPES[a].dry;
        tone = 1;
        dens = 1;
      }
      const cq = E.B[o + 3] >> 2;
      let cap = cq ? (cq / 60) * 1.5 : 9;
      if (bed > 0.2) cap = Math.min(cap, 0.07);
      if (TYPES[a].h * hs > cap * 0.9) hs = Math.max(0.55, (cap * 0.9) / TYPES[a].h);
      H[k] = TYPES[a].h * hs;
      S0[o] = a;
      S0[o + 1] = b;
      S0[o + 2] = q8(m);
      S0[o + 3] = q8(dens);
      S2[o] = q8(tallK);
      S2[o + 1] = q8(calm);
      S2[o + 2] = q8(coastK);
      S2[o + 3] = q8(closeK);
      S1[o] = q8(hs / 4);
      S1[o + 1] = q8(dry);
      S1[o + 2] = q8(tone / 2);
      S1[o + 3] = q8(Math.min(cap, 1.2) / 1.2);
    }
  };
  for (let p = 0; p < 16; p++) for (let j = p; j < n; j += 16) row(j);
  if (real && only < 0) return aerialStands(E, { S0, S1, S2, H });
  return { S0, S1, S2, H };
}
