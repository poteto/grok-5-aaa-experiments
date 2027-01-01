const TAU = Math.PI * 2,
  G = 9.81;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export function waveNumber(T, h) {
  const w = TAU / T,
    mu = (w * w * h) / G;
  let k = (mu + Math.pow(mu, 1.986) * Math.exp(-1.863 - 1.198 * Math.pow(mu, 1.366))) / Math.sqrt(Math.tanh(mu));
  for (let i = 0; i < 4; i++) {
    const c = Math.cosh(k);
    k = (k * k + mu * c * c) / (k + 0.5 * Math.sinh(2 * k));
  }
  return k / h;
}

function solveBasis(g, sig, d, iters) {
  const { nx, ny, nz } = g,
    N = nx * ny * nz,
    sx = 1,
    sy = nx,
    sz = nx * ny;
  const wx = new Float64Array(N),
    wy = new Float64Array(N),
    wz = new Float64Array(N);
  const diag = new Float64Array(N),
    b = new Float64Array(N);
  const face = (i, j) => {
    const a = sig[i],
      c = sig[j];
    return a + c > 0 ? (2 * a * c) / (a + c) : 0;
  };
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const q = i + sy * j + sz * k;
        if (i < nx - 1) {
          const w = face(q, q + sx);
          wx[q] = w;
          diag[q] += w;
          diag[q + sx] += w;
          b[q] += w * d[0];
          b[q + sx] -= w * d[0];
        } else if (d[0]) {
          const w = 2 * sig[q];
          diag[q] += w;
          b[q] += sig[q] * d[0];
        }
        if (i === 0 && d[0]) {
          diag[q] += 2 * sig[q];
          b[q] -= sig[q] * d[0];
        }
        if (j < ny - 1) {
          const w = face(q, q + sy);
          wy[q] = w;
          diag[q] += w;
          diag[q + sy] += w;
          b[q] += w * d[1];
          b[q + sy] -= w * d[1];
        }
        if (k < nz - 1) {
          const w = face(q, q + sz);
          wz[q] = w;
          diag[q] += w;
          diag[q + sz] += w;
          b[q] += w * d[2];
          b[q + sz] -= w * d[2];
        } else if (d[2]) {
          diag[q] += 2 * sig[q];
          b[q] += sig[q] * d[2];
        }
        if (k === 0 && d[2]) {
          diag[q] += 2 * sig[q];
          b[q] -= sig[q] * d[2];
        }
      }
  const x = new Float64Array(N),
    r = Float64Array.from(b),
    p = new Float64Array(N),
    Ap = new Float64Array(N),
    inv = new Float64Array(N);
  for (let q = 0; q < N; q++) inv[q] = diag[q] > 1e-9 ? 1 / diag[q] : 0;
  let rz = 0,
    r0 = 0;
  for (let q = 0; q < N; q++) {
    p[q] = r[q] * inv[q];
    rz += r[q] * p[q];
    r0 += r[q] * r[q];
  }
  for (let it = 0; it < iters && rz > 0; it++) {
    for (let q = 0; q < N; q++) Ap[q] = diag[q] * p[q];
    for (let q = 0; q < N; q++) {
      let w = wx[q];
      if (w) {
        Ap[q] -= w * p[q + sx];
        Ap[q + sx] -= w * p[q];
      }
      w = wy[q];
      if (w) {
        Ap[q] -= w * p[q + sy];
        Ap[q + sy] -= w * p[q];
      }
      w = wz[q];
      if (w) {
        Ap[q] -= w * p[q + sz];
        Ap[q + sz] -= w * p[q];
      }
    }
    let pAp = 0;
    for (let q = 0; q < N; q++) pAp += p[q] * Ap[q];
    if (pAp <= 0) break;
    const al = rz / pAp;
    let rz2 = 0,
      rr = 0;
    for (let q = 0; q < N; q++) {
      x[q] += al * p[q];
      r[q] -= al * Ap[q];
      rr += r[q] * r[q];
      rz2 += r[q] * r[q] * inv[q];
    }
    if (rr < 1e-8 * r0) break;
    const be = rz2 / rz;
    rz = rz2;
    for (let q = 0; q < N; q++) p[q] = r[q] * inv[q] + be * p[q];
  }
  const u = new Float32Array(N * 3);
  let div2 = 0,
    cnt = 0,
    ref = 0,
    nref = 0;
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const q = i + sy * j + sz * k;
        if (sig[q] <= 0) continue;
        const xp = i < nx - 1 ? wx[q] * (x[q + 1] - x[q] + d[0]) : d[0] ? 2 * sig[q] * -x[q] + sig[q] * d[0] : 0;
        const xm = i > 0 ? wx[q - 1] * (x[q] - x[q - 1] + d[0]) : d[0] ? 2 * sig[q] * x[q] + sig[q] * d[0] : 0;
        const yp = j < ny - 1 ? wy[q] * (x[q + sy] - x[q] + d[1]) : 0;
        const ym = j > 0 ? wy[q - sy] * (x[q] - x[q - sy] + d[1]) : 0;
        const zp = k < nz - 1 ? wz[q] * (x[q + sz] - x[q] + d[2]) : d[2] ? 2 * sig[q] * -x[q] + sig[q] * d[2] : 0;
        const zm = k > 0 ? wz[q - sz] * (x[q] - x[q - sz] + d[2]) : d[2] ? 2 * sig[q] * x[q] + sig[q] * d[2] : 0;
        const hs = 0.5 / Math.max(sig[q], 0.5);
        u[3 * q] = hs * (xp + xm);
        u[3 * q + 1] = hs * (yp + ym);
        u[3 * q + 2] = hs * (zp + zm);
        const dv = xp - xm + yp - ym + zp - zm;
        div2 += dv * dv;
        cnt++;
        if (j === ny - 1) {
          ref += u[3 * q] * d[0] + u[3 * q + 2] * d[2];
          nref++;
        }
      }
  const s = nref && ref / nref > 0.5 ? nref / ref : 1;
  for (let q = 0; q < N * 3; q++) u[q] *= s;
  return { u, rmsDiv: Math.sqrt(div2 / Math.max(cnt, 1)) };
}

