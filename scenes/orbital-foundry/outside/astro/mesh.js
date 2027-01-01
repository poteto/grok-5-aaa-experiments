//
import { add, sub, mul, mad, dot, cross, len, norm, mix, clamp, qrot, QI, qfromto, reject } from './math.js';

export class Kit {
  constructor(finishes, lod = 1) {
    this.F = finishes;
    this.lod = lod;
    this.bins = new Map();
    this.g = 'root';
    this.T = [{ q: QI, p: [0, 0, 0], s: [1, 1, 1] }];
    this.ao = 1;
    this.tag = 0;
  }
  n(k, min = 6) {
    return Math.max(min, Math.round(k * this.lod));
  }
  group(g) {
    this.g = g;
    return this;
  }
  /*                                   */
  at(p, q, fn, s) {
    if (typeof q === 'function') {
      fn = q;
      q = QI;
    }
    const A = this.T[this.T.length - 1];
    const sc = s == null ? [1, 1, 1] : typeof s === 'number' ? [s, s, s] : s;
    const P = add(A.p, qrot(A.q, [p[0] * A.s[0], p[1] * A.s[1], p[2] * A.s[2]]));
    const [a, b, c, d] = A.q,
      [e, f, g, h] = q;
    this.T.push({
      q: [
        d * e + a * h + b * g - c * f,
        d * f - a * g + b * h + c * e,
        d * g + a * f - b * e + c * h,
        d * h - a * e - b * f - c * g,
      ],
      p: P,
      s: [A.s[0] * sc[0], A.s[1] * sc[1], A.s[2] * sc[2]],
    });
    fn();
    this.T.pop();
    return this;
  }
  bin(f) {
    const k = this.g + '|' + f;
    let b = this.bins.get(k);
    if (!b) {
      if (!this.F[f]) throw new Error('astro: no finish ' + f);
      this.bins.set(k, (b = { g: this.g, f, P: [], N: [], U: [], E: [], A: [], I: [] }));
    }
    return b;
  }
  tp(p) {
    const A = this.T[this.T.length - 1];
    return add(A.p, qrot(A.q, [p[0] * A.s[0], p[1] * A.s[1], p[2] * A.s[2]]));
  }
  /* 
                                                                       
                                                                                                        
   */
  grid(f, nu, nv, fn, o = {}) {
    const b = this.bin(f),
      W = nu + 1,
      H = nv + 1,
      base = b.P.length / 3;
    const P = new Array(W * H),
      A = new Float32Array(W * H),
      E = new Float32Array(W * H),
      UV = o.uv || null,
      cu = new Array(W * H);
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const r = fn(i / nu, j / nv, i, j),
          k = j * W + i;
        if (r.p) {
          P[k] = this.tp(r.p);
          A[k] = (r.ao ?? 1) * this.ao;
          E[k] = r.e ?? this.tag;
          cu[k] = r.uv;
        } else {
          P[k] = this.tp(r);
          A[k] = this.ao;
          E[k] = this.tag;
        }
      }
    //
    const U = new Float32Array(W * H * 2);
    if (cu[0])
      for (let k = 0; k < W * H; k++) {
        U[k * 2] = cu[k][0];
        U[k * 2 + 1] = cu[k][1];
      }
    else {
      const jm = H >> 1,
        im = W >> 1,
        us = [0],
        vs = [0];
      for (let i = 1; i < W; i++) us.push(us[i - 1] + len(sub(P[jm * W + i], P[jm * W + i - 1])));
      for (let j = 1; j < H; j++) vs.push(vs[j - 1] + len(sub(P[j * W + im], P[(j - 1) * W + im])));
      const off = (b.P.length % 97) * 0.013;
      for (let j = 0; j < H; j++)
        for (let i = 0; i < W; i++) {
          U[(j * W + i) * 2] = us[i] + off;
          U[(j * W + i) * 2 + 1] = vs[j] + off;
        }
    }
    const N = new Float32Array(W * H * 3);
    const acc = (a, c, d) => {
      const pa = P[a],
        pc = P[c],
        pd = P[d];
      const ux = pc[0] - pa[0],
        uy = pc[1] - pa[1],
        uz = pc[2] - pa[2],
        vx = pd[0] - pa[0],
        vy = pd[1] - pa[1],
        vz = pd[2] - pa[2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      for (const q of [a, c, d]) {
        N[q * 3] += x;
        N[q * 3 + 1] += y;
        N[q * 3 + 2] += z;
      }
    };
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * W + i;
        acc(a, a + 1, a + W + 1);
        acc(a, a + W + 1, a + W);
      }
    const join = (a, c) => {
      for (let m = 0; m < 3; m++) {
        const s = N[a * 3 + m] + N[c * 3 + m];
        N[a * 3 + m] = s;
        N[c * 3 + m] = s;
      }
    };
    if (o.wrap) for (let j = 0; j < H; j++) join(j * W, j * W + nu);
    if (o.wrapV) for (let i = 0; i < W; i++) join(i, nv * W + i);
    for (const j of [0, nv])
      if (o.wrap && len(sub(P[j * W], P[j * W + (nu >> 1)])) < 1e-6) {
        const s = [0, 0, 0];
        for (let i = 0; i < nu; i++) for (let m = 0; m < 3; m++) s[m] += N[(j * W + i) * 3 + m];
        for (let i = 0; i <= nu; i++) for (let m = 0; m < 3; m++) N[(j * W + i) * 3 + m] = s[m];
      }
    let flip = !!o.flip;
    if (o.out || o.dir || o.axis) {
      let s = 0;
      const c = o.out ? this.tp(o.out) : null,
        d = o.dir ? qrot(this.T[this.T.length - 1].q, o.dir) : null;
      for (let j = 0; j < H; j += Math.max(1, nv >> 3))
        for (let i = 0; i < W; i += Math.max(1, nu >> 3)) {
          const k = j * W + i,
            n = [N[k * 3], N[k * 3 + 1], N[k * 3 + 2]];
          let h = d || (c && sub(P[k], c));
          if (o.axis) {
            let m = [0, 0, 0];
            for (let q = 0; q < nu; q++) m = add(m, P[j * W + q]);
            h = sub(P[k], mul(m, 1 / nu));
          }
          s += dot(n, h);
        }
      flip = s < 0;
      if (o.inside) flip = !flip;
    }
    for (let k = 0; k < W * H; k++) {
      const n = norm([N[k * 3], N[k * 3 + 1], N[k * 3 + 2]]),
        sg = flip ? -1 : 1;
      b.P.push(P[k][0], P[k][1], P[k][2]);
      b.N.push(n[0] * sg, n[1] * sg, n[2] * sg);
      b.U.push(U[k * 2], U[k * 2 + 1]);
      b.E.push(E[k]);
      b.A.push(A[k]);
    }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * W + i;
        if (o.skip && o.skip((i + 0.5) / nu, (j + 0.5) / nv)) continue;
        if (flip) b.I.push(a, a + W + 1, a + 1, a, a + W, a + W + 1);
        else b.I.push(a, a + 1, a + W + 1, a, a + W + 1, a + W);
      }
    return { b, base, W, H };
  }
  /*                                                                                                          */
  lathe(f, prof, seg = 32, o = {}) {
    seg = this.n(seg, 8);
    const runs = [[prof[0]]];
    for (let i = 1; i < prof.length; i++) {
      runs[runs.length - 1].push(prof[i]);
      if (i < prof.length - 1 && !o.soft) {
        const a = prof[i - 1],
          b = prof[i],
          c = prof[i + 1];
        const d1 = [b[0] - a[0], b[1] - a[1]],
          d2 = [c[0] - b[0], c[1] - b[1]];
        const cs = (d1[0] * d2[0] + d1[1] * d2[1]) / (Math.hypot(...d1) * Math.hypot(...d2) || 1);
        if (cs < 0.75) runs.push([b]);
      }
    }
    const a0 = o.a0 ?? 0,
      a1 = o.a1 ?? Math.PI * 2,
      full = o.a0 == null;
    for (const r of runs)
      this.grid(
        f,
        seg,
        r.length - 1,
        (u, v, i, j) => {
          const a = a0 + (a1 - a0) * u,
            [R, y, ao] = r[j];
          return { p: [R * Math.sin(a), y, R * Math.cos(a)], ao: ao ?? 1, uv: [a * Math.max(R, 0.02), y + R] };
        },
        { wrap: full, flip: !!o.flip },
      );
    return this;
  }
  /*                        */
  rod(f, a, b, r, seg = 12, r2 = r) {
    const d = sub(b, a),
      L = len(d),
      e = Math.min(r * 0.25, L * 0.2);
    return this.at(a, qfromto([0, 1, 0], norm(d)), () =>
      this.lathe(
        f,
        [
          [0, 0],
          [r - e, 0],
          [r, e],
          [r2, L - e],
          [r2 - e, L],
          [0, L],
        ],
        seg,
      ),
    );
  }
  /*                                                                    */
  box(f, c, h, r = 0.005, q = QI, o = {}) {
    r = Math.min(r, h[0] * 0.98, h[1] * 0.98, h[2] * 0.98);
    const k = o.k ?? (this.lod < 0.7 ? 2 : 3),
      m = o.m ?? 1;
    const inner = h.map((v) => v - r);
    const coords = (ax) => {
      const s = [],
        I = inner[ax];
      for (let i = k; i >= 1; i--) s.push(-I - r * Math.tan(((i / k) * Math.PI) / 4));
      for (let i = 0; i <= m; i++) s.push(-I + (2 * I * i) / m);
      for (let i = 1; i <= k; i++) s.push(I + r * Math.tan(((i / k) * Math.PI) / 4));
      return s;
    };
    const C = [0, 1, 2].map(coords);
    this.at(c, q, () => {
      for (let ax = 0; ax < 3; ax++)
        for (const sg of [1, -1]) {
          const ua = (ax + 1) % 3,
            va = (ax + 2) % 3,
            cu = C[ua],
            cv = C[va],
            dir = [0, 0, 0];
          dir[ax] = sg;
          this.grid(
            f,
            cu.length - 1,
            cv.length - 1,
            (u, v, i, j) => {
              const p = [0, 0, 0];
              p[ax] = sg * h[ax];
              p[ua] = cu[i];
              p[va] = cv[j];
              const q0 = p.map((x, n) => clamp(x, -inner[n], inner[n])),
                d = norm(sub(p, q0));
              let out = mad(q0, d, r);
              if (o.warp) out = o.warp(out, d);
              return { p: out, uv: [p[ua] + ax * 0.37 + c[0], p[va] + c[1]], ao: o.ao ? o.ao(out) : 1 };
            },
            { dir },
          );
        }
    });
    return this;
  }
  /*                                                                */
  sweep(f, path, sec, o = {}) {
    const n = path.length,
      T = [],
      S = [],
      B = [];
    for (let i = 0; i < n; i++) T.push(norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])));
    let up = o.up || (Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    for (let i = 0; i < n; i++) {
      let s = cross(up, T[i]);
      if (len(s) < 1e-5) s = cross([0, 0, 1], T[i]);
      s = norm(s);
      const b = cross(T[i], s);
      S.push(s);
      B.push(b);
      if (!o.up) up = b;
    }
    const round = typeof sec === 'number' || typeof sec === 'function';
    const ns = round ? this.n(o.seg || 10, 5) : sec.length;
    const L = [0];
    for (let i = 1; i < n; i++) L.push(L[i - 1] + len(sub(path[i], path[i - 1])));
    const pt = (i, j) => {
      let x, y;
      if (round) {
        const r = typeof sec === 'number' ? sec : sec(j / (n - 1)),
          a = (i / ns) * Math.PI * 2;
        x = Math.cos(a) * r;
        y = Math.sin(a) * r;
      } else [x, y] = sec[i % ns];
      return mad(mad(path[j], S[j], x), B[j], y);
    };
    const per = round ? 2 * Math.PI * (typeof sec === 'number' ? sec : sec(0.5)) : 0.05;
    this.grid(f, ns, n - 1, (u, v, i, j) => ({ p: pt(i, j), uv: [u * per, L[j]] }), { wrap: true, axis: true });
    if (o.cap !== false)
      for (const j of [0, n - 1])
        this.grid(f, ns, 1, (u, v, i) => (v ? pt(i, j) : path[j]), { wrap: true, dir: mul(T[j], j ? 1 : -1) });
    return this;
  }
  /*                           */
  strap(f, path, w, t, up) {
    const a = w / 2,
      b = t / 2;
    return this.sweep(
      f,
      path,
      [
        [-a, -b],
        [a, -b],
        [a + b * 0.5, 0],
        [a, b],
        [-a, b],
        [-a - b * 0.5, 0],
      ],
      { up },
    );
  }
  /*                                                                                 */
  decal(f, c, w, h, q = QI, bend = 0) {
    return this.at(c, q, () =>
      this.grid(
        f,
        bend ? 8 : 1,
        1,
        (u, v) => {
          const x = (u - 0.5) * w;
          return { p: [x, (v - 0.5) * h, -bend * x * x], uv: [u, v] };
        },
        { dir: [0, 0, 1] },
      ),
    );
  }
  disc(f, c, r, q = QI, bend = 0) {
    return this.at(c, q, () =>
      this.grid(
        f,
        28,
        4,
        (u, v) => {
          const a = u * Math.PI * 2,
            x = Math.cos(a) * r * v,
            y = Math.sin(a) * r * v;
          return { p: [x, y, -bend * x * x], uv: [0.5 + x / r / 2, 0.5 + y / r / 2] };
        },
        { dir: [0, 0, 1] },
      ),
    );
  }
  /*                                                                                */
  loft(f, secs, seg = 32, o = {}) {
    seg = this.n(seg, 8);
    const S = o.sub ? resample(secs, o.sub) : secs;
    return this.grid(
      f,
      seg,
      S.length - 1,
      (u, v, i, j) => {
        const s = S[j],
          a = u * Math.PI * 2 + (o.a0 ?? Math.PI),
          e = s.e ?? 1;
        const cx = Math.sin(a),
          cz = Math.cos(a);
        let p = [
          (s.x || 0) + s.rx * spow(cx, e),
          s.y,
          (s.z || 0) + (cz > 0 ? (s.rf ?? s.rz) : (s.rb ?? s.rz)) * spow(cz, e),
        ];
        let ao = s.ao ?? 1;
        if (o.warp) {
          const r = o.warp(p, a, s, v);
          if (r.p) {
            p = r.p;
            ao = r.ao ?? ao;
          } else p = r;
        }
        return { p, ao, uv: o.uv ? o.uv(u, v, p, s) : [u * (o.circ || 1.2), s.y] };
      },
      { wrap: true, flip: !!o.flip, skip: o.skip },
    );
  }
  build(name, soft) {
    const bins = [...this.bins.values()].filter((b) => b.I.length);
    //
    bins.sort((a, b) => (a.g === 'root' ? 0 : 1) - (b.g === 'root' ? 0 : 1));
    if (soft) {
      const nv0 = soft.P.length / 3,
        map = new Int32Array(nv0).fill(-1),
        order = [];
      for (const v of soft.I)
        if (map[v] < 0) {
          map[v] = order.length;
          order.push(v);
        }
      soft.order = Int32Array.from(order);
      soft.map = map;
      const pick = (A, n) => {
        const r = new Array(order.length * n);
        order.forEach((v, i) => {
          for (let k = 0; k < n; k++) r[i * n + k] = A[v * n + k];
        });
        return r;
      };
      bins.unshift({
        g: 'root',
        f: soft.parts[0].f,
        P: pick(soft.P, 3),
        N: pick(soft.N, 3),
        U: pick(soft.U, 2),
        E: pick(soft.E, 1),
        A: pick(soft.A, 1),
        I: soft.I.map((v) => map[v]),
        multi: soft.parts,
      });
    }
    let nv = 0,
      ni = 0;
    for (const b of bins) {
      b.v0 = nv;
      nv += b.P.length / 3;
      ni += b.I.length;
    }
    const positions = new Float32Array(nv * 3),
      normals = new Float32Array(nv * 3),
      uvs = new Float32Array(nv * 2),
      edges = new Float32Array(nv),
      ao = new Float32Array(nv),
      partIds = new Uint32Array(nv),
      indices = new Uint32Array(ni),
      parts = [];
    let o = 0;
    bins.forEach((b) => {
      positions.set(b.P, b.v0 * 3);
      normals.set(b.N, b.v0 * 3);
      uvs.set(b.U, b.v0 * 2);
      edges.set(b.E, b.v0);
      ao.set(b.A, b.v0);
      for (let i = 0; i < b.I.length; i++) indices[o + i] = b.I[i] + b.v0;
      for (const m of b.multi || [{ f: b.f, start: 0, count: b.I.length }]) {
        const k = parts.length;
        if (!this.F[m.f]) throw new Error('astro: no finish ' + m.f);
        for (let i = o + m.start; i < o + m.start + m.count; i++) partIds[indices[i]] = k;
        parts.push({
          name: name + '-' + b.g + '-' + m.f + (b.multi ? '-' + k : ''),
          zone: m.f,
          ...(m.zone ? { piece: m.zone } : {}),
          group: b.g,
          start: o + m.start,
          count: m.count,
          flags: 2,
          age: 0.1,
          ...this.F[m.f],
        });
      }
      o += b.I.length;
    });
    return { name, mesh: { positions, normals, uvs, edges, ao, partIds, indices }, parts, meta: { astro: true } };
  }
}

