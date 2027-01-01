import { G, clamp, cloneState } from './util.js';

const PRESSED = 128;
const ZMAX = 0.93,
  OFFS = [0, 0, 1, 0, -1, 0, 0, 1, 0, -1];

export const bulbDepth = (m, r) => (m.bulb > 0 ? m.bulb * (r > 0 ? r : 0.03) : 0);
export function yieldPressure(m, zp, gain = 1, Lb = 0) {
  if (!Lb && m.bulb > 0) Lb = bulbDepth(m, 0);
  if (Lb > 0) {
    const q = clamp(zp / m.layer, 0, ZMAX),
      q6 = q ** 6;
    return (m.strength * gain * Math.pow(0.05 + Math.max(zp, 0) / Lb, m.hardening)) / (1 - q6);
  }
  const u = clamp(zp / m.layer, 0, ZMAX);
  return m.strength * gain * Math.pow(1 - u, -m.hardening) * (1 + m.depthGain * zp);
}

export function sinkFor(m, p, gain = 1, r = 0) {
  const Lb = bulbDepth(m, r);
  if (p <= yieldPressure(m, 0, gain, Lb)) return 0;
  let lo = 0,
    hi = ZMAX * m.layer;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (yieldPressure(m, mid, gain, Lb) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
export const densityAt = (m, zp) => m.density / (1 - clamp(zp / m.layer, 0, ZMAX));

export function ploughPressure(m, d, v, gain = 1) {
  if (m.bulb > 0) return m.lateral * yieldPressure(m, d, gain) + m.drag * m.density * v * v;
  return (
    m.lateral * m.strength * gain * (1 + m.depthGain * d) * (1 + 0.5 * m.hardening * Math.min(d / m.layer, 1)) +
    m.drag * m.density * v * v
  );
}

export class Ground {
  constructor(world, o = {}) {
    this.world = world;
    this.o = o;
    this.name = 'ground';
    this.height = o.height || (() => 0);
    this.regions = o.regions || [];
    const mats = world.materials;
    this.base = mats.get(o.material || 'earth');
    for (const r of this.regions) r.mat = mats.get(r.material || this.base);
    this.switchable = [];
    const b = o.bounds || [0, 0, 0, 0];
    this.cell = o.cell || 0.01;
    this.x0 = b[0];
    this.z0 = b[1];
    this.nx = Math.max(0, Math.ceil((b[2] - b[0]) / this.cell - 1e-9));
    this.nz = Math.max(0, Math.ceil((b[3] - b[1]) / this.cell - 1e-9));
    const n = this.nx * this.nz;
    this.zp = new Float32Array(n);
    this.loose = new Float32Array(n);
    this.broken = new Uint8Array(n);
    this.wear = new Float32Array(n);
    this.dirty = null;
    this.spawned = 0;
    this.onStamp = null;
    this.external = o.external || null;
    this.pressBit = 0;
    this._s = { h0: 0, zp: 0, loose: 0, top: 0, mat: null, gain: 1, crustBroken: false, nx: 0, ny: 1, nz: 0 };
  }
  matAt(x, z, s) {
    let m = this.base,
      g = 1;
    if (this.o.materialAt) m = this.world.materials.get(this.o.materialAt(x, z));
    const R = this.regions;
    for (let i = 0; i < R.length; i++) {
      const r = R[i],
        d = Math.hypot(x - r.x, z - r.z);
      if (d < r.r) {
        m = r.mat;
        g = r.firmness ?? 1;
      }
    }
    if (this.o.firmness) g *= this.o.firmness(x, z);
    s.mat = m;
    s.gain = g;
  }
  idx(x, z) {
    const i = Math.floor((x - this.x0) / this.cell),
      j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }
  sample(x, z, s = this._s, normal = false) {
    this.matAt(x, z, s);
    s.h0 = this.height(x, z);
    const k = this.idx(x, z);
    if (k >= 0) {
      s.zp = this.zp[k];
      s.loose = this.loose[k];
      s.crustBroken = (this.broken[k] & 1) !== 0;
    } else {
      s.zp = 0;
      s.loose = 0;
      s.crustBroken = false;
    }
    s.top = s.h0 - s.zp + s.loose;
    const X = this.external;
    if (X && X.surface) {
      const t = this.world.t,
        w = X.weight ? X.weight(x, z, t) : 1;
      if (w > 0) {
        const own = k >= 0 && this.broken[k] & PRESSED && X.keepHistory !== false ? s.zp : 0;
        s.top += (X.surface(x, z, t) - s.top) * w;
        s.zp = Math.max(0, s.h0 - s.top);
        s.loose = Math.max(0, s.top - s.h0);
        if (own > s.zp + 1e-5) {
          const d = own - s.zp;
          s.zp = own;
          s.loose = Math.max(0, s.loose - d);
          s.top = s.h0 - s.zp + s.loose;
        }
      }
    }
    s.nx = 0;
    s.ny = 1;
    s.nz = 0;
    if (normal && this.o.height) {
      const e = 0.05,
        ax = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e),
        az = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e),
        l = Math.hypot(ax, 1, az);
      s.nx = -ax / l;
      s.ny = 1 / l;
      s.nz = -az / l;
    }
    return s;
  }
  surface(x, z) {
    if (this.external) return this.sample(x, z).top;
    const k = this.idx(x, z),
      h = this.height(x, z);
    return k >= 0 ? h - this.zp[k] + this.loose[k] : h;
  }
  mark(i0, j0, i1, j1) {
    const d = this.dirty;
    if (!d) this.dirty = [i0, j0, i1, j1];
    else {
      if (i0 < d[0]) d[0] = i0;
      if (j0 < d[1]) d[1] = j0;
      if (i1 > d[2]) d[2] = i1;
      if (j1 > d[3]) d[3] = j1;
    }
  }
  takeDirty() {
    const d = this.dirty;
    this.dirty = null;
    return d;
  }
  stamp(x, z, yBottom, rx, rz, dx = 1, dz = 0, round = 0.3, breakCrust = true) {
    if (!this.nx) return 0;
    const c = this.cell,
      R = Math.max(rx, rz);
    const i0 = Math.max(0, Math.floor((x - R - this.x0) / c)),
      i1 = Math.min(this.nx - 1, Math.floor((x + R - this.x0) / c));
    const j0 = Math.max(0, Math.floor((z - R - this.z0) / c)),
      j1 = Math.min(this.nz - 1, Math.floor((z + R - this.z0) / c));
    if (i0 > i1 || j0 > j1) return 0;
    let vol = 0,
      any = false;
    const hc = this.height(x, z);
    this.matAt(x, z, this._s);
    const lim = ZMAX * this._s.mat.layer,
      crust = this._s.mat.crust > 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = this.x0 + (i + 0.5) * c - x,
          pz = this.z0 + (j + 0.5) * c - z;
        const u = (px * dx + pz * dz) / rx,
          v = (-px * dz + pz * dx) / rz,
          q = u * u + v * v;
        if (q > 1) continue;
        const k = j * this.nx + i,
          h0 = R < 0.06 ? hc : this.height(x + px, z + pz);
        let d = (h0 - yBottom) * (1 - round * q * q);
        if (d > lim) d = lim;
        if (this.loose[k] > 0 && h0 - this.zp[k] + this.loose[k] > yBottom) {
          this.loose[k] = Math.max(0, yBottom - (h0 - this.zp[k]));
          any = true;
        }
        if (d > this.zp[k] + 1e-5) {
          vol += (d - this.zp[k]) * c * c;
          this.zp[k] = d;
          this.broken[k] |= (crust && breakCrust ? 3 : 2) | this.pressBit;
          any = true;
        }
      }
    if (any) {
      this.mark(i0, j0, i1, j1);
      if (this.onStamp) this.onStamp(i0, j0, i1, j1);
    }
    return vol;
  }
  deposit(x, z, r, vol) {
    if (!this.nx || vol <= 0) return;
    const c = this.cell;
    r = Math.max(r, c);
    const i0 = Math.max(0, Math.floor((x - r - this.x0) / c)),
      i1 = Math.min(this.nx - 1, Math.floor((x + r - this.x0) / c));
    const j0 = Math.max(0, Math.floor((z - r - this.z0) / c)),
      j1 = Math.min(this.nz - 1, Math.floor((z + r - this.z0) / c));
    if (i0 > i1 || j0 > j1) return;
    let w = 0;
    const wt = (i, j) => {
      const q = Math.hypot(this.x0 + (i + 0.5) * c - x, this.z0 + (j + 0.5) * c - z) / r;
      return q < 1 ? 1 - q * q : 0;
    };
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) w += wt(i, j);
    if (w <= 0) {
      const k = this.idx(x, z);
      if (k >= 0) this.loose[k] += vol / (c * c);
      return;
    }
    const s = vol / (w * c * c);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.loose[j * this.nx + i] += wt(i, j) * s;
    this.mark(i0, j0, i1, j1);
    if (this.onStamp) this.onStamp(i0, j0, i1, j1);
  }
  save() {
    return {
      zp: this.zp.slice(),
      loose: this.loose.slice(),
      broken: this.broken.slice(),
      wear: this.wear.slice(),
      spawned: this.spawned,
    };
  }
  load(s) {
    this.zp.set(s.zp);
    this.loose.set(s.loose);
    this.broken.set(s.broken);
    this.wear.set(s.wear);
    this.spawned = s.spawned;
    this.dirty = [0, 0, this.nx - 1, this.nz - 1];
  }
}

