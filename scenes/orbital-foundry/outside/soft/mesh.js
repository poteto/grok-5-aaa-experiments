//
import { add, sub, mul, mad, cross, dot, norm, len, anyPerp, perp, TAU } from './math.js';

export class Mesh {
  constructor() {
    this.b = new Map();
    this.count = 0;
    this.looks = {};
  }
  look(name, l) {
    this.looks[name] = l;
    return this;
  }
  g(name) {
    let g = this.b.get(name);
    if (!g) this.b.set(name, (g = { name, P: [], N: [], U: [], A: [], I: [], K: [] }));
    return g;
  }
  /*                                                        */
  v(g, p, n, u, w, key = null, ao = 1) {
    g.P.push(p[0], p[1], p[2]);
    g.N.push(n[0], n[1], n[2]);
    g.U.push(u, w);
    g.A.push(ao);
    g.K.push(key);
    return g.K.length - 1;
  }
  /*                                                                                                       */
  grid(name, nu, nv, f) {
    const g = this.g(name),
      base = g.K.length;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const r = f(i, j);
        this.v(g, r[0], r[1], r[2], r[3], r[4], r[5] ?? 1);
      }
    const at = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]];
    //
    let s = 0;
    for (let k = 0; k < 5; k++) {
      const i = Math.min(nu - 1, (((k * 0.37 + 0.3) % 1) * nu) | 0),
        j = Math.min(nv - 1, (((k * 0.61 + 0.4) % 1) * nv) | 0),
        a = base + j * (nu + 1) + i;
      s += dot(cross(sub(at(g.P, a + 1), at(g.P, a)), sub(at(g.P, a + nu + 2), at(g.P, a))), at(g.N, a));
    }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i,
          b = a + 1,
          c = a + nu + 2,
          d = a + nu + 1;
        if (s >= 0) g.I.push(a, b, c, a, c, d);
        else g.I.push(a, c, b, a, d, c);
      }
    return base;
  }
  /*                     */
  tube(name, pts, r, n = 8, key = () => null, o = {}) {
    const fr = frames(pts, o.up);
    let s = 0;
    const S = [0];
    for (let i = 1; i < pts.length; i++) S.push((s += len(sub(pts[i], pts[i - 1]))));
    const R = typeof r === 'function' ? r : () => r;
    return this.grid(name, n, pts.length - 1, (i, j) => {
      const a = (i / n) * TAU,
        [u, v] = fr[j],
        d = add(mul(u, Math.cos(a)), mul(v, Math.sin(a))),
        rr = R(j / (pts.length - 1));
      return [mad(pts[j], d, rr), d, S[j], a * rr, key(j, d, rr)];
    });
  }
  box(name, c, h, ex = [1, 0, 0], ey = [0, 1, 0], ez = [0, 0, 1], key = null) {
    const E = [ex, ey, ez];
    for (let f = 0; f < 3; f++)
      for (const sg of [1, -1]) {
        const N = mul(E[f], sg),
          U = E[(f + 1) % 3],
          V = E[(f + 2) % 3],
          hu = h[(f + 1) % 3],
          hv = h[(f + 2) % 3];
        this.grid(name, 1, 1, (i, j) => {
          const u = i * 2 - 1,
            v = j * 2 - 1;
          return [mad(mad(mad(c, N, h[f]), U, u * hu), V, v * hv), N, u * hu, v * hv, key];
        });
      }
  }
  /*                                                          */
  lathe(name, c, ax, prof, n = 16, key = null, u0) {
    ax = norm(ax);
    const u = u0 ? norm(perp(u0, ax)) : anyPerp(ax),
      v = cross(ax, u);
    for (let k = 0; k < prof.length - 1; k++) {
      const [a0, r0] = prof[k],
        [a1, r1] = prof[k + 1],
        l = Math.hypot(a1 - a0, r1 - r0);
      if (l < 1e-9) continue;
      const na = -(r1 - r0) / l,
        nr = (a1 - a0) / l;
      this.grid(name, n, 1, (i, j) => {
        const t = (i / n) * TAU,
          d = add(mul(u, Math.cos(t)), mul(v, Math.sin(t))),
          [a, r] = j ? prof[k + 1] : prof[k];
        return [mad(mad(c, ax, a), d, r), norm(add(mul(ax, na), mul(d, nr))), t * Math.max(r0, r1), a + r * 0.5, key];
      });
    }
  }
  build(name, meta = {}) {
    const L = [...this.b.values()].filter((g) => g.I.length);
    let nv = 0,
      ni = 0;
    for (const g of L) {
      nv += g.K.length;
      ni += g.I.length;
    }
    const M = {
      positions: new Float32Array(nv * 3),
      normals: new Float32Array(nv * 3),
      uvs: new Float32Array(nv * 2),
      edges: new Float32Array(nv).fill(100),
      ao: new Float32Array(nv),
      partIds: new Uint32Array(nv),
      indices: new Uint32Array(ni),
    };
    const keys = new Array(nv);
    let vo = 0,
      io = 0;
    const parts = L.map((g, k) => {
      const n = g.K.length;
      M.positions.set(g.P, vo * 3);
      M.normals.set(g.N, vo * 3);
      M.uvs.set(g.U, vo * 2);
      M.ao.set(g.A, vo);
      M.partIds.fill(k, vo, vo + n);
      for (let i = 0; i < n; i++) keys[vo + i] = g.K[i];
      for (let i = 0; i < g.I.length; i++) M.indices[io + i] = g.I[i] + vo;
      const look = this.looks[g.name] || {};
      const part = {
        id: k,
        name: 'soft-' + g.name,
        group: 'root',
        finish: 'paint-white',
        tint: [1, 1, 1],
        emit: [0, 0, 0],
        age: 0.3,
        contact: 0,
        flags: 2 | 8,
        extent: [0, 0],
        seed: (k * 0.618 + 0.21) % 1,
        fxSurface: false,
        ...look,
        start: io,
        count: g.I.length,
        bounds: bounds(M.positions, vo, vo + n),
      };
      vo += n;
      io += g.I.length;
      return part;
    });
    const model = {
      name,
      lod: 0,
      mesh: M,
      parts,
      bounds: bounds(M.positions),
      triangles: ni / 3,
      joints: [],
      sockets: [],
      zones: [],
      lights: [],
      bodies: [],
      views: [],
      meta: { fxSurface: false, ...meta },
    };
    return { model, keys, count: nv };
  }
}
export function bounds(P, a = 0, b = P.length / 3) {
  const lo = [1e30, 1e30, 1e30],
    hi = [-1e30, -1e30, -1e30];
  for (let i = a * 3; i < b * 3; i++) {
    const k = i % 3;
    if (P[i] < lo[k]) lo[k] = P[i];
    if (P[i] > hi[k]) hi[k] = P[i];
  }
  return { min: lo, max: hi };
}
/*                                                          */
export function frames(pts, up) {
  const n = pts.length,
    out = [];
  let u = null;
  for (let i = 0; i < n; i++) {
    const t = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    u = norm(perp(u || up || anyPerp(t), t), anyPerp(t));
    out.push([u, cross(t, u), t]);
  }
  return out;
}

