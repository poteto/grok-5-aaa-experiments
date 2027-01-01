//
//
//
import { TRI, qaxes } from './geom.js';

export const pcg = (v) => {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
};
export const cellKey = (l, x, y, z) => (((l << 27) | (x << 18) | (y << 9) | z) + 1) >>> 0;

//
export function makeLevels(regions, bounds) {
  const L = regions.slice(0, 7).map((r) => {
    const h = Array.isArray(r.half) ? r.half : [r.half, r.half, r.half];
    let cell = r.cell;
    cell = Math.max(cell, (Math.max(...h) * 2) / 500);
    const dim = h.map((v) => Math.max(2, Math.ceil((2 * v) / cell)));
    return { min: r.center.map((c, k) => Math.floor((c - h[k]) / cell) * cell), dim, cell };
  });
  const ext = bounds.max.map((v, k) => v - bounds.min[k]);
  const cell = Math.max(Math.max(...ext) / 110 + 1e-3, ...L.map((l) => l.cell * 1.5));
  L.sort((a, b) => a.cell - b.cell);
  L.push({ min: bounds.min.map((v) => v - 2 * cell), dim: ext.map((v) => Math.ceil(v / cell) + 4), cell });
  return L.slice(0, 8);
}

//
export function scatter(f, u, i, s, fn, clip) {
  const o = i * 16,
    k = u[o + 3] & 7,
    cx = f[o],
    cy = f[o + 1],
    cz = f[o + 2];
  if (k === TRI) {
    if (u[o + 14]) {
      const one = fn;
      fn = (x, y, z, nx, ny, nz) => {
        one(x, y, z, nx, ny, nz);
        one(x, y, z, -nx, -ny, -nz);
      };
    }
    const a = [f[o + 4], f[o + 5], f[o + 6]],
      b = [f[o + 8], f[o + 9], f[o + 10]];
    let n = cross3(a, b);
    const l = Math.hypot(...n);
    n = n.map((v) => v / l);
    const m = Math.min(64, Math.max(1, Math.ceil(Math.max(Math.hypot(...a), Math.hypot(...b)) / s)));
    for (let p = 0; p < m; p++)
      for (let q = 0; q < m - p; q++) {
        const w1 = (p + 0.33) / m,
          w2 = (q + 0.33) / m;
        fn(cx + a[0] * w1 + b[0] * w2, cy + a[1] * w1 + b[1] * w2, cz + a[2] * w1 + b[2] * w2, n[0], n[1], n[2]);
        if (p + q < m - 1) {
          const v1 = (p + 0.67) / m,
            v2 = (q + 0.67) / m;
          fn(cx + a[0] * v1 + b[0] * v2, cy + a[1] * v1 + b[1] * v2, cz + a[2] * v1 + b[2] * v2, n[0], n[1], n[2]);
        }
      }
    return;
  }
  const A = qaxes(f[o + 4], f[o + 5], f[o + 6], f[o + 7]),
    h = [f[o + 8], f[o + 9], f[o + 10]];
  const tx = f[o + 12],
    tz = k === 1 ? f[o + 13] : k === 0 ? 1 : tx;
  const put = (x, y, z, nx, ny, nz) =>
    fn(
      cx + A[0][0] * x + A[1][0] * y + A[2][0] * z,
      cy + A[0][1] * x + A[1][1] * y + A[2][1] * z,
      cz + A[0][2] * x + A[1][2] * y + A[2][2] * z,
      A[0][0] * nx + A[1][0] * ny + A[2][0] * nz,
      A[0][1] * nx + A[1][1] * ny + A[2][1] * nz,
      A[0][2] * nx + A[1][2] * ny + A[2][2] * nz,
    );
  const cnt = (len) => Math.min(256, Math.max(1, Math.ceil(len / s)));
  if (k === 2 || k === 3) {
    const na = Math.max(k === 2 ? 4 : 4, cnt(Math.PI * (h[0] + h[2]))),
      nb = cnt(k === 3 ? Math.PI * h[1] : 2 * h[1]);
    for (let j = 0; j < nb; j++)
      for (let q = 0; q < na; q++) {
        const an = ((q + 0.5) / na) * 6.2832,
          c = Math.cos(an),
          d = Math.sin(an);
        if (k === 3) {
          const y = -1 + (2 * (j + 0.5)) / nb,
            r = Math.sqrt(1 - y * y);
          let nx = (c * r) / h[0],
            ny = y / h[1],
            nz = (d * r) / h[2];
          const l = Math.hypot(nx, ny, nz);
          put(c * r * h[0], y * h[1], d * r * h[2], nx / l, ny / l, nz / l);
        } else {
          const t = (j + 0.5) / nb,
            sc = 1 + (tx - 1) * t,
            sl = (tx - 1) / (2 * h[1]);
          let nx = c / h[0],
            ny = -sl,
            nz = d / h[2];
          const l = Math.hypot(nx, ny, nz);
          put(c * h[0] * sc, (2 * t - 1) * h[1], d * h[2] * sc, nx / l, ny / l, nz / l);
        }
      }
    if (k === 2)
      for (const sg of [-1, 1]) {
        const sc = sg > 0 ? tx : 1,
          mx = cnt(2 * h[0] * sc),
          mz = cnt(2 * h[2] * sc);
        for (let p = 0; p < mx; p++)
          for (let q = 0; q < mz; q++) {
            const x = (2 * (p + 0.5)) / mx - 1,
              z = (2 * (q + 0.5)) / mz - 1;
            if (x * x + z * z < 1) put(x * h[0] * sc, sg * h[1], z * h[2] * sc, 0, sg, 0);
          }
      }
    return;
  }
  const P = [0, 0, 0],
    N = [0, 0, 0];
  for (let ax = 0; ax < 3; ax++) {
    const b = (ax + 1) % 3,
      c = (ax + 2) % 3,
      nb = cnt(2 * h[b]),
      nc = cnt(2 * h[c]);
    for (const sg of [-1, 1])
      for (let p = 0; p < nb; p++)
        for (let q = 0; q < nc; q++) {
          P[ax] = sg;
          P[b] = (2 * (p + 0.5)) / nb - 1;
          P[c] = (2 * (q + 0.5)) / nc - 1;
          N[0] = N[1] = N[2] = 0;
          N[ax] = sg;
          const t = P[1] * 0.5 + 0.5;
          if (ax !== 1) {
            const tp = ax === 0 ? tx : tz;
            N[1] = (-(tp - 1) * h[ax]) / (2 * h[1]);
            const l = Math.hypot(1, N[1]);
            N[ax] /= l;
            N[1] /= l;
          }
          put(P[0] * h[0] * (1 + (tx - 1) * t), P[1] * h[1], P[2] * h[2] * (1 + (tz - 1) * t), N[0], N[1], N[2]);
        }
  }
}
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function primBounds(f, u, i) {
  const o = i * 16;
  if ((u[o + 3] & 7) === TRI) {
    const r = Math.max(Math.hypot(f[o + 4], f[o + 5], f[o + 6]), Math.hypot(f[o + 8], f[o + 9], f[o + 10]));
    return {
      c: [f[o], f[o + 1], f[o + 2]],
      r,
      area: 0.5 * Math.hypot(...cross3([f[o + 4], f[o + 5], f[o + 6]], [f[o + 8], f[o + 9], f[o + 10]])),
    };
  }
  const x = f[o + 8],
    y = f[o + 9],
    z = f[o + 10];
  return { c: [f[o], f[o + 1], f[o + 2]], r: Math.hypot(x, y, z), area: 8 * (x * y + y * z + z * x) };
}

