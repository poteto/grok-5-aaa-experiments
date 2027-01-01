import { clamp, mix, ss, rng, vnoise } from './util.js';

export const RULES = {
  carve: 0.02,
  debris: 40,
  throw: 0.36,
  side: [0.8, -0.6],
  spread: 0.7,
  stray: 0.12,
  slump: [0.3, 1.0],
  every: 0.5,
  gap: 0.13,
  beside: 0.1,
  r0: 0.007,
  r1: 0.014,
  big: 0.018,
  bigs: 0.1,
  near: 0.25,
  spare: 1.6,
  max: 1500,
  lag: 0.12,
  paw: 0.04,
  sight: 1,
  steep: 0.8,
  seed: 5,
};

const H16 = (w) => ((w << 16) >> 16) / 20000;

export function readCarve(c, K, tEnd) {
  const s = Math.max(1, Math.round(0.012 / c.cell)),
    cs = c.cell * s;
  const nx = Math.floor(c.nx / s),
    nz = Math.floor(c.nz / s),
    N = nx * nz;
  const F = new Float32Array(N),
    D = new Float32Array(N),
    T = new Float32Array(N).fill(1e4),
    L = new Float32Array(N).fill(-1e4);
  const NT = c.tnx * c.tnz,
    data = c.data;
  const hist = new Float32Array(4096);
  for (let ti = 0; ti < NT; ti++) {
    const a = c.tileOff[ti],
      b = c.tileOff[ti + 1];
    if (a === b) continue;
    const keys = [];
    let last = -1e9;
    for (let q = a; q < b; q++) {
      const t = c.keyT[q];
      if (q > a && q < b - 1 && t - last < 0.06) continue;
      keys.push(q);
      last = t;
    }
    const nk = Math.min(keys.length, 4096);
    const i0 = (ti % c.tnx) * 32,
      j0 = ((ti / c.tnx) | 0) * 32;
    for (let j = Math.ceil(j0 / s); j * s < j0 + 32 && j < nz; j++)
      for (let i = Math.ceil(i0 / s); i * s < i0 + 32 && i < nx; i++) {
        const o = Math.min(31, j * s - j0 + (s >> 1)) * 32 + Math.min(31, i * s - i0 + (s >> 1));
        let lo = 0,
          hi = 0;
        for (let k = 0; k < nk; k++) {
          const h = H16(data[c.keyI[keys[k]] * 1024 + o]);
          hist[k] = h;
          if (h < lo) lo = h;
          if (h > hi) hi = h;
        }
        const id = j * nx + i,
          f = hist[nk - 1];
        F[id] = f;
        D[id] = -lo;
        const ex = Math.max(-lo, hi);
        if (ex < 0.006) continue;
        const thr = Math.max(0.006, Math.min(0.5 * ex, 0.05)),
          sg = -lo >= hi ? -1 : 1;
        for (let k = 0; k < nk; k++)
          if (hist[k] * sg >= thr) {
            T[id] = c.keyT[keys[k]];
            break;
          }
        let lt = c.keyT[keys[0]];
        const tol = Math.max(0.035, 0.45 * ex);
        for (let k = nk - 1; k >= 0; k--)
          if (Math.abs(hist[k] - f) > tol) {
            lt = c.keyT[keys[Math.min(nk - 1, k + 1)]];
            break;
          }
        L[id] = lt;
      }
  }
  return { nx, nz, cs, x0: c.x0, z0: c.z0, F, D, T, L };
}

