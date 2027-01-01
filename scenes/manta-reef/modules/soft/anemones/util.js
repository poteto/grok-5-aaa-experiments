import { heightPatch } from '../core/place.js';
import { qFromTo, qMul, qRot, qAxisAngle, qConj, frameFromTangent } from '../core/skeleton.js';
import { SWELL_DIR } from '../core/surge.js';
import { MOTION_CLASSES, CLASS_INDEX, CLASS_NAMES } from '../core/motion.js';

export const TAU = Math.PI * 2;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const rotAxis = (v, k, a) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(k, v) * (1 - c),
    kx = cross(k, v);
  return [v[0] * c + kx[0] * s + k[0] * d, v[1] * c + kx[1] * s + k[1] * d, v[2] * c + kx[2] * s + k[2] * d];
};

export const ANEMONE_CLASSES = {
  anemBulb: {
    l: 0.065,
    D: 0.01,
    EI: 1.2e-5,
    cd: 1.2,
    tau: 0.06,
    maxBend: 0.85,
    sway: { amp: 0.9, quick: 0.5, even: 0.8, eddy: 0.8 },
  },
  anemCarpet: { l: 0.015, D: 0.003, EI: 1.2e-7, cd: 1.2, tau: 0.04, maxBend: 0.35 },
  anemColumn: { l: 0.15, D: 0.12, EI: 1.2e-2, cd: 1.6, tau: 0.03, maxBend: 0.03 },
  anemTentacleL: {
    l: 0.11,
    D: 0.009,
    EI: 2.0e-5,
    cd: 1.2,
    tau: 0.05,
    maxBend: 1.05,
    sway: { amp: 1.2, quick: 0.5, even: 1.0, eddy: 1.0 },
  },
  anemColumnL: { l: 0.2, D: 0.3, EI: 2.2e-1, cd: 1.6, tau: 0.03, maxBend: 0.03 },
};
export function ensureClasses() {
  for (const [name, def] of Object.entries(ANEMONE_CLASSES)) {
    if (CLASS_INDEX[name] !== undefined) continue;
    MOTION_CLASSES[name] = { ...def };
    CLASS_INDEX[name] = CLASS_NAMES.length;
    CLASS_NAMES.push(name);
  }
}

export function makeFrame(place, x, z, tilt, yaw, maxTilt = 0.6, lean = null) {
  const y = place.heightAt(x, z);
  let n = [0, 0, 0];
  for (const [dx, dz] of [
    [0, 0],
    [0.08, 0],
    [-0.08, 0],
    [0, 0.08],
    [0, -0.08],
  ])
    n = add(n, place.normalAt(x + dx, z + dz, 0.12));
  n = norm(n);
  let up = norm(mix3([0, 1, 0], n, tilt));
  if (lean) up = norm(add(up, lean));
  const ang = Math.acos(clamp(up[1], -1, 1));
  if (ang > maxTilt) {
    const h = norm([up[0], 0, up[2]]);
    up = [h[0] * Math.sin(maxTilt), Math.cos(maxTilt), h[2] * Math.sin(maxTilt)];
  }
  const rot = qMul(qFromTo([0, 1, 0], up), qAxisAngle([0, 1, 0], yaw));
  const inv = qConj(rot);
  const pos = [x, y, z];
  const toWorld = (p) => add(qRot(rot, p), pos);
  const toLocal = (p) => qRot(inv, sub(p, pos));
  const dirLocal = (d) => qRot(inv, d);
  const patch = heightPatch(place, pos[0], pos[2], 0.6);
  const groundY = (lx, lz) => {
    let ly = 0;
    for (let i = 0; i < 6; i++) {
      const w = toWorld([lx, ly, lz]);
      const h = patch(w[0], w[2]);
      const dl = (h - w[1]) / Math.max(up[1], 0.3);
      ly += dl;
      if (Math.abs(dl) < 2e-4) break;
    }
    return ly;
  };
  const surgeLocal = norm(dirLocal([SWELL_DIR[0], 0, SWELL_DIR[1]]));
  return { pos, rot, up, n, toWorld, toLocal, dirLocal, groundY, surgeLocal };
}

