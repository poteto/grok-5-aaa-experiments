import { rng } from './kit.js';
export const PS = 13;

const h2 = (x, y, s) => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function vn(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  return (
    (h2(i, j, s) * (1 - a) + h2(i + 1, j, s) * a) * (1 - b) + (h2(i, j + 1, s) * (1 - a) + h2(i + 1, j + 1, s) * a) * b
  );
}
export const fbm = (x, y, s = 0) =>
  vn(x, y, s) * 0.55 + vn(x * 2.1 + 7, y * 2.1, s + 1) * 0.3 + vn(x * 4.3, y * 4.3 + 3, s + 2) * 0.15;
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mixf = (a, b, t) => a + (b - a) * t;

class Soup {
  constructor() {
    this.v = new Float32Array(PS * 200000);
    this.i = new Uint32Array(900000);
    this.nv = 0;
    this.ni = 0;
  }
  vert(x, y, z, n, c, sw, ao, ox = 0, oz = 0) {
    if ((this.nv + 1) * PS > this.v.length) {
      const a = new Float32Array(this.v.length * 2);
      a.set(this.v);
      this.v = a;
    }
    const o = this.nv * PS,
      V = this.v;
    V[o] = x;
    V[o + 1] = y;
    V[o + 2] = z;
    V[o + 3] = n[0];
    V[o + 4] = n[1];
    V[o + 5] = n[2];
    V[o + 6] = c[0];
    V[o + 7] = c[1];
    V[o + 8] = c[2];
    V[o + 9] = sw;
    V[o + 10] = ao;
    V[o + 11] = ox;
    V[o + 12] = oz;
    return this.nv++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.i.length) {
      const q = new Uint32Array(this.i.length * 2);
      q.set(this.i);
      this.i = q;
    }
    this.i[this.ni++] = a;
    this.i[this.ni++] = b;
    this.i[this.ni++] = c;
  }
  done() {
    return { v: this.v.slice(0, this.nv * PS), i: this.i.slice(0, this.ni) };
  }
}

const GREEN = [0.06, 0.09, 0.03],
  FRESH = [0.085, 0.125, 0.035],
  OLIVE = [0.12, 0.12, 0.045],
  STRAW = [0.21, 0.175, 0.09],
  RUST = [0.15, 0.1, 0.05];
const CROW = [0.035, 0.052, 0.016],
  JUNI = [0.04, 0.065, 0.026],
  HEATH = [0.07, 0.062, 0.026],
  REED = [0.085, 0.12, 0.04],
  PLUME = [0.13, 0.1, 0.07],
  TIP = [0.1, 0.13, 0.035];

function blade(S, x, y, z, L, w, dir, bend, c0, c1, sw = 1, seg = 2, ao0 = 0.35) {
  const dx = Math.cos(dir),
    dz = Math.sin(dir),
    px = -dz * w,
    pz = dx * w;
  const n = [dx * 0.5, 0.85, dz * 0.5];
  let prev = -1;
  for (let k = 0; k <= seg; k++) {
    const t = k / seg,
      o = bend * L * t * t,
      X = x + dx * o,
      Y = y + L * (t - 0.3 * bend * t * t),
      Z = z + dz * o,
      c = mix(c0, c1, t),
      ao = ao0 + (1 - ao0) * Math.min(1, t * 1.3);
    if (k === seg) {
      const a = S.vert(X, Y, Z, n, c, sw * t, ao);
      S.tri(prev, prev + 1, a);
      break;
    }
    const f = 1 - t * 0.4,
      a = S.vert(X, Y, Z, n, c, sw * t * t, ao, -px * f, -pz * f);
    S.vert(X, Y, Z, n, c, sw * t * t, ao, px * f, pz * f);
    if (prev >= 0) {
      S.tri(prev, prev + 1, a + 1);
      S.tri(prev, a + 1, a);
    }
    prev = a;
  }
}

