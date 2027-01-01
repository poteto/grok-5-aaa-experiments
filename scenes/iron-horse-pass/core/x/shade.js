//
//
//
//
import { CACHE, DETAIL, GDETAIL, layerH } from '../config.js';
import { PATCH, detH } from '../lit/route.js';
import * as LAY from '../../layout.js';
import { riverX, riverY } from '../../world/geo/vast.js';
import { lookInit } from './gladelook.js';

export const FILL = {
  field: 0.9, //
  ground: 0.5, //
  floor: 0.03, //
  lo: 0.06,
  hi: 0.24, //
  tint: [0.9, 1.0, 1.16],
  dir: [0.35, 0.85, 0.4], //
  form: 0.5,
};

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const Z0 = -900,
  Z1 = 260;

//
export function gorgeFill(x, y, z) {
  if (z < Z0 || z > Z1) return 0;
  const along = sm(Z0, -600, z) * (1 - sm(60, Z1, z));
  const d = x - riverX(z),
    wide = 60 * sm(-150, -500, z);
  const across = d < 0 ? 1 - sm(260 + wide, 420 + wide, -d) : 1 - sm(110 + wide, 240 + wide, d);
  if (across <= 0) return 0;
  return along * across * (1 - sm(70, 150, y - riverY(z)));
}

const done = new WeakSet();

