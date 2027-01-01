const need = (v, w) => {
  if (!v) throw new Error('no ' + w);
  return v;
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => {
  const l = len3(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const noop = () => {};
const msg = (e) =>
  String(e?.message || e)
    .split('\n')[0]
    .slice(0, 120);

const mmul = (a, b) => {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
function minv(m) {
  const a = [];
  for (let r = 0; r < 4; r++) {
    a.push([0, 1, 2, 3].map((c) => m[c * 4 + r]).concat([0, 1, 2, 3].map((c) => (c === r ? 1 : 0))));
  }
  for (let i = 0; i < 4; i++) {
    let p = i;
    for (let r = i + 1; r < 4; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    [a[i], a[p]] = [a[p], a[i]];
    const d = a[i][i] || 1e-30;
    for (let c = 0; c < 8; c++) a[i][c] /= d;
    for (let r = 0; r < 4; r++)
      if (r !== i) {
        const k = a[r][i];
        if (k) for (let c = 0; c < 8; c++) a[r][c] -= k * a[i][c];
      }
  }
  const o = new Float64Array(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][4 + c];
  return o;
}
function mlook(eye, fw, up) {
  const z = [-fw[0], -fw[1], -fw[2]];
  let x = cross(up, z);
  if (len3(x) < 1e-6) x = cross([0, 0, 1], z);
  x = nrm(x);
  const y = cross(z, x);
  const m = new Float64Array(16);
  m[0] = x[0];
  m[4] = x[1];
  m[8] = x[2];
  m[1] = y[0];
  m[5] = y[1];
  m[9] = y[2];
  m[2] = z[0];
  m[6] = z[1];
  m[10] = z[2];
  m[12] = -dot3(x, eye);
  m[13] = -dot3(y, eye);
  m[14] = -dot3(z, eye);
  m[15] = 1;
  return m;
}
function mproj(x0, x1, y0, y1, near) {
  const P = new Float64Array(16);
  P[0] = 2 / (x1 - x0);
  P[5] = 2 / (y1 - y0);
  P[8] = (x1 + x0) / (x1 - x0);
  P[9] = (y1 + y0) / (y1 - y0);
  P[11] = -1;
  P[14] = near;
  return P;
}
const xform = (m, x, y, z, w = 1) => [
  m[0] * x + m[4] * y + m[8] * z + m[12] * w,
  m[1] * x + m[5] * y + m[9] * z + m[13] * w,
  m[2] * x + m[6] * y + m[10] * z + m[14] * w,
  m[3] * x + m[7] * y + m[11] * z + m[15] * w,
];
const unproj = (inv, x, y, z) => {
  const c = xform(inv, x, y, z);
  return [c[0] / c[3], c[1] / c[3], c[2] / c[3]];
};

function grow(M, w, h, g) {
  if (g <= 0) return M;
  const A = new Uint8Array(M.length),
    B = new Uint8Array(M.length);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let l = -1e9;
    for (let x = 0; x < w; x++) {
      if (M[o + x]) l = x;
      if (x - l <= g) A[o + x] = 1;
    }
    l = 1e9;
    for (let x = w - 1; x >= 0; x--) {
      if (M[o + x]) l = x;
      if (l - x <= g) A[o + x] = 1;
    }
  }
  for (let x = 0; x < w; x++) {
    let l = -1e9;
    for (let y = 0; y < h; y++) {
      if (A[y * w + x]) l = y;
      if (y - l <= g) B[y * w + x] = 1;
    }
    l = 1e9;
    for (let y = h - 1; y >= 0; y--) {
      if (A[y * w + x]) l = y;
      if (l - y <= g) B[y * w + x] = 1;
    }
  }
  return B;
}
export { need, clamp, sub3, dot3, len3, nrm, cross, noop, msg, mmul, minv, mlook, mproj, xform, unproj, grow };
