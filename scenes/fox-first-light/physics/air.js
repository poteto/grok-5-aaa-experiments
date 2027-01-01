import { PHASE } from './world.js';
import DEFS from './materials-air.js';

const TAU = Math.PI * 2;
const MS = 8;
const GS = 6;
const DS = 10;

const CORE = (() => {
  const n = 400,
    h = 4 / n;
  let s = 0;
  for (let i = 0; i < n / 2; i++)
    for (let j = 0; j < n / 2; j++) {
      const a = (i + 0.5) * h,
        b = (j + 0.5) * h,
        q2 = (a * a + b * b) / 4;
      if (q2 >= 1) continue;
      const m = 1 - q2,
        u = 0.5 * m * m * (2 - 8 * q2 + 1.5 * a * a);
      if (u > 0) s += u * 2 * TAU * b * h * h;
    }
  return s;
})();

const distSpeed = (I, r, rho) => I / (rho * CORE * r * r * r);

function addDist(d, o, x, y, z, rho, out) {
  const R = 2 * d[o + 6],
    dx = x - d[o],
    dy = y - d[o + 1],
    dz = z - d[o + 2];
  if (dx > R || dx < -R || dz > R || dz < -R || dy > R || dy < -R) return;
  const iR2 = 1 / (R * R),
    q2 = (dx * dx + dy * dy + dz * dz) * iR2;
  if (q2 >= 1) return;
  const r = d[o + 6],
    k = 0.5 / (rho * CORE * r * r * r),
    m = 1 - q2,
    m2 = m * m * k;
  const cx = d[o + 3],
    cy = d[o + 4],
    cz = d[o + 5];
  const f = m2 * (2 - 8 * q2),
    g = m2 * 6 * iR2 * (dx * cx + dy * cy + dz * cz);
  out[0] += f * cx + g * dx;
  out[1] += f * cy + g * dy;
  out[2] += f * cz + g * dz;
}

function normBounds(b) {
  if (!b) return [-8, 0, -8, 8, 4, 8];
  if (b.min) return [...b.min, ...b.max];
  if (b.length === 4) return [b[0], 0, b[1], b[2], 4, b[3]];
  return Array.from(b);
}
function dirOf(d, ex, ez) {
  let x = ex,
    y = 0,
    z = ez;
  if (typeof d === 'number') {
    x = Math.cos(d);
    z = Math.sin(d);
  } else if (d && d.length === 2) {
    x = d[0];
    z = d[1];
  } else if (d && d.length >= 3) {
    x = d[0];
    y = d[1];
    z = d[2];
  }
  const l = Math.hypot(x, y, z);
  return l > 1e-9 ? [x / l, y / l, z / l] : [ex, 0, ez];
}

