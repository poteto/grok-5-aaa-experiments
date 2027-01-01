import { BREATH_ON, K } from './config.js';
import { ORGANS } from '../anim/organs.js';
import { SHELTERS } from '../plan/wind.js';

export const KINDS = ['frond', 'blade', 'twig', 'hang', 'stem', 'cover', 'swag', 'flower'];
const ALIAS = { broad: 1, leaf: 1, low: 5, vine: 3, strand: 3, branch: 2, stalk: 4, bloom: 7, trunk: 5 };
const F = 16,
  MAX = 16384,
  FLOOR = 0.004;
const SKIP = /^(phys-|crt-|sim-|hrlily-|hrbloom-perch|bloom-perch|drop-|mot-fig)/;
const PEAK = [0.34, 0.35, 0.12, 0.25, 0.12, 0.22, 0.29, 0.25, 0.4, 0.39, 0.4, 0.22, 0.32, 0.42, 0.44, 0.16];
const ON = BREATH_ON && !!K.limbs;

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const hash = (x) => {
  let h = Math.imul(x | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};
const fract = (x) => x - Math.floor(x);
const now = () => performance.now();
const isView = (a) => ArrayBuffer.isView(a) || Array.isArray(a);
const rigged = (W, o) => W[o + 3] >= 3.5 && W[o + 3] < 7.5 && W[o + 1] >= 2;
const legacyW = (c, a) => (c + 0.04 + 0.92 * clamp(a)) / 16;

let TABLE = null;
const SPINES = new Map();
const HANDLES = new Map();
let QUEUE = [];
const CACHE = new WeakMap();
const DONE = new WeakSet();

export function encodeWind(W, v, id, s, sway = 0.1, flutter = 0) {
  const o = v * 4;
  if (!(id >= 0)) {
    W[o] = W[o + 1] = W[o + 2] = W[o + 3] = 0;
    return W;
  }
  W[o] = sway > FLOOR ? sway : FLOOR;
  W[o + 1] = 2 + id;
  W[o + 2] = flutter > 0 ? flutter : 0;
  W[o + 3] = 4 + (0.2 * Math.round(clamp(s || 0) * 48)) / 48;
  return W;
}

export function airVertex(body = 'fn airBody(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f { return wp; }') {
  if (!BREATH_ON)
    return `${body}
fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f {
  let airP = airBody(v, inst, wp, n);
  wLeaf = vec3f(clamp(v.uv.x, 0.0, 1.0) * 2.0 - 1.0, v.uv.y, select(0.0, 1.0, v.extra.z >= 32.0 && v.extra.x < 3.0));
  return airP + windOffset(airP, inst.params, v.wind, vTime);
}`;
  return `${body}
fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f {
  let airP = airBody(v, inst, wp, n);
  wLeaf = vec3f(clamp(v.uv.x, 0.0, 1.0) * 2.0 - 1.0, v.uv.y, select(0.0, 1.0, v.extra.z >= 32.0 && (v.extra.x < 3.0 || v.extra.x >= 20.0)));
  let airR = vec3f(inst.m0.w, inst.m1.w, inst.m2.w);
  wRoot = vec4f(airR, select(0.0, 1.0, dot(airR, airR) > 1e-6));
  wM0 = inst.m0; wM1 = inst.m1; wM2 = inst.m2; wHasM = 1.0;
  return airP + windOffset(airP, inst.params, v.wind, vTime);
}`;
}

const xf = (m, x, y, z) => [
  m[0] * x + m[1] * y + m[2] * z + m[3],
  m[4] * x + m[5] * y + m[6] * z + m[7],
  m[8] * x + m[9] * y + m[10] * z + m[11],
];
const xd = (m, x, y, z) => [
  m[0] * x + m[1] * y + m[2] * z,
  m[4] * x + m[5] * y + m[6] * z,
  m[8] * x + m[9] * y + m[10] * z,
];
function placeOf(a) {
  const l = a.local;
  if (!l) return null;
  if (a.placed && a.placed.length >= 12) return Array.from(a.placed).slice(0, 12);
  if (isView(l) && l.length >= 12) return Array.from(l).slice(0, 12);
  if (typeof l === 'object') {
    const at = l.at || [0, 0, 0],
      s = l.scale ?? 1,
      c = Math.cos(l.yaw || 0) * s,
      n = Math.sin(l.yaw || 0) * s;
    return [c, 0, n, at[0], 0, s, 0, at.length === 2 ? 0 : at[1], -n, 0, c, at.length === 2 ? at[1] : at[2]];
  }
  return null;
}

function fit(A, B) {
  const n = A.length / 3;
  if (n < 3) return null;
  const ca = [0, 0, 0],
    cb = [0, 0, 0];
  for (let i = 0; i < n * 3; i++) {
    ca[i % 3] += A[i] / n;
    cb[i % 3] += B[i] / n;
  }
  let sc = 0,
    sn = 0,
    va = 0,
    vb = 0,
    dot = 0;
  for (let i = 0; i < n * 3; i += 3) {
    const ax = A[i] - ca[0],
      ay = A[i + 1] - ca[1],
      az = A[i + 2] - ca[2],
      bx = B[i] - cb[0],
      by = B[i + 1] - cb[1],
      bz = B[i + 2] - cb[2];
    sc += ax * bx + az * bz;
    sn += az * bx - ax * bz;
    va += ax * ax + ay * ay + az * az;
    vb += bx * bx + by * by + bz * bz;
    dot += ay * by;
  }
  if (va < 1e-10) return null;
  const yaw = Math.atan2(sn, sc),
    s = (Math.hypot(sc, sn) + dot) / va;
  if (!(s > 0.05 && s < 20)) return null;
  const c = Math.cos(yaw) * s,
    k = Math.sin(yaw) * s,
    M = [c, 0, k, 0, 0, s, 0, 0, -k, 0, c, 0],
    r = xd(M, ...ca);
  M[3] = cb[0] - r[0];
  M[7] = cb[1] - r[1];
  M[11] = cb[2] - r[2];
  return M;
}
function guessPlace(p) {
  const a = p.air,
    P = p.geometry.position,
    n = (P.length / 3) | 0,
    A = [],
    B = [],
    st = Math.max(1, (n / 4000) | 0);
  if (a.skeleton) {
    if (!isView(a.limb) || !isView(a.s) || a.limb.length !== n || a.s.length !== n) return null;
    const src = skeletonSource(isHandle(a.skeleton) ? a.skeleton.skeleton : a.skeleton),
      bins = new Map(),
      q = [0, 0, 0];
    for (let v = 0; v < n; v += st) {
      let i = a.limb[v] | 0;
      if (src.map) i = src.map.get(i) ?? -1;
      const L = src.N[i];
      if (!L?.S) continue;
      const b = Math.min(7, (clamp(a.s[v]) * 8) | 0),
        key = i * 8 + b;
      let e = bins.get(key);
      if (!e) bins.set(key, (e = [0, 0, 0, 0, 0, 0, 0]));
      along(L.S, a.s[v], q);
      for (let c = 0; c < 3; c++) {
        e[c] += q[c];
        e[c + 3] += P[v * 3 + c];
      }
      e[6]++;
    }
    for (const e of bins.values())
      for (let c = 0; c < 3; c++) {
        A.push(e[c] / e[6]);
        B.push(e[c + 3] / e[6]);
      }
  } else if (isView(a.src) && a.src.length === n) {
    const E = entries(a.from),
      off = [];
    let t = 0;
    for (const e of E) {
      off.push(t);
      t += e.g.position.length / 3;
    }
    for (let v = 0; v < n; v += st) {
      const r = a.src[v];
      if (!(r >= 0 && r < t)) continue;
      let j = E.length - 1;
      while (off[j] > r) j--;
      const Q = E[j].g.position,
        o = (r - off[j]) * 3;
      A.push(Q[o], Q[o + 1], Q[o + 2]);
      B.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    }
  }
  return fit(A, B);
}
const GUESSED = new WeakMap();
function placement(p) {
  const a = p.air,
    m = placeOf(a);
  if (m || a.local !== true) return m;
  const g = guessPlace(p);
  if (!g) {
    console.warn(`draft bind ${p.name}: air.local needs air.placed or local: { at, yaw, scale }`);
    return null;
  }
  const key = a.skeleton || a.from,
    L = GUESSED.get(key) || [];
  GUESSED.set(key, L);
  const had = L.find(
    (h) =>
      Math.hypot(h[3] - g[3], h[7] - g[7], h[11] - g[11]) < 0.1 && Math.abs(h[0] - g[0]) + Math.abs(h[2] - g[2]) < 0.2,
  );
  if (had) return had;
  L.push(g);
  return g;
}
function moved(P, m, o = 0) {
  const Q = new Float32Array(P.length);
  const a = m[o],
    b = m[o + 1],
    c = m[o + 2],
    d = m[o + 3],
    e = m[o + 4],
    f = m[o + 5],
    g = m[o + 6],
    h = m[o + 7],
    i = m[o + 8],
    j = m[o + 9],
    k = m[o + 10],
    l = m[o + 11];
  for (let q = 0; q < P.length; q += 3) {
    const x = P[q],
      y = P[q + 1],
      z = P[q + 2];
    Q[q] = a * x + b * y + c * z + d;
    Q[q + 1] = e * x + f * y + g * z + h;
    Q[q + 2] = i * x + j * y + k * z + l;
  }
  return Q;
}

const mix3 = (a, b, c) => Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791);

