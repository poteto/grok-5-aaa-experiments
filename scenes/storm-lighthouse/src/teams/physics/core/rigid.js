import { BOX, SPHERE, CAPSULE, collide, collideHeightfield, collideWorld } from './collide.js';

export const WATER_DENSITY = 1025,
  AIR_DENSITY = 1.22;

export function quatToMat(q, m) {
  const x = q[0],
    y = q[1],
    z = q[2],
    w = q[3];
  const xx = x * x,
    yy = y * y,
    zz = z * z,
    xy = x * y,
    xz = x * z,
    yz = y * z,
    wx = w * x,
    wy = w * y,
    wz = w * z;
  m[0] = 1 - 2 * (yy + zz);
  m[1] = 2 * (xy - wz);
  m[2] = 2 * (xz + wy);
  m[3] = 2 * (xy + wz);
  m[4] = 1 - 2 * (xx + zz);
  m[5] = 2 * (yz - wx);
  m[6] = 2 * (xz - wy);
  m[7] = 2 * (yz + wx);
  m[8] = 1 - 2 * (xx + yy);
}
function normQuat(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  for (let i = 0; i < 4; i++) q[i] /= l;
  return q;
}
const v3 = (a) => Float64Array.from(a ? [a[0], a[1], a[2]] : [0, 0, 0]);

class Shape {
  constructor(d, body) {
    this.body = body;
    this.t = BOX;
    this.idx = 0;
    this.c = v3(d.c);
    this.l = new Float64Array(3);
    this.lR = new Float64Array(9);
    this.R = new Float64Array(9);
    quatToMat(normQuat(Float64Array.from(d.quat || [0, 0, 0, 1])), this.lR);
    this.rot = !!d.quat;
    this.hx = 0.5;
    this.hy = 0.5;
    this.hz = 0.5;
    this.r = 0.5;
    this.hl = 0;
    this.x = 0.5;
    this.y = 0.5;
    this.z = 0.5;
    this.ax = 0.5;
    this.ay = 0.5;
    this.az = 0.5;
    this.bx = 0.5;
    this.by = 0.5;
    this.bz = 0.5;
    this.minX = 0.5;
    this.minY = 0.5;
    this.minZ = 0.5;
    this.maxX = 0.5;
    this.maxY = 0.5;
    this.maxZ = 0.5;
    this.collide = d.collide !== false;
    this.buoy = d.buoyancy ?? 1;
    this.flat = !!d.flatEnds;
    this.cell0 = this.cell1 = 0;
    this.desc = d;
    if (d.type === 'sphere') {
      this.t = SPHERE;
      this.r = d.r;
      this.hx = this.hy = this.hz = d.r;
    } else if (d.type === 'capsule') {
      this.t = CAPSULE;
      this.r = d.r;
      const dx = d.b[0] - d.a[0],
        dy = d.b[1] - d.a[1],
        dz = d.b[2] - d.a[2],
        L = Math.hypot(dx, dy, dz);
      if (L < 1e-6) {
        this.t = SPHERE;
        this.hx = this.hy = this.hz = d.r;
      } else {
        this.hl = L / 2;
        this.rot = true;
        const ux = dx / L,
          uy = dy / L,
          uz = dz / L;
        let px, py, pz;
        if (Math.abs(uy) < 0.9) {
          px = -uz;
          py = 0;
          pz = ux;
        } else {
          px = 0;
          py = uz;
          pz = -uy;
        }
        const pl = Math.hypot(px, py, pz);
        px /= pl;
        py /= pl;
        pz /= pl;
        const qx = uy * pz - uz * py,
          qy = uz * px - ux * pz,
          qz = ux * py - uy * px;
        this.lR.set([ux, px, qx, uy, py, qy, uz, pz, qz]);
        this.hx = this.hl + d.r;
        this.hy = this.hz = d.r;
      }
      for (let i = 0; i < 3; i++) this.c[i] = (d.a[i] + d.b[i]) / 2;
    } else if (d.type === 'box') {
      this.hx = Math.max(1e-3, d.h[0]);
      this.hy = Math.max(1e-3, d.h[1]);
      this.hz = Math.max(1e-3, d.h[2]);
    } else throw new Error('unknown shape ' + d.type);
    const r = this.r;
    this.volume =
      this.t === BOX
        ? 8 * this.hx * this.hy * this.hz
        : this.t === SPHERE
          ? (4 / 3) * Math.PI * r * r * r
          : Math.PI * r * r * (2 * this.hl + (4 / 3) * r);
    const k = this.t === BOX ? 1 : Math.cbrt(this.volume / (8 * this.hx * this.hy * this.hz));
    this.ex = this.hx * k;
    this.ey = this.hy * k;
    this.ez = this.hz * k;
    if (this.t === BOX) {
      this.ax0 = 4 * this.hy * this.hz;
      this.ax1 = 4 * this.hx * this.hz;
      this.ax2 = 4 * this.hx * this.hy;
      this.cd = 1.05;
    } else {
      const cap = Math.PI * r * r,
        side = cap + 4 * r * this.hl;
      this.ax0 = cap;
      this.ax1 = this.ax2 = side;
      this.cd = this.t === SPHERE ? 0.5 : 0.8;
    }
    this.ax = this.ay = this.az = this.bx = this.by = this.bz = 0;
    this.minThick = Math.min(this.hx, this.hy, this.hz);
  }
  place(cx, cy, cz, m) {
    const l = this.l;
    this.x = cx + m[0] * l[0] + m[1] * l[1] + m[2] * l[2];
    this.y = cy + m[3] * l[0] + m[4] * l[1] + m[5] * l[2];
    this.z = cz + m[6] * l[0] + m[7] * l[1] + m[8] * l[2];
    const R = this.R,
      q = this.lR;
    if (this.rot) {
      for (let i = 0; i < 9; i += 3)
        for (let j = 0; j < 3; j++) R[i + j] = m[i] * q[j] + m[i + 1] * q[3 + j] + m[i + 2] * q[6 + j];
    } else R.set(m);
    let ex, ey, ez;
    if (this.t === BOX) {
      ex = Math.abs(R[0]) * this.hx + Math.abs(R[1]) * this.hy + Math.abs(R[2]) * this.hz;
      ey = Math.abs(R[3]) * this.hx + Math.abs(R[4]) * this.hy + Math.abs(R[5]) * this.hz;
      ez = Math.abs(R[6]) * this.hx + Math.abs(R[7]) * this.hy + Math.abs(R[8]) * this.hz;
    } else {
      const ox = R[0] * this.hl,
        oy = R[3] * this.hl,
        oz = R[6] * this.hl;
      this.ax = this.x - ox;
      this.ay = this.y - oy;
      this.az = this.z - oz;
      this.bx = this.x + ox;
      this.by = this.y + oy;
      this.bz = this.z + oz;
      ex = Math.abs(ox) + this.r;
      ey = Math.abs(oy) + this.r;
      ez = Math.abs(oz) + this.r;
    }
    this.minX = this.x - ex;
    this.maxX = this.x + ex;
    this.minY = this.y - ey;
    this.maxY = this.y + ey;
    this.minZ = this.z - ez;
    this.maxZ = this.z + ez;
  }
}

