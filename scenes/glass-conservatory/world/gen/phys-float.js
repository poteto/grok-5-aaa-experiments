import { Mesh, grid, makeRng as makeFixed } from './kit.js';
import * as PLAN from '../layout.js';
import { LEGACY_ON, WIND_DIR, GRAV, WATER, DUR, HZ, NF, wx, wz, gust } from './phys-env.js';
const { noise, hash, clamp, ss, mix } = PLAN;

export const GATHER = [-2.3, -2.12];

function leafMesh({ len, wid, curl, col, edge, sh: shape, age, dmg }, rng) {
  const m = new Mesh(256),
    seed = rng(),
    pk = [0.36, 0.42, 0.4][shape],
    hs = (seed * 997) | 0;
  m.ex = [1 + dmg, age, seed, 0.35];
  grid(m, 6, 22, (u, v, i, j) => {
    const t = v,
      c = u * 2 - 1,
      sd = c > 0 ? 1 : 2;
    const q = (t - pk) / (1 - pk),
      prof =
        t < pk
          ? Math.sqrt(Math.max(0, 1 - ((pk - t) / pk) ** 2)) * (0.8 + (0.2 * t) / pk)
          : (1 - q) * (1 + (1.6 - q * 2.2) * q);
    const r = hash(j, sd, hs),
      bite = r < 0.12 + dmg * 0.15 ? 0.72 : 0.9 + 0.12 * r + (j & 1) * 0.05;
    const w = ((Math.max(0.004, prof) * wid) / 2) * mix(1, bite, Math.abs(c) ** 3);
    const x = (t - 0.5) * len,
      z = c * w * (c > 0 ? 1 : 0.93);
    const e = Math.max(Math.abs(c), Math.abs(t - 0.5) * 2);
    const y =
      0.003 +
      curl * (Math.abs(c) ** 2 * wid * 0.5 + (t - 0.5) ** 2 * len * 0.8) +
      0.004 * Math.sin(t * 6 + c * 2 + seed * 7) * e;
    const n = noise(u * 4, v * 6, (seed * 99) | 0),
      k = clamp(ss(0.55, 1, e) * 0.8 + (n - 0.5) * 0.6, 0, 1),
      rib = u === 0.5 ? 1.25 : 1;
    m.col = [0, 1, 2].map((i) => mix(col[i], edge[i], k) * rib * (0.8 + 0.4 * n));
    m.ao = 0.75 + 0.25 * e;
    return [x, y, z, u, v];
  });
  return m.build();
}