class Grid {
  constructor(P, lab, n, reach, fine) {
    this.P = P;
    this.lab = lab;
    this.n = n;
    this.reach = reach;
    this.d2 = 0;
    const lo = (this.lo = [1e9, 1e9, 1e9]),
      hi = (this.hi = [-1e9, -1e9, -1e9]);
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 3; c++) {
        const v = P[i * 3 + c];
        if (v < lo[c]) lo[c] = v;
        if (v > hi[c]) hi[c] = v;
      }
    if (!n) {
      lo.fill(0);
      hi.fill(0);
      return;
    }
    const h = (this.h = reach / 3),
      inv = (this.inv = 1 / h);
    let cap = 256;
    while (cap < n) cap <<= 1;
    this.mask = cap - 1;
    const start = (this.start = new Int32Array(cap + 1)),
      cell = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const c = (cell[i] =
        mix3(Math.floor(P[i * 3] * inv), Math.floor(P[i * 3 + 1] * inv), Math.floor(P[i * 3 + 2] * inv)) & this.mask);
      start[c + 1]++;
    }
    for (let c = 0; c < cap; c++) start[c + 1] += start[c];
    const fill = start.slice(0, cap),
      Q = (this.Q = new Float32Array(n * 3)),
      ord = (this.ord = new Int32Array(n));
    for (let i = 0; i < n; i++) {
      const j = fill[cell[i]]++;
      ord[j] = i;
      Q[j * 3] = P[i * 3];
      Q[j * 3 + 1] = P[i * 3 + 1];
      Q[j * 3 + 2] = P[i * 3 + 2];
    }
    this.f = fine || Math.min(0.03, reach / 10);
    this.finv = 1 / this.f;
    let lc = 4096;
    while (lc < n * 4 && lc < 1 << 18) lc <<= 1;
    this.lmask = lc - 1;
    this.LK = new Int32Array(lc * 3);
    this.LV = new Int32Array(lc).fill(-2);
    this.seen = new Int32Array(27);
    this.C = new Int32Array(8);
    this.ci = this.cj = this.ck = 0x7fffffff;
    this.cm = 0;
    this.cs = false;
  }
  exact(x, y, z, reach = this.reach) {
    if (!this.n) return -1;
    const { inv, start, Q, mask, seen, h } = this;
    const cx = Math.floor(x * inv),
      cy = Math.floor(y * inv),
      cz = Math.floor(z * inv);
    let best = reach * reach,
      hit = -1,
      ns = 0;
    const R = Math.ceil(reach * inv);
    for (let r = 0; r <= R; r++) {
      if (r > 1 && (r - 1) * (r - 1) * h * h >= best) break;
      for (let i = cx - r; i <= cx + r; i++)
        for (let j = cy - r; j <= cy + r; j++) {
          const edge = i === cx - r || i === cx + r || j === cy - r || j === cy + r;
          for (let k = cz - r; k <= cz + r; k += edge ? 1 : 2 * r) {
            if (r) {
              const dx = Math.max(i * h - x, x - (i + 1) * h, 0),
                dy = Math.max(j * h - y, y - (j + 1) * h, 0),
                dz = Math.max(k * h - z, z - (k + 1) * h, 0);
              if (dx * dx + dy * dy + dz * dz >= best) continue;
            }
            const c = mix3(i, j, k) & mask;
            let dup = false;
            for (let t = 0; t < ns; t++)
              if (seen[t] === c) {
                dup = true;
                break;
              }
            if (dup) continue;
            if (ns < 27) seen[ns++] = c;
            for (let q = start[c], e = start[c + 1]; q < e; q++) {
              const dx = Q[q * 3] - x,
                dy = Q[q * 3 + 1] - y,
                dz = Q[q * 3 + 2] - z,
                d = dx * dx + dy * dy + dz * dz;
              if (d < best) {
                best = d;
                hit = q;
              }
            }
          }
        }
    }
    this.d2 = best;
    return hit < 0 ? -1 : this.ord[hit];
  }
  node(i, j, k) {
    const s = mix3(i, j, k) & this.lmask,
      o = s * 3,
      K = this.LK;
    if (this.LV[s] !== -2 && K[o] === i && K[o + 1] === j && K[o + 2] === k) return this.LV[s];
    const f = this.f,
      v = this.exact(i * f, j * f, k * f, this.reach + f);
    K[o] = i;
    K[o + 1] = j;
    K[o + 2] = k;
    return (this.LV[s] = v);
  }
  find(x, y, z, reach = this.reach) {
    if (!this.n) return -1;
    const { lo, hi, P } = this;
    if (
      x < lo[0] - reach ||
      x > hi[0] + reach ||
      y < lo[1] - reach ||
      y > hi[1] + reach ||
      z < lo[2] - reach ||
      z > hi[2] + reach
    )
      return -1;
    const i = Math.floor(x * this.finv),
      j = Math.floor(y * this.finv),
      k = Math.floor(z * this.finv),
      C = this.C;
    if (i !== this.ci || j !== this.cj || k !== this.ck) {
      this.ci = i;
      this.cj = j;
      this.ck = k;
      const L = this.lab;
      let m = 0,
        split = false;
      for (let c = 0; c < 8; c++) {
        const v = this.node(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2));
        if (v < 0) continue;
        let t = 0;
        while (t < m && C[t] !== v) t++;
        if (t < m) continue;
        if (m && L[v] !== L[C[0]]) split = true;
        C[m++] = v;
      }
      this.cm = m;
      this.cs = split;
    }
    let best = reach * reach,
      hit = -1;
    const split = this.cs;
    for (let c = 0; c < this.cm; c++) {
      const v = C[c],
        dx = P[v * 3] - x,
        dy = P[v * 3 + 1] - y,
        dz = P[v * 3 + 2] - z,
        d = dx * dx + dy * dy + dz * dz;
      if (d < best) {
        best = d;
        hit = v;
      }
    }
    if (split && hit >= 0) {
      const f = this.f / 3,
        a = Math.round(x / f),
        b = Math.round(y / f),
        c = Math.round(z / f);
      if (!this.SV) {
        this.SV = new Int32Array(this.lmask + 1).fill(-2);
        this.SK = new Int32Array(this.LK.length);
      }
      const s = mix3(a, b, c) & this.lmask,
        o = s * 3,
        K = this.SK;
      let w = this.SV[s];
      if (w === -2 || K[o] !== a || K[o + 1] !== b || K[o + 2] !== c) {
        w = this.SV[s] = this.exact(a * f, b * f, c * f, Math.sqrt(best) + f);
        K[o] = a;
        K[o + 1] = b;
        K[o + 2] = c;
      }
      if (w >= 0) {
        const dx = P[w * 3] - x,
          dy = P[w * 3 + 1] - y,
          dz = P[w * 3 + 2] - z,
          d = dx * dx + dy * dy + dz * dz;
        if (d < best) {
          best = d;
          hit = w;
        }
      }
    }
    this.d2 = best;
    return hit;
  }
  any(x, y, z) {
    const v = this.find(x, y, z);
    if (v >= 0 || !this.n) return v;
    const P = this.P,
      st = Math.max(1, (this.n / 512) | 0);
    let best = 1e30,
      hit = -1;
    for (let i = 0; i < this.n; i += st) {
      const dx = P[i * 3] - x,
        dy = P[i * 3 + 1] - y,
        dz = P[i * 3 + 2] - z,
        d = dx * dx + dy * dy + dz * dz;
      if (d < best) {
        best = d;
        hit = i;
      }
    }
    this.d2 = best;
    return hit;
  }
}

function thin(P, lab, use, n, size) {
  const inv = 1 / size;
  let cap = 1024;
  while (cap < n * 2 && cap < 1 << 22) cap <<= 1;
  const T = new Int32Array(cap).fill(-1),
    mask = cap - 1,
    out = new Int32Array(n);
  let m = 0;
  const key = new Int32Array(n * 3);
  for (let i = 0; i < n; i++) {
    if (use && !use[i]) continue;
    const a = Math.floor(P[i * 3] * inv),
      b = Math.floor(P[i * 3 + 1] * inv),
      c = Math.floor(P[i * 3 + 2] * inv),
      l = lab[i];
    let h = (mix3(a, b, c) ^ Math.imul(l, 2654435761)) & mask,
      dup = false;
    for (let t = 0; t < 64; t++) {
      const j = T[h];
      if (j < 0) {
        T[h] = i;
        break;
      }
      if (lab[j] === l && key[j * 3] === a && key[j * 3 + 1] === b && key[j * 3 + 2] === c) {
        dup = true;
        break;
      }
      h = (h + 1) & mask;
    }
    if (dup) continue;
    key[i * 3] = a;
    key[i * 3 + 1] = b;
    key[i * 3 + 2] = c;
    out[m++] = i;
  }
  return out.subarray(0, m);
}
function gridOf(P, lab, use, n, reach, size) {
  let pick = thin(P, lab, use, n, size);
  for (let t = 0; t < 4 && pick.length > 60000; t++) {
    size *= 1.4;
    pick = thin(P, lab, use, n, size);
  }
  const m = pick.length,
    Q = new Float32Array(m * 3),
    L = new Int32Array(m);
  for (let j = 0; j < m; j++) {
    const i = pick[j];
    Q[j * 3] = P[i * 3];
    Q[j * 3 + 1] = P[i * 3 + 1];
    Q[j * 3 + 2] = P[i * 3 + 2];
    L[j] = lab[i];
  }
  const G = new Grid(Q, L, m, reach, size * 1.5);
  G.pick = pick;
  return G;
}

function spineOf(src, m) {
  let a = src.spine || src.path || src.pts || src.points;
  if (!a && src.root && src.tip) a = [src.root, src.tip];
  if (!a || !a.length) return null;
  const flat =
    typeof a[0] === 'number'
      ? Array.from(a)
      : Array.from(a).flatMap((p) => (p.x !== undefined ? [p.x, p.y, p.z] : [p[0], p[1], p[2]]));
  if (flat.length < 6 || !flat.every(Number.isFinite)) return null;
  let P = Float32Array.from(flat);
  if (m) P = moved(P, m);
  return measure(P);
}
function measure(P) {
  const k = (P.length / 3) | 0,
    arc = new Float32Array(k);
  for (let i = 1; i < k; i++)
    arc[i] = arc[i - 1] + Math.hypot(P[i * 3] - P[i * 3 - 3], P[i * 3 + 1] - P[i * 3 - 2], P[i * 3 + 2] - P[i * 3 - 1]);
  return { k, P, arc, len: arc[k - 1] };
}
function along(S, t, o = [0, 0, 0]) {
  const d = clamp(t) * S.len,
    A = S.arc,
    P = S.P;
  let i = 1;
  while (i < S.k - 1 && A[i] < d) i++;
  const u = clamp((d - A[i - 1]) / Math.max(A[i] - A[i - 1], 1e-9)),
    a = i * 3 - 3;
  o[0] = P[a] + (P[a + 3] - P[a]) * u;
  o[1] = P[a + 1] + (P[a + 4] - P[a + 1]) * u;
  o[2] = P[a + 2] + (P[a + 5] - P[a + 2]) * u;
  return o;
}

function project(S, x, y, z) {
  const P = S.P,
    A = S.arc;
  let best = 1e30,
    t = 0;
  for (let i = 0; i < S.k - 1; i++) {
    const a = i * 3,
      ax = P[a],
      ay = P[a + 1],
      az = P[a + 2],
      bx = P[a + 3] - ax,
      by = P[a + 4] - ay,
      bz = P[a + 5] - az;
    const l2 = bx * bx + by * by + bz * bz;
    let u = l2 > 0 ? ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / l2 : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const dx = ax + bx * u - x,
      dy = ay + by * u - y,
      dz = az + bz * u - z,
      d = dx * dx + dy * dy + dz * dz;
    if (d < best) {
      best = d;
      t = A[i] + (A[i + 1] - A[i]) * u;
    }
  }
  return S.len > 0 ? t / S.len : 0;
}

function surveyed(W, n) {
  if (!W || W.length < n * 4) return { ok: false, any: false, kit: false, mz: 0 };
  const st = Math.max(1, (n / 6000) | 0);
  let any = 0,
    bad = 0,
    zero = 0,
    whole = 0,
    mz = 0,
    mx = 0;
  for (let v = 0; v < n; v += st) {
    const o = v * 4,
      x = W[o],
      y = W[o + 1],
      z = W[o + 2],
      w = W[o + 3];
    if (!(x > 0 || z > 0)) continue;
    any++;
    if (x > mx) mx = x;
    if (z > mz) mz = z;
    const c = w * 16,
      f = c - Math.floor(c);
    if (!(w > 0 && w < 1) || f < 0.03 || f > 0.97 || !Number.isFinite(y)) bad++;
    if (w === 0) {
      zero++;
      if (y === Math.round(y)) whole++;
    }
  }
  return {
    ok: any > 0 && bad <= any * 0.02 && mx <= 1.5,
    any: any > 0,
    kit: any > 0 && zero === any && whole === any,
    mz,
    mx,
  };
}

