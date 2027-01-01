import { norm, cross, sub } from './util.js';
export function camera(eye, at, fov) {
  const f = norm(sub(at, eye)),
    r = norm(cross(f, [0, 1, 0])),
    u = cross(r, f);
  return { e: eye, f, r, u, t: Math.tan((fov * Math.PI) / 360) };
}
const N6 = [
  [0, 1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0, -1, 0],
];
const SQ = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);
export function voxelize(pieces, box, cs = 0.25) {
  const [x0, y0, z0, x1, y1, z1] = box;
  const nx = Math.ceil((x1 - x0) / cs),
    ny = Math.ceil((y1 - y0) / cs),
    nz = Math.ceil((z1 - z0) / cs),
    N = nx * ny * nz,
    sx = 1,
    sz = nx,
    sy = nx * nz;
  const map = new Int32Array(N).fill(-1);
  let cap = 1 << 16,
    n = 0;
  const F = 15;
  let A = new Float32Array(cap * F),
    cell = new Int32Array(cap),
    up = new Float32Array(cap),
    U = new Float32Array(cap * 3);
  const top = new Float32Array(nx * nz).fill(-1e9);
  const inv = 1 / cs;
  for (const P of pieces) {
    const p = P.pos,
      I = P.idx,
      nv = p.length / 3,
      b8 = (A, m) => (A && A.BYTES_PER_ELEMENT === 1 && A.length >= m * 4 ? A : null);
    const L = b8(P.lit, nv),
      C = b8(P.col, nv),
      uv = P.uv,
      at = uv && P.atlas?.w ? P.atlas : null;
    const BN = P.bent && P.bent.BYTES_PER_ELEMENT === 1 && P.bent.length >= nv * 4 ? P.bent : null;
    let acol = at && b8(at.col, at.w * at.h);
    const alit = at && b8(at.lit, at.w * at.h);
    if (acol && C) {
      let lo = 255,
        hi = 0;
      for (let i = 0; i < nv; i += Math.max(1, (nv / 500) | 0)) {
        const q = C[i * 4 + 1];
        if (q < lo) lo = q;
        if (q > hi) hi = q;
      }
      if (hi - lo > 12) acol = null;
    }
    for (let t = 0; t < I.length; t += 3) {
      const ia = I[t],
        a = ia * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ax = p[a],
        ay = p[a + 1],
        az = p[a + 2];
      if (ax < x0 || ay < y0 || az < z0 || ax >= x1 || ay >= y1 || az >= z1) continue;
      const ux = p[b] - ax,
        uy = p[b + 1] - ay,
        uz = p[b + 2] - az,
        vx = p[c] - ax,
        vy = p[c + 1] - ay,
        vz = p[c + 2] - az;
      let gx = uy * vz - uz * vy,
        gy = uz * vx - ux * vz,
        gz = ux * vy - uy * vx;
      const l = Math.sqrt(gx * gx + gy * gy + gz * gz);
      if (l < 1e-9) continue;
      gx /= l;
      gy /= l;
      gz /= l;
      let sky = L ? L[ia * 4] / 255 : 1,
        cr = 0.19,
        cg = 0.18,
        cb = 0.165;
      if (C) {
        cr = SQ[C[ia * 4]];
        cg = SQ[C[ia * 4 + 1]];
        cb = SQ[C[ia * 4 + 2]];
      }
      if (acol || alit) {
        const q =
          (Math.min(at.h - 1, Math.max(0, (uv[ia * 2 + 1] * at.h) | 0)) * at.w +
            Math.min(at.w - 1, Math.max(0, (uv[ia * 2] * at.w) | 0))) *
          4;
        if (acol) {
          cr = SQ[acol[q]];
          cg = SQ[acol[q + 1]];
          cb = SQ[acol[q + 2]];
        }
        if (alit) sky *= alit[q] / 255;
      }
      const bx = BN ? BN[ia * 4] / 127 : gx,
        by = BN ? BN[ia * 4 + 1] / 127 : gy,
        bz = BN ? BN[ia * 4 + 2] / 127 : gz;
      const e = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz));
      const m = e > cs ? Math.min(40, Math.ceil(e * inv * 1.2)) : 1,
        w = (l * 0.5) / (m * m);
      for (let i = 0; i < m; i++)
        for (let j = 0; j < m - i; j++)
          for (let h = 0; h < (i + j < m - 1 ? 2 : 1); h++) {
            const s = m === 1 ? 1 / 3 : (i + (h ? 2 / 3 : 1 / 3)) / m,
              r = m === 1 ? 1 / 3 : (j + (h ? 2 / 3 : 1 / 3)) / m;
            const x = ax + ux * s + vx * r,
              y = ay + uy * s + vy * r,
              z = az + uz * s + vz * r;
            const ci = ((x - x0) * inv) | 0,
              cj = ((y - y0) * inv) | 0,
              ck = ((z - z0) * inv) | 0;
            if (ci < 0 || cj < 0 || ck < 0 || ci >= nx || cj >= ny || ck >= nz || x < x0 || y < y0 || z < z0) continue;
            const k = ci + ck * sz + cj * sy;
            let v = map[k];
            if (v < 0) {
              if (n === cap) {
                cap *= 2;
                const A2 = new Float32Array(cap * F);
                A2.set(A);
                A = A2;
                const c2 = new Int32Array(cap);
                c2.set(cell);
                cell = c2;
                const u2 = new Float32Array(cap);
                u2.set(up);
                up = u2;
                const U2 = new Float32Array(cap * 3);
                U2.set(U);
                U = U2;
              }
              v = map[k] = n++;
              cell[v] = k;
            }
            const o = v * F;
            A[o] += (x - x0) * w;
            A[o + 1] += (y - y0) * w;
            A[o + 2] += (z - z0) * w;
            A[o + 3] += gx * w;
            A[o + 4] += gy * w;
            A[o + 5] += gz * w;
            A[o + 6] += w;
            A[o + 7] += sky * w;
            A[o + 8] += cr * w;
            A[o + 9] += cg * w;
            A[o + 10] += cb * w;
            A[o + 12] += bx * w;
            A[o + 13] += by * w;
            A[o + 14] += bz * w;
            if (gy > 0.6) {
              up[v] += w;
              U[v * 3] += (x - x0) * w;
              U[v * 3 + 1] += (y - y0) * w;
              U[v * 3 + 2] += (z - z0) * w;
            }
            if (y > top[ci + ck * sz]) top[ci + ck * sz] = y;
          }
    }
  }
  const pos = new Float32Array(n * 3),
    nrm = new Float32Array(n * 3),
    sky = new Float32Array(n),
    col = new Float32Array(n * 3),
    bent = new Float32Array(n * 3),
    area = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const o = v * F,
      w = A[o + 6],
      iw = 1 / w;
    pos[v * 3] = A[o] * iw + x0;
    pos[v * 3 + 1] = A[o + 1] * iw + y0;
    pos[v * 3 + 2] = A[o + 2] * iw + z0;
    const l = Math.sqrt(A[o + 3] * A[o + 3] + A[o + 4] * A[o + 4] + A[o + 5] * A[o + 5]) || 1;
    nrm[v * 3] = A[o + 3] / l;
    nrm[v * 3 + 1] = A[o + 4] / l;
    nrm[v * 3 + 2] = A[o + 5] / l;
    if (up[v] > 0) {
      const iu = 1 / up[v];
      U[v * 3] = U[v * 3] * iu + x0;
      U[v * 3 + 1] = U[v * 3 + 1] * iu + y0;
      U[v * 3 + 2] = U[v * 3 + 2] * iu + z0;
    }
    const bl = Math.sqrt(A[o + 12] * A[o + 12] + A[o + 13] * A[o + 13] + A[o + 14] * A[o + 14]) || 1;
    bent[v * 3] = A[o + 12] / bl;
    bent[v * 3 + 1] = A[o + 13] / bl;
    bent[v * 3 + 2] = A[o + 14] / bl;
    sky[v] = A[o + 7] * iw;
    area[v] = w;
    col[v * 3] = A[o + 8] * iw;
    col[v * 3 + 1] = A[o + 9] * iw;
    col[v * 3 + 2] = A[o + 10] * iw;
  }
  const at = (x, y, z) => {
    const i = Math.floor((x - x0) * inv),
      j = Math.floor((y - y0) * inv),
      k = Math.floor((z - z0) * inv);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : map[i + k * sz + j * sy];
  };
  const topAt = (x, z) => {
    const i = Math.floor((x - x0) * inv),
      k = Math.floor((z - z0) * inv);
    return i < 0 || k < 0 || i >= nx || k >= nz ? -1e9 : top[i + k * sz];
  };
  const ray = (x, y, z, dx, dy, dz, max, st = cs * 0.8) => {
    for (let d = 0; d <= max; d += st) if (at(x + dx * d, y + dy * d, z + dz * d) >= 0) return d;
    return -1;
  };
  const floor = (x, y, z, upR = 0.4, dnR = 0.6) => {
    for (let d = upR; d >= -dnR; d -= cs * 0.5) {
      const v = at(x, y + d, z);
      if (v >= 0) return v;
    }
    return -1;
  };
  const near = (x, y, z) => {
    let v = at(x, y, z);
    if (v >= 0) return v;
    for (let r = 1; r <= 3; r++)
      for (const d of N6) {
        v = at(x + d[0] * r * cs, y + d[1] * r * cs, z + d[2] * r * cs);
        if (v >= 0) return v;
      }
    return -1;
  };
  const open = (x, y, z, m = 0.02) => {
    const v = at(x, y, z);
    if (v >= 0)
      return (
        (x - pos[v * 3]) * nrm[v * 3] + (y - pos[v * 3 + 1]) * nrm[v * 3 + 1] + (z - pos[v * 3 + 2]) * nrm[v * 3 + 2] >
        m
      );
    if (y > topAt(x, z)) return true;
    for (const d of N6)
      for (let r = 1; r <= 4; r++) {
        const w = at(x + d[0] * r * cs, y + d[1] * r * cs, z + d[2] * r * cs);
        if (w < 0) continue;
        return (
          (x - pos[w * 3]) * nrm[w * 3] +
            (y - pos[w * 3 + 1]) * nrm[w * 3 + 1] +
            (z - pos[w * 3 + 2]) * nrm[w * 3 + 2] >
          0
        );
      }
    return false;
  };
  return {
    bent,
    near,
    open,
    n,
    cs,
    pos,
    nrm,
    U,
    sky,
    col,
    area,
    up,
    cell,
    map,
    nx,
    ny,
    nz,
    sx,
    sy,
    sz,
    x0,
    y0,
    z0,
    top,
    at,
    topAt,
    ray,
    floor,
  };
}
export function visibility(G, cams) {
  const W = 384,
    H = 216,
    seen = new Uint8Array(G.n);
  const { pos, n } = G,
    Zs = [];
  const proj = (c, x, y, z, o) => {
    x -= c.e[0];
    y -= c.e[1];
    z -= c.e[2];
    const d = x * c.f[0] + y * c.f[1] + z * c.f[2],
      k = H / 2 / c.t / d;
    o[0] = W / 2 + (x * c.r[0] + y * c.r[1] + z * c.r[2]) * k;
    o[1] = H / 2 - (x * c.u[0] + y * c.u[1] + z * c.u[2]) * k;
    o[2] = d;
    return o;
  };
  const o = [0, 0, 0];
  for (const c of cams) {
    const Z = new Float32Array(W * H).fill(1e9),
      k = H / 2 / c.t;
    Zs.push(Z);
    const D = new Float32Array(n),
      X = new Int16Array(n).fill(-999),
      Y = new Int16Array(n);
    for (let v = 0; v < n; v++) {
      proj(c, pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], o);
      const d = o[2];
      if (d < 1) continue;
      const px = Math.floor(o[0]),
        py = Math.floor(o[1]);
      if (px < -10 || py < -10 || px >= W + 10 || py >= H + 10) continue;
      X[v] = px;
      Y[v] = py;
      D[v] = d;
      const rad = Math.min(2, Math.floor(((G.cs * k) / d) * 0.45)),
        ry = G.nrm[v * 3 + 1] > 0.8 ? 0 : rad;
      for (let j = Math.max(0, py - ry); j <= Math.min(H - 1, py + ry); j++)
        for (let i = Math.max(0, px - rad); i <= Math.min(W - 1, px + rad); i++) if (d < Z[j * W + i]) Z[j * W + i] = d;
    }
    for (let v = 0; v < n; v++) {
      const px = X[v],
        py = Y[v];
      if (px < 0 || py < 0 || px >= W || py >= H) continue;
      if (D[v] < Z[py * W + px] + G.cs * 3) seen[v]++;
    }
  }
  const vis = (x, y, z, tol = 0.4, m = 0) => {
    let s = 0;
    for (let i = 0; i < cams.length; i++) {
      proj(cams[i], x, y, z, o);
      const px = Math.floor(o[0]),
        py = Math.floor(o[1]);
      if (o[2] < 1 || px < m * W || py < 0 || px >= W * (1 - m) || py >= H * (1 - m * 0.5)) continue;
      if (o[2] < Zs[i][py * W + px] + tol) s++;
    }
    return s;
  };
  const mid = cams[cams.length >> 1];
  const screen = (x, y, z, c = mid) => {
    proj(c, x, y, z, o);
    return [o[0] / W, o[1] / H];
  };
  return { seen, vis, screen };
}
export function sunlight(G, L) {
  const r = norm(cross(L, [0, 1, 0])),
    u = cross(r, L),
    cs = G.cs * 1.2,
    { pos, n } = G;
  const S = new Float32Array(n * 3);
  let a0 = 1e9,
    b0 = 1e9,
    a1 = -1e9,
    b1 = -1e9;
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3],
      y = pos[v * 3 + 1],
      z = pos[v * 3 + 2];
    const a = x * r[0] + y * r[1] + z * r[2],
      b = x * u[0] + y * u[1] + z * u[2];
    S[v * 3] = a;
    S[v * 3 + 1] = b;
    S[v * 3 + 2] = x * L[0] + y * L[1] + z * L[2];
    if (a < a0) a0 = a;
    if (a > a1) a1 = a;
    if (b < b0) b0 = b;
    if (b > b1) b1 = b;
  }
  const W = Math.ceil((a1 - a0) / cs) + 3,
    H = Math.ceil((b1 - b0) / cs) + 3,
    Z = new Float32Array(W * H).fill(-1e9);
  for (let v = 0; v < n; v++) {
    const k = (((S[v * 3 + 1] - b0) / cs) | 0) * W + (((S[v * 3] - a0) / cs) | 0) + W + 1;
    if (S[v * 3 + 2] > Z[k]) Z[k] = S[v * 3 + 2];
  }
  return (x, y, z) => {
    const i = (((x * r[0] + y * r[1] + z * r[2] - a0) / cs) | 0) + 1,
      j = (((x * u[0] + y * u[1] + z * u[2] - b0) / cs) | 0) + 1,
      d = x * L[0] + y * L[1] + z * L[2];
    let s = 0;
    for (let q = 0; q < 5; q++) {
      const a = i + [0, 1, -1, 0, 0][q],
        b = j + [0, 0, 0, 1, -1][q];
      if (a < 0 || b < 0 || a >= W || b >= H || d > Z[b * W + a] - 0.3) s++;
    }
    return s / 5;
  };
}
const DIRS = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
export function sites(G, vis, sunAt, o = {}) {
  const { pos, nrm, cs, n } = G,
    out = [];
  for (let v = 0; v < n; v++) {
    if (G.area[v] < cs * cs * 0.25) continue;
    const x = pos[v * 3],
      y = pos[v * 3 + 1],
      z = pos[v * 3 + 2],
      nx = nrm[v * 3],
      ny = nrm[v * 3 + 1],
      nz = nrm[v * 3 + 2];
    if (ny < -0.15) continue;
    const flat = G.up[v] / G.area[v],
      isT = flat > 0.4 && ny > 0.4;
    let sn = vis.seen[v];
    if (!sn && !isT) continue;
    if (o.skip && o.skip(x, y, z, isT)) continue;
    if (isT) sn = Math.max(sn, vis.vis(x, y + 0.5, z));
    if (!sn) continue;
    let c1 = 0,
      w1 = 0,
      c2 = 0,
      w2 = 0,
      mx = 0,
      my = 0,
      mz = 0;
    const k = G.cell[v],
      ci = k % G.nx,
      ck = ((k / G.nx) | 0) % G.nz,
      cj = (k / G.sy) | 0;
    const R = isT ? 2 : 3;
    for (let j = -R; j <= R; j++) {
      const jj = cj + j;
      if (jj < 0 || jj >= G.ny) continue;
      for (let q = -R; q <= R; q++) {
        const qq = ck + q;
        if (qq < 0 || qq >= G.nz) continue;
        const row = jj * G.sy + qq * G.sz;
        for (let i = -R; i <= R; i++) {
          const ii = ci + i;
          if (ii < 0 || ii >= G.nx) continue;
          const w = G.map[row + ii];
          if (w < 0 || w === v) continue;
          const dx = pos[w * 3] - x,
            dy = pos[w * 3 + 1] - y,
            dz = pos[w * 3 + 2] - z,
            d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < 1e-6) continue;
          const h = (dx * nx + dy * ny + dz * nz) / d2;
          if (d2 < 0.2) {
            c1 += h;
            w1++;
          } else if (d2 < 0.7) {
            c2 += h;
            w2++;
          }
          mx += nrm[w * 3];
          my += nrm[w * 3 + 1];
          mz += nrm[w * 3 + 2];
        }
      }
    }
    if (w2 < 4) continue;
    const conc = (w1 ? c1 / w1 : 0) * 0.5 + (c2 / w2) * 0.5,
      concW = c2 / w2;
    const ml = Math.hypot(mx, my, mz) || 1;
    mx /= ml;
    my /= ml;
    mz /= ml;
    const S = { v, x, y, z, n: [nx, ny, nz], m: [mx, my, mz], conc, concW, flat, sky: G.sky[v], seen: sn };
    if (isT) {
      S.x = G.U[v * 3];
      S.y = G.U[v * 3 + 1];
      S.z = G.U[v * 3 + 2];
      let wall = 0,
        drop = 0,
        room = 0,
        ox = 0,
        oz = 0,
        wx = 0,
        wz = 0,
        near = 9,
        enc = 0,
        hi = 0;
      for (const [dx, dz] of DIRS) {
        const hw = G.ray(x, y + 0.6, z, dx, 0, dz, 2.0, cs);
        let fl = 0;
        for (let d = 0.25; d <= 1.5; d += 0.25) {
          if (hw >= 0 && d >= hw) break;
          const f = G.floor(x + dx * d, y, z + dz * d, 0.2, 0.35);
          if (f < 0) break;
          fl = d;
        }
        room += fl;
        if (hw >= 0) {
          wall++;
          wx += dx;
          wz += dz;
          if (hw < near) near = hw;
          const t = G.topAt(x + dx * (hw + 0.5), z + dz * (hw + 0.5));
          if (t - y > hi) hi = t - y;
          if (t - y > 1.5) enc++;
        } else {
          const t = G.topAt(x + dx * (fl + 0.9), z + dz * (fl + 0.9));
          if (t < y - 1.2 || (t > y + 1 && G.floor(x + dx * (fl + 0.9), y, z + dz * (fl + 0.9), 0.3, 1.2) < 0)) {
            drop++;
            ox += dx;
            oz += dz;
          }
        }
      }
      S.kind = 'tread';
      S.wall = wall;
      S.drop = drop;
      S.room = room / 8;
      S.near = near;
      S.enc = enc;
      S.hi = hi;
      let l = Math.hypot(ox - wx, oz - wz);
      S.out = l > 0.1 ? [(ox - wx) / l, (oz - wz) / l] : [0, 0];
      S.over = G.ray(x, y + 0.5, z, 0, 1, 0, 4, cs);
    } else {
      if (conc < 0.12) continue;
      S.kind = 'joint';
      const l = Math.hypot(mx, mz) || 1;
      S.out = [mx / l, mz / l];
      S.over = G.ray(x + S.out[0] * 0.5, y + 0.3, z + S.out[1] * 0.5, 0, 1, 0, 3, cs);
    }
    S.sun = sunAt(x + S.out[0] * 0.3, y + 0.4, z + S.out[1] * 0.3);
    out.push(S);
  }
  return out;
}
export function heightField(pieces, box, cs = 0.1, keep = null) {
  const x0 = box[0],
    z0 = box[2],
    nx = Math.ceil((box[3] - x0) / cs),
    nz = Math.ceil((box[5] - z0) / cs),
    inv = 1 / cs;
  const H = new Float32Array(nx * nz).fill(-1e9);
  for (const P of pieces) {
    const p = P.pos,
      I = P.idx;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3,
        ax = p[a],
        ay = p[a + 1],
        az = p[a + 2];
      const ux = p[b] - ax,
        uz = p[b + 2] - az,
        vx = p[c] - ax,
        vz = p[c + 2] - az,
        det = ux * vz - uz * vx;
      if (det > -1e-10 && det < 1e-10) continue;
      const uy = p[b + 1] - ay,
        vy = p[c + 1] - ay;
      const fx = (ax - x0) * inv - 0.5,
        fz = (az - z0) * inv - 0.5;
      let i0 = Math.ceil(fx + Math.min(0, ux, vx) * inv),
        i1 = Math.floor(fx + Math.max(0, ux, vx) * inv);
      let j0 = Math.ceil(fz + Math.min(0, uz, vz) * inv),
        j1 = Math.floor(fz + Math.max(0, uz, vz) * inv);
      if (keep && !keep(ax, ay, az)) continue;
      if (i0 > i1 || j0 > j1) {
        const i = Math.round(fx + ((ux + vx) * inv) / 3),
          j = Math.round(fz + ((uz + vz) * inv) / 3);
        if (i >= 0 && j >= 0 && i < nx && j < nz) {
          const y = ay + (uy + vy) / 3,
            k = j * nx + i;
          if (y > H[k]) H[k] = y;
        }
        continue;
      }
      if (i0 < 0) i0 = 0;
      if (j0 < 0) j0 = 0;
      if (i1 >= nx) i1 = nx - 1;
      if (j1 >= nz) j1 = nz - 1;
      const id = 1 / det;
      for (let j = j0; j <= j1; j++) {
        const dz = (j - fz) * cs;
        for (let i = i0; i <= i1; i++) {
          const dx = (i - fx) * cs,
            s = (dx * vz - dz * vx) * id,
            r = (ux * dz - uz * dx) * id;
          if (s < -0.01 || r < -0.01 || s + r > 1.01) continue;
          const y = ay + uy * s + vy * r,
            k = j * nx + i;
          if (y > H[k]) H[k] = y;
        }
      }
    }
  }
  const raw = (x, z) => {
    const i = Math.floor((x - x0) * inv),
      j = Math.floor((z - z0) * inv);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1e9 : H[j * nx + i];
  };
  const at = (x, z) => {
    const fx = (x - x0) * inv - 0.5,
      fz = (z - z0) * inv - 0.5,
      i = Math.floor(fx),
      j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return raw(x, z);
    const k = j * nx + i,
      a = H[k],
      b = H[k + 1],
      c = H[k + nx],
      d = H[k + nx + 1],
      u = fx - i,
      v = fz - j;
    const lo = Math.min(a, b, c, d),
      hi = Math.max(a, b, c, d);
    if (hi - lo > cs * 3) return u < 0.5 ? (v < 0.5 ? a : c) : v < 0.5 ? b : d;
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  };
  const grad = (x, z, r = 0.3) => {
    const y = at(x, z),
      g = (dx, dz) => {
        let a = at(x + dx, z + dz),
          b = at(x - dx, z - dz);
        if (Math.abs(a - y) > r * 1.5) a = y;
        if (Math.abs(b - y) > r * 1.5) b = y;
        return (a - b) / (2 * r);
      };
    return [g(r, 0), g(0, r)];
  };
  return { H, x0, z0, nx, nz, cs, raw, at, grad };
}
