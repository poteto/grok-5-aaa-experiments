//
//
//
//
import { makeGrid, sample, SUN } from './frame.js';
import { clamp, sat, mix, sstep, smax, rng, hash, vnoise, fbm, blur } from './util.js';
import { gn } from './noise.js';
import { edgeAt } from './bound.js';
import { fracture, fineNet } from './fracture.js';
import { heroForm } from './hero.js';
import { bakePiece } from './bake.js';
import { PAL } from '../kit.js';
import * as L4 from './layout.js';

//
//
const MASSES0 = [
  [46, -20, 17, 20, -0.3, 5, 0.36, -0.22, 3.0, 0.9, 0.25, 0.62, -0.35], //
  [70, -17, 9, 12, 0.35, -3, 0.35, -0.35, 1.6, 0.8, 0.5, 0.5, -0.3],
  [80, -34, 7, 11, -0.25, -9, 0.3, -0.4, 1.4, 0.7, 0.6, 0.4, 0.2],
  [58, -51, 20, 10, 0.7, 15, 0.32, -0.32, 2.8, 0.85, 0.5, 0.65, 0.5], //
  [37, -60, 10, 11, -0.45, 14, 0.5, -0.3, 1.8, 0.75, 0.6, 0.5, -0.4],
  [66, -36, 6, 7, 0.5, 5, 0.5, -0.3, 1.0, 0.3, 0.0, 0.5, 0.3],
  [75, -66, 9, 10, -0.4, 8, 0.35, -0.3, 1.8, 0.4, 0.3, 0.5, -0.3],
  [50, -79, 18, 12, -0.5, 27, 0.3, -0.35, 2.5, 0.9, 1, 0.6, -0.35],
  [69, -80, 8, 10, 0.5, 21, 0.4, -0.35, 1.8, 0.8, 1, 0.5, 0.3],
  [86, -50, 5, 7, 0.3, -8, 0.3, -0.45, 1.0, 0.6, 0.5, 0.4, 0],
  [88, -20, 4, 7, -0.2, -19, 0.2, -0.5, 0.8, 0.7, 0.6, 0.3, 0],
];
//
const CLEFTS0 = [
  [40, -6, 24, 0.35, 1.3, 4],
  [63, -8, 22, -0.3, 1.6, 4.5],
  [52, -44, 22, -0.55, 1.4, 4],
  [75, -24, 24, 0.3, 1.4, 4],
  [33, -30, 22, 0.25, 1.5, 4],
  [58, -68, 20, 0.3, 1.5, 4.5],
  [40, -70, 16, -0.4, 1.1, 3],
];

let L = null,
  MASSES = MASSES0,
  CLEFTS = CLEFTS0;
//
const K4 = { dens: 0.28, amp: 0.04, step: 1.4, joint: 1.4, flake: 1.3, edge: 1.6, lit: 0.84 };
//
const dmg = (F, u, y) => {
  const id = F.L4.id(u, y),
    cm = id >= 0 ? L4.BODIES[id].calm : 0.4;
  return sat(K4.dens + (0.6 - cm) * 0.9 + 0.45 * gn(u / 13 + 3, y / 15) + 0.95 * L4.zone(u, y));
};

//
function outline(q, a, b, age, foot, dip) {
  const S = [],
    add = (an, r, bow, fall) => {
      const nx = Math.cos(an),
        ny = Math.sin(an);
      S.push([nx, ny, r * Math.hypot(a * nx, b * ny), bow, fall]);
    };
  add(q.g() * 0.15, 1, q.r(0, 0.1), q.r(2.0, 2.8)); //
  add(Math.PI + q.g() * 0.2, 1, q.r(0.05, 0.25), q.r(0.8, 1.3)); //
  add(1.57 + dip, 1, q.r(0.1, 0.35), q.r(1.3, 1.9)); //
  add(0.75 + q.g() * 0.3, q.r(0.95, 1.15), q.r(0.1, 0.3), 1.9); //
  add(2.35 + q.g() * 0.3, q.r(0.95, 1.15), q.r(0.1, 0.4), 1.3);
  if (foot < 0.95) {
    add(-1.57 + dip * 1.2 + q.g() * 0.2, 1 + foot, q.r(0.3, 0.6), mix(3.0, 0.5, foot));
    add(-0.7 + q.g() * 0.3, q.r(1.0, 1.15) + foot * 0.6, 0.15, mix(2.5, 0.6, foot));
  }
  return S;
}