function extrude(g, sig, u, passes = 3) {
  const { nx, ny, nz } = g,
    N = nx * ny * nz,
    st = [1, -1, nx, -nx, nx * ny, -nx * ny];
  const filled = new Uint8Array(N);
  for (let q = 0; q < N; q++) filled[q] = sig[q] > 0.25 ? 1 : 0;
  for (let pass = 0; pass < passes; pass++) {
    const add = [];
    for (let q = 0; q < N; q++) {
      if (filled[q]) continue;
      let a = 0,
        b = 0,
        c = 0,
        n = 0;
      for (const o of st) {
        const m = q + o;
        if (m >= 0 && m < N && filled[m]) {
          a += u[3 * m];
          b += u[3 * m + 1];
          c += u[3 * m + 2];
          n++;
        }
      }
      if (n) add.push(q, a / n, b / n, c / n);
    }
    for (let i = 0; i < add.length; i += 4) {
      const q = add[i];
      u[3 * q] = add[i + 1];
      u[3 * q + 1] = add[i + 2];
      u[3 * q + 2] = add[i + 3];
      filled[q] = 1;
    }
  }
}

const ES = 16;

function evalEl(E, o, x, y, z, out) {
  const dx = x - E[o + 1],
    dy = y - E[o + 2],
    dz = z - E[o + 3],
    cut = E[o + 4];
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= cut * cut) return;
  const type = E[o];
  if (type === 0) {
    const ih = E[o + 8],
      d = Math.sqrt(d2),
      r = d * ih,
      X = dx * ih,
      Y = dy * ih,
      Z = dz * ih;
    const wx = E[o + 5],
      wy = E[o + 6],
      wz = E[o + 7];
    let f = 1 - r;
    f *= f;
    f *= f;
    const a = 2 * (1 + 4 * r) - 40 * r * r,
      c = 30 * (X * wx + Y * wy + Z * wz);
    out[0] += f * (a * wx + c * X);
    out[1] += f * (a * wy + c * Y);
    out[2] += f * (a * wz + c * Z);
  } else if (type === 1) {
    const ax = x - E[o + 5],
      ay = y - E[o + 6],
      az = z - E[o + 7],
      bx = x - E[o + 8],
      by = y - E[o + 9],
      bz = z - E[o + 10];
    const sx = ax - bx,
      sy = ay - by,
      sz = az - bz;
    const cx = ay * bz - az * by,
      cy = az * bx - ax * bz,
      cz = ax * by - ay * bx;
    const core = E[o + 12],
      la = 1 / Math.sqrt(ax * ax + ay * ay + az * az + core * 0.25),
      lb = 1 / Math.sqrt(bx * bx + by * by + bz * bz + core * 0.25);
    const fade = 1 - d2 / (cut * cut);
    const k =
      (E[o + 11] *
        (sx * (ax * la - bx * lb) + sy * (ay * la - by * lb) + sz * (az * la - bz * lb)) *
        Math.min(1, fade * 2)) /
      (4 * Math.PI * (cx * cx + cy * cy + cz * cz + core * (sx * sx + sy * sy + sz * sz) + 1e-12));
    out[0] += k * cx;
    out[1] += k * cy;
    out[2] += k * cz;
  } else {
    const R = E[o + 8],
      d = Math.max(Math.sqrt(d2), R),
      id = 1 / Math.max(Math.sqrt(d2), 1e-6);
    const nx = dx * id,
      ny = dy * id,
      nz = dz * id,
      q = R / d;
    const t = clamp((cut - d) / (cut - R), 0, 1),
      fade = t * t * (3 - 2 * t);
    const k = 0.5 * q * q * q * Math.min(1, fade * 3) * E[o + 9];
    const vx = E[o + 5],
      vy = E[o + 6],
      vz = E[o + 7],
      vn = 3 * (vx * nx + vy * ny + vz * nz);
    out[0] += k * (vn * nx - vx);
    out[1] += k * (vn * ny - vy);
    out[2] += k * (vn * nz - vz);
  }
}

