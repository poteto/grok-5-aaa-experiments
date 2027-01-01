import * as __fm from '../../join-fast/motion/setup.js';

import { hash, clamp, smooth, TAU } from './util.js';
/*                                                                                         */
export function crease(d, w, lean = 0) {
  const x = d / w;
  if (x > 3.6 || x < -3.6) return 0;
  const v = -Math.exp(-x * x * 2.2);
  const up = Math.exp(-((x - 1.35) ** 2) * 1.1),
    dn = Math.exp(-((x + 1.35) ** 2) * 1.1);
  return v + 0.7 * up * (1 + lean) + 0.7 * dn * (1 - lean);
}
/*                                                                                                 */
export function strokes(list, s, th) {
  let o = 0;
  for (let i = 0; i < list.length; i++) {
    const k = list[i];
    let dt = th - k[1];
    dt -= TAU * Math.round(dt / TAU);
    const u = dt / k[2];
    if (u > 1 || u < -1) continue;
    const d = s - (k[0] + k[3] * dt + (k[6] || 0) * dt * dt);
    if (d > k[4] * 3.6 || d < -k[4] * 3.6) continue;
    const e = 1 - u * u;
    o += k[5] * e * Math.sqrt(e) * crease(d, k[4] * (0.6 + 0.4 * e), k[7] || 0);
  }
  return o;
}
/*                                                                     */
export function stack(seed, s0, th0, n, pitch, half, w, o = {}) {
  const L = [];
  let s = s0 - (pitch * (n - 1)) / 2;
  const r = (i) => hash(seed * 31.7 + i * 7.31);
  for (let i = 0; i < n; i++) {
    const c = 1 - Math.abs(i - (n - 1) / 2) / ((n + 1) / 2);
    const fan = (i - (n - 1) / 2) / Math.max(1, n - 1);
    L.push([
      s + (r(i) - 0.5) * pitch * 0.35,
      th0 + (r(i + 20) - 0.5) * half * 0.5,
      half * (0.65 + 0.45 * c) * (0.8 + 0.4 * r(i + 40)),
      (r(i + 60) - 0.5) * (o.tilt ?? 0.018) + (o.lean || 0),
      w * (0.8 + 0.4 * r(i + 80)),
      (0.55 + 0.5 * c) * (0.75 + 0.5 * r(i + 100)),
      fan * (o.fan ?? 0.02),
      (r(i + 120) - 0.5) * 0.8,
    ]);
    s += pitch * (0.8 + 0.45 * r(i + 140));
  }
  return L;
}
export const soft = (x, m = 1) => m * Math.tanh(x / m);

/*                                            */
export const CHANNELS = ['elL', 'elR', 'knL', 'knR', 'hpL', 'hpR', 'waist', 'shL', 'shR'];
const CI = Object.fromEntries(CHANNELS.map((c, i) => [c, i]));
/*                                                                */
export const REGIONS = ['torso', 'armL', 'armR', 'legL', 'legR'];
export const RAD = [0.16, 0.066, 0.066, 0.09, 0.09];
export const UV_STEP = 8;
/*                                                      */
export const CUFF = { arm: [0.452, 0.484], leg: [0.556, 0.588] };
const EL = 0.3,
  KN = Math.hypot(0.015, 0.43, 0.015),
  PI = Math.PI;
const wrap = (t) => Math.atan2(Math.sin(t), Math.cos(t));
/* 
                                                                                                                    
                                                                                                                             
                                                                                                                            
 */
