import * as __L1 from '../../lib/l1snap.js';

import { clamp, lerp, sstep, norm, sub, madd, mul, cross, dot } from './math.js';
import { BAND } from './field.js';
import { handField as field, wristTable } from './cuff.js';
import { circOf, capBack } from './pads.js';
import { ALL, controls } from './rig.js';
import { REGION, B_WR, B_ARM, NWR, computeNormals } from './mesh.js';
import { handRelief, gauntletShape, shirr } from './relief.js';
import { reduce } from './reduce.js';
/* 
                                                                                                                        
                                                                                                                       
                                                                                                                                   
 */
export const LEVELS = [
  { name: 'fine', edge: 0.0022, under: 0.005, cuff: 0.0045, band: 0.003, rounds: 2, across: 0.0017 },
  { name: 'mid', edge: 0.003, under: 0.006, cuff: 0.007, band: 0.004, rounds: 1 },
];

export const BIND_DENSE = controls({
  thumb: [34, 40, 40, 10, 14, 0],
  f: [
    [14, 30, 40, 25],
    [5, 32, 42, 26],
    [-5, 34, 43, 27],
    [-14, 36, 44, 28],
  ],
  cup: 0,
});
/* 
                                                                                                               
                                                                 
 */
export function smoothCage(g, restC = null) {
  const slot = restC ? 'easedLive' : 'eased';
  if (g[slot]) return g[slot];
  const n = g.n,
    W = g.weld,
    I = g.weldIdx,
    fd = Float32Array.from(g.fd);
  const D = new Map();
  for (let i = 0; i < g.nHand; i++)
    if (W[i] === i) {
      const m = new Map();
      for (let k = 0; k < 4; k += 2) if (fd[i * 4 + k + 1]) m.set(fd[i * 4 + k], fd[i * 4 + k + 1]);
      D.set(i, m);
    }
  const nb = new Map();
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = I[t + k],
        b = I[t + ((k + 1) % 3)];
      if (!D.has(a) || !D.has(b)) continue;
      (nb.get(a) || nb.set(a, new Set()).get(a)).add(b);
      (nb.get(b) || nb.set(b, new Set()).get(b)).add(a);
    }
  let cur = D;
  for (let it = 0; it < 4; it++) {
    const nx = new Map();
    for (const [i, m] of cur) {
      const L = nb.get(i);
      if (!L) {
        nx.set(i, m);
        continue;
      }
      const o = new Map(),
        w = 0.6 / L.size;
      for (const [d, v] of m) o.set(d, v * 0.4);
      for (const j of L) for (const [d, v] of cur.get(j)) o.set(d, (o.get(d) || 0) + v * w);
      nx.set(i, o);
    }
    cur = nx;
  }
  for (let i = 0; i < g.nHand; i++) {
    const m = cur.get(W[i]);
    if (!m) continue;
    const L = [...m].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    fd[i * 4] = L[0]?.[0] || 0;
    fd[i * 4 + 1] = (L[0]?.[1] || 0) * 1.2;
    fd[i * 4 + 2] = L[1]?.[0] || 0;
    fd[i * 4 + 3] = (L[1]?.[1] || 0) * 1.2;
  }
  return (g[slot] = { ...g, fd, hasF: null, acc: null, rest: null, restC });
}
/* 
                                                                                                               
                                                                    
 */
