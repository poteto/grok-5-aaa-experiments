import { swellCrest } from './land-mound.js';

import { onPeaks } from './lead-peaks.js';
export const RELIEF = { k: 1, ribs: 1, rock: 1, drift: 1, ramp: 1, shoulder: 0.35, swell: 1, feat: 1 };

const sm = (a, b, x) => {
  const t = (x - a) / (b - a);
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
};
const D2R = Math.PI / 180;
function hash(i, j, s) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const GX = new Float32Array(256),
  GY = new Float32Array(256),
  PM = new Uint8Array(512);
for (let i = 0; i < 256; i++) {
  const a = hash(i, 5, 21) * 6.2832;
  GX[i] = Math.cos(a);
  GY[i] = Math.sin(a);
  PM[i] = i;
}
for (let i = 255; i > 0; i--) {
  const j = (hash(i, 3, 8) * (i + 1)) | 0;
  const t = PM[i];
  PM[i] = PM[j];
  PM[j] = t;
}
for (let i = 0; i < 256; i++) PM[i + 256] = PM[i];
function nz(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    fx = x - xi,
    fy = y - yi,
    X = xi & 255,
    Y = yi & 255;
  const a = PM[PM[X] + Y],
    b = PM[PM[X + 1] + Y],
    c = PM[PM[X] + Y + 1],
    d = PM[PM[X + 1] + Y + 1];
  const va = GX[a] * fx + GY[a] * fy,
    vb = GX[b] * (fx - 1) + GY[b] * fy,
    vc = GX[c] * fx + GY[c] * (fy - 1),
    vd = GX[d] * (fx - 1) + GY[d] * (fy - 1);
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
    v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  return 1.4 * (va + u * (vb - va) + v * (vc - va) + u * v * (va - vb - vc + vd));
}
const HX = new Float32Array(4096),
  HY = new Float32Array(4096),
  HP = new Float32Array(4096);
for (let i = 0; i < 4096; i++) {
  HX[i] = hash(i, 1, 31) - 0.5;
  HY[i] = hash(i, 2, 31) - 0.5;
  HP[i] = hash(i, 4, 31) * 6.283;
}
let EV = 0,
  ED = 0;

function erode(x, y, dx, dy) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    fx = x - xi,
    fy = y - yi;
  let c = 0,
    s = 0,
    w = 0;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const h = (((xi + i) & 63) << 6) | ((yi + j) & 63);
      const px = fx - i - 0.5 - HX[h] * 0.7,
        py = fy - j - 0.5 - HY[h] * 0.7,
        d = px * px + py * py;
      if (d > 1.5) continue;
      const e = 1 - d / 1.5,
        wt = e * e * e,
        m = (px * dx + py * dy) * 6.283 + HP[h];
      c += Math.cos(m) * wt;
      s += Math.sin(m) * wt;
      w += wt;
    }
  w = Math.max(w, 0.2);
  EV = c / w;
  ED = -s / w;
}

function blur(A, n, r) {
  r = Math.max(1, Math.round(r));
  const T = new Float32Array(n * n),
    O = new Float32Array(n * n),
    inv = 1 / (2 * r + 1),
    m = n - 1;
  for (let j = 0; j < n; j++) {
    let s = 0;
    const o = j * n;
    for (let i = -r; i <= r; i++) s += A[o + Math.min(m, Math.max(0, i))];
    for (let i = 0; i < n; i++) {
      T[o + i] = s * inv;
      s += A[o + Math.min(m, i + r + 1)] - A[o + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += T[Math.min(m, Math.max(0, j)) * n + i];
    for (let j = 0; j < n; j++) {
      O[j * n + i] = s * inv;
      s += T[Math.min(m, j + r + 1) * n + i] - T[Math.max(0, j - r) * n + i];
    }
  }
  return O;
}
function bil(A, n, fx, fy) {
  fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
  fy = fy < 0 ? 0 : fy > n - 1.001 ? n - 1.001 : fy;
  const i = fx | 0,
    j = fy | 0,
    u = fx - i,
    v = fy - j,
    k = j * n + i;
  return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + n] * (1 - u) + A[k + n + 1] * u) * v;
}

const MIDB = -30 * D2R,
  FX = Math.sin(MIDB),
  FZ = -Math.cos(MIDB),
  RX = -FZ,
  RZ = FX;
export const FRAME = { fx: FX, fz: FZ, rx: RX, rz: RZ };
function grid(n, S, u0, v0) {
  const st = S / n,
    N = n * n;
  const G = { n, S, st, u0, v0 };
  G.x = (i, j) => RX * (u0 + (i + 0.5) * st) + FX * (v0 + (j + 0.5) * st);
  G.z = (i, j) => RZ * (u0 + (i + 0.5) * st) + FZ * (v0 + (j + 0.5) * st);
  G.fi = (x, z) => (RX * x + RZ * z - u0) / st - 0.5;
  G.fj = (x, z) => (FX * x + FZ * z - v0) / st - 0.5;
  G.at = (A, x, z) => bil(A, n, G.fi(x, z), G.fj(x, z));
  G.inside = (x, z) => {
    const i = G.fi(x, z),
      j = G.fj(x, z);
    return i > 0 && j > 0 && i < n - 1 && j < n - 1;
  };
  G.make = () => new Float32Array(N);
  return G;
}

export function reach(x, z) {
  const R = Math.hypot(x, z);
  if (R < 70 || R > 2700) return 0;
  const b = Math.atan2(x, -z) / D2R;
  const right = -8 + 34 * sm(140, 380, R) + 6 * sm(700, 1300, R);
  const end = 2250 + 420 * sm(-36, -30, b);
  return sm(70, 130, R) * (1 - sm(end - 200, end, R)) * (1 - sm(right - 8, right + 4, b)) * sm(-95, -75, b);
}