function field() {
  const out = REGIONS.map(() => []);
  let seed = 1;
  const rnd = () => hash(seed++ * 3.17 + 0.5);
  const jit = (a) => (rnd() - 0.5) * 2 * a;
  const put = (r, s, th, ang, len, w, amp, rest, gain = 0, ch = null, o = {}) => {
    const k = {
      s,
      th: wrap(th),
      ang,
      len,
      w,
      amp,
      rest,
      gain,
      ch: ch ? CI[ch] : 0,
      bow: o.bow ?? jit(0.12),
      flip: o.flip ?? (rnd() < 0.5 ? 1 : -1),
      skew: o.skew ?? jit(0.45),
      fine: !!o.fine,
      ph: Math.round(rnd() * 60) / 10,
    };
    out[r].push(k);
    const R = RAD[r],
      c = Math.cos(ang),
      n = Math.sin(ang);
    const near = (u, d, a2, l2, w2, a, extra) => {
      const x = c * len * u - n * d,
        y = n * len * u + c * d;
      put(r, s + y, th + x / R, a2, l2, w2, a, rest, gain, ch, { fine: true, ...extra });
    };
    if (o.fork) {
      const u = o.fork,
        sg = Math.sign(u),
        turn = (o.turn ?? 0.45) * sg * k.flip,
        a2 = ang + turn,
        l2 = len * 0.42;
      near(u + Math.cos(turn) * 0.42 * 0.85 * sg, Math.sin(turn) * l2 * 0.85 * sg, a2, l2, w * 0.7, amp * 0.65, {
        skew: -0.7 * sg,
        flip: k.flip,
      });
    }
    for (let i = 0; i < (o.kids || 0); i++) {
      const side = i % 2 ? 1 : -1,
        l2 = len * (0.3 + 0.25 * rnd());
      near(
        jit(0.7),
        side * w * (2.2 + 1.6 * rnd() + i * 0.5),
        ang + jit(0.22),
        l2,
        w * (0.5 + 0.15 * rnd()),
        amp * (0.4 + 0.25 * rnd()),
        { skew: jit(0.6) },
      );
    }
    return k;
  };
  const gather = (r, s0, th0, spec, pitch, len, w, amp, rest, gain, ch, o = {}) => {
    for (const [at, da, dl, dk, dt = 0] of spec)
      put(
        r,
        s0 + at * pitch + jit(pitch * 0.1),
        th0 + dt + jit(0.12),
        da + jit(0.06) + (o.ang || 0),
        len * dl,
        w * (0.8 + 0.3 * dk),
        amp * dk,
        rest,
        gain,
        ch,
        {
          bow: at * (o.fan ?? 0.1) + jit(0.05),
          flip: at > 0 ? -1 : 1,
          fork: dk > 0.95 ? (o.fork ?? 0.55) : 0,
          kids: dk > 0.75 ? 1 : 0,
        },
      );
  };
  const T = 0;
  put(T, 1.105, 0.2, 0.18, 0.16, 0.014, 0.009, 0.8, 0.6, 'waist', {
    bow: 0.12,
    flip: 1,
    skew: 0.4,
    fork: -0.6,
    kids: 2,
  });
  put(T, 1.19, -0.22, 0.32, 0.15, 0.013, 0.0085, 0.75, 0.7, 'waist', { bow: -0.1, flip: 1, skew: -0.5, kids: 2 });
  put(T, 1.255, 0.32, 0.1, 0.09, 0.011, 0.006, 0.5, 0.8, 'waist', { bow: 0.15, flip: -1, skew: 0.5, fork: 0.5 });
  put(T, 1.145, -0.8, -0.35, 0.07, 0.011, 0.006, 0.5, 0.8, 'waist');
  put(T, 1.15, -0.1, -0.12, 0.1, 0.012, 0.0065, 0.0, 1.0, 'waist', { flip: 1, kids: 1 });
  put(T, 1.225, -0.05, 0.05, 0.08, 0.011, 0.006, 0.0, 1.0, 'waist', { flip: -1 });
  put(T, 1.345, -0.06, -0.08, 0.11, 0.011, 0.005, 0.7, 0.5, 'waist', { bow: -0.18, flip: 1, kids: 1 });
  for (const k of [1, -1]) {
    const sh = k > 0 ? 'shL' : 'shR';
    put(T, 1.15 + jit(0.02), k * 1.25, 0.3 * k, 0.09, 0.013, 0.008, 0.7, 0.7, 'waist', { kids: 1 });
    put(T, 1.13 + jit(0.015), PI + k * 0.4, 0.3 * k, 0.13, 0.014, 0.007, 0.7, 0.4, 'waist', { bow: 0.1, kids: 2 });
    put(T, 1.25 + jit(0.02), PI + k * 0.3, 0.45 * k, 0.11, 0.013, 0.006, 0.65, 0.4, 'waist', { kids: 1 });
    put(T, 1.335, k * 1.0, k * 0.72, 0.1, 0.012, 0.007, 0.6, 0.7, sh, {
      bow: 0.12 * k,
      skew: 0.6 * k,
      fork: -0.5 * k,
      kids: 2,
    });
    put(T, 1.275, k * 1.15, k * 0.98, 0.07, 0.011, 0.0055, 0.45, 0.8, sh, { skew: 0.5 * k });
    put(T, 1.4, k * 0.92, k * 0.35, 0.055, 0.009, 0.0045, 0.5, 0.7, sh, { fine: true });
    put(T, 1.32, k * 2.15, -k * 0.7, 0.1, 0.012, 0.0065, 0.6, 0.7, sh, { skew: -0.5 * k, kids: 2 });
  }
  const BEND = [
    [-1.8, -0.14, 0.6, 0.6, 0.2],
    [-0.85, 0.07, 0.85, 0.85, -0.15],
    [-0.1, -0.05, 1.1, 1.1, 0.05],
    [0.95, 0.15, 0.8, 0.8, 0.25],
    [1.75, 0.04, 0.55, 0.55, -0.2],
  ];
  const BEND2 = [
    [-1.5, 0.12, 0.65, 0.65, -0.2],
    [-0.65, -0.1, 1.0, 1.05, 0.1],
    [0.4, 0.08, 0.95, 0.9, -0.1],
    [1.1, -0.12, 0.7, 0.7, 0.2],
    [2.0, 0.16, 0.5, 0.5, 0],
  ];
  for (const [sd, o] of [
    ['L', 0],
    ['R', 1],
  ]) {
    const m = o ? -1 : 1,
      B = o ? BEND2 : BEND;
    const A = 1 + o,
      el = 'el' + sd,
      sh = 'sh' + sd;
    put(A, 0.085 + jit(0.01), 0.05, 0.7, 0.08, 0.011, 0.006, 0.75, 0.6, sh, {
      bow: 0.12,
      skew: -0.5,
      fork: 0.5,
      kids: 1,
    });
    put(A, 0.12, -0.8, 0.55, 0.055, 0.01, 0.005, 0.6, 0.7, sh);
    put(A, 0.1, 2.8, -0.65, 0.075, 0.011, 0.0055, 0.7, 0.6, sh, { kids: 1 });
    put(A, 0.215 + jit(0.008), 0.95, 0.5, 0.08, 0.011, 0.006, 0.75, 0.6, el, { bow: -0.12, skew: -0.4, kids: 2 });
    put(A, 0.225, 2.4, -0.4, 0.065, 0.011, 0.0055, 0.7, 0.5, el);
    gather(A, EL, 0.25, B, 0.042, 0.1, 0.012, 0.009, 0.3, 0.9, el, { fork: 0.55 * m });
    put(A, EL - 0.03, 1.7, 0.4, 0.06, 0.011, 0.007, 0.5, 0.7, el, { kids: 1 });
    put(A, EL + 0.035, 1.75, -0.35, 0.055, 0.011, 0.007, 0.5, 0.7, el);
    put(A, EL + 0.005, PI, 0.2, 0.05, 0.011, 0.005, 0.9, -0.8, el);
    put(A, 0.385, 2.1, 0.6, 0.07, 0.011, 0.006, 0.8, 0.4, el, { kids: 1 });
    put(A, 0.375, 1.0, 0.45, 0.06, 0.011, 0.0065, 0.7, 0.5, el, { kids: 1 });
    put(A, 0.432, 1.0, 0.25, 0.055, 0.009, 0.005, 0.85, 0.3, el, { kids: 1 });
    put(A, 0.428, -0.8, 0.4, 0.05, 0.009, 0.005, 0.8, 0.3, el);
    const G = 3 + o,
      kn = 'kn' + sd,
      hp = 'hp' + sd;
    put(G, 0.13 + jit(0.01), 0.0, -0.26, 0.12, 0.014, 0.008, 0.55, 0.7, hp, { bow: 0.1, flip: 1, skew: -0.5, kids: 1 });
    put(G, 0.205 + jit(0.012), -0.3, -0.5, 0.15, 0.015, 0.0085, 0.85, 0.4, hp, {
      bow: -0.1,
      flip: 1,
      skew: -0.6,
      fork: 0.55,
      kids: 2,
    });
    put(G, 0.285 + jit(0.012), -0.65, -0.68, 0.1, 0.013, 0.007, 0.75, 0.45, hp, {
      bow: 0.1,
      flip: -1,
      skew: -0.5,
      kids: 1,
    });
    put(G, 0.23, -1.5, -0.45, 0.075, 0.013, 0.0075, 0.6, 0.6, hp);
    put(G, 0.3, 0.8, 0.4, 0.09, 0.013, 0.0075, 0.8, 0.4, kn, { bow: 0.12, kids: 1 });
    if (!o) put(G, 0.2, 1.3, 0.6, 0.085, 0.013, 0.006, 0.7, 0.5, hp);
    put(G, 0.19, PI - 0.2, 0.15, 0.12, 0.014, 0.008, 0.8, -0.5, hp, { bow: 0.15, kids: 1 });
    put(G, 0.28, PI + 0.3, -0.4, 0.1, 0.014, 0.007, 0.75, 0.2, hp, { kids: 1 });
    put(G, KN - 0.07 + jit(0.008), 0.15, 0.14 * m, 0.095, 0.012, 0.008, 1.0, -0.4, kn, {
      bow: -0.15,
      skew: 0.4,
      flip: 1,
      kids: 1,
    });
    put(G, KN - 0.01 + jit(0.006), -0.2, -0.1 * m, 0.105, 0.013, 0.009, 1.0, -0.45, kn, {
      bow: 0.12,
      skew: -0.4,
      flip: -1,
      fork: 0.5,
      kids: 2,
    });
    put(G, KN + 0.045 + jit(0.006), 0.35, 0.22 * m, 0.075, 0.011, 0.0075, 1.0, -0.4, kn, { bow: 0.15 });
    gather(G, KN, PI, B, 0.048, 0.12, 0.014, 0.011, 0.35, 0.9, kn, { fork: -0.55 * m });
    put(G, KN - 0.05, 1.6, -0.4, 0.075, 0.012, 0.009, 0.6, 0.7, kn, { skew: 0.5, kids: 1 });
    put(G, KN + 0.04, 1.6, 0.4, 0.07, 0.012, 0.009, 0.6, 0.7, kn, { skew: 0.5, kids: 1 });
    put(G, KN - 0.04, -1.8, 0.4, 0.065, 0.012, 0.008, 0.4, 0.8, kn, { skew: -0.5 });
    put(G, KN + 0.05, -1.75, -0.4, 0.06, 0.012, 0.008, 0.4, 0.8, kn, { skew: -0.5, kids: 1 });
    put(G, 0.53, 0.4, 0.1, 0.09, 0.01, 0.006, 0.9, 0.2, kn, { kids: 1 });
    put(G, 0.525, -1.4, -0.15, 0.065, 0.01, 0.005, 0.9, 0.2, kn);
  }
  for (const L of out)
    for (const k of L) {
      k.c = Math.cos(k.ang);
      k.n = Math.sin(k.ang);
      k.gw = Math.max(0.02, k.w * 1.6);
      k.ext = Math.abs(k.n) * k.len + Math.abs(k.bow) * k.len + 4 * k.gw;
    }
  return out;
}
export const FIELD = field();
/*                                                                                   */
export function hold(r, s, th) {
  if (r === 0) return smooth(1.045, 1.08, s) * smooth(1.47, 1.42, s);
  if (r <= 2)
    return (
      smooth(0.0, 0.05, s) *
      smooth(CUFF.arm[0] + 0.004, CUFF.arm[0] - 0.02, s) *
      (0.25 + 0.75 * smooth(0.012, 0.03, Math.abs(s - 0.156)))
    );
  let m = smooth(0.06, 0.11, s) * smooth(CUFF.leg[0] + 0.004, CUFF.leg[0] - 0.02, s);
  if (r === 4) {
    const dt = Math.abs(wrap(th - 1.3));
    m *= smooth(0.8, 1.3, Math.hypot(dt / 0.75, (s - 0.1) / 0.1));
  }
  return m;
}
/*                                                                   */
export function one(k, R, s, th) {
  if (Math.abs(s - k.s) > k.ext) return 0;
  const x = wrap(th - k.th) * R,
    y = s - k.s;
  const u = (x * k.c + y * k.n) / k.len;
  if (u > 1 || u < -1) return 0;
  const d = -x * k.n + y * k.c - k.bow * k.len * (u * u - 0.3) - k.w * 0.4 * Math.sin(u * 3.1 + k.ph);
  const q = (k.flip * d) / k.gw;
  if (q > 4 || q < -3) return 0;
  const e = 1 - u * u;
  const h = -0.8 * Math.exp(-q * q * (q < 0 ? 1.6 : 0.8)) + 0.55 * Math.exp(-((q - 1.6) ** 2) * 0.7);
  return e * Math.sqrt(e) * (1 + k.skew * u) * h;
}
/*                                                                                                                     */
export function sample(r, s, th, dyn) {
  const m = hold(r, s, th);
  dyn.clear();
  if (m <= 0) return 0;
  let rest = 0;
  const L = FIELD[r],
    R = RAD[r];
  for (let i = 0; i < L.length; i++) {
    const k = L[i];
    if (k.fine) continue;
    const h = one(k, R, s, th);
    if (h === 0) continue;
    const a = h * k.amp * m;
    rest += a * k.rest;
    if (k.gain) dyn.set(k.ch, (dyn.get(k.ch) || 0) + a * k.gain);
  }
  return rest;
}

