//
import { Kit, add, sub, mul, mad, dot, cross, len, norm, clamp, smooth, lerp, TAU, samples } from './kit.js';

/* 
                                                                                                             
                                                                                                                 
                                                                                                  
 */
export function pocketPatch(K, name, u0, u1, v0, v1, list, map, nrm, o = {}) {
  const g = K.g(name),
    cs = o.cs ?? (K.q < 0.8 ? 3 : 5),
    step = o.step || Infinity,
    stepV = o.stepV || Infinity;
  const uv = o.uv || ((u, v) => [u, v]),
    maxd = Math.max(0.001, ...list.map((f) => f.d)),
    dark = o.dark ?? 1;
  const V = (u, v, d, gu, gv, gn, ao, e) => {
    const t = uv(u, v);
    return K.v(g, map(u, v, d), nrm(u, v, gu, gv, gn), t[0], t[1], ao, e);
  };
  const P = (i) => [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]],
    N = (i) => [g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]];
  const tri = (a, b, c) => {
    const A = P(a),
      n = cross(sub(P(b), A), sub(P(c), A));
    if (len(n) < 1e-13) return;
    dot(n, add(add(N(a), N(b)), N(c))) >= 0 ? g.I.push(a, b, c) : g.I.push(a, c, b);
  };
  const quad = (a, b, c, d) => {
    tri(a, b, c);
    tri(a, c, d);
  };
  const eps = 1e-5;
  const F = [];
  for (const f of list) {
    const q = { ...f, r: Math.max(0.0004, Math.min(f.r ?? Math.min(f.w, f.h), f.w, f.h)) };
    if (q.u - q.w < u0 - eps || q.u + q.w > u1 + eps || q.v - q.h < v0 - eps || q.v + q.h > v1 + eps) continue;
    if (F.some((p) => Math.abs(p.u - q.u) < p.w + q.w - eps && Math.abs(p.v - q.v) < p.h + q.h - eps)) continue;
    F.push(q);
  }
  const cuts = (a, b, L, st) => {
    const S = [a, b, ...L].sort((x, y) => x - y),
      out = [S[0]];
    for (let i = 1; i < S.length; i++) {
      const p = out[out.length - 1],
        d = S[i] - p;
      if (d < eps) continue;
      const n = Math.max(1, Math.ceil(d / st - 1e-6));
      for (let k = 1; k <= n; k++) out.push(p + (d * k) / n);
    }
    return out;
  };
  const flat = (u, v) => V(u, v, 0, 0, 0, 1, 1, 0);
  const rect = (a0, a1, b0, b1) => {
    if (a1 - a0 < eps || b1 - b0 < eps) return;
    const A = cuts(a0, a1, [], step),
      B = cuts(b0, b1, [], stepV),
      W = A.length,
      ids = [];
    for (const b of B) for (const a of A) ids.push(flat(a, b));
    for (let j = 0; j < B.length - 1; j++)
      for (let i = 0; i < W - 1; i++) {
        const k = j * W + i;
        quad(ids[k], ids[k + 1], ids[k + W + 1], ids[k + W]);
      }
  };
  const Y = cuts(
    v0,
    v1,
    F.flatMap((f) => [f.v - f.h, f.v + f.h]),
    Infinity,
  );
  for (let r = 0; r < Y.length - 1; r++) {
    const y0 = Y[r],
      y1 = Y[r + 1],
      ym = (y0 + y1) / 2;
    const row = F.filter((f) => f.v - f.h < ym && f.v + f.h > ym).sort((a, b) => a.u - b.u);
    let x = u0;
    for (const f of row) {
      rect(x, f.u - f.w, y0, y1);
      x = f.u + f.w;
    }
    rect(x, u1, y0, y1);
  }
  for (const f of F) {
    const t = clamp(f.d / maxd) * dark,
      wall = Math.min(f.wall ?? 0.0012, f.w * 0.6, f.h * 0.6);
    //
    const nu = Math.max(1, Math.ceil((2 * (f.w - f.r)) / step - 1e-6)),
      nv = Math.max(1, Math.ceil((2 * (f.h - f.r)) / stepV - 1e-6));
    const ring = (ins) => {
      const w = f.w - ins,
        h = f.h - ins,
        r = Math.max(0.0002, f.r - ins),
        out = [];
      for (let k = 0; k < 4; k++) {
        const sx = k === 0 || k === 3 ? 1 : -1,
          sy = k < 2 ? 1 : -1;
        for (let i = 0; i <= cs; i++) {
          const a = ((k + i / cs) * Math.PI) / 2;
          out.push([
            f.u + sx * (w - r) + Math.cos(a) * r,
            f.v + sy * (h - r) + Math.sin(a) * r,
            Math.cos(a),
            Math.sin(a),
          ]);
        }
        const n = k % 2 ? nv : nu,
          last = out[out.length - 1];
        for (let i = 1; i < n; i++) {
          const q = i / n;
          out.push(
            k % 2
              ? [last[0], lerp(last[1], f.v - sy * (h - r), q), last[2], last[3]]
              : [lerp(last[0], f.u - sx * (w - r), q), last[1], last[2], last[3]],
          );
        }
      }
      return out;
    };
    //
    for (let k = 0; k < 4; k++) {
      const sx = k === 0 || k === 3 ? 1 : -1,
        sy = k < 2 ? 1 : -1,
        c = flat(f.u + sx * f.w, f.v + sy * f.h);
      let prev = -1;
      for (let i = 0; i <= cs; i++) {
        const a = ((k + i / cs) * Math.PI) / 2,
          id = flat(f.u + sx * (f.w - f.r) + Math.cos(a) * f.r, f.v + sy * (f.h - f.r) + Math.sin(a) * f.r);
        if (prev >= 0) tri(c, prev, id);
        prev = id;
      }
    }
    //
    const lip = Math.min(wall * 0.45, f.d * 0.35),
      fl = Math.min(wall * 0.5, f.d * 0.3);
    const L =
      K.q < 0.8 || o.simple
        ? [
            [0, 0, 0.9, 1, 0],
            [wall, f.d, 0.9, 1 - 0.45 * t, t],
          ]
        : [
            [0, 0, 0.45, 1, 0],
            [lip, lip, 1.3, 1 - 0.1 * t, 0.3 * t],
            [wall - fl * 0.5, f.d - fl, 1.6, 1 - 0.5 * t, t],
            [wall + fl * 0.5, f.d, 0.5, 1 - 0.5 * t, t],
          ];
    const R = L.map(([ins, d, lean, ao, e]) =>
      ring(ins).map(([u, v, nx, ny]) => V(u, v, d, -nx * lean, -ny * lean, 1, ao, e)),
    );
    const n = R[0].length;
    for (let j = 0; j < R.length - 1; j++)
      for (let i = 0; i < n; i++) {
        const i1 = (i + 1) % n;
        quad(R[j][i], R[j][i1], R[j + 1][i1], R[j + 1][i]);
      }
    const O = ring(L[L.length - 1][0]),
      ids = O.map(([u, v]) => V(u, v, f.d, 0, 0, 1, 1 - 0.4 * t, t));
    if (isFinite(step) || isFinite(stepV)) {
      //
      const half = (n / 2) | 0,
        s0 = isFinite(step) ? 0 : cs + nu;
      let i = s0,
        j = (s0 - 1 + n) % n;
      for (let k = 0; k < half - 1; k++) {
        const i1 = (i + 1) % n,
          j1 = (j - 1 + n) % n;
        quad(ids[i], ids[i1], ids[j1], ids[j]);
        i = i1;
        j = j1;
      }
    } else {
      const c = V(f.u, f.v, f.d, 0, 0, 1, 1 - 0.35 * t, t);
      for (let i = 0; i < n; i++) tri(c, ids[i], ids[(i + 1) % n]);
    }
  }
}

