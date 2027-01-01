const CAMS = { 1: [91.7, -209], 3: [-74.8, 149.2] };
const hash = (a, b, c) => {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lin = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const mix = (a, b, t) => a + (b - a) * t;

export function reshape(D, h, id, cfg, str) {
  const {
    cam = 3,
    at = 0.3,
    dir = 1,
    len = 0.8,
    drop = 0.2,
    step = 0.15,
    face = 0.2,
    fit = 0.5,
    cuts = [],
    lift = 0,
    tall = 0.3,
    k = 1,
    crown = false,
    keep = false,
  } = cfg;
  const nv = h.nv,
    F = D.F,
    amt = Math.min(1, str) * k;
  const up = str <= 1 ? lift * str : mix(lift, tall, (str - 1) / 0.5);
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9,
    top = 0,
    cx = 0,
    cz = 0,
    n = 0;
  for (let i = 0; i < nv; i++) {
    const o = (h.v0 + i) * 6,
      x = F[o],
      y = F[o + 1],
      z = F[o + 2];
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
    top = Math.max(top, y);
    if (y > 0) {
      cx += x;
      cz += z;
      n++;
    }
  }
  cx /= n || 1;
  cz /= n || 1;
  const C0 = CAMS[cam];
  let fx = cx - C0[0],
    fz = cz - C0[1];
  const fl = Math.hypot(fx, fz);
  fx /= fl;
  fz /= fl;
  const rx = -fz,
    rz = fx;
  let L = 1;
  for (let i = 0; i < nv; i++) {
    const o = (h.v0 + i) * 6;
    if (F[o + 1] > 2) L = Math.max(L, Math.abs((F[o] - cx) * rx + (F[o + 2] - cz) * rz));
  }
  const NB = 48,
    sky = new Float32Array(NB),
    bin = (t) => Math.min(NB - 1, Math.max(0, Math.floor((t + 1) * 0.5 * NB)));
  for (let i = 0; i < nv; i++) {
    const o = (h.v0 + i) * 6,
      b = bin(((F[o] - cx) * rx + (F[o + 2] - cz) * rz) / L);
    if (F[o + 1] > sky[b]) sky[b] = F[o + 1];
  }
  const sm = new Float32Array(NB);
  for (let b = 0; b < NB; b++) {
    let s = 0,
      w = 0;
    for (let d = -4; d <= 4; d++) {
      const q = b + d;
      if (q >= 0 && q < NB) {
        const g = 5 - Math.abs(d);
        s += sky[q] * g;
        w += g;
      }
    }
    sm[b] = s / w;
  }
  let smax = 0;
  for (const v of sm) smax = Math.max(smax, v);
  const skyAt = (t) => {
    const u = Math.min(NB - 1.001, Math.max(0, (t + 1) * 0.5 * NB - 0.5)),
      b = u | 0;
    return mix(sm[b], sm[b + 1], u - b);
  };
  const shapeG = (t) => {
    const q = (at - t) * dir;
    const e = Math.max(skyAt(t), smax * 0.35);
    let g;
    if (q < 0) g = 1 - face * lin(0.08, 0.25, -q);
    else {
      const line = smax * (1 - (drop * Math.min(q, len)) / len);
      const on = mix(1 - (drop * 0.5 * Math.min(q, len)) / len, Math.min(1.3, Math.max(0.85, line / e)), fit);
      const below = (1 - step) * (1 - drop * 0.5) * (1 - 0.1 * lin(len, len + 0.8, q));
      g = mix(on, below, lin(len, len + 0.08, q));
    }
    return keep ? Math.max(g, 1) : g;
  };
  const cutAt = (t, d) => {
    let c = 0;
    for (const [ct, cw, cd] of cuts) {
      const u = (t - ct + 0.12 * d) / cw;
      const a = u * dir > 0 ? u * dir : -u * dir * 1.6;
      if (a < 1) c = Math.max(c, cd * (1 - ss(0.35, 1, a)));
    }
    return c;
  };
  let best = 0,
    best0 = 0;
  for (let i = 0; i < nv; i += 2) {
    const o = (h.v0 + i) * 6,
      y = F[o + 1];
    if (y < top * 0.5) continue;
    const t = ((F[o] - cx) * rx + (F[o + 2] - cz) * rz) / L,
      d = ((F[o] - cx) * fx + (F[o + 2] - cz) * fz) / L;
    best = Math.max(best, y * (1 + (shapeG(t) * (1 - cutAt(t, d)) - 1) * amt));
    best0 = Math.max(best0, y);
  }
  const norm = (best0 * (1 + up)) / (best || 1);
  const gainAt = (x, z) => {
    const t = ((x - cx) * rx + (z - cz) * rz) / L,
      d = ((x - cx) * fx + (z - cz) * fz) / L;
    let g = (1 + (shapeG(t) - 1) * amt) * norm;
    if (keep) g = Math.max(g, 1 + up * 0.6);
    const w = 1 - ss(len * 0.6, len + 0.8, Math.abs((at - t) * dir - len * 0.4));
    const g2 = up > 0.1 ? mix(Math.min(g, 1 + up * 0.5), g, w) : g;
    return [g2 * (1 - cutAt(t, d) * amt), cutAt(t, d) * amt];
  };
  const mapY = (x, y, z) => {
    if (y <= 0) return y;
    const g = gainAt(x, z)[0];
    return y * (1 + (g - 1) * ss(0, top * 0.4, y));
  };
  const I = new Uint32Array(h.nt * 3);
  for (let i = 0; i < I.length; i++) I[i] = D.I[h.t0 * 3 + i] - h.v0;
  const vb = new ArrayBuffer(nv * 24),
    f = new Float32Array(vb),
    u = new Uint8Array(vb),
    s = new Int8Array(vb);
  u.set(D.vb.subarray(h.v0 * 24, (h.v0 + nv) * 24));
  const jx = Math.cos(0.42),
    jz = Math.sin(0.42),
    bw = Math.max(10, top * 0.4),
    tier = Math.max(6, top * 0.3),
    push = crown ? 0 : Math.min(3.5, top * 0.05) * amt;
  let hi = 0;
  for (let i = 0; i < nv; i++) {
    const o = i * 6,
      x = f[o],
      y = f[o + 1],
      z = f[o + 2];
    if (y <= 0) continue;
    const [g, cut] = gainAt(x, z),
      Y = y * (1 + (g - 1) * ss(0, top * 0.4, y));
    f[o + 1] = Y;
    hi = Math.max(hi, Y);
    if (crown) continue;
    const ju = (x * jx + z * jz) / bw,
      jv = (-x * jz + z * jx) / bw,
      iu = Math.floor(ju),
      iv = Math.floor(jv);
    const edge = ss(0, 0.2, Math.min(ju - iu, 1 - (ju - iu), jv - iv, 1 - (jv - iv)));
    const tb = Y / tier,
      it = Math.floor(tb),
      tf = ss(0.8, 1, tb - it);
    const off = 0.6 * hash(iu, iv, id + 50) + 0.4 * mix(hash(iu * 31 + iv, it, id), hash(iu * 31 + iv, it + 1, id), tf);
    const ox = x - cx,
      oz = z - cz,
      rl = Math.hypot(ox, oz) || 1,
      p = push * off * edge * ss(0.15, 0.4, y / top) * ss(0, L * 0.3, rl);
    f[o] = x - (ox / rl) * p;
    f[o + 2] = z - (oz / rl) * p;
    const b = i * 24,
      cc = cut * ss(0.1, 0.5, y / top);
    u[b + 16] = Math.max(0, Math.min(255, (u[b + 16] - 200) * (1 + 0.5 * amt) + 200 - cc * 350));
    u[b + 17] = Math.min(255, u[b + 17] * (1 + 0.6 * amt) + cc * 500);
    u[b + 19] >>= 1;
  }
  const m = { u, f, s, I, nv, nt: h.nt, mapY, lo: [x0, 0, z0], hi: [x1, hi, z1], cx, cz, top0: top, crown };
  renorm(m, D, h, crown ? 1 : 1.3);
  if (!crown) turf(m, top);
  return m;
}

function renorm(m, D, h, gain) {
  const { f, s, I, nv } = m,
    F = D.F;
  const N = new Float32Array(nv * 3),
    N0 = new Float32Array(nv * 3);
  for (let t = 0; t < I.length; t += 3)
    for (let pass = 0; pass < 2; pass++) {
      const A = pass ? N0 : N,
        P = pass ? F : f,
        off = pass ? h.v0 : 0;
      const a = (I[t] + off) * 6,
        b = (I[t + 1] + off) * 6,
        d = (I[t + 2] + off) * 6;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[d] - P[a],
        vy = P[d + 1] - P[a + 1],
        vz = P[d + 2] - P[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (let e = 0; e < 3; e++) {
        const q = I[t + e] * 3;
        A[q] += nx;
        A[q + 1] += ny;
        A[q + 2] += nz;
      }
    }
  for (let i = 0; i < nv; i++) {
    const q = i * 3,
      b = i * 24 + 12,
      l1 = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1,
      l0 = Math.hypot(N0[q], N0[q + 1], N0[q + 2]) || 1;
    const x = s[b] / 127 + gain * (N[q] / l1 - N0[q] / l0),
      y = s[b + 1] / 127 + gain * (N[q + 1] / l1 - N0[q + 1] / l0),
      z = s[b + 2] / 127 + gain * (N[q + 2] / l1 - N0[q + 2] / l0);
    const l = 127 / (Math.hypot(x, y, z) || 1);
    s[b] = Math.round(x * l);
    s[b + 1] = Math.round(y * l);
    s[b + 2] = Math.round(z * l);
  }
}

function turf(m, top) {
  const { f, s, nv, I } = m,
    g = Math.max(1.5, Math.max(m.hi[0] - m.lo[0], m.hi[2] - m.lo[2]) / 64),
    x0 = m.lo[0] - g * 4,
    z0 = m.lo[2] - g * 4;
  const nx = Math.ceil((m.hi[0] - x0) / g) + 5,
    nz = Math.ceil((m.hi[2] - z0) / g) + 5;
  let T = new Float32Array(nx * nz);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 6,
      b = I[t + 1] * 6,
      c = I[t + 2] * 6;
    for (let w = 0; w < 4; w++) {
      const wa = w === 3 ? 1 / 3 : w === 0 ? 1 : 0,
        wb = w === 3 ? 1 / 3 : w === 1 ? 1 : 0,
        wc = 1 - wa - wb;
      const x = f[a] * wa + f[b] * wb + f[c] * wc,
        y = f[a + 1] * wa + f[b + 1] * wb + f[c + 1] * wc,
        z = f[a + 2] * wa + f[b + 2] * wb + f[c + 2] * wc;
      const k = Math.round((z - z0) / g) * nx + Math.round((x - x0) / g);
      if (y > T[k]) T[k] = y;
    }
  }
  const filt = (A, r, mx) => {
    const B = new Float32Array(A.length);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        let v = 0,
          c = 0;
        for (let dj = -r; dj <= r; dj++)
          for (let di = -r; di <= r; di++) {
            const p = i + di,
              q = j + dj;
            if (p < 0 || q < 0 || p >= nx || q >= nz) continue;
            const e = A[q * nx + p];
            if (mx) v = Math.max(v, e);
            else {
              v += e;
              c++;
            }
          }
        B[j * nx + i] = mx ? v : v / c;
      }
    return B;
  };
  T = filt(filt(filt(T, 1, true), 2), 2);
  const at = (x, z) => {
    const u = Math.min(nx - 1.001, Math.max(0, (x - x0) / g)),
      v = Math.min(nz - 1.001, Math.max(0, (z - z0) / g)),
      i = u | 0,
      j = v | 0,
      fu = u - i,
      fv = v - j,
      k = j * nx + i;
    return (T[k] * (1 - fu) + T[k + 1] * fu) * (1 - fv) + (T[k + nx] * (1 - fu) + T[k + nx + 1] * fu) * fv;
  };
  for (let i = 0; i < nv; i++) {
    const x = f[i * 6],
      y = f[i * 6 + 1],
      z = f[i * 6 + 2],
      e = at(x, z),
      d = g * 2;
    const sl = Math.hypot(at(x + d, z) - at(x - d, z), at(x, z + d) - at(x, z - d)) / (2 * d);
    s[i * 24 + 15] = Math.round(
      127 * ss(0.55, 0.65, e / m.hi[1]) * (1 - ss(0.5, 0.9, sl)) * ss(e - top * 0.15, e - top * 0.05, y),
    );
  }
}
