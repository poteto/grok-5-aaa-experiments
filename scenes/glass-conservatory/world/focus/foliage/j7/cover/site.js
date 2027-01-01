import * as W from '../../../../layout.js';
import { views, EVENTS } from '../geo.js';
import { clamp, mix, ss, fbm } from './util.js';

export const OURS = /^detail-i-(pad_|m[01][a-z]\d)/;
export const SOIL = 1,
  PAVE = 2,
  KERB = 3,
  ROCK = 4,
  HARD = 5;
const ID = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0]);

export function blur(A, nx, nz, r, times = 2) {
  const T = new Float32Array(A.length),
    w = 1 / (2 * r + 1),
    acc = new Float32Array(nx);
  for (let t = 0; t < times; t++) {
    for (let j = 0; j < nz; j++) {
      const o = j * nx;
      let s = A[o] * r;
      for (let i = 0; i <= r; i++) s += A[o + Math.min(i, nx - 1)];
      for (let i = 0; i < nx; i++) {
        T[o + i] = s * w;
        s += A[o + Math.min(nx - 1, i + r + 1)] - A[o + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < nx; i++) acc[i] = T[i] * r;
    for (let j = 0; j <= r; j++) {
      const o = Math.min(j, nz - 1) * nx;
      for (let i = 0; i < nx; i++) acc[i] += T[o + i];
    }
    for (let j = 0; j < nz; j++) {
      const o = j * nx,
        p = Math.min(nz - 1, j + r + 1) * nx,
        m = Math.max(0, j - r) * nx;
      for (let i = 0; i < nx; i++) {
        A[o + i] = acc[i] * w;
        acc[i] += T[p + i] - T[m + i];
      }
    }
  }
  return A;
}

export function distField(nx, nz, c, seed) {
  const D = new Float32Array(nx * nz).fill(99),
    d1 = c,
    d2 = c * 1.414;
  for (let k = 0; k < D.length; k++) if (seed(k)) D[k] = 0;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      let v = D[k];
      if (i > 0) v = Math.min(v, D[k - 1] + d1);
      if (j > 0) {
        v = Math.min(v, D[k - nx] + d1);
        if (i > 0) v = Math.min(v, D[k - nx - 1] + d2);
        if (i < nx - 1) v = Math.min(v, D[k - nx + 1] + d2);
      }
      D[k] = v;
    }
  for (let j = nz - 1; j >= 0; j--)
    for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i;
      let v = D[k];
      if (i < nx - 1) v = Math.min(v, D[k + 1] + d1);
      if (j < nz - 1) {
        v = Math.min(v, D[k + nx] + d1);
        if (i < nx - 1) v = Math.min(v, D[k + nx + 1] + d2);
        if (i > 0) v = Math.min(v, D[k + nx - 1] + d2);
      }
      D[k] = v;
    }
  return D;
}

function eventVolumes(acts) {
  const V = [],
    cap = (a, b, r0, r1 = r0) => V.push({ a, b, r0, r1 });
  for (const s of EVENTS) {
    const c = s.center,
      r = s.clear || Math.min(s.radius || 0.5, 1) * 0.6;
    cap(c, c, r * 0.6);
    if (s.eye)
      cap(
        s.eye,
        c.map((v, i) => v + (s.eye[i] - v) * 0.08),
        0.15,
        r * 0.6,
      );
    if (s.from && s.to) cap(s.from, s.to, 0.25);
    for (const q of s.also || []) {
      if (q.a && q.b) cap(q.a, q.b, q.radius, q.radius1 ?? q.radius);
      else if (q.center) cap(q.center, q.center, q.radius);
    }
  }
  for (const a of acts || []) {
    const m = a.metrics || a.data?.metrics,
      v = a.view || a.data?.view;
    if (m?.hit && m?.rest) {
      cap(m.hit, m.rest, 0.3);
      if (v?.eye) for (const q of [m.hit, m.rest]) cap(v.eye, q, 0.15, 0.25);
    }
    for (const q of a.data?.meta?.swept || [])
      if (q.center && q.radius) cap(q.center, q.center, q.radius);
      else if (q.a && q.b) cap(q.a, q.b, q.radius, q.radius1 ?? q.radius);
  }
  return V.map((q) => {
    const d = [q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2]],
      R = Math.max(q.r0, q.r1);
    return {
      ...q,
      d,
      l2: d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-9,
      x0: Math.min(q.a[0], q.b[0]) - R,
      x1: Math.max(q.a[0], q.b[0]) + R,
      z0: Math.min(q.a[2], q.b[2]) - R,
      z1: Math.max(q.a[2], q.b[2]) + R,
    };
  });
}
const volD = (q, x, y, z) => {
  const px = x - q.a[0],
    py = y - q.a[1],
    pz = z - q.a[2],
    t = clamp((px * q.d[0] + py * q.d[1] + pz * q.d[2]) / q.l2);
  return Math.hypot(px - q.d[0] * t, py - q.d[1] * t, pz - q.d[2] * t) - mix(q.r0, q.r1, t);
};

