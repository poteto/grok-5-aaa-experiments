import { L, groundH, FONT } from '../layout.js';
import { clamp, mix, ss, f3, n3, sf3, smin, shade, toF, fromF } from './ground-util.js';
import { makeRng } from './kit.js';
const SPH = {};
function sphere(n) {
  if (SPH[n]) return SPH[n];
  const V = [],
    T = [],
    map = new Map();
  const faces = [
    [0, 1, 2],
    [1, 2, 0],
    [2, 0, 1],
  ];
  for (const f of faces)
    for (const sg of [1, -1]) {
      const ids = [];
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) {
          const c = [0, 0, 0];
          c[f[0]] = sg > 0 ? n : 0;
          c[f[1]] = i;
          c[f[2]] = j;
          const k = (c[0] * 64 + c[1]) * 64 + c[2];
          let id = map.get(k);
          if (id === undefined) {
            id = V.length / 3;
            map.set(k, id);
            const u = c.map((v) => Math.tan(((v / n) * 2 - 1) * 0.785398));
            const l = Math.hypot(u[0], u[1], u[2]);
            V.push(u[0] / l, u[1] / l, u[2] / l);
          }
          ids.push(id);
        }
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const a = ids[j * (n + 1) + i],
            b = ids[j * (n + 1) + i + 1],
            c = ids[(j + 1) * (n + 1) + i + 1],
            d = ids[(j + 1) * (n + 1) + i];
          if (sg > 0) T.push(a, b, c, a, c, d);
          else T.push(a, c, b, a, d, c);
        }
    }
  return (SPH[n] = { V: Float32Array.from(V), T: Uint32Array.from(T) });
}
export function wornStone(m, rng, ground, cx, cz, rx, rz, top, yaw, o = {}) {
  const size = Math.max(rx, rz),
    res = o.res,
    { V, T } = sphere(res),
    nv = V.length / 3;
  let lo = ground(cx, cz);
  for (let k = 0; k < 8; k++) {
    const a = k * 0.785;
    lo = Math.min(lo, ground(cx + Math.cos(a) * rx * 0.8, cz + Math.sin(a) * rx * 0.8));
  }
  const H = Math.max(0.05, top - lo + 0.04),
    ry = clamp(H * 0.68, size * 0.45, Math.max(size * 1.1, H * 0.6)),
    ca = Math.cos(yaw),
    sa = Math.sin(yaw),
    sd = rng.range(0, 90),
    rnd = rng();
  const pl = [[rng.range(-0.2, 0.2), 1, rng.range(-0.2, 0.2), ry * 0.72]],
    K = rng.int(5, 6),
    a0 = rng() * 6.28,
    soft = size * 0.1 + 0.004;
  if (o.level) {
    pl[0][0] = pl[0][2] = 0;
  }
  for (let k = 0; k < K + 3; k++) {
    const up = k >= K,
      a = a0 + ((k + rng.range(-0.3, 0.3)) / K) * 6.28 + (up ? 0.5 : 0),
      c = Math.cos(a),
      s = Math.sin(a),
      e = up ? rng.range(0.7, 1.1) : rng.range(0.05, 0.45),
      hr = Math.hypot(c * rx, s * rz);
    pl.push([
      c * Math.cos(e),
      Math.sin(e),
      s * Math.cos(e),
      (Math.abs(hr * Math.cos(e)) * 0.85 + ry * 0.72 * Math.sin(e) * 0.75) *
        rng.range(0.92, 1.05) *
        (o.level && up ? 1.12 : 1),
    ]);
  }
  for (const p of pl) {
    const l = Math.hypot(p[0], p[1], p[2]);
    p[0] /= l;
    p[1] /= l;
    p[2] /= l;
  }
  const P = new Float32Array(nv * 3),
    C = new Float32Array(nv),
    E = new Float32Array(nv),
    fa = rng() * 3.14,
    fo = rng.range(-0.3, 0.3) * size,
    fiss = size > 0.2 && rng() < 0.6,
    bed = rng.range(0.1, 0.16),
    sk = clamp(size / 0.3, 0.35, 1.2);
  const hew = o.hew || 0,
    blend = soft * (hew === 5 ? 1.5 : hew ? 0.7 : 2),
    sf = hew === 5 ? 0.6 : hew ? 0.35 : 1,
    calm = hew ? 0 : 1,
    wa = (o.face ?? sd) - yaw,
    la =
      hew === 1
        ? wa + (rnd < 0.5 ? -1.0 : 1.0)
        : hew === 2
          ? wa + 1.35 + (rnd - 0.5) * 0.7
          : wa + (rnd < 0.5 ? -0.55 : 0.55),
    lx = Math.cos(la),
    lz = Math.sin(la),
    lr = 1 / Math.hypot(lx / rx, lz / rz);
  const face = (a, e, k) => {
    const c = Math.cos(a),
      s = Math.sin(a),
      q = 1 / Math.hypot(c / rx, s / rz);
    pl.push([c * Math.cos(e), Math.sin(e), s * Math.cos(e), (q * Math.cos(e) + ry * 0.72 * Math.sin(e)) * k]);
  };
  if (hew === 3) face(la, 0.75, 0.7);
  else if (hew && hew < 5) {
    face(wa - 0.5, 0.8, 0.74);
    face(wa + 0.6, 0.3, 0.86);
  }
  const U = hew === 1 ? new Float32Array(nv * 2) : null;
  let hiY = -9;
  for (let i = 0; i < nv; i++) {
    let x = V[i * 3] * rx,
      y = V[i * 3 + 1] * ry,
      z = V[i * 3 + 2] * rz;
    const dl = Math.hypot(x, y, z);
    x /= dl;
    y /= dl;
    z /= dl;
    const R0 = 1.3 / Math.hypot(x / rx, y / ry, z / rz);
    let r = R0,
      m1 = 9,
      m2 = 9;
    for (const p of pl) {
      const d = x * p[0] + y * p[1] + z * p[2];
      if (d > 0.05) {
        const q = p[3] / d;
        r = smin(r, q, blend);
        if (q < m1) {
          m2 = m1;
          m1 = q;
        } else if (q < m2) m2 = q;
      }
    }
    E[i] = 1 - ss(0, soft * 1.2, m2 - m1);
    let px = x * r,
      py = y * r,
      pz = z * r;
    const X = px + sd;
    const A = sf3(X * 3, py * 3, pz * 3, 2),
      B = res > 7 ? sf3(X * 9, py * 11 + sd, pz * 9, 2) : 0,
      side = 1 - ss(0.4, 0.85, Math.abs(y));
    const hb = (py + px * 0.15 + A * 0.02) / bed + 10,
      bi = Math.floor(hb),
      fr = hb - bi,
      gate = res > 7 ? side * ss(0.4, 0.65, n3(px * 4 + bi * 7, sd, pz * 4)) : 0,
      groove = calm * gate * (1 - ss(0, 0.25, Math.min(fr, 1 - fr)));
    let s = (A * 0.035 * sf + B * 0.013 * (hew ? 0.6 : 1)) * sk - groove * 0.016 * sk,
      cv = groove * 0.8 + clamp(-B * 0.8 - A * 0.35, 0, 0.5) * (hew ? 0.3 : 1);
    if (U) {
      const u = px * lx + pz * lz + B * 0.012;
      U[i * 2] = u;
      U[i * 2 + 1] = 0.12 * u + 0.1 * (pz * lx - px * lz) + B * 0.006;
    }
    if (hew === 2) {
      const w = px * lx + pz * lz + py * 0.2 - fo * 0.5 + A * 0.012,
        q = (1 - ss(0.004, 0.03, Math.abs(w))) * ss(-0.35, 0.1, y),
        st = ss(-0.012, 0.02, w) * 0.04 * sk;
      px -= x * q * 0.03 * sk;
      pz -= z * q * 0.03 * sk;
      py -= q * 0.03 * sk + st * Math.max(y, 0) * 1.3;
      cv = Math.max(cv, q * 0.8);
    } else if (fiss && !hew) {
      const q =
        (1 - ss(0, 0.03, Math.abs(px * Math.cos(fa) + pz * Math.sin(fa) + py * 0.3 - fo + A * 0.03))) *
        ss(-0.4, 0.1, y);
      s -= q * 0.02 * sk;
      cv = Math.max(cv, q * 0.9);
    }
    px += x * s;
    py += y * s * 0.7;
    pz += z * s;
    C[i] = clamp(cv, 0, 1);
    hiY = Math.max(hiY, py);
    P[i * 3] = cx + px * ca - pz * sa;
    P[i * 3 + 1] = py;
    P[i * 3 + 2] = cz + px * sa + pz * ca;
  }
  if (U) {
    let um = 0;
    for (let i = 0; i < nv; i++) um = Math.max(um, U[i * 2]);
    const u0 = um * 0.2,
      base = hiY - clamp(Math.min(H, ry * 1.4) * 0.3, 0.07, 0.13) + 0.12 * u0;
    for (let i = 0; i < nv; i++) {
      const u = U[i * 2] - u0,
        fl = base - U[i * 2 + 1],
        over = P[i * 3 + 1] - fl;
      if (u <= 0 || over <= 0) continue;
      const on = ss(0, 0.045, u);
      P[i * 3 + 1] -= on * over * 0.92;
      C[i] = Math.max(C[i], 0.3 * ss(0, 0.015, u) * (1 - ss(0.025, 0.06, u)) * ss(0, 0.02, over));
    }
  }
  const wide = clamp((H - size * 1.4) * 1.2, 0, 0.22);
  for (let i = 0; i < nv; i++) {
    const q = i * 3,
      w = 1 + wide * ss(0.05, 0.5, hiY - P[q + 1]);
    P[q] = cx + (P[q] - cx) * w;
    P[q + 2] = cz + (P[q + 2] - cz) * w;
    P[q + 1] += top - hiY;
    if (o.dip) {
      const e = ((P[q] - cx) * o.dip[0] + (P[q + 2] - cz) * o.dip[1]) / rz;
      P[q + 1] -= o.dip[2] * ss(o.hew ? -0.1 : -0.5, 1, e);
    }
    o.fit?.(P, q);
  }
  const N = new Float32Array(nv * 3),
    G = new Float32Array(nv),
    id = new Int32Array(nv).fill(-1);
  const GC = 8,
    GR = size * 1.3,
    gl = new Float32Array(81);
  for (let j = 0; j <= GC; j++)
    for (let i = 0; i <= GC; i++) gl[j * 9 + i] = ground(cx + (i / 4 - 1) * GR, cz + (j / 4 - 1) * GR);
  for (let i = 0; i < nv; i++) {
    const u = clamp(((P[i * 3] - cx) / GR + 1) * 4, 0, 7.999),
      v = clamp(((P[i * 3 + 2] - cz) / GR + 1) * 4, 0, 7.999),
      q = (v | 0) * 9 + (u | 0),
      fu = u % 1,
      fv = v % 1;
    G[i] = P[i * 3 + 1] - mix(mix(gl[q], gl[q + 1], fu), mix(gl[q + 9], gl[q + 10], fu), fv);
    G[i] = Math.min(G[i], P[i * 3 + 1] - L.water + 0.08);
  }
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3,
      b = T[t + 1] * 3,
      c = T[t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2],
      nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    for (const q of [a, b, c]) {
      N[q] += nx;
      N[q + 1] += ny;
      N[q + 2] += nz;
    }
  }
  const tone = (o.tone ?? 0.62) * rng.range(0.82, 1.18),
    hue = rng.range(-1, 1),
    mk = (o.moss ?? 0.9) * rng.range(0.6, 1.2),
    reach = 0.04 + size * 0.25;
  for (let t = 0; t < T.length; t += 3) {
    if (G[T[t]] < -0.03 && G[T[t + 1]] < -0.03 && G[T[t + 2]] < -0.03) continue;
    for (let e = 0; e < 3; e++) {
      const i = T[t + e];
      if (id[i] >= 0) continue;
      const x = P[i * 3],
        y = P[i * 3 + 1],
        z = P[i * 3 + 2],
        l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1,
        nx = N[i * 3] / l,
        ny = N[i * 3 + 1] / l,
        nz = N[i * 3 + 2] / l;
      let near = 0;
      if (o.near)
        for (const [qx, qz, qa, qb, qt] of o.near)
          if (qx !== cx)
            near = Math.max(near, ss(0.12, 0, Math.hypot(x - qx, z - qz) - (qa + qb) * 0.42) * ss(0.1, -0.06, y - qt));
      const tex = f3(x * 4, y * 4, z * 4, 3),
        t2 = n3(x * 17, y * 22 + sd, z * 17),
        up = ss(0.35, 0.85, ny),
        con = 1 - ss(0, reach, G[i] + (tex - 0.5) * reach),
        cv = C[i];
      near *= 1 - up * 0.8;
      const aw = y - L.water + (tex - 0.5) * 0.12 - cv * 0.06,
        damp = o.dry ? 0.12 : 1 - ss(0.05, 0.38, aw),
        line = o.dry ? 0 : 1 - ss(0.03, 0.1, aw);
      const hgt = y - L.water,
        pav = n3(x * 7 + sd, y * 9, z * 7),
        wet = o.dry
          ? 0
          : (1 - ss(0.015, 0.1, hgt + (pav - 0.5) * 0.06)) *
            ss(0.13, 0.09, hgt) *
            mix(0.5, 1, ss(0.25, 0.7, n3(x * 5, z * 5 + 7, y * 12))) *
            (1 - 0.5 * up);
      const k =
        tone *
        (0.65 + 0.7 * tex) *
        (0.8 + 0.4 * t2) *
        (0.85 + 0.3 * n3(x * 2, (y + x * 0.1) * 11, z * 2)) *
        (1 - 0.4 * cv) *
        (1 + 0.12 * E[i] * up) *
        (1 - 0.55 * damp) *
        (1 - 0.12 * line) *
        (1 - 0.25 * near);
      let r = 0.15 * k * (1 + 0.1 * hue - 0.06 * damp),
        g = 0.133 * k,
        b = 0.11 * k * (1 - 0.12 * hue);
      const dirt = (o.fill ?? 0.6) * Math.max(con, near * 0.5) * (1 - line * 0.7);
      r = mix(r, 0.042, dirt);
      g = mix(g, 0.032, dirt);
      b = mix(b, 0.023, dirt);
      const moss = clamp(
          mk * (up * 0.8 + con * 0.6 + cv * 0.6 * (0.3 + up)) * ss(0.4, 0.62, tex) * (1 - 0.6 * line),
          0,
          0.95,
        ),
        gm = moss * 0.45;
      r = mix(r, 0.035, gm);
      g = mix(g, 0.052, gm);
      b = mix(b, 0.017, gm);
      shade(
        m,
        r,
        g,
        b,
        clamp(1 - 0.45 * cv - 0.4 * con - 0.35 * near - 0.25 * ss(0, -0.6, ny), 0.3, 1),
        0.15 * E[i] * up,
        moss,
        wet,
        rnd,
      );
      m.WN[1] = clamp(E[i] * 0.4 - cv, -1, 1);
      m.WN[3] = clamp(cv + con * 0.5 + near * 0.5, 0, 1);
      id[i] = m.v(x, y, z, nx, ny, nz, x + y * 0.7 + sd, z - y * 0.7);
    }
    m.tri(id[T[t]], id[T[t + 1]], id[T[t + 2]]);
  }
}
export const BOULDERS = [
  [-1.3, 4.9, 0.42],
  [4.0, 2.9, 0.34],
  [3.75, -3.1, 0.38],
  [-4.5, -3.4, 0.36],
  [0.6, -8.0, 0.34],
  [-2.3, 7.3, 0.42],
  [4.5, 7.3, 0.3],
  [2.4, -7.5, 0.32],
  [-0.7, -13.5, 0.38],
  [-4.3, -16.5, 0.4],
];
const BANK = [
  [-1.05, -0.53, 0.46, 0.33, 0.76, 2.5],
  [-1.15, 0.1, 0.33, 0.23, 0.43, 0],
  [-1.64, -0.06, 0.37, 0.21, 0.42, 1.4],
  [-1.43, 0.53, 0.28, 0.24, 0.24, 0.1],
  [-2.05, -0.61, 0.35, 0.3, 0.41, 0.2],
  [-1.12, 1.05, 0.14, 0.12, -0.09, 0.3],
  [0.91, -0.66, 0.42, 0.35, 0.92, 0.9],
  [1.18, -0.06, 0.44, 0.42, 0.54, 2.1],
  [1.0, 0.65, 0.22, 0.34, 0.28, 0.7],
  [1.57, 0.44, 0.27, 0.27, 0.33, 0.3],
  [1.59, -0.21, 0.32, 0.25, 0.52, 0.7],
  [-0.46, -0.82, 0.41, 0.48, 0.94, 0],
  [0.32, -0.95, 0.49, 0.35, 0.97, 0],
  [-0.27, -1.45, 0.44, 0.3, 0.79, 1.1],
];
const FLANK = [
  [-1.33, 0.69, 0.34, 0.23, -0.01, 0.35],
  [0.74, 1.1, 0.25, 0.18, 0.1, 0.5],
  [0.97, 1.39, 0.24, 0.18, 0.11, 0.85],
  [0.62, 0.86, 0.12, 0.1, 0.06, 0.2],
  [-1.1, 0.42, 0.24, 0.2, 0.1, 0],
];
const POD = [
  [-0.74, 0.39],
  [0.74, 0.39],
  [0.83, 0.3],
  [0.83, -0.02],
  [0.45, -0.33],
  [0, -0.5],
  [-0.45, -0.33],
  [-0.83, -0.02],
  [-0.83, 0.3],
];
const inPod = (x, z) => {
  if (Math.abs(x) > 0.83 || z > 0.39 || z < -0.5) return false;
  let odd = false;
  for (let i = 0, j = POD.length - 1; i < POD.length; j = i++) {
    const [a, b] = POD[i],
      [c, d] = POD[j];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) odd = !odd;
  }
  return odd;
};
const wetZone = (x, z) => x > -0.72 && x < 0.5 && z > 0.6 && z < 2.2;
const clearF = (x, y, z) =>
  inPod(x, z) ||
  (x < -0.48 && x > -1.02 && z > 0.71) ||
  (x <= -1.02 && x > -1.15 && z > 0.9) ||
  (x < -0.8 && x > -1.3 && z > 0.6 && y > 0.08);