const NS = 12;
/*                                                                                */
export const SEAMS = REGIONS.map(() => []);
let seamLod = 9;
export const fmSeams = () => ({ lod: seamLod, L: SEAMS.map((L) => L.slice()) });
export function fmSetSeams(s) {
  if (s.lod > seamLod) return;
  seamLod = s.lod;
  SEAMS.forEach((L, i) => {
    L.length = 0;
    L.push(...s.L[i]);
  });
}
export function beginSeams(lod) {
  if (lod > seamLod) return false;
  seamLod = lod;
  for (const L of SEAMS) L.length = 0;
  return true;
}
/*                                                                                                           */
export function addSeam(r, pts, o = {}) {
  if (pts.length < 2) return;
  const R = RAD[r],
    P = [[pts[0][0], pts[0][1]]];
  for (let i = 1; i < pts.length; i++) P.push([pts[i][0], P[i - 1][1] + wrap(pts[i][1] - P[i - 1][1])]);
  const ds = Math.abs(P[P.length - 1][0] - P[0][0]),
    dt = Math.abs(P[P.length - 1][1] - P[0][1]) * R;
  const round = dt > ds,
    A = round ? 1 : 0,
    B = 1 - A;
  if (P[0][A] > P[P.length - 1][A]) P.reverse();
  const a0 = P[0][A],
    a1 = P[P.length - 1][A];
  if (a1 - a0 < 1e-3) return;
  const v = [];
  let j = 0;
  for (let i = 0; i < NS; i++) {
    const a = a0 + ((a1 - a0) * i) / (NS - 1);
    while (j < P.length - 2 && P[j + 1][A] < a) j++;
    const t = clamp((a - P[j][A]) / (P[j + 1][A] - P[j][A] || 1e-9));
    v.push(P[j][B] + (P[j + 1][B] - P[j][B]) * t);
  }
  SEAMS[r].push({ round, a0, a1, v, lap: o.lap ?? 1, full: !!o.full, cut: o.cut ?? true });
}

