import { G9, LOOP, DT_D, ND, ISO, CEIL, PROF, PN, blur } from './coast.js';
import { makeNoise } from '../../lib/noise.js';
import { makeRng } from '../../lib/rng.js';
import { clamp, smoothstep } from '../../lib/math.js';

export const FPS = 12,
  NF = LOOP * FPS;

export function solve(D, sites, spouts, opts = {}) {
  const { nx, nz, N, c, bed: B0 } = D,
    noise = makeNoise(5);
  const b = new Float32Array(N),
    act = new Uint8Array(N);
  for (let j = 0, o = 0; j < nz; j++)
    for (let i = 0; i < nx; i++, o++) {
      const x = D.cx(i),
        z = D.cz(j);
      b[o] = B0[o] + 0.3 * noise.noise3(x / 7, 1.7, z / 7) + 0.1 * noise.noise3(x / 3.1, 9.1, z / 3.1);
      act[o] =
        !D.sea[o] &&
        B0[o] < ((opts.wash || D.wash)?.length && !(D.built?.[o] > 0.5) ? CEIL + 3 : CEIL) &&
        D.sd[o] < 48 &&
        i > 1 &&
        j > 1 &&
        i < nx - 2 &&
        j < nz - 2
          ? 1
          : 0;
    }
  const OFF = [1, -1, nx, -nx];
  const fall = new Uint8Array(N);
  const list = [];
  for (let o = 0; o < N; o++)
    if (act[o]) {
      list.push(o);
      for (let d = 0; d < 4; d++) {
        const s = OFF[d],
          p = o + s;
        if (act[p] === 0 && !D.sea[p] && B0[p] > B0[o] - 1) continue;
        const drop1 = B0[o] - B0[p];
        if (drop1 < 0.45) continue;
        let q = p,
          low = B0[p],
          tot = drop1;
        for (let k = 1; k < 5; k++) {
          const r = q + s;
          if (r < 0 || r >= N) break;
          if (B0[r] > B0[q] - 0.35) break;
          q = r;
          low = B0[r];
        }
        if (
          B0[o] - low > 2.3 &&
          (low < 2.5 || B0[o] - low > 3.2 || B0[clamp(o + 6 * s, 0, N - 1)] < low - 2) &&
          (drop1 > 0.9 || B0[o] - B0[Math.min(N - 1, Math.max(0, o + 2 * s))] > 1.9)
        )
          fall[o] |= 1 << d;
      }
    }
  const h = new Float32Array(N),
    u = new Float32Array(N),
    w = new Float32Array(N),
    u2 = new Float32Array(N),
    w2 = new Float32Array(N);
  const foam = new Float32Array(N),
    foam2 = new Float32Array(N),
    wet = new Float32Array(N),
    lim = new Float32Array(N).fill(1),
    hmax = new Float32Array(N);
  const allFaces = [];
  const fset = new Uint8Array(N);
  for (const o of list)
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? o : k === 1 ? o - 1 : o - nx;
      if (!fset[p]) {
        fset[p] = 1;
        allFaces.push(p);
      }
    }
  const outlets = [],
    omap = new Int32Array(N * 4).fill(-1),
    okey = new Map();
  for (const o of list)
    for (let d = 0; d < 4; d++) {
      const p = o + OFF[d];
      if (fall[o] & (1 << d) || (D.sea[p] && B0[o] > 2)) {
        fall[o] |= 1 << d;
        const dx = d === 0 ? 1 : d === 1 ? -1 : 0,
          dz = d === 2 ? 1 : d === 3 ? -1 : 0;
        const x = D.cx(o % nx) + (dx * c) / 2,
          z = D.cz((o / nx) | 0) + (dz * c) / 2;
        const key = Math.floor(x) * 1000 + Math.floor(z);
        let O = okey.get(key);
        if (!O) {
          O = {
            id: outlets.length,
            x: 0,
            z: 0,
            y: 0,
            dx: 0,
            dz: 0,
            n: 0,
            q: new Float32Array(NF),
            v: new Float32Array(NF),
            cells: [],
          };
          okey.set(key, O);
          outlets.push(O);
        }
        O.x += x;
        O.z += z;
        {
          const hi = Math.max(B0[o], Math.min(B0[o - OFF[d]], B0[o - 2 * OFF[d]] + 0.3));
          O.y += hi < B0[o] + 1.3 ? hi : B0[o];
        }
        O.dx += dx;
        O.dz += dz;
        O.n++;
        O.cells.push(o);
        omap[o * 4 + d] = O.id;
      }
    }
  for (const O of outlets) {
    O.x /= O.n;
    O.z /= O.n;
    O.y /= O.n;
    const e = 1.5;
    let gx = D.lin(O.x - e, O.z, D.bed) - D.lin(O.x + e, O.z, D.bed),
      gz = D.lin(O.x, O.z - e) - D.lin(O.x, O.z + e);
    const l = Math.hypot(gx, gz),
      l0 = Math.hypot(O.dx, O.dz) || 1;
    O.dx /= l0;
    O.dz /= l0;
    if (l > 0.5 && (gx * O.dx + gz * O.dz) / l > 0.5) {
      O.dx = gx / l;
      O.dz = gz / l;
    }
    O.acc = 0;
    O.accv = 0;
    O.peak = 0;
    let lo = O.y,
      s = 0.5;
    O.land = -1;
    for (; s < 6; s += 0.5) {
      const g = D.at(O.x + O.dx * s, O.z + O.dz * s);
      if (g < lo - 0.3) lo = g;
      else if (O.y - lo > 2) break;
    }
    O.low = lo;
    const q = D.idx(O.x + O.dx * (s + 0.7), O.z + O.dz * (s + 0.7));
    if (lo > 1.5 && q >= 0 && act[q] && B0[q] < O.y - 1.5) O.land = q;
  }
  {
    for (const O of outlets) {
      let back = 0;
      for (let r = 1.5; r < 22; r += 1) {
        const q = D.idx(O.x - O.dx * r, O.z - O.dz * r);
        if (q < 0 || !act[q] || Math.abs(B0[q] - O.y) > 1.0) {
          if (r > 2.5 || q < 0) break;
        }
        back = r;
      }
      O.back = back;
      O.flat = back >= 3.5 && O.y > 4;
      O.ch = -1;
      O.cw = 0;
      O.free = !O.flat;
      O.sill = 0;
      O.spill = 1;
      if (O.flat) {
        const nzv = noise.noise3(O.x / 5, 6.1, O.z / 5);
        O.spill = 0.35 + 0.65 * smoothstep(-0.2, 0.3, nzv + noise.noise3(O.x / 12, 2.1, O.z / 12));
        O.sill = 0.07 * (1 - O.spill);
        O.cw = O.spill * 0.8;
      }
    }
  }
  const bar = new Float32Array(N).fill(1e9),
    key = new Float32Array(N).fill(1e9),
    plen = new Float32Array(N),
    since = new Float32Array(N),
    done = new Uint8Array(N),
    src = new Int32Array(N);
  {
    const BK = 0.05,
      buckets = [];
    let nb = 0;
    const put = (o, v) => {
      const k = Math.max(0, Math.floor((v + 2) / BK));
      (buckets[k] ||= []).push(o);
    };
    for (const o of list)
      if (D.sd[o] <= c * 1.01 && (D.sea[o + 1] || D.sea[o - 1] || D.sea[o + nx] || D.sea[o - nx])) {
        bar[o] = key[o] = B0[o];
        src[o] = D.own[o];
        put(o, bar[o]);
      }
    for (let k = 0; k < 400; k++) {
      const L = buckets[k];
      if (!L) continue;
      for (let i = 0; i < L.length; i++) {
        const o = L[i];
        if (done[o]) continue;
        done[o] = 1;
        for (let d = 0; d < 4; d++) {
          const p = o + OFF[d];
          if (!act[p] || done[p]) continue;
          const v = Math.max(key[o], B0[p]) + 0.05;
          if (v < key[p] && (fall[o] & (1 << d)) === 0) {
            key[p] = v;
            bar[p] = Math.max(bar[o], B0[p]);
            src[p] = src[o];
            plen[p] = plen[o] + c;
            since[p] = B0[p] > bar[o] - 0.05 && B0[p] > B0[o] + 0.08 ? 0 : since[o] + c;
            put(p, v);
          }
        }
      }
    }
  }
  const feed = [];
  for (const o of list)
    if (done[o] && plen[o] < 24 && since[o] < 3.5) {
      const s = sites[src[o]];
      const bb = bar[o];
      const sl = Math.hypot(B0[o + 2] - B0[o - 2], B0[o + 2 * nx] - B0[o - 2 * nx]) / (4 * c);
      const sl1 =
        Math.min(Math.abs(B0[o + 1] - B0[o]), Math.abs(B0[o] - B0[o - 1])) +
        Math.min(Math.abs(B0[o + nx] - B0[o]), Math.abs(B0[o] - B0[o - nx]));
      if (sl1 > 0.6 || (sl > 1.6 && sl1 > 0.2)) continue;
      if (bb < s.maxReach) feed.push({ o, s, bb: bb + 0.06 * plen[o], w: 1 - smoothstep(1.5, 3.5, since[o]) });
    }
  for (const sp of spouts) {
    sp.cells = [];
    for (let r = 0.5; r < 14; r += 0.5)
      for (let l = -6; l <= 6; l += 0.5) {
        const o = D.idx(sp.x - sp.dx * r - sp.dz * l, sp.z - sp.dz * r + sp.dx * l);
        if (o >= 0 && act[o] && Math.abs(B0[o] - sp.deck) < 0.8) sp.cells.push(o);
      }
    sp.q = new Float32Array(NF);
    sp.res = 0;
  }
  const drops = [];
  for (const e of (opts.landings || []).slice(0, 48)) {
    const r = clamp(e.radius || 0, 0, 16);
    if (!(r > 1) || !(e.volume > 0) || !Number.isFinite(e.t)) continue;
    const cells = [];
    for (let x = -r; x <= r; x += c)
      for (let z = -r; z <= r; z += c) {
        if (x * x + z * z > r * r) continue;
        const o = D.idx(e.x + x, e.z + z);
        if (o >= 0 && act[o] && !fall[o]) cells.push(o);
      }
    const d = Math.min(0.08, (0.1 * e.volume) / (3.14 * r * r));
    if (cells.length && d > 0.01) drops.push({ t: ((e.t % LOOP) + LOOP) % LOOP, d, cells: Int32Array.from(cells) });
  }
  for (const e of opts.wash || D.wash || []) {
    const reach = 28 + 44 * e.s,
      half = e.R * 1.1 + 16,
      rings = [[], [], [], [], []];
    for (const o of list) {
      if (B0[o] < 1.5 || B0[o] > e.top) continue;
      const x = D.cx(o % nx),
        z = D.cz((o / nx) | 0),
        rx = x - e.x,
        rz = z - e.z,
        al = rx * e.dx + rz * e.dz,
        ac = Math.abs(rz * e.dx - rx * e.dz);
      if (al < -8 || al > reach * 1.2 || ac > half * 1.4) continue;
      const n = noise.noise3(x / 11, 4.4 + e.t, z / 11),
        f = al / reach + 0.3 * n,
        lim = e.top - 3 * smoothstep(0.4, 1, f) - 4 * smoothstep(0.5, 1.2, ac / half) + 4 * n;
      if (f > 1 || ac > half * (1 + 0.4 * n) || B0[o] > lim) continue;
      if (D.built?.[o] > 0.5 && (al > 16 || B0[o] > 10)) continue;
      rings[clamp(Math.floor(f * 5), 0, 4)].push(o);
    }
    rings.forEach((cs, i) => {
      if (cs.length)
        drops.push({
          t: (((e.t + i * 0.25) % LOOP) + LOOP) % LOOP,
          d: (2.0 - 0.28 * i) * clamp(e.s * 1.3, 0.6, 1.2),
          cap: 1.3,
          cells: Int32Array.from(cs),
        });
    });
  }
  for (const e of opts.falls || []) {
    const rings = [[], [], [], []];
    for (const o of list) {
      if (B0[o] < 3 || B0[o] > 15.0) continue;
      const x = D.cx(o % nx),
        z = D.cz((o / nx) | 0),
        dx = x - e.x,
        dz = z - e.z,
        d = Math.hypot(dx, dz) / e.r;
      const n = noise.noise3(x / 6, 2.2 + e.t, z / 6);
      if (d + 0.5 * n > 1 || n < 0.0 || Math.hypot(x - 16, z + 14) < 12) continue;
      if (D.built?.[o] > 0.5 && B0[o] > 10) continue;
      rings[clamp(Math.floor((0.5 + (0.5 * (dx * 0.94 + dz * 0.34)) / e.r) * 4), 0, 3)].push(o);
    }
    rings.forEach((cs, i) => {
      if (cs.length) drops.push({ t: (e.t + i * 0.3) % LOOP, d: e.dose, cap: 0.5, cells: Int32Array.from(cs) });
    });
  }
  const SUB = 3,
    dt = 1 / (FPS * SUB),
    gdt = (G9 * dt) / c,
    PRE = 6 * FPS;
  const frames = [];
  const sink = new Float32Array(N);
  {
    const mb = blur(
      B0.map((v) => clamp(v, -5, 25)),
      nx,
      nz,
      6,
    );
    for (const o of list) {
      let rough = 0;
      for (const d of [3, -3, 3 * nx, -3 * nx]) rough += Math.min(1, Math.abs(B0[clamp(o + d, 0, N - 1)] - B0[o]));
      sink[o] =
        0.06 * Math.max(0, rough - 1.2) ** 2 * 0.25 +
        0.5 * (1 - smoothstep(2, 5, B0[o])) +
        (mb[o] > B0[o] + 0.8 ? 0.4 : 0);
    }
  }
  const cu = new Uint8Array(N),
    cw = new Uint8Array(N);
  const cls = (o, p, d) => {
    if (act[o] && fall[o] & (1 << d)) return 3;
    if (act[p] && fall[p] & (2 << d)) return 4;
    if (!act[o] || !act[p]) return 0;
    return Math.abs(b[o] - b[p]) > 0.6 ? 2 : 1;
  };
  for (const o of allFaces) {
    cu[o] = cls(o, o + 1, 0);
    cw[o] = cls(o, o + nx, 2);
  }
  const nO = outlets.length;
  const lock = [];
  const ETA = sites.map((s) => s.eta);
  for (const o of list) if (fall[o] && D.sd[o] < 5 && sites[D.own[o]]) lock.push(o);
  const K = {
    nx,
    c,
    dt,
    gdt,
    b,
    act,
    fall,
    shut: new Uint8Array(N),
    h,
    u,
    w,
    u2,
    w2,
    foam,
    foam2,
    wet,
    lim,
    sink,
    out: new Float64Array(N),
    Q: new Float64Array(allFaces.length * 2),
    omap,
    cu,
    cw,
    sill: Float64Array.from(outlets, (O) => O.sill),
    free: Uint8Array.from(outlets, (O) => (O.free ? 1 : 0)),
    spill: Float64Array.from(outlets, (O) => O.spill),
    base: Float64Array.from(outlets, (O) => 0.25 + O.cw * 0.8),
    land: Int32Array.from(outlets, (O) => O.land),
    acc: new Float64Array(nO * 2),
    faces: new Int32Array(allFaces.length),
    nf: 0,
    flow: new Int32Array(allFaces.length * 2),
    nq: 0,
    work: Int32Array.from(list),
    next: new Int32Array(list.length),
    nw: list.length,
  };
  const allF = Int32Array.from(allFaces),
    L_ = Int32Array.from(list),
    mark = new Uint8Array(N);
  const lands = Int32Array.from(outlets.filter((O) => O.land >= 0).map((O) => O.land));
  const lockO = Int32Array.from(lock),
    lockS = Int32Array.from(lock, (o) => D.own[o]),
    lockH = Float64Array.from(lock, (o) => B0[o] + 0.2);
  const nF = feed.length,
    sid = new Map(sites.map((s, i) => [s, i]));
  const FD = {
    o: Int32Array.from(feed, (q) => q.o),
    s: Int32Array.from(feed, (q) => sid.get(q.s)),
    bb: Float64Array.from(feed, (q) => q.bb),
    w: Float64Array.from(feed, (q) => q.w),
    lee: Float64Array.from(sites, (s) => 0.3 + 0.7 * smoothstep(0.05, 0.5, s.inc)),
    par: new Float64Array(sites.length * 6),
    reach: new Float64Array(sites.length),
    tg: Float64Array.from(sites, (s) => s.tongue),
    eta: new Float64Array(sites.length),
    used: new Int32Array(sites.length),
    seen: new Uint8Array(sites.length),
    cand: new Int32Array(nF),
    nc: 0,
    B0,
  };
  for (let f = -PRE; f < NF; f++) {
    const F = ((f % NF) + NF) % NF,
      rec = f >= 0;
    const q0 = Math.min(ND - 1, Math.floor(F / FPS / DT_D)),
      q1 = (q0 + 1) % ND;
    mark.fill(0);
    {
      const R0 = FD.reach,
        P = FD.par;
      for (let i = 0; i < sites.length; i++) {
        R0[i] = sites[i].reach[q0];
        P[i] = sites[i].reach[q1];
      }
      touch(FD, P, mark, nx);
    }
    for (const L of drops) for (let k = 0; k < L.cells.length; k++) mark[L.cells[k]] = 1;
    for (let k = 0; k < lands.length; k++) mark[lands[k]] = 1;
    region(K, mark, allF, L_);
    unshut(K, FD);
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i].reach;
      let m = s[q0];
      for (let sub = 0; sub < SUB; sub++) {
        const r = s[Math.min(ND - 1, Math.floor((((F * SUB + sub) * dt) % LOOP) / DT_D))];
        if (r > m) m = r;
      }
      FD.reach[i] = m;
    }
    FD.nc = pickFeed(FD);
    K.acc.fill(0);
    const used = FD.used;
    let nu = 0;
    FD.seen.fill(0);
    for (let k = 0; k < FD.nc; k++) {
      const s = FD.s[FD.cand[k]];
      if (!FD.seen[s]) {
        FD.seen[s] = 1;
        used[nu++] = s;
      }
    }
    for (let sub = 0; sub < SUB; sub++) {
      const t = ((F * SUB + sub) * dt) % LOOP,
        dq = Math.min(ND - 1, Math.floor(t / DT_D));
      if (sub) unshut(K, FD);
      for (let i = 0; i < ETA.length; i++) FD.eta[i] = ETA[i][dq];
      lockLips(K.shut, lockO, lockS, lockH, FD.eta);
      for (let m = 0; m < nu; m++) {
        const i = used[m],
          s = sites[i],
          lee = FD.lee[i],
          hit = s.hit[dq],
          p = i * 6,
          P = FD.par;
        FD.reach[i] = s.reach[dq];
        P[p] = s.eta[dq];
        P[p + 1] = 0.14 + 0.4 * hit;
        P[p + 2] = hit;
        P[p + 3] = (1.5 + 0.9 * s.speed[dq]) * lee * (0.5 + 0.5 * hit);
        P[p + 4] = s.dx * 0.75 + WINDX * 0.25;
        P[p + 5] = s.dz * 0.75 + WINDZ * 0.25;
      }
      feedIn(K, FD);
      for (const Ld of drops) {
        const a = (t - Ld.t + LOOP) % LOOP;
        if (a > 1.2) continue;
        pour(h, foam, Ld.cells, (Ld.d * dt * (1.2 - a)) / 0.72, Ld.cap || 0.5);
      }
      for (const sp of spouts) {
        let take = 0;
        if (sub === 0) {
          for (const o of sp.cells) take += h[o] * 0.06 * dt * SUB;
        }
        sp.res += take * c * c;
        const out = Math.min(sp.res, sp.res * 0.2 * dt + Math.min(sp.res, 0.03 * dt));
        sp.res -= out;
        if (rec) sp.q[F] += out * FPS;
      }
      faceStep(K);
      advectStep(K);
      moveStep(K);
      cellStep(K);
    }
    if (rec) {
      for (let k = 0; k < nO; k++) {
        const O = outlets[k],
          a = K.acc[k * 2],
          av = K.acc[k * 2 + 1];
        O.q[F] = a * FPS;
        O.v[F] = a > 0 ? av / a : 0;
        if (O.q[F] > O.peak) O.peak = O.q[F];
      }
      record(K, hmax);
      frames.push(snap(K, L_));
    } else decay(wet, L_);
  }
  for (let k = 0; k < nO; k++) {
    outlets[k].acc = K.acc[k * 2];
    outlets[k].accv = K.acc[k * 2 + 1];
  }
  return { b, act, list, frames, hmax, outlets, live: feed, fall };
}
const WINDX = 0.94,
  WINDZ = 0.34;

