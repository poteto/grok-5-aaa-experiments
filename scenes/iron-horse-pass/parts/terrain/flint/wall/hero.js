//
//
import { makeGrid, sample } from './frame.js';
import { clamp, sat, mix, sstep, rng, vnoise, blur } from './util.js';
import { edgeAt } from './bound.js';
import * as surface from './surface.js';
import { bakePiece } from './bake.js';

export const HERO = { u0: 76, u1: 104, y0: -76, y1: -18, cell: 0.07 };

//
function split(G, r, o) {
  const { w, h, cell } = G,
    id = new Int32Array(G.n),
    L = [];
  const all = new Int32Array(G.n);
  for (let k = 0; k < G.n; k++) all[k] = k;
  const rec = (C, P, lvl) => {
    const size = Math.sqrt(C.length) * cell;
    let cx = 0,
      cy = 0;
    const st = Math.max(1, C.length >> 7);
    let m = 0;
    for (let q = 0; q < C.length; q += st) {
      const k = C[q];
      cx += k % w;
      cy += (k / w) | 0;
      m++;
    }
    cx = G.u0 + (cx / m) * cell;
    cy = G.y0 + (cy / m) * cell;
    if (C.length < 30 || size < P.stop * r.r(0.75, 1.35) || lvl > 16) {
      const n = L.length;
      L.push({ ...P, cx, cy, size });
      for (let q = 0; q < C.length; q++) id[C[q]] = n;
      return;
    }
    let best,
      bs = -1;
    for (const [a0, wt] of o.sets) {
      const a = a0 + P.rot + r.g() * 0.13,
        nx = -Math.sin(a),
        ny = Math.cos(a);
      let lo = 1e9,
        hi = -1e9;
      for (let q = 0; q < C.length; q += st) {
        const k = C[q],
          v = ((k % w) * nx + ((k / w) | 0) * ny) * cell;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      const sc = wt * Math.pow(hi - lo, 1.1) * (0.3 + 1.4 * r()) * (Math.abs(ny) > 0.7 && size > 11 ? 0.15 : 1);
      if (sc > bs) {
        bs = sc;
        best = [nx, ny, lo, hi];
      }
    }
    const [nx, ny, lo, hi] = best,
      c = mix(lo, hi, r() < 0.5 ? r.r(0.2, 0.45) : r.r(0.55, 0.8)),
      ph = r() * 50;
    const A = new Int32Array(C.length),
      B = new Int32Array(C.length);
    let na = 0,
      nb = 0;
    for (let q = 0; q < C.length; q++) {
      const k = C[q],
        x = (k % w) * cell,
        y = ((k / w) | 0) * cell,
        s = x * ny - y * nx;
      //
      const jg = o.jog * (Math.floor(vnoise(s / (size * 0.4) + ph, ph) * 3) / 3) * Math.min(1.6, size / 5);
      if (x * nx + y * ny - c - jg < 0) A[na++] = k;
      else B[nb++] = k;
    }
    if (na < 8 || nb < 8) {
      const n = L.length;
      L.push({ ...P, cx, cy, size });
      for (let q = 0; q < C.length; q++) id[C[q]] = n;
      return;
    }
    rec(A.subarray(0, na), o.child(P, size, -1, ny), lvl + 1);
    rec(B.subarray(0, nb), o.child(P, size, 1, ny), lvl + 1);
  };
  rec(all, o.root, 0);
  return { id, L };
}

//
const NOSES = [
  [82, -12, 8, 1.8, 5],
  [86, -25, 8, 1.8, 5],
];

export function heroForm(F, out, S, site, light, H = HERO) {
  const G = makeGrid(H.u0, H.u1, H.y0, H.y1, H.cell),
    { w, h, n, cell } = G,
    M = F.G;
  const f32 = () => new Float32Array(n);
  const D = f32(),
    T = f32(),
    lim = new Float32Array(n * 2).fill(4),
    cw = f32(),
    cleft = f32(),
    bench = f32(),
    id = new Uint8Array(n),
    W = f32(),
    E = f32(),
    O = f32(),
    TN = f32();
  const topS = new Float32Array(w),
    botS = new Float32Array(w),
    jt = new Int32Array(w),
    jb = new Int32Array(w);
  for (let i = 0; i < w; i++) {
    const u = G.U(i);
    topS[i] = Math.min(F.top(u) - 0.4, H.y1 - 1.5);
    botS[i] = Math.max(F.bot(u) + 1, H.y0 + 3 + 1.5 * vnoise(u / 5, 3));
    jt[i] = clamp(Math.floor((topS[i] - G.y0) / cell), 10, h - 10);
    jb[i] = clamp(Math.ceil((botS[i] - G.y0) / cell), 8, h - 20);
  }
  const C0 = makeGrid(H.u0 - 12, H.u1 + 12, H.y0 - 8, H.y1 + 8, 1),
    env = new Float32Array(C0.n);
  for (let i = 0; i < C0.w; i++) {
    const u = C0.U(i),
      cy = F.SV.cy(u) - 2;
    for (let j = 0; j < C0.h; j++) {
      const y = C0.Y(j);
      env[j * C0.w + i] = site.ts(u, Math.min(y, cy)) - Math.max(0, y - cy) * 0.3;
    }
  }
  const envS = blur(env, C0.w, C0.h, 3, 2),
    ev = (u, y) => sample(C0, envS, u, y);
  const r = rng(H.seed || 4244),
    sets = [
      [1.4, 1.0],
      [1.85, 0.25],
      [0.18, 0.7],
      [-0.4, 0.4],
    ];
  //
  const Q = makeGrid(H.u0, H.u1, H.y0, H.y1, cell * 2);
  const big = split(Q, r, {
    sets,
    jog: 0.7,
    root: { stop: 6, rot: 0, off: 0, tx: 0, ty: 0, tn: 0, fam: 0, face: 0, tilt: 0.5 },
    child: (P, s, sg, ny) => {
      const k = Math.min(1.7, 0.3 + s / 8),
        across = Math.abs(ny) > 0.7;
      const fresh = s < 20 && s > 8 && !P.set;
      return {
        set: P.set || fresh,
        face: fresh || r() < 0.12 ? r() : P.face,
        tilt: fresh ? r() : P.tilt,
        stop: fresh ? (r() < 0.6 ? r.r(7.5, 10.5) : r.r(3.2, 5.5)) : P.stop,
        rot: P.rot * 0.7 + r.g() * 0.08,
        fam: fresh ? r() : P.fam,
        //
        off:
          P.off * 0.8 +
          (across
            ? (sg < 0 ? 1 : -1) * r.r(0.15, 0.7) * k * (r() < 0.8 ? 1 : -0.6)
            : sg * r.r(0.15, 0.9) * k * (r() < 0.5 ? 1 : -1)),
        tx: P.tx * 0.7 + r.g() * 0.15,
        ty: P.ty * 0.7 + r.g() * 0.1,
        tn: P.tn * 0.7 + r.g() * 0.06,
      };
    },
  });
  const NS = NOSES.map(([u, y, ht, reach, wd]) => ({ u, y, ht, wd, reach }));
  for (const b of big.L) {
    const gx = (ev(b.cx + 2, b.cy) - ev(b.cx - 2, b.cy)) / 4,
      gy = (ev(b.cx, b.cy + 2) - ev(b.cx, b.cy - 2)) / 4;
    b.d = ev(b.cx, b.cy) + 0.8 + clamp(b.off, -1.8, 2.0);
    //
    const f = b.face,
      tl = b.tilt;
    if (f < 0.36) {
      b.gx = gx * 0.3 + b.tx * 0.6;
      b.gy = gy * 0.35 + b.ty * 0.5;
    } else if (f < 0.7) {
      b.gx = gx - mix(0.35, 0.65, tl) + b.tx * 0.3;
      b.gy = gy * 0.4 + b.ty * 0.5;
    } else {
      b.gx = gx * 0.6 + b.tx * 0.5;
      b.gy = gy - mix(0.3, 0.55, tl);
    }
    b.ridge = r() < 0.3 ? r.r(-0.4, 0.4) * b.size : 99;
    b.rk = r.r(0.35, 0.6);
    b.ilk = sat(0.5 + 1.6 * vnoise(b.cy / 7 + b.cx / 30, 4.4) + 0.5 * (r() - 0.5));
    for (const N of NS) {
      const dx = b.cx - N.u,
        dy = N.y - b.cy;
      if (dy < -4 || dy > N.ht + 3 || dx < -24 || dx > 8) continue;
      const sh = sample(M, light.S, b.cx, b.cy);
      //
      if (dx < -N.wd) {
        b.d = Math.min(b.d, Math.max(ev(b.cx, b.cy) - 1.5, sh - 1.2));
        continue;
      }
      if (dy < 0 || dy > N.ht) continue;
      const v = Math.min(ev(b.cx, b.cy) + 5, sh + N.reach) - Math.max(0, dx) * 0.6;
      if (dx < 0.5) {
        b.d = v + r.r(-0.3, 0.3);
        b.gx = r.r(0.05, 0.25);
        b.gy = r.r(-0.9, -0.6);
        b.ridge = 99;
      } else b.d = Math.max(b.d, v);
    }
  }
  //
  const sm = split(Q, r, {
    sets,
    jog: 0.15,
    root: { stop: 2.2, rot: 0.03, off: 0 },
    child: (P, s, sg, ny) => ({
      stop: s < 9 && s > 4.5 ? r.r(1.5, 3.2) : P.stop,
      rot: P.rot,
      off: (Math.abs(ny) > 0.7 ? -sg : sg * (r() < 0.5 ? 1 : -1)) * r.r(0.02, 0.09),
    }),
  });
  for (const b of sm.L) {
    b.tx = r.g() * 0.16;
    b.ty = r.g() * 0.14 - 0.03;
    b.tn = r.g() * 0.06;
    b.on = r() < 0.45 ? 1 : 0.15;
  }
  const B = new Int32Array(n);
  for (let j = 0; j < h; j++) {
    const y = G.Y(j),
      qj = Math.min(Q.h - 1, j >> 1) * Q.w;
    for (let i = 0; i < w; i++) {
      const u = G.U(i),
        k = j * w + i,
        q = qj + Math.min(Q.w - 1, i >> 1);
      const t = Math.max(-66, sample(M, F.T, u, y));
      T[k] = t;
      const e = Math.max(edgeAt(u, t), edgeAt(u, t + 3) - 1.5);
      E[k] = e;
      const b = big.L[(B[k] = big.id[q])],
        s = sm.L[sm.id[q]],
        x = u - b.cx,
        yy = y - b.cy;
      W[k] =
        sstep(H.u0, H.u0 + 6, u + 1.5 * vnoise(y / 6, 1)) *
        sstep(H.u1, H.u1 - 5, u) *
        sstep(botS[i], botS[i] + 5, y) *
        sstep(0.4, 2.2 + 2.5 * b.fam, e) *
        sstep(0, 2.5, topS[i] - y);
      let d = b.d + b.gx * x + b.gy * yy;
      if (x > b.ridge) d -= (x - b.ridge) * b.rk;
      const calm = b.stop > 7 ? 0.4 : 1;
      d += (s.off + clamp(s.tx * (u - s.cx) + s.ty * (y - s.cy), -0.3, 0.3)) * s.on * calm;
      const base = ev(u, y),
        room = sat((e - 1 + 9 * (b.ilk - 0.45)) / 8) * sstep(H.u1 - 1, H.u1 - 9, u);
      O[k] =
        base +
        (clamp(d - base, -3, 6) + (b.ilk - 0.4) * 3 * sstep(16, 8, e)) *
          mix(0.2, 1, room) *
          sstep(0, 8, topS[i] - y + 2);
      TN[k] = b.tn + s.tn * calm;
    }
  }
  //
  for (let j = 2; j < h - 2; j++)
    for (let i = 3; i < w - 3; i++) {
      const k = j * w + i,
        b = B[k];
      if (b !== B[k + 3] && big.L[b].fam > 0.7) {
        O[k] -= 0.35;
        O[k - 1] -= 0.2;
        cleft[k] = 1;
      }
    }
  //
  const ce = 1.6 * cell,
    cws = 2.4 * cell,
    cu = 1.8 * cell,
    cdn = 3 * cell;
  for (let j = 0; j < h; j++) {
    const b = j * w;
    for (let i = 1; i < w; i++) if (O[b + i] < O[b + i - 1] - ce) O[b + i] = O[b + i - 1] - ce;
    for (let i = w - 2; i >= 0; i--) if (O[b + i] < O[b + i + 1] - cws) O[b + i] = O[b + i + 1] - cws;
  }
  for (let i = 0; i < w; i++) {
    for (let j = 1; j < h; j++) {
      const k = j * w + i;
      if (O[k] < O[k - w] - cu) {
        O[k] = O[k - w] - cu;
        bench[k] = 1;
      }
    }
    for (let j = h - 2; j >= 0; j--) {
      const k = j * w + i;
      if (O[k] < O[k + w] - cdn) O[k] = O[k + w] - cdn;
    }
  }
  const hold = (k, d) => {
    const q = big.L[B[k]].ilk,
      l = 0.4 + Math.max(0, E[k] - 6 + 6 * q) * (0.3 + 1.0 * q);
    return clamp(d, T[k] - l, T[k] + l + 0.4);
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      D[k] = mix(sample(M, out.D, G.U(i), G.Y(j)), hold(k, O[k]), W[k]);
    }
  const C = {
    scars: [[80, -20, 2, 4, 0.4, 0.35]],
    tan: [
      [84, -14, 3, 6, 0.7],
      [88, -36, 3, 6, 0.6],
      [78, -40, 3, 6, 0.5],
    ],
    seeps: [
      [79, null, 0.8, 40, 1.0],
      [86, null, 0.9, 45, 1.2],
      [91, -16, 0.7, 30, 0.9],
      [83, -28, 0.7, 25, 0.9],
    ],
    broken: [
      [80, -16, 4, 8, 0.6],
      [85, -24, 4, 8, 0.6],
      [82, -40, 6, 6, 0.6],
      [90, -46, 5, 8, 0.6],
    ],
    seams: [],
    rim: [],
    falls: [],
    groves: [],
  };
  const at = (A, u) => A[clamp(Math.round((u - G.u0) / cell), 0, w - 1)];
  const HF = {
    G,
    D,
    T,
    id,
    lim,
    cw,
    cleft,
    bench,
    masses: [{ name: 'hero', age: 0.8, calm: 0.72, warm: 0.6, tone: 0, slab: 0.6, turf: 0 }],
    C,
    top: (u) => at(topS, u),
    bot: (u) => at(botS, u),
  };
  const shape = (A) => {
    for (let i = 0; i < w; i++) {
      const u = G.U(i);
      for (let j = jb[i]; j <= jt[i]; j++) {
        const k = j * w + i,
          y = G.Y(j),
          m = sample(M, out.D, u, y),
          wt = W[k];
        //
        const eg = sstep(0.5, 1.8 + 9 * (1 - big.L[B[k]].ilk), E[k]);
        let d = mix(T[k] - 0.6, hold(k, A[k]), eg);
        d = mix(
          m - 0.5,
          d,
          Math.max(sstep(0, 0.5, wt), u > H.u0 + 8 && y > botS[i] + 5 && y < topS[i] - 2.5 && u < H.u1 - 1 ? 1 : 0),
        );
        const e = edgeAt(u, d);
        if (e < 1.5) d = mix(d, T[k] - 0.6, sstep(1.5, 0.3, e));
        A[k] = d;
      }
      const dt = A[jt[i] * w + i],
        db = A[jb[i] * w + i];
      for (let j = jt[i] + 1; j < h; j++) A[j * w + i] = dt - (G.Y(j) - topS[i]) * 3;
      for (let j = jb[i] - 1; j >= 0; j--) A[j * w + i] = db + (botS[i] - G.Y(j)) * 1.5;
    }
  };
  const seat = { jt, jb, topS, botS, shape, edge: () => 1, rimVeg: new Float32Array(w), turf: new Float32Array(w) };
  return { HF, seat, W, E, TN };
}

export function buildHero(F, out, S, site, heightAt, light, H = HERO) {
  const { HF, seat, W, E, TN } = heroForm(F, out, S, site, light, H);
  const o = surface.generate(HF, site, { shape: seat.shape, seed: 300, scale: 3.5, hero: 1, mean: 0.2 });
  const G = HF.G,
    M = F.G,
    { w, h, cell } = G;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        u = G.U(i),
        g = 1 + TN[k];
      //
      const t = Math.max(sstep(16, 2, E[k] + 3 * vnoise(G.Y(j) / 5, u / 5)), 0.4 * sstep(78, 92, u));
      o.alb[k * 3] *= g * 1.15 * (1.04 + 0.12 * t);
      o.alb[k * 3 + 1] *= g * 1.15 * (1.01 + 0.03 * t);
      o.alb[k * 3 + 2] *= g * 1.15 * (0.97 - 0.1 * t);
      o.rough[k] = 0.95;
      o.wet[k] = 0;
    }
  //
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
