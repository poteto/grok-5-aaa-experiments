//
//
//
//
import { rng, clamp, sat, mix, ss } from '../fir/close/kit.js';
import { strokes, trunk, bake, TW, TH, Y0, Y1 } from '../fir/close/dense.js';

export const GEN = {
  tgt: 0.86,
  med: 0.92,
  smooth: 0.5,
  loc: 1.0,
  sunK: 1.3,
  tpush: 0.08,
  splat: 1.9,
  cap: 0.96,
  nd: 0.85,
  cur: 0.95,
  hang: 1.05,
  far: 0.24,
  fgain: 1.32,
  mass: 1.1,
  fcon: 1.3,
  rag: 1.15,
};

//
//
//
//
//
export const HABITS = [
  {
    id: 'A1',
    cls: 'full',
    w: 0.34,
    base: 0.12,
    sh: 0.8,
    at: 0.64,
    blunt: 0.12,
    lop: 0.12,
    irr: 1.3,
    hang: 1.1,
    dens: 1.0,
    n: 110,
    gap: 3,
    droop: 0.35,
    sweep: 0.35,
    seed: 11,
  },
  {
    id: 'A2',
    cls: 'full',
    w: 0.3,
    base: 0.16,
    sh: 0.9,
    at: 0.6,
    blunt: 0.05,
    lop: -0.2,
    irr: 1.45,
    hang: 1.3,
    dens: 1.0,
    n: 105,
    gap: 4,
    droop: 0.55,
    sweep: 0.2,
    arm: 1,
    seed: 23,
  },
  {
    id: 'A3',
    cls: 'stand',
    w: 0.3,
    base: 0.24,
    sh: 0.7,
    at: 0.5,
    blunt: 0.1,
    lop: 0.14,
    irr: 1.35,
    hang: 1.0,
    dens: 1.04,
    n: 105,
    gap: 3,
    droop: 0.3,
    sweep: 0.45,
    seed: 37,
  },
  {
    id: 'A4',
    cls: 'stand',
    w: 0.32,
    base: 0.16,
    sh: 0.9,
    at: 0.7,
    blunt: 0.03,
    lop: -0.1,
    irr: 1.35,
    hang: 1.0,
    dens: 1.06,
    n: 105,
    gap: 3,
    droop: 0.3,
    sweep: 0.4,
    waist: [0.45, 0.3],
    seed: 41,
  },
  {
    id: 'A5',
    cls: 'young',
    w: 0.38,
    base: 0.05,
    sh: 1.0,
    at: 0.8,
    blunt: 0,
    lop: 0.08,
    irr: 1.0,
    hang: 0.8,
    dens: 1.04,
    n: 90,
    gap: 2,
    droop: 0.2,
    sweep: 0.55,
    seed: 53,
  },
  {
    id: 'A6',
    cls: 'old',
    w: 0.44,
    base: 0.14,
    sh: 0.62,
    at: 0.55,
    blunt: 0.25,
    lop: 0.18,
    irr: 1.6,
    hang: 1.3,
    dens: 0.95,
    n: 100,
    gap: 4,
    droop: 0.45,
    sweep: 0.25,
    fork: 1,
    seed: 67,
  },
  {
    id: 'A7',
    cls: 'edge',
    w: 0.36,
    base: 0.08,
    sh: 0.84,
    at: 0.7,
    blunt: 0.08,
    lop: 0.5,
    irr: 1.4,
    hang: 1.15,
    dens: 1.0,
    n: 105,
    gap: 3,
    droop: 0.35,
    sweep: 0.35,
    lean: 0.06,
    seed: 79,
  },
  {
    id: 'A8',
    cls: 'old',
    w: 0.38,
    base: 0.2,
    sh: 0.7,
    at: 0.55,
    blunt: 0.3,
    lop: -0.2,
    irr: 1.6,
    hang: 1.2,
    dens: 0.95,
    n: 100,
    gap: 4,
    droop: 0.4,
    sweep: 0.3,
    arm: 1,
    snap: 0.2,
    seed: 83,
  },
  {
    id: 'A9',
    cls: 'full',
    w: 0.4,
    base: 0.12,
    sh: 0.85,
    at: 0.72,
    blunt: 0.1,
    lop: 0.16,
    irr: 1.45,
    hang: 1.05,
    dens: 1.0,
    n: 110,
    gap: 3,
    droop: 0.35,
    sweep: 0.35,
    fork: 1,
    seed: 97,
  },
  {
    id: 'A10',
    cls: 'young',
    w: 0.28,
    base: 0.08,
    sh: 1.05,
    at: 0.72,
    blunt: 0.03,
    lop: -0.16,
    irr: 1.2,
    hang: 0.9,
    dens: 1.04,
    n: 90,
    gap: 2,
    droop: 0.25,
    sweep: 0.5,
    seed: 101,
  },
  {
    id: 'A11',
    cls: 'spire',
    w: 0.27,
    base: 0.14,
    sh: 1.0,
    at: 0.72,
    blunt: 0,
    lop: 0.15,
    irr: 1.45,
    hang: 1.0,
    dens: 1.06,
    n: 105,
    gap: 3,
    droop: 0.35,
    sweep: 0.45,
    seed: 113,
  },
  {
    id: 'A12',
    cls: 'edge',
    w: 0.33,
    base: 0.13,
    sh: 0.8,
    at: 0.6,
    blunt: 0.15,
    lop: -0.45,
    irr: 1.45,
    hang: 1.2,
    dens: 1.0,
    n: 105,
    gap: 3,
    droop: 0.4,
    sweep: 0.3,
    arm: 1,
    lean: -0.07,
    seed: 127,
  },
  {
    id: 'A14',
    cls: 'worn',
    w: 0.34,
    base: 0.18,
    sh: 0.75,
    at: 0.55,
    blunt: 0.1,
    lop: 0.25,
    irr: 1.6,
    hang: 1.15,
    dens: 1.02,
    n: 105,
    gap: 4,
    droop: 0.45,
    sweep: 0.3,
    waist: [0.38, 0.38],
    snap: 0.1,
    seed: 137,
  },
  {
    id: 'A15',
    cls: 'full',
    w: 0.38,
    base: 0.1,
    sh: 1.0,
    at: 0.8,
    blunt: 0.02,
    lop: -0.25,
    irr: 1.55,
    hang: 1.15,
    dens: 1.08,
    n: 105,
    gap: 3,
    droop: 0.4,
    sweep: 0.3,
    bite: [[0.5, 0.08, 1]],
    tuft: 0.2,
    seed: 149,
  },
  {
    id: 'A16',
    cls: 'worn',
    w: 0.38,
    base: 0.14,
    sh: 0.75,
    at: 0.6,
    blunt: 0.15,
    lop: -0.3,
    irr: 1.65,
    hang: 1.2,
    dens: 1.1,
    n: 105,
    gap: 3,
    droop: 0.5,
    sweep: 0.3,
    bite: [[0.62, 0.08, 1]],
    snap: 0.12,
    tuft: 0.3,
    seed: 151,
  },
  {
    id: 'A17',
    cls: 'old',
    w: 0.46,
    base: 0.12,
    sh: 0.6,
    at: 0.5,
    blunt: 0.35,
    lop: 0.3,
    irr: 1.7,
    hang: 1.3,
    dens: 1.02,
    n: 105,
    gap: 3,
    droop: 0.5,
    sweep: 0.3,
    tuft: 0.35,
    bend: 0.025,
    arm: 1,
    seed: 157,
  },
  {
    id: 'A18',
    cls: 'young',
    w: 0.44,
    base: 0.04,
    sh: 0.85,
    at: 0.75,
    blunt: 0.08,
    lop: 0.3,
    irr: 1.5,
    hang: 0.9,
    dens: 1.04,
    n: 85,
    gap: 2,
    droop: 0.25,
    sweep: 0.5,
    bite: [[0.55, 0.1, -1]],
    lean: 0.05,
    seed: 163,
  },
  {
    id: 'A19',
    cls: 'young',
    w: 0.35,
    base: 0.06,
    sh: 1.0,
    at: 0.78,
    blunt: 0,
    lop: -0.1,
    irr: 1.35,
    hang: 1.0,
    dens: 1.12,
    n: 100,
    gap: 2,
    droop: 0.3,
    sweep: 0.5,
    waist: [0.5, 0.25],
    fork: 1,
    seed: 167,
  },
  {
    id: 'A20',
    cls: 'spire',
    w: 0.29,
    base: 0.16,
    sh: 0.75,
    at: 0.5,
    blunt: 0.05,
    lop: 0.2,
    irr: 1.6,
    hang: 1.1,
    dens: 1.06,
    n: 105,
    gap: 3,
    droop: 0.5,
    sweep: 0.3,
    bite: [[0.62, 0.09, -1]],
    tuft: 0.3,
    bend: 0.02,
    seed: 173,
  },
  {
    id: 'A21',
    cls: 'edge',
    w: 0.4,
    base: 0.06,
    sh: 0.75,
    at: 0.65,
    blunt: 0.15,
    lop: 0.55,
    irr: 1.55,
    hang: 1.25,
    dens: 1.04,
    n: 105,
    gap: 3,
    droop: 0.45,
    sweep: 0.3,
    lean: 0.08,
    bend: 0.02,
    tuft: 0.3,
    seed: 179,
  },
];
//
export const HERO = [
  {
    id: 'A22',
    cls: 'hero',
    w: 0.38,
    base: 0.1,
    sh: 1.0,
    at: 0.8,
    blunt: 0.02,
    lop: -0.25,
    irr: 1.55,
    hang: 1.3,
    dens: 1.08,
    n: 105,
    gap: 3,
    droop: 0.5,
    sweep: 0.25,
    bite: [[0.5, 0.08, 1]],
    tuft: 0.2,
    seed: 149,
    gen: { tgt: 0.84, loc: 1.3, mass: 1.4, cur: 0.9, core: 0.6, part: 1.2, smooth: 0.4 },
  },
];

