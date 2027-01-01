import { L, groundH, pathSD, poolSD, inMain } from '../pinned/layout.js';
import * as LAY from '../pinned/layout.js';
import { clamp, mix, ss, fbm, noise, n3, f3, shade } from './ground-util.js';
import { makeRng } from './kit.js';
import { BOULDERS, wornStone } from './ground-rock.js';
import { Field, oldStone, rect } from './ground-dress.js';
const cv = (m, curv, cav) => {
  m.WN[1] = curv;
  m.WN[3] = cav;
};
const A0 = -78,
  A1 = -27;
function at(a, d) {
  const r = (a * Math.PI) / 180,
    dx = Math.cos(r),
    dz = Math.sin(r);
  let lo = 1.0,
    hi = 4.2;
  for (let i = 0; i < 18; i++) {
    const s = (lo + hi) / 2;
    if (poolSD(-1 + dx * s, -0.3 + dz * s) < d) lo = s;
    else hi = s;
  }
  const s = (lo + hi) / 2;
  return [-1 + dx * s, -0.3 + dz * s];
}
const bump = (a, c, w) => Math.exp(-((a - c) ** 2) / (w * w));
const beach = (a) => clamp(bump(a, -56, 5) + 0.8 * bump(a, -73.5, 2.5) + 0.7 * bump(a, -33, 2), 0, 1);
function bankH(x, z, a, d) {
  const g = groundH(x, z),
    fade = ss(A0, A0 + 4, a) * ss(A1, A1 - 3, a),
    b = beach(a),
    n = fbm(x * 3.5, z * 3.5, 401, 3) - 0.5,
    n2 = noise(x * 13, z * 13, 402) - 0.5;
  const dd = d + n * 0.2 + (fbm(x * 1.2, z * 1.2, 405, 2) - 0.5) * 0.25,
    bb = ss(0.0, 0.9, b + n * 0.8);
  const shelf = L.water - 0.12 + 0.3 * ss(-0.4, 0.4, d + n * 0.12);
  let h =
    mix(
      g + n * 0.16 * ss(-0.3, 0.0, dd) * ss(0.5, 0.25, d) + 0.06 * ss(-0.2, 0.1, dd) * ss(0.45, 0.2, d),
      Math.max(shelf, g - 0.005),
      bb,
    ) +
    n2 * 0.012;
  h = Math.min(h, L.water - 0.02 + 0.8 * Math.max(0, d + 0.1) - 0.2 * Math.max(0, -0.1 - d));
  return mix(g - 0.025, h, fade * ss(-0.6, -0.45, d) * ss(0.62, 0.45, d));
}
function rockPaint(m, rng, o = {}) {
  const tone = (o.tone ?? 1) * rng.range(0.8, 1.2),
    hue = rng.range(-1, 1),
    mk = o.moss ?? rng.range(0.5, 1.2),
    sd = rng() * 30,
    cool = rng() < 0.3;
  const base = cool ? [0.115, 0.118, 0.115] : [0.14 * (1 + 0.14 * hue), 0.125, 0.1 * (1 - 0.16 * hue)];
  return (x, y, z, nx, ny, nz, s) => {
    const tex = f3(x * 4 + sd, y * 4, z * 4, 2) + 0.18 * (n3(x * 16, y * 16 + sd, z * 16) - 0.5),
      t2 = n3(x * 10, y * 30 + sd, z * 10),
      up = ss(0.35, 0.85, ny),
      aw = y - L.water + (tex - 0.5) * 0.06;
    const k = tone * (0.72 + 0.56 * tex) * (0.88 + 0.24 * t2) * (1 - 0.4 * s.cav) * (1 + 0.12 * s.edge + 0.1 * s.chip);
    const moss = clamp(
      1.4 * mk * (up * 0.9 + 0.5 * s.cav * up + 0.25) * ss(0.38, 0.6, tex + 0.06 * mk) * ss(0.0, 0.1, aw),
      0,
      1,
    );
    const lich = 0.25 * ss(0.7, 0.85, n3(x * 14, y * 14 + sd, z * 14)) * up;
    const r = mix(base[0] * k, 0.2, lich),
      g = mix(base[1] * k, 0.2, lich),
      b = mix(base[2] * k, 0.16, lich);
    const gm = moss * 0.35;
    shade(
      m,
      mix(r, 0.05, gm),
      mix(g, 0.072, gm),
      mix(b, 0.02, gm),
      clamp(1 - 0.4 * s.cav - 0.25 * ss(0, -0.6, ny), 0.35, 1),
      0,
      moss,
      mix(0.75, 0, ss(0.02, 0.12, aw)),
      s.rnd,
    );
    cv(m, s.edge * 0.6 - s.cav, s.cav);
  };
}
const hsh = (i, s) => {
  const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
function bedStone(m, v0, cx, cy, cz, rx, rz, ang, seed) {
  const n = m.n - v0,
    size = Math.max(rx, rz),
    lim = Math.min(0.02, size * 0.08),
    D = m.d;
  let bx = 0.22 + 0.2 * (hsh(1, seed) - 0.5),
    bz = -0.1 + 0.2 * (hsh(2, seed) - 0.5),
    by = 1;
  const bl = Math.hypot(bx, by, bz);
  bx /= bl;
  by /= bl;
  bz /= bl;
  const bed = clamp(size * 0.35, 0.08, 0.14),
    K = size > 0.2 ? 6 : 5,
    ca = Math.cos(ang),
    sa = Math.sin(ang),
    ry = Math.max(0.04, size * 0.6);
  const P = [[(hsh(3, seed) - 0.5) * 0.3, 1, (hsh(4, seed) - 0.5) * 0.3, 0.8]];
  for (let k = 0; k < K; k++) {
    const a = ((k + 0.5 * hsh(k + 10, seed)) / K) * 6.283,
      e = 0.25 + 0.35 * hsh(k + 20, seed) * (k % 2 ? 1.8 : 1);
    P.push([Math.cos(a), e, Math.sin(a), 0.9 + 0.2 * hsh(k + 30, seed)]);
  }
  const W = P.map((p) => {
    const x = p[0] / rx,
      z = p[2] / rz,
      y = p[1] / ry,
      l = Math.hypot(x, y, z);
    return [(x * ca - z * sa) / l, y / l, (x * sa + z * ca) / l];
  });
  const wt = new Float32Array(P.length),
    C = P.map(() => [0, 0, 0, 0]);
  const facet = (q) => {
    const dx = D[q] - cx,
      dz = D[q + 2] - cz,
      u = (dx * ca + dz * sa) / rx,
      v = (-dx * sa + dz * ca) / rz,
      y = Math.max(-0.1, (D[q + 1] - cy) / ry);
    let best = -9,
      k0 = 0;
    for (let k = 0; k < P.length; k++) {
      wt[k] = (u * P[k][0] + y * P[k][1] + v * P[k][2]) / P[k][3];
      if (wt[k] > best) {
        best = wt[k];
        k0 = k;
      }
    }
    return k0;
  };
  for (let i = 0; i < n; i++) {
    const q = (v0 + i) * 20,
      c = C[facet(q)];
    if (D[q + 1] < cy - 0.5 * ry) continue;
    c[0] += D[q];
    c[1] += D[q + 1];
    c[2] += D[q + 2];
    c[3]++;
  }
  for (const c of C) if (c[3]) for (let a = 0; a < 3; a++) c[a] /= c[3];
  for (let i = 0; i < n; i++) {
    const q = (v0 + i) * 20,
      k0 = facet(q),
      x = D[q],
      y = D[q + 1],
      z = D[q + 2],
      nx = D[q + 3],
      ny = D[q + 4],
      nz = D[q + 5];
    let sw = 0,
      sh = 0,
      fx = 0,
      fy = 0,
      fz = 0;
    for (let k = 0; k < P.length; k++) {
      const w = 1 - ss(0, 0.07, wt[k0] - wt[k]),
        c = C[k],
        d = W[k];
      if (!w || !c[3]) continue;
      sw += w;
      sh += w * clamp(-0.7 * ((x - c[0]) * d[0] + (y - c[1]) * d[1] + (z - c[2]) * d[2]), -lim, lim);
      fx += w * d[0];
      fy += w * d[1];
      fz += w * d[2];
    }
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    sh = sw ? sh / sw : 0;
    const side = 1 - ss(0.5, 0.85, ny);
    const h =
        ((x - cx) * bx + (y - cy) * by + (z - cz) * bz) / bed + 10 + 0.15 * (n3(x * 4, y * 4 + seed, z * 4) - 0.5),
      bi = Math.floor(h),
      fr = h - bi;
    const seam = (hsh(bi, seed) > 0.3 ? 1 : 0.4) * side * (1 - ss(0.05, 0.3, Math.min(fr, 1 - fr)));
    const tone = mix(1, 0.86 + 0.28 * hsh(bi, seed + 7), 0.3 + 0.7 * side) * (1 - 0.35 * seam),
      warm = (hsh(bi, seed + 3) - 0.5) * side;
    sh = clamp(sh + side * lim * (0.5 - Math.abs(2 * fr - 1)) * 0.8 - seam * lim * 0.6, -lim, lim * 0.8);
    const mx = x + nx * sh,
      mz = z + nz * sh;
    if (!(sh > 0 && y > L.water - 0.05 && poolSD(mx, mz) < -0.19)) {
      D[q] = mx;
      D[q + 1] = y + ny * sh;
      D[q + 2] = mz;
    }
    const lean = 1.8 * ss(0.4, 0.8, nx * fx + ny * fy + nz * fz),
      lip = side * (fr > 0.7 ? (fr - 0.7) * 2.2 : fr < 0.25 ? -(0.25 - fr) * 2 : 0);
    const ax = nx + lean * fx + lip * bx,
      ay = ny + lean * fy + lip * by,
      az = nz + lean * fz + lip * bz,
      al = Math.hypot(ax, ay, az) || 1;
    D[q + 3] = ax / al;
    D[q + 4] = ay / al;
    D[q + 5] = az / al;
    D[q + 8] *= tone * (1 + 0.1 * warm);
    D[q + 9] *= tone;
    D[q + 10] *= tone * (1 - 0.12 * warm);
    D[q + 11] *= 1 - 0.25 * seam;
    D[q + 17] *= mix(0.9, 0.6, side);
  }
}
const angOf = (x, z) => (Math.atan2(z + 0.3, x + 1) * 180) / Math.PI;
function draped(rk) {
  const rng = makeRng(18740 + 6 * 7919),
    a = -66,
    w = 1.0,
    dep = 0.66,
    y = 0.23,
    r = w / 2,
    [x, z] = at(a, 0.3);
  let lo = groundH(x, z);
  for (let k = 0; k < 8; k++) {
    const px = x + Math.cos(k) * r * 0.8,
      pz = z + Math.sin(k) * r * 0.8;
    lo = Math.min(lo, Math.max(groundH(px, pz), bankH(px, pz, angOf(px, pz), poolSD(px, pz))));
  }
  const ang = (a * Math.PI) / 180 + Math.PI / 2 + 0.25,
    o = { moss: 1.0, tone: 1.05 },
    v0 = rk.n;
  oldStone(rk, rng, rect(x, z, w, dep, ang, 0.2), lo - 0.06, y, {
    pitF: 12,
    pitA: 0.012,
    soft: 0.012,
    cell: 0.02,
    vis: Math.min(y - (lo - 0.06), 0.75),
    flare: 1.05,
    rad: Math.min(w, dep) * rng.range(0.2, 0.35),
    round: 0.4,
    rough: 1.6,
    bow: 0.4,
    cuts: 10,
    cutDepth: 1.0,
    tilt: 0.25,
    tiltX: 0.18,
    tiltZ: -0.3,
    beds: 3,
    bedAmp: 0.028,
    paint: rockPaint(rk, rng, o),
  });
  bedStone(rk, v0, x, y - Math.max(0.04, r * 0.6), z, w / 2, dep / 2, ang, 3.1);
}
const STONES = [
  [-2.85, -0.9, 0.31, 0.36, 0.235, 0.15],
  [-2.68, -1.16, 0.16, 0.17, 0.06, 0.5],
  [-2.85, -0.5, 0.16, 0.13, 0.05, 1.3],
  [-3.07, -0.17, 0.26, 0.26, 0.325, 0.15],
  [-3.43, -0.68, 0.27, 0.29, 0.345, -0.2],
  [-3.27, 0.38, 0.24, 0.31, 0.34, 0.1],
  [-3.14, -0.55, 0.17, 0.16, 0.17, 0.5],
  [-2.77, -0.18, 0.17, 0.21, 0.03, 0.2],
  [-2.95, 0.34, 0.21, 0.25, 0.07, -0.2],
  [-3.0, -0.95, 0.19, 0.17, 0.19, 0.1],
  [-2.77, 0.08, 0.12, 0.13, -0.04, 0.6],
  [-3.14, -1.46, 0.17, 0.14, 0.19, 0.3],
  [-3.04, -1.28, 0.15, 0.13, 0.16, -0.3],
  [-2.76, -1.68, 0.18, 0.17, 0.1, 0.2],
  [-2.67, -1.45, 0.14, 0.16, -0.03, 0.2],
  [-2.9, 0.78, 0.19, 0.23, 0.03, 0.1],
  [-3.22, 0.92, 0.2, 0.2, 0.17, 0.4],
  [-3.12, 1.25, 0.17, 0.17, 0.12, 0],
  [-1.86, 2.9, 0.3, 0.26, 0.19, 0.1],
  [-1.5, 3.04, 0.36, 0.25, 0.23, 0.05],
  [-1.58, 2.76, 0.2, 0.15, 0.07, -0.2],
  [-1.22, 3.04, 0.18, 0.16, 0.13, 0.2],
  [-2.58, 2.95, 0.28, 0.27, 0.25, 0.2],
  [-2.33, 2.94, 0.17, 0.16, 0.18, 0.5],
  [-2.7, 3.4, 0.2, 0.17, 0.31, 0.1],
  [-2.3, 2.68, 0.17, 0.13, -0.1, 0.6],
  [-0.9, -3.52, 0.25, 0.21, 0.09, 0.1],
  [-0.47, -3.47, 0.27, 0.22, 0.1, -0.1],
  [-1.22, -3.55, 0.16, 0.16, -0.02, 0.5],
  [1.04, 2.08, 0.2, 0.18, 0.22, -0.6],
  [1.25, 1.9, 0.1, 0.09, 0.17, 0],
  [0.43, -2.56, 0.16, 0.13, -0.12, 0.6],
];
const HEWN = { 124440: 1, 124447: 3, 124461: 2, 124475: 2, 124496: 4, 124489: 3, 124531: 4, 124517: 3 };
function packSoil(list, lip) {
  let x0 = 9,
    z0 = 9,
    x1 = -9,
    z1 = -9;
  for (const [x, z, a, b] of list) {
    const r = Math.max(a, b) + 0.25;
    x0 = Math.min(x0, x - r);
    x1 = Math.max(x1, x + r);
    z0 = Math.min(z0, z - r);
    z1 = Math.max(z1, z + r);
  }
  list = list.map((s) => [...s.slice(0, 6), poolSD(s[0], s[1])]);
  const F = new Field(x0, z0, x1, z1, 0.03),
    c = 0.06,
    nx = Math.ceil((x1 - x0) / c),
    nz = Math.ceil((z1 - z0) / c);
  const fill = (x, z) => {
    let h = -9,
      crowd = 0;
    for (const [cx, cz, a, b] of list)
      if (Math.abs(x - cx) < 0.9 && Math.abs(z - cz) < 0.9)
        crowd += ss(0.35, 0, Math.max(0, Math.hypot(x - cx, z - cz) - (a + b) * 0.4));
    if (crowd === 0) return -9;
    const w = poolSD(x, z),
      slope = mix(2.0, 0.5, ss(0.7, 1.3, crowd));
    for (const [cx, cz, a, b, top, , w0] of list) {
      const r = (a + b) / 2,
        e = Math.max(0, Math.hypot(x - cx, z - cz) - r * 0.72);
      if (e < 0.4) {
        const v = top - 0.08 - r * 0.3 - e * slope - Math.max(0, w0 - w - 0.04) * 0.4;
        h = Math.max(h, v);
      }
    }
    return (
      h -
      (lip ? Math.max(0, h - 0.1) + 0.3 * ss(0.24, 0.1, w) : 0.28 * ss(0.36, 0.17, w)) -
      0.2 * ss(0.85, 0.45, crowd) +
      (fbm(x * 7, z * 7, 850, 2) - 0.5) * 0.06
    );
  };
  return { F, fill, x0, z0, nx, nz, c };
}
function emitPack(soil, K, ground, hard) {
  const { F, fill, x0, z0, nx, nz, c } = K,
    W = nx + 1,
    Y = new Float32Array(W * (nz + 1)),
    ids = new Int32Array(W * (nz + 1)).fill(-1),
    vis = new Uint8Array(W * (nz + 1)),
    v0 = soil.n,
    i0 = soil.ni;
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = x0 + i * c,
        z = z0 + j * c,
        k = j * W + i,
        g = ground(x, z),
        edge = Math.min(i, j, nx - i, nz - j);
      let y = edge && hard.at(x, z) < -8 ? fill(x, z) : -9;
      vis[k] = y > g - 0.01 ? 1 : 0;
      Y[k] = Math.max(y, g - 0.03);
    }
  const vert = (k) => {
    if (ids[k] >= 0) return ids[k];
    const x = x0 + (k % W) * c,
      z = z0 + Math.floor(k / W) * c,
      y = Y[k];
    const near = ss(0, 0.15, F.max(x, z, 0.06) - y),
      n = fbm(x * 9, z * 9, 851, 2),
      wet = ss(0.3, 0.05, y - L.water),
      kk = (0.75 + 0.5 * n) * (1 - 0.25 * wet),
      moss = 0.7 * ss(0.5, 0.65, fbm(x * 4, z * 4, 852, 2));
    shade(
      soil,
      mix(0.048 * kk, 0.033, moss * 0.5),
      mix(0.036 * kk, 0.05, moss * 0.5),
      mix(0.026 * kk, 0.017, moss * 0.5),
      0.92 - 0.37 * near,
      0,
      moss,
      0.5 * ss(0.14, 0.03, y - L.water),
      0.5,
    );
    cv(soil, -near * 0.6, near * 0.7);
    return (ids[k] = soil.v(x, y, z, 0, 1, 0, x, z));
  };
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * W + i;
      if (!(vis[k] | vis[k + 1] | vis[k + W] | vis[k + W + 1])) continue;
      const x = x0 + (i + 0.5) * c,
        z = z0 + (j + 0.5) * c;
      if (F.min(x, z, 0.05) > Y[k] + 0.03) continue;
      soil.quad(vert(k), vert(k + W), vert(k + W + 1), vert(k + 1));
    }
  soil.smooth(v0, i0);
}
const SITES = [
  ['perch', 0.8, 3.15, 0.5, -9],
  ['contact', 2.95, -3.6, 0.9, -9],
  ['fall', -1.55, -0.7, 0.9, -9],
  ['drip', 0.55, -3.45, 0.7, 0.25],
].map((q) => {
  const s = LAY.SITES?.find((t) => t.id === q[0]);
  return s ? [s.id, s.center[0], s.center[2], s.radius, q[4] < 0 ? -9 : s.center[1] - s.radius] : q;
});
const clearOfSites = (x, z, y, r) =>
  SITES.every((s) => y < s[4] - 0.1 || Math.hypot(x - s[1], z - s[2]) >= s[3] + r) &&
  !(LAY.sightlineDist?.(x, y, z) < r);