function touch(FD, P, mark, nx) {
  const R0 = FD.reach,
    BB = FD.bb,
    S = FD.s,
    O = FD.o;
  for (let k = 0; k < O.length; k++) {
    const e = BB[k] - 0.5,
      s = S[k];
    if (R0[s] > e || P[s] > e) {
      const o = O[k];
      for (let j = -2; j <= 2; j++) {
        const p = o + j * nx;
        mark[p - 2] = 1;
        mark[p - 1] = 1;
        mark[p] = 1;
        mark[p + 1] = 1;
        mark[p + 2] = 1;
      }
    }
  }
}
function pickFeed(FD) {
  const R = FD.reach,
    BB = FD.bb,
    S = FD.s,
    C = FD.cand;
  let n = 0;
  for (let k = 0; k < BB.length; k++) if (R[S[k]] - BB[k] > 0) C[n++] = k;
  return n;
}
function region(K, mark, allF, list) {
  const nx = K.nx,
    h = K.h,
    u = K.u,
    w = K.w,
    u2 = K.u2,
    w2 = K.w2,
    foam = K.foam,
    W = K.work,
    nx2 = 2 * nx;
  for (let k = 0; k < K.nw; k++) {
    const o = W[k];
    if (h[o] > 0) {
      mark[o] = 1;
      mark[o + 2] = 1;
      mark[o - 2] = 1;
      mark[o + nx2] = 1;
      mark[o - nx2] = 1;
      mark[o + 1] = 1;
      mark[o - 1] = 1;
      mark[o + nx] = 1;
      mark[o - nx] = 1;
    }
  }
  const fc = K.faces;
  let a = 0;
  for (let k = 0; k < allF.length; k++) {
    const o = allF[k],
      p = o + nx;
    if (mark[o] | mark[o + 1] | mark[p] | mark[p + 1] | mark[p - 1]) fc[a++] = o;
    else {
      u[o] = 0;
      w[o] = 0;
      u2[o] = 0;
      w2[o] = 0;
    }
  }
  K.nf = a;
  const W2 = K.next;
  let n = 0;
  for (let k = 0; k < list.length; k++) {
    const o = list[k];
    if (mark[o] | mark[o + 1] | mark[o - 1] | mark[o + nx] | mark[o - nx]) W2[n++] = o;
    else {
      h[o] = 0;
      foam[o] = 0;
    }
  }
  K.next = W;
  K.work = W2;
  K.nw = n;
}
const sm = (a, b, x) => {
  const t = (x - a) / (b - a);
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
};