export class Flow {
  constructor(world, stat, cfg = {}) {
    this.world = world;
    this.stat = stat;
    this.cfg = {
      current: [0.06, 0, 0],
      waves: [{ period: 8, amplitude: 0.2, heading: 0, phase: 0 }],
      turbulence: 0.12,
      roughness: 0.0,
      ...cfg,
    };
    this.E = new Float64Array(ES * 1024);
    this.nE = 0;
    this.t = 0;
    this.sources = [];
    this.jets = [];
    this._u = [0, 0, 0];
    this.bed = null;
  }
  set(cfg) {
    Object.assign(this.cfg, cfg);
  }
  build(movers, t0, t1) {
    this.ambient(movers);
    this.buildSources(movers, t0, t1);
  }
  ambient(movers) {
    this.live = movers.filter((m) => !m.hist);
    const c = this.cfg,
      W = this.world,
      st = this.stat,
      B = W.bounds;
    this.z0 = c.bedY ?? (st.hf ? this._meanBed() : B.min[1]);
    this.h = c.depth ?? Math.max(1, (W.surfaceY ?? 0) - this.z0);
    this.waves = (c.waves || []).map((w, i) => {
      let T = w.period;
      if (W.loop) T = W.duration / Math.max(1, Math.round(W.duration / T));
      const om = TAU / T,
        k = waveNumber(T, this.h),
        s = Math.sinh(k * this.h);
      return {
        om,
        k,
        amp: (w.amplitude * om) / s,
        cx: Math.cos(w.heading || 0),
        cz: Math.sin(w.heading || 0),
        ph: w.phase || 0,
        T,
      };
    });
    this.wt = new Float64Array(this.waves.length);
    const cur = c.current || [0, 0, 0];
    this.Uc = Math.hypot(cur[0], cur[2]);
    this.cdx = this.Uc ? cur[0] / this.Uc : 1;
    this.cdz = this.Uc ? cur[2] / this.Uc : 0;
    this.cy = cur[1];
    this.ub = this.waves.reduce((a, w) => a + w.amp, 0);
    const modes = [
      [0.8, 0.5, 0.3, 1.7],
      [-0.4, 0.7, 0.6, 0.9],
      [0.2, -0.6, -0.75, 2.6],
      [-0.7, -0.2, 0.68, 0.55],
    ];
    this.turb =
      c.turbulence > 0
        ? modes.map((m, i) => {
            let kk = Math.hypot(m[0], m[1], m[2]);
            const K = [m[0] / kk, m[1] / kk, m[2] / kk];
            let D = [K[2], 0.3 * (i % 2 ? 1 : -1), -K[0]];
            const dp = D[0] * K[0] + D[1] * K[1] + D[2] * K[2];
            D = D.map((v, q) => v - dp * K[q]);
            const dl = Math.hypot(...D);
            const kw = TAU / m[3];
            let om = 0.5 + 0.37 * i;
            if (W.loop) om = (TAU * Math.max(1, Math.round((om * W.duration) / TAU))) / W.duration;
            return {
              kx: K[0] * kw,
              ky: K[1] * kw,
              kz: K[2] * kw,
              dx: D[0] / dl,
              dy: D[1] / dl,
              dz: D[2] / dl,
              om,
              ph: i * 1.9,
              a: 0.6,
            };
          })
        : [];
    this.turbAmp = (c.turbulence || 0) * (this.Uc + 0.5 * this.ub);
    this._buildGrid();
  }
  buildSources(movers, t0, t1) {
    this._buildSources(movers, t0, t1);
    if (!this.bn) this._buildBins();
    this.at(0);
  }
  _meanBed() {
    const H = this.stat.hf.heights;
    const s = Array.from(H).sort((a, b) => a - b);
    return s[Math.floor(s.length * 0.2)];
  }
  _buildGrid() {
    const st = this.stat,
      c = this.cfg,
      B = this.world.bounds;
    this.g = null;
    this.rmsDiv = 0;
    if (c.obstruct === false || (!st.shapes.length && !st.fields.length && !st.hf)) return;
    const ext = [B.max[0] - B.min[0], B.max[1] - B.min[1], B.max[2] - B.min[2]];
    const pad = c.padding ?? 0.12 * Math.max(ext[0], ext[2]);
    const maxCells = c.flowCells ?? 28000;
    const ex = ext[0] + 2 * pad,
      ez = ext[2] + 2 * pad,
      ey = ext[1];
    const cell = c.flowCell ?? Math.cbrt((ex * ey * ez) / maxCells);
    const nx = Math.ceil(ex / cell),
      ny = Math.max(4, Math.ceil(ey / cell)),
      nz = Math.ceil(ez / cell);
    const g = { nx, ny, nz, cell, inv: 1 / cell, ox: B.min[0] - pad, oy: B.min[1], oz: B.min[2] - pad };
    const N = nx * ny * nz,
      sig = new Float32Array(N);
    const porous = c.porous || [];
    let any = false;
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < ny; j++) {
          const x = g.ox + (i + 0.5) * cell,
            y = g.oy + (j + 0.5) * cell,
            z = g.oz + (k + 0.5) * cell;
          let s = clamp(0.5 + st.dist(x, y, z) / (1.5 * cell), 0, 1);
          if (s < 0.05) s = 0;
          for (const P of porous) {
            const dd = Math.hypot(x - P.center[0], y - P.center[1], z - P.center[2]);
            if (dd < P.radius) s *= P.mobility ?? 0.7;
          }
          sig[i + nx * j + nx * ny * k] = s;
          if (s < 1) any = true;
        }
    if (!any) return;
    const it = c.flowIters ?? 220;
    const bx = solveBasis(g, sig, [1, 0, 0], it),
      bz = solveBasis(g, sig, [0, 0, 1], it);
    this.rmsDiv = Math.max(bx.rmsDiv, bz.rmsDiv);
    const S = new Float32Array(N);
    let bc = { u: new Float32Array(N * 3) };
    if (this.Uc > 0 && c.shelter !== 0) {
      const steps = Math.ceil(((c.wakeLength ?? 3) * 2.5) / cell),
        dec = Math.exp(-cell / (c.wakeLength ?? 3));
      for (let k = 0; k < nz; k++)
        for (let i = 0; i < nx; i++)
          for (let j = 0; j < ny; j++) {
            const q = i + nx * j + nx * ny * k;
            if (!sig[q]) continue;
            let s = 0,
              w = 1;
            for (let m = 1; m <= steps; m++) {
              const ii = Math.round(i - this.cdx * m),
                kk = Math.round(k - this.cdz * m);
              if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) break;
              w *= dec;
              if (w <= s) break;
              const o = (1 - sig[ii + nx * j + nx * ny * kk]) * w * (c.shelter ?? 1);
              if (o > s) s = o;
            }
            S[q] = s;
          }
      const sig2 = sig.map((v, q) => v * (1 - 0.7 * S[q]));
      bc = solveBasis(g, sig2, [this.cdx, 0, this.cdz], it);
      extrude(g, sig, bc.u);
    }
    extrude(g, sig, bx.u);
    extrude(g, sig, bz.u);
    const F = new Float32Array(N * 10);
    for (let q = 0; q < N; q++) {
      F[q * 10] = bx.u[3 * q];
      F[q * 10 + 1] = bx.u[3 * q + 1];
      F[q * 10 + 2] = bx.u[3 * q + 2];
      F[q * 10 + 3] = bz.u[3 * q];
      F[q * 10 + 4] = bz.u[3 * q + 1];
      F[q * 10 + 5] = bz.u[3 * q + 2];
      F[q * 10 + 6] = bc.u[3 * q] * this.Uc;
      F[q * 10 + 7] = bc.u[3 * q + 1] * this.Uc;
      F[q * 10 + 8] = bc.u[3 * q + 2] * this.Uc;
      F[q * 10 + 9] = S[q];
    }
    if (this.Uc > 0 && c.shelter === 0)
      for (let q = 0; q < N; q++)
        for (let a = 0; a < 3; a++)
          F[q * 10 + 6 + a] = this.Uc * (this.cdx * bx.u[3 * q + a] + this.cdz * bz.u[3 * q + a]);
    g.F = F;
    this.g = g;
  }
  setClock(t) {
    this.t = t;
    for (let i = 0; i < this.waves.length; i++) this.wt[i] = this.waves[i].om * t + this.waves[i].ph;
  }
  base(x, y, z, out) {
    let ux = 0,
      uy = 0,
      uz = 0;
    const zz = clamp(y - this.z0, 0, this.h),
      W = this.waves;
    for (let i = 0; i < W.length; i++) {
      const w = W[i],
        kz = w.k * zz,
        ps = this.wt[i] - w.k * (x * w.cx + z * w.cz);
      const e = Math.exp(kz),
        uh = w.amp * 0.5 * (e + 1 / e) * Math.cos(ps);
      ux += uh * w.cx;
      uz += uh * w.cz;
      uy -= w.amp * 0.5 * (e - 1 / e) * Math.sin(ps);
    }
    let cxs = this.Uc * this.cdx,
      cys = 0,
      czs = this.Uc * this.cdz,
      sh = 0;
    const g = this.g;
    if (g) {
      let fx = (x - g.ox) * g.inv - 0.5,
        fy = (y - g.oy) * g.inv - 0.5,
        fz = (z - g.oz) * g.inv - 0.5;
      if (fx > 0 && fz > 0 && fy < g.ny - 1 && fx < g.nx - 1 && fz < g.nz - 1) {
        if (fy < 0) fy = 0;
        const i = fx | 0,
          j = fy | 0,
          k = fz | 0;
        fx -= i;
        fy -= j;
        fz -= k;
        const F = g.F,
          sy = g.nx * 10,
          sz = sy * g.ny,
          q0 = (i + g.nx * j + g.nx * g.ny * k) * 10;
        let vx = 0,
          vy = 0,
          vz = 0;
        for (let m = 0; m < 8; m++) {
          const wgt = (m & 1 ? fx : 1 - fx) * (m & 2 ? fy : 1 - fy) * (m & 4 ? fz : 1 - fz);
          const q = q0 + (m & 1) * 10 + (m & 2 ? sy : 0) + (m & 4 ? sz : 0),
            a = wgt * ux,
            c = wgt * uz;
          vx += a * F[q] + c * F[q + 3] + wgt * F[q + 6];
          vy += a * F[q + 1] + c * F[q + 4] + wgt * F[q + 7];
          vz += a * F[q + 2] + c * F[q + 5] + wgt * F[q + 8];
          sh += wgt * F[q + 9];
        }
        ux = vx;
        uy += vy;
        uz = vz;
        cxs = cys = czs = 0;
      }
    }
    ux += cxs;
    uy += cys + this.cy;
    uz += czs;
    const ta = this.turbAmp + 0.3 * this.Uc * sh;
    if (ta > 0)
      for (let i = 0; i < this.turb.length; i++) {
        const m = this.turb[i],
          s = ta * m.a * Math.sin(m.kx * x + m.ky * y + m.kz * z - m.om * this.t + m.ph);
        ux += s * m.dx;
        uy += s * m.dy;
        uz += s * m.dz;
      }
    out[0] = ux;
    out[1] = uy;
    out[2] = uz;
    return out;
  }
  excursion(t) {
    let x = 0,
      z = 0;
    for (const w of this.waves) {
      const s = (w.amp * Math.sin(w.om * t + w.ph)) / w.om;
      x += s * w.cx;
      z += s * w.cz;
    }
    return [x, 0, z];
  }
  _buildSources(movers, t0, t1) {
    this.sources = [];
    const P = new Float64Array(9),
      Q = new Float64Array(9);
    movers.forEach((m, mi) => {
      const gain = m.wake ?? 1;
      if (gain <= 0 || !m.hist) return;
      const groups = new Map();
      m.parts.forEach((p, pi) => {
        const kind = p.flow ?? (p.shape === 'wing' ? 'wing' : 'body');
        if (kind === 'none') return;
        if (kind === 'wing') {
          const key = p.group ?? p.side ?? 1;
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(pi);
          return;
        }
        const s = m.shapes[pi];
        const R = s.kind === 0 ? s.hr : Math.cbrt(s.hr * s.hu * s.hf);
        const L = p.bodyLength ?? (s.kind === 0 ? 2 * (s.hf + s.hr) : 2 * s.hf);
        const src = { kind: 'body', m, mi, pi, gain, R: p.flowRadius ?? R, L, slender: clamp((2.4 * R) / L, 0.4, 1) };
        if (kind === 'wake') {
          src.rate = 0;
          const ev = [];
          let acc = 0,
            side = 1;
          const h = 1 / 30;
          m.hist(pi, t0, P);
          let px = P[0],
            py = P[1],
            pz = P[2];
          for (let t = t0 + h; t <= t1; t += h) {
            m.hist(pi, t, P);
            const dx = P[0] - px,
              dy = P[1] - py,
              dz = P[2] - pz,
              d = Math.hypot(dx, dy, dz);
            px = P[0];
            py = P[1];
            pz = P[2];
            if (d > 5 * L) continue;
            acc += d;
            if (acc > 0.35 * L) {
              acc = 0;
              side = -side;
              const sp = d / h,
                fx = dx / d,
                fy = dy / d,
                fz = dz / d;
              let sx = fz,
                sz = -fx;
              const sl = Math.hypot(sx, sz) || 1;
              sx /= sl;
              sz /= sl;
              const c = Math.cos(0.44),
                sn = Math.sin(0.44) * side;
              ev.push({
                t,
                x: P[0] - fx * L * 0.5,
                y: P[1] - fy * L * 0.5,
                z: P[2] - fz * L * 0.5,
                ax: -fx * c + sx * sn,
                ay: -fy * c,
                az: -fz * c + sz * sn,
                sx: sx * side,
                sz: sz * side,
                U: sp * (p.wakeSpeed ?? 0.15) * gain,
                sp,
              });
            }
          }
          src.ev = ev;
          src.life = Math.min(4, (6 * L) / Math.max(0.1, L));
          src.decay = 3;
        }
        this.sources.push(src);
      });
      for (const [, pis] of groups) this.sources.push(this._wingSource(m, mi, pis, gain, t0, t1));
    });
    this.emitters.forEach((e) => {
      if (!e.track) return;
      const ev = [],
        rate = e.rate ?? 12;
      for (let n = Math.floor(t0 * rate); n <= t1 * rate; n++) {
        const t = n / rate,
          v = e.track(t),
          sp = Math.hypot(v[3], v[4], v[5]);
        if (sp > 1e-3)
          ev.push({
            t,
            x: v[0],
            y: v[1],
            z: v[2],
            ax: v[3] / sp,
            ay: v[4] / sp,
            az: v[5] / sp,
            U: sp * (e.strength ?? 1),
            r: v[6] || 0.05,
          });
      }
      this.sources.push({ kind: 'jet', ev, life: e.life ?? 1.5, rate });
    });
  }
  _wingLoad(src, t) {
    const { m, pis } = src,
      h = 0.05,
      P = src._p,
      Q = src._q;
    let area = 0,
      gs = 0,
      cx = 0,
      cy = 0,
      cz = 0,
      vx = 0,
      vy = 0,
      vz = 0,
      nx = 0,
      ny = 0,
      nz = 0,
      wsum = 0,
      span = 0;
    let bvx = 0,
      bvy = 0,
      bvz = 0;
    if (src.body !== undefined) {
      m.hist(src.body, t - h, P);
      m.hist(src.body, t + h, Q);
      bvx = (Q[0] - P[0]) / (2 * h);
      bvy = (Q[1] - P[1]) / (2 * h);
      bvz = (Q[2] - P[2]) / (2 * h);
    }
    let heave = 0;
    pis.forEach((pi, q) => {
      const p = m.parts[pi];
      m.hist(pi, t - h, P);
      m.hist(pi, t + h, Q);
      let Vx = (Q[0] - P[0]) / (2 * h),
        Vy = (Q[1] - P[1]) / (2 * h),
        Vz = (Q[2] - P[2]) / (2 * h);
      if (Math.abs(Vx) + Math.abs(Vy) + Math.abs(Vz) > 30) {
        Vx = Vy = Vz = 0;
      }
      m.hist(pi, t, P);
      const a = p.span * p.chord,
        vf = Vx * P[3] + Vy * P[4] + Vz * P[5];
      const vg = Vx * P[6] + Vy * P[7] + Vz * P[8];
      const hx = Vx - bvx,
        hy = Vy - bvy,
        hz = Vz - bvz,
        hv = hx * P[6] + hy * P[7] + hz * P[8];
      const V = Math.hypot(Vx, Vy, Vz) + 1e-6;
      const vn = src.body !== undefined ? (1 - src.feather) * hv - src.glide * Math.abs(vf) : vg;
      const g = Math.PI * p.chord * clamp(vn, -0.35 * V, 0.35 * V) * src.lift;
      const wq = src.wq[q];
      area += a;
      span += p.span;
      gs += g * wq;
      heave += hv * wq;
      const w = wq + 1e-9;
      wsum += w;
      cx += P[0] * w;
      cy += P[1] * w;
      cz += P[2] * w;
      vx += Vx * w;
      vy += Vy * w;
      vz += Vz * w;
      nx += hv * wq * P[6] + 1e-6 * g * P[6];
      ny += hv * wq * P[7] + 1e-6 * g * P[7];
      nz += hv * wq * P[8] + 1e-6 * g * P[8];
    });
    const i = 1 / wsum;
    const gamma = gs * i * src.scale,
      v = [vx * i, vy * i, vz * i],
      V = Math.hypot(...v) || 1;
    let nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-4 || src.body === undefined) {
      m.hist(pis[pis.length >> 1], t, P);
      nx = P[6] * gs;
      ny = P[7] * gs;
      nz = P[8] * gs;
      nl = Math.hypot(nx, ny, nz);
    }
    nl = nl || 1;
    const back = src.tilt,
      hl = Math.hypot(v[0], v[2]) || 1;
    return {
      gamma,
      c: [cx * i, cy * i, cz * i],
      v,
      n: [nx / nl - (back * v[0]) / hl, ny / nl, nz / nl - (back * v[2]) / hl],
      heave: heave * i,
      area,
      span,
    };
  }
  _tip(m, pi, t, outer) {
    const p = m.parts[pi],
      P = new Float64Array(9);
    m.hist(pi, t, P);
    const rx = P[4] * P[8] - P[5] * P[7],
      ry = P[5] * P[6] - P[3] * P[8],
      rz = P[3] * P[7] - P[4] * P[6];
    const s = (p.side ?? 1) * (p.span / 2) * (outer ? 0.9 : -1);
    return [
      P[0] + rx * s - P[3] * p.chord * 0.25,
      P[1] + ry * s - P[4] * p.chord * 0.25,
      P[2] + rz * s - P[5] * p.chord * 0.25,
    ];
  }
  _ends(s, t) {
    const o = this._tip(s.m, s.tip, t, true),
      r = this._tip(s.m, s.root, t, false),
      f = 1 - s.bspan / s.pspan;
    return [o, [r[0] + (o[0] - r[0]) * f, r[1] + (o[1] - r[1]) * f, r[2] + (o[2] - r[2]) * f]];
  }
  _wingSource(m, mi, pis, gain, t0, t1) {
    const parts = pis.map((i) => m.parts[i]);
    const area = parts.reduce((a, p) => a + p.span * p.chord, 0),
      span = parts.reduce((a, p) => a + p.span, 0);
    const AR = (2 * span * span) / area;
    let tip = pis.find((i) => m.parts[i].tip);
    const dist = (i) => {
      const A = new Float64Array(9),
        B = new Float64Array(9);
      m.hist(0, t0, A);
      m.hist(i, t0, B);
      return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
    };
    const ord = pis.slice().sort((a, b) => dist(a) - dist(b));
    if (tip === undefined) tip = ord[ord.length - 1];
    const root = ord.length > 2 ? ord[1] : ord[0];
    const wq = pis.map((i) => {
      const f = ord.length > 1 ? ord.indexOf(i) / (ord.length - 1) : 0.6;
      return 0.15 + Math.sin(Math.PI * (0.1 + 0.75 * f)) * f + (ord.length > 1 ? 0 : 1);
    });
    const body = m.parts.findIndex((p) => p.shape !== 'wing');
    const src = {
      kind: 'wing',
      m,
      mi,
      pis,
      gain,
      tip,
      root,
      area,
      span,
      wq,
      feather: parts[0].feather ?? 0.55,
      tilt: parts[0].tilt ?? 0.45,
      glide: parts[0].glide ?? 0,
      body: body >= 0 && !parts[0].geometric ? body : undefined,
      pspan: ord.length > 2 ? span - m.parts[ord[0]].span : span,
      _p: new Float64Array(9),
      _q: new Float64Array(9),
      amb: [this.Uc * this.cdx, 0, this.Uc * this.cdz],
      lift: ((parts[0].lift ?? 0.8) * AR) / (AR + 2),
      scale: 1,
      rate: 8,
      life: parts[0].wakeLife ?? 5,
      tau: parts[0].wakeDecay ?? 3.5,
    };
    const CT = parts[0].thrust ?? (src.body !== undefined ? 0.01 : undefined);
    src.share = 0.5;
    if (CT !== undefined) {
      let g2 = 0,
        V2 = 0,
        n = 0;
      for (let t = t0; t <= t1; t += 0.1) {
        const L = this._wingLoad(src, t);
        g2 += L.gamma * L.gamma;
        V2 += L.v[0] ** 2 + L.v[2] ** 2;
        n++;
      }
      const grms = Math.sqrt(g2 / n),
        V = Math.max(0.4, Math.sqrt(V2 / n));
      const bl = m.bodyLength ?? 1.35 * span;
      const target = Math.min(0.015 * V * bl * (CT / 0.01), (0.6 * V * area) / span);
      if (grms > 1e-4) src.scale = target / grms;
      src.gammaRms = target;
      src.share = clamp(0.3 * Math.sqrt(CT / 0.01), 0.2, 0.6);
    }
    src.bspan = src.body !== undefined ? Math.min(src.pspan, 0.75 * span) : src.pspan;
    src.scale *= gain;
    const ev = [];
    for (let n = Math.floor(t0 * src.rate); n <= Math.ceil(t1 * src.rate) + 1; n++) {
      const t = n / src.rate,
        L = this._wingLoad(src, t);
      const nl = Math.hypot(...L.n) || 1,
        dir = L.n.map((v) => v / nl);
      const [o, inner] = this._ends(src, t);
      const e = { t, o, i: inner, g: L.gamma, d: dir, c: L.c, v: L.v, bed: this.stat.ground(L.c[0], L.c[2]) };
      ev.push(e);
    }
    src.ev = ev;
    src.n0 = Math.floor(t0 * src.rate);
    return src;
  }
  _add() {
    if ((this.nE + 1) * ES > this.E.length) {
      const n = new Float64Array(this.E.length * 2);
      n.set(this.E);
      this.E = n;
    }
    return this.nE++ * ES;
  }
  kernel(x, y, z, vx, vy, vz, h) {
    const o = this._add(),
      E = this.E;
    E[o] = 0;
    E[o + 1] = x;
    E[o + 2] = y;
    E[o + 3] = z;
    E[o + 4] = h;
    E[o + 5] = vx / 2;
    E[o + 6] = vy / 2;
    E[o + 7] = vz / 2;
    E[o + 8] = 1 / h;
  }
  dipole(x, y, z, vx, vy, vz, R, gain = 1) {
    const o = this._add(),
      E = this.E;
    E[o] = 2;
    E[o + 1] = x;
    E[o + 2] = y;
    E[o + 3] = z;
    E[o + 4] = 4 * R;
    E[o + 5] = vx;
    E[o + 6] = vy;
    E[o + 7] = vz;
    E[o + 8] = R;
    E[o + 9] = gain;
  }
  segment(a, b, gam, core, cut) {
    const o = this._add(),
      E = this.E;
    E[o] = 1;
    E[o + 1] = 0.5 * (a[0] + b[0]);
    E[o + 2] = 0.5 * (a[1] + b[1]);
    E[o + 3] = 0.5 * (a[2] + b[2]);
    E[o + 4] = cut;
    E[o + 5] = a[0];
    E[o + 6] = a[1];
    E[o + 7] = a[2];
    E[o + 8] = b[0];
    E[o + 9] = b[1];
    E[o + 10] = b[2];
    E[o + 11] = gam;
    E[o + 12] = core * core;
  }
  _first(ev, t) {
    let lo = 0,
      hi = ev.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (ev[m].t < t) lo = m + 1;
      else hi = m;
    }
    return lo;
  }
  at(t) {
    this.setClock(t);
    this.nE = 0;
    const P = this._P || (this._P = new Float64Array(9)),
      Q = this._Q || (this._Q = new Float64Array(9));
    const amb = this._amb || (this._amb = [0, 0, 0]);
    const ex1 = this.excursion(t);
    for (const m of this.live) {
      const gain = m.wake ?? 1;
      for (const q of m.shapes) {
        if (q.user.flow === 'none' || q.speed < 0.01) continue;
        if (q.shape === 'wing') {
          const vn = (q.v[0] * q.ux + q.v[1] * q.uy + q.v[2] * q.uz) * 0.6 * gain;
          this.kernel(q.cx, q.cy, q.cz, q.ux * vn, q.uy * vn, q.uz * vn, 2.2 * Math.max(q.hr, q.hf));
        } else this.dipole(q.cx, q.cy, q.cz, q.v[0], q.v[1], q.v[2], q.hr * 1.1, gain);
      }
    }
    for (const e of this.emitters)
      if (e.live && Math.hypot(e.live[3], e.live[4], e.live[5]) > 1e-3) {
        const v = e.live,
          k = e.strength ?? 1;
        this.kernel(v[0], v[1], v[2], v[3] * k, v[4] * k, v[5] * k, (v[6] || 0.05) * 2.5);
      }
    for (const s of this.sources) {
      if (s.kind === 'body' || s.kind === 'push') {
        s.m.hist(s.pi, t, P);
        s.m.hist(s.pi, t - 1 / 30, Q);
        let vx = (P[0] - Q[0]) * 30,
          vy = (P[1] - Q[1]) * 30,
          vz = (P[2] - Q[2]) * 30;
        this.base(P[0], P[1], P[2], amb);
        vx -= amb[0];
        vy -= amb[1];
        vz -= amb[2];
        const sp = Math.hypot(vx, vy, vz);
        if (sp > 0.01 && sp < 20) {
          this.dipole(P[0], P[1], P[2], vx, vy, vz, s.R * 1.1, s.gain * s.slender);
        }
        if (s.ev)
          for (let i = this._first(s.ev, t - s.life); i < s.ev.length && s.ev[i].t <= t; i++) {
            const e = s.ev[i],
              a = t - e.t,
              tau = Math.min(3, (7 * s.L) / Math.max(e.sp, 0.1)),
              tt = (0.5 * s.L) / Math.max(e.sp, 0.1);
            const f = Math.exp(-a / tau) * clamp((s.life - a) / (0.3 * s.life), 0, 1) * Math.min(1, a * 20);
            const dr = 0.25 * e.sp * tt * (1 - Math.exp(-a / tt)),
              back = e.U * tau * (1 - Math.exp(-a / tau));
            this.kernel(
              e.x + e.sx * dr + e.ax * back + s0(this, a, 0),
              e.y,
              e.z + e.sz * dr + e.az * back + s0(this, a, 2),
              e.ax * e.U * f,
              e.ay * e.U * f,
              e.az * e.U * f,
              0.6 * s.L * (1 + 0.3 * a),
            );
          }
      } else if (s.kind === 'jet') {
        for (let i = this._first(s.ev, t - s.life); i < s.ev.length && s.ev[i].t <= t; i++) {
          const e = s.ev[i],
            a = t - e.t,
            ta = 0.45,
            k = Math.exp(-a / ta);
          const trav = e.U * ta * 0.6 * (1 - k),
            h = e.r * 2.5 * (1 + 1.5 * a);
          const overlap = Math.max(1, (h * 0.6) / Math.max(1e-4, (e.U * 0.6 * k) / s.rate + h * 0.15));
          const f = ((e.U * k) / Math.min(overlap, 6)) * clamp((s.life - a) * 3, 0, 1);
          let x = e.x + e.ax * trav,
            y = e.y + e.ay * trav,
            z = e.z + e.az * trav,
            ax = e.ax,
            ay = e.ay,
            az = e.az;
          const gy = this.stat.ground(x, z);
          if (y < gy + e.r) {
            let hl = Math.hypot(ax, az);
            const sink = gy + e.r - y;
            y = gy + e.r;
            if (hl < 0.2) {
              ax = Math.cos(e.t * 37.1);
              az = Math.sin(e.t * 37.1);
              hl = 1;
            }
            ax /= hl;
            az /= hl;
            ay = 0.25;
            x += ax * sink * 0.7;
            z += az * sink * 0.7;
          }
          this.kernel(x, y, z, ax * f, ay * f, az * f, h);
        }
      } else this._wake(s, t, ex1);
    }
    this._bin();
  }
  _push(s, t) {
    const m = s.m,
      P = s._p,
      Q = s._q,
      h = 0.05,
      k = (m.parts[s.pis[0]].push ?? 1) * s.gain * s.share;
    if (k <= 0) return;
    let bx = 0,
      by = 0,
      bz = 0;
    if (s.body !== undefined) {
      m.hist(s.body, t - h, P);
      m.hist(s.body, t + h, Q);
      bx = (Q[0] - P[0]) / (2 * h);
      by = (Q[1] - P[1]) / (2 * h);
      bz = (Q[2] - P[2]) / (2 * h);
    }
    let ws = 0,
      cx = 0,
      cy = 0,
      cz = 0,
      cd = 0;
    for (const pi of s.pis) {
      const p = m.parts[pi];
      m.hist(pi, t - 2 * h, P);
      m.hist(pi, t, Q);
      const vx = (Q[0] - P[0]) / (2 * h) - bx,
        vy = (Q[1] - P[1]) / (2 * h) - by,
        vz = (Q[2] - P[2]) / (2 * h) - bz;
      const hv = k * (vx * Q[6] + vy * Q[7] + vz * Q[8]);
      if (Math.abs(hv) < 0.01 || Math.abs(hv) > 5) continue;
      const H = Math.max(2.2 * Math.sqrt((p.span * p.chord) / Math.PI), 1.6 * p.span);
      const alt = Math.max(0.03, Q[1] - this.stat.ground(Q[0], Q[2])),
        keep = clamp(alt / H, 0, 1);
      this.kernel(Q[0], Q[1], Q[2], Q[6] * hv, Q[7] * hv * keep, Q[8] * hv, H);
      ws += p.span;
      cx += p.span * Q[0];
      cz += p.span * Q[2];
      cy += p.span * alt;
      cd += p.span * -hv * Q[7];
    }
    if (ws > 0.5 * s.bspan) {
      const sm = clamp((ws / s.bspan - 0.5) * 2, 0, 1);
      cx /= ws;
      cz /= ws;
      const alt = cy / ws,
        down = (cd / ws) * sm,
        R = 0.5 * s.bspan;
      if (down > 0.01 && alt < 3 * R) {
        const out = Math.min(1.0, (down * R) / Math.max(alt, 0.5 * R)) * clamp(1.5 - alt / (2 * R), 0, 1);
        for (let i = 0; i < 5; i++) {
          const a = ((i + 0.5) * TAU) / 5,
            ux = Math.cos(a),
            uz = Math.sin(a),
            px = cx + ux * R,
            pz = cz + uz * R;
          this.kernel(px, this.stat.ground(px, pz) + 0.2 * R, pz, ux * out, 0, uz * out, 1.6 * R);
        }
      }
    }
  }
  _wake(s, t, ex1) {
    const n1 = Math.min(s.ev.length - 1, Math.floor(t * s.rate) - s.n0),
      n0 = Math.max(0, Math.ceil((t - s.life) * s.rate) - s.n0);
    const b = 0.9 * s.bspan,
      R = s.bspan / 2;
    this._push(s, t);
    const pos = (e) => {
      const a = Math.max(0, t - e.t),
        k = Math.exp(-a / s.tau),
        eff = s.tau * (1 - k);
      const u = Math.min(1.2, Math.abs(e.g) / (2 * R)) * 0.8 * eff,
        e0 = e.ex || (e.ex = this.excursion(e.t));
      const mx = e.d[0] * u + s0(this, a, 0) + ex1[0] - e0[0],
        mz = e.d[2] * u + s0(this, a, 2) + ex1[2] - e0[2];
      let my = e.d[1] * u;
      const c0 = 0.08 * b + 0.02,
        core = Math.sqrt(c0 * c0 + 4 * 0.003 * a * Math.max(1, b));
      let spread = 0;
      const floorY = e.bed + 1.2 * core;
      const yc = e.c[1] + my;
      if (yc < floorY) {
        spread = Math.min(b, floorY - yc);
        my += floorY - yc;
      }
      const lx = e.o[0] - e.i[0],
        lz = e.o[2] - e.i[2],
        ll = Math.hypot(lx, lz) || 1;
      const fix = (q, sg) => {
        const y = Math.max(e.bed + core, q[1] + my);
        return [q[0] + mx + (sg * spread * lx) / ll, y, q[2] + mz + (sg * spread * lz) / ll];
      };
      return { o: fix(e.o, 1), i: fix(e.i, -1), g: e.g * k * clamp((s.life - a) / 1.5, 0, 1), core, bed: e.bed, e };
    };
    const stride = s.stride ?? 2;
    const add = (A, B, g, core, bed) => {
      if (Math.abs(g) < 0.004) return;
      const cut = 2.6 * b;
      this.segment(A, B, g, core, cut);
      if (Math.min(A[1], B[1]) - bed < 1.3 * b)
        this.segment([A[0], 2 * bed - A[1], A[2]], [B[0], 2 * bed - B[1], B[2]], -g, core, cut);
    };
    const orient = (e) => {
      const fx = e.v[0],
        fy = e.v[1],
        fz = e.v[2],
        ix = e.c[0] - e.o[0],
        iy = e.c[1] - e.o[1],
        iz = e.c[2] - e.o[2];
      const cx = fy * iz - fz * iy,
        cy = fz * ix - fx * iz,
        cz = fx * iy - fy * ix;
      return (cx * e.d[0] + cy * e.d[1] + cz * e.d[2] >= 0 ? 1 : -1) * Math.sign(e.g || 1);
    };
    let prev = null;
    const start = n0 - ((((n0 + s.n0) % stride) + stride) % stride);
    for (let n = Math.max(0, start); ; n += stride) {
      const last = n >= n1;
      let cur;
      if (last) {
        const L = this._wingLoad(s, t),
          nl = Math.hypot(...L.n) || 1;
        const [o, i] = this._ends(s, t);
        cur = pos({
          t,
          o,
          i,
          g: L.gamma,
          d: L.n.map((v) => v / nl),
          c: L.c,
          v: L.v,
          bed: this.stat.ground(L.c[0], L.c[2]),
          ex: ex1,
        });
      } else cur = pos(s.ev[n]);
      const e = cur.e;
      if (e.sg === undefined) e.sg = Math.abs(e.g) > 1e-5 ? orient(e) : 1;
      cur.G = cur.g * e.sg;
      if (prev) {
        const g = 0.5 * (prev.G + cur.G);
        add(prev.o, cur.o, g, prev.core, prev.bed);
        add(cur.i, prev.i, g, prev.core, prev.bed);
        add(prev.i, prev.o, g - (prev.gb || 0), prev.core, prev.bed);
        cur.gb = g;
        if (last) add(cur.o, cur.i, g, cur.core, cur.bed);
      }
      prev = cur;
      if (last) break;
    }
  }
  _buildBins() {
    const B = this.world.bounds,
      ext = [0, 1, 2].map((i) => B.max[i] - B.min[i]);
    const c = Math.max(0.75, Math.max(ext[0], ext[2]) / 32);
    this.bn = {
      c,
      x0: B.min[0],
      y0: B.min[1],
      z0: B.min[2],
      nx: Math.ceil(ext[0] / c) + 1,
      ny: Math.ceil(ext[1] / c) + 1,
      nz: Math.ceil(ext[2] / c) + 1,
    };
    const n = this.bn.nx * this.bn.ny * this.bn.nz;
    this.bn.head = new Int32Array(n + 1);
    this.bn.list = new Int32Array(4096);
  }
  _range(o) {
    const E = this.E,
      g = this.bn,
      r = E[o + 4],
      R = this._R || (this._R = [0, 0, 0, 0, 0, 0]);
    const lo = [E[o + 1] - r - g.x0, E[o + 2] - r - g.y0, E[o + 3] - r - g.z0],
      N = [g.nx, g.ny, g.nz];
    for (let a = 0; a < 3; a++) {
      R[2 * a] = Math.max(0, Math.floor(lo[a] / g.c));
      R[2 * a + 1] = Math.min(N[a] - 1, Math.floor((lo[a] + 2 * r) / g.c));
    }
    return R;
  }
  _bin() {
    const g = this.bn,
      H = g.head;
    H.fill(0);
    const rg = this._rg && this._rg.length >= this.nE * 6 ? this._rg : (this._rg = new Int32Array(this.nE * 12 + 6));
    for (let e = 0; e < this.nE; e++) {
      const o = e * ES,
        R = this._range(o),
        E = this.E,
        rr = (E[o + 4] + 0.87 * g.c) ** 2;
      rg.set(R, e * 6);
      for (let k = R[4]; k <= R[5]; k++)
        for (let j = R[2]; j <= R[3]; j++)
          for (let i = R[0]; i <= R[1]; i++) {
            const dx = g.x0 + (i + 0.5) * g.c - E[o + 1],
              dy = g.y0 + (j + 0.5) * g.c - E[o + 2],
              dz = g.z0 + (k + 0.5) * g.c - E[o + 3];
            if (dx * dx + dy * dy + dz * dz < rr) H[i + g.nx * (j + g.ny * k) + 1]++;
          }
    }
    for (let q = 1; q < H.length; q++) H[q] += H[q - 1];
    const tot = H[H.length - 1];
    if (tot > g.list.length) g.list = new Int32Array(tot * 2);
    const fill = this._fill || (this._fill = new Int32Array(H.length));
    fill.set(H);
    for (let e = 0; e < this.nE; e++) {
      const o = e * ES,
        E = this.E,
        rr = (E[o + 4] + 0.87 * g.c) ** 2,
        b = e * 6;
      for (let k = rg[b + 4]; k <= rg[b + 5]; k++)
        for (let j = rg[b + 2]; j <= rg[b + 3]; j++)
          for (let i = rg[b]; i <= rg[b + 1]; i++) {
            const dx = g.x0 + (i + 0.5) * g.c - E[o + 1],
              dy = g.y0 + (j + 0.5) * g.c - E[o + 2],
              dz = g.z0 + (k + 0.5) * g.c - E[o + 3];
            if (dx * dx + dy * dy + dz * dz < rr) g.list[fill[i + g.nx * (j + g.ny * k)]++] = o;
          }
    }
  }
  disturb(x, y, z, out) {
    if (!this.nE) return false;
    const g = this.bn,
      i = Math.floor((x - g.x0) / g.c),
      j = Math.floor((y - g.y0) / g.c),
      k = Math.floor((z - g.z0) / g.c);
    if (i < 0 || j < 0 || k < 0 || i >= g.nx || j >= g.ny || k >= g.nz) return false;
    const q = i + g.nx * (j + g.ny * k),
      a = g.head[q],
      b = g.head[q + 1];
    for (let m = a; m < b; m++) evalEl(this.E, g.list[m], x, y, z, out);
    return b > a;
  }
  velocity(x, y, z, out) {
    this.base(x, y, z, out);
    if (this.nE) {
      const by = out[1];
      if (this.disturb(x, y, z, out) && this.stat.hf) {
        const hb = y - this.stat.ground(x, z);
        if (hb < 0.08) out[1] = by + (out[1] - by) * (0.3 + 0.7 * clamp(hb / 0.08, 0, 1));
      }
    }
    return out;
  }
}
function s0(F, a, ax) {
  return ax === 0 ? F.Uc * F.cdx * a : F.Uc * F.cdz * a;
}
