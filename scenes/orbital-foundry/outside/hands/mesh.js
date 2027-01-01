import * as __L1 from '../../lib/l1snap.js';

import {
  D2R,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  mix,
  lerp,
  clamp,
  sstep,
  gauss,
  perp,
  noise1,
  noise2,
  rng,
  ap,
  apT,
  ID3,
  tr,
} from './math.js';
import { creaseAt } from './creases.js';
import { cuffForm, patA } from './cuff.js';
import { digitPad, palmPad, circOf, SPLIT_F, SPLIT_T } from './pads.js';
import { ALL, FINGERS, THUMB, S0, DS, NS, controls } from './rig.js';
import {
  makeField,
  meshField,
  adjacency,
  relax,
  grad,
  palmPoint,
  palmD,
  midY,
  kZ,
  BAND,
  splitMesh,
  surfPoint,
  bodyUV,
} from './field.js';
export { palmPoint };
export const BIND = controls({
  thumb: [28, 38, 40, 16, 20, 0],
  f: [
    [2, 34, 45, 28],
    [0, 36, 47, 29],
    [-1, 38, 48, 30],
    [-2, 40, 48, 30],
  ],
  cup: 0.3,
});

export const B_HAND = 0,
  B_ARM = 1,
  B_MID = 2,
  B_CUP = 3,
  B_DIG = 7;

export const B_WR = B_DIG + 5 * NS,
  NWR = 9;
export const NB = B_WR + NWR;

export const ND = 40;
export const REGION = {
  digit: 0,
  back: 8,
  palm: 9,
  cuff: 10,
  strap: 11,
  metal: 12,
  dark: 13,
  web: 14,
  tab: 15,
  accent: 16,
  lining: 17,
  hem: 18,
};
const se = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), 2 / e);