export class AmbientField {
  constructor(p, heightFn) {
    Object.assign(this, p);
    this.profK = 1 / Math.log(p.refHeight / p.z0);
    this.nm = p.modes.length / MS;
    this.ng = p.gusts.length / GS;
    this.ph = new Float64Array(this.nm);
    this.cacheT = NaN;
    this.cx = 0.5 * (p.bounds[0] + p.bounds[3]);
    this.cz = 0.5 * (p.bounds[2] + p.bounds[5]);
    this.ext =
      (Math.abs(p.ex) * (p.bounds[3] - p.bounds[0])) / 2 + (Math.abs(p.ez) * (p.bounds[5] - p.bounds[2])) / 2 + 20;
    this.act = new Int32Array(this.ng);
    this.na = 0;
    if (!p.hgrid || p.hgrid.length <= 1) {
      const h = p.hgrid ? p.hgrid[0] : 0;
      this.height = () => h;
      this.flat = true;
      this.h0 = h;
    } else {
      const [x0, z0, c, n] = p.hg,
        H = p.hgrid;
      this.flat = false;
      this.height = (x, z) => {
        let fx = (x - x0) / c,
          fz = (z - z0) / c;
        if (heightFn && (fx < 0 || fz < 0 || fx > n - 1 || fz > n - 1)) return heightFn(x, z);
        fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
        fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
        const i = fx | 0,
          j = fz | 0,
          u = fx - i,
          v = fz - j,
          k = j * n + i;
        return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + n] * (1 - u) + H[k + n + 1] * u) * v;
      };
    }
    this._bin();
  }
  profile(h) {
    return h > this.z0 ? Math.log(h / this.z0) * this.profK : 0;
  }
  _bin() {
    const O = this.obst,
      n = (this.no = O.length / 3);
    if (!n) return;
    const reach = Math.max(6, this.wakeLen + 1);
    let x0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const R = O[3 * i + 2] * reach;
      x0 = Math.min(x0, O[3 * i] - R);
      x1 = Math.max(x1, O[3 * i] + R);
      z0 = Math.min(z0, O[3 * i + 1] - R);
      z1 = Math.max(z1, O[3 * i + 1] + R);
    }
    const c = Math.max(0.5, (x1 - x0) / 64, (z1 - z0) / 64),
      nx = Math.ceil((x1 - x0) / c) + 1,
      nz = Math.ceil((z1 - z0) / c) + 1;
    const cells = Array.from({ length: nx * nz }, () => []);
    for (let i = 0; i < n; i++) {
      const ox = O[3 * i],
        oz = O[3 * i + 1],
        r = O[3 * i + 2],
        R = r * reach;
      const ia = Math.floor((ox - R - x0) / c),
        ib = Math.ceil((ox + R - x0) / c),
        ja = Math.floor((oz - R - z0) / c),
        jb = Math.ceil((oz + R - z0) / c);
      for (let j = ja; j <= Math.min(jb, nz - 1); j++)
        for (let a = ia; a <= Math.min(ib, nx - 1); a++) {
          const dx = x0 + (a + 0.5) * c - ox,
            dz = z0 + (j + 0.5) * c - oz,
            s = dx * this.ex + dz * this.ez,
            q = -dx * this.ez + dz * this.ex,
            pad = c * 0.71;
          const near = Math.hypot(dx, dz) < 6 * r + pad;
          const lee = s > -pad && s < this.wakeLen * r + pad && Math.abs(q) < r * WAKE_W1 + pad;
          if (near || lee) cells[j * nx + a].push(i);
        }
    }
    const start = new Int32Array(nx * nz + 1);
    for (let k = 0; k < cells.length; k++) start[k + 1] = start[k] + cells[k].length;
    Object.assign(this, {
      bx0: x0,
      bz0: z0,
      bc: c,
      bnx: nx,
      bnz: nz,
      bstart: start,
      blist: Int32Array.from(cells.flat()),
    });
  }
  _prep(t) {
    this.cacheT = t;
    const M = this.modes,
      adv = this.U * t,
      ax = this.ex * adv,
      az = this.ez * adv;
    for (let i = 0, o = 0; i < this.nm; i++, o += MS) this.ph[i] = M[o + 6] + M[o + 7] * t - M[o] * ax - M[o + 2] * az;
    const G = this.gusts,
      lag = this.ext / this.adv;
    this.na = 0;
    for (let i = 0; i < this.ng; i++) {
      const o = i * GS,
        t0 = G[o];
      if (t > t0 - lag && t < t0 + 1 / G[o + 1] + lag) this.act[this.na++] = o;
    }
  }
  turbulence(x, y, z, t, out = [0, 0, 0]) {
    out[0] = out[1] = out[2] = 0;
    if (t !== this.cacheT) this._prep(t);
    const h = y - (this.flat ? this.h0 : this.height(x, z));
    if (this.nm > 0 && h > 0) this._turb(x, h, z, out);
    return out;
  }
  _turb(x, h, z, out) {
    const M = this.modes,
      ph = this.ph,
      nh = this.nh,
      nm = this.nm,
      K = 0.15915494309189535;
    let ux = 0,
      uy = 0,
      uz = 0,
      i = 0,
      o = 0;
    for (; i < nh; i++, o += MS) {
      const th = (M[o] * x + M[o + 1] * h + M[o + 2] * z + ph[i]) * K + 0.25;
      let a = th - Math.floor(th);
      if (a >= 0.5) a -= 1;
      const q = 8 * a - 16 * a * Math.abs(a),
        c = q + 0.225 * (q * Math.abs(q) - q);
      ux += c * M[o + 3];
      uz += c * M[o + 5];
    }
    for (; i < nm; i++, o += MS) {
      const th = (M[o] * x + M[o + 2] * z + ph[i]) * K + 0.25,
        tv = M[o + 1] * h * K;
      const tp = th + tv,
        tm = th - tv;
      let a = tp - Math.floor(tp),
        b = tm - Math.floor(tm);
      if (a >= 0.5) a -= 1;
      if (b >= 0.5) b -= 1;
      const qa = 8 * a - 16 * a * Math.abs(a),
        qb = 8 * b - 16 * b * Math.abs(b);
      const ca = qa + 0.225 * (qa * Math.abs(qa) - qa),
        cb = qb + 0.225 * (qb * Math.abs(qb) - qb),
        c = ca + cb;
      ux += c * M[o + 3];
      uy += (ca - cb) * M[o + 4];
      uz += c * M[o + 5];
    }
    out[0] += ux;
    out[1] += uy;
    out[2] += uz;
  }
  gust(x, z, t, out) {
    out[0] = out[1] = out[2] = 0;
    if (t !== this.cacheT) this._prep(t);
    if (!this.ng) return out;
    const G = this.gusts,
      far = (x - this.cx) * this.ex + (z - this.cz) * this.ez,
      tl = t - far / this.adv;
    const all = far > this.ext || far < -this.ext,
      n = all ? this.ng : this.na;
    for (let i = 0; i < n; i++) {
      const o = all ? i * GS : this.act[i],
        u = (tl - G[o]) * G[o + 1];
      if (u <= 0 || u >= 1) continue;
      const s = fsin(3.141592653589793 * u),
        e = s * s;
      out[0] += e * G[o + 2];
      out[1] += e * G[o + 3];
      out[2] += e * G[o + 4];
    }
    return out;
  }
  obstacles(x, z, out) {
    if (!this.no) return false;
    const a = Math.floor((x - this.bx0) / this.bc),
      j = Math.floor((z - this.bz0) / this.bc);
    if (a < 0 || j < 0 || a >= this.bnx || j >= this.bnz) return false;
    const k = j * this.bnx + a,
      O = this.obst,
      ex = this.ex,
      ez = this.ez;
    let ps = 0,
      pn = 0;
    for (let l = this.bstart[k], e = this.bstart[k + 1]; l < e; l++) {
      const i = 3 * this.blist[l],
        dx = x - O[i],
        dz = z - O[i + 1],
        ir = 1 / O[i + 2];
      const s = (dx * ex + dz * ez) * ir,
        n = (-dx * ez + dz * ex) * ir,
        r2 = s * s + n * n;
      if (r2 < 1) {
        out[0] = out[1] = out[2] = 0;
        return true;
      }
      if (r2 < 36) {
        const w = 1 - r2 / 36,
          F = (WN * w * w) / r2,
          F1 = -WN * (w / 18 / r2 + (w * w) / (r2 * r2));
        ps -= F + 2 * n * n * F1;
        pn += 2 * s * n * F1;
      }
      const L = this.wakeLen;
      if (s > 0 && s < L) {
        const u = s / L,
          b2 = WAKE_W0 * WAKE_W0 + WAKE_G * s * (16 / L),
          q = (n * n) / b2;
        if (q < 1) {
          const v = 1 - u,
            v2 = v * v,
            v9 = v2 * v2 * v2 * v2 * v,
            D0 = this.wakeDef * WNORM,
            D = D0 * u * u * v9 * v,
            dD = (D0 * 2 * u * v9 * (1 - 6 * u)) / L;
          const m = 1 - q,
            P = m * m * m,
            P1 = -3 * m * m,
            g = WAKE_G * (16 / L);
          ps -= D * (P + 2 * q * P1);
          pn += n * (dD * P - (D * P1 * q * g) / b2);
        }
      }
    }
    if (ps === 0 && pn === 0) return false;
    const us = out[0] * ex + out[2] * ez,
      du = us * ps,
      dn = us * pn;
    out[0] += du * ex - dn * ez;
    out[2] += du * ez + dn * ex;
    return false;
  }
  mean(x, y, z, out = [0, 0, 0]) {
    const h = y - (this.flat ? this.h0 : this.height(x, z)),
      p = this.profile(h);
    out[0] = this.wx * p;
    out[1] = this.wy * p;
    out[2] = this.wz * p;
    if (this.no) this.obstacles(x, z, out);
    return out;
  }
  velocity(x, y, z, t, out = [0, 0, 0]) {
    const h = y - (this.flat ? this.h0 : this.height(x, z)),
      p = this.profile(h);
    if (t !== this.cacheT) this._prep(t);
    if (this.ng > 0) {
      this.gust(x, z, t, out);
      out[0] = (this.wx + out[0]) * p;
      out[1] = (this.wy + out[1]) * p;
      out[2] = (this.wz + out[2]) * p;
    } else {
      out[0] = this.wx * p;
      out[1] = this.wy * p;
      out[2] = this.wz * p;
    }
    if (this.nm > 0 && h > 0) this._turb(x, h, z, out);
    if (this.no) this.obstacles(x, z, out);
    return out;
  }
}
const WN = 1 / ((35 / 36) * (35 / 36));
const WNORM = 36 / (5 / 6) ** 10,
  WAKE_W0 = 1.8,
  WAKE_G = 1.4,
  WAKE_W1 = Math.sqrt(1.8 * 1.8 + 1.4 * 16);

