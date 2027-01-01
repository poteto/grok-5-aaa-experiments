import { G9, LOOP } from './coast.js';
import { FPS, NF } from './solve.js';
import { makeNoise } from '../../lib/noise.js';
import { makeRng } from '../../lib/rng.js';
import { clamp, smoothstep, mix } from '../../lib/math.js';

import { runoffAt, afterDrainAt, nearLanding } from '../../modules/gale/cycle.js';
const WX = 0.94,
  WZ = 0.34;

export function loopNoise(seed) {
  const nz = makeNoise(seed);
  return (x, z, t, sc, f, o = 0) => {
    const a = (t / LOOP) * 6.2832,
      r = (LOOP / 6.2832) * f;
    return nz.noise3(x / sc + Math.cos(a) * r, z / sc + Math.sin(a) * r, o + (x - z) / (sc * 2.3)) * 1.8;
  };
}
const hash = (x, z) => Math.abs(Math.sin(x * 12.99 + z * 78.23) * 43758.5) % 1;
const tsm = (A, r) => {
  const n = A.length,
    o = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0,
      w = 0;
    for (let d = -r; d <= r; d++) {
      const k = r + 1 - Math.abs(d);
      s += A[(i + d + n) % n] * k;
      w += k;
    }
    o[i] = s / w;
  }
  return o;
};
function bleed(A, share, tau) {
  let r = 0;
  const k = 1 / (tau * FPS),
    o = new Float32Array(NF);
  for (let f = -NF; f < NF; f++) {
    const i = (f + NF) % NF;
    r += A[i] * share;
    const d = r * k;
    r -= d;
    if (f >= 0) o[i] = A[i] * (1 - share) + d;
  }
  return o;
}

function rockLip(D, x, z, y, dx, dz) {
  const g0 = D.at(x - dx, z - dz);
  if (Math.abs(g0 - y) > 4) return null;
  let inn = g0;
  for (const r of [1, 2, 3]) inn = Math.max(inn, Math.min(D.at(x - dx * r, z - dz * r), y + 3));
  const out = Math.max(D.at(x + dx * 6, z + dz * 6), D.at(x + dx * 8, z + dz * 8));
  if (out > inn - 2.5) return null;
  let r = -1;
  for (; r < 4; r += 0.5) if (D.at(x + dx * r, z + dz * r) < inn - 0.6) break;
  return { x: x + dx * r, z: z + dz * r, y: inn, out };
}
function onLip(D, x, z, y, dx, dz, tol) {
  if (tol === 1.4) return rockLip(D, x, z, y, dx, dz);
  let lip = null;
  for (let r = -3; r < 4; r += 0.125) {
    const g = D.at(x + dx * r, z + dz * r);
    if (g > y + tol + 0.1 && r > 0.5) break;
    if (g > y - 0.5 && g < y + tol + 0.1) lip = r;
  }
  if (lip === null || lip > 3.8) return null;
  const X = x + dx * lip,
    Z = z + dz * lip;
  let inn = -1e9;
  for (const r of [0.6, 1.2, 2]) inn = Math.max(inn, D.at(X - dx * r, Z - dz * r));
  if (inn - y > tol || y - inn > 0.9) return null;
  const out = Math.max(D.at(X + dx * 4, Z + dz * 4), D.at(X + dx * 5, Z + dz * 5));
  if (out > inn - 2.4) return null;
  return { x: X, z: Z, y: inn, out };
}

