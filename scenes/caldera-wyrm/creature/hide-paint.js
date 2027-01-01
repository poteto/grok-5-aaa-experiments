import { clamp, ss, lerp } from './m.js';
import { n3, G, rng, measure } from './hide-sculpt.js';

const fbm = (x, y, z) =>
  (n3(x, y, z) - 0.5) * 1.1 +
  (n3(x * 2.1 + 5, y * 2.1, z * 2.1) - 0.5) * 0.6 +
  (n3(x * 4.3, y * 4.3 + 9, z * 4.3) - 0.5) * 0.3;
const TAU = Math.PI * 2;

export function repaint(H, V, D, ns, n0) {
  const n = H.count,
    P = H.pos,
    S = 40,
    R = rng(7717);
  const M = measure(H, n0);
  const mantle = new Float32Array(n),
    arm = new Float32Array(n),
    belly = new Float32Array(n),
    girth = new Float32Array(n),
    flex = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const f = i * S,
      x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      ax = Math.abs(x),
      ny = V[f + 5];
    const limb = i < n0 ? M.limb[i] : 1,
      head = V[f + 21],
      jaw = V[f + 39];
    const { v, wd, hh } = M.at(x, y, z);
    const broad = fbm(x * 0.35 + 3, y * 0.35, z * 0.3),
      mid = fbm(x * 1.4, y * 1.4 + 8, z * 1.1),
      side = x < 0 ? 0.13 : 0;
    const t0 = V[f + 9];
    let t,
      band,
      g = 1;
    const th = lerp(Math.acos(clamp(v, -1, 1)) / Math.PI, Math.acos(clamp(V[f + 24], -1, 1)) / Math.PI, 0.5);
    const hind = ss(0.0, 3.0, z);
    let tt = lerp(clamp(1.2 - 2.3 * th, -1.2, 1.2), t0 + 0.1, 0.3) + 0.05 + 0.45 * hind * ss(1.1, 0.7, th);
    const zz = z + 8,
      ph = zz * 0.5 + Math.max(0, z - 3) ** 2 * 0.018 + 1.1 * n3(z * 0.3, 1.7, 4.2) - th * 0.7 + 0.25 * mid + side;
    const id = Math.floor(ph),
      fr = ph - id,
      wdt = 0.2 + 0.14 * n3(id * 3.1, 0.5, 2.5) + 0.06 * hind;
    const reach = 0.55 + 0.15 * n3(id * 1.9, 5.5, 1.5) + 0.35 * ss(1, 6, z);
    let tb = (wdt * (1 - lerp(0.75, 0.4, ss(2, 7, z)) * ss(0.1, reach, th)) - Math.abs(fr - 0.5)) * 8 + 0.8 * mid;
    tb = Math.min(tb, (reach - th) * 8);
    tb -= 1.0 * ss(0.12, 0.5, fbm(x * 2.2 + 40, y * 2.2, z * 2.2));
    tb = Math.max(tb, (0.12 + 0.1 * hind + 0.06 * mid - th) * 10);
    const spot = (n3(x * 3.2 + 70, y * 3.2, z * 2.6) - 0.74) * 10 - 4 * (1 - ss(0.25, 0.35, th) * ss(0.7, 0.6, th));
    tb = Math.max(tb, spot * 0.8 - 0.6 + 0.5 * hind);
    if (head > 0.01) {
      const dy = y - 1.22;
      let ht = clamp(0.5 + dy * 0.7 + 0.2 * ny + 0.15 * ss(-8.8, -10, z), 0.2, 0.8);
      ht = lerp(ht, 0.3 - 0.35 * ss(0.2, 0.9, -ny), jaw);
      tt = lerp(tt, ht, head);
      const line = 1.2 + 0.12 * (z + 8.35) * (z > -8.35 ? 1 : 0.6);
      const mask =
        (0.09 + 0.06 * ss(-8.4, -7.6, z) + 0.1 * mid - Math.abs(y - line)) * 8 -
        0.6 -
        3 * ss(-9.3, -9.9, z) -
        4 * ss(0.45, 0.3, ax);
      const mot = (fbm(ax * 4 + 17, y * 5, z * 3.5) - 0.15 + 0.15 * clamp(dy * 2, -1, 1) - 0.2 * jaw) * 3;
      tb = lerp(tb, Math.max(mask, mot), head);
    }
    let lt = 0.4,
      lb = -1;
    const isArm = i < n0 ? M.arm[i] > 0.5 : true;
    if (limb > 0.01) {
      const along = isArm ? ax : -y,
        outw = V[f + 4] * (x < 0 ? -1 : 1);
      const lp = along * 1.1 + 0.6 * n3(x, y, z) + 0.2 * mid;
      if (isArm) {
        lt = 0.3 + 0.2 * ny;
        lb = (Math.sin(lp * TAU) - 0.7) * 2 + mid - 0.4 - 3 * (1 - ss(2.5, 3.5, along));
      } else {
        lt = lerp(0.0, 0.6, ss(-0.3, 0.7, outw + 0.3 * V[f + 6])) + 0.1;
        lb = (Math.sin(lp * TAU) - 0.1) * 2.5 + mid - 1.5 * (1 - ss(-0.2, 0.6, outw));
      }
    }
    band = lerp(tb, lb, limb);
    t =
      lerp(tt, lt, limb) +
      (0.12 * broad + 0.12 * mid) * (isArm ? 0.5 : 1) +
      0.2 * clamp(band * 0.5, -0.5, 1) * (1 - head) * ss(-1.1, -0.5, lerp(tt, lt, limb));
    const nk = ss(-8.3, -7.2, z) * ss(-1.0, -3.0, z);
    let mt = nk * G(th, 0.55, 0.22) + 0.7 * G(z, 0.5, 2.5) * G(th, 0.6, 0.16) + 0.6 * G(z, 5, 2.5) * G(th, 0.58, 0.16);
    mt += head * 0.6 * G(z, -8.0, 0.7) * G(y, 0.7, 0.35);
    mantle[i] = clamp(mt * (0.85 + 0.5 * broad + 0.3 * mid)) * (1 - limb);
    if (isArm && limb > 0.01) mantle[i] = -limb;
    g = lerp(1, V[f + 8], 0.4 * (1 - limb)) * (1 + 0.1 * broad + 0.08 * mid);
    V[f + 8] = g;
    V[f + 9] = t;
    V[f + 10] = clamp(0.5 + 0.3 * band);
    const joint = V[f + 22],
      soft = V[f + 3];
    flex[i] = clamp(Math.max(joint, ss(0.45, 0.8, soft)));
    arm[i] =
      clamp(
        lerp(ss(0.5 + 0.15 * hind, 0.25 + 0.12 * hind, th) * ss(-7.6, -6.8, z), isArm ? 0.5 : ss(0.2, 0.6, lt), limb),
      ) *
      (1 - head) *
      (1 - 0.5 * flex[i]);
    belly[i] =
      ss(0.76 + 0.08 * hind, 0.88 + 0.06 * hind, th + 0.06 * mid) * (1 - limb) * ss(-8.6, -7.8, z) * ss(15, 13.5, z);
    girth[i] = clamp(Math.min(wd, hh) / 1.5, 0.12, 1.2);
    V[f + 18] = arm[i];
    V[f + 19] = belly[i];
    V[f + 17] = girth[i];
  }
  const C = 0.25,
    invC = 1 / C;
  let gcap = 1;
  while (gcap < n * 2) gcap <<= 1;
  const gmask = gcap - 1,
    gKey = new Int32Array(gcap).fill(-1),
    gHead = new Int32Array(gcap).fill(-1),
    gCnt = new Int32Array(gcap),
    gNext = new Int32Array(n).fill(-1);
  const gSlot = (key) => {
    let h = (Math.imul(key, 0x27d4eb2d) ^ (key >>> 15)) & gmask;
    for (;;) {
      const k = gKey[h];
      if (k === key || k < 0) return h;
      h = (h + 1) & gmask;
    }
  };
  const key = (a, b, c) => (a + 128) * 65536 + (b + 128) * 256 + (c + 128);
  for (let i = 0; i < n; i++) {
    const k = key(Math.floor(P[i * 3] * invC), Math.floor(P[i * 3 + 1] * invC), Math.floor(P[i * 3 + 2] * invC));
    const h = gSlot(k);
    if (gKey[h] < 0) gKey[h] = k;
    if (gCnt[h] < 12 || (i & 3) === 0) {
      gNext[i] = gHead[h];
      gHead[h] = i;
      gCnt[h]++;
    }
  }
  const near = (x, y, z) => {
    const a = Math.floor(x * invC),
      b = Math.floor(y * invC),
      c = Math.floor(z * invC);
    let best = -1,
      bd = 1e9;
    for (let r = 0; r <= 1 && best < 0; r++)
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++)
          for (let k = -r; k <= r; k++) {
            const kk = key(a + i, b + j, c + k),
              h = gSlot(kk);
            if (gKey[h] !== kk) continue;
            for (let q = gHead[h]; q >= 0; q = gNext[q]) {
              const dx = P[q * 3] - x,
                dy = P[q * 3 + 1] - y,
                dz = P[q * 3 + 2] - z,
                d = dx * dx + dy * dy + dz * dz;
              if (d < bd || (d === bd && q < best)) {
                bd = d;
                best = q;
              }
            }
          }
    return best;
  };
  for (let s = 0; s < ns; s++) {
    const q = s * 20,
      i = near(D[q], D[q + 1], D[q + 2]);
    if (i < 0) continue;
    const f = i * S;
    D[q + 16] = V[f + 10];
    D[q + 17] = V[f + 9];
    const sh = D[q + 12],
      a = arm[i],
      fl = flex[i],
      r1 = R(),
      r2 = R();
    if (sh < 1.5) {
      const body = 1 - V[f + 21],
        small = D[q + 3] < 0.035 && D[q + 1] > -4.2;
      if (body > 0.7 && small) {
        if (r1 < 0.2) {
          D[q + 12] = 3;
          D[q + 3] = D[q + 7] = 0.001;
          D[q + 11] = 0;
          continue;
        }
        D[q + 3] *= 1.12;
        D[q + 7] *= 1.12;
        D[q + 11] *= 1.12;
      }
      const k = clamp(lerp(sh, 0.3 + 0.6 * a - 0.3 * fl, 0.6) + (r2 - 0.5) * 0.2);
      D[q + 12] = k;
      D[q + 19] = clamp(k * (0.3 + 0.7 * a) * (0.6 + 0.8 * r2), 0, 1.2);
      D[q + 11] *= lerp(1.1, 1.15, a) * lerp(1, 0.95, fl);
      D[q + 15] = lerp(0.46, 0.4, a) + 0.06 * fl + (r2 - 0.5) * 0.12;
    } else if (sh === 2) {
      D[q + 15] = 0.48 + (r2 - 0.5) * 0.1;
      D[q + 11] *= 1.4;
    } else if (sh === 3) {
      D[q + 15] = 0.36 + 0.1 * r2;
      D[q + 11] *= 1.2;
    }
  }
  const add = [],
    occ = new Map(),
    OC = 0.3;
  const free = (x, y, z, r) => {
    const a = Math.floor(x / OC),
      b = Math.floor(y / OC),
      c = Math.floor(z / OC);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const L = occ.get(key(a + i, b + j, c + k));
          if (L)
            for (const o of L) if ((o[0] - x) ** 2 + (o[1] - y) ** 2 + (o[2] - z) ** 2 < (o[3] + r) ** 2) return false;
        }
    return true;
  };
  const put = (x, y, z, r) => {
    const k = key(Math.floor(x / OC), Math.floor(y / OC), Math.floor(z / OC));
    let L = occ.get(k);
    if (!L) occ.set(k, (L = []));
    L.push([x, y, z, r]);
  };
  for (let s = 0; s < ns; s++) {
    const q = s * 20;
    if (D[q + 12] === 3) put(D[q], D[q + 1], D[q + 2], D[q + 3] * 0.9);
  }
  for (let it = 0; it < 90000; it++) {
    const i = (R() * n0) | 0,
      f = i * S;
    if (H.ch[i * 13 + 2] > 0.1 || V[f + 21] > 0.2) continue;
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      c = M.cls[i];
    if (c === 5 || c === 8) continue;
    const cl = n3(x * 1.2 + 30, y * 1.2, z * 0.9);
    const dens = arm[i] * (0.9 + 0.5 * ss(0, 3, z)) + 0.25 * (1 - belly[i]) * (1 - flex[i]);
    if (dens * (0.5 + 1.2 * cl) < 0.3 + 0.4 * R()) continue;
    const limb = M.limb[i] > 0.5,
      sz = limb ? 0.75 : 0.5 + 0.6 * girth[i];
    const L = (0.08 + 0.12 * arm[i]) * sz * (0.7 + 0.6 * R()),
      W = L * (0.6 + 0.2 * R());
    if (!free(x, y, z, L * (0.8 + 0.4 * R()))) continue;
    put(x, y, z, L);
    const nx = V[f + 4],
      ny = V[f + 5],
      nz = V[f + 6];
    let tx = V[f + 12],
      ty = V[f + 13],
      tz = V[f + 14];
    const d = tx * nx + ty * ny + tz * nz;
    tx -= nx * d;
    ty -= ny * d;
    tz -= nz * d;
    const l = Math.hypot(tx, ty, tz);
    if (l < 1e-3) continue;
    add.push(
      x,
      y,
      z,
      L,
      tx / l,
      ty / l,
      tz / l,
      W,
      nx,
      ny,
      nz,
      Math.min(0.045, W * 0.32 * (0.8 + 0.4 * R())),
      3,
      R(),
      (R() - 0.3) * 1.2,
      0.34 + 0.12 * R(),
      V[f + 10],
      V[f + 9],
      1,
      0.6 + 0.6 * R(),
    );
  }
  const D2 = new Float32Array(ns * 20 + add.length);
  D2.set(D.subarray(0, ns * 20));
  D2.set(add, ns * 20);
  return { D: D2, ns: D2.length / 20, mantle, arm, M };
}