function fsin(th) {
  const t = th * 0.15915494309189535;
  let a = t - Math.floor(t);
  if (a >= 0.5) a -= 1;
  const s = 8 * a - 16 * a * Math.abs(a);
  return s + 0.225 * (s * Math.abs(s) - s);
}

function buildModes(rnd, p, sigma, lat, ver, lo, hi, evo, nb) {
  const k0 = TAU / hi,
    k1 = TAU / lo;
  const E = (k) => {
    const q = (k / (0.7 * k0)) ** 2;
    return (q * q) / Math.pow(1 + q, 17 / 6);
  };
  const H = [],
    V = [];
  for (let b = 0; b < nb; b++) {
    const ka = k0 * Math.pow(k1 / k0, b / nb),
      kb = k0 * Math.pow(k1 / k0, (b + 1) / nb),
      km = Math.sqrt(ka * kb),
      e = E(km) * (kb - ka);
    const pick = () => ka * Math.pow(kb / ka, rnd());
    for (let j = 0; j < 2; j++) {
      const k = pick(),
        cy = (2 * rnd() - 1) * 0.6,
        cr = Math.sqrt(1 - cy * cy);
      const an = Math.PI * (b * 0.618034 + j * 0.5 + 0.25 * rnd()) + (rnd() < 0.5 ? 0 : Math.PI);
      H.push({
        K: [k * cr * Math.cos(an), k * cy, k * cr * Math.sin(an)],
        A: [-Math.sin(an), 0, Math.cos(an)],
        k,
        e,
        w: 1,
      });
    }
    const k = pick();
    const cy = b < 2 ? 0.55 + 0.2 * rnd() : 0.35 + 0.4 * rnd(),
      cr = Math.sqrt(1 - cy * cy),
      an = TAU * (b * 0.618034 + rnd() * 0.5);
    V.push({
      K: [k * cr * Math.cos(an), k * cy, k * cr * Math.sin(an)],
      A: [-cy * Math.cos(an), cr, -cy * Math.sin(an)],
      k,
      e,
      w: 1,
    });
  }
  const tv = V.reduce((s, m) => s + m.e * m.A[1] ** 2, 0);
  for (const m of V) m.w = (ver * ver) / tv;
  const th = H.reduce((s, m) => s + m.e, 0);
  for (const m of H) m.w = 1.2 / th;
  const tgt = [1, lat * lat];
  const sum = () => {
    let s = 0,
      l = 0;
    for (const m of H) {
      s += 0.5 * m.e * m.w * m.A[0] ** 2;
      l += 0.5 * m.e * m.w * m.A[2] ** 2;
    }
    for (const m of V) {
      s += m.e * m.w * m.A[0] ** 2;
      l += m.e * m.w * m.A[2] ** 2;
    }
    return [s, l];
  };
  const w0 = 1.2 / th;
  for (let it = 0; it < 100; it++) {
    const [s, l] = sum();
    for (const m of H) {
      const g = (m.A[0] ** 2 * tgt[0]) / s + (m.A[2] ** 2 * tgt[1]) / l;
      m.w = Math.min(Math.max(m.w * g, 0.4 * w0), 2.5 * w0);
    }
  }
  const g = sigma / Math.sqrt(sum()[0]),
    ex = p.ex,
    ez = p.ez;
  const toW = (v) => [v[0] * ex - v[2] * ez, v[1], v[0] * ez + v[2] * ex];
  const all = [...H, ...V],
    out = new Float64Array(all.length * MS);
  all.forEach((m, i) => {
    const sc = g * Math.sqrt(m.e * m.w),
      sg = rnd() < 0.5 ? -1 : 1;
    out.set([...toW(m.K), ...toW(m.A).map((v) => v * sc), TAU * rnd(), sg * evo * sc * 0.7 * m.k], i * MS);
  });
  p.nh = H.length;
  return out;
}

