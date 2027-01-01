//
import {
  D2R,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  mix,
  lerp,
  clamp,
  sstep,
  gauss,
  perp,
  ap,
  apT,
  ry,
  mm,
  rx,
} from './math.js';
import { ALL, FINGERS, THUMB, THUMB_N, TIP, chain, digitRadius } from './rig.js';

export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a, b, k) => -smin(-a, -b, k);

//
//
const PROF = [
  [-0.08, 0.041, 0.04, 0.04, 0.0, 0.039],
  [-0.04, 0.044, 0.04, 0.04, 0.0, 0.039],
  [-0.01, 0.048, 0.036, 0.035, 0.0, 0.034],
  [0.015, 0.05, 0.031, 0.03, 0.001, 0.029],
  [0.04, 0.054, 0.0275, 0.025, 0.001, 0.025],
  [0.065, 0.059, 0.0235, 0.022, 0.0005, 0.022],
  [0.09, 0.06, 0.019, 0.02, 0.0005, 0.0195],
  [0.13, 0.059, 0.0165, 0.018, 0.0, 0.017],
];
function prof(z) {
  let i = 0;
  while (i < PROF.length - 2 && z > PROF[i + 1][0]) i++;
  const a = PROF[i],
    b = PROF[i + 1],
    p = PROF[Math.max(0, i - 1)],
    n = PROF[Math.min(PROF.length - 1, i + 2)];
  const t = clamp((z - a[0]) / (b[0] - a[0])),
    h = b[0] - a[0],
    out = [];
  for (let k = 1; k < 6; k++) {
    const m0 = ((b[k] - p[k]) / (b[0] - p[0])) * h,
      m1 = ((n[k] - a[k]) / (n[0] - a[0])) * h,
      t2 = t * t,
      t3 = t2 * t;
    out.push((2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b[k] + (t3 - t2) * m1);
  }
  return out;
}
const Z0 = -0.1,
  ZS = 0.001,
  ZN = 260,
  PT = new Float32Array(ZN * 5);
for (let i = 0; i < ZN; i++) PT.set(prof(Z0 + i * ZS), i * 5);

export function knuckle(x) {
  const F = FINGERS;
  if (x >= F[0].base[0]) return [F[0].base[1] - (x - F[0].base[0]) * 0.3, F[0].base[2] - (x - F[0].base[0]) * 0.4];
  if (x <= F[3].base[0]) return [F[3].base[1] - (F[3].base[0] - x) * 0.3, F[3].base[2] - (F[3].base[0] - x) * 0.5];
  for (let i = 0; i < 3; i++) {
    const a = F[i].base,
      b = F[i + 1].base;
    if (x <= a[0] && x >= b[0]) {
      const t = (a[0] - x) / (a[0] - b[0]);
      return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
    }
  }
}
//
const X0 = -0.1,
  XN = 200,
  KT = new Float32Array(XN * 2);
for (let i = 0; i < XN; i++) {
  let y = 0,
    z = 0,
    w = 0;
  for (let j = -6; j <= 6; j++) {
    const k = knuckle(X0 + (i + j * 2) * 0.001),
      g = gauss(j, 4);
    y += k[0] * g;
    z += k[1] * g;
    w += g;
  }
  KT[i * 2] = y / w;
  KT[i * 2 + 1] = z / w;
}
export const kY = (x) => KT[clamp(Math.round((x - X0) * 1000), 0, XN - 1) * 2];
export const kZ = (x) => KT[clamp(Math.round((x - X0) * 1000), 0, XN - 1) * 2 + 1];
export const midY = (x, z) => kY(x) * sstep(0.03, 0.095, z);

export const BAND = [0.004, 0.03];

//
function slab(x, y, z, sculpt = true) {
  const f = clamp((z - Z0) / ZS, 0, ZN - 1.001),
    i = f | 0,
    t = f - i,
    o = i * 5;
  const W = PT[o] + (PT[o + 5] - PT[o]) * t;
  let T = PT[o + 1] + (PT[o + 6] - PT[o + 1]) * t,
    B = PT[o + 2] + (PT[o + 7] - PT[o + 2]) * t;
  const cx = PT[o + 3] + (PT[o + 8] - PT[o + 3]) * t,
    r = PT[o + 4] + (PT[o + 9] - PT[o + 4]) * t;
  const k = sstep(0.03, 0.095, z);
  const ky = k > 0 ? kY(x) * k : 0;
  if (sculpt) {
    const pinch = 0.0022 * gauss(z - 0.017, 0.016);
    //
    let up = 0.0025 * gauss(z - 0.055, 0.03) * gauss(x, 0.048);
    if (z > 0.03) {
      const g = sstep(0.035, 0.065, z),
        kz = kZ(x);
      for (let j = 0; j < 4; j++) {
        const b = FINGERS[j].base,
          fx = lerp(b[0] * 0.62, b[0], clamp((z - 0.02) / 0.08));
        up += 0.002 * gauss(x - fx, 0.012) * g * lerp(0.6, 1, sstep(kz - 0.04, kz - 0.015, z));
      }
    }
    T += up - pinch;
    let dn = 0.004 * gauss(z - 0.048, 0.022) * gauss(x + 0.03, 0.017);
    dn += 0.0025 * gauss(z - (kZ(x) - 0.006), 0.014);
    dn -= 0.0035 * gauss(z - 0.064, 0.018) * gauss(x - 0.002, 0.02);
    B += dn - pinch;
  }
  const cy = ky + (T - B) / 2,
    H = (T + B) / 2,
    rr = Math.min(r, H, W);
  const qx = Math.abs(x - cx) - W + rr,
    qy = Math.abs(y - cy) - H + rr;
  const ox = qx > 0 ? qx : 0,
    oy = qy > 0 ? qy : 0;
  return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - rr;
}

export const WEB = 0.009; //
export function palmD(x, y, z) {
  let d = slab(x, y, z);
  if (z > 0.06) {
    //
    const ky = kY(x),
      e = z - (kZ(x) + WEB - 0.25 * clamp(y - ky, -0.02, 0.02));
    d = smax(d, e, 0.016);
  }
  return d;
}

/*                                                                              */
export function palmPoint(th, z) {
  const c = Math.cos(th),
    s = Math.sin(th),
    cy = midY(0, z) * 0;
  let r = 0.09;
  for (let i = 0; i < 40; i++) {
    const d = slab(c * r, cy + s * r, z);
    if (Math.abs(d) < 1e-5) break;
    r -= d;
  }
  return [c * r, cy + s * r, z];
}
/* 
                                                                                                                   
                                                                       
 */
export function bodyUV(x, y, z) {
  const o = clamp(Math.round((z - Z0) / ZS), 0, ZN - 1) * 5,
    W = PT[o],
    H = (PT[o + 1] + PT[o + 2]) / 2,
    rr = Math.min(PT[o + 4], H, W);
  const ax = Math.abs(x),
    h = Math.abs(y - midY(x, z)),
    c = W - rr,
    dx = ax - c;
  let u = ax;
  if (dx > 0) {
    const dy = Math.max(0, h - (H - rr)),
      l = Math.hypot(dx, dy) || 1,
      ang = Math.atan2(dx, dy);
    //
    const arc = c + rr * ang + Math.max(0, H - rr - h) + Math.max(0, l - rr) * Math.sin(ang);
    u = lerp(ax, arc, sstep(0.3, 0.8, l / rr));
  }
  //
  const e = 0.012,
    zc = kZ(x) + WEB - e,
    dz = z - zc;
  let v = z;
  if (dz > 0) {
    const dy = Math.max(0, h - (H - e)),
      l = Math.hypot(dz, dy) || 1,
      ang = Math.atan2(dz, dy);
    const arc = zc + e * ang + Math.max(0, H - e - h) + Math.max(0, l - e) * Math.sin(ang);
    v = lerp(z, arc, sstep(0.2, 0.8, l / e) * (1 - sstep(0.045, 0.06, ax)));
  }
  return [x < 0 ? -u : u, v];
}
/*                                  */
export function palmLow(x, z) {
  let y = -0.08;
  for (let i = 0; i < 60; i++) {
    const d = palmD(x, y, z);
    if (d < 2e-5) return y;
    y += Math.max(d, 0.0003);
    if (y > 0.01) return 0;
  }
  return y;
}

//
export const MODEL_THUMB = [...THUMB_N, 0, 0, 0];
export const MODEL_FAN = [21, 7, -7, -21];
export const CAP = TIP; //

export function modelFrames() {
  const mc = new Float64Array(27);
  mc.set(MODEL_THUMB, 0);
  return [
    { o: THUMB.base, R: chain(0, mc).R[0] },
    ...FINGERS.map((f, i) => ({ o: f.base, R: ry(MODEL_FAN[i] * D2R) })),
  ];
}

export const capOf = (k) => {
  const h = digitRadius(k, ALL[k].len - 0.012)[1];
  return { capL: h * CAP, sCap: ALL[k].len - h * CAP };
};
/*                                                                                                                             */
export const PANEL = 0.32;

/* 
                                                                                                                  
                                                                                                                    
                                                      
 */
function digitField(k, F) {
  const d = ALL[k],
    { capL, sCap } = capOf(k);
  const s0 = -0.05,
    n = 240,
    tab = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const s = s0 + i * 0.001;
    let [w, h] = digitRadius(k, Math.min(s, sCap));
    let box;
    if (k > 0) {
      //
      const back = sstep(-0.04, 0.0, s);
      w *= lerp(0.7, 1, back) * lerp(0.99, 1, sstep(0.0, 0.03, s));
      h *= lerp(0.8, 1, back);
      box = 0.45 * sstep(-0.005, 0.025, s) * (1 - 0.5 * sstep(d.J[2], sCap, s));
    } else {
      const back = sstep(-0.03, 0.02, s);
      w *= lerp(0.55, 1, back);
      h *= lerp(0.55, 1, back);
      box = 0.3 * sstep(0.03, 0.055, s) * (1 - 0.4 * sstep(d.J[2], sCap, s));
    }
    //
    //
    const top =
      k > 0
        ? 0.0014 * sstep(-0.02, 0.01, s) * (1 - 0.6 * sstep(d.J[2], sCap, s)) +
          0.003 * sstep(-0.04, -0.01, s) * (1 - sstep(-0.01, 0.04, s))
        : 0.0014 * sstep(0.02, 0.05, s) * (1 - 0.6 * sstep(d.J[2], sCap, s));
    tab[i * 4] = w * (1 - 0.03 * box);
    tab[i * 4 + 1] = h;
    tab[i * 4 + 2] = top - h * 0.03 * box;
    tab[i * 4 + 3] = box;
  }
  const [X, Y, Z] = F.R,
    o = F.o,
    sBack = k > 0 ? -0.03 : -0.02;
  const f = (x, y, z) => {
    const px = x - o[0],
      py = y - o[1],
      pz = z - o[2];
    const s = px * Z[0] + py * Z[1] + pz * Z[2];
    const lx = px * X[0] + py * X[1] + pz * X[2],
      ly = px * Y[0] + py * Y[1] + pz * Y[2];
    const fi = clamp((s - s0) * 1000, 0, n - 1.001),
      i = fi | 0,
      t = fi - i;
    const q4 = i * 4,
      w = tab[q4] + (tab[q4 + 4] - tab[q4]) * t,
      box = tab[q4 + 3] + (tab[q4 + 7] - tab[q4 + 3]) * t;
    let h = tab[q4 + 1] + (tab[q4 + 5] - tab[q4 + 1]) * t;
    if (ly > 0) h += tab[q4 + 2] + (tab[q4 + 6] - tab[q4 + 2]) * t;
    const ax = lx / w,
      ay = ly / h,
      x2 = ax * ax,
      y2 = ay * ay;
    let q = Math.sqrt(x2 + y2);
    //
    if (box > 0) q += (Math.sqrt(Math.sqrt(x2 * x2 + y2 * y2)) - q) * (ly > 0 ? box : box * 0.35);
    const r = (w + h) * 0.5;
    if (s > sCap) {
      //
      const e = (s - sCap) / capL,
        q2 = q * q,
        e2 = e * e;
      const qq = 0.85 * Math.sqrt(q2 + e2) + 0.15 * Math.sqrt(Math.sqrt(q2 * q2 + e2 * e2));
      return (qq - 1) * Math.min(r, capL * 1.1);
    }
    if (s < sBack) {
      const e = (sBack - s) / r;
      return (Math.sqrt(q * q + e * e) - 1) * r;
    }
    return (q - 1) * r;
  };
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const s of [sBack - 0.02, d.len]) {
    const p = madd(o, Z, s);
    for (let m = 0; m < 3; m++) {
      lo[m] = Math.min(lo[m], p[m] - 0.04);
      hi[m] = Math.max(hi[m], p[m] + 0.04);
    }
  }
  return { f, lo, hi, F, capL, sCap };
}

