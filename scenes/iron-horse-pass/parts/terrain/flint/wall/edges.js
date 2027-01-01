//
//
import { FR, SUN, wx, wz } from './frame.js';
import { clamp, sat, mix, sstep, rng, hash, vnoise, fbm, blur } from './util.js';
import { u8, enc } from '../kit.js';
import { JOINTS, ROCK, rockColour } from './geology.js';
import { edgeAt, edgeDist } from './bound.js';

const plaw = (r, a, b, k = 1.6) => {
  const ia = Math.pow(a, -k),
    ib = Math.pow(b, -k);
  return Math.pow(ia + (ib - ia) * r(), -1 / k);
};
const trackLat = (x, z) => x * 0.175 + z * 0.985;

//
function stoneField(u0, u1, len, cell) {
  const w = Math.ceil((u1 - u0) / cell) + 1,
    h = Math.ceil(len / cell) + 1,
    n = w * h;
  const H = new Float32Array(n),
    T = new Float32Array(n),
    A = new Float32Array(n).fill(-1),
    I = new Float32Array(n);
  const stamp = (r, u, s, rad, hgt, age, iron) => {
    const ang = r() < 0.5 ? JOINTS.top[0][0] + r.g() * 0.4 : r() * 3.14,
      ca = Math.cos(ang),
      sa = Math.sin(ang),
      el = r.r(1.2, 2.4),
      sides = 3 + ((r() * 3) | 0),
      ph = r() * 6.28,
      sec = 6.2832 / sides;
    const tx = r.g() * 0.5,
      ty = r.g() * 0.5,
      ridge = r.g() * 0.4,
      tn = r.r(0.85, 1.15),
      ext = rad * el * 1.3;
    const i0 = Math.max(0, ((u - ext - u0) / cell) | 0),
      i1 = Math.min(w - 1, ((u + ext - u0) / cell) | 0),
      j0 = Math.max(0, ((s - ext) / cell) | 0),
      j1 = Math.min(h - 1, ((s + ext) / cell) | 0);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = u0 + i * cell - u,
          py = j * cell - s,
          a = (px * ca + py * sa) / (rad * el),
          b = (-px * sa + py * ca) / rad;
        const th = Math.atan2(b, a) + ph + 6.2832,
          fa = (th % sec) - sec / 2,
          q = (Math.sqrt(a * a + b * b) * Math.cos(fa)) / 0.85;
        if (q >= 1) continue;
        const v =
            hgt *
            Math.max(0.05, (1 - 0.6 * Math.abs(b - ridge) + tx * a * 0.5 + ty * b * 0.5) * sat((1 - q) * 4 + 0.4)),
          k = j * w + i;
        if (v > H[k]) {
          H[k] = v;
          T[k] = tn;
          A[k] = age;
          I[k] = iron;
        }
      }
  };
  const K = (u, s) => clamp(Math.round(s / cell), 0, h - 1) * w + clamp(Math.round((u - u0) / cell), 0, w - 1);
  return { w, h, n, cell, H, T, A, I, stamp, K };
}

