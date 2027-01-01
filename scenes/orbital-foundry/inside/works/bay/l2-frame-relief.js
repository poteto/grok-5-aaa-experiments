import { TAU, PI } from './geo.js';
import * as F from '../l2/feat-hard.js';
const ss = (a, b, x) => {
  const t = (x - a) / (b - a);
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
};
function relief(h, u0, v0, u1, v1, e, hf, o = {}) {
  const nu = Math.max(1, Math.ceil((u1 - u0) / e)),
    nv = Math.max(1, Math.ceil((v1 - v0) / e)),
    W = nu + 1,
    du = (u1 - u0) / nu,
    dv = (v1 - v0) / nv,
    Z = new Float32Array(W * (nv + 1));
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) Z[j * W + i] = hf(u0 + i * du, v0 + j * dv);
  const b = h.nv,
    z = o.z || 0,
    k = (o.ao ?? 0.3) / (o.depth || 0.006),
    ou = o.ou || 0,
    ov = o.ov || 0;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const q = j * W + i,
        d = Z[q],
        l = i ? Z[q - 1] : d,
        r = i < nu ? Z[q + 1] : d,
        dn = j ? Z[q - W] : d,
        up = j < nv ? Z[q + W] : d,
        gx = (r - l) / ((i && i < nu ? 2 : 1) * du),
        gy = (up - dn) / ((j && j < nv ? 2 : 1) * dv);
      ((h.ao = d < 0 ? 1 - Math.min(1, -d * k) : 1),
        h.v(u0 + i * du, v0 + j * dv, z + d, -gx, -gy, 1, u0 + i * du + ou, v0 + j * dv + ov, 1, 0, 0));
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const p = b + j * W + i;
      h.quad(p, p + 1, p + W + 1, p + W);
    }
  return ((h.ao = 1), b);
}
function head(h, x, y, z, r, n = 16) {
  const b = h.nv,
    R = [
      [1.15, 0, 0.5, 0.9],
      [1, 0.08, 0.7, 0.9],
      [0.95, 0.25, 1, 0.6],
      [0.75, 0.4, 1, 0.3],
      [0.45, 0.45, 1, 0.1],
      [0.38, 0.38, 0.6, -0.8],
      [0.36, 0.15, 0.35, -0.8],
    ];
  for (let s = 0; s < R.length; s++) {
    const [k, t, ao, sl] = R[s];
    h.ao = ao;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU,
        c2 = Math.cos(a),
        d = Math.sin(a),
        hx = s >= 5 ? 0.87 / Math.cos((a % (PI / 3)) - PI / 6) : 1,
        q = r * k * hx;
      h.v(x + c2 * q, y + d * q, z + r * t, c2 * sl, d * sl, 0.6, c2 * q, d * q, 1, 0, 0);
    }
  }
  h.ao = 0.35;
  const c = h.v(x, y, z + r * 0.1, 0, 0, 1, 0, 0, 1, 0, 0);
  for (let s = 0; s < R.length - 1; s++)
    for (let i = 0; i < n; i++) {
      const p = b + s * n + i,
        q = b + s * n + ((i + 1) % n);
      h.quad(p, q, q + n, p + n);
    }
  const l = b + (R.length - 1) * n;
  for (let i = 0; i < n; i++) h.tri(l + i, l + ((i + 1) % n), c);
  h.ao = 1;
}
function filletSec(sec, r, n = 4, closed = !0) {
  const k = sec.length,
    P = [];
  for (let i = 0; i < k; i++) {
    const p = sec[i];
    if (!closed && (i === 0 || i === k - 1)) {
      P.push(p);
      continue;
    }
    const a = sec[(i + k - 1) % k],
      b = sec[(i + 1) % k];
    let ux = a[0] - p[0],
      uy = a[1] - p[1],
      vx = b[0] - p[0],
      vy = b[1] - p[1];
    const lu = Math.hypot(ux, uy),
      lv = Math.hypot(vx, vy);
    ((ux /= lu), (uy /= lu), (vx /= lv), (vy /= lv));
    const d = Math.min(r, lu * 0.4, lv * 0.4);
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        s = 1 - t;
      P.push([p[0] + (ux * s * s + vx * t * t) * d, p[1] + (uy * s * s + vy * t * t) * d]);
    }
  }
  const m = P.length,
    out = [];
  let acc = 0;
  for (let i = 0; i < m + (closed ? 1 : 0); i++) {
    const c = P[i % m],
      a = P[closed ? (i + m - 1) % m : Math.max(0, i - 1)],
      b = P[closed ? (i + 1) % m : Math.min(m - 1, i + 1)];
    let e1x = c[0] - a[0],
      e1y = c[1] - a[1],
      e2x = b[0] - c[0],
      e2y = b[1] - c[1];
    const l1 = Math.hypot(e1x, e1y),
      l2 = Math.hypot(e2x, e2y);
    (i && (acc += l1), l1 && ((e1x /= l1), (e1y /= l1)), l2 && ((e2x /= l2), (e2y /= l2)));
    let nx = e1y + e2y,
      ny = -e1x - e2x;
    const l = Math.hypot(nx, ny) || 1;
    out.push([c[0], c[1], nx / l, ny / l, acc]);
  }
  return out;
}
function extrude(h, S, o, T, A, B, L, ao) {
  const b = h.nv;
  for (const [x, y, nx, ny, s] of S) {
    h.ao = ao ? ao(x, y) : 1;
    const px = o[0] + A[0] * x + B[0] * y,
      py = o[1] + A[1] * x + B[1] * y,
      pz = o[2] + A[2] * x + B[2] * y,
      qx = A[0] * nx + B[0] * ny,
      qy = A[1] * nx + B[1] * ny,
      qz = A[2] * nx + B[2] * ny;
    (h.v(px, py, pz, qx, qy, qz, 0, s, T[0], T[1], T[2]),
      h.v(px + T[0] * L, py + T[1] * L, pz + T[2] * L, qx, qy, qz, L, s, T[0], T[1], T[2]));
  }
  const c = [T[1] * B[2] - T[2] * B[1], T[2] * B[0] - T[0] * B[2], T[0] * B[1] - T[1] * B[0]],
    fl = c[0] * A[0] + c[1] * A[1] + c[2] * A[2];
  for (let i = 0; i < S.length - 1; i++) {
    const p = b + i * 2;
    fl > 0 ? h.quad(p, p + 1, p + 3, p + 2) : h.quad(p, p + 2, p + 3, p + 1);
  }
  h.ao = 1;
}
function bead(h, L, w, at, e = 0.0015) {
  const m = Math.max(2, Math.ceil(L / e)),
    J = 8,
    b = h.nv,
    pitch = w * 0.45,
    o = new Float64Array(9);
  for (let i = 0; i <= m; i++) {
    at(i / m, o);
    let mx = o[3] + o[6],
      my = o[4] + o[7],
      mz = o[5] + o[8];
    const ml = Math.hypot(mx, my, mz) || 1;
    ((mx /= ml), (my /= ml), (mz /= ml));
    const tx = o[4] * o[8] - o[5] * o[7],
      ty = o[5] * o[6] - o[3] * o[8],
      tz = o[3] * o[7] - o[4] * o[6];
    for (let j = 0; j <= J; j++) {
      const s = j / J,
        u = s * 2 - 1,
        ph = ((L * i) / m / pitch + u * u * 0.6) * TAU,
        rip = Math.sin(ph),
        cr = 1 - u * u,
        ka = w * (1 - s),
        kb = w * s,
        lift = w * (0.08 + 0.3 * cr * (0.75 + 0.25 * rip)),
        tl = Math.cos(ph) * 0.35 * cr;
      ((h.ao = 0.75 + 0.25 * cr * (0.7 + 0.3 * rip)),
        h.v(
          o[0] + o[3] * ka + o[6] * kb + mx * lift,
          o[1] + o[4] * ka + o[7] * kb + my * lift,
          o[2] + o[5] * ka + o[8] * kb + mz * lift,
          o[6] * (1 - s) + o[3] * s + mx * 0.5 + tx * tl,
          o[7] * (1 - s) + o[4] * s + my * 0.5 + ty * tl,
          o[8] * (1 - s) + o[5] * s + mz * 0.5 + tz * tl,
          (L * i) / m,
          s * w,
          tx,
          ty,
          tz,
        ));
    }
  }
  const f = h.f,
    W = J + 1,
    p = b * 16,
    q = (b + W) * 16,
    r = (b + J) * 16,
    ax = f[q] - f[p],
    ay = f[q + 1] - f[p + 1],
    az = f[q + 2] - f[p + 2],
    bx = f[r] - f[p],
    by = f[r + 1] - f[p + 1],
    bz = f[r + 2] - f[p + 2],
    c = (b + (J >> 1)) * 16,
    fl =
      (ay * bz - az * by) * f[c + 3] + (az * bx - ax * bz) * f[c + 4] + (ax * by - ay * bx) * f[c + 5] < 0 != !!h.flip;
  for (let i = 0; i < m; i++)
    for (let j = 0; j < J; j++) {
      const v = b + i * W + j;
      fl ? h.quad(v, v + 1, v + W + 1, v + W) : h.quad(v, v + W, v + W + 1, v + 1);
    }
  h.ao = 1;
}
const seamAlong = (h, a, b, A, B, w, e) =>
  bead(
    h,
    Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
    w,
    (t, o) => {
      for (let k = 0; k < 3; k++) ((o[k] = a[k] + (b[k] - a[k]) * t), (o[k + 3] = A[k]), (o[k + 6] = B[k]));
    },
    e,
  );