//
function ellipsoid(c, R, r) {
  return (x, y, z) => {
    const px = x - c[0],
      py = y - c[1],
      pz = z - c[2];
    const a = (px * R[0][0] + py * R[0][1] + pz * R[0][2]) / r[0],
      b = (px * R[1][0] + py * R[1][1] + pz * R[1][2]) / r[1],
      e = (px * R[2][0] + py * R[2][1] + pz * R[2][2]) / r[2];
    const k0 = Math.sqrt(a * a + b * b + e * e);
    const k1 = Math.sqrt((a / r[0]) ** 2 + (b / r[1]) ** 2 + (e / r[2]) ** 2);
    return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
  };
}
//
function triSlab(A, B, C, r) {
  const ba = sub(B, A),
    cb = sub(C, B),
    ac = sub(A, C),
    nrm = cross(ba, ac),
    nn = dot(nrm, nrm);
  const e1 = cross(ba, nrm),
    e2 = cross(cb, nrm),
    e3 = cross(ac, nrm);
  const seg = (e, p) => {
    const t = clamp(dot(e, p) / dot(e, e));
    const q = madd(p, e, -t);
    return dot(q, q);
  };
  return (x, y, z) => {
    const pa = [x - A[0], y - A[1], z - A[2]],
      pb = [x - B[0], y - B[1], z - B[2]],
      pc = [x - C[0], y - C[1], z - C[2]];
    const inside = Math.sign(dot(e1, pa)) + Math.sign(dot(e2, pb)) + Math.sign(dot(e3, pc));
    const d2 = inside < 2 ? Math.min(seg(ba, pa), seg(cb, pb), seg(ac, pc)) : dot(nrm, pa) ** 2 / nn;
    return Math.sqrt(d2) - r;
  };
}

