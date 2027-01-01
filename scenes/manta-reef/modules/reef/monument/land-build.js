import { VF } from '../terrain/volume.js';
import { Rng, clamp, mix, sat, sstep } from '../corals/util.js';
import { groundAt } from './ground.js';
import { faceAt, LENGTH, flankAt, FLANK_LENGTH, faceNear, flankNear } from './great.js';
import { column, coarse } from './land-field.js';
import { headland, flank, rank, RANKS } from './land-shape.js';
import { paint } from './look.js';

export const CELL = 0.35,
  FLANK_CELL = 0.45;

export function slab(site) {
  const e = site.wall === 'east',
    at = e ? flankAt : faceAt,
    len = e ? FLANK_LENGTH : LENGTH,
    h = e ? FLANK_CELL : CELL;
  const snap = (z) => Math.round(z / h);
  return [site.s1 >= len - 0.5 ? -1e6 : snap(at(site.s1).z), site.s0 <= 0.5 ? 1e6 : snap(at(site.s0).z)];
}

export function landCoarse(site) {
  const sea = site.sea || 8,
    far = site.rank !== undefined,
    east = site.wall === 'east',
    low = far && RANKS[site.rank].low;
  const W = far ? rank(site.rank, sea, site.spurs, site.keepOut) : east ? flank(sea) : headland(sea);
  return coarse(W, far && !low ? 1.5 : 1.0);
}

