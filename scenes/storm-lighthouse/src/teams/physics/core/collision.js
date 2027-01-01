import { BVH, rayBox, boxD2, triClosest, triRay } from './bvh.js';
import { Heightfield } from './collide.js';

export const KIND = { NONE: 0, ROCK: 1, BUILT: 2, TURF: 3 };
export const KIND_NAMES = ['none', 'rock', 'built', 'turf'];

export function defaultMaterials() {
  const kind = new Uint8Array(256).fill(KIND.BUILT),
    solid = new Uint8Array(256).fill(1),
    paint = new Uint8Array(256).fill(1);
  for (let i = 0; i < 256; i++) {
    const m = i & 31;
    if (m === 0) kind[i] = KIND.ROCK;
    if (m === 9 || m === 10) kind[i] = KIND.TURF;
    if (m === 10 || m === 14 || m === 15) solid[i] = 0;
    if (m === 14 || m === 15) paint[i] = 0;
  }
  return { kind, solid, paint };
}

const I3 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const safeInv = (d) => 1 / (Math.abs(d) < 1e-20 ? (d < 0 ? -1e-20 : 1e-20) : d);
const tmp9 = new Float64Array(9),
  tmp3 = new Float64Array(3);

function invert(m) {
  const a = m[0],
    b = m[1],
    c = m[2],
    d = m[4],
    e = m[5],
    f = m[6],
    g = m[8],
    h = m[9],
    i = m[10];
  const A = e * i - f * h,
    B = f * g - d * i,
    C = d * h - e * g,
    det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-18) return null;
  const k = 1 / det;
  const r = [
    A * k,
    (c * h - b * i) * k,
    (b * f - c * e) * k,
    0,
    B * k,
    (a * i - c * g) * k,
    (c * d - a * f) * k,
    0,
    C * k,
    (b * g - a * h) * k,
    (a * e - b * d) * k,
    0,
  ];
  r[3] = -(r[0] * m[3] + r[1] * m[7] + r[2] * m[11]);
  r[7] = -(r[4] * m[3] + r[5] * m[7] + r[6] * m[11]);
  r[11] = -(r[8] * m[3] + r[9] * m[7] + r[10] * m[11]);
  r[12] = det;
  return r;
}

export function normalizeGrid(g) {
  if (g.ext !== undefined && g.n && !g.cell) {
    const cell = (2 * g.ext) / g.n;
    return {
      x0: -g.ext + cell / 2,
      z0: -g.ext + cell / 2,
      nx: g.n,
      nz: g.n,
      cell,
      heights: g.data,
      kinds: g.kinds,
      kind: g.kind,
      friction: g.friction,
      extend: g.extend,
    };
  }
  const nx = g.nx ?? g.n,
    nz = g.nz ?? g.n ?? nx,
    cell = g.cell ?? 1;
  if (g.kind && typeof g.kind === 'object') {
    const map = g.kindMap || [KIND.ROCK, KIND.BUILT, KIND.TURF],
      off = g.centered === false ? 0 : cell / 2;
    return {
      x0: (g.x0 ?? 0) + off,
      z0: (g.z0 ?? 0) + off,
      nx,
      nz,
      cell,
      heights: g.heights,
      kinds: Uint8Array.from(g.kind, (k) => kindId(map[k] ?? k)),
      friction: g.friction,
      extend: g.extend,
    };
  }
  return {
    x0: g.x0 ?? 0,
    z0: g.z0 ?? 0,
    nx,
    nz,
    cell: g.cell ?? 1,
    heights: g.heights ?? g.data ?? g.h,
    kinds: g.kinds,
    kind: g.kind,
    friction: g.friction,
    extend: g.extend,
  };
}
const kindId = (k) => (typeof k === 'string' ? (k === 'masonry' ? 2 : Math.max(0, KIND_NAMES.indexOf(k))) : k);