function fontStones(m, rows, seed, o, blocked) {
  const list = rows.map(([x, z, a, b, top, yaw]) => [
    ...fromF(x, z),
    a,
    b,
    top,
    yaw + Math.atan2(-FONT.dir[0], FONT.dir[1]),
  ]);
  const yawFace = Math.atan2(FONT.dir[1], FONT.dir[0]),
    ground = (x, z) => Math.max(groundH(x, z), L.water - 0.12);
  list.forEach(([cx, cz, a, b, top, yaw], i) => {
    const size = Math.max(a, b),
      c = toF(cx, cz);
    const fit = (P, q) => {
      let f = toF(P[q], P[q + 2]);
      const y = P[q + 1];
      if (!blocked(f.x, y, f.z)) return;
      let lo = 0,
        hi = 1;
      for (let k = 0; k < 9; k++) {
        const t = (lo + hi) / 2;
        if (blocked(mix(c.x, f.x, t), y, mix(c.z, f.z, t))) hi = t;
        else lo = t;
      }
      P[q] = mix(cx, P[q], lo);
      P[q + 2] = mix(cz, P[q + 2], lo);
    };
    wornStone(m, makeRng(seed + i * 13), ground, cx, cz, a, b, top, yaw, {
      res: clamp(Math.round(size / (c.z < -0.8 || c.x > 1.5 ? 0.035 : 0.02)), 8, 22),
      near: list,
      fit,
      dry: c.z < 0.3 ? 1 : 0,
      hew: [3, 2, 4, 3][i] || 4,
      face: yawFace,
      ...o,
    });
  });
}
export function buildRocks(parts) {
  const m = parts.get('rock');
  m.wind = m.WN = [0, 0, 0, 0];
  fontStones(m, BANK, 7300, { tone: 0.72, moss: 0.85, fill: 0.45 }, (x, y, z) => inPod(x, z) || wetZone(x, z));
  fontStones(m, FLANK, 8100, { tone: 0.85, fill: 0.4, moss: 0.8, dry: 0, hew: 4 }, clearF);
  m.wind = [0, 0, 0, 0];
  return { rocks: BANK.length + FLANK.length };
}
