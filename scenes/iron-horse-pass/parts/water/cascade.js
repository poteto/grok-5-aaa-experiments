//
//
//
//
//
//
//
import { rockMesh } from './cascaderocks.js';
import { f32, streamFroth, raiseRelief, packRelief } from './cascaderelief.js';
import { G, clamp, sat, ss, mix, blur, smooth1, vnoise, rng, hash2 } from './util.js';

//
//
//
//
//
//
export const CASCADE = {
  up: 190,
  down: 120,
  lead: 80,
  amt: 1,
  cover: 0.17,
  behind: 0,
  rocks: 1,
  grade: 0.11,
  swell: 0.4,
  spread: 4,
  gap: 66,
  near: 36,
  tail: 1.4,
  light: 0.92,
  froth: 0.15,
  deep: 1,
  air: 1,
  stock: 0.8,
  peak: 1,
  ledge: 4,
  fade: 150,
  spray: 1,
  waves: 1,
  force: 1,
};
const LIVE = { light: 7, froth: 27, deep: 35 };
const pname = (k) => 'cascade' + k[0].toUpperCase() + k.slice(1);
//
//
export function cascadeOpts(P, plan) {
  const o = {};
  for (const k in CASCADE) if (!(k in LIVE)) o[k] = P(pname(k), CASCADE[k]);
  if (Array.isArray(plan)) o.reach = plan;
  else if (plan) for (const k in plan) if (plan[k]) o[k] = plan[k];
  return o;
}
export function CASCADE_KNOBS(C, U) {
  return Object.entries(LIVE).map(([k, i]) => {
    U[i] = CASCADE[k];
    return [pname(k), i];
  });
}
export const keepBanks = (bed, opts) =>
  opts.cascade && opts.cascade.amt > 0 && opts.cascade.swell > 0 ? f32(bed) : null;

const key = (a, b, s) => rng(1 + Math.floor(hash2(a, b, s) * 1e7));

//
//
const rowAtZ = (C, z) => {
  let b = 0;
  for (let j = 1; j < C.NZ; j++) if (Math.abs(C.fr[4 * j + 1] - z) < Math.abs(C.fr[4 * b + 1] - z)) b = j;
  return b;
};
function reachOf(C, K, grade) {
  const { NZ, dx, fr } = C,
    sOf = (j) => (j + 0.5) * dx - C.mid;
  if (K.reach || K.ledges) {
    let a = 1e9,
      b = -1e9;
    if (K.reach)
      for (let j = 0; j < NZ; j++) {
        const z = fr[4 * j + 1];
        if (z >= K.reach[0] && z <= K.reach[1]) {
          a = Math.min(a, sOf(j));
          b = Math.max(b, sOf(j));
        }
      }
    //
    if (K.ledges)
      for (const l of K.ledges) {
        const s = sOf(rowAtZ(C, l.z));
        a = Math.min(a, s - 25);
        b = Math.max(b, s + l.len + 40);
      }
    if (b - a > 40) return { a, b, from: 'declared' };
  }
  const jm = clamp(Math.round(C.mid / dx), 0, NZ - 1),
    gap = Math.round(30 / dx);
  let m = -1;
  for (let d = 0; d < 40 / dx && m < 0; d++)
    for (const j of [jm - d, jm + d])
      if (j >= 0 && j < NZ && grade[j] > 0.045) {
        m = j;
        break;
      }
  if (m >= 0) {
    const walk = (dir) => {
      let last = m;
      for (let j = m; j >= 0 && j < NZ && Math.abs(j - last) < gap; j += dir) if (grade[j] > 0.035) last = j;
      return last;
    };
    const a = sOf(walk(-1)),
      b = sOf(walk(1));
    if (b - a > 60) return { a: Math.max(a, -260), b: Math.min(b, 200), from: 'grade' };
  }
  return { a: -K.up, b: K.down, from: 'default' };
}

function zoneOf(C, seed, opt) {
  const K = { ...CASCADE, ...opt },
    { NX, NZ, dx, bed, lo, hi, level } = C;
  //
  const g0 = new Float64Array(NZ),
    w = Math.round(20 / dx);
  for (let j = 0; j < NZ; j++) {
    const a = Math.max(0, j - w),
      b = Math.min(NZ - 1, j + w);
    g0[j] = Math.max(0, (level[a] - level[b]) / ((b - a) * dx));
  }
  const grade = smooth1(g0, 15 / dx),
    R = reachOf(C, K, grade);
  const zone = new Float64Array(NZ);
  let gs = 0,
    gn = 0;
  for (let j = 0; j < NZ; j++) {
    const d = (j + 0.5) * dx - C.mid,
      edge = ss(10, 35, Math.min(j, NZ - 1 - j) * dx);
    //
    const core = ss(R.a - 20, R.a + 10, d) * ss(R.b + 20, R.b - 10, d);
    const run = ss(R.a - Math.max(K.lead, 1), R.a - 5, d) * ss(R.b + 45, R.b, d);
    zone[j] = Math.max(core, run) * edge;
    if (core > 0.5) {
      gs += grade[j];
      gn++;
    }
  }
  //
  const own = gn ? ss(0.025, 0.06, gs / gn) : 0;
  const Q = (C.cascade = { K, zone, seed, grade, reach: R, own, mean: gn ? gs / gn : 0 });
  const swell = K.swell * (1 - own);
  if (swell < 0.05) return;
  //
  const sw = Float64Array.from(zone, (v) => swell * ss(0, 1, v));
  Q.swell = smooth1(smooth1(sw, 25 / dx), 25 / dx);
  if (C.banks)
    for (let j = 0; j < NZ; j++) {
      const ext = Math.round((K.spread * sat(Q.swell[j] / swell)) / dx);
      if (!ext) continue;
      const a = clamp(lo[j] - ext, 1, NX - 2),
        b = clamp(hi[j] + ext, 1, NX - 2);
      for (let i = a - 1; i <= b + 1; i++) if (i < lo[j] - 1 || i > hi[j] + 1) bed[j * NX + i] = C.banks[j * NX + i];
      lo[j] = a;
      hi[j] = b;
    }
}

//
function geom(Q, seed) {
  const { lo, hi } = Q,
    cA = (st, f) => mix(lo[st.j], hi[st.j], f);
  const lip = (st, a) => {
    if (st.prof) {
      const f = clamp((a - st.prof.a0) / st.prof.da, 0, st.prof.o.length - 1.001),
        i = f | 0;
      return mix(st.prof.o[i], st.prof.o[i + 1], f - i);
    }
    let o = st.skew * (a - cA(st, 0.5)) + 2.5 * (vnoise(a / 5, st.ph, seed + 3110) - 0.5);
    for (const c of st.chutes) o += st.vee * (c.main ? 1 : 0.6) * Math.exp(-(((a - cA(st, c.f)) / (c.hw * 1.6)) ** 2));
    o = clamp(o, -9, 9);
    return st.ledge ? st.ledge.o0 + o * st.ledge.k : o;
  };
  const inChute = (st, a) => {
    let m = 0;
    for (const c of st.chutes) m = Math.max(m, Math.exp(-(((a - cA(st, c.f)) / c.hw) ** 2)));
    return m;
  };
  //
  const span = (st, f) => ss(st.f0 - 0.12, st.f0 + 0.08, f) * ss(st.f1 + 0.12, st.f1 - 0.08, f);
  return { lip, inChute, cA, span };
}

