export const TWEEZER = {
  length: 120,
  gripS: 0.4,
  clampS: 104,
  pressS: 28.4,
  restOpening: 7.0,
  heldOpening: 1.5,
  maxOpening: 10,
  jointGap: 0.5,
  contactFlat: 1.6,
};
const L = TWEEZER.length;
function monotone(table) {
  const n = table.length,
    xs = table.map((p) => p[0]),
    ys = table.map((p) => p[1]);
  const d = [],
    m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i],
      b = m[i + 1] / d[i],
      h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0,
      hi = n - 1;
    while (hi - i > 1) {
      const mid = (i + hi) >> 1;
      if (xs[mid] < x) i = mid;
      else hi = mid;
    }
    const h = xs[i + 1] - xs[i],
      t = (x - xs[i]) / h,
      t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * ys[i + 1] +
      (t3 - t2) * h * m[i + 1]
    );
  };
}
const widthTable = monotone([
  [0, 0.12],
  [1, 0.2],
  [3, 0.36],
  [6, 0.62],
  [10, 1.1],
  [15, 2.0],
  [20, 3.3],
  [25, 4.9],
  [30, 6.4],
  [35, 7.6],
  [40, 8.4],
  [46, 9.0],
  [54, 9.3],
  [64, 9.4],
  [80, 9.25],
  [95, 8.9],
  [108, 8.5],
  [120, 8.3],
]);
const thickTable = monotone([
  [0, 0.075],
  [1, 0.1],
  [3, 0.15],
  [6, 0.22],
  [10, 0.32],
  [15, 0.46],
  [20, 0.62],
  [30, 0.88],
  [40, 1.0],
  [50, 1.08],
  [60, 1.12],
  [80, 1.16],
  [104, 1.2],
  [120, 1.2],
]);
export const REAR_ROUND = 4.15;
export function bladeWidth(s) {
  const w = widthTable(s);
  const s0 = L - REAR_ROUND;
  if (s <= s0) return w;
  const u = Math.min(1, (s - s0) / REAR_ROUND);
  return Math.max(0.5, w * Math.sqrt(Math.max(0, 1 - u * u)));
}
export function bladeThickness(s) {
  const t = thickTable(s);
  const s0 = L - 1.2;
  if (s <= s0) return t;
  const u = Math.min(1, (s - s0) / 1.2);
  return t * (1 - 0.35 * u * u);
}
const NS = 1200;
const DS = L / NS;
const S = new Float64Array(NS + 1);
for (let i = 0; i <= NS; i++) S[i] = i * DS;
const smooth01 = (x) => {
  x = x < 0 ? 0 : x > 1 ? 1 : x;
  return x * x * (3 - 2 * x);
};
function closedInner(s) {
  const a = TWEEZER.contactFlat,
    b = TWEEZER.clampS;
  if (s <= a) return 0;
  if (s >= b) return TWEEZER.jointGap / 2;
  const u = (s - a) / (b - a);
  return (TWEEZER.jointGap / 2) * Math.pow(u, 1.6) * (1.6 - 0.6 * u) * 0.999 + (TWEEZER.jointGap / 2) * 0.001 * u;
}
const halfT = new Float64Array(NS + 1);
for (let i = 0; i <= NS; i++) halfT[i] = bladeThickness(S[i]) / 2;
const compliance = new Float64Array(NS + 1);
for (let i = 0; i <= NS; i++) {
  const s = S[i],
    w = Math.max(bladeWidth(s), 0.3),
    t = halfT[i] * 2;
  compliance[i] = 1 / (w * t * t * t);
}
const NB = 3;
const basisK = [new Float64Array(NS + 1), new Float64Array(NS + 1), new Float64Array(NS + 1)];
for (let i = 0; i <= NS; i++) {
  const s = S[i];
  if (s >= TWEEZER.clampS) continue;
  const c = compliance[i];
  const fg = TWEEZER.pressS;
  const lever = s > fg ? s - fg : 0;
  const pad = smooth01((s - fg + 4) / 8);
  basisK[0][i] = c * (lever * 0.85 + pad * (s - fg + 4) * 0.15 * (s > fg - 4 ? 1 : 0));
  basisK[1][i] = c * Math.max(0, s - TWEEZER.gripS);
  basisK[2][i] = c * smooth01((s - 6) / 10) * (1 - smooth01((s - 40) / 15)) * 10;
}
for (let b = 0; b < NB; b++) {
  let m = 0;
  for (let i = 0; i <= NS; i++) m = Math.max(m, Math.abs(basisK[b][i]));
  for (let i = 0; i <= NS; i++) basisK[b][i] /= m * 40;
}
const phiClosed = new Float64Array(NS + 1);
{
  const nx = new Float64Array(NS + 1);
  for (let i = 0; i <= NS; i++) nx[i] = closedInner(S[i]) + halfT[i];
  for (let i = 0; i <= NS; i++) {
    const a = Math.max(0, i - 1),
      b = Math.min(NS, i + 1);
    let slope = (nx[b] - nx[a]) / (S[b] - S[a]);
    if (S[i] >= TWEEZER.clampS) slope = 0;
    phiClosed[i] = Math.asin(Math.max(-0.5, Math.min(0.5, slope)));
  }
}
const basisPhi = basisK.map((k) => {
  const p = new Float64Array(NS + 1);
  for (let i = NS - 1; i >= 0; i--) {
    if (S[i] >= TWEEZER.clampS) {
      p[i] = 0;
      continue;
    }
    p[i] = p[i + 1] - 0.5 * (k[i] + k[i + 1]) * DS;
  }
  return p;
});
const IC = Math.round(TWEEZER.clampS / DS);
const B0 = basisPhi[0],
  B1 = basisPhi[1],
  B2 = basisPhi[2];
