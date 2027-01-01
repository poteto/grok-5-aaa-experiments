export const FOLDS = {
  bedN: 3,
  bedAmp: 0.01,
  bedW: 0.5,
  bedGather: 0.12,
  bedAlign: 0.08,
  bedTilt: 1.2,
  bedShade: 0.42,
  bedMid: 0.47,
  seed: 3,
};

const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const rng = (s) => () => {
  s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
  return s / 4294967296;
};
const nrm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const WR = 0.21,
  WK = 0.115 / (0.21 * 0.21);
const ST = 8;

function box(P, o, idx) {
  const c = [0, 0, 0],
    e = [0, 0, 0],
    lo = [0, 0, 0],
    hi = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    const v = [];
    for (let i = 0; i < idx.length; i += 5) v.push(P[o + idx[i] * 3 + a]);
    v.sort((x, y) => x - y);
    const q = (f) => v[Math.floor(f * (v.length - 1))];
    c[a] = q(0.5);
    lo[a] = q(0.06);
    hi[a] = q(0.94);
    e[a] = Math.max(0.02, (hi[a] - lo[a]) / 2);
  }
  return { c, e, lo, hi };
}

export function makeFolds(K, opt = {}, light) {
  const O = { ...FOLDS, ...opt },
    F = K.food,
    D = K.drive,
    N = F.N,
    C = N * 3,
    P = F.P;
  const isN = (b) => b.kind === 0 && b.rails === 1 && b.n >= 2;
  const list = F.bodies.filter(isN),
    others = F.bodies.filter((b) => !isN(b) && b.n > 0);
  const nodes = [];
  for (const b of list) for (let i = 0; i < b.n; i++) nodes.push(b.i0 + i);
  const midOf = (b) => b.i0 + ((b.n / b.rails) >> 1) * b.rails;
  const fw = D.fwd || [1, 0, 0],
    sd = [-fw[2], 0, fw[0]];
  const lv = light || [0.45, 1.0, 0.25],
    L = nrm([fw[0] * lv[0] + sd[0] * lv[2], lv[1], fw[2] * lv[0] + sd[2] * lv[2]]);
  const tmp = new Float32Array(ST * Math.max(1, ...list.map((b) => b.n)));
  const smooth = (A, b, r, it, c0 = 0, c1 = ST) => {
    const n = b.n,
      i0 = b.i0;
    for (let k = 0; k < it; k++)
      for (let c = c0; c < c1; c++) {
        let a = 0;
        for (let j = -r; j <= r; j++) a += A[(i0 + cl(j, 0, n - 1)) * ST + c];
        for (let i = 0; i < n; i++) {
          tmp[i] = a / (2 * r + 1);
          a += A[(i0 + Math.min(n - 1, i + r + 1)) * ST + c] - A[(i0 + Math.max(0, i - r)) * ST + c];
        }
        for (let i = 0; i < n; i++) A[(i0 + i) * ST + c] = tmp[i];
      }
  };
  const turnAlong = (b, o, T, k, out, flat) => {
    if (k <= 0 || b.n < 7) return;
    const A = new Float32Array(b.n * 3);
    let ax = 0,
      ay = 0,
      az = 0;
    for (let i = 1; i < b.n; i++) {
      const n = b.i0 + i,
        p = o + n * 3;
      const ex = P[p] - P[p - 3],
        ey = P[p + 1] - P[p - 2],
        ez = P[p + 2] - P[p - 1],
        l = Math.hypot(ex, ey, ez) || 1e-4;
      let tx = T[n * 3],
        ty = T[n * 3 + 1],
        tz = T[n * 3 + 2];
      if (ex * tx + ey * ty + ez * tz < 0) {
        tx = -tx;
        ty = -ty;
        tz = -tz;
      }
      const mx = ex / l + (tx - ex / l) * k,
        my = ey / l + (ty - ey / l) * k,
        mz = ez / l + (tz - ez / l) * k,
        ml = Math.hypot(mx, my, mz) || 1;
      ax += (mx / ml) * l - ex;
      ay += (my / ml) * l - ey;
      az += (mz / ml) * l - ez;
      A[i * 3] = ax;
      A[i * 3 + 1] = ay;
      A[i * 3 + 2] = az;
    }
    const W = 7;
    for (let i = 0; i < b.n; i++)
      for (let a = 0; a < 3; a++) {
        if (flat && a === 1) continue;
        let m = 0;
        for (let j = -W; j <= W; j++) m += A[cl(i + j, 0, b.n - 1) * 3 + a];
        out[(b.i0 + i) * ST + a] += cl(A[i * 3 + a] - m / (2 * W + 1), -0.03, 0.03);
      }
  };
  const arrangeBed = (f, salt, fa = f, fb = f) => {
    const o = f * C,
      B = box(P, o, nodes),
      R = rng(O.seed * 977 + salt),
      rr = (a, b) => a + (b - a) * R();
    const c = [0, 1, 2].map((a) => (B.lo[a] + B.hi[a]) / 2),
      e = B.e,
      M = D.wok(f / F.fps);
    const steel = (x, y, z) => {
      const a = x - M[3],
        b = y - M[7],
        d = z - M[11],
        lx = M[0] * a + M[4] * b + M[8] * d,
        lz = M[2] * a + M[6] * b + M[10] * d,
        ly = WK * Math.min(WR * WR, lx * lx + lz * lz);
      return M[4] * lx + M[5] * ly + M[6] * lz + M[7];
    };
    const S = 10,
      curves = [],
      a0 = O.bedA ?? rr(0, 3.14),
      ux = Math.cos(a0),
      uz = Math.sin(a0),
      rad = Math.max(e[0], e[2]);
    for (let k = 0; k < O.bedN; k++) {
      const off = (((k + 0.5) / O.bedN) * 2 - 1) * 0.95 + rr(-0.1, 0.1),
        half = Math.sqrt(Math.max(0.2, 1.15 - off * off)) * rad * 1.2,
        bow = rr(0.3, 0.55) * rad,
        sk = rr(-0.3, 0.3),
        pts = [];
      for (let i = 0; i <= S; i++) {
        const u = (i / S) * 2 - 1,
          al = u * half,
          ac = off * rad + bow * (0.4 - u * u) + sk * al;
        pts.push([c[0] + ux * al - uz * ac, c[2] + uz * al + ux * ac]);
      }
      curves.push({ pts, k: rr(0.85, 1.15) });
    }
    const LB_ = nrm([L[0] * 1.5 + 0.3, L[1] * 0.6, L[2] * 1.5 + 0.4]);
    const out = new Float32Array(N * ST),
      T = new Float32Array(N * 3),
      vis = new Float32Array(N),
      sp = 0,
      fl = 0;
    const wd = rad * O.bedW,
      iw = 1 / (wd * wd),
      SW = new Float32Array(N);
    const one = (n) => {
      const x = P[o + n * 3],
        y = P[o + n * 3 + 1],
        z = P[o + n * 3 + 2];
      let sw = 0,
        gx = 0,
        gz = 0,
        tx = 0,
        tz = 0,
        t0x = 0,
        t0z = 0;
      for (const C_ of curves) {
        let d1 = 1e9,
          qx = 0,
          qz = 0,
          ex1 = 1,
          ez1 = 0;
        for (let i = 0; i < S; i++) {
          const A = C_.pts[i],
            Bq = C_.pts[i + 1],
            ex = Bq[0] - A[0],
            ez = Bq[1] - A[1],
            t = cl(((x - A[0]) * ex + (z - A[1]) * ez) / (ex * ex + ez * ez));
          const X = A[0] + ex * t,
            Z = A[1] + ez * t,
            d = (x - X) ** 2 + (z - Z) ** 2;
          if (d < d1) {
            d1 = d;
            qx = X;
            qz = Z;
            ex1 = ex;
            ez1 = ez;
          }
        }
        const g = Math.exp(-d1 * iw) * C_.k;
        sw += g;
        gx += (qx - x) * g * iw * wd * 2;
        gz += (qz - z) * g * iw * wd * 2;
        const tl = Math.hypot(ex1, ez1) || 1;
        let ax = ex1 / tl,
          az = ez1 / tl;
        if (ax * t0x + az * t0z < 0) {
          ax = -ax;
          az = -az;
        }
        if (!t0x && !t0z) {
          t0x = ax;
          t0z = az;
        }
        tx += ax * g;
        tz += az * g;
      }
      const above = Math.max(0, y - steel(x, y, z)),
        hgt = cl(above / Math.max(0.03, e[1] * 2)),
        w = n * ST;
      const g = O.bedGather * wd * 0.5;
      out[w] = gx * g + (x - c[0]) * sp;
      out[w + 2] = gz * g + (z - c[2]) * sp;
      SW[n] = sw;
      out[w + 1] = -above * fl;
      out[w + 5] = 0.35 + 0.65 * hgt;
      const nn = nrm([-gx * O.bedTilt + ((x - c[0]) / e[0]) * 0.3, 1, -gz * O.bedTilt + ((z - c[2]) / e[2]) * 0.3]);
      out[w + 4] = dot(nn, LB_) * 0.6 + cl(sw / 1.2) * 0.4;
      out[w + 7] = 1 - sm(0.1, 0.9, sw);
      vis[n] = above + out[w + 1];
      const tl = Math.hypot(tx, tz) || 1;
      T[n * 3] = tx / tl;
      T[n * 3 + 2] = tz / tl;
    };
    for (const n of nodes) one(n);
    for (const b of others) one(midOf(b));
    const sv = [];
    for (let j = 0; j < nodes.length; j += 5) sv.push(SW[nodes[j]]);
    sv.sort((a, b) => a - b);
    const s0 = sv[Math.floor(sv.length * 0.05)],
      s1 = Math.max(s0 + 1e-3, sv[Math.floor(sv.length * 0.95)]);
    const lift = (n) => {
      const w = n * ST;
      out[w + 1] += (cl((SW[n] - s0) / (s1 - s0)) - 0.5) * 2 * O.bedAmp * out[w + 5];
      out[w + 5] = 0;
    };
    for (const n of nodes) lift(n);
    for (const b of others) lift(midOf(b));
    const room = new Float32Array(N).fill(1),
      every = nodes.concat(others.map(midOf));
    for (let g = fa; g <= fb; g += 6) {
      const G = D.wok(g / F.fps),
        q = g * C;
      for (const n of every) {
        const w = n * ST;
        if (out[w + 1] >= 0) continue;
        const a = P[q + n * 3] + out[w] - G[3],
          b = P[q + n * 3 + 1] - G[7],
          d = P[q + n * 3 + 2] + out[w + 2] - G[11];
        const lx = G[0] * a + G[4] * b + G[8] * d,
          ly = G[1] * a + G[5] * b + G[9] * d,
          lz = G[2] * a + G[6] * b + G[10] * d;
        room[n] = Math.min(room[n], Math.max(0, ly - WK * Math.min(WR * WR, lx * lx + lz * lz) - 0.012) * 0.6);
      }
    }
    for (const n of every) if (out[n * ST + 1] < -room[n]) out[n * ST + 1] = -room[n];
    for (const b of list) {
      smooth(out, b, 3, 2, 0, 3);
      smooth(out, b, 2, 1, 4, 8);
      turnAlong(b, o, T, O.bedAlign, out, true);
      smooth(out, b, 2, 1, 0, 3);
    }
    return { out, f, vis };
  };
  const solve = (A, f) => {
    const o = f * C,
      out = Float32Array.from(A.out),
      t = f / F.fps,
      M = D.wok(t),
      LM = D.ladle(t);
    const cup = [0, 1, 2].map((i) => LM[i * 4 + 2] * 0.36 + LM[i * 4 + 3]);
    const clear = (X, Y, Z) => {
      const a = X - LM[3],
        b = Y - LM[7],
        d = Z - LM[11],
        lx = LM[0] * a + LM[4] * b + LM[8] * d,
        ly = LM[1] * a + LM[5] * b + LM[9] * d,
        lz = LM[2] * a + LM[6] * b + LM[10] * d;
      return Math.min(
        Math.hypot(X - cup[0], Y - cup[1], Z - cup[2]) - 0.06,
        Math.hypot(lx, ly, lz - cl(lz, 0.05, 0.31)) - 0.015,
      );
    };
    const fix = (n) => {
      const w = n * ST,
        x = P[o + n * 3],
        y = P[o + n * 3 + 1],
        z = P[o + n * 3 + 2];
      let dx = out[w],
        dy = out[w + 1],
        dz = out[w + 2];
      const lk = sm(0, 0.04, Math.min(clear(x, y, z), clear(x + dx, y + dy, z + dz)));
      dx *= lk;
      dy *= lk;
      dz *= lk;
      const loc = (X, Y, Z) => {
        const a = X - M[3],
          b = Y - M[7],
          d = Z - M[11];
        return [M[0] * a + M[4] * b + M[8] * d, M[1] * a + M[5] * b + M[9] * d, M[2] * a + M[6] * b + M[10] * d];
      };
      const l0 = loc(x, y, z),
        l1 = loc(x + dx, y + dy, z + dz);
      if (l1[1] < 0.3) {
        const r0 = Math.hypot(l0[0], l0[2]),
          r1 = Math.hypot(l1[0], l1[2]);
        if (r1 > r0 && r1 > 0.12) {
          const g = Math.max(r0, 0.12 + 0.045 * (1 - Math.exp(-(r1 - 0.12) / 0.045))) / r1;
          l1[0] *= g;
          l1[2] *= g;
        }
        const s0 = WK * Math.min(WR * WR, r0 * r0),
          r2 = Math.min(WR * WR, l1[0] * l1[0] + l1[2] * l1[2]),
          s1 = WK * r2;
        const h0 = l0[1] - s0;
        l1[1] += s1 - s0;
        l1[1] = Math.max(l1[1], s1 + Math.min(h0, 0.012));
        dx = M[0] * l1[0] + M[1] * l1[1] + M[2] * l1[2] + M[3] - x;
        dy = M[4] * l1[0] + M[5] * l1[1] + M[6] * l1[2] + M[7] - y;
        dz = M[8] * l1[0] + M[9] * l1[1] + M[10] * l1[2] + M[11] - z;
      }
      out[w] = dx;
      out[w + 1] = dy;
      out[w + 2] = dz;
    };
    for (const n of nodes) fix(n);
    for (const b of list) smooth(out, b, 2, 1, 0, 3);
    for (const b of others) fix(midOf(b));
    shade(out, o, A.vis);
    for (const b of others) {
      const m = midOf(b);
      for (let i = b.i0; i < b.i0 + b.n; i++) if (i !== m) out.copyWithin(i * ST, m * ST, m * ST + ST);
    }
    const R4 = new Float32Array(N * 4);
    for (let n = 0; n < N; n++) for (let a = 0; a < 4; a++) R4[n * 4 + a] = out[n * ST + a];
    return R4;
  };
  const G = 24,
    grid = new Float32Array(G * G * G);
  const shade = (out, o, vis) => {
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9;
    for (let j = 0; j < nodes.length; j += 7) {
      const n = nodes[j],
        x = P[o + n * 3] + out[n * ST],
        y = P[o + n * 3 + 1] + out[n * ST + 1],
        z = P[o + n * 3 + 2] + out[n * ST + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const size = Math.min(0.8, Math.max(x1 - x0, y1 - y0, z1 - z0) + 0.06),
      cell = size / G,
      ic = 1 / cell;
    const gx = (x0 + x1) / 2 - size / 2,
      gy = (y0 + y1) / 2 - size / 2,
      gz = (z0 + z1) / 2 - size / 2;
    grid.fill(0);
    const at = (x, y, z) => {
      const i = Math.floor((x - gx) * ic),
        j = Math.floor((y - gy) * ic),
        k = Math.floor((z - gz) * ic);
      return i < 0 || j < 0 || k < 0 || i >= G || j >= G || k >= G ? -1 : i + G * (j + G * k);
    };
    const wn = Math.pow(0.02 / cell, 3);
    for (const n of nodes) {
      const g = at(P[o + n * 3] + out[n * ST], P[o + n * 3 + 1] + out[n * ST + 1], P[o + n * 3 + 2] + out[n * ST + 2]);
      if (g >= 0) grid[g] += wn;
    }
    const samp = (x, y, z) => {
      const u = (x - gx) * ic - 0.5,
        v = (y - gy) * ic - 0.5,
        w = (z - gz) * ic - 0.5,
        i = Math.floor(u),
        j = Math.floor(v),
        k = Math.floor(w);
      if (i < 0 || j < 0 || k < 0 || i >= G - 1 || j >= G - 1 || k >= G - 1) return 0;
      const a = u - i,
        b = v - j,
        c = w - k,
        g = i + G * (j + G * k),
        G2 = G * G;
      const l = (q) =>
        (grid[q] * (1 - a) + grid[q + 1] * a) * (1 - b) + (grid[q + G] * (1 - a) + grid[q + G + 1] * a) * b;
      return l(g) * (1 - c) + l(g + G2) * c;
    };
    const st = 0.012;
    const one = (n) => {
      const w = n * ST,
        x = P[o + n * 3] + out[w],
        y = P[o + n * 3 + 1] + out[w + 1],
        z = P[o + n * 3 + 2] + out[w + 2];
      let s = 0;
      for (let i = 1; i <= 6; i++) s += samp(x + L[0] * st * i, y + L[1] * st * i, z + L[2] * st * i);
      out[w + 3] = s;
    };
    for (const n of nodes) one(n);
    for (const b of others) one(midOf(b));
    const pct = (c, p0, p1) => {
      const v = [];
      for (let j = 0; j < nodes.length; j += 7) v.push(out[nodes[j] * ST + c]);
      v.sort((a, b) => a - b);
      const a0 = v[Math.floor(v.length * p0)];
      return [a0, Math.max(a0 + 1e-3, v[Math.floor(v.length * p1)])];
    };
    const [a0, a1] = pct(3, 0.1, 0.85),
      all = nodes.concat(others.map(midOf));
    const occ = O.occBed ?? 0.25,
      cr = 0.5;
    for (const n of all) {
      const w = n * ST,
        op = 1 - cl((out[w + 3] - a0) / (a1 - a0)),
        l = out[w + 4];
      out[w + 3] = l * (1 - occ + occ * op) * (1 - cr * out[w + 7]);
    }
    const vs = [];
    for (let j = 0; j < nodes.length; j += 7) vs.push(vis[nodes[j]]);
    vs.sort((a, b) => a - b);
    const cut = vs[Math.floor(vs.length * 0.5)];
    const v = [];
    for (let j = 0; j < nodes.length; j += 3) if (vis[nodes[j]] >= cut) v.push(out[nodes[j] * ST + 3]);
    v.sort((a, b) => a - b);
    for (const n of all) {
      const x = out[n * ST + 3];
      let lo = 0,
        hi = v.length;
      while (lo < hi) {
        const md = (lo + hi) >> 1;
        if (v[md] < x) lo = md + 1;
        else hi = md;
      }
      out[n * ST + 3] = lo / v.length;
    }
    for (const b of list) smooth(out, b, 2, 1, 3, 4);
    for (const n of all) {
      const w = n * ST + 3;
      out[w] = cl(O.bedMid + (out[w] - 0.5) * O.bedShade);
    }
  };
  const fr = (t) => cl(Math.round(t * F.fps), 0, F.F - 1),
    end = (F.F - 1) / F.fps,
    f = fr(Math.min(end, 0.8));
  const X = solve(arrangeBed(f, 71, fr(0), fr(end)), f);
  const at = (t, out) => {
    out.set(X);
    return out;
  };
  const still = () => true;
  const spin = (pieces) => (t, out) => {
    for (let i = 0; i < pieces.length; i++) {
      const w = i * 4;
      out[w] = out[w + 1] = out[w + 2] = 0;
      out[w + 3] = 1;
    }
    return out;
  };
  return { N, at, still, spin };
}
