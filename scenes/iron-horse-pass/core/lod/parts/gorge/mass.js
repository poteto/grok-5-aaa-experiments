//
//
//

const cl = (v, a, b) => (v < a ? a : v > b ? b : v),
  sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const exp2 = (v) => Math.pow(2, v);
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export function rng(s) {
  let a = s >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.r = (x, y) => x + (y - x) * r();
  return r;
}

export function blur(A, w, h, r, n = 2) {
  let a = Float32Array.from(A),
    b = new Float32Array(A.length);
  r = Math.max(1, Math.round(r));
  const k = 1 / (2 * r + 1);
  for (let it = 0; it < n; it++) {
    for (let j = 0; j < h; j++) {
      let s = 0;
      const o = j * w;
      for (let i = -r; i <= r; i++) s += a[o + cl(i, 0, w - 1)];
      for (let i = 0; i < w; i++) {
        b[o + i] = s * k;
        s += a[o + Math.min(w - 1, i + r + 1)] - a[o + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < w; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += b[cl(j, 0, h - 1) * w + i];
      for (let j = 0; j < h; j++) {
        a[j * w + i] = s * k;
        s += b[Math.min(h - 1, j + r + 1) * w + i] - b[Math.max(0, j - r) * w + i];
      }
    }
  }
  return a;
}

//
export function fieldOf(S, c, Wl, px = 0.25) {
  const w = Math.round((c.n - 1) / px),
    h = Math.round(Wl.h / px),
    N = w * h;
  const D = new Float32Array(N),
    vis = new Float32Array(N),
    grow = new Float32Array(N),
    on = new Float32Array(N);
  const ref = (x, y) => {
    x = cl(x, 0, c.n - 1.001);
    y = cl(y, 0, c.ny - 1.001);
    const i = x | 0,
      j = y | 0,
      u = x - i,
      v = y - j,
      k = j * c.n + i,
      r = c.ref;
    return (r[k] * (1 - u) + r[k + 1] * u) * (1 - v) + (r[k + c.n] * (1 - u) + r[k + c.n + 1] * u) * v;
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        x = (i + 0.5) * px,
        y = (j + 0.5) * px,
        ci = Math.round(x);
      D[k] = Math.max(
        0.3,
        ref(x, y) + c.gain * S.at(Wl.u0 + cl(x, 0.15, c.n - 1.15), Wl.v0 + cl(y, 0.15, Wl.h - 0.15), 1),
      );
      const q =
        cl(Math.floor((Wl.v0 + y) / S.px / 2), 0, S.h2 - 1) * S.w2 +
        cl(Math.floor((Wl.u0 + x) / S.px / 2), 0, S.w2 - 1);
      vis[k] = S.streak[q] / 255;
      grow[k] = S.moss[q] / 255;
      const lo = c.span[ci * 2],
        hi = c.span[ci * 2 + 1];
      on[k] = ss(0.5, 3.5, y - lo) * ss(0, 2.5, hi - y) * ss(0.5, 4, Math.min(x, c.n - 1 - x));
    }
  return {
    w,
    h,
    px,
    D,
    vis,
    grow,
    on,
    c,
    Wl,
    H: new Float32Array(N),
    T: new Float32Array(N),
    K: new Float32Array(N),
    C: new Float32Array(N),
    G: new Float32Array(N),
    U: new Float32Array(N),
    V: new Float32Array(N),
    M: new Float32Array(N),
  };
}

//
function noise(R) {
  const K = Float32Array.from({ length: 4096 }, () => R() * 2 - 1);
  return (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j,
      a = (i & 63) + (j & 63) * 64,
      b = ((i + 1) & 63) + (j & 63) * 64,
      c = (i & 63) + ((j + 1) & 63) * 64,
      d = ((i + 1) & 63) + ((j + 1) & 63) * 64;
    return (K[a] + (K[b] - K[a]) * u) * (1 - v) + (K[c] + (K[d] - K[c]) * u) * v;
  };
}

//
//
//
export function masses(F, R, o, key) {
  const { w, h, px } = F,
    cells = o.cells,
    lean = o.lean ?? 0.12,
    dip = o.dip ?? -0.25,
    asp = o.asp ?? 0.6;
  const n1 = noise(R),
    n2 = noise(R),
    n3 = noise(R),
    wob = o.wob ?? 1.4;
  const C = cells.map(([x, y, z, t, size = 1, ridge = null, t2 = -0.7]) => ({
    x,
    y,
    z,
    t,
    size,
    ridge,
    t2,
    s: o.side ?? (key(x)[0] < 0 ? 1 : -1),
    up: R.r(-0.15, 0.15),
  }));
  F.I = new Float32Array(w * h);
  F.Iu = new Float32Array(w * h);
  const [bx0, by0, bx1, by1] = o.box[0];
  const i0 = Math.max(0, ((bx0 - 8) / px) | 0),
    i1 = Math.min(w, ((bx1 + 8) / px) | 0),
    j0 = Math.max(0, ((by0 - 8) / px) | 0),
    j1 = Math.min(h, ((by1 + 8) / px) | 0);
  for (let j = j0; j < j1; j++)
    for (let i = i0; i < i1; i++) {
      const k = j * w + i,
        x = (i + 0.5) * px,
        y = (j + 0.5) * px;
      const qx = x + wob * n1(x / 10, y / 10) + 0.4 * wob * n2(x / 2.8, y / 2.8),
        qy = y + wob * n1(x / 10 + 20, y / 10 + 7) + 0.4 * wob * n2(x / 2.8 + 9, y / 2.8);
      let b = 0,
        d0 = 1e9;
      for (let c = 0; c < C.length; c++) {
        const q = C[c],
          dy = qy - q.y,
          dx = qx - q.x - lean * dy,
          ey = (dy - dip * dx) * asp;
        const d = (dx * dx + ey * ey) / (q.size * q.size);
        if (d < d0) {
          d0 = d;
          b = c;
        }
      }
      const q = C[b],
        lx = x - q.x,
        ly = y - q.y;
      let t = q.t,
        z = q.z + cl(t * q.s * lx * 0.2, -1.2, 1.2);
      if (q.ridge !== null) {
        const s = (lx - lean * ly) * q.s - q.ridge + 0.7 * n3(y / 6, b * 3.1);
        if (s > 0) {
          t = q.t2;
          z -= Math.min(3, s * 0.4);
        }
      }
      F.G[k] = z;
      F.M[k] = t;
      F.U[k] = t * q.s * 0.6;
      F.V[k] = -q.up - t * 0.15;
      if (o.inner && b === o.inner.cell) {
        //
        //
        const I = o.inner,
          a = lx - lean * 1.5 * ly + 1.4 * n3(y / 7, 40) + 0.3 * n3(y / 2, 41),
          e = ly - dip * lx + 0.8 * n3(x / 6, 44) + 0.25 * n3(x / 2, 45);
        const row = Math.floor(e / I.h),
          fe = e / I.h - row,
          a2 = a + row * 2.3 + 1.5 * n3(row * 1.7, 50),
          col = Math.floor(a2 / I.w),
          fa = (a2 / I.w - col) * (q.s > 0 ? 1 : -1) + (q.s > 0 ? 0 : 1);
        const v = n3(col * 3.3 + 0.5, row * 5.1 + 0.5),
          cut = 0.25 + 0.3 * (v * 0.5 + 0.5);
        let d = fa < cut ? 0.8 + 0.4 * v : -0.4 + 0.3 * v;
        if (fe < 0.14) d -= 0.6;
        else if (fe > 0.86) d += 0.6;
        F.I[k] = d * I.k + 1e-4;
        F.Iu[k] = (fa < cut ? 0.6 : -0.2) * q.s;
      }
    }
  for (const [x0, y0, x1, y1, wd, dp] of o.clefts || []) {
    const ex = x1 - x0,
      ey = y1 - y0,
      L2 = ex * ex + ey * ey,
      L = Math.sqrt(L2),
      pad = wd + 3;
    for (let j = Math.max(0, ((Math.min(y0, y1) - pad) / px) | 0); j < Math.min(h, (Math.max(y0, y1) + pad) / px); j++)
      for (
        let i = Math.max(0, ((Math.min(x0, x1) - pad) / px) | 0);
        i < Math.min(w, (Math.max(x0, x1) + pad) / px);
        i++
      ) {
        const x = (i + 0.5) * px - x0,
          y = (j + 0.5) * px - y0,
          t = (x * ex + y * ey) / L2;
        if (t < 0 || t > 1) continue;
        const g = Math.min(1, Math.sin(t * Math.PI) * 1.8),
          d = Math.abs((x * ey - y * ex) / L + 0.8 * n3((t * L) / 6, x0) + 0.25 * n3((t * L) / 1.8, y0 + 30));
        const c = 1 - ss(wd * 0.5 * g, wd * 0.5 * g + 0.4, d),
          k = j * w + i;
        if (c > F.C[k]) {
          F.G[k] -= (c - F.C[k]) * dp * g;
          F.C[k] = c;
        }
      }
  }
  return C.length;
}

//
//
export function bake(F, key, o = {}) {
  const { w, h, px, H, G, U, V, M } = F,
    N = w * h,
    amp = o.amp ?? 5;
  const room = blur(F.room, w, h, (o.soft ?? 1.5) / px),
    move = blur(F.move, w, h, (o.msoft ?? 2.5) / px);
  const M0 = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const r = room[k];
    M0[k] = cl(G[k] + F.C[k] * 2, -amp, amp);
    G[k] = cl(G[k], -amp - 2, amp) * r;
    U[k] *= r;
    V[k] *= r;
    F.C[k] *= r;
    M[k] *= r;
    F.K[k] = r * (o.form ?? 0.6);
  }
  const Hb = blur(G, w, h, 4 / px),
    lit = blur(F.vis, w, h, 3 / px);
  const gu = U,
    gv = V,
    sun = new Float32Array(N).fill(1),
    cav = new Float32Array(N).fill(1),
    T = new Float32Array(N);
  const reach = o.reach ?? 18,
    sh = o.shadow ?? 0.5,
    oc = o.occ ?? 0.08,
    up = o.up ?? 0.45,
    dn = o.down ?? 0.8,
    dk = o.dark ?? 0.7,
    fl = o.floor ?? 0.6,
    base = o.base || (() => 1);
  //
  for (let i = 1; i < w - 1; i++) {
    const L = key((i + 0.5) * px),
      ly = L[1] + (o.lift ?? 0.3),
      tl = Math.hypot(L[0], ly) || 1,
      ux = L[0] / tl,
      uy = ly / tl,
      rise = cl((Math.max(L[2], 0.2) / tl) * (o.rake ?? 1.2), o.rmin ?? 0.7, o.rmax ?? 1.0);
    for (let j = 1; j < h - 1; j++) {
      const k = j * w + i,
        r = room[k];
      if (r < 0.01) continue;
      let o1 = 0;
      const b1 = G[k];
      for (let d = 0.5; d < reach; d = d * 1.14 + 0.2) {
        const a = Math.round(i + (ux * d) / px),
          b = Math.round(j + (uy * d) / px);
        if (a < 0 || b < 0 || a >= w || b >= h) break;
        const e = (G[b * w + a] - b1 - d * rise - 0.2) / (0.35 + 0.07 * d);
        if (e > o1) {
          o1 = e;
          if (o1 >= 1) {
            o1 = 1;
            break;
          }
        }
      }
      o1 *= r;
      const lf = fl + (1 - fl) * ss(0.15, 0.75, lit[k]);
      sun[k] = 1 - o1 * sh;
      cav[k] = cl(1 - (Hb[k] - G[k]) * oc - F.C[k] * 0.3, 0.5, 1.15);
      const m = M[k] > 0 ? M[k] * up : M[k] * dn * lf;
      T[k] =
        Math.min(m, -dk * lf * o1 + (1 - o1) * 2) - (o.cdark ?? 1.0) * F.C[k] - cl((Hb[k] - G[k]) * 0.06, -0.1, 0.25);
    }
  }
  //
  let s0 = 0,
    s1 = 0;
  const Wt = new Float32Array(N);
  for (let k = 0; k < N; k++)
    if (room[k] > 0.01) {
      const b = base((k % w) * px, ((k / w) | 0) * px) * (0.4 + 0.6 * lit[k]);
      Wt[k] = b;
      s0 += b * room[k];
      s1 += b * room[k] * exp2(T[k]);
    }
  const back = s1 > 0 ? cl(Math.log2(s0 / s1) * (o.hold ?? 1) + (o.gain ?? 0), -1, 1.2) : 0;
  const top = o.top ?? 1.2;
  for (let k = 0; k < N; k++) {
    const cap = top * (1.2 - 0.9 * sat(Wt[k]));
    F.T[k] = exp2(cl(T[k] + back * room[k], -2.2, Math.max(cap, 0.2))) - 1;
  }
  if (o.inner) {
    //
    let m = 0,
      n = 0;
    for (let k = 0; k < N; k++)
      if (F.I[k]) {
        m += F.I[k];
        n++;
      }
    m /= n || 1;
    for (let k = 0; k < N; k++)
      if (F.I[k]) {
        const r = room[k] * (1 - F.C[k]);
        F.T[k] = (1 + F.T[k]) * exp2((F.I[k] - m + (o.inner.bias ?? 0)) * r) - 1;
        gu[k] += F.Iu[k] * r;
      }
  }
  //
  const sink = o.sink ?? 0.7,
    mk = o.mesh ?? 1,
    mm = o.mmove || (() => 1);
  for (let k = 0; k < N; k++)
    M0[k] = (M0[k] < 0 ? M0[k] * sink : M0[k]) * mk * Math.min(move[k], room[k]) * mm((k % w) * px);
  const Hm = blur(M0, w, h, (o.flank ?? 1.5) / px, 2);
  for (let k = 0; k < N; k++) H[k] = Hm[k] * sat(move[k] * 1.5);
  F.gu = gu;
  F.gv = gv;
  F.sun = blur(sun, w, h, 1, 1);
  F.cav = cav;
  F.Hs = H;
  F.rm = room;
  F.T = blur(F.T, w, h, 1, 1);
  F.back = back;
  F.mask = blur(room, w, h, 2 / px, 1).map((v) => sat(v * 5));
  const Q = new Float32Array(N);
  for (let k = w + 1; k < N - w - 1; k++)
    Q[k] = Math.abs(H[k + 1] - H[k - 1]) + Math.abs(H[k + w] - H[k - w]) > 0.4 ? 1 : 0;
  F.fine = blur(Q, w, h, 1 / px, 1).map((v) => (v > 0.02 ? 1 : 0));
  return F;
}