//
export function makeShoulder(G) {
  const u0 = G.u0,
    u1 = G.U(G.w - 1),
    F = stoneField(u0, u1, 26, 0.2),
    r = rng(5150);
  let n = 0;
  for (let u = u0; u < u1; u += r.r(1, 5)) {
    const m = 6 + ((r() * 16) | 0),
      sp = r.r(0.8, 3);
    for (let c = 0; c < m; c++) {
      const rad = plaw(r, 0.25, 1.6, 1.4);
      F.stamp(r, u + r.g() * sp, r() * r() * 20, rad, rad * r.r(0.3, 0.6), r.r(0.5, 1), r() < 0.2 ? 0.5 : 0);
      n++;
    }
  }
  const c = [0, 0, 0];
  return {
    n,
    rel: (u, s) => F.H[F.K(u, s)] * 0.8 + 0.15 * vnoise(u / 1.5, s / 1.5),
    mat(u, s, bk, turf, ny, o, alb, s0) {
      const k = F.K(u, s),
        g = vnoise(u / 0.3, s / 0.3) * 0.6 + vnoise(u / 0.9 + 4, s / 0.9) * 0.5,
        edgeT =
          (bk > 6 ? bk * 0.4 : Math.min(turf, bk)) +
          0.6 * vnoise(u / 1.7, s / 1.2 + 9) +
          0.3 * g +
          (bk > 6 ? 4 * vnoise(u / 5, s / 5) : 0);
      let R,
        Gc,
        B,
        cav = 1;
      if (F.A[k] >= 0) {
        rockColour(F.A[k], F.T[k] * 0.8, F.I[k], c);
        R = c[0];
        Gc = c[1];
        B = c[2];
      } else {
        rockColour(0.8, 0.85 + 0.2 * g + 0.15 * vnoise(u / 3, s / 3), 0.1, c);
        R = c[0];
        Gc = c[1];
        B = c[2];
        cav = 0.85;
      }
      const soil = sstep(edgeT - 0.5, edgeT - 0.2, s) * (F.H[k] > 0.2 ? 0.2 : 1),
        grass = sstep(edgeT, edgeT + 0.25, s + 0.2 * g) * (F.H[k] > 0.25 ? 0 : 1);
      const v = 1.2 + 0.5 * g,
        dry = sat(0.6 + vnoise(u / 3, s / 2));
      R = mix(R, ROCK.soil[0] * v, soil);
      Gc = mix(Gc, ROCK.soil[1] * v, soil);
      B = mix(B, ROCK.soil[2] * v, soil);
      o[0] = mix(R, mix(0.075, 0.13, dry) * v, grass);
      o[1] = mix(Gc, mix(0.085, 0.12, dry) * v, grass);
      o[2] = mix(B, mix(0.03, 0.05, dry) * v, grass);
      o[3] = cav;
      o[4] = 1;
    },
  };
}

