export const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };
const ALL = { ...CH, gain: 1, bind: 3, src: 1 };

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const perp = (v, t) => norm(madd(v, t, -dot(v, t)));
export const anyPerp = (t) => perp(Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], t);
export function rot(v, k, a) {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(k, v) * (1 - c),
    x = cross(k, v);
  return [0, 1, 2].map((i) => v[i] * c + x[i] * s + k[i] * d);
}

export function rng(seed = 1) {
  let a = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0 || 1;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (lo, hi) => lo + (hi - lo) * r();
  r.int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  r.pick = (L) => L[Math.floor(r() * L.length)];
  r.gauss = () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(6.2831853 * r());
  return r;
}
export function hash(x, y = 0, z = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function hashStr(s) {
  let h = 2166136261;
  s = String(s);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function noise(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return mix(mix(hash(i, j, s), hash(i + 1, j, s), u), mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v);
}
export const fbm = (x, y, s = 0, n = 4) => {
  let a = 0,
    w = 0.5,
    t = 0;
  for (let i = 0; i < n; i++) {
    a += w * noise(x, y, s + i);
    t += w;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 5.3;
    w *= 0.5;
  }
  return a / t;
};

export const tagAt = (age, tag) => clamp(age) + 128 + 2 * tag;
export const tagOf = (y) => (y >= 127.5 ? Math.floor((y - 128 + 0.25) / 2) : -1);
export const ageOf = (y) => (y >= 127.5 ? y - 128 - 2 * tagOf(y) : y);
export const windW = (cls, along) => (cls + 0.04 + 0.92 * clamp(along)) / 16;
export const windClass = (w) => Math.floor(clamp(w) * 15.999);
export const windAlong = (w) => {
  const x = clamp(w) * 15.999;
  return clamp((x - Math.floor(x) - 0.04) / 0.92);
};

export const tris = (g) => (g?.index?.length || 0) / 3;
export const P3 = (A, v) => [A[v * 3], A[v * 3 + 1], A[v * 3 + 2]];
export const P4 = (A, v) => [A[v * 4], A[v * 4 + 1], A[v * 4 + 2], A[v * 4 + 3]];

export class Mesh {
  constructor({ gain = true, bind = false, cap = 4096 } = {}) {
    this.n = 0;
    this.ni = 0;
    this.cap = cap;
    this.ch = { ...CH };
    if (gain) this.ch.gain = 1;
    if (bind) this.ch.bind = 3;
    this.A = {};
    for (const c in this.ch) this.A[c] = new Float32Array(cap * this.ch[c]);
    this.I = new Uint32Array(cap * 6);
    this.col = [0.04, 0.07, 0.02];
    this.ao = 0.9;
    this.gain = 0;
    this.ex = [1, 0.4, 672.5, 0.5];
    this.wind = [0, 0, 0, 0];
    this.bind = [0, 0, 1];
  }
  _grow() {
    this.cap *= 2;
    for (const c in this.ch) {
      const B = new Float32Array(this.cap * this.ch[c]);
      B.set(this.A[c]);
      this.A[c] = B;
    }
  }
  v(p, n, u, w, col = this.col, g = this.gain) {
    if (this.n >= this.cap) this._grow();
    const A = this.A,
      i = this.n++,
      o = i * 3,
      q = i * 4,
      W = this.wind,
      E = this.ex;
    A.position[o] = p[0];
    A.position[o + 1] = p[1];
    A.position[o + 2] = p[2];
    if (n) {
      A.normal[o] = n[0];
      A.normal[o + 1] = n[1];
      A.normal[o + 2] = n[2];
    }
    A.uv[i * 2] = u;
    A.uv[i * 2 + 1] = w;
    A.color[q] = col[0];
    A.color[q + 1] = col[1];
    A.color[q + 2] = col[2];
    A.color[q + 3] = col[3] ?? this.ao;
    for (let k = 0; k < 4; k++) {
      A.wind[q + k] = W[k];
      A.extra[q + k] = E[k];
    }
    if (A.gain) A.gain[i] = g;
    if (A.bind) {
      A.bind[o] = this.bind[0];
      A.bind[o + 1] = this.bind[1];
      A.bind[o + 2] = this.bind[2];
    }
    return i;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const J = new Uint32Array(this.I.length * 2);
      J.set(this.I);
      this.I = J;
    }
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  grid(nu, nv, fn, { hint, wrap = false, skip } = {}) {
    const W = nu + 1,
      b = this.n,
      G = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) G.push(fn(i / nu, j / nv, i, j));
    const at = (i, j) => G[clamp(j, 0, nv) * W + (wrap ? (i + nu) % nu : clamp(i, 0, nu))][0];
    const N = G.map((_, k) => {
      const i = k % W,
        j = (k / W) | 0;
      return cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1)));
    });
    let flip = false;
    if (hint) {
      let s = 0;
      for (let k = 0; k < N.length; k += 3) s += dot(N[k], typeof hint === 'function' ? hint(G[k][0]) : hint);
      flip = s < 0;
    }
    G.forEach(([p, c, g, uv], k) => {
      let n = N[k];
      n =
        len(n) < 1e-14
          ? hint
            ? typeof hint === 'function'
              ? hint(p)
              : hint
            : [0, 1, 0]
          : scale(norm(n), flip ? -1 : 1);
      this.v(p, n, uv ? uv[0] : (k % W) / nu, uv ? uv[1] : ((k / W) | 0) / nv, c || this.col, g ?? this.gain);
    });
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        if (skip && skip(i, j)) continue;
        const a = b + j * W + i,
          c = a + W;
        if (flip) {
          this.tri(a, c + 1, a + 1);
          this.tri(a, c, c + 1);
        } else {
          this.tri(a, a + 1, c + 1);
          this.tri(a, c + 1, c);
        }
      }
    return b;
  }
  tube(pts, r, seg = 6, { col, g, cap = false } = {}) {
    const m = pts.length - 1,
      b = this.n;
    let A = anyPerp(norm(sub(pts[1], pts[0])));
    for (let j = 0; j <= m; j++) {
      const t = j / m,
        T = norm(sub(pts[Math.min(m, j + 1)], pts[Math.max(0, j - 1)]));
      A = perp(A, T);
      const B = cross(T, A);
      const c = typeof col === 'function' ? col(t) : col || this.col,
        gg = typeof g === 'function' ? g(t) : (g ?? this.gain);
      for (let i = 0; i <= seg; i++) {
        const a = ((i % seg) / seg) * 6.2831853,
          N = madd(scale(A, Math.cos(a)), B, Math.sin(a)),
          R = typeof r === 'function' ? r(t, a) : r;
        this.v(madd(pts[j], N, R), N, i / seg, t, c, gg);
      }
    }
    const W = seg + 1;
    for (let j = 0; j < m; j++)
      for (let i = 0; i < seg; i++) {
        const a = b + j * W + i,
          c = a + W;
        this.tri(a, a + 1, c + 1);
        this.tri(a, c + 1, c);
      }
    if (cap) {
      const T = norm(sub(pts[m], pts[m - 1])),
        k = this.v(
          pts[m],
          T,
          0.5,
          1,
          typeof col === 'function' ? col(1) : col || this.col,
          typeof g === 'function' ? g(1) : (g ?? this.gain),
        );
      for (let i = 0; i < seg; i++) this.tri(b + m * W + i, b + m * W + i + 1, k);
    }
    return b;
  }
  done() {
    const o = { index: this.I.slice(0, this.ni) };
    for (const c in this.ch) o[c] = this.A[c].slice(0, this.n * this.ch[c]);
    return o;
  }
}

