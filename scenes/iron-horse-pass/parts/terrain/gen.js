//
import * as L from '../../world/layout0.js';
import { FALLS } from '../../world/geo/site0.js';
import { ledgeEarly } from './ledge/early.js';
import { genRange } from './range/gen.js';
import { rangeQuery } from './range/query.js';
import { SH, SV } from './range/frame.js';
import { F32, boxBlur, upsample, downsample, sortByHeight, tileAt, ss } from './range/grid.js';
import { incise, flowMFD } from './range/erode.js';
import { gradients } from './range/surface.js';
import { mix, clamp, sat, rand } from './range/rutil.js';
import { shapeBed, reachBoulders } from './reach.js';
import { shapeCrests } from './crests.js';
import { shapeGorge, inGorge, gorgeX, gorgeHalf, gorgeLevel, gorgeClear } from './gorge.js';
import { SWARD } from './sward.js';
import { shapeBay, bayColour, bayLoose } from './bay.js';
import { sampleGrid } from '../../core/util.js';
import { crossBoulders } from './cross.js';
import { shapeCross, coverCross } from './chasm-seam.js';
import { shapeDeep, coverDeep } from './scarp4/scarp-ground.js';
import { shapeShelf, coverShelf } from './shelf/ground.js';
import { shapeAscent, coverAscent } from './ascentland/ground.js';
import { shapeVast, vastWater, vRiverX, vRiverY, vRiverHalf, inRiver } from './vast.js';
import { coverVast, paintRange, VKEYS, packCover } from './vastcover.js';
import { shoulderAt, early, macro, shape, info, riv, across, warpZ, LEDGE_RUNS, TA, TB } from './form.js';

const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const srgb = new Uint8Array(1024).map((_, i) => {
  const c = i / 1023;
  return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
});
const enc = (c) => srgb[c <= 0 ? 0 : c >= 1 ? 1023 : (c * 1023) | 0];
const DEF = {
  rock: [0.25, 0.24, 0.228],
  scree: [0.24, 0.232, 0.22],
  soil: [0.115, 0.092, 0.07],
  meadow: [0.175, 0.14, 0.08],
  litter: [0.14, 0.1, 0.06],
  snow: [0.84, 0.86, 0.89],
  gravel: [0.27, 0.26, 0.245],
  ballast: [0.165, 0.155, 0.145],
};
//
export const GAIN = { rock: 1.35, grass: 1.15 };

function shadowSweep(h, n, cell, outer) {
  const sd = L.SUN_DIR,
    ax = Math.abs(sd[0]) >= Math.abs(sd[2]);
  const a = ax ? sd[0] : sd[2],
    b = ax ? sd[2] : sd[0],
    dir = a > 0 ? 1 : -1,
    f = b / Math.abs(a),
    jb = f >= 0 ? 1 : -1,
    ff = Math.abs(f);
  const drop = (cell * Math.hypot(1, f) * sd[1]) / Math.hypot(sd[0], sd[2]);
  const S = F32(n * n),
    idx = (i, j) => (ax ? j * n + i : i * n + j);
  for (let q = 0; q < n; q++) {
    const i = dir > 0 ? n - 1 - q : q,
      ni = i + dir;
    for (let j = 0; j < n; j++) {
      const k = idx(i, j),
        j2 = j + jb;
      if (q === 0 || j2 < 0 || j2 >= n) S[k] = outer ? outer(k, cell) : -1e4;
      else {
        const k0 = idx(ni, j),
          k1 = idx(ni, j2),
          s0 = Math.max(S[k0], h[k0]),
          s1 = Math.max(S[k1], h[k1]);
        S[k] = s0 + (s1 - s0) * ff - drop;
      }
    }
  }
  return S;
}