//
export function makeApron(G, S, seat, site, sources) {
  const { w, cell } = G,
    { jb, botS, edge } = seat,
    u0 = G.u0,
    u1 = G.U(w - 1),
    len = 26,
    r = rng(6260);
  const DB = new Float32Array(w);
  for (let i = 0; i < w; i++) DB[i] = S.D[jb[i] * w + i];
  const DBs = blur(DB, w, 1, 3 / cell, 2);
  const col = (u) => clamp(Math.round((u - u0) / cell), 0, w - 1);
  //
  const CH = new Float32Array(w),
    CR = new Float32Array(w),
    CF = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    const u = G.U(i);
    let hh = 3.5 + 2 * vnoise(u / 9, 3),
      rr = 7 + 4 * vnoise(u / 11, 8),
      ff = 0.1;
    for (const [su, hw, sh, sr, sf] of sources) {
      const x = Math.abs(u - su + 2.5 * vnoise(u / 6, su)) / hw;
      if (x > 1.5) continue;
      const p = Math.pow(sat(1 - x / 1.5), 0.9);
      hh = Math.max(hh, sh * p);
      rr = Math.max(rr, 4 + sr * Math.sqrt(p));
      ff = Math.max(ff, sf * sat(p * 2));
    }
    CH[i] = hh * edge(i);
    CR[i] = Math.min(len - 3, rr) * (0.3 + 0.7 * edge(i));
    CF[i] = ff;
  }
  //
  const F = stoneField(u0, u1, len, 0.125);
  let n = 0;
  const want = Math.round((u1 - u0) * 40);
  for (let t = 0; t < want; t++) {
    const u = r.r(u0, u1),
      i = col(u),
      f = Math.pow(r(), 1.3),
      s = f * (CR[i] + 2);
    const rad = plaw(r, 0.15, 0.6 + 1.2 * f, 1.4);
    F.stamp(r, u, s, rad, rad * r.r(0.35, 0.7), mix(r.r(0.6, 1), r.r(0.2, 0.6), CF[i] * r()), r() < 0.12 ? 0.6 : 0);
    n++;
  }
  //
  const bc = 0.5,
    bw = Math.ceil((u1 - u0) / bc) + 1,
    bh = Math.ceil(len / bc) + 1,
    B = new Float32Array(bw * bh),
    Gd = new Float32Array(bw * bh),
    M = new Float32Array(bw * bh);
  for (let i = 0; i < bw; i++) {
    const u = u0 + i * bc,
      c = col(u),
      apex = (seat.fy4 && u > 4 ? botS[c] : Math.max(botS[c], site.H(u, DBs[c]))) + CH[c];
    for (let j = 0; j < bh; j++) {
      const s = j * bc,
        g = site.H(u, DBs[c] + s),
        k = j * bw + i;
      //
      const lobe = 2.5 * vnoise(u / 5, s / 6 + 3) + 1.2 * vnoise(u / 1.8, s / 2);
      const m = sstep(CR[c] + lobe, CR[c] + lobe - 4, s);
      const cone = apex - s * 0.7 + 0.8 * vnoise(u / 4, s / 5 + 11);
      const skirt = g + (0.25 + 0.5 * (1 - sat(s / (CR[c] + 1)))) * m;
      Gd[k] = g;
      M[k] = m;
      B[k] = Math.max(cone, skirt);
      B[k] = mix(g - 1.2, Math.min(B[k], g + 11 + 8 * CF[c]), m * edge(c));
    }
  }
  const bil = (A, u, s) => {
    const fi = clamp((u - u0) / bc, 0, bw - 1.001),
      fj = clamp(s / bc, 0, bh - 1.001),
      i = fi | 0,
      j = fj | 0,
      a = fi - i,
      b = fj - j,
      k = j * bw + i;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + bw] * (1 - a) + A[k + bw + 1] * a) * b;
  };
  const Hb = blur(F.H, F.w, F.h, 4, 1);
  //
  const SV = new Float32Array(F.n).fill(1);
  {
    const du = -SUN[0],
      ds = -SUN[2],
      fall = (SUN[1] / du) * F.cell,
      sh = ds / du,
      Sh = new Float32Array(F.n);
    for (let i = 0; i < F.w; i++)
      for (let j = 0; j < F.h; j++) {
        const k = j * F.w + i,
          jp = clamp(Math.round(j - sh), 0, F.h - 1),
          p = i ? Sh[jp * F.w + i - 1] - fall : -1;
        SV[k] = sat(0.5 + (F.H[k] - p) / 0.08);
        Sh[k] = Math.max(p, F.H[k]);
      }
  }
  const c = [0, 0, 0];
  return {
    len,
    n,
    CR,
    CF,
    CH,
    col,
    mask: (u, s) => bil(M, u, s),
    y: (u, s) => bil(B, u, s) + F.H[F.K(u, s)] * bil(M, u, s),
    base: (u, s) => bil(B, u, s),
    mat(u, s, i, ny, o) {
      const k = F.K(u, s),
        g = vnoise(u / 0.25, s / 0.25) * 0.6 + vnoise(u / 1.2 + 4, s / 1.2) * 0.5,
        f = sat(s / (CR[i] + 1));
      let R, Gc, B2;
      if (F.A[k] >= 0) {
        rockColour(F.A[k], F.T[k] * (0.9 + 0.2 * g + 0.15 * CF[i]), F.I[k], c);
        R = c[0];
        Gc = c[1];
        B2 = c[2];
      } else {
        const sk2 = 0.5 * (1 - CF[i]);
        rockColour(mix(0.9, 0.3, CF[i]), 0.6 + 0.3 * CF[i] + 0.2 * g, 0.2, c);
        R = mix(c[0], ROCK.soil[0] * 1.3, sk2);
        Gc = mix(c[1], ROCK.soil[1] * 1.3, sk2);
        B2 = mix(c[2], ROCK.soil[2] * 1.3, sk2);
      }
      //
      const veg = sstep(0.5, 0.7, f * 0.85 + 0.1 + 0.5 * fbm(u / 6, s / 5, 2) + 0.15 * g - 0.4 * CF[i] - F.H[k] * 1.2);
      const v = 1.2 + 0.5 * g,
        dry = sat(0.5 + vnoise(u / 4, s / 3));
      o[0] = mix(R, mix(0.06, 0.11, dry) * v, veg);
      o[1] = mix(Gc, mix(0.075, 0.105, dry) * v, veg);
      o[2] = mix(B2, mix(0.028, 0.045, dry) * v, veg);
      o[3] = clamp(1 - 2.5 * Math.max(0, Hb[k] - F.H[k]) - (F.A[k] < 0 ? 0.25 : 0), 0.3, 1);
      o[4] = 0.25 + 0.75 * SV[k];
    },
  };
}