function boxBlur(A, nx, nz, r) {
  const t = new Float32Array(A.length),
    o = new Float32Array(A.length),
    inv = 1 / (2 * r + 1);
  for (let j = 0; j < nz; j++) {
    let a = 0;
    const b = j * nx;
    for (let i = -r; i <= r; i++) a += A[b + clamp(i, 0, nx - 1)];
    for (let i = 0; i < nx; i++) {
      t[b + i] = a * inv;
      a += A[b + Math.min(nx - 1, i + r + 1)] - A[b + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < nx; i++) {
    let a = 0;
    for (let j = -r; j <= r; j++) a += t[clamp(j, 0, nz - 1) * nx + i];
    for (let j = 0; j < nz; j++) {
      o[j * nx + i] = a * inv;
      a += t[Math.min(nz - 1, j + r + 1) * nx + i] - t[Math.max(0, j - r) * nx + i];
    }
  }
  return o;
}

function distField(nx, nz, isSeed) {
  const N = nx * nz,
    d = new Float32Array(N).fill(1e9),
    src = new Int32Array(N).fill(-1);
  for (let q = 0; q < N; q++)
    if (isSeed(q)) {
      d[q] = 0;
      src[q] = q;
    }
  const tryN = (q, i, j, p) => {
    const s = src[p];
    if (s < 0) return;
    const dx = (s % nx) - i,
      dz = ((s / nx) | 0) - j,
      e = Math.sqrt(dx * dx + dz * dz);
    if (e < d[q]) {
      d[q] = e;
      src[q] = s;
    }
  };
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i;
      if (!d[q]) continue;
      if (i > 0) tryN(q, i, j, q - 1);
      if (j > 0) {
        tryN(q, i, j, q - nx);
        if (i > 0) tryN(q, i, j, q - nx - 1);
        if (i < nx - 1) tryN(q, i, j, q - nx + 1);
      }
    }
  for (let j = nz - 1; j >= 0; j--)
    for (let i = nx - 1; i >= 0; i--) {
      const q = j * nx + i;
      if (!d[q]) continue;
      if (i < nx - 1) tryN(q, i, j, q + 1);
      if (j < nz - 1) {
        tryN(q, i, j, q + nx);
        if (i < nx - 1) tryN(q, i, j, q + nx + 1);
        if (i > 0) tryN(q, i, j, q + nx - 1);
      }
    }
  return { d, src };
}

export function place(c, env, over = {}) {
  const K = { ...RULES, ...over },
    t0 = performance.now();
  const G = readCarve(c, K, env.tEnd),
    { nx, nz, cs, F, D, T, L } = G,
    N = nx * nz;
  const X = (i) => G.x0 + (i + 0.5) * cs,
    Z = (j) => G.z0 + (j + 0.5) * cs;
  const cell = (x, z) => {
    const i = Math.floor((x - G.x0) / cs),
      j = Math.floor((z - G.z0) / cs);
    return i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1 ? -1 : j * nx + i;
  };
  const S = boxBlur(F, nx, nz, 1);
  const carved = (q) => S[q] < -K.carve;
  const out = distField(nx, nz, carved);
  const dep = new Float32Array(N);
  for (let q = 0; q < N; q++) dep[q] = Math.max(0, -S[q]);
  const slopeAt = (q) => {
    const e = 2,
      i = q % nx,
      j = (q / nx) | 0;
    if (i < e || j < e || i >= nx - e || j >= nz - e) return [0, 0];
    return [(S[q + e] - S[q - e]) / (2 * e * cs), (S[q + e * nx] - S[q - e * nx]) / (2 * e * cs)];
  };
  const sd = (q) => (carved(q) ? -0.01 : out.d[q] * cs);
  const V = env.views || [];
  let mx = 0,
    mz = 0;
  for (const v of V) {
    const dx = v.p[0] - v.c[0],
      dz = v.p[1] - v.c[2],
      l = Math.hypot(dx, dz) || 1;
    mx += dx / l;
    mz += dz / l;
  }
  {
    const l = Math.hypot(mx, mz);
    if (l > 1e-3) {
      mx /= l;
      mz /= l;
    } else {
      mx = 0;
      mz = -1;
    }
  }
  const away = (x, z, t) => {
    const v = V.find((v) => t < v.t1) || V[V.length - 1];
    if (!v) return [mx, mz];
    let dx = x - v.c[0],
      dz = z - v.c[2],
      l = Math.hypot(dx, dz) || 1;
    dx = dx / l + mx;
    dz = dz / l + mz;
    l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  };
  const hash = (sz) => {
    const m = new Map();
    return {
      add(x, z, v) {
        const k = Math.floor(x / sz) * 65536 + Math.floor(z / sz);
        let a = m.get(k);
        if (!a) m.set(k, (a = []));
        a.push(v);
      },
      near(x, z, f) {
        const i = Math.floor(x / sz),
          j = Math.floor(z / sz);
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const l = m.get((i + a) * 65536 + j + b);
            if (l) for (const v of l) if (f(v)) return true;
          }
        return false;
      },
    };
  };
  const paws = hash(0.25);
  for (const p of env.paws || []) paws.add(p.x, p.z, p);
  const body = hash(0.5);
  for (const p of env.body || []) body.add(p.x, p.z, p);
  const taken = hash(0.06);
  const spansOf = (list, reach) => {
    const spans = [];
    for (const s of list || []) {
      let g = spans[spans.length - 1];
      if (!g || Math.abs(g.t - s.t) > 0.01) spans.push((g = { t: s.t, c: s.c, f: [], reach }));
      g.f.push(s.f);
    }
    for (const g of spans) {
      const m = [0, 1, 2].map((k) => g.f.reduce((a, f) => a + f[k], 0) / g.f.length);
      const dx = g.c[0] - m[0],
        dz = g.c[2] - m[2],
        l = Math.hypot(dx, dz) || 1;
      Object.assign(g, { m, ux: dx / l, uz: dz / l, l, a0: 1e9, a1: -1e9, b0: 1e9, b1: -1e9 });
      for (const f of g.f) {
        const ex = f[0] - m[0],
          ez = f[2] - m[2],
          al = ex * g.ux + ez * g.uz,
          ac = -ex * g.uz + ez * g.ux;
        g.a0 = Math.min(g.a0, al);
        g.a1 = Math.max(g.a1, al);
        g.b0 = Math.min(g.b0, ac);
        g.b1 = Math.max(g.b1, ac);
      }
    }
    return spans;
  };
  const spans = [...spansOf(env.sight, 1.0), ...spansOf(env.walk, 0.6)];
  const hidden = (x, z, r, t) => {
    for (const g of spans) {
      if (t > g.t + 0.2) continue;
      const ex = x - g.m[0],
        ez = z - g.m[2],
        al = ex * g.ux + ez * g.uz,
        ac = -ex * g.uz + ez * g.ux;
      if (g.a0 - al > 0.12 + r || al - g.a1 > Math.min(g.reach, g.l)) continue;
      const side = 0.06 + r;
      if (ac > g.b0 - side && ac < g.b1 + side) return true;
    }
    return false;
  };
  let H = null,
    dmax = 0;
  {
    let qm = -1;
    const [lx, lz] = env.land || [0, 0],
      win = env.land ? 0.6 : 1e3,
      imp = env.impact;
    const inT = (q) => imp === undefined || Math.abs(T[q] - imp) < 1.5;
    for (let q = 0; q < N; q++)
      if (dep[q] > dmax && inT(q) && Math.hypot(X(q % nx) - lx, Z((q / nx) | 0) - lz) < win) {
        dmax = dep[q];
        qm = q;
      }
    if (qm >= 0 && dmax > 0.06) {
      const cut = Math.min(0.05, dmax * 0.5),
        seen = new Uint8Array(N),
        st = [qm];
      seen[qm] = 1;
      const mx0 = X(qm % nx),
        mz0 = Z((qm / nx) | 0);
      let cx = 0,
        cz = 0,
        cw = 0,
        cn = 0,
        ct = 1e4;
      while (st.length) {
        const q = st.pop(),
          x = X(q % nx),
          z = Z((q / nx) | 0);
        cx += x;
        cz += z;
        cw++;
        cn++;
        if (T[q] < ct) ct = T[q];
        for (const o of [q + 1, q - 1, q + nx, q - nx])
          if (
            o >= 0 &&
            o < N &&
            !seen[o] &&
            dep[o] > cut &&
            inT(o) &&
            Math.hypot(X(o % nx) - mx0, Z((o / nx) | 0) - mz0) < 0.5
          ) {
            seen[o] = 1;
            st.push(o);
          }
      }
      cx /= cw;
      cz /= cw;
      if (imp !== undefined && Math.abs(imp - ct) < 0.6) ct = imp;
      const hr = clamp(Math.sqrt(cn / Math.PI) * cs, 0.08, 0.45);
      const lip = (a) => {
        let d = hr * 0.5,
          last = d;
        for (; d < hr * 2.2 + 0.05; d += cs) {
          const q = cell(cx + Math.cos(a) * d, cz + Math.sin(a) * d);
          if (q < 0) break;
          if (S[q] < -K.carve || S[q] > 0.03) last = d;
          else if (d - last > 0.05 && d > hr * 0.8) break;
        }
        return clamp(last, hr * 0.8, hr * 2 + 0.05);
      };
      H = { cx, cz, hr, ct, lip, s0: ct + K.slump[0], s1: ct + K.slump[1] };
    }
  }
  const sl = Math.hypot(K.side[0], K.side[1]) || 1,
    SX = K.side[0] / sl,
    SZ = K.side[1] / sl,
    SA = Math.atan2(SZ, SX);
  const R = rng(K.seed + (env.seed || 0) * 101),
    list = [];
  const stats = { paw: 0, hid: 0, steep: 0, late: 0 };
  const crumb = (k = 1) => (K.r0 + (K.r1 - K.r0) * R() ** 1.8) * k;
  const clump = () => mix(K.r1 * 1.1, K.big, R() ** 1.2);
  const tryAdd = (x, z, r, rank, t) => {
    const q = cell(x, z);
    if (q < 0) return false;
    const d = sd(q);
    if (d < 0.005 || S[q] < -0.012) return false;
    const [gx, gz] = slopeAt(q),
      slp = Math.hypot(gx, gz);
    if (slp > K.steep) {
      stats.steep++;
      return false;
    }
    if (t > 1e3) return false;
    if (L[q] > t + 0.4) {
      t = L[q];
      stats.late++;
    }
    t += K.lag;
    {
      const ta = t;
      body.near(x, z, (b) => {
        if (b.t > ta - 0.2 && b.t < ta + 0.5 && Math.hypot(b.x - x, b.z - z) < Math.min(b.r || 0.1, 0.12) + r)
          t = Math.max(t, b.t + 0.05);
        return false;
      });
    }
    if (
      paws.near(
        x,
        z,
        (p) =>
          p.t1 > t - 0.05 && Math.hypot(p.x - x, p.z - z) < (p.r || 0.03) + K.paw * (p.t1 - p.t0 > 0.6 ? 1.3 : 0.7) + r,
      )
    ) {
      stats.paw++;
      return false;
    }
    if (K.sight && hidden(x, z, r, t)) {
      stats.hid++;
      return false;
    }
    if (taken.near(x, z, (o) => Math.hypot(o.x - x, o.z - z) < (o.r + r) * 1.1)) return false;
    const o = {
      x,
      z,
      y: env.ground(x, z) + F[q],
      r,
      t,
      rank,
      gx,
      gz,
      d,
      h: F[q],
      soft: 0,
      seed: R(),
      yaw: R() * 6.283,
      shape: (R() * 64) | 0,
      tall: R.r(0.8, 1.15),
    };
    taken.add(x, z, o);
    list.push(o);
    return true;
  };
  if (H && K.debris > 0) {
    const sc = clamp(H.hr / 0.19, 0.85, 1.3),
      want = Math.round(K.debris * K.spare * sc);
    let got = 0;
    const F5 = [
      [0, 1.0, 1.6, 0],
      [0.5, 1.0, 1.5, 0.05],
      [-0.55, 0.8, 0.9, 0.1],
      [1.0, 0.8, 0.8, 0.12],
    ];
    const fingers = F5.map(([b, len, w, dl]) => ({
      a: SA + (b * K.spread) / 0.6 + R.r(-0.12, 0.12),
      len: len * R.r(0.85, 1.15),
      w,
      dl,
      knots: [R.r(0.05, 0.3), R.r(0.35, 0.6), R.r(0.65, 1)],
    }));
    const wsumF = fingers.reduce((s, f) => s + f.w, 0);
    let bigLeft = Math.round(want * K.bigs);
    for (let tries = 0; got < want && tries < 600; tries++) {
      const rank = (got / want) * K.spare;
      let a,
        u,
        len,
        dl = 0;
      if (R() < K.stray) {
        a = R() * 6.283;
        u = R() * 0.6;
        len = 0.6;
      } else if (R() < 0.7) {
        let pick = R() * wsumF,
          f = fingers[0];
        for (const g of fingers) {
          pick -= g.w;
          if (pick <= 0) {
            f = g;
            break;
          }
        }
        u = clamp(f.knots[Math.min(2, (R() ** 1.15 * 3) | 0)] + R.g() * 0.08, 0, 1);
        a = f.a + R.g() * 0.18;
        len = f.len;
        dl = f.dl;
      } else {
        a = SA + R.g() * K.spread;
        u = R() ** 1.5;
        len = 0.8;
      }
      const dist = H.lip(a) + 0.015 + u * K.throw * sc * len,
        x = H.cx + Math.cos(a) * dist,
        z = H.cz + Math.sin(a) * dist;
      const t = mix(H.s0, H.s1, clamp(u * 0.6 + R() * 0.4, 0, 1)) + dl - K.lag;
      const n = 1 + ((R() * R() * 4) | 0);
      for (let m = 0; m < n && got < want; m++) {
        const isBig = m === 0 && bigLeft > 0 && R() < 0.35 * (1.2 - u);
        const r = isBig ? clump() : crumb(mix(1.05, 0.85, u));
        if (
          tryAdd(
            x + (m ? R.g() * 0.025 : 0),
            z + (m ? R.g() * 0.025 : 0),
            r,
            clamp(rank + R() * 0.1, 0, K.spare),
            t + R() * 0.08,
          )
        ) {
          got++;
          if (isBig) bigLeft--;
        }
      }
    }
    stats.debris = list.filter((o) => o.rank < 1).length;
    stats.hole = [+H.cx.toFixed(2), +H.cz.toFixed(2), +(2 * H.hr).toFixed(2), +H.ct.toFixed(2)];
  }
  const nHole = list.length;
  const cand = [];
  for (let q = 0; q < N; q++) if (dep[q] > 0.025 && T[q] < 1e3) cand.push(q);
  cand.sort((a, b) => dep[b] - dep[a]);
  const prints = [],
    ph = hash(Math.max(K.gap, 0.05));
  for (const q of cand) {
    const x = X(q % nx),
      z = Z((q / nx) | 0);
    if (H && Math.hypot(x - H.cx, z - H.cz) < H.hr + 0.3) continue;
    if (ph.near(x, z, (p) => Math.hypot(p.x - x, p.z - z) < K.gap)) continue;
    const p = { x, z, q, t: T[q], d: dep[q] };
    ph.add(x, z, p);
    prints.push(p);
  }
  let nT = 0;
  for (const p of prints) {
    const chance = K.every * K.spare * clamp(p.d / 0.07, 0.8, 1.2) * (0.5 + 1.0 * vnoise(p.x / 0.8, p.z / 0.8, 3));
    if (R() > chance) continue;
    const rank = ((nT++ * 0.618 + 0.2) % 1) * K.spare,
      [ax, az] = away(p.x, p.z, p.t),
      A0 = Math.atan2(az, ax);
    for (let tries = 0; tries < 12; tries++) {
      const a = R() < K.near * 0.6 ? R() * 6.283 : A0 + R.g() * (0.8 + tries * 0.08);
      const ca = Math.cos(a),
        sa = Math.sin(a);
      let d = 0;
      for (; d < 0.3; d += cs) {
        const q = cell(p.x + ca * d, p.z + sa * d);
        if (q < 0 || !carved(q)) break;
      }
      if (d >= 0.3) continue;
      d += 0.012 + K.beside * R() ** 1.5;
      const x = p.x + ca * d,
        z = p.z + sa * d,
        t = p.t + R() * 0.15;
      const r = R() < K.bigs * 0.6 ? clump() * 0.9 : crumb(0.95);
      if (!tryAdd(x, z, r, rank, t)) continue;
      if (R() < 0.45) tryAdd(x + R.g() * 0.03, z + R.g() * 0.03, crumb(0.85), rank, t + 0.05);
      break;
    }
  }
  const shown = list.filter((o) => o.rank < 1);
  stats.prints = prints.length;
  stats.trail = list.slice(nHole).filter((o) => o.rank < 1).length;
  stats.dmax = +dmax.toFixed(3);
  stats.n = list.length;
  stats.shown = shown.length;
  stats.big = shown.filter((o) => o.r > K.r1 * 1.08).length;
  stats.ms = Math.round(performance.now() - t0);
  return { list, stats, G, sd, S, cell, H, nHole, prints };
}