export function frameAt(pos, upIn, yaw, maxTilt, heightAt) {
  let up = norm(upIn);
  const ang = Math.acos(clamp(up[1], -1, 1));
  if (ang > maxTilt) {
    const h = norm([up[0], 0, up[2]]);
    up = [h[0] * Math.sin(maxTilt), Math.cos(maxTilt), h[2] * Math.sin(maxTilt)];
  }
  const rot = qMul(qFromTo([0, 1, 0], up), qAxisAngle([0, 1, 0], yaw));
  const inv = qConj(rot);
  const X = qRot(rot, [1, 0, 0]),
    Y = qRot(rot, [0, 1, 0]),
    Z = qRot(rot, [0, 0, 1]);
  const toWorld = (p) => [
    pos[0] + X[0] * p[0] + Y[0] * p[1] + Z[0] * p[2],
    pos[1] + X[1] * p[0] + Y[1] * p[1] + Z[1] * p[2],
    pos[2] + X[2] * p[0] + Y[2] * p[1] + Z[2] * p[2],
  ];
  const toLocal = (p) => qRot(inv, sub(p, pos));
  const dirLocal = (d) => qRot(inv, d);
  const groundY = (lx, lz) => {
    let ly = 0;
    for (let i = 0; i < 6; i++) {
      const wx = pos[0] + X[0] * lx + Y[0] * ly + Z[0] * lz,
        wy = pos[1] + X[1] * lx + Y[1] * ly + Z[1] * lz,
        wz = pos[2] + X[2] * lx + Y[2] * ly + Z[2] * lz;
      const d = clamp((heightAt(wx, wz) - wy) / Math.max(up[1], 0.5), -0.5, 0.5);
      ly = clamp(ly + d * (i < 2 ? 1 : 0.7), -1.5, 1.5);
      if (Math.abs(d) < 5e-4) break;
    }
    return ly;
  };
  const surgeLocal = norm(dirLocal([SWELL_DIR[0], 0, SWELL_DIR[1]]));
  return { pos: pos.slice(), rot, up, n: up, toWorld, toLocal, dirLocal, groundY, surgeLocal };
}

