import { BAKE } from './flag-bake.js';

let cache = null;
function decode() {
  if (cache) return cache;
  const { nu, nv, frames: T, scale, hgt } = BAKE,
    K = scale.length,
    D = (nu - 1) * nv * 3,
    N = nu * nv * 3;
  const bin = atob(BAKE.data),
    b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  const dv = new DataView(b.buffer);
  const mean = new Float32Array(D);
  for (let i = 0; i < D; i++) mean[i] = dv.getInt16(i * 2, true) / 2000;
  const modes = new Float32Array(K * D);
  for (let c = 0; c < K; c++) for (let i = 0; i < D; i++) modes[c * D + i] = dv.getInt8(D * 2 + c * D + i) * scale[c];
  const w0 = D * 2 + K * D;
  const out = new Float32Array(T * N),
    acc = new Float32Array(D);
  for (let f = 0; f < T; f++) {
    acc.set(mean);
    for (let c = 0; c < K; c++) {
      const w = dv.getInt16(w0 + (c * T + f) * 2, true),
        o = c * D;
      for (let i = 0; i < D; i++) acc[i] += w * modes[o + i];
    }
    for (let j = 0, s = 0; j < nv; j++) {
      const r = f * N + j * nu * 3;
      out[r + 1] = (-j * hgt) / (nv - 1);
      for (let i = 3; i < nu * 3; i++) out[r + i] = acc[s++];
    }
  }
  for (let f = 0; f < T; f++) relax(out, f * N, 6);
  return (cache = out);
}

function relax(A, o, iters) {
  const { nu, nv, len, hgt } = BAKE,
    dx = len / (nu - 1),
    dy = hgt / (nv - 1),
    row = nu * 3;
  const fix = (a, b, r, wa) => {
    const x = A[b] - A[a],
      y = A[b + 1] - A[a + 1],
      z = A[b + 2] - A[a + 2],
      l = Math.sqrt(x * x + y * y + z * z) || 1e-6;
    const g = l > r * 1.01 ? r * 1.01 : l < r * 0.9 ? r * 0.9 : l;
    if (g === l) return;
    const m = (l - g) / l,
      ma = m * wa,
      mb = m * (1 - wa);
    A[a] += x * ma;
    A[a + 1] += y * ma;
    A[a + 2] += z * ma;
    A[b] -= x * mb;
    A[b + 1] -= y * mb;
    A[b + 2] -= z * mb;
  };
  for (let it = 0; it < iters; it++)
    for (let i = 1; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const k = o + j * row + i * 3;
        fix(k - 3, k, dx, i === 1 ? 0 : 0.3);
        if (j > 0) fix(k - row, k, dy, 0.5);
      }
}

export const SIM = {
  nu: BAKE.nu,
  nv: BAKE.nv,
  len: BAKE.len,
  hgt: BAKE.hgt,
  speed: BAKE.speed,
  period: BAKE.frames / BAKE.fps,
};

export function simAt(t, out) {
  const A = decode(),
    T = BAKE.frames,
    N = BAKE.nu * BAKE.nv * 3;
  let x = (t * BAKE.fps) % T;
  if (x < 0) x += T;
  const f = Math.min(T - 1, Math.floor(x)),
    u = x - f;
  const a = ((f + T - 1) % T) * N,
    b = f * N,
    c = ((f + 1) % T) * N,
    d = ((f + 2) % T) * N;
  const u2 = u * u,
    u3 = u2 * u;
  const wa = -0.5 * u + u2 - 0.5 * u3,
    wb = 1 - 2.5 * u2 + 1.5 * u3,
    wc = 0.5 * u + 2 * u2 - 1.5 * u3,
    wd = -0.5 * u2 + 0.5 * u3;
  for (let i = 0; i < N; i++) out[i] = wa * A[a + i] + wb * A[b + i] + wc * A[c + i] + wd * A[d + i];
  return out;
}

