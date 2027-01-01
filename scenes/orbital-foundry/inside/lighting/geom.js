//
//
//
export const TRI = 7;

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function qaxes(x, y, z, w) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
  ];
}
export const packAlb = (c, metal = 0, rough = 0.5) => {
  const s = (1 - metal) * 0.95 + metal * Math.min(0.75, 0.3 + rough * 0.6);
  const q = (v) => Math.max(0, Math.min(255, Math.round(Math.min(0.9, v * s) * 255)));
  return (q(c[0]) | (q(c[1]) << 8) | (q(c[2]) << 16) | (Math.round(rough * 255) << 24)) >>> 0;
};
export const FINISH = {
  'paint-white': [[0.7, 0.7, 0.68], 0, 0.5],
  'paint-grey': [[0.35, 0.35, 0.35], 0, 0.5],
  'paint-safety': [[0.6, 0.32, 0.06], 0, 0.5],
  'paint-black': [[0.05, 0.05, 0.05], 0, 0.7],
  'mli-cloth': [[0.65, 0.63, 0.58], 0, 0.8],
  'mli-gold': [[0.9, 0.65, 0.3], 1, 0.35],
  'mli-silver': [[0.8, 0.8, 0.8], 1, 0.35],
  anodised: [[0.7, 0.7, 0.7], 1, 0.4],
  'anodised-gold': [[0.85, 0.65, 0.3], 1, 0.4],
  brushed: [[0.6, 0.6, 0.6], 1, 0.4],
  steel: [[0.35, 0.35, 0.35], 0.8, 0.5],
  'furnace-alloy': [[0.3, 0.28, 0.27], 0.7, 0.5],
  slag: [[0.08, 0.07, 0.06], 0, 0.8],
  carbon: [[0.06, 0.06, 0.06], 0, 0.4],
  radiator: [[0.75, 0.75, 0.75], 0, 0.5],
  solar: [[0.04, 0.05, 0.09], 0.2, 0.25],
};

