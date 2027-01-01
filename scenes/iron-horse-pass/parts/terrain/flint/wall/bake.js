//
import { FR, SUN, wx, wz, toU, toD } from './frame.js';
import { clamp, sat, mix, sstep, blur } from './util.js';
import { u8, coverFromMeshes } from '../kit.js';
const LUT = new Uint8Array(4097);
for (let i = 0; i <= 4096; i++) LUT[i] = Math.round(Math.sqrt(i / 4096) * 255);
const enc = (v) => LUT[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096 + 0.5) | 0];
import { vnoise, hash, rng, pl, fbm } from './util.js';
import { edgeAt, edgeW } from './bound.js';

//
export function normals(G, D) {
  const { w, h, cell } = G,
    N = new Float32Array(G.n * 3);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        l = i > 0 ? k - 1 : k,
        r = i < w - 1 ? k + 1 : k,
        b = j > 0 ? k - w : k,
        t = j < h - 1 ? k + w : k;
      //
      let gx, gy;
      const a1 = D[k] - D[l],
        a2 = D[r] - D[k],
        b1 = D[k] - D[b],
        b2 = D[t] - D[k];
      gx = (Math.abs(a1 - a2) > cell * 1.5 ? (Math.abs(a1) < Math.abs(a2) ? a1 : a2) : 0.5 * (a1 + a2)) / cell;
      gy = (Math.abs(b1 - b2) > cell * 1.5 ? (Math.abs(b1) < Math.abs(b2) ? b1 : b2) : 0.5 * (b1 + b2)) / cell;
      const s = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      N[k * 3] = -gx * s;
      N[k * 3 + 1] = -gy * s;
      N[k * 3 + 2] = s;
    }
  return N;
}

//
export function sunVis(G, D, site, seed, keepS) {
  const { w, h, cell } = G,
    S = new Float32Array(G.n),
    V = new Float32Array(G.n);
  //
  const du = -SUN[0],
    fall = (SUN[2] / du) * cell,
    rise = SUN[1] / du; //
  for (let i = 0; i < w; i++)
    for (let j = 0; j < h; j++) {
      const k = j * w + i;
      let s = -1e9;
      if (i > 0) {
        const fj = j + rise,
          j0 = Math.floor(fj);
        if (j0 < h - 1) {
          const f = fj - j0;
          s = S[j0 * w + i - 1] * (1 - f) + S[(j0 + 1) * w + i - 1] * f - fall;
        }
      } else if (seed) s = seed(G.Y(j));
      const d = D[k];
      V[k] = sat(0.5 + (d - s) / (0.06 + cell * 0.5));
      S[k] = Math.max(s, d);
    }
  if (keepS) V.S = S;
  return V;
}

//
export function occlusion(G, D) {
  const { w, h, cell } = G,
    sky = new Float32Array(G.n),
    cav = new Float32Array(G.n);
  const b1 = blur(D, w, h, 0.5 / cell, 2),
    b2 = blur(D, w, h, 2.0 / cell, 2),
    b3 = blur(D, w, h, 7 / cell, 2);
  //
  const f = Math.max(1, Math.round(1 / cell)),
    cw = Math.ceil(w / f),
    ch = Math.ceil(h / f),
    C = new Float32Array(cw * ch),
    O = new Float32Array(cw * ch);
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) C[j * cw + i] = b1[Math.min(h - 1, j * f) * w + Math.min(w - 1, i * f)];
  const dirs = [];
  for (let a = 0; a < 12; a++) {
    const t = (a / 12) * Math.PI * 2;
    dirs.push([Math.cos(t), Math.sin(t)]);
  }
  const cs = cell * f;
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      const d0 = C[j * cw + i];
      let acc = 0,
        ws = 0;
      for (const [dx, dy] of dirs) {
        let hz = -0.3;
        for (let r = 1.5; r < 40; r *= 1.45) {
          const x = Math.round(i + (dx * r) / cs),
            y = Math.round(j + (dy * r) / cs);
          if (x < 0 || y < 0 || x >= cw || y >= ch) break;
          const e = (C[y * cw + x] - d0) / r;
          if (e > hz) hz = e;
        }
        const vis = 1 - hz / Math.hypot(1, hz),
          wt = 0.35 + 0.65 * sat(dy * 0.5 + 0.5);
        acc += vis * wt;
        ws += wt;
      }
      O[j * cw + i] = acc / ws;
    }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        fi = Math.min(cw - 1.001, i / f),
        fj = Math.min(ch - 1.001, j / f),
        a = fi | 0,
        b = fj | 0,
        x = fi - a,
        y = fj - b,
        q = b * cw + a;
      const o = (O[q] * (1 - x) + O[q + 1] * x) * (1 - y) + (O[q + cw] * (1 - x) + O[q + cw + 1] * x) * y;
      sky[k] = clamp(0.1 + o * 1.15, 0.28, 1);
      const c1 = Math.max(0, b1[k] - D[k]),
        c2 = Math.max(0, b2[k] - D[k]),
        c3 = Math.max(0, b3[k] - D[k]);
      cav[k] = clamp(Math.exp(-c1 * 2.8 - c2 * 0.55 - c3 * 0.07), 0.2, 1);
    }
  return { sky, cav, b1, b2, b3 };
}