export function shapeCascade(C, seed = 1, opt = {}) {
  if (!opt || !(opt.amt ?? 1)) {
    delete C.banks;
    return null;
  }
  const t0 = performance.now();
  zoneOf(C, seed, opt);
  delete C.banks;
  const Q = C.cascade,
    K = Q.K,
    { NX, NZ, dx, W, level, bed } = C,
    N = NX * NZ;
  const Z = Q.zone,
    cells = (m) => Math.max(1, Math.round(m / dx)),
    rj = (j) => clamp(Math.round(j), 0, NZ - 1);
  const sOf = (j) => (j + 0.5) * dx - C.mid,
    jOf = (s) => (s + C.mid) / dx - 0.5;
  const aOf = (i) => (i + 0.5) * dx - W / 2,
    iOf = (a) => (a + W / 2) / dx - 0.5;
  const idx = (a, s) => rj(jOf(s)) * NX + clamp(Math.round(iOf(a)), 0, NX - 1);
  const R1 = () => new Float64Array(NZ);
  const grade = Q.grade;
  //
  const ledges = (Q.ledges = []);
  if (K.ledge > 0)
    C.falls = C.falls.filter((f) => {
      if (f.D < K.ledge && Z[rj(f.a)] > 0.5) {
        ledges.push({ s: sOf((f.a + f.b) / 2), D: f.D, a: f.a, b: f.b, o0: 0, k: 1 });
        return false;
      }
      return true;
    });
  if (ledges.length && !C.falls.length && C.riffles === undefined) C.riffles = 0;
  const keep = R1().fill(1);
  for (const f of C.falls)
    for (let j = 0; j < NZ; j++) {
      const d = j < f.a ? (f.a - j) * dx : j > f.b ? (j - f.b) * dx : 0;
      keep[j] = Math.min(keep[j], ss(3, 10, d));
    }
  const str = R1();
  //
  const ramp = (Q.ramp = R1());
  for (let j = 0; j < NZ; j++) {
    ramp[j] = K.fade > 0 ? ss(Q.reach.a - 0.1 * K.fade, Q.reach.a + 0.9 * K.fade, sOf(j)) : 1;
    str[j] = K.amt * Z[j] * (0.85 + 0.35 * ss(0.01, 0.14, grade[j])) * (0.3 + 0.7 * ramp[j]);
  }
  Q.keep = keep;
  Q.str = str;
  //
  const given = (Q.given = R1());
  if (K.given)
    for (let j = 0; j < NZ; j++) {
      const g = K.given,
        f = clamp((C.fr[4 * j + 1] - g.z0) / g.dz, 0, g.v.length - 1);
      given[j] = g.v[Math.round(f)] || 0;
    }
  if (Q.swell) {
    const sw = smooth1(
      Float64Array.from(Q.swell, (v, j) => v * keep[j]),
      cells(8),
    );
    for (let j = 0; j < NZ; j++) level[j] += sw[j];
    Q.swell = sw;
  }
  const lv = (k) => level[(k / NX) | 0] + C.dl[k];
  //
  const L0 = R1(),
    H0 = R1(),
    cen = R1(),
    dep = R1(),
    wetW = R1();
  for (let j = 0; j < NZ; j++) {
    let a = -1,
      b = -1,
      wsum = 0,
      c = 0,
      m = 0;
    for (let i = C.lo[j]; i <= C.hi[j]; i++) {
      const k = j * NX + i,
        d = lv(k) - bed[k];
      if (d > 0.15) {
        if (a < 0) a = i;
        b = i;
        wsum += d * d;
        c += d * d * i;
        m = Math.max(m, d);
        wetW[j] += dx;
      }
    }
    if (a < 0) {
      L0[j] = j ? L0[j - 1] : aOf(C.lo[j]);
      H0[j] = j ? H0[j - 1] : aOf(C.hi[j]);
      cen[j] = j ? cen[j - 1] : 0;
      dep[j] = 0;
      continue;
    }
    L0[j] = aOf(a);
    H0[j] = aOf(b);
    cen[j] = aOf(c / wsum);
    dep[j] = m;
  }
  const sm2 = (A, m) => smooth1(smooth1(A, cells(m)), cells(m));
  const lo = sm2(L0, 4),
    hi = sm2(H0, 4),
    mid = sm2(cen, 8);
  Object.assign(Q, { lo, hi, mid });
  let j0 = NZ,
    j1 = 0;
  for (let j = 0; j < NZ; j++)
    if (Z[j] > 0.02) {
      j0 = Math.min(j0, j);
      j1 = j;
    }
  Q.j0 = j0;
  Q.j1 = j1;
  Q.rocks = [];
  Q.steps = [];
  Q.others = [];
  Q.info = {};
  Q.pulse = R1();
  if (j1 <= j0) return Q;
  const have = C.boulders.map(([a, y, z, r]) => {
    const k = idx(a, z - C.mid);
    let top = -1e9;
    for (let d = -1; d <= 1; d++)
      for (let e = -1; e <= 1; e++) top = Math.max(top, bed[idx(a + d * dx, z - C.mid + e * dx)]);
    return { a, s: z - C.mid, r: r * 0.85, top: Math.min(y + r, top + 0.3) - lv(k), own: 0 };
  });
  //
  {
    const seen = new Uint8Array(N),
      dry = (k) => lv(k) - bed[k] < 0.05;
    for (let j = Math.max(1, j0); j <= Math.min(NZ - 2, j1); j++)
      for (let i = Math.ceil(iOf(L0[j])) + 1; i < iOf(H0[j]); i++) {
        const k0 = j * NX + i;
        if (seen[k0] || !dry(k0)) continue;
        const st = [k0];
        seen[k0] = 1;
        let n = 0,
          sx = 0,
          sz = 0,
          edge = false,
          top = 0;
        while (st.length) {
          const k = st.pop(),
            q = (k / NX) | 0,
            p = k % NX;
          n++;
          sx += p;
          sz += q;
          top = Math.max(top, bed[k] - lv(k));
          if (p <= iOf(L0[q]) || p >= iOf(H0[q]) || q < 1 || q > NZ - 2 || n > 600) {
            edge = true;
            continue;
          }
          for (const o of [1, -1, NX, -NX])
            if (!seen[k + o] && dry(k + o)) {
              seen[k + o] = 1;
              st.push(k + o);
            }
        }
        const A = n * dx * dx;
        if (edge || A < 1.5) continue;
        const a = aOf(sx / n),
          s = sOf(sz / n),
          r = Math.sqrt(A / 3.14);
        if (!have.some((o) => Math.hypot(o.a - a, o.s - s) < o.r + r))
          have.push({ a, s, r: Math.min(r, 5), top, own: 0 });
      }
  }
  //
  const blocks = (Q.blocks = []);
  if (K.blocks)
    for (const [x, z, r, top] of K.blocks) {
      let bj = 0,
        b = 1e18;
      const fr = C.fr;
      for (let j = 0; j < NZ; j += 8) {
        const d = (fr[4 * j] - x) ** 2 + (fr[4 * j + 1] - z) ** 2;
        if (d < b) {
          b = d;
          bj = j;
        }
      }
      for (let j = Math.max(0, bj - 8), e = Math.min(NZ - 1, bj + 8); j <= e; j++) {
        const d = (fr[4 * j] - x) ** 2 + (fr[4 * j + 1] - z) ** 2;
        if (d < b) {
          b = d;
          bj = j;
        }
      }
      const ex = x - fr[4 * bj],
        ez = z - fr[4 * bj + 1],
        a = ex * fr[4 * bj + 3] - ez * fr[4 * bj + 2],
        s = sOf(bj) + ex * fr[4 * bj + 2] + ez * fr[4 * bj + 3];
      if (Math.abs(a) > W / 2 + r || jOf(s) < 6 || jOf(s) > NZ - 8) continue;
      const k = idx(a, s),
        R = key(Math.round(x * 4), Math.round(z * 4), seed + 3400),
        y = lv(k);
      blocks.push({
        a,
        s,
        r: Math.min(r, 8),
        top,
        sub: top < 0,
        own: 1,
        given: 1,
        el: 0.9 + 0.2 * R(),
        rot: R() * 3.14,
        seed: Math.floor(R() * 1e6),
        y,
        depth: Math.max(y - bed[k], 0.3),
      });
    }
  for (let n = have.length - 1; n >= 0; n--)
    if (blocks.some((o) => Math.hypot(o.a - have[n].a, o.s - have[n].s) < o.r + have[n].r)) have.splice(n, 1);
  const known = [...have, ...blocks];
  //
  const nearFall = (s, u, d) => C.falls.some((f) => s > sOf(f.a) - u && s < sOf(f.b) + d);
  //
  const drop = R1();
  {
    const w = cells(3),
      wb = cells(25);
    for (let j = Math.max(w, j0 - 20); j <= Math.min(NZ - w - 1, j1 + 20); j++) {
      const a = rj(j - wb),
        b = rj(j + wb),
        bg = Math.max(0, (level[a] - level[b]) / ((b - a) * dx));
      let m = 0,
        n = 0;
      for (let i = C.lo[j]; i <= C.hi[j]; i += 2) {
        const k = j * NX + i;
        if (lv(k) - bed[k] < 0) continue;
        m += clamp(lv(k - w * NX) - lv(k + w * NX), -1, 6);
        n++;
      }
      drop[j] = Math.max(0, (n ? m / n : level[j - w] - level[j + w]) - bg * 2 * w * dx);
    }
  }
  //
  const spanW = sm2(
      Float64Array.from(L0, (v, j) => H0[j] - v),
      4,
    ),
    spanL = sm2(spanW, 35),
    pinch = R1();
  for (let j = 0; j < NZ; j++) {
    const up = spanW[rj(j - cells(25))],
      dn = spanW[rj(j + cells(25))];
    pinch[j] = Math.max(0, 1 - spanW[j] / Math.max(4, 0.5 * spanL[j] + 0.25 * (up + dn)));
  }
  //
  const mass = R1();
  for (const o of known) if (o.top > -0.1) mass[rj(jOf(o.s))] += o.r * o.r;
  const mS = sm2(mass, 6),
    mL = sm2(mass, 50),
    clus = R1();
  for (let j = 0; j < NZ; j++) {
    const here = mS[j] * 2 * cells(6) * 1.2;
    clus[j] = ss(1.5, 3.2, mS[j] / (mL[j] + 1e-4)) * ss(3, 12, here) + 0.5 * ss(14, 30, here);
  }
  //
  const g6 = R1(),
    g60 = R1();
  for (let j = 0; j < NZ; j++) {
    const g = (w) => {
      const a = rj(j - w),
        b = rj(j + w);
      return Math.max(0, (level[a] - level[b]) / Math.max(dx, (b - a) * dx));
    };
    g6[j] = g(cells(5));
    g60[j] = g(cells(60));
  }
  const steepRun = (j) => g6[j] > Math.max(0.035, 1.5 * g60[j]);
  const runHead = R1(),
    runLen = R1();
  for (let j = Math.max(1, j0); j < j1; j++)
    if (steepRun(j) && !steepRun(j - 1)) {
      let e = j,
        q = j;
      while (q < NZ - 1 && q - e < cells(6)) {
        if (steepRun(q)) e = q;
        q++;
      }
      const D_ = level[j] - level[e];
      if (D_ > 0.6 && (e - j) * dx > 5) {
        runHead[j] = ss(0.6, 2.5, D_);
        runLen[j] = (e - j) * dx;
      }
      j = e;
    }
  const ev = R1();
  for (let j = j0; j <= j1; j++)
    ev[j] =
      Math.max(1.6 * ss(0.2, 1.0, drop[j]), 1.8 * runHead[j]) +
      1.1 * ss(0.1, 0.3, pinch[j]) +
      1.0 * Math.min(clus[j], 1.3);
  {
    const rh = Float64Array.from(runHead);
    for (let j = j0; j <= j1; j++)
      if (rh[j] > 0)
        for (let q = rj(j - cells(4)); q <= rj(j + cells(4)); q++)
          ev[q] = Math.max(ev[q], 1.8 * rh[j] + 0.5 * ss(0.1, 0.3, pinch[q]));
  }
  const evS = smooth1(ev, cells(3));
  const sA = sOf(j0) + 6,
    sB = sOf(j1) - 15;
  const okAt = (s) => s >= sA && s <= sB && Z[rj(jOf(s))] > 0.6 && dep[rj(jOf(s))] > 0.3 && !nearFall(s, 14, 22);
  const picks = ledges.map((l) => ({ s: l.s, e: 3, ledge: l }));
  const clearOf = (s, g) => !picks.some((p) => Math.abs(p.s - s) < g);
  const DEC = K.ledges;
  if (DEC) {
    picks.length = 0;
    for (const l of DEC) {
      const j = rowAtZ(C, l.z),
        s = sOf(j);
      if (j < 5 || j > NZ - 20 || nearFall(s, 6, 10)) continue;
      const q = rj(j + 3 / dx),
        a =
          l.x === null || l.x === undefined
            ? null
            : (l.x - C.fr[4 * q]) * C.fr[4 * q + 3] - (l.z + 3 - C.fr[4 * q + 1]) * C.fr[4 * q + 2];
      picks.push({ s, e: 2, found: 1, dec: { ...l, a }, ledge: ledges.find((m) => Math.abs(m.s - s) < 12) || null });
    }
  }
  const cand = [];
  if (!DEC) {
    for (let j = j0 + 1; j < j1; j++)
      if (evS[j] > 0.55 && evS[j] >= evS[j - 1] && evS[j] > evS[j + 1])
        cand.push([evS[j] + 0.4 * ss(35, 5, Math.abs(sOf(j) + 15)), j]);
    cand.sort((p, q) => q[0] - p[0]);
    let nRuns = 0;
    for (let j = j0; j < j1; j++) if (runLen[j] > 0 && !nearFall(sOf(j), 14, 22)) nRuns++;
    for (const [e, j] of cand) {
      //
      let jb = j,
        rl = 0;
      for (let q = rj(j - cells(8)); q <= rj(j + cells(8)); q++) if (drop[q] > 0.25 && drop[q] > drop[jb]) jb = q;
      for (let q = rj(j - cells(14)); q <= rj(j + cells(8)); q++)
        if (runLen[q] > 0) {
          jb = q;
          rl = runLen[q];
          break;
        }
      if (!rl && nRuns >= 3 && clus[j] < 1.2) continue;
      const s = sOf(jb);
      if (okAt(s) && clearOf(s, K.near) && !picks.some((p) => p.rl && s > p.s && s < p.s + p.rl + 15))
        picks.push({ s, e, found: 1, rl });
    }
    //
    const fixed = () => [...picks.map((p) => p.s), ...C.falls.flatMap((f) => [sOf(f.a) - 10, sOf(f.b) + 15])];
    const invent = (s, n) => {
      //
      let b = s,
        bs = -1;
      for (let d = -10; d <= 10; d += 2) {
        const v = evS[rj(jOf(s + d))] + 2 * grade[rj(jOf(s + d))] - 0.01 * Math.abs(d);
        if (v > bs && okAt(s + d)) {
          bs = v;
          b = s + d;
        }
      }
      if (okAt(b)) picks.push({ s: b, e: 0.8, found: 0 });
    };
    if (!fixed().some((s) => s > -40 && s < 20)) invent(-12, 0);
    for (let n = 0; n < 12; n++) {
      const F = [sA - K.gap * 0.3, ...fixed().filter((s) => s > sA - 40 && s < sB + 40), sB + K.gap * 0.3].sort(
        (p, q) => p - q,
      );
      let best = 0,
        at = 0;
      for (let m = 0; m + 1 < F.length; m++)
        if (F[m + 1] - F[m] > best) {
          best = F[m + 1] - F[m];
          at = m;
        }
      if (best < K.gap * 1.35) break;
      const R = key(n, 17, seed + 3101),
        parts = Math.max(2, Math.round(best / K.gap));
      const before = picks.length;
      invent(F[at] + (best / parts) * (parts === 2 ? 0.8 + 0.4 * R() : 0.75 + 0.5 * R()), n);
      if (picks.length === before) {
        invent(F[at] + best * 0.5, n);
        if (picks.length === before) break;
      }
    }
  }
  picks.sort((p, q) => p.s - q.s);
  //
  const steps = Q.steps;
  let side = hash2(3, 1, seed + 3100) < 0.5 ? 1 : -1;
  picks.forEach((p, n) => {
    const s = p.s,
      j = rj(jOf(s)),
      L_ = p.ledge || null;
    const R = key(Math.round(s / 3), 7, seed + 3102),
      wid = Math.max(hi[j] - lo[j], 4);
    if (R() < 0.8) side = -side;
    const next = picks[n + 1]?.s ?? s + K.gap,
      prev = picks[n - 1]?.s ?? s - K.gap;
    let len = next - s;
    for (const f of C.falls) {
      const d = sOf(f.a) - s;
      if (d > 0) len = Math.min(len, d);
    }
    //
    const nearDeck = ss(60, 20, Math.abs(s + 5)),
      dc = p.dec;
    const weight = dc
      ? clamp(0.6 + 0.14 * dc.drop + 0.1 * nearDeck, 0.7, 1.2)
      : L_
        ? 1.25
        : clamp(0.8 + 0.5 * R() + 0.35 * nearDeck + 0.15 * Math.min(p.e, 2) * (p.found ? 1 : 0), 0.7, 1.35);
    const here = known.filter((o) => o.s > s - 8 && o.s < s + 14 && o.top > -0.1);
    //
    const pref = mix(0.5 + side * (0.1 + 0.15 * R()), (mid[j] - lo[j]) / wid, 0.3);
    const open = (f) => {
      let m = 0;
      for (let d = -8; d <= 14; d += 2) {
        const q = rj(jOf(s + d)),
          a = mix(lo[q], hi[q], f);
        for (const o of [-2.5, 0, 2.5]) {
          const k = idx(a + o, s + d);
          m += clamp(lv(k) - bed[k], -1.5, 1.5);
        }
      }
      return m / 36;
    };
    let f0 = pref,
      bs = -1e9;
    const sc = [];
    for (let f = 0.2; f <= 0.801; f += 0.05) {
      const o = open(f);
      sc.push([f, o]);
      const v = o - 1.0 * Math.abs(f - pref);
      if (v > bs) {
        bs = v;
        f0 = f;
      }
    }
    if (dc) {
      //
      const fd = clamp(
        dc.a === null ? 0.5 + 0.5 * dc.lane * Math.sign(C.fr[4 * j + 3] || 1) : (dc.a - lo[j]) / wid,
        0.12,
        0.88,
      );
      let b2 = -1e9;
      for (let f = fd - 0.12; f <= fd + 0.121; f += 0.03) {
        const v = open(f) - 4 * Math.abs(f - fd);
        if (v > b2) {
          b2 = v;
          f0 = f;
        }
      }
    }
    const chutes = [{ f: f0, hw: dc ? clamp(wid * 0.2, 2.6, 5) : clamp(wid * (0.12 + 0.06 * R()), 2, 5.5), main: 1 }];
    //
    let dr = 0;
    for (let q = rj(j - cells(5)); q <= rj(j + cells(5)); q++) dr = Math.max(dr, drop[q]);
    const isLedge = !!dc || !!p.rl || !!L_ || dr > 0.3 || pinch[j] > 0.15;
    let fa = -0.2,
      fb = 1.2;
    if (!isLedge) {
      if (here.length >= 3 && p.found) {
        const fs = here.map((o) => (o.a - lo[j]) / wid).sort((x, y) => x - y);
        fa = Math.min(fs[0] - 0.1, f0 - 0.15);
        fb = Math.max(fs[fs.length - 1] + 0.1, f0 + 0.15);
        if (fa < 0.15) fa = -0.2;
        if (fb > 0.85) fb = 1.2;
      } else if (wid > 16 && R() < 0.6) {
        const w = 0.5 + 0.25 * R();
        if (f0 < 0.5) fb = Math.max(w, f0 + 0.25);
        else fa = Math.min(1 - w, f0 - 0.25);
      }
    }
    if (!dc && wid > 20 && fb - fa > 0.9 && R() < 0.6) {
      let f1 = -1,
        b1 = -1e9;
      for (const [f, o] of sc)
        if (Math.abs(f - f0) > 0.35 && o > b1) {
          b1 = o;
          f1 = f;
        }
      if (f1 > 0 && b1 > 0.3) chutes.push({ f: f1, hw: clamp(wid * (0.06 + 0.03 * R()), 1.3, 3), main: 0 });
    }
    const D = clamp(0.6 + 6 * grade[j], 0.6, 1.2) * weight * Math.min(1, str[j]);
    const st = {
      s,
      j,
      wid,
      chutes,
      f0: fa,
      f1: fb,
      skew: (R() < 0.5 ? -1 : 1) * (0.15 + 0.4 * R()),
      vee: 3 + 4 * R(),
      ph: R() * 90,
      D: L_ || dc ? 0 : dr > 0.3 || p.rl ? 0.15 : D,
      drop: dc ? dc.drop : dr,
      dec: !!dc,
      rl: dc ? dc.len : p.rl || 0,
      found: !!p.found || !!L_,
      ledge: L_,
      len,
      pre: s - prev,
      weight,
      str: Math.max(str[j], 0.8 * K.amt * (0.3 + 0.7 * ramp[j])) * weight,
      R: Math.floor(R() * 1e6),
      side,
      prof: null,
    };
    //
    if (!L_ && (dr > 0.3 || dc)) {
      const w = cells(2.5),
        rr = cells(12),
        o = [];
      let var_ = 0;
      for (let i = 0; i < NX; i++) {
        let bq = 0;
        if (dc) {
          //
          const y0 = lv(rj(j - rr) * NX + i);
          bq = rr;
          for (let q = -rr; q <= rr; q++)
            if (y0 - lv(rj(j + q) * NX + i) > 0.2 * dc.drop) {
              bq = q;
              break;
            }
        } else {
          let bv = -1e9;
          for (let q = -rr; q <= rr; q++) {
            const jj = clamp(j + q, w, NZ - w - 1),
              k = jj * NX + i,
              v = lv(k - w * NX) - lv(k + w * NX) - 0.01 * Math.abs(q);
            if (v > bv) {
              bv = v;
              bq = q;
            }
          }
        }
        o.push(bq * dx);
        for (let q = -rr; q <= rr; q += 4) var_ = Math.max(var_, Math.abs(C.dl[rj(j + q) * NX + i]));
      }
      if (var_ > Math.min(0.25 * st.drop, 0.4)) {
        const i0 = clamp(Math.round(iOf(lo[j] + 1)), 0, NX - 1),
          i1 = clamp(Math.round(iOf(hi[j] - 1)), i0, NX - 1);
        const cl = Float64Array.from(o, (_, i) => o[clamp(i, i0, i1)]);
        let m = 0;
        for (let i = i0; i <= i1; i++) m += cl[i] / (i1 - i0 + 1);
        const so = sm2(
          cl.map((v) => clamp(v - m, -7, 7) + (dc ? 2 : 0)),
          2.5,
        );
        st.prof = { a0: aOf(0), da: dx, o: Array.from(so) };
      }
    }
    steps.push(st);
  });
  const { lip, inChute, cA, span } = geom(Q, seed);
  for (const st of steps)
    if (st.ledge) {
      let mn = 1e9,
        mx = -1e9;
      for (let a = lo[st.j]; a <= hi[st.j]; a += 0.5) {
        const o = lip(st, a);
        mn = Math.min(mn, o);
        mx = Math.max(mx, o);
      }
      st.ledge.k = Math.min(1, 7 / Math.max(mx - mn, 1));
      st.ledge.o0 = 0.3 - mn * st.ledge.k;
    }
  //
  const pulse = Q.pulse;
  for (const st of steps) {
    st.run = st.rl
      ? clamp(st.rl * 1.0 + 4, 16, 36) * (0.85 + 0.2 * st.weight)
      : clamp(st.len * 0.45, 16, 36) * (0.7 + 0.45 * st.weight);
    for (let j = rj(jOf(st.s - 20)); j <= rj(jOf(st.s + 3 * st.run)); j++) {
      const d = sOf(j) - st.s;
      pulse[j] = Math.max(pulse[j], ss(-16, -2, d) * ss(st.run * 1.8, st.run * 0.6, d));
    }
  }
  for (const f of C.falls)
    for (let j = rj(f.a - 15 / dx); j <= rj(f.b + 60 / dx); j++)
      pulse[j] = Math.max(pulse[j], ss(60, 25, (j - f.b) * dx));
  //
  const lift = new Float32Array(N);
  for (const st of steps) {
    const up = Math.min(st.pre * 0.5, 20),
      dn = Math.min(st.len * 0.5, 16);
    for (let i = 1; i < NX - 1; i++) {
      const a = aOf(i),
        o = lip(st, a),
        ch = inChute(st, a),
        face = 2.5 + 5 * ch,
        sp = span(st, (a - lo[st.j]) / st.wid);
      for (let j = rj(jOf(st.s + o - up)); j <= rj(jOf(st.s + o + dn)); j++) {
        const d = sOf(j) - st.s - o,
          k = j * NX + i;
        const held = ss(-up, -1, d) * (1 - ss(-0.5, face, d));
        const sunk = ss(0, face, d) * (1 - ss(face, dn, d));
        lift[k] += st.D * (0.7 * held - 0.3 * sunk) * (0.5 + 0.5 * sp);
        const depth = lv(k) - bed[k];
        if (depth > 0.5 && !st.dec)
          C.vbed[k] = Math.max(
            C.vbed[k],
            (depth - 0.7) * 0.8 * sp * Math.exp(-(((d + 0.5) / 3) ** 2)) * (1 - 0.9 * ch) * Math.min(1, st.str),
          );
      }
    }
  }
  for (let k = j0 * NX; k < j1 * NX; k++) {
    const j = (k / NX) | 0;
    C.lift[k] += clamp(lift[k], -0.4, 0.9) * Z[j] * keep[j] * (1 - given[j]);
  }
  //
  for (const st of steps)
    if (st.ledge) {
      const { a: fa, b: fb, D } = st.ledge;
      for (let i = 0; i < NX; i++) {
        const a = aOf(i),
          o = Math.max(0, lip(st, a)),
          ch = inChute(st, a),
          face = 1.5 + 0.6 * D + 3 * ch;
        const ja = rj(fa - 3 / dx),
          jb = rj(fb + 3 / dx),
          top = lv(ja * NX + i),
          bot = lv(jb * NX + i),
          dr = Math.max(0, top - bot);
        const c0 = (fa + fb) / 2 + o / dx;
        for (let j = ja; j <= rj(c0 + (face + 2) / dx); j++) {
          const k = j * NX + i,
            want = top - dr * ss(-face * 0.5, face * 0.5, (j - c0) * dx);
          C.lift[k] += Math.max(0, want - lv(k));
        }
      }
    }
  //
  const rocks = Q.rocks,
    taken = [...known],
    blocked = R1();
  rocks.push(...blocks);
  const free = (a, s, r, gap) =>
    !taken.some((o) => Math.abs(o.s - s) < 14 && Math.hypot(o.a - a, (o.s - s) * 0.9) < (o.r + r) * gap);
  const add = (a, s, r, R, o = {}) => {
    const j = rj(jOf(s));
    if (Z[j] < 0.2 || keep[j] < 0.9 || given[j] > 0.3) return null;
    const wid = hi[j] - lo[j];
    r = Math.min(r, Math.max(0.6, wid * 0.2));
    if (a < lo[j] - 0.4 * r || a > hi[j] + 0.4 * r) return null;
    const k = idx(a, s),
      depth = lv(k) - bed[k];
    if (depth < -0.3) return null;
    if (!free(a, s, r, o.gap ?? 1.0)) return null;
    const sub = !!o.sub;
    if (!sub) {
      let m = 0;
      for (const q of have) if (Math.abs(q.s - s) < q.r + r && q.top > 0) m += 1.6 * q.r;
      let mb = 0;
      for (let q = rj(j - r / dx); q <= rj(j + r / dx); q++) mb = Math.max(mb, blocked[q]);
      if (m + mb + 1.7 * r > 0.5 * wid) return null;
      for (let q = rj(j - r / dx); q <= rj(j + r / dx); q++) blocked[q] += 1.7 * r;
    }
    const top = sub ? -0.15 - 0.3 * R() : clamp(r * (0.5 + 0.45 * R()), 0.3, 3.2) * (0.6 + 0.4 * sat(Z[j]));
    const rock = {
      a,
      s,
      r,
      top,
      sub,
      own: 1,
      el: 0.7 + 0.7 * R(),
      rot: R() * 3.14,
      seed: Math.floor(R() * 1e6),
      y: lv(k) + C.lift[k],
      depth: Math.max(depth, 0.3),
    };
    rocks.push(rock);
    taken.push(rock);
    return rock;
  };
  for (const st of steps) {
    let crowd = 0;
    for (const o of have) if (o.s > st.s - 8 && o.s < st.s + 16 && o.top > 0) crowd += o.r;
    const R = rng(st.R + 11),
      dens = K.rocks * sat(st.str * 1.2) * clamp(1.3 - crowd / (st.wid * 0.45), 0, 1);
    if (dens < 0.15 || st.dec || blocks.length || K.drawn) continue;
    const c = st.chutes[0],
      ac = cA(st, c.f),
      sg = c.f < 0.5 ? 1 : -1,
      off = st.ledge ? 1.5 : 0;
    const at = (a, d) => st.s + lip(st, a) + d + off;
    //
    const rA = (2.2 + 1.4 * R()) * (0.8 + 0.3 * st.weight),
      aA = ac + sg * (c.hw + rA * 0.9);
    const A = add(aA, at(aA, -1 + 2 * R()), rA, R) || add(aA - sg * 1.5, at(aA, 3), rA * 0.8, R);
    if (A)
      for (let m = 0, n = 1 + Math.floor(R() * 2.5); m < n; m++) {
        const r2 = 0.5 + 0.9 * R() * R() + 0.2,
          an = (R() - 0.3) * 2.4;
        add(A.a + sg * Math.cos(an) * (A.r + r2), A.s + Math.sin(an) * (A.r + r2) * 1.1, r2, R, { gap: 0.85 });
      }
    //
    if (R() < 0.85 * dens) {
      const r = 1.1 + 1.0 * R(),
        a = ac - sg * (c.hw + r * 0.9);
      add(a, at(a, (R() - 0.3) * 4), r, R);
    }
    //
    for (let a = lo[st.j] + R() * 3; a < hi[st.j];) {
      const u = R(),
        r = u < 0.15 ? 1.5 + 0.6 * R() : u < 0.5 ? 0.9 + 0.5 * R() : 0.45 + 0.4 * R();
      if (inChute(st, a) < 0.2 && span(st, (a - lo[st.j]) / st.wid) > 0.5 && R() < 0.6 * dens)
        add(a, at(a, (R() - 0.4) * 5), r, R, { sub: r < 1 && R() < 0.35 });
      a += r * 2 + 1.5 + 4 * R();
    }
    //
    for (let m = 0, n = Math.round((0.5 + 1.5 * R()) * dens); m < n; m++) {
      const d = 8 + st.run * R(),
        s = st.s + d,
        j = rj(jOf(s)),
        a = mix(lo[j], hi[j], 0.15 + 0.7 * R());
      if (Math.abs(a - ac) > c.hw) add(a, s, 0.7 + 1.3 * R() * R(), R, { gap: 1.5 });
    }
  }
  for (const o of rocks) {
    const ca = Math.cos(o.rot),
      sa = Math.sin(o.rot),
      n = cells(o.r * 1.6),
      ci = iOf(o.a),
      cj = jOf(o.s);
    for (let j = rj(cj - n); j <= rj(cj + n); j++)
      for (let i = clamp(Math.floor(ci - n), 0, NX - 1); i <= Math.min(NX - 1, ci + n); i++) {
        const x = aOf(i) - o.a,
          z = sOf(j) - o.s,
          u = (x * ca + z * sa) / (o.r * o.el),
          v = (z * ca - x * sa) / (o.r / o.el),
          d = Math.hypot(u, v);
        if (d > 1.25) continue;
        const k = j * NX + i;
        if (o.sub) {
          const want = lv(k) + o.top - (o.given ? Math.max(1.0, 0.8 * o.r) : 1.0) * d * d;
          C.vbed[k] = Math.max(C.vbed[k], want - bed[k]);
        } else {
          const want =
            lv(k) + (d < 0.85 ? o.top * Math.sqrt(1 - d * d) + 0.1 : -3 * (d - 0.85) + 0.1) + Math.max(0, C.lift[k]);
          if (want > bed[k]) bed[k] = want;
        }
      }
    if (!o.sub && o.r >= (o.given ? 0.8 : 1.5)) C.boulders.push([o.a, o.y + o.top - o.r, o.s + C.mid, o.r]);
  }
  Q.others = have.filter((o) => o.top > -0.3 && Z[rj(jOf(o.s))] > 0.2 && keep[rj(jOf(o.s))] > 0.5);
  Q.info = {
    ms: Math.round(performance.now() - t0),
    groups: steps.map((st) => `${Math.round(st.s)}${st.found ? 'f' : 'i'}`).join(' '),
    rocks: rocks.length,
    blocks: blocks.length,
    big: rocks.filter((o) => o.r >= 2).length,
    had: Q.others.length,
    from: Q.reach.from,
    reach: [Math.round(Q.reach.a), Math.round(Q.reach.b)],
  };
  return Q;
}