/* 
                                                                                                            
                                                                         
                                                    
 */
export function milledBox(K, name, c, size, r, feats = {}, o = {}) {
  const h = size.map((v) => v / 2);
  r = Math.min(r, ...h.map((v) => v * 0.95));
  const seg = o.seg ?? (K.q < 0.7 ? 2 : 4),
    step = (o.step || 0.003) / K.q;
  for (let ax = 0; ax < 3; ax++)
    for (const sg of [1, -1]) {
      const key = (sg > 0 ? '+' : '-') + 'xyz'[ax];
      if (o.skip?.includes(key)) continue;
      const ia = (ax + 1) % 3,
        ib = (ax + 2) % 3,
        F = feats[key];
      const list = Array.isArray(F) ? F : [];
      const out = [0, 0, 0];
      out[ax] = sg;
      const swap = o.swap && sg < 0;
      const UV = (a, b) => (swap ? [b + h[ib], a + h[ia]] : [a + h[ia], b + h[ib]]);
      const face0 = K.g(name).n;
      const edgeS = (H) => {
        const e = [];
        for (let i = 1; i <= seg; i++) e.push(H + r * Math.tan(((i / seg) * Math.PI) / 4));
        return e;
      };
      const vert = (a, b) => {
        const q = [0, 0, 0];
        q[ax] = sg * h[ax];
        q[ia] = a;
        q[ib] = b;
        const k = q.map((v, m) => clamp(v, -h[m] + r, h[m] - r)),
          n = norm(sub(q, k));
        return [mad(k, n, r), n];
      };
      if (list.length) {
        const ha = h[ia] - r,
          hb = h[ib] - r,
          ea = edgeS(ha),
          eb = edgeS(hb);
        //
        const A = [...ea.map((x) => -x).reverse(), -ha, ha, ...ea],
          B = [...eb.map((x) => -x).reverse(), -hb, hb, ...eb];
        const strip = (AA, BB) =>
          K.grid(
            name,
            AA.length - 1,
            BB.length - 1,
            (i, j) => {
              const [p, n] = vert(AA[i], BB[j]);
              return [add(p, c), n, ...UV(AA[i], BB[j]), 1, 0];
            },
            { out },
          );
        if (r > 1e-6) {
          strip(A, B.slice(0, seg + 1));
          strip(A, B.slice(seg + 1));
          strip(A.slice(0, seg + 1), [-hb, hb]);
          strip(A.slice(seg + 1), [-hb, hb]);
        }
        const fit = list
          .map((f) => {
            const w = Math.min(f.w, ha - Math.abs(f.u) - 0.0005),
              hh = Math.min(f.h, hb - Math.abs(f.v) - 0.0005);
            return { ...f, w, h: hh };
          })
          .filter((f) => f.w > 0.001 && f.h > 0.001);
        pocketPatch(
          K,
          name,
          -ha,
          ha,
          -hb,
          hb,
          fit,
          (a, b, d) => {
            const q = [c[0], c[1], c[2]];
            q[ax] += sg * (h[ax] - d);
            q[ia] += a;
            q[ib] += b;
            return q;
          },
          (a, b, ga, gb, gn) => {
            const n = [0, 0, 0];
            n[ax] = sg * gn;
            n[ia] = ga;
            n[ib] = gb;
            return norm(n);
          },
          { uv: UV, dark: o.dark },
        );
      } else {
        const depth = typeof F === 'function' ? F : null;
        const axis = (k) => {
          const H = h[k] - r,
            e = edgeS(H),
            mid = depth ? samples(-H, H, step) : [-H, H];
          return [...e.map((x) => -x).reverse(), ...mid, ...e];
        };
        const A = axis(ia),
          B = axis(ib),
          maxd = Math.max(0.001, o.maxd || 0);
        K.grid(
          name,
          A.length - 1,
          B.length - 1,
          (i, j) => {
            const [p, n] = vert(A[i], B[j]),
              d = depth ? depth(A[i], B[j]) : 0,
              t = clamp(d / maxd) * (o.dark ?? 1);
            let nn = n;
            if (depth) {
              const e = 0.0004,
                ga = (depth(A[i] + e, B[j]) - depth(A[i] - e, B[j])) / (2 * e),
                gb = (depth(A[i], B[j] + e) - depth(A[i], B[j] - e)) / (2 * e);
              if (ga || gb) {
                nn = [...n];
                nn[ia] += ga;
                nn[ib] += gb;
                nn = norm(nn);
              }
            }
            return [add(mad(p, out, -d), c), nn, ...UV(A[i], B[j]), 1 - 0.45 * t, t];
          },
          { out },
        );
      }
      if (K.face) K.face(name, face0, K.g(name).n, false);
    }
}

