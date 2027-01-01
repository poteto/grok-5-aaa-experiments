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
  anyPerp,
  makeRng,
  clamp,
  mix,
  ss,
  dist,
  hash,
  TAU,
  spline,
  Mesh,
  X,
  GOLD,
  UP,
  plen,
} from './plants-flora.js';
import { costOf } from './plants-cat.js';
function reserve(m, nv, ni) {
  if (m.n + nv > m.cap) {
    for (; m.n + nv > m.cap;) m.cap *= 2;
    const d = new Float32Array(m.cap * 20);
    (d.set(m.d.subarray(0, m.n * 20)), (m.d = d));
  }
  if (m.ni + ni + 8 > m.idx.length) {
    let c = m.idx.length;
    for (; m.ni + ni + 8 > c;) c *= 2;
    const i = new Uint32Array(c);
    (i.set(m.idx.subarray(0, m.ni)), (m.idx = i));
  }
}
function vert(d, o, x, y, z, nx, ny, nz, u, v, r, g, b, a, w0, w1, w2, w3, e0, e1, e2, e3) {
  ((d[o] = x),
    (d[o + 1] = y),
    (d[o + 2] = z),
    (d[o + 3] = nx),
    (d[o + 4] = ny),
    (d[o + 5] = nz),
    (d[o + 6] = u),
    (d[o + 7] = v),
    (d[o + 8] = r),
    (d[o + 9] = g),
    (d[o + 10] = b),
    (d[o + 11] = a),
    (d[o + 12] = w0),
    (d[o + 13] = w1),
    (d[o + 14] = w2),
    (d[o + 15] = w3),
    (d[o + 16] = e0),
    (d[o + 17] = e1),
    (d[o + 18] = e2),
    (d[o + 19] = e3));
}
const NT = new Float32Array(4096);
for (let i = 0; i < 4096; i++) NT[i] = hash(i, 77, 5);
function n3(x, y, z) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  let fx = x - xi,
    fy = y - yi,
    fz = z - zi;
  ((fx = fx * fx * (3 - 2 * fx)), (fy = fy * fy * (3 - 2 * fy)), (fz = fz * fz * (3 - 2 * fz)));
  const X0 = xi & 15,
    X1 = (xi + 1) & 15,
    Y0 = (yi & 15) << 4,
    Y1 = ((yi + 1) & 15) << 4,
    Z0 = (zi & 15) << 8,
    Z1 = ((zi + 1) & 15) << 8,
    a = NT[X0 | Y0 | Z0],
    b = NT[X1 | Y0 | Z0],
    c = NT[X0 | Y1 | Z0],
    d = NT[X1 | Y1 | Z0],
    e = NT[X0 | Y0 | Z1],
    f = NT[X1 | Y0 | Z1],
    g = NT[X0 | Y1 | Z1],
    h = NT[X1 | Y1 | Z1],
    p = a + (b - a) * fx,
    q = c + (d - c) * fx,
    r = e + (f - e) * fx,
    s = g + (h - g) * fx,
    A = p + (q - p) * fy;
  return A + (r + (s - r) * fy - A) * fz;
}
function even(pts, n, smooth = !0) {
  let src = pts;
  if (smooth && pts.length > 2) {
    const f = spline(pts),
      k = (pts.length - 1) * 6;
    src = [];
    for (let i = 0; i <= k; i++) src.push(f(i / k));
  }
  const acc = [0];
  for (let i = 1; i < src.length; i++) acc.push(acc[i - 1] + dist(src[i], src[i - 1]));
  const L = acc[acc.length - 1],
    out = [];
  let j = 1;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    for (; j < acc.length - 1 && acc[j] < s;) j++;
    const t = clamp((s - acc[j - 1]) / (acc[j] - acc[j - 1] || 1));
    out.push(mix3(src[j - 1], src[j], t));
  }
  return out;
}
function relax(P, it = 2, k = 0.5) {
  for (let n = 0; n < it; n++) {
    let prev = P[0];
    for (let i = 1; i < P.length - 1; i++) {
      const c = P[i],
        nx = P[i + 1];
      ((P[i] = [
        c[0] + ((prev[0] + nx[0]) / 2 - c[0]) * k,
        c[1] + ((prev[1] + nx[1]) / 2 - c[1]) * k,
        c[2] + ((prev[2] + nx[2]) / 2 - c[2]) * k,
      ]),
        (prev = c));
    }
  }
  return P;
}
function limb(m, ctx, pts, R, W, seg, o = {}) {
  const n = pts.length;
  if (n < 2) return;
  reserve(m, n * (seg + 1) + 1, (n - 1) * seg * 6 + seg * 3);
  const d = m.d,
    I = m.idx,
    b0 = m.n,
    st = seg + 1,
    flute = o.flute ?? 0.1,
    nf = o.nFlute ?? 4,
    tw = o.twist ?? 2,
    gn = o.gnarl ?? 0.12,
    sd = (o.seed ?? 0) * 37.1,
    sc = ctx.u,
    style = ctx.style,
    col = o.col || ctx.bark,
    rnd = (sd * 0.731) % 1,
    mossK = o.moss ?? ctx.moss,
    wet = ctx.wet,
    knots = o.knots || [],
    occ = o.occ,
    sidx = o.id ?? -1;
  let L = 0,
    T = norm(sub(pts[1], pts[0]));
  len(T) < 0.5 && (T = [0, 1, 0]);
  let A = anyPerp(T),
    Cp = null;
  const circ = TAU * Math.max(R[0], R[n >> 1]),
    ph = ctx.phase,
    stiff = ctx.stiff;
  for (let i = 0; i < n; i++) {
    const p = pts[i],
      t = i / (n - 1),
      rr = R[i];
    let T2 = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    len(T2) > 0.5 && (T = T2);
    let C;
    if (o.axis) {
      let want = o.axis(i, T);
      i && (want = add(Cp, scale(norm(want), 0.25)));
      let c = madd(want, T, -dot(want, T));
      (len(c) < 0.001 && (c = cross(T, A)), (Cp = C = norm(c)), (A = cross(C, T)));
    } else {
      let a2 = madd(A, T, -dot(A, T));
      ((A = len(a2) < 1e-4 ? anyPerp(T) : norm(a2)), (C = cross(T, A)));
    }
    i && (L += dist(p, pts[i - 1]));
    const [ax, ay] = o.aspect ? o.aspect(t, i) : [1, 1],
      Ls = L / sc,
      w = W ? W[i] : 0;
    let swell = 1 + gn * 0.6 * (n3(Ls * 1.3, sd, 3) - 0.5),
      act = null;
    for (let k = 0; k < knots.length; k++) {
      const K = knots[k],
        e = (t - K.t) / K.w;
      e > -2.2 && e < 2.2 && (act || (act = [])).push([K, Math.exp(-e * e) * K.amp]);
    }
    for (let k = 0; k <= seg; k++) {
      const a = ((k % seg) / seg) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a),
        dx = A[0] * ca + C[0] * sa,
        dy = A[1] * ca + C[1] * sa,
        dz = A[2] * ca + C[2] * sa;
      let f = swell,
        groove = 0;
      if (flute) {
        const ph2 = (a / TAU) * nf + Ls * tw * 0.16 + sd + 0.5 * n3(ca * 0.7 + sd, Ls * 0.7, sa * 0.7),
          fr = ph2 - Math.floor(ph2),
          lobe = Math.sin(fr * Math.PI),
          amp = flute * (0.55 + 0.9 * n3(ca + 11, Ls * 1.1 + sd, sa));
        if (((groove = 1 - lobe), (f += amp * (Math.sqrt(lobe) - 0.72) * 1.6), seg >= 20)) {
          const s2 = ph2 * 2 + 0.3 * n3(Ls * 2, sd, ca),
            l2 = Math.sin((s2 - Math.floor(s2)) * Math.PI);
          ((f += amp * 0.25 * (l2 - 0.6)), (groove = Math.max(groove, (1 - l2) * 0.6)));
        }
      }
      if ((gn && (f += gn * (n3(ca * 1.2 + sd, Ls * 1.5, sa * 1.2) - 0.5) * 1.1), act))
        for (let q = 0; q < act.length; q++) {
          const K = act[q][0];
          f += K.a < -50 ? act[q][1] : act[q][1] * Math.max(0, Math.cos(a - K.a)) ** 2;
        }
      const gx = rr * ax * f,
        gy = rr * ay * f,
        x = p[0] + A[0] * ca * gx + C[0] * sa * gy,
        y = p[1] + A[1] * ca * gx + C[1] * sa * gy,
        z = p[2] + A[2] * ca * gx + C[2] * sa * gy,
        X2 = x / sc,
        Y = y / sc,
        Z = z / sc,
        g1 = n3(X2 * 1.4, Y * 1.1, Z * 1.4),
        g2 = n3(X2 * 4.3 + 3, Y * 3.2, Z * 4.3),
        g3 = n3(X2 * 11, Y * 8 + 5, Z * 11);
      let moss =
          mossK *
          clamp(
            ss(0.35, 0.9, dy) * ss(0.38, 0.66, g1) * 1.2 + (1 - ss(0, 1.1 * sc, y - ctx.y0)) * 0.5 * ss(0.4, 0.7, g1),
          ),
        crev = groove * groove * groove * 0.4 + groove * groove * 0.7 * clamp(flute * 8);
      ((crev = Math.min(1, crev * 1.3)), occ && (crev = Math.max(crev, occ(x, y, z, dx, dy, dz, sidx))));
      let ao = 1 - 0.14 * crev;
      const streak = n3(ca * 2.5 + sd, Ls * 0.9, sa * 2.5),
        patch = ss(0.42, 0.6, g1 * 0.6 + g2 * 0.4) - 0.5;
      let tone2 = 1.2 + 0.5 * (g1 - 0.5) + 0.36 * patch + 0.5 * (g2 - 0.5) + 0.4 * (g3 - 0.5) + 0.7 * (streak - 0.5);
      ((tone2 *= 1 - 0.5 * crev), (ao = clamp(ao, 0.86, 1)), (tone2 = clamp(tone2, 0.42, 1.5)));
      const warm = -patch * 0.3 + (g2 - 0.5) * 0.35 + crev * 0.2;
      let cr = col[0] * tone2 * (1 + warm * 0.5),
        cg = col[1] * tone2,
        cb = col[2] * tone2 * (1 - warm);
      vert(
        d,
        m.n++ * 20,
        x,
        y,
        z,
        dx,
        dy,
        dz,
        (k / seg) * circ,
        L,
        cr,
        cg,
        cb,
        ao,
        clamp(w),
        ph,
        0,
        stiff,
        style,
        clamp(moss),
        wet,
        rnd,
      );
    }
  }
  let ni = m.ni;
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = b0 + i * st + k,
        c = a + st;
      ((I[ni++] = a), (I[ni++] = a + 1), (I[ni++] = c + 1), (I[ni++] = a), (I[ni++] = c + 1), (I[ni++] = c));
    }
  ((m.ni = ni),
    seg >= 5 && gridNormals(d, b0, n, seg),
    o.cap && capEnd(m, b0 + (n - 1) * st, seg, T, pts[n - 1], R[n - 1]));
}
function capEnd(m, e, seg, T, p, r) {
  const d = m.d,
    c = m.n++;
  d.copyWithin(c * 20, e * 20, e * 20 + 20);
  const o = c * 20;
  ((d[o] = p[0] + T[0] * r * 0.6),
    (d[o + 1] = p[1] + T[1] * r * 0.6),
    (d[o + 2] = p[2] + T[2] * r * 0.6),
    (d[o + 3] = T[0]),
    (d[o + 4] = T[1]),
    (d[o + 5] = T[2]));
  for (let k = 0; k < seg; k++) ((m.idx[m.ni++] = e + k), (m.idx[m.ni++] = e + k + 1), (m.idx[m.ni++] = c));
}
function gridNormals(d, b0, n, seg) {
  const st = seg + 1;
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1),
      i1 = Math.min(n - 1, i + 1);
    for (let k = 0; k < seg; k++) {
      const o2 = (b0 + i * st + k) * 20,
        l = (b0 + i * st + ((k + seg - 1) % seg)) * 20,
        r = (b0 + i * st + ((k + 1) % seg)) * 20,
        u = (b0 + i0 * st + k) * 20,
        v = (b0 + i1 * st + k) * 20,
        ax = d[r] - d[l],
        ay = d[r + 1] - d[l + 1],
        az = d[r + 2] - d[l + 2],
        bx = d[v] - d[u],
        by = d[v + 1] - d[u + 1],
        bz = d[v + 2] - d[u + 2];
      let nx = ay * bz - az * by,
        ny = az * bx - ax * bz,
        nz = ax * by - ay * bx;
      const l2 = Math.hypot(nx, ny, nz);
      l2 < 1e-14 ||
        ((nx /= l2), (ny /= l2), (nz /= l2), nx * d[o2 + 3] + ny * d[o2 + 4] + nz * d[o2 + 5] < 0.2) ||
        ((d[o2 + 3] = nx), (d[o2 + 4] = ny), (d[o2 + 5] = nz));
    }
    const o = (b0 + i * st) * 20,
      e = (b0 + i * st + seg) * 20;
    ((d[e + 3] = d[o + 3]), (d[e + 4] = d[o + 4]), (d[e + 5] = d[o + 5]));
  }
}
function twig(m, ctx, pts, R, W, seg, col, e0 = ctx.style, e1 = 0.05, e2 = ctx.wet, e3 = 0.5, ao = 0.92) {
  let n = pts.length;
  if (n < 2) return;
  const re = R[n - 1];
  if (seg > 4 && re > 0) {
    const sl = dist(pts[n - 2], pts[n - 1]);
    sl > re * 4 &&
      ((pts = pts.slice(0, -1).concat([mix3(pts[n - 1], pts[n - 2], (re * 2.5) / sl), pts[n - 1]])),
      (R = R.concat([re])),
      (W = W.concat([W[n - 1]])),
      n++);
  }
  reserve(m, n * seg + 1, n * seg * 6);
  const d = m.d,
    I = m.idx,
    b0 = m.n;
  let ni = m.ni,
    [ax, ay, az] = [0.3, 0.9, 0.3],
    L = 0;
  const circ = TAU * R[0];
  for (let i = 0; i < n - 1; i++) {
    const p2 = pts[i],
      q = pts[i + 1],
      pp2 = i ? pts[i - 1] : p2;
    let tx2 = q[0] - pp2[0],
      ty2 = q[1] - pp2[1],
      tz2 = q[2] - pp2[2],
      l2 = Math.hypot(tx2, ty2, tz2) || 1;
    ((tx2 /= l2), (ty2 /= l2), (tz2 /= l2));
    let dt = ax * tx2 + ay * ty2 + az * tz2;
    ((ax -= tx2 * dt),
      (ay -= ty2 * dt),
      (az -= tz2 * dt),
      (l2 = Math.hypot(ax, ay, az)),
      l2 < 0.001 && (([ax, ay, az] = anyPerp([tx2, ty2, tz2])), (l2 = 1)),
      (ax /= l2),
      (ay /= l2),
      (az /= l2));
    const cx = ty2 * az - tz2 * ay,
      cy = tz2 * ax - tx2 * az,
      cz = tx2 * ay - ty2 * ax,
      r = R[i],
      w = Math.min(1, W[i]);
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * TAU,
        c2 = Math.cos(a),
        s = Math.sin(a),
        nx = ax * c2 + cx * s,
        ny = ay * c2 + cy * s,
        nz = az * c2 + cz * s;
      vert(
        d,
        m.n++ * 20,
        p2[0] + nx * r,
        p2[1] + ny * r,
        p2[2] + nz * r,
        nx,
        ny,
        nz,
        m === ctx.bm ? (k / seg) * circ : k / seg,
        m === ctx.bm ? L : i / (n - 1),
        col[0],
        col[1],
        col[2],
        ao,
        w,
        ctx.phase,
        0,
        ctx.stiff,
        e0,
        e1,
        e2,
        e3,
      );
    }
    if (((L += dist(p2, q)), i))
      for (let k = 0; k < seg; k++) {
        const a = b0 + (i - 1) * seg + k,
          b = b0 + (i - 1) * seg + ((k + 1) % seg);
        ((I[ni++] = a), (I[ni++] = b), (I[ni++] = b + seg), (I[ni++] = a), (I[ni++] = b + seg), (I[ni++] = a + seg));
      }
  }
  const p = pts[n - 1],
    pp = pts[n - 2],
    c = m.n;
  let tx = p[0] - pp[0],
    ty = p[1] - pp[1],
    tz = p[2] - pp[2];
  const l = Math.hypot(tx, ty, tz) || 1;
  vert(
    d,
    m.n++ * 20,
    p[0],
    p[1],
    p[2],
    tx / l,
    ty / l,
    tz / l,
    m === ctx.bm ? 0 : 0.5,
    m === ctx.bm ? L : 1,
    col[0],
    col[1],
    col[2],
    ao,
    Math.min(1, W[n - 1]),
    ctx.phase,
    0,
    ctx.stiff,
    e0,
    e1,
    e2,
    e3,
  );
  for (let k = 0; k < seg; k++)
    ((I[ni++] = b0 + (n - 2) * seg + k), (I[ni++] = b0 + (n - 2) * seg + ((k + 1) % seg)), (I[ni++] = c));
  m.ni = ni;
}
const CACHE = new Map();
function leafBank(key, spec) {
  let B = CACHE.get(key);
  if (B) return B;
  B = [[], [], [], []];
  const lods = [
    [3, 1],
    [4, 1],
    [6, 1],
    [9, 3],
  ];
  for (let l = 0; l < 4; l++)
    for (let v = 0; v < 10; v++) B[l].push(makeLeaf(spec, lods[l][0], lods[l][1], makeRng(1e3 + v * 31 + l), l));
  return (CACHE.set(key, B), B);
}
function makeLeaf(spec, nv, nh, r, lod) {
  const wid = spec.wid * r.range(0.88, 1.12),
    arch = spec.arch * r.range(0.5, 1.6),
    fold = spec.fold * r.range(0.4, 1.6),
    twist = r.range(-0.7, 0.7) * spec.twist,
    bend = r.range(-0.07, 0.07),
    asym = r.range(-0.08, 0.08),
    wave = spec.wave * r.range(0.3, 1.5),
    wf = r.range(9, 17),
    wp = r() * 6,
    curl = r.range(-0.25, 0.25),
    pk = r.range(-0.06, 0.06),
    cols = nh * 2 + 1,
    V = [],
    idx = [],
    S = [[0, 0, 0, 0]],
    rise = 0.18 + arch * 0.45;
  {
    let y = 0,
      z = 0;
    for (let i = 1; i <= 64; i++) {
      const t = i / 64,
        th = rise - arch * t * 1.6;
      ((y += Math.sin(th) / 64), (z += Math.cos(th) / 64), S.push([bend * Math.sin(t * 2.6), y, z, th]));
    }
  }
  const ts = [
      [0, 0.22, 0.6],
      [0, 0.16, 0.42, 0.7],
      [0, 0.1, 0.25, 0.43, 0.62, 0.8],
    ][lod],
    at2 = (t) => {
      const f = t * 64,
        i = Math.min(63, f | 0),
        k = f - i;
      return S[i].map((v, q) => mix(v, S[i + 1][q], k));
    };
  for (let j = 0; j < nv; j++) {
    const t = ts ? ts[j] : j / nv,
      [sx, sy, sz, th] = at2(t),
      ny = Math.cos(th),
      nz = -Math.sin(th),
      w = wid * spec.shape(t, pk) * [1.12, 1.07, 1.02, 1.02][lod],
      ro = twist * t,
      cr = Math.cos(ro),
      sr = Math.sin(ro);
    for (let i = 0; i < cols; i++) {
      const c = (i - nh) / nh,
        a = Math.abs(c),
        sg = c < 0 ? -1 : 1,
        X2 = c * w * (1 + asym * sg);
      let Y = w * (fold * a * 1.4 - (fold * 0.9 + curl + 0.5) * a * a * 0.8);
      lod >= 2 && (Y += w * wave * Math.sin(t * wf + wp + sg * 1.7) * a * a);
      const xx = X2 * cr - Y * sr,
        yy = X2 * sr + Y * cr;
      (lod < 3 && j === 0 && i !== 1) || V.push(sx + xx, sy + yy * ny, sz + yy * nz, 0, 1, 0, 0.5 + c * 0.5, t);
    }
  }
  {
    const [sx, sy, sz] = at2(1);
    V.push(sx, sy, sz + 0.01, 0, 1, 0, 0.5, 1);
  }
  const sh0 = lod < 3 ? -2 : 0,
    tip = nv * cols + sh0;
  lod < 3 && idx.push(0, 1, 2, 0, 2, 3);
  for (let j = lod < 3 ? 1 : 0; j < nv - 1; j++)
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i + sh0,
        b = a + cols;
      i < nh ? idx.push(a, b, b + 1, a, b + 1, a + 1) : idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  for (let i = 0; i < cols - 1; i++) idx.push(tip - cols + i, tip, tip - cols + i + 1);
  const F = new Float32Array(V),
    N = new Float64Array((F.length / 8) * 3);
  let area = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 8,
      b = idx[t + 1] * 8,
      c = idx[t + 2] * 8,
      ux = F[b] - F[a],
      uy = F[b + 1] - F[a + 1],
      uz = F[b + 2] - F[a + 2],
      vx = F[c] - F[a],
      vy = F[c + 1] - F[a + 1],
      vz = F[c + 2] - F[a + 2],
      nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    area += Math.hypot(nx, ny, nz) / 2;
    for (let q = 0; q < 3; q++) {
      const k = idx[t + q] * 3;
      ((N[k] += nx), (N[k + 1] += ny), (N[k + 2] += nz));
    }
  }
  for (let i = 0; i < N.length / 3; i++) {
    let nx = N[i * 3],
      ny = N[i * 3 + 1],
      nz = N[i * 3 + 2];
    if (lod < 3) {
      const c = F[i * 8 + 6] * 2 - 1,
        v = F[i * 8 + 7] - 0.45,
        k = 0.22 * Math.hypot(nx, ny, nz);
      ((nx += c * k), (nz += v * k * 0.8));
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    ((F[i * 8 + 3] = nx / l), (F[i * 8 + 4] = ny / l), (F[i * 8 + 5] = nz / l));
  }
  return { F, I: new Uint16Array(idx), n: F.length / 8, tris: idx.length / 3, area };
}
function stamp(m, T, px, py, pz, tx, ty, tz, ux, uy, uz, L, Wk, c) {
  let l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
  ((tx /= l), (ty /= l), (tz /= l));
  let sx = uy * tz - uz * ty,
    sy = uz * tx - ux * tz,
    sz = ux * ty - uy * tx;
  ((l = Math.sqrt(sx * sx + sy * sy + sz * sz)),
    l < 0.001 &&
      ((sx = tz), (sy = 0), (sz = -tx), (l = Math.sqrt(sx * sx + sz * sz)), l < 0.001 && ((sx = 1), (l = 1))),
    (sx /= l),
    (sy /= l),
    (sz /= l));
  const nx = ty * sz - tz * sy,
    ny = tz * sx - tx * sz,
    nz = tx * sy - ty * sx,
    F = T.F,
    n = T.n,
    TI = T.I;
  (m.n + n > m.cap || m.ni + TI.length + 8 > m.idx.length) && reserve(m, n, TI.length);
  const d = m.d,
    b0 = m.n,
    Lw = L * Wk,
    cr = c.r,
    cg = c.g,
    cb = c.b,
    ao = c.ao,
    w0 = c.w,
    wk = c.wk,
    ph = c.ph,
    fl = c.fl,
    stf = c.stf,
    e0 = c.e0,
    e1 = c.e1,
    e2 = c.e2,
    e3 = c.e3;
  let bx = 0,
    by = c.by,
    bz = 0;
  const bd = Math.min(0, bx * nx + by * ny + bz * nz);
  ((bx -= nx * bd), (by -= ny * bd), (bz -= nz * bd));
  for (let i = 0, o = b0 * 20, q = 0; i < n; i++, o += 20, q += 8) {
    const x = F[q] * Lw,
      y = F[q + 1] * L,
      z = F[q + 2] * L;
    ((d[o] = px + sx * x + nx * y + tx * z),
      (d[o + 1] = py + sy * x + ny * y + ty * z),
      (d[o + 2] = pz + sz * x + nz * y + tz * z));
    const a = F[q + 3],
      b = F[q + 4],
      e = F[q + 5];
    let mx = sx * a + nx * b + tx * e + bx,
      my = sy * a + ny * b + ty * e + by,
      mz = sx * a + nz * b + tz * e + bz;
    const ml = 1 / Math.sqrt(mx * mx + my * my + mz * mz);
    ((d[o + 3] = mx * ml), (d[o + 4] = my * ml), (d[o + 5] = mz * ml));
    const v = F[q + 7];
    ((d[o + 6] = F[q + 6]), (d[o + 7] = v));
    const g = 0.93 + 0.12 * v;
    ((d[o + 8] = cr * g), (d[o + 9] = cg * g), (d[o + 10] = cb * g), (d[o + 11] = ao));
    const w = w0 + wk * v;
    ((d[o + 12] = w > 1 ? 1 : w),
      (d[o + 13] = ph),
      (d[o + 14] = fl * v),
      (d[o + 15] = stf),
      (d[o + 16] = e0),
      (d[o + 17] = e1),
      (d[o + 18] = e2),
      (d[o + 19] = e3));
  }
  m.n += n;
  const I = m.idx;
  let ni = m.ni;
  for (let i = 0; i < TI.length; i++) I[ni++] = b0 + TI[i];
  m.ni = ni;
}
const SHC = [0.07, 0.06, 0.045];
function spray(m, ctx, sp, tmpl, lod, count, L, fr, r, o) {
  const [ox, oy, oz, ax, ay, az, bx, by, bz, cx, cy, cz] = fr,
    W = (x, y, z) => [
      ox + (ax * x + bx * y + cx * z) * L,
      oy + (ay * x + by * y + cy * z) * L,
      oz + (az * x + bz * y + cz * z) * L,
    ],
    c = o.c,
    shoots = Math.max(2, Math.round(count / 6)),
    per = count / shoots,
    petc = sp.petc,
    fan = o.fan ?? 1;
  let made = 0;
  for (let s = 0; s < shoots; s++) {
    const side = (s + 0.5) / shoots,
      yaw = ((s + 0.5) / shoots - 0.5) * 3 * fan + (r() - 0.5) * 0.35,
      lift = [-0.1, 0.4, 0.1, -0.3][s % 4] + (r() - 0.5) * 0.4,
      ln = r.range(1.7, 2.4) * (1 - 0.25 * Math.abs(side - 0.5)),
      dx = Math.sin(yaw),
      dz = Math.cos(yaw),
      P0 = [0, 0, 0],
      P1 = [dx * ln * 0.5, lift * 0.6 + 0.15, dz * ln * 0.5],
      P2 = [dx * ln, lift * ln * 0.5 - sp.droop * 0.5, dz * ln],
      w0 = o.w0,
      w1 = o.w0 + 0.06;
    lod >= 2
      ? twig(
          m,
          ctx,
          [W(...P0), W(...P1), W(...P2)],
          [0.03 * L, 0.022 * L, 0.01 * L],
          [w0, (w0 + w1) / 2, w1],
          3,
          SHC,
          6,
          0.5,
          o.tag + 0.3,
          0.12,
          0.95,
        )
      : twig(m, ctx, [W(...P0), W(...P2)], [0.045 * L, 0], [w0, w1], 3, SHC, 6, 0.5, o.tag + 0.3, 0.12, 0.95);
    const n = Math.max(3, Math.round(per * r.range(0.85, 1.15))),
      sv = r.range(0.92, 1.08),
      flush = o.flush && s % 2 === 0,
      sick = r() < o.dmg;
    for (let i = 0; i < n; i++) {
      const t = 1 - ((i + r() * 0.5) / n) * 0.72;
      let A, B, k;
      lod < 2
        ? ((A = P0), (B = P2), (k = t))
        : t < 0.5
          ? ((A = P0), (B = P1), (k = t * 2))
          : ((A = P1), (B = P2), (k = t * 2 - 1));
      let px = mix(A[0], B[0], k),
        py = mix(A[1], B[1], k),
        pz = mix(A[2], B[2], k);
      const sg = i & 1 ? 1 : -1,
        ang = yaw + (i === 0 ? (r() - 0.5) * 0.4 : sg * mix(1.35, 0.7, t * t) * r.range(0.8, 1.2)),
        young = flush && t > 0.55;
      let lx = Math.sin(ang),
        lz = Math.cos(ang),
        ly = (young ? 0.4 : 0.12) - (1 - t) * 0.25 - sp.droop * 0.4 + (r() - 0.5) * 0.55 + o.erect + lift * 0.4;
      const size = L * r.range(0.8, 1.18) * (young ? 0.75 : 0.85 + 0.2 * t),
        w = mix(w0, w1, t),
        rn = r() * 0.998;
      if (lod >= 2) {
        const pl = sp.hero ? 0.2 : 0.32,
          a0 = W(px, py, pz);
        ((px += lx * pl),
          (py += (ly + 0.4) * pl),
          (pz += lz * pl),
          twig(
            m,
            ctx,
            [a0, W(px + lx * 0.08, py + ly * 0.08, pz + lz * 0.08)],
            [0.024 * L, 0],
            [w, w],
            3,
            petc,
            6,
            0.4,
            o.tag + rn,
            0.3,
            0.95,
          ));
      }
      const ageL = young ? 0.12 : clamp(o.age + 0.22 * (1 - t) + (r() - 0.5) * 0.25),
        v = (0.9 + 0.2 * r()) * sv * o.val;
      if (((c.e0 = 1), young))
        ((c.r = sp.young[0] * v * o.tint[0]),
          (c.g = sp.young[1] * v * o.tint[1]),
          (c.b = sp.young[2] * v * o.tint[2]),
          (c.e3 = Math.min(0.85, sp.tr + 0.28)));
      else {
        const old = Math.max(0, ageL - 0.55),
          b = sp.leaf;
        ((c.r = b[0] * v * o.tint[0] * (1 + o.hue + old * 0.8)),
          (c.g = b[1] * v * o.tint[1] * (1 + old * 0.1)),
          (c.b = b[2] * v * o.tint[2] * (1 - o.hue)),
          (c.e3 = clamp(sp.tr + (r() - 0.5) * 0.14 + o.tr, 0.3, 0.9)),
          (sick && r() < 0.5) || r() < o.dmg * 0.4
            ? (c.e0 = 1 + (0.3 + r() * 0.35) * 0.99)
            : r() < o.dead && (c.e0 = 1.97));
      }
      ((c.e1 = ageL), (c.e2 = o.tag + rn), (c.w = w), (c.ao = 0.93 + 0.07 * t));
      const p = W(px, py, pz),
        vx = lx * 0.55 + (r() - 0.5) * 0.9,
        vy = 1,
        vz = lz * 0.5 + (r() - 0.5) * 0.9;
      (made++,
        stamp(
          m,
          tmpl[(r() * 10) | 0],
          p[0],
          p[1],
          p[2],
          ax * lx + bx * ly + cx * lz,
          ay * lx + by * ly + cy * lz,
          az * lx + bz * ly + cz * lz,
          ax * vx + bx * vy + cx * vz,
          ay * vx + by * vy + cy * vz,
          az * vx + bz * vy + cz * vz,
          size,
          0.92 + 0.16 * r(),
          c,
        ));
    }
  }
  return made;
}
const carrier = (phase, stf) => ({
    r: 0,
    g: 0,
    b: 0,
    ao: 1,
    w: 0,
    wk: 0.04,
    ph: phase,
    fl: 0.4,
    stf,
    e0: 1,
    e1: 0.4,
    e2: 0,
    e3: 0.5,
    by: 0,
  }),
  VARIANTS = [
    [0, 24, 1.06, 0.04, 0.35, 0, 0.01, 0.12, 0, 0],
    [0, 24, 0.93, -0.04, 0.5, 0.07, 0.03, -0.03, 0, 0],
    [1, 26, 1.05, 0.03, 0.38, 0, 0.015, 0.1, 0, 0],
    [1, 26, 0.93, -0.04, 0.5, 0.07, 0.03, -0.03, 0, 0],
    [1, 24, 0.97, 0, 0.4, 0.03, 0.01, 0.05, 0, 1],
    [1, 22, 0.95, 0.14, 0.65, 0.05, 0.25, -0.1, 0.03, 0],
    [2, 24, 1.03, 0.02, 0.4, 0.02, 0.02, 0.06, 0, 0],
    [2, 22, 0.95, -0.03, 0.5, 0.06, 0.05, -0.06, 0, 0],
  ],
  PROTOS = new Map(),
  PROTO_SWAY = 0.4;