export function gridMesh(rows, cols, fn, flip = false) {
  const verts = [],
    idx = [];
  for (let i = 0; i < rows; i++)
    for (let j = 0; j <= cols; j++) {
      const th = (j / cols) * TAU;
      const v = fn(i, j % cols, th);
      v.uv = v.uv || [j / cols, i / (rows - 1)];
      v.n = [0, 0, 0];
      verts.push(v);
    }
  const W = cols + 1;
  for (let i = 0; i < rows - 1; i++)
    for (let j = 0; j < cols; j++) {
      const a = i * W + j,
        b = a + 1,
        c = a + W,
        d = c + 1;
      if (flip) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  gridNormals(verts, idx, rows, cols);
  return { verts, idx };
}
export function gridNormals(verts, idx, rows, cols) {
  for (let t = 0; t < idx.length; t += 3) {
    const va = verts[idx[t]],
      vb = verts[idx[t + 1]],
      vc = verts[idx[t + 2]];
    const a = va.p,
      b = vb.p,
      c = vc.p;
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    va.n[0] += nx;
    va.n[1] += ny;
    va.n[2] += nz;
    vb.n[0] += nx;
    vb.n[1] += ny;
    vb.n[2] += nz;
    vc.n[0] += nx;
    vc.n[1] += ny;
    vc.n[2] += nz;
  }
  const W = cols + 1;
  for (let i = 0; i < rows; i++) {
    const a = verts[i * W].n,
      b = verts[i * W + cols].n;
    for (let k = 0; k < 3; k++) a[k] = b[k] = a[k] + b[k];
    let spread = 0;
    const p0 = verts[i * W].p;
    for (let j = 1; j < cols; j++) {
      const p = verts[i * W + j].p;
      spread = Math.max(spread, Math.abs(p[0] - p0[0]) + Math.abs(p[1] - p0[1]) + Math.abs(p[2] - p0[2]));
    }
    if (spread < 1e-6) {
      const s = [0, 0, 0];
      for (let j = 0; j < cols; j++) for (let k = 0; k < 3; k++) s[k] += verts[i * W + j].n[k];
      for (let j = 0; j <= cols; j++) verts[i * W + j].n = s.slice();
    }
  }
  for (const v of verts) {
    const n = v.n,
      l = Math.hypot(n[0], n[1], n[2]) || 1;
    n[0] /= l;
    n[1] /= l;
    n[2] /= l;
  }
}

export class DensityGrid {
  constructor(min, max, cell) {
    this.min = min;
    this.cell = cell;
    this.n = [0, 1, 2].map((k) => Math.max(2, Math.ceil((max[k] - min[k]) / cell) + 1));
    this.d = new Float32Array(this.n[0] * this.n[1] * this.n[2]);
  }
  idx(i, j, k) {
    return (k * this.n[1] + j) * this.n[0] + i;
  }
  splat(px, py, pz, w) {
    const n0 = this.n[0],
      n1 = this.n[1],
      n2 = this.n[2],
      inv = 1 / this.cell;
    const fx = (px - this.min[0]) * inv,
      fy = (py - this.min[1]) * inv,
      fz = (pz - this.min[2]) * inv;
    const i0 = Math.floor(fx),
      j0 = Math.floor(fy),
      k0 = Math.floor(fz);
    const tx = fx - i0,
      ty = fy - j0,
      tz = fz - k0;
    for (let dz = 0; dz < 2; dz++) {
      const k = k0 + dz;
      if (k < 0 || k >= n2) continue;
      const wz = dz ? tz : 1 - tz;
      for (let dy = 0; dy < 2; dy++) {
        const j = j0 + dy;
        if (j < 0 || j >= n1) continue;
        const wyz = wz * (dy ? ty : 1 - ty) * w;
        const o = (k * n1 + j) * n0;
        for (let dx = 0; dx < 2; dx++) {
          const i = i0 + dx;
          if (i < 0 || i >= n0) continue;
          this.d[o + i] += wyz * (dx ? tx : 1 - tx);
        }
      }
    }
  }
  segment(a, b, r, k = 1) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const steps = Math.max(1, Math.ceil(L / (this.cell * 0.7)));
    const w = (2 * r * L * k) / this.cell ** 3 / steps;
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      this.splat(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, w);
    }
  }
  sample(px, py, pz) {
    const inv = 1 / this.cell;
    const fx = (px - this.min[0]) * inv,
      fy = (py - this.min[1]) * inv,
      fz = (pz - this.min[2]) * inv;
    const i0 = Math.floor(fx),
      j0 = Math.floor(fy),
      k0 = Math.floor(fz);
    const n0 = this.n[0],
      n1 = this.n[1];
    if (i0 < 0 || j0 < 0 || k0 < 0 || i0 >= n0 - 1 || j0 >= n1 - 1 || k0 >= this.n[2] - 1) return 0;
    const tx = fx - i0,
      ty = fy - j0,
      tz = fz - k0;
    const d = this.d,
      n01 = n0 * n1;
    const o = k0 * n01 + j0 * n0 + i0;
    const c00 = d[o] + (d[o + 1] - d[o]) * tx,
      c10 = d[o + n0] + (d[o + n0 + 1] - d[o + n0]) * tx;
    const c01 = d[o + n01] + (d[o + n01 + 1] - d[o + n01]) * tx,
      c11 = d[o + n01 + n0] + (d[o + n01 + n0 + 1] - d[o + n01 + n0]) * tx;
    const c0 = c00 + (c10 - c00) * ty,
      c1 = c01 + (c11 - c01) * ty;
    return c0 + (c1 - c0) * tz;
  }
  visibility(p, dirs, maxDist, floorY = -1e9) {
    let vis = 0,
      wsum = 0;
    const step = this.cell * 0.8;
    const steps = Math.ceil(maxDist / step);
    for (let di = 0; di < dirs.length; di++) {
      const d = dirs[di];
      let tau = 0;
      const sx = d[0] * step,
        sy = d[1] * step,
        sz = d[2] * step;
      let qx = p[0],
        qy = p[1],
        qz = p[2];
      for (let s = 1; s <= steps; s++) {
        qx += sx;
        qy += sy;
        qz += sz;
        if (qy < floorY) {
          tau += 3;
          break;
        }
        tau += this.sample(qx, qy, qz) * step;
        if (tau > 5) break;
      }
      vis += Math.exp(-tau) * d[3];
      wsum += d[3];
    }
    return vis / wsum;
  }
  visibilityFast(p, dirs, maxDist, floorY = -1e9) {
    const n0 = this.n[0],
      n1 = this.n[1],
      n2 = this.n[2],
      n01 = n0 * n1,
      D = this.d,
      inv = 1 / this.cell;
    const fx = (p[0] - this.min[0]) * inv + 0.5,
      fy = (p[1] - this.min[1]) * inv + 0.5,
      fz = (p[2] - this.min[2]) * inv + 0.5;
    const fl = (floorY - this.min[1]) * inv + 0.5,
      maxC = maxDist * inv;
    let vis = 0,
      wsum = 0;
    for (let di = 0; di < dirs.length; di++) {
      const d = dirs[di];
      let tau = 0,
        t = 0,
        st = 0.8;
      while (t < maxC) {
        t += st;
        const y = fy + d[1] * t;
        if (y < fl) {
          tau += 3;
          break;
        }
        const x = fx + d[0] * t,
          z = fz + d[2] * t;
        if (x < 0 || y < 0 || z < 0 || x >= n0 || y >= n1 || z >= n2) break;
        tau += D[(z | 0) * n01 + (y | 0) * n0 + (x | 0)] * st * this.cell;
        if (tau > 5) break;
        st *= 1.15;
      }
      vis += Math.exp(-tau) * d[3];
      wsum += d[3];
    }
    return vis / wsum;
  }
}

