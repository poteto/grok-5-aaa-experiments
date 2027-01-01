import { Rng, hash, noise, fbm, clamp, sat, mix, sstep, TAU } from '../../../corals/util.js';
export { Rng, hash, noise, fbm, clamp, sat, mix, sstep, TAU };

export const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
export const s8 = (v) => (v < -1 ? -127 : v > 1 ? 127 : Math.round(v * 127));
export const h01 = (a, b = 0, c = 0) => (hash(a, b, c) & 0xffffff) / 16777216;
export const RMAX = 0.06;

export function views(v) {
  const buf = v instanceof ArrayBuffer ? v : v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength);
  return {
    buf,
    F: new Float32Array(buf),
    S: new Int8Array(buf),
    U: new Uint8Array(buf),
    H: new Uint16Array(buf),
    W: new Uint32Array(buf),
    nv: buf.byteLength >> 5,
  };
}

export class Out {
  constructor(src, cap = 4096, anchor = false) {
    this.src = src;
    this.nv = 0;
    this.ni = 0;
    this.useA = anchor;
    this.alloc(Math.max(256, cap | 0));
    this.I = new Uint32Array(Math.max(1024, (cap * 6) | 0));
    this.tv = -1;
    this.cav = 1;
    this.sun = 1;
    this.maps = 1;
    this.own = 0;
  }
  alloc(cap) {
    const b = new ArrayBuffer(cap * 32),
      x = new Float32Array(cap * 4),
      an = this.useA ? new Float32Array(cap * 3) : null;
    if (this.buf) {
      new Uint8Array(b).set(this.U);
      x.set(this.X);
      if (an) an.set(this.A);
    }
    this.buf = b;
    this.cap = cap;
    this.X = x;
    this.A = an;
    this.F = new Float32Array(b);
    this.S = new Int8Array(b);
    this.U = new Uint8Array(b);
    this.H = new Uint16Array(b);
    this.W = new Uint32Array(b);
  }
  get tris() {
    return this.ni / 3;
  }
  copy(k) {
    if (this.nv === this.cap) this.alloc(this.cap * 2);
    const i = this.nv++,
      o = i * 8,
      s = k * 8,
      W = this.W,
      R = this.src.W;
    W[o] = R[s];
    W[o + 1] = R[s + 1];
    W[o + 2] = R[s + 2];
    W[o + 3] = R[s + 3];
    W[o + 4] = R[s + 4];
    W[o + 5] = R[s + 5];
    W[o + 6] = R[s + 6];
    W[o + 7] = R[s + 7];
    const x = i * 4;
    this.X[x] = this.cav;
    this.X[x + 1] = this.sun;
    this.X[x + 2] = this.maps;
    this.X[x + 3] = this.own;
    if (this.A) {
      this.A[i * 3] = this.F[o];
      this.A[i * 3 + 1] = this.F[o + 1];
      this.A[i * 3 + 2] = this.F[o + 2];
    }
    return i;
  }
  mixv(a, b, t) {
    const i = this.copy(t < 0.5 ? a : b);
    blend(this, i, this.src, a, b, t);
    return i;
  }
  v(k, x, y, z, nx, ny, nz) {
    const i = this.copy(k),
      o = i * 8,
      b = i * 32;
    this.F[o] = x;
    this.F[o + 1] = y;
    this.F[o + 2] = z;
    this.S[b + 12] = s8(nx);
    this.S[b + 13] = s8(ny);
    this.S[b + 14] = s8(nz);
    if (this.A) {
      this.A[i * 3] = x;
      this.A[i * 3 + 1] = y;
      this.A[i * 3 + 2] = z;
    }
    return i;
  }
  pos(i, x, y, z) {
    const o = i * 8;
    this.F[o] = x;
    this.F[o + 1] = y;
    this.F[o + 2] = z;
  }
  nrm(i, x, y, z) {
    const b = i * 32,
      l = 127 / (Math.sqrt(x * x + y * y + z * z) || 1);
    this.S[b + 12] = Math.round(x * l);
    this.S[b + 13] = Math.round(y * l);
    this.S[b + 14] = Math.round(z * l);
  }
  q(i, x, y, z) {
    const b = i * 32,
      l = 127 / (Math.sqrt(x * x + y * y + z * z) || 1);
    this.S[b + 24] = Math.round(x * l);
    this.S[b + 25] = Math.round(y * l);
    this.S[b + 26] = Math.round(z * l);
  }
  light(i, cav, sun) {
    this.X[i * 4] = cav;
    this.X[i * 4 + 1] = sun;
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
  normals(v0, i0, v1 = this.nv, i1 = this.ni, keepQ = true) {
    const n = v1 - v0;
    if (n <= 0) return;
    const A = new Float32Array(n * 3),
      F = this.F,
      I = this.I;
    for (let t = i0; t < i1; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        pa = a * 8,
        pb = b * 8,
        pc = c * 8;
      const e1x = F[pb] - F[pa],
        e1y = F[pb + 1] - F[pa + 1],
        e1z = F[pb + 2] - F[pa + 2],
        e2x = F[pc] - F[pa],
        e2y = F[pc + 1] - F[pa + 1],
        e2z = F[pc + 2] - F[pa + 2];
      const nx = e1y * e2z - e1z * e2y,
        ny = e1z * e2x - e1x * e2z,
        nz = e1x * e2y - e1y * e2x;
      const oa = (a - v0) * 3,
        ob = (b - v0) * 3,
        oc = (c - v0) * 3;
      A[oa] += nx;
      A[oa + 1] += ny;
      A[oa + 2] += nz;
      A[ob] += nx;
      A[ob + 1] += ny;
      A[ob + 2] += nz;
      A[oc] += nx;
      A[oc + 1] += ny;
      A[oc + 2] += nz;
    }
    for (let i = 0; i < n; i++) {
      const o = i * 3,
        x = A[o],
        y = A[o + 1],
        z = A[o + 2],
        l = Math.sqrt(x * x + y * y + z * z);
      if (l < 1e-14) continue;
      const b = (v0 + i) * 32,
        k = 127 / l;
      this.S[b + 12] = Math.round(x * k);
      this.S[b + 13] = Math.round(y * k);
      this.S[b + 14] = Math.round(z * k);
      if (!keepQ) {
        this.S[b + 24] = this.S[b + 12];
        this.S[b + 25] = this.S[b + 13];
        this.S[b + 26] = this.S[b + 14];
      }
    }
  }
  keep(sv, P) {
    const map = new Map(),
      T = sv.T;
    for (let t = P.o; t < P.e; t += 3) {
      const r = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const v = T[t + k];
        let m = map.get(v);
        if (m === undefined) {
          m = this.copy(v);
          map.set(v, m);
        }
        r[k] = m;
      }
      this.tri(r[0], r[1], r[2]);
    }
  }
  pack(gc = 1, gs = 1) {
    const n = this.nv,
      X = this.X,
      F = this.F,
      I = this.I;
    let wc = 0,
      ws = 0,
      wa = 0;
    for (let t = 0; t < this.ni; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        pa = a * 8,
        pb = b * 8,
        pc = c * 8;
      const e1x = F[pb] - F[pa],
        e1y = F[pb + 1] - F[pa + 1],
        e1z = F[pb + 2] - F[pa + 2],
        e2x = F[pc] - F[pa],
        e2y = F[pc + 1] - F[pa + 1],
        e2z = F[pc + 2] - F[pa + 2];
      const nx = e1y * e2z - e1z * e2y,
        ny = e1z * e2x - e1x * e2z,
        nz = e1x * e2y - e1y * e2x,
        A = Math.sqrt(nx * nx + ny * ny + nz * nz);
      wa += A * 3;
      wc += A * (X[a * 4] + X[b * 4] + X[c * 4]);
      ws += A * (X[a * 4 + 1] + X[b * 4 + 1] + X[c * 4 + 1]);
    }
    const kc = gc / Math.max(0.05, wc / (wa || 1)),
      ks = gs / Math.max(0.05, ws / (wa || 1));
    const x = new Uint8Array(n * 4);
    for (let i = 0; i < n * 4; i += 4) {
      x[i] = Math.min(255, Math.max(0, Math.round(X[i] * kc * 128)));
      x[i + 1] = Math.min(255, Math.max(0, Math.round(X[i + 1] * ks * 128)));
      x[i + 2] = q8(X[i + 2]);
      x[i + 3] = q8(X[i + 3]);
    }
    const r = { v: this.buf.slice(0, n * 32), i: I.slice(0, this.ni), x };
    if (this.A) r.anchor = this.A.slice(0, n * 3);
    return r;
  }
}

