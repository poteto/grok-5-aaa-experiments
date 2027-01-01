import { rng, clamp, lerp, smoothstep } from '../../engine/math.js';
import { makeNoise } from '../../engine/noise.js';
import { ROUTE_SHIFT, FOX_PATH, baseHeight, FOX_TRACK, DURATION } from '../../world/layout.js';
import * as camMod from '../../world/camera.js';

const M_GRASS = 0,
  M_WOOD = 1,
  M_SNOW = 2,
  M_SEED = 3;
const TAU = Math.PI * 2,
  GOLDEN = 2.39996;
let MAXREC = 300000,
  keepHead = 0.22,
  strands = null;
let WINDX = 0.8,
  WINDZ = 0.6;
const [OX, OZ] = ROUTE_SHIFT;
const TRACK_CLEAR = 0.35;

const X0 = -18 + OX,
  Z0 = -18 + OZ,
  CELL = 0.25,
  NX = 152,
  NZ = 128,
  NC = NX * NZ;
const BX0 = -16 + OX,
  BX1 = 18 + OX,
  BZ0 = -16 + OZ,
  BZ1 = 12 + OZ;

let D, n, pid, R, N, H;
let gH, gCeil, gTrack, gCan, gMoist, gView, gLeanX, gLeanZ, gLodge, gTrunk, gLX, gLZ;
let P = new Float64Array(3 * 64);
let S = new Float64Array(3 * 64);

let px0, py0, pz0, gsx, gsz, lod, lx, lz, snowAmt;

const rnd = () => R();
const rr = (a, b) => a + (b - a) * R();
const gs = () => (R() + R() + R() - 1.5) * 2;
const tail = (med, sig, lo, hi) => clamp(med * Math.exp(sig * R.gauss()), lo, hi);
const ground = (x, z) => py0 + gsx * (x - px0) + gsz * (z - pz0);

function emit(ax, ay, az, ra, bx, by, bz, rb, cr, cg, cb, mat, sway, op) {
  if (n >= MAXREC) return;
  const o = n++ << 4,
    d = D;
  d[o] = ax;
  d[o + 1] = ay;
  d[o + 2] = az;
  d[o + 3] = ra;
  d[o + 4] = bx;
  d[o + 5] = by;
  d[o + 6] = bz;
  d[o + 7] = rb;
  d[o + 8] = cr;
  d[o + 9] = cg;
  d[o + 10] = cb;
  d[o + 11] = ay - py0;
  d[o + 12] = mat;
  d[o + 13] = sway;
  d[o + 14] = pid;
  d[o + 15] = op;
}
const snow = (ax, ay, az, ra, bx, by, bz, rb, sway, op = 1) =>
  emit(ax, ay, az, ra, bx, by, bz, rb, 0.82, 0.85, 0.9, M_SNOW, sway, op);

function ci(x, z) {
  let i = ((x - X0) / CELL) | 0,
    j = ((z - Z0) / CELL) | 0;
  i = i < 0 ? 0 : i >= NX ? NX - 1 : i;
  j = j < 0 ? 0 : j >= NZ ? NZ - 1 : j;
  return j * NX + i;
}
function bil(g, x, z) {
  let fx = clamp((x - X0) / CELL - 0.5, 0, NX - 1.001),
    fz = clamp((z - Z0) / CELL - 0.5, 0, NZ - 1.001);
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = j * NX + i;
  const a = g[k],
    b = g[k + 1],
    c = g[k + NX],
    d = g[k + NX + 1];
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
const cx = (k) => X0 + ((k % NX) + 0.5) * CELL,
  cz = (k) => Z0 + (((k / NX) | 0) + 0.5) * CELL;
function blur(g, r) {
  const t = new Float32Array(NC),
    o = new Float32Array(NC);
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      let s = 0,
        c = 0;
      for (let q = -r; q <= r; q++) {
        const a = i + q;
        if (a >= 0 && a < NX) {
          s += g[j * NX + a];
          c++;
        }
      }
      t[j * NX + i] = s / c;
    }
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      let s = 0,
        c = 0;
      for (let q = -r; q <= r; q++) {
        const a = j + q;
        if (a >= 0 && a < NZ) {
          s += t[a * NX + i];
          c++;
        }
      }
      o[j * NX + i] = s / c;
    }
  return o;
}
function stamp(g, x, z, rad, fn) {
  const i0 = Math.max(0, ((x - rad - X0) / CELL) | 0),
    i1 = Math.min(NX - 1, ((x + rad - X0) / CELL) | 0);
  const j0 = Math.max(0, ((z - rad - Z0) / CELL) | 0),
    j1 = Math.min(NZ - 1, ((z + rad - Z0) / CELL) | 0);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const dx = X0 + (i + 0.5) * CELL - x,
        dz = Z0 + (j + 0.5) * CELL - z;
      fn(g, j * NX + i, dx, dz);
    }
}

const FG_FLOOR = 0.05;
let CAMS;
function sweep(ex, ey, ez, fx, fz, fy, l0, l1, aim) {
  const vx = fx - ex,
    vz = fz - ez,
    L = Math.hypot(vx, vz);
  if (L < 0.5 || L > 60) return;
  const ux = vx / L,
    uz = vz / L,
    rx = -uz,
    rz = ux;
  const span = l1 - l0,
    m = Math.max(1, Math.ceil(span / 0.15));
  const steps = Math.ceil(L / 0.12);
  for (let a = 0; a <= m; a++) {
    const l = l0 + (span * a) / m,
      tx = fx + rx * l - ex,
      tz = fz + rz * l - ez,
      ty = fy + aim - ey;
    for (let s = 2; s <= steps; s++) {
      const u = s / steps,
        x = ex + tx * u,
        z = ez + tz * u;
      const i = Math.floor((x - X0) / CELL),
        j = Math.floor((z - Z0) / CELL);
      if (i < 0 || j < 0 || i >= NX || j >= NZ) continue;
      const k = j * NX + i,
        y = ey + ty * u;
      if (y < gCeil[k]) gCeil[k] = y;
    }
  }
}

function buildSightlines(track) {
  gCeil = new Float32Array(NC).fill(1e9);
  gView = new Float32Array(NC);
  const cams = [];
  for (let i = 0; i <= 80; i++) {
    const t = (DURATION * i) / 80;
    let c;
    try {
      c = camMod.authoredCamera(t);
    } catch (e) {
      break;
    }
    if (!c || !c.position) break;
    const [ex, ey, ez] = c.position,
      vx = c.target[0] - ex,
      vz = c.target[2] - ez,
      L = Math.hypot(vx, vz);
    const th = Math.tan(((c.fovY || 8) * Math.PI) / 360),
      hw = (th * 16) / 9;
    let b = null;
    try {
      b = camMod.cameraFoxBox ? camMod.cameraFoxBox(t) : null;
    } catch (e) {
      b = null;
    }
    if (!b || !isFinite(b[0])) b = [0.25, 0.35, 0.75, 0.75];
    cams.push({
      t,
      ex,
      ey,
      ez,
      ux: vx / L,
      uz: vz / L,
      L,
      hw,
      th,
      slope: (c.target[1] - ey) / L,
      tx: c.target[0],
      tz: c.target[2],
      b,
    });
  }
  if (!cams.length)
    cams.push({
      ex: -2.8,
      ey: H(-2.8, 13) + 0.5,
      ez: 13,
      ux: 0.14,
      uz: -0.99,
      L: 13,
      hw: 0.1,
      th: 0.06,
      t: 0,
      slope: -0.01,
      tx: -1,
      tz: 0,
      b: [0.2, 0.35, 0.7, 0.75],
    });
  CAMS = cams;
  const AIM = 0.05;
  for (let i = 0; i < cams.length; i += 1) {
    const c = cams[i],
      w = 2 * c.hw * c.L;
    const p = cams[i - 1];
    if (
      p &&
      i < cams.length - 1 &&
      Math.abs(p.tx - c.tx) + Math.abs(p.tz - c.tz) + Math.abs(p.ex - c.ex) < 0.05 &&
      Math.abs(p.b[0] - c.b[0]) < 0.02
    )
      continue;
    sweep(c.ex, c.ey, c.ez, c.tx, c.tz, H(c.tx, c.tz), (c.b[0] - 0.5) * w - 0.45, (c.b[2] - 0.5) * w + 0.45, AIM);
  }
  let lastX = 1e9,
    lastZ = 1e9;
  const pts = resample(track, 0.4);
  for (const [x, z] of pts) {
    if (Math.hypot(x - lastX, z - lastZ) < 0.39) continue;
    lastX = x;
    lastZ = z;
    let best = 1e9;
    const ds = cams.map((c) => {
      const d = Math.hypot(c.tx - x, c.tz - z);
      if (d < best) best = d;
      return d;
    });
    const used = [];
    for (let i = 0; i < cams.length; i++) {
      if (ds[i] > best + 0.8) continue;
      const c = cams[i];
      if (used.some((u) => Math.hypot(u.ex - c.ex, u.ez - c.ez) < 0.75)) continue;
      used.push(c);
      sweep(c.ex, c.ey, c.ez, x, z, H(x, z), -0.75, 0.75, AIM);
      if (used.length > 3) break;
    }
  }
  const sub = cams.filter((_, i) => i % 3 === 0);
  for (let k = 0; k < NC; k++) {
    const x = cx(k),
      z = cz(k);
    let v = 0;
    for (const c of sub) {
      const dx = x - c.ex,
        dz = z - c.ez,
        d = dx * c.ux + dz * c.uz;
      if (d < 0.5) continue;
      const off = Math.abs(dx * c.uz - dz * c.ux) - d * c.hw;
      const inf = 1 - smoothstep(-0.1, 1.0, off);
      if (inf <= 0) continue;
      const dep = d < c.L ? 0.4 + 0.6 * smoothstep(c.L * 0.25, c.L * 0.55, d) : 0.45 + 0.55 * Math.exp(-(d - c.L) / 10);
      v = Math.max(v, inf * dep) + inf * dep * 0.01;
    }
    gView[k] = Math.min(1, v);
  }
  const c2 = new Float32Array(NC);
  for (let k = 0; k < NC; k++) c2[k] = Math.min(4, Math.max(FG_FLOOR, gCeil[k] - gH[k]));
  const c3 = new Float32Array(NC);
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      let m = 4;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const ii = i + a,
            jj = j + b;
          if (ii < 0 || jj < 0 || ii >= NX || jj >= NZ) continue;
          const v = c2[jj * NX + ii];
          if (v < m) m = v;
        }
      c3[j * NX + i] = m;
    }
  gCeil = c3;
}
function resample(track, step) {
  const out = [track[0]];
  for (let i = 1; i < track.length; i++) {
    const [ax, az] = track[i - 1],
      [bx, bz] = track[i],
      L = Math.hypot(bx - ax, bz - az),
      m = Math.max(1, Math.ceil(L / step));
    for (let s = 1; s <= m; s++) out.push([ax + ((bx - ax) * s) / m, az + ((bz - az) * s) / m]);
  }
  return out;
}
const ceilAt = (x, z) => gCeil[ci(x, z)];
function ceilNear(x, z, r) {
  return Math.min(ceilAt(x, z), ceilAt(x + r, z), ceilAt(x - r, z), ceilAt(x, z + r), ceilAt(x, z - r));
}

function buildFields(trees, track) {
  gH = new Float32Array(NC);
  for (let k = 0; k < NC; k++) gH[k] = H(cx(k), cz(k));
  gTrack = new Float32Array(NC).fill(9);
  const tp = resample(track, 0.08);
  for (const [x, z] of tp)
    stamp(gTrack, x, z, 2.5, (g, k, dx, dz) => {
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < g[k]) g[k] = d;
    });
  const can = new Float32Array(NC);
  gTrunk = new Float32Array(NC).fill(9);
  gLX = new Float32Array(NC);
  gLZ = new Float32Array(NC);
  for (const t of trees) {
    const cr = clamp(t.crownR, 0.3, 7),
      w = clamp(t.h / 12, 0.12, 1);
    stamp(can, t.x, t.z, cr * 1.8, (g, k, dx, dz) => {
      const d2 = (dx * dx + dz * dz) / (cr * cr),
        e = Math.exp(-d2 * 1.3) * w,
        d = Math.sqrt(dx * dx + dz * dz) + 0.3;
      g[k] += e;
      gLX[k] += (dx / d) * e;
      gLZ[k] += (dz / d) * e;
    });
    stamp(gTrunk, t.x, t.z, t.r + 1.5, (g, k, dx, dz) => {
      const d = Math.sqrt(dx * dx + dz * dz) - t.r;
      if (d < g[k]) g[k] = d;
    });
  }
  gCan = new Float32Array(NC);
  for (let k = 0; k < NC; k++) gCan[k] = 1 - Math.exp(-can[k] * 1.1);
  const h1 = blur(blur(gH, 6), 6),
    h2 = blur(gH, 2);
  gMoist = new Float32Array(NC);
  gLeanX = new Float32Array(NC);
  gLeanZ = new Float32Array(NC);
  gLodge = new Float32Array(NC);
  let sd = 0;
  for (let k = 0; k < NC; k++) {
    const d = h2[k] - h1[k];
    sd += d * d;
  }
  sd = Math.sqrt(sd / NC) + 0.004;
  const wa = Math.atan2(WINDZ, WINDX);
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        x = cx(k),
        z = cz(k);
      const hol = clamp((h1[k] - h2[k]) / sd, -2.5, 2.5);
      const wx = N.fbm2(x * 0.11 + 5, z * 0.11, 2) * 3;
      const st = N.fbm2((x + wx) * 0.16, (z - wx) * 0.38 + 9, 3);
      gMoist[k] = 0.45 * hol + 1.9 * st;
      const ia = Math.max(i - 4, 0),
        ib = Math.min(i + 4, NX - 1),
        ja = Math.max(j - 4, 0),
        jb = Math.min(j + 4, NZ - 1);
      const sx = clamp(((h2[j * NX + ib] - h2[j * NX + ia]) / ((ib - ia) * CELL)) * 8, -1, 1);
      const sz = clamp(((h2[jb * NX + i] - h2[ja * NX + i]) / ((jb - ja) * CELL)) * 8, -1, 1);
      const a = wa + 1.1 * N.fbm2(x * 0.12 + 40, z * 0.12, 2);
      const expo = 1 - 0.6 * gCan[k];
      const mag = expo * (0.55 + 0.6 * N.fbm2(x * 0.3, z * 0.3 + 70, 2));
      gLeanX[k] = Math.cos(a) * mag - sx * 0.5;
      gLeanZ[k] = Math.sin(a) * mag - sz * 0.5;
      gLodge[k] = smoothstep(-0.15, 0.35, N.fbm2(x * 0.33 + 11, z * 0.33 - 3, 3)) * (0.4 + 0.6 * expo);
    }
  gLX = blur(gLX, 3);
  gLZ = blur(gLZ, 3);
}