export function buildLand(site, kit) {
  const sea = site.sea || 8,
    far = site.rank !== undefined,
    east = site.wall === 'east',
    low = far && RANKS[site.rank].low;
  const W = far ? rank(site.rank, sea, site.spurs, site.keepOut) : east ? flank(sea) : headland(sea);
  const C = coarse(W, far && !low ? 1.5 : 1.0),
    h = (far && RANKS[site.rank].cell) || (low ? 0.5 : far ? 0.7 : east ? FLANK_CELL : CELL);
  const [bx0, bx1, bz0, bz1, by0, by1] = W.bounds;
  let [j0, j1] = far ? [Math.floor(bz0 / h), Math.ceil(bz1 / h)] : slab(site);
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9,
    lo = 1e9,
    hi = -1e9;
  const za = Math.max(bz0, j0 * h - 1),
    zb = Math.min(bz1, j1 * h + 1);
  for (let z = za; z <= zb; z += 1)
    for (let x = bx0; x <= bx1; x += 1) {
      const g = groundAt(x, z);
      let hit = false;
      for (let y = by1 - 1; y > g - 0.5; y -= 1)
        if (C(x, y, z) < 1.2) {
          hit = true;
          if (y > hi) hi = y;
          break;
        }
      if (!hit) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
      lo = Math.min(lo, g);
    }
  if (x0 > x1)
    return {
      V: new Float32Array(0),
      I: new Uint32Array(0),
      nv: 0,
      G: { F: new Float32Array(8).fill(4), S: 2, NY: 2, h, ox: 0, oy: 0, oz: 0 },
      samples: new Float32Array(0),
      stain: null,
    };
  const i0 = Math.floor((x0 - 1.5) / h),
    i1 = Math.ceil((x1 + 1.5) / h);
  j0 = Math.max(j0, Math.floor((z0 - 1.5) / h));
  j1 = Math.min(j1, Math.ceil((z1 + 1.5) / h));
  const NX = i1 - i0,
    NZ = j1 - j0,
    M = Math.ceil((far ? 2 : 3) / h),
    S = Math.max(NX, NZ) + 1 + 2 * M;
  const gi = i0 - M,
    gj = j0 - M,
    ox = gi * h,
    oz = gj * h;
  const k0 = Math.floor((lo - 3) / h),
    oy = k0 * h,
    NY = Math.ceil((Math.min(hi + 2.5, sea) - oy) / h) + 2;
  const F = new Float32Array(S * S * NY),
    gnd = new Float32Array(S * S);
  const SI = Math.min(S, NX + 1 + 2 * M),
    SJ = Math.min(S, NZ + 1 + 2 * M);
  const local = W.list.filter(
    (m) => m.box[3] > oz && m.box[2] < oz + SJ * h && m.box[1] > ox && m.box[0] < ox + SI * h,
  );
  const colList = [],
    fine = far && !low && !RANKS[site.rank].spurs ? 0.3 : 1;
  const xs = new Float64Array(SI);
  for (let i = 0; i < SI; i++) xs[i] = (gi + i) * h;
  const ia = new Int32Array(local.length),
    ib = new Int32Array(local.length);
  for (let q = 0; q < local.length; q++) {
    const m = local[q];
    let a = 0,
      b = SI;
    while (a < SI && !(xs[a] > m.box[0])) a++;
    while (b > a && !(xs[b - 1] < m.box[1])) b--;
    ia[q] = a;
    ib[q] = b;
  }
  const ra = new Int32Array(local.length),
    rb = new Int32Array(local.length),
    rlist = new Array(local.length);
  const above = new Int32Array(S * S),
    rock = new Int32Array(S * S);
  for (let j = 0; j < SJ; j++) {
    const z = (gj + j) * h;
    let nr = 0;
    for (let q = 0; q < local.length; q++) {
      const m = local[q];
      if (z > m.box[2] && z < m.box[3]) {
        ra[nr] = ia[q];
        rb[nr] = ib[q];
        rlist[nr++] = m;
      }
    }
    if (SI < S) F.fill(6, (j * S + SI) * NY, (j + 1) * S * NY);
    for (let i = 0; i < SI; i++) {
      const x = xs[i],
        c = j * S + i,
        g = groundAt(x, z);
      gnd[c] = g;
      const ka = Math.max(0, Math.floor((g - 2.2 - oy) / h)),
        b0 = c * NY;
      for (let k = 0; k < ka; k++) F[b0 + k] = -6;
      colList.length = 0;
      for (let q = 0; q < nr; q++) if (i >= ra[q] && i < rb[q]) colList.push(rlist[q]);
      column(W, colList, x, z, g, F, b0, oy, h, ka, NY, fine);
      const kb = clamp(Math.round((g + 0.2 - oy) / h), 1, NY - 1);
      for (let k = kb - 1; k >= ka; k--) {
        const b = b0 + k;
        if (F[b + 1] < 0) F[b] = Math.min(F[b], F[b + 1] - 0.3 * h);
      }
      let k = NY - 1;
      while (k >= 0 && F[b0 + k] === 6) k--;
      above[c] = k + 1;
      while (k >= 0 && !(F[b0 + k] < 0)) k--;
      rock[c] = k + 1;
    }
  }
  F.fill(6, SJ * S * NY);
  prune(F, S, NY, gnd, oy, h, SI, SJ, far, rock);
  const mesh = surface(F, S, NY, M, NX, NZ, h, gi, k0, gj, gnd, oy, rock);
  const { V, I } = mesh;
  const inv = 1 / h,
    SZ = NY * S,
    open = oy + NY * h > sea - 1;
  const f = landField(F, S, NY, inv, ox, oy, oz, SI, SJ, open, C, above);
  const map = new Int32Array(mesh.nv).fill(-1);
  let nv = 0;
  for (let t = 0; t < I.length; t++) {
    const a = I[t];
    if (map[a] < 0) map[a] = nv++;
    I[t] = map[a];
  }
  const V2 = new Float32Array((nv + 1) * VF);
  for (let v = 0; v < mesh.nv; v++)
    if (map[v] >= 0) {
      const a = v * VF,
        b = map[v] * VF;
      for (let q = 0; q < 6; q++) V2[b + q] = V[a + q];
      V2[b + 9] = V[a + 9];
    }
  const out = { V: V2.subarray(0, nv * VF), I, nv };
  const shared = far
    ? { ...site, cell: h }
    : east
      ? { ...site, seed: 51, base: -15, top: 3.5, dist: 30, cell: h, budget: 1 }
      : { ...site, seed: 42, base: -13, top: 7, dist: 24, cell: h, budget: 1 };
  kit.light(out, f, h, shared, open ? oy + (NY - 1) * h + 1e-6 : Infinity);
  deepen(out, C, f);
  const samples = kit.sample(out, f, site, new Rng(site.seed * 7919 + 13), []);
  const kept = thin(samples, far ? null : east ? flankNear : faceNear, far ? RANKS[site.rank].keep : 0);
  V2.set(V2.subarray(0, VF), nv * VF);
  V2[nv * VF + 1] = Math.max(V2[1] || 0, far ? site.top : east ? 3.5 : 7);
  const stain = paint(V2, nv ? nv + 1 : 0, VF, shared, f);
  return {
    V: out.V,
    I,
    nv,
    G: { F, S, NY, h, ox, oy, oz, far: C, SI, SJ },
    samples: kept,
    stain: stain ? stain.subarray(0, nv * 6) : stain,
  };
}