function readWind(g, n, o, src) {
  const info = surveyed(g.wind, n),
    W = g.wind,
    L = o.limb;
  if (o.raw) info.ok = false;
  else if (info.ok && src?.skel && info.mx > 0.2 && src.order.some((l) => l.kind === 7)) info.ok = false;
  else if (info.ok && isView(L) && L.length === n) {
    let same = 0,
      all = 0,
      first = -1,
      many = false;
    for (let v = 0, st = Math.max(1, (n / 2000) | 0); v < n; v += st) {
      if (!(W[v * 4] > 0)) continue;
      all++;
      if (W[v * 4 + 1] === L[v]) same++;
      if (first < 0) first = L[v];
      else if (L[v] !== first) many = true;
    }
    if (many && all && same === all) info.ok = false;
  }
  return info;
}

const calmAt = (x, z) => {
  let c = 1;
  for (const [cx, cz, a, b] of SHELTERS || []) {
    const t = clamp((Math.hypot(x - cx, z - cz) - Math.max(a, b * 0.9)) / 0.8);
    c = Math.min(c, t * t * (3 - 2 * t));
  }
  return c;
};
function classOf(kind, L) {
  switch (kind) {
    case 0:
      return L < 0.45 ? 0 : L < 1.1 ? 1 : L < 1.5 ? 12 : L < 2.4 ? 13 : 14;
    case 1:
      return L < 0.5 ? 5 : L < 1.1 ? 7 : 8;
    case 2:
      return L < 0.5 ? 4 : 11;
    case 3:
    case 6:
      return 2;
    case 5:
      return 3;
    default:
      return 4;
  }
}
function peakOf(kind, c, L, calm) {
  if (kind === 7) return 0.022 + (0.07 - 0.022) * calm;
  const [reach, , , d] = ORGANS[c],
    size = clamp(L, 0.25, 3);
  const phys = d * Math.pow(size / reach, 0.6) * reach;
  return Math.min(PEAK[c] * 1.1, Math.min(0.2, 0.22 * size, phys) / 0.25);
}

function kindOf(k, dflt) {
  if (typeof k === 'number' && k >= 0 && k < 8) return k | 0;
  if (typeof k === 'string') {
    const i = KINDS.indexOf(k);
    if (i >= 0) return i;
    if (k in ALIAS) return ALIAS[k];
  }
  return dflt;
}

function skeletonSource(sk, o = {}) {
  const list = Array.isArray(sk) ? sk : sk?.limbs || [],
    m = o.m || null,
    sc = o.scale || 1,
    dflt = kindOf(sk?.kind, o.kind ?? 4);
  const byId = new Map();
  list.forEach((l, i) => {
    if (l && l.id != null && typeof l.id !== 'object') byId.set(l.id, i);
  });
  const ids = byId.size === list.length && list.length > 0;
  const index = (p) =>
    p == null || p === false
      ? -1
      : typeof p === 'object'
        ? list.indexOf(p)
        : ids
          ? byId.has(p)
            ? byId.get(p)
            : -1
          : p >= 0 && p < list.length
            ? p | 0
            : -1;
  const N = list.map((l, i) => {
    l = l || {};
    const S = spineOf(l, m);
    const kind = kindOf(l.kind, dflt),
      still = !!l.still || l.kind === 'trunk';
    return {
      i,
      l,
      S,
      kind,
      still,
      par: index(l.parent),
      at: l.at ?? l.parentS,
      give: clamp(l.give ?? 1, 0.5, 1.3),
      bend: l.bend ?? 0.5,
      len: S ? S.len * sc : 0,
      id: -1,
      host: -1,
      top: i,
    };
  });
  const order = [],
    state = new Uint8Array(N.length);
  const visit = (i) => {
    if (state[i]) return;
    state[i] = 1;
    const n = N[i];
    if (n.par >= 0 && (state[n.par] === 1 || !N[n.par].S)) n.par = -1;
    if (n.par >= 0) visit(n.par);
    state[i] = 2;
    if (n.S) order.push(n);
  };
  for (let i = 0; i < N.length; i++) visit(i);
  for (const n of order) {
    if (n.par < 0) {
      n.at = 0;
      continue;
    }
    const P = N[n.par];
    n.at = Number.isFinite(n.at) ? clamp(n.at) : project(P.S, n.S.P[0], n.S.P[1], n.S.P[2]);
  }
  for (const n of order) n.reach = n.len;
  for (let j = order.length - 1; j >= 0; j--) {
    const n = order[j];
    if (n.par < 0) continue;
    const P = N[n.par];
    P.reach = Math.max(P.reach, n.at * P.len + n.reach);
  }
  let seed = sk?.seed;
  if (typeof seed === 'string') {
    let h = 7;
    for (const ch of seed) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
    seed = h;
  }
  if (!Number.isFinite(seed)) {
    const p = order[0]?.S.P || [0, 0, 0];
    seed = (Math.round(p[0] * 100) * 73856093) ^ (Math.round(p[2] * 100) * 19349663);
  }
  seed = (seed | 0) ^ (o.salt || 0);
  const G = {
    salt: Math.imul(seed, 2654435761) | 0,
    sc,
    list: [{ up: o.up || [0, 1, 0], p: { mat: 'leaf' } }],
    limbs: [],
    mx: 0.3,
    wc: 1,
    inst: !!o.instanced,
    skel: true,
  };
  for (const n of order) {
    const P = n.par >= 0 ? N[n.par] : null;
    if (P && !P.still) {
      n.top = P.top;
      n.a0 = P.a0 + (P.a1 - P.a0) * n.at;
      n.a1 = n.a0 + n.len / N[n.top].reach;
    } else {
      n.top = n.i;
      n.a0 = 0;
      n.a1 = n.len / Math.max(n.reach, 1e-6);
    }
    if (n.par < 0 || P.still) {
      const c = classOf(n.kind, n.reach),
        calm = o.instanced ? 1 : calmAt(n.S.P[0], n.S.P[2]);
      n.cls = c;
      n.calm = calm;
      n.peak = n.still ? 0 : peakOf(n.kind, c, n.reach, calm) * n.give;
      n.ph = 0.02 + 0.96 * hash(G.salt + n.i * 131);
      n.flut = n.kind === 7 ? 0.1 + 0.02 * calm : 0.3;
    } else {
      const T = N[n.top];
      n.cls = T.cls;
      n.calm = T.calm;
      n.peak = T.peak;
      n.ph = T.ph;
      n.flut = T.flut;
    }
    if (P && !P.still && !n.still && !n.l.own) {
      const H = N[P.host],
        at = P.s0 + (P.s1 - P.s0) * n.at;
      const keep =
        n.kind === 7
          ? n.reach > 0.3 && n.reach > 0.4 * H.len && at < 0.85
          : n.reach >= 0.15 || (n.reach > 0.5 * H.len && n.reach > 0.08);
      if (!keep && H.kind !== 6) {
        n.host = H.i;
        n.s0 = at;
        n.s1 = at + n.len / Math.max(H.full, 1e-6);
        H.far = Math.max(H.far, n.s1);
        continue;
      }
    }
    n.host = n.i;
    n.s0 = 0;
    n.s1 = 1;
    n.full = n.len;
    n.far = 1;
    n.end = n;
  }
  for (const n of order) {
    const H = N[n.host];
    if (H !== n && n.s1 >= H.far) H.end = n;
  }
  for (const n of order) {
    const H = N[n.host];
    if (H.far > 1) {
      n.s0 /= H.far;
      n.s1 /= H.far;
    }
  }
  for (const n of order) {
    if (n.host !== n.i) continue;
    const P = n.par >= 0 && !N[n.par].still ? N[n.par] : null,
      S = n.S,
      E = n.end.S,
      e = E.k * 3 - 3;
    const len = Math.max(S.len * n.far, 1e-4),
      kind = n.still ? 5 : n.kind === 7 ? 4 : n.kind;
    const acc = new Float64Array(6),
      q = [0, 0, 0];
    for (let j = 0; j <= 8; j++) {
      const t = 0.6 + 0.05 * j,
        w = t - 0.5,
        u = n.end;
      if (t > n.s1 && u !== n) along(u.S, (t - u.s0) / Math.max(u.s1 - u.s0, 1e-6), q);
      else along(S, t / n.s1, q);
      acc[0] += q[0] * w;
      acc[1] += q[1] * w;
      acc[2] += q[2] * w;
      acc[3] += w;
    }
    acc[4] = 1;
    acc[5] = 1;
    const L = (n.L = {
      i: G.limbs.length,
      kind,
      len,
      Lm: Math.max(0.03, len * sc),
      pivot: [S.P[0], S.P[1], S.P[2]],
      tip: [E.P[e], E.P[e + 1], E.P[e + 2]],
      swag: kind === 6,
      still: n.still,
      give: n.give,
      bend: n.bend,
      parent: P ? N[P.host].L : null,
      parentS: P ? clamp(P.s0 + (P.s1 - P.s0) * n.at) : 0,
      acc,
      bloom: n.kind === 7 && !n.still,
      skel: true,
      calm: n.kind === 7 ? 0.65 + 0.35 * n.calm : 1,
    });
    G.limbs.push(L);
  }
  const src = { skel: true, N, G, order, inst: !!o.instanced, sc, grid: null, map: null, live: false };
  if (ids && list.some((l, i) => l.id !== i)) src.map = byId;
  return src;
}
function settleSkeleton(src) {
  for (const n of src.order) {
    const H = src.N[n.host];
    n.id = H.L?.id ?? -1;
    if (n === H && n.id >= 0) SPINES.set(n.id, n.S);
  }
  src.live = true;
}
function skelGrid(src) {
  if (src.grid) return src.grid;
  let total = 0;
  for (const n of src.order) total += n.S.len;
  const step = Math.max(total / 20000, 0.01 / src.sc),
    pts = [],
    lab = [],
    q = [0, 0, 0];
  for (const n of src.order) {
    const k = Math.max(1, Math.ceil(n.S.len / step));
    for (let j = n.par >= 0 ? 1 : 0; j <= k; j++) {
      along(n.S, j / k, q);
      pts.push(q[0], q[1], q[2]);
      lab.push(n.i);
    }
  }
  return (src.grid = new Grid(
    Float32Array.from(pts),
    Int32Array.from(lab),
    lab.length,
    0.24 / src.sc,
    Math.max(step, 0.015 / src.sc),
  ));
}