//
//
//
function placeCellsRef(G, levels, { maxEntries = 80000, probeSpec = [] } = {}) {
  const cells = new Map(),
    ckey = [],
    slot = [],
    ent = [],
    f = G.f,
    u = G.u;
  const B = Array.from({ length: G.n }, (_, i) => primBounds(f, u, i));
  //
  const ord = B.map((_, i) => i).sort((a, b) => B[b].area - B[a].area);
  let spare = 0;
  levels.forEach((L, l) => {
    const last = l === levels.length - 1;
    const budget = last
      ? maxEntries * 0.15 + spare * 0.5
      : (maxEntries * 0.85) / Math.max(1, levels.length - 1) + spare;
    const hi = L.min.map((v, k) => v + L.dim[k] * L.cell),
      ext0 = L.dim.map((v) => v * L.cell);
    const mine = ord.filter((i) => {
      const { c, r } = B[i];
      return !c.some((v, k) => v + r < L.min[k] || v - r > hi[k]);
    });
    const finer = levels.slice(0, l);
    {
      //
      let A = 0;
      for (const i of mine) {
        const { c, r, area } = B[i];
        const inside = c.every((v, k) => Math.abs(v - (L.min[k] + hi[k]) / 2) < ext0[k] / 2 + r);
        if (inside) A += area * Math.min(1, (ext0[0] * ext0[0] * 1.5) / (area + 1e-9));
      }
      const want = Math.sqrt((A * (finer.length && !last ? 0.6 : 0.8)) / budget);
      if (want > L.cell * 1.15) {
        L.cell = want;
        L.dim = ext0.map((v) => Math.max(2, Math.ceil(v / L.cell)));
      }
    }
    //
    for (let attempt = 0; ; attempt++) {
      const c0 = ckey.length,
        e0 = ent.length,
        s = L.cell * 0.5,
        eps = L.cell * 0.08,
        inv = 1 / L.cell;
      const tiny = new Map();
      for (const i of mine) {
        const { c, r, area } = B[i],
          small = area < s * s * 0.04;
        if (small && (u[i * 16 + 3] & 7) !== TRI) continue;
        if (attempt > 4 && ent.length - e0 > budget * 1.3) break;
        scatter(f, u, i, s, (x, y, z, nx, ny, nz) => {
          const px = x + nx * eps,
            py = y + ny * eps,
            pz = z + nz * eps;
          const ix = Math.floor((px - L.min[0]) * inv),
            iy = Math.floor((py - L.min[1]) * inv),
            iz = Math.floor((pz - L.min[2]) * inv);
          if (ix < 0 || iy < 0 || iz < 0 || ix >= L.dim[0] || iy >= L.dim[1] || iz >= L.dim[2]) return;
          const axx = Math.abs(nx),
            ayy = Math.abs(ny),
            azz = Math.abs(nz);
          //
          for (let a = 0; a < 3; a++) {
            const m = a === 0 ? axx : a === 1 ? ayy : azz;
            if (m < 0.38) continue;
            const v = a === 0 ? nx : a === 1 ? ny : nz,
              sg = v < 0 ? -1 : 1,
              bin = a * 2 + (v < 0 ? 1 : 0);
            const key = cellKey(l, ix, iy, iz);
            let ci = cells.get(key);
            //
            if (small && (ci === undefined || slot[ci][bin] < 0)) {
              const sk = key * 8 + bin,
                sum = (tiny.get(sk) || 0) + area;
              tiny.set(sk, sum);
              if (sum < s * s * 0.04) continue;
            }
            if (ci === undefined) {
              //
              if (
                !last &&
                finer.some((F) => {
                  const q = [px, py, pz];
                  return q.every((w, k) => {
                    const g = (w - F.min[k]) / F.cell;
                    return g > 5 + L.cell / F.cell && g < F.dim[k] - 5 - L.cell / F.cell;
                  });
                })
              )
                return;
              ci = ckey.length;
              cells.set(key, ci);
              ckey.push(key);
              slot.push([-1, -1, -1, -1, -1, -1]);
            }
            const e = slot[ci][bin],
              depth = (a === 0 ? px : a === 1 ? py : pz) * sg;
            if (e < 0) {
              slot[ci][bin] = ent.length;
              ent.push([px, py, pz, eps, nx, ny, nz, ci * 8 + bin, px, py, pz, l, m, depth, 0]);
              continue;
            }
            const E = ent[e];
            //
            if (depth > E[13] + eps * 0.5 || (Math.abs(depth - E[13]) <= eps * 0.5 && m > E[12] + 0.1)) {
              E[8] = E[0];
              E[9] = E[1];
              E[10] = E[2];
              E[0] = px;
              E[1] = py;
              E[2] = pz;
              E[4] = nx;
              E[5] = ny;
              E[6] = nz;
              E[12] = m;
              E[13] = depth;
              E[14] = 1;
            } else if (!E[14] && (E[0] - px) ** 2 + (E[1] - py) ** 2 + (E[2] - pz) ** 2 > s * s * 0.5) {
              E[8] = px;
              E[9] = py;
              E[10] = pz;
              E[14] = 1;
            }
          }
        });
      }
      const made = ent.length - e0;
      if (made <= budget * 1.15 || attempt > 4) {
        spare = Math.max(0, budget - made);
        break;
      }
      for (let j = c0; j < ckey.length; j++) cells.delete(ckey[j]);
      ckey.length = slot.length = c0;
      ent.length = e0;
      L.cell *= Math.max(1.1, Math.sqrt(made / budget) * 0.97);
      L.dim = ext0.map((v) => Math.max(2, Math.ceil(v / L.cell)));
    }
  });
  //
  const probes = probeSpec.slice(0, 6).map((P) => {
    const cell = (P.half * 2) / P.n,
      min = P.center.map((v) => v - P.half),
      off = slot.length;
    const D = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
    let nc = 0;
    for (let z = 0; z < P.n; z++)
      for (let y = 0; y < P.n; y++)
        for (let x = 0; x < P.n; x++) {
          const ci = off + nc++,
            p = [x, y, z].map((v, k) => min[k] + (v + 0.5) * cell),
            sl = [];
          D.forEach((d, b) => {
            sl.push(ent.length);
            ent.push([...p, 0, ...d, ci * 8 + b, ...p, -1]);
          });
          slot.push(sl);
        }
    return { min, cell, dim: [P.n, P.n, P.n], off };
  });
  let cap = 1024;
  while (cap < ckey.length * 3) cap *= 2;
  const table = new Uint32Array(cap * 2 + slot.length * 6);
  ckey.forEach((key, i) => {
    let h = pcg(key) & (cap - 1);
    while (table[h * 2]) h = (h + 1) & (cap - 1);
    table[h * 2] = key;
    table[h * 2 + 1] = i;
  });
  slot.forEach((sl, i) => {
    for (let b = 0; b < 6; b++) table[cap * 2 + i * 6 + b] = sl[b] < 0 ? 0xffffffff : sl[b];
  });
  const eb = new Float32Array(Math.max(1, ent.length) * 12),
    eu = new Uint32Array(eb.buffer);
  ent.forEach((E, i) => {
    for (let k = 0; k < 12; k++) eb[i * 12 + k] = E[k];
    eu[i * 12 + 7] = E[7];
  });
  return { table, cap, nCells: slot.length, nSurf: ckey.length, probes, entries: eb, nEntries: ent.length };
}
//
//
const grow = (A, n) => {
  const B = new A.constructor(n);
  B.set(A);
  return B;
};
//
function orderDesc(key, n) {
  const w = new Uint32Array(key.buffer, key.byteOffset, n * 2);
  let a = new Int32Array(n),
    b = new Int32Array(n);
  for (let i = 0; i < n; i++) a[i] = i;
  const cnt = new Int32Array(65536 * 4);
  for (let i = 0; i < n; i++) {
    const lo = w[i * 2],
      hi = w[i * 2 + 1];
    cnt[65535 - (lo & 65535)]++;
    cnt[131071 - (lo >>> 16)]++;
    cnt[196607 - (hi & 65535)]++;
    cnt[262143 - (hi >>> 16)]++;
  }
  for (let pass = 0; pass < 4; pass++) {
    const base = pass * 65536,
      off = pass >> 1,
      sh = (pass & 1) * 16;
    let skip = false;
    for (let d = 0, s = 0; d < 65536; d++) {
      const c = cnt[base + d];
      if (c === n) {
        skip = true;
        break;
      }
      cnt[base + d] = s;
      s += c;
    }
    if (skip) continue;
    for (let i = 0; i < n; i++) {
      const id = a[i];
      b[cnt[base + 65535 - ((w[id * 2 + off] >>> sh) & 65535)]++] = id;
    }
    const t = a;
    a = b;
    b = t;
  }
  return a;
}
const ES = 16; //
const WT = [null];
for (let m = 1; m <= 64; m++) {
  const t = new Float64Array(128);
  for (let i = 0; i < m; i++) {
    t[i] = (i + 0.33) / m;
    t[64 + i] = (i + 0.67) / m;
  }
  WT.push(t);
}