export function blend(D, i, R, a, b, t, R2 = R) {
  const fa = a * 8,
    fb = b * 8,
    fo = i * 8,
    ba = a * 32,
    bb = b * 32,
    bo = i * 32,
    F = R.F,
    S = R.S,
    U = R.U,
    F2 = R2.F,
    S2 = R2.S,
    U2 = R2.U;
  D.F[fo] = F[fa] + (F2[fb] - F[fa]) * t;
  D.F[fo + 1] = F[fa + 1] + (F2[fb + 1] - F[fa + 1]) * t;
  D.F[fo + 2] = F[fa + 2] + (F2[fb + 2] - F[fa + 2]) * t;
  let x = S[ba + 12] + (S2[bb + 12] - S[ba + 12]) * t,
    y = S[ba + 13] + (S2[bb + 13] - S[ba + 13]) * t,
    z = S[ba + 14] + (S2[bb + 14] - S[ba + 14]) * t;
  let l = 127 / (Math.sqrt(x * x + y * y + z * z) || 1);
  D.S[bo + 12] = Math.round(x * l);
  D.S[bo + 13] = Math.round(y * l);
  D.S[bo + 14] = Math.round(z * l);
  x = S[ba + 24] + (S2[bb + 24] - S[ba + 24]) * t;
  y = S[ba + 25] + (S2[bb + 25] - S[ba + 25]) * t;
  z = S[ba + 26] + (S2[bb + 26] - S[ba + 26]) * t;
  l = 127 / (Math.sqrt(x * x + y * y + z * z) || 1);
  D.S[bo + 24] = Math.round(x * l);
  D.S[bo + 25] = Math.round(y * l);
  D.S[bo + 26] = Math.round(z * l);
  D.S[bo + 27] = Math.round(S[ba + 27] + (S2[bb + 27] - S[ba + 27]) * t);
  for (let k = 20; k < 24; k++) D.U[bo + k] = Math.round(U[ba + k] + (U2[bb + k] - U[ba + k]) * t);
  D.U[bo + 31] = Math.round(U[ba + 31] + (U2[bb + 31] - U[ba + 31]) * t);
  const pa = R.H[a * 16 + 9],
    pb = R2.H[b * 16 + 9];
  if (pa !== pb && pa >> 12 === pb >> 12 && pa & 63 && pb & 63) {
    const sa = (pa >> 6) & 63,
      sb = (pb >> 6) & 63,
      ka = pa & 63,
      kb = pb & 63;
    D.H[i * 16 + 9] =
      (pa & 0x7000) | (Math.round(sa + (sb - sa) * t) << 6) | Math.max(1, Math.round(ka + (kb - ka) * t));
  }
  if (D.A) {
    D.A[i * 3] = D.F[fo];
    D.A[i * 3 + 1] = D.F[fo + 1];
    D.A[i * 3 + 2] = D.F[fo + 2];
  }
}