export class Air {
  constructor(world, o = {}) {
    this.name = 'air';
    this.phase = PHASE.air;
    this.world = world;
    this.o = o;
    world.materials.extend(DEFS);
    const A = world.materials.get('air'),
      W = (this.mat = world.materials.get('wind'));
    this.rho = A.density;
    const wind = o.wind || [1, 0, 0],
      U = Math.hypot(wind[0], wind[2]);
    const refHeight = o.refHeight ?? W.refHeight,
      z0 = Math.min(Math.max(o.roughness ?? W.roughness, 1e-5), refHeight / 4);
    this.intensity = o.turbulence ?? A.turbulence;
    const bounds = normBounds(o.bounds);
    let ex = 1,
      ez = 0;
    const gusts = o.gusts || [];
    if (U > 1e-6) {
      ex = wind[0] / U;
      ez = wind[2] / U;
    } else if (gusts.length) {
      const d = dirOf(gusts[0].dir, 1, 0),
        l = Math.hypot(d[0], d[2]);
      if (l > 1e-6) {
        ex = d[0] / l;
        ez = d[2] / l;
      }
    }
    const adv =
      o.gustAdvection ??
      Math.max(
        W.gustCarry * U + (gusts.length ? gusts.reduce((s, g) => s + Math.abs(g.speed), 0) / gusts.length : 0),
        0.5,
      );
    const ga = new Float64Array(gusts.length * GS);
    gusts.forEach((g, i) => {
      const d = dirOf(g.dir, ex, ez);
      ga.set([g.t, 1 / Math.max(g.dur, 1e-3), d[0] * g.speed, d[1] * g.speed, d[2] * g.speed, 0], i * GS);
    });
    this.ustar = (W.karman * U) / Math.log(refHeight / z0);
    const p = {
      wx: wind[0],
      wy: wind[1] || 0,
      wz: wind[2],
      U,
      ex,
      ez,
      adv,
      refHeight,
      z0,
      bounds: Float64Array.from(bounds),
      gusts: ga,
      nh: 0,
      wakeDef: W.wakeDeficit,
      wakeLen: W.wakeLength,
      rho: this.rho,
    };
    const nb = o.modes ? Math.max(2, Math.round(o.modes / 3)) : 6;
    p.modes =
      this.intensity > 0 && U > 1e-6
        ? buildModes(
            world.random('air'),
            p,
            this.intensity * U,
            W.lateral,
            W.vertical,
            o.eddyMin ?? W.eddyMin,
            o.eddyScale ?? W.eddyScale,
            W.evolution,
            nb,
          )
        : new Float64Array(0);
    const g = world.ground,
      hfn = o.height || (g && g.height) || (() => 0);
    const [bx0, , bz0, bx1, , bz1] = bounds,
      span = Math.max(bx1 - bx0, bz1 - bz0) + 16,
      h00 = hfn(bx0, bz0);
    let flat = true;
    const n = 65,
      cell = span / (n - 1),
      hx = 0.5 * (bx0 + bx1) - span / 2,
      hz = 0.5 * (bz0 + bz1) - span / 2,
      H = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const h = hfn(hx + i * cell, hz + j * cell);
        H[j * n + i] = h;
        if (Math.abs(h - h00) > 1e-4) flat = false;
      }
    p.hgrid = flat ? Float32Array.of(h00) : H;
    p.hg = Float64Array.of(hx, hz, cell, n);
    this.hfn = hfn;
    this.autoObst = o.obstacles === undefined && o.staticObstacles !== false;
    p.obst = Float64Array.from((o.obstacles || []).flatMap((b) => [b.x, b.z, b.r]));
    this.nSeen = 0;
    this.params = p;
    this.field = new AmbientField(p, hfn);
    this.maxD = o.maxDisturbances ?? 48;
    this.d = new Float64Array(this.maxD * DS);
    this.nd = 0;
    this.nextId = 1;
    this.box = new Float64Array(6);
    this.every = Math.max(1, Math.round(world.hz / (o.rate ?? 60)));
    this.acc = 0;
    this.ticks = 0;
    this.injected = 0;
    this.u = [0, 0, 0];
    this.stats = world.channel('air.state', new Float32Array(8), {
      names: ['wx', 'wy', 'wz', 'gust', 'Ix', 'Iy', 'Iz', 'count'],
      meta: {
        doc: 'ambient wind at bounds centre and refHeight, gust speed there, total injected impulse in flight, disturbance count',
      },
    });
    if (o.grid) {
      this.grid = makeGrid(o.grid.bounds ? normBounds(o.grid.bounds) : bounds, o.grid.n || [8, 3, 8]);
      world.channel('air.grid', this.grid.data, { meta: this.grid.meta });
    }
    this.record = o.record !== false;
    this.recEvery = Math.max(1, Math.round(1 / ((o.recordHz ?? 10) * world.dt * this.every)));
    this.rec = new Log();
    this._adopt();
    this._stats(world.t);
  }
  _adopt() {
    const C = this.world.colliders;
    if (!this.autoObst || C.length === this.nSeen) return;
    this.nSeen = C.length;
    const L = [];
    for (const c of C) {
      if (!(c.static || c.kind === 'static')) continue;
      const dx = c.b[0] - c.a[0],
        dy = c.b[1] - c.a[1],
        dz = c.b[2] - c.a[2];
      if (Math.abs(dy) > 1 && Math.abs(dy) > 2 * Math.hypot(dx, dz))
        L.push(0.5 * (c.a[0] + c.b[0]), 0.5 * (c.a[2] + c.b[2]), 0.5 * (c.ra + c.rb));
    }
    if (L.length !== this.params.obst.length) {
      this.params.obst = Float64Array.from(L);
      this.field = new AmbientField(this.params, this.hfn);
    }
  }
  ambient(x, y, z, t = this.world.t, out = [0, 0, 0]) {
    return this.field.velocity(x, y, z, t, out);
  }
  mean(x, y, z, out = [0, 0, 0]) {
    return this.field.mean(x, y, z, out);
  }
  velocity(x, y, z, t = this.world.t, out = [0, 0, 0]) {
    this.field.velocity(x, y, z, t, out);
    if (this.nd > 0) {
      const B = this.box;
      if (x > B[0] && x < B[3] && z > B[2] && z < B[5] && y > B[1] && y < B[4]) {
        const d = this.d,
          e = this.nd * DS;
        for (let o = 0; o < e; o += DS) addDist(d, o, x, y, z, this.rho, out);
      }
    }
    return out;
  }
  _box() {
    const B = this.box,
      d = this.d;
    B[0] = B[1] = B[2] = Infinity;
    B[3] = B[4] = B[5] = -Infinity;
    for (let i = 0, o = 0; i < this.nd; i++, o += DS) {
      const R = 2 * d[o + 6];
      for (let k = 0; k < 3; k++) {
        if (d[o + k] - R < B[k]) B[k] = d[o + k] - R;
        if (d[o + k] + R > B[k + 3]) B[k + 3] = d[o + k] + R;
      }
    }
  }
  inject(x, y, z, ix, iy, iz, radius = 0.1, tag = 0) {
    if (!this.world.on('air.coupling')) return 0;
    const I = Math.sqrt(ix * ix + iy * iy + iz * iz);
    if (!(I > 0)) return 0;
    const r = Math.max(radius, 0.02),
      d = this.d;
    this.injected += I;
    let best = -1;
    for (let i = this.nd - 1, o = i * DS; i >= 0; i--, o -= DS) {
      const ro = d[o + 6],
        dx = x - d[o],
        dy = y - d[o + 1],
        dz = z - d[o + 2],
        lim = 0.6 * Math.max(r, ro),
        q = dx * dx + dy * dy + dz * dz;
      if (
        tag
          ? d[o + 9] === tag && q < 4 * lim * lim
          : d[o + 9] === 0 && q < lim * lim && d[o + 7] < 0.15 && r < 2 * ro && ro < 2 * r
      ) {
        best = o;
        break;
      }
    }
    if (best >= 0) {
      const o = best,
        I0 = Math.hypot(d[o + 3], d[o + 4], d[o + 5]),
        w = I / (I + I0);
      d[o] += (x - d[o]) * w;
      d[o + 1] += (y - d[o + 1]) * w;
      d[o + 2] += (z - d[o + 2]) * w;
      d[o + 3] += ix;
      d[o + 4] += iy;
      d[o + 5] += iz;
      if (r > d[o + 6]) d[o + 6] += (r - d[o + 6]) * w;
      this._box();
      return distSpeed(Math.hypot(d[o + 3], d[o + 4], d[o + 5]), d[o + 6], this.rho);
    }
    if (this.nd === this.maxD) {
      let wi = 0,
        ws = Infinity;
      for (let i = 0; i < this.nd; i++) {
        const o = i * DS,
          s = (d[o + 3] ** 2 + d[o + 4] ** 2 + d[o + 5] ** 2) / d[o + 6] ** 4;
        if (s < ws) {
          ws = s;
          wi = i;
        }
      }
      this._remove(wi);
    }
    d.set([x, y, z, ix, iy, iz, r, 0, this.nextId++, tag], DS * this.nd++);
    this._box();
    return distSpeed(I, r, this.rho);
  }
  radiusFor(I, v) {
    return Math.cbrt(I / (this.rho * CORE * v));
  }
  feed(x, y, z, ix, iy, iz, radius, tag, vmax, rMax, follow = 0) {
    if (!this.world.on('air.coupling')) return 0;
    const d = this.d;
    let o = -1;
    for (let i = 0; i < this.nd; i++)
      if (d[i * DS + 9] === tag) {
        o = i * DS;
        break;
      }
    const I = Math.sqrt(ix * ix + iy * iy + iz * iz);
    if (!(I > 0)) return 0;
    const ox = o < 0 ? 0 : d[o + 3],
      oy = o < 0 ? 0 : d[o + 4],
      oz = o < 0 ? 0 : d[o + 5];
    let r = o < 0 ? radius : d[o + 6];
    const per = this.rho * CORE * vmax,
      want = Math.cbrt(Math.hypot(ox + ix, oy + iy, oz + iz) / per);
    if (want > r) r = Math.min(want, Math.max(r, rMax));
    const cap = per * r * r * r;
    let k = 1;
    if (Math.hypot(ox + ix, oy + iy, oz + iz) > cap) {
      const b = (ox * ix + oy * iy + oz * iz) / (I * I),
        c = (ox * ox + oy * oy + oz * oz - cap * cap) / (I * I);
      k = Math.max(0, Math.min(1, -b + Math.sqrt(Math.max(0, b * b - c))));
    }
    if (o >= 0) {
      d[o + 6] = r;
      d[o] += (x - d[o]) * follow;
      d[o + 1] += (y - d[o + 1]) * follow;
      d[o + 2] += (z - d[o + 2]) * follow;
      d[o + 3] += ix * k;
      d[o + 4] += iy * k;
      d[o + 5] += iz * k;
      this.injected += I * k;
      this._box();
    } else this.inject(x, y, z, ix * k, iy * k, iz * k, r, tag);
    return I * k;
  }
  speedOf(tag) {
    for (let i = 0, o = 0; i < this.nd; i++, o += DS)
      if (this.d[o + 9] === tag)
        return distSpeed(Math.hypot(this.d[o + 3], this.d[o + 4], this.d[o + 5]), this.d[o + 6], this.rho);
    return 0;
  }
  momentum(out = [0, 0, 0]) {
    out[0] = out[1] = out[2] = 0;
    for (let i = 0, o = 0; i < this.nd; i++, o += DS) {
      out[0] += this.d[o + 3];
      out[1] += this.d[o + 4];
      out[2] += this.d[o + 5];
    }
    return out;
  }
  _remove(i) {
    this.d.copyWithin(i * DS, (i + 1) * DS, this.nd * DS);
    this.nd--;
    this.d.fill(0, this.nd * DS, (this.nd + 1) * DS);
  }
  _wakes(dt, t) {
    const W = this.mat,
      u = this.u,
      g = this.world.ground;
    for (const c of this.world.colliders) {
      if (c.static || c.kind === 'static' || !c.enabled || c.noWake || (c.owner && c.owner.airImp)) continue;
      const a = c.a,
        b = c.b,
        x = 0.5 * (a[0] + b[0]),
        y = 0.5 * (a[1] + b[1]),
        z = 0.5 * (a[2] + b[2]);
      const vx = 0.5 * (c.va[0] + c.vb[0]),
        vy = 0.5 * (c.va[1] + c.vb[1]),
        vz = 0.5 * (c.va[2] + c.vb[2]);
      const vs = vx * vx + vy * vy + vz * vz,
        thr = 0.5 * W.wakeMinSpeed;
      if (vs < thr * thr) continue;
      const r = 0.5 * (c.ra + c.rb) + 0.5 * c.coat;
      if (r < 0.01 || y + r < g.surface(x, z)) continue;
      this.field.velocity(x, y, z, t, u);
      const rx = vx - u[0],
        ry = vy - u[1],
        rz = vz - u[2],
        sp = Math.sqrt(rx * rx + ry * ry + rz * rz);
      if (sp < W.wakeMinSpeed || sp > 60) continue;
      const ax = b[0] - a[0],
        ay = b[1] - a[1],
        az = b[2] - a[2];
      const cx = ay * rz - az * ry,
        cy = az * rx - ax * rz,
        cz = ax * ry - ay * rx,
        across = Math.sqrt(cx * cx + cy * cy + cz * cz) / sp;
      const area = Math.PI * r * r + 2 * r * across;
      let I = 0.5 * this.rho * (c.cd ?? W.bodyCd) * area * sp * sp * dt;
      if (c.mass !== Infinity) I = Math.min(I, c.mass * sp * 0.5);
      const R = Math.max(1.3 * r, 0.5 * Math.sqrt(area), 0.03),
        k = I / sp,
        back = (0.8 * r) / sp;
      this.inject(x - rx * back, y - ry * back, z - rz * back, rx * k, ry * k, rz * k, R, -1 - c.id);
    }
  }
  step(dt, t) {
    this.acc += dt;
    if (++this.ticks < this.every) return;
    const h = this.acc;
    this.acc = 0;
    this.ticks = 0;
    this._adopt();
    const tn = t + dt;
    if (this.world.on('air.coupling')) {
      this._wakes(h, tn);
      const d = this.d,
        u = this.u,
        dec = Math.exp(-h / (this.o.decay ?? this.mat.puffDecay)),
        gro = this.o.grow ?? this.mat.puffGrow;
      for (let i = this.nd - 1; i >= 0; i--) {
        const o = i * DS,
          I = Math.sqrt(d[o + 3] ** 2 + d[o + 4] ** 2 + d[o + 5] ** 2),
          r = d[o + 6],
          U = Math.min(distSpeed(I, r, this.rho), 30);
        d[o + 7] += h;
        if ((U < (this.o.cutoff ?? 0.02) && (d[o + 7] > 0.15 || U < 1e-4 * (this.o.cutoff ?? 0.02))) || d[o + 7] > 6) {
          this._remove(i);
          continue;
        }
        this.field.velocity(d[o], d[o + 1], d[o + 2], tn, u);
        const k = (0.6 * U) / I;
        d[o] += (u[0] + d[o + 3] * k) * h;
        d[o + 1] += (u[1] + d[o + 4] * k) * h;
        d[o + 2] += (u[2] + d[o + 5] * k) * h;
        const gy = this.field.height(d[o], d[o + 2]);
        if (d[o + 1] < gy) d[o + 1] = gy;
        d[o + 6] = r + gro * U * h;
        d[o + 3] *= dec;
        d[o + 4] *= dec;
        d[o + 5] *= dec;
      }
      if (this.record && Math.round((tn - this.world.t0) / (dt * this.every)) % this.recEvery === 0 && this.nd) {
        const f = new Float32Array(1 + this.nd * 8);
        f[0] = tn;
        for (let i = 0; i < this.nd; i++) {
          for (let k = 0; k < 7; k++) f[1 + 8 * i + k] = d[i * DS + k];
          f[8 + 8 * i] = d[i * DS + 8];
        }
        this.rec.push(f);
      }
      this._box();
    } else if (this.nd) {
      this.d.fill(0);
      this.nd = 0;
    }
    this._stats(tn);
  }
  _stats(t) {
    const F = this.field,
      s = this.stats,
      u = this.u,
      y = F.height(F.cx, F.cz) + F.refHeight;
    F.velocity(F.cx, y, F.cz, t, u);
    s[0] = u[0];
    s[1] = u[1];
    s[2] = u[2];
    F.gust(F.cx, F.cz, t, u);
    s[3] = Math.hypot(u[0], u[1], u[2]);
    this.momentum(u);
    s[4] = u[0];
    s[5] = u[1];
    s[6] = u[2];
    s[7] = this.nd;
    if (this.grid) fillGrid(this, this.grid, t);
  }
  sampleGrid(t = this.world.t, n = [16, 6, 16], bounds = this.params.bounds, grid) {
    return fillGrid(this, grid || makeGrid(normBounds(bounds), n), t);
  }
  wgsl() {
    return airWGSL(this.params);
  }
  save() {
    return {
      d: this.d.slice(0, this.nd * DS),
      nextId: this.nextId,
      acc: this.acc,
      ticks: this.ticks,
      injected: this.injected,
      stats: this.stats.slice(),
      rec: this.rec.mark(),
      grid: this.grid ? this.grid.data.slice() : null,
    };
  }
  load(s) {
    this.d.fill(0);
    this.d.set(s.d);
    this.nd = s.d.length / DS;
    this._box();
    this.nextId = s.nextId;
    this.acc = s.acc;
    this.ticks = s.ticks;
    this.injected = s.injected;
    this.stats.set(s.stats);
    this.rec.reset(s.rec);
    if (this.grid) this.grid.data.set(s.grid);
  }
  finish(clip) {
    let n = 0;
    const rec = this.rec.all();
    for (const f of rec) n += (f.length - 1) / 8;
    const times = new Float32Array(rec.length),
      start = new Uint32Array(rec.length + 1),
      dist = new Float32Array(n * 8);
    rec.forEach((f, i) => {
      times[i] = f[0];
      dist.set(f.subarray(1), start[i] * 8);
      start[i + 1] = start[i] + (f.length - 1) / 8;
    });
    clip.extra.air = {
      version: 1,
      field: { ...this.params },
      dt: this.recEvery * this.every * this.world.dt,
      times,
      start,
      dist,
    };
    return clip.extra.air;
  }
}