export const palette = (ALB) => {
  const C = { ...DEF };
  for (const k in DEF) if (ALB[k]) C[k] = ALB[k];
  return C;
};
export function landRange(withDetail = true, baked = null) {
  genRange.baked = baked;
  genRange.shape = (h, n, x0, cell) => {
    if (cell < 8) return;
    for (let j = 0; j < n; j++) {
      const z = (x0 + j * cell) * SH;
      if (Math.abs(z) > 950) continue;
      for (let i = 0; i < n; i++) {
        const x = -(x0 + i * cell) * SH;
        if (Math.abs(x) > 950) continue;
        const k = j * n + i;
        h[k] = macro(x, z, h[k] * SV) / SV;
      }
    }
  };
  genRange.early = (h, e, hiW, n, x0, cell) => {
    const W = F32(n * n);
    for (let j = 0; j < n; j++) {
      const z = (x0 + j * cell) * SH;
      if (Math.abs(z) > 5600) continue;
      for (let i = 0; i < n; i++) {
        const x = -(x0 + i * cell) * SH,
          r = Math.hypot(x, z);
        if (r > 5600 || r < 600) continue;
        const k = j * n + i,
          w = early(r),
          b = h[k],
          v = macro(x, z, b * SV, false) / SV - b;
        const o = v * w;
        h[k] = b + o;
        e[k] += o;
        W[k] = w * ss(20, 120, o);
        hiW[k] *= 1 - ss(50, 200, o);
      }
    }
    return W;
  };
  return genRange(1, withDetail);
}
export const KEYS = ['rock', 'scree', 'gully', 'earth', 'lock', 'turf', 'bay'];
export const MAPS = ['geo', 'maskA', 'maskB', 'maskC', 'albedo'];

//

//
export function shapeRows(R, gi, j0, j1) {
  const { n, half } = L.GRIDS[gi],
    N = n * n,
    cell = (2 * half) / n;
  const X = (i) => -half + (i + 0.5) * cell;
  const Q = rangeQuery(R),
    range = (x, z) => Q.heightAt(-x / SH, z / SH) * SV;
  const M = (j1 - j0) * n,
    H = F32(M);
  const I = {};
  for (const c of KEYS) I[c] = F32(M);
  for (let j = j0; j < j1; j++) {
    const z = X(j);
    for (let i = 0; i < n; i++) {
      const x = X(i),
        k = (j - j0) * n + i;
      if (gi === 2) {
        H[k] = range(x, z);
        continue;
      }
      H[k] = shape(x, z, range(x, z), gi === 0);
      I.rock[k] = info.rock;
      I.scree[k] = info.scree;
      I.gully[k] = info.gully;
      I.earth[k] = Math.max(info.road, 0.7 * Math.max(info.fill, info.cut * (1 - info.rock)));
      I.lock[k] = Math.max(info.lock, info.road);
      I.turf[k] = info.turf;
    }
  }
  return { H, I };
}