function rimFade(x, z, R) {
  if (x < 0 || z > 0) return 1;
  const b = Math.atan2(x, -z) / D2R;
  if (b < 13) return 1;
  const right = -8 + 34 * sm(140, 380, R) + 6 * sm(700, 1300, R);
  const wob = 5 * nz(x / 260 + 17, z / 260) + 2.5 * nz(x / 80, z / 80 + 40);
  const a = Math.max(13.5, right - 16 + wob),
    c = Math.max(a + 8, Math.min(right + 4, a + 20));
  return 1 - sm(a, c, b);
}

export function guessCover(x, z, y, slope) {
  const R = Math.hypot(x, z),
    b = Math.atan2(x, -z);
  const big = nz(x / 260 + 3, z / 260),
    mid = nz(x / 90, z / 90 + 7);
  const track = Math.abs(nz(b * 14 + nz(x / 200, z / 200) * 0.8, R / 900));
  return (
    sm(-0.45, -0.1, big + 0.5 * mid) *
    sm(0.04, 0.12, track) *
    (1 - sm(0.9, 1.4, slope)) *
    (1 - sm(280, 420, y + big * 80))
  );
}

function makeRamp(H, eye) {
  const NB = 100,
    B0 = -70,
    B1 = -4,
    lipE = new Float32Array(NB),
    endE = new Float32Array(NB),
    endD = new Float32Array(NB);
  const P = (b, d) => [eye[0] + Math.sin(b * D2R) * d, eye[2] - Math.cos(b * D2R) * d];
  for (let i = 0; i < NB; i++) {
    const b = B0 + ((B1 - B0) * i) / (NB - 1);
    let best = -9;
    for (let d = 12; d < 50; d += 1) {
      const [x, z] = P(b, d),
        e = (H(x, z) - eye[1]) / d;
      if (e > best) best = e;
    }
    let fd = 0,
      fe = best;
    for (let d = 90; d < 520; d += 4) {
      const [x, z] = P(b, d),
        e = (H(x, z) - eye[1]) / d;
      if (e > fe) {
        fe = e;
        fd = d;
      } else if (fd && fe > best + 0.01 && e < fe - 0.012) break;
      if (fe > best + 0.07) break;
    }
    lipE[i] = best;
    if (!fd) {
      fd = 360;
      fe = best + 0.015;
    }
    endD[i] = Math.min(fd, 420);
    endE[i] = Math.max(0.014, Math.min(0.03, (fe - best) * 0.55));
  }
  const sm1 = (A, r) => {
    const o = new Float32Array(NB);
    for (let i = 0; i < NB; i++) {
      let s = 0,
        w = 0;
      for (let k = -r; k <= r; k++) {
        const q = Math.min(NB - 1, Math.max(0, i + k)),
          c = r + 1 - Math.abs(k);
        s += A[q] * c;
        w += c;
      }
      o[i] = s / w;
    }
    return o;
  };
  const E0 = sm1(lipE, 6),
    L1 = sm1(sm1(endD, 10), 10),
    E1 = sm1(endE, 10);
  const look = (A, f) => {
    const i = Math.min(NB - 2, Math.max(0, f | 0)),
      t = Math.min(1, Math.max(0, f - i));
    return A[i] + (A[i + 1] - A[i]) * t;
  };
  return (x, z, h) => {
    const dx = x - eye[0],
      dz = z - eye[2],
      d = Math.hypot(dx, dz);
    if (d < 35 || d > 650) return 0;
    const b = Math.atan2(dx, -dz) / D2R,
      w = sm(-62, -50, b) * (1 - sm(-20, -9, b));
    if (w <= 0) return 0;
    const f = ((b - B0) / (B1 - B0)) * (NB - 1),
      d0 = 38,
      d1 = Math.max(d0 + 120, look(L1, f)),
      e0 = look(E0, f),
      de = look(E1, f);
    const t = (d - d0) / (d1 - d0);
    const wob = nz(x / 110 + 11, z / 110) * 0.7 + nz(x / 45, z / 45 + 4) * 0.25;
    const tt = Math.max(0, Math.min(1.1, t + wob * 0.12 * sm(0, 0.4, t)));
    const e = e0 - 0.004 + (de + 0.004) * Math.pow(tt, 1.15);
    const y = eye[1] + e * d - d1 * 0.3 * sm(0.9, 1.4, t);
    const k = 3 + d * 0.03,
      q = Math.max(0, Math.min(1, 0.5 + (0.5 * (y - h)) / k));
    const up = (y - h) * q + k * q * (1 - q);
    return Math.max(0, up) * w * sm(0, 0.2, t) * RELIEF.ramp;
  };
}

const SHOULDER = [
  [-80, 190, 13, 90],
  [-66, 210, 10, 90],
  [-57, 240, 7, 90],
  [-51, 270, 4.5, 85],
  [-46, 300, 1, 80],
  [-42, 330, -5, 75],
  [-39, 360, -20, 70],
].map(([b, d, y, w]) => [Math.sin(b * D2R) * d, -Math.cos(b * D2R) * d, y, w]);
function shoulderAt(x, z, h) {
  if (x > -120 || x < -420 || z > 120 || z < -450 || !RELIEF.shoulder) return 0;
  let top = -1e9;
  const wob = nz(x / 70 + 5, z / 70) * 4 + nz(x / 26, z / 26 + 8) * 1.2;
  for (let i = 0; i < SHOULDER.length - 1; i++) {
    const A = SHOULDER[i],
      B = SHOULDER[i + 1],
      ex = B[0] - A[0],
      ez = B[1] - A[1];
    const t = Math.max(0, Math.min(1, ((x - A[0]) * ex + (z - A[1]) * ez) / (ex * ex + ez * ez)));
    const c = Math.hypot(x - A[0] - ex * t, z - A[1] - ez * t) / (A[3] + (B[3] - A[3]) * t);
    if (c > 1.6) continue;
    const y = A[2] + (B[2] - A[2]) * t + wob - 40 * Math.pow(c, 1.5);
    if (y > top) top = y;
  }
  if (top < -1e8) return 0;
  const k = 8,
    q = Math.max(0, Math.min(1, 0.5 + (0.5 * (top - h)) / k));
  return Math.max(0, (top - h) * q + k * q * (1 - q)) * RELIEF.shoulder;
}

