import { vert } from '../../corals/emit.js';

const A4 = new Float64Array(4);
const hs = (a, b, c) => {
  const h = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return h - Math.floor(h);
};

export function knobLimb(M, s, P, R, n, sides, attr, cone, twist, dome = 0, knob = 0.2, flat = 1) {
  const v0 = M.nv;
  let tx = P[3] - P[0],
    ty = P[4] - P[1],
    tz = P[5] - P[2];
  const up = Math.abs(ty) >= 0.9 * Math.hypot(tx, ty, tz);
  let bx = up ? 1 : tz,
    by = 0,
    bz = up ? 0 : -tx;
  let sl = 0.3,
    cx = 0,
    cy = 0,
    cz = 0;
  const ring = (x, y, z, r, slope, k, amp) => {
    const nl = 1 / Math.sqrt(1 + slope * slope);
    for (let i = 0; i < sides; i++) {
      const an = (i / sides) * 6.283185 + twist,
        ca = Math.cos(an),
        sa = Math.sin(an);
      const h = hs(i, k, twist),
        w = 1 + amp * ((i + k) & 1 ? 0.4 + 0.8 * h : -0.5 * h);
      const ex = bx * ca + cx * sa,
        ey = by * ca + cy * sa,
        ez = bz * ca + cz * sa;
      const sp = slope + (w - 1) * 1.5;
      vert(
        M,
        s,
        x + (bx * ca * flat + cx * sa) * r * w,
        y + (by * ca * flat + cy * sa) * r * w,
        z + (bz * ca * flat + cz * sa) * r * w,
        (ex + tx * sp) * nl,
        (ey + ty * sp) * nl,
        (ez + tz * sp) * nl,
        0,
        0,
        Math.min(1, A4[0] * (1.0 + 0.3 * (w - 1))),
        A4[1],
        A4[2],
        A4[3],
      );
    }
  };
  for (let k = 0; k < n; k++) {
    const o = k * 3,
      a = Math.max(0, k - 1) * 3,
      b = Math.min(n - 1, k + 1) * 3;
    tx = P[b] - P[a];
    ty = P[b + 1] - P[a + 1];
    tz = P[b + 2] - P[a + 2];
    let l = Math.hypot(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    const d = bx * tx + by * ty + bz * tz;
    bx -= tx * d;
    by -= ty * d;
    bz -= tz * d;
    l = Math.hypot(bx, by, bz) || 1;
    bx /= l;
    by /= l;
    bz /= l;
    cx = ty * bz - tz * by;
    cy = tz * bx - tx * bz;
    cz = tx * by - ty * bx;
    attr(k, A4);
    if (k < n - 1)
      sl = Math.max(
        -1,
        Math.min(1.5, (R[k] - R[k + 1]) / (Math.hypot(P[o + 3] - P[o], P[o + 4] - P[o + 1], P[o + 5] - P[o + 2]) || 1)),
      );
    const t = k / (n - 1);
    ring(P[o], P[o + 1], P[o + 2], R[k], k < n - 1 ? sl : Math.max(sl, 0.3), k, k === 0 ? 0 : knob * (0.4 + 0.6 * t));
  }
  const o = (n - 1) * 3,
    r = R[n - 1],
    ext = r * cone;
  for (let j = 1; j <= dome; j++) {
    const th = (j / (dome + 0.6)) * 1.5708,
      f = Math.sin(th) * r * cone;
    ring(P[o] + tx * f, P[o + 1] + ty * f, P[o + 2] + tz * f, r * Math.cos(th), Math.min(3, Math.tan(th) / cone), n, 0);
  }
  for (let k = 0; k < n + dome - 1; k++)
    for (let i = 0; i < sides; i++) {
      const a = v0 + k * sides + i,
        b = v0 + k * sides + ((i + 1) % sides);
      M.tri(a, b, b + sides);
      M.tri(a, b + sides, a + sides);
    }
  const t = vert(
    M,
    s,
    P[o] + tx * ext,
    P[o + 1] + ty * ext,
    P[o + 2] + tz * ext,
    tx,
    ty,
    tz,
    0,
    0,
    A4[0],
    A4[1],
    A4[2],
    A4[3],
  );
  const last = v0 + (n + dome - 1) * sides;
  for (let i = 0; i < sides; i++) M.tri(last + i, last + ((i + 1) % sides), t);
  return v0;
}