const NE = [
  [-73.5, 0.15, 0.2, 0.15, 0.03],
  [-58, 0.16, 0.24, 0.19, 0.09],
  [-55.3, 0.1, 0.18, 0.13, -0.04],
  [-52.5, 0.19, 0.26, 0.18, 0.07],
  [-49, 0.3, 0.2, 0.15, 0.1],
  [-48.3, 0.14, 0.2, 0.15, 0.0],
  [-41, 0.24, 0.4, 0.29, 0.16, 0.35],
  [-44, 0.08, 0.15, 0.12, -0.08],
  [-35.8, 0.15, 0.14, 0.12, -0.08],
  [-33.5, 0.19, 0.25, 0.22, 0.02, 0, 0.1],
];
const SE = [
  [34.5, 0.25, 0.33, 0.27, 0.1, 0.5],
  [39.5, 0.2, 0.16, 0.13, -0.04],
  [41.5, 0.14, 0.13, 0.11, -0.1],
  [43, 0.23, 0.17, 0.13, 0.02],
  [45.5, 0.18, 0.14, 0.12, -0.06],
  [47, 0.25, 0.14, 0.11, 0.03],
  [47.8, 0.15, 0.13, 0.11, -0.09],
  [50.5, 0.22, 0.22, 0.16, 0.08],
  [51, 0.08, 0.15, 0.12, -0.06],
  [55.5, 0.2, 0.4, 0.27, 0.21, 1.1, -0.25],
  [53.5, -0.01, 0.16, 0.13, -0.07],
  [57.5, 0.06, 0.13, 0.11, 0.0],
  [60, 0.22, 0.18, 0.14, 0.08],
  [62.5, 0.22, 0.15, 0.12, -0.02],
  [64.5, 0.17, 0.15, 0.12, -0.09],
  [66.5, 0.24, 0.16, 0.12, 0.02],
  [68, 0.16, 0.14, 0.12, -0.08],
  [74.5, 0.15, 0.44, 0.29, 0.23, 1.05, 0.3],
  [70.5, 0.1, 0.18, 0.15, 0.0],
  [71.5, 0.27, 0.15, 0.12, 0.11],
  [73.5, -0.02, 0.15, 0.12, -0.1],
  [79.5, 0.18, 0.19, 0.16, 0.05],
  [82.5, 0.2, 0.15, 0.12, -0.05],
  [84.5, 0.15, 0.13, 0.12, -0.1],
  [89, 0.2, 0.35, 0.25, 0.17, 1.0, -0.2],
  [86.5, 0.25, 0.15, 0.12, 0.09],
  [86.8, 0.06, 0.16, 0.13, -0.05],
  [91.5, 0.1, 0.14, 0.12, -0.06],
];
const SW = [
  [121.5, 0.21, 0.3, 0.22, 0.11],
  [126.5, 0.19, 0.2, 0.17, 0.04],
  [130, 0.15, 0.13, 0.12, -0.07],
  [134.5, 0.21, 0.33, 0.22, 0.12],
  [137.5, 0.1, 0.14, 0.12, -0.06],
  [140.5, 0.2, 0.2, 0.17, 0.05],
  [109.5, 0.2, 0.2, 0.17, 0.08],
  [147, 0.2, 0.18, 0.15, 0.03],
  [265, 0.2, 0.2, 0.17, 0.04],
];
const outN = (x, z) => {
  const a = poolSD(x + 0.15, z) - poolSD(x - 0.15, z),
    b = poolSD(x, z + 0.15) - poolSD(x, z - 0.15),
    l = Math.hypot(a, b) || 1;
  return [a / l, b / l];
};
const lay = (R, k) =>
  R.map(([a, d, w, e, top, sink = 0.8, turn], i) => {
    const [x, z] = at(a, d),
      n = outN(x, z);
    return [
      x,
      z,
      w,
      e,
      top,
      Math.atan2(n[1], n[0]) + 1.5708 + (turn ?? 0.4 * Math.sin(i * 2.4 + k)),
      k * 1000 + i * 17,
      [...n, Math.max(0, top - groundH(x + n[0] * e * 0.8, z + n[1] * e * 0.8)) * sink],
    ];
  });