const CRAGS = [
  [-1017, -1125, 50, 14],
  [-954, -1398, 55, 16],
  [-827, -1595, 60, 16],
  [-410, -996, 30, 10],
  [-152, -240, 14, 0],
];
const CR = { h: 0, r: 0 };
function cragAt(x, z, base) {
  CR.h = 0;
  CR.r = 0;
  for (const [cx, cz, r, a] of CRAGS) {
    const dx = x - cx,
      dz = z - cz;
    if (Math.abs(dx) > r * 1.6 || Math.abs(dz) > r * 1.6) continue;
    const R = Math.hypot(cx, cz),
      ux = cx / R,
      uz = cz / R,
      al = (dx * ux + dz * uz) / (r * 0.7),
      ac = (-dx * uz + dz * ux) / (r * 1.3);
    const wob = 0.35 * nz(x / (r * 0.6) + 17, z / (r * 0.6)) + 0.15 * nz(x / (r * 0.2), z / (r * 0.2) + 3);
    const q = Math.hypot(al, ac) + wob;
    if (q > 1.2) continue;
    const body = 1 - sm(0.35, 1.0, q);
    const steps = body * 3,
      f = steps - Math.floor(steps),
      terr = (Math.floor(steps) + sm(0.5, 0.85, f)) / 3;
    CR.h = Math.max(CR.h, a * (0.55 * body + 0.45 * terr) * (0.8 + 0.4 * nz(x / (r * 0.35), z / (r * 0.35))));
    const face =
      (1 - sm(0.65, 1.0, q)) *
      (0.75 + 0.25 * Math.max(sm(0.3, 0.6, f), sm(-0.1, 0.3, nz(x / (r * 0.25) + 40, z / (r * 0.4)))));
    CR.r = Math.max(CR.r, face * (al < 0.6 ? 1 : 0.6));
  }
  return CR;
}

function makeFeatures(list, H) {
  const L = (list || [])
    .filter((t) => t && t.pts && t.pts.length > 1)
    .map((t, n) => {
      const len = [0];
      for (let i = 1; i < t.pts.length; i++)
        len.push(len[i - 1] + Math.hypot(t.pts[i][0] - t.pts[i - 1][0], t.pts[i][1] - t.pts[i - 1][1]));
      const m = Math.max(t.w0, t.w1) * 2.2 + 40,
        xs = t.pts.map((p) => p[0]),
        zs = t.pts.map((p) => p[1]);
      return {
        kind: t.kind || 'slide',
        w0: t.w0,
        w1: t.w1,
        pts: t.pts,
        len,
        tot: len[len.length - 1],
        n,
        box: [Math.min(...xs) - m, Math.max(...xs) + m, Math.min(...zs) - m, Math.max(...zs) + m],
        y: t.pts.map((p) => H(p[0], p[1])),
      };
    });
  for (const T of L) {
    const e = T.pts[T.pts.length - 1];
    T.joins = L.some(
      (U) => U !== T && U.kind === 'slide' && U.pts.slice(1, -1).some((p) => Math.hypot(p[0] - e[0], p[1] - e[1]) < 40),
    );
  }
  const O = {
    slide: 0,
    gully: 0,
    bench: 0,
    rock: 0,
    s: 0,
    c: 0,
    u: 0,
    w: 1,
    q: 9,
    run: 0,
    rs: 0,
    rc: 0,
    rq: 9,
    rw: 1,
    ru: 0,
    yc: 0,
    bc: 0,
    bq: 9,
    bw: 1,
    by: 0,
    bu: 0,
    bs: 0,
  };
  return (x, z) => {
    O.slide = O.gully = O.bench = O.rock = O.run = 0;
    O.q = O.rq = O.bq = 9;
    for (const T of L) {
      if (x < T.box[0] || x > T.box[1] || z < T.box[2] || z > T.box[3]) continue;
      let best = 1e18,
        s = 0,
        c = 0,
        yc = 0;
      for (let i = 0; i < T.pts.length - 1; i++) {
        const a = T.pts[i],
          b = T.pts[i + 1],
          dx = b[0] - a[0],
          dz = b[1] - a[1],
          l2 = dx * dx + dz * dz;
        const t0 = ((x - a[0]) * dx + (z - a[1]) * dz) / l2,
          t = t0 < 0 ? 0 : t0 > 1 ? 1 : t0,
          ex = x - a[0] - dx * t,
          ez = z - a[1] - dz * t,
          e = ex * ex + ez * ez;
        if (e < best) {
          best = e;
          const l = Math.sqrt(l2);
          s = T.len[i] + l * (i === T.pts.length - 2 || i === 0 ? t0 : t);
          c = (dx * (z - a[1]) - dz * (x - a[0])) / l;
          yc = T.y[i] + (T.y[i + 1] - T.y[i]) * t;
        }
      }
      const d = Math.sqrt(best),
        u = Math.min(1, Math.max(0, s / T.tot)),
        wv = 1 + 0.25 * nz(s / (T.w1 * 1.6) + T.n * 7.1, T.n);
      let w = T.w0 + (T.w1 - T.w0) * u;
      if (T.kind === 'slide') w = (T.w0 + (T.w1 - T.w0) * u * u) * (1 + 0.7 * (1 - sm(0, 0.25, u))) * wv;
      else if (T.kind === 'gully') w = w * wv * (0.5 + 0.5 * sm(0, 0.2, u));
      else w = w * wv * (0.25 + 0.75 * Math.pow(Math.sin(Math.PI * Math.min(0.98, Math.max(0.02, u))), 0.6));
      const q = d / w;
      if (q > 2) continue;
      const k = 1 - sm(0.7, 1.25, q);
      if (T.kind === 'slide' || T.kind === 'gully') {
        O[T.kind] = Math.max(O[T.kind], k);
        if (T.kind === 'slide' && !T.joins) O.run = Math.max(O.run, sm(0.55, 0.85, u) * (1 - sm(0.8, 1.5, q)));
        if (q < O.q) {
          O.q = q;
          O.s = s + T.n * 131;
          O.c = c;
          O.u = u;
          O.w = w;
          O.j = T.joins;
          O.g = T.kind === 'gully' ? 1 : 0;
        }
      } else if (T.kind === 'rock') {
        O.rock = Math.max(O.rock, k);
        if (q < O.rq) {
          O.rq = q;
          O.rs = s;
          O.rc = c;
          O.rw = w;
          O.ru = u;
          O.yc = yc;
        }
      } else {
        O.bench = Math.max(O.bench, k);
        if (q < O.bq) {
          O.bq = q;
          O.bs = s;
          O.bc = c;
          O.bw = w;
          O.bu = u;
          O.by = yc;
        }
      }
    }
    return O;
  };
}