function tussock(S, R, x, y, z, h, r, dry, n, wind) {
  const k = R.r(0.8, 1.2),
    lean = wind + R.j(0.8);
  const base = sc(mix(GREEN, OLIVE, dry), k * 0.8);
  for (let i = 0; i < n; i++) {
    const a = R() * 6.283,
      d = Math.sqrt(R()) * r,
      L = h * R.r(0.55, 1.15) * (1 - (0.4 * d) / r);
    const dir = R() < 0.55 ? lean + R.j(0.9) : a;
    const dd = Math.min(1, Math.max(0, dry + R.j(0.35)));
    const tip = sc(dd < 0.5 ? mix(FRESH, OLIVE, dd * 2) : mix(OLIVE, STRAW, dd * 2 - 1), k * R.r(0.8, 1.25));
    blade(
      S,
      x + Math.cos(a) * d,
      y - 0.04,
      z + Math.sin(a) * d,
      L,
      R.r(0.01, 0.016),
      dir,
      R.r(0.2, 0.7),
      base,
      tip,
      1,
      L > 0.35 ? 3 : 2,
    );
  }
  const ns = Math.floor(n * 0.05 * (0.2 + dry));
  for (let i = 0; i < ns; i++) {
    const a = R() * 6.283,
      d = R() * r * 0.7;
    blade(
      S,
      x + Math.cos(a) * d,
      y,
      z + Math.sin(a) * d,
      h * R.r(1.2, 1.6),
      0.012,
      lean + R.j(0.6),
      R.r(0.15, 0.4),
      base,
      sc(STRAW, R.r(0.8, 1.2)),
      1.2,
      3,
    );
  }
}

function sprig(S, R, c, n, s, col, ao, sw) {
  let tx = -n[2],
    tz = n[0];
  const l = Math.hypot(tx, tz);
  if (l < 1e-3) {
    tx = 1;
    tz = 0;
  } else {
    tx /= l;
    tz /= l;
  }
  const bx = n[1] * tz,
    by = n[2] * tx - n[0] * tz,
    bz = -n[1] * tx;
  const m = 5,
    a0 = R() * 6.283,
    mid = S.vert(c[0] - n[0] * s * 0.3, c[1] - n[1] * s * 0.3, c[2] - n[2] * s * 0.3, n, sc(col, 0.7), sw, ao * 0.8);
  for (let i = 0; i < m; i++) {
    const a = a0 + (i / m) * 6.283 + R.j(0.3),
      L = s * R.r(0.7, 1.3),
      lift = s * R.r(0.1, 0.6);
    const P = (q, e, u) => {
      const ca = Math.cos(q) * e,
        sa = Math.sin(q) * e;
      return [c[0] + tx * ca + bx * sa + n[0] * u, c[1] + by * sa + n[1] * u, c[2] + tz * ca + bz * sa + n[2] * u];
    };
    const p1 = P(a - 0.45, L * 0.55, lift * 0.5),
      p2 = P(a, L, lift),
      p3 = P(a + 0.45, L * 0.55, lift * 0.5);
    const nn = [
      n[0] + ((p2[0] - c[0]) / s) * 0.5,
      n[1] + ((p2[1] - c[1]) / s) * 0.5 + 0.2,
      n[2] + ((p2[2] - c[2]) / s) * 0.5,
    ];
    const cc = sc(col, R.r(0.85, 1.2));
    const i1 = S.vert(p1[0], p1[1], p1[2], nn, cc, sw, ao),
      i2 = S.vert(p2[0], p2[1], p2[2], nn, sc(cc, 1.25), sw, ao),
      i3 = S.vert(p3[0], p3[1], p3[2], nn, cc, sw, ao);
    S.tri(mid, i1, i2);
    S.tri(mid, i2, i3);
  }
}

function core(S, x, y, z, r, h, col) {
  const n = 8,
    m = 3,
    b = S.nv;
  for (let j = 0; j <= m; j++)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283,
        e = -0.2 + (j / m) * 1.77,
        c = Math.cos(e),
        s = Math.sin(e),
        N = [Math.cos(a) * c, s, Math.sin(a) * c];
      S.vert(x + N[0] * r, y + s * h, z + N[2] * r, N, col, 0, 0.3 + 0.3 * Math.max(0, s));
    }
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const p = b + j * n + i,
        q = b + j * n + ((i + 1) % n);
      S.tri(p, q, q + n);
      S.tri(p, q + n, p + n);
    }
}