export function findOutfalls(D, R, opts = {}) {
  const pts = [];
  for (const O of R.outlets) {
    if (O.peak < 0.004 || O.y < 2.5) continue;
    let mas = 0;
    for (const r of [0.3, 1, 2]) {
      const q = D.idx(O.x - O.dx * r, O.z - O.dz * r);
      if (q >= 0) mas = Math.max(mas, D.built[q]);
    }
    let x = O.x,
      z = O.z,
      y = O.y;
    if (mas > 0.5)
      for (let r = 0.5; r <= 3.5; r += 0.25) {
        const g = D.at(O.x - O.dx * r, O.z - O.dz * r),
          g2 = D.at(O.x - O.dx * (r + 1), O.z - O.dz * (r + 1));
        if (g > O.y + 3.6) break;
        if (Math.abs(g - g2) < 0.2 && Math.abs(g - D.at(O.x - O.dx * (r + 3), O.z - O.dz * (r + 3))) < 0.3) {
          if (g > O.y + 0.1) {
            y = g;
            x = O.x - O.dx * r;
            z = O.z - O.dz * r;
          }
          break;
        }
      }
    let stay = 0;
    for (let f = 0; f < NF; f++) stay += Math.sqrt(O.q[f]) / FPS;
    if (stay < 0.01) continue;
    pts.push({ O, x, y, z, dx: O.dx, dz: O.dz, stay, mas: mas > 0.5 ? 1 : 0, taken: false });
  }
  const G = new Map();
  for (const p of pts) {
    const k = Math.floor(p.x / 8) * 999 + Math.floor(p.z / 8);
    (G.get(k) || G.set(k, []).get(k)).push(p);
  }
  const around = (x, z, r, fn) => {
    for (let i = Math.floor((x - r) / 8); i <= Math.floor((x + r) / 8); i++)
      for (let j = Math.floor((z - r) / 8); j <= Math.floor((z + r) / 8); j++)
        for (const q of G.get(i * 999 + j) || []) if (Math.hypot(q.x - x, q.z - z) < r) fn(q);
  };
  const nBuilt = pts.filter((p) => p.mas && p.y > 3.5 && p.stay > 0.3).length;
  const rockW = opts.rockW ?? 1;
  for (const A of pts) {
    let v = 0;
    around(A.x, A.z, 7, (B) => {
      if (A.dx * B.dx + A.dz * B.dz > 0.2 && Math.abs(A.y - B.y) < 3) v += B.stay * mix(rockW, 1, B.mas);
    });
    A.merit =
      v *
      (0.25 + 0.75 * smoothstep(3, 6.5, A.y)) *
      (1 - 0.6 * smoothstep(14, 18, A.y)) *
      (1 + 0.2 * (A.dx * WX + A.dz * WZ)) *
      (A.O.land >= 0 ? 0.7 : 1) *
      (A.mas ? 1 : 1 + smoothstep(5, 12, A.y)) *
      mix(rockW, 1, A.mas) *
      (A.O.flat ? 1.6 : 1) *
      (0.85 + 0.3 * hash(A.x, A.z));
  }
  for (const A of pts) if (!A.mas) A.merit *= 1 + 2.5 * nearLanding(A.x, A.z);
  const order = [...pts].sort((a, b) => b.merit - a.merit);
  const out = [],
    max = opts.count ?? 14,
    sp = opts.sp ?? 1.25;
  let top = 0,
    tries = 0;
  for (const A of order) {
    if (out.length >= max || tries > 500) break;
    if (A.taken) continue;
    if (out.length && A.merit < top * 0.02) break;
    const isRock = !A.mas;
    if (isRock && out.filter((F) => !F.mas).length >= (opts.rocks ?? 6)) continue;
    tries++;
    const tol = isRock ? 1.4 : 1.1;
    const L0 = onLip(D, A.x, A.z, A.y, A.dx, A.dz, tol);
    if (!L0) {
      continue;
    }
    const rel = out.length ? clamp(Math.sqrt(A.merit / (top || A.merit)), 0.3, 0.85) : 1,
      seed = hash(A.x, A.z);
    const lim = (opts.len ?? 22) * (out.length ? 0.8 + 0.2 * rel : 1) * (isRock ? 0.7 : 1);
    const gapO = isRock ? 5 : 2.5,
      used = (x, z) => out.some((F) => F.cols.some((c) => Math.abs(c.x - x) < gapO && Math.abs(c.z - z) < gapO));
    if (used(L0.x, L0.z)) {
      A.taken = true;
      continue;
    }
    const trace = (sg) => {
      const T = [];
      let c = { ...L0, dx: A.dx, dz: A.dz };
      for (let i = 1; i * sp <= lim; i++) {
        const nx = c.x - c.dz * sg * sp,
          nz = c.z + c.dx * sg * sp,
          e2 = 2.5;
        let gx = D.lin(nx - e2, nz, D.bed) - D.lin(nx + e2, nz),
          gz = D.lin(nx, nz - e2) - D.lin(nx, nz + e2);
        const gl = Math.hypot(gx, gz) || 1;
        gx /= gl;
        gz /= gl;
        let dx = c.dx,
          dz = c.dz;
        if (!isRock && gx * dx + gz * dz > 0.75 && gx * A.dx + gz * A.dz > 0.3) {
          dx = mix(dx, gx, 0.35);
          dz = mix(dz, gz, 0.35);
          const l = Math.hypot(dx, dz);
          dx /= l;
          dz /= l;
        }
        const y = mix(c.y, L0.y, 0.3);
        const q = onLip(D, nx, nz, y, dx, dz, tol);
        if (!q || Math.hypot(q.x - nx, q.z - nz) > (isRock ? 4 : 1.5) || used(q.x, q.z)) break;
        if (Math.abs(q.y - L0.y) > (isRock ? 4 : 1.3)) break;
        c = { x: q.x, z: q.z, y: q.y, dx, dz, s: i * sp * sg };
        T.push(c);
      }
      return T;
    };
    const cols = [...trace(-1).reverse(), { x: L0.x, z: L0.z, y: L0.y, dx: A.dx, dz: A.dz, s: 0 }, ...trace(1)];
    if (cols.length < 4) {
      tries++;
      continue;
    }
    if (!isRock && out.filter((F) => F.mas).length >= 4) continue;
    for (let it = 0; it < 6; it++) {
      const o = cols.map((c) => ({ x: c.x, y: c.y, z: c.z, dx: c.dx, dz: c.dz }));
      for (let i = 1; i < cols.length - 1; i++)
        for (const f in o[i]) cols[i][f] = 0.5 * o[i][f] + 0.25 * (o[i - 1][f] + o[i + 1][f]);
    }
    for (const c of cols) {
      const l = Math.hypot(c.dx, c.dz);
      c.dx /= l;
      c.dz /= l;
      c.raw = new Float32Array(NF);
      c.v = 0;
      c.vs = 0;
    }
    const Q = new Float32Array(NF);
    for (const c of cols)
      around(c.x, c.z, isRock ? 8 : 10, (B) => {
        if (B.taken || B.dx * c.dx + B.dz * c.dz < 0.2 || Math.abs(B.y - c.y) > 3.5) return;
        B.taken = true;
        let best = c,
          bd = 1e9;
        for (const d of cols) {
          const e = (d.x - B.x) ** 2 + (d.z - B.z) ** 2;
          if (e < bd) {
            bd = e;
            best = d;
          }
        }
        for (let f = 0; f < NF; f++) {
          const q = B.O.q[f];
          best.raw[f] += q;
          Q[f] += q;
          best.v += q * B.O.v[f];
          best.vs += q;
        }
      });
    if (!out.length) top = A.merit;
    const m = cols.length,
      C0 = cols[m >> 1];
    cols.forEach((c, i) => (c.s = (i - (m >> 1)) * sp));
    out.push({
      x: C0.x,
      y: C0.y,
      z: C0.z,
      dx: C0.dx,
      dz: C0.dz,
      q: Q,
      cols,
      mid: 0,
      half: (m * sp) / 2,
      sp,
      rel,
      seed,
      mas: A.mas,
      peak: Math.max(...Q),
    });
  }
  return out;
}

