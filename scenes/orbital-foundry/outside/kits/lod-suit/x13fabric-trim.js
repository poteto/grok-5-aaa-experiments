const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const noise = (x) => {
  const i = Math.floor(x),
    f = x - i,
    t = f * f * (3 - 2 * f);
  return (hash(i) * (1 - t) + hash(i + 1) * t) * 2 - 1;
};
const wrapC = (x, C) => x - C * Math.round(x / C);
export const TRIM = { k: 1, step: 0.007 };
/*                                                         */
export const SLEEVES = (globalThis.__x13fabricSleeves ||= {});

export function trimPlan(kind, side, who, C, o = {}) {
  const P = [],
    sg = side ? -1 : 1;
  const org = kind === 'arm' ? (side ? 0.75 : 0.25) * C : 0;
  const U = (x) => org + sg * x;
  const M = (pts) => pts.map(([x, v]) => [U(x), v]);
  const b0 = o.b0,
    b1 = o.b1;
  const ring = (v, dir, w, h, q = {}) => P.push({ t: 'flap', ring: v, dir, w, h, ...q });
  const band = (v, w, h, q = {}) => P.push({ t: 'band', ring: v, w, h, m: 1, ...q });
  const strap = (pts, w, h, q = {}) => P.push({ t: 'band', path: M(pts), w, h, m: 1, ...q });
  const dring = (x, v, a, R, q = {}) => P.push({ t: 'dring', at: [U(x), v], a: sg > 0 ? a : Math.PI - a, R, ...q });
  const loop = (x, v, a, L, W, h, q = {}) =>
    P.push({ t: 'loop', at: [U(x), v], a: sg > 0 ? a : Math.PI - a, L, W, h, ...q });
  const snap = (x, v, r, q = {}) => P.push({ t: 'snap', at: [U(x), v], R: r, ...q });
  const D = Math.PI / 2;
  if (kind === 'leg') {
    const top = b0 || 0.3,
      low = b1 || 0.58,
      hem = o.hem || 0.795;
    const dv = top + 0.03,
      dw = who ? 0.055 : 0.045;
    ring(dv, -1, dw, 0.01, { wav: 0.006, lip: 1 });
    const fx = o.face ?? 0.08,
      ox = fx;
    strap(
      [
        [ox, dv - 0.04],
        [ox + 0.002, dv + 0.018],
      ],
      0.025,
      0.004,
      { on: 1, free: 1, lift: 0.004, ends: [0.3, 0], hang: 1 },
    );
    dring(ox + 0.002, dv + 0.016, D, 0.016, { on: 1, base: 0.004 });
    if (who) {
      band(0.2365, 0.026, 0.004, { wav: 0.002 });
    } else {
      ring(0.17, -1, 0.06, 0.009, { wav: 0.01, lip: 1 });
    }
    const tx = ((fx < -0.05 ? -1 : 1) * C) / 4;
    strap(
      [
        [tx, dv + 0.002],
        [tx + 0.003, 0.45],
        [tx, low - 0.035],
      ],
      0.024,
      0.005,
      { m: 1, ends: [0.02, 0.12] },
    );
    const sd = who ? 7 : 5;
    ring(low + 0.01, -1, 0.06, 0.009, { wav: 0.007, lip: 1, seed: sd });
    loop(fx - 0.02, low - 0.012, 0, 0.05, 0.018, 0.009, { on: 1 });
    ring(hem + 0.004, -1, 0.036, 0.008, { wav: 0.003, lip: 1.3, seed: sd + 6 });
  } else if (kind === 'arm') {
    const pr = o.patch || (side ? [0.42 - 0.043, 0.01, 0.42 + 0.043, 0.11] : [0.092, 0.024, 0.188, 0.096]);
    const pc = [(pr[0] + pr[2]) / 2, (pr[1] + pr[3]) / 2, (pr[2] - pr[0]) / 2, (pr[3] - pr[1]) / 2];
    const clear = (u, v) => {
      const du = wrapC(u - pc[0], C),
        dv = v - pc[1];
      return sm(
        0.004,
        0.03,
        side
          ? Math.max(0, Math.hypot(du / pc[2], dv / pc[3]) - 1) * pc[3]
          : Math.hypot(Math.max(Math.abs(du) - pc[2], 0), Math.max(Math.abs(dv) - pc[3], 0)),
      );
    };
    ring(0.12, -1, 0.02, 0.003, { wav: 0.0015, soft: 1, field: 0.5, clear: (u, v) => clear(u, v - 0.008) });
    const F = (
      o.fold ||
      [
        [0.32, -0.036],
        [0.25, -0.024],
        [0.18, -0.01],
        [0.12, -0.002],
        [0.07, 0.014],
        [0.03, 0.036],
      ].map(([u, v]) => [sg * u, v])
    )
      .map(([u, v]) => [sg * u, v])
      .reverse();
    const a = F[0],
      b = F[F.length - 1];
    const path = [[a[0] - 0.07, a[1] - 0.012], ...F, [b[0] + 0.05, b[1] - 0.004]].map(([x, v]) => {
      const u = sg * x,
        du = Math.abs(wrapC(u - pc[0], C)),
        near = 1 - sm(pc[2] * 0.6, pc[2] + 0.06, du);
      return [u, mix(v - 0.003, Math.min(v - 0.003, pr[1] - 0.022), near)];
    });
    P.push({ t: 'flap', path, dir: -sg, w: 0.036, h: 0.004, ends: [0.3, 0.3], soft: 1, field: 1, clear });
  } else if (kind === 'brief') {
    ring(0.13, -1, 0.06, 0.009, { wav: 0.006, lip: 1.1 });
    for (const s of [1, -1]) {
      strap(
        [
          [s * 0.16, 0.08],
          [s * 0.162, 0.15],
        ],
        0.028,
        0.0045,
        { on: 1, free: 1, lift: 0.004 },
      );
      snap(s * 0.162, 0.138, 0.008, { on: 1, base: 0.004 });
      strap(
        [
          [s * 0.3, 0.09],
          [s * 0.3, 0.135],
        ],
        0.028,
        0.0045,
        { on: 1, free: 1 },
      );
      dring(s * 0.3, 0.135, D, 0.019, { on: 1, base: 0.005 });
    }
  }
  return P;
}

