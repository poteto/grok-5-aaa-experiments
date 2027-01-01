import { frameD } from './arch-frame-thin.js';

import { makeRng, norm, sub, len, dot } from './kit.js';
import {
  L,
  COLUMNS,
  COLUMN_R,
  SUN_DIR,
  SHAFTS,
  SPACES,
  PROPS,
  HEROES,
  FONT,
  clamp,
  mix,
  ss,
  noise,
  fbm,
  hash,
  mainRoof,
  wingRoof,
  pathSD,
  poolSD,
  groundH,
  moisture,
  lightLean,
  SIGHTLINES,
  SITES,
} from '../pinned/layout.js';
import { SHOTS } from '../pinned/shots.js';
import * as Plan from '../pinned/layout.js';

const EXT = L.wz0 < -21,
  C = 0.1,
  GX = -5.8,
  GZ = EXT ? L.wz0 - 0.325 + 0.0 : -20.3,
  NX = 117,
  NZ = EXT ? Math.ceil((9.4 - GZ) / C) : 297;
let F = null;
function fields() {
  if (F) return F;
  const n = NX * NZ;
  F = { p: new Float32Array(n), w: new Float32Array(n), h: new Float32Array(n), m: new Float32Array(n) };
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const x = GX + i * C,
        z = GZ + j * C,
        k = j * NX + i;
      if (z < -9.6 && x > 0.8) {
        F.p[k] = 5;
        F.w[k] = 5;
        F.h[k] = 0;
        F.m[k] = 0.3;
        continue;
      }
      F.p[k] = pathSD(x, z);
      F.w[k] = poolSD(x, z);
      F.h[k] = groundH(x, z);
      F.m[k] = moisture(x, z);
    }
  return F;
}
function samp(a, x, z) {
  let fx = clamp((x - GX) / C, 0, NX - 1.001),
    fz = clamp((z - GZ) / C, 0, NZ - 1.001);
  const i = fx | 0,
    j = fz | 0;
  fx -= i;
  fz -= j;
  const k = j * NX + i;
  return (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fz) + (a[k + NX] * (1 - fx) + a[k + NX + 1] * fx) * fz;
}
export const pd = (x, z) => samp(fields().p, x, z);
export const wd = (x, z) => samp(fields().w, x, z);
export const gh = (x, z) => samp(fields().h, x, z);
export const moist = (x, z) => samp(fields().m, x, z);

const RN = 1101,
  RM = new Float32Array(RN),
  RW = new Float32Array(RN);
for (let i = 0; i < RN; i++) {
  RM[i] = mainRoof(-5.5 + i * 0.01);
  RW[i] = wingRoof(-5.5 + i * 0.01);
}
export const roof = (x, z) => (z < -9.25 ? RW : RM)[clamp(Math.round((x + 5.5) * 100), 0, 1100)];

const SP = SPACES.map((s) => [...s.min, ...s.max]);

const SH = SHAFTS.map((s) => {
  const t = new Float32Array(400);
  for (let i = 0; i < 400; i++) t[i] = s.r * (0.8 + 0.4 * noise(i * 0.1 * 0.8, s.at[0] * 3, 7));
  return { a: s.at, t, f: s.fleck ?? 0.3 };
});
export const shaftR = (i, t) => SH[i].t[Math.min(399, Math.max(0, (t * 10) | 0))];

