//
export function pcg(v) {
  const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}
export function cellHash(i, j, s) {
  return pcg(((Math.imul(i | 0, 1597334677) >>> 0) ^ pcg(((Math.imul(j | 0, 3812015801) >>> 0) ^ s) >>> 0)) >>> 0);
}
export const r4 = (h) => {
  const g = pcg((h ^ 0x9e3779b9) >>> 0);
  return [(h & 65535) / 65535, (h >>> 16) / 65535, (g & 65535) / 65535, (g >>> 16) / 65535];
};
export function rng(seed) {
  let s = pcg(seed * 7919 + 17);
  return () => (s = pcg(s + 0x9e3779b9)) / 4294967296;
}
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const h1 = (i, s) => pcg((Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(s | 0, 0x165667b1)) >>> 0) / 4294967296;
/*                          */
export function n1(x, s) {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return mix(h1(i, s), h1(i + 1, s), u) * 2 - 1;
}
/*                                                    */
export function j1(x, s) {
  const i = Math.floor(x),
    f = x - i;
  return mix(h1(i, s), h1(i + 1, s), f) * 2 - 1;
}
const h2 = (i, j, s) =>
  pcg((Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x85ebca6b) ^ Math.imul(s | 0, 0x165667b1)) >>> 0) / 4294967296;
export function n2(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    g = y - j,
    u = f * f * (3 - 2 * f),
    v = g * g * (3 - 2 * g);
  return mix(mix(h2(i, j, s), h2(i + 1, j, s), u), mix(h2(i, j + 1, s), h2(i + 1, j + 1, s), u), v) * 2 - 1;
}
export function j2(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    g = y - j;
  const a = h2(i, j, s),
    b = h2(i + 1, j, s),
    c = h2(i, j + 1, s),
    d = h2(i + 1, j + 1, s);
  return (f + g < 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g)) * 2 - 1;
}
export const hash2 = h2;

export const area = (p) => {
  let a = 0;
  for (let k = 0; k < p.length; k++) {
    const A = p[k],
      B = p[(k + 1) % p.length];
    a += A[0] * B[1] - B[0] * A[1];
  }
  return a / 2;
};
export const outN = (A, B) => {
  const x = B[0] - A[0],
    y = B[1] - A[1],
    l = Math.hypot(x, y) || 1;
  return [y / l, -x / l, l];
};
export function centroid(p) {
  let a = 0,
    x = 0,
    y = 0;
  for (let k = 0; k < p.length; k++) {
    const A = p[k],
      B = p[(k + 1) % p.length],
      c = A[0] * B[1] - B[0] * A[1];
    a += c;
    x += (A[0] + B[0]) * c;
    y += (A[1] + B[1]) * c;
  }
  return Math.abs(a) < 1e-12 ? p[0].slice() : [x / (3 * a), y / (3 * a)];
}
export function clip(poly, nx, ny, d) {
  const out = [];
  for (let k = 0; k < poly.length; k++) {
    const A = poly[k],
      B = poly[(k + 1) % poly.length],
      da = A[0] * nx + A[1] * ny - d,
      db = B[0] * nx + B[1] * ny - d;
    if (da <= 0) out.push(A);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]);
    }
  }
  return out.filter((p, k) => {
    const q = out[(k + 1) % out.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 2e-4;
  });
}
/*                                                                             */
export function inset(P, N, ins) {
  const n = P.length,
    out = [];
  for (let k = 0; k < n; k++) {
    const a = (k + n - 1) % n,
      na = N[a],
      nb = N[k];
    const da = na[0] * P[a][0] + na[1] * P[a][1] - ins[a],
      db = nb[0] * P[k][0] + nb[1] * P[k][1] - ins[k];
    const det = na[0] * nb[1] - na[1] * nb[0];
    if (Math.abs(det) < 0.05) {
      out.push([P[k][0] - nb[0] * ins[k], P[k][1] - nb[1] * ins[k]]);
      continue;
    }
    out.push([(da * nb[1] - db * na[1]) / det, (na[0] * db - nb[0] * da) / det]);
  }
  for (let k = 0; k < n; k++) {
    const A = P[k],
      B = P[(k + 1) % n],
      C = out[k],
      D = out[(k + 1) % n];
    if ((B[0] - A[0]) * (D[0] - C[0]) + (B[1] - A[1]) * (D[1] - C[1]) <= 1e-9) return null;
  }
  return out;
}
/*                                       */
export function inside(P, N, x, y) {
  let d = 1e9;
  for (let k = 0; k < P.length; k++) d = Math.min(d, (P[k][0] - x) * N[k][0] + (P[k][1] - y) * N[k][1]);
  return d;
}