const F32 = new Float32Array(1),
  U32 = new Uint32Array(F32.buffer);
const word = (v, o, n, sign) => {
  let b = 0;
  for (let i = 0; i < n; i++) b += Math.round(clamp(v[o + i] || 0) * 31) * 2 ** (5 * i);
  U32[0] = (sign + 0x50000000 + b) >>> 0;
  return F32[0];
};
/*                                                                            */
export const packChannels = (v) => ({ emit: word(v, 0, 5, 0), kelvin: word(v, 5, 5, 0x80000000) });
const f5 = (v) => (+v).toFixed(5);
const v4 = (a) => `vec4f(${a.map(f5).join(',')})`;
/*                                  */
export function foldWgsl() {
  const rows = [],
    ranges = [],
    srows = [],
    srange = [];
  FIELD.forEach((L, r) => {
    const S = [...L].sort((a, b) => a.s - b.s);
    ranges.push([rows.length / 3, S.length]);
    for (const k of S)
      rows.push(
        v4([k.s, k.th, k.len, k.w * k.flip]),
        v4([k.c, k.n, k.amp * k.rest, k.amp * k.gain]),
        `vec4f(${f5(k.bow)},${k.fine ? 1 : 0}.0,${f5(k.skew)},${(k.ch + k.ph / 10).toFixed(2)})`,
      );
  });
  SEAMS.forEach((L) => {
    srange.push([srows.length / 4, L.length]);
    for (const q of L)
      srows.push(
        v4([q.a0, q.a1, (q.round ? 1 : 0) + (q.full ? 2 : 0) + (q.cut ? 4 : 0), q.lap]),
        v4(q.v.slice(0, 4)),
        v4(q.v.slice(4, 8)),
        v4(q.v.slice(8, 12)),
      );
  });
  if (!srows.length) srows.push(v4([0, 1, 0, 0]), v4([0, 0, 0, 0]), v4([0, 0, 0, 0]), v4([0, 0, 0, 0]));
  const ext = (k) => Math.abs(k.n) * k.len + Math.abs(k.bow) * k.len + 5 * Math.max(k.w, 0.012);
  return /* wgsl */ `
const cw_cr = array<vec4f, ${rows.length}>(${rows.join(',\n')});
const cw_rg = array<vec4f, 5>(${ranges.map(([a, n], r) => v4([a, n, RAD[r], Math.max(...FIELD[r].map(ext))])).join(', ')});
const cw_sm = array<vec4f, ${srows.length}>(${srows.join(',\n')});
const cw_sr = array<vec2u, 5>(${srange.map(([a, n]) => `vec2u(${a}u, ${n}u)`).join(', ')});
fn cw_ss(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn cw_wrap(t: f32) -> f32 { return t - 6.2831853 * round(t / 6.2831853); }
fn cw_hold(r: u32, s: f32, th: f32) -> f32 {
  if (r == 0u) { return cw_ss(1.045, 1.08, s) * cw_ss(1.47, 1.42, s); }
  if (r <= 2u) { return cw_ss(0.0, 0.05, s) * cw_ss(${f5(CUFF.arm[0] + 0.004)}, ${f5(CUFF.arm[0] - 0.02)}, s) * (0.25 + 0.75 * cw_ss(0.012, 0.03, abs(s - 0.156))); }
  var m = cw_ss(0.06, 0.11, s) * cw_ss(${f5(CUFF.leg[0] + 0.004)}, ${f5(CUFF.leg[0] - 0.02)}, s);
  if (r == 4u) { let dt = abs(cw_wrap(th - 1.3)); m *= cw_ss(0.8, 1.3, length(vec2f(dt / 0.75, (s - 0.1) / 0.1))); }
  return m;
}
fn cw_chan(a: u32, b: u32, c: u32) -> f32 { let w = select(a, b, c >= 5u); let k = select(c, c - 5u, c >= 5u); return f32((w >> (k * 5u)) & 31u) / 31.0; }
//                                                                                                                  
struct CwFold { g: vec2f, shift: vec2f, cav: f32, halo: f32, roll: f32, at: vec3f, wear: f32, bend: f32, free: f32 }
fn cw_g(x: f32, c: f32, w: f32) -> f32 { let d = (x - c) / w; return exp(-d * d); }
fn cw_fold(uv: vec2f, st: f32, kel: f32, foot: f32) -> CwFold {
  var o: CwFold;
  let ri = floor((uv.y + 4.0) / ${UV_STEP}.0) - 1.0;
  if (ri < 0.0 || ri > 4.0) { o.at = vec3f(uv, -1.0); return o; }
  let r = u32(ri); let G = cw_rg[r]; let R = G.z;
  let s = uv.y - (ri + 1.0) * ${UV_STEP}.0; let th = cw_wrap(uv.x / R);
  o.at = vec3f(th * R, s, ri);
  var a = bitcast<u32>(st); var b = bitcast<u32>(kel);
  let live = (a >> 28u) == 5u && (b >> 28u) == 13u;
  a = select(0xc6318cu, a & 0xfffffffu, live); b = select(0xc6318cu, b & 0xfffffffu, live);
  // where the suit rubs, and how near a working joint
  let fr = cos(th);
  if (r == 0u) { o.wear = 0.6 * cw_g(s, 1.06, 0.025) + 0.5 * cw_g(s, 1.30, 0.05) * saturate(1.0 - abs(fr) * 2.0); o.bend = cw_g(s, 1.17, 0.1); }
  else if (r <= 2u) { o.wear = cw_g(s, ${f5(EL)}, 0.06) * saturate(-fr + 0.3) + 0.9 * cw_g(s, 0.43, 0.05) * saturate(0.7 - fr * 0.6); o.bend = max(cw_g(s, ${f5(EL)}, 0.09), 0.6 * cw_g(s, 0.1, 0.06)); }
  else { o.wear = cw_g(s, ${f5(KN + 0.01)}, 0.07) * saturate(fr + 0.1) + 0.7 * cw_g(s, 0.16, 0.06) * saturate(-fr) + 0.6 * cw_g(s, 0.56, 0.03) + 0.4 * cw_g(s, 0.2, 0.08) * saturate(-sin(th)); o.bend = max(cw_g(s, ${f5(KN)}, 0.1), cw_g(s, 0.17, 0.08)); }
  let m = cw_hold(r, s, th);
  o.free = m;
  if (m <= 0.0) { return o; }
  let i0 = u32(G.x); let i1 = i0 + u32(G.y);
  for (var i = i0; i < i1; i++) {
    let A = cw_cr[i * 3u];
    let y = s - A.x;
    if (y > G.w) { continue; }
    if (y < -G.w) { break; }
    let W = abs(A.w);
    let B = cw_cr[i * 3u + 1u];
    if (abs(y) > abs(B.y) * A.z + 0.2 * A.z + 5.0 * max(W, foot * 2.0)) { continue; }
    let x = cw_wrap(th - A.y) * R;
    let u = (x * B.x + y * B.y) / A.z;
    if (abs(u) >= 1.0) { continue; }
    let C = cw_cr[i * 3u + 2u];
    let e = 1.0 - u * u;
    let w0 = W * (0.55 + 0.45 * e); let w = max(w0, foot * 2.2);
    let ch = floor(C.w + 0.001); let p0 = (C.w - ch) * 10.0; let ph = u * 3.1 + p0;
    let fl = sign(A.w);
    let q = fl * (-x * B.y + y * B.x - C.x * A.z * (u * u - 0.3) - W * 0.4 * sin(ph)) / w;
    if (q > 4.5 || q < -3.0) { continue; }
    let vary = 0.8 + 0.2 * sin(u * 5.3 + p0 * 2.1);
    let amp = max(B.z + B.w * cw_chan(a, b, u32(ch)), 0.0) * e * sqrt(e) * (1.0 + C.z * u) * vary * sqrt(w0 / w);
    //                                                                            
    let kv = select(0.8, 1.3, q < 0.0);
    let z = q * kv; let aa = sqrt(z * z + 0.16);
    let v = exp(-1.7 * (aa - 0.4));
    let q1 = q - 1.7;
    let r1 = 0.4 * exp(-q1 * q1 * 0.6);
    let dh = (1.7 * kv * z / aa * v - 1.2 * q1 * r1) / w;
    let g = vec2f(-B.y, B.x) - B.xy * (2.0 * C.x * u + W * 1.24 * cos(ph) / A.z);
    o.g += g * (dh * amp * fl * mix(1.0, 1.3, C.y));
    o.shift += g * (fl * (r1 - v) * amp);
    let qc = q / max(0.5, foot * 1.0 / w);
    o.cav += exp(-qc * qc) * amp;
    let qh = (q - 0.35) / 1.1;
    o.halo += exp(-qh * qh) * amp;
    o.roll += r1 * amp;
  }
  o.g *= m; o.shift *= m; o.cav *= m; o.halo *= m; o.roll *= m;
  return o;
}
// d signed distance across the nearest seam (lap on the positive side), along, across direction in uv, panel id, strength
struct CwSeam { d: f32, along: f32, n: vec2f, panel: f32, k: f32, lap: f32 }
fn cw_sv(i: u32, j: u32) -> f32 { return cw_sm[i * 4u + 1u + j / 4u][j % 4u]; }
fn cw_seam(at: vec3f) -> CwSeam {
  var o: CwSeam; o.d = 1.0; o.n = vec2f(1.0, 0.0);
  if (at.z < 0.0) { return o; }
  let r = u32(at.z); let R = cw_rg[r].z; let S = cw_sr[r];
  let th = at.x / R; let s = at.y;
  var best = 1.0; var near = 9.0; var pid = 0.0;
  for (var i = S.x; i < S.x + S.y; i++) {
    let H = cw_sm[i * 4u]; let fl = u32(H.z + 0.5);
    let rnd = (fl & 1u) != 0u;
    var a = s;
    if (rnd) { a = H.x + fract((th - H.x) / 6.2831853) * 6.2831853; if (a > H.y && a - 6.2831853 > H.x - (a - H.y)) { a -= 6.2831853; } }
    let t = saturate((a - H.x) / (H.y - H.x)) * ${NS - 1}.0;
    let j = min(u32(t), ${NS - 2}u);
    let v0 = cw_sv(i, j); let v1 = cw_sv(i, j + 1u);
    let v = mix(v0, v1, t - f32(j));
    let over = max(max(H.x - a, a - H.y), 0.0);
    let stp = (H.y - H.x) / ${NS - 1}.0;
    var d: f32; var n: vec2f; var al: f32; var ov = over;
    if (rnd) {
      let sl = (v1 - v0) / (stp * R); d = (s - v) / sqrt(1.0 + sl * sl); n = normalize(vec2f(-sl, 1.0)); al = (a - H.x) * R; ov *= R;
      if ((fl & 2u) != 0u) { ov = 0.0; }
      if ((fl & 4u) != 0u && d > 0.0 && ov <= 0.0) { o.panel += 7.0; }
    } else {
      let sl = (v1 - v0) * R / stp; let dd = cw_wrap(th - v); d = dd * R / sqrt(1.0 + sl * sl); n = normalize(vec2f(1.0, -sl)); al = a - H.x;
      if ((fl & 4u) != 0u) { let cw = fract(dd / 6.2831853) * 6.2831853; if (cw < near) { near = cw; pid = f32(i - S.x) + 1.0; } }
    }
    let dist = length(vec2f(d, ov));
    if (dist < best) {
      best = dist; let sg = select(1.0, -1.0, H.w < 0.0);
      o.d = d * sg; o.n = n * sg; o.along = al + f32(i) * 0.37; o.k = 1.0 - cw_ss(0.0, 0.015, ov); o.lap = abs(H.w);
    }
  }
  o.panel += pid + at.z * 17.0;
  return o;
}
`;
}