export function inciseGrid(gi, H, I) {
  const { n, half } = L.GRIDS[gi],
    N = n * n,
    cell = (2 * half) / n;
  const X = (i) => -half + (i + 0.5) * cell;
  //
  if (gi < 2) {
    const m = 512,
      sub = downsample(H, n, 2),
      s0 = F32(m * m),
      lk = downsample(I.lock, n, 2),
      ea = downsample(I.earth, n, 2);
    s0.set(sub);
    const hard = F32(m * m),
      mask = F32(m * m);
    const lowR = gi ? 0.3 : 0.4;
    for (let k = 0; k < m * m; k++) {
      const x = X((k % m) * 2),
        z = X(((k / m) | 0) * 2),
        t = tileAt(TA, x / (cell * 3), z / (cell * 3));
      hard[k] = sat(0.6 + 0.3 * t);
      mask[k] =
        (1 - sat(lk[k] * 3)) *
        (1 - sat(ea[k] * 4)) *
        lowR *
        ss(-0.3, 1.2, tileAt(TA, x / (cell * 2) + 200, z / (cell * 2) + 90) + (gi && z > 300 ? -0.6 : 0.3));
    }
    incise(sub, m, cell * 2, 2, gi ? 0.05 : 0.02, hard, 300, 5 + gi, mask);
    const d = F32(m * m);
    for (let k = 0; k < m * m; k++) d[k] = clamp(sub[k] - s0[k], -cell, cell * 0.5);
    const d1 = boxBlur(d, m, 1, 1),
      db = boxBlur(d, m, 6, 2),
      D2 = F32(m * m);
    for (let k = 0; k < m * m; k++) D2[k] = (d1[k] - 0.8 * db[k]) * mask[k];
    const U = upsample(D2, m, 2, false);
    for (let k = 0; k < N; k++) H[k] += U[k] * (1 - I.lock[k]);
  }
  const V = shapeVast(gi, H, n, half);
  shapeCross(gi, H, V, n, half);
  shapeShelf(gi, H, V, n, half);
  shapeAscent(gi, H, V, n, half);
  shapeDeep(gi, H, n, half);
  coverVast(gi, H, V, I, n, half);
  coverCross(gi, H, V, I, n, half);
  coverShelf(gi, H, V, I, n, half);
  coverAscent(gi, H, V, I, n, half);
  coverDeep(gi, H, I, n, half);
  ledgeEarly(gi, H, I, n, half);
  for (let k = 0; k < N; k++) {
    const w = I.vw[k];
    if (w <= 0) continue;
    const q = 1 - w;
    I.rock[k] = I.rock[k] * q + I.vrock[k] * w;
    I.scree[k] = I.scree[k] * q + I.vscree[k] * w;
    I.gully[k] = I.gully[k] * q + ss(0.5, 0.9, I.vfl[k]) * w;
    I.earth[k] *= q;
    I.turf[k] *= q;
    I.lock[k] = I.lock[k] * q + I.vlock[k] * w;
  }
  return { H, I };
}

