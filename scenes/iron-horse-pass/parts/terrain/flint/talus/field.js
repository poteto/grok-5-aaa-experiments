import { clamp, ss, blur, project } from './util.js';
const SQ = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);
const b8 = (A, m) => (A && A.BYTES_PER_ELEMENT === 1 && A.length >= m * 4 ? A : null);
const allPieces = (set) =>
  (set.pieces || []).filter(
    (P) => P && P.pos && P.idx && P.idx.length >= 3 && (!P.shots || [].concat(P.shots).some((q) => q === 6 || q === 7)),
  );
const LOOSE = /block|scrub|debris|rubble|stone|boulder|plant|veg|bush|shrub|tree|grass|dress|clutter|prop/i;
export function usablePieces(set) {
  const all = allPieces(set),
    body = all.filter((P) => !LOOSE.test(P.name || '') && P.shade !== false);
  return body.length ? body : all;
}
export function loosePieces(set) {
  const body = new Set(usablePieces(set));
  return allPieces(set).filter((P) => !body.has(P));
}
function frameOf(pieces) {
  let sx = 0,
    sz = 0,
    cx = 0,
    cz = 0,
    w = 0;
  for (const P of pieces) {
    const p = P.pos,
      I = P.idx,
      st = Math.max(1, (I.length / 3 / 30000) | 0) * 3;
    for (let t = 0; t < I.length; t += st) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ux = p[b] - p[a],
        uy = p[b + 1] - p[a + 1],
        uz = p[b + 2] - p[a + 2],
        vx = p[c] - p[a],
        vy = p[c + 1] - p[a + 1],
        vz = p[c + 2] - p[a + 2];
      let x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      if (P.nrm && x * P.nrm[a] + y * P.nrm[a + 1] + z * P.nrm[a + 2] < 0) {
        x = -x;
        y = -y;
        z = -z;
      }
      const ar = Math.sqrt(x * x + y * y + z * z) * st;
      sx += x * st;
      sz += z * st;
      cx += p[a] * ar;
      cz += p[a + 2] * ar;
      w += ar;
    }
  }
  const l = Math.hypot(sx, sz) || 1,
    nx = l > 1e-6 && (sx || sz) ? sx / l : 0,
    nz = sx || sz ? sz / l : 1;
  const ox = cx / (w || 1),
    oz = cz / (w || 1),
    ux = nz,
    uz = -nx;
  return {
    ox,
    oz,
    nx,
    nz,
    ux,
    uz,
    X: (u, d) => ox + ux * u + nx * d,
    Z: (u, d) => oz + uz * u + nz * d,
    U: (x, z) => (x - ox) * ux + (z - oz) * uz,
    D: (x, z) => (x - ox) * nx + (z - oz) * nz,
  };
}
export function readField(set, o) {
  const pieces = usablePieces(set);
  if (!pieces.length) return null;
  const F = frameOf(pieces),
    ground = o.heightAt;
  let u0 = 1e9,
    u1 = -1e9,
    d0 = 1e9,
    d1 = -1e9,
    y0 = 1e9,
    y1 = -1e9;
  for (const P of pieces) {
    const p = P.pos,
      st = Math.max(1, (p.length / 3 / 20000) | 0) * 3;
    for (let i = 0; i < p.length; i += st) {
      const u = F.U(p[i], p[i + 2]),
        d = F.D(p[i], p[i + 2]);
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (d < d0) d0 = d;
      if (d > d1) d1 = d;
      if (p[i + 1] < y0) y0 = p[i + 1];
      if (p[i + 1] > y1) y1 = p[i + 1];
    }
  }
  const wallH = Math.max(10, y1 - y0);
  const mu0 = u0,
    mu1 = u1;
  u0 -= 12;
  u1 += 12;
  d0 -= 10;
  d1 += 45;
  let c = 0.75;
  while (((u1 - u0) * (d1 - d0)) / (c * c) > 80000) c *= 1.08;
  const nx = Math.ceil((u1 - u0) / c),
    nz = Math.ceil((d1 - d0) / c),
    N = nx * nz,
    inv = 1 / c;
  const A32 = () => new Float32Array(N);
  const R = A32().fill(-1e9),
    src = new Int32Array(N).fill(-1),
    srcP = new Uint8Array(N),
    splat = new Uint8Array(N);
  pieces.forEach((P, pi) => {
    const p = P.pos,
      I = P.idx,
      nv = p.length / 3,
      Q = new Float32Array(nv * 2);
    for (let i = 0; i < nv; i++) {
      const x = p[i * 3] - F.ox,
        z = p[i * 3 + 2] - F.oz;
      Q[i * 2] = (x * F.ux + z * F.uz - u0) * inv - 0.5;
      Q[i * 2 + 1] = (x * F.nx + z * F.nz - d0) * inv - 0.5;
    }
    const put = (k, y, v) => {
      if (y > R[k]) {
        R[k] = y;
        src[k] = v;
        srcP[k] = pi;
      }
    };
    for (let t = 0; t < I.length; t += 3) {
      const ia = I[t],
        ib = I[t + 1],
        ic = I[t + 2];
      const ax = Q[ia * 2],
        az = Q[ia * 2 + 1],
        bx = Q[ib * 2],
        bz = Q[ib * 2 + 1],
        cx = Q[ic * 2],
        cz = Q[ic * 2 + 1];
      const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
        i1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx)));
      if (i0 > i1) continue;
      const j0 = Math.max(0, Math.ceil(Math.min(az, bz, cz))),
        j1 = Math.min(nz - 1, Math.floor(Math.max(az, bz, cz)));
      if (j0 > j1) continue;
      const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(det) < 1e-9) continue;
      const id = 1 / det,
        ay = p[ia * 3 + 1],
        by = p[ib * 3 + 1] - ay,
        cy = p[ic * 3 + 1] - ay;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const qx = i - ax,
            qz = j - az,
            s = (qx * (cz - az) - (cx - ax) * qz) * id,
            w = ((bx - ax) * qz - qx * (bz - az)) * id;
          if (s < -0.01 || w < -0.01 || s + w > 1.01) continue;
          put(j * nx + i, ay + s * by + w * cy, s > 0.5 ? ib : w > 0.5 ? ic : ia);
        }
    }
    for (let i = 0; i < nv; i++) {
      const a = Math.round(Q[i * 2]),
        b = Math.round(Q[i * 2 + 1]);
      if (a >= 0 && b >= 0 && a < nx && b < nz) {
        const k = b * nx + a;
        if (src[k] < 0 || (srcP[k] === pi && R[k] < p[i * 3 + 1] && splat[k])) {
          put(k, p[i * 3 + 1], i);
          splat[k] = 1;
        }
      }
    }
  });
  const U = (i) => u0 + (i + 0.5) * c,
    D = (j) => d0 + (j + 0.5) * c;
  const X = (k) => F.X(U(k % nx), D((k / nx) | 0)),
    Z = (k) => F.Z(U(k % nx), D((k / nx) | 0));
  const col = new Float32Array(N * 3),
    sky = A32().fill(1),
    sun = A32().fill(-1),
    fresh = A32(),
    grow = A32();
  const look = pieces.map((P) => {
    const nv = P.pos.length / 3,
      at = P.uv && P.atlas && P.atlas.w ? P.atlas : null,
      m = at ? at.w * at.h : 0;
    return {
      P,
      C: b8(P.col, nv),
      L: b8(P.lit, nv),
      A: b8(P.aux, nv),
      at,
      ac: at && b8(at.col, m),
      al: at && b8(at.lit, m),
      aa: at && b8(at.aux, m),
      g: P.gain || set.gain || 1,
    };
  });
  const mean = [0, 0, 0];
  let mc = 0,
    hasAux = false;
  for (let k = 0; k < N; k++) {
    const v = src[k];
    if (v < 0) continue;
    const S = look[srcP[k]];
    let q = -1;
    if (S.at) {
      const at = S.at,
        uv = S.P.uv;
      q = (clamp((uv[v * 2 + 1] * at.h) | 0, 0, at.h - 1) * at.w + clamp((uv[v * 2] * at.w) | 0, 0, at.w - 1)) * 4;
    }
    const C = S.ac || S.C,
      cq = S.ac ? q : v * 4;
    if (C)
      for (let e = 0; e < 3; e++) {
        col[k * 3 + e] = SQ[C[cq + e]] * S.g;
        mean[e] += col[k * 3 + e];
      }
    else {
      col[k * 3] = 0.17;
      col[k * 3 + 1] = 0.166;
      col[k * 3 + 2] = 0.158;
      mean[0] += 0.17;
      mean[1] += 0.166;
      mean[2] += 0.158;
    }
    mc++;
    let s = 1,
      l = 1;
    if (S.L) {
      s *= S.L[v * 4] / 255;
      l *= S.L[v * 4 + 2] / 255;
    }
    if (S.al) {
      s *= S.al[q] / 255;
      l *= S.al[q + 2] / 255;
    }
    sky[k] = s;
    sun[k] = l;
    const AX = S.aa || S.A,
      aq = S.aa ? q : v * 4;
    if (AX) {
      fresh[k] = AX[aq] / 255;
      grow[k] = AX[aq + 3] / 255;
      if (fresh[k] > 0.05 || grow[k] > 0.05) hasAux = true;
    }
  }
  for (let e = 0; e < 3; e++) mean[e] /= mc || 1;
  const C = set.cover && set.cover.top ? set.cover : null;
  const covered = (x, z) => {
    if (!C) return false;
    const i = Math.floor((x - C.x0) / C.cell),
      j = Math.floor((z - C.z0) / C.cell);
    if (i < 0 || j < 0 || i >= C.nx || j >= C.nz) return false;
    const t = C.top[j * C.nx + i];
    return t === t;
  };
  const G = A32(),
    H = A32(),
    rock = new Uint8Array(N);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = F.X(U(i), D(j)),
        z = F.Z(U(i), D(j)),
        g = ground(x, z);
      G[k] = g;
      if (src[k] >= 0 && (R[k] >= g - 0.3 || covered(x, z))) {
        H[k] = R[k];
        rock[k] = 1;
      } else H[k] = g;
    }
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (rock[k]) continue;
      if (rock[k - 1] === 1 && rock[k + 1] === 1 && rock[k - nx] === 1 && rock[k + nx] === 1) {
        H[k] = (H[k - 1] + H[k + 1] + H[k - nx] + H[k + nx]) / 4;
        rock[k] = 2;
        for (let e = 0; e < 3; e++) col[k * 3 + e] = col[(k - 1) * 3 + e];
        sky[k] = sky[k - 1];
        sun[k] = sun[k - 1];
      }
    }
  const cm = (m) => Math.max(1, Math.round(m / c));
  const H0 = H.slice();
  const B1 = blur(H, nx, nz, 1),
    B4 = blur(blur(H, nx, nz, cm(3)), nx, nz, cm(2)),
    B12 = blur(blur(H, nx, nz, cm(10)), nx, nz, cm(8));
  const gx = A32(),
    gz = A32(),
    slope = A32(),
    bx = A32(),
    bz = A32(),
    bs = A32(),
    rest = A32();
  const grad = (A, GX, GZ, SL) => {
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i,
          l = i > 0 ? k - 1 : k,
          r = i < nx - 1 ? k + 1 : k,
          u = j > 0 ? k - nx : k,
          d = j < nz - 1 ? k + nx : k;
        GX[k] = (A[r] - A[l]) / ((r - l) * c || 1);
        GZ[k] = (A[d] - A[u]) / (((d - u) / nx) * c || 1);
        SL[k] = Math.sqrt(GX[k] * GX[k] + GZ[k] * GZ[k]);
      }
  };
  grad(H, gx, gz, slope);
  grad(B4, bx, bz, bs);
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i,
        h = H[k];
      const one = (a, b) => (Math.abs(a) < Math.abs(b) ? a : b);
      const ax = one(H[k + 1] - h, h - H[k - 1]) * inv,
        az = one(H[k + nx] - h, h - H[k - nx]) * inv;
      rest[k] = rock[k] ? Math.max(Math.sqrt(ax * ax + az * az), slope[k] * 0.45) : slope[k];
    }
  const rimJ = new Int32Array(nx).fill(-1),
    footJ = new Int32Array(nx).fill(-1),
    rimY = new Float32Array(nx),
    footY = new Float32Array(nx);
  const w8 = cm(8),
    w4 = cm(4),
    w12 = cm(12);
  for (let i = 0; i < nx; i++) {
    let a = -1,
      b = -1;
    for (let j = 0; j < nz; j++)
      if (rock[j * nx + i]) {
        if (a < 0) a = j;
        b = j;
      }
    if (a < 0 || (b - a) * c < 3) continue;
    const h = (j) => B1[clamp(j, 0, nz - 1) * nx + i];
    let r = Math.max(0, a - w8);
    while (r < b && (h(r) - h(r + w8)) / 8 < 0.9) r++;
    let f = Math.min(nz - 1, b + cm(30));
    while (f > r && (h(f - w8) - h(f)) / 8 < 0.85) f--;
    for (let e = 0; e < w8 && f < nz - 1 && (h(f) - h(f + w4)) / 4 > 0.7; e++) f++;
    if (h(r) - h(f) < 8) continue;
    rimJ[i] = r;
    footJ[i] = f;
    rimY[i] = h(r);
    footY[i] = h(f);
  }
  const flow = A32();
  {
    const order = [];
    for (let k = 0; k < N; k++) if (bs[k] > 0.25) order.push(k);
    const S = blur(B1, nx, nz, 1);
    const idx = Int32Array.from(order).sort((a, b) => S[b] - S[a]);
    for (const k of idx) if (rock[k] && bs[k] > 0.8) flow[k] += (1 + 0.5 * Math.min(3, slope[k])) * c * c;
    const O8 = [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1],
      W8 = [1, 1, 1, 1, 0.707, 0.707, 0.707, 0.707],
      wt = new Float32Array(8);
    for (const k of idx) {
      const f = flow[k];
      if (f <= 0) continue;
      const i = k % nx,
        j = (k / nx) | 0;
      if (i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1) continue;
      let tot = 0;
      for (let e = 0; e < 8; e++) {
        const d = (S[k] - S[k + O8[e]]) * W8[e];
        wt[e] = d > 0 ? d * d * d : 0;
        tot += wt[e];
      }
      if (tot <= 0) continue;
      for (let e = 0; e < 8; e++) if (wt[e] > 0) flow[k + O8[e]] += (f * wt[e]) / tot;
    }
  }
  const flowB = blur(flow, nx, nz, cm(1.5));
  const bench = new Uint8Array(N),
    rise = A32(),
    fall = A32(),
    gully = A32();
  const w3 = cm(3),
    w6 = cm(6);
  const at = (i, j) => H[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)];
  for (let i = 1; i < nx - 1; i++) {
    if (rimJ[i] < 0) continue;
    for (let j = Math.max(1, rimJ[i] - w4); j < Math.min(nz - 1, footJ[i] + w4); j++) {
      const k = j * nx + i,
        h = H[k];
      const side = Math.min(Math.max(at(i - w6, j), at(i - w12, j)), Math.max(at(i + w6, j), at(i + w12, j))) - h;
      gully[k] = clamp(side / 10) * 0.7 + clamp(Math.log2(1 + flowB[k] / 40) / 4) * 0.5;
      let up = 0,
        dn = 0;
      const l = bs[k] || 1,
        ox = -bx[k] / l,
        oz = -bz[k] / l;
      for (const e of [w3, w6, w12]) {
        const a = Math.round(ox * e),
          b = Math.round(oz * e);
        up = Math.max(up, at(i - a, j - b) - h);
        dn = Math.max(dn, h - at(i + a, j + b));
      }
      rise[k] = up;
      fall[k] = dn;
      if (rest[k] < 0.8 && up > 5 && dn > 5 && h < rimY[i] - 4 && h > footY[i] + 6) bench[k] = 1;
    }
  }
  const cell = (x, z) => {
    const i = clamp(Math.floor((F.U(x, z) - u0) * inv), 0, nx - 1),
      j = clamp(Math.floor((F.D(x, z) - d0) * inv), 0, nz - 1);
    return j * nx + i;
  };
  const inside = (x, z, m = 0) => {
    const u = F.U(x, z) - u0,
      d = F.D(x, z) - d0;
    return u > m && d > m && u < nx * c - m && d < nz * c - m;
  };
  const samp = (A, x, z) => {
    const fx = clamp((F.U(x, z) - u0) * inv - 0.5, 0, nx - 1.001),
      fz = clamp((F.D(x, z) - d0) * inv - 0.5, 0, nz - 1.001),
      i = fx | 0,
      j = fz | 0,
      a = fx - i,
      b = fz - j,
      k = j * nx + i;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + nx] * (1 - a) + A[k + nx + 1] * a) * b;
  };
  const toW = (a, b) => [F.ux * a + F.nx * b, F.uz * a + F.nz * b];
  const loose = new Uint8Array(N);
  for (const P of loosePieces(set)) {
    const p = P.pos,
      leafy = P.shade === false || /scrub|plant|veg|bush|shrub|tree|grass/i.test(P.name || '');
    for (let i = 0; i < p.length; i += 9) {
      const a = Math.floor((F.U(p[i], p[i + 2]) - u0) * inv),
        b = Math.floor((F.D(p[i], p[i + 2]) - d0) * inv);
      if (a >= 0 && b >= 0 && a < nx && b < nz && p[i + 1] > H[b * nx + a] + 0.3) loose[b * nx + a] = leafy ? 2 : 1;
    }
  }
  const out = {
    loose,
    F,
    pieces,
    c,
    nx,
    nz,
    N,
    u0,
    d0,
    mu0,
    mu1,
    y0,
    y1,
    wallH,
    U,
    D,
    X,
    Z,
    G,
    H,
    H0,
    R,
    rock,
    col,
    mean,
    sky,
    sun,
    fresh,
    grow,
    hasAux,
    B1,
    B4,
    B12,
    gx,
    gz,
    slope,
    bx,
    bz,
    bs,
    rest,
    rimJ,
    footJ,
    rimY,
    footY,
    flow,
    flowB,
    bench,
    rise,
    fall,
    gully,
    cell,
    inside,
    samp,
    h: (x, z) => samp(H, x, z),
    toW,
    cm,
    A32,
    ownSun: pieces.some((P) => P.ownSun),
  };
  visibility(out, o);
  return out;
}
function visibility(S, o) {
  const { c, nx, nz, N, H, B1, bx, bz, cm, A32 } = S,
    ground = o.heightAt,
    cams = o.cams || [],
    L = o.sun;
  const vs = cm(4),
    vw = Math.ceil(nx / vs) + 1,
    vh = Math.ceil(nz / vs) + 1,
    VN = vw * vh;
  const IMP = new Float32Array(VN),
    FP = new Float32Array(VN).fill(1e9),
    LIT = new Float32Array(VN);
  const occ = (x, z) => (S.inside(x, z, 1) ? H[S.cell(x, z)] : ground(x, z));
  const forest = o.forestAt;
  let canopy = null;
  if (forest && cams.length) {
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (const [i, j] of [
      [0, 0],
      [nx - 1, 0],
      [0, nz - 1],
      [nx - 1, nz - 1],
    ]) {
      const k = j * nx + i;
      x0 = Math.min(x0, S.X(k));
      x1 = Math.max(x1, S.X(k));
      z0 = Math.min(z0, S.Z(k));
      z1 = Math.max(z1, S.Z(k));
    }
    x0 -= 160;
    z0 -= 160;
    x1 += 160;
    z1 += 160;
    const cc = 8,
      cw = Math.ceil((x1 - x0) / cc),
      ch = Math.ceil((z1 - z0) / cc),
      A = new Float32Array(cw * ch).fill(-1e9);
    for (let j = 0; j < ch; j++)
      for (let i = 0; i < cw; i++) {
        const x = x0 + (i + 0.5) * cc,
          z = z0 + (j + 0.5) * cc,
          f = forest(x, z) || 0;
        if (f < 0.3) continue;
        if (S.inside(x, z) && S.rock[S.cell(x, z)]) continue;
        const g = ground(x, z),
          s = Math.hypot(ground(x + 6, z) - ground(x - 6, z), ground(x, z + 6) - ground(x, z - 6)) / 12;
        A[j * cw + i] = g + 22 * (1 - ss(0.5, 0.9, s)) * ss(0.3, 0.8, f);
      }
    canopy = (x, z) => {
      const i = ((x - x0) / cc) | 0,
        j = ((z - z0) / cc) | 0;
      return i < 0 || j < 0 || i >= cw || j >= ch ? -1e9 : A[j * cw + i];
    };
  }
  const sees = (E, x, y, z) => {
    const dx = E.e[0] - x,
      dy = E.e[1] - y,
      dz = E.e[2] - z,
      Lh = Math.hypot(dx, dy, dz);
    let o2 = 0;
    for (let d = 3; d < Math.min(Lh - 5, 400); d += d < 60 ? 2.5 : 8) {
      const t = d / Lh,
        px = x + dx * t,
        py = y + dy * t,
        pz = z + dz * t;
      if (occ(px, pz) > py + 1) return 0;
      if (canopy && d > 10) {
        const dep = canopy(px, pz) - py;
        if (dep > 0) o2 += Math.min(1, dep / 8) * (d < 60 ? 0.15 : 0.4);
      }
    }
    return 0.25 + 0.75 * Math.exp(-o2);
  };
  const sunlit = (x, y, z) => {
    for (let d = 3; d < 300; d *= 1.3) if (occ(x + L[0] * d, z + L[2] * d) > y + L[1] * d) return 0;
    return 1;
  };
  for (let j = 0; j < vh; j++)
    for (let i = 0; i < vw; i++) {
      const k = Math.min(nz - 1, j * vs) * nx + Math.min(nx - 1, i * vs),
        v = j * vw + i,
        x = S.X(k),
        z = S.Z(k),
        y = Math.max(H[k], B1[k]) + 2;
      const [wx, wz] = S.toW(bx[k], bz[k]),
        nl = Math.hypot(wx, 1, wz),
        ndl = (-wx * L[0] + L[1] - wz * L[2]) / nl;
      LIT[v] = ndl > 0.03 ? sunlit(x - (wx / nl) * 2, y + 1, z - (wz / nl) * 2) : 0;
      for (const E of cams) {
        const [sx, sy, d] = project(E, x, y, z);
        if (d < 1) continue;
        const ax = Math.abs(sx),
          ay = Math.abs(sy),
          mg = 12 / (d * E.t);
        if (ax > 1.05 + mg * 0.6 || ay > 1.05 + mg) continue;
        const f = (d * E.t) / 540;
        if (f < FP[v]) FP[v] = f;
        let w =
          (1 - 0.45 * ss(0.7, 1.1, Math.max(ax, ay))) * clamp(0.25 / f, 0.5, 1.3) * (E.shot === cams[0].shot ? 1 : 0.6);
        if (w > IMP[v]) {
          w *= sees(E, x, y, z);
          if (w > IMP[v]) IMP[v] = w;
        }
      }
    }
  const IMPb = blur(IMP, vw, vh, 1);
  const imp = A32(),
    foot = A32(),
    lit = A32();
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        v = Math.round(j / vs) * vw + Math.round(i / vs);
      imp[k] = cams.length ? Math.max(IMP[v], IMPb[v]) : 0.6;
      foot[k] = cams.length ? FP[v] : 0.2;
      lit[k] = LIT[v];
    }
  let seenN = 0,
    rockN = 0;
  for (let k = 0; k < N; k += 4)
    if (S.rock[k]) {
      rockN++;
      if (imp[k] > 0.3) seenN++;
    }
  if (cams.length && seenN < rockN * 0.15)
    for (let k = 0; k < N; k++) {
      imp[k] = Math.max(imp[k], 0.45);
      if (foot[k] > 1e8) foot[k] = 0.3;
    }
  Object.assign(S, { imp, foot, lit, sunlit, occ });
}