/* 
                                                                                                              
                                                                                 
 */
export function deformer(model, pose, extra = {}) {
  const I = model.mesh.indices,
    nv = model.mesh.positions.length / 3,
    seen = new Int32Array(nv).fill(-1),
    order = [];
  for (let i = 0; i < I.length; i++)
    if (seen[I[i]] < 0) {
      seen[I[i]] = order.length;
      order.push(I[i]);
    }
  const map = Int32Array.from(order),
    m = map.length,
    same = m === nv && map.every((v, i) => v === i);
  const slots = [0, 1, 2].map(() => ({
    t: NaN,
    P: new Float32Array(nv * 3),
    N: new Float32Array(nv * 3),
    Q: same ? null : new Float32Array(m * 3),
    M: same ? null : new Float32Array(m * 3),
    s: 0,
  }));
  let next = 0;
  let BP = null,
    BN = null;
  const fn = (t, out, rest) => {
    if (globalThis.__noN) {
      BP ||= new Float32Array(nv * 3);
      BN ||= new Float32Array(nv * 3);
      const s = pose(t, BP, BN) || 0;
      if (same) out.set(BP);
      else
        for (let i = 0; i < m; i++) {
          const a = map[i] * 3,
            b = i * 3;
          out[b] = BP[a];
          out[b + 1] = BP[a + 1];
          out[b + 2] = BP[a + 2];
        }
      return { normals: BN, temp: s };
    }
    let sl = slots.find((q) => q.t === t);
    if (!sl) {
      sl = slots[next];
      next = (next + 1) % 3;
      sl.t = t;
      sl.s = pose(t, sl.P, sl.N) || 0;
      if (!same)
        for (let i = 0; i < m; i++) {
          const a = map[i] * 3,
            b = i * 3;
          sl.Q[b] = sl.P[a];
          sl.Q[b + 1] = sl.P[a + 1];
          sl.Q[b + 2] = sl.P[a + 2];
          sl.M[b] = sl.N[a];
          sl.M[b + 1] = sl.N[a + 1];
          sl.M[b + 2] = sl.N[a + 2];
        }
    }
    out.set(same ? sl.P : sl.Q);
    return { normals: same ? sl.N : sl.M, temp: sl.s };
  };
  return { fn, castShadow: true, ...extra };
}