function plateFace(h, mat, w, hh, seed, e, bolts = !0, gain = 1) {
  const G = F.plateGrid([w, hh], mat);
  if (!G) return !1;
  const P = F.PLATE,
    { nx, ny, cw, ch, sc } = G,
    D = P.depth * sc,
    v0 = h.nv;
  h.use(mat, w, hh, seed);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const V = F.plateVariant(i, j, seed, G.back),
        cx = (i + 0.5) * cw,
        cy = (j + 0.5) * ch;
      relief(
        h,
        i * cw,
        j * ch,
        (i + 1) * cw,
        (j + 1) * ch,
        e,
        (u, v) => {
          const x = u - cx,
            y = v - cy,
            ed = Math.min(cw / 2 - Math.abs(x), ch / 2 - Math.abs(y));
          return (
            gain *
            (-D * (1 - ss(-0.012 * sc, 0.002, F.plateField(x, y, cw, ch, sc, V))) -
              P.groove * (1 - ss(P.seam * sc, P.seam * sc + 0.006 * sc, ed)))
          );
        },
        { depth: D * gain, ao: 0.2 },
      );
    }
  if ((F.mark(h, v0, h.nv, bolts), bolts)) {
    h.use('anod', 0, 0, seed);
    for (const [u, v, r] of F.fasteners([0, 0, w, hh], { mat, ext: [w, hh] })) head(h, u, v, 0, r, e < 0.005 ? 18 : 8);
  }
  return !0;
}
function revolve(h, S, a0, a1, n, ao, u0 = 0) {
  const b = h.nv,
    W = S.length;
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n,
      s = Math.sin(a),
      c = Math.cos(a);
    for (const [r, y, nr, ny, v] of S)
      ((h.ao = ao ? ao(r, y) : 1), h.v(r * s, y, r * c, nr * s, ny, nr * c, u0 + (a - a0) * r, v, c, 0, -s));
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < W - 1; j++) {
      const p = b + i * W + j;
      h.quad(p, p + W, p + W + 1, p + 1);
    }
  h.ao = 1;
}
export { bead, extrude, filletSec, head, plateFace, relief, revolve, seamAlong, ss };