//
export function edgeGrid(gi, H, I, outer, boulders) {
  const { n, half } = L.GRIDS[gi],
    N = n * n,
    cell = (2 * half) / n;
  const X = (i) => -half + (i + 0.5) * cell;
  if (outer)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const e = Math.min(i, j, n - 1 - i, n - 1 - j);
        if (e >= 96) {
          i = n - 97;
          continue;
        }
        const k = j * n + i,
          oc = (2 * outer.half) / outer.n,
          o = sampleGrid(outer, outer.heights, X(i), X(j));
        H[k] = o + (H[k] - o) * ss((1.5 * oc) / cell, 96, e);
      }
  if (gi === 0) {
    I.bay = F32(N);
    crossBoulders(H, n, half, cell, boulders);
  }
  if (false) {
    I.bay = shapeBay(H, I, n, half, cell);
    shapeBed(H, n, half, cell);
    const Rn = rand(91);
    //
    const spots = [];
    const put = (z, o, r, up) => {
      const hw = riv(z, 2);
      spots.push([z, clamp(o, -hw * 1.02, hw * 1.02), r, up]);
    };
    const kx = (z) => 1 / across(z, 1);
    const surf = (z, o) => {
      //
      let w = z;
      for (let q = 0; q < 4; q++) w += z - warpZ(w, o);
      return w;
    };
    for (const G of LEDGE_RUNS) {
      if (G.fall) {
        spots.push(null, null);
        continue;
      }
      if (G.z < -192 || Rn() < 0.3) continue;
      const side = Rn() < 0.5 ? -1 : 1,
        cnt = 2 + ((Rn() * 3) | 0),
        o0 = side * G.hw * (0.35 + 0.5 * Rn());
      for (let q = 0; q < cnt; q++)
        put(
          surf(G.z1, o0) + 2 + Rn() * 3.5 + q * 0.8,
          o0 + (Rn() - 0.5) * 4.5,
          q ? 0.8 + Rn() * 0.7 : 1.4 + Rn() * 0.6,
          0.35 + 0.6 * Rn(),
        );
    }
    for (let z = 64; z < 225; z += 10 + Rn() * 14) {
      const side = Rn() * 2 - 1;
      put(z, side * riv(z, 2), 1 + Rn(), 0.4 + 0.6 * Rn());
      if (Rn() < 0.5) put(z + 2.5, side * riv(z, 2) + 1.5, 0.9, 0.4);
    }
    shapeCrests(H, I, n, half, cell, LEDGE_RUNS, riv, across, warpZ);
    const stamp = (z, off, r, up, rnd) => {
      if (rnd === Rn && Math.abs(z) < 10) return;
      const x = riv(z, 0) + off * kx(z),
        y = riv(warpZ(z, off), 1) + up,
        an = rnd() * 3;
      boulders.push({ pos: [x, y - r * (rnd === Rn ? 0.7 : 1), z], r });
      const i0 = Math.floor((x + half) / cell),
        j0 = Math.floor((z + half) / cell),
        E = Math.ceil((r * 1.4) / cell);
      for (let j = j0 - E; j <= j0 + E; j++)
        for (let i = i0 - E; i <= i0 + E; i++) {
          const a = X(i) - x,
            b = X(j) - z,
            u = (a * Math.cos(an) + b * Math.sin(an)) / (r * 1.25),
            v = (b * Math.cos(an) - a * Math.sin(an)) / (r * 0.9);
          const q = Math.max(Math.abs(u), Math.abs(v) * 0.95, (Math.abs(u) + Math.abs(v)) * 0.75),
            top = y - 0.25 * r * (u + 0.4) - Math.max(0, q - 0.5) * r * 1.8;
          const k = j * n + i;
          if (rnd !== Rn) {
            H[k] = Math.max(H[k], Math.min(top, riv(warpZ(X(j), across(X(j), X(i) - riv(X(j), 0))), 1) - 0.12));
            continue;
          }
          if (top > H[k]) {
            H[k] = top;
            I.rock[k] = 1;
            I.lock[k] = 1;
          }
        }
    };
    //
    for (const p of spots) {
      if (p) stamp(...p, Rn);
      else Rn();
    }
    //
    const Rx = rand(977);
    for (const [z, off, r, up] of reachBoulders(boulders)) stamp(z, off, r, up, Rx);
  }
  const H0 = null;
  if (H0)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const e = Math.min(i, j, n - 1 - i, n - 1 - j);
        if (e >= 64) {
          i = n - 65;
          continue;
        }
        const k = j * n + i;
        if (H[k] === H0[k]) continue;
        H[k] = sampleGrid(outer, outer.heights, X(i), X(j)) * (1 - ss(12, 64, e)) + H[k] * ss(12, 64, e);
      }
}

//
export function gridFields(gi, H, I, outer) {
  const { n, half } = L.GRIDS[gi],
    N = n * n,
    cell = (2 * half) / n;
  const X = (i) => -half + (i + 0.5) * cell;
  const dep = F32(N);
  let flow;
  //
  const W = F32(N).fill(-1e9);
  if (gi < 2)
    for (let j = 0; j < n; j++) {
      const z = X(j);
      if (!inRiver(z)) continue;
      const rx = vRiverX(z),
        ry = vRiverY(z),
        hw = vRiverHalf(z) + Math.max(6, cell * 1.5);
      for (let i = Math.max(0, Math.floor((rx - hw + half) / cell)); i < n && X(i) < rx + hw; i++) W[j * n + i] = ry;
    }
  const { gx, gz, sl } = gradients(H, n, cell);
  const ord = sortByHeight(H);
  flow = flowMFD(H, n, cell, ord, true);
  if (gi < 2) {
    //
    const off = [1, -1, n, -n];
    const fl = F32(N);
    for (let q = N - 1; q >= 0; q--) {
      const k = ord[q],
        i = k & (n - 1);
      if (i < 1 || i > n - 2 || k < n || k > N - n - 1) continue;
      let f = fl[k] + (sl[k] > 1.5 ? 0.2 : 0);
      if (f < 0.05) continue;
      let best = k;
      for (const o of off) if (H[k + o] < H[best]) best = k + o;
      if (sl[k] < 0.85) {
        const put = Math.min(f, 0.3);
        dep[k] = put;
        f -= put;
      }
      fl[k + best] += f * 0.98;
    }
  }
  const depB = gi < 2 ? boxBlur(dep, n, 2, 1) : dep;
  const b1 = boxBlur(H, n, gi === 0 ? 8 : 3, 1);
  const b2 = gi < 2 ? upsample(boxBlur(downsample(H, n, 4), n / 4, gi === 0 ? 8 : 4, 2), n / 4, 4, false) : b1;
  const shd = shadowSweep(H, n, cell, outer ? (k) => sampleGrid(outer, outer.shadow, X(k % n), X((k / n) | 0)) : null);
  return { gi, H, I, W, gx, gz, sl, flow, depB, b1, b2, shd };
}

