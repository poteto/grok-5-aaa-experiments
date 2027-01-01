import { L, SUN_DIR, SHAFTS, clamp, mix, ss, hash, noise, fbm, pathPoints } from '../pinned/layout.js';
import {
  Mesh,
  MATS,
  X,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  anyPerp,
  makeRng,
  packInst,
  tube,
} from './kit.js';
export {
  L,
  SUN_DIR,
  clamp,
  mix,
  ss,
  hash,
  noise,
  fbm,
  Mesh,
  X,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  anyPerp,
  makeRng,
};
export const TAU = Math.PI * 2,
  Y0 = L.outsideY;
export const SITE = { gx: Math.max(L.x1, L.wx1), gz: L.wz0 - 8 };
const rect = (x, z, x0, x1, z0, z1) => {
  const dx = Math.max(x0 - x, x - x1),
    dz = Math.max(z0 - z, z - z1);
  return dx > 0 || dz > 0 ? Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) : Math.max(dx, dz);
};

export const clearD = (x, z) =>
  Math.min(rect(x, z, L.x0 - 0.6, L.x1, L.wz1, L.z1), rect(x, z, L.wx0 - 0.6, L.wx1, L.wz0, L.wz1));
export const DOOR_X = clamp(pathPoints[0][0], L.x0 + 2, L.x1 - 2);
export const EYE = [(L.x0 + L.x1) / 2 + 0.5, 1.5, mix(L.z1, L.wz0, 0.45)];
const SUN_H = Math.hypot(SUN_DIR[0], SUN_DIR[2]);
export const SX = SUN_DIR[0] / SUN_H,
  SZ = SUN_DIR[2] / SUN_H;
const SLOPE = SUN_DIR[1] / SUN_H;
const BOXES = [
  [L.x0, L.x1, L.wz1, L.z1],
  [L.wx0, L.wx1, L.wz0, L.wz1],
];

function sunRun(x, z, m) {
  let best = 1e9;
  const dx = -SX,
    dz = -SZ;
  for (const [x0, x1, z0, z1] of BOXES) {
    let t0 = 0,
      t1 = 1e4;
    for (const [o, d, a, b] of [
      [x, dx, x0 - m, x1 + m],
      [z, dz, z0 - m, z1 + m],
    ]) {
      if (Math.abs(d) < 1e-6) {
        if (o < a || o > b) t1 = -1;
        continue;
      }
      let u = (a - o) / d,
        v = (b - o) / d;
      if (u > v) [u, v] = [v, u];
      t0 = Math.max(t0, u);
      t1 = Math.min(t1, v);
    }
    if (t0 <= t1) best = Math.min(best, t0);
  }
  return best;
}

export const headroom = (x, z, r = 0) => Math.max(12, 6 + sunRun(x, z, r) * SLOPE * 1.1);
export function shaftD(x, y, z) {
  let best = 1e9;
  for (const s of SHAFTS) {
    const dx = x - s.at[0],
      dy = y - s.at[1],
      dz = z - s.at[2],
      t = dx * SUN_DIR[0] + dy * SUN_DIR[1] + dz * SUN_DIR[2];
    if (t > 0) best = Math.min(best, Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - t * t)) - s.r * 1.2);
  }
  return best;
}
export const inSunShaft = (x, y, z, r = 0) => shaftD(x, y, z) < r + 0.5;

export function topUnderShafts(x, z, r) {
  let top = 1e9;
  for (const s of SHAFTS) {
    const dx = x - s.at[0],
      dz = z - s.at[2],
      along = dx * SX + dz * SZ,
      R = s.r * 1.2 + r;
    if (along <= 0 || Math.abs(dz * SX - dx * SZ) > R) continue;
    top = Math.min(top, s.at[1] + along * SLOPE - R * 1.15);
  }
  return top;
}
const SUN = [32.0, 26.1, 18.3];
const AMB = [6.4, 7.5, 9];
export function light(n, vis = 1, ao = 1) {
  const nl = Math.max(0, dot(n, SUN_DIR)) * vis * (0.65 + 0.35 * ao),
    up = 0.5 + 0.5 * n[1];
  const amb = [mix(1.9, 6.4, up * up * 0.6 + up * 0.4), mix(3.2, 7.5, up), mix(2.4, 9.0, up)];
  return [SUN[0] * nl + amb[0] * ao, SUN[1] * nl + amb[1] * ao, SUN[2] * nl + amb[2] * ao];
}

