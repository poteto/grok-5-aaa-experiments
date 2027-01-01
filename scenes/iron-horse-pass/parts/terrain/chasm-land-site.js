//
import * as L from '../../layout.js';
import * as V from '../../world/geo/vast.js';
import { LAND } from '../../world/geo/chasm-land.js';
import { eastW } from '../../world/geo/forge-seam.js';
import { live, plain, frame, trackXZ, railY } from './ledge/site.js';
import { edgeDist } from './ledge/edge.js';
import { clamp, sat, mix, ss, bil, blur, noise, norm, rand } from './ledge/kit.js';
import { coarseField } from './range/rutil.js';
import { holdAt } from './chasm-land-form.js';
import { inCut } from './flint-gorge-cut.js';
import { kept as deepKept, lowerWet } from './scarp4/mix-drop-fit.js';

const X = V.CROSS,
  P = X.chasm;

function maxf(A, nx, nz, r, sg) {
  const t = new Float32Array(A.length),
    o = new Float32Array(A.length);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      let m = -1e9;
      for (let d = -r; d <= r; d++) m = Math.max(m, sg * A[j * nx + clamp(i + d, 0, nx - 1)]);
      t[j * nx + i] = m;
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      let m = -1e9;
      for (let d = -r; d <= r; d++) m = Math.max(m, t[clamp(j + d, 0, nz - 1) * nx + i]);
      o[j * nx + i] = sg * m;
    }
  return o;
}

