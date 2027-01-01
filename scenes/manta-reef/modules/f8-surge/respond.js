import { Rng, clamp, norm, cross, dot, noise } from './geo.js';

export const HZ = 20;
export const framesOf = (len) => Math.round(len * HZ) + 2;
export const SEG = 8;
const D2R = Math.PI / 180;
const EXT = 14;
const STALK = [0.2, 0.45, 0.75, 0.9, 0.95, 1, 1, 1];

const RESP = {
  bush: { f: 0.9, z: 0.75, lean: 8, swing: 52, stiff: 0.7, trail: 0.45, rot: 0.8, limb: 0.5 },
  clump: { f: 0.85, z: 0.75, lean: 8, swing: 54, stiff: 0.6, trail: 0.4, rot: 1, limb: 0 },
  fan: { f: 0.8, z: 0.78, lean: 6, swing: 58, stiff: 0.8, trail: 0.45, rot: 1, limb: 0.35 },
  tree: { f: 0.85, z: 0.75, lean: 8, swing: 54, stiff: 0.65, trail: 0.4, rot: 1, limb: 0 },
  crinoid: { f: 1.0, z: 0.75, lean: 9, swing: 54, stiff: 0.6, trail: 0.38, rot: 0, limb: 0.5 },
};

function ease(A, n, ex, ez, lim, EXT = 14) {
  const W2 = SEG * 2,
    tp = W2 - 2,
    ang = (B, k) => B[k * W2 + tp] * ex + B[k * W2 + tp + 1] * ez;
  let cur = A;
  for (let it = 0; it < 6; it++) {
    const v = new Float32Array(n);
    let top = 0;
    for (let k = 0; k < n - 1; k++) {
      const a = Math.max(0, k - 4),
        b = Math.min(n - 1, k + 5);
      v[k] = (Math.abs(ang(cur, b) - ang(cur, a)) / (b - a)) * HZ;
      if (k >= EXT && k < n - EXT) top = Math.max(top, v[k]);
    }
    if (top <= lim * 1.02) break;
    let w = new Float32Array(n);
    for (let k = 0; k < n - 1; k++) w[k] = Math.max(1, v[k] / lim) ** 1.5;
    for (let p = 0; p < 2; p++) {
      const q = new Float32Array(n);
      for (let k = 0; k < n - 1; k++) {
        let s = 0,
          c = 0;
        for (let j = -8; j <= 8; j++) {
          const m = clamp(k + j, 0, n - 2),
            g = 9 - Math.abs(j);
          s += w[m] * g;
          c += g;
        }
        q[k] = s / c;
      }
      w = q;
    }
    const C = new Float32Array(n + 1);
    for (let k = 0; k < n - 1; k++) C[k + 1] = C[k] + w[k];
    const off = new Float32Array(n),
      R2 = 30;
    for (let k = 0; k < n; k++) {
      const a = Math.max(0, k - R2),
        b = Math.min(n - 1, k + R2),
        span = C[b] - C[a];
      const want = C[a] + ((k - a) / Math.max(1, b - a)) * span;
      let m = a;
      while (m < b - 1 && C[m + 1] < want) m++;
      off[k] = m + (want - C[m]) / Math.max(1e-6, C[m + 1] - C[m]) - k;
    }
    const B = new Float32Array(cur.length);
    for (let k = 0; k < n; k++) {
      let s = 0,
        c = 0;
      for (let j = -6; j <= 6; j++) {
        const g = 7 - Math.abs(j);
        s += off[clamp(k + j, 0, n - 1)] * g;
        c += g;
      }
      const q = clamp(k + s / c, 0, n - 1.001),
        k0 = q | 0,
        f = q - k0;
      for (let e = 0; e < W2; e++) B[k * W2 + e] = cur[k0 * W2 + e] * (1 - f) + cur[(k0 + 1) * W2 + e] * f;
    }
    cur = B;
  }
  return cur;
}