const hillAt = (x, z, y) => (1 - sm(0.8, 1.35, Math.hypot(x + 1150, z + 2130) / 340)) * (1 - sm(300, 380, y));

const SWELLS = [
  [-37, 140, 6, 0.006],
  [-29, 165, 9, 0.007],
  [-21.5, 155, 6, 0.007],
];
function makeSwells(H, eye) {
  const lip = (b) => {
    let best = -9;
    for (let d = 8; d < 60; d += 1) {
      const e = (H(eye[0] + Math.sin(b * D2R) * d, eye[2] - Math.cos(b * D2R) * d) - eye[1]) / d;
      if (e > best) best = e;
    }
    return best;
  };
  const S = SWELLS.map(([b, d, w, a], i) => ({ b, d, w, a, e: lip(b), i }));
  return (x, z, h) => {
    if (!RELIEF.swell) return 0;
    const dx = x - eye[0],
      dz = z - eye[2],
      d = Math.hypot(dx, dz);
    if (d < 70 || d > 280) return 0;
    const b = Math.atan2(dx, -dz) / D2R;
    let up = 0;
    for (const s of S) {
      const q = (b - s.b + 0.5 * nz(d / 50, s.i * 3.3)) / s.w;
      if (Math.abs(q) > 2.2) continue;
      const prof = swellCrest(q, b, s.i, nz);
      const t = (d - s.d) / (s.d * 0.35);
      if (t < -1.6 || t > 1.5) continue;
      const e = s.e - 0.03 + (0.03 + s.a * RELIEF.swell * 0.75) * prof - 0.014 * (t < 0 ? -t * (0.7 + 0.3 * -t) : 0);
      const y = eye[1] + e * d - (t > 0 ? t * 12 : 0);
      const k = 2,
        m = Math.max(0, Math.min(1, 0.5 + (0.5 * (y - h)) / k));
      up = Math.max(
        up,
        ((y - h) * m + k * m * (1 - m)) * sm(2.2, 1.4, Math.abs(q)) * sm(-1.6, -1.1, t) * sm(1.5, 1, t),
      );
    }
    return Math.max(0, up);
  };
}

