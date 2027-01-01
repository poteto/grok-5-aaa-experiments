//
import { noise, rand, sstep, mix, clamp, sat } from './rutil.js';
import { F32, boxBlur, upsample, downsample } from './grid.js';
import { makeNet, route, routeFast, accumulate, step, iceFlux } from './erode.js';
import { axisX, floorY, floorW, HEAD_Z, railLine, tributaries, sunCeil, trough } from './site.js';
import { MASSIFS, HIGH } from './plan.js';
import { buildMassifs, ATTR } from './massif.js';

export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a, b, k) => -smin(-a, -b, k);

//
export function valleys(n, x0, cell) {
  const N = n * n,
    dist = F32(N).fill(1e5),
    fy = F32(N),
    grade = F32(N),
    fixed = new Uint8Array(N);
  const stamp = (x, y, z, w, g, fix) => {
    const R = w + cell;
    const i0 = Math.max(0, Math.floor((x - R - x0) / cell)),
      i1 = Math.min(n - 1, Math.ceil((x + R - x0) / cell));
    const j0 = Math.max(0, Math.floor((z - R - x0) / cell)),
      j1 = Math.min(n - 1, Math.ceil((z + R - x0) / cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(x0 + i * cell - x, x0 + j * cell - z),
          k = j * n + i,
          o = Math.max(0, d - w);
        if (o < dist[k] || (o === dist[k] && y < fy[k])) {
          dist[k] = o;
          fy[k] = y;
          grade[k] = g;
        }
        if (fix && d < Math.max(cell * 0.75, w * 0.7)) fixed[k] = 1;
      }
  };
  for (let z = HEAD_Z; z <= 150; z += 30)
    stamp(axisX(z), floorY(z), z, floorW(z), 0.75 + 0.5 * sstep(-800, -3500, z), true);
  const walk = (P, f) => {
    for (let s = 0; s < P.length - 1; s++) {
      const a = P[s],
        b = P[s + 1],
        m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 30));
      for (let q = 0; q <= m; q++) {
        const t = q / m;
        f(mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t));
      }
    }
  };
  walk(trough(), (x, y, z, w) => stamp(x, y, z, w, 1.15, true));
  walk(railLine(), (x, y, z, e) => stamp(x, y, z, 30, 1.0 + 0.4 * sstep(0, 4000, e), e < 4500));
  for (const T of tributaries()) {
    const Lm = T[T.length - 1][3];
    walk(T, (x, y, z, e) => stamp(x, y, z, 30, 1.1 + 0.5 * sstep(0, Lm, e), e < Lm * 0.8));
  }
  //
  const d1 = cell,
    d2 = cell * 1.4142;
  const rel = (k, m, d) => {
    const v = dist[m] + d;
    if (v < dist[k]) {
      dist[k] = v;
      fy[k] = fy[m];
      grade[k] = grade[m];
    }
  };
  for (let it = 0; it < 2; it++) {
    for (let j = 1; j < n - 1; j++)
      for (let i = 1; i < n - 1; i++) {
        const k = j * n + i;
        rel(k, k - 1, d1);
        rel(k, k - n, d1);
        rel(k, k - n - 1, d2);
        rel(k, k - n + 1, d2);
      }
    for (let j = n - 2; j > 0; j--)
      for (let i = n - 2; i > 0; i--) {
        const k = j * n + i;
        rel(k, k + 1, d1);
        rel(k, k + n, d1);
        rel(k, k + n + 1, d2);
        rel(k, k + n - 1, d2);
      }
  }
  for (let i = 0; i < n; i++)
    for (const [k, m] of [
      [i, i + n],
      [N - n + i, N - 2 * n + i],
      [i * n, i * n + 1],
      [i * n + n - 1, i * n + n - 2],
    ]) {
      dist[k] = dist[m] + cell;
      fy[k] = fy[m];
      grade[k] = grade[m];
    }
  return { dist, fy, grade, fixed };
}

//
function lattice(n, x0, cell, f) {
  const m = n / 2,
    a = F32(m * m);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) a[j * m + i] = f(x0 + i * 2 * cell, x0 + j * 2 * cell);
  return upsample(a, m, 2, false);
}

const KEYS = ['rock', 'hard', 'tone', 'snow', 'glac', 'wall'];