function spline(p, step) {
  const o = [],
    g = (i) => p[clamp(i, 0, p.length - 1)];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)],
      n = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n,
        f = (q) =>
          0.5 *
          (2 * b[q] +
            (c[q] - a[q]) * t +
            (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t +
            (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      o.push([f(0), f(1)]);
    }
  }
  o.push([...p[p.length - 1]]);
  return o;
}
/*                                                                                  */
function stations(f, C, step, seed) {
  let pts,
    closed = f.ring != null;
  if (closed) {
    const n = Math.ceil(C / step);
    pts = [];
    const k1 = 2 + (seed % 3),
      k2 = 5 + (seed % 4),
      ph = hash(seed) * TAU;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU;
      pts.push([(i / n) * C, f.ring + (f.wav || 0) * (Math.sin(a * k1 + ph) + 0.5 * Math.sin(a * k2 + ph * 2))]);
    }
  } else pts = spline(f.path, step);
  const n = pts.length - 1,
    dir = f.dir || 1,
    out = [];
  let len = 0;
  for (let i = 0; i <= n; i++) {
    const A = closed ? (i ? pts[i - 1] : [pts[n - 1][0] - C, pts[n - 1][1]]) : pts[Math.max(0, i - 1)];
    const B = closed ? (i < n ? pts[i + 1] : [pts[1][0] + C, pts[1][1]]) : pts[Math.min(n, i + 1)];
    const l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1,
      tu = (B[0] - A[0]) / l,
      tv = (B[1] - A[1]) / l;
    if (i) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    out.push({ u: pts[i][0], v: pts[i][1], nu: -tv * dir, nv: tu * dir, s: len });
  }
  for (const q of out) q.t = q.s / (len || 1);
  return { st: out, len, closed };
}
function envOf(f, t, closed) {
  if (closed) return 1;
  const [a, b] = f.ends || [0.12, 0.12];
  return sm(0, a, t) * (f.free ? 1 : sm(0, b, 1 - t));
}