function carve(G, H, ramp, cover, lo, feat, apron) {
  const { n, st } = G;
  const B = G.make(),
    W = G.make(),
    RP = G.make();
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        x = G.x(i, j),
        z = G.z(i, j);
      const edge = sm(0, 0.06 * n, Math.min(i, j, n - 1 - i, n - 1 - j));
      let h = H(x, z);
      let r = ramp ? ramp(x, z, h) * edge : 0;
      r += shoulderAt(x, z, h + r) * edge;
      RP[k] = r;
      B[k] = h + r;
      W[k] = reach(x, z) * edge * (1 - onPeaks(x, z, h + 20));
    }
  const S1 = blur(blur(B, n, 14 / st), n, 14 / st),
    S2 = blur(blur(B, n, 60 / st), n, 60 / st);
  const cn = n / 2,
    CC = new Float32Array(cn * cn);
  for (let j = 0; j < cn; j++)
    for (let i = 0; i < cn; i++) {
      const k = (2 * j + 1) * n + 2 * i + 1;
      if (W[k] <= 0) continue;
      CC[j * cn + i] = cover(
        G.x(2 * i + 1, 2 * j + 1),
        G.z(2 * i + 1, 2 * j + 1),
        B[k],
        Math.hypot(S1[k + 1] - S1[k - 1], S1[k + n] - S1[k - n]) / (2 * st),
      );
    }
  const D = G.make(),
    RK = G.make(),
    FL = G.make(),
    CV = G.make(),
    SL = G.make(),
    TK = G.make(),
    GD = G.make().fill(1),
    DB = G.make(),
    AP = G.make(),
    OP = G.make();
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i,
        w = W[k];
      if (w <= 0) continue;
      const x = G.x(i, j),
        z = G.z(i, j),
        R = Math.hypot(x, z);
      const gu = (S1[k + 1] - S1[k - 1]) / (2 * st),
        gv = (S1[k + n] - S1[k - n]) / (2 * st);
      const bu = (S2[k + 1] - S2[k - 1]) / (2 * st),
        bv = (S2[k + n] - S2[k - n]) / (2 * st);
      let gx = RX * (gu + bu) + FX * (gv + bv),
        gz = RZ * (gu + bu) + FZ * (gv + bv);
      const sl = Math.hypot(gu, gv);
      SL[k] = sl;
      const shoulder = (S1[k] - S2[k]) / (8 + R * 0.02);
      const sc = 0.7 + R / 700;
      const zone = sm(-0.5, 0.3, nz(x / (220 * sc) + 40, z / (220 * sc)));
      const steep = sm(0.12, 0.5, sl);
      let h = 0,
        flow = 0,
        amp = 7 * sc * RELIEF.ribs * (0.55 + 0.7 * zone),
        fr = 1 / (95 * sc);
      const wx = x + 18 * sc * nz(x / 120, z / 120),
        wz = z + 18 * sc * nz(x / 120 + 9, z / 120);
      for (let o = 0; o < 3; o++) {
        if (1 / fr < st * 5) break;
        const l = Math.hypot(gx, gz) + 1e-4,
          s = sm(0.06, 0.4, l);
        const dx = (-gz / l) * s,
          dz = (gx / l) * s;
        erode(wx * fr + o * 7.3, wz * fr + o * 2.9, dx, dz);
        const e = EV < 0 ? -Math.pow(-EV, 1.6) * 1.4 : 0.7 * (1 - Math.pow(1 - Math.min(1, EV), 1.5));
        h += e * amp * s;
        const de = ED * amp * fr * 6.283 * 0.3 * s;
        gx += dx * de;
        gz += dz * de;
        flow += EV * (o === 0 ? 0.8 : 0.4) * s;
        amp *= 0.5;
        fr *= 2.2;
      }
      const crest = sm(0.2, 1.0, shoulder);
      h +=
        crest *
        (nz(x / (45 * sc) + 70, z / (45 * sc)) * 5 +
          (1 - Math.abs(nz(x / (24 * sc), z / (24 * sc) + 30)) * 2.4 - 0.4) * 2.5) *
        sc *
        RELIEF.ribs;
      const patch = nz(x / (60 * sc) + 90, z / (60 * sc)) + 0.55 * nz(x / (22 * sc), z / (22 * sc) + 60);
      const oc = Math.min(
        1,
        sm(0.18, 0.4, patch) * sm(0.25, 0.45, sl) * sm(-0.5, 0.2, shoulder) * sm(140, 220, R) * RELIEF.rock,
      );
      let rock = 0;
      if (oc > 0.01) {
        const band = (B[k] + x * 0.12 + z * 0.05 + 6 * sc * nz(x / 60, z / 60)) / (14 * sc),
          f = band - Math.floor(band);
        const step = (sm(0.55, 0.72, f) - f) * 6 * sc;
        const knob = sm(0.0, 0.5, flow + 0.6 * nz(x / (12 * sc), z / (12 * sc)));
        h += oc * (step * 0.7 + knob * 3.5 * sc);
        rock = Math.min(1, oc * 1.4) * Math.max(sm(0.48, 0.6, f) * (1 - sm(0.78, 0.92, f)), knob * 0.9);
      }
      const cv = bil(CC, cn, (i - 1) / 2, (j - 1) / 2);
      CV[k] = cv;
      const bare = 1 - sm(0.1, 0.6, cv);
      const nearK = 1 - sm(450, 800, R);
      h *= 1 + 0.5 * Math.max(bare * (1 - 0.6 * nearK), nearK * 0.5);
      const bk =
        Math.max(bare, nearK * 0.6) * sm(0.1, 0.3, sl) * sm(-0.2, 0.3, nz(x / (150 * sc) + 300, z / (150 * sc)));
      if (bk > 0.02) {
        const band = (B[k] + 10 * sc * nz(x / (90 * sc), z / (90 * sc) + 300)) / (16 * sc),
          f = band - Math.floor(band);
        h += bk * (sm(0.45, 0.9, f) - f) * 7 * sc * RELIEF.drift;
      }
      if (bare > 0.05 && R > 160) {
        const kn =
          sm(0.28, 0.45, nz(x / (16 * sc) + 200, z / (16 * sc)) + 0.3 * nz(x / (70 * sc), z / (70 * sc) + 200)) *
          bare *
          sm(0.15, 0.35, sl) *
          RELIEF.rock;
        h += kn * 3 * sc;
        rock = Math.max(rock, Math.min(1, kn * 1.2));
      }
      const open = (1 - 0.7 * cv * (1 - 0.7 * nearK)) * (1 - 0.4 * steep);
      if (open > 0.05) {
        const tw = nz(x / 150 + 3, z / 150) * 2;
        const a = (x * 0.8 + z * 0.6) / (22 * sc) + tw,
          c = (-x * 0.6 + z * 0.8) / (50 * sc) + tw * 0.5;
        const q = nz(a, c),
          q2 = nz(a * 2.1 + 5, c * 1.7);
        h += open * RELIEF.drift * ((q - 0.6 * Math.abs(q2) + 0.15) * 3.2) * sc;
      }
      const lim = 9 * sc + 4;
      h = lim * Math.tanh(h / lim);
      if (RELIEF.rock > 0) {
        const c = cragAt(x, z);
        h += c.h * RELIEF.rock;
        rock = Math.max(rock, Math.min(1, c.r * RELIEF.rock));
      }
      const hill = hillAt(x, z, B[k]);
      if (hill > 0) {
        const ap = apron ? apron(x, z, B[k]) : hill * sm(170, 210, B[k]);
        AP[k] = Math.max(ap, 0) * w * (1 - sm(300, 380, B[k]));
        const ac = RX * x + RZ * z,
          al = FX * x + FZ * z,
          wob = 30 * nz(al / 160, ac / 200);
        const r1 = 1 - Math.abs(nz((ac + wob) / 70, al / 260 + 5)) * 2.2,
          r2 = 1 - Math.abs(nz((ac + wob * 0.6) / 28 + 9, al / 110)) * 2.2;
        const rib = r1 * 0.7 + r2 * 0.4;
        const cut = (Math.min(rib, 0.8) - 0.75) * 16;
        h += (cut - h) * hill;
        const brk = nz(ac / 45 + 3, al / 35);
        rock +=
          (Math.max(0, Math.min(1, sm(0.25, 0.6, rib + brk * 0.5) * 0.8 * (0.35 + 0.65 * sm(150, 230, B[k])))) *
            RELIEF.rock -
            rock) *
          hill *
          Math.max(ap, 0.5 * sm(140, 200, B[k]));
        flow += (-Math.max(0, -rib) * 1.5 - flow) * hill;
      }
      const F = feat(x, z),
        fk = RELIEF.feat;
      let tk = 0,
        db = 0,
        op = Math.max(bare, nearK) * 0.6;
      if (F.q < 2 && fk > 0) {
        const q = F.q,
          inside = 1 - sm(0.75, 1.3, q),
          fw = Math.max(F.w, 8),
          dep = Math.min(16, 3 + fw * 0.22) * fk;
        const wob = nz(F.s / 60, F.c / 40 + 3) * fw * 0.25;
        const fur =
          nz((F.c + wob) / Math.max(st * 4, fw * 0.4), F.s / (fw * 3)) +
          0.5 * nz((F.c + wob) / Math.max(st * 3, fw * 0.2) + 7, F.s / (fw * 1.4));
        const prof = F.g ? Math.pow(Math.max(0, 1 - q / 1.3), 1.3) * 1.5 : 1 - sm(0.2, 1.2, q);
        const lev = Math.exp(-((q - 1.15) ** 2) / 0.06) * (F.g ? 0.3 : 1);
        const run = F.g ? 0.3 * sm(0.6, 1, F.u) : F.j ? 0 : sm(0.55, 0.85, F.u);
        const lobe = nz(F.c / (fw * 0.5) + 20, (F.s - Math.abs(F.c) * 0.5) / (fw * 0.3)),
          lump = nz(F.c / Math.max(st * 2.5, 5), F.s / Math.max(st * 2.5, 5) + 50);
        const fh =
          -dep * prof * (F.g ? 0.45 : 1) * (1 - 0.8 * run) +
          lev * dep * 0.3 +
          inside * fur * dep * (F.g ? 0.2 : 0.5) * (1 - 0.6 * run) +
          run * inside * (dep * 0.35 + (lobe * 0.4 + lump * 0.25) * dep);
        h = h * (1 - (F.g ? 0.55 : 0.75) * inside) + fh;
        rock *= 1 - 0.8 * inside * (1 - AP[k]);
        if (!F.g) {
          rock = Math.max(
            rock,
            inside * (1 - run) * sm(0.4, 0.55, nz(F.c / (fw * 0.35) + 80, F.s / (fw * 0.8))) * 0.8 * RELIEF.rock,
          );
          const ph = (F.s + F.c * 0.35 + 8 * nz(F.c / 30, 5.5)) / Math.max(60, fw * 2.6),
            fr = ph - Math.floor(ph);
          const led =
            sm(0.0, 0.05, fr) *
            (1 - sm(0.14, 0.24, fr)) *
            sm(-0.25, 0.1, nz(F.c / (fw * 0.6) + Math.floor(ph) * 3.7, 9.1)) *
            (1 - run) *
            sm(0.1, 0.25, F.u);
          rock = Math.max(rock, inside * led * RELIEF.rock);
          h += inside * led * 3 * fk;
        } else rock = Math.max(rock, (1 - sm(0.1, 0.3, q)) * sm(0.1, 0.4, nz(F.s / 25, 3.3)) * 0.7 * RELIEF.rock);
        flow = flow * (1 - inside) - inside * (0.3 + 0.5 * fur) * (F.g ? 0.3 : 1);
        tk = inside * (F.g ? 0.2 : 1);
        db = F.g ? 0.5 * inside : F.run;
        op = Math.max(op, inside);
      }
      if (F.bq < 2 && fk > 0) {
        const inside = 1 - sm(0.7, 1.4, F.bq),
          fw = Math.max(F.bw, 10);
        const flat = Math.max(-14, Math.min(14, (F.by - B[k]) * 0.55)) * fk;
        const dr = nz(F.bs / (fw * 1.6), F.bc / Math.max(st * 3, fw * 0.3) + 11);
        h = h * (1 - 0.7 * inside) + inside * (flat + dr * 3.5 * sc * fk);
        rock *= 1 - inside;
        op = Math.max(op, inside);
      }
      if (F.rq < 2 && fk > 0) {
        const fw = Math.max(F.rw, 8),
          edge = nz(F.rs / (fw * 1.2) + 31, F.rc / fw) * 0.35 + nz(F.rs / (fw * 0.35), F.rc / (fw * 0.5) + 8) * 0.2;
        const inside = 1 - sm(1.1, 1.9, F.rq + edge);
        const above = Math.max(-1, Math.min(1, (B[k] - F.yc) / (fw * 0.5 + 2)));
        const seg = nz(F.rs / (fw * 2.5) + 60, 1.7),
          seg2 = nz(F.rs / (fw * 0.6) + 70, F.rc / (fw * 0.8));
        h += inside * (above * 0.5 + 0.5) * Math.min(12, fw * 0.6) * fk * (0.7 + 0.5 * seg2);
        rock = Math.max(
          rock,
          Math.min(1, inside * 1.5 * (0.7 + 0.5 * sm(-0.5, 0.1, seg + seg2 * 0.4))) *
            (1 - 0.5 * tk) *
            (0.4 + 0.6 * sm(-0.3, 0.2, seg2 + seg * 0.5 + (1 - tk))) *
            RELIEF.rock,
        );
        op = Math.max(op, inside);
      }
      TK[k] = tk * w;
      DB[k] = db * w;
      OP[k] = op * w;
      if (h > 0) h *= 1 - 0.5 * sm(1700, 2100, R);
      D[k] = h * w * RELIEF.k * sm(lo, lo * 1.6, R);
      RK[k] = Math.min(1, rock) * w;
      FL[k] = flow * w;
    }
  return Object.assign(G, { B, W, D, RK, FL, CV, SL, RP, TK, GD, DB, AP, OP });
}

