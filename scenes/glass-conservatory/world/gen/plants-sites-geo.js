import {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  anyPerp,
  makeRng,
  UP,
  TAU,
  GOLD,
  clamp,
  mix,
  ss,
  dist,
  noise,
  hash,
  veinPhase,
  leafMat,
} from './plants-flora.js';

export const hdir = (a) => [Math.cos(a), 0, Math.sin(a)];
export const yaw = (d, a) => [d[0] * Math.cos(a) - d[2] * Math.sin(a), d[1], d[0] * Math.sin(a) + d[2] * Math.cos(a)];
export const flat = (d) => {
  const l = Math.hypot(d[0], d[2]);
  return l < 1e-6 ? [1, 0, 0] : [d[0] / l, 0, d[2] / l];
};
const perp = (v, T) => {
  const r = madd(v, T, -dot(v, T));
  return len(r) < 1e-4 ? anyPerp(T) : norm(r);
};
export const col3 = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

export function bez(a, b, c, d, n) {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      s = 1 - t,
      A = s * s * s,
      B = 3 * s * s * t,
      C = 3 * s * t * t,
      D = t * t * t;
    o.push([
      A * a[0] + B * b[0] + C * c[0] + D * d[0],
      A * a[1] + B * b[1] + C * c[1] + D * d[1],
      A * a[2] + B * b[2] + C * c[2] + D * d[2],
    ]);
  }
  return o;
}
function accum(P) {
  const c = [0];
  for (let i = 1; i < P.length; i++) c.push(c[i - 1] + dist(P[i], P[i - 1]));
  return c;
}

export function line(P) {
  const c = accum(P),
    L = c[c.length - 1] || 1e-6,
    n = P.length - 1;
  const at = (s) => {
    const x = clamp(s) * L;
    let i = 0;
    while (i < n - 1 && c[i + 1] < x) i++;
    return mix3(P[i], P[i + 1], clamp((x - c[i]) / (c[i + 1] - c[i] || 1)));
  };
  const tan = (s) => {
    const e = 0.5 / n;
    const t = sub(at(Math.min(1, s + e)), at(Math.max(0, s - e)));
    return len(t) < 1e-9 ? UP : norm(t);
  };
  return { P, L, at, tan, re: (k) => Array.from({ length: k + 1 }, (_, i) => at(i / k)) };
}

export function wander(P, amp, seed, f = 2.5, ends = true) {
  const n = P.length - 1;
  return P.map((p, i) => {
    const t = i / n,
      w = ends ? Math.sin(Math.PI * t) ** 0.8 : ss(0, 0.5, t);
    if (w < 1e-4) return p;
    return [
      p[0] + (noise(t * f, 0.5, seed) - 0.5) * 2 * amp * w,
      p[1] + (noise(t * f, 7.5, seed) - 0.5) * amp * w,
      p[2] + (noise(t * f, 3.5, seed) - 0.5) * 2 * amp * w,
    ];
  });
}

export function node(B, parent, kind, P, o = {}, k = 7) {
  const L = line(P);
  const pts = L.re(k - 1),
    opt = { ...o };
  for (const key of ['w', 'ups'])
    if (typeof opt[key] === 'function') opt[key] = pts.map((_, i) => opt[key](i / (k - 1)));
  return B.node(parent, kind, pts, opt);
}

export function stem(B, m, P, o) {
  const n = P.length,
    seg = o.seg || 6,
    rf = typeof o.r === 'function' ? o.r : (t) => mix(o.r[0], o.r[1], t);
  const base = m.n,
    C = accum(P),
    L = C[n - 1] || 1e-6;
  let T = norm(sub(P[1], P[0]));
  if (len(sub(P[1], P[0])) < 1e-9) T = UP;
  let N = o.side ? perp(o.side, T) : anyPerp(T);
  const rnd = o.rnd ?? 0.5,
    r0 = rf(0);
  if (o.bark) m.ex = o.bark;
  else m.ex = [3, 0.4, rnd, o.tr ?? 0.15];
  for (let i = 0; i < n; i++) {
    const d = sub(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]);
    if (len(d) > 1e-9) T = norm(d);
    N = perp(N, T);
    const Bn = cross(T, N),
      t = C[i] / L,
      r = rf(t),
      p = P[i];
    const c = o.col ? o.col(t) : o.c1 ? mix3(o.c0, o.c1, t) : o.c0;
    const w = mix(o.w0 ?? 0, o.w1 ?? o.w0 ?? 0, t);
    m.col = c;
    m.ao = o.ao ?? 0.95;
    B.w(m, w, 0);
    for (let k = 0; k <= seg; k++) {
      const a = ((k % seg) / seg) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a),
        q = o.bump ? r * o.bump(t, a, C[i]) : r,
        fl = o.squash || 1;
      const dx = N[0] * ca + Bn[0] * sa * fl,
        dy = N[1] * ca + Bn[1] * sa * fl,
        dz = N[2] * ca + Bn[2] * sa * fl;
      if (o.vcol) m.col = o.vcol(c, t, dx, dy, dz, k % seg, C[i]);
      m.v(
        p[0] + dx * q,
        p[1] + dy * q,
        p[2] + dz * q,
        dx,
        dy,
        dz,
        o.bark ? (k / seg) * TAU * r0 : k / seg,
        o.bark ? C[i] : t,
      );
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = base + i * (seg + 1) + k;
      m.quad(a, a + 1, a + seg + 2, a + seg + 1);
    }
  if (o.cap) {
    const e = base + (n - 1) * (seg + 1),
      p = madd(P[n - 1], T, rf(1) * 0.6),
      c = m.v(p[0], p[1], p[2], T[0], T[1], T[2], o.bark ? 0 : 0.5, o.bark ? L : 1);
    for (let k = 0; k < seg; k++) m.tri(e + k, e + k + 1, c);
  }
}