export function makeField(opt = {}) {
  const frames = modelFrames();
  const D = frames.map((F, k) => digitField(k, F));
  const T = frames[0],
    at = (s, x = 0, y = 0) => add(T.o, ap(T.R, [x, y, s]));
  //
  const thenar = ellipsoid(at(0.014, 0.002, 0.0), T.R, [0.02, 0.015, 0.026]);
  //
  const wA = at(0.0),
    wB = at(0.03, 0, 0.002),
    wC = [0.042, -0.002, 0.08];
  const web = triSlab(wA, wB, wC, 0.009);
  const thumbD = (x, y, z) => smin(D[0].f(x, y, z), thenar(x, y, z), 0.012);
  const inBox = (d, x, y, z) => x > d.lo[0] && x < d.hi[0] && y > d.lo[1] && y < d.hi[1] && z > d.lo[2] && z < d.hi[2];
  const bodyD = (x, y, z) => {
    let p = z > 0.17 ? z - 0.13 : palmD(x, y, z);
    if (x > -0.04 && z > -0.04 && z < 0.2) {
      p = smin(p, web(x, y, z), 0.014);
      p = smin(p, thumbD(x, y, z), 0.016);
    }
    return p;
  };
  const f = (x, y, z) => {
    const p = bodyD(x, y, z);
    if (z < 0.04) return p;
    let d = 1;
    //
    const kk = 0.008 * (1 - sstep(0.004, 0.02, z - kZ(x)));
    for (let k = 1; k < 5; k++) {
      if (!inBox(D[k], x, y, z)) continue;
      const q = D[k].f(x, y, z);
      d = kk > 1e-4 ? smin(d, q, kk) : Math.min(d, q);
    }
    return smin(p, d, 0.011);
  };
  const lo = [-0.085, -0.07, -0.075],
    hi = [0.085, 0.07, 0.13];
  for (const d of D)
    for (let m = 0; m < 3; m++) {
      lo[m] = Math.min(lo[m], d.lo[m] + 0.015);
      hi[m] = Math.max(hi[m], d.hi[m] - 0.015);
    }
  lo[2] = -0.07;
  return { f, bodyD, thumbD, web, D, frames, lo, hi };
}