export class Body {
  constructor(w, d, id) {
    this.world = w;
    this.id = id;
    this.name = d.name ?? 'body' + id;
    this.pos = v3(d.pos);
    this.quat = normQuat(Float64Array.from(d.quat || [0, 0, 0, 1]));
    this.vel = v3(d.vel);
    this.angVel = v3(d.angVel);
    this.mass = d.mass > 0 ? d.mass : 0;
    this.kinematic = !!d.kinematic && this.mass === 0;
    this.isStatic = this.mass === 0 && !this.kinematic;
    this.invMass = this.mass > 0 ? 1 / this.mass : 0;
    this.friction = d.friction ?? 0.6;
    this.restitution = Math.min(1, Math.max(0, d.restitution ?? 0.2));
    this.buoyancy = d.buoyancy ?? 1;
    this.waterDrag = d.waterDrag ?? 1;
    this.windDrag = d.windDrag ?? 1;
    this.linDamp = d.linDamp ?? 0.01;
    this.angDamp = d.angDamp ?? 0.05;
    this.soft = Math.min(1, Math.max(0, d.soft ?? 0));
    this.gravityScale = d.gravityScale ?? 1;
    this.group = d.group ?? 1;
    this.mask = d.mask ?? 0xffff;
    this.userData = d.userData ?? null;
    this.submersion = 0.5;
    this.submersion = 0;
    this.squash = 0.5;
    this.squash = 0;
    this.contact = new Float64Array(3);
    this.touching = false;
    this.shapes = (d.shapes || (d.shape ? [d.shape] : [{ type: 'sphere', r: 0.5 }])).map((s) => new Shape(s, this));
    let vol = 0;
    const com = [0, 0, 0];
    for (const s of this.shapes) {
      vol += s.volume;
      for (let i = 0; i < 3; i++) com[i] += s.c[i] * s.volume;
    }
    this.volume = vol;
    this.com = v3(d.com || com.map((c) => c / vol));
    const I = [0, 0, 0];
    let rad = 0,
      thin = Infinity;
    for (const s of this.shapes) {
      for (let i = 0; i < 3; i++) s.l[i] = s.c[i] - this.com[i];
      rad = Math.max(rad, Math.hypot(s.l[0], s.l[1], s.l[2]) + Math.hypot(s.hx, s.hy, s.hz));
      thin = Math.min(thin, s.minThick);
      const m = (this.mass * s.volume) / vol,
        e = [s.ex, s.ey, s.ez].map((x) => (x * x) / 3);
      const o2 = [s.l[0] ** 2, s.l[1] ** 2, s.l[2] ** 2];
      for (let i = 0; i < 3; i++) {
        let ii = 0;
        for (let k = 0; k < 3; k++) ii += s.lR[i * 3 + k] ** 2 * m * (e[0] + e[1] + e[2] - e[k]);
        I[i] += ii + m * (o2[0] + o2[1] + o2[2] - o2[i]);
      }
    }
    const sc = d.inertiaScale ?? 1;
    this.inertia = Float64Array.from(I.map((x, i) => x * (typeof sc === 'number' ? sc : sc[i])));
    this.invI = Float64Array.from(this.inertia, (x) => (this.mass > 0 && x > 0 ? 1 / x : 0));
    this.radius = rad;
    this.thick = thin;
    this.maxSquash = this.soft * 0.35 * Math.min(thin, 1);
    this.force = new Float64Array(6);
    this.c = new Float64Array(3);
    this.R = new Float64Array(9);
    this.minX = 0.5;
    this.minY = 0.5;
    this.minZ = 0.5;
    this.maxX = 0.5;
    this.maxY = 0.5;
    this.maxZ = 0.5;
    this.noCollide = null;
    this.pinnedSystems = null;
    this.wet = false;
    this.dry = 0;
    this.reach = 0.5;
    this.kHyd = 0.5;
    this.kHyd = 0;
    this.cAcc = new Float64Array(5);
    this.rollDamp = d.rollDamp ?? (this.shapes.every((s) => s.t !== BOX) ? 0.4 : 0);
    if (this.isStatic) {
      this.vel.fill(0);
      this.angVel.fill(0);
    }
    this.addedMass = d.addedMass ?? 0.35;
    this.dragAniso = d.dragAnisotropy ?? 0.6;
    this.buildCells(d.buoyancyCells ?? (rad > 3 ? 8 : rad > 1 ? 5 : 3));
    if (d.displacedVolume > 0) this.buoyancy = d.displacedVolume / this.volume;
    if (d.waterline != null && this.mass > 0) {
      const y = d.waterline - this.com[1];
      let v = 0;
      const C = this.cells;
      for (const s of this.shapes)
        for (let c = s.cell0 * 8; c < s.cell1 * 8; c += 8) {
          const e = Math.max(
            1e-3,
            Math.abs(s.lR[3]) * C[c + 4] + Math.abs(s.lR[4]) * C[c + 5] + Math.abs(s.lR[5]) * C[c + 6],
          );
          v += C[c + 3] * C[c + 7] * Math.min(1, Math.max(0, (y - C[c + 1] + e) / (2 * e)));
        }
      if (v > 0) this.buoyancy = this.mass / (v * w.waterDensity);
    }
    this.pull();
  }
  buildCells(n) {
    const cells = [],
      order = this.shapes.slice().sort((a, b) => b.volume - a.volume);
    const maxE = Math.max(order[0].ex, order[0].ey, order[0].ez);
    let total = 0;
    const inside = (o, q) => {
      const R = o.lR,
        x = q[0] - o.l[0],
        y = q[1] - o.l[1],
        z = q[2] - o.l[2];
      const a = R[0] * x + R[3] * y + R[6] * z,
        b = R[1] * x + R[4] * y + R[7] * z,
        c = R[2] * x + R[5] * y + R[8] * z;
      if (o.t === BOX) return Math.abs(a) < o.hx && Math.abs(b) < o.hy && Math.abs(c) < o.hz;
      const da = Math.max(0, Math.abs(a) - o.hl);
      return da * da + b * b + c * c < o.r * o.r;
    };
    for (const s of this.shapes) {
      const e = [s.ex, s.ey, s.ez],
        step = (2 * maxE) / n,
        prior = order.slice(0, order.indexOf(s));
      const minC = s.volume > 0.05 * this.volume ? 2 : 1;
      const cnt = e.map((x) => Math.max(minC, Math.min(n, Math.round((2 * x) / step))));
      while (cnt[0] * cnt[1] * cnt[2] > 128) {
        const k = cnt.indexOf(Math.max(...cnt));
        cnt[k]--;
      }
      const h = e.map((x, k) => x / cnt[k]),
        vol = s.volume / (cnt[0] * cnt[1] * cnt[2]);
      s.cell0 = cells.length / 8;
      for (let a = 0; a < cnt[0]; a++)
        for (let b = 0; b < cnt[1]; b++)
          for (let c = 0; c < cnt[2]; c++) {
            const R = s.lR,
              W = (x, y, z) => [
                s.l[0] + R[0] * x + R[1] * y + R[2] * z,
                s.l[1] + R[3] * x + R[4] * y + R[5] * z,
                s.l[2] + R[6] * x + R[7] * y + R[8] * z,
              ];
            const p = [(2 * a + 1) * h[0] - e[0], (2 * b + 1) * h[1] - e[1], (2 * c + 1) * h[2] - e[2]];
            let free = 1;
            if (prior.length) {
              free = 0;
              for (let k = 0; k < 8; k++) {
                const q = W(
                  p[0] + (k & 1 ? 0.5 : -0.5) * h[0],
                  p[1] + (k & 2 ? 0.5 : -0.5) * h[1],
                  p[2] + (k & 4 ? 0.5 : -0.5) * h[2],
                );
                if (!prior.some((o) => inside(o, q))) free += 0.125;
              }
            }
            if (free > 0) {
              cells.push(...W(p[0], p[1], p[2]), vol * free, h[0], h[1], h[2], s.buoy);
              total += vol * free;
            }
          }
      s.cell1 = cells.length / 8;
    }
    this.cells = Float64Array.from(cells);
    if (total > 0) this.volume = total;
  }
  pull() {
    const q = this.quat,
      l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
    if (!(l > 1e-9)) {
      q[0] = q[1] = q[2] = 0;
      q[3] = 1;
    } else if (Math.abs(l - 1) > 1e-12) {
      q[0] /= l;
      q[1] /= l;
      q[2] /= l;
      q[3] /= l;
    }
    const m = this.R,
      o = this.com;
    quatToMat(q, m);
    for (let i = 0; i < 3; i++) this.c[i] = this.pos[i] + m[i * 3] * o[0] + m[i * 3 + 1] * o[1] + m[i * 3 + 2] * o[2];
    this.placeShapes();
  }
  push() {
    const m = this.R,
      o = this.com;
    quatToMat(this.quat, m);
    for (let i = 0; i < 3; i++) this.pos[i] = this.c[i] - (m[i * 3] * o[0] + m[i * 3 + 1] * o[1] + m[i * 3 + 2] * o[2]);
    this.placeShapes();
  }
  placeShapes() {
    let a = Infinity,
      b = Infinity,
      c = Infinity,
      d = -Infinity,
      e = -Infinity,
      f = -Infinity;
    for (let i = 0; i < this.shapes.length; i++) {
      const s = this.shapes[i];
      s.place(this.c[0], this.c[1], this.c[2], this.R);
      if (s.minX < a) a = s.minX;
      if (s.minY < b) b = s.minY;
      if (s.minZ < c) c = s.minZ;
      if (s.maxX > d) d = s.maxX;
      if (s.maxY > e) e = s.maxY;
      if (s.maxZ > f) f = s.maxZ;
    }
    this.minX = a;
    this.minY = b;
    this.minZ = c;
    this.maxX = d;
    this.maxY = e;
    this.maxZ = f;
  }
  toWorld(l, out = [0, 0, 0]) {
    const m = this.R,
      x = l[0],
      y = l[1],
      z = l[2];
    for (let i = 0; i < 3; i++) out[i] = this.pos[i] + m[i * 3] * x + m[i * 3 + 1] * y + m[i * 3 + 2] * z;
    return out;
  }
  toLocal(p, out = [0, 0, 0]) {
    const m = this.R,
      x = p[0] - this.pos[0],
      y = p[1] - this.pos[1],
      z = p[2] - this.pos[2];
    for (let i = 0; i < 3; i++) out[i] = m[i] * x + m[3 + i] * y + m[6 + i] * z;
    return out;
  }
}