export function held(x, z) {
  for (const s of EVENTS) {
    const c = s.center,
      r = Math.max(0.75, Math.min(s.radius || 0.5, 1) + 0.25);
    if (Math.hypot(x - c[0], z - c[2]) < r) return true;
    if (s.eye && c[1] < 0.7) {
      const a = s.eye,
        dx = c[0] - a[0],
        dz = c[2] - a[2],
        t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1));
      if (Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) < 0.45) return true;
    }
  }
  return false;
}
const WIDE = new Set(['clearing', 'doorway', 'corridor']);

export function survey(parts, o = {}) {
  const src = parts.filter(
    (p) =>
      p.instances &&
      p.geometry?.position &&
      p.geometry.color &&
      p.mat === 'leaf' &&
      !p.material &&
      !p.rig &&
      !p.bind &&
      OURS.test(p.name || ''),
  );
  if (!src.length) return null;
  const old = [],
    kept = [];
  for (const p of src) {
    const I = p.instances,
      A = [],
      B = [];
    for (let i = 0; i < I.length; i += 16) (held(I[i + 3], I[i + 11]) ? B : A).push(i);
    const pick = (L) => {
      const J = new Float32Array(L.length * 16);
      L.forEach((i, k) => J.set(I.subarray(i, i + 16), k * 16));
      return J;
    };
    if (A.length) old.push({ ...p, instances: B.length ? pick(A) : I });
    if (B.length) kept.push({ ...p, instances: pick(B) });
  }
  if (!old.length) return null;
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const p of old) {
    const I = p.instances;
    for (let i = 0; i < I.length; i += 16) {
      x0 = Math.min(x0, I[i + 3]);
      x1 = Math.max(x1, I[i + 3]);
      z0 = Math.min(z0, I[i + 11]);
      z1 = Math.max(z1, I[i + 11]);
    }
  }
  const c = 0.05;
  x0 = Math.floor((x0 - 0.8) / c) * c;
  z0 = Math.floor((z0 - (o.north ?? 0.8)) / c) * c;
  const nx = Math.ceil((x1 + 0.8 - x0) / c),
    nz = Math.ceil((z1 + 0.8 - z0) / c),
    N = nx * nz;
  const F = (v = 0) => new Float32Array(N).fill(v);
  const cell = (x, z) => {
    const i = Math.floor((x - x0) / c),
      j = Math.floor((z - z0) / c);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  const cx = (k) => x0 + ((k % nx) + 0.5) * c,
    cz = (k) => z0 + (((k / nx) | 0) + 0.5) * c;
  const at = (A, x, z) => {
    const u = clamp((x - x0) / c - 0.5, 0, nx - 1.001),
      v = clamp((z - z0) / c - 0.5, 0, nz - 1.001),
      i = u | 0,
      j = v | 0,
      k = j * nx + i,
      s = u - i,
      t = v - j;
    return (A[k] * (1 - s) + A[k + 1] * s) * (1 - t) + (A[k + nx] * (1 - s) + A[k + nx + 1] * s) * t;
  };
  const foot = F(),
    top = F(),
    oldY = F(),
    oldW = F();
  let tris = 0;
  for (const p of old) {
    const g = p.geometry,
      P = g.position,
      I = g.index,
      M = p.instances,
      nv = P.length / 3;
    let a = 0;
    for (let t = 0; t < I.length; t += 3) {
      const i = I[t] * 3,
        j = I[t + 1] * 3,
        k = I[t + 2] * 3,
        ux = P[j] - P[i],
        uy = P[j + 1] - P[i + 1],
        uz = P[j + 2] - P[i + 2],
        vx = P[k] - P[i],
        vy = P[k + 1] - P[i + 1],
        vz = P[k + 2] - P[i + 2];
      a += 0.5 * Math.sqrt((uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2);
    }
    const step = Math.max(1, Math.floor(nv / 120)),
      w = a / Math.ceil(nv / step) / (c * c);
    for (let m = 0; m < M.length; m += 16) {
      const sc = (M[m] ** 2 + M[m + 8] ** 2 + M[m + 2] ** 2 + M[m + 10] ** 2) / 2;
      tris += I.length / 3;
      for (let i = 0; i < nv; i += step) {
        const x = P[i * 3],
          y = P[i * 3 + 1],
          z = P[i * 3 + 2];
        const X = M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3],
          Y = M[m + 4] * x + M[m + 5] * y + M[m + 6] * z,
          Z = M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11],
          k = cell(X, Z);
        if (k < 0) continue;
        foot[k] += w * sc;
        const h = y * M[m + 5];
        if (h > top[k]) top[k] = h;
        oldY[k] += M[m + 7] + Y - h;
        oldW[k]++;
      }
    }
  }
  const H = F(-9),
    kind = new Uint8Array(N),
    obst = F(-9),
    skin = F(-9);
  const raster = (g, tag, ymax) => {
    const P = g.position,
      I = g.index,
      ic = 1 / c;
    for (let t = 0; t < I.length; t += 3) {
      const A = I[t] * 3,
        B = I[t + 1] * 3,
        C = I[t + 2] * 3,
        ay = P[A + 1],
        by = P[B + 1],
        cy = P[C + 1];
      if (ay > ymax && by > ymax && cy > ymax) continue;
      const ax = (P[A] - x0) * ic - 0.5,
        az = (P[A + 2] - z0) * ic - 0.5,
        bx = (P[B] - x0) * ic - 0.5,
        bz = (P[B + 2] - z0) * ic - 0.5,
        qx = (P[C] - x0) * ic - 0.5,
        qz = (P[C + 2] - z0) * ic - 0.5;
      if (tag === HARD) {
        const i = Math.round(ax),
          j = Math.round(az);
        if (i >= 0 && j >= 0 && i < nx && j < nz) {
          const k = j * nx + i,
            y = Math.max(ay, by, cy);
          if (y > obst[k] && y < ymax) obst[k] = y;
        }
      }
      const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, qx))),
        i1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, qx)));
      if (i0 > i1) {
        if (tag === ROCK) {
          const i = Math.round(ax),
            j = Math.round(az);
          if (i >= 0 && j >= 0 && i < nx && j < nz && ay > H[j * nx + i] && ay < ymax) {
            H[j * nx + i] = ay;
            kind[j * nx + i] = tag;
          }
        }
        continue;
      }
      const j0 = Math.max(0, Math.ceil(Math.min(az, bz, qz))),
        j1 = Math.min(nz - 1, Math.floor(Math.max(az, bz, qz)));
      if (j0 > j1) continue;
      const det = (bz - qz) * (ax - qx) + (qx - bx) * (az - qz);
      if (Math.abs(det) < 1e-9) continue;
      const id = 1 / det;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const u = ((bz - qz) * (i - qx) + (qx - bx) * (j - qz)) * id,
            v = ((qz - az) * (i - qx) + (ax - qx) * (j - qz)) * id,
            w = 1 - u - v;
          if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue;
          const y = u * ay + v * by + w * cy,
            k = j * nx + i;
          if (y >= ymax) continue;
          if (tag === HARD) {
            if (y > obst[k]) obst[k] = y;
          } else if (tag === 9) {
            if (y > skin[k]) skin[k] = y;
          } else if (y > H[k]) {
            H[k] = y;
            kind[k] = tag;
          }
        }
    }
  };
  for (const p of parts) {
    const g = p.geometry;
    if (!g?.index || !g.position || p.far || p.instances || p.mat === 'leaf' || p.mat === 'glass' || p.mat === 'water')
      continue;
    const n = p.name || '',
      gen = p.gen || '';
    if (/mosscore/.test(n)) {
      raster(g, 9, 1.4);
      continue;
    }
    let tag = 0;
    if (gen === 'ground' || gen === 'wing')
      tag =
        p.mat === 'soil'
          ? SOIL
          : p.mat === 'pave'
            ? PAVE
            : p.mat === 'rock'
              ? ROCK
              : p.mat === 'stone' || p.mat === 'brick'
                ? KERB
                : HARD;
    else if (gen === 'props' || gen === 'fountain' || gen === 'frame' || gen === 'arch') tag = HARD;
    if (tag) raster(g, tag, tag === HARD ? 0.7 : tag === KERB ? 0.6 : 1.4);
  }
  const N4 = [1, -1, nx, -nx];
  for (let it = 0; it < 3; it++)
    for (let k = nx; k < N - nx; k++)
      if (H[k] < -8) {
        for (const d of N4)
          if (H[k + d] > -8) {
            H[k] = H[k + d];
            kind[k] = kind[k + d];
            break;
          }
      }
  for (let k = 0; k < N; k++) {
    if (H[k] < -8) H[k] = oldW[k] ? oldY[k] / oldW[k] : 0;
    if (kind[k] === SOIL && skin[k] > H[k] && skin[k] < H[k] + 0.06) H[k] = skin[k];
    if (obst[k] > H[k] + 0.05) kind[k] = HARD;
  }
  const vc = 0.2,
    vx0 = W.L.x0 - 0.2,
    vz0 = Math.max(W.L.wz0, z0 - 4),
    vx1 = W.L.x1 + 0.2,
    vz1 = Math.min(W.L.z1, z1 + 4);
  const vnx = Math.ceil((vx1 - vx0) / vc),
    vnz = Math.ceil((vz1 - vz0) / vc),
    vny = 40,
    D = new Float32Array(vnx * vny * vnz);
  const low = F(),
    trunk = F();
  const [sx, sy, sz] = W.SUN_DIR;
  const oldSet = new Set(src);
  for (const p of parts) {
    const g = p.geometry;
    if (!g?.index || !g.position || p.far || oldSet.has(p)) continue;
    const wood = p.mat === 'bark' && !/cushion/.test(p.name || '');
    if (p.mat !== 'leaf' && !wood) continue;
    const P = g.position,
      I = g.index,
      M = p.instances || ID,
      ni = M.length / 16,
      nt = I.length / 3;
    const step = Math.max(1, Math.ceil((nt * ni) / 12000), Math.ceil(nt / 3000)),
      wgt = step / (vc * vc),
      iv = 1 / vc;
    for (let t = 0; t < nt; t += step) {
      const a = I[t * 3] * 3,
        b = I[t * 3 + 1] * 3,
        d = I[t * 3 + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        ex = P[d] - P[a],
        ey = P[d + 1] - P[a + 1],
        ez = P[d + 2] - P[a + 2];
      const ar = 0.5 * Math.sqrt((uy * ez - uz * ey) ** 2 + (uz * ex - ux * ez) ** 2 + (ux * ey - uy * ex) ** 2);
      if (ar <= 0) continue;
      const x = P[a] + (ux + ex) / 3,
        y = P[a + 1] + (uy + ey) / 3,
        z = P[a + 2] + (uz + ez) / 3;
      for (let m = 0; m < M.length; m += 16) {
        const X = M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3],
          Y = M[m + 4] * x + M[m + 5] * y + M[m + 6] * z + M[m + 7],
          Z = M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11];
        const A = ar * (M[m] * M[m] + M[m + 4] * M[m + 4] + M[m + 8] * M[m + 8]);
        const i = Math.floor((X - vx0) * iv),
          j = Math.floor((Y + 0.2) * iv),
          k = Math.floor((Z - vz0) * iv);
        if (i >= 0 && j >= 0 && k >= 0 && i < vnx && j < vny && k < vnz) D[(j * vnz + k) * vnx + i] += A * wgt;
        if (Y < 1.4) {
          const q = cell(X, Z);
          if (q >= 0) {
            const h = Y - H[q];
            if (h < 0.4 && h > -0.05) {
              if (wood) {
                if (h < 0.15) trunk[q] += (A * step) / (c * c);
              } else low[q] += (A * step) / (c * c);
            }
          }
        }
      }
    }
  }
  const march = (x, y, z, dx, dy, dz, L, st = 0.2, t0 = st) => {
    let s = 0;
    for (let t = t0; t < L; t += st) {
      const yy = y + dy * t;
      if (yy > 7.8) break;
      const i = Math.floor((x + dx * t - vx0) / vc),
        j = Math.floor((yy + 0.2) / vc),
        k = Math.floor((z + dz * t - vz0) / vc);
      if (i >= 0 && j >= 0 && k >= 0 && i < vnx && j < vny && k < vnz) s += D[(j * vnz + k) * vnx + i];
    }
    return (s * st) / vc;
  };
  const dPave = distField(
    nx,
    nz,
    c,
    (k) => kind[k] === PAVE || (kind[k] === KERB && H[k] < 0.3 && z0 + ((k / nx) | 0) * c < W.L.wz1),
  );
  const footB = blur(foot.slice(), nx, nz, 2, 2);
  const topB = blur(top.slice(), nx, nz, 3, 2);
  blur(low, nx, nz, 2, 2);
  blur(trunk, nx, nz, 1, 1);
  const dTrunk = distField(nx, nz, c, (k) => trunk[k] > 1.2);
  const mask = F(),
    shop = W.CORRIDOR ? W.CORRIDOR.shopZ : -99;
  for (let k = 0; k < N; k++) if (kind[k] === SOIL && H[k] >= W.L.water + 0.1) mask[k] = ss(0.1, 0.6, footB[k]);
  const wide = blur(mask.slice(), nx, nz, 5, 2);
  for (let k = 0; k < N; k++) {
    if (kind[k] !== SOIL || H[k] < W.L.water + 0.1) continue;
    const x = cx(k),
      z = cz(k);
    let f = Math.max(mask[k], ss(0.25, 0.5, wide[k]));
    if (dPave[k] < 0.6) f = Math.max(f, ss(0.12, 0.3, wide[k]));
    if (z < shop && H[k] > 0.08 && o.beds !== 0) f = Math.max(f, 1);
    if (f > 0 && (held(x, z) || !(W.inMain(x, z, 0.15) || W.inWing(x, z, 0.15)))) f = 0;
    mask[k] = f * (1 - ss(1.0, 2.5, trunk[k]));
  }
  const dSoil = distField(nx, nz, c, (k) => mask[k] > 0.3);
  const q = 4,
    mx = Math.ceil(nx / q),
    mz = Math.ceil(nz / q),
    M2 = mx * mz,
    G = () => new Float32Array(M2);
  const light = G(),
    sun = G(),
    wet = G(),
    imp = G(),
    roof = G().fill(0.6),
    ev = G(),
    use = new Uint8Array(M2);
  for (let k = 0; k < N; k++)
    if (mask[k] > 0.05) {
      const i = ((k % nx) / q) | 0,
        j = (((k / nx) | 0) / q) | 0;
      if (use[j * mx + i] === 2) continue;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const u = i + a,
            v = j + b;
          if (u >= 0 && v >= 0 && u < mx && v < mz) use[v * mx + u] = Math.max(use[v * mx + u], a || b ? 1 : 2);
        }
    }
  const leaks = (W.LEAKS || []).map((l) => ({
    x: l.x,
    z: l.z,
    r: Math.max(0.4, l.r ?? 0.8) + 0.5,
    k: l.strength ?? 0.8,
  }));
  const hit = W.FONT_PTS?.poolHit;
  const V = views(3).filter((v) => WIDE.has(v.shot)),
    VV = V.length ? V : views(3),
    vols = eventVolumes(o.acts);
  const shafts = (W.SHAFTS || []).map((S) => {
    const t = (0.1 - S.at[1]) / sy;
    return [S.at[0] + sx * t, S.at[2] + sz * t, S.r];
  });
  const near = [];
  for (let j = 0; j < mz; j++)
    for (let i = 0; i < mx; i++) {
      const m = j * mx + i;
      if (!use[m]) continue;
      const k = Math.min(nz - 1, j * q + 2) * nx + Math.min(nx - 1, i * q + 2),
        x = cx(k),
        z = cz(k),
        y = H[k];
      let sky = Math.exp(-0.5 * march(x, y + 0.3, z, 0, 1, 0, 6, 0.3));
      for (let d = 0; d < 4; d++) {
        const a = d * 1.5708 + 0.6;
        sky += Math.exp(-0.5 * march(x, y + 0.3, z, Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6, 4, 0.3));
      }
      sky /= 5;
      let s = Math.exp(-0.6 * march(x, y + 0.25, z, sx, sy, sz, 8, 0.25));
      for (const S of shafts) {
        const dd = Math.hypot(x - S[0], z - S[1]);
        if (dd < S[2] * 1.6) s = Math.max(s, 0.9 * ss(S[2] * 1.6, S[2] * 0.5, dd));
      }
      sun[m] = s;
      light[m] = 0.6 * sky + 0.4 * s;
      let w = W.moisture(x, z);
      for (const l of leaks) {
        const dx = x - l.x,
          dz = z - l.z;
        if (Math.abs(dx) < 2.5 && Math.abs(dz) < 2.5)
          w += (1 - Math.min(w, 1)) * 0.6 * l.k * Math.exp(-(dx * dx + dz * dz) / (l.r * l.r));
      }
      if (hit) w += 0.3 * Math.exp(-((x - hit[0]) ** 2 + (z - hit[2]) ** 2) / 4);
      wet[m] = w;
      let R = 0.6;
      near.length = 0;
      for (const v of vols) if (x > v.x0 && x < v.x1 && z > v.z0 && z < v.z1) near.push(v);
      let e = 0;
      for (const s of EVENTS) e = Math.max(e, ss(2.2, 1.0, Math.hypot(x - s.center[0], z - s.center[2])));
      ev[m] = e;
      if (near.length) {
        let h = 0.6;
        while (h > 0.04 && near.some((v) => volD(v, x, y + h, z) < 0.02)) h -= 0.04;
        R = h;
      }
      for (const v of VV) {
        const d = Math.hypot(x - v.e[0], z - v.e[2]);
        if (d < 1.5) R = Math.min(R, Math.max(0.12, v.e[1] - y - 0.5 + d * 0.15));
      }
      roof[m] = R;
      let best = 0;
      for (const v of VV) {
        const dx = x - v.e[0],
          dy = y + 0.15 - v.e[1],
          dz = z - v.e[2],
          d = dx * v.f[0] + dy * v.f[1] + dz * v.f[2];
        if (d < 0.3) continue;
        const kk = 1 / (2 * d * v.tv);
        if (kk <= best) continue;
        const u = (dx * v.r[0] + dy * v.r[1] + dz * v.r[2]) / ((d * v.tv * 16) / 9),
          w2 = (dx * v.u[0] + dy * v.u[1] + dz * v.u[2]) / (d * v.tv);
        if (Math.abs(u) > 1.15 || Math.abs(w2) > 1.25) continue;
        const L = Math.hypot(dx, dy, dz),
          occ = march(x, y + 0.25, z, -dx / L, -dy / L, -dz / L, L - 0.3, 0.25, 0.5);
        best = Math.max(best, kk * (0.45 + 0.55 * Math.exp(-0.4 * occ)));
      }
      imp[m] = Math.max(best, 0.05 + 0.08 * ss(1.6, 0.6, dPave[k]));
    }
  const at2 = (A, x, z) => {
    const u = clamp(((x - x0) / c - 2.5) / q, 0, mx - 1.001),
      v = clamp(((z - z0) / c - 2.5) / q, 0, mz - 1.001),
      i = u | 0,
      j = v | 0,
      k = j * mx + i,
      s = u - i,
      t = v - j;
    return (A[k] * (1 - s) + A[k + 1] * s) * (1 - t) + (A[k + mx] * (1 - s) + A[k + mx + 1] * s) * t;
  };
  const norm = (A) => {
    const S = [];
    for (let m = 0; m < M2; m++) if (use[m] === 2) S.push(A[m]);
    S.sort((a, b) => a - b);
    if (S.length < 10) return;
    const T = Array.from({ length: 33 }, (_, i) => S[Math.floor((i / 32) * (S.length - 1))]);
    for (let m = 0; m < M2; m++) {
      const v = A[m];
      let i = 0;
      while (i < 31 && T[i + 1] < v) i++;
      A[m] = clamp((i + clamp((v - T[i]) / Math.max(1e-5, T[i + 1] - T[i]))) / 32);
    }
  };
  norm(light);
  norm(wet);
  blur(light, mx, mz, 1, 1);
  const wear = F();
  for (let k = 0; k < N; k++) {
    if (mask[k] <= 0) {
      wear[k] = kind[k] === SOIL ? 0 : 1;
      continue;
    }
    const x = cx(k),
      z = cz(k);
    wear[k] = clamp(ss(0.6, 0.0, dPave[k]) * (0.5 + 1.0 * fbm(x * 0.8, z * 0.8, 71)));
  }
  const S = {
    x0,
    z0,
    c,
    nx,
    nz,
    N,
    H,
    kind,
    top: topB,
    mask,
    low,
    dPave,
    dSoil,
    dTrunk,
    wear,
    src,
    kept,
    cell,
    cx,
    cz,
    at,
    stats: { tris },
  };
  const coarse = { q, mx, mz, light, sun, wet, imp, roof, ev };
  COARSE.set(S, coarse);
  return lookups(S, coarse);
}
const COARSE = new WeakMap();

