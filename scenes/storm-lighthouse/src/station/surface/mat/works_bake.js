const NT = new Float32Array(32768);
{
  let s = 12345;
  for (let i = 0; i < 32768; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    NT[i] = ((s >>> 8) & 65535) / 65535;
  }
}
function vn(x, y, z) {
  const fi = Math.floor(x),
    fj = Math.floor(y),
    fk = Math.floor(z);
  let u = x - fi,
    v = y - fj,
    w = z - fk;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const i0 = fi & 31,
    i1 = (i0 + 1) & 31,
    J = (fj & 31) << 5,
    j1 = ((fj + 1) & 31) << 5,
    K = (fk & 31) << 10,
    k1 = ((fk + 1) & 31) << 10;
  const a = NT[K + J + i0],
    c = NT[K + j1 + i0],
    e = NT[k1 + J + i0],
    g = NT[k1 + j1 + i0];
  const p = a + (NT[K + J + i1] - a) * u,
    q = c + (NT[K + j1 + i1] - c) * u,
    r = e + (NT[k1 + J + i1] - e) * u,
    s = g + (NT[k1 + j1 + i1] - g) * u;
  const lo = p + (q - p) * v;
  return lo + (r + (s - r) * v - lo) * w;
}
const hsh = (x, y, z) => NT[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & 32767];
const cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const SOLID = 1,
  STONE = 2,
  IRON = 4,
  OPEN = 8,
  CU = 16,
  WOOD = 32,
  NEAR = 64,
  SKIN = 128;
const KL = new Uint8Array(32);
KL[1] = KL[2] = KL[3] = SOLID | STONE;
KL[4] = KL[5] = IRON;
KL[6] = CU;
KL[7] = WOOD;
KL[8] = SOLID;
KL[9] = 0;
KL[11] = KL[13] = OPEN;
KL[12] = 255;