const chans = (g) => {
  const n = g.position.length / 3,
    o = {};
  for (const c in g) {
    const A = g[c];
    if (c === 'index' || !ArrayBuffer.isView(A) || !n) continue;
    const s = ALL[c] || A.length / n;
    if (Number.isInteger(s) && A.length === n * s) o[c] = s;
  }
  return o;
};
export function clone(g) {
  const o = {};
  for (const c in g) o[c] = ArrayBuffer.isView(g[c]) ? g[c].slice() : g[c];
  return o;
}
export function complete(g) {
  const n = g.position.length / 3,
    o = { ...g };
  if (!(o.index instanceof Uint32Array))
    o.index = g.index ? Uint32Array.from(g.index) : Uint32Array.from({ length: n }, (_, i) => i);
  for (const c in ALL) if (o[c] && !(o[c] instanceof Float32Array) && c !== 'src') o[c] = Float32Array.from(o[c]);
  if (!o.normal) o.normal = normals(o);
  if (!o.uv) o.uv = new Float32Array(n * 2).fill(0.5);
  if (!o.color) {
    o.color = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) o.color.set([0.04, 0.07, 0.02, 0.9], i * 4);
  }
  if (!o.wind) o.wind = new Float32Array(n * 4);
  if (!o.extra) {
    o.extra = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) o.extra.set([1, 0.4, 672.5, 0.5], i * 4);
  }
  return o;
}
export function normals(g) {
  const P = g.position,
    I = g.index,
    N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (const k of [a, b, c]) {
      N[k] += x;
      N[k + 1] += y;
      N[k + 2] += z;
    }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]);
    if (l < 1e-20) N[i + 1] = 1;
    else {
      N[i] /= l;
      N[i + 1] /= l;
      N[i + 2] /= l;
    }
  }
  return N;
}