//
export function driveCascade(C, P) {
  const Q = C.cascade;
  if (!Q || !Q.str) return;
  const { NZ, dx } = C,
    K = Q.K,
    pu = smooth1(Q.pulse, 8 / dx);
  for (let j = 0; j < NZ; j++) {
    const z = Q.zone[j] * (1 - Q.given[j]);
    if (z <= 0) continue;
    const want = mix(
      0.025,
      Math.min(0.14, K.grade * Math.min(K.amt, 1.3) + 0.4 * Q.grade[j]),
      pu[j] * (0.4 + 0.6 * Q.ramp[j]),
    );
    P.slope[j] = mix(P.slope[j], Math.max(want, mix(Math.min(P.slope[j], 0.05), P.slope[j], pu[j])), z);
    P.rowQ[j] *= 1 + 0.2 * z * (1 - Q.own);
  }
}

//
export function layCascade(E, L) {
  const { C, P, seed, h, v, wet, bu, bv, white, trail, heapB, carry } = E,
    { back, train, stir, quiet, tongue } = L;
  const Q = C.cascade;
  if (!Q || !Q.steps || Q.j1 <= Q.j0) return;
  const t0 = performance.now();
  const K = Q.K,
    { NX, NZ, dx, W } = C,
    N = NX * NZ,
    { zone: Z, str, lo, hi, j0, j1 } = Q,
    { lip, cA, span } = geom(Q, Q.seed);
  const cells = (m) => Math.max(1, Math.round(m / dx)),
    rj = (j) => clamp(Math.round(j), 0, NZ - 1);
  const sOf = (j) => (j + 0.5) * dx - C.mid,
    jOf = (s) => (s + C.mid) / dx - 0.5;
  const aOf = (i) => (i + 0.5) * dx - W / 2,
    iOf = (a) => (a + W / 2) / dx - 0.5;
  const idx = (a, s) => rj(jOf(s)) * NX + clamp(Math.round(iOf(a)), 0, NX - 1);
  const F = () => new Float32Array(N);
  const src = F(),
    clear = F(),
    tr = F(),
    hold = F(),
    body = F(),
    plume = F();
  const put = (k, c, hp = 0, bk = 0) => {
    if (!wet[k] || c <= 0.02) return;
    if (c > src[k]) src[k] = c;
    if (hp > heapB[k]) heapB[k] = hp;
    if (bk > back[k]) back[k] = bk;
  };
  const each = (a, s, ra, s0, s1, fn) => {
    const i0 = clamp(Math.floor(iOf(a - ra)), 1, NX - 2),
      i1 = clamp(Math.ceil(iOf(a + ra)), 1, NX - 2);
    for (let j = rj(jOf(s + s0)); j <= rj(jOf(s + s1)); j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * NX + i;
        if (wet[k]) fn(k, aOf(i) - a, sOf(j) - s, j);
      }
  };
  const nz = (a, s, wa, ws, sd) => vnoise(a / wa, s / ws, seed + sd);
  const fOf = (a, j) => (a - lo[j]) / Math.max(hi[j] - lo[j], 1);
  //
  const fu = blur(f32(bu), NX, NZ, cells(1.5), cells(4), wet, 1),
    fv = blur(f32(bv), NX, NZ, cells(1.5), cells(4), wet, 1);
  const stock = (Q.stock = f32(white));
  const { Us, jet } = E;
  const spray = (Q.spray = []);
  const wake = F();
  const spurt = (a, s, amt, kind = 0) => {
    const k = idx(a, s);
    if (wet[k] && amt > 0.2) spray.push({ a, s, amt, kind, k });
  };
  //
  const boil = (a, s, rw, rl, amp, ang, R, hp = 0.8) => {
    const ph = R() * 50,
      ca = Math.cos(ang),
      sa = Math.sin(ang),
      n = Math.max(rw, rl) * 2.4;
    const lobes = [0, 1, 2, 3].map((m) => ({
      b: m ? (R() - 0.5) * 1.2 * rw : 0,
      a: m ? (R() - 0.25) * 1.7 * rl : 0,
      s: m ? 0.45 + 0.35 * R() : 0.8,
    }));
    each(a, s, Math.min(n, rw * 2.4 + Math.abs(sa) * rl * 2.6), -n, n, (k, x, z) => {
      const b = x * ca - z * sa,
        d = x * sa + z * ca;
      let g = 0;
      for (const l of lobes) {
        const eb = (b - l.b) / (rw * l.s),
          dd = d - l.a,
          ed = dd / (rl * l.s * (dd < 0 ? 0.7 : 1.3));
        const e2 = eb * eb + ed * ed;
        if (e2 < 2.31) g = Math.max(g, Math.exp(-e2 * 1.3));
      }
      if (g > 0.05)
        put(
          k,
          amp * 1.4 * g * (0.75 + 0.5 * nz(b + ph, d, 1.5, 2.2, 3205)),
          Math.min(hp, 1) * g,
          sat(g * 1.4) * (d < rl * 0.5 ? 0.9 : 0.2),
        );
    });
  };
  //
  const crest = (a, s, hw, hl, amp, skew, R, hp = 0.8) => {
    const ph = R() * 60,
      bow = (R() - 0.6) * 1.2,
      ext = Math.abs(skew) * hw * 2 + 2;
    each(a, s, hw * 2, -hl * 2 - ext, hl * 5 + ext, (k, b, d0) => {
      const e = b / hw,
        d1 = d0 - skew * b - bow * e * e;
      if (d1 < -1.6 * hl - 0.7 || d1 > 5 * hl + 0.7) return;
      const d = d1 - 1.2 * (nz(b + ph, 1.7, 2.5, 1, 3203) - 0.5);
      const fing = 0.6 + 1.3 * nz(b + ph, 3.3, 1.6, 1, 3204),
        gapN = 0.45 + 0.75 * ss(0.25, 0.55, nz(b + ph, 7.1, 3.2, 1, 3214));
      const g =
        Math.exp(-e * e * e * e * 0.8 - 0.4 * e * e - (d < 0 ? (d / (0.7 * hl)) ** 2 : (d / (hl * 1.15 * fing)) ** 2)) *
        gapN;
      if (g > 0.05)
        put(
          k,
          amp * 1.2 * g * (0.8 + 0.4 * nz(b + ph, d, 1.6, 3, 3215)),
          Math.min(hp, 1) * sat(g),
          sat(g * 1.5) * (d < hl ? 1 : 0.2),
        );
    });
  };
  //
  const streak = (a, s, len, hw, amp, slant, R, o = {}) => {
    //
    const upK = 1 - ss(0.85, 1.0, Q.ramp[rj(jOf(s - 10))]);
    len *= K.tail * (1 - 0.35 * upK);
    const ph = R() * 100,
      gapF = Math.min(1, (o.gap ?? 0.6) + 0.4 * upK),
      bend = o.bend ?? 0.6,
      wob = o.wob ?? 0.08,
      into = o.into || tr;
    slant *= 0.7 * (1 - 0.9 * upK);
    amp *= 1 - 0.15 * upK;
    for (let d = 0; d < len; d += dx * 0.5) {
      const j = rj(jOf(s + d)),
        f = d / len;
      if (j >= NZ - 3) break;
      const k0 = idx(a, s + d);
      if (d > 0) {
        const fl = wet[k0] ? clamp(fu[k0] / Math.max(fv[k0], 0.8), -0.5, 0.5) * (1 - 0.8 * upK) : 0;
        a += (fl + slant * (1 - bend * f) + wob * (nz(ph, d, 1, 6, 3206) - 0.5) * 3) * dx * 0.5;
        if (!wet[idx(a, s + d)]) a += (wet[idx(a + 2, s + d)] ? 1 : -1) * 0.3 * dx * 2;
      }
      const n1 = nz(ph + 7, d, 1, 3 + hw, 3207),
        n2 = nz(ph + 3, d, 1, 1.4, 3208);
      const w = Math.max(0.45, hw * (0.75 + 0.3 * f + 0.5 * (n1 - 0.5) + (o.bulge ?? 0.4) * Math.exp(-d / 3)));
      const A =
        amp *
        Math.pow(1 - f, o.fade ?? 0.9) *
        (1 + 0.3 * Math.exp(-f * 5)) *
        mix(1, 0.15 + 1.15 * ss(0.3, 0.62, n1 * 0.7 + n2 * 0.3), gapF * ss(0, 0.35, f));
      for (let i = clamp(Math.floor(iOf(a - 2 * w)), 1, NX - 2); i <= Math.min(NX - 2, iOf(a + 2 * w)); i++) {
        const k = j * NX + i;
        if (!wet[k]) continue;
        const e = (aOf(i) - a) / w,
          val = A * 1.25 * Math.exp(-0.5 * e * e * e * e - 0.55 * e * e);
        if (val > into[k]) into[k] = val;
      }
    }
  };
  const tail = (a, s, L0, hw, amp, lean0, R) => {
    const n = R() < 0.3 ? 2 : 1;
    for (let m = 0; m < n; m++)
      streak(
        a + m * (R() < 0.5 ? -2.5 : 2.5),
        s + m * 2,
        L0 * (0.7 + 1.2 * R() * R()) * (m ? 0.7 : 1),
        hw * (m ? 0.7 : 1),
        amp,
        lean0 + (R() - 0.5) * 0.4,
        R,
        { gap: 0.55, bend: 0.4 + 0.6 * R(), wob: 0.05 + 0.12 * R(), fade: 1.0, bulge: 0.5 },
      );
  };
  const speedAt = (a, s, r) => {
    let U = 0;
    for (const o of [-1, 1, -1.6, 1.6])
      for (const d of [-0.6, 0.6]) {
        const k = idx(a + o * (r + 1), s + d * r);
        if (wet[k]) U = Math.max(U, Us[k]);
      }
    for (let d = 1; d <= 4; d++) {
      const k = idx(a, s - r - d * 1.2);
      if (wet[k]) U = Math.max(U, Us[k], 0.8 * jet[k]);
    }
    return U;
  };
  for (const st of Q.steps) {
    const R = rng(st.R + 23),
      S = st.str,
      wid = st.wid,
      ph = R() * 80;
    const run = st.run,
      big = st.ledge ? 1.3 : 1;
    //
    const c0 = st.chutes[0],
      lean = (c0.f < 0.5 ? 1 : -1) * (0.04 + 0.12 * R());
    const reachOfCol = (f) => {
      const core = Math.exp(-(((f - c0.f) / 0.32) ** 2));
      return run * big * (0.45 + 0.8 * core) * (0.7 + 0.6 * nz(f * wid + ph, 0.5, 5, 1, 3210));
    };
    const lipA = Float64Array.from({ length: NX }, (_, i) => lip(st, aOf(i)));
    for (let j = rj(jOf(st.s - 14)); j <= rj(jOf(st.s + run * 2.4 * big + 10)); j++) {
      const s = sOf(j);
      for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i;
        if (!wet[k]) continue;
        const d = s - st.s - lipA[i];
        if (d <= -4) continue;
        const f = fOf(aOf(i), j) - lean * sat(d / (run * 1.5));
        const sp = span(st, f);
        if (sp <= 0.01) continue;
        const L_ = reachOfCol(f),
          q = d / L_;
        const g = sp * ss(-4, 3, d) * (1 - ss(0.5, 1.4, q));
        if (g * S > body[k]) body[k] = g * S;
        const pl = sp * ss(-2, 8, d) * Math.exp(-Math.max(0, d - L_ * 0.6) / (run * 1.1));
        if (pl * S > plume[k]) plume[k] = pl * S;
      }
    }
    //
    for (const c of st.chutes) {
      const a = cA(st, c.f),
        s = st.s + lip(st, a),
        tl = c.main ? clamp(run * (0.3 + 0.1 * R()), 7, 13) * (st.ledge ? 0.6 : 1) : 5 + 4 * R(),
        pre = Math.min(c.main ? 26 : 14, st.pre * 0.5);
      const drift = lean * wid * 0.6,
        ax = (d) => drift * sat(d / (run * 1.5));
      each(a, s, c.hw * 2.5 + Math.abs(drift), -pre, tl + 3, (k, b0, d) => {
        const b = b0 - ax(d);
        const w =
            c.hw *
            (d < 0 ? 1 + 0.6 * ss(0, -pre, d) : Math.max(0.05, 1 - Math.pow(sat(d / tl), 1.7))) *
            (0.8 + 0.4 * nz(ph + (b < 0 ? 0 : 9), d, 1, 6, 3211)),
          e = b / w;
        const g = Math.exp(-e * e * Math.abs(e)) * ss(-pre, -pre * 0.4, d) * ss(tl + 2, tl - 3, d);
        if (g > clear[k]) clear[k] = g;
        if (g > tongue[k]) tongue[k] = g;
      });
      //
      const fav = R() < 0.5 ? -1 : 1;
      for (const sg of [fav, -fav]) {
        const d = tl * (0.25 + 0.4 * R()),
          w = c.hw * (1 - Math.pow(d / tl, 1.7)),
          heavy = sg === fav ? 1 : 0.7;
        const ba = a + ax(d) + sg * (w + 1.2);
        boil(ba, s + d, 1.3 * heavy + 0.4, 2.6 + R(), 1.0 * S * heavy, -sg * 0.35, R, 0.6);
        tail(ba, s + d + 1, 8 + 6 * R(), 0.8, 1.0 * S * heavy, -sg * 0.3, R);
      }
      //
      const U = clamp(3.2 + 6 * Q.grade[st.j] + (c.main ? 0.4 : 0), 3, 4.4),
        lam = clamp((2 * Math.PI * U * U) / G, 6, 10);
      const foot = s + tl + 1.5,
        sk = (R() < 0.5 ? -1 : 1) * (0.2 + 0.35 * R()),
        fa = a + ax(tl);
      boil(fa, foot + 1.5, c.hw * 1.0 + 0.8, clamp(3 + 0.6 * st.drop, 3.5, 5.5), 1.4 * S, sk * 0.6, R, 1.0);
      boil(fa + Math.sign(sk) * c.hw * 0.8, foot + 3 + 2 * R(), c.hw * 0.55 + 0.5, 2.6, 1.1 * S, sk * 0.8, R, 0.8);
      for (let m = -1; m <= 1; m++) spurt(fa + m * c.hw * 0.6, foot + m * sk * c.hw * 0.5, S);
      const nw = c.main ? 2 + Math.floor(R() * 1.6) : 1;
      for (let m = 0; m <= nw; m++) {
        const fall = Math.pow(0.82, m),
          sc = foot + m * lam * (0.9 + 0.2 * R()),
          ac = a + ax(sc - s) + (R() - 0.5) * c.hw * 0.7,
          hw = c.hw * (1.4 - 0.12 * m);
        if (m) {
          crest(ac, sc, hw, 1.8 + 0.6 * R(), 1.25 * S * fall, sk * 0.6 + (R() - 0.5) * 0.3, R, 0.9 * fall);
          spurt(ac, sc, S * fall);
        }
        const amp = Math.min(0.5, 0.06 * lam) * fall * Math.min(S, 1.2);
        each(ac, sc, hw * 2.2, -lam, lam, (k, b, d0) => {
          const d = d0 - sk * b + 0.3 * Math.abs(b);
          if (Math.abs(d) < lam)
            train[k] +=
              amp *
              Math.exp(-((b / hw) ** 2)) *
              Math.cos((Math.PI * d) / lam) *
              Math.cos((0.5 * Math.PI * d) / lam) ** 2;
        });
      }
      //
      const far = clamp((st.len - (foot - st.s) - nw * lam) * 0.95, 14, 50),
        side0 = c0.f < 0.5 ? 1 : -1;
      streak(
        fa + (R() - 0.5) * c.hw,
        foot + nw * lam,
        far * (c.main ? 1.05 : 0.5),
        0.8 + 0.3 * R(),
        0.95 * S,
        side0 * (0.12 + 0.2 * R()),
        R,
        { gap: 0.6, bend: 0.5, wob: 0.16, fade: 0.6 },
      );
      if (c.main)
        streak(
          fa - side0 * c.hw * 0.8,
          foot + nw * lam * 0.7,
          far * (0.5 + 0.3 * R()),
          0.6 + 0.3 * R(),
          0.9 * S,
          -side0 * (0.1 + 0.25 * R()),
          R,
          { gap: 0.6, bend: 0.6, wob: 0.1 },
        );
    }
    //
    const L0 = (st.rl || run * 0.7) * 0.7,
      lam0 = 8 + 1.5 * R(),
      rows = clamp(Math.round(L0 / lam0), 1, 2),
      rsk = clamp(st.skew, -0.5, 0.5) * 0.5;
    for (let m = 0; m < rows; m++) {
      for (let a = lo[st.j] + 1 + 3 * R(); a < hi[st.j] - 1;) {
        const hw = 2.8 + 2.8 * R(),
          d = 2.5 + (m + 0.35 * R()) * lam0,
          s = st.s + lip(st, a) + d,
          j = rj(jOf(s));
        const aa = mix(lo[j], hi[j], fOf(a, st.j)),
          k = idx(aa, s);
        if (wet[k] && clear[k] < 0.3 && span(st, fOf(aa, j)) > 0.5 && R() < 0.7 - 0.1 * m) {
          const amp = S * (0.75 + 0.4 * R()) * (1 - 0.12 * m),
            sk = rsk + (R() - 0.5) * 0.3;
          crest(aa, s, hw, (m ? 1.4 : 2.2) + 0.8 * R(), 1.35 * amp, sk, R, 0.8);
          each(aa, s, hw * 1.8, -lam0 * 0.5, lam0 * 0.5, (kk, b, d0) => {
            const e = (d0 - sk * b) / (lam0 * 0.5);
            if (Math.abs(e) < 1)
              train[kk] += 0.4 * Math.min(amp, 1.1) * Math.exp(-((b / hw) ** 2)) * Math.cos(Math.PI * e) * (1 - e * e);
          });
          if (R() < 0.5) spurt(aa, s, amp);
          if (m === rows - 1 && R() < 0.4)
            tail(aa, s + 1.5, 6 + 8 * R(), 0.7 + 0.4 * R(), 1.0 * amp, (R() - 0.5) * 0.6, R);
        }
        a += hw * (1.6 + 1.2 * R());
      }
    }
    //
    const nb = Math.round(clamp((wid * run) / 300, 1, 2) * sat(S));
    const placed = [];
    for (let m = 0, tries = 0; m < nb && tries < nb * 6; tries++) {
      const f = 0.1 + 0.8 * R(),
        d = 1 + run * 0.9 * R() * R() + 2 * R();
      const a0 = mix(lo[st.j], hi[st.j], f),
        s = st.s + lip(st, a0) + d,
        j = rj(jOf(s)),
        a = mix(lo[j], hi[j], f);
      if (
        span(st, f) < 0.5 ||
        !wet[idx(a, s)] ||
        clear[idx(a, s)] > 0.2 ||
        placed.some((p) => Math.hypot(p[0] - a, (p[1] - s) * 0.8) < 6)
      )
        continue;
      placed.push([a, s]);
      m++;
      const sl = (R() - 0.5) * 1.0,
        sz = (1.3 + 1.0 * R()) * (0.7 + 0.4 * sat(S)),
        amp = S * (0.8 + 0.4 * R());
      boil(a, s, sz, sz * (1.3 + 0.6 * R()), 1.1 * amp, sl, R, 0.8);
      if (sz > 1.8) spurt(a, s, amp);
      tail(a, s + 1.5, 6 + 8 * R(), 0.7 + 0.4 * R(), 1.05 * amp, sl * 0.7, R);
    }
  }
  //
  //
  const all = [...Q.rocks, ...Q.others].sort((p, q) => q.r - p.r),
    done = [];
  for (const o of all) {
    const j = rj(jOf(o.s));
    if (j < j0 || j > j1) continue;
    const R = key(Math.round(o.a * 2), Math.round(o.s * 2), seed + 3300),
      r = Math.min(o.r, 4.5),
      ph = R() * 60;
    const f = fOf(o.a, j);
    if (f < -0.1 || f > 1.1) continue;
    const U = speedAt(o.a, o.s, r);
    if (U < 0.3) continue;
    let inp = 0;
    for (const o2 of [-1, 1])
      for (const d of [-2, 3, 8])
        inp = Math.max(inp, body[idx(o.a + o2 * (r + 1.5), o.s + d)], 0.6 * plume[idx(o.a + o2 * (r + 1.5), o.s + d)]);
    const temper = R(),
      crowd = done.some((p) => Math.hypot(p.a - o.a, p.s - o.s) < p.r + r + 1.5) ? 0.45 : 1;
    const hitK = ss(0.5, 2.6, U),
      grp = ss(0.1, 0.7, inp);
    const S = Math.min(
      1.2,
      str[j] *
        (0.5 + 0.55 * ss(0.6, 3, r)) *
        (0.3 + 0.8 * hitK) *
        (0.75 + 0.45 * grp) *
        (0.8 + 0.35 * temper) *
        crowd *
        (0.5 + 0.5 * ss(0.0, 0.15, Math.min(f, 1 - f))),
    );
    let fl = 0,
      fr_ = 0;
    {
      const kl = idx(o.a - r - 1.2, o.s),
        kr = idx(o.a + r + 1.2, o.s);
      fl = wet[kl] ? Us[kl] : 0;
      fr_ = wet[kr] ? Us[kr] : 0;
    }
    const fav = f < 0.25 ? 1 : f > 0.75 ? -1 : Math.abs(fr_ - fl) > 0.3 ? Math.sign(fr_ - fl) : R() < 0.5 ? -1 : 1,
      weak = 0.15 + 0.3 * R();
    //
    const wl = clamp((6 + 5 * r) * (0.6 + 0.3 * U), 5, 30);
    each(o.a, o.s, r * 2 + 4, -r - 1.5, r + wl, (k, b, d) => {
      const q = sat((d - r * 0.5) / wl),
        w = r * 0.9 + 0.6 + 0.12 * Math.max(d, 0);
      const g =
        (d < 0 ? Math.exp(-(((Math.hypot(b, d) - r) / 1.2) ** 2)) : Math.exp(-((b / w) ** 2))) *
        (1 - q) *
        (0.4 + 0.6 * hitK);
      if (g > wake[k]) wake[k] = g;
    });
    if (S < 0.22) continue;
    done.push(o);
    if (o.sub) {
      const k_ = ss(-0.9, -0.15, o.top);
      if (k_ < 0.1) continue;
      boil(o.a, o.s + r + 1.0, r * 0.9 + 0.7, 2 + 0.8 * r, 1.15 * S * k_, (R() - 0.5) * 0.6, R, 0.9);
      each(o.a, o.s + r, r * 2 + 2, -4, 8, (k, b, d) => {
        train[k] += 0.25 * k_ * Math.exp(-((b / (r + 1)) ** 2)) * Math.cos(d * 1.3) * Math.exp(-((d / 4) ** 2));
      });
      if (S > 0.6) spurt(o.a, o.s + r + 0.8, S * k_);
      tail(o.a, o.s + r + 2, 6 + 5 * r, 0.6 + 0.25 * r, 1.05 * S * k_, fav * (0.05 + 0.3 * R()), R);
      continue;
    }
    const th = 0.75 + 0.25 * r,
      len = clamp((6 + 5 * r) * (0.75 + 0.5 * R()) * (0.8 + 0.4 * grp), 6, 28);
    each(o.a, o.s, r + 3 * th + 1, -r - 3 * th, r + len, (k, b, d) => {
      const dist = Math.hypot(b, d * 0.9),
        face = -d / (Math.hypot(b, d) || 1);
      if (d < r * 0.8) {
        const w0 = th * (0.55 + 0.6 * ss(-0.2, 0.9, face)) * (0.7 + 0.6 * nz(b + ph, d, 1.8, 1.8, 3301));
        const e = (dist - r) / w0,
          side_ = b * fav > 0 ? 1 : weak;
        const g =
          Math.exp(-e * e * (e < 0 ? 0.5 : 1.2)) * ss(b * fav > 0 ? -0.5 : 0.3, b * fav > 0 ? 0.45 : 0.9, face) * side_;
        if (g > 0.05) {
          put(k, 1.35 * S * g * (0.8 + 0.4 * nz(b + ph, d, 1.3, 1.5, 3302)), 0.8 * g, 0.6 * g);
          hold[k] = Math.max(hold[k], g);
          train[k] += 0.3 * g * Math.min(1, r);
        }
      }
      const a = d - r * 0.8,
        q = sat(a / len);
      if (a > -r * 0.8) {
        const di = q * q * 0.8 * fav + 0.8 * (nz(ph, a, 1, 6, 3303) - 0.5);
        const wv = (r * 0.7 + 0.5) * (1 - 0.7 * q) * (0.85 + 0.3 * nz(ph + 3, a, 1, 3, 3304));
        const brk = mix(1, 0.2 + 1.1 * ss(0.3, 0.62, nz(ph + 9, a, 1, 2.4, 3305)), ss(0.15, 0.45, q));
        const x = b - di,
          arms = r * (0.6 - 0.6 * ss(-0.5, 2 + 1.5 * r, a)),
          e = (Math.abs(x) - arms) / Math.max(wv - arms * 0.6, 0.45);
        const g = Math.exp(-1.1 * e * e) * (1 - q) * brk * ss(-r * 0.8, -0.2, a) * (x * fav > 0 ? 1 : 0.4 + 0.6 * weak);
        if (g > 0.03) {
          put(k, 1.3 * S * g, 0.4 * g * (1 - q));
          hold[k] = Math.max(hold[k], sat(g) * (1 - q));
        }
      }
    });
    if (S > 0.7 && r > 1.3) spurt(o.a + fav * 0.3 * r, o.s - r - 0.8, S * 0.8, 1);
    if (S > 0.35 && r > 1.2) {
      const L0 = clamp(8 + 5 * r, 8, 24);
      if (R() < 0.4) {
        const sp_ = 0.25 + 0.3 * R();
        streak(o.a + fav * r, o.s + 0.5 * r, L0 * (0.8 + 0.5 * R()), 0.6 + 0.15 * r, 1.1 * S, fav * sp_, R, {
          gap: 0.7,
          bend: 0.6,
          fade: 1.1,
        });
        streak(
          o.a - fav * r,
          o.s + 0.5 * r,
          L0 * (0.4 + 0.4 * R()),
          0.5 + 0.2 * r,
          1.0 * S,
          -fav * sp_ * (0.6 + 0.8 * R()),
          R,
          { gap: 0.8, bend: 0.6, fade: 1.1 },
        );
      } else tail(o.a + fav * 0.6 * r, o.s + r + 1, L0 * 1.2, 0.65 + 0.2 * r, 1.1 * S, fav * (0.05 + 0.35 * R()), R);
    }
  }
  //
  for (let k = j0 * NX; k < j1 * NX; k++)
    if (wet[k])
      src[k] = Math.max(
        src[k],
        tr[k],
        K.stock * white[k] * Math.max(Math.min(1.2, body[k] * 1.3), 0.6 * sat(wake[k] * 2), 0.45),
      );
  const comb = carry(
    f32(src, (v) => Math.min(v, 1.2)),
    0.9,
    0.9,
    0.08,
    0,
    47,
    2.5,
  );
  const nf = (Q.nf = new Float32Array(NZ));
  for (const f of C.falls)
    for (let j = 0; j < NZ; j++) {
      const d = j < f.a ? (f.a - j) * dx : Math.max(0, (j - f.b) * dx);
      nf[j] = Math.max(nf[j], ss(30, 14, d));
    }
  //
  const rowFill = new Float64Array(NZ);
  for (let j = j0; j <= j1; j++) {
    let n = 0,
      c = 0;
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      n++;
      if (src[k] > 0.4) c++;
    }
    rowFill[j] = n ? c / n : 0;
  }
  const fillS = smooth1(rowFill, cells(1.5)),
    mass = blur(
      f32(src, (v) => sat(v)),
      NX,
      NZ,
      cells(2),
      cells(3),
      wet,
      1,
    );
  for (let k = j0 * NX; k < j1 * NX; k++)
    if (wet[k] && (src[k] > 0 || comb[k] > 0)) {
      const a = aOf(k % NX),
        s = sOf((k / NX) | 0),
        b0 = src[k];
      const n1 = nz(a, s, 1.8, 6.5, 3220),
        n2 = nz(a, s, 3, 7, 3221),
        crowd = ss(0.55, 0.85, fillS[(k / NX) | 0]),
        wideB = ss(0.5, 0.8, mass[k]),
        bb = sat(b0);
      let c =
        b0 > 0
          ? Math.max(
              0,
              b0 -
                Math.max(0, 0.3 - 0.6 * n2 + 1.1 * crowd * (1.1 - n2) + 0.9 * wideB * (0.95 - 1.5 * n1)) *
                  (1.2 - 0.65 * bb * bb),
            )
          : 0;
      c = Math.max(c, b0 * 0.75 * sat(hold[k]) * (1 - 0.5 * crowd), comb[k] * (0.1 + 0.7 * n1) * (1 - 0.5 * crowd));
      src[k] = c * (1 - 0.9 * clear[k] * (1 - 0.7 * sat(hold[k])));
    }
  //
  const blk = cells(20),
    nb = Math.ceil(NZ / blk),
    thr = new Float64Array(nb).fill(0.45),
    top = new Float64Array(nb).fill(1.2),
    win = cells(140),
    buf = new Float32Array(N / 4);
  for (let b = 0; b < nb; b++) {
    const jm = rj((b + 0.5) * blk);
    if (Z[jm] <= 0.02) continue;
    let nv = 0,
      nz0 = 0,
      sm = 0,
      sn = 0;
    for (let j = Math.max(j0, jm - win); j < Math.min(j1, jm + win); j += 3) {
      if (nf[j] > 0.5) continue;
      sm += str[j];
      sn++;
      for (let i = 0; i < NX; i += 2)
        if (wet[j * NX + i]) {
          const v = src[j * NX + i];
          if (v > 0.3) buf[nv++] = v;
          else nz0++;
        }
    }
    const nt = nv + nz0;
    if (nt < 20) continue;
    const vals = buf.subarray(0, nv).sort(),
      top_ = (q) => vals[nv - 1 - Math.floor(q * (nt - 1))] ?? 0;
    const target = clamp((K.cover + K.behind * ss(40, -40, sOf(jm))) * (sm / sn), 0.03, 0.6);
    thr[b] = clamp(top_(target), 0.3, 0.8);
    top[b] = Math.max(thr[b] + 0.45, top_(target * 0.15));
  }
  const ts = smooth1(thr, 2),
    ps = smooth1(top, 2);
  const at = (A, j) => {
    const fb = clamp(j / blk - 0.5, 0, nb - 1.001),
      b = fb | 0;
    return mix(A[b], A[Math.min(nb - 1, b + 1)], fb - b);
  };
  const own = (Q.mine = F()),
    act = (Q.act = new Float32Array(NZ));
  for (let j = j0; j <= j1; j++) {
    const z = sat(Z[j] * 1.3) * (1 - nf[j]) * (1 - Q.given[j]),
      t = at(ts, j),
      tp = at(ps, j);
    act[j] = z;
    const up = 0.3 + 0.7 * Q.ramp[j];
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      const v = src[k];
      let c = v < t ? 0.36 * ss(0.3 * t, t, v) : 0.36 + 0.6 * Math.pow(sat((v - t) / (tp - t)), 0.85);
      c = Math.min(1, c * Math.max(0.7 + 0.3 * ss(0.05, 0.3, h[k]), sat(hold[k])) * K.peak * up);
      own[k] = c;
    }
  }
  streamFroth(E, Q, own, hold, clear);
  //
  const skirt = blur(f32(own), NX, NZ, cells(1), cells(2), wet, 1);
  const near = blur(f32(own), NX, NZ, cells(2.5), cells(5), wet, 1);
  for (let j = j0; j <= j1; j++) {
    const z = act[j];
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      let c = own[k];
      if (skirt[k] > 0.02)
        c = Math.max(c, Math.min(0.3 * (0.7 + 0.6 * nz(aOf(i), sOf(j), 1.2, 3.5, 3222)) * skirt[k] * 1.6, 0.3));
      white[k] = own[k] = mix(stock[k], c, z);
      trail[k] = mix(trail[k], sat(Math.max(c * 1.2, tr[k]) * (1 - 0.7 * clear[k])), z);
      quiet[k] = mix(quiet[k], 0, z);
      stir[k] = mix(stir[k], sat(1.2 * near[k] + 0.5 * plume[k] + 0.7 * wake[k]), z);
      heapB[k] = mix(heapB[k], 1.4 * heapB[k] * sat(c * 1.5), z);
      back[k] *= mix(1, sat(c * 1.5), z);
      train[k] = clamp(train[k] * mix(1, 0.5 + 0.5 * sat(near[k] * 3 + clear[k] + wake[k]), z), -0.35, 0.6);
    }
  }
  //
  const bub = carry(
    f32(own, (v, k) => Math.max(v, 0.15 * sat(plume[k]) * (1 - clear[k]))),
    5.0,
    1.25,
    0.15,
    2,
    53,
    2.5,
  );
  Q.bub = blur(bub, NX, NZ, cells(0.9), cells(1.8), wet);
  Q.drift = carry(own, 4.5, 1.0, 0.1, 0, 59, 2.5);
  Q.clear = clear;
  Q.plume = plume;
  Q.tr = tr;
  Q.wake = wake;
  if (Q.info) Q.info.lay = Math.round(performance.now() - t0);
  return Z;
}

