//
//
//
import * as L from '../../layout.js';
import * as site from '../../world/geo/site.js';
import { boxBlur, downsample, ss, tileAt } from './range/grid.js';
import { clamp, sat } from './range/rutil.js';
import { TA, TB } from './form.js';

//
export const FLOOR = { scale: 1.0, shrub: 0.09, red: 0.06, soil: 0.04, tussock: 0.5, wear: 1.0 };
const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

export function makeFloor(g) {
  const n = 512,
    f = g.n / n,
    half = g.half,
    cell = (2 * half) / n,
    N = n * n;
  const X = (i) => -half + (i + 0.5) * cell;
  const H = downsample(g.heights, g.n, f);
  const ch = (A, c) => {
    const o = new Float32Array(N);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) o[j * n + i] = A[(j * f * g.n + i * f) * 4 + c] / 255;
    return o;
  };
  const rock = ch(g.maskA, 0),
    scree = ch(g.maskA, 1),
    soil0 = boxBlur(ch(g.maskA, 2), n, 3, 1),
    gul = boxBlur(ch(g.maskB, 0), n, 4, 1),
    sw = boxBlur(ch(g.maskC, 3), n, 4, 1);
  const bare = new Float32Array(N);
  for (let k = 0; k < N; k++) bare[k] = rock[k] + scree[k];
  const rim = boxBlur(bare, n, 4, 2),
    b1 = boxBlur(H, n, 3, 1),
    b2 = boxBlur(H, n, 10, 2);
  //
  const dist = new Float32Array(N).fill(99),
    along = new Float32Array(N),
    side = new Float32Array(N);
  let s0 = L.TRACK_S_MIN,
    s1 = L.TRACK_S_MAX;
  for (const p of site.PORTALS || []) {
    if (p.dir > 0) s1 = Math.min(s1, p.s);
    else s0 = Math.max(s0, p.s);
  }
  const toe = site.ROADBED?.ballastHalf ?? 2.1,
    R = 16,
    E = Math.ceil(R / cell);
  for (let s = s0; s <= s1; s += 1) {
    if (L.TRESTLE && s > L.TRESTLE.sStart && s < L.TRESTLE.sEnd) continue;
    const p = L.trackPos(s),
      t = L.trackTangent(s),
      ci = ((p[0] + half) / cell) | 0,
      cj = ((p[2] + half) / cell) | 0;
    if (ci < -E || cj < -E || ci > n + E || cj > n + E) continue;
    for (let j = Math.max(0, cj - E); j <= Math.min(n - 1, cj + E); j++)
      for (let i = Math.max(0, ci - E); i <= Math.min(n - 1, ci + E); i++) {
        const dx = X(i) - p[0],
          dz = X(j) - p[2],
          d = Math.sqrt(dx * dx + dz * dz),
          k = j * n + i;
        if (d < dist[k] && Math.abs(H[k] - p[1]) < 6) {
          dist[k] = d;
          along[k] = s;
          side[k] = -dx * t[2] + dz * t[0] > 0 ? 1 : -1;
        }
      }
  }
  //
  const fT = new Float32Array(N),
    fS = new Float32Array(N),
    fR = new Float32Array(N),
    fD = new Float32Array(N),
    fW = new Float32Array(N),
    fL = new Float32Array(N),
    fN = new Float32Array(N);
  const sc = 1 / FLOOR.scale,
    sun = L.SUN_DIR;
  //
  const nz = (T, x, z, size, o) =>
    tileAt(T, (x / size) * (T === TA ? 128 : 64) * sc + o, (z / size) * (T === TA ? 128 : 64) * sc + o * 1.7);
  //
  const hs = (i, j, o) => {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(o, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const cellv = (x, z, size, o) => {
    const u = (x / size) * sc,
      v = (z / size) * sc,
      ci = Math.floor(u),
      cj = Math.floor(v);
    let d1 = 9,
      d2 = 9,
      a = 0,
      b = 0;
    for (let q = -1; q <= 1; q++)
      for (let p = -1; p <= 1; p++) {
        const I = ci + p,
          J = cj + q,
          r = hs(I, J, o),
          dx = I + 0.1 + 0.8 * r - u,
          dz = J + 0.1 + 0.8 * hs(I, J, o + 1) - v,
          d = Math.sqrt(dx * dx + dz * dz) * (0.8 + 0.4 * hs(I, J, o + 2));
        if (d < d1) {
          d2 = d1;
          b = a;
          d1 = d;
          a = hs(I, J, o + 3);
        } else if (d < d2) {
          d2 = d;
          b = hs(I, J, o + 3);
        }
      }
    const e = 0.5 * (1 - ss(0, 0.7, d2 - d1));
    return (a + (b - a) * e) * 2 - 1;
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        x = X(i),
        z = X(j);
      const gx = (b1[i < n - 1 ? k + 1 : k] - b1[i ? k - 1 : k]) / (2 * cell),
        gz = (b1[j < n - 1 ? k + n : k] - b1[j ? k - n : k]) / (2 * cell),
        sl = Math.hypot(gx, gz);
      const cb = clamp((b2[k] - H[k]) / 1.5, -1.5, 1.5);
      const lit = (-gx * sun[0] + sun[1] - gz * sun[2]) / Math.hypot(gx, 1, gz);
      const wx = x + 1.5 * nz(TA, x, z, 14, 11),
        wz = z + 1.5 * nz(TA, x, z, 14, 211);
      const n1 = nz(TA, x, z, 24, 77),
        n2 = nz(TA, z, x, 26, 300),
        n3 = nz(TA, x, -z, 30, 150),
        n4 = nz(TA, wx, wz, 10, 40);
      const c1 = cellv(wx, wz, 9, 10),
        c2 = cellv(wz, wx, 3.5, 20),
        c3 = cellv(wx, -wz, 6, 30),
        c4 = cellv(-wx, wz, 5, 40),
        c5 = cellv(wz, -wx, 2.5, 50);
      const d = dist[k] - toe,
        moist = (sw[k] - 0.5) * 0.5 + 0.2 * cb + 0.15 * gul[k];
      fN[k] = n4;
      fL[k] = 1 - ss(0.5, 0.9, sl);
      //
      let w = 0;
      if (dist[k] < 90) {
        const al = along[k],
          o = side[k] * 90;
        const reach = (0.9 + 0.9 * tileAt(TA, al * 4 + o, 50 + o) + 0.4 * n4) * FLOOR.wear;
        w = ss(reach + 0.8, reach - 0.6, d);
      }
      fW[k] = w;
      const near = ss(0.5, 4, d);
      fS[k] =
        0.5 +
        0.1 * n1 +
        0.1 * c1 +
        0.1 * c2 +
        0.1 * c5 +
        0.06 * n4 +
        0.08 * moist +
        FLOOR.shrub -
        0.2 * (1 - near) -
        0.3 * ss(0.9, 1.4, sl);
      fR[k] = 0.5 + 0.12 * n3 + 0.14 * c3 + 0.14 * c5 + 0.1 * (lit - 0.3) + FLOOR.red;
      fD[k] =
        0.5 +
        0.12 * n2 +
        0.2 * c4 +
        0.1 * c5 +
        0.1 * n4 -
        0.08 * cb +
        0.1 * ss(0.8, 1.5, sl) +
        0.3 * rim[k] +
        0.12 * (soil0[k] - 0.15) +
        FLOOR.soil -
        0.2;
      fT[k] = 0.5 + 0.1 * nz(TA, x, z, 16, 450) + 0.1 * c2 + 0.12 * moist + FLOOR.tussock - 0.5;
    }
  const A = new Uint8Array(N * 4),
    B = new Uint8Array(N * 4),
    occ = new Float32Array(N);
  const lit = new Float32Array(N),
    gold = new Float32Array(N);
  const splat = (F, x, z, r, a) => {
    const fx = (x + half) / cell - 0.5,
      fz = (z + half) / cell - 0.5,
      e = Math.ceil((r * 1.3) / cell);
    for (let j = Math.max(0, (fz | 0) - e); j <= Math.min(n - 1, (fz | 0) + e); j++)
      for (let i = Math.max(0, (fx | 0) - e); i <= Math.min(n - 1, (fx | 0) + e); i++) {
        const q = (((i - fx) ** 2 + (j - fz) ** 2) * cell * cell) / (r * r);
        if (q < 1.6) F[j * n + i] += a * Math.exp(-2 * q);
      }
  };
  const compose = () => {
    for (let k = 0; k < N; k++) {
      const o = k * 4,
        l = sat(lit[k]) * fL[k],
        w = fW[k];
      const s = sat(fS[k] - 0.25 * l),
        d = sat(fD[k]);
      A[o] = u8(fT[k] - 0.5 * l - 0.6 * w);
      A[o + 1] = u8(s - 0.6 * w);
      A[o + 2] = u8(fR[k]);
      A[o + 3] = u8(Math.max(d, w));
      B[o] = u8((l + 0.12 * fN[k] * sat(l * 4)) * (1 - w));
      B[o + 1] = u8(w);
      B[o + 2] = u8(1 - Math.exp(-occ[k]));
      B[o + 3] = u8(gold[k] / Math.max(lit[k], 0.05));
    }
  };
  compose();
  const out = { tussock: 0, shrub: 0, red: 0, soil: 0, litter: 0, wear: 0, gold: 0 };
  const F = {
    n,
    half,
    A,
    B,
    out,
    version: 0,
    trees: false,
    onChange: null,
    inside: (x, z) => Math.abs(x) < half - 2 && Math.abs(z) < half - 2,
    at(x, z) {
      const i = clamp(((x + half) / cell) | 0, 0, n - 1),
        j = clamp(((z + half) / cell) | 0, 0, n - 1),
        o = (j * n + i) * 4;
      out.tussock = A[o] / 255;
      out.shrub = A[o + 1] / 255;
      out.red = A[o + 2] / 255;
      out.soil = A[o + 3] / 255;
      out.litter = B[o] / 255;
      out.wear = B[o + 1] / 255;
      out.gold = B[o + 3] / 255;
      return out;
    },
    addTrees(forest) {
      if (F.trees || !forest?.trees) return;
      F.trees = true;
      const wd = L.WIND || [0, 0, 0],
        wl = Math.hypot(wd[0], wd[2]) || 1;
      for (const t of forest.trees) {
        if (t.skip || t.species === 'log' || t.species === 'snag' || !F.inside(t.x, t.z) || t.height < 3) continue;
        const r = clamp(t.height * 0.24, 1.5, 7),
          x = t.x + (wd[0] / wl) * r * 0.3,
          z = t.z + (wd[2] / wl) * r * 0.3;
        splat(lit, x, z, r, 1.1);
        if (/larch/.test(t.species || '')) splat(gold, x, z, r, 1.1);
        splat(occ, t.x, t.z, 1 + t.height * 0.05, 0.8);
      }
      F.commit();
    },
    shade: (x, z, r, a) => splat(occ, x, z, r, a),
    commit() {
      compose();
      F.version++;
      F.onChange?.();
    },
  };
  return F;
}