export function bakeBend(nodes, vel, axis, eye, focal, opt = {}) {
  const LEN = opt.len ?? 7,
    NF = framesOf(LEN),
    NN = nodes.length,
    W = SEG * 8,
    out = new Float32Array(NN * NF * W),
    rod = new Float32Array(NN * 8);
  const R = new Rng(opt.seed || 5),
    u = [0, 0, 0],
    gain = opt.gain ?? 1;
  const sub = 2,
    dt = 1 / HZ / sub,
    pre = 2 * HZ,
    PAD = 30,
    POST = 16;
  const travel = [],
    px = [],
    speeds = [],
    perSec = new Float32Array(Math.ceil(LEN)),
    leans = [],
    swings = [],
    peaks = [],
    rates = [],
    series = [];
  const alongOf = (p) => (p[0] - eye[0]) * axis[0] + (p[2] - eye[2]) * axis[1];
  const mid = nodes.length ? nodes.reduce((a, n) => a + alongOf(n.p), 0) / nodes.length : 0;
  const energy = (n) => {
    let e = 0;
    for (let k = 0; k < NF; k += 5) {
      vel(n.p[0], n.p[1] + 0.3, n.p[2], k / HZ, u);
      e = Math.max(e, Math.hypot(u[0], u[2]));
    }
    return e;
  };
  const E = nodes.map(energy),
    Es = [...E].sort((a, b) => a - b),
    Eref = Es[Math.floor(Es.length * 0.6)] || 0.5;
  const T = NF + pre + PAD + POST,
    K0 = pre + PAD,
    SH = new Float32Array(T * 3);
  {
    const step = Math.max(1, Math.floor(NN / 24));
    let c = 0;
    for (let i = 0; i < NN; i += step) {
      c++;
      const n = nodes[i];
      for (let k = 0; k < T; k++) {
        vel(n.p[0], n.p[1] + 0.3, n.p[2], (k - K0) / HZ, u);
        SH[k * 3] += u[0];
        SH[k * 3 + 1] += u[2];
        SH[k * 3 + 2] += u[1];
      }
    }
    for (let k = 0; k < T * 3; k++) SH[k] /= Math.max(1, c);
  }
  let Sref = 0.2,
    Uref = 0.1;
  for (let k = pre; k < T; k++) {
    Sref = Math.max(Sref, Math.hypot(SH[k * 3], SH[k * 3 + 1]));
    Uref = Math.max(Uref, Math.abs(SH[k * 3 + 2]));
  }
  let lo0 = 0,
    hi0 = 0;
  for (let k = K0; k < K0 + NF; k++) {
    const a = SH[k * 3] * axis[0] + SH[k * 3 + 1] * axis[1];
    lo0 = Math.min(lo0, a);
    hi0 = Math.max(hi0, a);
  }
  const leanS = opt.lean ?? (-lo0 >= hi0 ? -1 : 1);
  const lagK = opt.lags ?? 1,
    fK = opt.f ?? 1,
    clumps = new Map();
  const clumpOf = (c) => {
    if (!clumps.has(c))
      clumps.set(c, {
        lag: R.r(-0.4, 0.4) * lagK,
        tw: R.r(-0.35, 0.35),
        lean: R.r(0.6, 1.4),
        amp: R.r(0.9, 1.1),
        ph: R.r(0, 6.28),
        f: R.r(0.32, 0.5),
      });
    return clumps.get(c);
  };
  const mixS = opt.shared ?? 0.55,
    carry = opt.carry ?? 0.15,
    liftK = opt.lift ?? 0.12,
    amp = opt.amp ?? 1,
    maxRate = (opt.rate ?? 55) * D2R * amp;
  const stiffs = opt.stiffs || [0.62, 0.85, 1.0, 1.12, 1.25];
  const EM = new Float32Array(T * 2);
  if (opt.emph)
    for (let k = 0; k < T; k++) {
      let sx = 0,
        sz = 0,
        sw = 0;
      const ew = 24;
      for (let j = -ew; j <= ew; j += 2) {
        const q = clamp(k + j, 0, T - 1),
          wt = ew + 2 - Math.abs(j);
        sx += SH[q * 3] * wt;
        sz += SH[q * 3 + 1] * wt;
        sw += wt;
      }
      EM[k * 2] = ((SH[k * 3] - sx / sw) / Sref) * opt.emph;
      EM[k * 2 + 1] = ((SH[k * 3 + 1] - sz / sw) / Sref) * opt.emph;
    }
  const order = new Map();
  if (opt.order) {
    const by = new Map();
    nodes.forEach((n, i) => {
      if (n.grp !== undefined && n.lc) {
        if (!by.has(n.grp)) by.set(n.grp, []);
        by.get(n.grp).push(i);
      }
    });
    for (const L of by.values()) {
      const al = (i) => nodes[i].lc[0] * axis[0] + nodes[i].lc[2] * axis[1];
      L.sort((a, b) => al(a) - al(b));
      L.forEach((i, r) => order.set(i, L.length > 1 ? ((r / (L.length - 1)) * 2 - 1) * opt.order * -leanS : 0));
    }
  }
  const eddy = new Map();
  if (opt.eddy) {
    const cand = [];
    nodes.forEach((n, i) => {
      if (!n.fork || n.limb || n.face) return;
      let ab = 0,
        bb = 0,
        dd = 0;
      const L = [];
      for (let k = K0; k < K0 + NF; k += 4) {
        vel(n.p[0], n.p[1] + 0.3, n.p[2], (k - K0) / HZ, u);
        L.push([u[0], u[2], SH[k * 3], SH[k * 3 + 1]]);
        ab += u[0] * SH[k * 3] + u[2] * SH[k * 3 + 1];
        bb += SH[k * 3] ** 2 + SH[k * 3 + 1] ** 2;
      }
      const g = Math.max(0.3, ab / (bb || 1));
      for (const q of L) dd += (q[0] - g * q[2]) ** 2 + (q[1] - g * q[3]) ** 2;
      const d = Math.hypot(n.p[0] - eye[0], n.p[1] - eye[1], n.p[2] - eye[2]);
      if (d > (opt.eddyFar ?? 8.5) || (opt.eddyIn && !opt.eddyIn(n.p))) return;
      cand.push({ i, g, w: Math.sqrt(dd / (bb || 1)) / g / (d / 6) });
    });
    cand.sort((a, b) => b.w - a.w);
    for (const c of cand) {
      if (eddy.size >= opt.eddy) break;
      const p = nodes[c.i].p;
      if ([...eddy.keys()].some((j) => Math.hypot(nodes[j].p[0] - p[0], nodes[j].p[2] - p[2]) < 0.8)) continue;
      eddy.set(c.i, c);
    }
  }
  const groups = new Map(),
    spread = opt.spread ?? 0.8,
    each = [],
    inner = [];
  const solve = (n, i) => {
    const P = RESP[n.kind] || RESP.tree,
      L = Math.max(0.15, n.len || 0.6),
      C = clumpOf(n.clump ?? i),
      give = (n.give || 1) * gain;
    const ax = norm(n.ax || [0, 1, 0]),
      root = n.root || [n.p[0], n.p[1] - L * 0.7, n.p[2]];
    const soft = n.soft ?? R.pick(stiffs) * R.r(0.95, 1.05);
    const w = 2 * Math.PI * P.f * fK * R.r(0.9, 1.12) * (1.25 - 0.25 * soft) * clamp(Math.sqrt(0.9 / L), 0.9, 1.15),
      z = P.z * R.r(0.92, 1.1);
    const lag =
      (opt.lag ?? 0.0) +
      (n.lag || 0) +
      (n.apart || 0) * (n.loose ?? opt.loose ?? 0) * 0.9 +
      clamp((alongOf(n.p) - mid) / (opt.front || 12), -0.35, 0.35) * lagK +
      C.lag +
      (R.r(-0.2, 0.2) + (soft - 1) * 0.3) * lagK * (n.lag !== undefined ? 0.3 : 1);
    const tw = C.tw + R.r(-0.2, 0.2),
      ca = Math.cos(tw),
      sa = Math.sin(tw),
      lx = (axis[0] * ca - axis[1] * sa) * leanS,
      lz = (axis[1] * ca + axis[0] * sa) * leanS;
    const lean = P.lean * D2R * C.lean * R.r(0.8, 1.2) * (opt.stand ?? 1);
    const expo = eddy.has(i)
      ? clamp(0.7 + 0.3 * (E[i] / Eref), 0.85, 1.1)
      : clamp(0.85 + 0.15 * (E[i] / Eref), 0.88, 1.08);
    const total =
      (n.swing
        ? n.swing * D2R * (0.97 + 0.03 * C.amp) * gain
        : Math.min((opt.most ?? 80) * D2R, P.swing * D2R * C.amp * soft * give * expo)) * amp;
    const loose = n.loose ?? opt.loose ?? 0,
      settle = n.settle ?? (n.face ? (opt.settle ?? (n.calm ? clamp((1 - n.calm) * 10, 0, 0.8) : 0)) : 0);
    const trail = P.trail * R.r(0.85, 1.25) * (0.7 + 0.3 * soft),
      own = R.r(0, 6.28),
      ownF = C.f * R.r(0.85, 1.2),
      ownA = (opt.own ?? 0.3) * R.r(0.7, 1.3);
    const S = [];
    for (let k = 0; k < T; k++) {
      vel(n.p[0], n.p[1] + 0.3, n.p[2], (k - K0) / HZ - lag, u);
      S.push([u[0], u[1], u[2]]);
    }
    const ref = Math.max(0.25, 0.6 * E[i] + 0.4 * Eref);
    let face = null,
      fsign = 1;
    if (n.face) {
      const fl = Math.hypot(n.face[0], n.face[2]) || 1;
      face = [n.face[0] / fl, n.face[2] / fl];
      fsign = face[0] * axis[0] + face[1] * axis[1] < 0 ? -1 : 1;
    }
    const V = new Float32Array(T * 3);
    for (let k = 0; k < T; k++) {
      const q = S[k],
        ks = clamp(Math.round(k - lag * HZ), 0, T - 1);
      V[k * 3] = (q[0] / ref) * (1 - mixS) + (SH[ks * 3] / Sref) * mixS + EM[ks * 2];
      V[k * 3 + 1] = (q[2] / ref) * (1 - mixS) + (SH[ks * 3 + 1] / Sref) * mixS + EM[ks * 2 + 1];
      V[k * 3 + 2] = (0.4 * q[1] + 0.6 * SH[ks * 3 + 2]) / Uref;
    }
    const ED = eddy.get(i),
      EK = opt.eddyK ?? 1;
    if (ED) {
      const Dv = new Float32Array(T * 2);
      let dm = 1e-3;
      for (let k = 0; k < T; k++) {
        const ks = clamp(Math.round(k - lag * HZ), 0, T - 1);
        Dv[k * 2] = (S[k][0] - ED.g * SH[ks * 3]) / Sref;
        Dv[k * 2 + 1] = (S[k][2] - ED.g * SH[ks * 3 + 1]) / Sref;
        if (k >= K0 && k < K0 + NF) dm = Math.max(dm, Math.hypot(Dv[k * 2], Dv[k * 2 + 1]));
      }
      const dk = (0.3 * EK) / Math.max(0.15, dm);
      let en = 0,
        ph = own;
      for (let k = 0; k < T; k++) {
        const ks = clamp(Math.round(k - lag * HZ), 0, T - 1),
          sp = Math.hypot(SH[ks * 3], SH[ks * 3 + 1]) / Sref;
        en += ((sp - en) * (sp > en ? 1.5 : 0.45)) / HZ;
        ph += (2 * Math.PI * (0.35 + 0.25 * en)) / HZ;
        let sx = 0,
          sz = 0;
        for (let j = -6; j <= 6; j += 2) {
          const q = clamp(k + j, 0, T - 1);
          sx += Dv[q * 2] / 7;
          sz += Dv[q * 2 + 1] / 7;
        }
        const c = 0.2 * EK * en * (1.3 - 0.6 * Math.min(1, sp));
        V[k * 3] += sx * dk + c * Math.cos(ph);
        V[k * 3 + 1] += sz * dk + c * Math.sin(ph);
      }
    }
    const X = new Float32Array(T * 2);
    let xm = 0.1,
      vm = 0.1;
    const xs = [0, 0];
    for (let k = 0; k < T; k++)
      for (let a = 0; a < 2; a++) {
        xs[a] += (V[k * 3 + a] - xs[a] * 0.9) / HZ;
        X[k * 2 + a] = xs[a];
      }
    for (let k = K0; k < K0 + NF; k++) {
      xm = Math.max(xm, Math.hypot(X[k * 2], X[k * 2 + 1]));
      vm = Math.max(vm, Math.hypot(V[k * 3], V[k * 3 + 1]));
    }
    const drive = new Float32Array(T * 2);
    for (let k = 0; k < T; k++) {
      const t = (k - K0) / HZ;
      let dx = (V[k * 3] / vm) * (1 - carry) + (X[k * 2] / xm) * carry,
        dz = (V[k * 3 + 1] / vm) * (1 - carry) + (X[k * 2 + 1] / xm) * carry;
      const dl = Math.hypot(V[k * 3], V[k * 3 + 1]) / vm;
      const a1 =
          Math.sin(2 * Math.PI * ownF * t + C.ph + own * 0.25) + 0.4 * Math.sin(2 * Math.PI * ownF * 1.7 * t + own),
        a2 = Math.sin(2 * Math.PI * ownF * 1.31 * t + own),
        gust = ownA * (0.6 + 0.5 * Math.min(1, dl));
      dx += gust * (a1 * 0.7 * axis[0] - a2 * 0.7 * axis[1]);
      dz += gust * (a1 * 0.7 * axis[1] + a2 * 0.7 * axis[0]);
      {
        const al = dx * axis[0] + dz * axis[1],
          cr = -dx * axis[1] + dz * axis[0],
          kk = ED ? (opt.cross ?? 0.6) + 0.25 : (opt.cross ?? 0.6);
        dx = al * axis[0] - cr * kk * axis[1];
        dz = al * axis[1] + cr * kk * axis[0];
      }
      if (face) {
        const m = (dx * face[0] + dz * face[1]) * 0.25 + (dx * axis[0] + dz * axis[1]) * fsign * 0.25;
        dx = face[0] * m + dx * 0.7;
        dz = face[1] * m + dz * 0.7;
      }
      const lf = clamp(V[k * 3 + 2], -1.2, 1.2) * liftK;
      dx -= axis[1] * lf;
      dz += axis[0] * lf;
      drive[k * 2] = dx;
      drive[k * 2 + 1] = dz;
    }
    const sm = new Float32Array(T * 2),
      hw = opt.smooth ?? 5;
    for (let k = 0; k < T; k++) {
      let sx = 0,
        sz = 0,
        sw = 0;
      for (let j = -hw; j <= hw; j++) {
        const q = clamp(k + j, 0, T - 1),
          wt = hw + 1 - Math.abs(j);
        sx += drive[q * 2] * wt;
        sz += drive[q * 2 + 1] * wt;
        sw += wt;
      }
      sm[k * 2] = sx / sw;
      sm[k * 2 + 1] = sz / sw;
    }
    let ex0 = face ? face[0] * fsign * 0.4 + axis[0] : axis[0],
      ez0 = face ? face[1] * fsign * 0.4 + axis[1] : axis[1];
    const en = Math.hypot(ex0, ez0) || 1;
    ex0 /= en;
    ez0 /= en;
    const span = (A) => {
      let lo = 1e9,
        hi = -1e9;
      for (let k = K0; k < K0 + NF; k++) {
        const a = A[k * 2] * ex0 + A[k * 2 + 1] * ez0;
        lo = Math.min(lo, a);
        hi = Math.max(hi, a);
      }
      return [lo, hi];
    };
    const [d0, d1] = span(sm),
      sc0 = total / Math.max(0.2, d1 - d0),
      dc = ((d0 + d1) / 2) * (opt.even ?? 0.6);
    let lx2 = lx,
      lz2 = lz;
    if (face) {
      lx2 = face[0] * fsign * leanS;
      lz2 = face[1] * fsign * leanS;
    }
    for (let k = 0; k < T; k++) {
      drive[k * 2] = (sm[k * 2] - ex0 * dc) * sc0 + lx2 * lean;
      drive[k * 2 + 1] = (sm[k * 2 + 1] - ez0 * dc) * sc0 + lz2 * lean;
    }
    if (opt.across) {
      const E0 = n.eye || eye,
        vx = n.p[0] - E0[0],
        vz = n.p[2] - E0[2],
        vl = Math.hypot(vx, vz) || 1;
      let rx = -vz / vl,
        rz = vx / vl;
      if (rx * axis[0] + rz * axis[1] < 0) {
        rx = -rx;
        rz = -rz;
      }
      const an =
          clamp(Math.atan2(axis[0] * rz - axis[1] * rx, axis[0] * rx + axis[1] * rz), -0.8, 0.8) *
          opt.across *
          (face ? (opt.fanAcross ?? 0.85) : 1),
        c = Math.cos(an),
        s = Math.sin(an);
      for (let k = 0; k < T; k++) {
        const x = drive[k * 2],
          z = drive[k * 2 + 1];
        drive[k * 2] = x * c - z * s;
        drive[k * 2 + 1] = x * s + z * c;
      }
      [ex0, ez0] = [ex0 * c - ez0 * s, ex0 * s + ez0 * c];
      [lx2, lz2] = [lx2 * c - lz2 * s, lx2 * s + lz2 * c];
    }
    for (let k = 1; k < T; k++) {
      const mx = drive[k * 2] - drive[k * 2 - 2],
        mz = drive[k * 2 + 1] - drive[k * 2 - 1],
        m = Math.hypot(mx, mz) * HZ;
      const mr = (face ? maxRate * (opt.fanRate ?? 1) : maxRate) * (n.calm ?? 1);
      if (m > mr) {
        const f = mr / m;
        drive[k * 2] = drive[k * 2 - 2] + mx * f;
        drive[k * 2 + 1] = drive[k * 2 - 1] + mz * f;
      }
    }
    const prof = [],
      th = new Float32Array(SEG * 2),
      tv = new Float32Array(SEG * 2),
      om = [],
      stf = P.stiff * (1.5 - 0.5 * soft),
      base = opt.base ?? 0.7;
    const fk = n.fork || 0;
    for (let s = 0; s < SEG; s++) {
      const f = (s + 0.5) / SEG;
      const p0 = fk
        ? f < fk
          ? 0.8 * Math.sqrt(f / fk)
          : 0.8 + 0.22 * ((f - fk) / (1 - fk))
        : base * Math.pow(f, 0.35) + (1.05 - base) * Math.pow(f, stf);
      prof.push(fk && opt.stalk ? p0 + (STALK[s] - p0) * opt.stalk : p0);
      om.push(w * (1.3 - 0.5 * f));
    }
    for (let s = 0; s < SEG; s++) {
      th[s * 2] = drive[PAD * 2] * prof[s];
      th[s * 2 + 1] = drive[PAD * 2 + 1] * prof[s];
    }
    const EXT = loose ? 22 : 14;
    const TH = new Float32Array(NF * SEG * 2);
    let TX = new Float32Array((NF + 2 * EXT) * SEG * 2);
    for (let k = -pre; k < NF + EXT; k++) {
      for (let it = 0; it < sub; it++)
        for (let s = 0; s < SEG; s++) {
          const f = (s + 0.5) / SEG,
            tq =
              k +
              K0 -
              trail *
                HZ *
                (opt.trail ?? 1) *
                (fk
                  ? f < fk
                    ? 0.3 * (f / fk)
                    : 0.3 + ((opt.crownTrail ?? 0.4) + 0.6 * loose) * ((f - fk) / (1 - fk))
                  : f ** 1.3 * (1 + 0.4 * loose)),
            k0 = clamp(Math.floor(tq), 0, T - 2),
            fr = clamp(tq - k0, 0, 1),
            ws = om[s];
          for (let a = 0; a < 2; a++) {
            const q = s * 2 + a,
              tg = (drive[k0 * 2 + a] * (1 - fr) + drive[k0 * 2 + 2 + a] * fr) * prof[s];
            const below = s ? th[q - 2] * (prof[s] / prof[s - 1]) : tg;
            const goal = tg * (1 - (opt.couple ?? 0.25)) + below * (opt.couple ?? 0.25);
            tv[q] += (ws * ws * (goal - th[q]) - 2 * z * ws * tv[q]) * dt;
            th[q] += tv[q] * dt;
          }
        }
      if (k >= 0 && k < NF) TH.set(th, k * SEG * 2);
      if (k >= -EXT) TX.set(th, (k + EXT) * SEG * 2);
    }
    let t0 = 1e9,
      t1 = -1e9;
    const tip = (SEG - 1) * 2;
    for (let k = 0; k < NF; k++) {
      const a = TH[k * SEG * 2 + tip] * ex0 + TH[k * SEG * 2 + tip + 1] * ez0;
      t0 = Math.min(t0, a);
      t1 = Math.max(t1, a);
    }
    const fix = clamp(total / Math.max(0.05, t1 - t0), 0.7, 1.6);
    for (let k = 0; k < NF; k++)
      for (let s = 0; s < SEG; s++) {
        const q = (k * SEG + s) * 2,
          cx = lx2 * lean * prof[s],
          cz = lz2 * lean * prof[s];
        TH[q] = cx + (TH[q] - cx) * fix;
        TH[q + 1] = cz + (TH[q + 1] - cz) * fix;
      }
    for (let k = 0; k < NF + 2 * EXT; k++)
      for (let s = 0; s < SEG; s++) {
        const q = (k * SEG + s) * 2,
          cx = lx2 * lean * prof[s],
          cz = lz2 * lean * prof[s];
        TX[q] = cx + (TX[q] - cx) * fix;
        TX[q + 1] = cz + (TX[q + 1] - cz) * fix;
      }
    if (opt.ease) {
      TX = ease(
        TX,
        NF + 2 * EXT,
        ex0,
        ez0,
        ((opt.ease * D2R * amp * total) / (opt.easeAt ?? 1.22)) * (face ? (opt.fanRate ?? 1) : 1) * (1 - 0.3 * settle),
        EXT,
      );
      TH.set(TX.subarray(EXT * SEG * 2, (EXT + NF) * SEG * 2));
    }
    return {
      P,
      L,
      ax,
      root,
      TH,
      TX,
      drive,
      fix,
      own,
      ex0,
      ez0,
      prof,
      lx2,
      lz2,
      lean,
      total,
      S,
      fk,
      loose,
      settle,
      EXT,
    };
  };
  nodes.forEach((n, i) => {
    let G = n.grp === undefined ? null : groups.get(n.grp);
    if (!G) {
      G = solve(n, i);
      if (n.grp !== undefined) groups.set(n.grp, G);
    }
    const { P, L, ax, root, drive, fix, own, ex0, ez0, prof, lx2, lz2, lean, total, S, fk, loose, settle, EXT } = G;
    let TH = G.TH;
    if (fk || n.split) {
      let dl =
        (R.r(-0.22, 0.28) * spread +
          (order.get(i) || 0) * (n.split ? (opt.fanOrder ?? 0.8 + 0.3 * (n.body || 0)) : 1)) *
        HZ;
      const r0 = n.split ? 0.12 : opt.order ? 0.15 : fk;
      let am = 1 + R.r(-0.14, 0.14) * (opt.reach ?? spread);
      const tw = R.r(-0.16, 0.16) * spread * (1 + 0.5 * loose),
        ct = Math.cos(tw),
        st = Math.sin(tw);
      const ph = R.r(0, 6.28),
        wf = R.r(2.2, 3.4),
        wa = 0.07 * total * (opt.limbOwn ?? spread) * (1 + 0.3 * loose);
      if (loose) {
        const rk = opt.order ? (order.get(i) || 0) / opt.order : 0;
        dl = clamp(dl * (1 + 0.35 * loose) + rk * 0.27 * loose * HZ, -1.0 * HZ, 1.0 * HZ);
        const room = clamp((76 * D2R * amp - total) / Math.max(0.05, total), 0, 0.1);
        am =
          1 +
          (am - 1) * (1 + 0.2 * loose) +
          Math.min(room, loose * (n.split ? 0.05 : 0.1)) +
          loose * 0.03 * [0.6, -1, 1, -0.6, 0.2][(n.limb || 0) % 5];
      }
      TH = new Float32Array(G.TH.length);
      for (let k = 0; k < NF; k++) {
        const q = clamp(k - dl + EXT, 0, NF + 2 * EXT - 1.001),
          k0 = q | 0,
          fr = q - k0,
          t = k / HZ;
        const wx = Math.sin(t * wf + ph) * wa,
          wz = Math.sin(t * wf * 0.77 + ph * 2) * wa;
        for (let s = 0; s < SEG; s++) {
          const o = (k * SEG + s) * 2,
            f = (s + 0.5) / SEG,
            g = clamp((f - r0) / 0.3, 0, 1);
          if (g <= 0) {
            TH[o] = G.TH[o];
            TH[o + 1] = G.TH[o + 1];
            continue;
          }
          const cx = lx2 * lean * prof[s],
            cz = lz2 * lean * prof[s],
            o0 = (k0 * SEG + s) * 2,
            o1 = o0 + SEG * 2;
          const TX = G.TX,
            dx = TX[o0] * (1 - fr) + TX[o1] * fr - cx,
            dz = TX[o0 + 1] * (1 - fr) + TX[o1 + 1] * fr - cz;
          const nx = cx + (dx * ct - dz * st) * am + (wx * ex0 - wz * ez0) * prof[s],
            nz = cz + (dx * st + dz * ct) * am + (wx * ez0 + wz * ex0) * prof[s];
          TH[o] = G.TH[o] + (nx - G.TH[o]) * g;
          TH[o + 1] = G.TH[o + 1] + (nz - G.TH[o + 1]) * g;
        }
      }
      if (opt.limbFit) {
        const tp = (SEG - 1) * 2;
        let a0 = 1e9,
          a1 = -1e9;
        for (let k = 0; k < NF; k++) {
          const v = TH[k * SEG * 2 + tp] * ex0 + TH[k * SEG * 2 + tp + 1] * ez0;
          a0 = Math.min(a0, v);
          a1 = Math.max(a1, v);
        }
        const fx = clamp((total * opt.limbFit * am) / Math.max(0.05, a1 - a0), 0.8, 1.25);
        for (let k = 0; k < NF; k++)
          for (let s = 0; s < SEG; s++) {
            const o = (k * SEG + s) * 2,
              g = clamp(((s + 0.5) / SEG - r0) / 0.3, 0, 1),
              m = 1 + (fx - 1) * g,
              cx = lx2 * lean * prof[s],
              cz = lz2 * lean * prof[s];
            TH[o] = cx + (TH[o] - cx) * m;
            TH[o + 1] = cz + (TH[o + 1] - cz) * m;
          }
      }
    }
    if (loose && !settle && opt.ease)
      TH = ease(
        TH,
        NF,
        ex0,
        ez0,
        ((opt.ease * D2R * amp * total) / (opt.easeAt ?? 1.22)) * (n.face ? (opt.fanRate ?? 1) : 1) * 1.35,
        0,
      );
    if (settle && opt.ease)
      TH = ease(
        TH,
        NF,
        ex0,
        ez0,
        ((opt.ease * D2R * amp * total) / (opt.easeAt ?? 1.22)) *
          (n.face ? (opt.fanRate ?? 1) : 1) *
          (1.15 - 0.4 * settle),
        0,
      );
    if (n.maxSwing) {
      const tp = (SEG - 1) * 2;
      let a0 = 1e9,
        a1 = -1e9;
      for (let k = 0; k < NF; k++) {
        const v = TH[k * SEG * 2 + tp] * ex0 + TH[k * SEG * 2 + tp + 1] * ez0;
        a0 = Math.min(a0, v);
        a1 = Math.max(a1, v);
      }
      const fx = Math.min(1, (n.maxSwing * D2R * amp) / Math.max(0.05, a1 - a0));
      if (fx < 1) {
        TH = TH.slice();
        const mid = (a0 + a1) / 2;
        for (let k = 0; k < NF; k++)
          for (let s = 0; s < SEG; s++) {
            const o = (k * SEG + s) * 2,
              c = (mid * prof[s]) / prof[SEG - 1],
              cx = ex0 * c,
              cz = ez0 * c;
            TH[o] = cx + (TH[o] - cx) * fx;
            TH[o + 1] = cz + (TH[o + 1] - cz) * fx;
          }
      }
    }
    const seg = L / SEG,
      rotK = P.rot,
      tip = (SEG - 1) * 2;
    rod.set(
      [
        root[0],
        root[1],
        root[2],
        L,
        ax[0],
        ax[1],
        ax[2],
        fk || n.split ? 0 : Math.min(0.006, 0.005 * clamp(L * 1.5, 0.5, 1.3)),
      ],
      i * 8,
    );
    const d = Math.hypot(n.p[0] - eye[0], n.p[1] - eye[1], n.p[2] - eye[2]);
    let lo = 1e9,
      hi = -1e9,
      alo = 1e9,
      ahi = -1e9,
      prev = null,
      pk = 0,
      rt = 0;
    const ser = [],
      angs = [];
    for (let k = 0; k < NF; k++) {
      const kc = k + K0,
        T_ = k * SEG * 2;
      const ka = clamp(kc + 6, 0, T - 1),
        kb = clamp(kc - 6, 0, T - 1),
        tt = k / HZ;
      const wob = 0.06 * Math.sin(tt * 2.3 + own);
      const lk = P.limb * (n.face ? (opt.fanLimb ?? 1) : 1);
      let ex = ((drive[ka * 2] - drive[kb * 2]) * fix + wob * axis[0] - wob * axis[1] * 0.5) * lk,
        ez = ((drive[ka * 2 + 1] - drive[kb * 2 + 1]) * fix + wob * axis[1] + wob * axis[0] * 0.5) * lk;
      if (n.face && n.body) {
        const a = Math.max(0, k - 8) * SEG * 2 + tip,
          b = T_ + tip,
          fk2 = (opt.fanLag ?? 0.35) * n.body * (1 + 0.4 * loose);
        ex = (TH[a] - TH[b]) * fk2;
        ez = (TH[a + 1] - TH[b + 1]) * fk2;
      }
      if (!n.face && opt.tipK) {
        const a = Math.max(0, k - 7) * SEG * 2 + tip,
          b = T_ + tip;
        const tk = opt.tipK * (1 + 1.2 * loose);
        ex = (TH[a] - TH[b]) * tk;
        ez = (TH[a + 1] - TH[b + 1]) * tk;
      }
      let x = 0,
        y = 0,
        zz = 0;
      const o = (k * NN + i) * W;
      for (let s = 0; s < SEG; s++) {
        const bx = TH[T_ + s * 2],
          bz = TH[T_ + s * 2 + 1],
          ang = Math.hypot(bx, bz);
        let dir = ax,
          rv = [0, 0, 0];
        if (ang > 1e-5) {
          let h = [bx / ang, 0, bz / ang];
          const c = dot(h, ax);
          h = [h[0] - ax[0] * c, -ax[1] * c, h[2] - ax[2] * c];
          const hl = Math.hypot(h[0], h[1], h[2]) || 1;
          h = [h[0] / hl, h[1] / hl, h[2] / hl];
          const knee = (n.knee ?? 0.72) * Math.max(1, amp),
            A = ang > knee ? knee + 0.15 * Math.tanh((ang - knee) / 0.15) : ang,
            cs = Math.cos(A),
            sn = Math.sin(A);
          dir = [ax[0] * cs + h[0] * sn, ax[1] * cs + h[1] * sn, ax[2] * cs + h[2] * sn];
          const r = cross(ax, h);
          rv = [r[0] * A * rotK, r[1] * A * rotK, r[2] * A * rotK];
          if (s === SEG - 1) pk = Math.max(pk, A);
        }
        x += (dir[0] - ax[0]) * seg;
        y += (dir[1] - ax[1]) * seg;
        zz += (dir[2] - ax[2]) * seg;
        const e = o + s * 8,
          g = (s + 1) / SEG,
          f = g ** 1.5 * L * 0.55;
        out[e] = x;
        out[e + 1] = y;
        out[e + 2] = zz;
        out[e + 3] = ex * f;
        out[e + 4] = rv[0];
        out[e + 5] = rv[1];
        out[e + 6] = rv[2];
        out[e + 7] = ez * f;
      }
      const al = x * ex0 + zz * ez0,
        ta = TH[T_ + tip] * ex0 + TH[T_ + tip + 1] * ez0;
      lo = Math.min(lo, al);
      hi = Math.max(hi, al);
      alo = Math.min(alo, ta);
      ahi = Math.max(ahi, ta);
      ser.push(al);
      angs.push(ta);
      if (k >= 10) rt = Math.max(rt, Math.abs(ta - angs[k - 10]) * 2);
      if (k % 40 === 0 && i % 7 === 0) {
        const q = S[kc];
        speeds.push(Math.hypot(q[0], q[1], q[2]));
      }
      const yy = out[o + (SEG - 1) * 8 + 1];
      if (prev && k < Math.floor(LEN * HZ))
        perSec[Math.floor(k / HZ)] += (Math.hypot(x - prev[0], yy - prev[1], zz - prev[2]) * HZ * focal) / d / NN / HZ;
      prev = [x, yy, zz];
    }
    each.push({ travelM: hi - lo, travelPx: ((hi - lo) * focal) / d, swing: (ahi - alo) / D2R, peak: pk / D2R });
    if (fk || n.split) {
      if (G.prev) {
        const A = G.prev,
          B = ser;
        let ab = 0,
          aa = 0,
          bb = 0;
        for (let k = 3; k < NF; k++) {
          const p = A[k] - A[k - 3],
            q = B[k] - B[k - 3];
          ab += p * q;
          aa += p * p;
          bb += q * q;
        }
        inner.push(ab / (Math.sqrt(aa * bb) || 1));
      }
      G.prev = ser;
    }
    travel.push(hi - lo);
    px.push(((hi - lo) * focal) / d);
    leans.push(lean / D2R);
    swings.push((ahi - alo) / D2R);
    peaks.push(pk / D2R);
    rates.push(rt / D2R);
    if (!n.limb) series.push(ser);
  });
  const med = (A, q = 0.5) => {
    const B = [...A].sort((a, b) => a - b);
    return B[Math.floor(B.length * q)] || 0;
  };
  let shared = 0,
    total = 0;
  const mean = series.map((s) => s.reduce((a, b) => a + b, 0) / s.length),
    sd = series.map((s, j) => Math.sqrt(s.reduce((a, b) => a + (b - mean[j]) ** 2, 0) / s.length) || 1);
  for (let k = 0; k < NF; k++) {
    let c = 0;
    series.forEach((s, j) => {
      const v = (s[k] - mean[j]) / sd[j];
      c += v / series.length;
      total += (v * v) / series.length;
    });
    shared += c * c;
  }
  return {
    data: out,
    rod,
    W,
    NF,
    each,
    stats: {
      nodes: NN,
      limbSpeedCorr: +med(inner).toFixed(2),
      travelM: +med(travel).toFixed(2),
      travelPx: Math.round(med(px)),
      leanDeg: Math.round(med(leans)),
      tipSwingDeg: Math.round(med(swings)),
      swingRange: [Math.round(med(swings, 0.1)), Math.round(med(swings, 0.9))],
      peakDeg: Math.round(med(peaks)),
      rateDeg: Math.round(med(rates)),
      pxPerSec: Array.from(perSec, Math.round),
      coherence: +(shared / (total || 1)).toFixed(2),
      eddy: [...eddy.keys()],
      flowMedian: +med(speeds).toFixed(2),
    },
  };
}
