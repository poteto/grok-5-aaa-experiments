//
//
import { clamp, sat, ss, blur, smooth1, vnoise, toHalf } from './util.js';

export const f32 = (a, fn) => {
  if (!fn) return new Float32Array(a);
  const o = new Float32Array(a.length);
  for (let i = 0; i < o.length; i++) o[i] = fn(a[i], i);
  return o;
};
//
export const spanK = (Q, s) => (Q.K.force ?? 1) * ss(-230, -190, s) * (1 - ss(90, 130, s));
//
const near = (C, Q, wet) => {
  const { NX, dx } = C,
    k0 = Q.j0 * NX,
    k1 = (Q.j1 + 1) * NX,
    w = wet.subarray(k0, k1),
    c = (m) => Math.max(1, Math.round(m / dx));
  return (A, x, z, p = 1) => {
    blur(A.subarray(k0, k1), NX, (k1 - k0) / NX, c(x), c(z), w, p);
    return A;
  };
};

//
export function drift(C, Q, wet, src, life, spread = 0) {
  const { NX, dx } = C,
    o = new Float32Array(src.length),
    sl = Q.sl,
    one = typeof life === 'number',
    f1 = one ? Math.exp(-dx / life) : 0;
  for (let j = Math.max(1, Q.j0); j <= Q.j1; j++) {
    for (let i = 1; i < NX - 1; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      const x = clamp(i - sl[k], 0, NX - 1.001),
        i0 = x | 0,
        m = (j - 1) * NX + i0;
      let c = o[m] + (o[m + 1] - o[m]) * (x - i0);
      c = c > 0.01 ? c * (one ? f1 : Math.exp(-dx / life[k])) : 0;
      o[k] = c > src[k] ? c : src[k];
    }
    if (spread > 0) {
      let p = o[j * NX];
      for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i,
          c = o[k];
        if (wet[k]) o[k] = c + spread * ((wet[k - 1] ? p : c) + (wet[k + 1] ? o[k + 1] : c) - 2 * c);
        p = c;
      }
    }
  }
  return o;
}

//
export function streamFroth(E, Q, own, hold, clear) {
  const { C, wet, bu, bv } = E,
    { NX, NZ, dx } = C,
    { j0, j1 } = Q,
    N = NX * NZ,
    k0 = j0 * NX,
    k1 = j1 * NX;
  const cells = (m) => Math.max(1, Math.round(m / dx)),
    F = () => new Float32Array(N),
    bl = near(C, Q, wet);
  const sl = (Q.sl = F()),
    rel = F(),
    born = F(),
    up = cells(3) * NX,
    ref = new Float64Array(NZ);
  for (let j = j0; j <= j1; j++)
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (wet[k]) ref[j] = Math.max(ref[j], bv[k]);
    }
  const rf = smooth1(ref, cells(10));
  for (let k = Math.max(k0, up); k < k1; k++)
    if (wet[k]) {
      rel[k] = bv[k] / Math.max(rf[(k / NX) | 0], 0.8);
      sl[k] = clamp(bu[k] / Math.max(bv[k], 1.0), -0.6, 0.6) * 0.8;
      //
      if (own[k] > 0)
        born[k] = Math.max(
          sat((own[k] - own[k - up]) * 2.0 - 0.2),
          0.8 * sat(hold[k] * 1.5) * sat(own[k] * 2),
          0.4 * ss(0.7, 1, own[k]),
        );
    }
  const fresh = bl(drift(C, Q, wet, born, 3.5, 0.2), 0.8, 1.2),
    pile = bl(f32(hold, sat), 1, 1.5),
    none = F();
  Object.assign(Q, {
    fresh,
    rel,
    hold,
    pile,
    held: hold,
    stream: own,
    bare: none,
    gap: F(),
    waveW: F(),
    face: F(),
    waves: F(),
    tops: [],
  });
}

