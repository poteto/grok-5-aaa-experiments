import { TILE, FW, bez, profile, widthOf, matOf, LT, M_HEAD, M_BRONZE, M_CULM, isHeadMat } from './swardfmt.js';
import { MATS, ageOf, visOf } from './optics.js';
import { sat, clamp, rng } from './noise.js';

export const KC = 128,
  KV = 3;
const s8 = (w) => ((w << 24) >> 24) / 127,
  u8 = (w) => (w & 255) / 255,
  q8 = (v) => (sat(v) * 255 + 0.5) | 0;
const along = (a, b, c, t) =>
  t < LT[1] ? a + (b - a) * sat((t - LT[0]) / (LT[1] - LT[0])) : b + (c - b) * sat((t - LT[1]) / (LT[2] - LT[1]));

export const cardSize = (T) => {
  if (T.meadow) {
    const h = T.h * 1.6;
    return [clamp(h * 1.6, 0.4, 0.9), h];
  }
  const h = clamp(Math.max(T.h * 1.7, T.top * 0.62), 0.14, T.top * 1.1);
  return [clamp(h * 1.5, 0.36, 0.8), h];
};

export function buildCards(types) {
  const out = [];
  types.forEach((T, ti) => {
    const [cw, ch] = cardSize(T),
      { W, P, n } = T;
    const G = 16,
      gs = TILE / G,
      bk = Array.from({ length: G * G }, () => []);
    for (let i = 0; i < n; i++)
      bk[Math.min(G - 1, (P[i * 12 + 2] / gs) | 0) * G + Math.min(G - 1, (P[i * 12] / gs) | 0)].push(i);
    for (let v = 0; v < KV; v++) {
      const R = rng(ti * 17 + v * 5 + 3),
        N = KC * KC,
        Z = new Float32Array(N).fill(-9),
        ID = new Int32Array(N).fill(-1),
        TT = new Float32Array(N),
        COV = new Float32Array(N),
        LK = new Float32Array(N),
        LA = new Float32Array(N);
      const A = [0, 0, 0],
        B = [0, 0, 0];
      const nl = 18,
        lean0 = (R() - 0.5) * 0.4,
        per = 60;
      for (let l = 0; l < nl; l++) {
        const cell = bk[(R() * G * G) | 0];
        if (!cell.length) continue;
        const o = R() * 2 - 1,
          back = l / nl,
          an = R() * 6.283,
          ca = Math.cos(an),
          sa = Math.sin(an);
        const M = T.meadow ? 1 : 0;
        const dome = Math.sqrt(Math.max(0.2, 1 - o * o * (M ? 0.5 : 0.85)));
        const k = dome * (M ? 0.8 + 0.25 * R() : 0.7 + 0.35 * R()) * (1 - 0.15 * back);
        const sh = lean0 + o * (M ? 0.2 : 0.45) + (R() - 0.5) * (M ? 0.35 : 0.5),
          lt = M ? 0.88 + 0.24 * R() : 0.8 + 0.4 * R(),
          la = (R() - 0.5) * (M ? 0.1 : 0.14),
          lk = 0.7 + 0.5 * back;
        const X0 = o * cw * (M ? 0.36 : 0.3),
          lift = (1 - back) * ch * 0.1 + o * o * ch * (M ? 0.04 : 0.08);
        const c0 = cell[0] * 12,
          mx = (Math.floor(P[c0] / gs) + 0.5) * gs,
          mz = (Math.floor(P[c0 + 2] / gs) + 0.5) * gs;
        const stems = R() < 0.4;
        for (let j = 0; j < cell.length; j++) {
          const i = cell[j],
            q0 = i * 12;
          const mat = matOf(W, i * FW),
            w = widthOf(W, i * FW),
            head = isHeadMat(mat),
            stem = head || mat === M_CULM;
          if (stem ? !stems : j >= per) continue;
          const dx = P[q0] - mx,
            dz = P[q0 + 2] - mz,
            rx = X0 + (dx * ca + dz * sa) * 0.8,
            rz = back + (dz * ca - dx * sa);
          const kk = stem ? k * 0.85 : k * (0.85 + 0.35 * R()),
            js = stem ? sh * 0.6 : sh + (R() - 0.5) * 0.3;
          const proj = (t, Q) => {
            bez(P, q0, t, Q);
            const ex = Q[0] - P[q0],
              ez = Q[2] - P[q0 + 2],
              y = Math.max(0, Q[1]) * kk;
            const X = rx + (ex * ca + ez * sa) + y * js * (stem ? 0.8 : 0.4 + 0.6 * t);
            Q[0] = (X / cw + 0.5) * KC;
            Q[1] = KC - 2 - ((y + lift) / ch) * (KC - 6);
          };
          proj(0, A);
          const ns = 5;
          for (let s = 1; s <= ns; s++) {
            const t = (s - 0.5) / ns;
            proj(s / ns, B);
            const r = clamp(((w * profile(mat, t)) / cw) * KC * (head ? 0.7 : 1.6), 0.5, 1.6),
              st = Math.max(1, Math.ceil(Math.max(Math.abs(B[0] - A[0]), Math.abs(B[1] - A[1]))));
            for (let q = 0; q < st; q++) {
              const f = q / st,
                X = A[0] + (B[0] - A[0]) * f,
                y = (A[1] + (B[1] - A[1]) * f) | 0;
              if (y < 2 || y > KC - 2) continue;
              const x0 = Math.max(2, Math.floor(X - r + 0.5)),
                x1 = Math.min(KC - 3, Math.max(x0, Math.floor(X + r - 0.5)));
              for (let x = x0; x <= x1; x++) {
                const e = y * KC + x;
                COV[e] = Math.min(1, COV[e] + 0.8 * (stem ? 1 : sat(0.3 + t * 4)));
                if (rz > Z[e]) {
                  Z[e] = rz;
                  ID[e] = i;
                  TT[e] = t;
                  LK[e] = lt * lk;
                  LA[e] = la;
                }
              }
            }
            A[0] = B[0];
            A[1] = B[1];
          }
        }
      }
      const img = new Uint8Array(N * 4),
        tone = new Float32Array(N),
        sky = new Float32Array(N),
        age = new Float32Array(N),
        wt = new Float32Array(N);
      let ma = 0,
        ws = 0;
      for (let e = 0; e < N; e++) {
        const i = ID[e];
        img[e * 4] = img[e * 4 + 2] = 102;
        img[e * 4 + 1] = 128;
        if (i < 0) continue;
        const o = i * FW,
          t = TT[e],
          mat = matOf(W, o),
          up = 1 - ((e / KC) | 0) / KC,
          x = e % KC;
        age[e] = ageOf(mat, T.dry, s8(W[o + 5]) * 0.8, t, u8(W[o + 6])) - T.dry + LA[e];
        tone[e] = u8(W[o + 5] >>> 8) * 2 * MATS[mat].c[1] * LK[e];
        sky[e] = along(u8(W[o + 6] >>> 16), u8(W[o + 6] >>> 24), u8(W[o + 7]), t) * tone[e];
        wt[e] = 0.2 + up * 1.6;
        ma += age[e] * wt[e];
        ws += wt[e];
        img[e * 4 + 3] = q8(COV[e] * sat(Math.min(x, KC - 1 - x, (e / KC) | 0) / 8 - 0.2));
      }
      ma /= ws || 1;
      for (let e = 0; e < N; e++) if (ID[e] >= 0) img[e * 4 + 1] = q8(0.5 + (age[e] - ma) / 1.6);
      out.push({ T, ID, TT, tone, sky, wt, img });
    }
  });
  return out;
}