function buildField(F) {
  const N4 = F.L4;
  if (N4) {
    MASSES = [...L4.MASSES, ...L4.SLABS, ...L4.BODIES.map((b) => [0, 0, 0, 0, b.skew, 0, 0, 0, 0, b.age, 1, 0, 0])];
    CLEFTS = L4.CLEFTS;
  }
  const G = F.G,
    Q = makeGrid(G.u0 - 2, G.U(G.w - 1) + 6, G.y0, G.Y(G.h - 1), 0.34),
    { w, h, n, cell } = Q;
  const f32 = () => new Float32Array(n);
  const O = f32(),
    TOP = new Float32Array(w),
    BOT = new Float32Array(w),
    CW = f32(),
    CUT = f32();
  for (let i = 0; i < w; i++) {
    const u = Q.U(i),
      fi = clamp(Math.round((u - G.u0) / G.cell), 0, G.w - 1);
    TOP[i] = Math.min(F.top(u), F.lip(u));
    BOT[i] = F.bot(u);
    for (let j = 0; j < h; j++) {
      const y = Q.Y(j),
        k = j * w + i,
        kf = clamp(Math.round((y - G.y0) / G.cell), 0, G.h - 1) * G.w + fi;
      O[k] = sample(G, F.D, u, clamp(y, BOT[i] + 1, TOP[i] - 0.5));
      CW[k] = F.cw[kf];
      CUT[k] = F.cutM ? F.cutM[kf] : 0;
    }
  }
  //
  const E0 = f32();
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const u = Q.U(i),
        y = Q.Y(j);
      E0[j * w + i] = u < 28 ? sample(Q, O, 28, y) - (28 - u) * 0.8 : u > 94 ? sample(Q, O, 94, y) : O[j * w + i];
    }
  const ENV = blur(E0, w, h, 7 / cell, 2),
    env = (u, y) => sample(Q, ENV, u, y);
  const WX = f32(),
    WY = f32();
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const u = Q.U(i),
        y = Q.Y(j),
        k = j * w + i;
      WX[k] = gn(u / 17 + 3, y / 21) + 0.35 * gn(u / 6, y / 7);
      WY[k] = gn(u / 19 + 40, y / 16 + 9) + 0.35 * gn(u / 7 + 9, y / 6);
    }
  const D = f32(),
    AGE = f32().fill(0.85),
    TONE = f32(),
    WARM = f32(),
    ID = new Int16Array(n).fill(-1),
    EDGE = f32().fill(9);
  for (let k = 0; k < n; k++) D[k] = ENV[k] - 6 + 1.5 * WX[k];
  if (N4)
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i,
          u = Q.U(i),
          y = clamp(Q.Y(j), BOT[i] + 1, TOP[i] - 0.5);
        D[k] = O[k];
        if (u > 0) {
          const id = N4.id(u, y),
            b = L4.BODIES[id];
          ID[k] = id < 0 ? -1 : id + L4.MASSES.length + L4.SLABS.length;
          D[k] -= 0.4 * L4.newW(u);
          if (b) {
            AGE[k] = b.age;
            TONE[k] = (b.tone || 0) + (hash(id, 5) - 0.5) * 0.1;
            WARM[k] = b.warm || 0;
          }
        }
      }
  MASSES.forEach(([cu, cy, a, b, ln, out, gx, gy, sw, age, foot, fold, dip], idx) => {
    if (N4 && idx >= L4.MASSES.length) return;
    const q = rng(500 + idx * 13),
      S = outline(q, a, b, age, foot, dip),
      tn = q.g() * 0.07,
      wm = q.g(),
      ph = q() * 50;
    const anchor = N4 ? sample(Q, O, cu, cy) + out : clamp(out, env(cu, cy) - 6, env(cu, cy) + 8),
      sz = Math.min(a, b),
      rnd = sz * mix(0.03, 0.18, age),
      sh = mix(0.15, 0.06 * sz + 0.4, age);
    const fx = fold * a,
      fk = q.r(0.9, 1.3),
      fsl = q.g() * 0.3;
    const R = a * 1.6 + Math.abs(ln) * b * 1.5 + 10;
    const i0 = clamp(((cu - R - Q.u0) / cell) | 0, 0, w - 1),
      i1 = clamp(((cu + R - Q.u0) / cell) | 0, 0, w - 1),
      j0 = foot > 0.5 ? 0 : clamp(((cy - b * 2.2 - 8 - Q.y0) / cell) | 0, 0, h - 1),
      j1 = clamp(((cy + b * 1.8 + 8 - Q.y0) / cell) | 0, 0, h - 1);
    for (let j = j0; j <= j1; j++) {
      const y = Q.Y(j) - cy;
      for (let i = i0; i <= i1; i++) {
        const k = j * w + i,
          dx = Q.U(i) - cu;
        const yy = y + WY[k] * 1.2,
          x = dx - ln * clamp(y, -b * 1.5, b * 1.5) + WX[k] * 1.5;
        let sd = -1e9,
          fall = 1.5;
        for (let s = 0; s < S.length; s++) {
          const P = S[s],
            al = -x * P[1] + yy * P[0],
            v = x * P[0] + yy * P[1] - P[2] + (P[3] * al * al) / (sz * 2);
          if (v > sd) fall = P[4];
          sd = smax(sd, v, rnd);
        }
        if (sd > 14) continue;
        const px = x / a - 0.15,
          py = clamp(y / b, -1.5, 1.5);
        let v =
          anchor +
          gx * clamp(dx, -a * 1.3, a * 1.3) +
          gy * clamp(y, -b * 1.2, b * 1.6) -
          sw * (px * px + 0.45 * py * py - 0.3);
        if (y < -b * 1.2) v -= (y + b * 1.2) * 0.3;
        //
        const fo = x - fx - fsl * y - 1.5 * gn(y / 9 + ph, 2);
        const fr2 = 0.4 + 1.6 * age;
        if (fo > -fr2) v -= fk * (fo < fr2 ? ((fo + fr2) * (fo + fr2)) / (4 * fr2) : fo);
        const ins = -sd;
        if (ins < sh) {
          const t = sh - ins;
          v -= fall * (t < 2 * sh ? (t * t) / (4 * sh) : t - sh);
        }
        if (foot > 0.3 && y < 0) v -= 6 * sstep(b, b * 2.4, -y) * (1.2 - foot * 0.5);
        if (v > D[k]) {
          AGE[k] = age;
          TONE[k] = tn;
          WARM[k] = wm;
          ID[k] = idx;
          EDGE[k] = Math.max(0, ins);
          D[k] = smax(D[k], v, 0.25 + 0.5 * age);
        } else D[k] = smax(D[k], v, 0.25 + 0.5 * age);
      }
    }
  });
  //
  if (N4) {
    const SO = f32(),
      base = L4.MASSES.length + L4.SLABS.length;
    L4.SLABS.forEach(([cu, cy, a, b, ln, out, gx, gy, sw, age, foot, fold, dip], si) => {
      const q = rng(900 + si * 13),
        S = outline(q, a, b, age, foot, dip),
        tn = q.g() * 0.1,
        wm = q.g(),
        ph = q() * 50,
        sz = Math.min(a, b),
        R = a * 1.6 + Math.abs(ln) * b * 1.5 + 6;
      const i0 = clamp(((cu - R - Q.u0) / cell) | 0, 0, w - 1),
        i1 = clamp(((cu + R - Q.u0) / cell) | 0, 0, w - 1),
        j0 = foot > 0.5 ? 0 : clamp(((cy - b * 2.2 - 6 - Q.y0) / cell) | 0, 0, h - 1),
        j1 = clamp(((cy + b * 1.8 + 6 - Q.y0) / cell) | 0, 0, h - 1);
      for (let j = j0; j <= j1; j++) {
        const y = Q.Y(j) - cy;
        for (let i = i0; i <= i1; i++) {
          const k = j * w + i,
            u = Q.U(i),
            dx = u - cu;
          if (N4.id(u, Q.Y(j)) !== 0) continue;
          const yy = y + WY[k] * 1.2,
            x = dx - ln * clamp(y, -b * 1.5, b * 1.5) + WX[k] * 1.5;
          let sd = -1e9,
            fall = 1.5;
          for (const P of S) {
            const al = -x * P[1] + yy * P[0],
              v = x * P[0] + yy * P[1] - P[2] + (P[3] * al * al) / (sz * 2);
            if (v > sd) fall = P[4];
            sd = smax(sd, v, 0.6);
          }
          if (sd > 6) continue;
          const px = x / a - 0.15,
            py = clamp(y / b, -1.5, 1.5);
          let v =
            out +
            gx * clamp(dx, -a * 1.3, a * 1.3) +
            gy * clamp(y, -b * 1.2, b * 1.6) -
            sw * (px * px + 0.45 * py * py - 0.3);
          const fo = x - fold * a - 1.5 * gn(y / 9 + ph, 2);
          if (fo > 0) v -= fo * 0.8;
          if (sd > -0.4) v -= Math.min(fall, 1.7) * (sd + 0.4);
          v *= L4.faceW(u, Q.Y(j)) * sstep(4, 16, -21 - Q.Y(j));
          if (v > SO[k]) {
            SO[k] = v;
            if (v > 0.3 && ID[k] >= base - L4.SLABS.length) {
              AGE[k] = age;
              TONE[k] = tn;
              WARM[k] = wm;
              ID[k] = L4.MASSES.length + si;
              EDGE[k] = Math.max(0, -sd);
            }
          }
        }
      }
    });
    for (let k = 0; k < n; k++) D[k] += SO[k];
  }
  if (N4)
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const u = Q.U(i),
          k = j * w + i;
        if (u < 0) continue;
        const c = N4.at(N4.CL, u, Q.Y(j));
        D[k] = mix(Math.min(D[k], O[k] + 6), O[k], Math.max(c, 1 - L4.newW(u)));
      }
  //
  const CL = f32();
  CLEFTS.forEach(([u0, y0, len, dr, hw, dep], ci) => {
    const q = rng(77 + ci),
      ph = q() * 50,
      bend = q.g() * 3;
    const ja = clamp(((y0 - len - Q.y0) / cell) | 0, 0, h - 1),
      jb = clamp(((y0 - Q.y0) / cell) | 0, 0, h - 1);
    for (let j = ja; j <= jb; j++) {
      const t = y0 - Q.Y(j),
        s = sat(t / len),
        e = Math.pow(Math.sin(Math.PI * Math.pow(s, 0.7)), 0.9);
      const open = 0.6 + 0.6 * sat(0.5 + 1.3 * gn(t / 8 + ph, ci * 3.1));
      const c = u0 + dr * t + bend * Math.sin(s * 3.1) + 2.0 * gn(t / 12 + ph, 7.7) + 0.4 * gn(t / 3 + ph, 1.3),
        wd = hw * (0.15 + e) * open;
      const i0 = clamp(((c - wd * 4 - Q.u0) / cell) | 0, 0, w - 1),
        i1 = clamp(((c + wd * 5 - Q.u0) / cell) | 0, 0, w - 1);
      for (let i = i0; i <= i1; i++) {
        const x = (Q.U(i) - c) / wd,
          ax = Math.abs(x) / (x < 0 ? 1 : 1.8),
          k = j * w + i;
        if (ax > 2.2) continue;
        const p = ax < 0.7 ? 1 - (0.75 * ax) / 0.7 : 0.25 * Math.pow(1 - (ax - 0.7) / 1.5, 2);
        const v = dep * e * open * p;
        D[k] -= v;
        CL[k] = Math.max(CL[k], sat((v / dep) * 1.4));
      }
    }
  });
  if (N4)
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const u = Q.U(i);
        if (u > 0) {
          const k = j * w + i;
          CL[k] = Math.max(CL[k], N4.at(N4.CL, u, Q.Y(j)) * (u > L4.cleftU(Q.Y(j)) ? 0.35 : 0.8));
        }
      }
  //
  const Dm = blur(D, w, h, 12 / cell, 2),
    WT = f32(),
    N = f32();
  const B0 = blur(O, w, h, 2.5 / cell, 2);
  for (let i = 0; i < w; i++) {
    const u = Q.U(i),
      east = N4 ? L4.newW(u) : sstep(24, 31, u);
    for (let j = 0; j < h; j++) {
      const y = Q.Y(j),
        k = j * w + i;
      let d = D[k] + 0.4 * (ENV[k] - Dm[k]);
      d = clamp(d, ENV[k] - 10, ENV[k] + 9);
      let wt =
        sstep(0.5, 7, TOP[i] - y) *
        sstep(1, 12, y - BOT[i]) *
        (1 - CW[k]) *
        sstep(5, 13, edgeAt(u, O[k])) *
        (1 - CUT[k]);
      if (N4) {
        d = D[k];
        if (u > 4) wt = sstep(3, 10, TOP[i] - y) * sstep(0, 4, y - BOT[i]);
      }
      WT[k] = wt * east;
      //
      const ex = O[k] - B0[k],
        west = O[k] - (ex > 0 ? ex * 0.4 : ex * 0.15) * wt;
      N[k] = mix(west, d, WT[k]);
    }
  }
  //
  const AGEs = blur(AGE, w, h, 1, 1),
    E1 = blur(N, w, h, 1.3 / cell, 2),
    E2 = blur(N, w, h, 0.5 / cell, 1);
  for (let k = 0; k < n; k++) {
    const ex = N[k] - E1[k],
      a = AGEs[k] * AGEs[k] * WT[k];
    if (ex > 0) N[k] -= ex * 0.35 * a;
    else N[k] -= ex * 0.1 * a;
    N[k] = mix(N[k], E2[k], 0.25 * a);
  }
  //
  const FL = f32().fill(1),
    Ds = blur(N, w, h, 1.2 / cell, 1);
  for (let j = h - 2; j > 0; j--)
    for (let i = 2; i < w - 2; i++) {
      const k = j * w + i;
      if (Q.Y(j) > TOP[i]) {
        FL[k] = 0;
        continue;
      }
      const g = (Ds[k + 2] - Ds[k - 2]) / (4 * cell),
        s = clamp(-g * 0.8, -0.8, 0.8),
        f = FL[k] * 0.99;
      if (s > 0) {
        FL[k - w] += f * (1 - s);
        FL[k - w + 1] += f * s;
      } else {
        FL[k - w] += f * (1 + s);
        FL[k - w - 1] -= f * s;
      }
    }
  const WET = f32();
  for (let k = 0; k < n; k++) WET[k] = sat((Math.log(FL[k] + 1) - 3.3) / 2.5);
  const WETs = blur(WET, w, h, 1.2 / cell, 2),
    POL = f32();
  for (let k = 0; k < n; k++) POL[k] = sat(WETs[k] * 1.6 + CL[k] * 0.6) * AGEs[k] * (N4 && Q.U(k % w) > 32 ? 0.5 : 1);
  const Sm = blur(N, w, h, 1.5 / cell, 2);
  for (let k = 0; k < n; k++) N[k] = mix(N[k], Sm[k] - 0.7 * POL[k], POL[k] * 0.7 * WT[k]);
  return (L = { Q, D: N, O, WT, AGE: AGEs, TONE, WARM, ID, EDGE, CL, WET: blur(WET, w, h, 1, 1), WETs, POL });
}
const at = (A, u, y) => sample(L.Q, A, u, y);
const idAt = (u, y) => {
  const Q = L.Q;
  return L.ID[
    clamp(Math.round((y - Q.y0) / Q.cell), 0, Q.h - 1) * Q.w + clamp(Math.round((u - Q.u0) / Q.cell), 0, Q.w - 1)
  ];
};