const STRAW = [0.42, 0.37, 0.295],
  GREY = [0.28, 0.255, 0.225],
  OCHRE = [0.35, 0.285, 0.2],
  BLEACH = [0.52, 0.48, 0.415],
  ROT = [0.17, 0.145, 0.12],
  RUSSET = [0.26, 0.2, 0.16],
  FAWN = [0.36, 0.315, 0.26];
function mixc(o, a, b, t, s = 1) {
  o[0] = (a[0] + (b[0] - a[0]) * t) * s;
  o[1] = (a[1] + (b[1] - a[1]) * t) * s;
  o[2] = (a[2] + (b[2] - a[2]) * t) * s;
  return o;
}

let pN;
function bend(x, y, z, dx, dy, dz, L, segs, droop, wx, wz, kinkAt, kinkAmt, wig) {
  const ds = L / segs;
  let m = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
  dx *= m;
  dy *= m;
  dz *= m;
  const ki = kinkAt > 0 ? Math.max(1, Math.min(segs - 1, Math.round(kinkAt * segs))) : -1;
  let cxw = gs(),
    czw = gs();
  P[0] = x;
  P[1] = y;
  P[2] = z;
  for (let i = 0; i < segs; i++) {
    const u = (i + 0.5) / segs;
    if (i === ki) {
      let hx = dx + wx * 1.5 + gs() * 0.3,
        hz = dz + wz * 1.5 + gs() * 0.3;
      const hm = 1 / (Math.sqrt(hx * hx + hz * hz) + 1e-6);
      const th = Math.acos(clamp(dy, -1, 1)) + kinkAmt;
      dx = hx * hm * Math.sin(th);
      dz = hz * hm * Math.sin(th);
      dy = Math.cos(th);
    }
    const f = (droop / segs) * (0.5 + 1.1 * u);
    const hor = Math.sqrt(dx * dx + dz * dz);
    dy -= f * (0.35 + hor) * (dy < -0.7 ? 0.3 : 1);
    const w = 1.2 / segs;
    dx += wx * w + (cxw * wig) / segs;
    dz += wz * w + (czw * wig) / segs;
    if (wig > 0) {
      cxw += gs() * 0.6;
      czw += gs() * 0.6;
    }
    m = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
    dx *= m;
    dy *= m;
    dz *= m;
    let nx = x + dx * ds,
      ny = y + dy * ds,
      nz = z + dz * ds;
    if (i > 0 || dy < 0) {
      const g = ground(nx, nz) + 0.004;
      if (ny < g) {
        ny = Math.max(g - 0.006, Math.min(g, y * 0.5 + g * 0.5));
        dy = Math.max(dy, -0.02);
        const hm = Math.sqrt(1 - dy * dy) / (Math.sqrt(dx * dx + dz * dz) + 1e-6);
        dx *= hm;
        dz *= hm;
        nx = x + dx * ds;
        nz = z + dz * ds;
      }
    }
    x = nx;
    y = ny;
    z = nz;
    P[i * 3 + 3] = x;
    P[i * 3 + 4] = y;
    P[i * 3 + 5] = z;
  }
  pN = segs + 1;
  return segs;
}

function pipe(r0, r1, col, mat, sway, s0, dark, op, taperPow) {
  const segs = pN - 1;
  let ra = r0;
  for (let i = 0; i < segs; i++) {
    const u = (i + 1) / segs,
      um = (i + 0.5) / segs;
    const rb = r0 + (r1 - r0) * (taperPow ? u * u : u);
    const g = 1 - dark * (1 - smoothstep(0, 0.55, um));
    const o = i * 3;
    const sw = s0 + sway * Math.pow(i / (segs - 1), 1.5);
    emit(
      P[o],
      P[o + 1],
      P[o + 2],
      ra,
      P[o + 3],
      P[o + 4],
      P[o + 5],
      rb,
      col[0] * g,
      col[1] * g,
      col[2] * (g * (0.92 + 0.08 * um)),
      mat,
      sw,
      op,
    );
    ra = rb;
  }
}

function catchSnow(prob, sw, thick) {
  if (R() > prob * snowAmt) return;
  const segs = pN - 1,
    i = Math.min(segs - 1, (R() * segs) | 0),
    o = i * 3;
  const ax = P[o],
    ay = P[o + 1],
    az = P[o + 2],
    dx = P[o + 3] - ax,
    dy = P[o + 4] - ay,
    dz = P[o + 5] - az;
  const L = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (Math.abs(dy) > 0.6 * L) return;
  const a = rr(0.1, 0.5),
    b = Math.min(1, a + rr(0.2, 0.5)),
    m = (a + b) / 2,
    t = thick * rr(0.6, 1.3);
  const mx = ax + dx * m,
    my = ay + dy * m + t * 0.7,
    mz = az + dz * m;
  snow(ax + dx * a, ay + dy * a + t * 0.4, az + dz * a, t * 0.3, mx, my, mz, t, sw);
  snow(mx, my, mz, t, ax + dx * b, ay + dy * b + t * 0.4, az + dz * b, t * 0.3, sw);
}

const segsFor = (L, k, curve = 0.8) =>
  Math.max(2, Math.min(14, Math.round((2 + L * 8 + Math.abs(curve) * 3.5) * k * (0.5 + 0.5 * lod))));

export function growPlants({ seed = 1, height, list = [], max = 16000 } = {}) {
  const keepM = MAXREC,
    keepH = keepHead,
    out = [],
    ranges = [];
  MAXREC = max;
  N = makeNoise((seed * 131 + 17) >>> 0);
  H = height || baseHeight;
  D = new Float32Array(MAXREC * 16);
  n = 0;
  pid = 0;
  strands = out;
  gH = new Float32Array(NC);
  gCan = new Float32Array(NC);
  for (const [i, q] of list.entries()) {
    const n0 = n,
      x = q.x,
      z = q.z,
      hgt = q.hgt ?? 0.25,
      vig = q.vig ?? 0.8;
    R = rng((seed * 7919 + 211 + (q.salt ?? i) * 104729) >>> 0);
    px0 = x;
    pz0 = z;
    py0 = H(x, z);
    gsx = (H(x + 0.15, z) - H(x - 0.15, z)) / 0.3;
    gsz = (H(x, z + 0.15) - H(x, z - 0.15)) / 0.3;
    lod = 1;
    snowAmt = q.snow ?? 0.6;
    keepHead = q.heads ?? 0.5;
    [lx, lz] = q.lean || [WINDX * 0.5, WINDZ * 0.5];
    for (let a = -3; a <= 3; a++)
      for (let b = -3; b <= 3; b++) {
        const k = ci(x + a * CELL, z + b * CELL);
        gH[k] = H(cx(k), cz(k));
      }
    if (q.kind === 'forb') forb({ ...forbGenome(), ...q.over }, vig, q.hmax ?? 0.5, hgt);
    else grassPlant({ ...genome(q.type ?? 1), ...q.over }, vig, q.hmax ?? 0.5, q.lodge ?? 0.1, hgt, 0);
    ranges.push([n0, n - n0]);
    pid++;
  }
  bakeVisibility();
  const data = D.slice(0, n * 16);
  D = null;
  strands = null;
  MAXREC = keepM;
  keepHead = keepH;
  return { data, count: n, ranges, strands: out };
}

const col1 = [0, 0, 0],
  col2 = [0, 0, 0];
function blade(x, z, L, r, az, tilt, droop, push, G, lodge) {
  if (strands) strands.push(n);
  const y = ground(x, z) - 0.015;
  const st = Math.sin(tilt),
    dx = Math.cos(az) * st + lx * push * 0.5,
    dz = Math.sin(az) * st + lz * push * 0.5;
  const kink = R() < G.kink * (0.6 + lodge);
  const segs = Math.max(3, segsFor(L, 1, droop * (1 + lodge)));
  const len = kink && R() < 0.25 ? L * rr(0.5, 0.8) : L;
  bend(
    x,
    y,
    z,
    dx,
    Math.cos(tilt),
    dz,
    len,
    segs,
    droop * (1 + lodge * 1.3),
    lx * push + gs() * 0.2,
    lz * push + gs() * 0.2,
    kink ? rr(0.3, 0.7) : 0,
    rr(0.5, 1.3),
    0.12,
  );
  const v = rr(0.82, 1.12) * (1 - lodge * 0.08);
  const q = R();
  if (q < 0.22) mixc(col1, G.a, GREY, rr(0.4, 1), v);
  else if (q < 0.4) mixc(col1, G.a, BLEACH, rr(0.3, 0.8), v);
  else mixc(col1, G.a, G.b, R(), v);
  const sw = Math.min(0.05, 0.004 + 0.05 * L * (1 - lodge * 0.7));
  pipe(r / Math.sqrt(Math.max(lod, 0.5)), r * 0.3, col1, M_GRASS, sw, 0, 0.35, 1, 1);
  catchSnow(0.015, sw * 0.6, 0.0028);
}