//
class Acc {
  constructor() {
    this.capC = 8192;
    this.capE = 32768;
    this.nC = 0;
    this.nE = 0;
    this.ckey = new Uint32Array(this.capC);
    this.slot = new Int32Array(this.capC * 6);
    this.ent = new Float64Array(this.capE * ES);
  }
}

function hidden(FN, px, py, pz) {
  for (let q = 0; q < FN.length; q += 8) {
    const c = FN[q + 3],
      lo = FN[q + 4];
    let t = (px - FN[q]) / c;
    if (!(t > lo && t < FN[q + 5])) continue;
    t = (py - FN[q + 1]) / c;
    if (!(t > lo && t < FN[q + 6])) continue;
    t = (pz - FN[q + 2]) / c;
    if (t > lo && t < FN[q + 7]) return true;
  }
  return false;
}

//
function slow(V, g, ix, iy, iz, px, py, pz, nx, ny, nz, small, area) {
  const grid = V.grid;
  let ci = grid[g] - 1;
  for (let a = 0; a < 3; a++) {
    const v = a === 0 ? nx : a === 1 ? ny : nz,
      m = Math.abs(v);
    if (m < 0.38) continue;
    const bin = a * 2 + (v < 0 ? 1 : 0),
      depth = (a === 0 ? px : a === 1 ? py : pz) * (v < 0 ? -1 : 1);
    const e = ci < 0 ? -1 : V.slot[ci * 6 + bin];
    if (e < 0) {
      if (small) {
        const sk = g * 8 + bin,
          sum = (V.tiny.get(sk) || 0) + area;
        V.tiny.set(sk, sum);
        if (sum < V.smallA) continue;
      }
      if (ci < 0) {
        if (V.FN.length && hidden(V.FN, px, py, pz)) return;
        if (V.nC === V.capC) {
          V.capC *= 2;
          V.ckey = grow(V.ckey, V.capC);
          V.slot = grow(V.slot, V.capC * 6);
        }
        ci = V.nC++;
        grid[g] = ci + 1;
        V.ckey[ci] = (V.lkey | (ix << 18) | (iy << 9) | iz) + 1;
        V.slot.fill(-1, ci * 6, ci * 6 + 6);
      }
      if (V.nE === V.capE) {
        V.capE *= 2;
        V.ent = grow(V.ent, V.capE * ES);
      }
      V.slot[ci * 6 + bin] = V.nE;
      const E = V.nE++ * ES,
        ent = V.ent;
      ent[E] = px;
      ent[E + 1] = py;
      ent[E + 2] = pz;
      ent[E + 3] = V.eps;
      ent[E + 4] = nx;
      ent[E + 5] = ny;
      ent[E + 6] = nz;
      ent[E + 7] = ci * 8 + bin;
      ent[E + 8] = px;
      ent[E + 9] = py;
      ent[E + 10] = pz;
      ent[E + 11] = V.l;
      ent[E + 12] = m;
      ent[E + 13] = depth;
      ent[E + 14] = 0;
      continue;
    }
    const ent = V.ent,
      E = e * ES,
      d0 = ent[E + 13],
      half = V.half;
    if (depth > d0 + half || (Math.abs(depth - d0) <= half && m > ent[E + 12] + 0.1)) {
      ent[E + 8] = ent[E];
      ent[E + 9] = ent[E + 1];
      ent[E + 10] = ent[E + 2];
      ent[E] = px;
      ent[E + 1] = py;
      ent[E + 2] = pz;
      ent[E + 4] = nx;
      ent[E + 5] = ny;
      ent[E + 6] = nz;
      ent[E + 12] = m;
      ent[E + 13] = depth;
      ent[E + 14] = 1;
    } else if (ent[E + 14] === 0 && (ent[E] - px) ** 2 + (ent[E + 1] - py) ** 2 + (ent[E + 2] - pz) ** 2 > V.far) {
      ent[E + 8] = px;
      ent[E + 9] = py;
      ent[E + 10] = pz;
      ent[E + 14] = 1;
    }
  }
}

