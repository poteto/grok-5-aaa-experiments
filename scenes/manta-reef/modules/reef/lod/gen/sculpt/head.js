import { clamp, sat, mix, sstep, len3, NA, readA, frame } from './core.js';
import { weld } from './field.js';
import { Surf, refinePass, edgeLen, fold } from './refine.js';
import { fastPattern, LAYER } from './pat.js';

export function planHead(ctx, ranges, budget) {
  const { col, src, rng, pat, sun, env, o, K } = ctx;
  const W = weld(src, col.i, ranges, false);
  if (W.real < 8 || !(W.area > 1e-3)) return null;
  const cnt = new Map();
  let best = W.O[0],
    bc = 0;
  for (let t = 0; t < W.real; t += 2) {
    const v = W.O[t * 3],
      m = src.U[v * 32 + 30];
    const c = (cnt.get(m) || 0) + W.FN[t * 4 + 3];
    cnt.set(m, c);
    if (c > bc) {
      bc = c;
      best = v;
    }
  }
  const info = pat.info(best),
    mat0 = src.U[best * 32 + 30];
  const crust = col.form === 'crust';
  const eye = col.eye || [col.c[0], col.c[1] + 3, col.c[2] + 3];
  let ax = col.axis || [0, 1, 0];
  if (!(len3(ax[0], ax[1], ax[2]) > 0.5)) ax = [0, 1, 0];
  const fr = frame(ax[0], ax[1], ax[2]);
  const ext = [W.box[3] - W.box[0], W.box[4] - W.box[1], W.box[5] - W.box[2]].sort((a, b) => a - b);
  const size = Math.max(0.05, Math.min(Math.sqrt(W.area / 5), 0.5 * Math.sqrt(ext[1] * ext[2])));
  const dist = col.dist || 6,
    fd = ctx.fd,
    px = 0.0014 * fd;
  const n0 = W.n,
    S = new Surf(Math.max(1024, n0 * 3));
  for (let i = 0; i < n0; i++) {
    const v = S.add(),
      t = W.S[i];
    for (let c = 0; c < 3; c++) {
      S.P[v * 3 + c] = W.P[i * 3 + c];
      S.N[v * 3 + c] = W.VN[i * 3 + c];
    }
    S.T[v] = t;
    readA(src, t, S.A, v * NA);
    S.B[v * 2] = W.OV[i] ? 0 : 1;
  }
  S.I = Uint32Array.from(W.T.subarray(0, W.real * 3));
  const e0 = Math.sqrt((2.3 * W.area) / W.real);
  const lobeP = clamp(Math.max(px * 22, size * 0.6), 0.12, 0.4);
  const relief = Math.min(0.06, clamp(size * 0.07, 0.015, 0.038) * K * (crust ? 0.4 : 1));
  const cleftW = clamp(Math.max(size * 0.2, px * 7), 0.05, 0.12);
  {
    const I = S.I,
      acc = new Float32Array(n0 * 4),
      B2 = new Float32Array(n0);
    const steps = clamp(Math.ceil((relief * 1.5) / e0), 1, 8);
    for (let it = 0; it < steps; it++) {
      for (let i = 0; i < n0; i++) B2[i] = S.B[i * 2];
      const SB = S.B,
        inc = 1 / steps;
      for (let t = 0; t < I.length; t += 3)
        for (let j = 0; j < 3; j++) {
          const a = I[t + j],
            b = I[t + (j === 2 ? 0 : j + 1)];
          B2[a] = Math.min(B2[a], SB[b * 2] + inc);
          B2[b] = Math.min(B2[b], SB[a * 2] + inc);
        }
      for (let i = 0; i < n0; i++) S.B[i * 2] = B2[i];
    }
    const sm = 2;
    for (let it = 0; it < sm; it++) {
      acc.fill(0);
      const SN = S.N;
      for (let t = 0; t < I.length; t += 3)
        for (let j = 0; j < 3; j++) {
          const a = I[t + j] * 4,
            b = I[t + (j === 2 ? 0 : j + 1)] * 3;
          acc[a] += SN[b];
          acc[a + 1] += SN[b + 1];
          acc[a + 2] += SN[b + 2];
          acc[a + 3]++;
        }
      for (let i = 0; i < n0; i++) {
        const c = acc[i * 4 + 3] || 1,
          nx = S.N[i * 3] + acc[i * 4] / c,
          ny = S.N[i * 3 + 1] + acc[i * 4 + 1] / c,
          nz = S.N[i * 3 + 2] + acc[i * 4 + 2] / c,
          l = len3(nx, ny, nz) || 1;
        S.N[i * 3] = nx / l;
        S.N[i * 3 + 1] = ny / l;
        S.N[i * 3 + 2] = nz / l;
      }
    }
    const A = S.P.slice(0, n0 * 3),
      B = new Float32Array(n0 * 3),
      C = new Float32Array(n0);
    const it2 = clamp(Math.round(((lobeP * 0.5) / e0) ** 2), 3, 24);
    const off = new Int32Array(n0 + 1),
      adj = new Int32Array(I.length);
    C.fill(1);
    for (let t = 0; t < I.length; t++) {
      off[I[t] + 1]++;
      C[I[t]]++;
    }
    for (let i = 0; i < n0; i++) off[i + 1] += off[i];
    const fill = off.slice(0, n0);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2];
      adj[fill[a]++] = b * 3;
      adj[fill[b]++] = c * 3;
      adj[fill[c]++] = a * 3;
    }
    smoothLobes(A, B, C, off, adj, n0, it2);
    let mean = 0;
    for (let i = 0; i < n0; i++) {
      const v =
        (S.P[i * 3] - A[i * 3]) * S.N[i * 3] +
        (S.P[i * 3 + 1] - A[i * 3 + 1]) * S.N[i * 3 + 1] +
        (S.P[i * 3 + 2] - A[i * 3 + 2]) * S.N[i * 3 + 2];
      S.B[i * 2 + 1] = v;
      mean += v;
    }
    mean /= n0;
    let s2 = 0;
    for (let i = 0; i < n0; i++) {
      S.B[i * 2 + 1] -= mean;
      s2 += S.B[i * 2 + 1] ** 2;
    }
    s2 = Math.sqrt(s2 / n0) || 1;
    for (let i = 0; i < n0; i++) S.B[i * 2 + 1] = clamp(S.B[i * 2 + 1] / s2, -2.5, 2.5);
  }
  const face = (x, y, z, nx, ny, nz) => {
    const dx = eye[0] - x,
      dy = eye[1] - y,
      dz = eye[2] - z;
    return (dx * nx + dy * ny + dz * nz) / (len3(dx, dy, dz) || 1);
  };
  let visA = 0;
  for (let t = 0; t < W.real; t++) {
    const a = W.T[t * 3] * 3;
    if (face(W.P[a], W.P[a + 1], W.P[a + 2], W.FN[t * 4], W.FN[t * 4 + 1], W.FN[t * 4 + 2]) > -0.2)
      visA += W.FN[t * 4 + 3];
  }
  visA = clamp(visA, W.area * 0.3, W.area);
  const back = 3;
  const backA = W.area - visA,
    backT = Math.min(budget * 0.3, (W.real * backA) / W.area + ((2.3 * backA) / e0 ** 2) * 0.5);
  let eF = Math.max(0.005, Math.sqrt((2.3 * visA) / Math.max(budget - backT, budget * 0.5)));
  const LY = LAYER[info.raw];
  let pitch = 0,
    fp = null,
    tscale = 0,
    carve = 0;
  const close = 1 - sstep(3, 5, dist);
  const mapped = len3(col.rec[4], col.rec[5], col.rec[6]) > 0.5;
  if (LY && !info.limb) {
    const [cells, tile, k3] = LY,
      p0 = info.tile / cells;
    pitch = p0;
    let s = info.s;
    const want = Math.min(p0 * (o.maxK ?? 2.0), clamp(px * (o.ppx ?? 5.5), 0.04, 0.07));
    const tgt = mix(Math.max(p0, want), p0, close);
    if (tgt > p0 * 1.1 && !crust) {
      const sc = clamp(tile / (cells * tgt), 0.3, 1.4);
      tscale = -Math.max(1, Math.round((sc / k3) * 1000));
      s = clamp((-tscale / 1000) * k3, 0.3, 1.4) / tile;
      pitch = 1 / (s * cells);
    }
    fp = mapped ? fastPattern(col, env, pat, info, s) : null;
    if (fp && tscale && close < 0.3 && pitch / eF > 3.6) carve = 1;
  }
  const clefts = [],
    nC = crust ? (size > 0.3 ? 2 : 1) : size > 0.4 ? 3 : 2;
  {
    const cand = [],
      st = Math.max(1, (n0 / 600) | 0);
    for (let i = 0; i < n0; i += st) {
      const x = S.P[i * 3],
        y = S.P[i * 3 + 1],
        z = S.P[i * 3 + 2],
        nx = S.N[i * 3],
        ny = S.N[i * 3 + 1],
        nz = S.N[i * 3 + 2];
      if (S.B[i * 2] < 0.9 || S.A[i * NA + 2] > 120) continue;
      const f = face(x, y, z, nx, ny, nz);
      if (f < 0.15) continue;
      const up = nx * fr[3] + ny * fr[4] + nz * fr[5];
      if (up < -0.2) continue;
      const lit = S.A[i * NA + 9] > 0 ? S.A[i * NA + 10] / 63 : 0.7;
      cand.push([i, -S.B[i * 2 + 1] * 0.8 + f * 0.8 + lit * 0.8 + up * 0.3 + rng.next() * 0.6]);
    }
    cand.sort((a, b) => b[1] - a[1]);
    for (const [i] of cand) {
      if (clefts.length >= nC) break;
      const x = S.P[i * 3],
        y = S.P[i * 3 + 1],
        z = S.P[i * 3 + 2],
        nx = S.N[i * 3],
        ny = S.N[i * 3 + 1],
        nz = S.N[i * 3 + 2];
      if (clefts.some((c) => len3(c.x - x, c.y - y, c.z - z) < Math.max(lobeP * 0.9, size * 0.7))) continue;
      let tx = fr[3] + rng.sym(0.5),
        ty = fr[4] + rng.sym(0.5),
        tz = fr[5] + rng.sym(0.5);
      {
        let mx = 0,
          my = 0,
          mz = 0;
        const R2 = (lobeP * 0.6) ** 2;
        for (let j = 0; j < n0; j += st) {
          const w = -S.B[j * 2 + 1];
          if (w < 0.3) continue;
          const ex = S.P[j * 3] - x,
            ey = S.P[j * 3 + 1] - y,
            ez = S.P[j * 3 + 2] - z,
            e2 = ex * ex + ey * ey + ez * ez;
          if (e2 > R2 || e2 < 1e-6) continue;
          const s = ex * tx + ey * ty + ez * tz < 0 ? -w : w;
          mx += ex * s;
          my += ey * s;
          mz += ez * s;
        }
        const ml = len3(mx, my, mz);
        if (ml > 1e-4) {
          tx = tx * 0.4 + mx / ml;
          ty = ty * 0.4 + my / ml;
          tz = tz * 0.4 + mz / ml;
        }
      }
      let d = tx * nx + ty * ny + tz * nz;
      tx -= nx * d;
      ty -= ny * d;
      tz -= nz * d;
      let l = len3(tx, ty, tz);
      if (l < 0.1) {
        tx = fr[0];
        ty = fr[1];
        tz = fr[2];
        d = tx * nx + ty * ny + tz * nz;
        tx -= nx * d;
        ty -= ny * d;
        tz -= nz * d;
        l = len3(tx, ty, tz) || 1;
      }
      tx /= l;
      ty /= l;
      tz /= l;
      const bx = ny * tz - nz * ty,
        by = nz * tx - nx * tz,
        bz = nx * ty - ny * tx;
      const half = clamp(size * rng.range(0.35, 0.55), 0.07, 0.3);
      clefts.push({
        x,
        y,
        z,
        nx,
        ny,
        nz,
        tx,
        ty,
        tz,
        bx,
        by,
        bz,
        half,
        w: cleftW * rng.range(0.85, 1.2) * 0.5,
        k: rng.range(0.75, 1.1),
        bow: rng.sym(0.35),
        sunB: bx * sun[0] + by * sun[1] + bz * sun[2],
      });
    }
  }
  const F4 = new Float64Array(3);
  const field = (x, y, z) => {
    let h = 0,
      c = 0,
      sh = 0;
    for (let q = 0; q < clefts.length; q++) {
      const C = clefts[q],
        dx = x - C.x,
        dy = y - C.y,
        dz = z - C.z;
      const a = (dx * C.tx + dy * C.ty + dz * C.tz) / C.half;
      if (a > 1.6 || a < -1.6) continue;
      const dn = dx * C.nx + dy * C.ny + dz * C.nz;
      if (dn > C.half * 1.2 || dn < -C.half * 1.2) continue;
      const b = dx * C.bx + dy * C.by + dz * C.bz - C.bow * C.half * (a * a - 0.3);
      const aa = Math.abs(a),
        ab = Math.abs(b),
        kd = 1 - sstep(0.6, 1.2, Math.abs(dn) / C.half);
      const env2 = (1 - sstep(0.35, 1.1, aa)) * kd;
      const g = ab / (C.w * (0.5 + 0.5 * env2));
      const cut = (1 - sstep(0, 1.5, g)) * env2 * C.k;
      const fl = Math.exp(-(((ab - C.w * 3.0) / (C.w * 2.2)) ** 2)) * (1 - sstep(0.5, 1.6, aa)) * kd;
      h += fl * 0.4 * C.k - cut;
      c = Math.max(c, sat(cut));
      const side = b * C.sunB > 0 ? 1 : 0.45;
      sh = Math.max(sh, sat((1 - sstep(0.2, 2.2, g)) * env2 * C.k * side));
    }
    F4[0] = h;
    F4[1] = c;
    F4[2] = sh;
    return F4;
  };
  const eC = clamp(cleftW / 6, 0.01, 0.02);
  if (!carve) eF = Math.max(eF, eC);
  for (let i = 0; i < n0; i++) {
    const x = S.P[i * 3],
      y = S.P[i * 3 + 1],
      z = S.P[i * 3 + 2];
    const f = face(x, y, z, S.N[i * 3], S.N[i * 3 + 1], S.N[i * 3 + 2]);
    let e = eF;
    if (!carve) {
      let near = 0;
      for (const C of clefts) near = Math.max(near, 1 - sstep(C.half, C.half * 1.8, len3(x - C.x, y - C.y, z - C.z)));
      e = eF * mix(1.8, 1, near);
    }
    S.E[i] = e * mix(back, 1, sstep(-0.5, -0.1, f));
  }
  if (!carve) budget = Math.min(budget, Math.max(W.real * 4, 6000));
  const snaps = [S.snap()];
  {
    for (let k = 0; k < 8; k++) {
      const cur = S.I.length / 3;
      if (cur > budget * 0.9) break;
      const cap = budget < cur * 2.6 ? budget : cur * 2;
      for (let pass = 0; pass < 6; pass++) if (!refinePass(S, 1, cap, 0.7)) break;
      if (S.I === snaps[snaps.length - 1].I) break;
      snaps.push(S.snap());
    }
  }
  const n = S.n,
    top = snaps[snaps.length - 1],
    E0 = carve ? edgeLen(S, top.I, n) : null;
  let mu = 0.5,
    sg = 0.15;
  const foot = Math.max(eF, pitch / 5);
  if (carve) {
    let s1 = 0,
      s2 = 0,
      m = 0;
    for (let i = 0; i < n0; i += Math.max(1, (n0 / 300) | 0)) {
      const a = i * NA,
        v = fp(S.P[i * 3], S.P[i * 3 + 1], S.P[i * 3 + 2], foot, S.A[a + 4] / 127, S.A[a + 5] / 127, S.A[a + 6] / 127);
      s1 += v;
      s2 += v * v;
      m++;
    }
    mu = s1 / m;
    sg = Math.max(0.04, Math.sqrt(Math.max(0, s2 / m - mu * mu)));
  }
  const gdep = Math.min(0.014, pitch * mix(0.2, 0.14, close) * Math.sqrt(K) * (o.carve ?? 1));
  const NC = 5,
    FC = new Float32Array(n * NC);
  const kc = (o.kc ?? 1) * Math.min(1.6, K),
    mapsG = o.maps ?? 0.9;
  const ownK = (crust ? 0.004 : clamp(size * 0.016, 0.004, 0.01)) * K;
  let mean = 0;
  for (let i = 0; i < n; i++) {
    const x = S.P[i * 3],
      y = S.P[i * 3 + 1],
      z = S.P[i * 3 + 2],
      a = i * NA;
    const fade = sstep(0, 1, S.B[i * 2]),
      cv = S.B[i * 2 + 1];
    const f = field(x, y, z);
    const h = (f[0] * relief + ownK * (cv < 0 ? cv * 1.2 : cv * 0.8)) * fade;
    const own = sstep(0.5, 2.0, -cv) * fade,
      crown = sstep(0.2, 1.8, cv) * fade;
    const cl = f[1] * fade,
      shd = f[2] * fade;
    const solved = S.A[a + 9] > 0 ? S.A[a + 10] / 63 : 0.8;
    const lit = 0.35 + 0.65 * sstep(0.1, 0.7, solved);
    let cav = 1 + kc * (0.6 + 0.4 * lit) * (0.15 * crown - 0.22 * own - 0.45 * cl);
    let sl = 1 + kc * lit * (0.18 * crown - 0.18 * own - 0.5 * shd);
    let fine = 0,
      mp = 1;
    if (carve && src.U[S.T[i] * 32 + 30] === mat0) {
      const fc = face(x, y, z, S.N[i * 3], S.N[i * 3 + 1], S.N[i * 3 + 2]);
      const dd = sstep(0.4, 0.7, S.A[a + 2] / 255);
      const g = sstep(3.0, 4.0, pitch / E0[i]) * sstep(-0.4, 0, fc) * (1 - dd) * fade;
      if (g > 0.01) {
        const v = sstep(-1.1, 0.9, (fp(x, y, z, foot, S.A[a + 4] / 127, S.A[a + 5] / 127, S.A[a + 6] / 127) - mu) / sg);
        fine = (v - 0.55) * gdep * g;
        cav *= 1 + (v - 0.55) * 0.3 * g * (0.6 + 0.4 * lit);
        sl *= 1 + (v - 0.55) * 0.25 * g * lit;
        mp = mix(1, mapsG, sat(g));
      }
    }
    mp *= 1 - 0.3 * cl;
    const b = i * NC;
    FC[b] = h;
    FC[b + 1] = fine;
    FC[b + 2] = Math.max(0.3, cav);
    FC[b + 3] = Math.max(0.3, sl);
    FC[b + 4] = mp;
    mean += h;
  }
  mean /= n;
  const lim = relief * 1.15 + 0.004;
  for (let i = 0; i < n; i++) {
    const h = FC[i * NC] - mean * sstep(0, 1, S.B[i * 2]);
    FC[i * NC] = h < 0 ? -lim * (1 - Math.exp(h / lim)) * 1.1 : Math.min(0.05, h);
  }
  const N0 = new Float32Array(n * 3);
  for (let i = 0; i < n0; i++) for (let c = 0; c < 3; c++) N0[i * 3 + c] = src.S[W.S[i] * 32 + 12 + c] / 127;
  for (let i = n0; i < n; i++) {
    const a = S.Pa[i * 2] * 3,
      b = S.Pa[i * 2 + 1] * 3;
    for (let c = 0; c < 3; c++) N0[i * 3 + c] = 0.5 * (N0[a + c] + N0[b + c]);
  }
  const geoN = (P, I, m) => {
    const N = new Float32Array(m * 3);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      N[a] += nx;
      N[a + 1] += ny;
      N[a + 2] += nz;
      N[b] += nx;
      N[b + 1] += ny;
      N[b + 2] += nz;
      N[c] += nx;
      N[c + 1] += ny;
      N[c + 2] += nz;
    }
    for (let i = 0; i < m * 3; i += 3) {
      const l = 1 / (len3(N[i], N[i + 1], N[i + 2]) || 1);
      N[i] *= l;
      N[i + 1] *= l;
      N[i + 2] *= l;
    }
    return N;
  };
  const emit = (out, snap, coarse) => {
    const { n: m, I } = snap,
      v0 = out.nv;
    const C = coarse ? fold(S, n0, m, FC, NC) : FC;
    const E = coarse && carve ? edgeLen(S, I, m) : null;
    const P = new Float32Array(m * 3);
    for (let i = 0; i < m; i++) {
      const b = i * NC,
        nx = S.N[i * 3],
        ny = S.N[i * 3 + 1],
        nz = S.N[i * 3 + 2];
      let d = C[b] + C[b + 1],
        mp = C[b + 4];
      if (coarse) {
        d = mix(FC[b], C[b], 0.5);
        if (E) {
          const g = sstep(3.0, 4.0, pitch / E[i]);
          d += mix(C[b + 1], FC[b + 1], g);
          mp = mix(1, mp, g);
        }
      }
      const x = S.P[i * 3],
        y = S.P[i * 3 + 1],
        z = S.P[i * 3 + 2];
      P[i * 3] = x + nx * d;
      P[i * 3 + 1] = y + ny * d;
      P[i * 3 + 2] = z + nz * d;
      const v = out.raw(S.T[i], P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      out.Q[v * 3] = x;
      out.Q[v * 3 + 1] = y;
      out.Q[v * 3 + 2] = z;
      out.X[v * 4] = C[b + 2];
      out.X[v * 4 + 1] = C[b + 3];
      out.X[v * 4 + 2] = mp;
      out.X[v * 4 + 3] = 0;
    }
    out.A.set(S.A.subarray(0, m * NA), v0 * NA);
    const A = geoN(S.P, I, m),
      B = geoN(P, I, m);
    for (let i = 0; i < m; i++) {
      const q = i * 3;
      out.nrm(v0 + i, N0[q] + B[q] - A[q], N0[q + 1] + B[q + 1] - A[q + 1], N0[q + 2] + B[q + 2] - A[q + 2]);
    }
    if (out.ni + I.length > out.I.length) {
      let c = out.I.length;
      while (c < out.ni + I.length) c *= 2;
      const J = new Uint32Array(c);
      J.set(out.I);
      out.I = J;
    }
    const OI = out.I,
      o0 = out.ni;
    for (let t = 0; t < I.length; t++) OI[o0 + t] = I[t] + v0;
    out.ni += I.length;
  };
  const levels = [];
  let last = top.I.length;
  for (let k = snaps.length - 2; k >= 0 && levels.length < 4; k--) {
    const l = snaps[k].I.length;
    if (l <= last * 0.7 || (k === 0 && !levels.length && l < last * 0.8)) {
      levels.push(snaps[k]);
      last = l;
    }
  }
  return {
    emit: (out, lv) => emit(out, lv ? levels[lv - 1] : top, lv),
    nlev: levels.length,
    tscale,
    mat0,
    err: (lv) => {
      const r = Math.sqrt(top.I.length / levels[lv - 1].I.length);
      return Math.max(eF * r * 0.4, carve ? gdep * 0.5 * (r - 1) : 0, relief * 0.08 * (r - 1));
    },
    e: eF,
    pitch,
    carve,
    lobeP,
    relief,
    ns: clefts.length,
    close,
  };
}

function smoothLobes(A, B, C, off, adj, n, it) {
  const fr = Math.fround;
  let src = A,
    dst = B;
  for (let q = 0; q < it; q++) {
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      let x = src[o],
        y = src[o + 1],
        z = src[o + 2];
      for (let e = off[i], end = off[i + 1]; e < end; e++) {
        const b = adj[e];
        x = fr(x + src[b]);
        y = fr(y + src[b + 1]);
        z = fr(z + src[b + 2]);
      }
      const c = C[i];
      dst[o] = x / c;
      dst[o + 1] = y / c;
      dst[o + 2] = z / c;
    }
    const t = src;
    src = dst;
    dst = t;
  }
  if (src !== A) A.set(src);
}