export function fillLight(L, K = FILL) {
  if (!L?.fields || !L.bases || (!L.det && !L.gdet)) return L; //
  const GN = 512,
    GHALF = LAY.GRIDS.map((g) => g.half);
  const dl = Math.hypot(...K.dir),
    D = K.dir.map((v) => (v / dl) * K.form),
    T = K.tint;
  const need = (y) => 1 - sm(K.lo, K.hi, y);
  const liftF = (a, o, w) => {
    const y = 0.25 * a[o] + 0.5 * a[o + 1] + 0.25 * a[o + 2],
      n = need(y) * w;
    if (n <= 0.002) return;
    const g = K.field * n,
      f = K.floor * n;
    for (let c = 0; c < 3; c++) {
      const add = a[o + c] * g * T[c] + f * T[c];
      a[o + c] += add;
      for (let k = 0; k < 3; k++) a[o + 4 + k * 4 + c] = a[o + 4 + k * 4 + c] * (1 + 0.5 * g) + add * D[k];
    }
  };
  const liftG = (a, o, w) => {
    const y = 0.25 * a[o] + 0.5 * a[o + 1] + 0.25 * a[o + 2],
      n = need(y) * w;
    if (n <= 0.002) return;
    for (let c = 0; c < 3; c++) a[o + c] += (a[o + c] * K.ground + K.floor) * n * T[c];
  };
  const once = (a) => {
    if (!a || done.has(a)) return false;
    done.add(a);
    return true;
  };
  for (let ci = 0; ci < 2; ci++) {
    const c = CACHE[ci],
      a = L.fields[ci],
      B = L.bases[ci],
      cell = (2 * c.half) / c.n;
    if (!once(a)) continue;
    for (let j = 0; j < c.n; j++) {
      const z = -c.half + (j + 0.5) * cell;
      if (z < Z0 || z > Z1) continue;
      for (let i = 0; i < c.n; i++) {
        const x = -c.half + (i + 0.5) * cell,
          b = B[j * c.n + i];
        if (gorgeFill(x, b, z) <= 0) continue;
        for (let k = 0; k < c.nz; k++) {
          const w = gorgeFill(x, b + layerH(c, k), z);
          if (w <= 0) break;
          liftF(a, ((k * c.n + j) * c.n + i) * 16, w);
        }
      }
    }
  }
  const baseAt = (x, z) => {
    const ci = Math.max(Math.abs(x), Math.abs(z)) < CACHE[0].half ? 0 : 1,
      c = CACHE[ci];
    const i = Math.min(c.n - 1, Math.max(0, (((x + c.half) / (2 * c.half)) * c.n) | 0)),
      j = Math.min(c.n - 1, Math.max(0, (((z + c.half) / (2 * c.half)) * c.n) | 0));
    return L.bases[ci][j * c.n + i];
  };
  for (let l = 0; l < 2; l++) {
    const a = L.ground[l],
      h = GHALF[l],
      cell = (2 * h) / GN;
    if (!once(a)) continue;
    const j0 = Math.max(0, Math.floor((Z0 + h) / cell)),
      j1 = Math.min(GN, Math.ceil((Z1 + h) / cell));
    const i0 = Math.max(0, Math.floor((-600 + h) / cell)),
      i1 = Math.min(GN, Math.ceil((500 + h) / cell));
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++) {
        const x = -h + (i + 0.5) * cell,
          z = -h + (j + 0.5) * cell,
          w = gorgeFill(x, baseAt(x, z), z);
        if (w > 0) liftG(a, (j * GN + i) * 4, w);
      }
  }
  const M = L.meta;
  if (M?.det && once(L.det)) {
    const [s0, b0, b1, s1, u0, u1] = M.det,
      [nx, nl, ny] = DETAIL.dims;
    const S = (u) =>
      u < u0
        ? s0 + ((b0 - s0) * u) / u0
        : u < u1
          ? b0 + ((b1 - b0) * (u - u0)) / (u1 - u0)
          : b1 + ((s1 - b1) * (u - u1)) / (1 - u1);
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nl; j++) {
        const [x, ry, z] = LAY.trackAt(
            S((i + 0.5) / nx),
            DETAIL.lat0 + ((j + 0.5) * (DETAIL.lat1 - DETAIL.lat0)) / nl,
            0,
          ),
          g = baseAt(x, z);
        for (let k = 0; k < ny; k++) {
          const w = gorgeFill(x, Math.max(g, ry + detH(k)), z);
          if (w <= 0) break;
          liftF(L.det, ((k * nl + j) * nx + i) * 16, w);
        }
      }
  }
  if (M?.gs && once(L.gdet)) {
    const [s0, s1, l0, l1] = M.gs,
      GW = GDETAIL.w,
      GH = GDETAIL.h,
      a = L.gdet,
      rows = a.length / 4 / GW;
    //
    const st = 8,
      cw = GW / st + 1,
      ch = GH / st + 1,
      W = new Float32Array(cw * ch);
    for (let i = 0; i < cw; i++)
      for (let j = 0; j < ch; j++) {
        const [x, , z] = LAY.trackAt(s0 + ((s1 - s0) * i) / (cw - 1), l0 + ((l1 - l0) * j) / (ch - 1), 0);
        W[j * cw + i] = gorgeFill(x, baseAt(x, z), z);
      }
    for (let j = 0; j < Math.min(GH, rows); j++)
      for (let i = 0; i < GW; i++) {
        const q = ((j / st) | 0) * cw + ((i / st) | 0),
          u = (i % st) / st,
          v = (j % st) / st;
        const w = (W[q] * (1 - u) + W[q + 1] * u) * (1 - v) + (W[q + cw] * (1 - u) + W[q + cw + 1] * u) * v;
        if (w > 0) liftG(a, (j * GW + i) * 4, w);
      }
    (M.patch || []).forEach((c, p) => {
      const ox = (p % PATCH.perRow) * PATCH.n,
        oy = GH + Math.floor(p / PATCH.perRow) * PATCH.n;
      if (oy + PATCH.n > rows) return;
      for (let j = 0; j < PATCH.n; j += 4)
        for (let i = 0; i < PATCH.n; i += 4) {
          const x = c[0] + ((i + 2) / PATCH.n - 0.5) * PATCH.size,
            z = c[1] + ((j + 2) / PATCH.n - 0.5) * PATCH.size,
            w = gorgeFill(x, baseAt(x, z), z);
          if (w > 0)
            for (let b = 0; b < 4; b++) for (let e = 0; e < 4; e++) liftG(a, ((oy + j + b) * GW + ox + i + e) * 4, w);
        }
    });
  }
  return L;
}

export default {
  name: 'shade',
  prepareLight(L) {
    if (!L?.gi) fillLight(L);
  },
  init: lookInit,
};
