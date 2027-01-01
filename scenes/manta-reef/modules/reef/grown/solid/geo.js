import { TAU, clamp, sat, mix, sstep, noise, hash } from '../../corals/util.js';
import { q8, RMAX } from '../kit.js';
import { s8 } from '../../corals/mesh.js';
import { layer } from '../look.js';
import { LAYERS } from '../../material/coral/relief.js';

export const SKIN = {
  lattice: layer('solid', 'lattice', 7),
  knobs: 0,
  meander: layer('solid', 'meander', 3),
  cerioid: layer('solid', 'cerioid', 1),
  plocoid: layer('solid', 'plocoid', 2),
  valleys: layer('solid', 'valleys', 3),
  pitted: layer('solid', 'pitted', 0),
  lobo: 4,
  scale: 5,
  wart: 6,
  tuft: 7,
  rib: 8,
  nodule: 9,
  dead: 10,
  ridge: 11,
  knob: 0,
};

export const WORLD = { x: 0, y: 0, z: 0, ux: 1, uy: 0, uz: 0, ax: 0, ay: 1, az: 0, vx: 0, vy: 0, vz: 1 };

let ACC = new Float32Array(3 * 8192);

export class Geo {
  constructor(M, s) {
    this.M = M;
    this.s = s || WORLD;
    this.mode = 0;
    this.vis = -1;
    this.world = !s;
  }
  skin(pat, k = 1, tag = 0, mode = 0) {
    const M = this.M;
    M.mat = (pat & 31) | ((tag & 7) << 5);
    M.uvs = k / (LAYERS[pat] || LAYERS[0])[3];
    this.mode = mode;
    M.canopy = 0;
    this.vis = -1;
  }
  limb(pat, k, canopy, tag = 0) {
    this.skin(pat, k, tag, 0);
    this.M.canopy = canopy;
    this.vis = 0.8;
  }
  v(u, h, v, nu, nh, nv, ao, tip, dead, tone, youth = 0, w = 0, vis = this.vis) {
    const M = this.M,
      s = this.s;
    let i;
    if (this.world) i = M.v(u, h, v, nu, nh, nv, 0, 0, ao, tip, dead, tone);
    else
      i = M.v(
        s.x + s.ux * u + s.ax * h + s.vx * v,
        s.y + s.uy * u + s.ay * h + s.vy * v,
        s.z + s.uz * u + s.az * h + s.vz * v,
        s.ux * nu + s.ax * nh + s.vx * nv,
        s.uy * nu + s.ay * nh + s.vy * nv,
        s.uz * nu + s.az * nh + s.vz * nv,
        0,
        0,
        ao,
        tip,
        dead,
        tone,
      );
    const b = i * 32;
    M.U[b + 31] = q8(youth);
    M.S[b + 27] = s8(M.canopy > 0 ? w / RMAX : w);
    M.H[i * 16 + 9] = (this.mode << 13) | (vis >= 0 ? 4096 | Math.round((vis > 1 ? 1 : vis) * 4095) : 0);
    return i;
  }
  p(u, h, v, ao, tip, dead, tone, youth = 0, w = 0, vis = this.vis) {
    return this.v(u, h, v, 0, 1, 0, ao, tip, dead, tone, youth, w, vis);
  }
  q(i, u, h, v) {
    const s = this.s;
    this.M.setQ(i, s.ux * u + s.ax * h + s.vx * v, s.uy * u + s.ay * h + s.vy * v, s.uz * u + s.az * h + s.vz * v);
  }
  n(i, u, h, v) {
    const s = this.s;
    this.M.setN(i, s.ux * u + s.ax * h + s.vx * v, s.uy * u + s.ay * h + s.vy * v, s.uz * u + s.az * h + s.vz * v);
  }
  tri(a, b, c) {
    this.M.tri(a, b, c);
  }
  smooth(v0, i0, keepQ = false, v1 = this.M.nv, i1 = this.M.ni) {
    const M = this.M,
      n = v1 - v0;
    if (n <= 0) return;
    if (ACC.length < n * 3) ACC = new Float32Array(n * 6);
    const A = ACC;
    A.fill(0, 0, n * 3);
    const F = M.F,
      I = M.I;
    for (let t = i0; t < i1; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        pa = a * 8,
        pb = b * 8,
        pc = c * 8;
      const e1x = F[pb] - F[pa],
        e1y = F[pb + 1] - F[pa + 1],
        e1z = F[pb + 2] - F[pa + 2],
        e2x = F[pc] - F[pa],
        e2y = F[pc + 1] - F[pa + 1],
        e2z = F[pc + 2] - F[pa + 2];
      const nx = e1y * e2z - e1z * e2y,
        ny = e1z * e2x - e1x * e2z,
        nz = e1x * e2y - e1y * e2x;
      const oa = (a - v0) * 3,
        ob = (b - v0) * 3,
        oc = (c - v0) * 3;
      if (oa >= 0 && oa < n * 3) {
        A[oa] += nx;
        A[oa + 1] += ny;
        A[oa + 2] += nz;
      }
      if (ob >= 0 && ob < n * 3) {
        A[ob] += nx;
        A[ob + 1] += ny;
        A[ob + 2] += nz;
      }
      if (oc >= 0 && oc < n * 3) {
        A[oc] += nx;
        A[oc + 1] += ny;
        A[oc + 2] += nz;
      }
    }
    const S = M.S;
    for (let i = 0; i < n; i++) {
      const o = i * 3,
        b = (v0 + i) * 32;
      let x = A[o],
        y = A[o + 1],
        z = A[o + 2];
      const l = Math.sqrt(x * x + y * y + z * z);
      if (l > 1e-14) {
        x /= l;
        y /= l;
        z /= l;
      } else {
        x = 0;
        y = 1;
        z = 0;
      }
      S[b + 12] = s8(x);
      S[b + 13] = s8(y);
      S[b + 14] = s8(z);
      if (!keepQ && S[b + 15] <= 0) {
        S[b + 24] = S[b + 12];
        S[b + 25] = S[b + 13];
        S[b + 26] = S[b + 14];
      }
    }
  }
  grid(cols, rows, fn, { closed = false, flip = false, pole = false, skip = null, smooth = true } = {}) {
    const M = this.M,
      v0 = M.nv,
      i0 = M.ni,
      nc = closed ? cols : cols + 1;
    if (pole) fn(0, 0);
    const st = M.nv,
      j0 = pole ? 1 : 0;
    for (let j = j0; j <= rows; j++) for (let i = 0; i < nc; i++) fn(i, j);
    const id = (i, j) => (pole && j === 0 ? v0 : st + (j - j0) * nc + (closed ? i % cols : i));
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        if (skip && skip(i, j)) continue;
        if (pole && j === 0) {
          if (flip) M.tri(v0, id(i, 1), id(i + 1, 1));
          else M.tri(v0, id(i + 1, 1), id(i, 1));
          continue;
        }
        const a = id(i, j),
          b = id(i + 1, j),
          c = id(i + 1, j + 1),
          d = id(i, j + 1);
        if (flip) {
          M.tri(a, c, b);
          M.tri(a, d, c);
        } else {
          M.tri(a, b, c);
          M.tri(a, c, d);
        }
      }
    if (smooth) this.smooth(v0, i0);
    return { v0, i0, id };
  }
  tube(P, R, n, sides, at, { cap = 1, flat = 1, twist = 0, soft = 0.3, wob = 0, qUp = 0 } = {}) {
    const M = this.M,
      v0 = M.nv,
      A = A6;
    let tx = P[3] - P[0],
      ty = P[4] - P[1],
      tz = P[5] - P[2],
      l = Math.hypot(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    let bx, by, bz;
    if (Math.abs(ty) < 0.95) {
      bx = tz;
      by = 0;
      bz = -tx;
    } else {
      bx = 1;
      by = 0;
      bz = 0;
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
      const d = bx * tx + by * ty + bz * tz;
      bx -= tx * d;
      by -= ty * d;
      bz -= tz * d;
      l = Math.hypot(bx, by, bz);
      if (l < 1e-5) {
        bx = ty;
        by = -tx;
        bz = 0.1;
        l = Math.hypot(bx, by, bz);
      }
      bx /= l;
      by /= l;
      bz /= l;
      const cx = ty * bz - tz * by,
        cy = tz * bx - tx * bz,
        cz = tx * by - ty * bx;
      A[5] = this.vis;
      at(k, A);
      const r = R[k];
      for (let i = 0; i < sides; i++) {
        const an = (i / sides) * TAU + twist,
          ca = Math.cos(an),
          sa = Math.sin(an);
        const ex = bx * ca + cx * sa,
          ey = by * ca + cy * sa,
          ez = bz * ca + cz * sa;
        const w = wob
          ? r * (1 + wob * Math.sin(an * 2 + k * 1.7 + twist * 3) + wob * 0.6 * Math.sin(an * 3 - k * 2.3))
          : r;
        let nx = ex + tx * soft,
          ny = ey + ty * soft,
          nz = ez + tz * soft;
        const nl = 1 / Math.hypot(nx, ny, nz);
        const id = this.v(
          P[o] + (bx * ca * flat + cx * sa) * w,
          P[o + 1] + (by * ca * flat + cy * sa) * w,
          P[o + 2] + (bz * ca * flat + cz * sa) * w,
          nx * nl,
          ny * nl,
          nz * nl,
          A[0],
          A[1],
          A[2],
          A[3],
          A[4],
          M.canopy > 0 ? r : 0,
          A[5],
        );
        if (qUp) this.q(id, ex * (1 - qUp), ey * (1 - qUp) + qUp, ez * (1 - qUp));
      }
    }
    for (let k = 0; k < n - 1; k++)
      for (let i = 0; i < sides; i++) {
        const a = v0 + k * sides + i,
          b = v0 + k * sides + ((i + 1) % sides);
        M.tri(a, b, b + sides);
        M.tri(a, b + sides, a + sides);
      }
    if (cap > 0) {
      const o = (n - 1) * 3,
        e = R[n - 1] * cap;
      const t = this.v(
        P[o] + tx * e,
        P[o + 1] + ty * e,
        P[o + 2] + tz * e,
        tx,
        ty,
        tz,
        A[0],
        A[1],
        A[2],
        A[3],
        A[4],
        M.canopy > 0 ? R[n - 1] : 0,
        A[5],
      );
      if (qUp) this.q(t, tx * (1 - qUp), ty * (1 - qUp) + qUp, tz * (1 - qUp));
      const last = v0 + (n - 1) * sides;
      for (let i = 0; i < sides; i++) M.tri(last + i, last + ((i + 1) % sides), t);
    }
    return v0;
  }
  shoot(x, y, z, dx, dy, dz, len, r, ao0, ao1, tip, y0, y1, v0s, v1s, tone, dead = 0, rings = 1, rot = 0) {
    const M = this.M;
    let l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    let bx = dz,
      by = 0,
      bz = -dx;
    l = Math.hypot(bx, bz);
    if (l < 0.1) {
      bx = 1;
      bz = 0;
      l = 1;
    }
    bx /= l;
    bz /= l;
    const d = bx * dx + bz * dz;
    bx -= dx * d;
    by -= dy * d;
    bz -= dz * d;
    l = Math.hypot(bx, by, bz);
    bx /= l;
    by /= l;
    bz /= l;
    const cx = dy * bz - dz * by,
      cy = dz * bx - dx * bz,
      cz = dx * by - dy * bx;
    const v0 = M.nv,
      qx = dx * 0.4,
      qy = 0.6 + dy * 0.4,
      qz = dz * 0.4;
    for (let k = 0; k < rings; k++) {
      const f = k ? 0.62 : 0,
        rr = k ? r * 0.72 : r,
        o = len * f,
        up = k ? 0.9 : 0.55,
        inv = 1 / Math.hypot(1, up);
      for (let i = 0; i < 3; i++) {
        const an = i * 2.0944 + rot,
          ca = Math.cos(an),
          sa = Math.sin(an);
        const ex = bx * ca + cx * sa,
          ey = by * ca + cy * sa,
          ez = bz * ca + cz * sa;
        const id = this.v(
          x + dx * o + ex * rr,
          y + dy * o + ey * rr,
          z + dz * o + ez * rr,
          (ex + dx * up) * inv,
          (ey + dy * up) * inv,
          (ez + dz * up) * inv,
          k ? mix(ao0, ao1, 0.7) : ao0,
          k ? tip * 0.5 : 0,
          dead,
          tone,
          k ? mix(y0, y1, 0.7) : y0,
          r,
          k ? mix(v0s, v1s, 0.7) : v0s,
        );
        if (M.canopy > 0) this.q(id, qx, qy, qz);
      }
    }
    const t = this.v(x + dx * len, y + dy * len, z + dz * len, dx, dy, dz, ao1, tip, dead, tone, y1, r, v1s);
    if (M.canopy > 0) this.q(t, qx, qy, qz);
    if (rings > 1)
      for (let i = 0; i < 3; i++) {
        const a = v0 + i,
          b = v0 + ((i + 1) % 3);
        M.tri(a, b, b + 3);
        M.tri(a, b + 3, a + 3);
      }
    const L = v0 + (rings - 1) * 3;
    M.tri(L, L + 1, t);
    M.tri(L + 1, L + 2, t);
    M.tri(L + 2, L, t);
  }
}
const A6 = new Float64Array(6);

