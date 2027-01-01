import { stamp } from '../../../engine/perf/clusters.js';
export const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };
export const KINDS = [
  'fern',
  'maidenhair',
  'treefern',
  'palm',
  'broadleaf',
  'shrub',
  'flower',
  'climber',
  'hanging',
  'lily',
  'cover',
  'tree',
];
export const CLASS = [
  'none',
  'palm',
  'areca',
  'fan',
  'banana',
  'strel',
  'aroid',
  'colocasia',
  'fern',
  'treefern',
  'maiden',
  'nest',
  'fig',
  'vine',
  'calathea',
  'shrub',
  'grass',
  'velvet',
  'bromeliad',
  'orchid',
  'variegated',
  'herb',
  'moss',
  'other',
];

const ALIAS = {
  maiden: 'maidenhair',
  adiantum: 'maidenhair',
  'tree-fern': 'treefern',
  tree_fern: 'treefern',
  ferns: 'fern',
  palms: 'palm',
  flowers: 'flower',
  bloom: 'flower',
  blooms: 'flower',
  vine: 'climber',
  vines: 'climber',
  climbers: 'climber',
  lilies: 'lily',
  waterlily: 'lily',
  trees: 'tree',
  shrubs: 'shrub',
  groundcover: 'cover',
  'ground-cover': 'cover',
  aroid: 'broadleaf',
  wallfern: 'fern',
  tallpalm: 'palm',
  talltreefern: 'treefern',
  bigfern: 'fern',
  rockfern: 'fern',
  fanpalm: 'palm',
  bamboo: 'shrub',
  bush: 'shrub',
  grass: 'cover',
  epiphyte: 'fern',
};
export const kindName = (k) => ALIAS[k] || k;

export const ID = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const fract = (x) => x - Math.floor(x);