export class CollisionWorld {
  constructor(o = {}) {
    this.o = o;
    this.mat = defaultMaterials();
    if (o.materials)
      for (const [id, k] of Object.entries(o.materials)) {
        if (o.matMask !== false && id < 32) for (let i = +id; i < 256; i += 32) this.setMat(i, k);
        else this.setMat(+id, k);
      }
    else if (o.materialTable) this.mat = Object.assign(this.mat, o.materialTable);
    this.pending = [];
    this.skins = [];
    this.grids = [];
    this.names = [];
    this.minSize = o.minSize ?? 0.06;
    this.base = o.base || null;
    this.floor = o.floor || (o.collideBase ? this.base : null);
    this.fallback = o.fallback ?? -Infinity;
    this.friction = o.friction;
    this.built = false;
    this.grid = null;
    this.ray = { t: 0, point: [0, 0, 0], normal: [0, 1, 0], kind: 0, mat: 0, mesh: -1, name: '' };
    this.hit = { dist: 0, point: [0, 0, 0], normal: [0, 1, 0], kind: 0, mat: 0, mesh: -1, name: '' };
    this.stack = new Int32Array(256);
    this.stackD = new Float64Array(256);
    this.stack2 = new Int32Array(256);
    this.stackD2 = new Float64Array(256);
    this.q = new Float64Array(16);
    this.stats = { tris: 0, uniqueTris: 0, instances: 0, skipped: 0 };
    this.bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  }
  setMat(i, k) {
    if (k === null || k === undefined) {
      this.mat.solid[i] = 0;
      this.mat.paint[i] = 0;
      return;
    }
    this.mat.kind[i] = kindId(k);
    this.mat.solid[i] = 1;
    this.mat.paint[i] = 1;
  }
  addMeshes(world, o = {}) {
    const list = Array.isArray(world) ? world : world.meshes;
    for (const m of list) {
      if ((o.skip || this.o.skip)?.(m) || m.noCollide || (m.soft && !this.o.includeSoft)) {
        this.stats.skipped++;
        continue;
      }
      const g = m.geo;
      if (!g || !g.ni) continue;
      const inst = m.inst || null;
      if (inst && inst[15] && !this.o.includeSpinning) {
        this.stats.skipped++;
        continue;
      }
      if (inst && inst[14] && !this.o.includeSwaying && m.noHeight && m.shadow === false) {
        this.stats.skipped++;
        continue;
      }
      const b = g.b || new Uint8Array(g.buf || g.f.buffer, g.buf ? 0 : g.f.byteOffset);
      const s = g.s || new Int8Array(b.buffer, b.byteOffset, b.length);
      this.pending.push({
        f: g.f,
        stride: 8,
        nv: g.nv,
        idx: g.idx,
        ni: g.ni,
        bytes: b,
        nrm: s,
        inst,
        istride: 16,
        noHeight: !!m.noHeight,
        twoSided: !!m.doubleSided,
        name: m.name || '',
        kind: m.kind,
      });
    }
    this.built = false;
    return this;
  }
  addTriangles(src, o = {}) {
    const d = src.positions ? { ...o, ...src } : { ...o, positions: src };
    const stride = d.stride ?? 3,
      nv = Math.floor(d.positions.length / stride);
    let inst = d.instances || (d.transform ? d.transform : null),
      istride = d.instanceStride ?? 12;
    if (inst && typeof inst[0] !== 'number')
      inst = Float64Array.from(inst.flatMap((x) => Array.from(x.m || x).slice(0, (istride = 12))));
    this.pending.push({
      f: d.positions,
      stride,
      nv,
      idx: d.indices || null,
      ni: d.indices ? d.indices.length : nv,
      mats: d.materials,
      mat: d.mat ?? 1,
      kind: d.kind,
      inst,
      istride,
      noHeight: !!d.noHeight,
      twoSided: !!d.doubleSided,
      name: d.name || 'soup',
    });
    this.built = false;
    return this;
  }
  addHeightGrid(g) {
    const n = normalizeGrid(g),
      hf = new Heightfield({ ...n, extend: !!n.extend });
    hf.kinds = n.kinds || null;
    hf.kind = kindId(n.kind ?? KIND.ROCK);
    this.grids.push(hf);
    this.built = false;
    return this;
  }
  stow() {
    for (const p of this.pending) {
      if (!p.bytes || p.stowed || !p.nv) continue;
      const { f, idx, bytes, nrm, nv, ni } = p,
        U = new Int32Array(f.buffer, f.byteOffset, nv * 8),
        N = new Int32Array(nrm.buffer, nrm.byteOffset, nv * 8);
      const out = new Uint8Array(nv * 21 + ni * 5);
      let o = 0;
      for (let l = 0; l < 5; l++) {
        const A = l < 3 ? U : l === 3 ? N : idx,
          n = l < 4 ? nv : ni,
          st = l < 4 ? 8 : 1;
        for (let v = 0, k = l < 4 ? l : 0, q = 0; v < n; v++, k += st) {
          const x = A[k] | 0,
            d = (x - q) | 0;
          q = x;
          let z = ((d << 1) ^ (d >> 31)) >>> 0;
          while (z > 127) {
            out[o++] = (z & 127) | 128;
            z >>>= 7;
          }
          out[o++] = z;
        }
      }
      for (let v = 0; v < nv; v++) out[o++] = bytes[v * 32 + 24];
      p.stowed = out.slice(0, o);
      p.f = p.idx = p.bytes = p.nrm = null;
    }
  }
  unstow(p) {
    const { stowed: s, nv, ni } = p,
      buf = new ArrayBuffer(nv * 32),
      U = new Int32Array(buf),
      B = new Uint8Array(buf),
      I = new Uint32Array(ni);
    let o = 0;
    const get = () => {
      let z = 0,
        sh = 0,
        b;
      do {
        b = s[o++];
        z |= (b & 127) << sh;
        sh += 7;
      } while (b & 128);
      return (z >>> 1) ^ -(z & 1);
    };
    for (let l = 0; l < 4; l++) {
      let q = 0;
      for (let v = 0; v < nv; v++) U[v * 8 + l] = q = (q + get()) | 0;
    }
    for (let i = 0, q = 0; i < ni; i++) I[i] = q = (q + get()) | 0;
    for (let v = 0; v < nv; v++) B[v * 32 + 24] = s[o++];
    Object.assign(p, { f: new Float32Array(buf), idx: I, bytes: B, nrm: new Int8Array(buf), stowed: null });
  }
  build() {
    const t0 = performance.now();
    for (const p of this.pending) if (p.stowed) this.unstow(p);
    let cap = 0;
    for (const p of this.pending) cap += p.ni / 3 + 1;
    const T = new Float32Array(cap * 9),
      K = new Uint8Array(cap),
      M = new Uint8Array(cap),
      F = new Uint8Array(cap),
      G = new Int32Array(cap);
    let nt = 0;
    const shared = [];
    const emit = (p, gi, xf) => {
      const { f, stride: st, idx, bytes, nrm } = p,
        fixed = p.kind !== undefined ? kindId(p.kind) : -1;
      for (let t = 0; t + 2 < p.ni; t += 3) {
        const a = idx ? idx[t] : t,
          b = idx ? idx[t + 1] : t + 1,
          c = idx ? idx[t + 2] : t + 2;
        const m = bytes ? bytes[a * 32 + 24] : p.mats ? p.mats[(t / 3) | 0] : p.mat;
        if (fixed < 0 && !this.mat.solid[m]) continue;
        let oa = a * st,
          ob = b * st,
          oc = c * st;
        const ax = f[oa],
          ay = f[oa + 1],
          az = f[oa + 2];
        const ux = f[ob] - ax,
          uy = f[ob + 1] - ay,
          uz = f[ob + 2] - az,
          vx = f[oc] - ax,
          vy = f[oc + 1] - ay,
          vz = f[oc + 2] - az;
        const nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx;
        if (!(nx * nx + ny * ny + nz * nz > 1e-16)) continue;
        if (nrm) {
          const q = a * 32 + 12;
          if (nx * nrm[q] + ny * nrm[q + 1] + nz * nrm[q + 2] < 0) {
            const s = ob;
            ob = oc;
            oc = s;
          }
        }
        const o = nt * 9;
        if (xf) {
          T[o] = xf[0] * ax + xf[1] * ay + xf[2] * az + xf[3];
          T[o + 1] = xf[4] * ax + xf[5] * ay + xf[6] * az + xf[7];
          T[o + 2] = xf[8] * ax + xf[9] * ay + xf[10] * az + xf[11];
          let x = f[ob],
            y = f[ob + 1],
            z = f[ob + 2];
          T[o + 3] = xf[0] * x + xf[1] * y + xf[2] * z + xf[3];
          T[o + 4] = xf[4] * x + xf[5] * y + xf[6] * z + xf[7];
          T[o + 5] = xf[8] * x + xf[9] * y + xf[10] * z + xf[11];
          x = f[oc];
          y = f[oc + 1];
          z = f[oc + 2];
          T[o + 6] = xf[0] * x + xf[1] * y + xf[2] * z + xf[3];
          T[o + 7] = xf[4] * x + xf[5] * y + xf[6] * z + xf[7];
          T[o + 8] = xf[8] * x + xf[9] * y + xf[10] * z + xf[11];
        } else {
          T[o] = ax;
          T[o + 1] = ay;
          T[o + 2] = az;
          T[o + 3] = f[ob];
          T[o + 4] = f[ob + 1];
          T[o + 5] = f[ob + 2];
          T[o + 6] = f[oc];
          T[o + 7] = f[oc + 1];
          T[o + 8] = f[oc + 2];
        }
        K[nt] = fixed >= 0 ? fixed : this.mat.kind[m];
        M[nt] = m;
        F[nt] = (p.noHeight ? 1 : 0) | (p.twoSided ? 2 : 0);
        G[nt] = gi;
        nt++;
      }
    };
    this.names = [];
    this.skins = [];
    const ranges = [];
    for (let gi = 0; gi < this.pending.length; gi++) {
      const p = this.pending[gi];
      this.names.push(p.name);
      const cnt = p.inst ? Math.floor(p.inst.length / p.istride) : 0;
      if (!p.inst) {
        emit(p, gi, null);
        continue;
      }
      if (cnt === 1) {
        emit(p, gi, Array.from(p.inst.subarray ? p.inst.subarray(0, 12) : p.inst.slice(0, 12)));
        continue;
      }
      shared.push(gi);
    }
    if (nt) ranges.push({ s: 0, n: nt, list: [null], raster: 2 });
    for (const gi of shared) {
      const p = this.pending[gi],
        s = nt,
        cnt = Math.floor(p.inst.length / p.istride);
      emit(p, gi, null);
      if (nt === s) {
        if (p.bytes && this.mat.paint[p.bytes[24]]) this.skins.push(p);
        this.stats.skipped += cnt;
        continue;
      }
      const lo = [Infinity, Infinity, Infinity],
        hi = [-Infinity, -Infinity, -Infinity];
      for (let i = s * 9; i < nt * 9; i++) {
        const k = i % 3,
          v = T[i];
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
      const list = [],
        limit = this.o.minSize ?? (p.bytes ? this.minSize : 0);
      for (let q = 0; q < cnt; q++) {
        const o = q * p.istride,
          m = new Float64Array(12);
        for (let k = 0; k < 12; k++) m[k] = p.inst[o + k];
        const sc = Math.max(
          Math.sqrt(m[0] * m[0] + m[4] * m[4] + m[8] * m[8]) * (hi[0] - lo[0]),
          Math.sqrt(m[1] * m[1] + m[5] * m[5] + m[9] * m[9]) * (hi[1] - lo[1]),
          Math.sqrt(m[2] * m[2] + m[6] * m[6] + m[10] * m[10]) * (hi[2] - lo[2]),
        );
        if (sc < limit) {
          this.stats.skipped++;
          continue;
        }
        list.push(m);
      }
      const raster = !p.noHeight ? 1 : K[s] === KIND.TURF ? 2 : 0;
      ranges.push({ s, n: nt - s, list, raster });
    }
    const bb = new Float32Array(nt * 6);
    for (let i = 0; i < nt; i++)
      for (let k = 0; k < 3; k++) {
        const a = T[i * 9 + k],
          b = T[i * 9 + 3 + k],
          c = T[i * 9 + 6 + k];
        const l = a < b ? (a < c ? a : c) : b < c ? b : c,
          h = a > b ? (a > c ? a : c) : b > c ? b : c;
        bb[i * 6 + k] = l;
        bb[i * 6 + 3 + k] = h;
      }
    const bvh = (this.bvh = BVH.create(nt, 6));
    for (const r of ranges) r.root = bvh.build(bb, r.s, r.n);
    this.T = new Float32Array(nt * 9);
    this.K = new Uint8Array(nt);
    this.M = new Uint8Array(nt);
    this.F = new Uint8Array(nt);
    this.G = new Int32Array(nt);
    for (let i = 0; i < nt; i++) {
      const j = bvh.order[i];
      for (let k = 0; k < 9; k++) this.T[i * 9 + k] = T[j * 9 + k];
      this.K[i] = K[j];
      this.M[i] = M[j];
      this.F[i] = F[j];
      this.G[i] = G[j];
    }
    bvh.sc = bvh.kk = null;
    let ni = 0;
    for (const r of ranges) ni += r.list.length;
    this.I = new Float64Array(ni * 28);
    this.IR = new Int32Array(ni);
    this.IS = new Int32Array(ni * 3);
    const ib = new Float32Array(ni * 6);
    let n = 0,
      total = 0;
    for (const r of ranges)
      for (const m0 of r.list) {
        const m = m0 || I3,
          inv = invert(m);
        if (!inv) continue;
        const o = n * 28;
        this.I.set(m, o);
        for (let k = 0; k < 12; k++) this.I[o + 12 + k] = inv[k];
        const s0 = len3(m[0], m[4], m[8]),
          s1 = len3(m[1], m[5], m[9]),
          s2 = len3(m[2], m[6], m[10]);
        this.I[o + 24] = Math.min(s0, s1, s2);
        this.I[o + 25] = Math.max(s0, s1, s2);
        this.I[o + 26] = m0 ? 0 : 1;
        this.I[o + 27] = inv[12] < 0 ? -1 : 1;
        this.IR[n] = r.root;
        this.IS[n * 3] = r.s;
        this.IS[n * 3 + 1] = r.s + r.n;
        this.IS[n * 3 + 2] = r.raster;
        total += r.n;
        const B = bvh.B,
          b = r.root * 6;
        for (let k = 0; k < 3; k++) {
          let c = m[k * 4 + 3],
            e = 0;
          for (let j = 0; j < 3; j++) {
            c += m[k * 4 + j] * 0.5 * (B[b + j] + B[b + 3 + j]);
            e += Math.abs(m[k * 4 + j]) * 0.5 * (B[b + 3 + j] - B[b + j]);
          }
          ib[n * 6 + k] = c - e - 1e-4;
          ib[n * 6 + 3 + k] = c + e + 1e-4;
        }
        n++;
      }
    this.ni = n;
    this.tlas = BVH.create(n, 2);
    if (n) this.tlas.build(ib, 0, n);
    const mn = [Infinity, Infinity, Infinity],
      mx = [-Infinity, -Infinity, -Infinity];
    if (n)
      for (let k = 0; k < 3; k++) {
        mn[k] = this.tlas.B[k];
        mx[k] = this.tlas.B[k + 3];
      }
    for (const g of this.grids) {
      mn[0] = Math.min(mn[0], g.x0);
      mn[2] = Math.min(mn[2], g.z0);
      mx[0] = Math.max(mx[0], g.x1);
      mx[2] = Math.max(mx[2], g.z1);
      mx[1] = Math.max(mx[1], g.max);
    }
    this.bounds = { min: mn, max: mx };
    this.cell = this.o.cell ?? 0.25;
    this.max = mx[1];
    this.stats.tris = total;
    this.stats.uniqueTris = nt;
    this.stats.instances = n;
    this.built = true;
    this.grid = this.makeGrid({ cell: this.cell });
    if (!isFinite(mn[1])) {
      let l = Infinity;
      for (const v of this.grid.heights) if (v < l && isFinite(v)) l = v;
      mn[1] = isFinite(l) ? l : 0;
    }
    this.stats.buildMs = performance.now() - t0;
    return this;
  }
  maxIn() {
    return this.max;
  }
  makeGrid(o = {}) {
    const { min, max } = this.bounds;
    if (!isFinite(min[0]) && o.x0 === undefined)
      return {
        x0: 0,
        z0: 0,
        nx: 2,
        nz: 2,
        cell: 1,
        heights: new Float32Array(4).fill(o.fill ?? this.fallbackFinite()),
        kinds: new Uint8Array(4),
        valid: new Uint8Array(4),
      };
    let x0 = o.x0 ?? min[0],
      z0 = o.z0 ?? min[2],
      cell = o.cell ?? 0.25;
    const w = (o.x1 ?? max[0]) - x0,
      d = (o.z1 ?? max[2]) - z0;
    const maxCells = o.maxCells ?? this.o.maxCells ?? 1024 * 1024;
    if (!o.nx && !o.fixedCell && (w / cell) * (d / cell) > maxCells) cell = Math.sqrt((w * d) / maxCells);
    if (o.x0 === undefined && this.grids.length === 1 && !this.ni && !o.fixedCell) {
      const g = this.grids[0];
      x0 = g.x0;
      z0 = g.z0;
      cell = g.cell;
    }
    const only = o.x0 === undefined && this.grids.length === 1 && !this.ni && !o.fixedCell ? this.grids[0] : null;
    const nx = o.nx ?? (only ? only.nx : Math.max(2, Math.ceil(w / cell) + 1)),
      nz = o.nz ?? (only ? only.nz : Math.max(2, Math.ceil(d / cell) + 1));
    const H = new Float32Array(nx * nz).fill(-Infinity),
      KD = new Uint8Array(nx * nz),
      inv = 1 / cell;
    for (const g of this.grids)
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          const x = x0 + i * cell,
            z = z0 + j * cell;
          if (!g.has(x, z)) continue;
          const h = g.sample(x, z),
            c = i + nx * j;
          if (h > H[c]) {
            H[c] = h;
            KD[c] = gridKind(g, x, z);
          }
        }
    const g0 = { H, KD, x0, z0, inv, nx, nz, top: o.ceiling ?? Infinity, all: !!o.includeNoHeight };
    const T9 = new Float64Array(9);
    if (this.ni) {
      const I = this.I;
      for (let pass = 0; pass < 2; pass++)
        for (let n = 0; n < this.ni; n++) {
          const o28 = n * 28,
            fl0 = this.IS[n * 3 + 2];
          if ((!fl0 && !g0.all) || (pass === 1 && (!(fl0 & 2) || g0.all))) continue;
          const id = I[o28 + 26] === 1;
          for (let t = this.IS[n * 3], e = this.IS[n * 3 + 1]; t < e; t++) {
            const kd = this.K[t],
              skin = this.F[t] & 1 && !g0.all ? 1 : 0;
            if (skin !== pass || (skin && kd !== KIND.TURF)) continue;
            if (id) raster(g0, this.T, t * 9, kd, skin);
            else raster(g0, this.worldTri(o28, t, T9), 0, kd, skin);
          }
        }
    }
    for (const p of this.skins) {
      const kd = this.mat.kind[p.bytes[24]];
      for (let q = 0; q + 11 < p.inst.length; q += p.istride) {
        const i = Math.round((p.inst[q + 3] - x0) * inv),
          j = Math.round((p.inst[q + 11] - z0) * inv),
          y = p.inst[q + 7];
        if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
        const c = i + nx * j;
        if (Math.abs(H[c] - y) < 1.0) KD[c] = kd;
      }
    }
    const valid = new Uint8Array(nx * nz),
      fill = o.fill ?? this.fallbackFinite();
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const c = i + nx * j,
          b = this.base ? this.base(x0 + i * cell, z0 + j * cell) : -Infinity;
        if (H[c] > -Infinity && H[c] >= b - (this.o.baseSlack ?? 0.75)) {
          valid[c] = 1;
          continue;
        }
        if (this.base) {
          H[c] = b;
          KD[c] = kindId(this.o.baseKind ?? KIND.ROCK);
        } else {
          H[c] = fill;
          KD[c] = 0;
        }
        if (this.o.kindHint && KD[c] === KIND.ROCK) {
          const k = this.o.kindHint(x0 + i * cell, z0 + j * cell);
          KD[c] =
            typeof k === 'string' ? kindId(k) || 1 : k === 2 ? KIND.TURF : k === 1 && !valid[c] ? KIND.BUILT : KD[c];
        }
      }
    return { x0, z0, nx, nz, cell, heights: H, kinds: KD, valid };
  }
  fallbackFinite() {
    return isFinite(this.fallback) ? this.fallback : -1000;
  }
  worldTri(o, t, out) {
    const I = this.I,
      T = this.T;
    for (let v = 0; v < 9; v += 3) {
      const x = T[t * 9 + v],
        y = T[t * 9 + v + 1],
        z = T[t * 9 + v + 2];
      out[v] = I[o] * x + I[o + 1] * y + I[o + 2] * z + I[o + 3];
      out[v + 1] = I[o + 4] * x + I[o + 5] * y + I[o + 6] * z + I[o + 7];
      out[v + 2] = I[o + 8] * x + I[o + 9] * y + I[o + 10] * z + I[o + 11];
    }
    return out;
  }
  heightAt(x, z) {
    if (!this.built) this.build();
    const g = this.grid,
      nx = g.nx,
      fx = (x - g.x0) / g.cell,
      fz = (z - g.z0) / g.cell;
    if (!(fx >= 0 && fz >= 0 && fx <= nx - 1 && fz <= g.nz - 1)) return this.base ? this.base(x, z) : this.fallback;
    let i = fx | 0,
      j = fz | 0;
    if (i > nx - 2) i = nx - 2;
    if (j > g.nz - 2) j = g.nz - 2;
    const u = fx - i,
      v = fz - j,
      o = i + nx * j,
      H = g.heights;
    const a = H[o],
      b = H[o + 1],
      c = H[o + nx],
      d = H[o + nx + 1];
    const lo = Math.min(a, b, c, d),
      hi = Math.max(a, b, c, d),
      r = u < 0.5 ? (v < 0.5 ? o : o + nx) : v < 0.5 ? o + 1 : o + nx + 1;
    if (!g.kinds[r] && !this.base) return this.fallback;
    if (hi - lo > 3 * g.cell) return H[r];
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }
  surfaceBelow(x, z, yMax = Infinity, out) {
    const y = isFinite(yMax) ? yMax : this.max + 1;
    const h = this.raycast(x, y, z, 0, -1, 0, Infinity, out || this.ray);
    return h ? h.point[1] : this.fallback;
  }
  kindAt(x, z) {
    if (!this.built) this.build();
    const g = this.grid,
      i = Math.round((x - g.x0) / g.cell),
      j = Math.round((z - g.z0) / g.cell);
    if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return this.base ? KIND.ROCK : 0;
    return g.kinds[i + g.nx * j];
  }
  normalAt(x, z, out = [0, 1, 0]) {
    const e = this.grid.cell,
      c = this.heightAt(x, z);
    let a = this.heightAt(x - e, z),
      b = this.heightAt(x + e, z),
      d = this.heightAt(x, z - e),
      f = this.heightAt(x, z + e);
    if (!(Math.abs(a - c) < 4 * e)) a = c;
    if (!(Math.abs(b - c) < 4 * e)) b = c;
    if (!(Math.abs(d - c) < 4 * e)) d = c;
    if (!(Math.abs(f - c) < 4 * e)) f = c;
    const gx = (b - a) / (2 * e) || 0,
      gz = (f - d) / (2 * e) || 0,
      l = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
    out[0] = -gx * l;
    out[1] = l;
    out[2] = -gz * l;
    return out;
  }
  raycast(ox, oy, oz, dx, dy, dz, maxDist = Infinity, out) {
    if (typeof ox !== 'number') return this.raycast(ox[0], ox[1], ox[2], oy[0], oy[1], oy[2], oz ?? Infinity, dx);
    if (!this.built) this.build();
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!l) return null;
    dx /= l;
    dy /= l;
    dz /= l;
    let best = maxDist,
      bt = -1,
      bi = -1;
    if (this.ni) {
      const ix = safeInv(dx),
        iy = safeInv(dy),
        iz = safeInv(dz),
        tl = this.tlas,
        B = tl.B,
        N = tl.N,
        S = this.stack2,
        I = this.I;
      let sp = 0;
      S[sp++] = 0;
      while (sp) {
        const n = S[--sp];
        if (rayBox(B, n * 6, ox, oy, oz, ix, iy, iz, best) === Infinity) continue;
        const a = N[n * 2],
          c = N[n * 2 + 1];
        if (!c) {
          const t0 = rayBox(B, a * 6, ox, oy, oz, ix, iy, iz, best),
            t1 = rayBox(B, a * 6 + 6, ox, oy, oz, ix, iy, iz, best);
          if (t0 < t1) {
            if (t1 < Infinity) S[sp++] = a + 1;
            if (t0 < Infinity) S[sp++] = a;
          } else {
            if (t0 < Infinity) S[sp++] = a;
            if (t1 < Infinity) S[sp++] = a + 1;
          }
          continue;
        }
        for (let k = a; k < a + c; k++) {
          const ii = tl.order[k],
            o = ii * 28 + 12;
          let rox = ox,
            roy = oy,
            roz = oz,
            rdx = dx,
            rdy = dy,
            rdz = dz,
            jx = ix,
            jy = iy,
            jz = iz;
          if (!I[o + 14]) {
            rox = I[o] * ox + I[o + 1] * oy + I[o + 2] * oz + I[o + 3];
            roy = I[o + 4] * ox + I[o + 5] * oy + I[o + 6] * oz + I[o + 7];
            roz = I[o + 8] * ox + I[o + 9] * oy + I[o + 10] * oz + I[o + 11];
            rdx = I[o] * dx + I[o + 1] * dy + I[o + 2] * dz;
            rdy = I[o + 4] * dx + I[o + 5] * dy + I[o + 6] * dz;
            rdz = I[o + 8] * dx + I[o + 9] * dy + I[o + 10] * dz;
            jx = safeInv(rdx);
            jy = safeInv(rdy);
            jz = safeInv(rdz);
          }
          const b = this.bvh.B,
            m = this.bvh.N,
            S1 = this.stack;
          let p = 0;
          S1[p++] = this.IR[ii];
          while (p) {
            const nn = S1[--p];
            if (rayBox(b, nn * 6, rox, roy, roz, jx, jy, jz, best) === Infinity) continue;
            const aa = m[nn * 2],
              cc = m[nn * 2 + 1];
            if (!cc) {
              const t0 = rayBox(b, aa * 6, rox, roy, roz, jx, jy, jz, best),
                t1 = rayBox(b, aa * 6 + 6, rox, roy, roz, jx, jy, jz, best);
              if (t0 < t1) {
                if (t1 < Infinity) S1[p++] = aa + 1;
                if (t0 < Infinity) S1[p++] = aa;
              } else {
                if (t0 < Infinity) S1[p++] = aa;
                if (t1 < Infinity) S1[p++] = aa + 1;
              }
              continue;
            }
            for (let t = aa; t < aa + cc; t++) {
              const h = triRay(this.T, t * 9, rox, roy, roz, rdx, rdy, rdz);
              if (h <= best && h < Infinity) {
                best = h;
                bt = t;
                bi = ii;
              }
            }
          }
        }
      }
    }
    let r = out;
    if (!r) r = { t: 0, point: [0, 0, 0], normal: [0, 1, 0], kind: 0, mat: 0, mesh: -1, name: '' };
    if (bt >= 0) {
      const T = this.T,
        q = bt * 9,
        o = bi * 28 + 12,
        I = this.I;
      const ux = T[q + 3] - T[q],
        uy = T[q + 4] - T[q + 1],
        uz = T[q + 5] - T[q + 2],
        vx = T[q + 6] - T[q],
        vy = T[q + 7] - T[q + 1],
        vz = T[q + 8] - T[q + 2];
      const fx = uy * vz - uz * vy,
        fy = uz * vx - ux * vz,
        fz = ux * vy - uy * vx;
      let nx = I[o] * fx + I[o + 4] * fy + I[o + 8] * fz,
        ny = I[o + 1] * fx + I[o + 5] * fy + I[o + 9] * fz,
        nz = I[o + 2] * fx + I[o + 6] * fy + I[o + 10] * fz;
      let s = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      r.back = nx * dx + ny * dy + nz * dz > 0;
      if (r.back) s = -s;
      r.normal[0] = nx * s;
      r.normal[1] = ny * s;
      r.normal[2] = nz * s;
      r.kind = this.K[bt];
      r.mat = this.M[bt];
      r.mesh = this.G[bt];
      r.name = this.names[r.mesh];
    }
    let hitAny = bt >= 0;
    for (const g of this.grids) {
      const h = gridRay(g, ox, oy, oz, dx, dy, dz, best);
      if (h < best) {
        best = h;
        hitAny = true;
        const x = ox + dx * h,
          z = oz + dz * h;
        g.sample(x, z);
        const s = 1 / Math.sqrt(g.gx * g.gx + 1 + g.gz * g.gz);
        r.normal[0] = -g.gx * s;
        r.normal[1] = s;
        r.normal[2] = -g.gz * s;
        r.kind = gridKind(g, x, z);
        r.mat = -1;
        r.mesh = -1;
        r.name = 'grid';
        r.back = false;
      }
    }
    if (!hitAny && this.floor && dy < -0.2) {
      let h = Math.max(0, (this.floor(ox, oz) - oy) / dy);
      for (let i = 0; i < 4; i++) h = Math.max(0, (this.floor(ox + dx * h, oz + dz * h) - oy) / dy);
      const x = ox + dx * h,
        z = oz + dz * h;
      if (h <= maxDist && !this.covered(x, z)) {
        best = h;
        hitAny = true;
        r.normal[0] = 0;
        r.normal[1] = 1;
        r.normal[2] = 0;
        r.kind = KIND.ROCK;
        r.mat = -1;
        r.mesh = -1;
        r.name = 'floor';
        r.back = false;
      }
    }
    if (!hitAny) return null;
    r.t = best;
    r.point[0] = ox + dx * best;
    r.point[1] = oy + dy * best;
    r.point[2] = oz + dz * best;
    return r;
  }
  nearest(x, y, z, maxD) {
    const q = this.q;
    let best = maxD * maxD,
      bt = -1,
      bi = -1,
      fx = 0,
      fy = 0,
      fz = 0,
      sk = 0;
    if (this.ni) {
      const tl = this.tlas,
        B = tl.B,
        N = tl.N,
        S = this.stack2,
        D = this.stackD2,
        I = this.I,
        b = this.bvh.B,
        m = this.bvh.N,
        S1 = this.stack,
        D1 = this.stackD;
      let sp = 0;
      S[0] = 0;
      D[sp++] = boxD2(B, 0, x, y, z);
      const eps = 1e-7;
      while (sp) {
        sp--;
        if (D[sp] > best + eps) continue;
        const n = S[sp],
          a = N[n * 2],
          c = N[n * 2 + 1];
        if (!c) {
          const d0 = boxD2(B, a * 6, x, y, z),
            d1 = boxD2(B, a * 6 + 6, x, y, z);
          if (d0 < d1) {
            if (d1 <= best + eps) {
              S[sp] = a + 1;
              D[sp++] = d1;
            }
            if (d0 <= best + eps) {
              S[sp] = a;
              D[sp++] = d0;
            }
          } else {
            if (d0 <= best + eps) {
              S[sp] = a;
              D[sp++] = d0;
            }
            if (d1 <= best + eps) {
              S[sp] = a + 1;
              D[sp++] = d1;
            }
          }
          continue;
        }
        for (let k = a; k < a + c; k++) {
          const ii = tl.order[k],
            o = ii * 28,
            id = I[o + 26] === 1;
          let lx = x,
            ly = y,
            lz = z,
            sc2 = 1;
          if (!id) {
            const v = o + 12;
            lx = I[v] * x + I[v + 1] * y + I[v + 2] * z + I[v + 3];
            ly = I[v + 4] * x + I[v + 5] * y + I[v + 6] * z + I[v + 7];
            lz = I[v + 8] * x + I[v + 9] * y + I[v + 10] * z + I[v + 11];
            sc2 = I[o + 24] * I[o + 24];
          }
          const root = this.IR[ii];
          let p = 0;
          S1[0] = root;
          D1[p++] = boxD2(b, root * 6, lx, ly, lz) * sc2;
          while (p) {
            p--;
            if (D1[p] > best + eps) continue;
            const nn = S1[p],
              aa = m[nn * 2],
              cc = m[nn * 2 + 1];
            if (!cc) {
              const d0 = boxD2(b, aa * 6, lx, ly, lz) * sc2,
                d1 = boxD2(b, aa * 6 + 6, lx, ly, lz) * sc2;
              if (d0 < d1) {
                if (d1 <= best + eps) {
                  S1[p] = aa + 1;
                  D1[p++] = d1;
                }
                if (d0 <= best + eps) {
                  S1[p] = aa;
                  D1[p++] = d0;
                }
              } else {
                if (d0 <= best + eps) {
                  S1[p] = aa;
                  D1[p++] = d0;
                }
                if (d1 <= best + eps) {
                  S1[p] = aa + 1;
                  D1[p++] = d1;
                }
              }
              continue;
            }
            for (let t = aa; t < aa + cc; t++) {
              const T = id ? this.T : this.worldTri(o, t, tmp9),
                w = id ? t * 9 : 0;
              const d = triClosest(T, w, x, y, z, tmp3, 0);
              if (d > best + eps) continue;
              if (bt < 0 && d >= best) continue;
              const ux = T[w + 3] - T[w],
                uy = T[w + 4] - T[w + 1],
                uz = T[w + 5] - T[w + 2],
                vx = T[w + 6] - T[w],
                vy = T[w + 7] - T[w + 1],
                vz = T[w + 8] - T[w + 2];
              let nx = uy * vz - uz * vy,
                ny = uz * vx - ux * vz,
                nz = ux * vy - uy * vx;
              const s = I[o + 27] / Math.sqrt(nx * nx + ny * ny + nz * nz);
              nx *= s;
              ny *= s;
              nz *= s;
              const al = Math.abs(nx * (x - tmp3[0]) + ny * (y - tmp3[1]) + nz * (z - tmp3[2]));
              if (bt >= 0 && d >= best - eps) {
                if (Math.abs(tmp3[0] - q[1]) + Math.abs(tmp3[1] - q[2]) + Math.abs(tmp3[2] - q[3]) > 1e-5) {
                  if (d >= best) continue;
                  best = d;
                } else {
                  if (al <= sk) continue;
                  if (d < best) best = d;
                }
              } else best = d;
              bt = t;
              bi = ii;
              sk = al;
              fx = nx;
              fy = ny;
              fz = nz;
              q[1] = tmp3[0];
              q[2] = tmp3[1];
              q[3] = tmp3[2];
            }
          }
        }
      }
    }
    if (bt >= 0) {
      const d = Math.sqrt(best),
        dx = x - q[1],
        dy = y - q[2],
        dz = z - q[3];
      const side = dx * fx + dy * fy + dz * fz < 0 && !(this.F[bt] & 2) ? -1 : 1;
      if (d > 1e-7) {
        q[4] = (side * dx) / d;
        q[5] = (side * dy) / d;
        q[6] = (side * dz) / d;
      } else {
        q[4] = fx;
        q[5] = fy;
        q[6] = fz;
      }
      q[0] = side * d;
      q[7] = this.K[bt];
    }
    for (let gi = 0; gi < this.grids.length; gi++) {
      const g = this.grids[gi];
      if (!g.has(x, z) || y > g.max + maxD) continue;
      const H = g.sample(x, z),
        ny = 1 / Math.sqrt(1 + g.gx * g.gx + g.gz * g.gz),
        gap = y - H,
        d = gap > 0 ? gap * ny : gap;
      if (d > maxD || (bt !== -1 && d >= q[0])) continue;
      best = d * d;
      bt = -2;
      q[0] = d;
      q[4] = -g.gx * ny;
      q[5] = ny;
      q[6] = -g.gz * ny;
      q[1] = x - q[4] * d;
      q[2] = y - ny * d;
      q[3] = z - q[6] * d;
      q[7] = gridKind(g, x, z);
    }
    if (this.floor && !this.covered(x, z)) {
      const H = this.floor(x, z),
        d = y - H;
      if (d <= maxD && (bt === -1 || d < q[0])) {
        bt = -2;
        q[0] = d;
        q[1] = x;
        q[2] = H;
        q[3] = z;
        q[4] = 0;
        q[5] = 1;
        q[6] = 0;
        q[7] = KIND.ROCK;
      }
    }
    return bt;
  }
  covered(x, z) {
    const g = this.grid,
      i = Math.round((x - g.x0) / g.cell),
      j = Math.round((z - g.z0) / g.cell);
    return i >= 0 && j >= 0 && i < g.nx && j < g.nz && g.valid[i + g.nx * j] === 1;
  }
  closestPoint(x, y, z, maxDist = 50, out) {
    if (typeof x !== 'number') return this.closestPoint(x[0], x[1], x[2], y ?? 50, z);
    if (!this.built) this.build();
    const t = this.nearest(x, y, z, maxDist);
    if (t === -1) return null;
    const r = out || { dist: 0, point: [0, 0, 0], normal: [0, 1, 0], kind: 0, mat: 0, mesh: -1, name: '' },
      q = this.q;
    r.dist = q[0];
    r.point[0] = q[1];
    r.point[1] = q[2];
    r.point[2] = q[3];
    r.normal[0] = q[4];
    r.normal[1] = q[5];
    r.normal[2] = q[6];
    r.kind = q[7];
    r.mat = t >= 0 ? this.M[t] : -1;
    r.mesh = t >= 0 ? this.G[t] : -1;
    r.name = t >= 0 ? this.names[this.G[t]] : 'grid';
    return r;
  }
  sdf(x, y, z, maxDist = 4) {
    if (!this.built) this.build();
    const t = this.nearest(x, y, z, maxDist);
    if (t !== -1) return Math.max(-maxDist, Math.min(maxDist, this.q[0]));
    return this.ni && y < this.heightAt(x, z) && this.insideDeep(x, y, z) ? -maxDist : maxDist;
  }
  insideDeep(x, y, z) {
    const r = this.raycast(x, y, z, 0, 1, 0, Infinity, this.ray);
    return !!r && r.back;
  }
  sphere(x, y, z, r, out) {
    const h = this.closestPoint(x, y, z, r, out || this.tmpHit());
    if (!h || h.dist >= r) return null;
    h.depth = r - h.dist;
    return h;
  }
  tmpHit() {
    return { dist: 0, point: [0, 0, 0], normal: [0, 1, 0], kind: 0, mat: 0, mesh: -1, name: '' };
  }
  sweepSphere(o, r, dir, maxDist = 100, out) {
    const l = Math.hypot(dir[0], dir[1], dir[2]) || 1,
      dx = dir[0] / l,
      dy = dir[1] / l,
      dz = dir[2] / l;
    let t = 0;
    const look = Math.max(r * 2, Math.min(maxDist, 8));
    for (let i = 0; i < 128; i++) {
      const x = o[0] + dx * t,
        y = o[1] + dy * t,
        z = o[2] + dz * t;
      const h = this.nearest(x, y, z, r + look),
        d = h === -1 ? r + look : this.q[0];
      if (d < r + 1e-3) {
        const c = this.closestPoint(x, y, z, r + 2e-3 + 1e-3, out || this.tmpHit());
        c.t = t;
        return c;
      }
      t += d - r;
      if (t > maxDist) return null;
    }
    return null;
  }
  gather(x, y, z, R, out, max = 3) {
    let cnt = 0;
    const R2 = R * R;
    for (let i = 0; i < max; i++) out[i * 7 + 6] = Infinity;
    const add = (px, py, pz, nx, ny, nz, d) => {
      let slot = -1;
      for (let i = 0; i < cnt; i++) {
        const w = i * 7;
        if (out[w + 3] * nx + out[w + 4] * ny + out[w + 5] * nz > 0.8) {
          if (d >= out[w + 6]) return;
          slot = i;
          break;
        }
      }
      if (slot < 0) {
        if (cnt < max) slot = cnt++;
        else {
          let worst = 0;
          for (let i = 1; i < cnt; i++) if (out[i * 7 + 6] > out[worst * 7 + 6]) worst = i;
          if (d >= out[worst * 7 + 6]) return;
          slot = worst;
        }
      }
      const w = slot * 7;
      out[w] = px;
      out[w + 1] = py;
      out[w + 2] = pz;
      out[w + 3] = nx;
      out[w + 4] = ny;
      out[w + 5] = nz;
      out[w + 6] = d;
    };
    if (this.floor && !this.covered(x, z)) {
      const H = this.floor(x, z);
      if (y - H < R) add(x, H, z, 0, 1, 0, y - H);
    }
    for (let gi = 0; gi < this.grids.length; gi++) {
      const g = this.grids[gi];
      if (!g.has(x, z)) continue;
      const H = g.sample(x, z),
        ny = 1 / Math.sqrt(1 + g.gx * g.gx + g.gz * g.gz),
        d = y > H ? (y - H) * ny : y - H;
      if (d < R) add(x + g.gx * ny * d, y - ny * d, z + g.gz * ny * d, -g.gx * ny, ny, -g.gz * ny, d);
    }
    if (!this.ni) return cnt;
    const prim = this.nearest(x, y, z, R);
    if (prim === -1) return cnt;
    if (prim >= 0) {
      const q = this.q;
      add(q[1], q[2], q[3], q[4], q[5], q[6], q[0]);
      if (q[0] < 0) return cnt;
    }
    if (max === 1) return cnt;
    const tl = this.tlas,
      B = tl.B,
      N = tl.N,
      S = this.stack2,
      I = this.I,
      b = this.bvh.B,
      m = this.bvh.N,
      S1 = this.stack;
    if (boxD2(B, 0, x, y, z) > R2) return cnt;
    let sp = 0,
      budget = 600;
    S[sp++] = 0;
    while (sp && budget > 0) {
      const n = S[--sp],
        a = N[n * 2],
        c = N[n * 2 + 1];
      if (!c) {
        if (boxD2(B, a * 6, x, y, z) < R2) S[sp++] = a;
        if (boxD2(B, a * 6 + 6, x, y, z) < R2) S[sp++] = a + 1;
        continue;
      }
      for (let k = a; k < a + c; k++) {
        const ii = tl.order[k],
          o = ii * 28,
          id = I[o + 26] === 1;
        let lx = x,
          ly = y,
          lz = z,
          lr2 = R2;
        if (!id) {
          const v = o + 12;
          lx = I[v] * x + I[v + 1] * y + I[v + 2] * z + I[v + 3];
          ly = I[v + 4] * x + I[v + 5] * y + I[v + 6] * z + I[v + 7];
          lz = I[v + 8] * x + I[v + 9] * y + I[v + 10] * z + I[v + 11];
          lr2 = R2 / (I[o + 24] * I[o + 24]);
        }
        let p = 0;
        S1[p++] = this.IR[ii];
        while (p && budget > 0) {
          const nn = S1[--p];
          if (boxD2(b, nn * 6, lx, ly, lz) >= lr2) continue;
          const aa = m[nn * 2],
            cc = m[nn * 2 + 1];
          if (!cc) {
            S1[p++] = aa;
            S1[p++] = aa + 1;
            continue;
          }
          for (let t = aa; t < aa + cc; t++) {
            budget--;
            const T = id ? this.T : this.worldTri(o, t, tmp9),
              w = id ? t * 9 : 0;
            const d2 = triClosest(T, w, x, y, z, tmp3, 0);
            if (d2 >= R2 || d2 < 1e-12) continue;
            const d = Math.sqrt(d2),
              nx = (x - tmp3[0]) / d,
              ny = (y - tmp3[1]) / d,
              nz = (z - tmp3[2]) / d;
            const ux = T[w + 3] - T[w],
              uy = T[w + 4] - T[w + 1],
              uz = T[w + 5] - T[w + 2],
              vx = T[w + 6] - T[w],
              vy = T[w + 7] - T[w + 1],
              vz = T[w + 8] - T[w + 2];
            if (
              !(this.F[t] & 2) &&
              I[o + 27] * ((uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz) <= 0
            )
              continue;
            add(tmp3[0], tmp3[1], tmp3[2], nx, ny, nz, d);
          }
        }
      }
    }
    return cnt;
  }
  overlaps(x0, y0, z0, x1, y1, z1) {
    for (const g of this.grids) if (y0 <= g.maxIn(x0, z0, x1, z1)) return true;
    if (this.floor) {
      const x = 0.5 * (x0 + x1),
        z = 0.5 * (z0 + z1);
      if (!this.covered(x, z) && y0 <= this.floor(x, z)) return true;
    }
    if (!this.ni) return false;
    const test = (B, o) =>
      B[o] <= x1 && B[o + 3] >= x0 && B[o + 1] <= y1 && B[o + 4] >= y0 && B[o + 2] <= z1 && B[o + 5] >= z0;
    const tl = this.tlas,
      S = this.stack2;
    let sp = 0;
    S[sp++] = 0;
    while (sp) {
      const n = S[--sp];
      if (!test(tl.B, n * 6)) continue;
      const a = tl.N[n * 2],
        c = tl.N[n * 2 + 1];
      if (!c) {
        S[sp++] = a;
        S[sp++] = a + 1;
        continue;
      }
      for (let k = a; k < a + c; k++) {
        const ii = tl.order[k];
        if (!this.I[ii * 28 + 26]) return true;
        const S1 = this.stack,
          B = this.bvh.B,
          N = this.bvh.N;
        let p = 0,
          guard = 0;
        S1[p++] = this.IR[ii];
        while (p) {
          const nn = S1[--p];
          if (!test(B, nn * 6)) continue;
          if (N[nn * 2 + 1] || ++guard > 64) return true;
          S1[p++] = N[nn * 2];
          S1[p++] = N[nn * 2] + 1;
        }
      }
    }
    return false;
  }
  exportHeightfield(o = {}) {
    if (!this.built) this.build();
    const custom = ['x0', 'z0', 'x1', 'z1', 'cell', 'nx', 'nz', 'fill', 'ceiling', 'includeNoHeight'].some(
      (k) => o[k] !== undefined,
    );
    const g = custom ? this.makeGrid(o) : this.grid;
    const n = g.nx * g.nz,
      fill = o.fill ?? (isFinite(this.fallback) ? this.fallback : -100);
    const heights = new Float32Array(n);
    let lo = Infinity,
      hi = -Infinity;
    for (let i = 0; i < n; i++) {
      const h = g.kinds[i] || g.valid[i] ? g.heights[i] : fill;
      heights[i] = h;
      if (g.kinds[i] && h < lo) lo = h;
      if (h > hi) hi = h;
    }
    if (!isFinite(lo)) lo = hi;
    const range = Math.max(1e-3, hi - lo),
      r16 = new Uint16Array(n);
    for (let i = 0; i < n; i++) r16[i] = Math.round(Math.max(0, Math.min(1, (heights[i] - lo) / range)) * 65535);
    return {
      x0: g.x0,
      z0: g.z0,
      nx: g.nx,
      nz: g.nz,
      cell: g.cell,
      heights,
      kinds: g.kinds,
      valid: g.valid,
      r16,
      min: lo,
      range,
      uniform: new Float32Array([
        g.x0 - g.cell / 2,
        g.z0 - g.cell / 2,
        1 / (g.nx * g.cell),
        1 / (g.nz * g.cell),
        lo,
        range,
        g.cell,
        0,
      ]),
    };
  }
  exportDistanceField(o = {}) {
    if (!this.built) this.build();
    const mn = o.min || this.bounds.min,
      mx = o.max || this.bounds.max;
    const ext = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
    let vx = o.voxel ?? 0.25;
    const cap = o.maxVoxels ?? 128 ** 3;
    const vol = ext[0] * ext[1] * ext[2];
    if (vol / vx ** 3 > cap) vx = Math.cbrt(vol / cap);
    const [nx, ny, nz] = ext.map((e) => Math.max(2, Math.ceil(e / vx) + 1));
    const band = o.band ?? vx * 4,
      N = nx * ny * nz,
      D = new Float32Array(N);
    const sign = new Int8Array(N).fill(1);
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const x = mn[0] + i * vx,
          z = mn[2] + k * vx;
        let inside = false,
          y = mn[1] + (ny - 1) * vx + 1e-3,
          guard = 0,
          next;
        next = this.raycast(x, y, z, 0, -1, 0, (ny - 1) * vx + 2e-3, this.ray);
        if (next) inside = next.back && next.mesh >= 0;
        for (let j = ny - 1; j >= 0; j--) {
          const yy = mn[1] + j * vx;
          while (next && next.point[1] > yy && guard++ < 256) {
            inside = next.mesh < 0 ? true : !next.back;
            y = next.point[1] - 1e-4;
            const rest = y - mn[1] + 1e-3;
            next = rest > 0 ? this.raycast(x, y, z, 0, -1, 0, rest, this.ray) : null;
          }
          for (const g of this.grids) if (g.has(x, z) && yy < g.sample(x, z)) sign[i + nx * (j + ny * k)] = -1;
          if (inside) sign[i + nx * (j + ny * k)] = -1;
        }
      }
    const C = 4,
      cx = Math.ceil(nx / C) + 1,
      cy = Math.ceil(ny / C) + 1,
      cz = Math.ceil(nz / C) + 1,
      half = C * vx * 0.87;
    for (let ck = 0; ck < cz; ck++)
      for (let cj = 0; cj < cy; cj++)
        for (let ci = 0; ci < cx; ci++) {
          const i0 = ci * C,
            j0 = cj * C,
            k0 = ck * C;
          if (i0 >= nx || j0 >= ny || k0 >= nz) continue;
          const near =
            this.nearest(mn[0] + (i0 + 1.5) * vx, mn[1] + (j0 + 1.5) * vx, mn[2] + (k0 + 1.5) * vx, band + half) !== -1;
          for (let k = k0; k < Math.min(nz, k0 + C); k++)
            for (let j = j0; j < Math.min(ny, j0 + C); j++)
              for (let i = i0; i < Math.min(nx, i0 + C); i++) {
                const id = i + nx * (j + ny * k);
                let d = sign[id] * band;
                if (near && this.nearest(mn[0] + i * vx, mn[1] + j * vx, mn[2] + k * vx, band) !== -1) {
                  d = this.q[0];
                  if (o.paritySign && d > 0 && sign[id] < 0) d = -d;
                }
                D[id] = d;
              }
        }
    let data = D,
      format = 'r32float';
    if (o.format !== 'f32') {
      data = new Int8Array(N + (-N & 3));
      format = 'r8snorm';
      for (let i = 0; i < N; i++) data[i] = Math.round((D[i] / band) * 127);
    }
    return {
      nx,
      ny,
      nz,
      voxel: vx,
      origin: [mn[0], mn[1], mn[2]],
      band,
      data,
      format,
      uniform: new Float32Array([
        mn[0] - vx / 2,
        mn[1] - vx / 2,
        mn[2] - vx / 2,
        band,
        1 / (nx * vx),
        1 / (ny * vx),
        1 / (nz * vx),
        vx,
      ]),
      at(x, y, z) {
        const i = Math.min(nx - 1, Math.max(0, Math.round((x - mn[0]) / vx))),
          j = Math.min(ny - 1, Math.max(0, Math.round((y - mn[1]) / vx))),
          k = Math.min(nz - 1, Math.max(0, Math.round((z - mn[2]) / vx)));
        const v = data[i + nx * (j + ny * k)];
        return format === 'r8snorm' ? (v / 127) * band : v;
      },
    };
  }
}

