import { makeNoise } from '../../lib/noise.js';
import { clamp, smoothstep, mix } from '../../lib/math.js';

export const G9 = 9.81,
  LOOP = 24,
  DT_D = 0.1,
  ND = 240;
export const fin = (v, lim) => (Number.isFinite(v) ? clamp(v, -lim, lim) : 0);
export const ISO = 0.5;
export const CEIL = 15;
const WX = 0.94 / Math.hypot(0.94, 0.34),
  WZ = 0.34 / Math.hypot(0.94, 0.34);

export function buildDomain(ground, top) {
  const n = ground.n,
    ext = ground.ext,
    c = (2 * ext) / n,
    src = ground.data;
  let i0 = n,
    j0 = n,
    i1 = 0,
    j1 = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      if (src[j * n + i] > -1) {
        if (i < i0) i0 = i;
        if (i > i1) i1 = i;
        if (j < j0) j0 = j;
        if (j > j1) j1 = j;
      }
  const pad = 16;
  i0 = Math.max(0, i0 - pad);
  j0 = Math.max(0, j0 - pad);
  i1 = Math.min(n - 1, i1 + pad);
  j1 = Math.min(n - 1, j1 + pad);
  const nx = i1 - i0 + 1,
    nz = j1 - j0 + 1,
    N = nx * nz;
  const raw = new Float32Array(N),
    bed = new Float32Array(N),
    roof = new Float32Array(N);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = (j + j0) * n + i + i0,
        v = src[k];
      raw[j * nx + i] = Number.isFinite(v) ? clamp(v, -30, 100) : -30;
      const t = top ? top.data[k] : v;
      roof[j * nx + i] = Number.isFinite(t) ? clamp(t, -30, 120) : raw[j * nx + i];
    }
  bed.set(raw);
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const o = j * nx + i,
        x = Math.min(raw[o - 1], raw[o + 1]),
        z = Math.min(raw[o - nx], raw[o + nx]);
      const a = Math.min(raw[o - nx - 1], raw[o + nx + 1]),
        b = Math.min(raw[o - nx + 1], raw[o + nx - 1]);
      const f = Math.max(x, z, raw[o] < a - 0.8 && raw[o] < b - 0.8 ? a : -99);
      bed[o] = raw[o] < f - 0.25 ? f : raw[o];
    }
  const x0 = i0 * c - ext,
    z0 = j0 * c - ext;
  const D = { nx, nz, N, c, x0, z0, bed, raw, roof };
  D.cx = (i) => x0 + (i + 0.5) * c;
  D.cz = (j) => z0 + (j + 0.5) * c;
  D.idx = (x, z) => {
    const i = Math.floor((x - x0) / c),
      j = Math.floor((z - z0) / c);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  D.at = (x, z) => {
    const i = clamp(Math.floor((x - x0) / c), 0, nx - 1),
      j = clamp(Math.floor((z - z0) / c), 0, nz - 1);
    return bed[j * nx + i];
  };
  D.lin = (x, z, A = bed) => {
    const fx = clamp((x - x0) / c - 0.5, 0, nx - 1.001),
      fz = clamp((z - z0) / c - 0.5, 0, nz - 1.001);
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      o = j * nx + i;
    return (A[o] * (1 - u) + A[o + 1] * u) * (1 - v) + (A[o + nx] * (1 - u) + A[o + nx + 1] * u) * v;
  };
  const sea = (D.sea = new Uint8Array(N)),
    Q = new Int32Array(N);
  let qh = 0,
    qt = 0;
  const push = (o) => {
    if (!sea[o] && bed[o] < ISO) {
      sea[o] = 1;
      Q[qt++] = o;
    }
  };
  for (let i = 0; i < nx; i++) {
    push(i);
    push(N - 1 - i);
  }
  for (let j = 0; j < nz; j++) {
    push(j * nx);
    push(j * nx + nx - 1);
  }
  while (qh < qt) {
    const o = Q[qh++],
      i = o % nx;
    if (i > 0) push(o - 1);
    if (i < nx - 1) push(o + 1);
    if (o >= nx) push(o - nx);
    if (o < N - nx) push(o + nx);
  }
  const dist = (inside) => {
    const d = new Float32Array(N).fill(1e4),
      s = c,
      g = c * 1.414;
    for (let o = 0; o < N; o++) if (!!sea[o] !== inside) d[o] = -c / 2;
    for (let j = 1; j < nz - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const o = j * nx + i;
        d[o] = Math.min(d[o], d[o - 1] + s, d[o - nx] + s, d[o - nx - 1] + g, d[o - nx + 1] + g);
      }
    for (let j = nz - 2; j > 0; j--)
      for (let i = nx - 2; i > 0; i--) {
        const o = j * nx + i;
        d[o] = Math.min(d[o], d[o + 1] + s, d[o + nx] + s, d[o + nx + 1] + g, d[o + nx - 1] + g);
      }
    return d;
  };
  const din = dist(false),
    dout = dist(true);
  D.sd = new Float32Array(N);
  for (let o = 0; o < N; o++) D.sd[o] = sea[o] ? -dout[o] : din[o];
  D.sds = blur(blur(D.sd, nx, nz, 3), nx, nz, 3);
  return D;
}