//
export function raiseRelief(C, D) {
  const Q = C.cascade;
  if (!Q?.fresh) return;
  const { NX, NZ, dx } = C,
    N = NX * NZ,
    wet = D.wet,
    gain = Q.K.waves ?? 1,
    cells = (m) => Math.max(1, Math.round(m / dx)),
    bl = near(C, Q, wet);
  const mass = bl(f32(D.white), 1.5, 2, 2),
    wide = bl(f32(D.white), 4, 6, 2);
  const halo = bl(drift(C, Q, wet, mass, 5, 0.2), 1.2, 1.5);
  const R = new Float32Array(N),
    wid = smooth1(
      Float64Array.from(Q.hi, (h, j) => h - Q.lo[j]),
      cells(10),
    );
  for (let j = Q.j0; j <= Q.j1; j++) {
    //
    const z = Q.act[j] * (0.4 + 0.6 * Q.ramp[j]) * gain,
      nw = 0.5 + 0.5 * ss(18, 30, wid[j]);
    if (z <= 0) continue;
    for (let i = 1; i < NX - 1; i++) {
      const k = j * NX + i;
      if (!wet[k] || wide[k] <= 0.04) continue;
      const env = ss(0.04, 0.25, wide[k]),
        m = mass[k];
      //
      let wv = 0;
      if (m > 0.15) {
        const a = i * dx,
          s = j * dx;
        wv =
          1.3 *
          nw *
          ss(0.15, 0.5, m) *
          (vnoise(a / 7 + (0.3 * s) / 7, (s + 4 * vnoise(a / 12, s / 15, Q.seed + 3930)) / 3.2, Q.seed + 3931) - 0.5);
      }
      const r =
        env *
        (clamp(2.0 * (m - wide[k]) + 0.3 * ss(0.3, 0.8, m), -0.4, 0.8) +
          0.4 * sat(1.5 * Q.pile[k]) * ss(0.2, 0.7, m) +
          wv);
      R[k] = z * (r > 0 ? r : 0.7 * r * ss(0.3, 1, D.h[k]));
    }
  }
  bl(R, 0.8, 0.8);
  //
  const Rm = bl(f32(R), 4, 5),
    L = new Float32Array(N * 4),
    reach = cells(6);
  for (let j = Math.max(reach + 2, Q.j0); j <= Math.min(NZ - 3, Q.j1); j++) {
    const z = Q.act[j] * (0.6 + 0.4 * ss(18, 30, wid[j]));
    for (let i = 1; i < NX - 1; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      const r = R[k];
      let lit = 0;
      if (i > 8 && i < NX - 8 && wide[k] > 0.02) {
        const gx = (R[k + 2] - R[k - 2]) / (4 * dx),
          gz = (R[k + 2 * NX] - R[k - 2 * NX]) / (4 * dx);
        let occ = 0;
        for (let t = 3; t <= reach; t += 3) occ = Math.max(occ, R[k - t * NX - (t >> 1)] - r - 0.3 * t * dx);
        lit = clamp(4.0 * (0.6 * gx + 0.85 * gz) + 2.0 * (r - Rm[k]) - 0.2 * r - 1.5 * occ, -1, 1);
      }
      D.wave[k] += 0.6 * r;
      L[4 * k] = r;
      L[4 * k + 1] = lit * z;
      L[4 * k + 2] = sat(Q.fresh[k]);
      L[4 * k + 3] = Q.act[j] * sat(2.6 * halo[k] + 0.12 * sat(Q.wake[k] * 1.5));
    }
  }
  //
  const got = new Uint8Array(N),
    k0 = Math.max(NX + 1, Q.j0 * NX),
    k1 = Math.min(N - NX - 1, (Q.j1 + 1) * NX),
    nb = [-1, 1, -NX, NX];
  let front = [];
  for (let k = k0 - NX; k < k1 + NX; k++)
    if (wet[k]) {
      got[k] = 1;
      if (!(wet[k - 1] && wet[k + 1] && wet[k - NX] && wet[k + NX])) front.push(k);
    }
  for (let it = 0; it < cells(2.5); it++) {
    const next = [];
    for (const f of front)
      for (const o of nb) {
        const k = f + o;
        if (k >= k0 && k < k1 && !got[k]) {
          got[k] = 2;
          next.push(k);
        }
      }
    for (const k of next) {
      let n = 0;
      for (const o of nb)
        if (got[k + o] === 1) {
          n++;
          for (let c = 0; c < 4; c++) L[4 * k + c] += L[4 * (k + o) + c];
        }
      for (let c = 0; c < 4; c++) L[4 * k + c] /= n;
      if (D.ext[k] < 99) D.wave[k] += 0.5 * L[4 * k];
    }
    for (const k of next) got[k] = 1;
    front = next;
  }
  Q.relief = L;
  Q.reliefH = Q.waves = R;
  Q.tops = (Q.spray || []).filter((e) => R[e.k] > 0.3).map((e) => ({ a: e.a, s: e.s, amp: R[e.k], k: e.k }));
}

//
export function packRelief(C, B, act) {
  const Q = C.cascade;
  if (!Q?.relief || !act) return;
  const { NX, NZ } = C,
    half = toHalf(Q.relief),
    pad = Math.round(15 / C.dx);
  for (let j = Q.j0; j <= Q.j1 && j < NZ; j++) {
    const w = ss(0.3, 0.9, act[j] * Math.min(1, Q.K.amt)) * ss(2, pad, Math.min(j - Q.j0, Q.j1 - j));
    if (w <= 0) continue;
    B.layers[5].set(half.subarray(4 * j * NX, 4 * (j + 1) * NX), 4 * j * NX);
    B.rows[8 * j + 7] = Math.max(w, 0.001);
  }
}