//
//
//
export function bakePiece(S, site, opt = {}) {
  const { G, D } = S,
    { w, h, n, cell } = G,
    { jt, jb, topS, botS, edge, rimVeg, turf } = opt.seat,
    H = opt.heightAt;
  const N = normals(G, D),
    V = opt.light ? opt.light.V : sunVis(G, D, site, opt.seed),
    O = opt.light ? opt.light.O : occlusion(G, D);
  const ground = (u, d) => H(wx(u, d), wz(u, d));
  const bare = !!opt.bare;
  const BA = bare ? 4 : 128,
    BC = bare ? 4 : 112,
    AH = h + BA + BC; //
  const col = new Uint8Array(w * AH * 4),
    lit = new Uint8Array(w * AH * 4),
    nrm = new Uint8Array(w * AH * 4),
    aux = S.aux ? new Uint8Array(w * AH * 4) : null;
  const putN = (o, a, b, c) => {
    nrm[o] = u8((FR.ux * a + FR.nx * c) * 0.5 + 0.5);
    nrm[o + 1] = u8(b * 0.5 + 0.5);
    nrm[o + 2] = u8((FR.uz * a + FR.nz * c) * 0.5 + 0.5);
    nrm[o + 3] = 255;
  };
  //
  const key = [0.55, 0.7, 0.45],
    Vs = blur(V, w, h, Math.max(1, 3 / cell), 1);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const jj = clamp(j, jb[i] + 1, jt[i] - 1),
        k = jj * w + i,
        o = ((j + BA) * w + i) * 4;
      const nx = N[k * 3],
        ny = N[k * 3 + 1],
        nz = N[k * 3 + 2],
        sh = 1 - Vs[k] * sstep(-0.05, 0.25, nx * SUN[0] + ny * SUN[1] + nz * SUN[2]);
      let gk = 1,
        ck = 1;
      if (sh > 0.01) {
        const kd = nx * key[0] + ny * key[1] + nz * key[2],
          rel = clamp((D[k] - O.b2[k]) * 0.25, -0.3, 0.3);
        if (opt.hero) {
          const r1 = clamp((D[k] - O.b1[k]) * 2.2, -0.4, 0.35),
            kd2 = -nx * 0.35 + ny * 0.75 + nz * 0.55,
            oc = opt.occ[k];
          gk = mix(1, clamp(1.3 + 2.2 * (kd2 - 0.62) + rel + r1 * 0.6, 0.62, 2.3) * (1 - 0.3 * oc), sh);
          ck = mix(1, clamp(0.85 + 0.8 * (kd2 - 0.62) - 0.35 * oc, 0.5, 1), sh * 0.8);
        } else {
          gk = mix(1, clamp(0.62 + 0.8 * kd + rel * 0.8, 0.62, 1.4) * mix(0.92, 1, sstep(0.2, 0.6, O.sky[k])), sh);
          ck = mix(1, clamp(0.6 + 0.7 * kd, 0.6, 1), sh * 0.7);
        }
      }
      col[o] = enc(S.alb[k * 3] * gk);
      col[o + 1] = enc(S.alb[k * 3 + 1] * gk);
      col[o + 2] = enc(S.alb[k * 3 + 2] * gk);
      col[o + 3] = u8(S.rough[k]);
      lit[o] = u8(opt.hero ? 0.4 + 0.6 * O.sky[k] : O.sky[k]);
      lit[o + 1] = u8((opt.hero ? 0.3 + 0.7 * O.cav[k] : O.cav[k]) * ck);
      lit[o + 2] = u8(V[k]);
      lit[o + 3] = u8(S.wet ? S.wet[k] : 0);
      putN(o, N[k * 3], N[k * 3 + 1], N[k * 3 + 2]);
      if (aux) for (let e = 0; e < 4; e++) aux[o + e] = u8(S.aux[k * 4 + e]);
    }
  const DT = new Float32Array(w),
    DB = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    DT[i] = D[jt[i] * w + i];
    DB[i] = D[jb[i] * w + i];
  }
  //
  const BK = new Float32Array(w),
    RS = opt.seat.rise || new Float32Array(w),
    RM = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    const u = G.U(i);
    let b = 0;
    if (!bare) while (b < 6 && ground(u, DT[i] - b) < topS[i] - 0.1) b += 0.25;
    let rm = 0;
    while (rm < 26 && edgeAt(u, DT[i] - rm) > 2.5) rm += 0.5;
    RM[i] = rm;
    BK[i] = Math.min(Math.max(b, RS[i] > 1 ? 6 + RS[i] * 1.8 : 0), Math.max(0, rm - 3));
  }
  const BKs = blur(BK, w, 1, Math.max(1, 0.5 / cell), 1),
    DTs = blur(DT, w, 1, Math.max(1, 1 / cell), 2),
    RMs = blur(RM, w, 1, 2 / cell, 1);
  const capLen = bare ? 8 : 26,
    capCell = capLen / BC;
  const CY = new Float32Array(w * BC),
    CD = new Float32Array(w * BC),
    CL = new Float32Array(w);
  const shoulder = opt.shoulder;
  for (let i = 0; i < w; i++) {
    const u = G.U(i),
      ew = edge(i),
      bk = BKs[i],
      rs = sat(RS[i] / 3),
      len = Math.max(0.5, Math.min(RMs[i], RM[i] + 1, Math.max(8, bk + 4)));
    CL[i] = len;
    for (let r = 0; r < BC; r++) {
      const s = (r / (BC - 1)) * len,
        d = mix(DT[i], DTs[i], sstep(0, 2, s)) - s,
        g = site.H(u, d);
      let y;
      if (bare) y = topS[i] - s * 0.5;
      else {
        const rel = shoulder ? shoulder.rel(u, s) : 0;
        //
        const hold = topS[i] + 0.1 * s + rel * sstep(0, 0.4, s);
        y =
          mix(hold, Math.min(hold, g - 0.1), sstep(bk, bk + 1.2, s)) -
          1.5 * sstep(bk + 0.5, bk + 3, s) -
          2 * sstep(6, 8, s) -
          (1 - ew) * s;
        if (bk < 0.3) y = Math.min(y, topS[i] - 0.6 * s);
        if (opt.seat.fy4 && u > 4) y = topS[i] + Math.min(rel, 0.3) * 0.5 - 0.25 * s;
        if (rs > 0) {
          const f = sat((s - 2) / Math.max(1, bk - 2)),
            ph = 0.5 * vnoise(u / 6, 1.1),
            q = f * 5 + ph,
            st = (Math.floor(q) + sstep(0.6, 1, q - Math.floor(q)) - ph) / 5;
          const fall =
            mix(
              topS[i] + 0.1 * Math.min(s, 2),
              g - 0.4,
              clamp(mix(f * f * (3 - 2 * f) * 0.5 + f * 0.5, st, 0.5), 0, 1),
            ) +
            (rel * 1.5 + 0.8 * vnoise(u / 3, s / 3)) * sstep(0, 1, s) * (1 - f * 0.7) -
            1.5 * sstep(bk, bk + 3, s);
          y = mix(y, fall, rs);
        }
        y -= 1.5 * sstep(len - 1.5, len, s);
      }
      CY[r * w + i] = y;
      CD[r * w + i] = d;
    }
  }
  //
  const ap = opt.apron;
  const DBs = blur(DB, w, 1, 3 / cell, 2),
    DB4 = opt.seat.fy4 ? blur(DB, w, 1, 8 / cell, 2) : DBs;
  const apLen = ap ? ap.len : 2,
    apCell = apLen / BA;
  const AY = new Float32Array(w * BA),
    AD = new Float32Array(w * BA);
  const AL = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    const u = G.U(i);
    let rm = 0;
    while (rm < apLen && edgeAt(u, Math.max(DB[i], DBs[i]) + rm) > 2) rm += 0.5;
    AL[i] = rm;
  }
  const ALs = blur(AL, w, 1, 2 / cell, 1);
  for (let i = 0; i < w; i++) {
    const u = G.U(i),
      len = Math.max(0.5, Math.min(apLen, ALs[i], AL[i] + 1));
    AL[i] = len;
    for (let r = 0; r < BA; r++) {
      const s = (r / (BA - 1)) * len,
        d =
          r === 0
            ? DB[i]
            : opt.seat.fy4 && u > 4
              ? mix(DB[i], DB4[i], sstep(0, 14, s)) + s
              : mix(DB[i], DBs[i], sstep(0, 3, s)) + s;
      let y = ap ? ap.y(u, s, d, i) : botS[i] - 0.5 - s;
      if (ap) {
        const e = edgeW(u, d);
        if (e < 1) y = mix(Math.min(y, site.H(u, d) - 0.6), y, e);
      }
      if (!ap) y = mix(botS[i], y, sstep(0, 0.1, s));
      else if (opt.seat.fy4 && u > 4) {
        const rise = mix(botS[i], y, sstep(0, 3, s));
        y = mix(rise, Math.min(rise, botS[i] - 0.3 * s), sstep(10, 4, len));
      }
      if (r === 0) y = botS[i];
      AY[r * w + i] = y;
      AD[r * w + i] = d;
    }
  }
  const fillBand = (Y, Dd, B, LN, row0, dir, src, mat) => {
    const c3 = [0, 0, 0, 0, 0];
    for (let r = 0; r < B; r++)
      for (let i = 0; i < w; i++) {
        const q = r * w + i,
          o = ((dir > 0 ? row0 + r : row0 + B - 1 - r) * w + i) * 4,
          u = G.U(i),
          bc = LN[i] / (B - 1),
          s = r * bc;
        const e = Math.max(1, Math.round(0.25 / cell)),
          er = Math.max(1, Math.round(0.25 / bc));
        const il = Math.max(0, i - e),
          ir = Math.min(w - 1, i + e),
          rl = Math.max(0, r - er),
          rr = Math.min(B - 1, r + er);
        const ax = (ir - il) * cell,
          ay = Y[r * w + ir] - Y[r * w + il],
          az = Dd[r * w + ir] - Dd[r * w + il];
        const by = (Y[rr * w + i] - Y[rl * w + i]) * dir,
          bz = (Dd[rr * w + i] - Dd[rl * w + i]) * dir;
        let x = ay * bz - az * by,
          y = -ax * bz,
          z = ax * by;
        const l = 1 / (Math.hypot(x, y, z) || 1);
        x *= l;
        y *= l;
        z *= l;
        const s0 = src(i) * w + i;
        if (mat) mat(u, s, i, y, c3, s0);
        else {
          c3[0] = S.alb[s0 * 3];
          c3[1] = S.alb[s0 * 3 + 1];
          c3[2] = S.alb[s0 * 3 + 2];
          c3[3] = 1;
          c3[4] = 1;
        }
        col[o] = enc(c3[0]);
        col[o + 1] = enc(c3[1]);
        col[o + 2] = enc(c3[2]);
        col[o + 3] = 235;
        lit[o] = u8(dir > 0 ? Math.max(O.sky[s0], 0.9) : mix(O.sky[s0], 0.95, sstep(0, 8, s)));
        lit[o + 1] = u8(c3[3]);
        lit[o + 2] = u8(dir > 0 ? 1 : mix(V[s0], 1, sstep(2, 10, s)) * c3[4]);
        lit[o + 3] = 0;
        putN(o, x, y, z);
        if (aux) {
          aux[o] = 40;
          aux[o + 1] = dir > 0 && RS[i] > 1 ? 255 : 90;
          aux[o + 2] = 0;
          aux[o + 3] = 0;
        }
      }
  };
  fillBand(
    CY,
    CD,
    BC,
    CL,
    BA + h,
    1,
    (i) => jt[i] - 2,
    shoulder && ((u, s, i, ny, c3, s0) => shoulder.mat(u, s, BKs[i], turf[i], ny, c3, S.alb, s0)),
  );
  fillBand(AY, AD, BA, AL, 0, -1, (i) => jb[i] + 2, ap && ((u, s, i, ny, c3, s0) => ap.mat(u, s, i, ny, c3)));
  //
  const st = opt.step || 2,
    mw = Math.floor((w - 1) / st) + 1;
  let span = 0;
  for (let i = 0; i < w; i++) span = Math.max(span, topS[i] - botS[i]);
  const BS = 8,
    NF = Math.ceil(span / (cell * st) / BS) * BS,
    NA = bare ? 2 : 32,
    NC = bare ? 2 : 28,
    mh = NA + NF + NC + 1,
    mn = mw * mh;
  const pos = new Float32Array(mn * 3),
    vn = new Float32Array(mn * 3),
    uv = new Float32Array(mn * 2),
    MD = new Float32Array(mn);
  const dAt = (i, y) => {
    const fj = clamp((y - G.y0) / cell, jb[i], jt[i] - 0.001),
      j = fj | 0,
      t = fj - j;
    return D[j * w + i] * (1 - t) + D[(j + 1) * w + i] * t;
  };
  const bAt = (A, B, i, f) => {
    const fr = clamp(f, 0, 1) * (B - 1),
      r = Math.min(B - 2, fr | 0),
      t = fr - r;
    return A[r * w + i] * (1 - t) + A[(r + 1) * w + i] * t;
  };
  for (let c = 0; c < mw; c++) {
    const i = c * st,
      u = G.U(i),
      yb = botS[i],
      yt = topS[i];
    for (let r = 0; r < mh; r++) {
      const q = r * mw + c;
      let y, d, row;
      if (r < NA) {
        const f = 1 - r / NA;
        y = bAt(AY, BA, i, f);
        d = bAt(AD, BA, i, f);
        row = (BA - 1) * (1 - f);
      } else if (r > NA + NF) {
        const f = (r - NA - NF) / NC;
        y = bAt(CY, BC, i, f);
        d = bAt(CD, BC, i, f);
        row = BA + h + f * (BC - 1);
      } else {
        const f = (r - NA) / NF;
        y = mix(yb, yt, f);
        d = dAt(i, y);
        row = BA + (y - G.y0) / cell;
      }
      pos[q * 3] = wx(u, d);
      pos[q * 3 + 1] = y;
      pos[q * 3 + 2] = wz(u, d);
      MD[q] = d;
      uv[q * 2] = (i + 0.5) / w;
      uv[q * 2 + 1] = (row + 0.5) / AH;
    }
  }
  //
  const up = new Uint8Array(mn),
    ins = new Uint8Array(mn);
  for (let q = 0; q < mn; q++) {
    const r = (q / mw) | 0,
      u = G.U((q % mw) * st);
    ins[q] = edgeAt(u, MD[q]) > 0.3 ? 1 : 0;
    up[q] =
      (!opt.buried && r >= NA && r <= NA + NF) ||
      (r > NA + NF &&
        ((opt.seat.cut && opt.seat.cut[(q % mw) * st] > 1) || (opt.seat.fy4 && u > 4)) &&
        r < NA + NF + NC * 0.5) ||
      (opt.seat.fy4 && u > 4 && r < NA) ||
      pos[q * 3 + 1] > site.H(u, MD[q]) - 0.05
        ? 1
        : 0;
  }
  const R2 = 2,
    dil = new Uint8Array(mn);
  for (let r = 0; r < mh; r++)
    for (let c = 0; c < mw; c++)
      if (up[r * mw + c]) {
        if (!opt.buried && r > NA + 3 && r < NA + NF - 3) {
          dil[r * mw + c] = 1;
          continue;
        }
        for (let y = Math.max(0, r - R2); y <= Math.min(mh - 1, r + R2); y++)
          for (let x = Math.max(0, c - R2); x <= Math.min(mw - 1, c + R2); x++) dil[y * mw + x] = 1;
      }
  const keepQ = (c, r) => dil[r * mw + c] || dil[r * mw + c + 1] || dil[(r + 1) * mw + c];
  //
  const P2 = [],
    U2 = [],
    M2 = [];
  let extra = mn;
  const remap = new Map();
  const dup = (q, row) => {
    const key = q * 2 + (row > h ? 1 : 0);
    let e = remap.get(key);
    if (e === undefined) {
      e = extra++;
      remap.set(key, e);
      P2.push(pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]);
      U2.push(uv[q * 2], (row + 0.5) / AH);
      M2.push(q);
    }
    return e;
  };
  const I = new Uint32Array((mw - 1) * (mh - 1) * 6);
  let t = 0;
  const quad = (c, r, s, sv = s) => {
    let a = r * mw + c,
      b = a + s,
      cc = a + mw * sv,
      d = cc + s;
    if (keepQ && !keepQ(c, r) && !keepQ(c + s - 1, r + sv - 1)) return;
    if (!(ins[a] && ins[b] && ins[cc] && ins[d])) return;
    if (
      opt.keep &&
      (r < NA ||
        r >= NA + NF ||
        (!opt.keep(G.U(c * st), pos[a * 3 + 1]) && !opt.keep(G.U((c + s) * st), pos[d * 3 + 1])))
    )
      return;
    const flip = Math.abs(MD[a] - MD[d]) > Math.abs(MD[b] - MD[cc]);
    if (r + sv === NA) {
      cc = dup(cc, BA - 1);
      d = dup(d, BA - 1);
    }
    if (r === NA + NF) {
      a = dup(a, BA + h);
      b = dup(b, BA + h);
    }
    if (!flip) {
      I[t++] = a;
      I[t++] = b;
      I[t++] = d;
      I[t++] = a;
      I[t++] = d;
      I[t++] = cc;
    } else {
      I[t++] = a;
      I[t++] = b;
      I[t++] = cc;
      I[t++] = b;
      I[t++] = d;
      I[t++] = cc;
    }
  };
  //
  const tol = opt.tol ?? 0.15,
    nbx = Math.ceil((mw - 1) / BS),
    nby = NF / BS,
    LV = new Uint8Array(nbx * nby);
  const err = (c0, r0, s) => {
    let e = 0;
    for (let r = 0; r < BS; r += s)
      for (let c = 0; c < BS; c += s) {
        const a = (r0 + r) * mw + c0 + c,
          A = MD[a],
          B = MD[a + s],
          C2 = MD[a + s * mw],
          D2 = MD[a + s * mw + s];
        for (let y = 0; y <= s; y++)
          for (let x = 0; x <= s; x++) {
            const fx = x / s,
              fy = y / s,
              v = (A * (1 - fx) + B * fx) * (1 - fy) + (C2 * (1 - fx) + D2 * fx) * fy,
              q = Math.abs(v - MD[a + y * mw + x]);
            if (q > e) e = q;
          }
      }
    return e;
  };
  for (let by = 0; by < nby; by++)
    for (let bx = 0; bx < nbx; bx++) {
      const c0 = bx * BS,
        r0 = NA + by * BS;
      let s = 1;
      if (c0 + BS <= mw - 1 && tol > 0) {
        const tl = tol * (opt.tolAt ? opt.tolAt(G.U(Math.min(w - 1, (c0 + 4) * st))) : 1);
        const smax = by === nby - 1 ? 2 : 4;
        for (const q of [2, 4, 8]) {
          if (q <= smax && err(c0, r0, q) < tl) s = q;
          else break;
        }
      }
      LV[by * nbx + bx] = s;
    }
  //
  for (let it = 0; it < 3; it++)
    for (let by = 0; by < nby; by++)
      for (let bx = 0; bx < nbx; bx++) {
        const k = by * nbx + bx;
        let m = LV[k];
        if (bx > 0) m = Math.min(m, LV[k - 1] * 2);
        if (bx < nbx - 1) m = Math.min(m, LV[k + 1] * 2);
        if (by > 0) m = Math.min(m, LV[k - nbx] * 2);
        if (by < nby - 1) m = Math.min(m, LV[k + nbx] * 2);
        LV[k] = m;
      }
  //
  const snap = (q, a, b, f) => {
    for (let e = 0; e < 3; e++) pos[q * 3 + e] = pos[a * 3 + e] + (pos[b * 3 + e] - pos[a * 3 + e]) * f;
    for (let e = 0; e < 2; e++) uv[q * 2 + e] = uv[a * 2 + e] + (uv[b * 2 + e] - uv[a * 2 + e]) * f;
    MD[q] = MD[a] + (MD[b] - MD[a]) * f;
  };
  const edgeFix = (q0, dir, s) => {
    for (let o = 0; o < BS; o += s)
      for (let e = 1; e < s; e++) snap(q0 + (o + e) * dir, q0 + o * dir, q0 + (o + s) * dir, e / s);
  };
  for (let by = 0; by < nby; by++)
    for (let bx = 0; bx < nbx; bx++) {
      const k = by * nbx + bx,
        s = LV[k];
      if (bx < nbx - 1 && LV[k + 1] !== s) edgeFix((NA + by * BS) * mw + (bx + 1) * BS, mw, Math.max(s, LV[k + 1]));
      if (by < nby - 1 && LV[k + nbx] !== s) edgeFix((NA + (by + 1) * BS) * mw + bx * BS, 1, Math.max(s, LV[k + nbx]));
    }
  const band = (r0, nr, sv, lv) => {
    for (let bx = 0; bx < nbx; bx++) {
      const c0 = bx * BS,
        s = lv[bx];
      for (let r = r0; r < r0 + nr; r += sv) for (let c = c0; c < Math.min(mw - 1, c0 + BS); c += s) quad(c, r, s, sv);
    }
  };
  band(0, NA, 1, LV.subarray(0, nbx));
  for (let by = 0; by < nby; by++)
    for (let bx = 0; bx < nbx; bx++) {
      const s = LV[by * nbx + bx],
        c0 = bx * BS,
        r0 = NA + by * BS;
      for (let r = r0; r < r0 + BS; r += s) for (let c = c0; c < Math.min(mw - 1, c0 + BS); c += s) quad(c, r, s);
    }
  band(NA + NF, NC, 1, LV.subarray((nby - 1) * nbx));
  const tEnd = t;
  const pos2 = new Float32Array(extra * 3),
    uv2 = new Float32Array(extra * 2),
    vn2 = new Float32Array(extra * 3);
  pos2.set(pos);
  pos2.set(P2, mn * 3);
  uv2.set(uv);
  uv2.set(U2, mn * 2);
  const base = (v) => (v < mn ? v : M2[v - mn]) * 3;
  for (t = 0; t < tEnd; t += 3) {
    const a = base(I[t]),
      b = base(I[t + 1]),
      c = base(I[t + 2]);
    const ux = pos[b] - pos[a],
      uy = pos[b + 1] - pos[a + 1],
      uz = pos[b + 2] - pos[a + 2],
      vx = pos[c] - pos[a],
      vy = pos[c + 1] - pos[a + 1],
      vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    vn[a] += x;
    vn[a + 1] += y;
    vn[a + 2] += z;
    vn[b] += x;
    vn[b + 1] += y;
    vn[b + 2] += z;
    vn[c] += x;
    vn[c + 1] += y;
    vn[c + 2] += z;
  }
  for (let k = 0; k < vn.length; k += 3) {
    const l = Math.hypot(vn[k], vn[k + 1], vn[k + 2]);
    if (l > 1e-9) {
      vn[k] /= l;
      vn[k + 1] /= l;
      vn[k + 2] /= l;
    } else {
      vn[k] = FR.nx;
      vn[k + 1] = 0;
      vn[k + 2] = FR.nz;
    }
  }
  vn2.set(vn);
  for (let e = 0; e < M2.length; e++) vn2.copyWithin((mn + e) * 3, M2[e] * 3, M2[e] * 3 + 3);
  //
  const map = new Int32Array(extra).fill(-1);
  let nv = 0;
  const idx = new Uint32Array(tEnd);
  for (t = 0; t < tEnd; t++) {
    const v = I[t];
    if (map[v] < 0) map[v] = nv++;
    idx[t] = map[v];
  }
  const P3 = new Float32Array(nv * 3),
    N3 = new Float32Array(nv * 3),
    U3 = new Float32Array(nv * 2);
  for (let v = 0; v < extra; v++) {
    const m = map[v];
    if (m < 0) continue;
    for (let e = 0; e < 3; e++) {
      P3[m * 3 + e] = pos2[v * 3 + e];
      N3[m * 3 + e] = vn2[v * 3 + e];
    }
    U3[m * 2] = uv2[v * 2];
    U3[m * 2 + 1] = uv2[v * 2 + 1];
  }
  const piece = {
    name: opt.name || 'escarpment',
    pos: P3,
    nrm: N3,
    idx,
    uv: U3,
    atlas: aux ? { w, h: AH, col, lit, nrm, aux } : { w, h: AH, col, lit, nrm },
    ownSun: true,
    cast: false,
  };
  const cover = opt.hero ? null : coverFromMeshes([piece], { cell: 1, heightAt: H, skirt: 2 });
  if (cover) {
    cover.drop = 0.8;
    //
    if (opt.seat.rise) {
      const bareC = new Uint8Array(cover.nx * cover.nz);
      for (let j = 0; j < cover.nz; j++)
        for (let i = 0; i < cover.nx; i++) {
          const k = j * cover.nx + i;
          if (cover.top[k] !== cover.top[k]) continue;
          const x = cover.x0 + (i + 0.5) * cover.cell,
            z = cover.z0 + (j + 0.5) * cover.cell,
            c = clamp(Math.round((toU(x, z) - G.u0) / cell), 0, w - 1);
          if (RS[c] > 2 && cover.top[k] > H(x, z) + 5) bareC[k] = 1;
        }
      opt.seat.bareC = bareC;
    }
  }
  const surf = (u, s) => {
    const i = clamp(Math.round((u - G.u0) / cell), 0, w - 1),
      f = s / AL[i];
    return [bAt(AY, BA, i, f), bAt(AD, BA, i, f), V[(jb[i] + 2) * w + i]];
  };
  const cap = (u, s) => {
    const i = clamp(Math.round((u - G.u0) / cell), 0, w - 1),
      f = s / CL[i];
    return [bAt(CY, BC, i, f), bAt(CD, BC, i, f), BKs[i]];
  };
  return { piece, cover, light: { V, O, N }, surf, cap };
}