export function grad(f, x, y, z, e = 0.0004) {
  const a = f(x + e, y - e, z - e),
    b = f(x - e, y - e, z + e),
    c = f(x - e, y + e, z - e),
    d = f(x + e, y + e, z + e);
  return norm([a - b - c + d, -a - b + c + d, -a + b - c + d]);
}

//
export function meshField(f, lo, hi, h) {
  const B = 4;
  const nx = Math.ceil((hi[0] - lo[0]) / h / B) * B + 1,
    ny = Math.ceil((hi[1] - lo[1]) / h / B) * B + 1,
    nz = Math.ceil((hi[2] - lo[2]) / h / B) * B + 1;
  const V = new Float32Array(nx * ny * nz).fill(NaN);
  const id = (i, j, k) => i + nx * (j + ny * k);
  const reach = h * B * 0.87 * 1.6;
  for (let k = 0; k < nz - 1; k += B)
    for (let j = 0; j < ny - 1; j += B)
      for (let i = 0; i < nx - 1; i += B) {
        const c = f(lo[0] + (i + B / 2) * h, lo[1] + (j + B / 2) * h, lo[2] + (k + B / 2) * h);
        const far = Math.abs(c) > reach;
        for (let kk = k; kk <= k + B; kk++)
          for (let jj = j; jj <= j + B; jj++)
            for (let ii = i; ii <= i + B; ii++) {
              const q = id(ii, jj, kk);
              if (far) {
                if (V[q] !== V[q]) V[q] = c > 0 ? 1e3 : -1e3;
              } else if (V[q] !== V[q] || Math.abs(V[q]) === 1e3)
                V[q] = f(lo[0] + ii * h, lo[1] + jj * h, lo[2] + kk * h);
            }
      }
  const cell = new Int32Array(nx * ny * nz).fill(-1),
    P = [];
  const sy = nx,
    sz = nx * ny;
  const off = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1];
  const E = [
    [0, 1],
    [2, 3],
    [4, 5],
    [6, 7],
    [0, 2],
    [1, 3],
    [4, 6],
    [5, 7],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const q = id(i, j, k);
        let m = 0;
        for (let c = 0; c < 8; c++) {
          v[c] = V[q + off[c]];
          if (v[c] < 0) m |= 1 << c;
        }
        if (m === 0 || m === 255) continue;
        let ax = 0,
          ay = 0,
          az = 0,
          n = 0;
        for (const [a, b] of E) {
          if (v[a] < 0 === v[b] < 0) continue;
          const t = v[a] / (v[a] - v[b]);
          ax += (a & 1) + ((b & 1) - (a & 1)) * t;
          ay += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          az += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          n++;
        }
        cell[q] = P.length / 3;
        P.push(lo[0] + (i + ax / n) * h, lo[1] + (j + ay / n) * h, lo[2] + (k + az / n) * h);
      }
  const I = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (!flip) I.push(a, c, b, a, d, c);
    else I.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const q = id(i, j, k),
          s = V[q] < 0;
        if (s !== V[q + 1] < 0) quad(cell[q], cell[q - sy], cell[q - sy - sz], cell[q - sz], s);
        if (s !== V[q + sy] < 0) quad(cell[q], cell[q - sz], cell[q - sz - 1], cell[q - 1], s);
        if (s !== V[q + sz] < 0) quad(cell[q], cell[q - 1], cell[q - 1 - sy], cell[q - sy], s);
      }
  return { P: Float64Array.from(P), I: Uint32Array.from(I) };
}