export class Geometry {
  constructor(cap = 1 << 14) {
    this.n = 0;
    this.alloc(cap);
    this.emit = [];
    this.emitKey = new Map();
    this.fixtures = [];
  }
  alloc(cap) {
    const b = new ArrayBuffer(cap * 64),
      u = new Uint32Array(b);
    if (this.u) u.set(this.u);
    this.u = u;
    this.f = new Float32Array(b);
    this.cap = cap;
  }
  emitId(c) {
    if (!c || c[0] + c[1] + c[2] <= 0) return 0;
    const k = c.map((v) => v.toFixed(3)).join();
    let i = this.emitKey.get(k);
    if (!i) {
      this.emit.push(c.slice(0, 3));
      i = this.emit.length;
      this.emitKey.set(k, i);
    }
    return i;
  }
  //
  addSolids(u32, count, materials, { minSize = 0 } = {}) {
    const f = new Float32Array(u32.buffer, u32.byteOffset, u32.length);
    const alb = materials.map((m) => packAlb(m, m[4] || 0, m[3] ?? 0.5)),
      em = materials.map((m) => this.emitId(m[5]));
    while (this.n + count > this.cap) this.alloc(this.cap * 2);
    for (let i = 0; i < count; i++) {
      const o = i * 16,
        hx = f[o + 8],
        hy = f[o + 9],
        hz = f[o + 10];
      const mid = hx + hy + hz - Math.max(hx, hy, hz) - Math.min(hx, hy, hz);
      if (mid < minSize) continue;
      const m = Math.min((u32[o + 3] >>> 3) & 63, materials.length - 1),
        d = this.n * 16;
      this.u.set(u32.subarray(o, o + 16), d);
      this.u[d + 11] = alb[m];
      this.u[d + 15] = em[m];
      if (em[m])
        this.fixtures.push({
          prim: this.n,
          pos: [f[o], f[o + 1], f[o + 2]],
          emit: materials[m][5],
          area: 4 * (hx * hy + hy * hz + hz * hx),
          half: [hx, hy, hz],
          ax: qaxes(f[o + 4], f[o + 5], f[o + 6], f[o + 7]),
          role: materials[m].role,
        });
      this.n++;
    }
    return this;
  }
  //
  addMesh(M, { emitScale = 1 } = {}) {
    const src = M.mesh || M,
      P = src.positions,
      I = src.indices || Uint32Array.from({ length: P.length / 3 }, (_, i) => i),
      T = M.transform;
    const W = new Float32Array(P.length);
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i],
        y = P[i + 1],
        z = P[i + 2];
      if (T) {
        W[i] = T[0] * x + T[4] * y + T[8] * z + T[12];
        W[i + 1] = T[1] * x + T[5] * y + T[9] * z + T[13];
        W[i + 2] = T[2] * x + T[6] * y + T[10] * z + T[14];
      } else {
        W[i] = x;
        W[i + 1] = y;
        W[i + 2] = z;
      }
    }
    while (this.n + I.length / 3 > this.cap) this.alloc(Math.max(this.cap * 2, this.n + I.length / 3));
    for (const part of M.parts || [{ ...M, start: 0, count: I.length }]) {
      const fin = FINISH[part.finish] || [part.albedo || M.albedo || [0.4, 0.4, 0.4], 0, 0.5],
        tint = part.tint || [1, 1, 1];
      const alb = packAlb(
        (part.albedo || fin[0]).map((v, k) => v * tint[k]),
        part.metal ?? fin[1],
        part.rough ?? fin[2],
      );
      const ec = part.emit ? part.emit.map((v) => v * emitScale) : null,
        e = this.emitId(ec),
        two = (part.doubleSided ?? M.doubleSided) ? 1 : 0;
      let area = 0;
      const c = [0, 0, 0],
        nn = [0, 0, 0];
      const first = this.n;
      for (let i = part.start || 0; i < (part.start || 0) + part.count; i += 3) {
        const a = I[i] * 3,
          b = I[i + 1] * 3,
          d = I[i + 2] * 3,
          o = this.n * 16,
          f = this.f;
        const ux = W[b] - W[a],
          uy = W[b + 1] - W[a + 1],
          uz = W[b + 2] - W[a + 2],
          vx = W[d] - W[a],
          vy = W[d + 1] - W[a + 1],
          vz = W[d + 2] - W[a + 2];
        const n = cross([ux, uy, uz], [vx, vy, vz]),
          l = Math.hypot(...n);
        if (l < 1e-9) continue;
        this.u.fill(0, o, o + 16);
        f[o] = W[a];
        f[o + 1] = W[a + 1];
        f[o + 2] = W[a + 2];
        this.u[o + 3] = TRI;
        f[o + 4] = ux;
        f[o + 5] = uy;
        f[o + 6] = uz;
        f[o + 7] = 1;
        f[o + 8] = vx;
        f[o + 9] = vy;
        f[o + 10] = vz;
        this.u[o + 11] = alb;
        this.u[o + 14] = two;
        this.u[o + 15] = e;
        if (e) {
          area += l / 2;
          for (let k = 0; k < 3; k++) {
            c[k] += ((W[a + k] + (f[o + 4 + k] + f[o + 8 + k]) / 3) * l) / 2;
            nn[k] += n[k];
          }
        }
        this.n++;
      }
      if (e && area > 0 && !part.noFixture)
        this.fixtures.push({
          prim: first,
          pos: c.map((v) => v / area),
          emit: ec,
          area,
          dir: nn.map((v) => v / (Math.hypot(...nn) || 1)),
          role: part.role,
        });
    }
    return this;
  }
}

//
export function solidExt(f, u, o) {
  const k = u[o + 3] & 7,
    x = f[o + 8],
    y = f[o + 9],
    z = f[o + 10],
    tx = f[o + 12],
    tz = f[o + 13];
  if (u[o + 3] & (1 << 29)) return [x * (1 + Math.abs(tx) * z), y, z];
  if (k === 1) return [x * Math.max(1, tx), y, z * Math.max(1, tz)];
  if (k === 2 || k === 4) {
    const e = Math.max(1, tx);
    return [x * e, y, z * e];
  }
  return [x, y, z];
}

