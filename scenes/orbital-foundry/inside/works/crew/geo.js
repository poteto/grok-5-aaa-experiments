import { add, sub, mul, mad, dot, cross, len, norm, mix, perp, TAU, clamp } from './util.js';
export class Geo {
  constructor() {
    this.P = [];
    this.N = [];
    this.U = [];
    this.A = [];
    this.M = [];
    this.F = new Map();
    this.W = [];
    this.X = [];
    this.weld = [];
    this.xf = null;
    this.w = null;
  }
  get n() {
    return this.P.length / 3;
  }
  v(p, u = 0, v = 0, o) {
    if (this.xf) p = this.xf(p);
    const i = this.P.length / 3;
    this.P.push(p[0], p[1], p[2]);
    this.U.push(u, v);
    this.A.push(o?.ao ?? 1);
    this.M.push(o?.m ?? 0);
    this.N.push(0, 0, 0);
    this.W.push(o?.w ?? this.w);
    this.X.push(o?.x ?? null);
    this.weld.push(o?.weld ?? i);
    return i;
  }
  p(i) {
    return [this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2]];
  }
  faces(mat) {
    let f = this.F.get(mat);
    if (!f) this.F.set(mat, (f = []));
    return f;
  }
  tri(mat, a, b, c) {
    this.faces(mat).push(a, b, c);
  }
  quad(mat, a, b, c, d) {
    this.faces(mat).push(a, b, c, a, c, d);
  }
  /* 
                                                                                    
                                                                    
                                   
   */
  grid(ni, nj, fn, mat, o = {}) {
    const wrap = o.wrap ?? true,
      cols = ni + 1,
      id = [];
    let vAcc = 0,
      prevRow = null;
    for (let j = 0; j <= nj; j++) {
      const row = [],
        pts = [];
      for (let i = 0; i <= ni; i++) {
        let r = fn(wrap && i === ni ? 0 : i, j, i / ni, j / nj);
        if (Array.isArray(r)) r = { p: r };
        pts.push(r);
      }
      if (prevRow) {
        let s = 0;
        for (let i = 0; i < ni; i++) s += len(sub(pts[i].p, prevRow[i].p));
        vAcc += s / ni;
      }
      let uAcc = 0;
      for (let i = 0; i <= ni; i++) {
        const r = pts[i];
        if (i > 0) uAcc += len(sub(r.p, pts[i - 1].p));
        const q = { ao: r.ao ?? o.ao, m: r.m ?? o.m, w: r.w ?? o.w, x: r.x, weld: wrap && i === ni ? row[0] : r.weld };
        row.push(this.v(r.p, r.u ?? uAcc, r.v ?? vAcc, q));
      }
      id.push(row);
      prevRow = pts;
    }
    for (let j = 0; j < nj; j++)
      for (let i = 0; i < ni; i++) {
        const m = typeof mat === 'function' ? mat(i, j, (i + 0.5) / ni, (j + 0.5) / nj) : mat;
        if (m == null) continue;
        const a = id[j][i],
          b = id[j][i + 1],
          c = id[j + 1][i + 1],
          d = id[j + 1][i];
        if (o.flip) this.quad(m, a, d, c, b);
        else this.quad(m, a, b, c, d);
      }
    return id;
  }
  /*                                                                                                                         */
  lathe(mat, c, axis, prof, n = 32, o = {}) {
    const ax = norm(axis),
      e1 = norm(perp(o.ref || (Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), ax)),
      e2 = cross(ax, e1);
    const a0 = o.a0 ?? 0,
      a1 = o.a1 ?? TAU,
      full = a1 - a0 > TAU - 1e-6;
    let run = [prof[0]];
    const emit = (run) => {
      if (run.length < 2) return;
      let s = 0;
      const S = [0];
      for (let k = 1; k < run.length; k++)
        S.push((s += Math.hypot(run[k][0] - run[k - 1][0], run[k][1] - run[k - 1][1])));
      const R = Math.max(...run.map((q) => q[1]));
      this.grid(
        n,
        run.length - 1,
        (i, j, u) => {
          const a = a0 + (a1 - a0) * u,
            [h, r] = run[j],
            ca = Math.cos(a),
            sa = Math.sin(a);
          const d = [e1[0] * ca + e2[0] * sa, e1[1] * ca + e2[1] * sa, e1[2] * ca + e2[2] * sa];
          return { p: mad(mad(c, ax, h), d, r), u: a * R, v: S[j], ao: run[j][2] };
        },
        mat,
        { wrap: full, w: o.w, ao: o.ao, m: o.m },
      );
    };
    for (let k = 1; k < prof.length; k++) {
      run.push(prof[k]);
      if (k < prof.length - 1) {
        const d0 = norm([prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1], 0]),
          d1 = norm([prof[k + 1][0] - prof[k][0], prof[k + 1][1] - prof[k][1], 0]);
        if (dot(d0, d1) < 0.7) {
          emit(run);
          run = [prof[k]];
        }
      }
    }
    emit(run);
    return this;
  }
  /*                                                    */
  blob(mat, c, r, o = {}) {
    const X = o.x || [1, 0, 0],
      Y = o.y || [0, 1, 0],
      Z = o.z || [0, 0, 1],
      e = o.e ?? 1,
      e2 = o.e2 ?? e;
    const sp = (v, k) => Math.sign(v) * Math.pow(Math.abs(v), k);
    const nu = o.nu || 24,
      nv = o.nv || 14;
    const id = this.grid(
      nu,
      nv,
      (i, j, u, v) => {
        const a = u * TAU,
          b = (v - 0.5) * Math.PI,
          cb = sp(Math.cos(b), e);
        const l = [sp(Math.sin(a), e2) * cb * r[0], sp(Math.sin(b), e) * r[1], sp(Math.cos(a), e2) * cb * r[2]];
        let p = [0, 1, 2].map((k) => c[k] + X[k] * l[0] + Y[k] * l[1] + Z[k] * l[2]);
        if (o.warp) p = o.warp(p, l, u, v);
        return { p, u: (u * TAU * (r[0] + r[2])) / 2, v: v * Math.PI * r[1] };
      },
      mat,
      { w: o.w, ao: o.ao, m: o.m },
    );
    for (let i = 1; i <= nu; i++) {
      this.weld[id[0][i]] = id[0][0];
      this.weld[id[nv][i]] = id[nv][0];
    }
    return id;
  }
  /*                                                     */
  tube(mat, pts, r, n = 10, o = {}) {
    const m = pts.length,
      T = [],
      Nf = [],
      S = [0];
    for (let i = 0; i < m; i++) {
      T.push(norm(sub(pts[Math.min(m - 1, i + 1)], pts[Math.max(0, i - 1)])));
      if (i) S.push(S[i - 1] + len(sub(pts[i], pts[i - 1])));
    }
    let up = o.up || (Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    for (let i = 0; i < m; i++) {
      let q = perp(o.ups ? o.ups[i] : up, T[i]);
      if (len(q) < 1e-5) q = perp([0.3, 0.5, 0.8], T[i]);
      up = norm(q);
      Nf.push(up);
    }
    const L = S[m - 1] || 1,
      rad = (t) => (typeof r === 'function' ? r(t) : r);
    const sec = o.sec;
    const ns = sec ? sec.length : n;
    const id = this.grid(
      ns,
      m - 1,
      (i, j) => {
        const t = S[j] / L,
          rr = rad(t, j),
          B = cross(T[j], Nf[j]);
        let a, b;
        if (sec) [a, b] = sec[i];
        else {
          const g = (i / n) * TAU;
          a = Math.cos(g);
          b = Math.sin(g);
        }
        const ra = Array.isArray(rr) ? rr[0] : rr,
          rb = Array.isArray(rr) ? rr[1] : rr;
        return {
          p: mad(mad(pts[j], Nf[j], a * ra), B, b * rb),
          u: ((i / ns) * TAU * (ra + rb)) / 2,
          v: S[j],
          w: o.wf ? o.wf(t, j) : o.w,
          ao: o.aof ? o.aof(t, i) : o.ao,
        };
      },
      typeof mat === 'function' ? (i, j) => mat(i / ns, S[j] / L, j) : mat,
      { m: o.m },
    );
    if (o.cap)
      for (const [j, s] of [
        [0, -1],
        [m - 1, 1],
      ]) {
        if ((o.cap === 'end' && s < 0) || (o.cap === 'start' && s > 0)) continue;
        const rr = rad(S[j] / L, j),
          ra = Array.isArray(rr) ? rr[0] : rr;
        const c = this.v(mad(pts[j], T[j], s * ra * (o.dome ?? 0.6)), 0, S[j], { w: this.W[id[j][0]], ao: o.ao });
        const mm = typeof mat === 'function' ? mat(0, S[j] / L, j) : mat;
        for (let i = 0; i < ns; i++)
          s > 0 ? this.tri(mm, id[j][i], id[j][i + 1], c) : this.tri(mm, id[j][i + 1], id[j][i], c);
      }
    return id;
  }
  /*               */
  rbox(mat, c, h, o = {}) {
    return this.blob(mat, c, h, { e: 0.35, nu: 20, nv: 10, ...o });
  }
  computeNormals() {
    const P = this.P,
      N = this.N,
      n = this.n,
      root = (i) => {
        while (this.weld[i] !== i) i = this.weld[i];
        return i;
      };
    N.fill(0);
    const R = new Int32Array(n);
    for (let i = 0; i < n; i++) R[i] = root(i);
    for (const I of this.F.values())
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
        for (let k = 0; k < 3; k++) {
          const o = R[I[t + k]] * 3;
          N[o] += x;
          N[o + 1] += y;
          N[o + 2] += z;
        }
      }
    for (let i = 0; i < n; i++)
      if (R[i] === i) {
        const o = i * 3,
          l = Math.hypot(N[o], N[o + 1], N[o + 2]);
        if (l > 1e-20) {
          N[o] /= l;
          N[o + 1] /= l;
          N[o + 2] /= l;
        } else N[o + 1] = 1;
      }
    for (let i = 0; i < n; i++)
      if (R[i] !== i) {
        const o = i * 3,
          s = R[i] * 3;
        N[o] = N[s];
        N[o + 1] = N[s + 1];
        N[o + 2] = N[s + 2];
      }
    this.root = R;
    return this;
  }
  /*                                 */
  mesh(extra = {}) {
    this.computeNormals();
    const parts = [];
    let ni = 0;
    for (const I of this.F.values()) ni += I.length;
    const indices = new Uint32Array(ni);
    let o = 0;
    for (const [mat, I] of this.F) {
      indices.set(I, o);
      parts.push({ start: o, count: I.length, mat });
      o += I.length;
    }
    return {
      positions: Float32Array.from(this.P),
      normals: Float32Array.from(this.N),
      uvs: Float32Array.from(this.U),
      ao: Float32Array.from(this.A),
      mask: Float32Array.from(this.M),
      indices,
      parts,
      ...extra,
    };
  }
}
/*                                        */
export function spline(pts, n) {
  const m = pts.length,
    out = [];
  for (let k = 0; k <= n; k++) {
    const f = (k / n) * (m - 1),
      i = Math.min(m - 2, Math.floor(f)),
      t = f - i,
      t2 = t * t,
      t3 = t2 * t;
    const a = pts[Math.max(0, i - 1)],
      b = pts[i],
      c = pts[i + 1],
      d = pts[Math.min(m - 1, i + 2)];
    out.push(
      [0, 1, 2].map(
        (q) =>
          0.5 *
          (2 * b[q] +
            (c[q] - a[q]) * t +
            (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 +
            (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3),
      ),
    );
  }
  return out;
}