function reed(S, R, x, y, z, h, wind, dry) {
  const dir = wind + R.j(0.7),
    bend = R.r(0.05, 0.25),
    dx = Math.cos(dir),
    dz = Math.sin(dir);
  const col = sc(mix(REED, STRAW, dry), R.r(0.8, 1.2)),
    base = sc(mix(REED, RUST, 0.3), 0.8);
  const at = (t) => [x + dx * bend * h * t * t, y + h * t, z + dz * bend * h * t * t];
  blade(S, x, y, z, h, 0.014, dir, bend, base, col, 1.3, 3, 0.45);
  for (let i = 0; i < 5; i++) {
    const t = 0.2 + i * 0.14 + R() * 0.08,
      p = at(t);
    blade(
      S,
      p[0],
      p[1],
      p[2],
      R.r(0.3, 0.45),
      0.02,
      dir + R.j(1.8),
      R.r(0.6, 1.1),
      col,
      sc(mix(col, STRAW, 0.2), 1.1),
      1.3,
      2,
      0.6 + t * 0.4,
    );
  }
  if (R() < 0.35) {
    const p = at(0.97);
    for (let i = 0; i < 3; i++)
      blade(
        S,
        p[0],
        p[1] - 0.05,
        p[2],
        R.r(0.15, 0.22),
        0.022,
        dir + R.j(0.5),
        0.6,
        PLUME,
        sc(PLUME, 1.3),
        1.4,
        1,
        0.9,
      );
  }
}