function integrate(coef, out) {
  const phi = out.phi,
    x = out.x,
    y = out.y;
  const c0 = coef[0],
    c1 = coef[1],
    c2 = coef[2];
  for (let i = 0; i <= NS; i++) phi[i] = phiClosed[i] + c0 * B0[i] + c1 * B1[i] + c2 * B2[i];
  x[IC] = closedInner(TWEEZER.clampS) + halfT[IC];
  y[IC] = 0;
  for (let i = IC + 1; i <= NS; i++) {
    const pm = 0.5 * (phi[i] + phi[i - 1]);
    x[i] = x[i - 1] + Math.sin(pm) * DS;
    y[i] = y[i - 1] + Math.cos(pm) * DS;
  }
  for (let i = IC - 1; i >= 0; i--) {
    const pm = 0.5 * (phi[i] + phi[i + 1]);
    x[i] = x[i + 1] - Math.sin(pm) * DS;
    y[i] = y[i + 1] - Math.cos(pm) * DS;
  }
  const ig = Math.round(TWEEZER.gripS / DS);
  const iy = y[ig] + halfT[ig] * Math.sin(phi[ig]);
  for (let i = 0; i <= NS; i++) y[i] -= iy;
  return out;
}
function sampleRaw(c, s) {
  const f = Math.max(0, Math.min(NS, s / DS));
  const i = Math.min(NS - 1, Math.floor(f)),
    t = f - i;
  return {
    x: c.x[i] + (c.x[i + 1] - c.x[i]) * t,
    y: c.y[i] + (c.y[i + 1] - c.y[i]) * t,
    phi: c.phi[i] + (c.phi[i + 1] - c.phi[i]) * t,
  };
}
function newLine() {
  return { x: new Float64Array(NS + 1), y: new Float64Array(NS + 1), phi: new Float64Array(NS + 1) };
}
function innerAt(c, s) {
  const g = sampleRaw(c, s),
    h = bladeThickness(s) / 2;
  return { x: g.x - h * Math.cos(g.phi), y: g.y + h * Math.sin(g.phi), phi: g.phi };
}
function innerSlope(c, s) {
  const e = 0.05;
  const a = innerAt(c, Math.max(0, s - e)),
    b = innerAt(c, s + e);
  return Math.atan2(b.x - a.x, b.y - a.y);
}
export function tipAngleTarget(opening) {
  const u = Math.max(0, opening) / TWEEZER.restOpening;
  return -((3.2 * Math.PI) / 180) * Math.pow(u, 1.8);
}
const IG = Math.round(TWEEZER.gripS / DS),
  IF = Math.round(TWEEZER.pressS / DS);