let BUF = new Float32Array(3 * 4096),
  COL = new Float32Array(5 * 4096);
function ensure(n) {
  if (BUF.length < n * 3) {
    BUF = new Float32Array(n * 6);
    COL = new Float32Array(n * 10);
  }
}
function emitGrid(B, m, nu, nv, uvf, w0, w1, fl, skip) {
  const W = nu + 1,
    b = m.n,
    P = BUF,
    C = COL;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const q = j * W + i,
        o = q * 3;
      const l = (j * W + Math.max(0, i - 1)) * 3,
        r = (j * W + Math.min(nu, i + 1)) * 3,
        d = (Math.max(0, j - 1) * W + i) * 3,
        u = (Math.min(nv, j + 1) * W + i) * 3;
      const ax = P[r] - P[l],
        ay = P[r + 1] - P[l + 1],
        az = P[r + 2] - P[l + 2],
        bx = P[u] - P[d],
        by = P[u + 1] - P[d + 1],
        bz = P[u + 2] - P[d + 2];
      let nx = ay * bz - az * by,
        ny = az * bx - ax * bz,
        nz = ax * by - ay * bx;
      const nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-14) {
        nx = 0;
        ny = 1;
        nz = 0;
      } else {
        nx /= nl;
        ny /= nl;
        nz /= nl;
      }
      const c = q * 5,
        [tu, tv] = uvf(i, j),
        id = m.v(P[o], P[o + 1], P[o + 2], nx, ny, nz, tu, tv),
        D = m.d,
        e = id * 20;
      D[e + 8] = C[c];
      D[e + 9] = C[c + 1];
      D[e + 10] = C[c + 2];
      D[e + 11] = C[c + 3];
      const t = C[c + 4];
      D[e + 12] = clamp(w0 + (w1 - w0) * t);
      D[e + 14] = clamp(fl * t) * 0.6;
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      if (skip && skip(i, j)) continue;
      const a = b + j * W + i,
        c = a + W;
      m.tri(a, a + 1, c + 1);
      m.tri(a, c + 1, c);
    }
  return b;
}

export function spine(p, dir, L, n, el, turn) {
  const az = Math.atan2(dir[2], dir[0]),
    P = [p.slice()],
    ds = L / n;
  let x = p[0],
    y = p[1],
    z = p[2];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n,
      e = el(t),
      a = az + (turn ? turn(t) : 0),
      c = Math.cos(e);
    x += Math.cos(a) * c * ds;
    y += Math.sin(e) * ds;
    z += Math.sin(a) * c * ds;
    P.push([x, y, z]);
  }
  return P;
}

const bp = (a, b) => {
  const pk = a / (a + b),
    n = pk ** a * (1 - pk) ** b;
  return (t) => {
    t = clamp(t, 0, 1);
    return t <= 0 || t >= 1 ? 0 : (t ** a * (1 - t) ** b) / n;
  };
};
export const SHAPE = {
  lance: bp(0.6, 1.0),
  oval: bp(0.55, 0.75),
  ovate: bp(0.42, 0.95),
  acuminate:
    (f, k = 0.5) =>
    (t) => {
      const w = f(t),
        s = ss(0.55, 1, t);
      return w * (1 - k * Math.sin(s * Math.PI) * 0.55);
    },
};