/*                                                                                                                     */
export function turned(K, name, prof, n, disp, o = {}) {
  const rows = [];
  const step = (o.step || 0.002) / K.q;
  for (let k = 0; k < prof.length - 1; k++) {
    const [r0, y0] = prof[k],
      [r1, y1] = prof[k + 1],
      L = Math.hypot(r1 - r0, y1 - y0);
    const m = disp && Math.abs(y1 - y0) > 1e-6 ? Math.max(1, Math.round(L / step)) : 1;
    for (let i = 0; i < m; i++) rows.push([lerp(r0, r1, i / m), lerp(y0, y1, i / m)]);
  }
  rows.push(prof[prof.length - 1]);
  const rmax = Math.max(...prof.map((p) => p[0])),
    maxd = o.maxd || 0.002,
    f0 = K.g(name).n;
  K.grid(
    name,
    n,
    rows.length - 1,
    (i, j) => {
      const a = ((i % n) / n) * TAU,
        [r, y] = rows[j],
        d = disp && r > 1e-5 ? disp(a, y, r) : 0,
        rr = r - d,
        t = clamp(d / maxd);
      return [[rr * Math.cos(a), y, -rr * Math.sin(a)], null, (i / n) * TAU * rmax, y, 1 - 0.45 * t, t];
    },
    { wrap: true, out: (p) => [p[0], 0, p[2]] },
  );
  if (K.face) K.face(name, f0, K.g(name).n, true);
}