export function envelope(n, x0, cell, nz, seed) {
  const N = n * n,
    T = F32(N).fill(-500);
  const F = {};
  for (const q of KEYS) F[q] = F32(N);
  const Wsum = F32(N).fill(0.03);
  const def = { rock: 1.0, hard: 0.45, tone: 0.4, snow: 0, glac: 0.3, wall: 0 };
  for (const q of KEYS) F[q].fill(def[q] * 0.03);
  let R = rand(seed + 91);
  //
  const RF = rand(seed + 91);
  for (let q = 0; q < 884; q++) RF();
  const wx = lattice(n, x0, cell, (x, z) => 220 * nz.fbm(x / 1800 + 11, z / 1800, 3)),
    wz = lattice(n, x0, cell, (x, z) => 220 * nz.fbm(x / 1800 - 7, z / 1800 + 5, 3));
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      wx[j * n + i] += x0 + i * cell;
      wz[j * n + i] += x0 + j * cell;
    }
  const loc = F32(N),
    near = F32(N),
    keep = F32(N);
  for (const m of MASSIFS) {
    if (m.fore) R = RF;
    const ph = R() * 100,
      reach = m.fore ? 1500 : 2600;
    const lines = m.lines.slice();
    //
    const nb = m.branch ?? 3,
      L0 = m.lines[0];
    for (let b = 0; b < nb; b++) {
      const s = Math.floor(R() * (L0.length - 1)),
        u = 0.15 + 0.7 * R(),
        a = L0[s],
        c = L0[s + 1];
      const px = mix(a[0], c[0], u),
        pz = mix(a[1], c[1], u),
        ph0 = mix(a[2], c[2], u) - 40;
      const ang = Math.atan2(c[1] - a[1], c[0] - a[0]) + (b % 2 ? 1 : -1) * (1.0 + 1.1 * R());
      const len = (700 + 700 * R()) * clamp(ph0 / 1800, 0.5, 1.1),
        fall = (m.fore ? 0.35 + 0.25 * R() : 0.45 + 0.2 * R()) * (m.s + m.s2) * 0.5;
      const a2 = ang + (R() - 0.5) * 0.8,
        mx = px + Math.cos(ang) * len * 0.5,
        mz = pz + Math.sin(ang) * len * 0.5;
      lines.push([
        [px, pz, ph0],
        [mx, mz, ph0 - fall * len * 0.45],
        [mx + Math.cos(a2) * len * 0.5, mz + Math.sin(a2) * len * 0.5, ph0 - fall * len],
      ]);
    }
    let bx0 = 1e9,
      bx1 = -1e9,
      bz0 = 1e9,
      bz1 = -1e9;
    for (const L of lines)
      for (const p of L) {
        bx0 = Math.min(bx0, p[0]);
        bx1 = Math.max(bx1, p[0]);
        bz0 = Math.min(bz0, p[1]);
        bz1 = Math.max(bz1, p[1]);
      }
    const I0 = clamp(((bx0 - reach - x0) / cell) | 0, 0, n - 1),
      I1 = clamp(((bx1 + reach - x0) / cell) | 0, 0, n - 1);
    const J0 = clamp(((bz0 - reach - x0) / cell) | 0, 0, n - 1),
      J1 = clamp(((bz1 + reach - x0) / cell) | 0, 0, n - 1);
    for (let j = J0; j <= J1; j++) {
      loc.fill(-1e4, j * n + I0, j * n + I1 + 1);
      near.fill(1e9, j * n + I0, j * n + I1 + 1);
    }
    lines.forEach((L, li) => {
      for (let s = 0; s < L.length - 1; s++) {
        const a = L[s],
          b = L[s + 1],
          ex = b[0] - a[0],
          ez = b[1] - a[1],
          len = Math.hypot(ex, ez),
          il = 1 / (len * len);
        //
        const NS = Math.ceil(len / 40) + 1,
          prof = new Float32Array(NS + 1),
          jag = new Float32Array(NS + 1);
        //
        const kn = Math.max(2, Math.round(len / 200)),
          KV = [0];
        for (let q = 1; q < kn; q++) KV.push(m.fore ? 0 : (q % 2 ? 1 : -0.7) * (0.3 + 0.9 * R()) + 0.4 * (R() - 0.5));
        KV.push(0);
        for (let q = 0; q <= NS; q++) {
          const u = q / NS,
            cx = a[0] + ex * u,
            cz = a[1] + ez * u,
            f = u * kn,
            fi = Math.min(kn - 1, f | 0);
          const sr = m.fore
            ? 1.8 * nz.n2(cx / 330 + ph, cz / 330) + 0.8 * nz.n2(cx / 150, cz / 150 + ph)
            : 1.1 * mix(KV[fi], KV[fi + 1], f - fi) + 0.6 * nz.n2(cx / 400 + ph, cz / 400);
          const amp = (m.fore ? m.serr : Math.max(m.serr, 80)) * (li ? 0.6 : 1) * sr;
          if (m.fore) prof[q] = mix(a[2], b[2], u) + amp;
          else {
            prof[q] = mix(a[2], b[2], u);
            jag[q] = amp;
          }
        }
        const rr = m.fore ? 1100 : li >= m.lines.length ? 1500 : 2400;
        const dropT = new Float32Array(512);
        for (let q = 0; q < 512; q++) dropT[q] = 700 * Math.pow((q * 5) / 700, m.prof);
        const own = li < m.lines.length,
          ilen = 1 / len,
          poly = !m.fore,
          rr2 = rr * rr * (poly ? 1.1 : 1),
          sAvg = 0.5 * (m.s + m.s2),
          wall = m.wall && !li,
          sMin = Math.min(m.s, m.s2) * Math.min(1, dropT[511] / 2555) * 0.95;
        const i0 = Math.max(I0, ((Math.min(a[0], b[0]) - rr - x0) / cell) | 0),
          i1 = Math.min(I1, ((Math.max(a[0], b[0]) + rr - x0) / cell) | 0);
        const j0 = Math.max(J0, ((Math.min(a[1], b[1]) - rr - x0) / cell) | 0),
          j1 = Math.min(J1, ((Math.max(a[1], b[1]) + rr - x0) / cell) | 0);
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const k = j * n + i,
              px = wx[k] - a[0],
              pz = wz[k] - a[1];
            let u = (px * ex + pz * ez) * il;
            u = u < 0 ? 0 : u > 1 ? 1 : u;
            const qx = px - ex * u,
              qz = pz - ez * u;
            let d = qx * qx + qz * qz;
            if (d > rr2) continue;
            d = Math.sqrt(d);
            if (poly && (u === 0 || u === 1)) {
              //
              const ax = Math.abs(qx),
                az = Math.abs(qz);
              d = Math.max(Math.max(ax, az), (ax + az) * 0.7071) * 1.04;
            }
            if (d > rr) continue;
            if (own && d < near[k]) near[k] = d;
            const pi = (u * NS + 0.5) | 0;
            if (d > 450 && prof[pi] - sMin * (d - 200) < loc[k] && !wall) continue;
            //
            const top = prof[pi] + (d < 450 ? jag[pi] * (1 - d / 450) : 0);
            const sl = li ? sAvg : mix(m.s2, m.s, sstep(-200, 200, (ex * pz - ez * px) * ilen));
            let drop;
            if (wall) {
              const sh = m.shelf,
                o = Math.max(0, d - sh),
                run = m.wall / 2.6;
              drop = 0.25 * Math.min(d, sh) + Math.min(o, run) * 2.6 + Math.max(0, o - run) * sl;
            } else drop = sl * dropT[(d * 0.2) | 0];
            const v = top - drop;
            if (v > loc[k]) loc[k] = v;
          }
      }
    });
    //
    for (const [cx, cz, r, fl, ox, oz] of m.cirques || []) {
      const ol = Math.hypot(ox, oz),
        ux = ox / ol,
        uz = oz / ol;
      for (let j = J0; j <= J1; j++)
        for (let i = I0; i <= I1; i++) {
          const k = j * n + i,
            dx = wx[k] - cx,
            dz = wz[k] - cz;
          const al = dx * ux + dz * uz,
            ac = -dx * uz + dz * ux;
          const back = Math.max(0, -al),
            fwd = Math.max(0, al);
          if (ac > 2.2 * r || ac < -2.2 * r || back > 2.2 * r) continue;
          const q = Math.sqrt(ac * ac + back * back) / r;
          if (q > 2.2) continue;
          const c =
            fl - 0.3 * fwd + 0.3 * r * q * q + (q > 0.75 ? (q - 0.75) * r * 1.5 : 0) + 1.2 * Math.max(0, fwd - 0.8 * r);
          loc[k] = smin(loc[k], c, 40);
        }
    }
    const val = { ...m, wall: (m.wall || 0) / 500 },
      FA = KEYS.map((q) => F[q]),
      FV = KEYS.map((q) => val[q]),
      nr = m.fore ? 1000 : 2200;
    for (let j = J0; j <= J1; j++)
      for (let i = I0; i <= I1; i++) {
        const k = j * n + i;
        if (loc[k] > T[k] - 60) T[k] = smax(T[k], loc[k], 60);
        if (m.keep)
          keep[k] =
            m.keep * sstep(1300, 300, Math.hypot(x0 + i * cell - m.lines[1][0][0], x0 + j * cell - m.lines[1][0][1]));
        if (near[k] < nr) {
          const w = Math.exp(-near[k] / 700) * sstep(nr, nr * 0.72, near[k]);
          Wsum[k] += w;
          for (let q = 0; q < 6; q++) FA[q][k] += FV[q] * w;
        }
      }
  }
  for (const q of KEYS) {
    const A = F[q];
    for (let k = 0; k < N; k++) A[k] /= Wsum[k];
  }
  return { T, F, keep };
}

