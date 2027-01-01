import { rng, clamp, sat } from './noise.js';
export const TN = 512;
export const FIELD = 24;
const N = TN,
  M = N - 1,
  SH = 9;

function pnoise(R, base, oct, aniso = 1, gain = 0.5) {
  const T = new Float32Array(N * N);
  let amp = 1;
  for (let o = 0; o < oct; o++) {
    const P = Math.min(N, base << o),
      Q = Math.min(N, (base * aniso) << o),
      L = new Float32Array(P * Q);
    for (let i = 0; i < P * Q; i++) L[i] = R();
    const X0 = new Int32Array(P + 1).fill(N),
      U = new Float64Array(N);
    for (let x = N - 1; x >= 0; x--) {
      const fx = (x / N) * P,
        i = fx | 0;
      let u = fx - i;
      u = u * u * (3 - 2 * u);
      X0[i] = x;
      U[x] = u;
    }
    for (let i = P - 1; i >= 0; i--) if (X0[i] > X0[i + 1]) X0[i] = X0[i + 1];
    for (let y = 0; y < N; y++) {
      const fy = (y / N) * Q,
        j = fy | 0,
        j1 = (j + 1) % Q;
      let v = fy - j;
      v = v * v * (3 - 2 * v);
      for (let i = 0; i < P; i++) {
        const i1 = (i + 1) % P;
        const a = L[j * P + i],
          b = L[j * P + i1],
          c = L[j1 * P + i],
          d = L[j1 * P + i1],
          ba = b - a,
          ca = c - a,
          dd = a - b - c + d;
        for (let x = X0[i], e = X0[i + 1]; x < e; x++) {
          const u = U[x];
          T[y * N + x] += amp * (a + ba * u + (ca + dd * u) * v);
        }
      }
    }
    amp *= gain;
  }
  let lo = 1e9,
    hi = -1e9;
  for (let i = 0; i < T.length; i++) {
    const v = T[i];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (let i = 0; i < T.length; i++) T[i] = (T[i] - lo) / (hi - lo);
  return T;
}

function equalise(T) {
  const B = 4096,
    h = new Float32Array(B + 1);
  for (let i = 0; i < T.length; i++) h[(T[i] * (B - 1)) | 0]++;
  let acc = 0;
  const c = new Float32Array(B + 1);
  for (let i = 0; i < B; i++) {
    c[i] = (acc + h[i] / 2) / T.length;
    acc += h[i];
  }
  const O = new Float32Array(T.length);
  for (let i = 0; i < T.length; i++) O[i] = c[clamp((T[i] * (B - 1)) | 0, 0, B - 1)];
  return O;
}
function tblur(T, r) {
  const A = new Float32Array(N * N),
    O = new Float32Array(N * N),
    w = 1 / (2 * r + 1);
  for (let y = 0; y < N; y++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += T[(y << SH) | (i & M)];
    for (let x = 0; x < N; x++) {
      A[(y << SH) | x] = s * w;
      s += T[(y << SH) | ((x + r + 1) & M)] - T[(y << SH) | ((x - r) & M)];
    }
  }
  const S = new Float64Array(N);
  for (let i = -r; i <= r; i++) {
    const o = (i & M) << SH;
    for (let x = 0; x < N; x++) S[x] += A[o | x];
  }
  for (let y = 0; y < N; y++) {
    const o = y << SH,
      p = ((y + r + 1) & M) << SH,
      q = ((y - r) & M) << SH;
    for (let x = 0; x < N; x++) {
      const s = S[x];
      O[o | x] = s * w;
      S[x] = s + (A[p | x] - A[q | x]);
    }
  }
  return O;
}

const LOBES = new Float64Array(260);
function stampClump(FH, FT, FD, FW, f4, n4, cx, cy, E, ra, rad, ca, sa, lob, ph, ph2, top, tt, dd) {
  const slack = (0.22 * lob + 0.14 * (lob + 4)) / 80 + 0.001;
  for (let i = 0; i < 260; i++) {
    const an = (i + 0.5) / 40 - 3.2;
    LOBES[i] = 0.22 * Math.sin(an * lob + ph) + 0.14 * Math.sin(an * (lob + 4) + ph2) + slack;
  }
  for (let v = -E; v <= E; v++)
    for (let u = -E; u <= E; u++) {
      const p = (u * ca + v * sa) / ra,
        q = (v * ca - u * sa) / rad;
      let r2 = p * p + q * q;
      if (r2 >= 1.9) continue;
      const k = (((cy + v) & M) << SH) | ((cx + u) & M),
        nz = 0.7 * (f4[k] - 0.5);
      const most = 1.37 + nz;
      if (r2 > most * most) continue;
      const an = Math.atan2(q, p);
      const lim = 1 + LOBES[((an + 3.2) * 40) | 0] + nz;
      if (r2 > lim * lim) continue;
      const edge = 1 + 0.22 * Math.sin(an * lob + ph) + 0.14 * Math.sin(an * (lob + 4) + ph2) + nz;
      r2 /= edge * edge;
      if (r2 >= 1) continue;
      const w = 1 - r2,
        g = 0.85 + 0.3 * n4[k];
      if (top * g * 1.001 > FH[k]) {
        const h = top * Math.pow(w, 0.6) * g;
        if (h > FH[k]) FH[k] = h;
      }
      const ww = w * top;
      FW[k] += ww;
      FT[k] += tt * ww;
      FD[k] += dd * ww;
    }
}

export function stampTiles(seed = 3) {
  const R = rng(seed * 101 + 7);
  const n3 = pnoise(R, 16, 4),
    n4 = pnoise(R, 32, 3);
  const m1 = pnoise(R, 4, 6, 2, 0.55),
    m2 = pnoise(R, 8, 5, 1, 0.55),
    wx = pnoise(R, 4, 3),
    wy = pnoise(R, 4, 3);
  const warped = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const k = y * N + x,
        u = ((x + (wx[k] - 0.5) * 90) | 0) & M,
        v = ((y + (wy[k] - 0.5) * 60) | 0) & M;
      warped[k] = m1[v * N + u] * 0.8 + m2[k] * 0.2;
    }
  const e1 = equalise(warped),
    e2 = equalise(m2);
  const D = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    D[k * 4] = 255 * e1[k];
    D[k * 4 + 1] = 255 * e2[k];
    D[k * 4 + 2] = 255 * n3[k];
    D[k * 4 + 3] = 255 * n4[k];
  }
  const tx = FIELD / N,
    FH = new Float32Array(N * N),
    FT = new Float32Array(N * N),
    FD = new Float32Array(N * N),
    FW = new Float32Array(N * N);
  const f1 = pnoise(R, 6, 4),
    f2 = pnoise(R, 8, 4),
    f3 = pnoise(R, 10, 4, 1, 0.6),
    f4 = pnoise(R, 48, 3),
    f5 = pnoise(R, 20, 3);
  for (let k = 0; k < N * N; k++) {
    FH[k] = 0.12 * f1[k] + 0.1 * f4[k] + 0.08 * f5[k];
    FW[k] = 0.15;
    FT[k] = 0.15 * f2[k];
    FD[k] = 0.15 * f3[k];
  }
  const nCl = Math.round(FIELD * FIELD * 2.2);
  for (let i = 0; i < nCl; i++) {
    const cx = (R() * N) | 0,
      cy = (R() * N) | 0,
      k0 = cy * N + cx;
    if (R() > 0.35 + 1.3 * f1[k0]) continue;
    const rad = (0.25 + 0.45 * R()) / tx,
      top = (0.45 + 0.55 * R()) * (0.65 + 0.7 * f1[k0]);
    const tt = R(),
      dd = clamp(0.5 + (f3[k0] - 0.5) * 1.6 + (R() - 0.5) * 0.55 + (top - 0.7) * 0.3, 0, 1);
    const el = 1.1 + 1.1 * R(),
      a = (f1[k0] - 0.5) * 6 + (R() - 0.5) * 1.8,
      ca = Math.cos(a),
      sa = Math.sin(a),
      E = Math.ceil(rad * el * 1.4);
    const ph = R() * 6.28,
      ph2 = R() * 6.28,
      lob = 3 + ((R() * 4) | 0);
    stampClump(FH, FT, FD, FW, f4, n4, cx, cy, E, rad * el, rad, ca, sa, lob, ph, ph2, top, tt, dd);
  }
  for (let k = 0; k < N * N; k++) {
    FT[k] = (0.65 * FT[k]) / FW[k] + 0.35 * f2[k];
    FD[k] = (0.6 * FD[k]) / FW[k] + 0.4 * f3[k] + 0.08 * (f4[k] - 0.5);
  }
  const norm = (T) => {
    let lo = 1e9,
      hi = -1e9;
    for (let i = 0; i < T.length; i++) {
      const v = T[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const O = new Float32Array(T.length);
    for (let i = 0; i < T.length; i++) O[i] = (T[i] - lo) / (hi - lo);
    return O;
  };
  const HS = equalise(norm(tblur(FH, 1))),
    TS = equalise(norm(tblur(FT, 2))),
    DS = equalise(norm(tblur(FD, 2)));
  const FS = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    FS[k * 4] = 255 * HS[k];
    FS[k * 4 + 2] = 255 * TS[k];
    FS[k * 4 + 3] = 255 * DS[k];
  }
  return {
    relight(sun) {
      const hl = Math.hypot(sun[0], sun[2]) || 1,
        sx = sun[0] / hl,
        sz = sun[2] / hl,
        rise = Math.min(sun[1] / hl, 1.5);
      const scale = 0.7,
        rs = Math.min(rise, 1.3) * 0.6;
      const steps = [1, 2, 3, 4, 6, 8, 10, 13, 16, 20, 25],
        OX = steps.map((q) => Math.round(sx * q)),
        OY = steps.map((q) => Math.round(sz * q)),
        OR = steps.map((q) => (q * tx * rs) / scale);
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const k = y * N + x;
          let c = HS[k] * 0.55;
          for (let q = 0; q < 11; q++) {
            const v = HS[(((y + OY[q]) & M) << SH) | ((x + OX[q]) & M)] - OR[q];
            if (v > c) c = v;
          }
          FS[k * 4 + 1] = 255 * sat(c);
        }
      return [D, FS];
    },
  };
}