function wearProfile(F, noise) {
  const rng = makeRng(1000 + Math.floor(F.seed * 9000)),
    L = F.half * 2,
    m = F.cols.length;
  const vol = F.cols.map((c) => c.vs),
    vs = vol.map((_, i) => {
      let s = 0;
      for (let d = -4; d <= 4; d++) s += (vol[i + d] || 0) * (5 - Math.abs(d));
      return s;
    });
  const mean = vs.reduce((a, b) => a + b, 0) / m + 1e-6;
  const lobes = [];
  let best = 0,
    bs = -1;
  F.cols.forEach((c, i) => {
    const u = Math.abs(c.s / F.half),
      s = (vs[i] + 0.5 * mean) * (1 - smoothstep(0.2, 0.7, u) * 0.95) + rng.next() * mean * 0.2;
    if (s > bs) {
      bs = s;
      best = i;
    }
  });
  const w0 = clamp(L * 0.24, 2.6, 5.5);
  const s0 = F.cols[best].s,
    sg = Math.abs(s0) > F.half * 0.15 ? (s0 > 0 ? -1 : 1) : F.seed > 0.5 ? 1 : -1;
  const place = (o, back, fore, d) =>
    lobes.push({ s: s0 + o * sg, wl: sg > 0 ? back : fore, wr: sg > 0 ? fore : back, d });
  place(0, w0 * 0.45, w0 * 0.9, 1);
  place(w0 * 1.5, w0 * 0.15, w0 * 0.25, 0.85);
  place(-w0 * rng.range(1.3, 2.6), w0 * 0.3, w0 * 0.15, 0.7);
  place(w0 * rng.range(3.2, 4.5), w0 * 0.2, w0 * 0.15, 0.75);
  place(w0 * rng.range(2.0, 2.4), w0 * 0.3, w0 * 0.2, 0.85);
  if (L > 34 && Math.abs(s0 + sg * L * 0.55) < F.half * 0.8) {
    place(L * 0.55, w0 * 0.3, w0 * 0.25, 0.8);
    place(L * 0.55 + w0 * 1.2, w0 * 0.15, w0 * 0.15, 0.7);
  }
  const E = F.cols.map((c, i) => {
    let d = 0;
    for (const l of lobes) {
      const o = c.s - l.s,
        w = o < 0 ? l.wl : l.wr;
      d = Math.max(d, l.d * Math.exp(-((o / w) ** 2)));
    }
    d = Math.min(1.1, d);
    return 1 - d * (0.8 + 0.2 * clamp(vs[i] / mean, 0, 1.5)) + 0.06 * noise.noise3(c.x / 4, 1.3, c.z / 4);
  });
  const e0 = Math.min(...E);
  F.lobes = lobes;
  return E.map((e) => e - e0);
}