export function buildFloat(rng, D, field, hitP, heroImpacts, memo) {
  if (!LEGACY_ON) return null;
  const kinds = [
    {
      name: 'float-olive',
      len: 0.16,
      wid: 0.09,
      curl: 0.3,
      col: [0.075, 0.07, 0.02],
      edge: [0.09, 0.06, 0.02],
      n: 16,
      sh: 0,
      dmg: 0.6,
      age: 0.8,
    },
    {
      name: 'float-brown',
      len: 0.2,
      wid: 0.11,
      curl: 0.45,
      col: [0.1, 0.06, 0.03],
      edge: [0.06, 0.035, 0.02],
      n: 15,
      sh: 1,
      dmg: 0.98,
      age: 1,
    },
    {
      name: 'float-green',
      len: 0.13,
      wid: 0.08,
      curl: 0.22,
      col: [0.04, 0.085, 0.022],
      edge: [0.08, 0.085, 0.025],
      n: 11,
      sh: 1,
      dmg: 0.25,
      age: 0.4,
    },
    {
      name: 'float-lance',
      len: 0.17,
      wid: 0.055,
      curl: 0.35,
      col: [0.1, 0.075, 0.022],
      edge: [0.07, 0.04, 0.018],
      n: 8,
      sh: 2,
      dmg: 0.75,
      age: 0.9,
    },
  ];
  for (const k of kinds) k.geo = leafMesh(k, rng);
  const leaves = [];
  kinds.forEach((k, ki) => {
    k.first = leaves.length;
    for (let i = 0; i < k.n; i++) {
      const s = 0.7 + 0.55 * rng() ** 1.3;
      leaves.push({
        k,
        s,
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        a: rng() * 6.28,
        w: 0,
        hy: 0,
        vy: 0,
        tx: 0,
        tz: 0,
        wx: 0,
        wz: 0,
        off: ((k.len - k.wid) / 2) * s * 0.9,
        r: (k.wid / 2) * s,
        sail: 0.6 + 0.8 * k.curl + 0.5 * rng(),
        bias: (rng() - 0.5) * 1.2,
        tint: rng(),
        ph: rng(),
        mode: 0,
      });
    }
  });
  const N = leaves.length;
  const fallers = [leaves[kinds[0].first], leaves[kinds[2].first]];
  const place = (L, x, z, spread) => {
    for (let tries = 0; tries < 400; tries++) {
      const a = rng() * 6.283,
        r = spread * Math.sqrt(rng());
      const px = x + Math.cos(a) * r,
        pz = z + Math.sin(a) * r;
      if (field(px, pz).d > -0.12) continue;
      if (leaves.some((o) => o !== L && o.placed && Math.hypot(o.x - px, o.z - pz) < 0.13)) continue;
      L.x = px;
      L.z = pz;
      L.placed = 1;
      return;
    }
    L.x = hitP[0] + 0.5 + 0.3 * rng();
    L.z = hitP[2] + 0.8 + 0.3 * rng();
    L.placed = 1;
  };
  const order = leaves.filter((l) => !fallers.includes(l));
  for (let i = order.length - 1; i > 0; i--) {
    const j = (rng() * (i + 1)) | 0;
    [order[i], order[j]] = [order[j], order[i]];
  }
  order.forEach((L, i) => {
    if (i < 17) place(L, GATHER[0] + 0.2, GATHER[1] + 0.12, 0.42);
    else if (i < 36) {
      const f = 1.75 + rng() * 1.0,
        s = -0.4 + rng() * 1.6;
      place(L, wx(f, s), wz(f, s), 0.25);
    } else place(L, -1.0 + (rng() - 0.5) * 1.4, -1.9 + rng() * 1.1, 0.35);
  });
  const cur = [0, 0];
  const gx = GATHER[0],
    gz = GATHER[1];
  function current(x, z, t) {
    let ex = x - hitP[0],
      ez = z - hitP[2];
    const d = Math.hypot(ex, ez) + 0.05;
    ex /= d;
    ez /= d;
    const sp = 0.32 * Math.exp(-d / 0.75) + 0.02;
    let cx = ex * sp + 0.6 * 0.05 * Math.exp(-d / 1.2),
      cz = ez * sp + 0.8 * 0.05 * Math.exp(-d / 1.2);
    let hx = gx - x,
      hz = gz - z;
    const hd = Math.hypot(hx, hz) + 1e-3;
    const gs = 0.075 * ss(2.6, 0.8, hd) * ss(0.0, 0.35, hd) * ss(0.25, 0.8, d);
    cx += (hx / hd) * gs;
    cz += (hz / hd) * gs;
    cx += (noise(x * 1.6 + t * 0.15, z * 1.6, 51) - 0.5) * 0.06;
    cz += (noise(x * 1.6, z * 1.6 - t * 0.15, 52) - 0.5) * 0.06;
    const f = field(x, z),
      into = cx * f.gx + cz * f.gz;
    if (into > 0) {
      const k = ss(-0.6, -0.1, f.d);
      cx -= f.gx * into * k;
      cz -= f.gz * into * k;
      let tx = -f.gz,
        tz = f.gx;
      if (tx * hx + tz * hz < 0) {
        tx = -tx;
        tz = -tz;
      }
      cx += tx * into * k * 0.5 * ss(0.2, 0.6, hd);
      cz += tz * into * k * 0.5 * ss(0.2, 0.6, hd);
    }
    cur[0] = cx;
    cur[1] = cz;
  }
  const dt = 1 / HZ;
  const src = heroImpacts.slice().sort((a, b) => a[0] - b[0]);
  let s0 = 0;
  const spots = [
    [wx(2.1, -0.2), wz(2.1, -0.2), 2.7, 0, 0.6],
    [wx(2.5, 0.85), wz(2.5, 0.85), 1.3, 0, 2.2],
  ];
  fallers.forEach((L, i) => {
    const [x, z, hgt, tr, yw] = spots[i];
    L.s = 1.15;
    L.off = ((L.k.len - L.k.wid) / 2) * L.s;
    L.r = (L.k.wid / 2) * L.s * 0.92;
    L.fall = flyLeaf(makeFixed(11 + i), x, z, hgt, tr, yw);
    L.mode = -1;
  });
  const STR = 8,
    rec = new Float32Array(NF * N * STR);
  const WARM = 5 * HZ;
  if (!memo?.take(rec)) {
    for (let it = -WARM; it <= DUR * HZ; it++) {
      const t = it / HZ;
      while (s0 < src.length && src[s0][0] < t - 3) s0++;
      for (const L of leaves) {
        if (L.mode < 0) {
          const F = L.fall;
          if (t >= F.tl) {
            L.mode = 1;
            L.x = F.x;
            L.z = F.z;
            L.vx = F.vx * 0.3;
            L.vz = F.vz * 0.3;
            L.a = F.yaw;
            L.vy = -0.12;
            L.hy = -0.004;
            L.tx = F.tx;
            L.tz = F.tz;
            D.hit(t, L.x, WATER, L.z, 0.55);
            src.push([t, L.x, L.z, 0.55]);
            src.sort((a, b) => a[0] - b[0]);
            for (let j = 0; j < 14; j++) {
              const a = rng() * 6.28,
                up = 0.3 + 0.6 * rng(),
                o = 0.2 + 0.4 * rng();
              D.add(
                t + rng() * 0.03,
                (2 * up) / GRAV,
                L.x + Math.cos(a) * 0.05,
                WATER,
                L.z + Math.sin(a) * 0.05,
                Math.cos(a) * o,
                up,
                Math.sin(a) * o,
                0.0015 + 0.0012 * rng(),
                0.8,
              );
            }
          } else continue;
        }
        current(L.x, L.z, t);
        const g = gust(L.x, L.z, t),
          ws = g * 0.3 * L.sail;
        const wxv = WIND_DIR[0] * ws,
          wzv = WIND_DIR[1] * ws;
        const fx0 = L.x - hitP[0],
          fz0 = L.z - hitP[2],
          fl0 = Math.hypot(fx0, fz0) + 1e-3,
          amp0 = (0.0035 * Math.exp(-fl0 * 0.75)) / (0.5 + fl0),
          ph0 = fl0 * 17 - t * 9;
        let h = amp0 * Math.sin(ph0),
          sx = (amp0 * 17 * Math.cos(ph0) * fx0) / fl0,
          sz = (amp0 * 17 * Math.cos(ph0) * fz0) / fl0,
          px = 0,
          pz = 0;
        for (let q = s0; q < src.length; q++) {
          const e = src[q],
            age = t - e[0];
          if (age < 0) break;
          const rx = L.x - e[1],
            rz = L.z - e[2],
            d = Math.sqrt(rx * rx + rz * rz) + 1e-4;
          if (d > 1.6) continue;
          if (e[3] > 0.8) {
            const pu = (e[3] * 0.22 * Math.exp(-age * 1.2 - d * 1.8)) / d;
            px += pu * rx;
            pz += pu * rz;
          }
          const wd = 0.1 + age * 0.06,
            front = (d - age * 0.28) / wd;
          if (front > 2 || front < -2) continue;
          const A = 0.005 * e[3] * Math.exp(-front * front - age * 1.5);
          h += A;
          const sl = ((-2 * front) / wd) * A;
          sx += (sl * rx) / d;
          sz += (sl * rz) / d;
        }
        const tvx = cur[0] + wxv + px,
          tvz = cur[1] + wzv + pz,
          drag = 1.8;
        L.vx += (tvx - L.vx) * drag * dt;
        L.vz += (tvz - L.vz) * drag * dt;
        const spd = Math.hypot(L.vx, L.vz);
        L.w += (L.bias * spd * 4 + (noise(t * 0.4, L.ph * 50, 9) - 0.5) * 0.5 - L.w) * 1.5 * dt;
        L.x += L.vx * dt;
        L.z += L.vz * dt;
        L.a += L.w * dt;
        L.vy += ((h - L.hy) * 260 - L.vy * 9) * dt;
        L.hy += L.vy * dt;
        const ttx = clamp(-sx, -0.35, 0.35) + g * WIND_DIR[0] * 0.06,
          ttz = clamp(-sz, -0.35, 0.35) + g * WIND_DIR[1] * 0.06;
        L.wx += ((ttx - L.tx) * 160 - L.wx * 7) * dt;
        L.tx += L.wx * dt;
        L.wz += ((ttz - L.tz) * 160 - L.wz * 7) * dt;
        L.tz += L.wz * dt;
      }
      for (let rep = 0; rep < 3; rep++) {
        for (let i = 0; i < N; i++) {
          const A = leaves[i];
          if (A.mode < 0) continue;
          const ca = Math.cos(A.a) * A.off,
            sa = Math.sin(A.a) * A.off;
          for (let j = i + 1; j < N; j++) {
            const B = leaves[j];
            if (B.mode < 0) continue;
            const ddx = B.x - A.x,
              ddz = B.z - A.z,
              R = A.off + A.r + B.off + B.r;
            if (ddx * ddx + ddz * ddz > R * R) continue;
            const cb = Math.cos(B.a) * B.off,
              sb = Math.sin(B.a) * B.off,
              rr = A.r + B.r;
            for (let p = -1; p <= 1; p++)
              for (let q = -1; q <= 1; q++) {
                const ax = ca * p,
                  az = sa * p,
                  bx = cb * q,
                  bz = sb * q;
                let nx = B.x + bx - A.x - ax,
                  nz = B.z + bz - A.z - az;
                const d2 = nx * nx + nz * nz;
                if (d2 >= rr * rr || d2 < 1e-10) continue;
                const d = Math.sqrt(d2);
                nx /= d;
                nz /= d;
                const pen = (rr - d) * 0.4;
                A.x -= nx * pen;
                A.z -= nz * pen;
                B.x += nx * pen;
                B.z += nz * pen;
                const rv = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
                if (rv < 0) {
                  const im = -rv * 0.6;
                  A.vx -= nx * im;
                  A.vz -= nz * im;
                  B.vx += nx * im;
                  B.vz += nz * im;
                  const I = 0.004;
                  A.w -= (((ax * nz - az * nx) * im) / I) * 0.5;
                  B.w += (((bx * nz - bz * nx) * im) / I) * 0.5;
                }
              }
          }
        }
        for (const L of leaves) {
          if (L.mode < 0) continue;
          const c = Math.cos(L.a),
            s = Math.sin(L.a);
          for (let p = -1; p <= 1; p++) {
            const ox = c * L.off * p,
              oz = s * L.off * p,
              f = field(L.x + ox, L.z + oz),
              pen = f.d + L.r + 0.07;
            if (pen > 0) {
              L.x -= f.gx * pen;
              L.z -= f.gz * pen;
              const vn = L.vx * f.gx + L.vz * f.gz;
              if (vn > 0) {
                L.vx -= f.gx * vn;
                L.vz -= f.gz * vn;
                L.vx *= 0.9;
                L.vz *= 0.9;
                L.w -= (ox * f.gz - oz * f.gx) * vn * 40;
              }
            }
          }
          L.w = clamp(L.w, -3, 3);
        }
      }
      if (it >= 0)
        for (let i = 0; i < N; i++) {
          const L = leaves[i],
            o = (it * N + i) * STR;
          if (L.mode < 0) {
            const F = L.fall,
              k = clamp(Math.round((t - F.t0) * HZ), 0, F.n - 1) * STR;
            for (let c = 0; c < STR; c++) rec[o + c] = F.rec[k + c];
          } else {
            rec[o] = L.x;
            rec[o + 1] = WATER + L.hy;
            rec[o + 2] = L.z;
            rec[o + 3] = L.a;
            const nl = Math.hypot(L.tx, 1, L.tz);
            rec[o + 4] = L.tx / nl;
            rec[o + 5] = 1 / nl;
            rec[o + 6] = L.tz / nl;
            rec[o + 7] = 1;
          }
        }
    }
    memo?.keep(rec, 1, N * STR);
  }
  const bodies = kinds.map((k) => ({ name: k.name, mat: 'leaf', geometry: k.geo, count: k.n, kind: k }));
  function pose(b, t, out) {
    const k = b.kind;
    let f = clamp(t, 0, DUR) * HZ;
    const i0 = Math.min(NF - 2, Math.floor(f));
    f -= i0;
    for (let j = 0; j < k.n; j++) {
      const li = k.first + j,
        L = leaves[li],
        o = (i0 * N + li) * STR,
        o2 = o + N * STR;
      const g = (c) => rec[o + c] + (rec[o2 + c] - rec[o + c]) * f;
      const a = g(3);
      let nx = g(4),
        ny = g(5),
        nz = g(6);
      const nl = Math.hypot(nx, ny, nz);
      nx /= nl;
      ny /= nl;
      nz /= nl;
      let xx = Math.cos(a),
        xz = Math.sin(a),
        xy = 0;
      const d = xx * nx + xz * nz;
      xx -= d * nx;
      xy -= d * ny;
      xz -= d * nz;
      const xl = Math.hypot(xx, xy, xz);
      xx /= xl;
      xy /= xl;
      xz /= xl;
      const zx = xy * nz - xz * ny,
        zy = xz * nx - xx * nz,
        zz = xx * ny - xy * nx,
        s = L.s * rec[o + 7],
        q = j * 16;
      out[q] = xx * s;
      out[q + 1] = nx * s;
      out[q + 2] = zx * s;
      out[q + 3] = g(0);
      out[q + 4] = xy * s;
      out[q + 5] = ny * s;
      out[q + 6] = zy * s;
      out[q + 7] = g(1);
      out[q + 8] = xz * s;
      out[q + 9] = nz * s;
      out[q + 10] = zz * s;
      out[q + 11] = g(2);
      out[q + 12] = L.ph;
      out[q + 13] = L.tint;
      out[q + 14] = L.fall ? 0.2 + 0.5 * ss(L.fall.tl, L.fall.tl + 2, t) : 0.7;
      out[q + 15] = 0;
    }
  }
  return {
    bodies,
    pose,
    bytes: rec.byteLength,
    fallers: fallers.map((l) => ({
      t0: l.fall.t0,
      tl: l.fall.tl,
      x: l.fall.x,
      z: l.fall.z,
      from: l.fall.rec.slice(0, 3),
    })),
  };
}