/*                              */
export function spline(pts, n = 24) {
  const out = [],
    m = pts.length - 1;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * m,
      k = Math.min(m - 1, Math.floor(x)),
      t = x - k;
    const a = pts[Math.max(0, k - 1)],
      b = pts[k],
      c = pts[k + 1],
      d = pts[Math.min(m, k + 2)];
    out.push(
      [0, 1, 2].map(
        (e) =>
          0.5 *
          (2 * b[e] +
            (c[e] - a[e]) * t +
            (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t +
            (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t * t * t),
      ),
    );
  }
  return out;
}
/*                                         */
export function resample(S, n) {
  const out = [],
    keys = Object.keys(S[0]),
    m = S.length - 1;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * m,
      k = Math.min(m - 1, Math.floor(x)),
      t = x - k,
      r = {};
    for (const key of keys) {
      const g = (j) => S[clamp(j, 0, m)][key] ?? S[k][key];
      const a = g(k - 1),
        b = g(k),
        c = g(k + 1),
        d = g(k + 2);
      r[key] = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    }
    out.push(r);
  }
  return out;
}
/*                                          */
export function curve(T, x) {
  if (x <= T[0][0]) return T[0].slice(1);
  for (let i = 0; i < T.length - 1; i++)
    if (x <= T[i + 1][0]) {
      const a = T[Math.max(0, i - 1)],
        b = T[i],
        c = T[i + 1],
        d = T[Math.min(T.length - 1, i + 2)],
        h = c[0] - b[0],
        t = (x - b[0]) / h;
      return b.slice(1).map((_, k) => {
        k++;
        const m0 = ((c[k] - a[k]) / (c[0] - a[0])) * h,
          m1 = ((d[k] - b[k]) / (d[0] - b[0])) * h,
          t2 = t * t,
          t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * m1;
      });
    }
  return T[T.length - 1].slice(1);
}
export const spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