export function emitOutfalls(D, F_, sea, all, finish, { SFPS, NS, SK, MAXL }, opts = {}) {
  const coh = loopNoise(911),
    noise = makeNoise(55);
  const sn = makeNoise(1237);
  const slug = (s, t, sc, f, o, v = 1.5) => {
    const a = (t / LOOP) * 6.2832,
      r = (LOOP / 6.2832) * f,
      x = s / sc;
    return sn.noise3(x + Math.cos(a) * r, Math.sin(a) * r + x * 0.37 * Math.sign(v), o) * 1.8;
  };
  const at = (A, t) => {
    const ff = t * FPS,
      i0 = Math.floor(ff) % NF;
    return mix(A[i0], A[(i0 + 1) % NF], ff - Math.floor(ff));
  };
  for (const F of F_) {
    const m = F.cols.length,
      R = Math.max(2, Math.round(6 / F.sp));
    F.E = wearProfile(F, noise);
    F.drive = F.cols.map((c, i) => {
      const o = new Float32Array(NF);
      let n = 0;
      for (let d = -R; d <= R; d++) {
        const j = i + d;
        if (j < 0 || j >= m) continue;
        const w = 1 - Math.abs(d) / (R + 2);
        n += w;
        const q = F.cols[j].raw;
        for (let f = 0; f < NF; f++) o[f] += q[f] * w;
      }
      for (let f = 0; f < NF; f++) o[f] /= Math.max(n, R * 0.7);
      return tsm(bleed(o, 0.2, 1.8), 3);
    });
    F.tot = tsm(bleed(F.q, opts.hold ?? 0.3, 2.4), 3);
    const srt = Array.from(F.tot).sort((a, b) => a - b);
    F.own = srt[Math.floor(srt.length * 0.96)] + 1e-3;
  }
  const gref = F_[0]?.own || 1;
  const shareW = F_.map((F, k) => (k ? 0.45 + F.rel * 0.6 : 1.8) * (F.mas ? 1 : 0.4 + 0.3 * nearLanding(F.x, F.z))),
    wsum = shareW.reduce((a, b) => a + b, 0) || 1;
  F_.forEach((F, k) => {
    const m = F.cols.length;
    F.ref = Math.max(F.own * (k ? 1 : 0.8), gref * (F.mas ? 0.08 : 0.08));
    F.power = clamp(1.0 + 0.4 * F.rel, 1.0, 1.4);
    let lowest = 0;
    for (const c of F.cols) {
      c.g = Float32Array.from({ length: 60 }, (_, i) =>
        D.at(c.x + c.dx * (i * 0.25 - 0.5), c.z + c.dz * (i * 0.25 - 0.5)),
      );
      let low = 1e9;
      for (let i = 14; i < 32; i++) low = Math.min(low, c.g[i]);
      if (low > 1.5) lowest++;
    }
    F.landed = lowest > m / 2;
    const allow = Math.min(
        F.half * (F.mas ? (opts.cover ?? 0.75) * (0.5 + 0.5 * F.rel) : 1.1),
        ((opts.area ?? 170) * shareW[k]) / Math.max(wsum, 6),
      ),
      Wmax = Math.max(2.5, allow / F.sp);
    F.open = allow;
    const act = new Float32Array(NF);
    let mem = 0,
      since = 0;
    for (let f = -2 * NF; f < NF; f++) {
      const i = ((f % NF) + NF) % NF,
        q = F.tot[i] / F.ref;
      const was = F.tot[(i - 2 * FPS + NF) % NF] / F.ref;
      if (q < 0.05 || (q > was * 1.6 + 0.08 && since > 4)) {
        since = 0;
        if (q >= 0.05) mem = q;
      } else if (q > 0.5 * mem || since > 0) since += 1 / FPS;
      mem = Math.max(q, mem * Math.exp(-1 / (FPS * 12)));
      if (f >= 0)
        act[i] =
          (0.4 + 0.8 * smoothstep(0, 0.9, mem)) *
          Math.pow(q / (mem + 1e-6), opts.fall ?? 0.9) *
          Math.exp(-(opts.age ?? 0.45) * Math.max(0, since - 1.0)) *
          smoothstep(0.05, 0.15, q);
    }
    F.act = tsm(act, 3);
    for (let f = 0; f < NF; f++)
      F.act[f] =
        Math.max(F.act[f] * 1.25, afterDrainAt(f / FPS, F.x, F.z) * (F.mas ? 1 : 0.8) * (0.6 + 0.4 * F.rel)) *
        runoffAt(f / FPS, F.x, F.z);
    const dirv = F.seed > 0.5 ? 1 : -1,
      o0 = F.seed * 37;
    F.table = Array.from({ length: NS }, (_, s) => {
      const t = s / SFPS,
        a = at(F.act, t),
        now = F.drive.map((d) => at(d, t));
      const mean = now.reduce((p, q) => p + q, 0) / m + 1e-6;
      const br = 1.0 + 0.55 * a * slug(0, t, 1, 0.7, o0 + 3);
      const W = Wmax * a * br;
      const sc = F.cols.map(
        (c, i) =>
          (1 - Math.min(1.1, F.E[i])) * (1.1 + 0.3 * (1 - Math.min(1, a))) +
          0.35 * clamp(now[i] / mean - 0.6, -0.6, 1.4) +
          0.9 * slug(c.s, t, 9, 0.6, o0 + 11, dirv) +
          0.45 * slug(c.s, t, 4, 0.9, o0 + 23, dirv) -
          1.2 * (1 - smoothstep(0, 3.5, Math.min(i, m - 1 - i))),
      );
      const srt = sc.slice().sort((p, q) => q - p),
        fi = clamp(W, 0, m - 1.01),
        th = mix(srt[fi | 0], srt[(fi | 0) + 1], fi - (fi | 0)) + (W < 1 ? (1 - W) * 0.3 : 0);
      const lv = now.map((q) => clamp(a * (0.6 + 0.4 * Math.min(2, q / mean)), 0, 1.5));
      const pulse = F.cols.map((c) => slug(c.s, t, 6, 1.1, o0 + 41, dirv));
      return {
        lv,
        sc,
        th,
        a: a * smoothstep(0.8, 2.2, W),
        pulse,
        sh: sea.at(F.x + F.dx * 4, F.z + F.dz * 4, t + 1),
        fill: 0,
      };
    });
    const thr = tsm(
      F.table.map((T) => T.th),
      3,
    );
    const A = F.cols.map((_, i) =>
      tsm(
        Float32Array.from(F.table, (T, s) => {
          const head = T.sc[i] - thr[s],
            on = smoothstep(0.03, 0.15, T.a);
          return (
            smoothstep(-0.03, 0.16, head) *
            clamp(0.62 + 0.6 * clamp(head / 0.45, 0, 1) + 0.55 * T.pulse[i], 0.35, 1.35) *
            on *
            (F.power > 1.1 ? 1.05 : 0.95)
          );
        }),
        2,
      ),
    );
    const Sus = A.map((q) => tsm(q, 6));
    const B = A.map((q, i) =>
      q.map((v, s) => Math.max(v, 0.75 * Sus[i][s]) * smoothstep(0.2, 0.45, Sus[i][s] + 0.1 * (v - Sus[i][s]))),
    );
    F.table.forEach((T, s) => {
      T.amt = Array.from(
        { length: m },
        (_, i) => 0.6 * B[i][s] + 0.2 * (B[Math.max(0, i - 1)][s] + B[Math.min(m - 1, i + 1)][s]),
      );
      T.amt = T.amt.map((v) => (v < 0.15 ? 0 : v * smoothstep(0.15, 0.3, v)));
      T.fill = clamp(T.a, 0, 1.3);
    });
  });
  for (const F of F_) {
    const { table, cols: C, E, power, landed } = F,
      m = C.length;
    const gy = landed ? Math.min(F.y - 2, C.reduce((a, c) => a + c.g[20], 0) / m) : -6;
    for (const T of table) {
      const drop = Math.max(1.2, F.y - (landed ? gy : T.sh - 0.8));
      T.life = clamp(Math.sqrt((2 * drop) / G9) + 0.03, 0.45, MAXL);
    }
    const life = tsm(
      table.map((T) => T.life),
      3,
    );
    let clr = C.map((c) => {
      const o = new Float32Array(45);
      let r = 0;
      for (let d = 0; d < 45; d++) {
        const y = c.y - d * 0.5;
        if (!(landed && y < gy + 0.6))
          while (r < 13 && c.g[clamp(Math.round((r + 0.8) * 4), 0, 59)] > y - 0.3) r += 0.125;
        o[d] = r;
      }
      return o;
    });
    for (let it = 0; it < 3; it++)
      clr = clr.map((o, i) =>
        o.map((v, d) =>
          Math.max(v * 0.9, 0.5 * v + 0.25 * (clr[Math.max(0, i - 1)][d] + clr[Math.min(m - 1, i + 1)][d])),
        ),
      );
    const lean = C.map((c) => {
      let b = F.lobes[0];
      for (const l of F.lobes) if (Math.abs(l.s - c.s) < Math.abs(b.s - c.s)) b = l;
      return clamp((c.s - b.s) / (1.6 * (c.s < b.s ? b.wl : b.wr)), -1, 1);
    });
    const cols = C.map((c, i) => {
      const nodes = table.map((T, s) => ({ amt: T.amt[i], s })),
        lobe = clamp(1 - E[i] * 1.5, 0, 1);
      const lvs = tsm(
          table.map((T) => clamp(Math.sqrt(Math.max(0, T.lv[i])), 0, 1.3)),
          4,
        ),
        sw = table.map((_, s) => slug(c.s, s / SFPS, 10, 0.6, F.seed * 37 + 57)),
        pv = table.map((_, s) => slug(c.s, s / SFPS, 8, 0.7, F.seed * 37 + 71));
      return finish(
        nodes,
        (n, t) => {
          const s = Math.round(t * SFPS) % NS,
            T = table[s],
            a = n.amt,
            fl = lvs[s],
            L = life[s];
          const th = clamp(
            ((F.mas ? 0.4 : 0.2) + (F.mas ? 0.6 : 0.25) * fl) * (0.5 + 0.6 * a) * (0.6 + 0.4 * power),
            0.25,
            1.4,
          );
          const vr =
            (F.mas ? 1.6 + 3.0 * Math.min(fl, 1.1) : 0.8 + 1.2 * fl) *
            (0.75 + 0.25 * power) *
            (0.75 + 0.5 * clamp(a, 0, 1.2) * (0.6 + 0.4 * lobe)) *
            clamp(1 + 0.35 * pv[s], 0.7, 1.4);
          const keys = new Float32Array(SK * 3);
          for (let k = 0; k < SK; k++) {
            const f = k / (SK - 1),
              ag = f * L,
              drop = 0.5 * G9 * ag * ag - 0.2 * ag - 0.05 - 0.2 * th;
            let r = (vr * (1 - Math.exp(-0.6 * ag))) / 0.6 - 0.35;
            if (!F.mas && drop > 0.3) r = Math.max(r * 0.4, clr[i][clamp(Math.ceil(drop * 2), 0, 44)] - 0.3);
            if (F.mas && drop > 0.3) r = Math.max(r, clr[i][clamp(Math.ceil(drop * 2), 0, 44)]);
            const l = sw[s] * ag * ag * 0.6 + lean[i] * f * f * f * (0.5 + 0.6 * fl) * clamp(1 + pv[s], 0.3, 1.6);
            if (!F.mas) {
              r += 0.4;
            }
            keys[k * 3] = c.x + c.dx * r - c.dz * l;
            keys[k * 3 + 1] = c.y - drop;
            keys[k * 3 + 2] = c.z + c.dz * r + c.dx * l;
          }
          let wsum2 = 0,
            csum = 0;
          for (let d = -3; d <= 3; d++) {
            const v = T.amt[i + d] || 0;
            wsum2 += v;
            csum += v * d;
          }
          const across = wsum2 > 0.05 ? -csum / wsum2 / 1.1 : 0;
          const side = clamp(across + lean[i] * 0.25, -1, 1);
          return { keys, life: L, th, air: landed ? 2 : 1, gate: fl, side };
        },
        { x: c.x, y: c.y, z: c.z, dx: c.dx, dz: c.dz, s: i * F.sp, bx: 0 },
      );
    });
    all.push({ kind: 1, cols, bundle: true, chr: [F.seed, F.mas ? mix(0.6, 0.45, F.rel) : 2.0, power] });
  }
}

