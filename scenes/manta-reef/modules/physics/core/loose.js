const G = 9.81;

export function fergusonChurch(d, R, nu = 1e-6, C1 = 18, C2 = 1.0) {
  const Rg = R * G;
  return (Rg * d * d) / (C1 * nu + Math.sqrt(0.75 * C2 * Rg * d * d * d));
}

export function shieldsCritical(d, R, nu = 1e-6) {
  const ds = d * Math.cbrt((R * G) / (nu * nu));
  return 0.3 / (1 + 1.2 * ds) + 0.055 * (1 - Math.exp(-0.02 * ds));
}

export const BED_CF = 0.05;
export const BED_CF_DIST = 0.066;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const SS = 24,
  DS = 11;

function fsin(x) {
  x *= 0.15915494;
  x -= Math.floor(x + 0.5);
  const y = 8 * x - 16 * x * (x < 0 ? -x : x);
  return y * (0.775 + 0.225 * (y < 0 ? -y : y));
}

const CE = 9;

function law(E) {
  if (E <= 0) return 0;
  const e = (6 * E) / (6 + E);
  return e * Math.sqrt(e);
}

function gatherDemand(K, tick, rec, stale, out) {
  const O = K.cOrd,
    C = K.cE,
    T = K.cT,
    S = K.cS,
    L = K.cList,
    n = O.length;
  let d = 0,
    a = 0,
    nl = 0;
  for (let q = 0; q < n; q++) {
    const c = O[q],
      e = c * CE;
    const sup = C[e + 3];
    if (sup < 1) C[e + 3] = sup + rec < 1 ? sup + rec : 1;
    if (C[e] <= 0) continue;
    if (tick - T[c * 3] > stale) {
      C[e] = 0;
      continue;
    }
    const ld = C[e + 5],
      s = S[c];
    d += s * ld * C[e + 3];
    a += s * C[e + 6];
    L[nl++] = c;
  }
  out[0] = d;
  out[1] = a;
  out[2] = 0;
  out[3] = nl;
}
function nextHot(K, cur, tick, age) {
  const O = K.cOrd,
    W = K.cW,
    T = K.cT,
    n = O.length;
  for (let s = 0; s < K.scanLeft; s++) {
    const c = O[cur];
    if (W[c] > tick && tick - T[c * 3] >= age) {
      K.scanLeft -= s;
      return cur;
    }
    if (++cur === n) cur = 0;
  }
  K.scanLeft = 0;
  K.cur = cur;
  return -1;
}

