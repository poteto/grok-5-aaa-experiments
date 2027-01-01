//
export const id34 = () => new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);

export function mul34(A, a, B, b, O, o) {
  const a0 = A[a],
    a1 = A[a + 1],
    a2 = A[a + 2],
    a3 = A[a + 3],
    a4 = A[a + 4],
    a5 = A[a + 5],
    a6 = A[a + 6],
    a7 = A[a + 7],
    a8 = A[a + 8];
  for (let c = 0; c < 9; c += 3) {
    const x = B[b + c],
      y = B[b + c + 1],
      z = B[b + c + 2];
    O[o + c] = a0 * x + a3 * y + a6 * z;
    O[o + c + 1] = a1 * x + a4 * y + a7 * z;
    O[o + c + 2] = a2 * x + a5 * y + a8 * z;
  }
  const x = B[b + 9],
    y = B[b + 10],
    z = B[b + 11];
  O[o + 9] = a0 * x + a3 * y + a6 * z + A[a + 9];
  O[o + 10] = a1 * x + a4 * y + a7 * z + A[a + 10];
  O[o + 11] = a2 * x + a5 * y + a8 * z + A[a + 11];
  return O;
}
export function inv34(M, m, O, o) {
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) O[o + c * 3 + r] = M[m + r * 3 + c];
  const x = -M[m + 9],
    y = -M[m + 10],
    z = -M[m + 11];
  for (let r = 0; r < 3; r++) O[o + 9 + r] = O[o + r] * x + O[o + 3 + r] * y + O[o + 6 + r] * z;
  return O;
}
export const xfP = (M, m, x, y, z, out = [0, 0, 0]) => {
  out[0] = M[m] * x + M[m + 3] * y + M[m + 6] * z + M[m + 9];
  out[1] = M[m + 1] * x + M[m + 4] * y + M[m + 7] * z + M[m + 10];
  out[2] = M[m + 2] * x + M[m + 5] * y + M[m + 8] * z + M[m + 11];
  return out;
};
export const xfV = (M, m, x, y, z, out = [0, 0, 0]) => {
  out[0] = M[m] * x + M[m + 3] * y + M[m + 6] * z;
  out[1] = M[m + 1] * x + M[m + 4] * y + M[m + 7] * z;
  out[2] = M[m + 2] * x + M[m + 5] * y + M[m + 8] * z;
  return out;
};
export const toLocal = (M, m, x, y, z, out = [0, 0, 0]) => {
  x -= M[m + 9];
  y -= M[m + 10];
  z -= M[m + 11];
  out[0] = M[m] * x + M[m + 1] * y + M[m + 2] * z;
  out[1] = M[m + 3] * x + M[m + 4] * y + M[m + 5] * z;
  out[2] = M[m + 6] * x + M[m + 7] * y + M[m + 8] * z;
  return out;
};

/*                                      */
export function setZY(O, o, rz, yaw, x, y, z) {
  const c = Math.cos(rz),
    s = Math.sin(rz),
    a = yaw ? Math.cos(yaw) : 1,
    b = yaw ? Math.sin(yaw) : 0;
  O[o] = a * c;
  O[o + 1] = s;
  O[o + 2] = -b * c;
  O[o + 3] = -a * s;
  O[o + 4] = c;
  O[o + 5] = b * s;
  O[o + 6] = b;
  O[o + 7] = 0;
  O[o + 8] = a;
  O[o + 9] = x;
  O[o + 10] = y;
  O[o + 11] = z;
}
/*                                                                                         */
export function setAbout(O, o, cx, cy, cz, yaw, pitch, roll, dx, dy, dz) {
  const a = Math.cos(yaw),
    b = Math.sin(yaw),
    c = Math.cos(pitch),
    d = Math.sin(pitch),
    e = Math.cos(roll),
    f = Math.sin(roll);
  const m01 = -a * d,
    m11 = c,
    m21 = b * d,
    m02 = b,
    m22 = a;
  O[o] = a * c;
  O[o + 1] = d;
  O[o + 2] = -b * c;
  O[o + 3] = e * m01 + f * m02;
  O[o + 4] = e * m11;
  O[o + 5] = e * m21 + f * m22;
  O[o + 6] = -f * m01 + e * m02;
  O[o + 7] = -f * m11;
  O[o + 8] = -f * m21 + e * m22;
  O[o + 9] = cx + dx - (O[o] * cx + O[o + 3] * cy + O[o + 6] * cz);
  O[o + 10] = cy + dy - (O[o + 1] * cx + O[o + 4] * cy + O[o + 7] * cz);
  O[o + 11] = cz + dz - (O[o + 2] * cx + O[o + 5] * cy + O[o + 8] * cz);
}
/*                                                           */
export function setFrame(O, o, fx, fy, fz, ux, uy, uz, px, py, pz) {
  let l = Math.hypot(fx, fy, fz) || 1;
  fx /= l;
  fy /= l;
  fz /= l;
  let rx = fy * uz - fz * uy,
    ry = fz * ux - fx * uz,
    rz = fx * uy - fy * ux;
  l = Math.hypot(rx, ry, rz) || 1;
  rx /= l;
  ry /= l;
  rz /= l;
  O[o] = fx;
  O[o + 1] = fy;
  O[o + 2] = fz;
  O[o + 3] = ry * fz - rz * fy;
  O[o + 4] = rz * fx - rx * fz;
  O[o + 5] = rx * fy - ry * fx;
  O[o + 6] = rx;
  O[o + 7] = ry;
  O[o + 8] = rz;
  O[o + 9] = px;
  O[o + 10] = py;
  O[o + 11] = pz;
}
export function fromQuat(O, o, p, q) {
  const x = q[0],
    y = q[1],
    z = q[2],
    w = q[3];
  O[o] = 1 - 2 * (y * y + z * z);
  O[o + 1] = 2 * (x * y + z * w);
  O[o + 2] = 2 * (x * z - y * w);
  O[o + 3] = 2 * (x * y - z * w);
  O[o + 4] = 1 - 2 * (x * x + z * z);
  O[o + 5] = 2 * (y * z + x * w);
  O[o + 6] = 2 * (x * z + y * w);
  O[o + 7] = 2 * (y * z - x * w);
  O[o + 8] = 1 - 2 * (x * x + y * y);
  O[o + 9] = p[0];
  O[o + 10] = p[1];
  O[o + 11] = p[2];
  return O;
}
export function toPose(M, m) {
  const m00 = M[m],
    m10 = M[m + 1],
    m20 = M[m + 2],
    m01 = M[m + 3],
    m11 = M[m + 4],
    m21 = M[m + 5],
    m02 = M[m + 6],
    m12 = M[m + 7],
    m22 = M[m + 8];
  const tr = m00 + m11 + m22;
  let x, y, z, w, s;
  if (tr > 0) {
    s = Math.sqrt(tr + 1) * 2;
    w = s / 4;
    x = (m21 - m12) / s;
    y = (m02 - m20) / s;
    z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    w = (m21 - m12) / s;
    x = s / 4;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = s / 4;
    z = (m12 + m21) / s;
  } else {
    s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = s / 4;
  }
  return { position: [M[m + 9], M[m + 10], M[m + 11]], quaternion: [x, y, z, w] };
}