function makeGrid(b, n) {
  const [nx, ny, nz] = n;
  return {
    data: new Float32Array(nx * ny * nz * 4),
    meta: {
      origin: [b[0], b[1], b[2]],
      size: [b[3] - b[0], b[4] - b[1], b[5] - b[2]],
      n: [nx, ny, nz],
      layout: 'xyzw per cell centre, index ((k*ny+j)*nx+i)*4; xyz m/s, w height above ground',
    },
  };
}
function fillGrid(air, G, t) {
  const { origin: o, size: s, n } = G.meta,
    d = G.data;
  let q = 0;
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++, q += 4) {
        const x = o[0] + ((i + 0.5) * s[0]) / n[0],
          y = o[1] + ((j + 0.5) * s[1]) / n[1],
          z = o[2] + ((k + 0.5) * s[2]) / n[2],
          v = TMP;
        air.velocity(x, y, z, t, v);
        d[q] = v[0];
        d[q + 1] = v[1];
        d[q + 2] = v[2];
        d[q + 3] = y - air.field.height(x, z);
      }
  return G;
}
const TMP = new Float64Array(3);

export function makeAirSampler(extra, heightFn) {
  const field = new AmbientField(extra.field, heightFn),
    T = extra.times,
    S = extra.start,
    D = extra.dist,
    rho = extra.field.rho;
  const cur = new Float64Array(256 * DS),
    gap = extra.dt * 1.5;
  let nc = 0,
    last = NaN;
  const seek = (t) => {
    last = t;
    nc = 0;
    if (!T.length) return;
    let lo = 0,
      hi = T.length - 1;
    if (t < T[0] - gap || t > T[hi] + gap) return;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (T[m] <= t) lo = m;
      else hi = m - 1;
    }
    const a = lo,
      b = a + 1 < T.length && T[a + 1] - T[a] < gap ? a + 1 : -1;
    const u = b >= 0 ? Math.max(0, (t - T[a]) / (T[b] - T[a])) : 0;
    const put = (ia, ib, w, fade) => {
      if (nc >= 256) return;
      const o = nc++ * DS;
      for (let k = 0; k < 7; k++) cur[o + k] = (D[ia + k] + (D[ib + k] - D[ia + k]) * w) * (k >= 3 && k < 6 ? fade : 1);
    };
    if (t < T[0]) return;
    const fadeOut = b >= 0 ? 1 - u : Math.max(0, 1 - (t - T[a]) / extra.dt);
    for (let i = S[a]; i < S[a + 1]; i++) {
      let m = -1;
      if (b >= 0)
        for (let j = S[b]; j < S[b + 1]; j++)
          if (D[8 * j + 7] === D[8 * i + 7]) {
            m = j;
            break;
          }
      m >= 0 ? put(8 * i, 8 * m, u, 1) : put(8 * i, 8 * i, 0, fadeOut);
    }
    if (b >= 0)
      for (let j = S[b]; j < S[b + 1]; j++) {
        let m = false;
        for (let i = S[a]; i < S[a + 1]; i++)
          if (D[8 * j + 7] === D[8 * i + 7]) {
            m = true;
            break;
          }
        if (!m) put(8 * j, 8 * j, 0, u);
      }
  };
  const sampler = {
    field,
    ambient: (x, y, z, t, out = [0, 0, 0]) => field.velocity(x, y, z, t, out),
    velocity(x, y, z, t, out = [0, 0, 0]) {
      if (t !== last) seek(t);
      field.velocity(x, y, z, t, out);
      for (let i = 0; i < nc; i++) addDist(cur, i * DS, x, y, z, rho, out);
      return out;
    },
    sampleGrid: (t, n = [16, 6, 16], bounds = field.bounds, grid) =>
      fillGrid(sampler, grid || makeGrid(normBounds(bounds), n), t),
    wgsl: () => airWGSL(extra.field),
  };
  return sampler;
}