export function shaftD(x, y, z, edge = false) {
  let best = 9;
  for (let i = 0; i < SH.length; i++) {
    const s = SH[i],
      dx = x - s.a[0],
      dy = y - s.a[1],
      dz = z - s.a[2];
    const t = dx * SUN_DIR[0] + dy * SUN_DIR[1] + dz * SUN_DIR[2];
    if (t < 0) continue;
    const q =
      Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - t * t)) -
      shaftR(i, t) *
        (edge
          ? (i ? 0.78 : 0.74) - 0.2 * (s.f - 0.3)
          : (i ? 1 : 0.95) -
            0.25 * Math.max(0, s.f - 0.3) * (0.3 + 1.4 * ss(0.35, 0.65, noise(x * 2.3 + y * 1.7, z * 2.3, 5))));
    const d = Math.max(q, 0.55 - t);
    if (d < best) best = d;
  }
  return best;
}
export function spaceD(x, y, z) {
  let best = 99;
  for (let i = 0; i < SP.length; i++) {
    const s = SP[i];
    const dx = Math.max(s[0] - x, 0, x - s[3]),
      dy = Math.max(s[1] - y, 0, y - s[4]),
      dz = Math.max(s[2] - z, 0, z - s[5]);
    const d = dx * dx + dy * dy + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

const TARGET = [-1.5, 1.2, -3.2];
const SIGHT = [
  [[1.1, 1.4, 7.5], 0.35, 1.05, 0.95],
  [[2.6, 1.3, 0.5], 0.4, 1.0, 0.9],
  [[3, 1.4, 1.5], 0.35, 0.9, 0.85],
  [[1.1, 1.5, 7.5], 0.3, 0.55, 0.7, [-2.3, 1.6, -9]],
  ...(SIGHTLINES || []).filter((l) => l.from && l.to).map((l) => [l.from, Math.min(0.45, l.r), l.r * 1.15, l.r, l.to]),
].map(([o, r0, rh, rv, tg, low], i) => {
  const d = sub(tg || TARGET, o),
    l = len(d),
    n = norm(d),
    s = norm([n[2], 0, -n[0]]);
  return { o, n, l, s, r0, rh, rv, hard: i >= 4, low };
});
export function sightD(x, y, z, slack = 0, hardOnly = false) {
  let best = 9;
  for (let i = hardOnly ? 4 : 0; i < SIGHT.length; i++) {
    const S = SIGHT[i],
      dx = x - S.o[0],
      dy = y - S.o[1],
      dz = z - S.o[2];
    const t = dx * S.n[0] + dy * S.n[1] + dz * S.n[2];
    if (t < -0.3 || t > S.l + 0.6) continue;
    const u = clamp(t / S.l, 0, 1),
      h = Math.abs(dx * S.s[0] + dz * S.s[2]),
      v = dy - S.n[1] * t;
    const rag = S.hard ? 0 : 0.12 * Math.sin(t * 2.3 + i);
    const rh = mix(S.r0, S.rh, u) + rag,
      rv = mix(S.r0, S.rv, u) * (v < 0 ? (S.low ? mix(1.1, S.low, u) : 1.25) : 1.1) + rag;
    const e = (Math.hypot(h / rh, v / rv) - 1) * Math.min(rh, rv);
    const d = Math.max(e + (S.hard ? 0 : slack), t - S.l - 0.2, -t - 0.3);
    if (d < best) best = d;
  }
  return best;
}

const CAMS = SHOTS.map((h) => [
  h.p0,
  len(sub(h.p1, h.p0)) < 0.01 ? [h.p0[0], h.p0[1] + 0.01, h.p0[2]] : h.p1,
  h.q0.map((v, i) => (v + (h.q1 || h.q0)[i]) / 2),
  10.125 / (h.mm || 30),
]).map(([a, b, q, k]) => {
  const ab = sub(b, a),
    l2 = dot(ab, ab),
    c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
    n = norm(sub(q, c)),
    r = norm([-n[2], 0, n[0]]);
  return {
    a,
    ab,
    l2,
    c,
    n,
    r,
    u: [r[1] * n[2] - r[2] * n[1], r[2] * n[0] - r[0] * n[2], r[0] * n[1] - r[1] * n[0]],
    k,
  };
});

export function camD(x, y, z) {
  let best = 99;
  if (EXT && z < -15)
    best = Math.min(
      SHOTS.some((h) => h.p0[2] < -20) ? 99 : Math.hypot(x + 2.75, y - 1.35, z - clamp(z, -16.8, -16.1)),
      Math.hypot(x + 3.45, y - 1.45, z - clamp(z, -25.9, -25.3)),
    );
  for (let i = 0; i < CAMS.length; i++) {
    const C = CAMS[i],
      dx = x - C.a[0],
      dy = y - C.a[1],
      dz = z - C.a[2],
      t = clamp((dx * C.ab[0] + dy * C.ab[1] + dz * C.ab[2]) / C.l2, 0, 1);
    best = Math.min(best, Math.hypot(dx - C.ab[0] * t, dy - C.ab[1] * t, dz - C.ab[2] * t));
  }
  return best;
}

export function viewD(x, y, z, only = -1, margin = 1.15) {
  let best = 99;
  for (let i = 0; i < CAMS.length; i++) {
    if (only >= 0 && i !== only) continue;
    const C = CAMS[i],
      dx = x - C.c[0],
      dy = y - C.c[1],
      dz = z - C.c[2],
      t = dx * C.n[0] + dy * C.n[1] + dz * C.n[2];
    if (t < 0) continue;
    const slack = margin * t * C.k + 0.5;
    if (Math.abs(dx * C.r[0] + dz * C.r[2]) > slack * 1.78 || Math.abs(dx * C.u[0] + dy * C.u[1] + dz * C.u[2]) > slack)
      continue;
    best = Math.min(best, (t * C.k) / 0.337);
  }
  return best;
}

export const toFont = (x, z) => {
  const dx = x - FONT.pier[0],
    dz = z - FONT.pier[1];
  return [dx * 0.6 + dz * 0.8, -dx * 0.8 + dz * 0.6];
};

const rootD = (f, y, s) =>
  Math.min(
    Math.hypot(f - 0.56, (y - 0.2) * 0.8, s - 0.96) - 0.48,
    Math.max(0.6 - f, f - 1.45, s - 1.25, y - 0.45, 0.7 - s),
  );
export function fontD(x, y, z, tight) {
  const dx = x - FONT.pier[0],
    dz = z - FONT.pier[1];
  if (Math.abs(dx) > 4 || Math.abs(dz) > 4) return 9;
  const f = dx * 0.6 + dz * 0.8,
    s = -dx * 0.8 + dz * 0.6,
    as = Math.abs(s);
  const phys = Math.min(
    Math.max(0.55 - f, f - 2.3, -0.62 - s, s - 0.82, y - 1.75),
    Math.max(0.45 - f, f - 1.75, 0.6 - s, s - 1.08, y - 0.68),
    rootD(f, y, s),
  );
  if (tight)
    return Math.min(
      Math.max(-0.4 - f, f - 0.5, as - 0.77, y - 2.44),
      Math.max(0.4 - f, f - 1.35, as - 0.82, y - 1.15),
      Math.max(0.45 - f, f - 1.4, as - 0.5, y - 2.4),
      phys,
    );
  const pier = Math.max(-0.75 - f, f - 0.7, as - 1.0, y - 2.75),
    crown = Math.max(Math.hypot(f, s) - 0.5, y - 3.3);
  const front = Math.max(0.3 - f, f - 2.5, as - 1.0, y - 2.2);
  return Math.min(pier, crown, front, phys);
}

let GS = null;
const G0 = [-4, -5.6, 121, 187],
  G1 = [-5.5, -21, 111, 301];
export function setGround(b) {
  const n = G0[2] * G0[3],
    H = new Float32Array(n),
    R = new Float32Array(n);
  for (let j = 0, k = 0; j < G0[3]; j++)
    for (let i = 0; i < G0[2]; i++, k++) {
      const c = b[k],
        g = gh(G0[0] + i * 0.05, G0[1] + j * 0.05);
      if (c > 127) {
        H[k] = -0.3 + (c - 128) * 0.01;
        R[k] = 1;
      } else H[k] = !c ? g : c === 127 ? 0 : Math.max(g, -0.3) + (c - 64) * 0.01;
    }
  GS = { H, R, O: b.subarray(n) };
  const D = b.subarray(n + G1[2] * G1[3]);
  if (D.length < 63 * 187) return;
  const A = fields().h;
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const u = (GX + i * C + 5.6) * 10,
        v = (GZ + j * C + 28) * 10;
      if (u < 0 || v < 0 || u > 61.99 || v > 185.99) continue;
      const p = u | 0,
        q = v | 0,
        k = q * 63 + p;
      A[j * NX + i] += (mix(mix(D[k], D[k + 1], u - p), mix(D[k + 63], D[k + 64], u - p), v - q) - 128) * 0.005;
    }
}
const gsAt = (a, x, z) => {
  const u = (x - G0[0]) * 20,
    v = (z - G0[1]) * 20;
  if (u < 0 || v < 0 || u > G0[2] - 1.01 || v > G0[3] - 1.01) return null;
  const i = u | 0,
    j = v | 0,
    k = j * G0[2] + i;
  return mix(mix(a[k], a[k + 1], u - i), mix(a[k + G0[2]], a[k + G0[2] + 1], u - i), v - j);
};
const gsOut = (x, z) => {
  const i = Math.round((x - G1[0]) * 10),
    j = Math.round((z - G1[1]) * 10);
  return i < 0 || j < 0 || i >= G1[2] || j >= G1[3] ? 0 : GS.O[j * G1[2] + i] * 0.01;
};
export const surveyed = () => !!GS;
export const rockMask = (x, z) => gsAt(GS.R, x, z) ?? Math.min(1, gsOut(x, z) / 0.08);
const boxD = (x, y, z, b) => Math.max(b[0] - x, x - b[3], b[1] - y, y - b[4], b[2] - z, z - b[5]);
const KEEP = [
  [3.4, -1, -0.75, 4.15, 1.05, 0.55],
  [5.0, -1, -8.5, 5.6, 0.72, 4.6],
  [4.78, -1, 3.35, 5.6, 0.92, 3.75],
  [2.15, -1, 7.8, 3.65, 1.45, 9],
  [3.0, -1, 5.0, 4.2, 0.4, 5.85],
  [4.2, -1, 4.95, 5.3, 0.85, 5.6],
  [4.9, -1, 5.08, 5.3, 1.1, 5.32],
];
if (EXT)
  KEEP.push(
    [-5.6, -1, -24.5, -4.2, 1.6, -22.7],
    [-0.6, -1, -26.6, 0.6, 1.8, -20.9],
    [-5.6, -1, -26.9, -4.6, 1.5, -25.1],
    [-3.4, -1, -20.2, -1.3, 3.0, -19.8],
  );
export const addKeep = (b) => KEEP.push(b);

const BUILT = !!Plan.KEEP;
if (BUILT) {
  KEEP.length = 0;
  for (const b of Plan.KEEP) {
    if (b[3] - b[0] < 0.6 && b[5] - b[2] < 0.6 && Math.hypot((b[0] + b[3]) / 2 + 2.9, (b[2] + b[5]) / 2 - 2.6) < 0.3)
      KEEP.push([-3.0, -1, 2.5, -2.8, 3.2, 2.7]);
    else KEEP.push(b);
  }
}
export function keepD(x, y, z) {
  let d = 9;
  if (y > 4.6) return d;
  for (let i = 0; i < KEEP.length; i++) {
    const e = boxD(x, y, z, KEEP[i]);
    if (e < d) d = e;
  }
  if (x < -3.9 && !BUILT) {
    const lx = Math.max(-5.4, -4.2 - (y - 0.4) * 0.32);
    d = Math.min(d, Math.max(x - lx - 0.12, Math.abs(z + 5.23) - 0.48, y - 4.0));
  }
  return d;
}

const ROCKS = [
  [-1.3, 4.9, 0.42],
  [4.0, 2.9, 0.34],
  [3.75, -3.1, 0.38],
  [-4.5, -3.4, 0.38],
  [0.6, -8.0, 0.34],
  [-2.3, 7.3, 0.42],
  [4.5, 7.3, 0.3],
  [2.4, -7.5, 0.32],
  [-0.7, -13.5, 0.38],
  [-4.3, -16.5, 0.4],
];
export const inRock = (x, z, pad = 0) =>
  GS
    ? gsOut(x, z) > 0.06 ||
      (pad > 0 && Math.max(gsOut(x + pad, z), gsOut(x - pad, z), gsOut(x, z + pad), gsOut(x, z - pad)) > 0.1)
    : ROCKS.some((r) => Math.hypot(x - r[0], z - r[1]) < r[2] + pad) || (x > 0.9 && x < 1.9 && z > -1.5 && z < 1.1);

export function wallX(y, z) {
  if (z < -9.25) {
    const u = (-9.5 - z) / 2.625,
      r = Math.round(u),
      d = Math.abs(u - r) * 2.625;
    return -5.5 + (y < 0.65 ? 0.04 : 0) + (r >= 1 && r <= (EXT ? 6 : 3) ? 0.12 * ss(0.4, 0.24, d) : 0);
  }
  const d = Math.abs(z - 3 * Math.round(z / 3));
  let o = 0.14 * ss(4.6, 4.3, y) + 0.09 * ss(3.8, 3.95, y) * ss(4.4, 4.25, y);
  o = Math.max(o, 0.21 * ss(0.45, 0.28, d) * ss(6.9, 6.6, y));
  return -5.5 + o;
}

export function shellD(x, y, z, wing, loose) {
  if (wing === undefined) wing = z < -9.25;
  const wx = x < -4.6 ? x - wallX(y, z) - 0.03 : 5;
  if (wing) return Math.min(wx, L.wx1 - 0.1 - x, z - L.wz0 - 0.12, L.wz1 - 0.1 - z, roof(x, -10) - 0.25 - y);
  if (loose) return Math.min(wx + 0.02, 5.35 - x, z + 9, 8.9 - z, roof(x, 0) - 0.2 - y);
  let zn = z - L.z0 - (x < 0.3 && y < 3.6 ? 0.45 : y > 3.8 && y < 4.5 ? 0.22 : 0.16);
  if (Math.abs(x + 3.2) < 1 && y > 7.5) zn = Math.min(zn, Math.max(Math.abs(x + 3.2) - 0.15, roof(-3.2, 0) - 0.55 - y));
  const rz = Math.abs(z - 3 * Math.round(z / 3));
  if (x > 4.2 && rz < 0.6 && Math.abs(z) < 7)
    zn = Math.min(
      zn,
      Math.max(rz - 0.12, (y < 1.7 ? 5.22 : y > 6 ? 0 : 5.2 - (y - 1.7) * 0.3 + Math.max(0, y - 3.4) * 0.22) - x),
    );
  if (y > 2.6 && y < 3.3) zn = Math.min(zn, 5.32 - x);
  const under = 0.14 + 0.2 * ss(0.5, 0.15, rz);
  const top = roof(x, 0) - under;
  const slope = x > 2.5 ? (roof(x - 0.25, 0) - roof(x + 0.25, 0)) / 0.5 : 0.3;
  return Math.min(wx, L.x1 - 0.12 - x, zn, L.z1 - 0.15 - z, (top - y) / Math.sqrt(1 + slope * slope));
}
let CAMR = 0.55,
  SPR = 0.22;
export const setSpaceRoom = (v) => {
  SPR = v;
};
export const setLensRoom = (v) => {
  CAMR = v;
};

export function obstD(x, y, z, opt = 0) {
  let d = Math.min(spaceD(x, y, z) - SPR, camD(x, y, z) - (z > -9 ? CAMR : 0.55));
  if (!(opt & 2)) d = Math.min(d, frameD(x, y, z));
  else if (y > 1) d = Math.min(d, frameD(x, y, z) + 0.3);
  if (opt & 512) return d;
  const edge = !!(opt & 32);
  d = Math.min(
    d,
    opt & 64 ? 9 : edge ? shaftD(x, y, z, true) : shaftD(x, y, z) - 0.06,
    fontD(x, y, z, opt & 16),
    opt & 512 ? 9 : keepD(x, y, z),
  );
  d = Math.min(d, sightD(x, y, z, opt & 48 ? 0.2 : 0, !!(opt & 1)));
  if (y < 2.6 && !(opt & 512)) d = Math.min(d, Math.max(pd(x, z) + 0.04, y - 2.25));
  if (!(opt & 2))
    for (let i = 0; i < COLUMNS.length; i++) {
      const c = COLUMNS[i];
      d = Math.min(d, Math.hypot(x - c[0], z - c[1]) - COLUMN_R - 0.08);
    }
  if (y < 1.8 && !BUILT)
    for (let i = 0; i < PROPS.length; i++) {
      const p = PROPS[i];
      if (!(p.r > 0)) continue;
      d = Math.min(d, Math.max(Math.hypot(x - p.x, z - p.z) - p.r * 0.85, y - 1.3));
    }
  if (z < -8 && z > -10.5 && y < 3.6) d = Math.min(d, Math.max(Math.abs(x - L.archX) - 1.0, y - 3.0));
  if (y < 1.0 && !(opt & 4)) {
    const w = wd(x, z);
    d = Math.min(d, Math.max(w + (edge ? 0.8 : 0.5), (y - (edge ? 0.25 : 0.45)) * 1.2 + Math.min(0, w + 1.0)));
  }
  return d;
}

const AL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-',
  SW = 55,
  SN = 78;
const SM = Float32Array.from(
  'xy0-------xwvtsqpnmljjjiinssmjljjkmnihgeeccbbbZZZaZZZZav7--------vutrpnmlkihhhhhprsmiiijjkjjihgddcbccaZZZaZaZZt9-------3srqpnlkjihgffhhrstmhiiijlkkihggddcbcbZZZaZZZZ0--------rqpomljihgffehhhtusghhhhjjkkhgfhfddcccbbZZZZaZ8------+rqonmkjihffeehggglsoggghmgjhijjihfdcccccZZZZZZZ6-----9ppnmlkjihfeeefcfgeeoffffglgghjjkkjhecdcbbZZZZZZa6-----oonlkjiihfedeghddaacihgfgfhghijjjjjjhedcbbbZZZZaa9----nnmlkjihgfeeeeiZTXWVgggdhiiiehijjijjjigcccbbZZaaZZ47--mnx1znhggfeddddYUSPWGcaSafhhfchkprqonhiheddcbaZZZZZysrmpz320gffdcbdZbaUTQDDEEEEEJFTQZgmpssvtoihedddcaZZZaZyypkw132wffcXXbaVUTTQBBBCDDDDDEELXekoqstrnigfgedcbZZZZayxxrwzxtjfbbYXRSUCBAAAAAAABBBCCCENbgmopqplfigeddcbZaaZZy22vqwtffbabYEDDCBAAAAAAAAAAAABAEMRbimmnnkfggfdecbZZZZZm02ztffecZZZEDDBAAAAAAAAAAAAAAAAHKKRPdhmmjffggecdbZZZZZmktrglqoeYYEDCBAAAAAAAAAAAAAAAAAFHFFKNYhkhdfggfdbbZZZZZmkihjopqdZSECBAAAAAAAAAAAAAAAAAAECBCEKNZdXafghedcaZZZZZlkihgoppZYEDCAAAAAAAAAAAAAAAAAAAEAAACGOOPRVegfkgecbZZZZlkigfedZZFETVDAAAAAAAAAAAAAAAAAACAAABFILNPTWcjkighaZZZalkihffdZOGEDFAAAAAAAAAAAAAAAAAAAAAAABFHJLNUUeddhgebaaZZkkjhgfebTJFECAAAAAAAAAAAAAAAAAAAAAAACFGHJPMPUhifgeZZZZZkjihfeecWMGEDBAAAAAAAAAAAAAAAAAAAAAACEFGIKLMUhlmmjfZZZZkjihfeecWPHEDCAAAAAAAAAAAAAAAAAAAAAACEEDDEHKNejllkdZZZajihhfeecXPIEECAAAAAAAAAAAAAAAAAAAAAAABCAABFILKdhkhdZZZZihhgfeedXPIEEDBAAAAAAAAAAAAAAAAAAAAAAAAAAADGIKMPZgaZZZZihgffeedWNIEEDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAEGKKOUgfZZZZihgfedeiVOJFEDCAAAAAAAAAAAAAAAAAAAAAAAAAAAABEINPRafZZZZigfedddbVPJFEDCAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEJMLHbZZZZZigfkodecVWJFEDBAAAAAAAAAAAAAAAAAAAAAAAAAAAACFEFGEdddaZZihgjhhefWWHEEDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABEEFdddaZZjiggkmedXNHEECAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABCEEccdbZZjihgfeegfbMEDCAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACEEcccdZZjihhffsnghKEDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACDEcccdZZjjihgrolreIECAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABDEcccdZZjjihgpnpoWEDCAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABCEcccdaZvwnhfomqnPEDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACDYaadaayyqhfmqmcGEDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACDYbbccZyxugffjXMFEDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACDEbbccZuwhfkkdXMGEDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABDEEcccdZkigfflfXMGECAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABDEEccddZihgfruoZNGDCAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABCEcedddaihgtuwhYNGECAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABCEdedddZihnvxvdcNGECAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABDEdddddZhggowgdWMFECAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABDEbddcdZhfilmdcUOFECAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABDEdddddZgixpddbTNLLDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABDEdeddeZgnyuddaRMPODBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABDEdeeeeZfqyxddYQJPPEBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABDEeeeedagmytdcWNHKEFBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABDEHbaaaZgjteebaKFEDCGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABDEIccddZngfeebcaEEDBGDAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABDELcccaZlgjjebcYEDCBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACEGQcccaZlgkmdWcUEDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADEIUcccaZihimhSIEDCAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABDELWcccaaihgfaQMEDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABEEGWfdbZaZihjfiPLLDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAINIObbdcaZZihjfjPGIDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABMNESacdcaZZihgeYOGEDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGJJKIIPaddcaaahggdXNGEDBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOOKFFLXeddcaZZhgfcVMGECBAAAAAAAAAAAAAAAAAAAAAAAAAAAAABLHIEFKTcfedcaZZhgfaSKFECBAAAAAAAAAAAAAAAAAAAAAAAAAAAABKJEEGLXaffddcaZZigeYRKFEDBAAAAAAAAAAAAAAAAAAAAAAAAAABCDEEEGLSaefmedcZZZhgeYRKFEDBAAAAAAAAAAAAAAAAAAAAAAAABCDDEHEGKQYeollhdcaZZhgfaTMGEDCBAAAAAAAAAAAAAAAAAAAAAABCDDEEFGKOVkopghddcaaZigfdXPIEEDGDAAAAAAAAAAAAAAAAAAABCDDEEEFHLPUanqrfeedbZZZihffbVKFEDCEBAIKKEAAAAAAAAAAAABCDEEEEFHLPUYcilkfeedbZZZihgfeYNGEEDGCBNJIAAAAAAAACAABCDDEEEGJLMPUYbdffffdedZZZZjihgfcRIEEEDDCHGFABAAAAAACBCCDEEEGIMQRSWacdfffgefecYZZZkjihgfZOIJINODDCBAAAAALPLCDDEEFGJMQUXZacefffgggffebZaaamkjiggeYQJSTPPEDDYZZZXOODEEEFGJPTWZbdefffggggggeedcbZZZnlkjhhgfZfgTPPLEffebaaXEEEEGJOTXbfffggggghhhhhffdccbZZZnmlkiihgsrqjcLJjkkigfecIIIJMSZcdfgghiihhiiijihfedcbaZZZonmkkjikssrqoiSmnnmkjhihPQTWbefgghiijjjjjjkkjhfeccbZZZZponmlkjisqqokhbmnoooonmmkgiefgghiiijjkklllkkjigecabZZZZpoomllkjoqnkigffjmprqpolffllghiijjjjkllmmmljiggeccbZaaapponmmlkjnkhhhhgggjihggggghiiijkkkjkllmmmmljifddccaZZZZqpoonmmmtkkjjkiihhhhhhhhhiijjkllllllmmmnnmkjhfedcbZZZZZqqppoontwwmmlllkjjjjjiiijjkklmmmmmmmnnnnnljiffeccaZZZZaqqqqppotxyunnnnmlllkkkkkkllmmnnnnnnnnooomkihgddcccabaaa',
  (ch) => -0.4 + AL.indexOf(ch) * 0.015,
);
export function surfH(x, z) {
  if (GS) return gsAt(GS.H, x, z) ?? gh(x, z) + gsOut(x, z);
  const u = (x + 3.5) / 0.1,
    v = (z + 4.2) / 0.1;
  if (u < 0 || v < 0 || u > SW - 1.01 || v > SN - 1.01) return gh(x, z);
  const i = u | 0,
    j = v | 0,
    k = j * SW + i,
    a = u - i,
    b = v - j;
  return mix(mix(SM[k], SM[k + 1], a), mix(SM[k + SW], SM[k + SW + 1], a), b);
}
export const rockAt = (x, z) => Math.max(0, surfH(x, z) - Math.max(gh(x, z), -0.4));
export const maxH = (x, z, e = 0.1) =>
  Math.max(surfH(x, z), surfH(x + e, z), surfH(x - e, z), surfH(x, z + e), surfH(x, z - e));

export const floorY = (x, z) => {
  const g = gh(x, z);
  let h = g;
  if (GS ? x > -4 && x < 2 && z > -5.6 && z < 3.7 : x > -3.5 && x < 1.9 && z > -4.2 && z < 3.5) {
    const r = maxH(x, z, 0.07);
    if (r > Math.max(g, -0.4) + 0.04) h = r + 0.03;
  }
  return Math.max(h, L.water + 0.06);
};
export const freeD = (x, y, z, opt = 0, wing) => Math.min(shellD(x, y, z, wing, opt & 8), obstD(x, y, z, opt));

const GAPS = [
  [1.6, 5.4, 2.2, 2.0],
  [0.4, -6.0, 1.7, 1.3],
  [-1.0, 7.0, 1.3, 1.3],
  [-2.6, 3.0, 0.9, 1.2],
  [0.8, 2.6, 0.9, 0.8],
  [3.9, 3.0, 1.3, 2.2],
  [-4.2, -7.6, 1.2, 1.1],
];
export function cover(x, z) {
  let g = 1;
  for (const [cx, cz, rx, rz] of GAPS) {
    const n = (noise(x * 0.9, z * 0.9, 77) - 0.5) * 0.7;
    g = Math.min(g, ss(0.7, 1.3, Math.hypot((x - cx) / rx, (z - cz) / rz) + n));
  }
  g *= mix(1, 0.45, ss(3.6, 5, x) * ss(-1, 2, z));
  return g;
}

export function detail(x, y, z) {
  const d = spaceD(x, y, z);
  const v = viewD(x, y, z);
  let q =
    v < 99 ? Math.max(0.82 * (1 - ss(0.6, 6.0, d)), 1 - ss(2.5, 12, v)) : Math.min(0.42, 0.7 * (1 - ss(0.6, 6.0, d)));
  if (z < -9.5) q = Math.max(q * 0.8, 0.3 * (1 - ss(0.3, 1.5, pd(x, z))));
  return q;
}

export function canPlant(x, z, pad = 0.1) {
  const main = x > -5.2 && x < 5.2 && z > -8.7 && z < 8.7,
    wing = x > -5.2 && x < 0.2 && z > L.wz0 + 0.3 && z < -9.8;
  if (!(main || wing)) return false;
  if (pd(x, z) < pad + 0.02 || wd(x, z) < 0.32 + pad) return false;
  if (Math.hypot(x - FONT.pier[0], z - FONT.pier[1]) < FONT.pierR + 0.25 + pad || fontD(x, 0.5, z) < 0.1 + pad)
    return false;
  for (const c of COLUMNS) if (Math.hypot(x - c[0], z - c[1]) < 0.35 + pad) return false;
  if (!BUILT) for (const p of PROPS) if (Math.hypot(x - p.x, z - p.z) < p.r + pad) return false;
  if (keepD(x, 0.3, z) < pad || inRock(x, z, pad * 0.5)) return false;
  return true;
}

export { clamp, mix, ss, noise, fbm, hash, L, SUN_DIR, wingRoof, mainRoof, COLUMNS, COLUMN_R };
