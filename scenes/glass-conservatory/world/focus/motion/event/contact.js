const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export class Foliage {
  constructor(tree, { k = 600, zeta = 0.5, mu = 0.5, thick = 0.0015, margin = 0.003 } = {}) {
    Object.assign(this, { tree, k, zeta, mu, thick, margin });
    this.S = [];
    this.side = new Map();
    this.force = 0;
    this.by = {};
  }
  stem(i, a, b, r, tag) {
    this.S.push({ i, a, b, r, tag, kind: 0 });
  }
  plate(i, a, x, y, len, w0, w1, tag, lift = 0) {
    const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    this.S.push({ i, a, x, y, z, len, w0, w1, tag, kind: 1, lift, reach: Math.hypot(len / 2, Math.max(w0, w1)) });
  }
  detect(F, h) {
    const T = this.tree,
      out = [],
      D = T.D,
      O = T.O,
      o0 = T.o0,
      reach = F.R + 0.01 + h * Math.hypot(...F.v);
    const balls = F.balls.map(([c, r]) => [F.world(c), r]);
    for (let si = 0; si < this.S.length; si++) {
      const S = this.S[si],
        i = S.i,
        q = 9 * i,
        a3 = 3 * i;
      const ox = O[a3],
        oy = O[a3 + 1],
        oz = O[a3 + 2],
        far = reach + (S.kind ? 2 * S.reach : 0.12);
      if ((ox - F.x[0]) ** 2 + (oy - F.x[1]) ** 2 + (oz - F.x[2]) ** 2 > far * far) continue;
      const A = T.at(i, S.a);
      let best = null;
      const n0 = out.length;
      if (S.kind === 0) {
        const B = T.at(i, S.b),
          e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]],
          ee = dot(e, e);
        for (const [c, r] of balls) {
          best = null;
          const t = clamp(((c[0] - A[0]) * e[0] + (c[1] - A[1]) * e[1] + (c[2] - A[2]) * e[2]) / ee, 0, 1),
            p = [A[0] + t * e[0], A[1] + t * e[1], A[2] + t * e[2]];
          const d = [c[0] - p[0], c[1] - p[1], c[2] - p[2]],
            l = Math.hypot(...d) || 1e-9,
            gap = l - r - S.r;
          if (gap < this.margin + 0.004) {
            const n = d.map((v) => v / l);
            best = { gap, n, p: [p[0] + n[0] * S.r, p[1] + n[1] * S.r, p[2] + n[2] * S.r] };
            out.push({ i, S, ...best, jn: 0, jt: [0, 0, 0] });
          }
        }
      } else {
        const X = T.dir(i, S.x),
          Y = T.dir(i, S.y),
          Z = T.dir(i, S.z);
        for (let bi = 0; bi < balls.length; bi++) {
          best = null;
          const [c, r] = balls[bi],
            d = [c[0] - A[0], c[1] - A[1], c[2] - A[2]];
          const u = dot(d, X),
            w = dot(d, Z),
            s = dot(d, Y);
          if (Math.abs(s) > r + 0.01) {
            this.side.delete(si * 8 + bi);
            continue;
          }
          const uc = clamp(u, 0, S.len),
            hw = S.w0 + ((S.w1 - S.w0) * uc) / S.len,
            wc = clamp(w, -hw, hw),
            lift = this.liftAt(S, wc);
          const du = u - uc,
            dw = w - wc,
            ds = s - lift,
            key = si * 8 + bi;
          let n, gap;
          const inside = du === 0 && dw === 0;
          if (inside) {
            let sg = this.side.get(key);
            if (sg === undefined || sg * ds < -0.5 * r) sg = ds >= 0 ? 1 : -1;
            gap = sg * ds - r - this.thick;
            if (gap < this.margin + 0.004) this.side.set(key, sg);
            else this.side.delete(key);
            const sl = S.lift ? 2 * S.lift * wc : 0,
              il = 1 / Math.hypot(1, sl);
            n = [0, 1, 2].map((j) => sg * (Y[j] - sl * Z[j]) * il);
          } else {
            const l = Math.hypot(du, dw, ds) || 1e-9;
            gap = l - r - this.thick;
            n = [0, 1, 2].map((j) => (du * X[j] + dw * Z[j] + ds * Y[j]) / l);
            if (gap > 0.004) this.side.delete(key);
          }
          if (gap < this.margin + 0.004)
            out.push({
              i,
              S,
              gap,
              n,
              p: [0, 1, 2].map((j) => A[j] + uc * X[j] + wc * Z[j] + lift * Y[j]),
              jn: 0,
              jt: [0, 0, 0],
            });
        }
      }
      const nc = out.length - n0;
      for (let q = n0; q < out.length; q++) out[q].share = 1 / nc;
    }
    return out;
  }
  liftAt(S, w) {
    return S.lift * w * w;
  }
  solve(F, h, iters = 3) {
    const T = this.tree,
      C = this.detect(F, h);
    this.force = 0;
    this.by = {};
    this.last = C;
    if (!C.length) return 0;
    for (const c of C) {
      c.W = T.invMass(c.i, c.p, c.n) + F.invMass(c.p, c.n);
      const me = c.share / c.W;
      c.k = this.k * c.share;
      const cc = 2 * this.zeta * Math.sqrt(c.k * me);
      c.g = h * (cc + h * c.k);
      c.pen = this.margin - c.gap;
    }
    for (let it = 0; it < iters; it++) {
      for (const c of C) {
        const vf = F.velAt(c.p),
          vt = T.velAt(c.i, c.p),
          vr = [vf[0] - vt[0], vf[1] - vt[1], vf[2] - vt[2]],
          vn = dot(vr, c.n);
        const free = vn - c.W * c.jn;
        let j = (h * c.k * c.pen - c.g * free) / (1 + c.W * c.g);
        if (c.gap + h * free < 0)
          j = Math.max(j, ((c.gap > 0 ? -c.gap / h : Math.min(0.3, (-c.gap / h) * 0.1)) - free) / c.W);
        j = Math.max(0, j);
        const dj = j - c.jn;
        c.jn = j;
        if (dj !== 0) {
          const J = [c.n[0] * dj, c.n[1] * dj, c.n[2] * dj];
          F.impulse(c.p, J);
          T.impulse(c.i, c.p, [-J[0], -J[1], -J[2]]);
        }
        if (c.jn <= 0) continue;
        const vf2 = F.velAt(c.p),
          vt2 = T.velAt(c.i, c.p),
          r2 = [vf2[0] - vt2[0], vf2[1] - vt2[1], vf2[2] - vt2[2]],
          n2 = dot(r2, c.n),
          t = [r2[0] - n2 * c.n[0], r2[1] - n2 * c.n[1], r2[2] - n2 * c.n[2]],
          s = Math.hypot(...t);
        if (s < 1e-7) continue;
        const d = t.map((v) => v / s);
        if (c.wt === undefined) c.wt = T.invMass(c.i, c.p, d) + F.invMass(c.p, d);
        const k = s / c.wt;
        let nt = [c.jt[0] - d[0] * k, c.jt[1] - d[1] * k, c.jt[2] - d[2] * k];
        const l = Math.hypot(...nt),
          lim = this.mu * c.jn;
        if (l > lim) nt = nt.map((v) => (v * lim) / l);
        const J = [nt[0] - c.jt[0], nt[1] - c.jt[1], nt[2] - c.jt[2]];
        c.jt = nt;
        F.impulse(c.p, J);
        T.impulse(c.i, c.p, [-J[0], -J[1], -J[2]]);
      }
      T.flush();
    }
    for (const c of C)
      if (c.jn > 0) {
        this.force += c.jn / h;
        this.by[c.S.tag] = (this.by[c.S.tag] || 0) + c.jn / h;
        F.press(c.n, c.jn);
        c.S.hit = (c.S.hit || 0) + c.jn;
      }
    return this.force;
  }
}