export function landEarly(gi, H, I, n, half) {
  if (gi !== 0 || !I.vrock || !P) return false;
  const t0 = performance.now();
  try {
    const cell = (2 * half) / n,
      [cx, cz] = X.at,
      F0 = LAND.fall;
    const lim = half - 36;
    const bx0 = Math.max(-lim, cx - 84),
      bx1 = Math.min(lim, cx + 190),
      bz0 = Math.max(-lim, F0.z0 - 80),
      bz1 = Math.min(lim, 170);
    const i0 = Math.floor((bx0 + half) / cell),
      j0 = Math.floor((bz0 + half) / cell);
    const nx = (Math.floor((bx1 + half) / cell) - i0) & ~1,
      nz = (Math.floor((bz1 + half) / cell) - j0) & ~1,
      N = nx * nz;
    const G = { nx, nz, x0: -half + (i0 + 0.5) * cell, z0: -half + (j0 + 0.5) * cell, cell, i0, j0 };
    const F = () => new Float32Array(N);
    const cut = (A) => {
      const o = F();
      if (A) for (let j = 0; j < nz; j++) o.set(A.subarray((j + j0) * n + i0, (j + j0) * n + i0 + nx), j * nx);
      return o;
    };
    const H0 = cut(I && H),
      rock0 = cut(I.vrock),
      scree0 = cut(I.vscree),
      forest0 = cut(I.vfor),
      grav0 = cut(I.vgrav);
    const X_ = (i) => G.x0 + i * cell,
      Z_ = (j) => G.z0 + j * cell;
    const S = coarseField(nx, nz, 8, (i, j) => frame(X_(i), Z_(j))[0]),
      Lat = coarseField(nx, nz, 8, (i, j) => frame(X_(i), Z_(j))[1]);
    const Rail = F(),
      E = F(),
      WY = F(),
      W = F().fill(-1e4),
      Hold = F(),
      Allow = F(),
      Up = F(),
      Down = F(),
      Room = F(),
      Lap = F();
    const river = new Float32Array(nz * 4);
    for (let j = 0; j < nz; j++) {
      const z = Z_(j),
        rx = V.riverX(z),
        ry = V.riverY(z),
        rh = V.riverHalf(z),
        cc = 1 / Math.hypot(1, (V.axis(z + 40, 1) - V.axis(z - 40, 1)) / 80);
      river.set([rx, ry, rh, cc], j * 4);
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i,
          d = (X_(i) - rx) * cc,
          e = Math.abs(d) - rh;
        E[k] = e;
        Rail[k] = railY(S[k]);
        WY[k] = e < 20 ? V.riverY(X.warp(z, d)) : ry;
        if (e < 6 && WY[k] > H0[k]) W[k] = WY[k];
      }
    }
    const Edge = coarseField(nx, nz, 8, (i, j) => (X_(i) < 10 ? -edgeDist(X_(i), Z_(j)) : 40));
    const n1 = noise(771),
      n2 = noise(772);
    const wob = coarseField(nx, nz, 8, (i, j) => n1.n2(X_(i) / 40, Z_(j) / 40));
    const col = coarseField(nx, nz, 4, (i, j) => n2.fbm(X_(i) / 22, Z_(j) / 22, 3) * 2.2);
    const H4 = blur(H0, nx, nz, 6, 2),
      H12 = blur(H0, nx, nz, 20, 2);
    //
    const q = 4,
      mx = Math.ceil(nx / q),
      mz = Math.ceil(nz / q),
      C = new Float32Array(mx * mz);
    for (let j = 0; j < mz; j++) for (let i = 0; i < mx; i++) C[j * mx + i] = H0[j * q * nx + i * q];
    const hiC = maxf(C, mx, mz, 5, 1),
      loC = maxf(C, mx, mz, 5, -1);
    const up = (A) =>
      coarseField(nx, nz, q, (i, j) => A[Math.min(mz - 1, (j / q) | 0) * mx + Math.min(mx - 1, (i / q) | 0)]);
    const HI = up(blur(hiC, mx, mz, 1)),
      LO = up(blur(loC, mx, mz, 1));
    const P0 = Math.floor(P.s0) - 20,
      PN = Math.ceil(P.s1 - P.s0) + 60,
      prof = new Float32Array(PN),
      hw = new Float32Array(PN);
    for (let i = 0; i < PN; i++) {
      const p = trackXZ(P0 + i);
      prof[i] = bil(G, H0, p[0], p[2]);
      hw[i] = holdAt(P0 + i);
    }
    const cov = F(),
      rock = F(),
      scree = F(),
      turf = F(),
      trees = F().fill(1),
      fresh = F(),
      dmg = F(),
      flow = F(),
      id = F(),
      tone = F().fill(0.5),
      amp = F(),
      wet = F();
    const want = F();
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i,
          x = X_(i),
          z = Z_(j),
          s = S[k],
          l = Lat[k],
          al = Math.abs(l),
          h = H0[k],
          w = wob[k] * 14;
        const rel = HI[k] - LO[k],
          ed = Edge[k];
        let a =
          ss(4, 16, Math.min(i, j, nx - 1 - i, nz - 1 - j) * cell + w * 0.5) *
          ss(2, 6, Math.min(i, j, nx - 1 - i, nz - 1 - j) * cell);
        a *= ss(-8, 0, ed + w * 0.3);
        if (x < -40) a *= eastW(x - 6, z);
        a *= Math.max(ss(P.s0 - 6, P.s0, s), ss(20, 35, -l));
        a *= 1 - ss(P.s1 - 10, P.s1 + 5, s + w);
        //
        if (l < 0) a *= Math.max(1 - ss(30, 50, -l + w), 1 - ss(45, 70, E[k] + w));
        Allow[k] = a;
        const hh = holdAt(s),
          on = ss(P.s0 - 4, P.s0, s) * (1 - ss(P.s1, P.s1 + 4, s));
        const open = Math.max(
          ss(P.span[0] + 1.2, P.span[0] + 2.2, s) * (1 - ss(P.span[1] - 2.2, P.span[1] - 1.2, s)),
          0.6 * ss(P.span2[0] + 3, P.span2[0] + 7, s) * (1 - ss(P.span2[1] - 7, P.span2[1] - 3, s)),
        );
        const hd = (Hold[k] = (1 - ss(hh, hh + 3, al)) * on * (1 - open));
        //
        let wt = (1 - ss(0.5, 4, h - WY[k])) * (1 - ss(3, 12, E[k]));
        for (const f of P.falls) {
          const drop = f.y0 - f.y1,
            dz = z - (f.z0 + f.z1) / 2,
            side = Math.max(0, E[k]);
          const t = sat((f.y0 - h) / drop);
          const reach = (0.25 + 0.9 * t) * drop + 4;
          const along = dz < 0 ? ss(-14 - drop * 0.3, -4, dz) : 1 - ss(drop * 0.6, drop * 1.8 + 10, dz);
          if (deepKept && f === P.falls[1]) {
            wt = Math.max(wt, lowerWet(f, h, dz, side));
            continue;
          }
          wt = Math.max(wt, along * (1 - ss(reach * 0.4, reach, side)) * (1 - ss(f.y0 + 2, f.y0 + 14, h)));
        }
        wet[k] = wt;
        const core = 1 - ss(40, 70, E[k] + w);
        const steep = ss(7, 14, rel);
        let v = Math.max(
          steep * ss(0.2, 0.6, rock0[k] + 0.5 * core + 0.3),
          hd * on,
          core * ss(-2, 2, E[k]) * (l > -70 ? 1 : 0.5),
          ss(0.3, 0.6, scree0[k]) * steep,
        );
        want[k] = v * a;
        const free = 1 - hd;
        amp[k] = mix(0.5, 2 + 3.5 * ss(8, 35, rel), free) * a;
        Room[k] = amp[k];
        Up[k] = 0;
        Down[k] = 0;
      }
    const wantB = blur(want, nx, nz, 8, 2);
    //
    const R = rand(4242),
      scars = [];
    const at = (A, x, z) => bil(G, A, x, z),
      kk = (x, z) =>
        clamp(Math.round((z - G.z0) / cell), 0, nz - 1) * nx + clamp(Math.round((x - G.x0) / cell), 0, nx - 1);
    const cand = [];
    for (let t = 0; t < 3000; t++) {
      const x = mix(G.x0 + 10, G.x0 + nx * cell - 10, R()),
        z = mix(G.z0 + 10, G.z0 + nz * cell - 10, R()),
        k = kk(x, z);
      if (wantB[k] < 0.8 || Hold[k] > 0.1 || E[k] < 4) continue;
      const rel = HI[k] - LO[k];
      if (rel < 16) continue;
      const gx = at(H12, x + 6, z) - at(H12, x - 6, z),
        gz = at(H12, x, z + 6) - at(H12, x, z - 6),
        gl = Math.hypot(gx, gz) || 1;
      const ox = -gx / gl,
        oz = -gz / gl;
      cand.push({ x, z, rel, ox, oz, sc: rel + 15 * oz + 8 * R() + (Lat[k] > 0 ? 10 : 0) });
    }
    cand.sort((a, b) => b.sc - a.sc);
    for (const c of cand) {
      if (scars.length >= 9) break;
      if (scars.some((s) => Math.hypot(s.p[0] - c.x, s.p[2] - c.z) < 38)) continue;
      let fx = c.x,
        fz = c.z;
      for (let t = 0; t < 50; t++) {
        const gx = (at(H4, fx + 3, fz) - at(H4, fx - 3, fz)) / 6,
          gz = (at(H4, fx, fz + 3) - at(H4, fx, fz - 3)) / 6,
          g = Math.hypot(gx, gz);
        if ((g < 0.6 && t > 3) || g < 0.05) break;
        const nx_ = fx - (gx / g) * 1.5,
          nz_ = fz - (gz / g) * 1.5;
        if (at(E, nx_, nz_) < 4) break;
        fx = nx_;
        fz = nz_;
      }
      const y = at(H0, c.x, c.z),
        fy = at(H0, fx, fz),
        i = scars.length;
      scars.push({
        p: [c.x, y, c.z],
        n: norm([c.ox, 0.4, c.oz]),
        foot: [fx, fy, fz],
        w: 8 + 8 * R(),
        h: Math.max(6, y - fy),
        vol: c.rel * 15 * (i < 3 ? 2 : 0.6),
        age: i < 2 ? 0.15 + i * 0.2 : 0.6 + 0.4 * R(),
        kind: 'fall',
      });
    }
    const gIn = F(),
      lush = F(),
      imp = [V.riverX(F0.z1), F0.z1];
    for (let j = 2; j < nz - 2; j++)
      for (let i = 2; i < nx - 2; i++) {
        const k = j * nx + i,
          x = X_(i),
          z = Z_(j),
          h = H0[k];
        const sl = Math.hypot(H4[k + 2] - H4[k - 2], H4[k + 2 * nx] - H4[k - 2 * nx]) / (4 * cell);
        let fr = 0,
          tl = 0;
        for (const s of scars) {
          const dx = x - s.p[0],
            dz = z - s.p[2];
          if (Math.abs(dx) > 60 || Math.abs(dz) > 60) continue;
          if (s.age < 0.5) fr = Math.max(fr, 1 - ss(s.w * 0.5, s.w, Math.hypot(dx, dz)));
          const ex = x - s.foot[0],
            ez = z - s.foot[2],
            al = ex * s.n[0] + ez * s.n[2],
            ac = -ex * s.n[2] + ez * s.n[0];
          tl = Math.max(
            tl,
            (1 - ss(4, 9 + al * 0.5, Math.abs(ac) + 3 * col[k])) * ss(-8, -2, al) * (1 - ss(14, 26, al)),
          );
        }
        fresh[k] = fr;
        {
          const di = Math.max(0, Math.hypot(Math.max(0, Math.abs(x - imp[0]) - F0.half * 0.6), (z - imp[1]) * 0.8));
          lush[k] = ss(18, 32, di) * mix(1, 0.4, ss(70, 120, di));
        }
        const above = h - WY[k] + 30 * ss(10, 30, E[k]);
        const c = wantB[k] > 0.5 && above > -0.5 && E[k] > -1.5 ? 1 : 0;
        cov[k] = c;
        gIn[k] = wantB[k] * ss(-6, -1, E[k]);
        dmg[k] = sat(0.4 + 0.7 * col[k] + fr * 0.4);
        scree[k] = sat(Math.max(scree0[k] * 0.6, tl) * (1 - ss(0.7, 1.0, sl)) * (1 - Hold[k]));
        if (!c) continue;
        turf[k] =
          (1 - ss(0.5, 0.9, sl)) *
          ss(-0.1, 0.4, col[k] + 0.6 * (1 - rock0[k]) - Hold[k] - fr - wet[k]) *
          (1 - scree[k]);
        rock[k] = sat(1 - scree[k] - turf[k]);
        trees[k] = Math.max(turf[k] * 0.7, forest0[k] * (1 - rock[k])) * (1 - Hold[k]) * ss(16, 30, Math.abs(Lat[k]));
        flow[k] = sat((H12[k] - H4[k]) / 4);
        tone[k] = sat(0.5 + wob[k]);
        id[k] = sat(0.5 + col[k] * 0.5);
      }
    const site = {
      ...G,
      N,
      H0,
      H4,
      H12,
      S,
      Lat,
      Rail,
      E,
      WY,
      W,
      Hold,
      Allow,
      Up,
      Down,
      Room,
      Edge,
      Lap,
      rock0,
      scree0,
      forest0,
      grav0,
      river,
      cross: { s0: P.s0, s1: P.s1, span: P.span.slice(0, 2), riverS: P.riverS, waterY: P.waterY },
      P0,
      prof,
      half: hw,
      sun: norm(L.SUN_DIR),
    };
    const form = {
      H: H0.slice(),
      cov,
      rock,
      scree,
      turf,
      trees,
      fresh,
      dmg,
      flow,
      id,
      tone,
      scars,
      amp,
      wet,
      gIn,
      col,
      HI,
      LO,
      lush,
      chasm: 1,
    };
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (!cov[k]) continue;
        const o = (j + j0) * n + i + i0;
        I.vw[o] = 1;
        I.vrock[o] = rock[k];
        I.vscree[o] = scree[k];
        I.vgrav[o] = 0;
        I.vfor[o] = Math.min(Math.max(I.vfor[o], 0.35 * trees[k]), trees[k]);
        I.vmead[o] = 0;
        if (I.vava) I.vava[o] = 0;
        if (I.vledge) I.vledge[o] = trees[k] * 0.8;
        if (I.vstat) I.vstat[o] = Math.min(I.vstat[o] || 0.6, 0.6);
      }
    //
    site.E0 = E.slice();
    form.grid = G;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (E[k] > 3 && E[k] < 20 && inCut(X_(i), Z_(j))) E[k] = 20;
      }
    I.ledge = { site: plain(site), form, ms: performance.now() - t0 };
  } catch (e) {
    console.warn('chasm land: form failed', e?.stack || e);
    I.ledge = { err: String(e?.stack || e) };
  }
  return true;
}