export function apron(D, R, outfalls, NS) {
  const idx = new Int32Array(D.N).fill(-1);
  R.list.forEach((o, k) => (idx[o] = k));
  const add = new Map();
  for (const F of outfalls)
    F.cols.forEach((c, i) => {
      const A = Array.from({ length: NF }, (_, f) => F.table[Math.floor(((f + 3) / NF) * NS) % NS].amt[i]);
      if (!A.some((v) => v > 0.1)) return;
      for (let r = 0.2; r < 9; r += D.c * 0.8)
        for (let l = -0.6 - r * 0.25; l <= 0.6 + r * 0.25; l += D.c * 0.8) {
          const o = D.idx(c.x - c.dx * r - c.dz * l, c.z - c.dz * r + c.dx * l);
          if (o < 0 || idx[o] < 0 || Math.abs(D.bed[o] - c.y) > 0.5 || (add.get(o)?.r ?? 99) <= r) continue;
          add.set(o, { c, r, A });
        }
    });
  const enc = (v) => clamp(Math.round(v * 10.6 + 128), 0, 255);
  for (const [o, { c, r, A }] of add) {
    const k = idx[o] * 2,
      fall = 1 - smoothstep(2.5, 9, r);
    for (let f = 0; f < NF; f++) {
      const a = A[f];
      if (a < 0.05) continue;
      const e = R.frames[f],
        h0 = ((e[k] & 65535) / 65535) ** 2 * 6,
        h1 = Math.max(h0, (0.12 + 0.25 * a) * fall);
      const fm = Math.max(((e[k] >> 16) & 255) / 255, 0.95 * Math.min(1, a * 1.4) * fall),
        wet = Math.max((e[k] >>> 24) / 255, 0.8);
      const q = e[k + 1],
        vx = h0 > 0 ? ((q & 255) - 128) / 10.6 : 0,
        vz = h0 > 0 ? (((q >> 8) & 255) - 128) / 10.6 : 0,
        w = h0 > 0 ? 0.9 * fall : 1,
        sp = 2.2 + 1.5 * a;
      e[k] =
        (Math.round(Math.sqrt(Math.min(h1, 6) / 6) * 65535) |
          (Math.round(fm * 255) << 16) |
          (Math.round(wet * 255) << 24)) >>>
        0;
      e[k + 1] = (enc(mix(vx, c.dx * sp, w)) | (enc(mix(vz, c.dz * sp, w)) << 8)) >>> 0;
      if (h1 > R.hmax[o]) R.hmax[o] = h1;
    }
  }
}

export function drainTrail(D, R, cache, keep, nc) {
  const lev = new Float32Array(nc);
  const order = [];
  for (let i = 0; i < nc; i++) if (D.built[R.list[keep[i]]] < 0.5) order.push(i);
  const src = new Float32Array(nc * NF);
  const dec = Math.exp(-1 / (FPS * 1.8));
  for (let f = -NF / 2; f < NF; f++) {
    const F = (f + NF) % NF;
    for (const i of order) {
      const d = (cache[(F * nc + i) * 2] & 65535) / 65535,
        h = d * d * 6;
      const v = Math.max(Math.min(1, h / 0.3), lev[i] * dec);
      lev[i] = v;
      if (f >= 0) src[F * nc + i] = v;
    }
  }
  for (let f = 0; f < NF; f++)
    for (const i of order) {
      const q = (f * nc + i) * 2 + 1;
      cache[q] = ((cache[q] & 0xffff) | (Math.round(clamp(src[f * nc + i], 0, 1) * 255) << 16)) >>> 0;
    }
}