function entries(from, out = []) {
  if (!from) return out;
  if (Array.isArray(from)) {
    for (const f of from) entries(f, out);
    return out;
  }
  if (from.parts && !from.geometry) return entries(from.parts, out);
  if (from.position) {
    out.push({ part: null, g: from, name: '', mat: null, inst: null });
    return out;
  }
  const g = from.geometry || from.g || from.part?.geometry;
  if (!g?.position) return out;
  const host = from.part && from.part.geometry !== g ? from.part : from;
  const own = host === from;
  out.push({
    part: own ? from : null,
    host: own ? null : host,
    g,
    name: from.name || host.name || '',
    mat: from.mat || host.mat || null,
    inst: own && from.instances?.length >= 16 ? from.instances : null,
  });
  return out;
}

function meshSource(list, table = TABLE) {
  let n = 0,
    ni = 0;
  for (const e of list) {
    n += (e.g.position.length / 3) | 0;
    ni += e.g.index ? e.g.index.length : 0;
  }
  const P = new Float32Array(n * 3),
    W = new Float32Array(n * 4),
    I = new Uint32Array(ni),
    lab = new Int32Array(n).fill(-1),
    use = new Uint8Array(n);
  const limbs = [],
    slot = new Map();
  let v0 = 0,
    i0 = 0;
  for (const e of list) {
    const g = e.g,
      k = (g.position.length / 3) | 0;
    P.set(g.position.subarray ? g.position.subarray(0, k * 3) : g.position, v0 * 3);
    if (g.wind) W.set(g.wind.subarray ? g.wind.subarray(0, k * 4) : g.wind, v0 * 4);
    if (g.index) {
      for (let i = 0; i < g.index.length; i++) {
        const v = g.index[i] + v0;
        I[i0 + i] = v;
        use[v] = 1;
      }
      i0 += g.index.length;
    } else use.fill(1, v0, v0 + k);
    v0 += k;
  }
  const nl = table ? table.length / F : 0;
  for (let v = 0; v < n; v++) {
    const o = v * 4;
    if (rigged(W, o)) {
      const id = Math.round(W[o + 1]) - 2;
      if (id >= nl) {
        W.fill(0, o, o + 4);
        continue;
      }
      if (!use[v]) continue;
      let s = slot.get(id);
      if (s === undefined) {
        s = limbs.length;
        slot.set(id, s);
        limbs.push({ id, peak: 0, flut: 0 });
      }
      lab[v] = s;
      const L = limbs[s];
      if (W[o] > L.peak) L.peak = W[o];
      if (W[o + 2] > L.flut) L.flut = W[o + 2];
    } else if (!(W[o + 3] < 1) || !(W[o] >= 0) || !(W[o + 2] >= 0)) W.fill(0, o, o + 4);
  }
  for (let v = 0; v < n; v++) if (!use[v] && rigged(W, v * 4)) lab[v] = slot.get(Math.round(W[v * 4 + 1]) - 2) ?? -1;
  for (const L of limbs) {
    const o = L.id * F,
      r = [table[o], table[o + 1], table[o + 2]],
      a = [table[o + 4], table[o + 5], table[o + 6]],
      len = table[o + 3];
    L.kind = Math.round(table[o + 8]) >> 3;
    L.S =
      SPINES.get(L.id) || measure(Float32Array.from([...r, r[0] + a[0] * len, r[1] + a[1] * len, r[2] + a[2] * len]));
  }
  return { skel: false, n, P, W, I, lab, use, limbs, slot, table, grid: null, live: true };
}
function meshGrid(src, reach) {
  if (!src.grid || src.grid.reach < reach) {
    const lab = new Int32Array(src.n);
    for (let v = 0; v < src.n; v++) lab[v] = src.lab[v] >= 0 ? src.lab[v] : freeLabel(src.W, v * 4);
    src.by = null;
    src.grid = gridOf(src.P, lab, src.use, src.n, reach, clamp(reach / 15, 0.004, 0.02));
  }
  return src.grid;
}

function pieces(I, n) {
  const par = new Int32Array(n).fill(-1);
  for (let i = 0; i + 2 < I.length; i += 3) {
    let a = I[i],
      b = I[i + 1],
      c = I[i + 2];
    if (par[a] < 0) par[a] = a;
    if (par[b] < 0) par[b] = b;
    if (par[c] < 0) par[c] = c;
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    while (par[b] !== b) {
      par[b] = par[par[b]];
      b = par[b];
    }
    if (a !== b) {
      if (a < b) par[b] = a;
      else {
        par[a] = b;
        a = b;
      }
    }
    while (par[c] !== c) {
      par[c] = par[par[c]];
      c = par[c];
    }
    if (a !== c) {
      if (a < c) par[c] = a;
      else par[a] = c;
    }
  }
  let nc = 0;
  for (let v = 0; v < n; v++) {
    const q = par[v];
    if (q < 0) continue;
    par[v] = q === v ? nc++ : par[q];
  }
  return { id: par, nc };
}

function perVertex(a, n, what) {
  if (a == null) return null;
  if (typeof a === 'number') return a;
  if (isView(a) && a.length === n) return a;
  console.warn(`draft bind: ${what} has ${a.length} values for ${n} vertices; using the nearest instead`);
  return null;
}
const TMP = [0, 0, 0];
const freeLabel = (W, o) => (W[o] > 0 || W[o + 2] > 0 ? -2 - (Math.round(W[o + 1] * 4096) & 0xffff) : -1);

function samplesOf(src) {
  if (src.by) return src.by;
  const G = src.grid,
    by = new Map(),
    cnt = new Map();
  for (let j = 0; j < G.n; j++) cnt.set(G.lab[j], (cnt.get(G.lab[j]) || 0) + 1);
  for (const [l, c] of cnt) by.set(l, { a: [], st: Math.max(1, Math.floor(c / 256)), i: 0 });
  for (let j = 0; j < G.n; j++) {
    const b = by.get(G.lab[j]);
    if (b.i++ % b.st === 0) b.a.push(j);
  }
  return (src.by = by);
}
function nearestOf(src, l, x, y, z) {
  const G = src.grid,
    b = samplesOf(src).get(l);
  if (!b) return -1;
  let best = 1e30,
    hit = -1;
  const Q = G.P;
  for (let t = 0; t < b.a.length; t++) {
    const j = b.a[t] * 3,
      dx = Q[j] - x,
      dy = Q[j + 1] - y,
      dz = Q[j + 2] - z,
      d = dx * dx + dy * dy + dz * dz;
    if (d < best) {
      best = d;
      hit = b.a[t];
    }
  }
  return hit < 0 ? -1 : G.pick[hit];
}