const meas = new Float64Array(3),
  Jac = new Float64Array(9);
const X0 = closedInner(TWEEZER.clampS) + halfT[IC];
function measure(coef) {
  const c0 = coef[0],
    c1 = coef[1],
    c2 = coef[2];
  let x = X0,
    y = 0,
    d0 = 0,
    d1 = 0,
    d2 = 0;
  let pn = phiClosed[IC];
  let bx = 0,
    by = 0,
    a0 = 0,
    a1 = 0,
    a2 = 0,
    f0 = 0,
    f1 = 0,
    f2 = 0,
    gx = 0,
    g0 = 0,
    g1 = 0,
    g2 = 0;
  for (let i = IC - 1; i >= IG - 1; i--) {
    const p = phiClosed[i] + c0 * B0[i] + c1 * B1[i] + c2 * B2[i];
    const pm = 0.5 * (p + pn);
    pn = p;
    const dx = Math.sin(pm) * DS,
      dy = Math.cos(pm) * DS;
    x -= dx;
    y -= dy;
    const k0 = 0.5 * (B0[i] + B0[i + 1]),
      k1 = 0.5 * (B1[i] + B1[i + 1]),
      k2 = 0.5 * (B2[i] + B2[i + 1]);
    d0 -= dy * k0;
    d1 -= dy * k1;
    d2 -= dy * k2;
    if (i === IF) {
      const h = halfT[i],
        sn = Math.sin(p);
      meas[2] = x - h * Math.cos(p);
      Jac[6] = d0 + h * sn * B0[i];
      Jac[7] = d1 + h * sn * B1[i];
      Jac[8] = d2 + h * sn * B2[i];
    } else if (i <= IG + 1) {
      const h = halfT[i],
        sn = Math.sin(p),
        cs = Math.cos(p);
      const ix = x - h * cs,
        iy = y + h * sn;
      const q0 = d0 + h * sn * B0[i],
        q1 = d1 + h * sn * B1[i],
        q2 = d2 + h * sn * B2[i];
      if (i === IG + 1) {
        bx = ix;
        by = iy;
        f0 = q0;
        f1 = q1;
        f2 = q2;
      } else if (i === IG) {
        gx = ix;
        g0 = q0;
        g1 = q1;
        g2 = q2;
      } else {
        const sx = 0.5 * (bx - ix),
          sy = 0.5 * (by - iy),
          w = sy / (sx * sx + sy * sy);
        meas[1] = Math.atan2(sx, sy);
        Jac[3] = 0.5 * (f0 - q0) * w;
        Jac[4] = 0.5 * (f1 - q1) * w;
        Jac[5] = 0.5 * (f2 - q2) * w;
      }
    }
  }
  meas[0] = 2 * gx;
  Jac[0] = 2 * g0;
  Jac[1] = 2 * g1;
  Jac[2] = 2 * g2;
  return meas;
}
const det3 = (a, b, c, d, e, f, g, h, i) => a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
function newton(coef, opening, angle, pressX) {
  const free = pressX === null;
  if (free) coef[1] = 0;
  for (let it = 0; it < 10; it++) {
    measure(coef);
    const r0 = opening - meas[0],
      r1 = angle - meas[1];
    const J = Jac;
    const j6 = free ? 0 : J[6],
      j7 = free ? 1 : J[7],
      j8 = free ? 0 : J[8],
      r2 = free ? 0 : pressX - meas[2];
    if (Math.abs(r0) < 1e-9 && Math.abs(r1) < 1e-10 && Math.abs(r2) < 1e-9) break;
    const D = det3(J[0], J[1], J[2], J[3], J[4], J[5], j6, j7, j8);
    const u0 = det3(r0, J[1], J[2], r1, J[4], J[5], r2, j7, j8) / D;
    const u1 = det3(J[0], r0, J[2], J[3], r1, J[5], j6, r2, j8) / D;
    const u2 = det3(J[0], J[1], r0, J[3], J[4], r1, j6, j7, r2) / D;
    const big = Math.max(Math.abs(u0), Math.abs(u1), Math.abs(u2)),
      st = big > 2 ? 2 / big : 1;
    coef[0] += u0 * st;
    coef[1] += u1 * st;
    coef[2] += u2 * st;
    if (big * st < 1e-10) break;
  }
  return coef;
}
export function squeezeTravel(opening) {
  return Math.min(0.12, 0.03 + 0.05 * opening);
}
const warm = [];
function warmFor(o) {
  const k = Math.round(o / 0.5);
  if (!warm[k]) warm[k] = newton([0, 0, 0], k * 0.5, tipAngleTarget(k * 0.5), null);
  return warm[k];
}
function relaxedCoef(o) {
  return newton(warmFor(o).slice(), o, tipAngleTarget(o), null);
}
const refX = [];
function refAt(k) {
  if (refX[k] === undefined) refX[k] = measure(warmFor(k * 0.5))[2];
  return refX[k];
}
function refPressX(o) {
  const f = Math.max(0, Math.min(TWEEZER.maxOpening / 0.5 - 0.000001, o / 0.5));
  const i = Math.floor(f),
    t = f - i;
  return refAt(i) + (refAt(i + 1) - refAt(i)) * t;
}
export function solveBlade(opening, squeeze = 0, reuse = null) {
  const o = Math.max(0, Math.min(TWEEZER.maxOpening, opening));
  const q = Math.max(0, Math.min(1, squeeze));
  const coef =
    q > 0 ? newton(warmFor(o).slice(), o, tipAngleTarget(o), refPressX(o) - q * squeezeTravel(o)) : relaxedCoef(o);
  const line = integrate(coef, reuse ? reuse.line : newLine());
  if (reuse) {
    reuse.opening = o;
    reuse.squeeze = q;
    reuse.coef = coef;
    return reuse;
  }
  return makeShape(line, o, q, coef);
}
function makeShape(line, opening, squeeze, coef) {
  const shape = {
    opening,
    squeeze,
    coef,
    line,
    at(s) {
      return sampleRaw(line, s);
    },
    inner(s) {
      return innerAt(line, s);
    },
    outer(s) {
      const g = sampleRaw(line, s),
        h = bladeThickness(s) / 2;
      return { x: g.x + h * Math.cos(g.phi), y: g.y - h * Math.sin(g.phi), phi: g.phi };
    },
    innerSlope(s) {
      return innerSlope(line, s);
    },
  };
  return shape;
}
export const _debug = { S, basisPhi, phiClosed, NS, DS, compliance };
export const JOINT_S = [0.4, 10, 20, 30, 42, 58, 78, 104];
export const RIGID_TIP_S = 3.0;
export function jointWeights(s) {
  const J = JOINT_S;
  if (s <= RIGID_TIP_S) return [0, 0, 0];
  if (s >= J[J.length - 1]) return [J.length - 1, J.length - 1, 0];
  if (s < J[1]) {
    const t = (s - RIGID_TIP_S) / (J[1] - RIGID_TIP_S);
    return [0, 1, t * t * (3 - 2 * t)];
  }
  let i = 1;
  while (J[i + 1] < s) i++;
  const t = (s - J[i]) / (J[i + 1] - J[i]);
  return [i, i + 1, t];
}
export function jointFrame(shape, j, side) {
  const c = shape.at(JOINT_S[j]);
  return { position: [side * c.x, c.y, 0], angle: -side * c.phi };
}