export const VALE = { on: false, grids: null, ms: 0 };

export function build(S, E, H, eye, cover, keepOut, track, tracks, apron) {
  const t0 = performance.now();
  const ramp0 = makeRamp(H, eye),
    swell = makeSwells(H, eye),
    feat = makeFeatures(tracks, H);
  const ramp = (x, z, h) => {
    const r = ramp0(x, z, h);
    return r + swell(x, z, h + r);
  };
  const far = carve(grid(640, 2880, -1440, 60), H, ramp, cover, 100, feat, apron);
  const near = carve(grid(640, 800, -400, 0), H, ramp, cover, 100, feat, apron);
  const mixAt = (x, z) => {
    const i = near.fi(x, z) / near.n,
      j = near.fj(x, z) / near.n;
    return sm(0.06, 0.16, Math.min(i, 1 - i, 1 - j)) * (j > 0 ? 1 : 0);
  };
  const get = (key, x, z) => {
    const m = mixAt(x, z);
    const f = m < 1 && far.inside(x, z) ? far.at(far[key], x, z) : 0;
    return m > 0 ? f + (near.at(near[key], x, z) - f) * m : f;
  };
  const delta = (x, z) => {
    if (x * x + z * z > 2700 * 2700) return 0;
    const d = get('D', x, z) + get('RP', x, z);
    return d && keepOut ? d * keepOut(x, z) : d;
  };
  Object.assign(VALE, { on: true, grids: [near, far], get, delta, mixAt, cover });
  VALE.ms = Math.round(performance.now() - t0);
  return VALE;
}