export function blur(A, nx, nz, r) {
  const T = new Float32Array(A.length),
    O = new Float32Array(A.length),
    w = 1 / (2 * r + 1);
  for (let j = 0; j < nz; j++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += A[j * nx + clamp(k, 0, nx - 1)];
    for (let i = 0; i < nx; i++) {
      T[j * nx + i] = s * w;
      s += A[j * nx + Math.min(nx - 1, i + r + 1)] - A[j * nx + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < nx; i++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += T[clamp(k, 0, nz - 1) * nx + i];
    for (let j = 0; j < nz; j++) {
      O[j * nx + i] = s * w;
      s += T[Math.min(nz - 1, j + r + 1) * nx + i] - T[Math.max(0, j - r) * nx + i];
    }
  }
  return O;
}

export const PROF = 0.25,
  PN = 120;

export function findSites(D, emitters = [], seed = 1) {
  const { nx, nz, bed, sea, sd } = D,
    noise = makeNoise(seed * 7 + 3),
    bins = new Map(),
    sites = [];
  const SP = 1.0;
  for (let j = 2; j < nz - 2; j++)
    for (let i = 2; i < nx - 2; i++) {
      const o = j * nx + i;
      if (sea[o] || sd[o] > D.c) continue;
      const x = D.cx(i),
        z = D.cz(j),
        key = Math.floor(x / SP) * 4096 + Math.floor(z / SP);
      if (!bins.has(key)) bins.set(key, [x, z]);
    }
  for (const [x, z] of bins.values()) {
    const e = 2.5;
    let gx = D.lin(x + e, z, D.sds) - D.lin(x - e, z, D.sds),
      gz = D.lin(x, z + e, D.sds) - D.lin(x, z - e, D.sds);
    const gl = Math.hypot(gx, gz);
    if (gl < 0.3) continue;
    const dx = gx / gl,
      dz = gz / gl;
    let open = 0;
    for (let k = 3; k <= 9; k += 3) if (D.at(x - dx * k, z - dz * k) < ISO) open++;
    if (open < 2) continue;
    const prof = new Float32Array(PN);
    for (let k = 0; k < PN; k++) {
      const s = (k - 16) * PROF;
      prof[k] = D.at(x + dx * s, z + dz * s);
    }
    let k0 = 16;
    while (k0 > 0 && prof[k0 - 1] >= ISO) k0--;
    while (k0 < 30 && prof[k0] < ISO) k0++;
    const shelves = [];
    let bar = prof[k0],
      kb = k0,
      k = k0;
    while (k < PN - 12) {
      if (prof[k] > bar) {
        bar = prof[k];
        kb = k;
      }
      if (bar > CEIL - 1) break;
      const ahead = prof[k + 6] - prof[k];
      const far = prof[k + 12] - prof[k];
      if (prof[k] > ISO + 0.7 && ahead < 0.75 && far < 1.6 && prof[k] > bar - 0.5) {
        shelves.push({ k, lip: bar, kb, s: (k - k0) * PROF });
        if (ahead < -1.5 || shelves.length >= 3) {
          break;
        }
        while (k < PN - 12 && prof[k] < bar + 1.2 && prof[k] > bar - 2.5) k++;
        if (k < PN && prof[k] <= bar - 2.5) break;
      }
      k++;
    }
    let top = 0;
    for (let q = k0; q < Math.min(PN, k0 + 40); q++) top = Math.max(top, prof[q]);
    const ref = shelves.length ? shelves[shelves.length - 1] : null;
    let kf = ref ? ref.kb : k0;
    if (!ref) while (kf < PN - 1 && prof[kf] < Math.min(top, 8) - 0.3) kf++;
    let kfoot = kf;
    while (kfoot > 0 && prof[kfoot] > Math.min(1, prof[kf] - 2)) kfoot--;
    const rise = prof[kf] - prof[kfoot],
      run = Math.max(0.25, (kf - kfoot) * PROF);
    const steep = smoothstep(0.5, 1.8, rise / run);
    let shelter = 1;
    for (let d = 8; d < 90; d += 4) {
      const h = D.at(x - dx * 4 - WX * d, z - dz * 4 - WZ * d);
      if (h > 3 && D.idx(x - dx * 4 - WX * d, z - dz * 4 - WZ * d) >= 0) {
        shelter = 0.35 + 0.5 * smoothstep(20, 90, d);
        break;
      }
    }
    const cav = clamp(
      (D.lin(x - dx * 5 - dz * 5, z - dz * 5 + dx * 5, D.sds) +
        D.lin(x - dx * 5 + dz * 5, z - dz * 5 - dx * 5, D.sds) -
        2 * D.lin(x - dx * 5, z - dz * 5, D.sds)) /
        6,
      -0.5,
      1,
    );
    const s0 = (k0 - 16) * PROF;
    sites.push({
      x: x + dx * s0,
      z: z + dz * s0,
      ox: x,
      oz: z,
      dx,
      dz,
      prof,
      k0,
      shelves,
      top,
      steep,
      shelter,
      cav,
      face: dx * WX + dz * WZ,
      vary: noise.noise3(x / 13, 0.3, z / 13) * 1.6 + noise.noise3(x / 5, 7.1, z / 5) * 0.7,
      gain: 1,
    });
  }
  for (const e of emitters) {
    if (e.type !== 'overtop' || !e.pos) continue;
    for (const s of sites) {
      const d = Math.hypot(s.x - e.pos[0], s.z - e.pos[2]);
      s.gain = Math.max(s.gain, 1 + 0.2 * (1 - smoothstep((e.width || 4) * 0.5, (e.width || 4) * 0.5 + 6, d)));
    }
  }
  return sites;
}

export function assignSites(D, sites) {
  const { N, nx } = D,
    own = new Int32Array(N).fill(-1),
    Q = new Int32Array(N);
  let h = 0,
    t = 0;
  sites.forEach((s, i) => {
    const o = D.idx(s.ox, s.oz);
    if (o >= 0 && own[o] < 0) {
      own[o] = i;
      Q[t++] = o;
    }
  });
  while (h < t) {
    const o = Q[h++],
      i = o % nx;
    for (const p of [i > 0 ? o - 1 : -1, i < nx - 1 ? o + 1 : -1, o - nx, o + nx])
      if (p >= 0 && p < N && own[p] < 0) {
        own[p] = own[o];
        Q[t++] = p;
      }
  }
  D.own = own;
}

function shared(h, vx, vz, M, dt, W) {
  const rate = new Float32Array(M),
    amp = new Float32Array(M),
    env = new Float64Array(M),
    sp = new Float64Array(M),
    orb = new Float64Array(M);
  for (let k = 0; k < M; k++) {
    rate[k] = (h[W(k + 1)] - h[W(k - 1)]) / (2 * dt);
    orb[k] = h[k] > 1 ? Math.hypot(vx[k], vz[k]) * h[k] : 0;
  }
  for (let k = 0; k < M; k++) {
    let lo = h[k];
    for (let d = 1; d <= 30; d++) {
      const v = h[W(k - d)];
      if (v < lo) lo = v;
      else if (v > lo + 1.5) break;
    }
    let pk = 0;
    for (let d = -4; d <= 10; d++) pk = Math.max(pk, h[W(k + d)]);
    const H = Math.max(0, pk - lo);
    sp[k] = 0.95 * Math.sqrt(G9 * H);
    amp[k] = H;
    env[k] =
      smoothstep(-2.8, 0.5, rate[k]) * smoothstep(0.35, 0.8, (h[k] - lo) / Math.max(H, 0.1)) * smoothstep(2, 5, H);
  }
  return { h, vx, vz, amp, env, sp, orb };
}
export function driveSites(sites, sea) {
  const cache = new Map(),
    M = sea.ticks,
    dt = LOOP / M,
    noise = makeNoise(91);
  const W = (k) => ((k % M) + M) % M;
  const ringX = new Float64Array(M),
    ringY = new Float64Array(M);
  for (let k = 0; k < M; k++) {
    ringX[k] = Math.cos((k / M) * 6.283) * 1.5;
    ringY[k] = Math.sin((k / M) * 6.283) * 1.5;
  }
  const un = new Float32Array(M),
    E = new Float32Array(M),
    U = new Float32Array(M),
    env32 = new Float32Array(M);
  const FI = new Int32Array(ND),
    FW = new Float64Array(ND);
  for (let q = 0; q < ND; q++) {
    const f = ((q * DT_D) / dt + M) % M;
    FI[q] = Math.floor(f) % M;
    FW[q] = f - Math.floor(f);
  }
  for (const s of sites) {
    const px = s.x - s.dx * 5,
      pz = s.z - s.dz * 5,
      key = Math.round(px / 2.5) + ',' + Math.round(pz / 2.5);
    let A = cache.get(key);
    if (!A) {
      const h = new Float32Array(M),
        vx = new Float32Array(M),
        vz = new Float32Array(M);
      for (let k = 0; k < M; k++) {
        h[k] = fin(sea.at(px, pz, k * dt), 40);
        vx[k] = fin(sea.at(px, pz, k * dt, 2), 30);
        vz[k] = fin(sea.at(px, pz, k * dt, 3), 30);
      }
      cache.set(key, (A = shared(h, vx, vz, M, dt, W)));
    }
    const { h, amp, env, sp, orb } = A;
    s.eta = new Float32Array(ND);
    s.reach = new Float32Array(ND);
    s.speed = new Float32Array(ND);
    s.hit = new Float32Array(ND);
    s.head = new Float32Array(ND);
    for (let k = 0; k < M; k++) un[k] = A.vx[k] * s.dx + A.vz[k] * s.dz;
    let num = 0,
      den = 1e-3;
    for (let k = 0; k < M; k++)
      if (h[k] > 1) {
        num += un[k] * h[k];
        den += orb[k];
      }
    const incM = num / den;
    const inc = clamp(0.5 * smoothstep(-0.9, 0.6, incM) + 0.5 * smoothstep(-0.9, 0.5, s.face), 0.3, 1) * s.shelter;
    s.tongue = clamp(0.65 + 1.2 * noise.noise3(s.x / 8, 4.2, s.z / 8) * 1.8, 0.12, 1.5) * s.gain;
    s.inc = inc;
    let best = -9;
    const lean = mix(0.7, 1, s.steep),
      calm =
        s.gain >= 0 &&
        s.gain < 1e6 &&
        lean >= 0 &&
        lean <= 1 &&
        Math.abs(s.vary) < 1e6 &&
        Math.abs(s.cav) < 1e6 &&
        inc >= 0 &&
        inc < 1e6;
    for (let k = 0; k < M; k++) {
      let push = 0;
      for (let d = -2; d <= 12; d++) push = Math.max(push, un[W(k - d)]);
      const u = sp[k] * inc + 0.25 * clamp(push, 0, 4),
        phase = env[k];
      U[k] = u;
      env32[k] = phase;
      if (phase === 0 && calm) {
        E[k] = 0;
        continue;
      }
      const p2 = noise.noise3(s.x / 9 + ringX[k], ringY[k], s.z / 9);
      const vr = clamp(1 + 0.7 * s.vary + 0.6 * p2 + 0.3 * s.cav, 0.3, 1.7) * s.gain;
      const head = Math.min(6.5, ((0.78 * u) ** 2 / (2 * G9)) * 1.15) * vr * lean;
      E[k] = head * phase;
    }
    const lag = 0.35 + 0.04 * clamp((s.shelves[0]?.lip ?? 8) - 2, 0, 10);
    let top = s.amp || 0;
    for (let q = 0; q < ND; q++) {
      const f2 = ((q * DT_D - lag) / dt + 2 * M) % M,
        fl = Math.floor(f2),
        i = fl % M,
        j = W(i + 1),
        w = f2 - fl,
        v = 1 - w;
      const i0 = FI[q],
        w0 = FW[q];
      const e = h[i0] * (1 - w0) + h[W(i0 + 1)] * w0,
        l2 = h[i] * v + h[j] * w;
      const el = Math.max(l2, e * 0.5 + l2 * 0.5),
        hd = E[i] * v + E[j] * w;
      s.eta[q] = e;
      s.head[q] = hd;
      s.reach[q] = (hd > 0.01 ? Math.max(e, el) : e) + hd;
      s.speed[q] = U[i] * v + U[j] * w;
      s.hit[q] = env32[i] * v + env32[j] * w;
      top = Math.max(top || 0, amp[i0]);
      best = Math.max(best, s.reach[q]);
    }
    s.amp = top;
    s.maxReach = best;
    s.A = amp.slice();
  }
}

export function builtMask(D, world) {
  const { nx, nz, N, c, x0, z0, bed } = D,
    M = new Float32Array(N);
  let any = false;
  const put = (x, y, z) => {
    const i = Math.floor((x - x0) / c),
      j = Math.floor((z - z0) / c);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return;
    const o = j * nx + i;
    if (y > bed[o] - 0.6) M[o] = 1;
  };
  const built = (m) => m === 1 || m === 2 || m === 3 || m === 7;
  for (const m of world?.meshes || []) {
    const g = m.geo;
    if (m.noHeight || !g?.f || !g.u || !g.idx) continue;
    const { f, u, idx, ni, nv } = g,
      cnt = m.inst ? m.inst.length / 16 : 1;
    let has = false;
    for (let i = 0; i < nv; i += m.inst ? Math.max(1, nv >> 4) : 1)
      if (built(u[i * 8 + 6] & 255)) {
        has = true;
        break;
      }
    if (!has) continue;
    any = true;
    const P = new Float32Array(9);
    for (let q = 0; q < cnt; q++) {
      const T = m.inst ? m.inst.subarray(q * 16, q * 16 + 12) : null;
      if (T && T[7] > CEIL + 4) continue;
      for (let t = 0; t < ni; t += 3) {
        if (!built(u[idx[t] * 8 + 6] & 255)) continue;
        for (let k = 0; k < 3; k++) {
          const v = idx[t + k] * 8,
            x = f[v],
            y = f[v + 1],
            z = f[v + 2];
          if (T) {
            P[k * 3] = T[0] * x + T[1] * y + T[2] * z + T[3];
            P[k * 3 + 1] = T[4] * x + T[5] * y + T[6] * z + T[7];
            P[k * 3 + 2] = T[8] * x + T[9] * y + T[10] * z + T[11];
          } else {
            P[k * 3] = x;
            P[k * 3 + 1] = y;
            P[k * 3 + 2] = z;
          }
        }
        if (P[1] > CEIL + 2 || P[1] < -1) continue;
        const L =
          Math.max(
            Math.max(P[0], P[3], P[6]) - Math.min(P[0], P[3], P[6]),
            Math.max(P[2], P[5], P[8]) - Math.min(P[2], P[5], P[8]),
          ) / c;
        const n = Math.min(60, Math.max(1, Math.ceil(L)));
        put(P[0] + (P[3] + P[6] - 2 * P[0]) / 3, (P[1] + P[4] + P[7]) / 3, (P[2] + P[5] + P[8]) / 3);
        if (m.inst && n < 2) {
          put(P[0], P[1], P[2]);
          continue;
        }
        for (let i = 0; i <= n; i++)
          for (let j = 0; j <= n - i; j++) {
            const a = i / n,
              b = j / n;
            put(
              P[0] + (P[3] - P[0]) * a + (P[6] - P[0]) * b,
              P[1] + (P[4] - P[1]) * a + (P[7] - P[1]) * b,
              P[2] + (P[5] - P[2]) * a + (P[8] - P[2]) * b,
            );
          }
      }
    }
  }
  if (!any)
    for (let o = 4 * nx; o < N - 4 * nx; o++) {
      let r = 0;
      for (const d of [4, -4, 4 * nx, -4 * nx]) r += bed[o + d] > bed[o] - 0.08 && bed[o + d] < bed[o] + 0.08 ? 0.5 : 0;
      M[o] = Math.min(1, r);
    }
  D.built = blur(M, nx, nz, 2).map((v, o) => clamp(Math.max(v * 1.3, M[o] * 0.8), 0, 1));
  return D.built;
}
