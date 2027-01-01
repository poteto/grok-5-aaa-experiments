//
//
import { rand, clamp, sat } from './ledge/kit.js';

export const GN = 512;

//
function octave(A, R, n, amp, mode = 0) {
  const L = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) L[i] = R() * 2 - 1;
  const s = n / GN,
    I0 = new Int32Array(GN),
    I1 = new Int32Array(GN),
    F = new Float32Array(GN);
  for (let i = 0; i < GN; i++) {
    const f = i * s,
      a = f | 0,
      t = f - a;
    I0[i] = a;
    I1[i] = (a + 1) % n;
    F[i] = mode === 2 ? t : t * t * (3 - 2 * t);
  }
  for (let j = 0; j < GN; j++) {
    const r0 = I0[j] * n,
      r1 = I1[j] * n,
      v = F[j],
      o = j * GN;
    for (let i = 0; i < GN; i++) {
      const a = I0[i],
        b = I1[i],
        u = F[i],
        p = L[r0 + a] + (L[r0 + b] - L[r0 + a]) * u,
        q = L[r1 + a] + (L[r1 + b] - L[r1 + a]) * u;
      const x = p + (q - p) * v;
      A[o + i] += amp * (mode === 1 ? 0.4 - Math.abs(x) : x);
    }
  }
}

function boxBlur(A, r) {
  const T = new Float32Array(A.length),
    O = new Float32Array(A.length),
    m = GN - 1,
    w = 1 / (2 * r + 1);
  for (let j = 0; j < GN; j++) {
    const o = j * GN;
    let s = 0;
    for (let i = -r; i <= r; i++) s += A[o + (i & m)];
    for (let i = 0; i < GN; i++) {
      T[o + i] = s * w;
      s += A[o + ((i + r + 1) & m)] - A[o + ((i - r) & m)];
    }
  }
  for (let i = 0; i < GN; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += T[(j & m) * GN + i];
    for (let j = 0; j < GN; j++) {
      O[j * GN + i] = s * w;
      s += T[((j + r + 1) & m) * GN + i] - T[((j - r) & m) * GN + i];
    }
  }
  return O;
}