//
function limitOf(V, e, m) {
  if (e < 0) return -Infinity;
  const ent = V.ent,
    E = e * ES;
  if (ent[E + 14] === 0 || m > ent[E + 12] + 0.1) return -Infinity;
  return ent[E + 13] + V.half;
}

function triSamples(V, P, p, nx, ny, nz, m, small, area) {
  const cx = P[p],
    cy = P[p + 1],
    cz = P[p + 2],
    ax = P[p + 3],
    ay = P[p + 4],
    az = P[p + 5],
    bx = P[p + 6],
    by = P[p + 7],
    bz = P[p + 8];
  const eps = V.eps,
    inv = V.inv,
    x0 = V.x0,
    y0 = V.y0,
    z0 = V.z0,
    dx = V.dx,
    dy = V.dy,
    dz = V.dz,
    sxy = dx * dy,
    grid = V.grid;
  const ox = nx * eps,
    oy = ny * eps,
    oz = nz * eps,
    tab = WT[m];
  const m0 = Math.abs(nx),
    m1 = Math.abs(ny),
    m2 = Math.abs(nz);
  const s0 = nx < 0 ? -1 : 1,
    s1 = ny < 0 ? -1 : 1,
    s2 = nz < 0 ? -1 : 1;
  const b0 = m0 < 0.38 ? -1 : nx < 0 ? 1 : 0,
    b1 = m1 < 0.38 ? -1 : ny < 0 ? 3 : 2,
    b2 = m2 < 0.38 ? -1 : nz < 0 ? 5 : 4;
  let cg = -1,
    t0 = 0,
    t1 = 0,
    t2 = 0;
  for (let pp = 0; pp < m; pp++) {
    const w1 = tab[pp],
      v1 = tab[64 + pp],
      ux = cx + ax * w1,
      uy = cy + ay * w1,
      uz = cz + az * w1,
      vx = cx + ax * v1,
      vy = cy + ay * v1,
      vz = cz + az * v1;
    const rowN = 2 * (m - pp) - 1;
    for (let k = 0; k < rowN; k++) {
      let px, py, pz;
      if ((k & 1) === 0) {
        const w2 = tab[k >> 1];
        px = ux + bx * w2 + ox;
        py = uy + by * w2 + oy;
        pz = uz + bz * w2 + oz;
      } else {
        const v2 = tab[64 + (k >> 1)];
        px = vx + bx * v2 + ox;
        py = vy + by * v2 + oy;
        pz = vz + bz * v2 + oz;
      }
      const ix = Math.floor((px - x0) * inv),
        iy = Math.floor((py - y0) * inv),
        iz = Math.floor((pz - z0) * inv);
      if (ix < 0 || iy < 0 || iz < 0 || ix >= dx || iy >= dy || iz >= dz) continue;
      const g = ix + iy * dx + iz * sxy;
      if (g === cg && px * s0 <= t0 && py * s1 <= t1 && pz * s2 <= t2) continue;
      const ci = grid[g] - 1;
      if (ci >= 0) {
        const sl = V.slot,
          o = ci * 6;
        t0 = b0 < 0 ? Infinity : limitOf(V, sl[o + b0], m0);
        t1 = b1 < 0 ? Infinity : limitOf(V, sl[o + b1], m1);
        t2 = b2 < 0 ? Infinity : limitOf(V, sl[o + b2], m2);
        cg = g;
        if (px * s0 <= t0 && py * s1 <= t1 && pz * s2 <= t2) continue;
      }
      slow(V, g, ix, iy, iz, px, py, pz, nx, ny, nz, small, area);
      const c2 = grid[g] - 1;
      if (c2 >= 0) {
        const sl = V.slot,
          o = c2 * 6;
        t0 = b0 < 0 ? Infinity : limitOf(V, sl[o + b0], m0);
        t1 = b1 < 0 ? Infinity : limitOf(V, sl[o + b1], m1);
        t2 = b2 < 0 ? Infinity : limitOf(V, sl[o + b2], m2);
        cg = g;
      } else cg = -1;
    }
  }
}
function placeCellsFast(G, levels, { maxEntries = 80000, probeSpec = [] } = {}) {
  const f = G.f,
    u = G.u,
    n = G.n;
  if (levels.length > 8 || n < 1 || !(f instanceof Float32Array)) return null;
  //
  const rad0 = new Float64Array(n),
    area0 = new Float64Array(n),
    nrm0 = new Float64Array(n * 3);
  let anySolid = false;
  for (let i = 0; i < n; i++) {
    const o = i * 16,
      cx = f[o],
      cy = f[o + 1],
      cz = f[o + 2];
    let r, area;
    if ((u[o + 3] & 7) === TRI) {
      const ax = f[o + 4],
        ay = f[o + 5],
        az = f[o + 6],
        bx = f[o + 8],
        by = f[o + 9],
        bz = f[o + 10];
      const x = ay * bz - az * by,
        y = az * bx - ax * bz,
        z = ax * by - ay * bx,
        l = Math.hypot(x, y, z);
      r = Math.max(Math.hypot(ax, ay, az), Math.hypot(bx, by, bz));
      area = 0.5 * l;
      nrm0[i * 3] = x / l;
      nrm0[i * 3 + 1] = y / l;
      nrm0[i * 3 + 2] = z / l;
      if (!(l > 0)) return null;
    } else {
      const x = f[o + 8],
        y = f[o + 9],
        z = f[o + 10];
      r = Math.hypot(x, y, z);
      area = 8 * (x * y + y * z + z * x);
      anySolid = true;
    }
    if (!(area >= 0 && area < Infinity && r < Infinity && Math.abs(cx) + Math.abs(cy) + Math.abs(cz) < 1e30))
      return null;
    rad0[i] = r;
    area0[i] = area + 0;
  }
  const ord = orderDesc(area0, n);
  //
  const P = new Float32Array(n * 9),
    D = new Float64Array(n * 5),
    kind = new Uint8Array(n); //
  for (let j = 0; j < n; j++) {
    const i = ord[j],
      o = i * 16,
      p = j * 9,
      d = j * 5;
    P[p] = f[o];
    P[p + 1] = f[o + 1];
    P[p + 2] = f[o + 2];
    P[p + 3] = f[o + 4];
    P[p + 4] = f[o + 5];
    P[p + 5] = f[o + 6];
    P[p + 6] = f[o + 8];
    P[p + 7] = f[o + 9];
    P[p + 8] = f[o + 10];
    D[d] = rad0[i];
    D[d + 1] = area0[i];
    D[d + 2] = nrm0[i * 3];
    D[d + 3] = nrm0[i * 3 + 1];
    D[d + 4] = nrm0[i * 3 + 2];
    kind[j] = anySolid && (u[o + 3] & 7) !== TRI ? 2 : u[o + 14] ? 1 : 0;
  }
  const V = new Acc();
  const mine = new Int32Array(n);
  let spare = 0;
  for (let l = 0; l < levels.length; l++) {
    const L = levels[l],
      last = l === levels.length - 1;
    const budget = last
      ? maxEntries * 0.15 + spare * 0.5
      : (maxEntries * 0.85) / Math.max(1, levels.length - 1) + spare;
    const hi = L.min.map((v, k) => v + L.dim[k] * L.cell),
      ext0 = L.dim.map((v) => v * L.cell);
    const x0 = L.min[0],
      y0 = L.min[1],
      z0 = L.min[2],
      x1 = hi[0],
      y1 = hi[1],
      z1 = hi[2];
    const mx = (x0 + x1) / 2,
      my = (y0 + y1) / 2,
      mz = (z0 + z1) / 2,
      hx = ext0[0] / 2,
      hy = ext0[1] / 2,
      hz = ext0[2] / 2,
      lim = ext0[0] * ext0[0] * 1.5;
    const finer = levels.slice(0, l);
    let nm = 0,
      A = 0;
    for (let j = 0; j < n; j++) {
      const p = j * 9,
        d = j * 5,
        cx = P[p],
        cy = P[p + 1],
        cz = P[p + 2],
        r = D[d];
      if (cx + r < x0 || cx - r > x1 || cy + r < y0 || cy - r > y1 || cz + r < z0 || cz - r > z1) continue;
      mine[nm++] = j;
      if (Math.abs(cx - mx) < hx + r && Math.abs(cy - my) < hy + r && Math.abs(cz - mz) < hz + r) {
        const area = D[d + 1];
        A += area * Math.min(1, lim / (area + 1e-9));
      }
    }
    {
      const want = Math.sqrt((A * (finer.length && !last ? 0.6 : 0.8)) / budget);
      if (want > L.cell * 1.15) {
        L.cell = want;
        L.dim = ext0.map((v) => Math.max(2, Math.ceil(v / L.cell)));
      }
    }
    for (let attempt = 0; ; attempt++) {
      const c0 = V.nC,
        e0 = V.nE,
        s = L.cell * 0.5,
        eps = L.cell * 0.08,
        inv = 1 / L.cell;
      const dx = L.dim[0],
        dy = L.dim[1],
        dz = L.dim[2];
      if (!(
        dx <= 512 &&
        dy <= 512 &&
        dz <= 512 &&
        dx * dy * dz <= 4e6 &&
        dx > 0 &&
        dy > 0 &&
        dz > 0 &&
        Number.isInteger(dx + dy + dz) &&
        s > 0 &&
        s < Infinity &&
        Number.isFinite(x0 + y0 + z0)
      ))
        return null;
      const nF = last ? 0 : finer.length,
        FN = new Float64Array(nF * 8);
      for (let q = 0; q < nF; q++) {
        const F = finer[q],
          o = q * 8;
        FN[o] = F.min[0];
        FN[o + 1] = F.min[1];
        FN[o + 2] = F.min[2];
        FN[o + 3] = F.cell;
        FN[o + 4] = 5 + L.cell / F.cell;
        for (let k = 0; k < 3; k++) FN[o + 5 + k] = F.dim[k] - 5 - L.cell / F.cell;
      }
      const smallA = s * s * 0.04;
      Object.assign(V, {
        grid: new Int32Array(dx * dy * dz),
        FN,
        tiny: new Map(),
        smallA,
        half: eps * 0.5,
        far: s * s * 0.5,
        lkey: l << 27,
        l,
        eps,
        inv,
        x0,
        y0,
        z0,
        dx,
        dy,
        dz,
        odd: false,
      });
      for (let q = 0; q < nm; q++) {
        const j = mine[q],
          d = j * 5,
          kd = kind[j],
          area = D[d + 1],
          small = area < smallA;
        if (kd >= 2 && small) continue;
        if (attempt > 4 && V.nE - e0 > budget * 1.3) break;
        if (kd >= 1) {
          scatter(f, u, ord[j], s, (x, y, z, nx, ny, nz) => {
            const px = x + nx * eps,
              py = y + ny * eps,
              pz = z + nz * eps;
            const ix = Math.floor((px - x0) * inv),
              iy = Math.floor((py - y0) * inv),
              iz = Math.floor((pz - z0) * inv);
            if (ix < 0 || iy < 0 || iz < 0 || ix >= dx || iy >= dy || iz >= dz) return;
            if (!(ix >= 0 && iy >= 0 && iz >= 0) || !Number.isFinite(nx + ny + nz)) {
              V.odd = true;
              return;
            }
            slow(V, ix + iy * dx + iz * dx * dy, ix, iy, iz, px, py, pz, nx, ny, nz, small, area);
          });
          if (V.odd) return null;
          continue;
        }
        triSamples(
          V,
          P,
          j * 9,
          D[d + 2],
          D[d + 3],
          D[d + 4],
          Math.min(64, Math.max(1, Math.ceil(D[d] / s))),
          small,
          area,
        );
      }
      const made = V.nE - e0;
      if (made <= budget * 1.15 || attempt > 4) {
        spare = Math.max(0, budget - made);
        break;
      }
      V.nC = c0;
      V.nE = e0;
      L.cell *= Math.max(1.1, Math.sqrt(made / budget) * 0.97);
      L.dim = ext0.map((v) => Math.max(2, Math.ceil(v / L.cell)));
    }
  }
  const { nC, nE, ckey, slot, ent } = V;
  //
  const specs = probeSpec.slice(0, 6);
  let nP = 0;
  for (const S of specs) {
    if (!Number.isInteger(S.n) || S.n < 0) return null;
    nP += S.n ** 3;
  }
  let cap = 1024;
  while (cap < nC * 3) cap *= 2;
  const nCells = nC + nP,
    nEntries = nE + nP * 6;
  const table = new Uint32Array(cap * 2 + nCells * 6);
  for (let i = 0; i < nC; i++) {
    const key = ckey[i];
    let h = pcg(key) & (cap - 1);
    while (table[h * 2]) h = (h + 1) & (cap - 1);
    table[h * 2] = key;
    table[h * 2 + 1] = i;
  }
  for (let i = 0, o = cap * 2; i < nC * 6; i++) table[o + i] = slot[i]; //
  const eb = new Float32Array(Math.max(1, nEntries) * 12),
    eu = new Uint32Array(eb.buffer);
  for (let i = 0; i < nE; i++) {
    const E = i * ES,
      o = i * 12;
    for (let k = 0; k < 12; k++) eb[o + k] = ent[E + k];
    eu[o + 7] = ent[E + 7];
  }
  let off = nC,
    ei = nE;
  const probes = specs.map((S) => {
    const cell = (S.half * 2) / S.n,
      min = S.center.map((v) => v - S.half),
      o0 = off;
    for (let z = 0; z < S.n; z++)
      for (let y = 0; y < S.n; y++)
        for (let x = 0; x < S.n; x++) {
          const ci = off++,
            px = min[0] + (x + 0.5) * cell,
            py = min[1] + (y + 0.5) * cell,
            pz = min[2] + (z + 0.5) * cell;
          for (let b = 0; b < 6; b++) {
            table[cap * 2 + ci * 6 + b] = ei;
            const o = ei++ * 12;
            eb[o] = px;
            eb[o + 1] = py;
            eb[o + 2] = pz;
            eb[o + 4 + (b >> 1)] = b & 1 ? -1 : 1;
            eu[o + 7] = ci * 8 + b;
            eb[o + 8] = px;
            eb[o + 9] = py;
            eb[o + 10] = pz;
            eb[o + 11] = -1;
          }
        }
    return { min, cell, dim: [S.n, S.n, S.n], off: o0 };
  });
  return { table, cap, nCells, nSurf: nC, probes, entries: eb, nEntries };
}

/*                                           */
export function placeCells(G, levels, opt = {}) {
  if (opt.ref) return placeCellsRef(G, levels, opt);
  const saved = levels.map((L) => [L.cell, L.dim]);
  const r = placeCellsFast(G, levels, opt);
  if (r) return r;
  levels.forEach((L, i) => {
    L.cell = saved[i][0];
    L.dim = saved[i][1];
  });
  return placeCellsRef(G, levels, opt);
}