//
class Soup {
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.l = [];
    this.a = [];
    this.i = [];
    this.v = 0;
  }
  //
  tri(A, B, C, o, col, lit, aux, rough = 0.88, soft = 0) {
    let ux = B[0] - A[0],
      uy = B[1] - A[1],
      uz = B[2] - A[2],
      vx = C[0] - A[0],
      vy = C[1] - A[1],
      vz = C[2] - A[2];
    let x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    const l = Math.hypot(x, y, z);
    if (l < 1e-9) return;
    x /= l;
    y /= l;
    z /= l;
    if (x * (A[0] - o[0]) + y * (A[1] - o[1]) + z * (A[2] - o[2]) < 0) {
      const t = B;
      B = C;
      C = t;
      x = -x;
      y = -y;
      z = -z;
    }
    for (const P of [A, B, C]) {
      let nx = x,
        ny = y,
        nz = z;
      if (soft) {
        const dx = P[0] - o[0],
          dy = P[1] - o[1] + soft,
          dz = P[2] - o[2],
          m = Math.hypot(dx, dy, dz) || 1;
        nx = mix(x, dx / m, 0.7);
        ny = mix(y, dy / m, 0.7);
        nz = mix(z, dz / m, 0.7);
        const q = Math.hypot(nx, ny, nz) || 1;
        nx /= q;
        ny /= q;
        nz /= q;
      }
      this.p.push(P[0], P[1], P[2]);
      this.n.push(nx, ny, nz);
      this.c.push(enc(col[0]), enc(col[1]), enc(col[2]), u8(rough));
      const lo = P[1] < o[1] ? 0.7 : 1;
      this.l.push(u8(lit[0] * (0.85 + 0.15 * lo)), u8(lit[1] * lo), u8(lit[2]), 0);
      this.a.push(u8(aux[0]), 0, u8(aux[1]), u8(aux[2]));
      this.i.push(this.v++);
    }
  }
  piece(name, extra) {
    return {
      name,
      pos: Float32Array.from(this.p),
      nrm: Float32Array.from(this.n),
      idx: Uint32Array.from(this.i),
      col: Uint8Array.from(this.c),
      lit: Uint8Array.from(this.l),
      aux: Uint8Array.from(this.a),
      ownSun: true,
      cast: false,
      ...extra,
    };
  }
}