function section(f, e, t, wob) {
  const k = TRIM.k,
    H = f.h * k,
    w = f.w,
    sink = -0.004;
  if (f.soft) {
    const hh = H * e * (1 + 0.25 * wob),
      z = -0.003 * (1 - e),
      S = [
        [-0.001, -0.0025 + z, 0.8, 0],
        [0, hh * 0.35 + z, 0.88, 0],
        [0.0018, hh * 0.8 + z, 0.96, 0],
        [0.005, hh + z, 1, 0],
      ];
    for (let i = 1; i <= 5; i++) {
      const q = i / 5;
      S.push([mix(0.005, w, q), mix(hh, -0.0015, q * q * (3 - 2 * q) * 0.6 + q * 0.4) + z, 1, 0]);
    }
    return S;
  }
  if (f.t === 'flap') {
    const hh = H * (0.25 + 0.75 * e) * (1 + 0.3 * wob),
      ww = w * (0.55 + 0.45 * e),
      r = Math.min(0.0032, hh * 0.35) * (f.lip || 1) + 0.0008;
    const z = f.on ? 0 : sink * (1 - e),
      S = [],
      off = 0;
    S.push([off + r * 2.4, (f.on ? -0.001 : sink) + z, 0.2, 0], [off + r * 0.8, hh * 0.48 + z, 0.4, 0]);
    for (let i = 0; i <= 3; i++) {
      const a = Math.PI * 1.1 - (i / 3) * Math.PI * 0.6;
      S.push([off + r + Math.cos(a) * r, hh - r + Math.sin(a) * r + z, 0.75 + 0.08 * i, 0]);
    }
    const g = Math.min(0.012, ww * 0.35);
    S.push([g - 0.0025, hh * 0.95 + z, 1, 0], [g, hh * 0.93 - 0.0013 + z, 0.82, 0], [g + 0.0025, hh * 0.9 + z, 1, 0]);
    for (let i = 1; i <= 4; i++) {
      const q = i / 4,
        d = mix(g + 0.0025, ww, q);
      S.push([d, mix(hh * 0.9, f.on ? -0.0015 : sink, 1 - (1 - q) ** 1.6) + z * (1 - q), 1, 0]);
    }
    return S;
  }
  const hw = (w / 2) * (f.free ? 1 - 0.25 * sm(0.93, 1, t) : 1),
    m = f.m ?? 1;
  const up = (f.lift || 0) * sm(0.4, 1, t) + (f.arch || 0) * Math.sin(Math.PI * t);
  const hh = H * (0.3 + 0.7 * e) + up,
    z = f.on ? -0.004 * (1 - e) : sink * (1 - e),
    lo = up > 0.001 ? up - 0.0005 : (f.on ? -0.0015 : sink) + z,
    b = Math.min(0.0018, H * 0.4);
  const S = [
    [-hw + 0.001, lo, 0.4, m],
    [-hw, hh - b + z, 0.75, m],
    [-hw + b, hh + z, 1, m],
  ];
  const n = 2;
  for (let i = 1; i < n; i++) {
    const q = i / n;
    S.push([mix(-hw + b * 1.2, hw - b * 1.2, q), hh + 0.0006 * Math.sin(q * Math.PI) + z, 1, m]);
  }
  S.push([hw - b, hh + z, 1, m], [hw, hh - b + z, 0.75, m], [hw - 0.001, lo, 0.4, m]);
  if (up > 0.001) S.push([-hw + 0.001, lo, 0.4, m]);
  return S;
}
/*                                                                          */
function stamp(f, d) {
  const H = f.h * TRIM.k,
    w = f.w;
  if (f.soft)
    return [
      H * f.field * (sm(-0.003, 0.005, d) * (1 - sm(0.005, w, d)) - 0.35 * Math.exp(-(((d + 0.006) / 0.006) ** 2))),
      0,
      0,
    ];
  if (f.t === 'flap')
    return d < 0
      ? [0, sm(-0.02, 0, d) * 0.5, Math.exp(d / 0.009)]
      : [H * (1 - sm(0.008, w, d)), 1 - sm(w * 0.7, w * 1.15, d), 0];
  const o = Math.abs(d) - w / 2;
  return o > 0 ? [0, sm(0.015, 0, o) * 0.6, 0.8 * Math.exp(-o / 0.007)] : [H, 1, 0];
}
/*                                                                                                       */
export function trimField(plan, C, v0, v1, w, h) {
  const n = w * h,
    dx = C / w,
    dy = (v1 - v0) / h,
    T = new Float32Array(n),
    K = new Float32Array(n),
    S = new Float32Array(n);
  const put = (k, f, d, e) => {
    const [y, hd, s] = stamp(f, d);
    if (f.soft) {
      T[k] += y * e;
      return;
    }
    if (y * e > T[k]) T[k] = y * e;
    if (hd * e > K[k]) K[k] = hd * e;
    if (s * e > S[k]) S[k] = s * e;
  };
  plan.forEach((f, id0) => {
    const id = f.seed ? f.seed - 1 : id0;
    if (f.on) return;
    if (f.ring != null) {
      const { st } = stations(f, C, dx, id + 1),
        dir = f.dir || 1,
        R = f.w * 1.3 + 0.03;
      for (let i = 0; i < w; i++) {
        const c = st[Math.min(st.length - 1, Math.round((i / w) * (st.length - 1)))].v;
        for (let j = Math.max(0, ((c - R - v0) / dy) | 0); j < h && v0 + j * dy < c + R; j++)
          put(j * w + i, f, (v0 + (j + 0.5) * dy - c) * dir, f.clear ? f.clear((i + 0.5) * dx, c) : 1);
      }
    } else if (f.path) {
      const { st } = stations(f, C, 0.006, id + 1),
        R = f.w * 1.8 + 0.025;
      let a = 1e9,
        b = -1e9,
        c = 1e9,
        d = -1e9;
      for (const q of st) {
        a = Math.min(a, q.u);
        b = Math.max(b, q.u);
        c = Math.min(c, q.v);
        d = Math.max(d, q.v);
      }
      for (let j = Math.max(0, ((c - R - v0) / dy) | 0); j < h && v0 + j * dy < d + R; j++)
        for (let ii = Math.floor((a - R) / dx); ii <= (b + R) / dx; ii++) {
          const u = (ii + 0.5) * dx,
            v = v0 + (j + 0.5) * dy;
          let best = 1e9,
            q = null;
          for (const s of st) {
            const e2 = (s.u - u) ** 2 + (s.v - v) ** 2;
            if (e2 < best) {
              best = e2;
              q = s;
            }
          }
          if (best > R * R) continue;
          const du = u - q.u,
            dv = v - q.v,
            along = Math.abs(du * q.nv - dv * q.nu);
          if (along > 0.006) continue;
          put(
            j * w + (((ii % w) + w) % w),
            f,
            du * q.nu + dv * q.nv,
            envOf(f, q.t, false) * (f.clear ? f.clear(q.u, q.v) : 1),
          );
        }
    }
  });
  return { T, K, S };
}

