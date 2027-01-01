import { SURF, SID, LEVELS } from './pages.js';
import { quiet } from './guard.js';
import { ROCK_GEN } from './rock-gen.js';
import { createLand } from './land.js';
import { hookRock, ROCK_O, ROCK_S, ROCK_BIAS } from './hooks.js';

const VX = 1,
  N = ROCK_S / VX,
  BLK = 8,
  NB = N / BLK,
  MASK = 256;

const half = (h) => {
  const e = (h >> 10) & 31,
    m = h & 1023,
    s = h & 0x8000 ? -1 : 1;
  return e === 0 ? s * m * 5.96e-8 : s * (1 + m / 1024) * 2 ** (e - 15);
};

function axes(nx, ny, nz) {
  const x = Math.abs(nx) ** 12,
    y = 12 * Math.abs(ny) ** 12,
    z = Math.abs(nz) ** 12,
    t = (x + y + z) * 0.12;
  return (y > t ? 1 : 0) | (x > t ? 2 : 0) | (z > t ? 4 : 0);
}

function occupancy() {
  const map = new Map(),
    cells = [];
  const mask = new Float32Array(MASK * MASK),
    top = new Float32Array(MASK * MASK).fill(-1e9);
  const add = (x, y, z, nx, ny, nz, bits, wgt = 1) => {
    const i = Math.floor(x / VX),
      j = Math.floor(y / VX),
      k = Math.floor(z / VX);
    if (i < 0 || j < 0 || k < 0 || i >= N || j >= N || k >= N) return;
    const key = (i * N + k) * N + j;
    let c = map.get(key);
    if (!c) {
      c = {
        i,
        j,
        k,
        x: 0,
        y: 0,
        z: 0,
        nx: 0,
        ny: 0,
        nz: 0,
        w: 0,
        bits: 0,
        lo: [1e9, 1e9, 1e9],
        hi: [-1e9, -1e9, -1e9],
      };
      map.set(key, c);
      cells.push(c);
    }
    c.x += x * wgt;
    c.y += y * wgt;
    c.z += z * wgt;
    c.nx += nx * wgt;
    c.ny += ny * wgt;
    c.nz += nz * wgt;
    c.w += wgt;
    c.bits |= bits;
    if (x < c.lo[0]) c.lo[0] = x;
    if (x > c.hi[0]) c.hi[0] = x;
    if (y < c.lo[1]) c.lo[1] = y;
    if (y > c.hi[1]) c.hi[1] = y;
    if (z < c.lo[2]) c.lo[2] = z;
    if (z > c.hi[2]) c.hi[2] = z;
  };
  return { cells, mask, top, add };
}

