import { rng, clamp, smoothstep } from './util.js';
const M_GRASS = 0,
  M_WOOD = 1,
  M_SNOW = 2,
  M_SEED = 3;
const TAU = Math.PI * 2,
  GOLDEN = 2.39996;
let MAXREC = 20000,
  keepHead = 0.4,
  strands = null,
  frost = 0;
const WINDX = 1,
  WINDZ = 0;
let D, n, pid, R, N, H;
let P = new Float64Array(3 * 64);
let S = new Float64Array(3 * 64);

let px0, py0, pz0, gsx, gsz, lod, lx, lz, snowAmt;

const rnd = () => R();
const rr = (a, b) => a + (b - a) * R();
const gs = () => (R() + R() + R() - 1.5) * 2;
const tail = (med, sig, lo, hi) => clamp(med * Math.exp(sig * R.gauss()), lo, hi);
let gfun = null;
const ground = (x, z) => (gfun ? gfun(x, z) : py0);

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

const col1 = [0, 0, 0],
  col2 = [0, 0, 0];
function blade(x, z, L, r, az, tilt, droop, push, G, lodge) {
  pid++;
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
  pid++;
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
    pid++;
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
  let gx = 0.3 + gs() * 0.35,
    gz = gs() * 0.35;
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

function reeds(G, vig, hmax, hgt) {
  const cnt = Math.max(2, Math.round((4 + 7 * vig) * rr(0.6, 1.3) * (0.5 + 0.5 * lod)));
  const face = Math.atan2(lz, lx),
    rk = 1 / Math.sqrt(Math.max(lod, 0.45));
  for (let c = 0; c < cnt; c++) {
    const x = px0 + gs() * 0.16,
      z = pz0 + gs() * 0.08 + gs() * 0.06;
    const L = Math.min(hmax * rr(0.7, 0.97), hgt * tail(1, 0.22, 0.55, 1.3));
    if (L < 0.2) continue;
    const a = R() * TAU,
      tilt = rr(0.03, 0.2),
      nod = rr(0.25, 0.9);
    const segs = lod > 0.6 ? 6 : 3,
      dead = R() < 0.25;
    bend(
      x,
      ground(x, z) - 0.02,
      z,
      Math.cos(a) * tilt + lx * 0.1,
      1,
      Math.sin(a) * tilt + lz * 0.1,
      L,
      segs,
      nod * 0.6,
      lx * 0.45,
      lz * 0.45,
      dead && R() < 0.4 ? 0.6 : 0,
      rr(0.7, 1.4),
      0.06,
    );
    mixc(col2, G.a, G.b, R(), rr(0.9, 1.08));
    const r = (0.0013 + L * 0.0012) * rk,
      sw = Math.min(0.06, 0.05 * L);
    pipe(r, r * 0.45, col2, M_GRASS, sw, 0, 0.25, 1, 0);
    for (let q = 0; q < (segs + 1) * 3; q++) S[q] = P[q];
    const nl = Math.round((dead ? 1.5 : 3) * (0.4 + 0.6 * lod) + R());
    const c0 = [col2[0], col2[1], col2[2]];
    for (let i = 0; i < nl; i++) {
      const k = 1 + ((R() * (segs - 1.5)) | 0),
        b = face + i * 2.6 + gs() * 0.7;
      mixc(col1, c0, i & 1 ? GREY : BLEACH, rr(0.1, 0.5));
      bend(
        S[k * 3],
        S[k * 3 + 1],
        S[k * 3 + 2],
        Math.cos(b),
        rr(1, 2.2),
        Math.sin(b),
        L * rr(0.25, 0.45),
        lod > 0.6 ? 5 : 3,
        rr(1.3, 2.2),
        lx * 0.6,
        lz * 0.6,
        0,
        0,
        0.1,
      );
      pipe(
        Math.min(0.004, r * 1.3),
        0.0004,
        col1,
        M_GRASS,
        0.008,
        sw * Math.pow((k - 1) / (segs - 1), 1.5),
        0.05,
        1,
        1,
      );
    }
    if (dead || R() > 0.6) continue;
    let ex = S[segs * 3],
      ey = S[segs * 3 + 1],
      ez = S[segs * 3 + 2];
    let dx = ex - S[segs * 3 - 3],
      dy = ey - S[segs * 3 - 2],
      dz = ez - S[segs * 3 - 1];
    let m = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
    dx *= m;
    dy *= m;
    dz *= m;
    const hl = clamp(L * rr(0.12, 0.2), 0.05, 0.17),
      hn = 4,
      ds = hl / hn,
      sag = rr(0.15, 0.35);
    mixc(col1, G.c, [0.36, 0.3, 0.235], 0.75);
    for (let i = 0; i < hn; i++) {
      dy -= sag;
      dx += lx * 0.3;
      dz += lz * 0.3;
      m = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      dx *= m;
      dy *= m;
      dz *= m;
      const nx = ex + dx * ds,
        ny = ey + dy * ds,
        nz = ez + dz * ds;
      emit(ex, ey, ez, r * 0.4, nx, ny, nz, r * 0.3, c0[0], c0[1], c0[2], M_GRASS, sw, 1);
      const per = lod > 0.6 ? 6 : 3,
        prof = Math.sin((Math.PI * (i + 0.7)) / (hn + 0.6));
      for (let q = 0; q < per; q++) {
        const w = R(),
          bx = ex + dx * ds * w,
          by = ey + dy * ds * w,
          bz = ez + dz * ds * w;
        const l = hl * (0.15 + 0.22 * prof) * rr(0.7, 1.2),
          ux = dx + gs() * 0.35 + lx * 0.3,
          uy = dy + gs() * 0.3 - 0.25,
          uz = dz + gs() * 0.35 + lz * 0.3;
        const mm = l / Math.sqrt(ux * ux + uy * uy + uz * uz);
        emit(
          bx,
          by,
          bz,
          0.0014 * rk,
          bx + ux * mm,
          by + uy * mm,
          bz + uz * mm,
          0.0018 * rk,
          col1[0],
          col1[1],
          col1[2],
          M_SEED,
          sw,
          0.45,
        );
      }
      ex = nx;
      ey = ny;
      ez = nz;
    }
  }
}

const HABITS = [
  {
    canes: 8,
    fan: 0.45,
    arch: 0.85,
    lat: 5,
    latL: 0.3,
    ang: 0.45,
    twigs: 2,
    sag: 0.3,
    base: [0.2, 0.165, 0.13],
    tip: [0.235, 0.16, 0.11],
    s0: 0.0026,
  },
  {
    canes: 7,
    fan: 0.42,
    arch: 1.25,
    lat: 6,
    latL: 0.24,
    ang: 0.7,
    twigs: 1.6,
    sag: 0.7,
    base: [0.2, 0.155, 0.135],
    tip: [0.23, 0.15, 0.12],
    s0: 0.0022,
  },
  {
    canes: 6,
    fan: 0.6,
    arch: 0.75,
    lat: 6,
    latL: 0.42,
    ang: 0.65,
    twigs: 3,
    sag: 0.45,
    base: [0.205, 0.18, 0.16],
    tip: [0.22, 0.16, 0.14],
    s0: 0.0024,
  },
];
const A0 = new Float64Array(72),
  A1 = new Float64Array(72),
  A2 = new Float64Array(72);

function shoot(B, x, y, z, a, e, L, segs, arch, turn) {
  const ds = L / segs;
  B[0] = x;
  B[1] = y;
  B[2] = z;
  const w = gs() * 0.5;
  for (let i = 0; i < segs; i++) {
    const u = (i + 0.5) / segs;
    e -= (arch / segs) * (0.4 + 1.2 * u);
    a += (turn + w * (u - 0.5)) / segs + gs() * 0.03;
    if (e < -1.2) e = -1.2;
    const c = Math.cos(e);
    x += Math.cos(a) * c * ds;
    z += Math.sin(a) * c * ds;
    y += Math.sin(e) * ds;
    const g = ground(x, z) + 0.02;
    if (y < g && i > 1) {
      y = g;
      if (e < 0) e = 0;
    }
    B[i * 3 + 3] = x;
    B[i * 3 + 4] = y;
    B[i * 3 + 5] = z;
  }
}
let SH, SHC, SHH, SHR;
function woodSeg(B, segs, r0, r1, t0, t1) {
  const swAt = (t) => 0.014 * SHH * Math.pow(Math.min(1.2, Math.max(0, t)), 1.5);
  let ra = r0;
  for (let i = 0; i < segs; i++) {
    const o = i * 3,
      u = (i + 1) / segs,
      rb = r0 + (r1 - r0) * u,
      t = t0 + (t1 - t0) * (i / segs),
      k = smoothstep(0.1, 0.9, t);
    let cr = (SHC[0] + (SH.tip[0] - SHC[0]) * k) * SHR,
      cg = (SHC[1] + (SH.tip[1] - SHC[1]) * k) * SHR,
      cb = (SHC[2] + (SH.tip[2] - SHC[2]) * k) * SHR;
    if (frost) {
      const f = frost * 0.15 * k;
      cr += (0.5 - cr) * f;
      cg += (0.49 - cg) * f;
      cb += (0.48 - cb) * f;
    }
    const fine = r0 < 0.0011;
    emit(
      B[o],
      B[o + 1],
      B[o + 2],
      ra,
      B[o + 3],
      B[o + 4],
      B[o + 5],
      rb,
      cr,
      cg,
      cb,
      fine && twigDry ? M_GRASS : M_WOOD,
      Math.min(0.05, swAt(t)),
      fine ? 0.8 : 1,
    );
    ra = rb;
  }
}
let twigDry = false;
function twigSnow(B, segs, r, t) {
  for (let i = 1; i < segs; i++) {
    const o = i * 3,
      dx = B[o + 3] - B[o],
      dy = B[o + 4] - B[o + 1],
      dz = B[o + 5] - B[o + 2],
      L = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (Math.abs(dy) > 0.5 * L || R() > 0.35 * snowAmt) continue;
    const th = Math.min(0.005, r * 1.4 + 0.0012),
      a = rr(0, 0.3),
      b = a + Math.min(0.65, 0.07 / L),
      m = (a + b) / 2,
      up = r + th * 0.4,
      sw = 0.01 * SHH * t;
    const mx = B[o] + dx * m,
      my = B[o + 1] + dy * m + up,
      mz = B[o + 2] + dz * m;
    snow(B[o] + dx * a, B[o + 1] + dy * a + up * 0.8, B[o + 2] + dz * a, th * 0.35, mx, my, mz, th, sw);
    snow(mx, my, mz, th, B[o] + dx * b, B[o + 1] + dy * b + up * 0.8, B[o + 2] + dz * b, th * 0.35, sw);
  }
}

function shrub(habit, vig, h, outA = NaN) {
  const n0 = n;
  SH = HABITS[habit];
  SHH = h;
  SHR = rr(0.95, 1.06);
  SHC = SH.base;
  const det = 0.3 + 0.7 * lod,
    rk = 1 / Math.sqrt(Math.max(lod, 0.4));
  const canes = Math.max(3, Math.round(SH.canes * (0.55 + 0.6 * vig) * rr(0.8, 1.25) * (0.5 + 0.5 * lod)));
  const crown = 0.04 + h * 0.1,
    bias = isNaN(outA) ? Math.atan2(lz, lx) : outA;
  for (let c = 0; c < canes; c++) {
    const a = c * GOLDEN + gs() * 0.5,
      az = c % 3 === 0 ? bias + gs() * 0.6 : a;
    const outer = c / canes,
      tilt = 0.06 + SH.fan * (0.3 + outer) * rr(0.6, 1.3);
    const L = h * tail(1.05, 0.18, 0.6, 1.2) * (1 + SH.arch * 0.25) * (1 - 0.2 * outer);
    const x = px0 + Math.cos(az) * crown * R(),
      z = pz0 + Math.sin(az) * crown * R();
    const segs = Math.max(4, Math.round((6 + L * 5) * (0.5 + 0.5 * lod)));
    shoot(
      A0,
      x,
      ground(x, z) - 0.03,
      z,
      az,
      Math.PI / 2 - tilt - 0.1,
      L,
      segs,
      SH.arch * (0.5 + outer) * rr(0.7, 1.4),
      gs() * 1.1,
    );
    const r0 = Math.min(0.0036, SH.s0 * (0.6 + 0.6 * L)) * Math.min(rk, 1.3);
    SHR = rr(0.93, 1.08);
    woodSeg(A0, segs, r0, 0.0007 * rk, 0, 1);
    if (snowAmt > 0.8) twigSnow(A0, segs, r0 * 0.7, 0.6);
    const nl = Math.round(SH.lat * det * rr(0.7, 1.3) * (0.6 + 0.5 * L));
    for (let i = 0; i < nl; i++) {
      const u = rr(0.3, 0.9),
        k = clamp(Math.round(u * segs), 1, segs - 1),
        o = k * 3;
      const dx = A0[o + 3] - A0[o],
        dy = A0[o + 4] - A0[o + 1],
        dz = A0[o + 5] - A0[o + 2];
      const pa = Math.atan2(dz, dx),
        pe = Math.atan2(dy, Math.hypot(dx, dz));
      const side = (i & 1 ? 1 : -1) * rr(0.6, 1.6);
      const la = pa + side * 0.9,
        le = clamp(pe - SH.ang * rr(0.2, 1) + (pe < 0.3 ? 0.5 : 0), -0.1, 1.45);
      const ll = L * SH.latL * (1.25 - 0.7 * u) * rr(0.65, 1.3),
        ls = lod > 0.6 ? 4 : 2;
      shoot(
        A1,
        A0[o],
        A0[o + 1],
        A0[o + 2],
        la,
        le,
        ll,
        ls,
        SH.sag * rr(0.5, 1.5) * (habit === 0 ? 0.6 : 1),
        gs() * 0.8,
      );
      const lr = (r0 + (0.0007 - r0) * u) * 0.6;
      woodSeg(A1, ls, Math.max(lr, 0.0008), 0.00055 * rk, u, Math.min(1.1, u + 0.3));
      const nt = Math.round(SH.twigs * det * rr(0.5, 1.6));
      for (let j = 0; j < nt; j++) {
        const q = Math.max(1, Math.min(ls - 1, 1 + ((R() * ls) | 0))) * 3;
        shoot(
          A2,
          A1[q],
          A1[q + 1],
          A1[q + 2],
          la + (j & 1 ? 1 : -1) * rr(0.5, 1.2),
          clamp(le + rr(-0.2, 0.4), 0, 1.4),
          ll * rr(0.25, 0.5),
          2,
          SH.sag,
          gs(),
        );
        woodSeg(A2, 2, 0.0007 * Math.min(rk, 1.25), 0.0004 * Math.min(rk, 1.25), 0.85, 1.1);
      }
    }
  }
  let top = 0.01;
  for (let i = n0; i < n; i++) top = Math.max(top, D[i * 16 + 5] - py0);
  const s = clamp(h / top, 0.6, 1.15);
  for (let i = n0; i < n; i++)
    for (let e = 0; e < 8; e += 4) {
      const o = i * 16 + e;
      D[o] = px0 + (D[o] - px0) * s;
      D[o + 2] = pz0 + (D[o + 2] - pz0) * s;
      if (D[o + 1] > py0) D[o + 1] = py0 + (D[o + 1] - py0) * s;
    }
}

function wisps(G, cnt, h, dir) {
  for (let i = 0; i < cnt; i++) {
    const L = h * rr(0.5, 1.15);
    blade(
      px0 + gs() * 0.07,
      pz0 + gs() * 0.1,
      L,
      G.rad * rr(0.8, 1.1),
      dir + gs() * 0.6,
      rr(0.05, 0.35),
      rr(0.5, 1.2),
      0.3,
      G,
      0,
    );
  }
}

export const PALETTES = [
  [STRAW, BLEACH],
  [OCHRE, [0.4, 0.32, 0.21]],
  [GREY, FAWN],
  [RUSSET, [0.33, 0.25, 0.19]],
  [
    [0.31, 0.295, 0.27],
    [0.42, 0.4, 0.37],
  ],
  [FAWN, OCHRE],
  [BLEACH, STRAW],
  [
    [0.33, 0.3, 0.22],
    [0.41, 0.38, 0.3],
  ],
];

export function growLegacy(seed, fn, o = {}) {
  if (!D) D = new Float32Array(MAXREC * 16);
  n = 0;
  pid = 0;
  R = rng(seed);
  H = o.ground || (() => 0);
  px0 = 0;
  py0 = 0;
  pz0 = 0;
  gsx = 0;
  gsz = 0;
  lod = o.lod ?? 1;
  lx = o.lean ?? 0.45;
  lz = 0;
  snowAmt = o.snow ?? 0.3;
  keepHead = o.heads ?? 0.5;
  frost = o.frost ?? 0;
  gfun = o.ground || null;
  fn(API);
  gfun = null;
  return D.slice(0, n * 16);
}
const API = {
  genome,
  forbGenome,
  grassPlant,
  forb,
  mat,
  reeds,
  shrub,
  wisps,
  woody,
  fallen,
  debris,
  blade,
  culm,
  get R() {
    return R;
  },
};
