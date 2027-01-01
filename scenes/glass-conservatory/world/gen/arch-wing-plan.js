import * as LY from '../layout.js';
const { L, wingRoof, pathPoints, groundH, pathSD, clamp, mix, ss, fbm } = LY;
const X0 = L.wx0,
  X1 = L.wx1,
  Z0 = L.wz0,
  Z1 = L.wz1;
const COR = LY.CORRIDOR || {
  shopZ: Z1 - 10.5,
  bays: Math.round((Z1 - Z0) / 2.625),
  threshold: { z: Z1 - 10.5, x0: X0 + 2.1, x1: X0 + 4.2, top: 3.0 },
  tank: { c: [X0 + 0.65, Z1 - 14.1], size: [1.1, 1.6], rim: 0.7, water: 0.6, tap: [X0 + 0.3, 1.35, Z1 - 14.1] },
  staging: { x0: X1 - 1, x1: X1 - 0.2, z0: Z0 + 1.375, z1: Z1 - 11.5, top: 0.85 },
  bench: { x0: X0, x1: X0 + 0.75, z0: Z1 - 17.3, z1: Z1 - 15.7 },
  end: { x: X0 + 2.9, z: Z0 },
};
const BAYS = COR.bays,
  BAY = (Z1 - Z0) / BAYS,
  ZT = COR.shopZ;
const ribs = Array.from({ length: BAYS + 1 }, (_, i) => Z1 - i * BAY);
export const W = { x0: X0, x1: X1, z0: Z0, z1: Z1, floor1: Z1 - 0.1, bay: BAY, ribs, zt: ZT, plinth: 0.7 };
const PP = pathPoints.filter((p) => p[1] < Z1 + 1.5);
export function pathX(z) {
  if (z >= PP[0][1]) return PP[0][0];
  for (let i = 0; i < PP.length - 1; i++) {
    const a = PP[i],
      b = PP[i + 1];
    if (z <= a[1] && z >= b[1]) return mix(a[0], b[0], (a[1] - z) / (a[1] - b[1] || 1));
  }
  return PP[PP.length - 1][0];
}
export const ROOFLEAKS = (LY.ROOF_LEAKS || []).filter(
  (l) => l.p[0] > X0 && l.p[0] < X1 && l.p[2] > Z0 && l.p[2] < Z1 && l.kind === 'roof',
);
if (!ROOFLEAKS.length)
  for (const [x, z] of [
    [X0 + 1.9, Z1 - 6.1],
    [X0 + 1.6, Z1 - 9.1],
  ])
    ROOFLEAKS.push({ p: [x, wingRoof(x), z], x, z, r: 0.9, strength: 0.8, kind: 'roof' });
export const LEAKPTS = ROOFLEAKS.map((l) => [l.p[0], l.p[2], l.r * 0.85, l.strength]);
const TH = COR.threshold,
  clear = [TH.x0, TH.x1, TH.top],
  acx = (TH.x0 + TH.x1) / 2;
const se = (c, h, sp, cr, e, x) =>
  sp + (cr - sp) * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(x - c) / h), e)), 1 / e);