export function keratinTex() {
  const N = 512,
    C = 16,
    R = rng(4242),
    pts = new Float32Array(C * C * 3);
  for (let i = 0; i < pts.length; i++) pts[i] = R();
  const H = new Float32Array(N * N),
    I = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const gx = (x / N) * C,
        gy = (y / N) * C,
        cx = gx | 0,
        cy = gy | 0;
      let d1 = 9,
        d2 = 9,
        id = 0;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const k = (((cy + j + C) % C) * C + ((cx + i + C) % C)) * 3,
            dx = cx + i + 0.15 + 0.7 * pts[k] - gx,
            dy = cy + j + 0.15 + 0.7 * pts[k + 1] - gy,
            d = Math.sqrt(dx * dx + dy * dy);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            id = pts[k + 2];
          } else if (d < d2) d2 = d;
        }
      const e = clamp((d2 - d1) * 2.2);
      H[y * N + x] = Math.sqrt(e) * (0.6 + 0.4 * id);
      I[y * N + x] = id;
    }
  const o = new Uint8Array(N * N * 4),
    at = (x, y) => H[((y + N) % N) * N + ((x + N) % N)],
    b = (v) => Math.round(clamp(v) * 255);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const q = (y * N + x) * 4;
      o[q] = b(0.5 - 2.5 * (at(x + 1, y) - at(x - 1, y)));
      o[q + 1] = b(0.5 - 2.5 * (at(x, y + 1) - at(x, y - 1)));
      o[q + 2] = b(H[y * N + x]);
      o[q + 3] = b(I[y * N + x]);
    }
  return o;
}