export function packSurvey(S) {
  const o = {};
  for (const k in S) if (typeof S[k] !== 'function' && k !== 'src' && k !== 'kept') o[k] = S[k];
  return { o, coarse: COARSE.get(S) };
}
export function unpackSurvey({ o, coarse }) {
  const { x0, z0, c, nx, nz } = o;
  const cell = (x, z) => {
    const i = Math.floor((x - x0) / c),
      j = Math.floor((z - z0) / c);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  const cx = (k) => x0 + ((k % nx) + 0.5) * c,
    cz = (k) => z0 + (((k / nx) | 0) + 0.5) * c;
  const at = (A, x, z) => {
    const u = clamp((x - x0) / c - 0.5, 0, nx - 1.001),
      v = clamp((z - z0) / c - 0.5, 0, nz - 1.001),
      i = u | 0,
      j = v | 0,
      k = j * nx + i,
      s = u - i,
      t = v - j;
    return (A[k] * (1 - s) + A[k + 1] * s) * (1 - t) + (A[k + nx] * (1 - s) + A[k + nx + 1] * s) * t;
  };
  return lookups({ ...o, cell, cx, cz, at }, coarse);
}
function lookups(S, { q, mx, mz, light, sun, wet, imp, roof, ev }) {
  const { x0, z0, c, H, kind, top: topB, cell, at } = S;
  const at2 = (A, x, z) => {
    const u = clamp(((x - x0) / c - 2.5) / q, 0, mx - 1.001),
      v = clamp(((z - z0) / c - 2.5) / q, 0, mz - 1.001),
      i = u | 0,
      j = v | 0,
      k = j * mx + i,
      s = u - i,
      t = v - j;
    return (A[k] * (1 - s) + A[k + 1] * s) * (1 - t) + (A[k + mx] * (1 - s) + A[k + mx + 1] * s) * t;
  };
  Object.assign(S, {
    h: (x, z) => at(H, x, z),
    kindAt: (x, z) => {
      const k = cell(x, z);
      return k < 0 ? 0 : kind[k];
    },
    light: (x, z) => at2(light, x, z),
    sun: (x, z) => at2(sun, x, z),
    wet: (x, z) => at2(wet, x, z),
    imp: (x, z) => at2(imp, x, z),
    roof: (x, z) => at2(roof, x, z),
    ev: (x, z) => at2(ev, x, z),
    f: (A, x, z) => at(A, x, z),
    grad: (A, x, z, e = 0.1) => {
      const a = at(A, x + e, z) - at(A, x - e, z),
        b = at(A, x, z + e) - at(A, x, z - e),
        l = Math.hypot(a, b) || 1;
      return [a / l, b / l];
    },
  });
  S.room = (x, z) => {
    const r = S.roof(x, z),
      e = S.ev(x, z);
    if (e <= 0) return r;
    const t = Math.max(0.1, at(topB, x, z) * 1.3);
    return mix(r, Math.min(r, t), e);
  };
  return S;
}