//
function block(S, r, x, y, z, size, age, iron, lit) {
  const ax = size * r.r(0.8, 1.6),
    ay = size * r.r(0.3, 0.9),
    az = size * r.r(0.5, 1.1);
  const yaw = r() * 6.28,
    pit = r.g() * 0.5,
    rol = r.g() * 0.4,
    cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pit),
    sp = Math.sin(pit),
    cr = Math.cos(rol),
    sr = Math.sin(rol);
  const shear = JOINTS.a.lean * r.r(0.5, 1.5),
    shear2 = Math.tan(JOINTS.a.cross) * r.g();
  const T = (a, b, c) => {
    a = (a + shear * b) * ax;
    b = (b + shear2 * c) * ay;
    c *= az;
    const b1 = b * cp - c * sp,
      c1 = b * sp + c * cp,
      a2 = a * cr - b1 * sr,
      b2 = a * sr + b1 * cr;
    return [x + a2 * cy - c1 * sy, y + b2, z + a2 * sy + c1 * cy];
  };
  //
  const P = [];
  for (let q = 0; q < 8; q++) {
    const sx = q & 1 ? 1 : -1,
      sy2 = q & 2 ? 1 : -1,
      sz = q & 4 ? 1 : -1,
      cut = r() < 0.25 ? r.r(0.5, 0.9) : r.r(0.03, 0.15),
      j = () => r.r(0.85, 1.1);
    const kx = j(),
      ky = j(),
      kz = j();
    P.push([
      T(sx * kx, sy2 * (ky - cut * r.r(0.6, 1.3)), sz * (kz - cut * r.r(0.6, 1.3))),
      T(sx * (kx - cut * r.r(0.6, 1.3)), sy2 * ky, sz * (kz - cut * r.r(0.6, 1.3))),
      T(sx * (kx - cut * r.r(0.6, 1.3)), sy2 * (ky - cut * r.r(0.6, 1.3)), sz * kz),
    ]);
  }
  const o = [x, y, z],
    base = rockColour(age, r.r(0.7, 0.95) + (age < 0.4 ? 0.1 : 0), iron, [0, 0, 0]),
    aux = [1 - age, age > 0.7 ? 0.3 : 0, 0];
  const fc = () => {
    const t = r.r(0.9, 1.1);
    return [base[0] * t, base[1] * t, base[2] * t];
  };
  const quad = (a, b, c, d) => {
    const k = fc();
    S.tri(a, b, c, o, k, lit, aux);
    S.tri(a, c, d, o, k, lit, aux);
  };
  for (const s of [0, 1]) {
    quad(P[s][0], P[s + 2][0], P[s + 6][0], P[s + 4][0]);
    quad(P[s * 2][1], P[s * 2 + 1][1], P[s * 2 + 5][1], P[s * 2 + 4][1]);
    quad(P[s * 4][2], P[s * 4 + 1][2], P[s * 4 + 3][2], P[s * 4 + 2][2]);
  }
  for (const s of [0, 1])
    for (const t of [0, 1]) {
      let a = s + t * 2;
      quad(P[a][0], P[a][1], P[a + 4][1], P[a + 4][0]);
      a = s + t * 4;
      quad(P[a][0], P[a][2], P[a + 2][2], P[a + 2][0]);
      a = s * 2 + t * 4;
      quad(P[a][1], P[a][2], P[a + 1][2], P[a + 1][1]);
    }
  for (let q = 0; q < 8; q++) S.tri(P[q][0], P[q][1], P[q][2], o, fc(), lit, aux);
}