export function plant(T, L, cam) {
  const R = rng(4711),
    G = new Soup(),
    B = new Soup();
  const H = (x, z) => T.height(x, z),
    cv = {};
  const wind = L.wind && L.wind.dir ? Math.atan2(L.wind.dir[1], L.wind.dir[0]) : 0.5;
  const segs = (L.jetties || []).filter((j) => Math.hypot(j.x0 - 88, j.z0 + 112) < 60);
  const boxes = [...(L.buildings || []), ...(L.props || [])].filter((b) => Math.hypot(b.x - 88, b.z + 112) < 60);
  const clear = (x, z) => {
    let m = 9;
    for (const j of segs) {
      const ex = j.x1 - j.x0,
        ez = j.z1 - j.z0,
        t = Math.min(1, Math.max(0, ((x - j.x0) * ex + (z - j.z0) * ez) / (ex * ex + ez * ez)));
      m = Math.min(m, Math.hypot(x - j.x0 - ex * t, z - j.z0 - ez * t) - j.w / 2);
    }
    for (const b of boxes) {
      const c = Math.cos(b.rotY || 0),
        s = Math.sin(b.rotY || 0),
        dx = x - b.x,
        dz = z - b.z,
        lx = dx * c - dz * s,
        lz = dx * s + dz * c;
      m = Math.min(m, Math.hypot(Math.max(Math.abs(lx) - b.w / 2, 0), Math.max(Math.abs(lz) - b.d / 2, 0)));
    }
    return m;
  };
  const fx = cam.target[0] - cam.position[0],
    fz = cam.target[2] - cam.position[2],
    fl = Math.hypot(fx, fz),
    F = [fx / fl, fz / fl];
  const seen = (x, z) => {
    const dx = x - cam.position[0],
      dz = z - cam.position[2],
      d = dx * F[0] + dz * F[1],
      s = -dx * F[1] + dz * F[0];
    return d > 20 && d < 80 && s / d > -0.56 && s / d < -0.08;
  };
  const X0 = 74,
    Z0 = -136,
    C = 0.5,
    NX = 56,
    NZ = 80,
    GR = new Float32Array(NX * NZ),
    HT = new Float32Array(NX * NZ),
    DR = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const x = X0 + i * C,
        z = Z0 + j * C,
        k = j * NX + i;
      HT[k] = H(x, z);
      const c = T.cover(x, z, cv) || cv;
      GR[k] = (c.grass || 0) + (c.shrub || 0);
      DR[k] = c.dry ?? 0.5;
    }
  const at = (A, x, z) => {
    const u = Math.min(NX - 1.001, Math.max(0, (x - X0) / C)),
      v = Math.min(NZ - 1.001, Math.max(0, (z - Z0) / C)),
      i = u | 0,
      j = v | 0,
      a = u - i,
      b = v - j,
      k = j * NX + i;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + NX] * (1 - a) + A[k + NX + 1] * a) * b;
  };
  const around = (x, z, r) => (at(GR, x + r, z) + at(GR, x - r, z) + at(GR, x, z + r) + at(GR, x, z - r)) / 4;
  const hollow = (x, z) =>
    (at(HT, x + 2.5, z) + at(HT, x - 2.5, z) + at(HT, x, z + 2.5) + at(HT, x, z - 2.5)) / 4 - at(HT, x, z);
  const clumps = [];
  const want = [
    [0.165, 48],
    [0.27, 45],
    [0.09, 58],
    [0.225, 57],
  ];
  for (const [u, d] of want) {
    const s = (u - 0.5) * 0.95 * d,
      cx = cam.position[0] + F[0] * d - F[1] * s,
      cz = cam.position[2] + F[1] * d + F[0] * s;
    let best = null,
      bs = -1;
    for (let i = 0; i < 60; i++) {
      const a = R() * 6.283,
        r = R() * 3,
        x = cx + Math.cos(a) * r,
        z = cz + Math.sin(a) * r;
      if (at(HT, x, z) < 1.0 || clear(x, z) < 1.5 || clumps.some((c) => Math.hypot(c.x - x, c.z - z) < 5)) continue;
      const q = at(GR, x, z) + around(x, z, 1) - r * 0.15;
      if (q > bs) {
        bs = q;
        best = [x, z];
      }
    }
    if (best && bs > 0.6)
      clumps.push({ x: best[0], z: best[1], r: R.r(1.6, 2.1), h: R.r(0.8, 1.05), jun: clumps.length % 3 !== 2 });
  }
  const inClump = (x, z) => {
    let m = 0;
    for (const c of clumps) m = Math.max(m, 1 - Math.hypot(x - c.x, z - c.z) / (c.r * 1.1));
    return m;
  };
  let nt = 0,
    nm = 0,
    nr = 0;
  for (const c of clumps) {
    const base = c.jun ? JUNI : mix(CROW, HEATH, R() * 0.7),
      k = R.r(0.9, 1.1);
    const ax = Math.atan2(F[0], -F[1]) + R.j(0.4);
    const nl = 4 + Math.floor(R() * 2),
      peak = R.j(0.4);
    for (let l = 0; l < nl; l++) {
      const t = (l / (nl - 1)) * 2 - 1,
        o = t * c.r + R.j(0.2),
        p = (l % 2 ? 0.5 : -0.5) + R.j(0.4);
      const lx = c.x + Math.cos(ax) * o - Math.sin(ax) * p,
        lz = c.z + Math.sin(ax) * o + Math.cos(ax) * p;
      if (at(GR, lx, lz) < 0.15 || clear(lx, lz) < 0.8) continue;
      const fall = Math.max(0.3, 1 - 0.6 * (t - peak) ** 2);
      const lr = R.r(0.55, 0.85) * (0.7 + 0.3 * fall),
        lh = c.h * fall * R.r(0.75, 1.2),
        gy = H(lx, lz),
        lc = sc(mix(base, c.jun ? CROW : JUNI, R() * 0.35), k * R.r(0.85, 1.15));
      const ns = Math.round(26 + lr * 40);
      for (let i = 0; i < ns; i++) {
        const a = R() * 6.283,
          e = Math.asin(R.r(0.05, 1)),
          ca = Math.cos(a),
          sa = Math.sin(a),
          ce = Math.cos(e),
          se = Math.sin(e),
          reach = R.r(0.8, 1.2);
        const kc = R.r(0.85, 1.15);
        for (let q = 0; q < 4; q++) {
          const f = (0.6 + q * 0.14) * reach;
          const x = lx + ca * ce * lr * f + R.j(0.05),
            z = lz + sa * ce * lr * f + R.j(0.05),
            y = mixf(H(x, z), gy, 0.6) + lh * (se * f + 0.12 * Math.sin(f * 3));
          let nn = [ca * ce + R.j(0.25), se * 0.9 + 0.25 + R.j(0.15), sa * ce + R.j(0.25)];
          const ln = Math.hypot(...nn);
          nn = nn.map((v) => v / ln);
          const ao = Math.min(1, 0.12 + 0.88 * (0.25 + 0.75 * ss(0.05, 0.85, se)) * ss(0.55, 1.05, f));
          sprig(
            B,
            R,
            [x, y, z],
            nn,
            R.r(0.1, 0.15) * (1.15 - q * 0.1),
            sc(mix(lc, TIP, q === 3 ? 0.45 * ss(0.2, 0.9, se) : 0.1), kc),
            ao,
            0.1 * f,
          );
        }
      }
      core(B, lx, gy - 0.05, lz, lr * 0.72, lh * 0.75, sc(lc, 0.45));
      nm++;
    }
  }
  const gs = 0.42;
  for (let z = Z0 + 1; z < Z0 + NZ * C - 1; z += gs)
    for (let x = X0 + 1; x < X0 + NX * C - 1; x += gs) {
      const px = x + R() * gs,
        pz = z + R() * gs;
      if (!seen(px, pz)) continue;
      const g = at(GR, px, pz),
        y = at(HT, px, pz);
      if (y < 0.35 || g < 0.3) continue;
      const m = inClump(px, pz);
      if (m > 0.35) continue;
      const drift = fbm(px / 4.5, pz / 3, 61),
        fine = vn(px / 1.1, pz / 1.1, 62);
      const edge = 1 - around(px, pz, 1.5),
        hol = hollow(px, pz);
      const low = 1 - ss(0.6, 2.2, y);
      const vig = ss(0.38, 0.68, drift + hol * 0.6 + low * 0.12 + (fine - 0.5) * 0.2);
      if (R() > 0.15 + 0.7 * vig) continue;
      if (clear(px, pz) < 0.3) continue;
      const h = (0.14 + 0.36 * vig) * R.r(0.75, 1.25) * (0.7 + 0.3 * ss(0.3, 0.8, g));
      const dry = Math.min(
        1,
        Math.max(0, 0.55 - vig * 0.5 - low * 0.15 + (fbm(px / 5, pz / 5, 71) - 0.5) * 1.1 + edge * 0.25),
      );
      tussock(G, R, px, H(px, pz), pz, h, 0.12 + h * 0.35, dry, Math.round(14 + h * 50), wind);
      nt++;
    }
  const beds = [];
  for (const [u, cnt] of [[0.06, 1]]) {
    let best = null,
      bs = 0;
    for (let i = 0; i < 400; i++) {
      const d = R.r(34, 60),
        s = (u + R.j(0.05) - 0.5) * 0.95 * d,
        x = cam.position[0] + F[0] * d - F[1] * s,
        z = cam.position[2] + F[1] * d + F[0] * s;
      const y = at(HT, x, z);
      if (y < -0.2 || y > 0.6 || clear(x, z) < 1.0) continue;
      const q = 1 - Math.abs(y - 0.2) + R() * 0.3;
      if (q > bs) {
        bs = q;
        best = [x, z];
      }
    }
    if (best) beds.push({ x: best[0], z: best[1], k: cnt });
  }
  for (const b of beds) {
    const N = Math.round(2600 * b.k);
    for (let i = 0; i < N; i++) {
      const a = R() * 6.283,
        r = Math.sqrt(R()),
        along_ = Math.cos(a) * r * 3.6 * (0.5 + 0.5 * b.k),
        across = Math.sin(a) * r * 2.0;
      const px = b.x - F[1] * along_ + F[0] * across,
        pz = b.z + F[0] * along_ + F[1] * across;
      const y = H(px, pz);
      if (y < -0.4 || y > 0.9 || clear(px, pz) < 0.3) continue;
      const f = fbm(px / 1.8, pz / 1.8, 81),
        dens = ss(1, 0.45, r + (f - 0.5) * 0.8) * (1 - ss(0.5, 0.9, y));
      if (R() > dens) continue;
      const h = (1.0 + 0.7 * dens * (0.6 + 0.8 * f)) * R.r(0.8, 1.12) * (0.75 + 0.25 * b.k) + Math.max(0, -y);
      reed(
        G,
        R,
        px,
        y - 0.05,
        pz,
        h,
        wind,
        Math.min(1, Math.max(0, 0.12 + (fbm(px / 2.5, pz / 2.5, 82) - 0.5) * 0.8 + (R() < 0.06 ? 0.5 : 0))),
      );
      nr++;
    }
  }
  return { grass: G.done(), mats: B.done(), stats: { tussocks: nt, lobes: nm, reeds: nr } };
}