/*                                                       */
export class Bridge extends Kit {
  constructor(target, q = 1, map = {}) {
    super(q);
    this.t = target;
    this.map = map;
    this.cav = [];
    this.faces = [];
  }
  /*                                                                                            */
  face(name, a, b, wrap) {
    this.faces.push({ g: this.g(name), a, b, wrap });
  }
  flush(edgeFn = (g, i) => 80 + 2 * clamp(g.E[i])) {
    for (const g of this.b.values()) {
      if (!g.I.length) continue;
      const name = this.map[g.name] || g.name;
      this.t.m(name);
      const b = this.t.b;
      b._part(2, [0, 0]);
      const base = b.ID.length;
      const C = new Array(g.n);
      for (const f of this.faces)
        if (f.g === g && f.b > f.a) {
          let u0 = 1e9,
            v0 = 1e9,
            u1 = -1e9,
            v1 = -1e9;
          for (let i = f.a; i < f.b; i++) {
            const u = g.U[i * 2],
              v = g.U[i * 2 + 1];
            u0 = Math.min(u0, u);
            u1 = Math.max(u1, u);
            v0 = Math.min(v0, v);
            v1 = Math.max(v1, v);
          }
          const lu = u1 - u0,
            lv = v1 - v0;
          if (lu < 0.003 || lv < 0.003 || lu > 0.6 || lv > 0.6) continue;
          const ku = f.wrap ? 0 : Math.max(1, Math.round(lu * 500)),
            kv = Math.max(1, Math.round(lv * 500)),
            F0 = this.face0 ?? 64;
          for (let i = f.a; i < f.b; i++)
            C[i] = [
              F0 + ku + 0.3 + (g.U[i * 2] - u0) * (ku ? ku / 500 / lu : 1),
              F0 + kv + 0.3 + (g.U[i * 2 + 1] - v0) * (kv / 500 / lv),
            ];
        }
      for (let i = 0; i < g.n; i++) {
        b._v(
          [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]],
          [g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]],
          g.U[i * 2],
          g.U[i * 2 + 1],
          edgeFn(g, i),
        );
        const w = (base + i) * 3;
        this.cav.push(
          b.P[w],
          b.P[w + 1],
          b.P[w + 2],
          g.A[i],
          C[i] ? C[i][0] : 0,
          C[i] ? C[i][1] : 0,
          b.N[w] + 2 * b.N[w + 1] + 4 * b.N[w + 2],
        );
      }
      for (let i = 0; i < g.I.length; i += 3) b._t(base + g.I[i], base + g.I[i + 1], base + g.I[i + 2]);
    }
    this.b.clear();
    this.faces = [];
  }
}