//
export function partFalls(C, white, trail) {
  const Q = C.cascade;
  if (!Q?.clear) return;
  const { NX, NZ, dx } = C;
  for (const f of C.falls) {
    const z = Q.zone[clamp(f.b, 0, NZ - 1)] * (1 - Q.given[clamp(f.b, 0, NZ - 1)]);
    if (z < 0.1) continue;
    for (let j = Math.max(0, f.a - Math.round(18 / dx)); j < Math.min(NZ, f.b + 45 / dx); j++) {
      if (j >= f.a && j < f.b) continue;
      const d = (j - f.b) * dx,
        hold = 2 + 0.6 * Math.min(f.D, 30),
        part = j < f.a ? 0.3 : 0.85 * ss(hold, hold + 8, d);
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (white[k] <= 0) continue;
        const a = i * dx + 4 * (vnoise((i * dx) / 12, (j * dx) / 25, Q.seed + 3500) - 0.5),
          ln = 0.7 * vnoise(a / 4.5, (j * dx) / 16, Q.seed + 3501) + 0.3 * vnoise(a / 2, (j * dx) / 7, Q.seed + 3502);
        const m = mix(1, ss(0.36, 0.56, ln), part * z);
        white[k] *= m;
        trail[k] *= mix(1, m, 0.6);
        Q.clear[k] = Math.max(Q.clear[k], (1 - m) * 0.8);
      }
    }
  }
}
//
export function clearCascade(C, air, foam) {
  const Q = C.cascade;
  if (!Q?.clear) return;
  const { NX } = C;
  for (let j = Q.j0; j <= Q.j1; j++) {
    const z = Q.act[j];
    if (z <= 0) continue;
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        c = 1 - 0.7 * Q.clear[k];
      const ai = sat(Math.max(air[k], Q.bub[k]) * Q.K.air) * c,
        fo = sat(Math.max(foam[k], Q.drift[k])) * c;
      air[k] = mix(air[k], ai * ss(0.06, 0.18, ai), z);
      foam[k] = mix(foam[k], fo * ss(0.05, 0.14, fo), z);
    }
  }
}
//
export function contactCascade(C, contact, white, turb) {
  const Q = C.cascade;
  if (!Q?.clear) return;
  const { NX, NZ, dx } = C;
  const near = blur(f32(white), NX, NZ, Math.round(2 / dx), Math.round(3 / dx), null, 1);
  for (let j = Q.j0; j <= Q.j1; j++) {
    const z = Q.act[j];
    if (z <= 0) continue;
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        g = ss(0.05, 0.35, near[k]);
      contact[k] *= mix(1, (0.1 + 0.45 * g) * (0.4 + 0.6 * Q.ramp[j]) * (1 - 0.6 * Q.clear[k]), z);
      if (turb) turb[k] = mix(turb[k], sat(Math.max(turb[k], 0.3 + 0.35 * sat(Q.plume[k]) + 0.35 * Q.wake[k])), z);
    }
  }
  Q.left = f32(white);
}

