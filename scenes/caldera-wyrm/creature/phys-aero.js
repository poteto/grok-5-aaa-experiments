import { BONES, BI, WING } from './rig.js';
import { NX, pre } from './skel.js';
import { add, sub, mul, norm, len, dot, cross, mix3, clamp, ss, qrot } from './m.js';

export const AERO = {
  rho: 1.2,
  sigma: 1.5,
  slope: 2.6,
  clMax: 1.5,
  pRef: 700,
  trim: 0.12,
  zeta: 0.35,
  strouhal: 0.45,
  onset: 8,
};
export const NA = 6;
const HZ = 60,
  NP = 10;

let bound = null,
  cache = null;

export function bindAnim(A, duration) {
  if (!A || typeof A.sample !== 'function') return;
  if (bound?.A === A) {
    if (duration && !bound.duration) {
      bound.duration = duration;
      cache = null;
    }
    return;
  }
  bound = { A, duration };
  cache = null;
}
export function aero() {
  if (!bound) return null;
  if (!cache) {
    const t = performance.now();
    cache = solveAero(bound.A, bound.duration || 30);
    cache.ms = performance.now() - t;
  }
  return cache;
}

function solveAero(A, duration) {
  const t0 = -2,
    dt = 1 / HZ,
    N = Math.ceil((duration + 3) * HZ),
    X = new Float32Array(NX),
    ch = new Float32Array(64);
  const NB8 = BONES.length * 8;
  const atOut = (b, p, out) => {
    const s = NB8 + b * 12,
      j = b * 8;
    const px = X[s] * p[0] + X[s + 1] * p[1] + X[s + 2] * p[2] + X[s + 3];
    const py = X[s + 4] * p[0] + X[s + 5] * p[1] + X[s + 6] * p[2] + X[s + 7];
    const pz = X[s + 8] * p[0] + X[s + 9] * p[1] + X[s + 10] * p[2] + X[s + 11];
    const qx = X[j],
      qy = X[j + 1],
      qz = X[j + 2],
      qw = X[j + 3];
    const tx = 2 * (qy * pz - qz * py),
      ty = 2 * (qz * px - qx * pz),
      tz = 2 * (qx * py - qy * px);
    out[0] = px + qw * tx + qy * tz - qz * ty + X[j + 4];
    out[1] = py + qw * ty + qz * tx - qx * tz + X[j + 5];
    out[2] = pz + qw * tz + qx * ty - qy * tx + X[j + 6];
  };
  const corners = [];
  for (const s of ['L', 'R']) {
    const id = (n) => BI[n + s];
    const bw = id('f1a'),
      pw = BONES[bw].head,
      bs = id('humerus'),
      ps = BONES[bs].head,
      bk = id('shin'),
      pk = BONES[bk].head,
      bf = id('forearm'),
      pf = BONES[bf].head;
    for (let f = 1; f <= 3; f++) {
      const b1 = id(`f${f}c`),
        b2 = id(`f${f + 1}c`);
      corners.push({
        laB: bw,
        laP: pw,
        lbB: b1,
        lbP: BONES[b1].tail,
        raB: bw,
        raP: pw,
        rbB: b2,
        rbP: BONES[b2].tail,
        sg: 1,
        L: 3.2,
      });
    }
    const b4 = id('f4c');
    corners.push({ laB: bs, laP: ps, lbB: bk, lbP: pk, raB: bw, raP: pw, rbB: b4, rbP: BONES[b4].tail, sg: -1, L: 5 });
    corners.push({ laB: bs, laP: ps, lbB: bw, lbP: pw, raB: bf, raP: pf, rbB: bw, rbP: pw, sg: 0, L: 2 });
  }
  const C = new Float32Array(N * NP * 3),
    Nm = new Float32Array(N * NP * 3),
    open = new Float32Array(N),
    retr = new Float32Array(N),
    ext = new Float32Array(N * NP);
  const rest = corners.map((c, k) => {
    const f = k % 5;
    return f < 3 ? len(sub(WING.F[f][2], WING.F[f + 1][2])) : 6;
  });
  const la = new Float64Array(3),
    lb = new Float64Array(3),
    ra = new Float64Array(3),
    rb = new Float64Array(3);
  for (let i = 0; i < N; i++) {
    A.sample(t0 + i * dt, X, ch);
    open[i] = 1 - ss(0.1, 0.7, ch[3]);
    retr[i] = ch[8];
    for (let k = 0; k < NP; k++) {
      const c = corners[k],
        side = k < 5 ? -1 : 1,
        o = (i * NP + k) * 3;
      atOut(c.laB, c.laP, la);
      atOut(c.lbB, c.lbP, lb);
      atOut(c.raB, c.raP, ra);
      atOut(c.rbB, c.rbP, rb);
      if (c.sg === -1) {
        const mx = (lb[0] + rb[0]) * 0.5,
          my = (lb[1] + rb[1]) * 0.5,
          mz = (lb[2] + rb[2]) * 0.5;
        C[o] = mx + (la[0] - mx) * 0.35;
        C[o + 1] = my + (la[1] - my) * 0.35;
        C[o + 2] = mz + (la[2] - mz) * 0.35;
      } else {
        C[o] = (la[0] + lb[0] + ra[0] + rb[0]) * 0.25;
        C[o + 1] = (la[1] + lb[1] + ra[1] + rb[1]) * 0.25;
        C[o + 2] = (la[2] + lb[2] + ra[2] + rb[2]) * 0.25;
      }
      if (c.sg) {
        const ux = rb[0] - la[0],
          uy = rb[1] - la[1],
          uz = rb[2] - la[2];
        const vx = lb[0] - ra[0],
          vy = lb[1] - ra[1],
          vz = lb[2] - ra[2];
        const nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx;
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz),
          sc = c.sg * side;
        if (l > 1e-9) {
          Nm[o] = (nx / l) * sc;
          Nm[o + 1] = (ny / l) * sc;
          Nm[o + 2] = (nz / l) * sc;
        } else {
          Nm[o] = 0;
          Nm[o + 1] = sc;
          Nm[o + 2] = 0;
        }
      } else {
        Nm[o] = ch[12];
        Nm[o + 1] = ch[13];
        Nm[o + 2] = ch[14];
      }
      const dx = rb[0] - lb[0],
        dy = rb[1] - lb[1],
        dz = rb[2] - lb[2];
      ext[i * NP + k] = Math.sqrt(dx * dx + dy * dy + dz * dz) / rest[k];
    }
  }
  const out = new Float32Array(N * NP * NA);
  const h4 = HZ / 4,
    h29 = (HZ * HZ) / 9;
  for (let k = 0; k < NP; k++) {
    const L = corners[k].L,
      w1 = 2 * Math.PI * (11 / L),
      w2 = w1 * 1.9;
    let x1 = 0,
      v1 = 0,
      x2 = 0,
      v2 = 0,
      ph = k * 1.7,
      fa = 0,
      U = 0,
      sl = 0,
      circ = 0;
    for (let i = 0; i < N; i++) {
      const i0 = (i * NP + k) * 3;
      const ip2 = ((i + 2 < N ? i + 2 : N - 1) * NP + k) * 3,
        im2 = ((i - 2 >= 0 ? i - 2 : 0) * NP + k) * 3;
      const ip3 = ((i + 3 < N ? i + 3 : N - 1) * NP + k) * 3,
        im3 = ((i - 3 >= 0 ? i - 3 : 0) * NP + k) * 3;
      const vx = (C[ip2] - C[im2]) * h4,
        vy = (C[ip2 + 1] - C[im2 + 1]) * h4,
        vz = (C[ip2 + 2] - C[im2 + 2]) * h4;
      const nx = Nm[i0],
        ny = Nm[i0 + 1],
        nz = Nm[i0 + 2];
      const acc =
        ((C[ip3] + C[im3] - 2 * C[i0]) * nx +
          (C[ip3 + 1] + C[im3 + 1] - 2 * C[i0 + 1]) * ny +
          (C[ip3 + 2] + C[im3 + 2] - 2 * C[i0 + 2]) * nz) *
        h29;
      const sp = Math.sqrt(vx * vx + vy * vy + vz * vz),
        vn = vx * nx + vy * ny + vz * nz;
      U += (sp - U) * 0.25;
      const sa = sp > 0.5 ? clamp(-vn / sp + AERO.trim, -1, 1) : 0;
      const cl = clamp(AERO.slope * sa, -AERO.clMax, AERO.clMax) * (1 - 0.25 * ss(0.35, 0.8, Math.abs(sa)));
      const q = 0.5 * AERO.rho * sp * sp;
      circ += (cl * q - circ) * (1 - Math.exp((-dt * Math.max(sp, 4)) / (0.5 * L)));
      const p = (circ - AERO.sigma * clamp(acc, -150, 150) * 0.5) * open[i];
      const r = p / AERO.pRef,
        m = Math.abs(r),
        c = Math.cbrt(m) * ss(0, 0.3, m);
      const goal = r > 0 ? 1.6 * Math.tanh(c / 1.6) : -0.45 * Math.tanh(c / 0.9);
      const stiff = 1 + 0.5 * Math.min(1.5, Math.abs(x1));
      const h = dt * 0.5,
        w = w1 * stiff,
        wb = w2 * stiff,
        w2h = w * w * h,
        wb2h = wb * wb * h,
        z1 = 2 * AERO.zeta * w * h,
        z2 = 2 * 0.25 * wb * h;
      v1 += w2h * (goal - x1) - z1 * v1;
      x1 += v1 * h;
      v2 += wb2h * (0.6 * (goal - x1) - x2) - z2 * v2;
      x2 += v2 * h;
      v1 += w2h * (goal - x1) - z1 * v1;
      x1 += v1 * h;
      v2 += wb2h * (0.6 * (goal - x1) - x2) - z2 * v2;
      x2 += v2 * h;
      const slack = clamp((0.9 - ext[i * NP + k]) * 1.5 + retr[i] * 0.4) * open[i];
      sl += (slack - sl) * 0.15;
      const ex = clamp((U - AERO.onset) / 30, 0, 1.4);
      const loose = 0.45 + 0.55 * (1 - clamp(Math.abs(x1))) + 0.6 * sl + 0.5 * ss(0.3, 0.7, Math.abs(sa));
      fa += (Math.min(0.32, 0.16 * ex ** 1.3 * loose) * open[i] - fa) * 0.12;
      ph += 2 * Math.PI * clamp((AERO.strouhal * U) / L, 0.8, 9) * dt;
      const oo = (i * NP + k) * NA;
      out[oo] = x1;
      out[oo + 1] = x2;
      out[oo + 2] = fa;
      out[oo + 3] = ph;
      out[oo + 4] = U;
      out[oo + 5] = sl;
    }
  }
  const buf = new Float32Array(NP * NA);
  return {
    data: out,
    N,
    t0,
    HZ,
    at(t) {
      const x = clamp((t - t0) * HZ, 0, N - 1.001),
        i = x | 0,
        u = x - i,
        o = i * NP * NA;
      for (let c = 0; c < NP * NA; c++) buf[c] = out[o + c] + (out[o + NP * NA + c] - out[o + c]) * u;
      return buf;
    },
  };
}