export function extract(g, T) {
  const I = g.index;
  if (typeof T === 'function') {
    const L = [];
    for (let t = 0; t < I.length; t += 3) if (T(I[t], t)) L.push(t);
    T = L;
  }
  const nv = g.position.length / 3,
    map = new Int32Array(nv).fill(-1),
    J = new Uint32Array(T.length * 3),
    from = new Int32Array(Math.min(nv, T.length * 3));
  let n = 0;
  for (let q = 0; q < T.length; q++)
    for (let k = 0; k < 3; k++) {
      const v = I[T[q] + k];
      let m = map[v];
      if (m < 0) {
        from[n] = v;
        m = map[v] = n++;
      }
      J[q * 3 + k] = m;
    }
  const o = { index: J },
    C = chans(g);
  for (const c in C) {
    const s = C[c],
      A = g[c],
      B = (o[c] = new A.constructor(n * s));
    for (let m = 0; m < n; m++) for (let k = 0; k < s; k++) B[m * s + k] = A[from[m] * s + k];
  }
  return o;
}
export function concat(list) {
  list = list.filter((g) => g?.index?.length);
  if (!list.length) return complete({ position: new Float32Array(0), index: new Uint32Array(0) });
  let nv = 0,
    ni = 0;
  for (const g of list) {
    nv += g.position.length / 3;
    ni += g.index.length;
  }
  const C = chans(list[0]),
    o = { index: new Uint32Array(ni) };
  for (const c in C)
    if (list.every((g) => g[c] && g[c].length === (g.position.length / 3) * C[c]))
      o[c] = new list[0][c].constructor(nv * C[c]);
  let v = 0,
    i = 0;
  for (const g of list) {
    for (const c in C) if (o[c]) o[c].set(g[c], v * C[c]);
    for (let k = 0; k < g.index.length; k++) o.index[i + k] = g.index[k] + v;
    v += g.position.length / 3;
    i += g.index.length;
  }
  return o;
}

export function pieces(g) {
  const I = g.index,
    nv = g.position.length / 3,
    par = new Int32Array(nv);
  for (let v = 0; v < nv; v++) par[v] = v;
  const f = (i) => {
    while (par[i] !== i) i = par[i] = par[par[i]];
    return i;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = f(I[t]);
    par[f(I[t + 1])] = a;
    par[f(I[t + 2])] = a;
  }
  const id = new Int32Array(nv).fill(-1),
    out = [];
  for (let t = 0; t < I.length; t += 3) {
    const r = f(I[t]);
    let k = id[r];
    if (k < 0) {
      k = id[r] = out.length;
      out.push({ v0: 1e9, v1: 0, t0: t, t1: t, tris: [] });
    }
    const p = out[k];
    p.tris.push(t);
    p.t1 = t + 3;
    for (let j = 0; j < 3; j++) {
      const v = I[t + j];
      if (v < p.v0) p.v0 = v;
      if (v >= p.v1) p.v1 = v + 1;
    }
  }
  return out;
}
export function bounds(g, T) {
  const P = g.position,
    I = g.index,
    b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  const one = (v) => {
    for (let k = 0; k < 3; k++) {
      const x = P[v * 3 + k];
      if (x < b[k]) b[k] = x;
      if (x > b[k + 3]) b[k + 3] = x;
    }
  };
  if (T)
    for (const t of T) {
      one(I[t]);
      one(I[t + 1]);
      one(I[t + 2]);
    }
  else for (let i = 0; i < I.length; i++) one(I[i]);
  return b;
}