function builder() {
  const V = [],
    I = [];
  const vert = (u, v, h, ao, m, su = u + h * 0.7, sv = v + h * 0.6) => {
    V.push(u, v, h, 0, 0, 0, ao, m, su, sv);
    return V.length / 10 - 1;
  };
  /*                                                                                 */
  const grid = (rows, flip, wrap) => {
    const nr = rows.length,
      nc = rows[0].length,
      base = V.length / 10;
    rows.forEach((r, i) =>
      r.forEach((p, j) => {
        if (p.length < 7) vert(p[0], p[1], p[2], p[3], p[4], i * 0.004, j * 0.004);
        else vert(...p);
      }),
    );
    const i0 = I.length;
    for (let i = 0; i < nr - 1; i++)
      for (let j = 0; j < nc - 1; j++) {
        const a = base + i * nc + j,
          b = a + nc,
          c = b + 1,
          d = a + 1;
        if (flip) I.push(a, c, b, a, d, c);
        else I.push(a, b, c, a, c, d);
      }
    for (let t = i0; t < I.length; t += 3) {
      const a = I[t] * 10,
        b = I[t + 1] * 10,
        c = I[t + 2] * 10;
      const x1 = V[b] - V[a],
        y1 = V[b + 1] - V[a + 1],
        z1 = V[b + 2] - V[a + 2],
        x2 = V[c] - V[a],
        y2 = V[c + 1] - V[a + 1],
        z2 = V[c + 2] - V[a + 2];
      const nx = y1 * z2 - z1 * y2,
        ny = z1 * x2 - x1 * z2,
        nz = x1 * y2 - y1 * x2;
      for (const q of [a, b, c]) {
        V[q + 3] += nx;
        V[q + 4] += ny;
        V[q + 5] += nz;
      }
    }
    if (wrap)
      for (let j = 0; j < nc; j++) {
        const a = (base + j) * 10,
          b = (base + (nr - 1) * nc + j) * 10;
        for (let q = 3; q < 6; q++) V[a + q] = V[b + q] = V[a + q] + V[b + q];
      }
    for (let k = base * 10; k < V.length; k += 10) {
      const l = Math.hypot(V[k + 3], V[k + 4], V[k + 5]) || 1;
      V[k + 3] /= l;
      V[k + 4] /= l;
      V[k + 5] /= l;
      if (l === 1 && !V[k + 5]) V[k + 5] = 1;
    }
  };
  return { V, I, grid };
}
/*                                                                             */
function tube(B, pts, r, m, { closed = true, seg = 8, flat = 1, ao = 1 } = {}) {
  const n = pts.length,
    rows = [];
  for (let i = 0; i < n; i++) {
    const A = pts[closed ? (i - 1 + n - 1) % (n - 1) : Math.max(0, i - 1)],
      Bp = pts[closed ? (i + 1) % (n - 1) : Math.min(n - 1, i + 1)],
      p = pts[i];
    let tx = Bp[0] - A[0],
      ty = Bp[1] - A[1],
      tz = Bp[2] - A[2];
    const l = Math.hypot(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    let sx = -ty,
      sy = tx;
    const sl = Math.hypot(sx, sy) || 1;
    sx /= sl;
    sy /= sl;
    const ux = ty * 0 - tz * sy,
      uy = tz * sx,
      uz = tx * sy - ty * sx;
    const row = [];
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * TAU,
        c = Math.cos(a),
        s = Math.sin(a),
        cc = Math.sign(c) * Math.abs(c) ** flat,
        ss = Math.sign(s) * Math.abs(s) ** flat;
      row.push([
        p[0] + (sx * cc + ux * ss) * r,
        p[1] + (sy * cc + uy * ss) * r,
        p[2] + uz * ss * r,
        ao * (0.7 + 0.3 * (s * 0.5 + 0.5)),
        m,
      ]);
    }
    rows.push(row);
  }
  B.grid(rows, true, closed);
}
/* 
                                                                                           
                                                                                                    
 */
