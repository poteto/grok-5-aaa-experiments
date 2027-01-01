//
//
//
//
export const NSHOT = 9;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const LO = -13,
  YS = 16; //
const YL = Float32Array.from({ length: 256 }, (_, i) => (i ? 2 ** (LO + (i - 1) / YS) : 0));
const qy = (v) => (v < 2 ** LO ? 0 : cl(Math.round((Math.log2(v) - LO) * YS) + 1, 1, 255));
const CS = 16,
  CLT = Float32Array.from({ length: 256 }, (_, i) => 2 ** ((i - 128) / CS));
const qc = (v) => cl(Math.round(128 + Math.log2(Math.max(v, 1e-4)) * CS), 0, 255);
const GQ = 12,
  qg = (v) => cl(Math.round(v * GQ), -2 * GQ, 2 * GQ) + 128;
const Y = (a, o) => (a[o] + 2 * a[o + 1] + a[o + 2]) / 4;

function filt(a, n, w, P) {
  const o = new Uint8Array(a.length);
  for (let p = 0; p < P; p++)
    for (let i = 0; i < n; i++) {
      const k = p * n + i,
        x = i % w,
        l = x ? a[k - 1] : 0,
        u = i >= w ? a[k - w] : l;
      o[k] = (a[k] - (x ? (l + u + 1) >> 1 : u)) & 255;
    }
  return o;
}
function unfilt(a, n, w, P) {
  const o = new Uint8Array(a.length);
  for (let p = 0; p < P; p++)
    for (let i = 0; i < n; i++) {
      const k = p * n + i,
        x = i % w,
        l = x ? o[k - 1] : 0,
        u = i >= w ? o[k - w] : l;
      o[k] = (a[k] + (x ? (l + u + 1) >> 1 : u)) & 255;
    }
  return o;
}

function putC(o, n, i, p, a, s) {
  const y = Y(a, s);
  o[p * n + i] = qy(y);
  o[(p + 1) * n + i] = y > 1e-4 ? qc(a[s] / y) : 128;
  o[(p + 2) * n + i] = y > 1e-4 ? qc(a[s + 2] / y) : 128;
}
function getC(o, n, i, p, a, s) {
  const y = YL[o[p * n + i]],
    r = y * CLT[o[(p + 1) * n + i]],
    b = y * CLT[o[(p + 2) * n + i]];
  a[s] = r;
  a[s + 1] = Math.max(0, (4 * y - r - b) / 2);
  a[s + 2] = b;
}

export function encode(a, n, w, probe) {
  const P = probe ? 15 : 7,
    o = new Uint8Array(n * P);
  for (let i = 0; i < n; i++) {
    if (probe) {
      const s = i * 16;
      putC(o, n, i, 0, a, s);
      putC(o, n, i, 3, a, s + 6);
      for (let k = 0; k < 3; k++) {
        o[(6 + k) * n + i] = qg(a[s + 3 + k]);
        o[(9 + k) * n + i] = qg(a[s + 9 + k]);
      }
      o[12 * n + i] = Math.round(cl(a[s + 12], 0, 1) * 15);
      o[13 * n + i] = qg(a[s + 13]);
      o[14 * n + i] = qg(a[s + 14]);
    } else {
      const s = i * 8;
      putC(o, n, i, 0, a, s);
      putC(o, n, i, 3, a, s + 4);
      o[6 * n + i] = 0;
    }
  }
  return filt(o, n, w, P);
}
export function decode(e, n, w, probe) {
  const o = unfilt(e, n, w, probe ? 15 : 7),
    a = new Float32Array(n * (probe ? 16 : 8)),
    g = (k) => (o[k] - 128) / GQ;
  for (let i = 0; i < n; i++) {
    if (probe) {
      const s = i * 16;
      getC(o, n, i, 0, a, s);
      getC(o, n, i, 3, a, s + 6);
      for (let k = 0; k < 3; k++) {
        a[s + 3 + k] = g((6 + k) * n + i);
        a[s + 9 + k] = g((9 + k) * n + i);
      }
      a[s + 12] = o[12 * n + i] / 15;
      a[s + 13] = g(13 * n + i);
      a[s + 14] = g(14 * n + i);
    } else {
      getC(o, n, i, 0, a, i * 8);
      getC(o, n, i, 3, a, i * 8 + 4);
    }
  }
  return a;
}
//
//
export const SHMAX = 5;
export const encShots = (a, n, w) =>
  filt(
    Uint8Array.from(a, (v) => Math.round(Math.sqrt(cl(v / SHMAX, 0, 1)) * 63)),
    n,
    w,
    NSHOT,
  );
