import { Geo, MAT } from '../../../station/geo.js';
export { Geo, MAT };
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export function rng(seed = 1) {
  let s = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0 || 1;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (a, b) => a + (b - a) * f();
  f.i = (n) => Math.floor(f() * n);
  return f;
}
export function h1(i, j = 0, k = 0) {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k | 0, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h & 0xffff) / 65535;
}
export function vnoise(x, y, z = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = mix(mix(h1(i, j, k), h1(i + 1, j, k), u), mix(h1(i, j + 1, k), h1(i + 1, j + 1, k), u), v);
  const b = mix(mix(h1(i, j, k + 1), h1(i + 1, j, k + 1), u), mix(h1(i, j + 1, k + 1), h1(i + 1, j + 1, k + 1), u), v);
  return mix(a, b, w);
}
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const nrm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const u8 = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);

export class M extends Geo {
  constructor(cap = 2048) {
    super(cap);
    this.base = [1, 1, 1];
  }
  mat_(m, o = {}) {
    this.set(m, o);
    this.base = o.tint || [1, 1, 1];
    this.ao0 = o.ao ?? 1;
    this.cav0 = o.cavity ?? 0;
    this.wear0 = o.wear ?? 0.3;
    this.m0 = m;
    return this;
  }
  put(p, n, A, u = 0, v = 0) {
    const k = A ? (A.k ?? 1) : 1,
      ao = (A && A.ao !== undefined ? A.ao : 1) * (this.ao0 ?? 1),
      cav = A && A.cav !== undefined ? A.cav : (this.cav0 ?? 0);
    const wear = A && A.wear !== undefined ? A.wear : (this.wear0 ?? 0.3),
      t = (A && A.t) || this.base;
    const mat = A && A.mat !== undefined ? A.mat : this.mat,
      seed = A && A.seed !== undefined ? A.seed : this.seed;
    this.p0 = (mat | (u8(seed) << 8) | (u8(wear) << 16) | (u8(cav) << 24)) >>> 0;
    this.p1 = (u8((t[0] * k) / 2) | (u8((t[1] * k) / 2) << 8) | (u8((t[2] * k) / 2) << 16) | (u8(ao) << 24)) >>> 0;
    return this.v(p[0], p[1], p[2], n[0], n[1], n[2], u, v);
  }
}

export function surf(g, nu, nv, f, o = {}) {
  const W = nu + 1,
    S = new Array(W * (nv + 1));
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) S[j * W + i] = f(i, j);
  const FN = new Array(nu * nv);
  let sgn = 0;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = S[j * W + i].p,
        b = S[j * W + i + 1].p,
        c = S[(j + 1) * W + i + 1].p,
        d = S[(j + 1) * W + i].p;
      const n = cross(sub(c, a), sub(d, b));
      FN[j * nu + i] = n;
      if (o.out) sgn += dot(n, o.out(a, i, j));
    }
  const flip = o.out ? sgn < 0 : !!o.flip;
  const cr = o.crease ?? 0.7;
  const UN = FN.map((n) => nrm(flip ? mul(n, -1) : n));
  const corner = (i, j, ci, cj) => {
    const s = S[j * W + i];
    if (s.n) return s.n;
    const n0 = UN[cj * nu + ci];
    if (cr >= 1) return n0;
    let x = 0,
      y = 0,
      z = 0;
    for (let b = j - 1; b <= j; b++) {
      if (b < 0 || b >= nv) continue;
      for (let a0 = i - 1; a0 <= i; a0++) {
        let a = a0;
        if (a < 0 || a >= nu) {
          if (!o.wrapU) continue;
          a = (a + nu) % nu;
        }
        const n = UN[b * nu + a];
        if (dot(n, n0) < cr) continue;
        const w = len(FN[b * nu + a]);
        x += n[0] * w;
        y += n[1] * w;
        z += n[2] * w;
      }
    }
    return nrm([x, y, z]);
  };
  const cache = cr < 1 && !o.cell ? new Map() : null;
  const vert = (i, j, ci, cj, C) => {
    const n = corner(i, j, ci, cj),
      s = S[j * W + i];
    let key;
    if (cache) {
      key =
        (j * W + i) * 4096 +
        (((Math.round(n[0] * 7) + 8) << 8) | ((Math.round(n[1] * 7) + 8) << 4) | (Math.round(n[2] * 7) + 8));
      const r = cache.get(key);
      if (r !== undefined) return r;
    }
    const A = C ? { ...s, ...C, k: (s.k ?? 1) * (C.k ?? 1), ao: (s.ao ?? 1) * (C.ao ?? 1) } : s;
    const r = g.put(s.p, n, A, s.u ?? i * 0.2, s.v ?? j * 0.2);
    if (cache) cache.set(key, r);
    return r;
  };
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      if (o.skip && o.skip(i, j)) continue;
      if (len(FN[j * nu + i]) < 1e-10) continue;
      const C = o.cell ? o.cell(i, j, UN[j * nu + i]) : null;
      const a = vert(i, j, i, j, C),
        b = vert(i + 1, j, i, j, C),
        c = vert(i + 1, j + 1, i, j, C),
        d = vert(i, j + 1, i, j, C);
      if (flip) g.quad(a, d, c, b);
      else g.quad(a, b, c, d);
    }
  return S;
}