export function coarseLandform(seed) {
  const n = 256,
    cell = 64,
    x0 = -8192,
    N = n * n;
  const nz = noise(seed + 17);
  const V = valleys(n, x0, cell);
  const { T, F, keep } = envelope(n, x0, cell, nz, seed);
  const w0 = lattice(n, x0, cell, (x, z) => 80 * nz.fbm(x / 1500 + 11, z / 1500, 2)),
    w1 = lattice(n, x0, cell, (x, z) => 80 * nz.fbm(x / 1500 - 7, z / 1500 + 5, 2));
  const warp = [upsample(w0, n, 2, false), upsample(w1, n, 2, false)];
  const MS = buildMassifs(HIGH, 512, x0, 32, seed, warp);
  MS.warp = warp;
  const A = attrFields(MS, 512);
  for (const q of ATTR) F[q] = downsample(A[q], 512, 2);
  F.wall = F32(N);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      T[k] = Math.max(T[k], MS.H[(j * 512 + i) * 2]);
    }
  const MSX = F32(N).fill(-500);
  for (let j = 2; j < n - 2; j++)
    for (let i = 2; i < n - 2; i++) {
      let m = -500;
      for (let b = -3; b <= 4; b++)
        for (let a = -3; a <= 4; a++) {
          const v = MS.H[(j * 2 + b) * 512 + i * 2 + a];
          if (v > m) m = v;
        }
      MSX[j * n + i] = m;
    }
  const fy = boxBlur(V.fy, n, 3, 2),
    grade = boxBlur(V.grade, n, 4, 2);
  const fixed = V.fixed;
  const h = F32(N),
    K = F32(N),
    U = F32(N),
    S = F32(N),
    tgt = F32(N),
    cap = F32(N),
    base = F32(N);
  const R = rand(seed + 5);
  const nWob = lattice(n, x0, cell, (x, z) => nz.fbm(x / 1300 + 3.3, z / 1300 - 1.7, 2)),
    nBg = lattice(n, x0, cell, (x, z) => nz.fbm(x / 2000, z / 2000, 3));
  const nLith = lattice(n, x0, cell, (x, z) => nz.fbm(x / 1100 + 40, z / 1100, 3)),
    nSeed = lattice(n, x0, cell, (x, z) => nz.fbm(x / 1000 - 20, z / 1000, 3));
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        x = x0 + i * cell,
        z = x0 + j * cell,
        o = V.dist[k],
        r = Math.hypot(x, z);
      const b = (base[k] = fixed[k] ? V.fy[k] : mix(V.fy[k], fy[k], sstep(0, 400, o)));
      const wob = nWob[k];
      //
      const g =
        grade[k] *
        (1 + 0.6 * wob) *
        mix(1, 1.5, sstep(1500, 4500, r)) *
        (1 - 0.3 * Math.exp(-((x + 500) ** 2 + (z + 450) ** 2) / 160000)) *
        (1 - 0.35 * Math.exp(-((x - 600) ** 2 + (z + 2000) ** 2) / 400000));
      let c = b + 6 + g * (0.32 * o + 0.0001 * o * o) + 0.5 * Math.max(0, o - 300) * sstep(2500, 4000, r);
      //
      const view = sstep(0.6, 0.3, z / (r + 1)) * (1 - sstep(3900, 4700, r));
      if (view > 0) c = mix(c, smin(c, r * 0.02 + 20 + r * 0.06 * sstep(800, 3500, r) + 100 * wob, 80), view);
      {
        //
        const ms = MSX[k],
          free = sstep(2300, 3100, r);
        if (ms > 0 && free > 0) c = Math.max(c, mix(b, ms + 150, free));
      }
      c = Math.max(b, smin(c, sunCeil(x, z), 60));
      cap[k] = c;
      const bg = b + 0.24 * o + 200 * nBg[k] * sstep(0, 1200, o);
      let t = Math.max(smin(smax(T[k], Math.min(bg - view * (0.12 * o + 60), b + 800), 80), c, 60), b);
      tgt[k] = t;
      if ((i === 0 || j === 0 || i === n - 1 || j === n - 1) && !fixed[k]) fixed[k] = 2;
      const lith = nLith[k];
      K[k] =
        1 /
        (mix(200, 520, F.hard[k]) * Math.exp(0.9 * lith + 0.8 * sstep(900, 1500, t) * nz.n2(x / 500 - 9, z / 500 + 3)));
      S[k] = F.rock[k] * (1 + 0.6 * nz.n2(x / 450, z / 450 + 9)) * mix(0.8, 1, sstep(200, 1000, t));
      h[k] =
        fixed[k] === 1 ? b : fixed[k] === 2 ? b + (t - b) * 0.85 : t + 140 * nSeed[k] * sstep(0, 400, t - b) + R() * 10;
    }
  const net = makeNet(n, cell, seed + 3, 0.32);
  const ice = { A: F32(N), K: F32(N), ela: 800, full: 1400 };
  for (let k = 0; k < N; k++) ice.K[k] = K[k] * (1 + 1.8 * F.glac[k]);
  const gain = F32(N).fill(1),
    err = F32(N),
    um = F32(N);
  for (let k = 0; k < N; k++) um[k] = fixed[k] ? 0 : sstep(-100, 900, tgt[k] - base[k]);
  const dt = 50000,
    steps = 16;
  for (let s = 0; s < steps; s++) {
    if (s % 8 === 0) route(net, h, fixed);
    else if (s % 2 === 0) routeFast(net, h, fixed);
    accumulate(net);
    if (s > 6) iceFlux(net, h, ice);
    if (s % 3 === 2) {
      for (let k = 0; k < N; k++) err[k] = fixed[k] ? 0 : tgt[k] - h[k];
      const eb = boxBlur(err, n, 3, 2);
      for (let k = 0; k < N; k++) gain[k] = clamp(gain[k] * Math.exp(eb[k] / 300), 0.15, 4);
    }
    for (let k = 0; k < N; k++) U[k] = dt * gain[k] * um[k];
    step(net, h, K, U, S, dt, s > 6 ? ice : null);
  }
  for (let k = 0; k < N; k++) err[k] = fixed[k] ? 0 : tgt[k] - h[k];
  const eb = boxBlur(err, n, 3, 2);
  for (let k = 0; k < N; k++)
    if (!fixed[k]) {
      const rel = tgt[k] - base[k];
      let v = Math.min(h[k] + eb[k] * 0.8, tgt[k] + 120);
      if (keep[k] > 0) v = mix(v, tgt[k] + 0.4 * (h[k] + eb[k] * 0.8 - tgt[k]), keep[k]);
      v = mix(tgt[k], v, (0.7 + 0.3 * sstep(100, 700, rel)) * (1 - 0.5 * sat(F.wall[k])) * (1 - 0.4 * keep[k]));
      h[k] = Math.max(base[k], smin(v, cap[k] + 0.2 * Math.max(0, cap[k] - base[k]), 40));
    }
  return { n, cell, x0, h, tgt, cap, base, fixed, F, K, S, A: net.A, Ai: ice.A, nz, V, MS, attr: A };
}