export function bladeShape(o) {
  const L = line(o.P),
    len_ = L.L,
    rnd = o.rnd ?? 0.5,
    up0 = o.up || UP;
  const K = 24,
    F = [];
  let up = up0;
  for (let i = 0; i <= K; i++) {
    const t = i / K,
      T = L.tan(t);
    let N = perp(typeof o.up === 'function' ? o.up(t) : o.follow ? up : up0, T);
    up = N;
    const a = (o.roll || 0) + (o.twist || 0) * t;
    if (a) N = rotateAxis(N, T, a);
    F.push({ p: L.at(t), T, N });
  }
  const T0 = F[0].T,
    fr = (t) => {
      if (t <= 0) {
        const f = F[0];
        return { p: madd(f.p, T0, t * len_), T: f.T, N: f.N };
      }
      const x = Math.min(t, 1) * K,
        i = Math.min(K - 1, x | 0),
        u = x - i,
        a = F[i],
        b = F[i + 1];
      return { p: mix3(a.p, b.p, u), T: norm(mix3(a.T, b.T, u)), N: norm(mix3(a.N, b.N, u)) };
    };
  const shape = o.shape || SHAPE.oval,
    cup = o.cup ?? 0.2,
    cf = Math.sin(cup) / Math.cos(cup),
    cosc = Math.cos(cup),
    asym = o.asym ?? 0.05,
    lobe = o.lobe || 0;
  const groove = o.groove ?? 0.03,
    quilt = o.quilt ?? 0.025,
    wave = o.wave ?? 0.06,
    wf = o.wf ?? 2.2,
    ph = rnd * 40,
    edge = o.edge || 0,
    bulge = o.bulge ?? 0.3;
  const wid = (t, s) => {
    const w =
      shape(clamp(t)) *
      o.W *
      (1 + asym * s) *
      (o.wob === 0 ? 1 : 1 + (o.wob ?? 0.04) * (noise(t * 3 + s * 9, ph) - 0.5));
    return w;
  };
  const height = (t, u, s, w) => {
    const tv = clamp(t),
      x = u * w,
      ck = o.cupAt ? o.cupAt(tv) : 1,
      wn = w / o.W;
    let h = x * cf * ck * (1 + bulge * 0.5 - bulge * 0.5 * u);
    h -= groove * o.W * Math.exp(-((x / (o.W * 0.09)) ** 2)) * (1 - 0.6 * tv) * Math.min(1, wn * 3);
    if (quilt) {
      const v = veinPhase(tv, u, rnd) + 0.12 * (noise(u * 2.5 + s * 5, tv * 6, 17) - 0.5),
        f = v - Math.floor(v),
        q = Math.sin(f * Math.PI),
        qa = 0.35 + 1.1 * hash(Math.floor(v), s + 3, (rnd * 1e4) | 0);
      h +=
        quilt *
        qa *
        o.W *
        q *
        q *
        q *
        ss(0.04, 0.3, u) *
        (1 - 0.8 * ss(0.7, 1, u)) *
        Math.min(1, wn * 1.6) *
        (o.mode === 0 || o.mode === 3 || o.mode === 4 ? 0 : 1);
    }
    if (wave)
      h +=
        wave *
        o.W *
        u *
        u *
        Math.min(1, wn * 1.5) *
        (Math.sin(tv * wf * TAU + ph + s * 1.9) * 0.7 + Math.sin(tv * wf * 2.3 * TAU + ph * 1.7 + s) * 0.3);
    if (edge) h += edge * o.W * ss(0.5, 1, u) * wn;
    if (o.sec) h += o.sec(tv, u, s) * o.W * Math.min(1, 0.3 + wn);
    return h;
  };
  const at = (t, u, s = 1) => {
    const w = wid(t, s);
    let tt = t;
    if (lobe && t < 0.5)
      tt = t - lobe * (Math.sin(Math.min(1, u / 0.75) * 1.5708) ** 1.5 - 0.25 * ss(0.75, 1, u)) * (1 - ss(0, 0.55, t));
    if (o.sweep) tt -= o.sweep * u * (1 - clamp(t)) * 0.5;
    const f = fr(tt),
      S = cross(f.T, f.N),
      x = Math.max(u * w, u * 0.0004) * cosc * s,
      h = height(tt, u, s, w);
    return [f.p[0] + S[0] * x + f.N[0] * h, f.p[1] + S[1] * x + f.N[1] * h, f.p[2] + S[2] * x + f.N[2] * h];
  };
  return {
    L: len_,
    len: len_,
    fr,
    wid,
    at,
    height,
    up: fr(0.5).N,
    ups: (t) => fr(t).N,
    half: (t) => 0.5 * (wid(t, 1) + wid(t, -1)) * cosc,
    o,
    rnd,
    probe: () =>
      [0.2, 0.5, 0.8]
        .flatMap((t) => [at(t, 0.95, 1), at(t, 0.95, -1), at(t, 0.5, 1), at(t, 0.5, -1)])
        .concat([L.at(1), L.at(0.5)]),
  };
}