function flyLeaf(rng, xl, zl, height, t0, yaw0) {
  const m = 0.36 + 0.08 * rng(),
    m11 = 0.008,
    m22 = 0.785,
    I = m / 12 + 0.0245;
  const Lc = 0.16,
    Tc = 0.04;
  let u = 0,
    y = 0,
    vx = 0.2 * rng.sign(),
    vy = 0,
    th = 0.5 * Math.sign(vx),
    w = 0,
    yaw = yaw0,
    X = 0,
    Z = 0;
  const sub = 8,
    dt = 1 / (HZ * sub) / Tc,
    rec = [];
  let n = 0,
    svx = 0,
    svz = 0;
  const spin = (rng() - 0.5) * 1.6;
  while (-y * Lc < height && n < 900) {
    const t = t0 + n / HZ,
      ch = Math.cos(yaw),
      sh = Math.sin(yaw);
    const tt = clamp(th, -1.3, 1.3),
      nx = -Math.sin(tt) * ch,
      nz = -Math.sin(tt) * sh,
      ny = Math.cos(tt);
    rec.push(X, y * Lc, Z, yaw, nx, ny, nz, 1);
    n++;
    const g = gust(xl, zl, t) * 0.35,
      px = X,
      pz = Z;
    for (let k = 0; k < sub; k++) {
      const v = Math.hypot(vx, vy) + 1e-9,
        c = Math.cos(th),
        s = Math.sin(th);
      const G = (-1.2 * vx * vy) / v + 1.57 * w,
        cd = 0.5 * (1.4 - (vx * vx - vy * vy) / (v * v)) * v;
      const ax = ((m + m22) * w * vy - G * vy - m * s - cd * vx) / (m + m11),
        ay = (-(m + m11) * w * vx + G * vx - m * c - cd * vy) / (m + m22);
      w += (((m11 - m22) * vx * vy - 0.04 * (1 + Math.abs(w)) * w) / I) * dt;
      vx += ax * dt;
      vy += ay * dt;
      th += w * dt;
      const du = (vx * c - vy * s) * dt * Lc;
      X += du * ch;
      Z += du * sh;
      y += (vx * s + vy * c) * dt;
    }
    X += (WIND_DIR[0] * g) / HZ;
    Z += (WIND_DIR[1] * g) / HZ;
    svx = (X - px) * HZ;
    svz = (Z - pz) * HZ;
    yaw += spin / HZ;
  }
  const drop = -y * Lc;
  for (let i = 0; i < n; i++) {
    rec[i * 8] += xl - X;
    rec[i * 8 + 1] += WATER + drop;
    rec[i * 8 + 2] += zl - Z;
  }
  const o = (n - 1) * 8;
  return {
    t0,
    tl: t0 + n / HZ,
    n,
    rec,
    x: xl,
    z: zl,
    vx: svx,
    vz: svz,
    yaw,
    tx: clamp(rec[o + 4], -0.5, 0.5),
    tz: clamp(rec[o + 6], -0.5, 0.5),
  };
}