class Geo {
  constructor() {
    this.P = [];
    this.N = [];
    this.UV = [];
    this.AO = [];
    this.E = [];
    this.bi = [];
    this.bw = [];
    this.fd = [];
    this.parts = [];
    this.weld = [];
    this.soft = [];
  }
  get n() {
    return this.P.length / 3;
  }
  part(name, region, extra = [0, 0, 0, 0], o = {}) {
    const p = { name, region, extra, idx: [], ...o };
    this.parts.push(p);
    return (this.cur = p);
  }
  v(p, uv, inf, ao = 1, fold = null, n = null, e = 1) {
    const i = this.n;
    this.P.push(p[0], p[1], p[2]);
    this.UV.push(uv[0], uv[1]);
    this.AO.push(ao);
    this.E.push(e);
    const L = inf
      .filter((q) => q[1] > 1e-4)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const tot = L.reduce((s, q) => s + q[1], 0) || 1;
    for (let j = 0; j < 4; j++) {
      this.bi.push(L[j] ? L[j][0] : 0);
      this.bw.push(L[j] ? L[j][1] / tot : 0);
    }
    const f = fold || [0, 0, 0, 0];
    this.fd.push(f[0], f[1], f[2], f[3]);
    if (n) {
      this.N.push(n[0], n[1], n[2]);
      this.soft.push(0);
    } else {
      this.N.push(0, 0, 0);
      this.soft.push(1);
    }
    this.weld.push(i);
    return i;
  }
  tri(a, b, c) {
    this.cur.idx.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.cur.idx.push(a, b, c, a, c, d);
  }
  grid(G, flip = false, closed = false) {
    const R = G.length,
      C = G[0].length;
    for (let r = 0; r < R - 1; r++)
      for (let c = 0; c < (closed ? C : C - 1); c++) {
        const c1 = (c + 1) % C,
          a = G[r][c],
          b = G[r][c1],
          d = G[r + 1][c],
          e = G[r + 1][c1];
        if (flip) this.quad(a, d, e, b);
        else this.quad(a, b, e, d);
      }
  }
  pos(i) {
    return [this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2]];
  }
}
export const LODS = [
  { h: 0.0034, cring: 64, cstep: 0.0036, mring: 40, detail: 2, sm: 8 },
  { h: 0.0061, cring: 36, cstep: 0.0058, mring: 20, detail: 1, sm: 3 },
  { h: 0.0088, cring: 18, cstep: 0.014, mring: 10, detail: 0.5, sm: 2 },
  { h: 0.012, cring: 10, cstep: 0.03, mring: 8, detail: 0, sm: 1 },
];
var buildGeo__w;
export function buildGeo(...a) {
  return (buildGeo__w ||= __L1.cached('handGeo', buildGeo__0, (o) => JSON.stringify(o)))(...a);
}
function buildGeo__0(opt = {}) {
  const Q = LODS[clamp(opt.lod ?? 1, 0, LODS.length - 1)];
  const G = new Geo();
  const cuffLen = opt.cuff ?? 0.12,
    cuffR = opt.cuffRadius ?? 0.072;
  const F = makeField(opt),
    frames = F.frames;
  const inModel = (k, p) => apT(frames[k].R, sub(p, frames[k].o));
  const zH = 0.036,
    zA = -Math.min(0.068, cuffLen * 0.8);
  G.bend = { zH, zA };
  const wristInf = (z) => {
    const f = clamp((zH - z) / (zH - zA)) * (NWR - 1),
      i = Math.min(NWR - 2, Math.floor(f)),
      t = f - i;
    return [
      [B_WR + i, 1 - t],
      [B_WR + i + 1, t],
    ];
  };
  const spineInf = (k, s, w = 1, one = false) => {
    const f = clamp((s - S0) / DS, 0, NS - 1.001),
      n = Math.floor(f),
      t = f - n;
    if (one || Q.detail < 1) return [[B_DIG + k * NS + Math.round(f), w]];
    return t < 0.08
      ? [[B_DIG + k * NS + n, w]]
      : t > 0.92
        ? [[B_DIG + k * NS + n + 1, w]]
        : [
            [B_DIG + k * NS + n, w * (1 - t)],
            [B_DIG + k * NS + n + 1, w * t],
          ];
  };
  let M = meshField(F.f, F.lo, F.hi, Q.h);
  const n0 = M.P.length / 3,
    A = adjacency(n0, M.I);
  relax(M, A, F.f, Q.h, Q.detail > 1 ? 5 : 3);
  const cuts = [0, 1, 2].map((i) => {
    const a = frames[i + 1],
      b = frames[i + 2];
    const o = mix(a.o, b.o, 0.5),
      dir = norm(add(a.R[2], b.R[2]));
    return { o, dir, n: norm([dir[2], 0, -dir[0]]) };
  });
  const lateral = (p, sharp) => {
    let u = 0;
    for (let i = 0; i < 3; i++) {
      const c = cuts[i],
        d = sub(p, c.o),
        along = dot(d, c.dir);
      const sd = along > 0 ? dot(d, c.n) : d[0];
      const wdt = sharp || lerp(0.014, 0.004, sstep(-0.02, 0.03, along));
      u += sstep(wdt, -wdt, sd);
    }
    return u;
  };
  const alongF = (p, u) => {
    const i0 = Math.min(2, Math.floor(u)),
      t = u - i0;
    return mix(inModel(i0 + 1, p), inModel(i0 + 2, p), t);
  };
  const thumbOwn = (p) => {
    const l = inModel(0, p),
      dt = F.D[0].f(...p);
    return Math.min(l[2] - SPLIT_T, 0.012 - dt, Math.min(palmD(...p), F.D[1].f(...p)) - dt + 0.002);
  };
  const fingerOwn = (p) => (p[2] < 0.06 ? p[2] - 0.12 : alongF(p, lateral(p, 0.004))[2] - SPLIT_F);
  const topOwn = (p) => p[1] - midY(p[0], p[2]);
  const TW = new Float32Array(n0),
    LAT = new Float32Array(n0),
    FOL = new Float32Array(n0),
    AO = new Float32Array(n0),
    NX = new Float32Array(n0),
    NY = new Float32Array(n0),
    NZ = new Float32Array(n0);
  const smooth = (W, iters, fixed) => {
    const T = new Float32Array(n0);
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < n0; i++) {
        if (fixed && fixed[i]) {
          T[i] = W[i];
          continue;
        }
        let s = 0;
        const a = A.start[i],
          b = A.start[i + 1];
        for (let e = a; e < b; e++) s += W[A.nb[e]];
        T[i] = W[i] * 0.5 + (0.5 * s) / (b - a || 1);
      }
      W.set(T);
    }
  };
  const fixedT = new Uint8Array(n0);
  for (let i = 0; i < n0; i++) {
    const p = [M.P[i * 3], M.P[i * 3 + 1], M.P[i * 3 + 2]];
    LAT[i] = lateral(p);
    const l = alongF(p, LAT[i]);
    const under = sstep(0.006, -0.012, l[1]);
    FOL[i] = p[2] < 0.04 ? 0 : sstep(lerp(-0.036, -0.03, under), lerp(0.014, 0.016, under), l[2]);
    const td = F.thumbD(...p),
      pd = palmD(...p),
      ts = inModel(0, p)[2],
      dt = F.D[0].f(...p);
    const fd = F.D[1].f(...p),
      od = Math.min(pd, fd);
    const own = sstep(-0.016, 0.01, od - td) * sstep(0.03, 0.012, td);
    let w = own * sstep(-0.012, 0.03, ts);
    w = Math.max(w, sstep(0.036, 0.05, ts) * sstep(0.01, 0.003, dt));
    TW[i] = w;
    if ((ts > 0.054 && dt < 0.004) || td > 0.035) fixedT[i] = 1;
    const N = grad(F.f, p[0], p[1], p[2], 0.001);
    NX[i] = N[0];
    NY[i] = N[1];
    NZ[i] = N[2];
    let occ = 0;
    for (const [r, k] of [
      [0.006, 0.5],
      [0.014, 0.35],
      [0.026, 0.25],
    ])
      occ += k * clamp((r - F.f(p[0] + N[0] * r, p[1] + N[1] * r, p[2] + N[2] * r)) / r);
    AO[i] = (1 - 0.4 * clamp(occ)) * lerp(0.6, 1, sstep(-0.004, 0.02, p[2]));
  }
  smooth(TW, Q.sm * 5, fixedT);
  smooth(FOL, Q.sm);
  smooth(AO, 2);
  let attrs = [TW, LAT, FOL, AO, NX, NY, NZ].map((a) => Array.from(a));
  const pt = (i) => [M.P[i * 3], M.P[i * 3 + 1], M.P[i * 3 + 2]];
  const borders = [
    thumbOwn,
    (p) => (thumbOwn(p) > 0.01 ? -1 : fingerOwn(p)),
    (p) => (thumbOwn(p) > 0.01 || fingerOwn(p) > 0.01 ? -1 : topOwn(p)),
  ];
  if (Q.detail >= 1)
    for (const fn of borders) {
      const cnt = M.P.length / 3,
        val = new Float64Array(cnt);
      for (let i = 0; i < cnt; i++) {
        val[i] = fn(pt(i));
        if (Math.abs(val[i]) < 1e-7) val[i] = 1e-7;
      }
      const S = splitMesh(M, val);
      for (const a of attrs) for (const [i, j, t] of S.src) a.push(a[i] + (a[j] - a[i]) * t);
      M = S;
    }
  const [tw, lat, fol, ao, nx, ny, nz] = attrs,
    n = M.P.length / 3;
  const infAt = (p, i) => {
    const w0 = tw[i];
    let out = [];
    if (w0 < 0.99) {
      if (p[2] < zH) out = wristInf(p[2]);
      else {
        const u = lat[i],
          i0 = Math.min(2, Math.floor(u)),
          t = u - i0,
          f = fol[i],
          cupw = sstep(0.03, 0.075, p[2]);
        let rest = 0;
        for (const [j, w] of [
          [i0, 1 - t],
          [i0 + 1, t],
        ]) {
          if (w < 0.01) continue;
          const s = Math.min(inModel(j + 1, p)[2], F.D[j + 1].sCap);
          if (f > 0.01) out.push(...spineInf(j + 1, s, w * f, w < 0.97 || f < 0.97 || w0 > 0.01));
          if (f < 0.99) {
            out.push([B_CUP + j, w * (1 - f) * cupw]);
            rest += w * (1 - f) * (1 - cupw);
          }
        }
        if (rest > 0) out.push([B_HAND, rest]);
      }
    }
    if (w0 > 0.01) {
      const s = clamp(inModel(0, p)[2], 0, F.D[0].sCap);
      out = [...out.map(([b, w]) => [b, w * (1 - w0)]), ...spineInf(0, s, w0, w0 < 0.97)];
    }
    return out;
  };
  const foldAt = (k, s, cy, ph, fab, cx = 0) => {
    const d = ALL[k];
    let q = k === 0 ? 1 : 0,
      best = 1;
    for (let m = k === 0 ? 1 : 0; m < 3; m++) {
      const dd = Math.abs(s - d.J[m]);
      if (dd < best) {
        best = dd;
        q = m;
      }
    }
    const dj = s - d.J[q];
    const env = gauss(dj, q === 0 ? 0.018 : 0.013);
    const h1 = noise1(k * 3.7 + q * 1.3, 5),
      h2 = noise1(k * 1.9 + q * 2.9, 8);
    const wave =
      gauss(dj + 0.004 + 0.003 * h1, 0.0045) -
      0.6 * gauss(dj, 0.003) +
      (0.4 + 0.4 * h2) * gauss(dj - 0.009 - 0.004 * h2, 0.004);
    const part = sstep(0.25, 0.6, noise1(cx * 1.5 + ph, k * 7 + q));
    const inner = sstep(0.3, -0.6, cy),
      outer = sstep(-0.1, 0.7, cy);
    const gather =
      env *
      (inner * (0.0012 * wave - 0.003 * sstep(0, -0.8, cy)) + (1 - inner) * (1 - outer) * 0.0008 * wave * part) *
      (k > 0 && q === 0 ? 0.5 : 1);
    const slack = env * outer * 0.0009 * wave * fab * (0.3 + 0.7 * part);
    return [k * 3 + q, gather, 15 + k * 3 + q, slack];
  };
  const digU = (k, l) => (Math.atan2(l[0], l[1]) / (2 * Math.PI)) * circOf(k);
  const V = [];
  for (let i = 0; i < n; i++) {
    const p = pt(i);
    let fd = null;
    if (Q.detail >= 1 && Q.detail < 2 && tw[i] < 0.5) {
      const j = clamp(Math.round(lat[i]), 0, 3),
        l = alongF(p, lat[i]),
        cy = l[1] / (Math.hypot(l[0], l[1]) || 1),
        d = ALL[j + 1];
      if (l[2] > 0.02) {
        const q = l[2] < (d.J[1] + d.J[2]) / 2 ? 1 : 2,
          e = gauss(l[2] - d.J[q], 0.012);
        fd = [
          (j + 1) * 3 + q,
          -0.0025 * e * sstep(0, -0.8, cy) +
            (q === 1 ? 0.0006 : 0.0004) * gauss(l[2] - d.J[q], 0.012) * sstep(0.3, 0.9, cy),
          0,
          0,
        ];
      } else {
        const e = gauss(l[2] + 0.002, 0.016) * (1 - sstep(0.1, 0.5, tw[i]));
        fd = [(j + 1) * 3, (l[1] > 0 ? 0.001 : -0.0015) * e * Math.abs(cy), 0, 0];
      }
    } else if (Q.detail > 1) {
      const j = clamp(Math.round(lat[i]), 0, 3);
      if (tw[i] > 0.5) {
        const l = inModel(0, p),
          cy = l[1] / (Math.hypot(l[0], l[1]) || 1);
        fd = foldAt(
          0,
          l[2],
          cy,
          7.7,
          1 - sstep(-0.002, 0.003, digitPad(0, digU(0, l), l[2])),
          l[0] / (Math.hypot(l[0], l[1]) || 1),
        );
        const g = sstep(0.5, 0.95, tw[i]);
        fd[1] *= g;
        fd[3] *= g;
      } else {
        const l = alongF(p, lat[i]),
          cy = l[1] / (Math.hypot(l[0], l[1]) || 1);
        if (l[2] > 0.024) {
          fd = foldAt(
            j + 1,
            l[2],
            cy,
            j * 3.1,
            1 - sstep(-0.002, 0.003, digitPad(j + 1, digU(j + 1, l), l[2])),
            l[0] / (Math.hypot(l[0], l[1]) || 1),
          );
          const g = sstep(0.024, 0.032, l[2]);
          fd[1] *= g;
          fd[3] *= g;
        } else {
          const kz = kZ(p[0]),
            side = clamp((p[1] - midY(p[0], p[2])) / 0.014, -1, 1);
          const dz = p[2] - kz + 0.004 * (noise1(p[0] * 40, 3) - 0.5);
          const wave =
            (gauss(dz + 0.004, 0.005) - 0.6 * gauss(dz + 0.012, 0.004) + 0.5 * gauss(dz + 0.02, 0.005)) *
            sstep(0.3, 0.6, noise1(p[0] * 30, 11));
          const env = gauss(p[2] - (kz - 0.006), 0.016) * (1 - sstep(0.012, 0.024, l[2])),
            wenv = gauss(p[2] + 0.012, 0.02);
          const keep = (1 - sstep(0.1, 0.5, tw[i])) * Math.abs(side);
          const wz = p[2] + 0.006 * (noise1(p[0] * 25, 13) - 0.5),
            ww = (gauss(wz + 0.006, 0.007) - 0.5 * gauss(wz + 0.016, 0.005)) * sstep(0.3, 0.6, noise1(p[0] * 20, 17));
          fd =
            side < 0
              ? [(j + 1) * 3, (env * 0.001 * wave - env * 0.0012) * keep, 30, wenv * 0.002 * ww * keep]
              : [15 + (j + 1) * 3, env * 0.0008 * wave * keep, 31, wenv * 0.002 * ww * keep];
        }
      }
    }
    V.push({ p, inf: infAt(p, i), fd, n: norm([nx[i], ny[i], nz[i]]) });
  }
  const parts = {};
  for (let k = 0; k < 5; k++) {
    const d = ALL[k];
    parts[k] = G.part('glove-' + d.name, REGION.digit + k, [d.J[1], d.J[2], d.len, circOf(k)]);
  }
  parts[REGION.back] = G.part('glove-back', REGION.back);
  parts[REGION.palm] = G.part('glove-palm', REGION.palm);
  const first = new Int32Array(n).fill(-1),
    maps = {};
  const emit = (reg, i, u, v, alt) => {
    const m = (maps[reg] ||= new Map()),
      key = i * 2 + (alt ? 1 : 0);
    let vid = m.get(key);
    if (vid !== undefined) return vid;
    vid = G.v(V[i].p, [u, v], V[i].inf, ao[i], V[i].fd);
    G.N[vid * 3] = V[i].n[0];
    G.N[vid * 3 + 1] = V[i].n[1];
    G.N[vid * 3 + 2] = V[i].n[2];
    G.soft[vid] = 2;
    if (first[i] >= 0) G.weld[vid] = first[i];
    else first[i] = vid;
    m.set(key, vid);
    return vid;
  };
  const I = M.I;
  for (let t = 0; t < I.length; t += 3) {
    const tri = [I[t], I[t + 1], I[t + 2]];
    const cen = mul(add(add(V[tri[0]].p, V[tri[1]].p), V[tri[2]].p), 1 / 3);
    let reg;
    if (thumbOwn(cen) > 0) reg = 0;
    else if (fingerOwn(cen) > 0) reg = 1 + clamp(Math.round(lateral(cen, 0.004)), 0, 3);
    else reg = topOwn(cen) > 0 ? REGION.back : REGION.palm;
    G.cur = parts[reg];
    if (reg < 5) {
      const C = circOf(reg),
        L = tri.map((i) => inModel(reg, V[i].p));
      const us = L.map((l) => digU(reg, l)),
        wrap = Math.max(...us) - Math.min(...us) > C / 2;
      G.tri(
        ...tri.map((i, m) => (wrap && us[m] < 0 ? emit(reg, i, us[m] + C, L[m][2], 1) : emit(reg, i, us[m], L[m][2]))),
      );
    } else G.tri(...tri.map((i) => emit(reg, i, ...bodyUV(...V[i].p))));
  }
  if (Q.detail >= 0.5 && opt.gauntlet === false) {
    G.part('glove-strap', REGION.strap);
    const nc = Q.cring,
      m = Q.detail > 1 ? 16 : Q.detail >= 1 ? 6 : 2,
      grid = [];
    const [z0, z1] = BAND;
    for (let r = 0; r <= m; r++) {
      const t = r / m,
        z = lerp(z0, z1, t),
        row = [];
      const edge = Math.pow(Math.sin(Math.PI * clamp(t)), 0.4);
      const rows = Q.detail > 1 ? -0.0006 * Math.cos(t * 8 * Math.PI) * edge : 0;
      const lift = (Q.detail > 1 ? lerp(-0.0015, 0.0028, edge) : lerp(0.0003, 0.0034, edge)) + rows;
      for (let j = 0; j <= nc; j++) {
        const u = j / nc,
          th = lerp(-0.1, Math.PI + 0.7, u);
        const p = surfPoint(F.bodyD, th, z),
          dir = norm([p[0], p[1], 0]);
        const ends = sstep(0, 0.2, u) * sstep(1, 0.8, u);
        row.push(
          G.v(
            madd(p, dir, lerp(-0.004, lift, ends)),
            [u * 0.18, t * (z1 - z0)],
            wristInf(z),
            lerp(0.75, 0.95, sstep(0.004, 0.016, z)),
          ),
        );
      }
      grid.push(row);
    }
    G.grid(grid, false);
  }
  const form = cuffForm({
    len: cuffLen,
    radius: cuffR,
    ring: !(opt.disconnect === false || opt.disconnect === 'collar'),
  });
  const cuffL = form.L;
  const cuffR0 = form.rOf,
    zOf = form.zOf;
  const CU = form.C;
  const angOf = patA;
  const soft = Q.detail > 1 ? 1.15 : Q.detail >= 1 ? 1.5 : 2.2;
  const depth = Q.detail > 1 ? 0.0036 : Q.detail >= 1 ? 0.0032 : 0.0016;
  const envOf = (t) => sstep(0.2, 0.36, t) * (1 - sstep(0.88, 1, t));
  const creaseOf = (th, t) => {
    const v = form.vAt(th, t);
    return creaseAt(angOf(th), v, cuffL, soft) * envOf(v / cuffL);
  };
  const cuffPoint = (th, t, grow = 0) => {
    const c = Math.cos(th),
      s = Math.sin(th);
    const r = Math.max(
      form.wrist(th, zOf(th, t)) + 0.003 + Math.min(grow, 0),
      cuffR0(th, t) + depth * creaseOf(th, t) + grow,
    );
    return [r * c, r * s, zOf(th, t)];
  };
  const cuffInf = (th, t) => wristInf(zOf(th, t));
  const cuffFold = (th, t) => {
    const h = creaseOf(th, t),
      c = Math.cos(th),
      s = Math.sin(th),
      k = 0.0025;
    return [s < 0 ? 30 : 31, h * k * Math.abs(s), c > 0 ? 33 : 34, h * k * Math.abs(c)];
  };
  if (opt.gauntlet !== false) {
    G.part('glove-cuff', REGION.cuff, [cuffL, CU, Q.detail > 1 ? 0.6 : Q.detail >= 1 ? 1 : 1.2, 0]);
    const n = Q.cring,
      m = Math.max(5, Math.round((cuffLen + 0.024) / Q.cstep));
    const grid = [];
    const lip =
      Q.detail > 1
        ? [
            [0.3, 0, 0, 1, 0.45],
            [0.16, -0.004, 0, 0.3, 0.55],
            [0.03, -0.0035, 0, 0.05, 0.7],
            [0, -0.0028, 0.001, 0, 0.85],
            [0, -0.0014, 0.0018, 0, 0.88],
            [0.004, -0.0003, 0.001, 0, 0.95],
          ]
        : Q.detail >= 1
          ? [
              [0.22, 0, 0, 1, 0.5],
              [0.08, -0.0035, 0, 0.35, 0.7],
              [0, -0.0026, 0.0016, 0, 0.95],
              [0.004, -0.0007, 0.0016, 0, 0.93],
            ]
          : [
              [0.06, 0, 0, 1, 0.6],
              [0, -0.002, 0.001, 0, 0.85],
            ];
    const rows = [...lip];
    const t0 = 0.02;
    for (let r = 0; r <= m; r++) rows.push([lerp(t0, 1, r / m), 0, 0, 0, 1]);
    if (Q.detail >= 1) rows.push([1.0, -0.006, 0, 0, 0.35], [0.6, -0.014, 0, 0, 0.35]);
    else rows.push([0.98, -0.007, 0, 0, 0.35], [0.6, -0.014, 0, 0, 0.35]);
    rows.forEach(([t, g, dz, inw, ao], ri) => {
      const row = [],
        inside = g < -0.005 || inw > 0;
      for (let j = 0; j <= n; j++) {
        const th = -Math.PI / 2 + (j / n) * 2 * Math.PI;
        const hem =
          Q.detail >= 1 && !inside && ri >= lip.length
            ? 0.0012 * gauss(t * (form.over(th) + cuffLen) - 0.006, 0.005)
            : 0;
        let p = cuffPoint(th, t, g + hem);
        if (inw > 0) {
          const r = lerp(Math.hypot(p[0], p[1]), form.wrist(th, p[2]) - 0.003, inw);
          p = [r * Math.cos(th), r * Math.sin(th), p[2]];
        }
        p[2] += dz;
        const cr = inside ? 0 : creaseOf(th, t);
        const occ = ao * (1 - 0.45 * clamp(-cr)) * (ri >= lip.length ? lerp(0.92, 1, sstep(0, 0.1, t)) : 1);
        const id = G.v(
          p,
          [form.uAt(j / n), form.vAt(th, t) - dz - inw * 0.01],
          cuffInf(th, t),
          occ,
          Q.detail < 1 || inside ? null : cuffFold(th, t),
        );
        if (j === n) G.weld[id] = row[0];
        row.push(id);
      }
      grid.push(row);
    });
    G.grid(grid, true);
    if (Q.detail >= 1) {
      G.part('glove-hem', REGION.hem, [0.012, 0, 0, 0]);
      const w = 0.012 / (cuffLen + 0.024),
        hr =
          Q.detail > 1
            ? [
                [1 - w, -0.0015],
                [1 - w * 0.96, 0.0012],
                [1 - w * 0.85, 0.0018],
                [1 - w * 0.1, 0.0018],
                [1, 0.001],
                [1.008, -0.0015],
                [1, -0.004],
              ]
            : [
                [1 - w, -0.0015],
                [1 - w * 0.92, 0.0018],
                [1 - w * 0.1, 0.0018],
                [1.006, 0],
                [1, -0.004],
              ];
      const hg = hr.map(([t, g]) => {
        const row = [];
        for (let j = 0; j <= n; j++) {
          const th = -Math.PI / 2 + (j / n) * 2 * Math.PI,
            p = cuffPoint(th, clamp(t), g);
          if (t > 1) p[2] -= 0.0015;
          const id = G.v(
            p,
            [(j / n - 0.5) * 2 * Math.PI * cuffR, ((t - (1 - w)) / w) * 0.012],
            cuffInf(th, clamp(t)),
            0.95,
          );
          if (j === n) G.weld[id] = row[0];
          row.push(id);
        }
        return row;
      });
      G.grid(hg, true);
    }
  }
  const lathe = (profile, n, o = {}) => {
    const grid = [];
    for (let i = 0; i < profile.length; i++) {
      const [r, z] = profile[i];
      const a = profile[Math.max(0, i - 1)],
        b = profile[Math.min(profile.length - 1, i + 1)];
      let nr = b[1] - a[1],
        nz = -(b[0] - a[0]);
      const l = Math.hypot(nr, nz) || 1;
      nr /= l;
      nz /= l;
      const row = [];
      for (let j = 0; j <= n; j++) {
        const th = (j / n) * 2 * Math.PI,
          c = Math.cos(th),
          s = Math.sin(th);
        const rr = r + (o.knurl && o.knurl(i) ? o.knurl(i) * (j % 2 ? 1 : -1) : 0);
        row.push(G.v([rr * c, rr * s, z], [(j / n) * 0.4, z], [[B_ARM, 1]], o.ao ?? 1, null, [nr * c, nr * s, nz]));
      }
      grid.push(row);
    }
    G.grid(grid, false);
  };
  const box = (c, X, Y, Z, h, inf, bev = 0.0015) => {
    const faces = [
      [X, Y, Z, 0, 1, 2],
      [mul(X, -1), Z, Y, 0, 2, 1],
      [Y, Z, X, 1, 2, 0],
      [mul(Y, -1), X, Z, 1, 0, 2],
      [Z, X, Y, 2, 0, 1],
      [mul(Z, -1), Y, X, 2, 1, 0],
    ];
    for (const [N, U, V, a, b, d] of faces) {
      const o = madd(c, N, h[a]);
      const ids = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([i, j]) => G.v(madd(madd(o, U, i * h[b]), V, j * h[d]), [i * h[b], j * h[d]], inf, 1, null, N));
      G.quad(...ids);
    }
  };
  const blob = (c, X, Y, Z, h, inf, e = 2.5, nu = 16, nv = 8) => {
    const grid = [];
    for (let r = 0; r <= nv; r++) {
      const v = -Math.PI / 2 + Math.PI * (0.02 + (0.96 * r) / nv),
        row = [];
      for (let j = 0; j <= nu; j++) {
        const u = (j / nu) * 2 * Math.PI;
        const l = [
          se(Math.cos(v), e) * se(Math.cos(u), e),
          se(Math.sin(v), e),
          se(Math.cos(v), e) * se(Math.sin(u), e),
        ];
        const p = [0, 1, 2].map((m) => c[m] + X[m] * l[0] * h[0] + Y[m] * l[1] * h[1] + Z[m] * l[2] * h[2]);
        const id = G.v(p, [l[0] * h[0], l[2] * h[2]], inf);
        if (j === nu) G.weld[id] = row[0];
        row.push(id);
      }
      grid.push(row);
    }
    G.grid(grid, true);
  };
  if (opt.disconnect === 'collar') {
    const zc = -cuffLen - 0.009,
      r0 = cuffR + 0.0015,
      n = Q.mring;
    G.part('ring-body', REGION.metal, [0, 0, 0, 0], { rigid: true });
    lathe(
      [
        [r0 - 0.016, zc - 0.01],
        [r0 - 0.001, zc - 0.01],
      ],
      n,
    );
    lathe(
      [
        [r0 - 0.001, zc - 0.01],
        [r0 + 0.001, zc - 0.008],
        [r0 + 0.001, zc - 0.004],
        [r0 - 0.001, zc - 0.003],
      ],
      n,
    );
    lathe(
      [
        [r0 - 0.001, zc + 0.003],
        [r0 + 0.001, zc + 0.004],
        [r0 + 0.001, zc + 0.008],
        [r0 - 0.001, zc + 0.01],
      ],
      n,
    );
    lathe(
      [
        [r0 - 0.001, zc + 0.01],
        [r0 - 0.014, zc + 0.01],
      ],
      n,
    );
    if (Q.detail >= 1)
      for (const th of [0.2, 2.9]) {
        const X = [Math.cos(th), Math.sin(th), 0],
          Y = [-X[1], X[0], 0];
        box([X[0] * (r0 + 0.0015), X[1] * (r0 + 0.0015), zc], X, Y, [0, 0, 1], [0.002, 0.007, 0.0045], [[B_ARM, 1]]);
      }
    G.part('ring-band', REGION.accent, [0, 0, 0, 0], { rigid: true });
    lathe(
      [
        [r0 - 0.001, zc - 0.0035],
        [r0 + 0.0005, zc - 0.0025],
        [r0 + 0.0005, zc + 0.0025],
        [r0 - 0.001, zc + 0.0035],
      ],
      n,
    );
  } else if (opt.disconnect !== false) {
    const zc = -Math.min(0.07, cuffLen - 0.03),
      r0 = Math.min(0.05, cuffR - 0.022);
    G.part('ring-body', REGION.metal, [0, 0, 0, 0], { rigid: true });
    const n = Q.mring;
    const seg = (pts, o) => lathe(pts, n, o);
    seg([
      [r0 - 0.006, zc - 0.03],
      [r0 + 0.004, zc - 0.03],
    ]);
    seg(
      [
        [r0 + 0.004, zc - 0.03],
        [r0 + 0.006, zc - 0.028],
        [r0 + 0.006, zc - 0.018],
        [r0 + 0.004, zc - 0.016],
      ],
      { knurl: Q.detail > 1 ? (i) => (i === 1 || i === 2 ? 0.0006 : 0) : null },
    );
    seg([
      [r0 + 0.004, zc - 0.016],
      [r0 + 0.001, zc - 0.016],
    ]);
    seg([
      [r0 + 0.001, zc - 0.016],
      [r0 + 0.001, zc - 0.004],
    ]);
    seg([
      [r0 + 0.001, zc - 0.004],
      [r0 + 0.003, zc - 0.003],
      [r0 + 0.003, zc + 0.006],
      [r0 + 0.001, zc + 0.008],
    ]);
    seg([
      [r0 + 0.001, zc + 0.008],
      [r0 - 0.01, zc + 0.01],
    ]);
    if (Q.detail >= 1)
      for (let i = 0; i < 3; i++) {
        const th = 0.6 + i * 2.094,
          X = [Math.cos(th), Math.sin(th), 0],
          Y = [-X[1], X[0], 0];
        box(
          [X[0] * (r0 + 0.005), X[1] * (r0 + 0.005), zc - 0.012],
          X,
          Y,
          [0, 0, 1],
          [0.003, 0.011, 0.009],
          [[B_ARM, 1]],
        );
      }
    G.part('ring-band', REGION.accent, [0, 0, 0, 0], { rigid: true });
    seg([
      [r0 + 0.0015, zc - 0.013],
      [r0 + 0.0025, zc - 0.012],
      [r0 + 0.0025, zc - 0.008],
      [r0 + 0.0015, zc - 0.007],
    ]);
    G.part('ring-seal', REGION.dark, [0, 0, 0, 0], { rigid: true });
    seg([
      [0.0, zc - 0.03],
      [r0 - 0.006, zc - 0.03],
    ]);
    seg([
      [r0 - 0.006, zc + 0.009],
      [r0 - 0.005, zc + 0.016],
      [r0 - 0.009, zc + 0.02],
    ]);
  }
  if (opt.gauntlet !== false && Q.detail >= 1) {
    const frameAt = (th, t) => {
      const p = cuffPoint(th, t),
        a = cuffPoint(th + 0.08, t),
        b = cuffPoint(th, t + 0.06);
      const X = norm(sub(a, p));
      let Y = norm(cross(sub(b, p), X));
      if (dot(Y, [p[0], p[1], 0]) < 0) Y = mul(Y, -1);
      const Z = cross(X, Y);
      return { p, X, Y, Z };
    };
    const f = frameAt(1.25, 0.6),
      inf = cuffInf(1.25, 0.6);
    G.part('glove-switch', REGION.tab);
    blob(
      madd(f.p, f.Y, -0.0005),
      f.X,
      f.Y,
      f.Z,
      [0.01, 0.004, 0.008],
      inf,
      2.6,
      Q.detail > 1 ? 20 : 12,
      Q.detail > 1 ? 8 : 5,
    );
    blob(madd(f.p, f.Y, 0.0028), f.X, f.Y, f.Z, [0.0045, 0.0018, 0.0035], inf, 3, Q.detail > 1 ? 12 : 8, 4);
  }
  return finish(G, frames);
}
function finish(G, frames) {
  const n = G.n,
    weld = Int32Array.from(G.weld);
  for (let i = 0; i < n; i++) {
    let w = weld[i];
    while (weld[w] !== w) w = weld[w];
    weld[i] = w;
  }
  for (const p of [...G.parts]) {
    const f = p.region < 5 ? (u, v) => digitPad(p.region, u, v) : p.region === REGION.palm ? palmPad : null;
    if (!f) continue;
    const A = [],
      B = [];
    for (let i = 0; i < p.idx.length; i += 3) {
      let d = 0;
      for (let j = 0; j < 3; j++) {
        const v = p.idx[i + j];
        d += f(G.UV[v * 2], G.UV[v * 2 + 1]);
      }
      (d > 0 ? B : A).push(p.idx[i], p.idx[i + 1], p.idx[i + 2]);
    }
    p.idx = A;
    G.parts.splice(G.parts.indexOf(p) + 1, 0, { ...p, name: p.name + '-pad', idx: B, rubber: true });
  }
  const parts = G.parts.filter((p) => p.idx.length);
  parts.sort((a, b) => (a.rigid ? 1 : 0) - (b.rigid ? 1 : 0));
  const map = new Int32Array(n).fill(-1),
    order = [];
  let total = 0;
  for (const p of parts) total += p.idx.length;
  const idx = new Uint32Array(total);
  let at = 0,
    nSoft = -1;
  for (const p of parts) {
    if (p.rigid && nSoft < 0) nSoft = order.length;
    p.start = at;
    p.count = p.idx.length;
    for (const v of p.idx) {
      if (map[v] < 0) {
        map[v] = order.length;
        order.push(v);
      }
      idx[at++] = map[v];
    }
  }
  if (nSoft < 0) nSoft = order.length;
  const m = order.length;
  const re = (A, k, T = Float32Array) => {
    const o = new T(m * k);
    for (let i = 0; i < m; i++) for (let j = 0; j < k; j++) o[i * k + j] = A[order[i] * k + j];
    return o;
  };
  const out = {
    n: m,
    nSoft,
    idx,
    parts,
    P: re(G.P, 3),
    N: re(G.N, 3),
    UV: re(G.UV, 2),
    AO: re(G.AO, 1),
    bi: re(G.bi, 4, Uint16Array),
    bw: re(G.bw, 4),
    fd: re(G.fd, 4),
    soft: re(G.soft, 1, Uint8Array),
    frames,
  };
  out.weld = new Int32Array(m);
  for (let i = 0; i < m; i++) {
    const w = map[weld[order[i]]];
    out.weld[i] = w < 0 ? i : w;
  }
  let sc = 0;
  for (const p of parts) if (!p.rigid) sc += p.count;
  out.softIdx = idx.subarray(0, sc);
  let hc = 0;
  for (const p of parts) {
    if (p.name === 'glove-cuff' || p.rigid) break;
    for (let i = p.start; i < p.start + p.count; i++) hc = Math.max(hc, idx[i] + 1);
  }
  out.nHand = hc;
  out.bend = G.bend;
  out.weldIdx = Uint32Array.from(out.softIdx, (v) => out.weld[v]);
  const given = out.N.slice();
  computeNormals(out, out.P, out.N);
  out.dN = new Float32Array(m * 3);
  for (let i = 0; i < m; i++)
    if (out.soft[i] === 2)
      for (let k = 0; k < 3; k++) {
        out.dN[i * 3 + k] = Math.max(-0.5, Math.min(0.5, given[i * 3 + k] - out.N[i * 3 + k]));
        out.N[i * 3 + k] = given[i * 3 + k];
      }
  return out;
}
export function computeNormals(g, P, N, corr = false, plain = null) {
  const I = g.weldIdx,
    W = g.weld,
    n = g.nSoft;
  const acc = (g.acc ||= new Float32Array(g.n * 3));
  acc.fill(0, 0, n * 3);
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
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    acc[a] += x;
    acc[a + 1] += y;
    acc[a + 2] += z;
    acc[b] += x;
    acc[b + 1] += y;
    acc[b + 2] += z;
    acc[c] += x;
    acc[c + 1] += y;
    acc[c + 2] += z;
  }
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    if (!g.soft[i]) continue;
    const w = W[i] * 3;
    let x = acc[w],
      y = acc[w + 1],
      z = acc[w + 2],
      l = Math.sqrt(x * x + y * y + z * z);
    if (l <= 1e-20) {
      N[o] = 0;
      N[o + 1] = 1;
      N[o + 2] = 0;
      continue;
    }
    x /= l;
    y /= l;
    z /= l;
    if (corr && !(plain && plain[W[i]])) {
      x += N[o];
      y += N[o + 1];
      z += N[o + 2];
      l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      x *= l;
      y *= l;
      z *= l;
    }
    N[o] = x;
    N[o + 1] = y;
    N[o + 2] = z;
  }
  return N;
}