export function grainTile(seed = 77) {
  const R = rand(seed),
    N = GN * GN,
    m = GN - 1,
    H = new Float32Array(N),
    T = new Float32Array(N),
    C = new Float32Array(N);
  octave(H, R, 8, 1.0);
  octave(H, R, 16, 0.8, 1);
  octave(H, R, 32, 0.6, 1);
  octave(H, R, 64, 0.4, 2);
  octave(H, R, 128, 0.25, 2);
  octave(T, R, 8, 0.5);
  octave(T, R, 32, 0.6);
  octave(T, R, 128, 0.4, 2);
  //
  const base = Float32Array.from(H);
  const chip = (r, amp, tone) => {
    const cx = (R() * GN) | 0,
      cy = (R() * GN) | 0,
      an = R() * 6.283,
      ca = Math.cos(an) / r,
      sa = Math.sin(an) / r,
      el = 1 / (0.55 + 0.45 * R());
    const tx = ((R() - 0.5) * 2.4 * amp) / r,
      ty = ((R() - 0.5) * 2.4 * amp) / r,
      h0 = base[cy * GN + cx] + amp * (R() - 0.3);
    const tn = (R() - 0.5) * tone,
      e = Math.ceil(r),
      sk = (R() - 0.5) * 0.8;
    for (let j = -e; j <= e; j++) {
      const row = ((cy + j) & m) * GN;
      for (let i = -e; i <= e; i++) {
        const a = i * ca + j * sa,
          b = (j * ca - i * sa) * el + sk * a,
          d = a * a + b * b + 0.5 * Math.abs(a * b) * 2;
        if (d > 1.2) continue;
        const k = row + ((cx + i) & m),
          f = H[k] - base[k];
        //
        if (d + 0.35 * (base[k] - h0) + 0.4 * f > 0.8) continue;
        H[k] = h0 + tx * i + ty * j + 0.3 * f - 0.25 * amp * d;
        C[k] = tn;
      }
    }
  };
  for (let c = 0; c < 200; c++) chip(16 + 22 * R(), 1.8, 0.9);
  base.set(H);
  for (let c = 0; c < 800; c++) chip(7 + 9 * R(), 1.0, 0.8);
  base.set(H);
  for (let c = 0; c < 2500; c++) chip(3 + 4 * R(), 0.5, 0.9);
  //
  for (let c = 0; c < 6000; c++) {
    const cx = (R() * GN) | 0,
      cy = (R() * GN) | 0,
      r = 1 + ((R() * R() * 3) | 0),
      q = R();
    const tn = q < 0.22 ? -1.3 : q > 0.8 ? 1.0 : (R() - 0.5) * 0.8,
      dh = q < 0.3 ? -0.5 : 0.3;
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        if (i * i + j * j > r * r + 0.5) continue;
        const k = ((cy + j) & m) * GN + ((cx + i) & m);
        C[k] += tn * 0.5;
        H[k] += dh * 0.5;
      }
  }
  //
  const K = new Float32Array(N);
  for (let c = 0; c < 30; c++) {
    let x = R() * GN,
      y = R() * GN,
      a = R() < 0.6 ? 1.4 + (R() - 0.5) * 1.2 : (R() - 0.5) * 0.8;
    const a0 = a,
      len = 30 + 70 * R(),
      w = 1;
    for (let s = 0; s < len; s++) {
      a += (a0 - a) * 0.08 + (R() - 0.5) * 0.12;
      if (R() < 0.06) a += (R() - 0.5) * 0.9;
      x += Math.cos(a);
      y += Math.sin(a);
      const e = Math.sin((Math.PI * s) / len);
      for (let j = -w; j <= w; j++)
        for (let i = -w; i <= w; i++) {
          const k = ((Math.round(y) + j) & m) * GN + ((Math.round(x) + i) & m),
            v = e * (1 - (Math.abs(i) + Math.abs(j)) * 0.4);
          if (v > K[k]) K[k] = v;
        }
    }
  }
  for (let k = 0; k < N; k++) H[k] -= 1.6 * K[k];
  const S = boxBlur(H, 1);
  for (let k = 0; k < N; k++) H[k] = 0.7 * H[k] + 0.3 * S[k];
  const B1 = boxBlur(H, 5),
    B2 = boxBlur(H, 16);
  //
  let mu = 0,
    sd = 0;
  for (let k = 0; k < N; k++) {
    T[k] += C[k] - 0.8 * K[k] + 0.35 * (H[k] - B2[k]);
    mu += T[k];
  }
  mu /= N;
  for (let k = 0; k < N; k++) sd += (T[k] - mu) * (T[k] - mu);
  sd = Math.sqrt(sd / N) || 1;
  const A = new Uint32Array(N),
    b8 = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);
  for (let j = 0; j < GN; j++)
    for (let i = 0; i < GN; i++) {
      const k = j * GN + i,
        su = (H[j * GN + ((i + 1) & m)] - H[j * GN + ((i - 1) & m)]) * 0.5,
        sv = (H[((j + 1) & m) * GN + i] - H[((j - 1) & m) * GN + i]) * 0.5;
      const cav = sat(0.78 + 0.5 * (H[k] - B1[k]) + 0.15 * (H[k] - B2[k]) - 0.3 * K[k]);
      A[k] =
        b8(0.5 + clamp(su * 2.2, -1.5, 1.5) / 3) |
        (b8(0.5 + clamp(sv * 2.2, -1.5, 1.5) / 3) << 8) |
        (b8(0.5 + ((T[k] - mu) / sd) * 0.14) << 16) |
        (b8(cav) << 24);
    }
  const L = [A];
  for (let n = GN >> 1; n >= 4; n >>= 1) {
    const s = L[L.length - 1],
      o = new Uint32Array(n * n),
      w = n * 2;
    for (let j = 0, k = 0; j < n; j++)
      for (let i = 0, b = j * 2 * w; i < n; i++, k++, b += 2) {
        const a = s[b],
          c = s[b + 1],
          d = s[b + w],
          e = s[b + w + 1];
        o[k] =
          ((((a & 0xff00ff) + (c & 0xff00ff) + (d & 0xff00ff) + (e & 0xff00ff) + 0x20002) >>> 2) & 0xff00ff) |
          (((((a >>> 8) & 0xff00ff) +
            ((c >>> 8) & 0xff00ff) +
            ((d >>> 8) & 0xff00ff) +
            ((e >>> 8) & 0xff00ff) +
            0x20002) >>>
            2) &
            0xff00ff);
      }
    L.push(o);
  }
  return L;
}