//
const ICO = (() => {
  const t = (1 + Math.sqrt(5)) / 2,
    v = [
      [-1, t, 0],
      [1, t, 0],
      [-1, -t, 0],
      [1, -t, 0],
      [0, -1, t],
      [0, 1, t],
      [0, -1, -t],
      [0, 1, -t],
      [t, 0, -1],
      [t, 0, 1],
      [-t, 0, -1],
      [-t, 0, 1],
    ].map((p) => {
      const l = Math.hypot(...p);
      return p.map((c) => c / l);
    });
  return {
    v,
    f: [
      [0, 11, 5],
      [0, 5, 1],
      [0, 1, 7],
      [0, 7, 10],
      [0, 10, 11],
      [1, 5, 9],
      [5, 11, 4],
      [11, 10, 2],
      [10, 7, 6],
      [7, 1, 8],
      [3, 9, 4],
      [3, 4, 2],
      [3, 2, 6],
      [3, 6, 8],
      [3, 8, 9],
      [4, 9, 5],
      [2, 4, 11],
      [6, 2, 10],
      [8, 6, 7],
      [9, 8, 1],
    ],
  };
})();
function scrub(S, r, x, y, z, size, lit, hue) {
  const m = 4 + ((r() * 5) | 0);
  for (let c = 0; c < m; c++) {
    const a = r() * 6.28,
      d = c ? size * r.r(0.3, 0.9) : 0,
      rad = size * (c ? r.r(0.3, 0.55) : 0.6);
    const o = [x + Math.cos(a) * d, y + rad * 0.5 + (c ? 0 : size * 0.2), z + Math.sin(a) * d];
    const P = ICO.v.map((p) => {
      const k = rad * r.r(0.7, 1.35);
      return [o[0] + p[0] * k, o[1] + p[1] * k * 0.8, o[2] + p[2] * k];
    });
    const t = r.r(0.75, 1.25),
      col = [hue[0] * t, hue[1] * t, hue[2] * t];
    for (const f of ICO.f) {
      const q = r.r(0.8, 1.2);
      S.tri(P[f[0]], P[f[1]], P[f[2]], o, [col[0] * q, col[1] * q, col[2] * q], lit, [0, 0, 1], 0.95, rad * 0.5);
    }
  }
}

//
export function cling(hero) {
  const { G, o, W } = hero,
    { w, h, cell } = G,
    D = o.D,
    r = rng(881),
    S = new Soup(),
    up = Math.round(0.6 / cell) * w;
  const hues = [
    [0.07, 0.085, 0.035],
    [0.1, 0.105, 0.04],
    [0.15, 0.12, 0.05],
  ];
  let n = 0;
  for (let t = 0; t < 6000 && n < 26; t++) {
    const u = r.r(G.u0 + 10, G.U(w - 1) - 4),
      y = r.r(G.y0 + 12, -8),
      i = Math.round((u - G.u0) / cell),
      j = Math.round((y - G.y0) / cell),
      k = j * w + i;
    if (j < 20 || j > h - 20 || W[k] < 0.9 || D[k - up] - D[k + up] < 0.9 || vnoise(u / 7, y / 7 + 3) < 0.15) continue;
    const hue = hues[(r() * 3) | 0],
      m = 3 + ((r() * 5) | 0);
    n++;
    for (let c = 0; c < m; c++) {
      const ii = clamp(i + Math.round((r.g() * 1.2) / cell), 2, w - 3);
      let kk = j * w + ii;
      for (let q = -8; q <= 8; q++) {
        const k2 = (j + q) * w + ii;
        if (D[k2 - up] - D[k2 + up] > D[kk - up] - D[kk + up]) kk = k2;
      }
      const uu = G.U(ii),
        yy = G.Y((kk / w) | 0),
        d = D[kk],
        x = wx(uu, d),
        z = wz(uu, d);
      if (edgeDist(x, z) < 3) continue;
      const sz = r.r(0.3, 0.75),
        lit = [0.9, 1, 0],
        ctr = [x, yy - 0.3, z];
      for (let b = 0; b < 9; b++) {
        const a = r() * 6.28,
          l = sz * r.r(0.6, 1.3),
          ca = Math.cos(a),
          sa = Math.sin(a),
          wd = sz * 0.16,
          t2 = r.r(0.7, 1.3),
          ox = x + ca * sz * 0.2,
          oz = z + sa * sz * 0.2;
        S.tri(
          [ox - sa * wd, yy - 0.15, oz + ca * wd],
          [ox + sa * wd, yy - 0.15, oz - ca * wd],
          [ox + ca * l * 0.7, yy + l * 0.8, oz + sa * l * 0.7],
          ctr,
          [hue[0] * t2, hue[1] * t2, hue[2] * t2],
          lit,
          [0, 0, 1],
          0.95,
          0.6,
        );
      }
    }
  }
  return S.v
    ? S.piece('escarpment-grass', { detail: false, shade: false, spread: 0.6, shots: [6, 7], cull: 'none' })
    : null;
}