function gridKind(g, x, z) {
  if (!g.kinds) return g.kind;
  const i = Math.max(0, Math.min(g.nx - 1, Math.round((x - g.x0) * g.inv))),
    j = Math.max(0, Math.min(g.nz - 1, Math.round((z - g.z0) * g.inv)));
  return g.kinds[i + g.nx * j];
}

function gridRay(g, ox, oy, oz, dx, dy, dz, tmax) {
  let t0 = 0,
    t1 = tmax;
  if (!g.extend) {
    const slab = (o, d, a, b) => {
      if (Math.abs(d) < 1e-12) {
        if (o < a || o > b) t1 = -1;
        return;
      }
      let u = (a - o) / d,
        v = (b - o) / d;
      if (u > v) {
        const s = u;
        u = v;
        v = s;
      }
      if (u > t0) t0 = u;
      if (v < t1) t1 = v;
    };
    slab(ox, dx, g.x0, g.x1);
    slab(oz, dz, g.z0, g.z1);
  } else t1 = Math.min(t1, t0 + 2000);
  if (dy === 0) {
    if (oy > g.max) return Infinity;
  } else if (oy > g.max) {
    if (dy > 0) return Infinity;
    t0 = Math.max(t0, (g.max - oy) / dy);
  }
  if (t0 > t1) return Infinity;
  const gap = (t) => oy + dy * t - g.sample(ox + dx * t, oz + dz * t);
  if (Math.abs(dx) + Math.abs(dz) < 1e-9) {
    const t = (g.sample(ox, oz) - oy) / dy;
    return t >= 0 && t <= tmax ? t : Infinity;
  }
  const span = t1 - t0,
    hs = Math.hypot(dx, dz),
    n = Math.min(4096, Math.max(1, Math.ceil((span * hs) / (g.cell * 0.5))));
  let prev = t0;
  if (gap(t0) < 0) return t0;
  for (let i = 1; i <= n; i++) {
    const t = t0 + (span * i) / n;
    if (gap(t) <= 0) {
      let a = prev,
        b = t;
      for (let k = 0; k < 20; k++) {
        const m = 0.5 * (a + b);
        if (gap(m) <= 0) b = m;
        else a = m;
      }
      return b;
    }
    prev = t;
  }
  return Infinity;
}