/*                                           */
export function nearest(P, cell = 0.01) {
  const H = new Map(),
    key = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512);
  for (let v = 0; v < P.length / 3; v++) {
    const k = key(Math.floor(P[v * 3] / cell), Math.floor(P[v * 3 + 1] / cell), Math.floor(P[v * 3 + 2] / cell));
    let l = H.get(k);
    if (!l) H.set(k, (l = []));
    if (l.length < 24) l.push(v);
  }
  return (x, y, z, reach = 3) => {
    const i = Math.floor(x / cell),
      j = Math.floor(y / cell),
      k = Math.floor(z / cell);
    let best = -1,
      bd = 1e9;
    for (let r = 0; r <= reach; r++) {
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++)
          for (let c = -r; c <= r; c++) {
            if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== r) continue;
            const l = H.get(key(i + a, j + b, k + c));
            if (!l) continue;
            for (const v of l) {
              const d = (P[v * 3] - x) ** 2 + (P[v * 3 + 1] - y) ** 2 + (P[v * 3 + 2] - z) ** 2;
              if (d < bd) {
                bd = d;
                best = v;
              }
            }
          }
      if (best >= 0 && bd < (r * cell) ** 2) break;
    }
    return best;
  };
}

/*                                                 */
export function slotted(K, name, r, ya, yb, count, y0, y1, hw, d, wall = 0.0012, o = {}) {
  const per = (TAU * r) / count,
    list = [];
  for (let k = 0; k < count; k++)
    list.push({ u: (k + 0.5) * per, v: (y0 + y1) / 2, w: hw, h: (y1 - y0) / 2, r: hw, d, wall });
  const f0 = K.g(name).n;
  pocketPatch(
    K,
    name,
    0,
    TAU * r,
    ya,
    yb,
    list,
    (u, v, dd) => {
      const a = u / r,
        rr = r - dd;
      return [rr * Math.cos(a), v, -rr * Math.sin(a)];
    },
    (u, v, gu, gv, gn) => {
      const a = u / r,
        ca = Math.cos(a),
        sa = Math.sin(a);
      return norm([ca * gn - sa * gu, gv, -sa * gn - ca * gu]);
    },
    { step: (TAU * r) / (K.q < 0.8 ? 24 : 40), cs: K.q < 0.8 ? 2 : 3, simple: count > 16 || K.q < 0.8, ...o },
  );
  if (K.face && o.face !== false) K.face(name, f0, K.g(name).n, true);
}

/* 
                                                                                                                
                                                                                                    
 */