export function dressEdges(G, F, seat, res, ap, site, sources) {
  const r = rng(7370),
    rock = new Soup(),
    leaf = new Soup(),
    u0 = G.u0 + 8,
    u1 = G.U(G.w - 1) - 8;
  const cnt = { blocks: 0, rubble: 0, scrub: 0 };
  const hues = [
    [0.05, 0.065, 0.025],
    [0.07, 0.075, 0.03],
    [0.16, 0.09, 0.025],
    [0.12, 0.1, 0.03],
  ];
  const ok = (x, y, z) => !(x > -87 && y > -30) && Math.hypot(x, z) < 290 && edgeDist(x, z) > 4;
  const inside = (u, d, m) => edgeAt(u, d) > m;
  //
  for (const [su, hw, , sr, sf] of sources) {
    const few = seat.fy4 && su > 4,
      groups = Math.round(hw * (few ? 0.4 : 0.5));
    for (let g = 0; g < groups; g++) {
      const gu = su + r.g() * hw * 0.7;
      if (gu < u0 || gu > u1) continue;
      const reach = ap.CR[ap.col(gu)],
        gs = reach * r.r(0.15, 1.05),
        m = few ? 2 + ((r() * 7) | 0) : 3 + ((r() * 9) | 0),
        big = plaw(r, 0.5, few ? 3.0 : 2.4, few ? 1.2 : 1.3) * (0.6 + (0.6 * gs) / reach);
      for (let c = 0; c < m; c++) {
        const u = gu + r.g() * 2.2,
          s = clamp(gs + r.g() * 1.8, 0.8, ap.len - 1),
          size = c ? plaw(r, 0.25, big, 1.5) : big;
        const [, d, sv] = res.surf(u, s),
          x = wx(u, d),
          z = wz(u, d),
          y = Math.max(ap.base(u, s), site.H(u, d));
        if (!inside(u, d, size * 2.2 + 1)) continue;
        block(rock, r, x, y + size * 0.15, z, size, r() < sf ? r.r(0.2, 0.5) : r.r(0.6, 1), r() < 0.15 ? 0.6 : 0, [
          0.9,
          1,
          mix(sv, 1, sstep(2, 10, s)),
        ]);
        cnt.blocks++;
      }
    }
  }
  //
  for (const [su, hw, , , sf] of sources) {
    if (sf < 0.9 || su < u0 || su > u1) continue;
    for (let c = 0; c < (seat.fy4 ? 50 : 80); c++) {
      const f = Math.pow(r(), 0.8),
        reach = ap.CR[ap.col(su)],
        s = 1 + f * (reach + 3),
        u = su + r.g() * hw * (0.25 + 0.6 * f);
      const size = c < 5 ? r.r(1.6, seat.fy4 ? 3.2 : 2.4) : plaw(r, 0.4, 1.0 + 1.2 * f, seat.fy4 ? 1.0 : 1.4),
        ss = c < 5 ? reach * r.r(0.55, 1.1) : s;
      const [, d] = res.surf(u, ss);
      if (!inside(u, d, size * 2.2 + 1)) continue;
      block(
        rock,
        r,
        wx(u, d),
        Math.max(ap.base(u, ss), site.H(u, d)) + size * 0.2,
        wz(u, d),
        size,
        r.r(0.05, 0.35),
        r() < 0.1 ? 0.5 : 0,
        [0.95, 1, 1],
      );
      cnt.blocks++;
    }
  }
  for (let u = u0; u < u1; u += r.r(0.8, 5) * (seat.fy4 && u > 4 ? 1.3 : 1)) {
    const s = r.r(0.3, 2.5),
      [, d, sv] = res.surf(u, s),
      size = plaw(r, 0.4, 1.8, 1.5);
    if (!inside(u, d, size * 2.2 + 1)) continue;
    block(rock, r, wx(u, d), Math.max(ap.base(u, s), site.H(u, d)), wz(u, d), size, r.r(0.5, 1), 0.1, [0.8, 0.9, sv]);
    cnt.blocks++;
  }
  //
  for (let u = u0; u < Math.min(u1, seat.fy4 ? 4 : 62); u += r.r(1.5, 6)) {
    const i = clamp(Math.round((u - G.u0) / G.cell), 0, G.w - 1),
      [y, d, bk] = res.cap(u, 0.3),
      vg = seat.rimVeg[i];
    if (bk > 0.8 || vg < 0.3) {
      const m = 2 + ((r() * 6) | 0);
      for (let c = 0; c < m; c++) {
        const uu = u + r.g() * 1.5,
          s = r.r(0.2, Math.max(0.6, bk + 0.8)),
          [yy, dd] = res.cap(uu, s),
          size = plaw(r, 0.35, 1.4, 1.5),
          x = wx(uu, dd),
          z = wz(uu, dd);
        if (trackLat(x, z) < 24 || !inside(uu, dd, size * 2.2 + 1)) continue;
        block(rock, r, x, Math.max(yy, site.H(uu, dd)) + size * 0.1, z, size, r.r(0.6, 1), 0.1, [1, 1, 1]);
        cnt.rubble++;
      }
    }
    if (vg > 0.8 || r() < 0.3) {
      const m = 1 + ((r() * 4) | 0),
        hue = hues[r() < 0.6 ? (r() * 2) | 0 : 2 + ((r() * 2) | 0)];
      for (let c = 0; c < m; c++) {
        const uu = u + r.g() * 1.8,
          [, dd] = res.cap(uu, 0);
        let d2 = dd - r.r(0.2, 2.5);
        const g = site.H(uu, d2),
          [yy] = res.cap(uu, dd - d2),
          y2 = Math.max(g, yy),
          x = wx(uu, d2),
          z = wz(uu, d2),
          size = plaw(r, 0.5, 1.6, 1.3);
        if (!ok(x, y2 + size, z)) continue;
        scrub(leaf, r, x, y2 - 0.2, z, size, [1, 0.9, 1], hue);
        cnt.scrub++;
      }
    }
  }
  //
  const { D } = F,
    o = Math.round(1.5 / G.cell) * G.w;
  for (let t = 0; t < 4000 && cnt.scrub < 60; t++) {
    const u = r.r(u0, u1),
      y = r.r(F.bot(u) + 4, F.top(u) - 3),
      i = Math.round((u - G.u0) / G.cell),
      k = Math.round((y - G.y0) / G.cell) * G.w + i;
    if (k < o || k > G.n - 3 * o || D[k - o] - D[k + o] < 2.2 || vnoise(u / 8, y / 8) < 0.1) continue;
    const d = D[k] + 0.2,
      x = wx(u, d),
      z = wz(u, d);
    if (!ok(x, y + 2, z)) continue;
    const hue = hues[r() < 0.75 ? (r() * 2) | 0 : 2 + ((r() * 2) | 0)];
    for (let c = 0; c < 2; c++) {
      scrub(
        leaf,
        r,
        x + r.g() * 0.8,
        y - 0.3,
        z + r.g() * 0.8,
        plaw(r, 0.4, 1.2, 1.4),
        [res.light.O.sky[k], 0.9, res.light.V[k + o]],
        hue,
      );
      cnt.scrub++;
    }
  }
  const out = [];
  if (rock.v) out.push(rock.piece('escarpment-blocks', { detail: false }));
  if (leaf.v) out.push(leaf.piece('escarpment-scrub', { detail: false, shade: false, spread: 0.6 }));
  return { pieces: out, cnt };
}