export function aoDirs(n = 14) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 1.25;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * 2.39996;
    out.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.35 + Math.max(y, 0)]);
  }
  return out;
}

export function integrateCurve(base, dir0, L, sList, bendFn) {
  const pts = [base.slice()];
  let tl = Math.hypot(dir0[0], dir0[1], dir0[2]) || 1;
  const T = [dir0[0] / tl, dir0[1] / tl, dir0[2] / tl];
  const w = [0, 0, 0];
  let px = base[0],
    py = base[1],
    pz = base[2],
    sPrev = 0;
  const sub_ = 3;
  for (let i = 1; i < sList.length; i++) {
    const s1 = sList[i];
    const ds = (s1 - sPrev) / sub_;
    for (let k = 0; k < sub_; k++) {
      const sm = sPrev + ds * (k + 0.5);
      bendFn(sm, T, w);
      const wl = Math.hypot(w[0], w[1], w[2]);
      const a = wl * ds;
      if (a > 1e-9) {
        const kx = w[0] / wl,
          ky = w[1] / wl,
          kz = w[2] / wl;
        const c = Math.cos(a),
          sn = Math.sin(a),
          kd = (kx * T[0] + ky * T[1] + kz * T[2]) * (1 - c);
        const cx = ky * T[2] - kz * T[1],
          cy = kz * T[0] - kx * T[2],
          cz = kx * T[1] - ky * T[0];
        const nx = T[0] * c + cx * sn + kx * kd,
          ny = T[1] * c + cy * sn + ky * kd,
          nz = T[2] * c + cz * sn + kz * kd;
        tl = Math.hypot(nx, ny, nz) || 1;
        T[0] = nx / tl;
        T[1] = ny / tl;
        T[2] = nz / tl;
      }
      px += T[0] * L * ds;
      py += T[1] * L * ds;
      pz += T[2] * L * ds;
    }
    pts.push([px, py, pz]);
    sPrev = s1;
  }
  return pts;
}

