//
//
import { CROWN } from './flint-crown-knobs.js';
const u8 = (v) => (v >= 255 ? 255 : (v + 0.5) | 0),
  mix = (a, b, t) => a + (b - a) * t;
const undelta = (A, ch, len) => {
  const O = Uint8Array.from(A);
  for (let c = 0; c < ch; c++) for (let i = c * len + 1, e = (c + 1) * len; i < e; i++) O[i] = O[i] + O[i - 1];
  return O;
};

export function crownOpen(job) {
  const C = job.Z && job.Z.crown;
  if (!C || C.v !== 3 || C.nv !== job.M.nv || C.n !== job.S.n) return;
  job.crown = { C, L: null };
  const T = CROWN.texels,
    far = new Float32Array(job.S.charts.length),
    al = job.o.allot && Uint8Array.from(job.o.allot);
  for (const ch of job.S.charts) {
    const f = C.CS[ch.id];
    if (f & 8) {
      if (f & 2) far[ch.id] = T.hidden;
    } else if (f & 4 && al) al[ch.id * 2] = Math.min(al[ch.id * 2], Math.round((f & 1 ? T.ground : T.far) * 50));
  }
  job.o.crownFar = far;
  if (al) job.o.allot = al;
}

//
function multipliers(C) {
  const K = CROWN.light,
    n = C.n,
    D = undelta(C.L, 6, n),
    E = undelta(C.E, 1, n),
    M = new Float32Array(n);
  let s0 = 0,
    w0 = 0,
    s1 = 0,
    w1 = 0;
  for (let i = 0; i < n; i++) {
    const occ = Math.pow(D[i] / 255, K.ao / 0.6),
      form = mix(1, 0.6 + (0.8 * D[n + i]) / 255, K.form);
    const e = (1 + (D[2 * n + i] / 127.5 - 1) * K.edge * 0.6) * (1 + (D[4 * n + i] / 127.5 - 1) * K.tone),
      sh = D[3 * n + i] / 255,
      w = D[5 * n + i] / 255;
    const m = mix(mix(1, occ, 0.5), occ * form, sh) * e;
    M[i] = m;
    s0 += m * (1 - sh) * w;
    w0 += (1 - sh) * w;
    s1 += m * sh * w;
    w1 += sh * w;
  }
  const g0 = (K.gain * w0) / (s0 || 1),
    g1 = (K.gainShade * w1) / (s1 || 1);
  for (let i = 0; i < n; i++) {
    const m = Math.max(K.lo, Math.min(K.hi, M[i] * mix(g0, g1, D[3 * n + i] / 255)));
    M[i] = mix(1, m, Math.min(1, ((K.on * D[5 * n + i]) / 255) * mix(K.near, K.far, E[i] / 255)));
  }
  return M;
}

//
export function crownApply(g, job) {
  const R = job.crown;
  if (!R) return;
  if (CROWN.light.on) R.L = multipliers(R.C);
  const { C, L } = R;
  if (!L) return;
  const { S, K } = g,
    at = K.atlas,
    W = at.w,
    col = at.col,
    UV = K.uv;
  const SQ = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);
  for (const ch of S.charts) {
    if (!(C.CS[ch.id] & 2)) continue;
    const w = ch.w,
      h = ch.h,
      G = new Float32Array(w * h);
    const tri = (a, b, c) => {
      const ax = UV[a * 2] * W - 0.5 - ch.x,
        ay = UV[a * 2 + 1] * at.h - 0.5 - ch.y,
        bx = UV[b * 2] * W - 0.5 - ch.x,
        by = UV[b * 2 + 1] * at.h - 0.5 - ch.y,
        cx = UV[c * 2] * W - 0.5 - ch.x,
        cy = UV[c * 2 + 1] * at.h - 0.5 - ch.y;
      const la = L[a],
        lb = L[b],
        lc = L[c];
      for (let k = 0; k < 3; k++) {
        const px = Math.round(k === 0 ? ax : k === 1 ? bx : cx),
          py = Math.round(k === 0 ? ay : k === 1 ? by : cy);
        if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const t = py * w + px;
        if (!G[t]) G[t] = k === 0 ? la : k === 1 ? lb : lc;
      }
      const ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(ar) < 1e-8) return;
      const ia = 1 / ar;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
        x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))),
        y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))),
        y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const w1 = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) * ia,
            w2 = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) * ia,
            w0 = 1 - w1 - w2;
          if (w0 < -0.03 || w1 < -0.03 || w2 < -0.03) continue;
          G[y * w + x] = la * w0 + lb * w1 + lc * w2;
        }
    };
    for (const q of ch.quads) {
      const a = S.out[q * 4],
        b = S.out[q * 4 + 1],
        c = S.out[q * 4 + 2],
        d = S.out[q * 4 + 3];
      tri(a, b, c);
      tri(a, c, d);
    }
    //
    for (let y = 0; y < h; y++) {
      let l = 0;
      for (let x = 0, r = 0; x < w; x++) {
        const t = y * w + x;
        if (G[t]) {
          l = G[t];
          r = 3;
        } else if (r-- > 0) G[t] = l;
      }
      l = 0;
      for (let x = w - 1, r = 0; x >= 0; x--) {
        const t = y * w + x;
        if (G[t]) {
          l = G[t];
          r = 3;
        } else if (r-- > 0) G[t] = l;
      }
    }
    for (let x = 0; x < w; x++) {
      let l = 0;
      for (let y = 0, r = 0; y < h; y++) {
        const t = y * w + x;
        if (G[t]) {
          l = G[t];
          r = 3;
        } else if (r-- > 0) G[t] = l;
      }
      l = 0;
      for (let y = h - 1, r = 0; y >= 0; y--) {
        const t = y * w + x;
        if (G[t]) {
          l = G[t];
          r = 3;
        } else if (r-- > 0) G[t] = l;
      }
    }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const m = G[y * w + x];
        if (!m) continue;
        const o = ((ch.y + y) * W + ch.x + x) * 4;
        col[o] = u8(Math.sqrt(SQ[col[o]] * m) * 255);
        col[o + 1] = u8(Math.sqrt(SQ[col[o + 1]] * m) * 255);
        col[o + 2] = u8(Math.sqrt(SQ[col[o + 2]] * m) * 255);
      }
  }
  for (let i = 0; i < S.n; i++) {
    const q = (Math.min(at.h - 1, (UV[i * 2 + 1] * at.h) | 0) * W + Math.min(W - 1, (UV[i * 2] * W) | 0)) * 4;
    g.A.col[i * 4] = col[q];
    g.A.col[i * 4 + 1] = col[q + 1];
    g.A.col[i * 4 + 2] = col[q + 2];
  }
}

export function crownFinish(set, g, job) {
  if (!job.crown) return set;
  set.crown = 1;
  set.look = { ...set.look, ...CROWN.look };
  set.skyLight = { ...set.skyLight, ...CROWN.sky };
  return set;
}
