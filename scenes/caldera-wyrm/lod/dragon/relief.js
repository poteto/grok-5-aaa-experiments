import { SOLE_Y } from '../../creature/rig.js';
import { measure } from '../../creature/hide-sculpt.js';
import { vh, vn, sat, ss, fr, G } from './noise.js';
import { makeFace } from './face.js';

export const CREASES = [
  [-7.22, 2.32, 0.8, 0.3, 0.06, 0.12, 0.8],
  [-6.6, 2.4, 1.15, 0.25, 0.1, 0.14, 1.0],
  [-5.98, 2.45, 1.3, 0.18, 0.12, 0.15, 1.0],
  [-5.38, 2.48, 1.15, 0.25, 0.1, 0.14, 0.95],
].map(([z, ang, l, lean, bow, w, d], i) => ({ z, ang, l, lean, bow, w, d, i, c: Math.cos(lean), s: Math.sin(lean) }));
const CR = { tone: 0 };

function crease(C, s, c) {
  const along = c * C.c + s * C.s,
    t = along / C.l + 0.5;
  if (t <= 0 || t >= 1) return 0;
  const arc = Math.sin(Math.PI * t),
    env = Math.pow(arc, 0.8) * C.d;
  const wob = vn(t * 3 + C.i * 7.3, C.i, 2.5) - 0.5;
  const d = s * C.c - c * C.s - C.bow * arc - 0.07 * wob;
  const w = C.w * (0.55 + 0.45 * arc) * (1 + 0.4 * wob);
  if (Math.abs(d) > 4 * C.w) return 0;
  const q = d / (d < 0 ? w * 0.85 : w * 1.4),
    v = Math.exp(-q * q * 1.2);
  const roll = G(d, -1.5 * w, 0.9 * w),
    far = G(d, 2.1 * w, 1.1 * w);
  const e = env * (0.85 + 0.3 * (wob + 0.5));
  CR.tone = e * (0.5 * roll + 0.3 * far - 0.7 * v);
  return e * (0.55 * roll + 0.25 * far - v);
}

const TOES = [
  [1.66, 1.78, 1.16, 0.94],
  [1.89, 1.7, 1.96, 0.46],
  [2.12, 1.78, 2.76, 0.72],
].map(([ax, az, cx, cz]) => {
  const l = Math.hypot(cx - ax, cz - az);
  return [ax, az, (cx - ax) / l, (cz - az) / l, l];
});

const DIGITS = [
  [7.25, -3.75, 7.0, -4.6],
  [7.5, -3.7, 7.7, -4.5],
  [7.7, -3.6, 8.2, -4.1],
].map(([ax, az, cx, cz]) => {
  const l = Math.hypot(cx - ax, cz - az);
  return [ax, az, (cx - ax) / l, (cz - az) / l, l];
});