const Q = new Float64Array(3 * 16);
function culm(x, z, L, G, lodge, az) {
  if (strands) strands.push(n);
  const y = ground(x, z) - 0.015,
    r = clamp(0.0009 + L * 0.0011, 0.0009, 0.002);
  const tilt = rr(0.03, 0.25) + lodge * 0.6;
  const fate = R(),
    broken = fate < 0.1,
    kinked = !broken && fate < 0.2 + lodge * 0.3;
  const len = broken ? L * rr(0.25, 0.7) : L;
  const push = rr(0.3, 0.9) + lodge;
  const droop = G.head === 2 ? rr(0.15, 0.6) : G.head === 0 ? rr(0.7, 1.9) : 0.3 + 1.4 * R() * R() + 0.2;
  const segs = Math.max(4, segsFor(len, 1, droop * (1 + lodge) + 0.3));
  bend(
    x,
    y,
    z,
    Math.cos(az) * tilt + lx * 0.15,
    1,
    Math.sin(az) * tilt + lz * 0.15,
    len,
    segs,
    droop * (1 + lodge),
    lx * push,
    lz * push,
    kinked ? rr(0.35, 0.75) : 0,
    rr(0.8, 1.9),
    0.1,
  );
  const v = rr(0.85, 1.15);
  mixc(col2, G.a, FAWN, rr(0.2, 0.6), v);
  const sw = Math.min(0.06, 0.055 * len) * (kinked ? 0.5 : 1);
  const hasHead = !broken && !kinked && R() < keepHead;
  const headL = hasHead ? clamp(L * G.hl * 0.7 * rr(0.7, 1.15), 0.025, 0.12) : 0;
  pipe(r * 1.1, broken ? r * 0.8 : r * (hasHead ? 0.7 : 0.45), col2, M_GRASS, sw, 0, 0.3, 1, 0);
  catchSnow(0.03, sw * 0.6, 0.0025);
  let ex = P[segs * 3],
    ey = P[segs * 3 + 1],
    ez = P[segs * 3 + 2];
  let tx = ex - P[segs * 3 - 3],
    ty = ey - P[segs * 3 - 2],
    tz = ez - P[segs * 3 - 1];
  const tm = 1 / Math.sqrt(tx * tx + ty * ty + tz * tz);
  tx *= tm;
  ty *= tm;
  tz *= tm;
  const nl = lod < 0.6 ? (R() < 0.5 ? 1 : 0) : (R() * 2.6) | 0;
  for (let i = 0; i < nl; i++) {
    const k = 1 + ((R() * (segs - 2)) | 0),
      sx = P[k * 3],
      sy = P[k * 3 + 1],
      sz = P[k * 3 + 2];
    for (let q = 0; q < (segs + 1) * 3; q++) S[q] = P[q];
    const a = R() * TAU,
      ll = clamp(L * rr(0.15, 0.35), 0.05, 0.3);
    bend(
      sx,
      sy,
      sz,
      Math.cos(a),
      rr(0.3, 1.4),
      Math.sin(a),
      ll,
      lod > 0.6 ? 6 : 3,
      rr(0.8, 1.8),
      lx * 0.5,
      lz * 0.5,
      R() < 0.5 ? rr(0.3, 0.6) : 0,
      rr(0.5, 1.2),
      0.2,
    );
    pipe(r * 1.15, 0.0004, col2, M_GRASS, 0.008, sw * Math.pow((k - 1) / (segs - 1), 1.5), 0.1, 1, 1);
    for (let q = 0; q < (segs + 1) * 3; q++) P[q] = S[q];
  }
  if (!headL) return;
  const kind = G.head,
    lossy = ((kind === 2 ? 0.2 : kind === 0 ? 0.9 : 0.6) / 5) * rr(0.6, 1.3);
  let dx = tx,
    dy = ty,
    dz = tz;
  const hn = 5,
    ds = headL / hn;
  Q[0] = ex;
  Q[1] = ey;
  Q[2] = ez;
  mixc(col1, col2, G.c, 0.75, 1);
  const rachC = [col2[0] * 0.85, col2[1] * 0.85, col2[2] * 0.85];
  for (let i = 0; i < hn; i++) {
    dy -= lossy;
    dx += lx * 0.06;
    dz += lz * 0.06;
    const m = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
    dx *= m;
    dy *= m;
    dz *= m;
    let ny = ey + dy * ds;
    const g = ground(ex, ez) + 0.01;
    if (ny < g) ny = g;
    Q[i * 3 + 3] = ex + dx * ds;
    Q[i * 3 + 4] = ny;
    Q[i * 3 + 5] = ez + dz * ds;
    emit(
      ex,
      ey,
      ez,
      r * (0.7 - 0.06 * i),
      Q[i * 3 + 3],
      ny,
      Q[i * 3 + 5],
      r * (0.64 - 0.06 * i),
      rachC[0],
      rachC[1],
      rachC[2],
      M_GRASS,
      sw,
      1,
    );
    ex = Q[i * 3 + 3];
    ey = ny;
    ez = Q[i * 3 + 5];
  }
  const det = Math.max(lod, 0.6),
    keep = rr(0.5, 1);
  if (kind !== 0) {
    const cnt = Math.max(5, Math.round((kind === 2 ? 10 : 20 * keep) * det));
    const spread = kind === 2 ? 0.3 : rr(0.15, 0.35),
      sl = kind === 2 ? 0.009 : 0.01 + headL * 0.12;
    const rad = kind === 1 ? 0.0013 : 0.0014,
      op = kind === 1 ? 0.35 : 0.5;
    for (let i = 0; i < cnt; i++) {
      const u = (i + R()) / cnt,
        f = u * hn * 0.999,
        k = f | 0,
        w = f - k,
        o = k * 3;
      const ax = Q[o] + (Q[o + 3] - Q[o]) * w,
        ay = Q[o + 1] + (Q[o + 4] - Q[o + 1]) * w,
        az2 = Q[o + 2] + (Q[o + 5] - Q[o + 2]) * w;
      const ux = (Q[o + 3] - Q[o]) / ds,
        uy = (Q[o + 4] - Q[o + 1]) / ds,
        uz = (Q[o + 5] - Q[o + 2]) / ds;
      const prof = Math.sin(Math.PI * (0.12 + 0.85 * u)),
        l = sl * (0.4 + prof) * rr(0.7, 1.2);
      const bx = ux + gs() * spread,
        by = uy + gs() * spread * 0.8 - 0.1,
        bz = uz + gs() * spread;
      const m = l / Math.sqrt(bx * bx + by * by + bz * bz);
      emit(
        ax,
        ay,
        az2,
        rad * 0.7,
        ax + bx * m,
        ay + by * m,
        az2 + bz * m,
        rad,
        col1[0],
        col1[1],
        col1[2],
        M_SEED,
        sw,
        op,
      );
    }
  } else {
    const nb = Math.round(9 * det + 1),
      open = rr(0.2, 0.4),
      hang = rr(0.2, 0.5);
    let sx = lx + tx + gs() * 0.5,
      sz = lz + tz + gs() * 0.5;
    const sm = 1 / (Math.hypot(sx, sz) + 1e-6);
    sx *= sm;
    sz *= sm;
    for (let i = 0; i < nb; i++) {
      const u = ((Math.floor(i / 2) * 2) / nb + R() * 0.08) * 0.9,
        f = u * hn,
        k = Math.min(hn - 1, f | 0),
        w = f - k,
        o = k * 3;
      let ax = Q[o] + (Q[o + 3] - Q[o]) * w,
        ay = Q[o + 1] + (Q[o + 4] - Q[o + 1]) * w,
        az2 = Q[o + 2] + (Q[o + 5] - Q[o + 2]) * w;
      const ux = (Q[o + 3] - Q[o]) / ds,
        uy = (Q[o + 4] - Q[o + 1]) / ds,
        uz = (Q[o + 5] - Q[o + 2]) / ds;
      const bl = headL * (0.12 + 0.3 * (1 - u)) * rr(0.7, 1.2),
        an = R() * TAU,
        il = 0.008 / (bl / 2);
      let bx = ux + Math.cos(an) * open + sx * 0.25,
        by = uy + gs() * open * 0.4,
        bz = uz + Math.sin(an) * open + sz * 0.25;
      for (let s = 0; s < 2; s++) {
        by -= hang;
        const m = bl / 2 / Math.sqrt(bx * bx + by * by + bz * bz),
          ddx = bx * m,
          ddy = by * m,
          ddz = bz * m;
        emit(ax, ay, az2, 0.0007, ax + ddx, ay + ddy, az2 + ddz, 0.0006, rachC[0], rachC[1], rachC[2], M_GRASS, sw, 1);
        if (s === 1)
          for (let q = 0; q < 4 * keep * det; q++) {
            const w2 = R(),
              qx = ax + ddx * w2,
              qy = ay + ddy * w2,
              qz = az2 + ddz * w2;
            emit(
              qx,
              qy,
              qz,
              0.0008,
              qx + ddx * il + gs() * 0.002,
              qy + ddy * il - 0.003,
              qz + ddz * il + gs() * 0.002,
              0.0011,
              col1[0],
              col1[1],
              col1[2],
              M_SEED,
              sw,
              0.35,
            );
          }
        ax += ddx;
        ay += ddy;
        az2 += ddz;
      }
    }
  }
}

function grassPlant(G, vig, hmax, lodge, hgt = 0.38, tallP = 0.15) {
  let size = tail(1, 0.4, 0.45, 2.4);
  const hh = hgt * (0.55 + 0.5 * Math.min(vig, 1.1)) * (0.88 + 0.12 * size) * rr(0.85, 1.12);
  let L = hh * G.len * rr(0.9, 1.1),
    CL = Math.min(hh * G.culm * rr(0.9, 1.1), Math.max(hgt * 1.08, 0.1));
  const low = hmax < 0.3;
  if (L * 0.8 > hmax) L = (hmax / 0.8) * rr(0.55, 0.95);
  if (CL > hmax) CL = hmax * rr(0.6, 0.95);
  const mass = clamp(0.3 + vig * size, 0.2, 2.6);
  const rad = G.spread * (0.5 + 0.5 * mass);
  let nb = Math.round(clamp(G.blades * mass, 4, 130) * (0.5 + 0.5 * lod));
  const face = R() * TAU,
    ecc = rr(0.3, 1),
    el = rr(1, 2),
    ca = Math.cos(face),
    sa = Math.sin(face);
  const ntl = Math.max(1, Math.round(nb / rr(5, 11)));
  for (let t = 0; t < ntl; t++) {
    const a = gs() * rad * el * 0.6,
      b = gs() * rad * 0.6;
    const tx = px0 + a * ca - b * sa,
      tz = pz0 + a * sa + b * ca;
    const out = Math.atan2(tz - pz0, tx - px0),
      tl = L * rr(0.7, 1.15);
    for (let i = 0; i < nb / ntl; i++) {
      const az = lerpAng(R() * TAU, out, ecc * 0.6);
      const bl = tail(tl, 0.25, tl * 0.45, tl * 1.3);
      blade(
        tx + gs() * 0.022,
        tz + gs() * 0.022,
        bl,
        G.rad * rr(0.8, 1.25),
        az,
        Math.abs(gs()) * G.tilt + 0.05 + lodge * 0.7,
        G.droop * rr(0.5, 1.5) * (low ? 0.7 : 1),
        rr(0.2, 1.0) * G.push + lodge,
        G,
        lodge,
      );
    }
  }
  const nc = Math.round(G.culms * mass * rr(0.4, 1.4) * (low ? 0.3 : 1) * (0.6 + 0.4 * lod) + R() * 0.6 - 0.3);
  for (let i = 0; i < Math.min(nc, 12); i++) {
    const a = gs() * rad * el * 0.6,
      b = gs() * rad * 0.6;
    culm(
      px0 + a * ca - b * sa,
      pz0 + a * sa + b * ca,
      tail(CL, 0.12, CL * 0.7, Math.max(CL, Math.min(CL * 1.2, hmax))),
      G,
      lodge * rr(0.4, 1.1),
      R() * TAU,
    );
  }
  if (vig > 0.5 && hmax > 0.6 && R() < tallP) {
    const save = keepHead;
    keepHead = 0.6;
    const TL = Math.min(hmax * 0.95, hgt * rr(1.5, 2.0)),
      nt = 1 + ((R() * 3) | 0);
    for (let i = 0; i < nt; i++) culm(px0 + gs() * 0.06, pz0 + gs() * 0.06, TL * rr(0.85, 1.05), G, 0, R() * TAU);
    keepHead = save;
  }
}
function lerpAng(a, b, t) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return a + d * t;
}

function mat(G, vig) {
  const size = tail(0.8, 0.4, 0.45, 1.5),
    dir = Math.atan2(lz, lx) + gs() * 0.15,
    curv = gs() * 0.25;
  const cd = Math.cos(dir),
    sd = Math.sin(dir),
    locks = 2 + ((R() * 3 * size) | 0) + (vig > 0.8 ? 1 : 0);
  for (let l = 0; l < locks; l++) {
    const along = gs() * 0.22 * size,
      across = gs() * 0.1 * size;
    const ox = px0 + cd * along - sd * across,
      oz = pz0 + sd * along + cd * across,
      cnt = 4 + ((R() * 7) | 0),
      ll = rr(0.1, 0.22);
    for (let i = 0; i < cnt; i++) {
      const off = gs() * 0.025,
        sh = gs() * 0.03;
      let a = dir + gs() * 0.07;
      let x = ox - sd * off + cd * sh,
        z = oz + cd * off + sd * sh;
      const L = ll * rr(0.7, 1.2),
        segs = lod > 0.6 ? 5 : 3,
        ds = L / segs,
        lift = rr(0.006, 0.022);
      mixc(col1, G.a, BLEACH, rr(0.5, 0.9), rr(0.95, 1.1));
      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        P[s * 3] = x;
        P[s * 3 + 1] = H(x, z) + (lift + 0.008) * Math.sin(Math.PI * u) - 0.008;
        P[s * 3 + 2] = z;
        a += curv / segs;
        x += Math.cos(a) * ds;
        z += Math.sin(a) * ds;
      }
      pN = segs + 1;
      const r = G.rad * rr(0.85, 1.15);
      pipe(r, r * 0.6, col1, M_GRASS, 0, 0, 0, 1, 0);
    }
  }
}

function forb(F, vig, hmax, hgt = 0.38) {
  const cnt = 1 + ((R() * R() * 4 * (0.4 + vig)) | 0);
  let L0 = hgt * F.len * (0.7 + 0.4 * vig) * (R() < 0.1 ? 1.6 : rr(0.85, 1.15));
  L0 = Math.min(L0, hmax * 0.9);
  if (L0 < 0.12) return false;
  const lean = R() * TAU;
  for (let c = 0; c < cnt; c++) {
    if (strands) strands.push(n);
    const x = px0 + gs() * 0.06 * cnt * 0.5,
      z = pz0 + gs() * 0.06 * cnt * 0.5,
      L = L0 * rr(0.65, 1.05);
    const r = 0.001 + L * 0.0013,
      a = lean + gs() * 0.8,
      tilt = rr(0.02, 0.2);
    const broken = R() < 0.2,
      len = broken ? L * rr(0.4, 0.8) : L;
    const segs = segsFor(len, 1, 0.6);
    mixc(col2, F.col, F.col, 0, rr(0.85, 1));
    bend(
      x,
      ground(x, z) - 0.015,
      z,
      Math.cos(a) * tilt,
      1,
      Math.sin(a) * tilt,
      len,
      segs,
      rr(0.05, 0.5),
      lx * 0.3 + gs() * 0.15,
      lz * 0.3 + gs() * 0.15,
      R() < 0.15 ? rr(0.4, 0.7) : 0,
      rr(0.5, 1.3),
      0.12,
    );
    const sw = 0.03 * len;
    pipe(r, broken ? r * 0.85 : r * 0.45, col2, F.woody ? M_WOOD : M_GRASS, sw, 0, 0.35, 1, 0);
    const top = segs * 3,
      ex = P[top],
      ey = P[top + 1],
      ez = P[top + 2];
    const mat = F.woody ? M_WOOD : M_GRASS;
    for (let q = 0; q < (segs + 1) * 3; q++) S[q] = P[q];
    const nlat = (R() * (F.lat + 1)) | 0;
    for (let i = 0; i < nlat; i++) {
      const k = Math.max(1, Math.min(segs - 1, Math.round(segs * rr(0.4, 0.9)))),
        b = a + i * GOLDEN + gs() * 0.4,
        ll = L * rr(0.08, 0.25);
      bend(
        S[k * 3],
        S[k * 3 + 1],
        S[k * 3 + 2],
        Math.cos(b),
        rr(0.6, 1.6),
        Math.sin(b),
        ll,
        3,
        rr(-0.1, 0.6),
        0,
        0,
        R() < 0.3 ? 0.5 : 0,
        rr(0.4, 1.2),
        0.3,
      );
      const s0 = sw * Math.pow((k - 1) / (segs - 1), 1.5);
      pipe(r * 0.55, r * 0.3, col2, mat, 0.006, s0 + 1e-4, 0, 1, 0);
      if (R() < 0.2) seedKnob(P[9], P[10], P[11], F, s0 + 0.006, 0.8);
    }
    if (broken) continue;
    if (F.kind === 0) {
      const rays = Math.round(rr(5, 11) * (0.5 + 0.5 * lod)),
        ul = rr(0.03, 0.07) * (0.6 + L);
      for (let i = 0; i < rays; i++) {
        const b = i * GOLDEN,
          o = rr(0.3, 1.1);
        bend(ex, ey, ez, Math.cos(b) * o, 1, Math.sin(b) * o, ul * rr(0.7, 1.2), 2, rr(-0.5, 0.1), 0, 0, 0, 0, 0);
        pipe(0.0006, 0.00045, col2, mat, 0.003, sw, 0, 1, 0);
        if (R() < 0.2) seedKnob(P[6], P[7], P[8], F, sw + 0.003, 0.6);
      }
    } else if (F.kind === 1) {
      const np = Math.round(rr(5, 11) * (0.5 + 0.5 * lod));
      let hx = ex,
        hy = ey,
        hz = ez,
        dx = lx * 0.3,
        dy = 1,
        dz = lz * 0.3;
      const hl = L * 0.25,
        st = hl / 4;
      for (let s = 0; s < 4; s++) {
        dy -= 0.2;
        const m = st / Math.sqrt(dx * dx + dy * dy + dz * dz);
        emit(hx, hy, hz, 0.0008, hx + dx * m, hy + dy * m, hz + dz * m, 0.0006, col2[0], col2[1], col2[2], mat, sw, 1);
        for (let i = 0; i < np / 4; i++) {
          const w = R(),
            qx = hx + dx * m * w,
            qy = hy + dy * m * w,
            qz = hz + dz * m * w,
            b = (i + s * 3) * GOLDEN,
            pl = rr(0.02, 0.05) * (1 - s * 0.15);
          const fx = qx + Math.cos(b) * pl * 0.7,
            fy = qy + pl * rr(0.2, 0.8),
            fz = qz + Math.sin(b) * pl * 0.7;
          emit(qx, qy, qz, 0.0007, fx, fy, fz, 0.0008, col2[0], col2[1], col2[2], M_SEED, sw, 0.5);
        }
        hx += dx * m;
        hy += dy * m;
        hz += dz * m;
      }
    } else {
      if (R() < 0.4) seedKnob(ex, ey, ez, F, sw, 1.1);
    }
  }
  return true;
}
function seedKnob(x, y, z, F, sw, s) {
  const k = F.knob * s * rr(0.7, 1.2),
    ox = gs() * k * 0.4,
    oz = gs() * k * 0.4,
    v = 0.85;
  const c0 = col2[0] * v,
    c1 = col2[1] * v,
    c2 = col2[2] * v;
  emit(x, y, z, k * 0.5, x + ox, y + k * 1.8, z + oz, k, c0, c1, c2, M_SEED, sw, 0.55);
  emit(x + ox, y + k * 1.8, z + oz, k, x + ox * 1.6, y + k * 3, z + oz * 1.6, k * 0.4, c0, c1, c2, M_SEED, sw, 0.55);
}