export function rng(seed = 1) {
  let a = (Math.imul((seed * 1000003) | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f();
  return f;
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
export function hash2(x, y, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return mix(mix(hash2(i, j, s), hash2(i + 1, j, s), u), mix(hash2(i, j + 1, s), hash2(i + 1, j + 1, s), u), v);
}

export function mul(a, b, o = 0) {
  const r = new Array(12);
  for (let i = 0; i < 3; i++)
    for (let c = 0; c < 4; c++)
      r[i * 4 + c] =
        a[i * 4] * b[o + c] + a[i * 4 + 1] * b[o + 4 + c] + a[i * 4 + 2] * b[o + 8 + c] + (c === 3 ? a[i * 4 + 3] : 0);
  return r;
}
export const ap = (m, x, y, z) => [
  m[0] * x + m[1] * y + m[2] * z + m[3],
  m[4] * x + m[5] * y + m[6] * z + m[7],
  m[8] * x + m[9] * y + m[10] * z + m[11],
];
export const ad = (m, x, y, z) => [
  m[0] * x + m[1] * y + m[2] * z,
  m[4] * x + m[5] * y + m[6] * z,
  m[8] * x + m[9] * y + m[10] * z,
];
export const scaleOf = (m, o = 0) =>
  Math.cbrt(
    Math.abs(
      m[o] * (m[o + 5] * m[o + 10] - m[o + 6] * m[o + 9]) -
        m[o + 1] * (m[o + 4] * m[o + 10] - m[o + 6] * m[o + 8]) +
        m[o + 2] * (m[o + 4] * m[o + 9] - m[o + 5] * m[o + 8]),
    ),
  );

export function about(from, to, yaw = 0, s = 1, tilt = null) {
  const c = Math.cos(yaw) * s,
    n = Math.sin(yaw) * s;
  let R = [c, 0, n, 0, 0, s, 0, 0, -n, 0, c, 0];
  if (tilt && (tilt[0] || tilt[1])) {
    const cx = Math.cos(tilt[0] || 0),
      sx = Math.sin(tilt[0] || 0),
      cz = Math.cos(tilt[1] || 0),
      sz = Math.sin(tilt[1] || 0);
    R = mul(mul([1, 0, 0, 0, 0, cx, -sx, 0, 0, sx, cx, 0], [cz, -sz, 0, 0, sz, cz, 0, 0, 0, 0, 1, 0]), R);
  }
  const p = ad(R, from[0], from[1], from[2]);
  R[3] = to[0] - p[0];
  R[7] = to[1] - p[1];
  R[11] = to[2] - p[2];
  return R;
}

export function upTo(up) {
  const l = Math.hypot(up[0], up[1], up[2]) || 1,
    x = up[0] / l,
    y = up[1] / l,
    z = up[2] / l;
  if (y > 0.99999) return ID();
  if (y < -0.99999) return [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0];
  const s = Math.hypot(x, z),
    ax = z / s,
    az = -x / s,
    c = y,
    t = 1 - c;
  return [c + ax * ax * t, -az * s, ax * az * t, 0, az * s, c, -ax * s, 0, ax * az * t, ax * s, c + az * az * t, 0];
}

export function aboutUp(from, to, yaw, s, up) {
  const R = mul(upTo(up), about([0, 0, 0], [0, 0, 0], yaw, s)),
    p = ad(R, from[0], from[1], from[2]);
  R[3] = to[0] - p[0];
  R[7] = to[1] - p[1];
  R[11] = to[2] - p[2];
  return R;
}

export const yawTo = (x, z) => Math.atan2(-z, x);
export const isShift = (m) =>
  m[0] === 1 &&
  m[1] === 0 &&
  m[2] === 0 &&
  m[4] === 0 &&
  m[5] === 1 &&
  m[6] === 0 &&
  m[8] === 0 &&
  m[9] === 0 &&
  m[10] === 1;

export class Grid {
  constructor(c = 1) {
    this.c = c;
    this.m = new Map();
  }
  k(i, j) {
    return (i + 4096) * 8192 + j + 4096;
  }
  add(x, z, v) {
    const k = this.k(Math.floor(x / this.c), Math.floor(z / this.c));
    const a = this.m.get(k);
    if (a) a.push(v);
    else this.m.set(k, [v]);
    return v;
  }
  each(x, z, r, f) {
    const c = this.c,
      i0 = Math.floor((x - r) / c),
      i1 = Math.floor((x + r) / c),
      j0 = Math.floor((z - r) / c),
      j1 = Math.floor((z + r) / c);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const a = this.m.get(this.k(i, j));
        if (a) for (let q = 0; q < a.length; q++) f(a[q]);
      }
  }
}

export class Cloud {
  constructor(c = 0.3, cap = 24) {
    this.c = c;
    this.cap = cap;
    this.m = new Map();
    this.n = 0;
  }
  k(i, j, l) {
    return ((i + 512) * 1024 + j + 512) * 1024 + l + 512;
  }
  add(x, y, z, id) {
    const c = this.c,
      k = this.k(Math.floor(x / c), Math.floor(y / c), Math.floor(z / c));
    let a = this.m.get(k);
    if (!a) this.m.set(k, (a = []));
    else if (a.length >= this.cap * 4) {
      let same = 0;
      for (let q = 3; q < a.length; q += 4) if (a[q] === id && ++same > 3) return;
    }
    a.push(x, y, z, id);
    this.n++;
  }
  near(x, y, z, r, ok = null) {
    const c = this.c,
      R = Math.ceil(r / c),
      i0 = Math.floor(x / c),
      j0 = Math.floor(y / c),
      l0 = Math.floor(z / c);
    let best = -1,
      bd = r * r;
    for (let i = -R; i <= R; i++)
      for (let j = -R; j <= R; j++)
        for (let l = -R; l <= R; l++) {
          const a = this.m.get(this.k(i0 + i, j0 + j, l0 + l));
          if (!a) continue;
          for (let q = 0; q < a.length; q += 4) {
            const dx = a[q] - x,
              dy = a[q + 1] - y,
              dz = a[q + 2] - z,
              d = dx * dx + dy * dy + dz * dz;
            if (d < bd && (!ok || ok(a[q + 3]))) {
              bd = d;
              best = a[q + 3];
            }
          }
        }
    return [best, Math.sqrt(bd)];
  }
}

const RUNS = new WeakMap();

export function runsOf(g) {
  const I = g.index;
  if (!(I instanceof Uint32Array)) return runs(g);
  const h = stamp(I),
    k = RUNS.get(I);
  if (k && k.h === h && k.n === I.length) return k.R;
  const R = runs(g);
  RUNS.set(I, { h, n: I.length, R });
  return R;
}
export function runs(g) {
  const I = g.index,
    n3 = I.length - (I.length % 3);
  let cap = 256 + (n3 >> 4),
    V0 = new Int32Array(cap),
    V1 = new Int32Array(cap),
    T0 = new Int32Array(cap + 1),
    n = 0,
    a = I[0] | 0,
    b = a,
    t0 = 0;
  const grow = (x) => {
    const y = new Int32Array(x.length * 2);
    y.set(x);
    return y;
  };
  for (let t = 0; t < n3; t += 3) {
    let lo = I[t],
      hi = lo;
    const j = I[t + 1],
      l = I[t + 2];
    if (j < lo) lo = j;
    else if (j > hi) hi = j;
    if (l < lo) lo = l;
    else if (l > hi) hi = l;
    if (lo > b) {
      if (n >= cap) {
        cap *= 2;
        V0 = grow(V0);
        V1 = grow(V1);
        T0 = grow(T0);
      }
      V0[n] = a;
      V1[n] = b;
      T0[n++] = t0;
      a = lo;
      b = hi;
      t0 = t;
    } else {
      if (hi > b) b = hi;
      if (lo < a) {
        a = lo;
        while (n > 0 && V1[n - 1] >= a) {
          n--;
          t0 = T0[n];
          if (V0[n] < a) a = V0[n];
        }
      }
    }
  }
  if (n3) {
    if (n >= cap) {
      V0 = grow(V0);
      V1 = grow(V1);
      T0 = grow(T0);
    }
    V0[n] = a;
    V1[n] = b;
    T0[n++] = t0;
  }
  T0[n] = n3;
  return { n, V0, V1, T0 };
}

export function extract(g, tris) {
  const nv = g.position.length / 3,
    map = new Int32Array(nv).fill(-1),
    I = g.index,
    J = new Uint32Array(tris.length * 3),
    src = new Int32Array(Math.min(nv, tris.length * 3));
  let n = 0,
    w = 0;
  for (let q = 0; q < tris.length; q++)
    for (let k = 0; k < 3; k++) {
      const v = I[tris[q] + k];
      let m = map[v];
      if (m < 0) {
        src[n] = v;
        m = map[v] = n++;
      }
      J[w++] = m;
    }
  const o = { index: J };
  for (const c in CH) {
    const A = g[c];
    if (!A) continue;
    const s = CH[c],
      B = new Float32Array(n * s);
    if (s === 3)
      for (let m = 0; m < n; m++) {
        const a = src[m] * 3,
          b = m * 3;
        B[b] = A[a];
        B[b + 1] = A[a + 1];
        B[b + 2] = A[a + 2];
      }
    else if (s === 4)
      for (let m = 0; m < n; m++) {
        const a = src[m] * 4,
          b = m * 4;
        B[b] = A[a];
        B[b + 1] = A[a + 1];
        B[b + 2] = A[a + 2];
        B[b + 3] = A[a + 3];
      }
    else
      for (let m = 0; m < n; m++) {
        const a = src[m] * 2,
          b = m * 2;
        B[b] = A[a];
        B[b + 1] = A[a + 1];
      }
    o[c] = B;
  }
  return o;
}

export function concat(list) {
  let nv = 0,
    ni = 0;
  for (const g of list) {
    nv += g.position.length / 3;
    ni += g.index.length;
  }
  const o = { index: new Uint32Array(ni) };
  for (const c in CH) o[c] = new Float32Array(nv * CH[c]);
  for (const c in list[0] || {})
    if (!CH[c] && c !== 'index' && ArrayBuffer.isView(list[0][c]) && nv) {
      const n0 = list[0].position.length / 3,
        s = list[0][c].length / n0;
      if (Number.isInteger(s) && list.every((g) => g[c] && g[c].length === (g.position.length / 3) * s)) {
        const A = (o[c] = new list[0][c].constructor(nv * s));
        let w = 0;
        for (const g of list) {
          A.set(g[c], w);
          w += g[c].length;
        }
      }
    }
  let v = 0,
    i = 0;
  for (const g of list) {
    const n = g.position.length / 3;
    for (const c in CH) if (g[c]) o[c].set(g[c], v * CH[c]);
    for (let k = 0; k < g.index.length; k++) o.index[i + k] = g.index[k] + v;
    v += n;
    i += g.index.length;
  }
  return o;
}

export function bakeXf(g, m) {
  const P = g.position,
    N = g.normal,
    s = 1 / (scaleOf(m) || 1);
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    P[i] = m[0] * x + m[1] * y + m[2] * z + m[3];
    P[i + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
    P[i + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
    if (N) {
      const a = N[i],
        b = N[i + 1],
        c = N[i + 2];
      N[i] = (m[0] * a + m[1] * b + m[2] * c) * s;
      N[i + 1] = (m[4] * a + m[5] * b + m[6] * c) * s;
      N[i + 2] = (m[8] * a + m[9] * b + m[10] * c) * s;
    }
  }
  return g;
}

export function complete(g) {
  const n = g.position.length / 3,
    o = { ...g };
  if (!(o.index instanceof Uint32Array))
    o.index = g.index ? Uint32Array.from(g.index) : Uint32Array.from({ length: n }, (_, i) => i);
  for (const c in CH) {
    if (o[c] && !(o[c] instanceof Float32Array)) o[c] = Float32Array.from(o[c]);
  }
  if (!o.normal) {
    const N = (o.normal = new Float32Array(n * 3)),
      P = o.position,
      I = o.index;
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
  }
  if (!o.uv) o.uv = new Float32Array(n * 2).fill(0.5);
  if (!o.color) {
    o.color = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) o.color.set([0.05, 0.1, 0.03, 1], i * 4);
  }
  if (!o.wind) o.wind = new Float32Array(n * 4);
  if (!o.extra) {
    o.extra = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) o.extra.set([3, 0.4, 0.5, 0.5], i * 4);
  }
  return o;
}