var buildDense__w;
export function buildDense(...a) {
  return (buildDense__w ||= __L1.cached('handDense', buildDense__0, (g, o, l) => JSON.stringify([o, l])))(...a);
}
function buildDense__0(g, opt = {}, level = 0) {
  const LV = typeof level === 'object' ? level : LEVELS[level];
  const seed = opt.seed ?? 1,
    gain = opt.gain ?? 1;
  const cuffLen = opt.cuff ?? 0.12,
    cuffR = opt.cuffRadius ?? 0.072,
    hasCuff = opt.gauntlet !== false;
  const wrist = wristTable();
  const G = hasCuff
    ? gauntletShape({
        len: cuffLen,
        radius: cuffR,
        ring: !(opt.disconnect === false || opt.disconnect === 'collar'),
        seed,
        edge: LV.cuff,
        gain,
      })
    : null;
  const relief = handRelief({ seed, edge: LV.across ? LV.edge * 0.85 : LV.edge, gain, full: opt.full ?? 1 });
  const P = [],
    UV = [],
    AO = [],
    WEAR = [],
    WELD = [],
    BI = [],
    BW = [],
    H = [],
    S0s = [],
    DYN = [],
    DRV = [],
    CAV = [],
    PID = [],
    GN = [];
  const parts = [];
  const vert = (p, u, v, ao, wear, w, pid) => {
    const i = P.length / 3;
    P.push(p[0], p[1], p[2]);
    UV.push(u, v);
    AO.push(ao);
    WEAR.push(wear);
    WELD.push(w < 0 ? i : w);
    PID.push(pid);
    return i;
  };
  const cagePart = (name) => g.parts.findIndex((p) => p.name === name);
  const addPart = (name, idx) => {
    const k = cagePart(name);
    if (k < 0 || !idx.length) return;
    const p = g.parts[k];
    parts.push({ name, region: p.region, extra: p.extra, rubber: p.rubber, rigid: p.rigid, cage: k, idx });
  };
  const cP = g.P,
    cN = g.N,
    W = g.weld;
  const isHand = (p) => p.region < 5 || p.region === REGION.back || p.region === REGION.palm;
  const groups = new Map();
  g.parts.forEach((p, k) => {
    if (!isHand(p)) return;
    const base = p.name.replace(/-pad$/, '');
    if (!groups.has(base))
      groups.set(base, { name: base, region: p.region, cloth: [], pad: [], ci: -1, pi: -1, src: [] });
    const grp = groups.get(base);
    grp[p.rubber ? 'pi' : 'ci'] = k;
    grp.src.push(p);
  });
  const target = (reg, u, v, z) => {
    if (G && z < 0.008) return 1;
    if (reg < 5) {
      const C = circOf(reg),
        q = Math.abs(u > C / 2 ? u - C : u) / (C / 2),
        d = ALL[reg];
      if (v > d.len - capBack(reg) + 0.004) return LV.under * 1.4;
      return q < 0.52 ? LV.edge : LV.under;
    }
    if (reg === REGION.back)
      return v > 0.06 && Math.abs(u) < 0.066 ? LV.edge * 1.15 : v > 0.028 ? LV.edge * 1.5 : LV.under * 1.3;
    return LV.under * 1.3;
  };
  const pts = [],
    key = new Map();
  const vpt = (A) => {
    let id = key.get(A);
    if (id === undefined) {
      id = pts.length;
      pts.push({ a: A, b: A, c: A, u: 0, v: 0, first: -1, p: [cP[A * 3], cP[A * 3 + 1], cP[A * 3 + 2]] });
      key.set(A, id);
    }
    return id;
  };
  const wts = (q) => [
    [q.a, 1 - q.u - q.v],
    [q.b, q.u],
    [q.c, q.v],
  ];
  const mid = (i, j) => {
    const k = -(Math.min(i, j) * 1e6 + Math.max(i, j) + 1);
    let id = key.get(k);
    if (id !== undefined) return id;
    const acc = new Map();
    for (const q of [pts[i], pts[j]]) for (const [c, w] of wts(q)) if (w > 0) acc.set(c, (acc.get(c) || 0) + w / 2);
    const L = [...acc].sort((x, y) => y[1] - x[1]).slice(0, 3),
      tot = L.reduce((s, e) => s + e[1], 0);
    const a = L[0][0],
      b = L[1] ? L[1][0] : a,
      c = L[2] ? L[2][0] : a,
      u = L[1] ? L[1][1] / tot : 0,
      v = L[2] ? L[2][1] / tot : 0;
    id = pts.length;
    pts.push({ a, b, c, u, v, first: -1, p: [0, 1, 2].map((m) => (pts[i].p[m] + pts[j].p[m]) / 2) });
    key.set(k, id);
    return id;
  };
  const corner = (v) => [vpt(W[v]), g.UV[v * 2], g.UV[v * 2 + 1], g.AO[v], g.wear ? g.wear[v] : 0];
  const half = (A, B) => [mid(A[0], B[0]), (A[1] + B[1]) / 2, (A[2] + B[2]) / 2, (A[3] + B[3]) / 2, (A[4] + B[4]) / 2];
  let T = [];
  for (const grp of groups.values())
    for (const p of grp.src) {
      const G2 = { region: grp.region, grp, pad: !!p.rubber };
      for (let t = p.start; t < p.start + p.count; t += 3)
        T.push([G2, corner(g.idx[t]), corner(g.idx[t + 1]), corner(g.idx[t + 2])]);
    }
  const elen = (A, B) => {
    const a = pts[A[0]].p,
      b = pts[B[0]].p;
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  };
  const ek = (A, B) => Math.min(A[0], B[0]) * 1e6 + Math.max(A[0], B[0]);
  const across = (reg, A, B) => {
    if (reg >= 5) return 0;
    const u = (A[1] + B[1]) / 2,
      v = (A[2] + B[2]) / 2,
      C = circOf(reg),
      hc = C / 2,
      w = u > hc ? u - C : u;
    if (v > ALL[reg].len - capBack(reg) || v < (reg ? 0.01 : 0.035) || Math.abs(w) > 0.4 * hc) return 0;
    return Math.abs(A[2] - B[2]);
  };
  for (let round = 0; round < LV.rounds + (LV.across ? 1 : 0); round++) {
    const cut = new Set(),
      last = round === LV.rounds;
    if (last)
      for (const [grp, A, B, C] of T)
        for (const [X, Y] of [
          [A, B],
          [B, C],
          [C, A],
        ])
          if (across(grp.region, X, Y) > LV.across) cut.add(ek(X, Y));
    if (!last)
      for (const [grp, A, B, C] of T) {
        const e =
          target(
            grp.region,
            (A[1] + B[1] + C[1]) / 3,
            (A[2] + B[2] + C[2]) / 3,
            (pts[A[0]].p[2] + pts[B[0]].p[2] + pts[C[0]].p[2]) / 3,
          ) * 1.3;
        for (const [X, Y] of [
          [A, B],
          [B, C],
          [C, A],
        ])
          if (elen(X, Y) > e) cut.add(ek(X, Y));
      }
    if (!cut.size) break;
    for (let it = 0; it < (last ? 0 : 2); it++)
      for (const [, A, B, C] of T) {
        const K = [ek(A, B), ek(B, C), ek(C, A)],
          m = K.filter((k) => cut.has(k)).length;
        if (m === 1) {
          const L = [elen(A, B), elen(B, C), elen(C, A)],
            l = L.indexOf(Math.max(...L));
          cut.add(K[l]);
        }
      }
    const N = [];
    for (const [grp, A, B, C] of T) {
      const ab = cut.has(ek(A, B)),
        bc = cut.has(ek(B, C)),
        ca = cut.has(ek(C, A)),
        m = ab + bc + ca;
      if (m === 0) {
        N.push([grp, A, B, C]);
        continue;
      }
      if (m === 1) {
        const [X, Y, Z] = ab ? [A, B, C] : bc ? [B, C, A] : [C, A, B],
          M = half(X, Y);
        N.push([grp, X, M, Z], [grp, M, Y, Z]);
        continue;
      }
      if (m === 2) {
        const [X, Y, Z] = !ca ? [A, B, C] : !ab ? [B, C, A] : [C, A, B],
          M = half(X, Y),
          Q = half(Y, Z);
        N.push([grp, M, Y, Q], [grp, X, M, Q], [grp, X, Q, Z]);
        continue;
      }
      const M = half(A, B),
        Q = half(B, C),
        R = half(C, A);
      N.push([grp, A, M, R], [grp, M, B, Q], [grp, R, Q, C], [grp, M, Q, R]);
    }
    T = N;
  }
  const src = [],
    emit = new Map(),
    PT = [];
  for (const [{ grp, pad }, A, B, C] of T) {
    const reg = grp.region,
      pid = pad ? grp.pi : grp.ci,
      L = pad ? grp.pad : grp.cloth;
    const alt = reg < 5 && Math.max(A[1], B[1], C[1]) > circOf(reg) / 2 + 1e-6 ? 1 : 0;
    for (const X of [A, B, C]) {
      const id = X[0],
        k = id * 64 + pid * 2 + (alt && X[1] >= circOf(reg) / 2 - 1e-6 ? 1 : 0);
      let o = emit.get(k);
      if (o === undefined) {
        const q = pts[id];
        o = vert([0, 0, 0], X[1], X[2], X[3], X[4], q.first, pid);
        if (q.first < 0) q.first = o;
        src[o] = id;
        emit.set(k, o);
      }
      L.push(o);
      PT.push(id);
    }
  }
  for (const grp of groups.values()) {
    addPart(grp.name, grp.cloth);
    addPart(grp.name + '-pad', grp.pad);
  }
  const F = field(),
    o = {};
  for (const q of pts) {
    const w = [1 - q.u - q.v, q.u, q.v],
      c = [q.a, q.b, q.c];
    let x = 0,
      y = 0,
      z = 0,
      nx = 0,
      ny = 0,
      nz = 0;
    for (let m = 0; m < 3; m++) {
      const i = c[m] * 3;
      x += cP[i] * w[m];
      y += cP[i + 1] * w[m];
      z += cP[i + 2] * w[m];
      nx += cN[i] * w[m];
      ny += cN[i + 1] * w[m];
      nz += cN[i + 2] * w[m];
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    let s = 0;
    if ((q.u > 0 && q.u < 1) || (q.v > 0 && q.v < 1))
      for (let it = 0; it < 2; it++) s -= clamp(F.f(x + nx * s, y + ny * s, z + nz * s), -0.0015, 0.0015);
    s = clamp(s, -0.0015, 0.0015);
    relief(x + nx * s, y + ny * s, z + nz * s, o);
    q.s = s;
    q.r = o.h;
    q.dyn = o.dyn;
    q.drv = o.drv;
    q.cav = o.cav;
    q.o = [x, y, z];
    q.n = [nx, ny, nz];
  }
  {
    const np = pts.length,
      acc = new Float64Array(np * 4),
      cnt = new Uint16Array(np);
    for (let t = 0; t < PT.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const i = PT[t + k],
          j = PT[t + ((k + 1) % 3)],
          a = pts[i],
          b = pts[j];
        acc[i * 4] += b.r;
        acc[i * 4 + 1] += b.dyn;
        acc[i * 4 + 2] += b.s;
        acc[i * 4 + 3] += b.cav;
        cnt[i]++;
        acc[j * 4] += a.r;
        acc[j * 4 + 1] += a.dyn;
        acc[j * 4 + 2] += a.s;
        acc[j * 4 + 3] += a.cav;
        cnt[j]++;
      }
    pts.forEach((q, i) => {
      const c = cnt[i];
      if (c) {
        q.r = lerp(q.r, acc[i * 4] / c, 0.2);
        q.dyn = lerp(q.dyn, acc[i * 4 + 1] / c, 0.2);
        q.s = lerp(q.s, acc[i * 4 + 2] / c, 0.5);
        q.cav = lerp(q.cav, acc[i * 4 + 3] / c, 0.6);
      }
      q.h = q.s + q.r;
      q.p = madd(q.o, q.n, q.h);
      q.base = madd(q.o, q.n, q.s);
    });
  }
  const dN = new Float32Array(pts.length * 3);
  {
    const np = pts.length,
      A0 = new Float64Array(np * 3);
    const acc = (A, k) => {
      for (let t = 0; t < PT.length; t += 3) {
        const i = PT[t],
          j = PT[t + 1],
          l = PT[t + 2],
          a = pts[i][k],
          b = pts[j][k],
          c = pts[l][k];
        const ux = b[0] - a[0],
          uy = b[1] - a[1],
          uz = b[2] - a[2],
          vx = c[0] - a[0],
          vy = c[1] - a[1],
          vz = c[2] - a[2];
        const x = uy * vz - uz * vy,
          y = uz * vx - ux * vz,
          z = ux * vy - uy * vx;
        for (const m of [i, j, l]) {
          A[m * 3] += x;
          A[m * 3 + 1] += y;
          A[m * 3 + 2] += z;
        }
      }
    };
    acc(A0, 'base');
    for (let i = 0; i < np; i++) {
      const o3 = i * 3,
        l0 = Math.hypot(A0[o3], A0[o3 + 1], A0[o3 + 2]) || 1;
      for (let k = 0; k < 3; k++) dN[o3 + k] = clamp(pts[i].n[k] - A0[o3 + k] / l0, -0.5, 0.5);
    }
  }
  const nHand = P.length / 3;
  for (let i = 0; i < nHand; i++) {
    const q = pts[src[i]];
    P[i * 3] = q.p[0];
    P[i * 3 + 1] = q.p[1];
    P[i * 3 + 2] = q.p[2];
    BI.push(q.a, q.b, q.c);
    BW.push(q.u, q.v);
    H.push(q.h);
    S0s.push(q.s);
    DYN.push(q.dyn);
    DRV.push(q.drv);
    CAV.push(q.cav);
    const z = q.p[2];
    if (z < 0.04) {
      const lip = G ? G.over(Math.atan2(q.p[1], q.p[0])) : 0;
      AO[i] = Math.max(AO[i], 0.92) * lerp(0.9, 1, sstep(lip - 0.002, lip + 0.012, z));
    }
  }
  const { zH, zA } = g.bend;
  let cur = 0;
  const gen = (p, u, v, ao, wear, cav, w = -1, dyn = 0, drv = 0, zb = p[2]) => {
    const i = vert(p, u, v, ao, wear, w, cur);
    const f = clamp((zH - zb) / (zH - zA)) * (NWR - 1),
      b = Math.min(NWR - 2, Math.floor(f));
    BI.push(B_WR + b, B_WR + b + 1, 0);
    BW.push(f - b, 0);
    H.push(0);
    DYN.push(dyn);
    DRV.push(drv);
    CAV.push(cav);
    return i;
  };
  const grid = (idx, R, flip) => {
    for (let r = 0; r < R.length - 1; r++)
      for (let c = 0; c < R[r].length - 1; c++) {
        const a = R[r][c],
          b = R[r][c + 1],
          d = R[r + 1][c],
          e = R[r + 1][c + 1];
        if (flip) idx.push(a, d, e, a, e, b);
        else idx.push(a, b, e, a, e, d);
      }
  };
  if ((cur = cagePart('glove-strap')) >= 0) {
    const idx = [],
      R = [],
      nc = Math.round(0.14 / LV.band),
      m = Math.max(4, Math.round(0.026 / LV.band / 4) * 4);
    const lift = G ? 0.008 : 0,
      z0 = BAND[0] + lift,
      z1 = BAND[1] + lift;
    for (let r = 0; r <= m; r++) {
      const t = r / m,
        z = lerp(z0, z1, t),
        row = [],
        edgeK = Math.pow(Math.sin(Math.PI * clamp(t)), 0.35);
      for (let j = 0; j <= nc; j++) {
        const u = j / nc,
          th = lerp(0.25, Math.PI - 0.1, u),
          ends = sstep(0, 0.15, u) * sstep(1, 0.85, u);
        const S = shirr(u * 0.14, t, seed),
          rr = wrist(th, z) + lerp(-0.004, 0.0012 + 0.0016 * edgeK + S.h * edgeK * gain, ends);
        row.push(
          gen([rr * Math.cos(th), rr * Math.sin(th), z], u * 0.13, t * (BAND[1] - BAND[0]), 0.97, 0.25, S.cav * 0.3),
        );
      }
      R.push(row);
    }
    grid(idx, R, false);
    addPart('glove-strap', idx);
  }
  if (G && (cur = cagePart('glove-cuff')) >= 0) {
    const CU = g.parts[cur].extra[1];
    const idx = [],
      R = [],
      nc = Math.round(G.C / LV.cuff),
      m = Math.round(G.run / LV.cuff);
    const prof = [
      [0.22, 1, 0, 0],
      [0.1, 0.45, 0.003, 0],
      [0.02, 0.08, 0.003, 0.001],
      [0, 0, 0.0022, 0.0024],
      [0.004, 0, 0.0007, 0.0016],
    ];
    for (let r = 0; r <= m; r++) prof.push([0.02 + (0.98 * r) / m, 0, 0, 0]);
    const nOut = prof.length;
    prof.push([1, 0, 0.006, 0], [0.65, 0, 0.014, 0]);
    prof.forEach(([t, inw, inset, dz], ri) => {
      const row = [],
        tail = ri >= nOut,
        inner = tail || inw > 0;
      for (let j = 0; j <= nc; j++) {
        const th = -Math.PI / 2 + (j / nc) * 6.2831853,
          S = G(th, t);
        let rr = S.r - inset;
        const z = S.z + dz;
        if (inw) rr = lerp(rr, wrist(th, z) - 0.003, inw);
        const c = Math.cos(th),
          s = Math.sin(th);
        const drv = Math.abs(s) > Math.abs(c) ? (s < 0 ? 30 : 31) : c > 0 ? 33 : 34;
        const wear = 0.45 * sstep(0.022, 0.004, S.d) + 0.3 * Math.max(0, -s) * sstep(0.1, 0.4, t);
        row.push(
          gen(
            [rr * c, rr * s, z],
            G.uAt(j / nc),
            S.s - dz - inw * 0.01,
            tail ? 0.5 : inner ? lerp(0.85, 0.55, inw) : 1,
            clamp(wear),
            inner ? 0 : S.cav,
            j === nc ? row[0] : -1,
            inner ? 0 : S.fold * 0.5,
            drv,
          ),
        );
      }
      R.push(row);
    });
    grid(idx, R, true);
    addPart('glove-cuff', idx);
    if ((cur = cagePart('glove-hem')) >= 0) {
      const hi = [],
        w = 0.012 / G.run;
      const hr = [
        [1 - w, -0.0015],
        [1 - w * 0.95, 0.0012],
        [1 - w * 0.8, 0.0018],
        [1 - w * 0.1, 0.0018],
        [1, 0.001],
        [1.008, -0.0015],
        [1, -0.004],
      ].map(([t, gr]) => {
        const row = [];
        for (let j = 0; j <= nc; j++) {
          const th = -Math.PI / 2 + (j / nc) * 6.2831853,
            S = G(th, clamp(t)),
            rr = S.r + gr,
            z = S.z - (t > 1 ? 0.0015 : 0);
          row.push(
            gen(
              [rr * Math.cos(th), rr * Math.sin(th), z],
              (j / nc - 0.5) * CU,
              (t - (1 - w)) * G.run,
              0.97,
              0.1,
              0,
              j === nc ? row[0] : -1,
            ),
          );
        }
        return row;
      });
      grid(hi, hr, true);
      addPart('glove-hem', hi);
    }
    if ((cur = cagePart('glove-switch')) >= 0) {
      const pt = (th, t) => {
        const S = G(th, t);
        return [S.r * Math.cos(th), S.r * Math.sin(th), S.z];
      };
      const th = 1.25,
        t = 0.6,
        ctr = pt(th, t),
        X = norm(sub(pt(th + 0.08, t), ctr));
      let Y = norm(cross(sub(pt(th, t + 0.06), ctr), X));
      if (dot(Y, [ctr[0], ctr[1], 0]) < 0) Y = mul(Y, -1);
      const Z = cross(X, Y),
        sidx = [];
      const blob = (o, h, e, nu, nv) => {
        const se = (v) => Math.sign(v) * Math.pow(Math.abs(v), 2 / e),
          B = [];
        for (let r = 0; r <= nv; r++) {
          const v = -Math.PI / 2 + Math.PI * (0.02 + (0.96 * r) / nv),
            row = [];
          for (let j = 0; j <= nu; j++) {
            const u = (j / nu) * 6.2831853,
              l = [se(Math.cos(v)) * se(Math.cos(u)), se(Math.sin(v)), se(Math.cos(v)) * se(Math.sin(u))];
            const p = [0, 1, 2].map((k) => o[k] + X[k] * l[0] * h[0] + Y[k] * l[1] * h[1] + Z[k] * l[2] * h[2]);
            row.push(gen(p, l[0] * h[0], l[2] * h[2], 1, 0, 0, j === nu ? row[0] : -1, 0, 0, ctr[2]));
          }
          B.push(row);
        }
        grid(sidx, B, true);
      };
      const k = LV.rounds > 1 ? 0.8 : 0.6;
      blob(madd(ctr, Y, -0.0005), [0.01, 0.004, 0.008], 2.6, Math.round(20 * k), Math.round(8 * k));
      blob(madd(ctr, Y, 0.0028), [0.0045, 0.0018, 0.0035], 3, 12, 4);
      addPart('glove-switch', sidx);
    }
  }
  if (opt.rigid)
    g.parts.forEach((p, k) => {
      if (!p.rigid) return;
      const map = new Map(),
        idx = [];
      for (let t = p.start; t < p.start + p.count; t++) {
        const v = g.idx[t];
        let i = map.get(v);
        if (i === undefined) {
          i = vert([cP[v * 3], cP[v * 3 + 1], cP[v * 3 + 2]], g.UV[v * 2], g.UV[v * 2 + 1], g.AO[v], 0, -1, k);
          BI.push(B_ARM, B_ARM, 0);
          BW.push(0, 0);
          H.push(0);
          DYN.push(0);
          DRV.push(0);
          CAV.push(0);
          GN[i] = v;
          map.set(v, i);
        }
        idx.push(i);
      }
      addPart(p.name, idx);
    });
  const n0 = P.length / 3,
    map = new Int32Array(n0).fill(-1),
    order = [];
  let total = 0;
  for (const p of parts) total += p.idx.length;
  const idx = new Uint32Array(total);
  let at = 0,
    nSoft = -1,
    sc = -1;
  for (const p of parts) {
    if (p.rigid && nSoft < 0) {
      nSoft = order.length;
      sc = at;
    }
    p.start = at;
    p.count = p.idx.length;
    for (const v of p.idx) {
      if (map[v] < 0) {
        map[v] = order.length;
        order.push(v);
      }
      idx[at++] = map[v];
    }
    delete p.idx;
  }
  const n = order.length;
  if (nSoft < 0) {
    nSoft = n;
    sc = total;
  }
  const re = (A, k, T = Float32Array) => {
    const o = new T(n * k);
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) o[i * k + j] = A[order[i] * k + j];
    return o;
  };
  const out = {
    n,
    nSoft,
    idx,
    parts,
    P: re(P, 3),
    N: new Float32Array(n * 3),
    UV: re(UV, 2),
    AO: re(AO, 1),
    wear: re(WEAR, 1),
    bi: re(BI, 3, Int32Array),
    bw: re(BW, 2),
    h: re(H, 1),
    s: re(S0s, 1),
    dyn: re(DYN, 1),
    drv: re(DRV, 1, Uint8Array),
    cav: re(CAV, 1),
    partOf: re(PID, 1, Uint32Array),
    soft: new Uint8Array(n).fill(1),
    level: LV,
    cage: g,
  };
  out.nHand = 0;
  for (let i = 0; i < n; i++) if (order[i] < nHand) out.nHand = i + 1;
  out.dN = new Float32Array(n * 3);
  for (let i = 0; i < out.nHand; i++) for (let k = 0; k < 3; k++) out.dN[i * 3 + k] = dN[src[order[i]] * 3 + k];
  out.weld = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const w = map[WELD[order[i]]];
    out.weld[i] = w < 0 ? i : w;
  }
  out.softIdx = idx.subarray(0, sc);
  out.weldIdx = Uint32Array.from(out.softIdx, (v) => out.weld[v]);
  let hi = 0;
  while (hi < sc && idx[hi] < out.nHand) hi += 3;
  out.handOnly = { n, nSoft: out.nHand, weld: out.weld, soft: out.soft, weldIdx: out.weldIdx.subarray(0, hi) };
  for (let i = nSoft; i < n; i++) {
    const v = GN[order[i]];
    out.soft[i] = 0;
    for (let k = 0; k < 3; k++) out.N[i * 3 + k] = cN[v * 3 + k];
  }
  const uniq = [];
  for (let i = 0; i < n; i++) if (out.weld[i] === i) uniq.push(i);
  out.uniq = Int32Array.from(uniq);
  out.N.set(out.dN);
  computeNormals(out, out.P, out.N, true);
  const ck = LV.rounds > 1 ? 0.35 : 0.2;
  for (let i = 0; i < nSoft; i++)
    out.AO[i] = clamp(lerp(1, out.AO[i], i < out.nHand ? 0.6 : 1) * (1 - ck * out.cav[i]), 0.05, 1);
  return out;
}
/*                                                                                                                                                  */
export const FAR = [
  { name: 'far', share: 0.5, at: 0.003 },
  { name: 'distant', share: 0.25, at: 0.0055 },
];
/* 
                                                                                               
                                                                                    
 */