function protos(sp) {
  let P = PROTOS.get(sp.name);
  if (P) return P;
  const bank = leafBank(sp.name, sp.shape),
    L = sp.leafL,
    stf = sp.stiff,
    tmplArea = bank.map((b) => b.reduce((s, t) => s + t.area, 0) / b.length);
  return (
    (P = VARIANTS.map(([lod, n, val, hue, age, tr, dmg, erect, dead, flush], i) => {
      const V = { lod, n, val, hue, age, tr, dmg, erect, dead, flush },
        m = new Mesh(1024),
        ctx = { phase: 0, stiff: stf, bm: null, style: -1 },
        Lv = L * Math.sqrt(tmplArea[1] / tmplArea[V.lod]),
        c = carrier(0, stf);
      c.by = V.lod < 2 ? 0.2 : 0.08;
      const r = makeRng(4242 + i * 97 + (sp.hero ? 0 : 5e3)),
        made = spray(m, ctx, sp, bank[V.lod], V.lod, V.n, Lv, [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], r, {
          ...V,
          c,
          w0: PROTO_SWAY,
          fan: r.range(0.85, 1.15),
          tint: [1, 1, 1],
          tag: 389 + i,
        });
      return {
        key: `figform-${sp.name}-${i}`,
        m,
        lod: V.lod,
        tris: m.tris,
        area: (tmplArea[V.lod] * Lv * Lv * made * 0.92) / (L * L),
        L,
        sick: V.dmg > 0.1,
        flush: !!V.flush,
      };
    })),
    (P.area = tmplArea),
    PROTOS.set(sp.name, P),
    P
  );
}
function frame(p, fwd, up) {
  const z = norm(fwd);
  let x = cross(up, z);
  x = len(x) < 0.001 ? [1, 0, 0] : norm(x);
  const y = cross(z, x);
  return [p[0], p[1], p[2], x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]];
}
const xfOf = (f, s) =>
    X.basis(
      [f[3] * s, f[4] * s, f[5] * s],
      [f[6] * s, f[7] * s, f[8] * s],
      [f[9] * s, f[10] * s, f[11] * s],
      [f[0], f[1], f[2]],
    ),
  angDiff = (a, b) => {
    let d = (a - b) % TAU;
    return (d > Math.PI && (d -= TAU), d < -Math.PI && (d += TAU), d);
  },
  tone = (c, k, r = 1, b = 1) => [c[0] * k * r, c[1] * k, c[2] * k * b];