export function measure(g, T) {
  const P = g.position,
    I = g.index,
    C = g.color,
    N = g.normal,
    n = T ? T.length : I.length / 3;
  let A = 0,
    gain = 0;
  const col = [0, 0, 0, 0],
    c = [0, 0, 0],
    nm = [0, 0, 0];
  for (let q = 0; q < n; q++) {
    const t = T ? T[q] : q * 3,
      a = I[t],
      b = I[t + 1],
      d = I[t + 2],
      o = a * 3;
    const ux = P[b * 3] - P[o],
      uy = P[b * 3 + 1] - P[o + 1],
      uz = P[b * 3 + 2] - P[o + 2],
      vx = P[d * 3] - P[o],
      vy = P[d * 3 + 1] - P[o + 1],
      vz = P[d * 3 + 2] - P[o + 2];
    const w = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    A += w;
    for (const v of [a, b, d]) {
      const s = w / 3;
      for (let k = 0; k < 3; k++) {
        c[k] += P[v * 3 + k] * s;
        if (N) nm[k] += N[v * 3 + k] * s;
      }
      if (C) for (let k = 0; k < 4; k++) col[k] += C[v * 4 + k] * s;
      if (g.gain) gain += g.gain[v] * s;
    }
  }
  const s = 1 / (A || 1);
  return {
    area: A,
    tris: n,
    col: col.map((x) => x * s),
    gain: gain * s,
    center: c.map((x) => x * s),
    normal: norm(nm),
  };
}

const key3 = (i, j, k) => ((i + 2048) * 4096 + (j + 2048)) * 4096 + (k + 2048);

export function nearest(g, { cell = 0.04, reach = 0.3, only } = {}) {
  const P = g.position,
    I = g.index,
    seen = new Uint8Array(P.length / 3),
    M = new Map();
  let any = -1;
  for (let i = 0; i < I.length; i++) {
    const v = I[i];
    if (seen[v]) continue;
    seen[v] = 1;
    if (only && !only(v)) continue;
    any = v;
    const k = key3(Math.floor(P[v * 3] / cell), Math.floor(P[v * 3 + 1] / cell), Math.floor(P[v * 3 + 2] / cell));
    let L = M.get(k);
    if (!L) M.set(k, (L = []));
    if (L.length < 24) L.push(v);
  }
  const R = Math.ceil(reach / cell);
  const f = (x, y, z) => {
    const a = Math.floor(x / cell),
      b = Math.floor(y / cell),
      c = Math.floor(z / cell);
    let best = -1,
      bd = reach * reach;
    for (let r = 0; r <= R; r++) {
      if (best >= 0 && (r - 1) * cell > Math.sqrt(bd)) break;
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++)
          for (let k = -r; k <= r; k++) {
            if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== r) continue;
            const L = M.get(key3(a + i, b + j, c + k));
            if (!L) continue;
            for (const v of L) {
              const d = (P[v * 3] - x) ** 2 + (P[v * 3 + 1] - y) ** 2 + (P[v * 3 + 2] - z) ** 2;
              if (d < bd) {
                bd = d;
                best = v;
              }
            }
          }
    }
    return best;
  };
  f.any = any;
  return f;
}