//
export function settleCascade(C, D) {
  const Q = C.cascade;
  if (!Q?.left) return;
  backOff(C, D, Q);
  raiseRelief(C, D);
}
function backOff(C, D, Q) {
  const { NX, NZ, dx } = C,
    add = new Float64Array(NZ),
    any = new Float64Array(NZ);
  let hit = 0;
  for (let j = Q.j0; j <= Q.j1; j++) {
    let n = 0,
      m = 0,
      t = 0;
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (!D.wet[k]) continue;
      n++;
      const d = D.white[k] - Q.left[k];
      if (Math.abs(d) > 0.01) {
        t++;
        m += Math.max(0, D.white[k]);
      }
    }
    if (n) {
      add[j] = m / n;
      any[j] = t / n;
      hit += t;
    }
  }
  if (!hit) return;
  const r = Math.round(25 / dx),
    A = smooth1(add, r),
    T = smooth1(any, r);
  let mx = 0;
  for (let j = Q.j0; j <= Q.j1; j++) {
    const b = Math.max(ss(0.03, 0.12, A[j]), 0.8 * ss(0.2, 0.6, T[j])) * (Q.act[j] > 0 ? 1 : 0);
    if (b <= 0) continue;
    mx = Math.max(mx, b);
    Q.act[j] *= 1 - b;
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (D.ext[k] >= 99) continue;
      const theirs = Math.abs(D.white[k] - Q.left[k]) > 0.01 ? D.white[k] : 0;
      D.white[k] = mix(D.white[k], Math.max(theirs, Q.stock[k] * 0.6), b);
      D.contact[k] *= 1 - 0.5 * b;
    }
  }
  Q.info.backed = +mx.toFixed(2);
}