export const SS = 32;

const CS = 42;
const C_N = 0,
  C_MT = 40,
  C_IA = 9,
  C_IB = 12,
  C_T1 = 15,
  C_T2 = 18,
  C_S = 21,
  C_DS = 22,
  C_MAXB = 23,
  C_MN = 24,
  C_M1 = 25,
  C_M2 = 26,
  C_JN = 27,
  C_J1 = 28,
  C_J2 = 29,
  C_RV = 30,
  C_MU = 31,
  C_E = 32,
  C_BR = 33,
  C_MS = 34,
  C_IS = 35,
  C_PX = 36,
  C_JMAX = 39;

export function mulI(S, o, x, y, z, out, k) {
  out[k] = S[o + 7] * x + S[o + 10] * y + S[o + 11] * z;
  out[k + 1] = S[o + 10] * x + S[o + 8] * y + S[o + 12] * z;
  out[k + 2] = S[o + 11] * x + S[o + 12] * y + S[o + 9] * z;
}

function dotV(S, o, rx, ry, rz, dx, dy, dz) {
  const wx = S[o + 3],
    wy = S[o + 4],
    wz = S[o + 5];
  return (S[o] + wy * rz - wz * ry) * dx + (S[o + 1] + wz * rx - wx * rz) * dy + (S[o + 2] + wx * ry - wy * rx) * dz;
}

export function applyImp(S, o, rx, ry, rz, jx, jy, jz) {
  const m = S[o + 6];
  if (m === 0) return;
  S[o] += jx * m;
  S[o + 1] += jy * m;
  S[o + 2] += jz * m;
  const x = ry * jz - rz * jy,
    y = rz * jx - rx * jz,
    z = rx * jy - ry * jx;
  S[o + 3] += S[o + 7] * x + S[o + 10] * y + S[o + 11] * z;
  S[o + 4] += S[o + 10] * x + S[o + 8] * y + S[o + 12] * z;
  S[o + 5] += S[o + 11] * x + S[o + 12] * y + S[o + 9] * z;
}
const tmpI = new Float64Array(3);
export function effK(S, o, rx, ry, rz, dx, dy, dz) {
  const x = ry * dz - rz * dy,
    y = rz * dx - rx * dz,
    z = rx * dy - ry * dx;
  mulI(S, o, x, y, z, tmpI, 0);
  return S[o + 6] + x * tmpI[0] + y * tmpI[1] + z * tmpI[2];
}
function relV(S, C, c, a, b, dx, dy, dz) {
  return dotV(S, b, C[c + 6], C[c + 7], C[c + 8], dx, dy, dz) - dotV(S, a, C[c + 3], C[c + 4], C[c + 5], dx, dy, dz);
}
function push2(S, C, c, a, b, k, j) {
  const x = C[c + k] * j,
    y = C[c + k + 1] * j,
    z = C[c + k + 2] * j;
  applyImp(S, a, C[c + 3], C[c + 4], C[c + 5], -x, -y, -z);
  applyImp(S, b, C[c + 6], C[c + 7], C[c + 8], x, y, z);
}

const HBITS = 13,
  HSIZE = 1 << HBITS,
  HMASK = HSIZE - 1;
class WarmCache {
  constructor() {
    this.k1 = new Int32Array(HSIZE).fill(-1);
    this.k2 = new Int32Array(HSIZE);
    this.v = new Float64Array(HSIZE * 7);
    this.used = new Int32Array(HSIZE);
    this.n = 0;
  }
  clear() {
    for (let i = 0; i < this.n; i++) this.k1[this.used[i]] = -1;
    this.n = 0;
  }
  find(a, b) {
    let i = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b)) >>> (32 - HBITS);
    while (this.k1[i] !== -1 && (this.k1[i] !== a || this.k2[i] !== b)) i = (i + 1) & HMASK;
    return i;
  }
}