const idz = (z) => z;

function hardLaw(X, x, z, t, h0, M) {
  const top = h0 - X.surface(x, z, t),
    L = X.loose ? Math.max(0, X.loose(x, z, t)) : 0,
    lk = X.loosePack ?? 0.25;
  const c0 = X.compact ? M.layer * (1 - Math.exp(-Math.max(0, X.compact(x, z, t)))) : Math.max(0, top + L);
  return (q) => {
    const p = Math.max(0, q - top);
    return p < L ? lk * p : c0 + lk * L + p - L;
  };
}

export class Support {
  constructor(o = {}) {
    this.area = o.area ?? 0.002;
    this.radius = Math.sqrt(this.area / Math.PI);
    this.ax = 1;
    this.az = 0;
    this.aspect = o.aspect ?? 1;
    this.muScale = o.mu ?? 1;
    this.shapeK = o.shapeK ?? 1;
    this.height = o.height ?? 0.05;
    this.x = o.x || 0;
    this.hx = this.x;
    this.hz = o.z || 0;
    this.y = o.y || 0;
    this.z = o.z || 0;
    this.vx = this.vy = this.vz = 0;
    this.zp = 0;
    this.crustBroken = false;
    this.grip = [0, 0];
    this.fn = 0;
    this.ftx = 0;
    this.ftz = 0;
    this.slip = 0;
    this.util = 0;
    this.limit = 0;
    this.contact = false;
    this.depth = 0;
    this.work = 0;
    this.impact = 0;
    this.justBroke = false;
    this.h0 = 0;
    this.elastic = 0;
    this.yieldF = 0;
    this.matName = '';
    this.triggered = false;
    this.ke = o.effMass || 0;
    this.inside = false;
  }
  state() {
    return cloneState({ ...this });
  }
  restore(s) {
    Object.assign(this, cloneState(s));
  }
  get pressure() {
    return this.fn / this.area;
  }
  solve(g, m, fx, fy, fz, dt) {
    const S = g.sample(this.x, this.z, this._s || (this._s = {}), true);
    const W = g.world,
      sw = W.switches;
    const M = sw['ground.yield'] === false ? W.materials.get('earth') : S.mat,
      gain = S.gain,
      A = this.area;
    const ext =
      g.external && g.external.surface && (g.external.weight ? g.external.weight(this.x, this.z, W.t) : 1) > 0.5;
    let hard = null;
    if (ext) {
      const X = g.external,
        keep = X.keepHistory !== false && sw['ground.history'] !== false && sw['ground.yield'] !== false;
      let prior = S.zp;
      if (keep && g.nx) {
        let own = 0;
        const r = this.radius * 0.6;
        for (let q = 0; q < 10; q += 2) {
          const k = g.idx(this.x + OFFS[q] * r, this.z + OFFS[q + 1] * r);
          if (k >= 0 && g.broken[k] & PRESSED) own += g.zp[k];
        }
        if (own / 5 > prior + 1e-5) prior = own / 5;
      }
      this.zp = Math.max(S.crustBroken || this.contact ? this.zp : 0, prior);
      this.crustBroken = this.zp > 0.004;
      if ((X.compact || X.loose) && M.strength < 1e6) hard = hardLaw(X, this.x, this.z, W.t, S.h0, M);
    }
    const hz = hard ? hard : idz,
      z0 = this.zp;
    const useGrid = !ext && sw['ground.history'] !== false && sw['ground.yield'] !== false;
    if (useGrid && g.nx && g.idx(this.x, this.z) >= 0) {
      let zp = 0,
        br = 0;
      const r = this.radius * 0.6;
      for (let q = 0; q < 10; q += 2) {
        const k = g.idx(this.x + OFFS[q] * r, this.z + OFFS[q + 1] * r);
        if (k >= 0) {
          zp += g.zp[k];
          br += g.broken[k] & 1;
        }
      }
      zp /= 5;
      if (!(
        this.contact &&
        Math.hypot(this.x - this.hx, this.z - this.hz) < this.radius * 0.8 &&
        this.zp >= zp - 0.5 * this.zp
      )) {
        this.zp = zp;
        this.hx = this.x;
        this.hz = this.z;
        this.crustBroken = br >= 3 || zp > 0.004;
      }
    } else if (!this.contact && this.y > S.h0) {
      this.zp = 0;
      this.crustBroken = false;
    }
    this.h0 = S.h0;
    this.matName = M.name;
    const Lb = bulbDepth(M, this.radius),
      yg = Lb > 0 ? gain * (0.5 + 0.5 * this.shapeK) : gain;
    const d0 = S.h0 - this.zp - this.y;
    const vFree = this.vy + (dt * fy) / m;
    let v1 = vFree,
      fn = 0;
    this.justBroke = false;
    this.work = 0;
    this.impact = 0;
    const dFree = d0 - vFree * dt;
    if (dFree > 0) {
      const k = M.stiffness * A,
        c = 2 * M.damping * Math.sqrt(k * m);
      const vE = (m * vFree + dt * k * d0) / (m + dt * c + dt * dt * k);
      let F = (m * (vE - vFree)) / dt;
      const hasCrust = M.crust > 0 && !this.crustBroken;
      const vin = Math.max(0, -this.vy);
      const inertial = this.shapeK * M.drag * M.density * vin * vin * A;
      let cap = hasCrust ? M.crust * gain * A : yieldPressure(M, hz(this.zp), yg, Lb) * A + inertial;
      if (hasCrust && F > cap) {
        this.crustBroken = true;
        this.justBroke = true;
        cap = yieldPressure(M, hz(this.zp), yg, Lb) * A + inertial;
      }
      if (!this.contact) this.impact = vin;
      if (F > cap && !(hasCrust && !this.crustBroken)) {
        const rateK = M.creep > 0 ? ((cap * M.creep) / Math.max(0.02, 0.25 * M.layer)) * 0.5 : 0;
        const flow = (vv) => {
          const adv = Math.max(0, -vv);
          const zn = this.zp + adv * dt * 0.5;
          return yieldPressure(M, hz(zn), yg, Lb) * A + inertial + rateK * adv;
        };
        let lo = Math.min(vFree, 0),
          hi = Math.max(lo, Math.min(vE, 0));
        if (vE > 0 && (m * (0 - vFree)) / dt < flow(0)) {
          v1 = 0;
          F = (m * (0 - vFree)) / dt;
          if (d0 < 0) {
            v1 = Math.max(vFree, d0 / dt);
            F = (m * (v1 - vFree)) / dt;
          }
        } else {
          if (vE > 0) hi = 0;
          for (let i = 0; i < 30; i++) {
            const mid = (lo + hi) / 2;
            if ((m * (mid - vFree)) / dt > flow(mid)) hi = mid;
            else lo = mid;
          }
          v1 = (lo + hi) / 2;
          F = Math.max(0, (m * (v1 - vFree)) / dt);
        }
        const elastic = F / k;
        const zn = clamp(S.h0 - (this.y + v1 * dt) - elastic, this.zp, ZMAX * M.layer);
        this.work = F * (zn - this.zp);
        this.zp = zn;
      } else if (F < 0) {
        F = 0;
        v1 = vFree;
      } else v1 = vE;
      fn = F;
      this.yieldF = cap;
      this.elastic = F / k;
    }
    const y1 = this.y + v1 * dt;
    this.contact = fn > 0;
    this.fn = fn;
    const depth = Math.max(0, S.h0 - y1);
    this.depth = depth;
    let tx = (fn * S.nx) / S.ny,
      tz = (fn * S.nz) / S.ny;
    let ux = this.vx + (dt * (fx + tx)) / m,
      uz = this.vz + (dt * (fz + tz)) / m;
    const sp = Math.hypot(ux, uz);
    this.slip = 0;
    this.util = 0;
    this.ftx = tx;
    this.ftz = tz;
    this.limit = 0;
    if (fn > 0 || (depth > 0.003 && M.strength < 1e6)) {
      const intact = M.crust > 0 && !this.crustBroken;
      const buried = intact || M.strength >= 1e6 ? 0 : Math.min(depth, this.height);
      const side = 2 * this.radius * buried;
      const wallF = buried > 0 ? side * M.shape * ploughPressure(M, buried * 0.5 + depth - buried, sp, gain) : 0;
      const coh = fn > 0 && !intact ? (M.crust > 0 ? 300 : M.cohesion) * A : 0;
      const mu0 = (M.crust > 0 && !intact ? 0.7 : M.mu) * this.muScale,
        mu1 = (M.crust > 0 && !intact ? 0.6 : M.muSlip) * this.muScale;
      const fnN = fn / S.ny,
        vcorr = S.ny * S.ny;
      const down = ux * S.nx + uz * S.nz > 0 ? vcorr : 1;
      const lim = mu0 * fnN * down + coh + wallF;
      const need = (m * sp) / dt;
      this.limit = lim;
      if (need <= lim || (sw['ground.grip'] === false && fn > 0)) {
        this.ftx -= (m * ux) / dt;
        this.ftz -= (m * uz) / dt;
        this.util = lim > 0 ? need / lim : 0;
        ux = uz = 0;
      } else {
        const kin = mu1 * fnN * down + coh * 0.7 + wallF,
          f = Math.min(need, kin),
          s = (need - f) / need;
        this.ftx -= ((m * ux) / dt) * (1 - s);
        this.ftz -= ((m * uz) / dt) * (1 - s);
        ux *= s;
        uz *= s;
        this.slip = sp * s;
        this.util = 1;
        this.work += f * this.slip * dt;
      }
    }
    this.vx = ux;
    this.vy = v1;
    this.vz = uz;
    this.x += ux * dt;
    this.y = y1;
    this.z += uz * dt;
    if (
      g.nx &&
      this.contact &&
      this.zp > 1e-4 &&
      (ext && g.external.keepHistory !== false ? this.zp > z0 + 1e-6 : this.work > 0 || this.slip > 0)
    ) {
      const q = Math.sqrt(this.aspect),
        rx = this.radius * q,
        rz = this.radius / q;
      if (ext && g.external.keepHistory !== false) g.pressBit = PRESSED;
      g.stamp(this.x, this.z, S.h0 - this.zp, rx, rz, this.ax, this.az, 0.15, true);
      g.pressBit = 0;
    }
    return fn;
  }
}