function bedLookup(grid, H, x, z) {
  const N = grid.N,
    lim = N - 1.001;
  let fx = (x - grid.x0) * grid.ix,
    fz = (z - grid.z0) * grid.iz;
  fx = fx < 0 ? 0 : fx > lim ? lim : fx;
  fz = fz < 0 ? 0 : fz > lim ? lim : fz;
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = j * N + i;
  const a = H[k] + (H[k + 1] - H[k]) * u,
    k2 = k + N;
  return a + (H[k2] + (H[k2 + 1] - H[k2]) * u - a) * v;
}
function ss(x) {
  return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
}
function rr(st) {
  const rs = (st[0] = (st[0] + 0x6d2b79f5) | 0);
  let t = Math.imul(rs ^ (rs >>> 15), 1 | rs);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function advectParcels(S, dt) {
  const P = S.ps,
    A = S.act,
    D = S.dead,
    H = S.H,
    st = S.st,
    grid = S;
  const kd = Math.exp(-dt / 0.3),
    bOn = S.bOn,
    gC = S.gEffC,
    brake = 0.6 * gC * dt,
    relC = Math.min(1, dt / 0.08);
  const uc2 = S.uc2,
    lift = S.lift,
    x0 = S.bx0,
    x1 = S.bx1,
    z0 = S.bz0,
    z1 = S.bz1,
    y1 = S.by1;
  const n = S.nAct,
    phase = S.tick & 3;
  let keep = 0,
    nd = 0;
  for (let s = 0; s < n; s++) {
    const i = A[s],
      o = i * SS;
    const age = P[o + 9] + dt,
      life = P[o + 10],
      kind = P[o + 15];
    let x = P[o],
      y = P[o + 1],
      z = P[o + 2],
      h = P[o + 20];
    let dying = P[o + 14],
      dil = 1,
      fin,
      fout;
    if (kind < 2) {
      const kx = P[o + 6] * kd,
        ky = P[o + 7] * kd,
        kz = P[o + 8] * kd;
      P[o + 6] = kx;
      P[o + 7] = ky;
      P[o + 8] = kz;
      let vy = P[o + 4] + ky;
      const top = P[o + 21];
      if (top > 0 && vy > 0) {
        const r = 1 - (y - h) / top;
        vy *= r > 0 ? (r > 0.5 ? 1 : 2 * r) : 0;
      }
      x += (P[o + 3] + kx) * dt;
      y += vy * dt;
      z += (P[o + 5] + kz) * dt;
      if ((i & 3) === phase || y - h < 0.025) {
        h = bedLookup(grid, H, x, z);
        P[o + 20] = h;
      }
      if (y < h) {
        y = h;
        if (age > 0.3) dying = 1;
      }
      if (kind === 1) {
        fin = 2;
        fout = 2 / life;
        dil = 0.25;
      } else {
        fin = 4;
        fout = 2.5 / life;
        dil = 0.15;
      }
    } else if (kind === 3) {
      let vx = P[o + 3],
        vy = P[o + 4],
        vz = P[o + 5];
      const ux = P[o + 6],
        uz = P[o + 8],
        sp = Math.sqrt(ux * ux + uz * uz) + 1e-9;
      const on = bOn * P[o + 18],
        ex = (sp - 0.7 * on) / (0.6 * on);
      const k = ex <= 0 ? 0 : (ex > 1 ? 1 : ex) * P[o + 23];
      const rl = Math.min(1, relC * (P[o + 22] < 0.3 ? 0.4 : 1));
      vx += (ux * k - vx) * rl;
      vz += (uz * k - vz) * rl;
      const air = y > h + 1e-4 || vy > 0;
      const gb = gC * P[o + 22];
      if (air) {
        vy -= gb * dt;
        if (vy < -P[o + 11]) vy = -P[o + 11];
      } else if (ex > 0.5 && rr(st) < dt * 2.5 * Math.min(ex, 1.5))
        vy = Math.sqrt(2 * gb * P[o + 21] * (0.3 + 0.7 * rr(st)) * Math.min(1, lift));
      x += vx * dt;
      y += vy * dt;
      z += vz * dt;
      h = bedLookup(grid, H, x, z);
      P[o + 20] = h;
      if (y <= h || !air) {
        y = h;
        if (vy < 0) vy = 0;
      }
      P[o + 3] = vx;
      P[o + 4] = vy;
      P[o + 5] = vz;
      fin = 3;
      fout = 3 / life;
      dil = 0;
    } else {
      let vx = P[o + 3],
        vy = P[o + 4],
        vz = P[o + 5];
      const ux = P[o + 6],
        uz = P[o + 8],
        us = P[o + 16],
        ws = P[o + 11];
      const sp = Math.sqrt(ux * ux + uz * uz) + 1e-9;
      const moving = us * us > uc2 * 0.85;
      if (y > h + 1e-4 || vy > 0) {
        vy -= gC * dt;
        if (vy < -ws) vy = -ws;
        const tv = moving ? 0.7 : 0.5,
          rl = Math.min(1, relC * 1.5);
        vx += (ux * tv - vx) * rl;
        vz += (uz * tv - vz) * rl;
      } else if (moving) {
        const v = Math.min(5 * us, 0.5 * sp);
        vx += ((ux / sp) * v - vx) * relC;
        vz += ((uz / sp) * v - vz) * relC;
        const E = (us * us) / uc2 - 1;
        if (E > 0.2 && lift > 0 && rr(st) < dt * (1.5 + 2 * (E < 4 ? E : 4)))
          vy = Math.sqrt(2 * gC * 0.15 * P[o + 21] * rr(st) * (0.4 + E / (2 + E)));
      } else {
        const c = Math.sqrt(vx * vx + vz * vz),
          f = c > brake ? 1 - brake / c : 0;
        vx *= f;
        vz *= f;
        if (c < 0.003 && age > 0.2) dying = 1;
      }
      x += vx * dt;
      y += vy * dt;
      z += vz * dt;
      const air = y > h + 1e-4;
      h = bedLookup(grid, H, x, z);
      P[o + 20] = h;
      if (y <= h || (!air && vy === 0)) {
        y = h;
        if (vy < 0) {
          vy = 0;
          vx *= 0.6;
          vz *= 0.6;
        }
      }
      P[o + 3] = vx;
      P[o + 4] = vy;
      P[o + 5] = vz;
      fin = 6;
      fout = 2.5 / life;
      dil = 0;
    }
    if (x < x0 || x > x1 || z < z0 || z > z1 || y > y1) dying = 1;
    P[o] = x;
    P[o + 1] = y;
    P[o + 2] = z;
    P[o + 9] = age;
    if (dying !== 0) P[o + 14] = dying;
    let fade = P[o + 13];
    if (dying !== 0) {
      fade -= dt * (kind === 2 ? 2 : 1.43);
      P[o + 13] = fade;
    }
    if (age >= life || fade <= 0) {
      P[o] = P[o + 1] = P[o + 2] = P[o + 17] = 0;
      D[nd++] = i;
      continue;
    }
    P[o + 17] = (P[o + 12] * ss(age * fin) * ss((life - age) * fout) * ss(fade)) / (1 + age * dil);
    A[keep++] = i;
  }
  S.nDead = nd;
  S.nAct = keep;
}

function driftEdge(g, grid, x, y, z, h) {
  let e = x - g.x0,
    q = g.x1 - x;
  if (q < e) e = q;
  q = y - g.y0;
  if (q < e) e = q;
  q = g.y1 - y;
  if (q < e) e = q;
  q = z - g.z0;
  if (q < e) e = q;
  q = g.z1 - z;
  if (q < e) e = q;
  q = (y - h) * 3;
  if (q < e) e = q;
  return ss(e * g.ie);
}
function advectDrift(D, g, grid, dt, ax, ay, az) {
  const st = g.settle,
    inv = 1 / 1.2;
  for (let i = g.first; i < g.end; i++) {
    const o = i * DS,
      state = D[o + 9];
    if (state === 2) {
      D[o + 7] += 1;
      continue;
    }
    D[o + 3] += ax;
    D[o + 4] += ay;
    D[o + 5] += az;
    const x = D[o] + D[o + 3] * dt,
      y = D[o + 1] + (D[o + 4] - st) * dt,
      z = D[o + 2] + D[o + 5] * dt;
    D[o] = x;
    D[o + 1] = y;
    D[o + 2] = z;
    let age = D[o + 6];
    let w = 1;
    if (age < 1.2) {
      age += dt;
      D[o + 6] = age;
      w = ss(age * inv);
    }
    let h = D[o + 10];
    if (y - h < g.edge) {
      h = bedLookup(grid, grid.H, x, z);
      D[o + 10] = h;
    }
    const e = driftEdge(g, grid, x, y, z, h);
    w *= e;
    let done = e <= 0;
    if (state === 1) {
      const f = D[o + 7] + 2 * dt;
      D[o + 7] = f;
      w *= ss(1 - f);
      done = f >= 1;
    }
    if (done) {
      D[o + 8] = 0;
      D[o + 9] = 2;
      D[o + 7] = 0;
    } else D[o + 8] = w;
  }
}
function copyOut(src, stride, wofs, dst, n) {
  for (let i = 0, o = 0, q = 0; i < n; i++, o += stride, q += 4) {
    dst[q] = src[o];
    dst[q + 1] = src[o + 1];
    dst[q + 2] = src[o + 2];
    dst[q + 3] = src[o + wofs];
  }
}

export function createLoose(env) {
  const rhoW = env.waterDensity || 1025;
  const nu = env.waterVisc || 1e-6;
  const dt0 = env.dt || 1 / 60;
  const B = env.bounds || { min: [-10, -10, -10], max: [10, 0, 10] };
  const bmin = B.min,
    bmax = B.max;
  const hasBase = typeof env.baseFlow === 'function';
  const rst = new Int32Array([Math.imul((env.seed === undefined ? 1 : +env.seed) | 0, 0x9e3779b1) ^ 0x5bd1e995]);
  let tick = 0;
  const rnd = () => rr(rst);
  const f3 = [0, 0, 0],
    b3 = [0, 0, 0],
    n3 = [0, 1, 0],
    m3 = [0, 1, 0];
  const ground = (x, z) => env.ground(x, z);
  const sandAt = env.sandAt ? (x, z) => env.sandAt(x, z) : () => 1;
  const sdf = env.sdf ? env.sdf.bind(env) : (x, y, z) => y - env.ground(x, z);
  const sdfN = env.sdfNormal
    ? env.sdfNormal.bind(env)
    : (x, y, z, o) => {
        o[0] = 0;
        o[1] = 1;
        o[2] = 0;
        return y - env.ground(x, z);
      };
  const bodyDefs = [];
  let sedDef = null;
  const driftDefs = [];
  let nDrift = 0;
  function addBodies(list) {
    const first = bodyDefs.length;
    for (const b of list || []) bodyDefs.push(b);
    return { first, count: bodyDefs.length - first };
  }
  function addSediment(o = {}) {
    const max = Math.max(0, (o.max === undefined ? 6000 : o.max) | 0);
    sedDef = { ...o, max };
    return { first: 0, count: max };
  }
  function addDrift(o = {}) {
    const count = Math.max(0, (o.count === undefined ? 3000 : o.count) | 0);
    const first = nDrift;
    driftDefs.push({ ...o, first, count });
    nDrift += count;
    return { first, count };
  }
  let GN = 0,
    gx0 = 0,
    gz0 = 0,
    gix = 1,
    giz = 1,
    gH,
    gS,
    GRID;
  function buildBedCache() {
    GN = 129;
    gx0 = bmin[0];
    gz0 = bmin[2];
    const sx = bmax[0] - bmin[0],
      sz = bmax[2] - bmin[2];
    gix = (GN - 1) / sx;
    giz = (GN - 1) / sz;
    gH = new Float32Array(GN * GN);
    gS = new Float32Array(GN * GN);
    GRID = { N: GN, x0: gx0, z0: gz0, ix: gix, iz: giz, H: gH };
    for (let j = 0; j < GN; j++)
      for (let i = 0; i < GN; i++) {
        const x = gx0 + i / gix,
          z = gz0 + j / giz,
          h = ground(x, z);
        let s = sandAt(x, z);
        s = s > 0 ? Math.min(1, s) : 0;
        if (s > 0 && sdf(x, h + 0.06, z) < 0.02) s = 0;
        gH[j * GN + i] = h;
        gS[j * GN + i] = s;
      }
  }
  const bedH = (x, z) => bedLookup(GRID, gH, x, z);
  function bedS(x, z) {
    const fx = (x - gx0) * gix + 0.5,
      fz = (z - gz0) * giz + 0.5;
    if (fx < 0 || fz < 0 || fx >= GN || fz >= GN) return 0;
    return gS[(fz | 0) * GN + (fx | 0)];
  }
  const BS = 32;
  let NB = 0,
    bs,
    bp,
    bRest;
  const P_ = 14;
  function axisOf(o) {
    const x = bs[o + 9],
      y = bs[o + 10],
      z = bs[o + 11],
      w = bs[o + 12];
    bs[o + 13] = 2 * (x * y - w * z);
    bs[o + 14] = 1 - 2 * (x * x + z * z);
    bs[o + 15] = 2 * (y * z + w * x);
  }
  function quatFromAxis(o, ax, ay, az) {
    const l = Math.hypot(ax, ay, az) || 1;
    ax /= l;
    ay /= l;
    az /= l;
    let qx = az,
      qz = -ax,
      qw = 1 + ay;
    if (qw < 1e-6) {
      qx = 1;
      qz = 0;
      qw = 0;
    }
    const m = Math.hypot(qx, qz, qw);
    bs[o + 9] = qx / m;
    bs[o + 10] = 0;
    bs[o + 11] = qz / m;
    bs[o + 12] = qw / m;
    axisOf(o);
  }
  const t3 = new Float64Array(3);
  function invI(o, p, x, y, z) {
    const ax = bs[o + 13],
      ay = bs[o + 14],
      az = bs[o + 15];
    const it = bp[p + 8],
      d = (bp[p + 7] - it) * (x * ax + y * ay + z * az);
    t3[0] = it * x + d * ax;
    t3[1] = it * y + d * ay;
    t3[2] = it * z + d * az;
  }
  function effK(o, p, rx, ry, rz, nx, ny, nz) {
    const cx = ry * nz - rz * ny,
      cy = rz * nx - rx * nz,
      cz = rx * ny - ry * nx;
    invI(o, p, cx, cy, cz);
    return 1 + cx * t3[0] + cy * t3[1] + cz * t3[2];
  }
  function impulse(o, p, rx, ry, rz, ix, iy, iz) {
    bs[o + 3] += ix;
    bs[o + 4] += iy;
    bs[o + 5] += iz;
    invI(o, p, ry * iz - rz * iy, rz * ix - rx * iz, rx * iy - ry * ix);
    bs[o + 6] += t3[0];
    bs[o + 7] += t3[1];
    bs[o + 8] += t3[2];
  }
  function cvx(o, ry, rz) {
    return bs[o + 3] + bs[o + 7] * rz - bs[o + 8] * ry;
  }
  function cvy(o, rx, rz) {
    return bs[o + 4] + bs[o + 8] * rx - bs[o + 6] * rz;
  }
  function cvz(o, rx, ry) {
    return bs[o + 5] + bs[o + 6] * ry - bs[o + 7] * rx;
  }
  const C = new Float64Array(10 * 3);
  let calm = false;
  function resistance(o, p, tx, ty, tz, sand) {
    const mu = bp[p + 5];
    let mur = bp[p + 6];
    const seat = bs[o + 29];
    if (!bp[p + 11]) mur *= 0.55 + 0.45 * sand;
    if (mur > mu) mur = mu;
    if (bp[p + 1] === 0) return mur + seat;
    const a = Math.abs(tx * bs[o + 13] + ty * bs[o + 14] + tz * bs[o + 15]);
    const v = mur + (mu - mur) * a * a;
    return seat > 0 ? Math.max(v, bp[p + 6] + seat) : v;
  }
  function nearMovers(i) {
    const M = env.movers;
    if (!M || !M.length) return;
    const o = i * BS,
      p = i * P_,
      r = bp[p],
      h = bp[p + 1],
      R = r + h;
    for (let m = 0; m < nContactM; m++) {
      const mv = contactM[m],
        c = mv.c;
      const dx = bs[o] - c[0],
        dy = bs[o + 1] - c[1],
        dz = bs[o + 2] - c[2];
      const lim = (mv.bound || 1) + R + 0.01;
      if (dx * dx + dy * dy + dz * dz > lim * lim) continue;
      const v = mv.v || ZERO;
      const ns = h > 0 ? 3 : 1;
      for (let s = 0; s < ns; s++) {
        const e = ns === 1 ? 0 : (s - 1) * h;
        const rx = bs[o + 13] * e,
          ry = bs[o + 14] * e,
          rz = bs[o + 15] * e;
        const d = env.moverContact(mv, bs[o] + rx, bs[o + 1] + ry, bs[o + 2] + rz, m3);
        if (!(d < r)) continue;
        wake(o);
        let nx = m3[0],
          ny = m3[1],
          nz = m3[2];
        let pen = r - d,
          squeeze = false;
        const gd = sdfN(bs[o] + rx, bs[o + 1] + ry, bs[o + 2] + rz, n3);
        if (gd < r + 0.02 + pen) {
          const dn = nx * n3[0] + ny * n3[1] + nz * n3[2];
          if (dn < 0) {
            let sx = nx - dn * n3[0],
              sy = ny - dn * n3[1],
              sz = nz - dn * n3[2];
            let sl = Math.hypot(sx, sy, sz);
            if (sl < 0.3) {
              let px = bs[o] - c[0] + v[0] * 0.2,
                py = bs[o + 1] - c[1],
                pz = bs[o + 2] - c[2] + v[2] * 0.2;
              const q = px * n3[0] + py * n3[1] + pz * n3[2];
              sx = px - q * n3[0] + 1e-3 * Math.cos(i);
              sy = py - q * n3[1];
              sz = pz - q * n3[2];
              sl = Math.hypot(sx, sy, sz) || 1;
            }
            if (dn < -0.3) {
              squeeze = true;
              nx = sx / sl;
              ny = sy / sl;
              nz = sz / sl;
              pen = Math.min(pen, 0.5 * r + 0.01);
            }
          }
        }
        const cx = rx - nx * r,
          cy = ry - ny * r,
          cz = rz - nz * r;
        const ux = cvx(o, cy, cz) - v[0],
          uy = cvy(o, cx, cz) - v[1],
          uz = cvz(o, cx, cy) - v[2];
        const vn = ux * nx + uy * ny + uz * nz;
        if (vn < 0) {
          const e2 = vn < -0.3 ? 0.15 : 0;
          const j = (-(1 + e2) * vn) / effK(o, p, cx, cy, cz, nx, ny, nz);
          impulse(o, p, cx, cy, cz, nx * j, ny * j, nz * j);
          const tx = ux - vn * nx,
            ty = uy - vn * ny,
            tz = uz - vn * nz;
          const tl = Math.hypot(tx, ty, tz);
          if (tl > 1e-6) {
            const jt = Math.min(0.4 * j, tl / effK(o, p, cx, cy, cz, tx / tl, ty / tl, tz / tl)) / tl;
            impulse(o, p, cx, cy, cz, -tx * jt, -ty * jt, -tz * jt);
          }
        }
        const s2 = Math.min(pen, r + 0.05);
        bs[o] += nx * s2;
        bs[o + 1] += ny * s2;
        bs[o + 2] += nz * s2;
        if (squeeze) {
          for (let it = 0; it < 12; it++) {
            const dd = env.moverContact(mv, bs[o] + rx, bs[o + 1] + ry, bs[o + 2] + rz, m3);
            if (!(dd < r)) break;
            const st = Math.max(r - dd, 0.1 * r);
            bs[o] += nx * st;
            bs[o + 1] += ny * st;
            bs[o + 2] += nz * st;
          }
        }
      }
    }
  }
  const ZERO = [0, 0, 0];
  function wake(o) {
    if (bs[o + 17]) bs[o + 28] = 1e6;
    bs[o + 17] = 0;
    bs[o + 16] = 0;
  }
  function hydro(o, p, dt, ux, uy, uz) {
    const ex = bs[o + 21] && !calm ? bp[p + 12] : 1,
      kp = bp[p + 3] * ex,
      ka = bp[p + 4] * ex;
    const hg = 0.5 * bp[p + 2] * dt;
    let vx = bs[o + 3],
      vy = bs[o + 4] - hg,
      vz = bs[o + 5];
    let rx = vx - ux,
      ry = vy - uy,
      rz = vz - uz;
    if (bp[p + 1] > 0) {
      const ax = bs[o + 13],
        ay = bs[o + 14],
        az = bs[o + 15];
      const a = rx * ax + ry * ay + rz * az;
      rx -= a * ax;
      ry -= a * ay;
      rz -= a * az;
      const sp = Math.sqrt(rx * rx + ry * ry + rz * rz);
      const fp = 1 / (1 + kp * sp * dt),
        fa = a / (1 + ka * Math.abs(a) * dt);
      rx = rx * fp + fa * ax;
      ry = ry * fp + fa * ay;
      rz = rz * fp + fa * az;
    } else {
      const sp = Math.sqrt(rx * rx + ry * ry + rz * rz);
      const f = 1 / (1 + kp * sp * dt);
      rx *= f;
      ry *= f;
      rz *= f;
    }
    bs[o + 3] = ux + rx;
    bs[o + 4] = uy + ry - hg;
    bs[o + 5] = uz + rz;
    if (bs[o + 21] && !calm) {
      const nx = bs[o + 18],
        ny = bs[o + 19],
        nz = bs[o + 20];
      const lx = -rx,
        ly = -ry,
        lz = -rz;
      const dn = lx * nx + ly * ny + lz * nz;
      const q2 = lx * lx + ly * ly + lz * lz - dn * dn;
      const L = bp[p + 10] * ex * q2 * dt;
      bs[o + 3] += nx * L;
      bs[o + 4] += ny * L;
      bs[o + 5] += nz * L;
    }
    const ad = 1 - Math.min(0.5, (bp[p + 1] > 0 ? 2.5 : 1.5) * dt);
    bs[o + 6] *= ad;
    bs[o + 7] *= ad;
    bs[o + 8] *= ad;
  }
  function gatherStatic(o, p, margin) {
    const r = bp[p],
      h = bp[p + 1];
    let n = 0;
    if (h > 0 && sdf(bs[o], bs[o + 1], bs[o + 2]) > r + h + margin + 0.01) return 0;
    const ns = h > 0 ? 2 : 1;
    for (let s = 0; s < ns; s++) {
      const e = ns === 1 ? 0 : s ? h : -h;
      const ex = bs[o + 13] * e,
        ey = bs[o + 14] * e,
        ez = bs[o + 15] * e;
      const d = sdfN(bs[o] + ex, bs[o + 1] + ey, bs[o + 2] + ez, n3);
      if (d < r + margin) {
        let nx = n3[0],
          ny = n3[1],
          nz = n3[2];
        if (!(nx * nx + ny * ny + nz * nz > 0.5)) {
          nx = 0;
          ny = 1;
          nz = 0;
        }
        const c = n * 10;
        n++;
        C[c] = ex - nx * r;
        C[c + 1] = ey - ny * r;
        C[c + 2] = ez - nz * r;
        C[c + 3] = nx;
        C[c + 4] = ny;
        C[c + 5] = nz;
        C[c + 6] = r - d;
        C[c + 7] = 0;
        C[c + 8] = 1 / effK(o, p, C[c], C[c + 1], C[c + 2], nx, ny, nz);
        const vn = cvx(o, C[c + 1], C[c + 2]) * nx + cvy(o, C[c], C[c + 2]) * ny + cvz(o, C[c], C[c + 1]) * nz;
        C[c + 9] = vn < -0.6 && !calm ? -0.12 * vn : 0;
      }
    }
    return n;
  }
  function project(o, p) {
    const r = bp[p],
      h = bp[p + 1];
    if (sdf(bs[o], bs[o + 1], bs[o + 2]) > r + h) return;
    for (let it = 0; it < (h > 0 ? 4 : 2); it++) {
      let worst = 0,
        wx = 0,
        wy = 0,
        wz = 0,
        we = 0;
      const ns = h > 0 ? 2 : 1;
      let d0 = 0,
        d1 = 0;
      for (let s = 0; s < ns; s++) {
        const e = ns === 1 ? 0 : s ? h : -h;
        const d = sdfN(bs[o] + bs[o + 13] * e, bs[o + 1] + bs[o + 14] * e, bs[o + 2] + bs[o + 15] * e, n3);
        const pen = r - d;
        if (s === 0) d0 = pen;
        else d1 = pen;
        if (pen > worst) {
          worst = pen;
          wx = n3[0];
          wy = n3[1];
          wz = n3[2];
          we = e;
        }
      }
      if (worst <= 1e-6) return;
      if (ns === 2 && !(d0 > 0 && d1 > 0)) {
        const ax = bs[o + 13],
          ay = bs[o + 14],
          az = bs[o + 15];
        const dn = wx * ax + wy * ay + wz * az;
        const gx = wx - dn * ax,
          gy = wy - dn * ay,
          gz = wz - dn * az;
        const g2 = gx * gx + gy * gy + gz * gz;
        if (g2 > 0.2) {
          const k = Math.min(0.6 * worst, 0.3 * h) / g2 / we;
          const rx = (ay * gz - az * gy) * k,
            ry = (az * gx - ax * gz) * k,
            rz = (ax * gy - ay * gx) * k;
          rotate(o, rx, ry, rz, 1);
          continue;
        }
      }
      bs[o] += wx * worst;
      bs[o + 1] += wy * worst;
      bs[o + 2] += wz * worst;
    }
  }
  function rotate(o, wx, wy, wz, dt) {
    const qx = bs[o + 9],
      qy = bs[o + 10],
      qz = bs[o + 11],
      qw = bs[o + 12];
    const h = 0.5 * dt;
    let x = qx + h * (wx * qw + wy * qz - wz * qy);
    let y = qy + h * (wy * qw + wz * qx - wx * qz);
    let z = qz + h * (wz * qw + wx * qy - wy * qx);
    let w = qw - h * (wx * qx + wy * qy + wz * qz);
    const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    bs[o + 9] = x * l;
    bs[o + 10] = y * l;
    bs[o + 11] = z * l;
    bs[o + 12] = w * l;
    axisOf(o);
  }
  function stepBody(i, dt) {
    const o = i * BS,
      p = i * P_,
      r = bp[p],
      h = bp[p + 1];
    const ux = calm ? 0 : bs[o + 22],
      uy = calm ? 0 : bs[o + 23],
      uz = calm ? 0 : bs[o + 24];
    hydro(o, p, dt, ux, uy, uz);
    const margin = Math.max(2e-4, Math.min(0.004, 0.1 * r));
    const n = gatherStatic(o, p, margin);
    bs[o + 21] = 0;
    if (n > 0) {
      const its = n > 1 ? 6 : 1;
      for (let it = 0; it < its; it++)
        for (let k = 0; k < n; k++) {
          const c = k * 10,
            rx = C[c],
            ry = C[c + 1],
            rz = C[c + 2],
            nx = C[c + 3],
            ny = C[c + 4],
            nz = C[c + 5];
          const vn = cvx(o, ry, rz) * nx + cvy(o, rx, rz) * ny + cvz(o, rx, ry) * nz;
          let tgt = C[c + 9];
          if (C[c + 6] < 0 && tgt === 0) tgt = C[c + 6] / dt;
          let j = (tgt - vn) * C[c + 8];
          const nj = Math.max(0, C[c + 7] + j);
          j = nj - C[c + 7];
          C[c + 7] = nj;
          if (j !== 0) impulse(o, p, rx, ry, rz, nx * j, ny * j, nz * j);
        }
      let J = 0,
        nx = 0,
        ny = 0,
        nz = 0;
      for (let k = 0; k < n; k++) {
        const c = k * 10,
          j = C[c + 7];
        J += j;
        nx += C[c + 3] * (j + 1e-9);
        ny += C[c + 4] * (j + 1e-9);
        nz += C[c + 5] * (j + 1e-9);
      }
      const nl = Math.hypot(nx, ny, nz);
      if (J > 0 && nl > 0) {
        nx /= nl;
        ny /= nl;
        nz /= nl;
        bs[o + 18] = nx;
        bs[o + 19] = ny;
        bs[o + 20] = nz;
        bs[o + 21] = 1;
        const ax = bs[o + 13],
          ay = bs[o + 14],
          az = bs[o + 15];
        const vx = bs[o + 3],
          vy = bs[o + 4],
          vz = bs[o + 5];
        const vn = vx * nx + vy * ny + vz * nz;
        let tx = vx - vn * nx,
          ty = vy - vn * ny,
          tz = vz - vn * nz;
        const sand = bedS(bs[o], bs[o + 2]);
        const rockMix = sand * (Math.abs(bs[o + 1] - r - bedH(bs[o], bs[o + 2])) < 0.05 + r ? 1 : 0);
        const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
        const iIt = h > 0 ? bp[p + 7] : bp[p + 8];
        const beta = 1 / (r * r * iIt);
        if (tl > 1e-9) {
          const mu = resistance(o, p, tx / tl, ty / tl, tz / tl, rockMix);
          const dv = Math.min(tl, mu * J);
          const f = dv / tl;
          bs[o + 3] -= tx * f;
          bs[o + 4] -= ty * f;
          bs[o + 5] -= tz * f;
          tx -= tx * f;
          ty -= ty * f;
          tz -= tz * f;
        }
        const muS = bp[p + 5];
        let wx = ny * tz - nz * ty,
          wy = nz * tx - nx * tz,
          wz = nx * ty - ny * tx;
        wx /= r;
        wy /= r;
        wz /= r;
        let dwx = wx - bs[o + 6],
          dwy = wy - bs[o + 7],
          dwz = wz - bs[o + 8];
        if (h > 0) {
          const wa = wx * ax + wy * ay + wz * az;
          const ca = bs[o + 6] * ax + bs[o + 7] * ay + bs[o + 8] * az;
          const da = wa - ca;
          const ox = bs[o + 6] - ca * ax,
            oy = bs[o + 7] - ca * ay,
            oz = bs[o + 8] - ca * az;
          const ol = Math.sqrt(ox * ox + oy * oy + oz * oz);
          if (ol > 1e-9 && n === 2) {
            const dec = Math.min(1, (muS * J * 0.5 * h * bp[p + 8]) / ol);
            bs[o + 6] -= ox * dec;
            bs[o + 7] -= oy * dec;
            bs[o + 8] -= oz * dec;
          }
          dwx = da * ax;
          dwy = da * ay;
          dwz = da * az;
        }
        const dl = Math.sqrt(dwx * dwx + dwy * dwy + dwz * dwz);
        if (dl > 1e-9) {
          const lim = Math.min(1, (muS * J) / (r * beta) / dl);
          bs[o + 6] += dwx * lim;
          bs[o + 7] += dwy * lim;
          bs[o + 8] += dwz * lim;
        }
      }
    }
    if (calm) {
      const dmp = 1 - 4 * dt;
      for (let k = 3; k < 9; k++) bs[o + k] *= dmp;
    }
    bs[o] += bs[o + 3] * dt;
    bs[o + 1] += bs[o + 4] * dt;
    bs[o + 2] += bs[o + 5] * dt;
    const wl = Math.hypot(bs[o + 6], bs[o + 7], bs[o + 8]);
    if (wl > 200) {
      const s = 200 / wl;
      bs[o + 6] *= s;
      bs[o + 7] *= s;
      bs[o + 8] *= s;
    }
    if (wl > 1e-9) rotate(o, bs[o + 6], bs[o + 7], bs[o + 8], dt);
    project(o, p);
    const lo0 = bmin[0] + r,
      hi0 = bmax[0] - r,
      lo2 = bmin[2] + r,
      hi2 = bmax[2] - r;
    if (bs[o] < lo0) {
      bs[o] = lo0;
      bs[o + 3] = Math.abs(bs[o + 3]) * 0.2;
    } else if (bs[o] > hi0) {
      bs[o] = hi0;
      bs[o + 3] = -Math.abs(bs[o + 3]) * 0.2;
    }
    if (bs[o + 2] < lo2) {
      bs[o + 2] = lo2;
      bs[o + 5] = Math.abs(bs[o + 5]) * 0.2;
    } else if (bs[o + 2] > hi2) {
      bs[o + 2] = hi2;
      bs[o + 5] = -Math.abs(bs[o + 5]) * 0.2;
    }
    if (bs[o + 1] > bmax[1]) {
      bs[o + 1] = bmax[1];
      if (bs[o + 4] > 0) bs[o + 4] = 0;
    }
    const gb = ground(bs[o], bs[o + 2]);
    if (bs[o + 1] < gb - r) {
      bs[o + 1] = gb + r;
      bs[o + 4] = 0;
    }
  }
  function shouldWake(o, p, ux, uy, uz) {
    const nx = bs[o + 18],
      ny = bs[o + 19],
      nz = bs[o + 20],
      g = bp[p + 2];
    const sp = Math.sqrt(ux * ux + uy * uy + uz * uz),
      ex = bp[p + 12];
    let ax = ex * bp[p + 3] * sp * ux,
      ay = ex * bp[p + 3] * sp * uy - g,
      az = ex * bp[p + 3] * sp * uz;
    if (bp[p + 1] > 0) {
      const a0 = bs[o + 13],
        a1 = bs[o + 14],
        a2 = bs[o + 15];
      const a = ux * a0 + uy * a1 + uz * a2;
      const px = ux - a * a0,
        py = uy - a * a1,
        pz = uz - a * a2;
      const kp = ex * bp[p + 3] * Math.hypot(px, py, pz),
        ka = ex * bp[p + 4] * Math.abs(a) * a;
      ax = kp * px + ka * a0;
      ay = kp * py + ka * a1 - g;
      az = kp * pz + ka * a2;
    }
    const dn = ux * nx + uy * ny + uz * nz;
    const an = ax * nx + ay * ny + az * nz + ex * bp[p + 10] * (sp * sp - dn * dn);
    if (an >= 0) return true;
    const tn = ax * nx + ay * ny + az * nz;
    const tx = ax - tn * nx,
      ty = ay - tn * ny,
      tz = az - tn * nz;
    const tl = Math.hypot(tx, ty, tz);
    if (tl < 1e-9) return false;
    return tl > -an * resistance(o, p, tx / tl, ty / tl, tz / tl, bs[o + 25]);
  }
  let order;
  function closest(oa, pa, ob, pb) {
    const ha = bp[pa + 1],
      hb = bp[pb + 1];
    const d1x = 2 * ha * bs[oa + 13],
      d1y = 2 * ha * bs[oa + 14],
      d1z = 2 * ha * bs[oa + 15];
    const d2x = 2 * hb * bs[ob + 13],
      d2y = 2 * hb * bs[ob + 14],
      d2z = 2 * hb * bs[ob + 15];
    const rx = bs[oa] - 0.5 * d1x - bs[ob] + 0.5 * d2x,
      ry = bs[oa + 1] - 0.5 * d1y - bs[ob + 1] + 0.5 * d2y,
      rz = bs[oa + 2] - 0.5 * d1z - bs[ob + 2] + 0.5 * d2z;
    const a = 4 * ha * ha,
      e = 4 * hb * hb;
    const f = d2x * rx + d2y * ry + d2z * rz;
    let s = 0,
      t = 0;
    if (a <= 1e-12) {
      if (e > 1e-12) t = clamp(f / e, 0, 1);
    } else {
      const c = d1x * rx + d1y * ry + d1z * rz;
      if (e <= 1e-12) s = clamp(-c / a, 0, 1);
      else {
        const b = d1x * d2x + d1y * d2y + d1z * d2z,
          den = a * e - b * b;
        s = den > 1e-14 ? clamp((b * f - c * e) / den, 0, 1) : 0;
        t = (b * s + f) / e;
        if (t < 0) {
          t = 0;
          s = clamp(-c / a, 0, 1);
        } else if (t > 1) {
          t = 1;
          s = clamp((b - c) / a, 0, 1);
        }
      }
    }
    seg[0] = (s - 0.5) * d1x;
    seg[1] = (s - 0.5) * d1y;
    seg[2] = (s - 0.5) * d1z;
    seg[3] = (t - 0.5) * d2x;
    seg[4] = (t - 0.5) * d2y;
    seg[5] = (t - 0.5) * d2z;
  }
  const seg = new Float64Array(6);
  function collideBodies() {
    for (let i = 1; i < NB; i++) {
      const v = order[i],
        key = bs[v * BS] - bp[v * P_] - bp[v * P_ + 1];
      let j = i - 1;
      while (j >= 0 && bs[order[j] * BS] - bp[order[j] * P_] - bp[order[j] * P_ + 1] > key) {
        order[j + 1] = order[j];
        j--;
      }
      order[j + 1] = v;
    }
    for (let i = 0; i < NB; i++) {
      const a = order[i],
        oa = a * BS,
        pa = a * P_,
        Ra = bp[pa] + bp[pa + 1],
        hi = bs[oa] + Ra;
      for (let j = i + 1; j < NB; j++) {
        const b = order[j],
          ob = b * BS,
          pb = b * P_,
          Rb = bp[pb] + bp[pb + 1];
        if (bs[ob] - Rb > hi) break;
        if (bs[oa + 17] && bs[ob + 17]) continue;
        const RR = Ra + Rb;
        const dx = bs[ob] - bs[oa],
          dy = bs[ob + 1] - bs[oa + 1],
          dz = bs[ob + 2] - bs[oa + 2];
        if (dx * dx + dy * dy + dz * dz >= RR * RR) continue;
        closest(oa, pa, ob, pb);
        let nx = dx + seg[3] - seg[0],
          ny = dy + seg[4] - seg[1],
          nz = dz + seg[5] - seg[2];
        const dist = Math.sqrt(nx * nx + ny * ny + nz * nz),
          pen = bp[pa] + bp[pb] - dist;
        if (pen <= 0) continue;
        if (dist < 1e-9) {
          nx = 0;
          ny = 1;
          nz = 0;
        } else {
          nx /= dist;
          ny /= dist;
          nz /= dist;
        }
        const vx = bs[ob + 3] - bs[oa + 3],
          vy = bs[ob + 4] - bs[oa + 4],
          vz = bs[ob + 5] - bs[oa + 5];
        const vn = vx * nx + vy * ny + vz * nz;
        if (vn < -0.03 || pen > 0.3 * Math.min(bp[pa], bp[pb])) {
          if (bs[oa + 17]) wake(oa);
          if (bs[ob + 17]) wake(ob);
        }
        const ia = bs[oa + 17] ? 0 : bp[pa + 9],
          ib = bs[ob + 17] ? 0 : bp[pb + 9],
          is = ia + ib;
        const wa = ia / is,
          wb = ib / is;
        const mv = pen * 0.8;
        bs[oa] -= nx * mv * wa;
        bs[oa + 1] -= ny * mv * wa;
        bs[oa + 2] -= nz * mv * wa;
        bs[ob] += nx * mv * wb;
        bs[ob + 1] += ny * mv * wb;
        bs[ob + 2] += nz * mv * wb;
        if (vn < 0) {
          const jn = -vn * 1.1;
          let ix = nx * jn,
            iy = ny * jn,
            iz = nz * jn;
          const tx = vx - vn * nx,
            ty = vy - vn * ny,
            tz = vz - vn * nz,
            tl = Math.hypot(tx, ty, tz);
          if (tl > 1e-9) {
            const f = Math.min(0.7, (0.4 * jn) / tl);
            ix -= tx * f;
            iy -= ty * f;
            iz -= tz * f;
          }
          bs[oa + 3] -= ix * wa;
          bs[oa + 4] -= iy * wa;
          bs[oa + 5] -= iz * wa;
          bs[ob + 3] += ix * wb;
          bs[ob + 4] += iy * wb;
          bs[ob + 5] += iz * wb;
        }
        if (wa > 0) {
          project(oa, pa);
          if (ny < -0.5) ((bs[oa + 21] = 1), (bs[oa + 26] = 1));
        }
        if (wb > 0) {
          project(ob, pb);
          if (ny > 0.5) ((bs[ob + 21] = 1), (bs[ob + 26] = 1));
        }
      }
    }
  }
  function naturalOnset(p) {
    const g = bp[p + 2],
      m = 0.3;
    return g > 0 ? Math.sqrt((m * g) / (bp[p + 3] + m * bp[p + 10])) : 0;
  }
  function seatBody(o) {
    const ny = bs[o + 19];
    if (!(bs[o + 27] > 1) || ny < 0.72) {
      bs[o + 29] = 0;
      bs[o + 30] = 0;
      return;
    }
    const tn = Math.sqrt(1 - ny * ny) / ny;
    bs[o + 29] = 0.9 * tn;
    bs[o + 30] = 0;
  }
  function initBodies() {
    NB = bodyDefs.length;
    bs = new Float64Array(NB * BS);
    bp = new Float64Array(NB * P_);
    order = new Int32Array(NB);
    for (let i = 0; i < NB; i++) {
      const d = bodyDefs[i],
        o = i * BS,
        p = i * P_;
      order[i] = i;
      const r = Math.max(5e-4, d.radius || 0.02);
      const L = d.length || 0;
      const h = L > 2 * r ? 0.5 * (L - 2 * r) : 0;
      const rho = d.density || 2200;
      const ca = h > 0 ? 1.0 : 0.5;
      const reff = rho + ca * rhoW;
      const V = (4 / 3) * Math.PI * r ** 3 + Math.PI * r * r * 2 * h;
      const cd = d.drag || 1.1;
      const Aend = Math.PI * r * r,
        Aside = Aend + 4 * r * h;
      bp[p] = r;
      bp[p + 1] = h;
      bp[p + 2] = ((rho - rhoW) * G) / reff;
      bp[p + 3] = (0.5 * rhoW * cd * Aside) / (V * reff);
      bp[p + 4] = (0.5 * rhoW * 0.8 * Aend) / (V * reff);
      bp[p + 5] = d.friction === undefined ? 0.6 : d.friction;
      bp[p + 6] = d.rolling === undefined ? 0.3 : d.rolling;
      bp[p + 11] = d.rolling === undefined ? 0 : 1;
      bp[p + 7] = 1 / (0.45 * r * r);
      const lt = 2 * (h + r);
      bp[p + 8] = 1 / (h > 0 ? (lt * lt) / 12 + (r * r) / 4 : 0.45 * r * r);
      bp[p + 9] = 1 / (V * reff);
      bp[p + 10] = 0.4 * bp[p + 3] * (h > 0 ? 0.8 : 1);
      const uNat = naturalOnset(p);
      bp[p + 12] = uNat > 0 ? clamp((uNat / 0.36) ** 1.2, 0.3, 2.0) : 1;
      const pos = d.position || [0, 0, 0];
      bs[o] = pos[0];
      bs[o + 1] = pos[1];
      bs[o + 2] = pos[2];
      bs[o + 12] = 1;
      bs[o + 14] = 1;
      bs[o + 19] = 1;
      let ax = d.axis;
      const doSettle = d.settle !== false;
      if (h > 0) {
        if (!ax) {
          const an = rnd() * 6.2832;
          ax = [Math.cos(an), 0, Math.sin(an)];
        }
        let [x, y, z] = ax;
        if (doSettle && Math.hypot(x, z) < 0.3 * Math.hypot(x, y, z)) {
          x += 0.5 * Math.hypot(x, y, z) || 0.5;
        }
        quatFromAxis(o, x, y, z);
      }
      if (d.velocity) {
        bs[o + 3] = d.velocity[0];
        bs[o + 4] = d.velocity[1];
        bs[o + 5] = d.velocity[2];
      }
      if (doSettle) {
        let x = bs[o],
          y = bs[o + 1],
          z = bs[o + 2];
        const gb = ground(x, z);
        if (y < gb + r) y = gb + r;
        for (let k = 0; k < 200 && sdf(x, y, z) < r * 0.5; k++) y += Math.max(r, 0.02);
        for (let k = 0; k < 400; k++) {
          const dd = sdf(x, y, z) - r;
          if (dd < 1e-4) break;
          const st = Math.max(dd * 0.9, r * 0.25);
          y -= Math.min(st, 1);
          if (y <= gb + r) {
            y = gb + r;
            break;
          }
          if (dd < r * 0.3 && sdf(x, y, z) >= dd + r - 1e-9) {
            y += st;
            break;
          }
        }
        bs[o + 1] = y;
        bs[o + 27] = d.rolling === undefined && d.lodged !== false ? 2 : 1;
      } else bs[o + 27] = 0;
    }
    if (NB) {
      calm = true;
      const hdt = 1 / 60;
      for (let i = 0; i < NB; i++) if (!bs[i * BS + 27]) bs[i * BS + 17] = 1;
      for (let s = 0; s < 150; s++) {
        for (let i = 0; i < NB; i++) {
          const o = i * BS;
          if (bs[o + 27] > 1 && bs[o + 21]) {
            const n0 = bs[o + 18],
              n1 = bs[o + 19],
              n2 = bs[o + 20],
              vn = bs[o + 3] * n0 + bs[o + 4] * n1 + bs[o + 5] * n2;
            if (n1 > 0.72) {
              bs[o + 3] = vn * n0;
              bs[o + 4] = vn * n1;
              bs[o + 5] = vn * n2;
            }
          }
        }
        for (let i = 0; i < NB; i++) {
          const o = i * BS;
          if (!bs[o + 17]) stepBody(i, hdt);
        }
        collideBodies();
      }
      calm = false;
      for (let i = 0; i < NB; i++) {
        const o = i * BS,
          p = i * P_,
          r = bp[p];
        bs[o + 25] = bedS(bs[o], bs[o + 2]) * (Math.abs(bs[o + 1] - r - bedH(bs[o], bs[o + 2])) < 0.05 + r ? 1 : 0);
        if (bs[o + 27]) {
          for (let k = 3; k < 9; k++) bs[o + k] = 0;
          bs[o + 16] = 0;
          bs[o + 17] = 1;
          if (!bs[o + 21]) {
            const dd = sdfN(bs[o], bs[o + 1], bs[o + 2], n3);
            bs[o + 18] = n3[0];
            bs[o + 19] = n3[1];
            bs[o + 20] = n3[2];
            if (dd > r + bp[p + 1] + 0.02 && !bs[o + 26]) bs[o + 17] = 0;
            bs[o + 21] = 1;
          }
          seatBody(o);
          if (shouldWake(o, p, 0, 0, 0)) bs[o + 17] = 0;
        } else bs[o + 17] = 0;
      }
    }
    bRest = new Float32Array(NB * 8);
    writeBodies(bRest);
  }
  function sampleBodyFlow(o, p) {
    const r = bp[p];
    env.flow(bs[o], bs[o + 1] + Math.max(0, 0.03 - r), bs[o + 2], f3);
    bs[o + 22] = f3[0];
    bs[o + 23] = f3[1];
    bs[o + 24] = f3[2];
    bs[o + 28] = 1;
  }
  const bSleepN = Math.max(3, Math.round(0.2 / dt0)),
    bAwakeN = Math.max(2, Math.round(0.07 / dt0));
  function stepBodies(dt) {
    if (!NB) return;
    let any = false;
    for (let i = 0; i < NB; i++) {
      const o = i * BS,
        p = i * P_;
      if (bs[o + 17]) {
        if ((i + tick) % bSleepN === 0 || bs[o + 28] === 0) {
          sampleBodyFlow(o, p);
          if (shouldWake(o, p, bs[o + 22], bs[o + 23], bs[o + 24])) wake(o);
        }
        if (bs[o + 17] && nContactM) nearMovers(i);
        if (bs[o + 17]) continue;
      }
      any = true;
      if (bs[o + 28] === 0 || (bs[o + 28] += 1) > bAwakeN + 1) sampleBodyFlow(o, p);
      const r = bp[p];
      const sp = Math.hypot(bs[o + 3], bs[o + 4], bs[o + 5]);
      const hx = bs[o],
        hy = bs[o + 1],
        hz = bs[o + 2];
      const nsub = clamp(Math.ceil((sp * dt) / (0.7 * r)), 1, 6);
      for (let s = 0; s < nsub; s++) stepBody(i, dt / nsub);
      if (nContactM) {
        const x0 = bs[o],
          y0 = bs[o + 1],
          z0 = bs[o + 2];
        const was = bs[o + 16];
        bs[o + 16] = -1;
        nearMovers(i);
        if (bs[o + 16] === 0 || x0 !== bs[o] || y0 !== bs[o + 1] || z0 !== bs[o + 2]) {
          project(o, p);
          bs[o + 16] = 0;
        } else bs[o + 16] = was;
      }
      if (bs[o + 29] > 0 && (bs[o + 30] += Math.hypot(bs[o] - hx, bs[o + 1] - hy, bs[o + 2] - hz)) > r) {
        bs[o + 29] = 0;
        bs[o + 31] = 1;
      }
      const v2 = bs[o + 3] ** 2 + bs[o + 4] ** 2 + bs[o + 5] ** 2;
      const w2 = (bs[o + 6] ** 2 + bs[o + 7] ** 2 + bs[o + 8] ** 2) * r * r;
      if (bs[o + 21] && v2 < 1e-4 && w2 < 4e-4) {
        bs[o + 16] += dt;
        if (bs[o + 16] > 0.4) {
          bs[o + 25] = bedS(bs[o], bs[o + 2]) * (Math.abs(bs[o + 1] - r - bedH(bs[o], bs[o + 2])) < 0.05 + r ? 1 : 0);
          if (bs[o + 26]) {
            bs[o + 18] = 0;
            bs[o + 19] = 1;
            bs[o + 20] = 0;
            bs[o + 26] = 0;
          }
          if (bs[o + 29] === 0) {
            seatBody(o);
            if (bs[o + 31]) bs[o + 29] *= 0.6;
          }
          if (!shouldWake(o, p, bs[o + 22], bs[o + 23], bs[o + 24])) {
            bs[o + 17] = 1;
            bs[o + 16] = 0;
            for (let k = 3; k < 9; k++) bs[o + k] = 0;
          } else bs[o + 16] = 0.2;
        }
      } else bs[o + 16] = 0;
    }
    if (any) collideBodies();
  }
  function writeBodies(out) {
    for (let i = 0; i < NB; i++) {
      const o = i * BS,
        q = i * 8;
      out[q] = bs[o];
      out[q + 1] = bs[o + 1];
      out[q + 2] = bs[o + 2];
      out[q + 3] = bp[i * P_];
      out[q + 4] = bs[o + 9];
      out[q + 5] = bs[o + 10];
      out[q + 6] = bs[o + 11];
      out[q + 7] = bs[o + 12];
    }
  }
  let NP = 0,
    ps,
    act,
    nAct = 0,
    fq,
    fqT,
    fHead = 0,
    fCount = 0,
    K = null;
  let nc = 0,
    cnx = 0,
    cnz = 0,
    csx = 1,
    csz = 1,
    carea = 1,
    cX,
    cY,
    cZ,
    cS,
    cOrd,
    nOrd = 0;
  let cF,
    cT,
    cW,
    cE,
    cList,
    curBg = 0,
    curHot = 0,
    curSm = 0,
    lazy = 0;
  const LAY = [0.06, 0.35, 0.9],
    NL = 3;
  const cfg = {};
  const TAU = 0.3;
  let cLT, cB, cBT;
  const hold = Math.max(3, Math.round(0.25 / dt0));
  const ticks = (s) => Math.max(1, Math.round(s / dt0));
  const perStep = (n60) => Math.max(1, Math.round(n60 * Math.min(1.4, Math.max(0.75, Math.sqrt(dt0 * 60)))));
  let forage = [],
    NF = 0,
    clock = 0;
  function initSediment() {
    NP = sedDef ? sedDef.max : 0;
    forage = []
      .concat(sedDef && sedDef.forage ? sedDef.forage : [])
      .filter((f) => f && typeof f.sprites === 'function');
    NF = forage.length ? Math.floor(clamp(sedDef.forageShare ?? 0.6, 0, 1) * NP) : 0;
    NP -= NF;
    clock = env.time || 0;
    ps = new Float32Array(NP * SS);
    act = new Int32Array(NP);
    fq = new Int32Array(NP);
    fqT = new Int32Array(NP);
    nAct = 0;
    fHead = 0;
    fCount = NP;
    if (!NP) return;
    for (let i = 0; i < NP; i++) {
      fq[i] = i;
      fqT[i] = -100000;
    }
    const o = sedDef;
    cfg.d = o.grain || 0.0003;
    cfg.rho = o.density || 1800;
    cfg.R = cfg.rho / rhoW - 1;
    cfg.fine = o.fineGrain || 40e-6;
    cfg.coarseD = o.coarseGrain || 5 * cfg.d;
    cfg.fineF = o.fines === undefined ? 0.15 : o.fines;
    cfg.coarseF = o.coarse === undefined ? 0.2 : o.coarse;
    cfg.spread = o.spread === undefined ? 0.5 : o.spread;
    cfg.turb = o.turbulence === undefined ? 1 : o.turbulence;
    cfg.lift = o.lift === undefined ? 1 : o.lift;
    cfg.life = o.life || 1;
    cfg.rate = o.rate === undefined ? 1 : o.rate;
    cfg.gov = Math.max(1, cfg.rate);
    cfg.bed = clamp(+o.bedload || 0, 0, 1);
    cfg.bOn = o.bedloadThreshold || 0.18;
    cfg.amb = o.ambient === undefined ? (cfg.bed > 0 ? 0 : 1) : o.ambient;
    cfg.ceil = o.ceiling !== false;
    const Rath = cfg.R * G * cfg.d,
      u0 = shieldsCritical(cfg.d, cfg.R, nu) * Rath;
    cfg.uc2 = u0;
    cfg.cf = BED_CF;
    cfg.cfd = BED_CF_DIST;
    cfg.mix = 0.25;
    if (o.threshold > 0) {
      cfg.uc2 = (BED_CF * o.threshold) ** 2;
      cfg.cfd = BED_CF;
      cfg.mix = 1;
    }
    if (!hasBase) cfg.cfd = BED_CF;
    cfg.ucc2 =
      (shieldsCritical(cfg.coarseD, cfg.R, nu) * Math.sqrt(cfg.d / cfg.coarseD) * cfg.R * G * cfg.coarseD * cfg.uc2) /
      u0;
    cfg.gEffC = (G * cfg.R) / (cfg.R + 1.5);
    const sx = bmax[0] - bmin[0],
      sz = bmax[2] - bmin[2];
    const cell = Math.max(o.cell || Math.max(0.2, Math.sqrt((sx * sz) / 3200)), 0.05);
    cnx = Math.max(3, Math.round(sx / cell) + 1);
    cnz = Math.max(3, Math.round(sz / cell) + 1);
    csx = sx / (cnx - 1);
    csz = sz / (cnz - 1);
    carea = csx * csz;
    nc = cnx * cnz;
    cX = new Float32Array(nc);
    cY = new Float32Array(nc);
    cZ = new Float32Array(nc);
    cS = new Float32Array(nc);
    cF = new Float32Array(nc * NL * 3);
    cT = new Int32Array(nc * NL).fill(-100000);
    cW = new Int32Array(nc).fill(-100000);
    cLT = new Int32Array(nc).fill(-100000);
    cB = new Float32Array(nc * 3);
    cBT = new Int32Array(nc).fill(-100000);
    cE = new Float32Array(nc * CE);
    const list = [];
    for (let j = 0; j < cnz; j++)
      for (let i = 0; i < cnx; i++) {
        const c = j * cnx + i,
          x = bmin[0] + i * csx,
          z = bmin[2] + j * csz;
        cX[c] = x;
        cZ[c] = z;
        cY[c] = bedH(x, z);
        cS[c] = bedS(x, z);
        cE[c * CE + 3] = 1;
        if (cS[c] > 0.02) list.push(c);
      }
    for (let i = list.length - 1; i > 0; i--) {
      const k = (rnd() * (i + 1)) | 0;
      const t = list[i];
      list[i] = list[k];
      list[k] = t;
    }
    cOrd = Int32Array.from(list);
    nOrd = cOrd.length;
    cList = new Int32Array(nOrd);
    cfg.wide = Math.min(1, Math.max(0.01, 4 / Math.max(1, nOrd * carea)));
    cfg.bg = Math.max(1, Math.min(nOrd, Math.ceil(nOrd / ticks(1.0))));
    cfg.bg = Math.min(cfg.bg, perStep(16));
    cfg.hot = perStep(24);
    cfg.hotAge = ticks(0.12);
    cfg.wake = ticks(1.0);
    cfg.mem = ticks(4);
    cfg.lazyAge = ticks(0.4);
    cfg.lazyMax = perStep(20);
    cfg.refN = perStep(180);
    cfg.cap = Math.max(16, Math.round(NP * 2 * dt0 + 4));
    curBg = curHot = curSm = 0;
    cfg.stale = Math.max(ticks(1.6), Math.ceil((1.5 * nOrd) / cfg.bg));
    K = {
      ...GRID,
      cOrd,
      cE,
      cT,
      cS,
      cList,
      cW,
      scanLeft: 0,
      cur: 0,
      ps,
      act,
      dead: new Int32Array(NP),
      st: rst,
      gEffC: cfg.gEffC,
      uc2: cfg.uc2,
      lift: cfg.lift,
      bx0: bmin[0],
      bx1: bmax[0],
      bz0: bmin[2],
      bz1: bmax[2],
      by1: bmax[1],
      nAct: 0,
      nDead: 0,
      tick: 0,
      bOn: cfg.bOn,
    };
  }
  function shearSpeed2(x, y, z) {
    const v = y < 0 ? -0.8 * y : 0.5 * y;
    return x * x + z * z + v * v;
  }
  let sU2 = 0,
    sA2 = 0,
    sDist = 0,
    sAmb = 0,
    sHave = false;
  function shearAt(x, y, z) {
    env.flow(x, y, z, f3);
    const c2 = cfg.cf * cfg.cf,
      s2 = shearSpeed2(f3[0], f3[1], f3[2]);
    sU2 = sA2 = c2 * s2;
    sDist = 0;
    sAmb = s2;
    sHave = false;
    if (!hasBase || cfg.cfd * cfg.cfd * s2 <= cfg.uc2) return sU2;
    env.baseFlow(x, y, z, b3);
    sHave = true;
    sAmb = b3[0] * b3[0] + b3[2] * b3[2];
    sA2 = c2 * shearSpeed2(b3[0], b3[1], b3[2]);
    const dx = f3[0] - b3[0],
      dy = f3[1] - b3[1],
      dz = f3[2] - b3[2];
    const m = cfg.mix,
      d2 = cfg.cfd * cfg.cfd * shearSpeed2(dx + m * b3[0], dy + m * b3[1], dz + m * b3[2]);
    sU2 = Math.max(sA2, d2);
    sDist = clamp(Math.sqrt(dx * dx + dy * dy + dz * dz) / 0.12, 0, 1);
    return sU2;
  }
  const RATE = 450;
  function sampleCol(c) {
    shearAt(cX[c], cY[c] + LAY[0], cZ[c]);
    const f = c * NL * 3,
      e = c * CE;
    cF[f] = f3[0];
    cF[f + 1] = f3[1];
    cF[f + 2] = f3[2];
    cT[c * NL] = tick;
    if (cS[c] <= 0.02) return;
    cE[e] = sU2 / cfg.uc2 - 1;
    cE[e + 1] = sA2 / cfg.uc2 - 1;
    cE[e + 2] = Math.sqrt(sU2);
    cE[e + 4] = sDist;
    if (sHave) {
      cB[3 * c] = b3[0];
      cB[3 * c + 1] = b3[1];
      cB[3 * c + 2] = b3[2];
      cBT[c] = tick;
    } else if (cfg.bed > 0 && hasBase && sAmb > 0.5 * cfg.bOn * cfg.bOn) {
      env.baseFlow(cX[c], cY[c] + LAY[0], cZ[c], b3);
      sAmb = b3[0] * b3[0] + b3[2] * b3[2];
      cB[3 * c] = b3[0];
      cB[3 * c + 1] = b3[1];
      cB[3 * c + 2] = b3[2];
      cBT[c] = tick;
    }
    if (cfg.bed > 0) cE[e + 8] = clamp((Math.sqrt(sAmb) - cfg.bOn) / 0.1, 0, 1.5);
    const la = law(cE[e + 1]);
    cE[e + 6] = la;
    let ld = Math.max(0, law(cE[e]) - la);
    if (ld > 0 && !(cLT[c] > tick)) {
      if (sourced()) ld = 0;
      else cE[e + 7] = 0.6;
    }
    cE[e + 5] = ld;
    if (ld > 0 && sDist > 0.5 && cW[c] < tick + cfg.hotAge * 4) {
      cW[c] = tick + cfg.hotAge * 4;
      spreadW(c);
    }
  }
  function spreadW(c) {
    const i = c % cnx;
    if (i > 0) follow(c, c - 1);
    if (i < cnx - 1) follow(c, c + 1);
    if (c >= cnx) follow(c, c - cnx);
    if (c + cnx < nc) follow(c, c + cnx);
  }
  function follow(c, q) {
    const u = tick + cfg.hotAge * 3;
    if (cW[q] < u) cW[q] = u;
    if (cLT[c] > tick && cLT[q] <= tick) {
      cLT[q] = Math.min(cLT[c], tick + cfg.wake);
      cE[q * CE + 7] = cE[c * CE + 7];
    }
  }
  function sourced() {
    return !!((env.movers && env.movers.length) || (env.emitters && env.emitters.length) || seenSrc > tick);
  }
  let seenSrc = 0;
  function ensureNode(c, l, age) {
    const q = c * NL + l,
      a = tick - cT[q];
    if (a <= age) return;
    if (lazy <= 0 && a < 3 * age) return;
    lazy--;
    if (l === 0) {
      sampleCol(c);
      return;
    }
    env.flow(cX[c], cY[c] + LAY[l], cZ[c], f3);
    cF[q * 3] = f3[0];
    cF[q * 3 + 1] = f3[1];
    cF[q * 3 + 2] = f3[2];
    cT[q] = tick;
  }
  const g3 = new Float64Array(3);
  function latticeFlow(x, hb, z, age) {
    let fx = (x - bmin[0]) / csx,
      fz = (z - bmin[2]) / csz;
    if (fx < 0) fx = 0;
    else if (fx > cnx - 1.001) fx = cnx - 1.001;
    if (fz < 0) fz = 0;
    else if (fz > cnz - 1.001) fz = cnz - 1.001;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      c = j * cnx + i;
    let l = 0,
      w = 0;
    if (hb > LAY[1]) {
      l = 1;
      w = Math.min(1, (hb - LAY[1]) / (LAY[2] - LAY[1]));
    } else if (hb > LAY[0]) w = (hb - LAY[0]) / (LAY[1] - LAY[0]);
    g3[0] = g3[1] = g3[2] = 0;
    if (w < 0.1) w = 0;
    else if (w > 0.9) w = 1;
    for (let k = 0; k < 2; k++) {
      const s = k ? w : 1 - w;
      if (s === 0) continue;
      const L = l + k;
      ensureNode(c, L, age);
      ensureNode(c + 1, L, age);
      ensureNode(c + cnx, L, age);
      ensureNode(c + cnx + 1, L, age);
      const a = (c * NL + L) * 3,
        b = a + NL * 3,
        d = a + cnx * NL * 3,
        e = d + NL * 3;
      const wa = s * (1 - u) * (1 - v),
        wb = s * u * (1 - v),
        wd = s * (1 - u) * v,
        we = s * u * v;
      for (let m = 0; m < 3; m++) g3[m] += wa * cF[a + m] + wb * cF[b + m] + wd * cF[d + m] + we * cF[e + m];
    }
  }
  const mBound = (m) =>
    m.bound > 0 ? m.bound : m.solid > 0 ? m.solid : m.half ? Math.hypot(m.half[0], m.half[1], m.half[2]) : 0.5;
  function mLen(m) {
    const b = mBound(m),
      u = m.user || ZERO_O;
    if (u.bodyLength > 0) return u.bodyLength;
    let L = 2 * b;
    if (m.shape === 'wing') L = Math.max(1.0, 3 * b);
    return L;
  }
  const ZERO_O = {};
  const plumeH = (L) => 0.03 + 0.25 * (L / (L + 0.55));
  const bigOf = (L) => clamp((L - 0.25) / 1.0, 0, 1);
  const smallM = [];
  let emitted = 0,
    govScale = 1;
  function emit(x, z, radx, radz, E, n, ux, uy, uz, us, strength, L, exact = false) {
    if (n <= 0) return;
    let cnt = exact ? n : Math.floor(n * govScale + rnd());
    if (cnt <= 0) return;
    if (emitted + cnt > cfg.cap) cnt = cfg.cap - emitted;
    if (cnt <= 0) return;
    const merge = Math.min(2, Math.sqrt(1 / govScale)),
      big = bigOf(L),
      H = plumeH(L) * (0.55 + 0.45 * Math.min(1.5, cfg.lift));
    const conc0 = clamp(
      (0.3 + 0.7 * (1 - Math.exp(-E / 1.5))) * strength * (0.75 + 0.25 * big) * (0.7 + 0.3 * merge),
      0.05,
      1,
    );
    const susp = clamp(0.25 + E / 2.5, 0.25, 1);
    const cf = cfg.coarseF > 0 ? Math.min(1, cfg.coarseF * (2.2 - 1.2 * susp)) : 0;
    const Eh = 1 - Math.exp(-E / 1.8);
    const sp2 = Math.hypot(ux, uz) || 1e-6,
      gC = cfg.gEffC;
    const ax0 = hasBase ? ambX : ux,
      ay0 = hasBase ? ambY : uy,
      az0 = hasBase ? ambZ : uz;
    for (let k = 0; k < cnt; k++) {
      if (fCount === 0 || tick - fqT[fq[fHead]] < hold) return;
      const j = big > 0 ? 1.3 : 0.9;
      const px = x + (rnd() + rnd() - 1) * j * radx,
        pz = z + (rnd() + rnd() - 1) * j * radz;
      if (bedS(px, pz) <= 0.02 || px <= bmin[0] || px >= bmax[0] || pz <= bmin[2] || pz >= bmax[2]) continue;
      const h = bedH(px, pz);
      const i = fq[fHead];
      fHead = (fHead + 1) % NP;
      fCount--;
      act[nAct++] = i;
      emitted++;
      const o = i * SS;
      const sp = cfg.spread > 0 ? Math.exp(cfg.spread * 0.6 * (rnd() + rnd() + rnd() - 1.5)) : 1;
      const pick = rnd();
      let kind = 0;
      if (pick < cfg.fineF) kind = 1;
      else if (pick < cfg.fineF + cf) kind = us * us > cfg.ucc2 || cfg.spread > 0 ? 2 : 0;
      ps[o] = px;
      ps[o + 1] = h + 0.003 + 0.006 * rnd();
      ps[o + 2] = pz;
      ps[o + 9] = 0;
      ps[o + 13] = 1;
      ps[o + 14] = 0;
      ps[o + 15] = kind;
      ps[o + 17] = 0;
      ps[o + 18] = rnd() * 6.2832;
      ps[o + 19] = 0;
      ps[o + 20] = h;
      ps[o + 21] = cfg.ceil ? H * (kind === 1 ? 1.15 : 1) * (0.6 + 0.4 * rnd()) : 0;
      ps[o + 22] = big > 0 || !cfg.ceil ? 0 : 1;
      ps[o + 23] = 0;
      if (kind === 2) {
        const dd = us * us > cfg.ucc2 ? cfg.coarseD * sp : cfg.d * (1.3 + 0.5 * rnd());
        ps[o + 11] = fergusonChurch(dd, cfg.R, nu);
        ps[o + 10] = (0.8 + (1.0 + 0.6 * big) * rnd()) * cfg.life;
        ps[o + 12] = conc0 * (0.6 + 0.4 * rnd());
        const v = Math.min(5 * us, 0.5 * sp2);
        ps[o + 3] = (ux / sp2) * v + (rnd() - 0.5) * 0.3 * H * cfg.lift;
        ps[o + 5] = (uz / sp2) * v + (rnd() - 0.5) * 0.3 * H * cfg.lift;
        const hop = 0.25 * H * (0.4 + 0.6 * Eh) * rnd();
        ps[o + 4] = cfg.lift > 0 ? Math.sqrt(2 * gC * hop) : 0;
        ps[o + 6] = ux;
        ps[o + 7] = uy;
        ps[o + 8] = uz;
        ps[o + 16] = us;
        ps[o + 21] = H;
        ps[o + 18] = clamp(us / (Math.sqrt(shearSpeed2(ux, uy, uz)) + 1e-6), cfg.cf, cfg.cfd);
      } else {
        const fine = kind === 1;
        ps[o + 11] = fergusonChurch((fine ? cfg.fine : cfg.d) * sp, cfg.R, nu);
        const q2 = rnd();
        ps[o + 10] = (fine ? 4 + 3 * big + (3 + big) * q2 : 1.5 + 0.5 * big + (1.5 + 0.5 * big) * q2) * cfg.life;
        ps[o + 12] = conc0 * (fine ? 0.35 + 0.15 * big : 1) * (cfg.spread > 0 ? 0.55 + 0.45 * rnd() : 1);
        const q = rnd();
        const h0 =
          (cfg.lift > 0 ? 1 : 0) *
          H *
          Math.min(1, 0.5 + cfg.lift * 0.5) *
          (0.45 + 0.55 * Eh) *
          (0.1 + 0.9 * q * q + 0.1 * q) *
          (fine ? 1.15 : 1);
        const ka = rnd() * 6.2832,
          kr = Math.min(0.3 * L, 0.9 * h0 + 0.02 * cfg.lift * Math.min(1, L * 4)) * rnd() * Math.min(1, cfg.lift);
        const throwD = direct
          ? Math.min(1, cfg.lift) * Math.min(0.4 * L, 0.12 * sp2 + 0.02) * (0.2 + 0.8 * rnd()) * (0.5 + 0.5 * Eh)
          : 0;
        ps[o + 6] = (Math.cos(ka) * kr + (throwD * ux) / sp2) / TAU;
        ps[o + 7] = h0 / TAU;
        ps[o + 8] = (Math.sin(ka) * kr + (throwD * uz) / sp2) / TAU;
        ps[o + 16] = cfg.turb * Math.min(0.01 + 1.2 * us, 0.12 * H + 0.004);
        if (!ps[o + 22]) {
          ps[o + 3] = ux;
          ps[o + 4] = Math.max(uy, 0) * (cfg.ceil ? 0.3 : 1) - ps[o + 11];
          ps[o + 5] = uz;
        } else {
          ps[o + 3] = ax0;
          ps[o + 4] = (cfg.ceil ? 0 : ay0) - ps[o + 11];
          ps[o + 5] = az0;
        }
      }
    }
  }
  function setAmb(x, y, z, have) {
    if (!hasBase) return;
    if (!have) env.baseFlow(x, y, z, b3);
    ambX = b3[0];
    ambY = b3[1];
    ambZ = b3[2];
  }
  function directProbe(x, z, hgt, rad, teff, L, gain) {
    const sd = bedS(x, z);
    if (sd <= 0.02) return;
    const E = shearAt(x, bedH(x, z) + hgt, z) / cfg.uc2 - 1;
    if (E <= 0) return;
    const ex = law(E) - (hasBase ? law(sA2 / cfg.uc2 - 1) : 0);
    if (ex <= 0.01) return;
    setAmb(0, 0, 0, true);
    direct = true;
    emit(
      x,
      z,
      rad,
      rad,
      E,
      Math.min(300, 10 + 1200 * L * L) * gain * cfg.rate * Math.min(1, ex / 2.5) * sd * teff,
      f3[0],
      f3[1],
      f3[2],
      Math.sqrt(sU2),
      1,
      L,
    );
    direct = false;
  }
  function scanMovers(dt) {
    const M = env.movers;
    if (!M || !M.length) return;
    let nsm = 0;
    const mark = tick % ticks(0.1) === 1 % ticks(0.1);
    for (let im = 0; im < M.length; im++) {
      const m = M[im],
        c = m.c,
        bnd = mBound(m);
      const lo = bnd + 2.5;
      if (c[0] < bmin[0] - lo || c[0] > bmax[0] + lo || c[2] < bmin[2] - lo || c[2] > bmax[2] + lo) continue;
      const clr = Math.max(0, c[1] - bedH(c[0], c[2])),
        L = mLen(m),
        small = L < 0.5;
      if (clr - bnd > (small ? Math.max(0.25, L) : clamp(3 * bnd, 0.4, 3))) continue;
      const v = m.v || ZERO;
      if (small) {
        if (clr < Math.max(0.2, 0.8 * L)) smallM[nsm++] = m;
      } else if (mark) {
        const R = Math.min(2, bnd + 0.5 * clr + 0.3),
          R2 = Math.min(3, R + 0.8),
          until = tick + cfg.wake,
          keep = tick + cfg.mem;
        const i0 = Math.max(0, Math.floor((c[0] - R2 - bmin[0]) / csx)),
          i1 = Math.min(cnx - 1, Math.ceil((c[0] + R2 - bmin[0]) / csx));
        const j0 = Math.max(0, Math.floor((c[2] - R2 - bmin[2]) / csz)),
          j1 = Math.min(cnz - 1, Math.ceil((c[2] + R2 - bmin[2]) / csz));
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const q = j * cnx + i,
              d2 = (cX[q] - c[0]) ** 2 + (cZ[q] - c[2]) ** 2;
            if (d2 > R2 * R2) continue;
            if (d2 < R * R) cW[q] = until;
            if (L >= cE[q * CE + 7] || cLT[q] < keep - cfg.wake) {
              cE[q * CE + 7] = L;
              cLT[q] = keep;
            }
          }
      }
      if (clr < bnd + 0.05 && env.moverContact && m.contact !== false && !(m.user && m.user.contact === false)) {
        const vs = Math.hypot(v[0], v[1], v[2]);
        if (vs < 0.05) continue;
        const hf = m.half || ZERO,
          fr = m.f || ZERO,
          rt = m.r || ZERO;
        const wdt = clamp(m.shape === 'capsule' ? 1.3 * hf[0] : Math.min(hf[0], hf[2]) * 1.2, 0.02, 0.4);
        let have = false;
        for (let k = 0; k < 2; k++) {
          const a = (rnd() * 2 - 1) * hf[2] * (m.shape === 'ellipsoid' ? 0.8 : 1),
            b = m.shape === 'capsule' ? 0 : (rnd() * 2 - 1) * hf[0] * 0.8;
          const x = c[0] + fr[0] * a + rt[0] * b,
            z = c[2] + fr[2] * a + rt[2] * b;
          const sd = bedS(x, z);
          if (sd <= 0.02) continue;
          const y = bedH(x, z);
          if (env.moverContact(m, x, y + 0.005, z, m3) < 0.015 + 0.2 * wdt) {
            const Lc = Math.min(L, 5 * wdt + 0.05);
            const E = clamp(vs * 5 * (0.4 + Lc * 2), 0.2, 4);
            if (!have) {
              setAmb(x, y + 0.05, z, false);
              have = true;
            }
            direct = true;
            emit(
              x,
              z,
              wdt,
              wdt,
              E,
              350 * cfg.rate * Math.min(vs, 1.5) * sd * dt * Math.min(4, 0.08 + wdt * 5),
              0.25 * v[0],
              0,
              0.25 * v[2],
              Math.sqrt(cfg.uc2 * (1 + E)),
              0.9,
              Lc,
            );
            direct = false;
          }
        }
      }
    }
    const nm = Math.min(nsm, 8);
    for (let q = 0; q < nm; q++) {
      const m = smallM[(curSm + q) % nsm],
        c = m.c,
        v = m.v || ZERO,
        L = mLen(m);
      const a = rnd() * 6.2832,
        rr2 = 0.4 * L * Math.sqrt(rnd()),
        back = (0.15 * L) / (Math.hypot(v[0], v[2]) + 0.1);
      directProbe(
        c[0] - back * v[0] + Math.cos(a) * rr2,
        c[2] - back * v[2] + Math.sin(a) * rr2,
        0.04,
        0.2 * L,
        (dt * nsm) / nm,
        L,
        1,
      );
    }
    if (nsm) curSm = (curSm + nm) % nsm;
  }
  let direct = false,
    ambX = 0,
    ambY = 0,
    ambZ = 0;
  function scanEmitters(dt) {
    const EM = env.emitters;
    if (!EM || !EM.length) return;
    for (let i = 0; i < EM.length; i++) {
      const e = EM[i];
      if (!e || !e.p || !e.v) continue;
      const p = e.p,
        v = e.v,
        sp = Math.hypot(v[0], v[1], v[2]);
      if (sp < 1e-4) continue;
      seenSrc = tick + ticks(3);
      const dx = v[0] / sp,
        dy = v[1] / sp,
        dz = v[2] / sp;
      const rad = Math.max(0.01, e.radius || e.r || 0.05);
      const reach = Math.max(0.5, 16 * rad),
        st = Math.max(0.01, rad * 0.5),
        zone = 3 * rad + 0.12;
      let s = 0,
        near = false;
      for (; s <= reach; s += st) {
        const a = p[1] + dy * s - bedH(p[0] + dx * s, p[2] + dz * s);
        if (a <= rad * 0.7) {
          near = true;
          break;
        }
        if (a < zone) near = true;
        else if (near) break;
      }
      if (!near) continue;
      s = Math.min(s, reach);
      let best = 0,
        bx = 0,
        bz = 0,
        bu = 0,
        bv = 0,
        bw = 0,
        bA = 0;
      const span = Math.min(s, Math.max(0.15, 0.3 * sp));
      const from = dy < -0.3 ? s - span : 0;
      for (let k = 0; k < 5; k++) {
        const q = from + (span * (k + (k ? rnd() * 0.5 : 0))) / 4.5;
        let x = p[0] + dx * q,
          z = p[2] + dz * q;
        const h = bedH(x, z);
        let a = clamp(p[1] + dy * q - h, 0.01, 0.2);
        if (k === 4) {
          const an = rnd() * 6.2832;
          x = p[0] + dx * (from + span * 0.5) + Math.cos(an) * rad * 1.5;
          z = p[2] + dz * (from + span * 0.5) + Math.sin(an) * rad * 1.5;
          a = Math.max(0.02, rad);
        }
        const u2 = shearAt(x, bedH(x, z) + a, z);
        if (u2 > best) {
          best = u2;
          bx = x;
          bz = z;
          bu = f3[0];
          bv = f3[1];
          bw = f3[2];
          bA = sA2;
        }
      }
      const E = best / cfg.uc2 - 1,
        sd = bedS(bx, bz);
      if (E <= 0 || sd <= 0.02) continue;
      const ex = law(E) - (hasBase ? law(bA / cfg.uc2 - 1) : 0);
      if (ex <= 0.01) continue;
      setAmb(0, 0, 0, true);
      const L = 6 * rad;
      direct = true;
      emit(
        bx,
        bz,
        rad,
        rad,
        E,
        Math.min(250, 25 + 350 * L) * cfg.rate * Math.min(1, ex / 3) * sd * dt,
        bu,
        bv,
        bw,
        Math.sqrt(best),
        1,
        L,
      );
      direct = false;
    }
  }
  function emitBedload(dt) {
    const M = Math.min(nOrd, 128),
      inv = (nOrd / M) * dt;
    const dens = cfg.bed * 12 * Math.min(1, 60 / Math.max(1, nOrd * carea)) * carea;
    let acc = rr(rst);
    const off = (tick * M) % nOrd;
    for (let s = 0; s < M; s++) {
      const c = cOrd[(off + s) % nOrd],
        e = c * CE,
        act2 = cE[e + 8];
      if (act2 <= 0 || tick - cT[c * NL] > cfg.stale) continue;
      acc += dens * act2 * cS[c] * inv;
      while (acc >= 1) {
        acc -= 1;
        if (fCount < NP * 0.3 || tick - fqT[fq[fHead]] < hold) return;
        const px = cX[c] + (rnd() - 0.5) * 1.5 * csx,
          pz = cZ[c] + (rnd() - 0.5) * 1.5 * csz;
        if (bedS(px, pz) <= 0.02 || px <= bmin[0] || px >= bmax[0] || pz <= bmin[2] || pz >= bmax[2]) continue;
        const h = bedH(px, pz),
          i = fq[fHead];
        fHead = (fHead + 1) % NP;
        fCount--;
        act[nAct++] = i;
        const o = i * SS,
          f = c * NL * 3;
        ps.fill(0, o, o + SS);
        const det = rnd() < 0.4;
        ps[o] = px;
        ps[o + 1] = h;
        ps[o + 2] = pz;
        ps[o + 20] = h;
        ps[o + 6] = cF[f];
        ps[o + 8] = cF[f + 2];
        ps[o + 10] = (2.5 + 2.5 * rnd()) * cfg.life;
        ps[o + 11] = det ? 0.04 + 0.03 * rnd() : fergusonChurch(cfg.coarseD * (0.7 + 0.6 * rnd()), cfg.R, nu);
        ps[o + 12] = 0.55 + 0.45 * rnd();
        ps[o + 13] = 1;
        ps[o + 15] = 3;
        ps[o + 18] = 0.85 + 0.3 * rnd();
        ps[o + 21] = det ? 0.03 : 0.012;
        ps[o + 22] = det ? 0.8 : 0.35;
        ps[o + 23] = 0.4 + 0.2 * rnd() + (det ? 0.25 : 0);
      }
    }
  }
  function scanLattice(dt) {
    if (!nOrd) return;
    for (let s = 0; s < cfg.bg; s++) {
      const c = cOrd[curBg];
      curBg = curBg + 1 === nOrd ? 0 : curBg + 1;
      if (tick - cT[c * NL] > cfg.hotAge) sampleCol(c);
    }
    K.scanLeft = nOrd;
    for (let left = cfg.hot; left > 0; left--) {
      const q = nextHot(K, curHot, tick, cfg.hotAge);
      if (q < 0) {
        curHot = K.cur;
        break;
      }
      curHot = q + 1 === nOrd ? 0 : q + 1;
      K.scanLeft--;
      sampleCol(cOrd[q]);
    }
    gatherDemand(K, tick, dt / 10, cfg.stale, dm);
    if (cfg.bed > 0) emitBedload(dt);
    const nl = dm[3],
      base = RATE * cfg.rate * carea,
      ambGain = cfg.wide * cfg.amb;
    const demand = base * (dm[0] + dm[1] * ambGain);
    const fill = nAct / NP;
    const limit = cfg.gov * NP * 0.3 * clamp((1 - fill) * 1.5, 0.05, 1);
    govScale = demand > limit ? limit / demand : 1;
    if (fill > 0.7 && cfg.gov <= 1) govScale = Math.min(govScale, clamp((1 - fill) / 0.3, 0.1, 1));
    if (demand <= 0) return;
    let acc = rr(rst);
    const kb = base * dt * govScale,
      ka = base * ambGain * dt * govScale;
    for (let q = 0; q < nl; q++) {
      const c = cList[q],
        e = c * CE,
        ld = cE[e + 5] * cE[e + 3];
      acc += cS[c] * (kb * ld + ka * cE[e + 6]);
      if (ld > 0) cE[e + 3] = Math.max(0.2, cE[e + 3] - 0.12 * ld * dt);
      if (acc < 1) continue;
      const nb = Math.floor(acc);
      acc -= nb;
      const f = c * NL * 3,
        g = 0.6 + 0.4 * cE[e + 4];
      const L = ld > 0 ? Math.max(0.3, cE[e + 7]) : 0.4;
      if (ld <= 0) {
        ambX = hasBase && cBT[c] > tick - cfg.stale ? cB[3 * c] : cF[f];
        ambY = cF[f + 1];
        ambZ = hasBase && cBT[c] > tick - cfg.stale ? cB[3 * c + 2] : cF[f + 2];
      }
      emit(cX[c], cZ[c], csx * 0.7, csz * 0.7, cE[e], nb, cF[f], cF[f + 1], cF[f + 2], cE[e + 2], g, L, true);
    }
  }
  const dm = new Float64Array(4);
  function ambientFlow(x, z) {
    if (!hasBase) {
      latticeFlow(x, 0, z, cfg.lazyAge);
      return;
    }
    const fx = clamp((x - bmin[0]) / csx, 0, cnx - 1.001),
      fz = clamp((z - bmin[2]) / csz, 0, cnz - 1.001);
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      c = j * cnx + i;
    const q = c + (u > 0.5 ? 1 : 0) + (v > 0.5 ? cnx : 0);
    if (tick - cBT[q] > cfg.lazyAge) {
      env.baseFlow(cX[q], cY[q] + LAY[0], cZ[q], b3);
      cB[3 * q] = b3[0];
      cB[3 * q + 1] = b3[1];
      cB[3 * q + 2] = b3[2];
      cBT[q] = tick;
    }
    g3[0] = cB[3 * q];
    g3[1] = cB[3 * q + 1];
    g3[2] = cB[3 * q + 2];
  }
  function refreshParcels(dt) {
    const per = clamp(Math.ceil(nAct / cfg.refN), ticks(0.1), Math.max(ticks(0.1), ticks(0.5)));
    const t = tick * dt,
      ph = tick % per;
    let used = 0;
    for (let s = ph; s < nAct; s += per, used++) {
      const i = act[s],
        o = i * SS,
        x = ps[o],
        y = ps[o + 1],
        z = ps[o + 2],
        age = ps[o + 9];
      const hb = y - ps[o + 20];
      if (ps[o + 15] === 3) {
        latticeFlow(x, 0, z, cfg.hotAge * 2);
        ps[o + 6] = g3[0];
        ps[o + 8] = g3[2];
      } else if (ps[o + 15] !== 2) {
        if (ps[o + 22] > 0) {
          ambientFlow(x, z);
          g3[0] *= 0.8;
          g3[1] = 0;
          g3[2] *= 0.8;
        } else {
          latticeFlow(x, hb, z, age < 1 ? cfg.hotAge * 2 : cfg.lazyAge);
          if (cfg.ceil) g3[1] *= 0.3;
        }
        const A = ps[o + 16] * (0.35 + 0.65 / (1 + age * 0.5)),
          phi = ps[o + 18];
        const ex = fsin(5.1 * y + 3.3 * z + 0.9 * t) + 0.6 * fsin(11 * z + phi + 1.7 * t);
        const ez = fsin(4.7 * x - 3.9 * y + 0.7 * t) + 0.6 * fsin(10 * x + 1.3 * phi - 1.9 * t);
        const ey = 0.7 * fsin(4.3 * x + 5.3 * z - 0.8 * t) + 0.5 * fsin(9 * x + 2.1 * phi + 1.3 * t);
        ps[o + 19] = 0.7 * ps[o + 19] + (rnd() - 0.5) * A;
        const tx = g3[0] + A * ex + ps[o + 19];
        const ty = g3[1] + 0.6 * A * ey * Math.min(1, 0.2 + hb * 8) - ps[o + 11];
        const tz = g3[2] + A * ez - ps[o + 19];
        ps[o + 3] = tx;
        ps[o + 4] = ty;
        ps[o + 5] = tz;
        if (hb > 0.06 && ((i + used + ((tick / per) | 0)) & 3) === 0 && sdf(x, y, z) < 0) ps[o + 14] = 1;
      } else {
        if (ps[o + 22] > 0) ambientFlow(x, z);
        else latticeFlow(x, 0, z, cfg.hotAge * 2);
        ps[o + 6] = g3[0];
        ps[o + 7] = g3[1];
        ps[o + 8] = g3[2];
        ps[o + 16] = ps[o + 18] * Math.sqrt(shearSpeed2(g3[0], g3[1], g3[2]));
      }
    }
  }
  function stepParticles(dt) {
    emitted = 0;
    lazy = cfg.lazyMax;
    scanLattice(dt);
    scanMovers(dt);
    scanEmitters(dt);
    if (!nAct) return;
    refreshParcels(dt);
    K.nAct = nAct;
    K.tick = tick;
    advectParcels(K, dt);
    nAct = K.nAct;
    for (let k = 0; k < K.nDead; k++) {
      const i = K.dead[k];
      fq[(fHead + fCount) % NP] = i;
      fCount++;
      fqT[i] = tick;
    }
  }
  let ds,
    dRest,
    dGroups,
    dPer = 10,
    dFast = 4;
  const zone = new Float64Array(4 * 12);
  let dA, dAP;
  const NA = 4;
  function anchors(gi, apply) {
    const base = hasBase ? env.baseFlow : env.flow;
    let sx = 0,
      sy = 0,
      sz = 0;
    for (let k = 0; k < NA; k++) {
      const q = (gi * NA + k) * 3;
      base.call(env, dAP[q], dAP[q + 1], dAP[q + 2], b3);
      sx += b3[0] - dA[q];
      sy += b3[1] - dA[q + 1];
      sz += b3[2] - dA[q + 2];
      dA[q] = b3[0];
      dA[q + 1] = b3[1];
      dA[q + 2] = b3[2];
    }
    dA3[0] = apply ? sx / NA : 0;
    dA3[1] = apply ? sy / NA : 0;
    dA3[2] = apply ? sz / NA : 0;
  }
  const dA3 = new Float64Array(3);
  function placeDrift(o, g, edge) {
    for (let k = 0; k < 8; k++) {
      let u = rnd(),
        v = rnd(),
        w = rnd();
      const fxm = g.mx,
        fzm = g.mz;
      if (edge && Math.hypot(fxm, fzm) > 0.01) {
        const r0 = rnd(),
          ins = 0.02 + 0.3 * r0 * r0;
        if (rnd() * (Math.abs(fxm) + Math.abs(fzm)) < Math.abs(fxm)) u = fxm > 0 ? ins : 1 - ins;
        else w = fzm > 0 ? ins : 1 - ins;
      }
      const x = g.x0 + u * (g.x1 - g.x0),
        z = g.z0 + w * (g.z1 - g.z0),
        h = bedH(x, z);
      const lo = Math.max(g.y0, h + 0.02),
        hi = Math.max(lo, g.y1);
      const y = lo + v * (hi - lo);
      ds[o] = x;
      ds[o + 1] = y;
      ds[o + 2] = z;
      ds[o + 10] = h;
      if (sdf(x, y, z) > 0.02) break;
    }
    env.flow(ds[o], ds[o + 1], ds[o + 2], f3);
    ds[o + 3] = f3[0];
    ds[o + 4] = f3[1];
    ds[o + 5] = f3[2];
    ds[o + 7] = 0;
    ds[o + 9] = 0;
  }
  function initDrift() {
    ds = new Float32Array(nDrift * DS);
    dGroups = driftDefs.map((d) => {
      const [x0, y0, z0] = (d.bounds || B).min,
        [x1, y1, z1] = (d.bounds || B).max;
      const edge = Math.min(0.5, 0.12 * Math.min(x1 - x0, y1 - y0, z1 - z0)) || 0.01;
      return {
        x0,
        y0,
        z0,
        x1,
        y1,
        z1,
        first: d.first,
        end: d.first + d.count,
        settle: d.settle === undefined ? 0.002 : d.settle,
        edge,
        ie: 1 / edge,
        mx: 0,
        mz: 0,
      };
    });
    dPer = clamp(Math.ceil(nDrift / perStep(50)), 2, ticks(1.2) > 2 ? ticks(1.2) : 2);
    dFast = Math.min(dPer, Math.max(2, ticks(0.15)));
    for (const g of dGroups)
      for (let i = g.first; i < g.end; i++) {
        const o = i * DS;
        placeDrift(o, g, false);
        ds[o + 6] = 10;
        ds[o + 8] = driftEdge(g, GRID, ds[o], ds[o + 1], ds[o + 2], ds[o + 10]);
      }
    dA = new Float64Array(dGroups.length * NA * 3);
    dAP = new Float64Array(dA.length);
    dGroups.forEach((g, gi) => {
      for (let k = 0; k < NA; k++) {
        const q = (gi * NA + k) * 3,
          x = g.x0 + (g.x1 - g.x0) * (k & 1 ? 0.7 : 0.3),
          z = g.z0 + (g.z1 - g.z0) * (k & 2 ? 0.7 : 0.3);
        const lo = Math.min(g.y1, Math.max(g.y0, bedH(x, z)));
        dAP[q] = x;
        dAP[q + 1] = 0.5 * (lo + g.y1);
        dAP[q + 2] = z;
      }
      anchors(gi, false);
    });
    dRest = new Float32Array(nDrift * 4);
    copyOut(ds, DS, 8, dRest, nDrift);
  }
  function stepDrift(dt) {
    const ph = tick % dPer;
    let nz = 0,
      budget = perStep(24);
    const M = env.movers;
    if (M && dFast < dPer)
      for (let im = 0; im < M.length && nz < 12; im++) {
        const m = M[(im + tick) % M.length],
          b = mBound(m),
          v = m.v || ZERO;
        if (b < 0.15 || v[0] * v[0] + v[1] * v[1] + v[2] * v[2] < 0.01) continue;
        const R = 1.8 * b + 0.3;
        zone[4 * nz] = m.c[0];
        zone[4 * nz + 1] = m.c[1];
        zone[4 * nz + 2] = m.c[2];
        zone[4 * nz + 3] = R * R;
        nz++;
      }
    for (let gi = 0; gi < dGroups.length; gi++) {
      const g = dGroups[gi];
      let fresh = false;
      anchors(gi, true);
      advectDrift(ds, g, GRID, dt, dA3[0], dA3[1], dA3[2]);
      for (let i = g.first + ((ph - (g.first % dPer) + dPer) % dPer); i < g.end; i += dPer) {
        const o = i * DS;
        if (ds[o + 9] === 2) {
          if (ds[o + 7] > hold) {
            if (!fresh) {
              fresh = true;
              let mx = 0,
                mz = 0,
                c = 0;
              for (let j = g.first; j < g.end; j += 13) {
                mx += ds[j * DS + 3];
                mz += ds[j * DS + 5];
                c++;
              }
              g.mx = mx / c;
              g.mz = mz / c;
            }
            placeDrift(o, g, true);
            ds[o + 6] = 0;
            ds[o + 8] = 0;
          }
          continue;
        }
        const x = ds[o],
          y = ds[o + 1],
          z = ds[o + 2];
        env.flow(x, y, z, f3);
        ds[o + 3] = f3[0];
        ds[o + 4] = f3[1];
        ds[o + 5] = f3[2];
        ds[o + 10] = bedH(x, z);
        if (sdf(x, y, z) < 0) ds[o + 9] = 1;
      }
      if (nz)
        for (let i = g.first + (tick % dFast); i < g.end && budget > 0; i += dFast) {
          const o = i * DS;
          if (ds[o + 9] === 2) continue;
          const x = ds[o],
            y = ds[o + 1],
            z = ds[o + 2];
          for (let k = 0; k < nz * 4; k += 4) {
            const a = x - zone[k],
              b = y - zone[k + 1],
              c = z - zone[k + 2];
            if (a * a + b * b + c * c < zone[k + 3]) {
              env.flow(x, y, z, f3);
              ds[o + 3] = f3[0];
              ds[o + 4] = f3[1];
              ds[o + 5] = f3[2];
              budget--;
              break;
            }
          }
        }
    }
  }
  const contactM = [];
  let nContactM = 0;
  function collectMovers() {
    nContactM = 0;
    const M = env.movers;
    if (!M || !env.moverContact || !NB) return;
    for (let i = 0; i < M.length; i++) {
      const m = M[i];
      if (m && m.contact !== false && !(m.bound < 0) && !(m.user && m.user.contact === false))
        contactM[nContactM++] = m;
    }
  }
  function finalize(out) {
    out = out || {};
    tick = 0;
    buildBedCache();
    initBodies();
    initSediment();
    initDrift();
    out.bodies = new Float32Array(NB * 8);
    out.particles = new Float32Array((NP + NF) * 4);
    out.drift = new Float32Array(nDrift * 4);
    write(out);
    return out;
  }
  function step(t, dt) {
    dt = dt || dt0;
    tick++;
    if (NF && Number.isFinite(t)) clock = t;
    collectMovers();
    stepBodies(dt);
    if (NP) stepParticles(dt);
    if (nDrift) stepDrift(dt);
  }
  function write(out) {
    if (out.bodies) writeBodies(out.bodies);
    if (out.particles) copyOut(ps, SS, 17, out.particles, NP);
    if (NF && out.particles) {
      const per = Math.floor(NF / forage.length);
      forage.forEach((f, i) => f.sprites(clock, out.particles, NP + i * per, per));
    }
    if (out.drift) copyOut(ds, DS, 8, out.drift, nDrift);
  }
  function writeRest(out) {
    if (out.bodies) out.bodies.set(bRest);
    if (out.particles) out.particles.fill(0);
    if (out.drift) out.drift.set(dRest);
  }
  function save() {
    const snap = save0();
    if (NF) snap.clock = clock;
    return snap;
  }
  function save0() {
    const ids = act.slice(0, nAct),
      live = new Float32Array(nAct * SS);
    for (let k = 0; k < nAct; k++) live.set(ps.subarray(ids[k] * SS, ids[k] * SS + SS), k * SS);
    let lat = null;
    if (NP) {
      let n = 0;
      for (let q = 0; q < cT.length; q++) if (cT[q] > -100000) n++;
      const qi = new Int32Array(2 * n),
        qv = new Float32Array(3 * n);
      let m = 0,
        e = 0;
      for (let q = 0; q < cT.length; q++)
        if (cT[q] > -100000) {
          qi[2 * m] = q;
          qi[2 * m + 1] = cT[q];
          qv[3 * m] = cF[3 * q];
          qv[3 * m + 1] = cF[3 * q + 1];
          qv[3 * m + 2] = cF[3 * q + 2];
          m++;
        }
      const touched = (c) =>
        cW[c] > -100000 || cE[c * CE + 3] < 1 || cE[c * CE] > 0 || cLT[c] > -100000 || cE[c * CE + 8] > 0;
      for (let c = 0; c < nc; c++) if (touched(c)) e++;
      const ei = new Int32Array(3 * e),
        ev = new Float32Array(CE * e);
      e = 0;
      let nb = 0;
      for (let c = 0; c < nc; c++) if (cBT[c] > -100000) nb++;
      const bi = new Int32Array(2 * nb),
        bv = new Float32Array(3 * nb);
      nb = 0;
      for (let c = 0; c < nc; c++)
        if (cBT[c] > -100000) {
          bi[2 * nb] = c;
          bi[2 * nb + 1] = cBT[c];
          bv[3 * nb] = cB[3 * c];
          bv[3 * nb + 1] = cB[3 * c + 1];
          bv[3 * nb + 2] = cB[3 * c + 2];
          nb++;
        }
      for (let c = 0; c < nc; c++)
        if (touched(c)) {
          ei[3 * e] = c;
          ei[3 * e + 1] = cW[c];
          ei[3 * e + 2] = cLT[c];
          ev.set(cE.subarray(c * CE, c * CE + CE), e * CE);
          e++;
        }
      lat = { qi, qv, ei, ev, bi, bv };
    }
    return {
      rs: rst[0],
      tick,
      seenSrc,
      fHead,
      fCount,
      curBg,
      curHot,
      curSm,
      bs: bs.slice(),
      order: order.slice(),
      ids,
      live,
      fq: fq.slice(),
      fqT: fqT.slice(),
      lat,
      ds: ds.slice(),
      dA: dA.slice(),
    };
  }
  function load(s) {
    rst[0] = s.rs;
    if (NF) clock = s.clock;
    ({ tick, seenSrc, fHead, fCount, curBg, curHot, curSm } = s);
    bs.set(s.bs);
    order.set(s.order);
    fq.set(s.fq);
    fqT.set(s.fqT);
    ds.set(s.ds);
    dA.set(s.dA);
    nAct = s.ids.length;
    act.set(s.ids);
    ps.fill(0);
    for (let k = 0; k < nAct; k++) ps.set(s.live.subarray(k * SS, k * SS + SS), act[k] * SS);
    if (s.lat) {
      const { qi, qv, ei, ev, bi, bv } = s.lat;
      cT.fill(-100000);
      cF.fill(0);
      cW.fill(-100000);
      cE.fill(0);
      cLT.fill(-100000);
      cBT.fill(-100000);
      cB.fill(0);
      for (let m = 0; m < bi.length / 2; m++) {
        const c = bi[2 * m];
        cBT[c] = bi[2 * m + 1];
        cB[3 * c] = bv[3 * m];
        cB[3 * c + 1] = bv[3 * m + 1];
        cB[3 * c + 2] = bv[3 * m + 2];
      }
      for (let c = 0; c < nc; c++) cE[c * CE + 3] = 1;
      for (let m = 0; m < qi.length / 2; m++) {
        const q = qi[2 * m];
        cT[q] = qi[2 * m + 1];
        cF[3 * q] = qv[3 * m];
        cF[3 * q + 1] = qv[3 * m + 1];
        cF[3 * q + 2] = qv[3 * m + 2];
      }
      for (let m = 0; m < ei.length / 2; m++) {
        const c = ei[3 * m];
        cW[c] = ei[3 * m + 1];
        cLT[c] = ei[3 * m + 2];
        cE.set(ev.subarray(m * CE, m * CE + CE), c * CE);
      }
    }
  }
  function channels() {
    return [
      { name: 'bodies', stride: 8, mode: 'quat', quant: 0.001 },
      { name: 'particles', stride: 4, mode: 'particle', quant: 0.002 },
      { name: 'drift', stride: 4, mode: 'particle', quant: 0.004 },
    ];
  }
  function info() {
    let awake = 0;
    for (let i = 0; i < NB; i++) if (!bs[i * BS + 17]) awake++;
    const kinds = [0, 0, 0, 0];
    for (let s = 0; s < nAct; s++) kinds[ps[act[s] * SS + 15]]++;
    return {
      bodies: NB,
      awake,
      particles: nAct,
      sand: kinds[0],
      fines: kinds[1],
      coarse: kinds[2],
      bedload: kinds[3],
      drift: nDrift,
      criticalSpeed: NP ? Math.sqrt(cfg.uc2) / cfg.cf : 0,
      criticalDisturbance: NP ? Math.sqrt(cfg.uc2) / cfg.cfd : 0,
    };
  }
  return { addBodies, addSediment, addDrift, finalize, step, write, writeRest, save, load, channels, info };
}
