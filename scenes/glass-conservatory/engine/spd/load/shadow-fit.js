import { norm, cross, dot, anyPerp } from '../../math.js';

export const shadowOn = (() => {
  try {
    const v = new URLSearchParams(globalThis.location?.search || '').get('t.spd_shadow');
    return v == null || +v !== 0;
  } catch {
    return true;
  }
})();

const fr = Math.fround;
let PX = new Float32Array(1 << 18),
  PY = new Float32Array(1 << 18);
const ZR = new Float64Array(2),
  AX = new Float64Array(9),
  MX = new Float64Array(12);

function room(n, k) {
  if (n + k <= PX.length) return;
  let c = PX.length * 2;
  while (c < n + k) c *= 2;
  const a = new Float32Array(c),
    b = new Float32Array(c);
  a.set(PX.subarray(0, n));
  b.set(PY.subarray(0, n));
  PX = a;
  PY = b;
}

function project(P, cnt, step, n, px, py) {
  const m0 = MX[0],
    m1 = MX[1],
    m2 = MX[2],
    m3 = MX[3],
    m4 = MX[4],
    m5 = MX[5],
    m6 = MX[6],
    m7 = MX[7],
    m8 = MX[8],
    m9 = MX[9],
    m10 = MX[10],
    m11 = MX[11];
  const xa = AX[0],
    xb = AX[1],
    xc = AX[2],
    ya = AX[3],
    yb = AX[4],
    yc = AX[5],
    za = AX[6],
    zb = AX[7],
    zc = AX[8];
  let z0 = ZR[0],
    z1 = ZR[1];
  const end = cnt * 3,
    st = step * 3;
  for (let i = 0; i < end; i += st) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    const wx = fr(m0 * x + m1 * y + m2 * z + m3),
      wy = fr(m4 * x + m5 * y + m6 * z + m7),
      wz = fr(m8 * x + m9 * y + m10 * z + m11);
    px[n] = xa * wx + xb * wy + xc * wz;
    py[n] = ya * wx + yb * wy + yc * wz;
    n++;
    const d = za * wx + zb * wy + zc * wz;
    if (d < z0) z0 = d;
    if (d > z1) z1 = d;
  }
  ZR[0] = z0;
  ZR[1] = z1;
  return n;
}

function rim(px, py, n, stride) {
  const best = new Float64Array(8).fill(-Infinity),
    ix = new Int32Array(8).fill(-1);
  for (let i = 0; i < n; i += stride) {
    const x = px[i],
      y = py[i];
    if (!(x > -1e6 && x < 1e6 && y > -1e6 && y < 1e6)) return null;
    const p = x + y,
      q = x - y;
    if (x > best[0]) {
      best[0] = x;
      ix[0] = i;
    }
    if (p > best[1]) {
      best[1] = p;
      ix[1] = i;
    }
    if (y > best[2]) {
      best[2] = y;
      ix[2] = i;
    }
    if (-q > best[3]) {
      best[3] = -q;
      ix[3] = i;
    }
    if (-x > best[4]) {
      best[4] = -x;
      ix[4] = i;
    }
    if (-p > best[5]) {
      best[5] = -p;
      ix[5] = i;
    }
    if (-y > best[6]) {
      best[6] = -y;
      ix[6] = i;
    }
    if (q > best[7]) {
      best[7] = q;
      ix[7] = i;
    }
  }
  const E = new Float64Array(24);
  let m = 0;
  for (let k = 0; k < 8; k++) {
    const i = ix[k],
      j = ix[(k + 1) & 7];
    if (i === j) continue;
    const ex = px[j] - px[i],
      ey = py[j] - py[i],
      l = Math.sqrt(ex * ex + ey * ey);
    if (l < 1e-9) continue;
    const nx = -ey / l,
      ny = ex / l;
    E[m++] = nx;
    E[m++] = ny;
    E[m++] = -(nx * px[i] + ny * py[i]);
  }
  if (m < 9) return null;
  const eps = 1e-4 * (1 + Math.max(Math.abs(best[0]), Math.abs(best[2]), Math.abs(best[4]), Math.abs(best[6])));
  const out = new Int32Array(Math.ceil(n / stride));
  let k = 0;
  for (let i = 0; i < n; i += stride) {
    const x = px[i],
      y = py[i];
    for (let e = 0; e < m; e += 3)
      if (E[e] * x + E[e + 1] * y + E[e + 2] < eps) {
        out[k++] = i;
        break;
      }
  }
  return out.subarray(0, k);
}

function extent(px, py, n, c, s, o) {
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9;
  for (let i = 0; i < n; i++) {
    const x = px[i],
      y = py[i],
      u = x * c + y * s,
      v = y * c - x * s;
    if (u < u0) u0 = u;
    if (u > u1) u1 = u;
    if (v < v0) v0 = v;
    if (v > v1) v1 = v;
  }
  o[0] = u0;
  o[1] = u1;
  o[2] = v0;
  o[3] = v1;
  return o;
}