const wf = (v) => {
  const s = (+v).toPrecision(9);
  return /[.e]/.test(s) ? s.replace(/(\.\d*?)0+(e|$)/, '$1$2').replace(/\.(e|$)/, '.0$1') : s + '.0';
};
const v3 = (a, b, c) => `vec3f(${wf(a)},${wf(b)},${wf(c)})`;

export function airWGSL(p) {
  const F = new AmbientField(p),
    M = p.modes,
    G = p.gusts,
    O = p.obst,
    no = Math.min(O.length / 3, 64);
  let body = '';
  for (let o = 0; o < M.length; o += MS) {
    const K = v3(M[o], M[o + 1], M[o + 2]),
      A = v3(M[o + 3], M[o + 4], M[o + 5]),
      ph = `${wf(M[o + 6] + Math.PI / 2)} + ${wf(M[o + 7])}*t`;
    if (o / MS < p.nh) body += `  v += tf*airSin(dot(${K}, q) + ${ph})*${A};\n`;
    else
      body += `  { let k = ${K}; let th = dot(k.xz, q.xz) + ${ph}; let ca = airSin(th + k.y*q.y); let cb = airSin(th - k.y*q.y); let c = ca+cb; v += tf*vec3f(c, ca-cb, c)*${A}; }\n`;
  }
  let gb = '';
  for (let o = 0; o < G.length; o += GS)
    gb += `  { let s = airSin(3.14159265*clamp((tl - ${wf(G[o])})*${wf(G[o + 1])}, 0.0, 1.0)); g += s*s*${v3(G[o + 2], G[o + 3], G[o + 4])}; }\n`;
  let decl = '',
    ob = '';
  if (no) {
    decl = `const AIR_OBST = array<vec3f, ${no}>(${Array.from({ length: no }, (_, i) => v3(O[3 * i], O[3 * i + 1], O[3 * i + 2])).join(',')});\n`;
    const gk = (WAKE_G * 16) / p.wakeLen;
    ob = `  var ob = AIR_OBST; var ps = 0.0; var pn = 0.0;
  for (var i = 0; i < ${no}; i++) {
    let d = (p.xz - ob[i].xy) / ob[i].z; let s = dot(d, e); let n = d.y*e.x - d.x*e.y; let r2 = s*s+n*n;
    if (r2 < 1.0) { return vec3f(0.0); }
    if (r2 < 36.0) { let w = 1.0-r2/36.0; let F = ${wf(WN)}*w*w/r2; let F1 = -${wf(WN)}*(w/18.0/r2 + w*w/(r2*r2)); ps -= F+2.0*n*n*F1; pn += 2.0*s*n*F1; }
    let L = ${wf(p.wakeLen)};
    if (s > 0.0 && s < L) { let u = s/L; let b2 = ${wf(WAKE_W0 ** 2)} + ${wf(gk)}*s; let qq = n*n/b2;
      if (qq < 1.0) { let w = 1.0-u; let w2 = w*w; let w9 = w2*w2*w2*w2*w; let D0 = ${wf(p.wakeDef * WNORM)}; let D = D0*u*u*w9*w; let dD = D0*2.0*u*w9*(1.0-6.0*u)/L;
        let m = 1.0-qq; let P = m*m*m; let P1 = -3.0*m*m; ps -= D*(P+2.0*qq*P1); pn += n*(dD*P - D*P1*qq*${wf(gk)}/b2); } }
  }
  let us = dot(v.xz, e); v.x += us*(ps*e.x - pn*e.y); v.z += us*(ps*e.y + pn*e.x);
`;
  }
  return `fn airSin(th: f32) -> f32 { let c = th*0.159154943; var a = c - floor(c); if (a >= 0.5) { a -= 1.0; } let s = 8.0*a - 16.0*a*abs(a); return s + 0.225*(s*abs(s) - s); }
${decl}fn airAmbient(p: vec3f, h: f32, t: f32) -> vec3f {
  let e = vec2f(${wf(p.ex)}, ${wf(p.ez)});
  let prof = select(0.0, log(max(h, ${wf(p.z0)})/${wf(p.z0)})*${wf(F.profK)}, h > ${wf(p.z0)});
  let tl = t - dot(p.xz - vec2f(${wf(F.cx)}, ${wf(F.cz)}), e)/${wf(p.adv)};
  var g = vec3f(0.0);
${gb}  var v = (${v3(p.wx, p.wy, p.wz)} + g)*prof;
  let tf = select(0.0, 1.0, h > 0.0);
  let q = vec3f(p.x - e.x*${wf(p.U)}*t, h, p.z - e.y*${wf(p.U)}*t);
${body}${ob}  return v;
}
fn airDisturbance(p: vec3f, c: vec3f, r: f32, imp: vec3f) -> vec3f {
  let d = p - c; let iR2 = 0.25/(r*r); let q2 = dot(d,d)*iR2; if (q2 >= 1.0) { return vec3f(0.0); }
  let m = 1.0-q2; let k = m*m*${wf(0.5 / (p.rho * CORE))}/(r*r*r);
  return k*((2.0-8.0*q2)*imp + 6.0*iR2*dot(d,imp)*d);
}
`;
}

export class Log {
  constructor() {
    this.tail = [];
    this.head = null;
    this.base = 0;
  }
  push(v) {
    this.tail.push(v);
  }
  mark() {
    if (this.tail.length) {
      this.head = { prev: this.head, items: this.tail };
      this.base += this.tail.length;
      this.tail = [];
    }
    return this.head;
  }
  reset(m) {
    this.head = m;
    this.tail = [];
    this.base = 0;
    for (let c = m; c; c = c.prev) this.base += c.items.length;
  }
  all() {
    const ch = [];
    for (let c = this.head; c; c = c.prev) ch.push(c.items);
    const o = [];
    for (let i = ch.length - 1; i >= 0; i--) for (const v of ch[i]) o.push(v);
    for (const v of this.tail) o.push(v);
    return o;
  }
}