//
function addSpray(C, B) {
  const Q = C.cascade,
    { NX, NZ, dx, fr } = C,
    R = rng(Q.seed + 3600),
    out = [];
  const list = Q.spray
    .filter((e) => Q.act[(e.k / NX) | 0] > 0.5 && B.white[e.k] > (e.kind ? 0.3 : 0.45))
    .map((e) => ({ ...e, w: e.amt * (e.kind ? 1.6 : 1) * (1 - 0.7 * ss(90, 200, Math.abs(e.s + 50))) }))
    .sort((p, q) => q.w - p.w);
  const cap = Math.round(1400 * Q.K.spray),
    kept = [];
  for (const e of list) {
    if (out.length / 8 >= cap) break;
    if (kept.some((o) => Math.hypot(o.a - e.a, o.s - e.s) < 9)) continue;
    kept.push(e);
    const j = (e.k / NX) | 0,
      fx = fr[4 * j + 2],
      fz = fr[4 * j + 3],
      x = fr[4 * j] + fz * e.a,
      z = fr[4 * j + 1] - fx * e.a;
    const U = clamp(Math.hypot(B.vel[2 * e.k], B.vel[2 * e.k + 1]) + 1.5, 2.5, 4.5),
      dir = e.kind ? 0.6 : 0.8,
      ph = R();
    const n = Math.round((16 + 10 * sat(e.w)) * Math.min(1.5, Q.K.spray));
    //
    for (let m = 0; m < n; m++) {
      const b = (R() + R() - 1) * 2.0,
        d = (R() - 0.5) * 1.0;
      out.push(
        x + fz * b + fx * d,
        B.surface[e.k],
        z - fx * b + fz * d,
        Math.min(j, NZ - 1) + R() * 0.99,
        fx * U * dir,
        fz * U * dir,
        sat(0.5 + 0.5 * e.w),
        7 + 0.4 * ph,
      );
    }
  }
  if (!out.length) return;
  const s00 = B.spray.length / 8,
    all = new Float32Array(B.spray.length + out.length);
  all.set(B.spray);
  all.set(out, B.spray.length);
  B.spray = all;
  for (let s0 = s00; s0 < all.length / 8; s0 += 128) {
    const n = Math.min(128, all.length / 8 - s0),
      b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let q = s0; q < s0 + n; q++)
      for (let t = 0; t < 3; t++) {
        b[t] = Math.min(b[t], all[8 * q + t] - 6);
        b[t + 3] = Math.max(b[t + 3], all[8 * q + t] + 6);
      }
    B.sch.push({ s: s0, n, b, far: true });
  }
}