export const decShots = (e, n, w) => {
  const o = unfilt(e, n, w, NSHOT);
  for (let i = 0; i < o.length; i++) o[i] = Math.round((o[i] * 255) / 63);
  return o;
};

//
const DQ = 8;
export const encDirs = (a, n, w) =>
  filt(
    Uint8Array.from(a, (v) => cl(Math.round(v * DQ), -3 * DQ, 3 * DQ) + 128),
    n,
    w,
    NSHOT * 3,
  );
export const decDirs = (e, n, w) => {
  const o = unfilt(e, n, w, NSHOT * 3),
    f = new Float32Array(o.length);
  for (let i = 0; i < o.length; i++) f[i] = (o[i] - 128) / DQ;
  return f;
};

//
export const MID = { x0: -840, z0: -820, cell: 12, nx: 120, nz: 104, ny: 10, top: 160, K: 2.6 };
export const midH = (k) => (MID.top * (Math.exp((MID.K * k) / (MID.ny - 1)) - 1)) / (Math.exp(MID.K) - 1) + 1;

//
export function resize(a, ch, [x0, y0, z0], [x1, y1, z1]) {
  if (x0 === x1 && y0 === y1 && z0 === z1) return a;
  const o = new Float32Array(x1 * y1 * z1 * ch);
  const ax = (n0, n1) => {
    const I = new Int32Array(n1),
      F = new Float32Array(n1);
    for (let i = 0; i < n1; i++) {
      const f = cl(((i + 0.5) * n0) / n1 - 0.5, 0, Math.max(0, n0 - 1.0001));
      I[i] = f | 0;
      F[i] = f - I[i];
    }
    return [I, F];
  };
  const [IX, FX] = ax(x0, x1),
    [IY, FY] = ax(y0, y1),
    [IZ, FZ] = ax(z0, z1),
    sx = x0 > 1 ? ch : 0,
    sy = y0 > 1 ? x0 * ch : 0,
    sz = z0 > 1 ? x0 * y0 * ch : 0;
  let q = 0;
  for (let k = 0; k < z1; k++)
    for (let j = 0; j < y1; j++)
      for (let i = 0; i < x1; i++) {
        const b = (IZ[k] * y0 + IY[j]) * x0 * ch + IX[i] * ch,
          u = FX[i],
          v = FY[j],
          w = FZ[k];
        for (let c = 0; c < ch; c++, q++) {
          const m = b + c,
            A = a[m] + (a[m + sx] - a[m]) * u,
            B = a[m + sy] + (a[m + sy + sx] - a[m + sy]) * u,
            lo = A + (B - A) * v;
          if (w > 0) {
            const n = m + sz,
              C = a[n] + (a[n + sx] - a[n]) * u,
              D = a[n + sy] + (a[n + sy + sx] - a[n + sy]) * u;
            o[q] = lo + (C + (D - C) * v - lo) * w;
          } else o[q] = lo;
        }
      }
  return o;
}

//
export function mixProbe(a, s, o, d, gS, gB) {
  for (let c = 0; c < 3; c++) {
    const S = a[s + c] * gS,
      B = a[s + 6 + c] * gB;
    o[d + c] = S + B;
    for (let k = 0; k < 3; k++)
      o[d + 4 + k * 4 + c] = S * (a[s + 3 + k] + (k === 1 && c !== 1 ? a[s + (c ? 14 : 13)] : 0)) + B * a[s + 9 + k];
  }
  o[d + 3] = 0;
  o[d + 7] = 0;
  o[d + 11] = 0;
  o[d + 15] = 0;
}