export function transfer(dst, src, chans = ['wind'], o = {}) {
  const near = o.near || nearest(src, o),
    P = dst.position,
    n = P.length / 3,
    S = (dst.src = new Uint32Array(n));
  let miss = 0;
  const find = (v) => {
    let s = near(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    if (s < 0) {
      miss++;
      s = Math.max(0, near.any ?? 0);
    }
    return s;
  };
  if (o.rigid) {
    for (const p of pieces(dst)) {
      const m = measure(dst, p.tris).center;
      let s = near(...m);
      if (s < 0) {
        miss++;
        s = Math.max(0, near.any ?? 0);
      }
      for (const t of p.tris) for (let k = 0; k < 3; k++) S[dst.index[t + k]] = s;
    }
  } else for (let v = 0; v < n; v++) S[v] = find(v);
  for (const c of chans) {
    const w = ALL[c];
    if (!src[c]) continue;
    dst[c] ||= new Float32Array(n * w);
    for (let v = 0; v < n; v++) for (let k = 0; k < w; k++) dst[c][v * w + k] = src[c][S[v] * w + k];
  }
  return miss;
}

export function field(geos, { cell = 0.02, k = 1.2, reach = 0.5, max = 4e6 } = {}) {
  geos = [].concat(geos).filter((g) => g?.index?.length);
  const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (const g of geos) {
    const q = bounds(g);
    for (let i = 0; i < 3; i++) {
      b[i] = Math.min(b[i], q[i]);
      b[i + 3] = Math.max(b[i + 3], q[i + 3]);
    }
  }
  if (!geos.length) return { sky: () => 1, vis: () => 1, dens: () => 0 };
  const vol = (b[3] - b[0] + 4 * cell) * (b[4] - b[1] + 4 * cell) * (b[5] - b[2] + 4 * cell);
  if (vol / cell ** 3 > max) cell = Math.cbrt(vol / max);
  const o = [b[0] - 2 * cell, b[1] - 2 * cell, b[2] - 2 * cell],
    [nx, ny, nz] = [0, 1, 2].map((i) => Math.ceil((b[i + 3] - b[i]) / cell) + 5),
    D = new Float32Array(nx * ny * nz),
    ia = 1 / (cell * cell);
  const put = (x, y, z, w) => {
    D[(Math.floor((z - o[2]) / cell) * ny + Math.floor((y - o[1]) / cell)) * nx + Math.floor((x - o[0]) / cell)] += w;
  };
  for (const g of geos) {
    const P = g.position,
      I = g.index;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        c = I[t + 1] * 3,
        d = I[t + 2] * 3,
        ux = P[c] - P[a],
        uy = P[c + 1] - P[a + 1],
        uz = P[c + 2] - P[a + 2],
        vx = P[d] - P[a],
        vy = P[d + 1] - P[a + 1],
        vz = P[d + 2] - P[a + 2];
      const ar = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * ia,
        L = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)),
        m = Math.min(12, Math.ceil(L / cell));
      if (m <= 1) {
        put(P[a] + (ux + vx) / 3, P[a + 1] + (uy + vy) / 3, P[a + 2] + (uz + vz) / 3, ar);
        continue;
      }
      const w = ar / (m * m);
      for (let i = 0; i < m; i++)
        for (let j = 0; j < m; j++) {
          let s = (i + 0.5) / m,
            r = (j + 0.5) / m;
          if (s + r > 1) {
            s = 1 - s;
            r = 1 - r;
          }
          put(P[a] + ux * s + vx * r, P[a + 1] + uy * s + vy * r, P[a + 2] + uz * s + vz * r, w);
        }
    }
  }
  const at = (x, y, z) => {
    const i = Math.floor((x - o[0]) / cell),
      j = Math.floor((y - o[1]) / cell),
      l = Math.floor((z - o[2]) / cell);
    return i < 0 || j < 0 || l < 0 || i >= nx || j >= ny || l >= nz ? -1 : D[(l * ny + j) * nx + i];
  };
  const steps = Math.ceil(reach / cell);
  const vis = (x, y, z, d, start = 1.5) => {
    let s = 0;
    for (let i = 0; i < steps; i++) {
      const r = (start + i) * cell,
        q = at(x + d[0] * r, y + d[1] * r, z + d[2] * r);
      if (q < 0) break;
      s += q;
      if (s * k > 6) break;
    }
    return Math.exp(-s * k);
  };
  const DIRS = [
    [0, 1, 0, 2],
    [0.8, 0.6, 0, 1],
    [-0.8, 0.6, 0, 1],
    [0, 0.6, 0.8, 1],
    [0, 0.6, -0.8, 1],
    [0.68, 0.25, 0.68, 0.7],
    [-0.68, 0.25, 0.68, 0.7],
    [0.68, 0.25, -0.68, 0.7],
    [-0.68, 0.25, -0.68, 0.7],
  ];
  const sky = (x, y, z, ax = 0, ay = 1, az = 0) => {
    let s = 0,
      w = 0;
    const X = x + ax * cell,
      Y = y + ay * cell,
      Z = z + az * cell;
    for (const d of DIRS) {
      const c = 0.25 + 0.75 * Math.max(0, d[0] * ax + d[1] * ay + d[2] * az),
        q = d[3] * c;
      s += q * vis(X, Y, Z, d, 1);
      w += q;
    }
    return s / w;
  };
  return { sky, vis, dens: (x, y, z) => Math.max(0, at(x, y, z)), cell };
}