function fitExtents(objs, X0, Y0, Z) {
  AX.set([X0[0], X0[1], X0[2], Y0[0], Y0[1], Y0[2], Z[0], Z[1], Z[2]]);
  let total = 0;
  for (const o of objs) total += ((o.geometry?.position?.length || 0) / 3) * Math.max(1, o.instCount);
  const budget = 400000,
    corners = new Float64Array(24);
  let n = 0;
  ZR[0] = Infinity;
  ZR[1] = -Infinity;
  for (const o of objs) {
    const P = o.geometry?.position,
      m = o.instData;
    if (!P || !P.length) continue;
    if (!(P instanceof Float32Array) || P.length % 3 || !ArrayBuffer.isView(m) || m.length < o.instCount * 16 - 4)
      return null;
    const nv = P.length / 3,
      share = Math.max(24, Math.floor((budget * nv * o.instCount) / Math.max(total, 1)));
    const per = Math.max(8, Math.ceil(share / Math.max(1, o.instCount)));
    const step = Math.max(1, Math.floor(nv / per));
    const b = o.localBounds,
      box = !!(o.instCount > 1 && b?.min && nv > per * 4);
    room(n, (box ? 8 : Math.ceil(nv / step)) * Math.max(0, o.instCount) + 8);
    if (box)
      for (let c = 0; c < 8; c++) {
        corners[c * 3] = c & 1 ? b.max[0] : b.min[0];
        corners[c * 3 + 1] = c & 2 ? b.max[1] : b.min[1];
        corners[c * 3 + 2] = c & 4 ? b.max[2] : b.min[2];
      }
    for (let i = 0; i < o.instCount; i++) {
      const q = i * 16;
      for (let k = 0; k < 12; k++) MX[k] = m[q + k];
      n = box ? project(corners, 8, 1, n, PX, PY) : project(P, nv, step, n, PX, PY);
    }
  }
  if (!n) return null;
  const px = PX,
    py = PY,
    stride = Math.max(1, Math.floor(n / 60000));
  const R = rim(px, py, n, stride);
  if (!R) return null;
  const k = R.length,
    rx = new Float64Array(k),
    ry = new Float64Array(k),
    o = new Float64Array(4);
  for (let i = 0; i < k; i++) {
    rx[i] = px[R[i]];
    ry[i] = py[R[i]];
  }
  let best = null;
  for (let deg = 0; deg < 90; deg += 3) {
    const a = (deg * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    extent(rx, ry, k, c, s, o);
    const area = (o[1] - o[0]) * (o[3] - o[2]);
    if (!best || area < best.area) best = { area, c, s };
  }
  const { c, s } = best;
  extent(px, py, n, c, s, o);
  return { c, s, u0: o[0], u1: o[1], v0: o[2], v1: o[3], z0: ZR[0], z1: ZR[1] };
}

export function fastFit(sunDir, objs, texels, align, margin, maxDim) {
  if (!shadowOn) return null;
  const L = norm(sunDir);
  const Z = [-L[0], -L[1], -L[2]];
  let X0 = cross([0, 1, 0], L);
  X0 = dot(X0, X0) < 1e-8 ? anyPerp(L) : norm(X0);
  const Y0 = cross(L, X0);
  const E = fitExtents(objs, X0, Y0, Z);
  if (!E) return null;
  let { c, s, u0, u1, v0, v1, z0, z1 } = E;
  u0 -= margin;
  u1 += margin;
  v0 -= margin;
  v1 += margin;
  z0 -= 0.5;
  z1 += 0.5;
  const eu = u1 - u0,
    ev = v1 - v0;
  let t = Math.max(Math.sqrt((eu * ev) / texels), Math.max(eu, ev) / (maxDim - align), 0.002);
  const W = Math.ceil(eu / t / align) * align,
    H = Math.ceil(ev / t / align) * align;
  const X = X0.map((x, i) => x * c + Y0[i] * s),
    Y = X0.map((x, i) => Y0[i] * c - x * s);
  const extU = W * t,
    extV = H * t,
    range = z1 - z0;
  const rowU = [...X.map((x) => x / extU), -u0 / extU];
  const rowV = [...Y.map((y) => -y / extV), (v0 + extV) / extV];
  const rowZ = [...Z.map((z) => z / range), -z0 / range];
  const M = new Float32Array(16);
  for (let i = 0; i < 4; i++) {
    const w = i === 3 ? 1 : 0;
    M[i * 4] = 2 * rowU[i] - w;
    M[i * 4 + 1] = w - 2 * rowV[i];
    M[i * 4 + 2] = rowZ[i];
    M[i * 4 + 3] = w;
  }
  const y0 = [X[1] * extU, -Y[1] * extV, X[1] * u0 + Y[1] * (v0 + extV) + Z[1] * z0];
  return { W, H, texel: t, range, extU, extV, rowU, rowV, rowZ, M, X, Y, Z, y0, elev: L[1] };
}

export function spdStamp(...fns) {
  const s = fns
    .join('')
    .replace(/spdKept\(\d+/g, 'spdKept(')
    .replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|\s+/g, '');
  let h = 0x811c9dc5 | 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
let spdSame;
export const spdKept = (want, ...fns) => (spdSame ??= spdStamp(...fns) === want);