export function horizon(x, z, k = 1) {
  const dx = x - EYE[0],
    dz = z - EYE[2],
    l = Math.hypot(dx, dz) || 1,
    s = Math.pow(Math.max(0, (dx * SX + dz * SZ) / l), 2.5);
  return [mix(7.2, 15, s) * k, mix(10.8, 19.5, s) * k, mix(12.4, 20.8, s) * k];
}

export function paint(rad, n, ao = 1) {
  const l = light(n, 1, ao);
  return [Math.min(0.9, rad[0] / l[0]), Math.min(0.9, rad[1] / l[1]), Math.min(0.9, rad[2] / l[2])];
}

export function shadeK(s) {
  if (s <= 0) return [1, 1, 1];
  const k = [6.4, 7.5, 9];
  return k.map((a, i) => mix(1, (1.2 * a) / (SUN[i] * SUN_DIR[1] + a), s));
}
export const mulc = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export const vary = (c, r, k = 0.1, h = 0.05) => {
  const v = 1 + (r() * 2 - 1) * k,
    w = (r() * 2 - 1) * h;
  return [c[0] * v * (1 + w), c[1] * v, c[2] * v * (1 - w)];
};

export class Shadows {
  constructor() {
    this.cells = new Map();
    this.S = 12;
  }
  _put(o, x0, x1, z0, z1) {
    const S = this.S;
    for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++)
      for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) {
        const k = i * 4096 + j;
        let c = this.cells.get(k);
        if (!c) this.cells.set(k, (c = []));
        c.push(o);
      }
  }
  blob(x, z, h, r, ry = r, k = 0.85) {
    const d = h / SLOPE,
      cx = x - SX * d,
      cz = z - SZ * d,
      R = r + ry / SLOPE;
    this._put(
      { t: 0, cx, cz, r: r * 1.05, ra: Math.hypot(r, (ry / SLOPE) * 0.9), k },
      cx - R - 2,
      cx + R + 2,
      cz - R - 2,
      cz + R + 2,
    );
    this.contact(x, z, Math.max(0.6, r * 0.9), 0.35);
  }
  box(x, z, hx, hz, h, ry = 0, k = 0.9) {
    const d = h / SLOPE,
      R = Math.hypot(hx, hz) + d;
    this._put(
      { t: 1, x, z, hx, hz, d, c: Math.cos(ry), s: Math.sin(ry), k },
      x - (SX * d) / 2 - R,
      x - (SX * d) / 2 + R,
      z - (SZ * d) / 2 - R,
      z - (SZ * d) / 2 + R,
    );
  }
  contact(x, z, r, k = 0.4) {
    this._put({ t: 2, x, z, r, k }, x - r, x + r, z - r, z + r);
  }
  at(x, z) {
    const c = this.cells.get(Math.floor(x / this.S) * 4096 + Math.floor(z / this.S));
    let s = 0,
      o = 0;
    if (!c) return [0, 0];
    for (const b of c) {
      if (b.t === 0) {
        const dx = x - b.cx,
          dz = z - b.cz,
          a = (dx * SX + dz * SZ) / b.ra,
          w = (dz * SX - dx * SZ) / b.r;
        s = Math.max(s, b.k * ss(1.5, 0.4, a * a + w * w));
      } else if (b.t === 2) {
        o = Math.max(o, b.k * ss(b.r, b.r * 0.2, Math.hypot(x - b.x, z - b.z)));
      } else {
        const dx = x - b.x,
          dz = z - b.z;
        const lx = dx * b.c - dz * b.s,
          lz = dx * b.s + dz * b.c;
        o = Math.max(
          o,
          0.4 * ss(1.2, 0, Math.hypot(Math.max(Math.abs(lx) - b.hx, 0), Math.max(Math.abs(lz) - b.hz, 0))),
        );
        const ux = SX * b.c - SZ * b.s,
          uz = SX * b.s + SZ * b.c;
        let t0 = 0,
          t1 = b.d,
          ok = true;
        const e = 0.15;
        for (const [p, d, h] of [
          [lx, ux, b.hx],
          [lz, uz, b.hz],
        ]) {
          if (Math.abs(d) < 1e-5) {
            if (Math.abs(p) > h) ok = false;
            continue;
          }
          let u = (-h - p) / d,
            v = (h - p) / d;
          if (u > v) [u, v] = [v, u];
          t0 = Math.max(t0, u);
          t1 = Math.min(t1, v);
        }
        if (ok && t1 + e > t0) s = Math.max(s, b.k * ss(-e, 0.5, t1 - t0));
      }
    }
    return [s, o];
  }
}
export class Out {
  constructor(seed = 1) {
    this.m = {};
    this.inst = [];
    this.r = makeRng(seed);
    this.sh = new Shadows();
    this.deferred = [];
  }
  get(mat, name = mat) {
    let m = this.m[name];
    if (!m) {
      m = this.m[name] = new Mesh(4096);
      m.mat = mat;
      m.col = MATS[mat];
      m.ex = [0, 0, 0, 0.5];
      m.wind = [0, 0, 0, 0];
    }
    return m;
  }
  at(meshes, xf, fn) {
    const old = meshes.map((m) => m.xf);
    meshes.forEach((m, i) => (m.xf = old[i] ? X.mul(old[i], xf) : xf));
    fn();
    meshes.forEach((m, i) => (m.xf = old[i]));
  }
  later(fn) {
    this.deferred.push(fn);
  }
  done() {
    for (const f of this.deferred) f();
    const P = [];
    const o = { far: true, castShadow: false };
    for (const [name, m] of Object.entries(this.m))
      if (m.ni) {
        this.finish(m);
        P.push({ name: 'arch-far-' + name, mat: m.mat, geometry: m.build(), ...o });
      }
    for (const b of this.inst)
      if (b.list.length)
        P.push({
          name: 'arch-far-' + b.name,
          mat: b.mat,
          geometry: b.mesh.build(),
          instances: packInst(b.list),
          ...o,
          ...(b.mat === 'leaf' ? { doubleSided: true } : {}),
        });
    return P;
  }
  finish(m) {
    if (m.raw || m.painted || m.mat === 'bark') return;
    const d = m.d;
    for (let i = 0; i < m.n; i++) {
      const o = i * 20,
        x = d[o],
        y = d[o + 1],
        z = d[o + 2],
        ny = d[o + 4],
        h = y - this.H(x, z),
        u = x + z * 0.7;
      const k = (0.9 + 0.2 * noise(u * 0.3, y * 0.3 + z * 0.2, 71)) * (0.78 + 0.22 * ss(-0.05, 0.6, h));
      for (let c = 8; c < 11; c++) d[o + c] *= k;
      d[o + 11] *= mix(0.62, 1, ss(-0.05, 0.8, h)) * (ny < -0.6 ? 0.7 : 1);
      if (m.mat === 'stone' || m.mat === 'brick')
        d[o + 17] = Math.max(d[o + 17], (ny > 0.6 ? 0.3 : 0.35 * ss(0.5, 0, h)) * noise(u * 0.8, y, 72));
      if (m.mat === 'brick') d[o + 19] = 0.37;
    }
  }
  bank(name, mat, mesh) {
    const b = { name, mat, mesh, list: [] };
    this.inst.push(b);
    return b;
  }
}
export function piece(m, col, r, wear = 0.05, moss = 0, wet = 0) {
  m.col = col;
  m.ao = 1;
  m.ex = [wear, moss, wet, r ? r() : 0.5];
  m.wind = [0, 0, 0, 0];
  return m;
}
export function qd(m, a, b, c, d, hint) {
  let n = cross(sub(c, a), sub(d, b));
  const l = len(n);
  if (l < 1e-12) return;
  n = scale(n, 1 / l);
  if (hint && dot(n, hint) < 0) {
    n = scale(n, -1);
    [b, d] = [d, b];
  }
  const w = len(sub(b, a)),
    h = len(sub(d, a));
  const V = (p, u, v) => m.vp(p, n, u, v);
  m.quad(V(a, 0, 0), V(b, w, 0), V(c, w, h), V(d, 0, h));
}
export function tr(m, a, b, c, hint) {
  let n = cross(sub(b, a), sub(c, a));
  const l = len(n);
  if (l < 1e-12) return;
  n = scale(n, 1 / l);
  if (hint && dot(n, hint) < 0) {
    n = scale(n, -1);
    [b, c] = [c, b];
  }
  m.tri(m.vp(a, n, 0, 0), m.vp(b, n, len(sub(b, a)), 0), m.vp(c, n, 0, len(sub(c, a))));
}