export function immersion(g, cx, cy, cz, r, len, vx, vy, vz, f, m = Infinity, dt = 1 / 240, shapeK = 1) {
  f[0] = f[1] = f[2] = 0;
  if (g.world.switches['ground.yield'] === false) return 0;
  const X = g.external;
  let fw = 0,
    fx0 = 0,
    fy0 = 0,
    fz0 = 0,
    fr0 = 0;
  if (X && X.resist) {
    fw = X.weight ? X.weight(cx, cz, g.world.t) : 1;
    if (fw > 0) {
      fr0 = X.resist(cx, cy, cz, r, len, vx, vy, vz, g.world.t, f);
      if (m !== Infinity) {
        const lim = m / dt;
        f[0] = clamp(f[0], -Math.abs(vx) * lim, Math.abs(vx) * lim);
        f[2] = clamp(f[2], -Math.abs(vz) * lim, Math.abs(vz) * lim);
        f[1] = f[1] > 0 ? Math.min(f[1], (Math.max(0, -vy) + G * dt) * lim) : Math.max(f[1], -Math.max(0, vy) * lim);
      }
      if (fw >= 1) return fr0;
      fx0 = f[0];
      fy0 = f[1];
      fz0 = f[2];
      f[0] = f[1] = f[2] = 0;
    }
  }
  if (fw > 0) {
    const fr1 = immersion0(g, cx, cy, cz, r, len, vx, vy, vz, f, m, dt, shapeK);
    f[0] += (fx0 - f[0]) * fw;
    f[1] += (fy0 - f[1]) * fw;
    f[2] += (fz0 - f[2]) * fw;
    return fr1 + (fr0 - fr1) * fw;
  }
  return immersion0(g, cx, cy, cz, r, len, vx, vy, vz, f, m, dt, shapeK);
}
function immersion0(g, cx, cy, cz, r, len, vx, vy, vz, f, m, dt, shapeK) {
  const S = g.sample(cx, cz);
  const M = S.mat,
    top = S.top;
  const d = top - (cy - r);
  if (d <= 0) return 0;
  const frac = Math.min(1, d / (2 * r));
  const width = len + 2 * r,
    area = width * 2 * r * 0.8,
    side = Math.min(width, 2 * r + 0.5 * len) * Math.min(d, 2 * r);
  if (M.layer <= 0.02 && M.strength > 1e6) return frac;
  let fx = 0,
    fy = 0,
    fz = 0;
  const zz = Math.max(0, S.h0 - (cy - r));
  const hs = Math.hypot(vx, vz);
  if (hs > 1e-6) {
    const F = side * M.shape * ploughPressure(M, zz, hs, S.gain);
    fx = (-F * vx) / hs;
    fz = (-F * vz) / hs;
  }
  const bear = yieldPressure(M, S.zp + 0.002, S.gain, bulbDepth(M, r)) * area * (0.3 + 0.7 * frac);
  if (vy < 0) fy = bear + shapeK * M.drag * M.density * vy * vy * area;
  else fy = -0.15 * M.lateral * M.strength * S.gain * area * Math.max(0, Math.min(1, (d - 2 * r) / r));
  if (m !== Infinity) {
    const lim = m / dt;
    fx = clamp(fx, -Math.abs(vx) * lim, Math.abs(vx) * lim);
    fz = clamp(fz, -Math.abs(vz) * lim, Math.abs(vz) * lim);
    if (fy > 0) fy = Math.min(fy, (Math.max(0, -vy) + G * dt) * lim);
    else fy = Math.max(fy, -vy * lim);
  }
  f[0] = fx;
  f[1] = fy;
  f[2] = fz;
  return frac;
}