const hyp = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

export function growAscent(H, P = GEN) {
  if (H.gen) P = { ...P, ...H.gen };
  const R = rng(H.seed * 131 + 17),
    r1 = () => R() * 2 - 1,
    S = strokes(70000);
  const top = 0.975 - (H.snap || 0) * 0.6,
    base = H.base,
    len = top - base,
    R0 = H.w * 0.5 * 0.88,
    AT = H.at || 0.7,
    BL = H.blunt || 0;
  const ph = [R() * 6.3, R() * 6.3, R() * 6.3, R() * 6.3, R() * 6.3, R() * 6.3],
    lean = (H.lean || 0) + r1() * 0.03,
    bend = 0.005 + 0.008 * R() * H.irr;
  const cx = (y) =>
    lean * y +
    bend * (Math.sin(y * 6 + ph[0]) + 0.5 * Math.sin(y * 13 + ph[1])) * y * 1.6 +
    (H.bend || 0) * Math.sin(y * 7 + ph[2]) * ss(0, 0.5, y);
  //
  const SN = H.snap || 0,
    env = (s) => {
      s = sat(SN + s * (1 - SN));
      const u = s / AT;
      return s < AT
        ? Math.pow(u, H.sh) * mix(0.75 + 0.25 * ss(0, 0.15, s), 1, BL) + 0.22 * BL * (1 - u) * ss(0, 0.05, s)
        : 1 - 0.4 * ss(AT + 0.05, 1.08, s);
    };
  //
  const lobe = (y, a) => {
    const c = Math.cos(a),
      w = 0.5 + 0.5 * c;
    return (
      1 +
      H.irr *
        mix(
          0.17 * Math.sin(y * 9 + ph[2]) + 0.09 * Math.sin(y * 19 + ph[3]),
          0.17 * Math.sin(y * 11 + ph[4]) + 0.09 * Math.sin(y * 23 + ph[5]),
          w,
        )
    );
  };
  const pinch = (s) => (H.waist ? 1 - H.waist[1] * (1 - ss(0.02, 0.12, Math.abs(s - H.waist[0]))) : 1);
  const bitten = (s, a) => {
    let k = 1;
    for (const [bs, bw, sd] of H.bite || [])
      k *= 1 - 0.5 * (1 - ss(bw * 0.5, bw * 1.2, Math.abs(s - bs))) * ss(0, 0.5, Math.cos(a) * sd);
    return k;
  };
  const reach = (y, a) => {
    const s = (top - y) / len;
    return Math.max(0.004, R0 * env(s) * pinch(s) * bitten(s, a) * lobe(y, a) * (1 + H.lop * Math.cos(a)));
  };
  const RAG = P.rag || 1,
    TUFT = H.tuft || 0;
  let A = 0;
  for (let i = 0; i < 40; i++) {
    const y = base + ((i + 0.5) / 40) * len;
    A += ((reach(y, 0) + reach(y, Math.PI)) * len) / 40;
  }
  const O = { base, top, len, A, reach, cx };
  //
  const gaps = [];
  for (let k = 0; k < H.gap; k++)
    gaps.push([
      base + len * (0.1 + (0.65 * (k + R())) / H.gap),
      ((k + H.seed) & 1 ? Math.PI : 0) + r1() * 0.5,
      (0.018 + 0.018 * R()) * (0.6 + 0.4 * H.irr),
    ]);
  const inGap = (y, a) => gaps.some((g) => Math.abs(y - g[0]) < g[2] && Math.cos(a - g[1]) > 0.15);
  //
  const limbs = [];
  for (let side = 0; side < 2; side++) {
    let y = top - 0.01 - 0.005 * R(),
      left = 0,
      M = null;
    while (y > base) {
      const s = (top - y) / len,
        step = ((2 * len) / H.n) * (0.6 + 0.8 * s),
        ir = H.irr * (0.6 + 0.5 * ss(0.05, 0.4, s));
      if (left-- <= 0) {
        left = 3 + ((R() * (6 - 2 * TUFT)) | 0);
        M = {
          k: 1 + (0.2 * RAG + 0.1 * TUFT) * r1() * ir,
          t: r1(),
          e: r1(),
          tilt: r1() * 0.3 * RAG * (0.5 + 0.5 * ss(0.1, 0.4, s)),
          hang: 0.7 + 0.7 * R(),
          p: R(),
          m: 0.85 + 0.45 * R(),
          n: left + 1,
        };
        y -= step * (0.3 + 2.2 * R() ** 2 + 2 * TUFT * R()) * H.irr * ss(0.1, 0.45, s) * (P.part ?? 1);
        if (y < base) break;
      }
      const a = side * Math.PI + Math.asin(r1() * 0.75) + (R() < 0.3 ? r1() : 0);
      //
      const mid = 1 - Math.abs(((left + 0.5) / M.n) * 2 - 1);
      let f = M.k * (0.82 + 0.28 * mid) * (1 + 0.12 * r1() * ir);
      const q = R();
      if (q < 0.05) f *= 1.15;
      else if (q < 0.15 && s > 0.25) f *= 0.75;
      const l = Math.max(0.012, Math.min(reach(y, a) * f, R0 * 1.35));
      if (inGap(y, a) || pinch(s) < 0.56 || bitten(s, a) < 0.5 || R() < 0.05 * s * H.irr) {
        if (R() < 0.4) limbs.push({ y, a, l: l * (0.4 + 0.4 * R()), s, bare: 1 });
      } else limbs.push({ y, a, l, s, M, m: M.m * (0.75 + 0.5 * R()) });
      y -= step * mix(0.8, 0.3 + 1.3 * R() * R(), sat(ir)) * 0.8;
    }
  }
  if (SN)
    for (let k = 0; k < 7; k++)
      limbs.push({ y: top + 0.05 * R() - 0.02, a: R() * 6.28, l: 0.02 + 0.04 * R(), s: 0, bare: 1 });
  //
  if (H.arm) {
    const sd = H.lop > 0 ? 0 : Math.PI,
      y = base + len * (0.2 + 0.25 * R()),
      M = { t: 0.5, e: 0.6, tilt: 0.1, hang: 1.3, p: 0.1 };
    for (let k = 0; k < 4; k++)
      limbs.push({ y: y + k * 0.012, a: sd + r1() * 0.4, l: R0 * (1.2 + 0.15 * R()), s: (top - y) / len, M, m: 1.3 });
  }
  for (let k = 0; k < base * 24; k++)
    limbs.push({
      y: base * (0.45 + 0.55 * Math.sqrt(R())),
      a: R() * 6.28,
      l: H.w * (0.05 + 0.16 * R()),
      s: 1.05,
      bare: 1,
    });
  //
  const hid = [];
  for (let v = base + 0.06 + 0.06 * R(); v < top - 0.25 * len; v += 0.07 + 0.08 * R()) {
    hid.push(v);
    limbs.push({
      y: v,
      a: 1.57 + (R() < 0.5 ? 1 : -1) * 0.7,
      l: Math.min(0.16, reach(v, 1.57) * 0.95),
      s: (top - v) / len,
      M: { t: r1(), e: 0.3, tilt: 0, hang: 1, p: 0.8 },
      m: 1.6,
      x: 1,
    });
  }
  const n0 = S.n,
    rad = trunk(S, limbs, cx, H.cls === 'old' ? 0.013 : H.cls === 'young' ? 0.0115 : 0.011, top, R, 1);
  if (SN)
    for (let i = n0; i < S.n; i++) {
      const o = i * 12;
      if (S.d[o + 1] > top + 0.04) {
        S.d[o + 6] = S.d[o + 7] = 0;
        S.d[o + 1] = S.d[o + 4] = top;
      } else if (S.d[o + 1] > top - 0.1) {
        S.d[o + 6] = S.d[o + 7] = 0.004;
        S.d[o + 8] = 2;
      }
    }
  for (let i = n0; i < S.n; i++) {
    const o = i * 12,
      yy = S.d[o + 1],
      th = 0.65 + 0.35 * ss(0.1, 0.4, (top - yy) / len);
    S.d[o + 6] *= th;
    S.d[o + 7] *= th;
    if ((!SN && yy > top - 0.3 * len) || hid.some((v) => Math.abs(yy - v) < 0.035)) S.d[o + 10] = 0;
  }
  const strands = [];
  const strand = (x, y, z, dx, dy, dz, L, g, w, tone, loc, sl, dl = 0.5) => {
    let il = 1 / (hyp(dx, dy, dz) || 1);
    dx *= il;
    dy *= il;
    dz *= il;
    const p = new Float32Array(12),
      st = L / 3;
    p[0] = x;
    p[1] = y;
    p[2] = z;
    for (let k = 1; k <= 3; k++) {
      dy -= g * 0.6 * (0.6 + 0.8 * R()) - r1() * 0.1;
      dx += r1() * 0.22;
      dz += r1() * 0.22;
      il = 1 / hyp(dx, dy, dz);
      dx *= il;
      dy *= il;
      dz *= il;
      x += dx * st;
      y = Math.max(0.03, y + dy * st);
      z += dz * st;
      p[k * 3] = x;
      p[k * 3 + 1] = y;
      p[k * 3 + 2] = z;
    }
    strands.push({ p, L, w, tone, loc, sl, dl });
    return p;
  };
  const pt = (p, f) => {
    const q = clamp(f, 0, 0.999) * 3,
      i = q | 0,
      u = q - i,
      o = i * 3;
    return [mix(p[o], p[o + 3], u), mix(p[o + 1], p[o + 4], u), mix(p[o + 2], p[o + 5], u)];
  };
  let lsum = 0;
  for (const b of limbs) if (!b.bare) lsum += b.l * (0.02 + 0.33 * b.l);
  const ck = P.cur * Math.sqrt(clamp((A * 8) / lsum, 0.5, 4)) * H.dens;
  //
  const bough = (x0, y0, z0, a, l, s, B, m, e0, e1, sw, cross) => {
    const dx = Math.cos(a),
      dz = Math.sin(a),
      sl = dz > 0.38 ? 2 : dz < -0.38 ? 0 : 1,
      up = 1 - ss(0.03, 0.35, s);
    const N = 7,
      pts = [[x0, y0, z0]],
      wob = r1() * 0.3,
      kink = r1() * 0.22,
      kt = 2 + ((R() * 4) | 0),
      st = (l / N) * (1 + 0.3 * Math.abs(e0 + e1));
    let px = x0,
      py = y0,
      pz = z0;
    for (let k = 0; k < N; k++) {
      const t = (k + 0.5) / N,
        e = mix(e0, e1, t * t * (1.6 - 0.6 * t)) + (k >= kt ? kink : 0),
        c = Math.cos(e),
        o = wob * Math.sin(t * 3.1);
      px += (dx - dz * o) * c * st;
      pz += (dz + dx * o) * c * st;
      py = Math.min(1.0, py + Math.sin(e) * st);
      pts.push([px, py, pz]);
    }
    const at = (t) => {
      const f = clamp(t, 0, 0.9999) * N,
        i = f | 0,
        u = f - i,
        p = pts[i],
        q = pts[i + 1];
      return [mix(p[0], q[0], u), mix(p[1], q[1], u), mix(p[2], q[2], u)];
    };
    let t0 = clamp((0.04 + 0.18 * s) * (0.4 + 1.1 * R()), 0.03, 0.45);
    if (cross) t0 = 0.02;
    else if (sl === 2 && s > 0.3 && R() < 0.7) t0 = Math.max(t0, 0.38 * (0.4 + 0.8 * s) * (0.6 + 0.7 * R()));
    const rw = 0.0006 + l * 0.012;
    if (sl < 2 && s > 0.25)
      for (let k = 0; k < Math.min(N - 1, Math.ceil((t0 + 0.2 * R()) * N)); k++) {
        const p = pts[k],
          q = pts[k + 1];
        S.add(
          p[0],
          p[1],
          p[2],
          q[0],
          q[1],
          q[2],
          rw * (1 - (0.8 * k) / N),
          rw * (1 - (0.8 * (k + 1)) / N),
          1,
          0.5,
          -0.2,
          sl,
        );
      }
    const tone = sat(0.5 + 0.3 * B.t + 0.12 * (0.5 - s) + 0.1 * r1());
    const size = 0.62 + 0.38 * sat(s * 4);
    const hk = P.hang * H.hang * B.hang * (0.7 + 0.6 * R()) * (0.45 + 0.55 * ss(0.05, 0.45, s)) * (sw ? 0.8 : 1);
    const le = (0.5 * B.e + 0.2 * r1() + (sl - 1) * 0.45) * P.mass,
      bw = (m * (1 + 0.8 * up)) / Math.pow(0.5 + l * 6, 0.3);
    //
    for (let k = 0; k < 3; k++) {
      const ta = mix(t0, 1, k / 3),
        p = at(ta),
        q = at(mix(t0, 1, (k + 1) / 3));
      strand(
        p[0],
        p[1],
        p[2],
        q[0] - p[0],
        q[1] - p[1],
        q[2] - p[2],
        hyp(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * (k === 2 ? 1.0 : 1),
        0.08,
        bw * 0.85,
        sat(tone + 0.04 * k),
        le + 0.8 * (ta - 0.5) + 0.5,
        sl,
        0.3,
      );
    }
    const nb = Math.max(2, Math.round(((l * (1 - t0)) / 0.02) * ck * (1 + 0.7 * up)));
    for (let k = 0; k < nb; k++) {
      const u = (k + R()) / nb,
        t = mix(t0, 0.97, u),
        p = at(t),
        q = at(t + 0.07),
        p0 = at(t - 0.07);
      let tx = q[0] - p0[0],
        ty = q[1] - p0[1],
        tz = q[2] - p0[2];
      const tl = hyp(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      const fan = (0.75 + 0.3 * ss(0, 0.3, u)) * (1 - 0.3 * ss(0.7, 1.1, u));
      const sd = k & 1 ? 1 : -1,
        s2 = 0.45 + 0.8 * R();
      const L = Math.min(0.085, (0.02 + 0.33 * l) * 1.15) * fan * (0.65 + 0.7 * R()) * size;
      const loc = le + 0.9 * (t - 0.58) + 0.3 * r1(),
        bt = sat(tone + 0.12 * r1() + 0.12 * (t - 0.55));
      const bx = tx - dz * sd * s2,
        bz = tz + dx * sd * s2,
        vy = ty * 0.7 + 0.3 + 0.4 * r1() + 0.3 * sw;
      const T = strand(
        p[0],
        p[1],
        p[2],
        bx,
        vy,
        bz,
        L,
        sw ? 0.2 + 0.3 * R() : (0.45 + 0.4 * hk) * (0.6 + 0.8 * R()),
        bw * 0.85,
        bt,
        loc + 0.5,
        sl,
        0.5,
      );
      //
      const nc = Math.max(2, Math.round((L / 0.008) * ck * (0.7 + 0.6 * R())));
      const cl = Math.min(0.06, (0.02 + 0.028 * R()) * hk * fan * size * (0.75 + 2.4 * l));
      for (let j = 0; j < nc; j++) {
        const f = Math.min(0.99, (j + 1.3 * R()) / (nc + 0.4)),
          c = pt(T, f);
        const Lc = clamp(cl * (0.45 + 1.1 * R()) * (1.08 - 0.35 * f), 0.008, 0.07);
        const ex = bx * 0.7 + r1() * 0.75,
          ey = 0.2 * sw + 0.08 - 0.6 * R() + 0.2 * vy + 0.25 * r1(),
          ez = bz * 0.7 + r1() * 0.75;
        const C = strand(
          c[0],
          c[1],
          c[2],
          ex,
          ey,
          ez,
          Lc,
          0.6 + 0.45 * R(),
          bw * (1 + 0.3 * r1()),
          sat(bt + 0.07 * r1()),
          loc + 0.05 + 0.35 * r1() + 0.25 * ey,
          sl,
          0.85,
        );
        if (Lc > 0.022 && R() < 0.38) {
          const d = pt(C, 0.25 + 0.4 * R());
          strand(
            d[0],
            d[1],
            d[2],
            ex + (j & 1 ? 1 : -1) * (0.6 + 0.8 * R()),
            ey + 0.1,
            ez + r1(),
            Lc * 0.55,
            0.7,
            bw * 0.85,
            bt,
            loc - 0.1 + 0.3 * r1(),
            sl,
            0.7,
          );
        }
      }
    }
  };
  for (const b of limbs) {
    const x0 = cx(b.y);
    if (b.bare) {
      const dx = Math.cos(b.a),
        dz = Math.sin(b.a),
        rw = 0.0006 + b.l * 0.012,
        ex = x0 + dx * b.l,
        ey = b.y - b.l * 0.3 * R(),
        ez = dz * b.l;
      S.add(x0, b.y, 0, ex, ey, ez, rw, rw * 0.25, 2, 0.5, 0, 1);
      for (let k = 0; k < 2; k++) {
        const f = 0.4 + 0.4 * R(),
          L = b.l * 0.35,
          sd = k ? 1 : -1,
          mx = mix(x0, ex, f),
          my = mix(b.y, ey, f);
        S.add(
          mx,
          my,
          ez * f,
          mx + (dx * 0.7 - dz * sd * 0.6) * L,
          my + r1() * 0.4 * L,
          ez * f + (dz * 0.7 + dx * sd * 0.6) * L,
          rw * 0.5,
          rw * 0.2,
          2,
          0.5,
          0,
          1,
        );
      }
      continue;
    }
    const s = b.s,
      up = 1 - ss(0.03, 0.4, s),
      q = mix(b.M.p, R(), 0.4),
      ps = H.sweep + 0.35 * up * (1 - BL) - 0.15 * s,
      pw = H.droop * (1 - up) + 0.12 * s;
    let e0,
      e1,
      sw = 0;
    if (q < ps) {
      sw = 1;
      if (R() < 0.6) {
        e0 = -0.1 + 0.25 * R();
        e1 = 0.6 + 0.5 * R();
      } else {
        e0 = 0.5 + 0.3 * R();
        e1 = 0.3 + 0.3 * R();
      }
    } //
    else if (q < ps + pw) {
      e0 = 0.22 + 0.3 * R();
      e1 = -0.4 - 0.35 * R();
    } //
    else {
      e0 = -0.35 + 0.3 * R();
      e1 = 0.3 + 0.35 * R();
    } //
    const j = 0.18 * r1() + b.M.tilt;
    bough(x0, b.y, 0, b.a, b.l, s, b.M, b.m, e0 + j, e1 + j, sw, b.x);
  }
  //
  if (H.fork) {
    const fy = base + len * (0.45 + 0.15 * R()),
      sd = H.lop > 0 ? 1 : -1,
      fx = cx(fy),
      fl = (top - fy) * (0.7 + 0.2 * R()),
      off = R0 * 0.6;
    const F = (t) => [fx + sd * off * Math.sin(Math.min(1, t * 1.4) * 1.57), fy + fl * t, 0.01];
    for (let k = 0; k < 8; k++) {
      const p = F(k / 8),
        q = F((k + 1) / 8);
      S.add(p[0], p[1], p[2], q[0], q[1], q[2], 0.005 * (1 - k / 9), 0.005 * (1 - (k + 1) / 9), 1, 0.5, 0, 1);
    }
    for (let k = 0; k < 26; k++) {
      const t = 0.25 + (0.75 * k) / 26,
        p = F(t);
      bough(
        p[0],
        p[1],
        p[2],
        (k & 1) * Math.PI + r1() * 0.8,
        Math.max(0.02, R0 * 0.65 * Math.pow(1 - t, 0.7) + 0.015),
        0.1 + 0.4 * (1 - t),
        { t: 0.4, e: r1(), hang: 1 },
        1.1,
        0.4 + 0.3 * r1(),
        0.3 + 0.4 * r1(),
        1,
      );
    }
  }
  //
  for (let k = 0; k < 800 * (P.core ?? 1); k++) {
    const f = Math.pow(R(), 1.4) * 0.9,
      yy = top - 0.005 - f * len,
      aa = R() * 6.28,
      e = Math.sqrt(R()),
      rr = reach(yy, aa) * (f < 0.3 ? 0.8 : 0.7) * e,
      dz = Math.sin(aa);
    if (inGap(yy, aa) || pinch(f) < 0.7 || (TUFT && f > 0.25 && R() < 0.4 * TUFT)) continue;
    strand(
      cx(yy) + Math.cos(aa) * rr,
      yy,
      dz * rr,
      Math.cos(aa),
      0.6 - 3 * Math.min(f, 0.4),
      dz,
      0.01 + 0.035 * Math.min(1, f * 3) * R() + 0.006,
      0.7,
      2.2 - 1.2 * f,
      0.55 + 0.1 * r1(),
      -0.3 + 0.9 * e * (1 - f) + 0.3 * r1(),
      dz > -0.3 ? 2 : 0,
      0.6,
    );
  }
  //
  for (const T of strands) {
    const p = T.p,
      w0 = 0.0007 * (0.8 + 0.4 * R()) * Math.sqrt(T.w),
      seg = T.L / 3;
    for (let k = 0; k < 3; k++) {
      const o = k * 3,
        f = k / 3,
        loc = T.loc - T.dl * f * P.mass + 0.18 * r1(),
        tn = sat(T.tone + 0.05 * f),
        wa = w0 * (1.2 - 0.55 * f) * 0.8;
      const ax = p[o],
        ay = p[o + 1],
        az = p[o + 2],
        dx = p[o + 3] - ax,
        dy = p[o + 4] - ay,
        dz = p[o + 5] - az,
        m = 0.7 / seg;
      if (T.L >= 0.03) S.add(ax, ay, az, ax + dx, ay + dy, az + dz, wa, wa * 0.85, 0, tn, loc, T.sl);
      else if (k === 1) S.add(p[0], p[1], p[2], p[9], p[10], p[11], wa * 1.2, wa * 0.7, 0, tn, loc, T.sl);
      const per = 0.011 / seg,
        phs = R();
      for (let j = Math.floor((seg / 0.0052) * P.nd + R()); j > 0; j--) {
        const u0 = R(),
          u = sat(mix(u0, (Math.floor(u0 / per) + phs) * per, 0.5)),
          x = ax + dx * u,
          y = ay + dy * u,
          z = az + dz * u,
          L = (0.006 + 0.007 * R()) * (1.05 - 0.4 * f),
          e = r1();
        S.add(
          x,
          y,
          z,
          x + (dx * m + r1() * 0.9) * L,
          y + (dy * m + e * 0.6 - 0.25) * L,
          z + (dz * m + r1() * 0.9) * L,
          w0 * 0.95,
          w0 * 0.6,
          0,
          tn,
          loc + 0.28 * e,
          T.sl,
        );
      }
    }
  }
  return { S, O, limbs, rad };
}

function blur(A, w, h, r) {
  const T = new Float32Array(A.length),
    k = 1 / (2 * r + 1);
  for (const [S, D, n, m, a, b] of [
    [A, T, w, h, 1, w],
    [T, A, h, w, w, 1],
  ])
    for (let j = 0; j < m; j++) {
      let s = 0;
      const o = j * b;
      for (let i = 0; i < r && i < n; i++) s += S[o + i * a];
      for (let i = 0; i < n; i++) {
        if (i + r < n) s += S[o + (i + r) * a];
        if (i > r) s -= S[o + (i - r - 1) * a];
        D[o + i * a] = s * k;
      }
    }
  return A;
}

//
function bark(K, G, seed) {
  const { B, NC, ext } = K,
    { O, rad } = G,
    N = TW * TH,
    tx = (2 * ext) / TW;
  for (let y = 0; y < TH; y++) {
    const yy = Y1 - ((y + 0.5) / TH) * (Y1 - Y0);
    if (yy > O.top) continue;
    const c = O.cx(yy),
      r = rad(yy);
    if (r < tx * 1.2) continue;
    for (let x = Math.max(0, ((c - r + ext) / tx) | 0); x <= Math.min(TW - 1, ((c + r + ext) / tx) | 0); x++) {
      const b = (N + y * TW + x) * NC;
      if (!B[b] || B[b + 5] < 0.6) continue;
      const f = ((x + 0.5) * tx - ext - c) / r,
        u = f * 7 + seed + 1.2 * Math.sin(yy * 35),
        k = Math.floor(u / 6.28),
        row = yy * 16 + k * 0.37,
        e = row - Math.floor(row);
      const hv = ((Math.imul(k * 73 + Math.floor(row) * 151 + seed, 2654435761) >>> 8) & 255) / 255;
      const pl = sat(
        ss(-0.9, 0.3, Math.sin(u)) * (0.65 + 0.7 * hv) * (0.3 + 0.7 * ss(0, 0.25, Math.min(e, 1 - e) * 2)),
      );
      const lit = sat(0.75 - 0.8 * f) * (0.1 + 1.2 * pl) * (0.6 + 0.5 * sat(B[b + 1] * 1.6));
      B[b + 1] = B[b + 2] = sat(lit * 1.3);
      B[b + 3] = sat(0.1 + 0.9 * pl);
      B[b + 4] = pl;
    }
  }
}

//
//
function farCrown(M, off, K, G, P) {
  const { NC, ext } = K,
    O = G.O,
    gw = TW / 4,
    gh = TH / 4,
    gn = gw * gh,
    F = [0, 1, 2, 3, 4].map(() => new Float32Array(gn)),
    mn = [0, 0, 0, 0];
  let ws = 0;
  for (let y = 0; y < TH; y += 2)
    for (let x = 0; x < TW; x += 2) {
      const o = off + (y * TW + x) * NC,
        c = (M[o] * (1 - sat(M[o + 5] * 2))) / 4;
      if (c <= 0) continue;
      const k = (y >> 2) * gw + (x >> 2);
      F[0][k] += c;
      for (let q = 1; q < 5; q++) F[q][k] += M[o + q] * c;
      for (let q = 1; q < 4; q++) mn[q] += M[o + q] * c;
      ws += c;
    }
  for (let q = 1; q < 4; q++) mn[q] /= ws || 1;
  for (const f of F) blur(f, gw, gh, 1);
  const Wd = [0, 1, 2, 3].map((q) => {
    const a = Float32Array.from(F[q]);
    blur(a, gw, gh, 4);
    blur(a, gw, gh, 4);
    return a;
  });
  for (let j = 0; j < gh; j++) {
    const yy = Y1 - ((j + 0.5) / gh) * (Y1 - Y0),
      s = (O.top - yy) / O.len;
    if (s < 0 || s > 1.1) continue;
    const cx = O.cx(yy),
      yq = Math.max(yy, O.base + 0.05),
      rl = Math.max(0.01, ((O.reach(yq, Math.PI) + O.reach(yq, 0)) / 2) * 1.1);
    for (let i = 0; i < gw; i++) {
      const k = j * gw + i,
        nb = F[0][k];
      if (nb < 0.01) continue;
      const f = clamp((((i + 0.5) / gw) * 2 * ext - ext - cx) / rl, -1.3, 1.3),
        g = 1 - 0.6 * f + 0.25 * (0.5 - s),
        wd = Math.max(Wd[0][k], 1e-3);
      const a = P.far * sat(nb * 3) * (1 - ss(0.6, 1.1, Math.abs(f)));
      const d = [0, 1, 2, 3].map((q) => (q ? F[q][k] / nb - Wd[q][k] / wd : 0));
      for (let q = 0; q < 16; q++) {
        const o = off + ((j * 4 + (q >> 2)) * TW + i * 4 + (q & 3)) * NC,
          c = sat(M[o] * P.fgain),
          t = c + a * (1 - c);
        if (t < 0.01) continue;
        const w = c / t;
        for (let ch = 1; ch < 5; ch++) {
          let v = mix(F[ch][k] / nb, M[o + ch], w);
          if (ch < 3) v = sat(mix(v, mn[ch] * g, 0.35) + d[ch] * P.fcon);
          else if (ch === 3) v = sat(v + d[3] * P.fcon * 0.7);
          M[o + ch] = v;
        }
        M[o + 5] *= w;
        M[o] = t;
      }
    }
  }
}

export function bakeAscent(H, sunEl, P = GEN) {
  if (H.gen) P = { ...P, ...H.gen };
  const G = growAscent(H, P);
  const K = bake(G.S, G.O, sunEl, { ...P, target: P.tgt * H.dens * G.O.A });
  bark(K, G, H.seed);
  return { ...K, O: G.O, n: G.S.n, far: (M, off) => farCrown(M, off, K, G, P) };
}

//
//
export const ALDERS = [{ id: 'B1a', cls: 'alder', w: 0.74, base: 0.05, stools: 3, n: 16, seed: 211 }];
export function bakeAlder(H, sunEl) {
  const R = rng(H.seed * 71 + 5),
    r1 = () => R() * 2 - 1,
    S = strokes(20000),
    RX = 0.36,
    SQ = 0.5;
  const top = 0.95,
    base = H.base;
  const reach = (y) => RX * Math.sqrt(Math.max(0.05, 1 - ((y - 0.45) / 0.62) ** 2)) * 0.95;
  const O = { base, top, len: top - base, A: 0.3, reach: (y, a) => reach(y), cx: () => 0 };
  const mounds = [],
    soft = (x) => 0.28 * Math.tanh(x / 0.28);
  for (let s = 0; s < H.stools; s++) {
    const sx = (H.stools > 1 ? (s / (H.stools - 1) - 0.5) * 0.22 : 0) + r1() * 0.03,
      sz = r1() * 0.1;
    for (let i = 0; i < H.n / H.stools + 2; i++) {
      const a = R() * 6.283,
        lean = 0.25 + 0.75 * R(),
        L = (0.55 + 0.45 * R()) * (1 - 0.25 * Math.abs(sx) * 3);
      let x = sx,
        y = 0,
        z = sz;
      const dx = Math.cos(a),
        dz = Math.sin(a),
        sl = dz > 0.3 ? 2 : dz < -0.3 ? 0 : 1;
      for (let k = 0; k < 6; k++) {
        const t = k / 6,
          out = lean * (1 - t * 0.7) * 0.5,
          st = (L / 6) * 1.1;
        const nx = soft(x + dx * out * st * SQ * 1.8),
          ny = y + (0.5 + 0.5 * t + 0.4 * (1 - lean)) * st * 0.85,
          nz = z + dz * out * st * SQ * 1.6;
        S.add(x, y, z, nx, ny, nz, 0.007 * (1 - t * 0.7), 0.007 * (0.9 - t * 0.7), 1, 0.5, 0, sl);
        x = nx;
        y = ny;
        z = nz;
        if ((k === 3 && R() < 0.8) || (k === 1 && R() < 0.5)) mounds.push([x, y, z, 0.07 + 0.04 * R(), sl, r1()]);
      }
      mounds.push([x, Math.min(0.86, y), z, 0.07 + 0.06 * R(), sl, r1()]);
    }
  }
  for (const [mx, my, mz, r, sl, tn] of mounds) {
    for (let j = 0; j < 150; j++) {
      const a = R() * 6.283,
        e = Math.acos(1 - 1.7 * R()),
        q = 0.55 + 0.45 * Math.sqrt(R());
      const ux = Math.sin(e) * Math.cos(a),
        uy = Math.cos(e),
        uz = Math.sin(e) * Math.sin(a);
      const x = mx + ux * r * q * Math.min(1, (0.37 - Math.abs(mx)) / r),
        y = clamp(my + uy * r * q * 1.5, 0.06, 0.98),
        z = mz + uz * r * q,
        L = 0.02 + 0.02 * R();
      S.add(
        x,
        y,
        z,
        x + (ux + r1()) * L * 0.5,
        y + (uy * 0.5 - 0.4 + r1() * 0.5) * L,
        z + uz * L * 0.5,
        0.006,
        0.004,
        0,
        sat(0.5 + 0.35 * tn + 0.15 * r1()),
        0.8 * uy - 0.5 * ux + 0.3 * r1() - 0.2,
        sl,
      );
    }
  }
  const K = bake(S, O, sunEl, { target: 0.24, med: 0.8, smooth: 0.4, loc: 1.2, sunK: 1.4, splat: 1.4, cap: 0.97 });
  return {
    ...K,
    O,
    n: S.n,
    far: (M, off) => {
      for (let i = 0; i < TW * TH; i++) {
        const o = off + i * K.NC;
        if (M[o] > 0) {
          M[o] = sat(M[o] * 1.25);
          M[o + 5] *= 0.5;
        }
      }
    },
  };
}

//
//
export const LEAFY = [
  { id: 'W1', cls: 'birch', w: 0.44, base: 0.3, stems: 1, lean: 0.07, seed: 301 },
  { id: 'W2', cls: 'birch', w: 0.56, base: 0.26, stems: 3, lean: -0.03, seed: 307 },
  { id: 'W3', cls: 'grey', w: 0.58, base: 0.2, stems: 2, lean: 0.03, seed: 311 },
];
export function bakeLeafy(H, sunEl) {
  const R = rng(H.seed * 53 + 11),
    r1 = () => R() * 2 - 1,
    S = strokes(30000),
    birch = H.cls === 'birch';
  const top = 0.96,
    base = H.base,
    len = top - base,
    RX = H.w * 0.5,
    wood = birch ? 2 : 1,
    ph = R() * 6;
  const cx = (y) => H.lean * y * y * 1.4;
  const env = (s) =>
    Math.max(
      0.1,
      Math.pow(Math.sin(Math.PI * clamp(0.1 + 0.9 * Math.pow(sat(s), birch ? 0.8 : 0.9), 0, 1)), birch ? 0.75 : 0.55),
    );
  const reach = (y, a) => RX * env((y - base) / len) * (1 + 0.18 * Math.sin(y * 11 + ph + (Math.cos(a) > 0 ? 0 : 2)));
  const O = { base, top, len, A: H.w * len * 0.72, reach, cx };
  const stems = [];
  for (let i = 0; i < H.stems; i++) {
    const o = H.stems > 1 ? (i / (H.stems - 1) - 0.5) * 2 : 0,
      ht = top * (i ? 0.78 + 0.15 * R() : 0.95),
      r = (birch ? 0.008 : 0.011) / Math.sqrt(H.stems),
      w = R() * 6;
    const at = (y) => [cx(y) + o * (0.008 + 0.09 * Math.pow(y, 0.8)) + 0.006 * Math.sin(y * 9 + w), y, o * 0.03 * y];
    stems.push({ at, ht });
    for (let k = 0; k < 16; k++) {
      const a = at((ht * k) / 16),
        b = at((ht * (k + 1)) / 16);
      S.add(...a, ...b, r * (1 - k / 18), r * (1 - (k + 1) / 18), wood, 0.5, 0, 1);
    }
  }
  //
  const nl = birch ? 46 : 40,
    per = birch ? 170 : 260;
  for (let i = 0; i < nl; i++) {
    const st = stems[i % stems.length],
      f = (i + R()) / nl,
      ty = mix(base + 0.06, st.ht, f),
      a = i * 2.4 + r1() * 0.5,
      rr = reach(ty, a) * (0.65 + 0.4 * R());
    const p0 = st.at(Math.max(base * 0.8, ty - 0.1 - 0.12 * R())),
      p1 = [cx(ty) + Math.cos(a) * rr, ty, Math.sin(a) * rr * 0.8];
    const sl = Math.sin(a) > 0.35 ? 2 : Math.sin(a) < -0.35 ? 0 : 1,
      tn = r1(),
      le = r1() * 0.4;
    const at = (t) => [mix(p0[0], p1[0], t), mix(p0[1], p1[1], t) + 0.04 * Math.sin(t * 3.1), mix(p0[2], p1[2], t)];
    for (let k = 0; k < 3; k++)
      S.add(
        ...at(k / 3),
        ...at((k + 1) / 3),
        0.003 * (1 - k / 3.5),
        0.003 * (1 - (k + 1) / 3.5),
        birch && k < 2 ? 2 : 1,
        0.5,
        0,
        sl,
      );
    const nc = 5;
    for (let c = 0; c < nc; c++) {
      const q = at(0.45 + (0.55 * (c + R())) / nc),
        r = (birch ? 0.03 : 0.04) * (0.7 + 0.6 * R()),
        hl = birch ? 0.04 + 0.08 * R() : 0.015;
      for (let j = 0; j < per / nc; j++) {
        const b = R() * 6.283,
          e = Math.acos(1 - 2 * R()),
          d = Math.cbrt(R()) * r,
          ux = Math.sin(e) * Math.cos(b),
          uy = Math.cos(e),
          uz = Math.sin(e) * Math.sin(b),
          h = R() * R() * hl;
        const x = clamp(q[0] + ux * d, -0.38, 0.38),
          y = clamp(q[1] + uy * d - h, 0.08, 0.995),
          z = q[2] + uz * d,
          L = birch ? 0.011 : 0.014;
        S.add(
          x,
          y,
          z,
          x + r1() * L * 0.7,
          y - L * (0.4 + R()),
          z + r1() * L * 0.5,
          0.003,
          0.002,
          0,
          sat(0.5 + 0.3 * tn + 0.15 * r1()),
          le + 0.6 * uy - 0.4 * ux + 0.3 * r1() - h * 5,
          sl,
        );
      }
    }
  }
  const K = bake(S, O, sunEl, {
    target: O.A * (birch ? 0.6 : 0.8),
    med: 0.8,
    smooth: 0.45,
    loc: 1.0,
    sunK: 1.3,
    splat: 1.6,
    cap: 0.96,
    wk: 1.2,
  });
  return {
    ...K,
    O,
    n: S.n,
    far: (M, off) => {
      for (let i = 0; i < TW * TH; i++) {
        const o = off + i * K.NC;
        if (M[o] > 0) {
          M[o] = sat(M[o] * 1.4);
          if (!birch) M[o + 5] *= 0.6;
        }
      }
    },
  };
}