export function attachRock(api, E) {
  const K = E.shadeCache;
  if (!K) return;
  const land = createLand(E.g);
  api.land = land;
  api.own.push(land);
  const surf = K.surface.bind(K),
    g = E.g;
  let hooked = 0;
  K.surface = (...a) => {
    const own = Object.prototype.hasOwnProperty.call(g, 'compute'),
      comp = g.compute;
    g.compute = (label, code, o) => {
      if (!/^perf\/cacheShade/.test(label)) return comp.call(g, label, code, o);
      let c2;
      try {
        c2 = hookRock(code);
      } catch (e) {
        api.note(e);
        return comp.call(g, label, code, o);
      }
      if (!api.fits(c2)) return comp.call(g, label, code, o);
      hooked++;
      return quiet(g, () => comp.call(g, label, c2, o)).catch((e) => {
        api.note(e);
        return comp.call(g, label, code, o);
      });
    };
    try {
      return surf(...a);
    } finally {
      if (own) g.compute = comp;
      else delete g.compute;
    }
  };
  const P = api.P,
    S = SURF[SID.rockY];
  const maskB = api.sb(new Float32Array(MASK * MASK));
  P.addGen('rock', ROCK_GEN, { r_mask: maskB });
  let occ = null,
    V3 = null,
    blocks = null,
    nv = 0;
  api.crag = (geo, idx, O, SC, nb) => {
    try {
      const t0 = performance.now();
      occ = occupancy();
      const F = new Float32Array(geo.buffer, geo.byteOffset, geo.length),
        U = new Uint32Array(geo.buffer, geo.byteOffset, geo.length);
      const e = U.length - 4,
        packed =
          e > 0 &&
          U[e] === 0 &&
          U[e + 2] === 1 &&
          U[e + 3] === 1 &&
          (U[e + 1] + ((U[e + 1] + 1) >> 1) + 1) * 4 === U.length;
      const attr = (i) => (packed ? U[U[e + 1] * 4 + i * 2 + 1] : U[i * 4 + 9]);
      const ox = O[0] - ROCK_O[0],
        oy = O[1] - ROCK_O[1],
        oz = O[2] - ROCK_O[2];
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t] * 4,
          b = idx[t + 1] * 4,
          c = idx[t + 2] * 4;
        const ax = F[a] + ox,
          ay = F[a + 1] + oy,
          az = F[a + 2] + oz;
        const ux = F[b] + ox - ax,
          uy = F[b + 1] + oy - ay,
          uz = F[b + 2] + oz - az,
          vx = F[c] + ox - ax,
          vy = F[c + 1] + oy - ay,
          vz = F[c + 2] + oz - az;
        let nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz);
        if (l < 1e-7) continue;
        nx /= l;
        ny /= l;
        nz /= l;
        const q = U[a + 3],
          ex = ((q << 16) >> 16) / 32767,
          ez = (q >> 16) / 32767;
        let sx = ex,
          sy = 1 - Math.abs(ex) - Math.abs(ez),
          sz = ez;
        if (sy < 0) {
          const m = -sy;
          sx += sx >= 0 ? -m : m;
          sz += sz >= 0 ? -m : m;
        }
        if (nx * sx + ny * sy + nz * sz < 0) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
        const sl = Math.hypot(sx, sy, sz) || 1;
        const bits = axes(nx, ny, nz) | axes(sx / sl, sy / sl, sz / sl);
        let rub = half(attr(idx[t]) >>> 16);
        if (rub > 3) rub -= 4;
        const len = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)),
          n = Math.min(12, Math.max(1, Math.ceil(len / 0.45)));
        for (let i = 0; i <= n; i++)
          for (let j = 0; j <= n - i; j++) {
            const s1 = i / n,
              s2 = j / n,
              x = ax + ux * s1 + vx * s2,
              y = ay + uy * s1 + vy * s2,
              z = az + uz * s1 + vz * s2;
            occ.add(x, y, z, nx, ny, nz, bits, l / ((n + 1) * (n + 1)));
            const mi = Math.floor((x / ROCK_S) * MASK),
              mj = Math.floor((z / ROCK_S) * MASK);
            if (mi >= 0 && mj >= 0 && mi < MASK && mj < MASK && ny > 0.3) {
              const m = mj * MASK + mi;
              if (y > occ.top[m]) {
                occ.top[m] = y;
                occ.mask[m] = rub > 0.27 ? 1 : 0;
              }
            }
          }
      }
      if (SC?.M)
        for (let i = nb; i < SC.n; i++) {
          const o = i * 16,
            M = SC.M,
            r = Math.max(
              Math.hypot(M[o], M[o + 1], M[o + 2]),
              Math.hypot(M[o + 4], M[o + 5], M[o + 6]),
              Math.hypot(M[o + 8], M[o + 9], M[o + 10]),
            );
          if (r < 0.5) continue;
          const x = M[o + 12] - ROCK_O[0],
            y = M[o + 13] - ROCK_O[1],
            z = M[o + 14] - ROCK_O[2],
            e = Math.min(r, 3) * 0.7;
          for (const [dx, dy, dz] of [
            [0, 1, 0],
            [1, 0, 0],
            [-1, 0, 0],
            [0, 0, 1],
            [0, 0, -1],
          ])
            occ.add(x + dx * e, y + dy * e, z + dz * e, dx, dy, dz, axes(dx, dy, dz), r * 0.3);
        }
      api.cragMs = Math.round(performance.now() - t0);
    } catch (e) {
      occ = null;
      api.note(e);
    }
  };
  const build = () => {
    const W = E.W,
      L = W._?.gL,
      own = !!occ;
    if (!occ) occ = occupancy();
    const bed =
      L || (W.perchBed && { cx: W.perchBed.center[0], cz: W.perchBed.center[1], size: W.perchBed.size, at: () => 1 });
    const covered = new Uint8Array(N * N);
    for (const c of occ.cells) covered[c.k * N + c.i] = 1;
    for (let j = 0; j < N * 2; j++)
      for (let i = 0; i < N * 2; i++) {
        const x = (i + 0.5) * 0.5,
          z = (j + 0.5) * 0.5,
          wx = x + ROCK_O[0],
          wz = z + ROCK_O[2];
        const inBed =
          bed && Math.abs(wx - bed.cx) < bed.size / 2 && Math.abs(wz - bed.cz) < bed.size / 2 && bed.at(wx, wz) > -0.02;
        if (!inBed && (own || covered[(j >> 1) * N + (i >> 1)])) continue;
        const h = W.ground(wx, wz),
          gx = W.ground(wx + 0.5, wz) - W.ground(wx - 0.5, wz),
          gz = W.ground(wx, wz + 0.5) - W.ground(wx, wz - 0.5),
          l = Math.hypot(gx, 1, gz);
        occ.add(
          x,
          h - ROCK_O[1],
          z,
          -gx / l,
          1 / l,
          -gz / l,
          inBed ? 1 : axes(-gx / l, 1 / l, -gz / l) | (7 * (1 / l < 0.8)),
          0.5,
        );
        if (inBed) occ.mask[j * MASK + i] = 1;
      }
    const M0 = occ.mask,
      M1 = new Float32Array(M0.length);
    for (let j = 1; j < MASK - 1; j++)
      for (let i = 1; i < MASK - 1; i++) {
        let s = 0;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += M0[(j + b) * MASK + i + a];
        M1[j * MASK + i] = s / 9;
      }
    E.device.queue.writeBuffer(maskB, 0, M1);
    const C = occ.cells.sort(
      (a, b) => ((a.k / BLK) | 0) * NB + ((a.i / BLK) | 0) - (((b.k / BLK) | 0) * NB + ((b.i / BLK) | 0)) || a.j - b.j,
    );
    nv = C.length;
    V3 = new Float32Array(nv * 14);
    blocks = [];
    let B = null;
    C.forEach((c, n) => {
      const x = c.x / c.w,
        y = c.y / c.w,
        z = c.z / c.w,
        l = Math.hypot(c.nx, c.ny, c.nz) || 1;
      V3.set(
        [x, y, z, c.nx / l, c.ny / l, c.nz / l, l / c.w, c.bits, c.lo[0], c.lo[1], c.lo[2], c.hi[0], c.hi[1], c.hi[2]],
        n * 14,
      );
      const id = ((c.k / BLK) | 0) * NB + ((c.i / BLK) | 0);
      if (!B || B.id !== id) blocks.push((B = { id, a: n, b: n, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
      B.b = n + 1;
      for (let k = 0; k < 3; k++) {
        B.lo[k] = Math.min(B.lo[k], c.lo[k]);
        B.hi[k] = Math.max(B.hi[k], c.hi[k]);
      }
    });
    for (const B of blocks) {
      B.c = [0, 1, 2].map((k) => (B.lo[k] + B.hi[k]) / 2 + ROCK_O[k]);
      B.r = Math.hypot(B.hi[0] - B.lo[0], B.hi[1] - B.lo[1], B.hi[2] - B.lo[2]) / 2 + 0.5;
    }
    occ = null;
    list = new Float32Array(nv * 4);
    api.rockCells = nv;
  };
  let list = null;
  const GW = 96,
    GH = 54,
    zb = new Float32Array(GW * GH);
  api.sources.push((w) => {
    if (!hooked || !E.W?.ground) return;
    const V = api.V,
      bias = P.bias - P.cfg.bias + (P.cfg.bias > 0.25 ? P.cfg.bias : -0.1) + ROCK_BIAS,
      end = P.end,
      maxFp = S.texel * 2 ** end;
    const f0 = api.look(ROCK_O[0] + 64, 80, ROCK_O[2] + 64, 95);
    if (f0 < 0 || f0 * 2 ** bias > maxFp) return;
    if (!V3) build();
    zb.fill(1e9);
    let cnt = 0;
    const ex = V.e[0] - ROCK_O[0],
      ey = V.e[1] - ROCK_O[1],
      ez = V.e[2] - ROCK_O[2];
    for (const B of blocks) {
      const f = api.look(B.c[0], B.c[1], B.c[2], B.r);
      if (f < 0 || f * 2 ** bias > maxFp) continue;
      for (let n = B.a; n < B.b; n++) {
        const o = n * 14,
          dx = V3[o] - ex,
          dy = V3[o + 1] - ey,
          dz = V3[o + 2] - ez;
        const zc = dx * V.f[0] + dy * V.f[1] + dz * V.f[2];
        if (zc < 0.3) continue;
        const sx = (dx * V.r[0] + dy * V.r[1] + dz * V.r[2]) / (zc * V.tx),
          sy = (dx * V.u[0] + dy * V.u[1] + dz * V.u[2]) / (zc * V.ty);
        const rx = 0.8 / (zc * V.tx),
          ry = 0.8 / (zc * V.ty);
        if (Math.abs(sx) > 1.1 + rx || Math.abs(sy) > 1.1 + ry) continue;
        const el = Math.sqrt(dx * dx + dy * dy + dz * dz),
          face = -(V3[o + 3] * dx + V3[o + 4] * dy + V3[o + 5] * dz) / el;
        const gx = (sx * 0.5 + 0.5) * GW,
          gy = (sy * 0.5 + 0.5) * GH;
        if (face > 0.05) {
          const hx = Math.min(8, rx * GW * 0.3),
            hy = Math.min(8, ry * GH * 0.3);
          const x0 = Math.max(0, Math.floor(gx - hx)),
            x1 = Math.min(GW - 1, Math.floor(gx + hx)),
            y0 = Math.max(0, Math.floor(gy - hy)),
            y1 = Math.min(GH - 1, Math.floor(gy + hy));
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (zc < zb[y * GW + x]) zb[y * GW + x] = zc;
        }
        const q = cnt++ * 4;
        list[q] = n;
        list[q + 1] = el;
        list[q + 2] = zc;
        list[q + 3] = face;
      }
    }
    for (let q = 0; q < cnt * 4; q += 4) {
      const o = list[q] * 14,
        el = list[q + 1],
        zc = list[q + 2],
        face = list[q + 3];
      const dx = V3[o] - ex,
        dy = V3[o + 1] - ey,
        dz = V3[o + 2] - ez;
      const gx = (((dx * V.r[0] + dy * V.r[1] + dz * V.r[2]) / (zc * V.tx)) * 0.5 + 0.5) * GW,
        gy = (((dx * V.u[0] + dy * V.u[1] + dz * V.u[2]) / (zc * V.ty)) * 0.5 + 0.5) * GH;
      const hx = Math.min(8, (0.4 / (zc * V.tx)) * GW * 0.5),
        hy = Math.min(8, (0.4 / (zc * V.ty)) * GH * 0.5);
      let far = 0;
      const sx0 = Math.max(0, Math.min(GW - 1, Math.floor(gx - hx))),
        sx1 = Math.max(0, Math.min(GW - 1, Math.floor(gx + hx))),
        sy0 = Math.max(0, Math.min(GH - 1, Math.floor(gy - hy))),
        sy1 = Math.max(0, Math.min(GH - 1, Math.floor(gy + hy)));
      for (let y = sy0; y <= sy1; y++) for (let x = sx0; x <= sx1; x++) if (zb[y * GW + x] > far) far = zb[y * GW + x];
      let drop = 0;
      const behind = zc - far;
      if (behind > 3) drop = behind > 6 ? 2 : 1;
      let lod = Math.max(0, Math.log2(Math.max(0.3, el - 0.3) * V.pa * 1024) + bias);
      if (lod >= end) continue;
      if (drop) lod = Math.min(lod + drop, Math.max(lod, LEVELS - 1.5));
      const bits = V3[o + 7],
        m = 0.08,
        wt = w * 0.8 - drop;
      const x0 = (V3[o + 8] - m) * 1024,
        x1 = (V3[o + 11] + m) * 1024,
        z0 = (V3[o + 10] - m) * 1024,
        z1 = (V3[o + 13] + m) * 1024;
      const y0 = 131071 - (V3[o + 12] + m) * 1024,
        y1 = 131071 - (V3[o + 9] - m) * 1024;
      if (bits & 1) P.request(SID.rockY, x0, z0, x1, z1, lod, wt);
      if (bits & 2) P.request(SID.rockX, z0, y0, z1, y1, lod, wt);
      if (bits & 4) P.request(SID.rockZ, x0, y0, x1, y1, lod, wt);
    }
  });
  api.rockChanged = (full) => {
    if (full) K.reset();
  };
}