const SK = 4096;
const kx = new Float64Array(SK),
  ky = new Float64Array(SK),
  kz = new Float64Array(SK),
  kq = new Float64Array(SK),
  ks = new Float64Array(SK);
const kp = new Int32Array(SK),
  ko = new Uint8Array(SK),
  kt = new Uint8Array(SK);
let nk;
function node(p, x, y, z, ord, s, f) {
  const i = nk++;
  kx[i] = x;
  ky[i] = y;
  kz[i] = z;
  kp[i] = p;
  ko[i] = ord;
  ks[i] = s;
  kt[i] = 0;
  kq[i] = 0;
  return i;
}

const V = new Float64Array(3);
function deflect(dx, dy, dz, ang, roll) {
  let ax, ay, az;
  if (Math.abs(dy) < 0.9) {
    ax = -dz;
    ay = 0;
    az = dx;
  } else {
    ax = 1;
    ay = 0;
    az = 0;
    const d = dx;
    ax -= dx * d;
    ay = -dy * d;
    az = -dz * d;
  }
  let m = 1 / Math.sqrt(ax * ax + ay * ay + az * az);
  ax *= m;
  ay *= m;
  az *= m;
  const bx = dy * az - dz * ay,
    by = dz * ax - dx * az,
    bz = dx * ay - dy * ax;
  const s = Math.sin(ang),
    c = Math.cos(ang),
    cr = Math.cos(roll) * s,
    sr = Math.sin(roll) * s;
  V[0] = dx * c + ax * cr + bx * sr;
  V[1] = dy * c + ay * cr + by * sr;
  V[2] = dz * c + az * cr + bz * sr;
}

let W, lightX, lightZ;
function axis(p, dx, dy, dz, shoot, years, ord, flex, sAcc) {
  let roll = R() * TAU;
  const vig = rr(0.7, 1.3),
    open = W.dead;
  for (let yr = 0; yr < years; yr++) {
    if (nk > SK - 40) return;
    const L = shoot * vig * rr(0.65, 1.3) * (1 - 0.08 * yr);
    const nseg = clamp(Math.round(L / (W.seg * (1.6 - 0.6 * lod))), lod > 0.6 ? 2 : 1, 6),
      ds = L / nseg;
    const start = nk;
    for (let i = 0; i < nseg; i++) {
      deflect(dx, dy, dz, rr(0.04, 0.14) * W.zig, i & 1 ? roll : roll + 3.14 + gs() * 0.4);
      let ex = V[0],
        ey = V[1],
        ez = V[2];
      const g = clamp((W.trop[ord] - W.sag * ord * 0.5 * flex) * ds * 4, -0.35, 0.35);
      const pq = ord ? W.photo : W.photo * 0.5;
      ex += (lightX * pq + lx * W.wind * (0.3 + ord * 0.5)) * ds * 1.2 + gs() * 0.04;
      ez += (lightZ * pq + lz * W.wind * (0.3 + ord * 0.5)) * ds * 1.2 + gs() * 0.04;
      if (W.arch && ord === 0) {
        const hz = Math.sqrt(ex * ex + ez * ez) + 1e-4,
          el = Math.max(-0.9, Math.atan2(ey, hz) - W.arch * 1.7 * ds);
        ex *= Math.cos(el) / hz;
        ez *= Math.cos(el) / hz;
        ey = Math.sin(el);
      } else ey += g > 0 ? g * (1 - Math.max(0, ey) * 0.5) : g;
      const m = 1 / Math.sqrt(ex * ex + ey * ey + ez * ez);
      ex *= m;
      ey *= m;
      ez *= m;
      let nx = kx[p] + ex * ds,
        ny = ky[p] + ey * ds,
        nz = kz[p] + ez * ds;
      const gnd = ground(nx, nz) + 0.01;
      if (ny < gnd && W.rooted) {
        if (ey < 0) {
          ny = gnd;
          ey = 0.1;
        }
      }
      sAcc += ds;
      p = node(p, nx, ny, nz, ord, sAcc, flex);
      dx = dx * 0.45 + ex * 0.55;
      dy = dy * 0.45 + ey * 0.55;
      dz = dz * 0.45 + ez * 0.55;
      const m2 = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      dx *= m2;
      dy *= m2;
      dz *= m2;
    }
    const end = nk - 1,
      left = years - yr - 1;
    if (ord < W.depth) {
      const nl = Math.floor(W.lat[ord] * rr(0.4, 1.5) * (0.55 + 0.45 * lod) + 0.3);
      for (let c = 0; c < nl; c++) {
        const at = Math.max(start, end - ((R() * R() * nseg) | 0));
        roll += GOLDEN + gs() * 0.5;
        const ang = clamp(W.ang + c * 0.08 - (ord === 0 ? (0.15 * yr) / years : 0) + gs() * 0.17, 0.25, 1.4);
        deflect(dx, dy, dz, ang, roll);
        let cx2 = V[0] + lightX * W.side,
          cy2 = V[1],
          cz2 = V[2] + lightZ * W.side;
        const side = cx2 * lightX + cz2 * lightZ;
        if (side < 0 && R() < -side * W.avoid) continue;
        const yrs = Math.max(1, Math.min(W.maxc, left + (R() < 0.3 ? 1 : 0)));
        if (left === 0 && R() > W.syl) continue;
        const cm = 1 / Math.sqrt(cx2 * cx2 + cy2 * cy2 + cz2 * cz2);
        axis(
          at,
          cx2 / cm,
          cy2 / cm,
          cz2 / cm,
          (shoot * W.ratio * rr(0.7, 1.25)) / (1 + c * 0.2),
          Math.min(yrs, ord ? 2 : 3),
          ord + 1,
          Math.min(2, flex + 0.5),
          ks[at],
        );
      }
    }
    if (left > 0 && R() < W.brk * (ord ? 1.5 : 1)) {
      kt[p] = 2;
      return;
    }
    if (left > 0) {
      if (lod > 0.7 && ord < 2 && R() < 0.6) {
        const sl = rr(0.006, 0.02);
        const s2 = node(p, kx[p] + dx * sl, ky[p] + dy * sl, kz[p] + dz * sl, ord, sAcc + sl, flex);
        kt[s2] = 2;
      }
      roll += GOLDEN;
      deflect(dx, dy, dz, W.relay * rr(0.4, 1.5) * (W.arch ? 0.3 : 1), roll);
      dx = V[0];
      dy = V[1];
      dz = V[2];
      shoot *= W.decay;
    }
  }
  kt[p] = R() < open ? 2 : 1;
}

const DEADWOOD = [0.185, 0.15, 0.125];
function emitSkeleton(tipR, maxR, swMax, col) {
  const pipeMax = maxR * maxR;
  for (let i = nk - 1; i >= 0; i--) {
    if (kq[i] === 0) kq[i] = tipR * tipR * (kt[i] === 2 ? 1.6 : 1);
    const p = kp[i];
    if (p >= 0) kq[p] += kq[i];
  }
  let qmax = 0;
  for (let i = 0; i < nk; i++) if (kq[i] > qmax) qmax = kq[i];
  const q0 = tipR * tipR,
    sc = qmax > pipeMax ? (pipeMax - q0) / (qmax - q0) : 1;
  const rad = (q) => Math.sqrt(q > q0 ? q0 + (q - q0) * sc : q);
  let smax = 0.01;
  for (let i = 0; i < nk; i++) if (ks[i] > smax) smax = ks[i];
  for (let i = 0; i < nk; i++) {
    const p = kp[i];
    if (p < 0) continue;
    const rb = rad(kq[i]);
    let ra = rad(kq[i] * 1.06);
    if (kp[p] < 0) ra *= 1.25;
    if (kt[i] === 2 && rb > tipR * 1.2 && ks[i] - ks[p] < 0.025) ra = rb;
    const t = ks[i] / smax,
      sw = swMax * Math.pow(Math.max(0, (ks[p] - 0.03) / smax), 1.5);
    const u = smoothstep(0.1, 0.8, t) * 0.7 + (ko[i] > 0 ? 0.3 : 0),
      v = 0.94 + 0.06 * (((i * 2654435761) >>> 24) / 255);
    const c = kt[i] === 2 ? DEADWOOD : W.tip;
    const r1 = (col[0] + (c[0] - col[0]) * u) * v,
      g1 = (col[1] + (c[1] - col[1]) * u) * v,
      b1 = (col[2] + (c[2] - col[2]) * u) * v;
    emit(kx[p], ky[p], kz[p], ra, kx[i], ky[i], kz[i], kt[i] === 1 ? rb * 0.8 : rb, r1, g1, b1, M_WOOD, sw, 1);
    const ex = kx[i] - kx[p],
      ey = ky[i] - ky[p],
      ez = kz[i] - kz[p],
      L = Math.sqrt(ex * ex + ey * ey + ez * ez) + 1e-9;
    if (W.snow > 0 && rb > 0.0016 && R() < W.snow * snowAmt * smoothstep(0.75, 0.3, Math.abs(ey) / L) * (0.5 + t)) {
      const th = Math.min(0.008, rb * rr(1.0, 1.5) + 0.0008),
        a = rr(0, 0.45),
        b = Math.min(1, a + Math.min(rr(0.3, 0.8), 0.06 / L + 0.1)),
        m = (a + b) * 0.5,
        up = rb + th * 0.35;
      const mx = kx[p] + ex * m,
        my = ky[p] + ey * m + up,
        mz = kz[p] + ez * m;
      snow(kx[p] + ex * a, ky[p] + ey * a + up * 0.7, kz[p] + ez * a, th * 0.35, mx, my, mz, th, sw);
      snow(mx, my, mz, th, kx[p] + ex * b, ky[p] + ey * b + up * 0.7, kz[p] + ez * b, th * 0.35, sw);
    }
    if (lod < 0.6) continue;
    const ux = ex / L,
      uy = ey / L,
      uz = ez / L;
    if (kt[i] === 1) {
      emit(
        kx[i],
        ky[i],
        kz[i],
        W.bud * 0.8,
        kx[i] + ux * W.bud * 3,
        ky[i] + uy * W.bud * 3,
        kz[i] + uz * W.bud * 3,
        W.bud * 0.35,
        r1 * 0.95,
        g1 * 0.92,
        b1 * 0.9,
        M_WOOD,
        sw,
        1,
      );
      if (W.leafP && R() < W.leafP) leaf(kx[i], ky[i], kz[i], gs() * 0.5, -1, gs() * 0.5, rr(0.025, 0.045), sw, false);
      if (W.catkin && R() < W.catkin)
        for (let c = 0; c < 2; c++)
          emit(
            kx[i],
            ky[i],
            kz[i],
            0.0014,
            kx[i] + gs() * 0.005,
            ky[i] - rr(0.015, 0.025),
            kz[i] + gs() * 0.005,
            0.0016,
            0.17,
            0.13,
            0.1,
            M_SEED,
            sw,
            0.6,
          );
    } else if (ko[i] > 0 && kt[i] === 0 && R() < W.spur) {
      deflect(ux, uy, uz, 0.6, R() * TAU);
      const sl = rr(0.006, 0.014),
        sx = kx[i] + V[0] * sl,
        sy = ky[i] + V[1] * sl,
        sz = kz[i] + V[2] * sl;
      emit(kx[i], ky[i], kz[i], tipR * 0.9, sx, sy, sz, W.bud * 0.7, r1, g1, b1, M_WOOD, sw, 1);
      if (W.leafP && R() < W.leafP) leaf(sx, sy, sz, V[0] * 0.6, -1, V[2] * 0.6, rr(0.025, 0.045), sw, false);
    }
  }
}