export function quad(g, a, b, c, d, hint, A, nOver) {
  let n = cross(sub(c, a), sub(d, b));
  const l = len(n);
  if (l < 1e-10) return;
  n = mul(n, 1 / l);
  if (hint && dot(n, hint) < 0) {
    const t = b;
    b = d;
    d = t;
    n = mul(n, -1);
  }
  const N = nOver || n,
    lu = len(sub(b, a)),
    lv = len(sub(d, a));
  const at = (q) => (typeof A === 'function' ? A(q, n) : A);
  g.quad(g.put(a, N, at(a), 0, 0), g.put(b, N, at(b), lu, 0), g.put(c, N, at(c), lu, lv), g.put(d, N, at(d), 0, lv));
}
export function tri(g, a, b, c, hint, A) {
  let n = cross(sub(b, a), sub(c, a));
  const l = len(n);
  if (l < 1e-10) return;
  n = mul(n, 1 / l);
  if (hint && dot(n, hint) < 0) {
    const t = b;
    b = c;
    c = t;
    n = mul(n, -1);
  }
  g.tri(g.put(a, n, A, 0, 0), g.put(b, n, A, 0.3, 0), g.put(c, n, A, 0, 0.3));
}
export function fan(g, pts, hint, A) {
  const c = mul(
    pts.reduce((s, p) => add(s, p), [0, 0, 0]),
    1 / pts.length,
  );
  for (let i = 0; i < pts.length; i++) tri(g, c, pts[i], pts[(i + 1) % pts.length], hint, A);
}

export function lathe(g, cx, cz, prof, seg, o = {}) {
  const a0 = o.a0 ?? 0,
    a1 = o.a1 ?? TAU,
    full = a1 - a0 > 6.28;
  let acc = 0;
  const vs = prof.map((p, i) => {
    if (i) acc += Math.hypot(p[0] - prof[i - 1][0], p[1] - prof[i - 1][1]);
    return acc;
  });
  const R = Math.max(0.1, ...prof.map((p) => p[0]));
  return surf(
    g,
    seg,
    prof.length - 1,
    (i, j) => {
      const t = a0 + ((a1 - a0) * i) / seg,
        P = prof[j];
      let r = P[0],
        y = P[1],
        A = P[2] || {};
      if (o.mod) {
        const m = o.mod(r, y, t, i, j);
        r = m.r ?? r;
        y = m.y ?? y;
        A = { ...A, ...m, k: (A.k ?? 1) * (m.k ?? 1), ao: (A.ao ?? 1) * (m.ao ?? 1) };
      }
      return { ...A, p: [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r], u: t * R, v: vs[j] };
    },
    { flip: !o.inside, crease: o.crease ?? 0.75, wrapU: full, cell: o.cell },
  );
}