/*                                                                                      */
export function delaunay(pts) {
  const n = pts.length;
  if (n < 3) return [];
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  for (const p of pts) {
    x0 = Math.min(x0, p[0]);
    y0 = Math.min(y0, p[1]);
    x1 = Math.max(x1, p[0]);
    y1 = Math.max(y1, p[1]);
  }
  const d = Math.max(x1 - x0, y1 - y0) * 20 + 1e-3,
    cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  const X = new Float64Array(n + 3),
    Y = new Float64Array(n + 3);
  for (let i = 0; i < n; i++) {
    X[i] = pts[i][0];
    Y[i] = pts[i][1];
  }
  X[n] = cx - d;
  Y[n] = cy - d;
  X[n + 1] = cx + d;
  Y[n + 1] = cy - d;
  X[n + 2] = cx;
  Y[n + 2] = cy + d;
  let T = [];
  const mk = (a, b, c) => {
    const ax = X[a],
      ay = Y[a],
      bx = X[b] - ax,
      by = Y[b] - ay,
      qx = X[c] - ax,
      qy = Y[c] - ay;
    const D = 2 * (bx * qy - by * qx) || 1e-30,
      b2 = bx * bx + by * by,
      c2 = qx * qx + qy * qy;
    const ux = (qy * b2 - by * c2) / D,
      uy = (bx * c2 - qx * b2) / D;
    return { a, b, c, x: ax + ux, y: ay + uy, r: ux * ux + uy * uy };
  };
  T.push(mk(n, n + 1, n + 2));
  for (let i = 0; i < n; i++) {
    const px = X[i],
      py = Y[i],
      keep = [],
      E = new Map();
    const add = (a, b) => {
      const k = a < b ? a * 65536 + b : b * 65536 + a;
      if (E.has(k)) E.set(k, null);
      else E.set(k, [a, b]);
    };
    for (const t of T) {
      const dx = px - t.x,
        dy = py - t.y;
      if (dx * dx + dy * dy < t.r) {
        add(t.a, t.b);
        add(t.b, t.c);
        add(t.c, t.a);
      } else keep.push(t);
    }
    for (const e of E.values()) if (e) keep.push(mk(e[0], e[1], i));
    T = keep;
  }
  const out = [];
  for (const t of T) if (t.a < n && t.b < n && t.c < n) out.push(t.a, t.b, t.c);
  return out;
}

/*                                                                                */
export class Mesh {
  constructor() {
    this.v = [];
    this.o = [];
    this.t = new Map();
    this.n = 0;
  }
  //
  vert(x, y, z, nx, ny, nz, u, w, e, ao, o) {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.v.push(x, y, z, nx / l, ny / l, nz / l, u, w, e, ao);
    if (o) this.o.push(o[0], o[1], o[2], o[3], o[4] ?? 1, o[5] ?? 0);
    else this.o.push(0, 0, 1, 0, 1, 0);
    return this.n++;
  }
  list(m) {
    let L = this.t.get(m);
    if (!L) this.t.set(m, (L = []));
    return L;
  }
  tri(m, a, b, c) {
    const V = this.v,
      A = a * 10,
      B = b * 10,
      C = c * 10;
    const ux = V[B] - V[A],
      uy = V[B + 1] - V[A + 1],
      uz = V[B + 2] - V[A + 2],
      wx = V[C] - V[A],
      wy = V[C + 1] - V[A + 1],
      wz = V[C + 2] - V[A + 2];
    const cx = uy * wz - uz * wy,
      cy = uz * wx - ux * wz,
      cz = ux * wy - uy * wx;
    if (cx * cx + cy * cy + cz * cz < 1e-20) return;
    const d =
      cx * (V[A + 3] + V[B + 3] + V[C + 3]) +
      cy * (V[A + 4] + V[B + 4] + V[C + 4]) +
      cz * (V[A + 5] + V[B + 5] + V[C + 5]);
    const L = this.list(m);
    if (d >= 0) L.push(a, b, c);
    else L.push(a, c, b);
  }
  quad(m, a, b, c, d) {
    this.tri(m, a, b, c);
    this.tri(m, a, c, d);
  }
  /*                                                                              */
  smooth(m, only) {
    const L = this.t.get(m);
    if (!L) return;
    const V = this.v,
      acc = new Map();
    for (let k = 0; k < L.length; k += 3) {
      const A = L[k] * 10,
        B = L[k + 1] * 10,
        C = L[k + 2] * 10;
      const ux = V[B] - V[A],
        uy = V[B + 1] - V[A + 1],
        uz = V[B + 2] - V[A + 2],
        wx = V[C] - V[A],
        wy = V[C + 1] - V[A + 1],
        wz = V[C + 2] - V[A + 2];
      const cx = uy * wz - uz * wy,
        cy = uz * wx - ux * wz,
        cz = ux * wy - uy * wx;
      for (let q = 0; q < 3; q++) {
        const i = L[k + q];
        if (only && !only.has(i)) continue;
        let s = acc.get(i);
        if (!s) acc.set(i, (s = [0, 0, 0]));
        s[0] += cx;
        s[1] += cy;
        s[2] += cz;
      }
    }
    for (const [i, s] of acc) {
      const l = Math.hypot(s[0], s[1], s[2]);
      if (l > 0) {
        V[i * 10 + 3] = s[0] / l;
        V[i * 10 + 4] = s[1] / l;
        V[i * 10 + 5] = s[2] / l;
      }
    }
  }
  done(error, more = {}) {
    const mats = [...this.t.keys()].sort((a, b) => a - b),
      parts = [];
    let tot = 0;
    for (const m of mats) tot += this.t.get(m).length;
    const i = new Uint32Array(tot);
    let o = 0;
    for (const m of mats) {
      const L = this.t.get(m);
      i.set(L, o);
      parts.push({ mat: m, start: o, count: L.length });
      o += L.length;
    }
    return { v: new Float32Array(this.v), i, error, parts, occ: new Float32Array(this.o), tris: tot / 3, ...more };
  }
}
