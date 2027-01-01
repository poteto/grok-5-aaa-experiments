export const vec = (v) =>
  v &&
  typeof v === 'object' &&
  v.length >= 3 &&
  Number.isFinite(+v[0]) &&
  Number.isFinite(+v[1]) &&
  Number.isFinite(+v[2])
    ? [+v[0], +v[1], +v[2]]
    : null;
export const sided = (v, s) => {
  v = vec(v);
  return v && [v[0], v[1], Math.abs(v[2]) * s];
};

export const xp = (M, b, p) => {
  const o = 16 * b;
  return [
    M[o] * p[0] + M[o + 4] * p[1] + M[o + 8] * p[2] + M[o + 12],
    M[o + 1] * p[0] + M[o + 5] * p[1] + M[o + 9] * p[2] + M[o + 13],
    M[o + 2] * p[0] + M[o + 6] * p[1] + M[o + 10] * p[2] + M[o + 14],
  ];
};
export const xd = (M, b, p) => {
  const o = 16 * b;
  return [
    M[o] * p[0] + M[o + 4] * p[1] + M[o + 8] * p[2],
    M[o + 1] * p[0] + M[o + 5] * p[1] + M[o + 9] * p[2],
    M[o + 2] * p[0] + M[o + 6] * p[1] + M[o + 10] * p[2],
  ];
};

export const xi = (M, b, p) => {
  const o = 16 * b,
    x = p[0] - M[o + 12],
    y = p[1] - M[o + 13],
    z = p[2] - M[o + 14];
  return [
    M[o] * x + M[o + 1] * y + M[o + 2] * z,
    M[o + 4] * x + M[o + 5] * y + M[o + 6] * z,
    M[o + 8] * x + M[o + 9] * y + M[o + 10] * z,
  ];
};

export function relR(M, p, c, R = new Float64Array(9)) {
  const a = 16 * p,
    b = 16 * c;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      R[3 * i + j] =
        M[a + 4 * i] * M[b + 4 * j] + M[a + 4 * i + 1] * M[b + 4 * j + 1] + M[a + 4 * i + 2] * M[b + 4 * j + 2];
  return R;
}

export function rToV(R) {
  const tr = R[0] + R[4] + R[8];
  let x, y, z, w;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    w = 0.25 / s;
    x = (R[7] - R[5]) * s;
    y = (R[2] - R[6]) * s;
    z = (R[3] - R[1]) * s;
  } else if (R[0] > R[4] && R[0] > R[8]) {
    const s = 2 * Math.sqrt(1 + R[0] - R[4] - R[8]);
    w = (R[7] - R[5]) / s;
    x = 0.25 * s;
    y = (R[1] + R[3]) / s;
    z = (R[2] + R[6]) / s;
  } else if (R[4] > R[8]) {
    const s = 2 * Math.sqrt(1 + R[4] - R[0] - R[8]);
    w = (R[2] - R[6]) / s;
    x = (R[1] + R[3]) / s;
    y = 0.25 * s;
    z = (R[5] + R[7]) / s;
  } else {
    const s = 2 * Math.sqrt(1 + R[8] - R[0] - R[4]);
    w = (R[3] - R[1]) / s;
    x = (R[2] + R[6]) / s;
    y = (R[5] + R[7]) / s;
    z = 0.25 * s;
  }
  if (w < 0) {
    x = -x;
    y = -y;
    z = -z;
    w = -w;
  }
  const s = Math.hypot(x, y, z);
  if (s < 1e-12) return [0, 0, 0];
  const a = (2 * Math.atan2(s, w)) / s;
  return [x * a, y * a, z * a];
}
export function vToR(v, R = new Float64Array(9)) {
  const a = Math.hypot(v[0], v[1], v[2]);
  if (a < 1e-12) {
    R.fill(0);
    R[0] = R[4] = R[8] = 1;
    return R;
  }
  const x = v[0] / a,
    y = v[1] / a,
    z = v[2] / a,
    c = Math.cos(a),
    s = Math.sin(a),
    t = 1 - c;
  R[0] = t * x * x + c;
  R[1] = t * x * y - s * z;
  R[2] = t * x * z + s * y;
  R[3] = t * x * y + s * z;
  R[4] = t * y * y + c;
  R[5] = t * y * z - s * x;
  R[6] = t * x * z - s * y;
  R[7] = t * y * z + s * x;
  R[8] = t * z * z + c;
  return R;
}
export function mulR(A, B, R = new Float64Array(9)) {
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) R[3 * i + j] = A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j];
  return R;
}

export function local(M, p, c) {
  const R = relR(M, p, c),
    a = 16 * p,
    b = 16 * c,
    d = [M[b + 12] - M[a + 12], M[b + 13] - M[a + 13], M[b + 14] - M[a + 14]];
  return { R, t: [0, 1, 2].map((i) => M[a + 4 * i] * d[0] + M[a + 4 * i + 1] * d[1] + M[a + 4 * i + 2] * d[2]) };
}
export const applyL = (L, x) =>
  [0, 1, 2].map((i) => L.R[3 * i] * x[0] + L.R[3 * i + 1] * x[1] + L.R[3 * i + 2] * x[2] + L.t[i]);

export function putLocal(M, p, c, L) {
  const a = 16 * p,
    b = 16 * c,
    R = L.R;
  for (let r = 0; r < 3; r++) {
    const m0 = M[a + r],
      m1 = M[a + 4 + r],
      m2 = M[a + 8 + r];
    M[b + r] = m0 * R[0] + m1 * R[3] + m2 * R[6];
    M[b + 4 + r] = m0 * R[1] + m1 * R[4] + m2 * R[7];
    M[b + 8 + r] = m0 * R[2] + m1 * R[5] + m2 * R[8];
    M[b + 12 + r] = M[a + 12 + r] + m0 * L.t[0] + m1 * L.t[1] + m2 * L.t[2];
  }
}