export function adjacency(n, I) {
  const sets = Array.from({ length: n }, () => []);
  const addE = (a, b) => {
    const L = sets[a];
    if (!L.includes(b)) L.push(b);
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    addE(a, b);
    addE(b, a);
    addE(b, c);
    addE(c, b);
    addE(c, a);
    addE(a, c);
  }
  const start = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) start[i + 1] = start[i] + sets[i].length;
  const nb = new Int32Array(start[n]);
  for (let i = 0; i < n; i++) nb.set(sets[i], start[i]);
  return { start, nb };
}

export function relax(M, A, f, h, iters = 4) {
  const P = M.P,
    n = P.length / 3,
    Q = new Float64Array(P.length);
  const project = () => {
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      for (let it = 0; it < 2; it++) {
        const d = clamp(f(P[o], P[o + 1], P[o + 2]), -h, h);
        if (Math.abs(d) < 2e-5) break;
        const g = grad(f, P[o], P[o + 1], P[o + 2]);
        P[o] -= g[0] * d;
        P[o + 1] -= g[1] * d;
        P[o + 2] -= g[2] * d;
      }
    }
  };
  project();
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < n; i++) {
      let x = 0,
        y = 0,
        z = 0;
      const a = A.start[i],
        b = A.start[i + 1];
      for (let e = a; e < b; e++) {
        const o = A.nb[e] * 3;
        x += P[o];
        y += P[o + 1];
        z += P[o + 2];
      }
      const c = b - a || 1,
        o = i * 3;
      Q[o] = P[o] + (x / c - P[o]) * 0.6;
      Q[o + 1] = P[o + 1] + (y / c - P[o + 1]) * 0.6;
      Q[o + 2] = P[o + 2] + (z / c - P[o + 2]) * 0.6;
    }
    P.set(Q);
    project();
  }
}