var buildFar__w;
export function buildFar(...a) {
  return (buildFar__w ||= __L1.cached('handFar', buildFar__0, (d, p, n) => __L1.sig([d.P, p, n])))(...a);
}
function buildFar__0(d, poses, cageTris) {
  const g = d.cage,
    hidden = d.parts.some((p) => p.region === REGION.cuff);
  const cut = reduce(
    d,
    poses,
    FAR.map((f) => Math.round(cageTris * f.share)),
    {
      maxEdge: 0.028,
      weight: (p, v) =>
        hidden && v < d.nHand && d.P[v * 3 + 2] < 0.005
          ? 0.15
          : p.region === REGION.palm
            ? 0.5
            : p.region === REGION.hem || p.region === REGION.tab
              ? 0.3
              : p.region === REGION.cuff
                ? 0.6
                : p.rubber
                  ? 0.5
                  : 1.5,
    },
  );
  return cut.map(({ lists, error, owner }, li) => {
    const map = new Int32Array(d.n).fill(-1),
      own = new Int32Array(d.n).fill(-1),
      order = [],
      pid = [],
      parts = [],
      idx = new Uint32Array(lists.reduce((s, l) => s + l.length, 0));
    let at = 0;
    d.parts.forEach((p, k) => {
      if (!lists[k].length) return;
      parts.push({ ...p, start: at, count: lists[k].length });
      for (const v of lists[k]) {
        if (own[v] !== k) {
          own[v] = k;
          map[v] = order.length;
          order.push(v);
          pid.push(p.cage);
        }
        idx[at++] = map[v];
      }
    });
    const n = order.length,
      re = (A, k) => {
        const o = new A.constructor(n * k);
        for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) o[i * k + j] = A[order[i] * k + j];
        return o;
      };
    const out = {
      n,
      nSoft: n,
      idx,
      parts,
      P: re(d.P, 3),
      N: re(d.N, 3),
      UV: re(d.UV, 2),
      AO: re(d.AO, 1),
      wear: re(d.wear, 1),
      bi: re(d.bi, 3),
      bw: re(d.bw, 2),
      h: re(d.h, 1),
      s: re(d.s, 1),
      dyn: re(d.dyn, 1),
      drv: re(d.drv, 1),
      cav: re(d.cav, 1),
      partOf: Uint32Array.from(pid),
      dN: re(d.dN, 3),
      soft: new Uint8Array(n).fill(1),
      level: FAR[li],
      cage: g,
      cut: error,
    };
    out.nHand = 0;
    while (out.nHand < n && order[out.nHand] < d.nHand) out.nHand++;
    const first = new Map();
    out.weld = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const w = d.weld[order[i]];
      if (!first.has(w)) first.set(w, i);
      out.weld[i] = first.get(w);
    }
    out.softIdx = idx;
    out.weldIdx = Uint32Array.from(idx, (v) => out.weld[v]);
    let hi = 0;
    while (hi < idx.length && idx[hi] < out.nHand) hi += 3;
    out.handOnly = { n, nSoft: out.nHand, weld: out.weld, soft: out.soft, weldIdx: out.weldIdx.subarray(0, hi) };
    out.uniq = Int32Array.from(order.keys()).filter((i) => out.weld[i] === i);
    out.from = Int32Array.from(order);
    out.src = d;
    out.owner = owner;
    const acc = new Float64Array(d.n * 2);
    for (let i = 0; i < d.n; i++)
      if (d.weld[i] === i) {
        const r = owner[i];
        acc[r * 2] += d.AO[i];
        acc[r * 2 + 1]++;
      }
    for (let i = 0; i < n; i++) {
      const r = d.weld[order[i]];
      if (acc[r * 2 + 1]) out.AO[i] = lerp(out.AO[i], acc[r * 2] / acc[r * 2 + 1], 0.6);
    }
    return out;
  });
}
/*                                                                                                         */
export function farNormals(f, N) {
  const d = f.src,
    acc = new Float64Array(d.n * 3),
    out = new Float32Array(f.n * 3);
  for (let i = 0; i < d.n; i++)
    if (d.weld[i] === i) {
      const r = f.owner[i] * 3;
      acc[r] += N[i * 3];
      acc[r + 1] += N[i * 3 + 1];
      acc[r + 2] += N[i * 3 + 2];
    }
  for (let i = 0; i < f.n; i++) {
    const v = d.weld[f.from[i]] * 3,
      l = Math.hypot(acc[v], acc[v + 1], acc[v + 2]) || 1;
    const x = N[v] + acc[v] / l,
      y = N[v + 1] + acc[v + 1] / l,
      z = N[v + 2] + acc[v + 2] / l,
      m = Math.hypot(x, y, z) || 1;
    out[i * 3] = x / m;
    out[i * 3 + 1] = y / m;
    out[i * 3 + 2] = z / m;
  }
  return out;
}
/*                                                                                                                    */
export function makeDenseSkinner(d) {
  const n = d.n,
    P = new Float32Array(n * 3),
    N = Float32Array.from(d.N);
  const { bi, bw, h, s: s0, dyn, drv, uniq, weld, nHand, nSoft } = d,
    R = d.P;
  const P0 = new Float32Array(n * 3),
    B0 = new Float32Array(n * 3),
    NC = new Float32Array(nHand * 3);
  function run(cP, cN, M, D, still = false) {
    for (let q = 0; q < uniq.length; q++) {
      const i = uniq[q],
        o = i * 3,
        k = i * 3,
        u = bw[i * 2],
        v = bw[i * 2 + 1];
      if (i < nHand) {
        const a = bi[k] * 3,
          b = bi[k + 1] * 3,
          c = bi[k + 2] * 3,
          w = 1 - u - v;
        let nx = cN[a] * w + cN[b] * u + cN[c] * v,
          ny = cN[a + 1] * w + cN[b + 1] * u + cN[c + 1] * v,
          nz = cN[a + 2] * w + cN[b + 2] * u + cN[c + 2] * v;
        const il = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1),
          s = (h[i] + dyn[i] * (still ? 0.6 : D[drv[i]])) * il;
        NC[o] = nx * il;
        NC[o + 1] = ny * il;
        NC[o + 2] = nz * il;
        const x = cP[a] * w + cP[b] * u + cP[c] * v,
          y = cP[a + 1] * w + cP[b + 1] * u + cP[c + 1] * v,
          z = cP[a + 2] * w + cP[b + 2] * u + cP[c + 2] * v,
          t = s0[i] * il;
        P[o] = x + nx * s;
        P[o + 1] = y + ny * s;
        P[o + 2] = z + nz * s;
        P0[o] = x + nx * t;
        P0[o + 1] = y + ny * t;
        P0[o + 2] = z + nz * t;
      } else {
        let x = R[o],
          y = R[o + 1];
        const z = R[o + 2];
        if (dyn[i] && !still) {
          const e = 1 + (dyn[i] * D[drv[i]]) / (Math.sqrt(x * x + y * y) || 1);
          x *= e;
          y *= e;
        }
        const m = bi[k] * 12,
          m2 = bi[k + 1] * 12,
          w = 1 - u;
        for (let r = 0; r < 3; r++) {
          const A = m + r * 4,
            B = m2 + r * 4;
          P[o + r] =
            w * (M[A] * x + M[A + 1] * y + M[A + 2] * z + M[A + 3]) +
            u * (M[B] * x + M[B + 1] * y + M[B + 2] * z + M[B + 3]);
        }
        if (i >= nSoft)
          for (let r = 0; r < 3; r++) {
            const A = m + r * 4;
            N[o + r] = M[A] * d.N[o] + M[A + 1] * d.N[o + 1] + M[A + 2] * d.N[o + 2];
          }
      }
    }
  }
  const B1 = new Float32Array(n * 3);
  function finish() {
    for (let i = 0; i < n; i++) {
      const w = weld[i];
      if (w !== i) {
        P[i * 3] = P[w * 3];
        P[i * 3 + 1] = P[w * 3 + 1];
        P[i * 3 + 2] = P[w * 3 + 2];
      }
    }
    computeNormals(d, P, B1);
    computeNormals(d.handOnly, P0, B0);
    for (let i = 0; i < nHand; i++) {
      const o = i * 3,
        w = weld[i] * 3;
      const k = 1 - sstep(0.005, 0.009, Math.hypot(P[w] - P0[w], P[w + 1] - P0[w + 1], P[w + 2] - P0[w + 2]));
      const x = B1[o] + k * (NC[w] - B0[o]),
        y = B1[o + 1] + k * (NC[w + 1] - B0[o + 1]),
        z = B1[o + 2] + k * (NC[w + 2] - B0[o + 2]);
      const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      N[o] = x * l;
      N[o + 1] = y * l;
      N[o + 2] = z * l;
    }
    N.set(B1.subarray(nHand * 3, nSoft * 3), nHand * 3);
  }
  return { P, N, run, finish };
}
/*                                                            */
function triDist(px, py, pz, P, a, b, c) {
  const ax = P[a],
    ay = P[a + 1],
    az = P[a + 2];
  const ux = P[b] - ax,
    uy = P[b + 1] - ay,
    uz = P[b + 2] - az,
    vx = P[c] - ax,
    vy = P[c + 1] - ay,
    vz = P[c + 2] - az;
  const wx = px - ax,
    wy = py - ay,
    wz = pz - az;
  const uu = ux * ux + uy * uy + uz * uz,
    uv = ux * vx + uy * vy + uz * vz,
    vv = vx * vx + vy * vy + vz * vz,
    wu = wx * ux + wy * uy + wz * uz,
    wv = wx * vx + wy * vy + wz * vz;
  const den = uu * vv - uv * uv;
  let s = 0,
    t = 0;
  if (den > 1e-24) {
    s = (wu * vv - wv * uv) / den;
    t = (wv * uu - wu * uv) / den;
  }
  if (den <= 1e-24 || s < 0 || t < 0 || s + t > 1) {
    let best = Infinity;
    const s1 = clamp(wu / (uu || 1)),
      t2 = clamp(wv / (vv || 1));
    const ex = vx - ux,
      ey = vy - uy,
      ez = vz - uz,
      ee = ex * ex + ey * ey + ez * ez,
      r = clamp(((wx - ux) * ex + (wy - uy) * ey + (wz - uz) * ez) / (ee || 1));
    for (const [S, T] of [
      [s1, 0],
      [0, t2],
      [1 - r, r],
    ]) {
      const dx = wx - ux * S - vx * T,
        dy = wy - uy * S - vy * T,
        dz = wz - uz * S - vz * T,
        d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    return best;
  }
  const dx = wx - ux * s - vx * t,
    dy = wy - uy * s - vy * t,
    dz = wz - uz * s - vz * t;
  return dx * dx + dy * dy + dz * dz;
}
/*                                                                                                    */
var departure__w;
export function departure(...a) {
  return (departure__w ||= __L1.cached('departure', departure__0))(...a);
}
function departure__0(A, IA, B, IB, samples = 1200) {
  const cell = 0.005,
    hk = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512),
    ci = (v) => Math.floor(v / cell);
  const one = (S, IS, T, IT) => {
    const grid = new Map();
    for (let t = 0; t < IT.length; t += 3) {
      const a = IT[t] * 3,
        b = IT[t + 1] * 3,
        c = IT[t + 2] * 3;
      const x0 = ci(Math.min(T[a], T[b], T[c])),
        x1 = ci(Math.max(T[a], T[b], T[c])),
        y0 = ci(Math.min(T[a + 1], T[b + 1], T[c + 1])),
        y1 = ci(Math.max(T[a + 1], T[b + 1], T[c + 1])),
        z0 = ci(Math.min(T[a + 2], T[b + 2], T[c + 2])),
        z1 = ci(Math.max(T[a + 2], T[b + 2], T[c + 2]));
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++)
          for (let z = z0; z <= z1; z++) {
            const k = hk(x, y, z);
            let L = grid.get(k);
            if (!L) grid.set(k, (L = []));
            L.push(t);
          }
    }
    const nt = IS.length / 3,
      st = Math.max(1, Math.floor(nt / samples)),
      ds = [];
    for (let q = 0; q < nt; q += st) {
      const a = IS[q * 3] * 3,
        b = IS[q * 3 + 1] * 3,
        c = IS[q * 3 + 2] * 3;
      const x = (S[a] + S[b] + S[c]) / 3,
        y = (S[a + 1] + S[b + 1] + S[c + 1]) / 3,
        z = (S[a + 2] + S[b + 2] + S[c + 2]) / 3,
        cx = ci(x),
        cy = ci(y),
        cz = ci(z);
      let best = 0.02 ** 2;
      for (let r = 0; r <= 4; r++) {
        for (let i = -r; i <= r; i++)
          for (let j = -r; j <= r; j++)
            for (let k = -r; k <= r; k++) {
              if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== r) continue;
              const L = grid.get(hk(cx + i, cy + j, cz + k));
              if (!L) continue;
              for (const t of L) {
                const d = triDist(x, y, z, T, IT[t] * 3, IT[t + 1] * 3, IT[t + 2] * 3);
                if (d < best) best = d;
              }
            }
        if (best <= (r * cell) ** 2) break;
      }
      ds.push(Math.sqrt(best));
    }
    ds.sort((p, q) => p - q);
    return ds[Math.floor(ds.length * 0.98)] || 0;
  };
  return Math.max(one(A, IA, B, IB), one(B, IB, A, IA));
}