export class Near {
  constructor(M, list, cell = 0.08) {
    this.M = M;
    this.cell = cell;
    this.g = new Map();
    this.list = list;
    const F = M.F;
    for (const v of list) {
      const k = this.key(Math.floor(F[v * 8] / cell), Math.floor(F[v * 8 + 1] / cell), Math.floor(F[v * 8 + 2] / cell));
      let c = this.g.get(k);
      if (!c) this.g.set(k, (c = []));
      c.push(v);
    }
  }
  key(i, j, k) {
    return ((i + 4096) * 8192 + (j + 4096)) * 8192 + (k + 4096);
  }
  find(x, y, z) {
    const F = this.M.F,
      c = this.cell,
      i0 = Math.floor(x / c),
      j0 = Math.floor(y / c),
      k0 = Math.floor(z / c);
    let best = -1,
      bd = 1e9;
    for (let r = 1; r <= 4; r++) {
      for (let i = i0 - r; i <= i0 + r; i++)
        for (let j = j0 - r; j <= j0 + r; j++)
          for (let k = k0 - r; k <= k0 + r; k++) {
            if (r > 1 && Math.max(Math.abs(i - i0), Math.abs(j - j0), Math.abs(k - k0)) < r) continue;
            const L = this.g.get(this.key(i, j, k));
            if (!L) continue;
            for (let q = 0; q < L.length; q++) {
              const v = L[q],
                d = (F[v * 8] - x) ** 2 + (F[v * 8 + 1] - y) ** 2 + (F[v * 8 + 2] - z) ** 2;
              if (d < bd) {
                bd = d;
                best = v;
              }
            }
          }
      if (best >= 0 && bd <= (r * c) ** 2) return best;
    }
    if (best >= 0) return best;
    for (let q = 0; q < this.list.length; q += 3) {
      const v = this.list[q],
        d = (F[v * 8] - x) ** 2 + (F[v * 8 + 1] - y) ** 2 + (F[v * 8 + 2] - z) ** 2;
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }
}

export const SK = {
  P: new Float32Array(3 * 256),
  R: new Float32Array(256),
  ao: new Float32Array(256),
  tip: new Float32Array(256),
  dead: new Float32Array(256),
  tone: new Float32Array(256),
  youth: new Float32Array(256),
  cav: new Float32Array(256),
  sun: new Float32Array(256),
  src: new Int32Array(256),
  n: 0,
};
const RING = {};
function ringTab(s) {
  let t = RING[s];
  if (!t) {
    t = RING[s] = new Float32Array(s * 2);
    for (let i = 0; i < s; i++) {
      t[i * 2] = Math.cos((i / s) * TAU);
      t[i * 2 + 1] = Math.sin((i / s) * TAU);
    }
  }
  return t;
}
export const widthK = (s) => Math.PI / (s * Math.sin(Math.PI / s));

export function emitLimb(O, o) {
  const { P, R, ao, tip, dead, tone, youth, cav, sun, src, n } = SK;
  const s = o.sides,
    tab = ringTab(s),
    tw = o.twist || 0,
    ct = Math.cos(tw),
    st = Math.sin(tw),
    wk = widthK(s);
  const flat = o.flat || 1,
    rough = o.rough || 0,
    seed = o.seed || 0,
    soft = o.soft ?? 0.15,
    dome = o.dome || 0,
    cone = o.cone ?? 1;
  const v0 = O.nv;
  let tx = P[3] - P[0],
    ty = P[4] - P[1],
    tz = P[5] - P[2],
    l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
  tx /= l;
  ty /= l;
  tz /= l;
  let bx, by, bz;
  if (o.side) {
    bx = o.side[0];
    by = o.side[1];
    bz = o.side[2];
  } else if (Math.abs(ty) < 0.9) {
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
  const frame = () => {
    const d = bx * tx + by * ty + bz * tz;
    bx -= tx * d;
    by -= ty * d;
    bz -= tz * d;
    let m = Math.sqrt(bx * bx + by * by + bz * bz);
    if (m < 1e-4) {
      bx = ty + 0.3;
      by = -tx;
      bz = 0.2;
      const d2 = bx * tx + by * ty + bz * tz;
      bx -= tx * d2;
      by -= ty * d2;
      bz -= tz * d2;
      m = Math.sqrt(bx * bx + by * by + bz * bz);
    }
    bx /= m;
    by /= m;
    bz /= m;
    cx = ty * bz - tz * by;
    cy = tz * bx - tx * bz;
    cz = tx * by - ty * bx;
  };
  const isLimb = O.src.S[src[0] * 32 + 15] > 0;
  const attr = (i, k, r) => {
    const b = i * 32,
      U = O.U;
    U[b + 20] = q8(ao[k]);
    U[b + 21] = q8(tip[k]);
    U[b + 22] = q8(dead[k]);
    U[b + 23] = q8(tone[k]);
    U[b + 31] = q8(youth[k]);
    if (isLimb) O.S[b + 27] = s8(r / RMAX);
    O.X[i * 4] = cav[k];
    O.X[i * 4 + 1] = sun[k];
  };
  const ring = (x, y, z, r, slope, k, kk, amp) => {
    const nl = 1 / Math.sqrt(1 + slope * slope),
      rr = r * wk;
    for (let i = 0; i < s; i++) {
      const c0 = tab[i * 2],
        s0 = tab[i * 2 + 1],
        ca = c0 * ct - s0 * st,
        sa = s0 * ct + c0 * st;
      const ex = bx * ca + cx * sa,
        ey = by * ca + cy * sa,
        ez = bz * ca + cz * sa;
      let w = 1,
        sp = slope,
        nn = nl;
      if (amp > 0) {
        const h = ((Math.imul(i * 73 + kk * 151 + seed, 0x9e3779b1) >>> 16) & 255) / 255;
        w = 1 + amp * ((i + kk) & 1 ? 0.5 + h : -0.4 * h);
        sp = slope + (w - 1) * 1.2;
        nn = 1 / Math.sqrt(1 + sp * sp);
      }
      const fx = (bx * ca * flat + cx * sa) * rr * w,
        fy = (by * ca * flat + cy * sa) * rr * w,
        fz = (bz * ca * flat + cz * sa) * rr * w;
      const id = O.v(src[k], x + fx, y + fy, z + fz, (ex + tx * sp) * nn, (ey + ty * sp) * nn, (ez + tz * sp) * nn);
      attr(id, k, r);
      if (!isLimb) O.q(id, ex, ey, ez);
      if (amp > 0) O.X[id * 4] *= 1 + (w - 1) * 0.8;
    }
  };
  let sl = 0;
  for (let k = 0; k < n; k++) {
    const q = k * 3,
      a = (k > 0 ? k - 1 : 0) * 3,
      b = (k < n - 1 ? k + 1 : n - 1) * 3;
    let dx = P[b] - P[a],
      dy = P[b + 1] - P[a + 1],
      dz = P[b + 2] - P[a + 2];
    l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l > 1e-7) {
      tx = dx / l;
      ty = dy / l;
      tz = dz / l;
    }
    frame();
    if (k < n - 1) {
      const d = Math.hypot(P[q + 3] - P[q], P[q + 4] - P[q + 1], P[q + 5] - P[q + 2]) || 1;
      sl = clamp((R[k] - R[k + 1]) / d, -0.8, 1.5);
    }
    const t = k / (n - 1);
    ring(
      P[q],
      P[q + 1],
      P[q + 2],
      R[k],
      (k < n - 1 ? sl : Math.max(sl, 0.25)) + soft,
      k,
      k,
      k === 0 ? 0 : rough * (0.35 + 0.65 * t),
    );
  }
  const q = (n - 1) * 3,
    r = R[n - 1],
    ext = r * cone;
  for (let j = 1; j <= dome; j++) {
    const th = (j / (dome + 0.5)) * 1.5708,
      f = Math.sin(th) * ext;
    ring(
      P[q] + tx * f,
      P[q + 1] + ty * f,
      P[q + 2] + tz * f,
      r * Math.cos(th),
      Math.min(3, Math.tan(th) / Math.max(0.3, cone)),
      n - 1,
      n + j,
      0,
    );
  }
  const nr = n + dome;
  for (let k = 0; k < nr - 1; k++)
    for (let i = 0; i < s; i++) {
      const a = v0 + k * s + i,
        b = v0 + k * s + (i + 1 === s ? 0 : i + 1);
      O.tri(a, b, b + s);
      O.tri(a, b + s, a + s);
    }
  if (o.cap !== false) {
    const t = O.v(src[n - 1], P[q] + tx * ext, P[q + 1] + ty * ext, P[q + 2] + tz * ext, tx, ty, tz);
    attr(t, n - 1, r);
    if (!isLimb) O.q(t, tx, ty, tz);
    if (o.capTip !== undefined) O.U[t * 32 + 21] = q8(o.capTip);
    if (o.capYouth !== undefined) O.U[t * 32 + 31] = q8(o.capYouth);
    const last = v0 + (nr - 1) * s;
    for (let i = 0; i < s; i++) O.tri(last + i, last + (i + 1 === s ? 0 : i + 1), t);
  }
  return v0;
}
export const limbCost = (n, s, dome = 0, cap = true) => (n + dome - 1) * s * 2 + (cap ? s : 0);

export function traceLight(O, sunDir, o = {}) {
  const { F, S, X, I, nv, ni } = O;
  if (!nv) return;
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let i = 0; i < nv * 8; i += 8) {
    const x = F[i],
      y = F[i + 1],
      z = F[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const ext = Math.max(x1 - x0, y1 - y0, z1 - z0, 0.05);
  const h = Math.max(o.cell || 0.02, ext / (o.maxN || 64)),
    inv = 1 / h;
  x0 -= 2 * h;
  y0 -= 2 * h;
  z0 -= 2 * h;
  const nx = Math.ceil((x1 - x0) * inv) + 3,
    ny = Math.ceil((y1 - y0) * inv) + 3,
    nz = Math.ceil((z1 - z0) * inv) + 3,
    sy = nx * nz;
  const D = new Float32Array(sy * ny),
    kappa = ((o.kappa ?? 1) * 0.5) / (h * h);
  for (let t = 0; t < ni; t += 3) {
    const a = I[t] * 8,
      b = I[t + 1] * 8,
      c = I[t + 2] * 8;
    const ux = F[b] - F[a],
      uy = F[b + 1] - F[a + 1],
      uz = F[b + 2] - F[a + 2],
      vx = F[c] - F[a],
      vy = F[c + 1] - F[a + 1],
      vz = F[c + 2] - F[a + 2];
    const cx = uy * vz - uz * vy,
      cy = uz * vx - ux * vz,
      cz = ux * vy - uy * vx,
      A = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
    const el = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz)),
      m = Math.min(8, Math.ceil(el * inv));
    if (m <= 1) {
      D[
        (Math.floor((F[a + 1] + (uy + vy) / 3 - y0) * inv) * nz + Math.floor((F[a + 2] + (uz + vz) / 3 - z0) * inv)) *
          nx +
          Math.floor((F[a] + (ux + vx) / 3 - x0) * inv)
      ] += A * kappa;
      continue;
    }
    const w = (A * kappa) / (m * m);
    for (let i = 0; i < m; i++)
      for (let j = 0; j < m - i; j++) {
        const p = (i + 0.33) / m,
          q = (j + 0.33) / m,
          ww = i + j < m - 1 ? 2 * w : w;
        D[
          (Math.floor((F[a + 1] + uy * p + vy * q - y0) * inv) * nz +
            Math.floor((F[a + 2] + uz * p + vz * q - z0) * inv)) *
            nx +
            Math.floor((F[a] + ux * p + vx * q - x0) * inv)
        ] += ww;
      }
  }
  const reach = Math.max(3, Math.min(14, Math.round((o.reach || 0.16) * inv)));
  const march = (gx, gy, gz, dx, dy, dz, n) => {
    let acc = 0;
    for (let k = 1; k <= n; k++) {
      const i = (gx + dx * k) | 0,
        j = (gy + dy * k) | 0,
        l = (gz + dz * k) | 0;
      if (i < 0 || j < 0 || l < 0 || i >= nx || j >= ny || l >= nz) break;
      acc += D[(j * nz + l) * nx + i];
      if (acc > 4) break;
    }
    return Math.exp(-acc);
  };
  const SKY = new Float32Array(D.length).fill(-1),
    SUN = new Float32Array(D.length);
  const dirs = [
    [0, 1, 0],
    [0.8, 0.6, 0],
    [-0.8, 0.6, 0],
    [0, 0.6, 0.8],
    [0, 0.6, -0.8],
    [0.7, 0.15, 0.7],
    [-0.7, 0.15, -0.7],
    [0.7, 0.15, -0.7],
    [-0.7, 0.15, 0.7],
  ];
  const up = o.up || [0, 1, 0];
  if (up[1] < 0.9) {
    for (const d of dirs) {
      let x = d[0] + up[0] * 0.8,
        y = d[1] * up[1] + up[1] * 0.3,
        z = d[2] + up[2] * 0.8;
      const l = Math.hypot(x, y, z);
      d[0] = x / l;
      d[1] = y / l;
      d[2] = z / l;
    }
  }
  const fill = (i, j, l) => {
    const c = (j * nz + l) * nx + i;
    if (SKY[c] >= 0) return c;
    let v = 0;
    for (let d = 0; d < 9; d++)
      v += march(i + 0.5, j + 0.5, l + 0.5, dirs[d][0], dirs[d][1], dirs[d][2], reach) * (d < 5 ? 1 : 0.6);
    SKY[c] = v / 7.4;
    SUN[c] = march(i + 0.5, j + 0.5, l + 0.5, sunDir[0], sunDir[1], sunDir[2], reach + 4);
    return c;
  };
  const ck = o.cav ?? 0.8,
    sk = o.sun ?? 0.7,
    floorC = o.floor ?? 0.25,
    floorS = o.floorS ?? 0.2,
    v0 = o.v0 || 0,
    v1 = o.v1 ?? nv;
  const push = (o.push ?? 1.2) / 127;
  for (let v = v0; v < v1; v++) {
    const f = v * 8,
      b = v * 32;
    const gx = clamp((F[f] - x0) * inv + S[b + 12] * push - 0.5, 0, nx - 1.001),
      gy = clamp((F[f + 1] - y0) * inv + S[b + 13] * push - 0.5, 0, ny - 1.001),
      gz = clamp((F[f + 2] - z0) * inv + S[b + 14] * push - 0.5, 0, nz - 1.001);
    const i = gx | 0,
      j = gy | 0,
      l = gz | 0,
      tx = gx - i,
      ty = gy - j,
      tz = gz - l;
    let a = 0,
      s = 0;
    for (let q = 0; q < 8; q++) {
      const di = q & 1,
        dj = (q >> 1) & 1,
        dl = q >> 2,
        w = (di ? tx : 1 - tx) * (dj ? ty : 1 - ty) * (dl ? tz : 1 - tz);
      const c = fill(i + di, j + dj, l + dl);
      a += SKY[c] * w;
      s += SUN[c] * w;
    }
    X[v * 4] *= mix(1, floorC + (1 - floorC) * a, ck);
    X[v * 4 + 1] *= mix(1, floorS + (1 - floorS) * s, sk);
  }
}

export const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  v[0] /= l;
  v[1] /= l;
  v[2] /= l;
  return v;
};
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