function leaf(x, y, z, dx, dy, dz, L, sw, flat) {
  let m = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
  dx *= m;
  dy *= m;
  dz *= m;
  let ax = -dz,
    az = dx;
  m = 1 / (Math.sqrt(ax * ax + az * az) + 1e-9);
  ax *= m;
  az *= m;
  let bxn = dy * az,
    byn = dz * ax - dx * az,
    bzn = -dy * ax;
  if (flat && byn < 0) {
    bxn = -bxn;
    byn = -byn;
    bzn = -bzn;
  }
  const roll = gs() * (flat ? 0.25 : 0.8);
  let ay = byn * roll;
  const q = R();
  const c = q < 0.5 ? ROT : RUSSET;
  const v = rr(0.85, 1.05);
  const cr = c[0] * v,
    cg = c[1] * v,
    cb = c[2] * v,
    lop = flat ? 0.9 : 0.6;
  const pl = L * 0.25,
    ox = x + dx * pl,
    oy = y + dy * pl,
    oz = z + dz * pl;
  if (!flat) emit(x, y, z, 0.0006, ox, oy, oz, 0.0006, cr, cg, cb, M_GRASS, sw, 1);
  const nstr = lod > 0.6 ? 5 : 3,
    curl = (flat ? rr(0, 0.3) : rr(-0.3, 0.6)) * L,
    wdt = L * rr(0.24, 0.34) * (flat ? 1 : 0.85);
  for (let s = 0; s < nstr; s++) {
    const f = (s / (nstr - 1)) * 2 - 1,
      w = f * wdt * (lod > 0.6 ? 0.8 : 0.6),
      cu = curl * Math.abs(f) + (flat ? curl * 0.3 : 0);
    const mx = ox + dx * L * 0.38 + ax * w + bxn * cu,
      my = Math.max(flat ? ground(ox, oz) : -1e9, oy + dy * L * 0.38 + ay * w * 0.5 + byn * cu * (flat ? 0.5 : 1)),
      mz = oz + dz * L * 0.38 + az * w + bzn * cu;
    const tw = w * 0.45,
      tip = curl * 0.4,
      tl = L * (1 - 0.3 * f * f);
    const tx = ox + dx * tl + ax * tw + bxn * tip,
      ty = oy + dy * tl + ay * tw * 0.5 + byn * tip * (flat ? 0.4 : 1),
      tz = oz + dz * tl + az * tw + bzn * tip;
    const rad = (wdt / nstr) * 1.25;
    if (lod <= 0.6)
      emit(ox + ax * w * 0.6, oy, oz + az * w * 0.6, rad * 0.8, tx, ty, tz, rad * 0.5, cr, cg, cb, M_SEED, sw, lop);
    else {
      emit(
        ox + ax * w * 0.4,
        oy + ay * w * 0.2,
        oz + az * w * 0.4,
        rad * 0.5,
        mx,
        my,
        mz,
        rad * 0.85,
        cr,
        cg,
        cb,
        M_SEED,
        sw,
        lop,
      );
      emit(mx, my, mz, rad * 0.85, tx, ty, tz, rad * 0.45, cr * 1.1, cg * 1.1, cb * 1.1, M_SEED, sw, lop);
    }
  }
}

const BIRCH = {
  seg: 0.05,
  zig: 0.9,
  trop: [0.7, 0.08, -0.1, -0.2],
  sag: 0.15,
  photo: 0.2,
  wind: 0.25,
  side: 0.3,
  avoid: 0.8,
  rooted: true,
  dead: 0.08,
  brk: 0.04,
  depth: 3,
  lat: [2.6, 1.6, 1],
  ang: 0.82,
  maxc: 4,
  syl: 0.3,
  ratio: 0.5,
  relay: 0.12,
  decay: 0.95,
  bud: 0.0017,
  spur: 0.4,
  leafP: 0.02,
  catkin: 0,
  snow: 0.25,
  tip: [0.185, 0.105, 0.085],
};
const DWARF = {
  seg: 0.03,
  zig: 1.3,
  trop: [0.15, 0.02, -0.05, 0],
  sag: 0.2,
  photo: 0.35,
  wind: 0.35,
  side: 0.4,
  avoid: 1,
  rooted: true,
  dead: 0.15,
  brk: 0.08,
  depth: 3,
  lat: [2.4, 1.8, 1],
  ang: 0.7,
  maxc: 3,
  syl: 0.6,
  ratio: 0.75,
  relay: 0.35,
  decay: 0.88,
  bud: 0.0016,
  spur: 0.3,
  leafP: 0.02,
  catkin: 0.01,
  snow: 0.2,
  tip: [0.17, 0.1, 0.08],
};
const WILLOW = {
  seg: 0.08,
  zig: 0.5,
  trop: [0.35, 0.15, 0.05, 0],
  sag: 0.15,
  photo: 0.2,
  wind: 0.3,
  side: 0.4,
  avoid: 1,
  rooted: true,
  dead: 0.15,
  brk: 0.06,
  depth: 2,
  lat: [1.8, 1],
  ang: 0.5,
  maxc: 2,
  syl: 0.3,
  ratio: 0.5,
  relay: 0.1,
  decay: 0.85,
  bud: 0.002,
  spur: 0.25,
  leafP: 0.01,
  catkin: 0,
  snow: 0.25,
  tip: [0.19, 0.125, 0.085],
};
const CANE = {
  seg: 0.04,
  zig: 0.4,
  trop: [0, 0, 0, 0],
  sag: 0.1,
  photo: 0.2,
  wind: 0.4,
  side: 0.3,
  avoid: 1,
  rooted: true,
  dead: 0.5,
  brk: 0.1,
  depth: 1,
  lat: [1.0],
  ang: 0.6,
  maxc: 1,
  syl: 0.5,
  ratio: 0.25,
  relay: 0.06,
  decay: 0.9,
  bud: 0.0016,
  spur: 0.4,
  leafP: 0.03,
  catkin: 0,
  snow: 0.15,
  tip: [0.185, 0.13, 0.115],
};
const FALLEN = {
  ...BIRCH,
  trop: [0, 0, 0, 0],
  sag: 0,
  photo: 0,
  wind: 0,
  side: 0,
  avoid: 0,
  rooted: false,
  dead: 0.6,
  brk: 0.2,
  depth: 3,
  lat: [2.4, 1.6, 1],
  leafP: 0.005,
  catkin: 0.05,
  snow: 0.15,
  zig: 1.1,
};

function woody(type, vig, hmax, hgt = 0.4) {
  nk = 0;
  const k = ci(px0, pz0);
  let gx = gLX[k] + gs() * 0.35,
    gz = gLZ[k] + gs() * 0.35;
  const gm = Math.hypot(gx, gz) + 0.15;
  lightX = gx / gm;
  lightZ = gz / gm;
  const out = Math.atan2(lightZ, lightX);
  if (type === 0) {
    let h = hgt * (0.75 + 0.35 * vig) * rr(0.85, 1.15);
    if (h > hmax) {
      if (hmax < 0.2) return false;
      h = hmax * rr(0.6, 0.9);
    }
    if (h < 0.16) return false;
    const bow = R() < 0.15;
    W = { ...BIRCH, leafP: R() < 0.12 ? rr(0.015, 0.04) : 0, seg: clamp(h * 0.08, 0.025, 0.07) };
    if (bow) {
      W.trop = [0, -0.1, -0.15, -0.2];
      W.arch = rr(1.0, 1.8) / (h * 1.3);
      W.wind = 0.3;
    }
    const stems = R() < 0.3 ? 2 + ((R() * 3) | 0) : 1;
    for (let s = 0; s < stems; s++) {
      const hs = s ? h * rr(0.4, 0.85) : h,
        yrs = clamp(Math.round(2 + hs * 4), 2, 6);
      const a = stems > 1 ? out + s * rr(1.5, 2.6) : out + gs() * 0.6,
        t = (stems > 1 ? rr(0.15, 0.4) : rr(0, 0.2)) + (bow ? 0.15 : 0);
      const x = px0 + Math.cos(a) * 0.02 * s,
        z = pz0 + Math.sin(a) * 0.02 * s;
      const dx = Math.cos(a) * Math.sin(t) + (bow ? lx * 0.5 : 0),
        dz = Math.sin(a) * Math.sin(t) + (bow ? lz * 0.5 : 0),
        dy = Math.cos(t),
        m = 1 / Math.hypot(dx, dy, dz);
      axis(
        node(-1, x, ground(x, z) - 0.02, z, 0, 0, 0),
        dx * m,
        dy * m,
        dz * m,
        (hs * (bow ? 1.3 : 1.08)) / yrs,
        yrs,
        0,
        0.3,
        0,
      );
    }
    const old = smoothstep(0.6, 1.5, h);
    mixc(col2, [0.145, 0.095, 0.078], [0.195, 0.16, 0.135], Math.min(1, old * R() + 0.3 * R()), rr(0.95, 1.02));
    emitSkeleton(0.0008, 0.0018 + h * 0.0045, 0.012 * h, col2);
    return h * 0.35;
  }
  const base = type === 1 ? DWARF : type === 2 ? WILLOW : CANE;
  let h = hgt * (type === 1 ? 0.8 : 1.05) * (0.75 + 0.35 * vig) * rr(0.85, 1.15);
  h = Math.min(h, hmax * rr(0.55, 0.85));
  if (h < (type === 1 ? 0.08 : 0.18)) return false;
  const stems = Math.round(
    clamp(tail(type === 2 ? 5 : type === 3 ? 4 : 8, 0.45, 2, 14) * (0.5 + 0.6 * vig) * (0.6 + 0.4 * lod), 2, 14),
  );
  const tint = rr(0.9, 1.03),
    grey = R() < 0.3;
  W = {
    ...base,
    tip: base.tip.map((v) => v * tint),
    leafP: base.leafP * (R() < 0.2 ? 0.8 : 0),
    seg: type === 3 ? clamp(h * 0.08, 0.025, 0.06) : clamp(h * 0.11, 0.025, 0.08),
  };
  const spreadR = type === 1 ? h * 0.6 : h * 0.1,
    fan = rr(0.2, 0.7);
  for (let s = 0; s < stems; s++) {
    const a = lerpAng(R() * TAU, out, type === 3 ? 0.1 : 0.2),
      d = spreadR * Math.sqrt(R());
    const x = px0 + Math.cos(a) * d,
      z = pz0 + Math.sin(a) * d;
    const t = type === 3 ? rr(0.15, 0.6) : (type === 2 ? 0.08 : 0.2) + R() * fan * (type === 2 ? 0.7 : 1);
    const dx = Math.cos(a) * Math.sin(t) + lx * 0.15,
      dz = Math.sin(a) * Math.sin(t) + lz * 0.15,
      dy = Math.cos(t),
      m = 1 / Math.hypot(dx, dy, dz);
    const yrs = type === 2 ? 2 + ((R() * 2.5) | 0) : type === 3 ? 2 + ((R() * 2) | 0) : 2 + ((R() * 3) | 0);
    const hs = tail(h, 0.25, h * 0.45, h * 1.1);
    const base0 = W;
    if (type === 3) W = { ...W, arch: rr(0.5, 1.5) / (hs * 1.45) };
    if (R() < (type === 1 ? 0.15 : 0.25)) W = { ...base, ...W, lat: [0.5, 0.3, 0], dead: 1, brk: 0.3, depth: 1 };
    axis(
      node(-1, x, ground(x, z) - 0.02, z, 0, 0, 0),
      dx * m,
      dy * m,
      dz * m,
      (hs * (type === 2 ? 1.05 : type === 3 ? 1.2 : 1.3)) / yrs,
      yrs,
      0,
      0.6,
      0,
    );
    W = base0;
  }
  mixc(col2, [0.135, 0.095, 0.08], grey ? [0.19, 0.165, 0.15] : base.tip, grey ? 0.7 : 0.25);
  emitSkeleton(type === 1 ? 0.001 : 0.0011, 0.0018 + h * 0.004, 0.012 * h, col2);
  return h * 0.6;
}