function feedIn(K, FD) {
  const nx = K.nx,
    dt = K.dt,
    h = K.h,
    u = K.u,
    w = K.w,
    foam = K.foam,
    shut = K.shut,
    rate = Math.min(1, 5 * dt);
  const C = FD.cand,
    O = FD.o,
    S = FD.s,
    BB = FD.bb,
    FW = FD.w,
    R = FD.reach,
    P = FD.par,
    B0 = FD.B0;
  for (let n = 0; n < FD.nc; n++) {
    const k = C[n],
      s = S[k],
      o = O[k],
      ex = R[s] - BB[k];
    if (ex <= 0) continue;
    shut[o] = 1;
    const p = s * 6,
      under = sm(0.5, -2.5, B0[o] - P[p]),
      ho = h[o];
    const tgt = Math.min(
      1.7,
      Math.min(ex, 2.6) * P[p + 1] * FD.lee[s] * FD.tg[s] * (1 - 0.6 * under) + 0.12 * under * P[p + 2],
    );
    const add = (tgt - ho) * rate * FW[k];
    if (add <= 0) continue;
    const sp = Math.min(10, P[p + 3] + 0.6 * Math.sqrt(ex)),
      a = Math.min(1, (2.5 * add) / (ho + add + 1e-6));
    const vx = P[p + 4] * sp,
      vz = P[p + 5] * sp;
    h[o] = ho + add;
    foam[o] += (0.95 - foam[o]) * a;
    u[o] += (vx - u[o]) * a;
    u[o - 1] += (vx - u[o - 1]) * a;
    w[o] += (vz - w[o]) * a;
    w[o - nx] += (vz - w[o - nx]) * a;
  }
}
function unshut(K, FD) {
  for (let n = 0; n < FD.nc; n++) K.shut[FD.o[FD.cand[n]]] = 0;
}
function pour(h, foam, cs, d, cap) {
  const fm = cap > 0.5 ? 0.95 : 0.4;
  for (let k = 0; k < cs.length; k++) {
    const o = cs[k];
    if (h[o] < cap) {
      h[o] += d;
      if (foam[o] < fm) foam[o] = fm;
    }
  }
}