//
export function finishCascade(C, B) {
  const Q = C.cascade;
  if (!Q?.str) return;
  let w = 0,
    n = 0,
    cov = 0;
  const act = Q.act ? smooth1(smooth1(Q.act, 10 / C.dx), 10 / C.dx) : null;
  for (let j = 0; j < C.NZ; j++) {
    B.rows[8 * j + 5] = act ? sat(act[j] * Math.min(1, Q.K.amt)) : 0;
    B.rows[8 * j + 6] = sat(Q.pulse[j]);
    const s = j * C.dx - C.mid;
    if (s < Q.reach.a || s > Q.reach.b) continue;
    for (let i = 0; i < C.NX; i++) {
      const k = j * C.NX + i;
      if (B.extra[4 * k] > 0) {
        n++;
        w += B.white[k];
        if (B.white[k] > 0.4) cov++;
      }
    }
  }
  packRelief(C, B, act);
  B.rocks = Q.K.drawn ? null : rockMesh(C);
  if (Q.spray?.length && Q.K.spray > 0) addSpray(C, B);
  const jm = clamp(Math.round(C.mid / C.dx), 0, C.NZ - 1);
  B.cascade = {
    ...Q.info,
    white: +(w / Math.max(n, 1)).toFixed(2),
    cover: +(cov / Math.max(n, 1)).toFixed(2),
    grade: +Q.grade[jm].toFixed(3),
    tris: B.rocks ? B.rocks.I.length / 3 : 0,
  };
}