export function bx(m, x0, y0, z0, x1, y1, z1, skip = 'y') {
  const F = (k, n, a, b, c, d) => {
    if (!skip.includes(k)) qd(m, a, b, c, d, n);
  };
  F('Y', [0, 1, 0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
  F('y', [0, -1, 0], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  F('Z', [0, 0, 1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  F('z', [0, 0, -1], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
  F('X', [1, 0, 0], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
  F('x', [-1, 0, 0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
}

export function chb(m, x0, y0, z0, x1, y1, z1, c = 0.02) {
  c = Math.min(c, (x1 - x0) / 3, (z1 - z0) / 3, (y1 - y0) / 2);
  const top = [
    [x0 + c, y1, z0 + c],
    [x1 - c, y1, z0 + c],
    [x1 - c, y1, z1 - c],
    [x0 + c, y1, z1 - c],
  ];
  const mid = [
    [x0, y1 - c, z0],
    [x1, y1 - c, z0],
    [x1, y1 - c, z1],
    [x0, y1 - c, z1],
  ];
  const N = [
      [0, 0, -1],
      [1, 0, 0],
      [0, 0, 1],
      [-1, 0, 0],
    ],
    e0 = m.ex;
  qd(m, top[0], top[1], top[2], top[3], [0, 1, 0]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    qd(m, [mid[i][0], y0, mid[i][2]], [mid[j][0], y0, mid[j][2]], mid[j], mid[i], N[i]);
    m.ex = [Math.max(e0[0], 0.35), e0[1], e0[2], e0[3]];
    qd(m, mid[i], mid[j], top[j], top[i], [N[i][0], 1, N[i][2]]);
    m.ex = e0;
  }
}

export function bar(m, a, b, w, h = w, up = [0, 1, 0], sides = 4) {
  const T = sub(b, a),
    l = len(T);
  if (l < 1e-6) return;
  const t = scale(T, 1 / l);
  let s = cross(t, up);
  s = len(s) < 1e-4 ? anyPerp(t) : norm(s);
  const u = cross(s, t);
  const P =
    sides === 4
      ? [
          [1, -1],
          [1, 1],
          [-1, 1],
          [-1, -1],
        ]
      : [0, 1, 2].map((i) => [Math.cos(i * 2.094 + 1.57) * 1.3, Math.sin(i * 2.094 + 1.57) * 1.3]);
  const Q = P.map(([p, q]) => add(scale(s, (p * w) / 2), scale(u, (q * h) / 2)));
  for (let i = 0; i < P.length; i++) {
    const j = (i + 1) % P.length,
      n = norm(add(Q[i], Q[j]));
    const k = m.n;
    m.vp(add(a, Q[i]), n, 0, 0);
    m.vp(add(a, Q[j]), n, w, 0);
    m.vp(add(b, Q[j]), n, w, l);
    m.vp(add(b, Q[i]), n, 0, l);
    fix(m, k, k + 1, k + 2, k + 3);
  }
}
function fix(m, a, b, c, d) {
  const D = m.d,
    A = a * 20,
    B = b * 20,
    C = c * 20;
  const ux = D[B] - D[A],
    uy = D[B + 1] - D[A + 1],
    uz = D[B + 2] - D[A + 2],
    vx = D[C] - D[A],
    vy = D[C + 1] - D[A + 1],
    vz = D[C + 2] - D[A + 2];
  const s = (uy * vz - uz * vy) * D[A + 3] + (uz * vx - ux * vz) * D[A + 4] + (ux * vy - uy * vx) * D[A + 5];
  s >= 0 ? m.quad(a, b, c, d) : m.quad(a, d, c, b);
}
export { fix as quadFix };

export function turn(m, x, y, z, prof, seg = 12, o = {}) {
  const a0 = o.a0 ?? 0,
    span = TAU;
  const SN = prof.slice(1).map((p, i) => {
    const dr = p[0] - prof[i][0],
      dy = p[1] - prof[i][1],
      l = Math.hypot(dr, dy) || 1;
    return [dy / l, -dr / l];
  });
  let run = 0,
    prev = -1;
  const ring = (i, n) => {
    const b = m.n,
      [r, py] = prof[i];
    if (o.fn) o.fn(i, py, m);
    for (let k = 0; k <= seg; k++) {
      const a = a0 + (span * k) / seg,
        c = Math.cos(a),
        s = -Math.sin(a),
        q = r * (o.bump ? o.bump(a, py, k % seg) : 1);
      const nx = c * n[0],
        ny = n[1],
        nz = s * n[0];
      const l = Math.hypot(nx, ny, nz) || 1;
      m.v(x + c * q, y + py, z + s * q, nx / l, ny / l, nz / l, (k / seg) * span * Math.max(r, 0.05), run);
    }
    return b;
  };
  const blend = (A, B) => {
    const p = A[0] + B[0],
      q = A[1] + B[1],
      l = Math.hypot(p, q) || 1;
    return [p / l, q / l];
  };
  const soft = (i) => {
    const A = SN[i - 1],
      B = SN[i];
    return A && B && !prof[i][2] && A[0] * B[0] + A[1] * B[1] > (o.crease ?? 0.6);
  };
  for (let i = 0; i < SN.length; i++) {
    const s0 = soft(i) && prev >= 0 ? prev : ring(i, SN[i]);
    run += Math.hypot(prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1]);
    const s1 = ring(i + 1, soft(i + 1) ? blend(SN[i], SN[i + 1]) : SN[i]);
    for (let k = 0; k < seg; k++) {
      if (prof[i][0] > 0) m.tri(s0 + k, s0 + k + 1, s1 + k + 1);
      if (prof[i + 1][0] > 0) m.tri(s0 + k, s1 + k + 1, s1 + k);
    }
    prev = s1;
  }
}

export function surf(m, nu, nv, f, flip = false, normals = true, keep) {
  const b = m.n,
    i0 = m.ni;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const p = f(i / nu, j / nv, i, j);
      m.v(p[0], p[1], p[2], p[5] ?? 0, p[6] ?? 1, p[7] ?? 0, p[3] ?? i, p[4] ?? j);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      if (keep && !keep(i, j)) continue;
      const a = b + j * (nu + 1) + i,
        c = a + nu + 1;
      if (flip) m.quad(a, c, c + 1, a + 1);
      else m.quad(a, a + 1, c + 1, c);
    }
  if (normals) m.smooth(b, i0);
  return b;
}

export function place(x, y, z, yaw = 0, s = 1) {
  return X.trs([x, y, z], yaw, s);
}

export function axis(a, b, step, lo, hi, grow = 0.16, extra = []) {
  const o = [];
  const n = Math.ceil((b - a) / step);
  for (let i = 0; i <= n; i++) o.push(mix(a, b, i / n));
  let u = b,
    s = step;
  while (u < hi) {
    s *= 1 + grow;
    u = Math.min(hi, u + s);
    o.push(u);
  }
  u = a;
  s = step;
  while (u > lo) {
    s *= 1 + grow;
    u = Math.max(lo, u - s);
    o.unshift(u);
  }
  if (!extra.length) return o;
  const e = extra.slice().sort((p, q) => p - q);
  return [...o.filter((v) => v === lo || v === hi || !e.some((w) => Math.abs(w - v) < step * 0.35)), ...e]
    .sort((p, q) => p - q)
    .filter((v, i, A) => !i || v - A[i - 1] > 1e-4);
}

export function terrain(O, m, xs, zs, H, col) {
  const b = m.n,
    i0 = m.ni,
    W = xs.length,
    D = zs.length;
  m.raw = true;
  const SH = [];
  for (let j = 0; j < D; j++)
    for (let i = 0; i < W; i++) {
      const x = xs[i],
        z = zs[j],
        y = H(x, z);
      let c = col(x, z, y);
      const [s, oc] = O.sh.at(x, z);
      c = scale(mulc(c, shadeK(s)), 1 - oc * 0.5);
      const ex = x - EYE[0],
        ez = z - EYE[2],
        el = Math.hypot(ex, ez) || 1,
        into = (ex * SX + ez * SZ) / el;
      const t =
        0.7 * Math.max(ss(0, 0.5, into), ss(L.wx1 - 2, L.wx1 + 3, x) * ss(L.z1 + 8, L.z1, z) * SX) * ss(150, 60, el);
      SH.push([-SX * t, -SZ * t]);
      m.col = c;
      m.ao = 1 - oc * 0.6;
      m.ex = [0, 0, 0, 0.5];
      m.v(x, y, z, 0, 1, 0, x, z);
    }
  const under = (x, z) =>
    (x > L.x0 && x < L.x1 && z > L.wz1 && z < L.z1) || (x > L.wx0 && x < L.wx1 && z > L.wz0 && z < L.wz1);
  for (let j = 0; j < D - 1; j++)
    for (let i = 0; i < W - 1; i++) {
      if (under(xs[i], zs[j]) && under(xs[i + 1], zs[j + 1]) && under((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2))
        continue;
      const a = b + j * W + i;
      m.quad(a, a + W, a + W + 1, a + 1);
    }
  m.smooth(b, i0);
  for (let i = 0; i < W * D; i++) {
    const [tx, tz] = SH[i];
    if (!tx && !tz) continue;
    const o = (b + i) * 20,
      d = m.d,
      nl0 = Math.max(0.25, d[o + 3] * SUN_DIR[0] + d[o + 4] * SUN_DIR[1] + d[o + 5] * SUN_DIR[2]);
    const n = norm([d[o + 3] + tx, d[o + 4], d[o + 5] + tz]),
      nl = Math.max(0, dot(n, SUN_DIR));
    for (let k = 0; k < 3; k++) {
      d[o + 3 + k] = n[k];
      d[o + 8 + k] = Math.min(0.6, d[o + 8 + k] * Math.pow((SUN[k] * nl0 + AMB[k]) / (SUN[k] * nl + AMB[k]), 0.9));
    }
  }
}
