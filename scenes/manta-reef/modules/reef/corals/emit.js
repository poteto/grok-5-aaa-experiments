import { clamp, sat, mix, sstep, TAU } from './util.js';

export function vert(M, s, u, h, v, nu, nh, nv, tu, tv, ao, tip, dead, tone) {
  return M.v(
    s.wx(u, h, v),
    s.wy(u, h, v),
    s.wz(u, h, v),
    s.dx(nu, nh, nv),
    s.dy(nu, nh, nv),
    s.dz(nu, nh, nv),
    tu,
    tv,
    ao,
    tip,
    dead,
    tone,
  );
}

const O = new Float64Array(9);
export function sheet(M, s, na, nr, fn, flip = false, a0 = 0, a1 = TAU, pole = true) {
  const closed = a1 - a0 >= TAU - 1e-6;
  const cols = closed ? na : na + 1;
  const v0 = M.nv,
    i0 = M.ni;
  let start = v0,
    j0 = 0;
  const id = (i, j) => start + (j - j0) * cols + (closed ? i % na : i);
  const span = a1 - a0;
  if (M.bare) {
    M.reserve((nr + 1) * cols + 1, 0);
    const F = M.F;
    let w = v0 * 8;
    if (pole) {
      fn(0, 0, a0 + (span * 0) / na, 0 / nr, O);
      const u = O[0],
        h = O[1],
        v = O[2];
      F[w] = s.wx(u, h, v);
      F[w + 1] = s.wy(u, h, v);
      F[w + 2] = s.wz(u, h, v);
      w += 8;
      start = v0 + 1;
      j0 = 1;
    }
    for (let j = j0; j <= nr; j++)
      for (let i = 0; i < cols; i++, w += 8) {
        fn(i, j, a0 + (span * i) / na, j / nr, O);
        const u = O[0],
          h = O[1],
          v = O[2];
        F[w] = s.wx(u, h, v);
        F[w + 1] = s.wy(u, h, v);
        F[w + 2] = s.wz(u, h, v);
      }
    M.nv = w / 8;
    return { v0, i0, id };
  }
  const nx = s.dx(0, 1, 0),
    ny = s.dy(0, 1, 0),
    nz = s.dz(0, 1, 0);
  if (pole) {
    fn(0, 0, a0 + (span * 0) / na, 0 / nr, O);
    const u = O[0],
      h = O[1],
      v = O[2];
    M.v(s.wx(u, h, v), s.wy(u, h, v), s.wz(u, h, v), nx, ny, nz, O[3], O[4], O[5], O[6], O[7], O[8]);
    start = v0 + 1;
    j0 = 1;
  }
  for (let j = j0; j <= nr; j++) {
    const f = j / nr;
    for (let i = 0; i < cols; i++) {
      fn(i, j, a0 + (span * i) / na, f, O);
      const u = O[0],
        h = O[1],
        v = O[2];
      M.v(s.wx(u, h, v), s.wy(u, h, v), s.wz(u, h, v), nx, ny, nz, O[3], O[4], O[5], O[6], O[7], O[8]);
    }
  }
  const js = Math.max(1, j0);
  M.reserve(0, na * ((pole ? 3 : 0) + 6 * Math.max(0, nr - js)));
  const I = M.I;
  let t = M.ni;
  for (let i = 0; i < na; i++) {
    const i1 = closed && i + 1 === na ? 0 : i + 1;
    if (pole) {
      I[t] = v0;
      if (flip) {
        I[t + 1] = start + i;
        I[t + 2] = start + i1;
      } else {
        I[t + 1] = start + i1;
        I[t + 2] = start + i;
      }
      t += 3;
    }
    for (let j = js; j < nr; j++) {
      const r = start + (j - j0) * cols,
        a = r + i,
        d = a + cols;
      const b = r + i1,
        c = b + cols;
      if (flip) {
        I[t] = a;
        I[t + 1] = c;
        I[t + 2] = b;
        I[t + 3] = a;
        I[t + 4] = d;
        I[t + 5] = c;
      } else {
        I[t] = a;
        I[t + 1] = b;
        I[t + 2] = c;
        I[t + 3] = a;
        I[t + 4] = c;
        I[t + 5] = d;
      }
      t += 6;
    }
  }
  M.ni = t;
  M.finish(v0, i0);
  return { v0, i0, id };
}