export function blade(B, o, D = bladeShape(o)) {
  const m = o.m || B.leaf,
    nv = o.nv || 40,
    h = o.nu || 16,
    nu = h * 2,
    mode = o.mode ?? 1,
    rnd = D.rnd,
    col = o.col,
    age = o.age ?? 0.45;
  ensure((nu + 1) * (nv + 1));
  B.organ();
  leafMat(m, col, mode, o.dmg || 0, age, rnd, o.tr ?? 0.6);
  B.w(m, o.w0 ?? 0.3, 0);
  const UV = new Float32Array((nu + 1) * (nv + 1) * 2),
    ribc = o.ribc || [col[0] * 1.7 + 0.015, col[1] * 1.45 + 0.015, col[2] * 1.3 + 0.005],
    vein = o.vein ?? (mode === 1 ? 0.35 : 0);
  const shear = o.shear ?? (mode === 1 && nv >= 18 ? 0.6 : 0),
    cu = [];
  for (let i = 0; i <= nu; i++) {
    const s = (i - h) / h;
    cu.push(Math.sign(s) * (nv >= 18 ? Math.abs(s) ** 1.15 : Math.abs(s)));
  }
  const seed = (rnd * 977) | 0;
  for (let j = 0; j <= nv; j++) {
    const t0 = j / nv;
    for (let i = 0; i <= nu; i++) {
      const c = cu[i],
        u = Math.abs(c),
        s = c < 0 ? -1 : 1;
      let t = t0;
      if (shear) t = t0 + ((shear * (2.2 * u + 0.8 * u * u)) / 9) * Math.sin(Math.PI * t0) * 1.0;
      let p = D.at(t, u, s);
      if (o.serr && u > 0.9) {
        const k = j & 1 ? 1 : 1 - o.serr;
        p = D.at(t, u * k, s);
      }
      const q = j * (nu + 1) + i;
      BUF[q * 3] = p[0];
      BUF[q * 3 + 1] = p[1];
      BUF[q * 3 + 2] = p[2];
      UV[q * 2] = 0.5 + 0.5 * c;
      UV[q * 2 + 1] = t;
      let r = col[0],
        g = col[1],
        b = col[2],
        ao = 0.92 + 0.08 * ss(0, 0.35, t);
      if (o.paint) {
        const pc = o.paint(t, u, s, col);
        r = pc[0];
        g = pc[1];
        b = pc[2];
      } else if (nv >= 12) {
        const nz = noise(t * 4 + c * 1.5, c * 2.5, seed) - 0.5,
          k = 0.92 + 0.16 * (nz + 0.5) * 0.9 + 0.08 * u,
          warm = ss(0.3, 1, t * 0.6 + u * 0.5) * (0.1 + age * 0.25);
        r *= k * (1 + warm);
        g *= k;
        b *= k * (1 - warm * 0.5);
        const v = veinPhase(t, u, rnd),
          dv = Math.abs(v - Math.round(v)),
          vv = vein * (nv >= 36 ? Math.max(0, 1 - dv * 5) : 0) * (1 - u * 0.8),
          mr = (o.mrtint ?? (mode < 3 ? 0.6 : 0)) * Math.exp(-((u / 0.06) ** 2)) * (1 - t * 0.7),
          mm = clamp(Math.max(vv, mr));
        r = mix(r, ribc[0], mm);
        g = mix(g, ribc[1], mm);
        b = mix(b, ribc[2], mm);
        ao -= 0.06 * (1 - ss(0, 0.25, u));
      }
      const e = q * 5;
      COL[e] = r;
      COL[e + 1] = g;
      COL[e + 2] = b;
      COL[e + 3] = ao;
      COL[e + 4] = t;
    }
  }
  D.v0 = emitGrid(
    B,
    m,
    nu,
    nv,
    (i, j) => {
      const q = (j * (nu + 1) + i) * 2;
      return [UV[q], UV[q + 1]];
    },
    o.w0 ?? 0.3,
    o.w1 ?? 0.45,
    o.fl ?? 0.5,
    o.skip,
  );
  D.v1 = m.n;
  if (o.rib) {
    const rr = o.rib === true ? D.L * 0.014 : o.rib,
      n = clamp(Math.round(nv / 2), 4, 30),
      top = o.ribTop ?? 0.35,
      P = [];
    const rad = (t) => rr * (1 - 0.88 * (t / 0.93) ** 0.9);
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * 0.93,
        f = D.fr(t),
        r = rad(t);
      P.push(madd(D.at(t, 0), f.N, -r * (1 - top)));
    }
    const f0 = D.fr(0);
    if (!o.noExt) P[0] = madd(madd(D.at(0, 0), f0.T, -rr * 1.5), f0.N, -rr * 0.3);
    stem(B, m, P, {
      r: (t) => rad(t * 0.93),
      seg: o.ribSeg || 6,
      side: f0.N,
      squash: 1.15,
      c0: ribc,
      c1: ribc,
      vcol: o.keel
        ? (c, t, dx, dy, dz) => {
            const k = dx * f0.N[0] + dy * f0.N[1] + dz * f0.N[2];
            return mix3(o.keel, c, ss(0.6, 0.95, k));
          }
        : null,
      w0: o.w0 ?? 0.3,
      w1: o.w1 ?? 0.45,
      rnd,
      tr: 0.35,
    });
  }
  return D;
}

