const C = 0.04,
  TILE = 16,
  TS = C * TILE;

const G = 256;
class Field {
  constructor() {
    this.tiles = new Array(G * G).fill(null);
    this.lo = [1e9, 1e9];
    this.hi = [-1e9, -1e9];
  }
  want(x, z, y, r) {
    for (let j = Math.floor((z - r) / TS); j <= Math.floor((z + r) / TS); j++)
      for (let i = Math.floor((x - r) / TS); i <= Math.floor((x + r) / TS); i++) {
        const a = i + G / 2,
          b = j + G / 2;
        if (a < 0 || b < 0 || a >= G || b >= G) continue;
        const k = b * G + a;
        let t = this.tiles[k];
        if (!t)
          this.tiles[k] = t = {
            h: new Float32Array(TILE * TILE).fill(-9),
            b: new Uint8Array(TILE * TILE),
            y0: y,
            y1: y,
          };
        t.y0 = Math.min(t.y0, y);
        t.y1 = Math.max(t.y1, y);
      }
    this.lo[0] = Math.min(this.lo[0], x - r);
    this.lo[1] = Math.min(this.lo[1], z - r);
    this.hi[0] = Math.max(this.hi[0], x + r);
    this.hi[1] = Math.max(this.hi[1], z + r);
  }
  cell(i, j) {
    const a = (i >> 4) + G / 2,
      b = (j >> 4) + G / 2;
    if (a < 0 || b < 0 || a >= G || b >= G) return null;
    this.o = (j & 15) * TILE + (i & 15);
    return this.tiles[b * G + a];
  }
  at(x, z) {
    return this.cell(Math.floor(x / C), Math.floor(z / C));
  }
  h(x, z) {
    const t = this.at(x, z);
    return t ? t.h[this.o] : -9;
  }
  b(x, z) {
    const t = this.at(x, z);
    return t ? t.b[this.o] : 0;
  }
}

function eachTri(p, F, pad, fn) {
  const g = p.geometry,
    P = g.position,
    I = g.index,
    M = p.instances,
    n = M ? M.length / 16 : 1,
    T = new Float64Array(9);
  for (let k = 0; k < n; k++) {
    const o = k * 16;
    for (let t = 0; t < I.length; t += 3) {
      for (let i = 0; i < 3; i++) {
        const a = I[t + i] * 3,
          x = P[a],
          y = P[a + 1],
          z = P[a + 2];
        if (M) {
          T[i * 3] = M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3];
          T[i * 3 + 1] = M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7];
          T[i * 3 + 2] = M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11];
        } else {
          T[i * 3] = x;
          T[i * 3 + 1] = y;
          T[i * 3 + 2] = z;
        }
      }
      if (T[1] > 1.2 && T[4] > 1.2 && T[7] > 1.2) continue;
      const x0 = Math.min(T[0], T[3], T[6]),
        x1 = Math.max(T[0], T[3], T[6]),
        z0 = Math.min(T[2], T[5], T[8]),
        z1 = Math.max(T[2], T[5], T[8]);
      if (x1 < F.lo[0] || x0 > F.hi[0] || z1 < F.lo[1] || z0 > F.hi[1]) continue;
      if (x1 - x0 < TS && z1 - z0 < TS && !F.at(x0, z0) && !F.at(x1, z1) && !F.at(x0, z1) && !F.at(x1, z0)) continue;
      fn(T, x0, x1, z0, z1, I[t]);
    }
  }
}

function raster(F, T, x0, x1, z0, z1, put) {
  const ax = T[0],
    az = T[2],
    bx = T[3] - ax,
    bz = T[5] - az,
    cx = T[6] - ax,
    cz = T[8] - az,
    det = bx * cz - cx * bz;
  if (Math.abs(det) < 1e-10) return false;
  const i0 = Math.floor(x0 / C),
    i1 = Math.floor(x1 / C),
    j0 = Math.floor(z0 / C),
    j1 = Math.floor(z1 / C);
  if ((i1 - i0) * (j1 - j0) > 40000) return false;
  let any = false;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const t = F.cell(i, j);
      if (!t) continue;
      const px = (i + 0.5) * C - ax,
        pz = (j + 0.5) * C - az,
        u = (px * cz - cx * pz) / det,
        v = (bx * pz - px * bz) / det;
      if (u < -0.02 || v < -0.02 || u + v > 1.02) continue;
      any = true;
      put(t, F.o, T[1] + (T[4] - T[1]) * u + (T[7] - T[1]) * v);
    }
  return any;
}

const SOFT = /^(leaf|glass|water|blade|bladecut)$/;
const radius = (it) => it.len * 0.3;

