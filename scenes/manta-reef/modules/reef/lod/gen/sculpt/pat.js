export const LAYER = {
  1: [16, 0.3, 0.17],
  2: [14, 0.28, 0.2],
  3: [9, 0.24, 0.14],
  4: [7, 0.28, 0.17],
  14: [17, 0.48, 0.14],
  15: [10, 0.3, 0.17],
  16: [11, 0.3, 0.2],
  17: [18, 0.5, 0.14],
};

export function fastPattern(col, env, pat, f, s) {
  const R = env.relief;
  if (!R || !R.mips) return null;
  const rec = col.rec,
    [t1, ax, t2] = pat.frame,
    ci = col.id;
  const fr = (v) => v - Math.floor(v),
    o0 = fr(ci * 0.7548),
    o1 = fr(ci * 0.5698),
    o2 = fr(ci * 0.3217);
  const layer = f.skin,
    RS = R.size,
    nm = R.mips.length - 1;
  const tex = (u, v, L) => {
    const n = RS >> L,
      M = R.mips[L],
      base = layer * n * n * 4,
      mk = n - 1;
    const x = u * n - 0.5,
      y = v * n - 0.5,
      xi = Math.floor(x),
      yi = Math.floor(y),
      fx = x - xi,
      fy = y - yi;
    const a = (xi & mk) * 4,
      b = ((xi + 1) & mk) * 4,
      r0 = base + (yi & mk) * n * 4 + 2,
      r1 = base + ((yi + 1) & mk) * n * 4 + 2;
    return ((M[r0 + a] * (1 - fx) + M[r0 + b] * fx) * (1 - fy) + (M[r1 + a] * (1 - fx) + M[r1 + b] * fx) * fy) / 255;
  };
  const lodOf = (foot) => {
    const l = Math.round(Math.log2(Math.max(1e-4, foot * s * RS)));
    return l < 0 ? 0 : l > nm ? nm : l;
  };
  if (f.mode === 2)
    return (x, y, z, foot) => {
      const wx = x - rec[28],
        wy = y - rec[29],
        wz = z - rec[30];
      const rx = wx * t1[0] + wy * t1[1] + wz * t1[2],
        ry = wx * ax[0] + wy * ax[1] + wz * ax[2],
        rz = wx * t2[0] + wy * t2[1] + wz * t2[2];
      const len = Math.max(Math.sqrt(rx * rx + ry * ry + rz * rz), 1e-3),
        dx = rx / len,
        dy = ry / len,
        dz = rz / len,
        rho = Math.sqrt(dx * dx + dz * dz);
      const th = Math.acos(Math.min(1, Math.max(-0.95, dy))),
        S = (rec[31] * 0.3 + len * 0.7) * s;
      const qx = rho > 1e-4 ? dx / rho : 1,
        qz = rho > 1e-4 ? dz / rho : 0;
      return tex(qx * th * S + o0, qz * th * S + o1, lodOf(foot));
    };
  return (x, y, z, foot, nx, ny, nz) => {
    const wx = x - rec[0],
      wy = y - rec[1],
      wz = z - rec[2];
    const r0 = (wx * t1[0] + wy * t1[1] + wz * t1[2]) * s + o0,
      r1 = (wx * ax[0] + wy * ax[1] + wz * ax[2]) * s + o1,
      r2 = (wx * t2[0] + wy * t2[1] + wz * t2[2]) * s + o2;
    let q0 = Math.abs(nx * t1[0] + ny * t1[1] + nz * t1[2]),
      q1 = Math.abs(nx * ax[0] + ny * ax[1] + nz * ax[2]),
      q2 = Math.abs(nx * t2[0] + ny * t2[1] + nz * t2[2]);
    q0 *= q0;
    q0 *= q0;
    q0 *= q0;
    q1 *= q1;
    q1 *= q1;
    q1 *= q1;
    q2 *= q2;
    q2 *= q2;
    q2 *= q2;
    const lo = Math.min(q0, q1, q2),
      L = lodOf(foot);
    const k0 = q0 >= q1 && q0 >= q2 ? 0 : q1 >= q2 ? 1 : 2,
      w0 = (k0 === 0 ? q0 : k0 === 1 ? q1 : q2) - lo;
    if (k0 === 0) q0 = -1;
    else if (k0 === 1) q1 = -1;
    else q2 = -1;
    const k1 = q0 >= q1 && q0 >= q2 ? 0 : q1 >= q2 ? 1 : 2,
      w1 = Math.max((k1 === 0 ? q0 : k1 === 1 ? q1 : q2) - lo, 0),
      wb = w1 / Math.max(w0 + w1, 1e-6);
    const A = k0 === 0 ? tex(r2, r1, L) : k0 === 1 ? tex(r2, r0, L) : tex(r0, r1, L);
    if (wb <= 0.03) return A;
    const B =
      k1 === 0 ? tex(r2 + 0.37, r1 + 0.37, L) : k1 === 1 ? tex(r2 + 0.37, r0 + 0.37, L) : tex(r0 + 0.37, r1 + 0.37, L);
    return A + (B - A) * wb;
  };
}