function rings(m, rows, K, inward, tip) {
  const g = m.n,
    J = tip ? rows.length - 1 : rows.length,
    put = (q, u) => {
      m.col = q[1];
      m.ao = q[2];
      m.v(q[0][0], q[0][1], q[0][2], 0, 1, 0, u, q[3]);
    },
    id = (j, k) => g + j * K + (k % K),
    T = inward ? (a, b, c) => m.tri(a, c, b) : (a, b, c) => m.tri(a, b, c);
  for (let j = 0; j < J; j++) for (let k = 0; k < K; k++) put(rows[j][k], 0.5 + 0.5 * Math.sin((k / K) * TAU * 2));
  for (let j = 0; j < J - 1; j++)
    for (let k = 0; k < K; k++) {
      T(id(j, k), id(j, k + 1), id(j + 1, k + 1));
      T(id(j, k), id(j + 1, k + 1), id(j + 1, k));
    }
  if (tip) {
    const c = m.n;
    put(rows[J][0], 0.5);
    for (let k = 0; k < K; k++) T(c, id(J - 1, k), id(J - 1, k + 1));
  }
}
function smoothN(m, v0, i0) {
  const D = m.d,
    I = m.idx;
  for (let o = v0 * 20; o < m.n * 20; o += 20) D[o + 3] = D[o + 4] = D[o + 5] = 0;
  for (let t = i0; t < m.ni; t += 3) {
    const a = I[t] * 20,
      b = I[t + 1] * 20,
      c = I[t + 2] * 20,
      ux = D[b] - D[a],
      uy = D[b + 1] - D[a + 1],
      uz = D[b + 2] - D[a + 2],
      wx = D[c] - D[a],
      wy = D[c + 1] - D[a + 1],
      wz = D[c + 2] - D[a + 2],
      nx = uy * wz - uz * wy,
      ny = uz * wx - ux * wz,
      nz = ux * wy - uy * wx;
    for (let e = 0; e < 3; e++) {
      const o = I[t + e] * 20;
      D[o + 3] += nx;
      D[o + 4] += ny;
      D[o + 5] += nz;
    }
  }
  for (let o = v0 * 20; o < m.n * 20; o += 20) {
    const l = Math.hypot(D[o + 3], D[o + 4], D[o + 5]);
    if (l < 1e-16) {
      D[o + 3] = D[o + 5] = 0;
      D[o + 4] = 1;
    } else {
      D[o + 3] /= l;
      D[o + 4] /= l;
      D[o + 5] /= l;
    }
  }
}
const ramp = (S, x) => {
  let i = 1;
  while (i < S.length - 1 && x > S[i][0]) i++;
  return mix3(S[i - 1][1], S[i][1], clamp((x - S[i - 1][0]) / (S[i][0] - S[i - 1][0])));
};