export function reshape(F, S) {
  buildField(F);
  const { G, D } = F;
  for (let i = 0; i < G.w; i++) {
    const u = G.U(i);
    for (let j = S.jb[i]; j <= S.jt[i]; j++) {
      const k = j * G.w + i,
        y = G.Y(j),
        wt = at(L.WT, u, y);
      D[k] += at(L.D, u, y) - at(L.O, u, y);
      F.cleft[k] = mix(F.cleft[k], at(L.CL, u, y), wt);
      F.bench[k] *= 1 - wt;
    }
  }
}

function detail(G, TOP, BOT, seed, hero, Z) {
  const { w, h, n, cell } = G,
    inv = 1 / cell,
    r = rng(seed);
  const REL = new Float32Array(n),
    CR = new Float32Array(n),
    FR = new Float32Array(n),
    TN = new Float32Array(n),
    JT = new Float32Array(n),
    LIP = new Float32Array(n);
  const u0 = G.u0,
    u1 = G.U(w - 1),
    area = (u1 - u0) * (hero ? 55 : 80);
  const pick = () => {
    const u = r.r(u0 - 2, u1 + 2),
      i = clamp(Math.round((u - u0) * inv), 0, w - 1);
    return [u, r.r(BOT[i], TOP[i])];
  };
  const grainA = (u, y) => {
    const m = MASSES[idAt(u, y)];
    return m ? 1.5708 - Math.atan(m[4]) : 1.75 + 0.6 * gn(u / 30, y / 30 + 5);
  };
  //
  const nf = Math.round(area / (hero ? 10 : 16));
  for (let t = 0; t < nf; t++) {
    const [cu, cy] = pick(),
      zone = Z && cu > 6 ? sat(0.22 + 1.0 * Z(cu, cy)) : sat(0.5 + 1.4 * gn(cu / 14 + 20, cy / 14));
    if (r() > zone * (1 - 0.8 * at(L.POL, cu, cy))) continue;
    const s = (hero ? 0.6 : 0.9) * Math.pow(hero ? 7 : 8, r() * r()),
      a = s * r.r(1, 2),
      b = s * r.r(0.6, 1.1);
    const an = grainA(cu, cy) + (r() < 0.5 ? 1.3 : 0) + r.g() * 0.35,
      ca = Math.cos(an),
      sa = Math.sin(an);
    const fresh = r() < 0.12,
      th = s * r.r(0.06, 0.14) * (fresh ? 1.3 : 1) * K4.flake,
      sign = fresh || r() < 0.6 ? -1 : 1;
    const rim = fresh ? cell : Math.max(cell, s * r.r(0.03, 0.14));
    const c1 = r.r(0.3, 0.85),
      c2 = r() < 0.6 ? r.r(0.3, 0.85) : 9,
      c2a = r.r(0.9, 2.2),
      c2x = Math.cos(c2a),
      c2y = Math.sin(c2a);
    const dirA = r() * 6.28,
      dx = Math.cos(dirA),
      dy = Math.sin(dirA),
      tn = r.g() * 0.08,
      ph = r() * 90;
    const R = a * 1.25 + rim,
      i0 = Math.max(0, ((cu - R - u0) * inv) | 0),
      i1 = Math.min(w - 1, ((cu + R - u0) * inv) | 0),
      j0 = Math.max(0, ((cy - R - G.y0) * inv) | 0),
      j1 = Math.min(h - 1, ((cy + R - G.y0) * inv) | 0);
    for (let j = j0; j <= j1; j++) {
      const yy = G.y0 + j * cell - cy;
      for (let i = i0; i <= i1; i++) {
        const xx = u0 + i * cell - cu,
          x = (xx * ca + yy * sa) / a,
          y = (-xx * sa + yy * ca) / b;
        const q = x * x + y * y;
        if (q > 1.6) continue;
        let sd = (Math.sqrt(q) - 1) * b + 0.1 * b * vnoise((xx + cu) / (s * 0.6) + ph, (yy + cy) / (s * 0.6));
        sd = Math.max(sd, (x - c1) * a, (x * c2x + y * c2y - c2) * b);
        if (sd > rim) continue;
        const k = j * w + i,
          m = sat(0.5 - sd / rim),
          taper = sat(0.5 + 0.8 * (x * dx + y * dy));
        REL[k] += sign * th * m * taper;
        TN[k] += tn * m * taper;
        if (fresh) FR[k] = Math.max(FR[k], m * sstep(0.15, 0.4, taper));
        const edge = sat(1 - Math.abs(sd) / (cell * 1.2)) * taper;
        if (edge > CR[k]) CR[k] = edge * 0.5;
      }
    }
  }
  //
  const joint = (u, y, an, len, wid, dep, gen) => {
    const st = cell,
      N = Math.ceil(len / st),
      ph = r() * 100,
      a0 = an,
      side = r() < 0.5 ? 1 : -1,
      step = dep * r.r(0.2, 1.0),
      reach = Math.min(5, 1.2 + len * 0.15);
    for (let q = 0; q <= N; q++) {
      const s = q / N,
        t = q * st;
      an += (a0 - an) * 0.15 * st + gn(t / 9 + ph, 3.3) * 0.12 * st;
      if (r() < 0.06 * st) an += r.g() * 0.35;
      const ca = Math.cos(an),
        sa = Math.sin(an);
      u += ca * st;
      y += sa * st;
      if (u < u0 - 3 || u > u1 + 3) break;
      const e = Math.pow(Math.sin(Math.PI * s), 0.7),
        open = sat(0.6 + 1.3 * gn(t / 5 + ph, 9.1)),
        wd = Math.max(cell * 0.9, wid * e * (0.3 + open));
      const i = Math.round((u - u0) * inv),
        j = Math.round((y - G.y0) * inv);
      if (t > 3) {
        const ii = Math.round(i + ca * 2 * inv),
          jj = Math.round(j + sa * 2 * inv);
        if (ii > 0 && jj > 0 && ii < w && jj < h && JT[jj * w + ii] > 0.35) break;
      }
      const rc = Math.ceil(wd * 2 * inv);
      for (let f = -rc; f <= rc; f++)
        for (let g = -rc; g <= rc; g++) {
          const ii = i + g,
            jj = j + f;
          if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
          const d = (Math.sqrt(f * f + g * g) * cell) / wd;
          if (d > 2) continue;
          const k = jj * w + ii;
          const c = sat(1.4 - d) * (0.4 + 0.6 * e);
          if (c > CR[k]) CR[k] = c;
          const v = dep * e * (0.3 + 0.7 * open) * (1 - d / 2) * (1 - d / 2) * 1.5;
          if (v > JT[k]) JT[k] = v;
        }
      if (step > 0.1) {
        const m = Math.ceil(reach * inv),
          o = step * e * (0.5 + 0.5 * open);
        for (let f = 1; f < m; f++) {
          const ii = Math.round(i - sa * side * f),
            jj = Math.round(j + ca * side * f);
          if (ii < 0 || jj < 0 || ii >= w || jj >= h) break;
          const z = 1 - f / m,
            v = -o * z * z,
            k = jj * w + ii;
          if (v < LIP[k]) LIP[k] = v;
        }
      }
      if (gen < 2 && r() < 0.05 * st && s > 0.15 && s < 0.8)
        joint(u, y, an + (r() < 0.5 ? 1 : -1) * r.r(0.5, 1.1), len * r.r(0.25, 0.5), wid * 0.7, dep * 0.7, gen + 1);
    }
  };
  const nj = Math.round(area / (hero ? 50 : 110));
  for (let t = 0; t < nj; t++) {
    const [u, y] = pick();
    if (r() < at(L.POL, u, y) * 0.7) continue;
    if (Z && u > 6 && r() > 0.4 + 1.1 * Z(u, y)) continue;
    const len = 3 * Math.pow(9, r() * r()),
      c = r(),
      an = grainA(u, y) + (c < 0.4 ? 0 : c < 0.75 ? 1.3 : -0.8) + r.g() * 0.25 + (r() < 0.5 ? Math.PI : 0);
    joint(u, y, an, len, 0.06 + len * 0.009, (0.1 + len * 0.025) * K4.joint, 0);
  }
  const LIPs = blur(LIP, w, h, 1, 1);
  for (let k = 0; k < n; k++) REL[k] += LIPs[k] - JT[k];
  return { REL, CR, FR, TN, JT };
}