export function lightCards(cards) {
  for (const c of cards) {
    const { T, ID, TT, tone, sky, wt, img } = c,
      N = KC * KC,
      L = new Float32Array(N);
    let ml = 0,
      ms = 0,
      ws = 0;
    for (let e = 0; e < N; e++) {
      const i = ID[e];
      if (i < 0) continue;
      L[e] = (visOf(along(T.tau[i * 3], T.tau[i * 3 + 1], T.tau[i * 3 + 2], TT[e])) * T.form[i] + 0.2) * tone[e];
      ml += L[e] * wt[e];
      ms += sky[e] * wt[e];
      ws += wt[e];
    }
    ml /= ws || 1;
    ms /= ws || 1;
    for (let e = 0; e < N; e++)
      if (ID[e] >= 0) {
        img[e * 4] = q8(L[e] / ml / 2.5);
        img[e * 4 + 2] = q8(sky[e] / ms / 2.5);
      }
  }
}

export function cardTexture(dev, cards) {
  return dev.createTexture({ size: [KC, KC, cards.length], format: 'rgba8unorm', mipLevelCount: 6, usage: 6 });
}
export function writeCards(dev, tex, cards) {
  cards.forEach((c, l) => {
    let cur = c.img,
      s = KC;
    for (let m = 0; m < 6; m++) {
      dev.queue.writeTexture({ texture: tex, mipLevel: m, origin: [0, 0, l] }, cur, { bytesPerRow: s * 4 }, [s, s, 1]);
      const h = s >> 1,
        nx = new Uint8Array(h * h * 4);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < h; x++) {
          const o = (y * 2 * s + x * 2) * 4,
            q = [o, o + 4, o + s * 4, o + s * 4 + 4],
            e = (y * h + x) * 4;
          let a = 4;
          for (const i of q) a += cur[i + 3];
          for (let ch = 0; ch < 3; ch++) {
            let v = 0;
            for (const i of q) v += cur[i + ch] * (cur[i + 3] + 1);
            v /= a;
            nx[e + ch] = ch === 1 ? v : clamp(102 + (v - 102) * 1.12, 0, 255);
          }
          nx[e + 3] = Math.min(255, ((a - 4) / 4) * 1.12);
        }
      cur = nx;
      s = h;
    }
  });
}