function outV(K, o, id, v) {
  if (K.shut[o]) return 0;
  const hh = K.h[o],
    e = hh - K.sill[id];
  if (e < 0.003) return 0;
  const crit = Math.sqrt(G9 * e);
  if (K.free[id]) return 0.8 * crit + 0.6 * v;
  const k = Math.max(K.base[id], sm(0.15, 0.6, hh) * K.spill[id]) * (0.5 + 0.5 * sm(0.05, 0.4, e));
  return k * (0.7 * crit + 0.6 * v);
}

const MTN = 8192,
  MTS = MTN / 8,
  GM = G9 * 0.0011,
  MT = new Float64Array(MTN + 1);
for (let i = 0; i <= MTN; i++) MT[i] = GM / Math.pow(i / MTS + 0.06, 1.333);

function faceStep(K) {
  const fc = K.faces,
    n = K.nf,
    nx = K.nx,
    h = K.h,
    b = K.b,
    dt = K.dt,
    gdt = K.gdt,
    omap = K.omap,
    flow = K.flow;
  let nl = 0;
  for (let k = 0; k < n; k++) {
    const o = fc[k],
      ho = h[o];
    for (let ax = 0; ax < 2; ax++) {
      const s = ax ? nx : 1,
        p = o + s,
        V2 = ax ? K.w2 : K.u2,
        hp = h[p];
      if (ho < 1e-4 && hp < 1e-4) {
        V2[o] = 0;
        continue;
      }
      const cl = ax ? K.cw[o] : K.cu[o];
      let nv = 0;
      if (cl === 0) {
        V2[o] = 0;
        continue;
      }
      if (cl > 2) {
        if (cl === 3) nv = outV(K, o, omap[o * 4 + ax * 2], V2[o - s] > 0 ? V2[o - s] : 0);
        else nv = -outV(K, p, omap[p * 4 + ax * 2 + 1], -V2[p + s] > 0 ? -V2[p + s] : 0);
      } else {
        const bo = b[o],
          bp = b[p],
          so = bo + ho,
          sp = bp + hp,
          sill = bo > bp ? bo : bp;
        const eo = so > sill ? so : sill,
          ep = sp > sill ? sp : sill,
          hf = (eo > ep ? eo : ep) - sill;
        if (hf <= 1e-4) {
          V2[o] = 0;
          continue;
        }
        let de = ep - eo;
        de = de > 1.5 ? 1.5 : de < -1.5 ? -1.5 : de;
        nv = (ax ? K.w[o] : K.u[o]) - gdt * de;
        if (nv - nv !== 0 || (nv > 0 ? so <= sill : nv < 0 && sp <= sill)) {
          V2[o] = 0;
          continue;
        }
        let ah = cl === 2 ? (nv > 0 ? ho : hp) : hf;
        if (ah < 0.03) ah = 0.03;
        let g;
        if (ah < 8) {
          const x = ah * MTS,
            i = x | 0;
          g = MT[i] + (MT[i + 1] - MT[i]) * (x - i);
        } else g = GM / Math.pow(ah + 0.06, 1.333);
        nv /= 1 + dt * ((nv < 0 ? -nv : nv) * g + 0.4 + 0.05 / (ah + 0.08));
        nv = nv > 11 ? 11 : nv < -11 ? -11 : nv;
      }
      V2[o] = nv;
      if (V2[o] !== 0) flow[nl++] = o * 2 + ax;
    }
  }
  K.nq = nl;
}