export function circ(n, rx, ry = rx, ph = 0) {
  const k = n >= 8 ? 1 : Math.sqrt(TAU / n / Math.sin(TAU / n)) * 0.5 + 0.5 * (1 / Math.cos(Math.PI / n)) * 0.97;
  const s = n >= 8 ? 1 : Math.min(1.12, k);
  return Array.from({ length: n }, (_, i) => {
    const a = ph + (i / n) * TAU;
    return [Math.cos(a) * rx * s, Math.sin(a) * ry * s];
  });
}
export function rect(w, h, ch = 0, cy = 0) {
  const x = w / 2,
    y = h / 2;
  if (ch <= 0)
    return [
      [-x, cy - y],
      [x, cy - y],
      [x, cy + y],
      [-x, cy + y],
    ];
  return [
    [-x + ch, cy - y],
    [x - ch, cy - y],
    [x, cy - y + ch],
    [x, cy + y - ch],
    [x - ch, cy + y],
    [-x + ch, cy + y],
    [-x, cy + y - ch],
    [-x, cy - y + ch],
  ];
}

export function sweep(g, path, sec, o = {}) {
  const n = path.length,
    m = sec.length;
  const T = path.map((p, i) => nrm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])));
  const fr = path.map((p, i) => {
    let up = typeof o.out === 'function' ? o.out(i, p) : o.out || [0, 1, 0];
    if (Math.abs(dot(up, T[i])) > 0.97) up = Math.abs(T[i][0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
    const X = nrm(cross(up, T[i])),
      Y = cross(T[i], X);
    return [X, Y];
  });
  let acc = 0;
  const vs = path.map((p, i) => (acc += i ? len(sub(p, path[i - 1])) : 0));
  const L = acc || 1;
  const pt = (i, k) => {
    const s = sec[k % m],
      t = vs[i] / L;
    let sc = o.scale ? o.scale(t, i) : 1;
    if (typeof sc === 'number') sc = [sc, sc];
    const [X, Y] = fr[i];
    return mad(mad(path[i], X, s[0] * sc[0]), Y, s[1] * sc[1]);
  };
  const closed = o.closed !== false;
  const nu = closed ? m : m - 1;
  let area = 0;
  for (let k = 0; k < m; k++) {
    const a = sec[k],
      b = sec[(k + 1) % m];
    area += a[0] * b[1] - b[0] * a[1];
  }
  surf(
    g,
    nu,
    n - 1,
    (k, i) => {
      const t = vs[i] / L,
        A = o.attr ? o.attr(t, i, k % m, sec[k % m]) : {};
      return { ...A, p: pt(i, k), u: (k / m) * 0.6, v: vs[i] };
    },
    { flip: area < 0, crease: o.crease ?? 0.6, wrapU: closed, cell: o.cell },
  );
  if (o.caps) {
    const A = o.attr ? o.attr(0.5, n >> 1, 0, sec[0]) : {};
    fan(
      g,
      sec.map((_, k) => pt(0, k)),
      mul(T[0], -1),
      A,
    );
    fan(
      g,
      sec.map((_, k) => pt(n - 1, k)),
      T[n - 1],
      A,
    );
  }
}

export function ball(g, c, r, seg, o = {}) {
  const m = Math.max(3, o.rings ?? seg >> 1),
    sy = o.sy ?? 1,
    prof = [];
  for (let i = 0; i <= m; i++) {
    const t = -Math.PI / 2 + (i / m) * Math.PI;
    prof.push([Math.max(0.002, Math.cos(t) * r), c[1] + Math.sin(t) * r * sy, o.attr ? o.attr(Math.sin(t)) : {}]);
  }
  lathe(g, c[0], c[2], prof, seg, { crease: 0.2, mod: o.mod });
}

export function box(g, F, x0, y0, z0, x1, y1, z1, skip = 0, A) {
  const P = (i, j, k) => F(i ? x1 : x0, j ? y1 : y0, k ? z1 : z0),
    c = F((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const faces = [
    [P(0, 0, 0), P(0, 1, 0), P(0, 1, 1), P(0, 0, 1)],
    [P(1, 0, 0), P(1, 1, 0), P(1, 1, 1), P(1, 0, 1)],
    [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)],
    [P(0, 1, 0), P(1, 1, 0), P(1, 1, 1), P(0, 1, 1)],
    [P(0, 0, 0), P(1, 0, 0), P(1, 1, 0), P(0, 1, 0)],
    [P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)],
  ];
  faces.forEach((q, i) => {
    if (skip & (1 << i)) return;
    quad(g, q[0], q[1], q[2], q[3], sub(lerp3(q[0], q[2], 0.5), c), A);
  });
}

export function simplify(P, tol, forced) {
  if (P.length <= 2 || tol <= 0) return P;
  const keep = new Uint8Array(P.length);
  keep[0] = keep[P.length - 1] = 1;
  const stack = [];
  let last = 0;
  for (let i = 1; i < P.length; i++)
    if (i === P.length - 1 || (forced && forced(P[i], i))) {
      keep[i] = 1;
      stack.push([last, i]);
      last = i;
    }
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b - a < 2) continue;
    const dx = P[b][0] - P[a][0],
      dy = P[b][1] - P[a][1],
      l2 = dx * dx + dy * dy || 1e-12;
    let best = -1,
      bi = -1;
    for (let i = a + 1; i < b; i++) {
      const t = clamp(((P[i][0] - P[a][0]) * dx + (P[i][1] - P[a][1]) * dy) / l2);
      const d = Math.hypot(P[i][0] - P[a][0] - dx * t, P[i][1] - P[a][1] - dy * t);
      if (d > best) {
        best = d;
        bi = i;
      }
    }
    if (best > tol) {
      keep[bi] = 1;
      stack.push([a, bi], [bi, b]);
    }
  }
  return P.filter((_, i) => keep[i]);
}