function landField(F, S, NY, inv, ox, oy, oz, SI, SJ, open, C, above) {
  const SZ = NY * S,
    li = SI - 1,
    lj = SJ - 1,
    lk = NY - 1;
  return (x, y, z) => {
    const fx = (x - ox) * inv,
      fy = (y - oy) * inv,
      fz = (z - oz) * inv;
    if (fy < 0) return -1;
    if (fx < 0 || fz < 0 || fx >= li || fz >= lj || fy >= lk) return fy >= lk && open ? 4 : C(x, y, z);
    const i = fx | 0,
      k = fy | 0,
      col = (fz | 0) * S + i;
    if (k >= above[col] && k >= above[col + 1] && k >= above[col + S] && k >= above[col + S + 1]) return 6;
    const u = fx - i,
      v = fy - k,
      w = fz - (fz | 0),
      b = col * NY + k,
      c = b + SZ;
    const a0 = F[b] + (F[b + NY] - F[b]) * u,
      a1 = F[b + 1] + (F[b + 1 + NY] - F[b + 1]) * u,
      b0 = F[c] + (F[c + NY] - F[c]) * u,
      b1 = F[c + 1] + (F[c + 1 + NY] - F[c + 1]) * u;
    const p = a0 + (a1 - a0) * v,
      q = b0 + (b1 - b0) * v;
    return p + (q - p) * w;
  };
}

const DIRS = [
  [0, 1, 0],
  [0.8, 0.6, 0],
  [-0.8, 0.6, 0],
  [0, 0.6, 0.8],
  [0, 0.6, -0.8],
  [0.6, 0.5, 0.6],
  [0.6, 0.5, -0.6],
];
const DOFF = new Float64Array(84),
  DT = new Float64Array(4);
for (let q = 0; q < 7; q++)
  for (let t = 2, s = 0; t <= 10; t += 2.5, s++) {
    for (let a = 0; a < 3; a++) DOFF[q * 12 + s * 3 + a] = DIRS[q][a] * t;
    DT[s] = t * 0.45;
  }
function deepen({ V, nv }, C, f) {
  for (let v = 0; v < nv; v++) {
    const o0 = v * VF,
      x = V[o0],
      y = V[o0 + 1],
      z = V[o0 + 2],
      nx = V[o0 + 3],
      ny = V[o0 + 4],
      nz = V[o0 + 5];
    const sx = x + nx,
      sy = y + ny,
      sz = z + nz;
    let vis = 0,
      ws = 0;
    for (let q = 0; q < 7; q++) {
      const D = DIRS[q],
        o = q * 12,
        w = D[0] * nx + D[1] * ny + D[2] * nz + 0.3;
      if (w <= 0.05) continue;
      let m = 1;
      for (let s = 0; s < 4; s++) {
        const d = C(sx + DOFF[o + s * 3], sy + DOFF[o + s * 3 + 1], sz + DOFF[o + s * 3 + 2]);
        m = Math.min(m, (d + 0.3) / DT[s]);
        if (m <= 0) {
          m = 0;
          break;
        }
      }
      vis += sat(m) * w;
      ws += w;
    }
    const open = ws ? vis / ws : 0.3;
    V[o0 + 6] = sat(V[o0 + 6] * (0.62 + 0.45 * open));
    V[o0 + 7] = sat(V[o0 + 7] * (0.55 + 0.55 * open));
    V[o0 + 8] = sat(V[o0 + 8] + (1 - open) * 0.35);
    const r = 3.5,
      wide = clamp(((C(x - nx * r, y - ny * r, z - nz * r) + C(x + nx * r, y + ny * r, z + nz * r)) / r) * 1.8, -1, 1);
    V[o0 + 12] = clamp(V[o0 + 12] * 0.6 + wide * 0.7 - 0.15, -1, 1);
  }
}