//
function attrFields(MS, n) {
  const m = n / 4,
    M = m * m,
    w = F32(M),
    out = {};
  const def = {
    rock: 1.15,
    hard: 0.55,
    tone: 0.4,
    snow: 0,
    glac: 0.3,
    flute: 0.6,
    face: 0.4,
    ledge: 0.4,
    warm: 0.35,
    coul: 0,
  };
  const id = new Int16Array(M);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const k = (j * 4 + 2) * n + i * 4 + 2,
        q = j * m + i;
      id[q] = MS.own[k];
      w[q] = id[q] >= 0 ? sstep(400, 1100, MS.H[k]) : 0;
    }
  const wb = boxBlur(w, m, 2, 2);
  for (const a of ATTR) {
    const f = F32(M);
    for (let q = 0; q < M; q++) if (w[q] > 0) f[q] = (MS.params[id[q]][a] - def[a]) * w[q];
    const fb = boxBlur(f, m, 2, 2);
    for (let q = 0; q < M; q++) fb[q] = def[a] + (wb[q] > 1e-3 ? (fb[q] / wb[q]) * Math.min(1, wb[q] * 3) : 0);
    out[a] = upsample(fb, m, 4, false);
  }
  return out;
}

//
//
export function innerSides(n, x0, cell, seed, nz) {
  const N = n * n,
    R = rand(seed + 61),
    add = F32(N),
    bluff = F32(N);
  const feats = [];
  //
  const put = (side, z, len, w, amp, skew, at = 0) => feats.push({ side, z, len, w, amp, skew, at, ph: R() * 50 });
  put(-1, -300, 700, 170, 15, -0.1, 0);
  put(-1, -520, 800, 90, -30, -0.3);
  put(-1, -1000, 900, 170, 50, -0.45, 0.3);
  put(-1, 230, 800, 150, 40, 0.2, 0.25);
  put(1, -180, 800, 140, 35, -0.15, 0);
  put(1, -850, 900, 160, 40, -0.4, 0.3);
  put(1, -1050, 800, 90, -30, -0.4);
  put(1, 700, 800, 160, 40, 0.3, 0.3);
  for (const side of [-1, 1])
    for (let z = -1900 + R() * 200; z < 1900; z += 300 + 250 * R()) {
      if (z > -1150 && z < 800) continue;
      put(side, z, 600 + 500 * R(), 120 + 80 * R(), 30 + 30 * R(), -0.2 - 0.4 * R(), R() < 0.5 ? 0.2 + 0.3 * R() : 0);
      put(side, z + 200, 700 + 400 * R(), 70 + 50 * R(), -(20 + 20 * R()), -0.2 - 0.4 * R());
    }
  for (const f of feats) {
    const ax = axisX(f.z),
      d0 = floorW(f.z) + 10;
    const xa = ax + f.side * d0,
      xb = ax + f.side * (d0 + f.len),
      zb = f.z + f.skew * f.len,
      ext = f.w * 2 + 60;
    const i0 = clamp(((Math.min(xa, xb) - x0) / cell) | 0, 0, n - 1),
      i1 = clamp(((Math.max(xa, xb) - x0) / cell) | 0, 0, n - 1);
    const j0 = clamp(((Math.min(f.z, zb) - ext - x0) / cell) | 0, 0, n - 1),
      j1 = clamp(((Math.max(f.z, zb) + ext - x0) / cell) | 0, 0, n - 1);
    for (let i = i0; i <= i1; i++) {
      const x = x0 + i * cell,
        t = ((x - ax) * f.side - d0) / f.len;
      if (t <= 0 || t >= 1) continue;
      const zc = f.z + f.skew * f.len * t + 50 * nz.n2(t * 2.5 + f.ph, f.side);
      const env = f.amp > 0 ? sstep(0, 0.22, t) * (1 - sstep(0.55, 1, t)) : sstep(0, 0.15, t) * (1 - sstep(0.5, 1, t));
      const w = f.w * (0.7 + 0.6 * t);
      for (let j = j0; j <= j1; j++) {
        const z = x0 + j * cell,
          k = j * n + i,
          aq = Math.abs(z - zc) / w;
        if (aq > 1.7) continue;
        const p = 1 - aq / 1.7,
          prof = p * p * (1.6 - 0.6 * p);
        add[k] += f.amp * env * prof;
        if (f.at) {
          const tt = t - f.at + 0.03 * nz.n2(x / 70, z / 70),
            lat = 1 - sstep(0.5, 1.2, aq);
          //
          add[k] += 26 * sstep(-0.015, 0.015, tt) * (1 - sstep(0.08, 0.4, tt)) * lat;
          const b = sstep(-0.05, -0.02, tt) * (1 - sstep(0.03, 0.07, tt)) * lat;
          if (b > bluff[k]) bluff[k] = b;
        }
      }
    }
  }
  return { add, bluff };
}