function triData(g) {
  const n = g.ni / 3,
    T = new Float32Array(n * 9),
    A = new Float32Array(n),
    C = new Float32Array(n + 1);
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < 3; k++) {
      const v = g.idx[t * 3 + k] * 8;
      T[t * 9 + k * 3] = g.f[v];
      T[t * 9 + k * 3 + 1] = g.f[v + 1];
      T[t * 9 + k * 3 + 2] = g.f[v + 2];
    }
    const o = t * 9,
      ux = T[o + 3] - T[o],
      uy = T[o + 4] - T[o + 1],
      uz = T[o + 5] - T[o + 2],
      vx = T[o + 6] - T[o],
      vy = T[o + 7] - T[o + 1],
      vz = T[o + 8] - T[o + 2];
    A[t] = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    C[t + 1] = C[t] + A[t];
  }
  return { n, T, A, C, area: C[n] };
}
function samples(D, N, seed = 7) {
  const R = rng(seed),
    out = new Float32Array(N * 3);
  for (let s = 0; s < N; s++) {
    const x = ((s + R()) / N) * D.area;
    let lo = 0,
      hi = D.n - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (D.C[m + 1] < x) lo = m + 1;
      else hi = m;
    }
    let u = R(),
      v = R();
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const o = lo * 9,
      T = D.T;
    for (let k = 0; k < 3; k++)
      out[s * 3 + k] = T[o + k] + u * (T[o + 3 + k] - T[o + k]) + v * (T[o + 6 + k] - T[o + k]);
  }
  return out;
}
function dist2(px, py, pz, T, o) {
  const ax = T[o],
    ay = T[o + 1],
    az = T[o + 2],
    bx = T[o + 3],
    by = T[o + 4],
    bz = T[o + 5],
    cx = T[o + 6],
    cy = T[o + 7],
    cz = T[o + 8];
  const abx = bx - ax,
    aby = by - ay,
    abz = bz - az,
    acx = cx - ax,
    acy = cy - ay,
    acz = cz - az;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  const q = (x, y, z) => (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return q(ax, ay, az);
  const bpx = px - bx,
    bpy = py - by,
    bpz = pz - bz,
    d3 = abx * bpx + aby * bpy + abz * bpz,
    d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return q(bx, by, bz);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return q(ax + v * abx, ay + v * aby, az + v * abz);
  }
  const cpx = px - cx,
    cpy = py - cy,
    cpz = pz - cz,
    d5 = abx * cpx + aby * cpy + abz * cpz,
    d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return q(cx, cy, cz);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return q(ax + w * acx, ay + w * acy, az + w * acz);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return q(bx + w * (cx - bx), by + w * (cy - by), bz + w * (cz - bz));
  }
  const den = 1 / (va + vb + vc || 1e-20),
    v = vb * den,
    w = vc * den;
  return q(ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w);
}
function accel(D, cell) {
  const T = D.T,
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < T.length; i += 3)
    for (let k = 0; k < 3; k++) {
      if (T[i + k] < lo[k]) lo[k] = T[i + k];
      if (T[i + k] > hi[k]) hi[k] = T[i + k];
    }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 0.1);
  cell = Math.max(cell, ext / 24);
  const nx = Math.floor((hi[0] - lo[0]) / cell) + 1,
    ny = Math.floor((hi[1] - lo[1]) / cell) + 1,
    nz = Math.floor((hi[2] - lo[2]) / cell) + 1;
  const cells = new Array(nx * ny * nz);
  const ci = (x, k, n) => Math.min(n - 1, Math.max(0, Math.floor((x - lo[k]) / cell)));
  for (let t = 0; t < D.n; t++) {
    const o = t * 9;
    const i0 = ci(Math.min(T[o], T[o + 3], T[o + 6]), 0, nx),
      i1 = ci(Math.max(T[o], T[o + 3], T[o + 6]), 0, nx);
    const j0 = ci(Math.min(T[o + 1], T[o + 4], T[o + 7]), 1, ny),
      j1 = ci(Math.max(T[o + 1], T[o + 4], T[o + 7]), 1, ny);
    const k0 = ci(Math.min(T[o + 2], T[o + 5], T[o + 8]), 2, nz),
      k1 = ci(Math.max(T[o + 2], T[o + 5], T[o + 8]), 2, nz);
    for (let k = k0; k <= k1; k++)
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const c = (k * ny + j) * nx + i;
          (cells[c] ||= []).push(o);
        }
  }
  const stamp = new Int32Array(D.n);
  let st = 0;
  return (px, py, pz) => {
    st++;
    const ci0 = ci(px, 0, nx),
      cj0 = ci(py, 1, ny),
      ck0 = ci(pz, 2, nz);
    let best = 1e18;
    const maxR = Math.max(nx, ny, nz);
    for (let r = 0; r <= maxR; r++) {
      for (let k = ck0 - r; k <= ck0 + r; k++) {
        if (k < 0 || k >= nz) continue;
        for (let j = cj0 - r; j <= cj0 + r; j++) {
          if (j < 0 || j >= ny) continue;
          const edge = Math.abs(k - ck0) === r || Math.abs(j - cj0) === r;
          for (let i = ci0 - r; i <= ci0 + r; i += edge || r === 0 ? 1 : 2 * r) {
            if (i < 0 || i >= nx) continue;
            const L = cells[(k * ny + j) * nx + i];
            if (!L) continue;
            for (let q = 0; q < L.length; q++) {
              const o = L[q],
                t = o / 9;
              if (stamp[t] === st) continue;
              stamp[t] = st;
              const d = dist2(px, py, pz, T, o);
              if (d < best) best = d;
            }
          }
        }
      }
      const ox = Math.max(0, lo[0] - px, px - hi[0]),
        oy = Math.max(0, lo[1] - py, py - hi[1]),
        oz = Math.max(0, lo[2] - pz, pz - hi[2]);
      const safe = r * cell + Math.max(ox, oy, oz);
      if (best <= safe * safe) break;
    }
    return Math.sqrt(best);
  };
}