export function occlude(g, { F, mean, amount = 0.6, lo = -1.5, hi = 1, keep = 0, sun, sunK = 0, ...o } = {}) {
  F ||= field(g, o);
  const P = g.position,
    N = g.normal,
    n = P.length / 3,
    L = new Float32Array(n),
    cache = new Map(),
    c = F.cell || 0.02;
  const old = g.gain;
  if (mean == null) mean = old ? measure(g).gain : 0;
  for (let v = 0; v < n; v++) {
    const x = P[v * 3],
      y = P[v * 3 + 1],
      z = P[v * 3 + 2];
    let ax = N[v * 3],
      ay = N[v * 3 + 1],
      az = N[v * 3 + 2];
    if (ay < 0) {
      ax = -ax;
      ay = -ay;
      az = -az;
    }
    const key =
      key3(Math.floor(x / c), Math.floor(y / c), Math.floor(z / c)) * 8 +
      (ax > 0.4 ? 1 : ax < -0.4 ? 2 : 0) +
      (az > 0.4 ? 3 : az < -0.4 ? 5 : 0);
    let s = cache.get(key);
    if (s === undefined) {
      s = Math.log(Math.max(0.03, F.sky(x, y, z, ax, ay, az))) * amount;
      if (sun && sunK) s += sunK * (F.vis(x, y, z, sun) - 0.5);
      cache.set(key, s);
    }
    L[v] = s;
  }
  const m = measure({ ...g, gain: L }).gain,
    G = (g.gain = new Float32Array(n));
  for (let v = 0; v < n; v++) G[v] = clamp(mean + L[v] - m + (old && keep ? keep * (old[v] - mean) : 0), lo, hi);
  return g;
}

export function thin(g, keep, { seed = 1, big = 0.25, maxGrow = 1.8 } = {}) {
  if (keep >= 1) return clone(g);
  const out = clone(g),
    P = out.position,
    T = [],
    L = pieces(g).map((p, i) => {
      const b = bounds(g, p.tris);
      return { p, i, m: measure(g, p.tris), size: Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) };
    });
  let all = 0,
    kept = 0;
  for (const q of L) {
    if (q.size > big) {
      q.fixed = true;
      continue;
    }
    all += q.m.area;
    q.on = hash(q.i, seed, 7) < keep;
    if (q.on) kept += q.m.area;
  }
  const s = Math.min(maxGrow, Math.sqrt(all / Math.max(1e-9, kept)));
  for (const q of L) {
    if (!q.fixed && !q.on) continue;
    for (const t of q.p.tris) T.push(t);
    if (!q.fixed) {
      const c = q.m.center,
        done = new Set();
      for (const t of q.p.tris)
        for (let k = 0; k < 3; k++) {
          const v = g.index[t + k];
          if (done.has(v)) continue;
          done.add(v);
          for (let a = 0; a < 3; a++) P[v * 3 + a] = c[a] + (P[v * 3 + a] - c[a]) * s;
        }
    }
  }
  return extract(out, T);
}

export const errPx = (e, d, fovY = 0.47, H = 1080) => (e * H) / (2 * Math.max(1e-3, d) * Math.tan(fovY / 2));

export async function bytes(p) {
  const u = new URL(`../../../assets/j8/botanist/${p}`, import.meta.url);
  if (u.protocol === 'file:') {
    const fs = globalThis.process.getBuiltinModule('fs');
    const b = fs.readFileSync(u);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }
  const r = await fetch(u);
  if (!r.ok) throw new Error('missing ' + p);
  return r.arrayBuffer();
}
export const json = async (p) => JSON.parse(new TextDecoder().decode(await bytes(p)));