export class RigidSolver {
  constructor(w) {
    this.w = w;
    this.cap = 64;
    this.S = new Float64Array((this.cap + 1) * SS);
    this.ccap = 256;
    this.C = new Float64Array(this.ccap * CS);
    this.CI = new Int32Array(this.ccap * 5);
    this.nc = 0;
    this.cacheA = new WarmCache();
    this.cacheB = new WarmCache();
    this.order = new Int32Array(this.cap);
    this.A = null;
    this.B = null;
    this.ia = 0;
    this.ib = 0;
    this.key = 0;
    this.mu = 0.5;
    this.e = 0.5;
    this.ordN = 0;
    this.events = new Float64Array(128 * 8);
    this.nev = 0;
    this.F = new Float64Array(this.cap * 8 + 8);
    this.wout = new Float64Array(4);
    this.wgrid = new Float64Array(9 * 4);
  }
  grow(n) {
    if (n <= this.cap) return;
    while (this.cap < n) this.cap *= 2;
    this.S = new Float64Array((this.cap + 1) * SS);
    this.order = new Int32Array(this.cap);
    this.F = new Float64Array(this.cap * 8 + 8);
    this.ordN = 0;
  }
  push(px, py, pz, nx, ny, nz, sep, id) {
    if (this.nc >= this.ccap) {
      this.ccap *= 2;
      const C = new Float64Array(this.ccap * CS);
      C.set(this.C);
      this.C = C;
      const I = new Int32Array(this.ccap * 5);
      I.set(this.CI);
      this.CI = I;
    }
    const C = this.C,
      c = this.nc * CS,
      ci = this.nc * 5,
      A = this.A,
      B = this.B;
    this.nc++;
    this.CI[ci] = this.ia * SS;
    this.CI[ci + 1] = this.ib * SS;
    this.CI[ci + 2] = this.key;
    this.CI[ci + 3] = id;
    this.CI[ci + 4] = 0;
    C[c] = nx;
    C[c + 1] = ny;
    C[c + 2] = nz;
    if (A) {
      C[c + 3] = px - A.c[0];
      C[c + 4] = py - A.c[1];
      C[c + 5] = pz - A.c[2];
    } else C[c + 3] = C[c + 4] = C[c + 5] = 0;
    C[c + 6] = px - B.c[0];
    C[c + 7] = py - B.c[1];
    C[c + 8] = pz - B.c[2];
    C[c + C_S] = sep;
    C[c + C_MU] = this.mu;
    C[c + C_E] = this.e;
    C[c + C_PX] = px;
    C[c + C_PX + 1] = py;
    C[c + C_PX + 2] = pz;
  }
  setPair(A, B) {
    this.A = A;
    this.B = B;
    this.ia = A ? A.id + 1 : 0;
    this.ib = B.id + 1;
    const fa = A ? A.friction : ((this.w.hf || this.w.cw).friction ?? B.friction);
    this.mu = Math.sqrt(Math.max(0, fa * B.friction));
    this.e = A ? Math.max(A.restitution, B.restitution) : B.restitution;
  }
  load(bodies) {
    const S = this.S;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i],
        o = (i + 1) * SS,
        m = b.R;
      b.pull();
      if (b.isStatic) {
        b.vel[0] = b.vel[1] = b.vel[2] = 0;
        continue;
      }
      S[o] = b.vel[0];
      S[o + 1] = b.vel[1];
      S[o + 2] = b.vel[2];
      S[o + 3] = b.angVel[0];
      S[o + 4] = b.angVel[1];
      S[o + 5] = b.angVel[2];
      S[o + 6] = b.invMass;
      const x = b.invI[0],
        y = b.invI[1],
        z = b.invI[2];
      S[o + 7] = x * m[0] * m[0] + y * m[1] * m[1] + z * m[2] * m[2];
      S[o + 8] = x * m[3] * m[3] + y * m[4] * m[4] + z * m[5] * m[5];
      S[o + 9] = x * m[6] * m[6] + y * m[7] * m[7] + z * m[8] * m[8];
      S[o + 10] = x * m[0] * m[3] + y * m[1] * m[4] + z * m[2] * m[5];
      S[o + 11] = x * m[0] * m[6] + y * m[1] * m[7] + z * m[2] * m[8];
      S[o + 12] = x * m[3] * m[6] + y * m[4] * m[7] + z * m[5] * m[8];
      for (let k = 13; k < 19; k++) S[o + k] = 0;
    }
  }
  sampleWater(x, z, t) {
    const o = this.wout;
    o[0] = -Infinity;
    o[1] = o[2] = o[3] = 0;
    const r = this.w.water(x, z, t, o);
    if (r === null || r === false) o[0] = -Infinity;
    else if (r && r !== o && r.length >= 1) {
      o[0] = r[0];
      o[1] = r[1] || 0;
      o[2] = r[2] || 0;
      o[3] = r[3] || 0;
    } else if (typeof r === 'number') o[0] = r;
    if (o[1] !== o[1] || o[2] !== o[2] || o[3] !== o[3]) {
      o[1] ||= 0;
      o[2] ||= 0;
      o[3] ||= 0;
    }
    if (o[0] !== o[0]) o[0] = -Infinity;
    return o;
  }
  event(type, a, b, x, y, z, val) {
    if (this.nev >= 128) return;
    const e = this.events,
      o = this.nev++ * 8;
    e[o] = type;
    e[o + 1] = a;
    e[o + 2] = b;
    e[o + 3] = x;
    e[o + 4] = y;
    e[o + 5] = z;
    e[o + 6] = val;
  }
  forces(b, dt) {
    const w = this.w,
      S = this.S,
      o = (b.id + 1) * SS,
      F = this.F,
      f = (b.id + 1) * 8;
    const g = w.g,
      m = b.mass;
    let fx = b.force[0],
      fy = b.force[1] - g * m * b.gravityScale,
      fz = b.force[2];
    let tx = b.force[3],
      ty = b.force[4],
      tz = b.force[5];
    let kL = b.linDamp * m,
      kA = (b.angDamp * (b.inertia[0] + b.inertia[1] + b.inertia[2])) / 3,
      kB = 0,
      kBA = 0;
    const vx = S[o],
      vy = S[o + 1],
      vz = S[o + 2],
      wx = S[o + 3],
      wy = S[o + 4],
      wz = S[o + 5];
    let sub = 0;
    if (w.water && (b.buoyancy > 0 || b.waterDrag > 0)) {
      const cx = (b.minX + b.maxX) / 2,
        cz = (b.minZ + b.maxZ) / 2,
        rx = (b.maxX - b.minX) / 2,
        rz = (b.maxZ - b.minZ) / 2;
      const G = this.wgrid,
        t = w.time;
      const gn = Math.max(rx, rz) > 1.2 ? 3 : 2;
      let hmax = -Infinity,
        hmin = Infinity;
      for (let j = 0; j < gn; j++)
        for (let i = 0; i < gn; i++) {
          const s = this.sampleWater(
              cx + ((2 * i) / (gn - 1) - 1) * rx * 0.8,
              cz + ((2 * j) / (gn - 1) - 1) * rz * 0.8,
              t,
            ),
            q = (i + j * gn) * 4;
          G[q] = s[0];
          G[q + 1] = s[1];
          G[q + 2] = s[2];
          G[q + 3] = s[3];
          if (s[0] > hmax) hmax = s[0];
          if (s[0] > -Infinity && s[0] < hmin) hmin = s[0];
        }
      if (hmax > b.minY) {
        for (let q = 0; q < gn * gn * 4; q += 4) if (G[q] === -Infinity) G[q] = Math.min(hmin, b.minY) - 2 * b.radius;
        const rho = w.waterDensity * b.buoyancy,
          M = b.R,
          C = b.cells;
        const kx = (1 / (1.6 * rx)) * (gn - 1),
          kz = (1 / (1.6 * rz)) * (gn - 1),
          gx0 = cx - rx * 0.8,
          gz0 = cz - rz * 0.8;
        let hasPoint = false,
          spx = 0,
          spy = 0,
          spz = 0,
          spv = 0,
          deepest = -1;
        const wDrag = b.waterDrag,
          slopeK = w.waveSlopeForce;
        const kPrev = Math.max(b.kHyd, b.volume ** 0.667 * rho * g * 0.5),
          radK = 0.7 * wDrag * Math.sqrt(m / (kPrev || 1));
        for (let si = 0; si < b.shapes.length; si++) {
          const sh = b.shapes[si],
            R = sh.R;
          const r3 = Math.abs(R[3]),
            r4 = Math.abs(R[4]),
            r5 = Math.abs(R[5]);
          const apv = ((sh.ax0 + sh.ax1 + sh.ax2) / 3 / sh.volume) * wDrag * w.waterDensity;
          const cd = sh.cd * (sh.t === BOX ? 0.8 : 1),
            am = (sh.ax0 + sh.ax1 + sh.ax2) / 3,
            an = b.dragAniso;
          const s0 = 1 + an * (sh.ax0 / am - 1),
            s1 = 1 + an * (sh.ax1 / am - 1),
            s2 = 1 + an * (sh.ax2 / am - 1),
            smax = Math.max(s0, s1, s2);
          for (let c = sh.cell0 * 8; c < sh.cell1 * 8; c += 8) {
            const lx = C[c],
              ly = C[c + 1],
              lz = C[c + 2];
            const px = M[0] * lx + M[1] * ly + M[2] * lz,
              py = M[3] * lx + M[4] * ly + M[5] * lz,
              pz = M[6] * lx + M[7] * ly + M[8] * lz;
            let gx = (b.c[0] + px - gx0) * kx,
              gz = (b.c[2] + pz - gz0) * kz;
            gx = gx < 0 ? 0 : gx > gn - 1 ? gn - 1 : gx;
            gz = gz < 0 ? 0 : gz > gn - 1 ? gn - 1 : gz;
            let i0 = gx | 0,
              j0 = gz | 0;
            if (i0 > gn - 2) i0 = gn - 2;
            if (j0 > gn - 2) j0 = gn - 2;
            const u = gx - i0,
              v = gz - j0,
              q0 = (i0 + j0 * gn) * 4,
              q1 = q0 + 4,
              q2 = q0 + gn * 4,
              q3 = q2 + 4;
            const w0 = (1 - u) * (1 - v),
              w1 = u * (1 - v),
              w2 = (1 - u) * v,
              w3 = u * v;
            const H = G[q0] * w0 + G[q1] * w1 + G[q2] * w2 + G[q3] * w3;
            const e = Math.max(1e-3, r3 * C[c + 4] + r4 * C[c + 5] + r5 * C[c + 6]);
            let fr = (H - (b.c[1] + py) + e) / (2 * e);
            if (fr <= 0) continue;
            const V = C[c + 3],
              bs = rho * g * V * C[c + 7];
            let oy = py,
              krad = 0;
            if (fr < 1) {
              oy = py - e * (1 - fr);
              const kk = bs / (2 * e);
              kB += kk;
              kBA += kk * (px * px + pz * pz);
              krad = kk * radK;
            } else fr = 1;
            const Vs = V * fr;
            sub += Vs;
            const lift = bs * fr;
            let dx = 0,
              dy = lift,
              dz = 0;
            if (slopeK > 0) {
              let sx = ((G[q1] - G[q0]) * (1 - v) + (G[q3] - G[q2]) * v) * kx,
                sz = ((G[q2] - G[q0]) * (1 - u) + (G[q3] - G[q1]) * u) * kz;
              sx = sx > 0.5 ? 0.5 : sx < -0.5 ? -0.5 : sx;
              sz = sz > 0.5 ? 0.5 : sz < -0.5 ? -0.5 : sz;
              dx -= lift * sx * slopeK;
              dz -= lift * sz * slopeK;
            }
            const ux = G[q0 + 1] * w0 + G[q1 + 1] * w1 + G[q2 + 1] * w2 + G[q3 + 1] * w3 - (vx + wy * pz - wz * py);
            const uy = G[q0 + 2] * w0 + G[q1 + 2] * w1 + G[q2 + 2] * w2 + G[q3 + 2] * w3 - (vy + wz * px - wx * pz);
            const uz = G[q0 + 3] * w0 + G[q1 + 3] * w1 + G[q2 + 3] * w2 + G[q3 + 3] * w3 - (vz + wx * py - wy * px);
            if (fr > deepest) {
              deepest = fr;
              spx = b.c[0] + px;
              spy = H;
              spz = b.c[2] + pz;
              spv = uy;
              hasPoint = true;
            }
            const A = apv * Vs,
              sp = Math.sqrt(ux * ux + uy * uy + uz * uz);
            const kl = A * 0.5 * cd * sp,
              klin = A * 0.35;
            const k = kl + klin;
            if (s0 === s1 && s1 === s2) {
              dx += k * ux;
              dy += k * uy;
              dz += k * uz;
            } else {
              const f0 = k * s0 * (R[0] * ux + R[3] * uy + R[6] * uz),
                f1 = k * s1 * (R[1] * ux + R[4] * uy + R[7] * uz),
                f2 = k * s2 * (R[2] * ux + R[5] * uy + R[8] * uz);
              dx += R[0] * f0 + R[1] * f1 + R[2] * f2;
              dy += R[3] * f0 + R[4] * f1 + R[5] * f2;
              dz += R[6] * f0 + R[7] * f1 + R[8] * f2;
            }
            dy += krad * uy;
            kL += k * (0.5 + 0.5 * smax) + 0.5 * krad;
            kA += (k * 0.667 + 0.5 * krad) * (px * px + py * py + pz * pz) * 0.8;
            fx += dx;
            fy += dy;
            fz += dz;
            tx += oy * dz - pz * dy;
            ty += pz * dx - px * dz;
            tz += px * dy - oy * dx;
          }
        }
        if (hasPoint && !b.wet && b.dry > 0.1 && spv > w.splashSpeed && w.onSplash)
          this.event(1, b.id, -1, spx, spy, spz, Math.max(spv, 0));
      }
    }
    b.kHyd = kB;
    b.submersion = Math.min(1, sub / b.volume);
    if (sub > 0) {
      b.wet = true;
      b.dry = 0;
    } else if ((b.dry += dt) > 0.25) b.wet = false;
    if (w.wind && b.windDrag > 0 && b.submersion < 1) {
      const o3 = this.wout;
      o3[0] = o3[1] = o3[2] = 0;
      w.wind(b.c[0], b.c[1], b.c[2], w.time, o3);
      const ex = 1 - b.submersion;
      for (let si = 0; si < b.shapes.length; si++) {
        const sh = b.shapes[si],
          R = sh.R,
          px = sh.x - b.c[0],
          py = sh.y - b.c[1],
          pz = sh.z - b.c[2];
        const ux = o3[0] - (vx + wy * pz - wz * py),
          uy = o3[1] - (vy + wz * px - wx * pz),
          uz = o3[2] - (vz + wx * py - wy * px);
        const sp = Math.sqrt(ux * ux + uy * uy + uz * uz);
        if (!(sp > 1e-6) || sp === Infinity) continue;
        const d0 = (R[0] * ux + R[3] * uy + R[6] * uz) / sp,
          d1 = (R[1] * ux + R[4] * uy + R[7] * uz) / sp,
          d2 = (R[2] * ux + R[5] * uy + R[8] * uz) / sp;
        const A = Math.abs(d0) * sh.ax0 + Math.abs(d1) * sh.ax1 + Math.abs(d2) * sh.ax2;
        const k = 0.5 * AIR_DENSITY * sh.cd * A * sp * b.windDrag * ex;
        fx += k * ux;
        fy += k * uy;
        fz += k * uz;
        kL += k;
        kA += k * (px * px + py * py + pz * pz);
        tx += py * (k * uz) - pz * (k * uy);
        ty += pz * (k * ux) - px * (k * uz);
        tz += px * (k * uy) - py * (k * ux);
      }
    }
    fx -= b.linDamp * m * vx;
    fy -= b.linDamp * m * vy;
    fz -= b.linDamp * m * vz;
    const me =
      m +
      Math.min(2 * m, b.addedMass * w.waterDensity * sub * Math.min(1, b.buoyancy || 1) * (b.waterDrag > 0 ? 1 : 0));
    const sc = 1 / (me + kL * dt + kB * dt * dt);
    let ax = fx * sc,
      ay = fy * sc,
      az = fz * sc;
    const Ia = (b.inertia[0] + b.inertia[1] + b.inertia[2]) / 3;
    const sca = Ia / ((Ia * me) / m + kA * dt + kBA * dt * dt);
    const kd = b.angDamp * Ia;
    mulI(S, o, tx - kd * wx, ty - kd * wy, tz - kd * wz, F, f + 3);
    const amax = w.maxAccel,
      al = Math.sqrt(ax * ax + ay * ay + az * az);
    if (al > amax) {
      ax *= amax / al;
      ay *= amax / al;
      az *= amax / al;
    }
    F[f] = ax;
    F[f + 1] = ay;
    F[f + 2] = az;
    let bx = F[f + 3] * sca,
      by = F[f + 4] * sca,
      bz = F[f + 5] * sca;
    const bl = Math.sqrt(bx * bx + by * by + bz * bz),
      bmax = 400;
    const bs = bl > bmax ? bmax / bl : 1;
    F[f + 3] = bx * bs;
    F[f + 4] = by * bs;
    F[f + 5] = bz * bs;
  }
  detect(bodies, dt) {
    this.nc = 0;
    const S = this.S,
      hf = this.w.hf,
      n = bodies.length;
    for (let i = 0; i < n; i++) {
      const b = bodies[i];
      b.reach = 0;
      if (b.invMass === 0) continue;
      const o = (i + 1) * SS;
      const sp = Math.sqrt(S[o] * S[o] + S[o + 1] * S[o + 1] + S[o + 2] * S[o + 2]);
      b.reach = Math.min(0.5, 0.02 + sp * dt);
      const cw = this.w.cw;
      if (cw) {
        this.setPair(null, b);
        for (let k = 0; k < b.shapes.length; k++) {
          const s = b.shapes[k];
          if (!s.collide) continue;
          this.key = s.idx;
          const c0 = this.nc;
          collideWorld(this, cw, s, b.reach);
          if (s.flat && s.t === CAPSULE) this.flatten(c0, s, 1, null);
        }
      }
      if (hf && b.minY - b.reach <= hf.max) {
        this.setPair(null, b);
        for (let k = 0; k < b.shapes.length; k++) {
          const s = b.shapes[k];
          if (!s.collide) continue;
          this.key = s.idx;
          const c0 = this.nc;
          collideHeightfield(this, hf, s, b.reach);
          if (s.flat && s.t === CAPSULE) this.flatten(c0, s, 1, null);
        }
      }
    }
    const ord = this.order;
    if (this.ordN !== n) {
      for (let i = 0; i < n; i++) ord[i] = i;
      this.ordN = n;
    }
    for (let i = 1; i < n; i++) {
      const v = ord[i],
        kx = bodies[v].minX - bodies[v].reach;
      let j = i - 1;
      while (j >= 0) {
        const p = bodies[ord[j]],
          pk = p.minX - p.reach;
        if (pk < kx || (pk === kx && ord[j] < v)) break;
        ord[j + 1] = ord[j];
        j--;
      }
      ord[j + 1] = v;
    }
    for (let i = 0; i < n; i++) {
      const P = bodies[ord[i]],
        end = P.maxX + P.reach;
      for (let j = i + 1; j < n; j++) {
        const Q = bodies[ord[j]];
        if (Q.minX - Q.reach > end) break;
        if (P.invMass === 0 && Q.invMass === 0) continue;
        const r = P.reach + Q.reach;
        if (P.minY > Q.maxY + r || Q.minY > P.maxY + r || P.minZ > Q.maxZ + r || Q.minZ > P.maxZ + r) continue;
        if (!(P.group & Q.mask) || !(Q.group & P.mask)) continue;
        if (P.noCollide && P.noCollide.has(Q.id)) continue;
        const swap = P.invMass > Q.invMass || (P.invMass === Q.invMass && P.id > Q.id);
        const A = swap ? Q : P,
          B = swap ? P : Q;
        this.setPair(A, B);
        const mg = Math.min(0.5, r);
        for (let a = 0; a < A.shapes.length; a++) {
          const sa = A.shapes[a];
          if (!sa.collide) continue;
          for (let c = 0; c < B.shapes.length; c++) {
            const sb = B.shapes[c];
            if (!sb.collide) continue;
            if (
              sa.minX > sb.maxX + mg ||
              sb.minX > sa.maxX + mg ||
              sa.minY > sb.maxY + mg ||
              sb.minY > sa.maxY + mg ||
              sa.minZ > sb.maxZ + mg ||
              sb.minZ > sa.maxZ + mg
            )
              continue;
            this.key = (sa.idx * 65599 + sb.idx + 1) & 0x3fffffff;
            const c0 = this.nc;
            collide(this, sa, sb, mg);
            if (sb.flat && sb.t === CAPSULE && sa.t === BOX) this.flatten(c0, sb, 1, sa);
            else if (sa.flat && sa.t === CAPSULE && sb.t === BOX) this.flatten(c0, sa, -1, sb);
          }
        }
      }
    }
  }
  flatten(c0, S, sg, other) {
    if (this.nc !== c0 + 1) return;
    const C = this.C,
      c = c0 * CS;
    const nx = C[c],
      ny = C[c + 1],
      nz = C[c + 2],
      sep = C[c + C_S],
      id = this.CI[c0 * 5 + 3];
    const ox = nx * sg,
      oy = ny * sg,
      oz = nz * sg,
      R = S.R,
      ux = R[0],
      uy = R[3],
      uz = R[6];
    const d = ux * ox + uy * oy + uz * oz;
    if (Math.abs(d) < 0.9) return;
    const e = d > 0 ? -1 : 1,
      L = e * (S.hl + S.r);
    const tx = S.x + ux * L,
      ty = S.y + uy * L,
      tz = S.z + uz * L;
    const qx = C[c + C_PX] - ox * 0.5 * sep,
      qy = C[c + C_PX + 1] - oy * 0.5 * sep,
      qz = C[c + C_PX + 2] - oz * 0.5 * sep;
    const rr = 0.75 * S.r,
      hf = this.w.hf;
    this.nc = c0;
    for (let k = 0; k < 4; k++) {
      const j = 1 + (k >> 1),
        r = k & 1 ? rr : -rr;
      const x = tx + R[j] * r,
        y = ty + R[j + 3] * r,
        z = tz + R[j + 6] * r;
      if (other) {
        const m = other.R,
          dx = x - other.x,
          dy = y - other.y,
          dz = z - other.z;
        const l0 = m[0] * dx + m[3] * dy + m[6] * dz,
          l1 = m[1] * dx + m[4] * dy + m[7] * dz,
          l2 = m[2] * dx + m[5] * dy + m[8] * dz;
        const out =
          (Math.abs(l0) > other.hx ? 1 : 0) + (Math.abs(l1) > other.hy ? 1 : 0) + (Math.abs(l2) > other.hz ? 1 : 0);
        if (out > 1) {
          this.nc = c0;
          this.push(qx + ox * 0.5 * sep, qy + oy * 0.5 * sep, qz + oz * 0.5 * sep, nx, ny, nz, sep, id);
          return;
        }
      }
      let s = (x - qx) * ox + (y - qy) * oy + (z - qz) * oz;
      if (!other && hf) s = (y - hf.sample(x, z)) * ny;
      else if (!other && this.w.cw.nearest(x, y, z, 0.3) !== -1) s = this.w.cw.q[0];
      this.push(x - ox * s * 0.5, y - oy * s * 0.5, z - oz * s * 0.5, nx, ny, nz, s, 4000 + (id & 7) * 4 + k);
    }
  }
  prepare(bodies, h) {
    const S = this.S,
      C = this.C,
      CI = this.CI,
      cache = this.cacheA,
      hz = Math.min(this.w.contactHz, 0.25 / h);
    const lim = this.w.maxMassRatio;
    for (let i = 0, nb = bodies.length; i < nb; i++) S[(i + 1) * SS + 19] = S[(i + 1) * SS + 20] = 0;
    for (let i = 0; i < this.nc; i++) {
      const a = CI[i * 5],
        b = CI[i * 5 + 1],
        c = i * CS;
      if (S[a + 6] === 0) {
        S[b + 19] = 1;
        continue;
      }
      const ratio = bodies[a / SS - 1].mass / bodies[b / SS - 1].mass;
      if (ratio > lim && (C[c + 1] < -0.3 || S[b + 19] > 0)) {
        const f = lim / ratio;
        if (S[b + 20] === 0 && f < 1) {
          S[b + 20] = 1;
          for (let k = 6; k < 13; k++) S[b + k] *= f;
        }
      }
    }
    let gEnd = 0,
      gN = 1;
    for (let i = 0; i < this.nc; i++) {
      const c = i * CS,
        a = CI[i * 5],
        b = CI[i * 5 + 1];
      if (i >= gEnd) {
        gEnd = i + 1;
        while (gEnd < this.nc && CI[gEnd * 5 + 2] === CI[i * 5 + 2] && CI[gEnd * 5 + 1] === b) gEnd++;
        gN = Math.min(4, gEnd - i);
      }
      const A = a ? bodies[a / SS - 1] : null,
        B = bodies[b / SS - 1];
      const nx = C[c],
        ny = C[c + 1],
        nz = C[c + 2];
      const ax = C[c + 3],
        ay = C[c + 4],
        az = C[c + 5],
        bx = C[c + 6],
        by = C[c + 7],
        bz = C[c + 8];
      mulI(S, a, ay * nz - az * ny, az * nx - ax * nz, ax * ny - ay * nx, C, c + C_IA);
      mulI(S, b, by * nz - bz * ny, bz * nx - bx * nz, bx * ny - by * nx, C, c + C_IB);
      const k = effK(S, a, ax, ay, az, nx, ny, nz) + effK(S, b, bx, by, bz, nx, ny, nz);
      C[c + C_MT] = 1 / k;
      const ks = k + 0.8 * (gN - 1) * (S[a + 6] + S[b + 6]);
      C[c + C_MN] = 1 / ks;
      let tx, ty, tz;
      if (Math.abs(nx) < 0.9) {
        const l = Math.sqrt(ny * ny + nz * nz);
        tx = 0;
        ty = nz / l;
        tz = -ny / l;
      } else {
        const l = Math.sqrt(nx * nx + nz * nz);
        tx = -nz / l;
        ty = 0;
        tz = nx / l;
      }
      C[c + 15] = tx;
      C[c + 16] = ty;
      C[c + 17] = tz;
      const ux = ny * tz - nz * ty,
        uy = nz * tx - nx * tz,
        uz = nx * ty - ny * tx;
      C[c + 18] = ux;
      C[c + 19] = uy;
      C[c + 20] = uz;
      C[c + C_M1] = 1 / (effK(S, a, ax, ay, az, tx, ty, tz) + effK(S, b, bx, by, bz, tx, ty, tz));
      C[c + C_M2] = 1 / (effK(S, a, ax, ay, az, ux, uy, uz) + effK(S, b, bx, by, bz, ux, uy, uz));
      C[c + C_RV] = relV(S, C, c, a, b, nx, ny, nz);
      const isStatic = S[a + 6] === 0 || S[b + 6] === 0;
      const soft = Math.max(A ? A.soft : 0, B.soft);
      let f = isStatic ? Math.min(2 * hz, 0.4 / h) : hz,
        zeta = 8;
      C[c + C_MAXB] = 3;
      if (soft > 0) {
        const msq = Math.max(A ? A.maxSquash : 0, B.maxSquash);
        f = Math.max(1.5, 10 * Math.pow(0.2, soft)) * Math.sqrt((ks / k) * 1.5);
        zeta = 0.6;
        C[c + C_MAXB] = 4;
        C[c + C_E] = 0;
        CI[i * 5 + 4] = 1;
        C[c + 22] = msq;
      }
      const om = 2 * Math.PI * f,
        a1 = 2 * zeta + h * om,
        a2 = h * om * a1,
        a3 = 1 / (1 + a2);
      C[c + C_BR] = om / a1;
      C[c + C_MS] = a2 * a3;
      C[c + C_IS] = a3;
      C[c + C_JMAX] = 0;
      const slot = cache.find(CI[i * 5 + 2], CI[i * 5 + 3]);
      if (cache.k1[slot] !== -1) {
        const V = cache.v,
          q = slot * 7;
        C[c + C_JN] = V[q];
        C[c + C_J1] = V[q + 1] * tx + V[q + 2] * ty + V[q + 3] * tz;
        C[c + C_J2] = V[q + 1] * ux + V[q + 2] * uy + V[q + 3] * uz;
        CI[i * 5 + 4] |= 2;
      } else C[c + C_JN] = C[c + C_J1] = C[c + C_J2] = 0;
    }
  }
  warmStart() {
    const S = this.S,
      C = this.C,
      CI = this.CI;
    for (let i = 0; i < this.nc; i++) {
      const c = i * CS,
        jn = C[c + C_JN];
      if (jn === 0) continue;
      const a = CI[i * 5],
        b = CI[i * 5 + 1],
        j1 = C[c + C_J1],
        j2 = C[c + C_J2];
      const x = C[c] * jn + C[c + 15] * j1 + C[c + 18] * j2,
        y = C[c + 1] * jn + C[c + 16] * j1 + C[c + 19] * j2,
        z = C[c + 2] * jn + C[c + 17] * j1 + C[c + 20] * j2;
      applyImp(S, a, C[c + 3], C[c + 4], C[c + 5], -x, -y, -z);
      applyImp(S, b, C[c + 6], C[c + 7], C[c + 8], x, y, z);
    }
  }
  solve(h, useBias) {
    const S = this.S,
      C = this.C,
      CI = this.CI,
      ih = 1 / h;
    for (let i = 0; i < this.nc; i++) {
      const c = i * CS,
        a = CI[i * 5],
        b = CI[i * 5 + 1];
      const nx = C[c],
        ny = C[c + 1],
        nz = C[c + 2];
      const ax = C[c + 3],
        ay = C[c + 4],
        az = C[c + 5],
        bx = C[c + 6],
        by = C[c + 7],
        bz = C[c + 8];
      const o1 = C[c + C_J1],
        o2 = C[c + C_J2],
        mu = C[c + C_MU] * C[c + C_JN];
      if (mu !== 0 || o1 !== 0 || o2 !== 0) {
        let j1 = o1 - C[c + C_M1] * relV(S, C, c, a, b, C[c + 15], C[c + 16], C[c + 17]);
        let j2 = o2 - C[c + C_M2] * relV(S, C, c, a, b, C[c + 18], C[c + 19], C[c + 20]);
        const l2 = j1 * j1 + j2 * j2;
        if (l2 > mu * mu) {
          const k = mu / Math.sqrt(l2);
          j1 *= k;
          j2 *= k;
        }
        C[c + C_J1] = j1;
        C[c + C_J2] = j2;
        const d1 = j1 - o1,
          d2 = j2 - o2;
        const x = C[c + 15] * d1 + C[c + 18] * d2,
          y = C[c + 16] * d1 + C[c + 19] * d2,
          z = C[c + 17] * d1 + C[c + 20] * d2;
        applyImp(S, a, ax, ay, az, -x, -y, -z);
        applyImp(S, b, bx, by, bz, x, y, z);
      }
      const qa = S[a + 16],
        qb = S[a + 17],
        qc = S[a + 18],
        ra = S[b + 16],
        rb = S[b + 17],
        rc = S[b + 18];
      const dx = S[b + 13] + rb * bz - rc * by - S[a + 13] - (qb * az - qc * ay);
      const dy = S[b + 14] + rc * bx - ra * bz - S[a + 14] - (qc * ax - qa * az);
      const dz = S[b + 15] + ra * by - rb * bx - S[a + 15] - (qa * ay - qb * ax);
      const s = C[c + C_S] + dx * nx + dy * ny + dz * nz;
      const vn = relV(S, C, c, a, b, nx, ny, nz);
      let ms = 1,
        is = 0,
        bias = 0;
      const flag = CI[i * 5 + 4];
      if (s > 0) bias = s * ih;
      else if (flag & 1) {
        const lim = C[c + 22];
        if (s < -lim) {
          if (useBias) bias = 0.2 * (s + lim) * ih;
        } else {
          bias = C[c + C_BR] * s;
          ms = C[c + C_MS];
          is = C[c + C_IS];
        }
      } else if (useBias) {
        bias = C[c + C_BR] * s;
        ms = C[c + C_MS];
        is = C[c + C_IS];
      }
      if (bias < -C[c + C_MAXB]) bias = -C[c + C_MAXB];
      const old = C[c + C_JN];
      let jn = old - C[c + C_MN] * ms * (vn + bias) - is * old;
      if (jn < 0) jn = 0;
      C[c + C_JN] = jn;
      if (jn > C[c + C_JMAX]) C[c + C_JMAX] = jn;
      const d = jn - old;
      if (d !== 0) {
        const ma = S[a + 6] * d,
          mb = S[b + 6] * d;
        S[a] -= nx * ma;
        S[a + 1] -= ny * ma;
        S[a + 2] -= nz * ma;
        S[a + 3] -= C[c + 9] * d;
        S[a + 4] -= C[c + 10] * d;
        S[a + 5] -= C[c + 11] * d;
        S[b] += nx * mb;
        S[b + 1] += ny * mb;
        S[b + 2] += nz * mb;
        S[b + 3] += C[c + 9] * d;
        S[b + 4] += C[c + 10] * d;
        S[b + 5] += C[c + 11] * d;
      }
    }
  }
  restitution() {
    const S = this.S,
      C = this.C,
      CI = this.CI,
      th = this.w.bounceSpeed;
    for (let q = 0; q < 2 * this.nc; q++) {
      const i = q < this.nc ? q : q - this.nc;
      const c = i * CS,
        e = C[c + C_E],
        rv = C[c + C_RV];
      if (e <= 0 || rv > -th || C[c + C_JMAX] === 0) continue;
      const a = CI[i * 5],
        b = CI[i * 5 + 1];
      const vn = relV(S, C, c, a, b, C[c], C[c + 1], C[c + 2]);
      const old = C[c + C_JN];
      let jn = old - (C[c + C_MT] === C[c + C_MN] ? C[c + C_MT] : 0.5 * C[c + C_MT]) * (vn + e * rv);
      if (jn < 0) jn = 0;
      C[c + C_JN] = jn;
      if (jn > C[c + C_JMAX]) C[c + C_JMAX] = jn;
      push2(S, C, c, a, b, C_N, jn - old);
    }
  }
  finish(bodies, dt, nsub) {
    const S = this.S,
      C = this.C,
      CI = this.CI,
      cache = this.cacheB,
      w = this.w;
    cache.clear();
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      b.touching = false;
      b.cAcc.fill(0);
    }
    let i = 0;
    while (i < this.nc) {
      const a = CI[i * 5],
        b = CI[i * 5 + 1];
      const A = a ? bodies[a / SS - 1] : null,
        B = bodies[b / SS - 1];
      let imp = 0,
        fastest = 0,
        best = -1,
        bestJ = 0,
        hadOld = false;
      for (; i < this.nc && CI[i * 5] === a && CI[i * 5 + 1] === b; i++) {
        const c = i * CS,
          jn = C[c + C_JN],
          jm = C[c + C_JMAX];
        if (CI[i * 5 + 4] & 2) hadOld = true;
        if (jm > 0 && cache.n < HSIZE / 2) {
          const k1 = CI[i * 5 + 2],
            k2 = CI[i * 5 + 3],
            slot = cache.find(k1, k2),
            V = cache.v,
            q = slot * 7;
          if (cache.k1[slot] === -1) {
            cache.k1[slot] = k1;
            cache.k2[slot] = k2;
            cache.used[cache.n++] = slot;
          }
          V[q] = jn;
          for (let k = 0; k < 3; k++) V[q + 1 + k] = C[c + 15 + k] * C[c + C_J1] + C[c + 18 + k] * C[c + C_J2];
        }
        if (jm <= 0) continue;
        imp += jm;
        if (C[c + C_RV] < fastest) fastest = C[c + C_RV];
        if (jm > bestJ) {
          bestJ = jm;
          best = c;
        }
        const wt = jm + 1e-9;
        for (let k = 0; k < 3; k++) {
          B.cAcc[k] += C[c + k] * wt;
          if (A) A.cAcc[k] -= C[c + k] * wt;
        }
        B.cAcc[3] += wt;
        B.touching = true;
        if (A) {
          A.cAcc[3] += wt;
          A.touching = true;
        }
        const depth = -C[c + C_S];
        if (depth > B.cAcc[4]) B.cAcc[4] = depth;
        if (A && depth > A.cAcc[4]) A.cAcc[4] = depth;
      }
      if (best >= 0 && w.onImpact && -fastest > w.impactSpeed && (!hadOld || -fastest > 3 * w.impactSpeed)) {
        if (B.invMass) this.event(0, B.id, A ? A.id : -1, C[best + C_PX], C[best + C_PX + 1], C[best + C_PX + 2], imp);
      }
    }
    this.cacheB = this.cacheA;
    this.cacheA = cache;
    const vmax = w.maxSpeed,
      wmax = w.maxAngSpeed,
      maxImp = w.g * 20;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i],
        o = (i + 1) * SS;
      if (b.isStatic) continue;
      let vx = S[o],
        vy = S[o + 1],
        vz = S[o + 2],
        wx = S[o + 3],
        wy = S[o + 4],
        wz = S[o + 5];
      const chk = vx + vy + vz + wx + wy + wz + S[o + 13] + S[o + 14] + S[o + 15];
      if (!Number.isFinite(chk)) {
        b.vel[0] = b.vel[1] = b.vel[2] = 0;
        b.angVel[0] = b.angVel[1] = b.angVel[2] = 0;
        w.recovered++;
        continue;
      }
      if (b.invMass) {
        let sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
        if (sp > vmax) {
          vx *= vmax / sp;
          vy *= vmax / sp;
          vz *= vmax / sp;
        }
        sp = Math.sqrt(wx * wx + wy * wy + wz * wz);
        if (b.touching && b.rollDamp > 0) {
          const k = Math.exp(-b.rollDamp * dt);
          wx *= k;
          wy *= k;
          wz *= k;
        }
        if (sp > wmax) {
          wx *= wmax / sp;
          wy *= wmax / sp;
          wz *= wmax / sp;
        }
        b.vel[0] = vx;
        b.vel[1] = vy;
        b.vel[2] = vz;
        b.angVel[0] = wx;
        b.angVel[1] = wy;
        b.angVel[2] = wz;
        const ca = b.cAcc;
        if (ca[3] > 0) {
          const l = Math.sqrt(ca[0] * ca[0] + ca[1] * ca[1] + ca[2] * ca[2]);
          if (l > 1e-12) {
            b.contact[0] = ca[0] / l;
            b.contact[1] = ca[1] / l;
            b.contact[2] = ca[2] / l;
          }
        }
        let target = 0;
        if (b.soft > 0 && ca[3] > 0) {
          const load = ca[3] / ((dt / nsub) * b.mass) / maxImp;
          target = Math.min(1, Math.max(ca[4] / b.maxSquash, 0.5 * load));
        }
        b.squash += (target - b.squash) * (1 - Math.exp(-dt * (target > b.squash ? 40 : 12)));
        if (b.squash < 1e-4) b.squash = 0;
      }
      b.c[0] += S[o + 13];
      b.c[1] += S[o + 14];
      b.c[2] += S[o + 15];
      const rx = S[o + 16],
        ry = S[o + 17],
        rz = S[o + 18],
        ang = Math.sqrt(rx * rx + ry * ry + rz * rz);
      if (ang > 1e-12) {
        const q = b.quat,
          sn = Math.sin(ang / 2) / ang,
          x = rx * sn,
          y = ry * sn,
          z = rz * sn,
          wq = Math.cos(ang / 2);
        const X = q[0],
          Y = q[1],
          Z = q[2],
          W = q[3];
        q[0] = wq * X + x * W + y * Z - z * Y;
        q[1] = wq * Y - x * Z + y * W + z * X;
        q[2] = wq * Z + x * Y - y * X + z * W;
        q[3] = wq * W - x * X - y * Y - z * Z;
        normQuat(q);
      }
      b.push();
    }
  }
}