function assign(src, g, o, kit) {
  const P = g.position,
    n = (P.length / 3) | 0,
    I = g.index,
    sk = src.skel;
  const k = new Int32Array(n).fill(-1),
    s = new Float32Array(n),
    ref = sk ? null : new Int32Array(n).fill(-1);
  let limb = perVertex(o.limb, n, 'limb'),
    sv = perVertex(o.s, n, 's');
  const from = sk ? null : perVertex(o.src, n, 'src');
  if (sk && limb == null && kit) {
    const W0 = g.wind;
    limb = new Int32Array(n);
    const own = sv == null;
    if (own) sv = new Float32Array(n);
    for (let v = 0; v < n; v++) {
      limb[v] = W0[v * 4 + 1];
      if (own) sv[v] = W0[v * 4];
    }
  }
  const count = sk ? src.N.length : src.limbs.length,
    L = sk ? src.N : src.limbs;
  const sNum = typeof sv === 'number' ? clamp(sv) : -1;
  const given = (v) => {
    if (sNum >= 0) return sNum;
    const t = sv[v];
    return t > 0 ? (t < 1 ? t : 1) : 0;
  };
  const measureS = (i, v) => {
    const t = project(L[i].S, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    return L[i].kind === 6 ? 1 - Math.abs(2 * t - 1) : t;
  };
  let missed = 0;
  if (limb != null) {
    let lut = null;
    if (src.map) {
      let mx = 0;
      for (const id of src.map.keys()) if (typeof id === 'number' && id > mx) mx = id;
      lut = new Int32Array(Math.min(mx, 1 << 20) + 1).fill(-1);
      for (const [id, i] of src.map) if (id >= 0 && id < lut.length) lut[id] = i;
    }
    const ok = new Uint8Array(count);
    for (let i = 0; i < count; i++) ok[i] = L[i].S ? 1 : 0;
    const one = typeof limb === 'number';
    for (let v = 0; v < n; v++) {
      let i = (one ? limb : limb[v]) | 0;
      if (lut) i = i >= 0 && i < lut.length ? lut[i] : -1;
      if (i < 0 || i >= count || !ok[i]) continue;
      k[v] = i;
      s[v] = sv == null ? measureS(i, v) : given(v);
    }
    return { k, s, ref, missed };
  }
  const reach = o.reach > 0 ? +o.reach : sk ? Infinity : 0.3;
  let G = null;
  const grid = () => G || (G = sk ? skelGrid(src) : meshGrid(src, reach));
  const eps = sk ? 0.003 / src.sc : clamp(reach / 50, 0.002, 0.008),
    eps2 = eps * eps;
  let lx = 1e30,
    ly = 0,
    lz = 0,
    last = -1;
  const look = (v) => {
    const x = P[v * 3],
      y = P[v * 3 + 1],
      z = P[v * 3 + 2],
      dx = x - lx,
      dy = y - ly,
      dz = z - lz;
    if (dx * dx + dy * dy + dz * dz < eps2) return last;
    const g0 = grid();
    let q;
    if (!sk) q = g0.find(x, y, z, reach);
    else {
      q = g0.any(x, y, z);
      if (q >= 0 && g0.d2 > reach * reach) q = -1;
    }
    lx = x;
    ly = y;
    lz = z;
    return (last = q < 0 ? -1 : sk ? g0.lab[q] : g0.pick[q]);
  };
  const labelOf = (h) => (sk ? L[h].host : src.lab[h] >= 0 ? src.lab[h] : freeLabel(src.W, h * 4));
  const hit = new Int32Array(n).fill(-1);
  const rigid = o.rigid !== false && I && I.length >= 3 && (from == null || o.rigid === true);
  if (from != null) {
    const one = typeof from === 'number';
    for (let v = 0; v < n; v++) {
      const r = one ? from : from[v];
      hit[v] = r >= 0 && r < src.n ? r : look(v);
    }
  }
  if (rigid) {
    const { id, nc } = pieces(I, n);
    if (from == null) {
      const size = new Int32Array(nc),
        seen = new Int32Array(nc);
      for (let v = 0; v < n; v++) if (id[v] >= 0) size[id[v]]++;
      for (let v = 0; v < n; v++) {
        const c = id[v];
        if (c < 0) continue;
        const st = size[c] > 48 ? (size[c] / 32) | 0 : 1;
        hit[v] = seen[c]++ % st === 0 ? look(v) : -2;
      }
    }
    const lead = new Int32Array(nc),
      rep = new Int32Array(nc).fill(-1),
      tally = new Int32Array(nc);
    for (let v = 0; v < n; v++) {
      const h = hit[v],
        c = id[v];
      if (h < 0 || c < 0) continue;
      const l = labelOf(h);
      if (tally[c] === 0) {
        lead[c] = l;
        rep[c] = h;
        tally[c] = 1;
      } else if (lead[c] === l) tally[c]++;
      else tally[c]--;
    }
    if (sk) {
      const bd = new Float32Array(nc).fill(1e30),
        pickd = new Int32Array(nc).fill(-1),
        box = new Float32Array(nc * 6);
      for (let c = 0; c < nc; c++) box.set([1e9, 1e9, 1e9, -1e9, -1e9, -1e9], c * 6);
      for (let v = 0; v < n; v++) {
        const c = id[v];
        if (c < 0 || hit[v] < 0) continue;
        for (let d = 0; d < 3; d++) {
          const x = P[v * 3 + d];
          if (x < box[c * 6 + d]) box[c * 6 + d] = x;
          if (x > box[c * 6 + 3 + d]) box[c * 6 + 3 + d] = x;
        }
      }
      const small = (c) =>
        Math.max(box[c * 6 + 3] - box[c * 6], box[c * 6 + 4] - box[c * 6 + 1], box[c * 6 + 5] - box[c * 6 + 2]) *
          src.sc <
        0.3;
      for (let v = 0; v < n; v++) {
        const h = hit[v],
          c = id[v];
        if (h < 0 || c < 0 || (labelOf(h) !== lead[c] && !small(c))) continue;
        const S = L[h].S,
          x = P[v * 3],
          y = P[v * 3 + 1],
          z = P[v * 3 + 2],
          t = project(S, x, y, z);
        along(S, t, TMP);
        const d = (TMP[0] - x) ** 2 + (TMP[1] - y) ** 2 + (TMP[2] - z) ** 2;
        if (d < bd[c]) {
          bd[c] = d;
          pickd[c] = h;
        }
      }
      for (let v = 0; v < n; v++) {
        const c = id[v];
        if (c < 0) {
          const h = look(v);
          if (h < 0) {
            missed++;
            continue;
          }
          k[v] = h;
          s[v] = sv == null ? measureS(h, v) : given(v);
          continue;
        }
        const h = pickd[c];
        if (h < 0) {
          missed++;
          continue;
        }
        k[v] = h;
        s[v] = sv == null ? measureS(h, v) : given(v);
      }
      return { k, s, ref, missed };
    }
    const prev = new Int32Array(nc).fill(-1),
      prevV = new Int32Array(nc);
    for (let v = 0; v < n; v++) {
      const c = id[v];
      let h = hit[v];
      if (c < 0) {
        if (from == null) hit[v] = look(v);
        continue;
      }
      if (rep[c] < 0) {
        hit[v] = -1;
        continue;
      }
      const l = lead[c];
      if (h >= 0 && labelOf(h) === l) {
        prev[c] = h;
        prevV[c] = v;
        continue;
      }
      const x = P[v * 3],
        y = P[v * 3 + 1],
        z = P[v * 3 + 2];
      if (prev[c] >= 0) {
        const u = prevV[c] * 3,
          dx = x - P[u],
          dy = y - P[u + 1],
          dz = z - P[u + 2];
        if (dx * dx + dy * dy + dz * dz < 9 * eps2) {
          hit[v] = prev[c];
          continue;
        }
      }
      if (h === -2) {
        h = look(v);
        if (h >= 0 && labelOf(h) === l) {
          hit[v] = prev[c] = h;
          prevV[c] = v;
          continue;
        }
      }
      grid();
      h = nearestOf(src, l, x, y, z);
      hit[v] = prev[c] = h >= 0 ? h : rep[c];
      prevV[c] = v;
    }
  } else if (from == null) for (let v = 0; v < n; v++) hit[v] = look(v);
  for (let v = 0; v < n; v++) {
    const h = hit[v];
    if (h < 0) {
      missed++;
      continue;
    }
    if (sk) {
      k[v] = h;
      s[v] = sv == null ? measureS(h, v) : given(v);
      continue;
    }
    ref[v] = h;
    const i = src.lab[h];
    k[v] = i;
    if (i >= 0) s[v] = sv != null ? given(v) : clamp((src.W[h * 4 + 3] - 4) * 5);
  }
  return { k, s, ref, missed };
}

function legacyOf(src, A, g, W, info, st, fq) {
  const n = A.k.length,
    W0 = g.wind,
    N = src.N;
  const fk = info.mz > 0 ? 1 / Math.max(info.mz, 0.5) : 0;
  let bound = 0;
  for (let v = 0; v < n; v++) {
    const o = v * 4,
      i = A.k[v],
      f0 = W0 && info.any ? W0[o + 2] : 0;
    if (i < 0 || N[i].still || !(N[i].peak > 0)) {
      W[o] = W[o + 1] = W[o + 2] = W[o + 3] = 0;
      continue;
    }
    const L = N[i];
    let t = A.s[v];
    if (L.kind === 6) t = Math.sin(t * 1.5708);
    const a = Math.round(clamp(L.a0 + (L.a1 - L.a0) * t) * st) / st;
    W[o] = L.peak * a * Math.sqrt(a);
    W[o + 1] = L.ph;
    W[o + 2] = f0 > 0 && a > 0 ? (L.flut * Math.max(1, Math.round(clamp(f0 * fk) * fq))) / fq : 0;
    W[o + 3] = legacyW(L.cls, a);
    bound++;
  }
  return bound;
}

function stepsFor(src, A, inst) {
  if (!inst) return [48, 8];
  const used = new Set();
  for (let v = 0; v < A.k.length; v++) if (A.k[v] >= 0) used.add(src.skel ? src.N[A.k[v]].host : A.k[v]);
  const m = Math.max(1, used.size);
  for (const [st, fq] of [
    [24, 4],
    [24, 2],
    [16, 2],
    [12, 2],
    [12, 1],
    [8, 1],
    [6, 1],
    [4, 1],
    [2, 1],
  ])
    if (m * (st + 1) * (fq + 1) <= 3900) return [st, fq];
  return [1, 1];
}

function write(src, A, g, o, info, live) {
  const n = A.k.length,
    W0 = g.wind && g.wind.length >= n * 4 ? g.wind : null;
  const W = W0 instanceof Float32Array && !o.fresh ? W0 : new Float32Array(n * 4);
  const [st, fq] = stepsFor(src, A, !!o.instanced);
  let bound = 0;
  if (src.skel) {
    const N = src.N,
      keep = info.ok && W0;
    const fk = keep ? (info.mz > 0.6 ? -1 / info.mz : 1) : info.mz > 0 ? -1 / Math.max(info.mz, 0.5) : 0;
    if (!live) {
      if (keep) {
        if (W !== W0) W.set(W0.subarray(0, n * 4));
        for (let v = 0; v < n; v++) {
          const i = A.k[v];
          W[v * 4 + 2] *= (i >= 0 ? N[i].flut : 0.2) / info.mz;
        }
        g.wind = W;
        return n;
      }
      bound = legacyOf(src, A, g, W, info, st, fq);
      g.wind = W;
      return bound;
    }
    for (let v = 0; v < n; v++) {
      const q = v * 4,
        i = A.k[v];
      const x0 = W0 ? W0[q] : 0,
        f0 = W0 ? W0[q + 2] : 0;
      if (i < 0 || N[i].id < 0) {
        W[q] = W[q + 1] = W[q + 2] = W[q + 3] = 0;
        continue;
      }
      const L = N[i],
        t = clamp(L.s0 + (L.s1 - L.s0) * A.s[v]),
        s = Math.round(t * st) / st;
      let x,
        f = f0 > 0 ? (fk < 0 ? f0 * -fk * L.flut : f0 * fk) : 0;
      if (keep && !o.instanced) x = x0;
      else {
        const a = clamp(L.a0 + (L.a1 - L.a0) * A.s[v]);
        x = (L.peak * Math.round(a * st)) / st;
      }
      if (o.instanced) {
        x = FLOOR + 0.1 * s;
        f =
          f0 > 0
            ? (Math.max(1, Math.round(clamp(f0 / Math.max(info.mz, 1e-3)) * fq)) / fq) * (fk < 0 ? L.flut : info.mz)
            : 0;
      } else if (f > 0 && !keep) f = Math.max(1 / 64, Math.round(f * 64) / 64);
      if (L.still) f = 0;
      W[q] = x > FLOOR ? x : FLOOR;
      W[q + 1] = 2 + L.id;
      W[q + 2] = f;
      W[q + 3] = 4 + 0.2 * s;
      bound++;
    }
    g.wind = W;
    return bound;
  }
  const S = src.W,
    L = src.limbs;
  for (let v = 0; v < n; v++) {
    const q = v * 4,
      i = A.k[v],
      r = A.ref[v] * 4;
    if (i < 0 || !live) {
      if (r >= 0 && !rigged(S, r)) {
        W[q] = S[r];
        W[q + 1] = S[r + 1];
        W[q + 2] = S[r + 2];
        W[q + 3] = S[r + 3];
        if (S[r] > 0 || S[r + 2] > 0) bound++;
      } else W[q] = W[q + 1] = W[q + 2] = W[q + 3] = 0;
      continue;
    }
    const s = Math.round(A.s[v] * st) / st,
      M = L[i];
    let x = r >= 0 ? S[r] : M.peak * s,
      f = r >= 0 ? S[r + 2] : 0;
    if (r < 0 && W0 && info.ok) f = W0[q + 2];
    if (o.instanced) {
      x = FLOOR + M.peak * s;
      f = f > 0 ? (Math.max(1, Math.round(clamp(f / Math.max(M.flut, 1e-3)) * fq)) / fq) * Math.max(M.flut, 0.05) : 0;
    }
    W[q] = x > FLOOR ? x : FLOOR;
    W[q + 1] = 2 + M.id;
    W[q + 2] = f;
    W[q + 3] = 4 + 0.2 * s;
    bound++;
  }
  g.wind = W;
  return bound;
}

function bindTo(src, g, o = {}) {
  if (g.geometry) {
    o = { instanced: !!g.instances, ...o };
    g = g.geometry;
  }
  const t0 = now(),
    n = (g.position.length / 3) | 0;
  const live = !!src.live && (src.skel ? src.order.some((l) => l.id >= 0) : true);
  const info = readWind(g, n, o, src);
  if (src.skel && !src.order.length) {
    if (!info.ok && g.wind) g.wind = new Float32Array(n * 4);
    return { verts: n, bound: 0, missed: n, ms: 0, kept: true };
  }
  if (!src.skel && !src.limbs.length && (info.ok || !src.n) && !o.force)
    return { verts: n, bound: 0, missed: 0, ms: 0, kept: true };
  if (src.skel && !live && info.ok && info.mz <= 0.6) return { verts: n, bound: n, missed: 0, ms: 0, kept: true };
  const A = assign(src, g, o, info.kit);
  const bound = write(src, A, g, o, info, live);
  return { verts: n, bound, missed: A.missed, ms: Math.round((now() - t0) * 10) / 10 };
}

const idOf = (W, v) => (rigged(W, v * 4) ? Math.round(W[v * 4 + 1]) - 2 : -1);

function snap(src, g, reach) {
  const P = g.position,
    W = g.wind,
    I = g.index,
    n = (P.length / 3) | 0;
  const lab = new Int32Array(n),
    use = new Uint8Array(n),
    have = new Set();
  for (let i = 0; i < I.length; i++) use[I[i]] = 1;
  for (let v = 0; v < n; v++)
    if (use[v]) {
      lab[v] = idOf(W, v);
      have.add(lab[v]);
    }
  const pick = thin(P, lab, use, n, 0.01),
    by = new Map(),
    map = new Int32Array(src.n).fill(-2);
  for (const v of pick) {
    let a = by.get(lab[v]);
    if (!a) by.set(lab[v], (a = []));
    a.push(v);
  }
  for (const [l, a] of by) {
    const Q = new Float32Array(a.length * 3);
    a.forEach((v, j) => {
      Q[j * 3] = P[v * 3];
      Q[j * 3 + 1] = P[v * 3 + 1];
      Q[j * 3 + 2] = P[v * 3 + 2];
    });
    const G = new Grid(Q, null, a.length, reach);
    G.pick = a;
    by.set(l, G);
  }
  const to = (v) => {
    let m = map[v];
    if (m !== -2) return m;
    const G = by.get(src.lab[v] >= 0 ? src.limbs[src.lab[v]].id : -1);
    const q = G ? G.exact(src.P[v * 3], src.P[v * 3 + 1], src.P[v * 3 + 2], reach) : -1;
    return (map[v] = q >= 0 ? G.pick[q] : -1);
  };
  const out = new Uint32Array(src.I.length);
  let w = 0,
    want = 0;
  for (let t = 0; t + 2 < src.I.length; t += 3) {
    const a = src.I[t],
      b = src.I[t + 1],
      c = src.I[t + 2];
    if (src.lab[a] !== src.lab[b] || src.lab[a] !== src.lab[c]) continue;
    if (!have.has(src.lab[a] >= 0 ? src.limbs[src.lab[a]].id : -1)) continue;
    want++;
    const x = to(a),
      y = to(b),
      z = to(c);
    if (x < 0 || y < 0 || z < 0 || x === y || y === z || x === z) continue;
    out[w++] = x;
    out[w++] = y;
    out[w++] = z;
  }
  return want && w / 3 > want * 0.3 ? out.slice(0, w) : null;
}

function coarsen(g, budget, I = g.index) {
  const P = g.position,
    W = g.wind,
    n = (P.length / 3) | 0,
    nt = (I.length / 3) | 0;
  if (nt <= budget * 1.5) return I instanceof Uint32Array ? I : Uint32Array.from(I);
  let area = 0;
  const st = Math.max(1, (nt / 4000) | 0) * 3;
  let cnt = 0;
  for (let t = 0; t + 2 < I.length; t += st) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    cnt++;
  }
  area *= nt / Math.max(cnt, 1);
  let size = Math.max(0.004, Math.sqrt((2 * area) / budget)),
    out = null;
  const rep = new Int32Array(n);
  for (let pass = 0; pass < 4; pass++) {
    const inv = 1 / size;
    let cap = 1024;
    while (cap < Math.min(n, budget * 4) * 2) cap <<= 1;
    const T = new Int32Array(cap).fill(-1),
      K4 = new Int32Array(cap * 4),
      mask = cap - 1;
    rep.fill(-1);
    const of = (v) => {
      if (rep[v] >= 0) return rep[v];
      const a = Math.floor(P[v * 3] * inv),
        b = Math.floor(P[v * 3 + 1] * inv),
        c = Math.floor(P[v * 3 + 2] * inv),
        l = idOf(W, v);
      let h =
        (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791) ^ Math.imul(l, 2654435761)) & mask;
      for (let i = 0; i < 48; i++) {
        const j = T[h],
          o = h * 4;
        if (j < 0) {
          T[h] = v;
          K4[o] = a;
          K4[o + 1] = b;
          K4[o + 2] = c;
          K4[o + 3] = l;
          return (rep[v] = v);
        }
        if (K4[o] === a && K4[o + 1] === b && K4[o + 2] === c && K4[o + 3] === l) return (rep[v] = j);
        h = (h + 1) & mask;
      }
      return (rep[v] = v);
    };
    const seen = new Set(),
      J = new Uint32Array(Math.min(I.length, budget * 12));
    let w = 0,
      over = false;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = of(I[t]),
        b = of(I[t + 1]),
        c = of(I[t + 2]);
      if (a === b || b === c || a === c) continue;
      const lo = Math.min(a, b, c),
        hi = Math.max(a, b, c),
        mid = a + b + c - lo - hi,
        key = (lo * 4099 + mid) * 8191 + hi;
      if (seen.has(key)) continue;
      seen.add(key);
      if (w + 3 > J.length) {
        over = true;
        break;
      }
      J[w++] = a;
      J[w++] = b;
      J[w++] = c;
    }
    out = J.slice(0, w);
    if (!over && w / 3 <= budget * 1.3) break;
    size *= over ? 2 : Math.sqrt(w / 3 / budget);
  }
  return out;
}