export function trimMesh(plan, C, ground, o = {}) {
  const B = builder(),
    step = o.step || TRIM.step;
  const under = [];
  const below = (u, v) => {
    let y = 0;
    for (const q of under) y = Math.max(y, q(u, v));
    return y;
  };
  const order = plan.map((f, id) => [f, f.seed || id + 1]).sort((a, b) => (a[0].on ? 1 : 0) - (b[0].on ? 1 : 0));
  for (const [f, id] of order) {
    if (f.t === 'flap' || f.t === 'band') {
      const { st, closed, len } = stations(f, C, f.t === 'band' && !f.ring ? step * 0.7 : step, id);
      const rows = [],
        flip = (f.dir || 1) < 0;
      let last = null,
        held = 0;
      for (const q of st) {
        let e = envOf(f, q.t, closed);
        if (f.clear) e *= f.clear(q.u, q.v);
        const wob = closed
          ? 0.8 * noise(Math.cos(q.t * TAU) * 2.2 + Math.sin(q.t * TAU) * 1.7 + id * 9) +
            0.2 * noise(Math.cos(q.t * TAU) * 5 + Math.sin(q.t * TAU) * 4 + id * 5)
          : noise(q.s / 0.05 + id * 9);
        const S = section(f, e, q.t, wob);
        const g0 = ground(q.u, q.v);
        if (f.hang) held = Math.max(held * 0.93, below(q.u, q.v));
        let arc = 0,
          pd = S[0][0],
          ph = S[0][1];
        const hh0 = f.h;
        const row = S.map(([d, h, ao, m]) => {
          arc += Math.hypot(d - pd, h - ph);
          pd = d;
          ph = h;
          const u = q.u + q.nu * d,
            v = q.v + q.nv * d;
          if (f.soft) return [u, v, h, ao, m, u, v];
          const g = mix(g0, ground(u, v), f.t === 'band' ? 0.7 : 0.5 + 0.5 * sm(0, f.w * 0.5, d));
          const y = g + h + (f.on ? (f.hang ? held : below(u, v)) : 0);
          if (m === 0) {
            const sd = 0.01 + Math.max(0, d - 0.01) + (Math.min(d, 0.01) - 0.01) * 0.3 + (h - hh0) * 0.3;
            return [u, v, y, ao, m, q.u + q.nu * sd, q.v + q.nv * sd];
          }
          return [u, v, y, ao, m, q.s + id * 0.37, arc];
        });
        rows.push(row);
        last = row;
      }
      const v0s = B.V.length;
      B.grid(rows, flip, closed);
      if (f.soft) {
        for (let k = v0s; k < B.V.length; k += 10) {
          const x = B.V[k + 3] * 0.5,
            y = B.V[k + 4] * 0.5,
            l = Math.hypot(x, y, 1);
          B.V[k + 3] = x / l;
          B.V[k + 4] = y / l;
          B.V[k + 5] = 1 / l;
        }
        continue;
      }
      if (f.free && last) {
        const q = st[st.length - 1],
          tu = q.nv * (f.dir || 1),
          tv = -q.nu * (f.dir || 1);
        B.grid(
          [
            last,
            last.map((p) => [p[0] + tu * 0.001, p[1] + tv * 0.001, mix(p[2], last[0][2], 0.8), 0.7, p[4], p[5], p[6]]),
          ],
          flip,
          false,
        );
      }
      if (closed) {
        const dir = f.dir || 1,
          N = st.length - 1;
        under.push((u, v) => {
          const i = Math.round(((((u / C) % 1) + 1) % 1) * N);
          return stamp(f, (v - st[i].v) * dir)[0];
        });
      } else if (!f.on || f.t === 'band') {
        const sub = st.filter((_, i) => i % 2 === 0 || i === st.length - 1),
          R = f.w * 1.8;
        under.push((u, v) => {
          let best = 1e9,
            q = null,
            du = 0;
          for (const s of sub) {
            const a = wrapC(u - s.u, C),
              e2 = a * a + (v - s.v) ** 2;
            if (e2 < best) {
              best = e2;
              q = s;
              du = a;
            }
          }
          if (best > R * R) return 0;
          const dv = v - q.v;
          if (Math.abs(du * q.nv - dv * q.nu) > step * 1.5) return 0;
          const e = envOf(f, q.t, false);
          return (stamp(f, du * q.nu + dv * q.nv)[0] + (f.lift || 0) * sm(0.4, 1, q.t)) * e + (f.on ? q.b || 0 : 0);
        });
        if (f.on) for (const s of sub) s.b = 0;
        if (f.on) {
          const me = under.pop();
          for (const s of sub) s.b = below(s.u, s.v);
          under.push(me);
        }
      }
      continue;
    }
    const [cu, cv] = f.at,
      ca = Math.cos(f.a || 0),
      sa = Math.sin(f.a || 0);
    const z0 = ground(cu, cv) + Math.max(f.base || 0, below(cu, cv)) * (f.base ? 0 : 1) + (f.base || 0) * TRIM.k;
    const at = (x, y, z) => [cu + ca * x - sa * y, cv + sa * x + ca * y, z0 + z];
    const k = TRIM.k;
    if (f.t === 'dring') {
      const pts = [],
        R = f.R;
      for (let i = 0; i <= 20; i++) {
        const a = -Math.PI / 2 + (i / 20) * Math.PI;
        pts.push(at(0.004 + Math.cos(a) * R * 1.1, Math.sin(a) * R, 0.002 + 0.004 * Math.cos(a)));
      }
      for (let i = 1; i < 6; i++) pts.push(at(0.004, mix(R, -R, i / 6), 0.002));
      pts.push(pts[0]);
      tube(B, pts, 0.0033, 2, { seg: 8 });
    } else if (f.t === 'snap') {
      const rows = [];
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * TAU;
        rows.push(
          [
            [1, -0.002, 0.6],
            [1, 0.001, 0.9],
            [0.8, 0.0028, 1],
            [0.45, 0.0034, 1],
            [0.3, 0.0026, 0.7],
            [0.02, 0.0026, 0.7],
          ].map(([r, z, ao]) => [...at(Math.cos(a) * f.R * r, Math.sin(a) * f.R * r, z), ao, 2]),
        );
      }
      B.grid(rows, false, true);
    } else if (f.t === 'loop') {
      const rows = [],
        n = 16,
        hw = f.W / 2,
        th = 0.003;
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          x = (t - 0.5) * f.L,
          a = Math.max(0, Math.sin(Math.PI * clamp((t - 0.12) / 0.76))),
          z = th + f.h * k * a ** 0.8 - 0.004 * (1 - sm(0, 0.1, Math.min(t, 1 - t)));
        const p = at(x, 0, 0),
          g = ground(p[0], p[1]) + below(p[0], p[1]) - z0;
        rows.push(
          [
            [-hw, z - th, 0.4],
            [-hw, z - 0.001, 0.8],
            [-hw + 0.0015, z, 1],
            [0, z + 0.0005, 1],
            [hw - 0.0015, z, 1],
            [hw, z - 0.001, 0.8],
            [hw, z - th, 0.4],
            [-hw, z - th, 0.4],
          ].map(([y, zz, ao]) => [...at(x, y, zz + g), ao, f.m ?? 1]),
        );
      }
      B.grid(rows, false, false);
    }
  }
  return { V: Float32Array.from(B.V), I: Uint32Array.from(B.I) };
}