function fallen(scale, hmax, minL = 0.2, maxL = 9) {
  nk = 0;
  lightX = lightZ = 0;
  const L = clamp(tail(0.4, 0.5, 0.15, 1.5) * scale, minL, maxL);
  W = {
    ...FALLEN,
    seg: clamp(L * 0.1, 0.025, 0.08),
    relay: 0.18,
    wind: rr(-0.6, 0.6),
    depth: L < 0.6 ? 2 : 3,
    syl: 0.7,
    catkin: R() < 0.2 ? 0.08 : 0,
  };
  const a = R() * TAU,
    ca = Math.cos(a),
    sa = Math.sin(a),
    yrs = L < 0.2 ? 2 : 3 + ((R() * 2) | 0);
  axis(node(-1, 0, 0, 0, 0, 0, 0), ca, 0, sa, (L / yrs) * 1.05, yrs, 0, 0, 0);
  let ext = 0.01;
  for (let i = 0; i < nk; i++) ext = Math.max(ext, Math.abs(ky[i]));
  const propH = Math.min(hmax * 0.8, L * rr(0, R() < 0.2 ? 0.25 : 0.07)),
    flip = R() < 0.5,
    sq = Math.min(1, (propH * 0.6 + 0.01) / ext);
  const bury = rr(0.0, 0.015);
  for (let i = 0; i < nk; i++) {
    const al = clamp((kx[i] * ca + kz[i] * sa) / L, 0, 1.2),
      lift = propH * (flip ? 1 - Math.min(1, al) : al) * 0.7;
    const y = Math.abs(ky[i]) * sq + lift - bury - 0.01 * (1 - al) * (flip ? 0 : 1);
    kx[i] += px0;
    kz[i] += pz0;
    ky[i] = ground(kx[i], kz[i]) + Math.min(y, hmax * 0.9);
  }
  const v = R();
  mixc(col2, [0.14, 0.1, 0.08], [0.2, 0.18, 0.16], v);
  W.tip = [col2[0], col2[1] * 0.95, col2[2] * 0.95];
  const tr = clamp(0.001 + L * 0.001, 0.0011, 0.002);
  emitSkeleton(tr, 0.0022 + L * 0.006, 0, col2);
}
function debris(cnt, rad) {
  for (let i = 0; i < cnt; i++) {
    const a = gs() * rad,
      b = gs() * rad * 0.6;
    const x = px0 + a * WINDX - b * WINDZ,
      z = pz0 + a * WINDZ + b * WINDX,
      y = H(x, z);
    const d = R() * TAU,
      c = Math.cos(d),
      s = Math.sin(d),
      q = R(),
      v = rr(0.7, 1.3);
    if (q < 0.5) {
      const l = tail(0.04, 0.6, 0.01, 0.15),
        r = rr(0.001, 0.0028);
      emit(
        x,
        y - 0.001,
        z,
        r,
        x + c * l,
        H(x + c * l, z + s * l) + r * rr(0, 2),
        z + s * l,
        r * 0.7,
        0.16 * (0.6 + 0.4 * v),
        0.12 * (0.6 + 0.4 * v),
        0.095 * (0.6 + 0.4 * v),
        M_WOOD,
        0,
        1,
      );
    } else if (q < 0.7) {
      const l = rr(0.012, 0.02),
        r = rr(0.002, 0.0032),
        mx = x + c * l,
        mz = z + s * l,
        my = y + r * 0.6;
      emit(x, y, z, r * 0.6, mx, my, mz, r, 0.2 * v, 0.145 * v, 0.09 * v, M_SEED, 0, 1);
      emit(
        mx,
        my,
        mz,
        r,
        mx + (c - s * 0.5) * l,
        H(mx, mz) + r * 0.2,
        mz + (s + c * 0.5) * l,
        r * 0.5,
        0.2 * v,
        0.145 * v,
        0.09 * v,
        M_SEED,
        0,
        1,
      );
    } else if (q < 0.82) {
      const pale = R() < 0.7,
        w = tail(0.018, 0.5, 0.008, 0.06),
        hgt = w * rr(0.5, 1),
        cr = hgt * 0.4;
      const col = pale ? [0.55 * v * 0.9, 0.52 * v * 0.9, 0.47 * v * 0.9] : [0.16, 0.125, 0.105];
      const c2 = pale && R() < 0.5 ? [0.45, 0.34, 0.26] : col;
      for (let k = -1; k <= 1; k++) {
        const ox = x - s * k * cr * 0.8,
          oz = z + c * k * cr * 0.8,
          oy = y + cr * (1 - Math.abs(k) * 0.6);
        emit(
          ox - (c * w) / 2,
          oy,
          oz - (s * w) / 2,
          cr * 0.45,
          ox + (c * w) / 2,
          oy + cr * 0.3,
          oz + (s * w) / 2,
          cr * 0.4,
          c2[0],
          c2[1],
          c2[2],
          M_WOOD,
          0,
          1,
        );
      }
    } else if (q < 0.91) {
      const sx = gsx,
        sz = gsz,
        a0 = px0,
        b0 = py0,
        c0 = pz0;
      px0 = x;
      py0 = y;
      pz0 = z;
      leaf(x, y, z, c, rr(-0.05, 0.12), s, rr(0.025, 0.05), 0, true);
      px0 = a0;
      py0 = b0;
      pz0 = c0;
      gsx = sx;
      gsz = sz;
    } else {
      for (let k = 0; k < 5; k++) {
        const ox = x + gs() * 0.05,
          oz = z + gs() * 0.05,
          oy = y + (H(ox, oz) - y);
        emit(ox, oy, oz, 0.0018, ox + 0.003, oy, oz + 0.001, 0.0012, 0.3 * v, 0.22 * v, 0.14 * v, M_SEED, 0, 0.9);
      }
    }
  }
}

function spreadColonies(via, founders) {
  const own = new Int16Array(NC).fill(-1);
  const B = 256,
    buckets = Array.from({ length: B }, () => []);
  founders.forEach((f, i) => {
    own[f.k] = i;
    buckets[0].push(f.k);
  });
  const rel = new Float32Array(NC).fill(9);
  founders.forEach((f) => {
    rel[f.k] = 0;
  });
  for (let b = 0; b < B; b++) {
    const bk = buckets[b];
    for (let e = 0; e < bk.length; e++) {
      const k = bk[e];
      if (((rel[k] * B) | 0) !== b) continue;
      const i = k % NX,
        f = founders[own[k]];
      for (let d = 0; d < 4; d++) {
        const k2 = d === 0 ? (i > 0 ? k - 1 : -1) : d === 1 ? (i < NX - 1 ? k + 1 : -1) : d === 2 ? k - NX : k + NX;
        if (k2 < 0 || k2 >= NC) continue;
        const v = via[k2] + f.tol;
        if (v <= 0.02) continue;
        const along = d < 2 ? Math.abs(f.dx) : Math.abs(f.dz);
        const c = rel[k] + ((CELL / f.reach) * (1.6 - 0.9 * along * f.aniso)) / (0.25 + v);
        if (c < 1 && c < rel[k2]) {
          rel[k2] = c;
          own[k2] = own[k];
          buckets[(c * B) | 0].push(k2);
        }
      }
    }
  }
  return { own, rel };
}

