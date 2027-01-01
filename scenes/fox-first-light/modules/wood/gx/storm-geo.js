import {
  nrm,
  perp,
  spin,
  un8,
  sn8,
  clamp,
  lerp,
  sat,
  sstep,
  SNOW,
  K_BARK,
  K_DEAD,
  K_END,
  K_DARK,
} from './wild-core.js';
export const TAU = Math.PI * 2;

export const M_SOIL = 8,
  M_ROOT = 9,
  M_SPLIT = 10,
  M_FUNGUS = 11,
  M_NEEDLE = 12,
  M_PEEL = 13;

export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a) => nrm(a[0], a[1], a[2]);

export function spline(C, n) {
  const out = [],
    m = C.length - 1;
  for (let i = 0; i <= n; i++) {
    const f = (i / n) * m,
      k = Math.min(m - 1, f | 0),
      t = f - k;
    const a = C[Math.max(0, k - 1)],
      b = C[k],
      c = C[k + 1],
      d = C[Math.min(m, k + 2)];
    out.push(
      [0, 1, 2, 3].map(
        (q) =>
          0.5 *
          (2 * b[q] +
            (c[q] - a[q]) * t +
            (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t +
            (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t),
      ),
    );
  }
  return out;
}
export function along(P, t) {
  const f = clamp(t, 0, 1) * (P.length - 1),
    i = Math.min(P.length - 2, f | 0),
    u = f - i,
    a = P[i],
    b = P[i + 1];
  return {
    p: [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)],
    r: lerp(a[3], b[3], u),
    d: norm(sub(b, a)),
  };
}

export function frames(P) {
  const F = [];
  let A = null,
    s = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[Math.max(0, i - 1)],
      c = P[Math.min(P.length - 1, i + 1)],
      d = norm(sub(c, a));
    if (i) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]);
    if (!A) A = Math.abs(d[1]) < 0.95 ? nrm(d[2], 0, -d[0]) : [1, 0, 0];
    const k = dot(A, d);
    A = norm([A[0] - d[0] * k, A[1] - d[1] * k, A[2] - d[2] * k]);
    F.push({ p: P[i], r: P[i][3], d, A, B: cross(d, A), s, t: i / (P.length - 1) });
  }
  return F;
}

export function barkVert(B, x, y, z, n, u, v, ao, white, extra, m1) {
  return B.M.vert(x, y, z, n[0], n[1], n[2], 0, u, v, un8(0, ao, white, extra), m1);
}
export const barkM1 = (seed, r, lying, mode = 0) => un8(seed, Math.min(1, r / 0.5), mode, lying ? 0.75 : 0.25);