export class ColumnRig {
  constructor(kit, pts, params) {
    this.kit = kit;
    this.pts = pts;
    this.params = params;
    this.copies = [];
    this.groupNodes = 0;
    this.open = false;
    this.limit = 1500;
  }
  _copy() {
    const kit = this.kit;
    if (this.open) kit.endGroup();
    kit.beginGroup();
    this.open = true;
    const ch = kit.chain(-1, this.pts, { params: this.params, perPoint: (i) => ({ radius: 0.01, ao: 1 }) });
    this.copies.push(ch.ids);
    this.cur = ch.ids;
    this.groupNodes = ch.ids.length;
    return ch.ids;
  }
  get main() {
    return this.copies[0] || this._copy();
  }
  reserve(n) {
    if (!this.open || this.groupNodes + n > this.limit) this._copy();
    this.groupNodes += n;
    return this.cur;
  }
  close() {
    if (this.open) this.kit.endGroup();
    this.open = false;
  }
  bind(y) {
    const ids = this.main,
      pts = this.pts;
    if (y <= pts[0][1]) return { node: ids[0], node2: ids[0], w: 0 };
    for (let i = 0; i < pts.length - 1; i++) {
      if (y <= pts[i + 1][1]) {
        const w = (y - pts[i][1]) / (pts[i + 1][1] - pts[i][1]);
        return { node: ids[i], node2: ids[i + 1], w };
      }
    }
    const l = ids[ids.length - 1];
    return { node: l, node2: l, w: 0 };
  }
}

export function emitTentacle(kit, t) {
  const n = t.pts.length;
  const side = t.side || [1, 0, 0];
  const ch = kit.chain(t.parent, t.pts, {
    keepBase: true,
    side,
    params: {
      cls: t.cls,
      gain: t.gain,
      delay: t.delay,
      autoAxis: t.autoAxis,
      autoFreq: t.autoFreq,
      autoPhase: t.autoPhase,
      pulseFreq: t.pulseFreq || 0,
      pulsePhase: t.pulsePhase || 0,
      extra: t.extra || 0,
      ao: 1,
      repulse: 0,
    },
  });
  const sc = kit.cur.scale;
  for (let i = 0; i < n; i++) {
    const nd = kit.skel.nodes[ch.ids[i]];
    nd.radius = t.rad[i] * sc;
    nd.ao = t.ao[i];
    nd.repulse = t.repulse ? t.repulse[i] : 0;
    nd.autoAmp = i === 0 ? 0 : t.autoAmp * (t.autoProf ? t.autoProf[i] : 1);
    nd.pulseAmp = i === 0 ? 0 : (t.pulseAmp || 0) * (t.pulseProf ? t.pulseProf[i] : 1);
    if (t.along) nd.v = t.along[i];
    if (t.lag) nd.autoPhase = t.autoPhase + t.lag * nd.v;
  }
  const b = kit.skel.nodes[ch.ids[0]];
  b.ds = 0;
  b.gain = 0;
  b.autoAmp = 0;
  b.pulseAmp = 0;
  kit.strand(ch.ids, t.mat, {
    seed: t.seed,
    colorVar: t.colorVar,
    lodBias: t.lodBias,
    minPx: t.minPx,
    cap: t.cap ?? 1,
    shadowAlways: t.shadowAlways,
    noShadow: t.noShadow,
  });
  return ch.ids;
}

export { frameFromTangent, qRot, qMul, qFromTo, qAxisAngle };