//
export function sliceFields(F, j0, j1) {
  const n = L.GRIDS[F.gi].n,
    a = j0 * n,
    b = j1 * n,
    o = { gi: F.gi, I: {} };
  for (const c of ['H', 'W', 'gx', 'gz', 'sl', 'flow', 'depB', 'b1', 'b2', 'shd']) o[c] = F[c].slice(a, b);
  for (const c of ['rock', 'scree', 'gully', 'earth', 'lock', 'turf', 'bay', ...VKEYS]) o.I[c] = F.I[c].slice(a, b);
  return o;
}
export function maskRows(F, R, C, j0, j1) {
  const { gi, H, I, W, gx, gz, sl, flow, depB, b1, b2, shd } = F;
  const { n, half } = L.GRIDS[gi],
    N = n * n,
    cell = (2 * half) / n;
  const X = (i) => -half + (i + 0.5) * cell;
  const src = gi === 2 ? R.far : R.mid;
  const rIdx = (x, z) =>
    clamp(Math.round((-x / SH - src.x0) / src.cell), 0, 1023) +
    1024 * clamp(Math.round((z / SH - src.x0) / src.cell), 0, 1023);
  const M4 = (j1 - j0) * n * 4;
  const gA = new Uint8Array(M4),
    mA = new Uint8Array(M4),
    mB = new Uint8Array(M4),
    mC = new Uint8Array(M4),
    alb = new Uint8Array(M4);
  const pen = [0.6, 3, 12][gi],
    cr = pen * 6;
  const l0 = Math.log(cell * cell) + 3;
  const col = [0, 0, 0];
  for (let j = j0; j < j1; j++) {
    const z = X(j),
      ng = inRiver(z),
      rx = vRiverX(z),
      ry = vRiverY(z),
      hw = vRiverHalf(z);
    for (let i = 0; i < n; i++) {
      const x = X(i),
        k = (j - j0) * n + i,
        o = k * 4,
        y = H[k],
        s = sl[k];
      const il = 1 / Math.sqrt(s * s + 1);
      const rq = rIdx(x, z) * 4;
      let rock = src.m0[rq] / 255,
        scree = Math.max(src.m0[rq + 1], src.m0[rq + 2]) / 255,
        forest = src.m0[rq + 3] / 255,
        snow = src.m1[rq] / 255,
        gul = src.m1[rq + 1] / 255,
        wet = src.m1[rq + 3] / 255,
        soil = 0.15,
        ao = src.g0[rq + 3] / 255;
      const bay = bayLoose(I.bay[k], x, z),
        vw = I.vw[k];
      if (vw > 0) {
        rock = mix(rock, I.vrock[k], vw);
        scree = mix(scree, Math.max(I.vscree[k], I.vgrav[k]), vw);
        forest = mix(forest, I.vfor[k], vw);
        snow = mix(snow, ss(850, 1000, y) * (1 - ss(0.9, 1.5, s)), vw);
        gul = mix(gul, I.vfl[k], vw);
        wet *= 1 - vw;
        ao = mix(ao, 0.85, vw);
      }
      let near = 0,
        tone = 0.5,
        bed = 0,
        sward = 0.5;
      //
      if (src.thin && Math.abs(x) + Math.abs(z) > 1400)
        forest *= 1 - (1 - vw) * ss(1400, 1700, Math.hypot(x, z)) * ss(0.6, 0.9, tileAt(TB, x / 2.5, z / 2.5));
      if (gi < 2) {
        near = gi === 0 ? 1 : (1 - ss(250, 1100, Math.hypot(x + 100, z - 50))) * (1 - ss(250, 450, y));
        const cav = clamp((b1[k] - y) / (gi === 0 ? 0.8 : 3), -1.5, 1.5),
          cb = clamp((b2[k] - y) / (gi === 0 ? 4 : 14), -1.5, 1.5);
        const a = tileAt(TA, x / 1.3, z / 1.3),
          b = tileAt(TB, x / 0.6, z / 0.6);
        const fl = sat((Math.log(flow[k] + 1) - l0) / 6);
        let rk = Math.max(
          ss(1.0, 1.35, s + 0.15 * b - 0.25 * cav + 0.15 * a),
          I.rock[k] * ss(0.3, 0.7, s + 0.4 * cav * -1 + (I.lock[k] > 0.9 ? 1 : 0.3)),
        );
        if (vw > 0) rk = mix(rk, Math.max(I.vrock[k], ss(1.4, 1.8, s + 0.15 * b)), vw);
        //
        rk = Math.max(rk, (1 - vw) * ss(0.9, 1.4, -cav - 0.5 * cb + 0.5 * a + s) * ss(0.35, 0.6, s));
        let sc =
          Math.max(ss(0.12, 0.3, depB[k] + 0.1 * b) * (cav > -0.5 ? 1 : 0.5), I.scree[k] * ss(-0.6, 0.6, b + cav)) *
          (1 - rk);
        const e = Math.abs(x - rx) - hw,
          above = y - ry;
        if (vw > 0) {
          sc = mix(sc, Math.max(I.vscree[k], I.vgrav[k]) * (1 - rk), vw);
          bed = I.vgrav[k] * vw;
        }
        if (e < 40 && ng) {
          bed = (1 - ss(0.3, 1.6, above + 0.5 * b)) * (1 - ss(10, 30, e));
          if (z > -230 && z < 300) {
            rk = Math.max(rk, bed * 0.6);
          }
          sc = Math.max(sc, bed * (1 - rk));
        }
        let wt = e < 25 ? (1 - ss(0, 1.8, above)) * (1 - ss(8, 20, e)) : 0;
        rk *= 1 - sat(I.earth[k] * 1.5);
        sc *= 1 - sat(I.earth[k] * 2);
        if (I.turf[k] > 0) {
          const tk = I.turf[k] * (1 - ss(1.6, 2.6, s + 0.35 * b));
          rk *= 1 - 0.95 * tk;
          sc *= 1 - tk;
        }
        const so = sat(
          0.1 +
            0.2 * b +
            0.15 * ss(0.6, 1.0, s) +
            0.25 * cav * fl +
            (I.earth[k] > 0.9 ? 1 : 0.2 * sat(I.earth[k] + 0.4 * b)) +
            0.3 * I.gully[k],
        );
        const g2 = Math.max(I.gully[k], ss(0.6, 1.0, fl) * ss(0.15, 0.4, s) * ss(0.2, 0.8, cav));
        rock = mix(rock, rk, near);
        scree = mix(scree, sc, near);
        gul = mix(gul, g2, near);
        wet = mix(wet, Math.max(wt, 0.4 * fl * sat(cav)), near);
        soil = mix(0.15, so, near);
        ao = mix(
          ao,
          clamp(1 - 0.25 * Math.max(0, cav) - 0.25 * Math.max(0, cb), 0.45, 1) * (0.6 + 0.4 * ao),
          Math.max(near, vw),
        );
        //
        tone = sat(0.5 + 0.25 * a + 0.2 * b + 0.25 * cb - 0.4 * (gz[k] < 0 ? -gz[k] : 0));
        //
        const sunF = (-gx[k] * L.SUN_DIR[0] + L.SUN_DIR[1] - gz[k] * L.SUN_DIR[2]) * il;
        const sw1 = tileAt(TA, x / 0.22 + 170, z / 0.22 + 61),
          sw2 = tileAt(TB, x / 0.17 + 33, z / 0.17 + 140);
        sward =
          0.5 +
          0.5 *
            Math.tanh(0.9 * sw1 + 0.55 * sw2 + 0.6 * cav + 0.5 * cb + 0.5 * fl + 0.8 * I.gully[k] - 1.2 * (sunF - 0.4));
        if (x < -150 && x > -600 && z < 20 && z > -450) forest = Math.max(forest, shoulderAt(x, z) * (1 - vw));
        forest = Math.max(forest, 0.7 * I.turf[k]);
        forest *= 1 - rock;
        if (Math.max(Math.abs(x), Math.abs(z)) < 200) forest *= mix(0.6, 1, vw);
        //
        if (I.bay[k] > 0 && bay < I.bay[k]) {
          rock = mix(rock, 1, I.bay[k] - bay);
          scree *= 1 - (I.bay[k] - bay);
          forest *= 1 - (I.bay[k] - bay);
        }
        if (bay > 0) {
          rock *= 1 - bay;
          scree *= 1 - bay;
          wet *= 1 - bay;
          forest *= 1 - bay;
          soil *= 1 - 0.8 * bay;
          sward = mix(sward, 0.15, bay);
        }
      }
      const grass = Math.max(0, 1 - rock - scree) * (1 - soil),
        so = Math.max(0, 1 - rock - scree) * soil;
      gA[o] = u8(0.5 + 0.5 * -gx[k] * il);
      gA[o + 1] = u8(0.5 + 0.5 * -gz[k] * il);
      gA[o + 2] = u8(0.5 + (y - shd[k]) / (2 * cr));
      gA[o + 3] = u8(ao);
      mA[o] = u8(rock);
      mA[o + 1] = u8(scree);
      mA[o + 2] = u8(so);
      mA[o + 3] = u8(wet);
      mB[o] = u8(gul);
      mB[o + 1] = u8(snow);
      mB[o + 2] = u8(forest);
      mB[o + 3] = u8(tone);
      mC[o] = u8(near);
      mC[o + 1] = u8(I.earth[k]);
      mC[o + 2] = u8(bed);
      mC[o + 3] = u8(sward);
      const dk = 1 - 0.4 * wet,
        lit = forest * 0.5;
      //
      const lush = ss(0.3, 0.85, sward),
        scrub = 0.15 + 0.7 * ss(0.7, 0.9, sward) * (1 - (gi < 2 ? sat(I.earth[k]) : 0));
      for (let c = 0; c < 3; c++) {
        let gc = C.meadow[c] * [0.85, 0.95, 0.85][c] * (1 - lit) + [0.06, 0.06, 0.03][c] * lit;
        if (near > 0)
          gc = mix(gc, mix(mix(SWARD.dry[c], SWARD.lush[c], lush), SWARD.shrub[c] * 1.2, scrub) * 0.95, near);
        let v =
          (C.rock[c] * mix(0.58, 0.75, near) * rock +
            C.scree[c] * mix(0.65, 0.8, near) * scree +
            C.soil[c] * so +
            gc * grass) *
          dk;
        col[c] = v + (C.snow[c] * 0.9 - v) * snow;
        alb[o + c] = enc(col[c]);
      }
      if (bay > 0) {
        const q = bayColour();
        for (let c = 0; c < 3; c++) alb[o + c] = enc(mix(col[c], q[c] * 0.8, bay));
      }
      if (W[k] > y) {
        alb[o] = 60;
        alb[o + 1] = 68;
        alb[o + 2] = 68;
      }
      alb[o + 3] = 255;
    }
  }
  return { geo: gA, maskA: mA, maskB: mB, maskC: mC, albedo: alb };
}