function soilOk(T, x, z, pad = 0) {
  const e = T.env,
    g = T.ground(x, z);
  return Math.hypot(x - T.O[0], z - T.O[2]) < Math.max(T.tr * 1.5, 0.5)
    ? T.hard(x, g + 0.2 * T.u, z) > -0.02
    : !(
        T.raw(x, g + 0.15 * T.u, z) < 0.03 * T.u ||
        (e.path && e.path(x, z) < 0.1 + pad) ||
        (e.pool && e.pool(x, z) < 0.35 + pad) ||
        (e.plantable && !e.plantable(x, z, pad))
      );
}
function buttress(T, r, x, z, az, reach, H, th, foot = null) {
  const { u, bm, ctx } = T,
    N = 22,
    ds = reach / N,
    path = [[x, z]],
    sd = r() * 20;
  let a = az,
    turn = 0;
  for (let k = 1; k <= N; k++) {
    const t = k / N;
    ((turn =
      turn * 0.82 +
      (r() - 0.5) * 0.12 * (0.2 + t) +
      Math.sin(t * 7 + sd) * 0.06 * ss(0.25, 0.6, t) +
      angDiff(az, a) * 0.05),
      (a += turn));
    let nx = x + Math.cos(a) * ds,
      nz = z + Math.sin(a) * ds;
    if (k > 3 && !soilOk(T, nx, nz)) {
      let ok = !1;
      for (const s of [0.5, -0.5, 1, -1]) {
        const tx = x + Math.cos(a + s) * ds,
          tz = z + Math.sin(a + s) * ds;
        if (soilOk(T, tx, tz)) {
          ((a += s), (nx = tx), (nz = tz), (ok = !0), (turn *= -0.3));
          break;
        }
      }
      if (!ok) break;
    }
    ((x = nx), (z = nz), path.push([x, z]));
  }
  if (path.length < 6) return null;
  const big = H > 0.3 * u,
    frac = (path.length - 1) / N,
    M = clamp(Math.round(path.length * (0.45 + 0.55 * T.det) * (big ? 1.25 : 0.65)), 6, 44),
    P = even(
      path.map((p) => [p[0], 0, p[1]]),
      M,
    ),
    K = clamp(Math.round((3 + 4.5 * T.det) * (big ? 1.2 : 0.55)), 3, 11),
    nc = K * 2 + 1;
  reserve(bm, (M + 1) * nc, M * nc * 6);
  const b0 = bm.n,
    i0 = bm.ni,
    d = bm.d;
  let acc = 0;
  const sink = 0.07 * Math.min(1.5, u),
    vary = r.range(0.95, 1.15),
    C = ctx.bark,
    finLen = r.range(0.5, 0.7);
  for (let i = 0; i <= M; i++) {
    const t = i / M,
      p = P[i],
      A = P[Math.max(0, i - 1)],
      Bq = P[Math.min(M, i + 1)];
    let dx = Bq[0] - A[0],
      dz = Bq[2] - A[2];
    const dl = Math.hypot(dx, dz) || 1;
    ((dx /= dl), (dz /= dl), i && (acc += dist(p, P[i - 1])));
    const g = T.ground(p[0], p[2]),
      s = t * frac,
      fin =
        H *
        (foot ? 0.7 + 0.3 * ss(0, 0.04, t) : 1) *
        Math.pow(Math.max(0, 1 - s / finLen), 2.6) *
        (frac < 1 ? mix(1, 0.1, ss(0.4, 1, t)) : 1) *
        (0.88 + 0.24 * n3(s * 5, sd, 1)),
      w =
        th * mix(1, 0.35, Math.pow(t, 0.9)) * (0.85 + 0.3 * n3(s * 8, sd, 3)) * (foot ? 0.5 + 0.5 * ss(0, 0.2, t) : 1),
      lean = foot ? 1 - ss(0, 0.35, t) : 0,
      knee = 0.25 + 0.7 * ss(0.25, 0.8, n3(s * 4.5, sd + 4, 2)),
      h = Math.max(-sink * 0.8, fin + w * knee * (1 - ss(0.82, 1, t)) - sink * 1.3 * ss(0.85, 1, t)),
      finK = clamp(fin / (w * 3));
    for (let j = 0; j < nc; j++) {
      const c = (j - K) / K,
        e = 1 - Math.abs(c),
        sg = c < 0 ? -1 : 1,
        ang = (c * Math.PI) / 2,
        crest = e > 0.86 ? Math.sqrt(Math.max(0, 1 - ((e - 0.86) / 0.14) ** 2)) : 1,
        rf_ = e * 3 + 0.6 * n3(s * 6, sg * 2, sd) + sg * 0.37,
        rfr = rf_ - Math.floor(rf_),
        cord = K > 6 ? Math.sqrt(Math.sin(rfr * Math.PI)) : 0.7,
        cordA = 0.25 + 0.5 * n3(s * 7, e * 3 + sg * 5, sd),
        cap_ = Math.exp(-(((e - 0.93) / 0.07) ** 2)) * 0.35,
        web = sg * (0.42 + 0.4 * (1 - e) ** 1.5 + 0.5 * Math.exp(-e * 9) + cap_ + cord * cordA * 0.8) * crest,
        rib = n3(s * 12 + sg * 3, e * 2, sd);
      let ox =
        mix(Math.sin(ang) * 1.25, web, finK) * w +
        sg * (rib - 0.5) * 0.45 * w * (0.3 + 0.7 * finK) * crest +
        (n3(s * 9, e * 1.2, sd + 7) - 0.5) * 0.5 * w * finK;
      const fv = mix(Math.cos(ang), e > 0.86 ? 0.86 + 0.14 * Math.sin(((e - 0.86) / 0.14) * 1.57) : e, finK),
        push = lean * (1 - fv),
        X2 = p[0] - dz * ox + (foot ? foot[0] * push : 0),
        Z = p[2] + dx * ox + (foot ? foot[1] * push : 0),
        Y = g - sink + (h + sink) * fv,
        gm = n3((X2 / u) * 1.6, (Y / u) * 1.6, (Z / u) * 1.6),
        g2 = n3((X2 / u) * 5, (Y / u) * 4, (Z / u) * 5),
        moss = clamp(ctx.moss * (0.15 + 0.8 * ss(0.75, 1, fv)) * ss(0.4, 0.68, gm + 0.05)),
        k = clamp(
          (0.62 + 0.4 * rib + 0.4 * (g2 - 0.1) + 0.5 * (gm - 0.5) + 0.03) *
            (1.12 - 0.35 * finK * (1 - cord) ** 2) *
            vary *
            (0.7 + 0.35 * ss(0, 0.5, fv)) *
            (big ? 1 : 0.92) *
            (1 - 0.3 * (1 - ss(0, 0.15, t))),
          0.42,
          1.3,
        ),
        wm = (g2 - 0.5) * 0.3;
      vert(
        d,
        bm.n++ * 20,
        X2,
        Y,
        Z,
        0,
        1,
        0,
        c * (th * 2 + h),
        acc,
        C[0] * k * (1 + wm * 0.5),
        C[1] * k,
        C[2] * k * (1 - wm),
        clamp(0.88 + 0.12 * fv, 0.88, 1),
        0,
        ctx.phase,
        0,
        ctx.stiff,
        ctx.style,
        moss,
        ctx.wet + 0.1 * (1 - fv),
        sd / 20,
      );
    }
  }
  for (let i = 0; i < M; i++)
    for (let j = 0; j < nc - 1; j++) {
      const q = b0 + i * nc + j;
      bm.quad(q, q + 1, q + 1 + nc, q + nc);
    }
  return (bm.smooth(b0, i0), { P, H, th, frac });
}
function occluder(list, u) {
  const inv = 1 / (0.35 * u),
    reach = 0.13 * u,
    off = 0.04 * u,
    C = [],
    cells = new Map(),
    lo = [1e9, 1e9, 1e9];
  for (const s of list) for (const p of s.P) for (let k = 0; k < 3; k++) lo[k] = Math.min(lo[k], p[k] - u);
  const ix = (v, k) => Math.floor((v - lo[k]) * inv),
    key = (a, b, c) => a + b * 1024 + c * 1048576;
  for (const s of list) {
    const st = Math.max(1, (s.P.length / Math.max(1, plen(s.P) / (0.2 * u))) | 0);
    for (let i = 0; i < s.P.length - 1; i += st) {
      const j = Math.min(s.P.length - 1, i + st),
        p = s.P[i],
        q = s.P[j],
        r = (s.R[i] + s.R[j]) * 0.5;
      if (r < 0.02 * u) continue;
      const e = sub(q, p),
        l2 = dot(e, e) || 1e-9,
        o = C.length,
        R = r + reach + off;
      C.push(...p, ...e, 1 / l2, r, s.id);
      const A = [0, 1, 2].map((k) => ix(Math.min(p[k], q[k]) - R, k)),
        B = [0, 1, 2].map((k) => ix(Math.max(p[k], q[k]) + R, k));
      for (let c = A[2]; c <= B[2]; c++)
        for (let b = A[1]; b <= B[1]; b++)
          for (let a = A[0]; a <= B[0]; a++) {
            const k = key(a, b, c),
              L = cells.get(k);
            L ? L.push(o) : cells.set(k, [o]);
          }
    }
  }
  const F = Float64Array.from(C);
  return (x, y, z, nx, ny, nz, id) => {
    const L = cells.get(key(ix(x, 0), ix(y, 1), ix(z, 2)));
    if (!L) return 0;
    let o = 0;
    const px = x + nx * off,
      py = y + ny * off,
      pz = z + nz * off;
    for (let i = 0; i < L.length; i++) {
      const w = L[i];
      if (F[w + 8] === id) continue;
      let dx = px - F[w],
        dy = py - F[w + 1],
        dz = pz - F[w + 2];
      const ex = F[w + 3],
        ey = F[w + 4],
        ez = F[w + 5],
        t = clamp((dx * ex + dy * ey + dz * ez) * F[w + 6]);
      ((dx -= ex * t), (dy -= ey * t), (dz -= ez * t));
      const r = F[w + 7],
        lim = r + reach,
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > lim * lim) continue;
      const d = Math.sqrt(d2) || 1e-6,
        face = clamp(0.6 - (0.8 * (dx * nx + dy * ny + dz * nz)) / d);
      face > o && (o = Math.max(o, Math.min(1, 1 - (d - r) / reach) * face));
    }
    return o;
  };
}
function growTrunk(T) {
  const { u, tr, bm, ctx, sp, prim, O } = T,
    hero = sp.hero,
    r = makeRng(T.seed ^ 4660),
    mat = T.age,
    n = clamp(Math.round((T.forkH / ((hero ? 0.095 : 0.12) * u)) * (0.5 + 0.5 * T.det)), 8, 44),
    twist = (hero ? 1.4 : 1.3) * T.mir * r.range(0.85, 1.15) * mix(0.7, 1.1, mat),
    ringR = (t) => tr * (hero ? mix(0.78, 0.6, t) : mix(0.5, 0.3, t)),
    flare = (t) => tr * (hero ? 0.4 : 0.35) * Math.pow(1 - t, hero ? 5 : 4),
    at2 = (t, a, rad) => {
      const c = T.axisAt(t);
      return [c[0] + Math.cos(a) * rad, c[1], c[2] + Math.sin(a) * rad];
    },
    W = (t) => T.swayAt(T.forkH * clamp(t)),
    wins = hero
      ? [
          [T.head + 0.4 * T.mir, 0.5, 1],
          [T.head - 1.2 * T.mir, 0.36, 0.9],
          [T.head + 2 * T.mir, 0.6, 0.9],
        ]
      : [[T.head, 0.55, 0.7]],
    list = [],
    lay = (P, R, Ws, seg, o) => {
      const s = { P, R, Ws, seg, o, id: list.length };
      return (list.push(s), s);
    },
    dirOf = (l) => {
      const q = l.P[Math.min(4, l.P.length - 1)];
      return Math.atan2(q[2] - l.P[0][2], q[0] - l.P[0][0]);
    },
    strands = prim.map((l) => ({
      l,
      top: l.att,
      a1: dirOf(l),
      r: Math.min(l.r0, tr * (hero ? 0.42 : 0.55)) * (hero ? 1 : 1.02),
    })),
    total = hero ? Math.round(mix(sp.strands - 2, sp.strands + 1, mat)) : Math.max(3, Math.round(mix(3, 3.6, mat))),
    wrap = (a) => angDiff(a, 0);
  let guard = 0;
  for (; strands.length < total && guard++ < 20;) {
    strands.sort((a, b) => a.a1 - b.a1);
    let gi = 0,
      gw = 0;
    for (let i = 0; i < strands.length; i++) {
      const g = (strands[(i + 1) % strands.length].a1 - strands[i].a1 + TAU) % TAU || TAU;
      g > gw && ((gw = g), (gi = i));
    }
    const a1 = wrap(strands.length ? strands[gi].a1 + gw / 2 : r() * 6);
    let nl = null,
      be = 9;
    for (const l of prim) {
      const e = Math.abs(angDiff(dirOf(l), a1));
      e < be && ((be = e), (nl = l));
    }
    strands.push({
      l: nl,
      top: nl ? (hero ? Math.min(nl.att, r.range(0.8, 1)) : r.range(0.65, 0.85)) : 0.95,
      a1,
      r: tr * (hero ? r.range(0.24, 0.34) : 0.5),
      extra: !0,
    });
  }
  for (let it = 0; it < 10; it++)
    for (let i = 0; i < strands.length; i++)
      for (let j = i + 1; j < strands.length; j++) {
        const d = angDiff(strands[j].a1, strands[i].a1),
          m = (TAU / strands.length) * 0.8;
        if (Math.abs(d) < m) {
          const s = ((m - Math.abs(d)) / 2) * (d < 0 ? -1 : 1);
          ((strands[j].a1 += s), (strands[i].a1 -= s));
        }
      }
  strands.sort((a, b) => wrap(a.a1) - wrap(b.a1));
  {
    const t0 = hero ? 0.7 : 0,
      m = 12,
      P = [],
      R = [],
      Ws = [];
    for (let i = 0; i <= m; i++) {
      const q = i / m,
        t = mix(t0, 1, q);
      (P.push(T.axisAt(t)),
        R.push(
          tr *
            (hero ? 0.62 * Math.sin(0.15 + Math.min(1, q * 2) * 1.4) * (1 - 0.5 * ss(0.8, 1, q)) : mix(0.85, 0.55, t)),
        ),
        Ws.push(W(t)));
    }
    (P.push(add(P[m], [0, tr * 0.4, 0])),
      R.push(tr * 0.15),
      Ws.push(W(1)),
      lay(P, R, Ws, T.seg(12), {
        seed: 3.3,
        flute: 0.16,
        nFlute: 6,
        gnarl: 0.15,
        col: tone(ctx.bark, 0.7),
        cap: !0,
        moss: 0,
      }));
  }
  const feet = [],
    radial = (P) => (i) => {
      const c = T.axisAt((P[i][1] - O[1]) / T.forkH);
      return [P[i][0] - c[0], 0.001, P[i][2] - c[2]];
    };
  for (const s of strands) {
    const sd = r() * 30,
      tw = twist * r.range(0.8, 1.15),
      ph = r() * 6,
      rr = r.range(0.93, 1.1),
      base = (t) => s.a1 - tw * (1 - t) + 0.1 * Math.sin(t * 5 + ph),
      ws = wins.map((w) => [w, angDiff(base(w[1]), w[0])]).filter((e) => Math.abs(e[1]) < 0.9),
      ang = (t) => {
        let a = base(t);
        for (const [w, d0] of ws) {
          const e = Math.exp(-(((t - w[1]) / 0.2) ** 2));
          a += Math.sign(d0 || 1) * e * w[2] * 0.45 * (1 - Math.abs(d0) / 1.3);
        }
        return a;
      },
      rad = (t) => {
        let k = ringR(t) * rr + tr * 0.07 * Math.sin(t * 8 + ph);
        for (const w of wins) k += tr * 0.1 * w[2] * Math.exp(-(((t - w[1]) / 0.18) ** 2));
        return k + flare(t);
      };
    ((s.ang = ang), (s.rad = rad));
    const ctl = [],
      cn = 12;
    for (let i = 0; i <= cn; i++) {
      const t = (s.top * i) / cn;
      ctl.push(at2(t, ang(t), rad(t)));
    }
    if (s.l && s.extra && !hero) ctl.push(T.axisAt(Math.min(1, s.top + 0.12)));
    else if (s.l && s.extra) {
      const l = s.l,
        e = l.P.length - 1,
        last = ctl[cn],
        q2 = l.P[Math.min(2, e)];
      (ctl.push(mix3(last, q2, 0.6)), ctl.push(mix3(q2, l.P[Math.min(3, e)], 0.7)));
    } else if (s.l && !hero) {
      const l = s.l,
        e = l.P.length - 1,
        last = ctl[cn],
        q3 = l.P[Math.min(3, e)],
        q5 = l.P[Math.min(5, e)];
      (ctl.push(mix3(last, q3, 0.55)), ctl.push(q3), ctl.push(q5));
    } else if (s.l) {
      const l = s.l,
        e = l.P.length - 1,
        q1 = l.P[1],
        q3 = l.P[Math.min(3, e)],
        q5 = l.P[Math.min(5, e)],
        last = ctl[cn];
      (ctl.push([
        mix(last[0], q3[0], 0.35),
        Math.max(last[1] + tr * 0.5, mix(last[1], q3[1], 0.5)),
        mix(last[2], q3[2], 0.35),
      ]),
        ctl.push(q3[1] > last[1] + tr * 0.4 ? q3 : mix3(q1, q3, 0.5)),
        ctl.push(q5));
    } else ctl.push(add(T.fork, [0, tr, 0]));
    const m = Math.round(n * s.top) + 6,
      P = even(ctl, m),
      body = plen(ctl.slice(0, cn + 1)) / plen(ctl),
      R = [],
      Ws = [];
    for (let i = 0; i <= m; i++) {
      const q = i / m,
        t = Math.min(1, q / body),
        e = q > body ? (q - body) / (1 - body) : 0,
        tgt = s.l && !s.extra ? s.l.r0 * (hero ? 0.6 : 0.45) : s.r * 0.15;
      (hero
        ? R.push(
            s.r *
              mix(1.15, 1, ss(0, 0.5, t)) *
              (1 + 0.2 * Math.pow(1 - t, 8)) *
              (1 + 0.12 * (n3(t * 5, sd, 0) - 0.5)) *
              mix(1, tgt / s.r, ss(s.extra ? 0 : 0.15, s.extra ? 0.8 : 1, e)),
          )
        : R.push(
            mix(
              s.r * mix(1.35, 0.9, t) * (1 + 0.2 * Math.pow(1 - t, 8)) * (1 + 0.15 * (n3(t * 5, sd, 0) - 0.5)),
              Math.min(tgt, s.r * 0.8),
              ss(0, 0.85, e),
            ),
          ),
        Ws.push(W(t * s.top)));
    }
    const knots = [];
    for (let k = 0; k < 1 + mat * 2; k++)
      knots.push({ t: r.range(0.15, 0.8), a: 1.57 + r.range(-0.8, 0.8), amp: r.range(0.12, 0.22), w: 0.035 });
    const sg = T.seg(hero ? 22 : 14, 8),
      st_ = lay(P, R, Ws, sg, {
        seed: sd / 4,
        flute: 0.22,
        nFlute: sg >= 18 ? 5 : sg >= 12 ? 4 : 3,
        twist: 1.4 * T.mir,
        gnarl: 0.1 + 0.06 * mat,
        knots,
        col: tone(ctx.bark, r.range(0.85, 1.12), r.range(0.96, 1.06), r.range(0.92, 1.06)),
        axis: radial(P),
        aspect: (q) => {
          const k = 1 - ss(0, 0.38, q / body);
          return [0.92 - 0.25 * k * mat, 1.05 + 0.55 * k * mat];
        },
        cap: !0,
      });
    if ((s.l && !s.extra && (st_.feeds = 1e3 + prim.indexOf(s.l)), feet.push({ p: P[0], r: s.r, P }), T.det > 0.4))
      for (let c = 0; c < (hero && T.det > 0.8 ? 2 : 1); c++) {
        const side = c ? -1 : 1,
          c2 = [],
          top = s.top * r.range(0.6, 0.95),
          ph2 = r() * 6,
          cr = s.r * (hero ? r.range(0.32, 0.5) : r.range(0.28, 0.4));
        for (let i = 0; i <= 10; i++) {
          const q = i / 10,
            t = top * q,
            sep = (s.r * 0.85) / Math.max(rad(t), tr * 0.3),
            off = side * sep * (0.55 + 0.45 * Math.sin(q * 5 + ph2)) * (1 - ss(0.75, 1, q));
          c2.push(
            at2(
              t,
              ang(t) + off,
              rad(t) +
                s.r * ((hero ? 0.5 : 0.4) + 0.25 * Math.sin(q * 7 + ph2) * (hero ? 1 : 0.6)) * (1 - ss(0.8, 1, q)),
            ),
          );
        }
        const m2 = Math.max(8, Math.round(n * top * 0.8)),
          P2 = even(c2, m2);
        lay(
          P2,
          P2.map(
            (_, i) =>
              cr *
              (1 + 0.4 * Math.pow(1 - i / m2, 6)) *
              (0.9 + 0.2 * n3((i / m2) * 10, ph2, 2)) *
              (hero ? 1 : mix(1, 0.3, ss(0.75, 1, i / m2))),
          ),
          P2.map((_, i) => W((top * i) / m2)),
          T.seg(10, 6),
          {
            cap: !hero,
            seed: ph2,
            flute: 0.16,
            nFlute: 3,
            twist: 2,
            gnarl: 0.12,
            col: tone(ctx.bark, r.range(0.85, 1.05)),
          },
        );
      }
  }
  if (hero)
    for (let i = 0, c = Math.round(3 + 5 * mat); i < c && strands.length > 1; i++) {
      const A = strands[(i * 3) % strands.length],
        Bq = strands[(i * 3 + 1) % strands.length],
        t1 = r.range(0.4, 0.95) * Math.min(A.top, Bq.top),
        t0 = Math.max(0.05, t1 - r.range(0.3, 0.5)),
        a1 = A.ang(t1),
        da = angDiff(Bq.ang(t0), a1);
      if (
        Math.abs(da) > 1.2 ||
        t1 - t0 < 0.25 ||
        wins.some((w) => Math.abs(angDiff(a1 + da / 2, w[0])) < 0.6 && Math.abs((t0 + t1) / 2 - w[1]) < 0.14)
      )
        continue;
      const ctl = [];
      for (let k = 0; k <= 6; k++) {
        const q = k / 6,
          t = mix(t0, t1, q);
        ctl.push(
          at2(
            t,
            A.ang(t) + angDiff(Bq.ang(t), A.ang(t)) * (1 - ss(0, 1, q)),
            mix(Bq.rad(t), A.rad(t), q) + tr * 0.22 * Math.sin(q * 3.14),
          ),
        );
      }
      const m = T.seg(14, 6),
        P = even(ctl, m),
        rr = tr * r.range(0.1, 0.16);
      lay(
        P,
        P.map((_, k) => rr * (1 + 0.5 * Math.abs((2 * k) / m - 1) ** 3)),
        P.map((p) => W((p[1] - O[1]) / T.forkH)),
        T.seg(8),
        { seed: i, flute: 0.15, nFlute: 3, gnarl: 0.15 },
      );
    }
  const nDesc = hero ? Math.round(4 + 6 * mat) : 0;
  for (let i = 0, made = 0; i < nDesc * 5 && made < nDesc && prim.length; i++) {
    const l = prim[i % prim.length],
      j = clamp(Math.round(l.P.length * r.range(0.12, 0.32)), 2, l.P.length - 1),
      s0 = l.P[j];
    if (
      (l.prop !== void 0 && Math.abs((l.Ls[j] - l.s0) / l.len - l.prop) < 0.15) ||
      Math.hypot(s0[0] - O[0], s0[2] - O[2]) > Math.min(tr * 2.4, 1.5 * u)
    )
      continue;
    const tj = r.range(0.3, 0.7) * l.att,
      c = T.axisAt(tj),
      a0 = Math.atan2(s0[2] - c[2], s0[0] - c[0]),
      tw = r.range(0.2, 0.9) * (r() < 0.5 ? -T.mir : T.mir),
      sd = r() * 20,
      out = r.range(0.1, 0.5),
      rr = tr * r.range(0.07, 0.15),
      surf = (t) => ringR(t) + tr * (0.4 + 0.08 * Math.sin(t * 8 + sd)) + flare(t) + tr * out * ss(0.25, 0, t),
      J = at2(tj, a0, surf(tj)),
      under = [s0[0], s0[1] - l.R[j] * 0.4, s0[2]],
      ctl = [s0.slice()];
    for (let k = 1; k <= 5; k++) {
      const q = k / 5,
        qq = Math.pow(q, 1.6),
        wb = Math.sin(q * 3.14) * 0.06 * u;
      ctl.push([
        mix(under[0], J[0], qq) + Math.sin(q * 5 + sd) * wb,
        mix(under[1], J[1], q),
        mix(under[2], J[2], qq) + Math.cos(q * 4 + sd) * wb,
      ]);
    }
    if (
      Math.hypot(J[0] - under[0], J[2] - under[2]) > (under[1] - J[1]) * 0.7 ||
      ctl.slice(1, 5).some((p) => T.raw(p[0], p[1], p[2]) < 0)
    )
      continue;
    for (let k = 1; k <= 8; k++) {
      const t = tj * (1 - k / 8);
      ctl.push(at2(t, a0 + tw * (k / 8) + 0.07 * Math.sin(k * 0.9 + sd), surf(t)));
    }
    (ctl.reverse(), made++);
    const m = T.seg(32, 10),
      P = even(ctl, m);
    lay(
      P,
      P.map((_, k) => {
        const q = k / m;
        return (
          rr *
          mix(1.25, 0.8, q) *
          (1 + 0.7 * Math.exp(-q * 16)) *
          (1 + 0.9 * ss(0.88, 0.96, q)) *
          (1 - 0.4 * ss(0.97, 1, q)) *
          (0.88 + 0.24 * n3(q * 12, sd, 1))
        );
      }),
      P.map((p) => W((p[1] - O[1]) / T.forkH) * 0.8),
      T.seg(9),
      { seed: sd, flute: 0.16, nFlute: 3, twist: 3, gnarl: 0.15, col: mix3(ctx.bark, sp.rootc, 0.3) },
    );
  }
  const extra = prim.map((l, i) => ({ P: l.P.slice(0, 7), R: l.R.slice(0, 7), id: 1e3 + i }));
  for (let i = 0; i < list.length; i++) list[i].feeds !== void 0 && (list[i].id = list[i].feeds);
  const occ = T.det > 0.5 ? occluder([...list, ...extra], u) : null;
  for (const s of list) limb(bm, ctx, s.P, s.R, s.Ws, s.seg, { ...s.o, occ, id: s.id });
  T.occ = occ;
  const rf = (hero ? 1 : 0.55) * mix(0.6, 1.15, mat),
    used = [];
  for (const ft of feet.sort((a, b) => b.r - a.r)) {
    const a = Math.atan2(ft.p[2] - O[2], ft.p[0] - O[0]);
    if (used.some((b2) => Math.abs(angDiff(a, b2)) < 0.4)) continue;
    used.push(a);
    const fh = Math.min(r.range(0.7, 1.25) * u * rf, T.forkH * 0.5);
    let top = ft.P[0];
    for (const q of ft.P) if (((top = q), q[1] - O[1] > fh * 0.9)) break;
    const a2 = a + angDiff(Math.atan2(top[2] - O[2], top[0] - O[0]), a) * 0.4,
      b = buttress(
        T,
        r,
        top[0],
        top[2],
        a2 + r.range(-0.1, 0.1),
        tr + r.range(1.9, 3) * u * (hero ? 1 : 0.6) * mix(0.75, 1.1, mat),
        fh,
        clamp(ft.r * 0.42, 0.03 * u, 0.095 * u),
        [(ft.p[0] - top[0]) * 0.8, (ft.p[2] - top[2]) * 0.8],
      );
    if (!b) continue;
    const nb = T.det < 0.6 ? 1 : hero ? 3 : 2;
    for (let k = 0; k < nb; k++) {
      const j = Math.floor(b.P.length * r.range(0.45, 0.8)),
        p = b.P[j],
        q = b.P[j + 1];
      buttress(
        T,
        r,
        p[0],
        p[2],
        Math.atan2(q[2] - p[2], q[0] - p[0]) + r.sign() * r.range(0.5, 1),
        r.range(0.6, 1.2) * u * (hero ? 1 : 0.5),
        0,
        b.th * r.range(0.4, 0.6),
      );
    }
  }
  if (T.det > 0.4)
    for (let i = 0; i < (hero ? 13 : 5); i++) {
      const a = i * 2.4 + r() * 0.5;
      buttress(
        T,
        r,
        O[0] + Math.cos(a) * tr * 0.9,
        O[2] + Math.sin(a) * tr * 0.9,
        a + r.range(-0.4, 0.4),
        r.range(0.9, 2) * u * (hero ? 1 : 0.5),
        tr * r.range(0.3, 0.7),
        tr * r.range(0.08, 0.15),
      );
    }
  const hp = [],
    hr = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    (hp.push(T.axisAt(t)), hr.push(ringR(t) + tr * (hero ? 0.4 : 0.5) + flare(t)));
  }
  T.B.host(hp, hr, 'trunk');
}
function scar(T, l, t, r) {
  if (T.det < 0.45) return;
  const i = clamp(Math.round(t * (l.P.length - 1)), 2, l.P.length - 3);
  if (i < 1) return;
  const p = l.P[i],
    R = l.R[i];
  if (R < 0.04 || (l.prop !== void 0 && Math.abs(t - l.prop) < 0.12)) return;
  const Tg = norm(sub(l.P[i + 1], l.P[i - 1]));
  let side = cross(Tg, UP);
  (len(side) < 0.1 && (side = anyPerp(Tg)), (side = norm(side)));
  const D = norm(add(add(scale(side, r.sign()), [0, r.range(-0.5, 0.4), 0]), scale(Tg, 0.35))),
    rs = R * r.range(0.4, 0.62),
    X2 = norm(cross(D, Math.abs(dot(D, Tg)) > 0.99 ? UP : Tg)),
    Y = cross(D, X2),
    heal = r.range(0.25, 0.7),
    seg = T.seg(14, 8),
    prof = [
      [1.75, -0.75, 0.95],
      [1.4, -0.12, 1],
      [1.18, 0.1, 1.05],
      [1, 0.2, 1.08],
      [0.85 - heal * 0.3, 0.2, 1.1],
      [0.72 - heal * 0.35, 0.12, 1],
      [0.66 - heal * 0.35, 0.02, 0.62],
      [0.4 * (1 - heal * 0.6), -0.04 - (1 - heal) * 0.1, 0.5],
      [0.02, -0.08 - (1 - heal) * 0.12, 0.42],
    ],
    c = madd(p, D, R * 0.95),
    m = T.bm,
    b0 = m.n,
    i0 = m.ni,
    sd = r() * 9;
  (reserve(m, prof.length * (seg + 1), prof.length * seg * 6),
    prof.forEach(([pr, pd, k], j) => {
      for (let s = 0; s <= seg; s++) {
        const a = ((s % seg) / seg) * TAU,
          ca = Math.cos(a),
          sa = Math.sin(a),
          wob = 1 + 0.12 * (n3(ca * 1.5 + sd, sa * 1.5, j * 0.2) - 0.5) * 2,
          ex = ca * pr * rs * 0.85 * wob,
          ey = sa * pr * rs * 1.25 * wob,
          q = madd(madd(madd(c, X2, ex), Y, ey), D, pd * rs - (j < 2 ? 0.3 * rs * Math.abs(ca) : 0)),
          C = T.ctx.bark,
          dark = j >= 6;
        vert(
          m.d,
          m.n++ * 20,
          q[0],
          q[1],
          q[2],
          D[0],
          D[1],
          D[2],
          ex,
          ey,
          C[0] * k * (dark ? 1.15 : 1),
          C[1] * k,
          C[2] * k * (dark ? 0.8 : 1),
          dark ? 0.9 : 0.97,
          l.W[i],
          T.ctx.phase,
          0,
          T.ctx.stiff,
          dark ? 0 : T.ctx.style,
          0,
          T.ctx.wet,
          0.3,
        );
      }
    }));
  for (let j = 0; j < prof.length - 1; j++)
    for (let s = 0; s < seg; s++) {
      const a = b0 + j * (seg + 1) + s;
      m.quad(a, a + 1, a + seg + 2, a + seg + 1);
    }
  m.smooth(b0, i0);
}
function columnFree(T, x, y1, y0, z, pad) {
  for (let y = y1; y > y0; y -= 0.25 * T.u) if (T.raw(x, y, z) < pad) return !1;
  return !0;
}
function propRoots(T) {
  const { u, O, bm, ctx } = T;
  if (((T.props = []), !T.sp.hero || T.age < 0.55)) return;
  const r = makeRng(T.seed ^ 1911),
    want = 2,
    cands = [],
    pool = (x) => (T.env.pool ? T.env.pool(x[0], x[2]) : 99),
    p0 = pool(O),
    wet = p0 < 8,
    lim = Math.min(1.8, 1.7 * u);
  for (const l of T.segs)
    for (let i = 1; i < l.P.length - 1; i++) {
      const p = l.P[i];
      if (l.R[i] < 0.07 * u) continue;
      const dh = Math.hypot(p[0] - O[0], p[2] - O[2]);
      if (dh < Math.min(T.tr * 2.6, lim * 0.8) || dh > lim) continue;
      const far = [O[0] + ((p[0] - O[0]) / dh) * 3, 0, O[2] + ((p[2] - O[2]) / dh) * 3];
      if (
        (wet && (pool(far) < p0 - 0.3 || pool(p) < p0 - 0.1)) ||
        (l.prop !== void 0 && Math.abs(i / (l.P.length - 1) - l.prop) < 0.15)
      )
        continue;
      const g = T.ground(p[0], p[2]);
      p[1] - g < 1.2 * u ||
        p[1] - g > 6 * u ||
        (T.env.cam ? T.env.cam(p[0], g + 1.3, p[2]) : 99) < 2.5 ||
        cands.push({ l, i, p, g, s: r() + (l.R[i] / u) * 3 + (dh / u) * 2 + (wet ? (pool(far) - p0) * 0.3 : 0) });
    }
  cands.sort((a, b) => b.s - a.s);
  for (const c of cands) {
    if (T.props.length >= want) break;
    const { l, i, p, g } = c;
    if (
      T.props.some((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < 1.8 * u) ||
      (T.prop && Math.hypot(T.prop[0] - p[0], T.prop[2] - p[2]) < 1 * u) ||
      !soilOk(T, p[0], p[2], 0.15) ||
      !columnFree(T, p[0], p[1], g + 0.2 * u, p[2], 0.2 * u)
    )
      continue;
    T.props.push(p);
    const rr = Math.min(l.R[i] * 0.6, (T.props.length > 1 ? r.range(0.045, 0.065) : r.range(0.08, 0.11)) * u);
    let fx = mix(p[0], O[0], 0.12) + r.range(-0.15, 0.15) * u,
      fz = mix(p[2], O[2], 0.12) + r.range(-0.15, 0.15) * u;
    soilOk(T, fx, fz, 0.1) || ((fx = p[0]), (fz = p[2]));
    const fg = T.ground(fx, fz),
      sd = r() * 20,
      m = T.seg(30, 10),
      axis = [];
    for (let k = 0; k <= m; k++) {
      const t = k / m;
      axis.push([
        mix(fx, p[0], t) + (n3(t * 2.5, sd, 0) - 0.5) * 0.4 * u * Math.sin(t * 3.14),
        mix(fg - 0.1 * u, p[1], t),
        mix(fz, p[2], t) + (n3(t * 2.5, sd, 5) - 0.5) * 0.4 * u * Math.sin(t * 3.14),
      ]);
    }
    const prof = (t) =>
      rr * (1.05 - 0.35 * t + 0.6 * Math.exp(-t * 14) + 1 * Math.exp(-(1 - t) * 12) + 0.35 * (n3(t * 7, sd, 2) - 0.5));
    (T.node(l.node, 'stem', axis, { r: [rr * 1.5, rr], fixed: !0 }),
      limb(
        bm,
        ctx,
        axis,
        axis.map((_, k) => prof(k / m) * 0.8),
        null,
        T.seg(10, 6),
        { seed: sd, flute: 0.2, nFlute: 4, twist: 2.5, gnarl: 0.15 },
      ));
    for (let s = 0; s < 4; s++) {
      const a0 = s * 1.57 + r(),
        j2 = clamp((i + (s % 2 ? 2 : -2) * (s < 2 ? 1 : 0.5)) | 0, 0, l.P.length - 1),
        top = s < 3 ? l.P[j2] : p,
        spl = r.range(0.4, 0.75),
        P = axis.map((q, k) => {
          const t = k / m,
            a = a0 + t * 4,
            d = prof(t) * (0.75 + 1.2 * ss(0.3, 0, t)),
            w = ss(spl, 1, t) ** 1.6;
          return [
            mix(q[0], top[0], w) + Math.cos(a) * d * (1 - w),
            q[1],
            mix(q[2], top[2], w) + Math.sin(a) * d * (1 - w),
          ];
        });
      limb(
        bm,
        ctx,
        P,
        P.map((_, k) => prof(k / m) * 0.5),
        null,
        T.seg(7),
        { seed: sd + s, flute: 0.15, gnarl: 0.15, col: mix3(ctx.bark, T.sp.rootc, 0.25 + 0.15 * s) },
      );
    }
    for (let s = 0; s < 4; s++) buttress(T, r, fx, fz, s * 1.57 + r(), r.range(0.4, 0.8) * u, 0.25 * u, rr * 0.5);
    {
      const h5 = axis.filter((_, k) => k % 5 === 0 || k === m);
      T.B.host(
        h5,
        h5.map(() => rr * 1.1),
        'trunk',
      );
    }
  }
}
function curtains(T) {
  const { u, O, bm, ctx, sp } = T,
    r = makeRng(T.seed ^ 153),
    nC = sp.hero ? Math.round(6 * T.age * mix(1.4, 0.4, T.care) * mix(0.7, 1.3, T.moist)) : 0;
  if (!nC) return;
  const away_ = (p) => Math.hypot(p[0] - O[0], p[2] - O[2]) / u,
    budget = T.cap * 0.04,
    t0 = T.B.tris;
  let made = 0;
  const put = [],
    hang = (a, len_, rr, w0, col, seg, free_) => {
      const m = clamp(Math.round((len_ / (0.16 * u)) * clamp(T.det, 0.6, 1.2)), 5, 16),
        an = r() * TAU,
        P = [],
        Rs = [],
        Ws = [],
        bow = len_ * r.range(0.04, 0.13) * free_,
        drift = len_ * r.range(0.02, 0.1) * free_,
        wb = (0.04 + 0.05 * r()) * u * free_,
        fr = r.range(0.8, 1.8),
        ph = r() * 30,
        ca = Math.cos(an),
        sa = Math.sin(an),
        curl = r() < 0.4 ? r.range(-0.08, 0.08) * u : 0;
      for (let j = 0; j <= m; j++) {
        const s = j / m,
          y = (s * len_) / u,
          arc = drift * s * s + bow * Math.sin(s * 3.14 * 0.8),
          g = ss(0, 0.25, s),
          o1 = (n3(y * fr, ph, 1) - 0.5) * 3 * wb * g + curl * ss(0.8, 1, s),
          o2 = (n3(y * fr, ph, 7) - 0.5) * 3 * wb * g;
        (P.push([a[0] + ca * arc - sa * o1 + ca * o2, a[1] - len_ * s, a[2] + sa * arc + ca * o1 + sa * o2]),
          Rs.push(
            rr * mix(1, 0.45, s) * (1 + 0.8 * Math.exp(((-s * len_) / u) * 12)) * (0.85 + 0.3 * n3(y * 5, ph, 3)),
          ),
          Ws.push(w0 + 0.3 * y));
      }
      return ((Rs[m] = 0), twig(bm, ctx, P, Rs, Ws, seg, col, 2, 0, 0.2, r(), 0.95), { P, Rs, Ws, m });
    };
  for (let tries = 0; tries < 200 && made < nC && T.segs.length; tries++) {
    const l = r() < 0.5 && T.prim.length ? r.pick(T.prim) : r.pick(T.segs),
      t = r.range(0.15, 0.7);
    if (l.prop !== void 0 && t > l.prop - 0.15) continue;
    const f = t * (l.P.length - 1),
      c = l.P[f | 0],
      dh = away_(c);
    if (
      Math.abs(norm(sub(l.P[(f | 0) + 1], c))[1]) > 0.75 ||
      l.R[f | 0] < 0.05 * u ||
      dh < 0.7 ||
      c[1] - O[1] > T.H * (tries < 120 ? 0.62 : 0.75) ||
      put.some((p) => dist(p, c) < 1.1 * u)
    )
      continue;
    const drop = r.range(1.1, 2.4) * u * (1 - 0.35 * ss(1.5, 4, dh));
    if (drop > c[1] - O[1] - 0.3 * u || !columnFree(T, c[0], c[1], c[1] - drop * 0.7, c[2], 0.12 * u)) continue;
    (made++,
      put.push(c),
      T.B.bind(l.node),
      made <= 4 &&
        T.node(l.node, 'stem', [c, [c[0], c[1] - drop * 0.5, c[2]], [c[0], c[1] - drop, c[2]]], {
          r: [0.02 * u, 0.008 * u],
        }));
    const span = Math.min(0.3, (r.range(0.7, 1.4) * u) / l.len),
      cnt = Math.round(r.range(6, 11) * clamp(T.det, 0.6, 1.2)),
      tufts = [r(), r()];
    for (let k = 0; k < cnt; k++) {
      if (T.B.tris - t0 > budget) return;
      const q = clamp(k % 3 ? tufts[k & 1] * 0.8 + 0.1 + r.gauss() * 0.1 : r()),
        ff = clamp(f + (q - 0.5) * span * (l.P.length - 1), 0, l.P.length - 1.001),
        i = ff | 0,
        a = mix3(l.P[i], l.P[i + 1], ff - i),
        R = l.R[i];
      let sd_ = cross(norm(sub(l.P[i + 1], l.P[i])), UP);
      sd_ = len(sd_) < 0.1 ? [1, 0, 0] : norm(sd_);
      const b = madd(a, sd_, r.range(-0.5, 0.5) * R),
        g = k === 0 ? r.range(0.75, 1) : r() ** 2.2,
        rr = mix(0.0045, 0.026, g) * u * (T.det < 0.7 ? 1.4 : 1);
      let len_ = Math.min(
        drop * mix(0.2 + 0.8 * r() ** 0.9, 0.7 + 0.4 * r(), g * 0.7),
        b[1] - R - T.ground(b[0], b[2]) - 0.15 * u,
      );
      for (let y = 0.2 * u; y < len_ + R; y += 0.25 * u)
        if (T.f(b[0], b[1] - y, b[2]) < 0.06 * u) {
          len_ = y - R;
          break;
        }
      if (len_ < 0.2 * u) continue;
      const col = mix3(tone(sp.rootc, r.range(0.8, 1.25)), ctx.bark, g * 0.5),
        H_ = hang(
          [b[0], b[1] - R * 0.5, b[2]],
          len_ + R * 0.5,
          rr,
          l.W[i],
          col,
          g > 0.5 ? 6 : g > 0.2 ? 4 : 3,
          1 - g * 0.4,
        );
      if (g > 0.35 && T.det > 0.6)
        for (let z = 0; z < 1 + ((r() * 2.5) | 0); z++) {
          const j = clamp(Math.round(H_.m * r.range(0.25, 0.8)), 1, H_.m - 1);
          hang(
            H_.P[j],
            len_ * (1 - j / H_.m) * r.range(0.4, 1),
            Math.max(0.004 * u, H_.Rs[j] * r.range(0.3, 0.55)),
            H_.Ws[j],
            col,
            3,
            1.5,
          );
        }
    }
  }
}
function cords(T, l, r) {
  const hero = T.sp.hero;
  if (T.det < 0.6 || l.r0 < (hero ? 0.15 : 0.07) * T.u) return;
  const nC = T.det > 1 && hero ? 3 : 2,
    reach = hero ? Math.min(0.6, (3.2 * T.u) / l.len) : 0.6;
  for (let c = 0; c < nC; c++) {
    let end = reach * r.range(0.6, 1.15);
    if ((l.prop !== void 0 && (end = Math.min(end, l.prop - 0.12)), end < 0.12)) return;
    const m = clamp(Math.round(((end * l.len) / ((hero ? 0.16 : 0.22) * T.u)) * T.det), 8, 28),
      side = c === 1 ? 3.14 : 0,
      a0 = side + (c === 2 ? 0.9 : r.range(-0.5, 0.4)),
      drift = r.range(-0.7, 0.7),
      ph = r() * 6,
      k = hero ? r.range(0.24, 0.36) : r.range(0.36, 0.46),
      P = [],
      R = [],
      Ws = [],
      N = l.P.length - 1;
    for (let i = 0; i <= m; i++) {
      const q = i / m,
        f = mix(0.04, end, q) * N,
        j = Math.min(N - 1, f | 0),
        fr = f - j,
        p = mix3(l.P[j], l.P[j + 1], fr),
        rr = mix(l.R[j], l.R[j + 1], fr),
        tg = norm(sub(l.P[j + 1], l.P[j]));
      let sx = cross(tg, UP);
      (len(sx) < 0.1 && (sx = anyPerp(tg)), (sx = norm(sx)));
      const up = norm(cross(sx, tg)),
        a = a0 + drift * q + 0.22 * Math.sin(q * 6 + ph),
        dir = add(scale(sx, Math.cos(a)), scale(up, Math.sin(a) * 1.08)),
        sinkIn = ss(hero ? 0.6 : 0.35, 1, q),
        d = rr * mix(hero ? 1 : 0.84, 0.6, sinkIn) * mix(hero ? 0.85 : 0.5, 1, ss(0, 0.15, q));
      (P.push(madd(p, dir, d)),
        R.push(rr * k * (0.85 + 0.3 * n3(q * 6, ph, c)) * mix(1, 0.4, sinkIn)),
        Ws.push(mix(l.W[j], l.W[j + 1], fr)));
    }
    limb(T.bm, T.ctx, P, R, Ws, T.seg(hero ? 7 : 6, 5), {
      seed: ph,
      flute: 0.14,
      nFlute: 3,
      twist: 2.5,
      gnarl: 0.12,
      col: tone(T.ctx.bark, r.range(0.9, 1.1)),
      cap: !0,
    });
  }
}
export const CATALOG = {
    fig: { kind: 'tree', stiff: 0.85, build: (B, S) => build(B, S, SPEC.fig) },
    ficus2: { kind: 'tree', stiff: 0.8, build: (B, S) => build(B, S, SPEC.ficus2) },
  },
  bell = (t, a, b) => {
    t = clamp(t, 0.001, 0.999);
    const p = a / (a + b);
    return (t ** a * (1 - t) ** b) / (p ** a * (1 - p) ** b);
  },
  SPEC = {
    fig: {
      name: 'fig',
      hero: !0,
      href: 7.5,
      trunkR: 0.43,
      fork: 0.4,
      strands: 8,
      tr: 0.4,
      stiff: 0.85,
      petc: [0.075, 0.085, 0.038],
      leaf: [0.036, 0.072, 0.025],
      young: [0.062, 0.1, 0.026],
      bark: [0.1, 0.093, 0.08],
      rootc: [0.085, 0.062, 0.045],
      leafL: 0.2,
      droop: 0.25,
      lai: 4,
      kx: 0.72,
      padR: 1.2,
      padH: 0.5,
      low: 0.5,
      shape: {
        wid: 0.32,
        arch: 0.4,
        fold: 0.25,
        twist: 0.6,
        wave: 0.12,
        shape: (t, pk) =>
          Math.max(t < 0.5 ? 0.12 : 0, bell(clamp(t * (1 + pk) + (1 - t) * 0.05), 0.62, 0.95)) *
          (1 - 0.35 * ss(0.78, 1, t)),
      },
      roles: [
        [0.15, 0.62, 0.72, 1.2, 'reach', 1],
        [1.45, 0.66, 0.4, 1, 'reach', 0.88],
        [-1.5, 0.42, 0.8, 1, 'rise', 1],
        [2.9, 0.55, 0.75, 0.8, 'arch', 1],
        [-0.8, 0.85, 0, 0.92, 'sweep', 0.7],
      ],
    },
    ficus2: {
      name: 'ficus2',
      hero: !1,
      href: 5.5,
      tr: 0.58,
      stiff: 0.8,
      petc: [0.095, 0.09, 0.04],
      trunkR: 0.2,
      fork: 0.27,
      leaf: [0.052, 0.088, 0.022],
      young: [0.105, 0.085, 0.03],
      bark: [0.105, 0.096, 0.084],
      rootc: [0.08, 0.062, 0.05],
      leafL: 0.19,
      droop: 0.75,
      lai: 3.8,
      kx: 0.62,
      padR: 0.95,
      padH: 0.6,
      low: 0.36,
      shape: {
        wid: 0.36,
        arch: 0.4,
        fold: 0.3,
        twist: 0.8,
        wave: 0.2,
        shape: (t, pk) => {
          const body = bell(clamp(((t + 0.04) / 1.02) * (1 + pk * 0.5)), 0.55, 0.95);
          return Math.max(t > 0.5 ? 0.05 : 0.2, t > 0.55 ? body * mix(1, 0.3, ss(0.62, 0.95, t)) : body);
        },
      },
      roles: [
        [0.3, 0.4, 0.8, 1, 'rise', 1],
        [2.2, 0.6, 0.5, 0.85, 'reach', 0.8],
        [-2, 0.6, 0.65, 0.85, 'vase', 0.92],
        [-1, 0.55, 0.6, 0.75, 'reach', 0.88],
        [1.1, 0.65, 0.15, 0.7, 'sweep', 0.7],
      ],
    },
  };
function makeField(env, O, C, R, H, u) {
  const raw = env.free,
    ext = R + 1.5 * u,
    cs = Math.max(0.02, u * 0.3, (Math.hypot(C[0] - O[0], C[2] - O[2]) + 2 * ext) / 160, H / 120),
    x0 = Math.min(O[0] - 2.5 * u, C[0] - ext),
    x1 = Math.max(O[0] + 2.5 * u, C[0] + ext),
    z0 = Math.min(O[2] - 2.5 * u, C[2] - ext),
    z1 = Math.max(O[2] + 2.5 * u, C[2] + ext),
    y0 = O[1] - 0.5 * u,
    nx = Math.ceil((x1 - x0) / cs) + 2,
    nz = Math.ceil((z1 - z0) / cs) + 2,
    ny = Math.ceil((H + 1.5 * u) / cs) + 2,
    sl = nx * ny;
  if (sl * nz > 4e6) return { f: raw, raw };
  const G = new Float32Array(sl * nz).fill(-1e9),
    get = (k, i, j, l) => {
      let v = G[k];
      return (
        v === -1e9 &&
          ((v = raw(x0 + i * cs, y0 + j * cs, z0 + l * cs)),
          (v = Number.isFinite(v) ? clamp(v, -2 * u, 3 * u) : 9),
          (G[k] = v)),
        v
      );
    };
  return {
    f: (x, y, z) => {
      const fx = (x - x0) / cs,
        fy = (y - y0) / cs,
        fz = (z - z0) / cs,
        i = Math.floor(fx),
        j = Math.floor(fy);
      let l = Math.floor(fz);
      if (i < 0 || j < 0 || l < 0 || i >= nx - 1 || j >= ny - 1 || l >= nz - 1) return raw(x, y, z);
      const a = fx - i,
        b = fy - j,
        out = [0, 0];
      for (let w = 0; w < 2; w++, l++) {
        const k = i + j * nx + l * sl,
          p = get(k, i, j, l),
          q = get(k + nx, i, j + 1, l),
          A = p + (get(k + 1, i + 1, j, l) - p) * a;
        out[w] = A + (q + (get(k + nx + 1, i + 1, j + 1, l) - q) * a - A) * b;
      }
      return out[0] + (out[1] - out[0]) * (fz - (l - 2));
    },
    raw,
  };
}
function grad(f, p, e) {
  const g = [
    f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]),
    f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]),
    f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e),
  ];
  return len(g) < 1e-7 ? UP : norm(g);
}
const num = (v, d) => (Number.isFinite(v) ? v : d),
  at = (A, t) => {
    const s = t * (A.length - 1),
      i = Math.min(A.length - 2, s | 0);
    return mix(A[i], A[i + 1], s - i);
  };