export const ARCH = { z: TH.z, cx: Math.min(acx + 0.05, COR.end.x + 0.3), clear };
{
  const A = ARCH;
  A.west = TH.x0 - 0.42;
  A.east = Math.max(TH.x1 + 0.3, X1 - 0.36);
  A.pw = A.west - 0.13;
  A.pe = A.east + 0.09;
  A.crown = Math.max(clear[2] + 0.15, Math.min(clear[2] + 0.25, wingRoof(A.cx + 0.6) - 0.42));
  A.sw = clear[2] - 0.58;
  A.se = Math.min(1.8, wingRoof(A.east) - 0.8);
  const fit = (h, sp, xc) => {
    let e = 2;
    while (e < 12 && se(A.cx, h, sp, A.crown, e, xc) < clear[2] + 0.04) e += 0.05;
    return e;
  };
  A.ew = fit(A.cx - A.west, A.sw, clear[0] - 0.03);
  A.ee = fit(A.east - A.cx, A.se, clear[1] + 0.03);
  let P = [];
  const N = 60;
  for (let i = 0; i <= N; i++) {
    const t = ((Math.PI / 2) * i) / N,
      k = 2 / A.ew;
    P.push([
      A.cx - (A.cx - A.west) * Math.pow(Math.cos(t), k) * (i === N ? 0 : 1),
      A.sw + (A.crown - A.sw) * Math.pow(Math.sin(t), k),
    ]);
  }
  for (let i = 1; i <= N; i++) {
    const t = (Math.PI / 2) * (1 - i / N),
      k = 2 / A.ee;
    P.push([
      A.cx + (A.east - A.cx) * Math.pow(i === N ? 1 : Math.cos(t), k),
      A.se + (A.crown - A.se) * (i === N ? 0 : Math.pow(Math.sin(t), k)),
    ]);
  }
  const S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const M = 120,
    Q = [];
  let j = 0;
  for (let i = 0; i <= M; i++) {
    const s = (S[S.length - 1] * i) / M;
    while (j < S.length - 2 && S[j + 1] < s) j++;
    const u = (s - S[j]) / (S[j + 1] - S[j] || 1);
    Q.push([mix(P[j][0], P[j + 1][0], u), mix(P[j][1], P[j + 1][1], u)]);
  }
  for (let it = 0; it < 30; it++)
    for (let i = 2; i < M - 1; i++) {
      const w = 1 - ss(0.3, 1.0, Math.abs(Q[i][0] - A.cx));
      if (w > 0) Q[i][1] = mix(Q[i][1], (Q[i - 1][1] + Q[i + 1][1]) / 2, 0.5 * w);
    }
  {
    const Q0 = Q.map((p) => p.slice());
    for (let i = 1; i < M; i++) {
      const w = ss(clear[1] + 0.02, clear[1] + 0.7, Q0[i][0]);
      if (w <= 0) continue;
      const a = Q0[i - 1],
        b = Q0[i + 1],
        tx = b[0] - a[0],
        ty = b[1] - a[1],
        l = Math.hypot(tx, ty) || 1,
        off = 0.15,
        ox = Q0[i][0] - (ty / l) * off,
        oy = Q0[i][1] + (tx / l) * off;
      const over = oy - (wingRoof(ox) - 0.3);
      if (over > 0) Q[i][1] -= over * w;
    }
    for (let it = 0; it < 12; it++)
      for (let i = 1; i < M; i++)
        if (Q0[i][0] > clear[1] + 0.1) Q[i][1] = Math.min(Q0[i][1], (Q[i - 1][1] + Q[i + 1][1] + 2 * Q[i][1]) / 4);
  }
  A.pts = Q;
  A.nrm = Q.map((p, i) => {
    const a = Q[Math.max(0, i - 2)],
      b = Q[Math.min(M, i + 2)],
      x = b[0] - a[0],
      y = b[1] - a[1],
      l = Math.hypot(x, y);
    return [-y / l, x / l];
  });
  A.top = Math.max(...Q.map((p) => p[1]));
}
export function archPts(off, n = 60) {
  const A = ARCH,
    M = A.pts.length - 1,
    o = [];
  for (let i = 0; i <= n; i++) {
    const f = (i / n) * M,
      j = Math.min(M - 1, Math.floor(f)),
      u = f - j,
      p = [mix(A.pts[j][0], A.pts[j + 1][0], u), mix(A.pts[j][1], A.pts[j + 1][1], u)],
      q = [mix(A.nrm[j][0], A.nrm[j + 1][0], u), mix(A.nrm[j][1], A.nrm[j + 1][1], u)],
      l = Math.hypot(q[0], q[1]);
    o.push([p[0] + (q[0] / l) * off, p[1] + (q[1] / l) * off]);
  }
  return o;
}
const K = COR.tank;
export const TANK = {
  cx: K.c[0],
  cz: K.c[1],
  hx: K.size[0] / 2,
  hz: K.size[1] / 2,
  rim: K.rim,
  water: K.water,
  bed: Math.max(0.1, K.water - 0.42),
};
Object.assign(TANK, { x0: TANK.cx - TANK.hx, x1: TANK.cx + TANK.hx, z0: TANK.cz - TANK.hz, z1: TANK.cz + TANK.hz });
Object.assign(TANK, { bx0: TANK.x0 + 0.17, bx1: TANK.x1 - 0.16, bz0: TANK.z0 + 0.16, bz1: TANK.z1 - 0.16 });
export const TAP = [Math.max(K.tap[0], X0 + 0.3), K.tap[1], K.tap[2]];
export const TAPOUT = [TAP[0] + 0.12, TAP[1] - 0.09, TAP[2]];
export const PIPE = { x: X0 + 0.19, y: 2.6, r: 0.035, z0: TAP[2], zd: TAP[2], z1: Z1 - 5.5 };
export const STAGE = { ...COR.staging };
export const BENCH = COR.bench;
const dcx = COR.end.x;
export const DOOR = {
  cx: dcx,
  z: COR.end.z,
  hw: 1.25,
  face: COR.end.z,
  spring: 2.15,
  rise: 1.05,
  band: 0.4,
  pier: 0.46,
};
{
  const D = DOOR,
    room = Math.min(dcx - (BENCH.x1 + 0.1), X1 - 0.3 - dcx);
  D.hw = Math.min(D.hw, Math.max(0.8, room - 0.18 - D.pier - 0.08));
  D.out = D.hw + 0.18 + D.pier;
  const fits = () => {
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI,
        x = dcx + (D.hw + D.band) * Math.cos(a),
        y = D.spring + (D.rise + D.band) * Math.sin(a);
      if (y > wingRoof(x) - 0.24) return false;
    }
    return true;
  };
  while (!fits() && D.rise > 0.85) D.rise -= 0.02;
  while (!fits() && D.spring > 1.9) D.spring -= 0.02;
}
const sdist = (x, z, b) => {
  const qx = Math.abs(x - (b[0] + b[2]) / 2) - (b[2] - b[0]) / 2,
    qz = Math.abs(z - (b[1] + b[3]) / 2) - (b[3] - b[1]) / 2;
  return Math.max(qx, qz);
};
export const KB = 0.12;
export const BEDS = [];
{
  const xe = Math.min(ARCH.pw - 0.48, X0 + 1.25),
    zn = TANK.z1 + 0.4;
  if (ZT - zn > 1 && xe - X0 > 0.6)
    BEDS.push({ west: 1, b: [X0 - 1, zn, xe, ZT + 2], top: clamp(groundH(xe - KB, (ZT + zn) / 2) - 0.03, 0.2, 0.28) });
  const ex = Math.max(STAGE.x0 - 0.29, dcx + DOOR.out + 0.26),
    zs = STAGE.z0 - 0.31;
  if (zs - Z0 > 0.7) BEDS.push({ b: [ex, Z0 - 1, X1 + 1, zs], top: 0.2 });
}
export const workSD = (x, z) => {
  let d = -9;
  for (const B of BEDS) d = Math.max(d, -sdist(x, z, B.b));
  return d;
};
export const bedAt = (x, z) => BEDS.find((B) => -sdist(x, z, B.b) > 0);
export const bedH = (B, x, z) => {
  const lip = B.top - 0.07,
    e = ss(KB, KB + 0.35, -sdist(x, z, B.b));
  return B.west
    ? mix(lip, clamp(groundH(Math.max(x, X0 + 0.05), z) - 0.08, lip + 0.03, lip + 0.16), e)
    : mix(0.12, 0.16, ss(0.1, 0.5, -sdist(x, z, B.b)));
};
export const wetAt = (x, z) => {
  let w = 0;
  for (const [lx, lz, r, s] of LEAKPTS)
    w = Math.max(w, Math.min(1, s * 1.2) * Math.exp(-((x - lx) ** 2 + (z - lz) ** 2) / (r * r)));
  return w;
};
export const ferny = (z) => ss(ZT - 0.4, ZT + 0.4, z);