export function surfaceAO(M, idx, cell = 0.02) {
  const P = M.positions,
    A = M.ao,
    nT = idx.length / 3,
    G = new Map(),
    big = [],
    FN = new Float32Array(nT * 3);
  const key = (i, j, k) => (i + 2048) * 16777216 + (j + 2048) * 4096 + (k + 2048);
  for (let t = 0; t < nT; t++) {
    const a = idx[t * 3] * 3,
      b = idx[t * 3 + 1] * 3,
      c = idx[t * 3 + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) continue;
    FN[t * 3] = nx / l;
    FN[t * 3 + 1] = ny / l;
    FN[t * 3 + 2] = nz / l;
    const lo = [0, 1, 2].map((k) => Math.floor(Math.min(P[a + k], P[b + k], P[c + k]) / cell)),
      hi = [0, 1, 2].map((k) => Math.floor(Math.max(P[a + k], P[b + k], P[c + k]) / cell));
    if ((hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1) > 200) {
      big.push(t);
      continue;
    }
    for (let i = lo[0]; i <= hi[0]; i++)
      for (let j = lo[1]; j <= hi[1]; j++)
        for (let k = lo[2]; k <= hi[2]; k++) {
          const q = key(i, j, k);
          let L = G.get(q);
          if (!L) G.set(q, (L = []));
          L.push(t);
        }
  }
  const stamp = new Int32Array(nT);
  let st = 0,
    best = 0,
    val = -1,
    X = 0,
    Y = 0,
    Z = 0,
    NX = 0,
    NY = 0,
    NZ = 0;
  const pen = cell * 0.5;
  const test = (t) => {
    if (stamp[t] === st) return;
    stamp[t] = st;
    const ia = idx[t * 3],
      ib = idx[t * 3 + 1],
      ic = idx[t * 3 + 2],
      a = ia * 3,
      b = ib * 3,
      c = ic * 3;
    const ax = P[a],
      ay = P[a + 1],
      az = P[a + 2],
      abx = P[b] - ax,
      aby = P[b + 1] - ay,
      abz = P[b + 2] - az,
      acx = P[c] - ax,
      acy = P[c + 1] - ay,
      acz = P[c + 2] - az;
    const px = X - ax,
      py = Y - ay,
      pz = Z - az;
    //
    const d1 = abx * px + aby * py + abz * pz,
      d2 = acx * px + acy * py + acz * pz;
    let v = 0,
      w = 0;
    if (d1 <= 0 && d2 <= 0) {
    } else {
      const qx = px - abx,
        qy = py - aby,
        qz = pz - abz,
        d3 = abx * qx + aby * qy + abz * qz,
        d4 = acx * qx + acy * qy + acz * qz;
      if (d3 >= 0 && d4 <= d3) v = 1;
      else {
        const vc = d1 * d4 - d3 * d2;
        if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
        else {
          const rx = px - acx,
            ry = py - acy,
            rz = pz - acz,
            d5 = abx * rx + aby * ry + abz * rz,
            d6 = acx * rx + acy * ry + acz * rz;
          if (d6 >= 0 && d5 <= d6) w = 1;
          else {
            const vb = d5 * d2 - d1 * d6;
            if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
            else {
              const va = d3 * d6 - d5 * d4;
              if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
                w = (d4 - d3) / (d4 - d3 + (d5 - d6));
                v = 1 - w;
              } else {
                const den = 1 / (va + vb + vc);
                v = vb * den;
                w = vc * den;
              }
            }
          }
        }
      }
    }
    const ex = px - abx * v - acx * w,
      ey = py - aby * v - acy * w,
      ez = pz - abz * v - acz * w;
    const s =
      Math.sqrt(ex * ex + ey * ey + ez * ez) + pen * (1 - (FN[t * 3] * NX + FN[t * 3 + 1] * NY + FN[t * 3 + 2] * NZ));
    if (s < best) {
      best = s;
      val = A[ia] * (1 - v - w) + A[ib] * v + A[ic] * w;
    }
  };
  return (x, y, z, nx, ny, nz, reach = 2) => {
    X = x;
    Y = y;
    Z = z;
    NX = nx;
    NY = ny;
    NZ = nz;
    st++;
    best = Infinity;
    val = -1;
    const i = Math.floor(x / cell),
      j = Math.floor(y / cell),
      k = Math.floor(z / cell);
    for (const t of big) test(t);
    for (let r = 0; r <= reach; r++) {
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++)
          for (let c = -r; c <= r; c++) {
            if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== r) continue;
            const L = G.get(key(i + a, j + b, k + c));
            if (L) for (let m = 0; m < L.length; m++) test(L[m]);
          }
      if (best < (r + 0.25) * cell) break;
    }
    return val;
  };
}
