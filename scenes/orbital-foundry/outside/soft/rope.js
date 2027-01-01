//
//
import { clamp } from './math.js';

/*                                                                              */
export function pushOut(X, q, C, m, skip) {
  let hit = 0;
  for (let c = 0; c < C.length; c++) {
    const k = C[c];
    if (skip && skip(k)) continue;
    const ax = k[0],
      ay = k[1],
      az = k[2],
      bx = k[3] - ax,
      by = k[4] - ay,
      bz = k[5] - az,
      R = k[6] + m;
    const px = X[q] - ax,
      py = X[q + 1] - ay,
      pz = X[q + 2] - az;
    const bb = bx * bx + by * by + bz * bz;
    let t = bb > 1e-12 ? (px * bx + py * by + pz * bz) / bb : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = px - bx * t,
      dy = py - by * t,
      dz = pz - bz * t,
      d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= R * R) continue;
    const d = Math.sqrt(d2) || 1e-6,
      s = (R - d) / d;
    X[q] += dx * s;
    X[q + 1] += dy * s;
    X[q + 2] += dz * s;
    hit += R - d;
  }
  return hit;
}
/*                                                               */
export function pushSeg(X, W, i, C, m, gain = 2) {
  const a = i * 3,
    b = a + 3;
  let hit = 0;
  for (let c = 0; c < C.length; c++) {
    const k = C[c],
      R = k[6] + m;
    //
    const ux = X[b] - X[a],
      uy = X[b + 1] - X[a + 1],
      uz = X[b + 2] - X[a + 2];
    const vx = k[3] - k[0],
      vy = k[4] - k[1],
      vz = k[5] - k[2];
    const wx = X[a] - k[0],
      wy = X[a + 1] - k[1],
      wz = X[a + 2] - k[2];
    const A = ux * ux + uy * uy + uz * uz,
      E = vx * vx + vy * vy + vz * vz,
      F = vx * wx + vy * wy + vz * wz,
      Cc = ux * wx + uy * wy + uz * wz;
    let s = 0,
      t = 0;
    if (E < 1e-12) s = clamp(-Cc / (A || 1));
    else {
      const B = ux * vx + uy * vy + uz * vz,
        den = A * E - B * B;
      s = den > 1e-12 ? clamp((B * F - Cc * E) / den) : 0;
      t = (B * s + F) / E;
      if (t < 0) {
        t = 0;
        s = clamp(-Cc / (A || 1));
      } else if (t > 1) {
        t = 1;
        s = clamp((B - Cc) / (A || 1));
      }
    }
    if (s < 0.02 || s > 0.98) continue;
    const dx = wx + ux * s - vx * t,
      dy = wy + uy * s - vy * t,
      dz = wz + uz * s - vz * t,
      d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= R * R) continue;
    const d = Math.sqrt(d2) || 1e-6,
      wa = W[i] ? 1 - s : 0,
      wb = W[i + 1] ? s : 0,
      g = wa * (1 - s) + wb * s;
    if (g < 1e-6) continue;
    const f = Math.min((R - d) / g, gain * (R - d) + 0.01) / d;
    hit += R - d;
    X[a] += dx * f * wa;
    X[a + 1] += dy * f * wa;
    X[a + 2] += dz * f * wa;
    X[b] += dx * f * wb;
    X[b + 1] += dy * f * wb;
    X[b + 2] += dz * f * wb;
  }
  return hit;
}