function hsh(i, j, s) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vn(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j,
    u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  const a = hsh(i, j, s),
    b = hsh(i + 1, j, s),
    c = hsh(i, j + 1, s),
    d = hsh(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function foldTrain(seed) {
  const M = 256,
    h = new Float32Array(M),
    lo = new Float32Array(M),
    c = new Float32Array(M);
  for (let i = 0; i < M; i++) {
    h[i] = 1.1 * (0.35 + 0.9 * hsh(i, 1, seed) ** 1.3);
    lo[i] = -0.9 * (0.35 + 0.9 * hsh(i, 3, seed) ** 1.3);
    c[i] = 0.6 + 0.15 * hsh(i, 2, seed);
  }
  return (x) => {
    const i = Math.floor(x),
      f = x - i,
      k = i & 255,
      cc = c[k];
    const up = f < cc,
      q = up ? f / cc : (f - cc) / (1 - cc),
      e = q * 0.9 + q * q * (3 - 2 * q) * 0.1;
    return up ? lo[k] + (h[k] - lo[k]) * e : h[k] + (lo[(k + 1) & 255] - h[k]) * e;
  };
}

function taps(n, m) {
  const idx = new Int32Array(m * 4),
    w = new Float32Array(m * 4);
  for (let k = 0; k < m; k++) {
    const x = (k / (m - 1)) * (n - 1),
      i = Math.min(n - 2, Math.floor(x)),
      u = x - i,
      u2 = u * u,
      u3 = u2 * u;
    const W = [-0.5 * u + u2 - 0.5 * u3, 1 - 2.5 * u2 + 1.5 * u3, 0.5 * u + 2 * u2 - 1.5 * u3, -0.5 * u2 + 0.5 * u3];
    for (let q = 0; q < 4; q++) {
      idx[k * 4 + q] = Math.min(n - 1, Math.max(0, i - 1 + q));
      w[k * 4 + q] = W[q];
    }
    if (i === 0) {
      w[k * 4 + 1] += 2 * W[0];
      w[k * 4 + 2] -= W[0];
      w[k * 4] = 0;
    }
    if (i === n - 2) {
      w[k * 4 + 2] += 2 * W[3];
      w[k * 4 + 1] -= W[3];
      w[k * 4 + 3] = 0;
    }
  }
  return { idx, w };
}

export function makeLimit(nu, nv, dx, dy) {
  const row = nu * 3,
    hu = dx * 1.02,
    hv = dy * 1.02,
    lu = dx * 0.8,
    lv = dy * 0.8;
  return function limit(A, iters) {
    for (let q = 0; q < iters; q++) {
      const last = q === iters - 1;
      for (let i = 1; i < nu; i++) {
        const wa = i === 1 || last ? 0 : 0.15,
          wb = 1 - wa;
        for (let j = 0; j < nv; j++) {
          const b = j * row + i * 3,
            a = b - 3;
          const x = A[b] - A[a],
            y = A[b + 1] - A[a + 1],
            z = A[b + 2] - A[a + 2],
            l2 = x * x + y * y + z * z;
          if (l2 <= hu * hu && l2 >= lu * lu) continue;
          const l = Math.sqrt(l2) || 1e-6,
            m = (l - (l > hu ? hu : lu)) / l,
            ma = m * wa,
            mb = m * wb;
          A[a] += x * ma;
          A[a + 1] += y * ma;
          A[a + 2] += z * ma;
          A[b] -= x * mb;
          A[b + 1] -= y * mb;
          A[b + 2] -= z * mb;
        }
        if (last) continue;
        for (let jj = 1; jj < nv; jj++) {
          const b = (q & 1 ? nv - jj : jj) * row + i * 3,
            a = b - row;
          const x = A[b] - A[a],
            y = A[b + 1] - A[a + 1],
            z = A[b + 2] - A[a + 2],
            l2 = x * x + y * y + z * z;
          if (l2 <= hv * hv && l2 >= lv * lv) continue;
          const l = Math.sqrt(l2) || 1e-6,
            m = (0.5 * (l - (l > hv ? hv : lv))) / l;
          A[a] += x * m;
          A[a + 1] += y * m;
          A[a + 2] += z * m;
          A[b] -= x * m;
          A[b + 1] -= y * m;
          A[b + 2] -= z * m;
        }
      }
    }
    return A;
  };
}

export function makeDetail(nu, nv, seed, opt = {}) {
  const su = BAKE.nu,
    sv = BAKE.nv,
    L = BAKE.len,
    H = BAKE.hgt,
    N = nu * nv;
  const tu = taps(su, nu),
    tv = taps(sv, nv);
  const mid = new Float32Array(nu * sv * 3),
    D = new Float32Array(N),
    Cn = new Float32Array(nu * 3),
    Nn = new Float32Array(nu * 3);
  const Cf = new Float32Array(N),
    Cs = new Float32Array(N);
  const limit = makeLimit(nu, nv, L / (nu - 1), H / (nv - 1));
  const gain = opt.gain ?? 1,
    c = 1.35;
  const A1 = opt.a1 ?? 0.055,
    A2 = opt.a2 ?? 0.018,
    A3 = opt.a3 ?? 0.004,
    A4 = opt.a4 ?? 0.02,
    l1 = 0.48,
    l2 = 0.36,
    sl1 = -0.55,
    sl2 = 0.6;
  const f1 = foldTrain(seed + 11),
    f2 = foldTrain(seed + 12),
    f3 = foldTrain(seed + 13),
    f4 = foldTrain(seed + 14),
    f5 = foldTrain(seed + 15);
  const s0 = (seed % 997) * 1.37;
  const env = new Float32Array(nu),
    fan = new Float32Array(nu),
    fly = new Float32Array(nu);
  for (let i = 0; i < nu; i++) {
    const s = i / (nu - 1);
    env[i] = sm(0.06, 0.4, s) * (0.8 + 0.4 * s);
    fan[i] = sm(0, 0.06, s) * (1 - sm(0.15, 0.55, s));
    fly[i] = sm(0.72, 1, s) ** 1.5;
  }
  const gu = 9,
    gv = 6,
    G = gu * gv,
    F = new Float32Array(G * 3);
  const row = nu * 3,
    reach = Math.max(1, Math.round(nu / 9)),
    share = Math.max(1, Math.round(nv / 5));
  const look = (o, a0, b0, wa, wb) => {
    const m = o + b0 * gu + a0;
    return (F[m] * (1 - wa) + F[m + 1] * wa) * (1 - wb) + (F[m + gu] * (1 - wa) + F[m + gu + 1] * wa) * wb;
  };
  return function detail(B, out, t, live = 1) {
    for (let j = 0; j < sv; j++)
      for (let i = 0; i < nu; i++) {
        let x = 0,
          y = 0,
          z = 0;
        for (let q = 0; q < 4; q++) {
          const k = (j * su + tu.idx[i * 4 + q]) * 3,
            w = tu.w[i * 4 + q];
          x += B[k] * w;
          y += B[k + 1] * w;
          z += B[k + 2] * w;
        }
        const o = (j * nu + i) * 3;
        mid[o] = x;
        mid[o + 1] = y;
        mid[o + 2] = z;
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        let x = 0,
          y = 0,
          z = 0;
        for (let q = 0; q < 4; q++) {
          const k = (tv.idx[j * 4 + q] * nu + i) * 3,
            w = tv.w[j * 4 + q];
          x += mid[k] * w;
          y += mid[k + 1] * w;
          z += mid[k + 2] * w;
        }
        const o = (j * nu + i) * 3;
        out[o] = x;
        out[o + 1] = y;
        out[o + 2] = z;
      }
    if (gain <= 0) return limit(out, 3);
    for (let i = 0; i < nu; i++) {
      let nx = 0,
        ny = 0,
        nz = 0;
      for (let j = 0; j < nv - 1; j++) {
        const k = (j * nu + i) * 3,
          l = i > 0 ? k - 3 : k,
          r = i < nu - 1 ? k + 3 : k,
          d = k + row;
        const ax = out[r] - out[l],
          ay = out[r + 1] - out[l + 1],
          az = out[r + 2] - out[l + 2],
          bx = out[d] - out[k],
          by = out[d + 1] - out[k + 1],
          bz = out[d + 2] - out[k + 2];
        nx += ay * bz - az * by;
        ny += az * bx - ax * bz;
        nz += ax * by - ay * bx;
      }
      const il = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      Cn[i * 3] = nx * il;
      Cn[i * 3 + 1] = ny * il;
      Cn[i * 3 + 2] = nz * il;
    }
    for (let i = 0; i < nu; i++) {
      let x = 0,
        y = 0,
        z = 0;
      for (let q = Math.max(0, i - reach); q <= Math.min(nu - 1, i + reach); q++) {
        x += Cn[q * 3];
        y += Cn[q * 3 + 1];
        z += Cn[q * 3 + 2];
      }
      const il = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      Nn[i * 3] = x * il;
      Nn[i * 3 + 1] = y * il;
      Nn[i * 3 + 2] = z * il;
    }
    const adv = t * c;
    for (let b = 0; b < gv; b++)
      for (let a = 0; a < gu; a++) {
        const s = a / (gu - 1) - adv,
          v = b / (gv - 1),
          m = b * gu + a;
        F[m] = 0.55 + 0.75 * sm(0.25, 0.8, vn(s * 1.8 + s0, v + t * 0.25, 3));
        F[G + m] = (vn(s * 1.5 + s0 + 30, v * 1.6 + t * 0.2, 4) - 0.5) * 0.3;
        F[2 * G + m] = 0.3 + 0.8 * sm(0.3, 0.8, vn(s * 2.4 + s0 + 60, v * 2 + t * 0.4, 5));
      }
    const k1 = L * gain * live;
    for (let j = 0; j < nv; j++) {
      const v = j / (nv - 1),
        y = (v * H) / L,
        hem = 1.0,
        fb = v * (gv - 1),
        b0 = Math.min(gv - 2, fb | 0),
        wb = fb - b0;
      for (let i = 1; i < nu; i++) {
        const s = i / (nu - 1),
          fa = s * (gu - 1),
          a0 = Math.min(gu - 2, fa | 0),
          wa = fa - a0;
        const m1 = look(0, a0, b0, wa, wb),
          wp = look(G, a0, b0, wa, wb),
          m2 = look(2 * G, a0, b0, wa, wb);
        let d = A1 * m1 * f1((s - sl1 * y - adv) / l1 + wp) + A2 * m2 * f2((s - sl2 * y - adv * 1.05) / l2 - wp);
        d *= env[i] * hem;
        if (fan[i] > 0) {
          const ang = Math.atan2(y + 0.03, s + 0.08),
            ang2 = Math.atan2(H / L - y + 0.03, s + 0.08);
          d +=
            A3 *
            fan[i] *
            (f3(ang * 3 + 0.25 * Math.sin(t * 4.3 + s * 8 + ang * 5) + wp) * (1 - v * 0.7) +
              0.7 * f4(ang2 * 3 + 0.25 * Math.sin(t * 3.7 + s * 8) - wp) * (0.2 + v * 0.8));
        }
        if (fly[i] > 0) d += A4 * fly[i] * f5((s - adv * 1.1) / 0.32 + y * 1.2 + wp);
        D[j * nu + i] = d * k1;
      }
    }
    for (let j = 0; j < nv; j++)
      for (let i = 1; i < nu; i++) {
        const n = j * nu + i,
          k = n * 3,
          q = i * 3,
          d0 = D[n - 1],
          d1 = D[n];
        const ex = out[k] - out[k - 3],
          ey = out[k + 1] - out[k - 2],
          ez = out[k + 2] - out[k - 1];
        const fx = ex + Nn[q] * d1 - Nn[q - 3] * d0,
          fy = ey + Nn[q + 1] * d1 - Nn[q - 2] * d0,
          fz = ez + Nn[q + 2] * d1 - Nn[q - 1] * d0;
        Cf[n] = Math.min(1, Math.sqrt((ex * ex + ey * ey + ez * ez) / (fx * fx + fy * fy + fz * fz || 1e-9)));
      }
    for (let i = 1; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const j0 = Math.max(0, j - share),
          j1 = Math.min(nv - 1, j + share);
        let s = 0;
        for (let q = j0; q <= j1; q++) s += Cf[q * nu + i];
        Cs[j * nu + i] = s / (j1 - j0 + 1);
      }
    for (let j = 0; j < nv; j++) {
      let k = j * row,
        px = out[k],
        py = out[k + 1],
        pz = out[k + 2],
        rx = px,
        ry = py,
        rz = pz;
      for (let i = 1; i < nu; i++) {
        k += 3;
        const n = k / 3,
          q = i * 3,
          d = D[n],
          f = Cs[n],
          bx = out[k],
          by = out[k + 1],
          bz = out[k + 2];
        rx += (bx - px) * f;
        ry += (by - py) * f;
        rz += (bz - pz) * f;
        px = bx;
        py = by;
        pz = bz;
        out[k] = rx + Nn[q] * d;
        out[k + 1] = ry + Nn[q + 1] * d;
        out[k + 2] = rz + Nn[q + 2] * d;
      }
    }
    limit(out, 3);
    const mj = nv >> 1,
      hv = (H / (nv - 1)) * 1.04,
      hu = (L / (nu - 1)) * 1.04;
    for (let q = 0; q < 3; q++)
      for (let i = 1; i < nu; i++) {
        const m = (mj * nu + i) * 3;
        {
          const x = out[m] - out[m - 3],
            y = out[m + 1] - out[m - 2],
            z = out[m + 2] - out[m - 1],
            l2 = x * x + y * y + z * z;
          if (l2 > hu * hu) {
            const f = hu / Math.sqrt(l2);
            out[m] = out[m - 3] + x * f;
            out[m + 1] = out[m - 2] + y * f;
            out[m + 2] = out[m - 1] + z * f;
          }
        }
        for (let dir = -1; dir <= 1; dir += 2)
          for (let j = mj + dir; j >= 0 && j < nv; j += dir) {
            const b = (j * nu + i) * 3,
              a = b - dir * row;
            let x = out[b] - out[b - 3],
              y = out[b + 1] - out[b - 2],
              z = out[b + 2] - out[b - 1],
              l2 = x * x + y * y + z * z;
            if (l2 > hu * hu) {
              const f = hu / Math.sqrt(l2);
              out[b] = out[b - 3] + x * f;
              out[b + 1] = out[b - 2] + y * f;
              out[b + 2] = out[b - 1] + z * f;
            }
            x = out[b] - out[a];
            y = out[b + 1] - out[a + 1];
            z = out[b + 2] - out[a + 2];
            l2 = x * x + y * y + z * z;
            if (l2 > hv * hv) {
              const f = hv / Math.sqrt(l2);
              out[b] = out[a] + x * f;
              out[b + 1] = out[a + 1] + y * f;
              out[b + 2] = out[a + 2] + z * f;
            }
          }
      }
    return out;
  };
}
