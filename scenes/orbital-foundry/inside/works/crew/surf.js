export class Surf {
  constructor(na) {
    this.na = na;
    this.P = [];
    this.A = [];
    this.T = [];
    this.L = [];
    this.G = [];
  }
  get n() {
    return this.P.length / 3;
  }
  v(p, a) {
    this.P.push(p[0], p[1], p[2]);
    for (let k = 0; k < this.na; k++) this.A.push(a[k] || 0);
    return this.P.length / 3 - 1;
  }
  p(i) {
    return [this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2]];
  }
  a(i, k) {
    return this.A[i * this.na + k];
  }
  tri(a, b, c, l = 0, g = 0) {
    this.T.push(a, b, c);
    this.L.push(l);
    this.G.push(g);
  }
  quad(a, b, c, d, l = 0, g = 0, alt = false) {
    if (alt) {
      this.tri(a, b, d, l, g);
      this.tri(b, c, d, l, g);
    } else {
      this.tri(a, b, c, l, g);
      this.tri(a, c, d, l, g);
    }
  }
  /*                                                                                                          */
  cut(f, label, sel) {
    const n = this.n,
      F = new Float32Array(n).fill(NaN),
      val = (i) => {
        let v = F[i];
        if (v !== v) {
          v = f(i);
          if (Math.abs(v) < 1e-5) v = 1e-5;
          F[i] = v;
        }
        return v;
      };
    const E = new Map(),
      na = this.na;
    const mid = (a, b) => {
      const k = a < b ? a * 1e6 + b : b * 1e6 + a;
      let m = E.get(k);
      if (m !== undefined) return m;
      let t = F[a] / (F[a] - F[b]);
      t = Math.min(0.97, Math.max(0.03, t));
      m = this.v(
        [0, 1, 2].map((c) => this.P[a * 3 + c] + (this.P[b * 3 + c] - this.P[a * 3 + c]) * t),
        Array.from({ length: na }, (_, c) => this.A[a * na + c] + (this.A[b * na + c] - this.A[a * na + c]) * t),
      );
      E.set(k, m);
      return m;
    };
    const T = [],
      L = [],
      G = [];
    const put = (a, b, c, l, g) => {
      T.push(a, b, c);
      L.push(l);
      G.push(g);
    };
    for (let t = 0; t < this.L.length; t++) {
      let a = this.T[t * 3],
        b = this.T[t * 3 + 1],
        c = this.T[t * 3 + 2];
      const l = this.L[t],
        g = this.G[t];
      if (sel && !sel(l, g)) {
        put(a, b, c, l, g);
        continue;
      }
      let fa = val(a) > 0,
        fb = val(b) > 0,
        fc = val(c) > 0;
      if (fa === fb && fb === fc) {
        put(a, b, c, fa ? label : l, g);
        continue;
      }
      if (fa === fb) [a, b, c, fa, fb, fc] = [c, a, b, fc, fa, fb];
      else if (fa === fc) [a, b, c, fa, fb, fc] = [b, c, a, fb, fc, fa];
      const m1 = mid(a, b),
        m2 = mid(a, c),
        la = fa ? label : l,
        lb = fa ? l : label;
      put(a, m1, m2, la, g);
      put(m1, b, c, lb, g);
      put(m1, c, m2, lb, g);
    }
    this.T = T;
    this.L = L;
    this.G = G;
  }
  neighbors() {
    const N = Array.from({ length: this.n }, () => []);
    const add = (a, b) => {
      if (!N[a].includes(b)) N[a].push(b);
    };
    for (let t = 0; t < this.T.length; t += 3) {
      const a = this.T[t],
        b = this.T[t + 1],
        c = this.T[t + 2];
      add(a, b);
      add(b, a);
      add(b, c);
      add(c, b);
      add(c, a);
      add(a, c);
    }
    return N;
  }
  relax(w, iters = 10, k = 0.5, N = this.neighbors()) {
    const P = this.P,
      act = [];
    for (let i = 0; i < this.n; i++) if (w[i] > 0 && N[i].length) act.push(i);
    const tmp = new Float32Array(act.length * 3);
    for (let it = 0; it < iters; it++) {
      act.forEach((i, j) => {
        let x = 0,
          y = 0,
          z = 0;
        for (const q of N[i]) {
          x += P[q * 3];
          y += P[q * 3 + 1];
          z += P[q * 3 + 2];
        }
        const m = N[i].length;
        tmp[j * 3] = x / m;
        tmp[j * 3 + 1] = y / m;
        tmp[j * 3 + 2] = z / m;
      });
      act.forEach((i, j) => {
        const s = k * w[i];
        for (let c = 0; c < 3; c++) P[i * 3 + c] += (tmp[j * 3 + c] - P[i * 3 + c]) * s;
      });
    }
  }
  normals() {
    const P = this.P,
      N = new Float32Array(P.length),
      T = this.T;
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3,
        b = T[t + 1] * 3,
        c = T[t + 2] * 3,
        ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      N[a] += x;
      N[a + 1] += y;
      N[a + 2] += z;
      N[b] += x;
      N[b + 1] += y;
      N[b + 2] += z;
      N[c] += x;
      N[c + 1] += y;
      N[c + 2] += z;
    }
    for (let i = 0; i < N.length; i += 3) {
      const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
      N[i] /= l;
      N[i + 1] /= l;
      N[i + 2] /= l;
    }
    return N;
  }
}
/*                                            */
export class Locator {
  constructor(P, T, cell = 0.03, keep) {
    this.P = P;
    this.T = T;
    this.cell = cell;
    this.G = new Map();
    for (let t = 0; t < T.length; t += 3) {
      if (keep && !keep(t / 3)) continue;
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let k = 0; k < 3; k++)
        for (let c = 0; c < 3; c++) {
          const v = P[T[t + k] * 3 + c];
          if (v < lo[c]) lo[c] = v;
          if (v > hi[c]) hi[c] = v;
        }
      for (let x = Math.floor(lo[0] / cell); x <= Math.floor(hi[0] / cell); x++)
        for (let y = Math.floor(lo[1] / cell); y <= Math.floor(hi[1] / cell); y++)
          for (let z = Math.floor(lo[2] / cell); z <= Math.floor(hi[2] / cell); z++) {
            const key = (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
            let L = this.G.get(key);
            if (!L) this.G.set(key, (L = []));
            L.push(t);
          }
    }
  }
  /*                                        */
  find(q) {
    const c = this.cell,
      cx = Math.floor(q[0] / c),
      cy = Math.floor(q[1] / c),
      cz = Math.floor(q[2] / c),
      P = this.P,
      T = this.T;
    let best = null,
      bd = 1e9;
    for (let r = 1; r <= 6; r++) {
      for (let x = cx - r; x <= cx + r; x++)
        for (let y = cy - r; y <= cy + r; y++)
          for (let z = cz - r; z <= cz + r; z++) {
            if (r > 1 && Math.max(Math.abs(x - cx), Math.abs(y - cy), Math.abs(z - cz)) < r) continue;
            const L = this.G.get((x + 512) * 1048576 + (y + 512) * 1024 + z + 512);
            if (!L) continue;
            for (const t of L) {
              const b = closest(q, P, T[t] * 3, T[t + 1] * 3, T[t + 2] * 3);
              let d = 0;
              const p = [0, 0, 0];
              for (let k = 0; k < 3; k++) {
                p[k] = P[T[t] * 3 + k] * b[0] + P[T[t + 1] * 3 + k] * b[1] + P[T[t + 2] * 3 + k] * b[2];
                d += (p[k] - q[k]) ** 2;
              }
              if (d < bd) {
                bd = d;
                best = { t, b, p };
              }
            }
          }
      if (best && bd < (r * c) ** 2) break;
    }
    if (best) best.d = Math.sqrt(bd);
    return best;
  }
}
function closest(p, P, A, B, C) {
  const ax = P[A],
    ay = P[A + 1],
    az = P[A + 2];
  const abx = P[B] - ax,
    aby = P[B + 1] - ay,
    abz = P[B + 2] - az,
    acx = P[C] - ax,
    acy = P[C + 1] - ay,
    acz = P[C + 2] - az;
  const apx = p[0] - ax,
    apy = p[1] - ay,
    apz = p[2] - az;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return [1, 0, 0];
  const bpx = apx - abx,
    bpy = apy - aby,
    bpz = apz - abz;
  const d3 = abx * bpx + aby * bpy + abz * bpz,
    d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return [0, 1, 0];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return [1 - v, v, 0];
  }
  const cpx = apx - acx,
    cpy = apy - acy,
    cpz = apz - acz;
  const d5 = abx * cpx + aby * cpy + abz * cpz,
    d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return [0, 0, 1];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return [1 - w, 0, w];
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + d5 - d6);
    return [0, 1 - w, w];
  }
  const den = 1 / (va + vb + vc),
    v = vb * den,
    w = vc * den;
  return [1 - v - w, v, w];
}