function sampler(w) {
  const cdf = new Float64Array(NC);
  let s = 0;
  for (let k = 0; k < NC; k++) {
    s += w[k] > 0 ? w[k] : 0;
    cdf[k] = s;
  }
  return () => {
    if (s <= 0) return -1;
    const t = R() * s;
    let lo = 0,
      hi = NC - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (cdf[m] <= t) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
}

function genome(kind) {
  const pal = [
    [STRAW, OCHRE],
    [GREY, STRAW],
    [STRAW, BLEACH],
    [FAWN, RUSSET],
    [GREY, FAWN],
    [FAWN, STRAW],
  ][(R() * 6) | 0];
  const g = {
    kind,
    a: pal[0].slice(),
    b: pal[1].slice(),
    c: [
      [0.25, 0.215, 0.18],
      [0.23, 0.21, 0.19],
      [0.27, 0.225, 0.185],
    ][(R() * 3) | 0],
    kink: rr(0.08, 0.22),
    push: rr(0.5, 1.1),
  };
  if (kind === 0)
    Object.assign(g, {
      len: 0.95,
      culm: 1.15,
      blades: 40,
      culms: 4,
      spread: rr(0.2, 0.35),
      rad: 0.0016,
      tilt: 0.3,
      droop: 0.8,
      head: 1,
      hl: rr(0.13, 0.18),
    });
  else if (kind === 1)
    Object.assign(g, {
      len: 0.8,
      culm: 1.2,
      blades: 70,
      culms: 5,
      spread: rr(0.08, 0.16),
      rad: 0.0011,
      tilt: 0.5,
      droop: 1.2,
      head: 0,
      hl: 0.22,
    });
  else if (kind === 2)
    Object.assign(g, {
      len: 1.3,
      culm: 1.1,
      blades: 50,
      culms: 1.5,
      spread: rr(0.12, 0.22),
      rad: 0.002,
      tilt: 0.45,
      droop: 1.5,
      head: 2,
      hl: 0.12,
      kink: 0.28,
    });
  else
    Object.assign(g, {
      len: 0.8,
      culm: 1.15,
      blades: 40,
      culms: 4,
      spread: rr(0.12, 0.25),
      rad: 0.0011,
      tilt: 0.45,
      droop: 1.0,
      head: R() < 0.5 ? 2 : 0,
      hl: 0.16,
    });
  return g;
}
function forbGenome() {
  const kind = (R() * 3) | 0;
  return {
    kind,
    len: kind === 2 ? 1.0 : 1.15,
    woody: kind !== 0 || R() < 0.5,
    lat: kind === 2 ? 4 : 2,
    knob: kind === 2 ? rr(0.002, 0.0032) : 0.002,
    col: [
      [0.2, 0.16, 0.125],
      [0.18, 0.13, 0.11],
      [0.2, 0.17, 0.135],
      [0.16, 0.125, 0.105],
    ][(R() * 4) | 0],
  };
}

export function growVegetation({ seed = 1, height, trees = [], track, clear, density = 1, outline, wind } = {}) {
  if (wind) {
    const l = Math.hypot(wind[0], wind[1]) || 1;
    [WINDX, WINDZ] = wind[0] === 0.8 && wind[1] === 0.6 ? [0.8, 0.6] : [wind[0] / l, wind[1] / l];
  }
  density = Number.isFinite(+density) ? clamp(+density, 0, 6) : 1;
  const TARGET = Math.round(240000 * density);
  MAXREC = TARGET + 12000;
  if (TARGET <= 0) return { data: new Float32Array(0), count: 0, plants: 0, stats: {} };
  let sd = seed;
  if (typeof sd !== 'number' || !isFinite(sd)) {
    sd = 2166136261;
    for (const ch of String(seed)) sd = Math.imul(sd ^ ch.charCodeAt(0), 16777619);
  }
  sd = (sd | 0) === sd ? sd : Math.floor(sd * 1000) | 0;
  R = rng((sd * 7919 + 101) >>> 0);
  N = makeNoise((sd * 131 + 17) >>> 0);
  H = height || baseHeight;
  let T = (track && track.length ? Array.from(track) : FOX_TRACK).map((p) =>
    Array.isArray(p) || ArrayBuffer.isView(p) ? [p[0], p[1]] : [p.x, p.z],
  );
  const T2 = [T[0]];
  for (let i = 1; i < T.length; i++) {
    const l = T2[T2.length - 1];
    if (Math.hypot(T[i][0] - l[0], T[i][1] - l[1]) > 0.15 || i === T.length - 1) T2.push(T[i]);
  }
  T = T2;
  const trs = (trees || [])
    .map((t) => ({
      x: t.x,
      z: t.z,
      r: t.r ?? (t.v ? t.v.R * t.s : 0.12),
      h: t.h ?? (t.v ? t.v.H * t.s : 12),
      crownR: t.crownR ?? (t.v ? t.v.crownR * t.s : 2.5),
      kind: t.kind,
    }))
    .filter((t) => t.x > X0 - 6 && t.x < X0 + NX * CELL + 6 && t.z > Z0 - 6 && t.z < Z0 + NZ * CELL + 6);
  const near = trs.filter((t) => t.x > BX0 - 1 && t.x < BX1 + 1 && t.z > BZ0 - 1 && t.z < BZ1 + 1);
  const trackDist = (x, z) => {
    if (gTrack[ci(x, z)] > 2.6) return 9;
    let best = 1e9;
    if (T.length === 1) return Math.hypot(x - T[0][0], z - T[0][1]);
    for (let i = 0; i < T.length - 1; i++) {
      const ax = T[i][0],
        az = T[i][1],
        dx = T[i + 1][0] - ax,
        dz = T[i + 1][1] - az;
      let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz + 1e-12);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - ax - dx * t,
        ez = z - az - dz * t,
        d = ex * ex + ez * ez;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };
  D = new Float32Array(MAXREC * 16);
  n = 0;
  pid = 0;
  buildFields(trs, T);
  buildSightlines(T);
  let ex0 = 0,
    ez0 = 0,
    ey0 = 0;
  for (const c of CAMS) {
    ex0 += c.ex / CAMS.length;
    ez0 += c.ez / CAMS.length;
    ey0 += c.ey / CAMS.length;
  }
  const bearing = (x, z) => Math.atan2(x - ex0, -(z - ez0));
  const pts = resample(T, 0.1);
  let pounceZ = 0,
    pn = 0;
  for (const [x, z] of pts)
    if (x > -1.5 + OX && x < 0.5 + OX) {
      pounceZ += z;
      pn++;
    }
  pounceZ = pn ? pounceZ / pn : OX || OZ ? FOX_PATH.pounceLand[1] : 0;
  const pY = H(-0.5 + OX, pounceZ),
    pD = Math.hypot(-0.5 + OX - ex0, pounceZ - ez0);
  const gBack = new Float32Array(NC),
    gSight = gCeil.slice(),
    inB = new Uint8Array(NC);
  for (let k = 0; k < NC; k++) {
    const x = cx(k),
      z = cz(k),
      td = gTrack[k];
    inB[k] = x > BX0 && x < BX1 && z > BZ0 && z < BZ1 && td > TRACK_CLEAR + 0.15 && gTrunk[k] > 0.08 ? 1 : 0;
    let lim =
      td < 0.7 ? 0.06 : td < 1.5 ? 0.06 + 0.06 * smoothstep(0.7, 1.5, td) : 0.12 + 0.38 * smoothstep(1.5, 2.3, td);
    if (td > 2.3) lim = 4;
    const d = Math.hypot(x - ex0, z - ez0);
    if (d > pD && d < pD + 9) {
      const xa = ex0 + ((x - ex0) * pD) / d,
        side = smoothstep(-1.9, -1.4, xa - OX) * (1 - smoothstep(0.4, 0.9, xa - OX));
      if (side > 0) {
        const hp = 0.14 + 0.22 * smoothstep(1.5, 4, d - pD) + 0.8 * smoothstep(4.5, 9, d - pD);
        const c = Math.max(0.08, ey0 + ((pY + hp - ey0) * d) / pD - gH[k]);
        lim = Math.min(lim, c + (4 - c) * (1 - side) * (1 - side));
      }
    }
    gBack[k] = lim;
    gCeil[k] = Math.min(gCeil[k], lim);
  }
  const can2 = blur(gCan, 5),
    via = new Float32Array(NC),
    edge = new Float32Array(NC),
    gapF = new Float32Array(NC);
  for (let k = 0; k < NC; k++) {
    const x = cx(k),
      z = cz(k);
    edge[k] = trs.length ? Math.exp(-(((can2[k] - 0.3) / 0.22) ** 2)) : 0.3;
    gapF[k] = N.fbm2(x * 0.35 + 300, z * 0.35, 2);
    via[k] = clamp(
      0.65 + 0.3 * gMoist[k] + 0.3 * edge[k] - 0.5 * gCan[k] + 0.6 * N.fbm2(x * 0.7, z * 0.7, 2),
      0.05,
      1.2,
    );
  }
  const coarse = resample(T, 1);
  const far = (x, z) => {
    let b = 1e9;
    for (const p of coarse) {
      const d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
      if (d < b) b = d;
    }
    return Math.sqrt(b);
  };
  const founders = [],
    stands = [];
  const standH = () => rr(0.26, 0.43);
  const mkG = (k) => {
    const m = gMoist[k] + gs() * 0.6;
    return genome(m > 0.8 ? (R() < 0.6 ? 2 : 0) : m > 0 ? (R() < 0.6 ? 0 : 1) : R() < 0.6 ? 1 : 3);
  };
  const woodType = (k) => {
    const q = R() + 0.2 * gMoist[k];
    return R() < 0.35 ? 0 : q > 0.95 ? 3 : q > 0.75 ? 2 : 1;
  };
  const addStand = (k, reach, dx, dz, aniso, zone) => {
    const tall = R() < 0.15;
    founders.push({ k, reach, tol: 0.1, dx, dz, aniso });
    stands.push({
      k,
      g: mkG(k),
      f: forbGenome(),
      type: woodType(k),
      hgt: Math.min(standH(), gBack[k] * 0.95),
      zone,
      reach,
      woody: clamp((trs.length ? smoothstep(0.05, 0.4, can2[k]) : 0.4) * 0.8 + (R() < 0.25 ? 0.7 : 0.05), 0, 1),
      tall,
      forby: R() < 0.35 ? 1 : 0.15,
    });
  };
  let b0 = 1e9,
    b1 = -1e9;
  for (const c of CAMS) {
    const b = bearing(c.tx, c.tz),
      h = Math.atan(c.hw);
    b0 = Math.min(b0, b - h);
    b1 = Math.max(b1, b + h);
  }
  b0 -= 0.03;
  b1 += 0.03;
  const pb = pts.map(([x, z]) => [bearing(x, z), Math.hypot(x - ex0, z - ez0)]);
  const gPen = new Float32Array(NC);
  if (outline)
    for (let k = 0; k < NC; k++)
      if (inB[k] && gView[k] > 0.2 && gSight[k] > 1) gPen[k] = outline.at(cx(k), gH[k], cz(k));
  const trackDepth = (b) => {
    let best = 0;
    for (const q of pb) if (Math.abs(q[0] - b) < 0.02 && q[1] > best) best = q[1];
    return best || pD;
  };
  const at = (b, d) => [ex0 + Math.sin(b) * d, ez0 - Math.cos(b) * d];
  const lane = [];
  for (let b = b0 + rr(0, 0.03); b < b1;) {
    const w = rr(0.04, 0.07),
      gap = rr(0.04, 0.06),
      bc = b + w / 2;
    b += w + gap;
    const d0 = trackDepth(bc);
    const cnt = R() < 0.3 ? 1 : 2;
    let dd = d0 + rr(2.8, 5.5),
      got = 0;
    if (gBack[ci(...at(bc, dd))] < 0.3) dd += 1.2;
    for (let i = 0; i < 6 && got < cnt; i++) {
      let best = -1,
        bs = -1;
      for (let t = 0; t < 10; t++) {
        const [x, z] = at(bc, dd + rr(-1, 1.5)),
          k = ci(x, z);
        if (!inB[k] || gTrack[k] < 2 || gSight[k] < 1) continue;
        const s = via[k] * rr(0.7, 1.2) * (1 - 0.6 * smoothstep(0.5, 2, gPen[k]));
        if (s > bs) {
          bs = s;
          best = k;
        }
      }
      if (best >= 0) {
        got++;
        const d = Math.hypot(cx(best) - ex0, cz(best) - ez0);
        lane.push([bc, w / 2, d - 1.8, d + 1.8]);
        addStand(best, rr(1.8, 2.4), Math.sin(bc), -Math.cos(bc), 1.3, 0);
      }
      dd += best >= 0 ? rr(3.5, 5.5) : 1.8;
    }
  }
  const inLane = new Uint8Array(NC),
    inFan = new Uint8Array(NC),
    gFar = new Float32Array(NC).fill(99);
  for (let k = 0; k < NC; k++) {
    if (!inB[k]) continue;
    const x = cx(k),
      z = cz(k),
      b = bearing(x, z),
      d = Math.hypot(x - ex0, z - ez0);
    gFar[k] = far(x, z);
    if ((b > b0 && b < b1) || gView[k] > 0.3) {
      inFan[k] = 1;
      const wob = N.simplex2(x * 0.8 + 11, z * 0.8) * 0.008;
      for (const L of lane)
        if (Math.abs(b - L[0]) + wob < L[1] && d > L[2] && d < L[3]) {
          inLane[k] = 1;
          break;
        }
    }
  }
  for (let k = 0; k < NC; k++) if (inFan[k] && !inLane[k]) via[k] = -1;
  {
    const w = new Float32Array(NC);
    for (let k = 0; k < NC; k++)
      if (inB[k] && !inFan[k] && gSight[k] > 1 && gFar[k] > 2.6 && gFar[k] < 12 && (via[k] > 0.4 || can2[k] > 0.1))
        w[k] = (via[k] * via[k] + 0.2 * can2[k]) * (gFar[k] < 7 ? 1 : 0.25);
    const smp = sampler(w);
    let made = 0;
    for (let i = 0; i < 1500 && made < 36; i++) {
      const k = smp();
      if (k < 0) break;
      const reach = tail(1.2, 0.4, 0.7, 2.0);
      if (stands.some((s) => Math.hypot(cx(s.k) - cx(k), cz(s.k) - cz(k)) < (s.reach + reach) * 0.9 + 0.9)) continue;
      const a = R() * TAU;
      made++;
      addStand(k, reach, Math.cos(a), Math.sin(a), rr(0.4, 1.1), 1);
    }
  }
  const CG = spreadColonies(via, founders);
  const vg = new Float32Array(NC);
  for (let k = 0; k < NC; k++)
    if (CG.own[k] >= 0 && inB[k])
      vg[k] = clamp(0.25 + Math.pow(1 - CG.rel[k], 0.7) * 1.1, 0, 1.15) * (1 - 0.6 * smoothstep(0.8, 2.5, gPen[k]));
  const stats = {},
    fgSpots = [];
  const site = (x, z, hi) => {
    const k = ci(x, z);
    px0 = x;
    pz0 = z;
    py0 = H(x, z);
    gsx = (H(x + 0.3, z) - py0) / 0.3;
    gsz = (H(x, z + 0.3) - py0) / 0.3;
    lod = hi || gView[k] > 0.2 ? 1 : gFar[k] < 8 ? 0.75 : 0.55;
    lx = gLeanX[k];
    lz = gLeanZ[k];
    snowAmt = clamp(0.5 + 1.5 * N.simplex2(x * 0.4, z * 0.4 + 20), 0, 1.2);
    return k;
  };
  const accept = (n0, td, gentle, flat) => {
    if (n === n0) return false;
    if (n >= MAXREC) {
      n = n0;
      return false;
    }
    let top = 0,
      rad2 = 0,
      over = 1;
    for (let i = n0; i < n; i++) {
      const o = i << 4,
        x = D[o + 4],
        y = D[o + 5],
        z = D[o + 6],
        h = y - ground(x, z) + D[o + 7];
      const d2 = (x - px0) ** 2 + (z - pz0) ** 2;
      if (d2 > rad2) rad2 = d2;
      if (h > top) top = h;
      const c = gCeil[ci(x, z)];
      if (h > c && h / c > over) over = h / c;
    }
    const rad = Math.sqrt(rad2);
    if (td - rad < TRACK_CLEAR)
      for (let i = n0; i < n; i++) {
        const o = i << 4;
        if (
          (gTrack[ci(D[o + 4], D[o + 6])] < 0.6 && trackDist(D[o + 4], D[o + 6]) < TRACK_CLEAR) ||
          (gTrack[ci(D[o], D[o + 2])] < 0.6 && trackDist(D[o], D[o + 2]) < TRACK_CLEAR)
        ) {
          n = n0;
          return false;
        }
      }
    if (clear && !clear(px0, pz0, top, rad)) {
      n = n0;
      return false;
    }
    if (over > 1) {
      if (over > (gentle === 2 ? 2.6 : gentle ? 1.8 : 1.6)) {
        if (flat) {
          pid++;
          return true;
        }
        n = n0;
        return false;
      }
      const s = 1 / over,
        lm = Math.hypot(lx, lz) || 1,
        push = (1 - s) * 0.4;
      for (let i = n0; i < n; i++)
        for (let e = 0; e < 8; e += 4) {
          const o = (i << 4) + e,
            g = ground(D[o], D[o + 2]),
            h = D[o + 1] - g;
          if (h > 0) {
            D[o + 1] = g + h * s;
            D[o] += (lx / lm) * h * push;
            D[o + 2] += (lz / lm) * h * push;
          }
        }
    }
    if (outline && !flat && gentle !== 2 && top > 0.12) {
      const s = outline.fit(D, n0, n, py0);
      if (!s) {
        n = n0;
        return false;
      }
      if (s < 1)
        for (let i = n0; i < n; i++)
          for (let e = 0; e < 8; e += 4) {
            const o = (i << 4) + e,
              g = ground(D[o], D[o + 2]);
            if (D[o + 1] > g) D[o + 1] = g + (D[o + 1] - g) * s;
            D[o] = px0 + (D[o] - px0) * (0.4 + 0.6 * s);
            D[o + 2] = pz0 + (D[o + 2] - pz0) * (0.4 + 0.6 * s);
          }
    }
    pid++;
    return true;
  };
  const limit = (want, rad) => {
    let hm = ceilNear(px0, pz0, rad);
    if (clear) {
      let h = Math.min(want, hm);
      for (let i = 0; i < 4; i++) {
        if (clear(px0, pz0, h, rad)) return i ? h : hm;
        h *= 0.6;
      }
      return 0;
    }
    return hm;
  };
  const fill = (name, amount, wfn, fn) => {
    const n0 = n,
      end = Math.min(TARGET, n0 + amount);
    const w = new Float32Array(NC);
    for (let k = 0; k < NC; k++) if (vg[k] > 0) w[k] = wfn(k, stands[CG.own[k]]);
    const smp = sampler(w);
    let miss = 0;
    for (let i = 0; i < 20000 && n < end && miss < 300; i++) {
      const k = smp();
      if (k < 0) break;
      site(cx(k) + (R() - 0.5) * CELL, cz(k) + (R() - 0.5) * CELL);
      const m = n;
      fn(k, stands[CG.own[k]], trackDist(px0, pz0));
      miss = n > m ? 0 : miss + 1;
    }
    stats[name] = (stats[name] || 0) + n - n0;
  };
  {
    const n0 = n;
    const proj = (c, x, y, z) => {
      const dx = x - c.ex,
        dz = z - c.ez,
        d = dx * c.ux + dz * c.uz;
      const lat = -dx * c.uz + dz * c.ux;
      return [0.5 + lat / d / (2 * c.hw), 0.5 - ((y - c.ey) / d - c.slope) / (2 * c.th), d];
    };
    const safeTop = (x, z, g, want) => {
      let top = g + want;
      for (const c of CAMS) {
        const dx = x - c.ex,
          dz = z - c.ez,
          d = dx * c.ux + dz * c.uz;
        if (d < 1 || d > c.L + 0.5) continue;
        const sx = 0.5 + (-dx * c.uz + dz * c.ux) / d / (2 * c.hw);
        const m = 0.025 + (0.03 * Math.abs(1 / d - 1 / c.L)) / (2 * c.th);
        if (sx < c.b[0] - 0.04 - m / 1.8 || sx > c.b[2] + 0.04 + m / 1.8) continue;
        const y = c.ey + (c.slope - (c.b[3] + m - 0.5) * 2 * c.th) * d;
        if (y < top) top = y;
      }
      return top - g;
    };
    const cands = [],
      jit = rr(0, 0.04);
    for (let i = 0; i < CAMS.length; i += 2) {
      const c = CAMS[i],
        mv = CAMS[i + 4 < CAMS.length ? i + 4 : Math.max(0, i - 4)],
        still = 1 - smoothstep(0.3, 2.5, Math.hypot(mv.tx - c.tx, mv.tz - c.tz));
      for (const off of [0.02, 0.07, 0.12, 0.88, 0.93, 0.98])
        for (let f = 0.86; f >= 0.55; f -= 0.02) {
          const sx = off + (off < 0.5 ? jit : -jit);
          if (sx > c.b[0] - 0.15 && sx < c.b[2] + 0.15) continue;
          const d = c.L * f,
            lat = (sx - 0.5) * 2 * c.hw * d,
            x = c.ex + c.ux * d - c.uz * lat,
            z = c.ez + c.uz * d + c.ux * lat,
            k = ci(x, z);
          if (!inB[k] || gTrack[k] < 2) continue;
          const g = H(x, z),
            base = proj(c, x, g, z)[1];
          if (base < 0.82 || base > 1.12) continue;
          const want = Math.min(0.32, c.ey + (c.slope - 0.25 * 2 * c.th) * d - g);
          if (want < 0.08) continue;
          const h = safeTop(x, z, g, want);
          const seen = Math.min(base, 1.03) - proj(c, x, g + h, z)[1];
          if (h > 0.1 && seen > 0.08)
            cands.push({
              x,
              z,
              h,
              c,
              merit: Math.min(seen, 0.18) + 0.15 * f + 0.1 * still - 0.2 * Math.min(off, 1 - off),
            });
        }
    }
    cands.sort((a, b) => b.merit - a.merit);
    const groups = [];
    for (const q of cands) {
      if (groups.length >= 3) break;
      if (!groups.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 1.5 || Math.abs(o.c.t - q.c.t) < 2.5)) groups.push(q);
    }
    const per = (Math.min(0.02, 0.0065 * groups.length) * TARGET) / Math.max(1, groups.length);
    for (const q of groups) {
      fgSpots.push(q);
      stamp(gCeil, q.x, q.z, 0.5, (g, k) => {
        g[k] = Math.max(g[k], q.h * 1.1);
      });
      const G = { ...genome(R() < 0.5 ? 0 : 3), spread: 0.05, blades: 28, culms: 7, tilt: 0.3, kink: 0.1 },
        end = n + per;
      for (let i = 0; i < 40 && n < end; i++) {
        const f = Math.min(1, (n - (end - per)) / per);
        site(q.x + gs() * (0.02 + 0.06 * f), q.z + gs() * 0.1, true);
        const hm = Math.min(q.h * (1 - 0.3 * f), limit(q.h, 0.1));
        if (hm < 0.06) continue;
        const m = n;
        grassPlant(G, 0.7 - 0.4 * f, hm, 0, hm * 1.3, 0);
        accept(m, 9, 2);
      }
    }
    stats.corners = n - n0;
  }
  {
    const n0 = n,
      strays = [
        { ...genome(3), spread: 0.06 },
        { ...genome(2), spread: 0.06 },
      ];
    for (let i = 0; i < 400 * density && n < n0 + 0.012 * TARGET; i++) {
      const p = pts[(R() * pts.length) | 0],
        a = R() * TAU,
        d = rr(0.9, 1.7),
        x = p[0] + Math.cos(a) * d,
        z = p[1] + Math.sin(a) * d,
        k = ci(x, z);
      if (!inB[k] || gapF[k] < 0.05 || (x > -2 + OX && x < 1 + OX && gSight[k] > 1)) continue;
      const td = trackDist(x, z);
      if (td < 0.9) continue;
      site(x, z);
      const hm = limit(0.12, 0.1);
      if (hm < 0.06) continue;
      const m = n;
      grassPlant(strays[(R() * 2) | 0], rr(0.1, 0.3), hm, 0.3, 0.1, 0);
      accept(m, td, 2);
    }
    stats.margin = n - n0;
  }
  const srcs = near.filter((t) => t.h > 2.5);
  {
    const cdf = [];
    let s = 0;
    for (const t of srcs) {
      s += t.crownR * (0.2 + gView[ci(t.x, t.z)]);
      cdf.push(s);
    }
    const src = () => {
      if (!srcs.length) {
        const st = stands[(R() * stands.length) | 0];
        return st ? { x: cx(st.k), z: cz(st.k), crownR: 2, h: 8 } : { x: 0, z: -6, crownR: 5, h: 8 };
      }
      const q = R() * s;
      let i = 0;
      while (i < cdf.length - 1 && cdf[i] < q) i++;
      return srcs[i];
    };
    const drop = (drift) => {
      const t = src(),
        dd = -Math.log(1 - R() * 0.98) * drift * clamp(t.h / 12, 0.4, 1.4);
      const x = t.x + gs() * t.crownR * 0.5 + WINDX * dd,
        z = t.z + gs() * t.crownR * 0.5 + WINDZ * dd;
      return [x, z, ci(x, z)];
    };
    let n0 = n;
    const fg = Math.round(3 * density);
    for (let i = 0, made = 0; i < 2000 && made < fg; i++) {
      const c = CAMS[(R() * CAMS.length) | 0],
        d = c.L * rr(0.75, 0.9),
        lat = (R() - 0.5) * 2 * c.hw * d;
      const x = c.ex + c.ux * d - c.uz * lat,
        z = c.ez + c.uz * d + c.ux * lat,
        k = ci(x, z);
      if (!inB[k] || gView[k] < 0.5 || fgSpots.some((q) => Math.hypot(q.x - x, q.z - z) < 1.2)) continue;
      site(x, z, true);
      const td = trackDist(x, z);
      if (td < 1.0) continue;
      const m = n;
      fallen(0.5, Math.min(0.04, ceilAt(x, z)), 0.22, 0.45);
      if (accept(m, td, 2, true)) {
        made++;
        fgSpots.push({ x, z });
      }
    }
    for (let i = 0; i < 6000 && n < n0 + 0.02 * TARGET; i++) {
      const [x, z, k] = drop(0.8);
      if (!inB[k] || gSight[k] < 1 || gTrack[k] < 2.4 || (inFan[k] && !inLane[k] && R() < 0.9)) continue;
      site(x, z);
      const m = n;
      fallen(1, ceilNear(x, z, 0.4));
      accept(m, trackDist(x, z), true);
    }
    stats.branches = n - n0;
    n0 = n;
    if (srcs.length)
      for (let i = 0; i < 6000 && n < n0 + Math.min(0.008 * TARGET, 600 * srcs.length); i++) {
        const [x, z, k] = drop(1.2);
        if (
          !inB[k] ||
          gSight[k] < 1 ||
          gFar[k] < 5 ||
          gCan[k] < 0.3 ||
          inFan[k] ||
          N.simplex2(x * 0.8 + 7, z * 0.8) < 0.1
        )
          continue;
        site(x, z);
        const m = n;
        debris(Math.round(tail(6, 0.6, 2, 20)), rr(0.15, 0.35));
        accept(m, 9, true);
      }
    stats.debris = n - n0;
  }
  const left = TARGET - n,
    hasIn = stands.some((s) => s.zone === 0),
    hasOut = stands.some((s) => s.zone === 1);
  const shareIn = !hasOut ? 1 : !hasIn ? 0 : 0.65;
  for (const [zone, amt] of [
    [1, left * (1 - shareIn)],
    [0, left * shareIn],
  ]) {
    if (amt <= 0) continue;
    const zw = (s) => (s.zone === zone ? 1 : 0),
      start = n;
    fill(
      'woody',
      amt * 0.2,
      (k, s) => zw(s) * s.woody * vg[k],
      (k, s, td) => {
        const hm = limit(0.8, 0.25);
        if (hm < 0.15) return;
        const type = R() < 0.15 ? (s.type ? 0 : 1) : s.type,
          tall = ((s.tall && R() < 0.5) || R() < 0.04) && hm > 0.8;
        const m = n;
        if (
          woody(type, clamp(vg[k], 0.2, 1), hm, tall ? rr(0.65, 0.95) : s.hgt * (type === 0 ? 1.0 : 0.95)) === false
        ) {
          n = m;
          return;
        }
        accept(m, td, 0);
      },
    );
    fill(
      'mats',
      amt * 0.015,
      (k, s) => zw(s) * smoothstep(0.3, 0.9, gLodge[k] + 0.2),
      (k, s, td) => {
        const m = n;
        mat(s.g, vg[k]);
        accept(m, td, true);
      },
    );
    fill(
      'forbs',
      amt * 0.035,
      (k, s) => zw(s) * s.forby * vg[k],
      (k, s, td) => {
        const hm = limit(0.5, 0.15);
        if (hm < 0.15) return;
        const m = n;
        forb(s.f, vg[k], hm, s.hgt);
        accept(m, td, true);
      },
    );
    fill(
      'grass',
      zone === 0 ? TARGET - n : amt - (n - start),
      (k, s) => zw(s) * vg[k] * vg[k] * (0.15 + 0.85 * smoothstep(0.15, 0.35, gCeil[k])),
      (k, s, td) => {
        const hm = limit(0.5, 0.15);
        if (hm < 0.14) return;
        const m = n;
        grassPlant(
          s.g,
          vg[k] * (0.5 + 0.5 * smoothstep(0.15, 0.4, hm)),
          hm,
          gLodge[k] * 0.45 * rr(0.4, 1),
          Math.min(s.hgt, hm * rr(0.55, 0.95)),
          hm > 0.9 ? (s.tall ? 0.25 : 0.06) : 0,
        );
        accept(m, td, true);
      },
    );
  }
  const count = n;
  bakeVisibility();
  const data = D.slice(0, count * 16);
  D = null;
  CAMS = null;
  return { data, count, plants: pid, stats };
}