export function generate(F, site, opts = {}) {
  const t0 = performance.now(),
    { G } = F,
    { w, h, n, cell } = G,
    inv = 1 / cell,
    hero = opts.hero ? 1 : 0,
    seed = opts.seed || 0;
  const f32 = () => new Float32Array(n);
  const TOP = new Float32Array(w),
    BOT = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    TOP[i] = F.top(G.U(i));
    BOT[i] = F.bot(G.U(i));
  }
  const up = (A) => {
    const o = f32();
    for (let j = 0; j < h; j++) {
      const y = G.Y(j);
      for (let i = 0; i < w; i++) if (y < TOP[i] + 5 && y > BOT[i] - 4) o[j * w + i] = at(A, G.U(i), y);
    }
    return o;
  };
  const AGE = up(L.AGE),
    POL = up(L.POL),
    TONE = up(L.TONE),
    WARM = up(L.WARM),
    WET = up(L.WET),
    WETs = up(L.WETs),
    CL = up(L.CL);
  const K = (u, y) => clamp(Math.round((y - G.y0) * inv), 0, h - 1) * w + clamp(Math.round((u - G.u0) * inv), 0, w - 1);
  const Z4 = F.L4 ? (u, y) => dmg(F, u, y) : null,
    X = detail(G, TOP, BOT, 4000 + seed, hero, Z4);
  const skip = (i, j) => {
    const y = G.y0 + j * cell;
    return y > TOP[i] + 5 || y < BOT[i] - 4;
  };
  //
  const D0b = blur(F.D, w, h, 3 * inv, 1),
    dens = (u, y) => {
      const k = K(u, y);
      if (F.L4 && u > 6) return sat(Z4(u, y) + 0.15 * sstep(1.5, 4, Math.abs(F.D[k] - D0b[k])) - POL[k] * 0.4);
      return sat(
        0.22 +
          1.0 * gn(u / 13 + 3, y / 15) +
          0.3 * sstep(1.0, 3, Math.abs(F.D[k] - D0b[k])) +
          (1 - AGE[k]) * 0.5 -
          POL[k] * 0.6 +
          (F.cutM ? 0.5 * F.cutM[k] : 0),
      );
    };
  const nr = MASSES.length + 4,
    lists = Array.from({ length: nr }, () => new Int32Array(n)),
    cnt = new Int32Array(nr);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (skip(i, j)) continue;
      const u = G.U(i),
        y = G.Y(j);
      let m = u > (F.L4 ? 4 : 24) ? idAt(u, y) : -1;
      if (m < 0) m = MASSES.length + (u < -60 ? 0 : u < -17 ? 1 : u < 26 ? 2 : 3);
      lists[m][cnt[m]++] = j * w + i;
    }
  const S = hero ? 3.5 : 5;
  const Fr = fracture({
    w,
    h,
    t: cell,
    scale: S,
    seed: 11,
    amp: K4.amp,
    cap: 2.5,
    tilt: 0.045,
    tiltY: 0.8,
    min: hero ? 0.16 : 0.19,
    max: 2.4,
    crossK: 1,
    crossMax: 2.2,
    longMax: 2.4,
    quietTo: 4,
    keep: 0.2,
    keepR: 8,
    scatter: 0.18,
    drift: 0.08,
    elong: 1.0,
    wob: 0.06,
    jag: 0.8,
    open: 0.2,
    openK: 0.7,
    part: 0.9,
    tone: 0.05,
    young: 0.35,
    iron: 0,
    ironP: 0,
    halo: 0,
    chips: 0.4,
    wav: 0.8,
    wavOct: 2,
    wear: 0.8,
    dens: (x, y) => dens(x + G.u0, y + G.y0),
    groups: hero ? [8, 4, 2] : [12, 6, 3],
    roots: lists.map((A, m) => {
      const M = MASSES[m],
        a0 = M ? 1.5708 - Math.atan(M[4]) + (hash(m, 1) - 0.5) * (F.L4 ? 0.3 : 0.5) : 1.2 + hash(m, 2) * 0.8;
      return {
        L: A.subarray(0, cnt[m]),
        seed: 101 + m * 17 + seed,
        age: M ? M[9] : 0.8,
        sets:
          F.L4 && M
            ? [
                [a0, 1.0],
                [-0.28 + (hash(m, 3) - 0.5) * 0.3, 0.8],
                [a0 + 0.75, 0.45],
              ]
            : [
                [a0, 0.8],
                [a0 - 1.25 + (hash(m, 3) - 0.5) * 0.4, 0.9],
                [a0 + 0.75, 0.6],
              ],
      };
    }),
  });
  const NG = Fr.ngroups,
    gU = new Float32Array(NG),
    gY = new Float32Array(NG),
    gN = new Float32Array(NG),
    gO = new Float32Array(NG),
    gTx = new Float32Array(NG),
    gTy = new Float32Array(NG),
    gC = new Float32Array(NG);
  for (let j = 0; j < h; j += 2)
    for (let i = 0; i < w; i += 2) {
      if (skip(i, j)) continue;
      const k = j * w + i;
      for (let l = 0; l < 3; l++) {
        const g = Fr.grp[l][k];
        gU[g] += G.U(i);
        gY[g] += G.Y(j);
        gN[g]++;
      }
    }
  const o3 = Math.round(3 * inv);
  for (let g = 0; g < NG; g++) {
    if (!gN[g]) continue;
    const r = rng(g * 7 + 3 + seed),
      u = (gU[g] /= gN[g]),
      y = (gY[g] /= gN[g]),
      lv = Fr.glevel[g],
      k = K(u, y),
      dn = dens(u, y);
    gC[g] = r.g();
    const gx = (D0b[K(u + 3, y)] - D0b[K(u - 3, y)]) / 6,
      gy = (D0b[K(u, y + 3)] - D0b[K(u, y - 3)]) / 6,
      sh = 1 - sstep(0.05, 0.3, (-gx * SUN[0] - gy * SUN[1] + SUN[2]) / Math.hypot(gx, gy, 1));
    const mag = [1.3, 1, 0.6][lv] * (hero ? 0.8 : 1) * (u > 6 ? K4.step : 1);
    if (r() < (u > 6 ? 0.03 + 0.6 * dn : 0.08 + 0.5 * dn)) {
      gO[g] = (r() < 0.7 ? -r.r(0.2, 0.7) : r.r(0.1, 0.35)) * mag * (0.4 + dn);
      gTx[g] = r.g() * 0.12 + (u > 32 && u < 84 && sh < 0.5 ? 0.05 + 0.06 * sstep(58, 74, u) : 0);
      gTy[g] = r.g() * 0.1 - 0.04;
    }
    //
    if (lv > 0 && sh > 0.2 && r() < 0.6) {
      gTx[g] += r.r(hero ? -0.25 : 0.05, 0.3) * sh;
      gTy[g] -= r.r(0.05, hero ? 0.4 : 0.25) * sh;
      gO[g] += r.g() * 0.3 * mag;
    }
    void k;
  }
  void o3;
  const Ff = fineNet(w, h, cell, 23 + seed, {
    sets: [
      [1.9, 0.8],
      [0.5, 0.8],
      [-0.5, 0.6],
    ],
    min: hero ? 0.45 : Math.max(0.55, cell * 4),
    max: hero ? 2.2 : 2.6,
    amp: 0.08,
    tile: Math.round(14 / cell),
    dens: (x, y) =>
      Z4 && x + G.u0 > 6
        ? sat(0.4 + 0.6 * Z4(x + G.u0, y + G.y0) + 0.5 * vnoise(x / 6, y / 8 + 40))
        : sat(0.45 + 0.7 * vnoise(x / 6, y / 8 + 40)),
    skip,
  });
  const FL = F.fall,
    FRESH = X.FR,
    D = f32(),
    COAT = f32(),
    CRK = f32(),
    AG = f32(),
    TN = f32();
  const gs = hero ? 0.5 : 1;
  for (let j = 0; j < h; j++) {
    const y = G.Y(j);
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        u = G.u0 + i * cell;
      if (y > TOP[i] + 5 || y < BOT[i] - 3.5) {
        D[k] = F.D[k];
        continue;
      }
      //
      const wi = clamp(
          Math.round(i + (1.4 * vnoise(u / 14, y / 14) + 0.15 * vnoise(u / 4, y / 4 + 7)) * gs * inv),
          0,
          w - 1,
        ),
        wj = clamp(
          Math.round(j + (1.4 * vnoise(u / 14 + 30, y / 14) + 0.15 * vnoise(u / 4 + 9, y / 4)) * gs * inv),
          0,
          h - 1,
        );
      let q = wj * w + wi;
      if (Fr.age[q] === 0) q = k;
      const a = Fr.grp[0][q],
        b = Fr.grp[1][q],
        c = Fr.grp[2][q];
      let fd = 0;
      if (FL && Math.abs(u - FL.u) < 30) {
        const fv = FL.at(gU[c], gY[c]);
        if (fv > 0) {
          fd = fv;
          FRESH[k] = sat(
            (FL.top - y < FL.ht * 0.7 ? 1 : 1 - (FL.top - y - FL.ht * 0.7) / (FL.ht * 0.3) + 0.3 * gC[c]) *
              (0.7 + 0.45 * hash(b, 17)),
          );
        } else if (fv < 0) fd = -1.2;
      }
      const pol = POL[k] * (1 - FRESH[k]);
      COAT[k] = 0.5 * gC[a] + 0.6 * gC[b] + 0.45 * gC[c];
      CRK[k] = Math.max(Fr.crack[q], X.CR[k]) * (1 - 0.7 * pol);
      AG[k] = Fr.age[q] || 0.8;
      TN[k] = Fr.tone[q];
      const tl = (g, m) => clamp(gTx[g] * (u - gU[g]) + gTy[g] * (y - gY[g]), -m, m);
      let rel =
        1.3 * Math.tanh(Fr.hgt[q] / 1.3) * (hero ? 0.7 : 1.2) +
        gO[a] +
        gO[b] +
        gO[c] +
        tl(a, 1.2) +
        tl(b, 0.9) +
        tl(c, 0.5);
      rel =
        (rel + X.REL[k]) * (1 - 0.7 * pol) +
        clamp(Ff.hgt[k], -0.12, 0.12) * 1.4 * (1 - 0.7 * pol) +
        0.05 * gs * vnoise(u / (0.5 * gs) + 7, y / (0.55 * gs)) * (1 - pol);
      if (F.cutM) rel *= 1 + 0.5 * F.cutM[k];
      if (F.L4 && u > 6) {
        const z = Z4(u, y);
        rel *=
          (0.9 + 0.55 * z) *
          (1 - 0.5 * L4.seamW(u, y)) *
          (1 -
            0.5 *
              sstep(
                0.8,
                1.6,
                Math.hypot(D0b[K(u + 2, y)] - D0b[K(u - 2, y)], D0b[K(u, y + 2)] - D0b[K(u, y - 2)]) / 4,
              ));
        CRK[k] *= 0.85 + 0.45 * z;
      }
      const lip = sstep(0, 2.5, TOP[i] - y);
      let d = F.D[k] + rel * (0.5 + 0.5 * lip) - fd;
      const cwt = F.cw[k];
      if (cwt > 0) {
        const lm = Math.min(1.45, F.lim[k * 2] + 0.15);
        d = mix(d, clamp(d, F.T[k] - lm, F.T[k] + lm), cwt);
      }
      D[k] = d;
    }
  }
  if (opts.shape) opts.shape(D);
  const Df = blur(D, w, h, Math.max(1, 0.4 * inv), 1),
    Ds = blur(D, w, h, Math.max(1, 0.8 * inv), 1),
    Dm = blur(D, w, h, Math.max(1, 2 * inv), 1);
  //
  const ST = f32();
  const trace = (r, u, y, str, len, wid) => {
    const sd = r() * 100;
    let fi = (u - G.u0) * inv,
      j = Math.min(h - 2, Math.round((y - G.y0) * inv)),
      air = -1e9;
    const Ln = len * inv,
      fi0 = fi;
    if (fi < -20 || fi > w + 20) return;
    for (let run = 0; j > 0 && run < Ln; j--, run++) {
      const i = clamp(Math.round(fi), 4, w - 5),
        k = j * w + i,
        s = run / Ln,
        rm = run * cell;
      fi -= clamp((Ds[k + 3] - Ds[k - 3]) * 0.15, -0.2, 0.2);
      fi += (fi0 - fi) * 0.003;
      const d = Ds[k];
      if (d < air - 4) {
        air -= cell * 1.2;
        continue;
      }
      air = Math.max(d, air - cell * 2);
      const wd = wid * (0.8 + 0.5 * s) * (1 - 0.6 * sstep(0.55, 1, s)) * (0.85 + 0.3 * vnoise(rm * 0.3, sd)),
        rc = Math.ceil(wd * 1.6 * inv),
        ic = Math.round(fi);
      const a = str * (1 - sstep(0.6, 1, s)) * sstep(0, 0.8, rm + 0.2);
      for (let e = -rc; e <= rc; e++) {
        const ii = ic + e;
        if (ii < 0 || ii >= w) continue;
        const kk = j * w + ii,
          uu = G.u0 + ii * cell,
          yy = G.y0 + j * cell;
        const x =
          Math.abs((ii - fi) * cell + 0.3 * COAT[kk] * Math.min(1.5, wid)) / wd - 0.35 * vnoise(uu / 0.5 + sd, yy / 3);
        const v = a * sstep(1.1, 0.72, x);
        if (v > ST[kk]) ST[kk] = v;
      }
    }
  };
  const seeps = hero
    ? [
        [82, -30, 0.8, 40, 1.0],
        [88, -40, 0.9, 35, 1.2],
      ]
    : F.L4
      ? F.C.seeps.filter((s) => s[0] < 26).concat(L4.SEEPS)
      : F.C.seeps
          .filter((s) => s[0] < 26)
          .concat([
            [47, null, 1.2, 60, 2.4],
            [38, -44, 1.1, 40, 1.8],
            [57, -46, 1.1, 40, 2],
            [70, -24, 1.0, 40, 1.6],
          ]);
  seeps.forEach(([u, y, str, len, spr = 1.8], i) => {
    const r = rng(900 + i + seed),
      y0 = y === null ? F.top(u) + 0.5 : y;
    trace(r, u, y0, str * 1.5, len * 1.2, r.r(1.4, 2.1) * str);
    for (let c = 0, m = 6 + ((r() * 6) | 0); c < m; c++) {
      const o = r.g() * spr * 1.6;
      trace(r, u + o, y0 - r.r(0, 1.5), str * r.r(0.8, 1.2), len * r.r(0.35, 1.1), r.r(0.2, 0.55));
    }
  });
  {
    const r = rng(606 + seed),
      o2 = Math.round(1.5 * inv) * w;
    for (let t = 0; t < w * cell * 4; t++) {
      const i0 = (r() * w) | 0,
        j0 = Math.round((r.r(BOT[i0] + 5, TOP[i0] - 3) - G.y0) * inv),
        k = j0 * w + i0;
      if (k < o2 || k >= n - o2 || Ds[k - o2] - Ds[k + o2] < 1.2) continue;
      const len = r.r(2, 9) * inv,
        wd = r.r(0.12, 0.35) * inv,
        stg = r.r(0.3, 0.7);
      for (let s = 0; s < len && j0 - s > 0; s++)
        for (let e = -Math.ceil(wd); e <= wd; e++) {
          const ii = i0 + e;
          if (ii < 0 || ii >= w) continue;
          const kk = (j0 - s) * w + ii,
            v = stg * (1 - s / len) * sstep(wd + 0.5, wd - 0.5, Math.abs(e));
          if (v > ST[kk]) ST[kk] = v;
        }
    }
  }
  const alb = new Float32Array(n * 3),
    rough = f32(),
    wet = f32(),
    aux = new Float32Array(n * 4);
  const o1 = Math.max(1, Math.round(1.5 * inv)),
    groves = F.C.groves || [];
  let mean = 0,
    mc = 0;
  for (let j = 0; j < h; j++) {
    const y = G.Y(j);
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        u = G.u0 + i * cell,
        below = TOP[i] - y;
      if (below < -3 || y < BOT[i] - 3) {
        alb[k * 3] = alb[k * 3 + 1] = alb[k * 3 + 2] = 0.15;
        rough[k] = 0.9;
        continue;
      }
      const kl = i >= o1 ? k - o1 : k,
        kr = i < w - o1 ? k + o1 : k,
        kb = j >= o1 ? k - o1 * w : k,
        kt = j < h - o1 ? k + o1 * w : k;
      const gy = (Dm[kt] - Dm[kb]) / 3,
        gx = (Dm[kr] - Dm[kl]) / 3,
        il = 1 / Math.sqrt(gx * gx + gy * gy + 1),
        upn = -gy * il;
      const f1 = Ff.val[k] - 0.5,
        f2 = Ff.val2[k] - 0.5,
        fr = FRESH[k],
        cg = COAT[k],
        A = sat(AG[k] * 0.6 + AGE[k] * 0.4);
      const mid = vnoise(u / 2.2 + 7, y / 3) * 0.6 + vnoise(u / 1.1, y / 1.3 + 4) * 0.4;
      const grain =
        vnoise(u / (0.32 * gs) + 3, y / (0.36 * gs)) * 0.7 +
        vnoise(u / (0.7 * gs), y / (0.8 * gs) + 9) * 0.5 +
        (hash(i, j, 2) - 0.5) * 0.8;
      const e1 = D[k] - Df[k],
        e2 = D[k] - Dm[k];
      const g0 = 0.285 * (1 + (TONE[k] + TN[k] + X.TN[k]) * 0.8 + 0.14 * f1 + 0.05 * f2 + 0.23 * grain + 0.05 * mid);
      let r = g0,
        g = g0,
        b = g0;
      const wm = clamp(WARM[k] * 0.5 + fbm(u / 14 + 90, y / 20, 2) * 2.2 + cg * 0.3, -1, 1),
        fe = sstep(0.7, 1.0, wm + 0.4 * f1) * 0.6;
      r *= mix(1, 1.02, fe) * (1 + 0.045 * wm);
      g *= mix(1, 0.86, fe);
      b *= mix(1, 0.68, fe) * (1 - 0.07 * wm);
      //
      const cf =
        fbm(u / 7 + 11, y / 10, 3) * 1.6 +
        cg * 0.45 +
        0.22 * f1 +
        0.08 * f2 +
        0.45 * mid +
        0.25 * grain +
        0.2 * vnoise(u / 0.6, y / 2.5 + 8) +
        (A - 0.78) * 1.5 -
        0.5 * fe -
        0.35 * clamp(e2, -1.5, 1.5) +
        0.6 * WETs[k];
      const coat = sstep(-0.03, 0.15, cf) * (0.75 + 0.25 * sstep(0.1, 0.6, cf)),
        cm = mix(0.86, 0.66, sstep(0.3, 0.9, A)) * mix(1.12, 0.62, coat);
      r *= cm * mix(1, 0.97, coat);
      g *= cm;
      b *= cm * mix(1, 1.05, coat);
      let fl = Math.max(ST[k], WET[k] * 0.6);
      if (fl > 0) {
        const fing = vnoise(u / 0.35 + 50, y / 5) * 0.5 + vnoise(u / 0.9, y / 8 + 20) * 0.5;
        fl =
          sat(sstep(0.2, 0.55, fl + 0.25 * fing + 0.15 * f2) * (0.75 + 0.3 * fl) * (0.85 + 0.3 * fing)) *
          (1 - 0.5 * fr);
      }
      const sm = mix(1, 0.38, fl);
      r *= sm;
      g *= sm;
      b *= sm;
      const drift = sat((A - 0.4) * 3) * (1 - fl) * (1 - fr) * sat(0.3 + 1.3 * fbm(u / 10 + 70, y / 12, 2));
      if (drift > 0.05) {
        const m1 = vnoise(u / 0.45 + 20, y / 0.55) + 0.6 * vnoise(u / 1.3, y / 1.7 + 30) + 0.4 * grain + 0.5 * f2;
        const dk = sstep(0.8 - drift * 0.8, 0.9 - drift * 0.8, m1) * drift * 0.6,
          p2 = sstep(0.75 - drift * 0.6, 0.85 - drift * 0.6, -m1 + 0.3 * mid) * drift * 0.5;
        r = mix(mix(r, PAL.lichenDark[0], dk), 0.24, p2);
        g = mix(mix(g, PAL.lichenDark[1], dk), 0.25, p2);
        b = mix(mix(b, PAL.lichenDark[2], dk), 0.2, p2);
      }
      if (fr > 0) {
        const v = (1 + 0.16 * grain + 0.22 * f1 + 0.1 * mid + 0.1 * cg) * 0.235 * mix(1, 0.55, fl),
          t = fr * 0.85;
        r = mix(r, v * 1.02, t);
        g = mix(g, v * (1 - 0.06 * fe), t);
        b = mix(b, v * (0.97 - 0.15 * fe), t);
      }
      const cr = Math.max(CRK[k], Ff.crack[k] * 0.75 * (1 - POL[k]));
      const ed = (1 + 0.12 * K4.edge * sstep(0.03, 0.2, e1) - 0.16 * K4.edge * sstep(0.03, 0.25, -e1)) * (1 - 0.5 * cr);
      r *= ed;
      g *= ed;
      b *= ed;
      //
      let tf = 0;
      const ledge = sstep(0.42, 0.6, upn + 0.1 * mid),
        hold = Math.max(ledge, 0.8 * sstep(0.3, 0.7, CL[k]) * sstep(0.05, 0.35, upn), 0.7 * sstep(0.2, 0.5, X.JT[k]));
      if (hold > 0.05 && fr < 0.5) {
        let gr = 0;
        for (const G2 of groves) {
          const dx = (u - G2[0]) / (G2[2] * 1.2),
            dy = (y - G2[1]) / 5,
            e = 1 - dx * dx - dy * dy;
          if (e > gr) gr = e;
        }
        const gm =
          fbm(u / 6 + 30, y / 6, 2) * 1.4 -
          (F.L4 && u > 6 ? 0.4 + 0.45 * L4.faceW(u, y) + 1.2 * sstep(14, 6, below) : 0) +
          gr * (F.L4 && u > 6 ? 1.2 : 0.7) +
          cg * 0.25 +
          0.3 * mid +
          0.3 * grain +
          (F.cutM ? 0.4 * F.cutM[k] : 0) +
          (hold - 0.8);
        const soil = sstep(-0.3, -0.1, gm) * 0.75,
          s = 1.3 + 0.4 * grain;
        r = mix(r, PAL.soil[0] * s, soil);
        g = mix(g, PAL.soil[1] * s, soil);
        b = mix(b, PAL.soil[2] * s, soil);
        tf = sstep(0.0, 0.12, gm) * sstep(0.05, 0.4, hold);
      }
      alb[k * 3] = r;
      alb[k * 3 + 1] = g;
      alb[k * 3 + 2] = b;
      rough[k] = 0.9;
      aux[k * 4] = Math.max(fr, 1 - A);
      aux[k * 4 + 1] = hero ? sstep(0.6, 0.38, il) : sstep(0.75, 0.45, il);
      aux[k * 4 + 2] = hero ? 0.6 : F.L4 ? 0.35 : 0.5 * sstep(50, 62, u);
      aux[k * 4 + 3] = tf;
      if (fr < 0.3) {
        mean += g;
        mc++;
      }
    }
  }
  const gain = clamp((opts.mean || 0.165) / (mean / Math.max(1, mc)), 0.75, 1.7);
  for (let k = 0; k < n * 3; k++) alb[k] *= gain;
  //
  if (F.L4 && !hero)
    for (let j = 0; j < h; j++) {
      const y = G.Y(j);
      for (let i = 0; i < w; i++) {
        const u = G.u0 + i * cell;
        if (u < 28 || u > 92) continue;
        const g = mix(1, K4.lit, L4.faceW(u, y)),
          k = (j * w + i) * 3;
        alb[k] *= g;
        alb[k + 1] *= g;
        alb[k + 2] *= g;
      }
    }
  return {
    G,
    D,
    alb,
    rough,
    wet,
    aux,
    gain,
    ms: { organic: Math.round(performance.now() - t0) },
    cells: Fr.cells,
    calm: POL,
    falls: F.C.falls,
  };
}