export function mipTexture(dev, layers, n = N) {
  const levels = Math.log2(n) + 1,
    tex = dev.createTexture({ size: [n, n, layers.length], format: 'rgba8unorm', mipLevelCount: levels, usage: 6 });
  writeMips(dev, tex, layers, n);
  return tex;
}
export function writeMips(dev, tex, layers, n = N, skip = -1) {
  const levels = Math.log2(n) + 1;
  layers.forEach((cur, L) => {
    if (typeof skip === 'function' ? skip(L) : L === skip) return;
    for (let l = 0, s = n; l < levels; l++, s >>= 1) {
      dev.queue.writeTexture({ texture: tex, mipLevel: l, origin: [0, 0, L] }, cur, { bytesPerRow: s * 4 }, [s, s, 1]);
      if (s === 1) break;
      const h = s >> 1,
        nx = new Uint8Array(h * h * 4),
        w = s * 4;
      for (let y = 0; y < h; y++)
        for (let x = 0, o = y * 2 * w, q = y * h * 4; x < h; x++, o += 8, q += 4)
          for (let c = o, e = q; e < q + 4; c++, e++)
            nx[e] = (cur[c] + cur[c + 4] + cur[c + w] + cur[c + w + 4] + 2) >> 2;
      cur = nx;
    }
  });
}