function bakeVisibility() {
  const VX = 0.2,
    VY = 0.1,
    MX = 190,
    MZ = 160,
    MY = 16,
    L = MX * MZ;
  const vol = new Float32Array(L * MY);
  for (let i = 0; i < n; i++) {
    const o = i << 4,
      ax = D[o],
      ay = D[o + 1],
      az = D[o + 2],
      dx = D[o + 4] - ax,
      dy = D[o + 5] - ay,
      dz = D[o + 6] - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz),
      area = ((D[o + 3] + D[o + 7]) * (len + D[o + 3] + D[o + 7]) * D[o + 15]) / (VX * VX);
    const g = gH[ci(ax, az)],
      m = Math.min(4, 1 + ((len / 0.15) | 0));
    for (let s = 0; s < m; s++) {
      const u = (s + 0.5) / m,
        x = ((ax + dx * u - X0) / VX) | 0,
        z = ((az + dz * u - Z0) / VX) | 0;
      let y = ((ay + dy * u - g) / VY) | 0;
      y = y < 0 ? 0 : y >= MY ? MY - 1 : y;
      if (x < 1 || z < 1 || x >= MX - 1 || z >= MZ - 1) continue;
      vol[y * L + z * MX + x] += area / m;
    }
  }
  const acc = new Float32Array(L * MY);
  for (let y = MY - 2; y >= 0; y--) {
    const A = y * L,
      B = A + L;
    for (let z = 1; z < MZ - 1; z++)
      for (let x = 1; x < MX - 1; x++) {
        const k = z * MX + x,
          up = acc[B + k] + vol[B + k];
        acc[A + k] =
          0.6 * up +
          0.1 *
            (acc[B + k - 1] +
              acc[B + k + 1] +
              acc[B + k - MX] +
              acc[B + k + MX] +
              vol[B + k - 1] +
              vol[B + k + 1] +
              vol[B + k - MX] +
              vol[B + k + MX]);
      }
  }
  for (let i = 0; i < n; i++) {
    const o = i << 4,
      mx = (D[o] + D[o + 4]) * 0.5,
      my = (D[o + 1] + D[o + 5]) * 0.5,
      mz = (D[o + 2] + D[o + 6]) * 0.5;
    const c = ci(mx, mz),
      h = Math.max(0, my - gH[c]);
    const x = clamp(((mx - X0) / VX) | 0, 0, MX - 1),
      z = clamp(((mz - Z0) / VX) | 0, 0, MZ - 1),
      y = Math.min(MY - 1, (h / VY) | 0);
    const k = y * L + z * MX + x;
    const tau = acc[k] * 0.9 + vol[k] * 0.5;
    const vis = (0.68 + 0.32 * (1 - Math.exp(-h / 0.12))) * Math.exp(-tau * 0.8) * (1 - 0.25 * gCan[c]);
    D[o + 11] = clamp(vis, 0.12, 1);
  }
}

export function growClump({
  seed,
  height,
  x,
  z,
  type = 1,
  hgt = 0.25,
  vig = 0.9,
  lodge = 0.05,
  lean = [WINDX * 0.5, WINDZ * 0.5],
  over,
}) {
  const keep = [MAXREC, keepHead];
  MAXREC = 8000;
  keepHead = 0.6;
  N ||= makeNoise(148);
  H = height;
  D = new Float32Array(MAXREC * 16);
  n = 0;
  pid = 0;
  gH ||= new Float32Array(NC);
  gCan ||= new Float32Array(NC);
  R = rng(seed >>> 0);
  px0 = x;
  pz0 = z;
  py0 = H(x, z);
  gsx = (H(x + 0.15, z) - H(x - 0.15, z)) / 0.3;
  gsz = (H(x, z + 0.15) - H(x, z - 0.15)) / 0.3;
  lod = 1;
  snowAmt = 0.6;
  [lx, lz] = lean;
  for (let a = -3; a <= 3; a++)
    for (let b = -3; b <= 3; b++) {
      const k = ci(x + a * CELL, z + b * CELL);
      gH[k] = H(cx(k), cz(k));
    }
  grassPlant({ ...genome(type), ...over }, vig, 0.5, lodge, hgt, 0);
  bakeVisibility();
  const out = D.slice(0, n * 16);
  D = null;
  [MAXREC, keepHead] = keep;
  return out;
}