export function assemble(F, maps) {
  const { n, half } = L.GRIDS[F.gi];
  return {
    ...(F.I.ledge ? { ledge: F.I.ledge } : {}),
    ...(F.gi === 0 ? { bay: F.I.bay } : {}),
    vast: F.I.vw,
    vcover: packCover(F.I, n, half),
    n,
    half,
    heights: F.H,
    albedo: maps.albedo,
    water: F.W,
    geo: maps.geo,
    maskA: maps.maskA,
    maskB: maps.maskB,
    maskC: maps.maskC,
    shadow: F.shd,
    clearRange: [0.6, 3, 12][F.gi] * 6,
  };
}

export function generate(ALB = {}, baked = null) {
  const C = palette(ALB),
    R = landRange(true, baked);
  const grids = [null, null, null],
    boulders = [],
    Fs = [];
  let outer = null;
  for (let gi = 2; gi >= 0; gi--) {
    const n = L.GRIDS[gi].n,
      { H, I } = shapeRows(R, gi, 0, n);
    inciseGrid(gi, H, I);
    edgeGrid(gi, H, I, outer, boulders);
    const F = (Fs[gi] = gridFields(gi, H, I, outer));
    outer = { n, half: L.GRIDS[gi].half, heights: F.H, shadow: F.shd };
  }
  paintVast(R, Fs);
  for (let gi = 2; gi >= 0; gi--) grids[gi] = assemble(Fs[gi], maskRows(Fs[gi], R, C, 0, L.GRIDS[gi].n));
  return { grids, range: R, boulders };
}
export const paintVast = (R, Fs) =>
  paintRange(
    R,
    [1, 2].map((gi) => ({ ...L.GRIDS[gi], heights: Fs[gi].H, I: Fs[gi].I })),
  );
