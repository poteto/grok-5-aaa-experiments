import { limbs as recover, rnd } from '../../lib.js';

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, v) => {
  const t = sat((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
export const s8 = (v) => (v < -1 ? -127 : v > 1 ? 127 : rnd(v * 127));
const l8 = (v) => (v <= 0 ? 0 : v >= 1.99 ? 255 : (v * 128 + 0.5) | 0);

export function hash(a, b = 0, c = 0) {
  let h =
    Math.imul(a | 0, 0x27d4eb2d) ^
    Math.imul((b | 0) + 0x165667b1, 0x9e3779b1) ^
    Math.imul((c | 0) + 0x85ebca6b, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}
export const h01 = (a, b, c) => (hash(a, b, c) & 0xffffff) / 16777216;
export class Rng {
  constructor(seed) {
    this.s = hash(seed, 911, 37) || 1;
  }
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  r(a, b) {
    return a + (b - a) * this.next();
  }
  sym(a = 1) {
    return (this.next() * 2 - 1) * a;
  }
  g() {
    return (this.next() + this.next() + this.next() - 1.5) * 2;
  }
}
const NT = new Float32Array(4096);
{
  const r = new Rng(777);
  for (let i = 0; i < 4096; i++) NT[i] = r.next() * 2 - 1;
}
export function noise(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const i0 = Math.imul(i, 0x1f1f1f1f),
    i1 = Math.imul(i + 1, 0x1f1f1f1f),
    j0 = Math.imul(j, 0x5bd1e995),
    j1 = Math.imul(j + 1, 0x5bd1e995);
  const A = i0 ^ j0,
    B = i1 ^ j0,
    C = i0 ^ j1,
    D = i1 ^ j1,
    k0 = Math.imul(k, 0x27d4eb2f);
  const a = NT[(A ^ k0) >>> 20],
    b = NT[(B ^ k0) >>> 20],
    c = NT[(C ^ k0) >>> 20],
    d = NT[(D ^ k0) >>> 20];
  const p = a + (b - a) * u,
    q = c + (d - c) * u,
    m = p + (q - p) * v;
  if (w === 0) return m + 0;
  const k1 = Math.imul(k + 1, 0x27d4eb2f);
  const e = NT[(A ^ k1) >>> 20];
  const r = e + (e - e) * u,
    n = r + (q - r) * v;
  return m + (n - m) * w;
}

export function views(v) {
  const buf = v instanceof ArrayBuffer ? v : v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength);
  return {
    buf,
    F: new Float32Array(buf),
    S: new Int8Array(buf),
    U: new Uint8Array(buf),
    H: new Int16Array(buf),
    W: new Uint32Array(buf),
    n: buf.byteLength >> 5,
  };
}

export class Out {
  constructor(cap = 8192) {
    this.nv = 0;
    this.ni = 0;
    this.alloc(Math.max(256, cap | 0));
    this.I = new Uint32Array(this.cap * 6);
    this.anchored = false;
  }
  alloc(cap) {
    const b = new ArrayBuffer(cap * 32),
      X = new Uint8Array(cap * 4),
      A = new Float32Array(cap * 3);
    if (this.buf) {
      new Uint8Array(b).set(this.U);
      X.set(this.X);
      A.set(this.A);
    }
    this.buf = b;
    this.F = new Float32Array(b);
    this.S = new Int8Array(b);
    this.U = new Uint8Array(b);
    this.H = new Int16Array(b);
    this.W = new Uint32Array(b);
    this.n = cap;
    this.X = X;
    this.XW = new Uint32Array(X.buffer);
    this.A = A;
    this.cap = cap;
  }
  add(src, k) {
    if (this.nv === this.cap) this.alloc(this.cap * 2);
    const i = this.nv++,
      o = i * 8,
      s = k * 8,
      W = this.W,
      SW = src.W;
    W[o] = SW[s];
    W[o + 1] = SW[s + 1];
    W[o + 2] = SW[s + 2];
    W[o + 3] = SW[s + 3];
    W[o + 4] = SW[s + 4];
    W[o + 5] = SW[s + 5];
    W[o + 6] = SW[s + 6];
    W[o + 7] = SW[s + 7];
    this.XW[i] = 0x00ff8080;
    const a = i * 3;
    this.A[a] = this.F[o];
    this.A[a + 1] = this.F[o + 1];
    this.A[a + 2] = this.F[o + 2];
    return i;
  }
  mixv(src, a, b, t, nrm = true) {
    if (this.nv === this.cap) this.alloc(this.cap * 2);
    const i = this.nv++,
      o = i * 8,
      s = (t < 0.5 ? a : b) * 8,
      W = this.W,
      SW = src.W;
    W[o + 3] = SW[s + 3];
    W[o + 4] = SW[s + 4];
    W[o + 5] = SW[s + 5];
    W[o + 6] = SW[s + 6];
    W[o + 7] = SW[s + 7];
    blendRest(this, i, src, a, b, t, nrm);
    return i;
  }
  blend(src, a, b, t) {
    const i = this.add(src, t < 0.5 ? a : b);
    blendInto(this, i, src, a, b, t);
    const o = i * 8;
    this.A[i * 3] = this.F[o];
    this.A[i * 3 + 1] = this.F[o + 1];
    this.A[i * 3 + 2] = this.F[o + 2];
    return i;
  }
  pos(i, x, y, z) {
    const o = i * 8;
    this.F[o] = x;
    this.F[o + 1] = y;
    this.F[o + 2] = z;
  }
  anc(i, x, y, z) {
    const o = i * 3;
    this.A[o] = x;
    this.A[o + 1] = y;
    this.A[o + 2] = z;
  }
  nrm(i, x, y, z) {
    const b = i * 32 + 12;
    this.S[b] = s8(x);
    this.S[b + 1] = s8(y);
    this.S[b + 2] = s8(z);
  }
  light(i, cav, sun, maps, own) {
    const x = i * 4,
      X = this.X;
    X[x] = l8(cav);
    X[x + 1] = l8(sun);
    X[x + 2] = q8(maps);
    X[x + 3] = q8(own);
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const n = new Uint32Array(this.I.length * 2);
      n.set(this.I);
      this.I = n;
    }
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  pack(extra = {}) {
    const r = {
      v: this.buf.slice(0, this.nv * 32),
      i: this.I.slice(0, this.ni),
      x: this.X.slice(0, this.nv * 4),
      ...extra,
    };
    if (this.anchored) r.anchor = this.A.slice(0, this.nv * 3);
    return r;
  }
}

export function blendInto(D, i, src, a, b, t) {
  const F = src.F,
    DF = D.F;
  const oa = a * 8,
    ob = b * 8,
    o = i * 8;
  DF[o] = F[oa] + (F[ob] - F[oa]) * t;
  DF[o + 1] = F[oa + 1] + (F[ob + 1] - F[oa + 1]) * t;
  DF[o + 2] = F[oa + 2] + (F[ob + 2] - F[oa + 2]) * t;
  blendRest(D, i, src, a, b, t, true);
}

export function blendRest(D, i, src, a, b, t, nrm) {
  const S = src.S,
    U = src.U,
    H = src.H,
    DS = D.S,
    DU = D.U;
  const ba = a * 32,
    bb = b * 32,
    bo = i * 32;
  if (nrm) {
    const x = S[ba + 12] + (S[bb + 12] - S[ba + 12]) * t,
      y = S[ba + 13] + (S[bb + 13] - S[ba + 13]) * t,
      z = S[ba + 14] + (S[bb + 14] - S[ba + 14]) * t;
    const l = Math.sqrt(x * x + y * y + z * z);
    if (l > 1) {
      const m = 127 / l;
      DS[bo + 12] = rnd(x * m);
      DS[bo + 13] = rnd(y * m);
      DS[bo + 14] = rnd(z * m);
    }
  }
  DS[bo + 15] = rnd(S[ba + 15] + (S[bb + 15] - S[ba + 15]) * t);
  const x = S[ba + 24] + (S[bb + 24] - S[ba + 24]) * t,
    y = S[ba + 25] + (S[bb + 25] - S[ba + 25]) * t,
    z = S[ba + 26] + (S[bb + 26] - S[ba + 26]) * t;
  const l = Math.sqrt(x * x + y * y + z * z);
  if (l > 1) {
    const m = 127 / l;
    DS[bo + 24] = rnd(x * m);
    DS[bo + 25] = rnd(y * m);
    DS[bo + 26] = rnd(z * m);
  }
  DS[bo + 27] = rnd(S[ba + 27] + (S[bb + 27] - S[ba + 27]) * t);
  DU[bo + 20] = (U[ba + 20] + (U[bb + 20] - U[ba + 20]) * t + 0.5) | 0;
  DU[bo + 21] = (U[ba + 21] + (U[bb + 21] - U[ba + 21]) * t + 0.5) | 0;
  DU[bo + 22] = (U[ba + 22] + (U[bb + 22] - U[ba + 22]) * t + 0.5) | 0;
  DU[bo + 23] = (U[ba + 23] + (U[bb + 23] - U[ba + 23]) * t + 0.5) | 0;
  DU[bo + 31] = (U[ba + 31] + (U[bb + 31] - U[ba + 31]) * t + 0.5) | 0;
  const ua = H[a * 16 + 8],
    ub = H[b * 16 + 8];
  if (ua < 0 === ub < 0) D.H[i * 16 + 8] = rnd(ua + (ub - ua) * t);
  const pa = H[a * 16 + 9] & 0x7fff,
    pb = H[b * 16 + 9] & 0x7fff;
  if (pa !== pb && pa >> 12 === pb >> 12 && pa & 63 && pb & 63) {
    const s0 = (pa >> 6) & 63,
      s1 = (pb >> 6) & 63,
      k0 = pa & 63,
      k1 = pb & 63;
    D.H[i * 16 + 9] = (pa & ~0xfff) | (((s0 + (s1 - s0) * t + 0.5) | 0) << 6) | ((k0 + (k1 - k0) * t + 0.5) | 0);
  }
}

export function pieces(col, M) {
  const limbs = [],
    parts = [];
  for (const p of recover(col)) {
    const a = p.v0,
      b = p.v1 - 1,
      t0 = p.i0,
      t1 = p.i1,
      nt = (t1 - t0) / 3,
      T = p.tube;
    if (T && T.rmax > 1e-4 && T.len > 1e-4 && (p.limb || (T.sides <= 8 && nt <= 400))) {
      const C = new Float32Array(T.rings * 4);
      for (let k = 0; k < T.rings; k++) {
        C[k * 4] = T.P[k * 3];
        C[k * 4 + 1] = T.P[k * 3 + 1];
        C[k * 4 + 2] = T.P[k * 3 + 2];
        C[k * 4 + 3] = T.R[k];
      }
      let tip = null,
        ext = 0;
      if (T.cap) {
        const e = T.rings * 3;
        tip = [T.P[e], T.P[e + 1], T.P[e + 2]];
        ext = Math.hypot(tip[0] - T.P[e - 3], tip[1] - T.P[e - 2], tip[2] - T.P[e - 1]);
      }
      limbs.push({
        a,
        b,
        t0,
        t1,
        s: T.sides,
        rings: T.rings,
        cap: T.cap,
        C,
        len: T.len,
        rmax: T.rmax,
        tip,
        ext,
        limb: p.limb,
        tris: nt,
      });
    } else parts.push({ a, b, t0, t1, tris: nt, limb: p.limb });
  }
  return { limbs, parts };
}

export function copyPart(O, M, I, p, map) {
  for (let e = p.t0; e < p.t1; e += 3) {
    let v0 = map[I[e]],
      v1 = map[I[e + 1]],
      v2 = map[I[e + 2]];
    if (v0 < 0) v0 = map[I[e]] = O.add(M, I[e]);
    if (v1 < 0) v1 = map[I[e + 1]] = O.add(M, I[e + 1]);
    if (v2 < 0) v2 = map[I[e + 2]] = O.add(M, I[e + 2]);
    O.tri(v0, v1, v2);
  }
}

export function skin(O, M, P, R, n, sides, o) {
  const v0 = O.nv;
  let tx = P[3] - P[0],
    ty = P[4] - P[1],
    tz = P[5] - P[2],
    l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
  tx /= l;
  ty /= l;
  tz /= l;
  let bx, by, bz;
  if (Math.abs(ty) < 0.9) {
    bx = tz;
    by = 0;
    bz = -tx;
  } else {
    bx = 1;
    by = 0;
    bz = 0;
  }
  let cx = 0,
    cy = 0,
    cz = 0;
  const tw = o.twist || 0,
    flat = o.flat || 1,
    bump = o.bump || 0,
    lean = o.lean || 0,
    seed = o.seed || 0,
    attr = o.attr;
  const total = o.total || 1;
  let along = 0,
    nr = 0;
  const ring = (x, y, z, r, slope, k, t, amp) => {
    const src = o.src(k);
    const sa0 = src[0],
      sb0 = src[1],
      st = src[2];
    let first = -1;
    for (let i = 0; i < sides; i++) {
      const an = (i / sides) * TAU + tw,
        ca = Math.cos(an),
        sa = Math.sin(an);
      let w = 1;
      if (amp) {
        const h = h01(seed, nr, i);
        w = (i + nr) & 1 ? 1 + amp * (0.3 + 0.9 * h) : 1 - amp * 0.45 * h;
      }
      const ex = bx * ca + cx * sa,
        ey = by * ca + cy * sa,
        ez = bz * ca + cz * sa;
      const sp = slope + lean + (w - 1) * 1.2,
        nl = 1 / Math.sqrt(1 + sp * sp);
      const id =
        first < 0
          ? (first =
              sb0 >= 0 && st > 0.02 && st < 0.98
                ? O.blend(M, sa0, sb0, st)
                : O.add(M, st >= 0.98 && sb0 >= 0 ? sb0 : sa0))
          : O.add(O, first);
      const px = x + (bx * ca * flat + cx * sa) * r * w,
        py = y + (by * ca * flat + cy * sa) * r * w,
        pz = z + (bz * ca * flat + cz * sa) * r * w;
      const f = id * 8;
      O.F[f] = px;
      O.F[f + 1] = py;
      O.F[f + 2] = pz;
      const g = id * 3;
      O.A[g] = px;
      O.A[g + 1] = py;
      O.A[g + 2] = pz;
      const b = id * 32;
      O.S[b + 12] = s8((ex + tx * sp) * nl);
      O.S[b + 13] = s8((ey + ty * sp) * nl);
      O.S[b + 14] = s8((ez + tz * sp) * nl);
      if (O.S[b + 15] > 0) O.S[b + 27] = Math.max(2, s8(r / 0.06));
      else {
        O.S[b + 24] = O.S[b + 12];
        O.S[b + 25] = O.S[b + 13];
        O.S[b + 26] = O.S[b + 14];
      }
      if (attr) attr(id, t, k, w);
    }
    nr++;
  };
  let sl = 0.2;
  for (let k = 0; k < n; k++) {
    const q = k * 3,
      a = (k > 0 ? k - 1 : 0) * 3,
      b = (k < n - 1 ? k + 1 : n - 1) * 3;
    tx = P[b] - P[a];
    ty = P[b + 1] - P[a + 1];
    tz = P[b + 2] - P[a + 2];
    l = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (l > 1e-9) {
      tx /= l;
      ty /= l;
      tz /= l;
    } else {
      tx = 0;
      ty = 1;
      tz = 0;
    }
    const d = bx * tx + by * ty + bz * tz;
    bx -= tx * d;
    by -= ty * d;
    bz -= tz * d;
    l = Math.sqrt(bx * bx + by * by + bz * bz);
    if (l < 1e-5) {
      bx = ty;
      by = -tx;
      bz = 0.1;
      l = Math.hypot(bx, by, bz);
    }
    bx /= l;
    by /= l;
    bz /= l;
    cx = ty * bz - tz * by;
    cy = tz * bx - tx * bz;
    cz = tx * by - ty * bx;
    if (k) along += Math.hypot(P[q] - P[q - 3], P[q + 1] - P[q - 2], P[q + 2] - P[q - 1]);
    if (k < n - 1)
      sl = clamp(
        (R[k] - R[k + 1]) / (Math.hypot(P[q + 3] - P[q], P[q + 4] - P[q + 1], P[q + 5] - P[q + 2]) || 1),
        -1,
        1.5,
      );
    const t = o.T ? o.T[k] : k / (n - 1);
    ring(
      P[q],
      P[q + 1],
      P[q + 2],
      R[k],
      k < n - 1 ? sl : Math.max(sl, 0.25),
      k,
      t,
      bump && k > 0 ? bump * (0.35 + 0.65 * t) : 0,
    );
  }
  const q = (n - 1) * 3,
    r = R[n - 1],
    cap = o.cap ?? 1,
    dome = o.dome || 0;
  for (let j = 1; j <= dome; j++) {
    const th = (j / (dome + 0.7)) * 1.5708,
      f = Math.sin(th) * r * cap;
    ring(
      P[q] + tx * f,
      P[q + 1] + ty * f,
      P[q + 2] + tz * f,
      r * Math.cos(th),
      Math.min(3, Math.tan(th) / cap),
      n - 1,
      1,
      0,
    );
  }
  for (let k = 0; k < nr - 1; k++)
    for (let i = 0; i < sides; i++) {
      const a = v0 + k * sides + i,
        b = v0 + k * sides + ((i + 1) % sides);
      O.tri(a, b, b + sides);
      O.tri(a, b + sides, a + sides);
    }
  if (cap > 0) {
    const L = v0 + (nr - 1) * sides,
      id = O.add(O, L),
      e = r * cap;
    const px = P[q] + tx * e,
      py = P[q + 1] + ty * e,
      pz = P[q + 2] + tz * e;
    O.pos(id, px, py, pz);
    O.anc(id, px, py, pz);
    O.nrm(id, tx, ty, tz);
    if (O.S[id * 32 + 15] <= 0) O.W[id * 8 + 6] = (O.W[id * 8 + 3] & 0xffffff) | (O.W[id * 8 + 6] & 0xff000000);
    if (attr) attr(id, 1.001, n - 1, 1);
    for (let i = 0; i < sides; i++) O.tri(L + i, L + ((i + 1) % sides), id);
  }
  return v0;
}

export function refine(M, I, parts, want, maxTris, smooth = 0.7) {
  let nv0 = 0,
    nt0 = 0;
  for (const p of parts) {
    nv0 += p.b - p.a + 1;
    nt0 += p.tris;
  }
  const G = new Out(Math.min(maxTris, nv0 * 8) + nv0);
  const map = new Int32Array(M.n).fill(-1);
  let T = new Uint32Array(nt0 * 3),
    nt = 0;
  for (const p of parts)
    for (let e = p.t0; e < p.t1; e++) {
      const v = I[e];
      let m = map[v];
      if (m < 0) m = map[v] = G.add(M, v);
      T[nt++] = m;
    }
  let N = new Float32Array(G.cap * 3),
    E = new Float32Array(G.cap);
  const grow = () => {
    if (N.length < G.cap * 3) {
      const n2 = new Float32Array(G.cap * 3),
        e2 = new Float32Array(G.cap);
      n2.set(N);
      e2.set(E);
      N = n2;
      E = e2;
    }
  };
  const weld0 = weldOf(G.F, G.nv, 8);
  {
    const acc = new Float32Array(G.nv * 3);
    for (let t = 0; t < nt; t += 3) {
      const a = T[t] * 8,
        b = T[t + 1] * 8,
        c = T[t + 2] * 8,
        F = G.F;
      const ux = F[b] - F[a],
        uy = F[b + 1] - F[a + 1],
        uz = F[b + 2] - F[a + 2],
        vx = F[c] - F[a],
        vy = F[c + 1] - F[a + 1],
        vz = F[c + 2] - F[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (let j = 0; j < 3; j++) {
        const w = weld0[T[t + j]] * 3;
        acc[w] += nx;
        acc[w + 1] += ny;
        acc[w + 2] += nz;
      }
    }
    for (let i = 0; i < G.nv; i++) {
      const w = weld0[i] * 3,
        l = Math.hypot(acc[w], acc[w + 1], acc[w + 2]) || 1;
      N[i * 3] = acc[w] / l;
      N[i * 3 + 1] = acc[w + 1] / l;
      N[i * 3 + 2] = acc[w + 2] / l;
      E[i] = want(G.F[i * 8], G.F[i * 8 + 1], G.F[i * 8 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], i);
    }
  }
  let scale = 1;
  const estimate = (sc) => {
    let s = 0;
    const F = G.F;
    for (let t = 0; t < nt; t += 3) {
      const a = T[t],
        b = T[t + 1],
        c = T[t + 2];
      const ar = triArea(F, a * 8, b * 8, c * 8),
        e = ((E[a] + E[b] + E[c]) / 3) * sc;
      s += Math.max(1, (ar * 3.6) / (e * e));
    }
    return s;
  };
  if (estimate(1) > maxTris) {
    let lo = 1,
      hi = 16;
    for (let k = 0; k < 14; k++) {
      const m = (lo + hi) / 2;
      if (estimate(m) > maxTris) lo = m;
      else hi = m;
    }
    scale = hi;
  }
  for (let i = 0; i < G.nv; i++) E[i] *= scale;
  const mid = new Map();
  const split = (a, b) => {
    const F = G.F,
      oa = a * 8,
      ob = b * 8;
    const dx = F[ob] - F[oa],
      dy = F[ob + 1] - F[oa + 1],
      dz = F[ob + 2] - F[oa + 2];
    const e = Math.min(E[a], E[b]) * 1.3;
    return dx * dx + dy * dy + dz * dz > e * e;
  };
  const getMid = (a, b) => {
    const key = a < b ? a * 4194304 + b : b * 4194304 + a;
    let m = mid.get(key);
    if (m !== undefined) return m;
    m = G.blend(G, a, b, 0.5);
    grow();
    const F = G.F,
      oa = a * 8,
      ob = b * 8,
      om = m * 8;
    const na = a * 3,
      nb = b * 3;
    let nx = N[na] + N[nb],
      ny = N[na + 1] + N[nb + 1],
      nz = N[na + 2] + N[nb + 2];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    N[m * 3] = nx;
    N[m * 3 + 1] = ny;
    N[m * 3 + 2] = nz;
    E[m] = 0.5 * (E[a] + E[b]);
    if (smooth > 0) {
      const x = F[om],
        y = F[om + 1],
        z = F[om + 2];
      const da = (x - F[oa]) * N[na] + (y - F[oa + 1]) * N[na + 1] + (z - F[oa + 2]) * N[na + 2];
      const db = (x - F[ob]) * N[nb] + (y - F[ob + 1]) * N[nb + 1] + (z - F[ob + 2]) * N[nb + 2];
      const fold = sat((N[na] * N[nb] + N[na + 1] * N[nb + 1] + N[na + 2] * N[nb + 2] - 0.2) / 0.5) * smooth * 0.5;
      F[om] = x - (da * N[na] + db * N[nb]) * fold;
      F[om + 1] = y - (da * N[na + 1] + db * N[nb + 1]) * fold;
      F[om + 2] = z - (da * N[na + 2] + db * N[nb + 2]) * fold;
      G.anc(m, F[om], F[om + 1], F[om + 2]);
    }
    mid.set(key, m);
    return m;
  };
  for (let pass = 0; pass < 9; pass++) {
    mid.clear();
    const out = new Uint32Array(nt * 4 + 12);
    let no = 0,
      any = false;
    const push = (a, b, c) => {
      out[no++] = a;
      out[no++] = b;
      out[no++] = c;
    };
    for (let t = 0; t < nt; t += 3) {
      let a = T[t],
        b = T[t + 1],
        c = T[t + 2];
      let s0 = split(a, b),
        s1 = split(b, c),
        s2 = split(c, a);
      const k = s0 + s1 + s2;
      if (k === 0) {
        push(a, b, c);
        continue;
      }
      any = true;
      if (k === 3) {
        const p = getMid(a, b),
          q = getMid(b, c),
          r = getMid(c, a);
        push(a, p, r);
        push(p, b, q);
        push(r, q, c);
        push(p, q, r);
        continue;
      }
      if (k === 1) {
        if (s1) {
          const z = a;
          a = b;
          b = c;
          c = z;
        } else if (s2) {
          const z = c;
          c = b;
          b = a;
          a = z;
        }
        const p = getMid(a, b);
        push(a, p, c);
        push(p, b, c);
        continue;
      }
      if (!s0) {
        const z = a;
        a = b;
        b = c;
        c = z;
      } else if (!s1) {
        const z = c;
        c = b;
        b = a;
        a = z;
      }
      const p = getMid(a, b),
        q = getMid(b, c);
      push(p, b, q);
      push(a, p, q);
      push(a, q, c);
    }
    T = out;
    nt = no;
    if (!any || nt / 3 > maxTris * 1.25) break;
  }
  return { G, T: T.subarray(0, nt), ni: nt, N, E, scale };
}

export function triArea(F, a, b, c) {
  const ux = F[b] - F[a],
    uy = F[b + 1] - F[a + 1],
    uz = F[b + 2] - F[a + 2],
    vx = F[c] - F[a],
    vy = F[c + 1] - F[a + 1],
    vz = F[c + 2] - F[a + 2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}

export function weldOf(F, n, st) {
  const w = new Int32Array(n),
    m = new Map();
  for (let i = 0; i < n; i++) {
    const x = Math.round(F[i * st] * 4000),
      y = Math.round(F[i * st + 1] * 4000),
      z = Math.round(F[i * st + 2] * 4000);
    const k = hash(x, y, z);
    const f = m.get(k);
    if (f === undefined) {
      m.set(k, i);
      w[i] = i;
    } else if (
      Math.abs(F[f * st] - F[i * st]) < 0.001 &&
      Math.abs(F[f * st + 1] - F[i * st + 1]) < 0.001 &&
      Math.abs(F[f * st + 2] - F[i * st + 2]) < 0.001
    )
      w[i] = f;
    else w[i] = i;
  }
  return w;
}

export class PtGrid {
  constructor(cell, list) {
    this.c = cell;
    const inv = (this.inv = 1 / cell),
      n = (this.n = list.length >> 2);
    const K = new Int32Array(n * 3);
    let i0 = 1e9,
      j0 = 1e9,
      k0 = 1e9,
      i1 = -1e9,
      j1 = -1e9,
      k1 = -1e9;
    for (let q = 0; q < n; q++) {
      const i = (K[q * 3] = Math.floor(list[q * 4] * inv)),
        j = (K[q * 3 + 1] = Math.floor(list[q * 4 + 1] * inv)),
        k = (K[q * 3 + 2] = Math.floor(list[q * 4 + 2] * inv));
      if (i < i0) i0 = i;
      if (i > i1) i1 = i;
      if (j < j0) j0 = j;
      if (j > j1) j1 = j;
      if (k < k0) k0 = k;
      if (k > k1) k1 = k;
    }
    if (!n) {
      i0 = j0 = k0 = i1 = j1 = k1 = 0;
    }
    const ni = (this.ni = i1 - i0 + 1),
      nj = (this.nj = j1 - j0 + 1),
      nk = (this.nk = k1 - k0 + 1),
      size = ni * nj * nk;
    this.i0 = i0;
    this.j0 = j0;
    this.k0 = k0;
    const off = (this.off = new Int32Array(size + 1)),
      C = new Int32Array(n);
    for (let q = 0; q < n; q++) {
      C[q] = ((K[q * 3] - i0) * nj + K[q * 3 + 1] - j0) * nk + K[q * 3 + 2] - k0;
      off[C[q] + 1]++;
    }
    for (let c = 0; c < size; c++) off[c + 1] += off[c];
    const f = off.slice(0, size),
      P = (this.P = new Float64Array(n * 4));
    for (let q = 0; q < n; q++) {
      const o = f[C[q]]++ * 4;
      P[o] = list[q * 4];
      P[o + 1] = list[q * 4 + 1];
      P[o + 2] = list[q * 4 + 2];
      P[o + 3] = list[q * 4 + 3];
    }
  }
  hit(x, y, z, r, skip) {
    const inv = this.inv,
      i = Math.floor(x * inv) - this.i0,
      j = Math.floor(y * inv) - this.j0,
      k = Math.floor(z * inv) - this.k0,
      r2 = r * r,
      P = this.P,
      off = this.off,
      ni = this.ni,
      nj = this.nj,
      nk = this.nk;
    const ka = k - 1 < 0 ? 0 : k - 1,
      kb = k + 1 >= nk ? nk - 1 : k + 1;
    if (ka > kb) return false;
    const ja = j - 1 < 0 ? 0 : j - 1,
      jb = j + 1 >= nj ? nj - 1 : j + 1,
      ib = i + 1 >= ni ? ni - 1 : i + 1;
    for (let a = i - 1 < 0 ? 0 : i - 1; a <= ib; a++)
      for (let b = ja; b <= jb; b++) {
        const row = (a * nj + b) * nk;
        for (let o = off[row + ka] * 4, e = off[row + kb + 1] * 4; o < e; o += 4) {
          if (P[o + 3] === skip) continue;
          const dx = P[o] - x,
            dy = P[o + 1] - y,
            dz = P[o + 2] - z,
            d = dx * dx + dy * dy + dz * dz;
          if (d < r2 && Math.sqrt(d) < r) return true;
        }
      }
    return false;
  }
  nearest(x, y, z, reach = 2) {
    const i = Math.floor(x * this.inv) - this.i0,
      j = Math.floor(y * this.inv) - this.j0,
      k = Math.floor(z * this.inv) - this.k0,
      P = this.P,
      off = this.off,
      ni = this.ni,
      nj = this.nj,
      nk = this.nk;
    let best = 1e9,
      tag = -1;
    for (let R = 1; R <= reach; R++) {
      const ka = k - R < 0 ? 0 : k - R,
        kb = k + R >= nk ? nk - 1 : k + R;
      const ja = j - R < 0 ? 0 : j - R,
        jb = j + R >= nj ? nj - 1 : j + R,
        ib = i + R >= ni ? ni - 1 : i + R;
      if (ka <= kb)
        for (let a = i - R < 0 ? 0 : i - R; a <= ib; a++)
          for (let b = ja; b <= jb; b++) {
            const row = (a * nj + b) * nk;
            for (let o = off[row + ka] * 4, e = off[row + kb + 1] * 4; o < e; o += 4) {
              const dx = P[o] - x,
                dy = P[o + 1] - y,
                dz = P[o + 2] - z,
                d = dx * dx + dy * dy + dz * dz;
              if (d < best) {
                best = d;
                tag = P[o + 3];
              }
            }
          }
      if (tag >= 0 && best < (R * this.c) ** 2) break;
    }
    return tag;
  }
}