export function hideRelief(H, B, opt = {}) {
  const V = B.V,
    src = B.A.src,
    n = V.length / 40,
    F = B.detail ? B.detail.F : new Float32Array(n * 8);
  const P0 = new Float32Array(n * 3),
    bones = new Uint8Array(n * 4),
    weights = new Float32Array(n * 4),
    ext = new Float32Array(n),
    P1 = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    P0[i * 3] = V[i * 40];
    P0[i * 3 + 1] = V[i * 40 + 1];
    P0[i * 3 + 2] = V[i * 40 + 2];
  }
  for (let j = 0; j < H.count; j++) {
    const i = src[j];
    for (let k = 0; k < 4; k++) {
      bones[i * 4 + k] = H.bones[j * 4 + k];
      weights[i * 4 + k] = H.weights[j * 4 + k];
    }
    for (let k = 0; k < 3; k++) P1[i * 3 + k] = H.pos[j * 3 + k];
    ext[i] = H.ext ? H.ext[j * 2 + 1] : 0;
  }
  const M = measure({ pos: P0, bones, weights }, n),
    M1 = measure({ pos: P1, bones, weights }, n, M);
  const on = (z) => !opt.off || !opt.off.includes(z);
  const sideOK = (x) => opt.sides === 'both' || x > 0;
  const near = (x, m) => (opt.sides === 'both' ? 1 : ss(-m - 0.25, -m, x));
  const face = on('head') ? makeFace(V, n, opt.roots || []) : null;
  for (const C of CREASES) {
    const pr = M1.at(0, 0, C.z);
    C.rad = 0.5 * (pr.wd + pr.hh);
  }
  const Z = { head: 0, throat: 0, foot: 0, hand: 0 };
  function zones(f, g, w, ex, rx, ry, rz) {
    const x = f[0],
      y = f[1],
      z = f[2],
      ax = Math.abs(x),
      ny = f[5];
    Z.head = Z.throat = Z.foot = Z.hand = 0;
    const mouth = ss(0.05, 0.3, f[7]);
    const trunk = sat(w[0]),
      head = sat(w[1]),
      jaw = sat(w[2]);
    if (face && head + jaw > 0.3 && z < -7.25)
      Z.head = ss(-7.3, -7.5, z) * ss(0.3, 0.6, head + jaw) * near(x, 0.05) * ss(-0.15, 0.1, y + ss(-7.9, -8.3, z));
    if (on('throat') && trunk + jaw + head > 0.3 && rz < -4.4 && rz > -7.9) {
      const pr = M1.at(rx, ry, rz),
        ang = Math.atan2(Math.abs(rx) / pr.wd, pr.v);
      Z.throat =
        ss(-7.85, -7.65, rz) *
        ss(-4.5, -4.7, rz) *
        ss(1.6, 1.85, ang) *
        ss(3.05, 2.85, ang) *
        sat(trunk + jaw + head) *
        (1 - mouth) *
        (1 - sat(g[6])) *
        (sideOK(x) ? 1 : 0);
    }
    if (on('foot') && w[8] + w[7] > 0.3 && y < -3.9 && ax < 3.5 && z < 2.8 && sideOK(x)) {
      Z.foot =
        ss(-3.95, -4.2, y) *
        ss(SOLE_Y + 0.06, SOLE_Y + 0.16, y) *
        ss(-0.2, 0.3, ny + 0.5 * ss(-4.4, -4.2, y)) *
        sat(w[8] + w[7]);
    }
    if (on('hand') && w[5] > 0.5 && sideOK(x)) Z.hand = sat(w[5]) * ss(-0.5, 0.0, ny);
    return Z;
  }
  const X = { tone: 0, calm: 0, g: 0, ty: 0, tz: 0, nw: 0, top: 0 };
  function height(zone, f, g, rx, ry, rz) {
    const x = f[0],
      y = f[1],
      z = f[2],
      ax = Math.abs(x);
    let nx = f[4],
      ny = f[5],
      nz = f[6];
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    X.tone = 0;
    X.calm = 0;
    X.nw = 0;
    X.top = 0;
    if (zone === 'head') {
      const o = face(x, y, z, nx, ny, nz, f[39], f[7]);
      X.tone = o.tone;
      X.calm = o.calm;
      X.ty = o.ty;
      X.tz = o.tz;
      X.nw = o.nw;
      X.top = o.top;
      return o.h;
    }
    if (zone === 'throat') {
      const pr = M1.at(rx, ry, rz),
        ang = Math.atan2(Math.abs(rx) / pr.wd, pr.v);
      let h = 0,
        best = 0,
        bd = 1e9;
      for (const C of CREASES) {
        const s = rz - C.z + (rx < 0 ? 0.1 * Math.sin(C.i * 2.4) : 0),
          c = (C.ang - ang) * C.rad,
          dd = s * s + c * c;
        if (dd < bd) {
          bd = dd;
          if (best === 0) X.g = C.i;
        }
        if (dd > 1.2) continue;
        const v = crease(C, s, c);
        if (Math.abs(v) > best) {
          best = Math.abs(v);
          h = v;
          X.tone = CR.tone;
          X.g = C.i;
        }
      }
      return 0.11 * h;
    }
    if (zone === 'foot') {
      let best = 9,
        u = 0,
        v = 0,
        ti = 0;
      for (let j = 0; j < 3; j++) {
        const T = TOES[j],
          qx = ax - T[0],
          qz = z - T[1],
          t = qx * T[2] + qz * T[3],
          s = -qx * T[3] + qz * T[2];
        if (Math.abs(s) < best && t > 0) {
          best = Math.abs(s);
          u = t;
          v = s;
          ti = j;
        }
      }
      let h = 0;
      const tw = ss(0.05, 0.3, u) * ss(0.26, 0.14, best) * ss(0.0, 0.5, ny);
      if (tw > 0) {
        const ph = u / 0.18 + 7 * v * v + 0.4 * vn(x * 6, y * 6, z * 6),
          q = fr(ph),
          id = vh(Math.floor(ph), ti, 9);
        const sc = ss(0.0, 0.3, q) * ss(1.0, 0.8, q) * (0.45 + 0.75 * q) * (0.7 + 0.6 * id);
        const kn = G(u, 0.42 + 0.05 * ti, 0.13) + 0.8 * G(u, 0.85 + 0.04 * ti, 0.11);
        h += tw * (0.012 * sc + 0.035 * kn * ss(0.22, 0.0, best));
      }
      return h;
    }
    if (zone === 'hand') {
      let best = 9,
        u = 0,
        v = 0,
        ti = 0;
      for (let j = 0; j < 3; j++) {
        const T = DIGITS[j],
          qx = ax - T[0],
          qz = z - T[1],
          t = qx * T[2] + qz * T[3],
          s = -qx * T[3] + qz * T[2];
        if (Math.abs(s) < best && t > -0.2) {
          best = Math.abs(s);
          u = t / T[4];
          v = s;
          ti = j;
        }
      }
      const tw = ss(-0.1, 0.25, u) * ss(0.3, 0.15, best) * ss(-0.3, 0.4, ny);
      const ph = (u * DIGITS[ti][4]) / 0.17 + 5 * v * v + 0.6 * vn(x * 5, y * 5, z * 5),
        q = fr(ph),
        id = vh(Math.floor(ph), ti, 4);
      const sc = ss(0, 0.3, q) * ss(1, 0.78, q) * (0.45 + 0.75 * q) * (0.7 + 0.6 * id);
      return tw * (0.03 * sc + 0.05 * (G(u, 0.3, 0.14) + 0.8 * G(u, 0.72, 0.12)) * ss(0.25, 0.0, best));
    }
    return 0;
  }
  return { n, V, F, P0, P1, ext, W: M.W, M1, zones, height, Z, X };
}