//
//
//
export function seatMassed(F, site, c) {
  const { G, D, T, SV } = F,
    { w, h, cell } = G;
  const f1 = () => new Float32Array(w);
  const topS = f1(),
    botS = f1(),
    rimVeg = f1(),
    turf = f1(),
    rise = f1(),
    cutA = f1(),
    lipY = f1(),
    back = f1(),
    room = f1();
  const J = (y) => clamp(Math.round((y - G.y0) / cell), 0, h - 1);
  const edge = (i) => Math.min(sstep(0, c.fadeW ?? 10, i * cell), sstep(0, c.fadeE ?? 10, (w - 1 - i) * cell));
  const r = rng(91),
    segs = [];
  for (let u = G.u0 - 5; u < G.U(w) + 5;) {
    const bw = 3 + 12 * r() * r();
    segs.push({
      u1: u + bw,
      dz: r.r(-0.2, 1.6) * (r() < 0.5 ? 1 : 0.3),
      veg: r() < 0.5 ? r.r(1.2, 3.5) : r.r(-1.5, 0),
      st: r.r(2.5, 5),
      ph: r() * 9,
    });
    u += bw;
  }
  let si = 0;
  const segOf = [];
  const sky = F.sky || (() => 0);
  for (let i = 0; i < w; i++) {
    const u = G.U(i);
    while (si < segs.length - 1 && u > segs[si].u1) si++;
    const S = (segOf[i] = segs[si]);
    const cy = SV.cy(u),
      cd = SV.cd(u),
      k = J(cy - 3) * w + i,
      hold = F.cw[k];
    //
    let rm = 0;
    while (rm < 34 && edgeAt(u, cd - rm) > 3) rm += 1;
    room[i] = rm;
    const free = (1 - hold) * edge(i) * sstep(4, 14, rm);
    const o = sky(u) * free;
    rise[i] = Math.max(0, o);
    cutA[i] = Math.min(Math.max(0, -o), rm * 0.6);
    lipY[i] = cy + rise[i] - cutA[i] - S.dz * (1 - hold) * (1 - 0.5 * sat(rise[i] / 4)) - hold * 1.5;
    botS[i] = Math.max(G.y0 + 3, SV.fy(u));
    rimVeg[i] = S.veg + 1.0 * vnoise(u / 5, 1.7) + cutA[i] * 0.2 - 2.5 * sat(rise[i] / 3);
    turf[i] = 0.6;
  }
  lipY.set(blur(lipY, w, 1, Math.max(1, 0.2 / cell), 1));
  rimVeg.set(blur(rimVeg, w, 1, 1.5 / cell, 2));
  const cutS = blur(cutA, w, 1, 2 / cell, 2),
    riseS = blur(rise, w, 1, 2 / cell, 2),
    roomS = blur(room, w, 1, 3 / cell, 2);
  //
  const tgt = f1(),
    shift = f1();
  const lipD = (u, yl) => {
    let dg = SV.cd(u);
    for (let d = SV.cd(u) + 25; d > SV.cd(u) - 8; d -= 0.5)
      if (site.H(u, d) >= yl) {
        dg = d;
        break;
      }
    return dg;
  };
  for (let i = 0; i < w; i++) tgt[i] = lipD(G.U(i), Math.min(lipY[i] + cutA[i], SV.cy(G.U(i)) - 0.3));
  const tg0 = blur(tgt, w, 1, 1.5 / cell, 2);
  //
  for (let i = 0; i < w; i++) {
    const u = G.U(i),
      base = lipY[i] + cutA[i];
    back[i] = Math.min(cutS[i] * 0.9, Math.max(0, roomS[i] - 6));
    const g = site.H(u, tg0[i] - back[i]) - 0.3,
      m = sstep(0.5, 3, cutS[i]);
    topS[i] = Math.min(G.Y(h - 12), mix(base, Math.max(g, lipY[i] + 1), m));
  }
  topS.set(blur(topS, w, 1, Math.max(1, 0.3 / cell), 1));
  for (let i = 0; i < w; i++) {
    topS[i] = Math.min(topS[i], G.Y(h - 12));
    if (lipY[i] > topS[i]) lipY[i] = topS[i];
  }
  //
  for (let i = 0; i < w; i++) shift[i] = clamp(tg0[i] - 3 - D[J(Math.min(lipY[i], SV.cy(G.U(i))) - 2) * w + i], 0, 12);
  const shS = blur(shift, w, 1, 6 / cell, 2);
  const cutM = new Float32Array(G.n);
  for (let i = 0; i < w; i++) {
    const u = G.U(i),
      yt = topS[i],
      yl = lipY[i],
      S = segOf[i],
      wob = 2 * vnoise(u / 6, 4.2),
      rs = riseS[i],
      span = yt - yl,
      bk = back[i];
    const tg = tg0[i] + Math.min(rs, 3) * 1.2,
      y0 = Math.min(yl, SV.cy(u));
    for (let j = J(y0 - 45); j < h; j++) {
      const k = j * w + i,
        y = G.Y(j),
        below = yl - y,
        qs = Math.max(0, below);
      const ceil =
        tg +
        2.5 +
        Math.min(rs, 3) * 1.5 +
        qs * (rs > 3 ? 0.5 + 1.5 * sstep(0, 30, qs) : 1.8 + Math.min(rs, 2) * 2) +
        Math.max(0, below - 12) * (rs > 3 ? 0.6 : 2) -
        Math.max(0, y - SV.cy(u)) * 0.12;
      let d = D[k] + shS[i] * sstep(40, 4, y0 - y) * (1 - 0.6 * F.cleft[k] * sstep(0, 12, below));
      if (d > ceil) d = ceil;
      //
      const hold2 = Math.max(F.notch[i] > 0.2 ? sstep(0.2, 2.5, F.notch[i]) : 0, sstep(0.2, 2.5, rs + cutS[i]));
      if (hold2 > 0 && below < 40) {
        const fl =
          tg0[i] +
          0.5 -
          Math.max(0, below - 2 - wob) * 0.3 -
          Math.max(0, below - 14) * 0.8 -
          (1 - hold2) * 12 -
          Math.max(0, y - SV.cy(u)) * 0.15;
        if (d < fl) d = fl;
      }
      if (y < SV.cy(u)) d = mix(d, D[k], F.cw[k] * 0.5);
      //
      if (span > 0.3 && bk > 0.3) {
        const a = y - yl,
          sl = bk / span;
        //
        const q = (a + S.ph * 0.3 + 1.5 * vnoise(u / 8, 2.3)) / S.st,
          fq = q - Math.floor(q),
          st = (Math.floor(q) + sstep(0.6, 0.95, fq) * 0.85 + fq * 0.15) * S.st - S.ph * 0.3 - 1.5 * vnoise(u / 8, 2.3);
        const aa = mix(a, st, 0.9 * sstep(0, 2, a) * sstep(span, span - 2, a));
        const lim = tg0[i] + 1.5 - aa * sl + (a < 0 ? -a * 1.5 : 0);
        const m = sstep(0.3, 2, span);
        const nd = a > 0 ? mix(Math.min(d, lim), lim, sstep(0, Math.min(4, span), a)) : Math.min(d, lim);
        d = mix(d, nd, m);
        if (a > -1) {
          cutM[k] = m * sstep(-1, 1.5, a);
          F.cleft[k] *= 1 - cutM[k];
          F.bench[k] = Math.max(F.bench[k] * (1 - cutM[k]), cutM[k] * 0.6);
        }
      }
      D[k] = d;
    }
  }
  F.cutM = cutM;
  const at = (A, u) => {
    const f = clamp((u - G.u0) / cell, 0, w - 1.001),
      i = f | 0;
    return A[i] + (A[i + 1] - A[i]) * (f - i);
  };
  F.top = (u) => at(topS, u);
  F.bot = (u) => at(botS, u);
  F.lip = (u) => at(lipY, u);
  const jt = new Int32Array(w),
    jb = new Int32Array(w);
  for (let i = 0; i < w; i++) {
    jt[i] = clamp(Math.floor((topS[i] - G.y0) / cell), 10, h - 10);
    jb[i] = clamp(Math.ceil((botS[i] - G.y0) / cell), 8, h - 20);
  }
  const shape = (A) => {
    for (let i = 0; i < w; i++) {
      const ew0 = edge(i),
        u = G.U(i);
      for (let j = jb[i]; j <= jt[i]; j++) {
        const k = j * w + i,
          y = G.Y(j),
          fb = sstep(0, 3, y - botS[i]);
        const t = Math.max(T[k], -68),
          ew = Math.min(ew0, u > 10 ? 1 : edgeW(u, t), edgeW(u, A[k]));
        if (F.L4 && u > 8) A[k] = mix(Math.min(t, A[k]), A[k], ew) - (1 - ew) * 0.8;
        else A[k] = mix(t + 0.8 * ew, A[k], ew * fb) - (1 - ew) * 0.8;
      }
      const dt = A[jt[i] * w + i],
        db = A[jb[i] * w + i];
      for (let j = jt[i] + 1; j < h; j++) A[j * w + i] = dt - (G.Y(j) - topS[i]) * 3;
      for (let j = jb[i] - 1; j >= 0; j--) A[j * w + i] = db + (botS[i] - G.Y(j)) * 1.5;
    }
  };
  return {
    jt,
    jb,
    topS,
    botS,
    shape,
    edge,
    rimVeg,
    turf,
    bare: rise.map((v) => sat(v / 3)),
    rise: riseS,
    cut: cutS,
    lipY,
    room: roomS,
  };
}