export function fit(items, ground, added, isNew) {
  const F = new Field(),
    stats = { moved: 0, dropped: 0, seated: 0, maxDy: 0 };
  for (const it of items) F.want(it.x, it.z, it.g0, 0.5);
  const ok = (p) =>
    p && p.geometry?.position && p.geometry.index && !p.far && !SOFT.test(p.mat || '') && !p.meta?.soilA;
  const put = (t, o, y) => {
    if (y > t.h[o] && y < t.y1 + 0.06 && y > t.y0 - 0.08) t.h[o] = y;
  };
  const fresh = [];
  for (const p of ground) {
    if (!ok(p)) continue;
    if (p.mat === 'pave' && !p.instances) {
      eachTri(p, F, 0, (T, x0, x1, z0, z1) => raster(F, T, x0, x1, z0, z1, put));
      continue;
    }
    if (isNew(p)) fresh.push(p);
  }
  for (const p of added) if (ok(p) && !ground.includes(p)) fresh.push(p);
  for (const p of fresh) {
    const low = p.mat === 'soil' || p.mat === 'rock' || p.mat === 'pave',
      lim = low ? 0.04 : 0.012;
    const mark = (t, o, y) => {
      if (y > t.y0 + lim && y < t.y1 + 0.6) t.b[o] = 1;
    };
    eachTri(p, F, 0, (T, x0, x1, z0, z1) => {
      const y0 = Math.min(T[1], T[4], T[7]);
      if (y0 > 1.1) return;
      raster(F, T, x0, x1, z0, z1, mark);
      const ext = Math.max(x1 - x0, z1 - z0),
        n = Math.min(40, Math.ceil(ext / (C * 0.7)));
      for (let e = 0; e < 3; e++) {
        const a = e * 3,
          b = ((e + 1) % 3) * 3;
        for (let s = 0; s <= n; s++) {
          const f = n ? s / n : 0,
            t = F.at(T[a] + (T[b] - T[a]) * f, T[a + 2] + (T[b + 2] - T[a + 2]) * f);
          if (t) mark(t, F.o, T[a + 1] + (T[b + 1] - T[a + 1]) * f);
        }
      }
    });
  }
  const H = (x, z) => {
    let h = F.h(x, z);
    if (h > -8) return h;
    for (const [a, b] of [
      [C, 0],
      [-C, 0],
      [0, C],
      [0, -C],
    ])
      h = Math.max(h, F.h(x + a, z + b));
    return h;
  };
  const blocked = (x, z, r) => {
    if (F.b(x, z)) return true;
    for (let k = 0; k < 8; k++) {
      const a = k * 0.7854;
      if (F.b(x + Math.cos(a) * r, z + Math.sin(a) * r)) return true;
    }
    return false;
  };
  const out = [];
  for (const it of items) {
    const r = Math.max(0.03, radius(it));
    if (fresh.length && blocked(it.x, it.z, r)) {
      let best = null;
      search: for (let d = 0.06; d <= 0.42; d += 0.06)
        for (let k = 0; k < 12; k++) {
          const a = (k / 12 + it.seed) * 6.2832,
            x = it.x + Math.cos(a) * d,
            z = it.z + Math.sin(a) * d;
          if (blocked(x, z, r * 1.15)) continue;
          if (it.hard) {
            const h = H(x, z);
            if (h < -8 || Math.abs(h - it.g0) > 0.04) continue;
          } else if (d > 0.13) continue;
          best = [x, z];
          break search;
        }
      if (!best) {
        stats.dropped++;
        continue;
      }
      it.x = best[0];
      it.z = best[1];
      it.y = it.g0 + (it.hard ? 0.003 : 0);
      it.solved = false;
      stats.moved++;
    }
    if (it.hard) {
      const h0 = H(it.x, it.z);
      if (h0 > -8 && Math.abs(h0 - it.g0) < 0.05) {
        const e = Math.max(0.04, r * 0.8);
        let sx = 0,
          sz = 0,
          sxx = 0,
          szz = 0,
          m = h0,
          n = 1;
        const pts = [[0, 0, h0]];
        for (let k = 0; k < 8; k++) {
          const a = k * 0.7854,
            dx = Math.cos(a) * e,
            dz = Math.sin(a) * e,
            h = H(it.x + dx, it.z + dz);
          if (h < -8 || Math.abs(h - h0) > 0.03) continue;
          pts.push([dx, dz, h]);
          sx += dx * (h - h0);
          sz += dz * (h - h0);
          sxx += dx * dx;
          szz += dz * dz;
          m += h;
          n++;
        }
        m /= n;
        const ax = sxx > 1e-4 ? Math.max(-0.3, Math.min(0.3, sx / sxx)) : 0,
          az = szz > 1e-4 ? Math.max(-0.3, Math.min(0.3, sz / szz)) : 0;
        let up = 0;
        for (const [dx, dz, h] of pts) up = Math.max(up, h - (m + ax * dx + az * dz));
        const g = m + up * 0.6,
          dy = g - it.g0;
        it.y += dy;
        it.g0 = g;
        if (!it.solved) {
          it.ax = ax;
          it.az = az;
        }
        stats.seated++;
        stats.maxDy = Math.max(stats.maxDy, Math.abs(dy));
      }
    }
    out.push(it);
  }
  return { items: out, stats, H, blocked: (x, z) => fresh.length > 0 && F.b(x, z) === 1 };
}

export function clearSites(items, sites) {
  const keep = [];
  for (const s of sites || []) {
    if (!s.center || s.hero === false || s.hidden || s.off) continue;
    if (s.kind === 'perch') {
      keep.push([s.center[0], s.center[2], 0.7]);
      continue;
    }
    const p = s.to && s.to[1] < 0.3 ? s.to : s.center;
    keep.push([p[0], p[2], Math.max(0.75, (s.clear || 0.5) + 0.25)], [s.center[0], s.center[2], 0.65]);
  }
  return keep.length ? items.filter((it) => !keep.some((k) => Math.hypot(it.x - k[0], it.z - k[1]) < k[2])) : items;
}