function lockLips(shut, O, S, H, E) {
  for (let k = 0; k < O.length; k++) shut[O[k]] = E[S[k]] > H[k] ? 1 : 0;
}

function samp(A, nx, o, dx, dy, def) {
  let fx = dx,
    fy = dy;
  if (fx < 0 || fx >= 1) {
    const i = fx <= -1 || fx >= 1 ? Math.floor(fx) : -1;
    fx -= i;
    o += i;
  }
  if (fy < 0 || fy >= 1) {
    const j = fy <= -1 || fy >= 1 ? Math.floor(fy) : -1;
    fy -= j;
    o += j * nx;
  }
  const e = def * 0.8,
    a = A[o] || e,
    b = A[o + 1] || e,
    c = A[o + nx] || e,
    d = A[o + nx + 1] || e,
    gx = 1 - fx;
  return (a * gx + b * fx) * (1 - fy) + (c * gx + d * fx) * fy;
}

function advectStep(K) {
  const flow = K.flow,
    n = K.nq,
    nx = K.nx,
    dt = K.dt,
    c = K.c,
    h = K.h,
    b = K.b,
    u = K.u,
    w = K.w,
    u2 = K.u2,
    w2 = K.w2;
  const fall = K.fall,
    kdt = dt / c,
    Q = K.Q,
    out = K.out,
    fc = K.faces;
  for (let k = 0; k < K.nf; k++) {
    const o = fc[k];
    u[o] = 0;
    w[o] = 0;
    out[o] = 0;
    out[o + 1] = 0;
    out[o + nx] = 0;
  }
  for (let k = 0; k < n; k++) {
    const id = flow[k],
      o = id >> 1,
      ax = id & 1,
      s = ax ? nx : 1,
      p = o + s;
    let v;
    if (ax === 0) {
      const uu = u2[o];
      u[o] =
        fall[o] === 0 && fall[p] === 0
          ? samp(u2, nx, o, -uu * kdt, -0.25 * kdt * (w2[o] + w2[o + 1] + w2[o - nx] + w2[o - nx + 1]), uu)
          : uu;
      v = u[o];
    } else {
      const ww = w2[o];
      w[o] =
        fall[o] === 0 && fall[p] === 0
          ? samp(w2, nx, o, -0.25 * kdt * (u2[o] + u2[o - 1] + u2[o + nx] + u2[o + nx - 1]), -ww * kdt, ww)
          : ww;
      v = w[o];
    }
    const cl = ax ? K.cw[o] : K.cu[o],
      from = v > 0 ? o : p;
    let src;
    if (cl > 2) src = h[from] - K.sill[K.omap[from * 4 + ax * 2 + cl - 3]];
    else {
      const bf = b[from],
        bt = b[v > 0 ? p : o];
      src = bf + h[from] - (bf > bt ? bf : bt);
    }
    if (src < 0) src = 0;
    const q = v * src * kdt;
    Q[k] = q;
    out[from] += q < 0 ? -q : q;
  }
}
function moveStep(K) {
  const flow = K.flow,
    n = K.nq,
    nx = K.nx,
    h = K.h,
    b = K.b,
    foam = K.foam,
    f2 = K.foam2,
    Q = K.Q,
    out = K.out,
    lim = K.lim,
    W = K.work;
  for (let k = 0; k < K.nw; k++) {
    const o = W[k],
      hh = h[o],
      po = out[o];
    lim[o] = po > hh ? hh / po : 1;
    f2[o] = foam[o] * hh;
  }
  for (let k = 0; k < n; k++) {
    let q = Q[k];
    if (q === 0) continue;
    const id = flow[k],
      o = id >> 1,
      ax = id & 1,
      p = o + (ax ? nx : 1),
      from = q > 0 ? o : p,
      to = q > 0 ? p : o,
      cl = ax ? K.cw[o] : K.cu[o];
    q = (q < 0 ? -q : q) * lim[from];
    const fm = q * foam[from];
    h[from] -= q;
    f2[from] -= fm;
    if (cl > 2) {
      const e = K.omap[from * 4 + ax * 2 + cl - 3],
        vol = q * K.c * K.c;
      K.acc[e * 2] += vol;
      K.acc[e * 2 + 1] += vol * Math.abs(ax ? K.w[o] : K.u[o]);
      const L = K.land[e];
      if (L >= 0) {
        h[L] += q;
        f2[L] += q * 0.9;
      }
    } else {
      h[to] += q;
      f2[to] += fm + (b[from] - b[to] > 0.5 ? q * 0.5 : 0);
    }
  }
}
function cellStep(K) {
  const W = K.work,
    n = K.nw,
    nx = K.nx,
    dt = K.dt,
    c = K.c,
    h = K.h,
    u = K.u,
    w = K.w,
    foam = K.foam,
    foam2 = K.foam2,
    wet = K.wet,
    sink = K.sink;
  for (let k = 0; k < n; k++) {
    const o = W[k];
    let hh = h[o];
    if (!(hh >= 1e-4)) {
      h[o] = 0;
      foam[o] = 0;
      continue;
    }
    if (hh > 4) hh = 4;
    const ua = u[o],
      ub = u[o - 1],
      wa = w[o],
      wb = w[o - nx];
    const vx = 0.5 * (ua + ub),
      vz = 0.5 * (wa + wb),
      sp2 = vx * vx + vz * vz;
    const conv = Math.max(0, (ub - ua + wb - wa) / c);
    const fr = Math.sqrt(sp2 / (G9 * Math.max(hh, 0.05)));
    let fm = foam2[o] / hh;
    fm += dt * (0.22 * conv + 0.05 * Math.max(0, fr - 1.2)) * Math.min(1, sp2 / 6);
    fm *= 1 - dt * (0.06 + 0.15 * (1 - Math.min(1, sp2 / 2)));
    foam[o] = fm > 1 ? 1 : fm > 0 ? fm : 0;
    wet[o] = Math.max(wet[o], Math.min(1, hh * 30));
    h[o] = Math.max(0, hh - dt * (0.008 + 0.07 * hh + 0.5 * Math.max(0, hh - 1.4) + sink[o] * hh));
  }
}
function decay(wet, L) {
  for (let k = 0; k < L.length; k++) {
    const o = L[k];
    if (wet[o] !== 0) wet[o] *= 0.992;
  }
}
function record(K, hmax) {
  const W = K.work,
    h = K.h;
  for (let k = 0; k < K.nw; k++) {
    const o = W[k];
    if (h[o] > hmax[o]) hmax[o] = h[o];
  }
}
function snap(K, L) {
  const h = K.h,
    wet = K.wet,
    u = K.u,
    w = K.w,
    foam = K.foam,
    nx = K.nx,
    n = L.length,
    e = new Uint32Array(n * 2);
  for (let k = 0; k < n; k++) {
    const o = L[k];
    wet[o] *= 0.992;
    const W = wet[o],
      hh = h[o];
    if (hh <= 0 && W < 0.02) continue;
    const a = clampByte(rnd(5.3 * (u[o] + u[o - 1]) + 128)),
      d = clampByte(rnd(5.3 * (w[o] + w[o - nx]) + 128));
    const dd = hh > 0 ? Math.min(65535, rnd(Math.sqrt(hh / 6) * 65535)) : 0;
    e[k * 2] = dd | (rnd(foam[o] * 255) << 16) | (rnd(W * 255) << 24);
    e[k * 2 + 1] = a | (d << 8);
  }
  return e;
}
const clampByte = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const rnd = (x) => (x + 0.5) | 0;