function stamp(g, c, y, kind, mode) {
  if (y > g.top) return;
  const H = g.H,
    KD = g.KD,
    h = H[c];
  if (mode) {
    if (y > h - 0.5 && y < h + 1.5) KD[c] = kind;
  } else if (y > h) {
    KD[c] = kind;
    H[c] = y;
  }
}
function raster(g, T, o, kind, mode) {
  if (mode === 1 && kind !== KIND.TURF) return;
  const inv = g.inv,
    nx = g.nx,
    nz = g.nz;
  const ax = (T[o] - g.x0) * inv,
    az = (T[o + 2] - g.z0) * inv,
    ay = T[o + 1];
  const bx = (T[o + 3] - g.x0) * inv,
    bz = (T[o + 5] - g.z0) * inv,
    by = T[o + 4];
  const cx = (T[o + 6] - g.x0) * inv,
    cz = (T[o + 8] - g.z0) * inv,
    cy = T[o + 7];
  const ux = bx - ax,
    uz = bz - az,
    vx = cx - ax,
    vz = cz - az,
    det = ux * vz - vx * uz;
  if (det < 1e-9 && det > -1e-9) return;
  let i0 = Math.ceil(ax + Math.min(0, ux, vx)),
    i1 = Math.floor(ax + Math.max(0, ux, vx));
  let j0 = Math.ceil(az + Math.min(0, uz, vz)),
    j1 = Math.floor(az + Math.max(0, uz, vz));
  let any = false;
  if (i0 <= i1 && j0 <= j1) {
    if (i0 < 0) i0 = 0;
    if (j0 < 0) j0 = 0;
    if (i1 > nx - 1) i1 = nx - 1;
    if (j1 > nz - 1) j1 = nz - 1;
    const id = 1 / det,
      e = -1e-5;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = i - ax,
          pz = j - az,
          u = (px * vz - vx * pz) * id,
          v = (ux * pz - px * uz) * id;
        if (u < e || v < e || u + v > 1 - e) continue;
        any = true;
        stamp(g, i + nx * j, ay + (by - ay) * u + (cy - ay) * v, kind, mode);
      }
  }
  if (!any) {
    const i = Math.floor((ax + bx + cx) / 3 + 0.5),
      j = Math.floor((az + bz + cz) / 3 + 0.5);
    if (i >= 0 && j >= 0 && i < nx && j < nz) stamp(g, i + nx * j, (ay + by + cy) / 3, kind, mode);
  }
}

export function buildCollision(src = {}, o = {}) {
  const w = new CollisionWorld(o);
  if (src.world) w.addMeshes(src.world);
  else if (src.meshes) w.addMeshes(src.meshes);
  if (src.triangles)
    for (const s of Array.isArray(src.triangles) && typeof src.triangles[0] === 'object'
      ? src.triangles
      : [src.triangles])
      w.addTriangles(s);
  if (src.positions) w.addTriangles(src);
  for (const g of [].concat(src.grid || src.grids || [])) w.addHeightGrid(g);
  return w.build();
}