function build(B, S, sp) {
  const env = B.env,
    O = B.p.slice(),
    H = Math.max(0.15, num(S.h, sp.href)),
    crown = [];
  let R = clamp(num(S.r, H * 0.5), H * 0.12, H * 2.5) * (sp.hero ? 1 : 1.14),
    Htop = H,
    crownC = null;
  if (Array.isArray(S.crown)) {
    const list = S.crown.slice(0, 40);
    for (const c of list)
      c &&
        [0, 1, 2, 3].every((k) => Number.isFinite(c[k])) &&
        c[3] > 0 &&
        c[1] > O[1] + 0.15 * H &&
        c[1] < O[1] + 3 * H &&
        Math.hypot(c[0] - O[0], c[2] - O[2]) < H * 3 &&
        env.free(c[0], c[1], c[2]) > -Math.max(c[3], 0.04 * H) &&
        crown.push({ c: [c[0], c[1], c[2]], r: clamp(c[3], H * 0.04, H * 0.6) });
    if (crown.length) {
      let wsum = 0;
      crownC = [0, 0, 0];
      for (const l of crown) {
        const w = l.r * l.r;
        wsum += w;
        for (let k = 0; k < 3; k++) crownC[k] += l.c[k] * w;
      }
      ((crownC = scale(crownC, 1 / wsum)), (R = H * 0.25));
      for (const l of crown)
        ((R = Math.max(R, Math.hypot(l.c[0] - crownC[0], l.c[2] - crownC[2]) + l.r)),
          (Htop = Math.max(Htop, l.c[1] - O[1] + l.r)));
      for (let i = 0; i < crown.length; i++) crown[i].d = Math.hypot(crown[i].c[0] - O[0], crown[i].c[2] - O[2]);
      crown.sort((a, b) => a.d - b.d);
    }
  }
  const q = clamp(num(S.q, 0.7)),
    I = clamp(num(S.I, 0.6)),
    age = clamp(num(S.age, 0.6)),
    stress = clamp(num(S.stress, 0.15)),
    care = clamp(num(S.care, 0.3)),
    moist = clamp(num(S.moist, 0.5)),
    hero = sp.hero,
    mat = hero ? 0.45 + 0.55 * age : age;
  let cap = Number.isFinite(S.cap) && S.cap > 0 ? S.cap : costOf(sp.name, H, q);
  const ref = costOf(sp.name, H, 0.6);
  cap = Math.min(cap, hero ? 435e3 : 16e4);
  const det = clamp(Math.sqrt((cap * (hero ? 1.3 : 1)) / ref) * (0.6 + 0.6 * q), 0.15, 1.8),
    seed = (num(S.seed, 1) * 7919 + (hero ? 11 : 23)) >>> 0,
    rng = makeRng(seed),
    u = H / sp.href;
  let L = S.L && len(S.L) > 0.001 ? norm(S.L) : UP,
    sun = env.sun && len(env.sun) > 0.001 ? norm(env.sun) : L;
  sun[1] < 0.35 && (sun = norm([sun[0], 0.5, sun[2]]));
  let ox = num(S.off?.[0], 0),
    oz = num(S.off?.[1], 0),
    ol = Math.hypot(ox, oz);
  const given = ol,
    maxOff = R * (hero ? 1.4 : 0.7);
  ol > maxOff && ((ox *= maxOff / ol), (oz *= maxOff / ol), (ol = maxOff));
  let push = [0, 0];
  const probe = Math.min(3 * u, R * 0.7 + 0.05),
    hard = (x, y, z) => (env.shell ? Math.min(env.shell(x, y, z), 3 * u) : Math.min(env.free(x, y, z), 3 * u));
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU,
      c = Math.cos(a),
      s = Math.sin(a);
    let run = probe;
    for (let i = 1; i <= 8; i++) {
      const dd = (probe * i) / 8;
      if (hard(O[0] + c * dd, O[1] + H * 0.45, O[2] + s * dd) < 0) {
        run = dd;
        break;
      }
    }
    const w = 1 - run / probe;
    ((push[0] -= c * w), (push[1] -= s * w));
  }
  const pl = Math.hypot(push[0], push[1]),
    lh = Math.hypot(L[0], L[2]);
  if (lh > 0.001) {
    const k = (1 - I) * 0.18 * R;
    ((ox += (L[0] / lh) * k), (oz += (L[2] / lh) * k));
  }
  (Math.hypot(ox, oz) < 0.05 * R &&
    pl > 0.5 &&
    hero &&
    ((ox += (push[0] / pl) * 0.3 * R), (oz += (push[1] / pl) * 0.3 * R)),
    (ol = Math.hypot(ox, oz)));
  for (let k = 0; k < 10 && ol > 0.1 * R; k++) {
    const yy = Math.min(O[1] + H * 0.7, (env.roof ? env.roof(O[0], O[2]) : 1e9) - 0.15 * H);
    if (hard(O[0] + ox, yy, O[2] + oz) > 0.15 * R) break;
    ((ox *= 0.8), (oz *= 0.8), (ol *= 0.8));
  }
  crownC && ((ox = crownC[0] - O[0]), (oz = crownC[2] - O[2]), (ol = Math.hypot(ox, oz)));
  const C = [O[0] + ox, O[1], O[2] + oz],
    reachK = hero && !crownC ? ss(0.12, 0.4, Math.min(given, ol) / Math.max(R, 0.001)) : 0,
    F = makeField(env, O, C, R + reachK * 0.3 * H, Htop, u),
    f = F.f,
    fp = (p) => f(p[0], p[1], p[2]),
    gr0 = (p) => grad(f, p, 0.15 * u),
    ff =
      env.shaft && env.shell && !((S.opt | 0) & 64)
        ? (x, y, z) => {
            const v = f(x, y, z);
            if (v > 1) return v;
            const s = env.shaft(x, y, z);
            if (!(s < 1) || s - 0.06 > v + 0.1 || s - 0.06 < v - 0.12) return v;
            const dip = 0.12 + 0.4 * ss(0.35, 0.7, n3(x * 1.3 + 3, y * 1.3, z * 1.3));
            return Math.max(v, Math.min(s + dip, env.shell(x, y, z), env.solid ? env.solid(x, y, z) - 0.08 : 9));
          }
        : f;
  let head =
    ol > 0.08 * R
      ? Math.atan2(oz, ox)
      : pl > 0.5
        ? Math.atan2(push[1], push[0])
        : lh > 0.1
          ? Math.atan2(L[2], L[0])
          : rng() * TAU;
  const mir = rng.sign(),
    ground = (x, z) => {
      const g = env.ground(x, z);
      return Number.isFinite(g) && Math.abs(g - O[1]) < H * 0.25 ? g : O[1];
    },
    ns = rng() * 15,
    stretch = 1 + 0.1 * clamp(ol / R),
    ch = Math.cos(head),
    sh = Math.sin(head),
    radial = (x, z) => {
      const dx = x - C[0],
        dz = z - C[2],
        a = (dx * ch + dz * sh) / stretch,
        b = (-dx * sh + dz * ch) * (1 + (stretch - 1) * 0.5),
        an = Math.atan2(b, a),
        lob = 1 + 0.1 * (n3(Math.cos(an) * 1.3 + 5, Math.sin(an) * 1.3 + 5, ns) - 0.5) * 2.2;
      return Math.hypot(a, b) / (R * lob);
    },
    lowY = O[1] + H * (sp.low + 0.1 * (1 - I) * 0.6 + 0.04 * care),
    ceilAt = (x, z, from) => {
      let rf = env.roof ? env.roof(x, z) : 1e9,
        top = Math.min(O[1] + H, (Number.isFinite(rf) ? rf : 1e9) - 0.3 * u);
      for (let i = 0; i < 14 && top > from; i++) {
        const c = env.shell ? Math.min(env.shell(x, top, z), 9) : env.free(x, top, z);
        if (c > 0.2 * u) break;
        top -= Math.max(0.1 * u, 0.2 * u - c);
      }
      return top;
    },
    domeK = hero ? 0.16 : 0.24,
    topAt = (x, z, rr = radial(x, z)) => {
      const dome = O[1] + H * (1.02 - domeK * rr * rr);
      return Math.min(dome, O[1] + H, ceilAt(x, z, O[1] + H * 0.2) - 0.2 * u);
    },
    bm = B.bark,
    lm = B.leaf;
  (reserve(bm, Math.min(cap * 0.25, 4e5) | 0, Math.min(cap * 0.9, 2e6) | 0),
    reserve(lm, Math.min(cap * 0.15, 3e5) | 0, Math.min(cap * 0.5, 12e5) | 0));
  const tint = 0.94 + rng() * 0.1,
    T = {
      B,
      sp,
      env,
      O,
      H,
      u,
      I,
      L,
      age: mat,
      stress,
      care,
      moist,
      det,
      cap,
      f,
      raw: F.raw,
      hard,
      ground,
      head,
      mir,
      seed,
      bm,
      lm,
      ctx: {
        u,
        y0: O[1],
        phase: B.phase,
        stiff: clamp(B.stiff),
        style: 4,
        bark: sp.bark.map((v) => v * tint),
        moss: clamp(0.35 + 0.8 * moist + 0.3 * mat - 0.35 * care, 0.15, 1.1),
        wet: 0.05 + 0.25 * moist,
        bm,
      },
      seg: (n, lo = 5) => Math.max(lo, Math.round(n * (0.4 + 0.55 * det))),
      ff,
      Htop,
      crown: crownC ? crown : null,
      maxNodes: hero ? 146 : 100,
    };
  T.node = (parent, kind, pts, o) =>
    B.nodes.length >= T.maxNodes ? (B.bind(parent), parent) : B.node(parent, kind, pts, o);
  let tr = sp.trunkR * u * mix(0.7, 1.2, mat);
  const room = Math.min(hard(O[0], O[1] + H * 0.2, O[2]), Math.max(env.free(O[0], O[1] + H * 0.2, O[2]), tr * 0.6));
  (room < tr * 1.2 && (tr = Math.max(tr * 0.4, room * 0.8)), (T.tr = tr));
  let forkH = H * sp.fork * mix(1.12, 0.92, mat) + H * 0.05 * (1 - I);
  crownC && (forkH = clamp(Math.min(forkH, Math.min(...crown.map((l) => l.c[1] - O[1])) - 0.1 * H), 0.15 * H, forkH));
  const lean = Math.min(ol * 0.25, H * 0.08);
  let fork = [O[0] + ch * lean, O[1] + forkH, O[2] + sh * lean];
  for (let i = 0; i < 12; i++) {
    const c = f(fork[0], fork[1], fork[2]) - tr * 1.3;
    if (c >= 0) break;
    const g = gr0(fork);
    fork = [
      fork[0] + g[0] * Math.min(-c, 0.3 * u),
      fork[1] + g[1] * Math.min(-c, 0.2 * u) * 0.5,
      fork[2] + g[2] * Math.min(-c, 0.3 * u),
    ];
  }
  const bendS = rng.range(-1, 1) * 0.25 * u * (hero ? 1 : 1.3),
    axisCtl = [
      [O[0], O[1] - 0.15 * Math.min(1, u * 1.5), O[2]],
      [O[0] + ch * lean * 0.15, O[1] + forkH * 0.3, O[2] + sh * lean * 0.15],
      [mix(O[0], fork[0], 0.55) - sh * bendS, mix(O[1], fork[1], 0.65), mix(O[2], fork[2], 0.55) + ch * bendS],
      fork,
    ],
    axis = even(axisCtl, 24);
  ((T.fork = fork), (T.forkH = fork[1] - O[1]));
  const swayAt = (s) => 0.42 * Math.pow(clamp(s / (H * 1.1 + R * 0.3)), 1.2);
  ((T.swayAt = swayAt),
    (T.axisAt = (t) => {
      const s = clamp(t) * 24,
        i = Math.min(23, s | 0);
      return mix3(axis[i], axis[i + 1], s - i);
    }),
    (T.root = B.node(
      -1,
      'stem',
      axis.filter((_, i) => i % 4 === 0),
      { r: [tr * 1.2, tr * 0.8], fixed: !0 },
    )));
  const others = (p) => {
    let best = 9,
      g = null;
    for (const l of prim)
      for (let i = 3; i < l.P.length; i += 2) {
        const c = l.P[i],
          dd = Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - l.R[i];
        dd < best && ((best = dd), (g = c));
      }
    return [best, g];
  };
  function fit(P, pad, skip, it = 30) {
    const n = P.length - 1;
    let bad = 0;
    for (let k = 0; k < it; k++) {
      bad = 0;
      for (let i = 1; i <= n; i++) {
        const w = ss(0, 0.25, i / n),
          pd = (typeof pad == 'function' ? pad(i / n) : pad) * w;
        let p = P[i];
        const c = fp(p) - pd;
        if (c < 0) {
          bad++;
          const g = gr0(p);
          p = P[i] = madd(p, g, Math.min(0.35 * u, -c + 0.03 * u) * Math.max(0.3, w));
        }
        if (skip && w > 0.6 && k < it - 8) {
          const [dd, g] = others(p);
          if (g && dd < pd * 1.3) {
            const dir = norm(sub(p, g));
            P[i] = madd(p, len(dir) > 0.5 ? dir : UP, (pd * 1.3 - dd) * 0.3);
          }
        }
        const fl = ground(p[0], p[2]) + pd;
        P[i][1] < fl && (P[i][1] = fl);
      }
      if (!bad && k > 8) break;
      relax(P, 1, k < it - 6 ? 0.35 : 0.1);
    }
    let worst = 9,
      first = n + 1;
    for (let i = 2; i <= n; i++) {
      const c = fp(P[i]);
      i / n > 0.2 && ((worst = Math.min(worst, c)), c < 0 && i < first && (first = i));
    }
    return { worst, first };
  }
  function gesture(a, b, kind, r) {
    const D = dist(a, b),
      hx = b[0] - a[0],
      hz = b[2] - a[2],
      hl = Math.hypot(hx, hz) || 0.001,
      dx = hx / hl,
      dz = hz / hl,
      sx = -dz,
      sz = dx,
      dy = b[1] - a[1],
      s = r.sign(),
      side =
        (!hero && kind === 'branch' ? Math.min(D, 2.5 * u) : kind === 'long' ? Math.min(D, 6 * u) : D) *
        (kind === 'branch'
          ? r.range(0.1, 0.2)
          : kind === 'long'
            ? r.range(0.08, 0.12)
            : hero
              ? r.range(0.09, 0.16)
              : Math.min(kind === 'rise' ? r.range(0.07, 0.11) : r.range(0.1, 0.15), (0.55 * u) / Math.max(D, 0.001))) *
        s,
      G = {
        reach: [
          [0.12, 0.38, 0.04, 0.3],
          [0.32, 0.7, 0.06, 1],
          [0.56, 0.84, 0.01, 0.4],
          [0.8, 0.9, -0.02, -0.5],
        ],
        rise: [
          [0.28, 0.28, 0.02, 0.8],
          [0.42, 0.55, 0.03, 1.5],
          [0.72, 0.74, 0.02, 0.6],
          [0.85, 0.88, 0.02, -0.4],
        ],
        arch: [
          [0.15, 0.45, 0.06, 0.4],
          [0.4, 0.9, 0.12, 1],
          [0.65, 1, 0.07, 0.3],
          [0.85, 0.98, 0, -0.6],
        ],
        long: [
          [0.1, 0.5, 0.05, 0.4],
          [0.27, 0.9, 0.08, 1.3],
          [0.5, 1.02, 0.07, 0.3],
          [0.76, 1, 0.04, -0.9],
        ],
        sweep: [
          [0.16, 0.4, 0.06, 0.3],
          [0.4, 0.6, 0.01, 1],
          [0.66, 0.7, -0.035, 0.5],
          [0.86, 0.85, -0.02, -0.4],
        ],
        splay: [
          [0.14, 0.26, 0.03, 0.5],
          [0.36, 0.5, 0.05, 1.3],
          [0.6, 0.66, 0.02, 0.6],
          [0.8, 0.84, 0.03, -0.6],
        ],
        vase: [
          [0.3, 0.3, -0.02, 0.4],
          [0.58, 0.55, -0.02, 1],
          [0.78, 0.75, 0, 0.5],
          [0.92, 0.9, 0.02, -0.3],
        ],
        branch: [
          [0.28, 0.22, 0.07, 0.9],
          [0.62, 0.55, 0.08, 0.7],
        ],
      }[kind],
      out = [a.slice()];
    for (const [al, upf, lift, sd] of G) {
      const j = r.range(0.8, 1.25),
        l2 = Math.max(-D * 0.1, lift * D * j) + (kind === 'rise' ? 0 : 0.012 * D * r.gauss());
      out.push([a[0] + hx * al + sx * side * sd, a[1] + dy * upf + l2, a[2] + hz * al + sz * side * sd]);
    }
    return (out.push(b.slice()), out);
  }
  function route(a, b, kind, r, r0, n, skip, minPad) {
    let best = null;
    for (let k = 0; k < 4; k++) {
      const tgt =
        k === 3 ? (kind === 'long' ? b : mix3(a, b, 0.65)) : k === 2 && kind !== 'long' ? add(b, [0, 0.4 * u, 0]) : b;
      let ctl = gesture(a, tgt, k === 1 && kind !== 'sweep' && kind !== 'long' ? 'branch' : kind, r);
      if (kind === 'long' && k > 1) {
        const m_ = k === 2 ? [0, 1 * u, 0] : [(b[2] - a[2]) * -0.18 * mir, 0.6 * u, (b[0] - a[0]) * 0.18 * mir];
        ctl = ctl.map((p, i) => (i && i < ctl.length - 1 ? madd(p, m_, Math.sin((i / (ctl.length - 1)) * 3.14)) : p));
      }
      const P2 = even(ctl, n),
        res = fit(P2, (t) => r0 * mix(1, 0.3, t) + (minPad ?? 0.08 * u), skip, k ? 24 : 30),
        sc = res.first;
      if (((!best || sc > best.sc) && (best = { P: P2, sc }), res.worst > 0)) break;
    }
    let P = best.P;
    if (best.sc <= n) {
      const e = Math.max(3, best.sc - 2);
      P = even(P.slice(0, e), Math.max(4, e), !1);
    }
    return P;
  }
  function addLimb(P, r0, r1, s0, parent, order, o = {}) {
    const n = P.length,
      Ls = [s0];
    for (let i = 1; i < n; i++) Ls.push(Ls[i - 1] + dist(P[i], P[i - 1]));
    const len_ = Ls[n - 1] - s0,
      col = o.collar ?? 0.45,
      Rr = P.map((_, i) => {
        const t = i / (n - 1);
        return (
          mix(r0, r1, Math.pow(t, o.kind === 'long' ? 0.7 : o.kind === 'sweep' && o.propLimb ? 1.3 : 1.1)) *
          (1 + col * Math.exp(-(Ls[i] - s0) / (r0 * 2.2)))
        );
      }),
      W = Ls.map((s) => swayAt(s));
    return { P, R: Rr, W, Ls, s0, len: len_, parent, order, r0, r1, node: parent ? parent.node : T.root, ...o };
  }
  const openness = (p, rad) => {
    let s = clamp(fp(p) / (rad * 1.2), -1, 1);
    for (let k = 0; k < 6; k++) {
      const a = k * 1.047,
        v = f(p[0] + Math.cos(a) * rad, p[1] + (k & 1 ? 0.3 : -0.3) * rad, p[2] + Math.sin(a) * rad);
      s += clamp(v / (0.4 * u), -1, 1) * 0.25;
    }
    return s;
  };
  for (const lb of crown) {
    let b = [lb.c[0], lb.c[1] - lb.r * 0.3, lb.c[2]],
      bs = -1e9;
    const need = Math.min(0.35 * u, lb.r * 0.35);
    if (fp(b) < need)
      for (let k = 0; k < 40; k++) {
        const a = k * GOLD,
          q2 = (0.15 + (0.6 * k) / 40) * lb.r,
          p = [lb.c[0] + Math.cos(a) * q2, lb.c[1] + ((k % 5) - 2.5) * 0.14 * lb.r, lb.c[2] + Math.sin(a) * q2],
          sc = Math.min(fp(p), need * 1.5) - q2 * 0.15;
        sc > bs && ((bs = sc), (b = p));
      }
    lb.aim = b;
  }
  const prim = [];
  if (hero && env.prop && env.prop.length >= 3 && [0, 1, 2].every((k) => Number.isFinite(env.prop[k]))) {
    const pp = [env.prop[0], env.prop[1], env.prop[2]],
      dh = Math.hypot(pp[0] - O[0], pp[2] - O[2]),
      dy = pp[1] - O[1];
    if (dh > tr * 1.8 && dh < Math.min(crownC ? 9e9 : R * 1.3 + tr, H * 0.8) && dy > tr * 2 && dy < H * 0.75) {
      const r0 = tr * 0.6 * 0.95,
        r1 = r0 * 0.18,
        dirx = (pp[0] - O[0]) / dh,
        dirz = (pp[2] - O[2]) / dh,
        att = clamp((dy - 0.35 * dh) / T.forkH, 0.55, 0.95),
        a = T.axisAt(att),
        sit = [pp[0], pp[1] + r0 * 0.8, pp[2]],
        s = rng.sign(),
        ax_ = sit[0] - a[0],
        az_ = sit[2] - a[2],
        al = Math.hypot(ax_, az_) || 1,
        ctl = [
          a,
          [
            a[0] + ax_ * 0.28 - (az_ / al) * 0.15 * u * s,
            mix(a[1], sit[1], 0.62) + 0.12 * u,
            a[2] + az_ * 0.28 + (ax_ / al) * 0.15 * u * s,
          ],
          [
            a[0] + ax_ * 0.62 - (az_ / al) * 0.08 * u * s,
            sit[1] + (a[1] < sit[1] ? -0.04 : 0.04) * u,
            a[2] + az_ * 0.62 + (ax_ / al) * 0.08 * u * s,
          ],
          sit,
        ],
        A = even(ctl, 10);
      let end = null,
        bs = -1e9;
      const b0 = Math.atan2(dirz, dirx);
      for (const lb of crown) {
        const q2 = lb.aim,
          dx = q2[0] - sit[0],
          dz = q2[2] - sit[2],
          dd = Math.hypot(dx, dz);
        if (dd < 1.2 * u || dd > 5 * u) continue;
        const fw = (dx * dirx + dz * dirz) / dd;
        if (fw < 0.3) continue;
        const sc = fw * 3 + (dd / u) * 0.3 - (Math.max(0, q2[1] - sit[1]) / u) * 0.8;
        sc > bs && ((bs = sc), (end = q2));
      }
      if (end) for (const lb of crown) lb.aim === end && (lb.term = !0);
      else
        for (let k = 0; k < 40; k++) {
          const an2 = b0 + rng.range(-1, 1),
            dd = rng.range(1.8, 3.2) * u,
            p = [sit[0] + Math.cos(an2) * dd, sit[1] + rng.range(0.3, 1.1) * u, sit[2] + Math.sin(an2) * dd];
          let sc = openness(p, 0.8 * u) * 1.5 - Math.abs(an2 - b0) * 1.2 - Math.max(0, radial(p[0], p[2]) - 0.95) * 4;
          sc > bs && ((bs = sc), (end = p));
        }
      const an = Math.atan2(end[2] - sit[2], end[0] - sit[0]),
        Bp = even(
          [
            sit,
            [sit[0] + dirx * 0.7 * u, sit[1] + 0.12 * u, sit[2] + dirz * 0.7 * u],
            [
              mix(sit[0], end[0], 0.6) - Math.sin(an) * 0.3 * u * s,
              mix(sit[1], end[1], 0.4) + 0.1 * u,
              mix(sit[2], end[2], 0.6) + Math.cos(an) * 0.3 * u * s,
            ],
            end,
          ],
          10,
        );
      fit(Bp, (t) => 0.25 * u, !1, 20);
      const P = A.concat(Bp.slice(1));
      for (let k = 0; k < 4; k++) {
        const keep = P[10].slice();
        (relax(P, 1, 0.4), (P[10] = keep));
      }
      const l = addLimb(P, r0, r1, T.forkH * att, null, 1, {
        kind: 'sweep',
        att,
        girth: 0.95,
        collar: 0.3,
        propLimb: !0,
      });
      l.prop = (l.Ls[10] - l.s0) / l.len;
      const want2 = pp[1] + l.R[10] * 1.07;
      for (let i = 1; i < P.length; i++) P[i][1] += (want2 - sit[1]) * Math.exp(-(((i - 10) / 3) ** 2));
      ((T.prop = pp), prim.push(l));
    }
  }
  const lobes = crown.slice();
  for (const lb of lobes) lb.term && prim[0] && (lb.l = prim[0]);
  if (crownC) {
    const free_ = lobes.filter((lb) => !lb.term),
      nArm = Math.min(
        free_.length,
        hero ? clamp(Math.round(1.5 + lobes.length * 0.35), 2, 5) : clamp(Math.round(1.5 + lobes.length * 0.4), 3, 4),
      ),
      hub0 = T.fork,
      heads = [],
      bear = (l) => Math.atan2(l.c[2] - O[2], l.c[0] - O[0]);
    for (let k = 0; k < nArm; k++) {
      let bs = -1e9,
        best = null;
      for (const lb of free_) {
        if (heads.includes(lb)) continue;
        let sc = lb.d * 0.6 + lb.r * 0.8;
        for (const o of [...heads, ...lobes.filter((o2) => o2.term)]) {
          const dd = dist(o.c, lb.c);
          ((sc -=
            Math.max(0, (hero ? 4.5 : 3.5) * u - dd) * 2.5 +
            Math.max(0, 0.8 - Math.abs(angDiff(bear(lb), bear(o)))) * 5 * u),
            dd < 1.6 * u && (sc -= 20 * u));
        }
        sc > bs && ((bs = sc), (best = lb));
      }
      if (!best || (k > 1 && bs < -6 * u)) break;
      heads.push(best);
    }
    const groupsL = heads.map((h) => ({ h, mem: [h] }));
    for (const lb of free_) {
      if (heads.includes(lb)) continue;
      let g = groupsL[0],
        bd = 1e9;
      for (const G of groupsL) {
        const e = G.h.c,
          vx = e[0] - hub0[0],
          vz = e[2] - hub0[2],
          t = clamp(((lb.c[0] - hub0[0]) * vx + (lb.c[2] - hub0[2]) * vz) / Math.max(vx * vx + vz * vz, 1e-6), 0.3, 1),
          dd = Math.hypot(lb.c[0] - hub0[0] - vx * t, lb.c[2] - hub0[2] - vz * t, (lb.c[1] - e[1]) * 0.7);
        dd < bd && ((bd = dd), (g = G));
      }
      g && g.mem.push(lb);
    }
    for (const G of groupsL) {
      ((G.w = 0), (G.c = [0, 0, 0]));
      for (const lb of G.mem) {
        const w = lb.r * lb.r;
        ((G.w += w), (G.c = madd(G.c, lb.aim, w)));
      }
      ((G.c = scale(G.c, 1 / G.w)), (G.far = G.mem.reduce((a, b) => (b.d > a.d ? b : a))));
    }
    groupsL.sort((a, b) => b.w - a.w);
    const wmax = groupsL[0]?.w || 1;
    groupsL.forEach((G, k) => {
      const att = (hero ? [1, 0.88, 1, 0.8, 0.95] : [1, 0.8, 0.92, 0.68])[k],
        a = T.axisAt(att),
        best = G.far;
      let b = best.aim.slice();
      if (hero) {
        const hb = Math.hypot(b[0] - a[0], b[2] - a[2]),
          back = clamp((hb - 2 * u) * 0.25, 0, best.r * 0.55) / Math.max(hb, 0.001),
          b2 = [b[0] - (b[0] - a[0]) * back, b[1], b[2] - (b[2] - a[2]) * back];
        fp(b2) > 0.25 * u && (b = b2);
      } else {
        const aimc = mix3(G.c, b, 0.5),
          Da = dist(a, aimc),
          frac = clamp(
            Math.min(1 - (1.1 * u) / Math.max(Da, 0.001), ((k ? 2.5 : 3.2) * u) / Math.max(Da, 0.001)),
            0.45,
            0.78,
          ),
          b2 = mix3(a, aimc, frac);
        b2[1] = mix(a[1], aimc[1], frac + 0.08);
        let pick_ = null,
          ps = -1e9;
        for (let i = 0; i < 60; i++) {
          const fr = i ? clamp(frac + rng.range(-0.15, 0.2), 0.4, 0.9) : frac,
            tg_ = i % 3 === 2 ? b : aimc,
            an = rng() * TAU,
            off_ = i ? rng() * 0.9 * u : 0,
            c = [
              mix(a[0], tg_[0], fr) + Math.cos(an) * off_,
              mix(a[1], tg_[1], Math.min(1, fr + (i ? rng.range(0, 0.18) : 0.08))),
              mix(a[2], tg_[2], fr) + Math.sin(an) * off_,
            ];
          let sc = (Math.min(fp(c), 0.5 * u) / u) * 4 - dist(c, b2) / u - (dist(c, tg_) / u) * 0.5;
          for (const t of [0.3, 0.5, 0.7, 0.85]) sc -= Math.max(0, 0.15 - fp(mix3(a, c, t)) / u) * 3;
          sc > ps && ((ps = sc), (pick_ = c));
        }
        b = pick_;
      }
      const D = dist(a, b),
        girth = clamp(
          (hero ? 0.72 : k ? 0.62 : 0.8) + (hero ? 0.4 : 0.3) * Math.sqrt(G.w / wmax),
          hero ? 0.7 : 0.6,
          1.15,
        ),
        r0 = tr * (hero ? 0.58 : 0.68) * girth,
        via = hero
          ? G.mem.filter((lb) => {
              if (lb === best) return !1;
              const t =
                ((lb.c[0] - a[0]) * (b[0] - a[0]) + (lb.c[2] - a[2]) * (b[2] - a[2])) /
                Math.max(1e-6, (b[0] - a[0]) ** 2 + (b[2] - a[2]) ** 2);
              return t < 0.3 || t > 0.8
                ? !1
                : Math.hypot(lb.c[0] - mix(a[0], b[0], t), lb.c[2] - mix(a[2], b[2], t)) < lb.r * 0.6 &&
                    Math.abs(lb.c[1] - b[1]) < 1.2 * u;
            })
          : [],
        n = clamp(Math.round(D / (0.3 * u)), 12, 26);
      let P = null;
      if (via.length) {
        const v = via[0],
          vm = [v.aim[0], Math.max(v.aim[1] - v.r * 0.12, mix(a[1], b[1], 0.85)), v.aim[2]],
          c1 = gesture(a, vm, 'long', rng),
          c2 = gesture(vm, b, 'branch', rng);
        ((c1[3][1] = Math.min(c1[3][1], vm[1] + 0.3 * u)), (c1[4][1] = Math.min(c1[4][1], vm[1] + 0.2 * u)));
        const Q = even([...c1, ...c2.slice(1)], n);
        fit(Q, (t) => r0 * mix(1, 0.3, t) + 0.06 * u, !0, 30).worst > 0 && (P = Q);
      }
      const rise = Math.hypot(b[0] - a[0], b[2] - a[2]) < (b[1] - a[1]) * 1.1;
      if (
        ((P ||= route(
          a,
          b,
          hero ? (D > 4 * u ? 'long' : 'reach') : rise ? 'rise' : k === 0 ? 'splay' : k % 2 ? 'reach' : 'splay',
          rng,
          r0,
          n,
          !0,
          0.06 * u,
        )),
        !hero)
      ) {
        let dev_ = 0;
        for (let i = 1; i < P.length - 1; i++) {
          const c_ = mix3(P[0], P[P.length - 1], i / (P.length - 1));
          dev_ = Math.max(dev_, Math.abs(c_[1] - P[i][1]));
        }
        if (dev_ > 0.2 * D + 0.2 * u && k > 0 && prim.length) return;
      }
      if ((relax(P, 3, 0.4), plen(P) < 0.4 * u)) return;
      const l = addLimb(P, r0 * 0.95, r0 * 0.12, T.forkH * att, null, 1, { kind: 'long', att, girth, collar: 0.3 });
      (prim.push(l), hero && ((best.term = !0), (best.l = l)));
      for (const lb of G.mem) lb.arm = l;
    });
    const bridges = [],
      near_ = [];
    for (let i = 0; i < crown.length; i++)
      for (let j = i + 1; j < crown.length; j++) {
        const A = crown[i],
          Bq = crown[j],
          d = Math.hypot(A.c[0] - Bq.c[0], A.c[2] - Bq.c[2]),
          rr = A.r + Bq.r;
        d > rr * 0.75 && d < rr + 1.6 * u && Math.abs(A.c[1] - Bq.c[1]) < 2.2 * u && near_.push([A, Bq, d / rr]);
      }
    near_.sort((a, b) => a[2] - b[2]);
    for (const [A, Bq] of near_) {
      if (bridges.length >= crown.length) break;
      const c = mix3(A.c, Bq.c, 0.5);
      c[1] -= 0.1 * u;
      const r_ = Math.min(A.r, Bq.r) * (0.7 + 0.2 * rng());
      [...crown, ...bridges].some((o) => Math.hypot(o.c[0] - c[0], o.c[2] - c[2]) < o.r * 0.75) ||
        fp(c) < 0.3 * u ||
        bridges.push({ c, r: r_, bridge: !0, skirt: !0, aim: [c[0], c[1] - r_ * 0.3, c[2]], arm: A.arm || Bq.arm });
    }
    lobes.push(...bridges);
    const skirtFree = (c, r_) =>
      fp(c) > 0.35 * u &&
      !lobes.some((o) => Math.hypot(o.c[0] - c[0], o.c[2] - c[2], (o.c[1] - c[1]) * 1.3) < (o.r + r_) * 0.62);
    let sd = rng.sign();
    if (!hero)
      for (let k = 0; k < 16; k++) {
        const an = head + (k % 2 ? 1 : -1) * k * 0.3,
          dd = (0.5 + (k % 4) * 0.4) * u,
          c = [
            hub0[0] + Math.cos(an) * dd,
            hub0[1] + Math.max(1.8 * u, (crownC[1] - hub0[1]) * 0.7) + (k >> 2) * 0.25 * u,
            hub0[2] + Math.sin(an) * dd,
          ],
          r_ = rng.range(1, 1.25) * u;
        if (skirtFree(c, r_)) {
          lobes.push({ c, r: r_, skirt: !0, aim: [c[0], c[1] - r_ * 0.3, c[2]] });
          break;
        }
      }
    for (const l of prim) {
      if (l.kind !== 'long') continue;
      const e = l.P[l.P.length - 1],
        tgt = hero ? e : groupsL.find((G) => G.h.arm === l)?.far.aim || e;
      let made_ = 0;
      const many = hero ? 1 : dist(l.P[0], tgt) > 4 * u ? 3 : 2;
      for (let t = hero ? 0.55 : 0.45; t < 0.97 && made_ < many; t += hero ? 0.17 : 0.12) {
        const i = Math.round(Math.min(1, t) * (l.P.length - 1)),
          p = hero ? l.P[i] : mix3(l.P[0], tgt, t),
          tg = norm(sub(l.P[Math.min(l.P.length - 1, i + 1)], l.P[i - 1]));
        sd = -sd;
        const lat = sd * rng.range(0.7, 1.3) * u,
          r_ = rng.range(0.85, 1.15) * u * (hero ? 1.1 : 1),
          c = [
            p[0] - tg[2] * lat,
            Math.max(
              p[1] + (hero ? 0.3 : 0.55) * u,
              hero ? O[1] + H * 0.52 : Math.max(O[1] + H * 0.5, T.fork[1] + 1.5 * u),
            ),
            p[2] + tg[0] * lat,
          ];
        skirtFree(c, r_) && (made_++, lobes.push({ c, r: r_, skirt: !0, aim: [c[0], c[1] - r_ * 0.35, c[2]], arm: l }));
      }
    }
  }
  if (reachK > 0.2) {
    const arms = [
      [0.05, 0.8, 0.6, 1.1, 1],
      [-0.45 * mir, 0.72, 0.68, 0.95, 1],
      [0.5 * mir, 0.66, 0.58, 0.9, 0.9],
    ];
    for (const [az0, rk, hk, girth, att] of arms) {
      const az = head + az0 + rng.range(-0.1, 0.1),
        a = T.axisAt(att);
      let best = null,
        bs = -1e9;
      const want2 = Math.max(ol + 0.3 * R, mix(ol, Math.min(rk * H, ol + R * 0.75), reachK));
      for (let k = 0; k < 80; k++) {
        const da = k ? rng.range(-0.3, 0.3) : 0,
          dd = want2 * (k ? rng.range(0.75, 1.05) : 1),
          x = O[0] + Math.cos(az + da) * dd,
          z = O[2] + Math.sin(az + da) * dd,
          y = Math.min(O[1] + H * (hk + (k ? rng.range(-0.05, 0.08) : 0)), ceilAt(x, z, O[1] + H * 0.2) - 0.9 * u),
          p = [x, y, z];
        let sc = openness(p, 0.8 * u) * 2 - Math.abs(da) * 3 - (1 - dd / want2) * 4;
        fp(p) < 0.4 * u && (sc -= 4);
        for (const t of [0.4, 0.6, 0.8]) {
          const m_ = mix3(a, p, t);
          ((m_[1] = mix(a[1], p[1], Math.min(1, t * 1.5))), fp(m_) < 0.1 * u && (sc -= 1.2));
        }
        for (const l2 of prim) sc -= Math.max(0, 3 * u - dist(p, l2.P[l2.P.length - 1])) / u;
        sc > bs && ((bs = sc), (best = p));
      }
      const r0 = tr * 0.6 * girth,
        P = route(a, best, 'long', rng, r0, 24, !0, 0.06 * u);
      if ((relax(P, 3, 0.4), plen(P) < 2 * u)) continue;
      const l = addLimb(P, r0, r0 * 0.18, T.forkH * att, null, 1, { kind: 'long', att, girth, collar: 0.3 });
      prim.push(l);
      let sd = rng.sign();
      for (let t = rng.range(0.42, 0.52); ; t += rng.range(0.14, 0.2)) {
        const tt = Math.min(1, t),
          i = Math.round(tt * (P.length - 1)),
          p = P[i],
          tg = norm(sub(P[Math.min(P.length - 1, i + 1)], P[i - 1])),
          lat = tt >= 1 ? 0 : sd * rng.range(0.7, 1.5) * u,
          rr = rng.range(1.25, 1.65) * u * (tt >= 1 ? 1.1 : 1);
        sd = -sd;
        const x = p[0] - tg[2] * lat,
          z = p[2] + tg[0] * lat,
          y = clamp(p[1] + rng.range(0, 0.8) * u, O[1] + H * 0.56, O[1] + H * 0.74);
        if (
          (f(x, y, z) > 0.2 * u &&
            (lobes.some((o) => dist(o.c, [x, y, z]) < (o.r + rr) * 0.6) ||
              lobes.push({ c: [x, y, z], r: rr, l, broken: !0, term: tt >= 1 })),
          tt >= 1)
        )
          break;
      }
    }
  }
  const armed = prim.some((l) => l.kind === 'long');
  for (let i = 0; i < sp.roles.length && !crownC; i++) {
    if ((T.prop && sp.roles[i][4] === 'sweep') || (armed && i === 0)) continue;
    const [az0, reach, hf, girth, kind, att] = sp.roles[i],
      sweepy = kind === 'sweep',
      az = head + az0 * mir + rng.range(-0.2, 0.2);
    let best = null,
      bs = -1e9;
    const a = T.axisAt(att),
      ctr = sweepy ? [mix(O[0], C[0], 0.6), 0, mix(O[2], C[2], 0.6)] : C;
    for (let k = 0; k < 70; k++) {
      const spread = sweepy ? 1.5 : 0.75,
        da = k ? rng.range(-spread, spread) : 0,
        rr = Math.min(reach * (k ? rng.range(0.6, 1.2) : 1), hero ? 9 : 0.7),
        x = ctr[0] + Math.cos(az + da) * rr * R * 0.95,
        z = ctr[2] + Math.sin(az + da) * rr * R * 0.95,
        top = topAt(x, z) - (hero ? 0.7 : 0.56) * u;
      let y = sweepy
        ? Math.max(O[1] + H * (hero ? 0.36 : 0.4), a[1] + (hero ? 0.05 : 0.08) * H) +
          (k ? rng.range(-0.05, 0.1) * H : 0)
        : mix(Math.min(lowY, top - 0.5 * u), top, clamp(hf + (k ? rng.range(-0.2, 0.2) : 0) - 0.05));
      sweepy && (y = Math.min(y, top));
      const p = [x, y, z];
      let sc = openness(p, 0.9 * u) * 2 - Math.abs(da) * 0.9 - Math.abs(rr - reach) * 1.5;
      fp(p) < 0.35 * u && (sc -= 3);
      for (const l2 of prim) {
        const dd = dist(p, l2.P[l2.P.length - 1]);
        sc -= (Math.max(0, 0.55 * R - dd) / R) * 6;
      }
      ((sc += 0.3 * (Math.cos(az + da) * L[0] + Math.sin(az + da) * L[2])),
        sweepy && (sc += (1 - (Math.abs(y - (O[1] + H * 0.36)) / H) * 4) * 0.5));
      const mid = mix3(a, p, 0.6);
      (fp(mid) < 0.1 * u && (sc -= 1.5), sc > bs && ((bs = sc), (best = p)));
    }
    const r0 = tr * (hero ? 0.6 : 0.62) * girth,
      P = route(a, best, kind, rng, r0, 18, !0);
    if ((relax(P, 3, 0.4), plen(P) < 0.4 * u)) continue;
    const l = addLimb(P, r0, r0 * 0.2, T.forkH * att, null, 1, { kind, att, girth, collar: 0.3 });
    prim.push(l);
  }
  T.prim = prim;
  const sU = norm(cross(sun, Math.abs(sun[1]) > 0.99 ? [1, 0, 0] : UP)),
    sV = cross(sU, sun),
    toS = (c) => [dot(c, sU), dot(c, sV)],
    pu = (x, y, z) => x * sU[0] + y * sU[1] + z * sU[2],
    pv = (x, y, z) => x * sV[0] + y * sV[1] + z * sV[2],
    holes = [],
    nHoles = (hero ? (crownC ? 2 : 3) : 1) + (stress > 0.6 ? 1 : 0),
    coverT = clamp(
      0.84 + 0.04 * (I - 0.6) - 0.08 * (stress - 0.15) - 0.03 * (care - 0.3),
      hero || crownC ? 0.82 : 0.74,
      0.88,
    ),
    gapF = 2.6 / u,
    gapT = mix(0.3, 0.2, clamp((coverT - 0.72) / 0.18)),
    gap = (x, y, z) => {
      const su = pu(x, y, z),
        sv = pv(x, y, z),
        nn = n3(su * gapF * 0.6, sv * gapF * 0.6, ns + 3);
      let g = -1;
      for (let i = 0; i < holes.length; i++) {
        const h = holes[i],
          du = (su - h[0]) / h[3],
          dv = (sv - h[1]) * h[3],
          e = h[2] * (0.4 + 1.2 * nn) - Math.sqrt(du * du + dv * dv);
        e > g && (g = e);
      }
      if (g > 0) return g;
      const cl = n3(su * gapF * 0.45 + 9, sv * gapF * 0.45, ns + 7),
        sm = n3(su * gapF * 1.2, sv * gapF * 1.2, ns + 1);
      return Math.max(g, (gapT + (cl - 0.5) * 0.3 - sm) * u * 1.5);
    },
    pads = [],
    padR0 = sp.padR * u * clamp(Math.sqrt(R / (H * (hero ? 0.65 : 0.45))), 0.6, 1.4);
  let lobeA = 0;
  for (const l of lobes) lobeA += l.r * l.r;
  const lobeMin = Math.sqrt(lobeA / (hero ? 60 : 40)),
    tryPad = (p, rad, lay) => {
      if (!prim.length) return null;
      const hh = Math.max(0.12 * u, ((rad * sp.padH) / (sp.padR * 0.8)) * 0.8 * rng.range(0.8, 1.25)),
        p0 = p;
      p = p.slice();
      for (let i = 0; i < 6; i++) {
        const c = T.ff(p[0], p[1], p[2]) - hh * (lay === -2 ? 0.7 : 0.9);
        if (c >= 0) break;
        if (((p = madd(p, gr0(p), Math.min(0.3 * u, -c))), i === 5)) return null;
      }
      if (
        dist(p, p0) > (lay === -2 ? 1 : 0.7) * u ||
        (lay >= 0 && p[1] < Math.min(lowY, p0[1]) - 0.5 * u) ||
        (lay >= 0 && p[1] < O[1] + H * 0.3) ||
        (radial(p[0], p[2]) > 1.05 && lay >= 0)
      )
        return null;
      lay !== -2 && p[1] > O[1] + H - hh * 0.6 && (p[1] = O[1] + H - hh * 0.6);
      for (const o of pads) {
        const dx = (p[0] - o.c[0]) / (o.r + rad),
          dz = (p[2] - o.c[2]) / (o.r + rad),
          dy = (p[1] - o.c[1]) / ((o.h + hh) * (lay === -2 ? 2.2 : 1.7));
        if (dx * dx + dz * dz + dy * dy < 0.36) return null;
      }
      if (gap(p[0], p[1], p[2]) > (lay === -2 ? 0.4 : 0.25) * rad) return null;
      const pad = {
        c: p,
        r: rad,
        h: hh,
        lay,
        ph: rng() * 15,
        tilt: [rng.range(-0.2, 0.2), rng.range(-0.2, 0.2)],
        lobes: rng.int(3, 5),
        la: rng() * 6,
      };
      return (pads.push(pad), pad);
    },
    masses = [],
    MR = R * (hero ? 0.42 : 0.55),
    addMass = (x, z, top, rad, l, sw = !1) => {
      const tp = sw ? top : Math.min(top, topAt(x, z, Math.min(1, radial(x, z)))),
        M = {
          l,
          c: [x, tp - (sw ? 0.4 * u : 0.9 * u), z],
          r: rad,
          top: tp,
          sw,
          dep: (sw ? 0.75 : hero ? 1.9 : 1.5) * u * rng.range(0.8, 1.2) * clamp(rad / MR, 0.7, 1.2),
          val: rng.range(0.88, 1.12),
          hue: rng.range(-1, 1),
          i: masses.length,
        };
      return (masses.push(M), M);
    };
  let lead = null;
  for (const lb of lobes) {
    const M = {
      l: lb.l || null,
      c: lb.c.slice(),
      r: lb.r,
      top: lb.c[1] + lb.r * 0.5,
      sw: !!(lb.l && lb.l.kind === 'sweep'),
      dep: lb.r * 1.05,
      lobe: lb,
      val: rng.range(0.9, 1.1),
      hue: rng.range(-1, 1),
      i: masses.length,
    };
    masses.push(M);
  }
  for (const l of prim) {
    if (crownC || l.kind === 'long') continue;
    const e = l.P[l.P.length - 1];
    if (l.kind === 'sweep') {
      addMass(e[0], e[2], e[1] + (hero ? 0.85 : 0.7) * u, R * (hero ? 0.23 : 0.32), l, !0);
      continue;
    }
    if (masses.some((M2) => !M2.sw && Math.hypot(e[0] - M2.c[0], e[2] - M2.c[2]) < MR * (hero ? 1.3 : 1))) continue;
    const M = addMass(e[0], e[2], e[1] + (hero ? 1.2 : 1) * u, MR * rng.range(0.85, 1.15) * (0.8 + 0.25 * l.girth), l);
    (!lead || M.top > lead.top) && (lead = M);
  }
  if (lead) {
    const e = lead.l.P[lead.l.P.length - 1];
    ((lead.r *= 1.2),
      (lead.top = Math.min(topAt(lead.c[0], lead.c[2], Math.min(1, radial(lead.c[0], lead.c[2]))), e[1] + 1 * u)),
      (lead.dep *= 1.15));
  }
  const want = crownC ? 0 : armed ? lobes.length + 6 : hero ? 12 : 11,
    sep = hero ? 0.55 : 0.45;
  for (let n = 0; n < 12 && masses.filter((M) => !M.sw).length < want; n++) {
    let bs = -1,
      bc = null;
    for (let k = 0; k < 60; k++) {
      const a = rng() * TAU,
        rr = Math.sqrt(rng()) * 0.85 * R,
        x = C[0] + Math.cos(a) * rr * (1 + (stretch - 1)),
        z = C[2] + Math.sin(a) * rr,
        rad_ = radial(x, z);
      if (rad_ > 0.8) continue;
      let d = 9;
      for (const M of masses) M.sw || (d = Math.min(d, Math.hypot(x - M.c[0], z - M.c[2]) / (M.r + MR)));
      const top = topAt(x, z, rad_),
        y = Math.max(Math.min(lowY + 1.2 * u, top), top - (n % 2 ? rng.range(1, 2) : rng.range(0.1, 0.8)) * u);
      if (f(x, y - 0.6 * u, z) < 0.4 * u) continue;
      const s = Math.min(d, 1.3) + 0.1 * rng();
      s > bs && ((bs = s), (bc = [x, z, y]));
    }
    if (!bc || bs < sep) break;
    addMass(bc[0], bc[1], bc[2], MR * rng.range(0.8, 1.05) * clamp(bs * 1.05, 0.8, 1.05), null);
  }
  if (!hero && !crownC)
    for (const M of masses)
      M.sw ||
        (M.top = Math.min(Math.max(M.top, Math.min(lowY + 1.4 * u, topAt(M.c[0], M.c[2], 0.8))), M.top + 1.5 * u));
  if (hero)
    for (let i = 0; i < masses.length; i++)
      for (let j = 0; j < i; j++) {
        const A = masses[i],
          Bq = masses[j];
        A.sw ||
          Bq.sw ||
          A === lead ||
          A.lobe ||
          Bq.lobe ||
          (Math.hypot(A.c[0] - Bq.c[0], A.c[2] - Bq.c[2]) < (A.r + Bq.r) * 1.05 &&
            Math.abs(A.top - Bq.top) < 0.8 * u &&
            ((A.top = Math.max(Math.min(lowY + 1.6 * u, A.top), Bq.top - 1 * u)),
            Math.abs(A.top - Bq.top) < 0.5 * u && Bq !== lead && (Bq.top -= 0.7 * u)));
      }
  for (const M of masses) !M.sw && !M.lobe && (M.c[1] = M.top - M.dep * 0.7);
  {
    const up = masses.filter((M) => !M.sw),
      cand = [];
    for (let i = 0; i < up.length; i++)
      for (let j = i + 1; j < up.length; j++) {
        const A = up[i],
          Bq = up[j];
        Math.hypot(A.c[0] - Bq.c[0], A.c[2] - Bq.c[2]) < (A.r + Bq.r) * 1.5 && cand.push([rng(), mix3(A.c, Bq.c, 0.5)]);
      }
    for (const [, c] of cand.sort((a, b) => a[0] - b[0])) {
      if (holes.length >= nHoles) break;
      const [hu, hv] = toS(c);
      holes.some((h) => Math.hypot(h[0] - hu, h[1] - hv) < R * 0.5) ||
        holes.push([
          hu,
          hv,
          Math.min(R, 5.5 * u) * rng.range(0.08, 0.11) * (crownC ? 0.7 : 1) * (0.85 + 0.5 * stress),
          rng.range(0.75, 1.3),
        ]);
    }
  }
  for (const M of masses) {
    if (M.lobe) {
      const pr02 = Math.min(M.r * 0.9, Math.max(lobeMin, clamp(M.r * 0.55, 0.65 * u, padR0))),
        hh = M.r * (M.lobe.broken ? 0.62 : hero ? 0.7 : 0.8),
        n2 = M.lobe.skirt ? 40 : 80;
      for (let k = 0; k < n2; k++) {
        const a = k * GOLD + M.i,
          q2 = k ? Math.sqrt(rng()) : 0,
          ext = Math.max(0, M.r - pr02 * (M.lobe.broken ? 0.5 : 0.42)),
          v = k ? rng.range(-1, 1) : 0.1,
          sh_ = Math.sqrt(1 - v * v * 0.5),
          p = [
            M.c[0] + Math.cos(a) * q2 * ext * sh_,
            M.c[1] + v * hh * 0.7 - q2 * q2 * hh * 0.25,
            M.c[2] + Math.sin(a) * q2 * ext * sh_,
          ],
          pd = tryPad(p, Math.min(M.r, pr02 * rng.range(0.8, 1.2)), -2);
        pd && ((pd.near = M.l), (pd.mass = M));
      }
      if (M.lobe.aim && prim.length && !pads.some((p) => p.mass === M && dist(p.c, M.c) < M.r * 0.6)) {
        const a = M.lobe.aim,
          p = [a[0], a[1] + M.r * 0.15, a[2]],
          rad = Math.min(pr02, M.r);
        T.ff(p[0], p[1], p[2]) > 0 &&
          pads.push({
            c: p,
            r: rad,
            h: rad * 0.45,
            near: M.l,
            mass: M,
            ph: rng() * 15,
            tilt: [0, 0],
            lobes: 4,
            la: rng() * 6,
          });
      }
      continue;
    }
    const n = M.sw ? 24 : 90,
      pr0 = Math.min(padR0 * 1.1, Math.max(padR0 * 0.6, M.r * 0.6));
    for (let k = 0; k < n; k++) {
      const tier = k < n * 0.6 ? 0 : 1,
        q2 = k === 0 ? 0 : tier ? rng.range(0.55, 0.95) : Math.sqrt(rng()) * 0.8,
        a = k * GOLD + M.i,
        rad = pr0 * rng.range(0.8, 1.15) * (1 - 0.25 * q2),
        x = M.c[0] + Math.cos(a) * q2 * (M.r - pr0 * 0.35),
        z = M.c[2] + Math.sin(a) * q2 * (M.r - pr0 * 0.35);
      if (!M.sw && radial(x, z) > (hero ? 1 : 0.95)) continue;
      let y = M.top - rad * 0.35 - M.dep * (q2 * q2 * 0.62 + (tier ? rng.range(0.35, 0.6) : rng() * 0.12));
      if (
        ((y = Math.min(y, topAt(x, z, Math.min(1, radial(x, z))) + 0.2 * u - rad * 0.2)),
        !M.sw && y < T.fork[1] + 0.4 * u && Math.hypot(x - T.fork[0], z - T.fork[2]) < 1.8 * u)
      )
        continue;
      const pd = tryPad([x, y, z], rad, M.sw ? -1 : tier);
      pd && ((pd.near = M.l), (pd.mass = M));
    }
  }
  for (const l of prim) {
    const e = l.P[l.P.length - 1];
    let M = null,
      bd = 1e9;
    for (const o of masses) {
      const d = dist(o.c, e);
      d < bd && ((bd = d), (M = o));
    }
    const rad = Math.min(padR0 * 0.85, M?.lobe ? M.r : 1e9),
      hh = (rad * sp.padH) / sp.padR,
      p = [e[0], e[1] + hh * 0.5, e[2]];
    (crownC && M && bd > M.r * 1.1) ||
      fp(p) < 0.1 * u ||
      gap(p[0], p[1], p[2]) > 0.3 * u ||
      pads.push({ c: p, r: rad, h: hh, owner: l, mass: M, ph: rng() * 15, tilt: [0, 0], lobes: 4, la: rng() * 6 });
  }
  const segs = prim.slice(),
    anchorCost = (l, i, p) => {
      const a = l.P[i],
        dx = p[0] - a[0],
        dy = p[1] - a[1],
        dz = p[2] - a[2],
        d_ = Math.hypot(dx, dy, dz),
        t_ = i / (l.P.length - 1);
      return (
        d_ * 0.8 +
        Math.max(0, -dy) * 1 +
        Math.max(0, dy) * -0.25 +
        (l.order === 1 ? (hero ? -0.5 : 0.3) * u : 0) +
        l.Ls[i] * 0.28 +
        (l.taken ? (l.taken[i] || 0) * 0.35 * u : 0) +
        (t_ > 0.95 && l.order === 1 ? 0.4 * u : 0) +
        (l.kind === 'sweep' || l.root1?.kind === 'sweep' ? 3 * u : 0)
      );
    },
    hub = (pd) => [pd.c[0], pd.c[1] - pd.h * 0.6, pd.c[2]],
    todo = [],
    made = [];
  for (const pd of pads) pd.owner ? ((pd.limb = pd.owner), pd.mass && (pd.mass.held = !0)) : todo.push(pd);
  const bias = (o, l) =>
    (o.near && (o.near === l || o.near === l.root1) ? -3.5 * u * (o.near.kind === 'sweep' ? 1 : 0.2) : 0) +
    (l.order > 1 && o.mass !== l.mass ? (o.mass?.lobe?.bridge ? 0.3 : 2.5) * u : 0) +
    (o.mass?.lobe?.arm && (l === o.mass.lobe.arm || l.root1 === o.mass.lobe.arm) ? -0.8 * u : 0);
  if (prim.length) {
    for (const M of masses) {
      if (
        M.lobe?.bridge ||
        (hero || (M.fork_ = M.lobe?.skirt ? rng.range(0.35, 0.6) : rng.range(0.6, 0.95)),
        M.l && (M.lobe || M.l.P[M.l.P.length - 1][1] > M.c[1] - 0.8 * u))
      )
        continue;
      const h = M.lobe?.aim ? M.lobe.aim.slice() : [M.c[0], M.c[1] - Math.min(0.45 * u, M.r * 0.3), M.c[2]];
      let b = 1e9,
        src = null,
        si = 0;
      for (const l2 of M.lobe ? segs : prim)
        if (!(M.lobe ? l2.order > 2 : l2.kind === 'sweep'))
          for (let i = l2.P.length - 1; i >= Math.floor(l2.P.length * (l2.prop !== void 0 ? 0.6 : 0.3)); i -= 2) {
            const c =
              anchorCost(l2, i, h) +
              (M.lobe && l2.kind === 'sweep' ? -1.5 * u : 0) -
              (l2 === M.l ? 1 * u : 0) -
              (M.lobe?.arm && (l2 === M.lobe.arm || l2.root1 === M.lobe.arm) ? 1.2 * u : 0) +
              (!hero && l2.order === 1 && i > l2.P.length - 3 ? 0.3 * u : 0) +
              (hero
                ? 0
                : 2.5 *
                  u *
                  Math.max(
                    0,
                    dot(
                      norm(sub(h, l2.P[i])),
                      norm(sub(l2.P[Math.min(i + 3, l2.P.length - 1)], l2.P[Math.max(i - 1, 0)])),
                    ) - 0.75,
                  ) *
                  (i < l2.P.length - 3 ? 4 : 0)) +
              (!hero && crownC && l2.order === 1
                ? Math.abs(i / l2.P.length - M.fork_) * 3 * u + (l2.nb || 0) * 0.7 * u
                : 0);
            c < b && ((b = c), (src = l2), (si = i));
          }
      if (!src || (M.lobe && dist(src.P[si], h) < 0.8 * u)) continue;
      let hb_ = h;
      if (!hero && M.lobe && dist(src.P[si], h) > 1.4 * u) {
        const e2 = mix3(src.P[si], h, 0.82);
        fp(e2) > 0.1 * u && (hb_ = e2);
      }
      const a = src.P[si],
        gc = gesture(a, hb_, !hero && dist(a, hb_) > 2.4 * u ? 'splay' : 'branch', rng);
      if (!hero) {
        const t0_ = norm(sub(src.P[Math.min(si + 1, src.P.length - 1)], src.P[Math.max(0, si - 1)]));
        gc[1] = madd(gc[1], t0_, dist(a, hb_) * 0.1);
      }
      const P0 = even(gc, clamp(Math.round(dist(a, h) / (0.3 * u)), 5, 14));
      relax(P0, 2, 0.5);
      let Q = P0;
      if (
        fit(P0, 0.15 * u, !1, 16).worst < -0.03 * u &&
        (!M.lobe || ((Q = route(a, h, 'long', rng, 0.08 * u, 16, !1, 0.05 * u)), dist(Q[Q.length - 1], h) > 0.8 * u))
      )
        continue;
      const l = addLimb(Q, 0.05 * u, 0.02 * u, src.Ls[si], src, src.order + 1, {
        pi: si,
        mass: M,
        root1: src.root1 || src,
        bough: !hero,
      });
      ((src.nb = (src.nb || 0) + 1), (l.load = 0.3), segs.push(l), made.push(l));
    }
    const find = (pd) => {
      const h = hub(pd);
      let b = 1e9;
      for (const l of segs) {
        const st = Math.floor(
          l.P.length *
            (l.order === 1
              ? pd.near === l && l.kind !== 'sweep' && l.kind !== 'long'
                ? 0.6
                : hero
                  ? 0.3
                  : 0.45
              : 0.35),
        );
        for (let i = l.P.length - 1; i >= st && !(l.order > 4); i -= 2) {
          const c = anchorCost(l, i, h) + bias(pd, l) - (l.mass === pd.mass ? 1 * u : 0);
          c < b && ((b = c), (pd.src = l), (pd.si = i));
        }
      }
      pd.cost = b;
    };
    for (todo.forEach(find); todo.length;) {
      let bi = 0;
      for (let i = 1; i < todo.length; i++) todo[i].cost < todo[bi].cost && (bi = i);
      const pd = todo.splice(bi, 1)[0],
        src = pd.src,
        a = src.P[pd.si],
        h = hub(pd),
        D = dist(a, h),
        n = clamp(Math.round(D / (0.3 * u)), 4, 12),
        P0 = even(gesture(a, h, 'branch', rng), n);
      relax(P0, 2, 0.5);
      const res = fit(P0, 0.1 * u, !1, 14);
      let Pq = P0;
      const solo = pd.mass?.lobe?.aim && !pd.mass.held;
      if (solo && res.worst < -0.05 * u) {
        const Q = route(a, h, 'long', rng, 0.06 * u, 12, !1, 0.03 * u);
        dist(Q[Q.length - 1], h) < 0.6 * pd.r && ((Pq = Q), (res.worst = 0));
      }
      if (
        res.worst < -0.05 * u ||
        (!solo && (D > (pd.mass?.lobe || hero ? R * 1.2 : R * 0.55) || h[1] < a[1] - (pd.mass?.lobe ? 2.5 : 1.2) * u))
      ) {
        pads.splice(pads.indexOf(pd), 1);
        continue;
      }
      pd.mass && (pd.mass.held = !0);
      const l = addLimb(Pq, 0.05 * u, 0.02 * u, src.Ls[pd.si], src, src.order + 1, {
        pi: pd.si,
        mass: pd.mass,
        root1: src.root1 || src,
      });
      ((l.load = 1),
        (pd.limb = l),
        segs.push(l),
        made.push(l),
        ((src.taken ||= {})[pd.si] = (src.taken[pd.si] || 0) + 1));
      for (let ti = 0; ti < todo.length; ti++) {
        const o = todo[ti];
        o.src === src && o.si === pd.si && find(o);
      }
      for (const o of todo) {
        if (l.order > 4) break;
        const hh = hub(o);
        for (let i = l.P.length - 1; i >= Math.floor(l.P.length * 0.35); i -= 2) {
          const c = anchorCost(l, i, hh) + bias(o, l) - (l.mass === o.mass ? 1 * u : 0);
          c < o.cost && ((o.cost = c), (o.src = l), (o.si = i));
        }
      }
    }
    for (let i = made.length - 1; i >= 0; i--) {
      const l = made[i];
      if (l.load < 1) {
        (made.splice(i, 1), segs.splice(segs.indexOf(l), 1));
        continue;
      }
      l.parent.load = (l.parent.load || 1) + l.load;
    }
    const ended = new Map();
    for (const pd of pads) pd.limb && ended.set(pd.limb, pd);
    for (const l of segs.slice()) {
      const pd0 = ended.get(l),
        n0 = l.P.length - 1;
      if (n0 < 3 || l.prop !== void 0 || !segs.includes(l) || (pd0 && (hero || l.order > 1 || !crownC))) continue;
      const kids = made.filter((k) => k.parent === l);
      if (!kids.length) continue;
      const last = Math.max(...kids.map((k) => k.pi));
      let kid = null,
        bs = 0;
      for (const k of kids) {
        if (k.pi < Math.max(n0 * 0.5, last - 2)) continue;
        const al = dot(norm(sub(l.P[k.pi], l.P[k.pi - 1])), norm(sub(k.P[3], k.P[0]))),
          s = k.load * (1.3 + al) * (0.6 + k.pi / n0);
        al > 0 && s > bs && ((bs = s), (kid = k));
      }
      !kid && !pd0 && (kid = kids.find((k) => k.pi === last));
      const cut = kid ? kid.pi : last;
      if (pd0 && !kid) continue;
      pd0 && (pads.splice(pads.indexOf(pd0), 1), ended.delete(l));
      const oL = l.Ls,
        oR = l.R,
        J = oL[cut] - l.s0,
        fs_ = kids.map((k) => oL[Math.min(k.pi, cut)] - l.s0);
      let P = l.P.slice(0, cut + 1);
      if (kid) {
        P = P.concat(kid.P.slice(1));
        for (let it = 0; it < 6; it++)
          P = P.map((p, i) =>
            Math.abs(i - cut) < 3 && i > 1 && i < P.length - 1 ? mix3(p, mix3(P[i - 1], P[i + 1], 0.5), 0.5) : p,
          );
      }
      const tl_ = plen(P),
        N = clamp(Math.round(tl_ / (l.len / n0)), 4, 40),
        Q = even(P, N, !1),
        st = tl_ / N,
        idx = (s) => clamp(Math.round(s / st), 1, N);
      if (
        ((l.R = Q.map((_, i) => {
          let j = 0;
          for (; j < cut - 1 && oL[j + 1] - l.s0 < i * st;) j++;
          return mix(oR[j], oR[j + 1], clamp((i * st + l.s0 - oL[j]) / Math.max(1e-6, oL[j + 1] - oL[j])));
        })),
        (l.P = Q),
        (l.Ls = Q.map((_, i) => l.s0 + i * st)),
        (l.W = l.Ls.map(swayAt)),
        (l.len = tl_),
        kids.forEach((k, i) => {
          k.pi = idx(fs_[i]);
        }),
        kid)
      ) {
        kid.bough && (l.bough = !0);
        for (const k of made)
          k.parent === kid && ((k.parent = l), (k.pi = idx(J + kid.Ls[k.pi] - kid.s0)), (k.order = l.order + 1));
        const pk = ended.get(kid);
        (pk && (ended.set(l, pk), (pk.limb = l)), made.splice(made.indexOf(kid), 1), segs.splice(segs.indexOf(kid), 1));
      }
      for (const k of made)
        if (k.parent === l) {
          const dv = sub(Q[k.pi], k.P[0]);
          len(dv) > 1e-4 && (k.P = k.P.map((p, i) => madd(p, dv, Math.max(0, 1 - i / 4))));
        }
    }
    for (const l of prim) {
      const kids = made.filter((k) => k.parent === l);
      let tot = 1.5;
      for (const k of kids) tot += k.load;
      const n = l.P.length,
        from = l.prop !== void 0 ? l.prop + 0.08 : 0.3,
        base = l.R.slice(),
        tip = 0.012 * u;
      if (!hero) {
        l.r1 = Math.min(0.014 * u, l.r0 * 0.4);
        let run = l.r0 * 1.2,
          R22 = l.P.map((_, i) => {
            const t = i / (n - 1);
            let rem = 1.5;
            for (const k of kids) k.pi > i && (rem += k.load);
            return (
              (run = Math.min(run, l.r0 * mix(1, 0.6, t) * Math.max(0.5, Math.sqrt((rem + 2) / (tot + 2))))),
              Math.min(
                mix(run, l.r1, ss(0.4, 1, t)) * (1 + 0.15 * Math.exp(-(l.Ls[i] - l.s0) / (l.r0 * 2.2))),
                l.r1 + (l.len - (l.Ls[i] - l.s0)) * 0.09,
              )
            );
          });
        for (let it = 0; it < 4; it++)
          R22 = R22.map((r, i) => (i && i < n - 1 ? (R22[i - 1] + 2 * r + R22[i + 1]) / 4 : r));
        l.R = R22;
        continue;
      }
      let R2 =
        kids.length < 2
          ? base
          : l.P.map((_, i) => {
              const t = i / (n - 1);
              if (t < from) return base[i];
              let rem = 1.5;
              for (const k of kids) k.pi > i && (rem += k.load);
              const pr_ = Math.max(l.r1, l.r0 * Math.sqrt(rem / tot) * mix(1, 0.6, t)),
                w = ss(from, from + 0.15, t);
              return mix(base[i], clamp(mix(base[i], pr_, 0.5), base[i] * 0.75, base[i] * 1.1), w);
            });
      const run_ = Math.min(Math.max(1.6 * u, base[n - 1] * 30), l.len * (1 - from) * 0.6);
      ((l.r1 = Math.min(l.r1, Math.max(tip * 1.6, base[n - 1] * 0.5))),
        (R2 = R2.map((r, i) => mix(r, Math.min(r, l.r1), ss(run_, 0, l.len - (l.Ls[i] - l.s0))))));
      for (let it = 0; it < 3; it++)
        R2 = R2.map((r, i) => (i && i < n - 1 && i / (n - 1) > from ? (R2[i - 1] + 2 * r + R2[i + 1]) / 4 : r));
      l.R = R2;
    }
    for (const l of made) {
      const pr0_ = l.parent.R[l.pi];
      ((l.r0 = Math.min(
        Math.max(pr0_ * 0.8, 0.015 * u * (hero ? 1.6 : 1)),
        (hero ? 0.09 : l.bough ? 0.06 : 0.052) * u * Math.pow(l.load, hero ? 0.5 : 0.42) * mix(0.8, 1.15, mat),
      )),
        l.bough && (l.r0 = Math.max(l.r0, pr0_ * 0.6)),
        (l.r1 = Math.min(l.r0 * 0.4, (hero ? 0.016 : 0.011) * u)));
      const n = l.P.length;
      l.R = l.P.map((_, i) => {
        const t = i / (n - 1);
        return mix(l.r0, l.r1, Math.sqrt(t) * 0.5 + t * 0.5) * (1 + 0.35 * Math.exp(-(l.Ls[i] - l.s0) / (l.r0 * 2)));
      });
    }
  }
  ((T.segs = segs), (T.pads = pads));
  const crng = makeRng(seed ^ 20817);
  (B.bind(T.root), growTrunk(T));
  const hostL = (l, k) => {
    const keep = (_, i) => i % k === 0 || i === l.P.length - 1;
    B.host(
      l.P.filter(keep).map((p) => p.slice()),
      l.R.filter(keep),
      'limb',
    );
  };
  for (const l of prim) {
    const step = ((hero ? 0.13 : 0.16) * u) / det;
    let n = clamp(Math.round(l.len / step), 6, 70);
    l.prop !== void 0 && (n = Math.max(n, 20));
    const P = even(l.P, n);
    l.node = T.node(T.root, 'stem', l.P, l.prop !== void 0 ? { r: [l.r0, l.r1], fixed: !0 } : { r: [l.r0, l.r1] });
    const knots = [],
      kn = Math.round((hero ? 2 : 4) + 4 * mat);
    for (let k = 0; k < kn; k++)
      knots.push({
        t: rng.range(0.08, 0.8),
        a: rng() < 0.3 ? -99 : rng() * TAU,
        amp: rng.range(0.1, 0.22) * (0.5 + mat * 0.7),
        w: (l.r0 * 1.3) / l.len + 0.015,
      });
    if (l.prop !== void 0) for (const K of knots) Math.abs(K.t - l.prop) < 0.12 && (K.amp = 0);
    const R2 = P.map(
        (_, i) =>
          at(l.R, i / n) * (1 + (hero ? 0.12 : 0.28) * (n3((((i / n) * l.len) / u) * 1.1, l.len * 3.1, 2) - 0.5)),
      ),
      W2 = P.map((_, i) => at(l.W, i / n));
    if (!hero) {
      const dn = Math.max(0, l.att - (3 * l.r0) / T.forkH);
      ((R2[0] *= 0.8), P.unshift(T.axisAt(dn).slice()), R2.unshift(l.r0 * 0.4), W2.unshift(W2[0]));
    }
    const v0 = bm.n,
      i0 = bm.ni,
      sg = T.seg(hero ? 16 : 15, 6);
    if (
      (limb(bm, T.ctx, P, R2, W2, sg, {
        seed: rng() * 9,
        flute: hero ? 0.2 : 0.26,
        nFlute: sg >= 20 ? 5 : sg >= 12 && hero ? 4 : 3,
        twist: 1.8,
        gnarl: (hero ? 0.1 : 0.16) + 0.05 * mat,
        knots,
        occ: T.occ,
        id: 1e3 + prim.indexOf(l),
        aspect: (t) => [hero ? 1 : 0.9, (hero ? 1.12 : 1.22) - 0.1 * t],
        axis: () => UP,
        cap: !0,
      }),
      l.prop !== void 0 && seat(bm, v0, i0, P, sg, n, l, T.prop),
      cords(T, l, crng),
      hostL(l, 3),
      hero)
    ) {
      const ns_ = Math.round(2.5 * (0.4 + care) * (0.6 + mat));
      for (let k = 0; k < ns_; k++) scar(T, l, rng.range(0.25, 0.7), rng);
    }
  }
  const sec = segs.filter((l) => l.order > 1),
    budgetN = Math.max(0, T.maxNodes - B.nodes.length - 8),
    ranked = sec.slice().sort((a, b) => b.r0 * (1 + b.len / u) - a.r0 * (1 + a.len / u)),
    own = new Set(ranked.slice(0, budgetN));
  for (const l of sec) {
    own.has(l)
      ? (l.node = T.node(l.parent.node, 'stem', l.P, { r: [l.r0, l.r1] }))
      : ((l.node = l.parent.node), B.bind(l.node));
    const thick = l.r0 / u,
      n = clamp(Math.round(l.len / (((thick > (hero ? 0.1 : 0.055) ? 0.2 : 0.35) * u) / det)), 3, 30),
      P = even(l.P, n),
      R2 = P.map((_, i) => at(l.R, i / n)),
      W2 = P.map((_, i) => at(l.W, i / n));
    (thick > (hero ? 0.12 : 0.055) && det > 0.5
      ? limb(bm, T.ctx, P, R2, W2, T.seg(hero ? 9 : 7, 6), {
          seed: rng() * 9,
          flute: 0.12,
          nFlute: 3,
          gnarl: 0.1,
          cap: !0,
        })
      : twig(
          bm,
          T.ctx,
          P,
          R2,
          W2,
          thick > 0.07 ? 6 : thick > 0.025 || !hero ? 5 : 4,
          T.ctx.bark.map((v) => v * 0.9),
        ),
      thick > (hero ? 0.1 : 0.06) && hostL(l, 2),
      hero && thick > 0.1 && rng() < 0.25 * (0.5 + care) && scar(T, l, rng.range(0.3, 0.6), rng));
  }
  (propRoots(T), curtains(T), foliage(T, gap, sU, sV, sun, coverT, radial), B.bind(T.root));
}
function seat(m, v0, i0, P, seg, n, l, pp) {
  let ci = 1,
    bd = 1e9;
  for (let i = 1; i < n; i++) {
    const d = Math.hypot(P[i][0] - pp[0], P[i][2] - pp[2]) + Math.abs(P[i][1] - pp[1]) * 0.3;
    d < bd && ((bd = d), (ci = i));
  }
  let low = 1e9;
  for (let k = 0; k < seg; k++) low = Math.min(low, m.d[(v0 + ci * (seg + 1) + k) * 20 + 1]);
  const dx = pp[0] - P[ci][0],
    dy = pp[1] - 0.005 - low,
    dz = pp[2] - P[ci][2],
    wOf = (t) => Math.exp(-((((t - ci / n) * l.len) / (l.r0 * 6)) ** 2));
  for (let i = 1; i <= n; i++) {
    const w = wOf(i / n);
    for (let k = 0; k <= seg; k++) {
      const o = (v0 + i * (seg + 1) + k) * 20;
      ((m.d[o] += dx * w), (m.d[o + 1] += dy * w), (m.d[o + 2] += dz * w));
    }
  }
  for (let i = 1; i < l.P.length; i++) {
    const w = wOf((l.Ls[i] - l.s0) / l.len);
    l.P[i] = [l.P[i][0] + dx * w, l.P[i][1] + dy * w, l.P[i][2] + dz * w];
  }
}
function foliage(T, gap, sU, sV, sun, coverT, radial) {
  const { B, sp, u, pads, det } = T,
    f = T.ff,
    twigBudget = Math.max(T.cap * 0.3, T.cap - B.tris) * 0.07,
    twigs = [],
    nPads = pads.length;
  if (!nPads) return;
  const bank = leafBank(sp.name, sp.shape),
    L0 = sp.leafL * clamp(Math.pow(u, 0.5), 0.05, 2) * (1 + 0.12 * (0.6 - T.I)) * (1 - 0.1 * T.stress);
  for (let pi = 0; pi < nPads; pi++) {
    const pd = pads[pi],
      pr = makeRng(T.seed + pi * 101 + 7),
      l = pd.limb;
    if (!l) continue;
    const base = l.P[l.P.length - 1],
      sc = pd.r / sp.padR,
      step = 0.18 * sc,
      di = 0.7 * sc,
      dk = 0.24 * sc,
      NA = 70,
      att = [],
      inside = (x, y, z) => {
        const dx = (x - pd.c[0]) / pd.r,
          dz = (z - pd.c[2]) / pd.r,
          an = Math.atan2(dz, dx),
          lob =
            0.82 +
            0.3 *
              (0.5 + 0.5 * Math.sin(an * pd.lobes + pd.la)) *
              (0.6 + 0.8 * n3(Math.cos(an) * 1.5 + 4, Math.sin(an) * 1.5 + 4, pd.ph));
        let dy = (y - pd.c[1] - (dx * pd.tilt[0] + dz * pd.tilt[1]) * pd.r) / pd.h;
        const rr = Math.hypot(dx, dz) / lob;
        return ((dy += rr * rr * 0.4), Math.sqrt(rr * rr + (dy < 0 ? dy * dy * 1.4 : dy * dy)));
      };
    for (let k = 0; k < NA * 3 && att.length < NA; k++) {
      const a = pr() * TAU,
        rr = Math.sqrt(pr()) * pd.r * 1.15,
        x = pd.c[0] + Math.cos(a) * rr,
        z = pd.c[2] + Math.sin(a) * rr,
        y = pd.c[1] + (pr() * 2.4 - 1.3) * pd.h,
        e = inside(x, y, z);
      e > 0.92 ||
        e < 0.35 ||
        f(x, y, z) < 0.12 * u ||
        gap(x, y, z) > 0.12 * u ||
        y > T.O[1] + T.Htop + 0.1 * u ||
        att.push({ x, y, z, n: -1, d: di * di });
    }
    if (att.length < 4) continue;
    const tdir = norm(sub(base, l.P[l.P.length - 2])),
      N = [],
      grow_ = (p, par, d, s, dep) => N.push({ p, par, d, s, kids: 0, acc: null, c: 0, dep });
    (grow_(base, -1, tdir, l.Ls[l.Ls.length - 1], 0),
      grow_(mix3(l.P[l.P.length - 2], base, 0.3), 0, tdir, l.Ls[l.Ls.length - 2], 0));
    for (let k = -1; k < 3; k++) {
      const a = k * 2.09 + pd.la,
        d = norm(k < 0 ? add(tdir, [0, 0.8, 0]) : [Math.cos(a), 0.7, Math.sin(a)]);
      grow_(madd(base, d, step), 0, d, N[0].s + step, 1);
    }
    let live = att,
      from = 0;
    for (let it = 0; it < 26 && live.length; it++) {
      const nx = [];
      for (const a of live) {
        for (let i = from; i < N.length; i++) {
          const p = N[i].p,
            d2 = (a.x - p[0]) ** 2 + (a.y - p[1]) ** 2 + (a.z - p[2]) ** 2;
          d2 < a.d && ((a.d = d2), (a.n = i));
        }
        if (a.d < dk * dk || (nx.push(a), a.n < 0)) continue;
        const nd = N[a.n],
          il = 1 / Math.sqrt(a.d + 1e-12);
        (nd.acc || (nd.acc = [0, 0, 0]),
          (nd.acc[0] += (a.x - nd.p[0]) * il),
          (nd.acc[1] += (a.y - nd.p[1]) * il),
          (nd.acc[2] += (a.z - nd.p[2]) * il),
          nd.c++);
      }
      ((live = nx), (from = N.length));
      for (let i = 0; i < from; i++) {
        const nd = N[i];
        if (!nd.c) continue;
        const g = norm(nd.acc);
        if (((nd.acc = null), (nd.c = 0), nd.kids > 3)) continue;
        const inr = nd.kids ? 0.4 : 1.1,
          d = norm([
            g[0] + nd.d[0] * inr + (pr() - 0.5) * 0.12,
            g[1] * 0.8 + nd.d[1] * inr * 0.9 + 0.05 - sp.droop * 0.04 * nd.dep * (sp.hero ? 0.3 : 0.5),
            g[2] + nd.d[2] * inr + (pr() - 0.5) * 0.12,
          ]),
          p = madd(nd.p, d, step);
        f(p[0], p[1], p[2]) < 0.05 * u || (nd.kids++, grow_(p, i, d, nd.s + step, nd.dep + 1));
      }
      if (N.length === from) break;
    }
    for (let k = 0; k < 3; k++) {
      const acc = N.map((n) => [n.p[0], n.p[1], n.p[2], 1]);
      for (let i = 2; i < N.length; i++) {
        const A = acc[N[i].par];
        ((A[0] += N[i].p[0]), (A[1] += N[i].p[1]), (A[2] += N[i].p[2]), A[3]++);
      }
      for (let i = 2; i < N.length; i++)
        if (N[i].kids) {
          const A = acc[i],
            Q = N[N[i].par].p;
          N[i].p = [0, 1, 2].map((j) => mix(N[i].p[j], (A[j] + Q[j]) / (A[3] + 1), 0.6));
        }
    }
    for (const nd of N) nd.w = nd.kids ? 0 : 1;
    for (let i = N.length - 1; i > 0; i--) ((N[i].pn = N[N[i].par]), (N[i].pn.w += N[i].w));
    const rad = (nd) => Math.min(l.r1, (0.006 + 0.006 * Math.sqrt(nd.w)) * u * (sp.hero ? 1 : 0.65)),
      wAt = (s) => Math.min(1, l.W[l.W.length - 1] + ((s - N[0].s) / u) * 0.03),
      mainKid = new Int32Array(N.length).fill(-1);
    for (let i = 2; i < N.length; i++) {
      const p = N[i].par;
      (mainKid[p] < 0 || N[i].w > N[mainKid[p]].w) && (mainKid[p] = i);
    }
    for (let i = 2; i < N.length; i++) {
      const p = N[i].par;
      if (p > 1 && mainKid[p] === i) continue;
      const ch = [N[p], N[i]];
      let c2 = i;
      for (; mainKid[c2] >= 0;) ((c2 = mainKid[c2]), ch.push(N[c2]));
      twigs.push({ ch, node: l.node, rad, wAt });
    }
    ((pd.N = N.filter((n) => n.dep > 0)), (pd.wAt = wAt), (pd.inside = inside));
    let above = 0;
    for (const o of pads)
      if (o !== pd && o.c[1] > pd.c[1] + pd.h) {
        const dy = o.c[1] - pd.c[1],
          ex = pd.c[0] + (sun[0] / sun[1]) * dy - o.c[0],
          ez = pd.c[2] + (sun[2] / sun[1]) * dy - o.c[2];
        ex * ex + ez * ez < (o.r * 0.9) ** 2 && above++;
      }
    ((pd.expo = clamp(1 - above * 0.35)),
      (pd.camq = T.env.detail
        ? clamp(Math.max(T.env.detail(pd.c[0], pd.c[1], pd.c[2]), 1.1 - (pd.c[1] - T.O[1]) / (7 * u)))
        : clamp(1.15 - ((pd.c[1] - T.O[1]) / T.H) * 1.1) * (0.6 + 0.4 * clamp(radial(pd.c[0], pd.c[2])))),
      (pd.jit = pr()),
      (pd.wgt =
        (pd.mass?.lobe ? (pd.mass.lobe.skirt ? 0.9 : 1.05) : pd.mass?.sw ? 1.25 : pd.lay === 1 ? 0.9 : 1.05) *
        mix(0.85, 1.1, pd.expo)));
  }
  const grown = pads.filter((p) => p.N);
  if (!grown.length) return;
  const order = grown.slice().sort((a, b) => b.camq + b.jit * 0.15 - (a.camq + a.jit * 0.15));
  let totA = 0;
  for (const p of grown) totA += p.r * p.r * p.wgt;
  let cum = 0;
  for (const p of order) {
    const a = p.r * p.r * p.wgt;
    ((p.rank = (cum + 0.05 * a) / totA), (cum += a));
  }
  const left = Math.max(T.cap * 0.25, T.cap * 1.03 - B.tris - twigBudget),
    PR = protos(sp),
    AV = PR.area,
    byLod = [0, 1, 2].map((l) => PR.filter((p) => p.lod === l)),
    pick = byLod.map((l) => l.filter((p) => !p.sick && !p.flush)),
    sick = PR.find((p) => p.sick),
    flushP = PR.find((p) => p.flush),
    dens = [0, 1, 2].map((l) => byLod[l].reduce((s, p) => s + p.tris, 0) / byLod[l].reduce((s, p) => s + p.area, 0)),
    uqC = bank[3][0].tris + 5,
    uqShare = clamp((det - 0.55) * 0.13, 0, 0.1) * (sp.hero ? 1 : 0.5),
    proj = measure(grown, sU, sV, u),
    needA = proj * sp.lai,
    gradeCost = (s) => (s[0] * dens[2] + s[1] * dens[1] + Math.max(0, 1 - s[0] - s[1]) * dens[0]) * (1 + uqShare * 0.6),
    mixes = [
      [0.95, 0],
      [0.7, 0.25],
      [0.5, 0.45],
      [0.3, 0.65],
      [0.18, 0.7],
      [0.1, 0.5],
      [0.05, 0.3],
      [0.02, 0.15],
      [0, 0.05],
    ];
  let mi = 0;
  const wantL = L0 * (sp.hero ? mix(1.5, 1.1, clamp(det - 0.5)) : mix(1.5, 1.1, clamp(det - 0.5)));
  for (; mi < mixes.length - 1 && Math.sqrt((needA * gradeCost(mixes[mi])) / left) > wantL;) mi++;
  const MX = mixes[mi],
    gc = gradeCost(MX);
  let leafL = clamp(Math.sqrt((needA * gc) / left), L0 * 0.95, L0 * 2.6);
  const budgetA = (left / gc) * leafL * leafL,
    gradeOf = (r) => (r < MX[0] ? 2 : r < MX[0] + MX[1] ? 1 : 0),
    cs = Math.max(0.25 * u, leafL),
    grid = new Map(),
    pu = (x, y, z) => x * sU[0] + y * sU[1] + z * sU[2],
    pv = (x, y, z) => x * sV[0] + y * sV[1] + z * sV[2],
    cell = (x, y, z) => Math.floor(pu(x, y, z) / cs) * 8192 + Math.floor(pv(x, y, z) / cs),
    shaft = T.env.shaft,
    dmgP = 0.03 + 0.5 * T.stress * T.stress * (1 - 0.6 * T.care) + 0.1 * T.stress,
    deadP = 0.002 + 0.02 * T.stress * (1 - T.care),
    youngP = mix(0.2, 0.08, T.age) * (1 - 0.6 * T.stress),
    groups = [],
    pf = 1 / Math.max(0.45 * u, leafL * 2.6),
    poreT = (sp.hero ? 0.3 : 0.32) + (0.85 - coverT) * 0.6,
    nz = T.seed % 13,
    pore = (x, y, z) => {
      const su = pu(x, y, z) * pf,
        sv = pv(x, y, z) * pf;
      return poreT + (n3(su * 0.3 + 5, sv * 0.3, nz + 2) - 0.5) * 0.3 - n3(su, sv, nz + 0.5);
    },
    total = Math.min(budgetA * 1.05, needA * 1.4);
  let uq = 0;
  for (const pd of order) {
    const pr = makeRng((pd.jit * 1e9) | 0),
      gr = gradeOf(pd.rank),
      list = [],
      N = pd.N,
      M = pd.mass,
      La = leafL,
      goal = (total * pd.r * pd.r * pd.wgt) / totA;
    let got = 0,
      tries = 0;
    for (; got < goal && tries < 500;) {
      let pickd = null,
        bs = 1e9,
        found = 0;
      for (let k = 0; k < 10 && found < 3; k++) {
        tries++;
        const nd2 = N[(pr() * N.length) | 0];
        if (nd2.kids > 0 && pr() < 0.5) continue;
        let rx = (nd2.p[0] - pd.c[0]) / pd.r,
          rz = (nd2.p[2] - pd.c[2]) / pd.r;
        const ry = clamp((nd2.p[1] - pd.c[1]) / pd.h, -1, 1),
          mx = M ? (nd2.p[0] - M.c[0]) / M.r : 0,
          mz = M ? (nd2.p[2] - M.c[2]) / M.r : 0,
          ra = pr() * TAU;
        ((rx += Math.cos(ra) * 0.8 + mx * 0.6), (rz += Math.sin(ra) * 0.8 + mz * 0.6));
        const sc2 = La * pr.range(0.85, 1.15);
        let d2 = norm([
          nd2.d[0] * 0.4 + rx + T.L[0] * 0.2,
          nd2.d[1] * 0.3 +
            0.5 * ry +
            (pr() - 0.5) * 0.7 -
            sp.droop * (sp.hero ? 0.2 : 0.35) +
            0.2 * (T.I - 0.5) -
            0.25 * Math.min(1.2, Math.hypot(mx, mz)) * (ry < 0.3 ? 1 : 0),
          nd2.d[2] * 0.4 + rz + T.L[2] * 0.2,
        ]);
        const reach = sc2 * 2.6;
        let e2 = madd(nd2.p, d2, sc2 * 1.6);
        if (
          f(e2[0], e2[1], e2[2]) < sc2 * 1.6 &&
          ((d2 = norm(madd(d2, grad(f, e2, 0.15 * u), 1.5))),
          (e2 = madd(nd2.p, d2, sc2 * 1.6)),
          f(e2[0], e2[1], e2[2]) < sc2 * 1.1)
        )
          continue;
        const rim = madd(nd2.p, d2, reach * 0.85);
        if (M?.lobe?.aim && tries < 150) {
          const qx = (e2[0] - M.c[0]) / M.r,
            qy = (e2[1] - M.c[1]) / (M.r * 0.95),
            qz = (e2[2] - M.c[2]) / M.r;
          if (
            qx * qx + qy * qy + qz * qz >
            1.3 + 0.5 * (n3((e2[0] * 1.2) / u, (e2[1] * 1.2) / u, (e2[2] * 1.2) / u) - 0.3)
          )
            continue;
        }
        if (
          (pd.inside(rim[0], rim[1], rim[2]) > mix(1.75, 1.5, T.care) + (M?.lobe ? 0.3 : 0.15) && pr() < 0.7) ||
          gap(e2[0], e2[1], e2[2]) > 0 ||
          pore(e2[0], e2[1], e2[2]) > 0
        )
          continue;
        if (shaft) {
          const s2 = shaft(e2[0], e2[1], e2[2]);
          if (s2 < 0.8 && pr() > ss(-0.45, 0.4, s2 + (n3(e2[0] * 2.2, e2[1] * 2.2, e2[2] * 2.2) - 0.5) * 0.7)) continue;
        }
        if (e2[1] > T.O[1] + T.Htop + 0.1 * u || e2[1] < T.O[1] + 0.15 * T.H) continue;
        const tl = 0.75,
          up2 = norm([
            mx * tl + rx * 0.3 + T.L[0] * 0.3 + (pr() - 0.5) * 0.6,
            1.1,
            mz * tl + rz * 0.3 + T.L[2] * 0.3 + (pr() - 0.5) * 0.6,
          ]);
        let occ = 0;
        for (let j = 0; j < 4; j++) {
          const a = j * 1.57 + tries;
          occ += grid.get(cell(e2[0] + Math.cos(a) * sc2, e2[1], e2[2] + Math.sin(a) * sc2)) || 0;
        }
        (found++, occ < bs && ((bs = occ), (pickd = { nd: nd2, sc: sc2, d: d2, e: e2, up: up2 })));
      }
      if (!pickd) continue;
      const { nd, sc, d, e, up } = pickd;
      let proto = null;
      pd.rank < 0.15 && uq < left * uqShare && pr() < 0.6
        ? (uq += 24 * uqC)
        : (proto =
            pr() < dmgP * [0.8, 1, 0.6][gr]
              ? sick
              : pr() < youngP * pd.expo * (gr === 1 ? 1 : 0.4)
                ? flushP
                : pr.pick(pick[gr]));
      const A = (proto ? proto.area : 24 * AV[1] * 0.95) * sc * sc;
      got += A;
      const cells2 = [];
      for (let j = 0; j < 6; j++) {
        const a = j * 1.047 + tries,
          c2 = cell(e[0] + Math.cos(a) * sc * 1.2, e[1] + (j & 1 ? 0.3 : -0.3) * sc, e[2] + Math.sin(a) * sc * 1.2);
        (cells2.push(c2), grid.set(c2, (grid.get(c2) || 0) + A / 6));
      }
      list.push({ nd, p: nd.p, d, up, sc, A, proto, cells: cells2, w: pd.wAt(nd.s) });
    }
    groups.push({ pd, list, pr });
  }
  {
    let sum = 0;
    for (const v of grid.values()) sum += v;
    const mean = sum / Math.max(1, grid.size),
      g2 = new Map();
    for (const o of groups)
      o.list = o.list.filter((s) => {
        let v = 0;
        for (const c2 of s.cells) v += grid.get(c2);
        if (((v /= 6), v > Math.max(mean, 3 * cs * cs) * 1.25 && o.pr() < 1 - (Math.max(mean, 3 * cs * cs) * 1.25) / v))
          return !1;
        for (const c2 of s.cells) g2.set(c2, (g2.get(c2) || 0) + s.A / 6);
        return !0;
      });
    grid.clear();
    for (const [c2, v] of g2) grid.set(c2, v);
  }
  let planned = 0;
  for (const o of groups) for (const s of o.list) planned += s.proto ? s.proto.tris : 24 * uqC;
  const cells = [];
  {
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9;
    for (const c2 of grid.keys()) {
      const a = Math.round(c2 / 8192),
        b = c2 - a * 8192;
      ((u0 = Math.min(u0, a)), (u1 = Math.max(u1, a)), (v0 = Math.min(v0, b)), (v1 = Math.max(v1, b)));
    }
    const on = (a, b) => grid.has(a * 8192 + b),
      RR = Math.max(2, Math.round((1.8 * u) / cs));
    for (let a = u0; a <= u1; a++)
      for (let b = v0; b <= v1; b++) {
        const c2 = grid.get(a * 8192 + b) || 0;
        if (c2) {
          cells.push(c2 / (cs * cs));
          continue;
        }
        let n = 0;
        for (let dir = 0; dir < 4; dir++) {
          const da = dir === 0 ? 1 : dir === 1 ? -1 : 0,
            db = dir === 2 ? 1 : dir === 3 ? -1 : 0;
          for (let k = 1; k <= RR; k++)
            if (on(a + da * k, b + db * k)) {
              n++;
              break;
            }
          if (n <= dir) break;
        }
        n === 4 && cells.push(0);
      }
    if (T.crown) {
      const inL = new Set();
      for (const lb of T.crown) {
        const [x, y, z] = lb.c,
          lu = pu(x, y, z) / cs,
          lv = pv(x, y, z) / cs,
          lr = (lb.r * 0.8) / cs;
        for (let a = Math.floor(lu - lr); a <= lu + lr; a++)
          for (let b = Math.floor(lv - lr); b <= lv + lr; b++) {
            if ((a + 0.5 - lu) ** 2 + (b + 0.5 - lv) ** 2 > lr * lr) continue;
            const k = a * 8192 + b;
            if (!inL.has(k) && (inL.add(k), !grid.has(k))) {
              const du = (a + 0.5 - lu) * cs,
                dv = (b + 0.5 - lv) * cs;
              f(x + sU[0] * du + sV[0] * dv, y + sU[1] * du + sV[1] * dv, z + sU[2] * du + sV[2] * dv) < 0.1 * u &&
                inL.delete(k);
            }
          }
      }
      if (inL.size > 10) {
        let i = 0;
        for (const k of inL) i++ & 1 || cells.push((grid.get(k) || 0) / (cs * cs));
      }
    }
  }
  const closure = (k) => {
    let s = 0;
    for (let i = 0; i < cells.length; i++) s += 1 - Math.exp(-cells[i] * k * sp.kx);
    return s / Math.max(1, cells.length);
  };
  let lo = 0.4,
    hi = 2.2;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    closure(mid) < coverT ? (lo = mid) : (hi = mid);
  }
  const want = (lo + hi) / 2,
    keep = Math.min(1, left / Math.max(1, planned), Math.max(want, 0.6)),
    grow = clamp(Math.sqrt(want / keep), 0.9, (sp.hero, 1.15));
  {
    let spare = left - planned * keep;
    const ranked_ = groups.slice().sort((a, b) => a.pd.rank - b.pd.rank);
    if (spare > left * 0.02)
      for (let lv = 0; lv < 2; lv++)
        for (const o of ranked_)
          for (const s of o.list) {
            if (!s.proto || s.proto.sick || s.proto.flush || s.proto.lod !== lv) continue;
            const np = o.pr.pick(pick[s.proto.lod + 1]),
              dc = (np.tris - s.proto.tris) * keep;
            if (dc > spare) break;
            spare -= dc;
            const k = Math.sqrt(s.proto.area / np.area);
            ((s.sc *= k), (s.proto = np));
          }
  }
  for (const o of groups) {
    keep < 1 && (o.list = o.list.filter((s) => !s.proto || o.pr() <= keep));
    for (const s of o.list) {
      let nd = s.nd;
      for (; nd && !nd.used;) ((nd.used = !0), (nd = nd.pn));
    }
  }
  const wcol = T.ctx.bark.map((v, i) => v * [0.72, 0.7, 0.62][i]);
  twigs.sort((a, b) => b.ch[1].w - a.ch[1].w);
  const t0 = B.tris;
  let est = 0;
  for (const tw of twigs) for (const nd of tw.ch) nd.used && (est += nd.w > 6 ? 8 : 6);
  const coarse = est > twigBudget ? Math.ceil(est / twigBudget) : 1;
  for (const tw of twigs) {
    if (B.tris - t0 > twigBudget * 1.6) break;
    const ch = tw.ch.slice();
    for (; ch.length > 1 && !ch[ch.length - 1].used;) ch.pop();
    if (ch.length < 2) continue;
    const stride = ch[1].w > 5 ? Math.min(2, coarse) : clamp(coarse, 1, 4),
      P = [],
      R = [],
      W = [],
      KEPT = [];
    for (let i = 0; i < ch.length; i++) {
      if (i % stride && i !== ch.length - 1) continue;
      const nd = ch[i];
      (P.push((i === 0 && nd.q) || nd.p),
        KEPT.push(nd),
        R.push(tw.rad(i ? nd : ch[1]) * (i ? 1 : 1.15)),
        W.push(tw.wAt(nd.s)));
    }
    P.length > 3 && relax(P, 1, 0.3);
    for (let k = 1, j = 1; k < KEPT.length; k++) {
      const n1 = ch.indexOf(KEPT[k], j),
        n0 = j - 1;
      for (KEPT[k].q = P[k]; j < n1; j++) ch[j].q = mix3(P[k - 1], P[k], (j - n0) / (n1 - n0));
      j = n1 + 1;
    }
    (B.bind(tw.node), twig(T.bm, T.ctx, P, R, W, ch[1].w > 6 ? 4 : 3, wcol, T.ctx.style, 0, T.ctx.wet, 0.4));
  }
  const m = T.lm,
    c = carrier(B.phase, clamp(B.stiff)),
    hard = T.cap * 1.08,
    tag = 384 + (T.seed % 32);
  let perches = 0;
  const uniq = {
    c,
    dmg: 0.02 + 0.4 * dmgP,
    dead: deadP,
    erect: (T.I - 0.5) * 0.3,
    tint: [B.tint[0] * (1 + 0.12 * T.stress), B.tint[1], B.tint[2]],
    tag,
  };
  c.by = 0.08;
  for (const o of groups.sort((a, b) => a.pd.jit - b.pd.jit)) {
    const { pd, list, pr } = o,
      M = pd.mass || { val: 1, hue: 0 };
    if (list.length) {
      B.bind(pd.limb.node);
      for (const s of list) {
        if (B.tris > hard) break;
        s.nd.q && (s.p = s.nd.q);
        const fr = frame(s.p, s.d, s.up),
          sc = s.sc * grow;
        if (s.proto) {
          B.inst(
            s.proto.key,
            (mm) => {
              mm.add(s.proto.m);
            },
            xfOf(fr, sc / s.proto.L),
            { tint: clamp(0.5 + (M.val - 1) * 2.5 + (pr() - 0.5) * 0.6) },
          );
          continue;
        }
        (B.organ(),
          (uniq.w0 = s.w),
          (uniq.val = M.val * mix(0.92, 1.05, pd.expo)),
          (uniq.hue = M.hue * 0.07),
          (uniq.age = 0.35 + 0.15 * (1 - pd.expo) + 0.1 * T.stress),
          (uniq.tr = (1 - pd.expo) * 0.1),
          (uniq.flush = pr() < youngP),
          (uniq.fan = pr.range(0.85, 1.2)),
          (c.fl = 0.35 + 0.15 * pr()),
          spray(m, T.ctx, sp, bank[3], 3, 24, sc * Math.sqrt(AV[1] / AV[3]), fr, pr, uniq));
      }
    }
  }
  for (const o of groups) {
    const s = o.list[0];
    if (!s || o.pd.expo < 0.6 || perches >= (sp.hero ? 16 : 4)) continue;
    const sc = s.sc * grow;
    (radial(s.p[0], s.p[2]) < 0.5 && !o.pd.mass?.lobe) ||
      (perches++, B.anchor('perch', madd(s.p, s.d, sc * 1.3), s.up, sc * 0.25, PROTO_SWAY));
  }
}
function measure(pads, sU, sV, u) {
  const cs = 0.4 * u,
    set = new Set();
  for (const p of pads)
    for (let i = 0; i < 40; i++) {
      const a = i * GOLD,
        r = Math.sqrt((i + 0.5) / 40) * p.r * 1.05,
        x = p.c[0] + Math.cos(a) * r,
        z = p.c[2] + Math.sin(a) * r,
        y = p.c[1] + ((i % 5) / 4 - 0.5) * p.h * 1.6;
      set.add(Math.floor(dot([x, y, z], sU) / cs) * 65536 + Math.floor(dot([x, y, z], sV) / cs));
    }
  return set.size * cs * cs;
}
