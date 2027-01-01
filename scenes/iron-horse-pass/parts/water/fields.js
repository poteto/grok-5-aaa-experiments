import { G, clamp, sat, ss, mix, blur, smooth1, vnoise, rng, hash2 } from './util.js';
import { layRapids, LIFE } from './rapids.js';
import { layCascade, clearCascade, partFalls, contactCascade } from './cascade.js';
const LEAP_COVER = 1.1;
export function derive(C, P, S, seed = 1) {
  const { NX, NZ, dx, level } = C,
    N = NX * NZ;
  const F = () => new Float32Array(N);
  const h = F(),
    u = F(),
    v = F(),
    eta = F(),
    wet = F();
  const cells = (m) => Math.max(1, Math.round(m / dx));
  const dev = new Float64Array(NZ),
    rq = new Float64Array(NZ);
  for (let j = 0; j < NZ; j++) {
    let A = 0,
      e = 0,
      q = 0;
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        d = S.h[k];
      if (d > 0.08) {
        A += d;
        e += d * (P.solid[k] + d - level[j] - C.dl[k]);
      }
      q += d * S.v[k] * dx;
    }
    rq[j] = q;
    if (A > 0) {
      dev[j] = e / A;
    } else dev[j] = j ? dev[j - 1] : 0;
  }
  const devS = smooth1(dev, cells(12)),
    rqS = smooth1(rq, cells(6));
  const shift = new Float64Array(NZ);
  for (let j = 0; j < NZ; j++) shift[j] = 0.25 * Math.tanh(devS[j] / 0.5) - devS[j];
  for (let j = 0; j < NZ; j++) {
    const sc = clamp(P.rowQ[j] / Math.max(rqS[j], P.rowQ[j] * 0.3), 0.8, 1.6);
    for (let i = 1; i < NX - 1; i++) {
      const k = j * NX + i;
      if (!P.active[k]) continue;
      let d = S.h[k];
      if (d > 0.01 || (P.h[k] > 0 && S.h[k] > 0.002)) d = Math.max(0, d + shift[j]);
      const realD = level[j] + C.dl[k] - C.bed[k];
      if (d < 0.04 && realD > 0.12) {
        d = clamp(realD * 0.5, 0.05, 0.25);
        S.v[k] = Math.max(S.v[k], 1.5);
        h[k] = d;
        wet[k] = 1;
        u[k] = clamp(S.u[k], -7, 7);
        v[k] = clamp(S.v[k] * sc, -7, 7);
        eta[k] = -Math.min(0.3, realD * 0.5);
        h[k] = Math.max(d, 0.3);
        continue;
      }
      if (d < 0.02) continue;
      h[k] = d;
      wet[k] = 1;
      u[k] = clamp(S.u[k] * sc, -7, 7);
      v[k] = clamp(S.v[k] * sc, -7, 7);
      {
        let e0 = P.solid[k] + d - level[j] - C.dl[k];
        e0 = 0.18 * Math.tanh(e0 / 0.3);
        eta[k] = Math.max(e0, -0.6 * Math.max(realD, 0));
      }
    }
  }
  if (C.hint)
    for (let j = 0; j < NZ; j++) {
      const hx = C.hint[2 * j],
        hz = C.hint[2 * j + 1];
      if (hz < 0.2) continue;
      const r = clamp(hx / hz, -0.5, 0.5);
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (wet[k]) u[k] += 0.3 * r * v[k];
      }
    }
  for (let k = 0; k < N; k++) if (wet[k]) eta[k] += C.dl[k];
  for (let k = 0; k < N; k++)
    if (wet[k]) eta[k] += C.lift[k] * (C.lift[k] < 0 ? ss(0.2, 0.8, level[(k / NX) | 0] - C.bed[k]) : 1);
  if (C.virt < 0.5) {
    const n4 = cells(3);
    let ph = 0,
      last = -1e9,
      skew = 0,
      keep = 1;
    for (let j = cells(6); j < NZ - cells(6); j++) {
      const bg = Math.min(P.slope[j], 0.25);
      if (level[j] - level[j + cells(2)] > (0.18 + bg) * 2 && j - last > cells(8)) {
        last = j;
        ph = hash2(j, 3, seed) * 50;
        skew = hash2(j, 4, seed) - 0.5;
        let m = 0;
        for (let q = 0; q < cells(4); q++)
          for (let i = 0; i < NX; i += 2) if (wet[(j + q) * NX + i]) m = Math.max(m, Math.abs(C.dl[(j + q) * NX + i]));
        keep = ss(0.3, 0.1, m / Math.max(0.4, level[j] - level[Math.min(NZ - 1, j + cells(3))]));
      }
      if (j - last > n4 + cells(6) || keep <= 0) continue;
      if (C.falls.some((f) => j > f.a - cells(5) && j < f.b + cells(8))) continue;
      for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i;
        if (!wet[k]) continue;
        const x = i * dx,
          s = clamp(1.3 + skew * (x - C.W / 2) * 0.35 + 2.2 * (vnoise(x / 3.5, ph, seed) - 0.5), 0, 2.6);
        const f = clamp(j - s / dx, 0, NZ - 1.01),
          q = f | 0,
          held =
            (mix(level[q], level[q + 1], f - q) - level[j] - 0.7 * bg * s) * ss(n4 + cells(6), n4 + cells(3), j - last);
        if (held > 0) eta[k] += Math.min(held, 1.1) * 0.65 * keep;
      }
    }
  }
  blur(u, NX, NZ, 1, 1, wet);
  blur(v, NX, NZ, 1, 1, wet);
  const shear = new Float64Array(NZ);
  for (let j = 0; j < NZ; j++) {
    const a = Math.max(0, j - 2),
      b = Math.min(NZ - 1, j + 2);
    shear[j] = (C.x0[b] - C.x0[a]) / ((b - a) * dx);
  }
  const sp = F(),
    fr = F();
  for (let k = 0; k < N; k++)
    if (wet[k]) {
      sp[k] = Math.hypot(u[k], v[k]);
      fr[k] = sp[k] / Math.sqrt(G * Math.max(h[k], 0.08));
    }
  const amb = blur(new Float32Array(sp), NX, NZ, cells(2.5), cells(4), wet);
  const idx = (x, y) => clamp(Math.round(y), 0, NZ - 1) * NX + clamp(Math.round(x), 0, NX - 1);
  const X = (k) => C.x0[(k / NX) | 0] + ((k % NX) + 0.5) * dx,
    Zf = (k) => C.Z0 + (((k / NX) | 0) + 0.5) * dx;
  const absE = (k) => eta[k] + level[(k / NX) | 0];
  const hit = F(),
    pile = F(),
    hitX = F(),
    hitZ = F(),
    hitU = F();
  const bu = blur(new Float32Array(u), NX, NZ, cells(2), cells(2), wet),
    bv = blur(new Float32Array(v), NX, NZ, cells(2), cells(2), wet);
  for (let j = 2; j < NZ - 2; j++)
    for (let i = 2; i < NX - 2; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      const kb = idx(i, j - 2.5 / dx);
      let ax = bu[k] + bu[kb],
        az = bv[k] + bv[kb];
      const al = Math.hypot(ax, az) || 1;
      ax /= al;
      az /= al;
      let Ua = Math.max(sp[k], amb[k]);
      for (let t = 1; t <= 4; t++) {
        const m = idx(i - (ax * t * 0.7) / dx, j - (az * t * 0.7) / dx);
        if (wet[m]) Ua = Math.max(Ua, sp[m]);
      }
      if (Ua < 0.4) continue;
      const reach = clamp(0.8 + 0.6 * Ua, 1, 2.8),
        n = cells(reach),
        e0 = absE(k);
      let block = 0,
        face = 0;
      for (let t = 1; t <= n; t++) {
        const m = idx(i + ax * t, j + az * t),
          s0 = (t - 1) * dx;
        const rise = Math.min(P.solid[m], e0 + 3) - e0;
        const b = ss(-0.5 * Math.min(h[k], 1.2) - 0.05, 0.2, rise) * ss(0.15, 0.6, P.solid[m] - P.solid[k]);
        block = Math.max(block, b * (1 - ss(0, reach, s0)));
        const f = ss(-0.1, 0.3, rise) * (1 - ss(0.2, 1.3, s0));
        face = Math.max(face, f);
        if (b > 0.98) break;
      }
      if (block <= 0.02 && face <= 0.02) continue;
      pile[k] = 0.9 * Math.min((Ua * Ua) / (2 * G), 0.9) * block;
      hit[k] = face * ss(0.8, 2.6, Ua) * ss(0.03, 0.2, h[k]);
      hitX[k] = ax;
      hitZ[k] = az;
      hitU[k] = Ua;
    }
  blur(pile, NX, NZ, 1, 1, wet, 2);
  const jet = F();
  for (let j = 1; j < NZ; j++)
    for (let i = 1; i < NX - 1; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      const xi = clamp(i - clamp(u[k] / Math.max(v[k], 0.4), -1.5, 1.5), 0, NX - 1.001),
        i0 = xi | 0,
        m = (j - 1) * NX + i0;
      const up = mix(jet[m], jet[m + 1], xi - i0) * Math.exp(-dx / 25);
      jet[k] = Math.max(Math.min(Math.max(sp[k], 1 + 8 * P.slope[j]), 4.5), Math.min(up, sp[k] + 1.8));
    }
  const loss = F(),
    fall = F(),
    jolt = F(),
    frSm = blur(new Float32Array(fr), NX, NZ, 1, cells(1), wet);
  const L1 = 1.2 / dx;
  for (let j = 3; j < NZ - 3; j++) {
    const rowFall = level[Math.max(0, j - cells(4))] - level[j];
    for (let i = 2; i < NX - 2; i++) {
      const k = j * NX + i;
      if (!wet[k] || sp[k] < 0.2) continue;
      const fx = u[k] / sp[k],
        fz = v[k] / sp[k];
      const a = idx(i - fx * L1, j - fz * L1),
        b = idx(i + fx * L1, j + fz * L1);
      const drop = wet[a] ? absE(a) - absE(k) : rowFall * 0.3;
      fall[k] = Math.max(0, drop) / 1.2;
      const du = wet[b] ? Math.max(0, sp[k] - sp[b]) : 0;
      const inner = wet[k + 1] && wet[k - 1] && wet[k - NX] && wet[k + NX];
      const conv = inner ? Math.max(0, -(u[k + 1] - u[k - 1] + (v[k + NX] - v[k - NX])) / (2 * dx)) : 0;
      const jump = ss(0.6, 1.4, wet[a] ? fr[a] : fr[k]) * du;
      const fric = (P.cf[k] * sp[k] ** 3) / Math.pow(Math.max(h[k], 0.15), 1 / 3);
      loss[k] = G * fall[k] * sp[k] * Math.min(h[k], 1) + 0.6 * jump * sp[k] + 0.5 * conv * sp[k] * sp[k] + fric;
      const rel = wet[a] && wet[b] ? (P.solid[k] - 0.5 * (P.solid[a] + P.solid[b])) * 3 : 0.6;
      const kink = wet[a] && wet[b] ? (absE(k) - 0.5 * (absE(a) + absE(b))) * 12 : 0;
      jolt[k] =
        clamp(rel * ss(3, 0.6, h[k]) + kink, -1.5, 1.5) +
        1.5 * pile[k] +
        (inner ? 0 : 0.5 * Math.min(1, Math.abs(fx) * 3));
    }
  }
  blur(loss, NX, NZ, 1, 1, wet);
  blur(fall, NX, NZ, 1, 1, wet);
  const Us = blur(new Float32Array(sp), NX, NZ, cells(1.2), cells(2.5), wet),
    hs = blur(new Float32Array(h), NX, NZ, cells(1.2), cells(2), wet);
  const wave = F(),
    envW = F();
  {
    let cur = [0, 1, 2].map(() => new Float32Array(NX * 2)),
      nxt = [0, 1, 2].map(() => new Float32Array(NX * 2));
    for (let j = 1; j < NZ; j++) {
      const z = C.Z0 + (j + 0.5) * dx;
      for (const q of nxt) q.fill(0);
      for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i;
        if (!wet[k]) continue;
        const U = clamp(Math.max(Us[k], 0.85 * jet[k]) * 1.1, 0.5, 4.5),
          Fr = U / Math.sqrt(G * Math.max(hs[k], 0.1));
        const lam = clamp(1.2 + 0.45 * U * U, 1.8, 4.6);
        const drift = clamp(bu[k] / Math.max(bv[k], 0.5), -1.2, 1.2);
        const decay = Math.exp(-dx / (lam * 0.8));
        const x = C.x0[j] + (i + 0.5) * dx;
        const gr = vnoise(x / 2.2, z / 2.0, seed + 31) * 2 - 1,
          gr2 = vnoise(x / 2.9, z / 2.3, seed + 32) * 2 - 1,
          gr3 = vnoise(x / 2.7, z / 2.1, seed + 33) * 2 - 1;
        const sub = 1.6 * ss(2.6, 0.6, h[k]) + 0.6;
        const on = ss(0.6, 1.8, U) * dx * 1.5;
        const spread =
          (Fr < 1 ? mix(0.4, 0.9, ss(0.4, 1, Fr)) : clamp(1 / Math.sqrt(Math.max(Fr * Fr - 1, 0.3)), 0.5, 0.9)) *
          (0.6 + 0.8 * vnoise(x / 6, z / 7, seed + 36));
        let H = 0;
        for (let f = 0; f < 3; f++) {
          const sg = f === 0 ? 0 : f === 1 ? -1 : 1;
          const xi = clamp(i - drift - sg * spread, 0, NX - 1.001),
            i0 = xi | 0,
            t = xi - i0,
            c = cur[f];
          const re = c[2 * i0] * (1 - t) + c[2 * i0 + 2] * t,
            im = c[2 * i0 + 1] * (1 - t) + c[2 * i0 + 3] * t;
          const l = f === 0 ? lam : Math.max(1.8, lam * 0.95);
          const ph = (2 * Math.PI * dx) / l,
            cs = Math.cos(ph),
            sn = Math.sin(ph);
          const g = f === 0 ? 0.9 - 0.4 * ss(0.8, 1.5, Fr) : 0.7 + 0.4 * ss(0.5, 1.2, Fr);
          const e = (jolt[k] * 0.6 + sub * (f === 0 ? gr : f === 1 ? gr2 : gr3)) * on * g;
          const r2 = (re * cs - im * sn) * decay,
            i2 = (re * sn + im * cs) * decay + e;
          const mag = Math.hypot(r2, i2),
            lim = mag > 1 ? 1 / mag : 1;
          nxt[f][2 * i] = r2 * lim;
          nxt[f][2 * i + 1] = i2 * lim;
          H += i2 * lim * (f === 0 ? 0.5 : 1.0);
        }
        envW[k] =
          Math.min(0.07 * lam, 0.35 * hs[k] + 0.03, 0.3) *
          ss(0.45, 1.05, Fr) *
          ss(0.7, 2.0, U) *
          (0.25 + 1.3 * ss(0.35, 0.7, vnoise(x / 4, z / 6, seed + 35)));
        wave[k] = H;
      }
      [cur, nxt] = [nxt, cur];
    }
    blur(envW, NX, NZ, 1, cells(1.5), wet);
    blur(wave, NX, NZ, 1, 0, wet);
  }
  const crestN = F();
  for (let k = 0; k < N; k++) {
    const w = wet[k] ? Math.tanh(wave[k] * 1.4) : 0;
    crestN[k] = w;
    wave[k] = w * envW[k];
  }
  const recent = [];
  const temper = (U, r, x, z) => {
    const q = hash2(Math.round(x / 1.5), Math.round(z / 1.5), seed + 211),
      sd = hash2(Math.round(x / 1.5), Math.round(z / 1.5), seed + 212) < 0.5 ? -1 : 1;
    let amt = q < 0.4 ? 0 : q < 0.85 ? 0.65 : 1;
    const nb = recent.filter((o) => Math.abs(o.z - z) < 9 && Math.abs(o.x - x) < 12);
    if (nb.length && nb[nb.length - 1].amt === amt && (amt === 1 || nb.filter((o) => o.amt === amt).length > 1))
      amt = amt === 0.65 ? (q < 0.6 ? 0 : 1) : 0.65;
    if (amt === 1 && (U < 1.3 || r < 0.7)) amt = q < 0.9 ? 0 : 0.65;
    recent.push({ x, z, amt });
    return { amt, side: amt === 1 ? 0.3 * sd : sd };
  };
  const tempers = [];
  const cushions = [],
    bow = F(),
    wake = F(),
    wkFoam = F(),
    wkTurb = F(),
    wkSeed = F();
  {
    const sites = [];
    const add = (i, j, r, top) => {
      if (i < 2 || i > NX - 3 || j < 8 || j > NZ - 8) return;
      if (sites.some((o) => Math.abs(o.j - j) * dx < o.r + r + 1.5 && Math.abs(o.i - i) * dx < o.r + r + 0.5)) return;
      let U = 0,
        H = 0,
        E = 0,
        ax = 0,
        az = 0,
        n = 0;
      for (const [di, dj] of [
        [0, -1],
        [-1, 0],
        [1, 0],
        [-0.7, -0.7],
        [0.7, -0.7],
        [-1, 0.5],
        [1, 0.5],
      ]) {
        const m = idx(i + (di * (r + 1.0)) / dx, j + (dj * (r + 1.2)) / dx);
        if (!wet[m] || h[m] < 0.15) continue;
        U += Math.max(sp[m], jet[m]);
        H += h[m];
        E += absE(m);
        ax += bu[m];
        az += bv[m];
        n++;
      }
      if (n < 3) return;
      U /= n;
      H /= n;
      E /= n;
      let Uap = U;
      for (let t = 1; t <= 4; t++) Uap = Math.max(Uap, sp[idx(i, j - (r + 1.5 * t) / dx)]);
      const lee = idx(i, j + (r + 2) / dx);
      if (h[lee] < 0.2 && h[idx(i + r / dx, j + (r + 2) / dx)] < 0.2 && h[idx(i - r / dx, j + (r + 2) / dx)] < 0.2)
        return;
      const expo = ss(-1.0, -0.1, top - E);
      if (U < 0.5 || expo < 0.1) return;
      const x_ = C.x0[j | 0] + i * dx,
        al = Math.hypot(ax, az) || 1,
        fz = Math.max(az / al, 0.5),
        fx = clamp(ax / al, -1, 1),
        fl = Math.hypot(fx, fz);
      sites.push({
        i,
        j,
        r: clamp(r, 0.45, 3),
        U,
        H,
        fx: fx / fl,
        fz: fz / fl,
        expo,
        top: top - E,
        Uap,
        rnd: hash2(Math.round(x_ / 1.5), Math.round((C.Z0 + j * dx) / 1.5), seed),
      });
    };
    for (const [x, y, z, r] of C.boulders.filter((b) => b[3] >= 0.35).sort((a, b) => b[3] - a[3])) {
      const j = Math.floor((z - C.Z0) / dx);
      if (j < 0 || j >= NZ) continue;
      const i = (x - C.x0[j]) / dx - 0.5,
        k = idx(i, j);
      const top = Math.min(
        y + r,
        Math.max(C.bed[k], C.bed[idx(i + 1, j)], C.bed[idx(i - 1, j)], C.bed[idx(i, j + 1)], C.bed[idx(i, j - 1)]),
      );
      add(i, j, r * 0.8, top);
    }
    for (let j = 8; j < NZ - 8; j += cells(1))
      for (let i = 4; i < NX - 4; i++) {
        const k = j * NX + i;
        if (h[k] > 0.12) continue;
        let l = 1,
          r = 1;
        const lim = cells(5);
        while (l < lim && i - l > 0 && h[k - l] < 0.3) l++;
        while (r < lim && i + r < NX - 1 && h[k + r] < 0.3) r++;
        if (
          l < lim &&
          r < lim &&
          h[k - l] >= 0.3 &&
          h[k + r] >= 0.3 &&
          (l + r) * dx < 4.5 &&
          h[idx(i + (r - l) / 2, j - ((l + r) / 2 + 2 / dx))] > 0.3
        ) {
          add(i + (r - l) / 2, j, ((l + r) * dx) / 2, C.bed[k]);
          i += r;
        }
      }
    const groups = [];
    for (const o of sites) {
      const g = groups.find(
        (g) =>
          Math.abs(o.i - g.i0) * dx < g.r0 + o.r + 1.8 &&
          (o.j - g.j0) * dx < 2 * g.r0 + o.r + 3.5 &&
          (g.j0 - o.j) * dx < g.r0 + o.r + 2 &&
          g.n < 4,
      );
      if (!g) {
        groups.push({
          ...o,
          i0: o.i,
          j0: o.j,
          r0: o.r,
          lo: [o.i * dx - o.r, o.j * dx - o.r],
          hi: [o.i * dx + o.r, o.j * dx + o.r],
          n: 1,
        });
        continue;
      }
      g.n++;
      g.lo = [Math.min(g.lo[0], o.i * dx - o.r), Math.min(g.lo[1], o.j * dx - o.r)];
      g.hi = [Math.max(g.hi[0], o.i * dx + o.r), Math.max(g.hi[1], o.j * dx + o.r)];
      if (g.hi[0] - g.lo[0] > 6) g.n = 4;
      g.i = (g.lo[0] + g.hi[0]) / 2 / dx;
      g.j = mix(g.j0, (g.lo[1] + g.hi[1]) / 2 / dx, 0.7);
      g.r = Math.min(3, Math.max(g.r0, 0.42 * (g.hi[0] - g.lo[0]), 0.3 * (g.hi[1] - g.lo[1])));
      g.U = Math.max(g.U, o.U);
      g.Uap = Math.max(g.Uap, o.Uap);
      g.top = Math.max(g.top, o.top);
      g.expo = Math.max(g.expo, o.expo);
    }
    groups.sort((a, b) => a.j - b.j);
    for (const { i: oi, j: oj, i0, j0, r0, r, U, Uap, H, fx, fz, expo, top, rnd } of groups) {
      const Fr = U / Math.sqrt(G * Math.max(H, 0.2));
      const lam = clamp(0.64 * U * U + 0.8, 1.6, 4.5),
        kw = (2 * Math.PI) / lam;
      const len = clamp((6 + 7 * r) * (0.6 + 0.3 * U) * (0.75 + 0.5 * rnd), 7, 26);
      const spread =
        (Fr < 1 ? mix(0.3, 0.6, ss(0.3, 1, Fr)) : clamp(0.8 / Math.sqrt(Fr * Fr - 0.2), 0.4, 0.65)) * (0.8 + 0.4 * rnd);
      const str = expo * ss(0.6, 2.2, 0.5 * (U + Uap)) * (0.5 + 0.5 * Math.min(1, r / 1.2)) * (0.7 + 0.45 * rnd);
      const amp = Math.min(0.08 * lam, 0.04 * U * U + 0.08) * str;
      const span = (len * spread + r + 2) / dx;
      const tm = temper(0.5 * (U + Uap), r * 1.25, C.x0[oj | 0] + oi * dx, C.Z0 + oj * dx);
      tempers.push({ x: C.x0[oj | 0] + oi * dx, z: C.Z0 + oj * dx, r: r * 1.25, top, U: 0.5 * (U + Uap), ...tm });
      const nose = idx(i0 - (fx * (r0 + 0.6)) / dx, j0 - (fz * (r0 + 0.6)) / dx);
      if (top > 0 && wet[nose] && U > 1 && tm.amt > 0.5)
        cushions.push({ k: nose, fx, fz, U: Uap, s: sat(str * 1.2) * ss(1, 2.5, Uap) });
      const r2_ = hash2((rnd * 1e6) | 0, 1, seed + 17),
        r3_ = hash2((rnd * 1e6) | 0, 2, seed + 18),
        curl = (r2_ - 0.5) * 0.5,
        skewB = (r3_ - 0.5) * 0.9 * r;
      for (let j = Math.max(1, Math.floor(oj - (r + 3.5) / dx)); j <= Math.min(NZ - 2, Math.ceil(oj + len / dx)); j++) {
        const ic = oi + ((j - oj) * fx) / fz;
        for (let i = Math.max(1, Math.floor(ic - span)); i <= Math.min(NX - 2, Math.ceil(ic + span)); i++) {
          const k = j * NX + i;
          if (!wet[k]) continue;
          const px = (i - oi) * dx,
            pz = (j - oj) * dx,
            a = px * fx + pz * fz;
          const side0 = -px * fz + pz * fx,
            side = side0 - curl * r * ss(0, 4 * r + 2, a) * 1.2 - 0.03 * curl * Math.max(a, 0),
            b = Math.abs(side);
          if (a < 0.8 * r) {
            const dist = Math.hypot(a / 1.0, side / 1.25) - r,
              face = ss(0.8 * r, -0.6 * r, a);
            const rise =
              Math.exp(-(((dist - 0.15) / (0.7 + 0.35 * r)) ** 2)) *
              face *
              (top > -0.3 ? 1 : 0.6) *
              (0.75 + 0.35 * Math.exp(-(((side - skewB) / (r + 0.3)) ** 2)));
            const fore = 0.35 * Math.exp(-(((dist - 1.9 - 0.5 * r) / 0.5) ** 2)) * face;
            bow[k] = Math.max(bow[k], (rise + fore) * Math.min(0.5, 0.12 + 0.07 * Uap * Uap) * (0.5 + 0.5 * str));
            const lip =
              Math.exp(-(((dist - 0.1) / 0.3) ** 2)) *
              ss(-0.2 * r, -1.0 * r, a) *
              Math.exp(-(((side - skewB) / (0.7 * r + 0.2)) ** 2)) *
              ss(1.8, 3.2, Uap) *
              (rnd > 0.45 ? 1 : 0.3);
            wkFoam[k] = Math.max(wkFoam[k], sat(lip * 0.8 * tm.amt));
            wkTurb[k] = Math.max(wkTurb[k], Math.min(1, 1.3 * (rise + fore)));
          }
          if (a < -0.2 * r || a > len) continue;
          const ap = Math.max(a, 0);
          const fade = Math.pow(1 - ap / len, 1.2) * ss(-0.4 * r, 0.2, a);
          const arm = 0.9 * r + 0.2 + ap * spread,
            w = 0.5 + 0.15 * r + 0.04 * ap;
          const d = b - arm,
            onArm = Math.exp((-d * d) / (w * w));
          const cw = 0.75 * r + 0.3 + 0.04 * ap,
            inCore = Math.exp((-b * b) / (cw * cw)) * ss(0, 0.6 * r + 0.2, a);
          wave[k] +=
            amp *
            fade *
            ((0.3 + 1.2 * vnoise(ap / 4 + rnd * 20, side / 6, seed + 5)) *
              Math.exp((-d * d) / (2.5 * w * w)) *
              Math.cos(d * kw) -
              inCore *
                ss(0.1, 0.7, fade) *
                Math.cos(ap * kw + 1.5 * vnoise(ap / 3, rnd * 40, seed)) *
                (0.3 + 1.2 * vnoise(side / 1.5 + rnd * 30, ap / 3, seed + 3)));
          const br = 0.45 + 1.0 * ss(0.25, 0.75, vnoise(ap / 2.2 + rnd * 50, side / 1.5 + 9, seed + 41));
          const train = 0.85 + 0.15 * Math.cos(ap * kw * 0.7 + rnd * 9);
          const q = ap / ((2.5 + 4 * r) * (0.6 + 0.25 * U));
          const asym = tm.amt <= 0 ? 0 : -side * tm.side > 0 ? 1.1 : tm.amt > 0.9 ? 0.6 : 0.1;
          const close = r * (0.95 - 0.55 * ss(0, (side > 0 ? 1.8 + 2 * r2_ : 3.8 - 2 * r2_) * r + 1, ap));
          const e1 = (b - close - 0.25 * (vnoise(ap / 2, rnd * 9 + Math.sign(side), seed) - 0.5)) / (0.5 + 0.08 * ap),
            shearL = Math.exp(-e1 * e1) * asym;
          const bt = side + tm.side * 0.5 * r * (tm.amt < 0.9 ? 1 : 0),
            tail =
              (0.5 + 0.5 * tm.amt) *
              (tm.amt > 0 ? 1 : 0) *
              Math.exp((-bt * bt) / ((0.6 * r + 0.5) ** 2 * (1 + q))) *
              ss(0.6 * r, 1.6 * r + 0.6, a);
          const born = ss(-0.2 * r, 0.6 * r, a);
          wake[k] = Math.max(
            wake[k],
            sat(
              str *
                fade *
                born *
                train *
                (1.15 * shearL * mix(1, br, 0.7) * ss(0.9, 0.15, q) +
                  1.25 * tail * mix(1, br, 0.8) * ss(1.0 + 0.4 * rnd, 0.3, q)),
            ),
          );
          const edge2 = (b - cw) / (0.4 + 0.04 * ap),
            seam = Math.exp(-edge2 * edge2) * asym;
          wkFoam[k] = Math.max(
            wkFoam[k],
            sat(1.2 * tm.amt * str * fade * born * Math.max(shearL, 0.9 * seam, 0.5 * inCore * fade)),
          );
          wkSeed[k] = Math.max(wkSeed[k], str * seam * ss(0.3, 0.6, fade) * ss(0.8, 0.5, fade));
          wkTurb[k] = Math.max(wkTurb[k], sat(1.5 * str) * Math.sqrt(fade) * (b < arm ? 1 : onArm));
        }
      }
    }
  }
  const ledge = F(),
    tongueM = F();
  const raw = F(),
    thr = F(),
    rawT = F();
  for (let j = c8(); j < NZ - c8(); j++) {
    const up_ = cells(2.5),
      lim_ = Math.min(0.5, 0.2 * (1 + 6 * Math.min(P.slope[j], 0.3))),
      rd = level[j - up_] - level[j];
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (wet[k] && rd + C.dl[k - up_ * NX] - C.dl[k] > lim_)
        thr[k] = ss(
          0.34,
          0.66,
          0.75 * vnoise(X(k) / 6, Zf(k) / 9, seed + 57) + 0.25 * vnoise(X(k) / 2.4, Zf(k) / 6, seed + 58),
        );
    }
  }
  for (let j = c8(); j < NZ - c8(); j++) {
    const g0 = P.slope[j];
    for (let i = 2; i < NX - 2; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      const a = k - cells(2.5) * NX,
        dn = wet[a] ? absE(a) - absE(k) : level[j - cells(2.5)] - level[j];
      const b = k + cells(1.5) * NX,
        fw = wet[b] ? absE(k) - absE(b) : 0;
      const excess = dn / 2.5 - g0 * 0.9;
      const foot =
        excess <= 0.05 || dn <= 0.18
          ? 0
          : ss(0.05, 0.2, excess) * ss(0.18, 0.5, dn) * ss(0.25, -0.02, fw / 1.5 - dn / 2.5);
      if (foot > 0) {
        const lagD = cells(0.01 + (0.3 + 2.4 * thr[k] * thr[k]) * (0.6 + 0.8 * Math.min(dn, 1.5)) * 0.8) - 1;
        const m = k + lagD * NX;
        if (m < N && wet[m]) rawT[m] = thr[k];
        raw[m] = Math.max(
          raw[m],
          foot * (0.95 + 0.5 * ss(0.25, 1.5, dn)) * (0.5 + 0.9 * thr[k]) * (0.7 + 0.4 * ss(0.1, 0.7, h[k])),
        );
      }
      const up = k + cells(3) * NX;
      if (wet[up]) tongueM[k] = ss(0.1, 0.35, (absE(k) - absE(up)) / 3 - g0 * 0.9) * (1 - foot);
    }
  }
  function c8() {
    return cells(8);
  }
  for (let j = 1; j < NZ; j++)
    for (let i = 1; i < NX - 1; i++) {
      const k = j * NX + i;
      if (wet[k]) {
        const up = k - NX;
        if (wet[up] && ledge[up] > 0.03 && raw[k] < ledge[up]) {
          rawT[k] = Math.max(rawT[k], rawT[up]);
          ledge[k] = Math.max(
            raw[k],
            ledge[up] * Math.exp(-dx / (1.2 + 1.8 * rawT[k] + 1.6 * vnoise(X(k) / 2.3, Zf(k) / 8, seed + 56))),
          );
        } else ledge[k] = raw[k];
      }
    }
  blur(ledge, NX, NZ, 1, 2, wet);
  for (let k = 0; k < N; k++) ledge[k] *= 1.15;
  for (const f of C.falls) {
    const reach = clamp(4 + 1.1 * f.D, 5, 14);
    for (let j = f.a; j < Math.min(NZ - 1, f.b + cells(reach)); j++)
      for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i;
        if (!wet[k]) continue;
        const d = (j - f.b) * dx,
          nz = vnoise(X(k) / 2.5, Zf(k) / 2.5, seed + 59);
        ledge[k] =
          d < 0
            ? mix(ledge[k], f.ramp ? 0.2 + 0.4 * nz : 0.6, ss(0, 0.3, (j - f.a) / (f.b - f.a)))
            : Math.max(ledge[k], sat(1.3 * (1 - d / reach) * (0.9 + 0.5 * nz)));
      }
  }
  const rapid = F(),
    rapidT = F();
  {
    const act = new Float64Array(NZ);
    for (let j = 0; j < NZ; j++) {
      let m = 0,
        n = 0;
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (wet[k]) {
          n++;
          m += Math.max(ledge[k], C.stepKick[k], wake[k]) > 0.35 ? 1 : 0;
        }
      }
      act[j] = n ? m / n : 0;
    }
    const gs = smooth1(P.slope, cells(10));
    let s = 10 + 14 * hash2(0, 1, seed + 301);
    const span = cells(4);
    while (s < NZ * dx - 20) {
      const Rr = rng(1 + Math.floor(hash2(Math.floor(s / 2), 9, seed + 301) * 1e6));
      let placed = false;
      const j0 = Math.round(s / dx),
        g = gs[j0];
      let busy = 0,
        rows = 0;
      for (let j = j0 - span; j <= j0 + span; j++) {
        busy += act[j];
        rows++;
      }
      if (
        g > 0.14 &&
        busy / rows < 0.25 &&
        !C.falls.some((f) => j0 > f.a - cells(20) && j0 < f.b + cells(20)) &&
        C.virt < 0.5
      ) {
        let bi = -1,
          bq = 0,
          wid = 0;
        for (let i = 0; i < NX; i++) {
          const k = j0 * NX + i;
          if (!wet[k]) continue;
          wid += dx;
          const q = Us[k] * Math.min(hs[k], 1.2);
          if (q > bq) {
            bq = q;
            bi = i;
          }
        }
        if (bi >= 0 && wid > 4 && bq > 0.8) {
          placed = true;
          const U = Math.max(Us[j0 * NX + bi], 1.5),
            lam = clamp(1.6 + 0.5 * U * U, 2.2, 4.2),
            nw = 2 + Math.floor(Rr() * 3.5),
            hw = clamp(wid * (0.2 + 0.16 * Rr()), 1.6, 4.5);
          const str = (0.55 + 0.4 * ss(0.04, 0.12, g)) * (0.8 + 0.3 * Rr()),
            ph = Rr() * 50,
            bowS = 0.15 + 0.2 * Rr(),
            len = lam * nw;
          const ic = bi + ((Rr() - 0.5) * hw) / dx;
          const dr = clamp(bu[j0 * NX + bi] / Math.max(bv[j0 * NX + bi], 0.5), -0.6, 0.6);
          for (let j = Math.max(2, j0 - cells(2)); j < Math.min(NZ - 2, j0 + Math.ceil((len + 4) / dx)); j++)
            for (let i = Math.max(2, Math.floor(ic - (3 * hw) / dx)); i < Math.min(NX - 2, ic + (3 * hw) / dx); i++) {
              const k = j * NX + i;
              if (!wet[k]) continue;
              const a = (j - j0) * dx,
                b = (i - ic - (j - j0) * dr) * dx + 0.6 * (vnoise(a / 3, ph, seed) - 0.5);
              const aa = a - (bowS * b * b) / hw,
                env =
                  ss(-1, lam, a) *
                  (1 - ss(len * 0.4, len + 3, a)) *
                  Math.exp(-(b * b) / (hw * hw * (1 - 0.4 * sat(a / len))));
              const wv = Math.cos((2 * Math.PI * aa) / lam + 1.2 * vnoise(b / 2 + ph, a / 4, seed));
              const lane_ = 0.45 + 0.9 * ss(0.3, 0.7, vnoise(b / 2.6 + ph, a / 4, seed + 9));
              wave[k] += 0.16 * env * str * wv;
              crestN[k] = mix(crestN[k], wv, sat(env * 1.5));
              rapid[k] = Math.max(rapid[k], sat(env * 1.5 * str * lane_ * (0.35 + 0.75 * ss(-0.3, 0.7, wv))));
              rapidT[k] = Math.max(rapidT[k], sat(env * 1.6));
            }
        }
      }
      s += placed ? 10 + Rr() * 14 : 2 + Rr() * 3;
    }
  }
  const src = F(),
    en = F();
  for (let j = 2; j < NZ - 2; j++)
    for (let i = 2; i < NX - 2; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      const x = X(k),
        z = Zf(k),
        U = Math.max(sp[k], jet[k]),
        Fr = Math.max(0.5 * (fr[k] + frSm[k]), U / Math.sqrt(G * Math.max(h[k], 0.15)));
      const drop0 = Math.max(ledge[k], 1.1 * C.stepKick[k]);
      const rock = Math.max(0.3 * ss(0.6, 1.0, hit[k]) * ss(0.1, 0.3, P.slope[j] + 0.05), wake[k] * 1.3);
      const feat = drop0 + rock - 0.6 * Math.min(drop0, rock);
      if (feat <= 0.02 && P.slope[j] <= 0.09) continue;
      const patch = 0.7 * vnoise(x / 7, z / 3.5, seed + 53) + 0.3 * vnoise(x / 3, z / 2, seed + 51);
      const gate = ss(0.5, 1.2, Math.max(U, amb[k]));
      const thread = ss(1.0, 1.5, U / (amb[k] + 0.1));
      const ahead = idx(i, j + 4 / dx),
        back = idx(i, j - 4 / dx);
      const accel = (wet[ahead] ? bv[ahead] : bv[k]) - (wet[back] ? bv[back] : bv[k]);
      const tongue = ss(-0.1, 0.6, accel) * ss(0.5, 1.1, h[k]);
      const strength = sat(
        0.35 * ss(0.1, 0.3, P.slope[j]) +
          0.6 * ss(0.45, 1.3, Fr) +
          0.4 * ss(2, 12, loss[k]) +
          0.6 * ss(0.12, 0.5, fall[k]) +
          0.35 * ss(1.9, 3.2, U) * ss(0.25, 0.6, Fr) -
          0.4 * tongue,
      );
      const merit =
        (patch - 0.5) * 1.8 +
        0.5 * (ss(0.1, 0.9, crestN[k]) - 0.4) +
        0.1 * (thread - 0.5) -
        0.3 +
        0.4 * ss(0.08, 0.3, P.slope[j]);
      const c = ss(0.0, 0.25, merit + 0.85 * strength - 0.48) * ss(0.1, 0.4, strength);
      const stepping = C.virt * ss(0.025, 0.05, P.slope[j]);
      const run =
        c *
        (0.3 + 0.5 * strength) *
        (1 - 0.6 * stepping) *
        ss(0.09, 0.18, P.slope[j]) *
        (1 - tongueM[k]) *
        (0.45 + 0.8 * ss(0.08, 0.3, P.slope[j]));
      en[k] =
        (Math.max(feat, run) + 0.2 * run * feat) * (0.4 + 0.6 * gate) * (feat + run > 0.02 ? 0.75 + 0.5 * patch : 0);
      src[k] = 0;
    }
  {
    const g0 = blur(new Float32Array(en), NX, NZ, cells(1.8), cells(0.6), wet, 2);
    for (let k = 0; k < N; k++) if (wet[k]) en[k] = 0.7 * g0[k] * 1.35 + 0.3 * en[k] * (g0[k] > 0.05 ? 1 : 0);
  }
  {
    const blk = cells(12),
      nb = Math.ceil(NZ / blk),
      th = new Float64Array(nb);
    for (let b = 0; b < nb; b++) {
      const vals = [];
      let gs = 0,
        gn = 0;
      for (let j = Math.max(0, (b - 1) * blk); j < Math.min(NZ, (b + 2) * blk); j += 2) {
        gs += P.slope[j];
        gn++;
        for (let i = 0; i < NX; i += 2) if (wet[j * NX + i]) vals.push(en[j * NX + i]);
      }
      const g = gn ? gs / gn : 0,
        target =
          (0.02 + 0.13 * ss(0.012, 0.04, g) + 0.1 * ss(0.04, 0.1, g) - 0.15 * ss(0.1, 0.25, g)) *
          1.05 *
          0.95 *
          (C.coverScale || 1);
      const sv_ = Float64Array.from(vals).sort();
      th[b] = vals.length
        ? clamp(sv_[vals.length - 1 - Math.floor(Math.min(0.99, target) * (vals.length - 1))], 0.2, 1.0)
        : 0.3;
    }
    const ths = smooth1(th, 1);
    for (let j = 0; j < NZ; j++) {
      const f = clamp(j / blk - 0.5, 0, Math.max(0, nb - 1.001)),
        b = f | 0,
        t0 = mix(ths[b], ths[Math.min(nb - 1, b + 1)], f - b);
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (en[k] > 0) src[k] = ss(t0 - 0.05, t0 + 0.25, en[k]);
      }
    }
  }
  const crowd = blur(new Float32Array(src), NX, NZ, cells(2), cells(3), wet, 1);
  for (let k = 0; k < N; k++)
    if (src[k] > 0) {
      const over = ss(0.3, 0.7, crowd[k]);
      src[k] *= mix(
        1,
        0.25 +
          0.85 *
            ss(
              0.38,
              0.62,
              0.6 * vnoise(X(k) / 7, Zf(k) / 3.5, seed + 65) + 0.4 * vnoise(X(k) / 3.5, Zf(k) / 2, seed + 63),
            ),
        over,
      );
      src[k] = sat(src[k]);
    }
  for (const f of C.falls)
    for (let k = f.a * NX; k < Math.min(N, (f.b + cells(4 + 0.7 * f.D)) * NX); k++)
      if (wet[k]) src[k] = Math.max(src[k], sat(ledge[k]) * 0.95);
  for (const f of C.falls) for (let k = f.a * NX; k < f.b * NX; k++) src[k] = sat(ledge[k]);
  for (const f of C.falls)
    for (let j = Math.max(0, f.a - cells(16)); j < f.a; j++)
      for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i;
        if (!wet[k]) continue;
        const near = ss(16, 2, (f.a - j) * dx),
          nz = vnoise(X(k) / 1.8, Zf(k) / 4, seed + 64);
        src[k] = Math.max(src[k], 0.75 * near * ss(0.4, 0.65, nz));
        rapidT[k] = Math.max(rapidT[k], 0.8 * near);
      }
  const tsrc = F();
  for (let j = 2; j < NZ - 2; j++)
    for (let i = 2; i < NX - 2; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      const l = wet[k - 2] ? v[k - 2] : 0.3 * v[k],
        r = wet[k + 2] ? v[k + 2] : 0.3 * v[k];
      const sh = Math.abs(r - l) / (4 * dx);
      wkTurb[k] = Math.max(wkTurb[k], rapidT[k]);
      tsrc[k] = sat(
        ss(0.5, 1.4, frSm[k]) * 0.4 +
          ss(1.6, 3.2, jet[k]) * 0.2 +
          ss(0.2, 1.0, sh) * 0.25 +
          0.6 * src[k] +
          0.8 * wkTurb[k],
      );
    }
  const carry = (S0, life, gain, meander, latMix, sd = 0, vmin = 0.3) => {
    const o = F();
    let a = new Float32Array(NX),
      b = new Float32Array(NX);
    for (let j = 0; j < NZ; j++) {
      const z = C.Z0 + j * dx;
      let idle = true;
      for (let i = 0; i < NX; i++)
        if (a[i] !== 0) {
          idle = false;
          break;
        }
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        b[i] = 0;
        if (!wet[k] || (idle && S0[k] === 0)) continue;
        const vv = Math.max(v[k], vmin),
          x = C.x0[j] + i * dx;
        const w =
          meander *
          (2.2 * (vnoise(x / 5, z / 6, seed + 71 + sd) - 0.5) + 1.4 * (vnoise(x / 1.8, z / 2.4, seed + 72 + sd) - 0.5));
        const xi = clamp(i - clamp(u[k] / vv, -2, 2) - w, 0, NX - 1.001),
          i0 = xi | 0,
          t = xi - i0;
        let c = a[i0] * (1 - t) + a[i0 + 1] * t;
        const dt = dx / vv;
        if (c !== 0) c *= Math.exp(-dt / (life * (0.4 + 1.3 * vnoise(x / 4, z / 11, seed + 73 + sd))));
        const s0 = S0[k] * gain;
        b[i] = c > s0 ? c : c + (s0 - c) * Math.min(1, dx * 1.2);
      }
      for (let it = 0; it < latMix; it++) {
        let p = b[0];
        for (let i = 1; i < NX - 1; i++) {
          const c = b[i],
            k = j * NX + i;
          b[i] = c + 0.22 * ((wet[k - 1] ? p : c) + (wet[k + 1] ? b[i + 1] : c) - 2 * c);
          p = c;
        }
      }
      o.set(b, j * NX);
      [a, b] = [b, a];
    }
    return o;
  };
  const white = F(),
    trail = F(),
    heapB = F(),
    bands = [];
  let gentle = new Float64Array(NZ);
  const hold_ = new Float32Array(N);
  {
    const zr = (j) => j * dx - C.mid;
    const lo = new Float64Array(NZ),
      hi = new Float64Array(NZ),
      rowA = new Float64Array(NZ);
    for (let j = 0; j < NZ; j++) {
      let best = 0,
        st_ = -1,
        a = C.lo[j],
        b = C.hi[j],
        n = 0,
        gap = 0,
        sum = 0,
        cnt = 0;
      const tol = cells(2.5);
      for (let i = 0; i <= NX + tol; i++) {
        const k = j * NX + i,
          w = i < NX && wet[k] && h[k] > 0.12;
        if (w) {
          n++;
          if (st_ < 0) {
            st_ = i;
            sum = 0;
          }
          gap = 0;
          sum += h[k] * dx;
          cnt = i;
        } else if (st_ >= 0 && ++gap > tol) {
          if (sum > best) {
            best = sum;
            a = st_;
            b = cnt;
          }
          st_ = -1;
        }
      }
      lo[j] = a;
      hi[j] = b;
      rowA[j] = n * dx * dx;
    }
    const loS = smooth1(smooth1(lo, cells(3)), cells(3)),
      hiS = smooth1(smooth1(hi, cells(3)), cells(3));
    const rj = (j) => clamp(Math.round(j), 0, NZ - 1);
    const at = (j, f) => {
      const r = rj(j);
      return mix(loS[r], hiS[r], f);
    };
    const frAt = (i, j) => {
      const r = rj(j);
      return (i - loS[r]) / Math.max(hiS[r] - loS[r], 1);
    };
    const key = (i, j, salt) =>
      rng(1 + Math.floor(hash2(Math.floor(X(idx(i, j)) / 4), Math.floor(zr(j) / 4), seed + salt) * 1e6));
    const inFall = (j) => C.falls.some((f) => j > f.a - cells(6) && j < f.b + cells(10));
    const gS = smooth1(smooth1(P.slope, cells(8)), cells(8));
    const T0 = (k) => level[(k / NX) | 0] + C.dl[k] + C.lift[k];
    const w2 = cells(2),
      w12 = cells(12),
      step = new Float64Array(NZ),
      dec = new Float64Array(NZ),
      Um = new Float64Array(NZ);
    for (let j = w2; j < NZ - w2; j++) {
      let s = 0,
        n = 0,
        uu = 0;
      const bg = (level[Math.max(0, j - w12)] - level[Math.min(NZ - 1, j + w12)]) / (2 * w12 * dx);
      for (let i = Math.max(1, lo[j] | 0); i <= Math.min(NX - 2, hi[j]); i++) {
        const k = j * NX + i;
        if (!wet[k]) continue;
        s += T0(k - w2 * NX) - T0(k + w2 * NX);
        uu += Math.max(bv[k], 0);
        n++;
      }
      Um[j] = n ? uu / n : 0;
      if (n) step[j] = Math.max(0, s / n - Math.min(bg, 0.25) * 0.75 * 2 * w2 * dx);
    }
    const UmS = smooth1(Um, cells(2)),
      w6 = cells(6);
    for (let j = w6; j < NZ - w6; j++) dec[j] = Math.max(0, UmS[j - w6] - UmS[j + cells(3)]);
    const colQ = (i, j) => {
      let q = 0;
      for (let d = cells(6); d >= 0; d -= 2) {
        const k = idx(i, j - d);
        if (wet[k]) q += Math.max(bv[k], 0.5 * jet[k]) * Math.min(h[k], 1.6) * dx;
      }
      return q;
    };
    const cand = [];
    const sep = cells(5);
    for (let j = w2 + cells(6); j < NZ - w2 - cells(10); j++) {
      const s = step[j];
      if (s < 0.22 || inFall(j)) continue;
      let pk = true;
      for (let d = 1; d <= sep && pk; d++) if (step[j - d] > s || step[j + d] >= s) pk = false;
      if (pk) cand.push({ s: 1.9 + 1.1 * Math.min(s, 1.6), j, d: s, kind: 'drop' });
    }
    for (let j = cells(10); j < NZ - cells(10); j++) {
      const s = dec[j];
      if (s < 0.7 || inFall(j)) continue;
      let pk = true;
      for (let d = 1; d <= cells(7) && pk; d++) if (dec[j - d] > s || dec[j + d] >= s) pk = false;
      if (pk) cand.push({ s: 1.6 + 0.4 * Math.min(s, 2.5), j, d: 0.3 + 0.3 * Math.min(s, 2.5), kind: 'jump' });
    }
    {
      const gG = smooth1(P.slope, cells(18)),
        uG = smooth1(UmS, cells(6));
      for (let j = 0; j < NZ; j++)
        gentle[j] =
          (1 - ss(0.13, 0.2, gG[j])) *
          (1 - 0.6 * ss(2.2, 3.2, uG[j])) *
          (1 - 0.35 * ss(0.08, 0.11, gG[j]) * ss(28, 18, (hiS[j] - loS[j]) * dx));
      for (const f of C.falls) for (let j = f.b; j < NZ; j++) gentle[j] *= ss(25, 60, (j - f.b) * dx);
      gentle = smooth1(gentle, cells(4));
    }
    const heavyL = [],
      cross = cand.filter((c) => (c.kind === 'drop' || c.kind === 'jump') && c.d > mix(0.2, 0.4, gentle[c.j]));
    for (const c of cross) c.rank = c.s + 0.5 * hash2(Math.floor(zr(c.j) / 4), 3, seed + 709);
    for (const c of [...cross].sort((a, b) => b.rank - a.rank)) {
      const reach = 17 + 14 * hash2(Math.floor(zr(c.j) / 4), 5, seed + 709);
      c.heavy = !heavyL.some((o) => Math.abs(o.j - c.j) * dx < Math.max(12, 0.5 * (reach + o.reach)));
      c.reach = reach;
      if (c.heavy) {
        heavyL.push(c);
        c.s += 1;
      }
    }
    cand.sort((a, b) => b.s - a.s || a.j - b.j);
    const used = new Float64Array(NZ);
    const strand = (i0, j0, len, hw, amp, slant, R, o = {}) => {
      slant *= 0.6;
      let i = i0;
      const ph = R() * 100,
        gapF = o.gap ?? 0.7,
        grow = o.grow ?? 0.15,
        bend = o.bend ?? 0.6,
        wob = o.wob ?? 0.05;
      const jS = Math.floor(j0);
      let area = 0;
      for (let d = -hw; d < len; d += dx * 0.5) {
        const j = Math.round(jS + d / dx);
        if (j < 2 || j >= NZ - 2) continue;
        const k0 = idx(i, j);
        if (d > 0) {
          const fl = wet[k0] ? clamp(bu[k0] / Math.max(bv[k0], 0.8), -0.5, 0.5) : 0;
          const aim = o.to && o.to.j > j ? clamp((o.to.i - i) / Math.max(o.to.j - j, 4), -0.3, 0.3) : 0;
          const s =
            (o.to ? aim + 0.4 * fl : fl + slant * (1 - bend * sat(d / len))) +
            wob * (vnoise(ph, d / 5, seed + 801) - 0.5) * 3;
          i += s * 0.5;
          if (!wet[idx(i, j)]) {
            const sgn = i + 3 < NX && wet[idx(i + 3, j)] ? 1 : -1;
            i += sgn * 0.6;
          }
        }
        const f = Math.max(d, 0) / len;
        const nz = vnoise(ph + 7, d / (2.5 + hw), seed + 802),
          nz2 = vnoise(ph + 3, d / 1.1, seed + 803);
        const w =
          hw *
          0.8 *
          (o.kind === 'run' ? 0.65 + 0.6 * vnoise(ph + 11, d / 7, seed + 804) : 1) *
          (0.75 + grow * f * 2 + 0.5 * (nz - 0.5) + (o.bulge ?? 0.4) * Math.exp(-Math.max(d, 0) / 2.5));
        const env = Math.pow(1 - f, o.fade ?? 0.8) * (1 + 0.35 * Math.exp(-f * 5));
        const brkn = mix(1, 0.15 + 1.15 * ss(0.3, 0.62, nz * 0.7 + nz2 * 0.3), gapF * ss(0, 0.35, f) + (o.gap0 ?? 0));
        const A0 = amp * env * brkn;
        const n = Math.ceil((w * 2) / dx);
        for (let q = Math.max(1, Math.floor(i - n)); q <= Math.min(NX - 2, Math.ceil(i + n)); q++) {
          const k = j * NX + q;
          if (!wet[k]) continue;
          const e = ((q - i) * dx) / w;
          let g = Math.exp(-0.5 * e * e * e * e - 0.55 * e * e);
          if (d < 0) g *= Math.exp(-((d / (hw * 0.7)) ** 2));
          const val = sat(A0 * g * 1.25);
          if (val > 0.35 && white[k] <= 0.35) area += dx * dx;
          if (val > white[k]) white[k] = val;
          if (g * sat(amp) > trail[k]) trail[k] = g * sat(amp * env);
        }
      }
      const jj = rj(j0 + len / dx / 2),
        m = cells(len);
      for (let q = (-m / 2) | 0; q < m / 2; q++) if (jj + q > 0 && jj + q < NZ) used[jj + q] += area / m;
      bands.push({ i: i0, j: j0, wl: hw, wr: hw, L: len, kind: o.kind || 's', z: zr(j0), area });
      return area;
    };
    const en1 = new Float64Array(NZ);
    for (const c of cross) {
      const w = c.heavy ? 1.0 : 0.3,
        R0 = c.heavy ? 16 : 7,
        up0 = c.heavy ? 5 : 3;
      for (let j = rj(c.j - up0 / dx); j < rj(c.j + (2 * R0) / dx); j++) {
        const d = (j - c.j) * dx;
        en1[j] = Math.max(en1[j], w * (d < 0 ? ss(-up0, 1, d) : Math.exp(-((d / R0) ** 2))));
      }
    }
    const vary = (j) => 0.55 + 0.9 * ss(0.3, 0.7, vnoise(zr(j) / 23, 1.5, seed + 810));
    const wrap = (j) =>
      (0.03 + 0.13 * ss(0.01, 0.045, gS[j]) + 0.05 * ss(0.05, 0.1, gS[j]) + 0.08 * ss(0.11, 0.22, gS[j])) *
      (0.45 + 1.25 * en1[j]) *
      vary(j) *
      mix(1, 0.75, gentle[j]) *
      LEAP_COVER *
      (C.coverScale || 1);
    const fillL = (j) => {
      let a = 0,
        u_ = 0;
      const W = cells(12);
      for (let q = Math.max(0, j - W); q < Math.min(NZ, j + W); q++) {
        a += rowA[q];
        u_ += used[q];
      }
      return a ? u_ / a : 0;
    };
    const obs = [];
    for (const o of tempers) {
      const j = rj((o.z - C.Z0) / dx);
      obs.push({ j, i: (o.x - C.x0[j]) / dx, r: o.r * 0.8, U: o.U, top: o.top, w: 1 });
    }
    for (const [x, y, z, r] of C.boulders) {
      const j = Math.floor((z - C.Z0) / dx);
      if (j < 8 || j >= NZ - 8 || r < 0.3) continue;
      const i = (x - C.x0[j]) / dx,
        k = idx(i + (r + 0.8) / dx, j),
        k2 = idx(i - (r + 0.8) / dx, j),
        kk = wet[k] ? k : k2;
      if (!wet[kk] || obs.some((o) => Math.hypot(o.i - i, o.j - j) * dx < o.r + r + 0.8)) continue;
      const top = y + r - absE(kk);
      if (top < -1.6) continue;
      obs.push({ j, i, r: clamp(r * 0.8, 0.4, 2.5), U: Math.max(sp[kk], jet[kk]), top, w: 0.8 });
    }
    {
      const knob = F(),
        bedM = blur(
          Float32Array.from(P.solid, (b, k) => b - level[(k / NX) | 0] - C.dl[k]),
          NX,
          NZ,
          cells(2.5),
          cells(4),
          wet,
          1,
        );
      for (let k = 0; k < N; k++) if (wet[k]) knob[k] = P.solid[k] - level[(k / NX) | 0] - C.dl[k] - bedM[k];
      const ks = blur(knob, NX, NZ, 1, 1, wet),
        s2 = cells(1.5),
        kn = [];
      for (let j = 8; j < NZ - 8; j += 1)
        for (let i = s2; i < NX - s2; i++) {
          const k = j * NX + i,
            e = ks[k];
          if (e < 0.08 || !wet[k]) continue;
          if (ks[k - s2] > e || ks[k + s2] >= e || ks[k - s2 * NX] > e || ks[k + s2 * NX] >= e) continue;
          const f = frAt(i, j);
          if (f < 0.12 || f > 0.88) continue;
          kn.push({ j, i, r: 0.6 + Math.min(1, e * 1.5), U: Math.max(sp[k], jet[k]), top: -0.5, w: 0.6 + e });
        }
      kn.sort((a, b) => b.w - a.w);
      for (const o of kn) {
        if (obs.some((p) => Math.hypot(p.i - o.i, p.j - o.j) * dx < 3)) continue;
        obs.push({ ...o, w: 0.55 });
      }
    }
    const boilK = [];
    const boil = (i0, j0, rw, rl, amp, ang, R, puff = 1) => {
      rw *= 0.85;
      rl *= 1.05;
      ang *= 0.8;
      const ph = R() * 50,
        ca = Math.cos(ang),
        sa = Math.sin(ang),
        n = Math.ceil((Math.max(rw, rl) * 2.6) / dx);
      let area = 0;
      const lobes = [0, 1, 2, 3].map((m) => ({
        b: m ? (R() - 0.5) * 1.1 * rw : 0,
        a: m ? (R() - 0.2) * 1.6 * rl : 0,
        s: m ? 0.45 + 0.35 * R() : 0.8,
      }));
      for (let j = Math.max(1, Math.floor(j0 - n)); j < Math.min(NZ - 1, j0 + n); j++)
        for (let i = Math.max(1, Math.floor(i0 - n)); i < Math.min(NX - 1, i0 + n); i++) {
          const k = j * NX + i;
          if (!wet[k]) continue;
          const x = (i - i0) * dx,
            z = (j - j0) * dx,
            b = x * ca - z * sa,
            a = x * sa + z * ca;
          let g = 0;
          for (const l of lobes) {
            const eb = (b - l.b) / (rw * l.s),
              da = a - l.a,
              ea = da / (rl * l.s * (da < 0 ? 0.7 : 1.3));
            g = Math.max(g, Math.exp(-(eb * eb + ea * ea) * 1.3));
          }
          if (g < 0.05) continue;
          const val = sat(amp * 1.5 * g * (0.75 + 0.5 * vnoise(b / 1.3 + ph, a / 1.8, seed + 850)));
          if (val > 0.35 && white[k] <= 0.35) area += dx * dx;
          if (val > white[k]) white[k] = val;
          heapB[k] = Math.max(heapB[k], g * puff);
          trail[k] = Math.max(trail[k], val);
        }
      const m = cells(rl * 2);
      for (let q = 0; q < m; q++) used[rj(j0 - m / 2 + q)] += area / m;
      bands.push({ i: i0, j: j0, wl: rw, wr: rw, L: rl, kind: 'boil', z: zr(j0), area });
      return area;
    };
    for (const o of obs) {
      o.R = key(o.i, o.j, 91);
    }
    for (const o of obs) {
      let U = 0;
      for (const s of [-1, 1, -1.6, 1.6, -2.4, 2.4])
        for (const a of [-1, 1]) {
          const k = idx(o.i + (s * (o.r + 0.8)) / dx, o.j + (a * o.r) / dx);
          if (wet[k]) U = Math.max(U, Us[k]);
        }
      o.hit =
        o.w < 0.8
          ? 0
          : ss(-0.12, 0.2, o.top) *
            ss(2.5, 3.3, U) *
            ss(0.8, 1.6, o.r) *
            Math.max(ss(1.1, 1.8, UmS[o.j]), 0.6 * ss(0.085, 0.11, gS[o.j]));
      o.force =
        o.w < 0.6
          ? 0.5 * ss(2.6, 3.6, U) * ss(0.8, 0.4, h[idx(o.i, o.j)])
          : ss(-0.8, -0.2, o.top) * ss(1.2, 2.8, U) * (0.55 + 0.45 * ss(0.5, 1.4, o.r));
    }
    for (const o of obs)
      o.s =
        1.2 * gentle[o.j] * o.force +
        1.0 * o.hit +
        2.0 * o.w +
        0.5 * Math.min(o.r, 2) +
        0.2 * Math.min(o.U, 4) +
        0.5 * en1[o.j] +
        0.8 * o.R() +
        (o.top > 0 ? 0.5 : 0);
    obs.sort((a, b) => b.s - a.s);
    const done = [];
    const nearF = (j) => {
      let d = 1e9;
      for (const f of C.falls) if (j > f.b) d = Math.min(d, (j - f.b) * dx);
      return d;
    };
    const lim = (j) => wrap(j) * (0.7 + 0.8 * ss(80, 35, nearF(j)));
    const busyAt = (i, j, gap) => done.some((p) => Math.hypot((p.i - i) * 0.75, (p.j - j) * 1.2) * dx < gap + p.r);
    const tail = (i, j, L0, hw, amp, lean0, R) => {
      amp *= 1.1;
      const n = R() < 0.3 ? 2 : 1;
      for (let m = 0; m < n; m++)
        strand(
          i + (m * (R() < 0.5 ? -2 : 2)) / dx,
          j + (m * 1.5) / dx,
          L0 * (0.7 + 1.4 * R() * R()) * (m ? 0.7 : 1),
          hw * 0.8 * (m ? 0.7 : 1),
          amp,
          lean0 + (R() - 0.5) * 0.35,
          R,
          { kind: 'tail', gap: 0.55, bend: 0.4 + 0.6 * R(), wob: 0.04 + 0.12 * R(), grow: 0, fade: 1.1, bulge: 0.5 },
        );
    };
    const pool = obs.filter((o) => {
      const gq = gentle[o.j],
        f0 = frAt(o.i, o.j);
      return (
        f0 >= -0.05 &&
        f0 <= 1.05 &&
        !inFall(o.j) &&
        !inFall(o.j + cells(5)) &&
        !(o.force < 0.3 * gq && !(o.w >= 0.8 && o.top > -0.1 && o.r > 1.2))
      );
    });
    for (const o of pool) o.f = frAt(o.i, o.j);
    const nextO = () => {
      let bi = -1,
        bs = -1e9;
      for (let n = 0; n < pool.length; n++) {
        const o = pool[n];
        let s = o.s;
        for (const p of done) {
          const dz = Math.abs(p.j - o.j) * dx;
          if (dz < 30) s -= 1.3 * gentle[o.j] * (1 - dz / 30) * (1 - ss(0.1, 0.5, Math.abs(p.f - o.f)));
        }
        if (s > bs) {
          bs = s;
          bi = n;
        }
      }
      return bi < 0 ? null : pool.splice(bi, 1)[0];
    };
    for (let o = nextO(); o; o = nextO()) {
      const { i, j, r, R, top } = o;
      if (inFall(j) || inFall(j + cells(5))) continue;
      const f0 = frAt(i, j);
      if (f0 < -0.05 || f0 > 1.05) continue;
      const gq = gentle[j];
      const hit = o.hit;
      if (hit < 0.35 && o.top < 0.1 && Math.max(ss(1.5, 2.2, UmS[j]), 0.75 * ss(0.085, 0.11, gS[j])) > 0.4 + 0.6 * R())
        continue;
      if (gq > 0.3 && done.some((p) => Math.abs(p.i - i) * dx < 5 - 2.5 * hit && Math.abs(p.j - j) * dx < 14 - 8 * hit))
        continue;
      if (
        fillL(j) >
          lim(j) *
            (o.top > 0 && o.w >= 0.8 ? 1.2 : 0.85) *
            (1 + 0.3 * gq) *
            (1 + 0.15 * hit - (o.top < -0.1 ? 0.5 * gq : 0)) -
            (hit < 0.35 && UmS[j] > 1.4 && gq > 0.3 && top < 0 ? 1 : 0) ||
        busyAt(i, j, (4.5 + 5 * R() + 5 * gq) * (1 - 0.6 * hit))
      )
        continue;
      done.push({ i, j, r, f: f0, rock: o.w >= 0.8 && top > -0.25 });
      const str = mix(1, 0.92 + 0.15 * o.force, gq),
        L0 = clamp((5 + 4 * r) * (0.8 + 0.5 * en1[j]), 5, 14) * mix(1, 0.6 + 0.5 * o.force, gq);
      const fav = f0 < 0.2 ? 1 : f0 > 0.8 ? -1 : R() < 0.5 ? -1 : 1,
        size =
          clamp(1.1 + 0.5 * r, 1.4, 2.3) * (0.75 + 0.5 * R()) * mix(1, 0.5 + 0.45 * o.force, gq) * (0.8 + 0.4 * R());
      const style = R();
      if (hit > 0.35) {
        o.main = true;
        continue;
      }
      if (top > -0.2 && o.w >= 0.8) {
        boil(
          i + (fav * r * 0.3) / dx,
          j - (r + 0.3) / dx,
          size * mix(0.85, 0.65, gq),
          1.0 + 0.3 * r,
          str * mix(0.95, 0.75, gq),
          fav * 0.3,
          R,
          mix(0.7, 0.35, gq),
        );
        boil(i + (fav * (r + 0.5)) / dx, j + (0.3 * r) / dx, size * 0.6, size * 1.3, str, fav * 0.15, R, 0.6);
        boil(i + (fav * 0.3 * r) / dx, j + (r + 1.0) / dx, size * 0.5, size * 1.3, str * 0.9, fav * 0.08, R, 0.45);
        const kn = idx(i, j - (r + 0.6) / dx);
        if (wet[kn] && gq < 0.6) boilK.push({ k: kn, s: 0.7 + 0.3 * R(), U: clamp(o.U * 1.3, 2.5, 4.5) });
      } else {
        boil(i, j + (r + 0.8) / dx, size * 0.8, size * (1.1 + 0.8 * R()), str, (R() - 0.5) * 0.5, R, 0.8);
        const kn = idx(i, j + (r + 0.5) / dx);
        if (wet[kn]) boilK.push({ k: kn, s: (0.5 + 0.4 * R()) * (1 - 0.7 * gq), U: 0 });
      }
      const js = j + (0.5 * r + 0.5) / dx;
      if (style < 0.4 * (1 - 0.6 * gq)) {
        const sp_ = 0.25 + 0.3 * R();
        strand(i + (fav * r) / dx, js, L0 * (0.8 + 0.5 * R()), 0.55 + 0.15 * r, 1.1, fav * sp_, R, {
          kind: 'vee',
          gap: 0.7,
          bend: 0.6,
          grow: 0,
          fade: 1.1,
        });
        strand(
          i - (fav * r) / dx,
          js,
          L0 * (0.4 + 0.4 * R()),
          0.45 + 0.25 * r,
          1.0,
          -fav * sp_ * (0.6 + 0.8 * R()),
          R,
          { kind: 'vee', gap: 0.8, bend: 0.6, grow: 0, fade: 1.1 },
        );
      } else tail(i + (fav * 0.6 * r) / dx, js + 1 / dx, L0 * 1.2, 0.6 + 0.2 * r, 1.1, fav * (0.05 + 0.35 * R()), R);
    }
    const usedB = new Set();
    for (const o of obs) {
      let { i, j, r } = o;
      const { R } = o,
        f0 = frAt(i, j);
      if (o.hit < 0.35 || f0 < 0 || f0 > 1 || inFall(j) || inFall(j + cells(5))) continue;
      if (!o.main && done.some((p) => Math.hypot(p.i - i, p.j - j) * dx < 2.5 + p.r)) continue;
      if (!o.main) {
        if (o.hit < 0.35 || done.filter((p) => Math.abs(p.j - j) * dx < 9).length >= (o.hit > 0.6 ? 3 : 2)) continue;
        done.push({ i, j, r, f: f0, rock: true });
      }
      {
        const ox = C.x0[rj(j)] + i * dx,
          oz = C.Z0 + j * dx;
        let best = null,
          bs = -1e9;
        for (const b of C.boulders) {
          if (b[3] < 0.5 || usedB.has(b) || Math.hypot(b[0] - ox, b[2] - oz) > r * 1.6 + 0.5) continue;
          const bj = rj((b[2] - C.Z0) / dx),
            bk = idx((b[0] - C.x0[bj]) / dx, bj),
            tp = b[1] + b[3] - (level[bj] + C.dl[bk]);
          if (tp < 0) continue;
          const sc = b[3] + 0.8 * Math.min(tp, 1);
          if (sc > bs) {
            bs = sc;
            best = b;
          }
        }
        if (best) {
          usedB.add(best);
          j = rj((best[2] - C.Z0) / dx);
          i = (best[0] - C.x0[j]) / dx - 0.5;
          r = clamp(best[3], 0.8, 2.4);
          Object.assign(done.find((p) => p.i === o.i && p.j === o.j) || {}, { i, j, r });
        }
      }
      const amt = (o.main ? 1.05 : 0.9) * (0.75 + 0.25 * o.hit),
        rr = r * 1.1,
        fav = f0 < 0.25 ? 1 : f0 > 0.75 ? -1 : R() < 0.5 ? -1 : 1,
        ph = R() * 50,
        th = 0.8 + 0.35 * r;
      const n = Math.ceil((rr + 2.5 * th) / dx);
      for (let jj = Math.max(1, Math.floor(j - n)); jj < Math.min(NZ - 1, j + 0.6 * n); jj++)
        for (let q = Math.max(1, Math.floor(i - n)); q < Math.min(NX - 1, i + n); q++) {
          const k = jj * NX + q;
          if (!wet[k]) continue;
          const x = (q - i) * dx,
            z = (jj - j) * dx,
            dist = Math.hypot(x, z * 0.9),
            facing = -z / (Math.hypot(x, z) || 1);
          const w0 =
            th * (0.55 + 0.6 * ss(-0.2, 0.9, facing)) * (0.7 + 0.6 * vnoise(x / 1.5 + ph, z / 1.5, seed + 880));
          const e = (dist - rr) / w0,
            side_ = x * fav > 0 ? 1 : 0.65;
          const g = Math.exp(-e * e * (e < 0 ? 0.5 : 1.2)) * ss(x * fav > 0 ? -0.5 : -0.05, 0.45, facing) * side_;
          if (g < 0.05) continue;
          const v = sat(amt * 1.35 * g * (0.8 + 0.4 * vnoise(x / 1.1 + ph, z / 1.3, seed + 881)));
          white[k] = Math.max(white[k], v);
          trail[k] = Math.max(trail[k], v);
          hold_[k] = Math.max(hold_[k], g);
          heapB[k] = Math.max(heapB[k], 0.7 * g);
        }
      {
        const m = cells(3);
        for (let q = 0; q < m; q++) used[rj(j - m + q)] += (rr * th * 1.6) / m;
      }
      const kn = idx(i, j - (rr + 0.6) / dx);
      if (wet[kn] && o.hit > 0.6 && o.main) boilK.push({ k: kn, s: 0.45 + 0.25 * R(), U: 3 });
      const L = clamp((3.5 + 3.5 * r) * (0.75 + 0.5 * R()) * (o.main ? 1.1 : 0.85), 4, 11) / dx;
      for (let jj = Math.max(1, Math.round(j)); jj < Math.min(NZ - 1, j + rr / dx + L); jj++) {
        const a = (jj - j) * dx - rr * 0.8,
          f = sat(a / (L * dx)),
          di = f * f * 0.6 * fav + 0.5 * (vnoise(ph, a / 5, seed + 882) - 0.5);
        const wv = (rr * 0.7 + 0.4) * (1 - 0.7 * f) * (0.85 + 0.3 * vnoise(ph + 3, a / 2.5, seed + 883));
        const brk = mix(1, 0.2 + 1.1 * ss(0.3, 0.62, vnoise(ph + 9, a / 1.8, seed + 884)), ss(0.15, 0.45, f));
        const m = Math.ceil((wv * 1.8) / dx);
        for (let q = Math.max(1, Math.floor(i - m)); q < Math.min(NX - 1, i + m); q++) {
          const k = jj * NX + q;
          if (!wet[k]) continue;
          const x = (q - i) * dx - di,
            arms = rr * (0.55 - 0.55 * ss(-0.5, 3, a)),
            e = (Math.abs(x) - arms) / Math.max(wv - arms * 0.6, 0.4);
          const v = sat(1.3 * amt * Math.exp(-1.1 * e * e) * Math.pow(1 - f, 1.0) * brk * ss(-rr * 0.8, -0.2, a));
          if (v <= 0.02) continue;
          white[k] = Math.max(white[k], v);
          trail[k] = Math.max(trail[k], v);
          hold_[k] = Math.max(hold_[k], v * (1 - f));
          heapB[k] = Math.max(heapB[k], 0.4 * v * (1 - f));
        }
      }
      {
        const m = cells(L * dx);
        for (let q = 0; q < m; q++) used[rj(j + q)] += rr * dx * 0.8;
      }
    }
    for (const o of obs) {
      const { i, j, r, R } = o,
        f0 = frAt(i, j);
      if (
        o.hit >= 0.35 ||
        gentle[j] < 0.4 ||
        o.w < 0.8 ||
        o.top < -0.25 ||
        o.force < 0.15 ||
        f0 < 0.03 ||
        f0 > 0.97 ||
        inFall(j) ||
        r < 0.9 ||
        R() < 0.4 ||
        busyAt(i, j, 6)
      )
        continue;
      const sg = f0 < 0.3 ? 1 : f0 > 0.7 ? -1 : R() < 0.5 ? -1 : 1;
      strand(i + (sg * (r + 0.2)) / dx, j, 5 + 4 * r * (0.6 + R()), 0.5 + 0.12 * r, 0.85, sg * 0.15, R, {
        kind: 'wisp',
        gap: 0.5,
        bend: 0.6,
        grow: 0,
        fade: 0.9,
        bulge: 0.3,
      });
    }
    for (const c of heavyL) {
      const { j } = c,
        R = key(NX / 2, j, 11);
      if (
        inFall(j) ||
        gS[j] < 0.01 ||
        fillL(j) > lim(j) * (1 + 0.2 * gentle[j]) ||
        (gentle[j] > 0.3 && done.some((p) => p.rock && Math.abs(p.j - j) * dx < 16))
      )
        continue;
      let bi = -1,
        bq = -1;
      const pref = 0.3 + 0.4 * R();
      for (let f = 0.25; f <= 0.75; f += 0.05) {
        const i = at(j, f);
        if (!wet[idx(i, j)] || busyAt(i, j + 2 / dx, 6)) continue;
        const sc = (colQ(i, j) + 0.01) * (1.2 - Math.abs(f - pref));
        if (sc > bq) {
          bq = sc;
          bi = i;
        }
      }
      if (bi < 0) continue;
      const sg = R() < 0.5 ? -1 : 1,
        sz = (1.3 + 0.6 * R()) * mix(1, 0.8, gentle[j]);
      boil(bi, j + 1.5 / dx, sz, sz * 1.7, 1.05, sg * (0.25 + 0.35 * R()), R, 0.9);
      boil(bi + (sg * sz * 1.2) / dx, j + (1.5 + sz * 1.3) / dx, sz * 0.7, sz, 0.95, sg * 0.3, R, 0.6);
      boilK.push({ k: idx(bi, j + 1.5 / dx), s: 0.9, U: 0 });
      tail(bi + sg / dx, j + 3 / dx, 10, 0.9, 1.1, sg * (R() * 0.4 - 0.1), R);
      done.push({ i: bi, j, r: sz, f: frAt(bi, j) });
    }
    const stray = [];
    for (let s = 8; s < NZ * dx - 10; s += 3) stray.push(s);
    const RS = rng(seed + 820);
    for (let n = stray.length - 1; n > 0; n--) {
      const m = Math.floor(RS() * (n + 1));
      [stray[n], stray[m]] = [stray[m], stray[n]];
    }
    for (let pass_ = 0; pass_ < 3; pass_++)
      for (const s of stray) {
        const j = rj(s / dx);
        if (inFall(j) || gS[j] < 0.012 || gentle[j] > 0.45 || fillL(j) > lim(j) * 0.85) continue;
        const R = key(pass_ * 20, j, 17),
          i = at(j, 0.2 + 0.6 * R());
        if (!wet[idx(i, j)] || busyAt(i, j, nearF(j) < 80 ? 2.5 : 4)) continue;
        const sl = (R() - 0.5) * 1.0;
        boil(i, j, 1.0 + 0.7 * R(), 1.4 + R(), 1.0, sl, R, 0.7);
        tail(i, j + 1 / dx, 6 + 10 * R(), 0.7 + 0.3 * R(), 1.05, sl * 0.7, R);
        done.push({ i, j, r: 1, f: frAt(i, j) });
      }
    const runs = [],
      runF = new Float32Array(white);
    white.fill(0);
    const order = done.map((p) => ({ ...p, j: rj(p.j), R: key(p.i, p.j, 404) }));
    for (const p of order) p.pri = p.R() + 0.3 * Math.min(p.r, 2);
    order.sort((a, b) => b.pri - a.pri);
    for (const p of order) {
      const { R, j } = p,
        f0 = frAt(p.i, j);
      if (!p.rock && gentle[j] > 0.3) continue;
      if (gS[j] < 0.012 || inFall(j + cells(12)) || p.pri < mix(0.7, 0.8, gentle[j])) continue;
      if (runs.some((o) => Math.abs(j - o.j) * dx < (j > o.j ? o.len + 2 : 13.0))) continue;
      let to = null;
      for (const o of done) {
        const dz = (o.j - j) * dx,
          dl = Math.abs(o.i - p.i) * dx;
        if (o.rock && dz > 6 && dz < 24 && dl < 0.3 * dz && (!to || o.j > to.j)) to = o;
      }
      const g1 = gentle[j],
        len = to ? (to.j - j) * dx - p.r : (12 + 10 * R()) * mix(1, 0.8, g1);
      const side0 = f0 < 0.5 ? 1 : -1,
        hw = 0.8 * (0.75 + 0.7 * R());
      if (len < 4) continue;
      strand(
        p.i + (side0 * (1 - g1) * Math.min(p.r, 1.5)) / dx,
        j + (1 + p.r * g1) / dx,
        len - (to ? p.r * g1 : 0),
        hw,
        0.8 * mix(1, 0.55, g1),
        to ? 0 : side0 * (0.05 + 0.15 * R()) * (1 - 0.7 * g1),
        R,
        {
          kind: 'run',
          to: to && { i: to.i, j: to.j },
          gap: 0.45 + 0.2 * g1,
          gap0: 0.1,
          bend: 0.5,
          wob: 0.1,
          grow: 0.12 * (1 - 1.8 * g1),
          fade: to ? 0.3 + 0.3 * g1 : 0.6 + 0.4 * g1,
          bulge: 0.3,
        },
      );
      runs.push({ i: p.i, j, len });
      if (R() < 0.6 * (1 - g1))
        strand(
          p.i + (side0 * (Math.min(p.r, 1.5) + 3.0)) / dx,
          j + 4 / dx,
          len * (0.4 + 0.3 * R()),
          0.4,
          0.55,
          side0 * 0.04,
          R,
          { kind: 'run', gap: 0.6, gap0: 0.3, bend: 0.5, wob: 0.08, grow: 0, fade: 0.7, bulge: 0 },
        );
    }
    const base = new Float32Array(runF);
    const comb = carry(base, 1.0, 0.9, 0.08, 0, 31, 2.5);
    const rowFill = new Float64Array(NZ);
    for (let j = 0; j < NZ; j++) {
      let n = 0,
        c = 0;
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (!wet[k]) continue;
        n++;
        if (Math.max(base[k], white[k]) > 0.35) c++;
      }
      rowFill[j] = n ? c / n : 0;
    }
    const fillS = smooth1(rowFill, cells(1.5));
    const massB = blur(new Float32Array(base), NX, NZ, cells(2), cells(3), wet, 1);
    for (let k = 0; k < N; k++)
      if (wet[k] && (base[k] > 0 || white[k] > 0 || comb[k] > 0)) {
        const x = X(k),
          z = Zf(k),
          nz = vnoise(x / 1.6, z / 6, seed + 860),
          nz2 = vnoise(x / 2.6, z / 6, seed + 861);
        const crowd = ss(0.24, 0.45, fillS[(k / NX) | 0]);
        const wideB = ss(0.18, 0.4, massB[k]);
        const b =
          base[k] > 0
            ? sat(
                base[k] -
                  (0.5 - 0.9 * nz2 + 1.0 * crowd * (1.1 - nz2) + 1.2 * wideB * (0.95 - 1.5 * nz)) *
                    1.3 *
                    (1.2 - 0.85 * base[k] * base[k]),
              )
            : 0;
        white[k] = Math.max(
          sat(b * 1.1),
          base[k] * 0.7 * hold_[k] * (1 - 0.6 * crowd),
          white[k] * 0.95 * (1 - 0.8 * crowd),
          comb[k] * (0.05 + 0.7 * nz) * (1 - 0.5 * crowd),
        );
        trail[k] = Math.max(trail[k], white[k]);
      }
    {
      const mass = blur(new Float32Array(white), NX, NZ, cells(1.6), cells(3), wet, 1);
      for (let k = 0; k < N; k++)
        if (wet[k] && white[k] > 0.05 && mass[k] > 0.25) {
          const x = X(k),
            z = Zf(k),
            a = x + 1.2 * (vnoise(x / 6, z / 14, seed + 870) - 0.5) * 2;
          const ln = vnoise(a / 1.7, z / 9, seed + 871);
          white[k] *=
            1 - 0.75 * ss(0.3, 0.5, mass[k]) * ss(0.45, 0.3, ln) * (0.4 + 0.6 * gentle[(k / NX) | 0]) * (1 - hold_[k]);
        }
    }
    for (const b of boilK) cushions.push({ k: b.k, fx: 0, fz: 1, U: b.U || 3, s: b.s });
    for (let k = 0; k < N; k++) if (white[k] > 0) white[k] *= Math.max(0.6 + 0.4 * ss(0.05, 0.3, h[k]), hold_[k]);
    const skirt = blur(new Float32Array(white), NX, NZ, cells(0.9), cells(1.8), wet, 1);
    for (let k = 0; k < N; k++)
      if (wet[k] && skirt[k] > 0.02) {
        const nz = vnoise(X(k) / 0.9, Zf(k) / 3.2, seed + 860);
        white[k] = Math.max(white[k], 0.55 * Math.min(0.55 * (0.7 + 0.6 * nz) * skirt[k] * 1.5, 0.5));
      }
    blur(white, NX, NZ, 0, 1, wet, 1);
  }
  const LYE = { C, P, seed, h, v, wet, bu, bv, Us, jet, loss, absE, white, trail, heapB, carry },
    LY = layRapids(LYE);
  layCascade(LYE, LY);
  for (const f of C.falls) {
    const reach = clamp(10 + 3 * f.D, 14, 36);
    for (let j = Math.max(0, f.a - cells(18)); j < Math.min(NZ - 1, f.b + cells(reach)); j++)
      for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i;
        if (!wet[k]) continue;
        const st_ = 0.65 * vnoise(X(k) / 1.8, Zf(k) / 9, seed + 840) + 0.35 * vnoise(X(k) / 5, Zf(k) / 14, seed + 841);
        let val;
        if (j < f.a) val = ss(18, 1, (f.a - j) * dx) * ss(0.4, 0.65, st_) * 0.95;
        else if (j < f.b) val = sat(ledge[k]) * (f.ramp ? 0.45 + 1.2 * ss(0.35, 0.65, st_) : 1);
        else {
          const d = ((j - f.b) * dx) / reach;
          val = sat(1.3 - d * 1.3 + (st_ - 0.5) * 1.5 * ss(0.05, 0.45, d)) * ss(1, 0.7, d);
        }
        white[k] = Math.max(white[k], sat(val));
        trail[k] = Math.max(trail[k], sat(val));
      }
  }
  partFalls(C, white, trail);
  function turbish(k) {
    return ss(0.4, 1.3, frSm[k]);
  }
  const heap = blur(new Float32Array(white), NX, NZ, 1, 1, wet, 2);
  for (let k = 0; k < N; k++)
    if (wet[k])
      wave[k] =
        clamp(wave[k], -0.3, 0.3) *
          (0.2 + 0.4 * Math.max(turbish(k), rapidT[k])) *
          ss(0.15, 0.7, h[k]) *
          (1 - ss(0.05, 0.2, bow[k])) +
        LY.train[k] * ss(0.2, 0.8, h[k]) +
        0.2 * heapB[k] * (0.5 + vnoise(X(k) / 1.6, Zf(k) / 1.8, seed + 62)) * ss(0.0, 0.4, h[k] + 0.2) +
        0.14 * heap[k] * (0.4 + 1.1 * vnoise(X(k) / 2.2, Zf(k) / 2.2, seed + 61)) * ss(0.1, 0.5, h[k] + 0.2);
  const air = blur(
    carry(
      Float32Array.from(white, (v, k) => v * (1 - 0.4 * ss(0.12, 0.3, P.slope[(k / NX) | 0]))),
      LIFE.bubbles,
      1.25,
      0.15,
      2,
      0,
      2.5,
    ),
    NX,
    NZ,
    cells(0.9),
    cells(1.8),
    wet,
  );
  const foam = F(),
    taken = new Set(),
    seeds = [];
  for (let k = 0; k < N; k++)
    if (wet[k] && white[k] > 0.55 && hash2(k, 5, seed) < 0.05) seeds.push([k, 0.55 + 0.4 * hash2(k, 6, seed)]);
  const fu = blur(new Float32Array(bu), NX, NZ, cells(1), cells(3), wet);
  for (const [k0, s0] of seeds) {
    const key = Math.floor(X(k0) / 4) + ',' + Math.floor(Zf(k0) / 22);
    if (taken.has(key)) continue;
    taken.add(key);
    const Rl = rng(1 + ((hash2(k0, 7, seed) * 1e6) | 0));
    let i = k0 % NX,
      j = (k0 / NX) | 0;
    const life = 16 + 24 * Rl(),
      ph = Rl() * 100,
      wob = 0.06 + 0.08 * Rl(),
      wid = 0.6 + 0.5 * Rl();
    for (let d = 0; d < life && j < NZ - 1; d += dx, j++) {
      const k = idx(i, j);
      if (!wet[k] || v[k] < 0.1) break;
      const x = C.x0[j] + i * dx,
        z = C.Z0 + j * dx;
      i +=
        clamp(fu[k] / Math.max(bv[k], 0.3), -1, 1) +
        wob * 2.2 * (0.6 * vnoise(x / 9, z / 9, seed) + 0.4 * vnoise(ph, z / 3.5, seed) - 0.5) * 2;
      const amt =
        s0 *
        Math.pow(1 - d / life, 0.8) *
        ss(0, 2, d) *
        (0.15 + 1.1 * ss(0.25, 0.75, vnoise(x / 3 + ph, z / 7, seed + 93)));
      const w = (wid * (0.7 + 0.8 * vnoise(ph + 3, z / 4, seed))) / dx,
        near = Math.ceil(2 * w);
      for (let q = Math.max(0, Math.floor(i) - near); q <= Math.min(NX - 1, Math.ceil(i) + near); q++) {
        const m = j * NX + q,
          gq = amt * Math.exp(-(((q - i) / w) ** 2));
        if (wet[m] && gq > foam[m]) foam[m] = gq;
      }
    }
  }
  const foam2 = carry(
    Float32Array.from(white, (w, k) => Math.max(Math.min(w, trail[k] * 1.2), 0.6 * w)),
    LIFE.drift,
    1.0,
    0.1,
    0,
    19,
    2.5,
  );
  for (let k = 0; k < N; k++) {
    foam[k] = sat(Math.max(foam[k] * 0.95, foam2[k], wkFoam[k] * 0.4, 0.3 * white[k]));
    const qt = LY.quiet[k],
      pl = LY.poolR[(k / NX) | 0];
    foam[k] *= mix(1 - 0.4 * qt, 1.2, pl);
    air[k] *= mix(1 - 0.3 * qt, 1.3, pl);
    foam[k] *= ss(0.04, 0.12, foam[k]);
    air[k] *= ss(0.05, 0.16, air[k]);
  }
  clearCascade(C, air, foam);
  const turb = carry(
    Float32Array.from(white, (v, k) => Math.max(v, wkTurb[k] * 0.7)),
    2.5,
    1,
    0.3,
    2,
  );
  for (let k = 0; k < N; k++)
    turb[k] =
      (1 - 0.35 * LY.quiet[k]) *
      sat(
        0.03 +
          0.3 * LY.stir[k] +
          (1 - 0.5 * gentle[(k / NX) | 0]) * 0.22 * tsrc[k] +
          0.5 * turb[k] +
          0.45 * white[k] +
          0.7 *
            (1 - 0.4 * gentle[(k / NX) | 0]) *
            ss(0.02, 0.15, Math.max(bow[k], pile[k])) *
            ss(0.01, 0.05, P.slope[(k / NX) | 0]),
      );
  const su = F(),
    sv = F();
  for (let j = 0; j < NZ; j++) {
    const grip = ss(0.015, 0.07, P.slope[j]);
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      const g = (1.25 - 0.15 * ss(0.5, 1, white[k])) * clamp(jet[k] / Math.max(sp[k], 0.3), 1, 2.0) * (1 + 0.75 * grip);
      const g2 = v[k] > 0.1 ? Math.max(g, mix(g, 3.6 / Math.max(v[k], 0.4), grip * ss(0.1, 0.5, v[k]))) : g;
      const lim = Math.min(g2, 4.6 / Math.max(sp[k], 0.3));
      su[k] = u[k] * lim;
      sv[k] = v[k] * lim;
    }
  }
  for (const a of [su, sv]) blur(a, NX, NZ, cells(1.0), cells(1.4), wet, 2);
  const lane = F(),
    tau = F(),
    tauRow = new Float64Array(NZ),
    qm = new Float64Array(NZ);
  {
    const tot = new Float64Array(NZ),
      cen = new Float64Array(NZ);
    for (let j = 0; j < NZ; j++) {
      let q = 0,
        c = 0,
        a = 0,
        st_ = 0;
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (!wet[k]) continue;
        const f = Math.max(sv[k], 0) * h[k] * dx;
        st_ += Math.max(sv[k], 0) * f;
        q += f;
        a += h[k] * dx;
        c += f * (C.x0[j] + i * dx);
      }
      qm[j] = a > 0 ? (q > 1e-4 ? mix(q / a, st_ / q, ss(0.015, 0.06, P.slope[j])) : q / a) : 1;
      cen[j] = q > 0 ? c / q : C.x0[j] + C.W / 2;
      tot[j] = q;
    }
    const U = smooth1(smooth1(qm, cells(6)), cells(6)),
      cc = smooth1(cen, cells(25));
    let acc = 0;
    for (let j = 0; j < NZ; j++) {
      const Ur = clamp(mix(U[j], clamp(U[j] * 0.95, 3.0, 3.8), ss(0.03, 0.06, P.slope[j])), 0.8, 4.2);
      acc += dx / Ur;
      tauRow[j] = acc;
      const rel = 1 - Math.exp(-dx / 5);
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (!j || !wet[k]) {
          lane[k] = 0;
          tau[k] = 0;
          continue;
        }
        const vv = clamp(sv[k], 0.8 * Ur, 1.2 * Ur);
        const xi = clamp(i - clamp(su[k] / Math.max(vv, 0.8), -0.6, 0.6), 0, NX - 1.001),
          i0 = xi | 0,
          t = xi - i0,
          m = k - NX - i + i0;
        lane[k] = clamp(mix(lane[m], lane[m + 1], xi - i0) * (1 - rel), -1.5, 1.5);
        tau[k] = clamp(mix(mix(tau[m], tau[m + 1], t) + dx / vv - dx / Ur, 0, rel), -0.4, 0.4);
      }
    }
    blur(lane, NX, NZ, cells(3), cells(5), null, 2);
    blur(tau, NX, NZ, cells(3), cells(6), null, 2);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) lane[j * NX + i] += C.x0[j] + i * dx - cc[j];
  }
  const surf = F();
  blur(eta, NX, NZ, 1, cells(0.8), wet, 2);
  blur(wave, NX, NZ, 1, 1, wet);
  blur(bow, NX, NZ, 1, 1, wet, 2);
  blur(pile, NX, NZ, 1, 1, wet);
  for (let k = 0; k < N; k++) surf[k] = eta[k] + Math.max(pile[k] * 0.5, bow[k]);
  const calm = F(),
    contact = F(),
    rockM = F(),
    rockX = F(),
    rockZ = F();
  {
    const dry = new Uint8Array(N);
    for (let k = 0; k < N; k++) dry[k] = wet[k] && h[k] > 0.1 ? 0 : 1;
    const body = blur(new Float32Array(dry), NX, NZ, cells(1.2), cells(1.2), null, 2);
    const wide = blur(new Float32Array(dry), NX, NZ, cells(3), cells(3), null, 2);
    const vS = blur(
      Float32Array.from(sv, (v) => Math.max(v, 0)),
      NX,
      NZ,
      cells(2),
      cells(3),
      wet,
      2,
    );
    const seen = new Uint8Array(N),
      stack = [],
      orphan = [];
    const mark = (k) => {
      rockM[k] = 1;
    };
    for (let k0 = 0; k0 < N; k0++) {
      if (!dry[k0] || seen[k0]) continue;
      const comp = [];
      let edge = false;
      stack.push(k0);
      seen[k0] = 1;
      while (stack.length) {
        const k = stack.pop();
        comp.push(k);
        const i = k % NX,
          j = (k / NX) | 0;
        if (i <= C.lo[j] || i >= C.hi[j] || j === 0 || j === NZ - 1) edge = true;
        for (const o of [1, -1, NX, -NX]) {
          const m = k + o;
          if (m >= 0 && m < N && dry[m] && !seen[m]) {
            seen[m] = 1;
            stack.push(m);
          }
        }
      }
      if (!edge && comp.length * dx * dx < 60 && comp.length * dx * dx > 0.5) {
        let sx = 0,
          sz = 0;
        for (const k of comp) {
          sx += X(k);
          sz += Zf(k);
        }
        orphan.push({ x: sx / comp.length, z: sz / comp.length, r: Math.sqrt(comp.length / 3.14) * dx });
      }
      if (!edge && comp.length * dx * dx < 60)
        for (const k of comp) if (C.bed[k] > level[(k / NX) | 0] + C.dl[k] - 0.3) mark(k);
    }
    for (const [x, y, z, r] of C.boulders) {
      if (r < 0.5) continue;
      const j0 = Math.floor((z - C.Z0) / dx);
      if (j0 < 2 || j0 >= NZ - 2) continue;
      const i0 = (x - C.x0[j0]) / dx - 0.5,
        n = Math.ceil((r * 1.3) / dx);
      for (let j = Math.max(1, j0 - n); j <= Math.min(NZ - 2, j0 + n); j++)
        for (let i = Math.max(1, Math.floor(i0 - n)); i <= Math.min(NX - 2, i0 + n); i++) {
          const k = j * NX + i;
          if (
            Math.hypot(i - i0, j - j0) * dx < r * 1.3 &&
            C.bed[k] > level[j] + C.dl[k] - 0.1 &&
            C.bed[k] < level[j] + 3.5 &&
            wide[k] < 0.8
          )
            mark(k);
        }
    }
    for (const f of C.falls)
      for (let k = Math.max(0, f.a - cells(4)) * NX; k < Math.min(N, (f.b + cells(3)) * NX); k++) rockM[k] = 0;
    const dome = Float32Array.from(C.bed, (b, k) => clamp(b - level[(k / NX) | 0] - C.dl[k], -1, 2.5));
    blur(dome, NX, NZ, cells(0.7), cells(0.7), null, 2);
    for (let k = NX + 1; k < N - NX - 1; k++) {
      rockX[k] = clamp((dome[k + 1] - dome[k - 1]) / (2 * dx), -2, 2);
      rockZ[k] = clamp((dome[k + NX] - dome[k - NX]) / (2 * dx), -2, 2);
    }
    const nearR = blur(new Float32Array(rockM), NX, NZ, cells(1.6), cells(1.6), null, 1);
    const tA = F(),
      tS = F(),
      tW = F(),
      tG = F();
    for (const [x, , z, r] of [...C.boulders].sort((a, b) => a[2] - b[2])) {
      if (r < 0.5 || tempers.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 2)) continue;
      const j = clamp(Math.floor((z - C.Z0) / dx), 0, NZ - 1),
        k = idx((x - C.x0[j]) / dx, j);
      tempers.push({ x, z, r, ...temper(vS[k] * 0.6, r, x, z) });
    }
    tempers.push(
      ...[...orphan]
        .map((o) => ({ ...o, ...temper(2, o.r, o.x, o.z) }))
        .filter((o) => !tempers.some((p) => Math.hypot(p.x - o.x, p.z - o.z) < p.r + o.r)),
    );
    tempers.forEach((o, n) => {
      const R0 = o.r + 3,
        j0 = (o.z - C.Z0) / dx;
      for (let j = Math.max(0, Math.floor(j0 - R0 / dx)); j < Math.min(NZ, j0 + (R0 + 4) / dx); j++) {
        const i0 = (o.x - C.x0[j]) / dx;
        for (let i = Math.max(0, Math.floor(i0 - R0 / dx)); i < Math.min(NX, i0 + R0 / dx); i++) {
          const lat = (i - i0) * dx,
            al = (j - j0) * dx,
            w = 0.02 + Math.exp(-(((Math.max(Math.hypot(lat, al < 0 ? al : al * 0.5), o.r) - o.r) / 1.5) ** 2)),
            k = j * NX + i;
          if (w > tW[k]) {
            tW[k] = w;
            tA[k] = o.amt;
            tG[k] = 1 - ss(o.r + 0.5, o.r + 2.5, Math.hypot(lat, al));
            tS[k] = clamp((o.side * lat) / (0.7 * o.r + 0.2), -1, 1);
          }
        }
      }
    });
    blur(tA, NX, NZ, 1, 1, null, 2);
    blur(tS, NX, NZ, 1, 1, null, 2);
    const hold = F(),
      pillow = F(),
      nearB = blur(new Float32Array(heapB), NX, NZ, cells(2.5), cells(3), null, 1);
    for (let j = 3; j < NZ - 3; j++) {
      const grip = ss(0.012, 0.06, P.slope[j]);
      if (grip <= 0) continue;
      for (let i = 3; i < NX - 3; i++) {
        const k = j * NX + i;
        if (dry[k] || body[k] < 0.03) continue;
        const nx_ = body[k + 1] - body[k - 1],
          nz_ = body[k + NX] - body[k - NX],
          nl = Math.hypot(nx_, nz_) || 1;
        const facing = nz_ / nl,
          close = ss(0.08, 0.34, body[k]);
        const x = X(k),
          z = Zf(k),
          nz1 = vnoise(x / 3, z / 7, seed + 81),
          nz2 = vnoise(x / 1.7, z / 2.6, seed + 82);
        const U = vS[k],
          go = ss(0.6, 2.2, U) * grip;
        const isR = ss(0.02, 0.15, nearR[k]);
        const up = ss(0.1, 0.8, facing),
          down = ss(0.2, 0.9, -facing);
        const bankC =
          ss(0.14, 0.38, body[k]) *
          Math.max(go, 0.6 * grip) *
          (0.05 + 0.9 * ss(0.55, 0.68, 0.65 * nz1 + 0.35 * nz2) + 0.3 * white[k]) *
          (0.75 + 0.5 * up - 0.4 * down);
        const flank = mix(
          ss(0.0, 0.7, tS[k]),
          (0.6 + 0.4 * tS[k]) * (0.5 + 0.8 * up + 0.4 * nz2),
          ss(0.75, 0.95, tA[k]),
        );
        const rockC =
          ss(0.1 + 0.08 * (1 - nz2), 0.38, body[k]) *
          Math.max(go, 0.85 * grip) *
          Math.min(1, tA[k] * 1.5) *
          tG[k] *
          (1.1 + 0.25 * up - 0.3 * down) *
          mix(0.0, 1.2, flank) *
          (1 - 0.35 * ss(0.7, 1, tA[k]));
        const rim =
          close *
          Math.max(isR, tG[k] * (1 - ss(0.35, 0.5, wide[k]))) *
          Math.max(go, 0.8 * grip) *
          (0.45 + 0.55 * up) *
          (1 - 0.7 * down) *
          (0.1 + 0.4 * ss(0.4, 0.75, nz2));
        const gq = gentle[j],
          justified = mix(1, 0.35 + 0.65 * ss(1.2, 3.0, amb[k] * 1.3), gq);
        const meet =
          close * ss(1.0, 2.8, U) * grip * (0.08 + 0.35 * up + 0.25 * isR) * (1 - 0.7 * down) * (0.3 + 1.0 * nz2);
        hold[k] = Math.max(
          meet,
          rim * justified,
          0.75 * close * isR * ss(0.1, 0.6, hold_[k]) * (0.6 + 0.6 * nz2),
          0.85 *
            mix(
              bankC * 0.8 * (1 - 0.9 * gq * (1 - ss(0.15, 0.5, nearB[k]))),
              rockC * justified * (1 - 0.25 * gq),
              isR,
            ) *
            (0.4 + 0.6 * ss(0.05, 0.5, nearB[k])),
        );
        pillow[k] =
          isR *
            ss(0.05, 0.5, body[k]) *
            (0.15 + 0.85 * ss(-0.3, 0.7, facing)) *
            clamp(0.3 + 0.03 * U * U, 0.3, 0.65) *
            (0.8 + 0.4 * nz2) *
            grip *
            1.15 *
            (1 - 0.4 * gq) +
          (1 - isR) * up * close * go * 0.25;
      }
    }
    for (let j = 1; j < NZ; j++)
      for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i;
        if (dry[k]) continue;
        const up_ =
          0.4 * Math.max(contact[k - NX], Math.max(contact[k - NX - 1], contact[k - NX + 1])) +
          (0.6 * (contact[k - NX - 1] + contact[k - NX + 1] + contact[k - NX])) / 3;
        if (up_ < 0.03 && hold[k] <= 0) continue;
        contact[k] = Math.max(
          hold[k],
          up_ * Math.exp(-dx / (0.5 + 7 * Math.min(nearR[k], 0.25) + 0.8 * vnoise(X(k) / 2, Zf(k) / 6, seed + 83))),
        );
      }
    const wm_ = Float32Array.from(dry, (v) => 1 - v);
    extend(wm_, [contact], NX, NZ, cells(1.5));
    blur(contact, NX, NZ, 1, 1, null, 1);
    for (let k = 0; k < N; k++) {
      contact[k] = sat(contact[k]);
      if (wet[k]) {
        air[k] = Math.max(air[k], 0.45 * contact[k]);
        turb[k] = Math.max(
          turb[k],
          (0.85 - 0.3 * gentle[(k / NX) | 0] * (1 - hold_[k])) *
            Math.max(ss(0.0, 0.08, nearR[k]), ss(0.1, 0.6, tW[k])) *
            ss(0.012, 0.05, P.slope[(k / NX) | 0]),
        );
      }
    }
    blur(pillow, NX, NZ, 1, 1, wet, 2);
    for (let k = 0; k < N; k++) if (wet[k]) surf[k] += 1.8 * pillow[k];
    blur(rockM, NX, NZ, cells(1), cells(1), null, 1);
    for (let k = 0; k < N; k++) rockM[k] = sat(rockM[k] * 1.8);
    for (let k = 0; k < N; k++)
      calm[k] =
        Math.max(ss(0.05, 0.5, tW[k]), ss(0.0, 0.08, nearR[k])) *
        ss(0.012, 0.05, P.slope[(k / NX) | 0]) *
        (1 - 0.6 * ss(0.3, 0.8, white[k]));
    blur(calm, NX, NZ, 1, 1, null, 1);
  }
  contactCascade(C, contact, white, turb, air);
  const ext = extend(wet, [surf, su, sv, white, air, foam, turb, wave, LY.quiet, LY.tongue, LY.back], NX, NZ, cells(3));
  const frameOk = F();
  for (let j = 2; j < NZ - 2; j++) {
    const dr = tauRow[j + 1] - tauRow[j - 1];
    for (let i = 2; i < NX - 2; i++) {
      const k = j * NX + i;
      const a = (lane[k + 2] - lane[k - 2]) / (4 * dx),
        b = Math.abs(lane[k + 2 * NX] - lane[k - 2 * NX]) / (4 * dx),
        c = (tau[k + NX] - tau[k - NX]) / dr + 1;
      frameOk[k] =
        ss(0.35, 0.65, a) *
        ss(2.4, 1.6, a) *
        ss(1.1, 0.5, b) *
        ss(0.3, 0.6, c) *
        ss(0.05, 0.4, Math.max(sv[k], amb[k] * 1.5));
    }
  }
  blur(frameOk, NX, NZ, cells(1), cells(1), null, 2);
  extend(wet, [frameOk], NX, NZ, cells(3));
  const emis = [];
  const R = rng(seed + 5),
    binsUsed = new Set();
  const cand = [];
  for (let j = 4; j < NZ - 4; j++)
    for (let i = 2; i < NX - 2; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      const a = idx(i, j - 2.5 / dx),
        b = idx(i, j + 1.5 / dx);
      const plunge =
        wet[a] && fr[a] > 0
          ? ss(0.35, 1.0, absE(a) - absE(k)) * ss(0.12, 0.0, wet[b] ? absE(k) - absE(b) : 0) * ss(1.6, 3.2, sp[a])
          : 0;
      const s = Math.max(hit[k], 0.8 * plunge);
      if (s > (hit[k] >= 0.8 * plunge ? 0.7 : 0.75) && white[k] > 0.4)
        cand.push([s * (0.7 + 0.6 * R()), k, hit[k] >= 0.8 * plunge ? 0 : 1]);
      else if (white[k] > 0.74 && heapB[k] > 0.8 && h[k] > 0.25 && hash2(k, 9, seed) < 0.3)
        cand.push([0.6 * ss(0.4, 1, white[k]) * (0.7 + 0.6 * R()), k, 2]);
    }
  const mid = C.mid - 50;
  for (const c of cand) c[0] *= 1 - 0.4 * ss(120, 300, Math.abs(Zf(c[1]) - mid));
  for (const c of cushions)
    if (c.s > 0.6 && c.U > 2.4) {
      cand.push([(0.8 + c.s) * (1 - 0.4 * ss(120, 300, Math.abs(Zf(c.k) - mid))), c.k, 0]);
      hitX[c.k] = c.fx;
      hitZ[c.k] = c.fz;
      hitU[c.k] = c.U * 1.15;
    }
  cand.sort((p, q) => q[0] - p[0]);
  for (const [s, k, kind] of cand) {
    const x = X(k),
      z = Zf(k),
      cell = kind === 2 ? 3.5 : kind ? 3 : 2.5,
      key = (kind === 2 ? 'c' : 's') + Math.floor(x / cell) + ',' + Math.floor(z / cell);
    if (binsUsed.has(key)) continue;
    binsUsed.add(key);
    const a = kind
      ? idx(k % NX, ((k / NX) | 0) - 2.5 / dx)
      : idx((k % NX) - hitX[k] / dx, ((k / NX) | 0) - hitZ[k] / dx);
    if (kind === 2) {
      emis.push({
        x,
        y: absE(k) + pile[k] + wave[k],
        z,
        vx: u[k] + shear[(k / NX) | 0] * v[k],
        vz: v[k],
        s: sat(s * 1.6),
        kind,
      });
    } else {
      const U = clamp(kind ? Math.max(sp[k], sp[a]) : hitU[k], 1, 5),
        shr = shear[(k / NX) | 0];
      const fx = kind ? u[a] / Math.max(sp[a], 0.1) : hitX[k],
        fz = kind ? v[a] / Math.max(sp[a], 0.1) : hitZ[k];
      emis.push({ x, y: absE(k) + pile[k], z, vx: (fx + shr * fz) * U, vz: fz * U, s: sat(s), kind });
    }
    if (emis.length > 450) break;
  }
  emis.sort((p, q) => p.z - q.z);
  return {
    sp,
    fall,
    ledge,
    h,
    wet,
    ext,
    surf,
    su,
    sv,
    white,
    air,
    foam,
    turb,
    wave,
    u,
    v,
    fr,
    shear,
    emis,
    hit,
    lane,
    tau,
    tauRow,
    frameOk,
    contact,
    rockM,
    rockX,
    rockZ,
    bands,
    calm,
    quiet: LY.quiet,
    tongue: LY.tongue,
    back: LY.back,
  };
}
export function extend(wet, arrs, NX, NZ, n) {
  const d = new Float32Array(NX * NZ).fill(99);
  let front = [];
  for (let k = 0; k < NX * NZ; k++)
    if (wet[k]) {
      d[k] = 0;
      const i = k % NX;
      if (
        i > 0 &&
        i < NX - 1 &&
        k >= NX &&
        k < NX * (NZ - 1) &&
        !(wet[k - 1] && wet[k + 1] && wet[k - NX] && wet[k + NX])
      )
        front.push(k);
    }
  for (let s = 1; s <= n; s++) {
    const next = [];
    for (const k of front)
      for (const o of [-1, 1, -NX, NX]) {
        const m = k + o;
        if (m >= 0 && m < d.length && d[m] === 99) {
          d[m] = -s;
          next.push(m);
        }
      }
    for (const m of next) {
      const nb = [m - 1, m + 1, m - NX, m + NX].filter((q) => q >= 0 && q < d.length && d[q] >= 0 && d[q] < s);
      for (const a of arrs) {
        let t = 0;
        for (const q of nb) t += a[q];
        a[m] = nb.length ? t / nb.length : 0;
      }
    }
    for (const m of next) d[m] = s;
    front = next;
  }
  return d;
}