export function umbel(B, top, up, R, o) {
  const m = B.leaf,
    w = o.w ?? 0.6,
    base = madd(top, up, -R * 0.6),
    A = perp([1, 0, 0.3], up),
    C = cross(up, A),
    pal = o.pal;
  const seed = (B.rng() * 1e9) | 0;
  for (let i = 1; i < (o.spent ?? 1); i++) B.rng();
  const r = makeRng(seed),
    Z = [0, 0, 1],
    tmax = 1.18,
    ph = r() * TAU,
    ph2 = r() * TAU,
    gap = 0.012,
    dir = (t, a) => [Math.sin(t) * Math.cos(a), Math.sin(t) * Math.sin(a), Math.cos(t)];
  const F = [{ d: Z, k: 0.55, w: 0 }];
  for (const [c, q, k] of [
    [5, 0.4, 1.0],
    [6, 0.74, 1.08],
    [8, 1, 1.14],
  ]) {
    const a0 = r() * TAU;
    for (let i = 0; i < c; i++)
      F.push({
        d: dir(tmax * (q + r.range(-0.08, 0.08)), a0 + ((i + r.range(-0.18, 0.18)) / c) * TAU),
        k: k * r.range(0.88, 1.1),
        w: q,
      });
  }
  F[F.length - 1 - Math.floor(r() * 6)].k = 0.78;
  F[7 + Math.floor(r() * 4)].k *= 1.15;
  for (let it = 0; it < 30; it++) {
    const mv = F.map(() => [0, 0, 0]);
    for (let i = 0; i < F.length; i++)
      for (let j = i + 1; j < F.length; j++) {
        const e = sub(F[i].d, F[j].d),
          l = len(e),
          want = 0.31 * (F[i].k + F[j].k);
        if (l >= want) continue;
        const push = scale(e, ((want - l) / l) * 0.2);
        mv[i] = add(mv[i], push);
        mv[j] = sub(mv[j], push);
      }
    for (let i = 1; i < F.length; i++) {
      const d = norm(add(F[i].d, mv[i]));
      F[i].d = Math.acos(clamp(d[2], -1, 1)) > tmax * 1.08 ? dir(tmax * 1.08, Math.atan2(d[1], d[0])) : d;
    }
  }
  const parts = [],
    topZ = 1;
  F.forEach((f, i) => {
    const D0 = f.d,
      u = clamp(Math.acos(clamp(D0[2], -1, 1)) / tmax),
      az = Math.atan2(D0[1], D0[0]);
    const age = i ? clamp(mix(-0.3, 1.05, u) + 0.13 * Math.sin(az + ph2) + r.range(-0.1, 0.1)) : 0;
    const planes = [];
    const bound = (e, s) => {
      const mid = norm(mix3(D0, e, s));
      planes.push(norm(madd(D0, mid, -dot(D0, mid))));
    };
    F.forEach((g, j) => {
      if (j !== i && dot(g.d, D0) > 0.2) bound(g.d, f.k / (f.k + g.k));
    });
    if (i) bound(dir(tmax + 0.85, az), 0.5);
    const room = (e, h) => {
      let s = 9;
      for (const nn of planes) {
        const c = dot(e, nn);
        if (c < -1e-4) s = Math.min(s, (h * dot(D0, nn) - gap) / -c);
      }
      return s;
    };
    const X = rotateAxis(i ? perp([0, 0, -1], D0) : dir(Math.PI / 2, ph), D0, r.range(-0.5, 0.5)),
      Y = cross(D0, X),
      E = (a) => [
        X[0] * Math.cos(a) + Y[0] * Math.sin(a),
        X[1] * Math.cos(a) + Y[1] * Math.sin(a),
        X[2] * Math.cos(a) + Y[2] * Math.sin(a),
      ];
    const P = (a, rr, z) => {
      const e = E(a);
      return [D0[0] * z + e[0] * rr, D0[1] * z + e[1] * rr, D0[2] * z + e[2] * rr];
    };
    const h = i
      ? Math.min(
          topZ + 0.03 + 0.15 * u,
          1.0 + (0.06 * Math.sin(az + ph) + 0.04 * Math.sin(az * 3 + ph2)) * u + r.range(-0.045, 0.045),
        )
      : topZ;
    let free = 9;
    for (let k = 0; k < 16; k++) free = Math.min(free, room(E((k / 16) * TAU), h));
    const lim = ramp(pal.limb, age),
      eye = ramp(pal.eye, age),
      young = 1 - ss(0.1, 0.65, age),
      eyeR = mix(0.27, 0.38, young),
      halo = mix3(lim, pal.halo, mix(0.3, 0.7, young)),
      kv = r.range(0.93, 1.06);
    const foot = 0.14,
      rt = Math.min(0.046, free * 0.25),
      tubeC = (z) => mix3(mix3(pal.root, pal.tube, ss(0.2, 0.75, z)), lim, 0.35 * age * ss(0.6, 1, z));
    const budget = Math.min(free * 1.8, 0.5 * f.k),
      neck = h - 0.07,
      isBud = !i || i === 4;
    const rows = [],
      K = isBud ? 16 : 40,
      rnd = r() * 0.98;
    const tube = (z, rr, sp) =>
      rows.push(
        Array.from({ length: K }, (_, k) => {
          const a = sp(k);
          return [
            P(a, Math.max(0.004, Math.min(rr, room(E(a), z))), z),
            tubeC(z),
            mix(0.65, 1, ss(0.2, neck, z)),
            0.25 * ss(foot, neck, z),
          ];
        }),
      );
    if (isBud) {
      const hb = i ? h - r.range(0.04, 0.1) : h,
        rb = Math.min(free * 0.8, 0.1),
        bc = mix3(lim, pal.bud, r.range(0.3, 0.7)),
        sp = (k) => (k / K) * TAU;
      for (const [s, q] of [
        [0, 0.6],
        [0.4, 0.8],
        [0.8, 1],
        [1, 1.1],
      ])
        tube(mix(foot, hb - 0.3, s), rt * q, sp);
      for (const [s, q, c] of [
        [0.3, 0.55, 0.4],
        [0.55, 0.92, 1],
        [0.75, 1, 1],
        [0.9, 0.78, 1],
        [0.98, 0.4, 1],
      ])
        rows.push(
          Array.from({ length: K }, (_, k) => {
            const a = sp(k),
              z = hb - 0.3 + 0.3 * s;
            return [
              P(a, Math.min(room(E(a), z), rb * q * (1 + 0.08 * Math.cos(4 * a))), z),
              col3(mix3(tubeC(z), bc, c), 1 - 0.08 * c * Math.max(0, -Math.cos(4 * a))),
              1,
              0.3 + 0.6 * s,
            ];
          }),
        );
      rows.push([[P(0, 0, hb), bc, 1, 1]]);
      parts.push({ rows, K, inward: false, tip: true, rnd, crown: !i, d: D0 });
      return;
    }
    let best = -1,
      spin = 0;
    for (let c = -3; c <= 3; c++) {
      const ro = c * 0.2;
      let sc = -0.006 * c * c;
      for (let j = 0; j < 4; j++) sc += Math.min(0.5, room(E(ro + (j * TAU) / 4), h));
      if (sc > best) {
        best = sc;
        spin = ro;
      }
    }
    const N = 10,
      L = [1.14, 0.98, 0.9, 1.0].map((s, j) => ({
        s: s * r.range(0.93, 1.07),
        off: r.range(-0.07, 0.07),
        lift: r.range(-0.1, 0.1),
        roll: r.range(-0.1, 0.1),
        notch: j === 2 ? r.range(0.1, 0.22) : r.range(-0.02, 0.06),
        bite: age > 0.45 && r() < 0.15 ? Math.floor(r.range(3, 8)) : -9,
        sh: r.range(-0.05, 0.05),
        wv: r() * 6,
        worn: age > 0.55 && r() < 0.3 ? r.range(0.3, 0.6) : 0,
      }));
    const cup = mix(0.22, 0.02, ss(0, 0.9, age)) + r.range(-0.06, 0.08),
      tl = [r.range(0.05, 0.25), r.range(-0.15, 0.15)],
      S = [],
      fs = budget;
    for (let k = 0; k < K; k++) {
      const j = Math.floor(k / N),
        c = k % N,
        v = (c / N) * 2 - 1,
        q = L[j],
        av = Math.abs(v);
      const g0 = spin + ((k - N / 2) / K) * TAU;
      const a = g0 + q.off * (1 - av) + 0.03 * Math.sin(v * Math.PI);
      let pr =
        (0.5 + 0.5 * (1 - av ** 2.6) ** 0.5) *
        (1 + 0.42 * av * (1 - av)) *
        (1 - q.notch * Math.exp(-(v * v) / 0.06)) *
        (1 + 0.03 * Math.sin(v * 5 + q.wv));
      if (c === q.bite) pr *= 0.88;
      else if (c === q.bite + 1) pr *= 0.95;
      if (!c) pr = 0.5 * (L[j].s + L[(j + 3) % 4].s) * 0.5;
      S.push({ a, g0, v, c, j, pr });
    }
    const mixL = (s, key) => {
      const nb = L[(s.j + (s.v < 0 ? 3 : 1)) % 4];
      return mix(L[s.j][key], nb[key], 0.5 * ss(0.2, 1, Math.abs(s.v)));
    };
    for (const s of S) s.len = fs * s.pr * (s.c ? mixL(s, 's') : 1);
    const zAt = (s, rad, t) => {
      const e = t ** 1.6,
        av = Math.abs(s.v),
        funnel = (h - neck) * Math.max(0, 1 - t / 0.35) ** 1.3;
      return (
        h -
        funnel +
        rad * (tl[0] * Math.cos(s.a) + tl[1] * Math.sin(s.a)) +
        fs * e * (cup + mixL(s, 'lift') + L[s.j].roll * Math.sin(s.v * Math.PI) * 0.8 - 0.08 * av * av)
      );
    };
    const fit = [1, 1, 1, 1];
    for (const s of S)
      for (const t of [0.5, 0.75, 1]) {
        const rad = s.len * t,
          lim2 = room(E(s.a), zAt(s, rad, t));
        if (rad > lim2) fit[s.j] = Math.min(fit[s.j], lim2 / rad);
      }
    L.forEach((q, j) => (q.fit = fit[j]));
    L.forEach((q) => (q.fit = Math.min(q.fit, Math.max(0.6, Math.min(...fit) * 1.22))));
    for (const s of S) {
      s.len *= mixL(s, 'fit');
    }
    for (let pass = 0; pass < 3; pass++)
      for (const s of S)
        for (const t of [0.4, 0.6, 0.8, 1]) {
          const lim2 = room(E(s.a), zAt(s, s.len * t, t));
          if (s.len * t > lim2) s.len = (lim2 / t) * 0.995;
        }
    for (const [s, q] of [
      [0, 0.6],
      [0.4, 0.85],
      [0.8, 1.05],
    ])
      tube(mix(foot, neck, s), rt * q, (k) => S[k].g0);
    for (const t of [0, 0.1, 0.2, 0.3, 0.42, 0.56, 0.72, 0.87, 1])
      rows.push(
        S.map((s) => {
          const a = mix(s.g0, s.a, ss(0.1, 0.7, t)),
            rad = mix(rt * 1.15, s.len, t),
            av = Math.abs(s.v),
            q = L[s.j];
          const b = rad / (fs * 0.95) + 0.05 * av * av * t + mixL(s, 'sh'),
            eR = eyeR;
          let c = mix3(mix3(pal.throat, eye, ss(0.08, 0.17, b)), halo, ss(eR - 0.05, eR + 0.07, b));
          c = mix3(c, lim, ss(eR + 0.03, eR + 0.24, b));
          c = col3(c, kv * (1.03 - 0.08 * av * av * t));
          const wn = mixL(s, 'worn');
          if (wn) c = mix3(c, pal.worn, wn * ss(0.8, 1, t));
          if (!t) c = mix3(tubeC(neck), c, 0.5);
          return [P(a, rad, zAt(s, rad, t)), c, mix(0.75, 1, ss(0.02, 0.35, t)), 0.25 + 0.75 * t];
        }),
      );
    parts.push({ rows, K, inward: true, tip: false, rnd, d: D0 });
  });
  for (const p of parts) {
    if (p.crown) continue;
    let hi = 0;
    for (const row of p.rows)
      for (const [q] of row) hi = Math.max(hi, q[2] - 0.02 - 0.3 * ss(0.2, 0.9, Math.hypot(q[0], q[1])));
    if (hi > topZ) {
      const k = topZ / (topZ + (hi - topZ) / p.d[2]);
      for (const row of p.rows) for (const q of row) q[0] = scale(q[0], k);
    }
  }
  let ext = 0,
    zc = 0;
  for (const p of parts)
    for (const row of p.rows)
      for (const [q] of row) {
        ext = Math.max(ext, Math.hypot(q[0], q[1]));
        if (p.crown) zc = Math.max(zc, q[2]);
      }
  const sx = (R * 1.1) / ext,
    sz = sx * 0.68,
    O = madd(top, up, -zc * sz),
    toW = (q) => [0, 1, 2].map((c) => O[c] + (A[c] * q[0] + C[c] * q[1]) * sx + up[c] * q[2] * sz);
  const rows0 = [
    [Math.min(zc * sz - R * 0.66, -0.25 * sz), 0],
    [-0.1 * sz, 0.6],
    [-0.01 * sz, 0.9],
    [0.08 * sz, 1],
    [0.16 * sz, 0.85],
    [0.22 * sz, 0.5],
  ].map(([z, q], j) =>
    Array.from({ length: 12 }, (_, k) => {
      const a = (k / 12) * TAU,
        rr = j ? q * 0.24 * sx : 0.0022;
      return [
        [0, 1, 2].map((c) => O[c] + (A[c] * Math.cos(a) + C[c] * Math.sin(a)) * rr + up[c] * z),
        mix3(o.green, pal.root, ss(1, 4, j)),
        0.8,
        j / 6,
      ];
    }),
  );
  rows0.push([[madd(O, up, 0.26 * sz), pal.root, 0.8, 1]]);
  parts.unshift({ rows: rows0, K: 12, inward: false, tip: true, hub: true });
  const v0 = m.n,
    i0 = m.ni;
  B.w(m, w, 0);
  for (const p of parts) {
    m.ex = p.hub ? [3, 0.4, 0.5, 0.2] : [4, 0.4, p.rnd, o.tr ?? 0.3];
    rings(m, p.hub ? p.rows : p.rows.map((row) => row.map((q) => [toW(q[0]), q[1], q[2], q[3]])), p.K, p.inward, p.tip);
  }
  smoothN(m, v0, i0);
  m.ao = 1;
  return base;
}