export class Rope {
  /*                                                                                                     */
  constructor(pts, o = {}) {
    const n = (this.n = pts.length - 1);
    this.X = new Float64Array((n + 1) * 3);
    this.P = new Float64Array((n + 1) * 3);
    this.V = new Float64Array((n + 1) * 3);
    this.W = new Float64Array(n + 1).fill(1);
    pts.forEach((p, i) => this.X.set(p, i * 3));
    let L = 0;
    for (let i = 0; i < n; i++)
      L += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1], pts[i + 1][2] - pts[i][2]);
    this.L = o.length ?? L;
    this.l = this.L / n;
    this.stiff = o.stiff ?? 0.3;
    this.damp = o.damp ?? 0.5;
    this.visc = o.visc ?? 0.02;
    this.radius = o.radius ?? 0.015;
    this.curl = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) this.curl[i] = typeof o.curl === 'function' ? o.curl(i / n) : (o.curl ?? 0);
    this.goal = null;
    this.goalK = null; //
    this.minBend = o.minBend ?? 0; //
    this.ref = new Float64Array(6); //
    this.tension = 0;
  }
  pin(i, p) {
    this.W[i] = 0;
    this.X[i * 3] = p[0];
    this.X[i * 3 + 1] = p[1];
    this.X[i * 3 + 2] = p[2];
  }
  free(i) {
    this.W[i] = 1;
  }
  step(h, C, hull, collide = true) {
    const { n, X, P, V, W, l } = this;
    const kd = Math.min(1, this.damp * h),
      R = this.ref;
    for (let i = 0; i <= n; i++) {
      const q = i * 3;
      if (!W[i]) {
        P[q] = X[q];
        P[q + 1] = X[q + 1];
        P[q + 2] = X[q + 2];
        continue;
      }
      const s = i / n;
      for (let c = 0; c < 3; c++) {
        const r = R[c] + (R[c + 3] - R[c]) * s;
        V[q + c] += kd * (r - V[q + c]);
        P[q + c] = X[q + c];
        X[q + c] += V[q + c] * h;
      }
    }
    if (this.goal)
      for (let i = 0; i <= n; i++) {
        if (!W[i]) continue;
        const k = 1 - Math.exp(-this.goalK[i] * h),
          q = i * 3;
        for (let c = 0; c < 3; c++) X[q + c] += (this.goal[q + c] - X[q + c]) * k;
      }
    //
    const al = (l * l * l * l) / (this.stiff * this.stiff * h * h);
    for (let i = 1; i < n; i++) {
      const a = i * 3 - 3,
        b = i * 3,
        c = i * 3 + 3,
        wa = W[i - 1],
        wb = W[i],
        wc = W[i + 1],
        ws = wa + 4 * wb + wc;
      if (!ws) continue;
      const dx = X[a] - 2 * X[b] + X[c],
        dy = X[a + 1] - 2 * X[b + 1] + X[c + 1],
        dz = X[a + 2] - 2 * X[b + 2] + X[c + 2],
        d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 1e-9) continue;
      const f = (d - this.curl[i] * l * l) / d / (ws + al);
      X[a] -= dx * f * wa;
      X[a + 1] -= dy * f * wa;
      X[a + 2] -= dz * f * wa;
      X[b] += 2 * dx * f * wb;
      X[b + 1] += 2 * dy * f * wb;
      X[b + 2] += 2 * dz * f * wb;
      X[c] -= dx * f * wc;
      X[c + 1] -= dy * f * wc;
      X[c + 2] -= dz * f * wc;
    }
    if (this.minBend > 0) {
      const lim = 2 * l * Math.cos(Math.min(1.4, l / (2 * this.minBend)));
      for (let i = 1; i < n; i++) this.link(i - 1, i + 1, lim, 1);
    }
    this.stretch(l);
    if (collide) this.collide(C, hull);
    const ih = 1 / h,
      vm = this.vmax ?? 8;
    for (let i = 0; i <= n; i++) {
      const q = i * 3;
      if (!W[i]) continue;
      V[q] = (X[q] - P[q]) * ih;
      V[q + 1] = (X[q + 1] - P[q + 1]) * ih;
      V[q + 2] = (X[q + 2] - P[q + 2]) * ih;
      const v = Math.sqrt(V[q] * V[q] + V[q + 1] * V[q + 1] + V[q + 2] * V[q + 2]);
      if (v > vm) {
        V[q] *= vm / v;
        V[q + 1] *= vm / v;
        V[q + 2] *= vm / v;
      }
    }
    //
    const vs = this.visc;
    if (vs > 0)
      for (let i = 1; i < n; i++) {
        if (!W[i]) continue;
        const q = i * 3;
        for (let c = 0; c < 3; c++) V[q + c] += vs * ((V[q - 3 + c] + V[q + 3 + c]) / 2 - V[q + c]);
      }
  }
  link(i, j, L, mode = 0) {
    const { X, W } = this,
      a = i * 3,
      b = j * 3,
      wa = W[i],
      wb = W[j],
      ws = wa + wb;
    if (!ws) return;
    const dx = X[b] - X[a],
      dy = X[b + 1] - X[a + 1],
      dz = X[b + 2] - X[a + 2],
      d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
    if ((mode === 1 && d >= L) || (mode === 2 && d <= L)) return;
    const f = (d - L) / d / ws;
    X[a] += dx * f * wa;
    X[a + 1] += dy * f * wa;
    X[a + 2] += dz * f * wa;
    X[b] -= dx * f * wb;
    X[b + 1] -= dy * f * wb;
    X[b + 2] -= dz * f * wb;
  }
  stretch(l) {
    for (let i = 0; i < this.n; i++) this.link(i, i + 1, l);
    for (let i = this.n - 1; i >= 0; i--) this.link(i, i + 1, l);
  }
  /*                                                                */
  reach(slack = 1.01) {
    const { n, W, l } = this;
    if (!W[0]) for (let i = 2; i <= n; i++) if (W[i]) this.link(0, i, i * l * slack, 2);
    if (!W[n]) for (let i = n - 2; i >= 0; i--) if (W[i]) this.link(n, i, (n - i) * l * slack, 2);
  }
  collide(C, hull) {
    const { n, X, W, radius } = this;
    for (let i = 0; i <= n; i++) {
      if (!W[i]) continue;
      if (C && C.length) pushOut(X, i * 3, C, radius);
      if (hull) hull(X, i * 3, radius);
    }
    if (C && C.length) for (let i = 0; i < n; i++) pushSeg(X, W, i, C, radius);
  }
  length() {
    let L = 0;
    const X = this.X;
    for (let i = 0; i < this.n * 3; i += 3) L += Math.hypot(X[i + 3] - X[i], X[i + 4] - X[i + 1], X[i + 5] - X[i + 2]);
    return L;
  }
}

/*                                                     */
export function arcHeight(L, D) {
  if (D >= L) return 0;
  const r = Math.max(0.02, D / L);
  let lo = 1e-4,
    hi = Math.PI * 1.9;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (Math.sin(m) / m > r) lo = m;
    else hi = m;
  }
  const th = (lo + hi) / 2;
  return (L / (2 * th)) * (1 - Math.cos(th));
}
