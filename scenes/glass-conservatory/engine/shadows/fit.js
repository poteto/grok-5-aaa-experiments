import { norm, cross, dot, anyPerp } from '../math.js';
import { fastFit, spdKept } from '../spd/load/shadow-fit.js';

function samplePoints(objs) {
  const pts = [];
  let total = 0;
  for (const o of objs) total += ((o.geometry?.position?.length || 0) / 3) * Math.max(1, o.instCount);
  const budget = 400000;
  for (const o of objs) {
    const P = o.geometry?.position,
      m = o.instData;
    if (!P || !P.length) continue;
    const nv = P.length / 3,
      share = Math.max(24, Math.floor((budget * nv * o.instCount) / Math.max(total, 1)));
    const per = Math.max(8, Math.ceil(share / Math.max(1, o.instCount)));
    const step = Math.max(1, Math.floor(nv / per));
    const b = o.localBounds;
    for (let i = 0; i < o.instCount; i++) {
      const q = i * 16;
      const put = (x, y, z) =>
        pts.push(
          m[q] * x + m[q + 1] * y + m[q + 2] * z + m[q + 3],
          m[q + 4] * x + m[q + 5] * y + m[q + 6] * z + m[q + 7],
          m[q + 8] * x + m[q + 9] * y + m[q + 10] * z + m[q + 11],
        );
      if (o.instCount > 1 && b?.min && nv > per * 4) {
        for (let c = 0; c < 8; c++)
          put(c & 1 ? b.max[0] : b.min[0], c & 2 ? b.max[1] : b.min[1], c & 4 ? b.max[2] : b.min[2]);
      } else for (let v = 0; v < nv; v += step) put(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    }
  }
  return new Float32Array(pts);
}

export function fitSun(sunDir, objs, { texels, align, margin = 0.6, maxDim = 8192 }) {
  const fast = spdKept(3610164312, samplePoints, fitSun) && fastFit(sunDir, objs, texels, align, margin, maxDim);
  if (fast) return fast;
  const L = norm(sunDir);
  const Z = [-L[0], -L[1], -L[2]];
  let X0 = cross([0, 1, 0], L);
  X0 = dot(X0, X0) < 1e-8 ? anyPerp(L) : norm(X0);
  const Y0 = cross(L, X0);
  const pts = samplePoints(objs);
  const n = pts.length / 3;
  const px = new Float32Array(n),
    py = new Float32Array(n);
  let z0 = Infinity,
    z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3],
      y = pts[i * 3 + 1],
      z = pts[i * 3 + 2];
    px[i] = X0[0] * x + X0[1] * y + X0[2] * z;
    py[i] = Y0[0] * x + Y0[1] * y + Y0[2] * z;
    const d = Z[0] * x + Z[1] * y + Z[2] * z;
    if (d < z0) z0 = d;
    if (d > z1) z1 = d;
  }
  if (!n) {
    z0 = -10;
    z1 = 10;
  }
  let best = null;
  const stride = Math.max(1, Math.floor(n / 60000));
  for (let deg = 0; deg < 90; deg += 3) {
    const a = (deg * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9;
    for (let i = 0; i < n; i += stride) {
      const u = px[i] * c + py[i] * s,
        v = py[i] * c - px[i] * s;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) best = { area, c, s };
  }
  const { c, s } = best;
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9;
  for (let i = 0; i < n; i++) {
    const u = px[i] * c + py[i] * s,
      v = py[i] * c - px[i] * s;
    if (u < u0) u0 = u;
    if (u > u1) u1 = u;
    if (v < v0) v0 = v;
    if (v > v1) v1 = v;
  }
  if (!n) {
    u0 = v0 = -10;
    u1 = v1 = 10;
  }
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