//
export function buildBVH(G) {
  const n = G.n,
    f = G.f,
    u = G.u;
  const list = new Uint32Array(n),
    cen = new Float32Array(n * 3),
    lo = new Float32Array(n * 3),
    hi = new Float32Array(n * 3);
  for (let t = 0; t < n; t++) {
    const o = t * 16;
    list[t] = t;
    if ((u[o + 3] & 7) === TRI) {
      for (let k = 0; k < 3; k++) {
        const p = f[o + k],
          q = p + f[o + 4 + k],
          r = p + f[o + 8 + k];
        lo[t * 3 + k] = Math.min(p, q, r);
        hi[t * 3 + k] = Math.max(p, q, r);
      }
    } else {
      const A = qaxes(f[o + 4], f[o + 5], f[o + 6], f[o + 7]),
        e = solidExt(f, u, o);
      for (let k = 0; k < 3; k++) {
        const r = Math.abs(A[0][k]) * e[0] + Math.abs(A[1][k]) * e[1] + Math.abs(A[2][k]) * e[2];
        lo[t * 3 + k] = f[o + k] - r;
        hi[t * 3 + k] = f[o + k] + r;
      }
    }
    for (let k = 0; k < 3; k++) cen[t * 3 + k] = (lo[t * 3 + k] + hi[t * 3 + k]) / 2;
  }
  const cap = Math.max(4, n * 2);
  const nb = new ArrayBuffer(cap * 32),
    nf = new Float32Array(nb),
    nu = new Uint32Array(nb);
  let used = 1;
  const B = 10,
    bc = new Int32Array(B),
    bb = new Float32Array(B * 6),
    ra = new Float32Array(B),
    rc = new Int32Array(B);
  const area = (x, y, z) => (x < 0 ? 0 : x * y + y * z + z * x);
  const stack = [0, 0, n, 0];
  const L = [0, 0, 0],
    H = [0, 0, 0],
    cl = [0, 0, 0],
    ch = [0, 0, 0];
  while (stack.length) {
    const depth = stack.pop(),
      cnt = stack.pop(),
      st = stack.pop(),
      node = stack.pop();
    for (let k = 0; k < 3; k++) {
      L[k] = cl[k] = Infinity;
      H[k] = ch[k] = -Infinity;
    }
    for (let i = st; i < st + cnt; i++) {
      const t = list[i] * 3;
      for (let k = 0; k < 3; k++) {
        const l = lo[t + k],
          h = hi[t + k],
          c = cen[t + k];
        if (l < L[k]) L[k] = l;
        if (h > H[k]) H[k] = h;
        if (c < cl[k]) cl[k] = c;
        if (c > ch[k]) ch[k] = c;
      }
    }
    const o = node * 8;
    nf[o] = L[0];
    nf[o + 1] = L[1];
    nf[o + 2] = L[2];
    nf[o + 4] = H[0];
    nf[o + 5] = H[1];
    nf[o + 6] = H[2];
    nu[o + 3] = st;
    nu[o + 7] = cnt;
    if (cnt <= 2 || depth > 30) continue;
    let best = (cnt - 0.5) * area(H[0] - L[0], H[1] - L[1], H[2] - L[2]),
      ba = -1,
      bs = 0;
    if (depth > 24) best = Infinity;
    const e0 = ch[0] - cl[0],
      e1 = ch[1] - cl[1],
      e2 = ch[2] - cl[2],
      ax = e0 > e1 && e0 > e2 ? 0 : e1 > e2 ? 1 : 2,
      all3 = n < 60000 || cnt > 2000;
    for (let k = all3 ? 0 : ax; k < (all3 ? 3 : ax + 1); k++) {
      const ext = ch[k] - cl[k];
      if (ext < 1e-5) continue;
      const sc = B / ext;
      bc.fill(0);
      for (let i = 0; i < B; i++) {
        bb[i * 6] = bb[i * 6 + 1] = bb[i * 6 + 2] = Infinity;
        bb[i * 6 + 3] = bb[i * 6 + 4] = bb[i * 6 + 5] = -Infinity;
      }
      for (let i = st; i < st + cnt; i++) {
        const t = list[i] * 3;
        let bi = Math.min(B - 1, ((cen[t + k] - cl[k]) * sc) | 0);
        bc[bi]++;
        bi *= 6;
        for (let q = 0; q < 3; q++) {
          if (lo[t + q] < bb[bi + q]) bb[bi + q] = lo[t + q];
          if (hi[t + q] > bb[bi + 3 + q]) bb[bi + 3 + q] = hi[t + q];
        }
      }
      let x0 = Infinity,
        y0 = Infinity,
        z0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity,
        z1 = -Infinity,
        c = 0;
      for (let i = B - 1; i > 0; i--) {
        if (bc[i]) {
          const j = i * 6;
          c += bc[i];
          x0 = Math.min(x0, bb[j]);
          y0 = Math.min(y0, bb[j + 1]);
          z0 = Math.min(z0, bb[j + 2]);
          x1 = Math.max(x1, bb[j + 3]);
          y1 = Math.max(y1, bb[j + 4]);
          z1 = Math.max(z1, bb[j + 5]);
        }
        ra[i] = area(x1 - x0, y1 - y0, z1 - z0);
        rc[i] = c;
      }
      x0 = y0 = z0 = Infinity;
      x1 = y1 = z1 = -Infinity;
      c = 0;
      for (let i = 0; i < B - 1; i++) {
        if (bc[i]) {
          const j = i * 6;
          c += bc[i];
          x0 = Math.min(x0, bb[j]);
          y0 = Math.min(y0, bb[j + 1]);
          z0 = Math.min(z0, bb[j + 2]);
          x1 = Math.max(x1, bb[j + 3]);
          y1 = Math.max(y1, bb[j + 4]);
          z1 = Math.max(z1, bb[j + 5]);
        }
        if (!c || !rc[i + 1]) continue;
        const cost = c * area(x1 - x0, y1 - y0, z1 - z0) + rc[i + 1] * ra[i + 1];
        if (cost < best) {
          best = cost;
          ba = k;
          bs = i;
        }
      }
    }
    let mid;
    if (ba < 0) {
      if (cnt <= 8) continue;
      mid = st + (cnt >> 1);
    } else {
      const sc = B / (ch[ba] - cl[ba]);
      let i = st,
        j = st + cnt - 1;
      while (i <= j) {
        const t = list[i];
        if (Math.min(B - 1, ((cen[t * 3 + ba] - cl[ba]) * sc) | 0) <= bs) i++;
        else {
          list[i] = list[j];
          list[j--] = t;
        }
      }
      mid = i;
    }
    const l = used;
    used += 2;
    nu[o + 3] = l;
    nu[o + 7] = 0;
    stack.push(l + 1, mid, st + cnt - mid, depth + 1, l, st, mid - st, depth + 1);
  }
  const prims = new Uint32Array(Math.max(1, n) * 16);
  for (let i = 0; i < n; i++) prims.set(u.subarray(list[i] * 16, list[i] * 16 + 16), i * 16);
  if (!n) {
    nf.fill(1e30, 0, 3);
    nf.fill(1e30, 4, 7);
    nu[7] = 0;
    nu[3] = 0;
    nu[15] = 1;
    nu[23] = 1;
    nf.fill(1e30, 8, 11);
    nf.fill(1e30, 12, 15);
    nf.fill(1e30, 16, 19);
    nf.fill(1e30, 20, 23);
    nu[11] = nu[19] = 0;
  }
  return { nodes: new Uint32Array(nb, 0, Math.max(used, 3) * 8).slice(), prims, nNodes: used, count: n };
}