function thin(S, near, keep = 0) {
  const out = new Float32Array(S.length),
    r = new Rng(77);
  let n = 0;
  for (let i = 0; i < S.length; i += 10) {
    const dark = Math.max(sstep(0.45, 0.25, S[i + 6]) * sstep(0.3, 0.1, S[i + 7]), sstep(-0.1, -0.5, S[i + 4]));
    if (dark > 0 && r.next() < dark * 0.85) continue;
    if (S[i + 1] - groundAt(S[i], S[i + 2]) < 0.1) continue;
    if (near && r.next() < 0.8 * sstep(-11, -15, near(S[i], S[i + 2]).d)) continue;
    if (keep) {
      const dx = 3 - S[i],
        dz = 5 - S[i + 2],
        l = Math.hypot(dx, dz) || 1,
        face = (S[i + 3] * dx + S[i + 5] * dz) / l + 0.6 * S[i + 4];
      const k =
        keep * mix(0.25, 1, sstep(-0.5, 0.1, face)) * mix(0.4, 1, sstep(0.5, 2.5, S[i + 1] - groundAt(S[i], S[i + 2])));
      if (r.next() > k) continue;
    }
    for (let q = 0; q < 10; q++) out[n + q] = S[i + q];
    n += 10;
  }
  return out.slice(0, n);
}

let MARK = new Uint8Array(1024),
  STACK = new Int32Array(1024);

function span(F, c, y, NY, top, sp) {
  const b = c * NY,
    mk = MARK;
  let a = y,
    e = y;
  while (a > 0 && !mk[b + a - 1] && F[b + a - 1] < 0) a--;
  while (e < top - 1 && !mk[b + e + 1] && F[b + e + 1] < 0) e++;
  for (let k = a; k <= e; k++) mk[b + k] = 1;
  if (sp + 3 > STACK.length) {
    const s = new Int32Array(STACK.length * 2);
    s.set(STACK);
    STACK = s;
  }
  STACK[sp] = c;
  STACK[sp + 1] = a;
  STACK[sp + 2] = e;
  return sp + 3;
}
function prune(F, S, NY, gnd, oy, h, SI, SJ, far, rock) {
  const n = F.length;
  let sp = 0;
  if (MARK.length < n) MARK = new Uint8Array(n);
  else MARK.fill(0, 0, SJ * S * NY);
  const mk = MARK;
  for (let j = 0; j < SJ; j++)
    for (let i = 0; i < SI; i++) {
      const c = j * S + i,
        k0 = clamp(Math.ceil((gnd[c] + 0.3 - oy) / h), 0, NY - 1),
        b = c * NY,
        top = rock[c];
      const edge = !far && (j === 0 || j === SJ - 1),
        end = Math.min(top, edge ? NY : k0 + 1);
      for (let y = 0; y < end; y++)
        if (!mk[b + y] && F[b + y] < 0) {
          sp = span(F, c, y, NY, top, sp);
          y = STACK[sp - 1];
        }
    }
  while (sp) {
    const e = STACK[--sp],
      a = STACK[--sp],
      c = STACK[--sp],
      i = c % S,
      j = (c - i) / S;
    for (let d = 0; d < 4; d++) {
      let w;
      if (d === 0) {
        if (i === 0) continue;
        w = c - 1;
      } else if (d === 1) {
        if (i === SI - 1) continue;
        w = c + 1;
      } else if (d === 2) {
        if (j === 0) continue;
        w = c - S;
      } else {
        if (j === SJ - 1) continue;
        w = c + S;
      }
      const b = w * NY,
        top = rock[w],
        end = e < top ? e : top - 1;
      for (let y = a; y <= end; y++)
        if (!mk[b + y] && F[b + y] < 0) {
          sp = span(F, w, y, NY, top, sp);
          y = STACK[sp - 1];
        }
    }
  }
  for (let j = 0; j < SJ; j++)
    for (let i = 0; i < SI; i++) {
      const c = j * S + i,
        b = c * NY;
      for (let q = b, e = b + rock[c]; q < e; q++) if (!mk[q] && F[q] < 0) F[q] = 0.1;
    }
}