export function sweep(B, F, sides, shape, emit, o = {}) {
  const W = sides + 1,
    G = new Float32Array(F.length * W * 3),
    K = new Float32Array(F.length * W);
  const seam = o.seam || 0;
  for (let i = 0; i < F.length; i++) {
    const f = F[i];
    for (let k = 0; k <= sides; k++) {
      const th = ((k % sides) / sides) * TAU + seam,
        c = Math.cos(th),
        s = Math.sin(th);
      const dx = f.A[0] * c + f.B[0] * s,
        dy = f.A[1] * c + f.B[1] * s,
        dz = f.A[2] * c + f.B[2] * s;
      const q = shape ? shape(f, th, dx, dy, dz, i) : 1,
        r = f.r * q,
        j = i * W + k;
      K[j] = q;
      let ex = 0;
      if (o.ext) ex = o.ext(f, th, k % sides, i);
      G[j * 3] = f.p[0] + dx * r + f.d[0] * ex;
      G[j * 3 + 1] = f.p[1] + dy * r + f.d[1] * ex;
      G[j * 3 + 2] = f.p[2] + dz * r + f.d[2] * ex;
    }
  }
  const v0 = B.M.v.n,
    n = [0, 0, 0];
  for (let i = 0; i < F.length; i++) {
    const f = F[i],
      i0 = Math.max(0, i - 1),
      i1 = Math.min(F.length - 1, i + 1);
    for (let k = 0; k <= sides; k++) {
      const ka = (k + sides - 1) % sides,
        kb = (k + 1) % sides;
      const a = (i * W + ka) * 3,
        b = (i * W + kb) * 3,
        c = (i0 * W + k) * 3,
        d = (i1 * W + k) * 3;
      const ux = G[b] - G[a],
        uy = G[b + 1] - G[a + 1],
        uz = G[b + 2] - G[a + 2],
        vx = G[d] - G[c],
        vy = G[d + 1] - G[c + 1],
        vz = G[d + 2] - G[c + 2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      n[0] = nx / l;
      n[1] = ny / l;
      n[2] = nz / l;
      const j = i * W + k;
      emit(G[j * 3], G[j * 3 + 1], G[j * 3 + 2], n, k / sides, f.s, f, ((k % sides) / sides) * TAU + seam, K[j], i);
    }
  }
  for (let i = 0; i < F.length - 1; i++)
    for (let k = 0; k < sides; k++) {
      const a = v0 + i * W + k;
      B.M.quad(a, a + 1, a + W + 1, a + W);
    }
  return { v0, G, W };
}

export function tube(B, P, sides, mat, o = {}) {
  const F = frames(P);
  sweep(B, F, sides, o.shape || null, (x, y, z, n, u, v, f, th) => {
    const ao = typeof o.ao === 'function' ? o.ao(f.t, x, y, z) : (o.ao ?? 0.85);
    const sn = typeof o.snow === 'function' ? o.snow(f.t, n, x, y, z) : (o.snow || 0) * sstep(0.35, 0.8, n[1]);
    B.vert(x, y, z, n[0], n[1], n[2], mat, ao, sn, typeof o.aux === 'function' ? o.aux(f.t) : (o.aux ?? 0.5));
  });
  return F;
}

export function snowVert(B, x, y, z, ao = 1) {
  return B.M.vert(x, y, z, 0, 1, 0, 0, 0.5, 0.5, un8(2 / 8, ao, 0, 0), un8(0.5, 0, 0, 0));
}

export function snowCap(B, F, thick, amt, N, lod = 0, o = {}) {
  const nc = [10, 6, 4][lod],
    st = [1, 2, 3][lod];
  let prev = -1;
  const v0 = B.M.v.n,
    i0 = B.M.ni;
  const seed = o.seed || 0;
  const idx = [];
  for (let i = 0; i < F.length; i += st) idx.push(i);
  if (idx[idx.length - 1] !== F.length - 1) idx.push(F.length - 1);
  let pa = 0;
  for (const i of idx) {
    const f = F[i],
      side = nrm(f.d[2], 0, -f.d[0]),
      up = cross(side, f.d);
    if (up[1] < 0) {
      up[0] *= -1;
      up[1] *= -1;
      up[2] *= -1;
    }
    const r = f.r * (o.rk || 1),
      a = Math.max(0, amt(f)) * sstep(0.8, 0.5, Math.abs(f.d[1]));
    const H = Math.min(thick * r * 2, o.max || 0.07) * a;
    const scal = N.simplex2(f.s * 5 + seed, 1.7),
      scal2 = N.simplex2(f.s * 5.3 + seed, 8.1);
    const shift = 0.25 * N.simplex2(f.s * 1.7 + seed, 4.4);
    const base = B.M.v.n,
      on = sstep(0.03, 0.35, a);
    for (let k = 0; k <= nc; k++) {
      const u = (k / nc) * 2 - 1,
        e = Math.abs(u);
      const wid = ((o.wid || 0.8) + 0.22 * (u < 0 ? scal : scal2)) * lerp(0.35, 1, on);
      const x = 1 - e,
        prof = 1 - (1 - Math.min(1, x / 0.8)) ** 3;
      const ang = u * 1.5 * wid;
      const lat = Math.sin(ang) * r,
        ver = Math.cos(ang) * r;
      const lump = 1 + 0.35 * N.simplex2(f.s * 6 + seed, u * 1.5) + 0.15 * N.simplex2(f.s * 17 + seed, u * 4);
      const lift = H * prof * lump;
      const tuck = lerp(-0.4 * r, e > 0.99 ? -0.1 * r : 0.003, on);
      const L2 = lat + shift * r * prof,
        V2 = ver + lift + tuck;
      snowVert(
        B,
        f.p[0] + side[0] * L2 + up[0] * V2,
        f.p[1] + side[1] * L2 + up[1] * V2,
        f.p[2] + side[2] * L2 + up[2] * V2,
        lerp(1, 0.85, e),
      );
    }
    if (prev >= 0 && (on > 0 || pa > 0))
      for (let k = 0; k < nc; k++) B.M.quad(prev + k, base + k, base + k + 1, prev + k + 1);
    prev = base;
    pa = on;
  }
  fixUp(B, v0, i0);
}

export function fixUp(B, v0, i0) {
  B.smooth(v0, i0);
  const U = B.M.v.u;
  let s = 0;
  for (let i = v0; i < B.M.v.n; i++) s += ((U[i * 8 + 3] >> 8) << 24) >> 24;
  if (s < 0)
    for (let i = v0; i < B.M.v.n; i++) {
      const w = U[i * 8 + 3];
      U[i * 8 + 3] = sn8(
        -((w << 24) >> 24) / 127,
        -(((w >> 8) << 24) >> 24) / 127,
        -(((w >> 16) << 24) >> 24) / 127,
        0,
      );
    }
}

export function blob(B, c, r, mat, N, o = {}) {
  const nu = o.nu || 10,
    nv = o.nv || 6,
    amp = o.amp ?? 0.2,
    sd = c[0] * 3.1 + c[2] * 1.7;
  B.grid(
    nu,
    nv,
    (u, v) => {
      const th = u * TAU,
        ph = (v - 0.5) * Math.PI * 0.98,
        cx = Math.cos(ph) * Math.cos(th),
        cy = Math.sin(ph),
        cz = Math.cos(ph) * Math.sin(th);
      const k = 1 + amp * N.simplex3(cx * 1.3 + sd, cy * 1.3, cz * 1.3);
      const sn = o.snow ? o.snow * sstep(0.3, 0.7, cy) : 0;
      return [
        c[0] + cx * r[0] * k,
        c[1] + cy * r[1] * k,
        c[2] + cz * r[2] * k,
        lerp(o.ao0 ?? 0.6, o.ao ?? 0.95, v),
        sn,
        o.aux ?? 0.5,
      ];
    },
    mat,
    { wrap: true, flip: true },
  );
}

export function wander(R, p, d, L, r0, r1, n, o = {}) {
  const P = [[p[0], p[1], p[2], r0]];
  let x = p[0],
    y = p[1],
    z = p[2],
    D = d.slice();
  const st = L / n,
    k = o.kink ?? 0.2;
  let w = [0, 0, 0];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    w = [w[0] * 0.6 + R.gauss() * k, w[1] * 0.6 + R.gauss() * k, w[2] * 0.6 + R.gauss() * k];
    D = nrm(D[0] + w[0], D[1] + w[1] + (o.grav || 0) * (0.5 + t), D[2] + w[2]);
    if (o.steer) D = o.steer(D, [x, y, z], t);
    x += D[0] * st;
    y += D[1] * st;
    z += D[2] * st;
    if (o.floor) {
      const fl = o.floor(x, z);
      if (y < fl) y = fl;
    }
    P.push([x, y, z, lerp(r0, r1, Math.pow(t, o.taper || 0.9))]);
  }
  return P;
}
