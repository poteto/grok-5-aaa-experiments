const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class Surround {
  constructor(tree, fol, fronds, ground, { k = 60, kg = 200, zeta = 0.7, mu = 0.5, thick = 0.004, reach = 0.2 } = {}) {
    Object.assign(this, { T: tree, fol, fronds, ground, k, kg, zeta, mu, thick });
    this.pts = [];
    this.plates = [];
    this.stats = { ground: 0, between: 0, peakG: 0, peakB: 0, skipped: 0 };
    const owner = new Int32Array(tree.n).fill(-1);
    fronds.forEach((f, i) => owner.fill(i, f.first, f.first + f.count));
    for (const S of fol.S) {
      const o = owner[S.i];
      if (o < 0) continue;
      if (S.kind === 1) {
        this.plates.push({ S, o });
        this.pts.push({ i: S.i, o, p: [0, 1, 2].map((j) => S.a[j] + S.x[j] * S.len * 0.8), r: thick });
      } else this.pts.push({ i: S.i, o, p: S.b, r: S.r + thick });
    }
    this.low = this.pts.filter(
      (q) =>
        ground.height &&
        q.p[1] - ground.height(q.p[0], q.p[2]) < reach &&
        ground(q.p[0], q.p[1] - q.r, q.p[2], 0) == null,
    );
    this.stats.skipped += this.pts.filter(
      (q) => ground.height && ground(q.p[0], q.p[1] - q.r, q.p[2], 0) != null,
    ).length;
    this.pairs = [];
    for (const q of this.pts)
      for (const P of this.plates) {
        if (P.o <= q.o) continue;
        const S = P.S,
          c = [0, 1, 2].map((j) => S.a[j] + (S.x[j] * S.len) / 2);
        const d = Math.hypot(q.p[0] - c[0], q.p[1] - c[1], q.p[2] - c[2]);
        if (d > reach + S.reach) continue;
        const e = [q.p[0] - S.a[0], q.p[1] - S.a[1], q.p[2] - S.a[2]],
          s = dot(e, S.y),
          u = dot(e, S.x),
          w = dot(e, S.z);
        if (Math.abs(s) < 0.015 && u > -0.02 && u < S.len + 0.02 && Math.abs(w) < Math.max(S.w0, S.w1) + 0.02) {
          this.stats.skipped++;
          continue;
        }
        this.pairs.push({ q, P, sg: s >= 0 ? 1 : -1 });
      }
    this.live = [];
    this.n = 0;
  }
  push(i, a, j, b, n, pen, k, h) {
    const T = this.T,
      W = T.invMass(i, a, n) + (j >= 0 ? T.invMass(j, b, n) : 0);
    if (W <= 0) return 0;
    const c = 2 * this.zeta * Math.sqrt(k / W),
      g = h * (c + h * k),
      va = T.velAt(i, a),
      vb = j >= 0 ? T.velAt(j, b) : [0, 0, 0];
    const vr = [va[0] - vb[0], va[1] - vb[1], va[2] - vb[2]],
      vn = dot(vr, n);
    let J = (h * k * pen - g * vn) / (1 + W * g);
    if (J <= 0) return 0;
    const t = [vr[0] - vn * n[0], vr[1] - vn * n[1], vr[2] - vn * n[2]],
      s = Math.hypot(...t),
      f = s > 1e-6 ? Math.min(this.mu * J, (0.5 * s) / W) / s : 0;
    const I = [n[0] * J - t[0] * f, n[1] * J - t[1] * f, n[2] * J - t[2] * f];
    T.impulse(i, a, I);
    if (j >= 0) T.impulse(j, b, [-I[0], -I[1], -I[2]]);
    return J / h;
  }
  solve(h) {
    const T = this.T,
      A = [0, 0, 0];
    let fg = 0,
      fb = 0;
    for (const q of this.low) {
      T.at(q.i, q.p, A);
      const g = this.ground(A[0], A[1], A[2], q.r + 0.002);
      if (!g) continue;
      const pen = g[0] + q.r;
      if (pen > 0) fg += this.push(q.i, A.slice(), -1, null, [g[1], g[2], g[3]], pen, this.kg, h);
    }
    if (this.n++ % 8 === 0) {
      this.live = [];
      for (const pr of this.pairs) {
        T.at(pr.q.i, pr.q.p, A);
        const S = pr.P.S,
          o = T.at(S.i, S.a);
        if ((A[0] - o[0]) ** 2 + (A[1] - o[1]) ** 2 + (A[2] - o[2]) ** 2 < (S.len + 0.05) ** 2) this.live.push(pr);
      }
    }
    const seen = new Map();
    for (const pr of this.live) {
      const S = pr.P.S;
      T.at(pr.q.i, pr.q.p, A);
      const o = T.at(S.i, S.a),
        e = [A[0] - o[0], A[1] - o[1], A[2] - o[2]],
        Y = T.dir(S.i, S.y),
        s = dot(e, Y) * pr.sg;
      if (s > this.thick + 0.004 || s < -0.03) continue;
      const X = T.dir(S.i, S.x),
        u = dot(e, X);
      if (u < 0 || u > S.len) continue;
      const Z = T.dir(S.i, S.z),
        w = dot(e, Z),
        hw = S.w0 + ((S.w1 - S.w0) * u) / S.len;
      if (Math.abs(w) > hw) continue;
      const pen = this.thick - s;
      if (pen <= 0) continue;
      const prev = seen.get(pr.q);
      if (!prev || pen > prev.pen) seen.set(pr.q, { pr, pen, a: A.slice(), n: Y.map((v) => v * pr.sg) });
    }
    for (const [q, c] of seen) fb += this.push(q.i, c.a, c.pr.P.S.i, c.a, c.n, c.pen, this.k, h);
    T.flush();
    if (fg > 0) {
      this.stats.ground += h;
      this.stats.peakG = Math.max(this.stats.peakG, fg);
    }
    if (fb > 0) {
      this.stats.between += h;
      this.stats.peakB = Math.max(this.stats.peakB, fb);
    }
  }
}