const E = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];

const EOFF = new Int32Array(257),
  ECROSS = (() => {
    const L = [];
    for (let mask = 0; mask < 256; mask++) {
      EOFF[mask] = L.length;
      for (let e = 0; e < 24; e += 2) {
        const a = E[e],
          d = E[e + 1];
        if (((mask >> a) & 1) !== ((mask >> d) & 1)) L.push(a, d);
      }
    }
    EOFF[256] = L.length;
    return Int32Array.from(L);
  })();
const cv = new Float32Array(8);
let VID = new Int32Array(1024).fill(-1);
function surface(F, S, NY, M, NX, NZ, h, gi, gk, gj, gnd, oy, rock) {
  const SX = NY,
    SZ = NY * S;
  if (VID.length < S * S * NY) VID = new Int32Array(S * S * NY).fill(-1);
  const vid = VID;
  let cap = 8192,
    nv = 0,
    V = new Float32Array(cap * VF),
    I = new Uint32Array(cap * 6),
    ni = 0;
  const start = new Int32Array(S * S),
    stop = new Int32Array(S * S);
  let used = new Int32Array(cap);
  for (let j = M - 1; j <= M + NZ; j++)
    for (let i = M - 1; i <= M + NX; i++) {
      const col = j * S + i,
        base = col * NY;
      const y0 = Math.max(
        0,
        Math.floor((Math.min(gnd[col], gnd[col + 1], gnd[col + S], gnd[col + S + 1]) - 1.2 - oy) / h),
      );
      start[col] = y0;
      const y1 = Math.min(NY - 1, Math.max(rock[col], rock[col + 1], rock[col + S], rock[col + S + 1]));
      stop[col] = y1;
      let prev =
        (F[base + y0] < 0 ? 1 : 0) |
        (F[base + y0 + SX] < 0 ? 2 : 0) |
        (F[base + y0 + SZ] < 0 ? 16 : 0) |
        (F[base + y0 + SZ + SX] < 0 ? 32 : 0);
      for (let y = y0; y < y1; y++) {
        const b = base + y,
          nxt =
            (F[b + 1] < 0 ? 1 : 0) |
            (F[b + 1 + SX] < 0 ? 2 : 0) |
            (F[b + 1 + SZ] < 0 ? 16 : 0) |
            (F[b + 1 + SZ + SX] < 0 ? 32 : 0);
        const mask = prev | (nxt << 2);
        prev = nxt;
        if (mask === 0 || mask === 255) continue;
        cv[0] = F[b];
        cv[1] = F[b + SX];
        cv[2] = F[b + 1];
        cv[3] = F[b + SX + 1];
        cv[4] = F[b + SZ];
        cv[5] = F[b + SZ + SX];
        cv[6] = F[b + SZ + 1];
        cv[7] = F[b + SZ + SX + 1];
        let px = 0,
          py = 0,
          pz = 0,
          n = 0;
        for (let e = EOFF[mask], ee = EOFF[mask + 1]; e < ee; e += 2) {
          const a = ECROSS[e],
            d = ECROSS[e + 1];
          const t = cv[a] / (cv[a] - cv[d]),
            ax = a & 1,
            ay = (a >> 1) & 1,
            az = (a >> 2) & 1;
          px += ax + ((d & 1) - ax) * t;
          py += ay + (((d >> 1) & 1) - ay) * t;
          pz += az + (((d >> 2) & 1) - az) * t;
          n++;
        }
        let gx = cv[1] + cv[3] + cv[5] + cv[7] - (cv[0] + cv[2] + cv[4] + cv[6]),
          gy = cv[2] + cv[3] + cv[6] + cv[7] - (cv[0] + cv[1] + cv[4] + cv[5]),
          gz = cv[4] + cv[5] + cv[6] + cv[7] - (cv[0] + cv[1] + cv[2] + cv[3]);
        if (y > 0 && y < NY - 2) {
          gx += 0.25 * (F[b + 2 * SX] + F[b + 2 * SX + 1 + SZ] - (F[b - SX] + F[b - SX + 1 + SZ]));
          gy += 0.25 * (F[b + 2] + F[b + 2 + SX + SZ] - (F[b - 1] + F[b - 1 + SX + SZ]));
          gz += 0.25 * (F[b + 2 * SZ] + F[b + 2 * SZ + 1 + SX] - (F[b - SZ] + F[b - SZ + 1 + SX]));
        }
        const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
        if (nv === cap) {
          cap *= 2;
          const V2 = new Float32Array(cap * VF);
          V2.set(V);
          V = V2;
          const U2 = new Int32Array(cap);
          U2.set(used);
          used = U2;
        }
        const o = nv * VF;
        V[o] = (gi + i + px / n) * h;
        V[o + 1] = (gk + y + py / n) * h;
        V[o + 2] = (gj + j + pz / n) * h;
        V[o + 3] = gx / gl;
        V[o + 4] = gy / gl;
        V[o + 5] = gz / gl;
        V[o + 9] = 100;
        used[nv] = b;
        vid[b] = nv++;
      }
    }
  const d2 = (a, b) => {
    a *= VF;
    b *= VF;
    const x = V[a] - V[b],
      y = V[a + 1] - V[b + 1],
      z = V[a + 2] - V[b + 2];
    return x * x + y * y + z * z;
  };
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (ni + 6 > I.length) {
      const I2 = new Uint32Array(I.length * 2);
      I2.set(I);
      I = I2;
    }
    if (flip) {
      const t = b;
      b = d;
      d = t;
    }
    if (d2(a, c) <= d2(b, d)) {
      I[ni++] = a;
      I[ni++] = b;
      I[ni++] = c;
      I[ni++] = a;
      I[ni++] = c;
      I[ni++] = d;
    } else {
      I[ni++] = a;
      I[ni++] = b;
      I[ni++] = d;
      I[ni++] = b;
      I[ni++] = c;
      I[ni++] = d;
    }
  };
  for (let j = M; j < M + NZ; j++)
    for (let i = M; i < M + NX; i++) {
      const col = j * S + i,
        base = col * NY;
      for (let y = Math.max(1, start[col]), e = stop[col]; y < e; y++) {
        const b = base + y,
          s0 = F[b] < 0;
        if (s0 !== F[b + SX] < 0) quad(vid[b - 1 - SZ], vid[b - SZ], vid[b], vid[b - 1], !s0);
        if (s0 !== F[b + 1] < 0) quad(vid[b - SX - SZ], vid[b - SX], vid[b], vid[b - SZ], !s0);
        if (s0 !== F[b + SZ] < 0) quad(vid[b - SX - 1], vid[b - 1], vid[b], vid[b - SX], !s0);
      }
    }
  for (let q = 0; q < nv; q++) vid[used[q]] = -1;
  return { V, I: I.slice(0, ni), nv };
}