function sweep(Z, n, st, ux, uz, rise) {
  const C = new Float32Array(n * n).fill(-1e4),
    Dd = new Float32Array(n * n);
  const major = Math.abs(ux) > Math.abs(uz),
    mu = major ? ux : uz,
    nu = major ? uz : ux;
  const dir = mu > 0 ? -1 : 1,
    slope = nu / Math.abs(mu),
    len = st * Math.hypot(1, slope),
    drop = len * rise;
  const sa = major ? 1 : n,
    sb = major ? n : 1;
  for (let s = 1; s < n; s++) {
    const a = dir > 0 ? s : n - 1 - s,
      pa = (a - dir) * sa;
    for (let b = 0; b < n; b++) {
      const k = a * sa + b * sb,
        fb = b + slope;
      if (fb < 0 || fb > n - 1) continue;
      const b0 = Math.min(n - 2, fb | 0),
        t = fb - b0,
        k0 = pa + b0 * sb,
        k1 = k0 + sb;
      C[k] = Math.max(C[k0], Z[k0]) * (1 - t) + Math.max(C[k1], Z[k1]) * t - drop;
      const kk = t < 0.5 ? k0 : k1;
      Dd[k] = (Z[kk] >= C[kk] ? 0 : Dd[kk]) + len;
    }
  }
  return { C, Dd };
}
const b8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const enc = (g) => 0.5 + 0.5 * Math.sign(g) * Math.sqrt(Math.min(1, Math.abs(g) / 3));