export function measure(geos, o = {}) {
  const N = o.n || 160,
    pct = o.pct ?? 0.95;
  const D0 = triData(geos[0]);
  if (!D0.n || D0.area <= 0) return geos.map(() => 0);
  const S0 = samples(D0, N, 11),
    A0 = accel(D0, 0.25);
  const out = [0];
  let prev = 0;
  for (let l = 1; l < geos.length; l++) {
    const D = triData(geos[l]);
    if (!D.n || D.area <= 0) {
      out.push(prev);
      continue;
    }
    const A = accel(D, 0.3),
      S = samples(D, N >> 1, 13),
      ds = [];
    for (let s = 0; s < N; s++) ds.push(A(S0[s * 3], S0[s * 3 + 1], S0[s * 3 + 2]));
    for (let s = 0; s < N >> 1; s++) ds.push(A0(S[s * 3], S[s * 3 + 1], S[s * 3 + 2]));
    ds.sort((a, b) => a - b);
    const e = Math.max(prev, ds[Math.min(ds.length - 1, Math.floor(ds.length * pct))]);
    out.push(e);
    prev = e;
  }
  return out;
}

function bright(g, c) {
  const D = triData(g);
  let s = 0,
    w = 0;
  for (let t = 0; t < D.n; t++) {
    let b = 0;
    for (let k = 0; k < 3; k++) {
      const q = g.idx[t * 3 + k] * 32;
      b += ((g.b[q + 28] + g.b[q + 29] + g.b[q + 30]) / 382.5) * (g.b[q + 31] / 255) * (1 - 0.4 * (g.b[q + 27] / 255));
    }
    let wt = D.A[t];
    if (c) {
      const q = g.idx[t * 3] * 32 + 12,
        o = t * 9;
      const dx = D.T[o] - c[0],
        dz = D.T[o + 2] - c[2],
        l = Math.hypot(dx, dz) || 1;
      const f = (g.s[q] * dx + g.s[q + 2] * dz) / 127 / l;
      wt *= clamp(f + 0.5 + 0.5 * Math.abs(g.s[q + 1] / 127), 0.05, 1.5);
    }
    s += (b / 3) * wt;
    w += wt;
  }
  return w ? s / w : 1;
}