function mossStrip(soil, hard) {
  const D = soil.d;
  for (let q = 0; q < soil.n * 20; q += 20) {
    const x = D[q],
      y = D[q + 1],
      z = D[q + 2];
    if (x < -0.4 || x > 2.2 || z < -3.8 || z > 3.6 || y < -0.05) continue;
    const w = poolSD(x, z),
      p = pathSD(x, z);
    if (w < 0.22 || w > 1.1 || p < 0 || p > 1.1 || hard.at(x, z) > -8) continue;
    const a = 0.9 * ss(0.38, 0.58, fbm(x * 3, z * 3, 860, 3)) * ss(1.1, 0.7, w) * ss(1.1, 0.7, p) * ss(0, 0.08, p);
    if (a <= D[q + 17]) continue;
    const t = (a - D[q + 17]) * 0.45,
      v = 0.8 + 0.5 * noise(x * 6.5, z * 6.5, 102);
    D[q + 8] = mix(D[q + 8], 0.036 * v, t);
    D[q + 9] = mix(D[q + 9], 0.066 * v, t);
    D[q + 10] = mix(D[q + 10], 0.018, t);
    D[q + 17] = a;
    D[q + 18] *= 1 - 0.4 * a;
  }
}
export function buildShore(parts, rng) {
  const soil = parts.get('soil'),
    rk = parts.get('rock');
  rk.wind = rk.WN = [0, 0, 0, 0];
  soil.wind = soil.WN = [0, 0, 0, 0];
  const hard = new Field(0.4, -3.2, 2.4, 2.6, 0.02).add(parts.get('stone'));
  hard.add(parts.get('pave'));
  draped(rk);
  const fixed = (a, b, seed) => STONES.slice(a, b).map((s, i) => [...s, seed + i * 7]),
    sw = lay(SW, 7);
  const ne = lay(NE, 3),
    groups = [
      fixed(0, 15, 124440),
      [...fixed(15, 18, 174324), sw[7], ...sw.slice(0, 6)],
      [...fixed(18, 26, 177807), sw[6]],
      [...fixed(26, 29, 192148), sw[8], ne[0]],
      [...fixed(31, 32, 6100), ...ne.slice(1)],
      [...fixed(29, 31, 124440 + 29 * 31), ...lay(SE, 5)],
    ];
  let count = 1;
  for (const [g, G] of groups.entries()) {
    const close = g === 0,
      list = [];
    for (let [x, z, a, b, top, yaw, seed, dip] of G) {
      top = seed > 100000 ? Math.max(top + 0.01, groundH(x, z) + 0.04) : top;
      const [nx, nz] = outN(x, z);
      for (let k = 0; k < 6 && hard.max(x, z, b * 0.7) > -8; k++) {
        let ex = -nx * 0.2,
          ez = -nz * 0.2;
        for (let q = 0; q < 8; q++) {
          const u = Math.cos(q * 0.7854),
            v = Math.sin(q * 0.7854);
          if (hard.at(x + u * b * 0.7, z + v * b * 0.7) > -8) {
            ex -= u;
            ez -= v;
          }
        }
        const l = Math.hypot(ex, ez) || 1;
        x += (ex / l) * 0.025;
        z += (ez / l) * 0.025;
      }
      if (clearOfSites(x, z, top, Math.min(a, b) * 0.9)) {
        list.push([x, z, a, b, top, yaw, seed, dip]);
        count++;
      }
    }
    if (!list.length) continue;
    const i0 = rk.ni,
      K = packSoil(list, g > 0),
      under = (x, z) => Math.max(groundH(x, z), K.fill(x, z) - 0.02),
      squat = (x, z) => Math.max(under(x, z), L.water - 0.06);
    for (const [x, z, a, b, top, yaw, seed, dip] of list) {
      const r = Math.max(a, b),
        seen = close || g > 3,
        hew = seen
          ? (HEWN[seed] ??
            (g === 5 && dip ? (r > 0.42 ? 2 : r > 0.34 ? 1 : r > 0.18 && r < 0.3 ? 3 : 5) : close ? 5 : 0))
          : 0;
      const [nx, nz] = hew ? outN(x, z) : [0, 0];
      wornStone(rk, makeRng(seed), dip ? squat : under, x, z, a, b, top, yaw, {
        res:
          g === 4
            ? clamp(Math.round(r / 0.022), 5, 15)
            : clamp(
                Math.round(r / (hew && hew < 5 && close ? 0.012 : close ? 0.016 : seen ? 0.018 : 0.03)),
                seen ? 7 : 5,
                close ? 28 : seen ? 24 : 10,
              ),
        near: list,
        tone: close ? 0.56 : 0.66,
        dip,
        hew,
        level: seed === 3153,
        face: g === 5 ? Math.atan2(-1 - z, 2.8 - x) : close ? Math.atan2(1.75 - z, -0.2 - x) : Math.atan2(-nz, -nx),
      });
    }
    K.F.add(rk, i0, rk.ni);
    emitPack(soil, K, groundH, hard);
  }
  for (const [x, z, r] of BOULDERS) {
    if (!inMain(x, z, r) || pathSD(x, z) < r) continue;
    const g = groundH(x, z);
    if (!clearOfSites(x, z, g + 0.2, r)) continue;
    count++;
    wornStone(rk, rng, groundH, x, z, r * 1.2, r * 0.9, g + r * 0.6, rng() * 6.28, {
      dry: 1,
      tone: 0.72,
      res: 16,
      fill: 0.4,
    });
  }
  mossStrip(soil, hard);
  rk.wind = [0, 0, 0, 0];
  soil.wind = [0, 0, 0, 0];
  return count;
}