//
function vastBoulders(H, n, half, cell, boulders) {
  const Rn = rand(4242),
    X = (i) => -half + (i + 0.5) * cell;
  for (let z = -230; z < 230; z += 6 + Rn() * 14) {
    if (Math.abs(z) < 12) continue;
    const hw = vRiverHalf(z),
      side = Rn() < 0.5 ? -1 : 1,
      o = side * hw * (0.3 + 0.75 * Rn()),
      r = 0.9 + 1.6 * Rn() * Rn(),
      up = 0.3 + 0.8 * Rn();
    const x = vRiverX(z) + o,
      y = vRiverY(z) + up,
      an = Rn() * 3;
    boulders.push({ pos: [x, y - r * 0.7, z], r });
    const i0 = Math.floor((x + half) / cell),
      j0 = Math.floor((z + half) / cell),
      E = Math.ceil((r * 1.4) / cell);
    for (let j = Math.max(0, j0 - E); j <= Math.min(n - 1, j0 + E); j++)
      for (let i = Math.max(0, i0 - E); i <= Math.min(n - 1, i0 + E); i++) {
        const a = X(i) - x,
          b = X(j) - z,
          u = (a * Math.cos(an) + b * Math.sin(an)) / (r * 1.25),
          v = (b * Math.cos(an) + a * Math.sin(an)) / (r * 0.9);
        const q = Math.max(Math.abs(u), Math.abs(v) * 0.95, (Math.abs(u) + Math.abs(v)) * 0.75),
          top = y - 0.25 * r * (u + 0.4) - Math.max(0, q - 0.5) * r * 1.8,
          k = j * n + i;
        if (top > H[k]) H[k] = top;
      }
  }
}