export function matchTone(geos, c) {
  const b0 = bright(geos[0], c),
    res = [1];
  for (let l = 1; l < geos.length; l++) {
    const g = geos[l];
    for (let it = 0; it < 2; it++) {
      const b = bright(g, c),
        f = clamp(b0 / (b || 1), 0.7, 1.4);
      if (Math.abs(f - 1) < 0.01) break;
      for (let v = 0; v < g.nv; v++) {
        const q = v * 32,
          mat = g.b[q + 24] & 31;
        if (mat === 6) {
          g.b[q + 31] = clamp(Math.round(g.b[q + 31] * f), 0, 255);
          if (f > 1 && g.b[q + 31] === 255)
            for (let k = 28; k < 31; k++) g.b[q + k] = clamp(Math.round(g.b[q + k] * f * f), 0, 255);
        } else if (f < 1) g.b[q + 31] = clamp(Math.round(g.b[q + 31] * f), 0, 255);
        else for (let k = 28; k < 31; k++) g.b[q + k] = clamp(Math.round(g.b[q + k] * f), 0, 255);
      }
    }
    res.push(bright(g, c) / (b0 || 1));
  }
  return res;
}

export function coverage(g, d, cell = 0.04) {
  const D = triData(g),
    T = D.T;
  if (!D.n) return 0;
  const rx = -d[1],
    rz = d[0];
  let x0 = 1e9,
    x1 = -1e9,
    y0 = 1e9,
    y1 = -1e9;
  const P = new Float32Array(D.n * 6);
  for (let i = 0; i < D.n * 3; i++) {
    const x = T[i * 3] * rx + T[i * 3 + 2] * rz,
      y = T[i * 3 + 1];
    P[i * 2] = x;
    P[i * 2 + 1] = y;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const W = Math.ceil((x1 - x0) / cell) + 1,
    H = Math.ceil((y1 - y0) / cell) + 1,
    B = new Uint8Array(W * H);
  let cnt = 0;
  for (let t = 0; t < D.n; t++) {
    const o = t * 6,
      ax = (P[o] - x0) / cell,
      ay = (P[o + 1] - y0) / cell,
      bx = (P[o + 2] - x0) / cell - ax,
      by = (P[o + 3] - y0) / cell - ay,
      cx = (P[o + 4] - x0) / cell - ax,
      cy = (P[o + 5] - y0) / cell - ay;
    const det = bx * cy - by * cx;
    if (Math.abs(det) < 1e-9) continue;
    const i0 = Math.max(0, Math.floor(ax + Math.min(0, bx, cx))),
      i1 = Math.min(W - 1, Math.ceil(ax + Math.max(0, bx, cx)));
    const j0 = Math.max(0, Math.floor(ay + Math.min(0, by, cy))),
      j1 = Math.min(H - 1, Math.ceil(ay + Math.max(0, by, cy)));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        if (B[j * W + i]) continue;
        const ex = i + 0.5 - ax,
          ey = j + 0.5 - ay,
          u = (ex * cy - ey * cx) / det,
          v = (bx * ey - by * ex) / det;
        if (u >= 0 && v >= 0 && u + v <= 1) {
          B[j * W + i] = 1;
          cnt++;
        }
      }
  }
  return cnt * cell * cell;
}