export function bake(H, sun, trees, shared) {
  const t0 = performance.now();
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    ux = (sun[0] * RX + sun[2] * RZ) / hl,
    uz = (sun[0] * FX + sun[2] * FZ) / hl,
    rise = sun[1] / hl;
  const out = [];
  for (const G of VALE.grids) {
    const { n, st } = G,
      N = n * n,
      CAN = G.make(),
      CH = G.make();
    if (!G.Z) {
      G.Z = G.make();
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const k = j * n + i;
          G.Z[k] = H(G.x(i, j), G.z(i, j)) + G.D[k] * (1 - G.GD[k]);
        }
    }
    const Z = G.Z;
    const each = !!(trees && trees.each);
    if (trees && trees.length) {
      for (const t of trees) {
        const fi = G.fi(t.x, t.z),
          fj = G.fj(t.x, t.z),
          r = Math.max(t.r, st * 0.8) / st;
        if (fi < -r || fj < -r || fi > n + r || fj > n + r) continue;
        const gain = Math.min(1, (t.r / st / r) ** 2 + 0.35);
        for (let j = Math.max(0, Math.floor(fj - r)); j <= Math.min(n - 1, Math.ceil(fj + r)); j++)
          for (let i = Math.max(0, Math.floor(fi - r)); i <= Math.min(n - 1, Math.ceil(fi + r)); i++) {
            const q = Math.hypot(i - fi, j - fj) / r;
            if (q >= 1) continue;
            const k = j * n + i,
              c = t.w * gain * (1 - sm(0.45, 1, q));
            CAN[k] = 1 - (1 - CAN[k]) * (1 - c);
            const hh = t.h * (1 - (each ? 0.8 : 0.6) * q) * Math.min(1, t.w * 1.5);
            if (hh > CH[k]) CH[k] = hh;
          }
      }
      if (shared && !each)
        for (let k = 0; k < N; k++) {
          const c = G.CV[k] * shared;
          if (c > CAN[k]) {
            CAN[k] = c;
            CH[k] = Math.max(CH[k], 12 * sm(0.2, 0.8, c));
          }
        }
    } else
      for (let k = 0; k < N; k++) {
        CAN[k] = G.CV[k];
        CH[k] = 13 * sm(0.2, 0.8, G.CV[k]);
      }
    const ZC = G.make();
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        ZC[k] = Z[k] + (CH[k] > 0.5 ? (each ? CH[k] : CH[k] * (0.65 + 0.5 * nz((i * st) / 11, (j * st) / 11))) : 0);
      }
    const T = (G.T ||= sweep(Z, n, st, ux, uz, rise));
    const K = sweep(ZC, n, st, ux, uz, Math.max(rise, each ? 0.3 : 0.16));
    const CS = blur(CAN, n, 6 / st),
      CW = blur(blur(CAN, n, 16 / st), n, 16 / st);
    const Z1 = (G.Z1 ||= blur(Z, n, 6 / st + 1)),
      Z2 = (G.Z2 ||= blur(blur(Z, n, 30 / st), n, 30 / st));
    const q = 4,
      m = n / q,
      SKY = G.SKY || new Float32Array(m * m),
      dirs = [...Array(8)].map((_, d) => [Math.cos(d * 0.785 + 0.3), Math.sin(d * 0.785 + 0.3)]);
    if (!G.SKY)
      for (let j = 0; j < m; j++)
        for (let i = 0; i < m; i++) {
          const ci = i * q + 2,
            cj = j * q + 2,
            h0 = Z[cj * n + ci];
          let occ = 0;
          for (const [dx, dy] of dirs) {
            let mx = 0;
            for (let s = 2; s < 160 / st + 8; s *= 1.7) {
              const v = (bil(Z, n, ci + dx * s, cj + dy * s) - h0) / (s * st);
              if (v > mx) mx = v;
            }
            occ += (mx * mx) / (1 + mx * mx);
          }
          SKY[j * m + i] = 1 - occ / 8;
        }
    G.SKY = SKY;
    const A = new Uint8Array(N * 4),
      Bm = new Uint8Array(N * 4),
      Cm = new Uint8Array(N * 4),
      Dm = new Uint8Array(N * 4);
    const D1 = (G.D1 ||= blur(blur(G.D, n, 20 / st + 1), n, 20 / st + 1));
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i,
          i0 = i > 0 ? k - 1 : k,
          i1 = i < n - 1 ? k + 1 : k,
          j0 = j > 0 ? k - n : k,
          j1 = j < n - 1 ? k + n : k;
        const gu = (Z[i1] - Z[i0]) / ((i1 - i0) * st),
          gv = (Z[j1] - Z[j0]) / (((j1 - j0) / n) * st);
        const pen = Math.max(st * 0.5, T.Dd[k] * 0.012);
        const vis = sm(-pen, pen, Z[k] + st * 0.25 - T.C[k]);
        const sky = bil(SKY, m, i / q - 0.5, j / q - 0.5);
        const cvx = ((Z[k] - Z1[k]) / (st * 1.2 + 1.5)) * 0.5 + ((Z[k] - Z2[k]) / 14) * 0.8;
        const ao = Math.max(0.3, Math.min(1, sky * 1.1 + Math.min(0, cvx) * 0.3));
        const kp = Math.max(each ? 0.6 : 1, K.Dd[k] * (each ? 0.04 : 0.06));
        const tsh =
          (1 - sm(-kp, kp, Z[k] + 0.5 - K.C[k])) *
          (1 - (each ? sm(30, 90, K.Dd[k]) : sm(40, 160, K.Dd[k]))) *
          sm(0.3, 2, K.C[k] - T.C[k]);
        A[k * 4] = b8(enc(RX * gu + FX * gv));
        A[k * 4 + 1] = b8(enc(RZ * gu + FZ * gv));
        A[k * 4 + 2] = b8(vis);
        A[k * 4 + 3] = b8(ao);
        const x = G.x(i, j),
          z = G.z(i, j),
          R = Math.hypot(x, z);
        const w = Math.max(G.W[k], 0) * (G.W[k] > 0 ? rimFade(x, z, R) : 1),
          ap = G.AP[k],
          keepC = 1 - ap;
        const du = (G.D[i1] - G.D[i0]) / ((i1 - i0) * st),
          dv = (G.D[j1] - G.D[j0]) / (((j1 - j0) / n) * st);
        const calm = 0.55 + 0.45 * sm(700, 1100, R);
        const turn = -(du * ux + dv * uz) * calm,
          bump = ((G.D[k] - D1[k]) / (2 + R / 400)) * calm;
        Dm[k * 4] = b8(0.5 + Math.max(-0.5, Math.min(0.5, turn * 1.1 + bump * 0.12)));
        Dm[k * 4 + 1] = b8(0.5 + Math.max(-0.5, Math.min(0.5, bump * 0.22 + dv * 0.5)));
        Dm[k * 4 + 2] = b8(G.DB[k]);
        Dm[k * 4 + 3] = b8(ap);
        Bm[k * 4] = b8(G.RK[k]);
        Bm[k * 4 + 1] = b8(
          keepC *
            (each ? sm(0.3, 0.85, CS[k]) * 0.9 + CAN[k] * 0.1 * sm(0.2, 0.5, CS[k]) : CAN[k] * 0.55 + CS[k] * 0.9) *
            sm(each ? 90 : 110, each ? 150 : 170, R) *
            (1 - 0.8 * G.RK[k]),
        );
        Bm[k * 4 + 2] = b8(0.5 + cvx * 0.5);
        Bm[k * 4 + 3] = b8(w);
        Cm[k * 4] = b8(tsh * (1 - 0.6 * ap));
        Cm[k * 4 + 1] = b8(CW[k] * 1.3 * keepC);
        Cm[k * 4 + 2] = b8(-G.FL[k]);
        Cm[k * 4 + 3] = b8(G.TK[k]);
      }
    out.push([A, Bm, Cm, Dm]);
  }
  VALE.bakeMs = Math.round(performance.now() - t0);
  return out;
}