function liveLod(I, g) {
  const P = g.position,
    W = g.wind,
    A = new Uint32Array(I.length),
    Q = new Uint32Array(I.length),
    groups = [];
  let w = 0,
    q = 0,
    G = null;
  const moves = (v) => W[v * 4] > 0 || W[v * 4 + 2] > 0;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (!moves(a) && !moves(b) && !moves(c)) {
      Q[q++] = a;
      Q[q++] = b;
      Q[q++] = c;
      continue;
    }
    if (!G || G.n >= 2400) groups.push((G = { s: w, n: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
    A[w++] = a;
    A[w++] = b;
    A[w++] = c;
    G.n += 3;
    for (let j = 0; j < 3; j++)
      for (let d = 0; d < 3; d++) {
        const x = P[I[t + j] * 3 + d];
        if (x < G.lo[d]) G.lo[d] = x;
        if (x > G.hi[d]) G.hi[d] = x;
      }
  }
  return { I: A.slice(0, w), still: q ? Q.slice(0, q) : null, groups };
}

function casterFor(job, g) {
  const n = (g.position.length / 3) | 0,
    mode = job.mode;
  if (mode === 'own') return undefined;
  if (mode === 'none' || mode === false) return false;
  let I = null;
  if (isView(mode) && job.n === n) {
    I = Uint32Array.from(mode);
    for (let i = 0; i < I.length; i++)
      if (I[i] >= n) {
        I = null;
        break;
      }
  }
  if (!I && job.src && !job.src.skel && job.src.I.length >= 3 && job.src.I.length < g.index.length)
    I = snap(job.src, g, Math.min(job.reach, 0.15));
  if (I && !isView(mode) && I.length > 3 * 30000) I = coarsen(g, 20000, I);
  if (!I) I = coarsen(g, job.inst ? 1500 : 6000);
  return liveLod(I, g);
}
function castOn(o, job) {
  const g = o?.geometry;
  if (!g?.position || !g.wind || !g.index || o.liveLod !== undefined) return;
  const C = casterFor(job, g);
  if (C === false) o.liveShadow = false;
  else if (C) o.liveLod = C;
}

let CAST = null;
const boundAny = (W) => {
  for (let o = 0; o < W.length; o += 4) if (rigged(W, o)) return true;
  return false;
};
function hookCasters(ctx, jobs) {
  const S = (ctx?.renderer || ctx?.engine?.renderer)?.shadows;
  CAST = jobs;
  if (!S || !S.casters || !jobs.size) return;
  if (S.draftCast) return;
  S.draftCast = true;
  const prev = S.casters;
  S.casters = function () {
    const L = prev.apply(this, arguments);
    if (CAST?.size)
      for (const o of L) {
        if (o.draftCast) continue;
        o.draftCast = 1;
        const g = o.geometry;
        if (!g?.wind) continue;
        let job = CAST.get(g.position);
        if (!job && (job = CAST.get(o.name)) && job.n * 4 !== g.wind.length && !boundAny(g.wind)) job = null;
        if (job)
          try {
            castOn(o, job);
          } catch (e) {
            console.warn('draft bind shadow: ' + (e.stack || e));
            o.liveShadow = false;
          }
      }
    return L;
  };
}

const isHandle = (x) => !!x && x.airHandle === true;
function sourceOf(x) {
  if (isHandle(x)) return x.src;
  if (x?.limbs && !x.geometry && !x.position) return HANDLES.get(x)?.[0]?.src || skeletonSource(x);
  const E = entries(x);
  if (!E.length) return meshSource([]);
  const key = E[0].g.wind || E[0].g.position,
    sig = E.map((e) => e.g.position);
  const c = CACHE.get(key);
  if (
    c &&
    c.table === TABLE &&
    c.sig.length === sig.length &&
    c.sig.every((p, i) => p === sig[i]) &&
    c.W0.every((w, i) => w === E[i].g.wind)
  )
    return c;
  const src = meshSource(E);
  src.sig = sig;
  src.W0 = E.map((e) => e.g.wind);
  CACHE.set(key, src);
  return src;
}

export function declare(skeleton, o = {}) {
  if (isHandle(skeleton)) return skeleton;
  const inst = !!o.instanced,
    sc = o.scale || 1,
    L = HANDLES.get(skeleton) || [];
  const had = L.find((h) => h.inst === inst && h.sc === sc && !h.m);
  if (had) return had;
  const h = {
    airHandle: true,
    skeleton,
    inst,
    sc,
    m: null,
    src: skeletonSource(skeleton, { instanced: inst, scale: sc, kind: kindOf(o.kind, 4) }),
  };
  L.push(h);
  HANDLES.set(skeleton, L);
  if (ON) {
    if (RAN) console.warn('draft bind: declare() came after the limb hook; call it before limbs are made');
    QUEUE.push(h);
  }
  return h;
}
let RAN = false;

function describe(src, i) {
  const T = src.table || TABLE,
    L = src.skel ? src.N[i] : src.limbs[i];
  if (src.skel && (!L.S || L.id < 0)) {
    const S = L.S;
    if (!S)
      return { id: -1, kind: KINDS[L.kind], root: [0, 0, 0], axis: [0, 1, 0], length: 0, travel: 0, parent: L.par };
    const e = S.k * 3 - 3,
      d = [S.P[e] - S.P[0], S.P[e + 1] - S.P[1], S.P[e + 2] - S.P[2]],
      l = Math.hypot(...d) || 1;
    return {
      id: -1,
      kind: KINDS[L.kind],
      root: [S.P[0], S.P[1], S.P[2]],
      axis: d.map((v) => v / l),
      length: S.len,
      travel: 0,
      parent: L.par,
    };
  }
  const o = L.id * F,
    pid = Math.round(T[o + 12]) - 1;
  let parent = -1;
  if (src.skel) parent = L.par;
  else if (pid >= 0) parent = src.slot.get(pid) ?? -1;
  return {
    id: L.id,
    kind: KINDS[Math.round(T[o + 8]) >> 3] || 'stem',
    root: [T[o], T[o + 1], T[o + 2]],
    axis: [T[o + 4], T[o + 5], T[o + 6]],
    length: T[o + 3],
    travel: T[o + 7],
    parent,
  };
}

export function limbsOf(x) {
  const src = sourceOf(x);
  return (src.skel ? src.N : src.limbs).map((_, i) => describe(src, i));
}

export function binder(x, base = {}) {
  const src = sourceOf(x);
  return {
    limbs: () => limbsOf(x),
    bind(g, o = {}) {
      const opt = { instanced: !!src.inst || !!g.instances, ...base, ...o };
      const geo = g.geometry || g;
      const r = bindTo(src, geo, opt);
      if (g.geometry && opt.shadow !== undefined && src.live)
        castOn(g, { mode: opt.shadow, src, n: r.verts, reach: opt.reach || 0.3, inst: opt.instanced });
      return r;
    },
    at(x0, y0, z0, out = [0, 0, 0, 0]) {
      out[0] = -1;
      out[1] = out[2] = out[3] = 0;
      if (src.skel) {
        const G = skelGrid(src),
          q = G.any(x0, y0, z0);
        if (q < 0) return out;
        const L = src.N[G.lab[q]];
        let t = project(L.S, x0, y0, z0);
        if (L.kind === 6) t = 1 - Math.abs(2 * t - 1);
        const a = clamp(L.a0 + (L.a1 - L.a0) * t);
        out[0] = L.id;
        out[1] = clamp(L.s0 + (L.s1 - L.s0) * t);
        out[2] = Math.max(FLOOR, L.peak * a);
        return out;
      }
      const reach = base.reach || 0.3,
        G = meshGrid(src, reach),
        q = G.find(x0, y0, z0, reach);
      if (q < 0) return out;
      const v = G.pick[q],
        o = v * 4,
        i = src.lab[v];
      if (i >= 0) {
        out[0] = src.limbs[i].id;
        out[1] = clamp((src.W[o + 3] - 4) * 5);
        out[2] = src.W[o];
        out[3] = src.W[o + 2];
      }
      return out;
    },
  };
}

const wants = (p) => {
  const a = p?.air;
  return !!a && typeof a === 'object' && !!(a.from || a.skeleton) && !!p.geometry?.position;
};
const posed = (p) => !!(p.skin || p.geometry.skin || p.rig || p.dynamic || p.soft || p.bind || p.flow);
const guessKind = (p) =>
  /flower|bloom|blossom/i.test(`${p.hrPlant?.kind || ''} ${p.name || ''} ${p.mat || ''}`) ? 7 : 4;
function instOf(A) {
  if (!A || A.length < 16) return { instanced: false, scale: 1 };
  let s = 0,
    n = 0;
  for (let i = 0; i + 15 < A.length && n < 16; i += 16 * Math.max(1, (A.length / 256) | 0)) {
    s += Math.hypot(A[i], A[i + 4], A[i + 8]);
    n++;
  }
  const l = Math.hypot(A[4], A[5], A[6]) || 1;
  return { instanced: true, scale: s / n || 1, up: [A[4] / l, A[5] / l, A[6] / l] };
}
const sameM = (a, b) => a === b || (!!a && !!b && a.every((v, i) => Math.abs(v - b[i]) < 1e-6));

function handleFor(p, made) {
  const a = p.air;
  if (isHandle(a.skeleton)) return a.skeleton;
  const m = placement(p),
    I = instOf(p.instances),
    L = HANDLES.get(a.skeleton) || [];
  let h = L.find((h) => h.inst === I.instanced && sameM(h.m, m));
  if (h) return h;
  h = {
    airHandle: true,
    skeleton: a.skeleton,
    inst: I.instanced,
    sc: I.scale,
    m,
    src: skeletonSource(a.skeleton, {
      ...I,
      m,
      kind: guessKind(p),
      salt: m ? Math.round(m[3] * 100) * 31 + Math.round(m[11] * 100) : 0,
    }),
  };
  L.push(h);
  HANDLES.set(a.skeleton, L);
  made?.push(h);
  return h;
}

function proxy(e, dense, m) {
  const g = { ...e.g };
  if (m) g.position = moved(g.position, m);
  if (g.wind) g.wind = Float32Array.from(g.wind);
  if (!g.index) g.index = Uint32Array.from({ length: (g.position.length / 3) | 0 }, (_, i) => i);
  const host = e.part || e.host || {};
  let mat = e.mat || dense.mat;
  if (mat !== 'leaf' && mat !== 'bark' && mat !== 'hrBloom') mat = 'leaf';
  if (mat === 'hrBloom' && !(g.uv && g.extra)) mat = 'leaf';
  return {
    name: e.name || dense.name || 'air',
    mat,
    gen: host.gen,
    geometry: g,
    ...(e.inst ? { instances: e.inst } : {}),
  };
}

function finder(parts) {
  let boxes = null;
  const boxOf = (p) => {
    const P = p.geometry.position;
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i],
        y = P[i + 1],
        z = P[i + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    return [x0, y0, z0, x1, y1, z1];
  };
  const drawn = (g) => {
    const u = new Uint8Array((g.position.length / 3) | 0),
      I = g.index;
    for (let i = 0; i < I.length; i++) u[I[i]] = 1;
    return u;
  };
  const usable = (p) =>
    p?.geometry?.wind &&
    p.geometry.position &&
    p.geometry.index?.length >= 12 &&
    /^(leaf|bark|hrBloom)$/.test(p.mat) &&
    !posed(p);
  const tol = 0.002,
    key = (x, y, z) =>
      (Math.floor(x * 100) + 5000) * 1e8 + (Math.floor(y * 100) + 5000) * 1e4 + Math.floor(z * 100) + 5000;
  return (g) => {
    boxes ||= parts.filter(usable).map((p) => ({ p, b: p.instances ? null : boxOf(p) }));
    const P = g.position,
      n = (P.length / 3) | 0;
    if (n < 3) return null;
    const b = boxOf({ geometry: g });
    const I = g.index,
      q = (I ? I[I.length >> 1] : n >> 1) * 3;
    const near = (Q, i, x, y, z) =>
      Math.abs(Q[i] - x) < tol && Math.abs(Q[i + 1] - y) < tol && Math.abs(Q[i + 2] - z) < tol;
    const mapAll = (Q, u) => {
      const H = new Map();
      for (let i = 0; i < Q.length; i += 3) {
        if (!u[i / 3]) continue;
        const x = Q[i],
          y = Q[i + 1],
          z = Q[i + 2];
        if (x < b[0] - tol || x > b[3] + tol || y < b[1] - tol || y > b[4] + tol || z < b[2] - tol || z > b[5] + tol)
          continue;
        H.set(key(x, y, z), i / 3);
      }
      const M = new Int32Array(n).fill(-1);
      let got = 0;
      for (let v = 0; v < n; v++) {
        const x = P[v * 3],
          y = P[v * 3 + 1],
          z = P[v * 3 + 2];
        let j = H.get(key(x, y, z));
        if (j === undefined)
          for (let d = 0; d < 8 && j === undefined; d++)
            j = H.get(key(x + (d & 1 ? tol : -tol), y + (d & 2 ? tol : -tol), z + (d & 4 ? tol : -tol)));
        if (j !== undefined) {
          M[v] = j;
          got++;
        }
      }
      return got > n * 0.8 ? M : null;
    };
    for (const B of boxes) {
      const { p, b: c } = B;
      if (p.instances) continue;
      if (
        c[0] > b[0] + tol ||
        c[1] > b[1] + tol ||
        c[2] > b[2] + tol ||
        c[3] < b[3] - tol ||
        c[4] < b[4] - tol ||
        c[5] < b[5] - tol
      )
        continue;
      const Q = p.geometry.position;
      let found = false;
      const x = P[q],
        y = P[q + 1],
        z = P[q + 2];
      for (let i = 0; i < Q.length; i += 3)
        if (
          Math.abs(Q[i] - x) < tol &&
          Math.abs(Q[i + 1] - y) < tol &&
          Math.abs(Q[i + 2] - z) < tol &&
          (B.u ||= drawn(p.geometry))[i / 3]
        ) {
          found = true;
          break;
        }
      if (found) {
        const M = mapAll(Q, B.u);
        if (M) return { p, M, o: -1 };
      }
    }
    for (const B of boxes) {
      const { p } = B,
        A = p.instances;
      if (!A || ((p.geometry.position.length / 3) | 0) < n * 0.8) continue;
      for (let o = 0; o + 15 < A.length; o += 16) {
        const x = A[o + 3],
          y = A[o + 7],
          z = A[o + 11],
          pad = 3;
        if (x < b[0] - pad || x > b[3] + pad || y < b[1] - pad || y > b[4] + pad || z < b[2] - pad || z > b[5] + pad)
          continue;
        const R = p.geometry.position,
          m = A.subarray(o, o + 12),
          f0 = p.geometry.index[0] * 3,
          w = xf(m, R[f0], R[f0 + 1], R[f0 + 2]);
        if (
          w[0] < b[0] - tol ||
          w[0] > b[3] + tol ||
          w[1] < b[1] - tol ||
          w[1] > b[4] + tol ||
          w[2] < b[2] - tol ||
          w[2] > b[5] + tol
        )
          continue;
        let found = false;
        for (let i = 0; i < P.length; i += 3)
          if (near(P, i, w[0], w[1], w[2])) {
            found = true;
            break;
          }
        if (found) {
          const M = mapAll(moved(R, m), (B.u ||= drawn(p.geometry)));
          if (M) return { p, M, o };
        }
      }
    }
    return null;
  };
}

export function plan(parts, ctx) {
  RAN = false;
  TABLE = null;
  SPINES.clear();
  for (const [sk, L] of HANDLES) {
    const keep = L.filter((h) => QUEUE.includes(h));
    if (keep.length) HANDLES.set(sk, keep);
    else HANDLES.delete(sk);
  }
  const mine = parts.filter(wants);
  if (!mine.length && !QUEUE.length) {
    CAST = null;
    return null;
  }
  const base = parts.filter((p) => !wants(p));
  const byWind = new Map(),
    byPos = new Map();
  for (const p of base) {
    const g = p?.geometry;
    if (!g?.position) continue;
    if (g.wind && !byWind.has(g.wind)) byWind.set(g.wind, p);
    if (!byPos.has(g.position)) byPos.set(g.position, p);
  }
  const find = finder(base),
    jobs = [],
    groups = new Map(),
    made = QUEUE.splice(0),
    extra = new Map(),
    shared = new Map();
  for (const p of mine) {
    const a = p.air;
    try {
      if (posed(p)) continue;
      const job = { p, a, held: SKIP.test(p.name || '') };
      jobs.push(job);
      if (a.skeleton) {
        job.h = job.held
          ? {
              src: skeletonSource(a.skeleton.skeleton || a.skeleton, {
                ...instOf(p.instances),
                m: placement(p),
                kind: guessKind(p),
              }),
            }
          : handleFor(p, made);
        continue;
      }
      const m = placement(p),
        E = entries(a.from),
        inst = !!p.instances;
      const sig = E.length ? E[0].g.position : a.from;
      let list = groups.get(sig);
      if (!list) groups.set(sig, (list = []));
      let G = list.find(
        (G) =>
          G.inst === inst &&
          sameM(G.m, m) &&
          G.E.length === E.length &&
          G.E.every((e, i) => e.g.position === E[i].g.position),
      );
      if (!G) {
        G = { E, m, inst, items: [] };
        list.push(G);
        for (const e of E) {
          let it = !m && shared.get(e.g.position);
          if (!it) {
            const here = !m && (byWind.get(e.g.wind) || byPos.get(e.g.position));
            if (here && here.geometry.position === e.g.position && here.geometry.index?.length >= 12)
              it = { p: here, e, here: true };
            else if (here && here.geometry.position === e.g.position && e.g.index?.length >= 12)
              it = { p: proxy(e, p, m), e };
            else {
              const q = proxy(e, p, m);
              it = { p: q, e };
              if (!m && !e.inst && !inst) {
                const f = find(q.geometry);
                if (f) it.twin = f;
              }
            }
            if (!it.here && !it.twin) {
              let L = extra.get(p);
              if (!L) extra.set(p, (L = []));
              L.push(it.p);
            }
            if (!m) shared.set(e.g.position, it);
          }
          G.items.push(it);
        }
      }
      job.G = G;
    } catch (err) {
      console.warn(`draft bind ${p.name}: ` + (err.stack || err));
    }
  }
  const out = [];
  for (const p of parts) {
    if (!wants(p)) out.push(p);
    else if (extra.has(p)) out.push(...extra.get(p));
  }
  return { parts: out, jobs, made, groups: [...groups.values()].flat(), ctx };
}

export function addSkeletons(B, plants) {
  for (const h of B.made) if (h.src.G.limbs.length) plants.push(h.src.G);
}

function bakeLimb(T, st, id, m, memo) {
  let c = memo.get(id);
  if (c !== undefined) return c;
  if (st.nl >= MAX) return -1;
  const o = id * F,
    pid = Math.round(T[o + 12]) - 1,
    par = pid >= 0 ? bakeLimb(T, st, pid, m, memo) : -1;
  if (st.nl >= MAX) return -1;
  c = st.nl++;
  const q = c * F;
  T.copyWithin(q, o, o + F);
  const r = xf(m, T[o], T[o + 1], T[o + 2]),
    d = xd(m, T[o + 4] * T[o + 3], T[o + 5] * T[o + 3], T[o + 6] * T[o + 3]),
    l = Math.hypot(...d) || 1e-6;
  const ih =
    m[3] * m[3] + m[7] * m[7] + m[11] * m[11] > 1e-6 ? fract(m[3] * 0.7313 + m[7] * 1.3711 + m[11] * 0.5179) : 0;
  T.set([r[0], r[1], r[2], l, d[0] / l, d[1] / l, d[2] / l], q);
  T[q + 9] = fract(T[o + 9] + ih);
  T[q + 10] = fract(T[o + 10] + ih * 1.7);
  T[q + 12] = par + 1;
  T[q + 15] = 0;
  const S = SPINES.get(id);
  if (S) SPINES.set(c, measure(moved(S.P, m)));
  memo.set(id, c);
  return c;
}

export function keepSpines(plants) {
  for (const G of plants)
    for (const L of G.limbs)
      if (L.id != null && L.spine?.pts && L.spine.k >= 2) {
        const S = measure(Float32Array.from(L.spine.pts).slice(0, L.spine.k * 3));
        if (S.len > 1e-4) SPINES.set(L.id, S);
      }
}

export function finish(B, T, nl, stats) {
  const t0 = now(),
    st = { nl },
    rep = (stats.bound = { parts: 0, verts: 0, bound: 0, missed: 0, twins: 0, ms: 0 });
  for (const h of B.made) settleSkeleton(h.src);
  const memos = new Map(),
    memoOf = (A, o) => {
      let M = memos.get(A);
      if (!M) memos.set(A, (M = new Map()));
      let m = M.get(o);
      if (!m) M.set(o, (m = new Map()));
      return m;
    };
  const remap = (W, m, memo) => {
    for (let o = 0; o < W.length; o += 4)
      if (rigged(W, o)) {
        const c = bakeLimb(T, st, Math.round(W[o + 1]) - 2, m, memo);
        if (c < 0) W.fill(0, o, o + 4);
        else W[o + 1] = 2 + c;
      }
    return W;
  };
  const live = () => T.subarray(0, st.nl * F);
  for (const G of B.groups) {
    const list = [];
    for (const it of G.items) {
      const g = it.p.geometry;
      if (it.twin) {
        const { p, M, o } = it.twin,
          S = p.geometry.wind,
          W = Float32Array.from(g.wind);
        rep.twins++;
        for (let v = 0; v < M.length; v++) if (M[v] >= 0) for (let c = 0; c < 4; c++) W[v * 4 + c] = S[M[v] * 4 + c];
        if (o >= 0) remap(W, p.instances.subarray(o, o + 12), memoOf(p.instances, o));
        list.push({ g: { position: g.position, index: g.index, wind: W } });
        continue;
      }
      const A = it.p.instances;
      if (A && A.length >= 16 && !G.inst && g.wind) {
        for (let o = 0; o + 15 < A.length && o < 16 * 256; o += 16) {
          const m = A.subarray(o, o + 12);
          list.push({
            g: {
              position: moved(g.position, m),
              index: g.index,
              wind: remap(Float32Array.from(g.wind), m, memoOf(A, o)),
            },
          });
        }
        continue;
      }
      list.push({ g: it.here && it.e.g.index !== g.index && it.e.g.index ? { ...g, index: it.e.g.index } : g });
    }
    G.src = meshSource(list, live());
    if (G.items.length === list.length && G.items.every((it) => !it.twin)) {
      G.src.sig = G.E.map((e) => e.g.position);
      G.src.W0 = G.E.map((e) => e.g.wind);
      G.keep = true;
    }
  }
  const users = new Map();
  for (const p of B.parts) {
    const w = p?.geometry?.wind;
    if (w) users.set(w, 2);
  }
  for (const j of B.jobs) {
    const w = j.p.geometry.wind;
    if (w) users.set(w, (users.get(w) || 0) + 1);
  }
  const casts = new Map();
  for (const j of B.jobs) {
    const { p, a } = j,
      g = p.geometry,
      src = j.h ? j.h.src : j.G?.src;
    if (!src) continue;
    try {
      if (j.held) {
        restOne(p);
        continue;
      }
      const fresh = (users.get(g.wind) || 0) > 1,
        inst = !!p.instances;
      const r = bindTo(src, g, {
        src: a.src,
        limb: a.limb,
        s: a.s,
        rigid: a.rigid,
        reach: a.reach,
        instanced: inst,
        fresh,
        raw: a.raw,
      });
      DONE.add(g.wind);
      rep.parts++;
      rep.verts += r.verts;
      rep.bound += r.bound;
      rep.missed += r.missed;
      if (a.shadow !== 'own' && p.castShadow !== false && g.wind && (r.bound || (r.kept && !src.skel))) {
        const job = { mode: a.shadow ?? 'proxy', src, n: r.verts, reach: a.reach || 0.3, inst };
        casts.set(g.position, job);
        if (p.name && !casts.has(p.name)) casts.set(p.name, job);
      }
    } catch (err) {
      rep.error = String(err.stack || err);
      console.warn(`draft bind ${p.name}: ` + rep.error);
    }
  }
  hookCasters(B.ctx, casts);
  rep.ms = Math.round(now() - t0);
  return st.nl;
}

export function remember(T, B) {
  TABLE = T;
  RAN = true;
  if (B)
    for (const G of B.groups)
      if (G.src) {
        G.src.table = T;
        if (G.keep && G.E.length) CACHE.set(G.E[0].g.wind || G.E[0].g.position, G.src);
      }
}

function restOne(p) {
  const a = p.air,
    g = p.geometry,
    n = (g.position.length / 3) | 0;
  if (posed(p) || (g.wind && DONE.has(g.wind))) return null;
  const info = readWind(g, n, a);
  let r = null;
  if (a.skeleton) {
    if (!(info.ok && info.mz <= 0.6 && info.mx <= 0.2)) {
      const sk = isHandle(a.skeleton) ? a.skeleton.skeleton : a.skeleton;
      const src = skeletonSource(sk, { ...instOf(p.instances), m: placement(p), kind: guessKind(p) });
      r = bindTo(src, g, {
        limb: a.limb,
        s: a.s,
        rigid: a.rigid,
        reach: a.reach,
        instanced: !!p.instances,
        fresh: true,
        raw: a.raw,
      });
    }
  } else if (!info.ok) {
    const m = placement(p),
      list = [];
    for (const e of entries(a.from)) {
      const q = proxy(e, p, m);
      if (q.instances && !p.instances)
        for (let o = 0; o + 15 < q.instances.length && o < 16 * 256; o += 16)
          list.push({ g: { ...q.geometry, position: moved(q.geometry.position, q.instances, o) } });
      else list.push({ g: q.geometry });
    }
    if (list.length)
      r = bindTo(meshSource(list, null), g, {
        src: a.src,
        rigid: a.rigid,
        reach: a.reach,
        instanced: !!p.instances,
        fresh: true,
        force: true,
      });
  }
  if (g.wind) DONE.add(g.wind);
  return r;
}

export function rest(parts, ctx) {
  let n = 0;
  for (const p of parts)
    if (wants(p))
      try {
        if (restOne(p)) n++;
      } catch (e) {
        console.warn(`draft bind ${p.name}: ` + (e.stack || e));
      }
  if (n) ctx?.engine?.loadLog?.push(`draft rest: ${n} parts`);
  return parts;
}

function restObject(p, o, e) {
  if (!o || !wants(p)) return o;
  const g = p.geometry,
    was = g.wind,
    og = o.geometry;
  try {
    if (restOne(p)) {
      RESTED.set(g.wind, was);
      if (e && (e.draftRest = (e.draftRest || 0) + 1) === 1)
        e.loadLog?.push('draft rest: old-style wind for parts with air');
    }
    if (!og || og === g || og.wind === g.wind || !og.position) return o;
    if (g.wind && RESTED.has(g.wind) && RESTED.get(g.wind) === og.wind) o.geometry = { ...og, wind: g.wind };
    else if (
      !(g.wind && DONE.has(g.wind) && !RESTED.has(g.wind)) &&
      !(og.wind && (DONE.has(og.wind) || boundAny(og.wind)))
    ) {
      const q = { ...p, geometry: { ...og } };
      if (restOne(q)) o.geometry = q.geometry;
    }
  } catch (err) {
    console.warn(`draft bind ${p.name}: ` + (err.stack || err));
  }
  return o;
}
const RESTED = new WeakMap();
if (typeof document !== 'undefined')
  import('../perf/module.js')
    .then((m) => {
      const perf = m.default;
      if (!perf?.object || perf.draftRest) return;
      perf.draftRest = true;
      const prev = perf.object;
      perf.object = function (p, o, e) {
        return restObject(p, prev.call(this, p, o, e), e);
      };
    })
    .catch(() => {});