export const h01 = (a, b = 0, c = 0) => (hash(a, b, c) & 0xffffff) / 16777216;
export const smax = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};
export const logn = (rng, m, s) => m * Math.exp(clamp(rng.gauss(), -2, 2) * s);

export function ringAt(T, a) {
  const n = T.length;
  let f = (a / TAU) * n;
  f -= Math.floor(f / n) * n;
  const i = Math.min(n - 1, f | 0);
  return T[i] + (T[(i + 1) % n] - T[i]) * (f - i);
}

export function lobed(rng, n, lobes, depth, irr = 0.1) {
  const T = new Float32Array(n),
    ph = rng.range(0, 90),
    W = [];
  let acc = 0;
  for (let k = 0; k < lobes; k++) {
    const w = rng.range(0.55, 1.6);
    W.push([acc, w, rng.range(0.4, 1.3), rng.range(-0.5, 0.5)]);
    acc += w;
  }
  const rot = rng.range(0, acc);
  for (let i = 0; i < n; i++) {
    const t = ((i / n) * acc + rot) % acc;
    let k = 0;
    while (k < lobes - 1 && t >= W[k + 1][0]) k++;
    const L = W[k],
      w = (t - L[0]) / L[1],
      d = w < 0.5 ? L[2] : W[(k + 1) % lobes][2],
      x = 2 * w - 1;
    const a = (i / n) * TAU,
      c = Math.cos(a),
      s = Math.sin(a);
    T[i] =
      1 -
      depth * d * (1 - Math.sqrt(Math.max(0, 1 - x * x))) +
      depth * 0.35 * L[3] * Math.sin(Math.PI * w) +
      irr * noise(c * 1.3 + ph, s * 1.3, 2.2) +
      irr * 0.4 * noise(c * 3.5, s * 3.5 + ph, 5.1);
  }
  return T;
}
export { TAU, clamp, sat, mix, sstep, noise, hash };
