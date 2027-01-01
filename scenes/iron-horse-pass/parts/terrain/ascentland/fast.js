//
import * as L from '../../../layout.js';
import { frame as frame0 } from '../../../world/geo/shelf.js';

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const ss = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;

function hm(h) {
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) * 2.3283064365386963e-10;
}
export function vn(x, y, seed) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  const ii = i | 0,
    jj = j | 0,
    c = Math.imul(seed, 0xcb1ab31f),
    i0 = Math.imul(ii, 0x8da6b343) ^ c,
    i1 = Math.imul((ii + 1) | 0, 0x8da6b343) ^ c,
    j0 = Math.imul(jj, 0xd8163841),
    j1 = Math.imul((jj + 1) | 0, 0xd8163841);
  const p = hm(i0 ^ j0),
    q = hm(i1 ^ j0),
    r = hm(i0 ^ j1),
    s = hm(i1 ^ j1);
  return (p + (q - p) * a + (r - p) * b + (p - q - r + s) * a * b) * 2 - 1;
}
export function fbm(x, y, seed) {
  let s = 0,
    a = 0.6;
  for (let i = 0; i < 3; i++) {
    s += a * vn(x, y, seed + i);
    a *= 0.5;
    const t = 1.7 * x - 1.1 * y + 3.1;
    y = 1.1 * x + 1.7 * y - 1.7;
    x = t;
  }
  return s;
}
export function fbm2(x, y, seed) {
  let s = 0,
    a = 0.6;
  for (let i = 0; i < 2; i++) {
    s += a * vn(x, y, seed + i);
    a *= 0.5;
    const t = 1.7 * x - 1.1 * y + 3.1;
    y = 1.1 * x + 1.7 * y - 1.7;
    x = t;
  }
  return s;
}
//
//
export function nearest(X, Z, n, step) {
  const M = Math.ceil(n / step),
    PX = new Float64Array(M),
    PZ = new Float64Array(M),
    D = new Float64Array(M);
  for (let k = 0; k < M; k++) {
    PX[k] = X[k * step];
    PZ[k] = Z[k * step];
  }
  let rz = NaN,
    x0 = 0,
    x1 = -1,
    ck = 0;
  return (x, z) => {
    if (z === rz && x >= x0 && x < x1) return ck;
    let bi = 0,
      bd = 1e18;
    for (let k = 0; k < M; k++) {
      const dx = x - PX[k],
        dz = z - PZ[k],
        d = dx ** 2 + dz ** 2;
      D[k] = d;
      if (d < bd) {
        bd = d;
        bi = k;
      }
    }
    ck = bi * step;
    x1 = -Infinity;
    if (z === rz && bd < 1e12) {
      const wx = PX[bi],
        eps = 1e-9 * (bd + 1);
      let sp = 1e9;
      for (let k = 0; k < M; k++) {
        const a = PX[k] - wx;
        if (a > 0) {
          const g = D[k] - bd - eps;
          if (g < sp * a) sp = g / a;
        }
      }
      x0 = x;
      x1 = x + sp * 0.5;
    }
    rz = z;
    return ck;
  };
}

//
const S0 = -1500,
  TN = 1561;
const TX = new Float64Array(TN),
  TY = new Float64Array(TN),
  TZ = new Float64Array(TN),
  DX = new Float64Array(TN),
  DZ = new Float64Array(TN);
let near = null,
  FQ = null;
function build() {
  const P = [];
  for (let i = -6; i < TN + 6; i++) P.push(L.trackPos(S0 + i));
  for (let i = 0; i < TN; i++) {
    const p = P[i + 6],
      a = P[i],
      b = P[i + 12],
      l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    TX[i] = p[0];
    TY[i] = p[1];
    TZ[i] = p[2];
    DX[i] = (b[0] - a[0]) / l;
    DZ[i] = (b[2] - a[2]) / l;
  }
  near = nearest(TX, TZ, TN, 16);
  FQ = frame0(0, 0);
}
export function frame(x, z) {
  if (near === null) build();
  if (!(Math.abs(x) + Math.abs(z) < 1e7)) return frame0(x, z);
  let s = S0 + near(x, z),
    i1 = -1,
    i2 = -1,
    s1 = 0,
    s2 = 0;
  for (let it = 0; it < 8; it++) {
    const v = s - S0;
    let i = v >= TN - 1 ? TN - 1 : 0;
    if (v > 0 && v < TN - 1) {
      i = v | 0;
      if (v - i >= 0.5) i++;
    }
    //
    if (i === i1) {
      s = s1;
      break;
    }
    if (i === i2) {
      s = it & 1 ? s2 : s1;
      break;
    }
    const st = (x - TX[i]) * DX[i] + (z - TZ[i]) * DZ[i];
    s = S0 + i + st;
    if (Math.abs(st) < 0.5) break;
    i2 = i1;
    s2 = s1;
    i1 = i;
    s1 = s;
  }
  let f = s - S0;
  f = f < 0 ? 0 : f > TN - 1.001 ? TN - 1.001 : f;
  const i = f | 0,
    u = f - i;
  const px = TX[i] + (TX[i + 1] - TX[i]) * u,
    pz = TZ[i] + (TZ[i + 1] - TZ[i]) * u;
  FQ.s = s;
  FQ.lat = -(x - px) * DZ[i] + (z - pz) * DX[i];
  FQ.rail = TY[i] + (TY[i + 1] - TY[i]) * u;
  return FQ;
}

//
export const hook = { VF: null, crown: null, grove: null, cell: null, clear: null };