export function bakeWorks(world, o = {}) {
  const t0 = performance.now();
  const sea = o.sea || 0,
    wind = o.wind || [1, 0],
    wl = Math.hypot(wind[0], wind[1]) || 1,
    wx = wind[0] / wl,
    wz = wind[1] / wl;
  const lamp = o.lamp || [0, -1e5, 0];
  const items = [],
    rocks = [];
  let lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9],
    lensR = 0,
    seeded = 0,
    stoneW = 0,
    trisAll = 0;
  const plain = [];
  for (const m of world.meshes) {
    const g = m.geo;
    if (!g || !g.ni || !g.nv) continue;
    const f = g.f,
      b = g.b,
      M = m.inst,
      cnt = M ? M.length / 16 : 1;
    const st = Math.max(1, Math.floor(g.nv / 1500));
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9,
      nb = 0,
      nr = 0,
      nst = 0,
      nk = 0,
      bits = 0;
    const seen = new Uint8Array(256);
    let nm = 0;
    for (let v = 0; v < g.nv; v += st) {
      const mt = b[v * 32 + 24] & 31,
        k = KL[mt];
      if (mt === 0) {
        nr++;
        continue;
      }
      if (!k) continue;
      const x = f[v * 8],
        y = f[v * 8 + 1],
        z = f[v * 8 + 2];
      if (k === 255) {
        let X = x,
          Y = y,
          Z = z;
        if (M) {
          X = M[0] * x + M[1] * y + M[2] * z + M[3];
          Y = M[4] * x + M[5] * y + M[6] * z + M[7];
          Z = M[8] * x + M[9] * y + M[10] * z + M[11];
        }
        const dd = Math.hypot(X - lamp[0], Y - lamp[1], Z - lamp[2]);
        if (dd < 15 && dd > lensR) lensR = dd;
        continue;
      }
      nb++;
      bits |= k;
      if (mt === 3) nm++;
      if (mt <= 2) {
        nst++;
        const s = b[v * 32 + 25];
        if (!seen[s]) {
          seen[s] = 1;
          nk++;
        }
      }
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    if (M && M[15] !== 0) continue;
    if (!nb) {
      if (nr && !M) rocks.push(g);
      continue;
    }
    const cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2,
      cz = (z0 + z1) / 2,
      ex = (x1 - x0) / 2,
      ey = (y1 - y0) / 2,
      ez = (z1 - z0) / 2;
    let sc = 1;
    if (M) {
      sc = Math.max(Math.hypot(M[0], M[4], M[8]), Math.hypot(M[1], M[5], M[9])) || 1;
      const r = Math.max(ex, ey, ez) * sc;
      for (let q = 0; q < M.length; q += 16) {
        const X = M[q] * cx + M[q + 1] * cy + M[q + 2] * cz + M[q + 3],
          Y = M[q + 4] * cx + M[q + 5] * cy + M[q + 6] * cz + M[q + 7],
          Z = M[q + 8] * cx + M[q + 9] * cy + M[q + 10] * cz + M[q + 11];
        if (X - r < lo[0]) lo[0] = X - r;
        if (X + r > hi[0]) hi[0] = X + r;
        if (Y - r < lo[1]) lo[1] = Y - r;
        if (Y + r > hi[1]) hi[1] = Y + r;
        if (Z - r < lo[2]) lo[2] = Z - r;
        if (Z + r > hi[2]) hi[2] = Z + r;
      }
    } else if (Math.abs(cx) < 500 && Math.abs(cz) < 500) {
      lo = [Math.min(lo[0], x0), Math.min(lo[1], y0), Math.min(lo[2], z0)];
      hi = [Math.max(hi[0], x1), Math.max(hi[1], y1), Math.max(hi[2], z1)];
    }
    const size = 2 * Math.max(ex, ey, ez) * sc,
      small = !!M && cnt > 3 && size < 7;
    if (nst) {
      const w = (ex * ey + ey * ez + ex * ez + 0.01) * sc * sc * cnt * (nst / nb);
      stoneW += w;
      if ((small && M[12] >= 0) || nk > 5 || (M && cnt > 1 && M[12] >= 0)) seeded += w;
      else if (size > 6 && nm < nst && plain.length < 8) {
        for (let s0 = 0; s0 < 256; s0++)
          if (seen[s0]) {
            let e = s0 / 255;
            if (M && M[12] >= 0) {
              e = M[12] + (e - 0.502) * 0.618 + 1;
              e -= Math.floor(e);
            }
            const oy = M ? M[7] : 0;
            plain.push([Math.round(e * 255), y0 + oy - 0.5, y1 + oy + 0.5, w]);
          }
      }
    }
    if (!small) trisAll += (g.ni / 3) * cnt;
    items.push({ g, M, cnt, sc, small, size, bits, c: [cx, cy, cz], e: [ex, ey, ez] });
  }
  if (lo[0] > hi[0]) {
    lo = [-4, sea, -4];
    hi = [4, sea + 8, 4];
  }
  const pad = 3;
  lo = [Math.max(lo[0], -400) - pad, Math.max(lo[1], sea - 2) - 1, Math.max(lo[2], -400) - pad];
  hi = [Math.min(hi[0], 400) + pad, Math.min(hi[1], sea + 160) + 2, Math.min(hi[2], 400) + pad];
  const sx = hi[0] - lo[0],
    sy = hi[1] - lo[1],
    sz = hi[2] - lo[2];
  const cx = Math.max(0.6, Math.cbrt((sx * sy * sz) / 1.25 / (o.cells || 1.2e6)));
  const cy = cx * 1.25;
  const NX = Math.ceil(sx / cx) + 2,
    NY = Math.ceil(sy / cy) + 2,
    NZ = Math.ceil(sz / cx) + 2,
    S = NX * NZ,
    ix = 1 / cx,
    iy = 1 / cy;
  const [LX, LY, LZ] = lo;
  const G = new Uint8Array(S * NY);
  const put = (x, y, z, k) => {
    const i = ((x - LX) * ix) | 0,
      j = ((y - LY) * iy) | 0,
      l = ((z - LZ) * ix) | 0;
    if (y < LY || i < 1 || l < 1 || j < 1 || i >= NX - 1 || l >= NZ - 1 || j >= NY - 1) return;
    G[j * S + l * NX + i] |= k;
  };
  const lim = cx * 1.1;
  const tri = (ax, ay, az, ux, uy, uz, vx, vy, vz, k) => {
    const L = Math.max(Math.abs(ux), Math.abs(uy), Math.abs(uz), Math.abs(vx), Math.abs(vy), Math.abs(vz));
    if (k & STONE && L > lim) {
      const gx = uy * vz - uz * vy,
        gy = uz * vx - ux * vz,
        gz = ux * vy - uy * vx,
        hl = gx * gx + gz * gz;
      if (hl > gy * gy) {
        const c2 = (gx * gx - gz * gz) / hl,
          s2 = (2 * gx * gz) / hl;
        bx += (c2 * c2 - s2 * s2) * hl;
        bz += 2 * c2 * s2 * hl;
      }
    }
    if (L <= lim) {
      put(ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3, k);
      return;
    }
    const nu = Math.min(400, 1 + ((Math.sqrt(ux * ux + uy * uy + uz * uz) / (cx * 0.8)) | 0));
    const lw = Math.max(
      Math.sqrt(vx * vx + vy * vy + vz * vz),
      Math.sqrt((vx - ux) ** 2 + (vy - uy) ** 2 + (vz - uz) ** 2),
    );
    const nv = Math.min(400, 1 + ((lw / (cx * 0.8)) | 0));
    const nu2 = Math.max(nu, Math.min(nv, 1 + Math.min(nu * 4, 200)));
    for (let i = 0; i < nu2; i++) {
      const p = (i + 0.5) / nu2,
        bx = ax + ux * p,
        by = ay + uy * p,
        bz = az + uz * p,
        n2 = 1 + ((nv * (1 - p)) | 0),
        kq = (1 - p) / n2;
      if (by < LY - 1 - Math.abs(vy)) continue;
      for (let j = 0; j < n2; j++) {
        const q = (j + 0.5) * kq;
        const X = bx + vx * q,
          Y = by + vy * q,
          Z = bz + vz * q;
        if (Y >= LY) put(X, Y, Z, k);
      }
    }
  };
  const thin = Math.max(1, Math.ceil(trisAll / 150000));
  const T3 = new Float64Array(9);
  let bx = 0,
    bz = 0;
  for (const it of items) {
    const { g, M } = it,
      f = g.f,
      b = g.b,
      I = g.idx;
    const [mx, my, mz] = it.c;
    if (it.small) {
      const main = it.bits & SOLID ? (it.bits & STONE ? SOLID | STONE : SOLID) : it.bits;
      const n = main & SOLID ? 3 : 1,
        E = it.e.map((e) => e * 0.7);
      const [hx, hy, hz] = E;
      for (let q = 0; q < M.length; q += 16) {
        const a0 = M[q],
          a1 = M[q + 1],
          a2 = M[q + 2],
          b0 = M[q + 4],
          b1 = M[q + 5],
          b2 = M[q + 6],
          c0 = M[q + 8],
          c1 = M[q + 9],
          c2 = M[q + 10];
        const X = a0 * mx + a1 * my + a2 * mz + M[q + 3],
          Y = b0 * mx + b1 * my + b2 * mz + M[q + 7],
          Z = c0 * mx + c1 * my + c2 * mz + M[q + 11];
        put(X, Y, Z, main);
        if (n > 1)
          for (let s = -1; s <= 1; s += 2) {
            put(X + a0 * hx * s, Y + b0 * hx * s, Z + c0 * hx * s, main);
            put(X + a1 * hy * s, Y + b1 * hy * s, Z + c1 * hy * s, main);
            put(X + a2 * hz * s, Y + b2 * hz * s, Z + c2 * hz * s, main);
          }
      }
      continue;
    }
    const l2 = lim / it.sc,
      big = g.ni / 3 > 20000,
      step = big ? thin * 3 : 3;
    const ident =
      !M || (it.cnt === 1 && M[0] === 1 && M[5] === 1 && M[10] === 1 && M[3] === 0 && M[7] === 0 && M[11] === 0);
    for (let t = 0; t < g.ni; t += step) {
      if (step > 3) {
        const end = Math.min(g.ni, t + step);
        for (let u = t + 3; u < end; u += 3) {
          const a = I[u] * 8,
            d = I[u + 2] * 8,
            dx = f[d] - f[a],
            dz = f[d + 2] - f[a + 2],
            dy = f[d + 1] - f[a + 1];
          if (dx * dx + dy * dy + dz * dz > l2 * l2 * 2) one(u);
        }
      }
      one(t);
    }
    function one(t) {
      const k = KL[b[I[t] * 32 + 24] & 31];
      if (!k || k === 255) return;
      const a = I[t] * 8,
        c = I[t + 1] * 8,
        d = I[t + 2] * 8;
      if (ident) {
        const x = f[a],
          y = f[a + 1],
          z = f[a + 2];
        if (y < LY && f[c + 1] < LY && f[d + 1] < LY) return;
        tri(x, y, z, f[c] - x, f[c + 1] - y, f[c + 2] - z, f[d] - x, f[d + 1] - y, f[d + 2] - z, k);
        return;
      }
      for (let q = 0; q < M.length; q += 16) {
        for (let j = 0; j < 3; j++) {
          const w = I[t + j] * 8,
            x = f[w],
            y = f[w + 1],
            z = f[w + 2];
          T3[j * 3] = M[q] * x + M[q + 1] * y + M[q + 2] * z + M[q + 3];
          T3[j * 3 + 1] = M[q + 4] * x + M[q + 5] * y + M[q + 6] * z + M[q + 7];
          T3[j * 3 + 2] = M[q + 8] * x + M[q + 9] * y + M[q + 10] * z + M[q + 11];
        }
        tri(
          T3[0],
          T3[1],
          T3[2],
          T3[3] - T3[0],
          T3[4] - T3[1],
          T3[5] - T3[2],
          T3[6] - T3[0],
          T3[7] - T3[1],
          T3[8] - T3[2],
          k,
        );
      }
    }
  }
  const gnd = new Float32Array(S).fill(sea - 1);
  if (o.ground) {
    for (let k = 0; k < NZ; k += 2)
      for (let i = 0; i < NX; i += 2) {
        const h = Math.max(sea - 1, o.ground(LX + (i + 1) * cx, LZ + (k + 1) * cx)),
          q = k * NX + i;
        gnd[q] = h;
        if (i + 1 < NX) gnd[q + 1] = h;
        if (k + 1 < NZ) {
          gnd[q + NX] = h;
          if (i + 1 < NX) gnd[q + NX + 1] = h;
        }
      }
  } else
    for (const g of rocks) {
      const st = Math.max(1, Math.floor(g.nv / 40000));
      for (let v = 0; v < g.nv; v += st) {
        const i = ((g.f[v * 8] - LX) * ix) | 0,
          k = ((g.f[v * 8 + 2] - LZ) * ix) | 0;
        if (i >= 0 && k >= 0 && i < NX && k < NZ) gnd[k * NX + i] = Math.max(gnd[k * NX + i], g.f[v * 8 + 1]);
      }
    }
  const t1 = performance.now();
  const top = new Int16Array(S),
    stones = [],
    open = [];
  for (let j = 1; j < NY - 1; j++) {
    const B = j * S,
      y = LY + j * cy;
    for (let q = 0; q < S; q++) {
      const v = G[B + q];
      if (!v) continue;
      if (v & OPEN) open.push(B + q);
      if (v & SOLID) {
        if (y < gnd[q] - 1.5) G[B + q] &= ~(SOLID | STONE);
        else {
          top[q] = j;
          if (v & STONE) stones.push(B + q);
        }
      }
    }
  }
  for (const r of open) {
    const i = r % NX;
    for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) if (i + x >= 0 && i + x < NX) G[r + z * NX + x] |= NEAR;
  }
  const N4 = [-1, 1, -NX, NX],
    N8 = [-1, 1, -NX, NX, -NX - 1, -NX + 1, NX - 1, NX + 1],
    DX = [-1, 1, 0, 0],
    DZ = [0, 0, -1, 1];
  const OUT = new Uint8Array(S * NY);
  const isOut = (r, q, j, i, k) => {
    if (top[q] < j) return true;
    if (OUT[r]) return OUT[r] === 1;
    for (let n = 0; n < 4; n++) {
      const lim3 = n === 0 ? i : n === 1 ? NX - 1 - i : n === 2 ? k : NZ - 1 - k,
        st = N4[n];
      let t = 1;
      while (t <= lim3 && !(G[r + st * t] & SOLID)) t++;
      if (t > lim3) {
        OUT[r] = 1;
        return true;
      }
    }
    OUT[r] = 2;
    return false;
  };
  const rad = Math.max(1, Math.round(4 * ix)),
    tmpI = new Int16Array(S),
    head = new Int16Array(S);
  for (let k = 0; k < NZ; k++)
    for (let i = 0; i < NX; i++) {
      const v = top[k * NX + i];
      if (v && LY + v * cy > sea + 18)
        for (let a = Math.max(0, i - rad), e = Math.min(NX - 1, i + rad); a <= e; a++)
          if (v > tmpI[k * NX + a]) tmpI[k * NX + a] = v;
    }
  for (let k = 0; k < NZ; k++)
    for (let i = 0; i < NX; i++) {
      const v = tmpI[k * NX + i];
      if (v)
        for (let a = Math.max(0, k - rad), e = Math.min(NZ - 1, k + rad); a <= e; a++)
          if (v > head[a * NX + i]) head[a * NX + i] = v;
    }
  const F = new Float32Array(S * NY * 4),
    L = new Float32Array(S * NY);
  const D = new Uint8Array(S * NY);
  const list = [];
  const near = (r, bit, up) => {
    for (let u = 0; u <= up; u++) {
      const b = r + u * S;
      if (b >= S * NY) break;
      if (G[b] & bit) return true;
      for (let n = 0; n < 8; n++) if (G[b + N8[n]] & bit) return true;
    }
    return false;
  };
  const near2 = (r, i, k, bit, up) => {
    for (let u = 0; u <= up; u++) {
      const b = r + u * S;
      if (b >= S * (NY - 1)) break;
      for (let c = -2; c <= 2; c++) {
        if (k + c < 0 || k + c >= NZ) continue;
        for (let a = -2; a <= 2; a++) {
          if (i + a < 0 || i + a >= NX) continue;
          if (G[b + c * NX + a] & bit) return true;
        }
      }
    }
    return false;
  };
  let jmax = 0;
  for (let q = 0; q < S; q++) if (top[q] > jmax) jmax = top[q];
  const stats = { lips: 0, sills: 0, rust: 0 };
  const noLens = (x, y, z) => (x - lamp[0]) ** 2 + (y - lamp[1]) ** 2 + (z - lamp[2]) ** 2 > (lensR + 3) ** 2;
  for (let n0 = stones.length - 1; n0 >= 0; n0--)
    for (let side = 0; side < 4; side++) {
      const r = stones[n0] + N4[side];
      if (G[r] & (SOLID | SKIN)) continue;
      const q = r % S,
        j = (r - q) / S,
        i = q % NX,
        k = (q - i) / NX,
        y = LY + (j + 0.5) * cy;
      if (i < 2 || k < 2 || i >= NX - 2 || k >= NZ - 2 || j >= NY - 3 || y < gnd[q] - 0.5 || !isOut(r, q, j, i, k))
        continue;
      {
        let nx = 0,
          nz = 0,
          wall = 0,
          dirIn = -1;
        for (let n = 0; n < 4; n++)
          if (G[r + N4[n]] & STONE) {
            wall++;
            nx -= DX[n];
            nz -= DZ[n];
            dirIn = n;
          }
        if (!wall) continue;
        G[r] |= SKIN;
        list.push(r);
        const x = LX + (i + 0.5) * cx,
          z = LZ + (k + 0.5) * cx;
        const nl = Math.sqrt(nx * nx + nz * nz) || 1,
          expo = cl(0.5 - (0.6 * (nx * wx + nz * wz)) / nl);
        const A = r + S;
        let g = 0,
          ru = 0,
          li = 0,
          len = 0,
          drop = 255,
          cont = false;
        for (let n = -1; n < 8; n++) {
          const s = n < 0 ? A : A + N8[n];
          if (!(G[s] & SKIN)) continue;
          cont = true;
          const w = n < 0 ? 1 : G[s - S] & SOLID || G[A] & SOLID ? 0.8 : n < 4 ? 0.12 : 0.0;
          g = Math.max(g, F[s * 4] * w);
          ru = Math.max(ru, F[s * 4 + 1] * w);
          li = Math.max(li, F[s * 4 + 2] * w);
          if (L[s] * w > len) len = L[s];
          if (D[s] < drop) drop = D[s];
        }
        if (cont) {
          const dec = Math.exp(-cy / Math.max(1.5, len));
          g *= dec;
          ru *= Math.exp(-cy / Math.max(2, len * 0.9));
          li *= Math.exp(-cy / 1.8);
          drop = Math.min(254, drop + 1);
        }
        const zone = cl((vn(x / 9, y / 14, z / 9) * 0.65 + vn(x / 4 + 11, y / 6, z / 4 + 5) * 0.35 - 0.5) * 2.4 + 0.5);
        const hd = LY + head[q] * cy,
          crown = ss(20, 32, hd - sea) * (1 - ss(4, 10, hd - y));
        const pick = hsh(i, j >> 1, k),
          pick2 = hsh(k + 7, i, j >> 2);
        const wallR = r + N4[dirIn];
        let src = 0;
        const gone = !(G[wallR + S] & SOLID) && !(G[wallR + 2 * S] & SOLID);
        if (!cont && !gone && !(G[A] & SOLID)) {
          for (let u = 1; u <= 3 && !cont && j + u < NY - 1; u++)
            for (let a = -1; a <= 1; a++)
              for (let z2 = -1; z2 <= 1; z2++) {
                const s = r + u * S + a + z2 * NX;
                if (!(G[s] & SKIN)) continue;
                cont = true;
                g = Math.max(g, F[s * 4] * 0.85);
                ru = Math.max(ru, F[s * 4 + 1] * 0.85);
                len = Math.max(len, L[s]);
                if (D[s] + u < drop) drop = D[s] + u;
              }
        }
        const isLip = !cont && !(G[A + N4[dirIn]] & SOLID);
        const overhang = !cont && G[A] & SOLID;
        if (isLip || overhang || (!cont && !(G[wallR + 2 * S] & SOLID))) {
          let cat = 0;
          for (
            let s2 = 1;
            s2 < Math.min(10, 8 * ix) &&
            i + DX[dirIn] * s2 > 0 &&
            i + DX[dirIn] * s2 < NX &&
            k + DZ[dirIn] * s2 > 0 &&
            k + DZ[dirIn] * s2 < NZ;
            s2++
          ) {
            const w3 = r + N4[dirIn] * s2;
            if ((G[w3] | G[w3 + S] | G[w3 - S]) & SOLID) cat = s2 * cx;
            else break;
          }
          src = 0.55 + 0.45 * cl(cat / 5);
          drop = 0;
        } else if (cont && !(G[wallR + 2 * S] & SOLID) && drop * cy > 5) {
          if (!(G[A] & SKIN) && G[A + N4[dirIn]] & SKIN) {
            let steep = 0;
            for (let u = 3; u < 7 && j + u < NY; u++)
              if (G[wallR + N4[dirIn] + u * S] & SOLID && G[wallR + u * S] & SKIN) steep++;
            if (steep >= 3) {
              src = 0.4;
              drop = 0;
            }
          }
        }
        if (src) {
          stats.lips++;
          const on = ss(0.5, 0.85, zone + 0.3 * (pick - 0.5) + 0.1 * crown);
          const L0 = (1.5 + 7 * on * (0.3 + 0.7 * pick2)) * (0.6 + 0.6 * src) * (1 + 0.3 * crown);
          g = Math.max(g, src * (0.4 + 0.7 * on) * (0.7 + 0.5 * pick));
          len = Math.max(len, L0 + 2);
          if (near2(r, i, k, IRON, 4) || near2(wallR, i, k, IRON, 4)) {
            const iz = vn(x / 6 + 3, y / 8 + 17, z / 6 + 9);
            if (iz > 0.6 && pick > 0.4) {
              ru = Math.max(ru, ss(0.6, 0.72, iz) * (0.5 + 0.4 * pick));
              stats.rust++;
              len = Math.max(len, 4 + 4 * pick2);
            }
          } else if (vn(x / 5 + 20, y / 5, z / 5 + 3) > 0.66) li = Math.max(li, 0.9);
        }
        if (noLens(x, y, z)) {
          const up = G[A] | G[A + N4[dirIn]] | G[A + N4[dirIn] * 2],
            here = G[r] | G[wallR] | G[wallR + N4[dirIn]];
          if (up & NEAR && !(here & NEAR)) {
            stats.sills++;
            g = Math.max(g, 0.85);
            len = Math.max(len * 0.6, 3 + 3.5 * vn(x / 3, y / 3, z / 3));
            drop = 0;
            if (vn(x / 7, 21.3, z / 7) > (near2(A + N4[dirIn], i, k, IRON, 3) ? 0.55 : 0.7)) {
              ru = Math.max(ru, 0.8);
              stats.rust++;
            }
          } else if (
            here & IRON &&
            !src &&
            near(r, IRON, 0) &&
            vn(x / 5 + 3, y / 5 + 17, z / 5 + 9) > 0.7 &&
            pick > 0.5
          ) {
            ru = Math.max(ru, 0.7);
            len = Math.max(len, 3.5);
          }
        }
        if (pick2 > 0.985 && pick < 0.3 && y > sea + 8 && drop * cy > 2) li = Math.max(li, 0.9);
        F[r * 4] = g;
        F[r * 4 + 1] = ru;
        F[r * 4 + 2] = li;
        F[r * 4 + 3] = expo;
        L[r] = len;
        D[r] = Math.min(drop, 254);
      }
    }
  const R2 = new Uint8Array(S * NY);
  for (let n = list.length - 1; n >= 0; n--) {
    const r = list[n],
      q = r % S,
      j = (r / S) | 0,
      i = q % NX,
      k = (q / NX) | 0;
    const x = LX + (i + 0.5) * cx,
      y = LY + (j + 0.5) * cy,
      z = LZ + (k + 0.5) * cx;
    let rise = 99 * ix;
    if (G[r - S] & SOLID || y - cy < gnd[q] || y < sea) rise = 0;
    else {
      let m = 255;
      if (G[r - S] & SKIN) m = R2[r - S];
      else for (let a = 0; a < 4; a++) if (G[r - S + N4[a]] & SKIN) m = Math.min(m, R2[r - S + N4[a]]);
      if (m < 255) rise = m + 1;
    }
    R2[r] = Math.min(254, rise);
    const expo = F[r * 4 + 3],
      rm = rise * cy,
      dm = D[r] * cy;
    const zone = cl(
      (vn(x / 8 + 4, y / 10 + 2, z / 8) * 0.6 + vn(x / 3.5, y / 5 + 13, z / 3.5 + 8) * 0.4 - 0.5) * 3 + 0.5,
    );
    const hd = LY + head[q] * cy,
      crown = ss(20, 32, hd - sea);
    const cr = 11 + 8 * zone;
    let d = (1 - ss(cr * 0.35, cr, hd - y)) * crown;
    d = Math.max(d, (1 - ss(0, 1 + 2.5 * zone, dm)) * 0.5 * zone);
    const low = 1 - ss(5, 18, y - sea);
    d = Math.max(d, (1 - ss(0.5, 2 + 3 * zone + 2 * expo, rm)) * (0.2 + 0.4 * low));
    F[r * 4 + 3] = cl(d);
  }
  const t2 = performance.now();
  const out = new Uint8Array(S * NY * 4);
  const done = new Uint8Array(S * NY);
  const W8 = (v) => (v >= 1 ? 255 : (v * 255) | 0);
  const acc = new Float32Array(4);
  for (let n = 0; n < list.length; n++) {
    const r = list[n];
    acc[0] = F[r * 4] * 0.6;
    acc[1] = F[r * 4 + 1] * 0.6;
    acc[2] = F[r * 4 + 2] * 0.6;
    acc[3] = F[r * 4 + 3] * 0.6;
    let w = 0.6;
    for (let a = 0; a < 4; a++) {
      const s = r + N4[a];
      if (G[s] & SKIN) {
        for (let c = 0; c < 4; c++) acc[c] += F[s * 4 + c] * 0.25;
        w += 0.25;
      }
    }
    for (let a = -S; a <= S; a += 2 * S)
      if (G[r + a] & SKIN) {
        for (let c = 0; c < 4; c++) acc[c] += F[r * 4 + a * 4 + c] * 0.2;
        w += 0.2;
      }
    for (let c = 0; c < 4; c++) out[r * 4 + c] = W8(acc[c] / w);
    done[r] = 1;
  }
  let front = list;
  for (let pass = 0; pass < 3; pass++) {
    const next = [];
    for (let n = 0; n < front.length; n++) {
      const r = front[n];
      for (let a = 0; a < 6; a++) {
        const s = r + (a < 4 ? N4[a] : a === 4 ? (pass === 0 ? S : 0) : pass === 0 ? -S : 0);
        if (s < S || s >= S * (NY - 1) || done[s]) continue;
        const i = s % NX;
        if (i === 0 || i === NX - 1) continue;
        done[s] = 1;
        for (let c = 0; c < 4; c++) out[s * 4 + c] = out[r * 4 + c];
        next.push(s);
      }
    }
    front = next;
  }
  let body = null;
  if (jmax * cy + LY > sea + 15) {
    let sx2 = 0,
      sz2 = 0,
      n = 0;
    const cut = jmax - 10 / cy;
    for (let q = 0; q < S; q++)
      if (top[q] > cut) {
        sx2 += q % NX;
        sz2 += (q / NX) | 0;
        n++;
      }
    if (n) {
      const ci = sx2 / n,
        ck = sz2 / n;
      const jb = Math.max(1, Math.round(jmax - 20 / cy));
      const rr = [];
      for (const r of list)
        if (((r / S) | 0) === jb) {
          const q = r % S,
            d = Math.hypot((q % NX) - ci, ((q / NX) | 0) - ck) * cx;
          if (d < 30) rr.push(d);
        }
      rr.sort((a, b) => a - b);
      if (rr.length > 12) {
        const med = rr[rr.length >> 1],
          spread = rr[Math.floor(rr.length * 0.85)] / med;
        let down = jb;
        for (let j = jb; j > 0; j -= 2) {
          let far2 = 0;
          for (let a = 0; a < 8; a++) {
            const d = (med * 1.9 + 3) * ix,
              ii = Math.round(ci + Math.cos(a * 0.785) * d),
              kk = Math.round(ck + Math.sin(a * 0.785) * d);
            if (ii < 0 || kk < 0 || ii >= NX || kk >= NZ) continue;
            if (LY + j * cy < gnd[kk * NX + ii] + 1 || top[kk * NX + ii] >= j) far2++;
          }
          if (far2 > 1) break;
          down = j;
        }
        if (med > 2 && spread < 1.5)
          body = { x: LX + (ci + 0.5) * cx, z: LZ + (ck + 0.5) * cx, r: med, y0: LY + down * cy };
      }
    }
  }
  return {
    out,
    bearing: Math.atan2(bz, bx) / 4,
    plain: plain.filter((p) => p[3] > stoneW * 0.08),
    lo,
    size: [NX * cx, NY * cy, NZ * cx],
    dim: [NX, NY, NZ],
    cell: cx,
    body,
    lensR,
    seeded: stoneW ? seeded / stoneW : 0,
    stats: {
      ...stats,
      skin: list.length,
      cell: +cx.toFixed(2),
      dim: [NX, NY, NZ],
      ms: [t1 - t0, t2 - t1, performance.now() - t2].map(Math.round),
    },
  };
}