// Merged world-space geometry with optional per-vertex or per-triangle albedo [0..1].
Geometry.prototype.addMerged = function (M) {
  const P = M.positions,
    I = M.indices || Uint32Array.from({ length: P.length / 3 }, (_, i) => i),
    nt = Math.floor(I.length / 3),
    nv = P.length / 3;
  while (this.n + nt > this.cap) this.alloc(Math.max(this.cap * 2, this.n + nt));
  const A = M.albedo,
    perTri = A && A.length === nt * 3 && nt !== nv,
    flat = !A || A.length !== (perTri ? nt * 3 : nv * 3);
  const scale = A instanceof Uint8Array ? 1 / 255 : 1,
    def = packAlb(flat && A?.length === 3 ? Array.from(A) : [0.4, 0.4, 0.4]);
  const f = this.f,
    u = this.u;
  u.fill(0, this.n * 16, (this.n + nt) * 16);
  const q = (v, k = 240) => Math.max(0, Math.min(230, Math.round(v * scale * k)));
  const metal = M.metal?.length === nv ? M.metal : null,
    emit = M.emit?.length === nv * 3 ? M.emit : null,
    es = M.emitScale ?? 1,
    memo = new Map();
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3,
      o = this.n * 16;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-12) continue;
    f[o] = P[a];
    f[o + 1] = P[a + 1];
    f[o + 2] = P[a + 2];
    u[o + 3] = TRI;
    f[o + 4] = ux;
    f[o + 5] = uy;
    f[o + 6] = uz;
    f[o + 7] = 1;
    f[o + 8] = vx;
    f[o + 9] = vy;
    f[o + 10] = vz;
    const k = perTri ? t * 3 : a,
      mt = metal ? metal[a / 3] : 0,
      sc = 255 * ((1 - mt) * 0.95 + mt * 0.6);
    u[o + 11] = flat ? def : (q(A[k], sc) | (q(A[k + 1], sc) << 8) | (q(A[k + 2], sc) << 16) | (128 << 24)) >>> 0;
    if (M.two && M.two[t]) u[o + 14] = 1;
    if (emit && emit[a] + emit[a + 1] + emit[a + 2] > 0) {
      const key = [emit[a], emit[a + 1], emit[a + 2]].map((v) => Math.round(v * es * 20));
      let e = memo.get(key + '');
      if (e === undefined) memo.set(key + '', (e = this.emitId(key.map((v) => v / 20))));
      u[o + 15] = e;
    }
    this.n++;
  }
  return this;
};