//
//
export function splitMesh(M, val) {
  const P = Array.from(M.P),
    I = [],
    src = [],
    cache = new Map();
  const n0 = M.P.length / 3;
  const V = Array.from(val);
  const cut = (a, b) => {
    const key = a < b ? a * 1e6 + b : b * 1e6 + a;
    let c = cache.get(key);
    if (c !== undefined) return c;
    const t = clamp(V[a] / (V[a] - V[b]), 0.02, 0.98);
    c = P.length / 3;
    for (let m = 0; m < 3; m++) P.push(P[a * 3 + m] + (P[b * 3 + m] - P[a * 3 + m]) * t);
    V.push(0);
    src.push([a, b, t]);
    cache.set(key, c);
    return c;
  };
  const side = (i) => V[i] > 0;
  for (let t = 0; t < M.I.length; t += 3) {
    const v = [M.I[t], M.I[t + 1], M.I[t + 2]],
      s = v.map(side),
      cnt = s.filter(Boolean).length;
    if (cnt === 0 || cnt === 3) {
      I.push(...v);
      continue;
    }
    const lone = s.findIndex((q) => q === (cnt === 1));
    const a = v[lone],
      b = v[(lone + 1) % 3],
      c = v[(lone + 2) % 3];
    const ab = cut(a, b),
      ac = cut(a, c);
    I.push(a, ab, ac, ab, b, c, ab, c, ac);
  }
  return { P: Float64Array.from(P), I: Uint32Array.from(I), src, n0 };
}
export function surfPoint(f, th, z) {
  const c = Math.cos(th),
    s = Math.sin(th);
  let r = 0.1;
  for (let i = 0; i < 50; i++) {
    const d = f(c * r, s * r, z);
    if (Math.abs(d) < 2e-5) break;
    r -= clamp(d, -0.01, 0.01);
  }
  return [c * r, s * r, z];
}