const A4 = new Float64Array(4);
let CS = new Float64Array(48);
export function tube(M, s, P, R, n, sides, attr, cap = 1, flat = 1, twist = 0, wob = 0, circ = 0) {
  const v0 = M.nv;
  let tx = P[3] - P[0],
    ty = P[4] - P[1],
    tz = P[5] - P[2];
  let l = Math.hypot(tx, ty, tz) || 1;
  tx /= l;
  ty /= l;
  tz /= l;
  let bx, by, bz;
  if (Math.abs(ty) < 0.9) {
    bx = tz;
    by = 0;
    bz = -tx;
  } else {
    bx = 1;
    by = 0;
    bz = 0;
  }
  let d = bx * tx + by * ty + bz * tz;
  bx -= tx * d;
  by -= ty * d;
  bz -= tz * d;
  l = Math.hypot(bx, by, bz);
  bx /= l;
  by /= l;
  bz /= l;
  const C = 0,
    bare = M.bare;
  const seam = sides;
  if (CS.length < sides * 3) CS = new Float64Array(sides * 6);
  for (let i = 0; i < sides; i++) {
    const an = (i / sides) * TAU + twist;
    CS[i * 3] = an;
    CS[i * 3 + 1] = Math.cos(an);
    CS[i * 3 + 2] = Math.sin(an);
  }
  for (let k = 0; k < n; k++) {
    const o = k * 3,
      a = Math.max(0, k - 1) * 3,
      b = Math.min(n - 1, k + 1) * 3;
    tx = P[b] - P[a];
    ty = P[b + 1] - P[a + 1];
    tz = P[b + 2] - P[a + 2];
    l = Math.hypot(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    d = bx * tx + by * ty + bz * tz;
    bx -= tx * d;
    by -= ty * d;
    bz -= tz * d;
    l = Math.hypot(bx, by, bz) || 1;
    bx /= l;
    by /= l;
    bz /= l;
    const cx = ty * bz - tz * by,
      cy = tz * bx - tx * bz,
      cz = tx * by - ty * bx;
    const r = R[k],
      wk = wob ? Math.sin(k * 2.9 + twist * 11) * 0.5 : 0;
    if (bare) {
      for (let i = 0; i < sides; i++) {
        const ca = CS[i * 3 + 1],
          sa = CS[i * 3 + 2];
        const w = wob ? 1 + wob * (Math.sin(CS[i * 3] * 2 + k * 2.3 + twist * 5) * 0.7 + wk) : 1;
        const pu = P[o] + (bx * ca * flat + cx * sa) * r * w,
          ph = P[o + 1] + (by * ca * flat + cy * sa) * r * w,
          pv = P[o + 2] + (bz * ca * flat + cz * sa) * r * w;
        M.v(s.wx(pu, ph, pv), s.wy(pu, ph, pv), s.wz(pu, ph, pv));
      }
      continue;
    }
    attr(k, A4);
    const slope =
      k < n - 1
        ? (R[k] - R[k + 1]) / (Math.hypot(P[o + 3] - P[o], P[o + 4] - P[o + 1], P[o + 5] - P[o + 2]) || 1)
        : 0.3;
    for (let i = 0; i < sides; i++) {
      const an = CS[i * 3],
        ca = CS[i * 3 + 1],
        sa = CS[i * 3 + 2];
      const w = wob ? 1 + wob * (Math.sin(an * 2 + k * 2.3 + twist * 5) * 0.7 + wk) : 1;
      const ex = bx * ca + cx * sa,
        ey = by * ca + cy * sa,
        ez = bz * ca + cz * sa;
      const pu = P[o] + (bx * ca * flat + cx * sa) * r * w,
        ph = P[o + 1] + (by * ca * flat + cy * sa) * r * w,
        pv = P[o + 2] + (bz * ca * flat + cz * sa) * r * w;
      let nu = ex + tx * slope,
        nh = ey + ty * slope,
        nv = ez + tz * slope;
      const nl = Math.hypot(nu, nh, nv);
      nu /= nl;
      nh /= nl;
      nv /= nl;
      vert(M, s, pu, ph, pv, nu, nh, nv, 0, 0, A4[0], A4[1], A4[2], A4[3]);
    }
  }
  if (!bare)
    for (let k = 0; k < n - 1; k++)
      for (let i = 0; i < sides; i++) {
        const a = v0 + k * seam + i,
          b = v0 + k * seam + ((i + 1) % sides),
          c = b + seam,
          e = a + seam;
        M.tri(a, b, c);
        M.tri(a, c, e);
      }
  if (cap) {
    const o = (n - 1) * 3,
      r = R[n - 1],
      ext = cap === 1 ? r * 1.2 : cap === 4 ? r * 0.8 : cap === 2 ? r * 0.45 : r * 0.1;
    const tipI = vert(
      M,
      s,
      P[o] + tx * ext,
      P[o + 1] + ty * ext,
      P[o + 2] + tz * ext,
      tx,
      ty,
      tz,
      C * 0.5,
      0,
      A4[0],
      A4[1],
      A4[2],
      A4[3],
    );
    const last = v0 + (n - 1) * seam;
    for (let i = 0; i < sides; i++) M.tri(last + i, last + ((i + 1) % sides), tipI);
  }
  return v0;
}

const NB = new Float64Array(9),
  INV0 = 1 / Math.hypot(1, 0.3),
  INV1 = 1 / Math.hypot(1, 0.8);
export function nub(M, s, x, y, z, dx, dy, dz, len, r, ao, tip, tone, taper = 0.7) {
  const l = Math.hypot(dx, dy, dz) || 1;
  dx /= l;
  dy /= l;
  dz /= l;
  let bx = dz,
    by = 0,
    bz = -dx,
    bl = Math.hypot(bx, bz);
  if (bl < 0.1) {
    bx = 1;
    bz = 0;
    bl = 1;
  }
  bx /= bl;
  bz /= bl;
  const d = bx * dx + bz * dz;
  bx -= dx * d;
  by -= dy * d;
  bz -= dz * d;
  bl = Math.hypot(bx, by, bz);
  bx /= bl;
  by /= bl;
  bz /= bl;
  const cx = dy * bz - dz * by,
    cy = dz * bx - dx * bz,
    cz = dx * by - dy * bx;
  const v0 = M.nv,
    L1 = len * 0.75;
  for (let i = 0; i < 3; i++) {
    const an = (i / 3) * TAU + tone * 6,
      ca = Math.cos(an),
      sa = Math.sin(an);
    NB[i * 3] = bx * ca + cx * sa;
    NB[i * 3 + 1] = by * ca + cy * sa;
    NB[i * 3 + 2] = bz * ca + cz * sa;
  }
  if (M.bare) {
    for (let k = 0; k < 2; k++)
      for (let i = 0; i < 3; i++) {
        const rr = k ? r * taper : r,
          o = k ? L1 : 0,
          u = x + dx * o + NB[i * 3] * rr,
          h = y + dy * o + NB[i * 3 + 1] * rr,
          v = z + dz * o + NB[i * 3 + 2] * rr;
        M.v(s.wx(u, h, v), s.wy(u, h, v), s.wz(u, h, v));
      }
    const u = x + dx * len,
      h = y + dy * len,
      v = z + dz * len;
    M.v(s.wx(u, h, v), s.wy(u, h, v), s.wz(u, h, v));
    return;
  }
  for (let k = 0; k < 2; k++)
    for (let i = 0; i < 3; i++) {
      const ex = NB[i * 3],
        ey = NB[i * 3 + 1],
        ez = NB[i * 3 + 2],
        rr = k ? r * taper : r,
        o = k ? L1 : 0,
        up = k ? 0.8 : 0.3,
        inv = k ? INV1 : INV0;
      vert(
        M,
        s,
        x + dx * o + ex * rr,
        y + dy * o + ey * rr,
        z + dz * o + ez * rr,
        (ex + dx * up) * inv,
        (ey + dy * up) * inv,
        (ez + dz * up) * inv,
        0,
        0,
        k ? 0.95 : ao,
        k ? tip : 0,
        0,
        tone,
      );
    }
  const t = vert(M, s, x + dx * len, y + dy * len, z + dz * len, dx, dy, dz, 0, 0, 1, tip, 0, tone);
  for (let i = 0; i < 3; i++) {
    const a = v0 + i,
      b = v0 + ((i + 1) % 3);
    M.tri(a, b, b + 3);
    M.tri(a, b + 3, a + 3);
    M.tri(a + 3, b + 3, t);
  }
}