//
export function buildHero(F, out, S, site, heightAt, light, H) {
  const { HF, seat, W, E } = heroForm(F, out, S, site, light, H),
    G = HF.G,
    M = F.G,
    { w, h, cell } = G;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        u = G.U(i),
        y = G.Y(j),
        m = sample(M, F.D, u, y);
      //
      const keep = F.L4 ? 0.35 * sstep(80, 86, u) : sstep(16, 6, E[k]) * 0.7,
        l = F.L4 ? 40 : 1 + Math.max(0, E[k] - 2) * 0.9;
      if (F.L4) {
        HF.D[k] = mix(sample(M, out.D, u, y), m + 0.4 + clamp(HF.D[k] - HF.T[k], -2, 3) * keep, W[k]);
        HF.cleft[k] = 0;
        continue;
      }
      HF.D[k] = mix(
        sample(M, out.D, u, y),
        mix(clamp(m + 0.5, HF.T[k] - l - 3, HF.T[k] + l + 1.5), HF.D[k], keep),
        W[k],
      );
      HF.cleft[k] = 0;
    }
  const shape = (A) => {
    for (let i = 0; i < w; i++) {
      const u = G.U(i);
      for (let j = seat.jb[i]; j <= seat.jt[i]; j++) {
        const k = j * w + i,
          y = G.Y(j),
          m = sample(M, out.D, u, y),
          wt = W[k];
        let d = F.L4 ? A[k] : mix(HF.T[k] - 0.6, A[k], sstep(0.5, 5, E[k]));
        d = mix(
          m - 0.5,
          d,
          Math.max(
            sstep(0, 0.5, wt),
            u > H.u0 + 8 && y > seat.botS[i] + 5 && y < seat.topS[i] - 2.5 && u < H.u1 - 1 ? 1 : 0,
          ),
        );
        const e = edgeAt(u, d);
        if (e < 1.5) d = mix(d, HF.T[k] - 0.6, sstep(1.5, 0.3, e));
        A[k] = d;
      }
      const dt = A[seat.jt[i] * w + i],
        db = A[seat.jb[i] * w + i];
      for (let j = seat.jt[i] + 1; j < h; j++) A[j * w + i] = dt - (G.Y(j) - seat.topS[i]) * 3;
      for (let j = seat.jb[i] - 1; j >= 0; j--) A[j * w + i] = db + (seat.botS[i] - G.Y(j)) * 1.5;
    }
  };
  seat.shape = F.L4
    ? (A) => {
        L4.hold(G, A, seat.jt, seat.jb, 0.3);
        shape(A);
      }
    : shape;
  HF.L4 = F.L4;
  const o = generate(HF, site, { shape, seed: 300, hero: 1, mean: 0.2 });
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        u = G.U(i);
      const t = Math.max(sstep(16, 2, E[k] + 3 * vnoise(G.Y(j) / 5, u / 5)), 0.4 * sstep(78, 92, u));
      o.alb[k * 3] *= 1.15 * (1.04 + 0.12 * t);
      o.alb[k * 3 + 1] *= 1.15 * (1.01 + 0.03 * t);
      o.alb[k * 3 + 2] *= 1.15 * (0.97 - 0.1 * t);
      o.rough[k] = 0.95;
    }
  const SK = new Float32Array(G.n);
  for (let i = 0; i < w; i++) {
    let s = -1e9;
    for (let j = h - 1; j >= 0; j--) {
      const k = j * w + i,
        d = o.D[k];
      s -= cell * 0.9;
      SK[k] = sat((s - d) / 0.8);
      if (d > s) s = d;
    }
  }
  for (let i = 0; i < M.w; i++) {
    const u = M.U(i);
    if (u < H.u0 || u > H.u1) continue;
    for (let j = 0; j < M.h; j++) {
      const y = M.Y(j);
      if (y < H.y0 || y > H.y1) continue;
      const wt = sample(G, W, u, y),
        k = j * M.w + i;
      if (wt > 0) {
        const hd = Math.min(
          sample(G, o.D, u, y),
          sample(G, o.D, u + 0.4, y),
          sample(G, o.D, u - 0.4, y),
          sample(G, o.D, u, y + 0.4),
          sample(G, o.D, u, y - 0.4),
        );
        let d = mix(out.D[k], hd - 1.2, sstep(0.1, 0.5, wt));
        if (edgeAt(u, d) < 0.5) d = Math.min(out.D[k], hd - 0.4);
        if (edgeAt(u, d) > 0.4) out.D[k] = d;
      }
    }
  }
  return {
    o,
    seat,
    G,
    W,
    bake: () =>
      bakePiece(o, site, {
        step: 2,
        seat,
        heightAt,
        name: 'escarpment-east',
        tol: 0.05,
        tolAt: (u) => (u < 70 ? 2.5 : 1),
        bare: true,
        hero: 1,
        occ: SK,
        seed: (y) => sample(M, light.S, H.u0, y),
        keep: (u, y) =>
          sample(G, W, u, y) > 0.05 ||
          (u > H.u0 + 10 &&
            u < H.u1 - 2 &&
            y > seat.botS[Math.round((u - G.u0) / cell)] + 6 &&
            y < seat.topS[Math.round((u - G.u0) / cell)] - 3),
      }),
  };
}
