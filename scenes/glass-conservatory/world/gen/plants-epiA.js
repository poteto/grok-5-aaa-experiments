import { makeRng, UP, TAU, GOLD, clamp, mix, ss, noise, prof } from './plants-flora.js';
import { costOf } from './plants-cat.js';
var add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
var sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
var scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
var madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
var dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
var cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
var len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
var norm = (a) => {
  const l = 1 / (Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1);
  return [a[0] * l, a[1] * l, a[2] * l];
};
var mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
var dist = (a, b) => {
  const x = a[0] - b[0],
    y = a[1] - b[1],
    z = a[2] - b[2];
  return Math.sqrt(x * x + y * y + z * z);
};
var anyPerp = (n) => (Math.abs(n[1]) < 0.9 ? norm([-n[2], 0, n[0]]) : norm([0, n[2], -n[1]]));
function rotateAxis(v, k, ang) {
  const c = Math.cos(ang),
    s = Math.sin(ang),
    d = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1 - c);
  return [
    v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d,
    v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d,
    v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d,
  ];
}
var fin = (v, d) => (Number.isFinite(v) ? v : d);
var vec = (v, d) =>
  v && v.length >= 3 && Number.isFinite(v[0] + v[1] + v[2]) && len(v) > 1e-6 ? norm([v[0], v[1], v[2]]) : d.slice();
var nrm = (v, d = UP) => {
  const l = len(v);
  return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : d.slice();
};
var tang = (v, n) => {
  const t = madd(v, n, -dot(v, n)),
    l = len(t);
  return l > 1e-4 ? scale(t, 1 / l) : anyPerp(n);
};
var comb = (...a) => {
  let x = 0,
    y = 0,
    z = 0;
  for (let i = 0; i < a.length; i += 2) {
    const v = a[i],
      k = a[i + 1];
    x += v[0] * k;
    y += v[1] * k;
    z += v[2] * k;
  }
  return nrm([x, y, z]);
};
var cmul = (c, k, r = 1, g = 1, b = 1) => [c[0] * k * r, c[1] * k * g, c[2] * k * b];
var recentHosts = /* @__PURE__ */ new Map();
var hostKey = (h) => {
  const a = h && h.pts && h.pts[0],
    b = a && h.pts[h.pts.length - 1];
  return b && a
    ? `${h.pts.length}:${a[0].toFixed?.(3)},${a[1].toFixed?.(3)},${a[2].toFixed?.(3)}:${b[0].toFixed?.(3)},${b[1].toFixed?.(3)},${b[2].toFixed?.(3)}`
    : '';
};
function hostSegs(h, near = null, reach = 1e9) {
  const out = [];
  const P = h && h.pts;
  if (!P || P.length < 2) return out;
  const R = (i) => {
    const r = typeof h.r === 'number' ? h.r : h.r ? h.r[Math.min(i, h.r.length - 1)] : 0;
    return fin(r, 0);
  };
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i],
      b = P[i + 1];
    if (!a || !b) continue;
    const ex = b[0] - a[0],
      ey = b[1] - a[1],
      ez = b[2] - a[2],
      l2 = ex * ex + ey * ey + ez * ez;
    if (!(l2 > 1e-10)) continue;
    const r0 = R(i),
      r1 = R(i + 1);
    if (near) {
      const px = near[0] - a[0],
        py = near[1] - a[1],
        pz = near[2] - a[2],
        t = clamp((px * ex + py * ey + pz * ez) / l2);
      if (Math.hypot(px - ex * t, py - ey * t, pz - ez * t) - Math.max(r0, r1) > reach) continue;
    }
    out.push({ ax: a[0], ay: a[1], az: a[2], ex, ey, ez, il: 1 / l2, r0, dr: r1 - r0, i });
  }
  return out;
}
function coarsen(segs, maxL = 0.6) {
  if (segs.length < 6) return segs;
  const out = [];
  let a = null,
    L = 0;
  for (let i = 0; i < segs.length; i++) {
    const g = segs[i],
      gl = 1 / Math.sqrt(g.il);
    if (!a) {
      a = g;
      L = 0;
    }
    L += gl;
    const n = segs[i + 1],
      al2 = 1 / Math.sqrt(a.il),
      c = n ? ((a.ex * n.ex + a.ey * n.ey + a.ez * n.ez) * al2) / Math.sqrt(n.il) : 0;
    if (!n || L > maxL || c < 0.995 || n.i !== g.i + 1) {
      if (a === g) out.push(g);
      else {
        const ex = g.ax + g.ex - a.ax,
          ey = g.ay + g.ey - a.ay,
          ez = g.az + g.ez - a.az,
          l2 = ex * ex + ey * ey + ez * ez || 1e-9;
        out.push({ ax: a.ax, ay: a.ay, az: a.az, ex, ey, ez, il: 1 / l2, r0: a.r0, dr: g.r0 + g.dr - a.r0, i: a.i });
      }
      a = null;
    }
  }
  return out;
}
function packDist(S) {
  const n = S.length,
    P = new Float64Array(n * 13);
  S.forEach((s, i) =>
    P.set(
      [
        s.ax + s.ex / 2,
        s.ay + s.ey / 2,
        s.az + s.ez / 2,
        0.5 / Math.sqrt(s.il) + Math.max(s.r0, s.r0 + s.dr),
        s.ax,
        s.ay,
        s.az,
        s.ex,
        s.ey,
        s.ez,
        s.il,
        s.r0,
        s.dr,
      ],
      i * 13,
    ),
  );
  return (x, y, z) => {
    let d = 1e9;
    for (let o = 0; o < n * 13; o += 13) {
      const cx = x - P[o],
        cy = y - P[o + 1],
        cz = z - P[o + 2],
        b = d + P[o + 3];
      if (b < 0 || cx * cx + cy * cy + cz * cz > b * b) continue;
      const px = x - P[o + 4],
        py = y - P[o + 5],
        pz = z - P[o + 6],
        ex = P[o + 7],
        ey = P[o + 8],
        ez = P[o + 9];
      let t = (px * ex + py * ey + pz * ez) * P[o + 10];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = px - ex * t,
        qy = py - ey * t,
        qz = pz - ez * t,
        q = Math.sqrt(qx * qx + qy * qy + qz * qz) - P[o + 11] - P[o + 12] * t;
      if (q < d) d = q;
    }
    return d;
  };
}
function segDist(S, x, y, z) {
  let d = 1e9;
  for (let i = 0; i < S.length; i++) {
    const s = S[i],
      px = x - s.ax,
      py = y - s.ay,
      pz = z - s.az;
    let t = (px * s.ex + py * s.ey + pz * s.ez) * s.il;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = px - s.ex * t,
      qy = py - s.ey * t,
      qz = pz - s.ez * t,
      q = Math.sqrt(qx * qx + qy * qy + qz * qz) - s.r0 - s.dr * t;
    if (q < d) d = q;
  }
  return d;
}
function segGrad(S, x, y, z) {
  let d = 1e10,
    gx = 0,
    gy = 1,
    gz = 0;
  for (let i = 0; i < S.length; i++) {
    const s = S[i],
      px = x - s.ax,
      py = y - s.ay,
      pz = z - s.az;
    let t = (px * s.ex + py * s.ey + pz * s.ez) * s.il;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = px - s.ex * t,
      qy = py - s.ey * t,
      qz = pz - s.ez * t,
      l = Math.sqrt(qx * qx + qy * qy + qz * qz),
      q = l - s.r0 - s.dr * t;
    if (q < d && l > 1e-9) {
      d = q;
      gx = qx / l;
      gy = qy / l;
      gz = qz / l;
    }
  }
  return [gx, gy, gz];
}
var gradOf = (f, x, y, z, h) => (f.g ? f.g(x, y, z) : grad(f, x, y, z, h));
function cached(f, c, half, N = 16) {
  const cell = (2 * half) / N,
    M = N + 1,
    G = new Float32Array(M * M * M).fill(NaN),
    ox = c[0] - half,
    oy = c[1] - half,
    oz = c[2] - half,
    ic = 1 / cell;
  const at = (i, j, k) => {
    const id = (k * M + j) * M + i;
    let v = G[id];
    if (v !== v) {
      v = f(ox + i * cell, oy + j * cell, oz + k * cell);
      if (v !== v) v = 9;
      G[id] = v = v > 1e4 ? 1e4 : v < -1e4 ? -1e4 : v;
    }
    return v;
  };
  const g = (x, y, z) => {
    let u = (x - ox) * ic,
      v = (y - oy) * ic,
      w = (z - oz) * ic;
    if (u < 0) u = 0;
    else if (u >= N) u = N - 1e-4;
    if (v < 0) v = 0;
    else if (v >= N) v = N - 1e-4;
    if (w < 0) w = 0;
    else if (w >= N) w = N - 1e-4;
    const i = u | 0,
      j = v | 0,
      k = w | 0;
    u -= i;
    v -= j;
    w -= k;
    const a = at(i, j, k),
      b = at(i + 1, j, k),
      c2 = at(i, j + 1, k),
      d = at(i + 1, j + 1, k),
      e = at(i, j, k + 1),
      f2 = at(i + 1, j, k + 1),
      g2 = at(i, j + 1, k + 1),
      h2 = at(i + 1, j + 1, k + 1);
    const p = mix(mix(a, b, u), mix(c2, d, u), v),
      q = mix(mix(e, f2, u), mix(g2, h2, u), v);
    return p + (q - p) * w;
  };
  g.cell = cell;
  return g;
}
function grad(f, x, y, z, h) {
  const a = f(x + h, y - h, z - h),
    b = f(x - h, y - h, z + h),
    c = f(x - h, y + h, z - h),
    d = f(x + h, y + h, z + h);
  return nrm([a - b - c + d, -a - b + c + d, -a + b - c + d]);
}
var MAXTRI = { bromeliad: 4e3, staghorn: 5600, airfern: 4e3 };
var field = (f) => {
  f.g = f.g || ((x, y, z) => grad(f, x, y, z, f.cell * 0.5));
  return f;
};
var both2 = (A, B) => {
  const f = (x, y, z) => Math.min(A(x, y, z), B(x, y, z));
  f.g = (x, y, z) => (A(x, y, z) <= B(x, y, z) ? A : B).g(x, y, z);
  return f;
};
var caps = (S) => {
  const f = packDist(S);
  f.g = (x, y, z) => segGrad(S, x, y, z);
  return f;
};
var PROBE = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
function perch(B, S, name) {
  const env = B.env || {},
    h = clamp(fin(S.h, 0.5), 0.06, 6),
    r = clamp(fin(S.r, h * 0.7), h * 0.3, h * 1.8);
  const p0 = [fin(S.x, 0), fin(S.y, 0), fin(S.z, 0)],
    q = clamp(fin(S.q, 0.6)),
    seed = Math.floor(fin(+S.seed, 1)) | 0;
  const c01 = (k, d) => clamp(fin(S[k], d));
  const C = {
    B,
    h,
    r,
    q,
    seed,
    p: p0.slice(),
    n: vec(S.n, UP),
    L: vec(S.L, UP),
    I: c01('I', 0.6),
    moist: c01('moist', 0.6),
    age: c01('age', 0.6),
    stress: c01('stress', 0.15),
    care: c01('care', 0.3),
    hero: !!S.hero,
    R: makeRng((Math.imul(seed, 2246822507) ^ 1540483477) >>> 0 || 7),
    leaf: B.leaf,
    bark: B.bark,
    axis: null,
    hr: 1e9,
    reach: Math.max(h, r) * 1.7,
  };
  C.off =
    S.off && Number.isFinite(S.off[0] + S.off[1]) ? [clamp(S.off[0], -r, r), 0, clamp(S.off[1], -r, r)] : [0, 0, 0];
  C.cap = clamp(B.cap > 0 && B.cap < 1e9 ? B.cap : costOf(name, h, q), 150, MAXTRI[name]);
  C.left = () => C.cap - B.tris;
  C.wild = clamp((1 - C.care) * 0.8 + C.stress * 0.3);
  const wrap = (f, d) => (f ? (x, y, z) => fin(f(x, y, z), d) : () => d);
  const rawS = wrap(env.solid, 99),
    gnd = wrap(env.ground, -1e4);
  let rawF = wrap(env.free, 99);
  let segs = coarsen(hostSegs(S.host, p0, C.reach * 0.8).filter((s) => s.r0 > 0)),
    hd = segDist(segs, ...p0);
  const tol = Math.max(0.06, h * 0.15),
    far = C.reach * 0.75;
  if (hd > tol + 0.1) segs = [];
  const key = segs.length ? hostKey(S.host) : '',
    all = key && recentHosts.get(key);
  let others = [];
  if (all) {
    for (const o of all)
      if (
        o.key !== key &&
        o.rmax > 0.05 &&
        o.mn.every((v, k) => p0[k] > v - far - o.rmax && p0[k] < o.mx[k] + far + o.rmax)
      )
        others.push(...o.lod.filter((g) => g.r0 > 0.05));
  }
  if (!all && key) {
    for (const o of B.F?.hosts || [])
      if (o !== S.host && (o?.r?.[0] ?? o?.r) > 0.05)
        others.push(...coarsen(hostSegs(o, p0, far * 0.8)).filter((g) => g.r0 > 0.05));
  }
  others = others
    .map((g) => ((g.d = segDist([g], ...p0)), g))
    .filter((g) => g.d < far * 0.8)
    .sort((a, b) => a.d - b.d)
    .slice(0, 12);
  const Hs = caps(segs),
    sd = rawS(...p0),
    hasHost = segs.length > 0,
    hasSolid = sd < Math.max(tol, 0.15);
  if (hasHost) {
    const s = segs.reduce((a, b) => (segDist([a], ...p0) < segDist([b], ...p0) ? a : b)),
      t = clamp(((p0[0] - s.ax) * s.ex + (p0[1] - s.ay) * s.ey + (p0[2] - s.az) * s.ez) * s.il);
    C.axis = norm([s.ex, s.ey, s.ez]);
    C.hr = s.r0 + s.dr * t;
    const radial = sub(p0, [s.ax + s.ex * t, s.ay + s.ey * t, s.az + s.ez * t]);
    if (len(radial) > C.hr * 0.3 && dot(norm(radial), C.n) < (all ? -0.3 : 0.5)) C.n = norm(radial);
  }
  const g0 = Math.max(-1e4, gnd(p0[0], p0[2])),
    od = others.length ? others[0].d : 1e9;
  let sup, soft;
  C.mounted = hasHost || hasSolid;
  if (hasHost && (!hasSolid || Math.abs(sd - Math.min(hd, od)) < Math.max(all ? 0.2 : 0.015, C.hr * 0.25))) {
    sup = soft = Hs;
    if (others.length) {
      soft = caps(others.slice(0, 2).concat(segs, others.slice(2)));
      if (od < Math.min(0.35, h * 0.4)) {
        C.fork = true;
        C.bed = soft;
      }
    } else if (
      hasSolid &&
      !all &&
      PROBE.some((d) => {
        const e = madd(p0, d, far * 0.55),
          v = rawS(...e);
        return dot(d, C.n) > -0.6 && v < far * 0.44 && v < Hs(...e) - 0.04;
      })
    )
      soft = both2(
        Hs,
        field(
          cached(
            (x, y, z) => {
              const v = rawS(x, y, z);
              return v < Hs(x, y, z) - 0.04 ? v : Math.max(v, 0.4);
            },
            p0,
            far,
            5,
          ),
        ),
      );
    const q1 = madd(p0, C.n, 0.05);
    if (hasSolid && Math.abs(rawF(...q1) - soft(...q1)) < 0.02) rawF = () => 99;
  } else if (hasSolid) {
    sup = soft = field(cached(rawS, p0, clamp(C.reach * 0.8, 0.3, 2.5), 16));
    C.direct = rawS;
  } else {
    C.n = [0, 1, 0];
    C.flat = true;
    sup = soft = Math.abs(p0[1] - g0) < tol + 0.2 ? (x, y, z) => y - gnd(x, z) : (x, y) => y - p0[1];
    sup.g = () => [0, 1, 0];
  }
  C.surf = sup;
  C.touch = soft;
  if (C.mounted && p0[1] - g0 < C.reach) {
    const fl = (x, y) => y - g0;
    fl.g = () => [0, 1, 0];
    C.touch = both2(soft, fl);
  }
  C.gh = clamp(Math.min(h, C.hr * 2) * 0.03, 2e-3, 0.03);
  if (C.mounted) {
    const f = C.direct || Hs;
    let p = p0.slice();
    for (let i = 0; i < 3; i++) {
      const d = f(...p);
      if (Math.abs(d) > 0.3 || Math.abs(d) < 1e-4) break;
      p = madd(p, gradOf(f, ...p, C.gh), -d);
    }
    if (dist(p, p0) < 0.1 + h * 0.1) C.p = p;
    if (!hasHost) {
      C.n = grad(f, ...C.p, C.gh * 2);
      const u = anyPerp(C.n),
        v = cross(C.n, u),
        e = h * 0.12,
        cv_ = (w) => f(...madd(C.p, w, e)) + f(...madd(C.p, w, -e)),
        cu = cv_(u),
        cv = cv_(v),
        mx = Math.max(cu, cv);
      if (mx > e * 0.1) {
        C.hr = clamp((e * e) / mx, 0.02, 5);
        C.axis = cu > cv ? v : u;
      }
    }
  }
  const pc = madd(C.p, C.n, h * 0.3),
    f0 = rawF(...pc);
  C.clear = C.touch;
  if (f0 < 98) {
    let fmin = Math.min(f0, rawF(...madd(C.p, C.n, 0.02))) - far * 0.3;
    for (const d of PROBE) fmin = Math.min(fmin, rawF(...madd(pc, d, far * 0.6)) - far * 0.35);
    if (fmin <= 0.2 * h + 0.05) {
      const lift = Math.max(0, 0.3 * h - f0) * 0.9;
      C.keep = field(cached((x, y, z) => rawF(x, y, z) + lift, pc, far, 7));
      C.clear = both2(C.touch, C.keep);
    }
  }
  let A = C.axis ? tang(C.axis, C.n) : Math.abs(C.n[1]) < 0.95 ? tang(UP, C.n) : anyPerp(C.n);
  if (A[1] < 0) A = scale(A, -1);
  C.A = A;
  C.X = cross(C.n, A);
  C.slope = A[1];
  let hold = C.hr;
  if (C.fork) {
    for (const g of others) if (g.d < 0.5) hold = Math.max(hold, Math.min(g.r0, C.hr * 1.8));
  }
  C.carry = (a, k) => (C.hr < 100 ? Math.max(h * 0.4, (a + k * hold) * (C.fork ? 1.2 : 1)) : 1e9);
  C.swayK = clamp(h * 0.9, 0.15, 1);
  return C;
}
function crawl(C, p, dir, L, n, o = {}) {
  const f = o.f || C.surf,
    ds = L / n,
    ph = o.ph || 0;
  let N = f.g(...p),
    D = tang(dir, N),
    cur = madd(p, N, -f(...p));
  const out = [{ p: cur, n: N }];
  for (let i = 1; i <= n; i++) {
    if (o.wander)
      D = rotateAxis(D, N, ((0.45 * (Math.sin((i / n) * 6 + ph) + 0.5 * Math.sin((i / n) * 11 + ph * 3))) / n) * 3);
    if (o.pull) D = tang(comb(D, 1, o.pull, 1 / n), N);
    let q = madd(cur, D, ds);
    N = f.g(...q);
    q = madd(q, N, -f(...q));
    if (C.direct) {
      const e = f(...q);
      if (Math.abs(e) > ds * 1.5 + 0.02) break;
      q = madd(q, N, -e);
    }
    if (o.wander && C.keepTight && C.keep(...q) < -0.02) break;
    const st = sub(q, cur);
    if (len(st) < ds * 0.2) break;
    D = tang(st, N);
    cur = q;
    out.push({ p: q, n: N });
  }
  return out;
}
var alongSide = (C, x) => crawl(C, C.p, scale(C.X, Math.sign(x) || 1), Math.abs(x) + 1e-3, 4).pop();
function rosetteAxis(C, n, k = 0.6, least = 0.42) {
  let a = comb(n, 1 - k, UP, k);
  if (C.flat) a = [0, 1, 0];
  a = comb(a, 1, C.L, 0.08 + 0.1 * (1 - C.I), C.off, 0.5 / C.r);
  const dn = dot(a, n),
    mn = C.flat ? 0.9 : least;
  if (dn < mn) a = comb(tang(a, n), Math.sqrt(1 - mn * mn), n, mn);
  return a;
}
function basis(a) {
  const u = anyPerp(a),
    v = cross(a, u);
  return (az, el = 0) => {
    const c = Math.cos(az) * Math.cos(el),
      s = Math.sin(az) * Math.cos(el),
      e = Math.sin(el);
    return [u[0] * c + v[0] * s + a[0] * e, u[1] * c + v[1] * s + a[1] * e, u[2] * c + v[2] * s + a[2] * e];
  };
}
function node(C, parent, kind, pts, o = {}) {
  if (parent >= 0 && C.B.nodes.length >= 56) {
    C.B.bind(parent);
    return parent;
  }
  if (
    pts.length < 2 ||
    dist(pts[0], pts[pts.length - 1]) + (pts.length > 3 ? dist(pts[0], pts[pts.length >> 1]) : 0) < 1e-4
  )
    pts = [pts[0], madd(pts[0], C.n, 0.05)];
  let P = pts;
  if (P.length > 7) {
    P = [];
    for (let i = 0; i < 7; i++) P.push(pts[Math.round((i / 6) * (pts.length - 1))]);
  }
  while (P.length < 3) P = [P[0], mix3(P[0], P[1], 0.5), P[1]];
  if (typeof o.w === 'function' || typeof o.w === 'number') {
    const w = o.w;
    o = { ...o, w: P.map((_, i) => Math.max(2e-3, typeof w === 'number' ? w : w(i / (P.length - 1)))) };
  }
  return C.B.node(parent, kind, P, o);
}
function wind(C, m, s, fl = 0) {
  m.wind = [clamp(s), C.B.phase, clamp(fl) * 0.5, clamp(C.B.stiff + (C.B.var || 0))];
}
var SEEDS = [];
for (let i = 1; SEEDS.length < 48; i++) {
  const v = (i * 0.6180339887) % 1,
    a = (v * 13.7) % 1,
    b = (v * 7.7) % 1;
  if (a > 0.3 && a < 0.7 && b < 0.55) SEEDS.push(v);
}
var calm = (v) => SEEDS[((v - Math.floor(v)) * 48) | 0] || SEEDS[0];
function organ(C) {
  C.B.organ();
  return C.R();
}
function green(C, col, age = 0.4, amt = 0.1) {
  const c = C.B.c(col, age, amt);
  const g0 = c[1],
    g = clamp(g0 + (col[1] - g0) * 0.4, 0.05, 0.095),
    k = g / Math.max(g0, 1e-4);
  return [clamp(c[0] * k, g * 0.45, g * 0.66), g, c[2] * k];
}
function smoothRange(m, v0, i0, fb) {
  const d = m.d,
    I = m.idx;
  for (let i = v0; i < m.n; i++) {
    d[i * 20 + 3] = d[i * 20 + 4] = d[i * 20 + 5] = 0;
  }
  for (let t = i0; t < m.ni; t += 3) {
    const a = I[t] * 20,
      b = I[t + 1] * 20,
      c = I[t + 2] * 20;
    const ux = d[b] - d[a],
      uy = d[b + 1] - d[a + 1],
      uz = d[b + 2] - d[a + 2],
      vx = d[c] - d[a],
      vy = d[c + 1] - d[a + 1],
      vz = d[c + 2] - d[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    d[a + 3] += nx;
    d[a + 4] += ny;
    d[a + 5] += nz;
    d[b + 3] += nx;
    d[b + 4] += ny;
    d[b + 5] += nz;
    d[c + 3] += nx;
    d[c + 4] += ny;
    d[c + 5] += nz;
  }
  for (let i = v0; i < m.n; i++) {
    const o = i * 20 + 3,
      l = Math.sqrt(d[o] * d[o] + d[o + 1] * d[o + 1] + d[o + 2] * d[o + 2]);
    if (l < 1e-18) {
      d[o] = fb[0];
      d[o + 1] = fb[1];
      d[o + 2] = fb[2];
    } else {
      d[o] /= l;
      d[o + 1] /= l;
      d[o + 2] /= l;
    }
  }
}
function blade(C, F, o) {
  const m = C.leaf,
    n = F.length - 1,
    nu = o.nu ?? 2,
    v0 = m.n,
    i0 = m.ni;
  const s0 = o.s0 || 0,
    s1 = o.s1 ?? 0.3,
    fl = o.fl ?? 0.5,
    rnd = o.rnd ?? 0.5,
    base = o.col;
  m.ex = [
    (o.mode ?? 0) + clamp(o.dmg || 0, 0, 0.98) * 0.99,
    clamp(o.age ?? 0.4) * ((o.mode ?? 0) === 4 ? 1 : 0.7),
    o.mode === 4 ? rnd : calm(rnd),
    clamp(o.tr ?? 0.55),
  ];
  const wv = o.wave || 0,
    wn = (o.wn || 3) * TAU,
    ph = rnd * 40,
    fold = o.fold || 0,
    stiff = clamp(C.B.stiff + (C.B.var || 0));
  const wd = (m.wind = [0, C.B.phase, 0, stiff]),
    flatRow = !o.perVertex,
    ao0 = o.ao0 ?? 0.88;
  for (let j = 0; j <= n; j++) {
    const f = F[j],
      t = f.t ?? j / n,
      w = o.w(t),
      cup = typeof o.cup === 'function' ? o.cup(t) : o.cup || 0;
    wd[0] = clamp(o.sw ? o.sw(t, j) : s0 + (s1 - s0) * t * (0.7 + 0.3 * t));
    wd[2] = fl * t * 0.5;
    m.ao = clamp(ao0 + (1 - ao0) * t * 2.2, 0.85, 1);
    const v = t;
    if (j === n) {
      m.col = base(t, 0);
      m.v(f.p[0], f.p[1], f.p[2], 0, 1, 0, 0.5, v);
      break;
    }
    const kx = Math.min(0.45, 0.3 * cup * cup);
    const w1 = wv ? wv * Math.sin(t * wn + ph) * Math.min(1, t * 5) : 0,
      w2 = wv ? wv * Math.sin(t * wn + ph + 2.1) * Math.min(1, t * 5) : 0;
    if (flatRow) m.col = base(t, 0);
    for (let i = 0; i <= nu; i++) {
      const ci = nu - i,
        u = (ci / nu) * 2 - 1,
        au = u < 0 ? -u : u;
      if (!flatRow) m.col = base(t, u);
      const ww = w,
        sq = au * au;
      const y = cup * (fold ? sq + (au - sq) * fold : sq) + (u > 0 ? w1 : w2) * sq;
      const xs = u * (1 - kx * (0.5 + au * 0.5)) * ww,
        ys = y * w;
      const px = f.p[0] + f.S[0] * xs + f.N[0] * ys,
        py = f.p[1] + f.S[1] * xs + f.N[1] * ys,
        pz = f.p[2] + f.S[2] * xs + f.N[2] * ys;
      m.v(px, py, pz, 0, 1, 0, ci / nu, v);
    }
  }
  for (let j = 0; j < n; j++) {
    const a = v0 + j * (nu + 1),
      c = a + nu + 1;
    if (j === n - 1) {
      for (let i = 0; i < nu; i++) m.tri(a + i, a + i + 1, c);
    } else
      for (let i = 0; i < nu; i++) {
        if (i < nu / 2) {
          m.tri(a + i, a + i + 1, c + i + 1);
          m.tri(a + i, c + i + 1, c + i);
        } else {
          m.tri(a + i, a + i + 1, c + i);
          m.tri(a + i + 1, c + i + 1, c + i);
        }
      }
  }
  smoothRange(m, v0, i0, F[n >> 1].N);
  return [v0, i0];
}
var RING = {};
function pipe(C, m, pts, rf, seg = 3, o = {}) {
  const n = pts.length;
  if (n < 2) return;
  const b = m.n,
    ring =
      RING[seg] ||
      (RING[seg] = Array.from({ length: seg + 1 }, (_, k) => [
        Math.cos(((k % seg) / seg) * TAU),
        Math.sin(((k % seg) / seg) * TAU),
      ])),
    flat = o.flat || 1;
  let L = 0,
    N = null,
    T = UP;
  for (let i = 0; i < n; i++) {
    T = nrm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]), T);
    N = o.ups ? tang(o.ups[i], T) : N ? tang(N, T) : anyPerp(T);
    const Bv = cross(T, N);
    if (i) L += dist(pts[i], pts[i - 1]);
    const t = i / (n - 1),
      r = typeof rf === 'function' ? rf(t, i) : rf;
    if (o.fn) o.fn(t, i);
    for (let k = 0; k <= seg; k++) {
      const c = ring[k][0],
        s = ring[k][1];
      const dx = N[0] * c + Bv[0] * s,
        dy = N[1] * c + Bv[1] * s,
        dz = N[2] * c + Bv[2] * s,
        cc = c * r * flat,
        sv = s * r;
      m.v(
        pts[i][0] + N[0] * cc + Bv[0] * sv,
        pts[i][1] + N[1] * cc + Bv[1] * sv,
        pts[i][2] + N[2] * cc + Bv[2] * sv,
        dx,
        dy,
        dz,
        o.uv ? 0.62 : (k / seg) * TAU * r,
        o.uv ? t : L,
      );
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = b + i * (seg + 1) + k;
      m.quad(a, a + 1, a + seg + 2, a + seg + 1);
    }
}
function pad(C, site, ra, rx, thick, allow, o = {}) {
  const m = C.bark,
    R = C.R,
    A = C.axis ? tang(C.axis, site.n) : tang(C.A, site.n),
    X = cross(site.n, A);
  if (C.hr < 100 && !C.fork) rx = Math.min(rx, C.hr * (o.wrap || 1.7));
  const nr = allow > 150 ? 4 : allow > 70 ? 3 : 2,
    ns = clamp(Math.round(allow / (2 * nr - 1)), 7, 26);
  const sd = (R() * 1e3) | 0,
    irr = 0.45,
    f = C.bed || C.surf;
  const rings = [],
    sink = clamp(Math.min(C.hr, 0.4) * 0.12 + 0.01, 0.012, 0.05);
  const moss = clamp(0.75 + C.moist * 0.3),
    wet = 0.1 + C.moist * 0.12;
  const rim = [0.085, 0.078, 0.062],
    grn = [0.04, 0.056, 0.016],
    er = (sd % 97) / 97;
  const v0 = m.n,
    i0 = m.ni;
  wind(C, m, 0, 0);
  m.ao = 0.92;
  const lum = (a, b) => noise(a * 3.2 + 5, b * 3.2 + 5, sd);
  const hgt = (rho, a, b) =>
    thick * Math.pow(Math.max(0, 1 - rho * rho), C.fork ? 1.4 : 2.2) * (0.45 + 1.2 * lum(a * 1.3, b * 1.3));
  const setc = (rho, a, b) => {
    const k = clamp(
      moss * 1.25 * (1 - ss(0.45, 1, rho)) + (noise(a * 4 + 3, b * 4 + 9, sd) - 0.5) * 0.7 * ss(0.3, 0.8, rho),
    );
    m.col = cmul(mix3(rim, grn, k), mix(0.9 + 0.3 * R(), 1, rho));
    m.ex = [2, k, wet, er];
    m.ao = mix(0.88, 0.96, rho);
  };
  for (let s = 0; s < ns; s++) {
    const th = (s / ns) * TAU,
      ca = Math.cos(th),
      sa = Math.sin(th);
    const e = 1 + irr * (noise(ca * 1.4 + 4, sa * 1.4 + 4, sd) - 0.5) * 2 + (R() - 0.5) * irr * (C.fork ? 0.25 : 0.4);
    const da = ca * ra * e,
      dx = sa * rx * e;
    const L = Math.hypot(da, dx),
      dir = comb(A, da / L, X, dx / L);
    const steps = C.flat ? 1 : clamp(Math.round((Math.abs(dx) / C.hr) * 2) + (C.fork ? 1 : 0), 2, 4);
    const path = crawl(C, site.p, dir, L, steps, { f }),
      col = [];
    let last = path.length - 1;
    if (C.fork)
      for (let k = 2; k < last; k++) {
        const dy = path[k].p[1] - site.p[1];
        if (
          dy > thick * 1.3 ||
          dist(path[k].p, site.p) > Math.max(ra, rx) * 1.2 ||
          (dy < -thick * 1.8 && site.n[1] > 0.4)
        ) {
          last = k;
          break;
        }
      }
    for (let k = 1; k <= nr; k++) {
      const q = Math.pow(k / nr, C.fork ? 1 : 0.9) * last,
        i = Math.min(last, Math.floor(q)),
        j = Math.min(last, i + 1),
        u = q - i;
      col.push({ p: mix3(path[i].p, path[j].p, clamp(u)), n: nrm(mix3(path[i].n, path[j].n, clamp(u))) });
    }
    rings.push({ col, ca, sa });
  }
  setc(0, 0, 0);
  m.vp(madd(site.p, site.n, hgt(0, 0, 0)), site.n, 0, 0);
  const samples = [];
  for (let k = 1; k <= nr; k++)
    for (let s = 0; s < ns; s++) {
      const { col, ca, sa } = rings[s],
        rho = k / nr,
        a = ca * rho,
        b = sa * rho,
        c = col[k - 1];
      let hh = k === nr ? -sink : hgt(Math.pow(rho, 1.1) * 0.95, a, b);
      if (C.fork && k < nr) {
        const g = madd(c.p, c.n, thick);
        hh += clamp(thick - f(g[0], g[1], g[2]), 0, thick) * 1.5 * (1 - rho * rho);
      }
      setc(rho, a, b);
      const P = madd(c.p, c.n, hh);
      if (k < nr) samples.push({ p: P, n: c.n, rho });
      m.vp(P, c.n, a * ra, b * rx);
    }
  for (let s = 0; s < ns; s++) m.tri(v0, v0 + 1 + s, v0 + 1 + ((s + 1) % ns));
  for (let k = 1; k < nr; k++)
    for (let s = 0; s < ns; s++) {
      const a = v0 + 1 + (k - 1) * ns + s,
        b = v0 + 1 + (k - 1) * ns + ((s + 1) % ns);
      m.quad(a, a + ns, b + ns, b);
    }
  smoothRange(m, v0, i0, site.n);
  return { site, ra, rx, samples };
}
function tufts(C, P, allow, size) {
  const m = C.leaf,
    R = C.R,
    Sm = P.samples;
  if (!Sm.length || allow < 8) return;
  const big = clamp(Math.max(size, P.rx * 0.12), 8e-3, 0.05),
    cnt = Math.min(36, Math.floor(allow / 4));
  wind(C, m, 0, 0);
  m.ao = 0.92;
  m.ex = [3, 0.5, 0.43, 0.3];
  for (let i = 0; i < cnt; i++) {
    const s = Sm[(R() * Sm.length) | 0],
      out = tang(sub(s.p, P.site.p), s.n),
      side = cross(s.n, out);
    const o = madd(madd(s.p, side, R.range(-0.12, 0.12) * P.rx), s.n, -big * 0.25);
    const d = comb(out, 1, side, R.range(-0.7, 0.7), s.n, R.range(0.35, 0.9)),
      L = big * R.range(0.5, 0.95);
    m.col = cmul([0.04, 0.064, 0.016], R.range(0.8, 1.3));
    pinna(C, o, d, s.n, L, L * 0.38, 1, s.n, -0.4);
    pinna(C, o, comb(d, 1, side, 0.9), s.n, L * 0.8, L * 0.3, 1, s.n, -0.4);
  }
}
function roots(C, site, count, L, rad, allow, o = {}) {
  const R = C.R,
    m = C.bark;
  if (allow < 24 || count < 1) return;
  const wrap = C.hr < L * 1.2;
  if (wrap) L = Math.min(L, C.hr * 3.2 + 0.05);
  const n = clamp(Math.round(allow / count / 6), 4, 10),
    per = n * 6;
  count = Math.max(1, Math.min(count, Math.floor(allow / per)));
  const A = C.axis ? tang(C.axis, site.n) : tang(C.A, site.n),
    X = cross(site.n, A);
  const base = [0.062, 0.054, 0.042],
    ernd = R();
  wind(C, m, 0, 0);
  m.ao = 0.92;
  m.ex = [2, 0.2, 0.15, ernd];
  for (let i = 0; i < count; i++) {
    let dir;
    if (wrap) {
      const side = i % 2 ? 1 : -1,
        ang = i % 5 === 4 ? R.sign() * R.range(1, 1.4) : R.range(-0.8, 0.8);
      dir = comb(X, side * Math.cos(ang), A, Math.sin(ang));
    } else {
      const az = ((i + R()) / count) * TAU;
      dir = comb(A, Math.cos(az), X, Math.sin(az));
    }
    const st = madd(site.p, dir, (o.start || 0) * R.range(0.1, 0.6));
    const path = crawl(C, st, dir, L * R.range(0.5, 1.1), n, {
      f: C.bed,
      wander: 1,
      ph: R() * 9,
      pull: wrap && C.slope <= 0.6 ? null : [0, -1, 0],
    });
    if (path.length < 3) continue;
    const r0 = rad * R.range(0.7, 1.3),
      lift = (o.lift ?? 0) * 1.5,
      last = path.length - 1;
    const pts = path.map((c, k) =>
      madd(c.p, c.n, k === 0 || k === last ? -r0 : r0 * 0.3 + lift * (1 - ss(0, 0.5, k / last))),
    );
    m.col = cmul(base, R.range(0.75, 1.25));
    pipe(C, m, pts, (t) => r0 * (1 - 0.75 * t) + 3e-4, 3, { ups: path.map((c) => c.n), flat: 0.75 });
  }
}
function rodAngles(el, g, bend, hold, n) {
  const a = [el],
    st = (i) => (hold ? 0.15 + 0.85 * ss(hold * 0.3, hold + 0.25, (i + 0.5) / n) : 1),
    S = [];
  let tot = 0;
  for (let i = 0; i < n; i++) {
    S.push(st(i) * (0.8 + (0.4 * (i + 0.5)) / n));
    tot += S[i];
  }
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n,
      r0 = a[i] + (bend * S[i]) / tot,
      K = (((g * 3.2) / n) * (0.12 + 0.35 * (1 - t)) * st(i)) / (1 - 0.5 * t);
    let y = r0 - K * Math.cos(r0);
    for (let k = 0; k < 2; k++) y = r0 - K * Math.cos(0.5 * (a[i] + y));
    a.push(y);
  }
  return a;
}
var Layers = class {
  constructor(o, a, R, gap) {
    this.o = o;
    this.a = a;
    this.u = anyPerp(a);
    this.v = cross(a, this.u);
    this.k = 10 / R;
    this.gap = gap;
    this.H = new Float32Array(200).fill(-1e9);
  }
  floor(p) {
    const d = sub(p, this.o),
      u = dot(d, this.u),
      v = dot(d, this.v);
    this.h = dot(d, this.a);
    this.r = (Math.hypot(u, v) * this.k) | 0;
    this.i = (((Math.atan2(v, u) / TAU + 1) * 20) | 0) % 20;
    return this.r < 10 ? this.H[this.i * 10 + this.r] : -1e9;
  }
  add(F, hw) {
    for (let j = 2; j <= 12; j++) {
      const x = (j / 12) * (F.length - 1),
        i = Math.min(F.length - 2, x | 0);
      this.floor(mix3(F[i].p, F[i + 1].p, x - i));
      if (this.r < 10) {
        const w = hw * this.k > this.r * 0.2 ? 1 : 0;
        for (let d = -w; d <= w; d++) {
          const id = ((this.i + d + 20) % 20) * 10 + this.r;
          if (this.h > this.H[id]) this.H[id] = this.h;
        }
      }
    }
  }
};
function strap(C, o) {
  const nOut = o.n || 10,
    n = Math.min(nOut, 8),
    L = o.L,
    ds = L / n;
  let D0 = nrm(o.d);
  let H = [D0[0], 0, D0[2]];
  H = len(H) > 0.08 ? norm(H) : tang(o.fall, UP);
  const el0 = Math.asin(clamp(D0[1], -1, 1));
  const A = rodAngles(el0, o.gamma, o.bend, o.hold || 0, n);
  const clr = o.clr ?? L * 0.04,
    yaw = o.yaw || 0,
    cy = Math.cos(yaw / n),
    sy = Math.sin(yaw / n),
    give = Math.pow(0.75, ((nOut / n) * 10) / Math.max(nOut, 6));
  const pts = [o.p.slice()],
    con = [null];
  let cur = o.p.slice(),
    D = D0,
    Hd = H,
    defl = [0, 0, 0],
    hits = 0;
  const pref = o.pref || null;
  const look = o.look ?? 0,
    cf = o.clrF;
  let skip = 0,
    c0 = 0,
    still = true;
  for (let i = 1; i <= n; i++) {
    const t = (i - 0.5) / n,
      th = (A[i - 1] + A[i]) / 2;
    if (yaw) Hd = [Hd[0] * cy + Hd[2] * sy, 0, Hd[2] * cy - Hd[0] * sy];
    const ct = Math.cos(th);
    const W = [Hd[0] * ct, Math.sin(th), Hd[2] * ct];
    D = still ? W : nrm(add(W, defl));
    let q = madd(cur, D, ds);
    if (look && i < n && !(skip > ds * look)) {
      const la = madd(cur, D, ds * (1 + look)),
        e = C.clear(la[0], la[1], la[2]);
      if (e < clr) {
        let G = C.clear.g(la[0], la[1], la[2]);
        if (pref && dot(D, G) < -0.5) G = nrm(add(G, pref));
        D = nrm(madd(D, G, (1 - Math.max(0, e) / clr) * 0.25 * Math.min(1.6, 8 / n + 0.2)));
        q = madd(cur, D, ds);
      }
    }
    if (skip > 0) c0 -= ds;
    else c0 = C.clear(q[0], q[1], q[2]);
    let c = c0,
      hit = null;
    skip = c0 > clr * 1.5 + ds * 2 ? c0 - clr * 1.5 - ds : 0;
    const cl = cf ? cf(t) : clr;
    if (c < cl) {
      let G = C.clear.g(q[0], q[1], q[2]);
      let T = madd(D, G, -dot(D, G));
      if (pref) {
        const tl = len(T);
        if (tl < 0.55) {
          T = madd(T, pref, 0.6 * (1 - tl));
          T = madd(T, G, -dot(T, G));
        }
      }
      if (len(T) < 0.05) T = tang(pref || UP, G);
      T = nrm(T);
      const approach = dot(D, G);
      if (approach < 0) D = nrm(mix3(D, T, clamp(-c / (cl + 1e-9) + (cl - c) / ds + 0.3)));
      q = madd(cur, D, ds);
      c = C.clear(q[0], q[1], q[2]);
      for (let it = 0; it < 2 && c < cl - 1e-3; it++) {
        G = it ? C.clear.g(q[0], q[1], q[2]) : G;
        q = madd(cur, nrm(sub(madd(q, G, (cl - c) * 1.05), cur), G), ds);
        c = C.clear(q[0], q[1], q[2]);
      }
      D = nrm(sub(q, cur), T);
      hit = G;
      hits++;
      skip = 0;
      defl = sub(D, W);
      still = false;
      const hh = Math.hypot(D[0], D[2]);
      if (hh > 0.3 && ct > 0) Hd = tang(mix3(Hd, [D[0] / hh, 0, D[2] / hh], 0.6), UP);
    } else {
      if (!still) defl = scale(defl, give);
      if (o.layers && i > 1) {
        const Ly = o.layers,
          fl = Ly.floor(q),
          need = fl + Ly.gap - Ly.h;
        if (need > 0 && need < L * 0.25) {
          q = madd(cur, nrm(sub(madd(q, Ly.a, Math.min(need, ds * 0.4)), cur), D), ds);
          D = nrm(sub(q, cur), D);
          defl = scale(sub(D, W), 0.7);
          still = false;
        }
      }
    }
    cur = q;
    pts.push(q);
    con.push(hit);
  }
  if (hits)
    for (let pass = 0; pass < 2; pass++)
      for (let i = 2; i < n; i++) pts[i] = mix3(pts[i], mix3(pts[i - 1], pts[i + 1], 0.5), 0.5);
  const F0 = framesFor(pts, o.up || UP, o.roll || 0, o.twist || 0, hits ? con : null, o);
  const F = nOut > n ? subF(F0, 0, 1, nOut, true) : F0;
  F.hit = hits / n;
  F.pts = nOut > n ? F.map((f) => f.p) : pts;
  F.L = L;
  return F;
}
function framesFor(pts, up, roll = 0, twist = 0, con = null, o = {}) {
  const n = pts.length - 1,
    F = [];
  let N0 = null,
    adj = 0,
    grav = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      T = nrm(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]));
    let S = cross(N0 || up, T);
    if (len(S) < 1e-3) S = anyPerp(T);
    S = norm(S);
    let N = cross(T, S);
    N0 = N;
    let a = roll * ss(0, 0.4, t) + twist * t * (0.6 + 0.4 * t);
    if (o.face && i) {
      const fc = madd(o.face, T, -dot(o.face, T)),
        l = len(fc);
      if (l > 0.2) {
        const ca = Math.cos(a + grav),
          sa = Math.sin(a + grav),
          along = dot(N, fc) / l,
          side = -dot(S, fc) / l;
        const cs = along * ca + side * sa,
          sn = side * ca - along * sa,
          ang = Math.atan2(sn, cs);
        grav += clamp(((ang * (o.faceK ?? 1.2)) / n) * l, -2.2 / n, 2.2 / n);
      }
    } else if (i && o.L) {
      const Sc = Math.cos(a) * S[1] + Math.sin(a) * N[1];
      grav -= (Sc * 0.8) / n;
    }
    a += grav;
    if (con) {
      const G = con[i] || con[i + 1] || null;
      if (G) {
        const Nc = rotateAxis(N, T, a + adj),
          g2 = madd(G, T, -dot(G, T)),
          l = len(g2);
        if (l > 0.3) {
          const ang = Math.atan2(dot(cross(Nc, g2), T) / l, dot(Nc, g2) / l);
          if (Math.abs(ang) < 2.2) adj += clamp(ang * 0.6, -3 / n - 0.15, 3 / n + 0.15);
        }
      } else adj *= 0.85;
    }
    a += adj;
    if (a) {
      const c = Math.cos(a),
        s = Math.sin(a),
        S2 = [S[0] * c + N[0] * s, S[1] * c + N[1] * s, S[2] * c + N[2] * s];
      N = [N[0] * c - S[0] * s, N[1] * c - S[1] * s, N[2] * c - S[2] * s];
      S = S2;
    }
    F.push({ p: pts[i], T, S, N, t });
  }
  return F;
}
function subF(F, t0, t1, m, smooth = m > F.length - 1) {
  const n = F.length - 1,
    out = [];
  for (let j = 0; j <= m; j++) {
    const u = j / m,
      t = t0 + (t1 - t0) * u,
      f = clamp(t) * n,
      i = Math.min(n - 1, Math.floor(f)),
      k = f - i,
      a = F[i],
      b = F[i + 1];
    const T = norm(mix3(a.T, b.T, k));
    const S = tang(mix3(a.S, b.S, k), T);
    let p;
    if (smooth && k > 1e-3 && k < 0.999) {
      const l = dist(a.p, b.p),
        h10 = k * (1 - k) * (1 - k),
        h11 = -k * k * (1 - k),
        h01 = k * k * (3 - 2 * k);
      p = [0, 1, 2];
      for (let c = 0; c < 3; c++) p[c] = a.p[c] + (b.p[c] - a.p[c]) * h01 + (a.T[c] * h10 + b.T[c] * h11) * l;
    } else p = mix3(a.p, b.p, k);
    out.push({ p, T, S, N: cross(T, S), t: u });
  }
  return out;
}
function frameAt(F, t) {
  const n = F.length - 1,
    f = clamp(t) * n,
    i = Math.min(n - 1, Math.floor(f)),
    k = f - i,
    a = F[i],
    b = F[i + 1];
  const T = nrm(mix3(a.T, b.T, k)),
    S = tang(mix3(a.S, b.S, k), T);
  return { p: mix3(a.p, b.p, k), T, S, N: cross(T, S) };
}
function arc(p, d, up, L, n, bend) {
  let T = nrm(d),
    N = cross(T, tang(cross(up, T), T));
  const pts = [p];
  for (let i = 0; i < n; i++) {
    T = nrm(madd(T, N, bend / n));
    N = tang(N, T);
    pts.push((p = madd(p, T, L / n)));
  }
  return framesFor(pts, up);
}
var LV = [null, [0.55], [0.3, 0.7], [0.25, 0.55, 0.8], [0.15, 0.38, 0.6, 0.78, 0.92]];
var LC = [0, 3, 5, 14, 22];
var pinnaLvl = (allow) => {
  let l = 2;
  while (l < 4 && LC[l + 1] <= allow) l++;
  return l;
};
function pinna(C, p, d, up, L, W, lvl, bendV, amt, fold = 0.2, sw1 = -1) {
  const m = C.leaf,
    S = tang(cross(d, up), d),
    N = cross(S, d),
    bw = scale(bendV, amt * L),
    wd = m.wind,
    w0 = wd[0],
    ts = LV[lvl],
    v0 = m.n,
    grid = lvl > 2,
    st = grid ? 3 : 2;
  const P = (t) => madd(madd(p, d, L * t), bw, t * t),
    V = (q, o, h, n, u, t) =>
      m.v(q[0] + S[0] * o + n[0] * h, q[1] + S[1] * o + n[1] * h, q[2] + S[2] * o + n[2] * h, n[0], n[1], n[2], u, t);
  for (let r = 0; r <= ts.length; r++) {
    const t = r ? ts[r - 1] : 0,
      q = P(t),
      w = W * (r ? Math.sqrt(1 - (Math.max(0, t - 0.45) / 0.58) ** 2) : 0.85);
    if (sw1 >= 0) wd[0] = mix(w0, sw1, t);
    const n = norm(cross(S, madd(scale(d, L), bw, 2 * t)));
    V(q, -w, 0, n, 0, t);
    if (grid) V(q, 0, -fold * w, n, 0.5, t);
    V(q, w, 0, n, 1, t);
    if (r)
      for (let k = 0; k < st - 1; k++) {
        const a = m.n - 2 * st + k;
        m.quad(a, a + 1, a + st + 1, a + st);
      }
  }
  if (sw1 >= 0) wd[0] = sw1;
  const tip = V(P(1), 0, 0, N, 0.5, 1);
  wd[0] = w0;
  for (let k = 0; k < st - 1; k++) m.tri(tip - st + k, tip - st + k + 1, tip);
}
function freeRun(C, p, d, L) {
  let t = L * 0.15;
  for (let i = 0; i < 8 && t < L; i++) {
    const e = C.clear(p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t);
    if (e < 0) return t * 0.9;
    t += Math.max(e, L * 0.12);
  }
  return L;
}
function settle(C, kS = 0.7) {
  const s = (C.size = Math.min(C.h, (C.r / kS) * 1.1, C.carry(0.22, 6)) * mix(1, 0.92, C.stress)),
    cap = C.cap,
    c = { p: C.p, n: C.n };
  let a = rosetteAxis(C, C.n, C.fork ? 0.45 : 0.72, C.fork ? 0.7 : 0.5);
  if (!C.flat) {
    const o2 = madd(C.p, C.n, s * 0.12),
      side = cross(C.n, tang(a, C.n));
    let bs = freeRun(C, o2, a, s) + s * 0.1;
    const a0 = a;
    if (bs < s)
      for (const d of [comb(a0, 1, C.n, 0.6), comb(a0, 1, side, 0.5), comb(a0, 1, side, -0.5), comb(a0, 1, UP, 0.6)]) {
        const run = freeRun(C, o2, d, s) + d[1] * s * 0.2;
        if (run > bs) {
          bs = run;
          a = d;
        }
      }
  }
  const o = (C.o = madd(
    madd(C.p, C.n, s * 0.04),
    C.fork ? a : C.n,
    s * (C.flat ? 0 : C.fork ? 0.05 : 0.12 * (1 - clamp(C.n[1]))),
  ));
  C.rosette = a;
  C.gK = mix(1.15, 0.9, C.I) * (1 + 0.55 * C.stress);
  C.root = node(C, -1, 'stem', [madd(C.p, C.n, -0.02), o, madd(o, a, s * 0.1)], { r: [s * 0.08, s * 0.05] });
  const P = pad(C, c, s * 0.36, s * (C.fork ? 0.36 : 0.28), s * (C.fork ? 0.09 : 0.07), Math.min(cap * 0.08, 250));
  roots(C, c, 3 + Math.round(2 * C.wild), s * 0.48, clamp(s * 65e-4, 13e-4, 6e-3), Math.min(cap * 0.03, 110), {
    start: s * 0.12,
    lift: s * 0.02,
  });
  tufts(C, P, Math.min(cap * 0.035, 110), s * 0.035);
  C.bark.col = [0.042, 0.044, 0.024];
  C.bark.ex = [2, 0.5, 0.15, C.R()];
  C.bark.ao = 0.9;
  const b = madd(C.p, C.n, -Math.min(0.06, s * 0.1));
  pipe(
    C,
    C.bark,
    [b, mix3(b, o, 0.5), o, madd(o, a, s * 0.1)],
    (t) => s * [0.12, 0.11, 0.1, 0.05][Math.round(t * 3)],
    6,
  );
}
var dmgOf = (C, age) => (age > 0.6 && C.R() < 0.04 + C.stress * 0.32 ? 0.27 + C.stress * 0.15 : 0);
function rosette(C, V, shape, paint) {
  const { R, o, rosette: a, size: s } = C,
    dirF = basis(a),
    q = madd(o, a, s * 0.1),
    lay = new Layers(o, a, s * 0.95, s * 0.035);
  const want = V.n * mix(0.75, 1.1, C.age) * mix(1, 0.85, C.stress),
    nl = clamp(Math.round(Math.min(want, C.left() / 28)), 6, 24),
    az0 = R() * TAU,
    hd = R.sign();
  const room = Array.from({ length: 16 }, (_, k) =>
    C.flat ? 1 : freeRun(C, q, dirF((k / 16) * TAU, 0.5), s * 0.92) / (s * 0.92),
  );
  const at = (az) => room[(Math.round((az / TAU) * 16) + 160) % 16];
  for (let i = 0; i < nl; i++) {
    const age = 1 - i / (nl - 1),
      per = C.left() / (nl - i);
    let az = az0 + hd * i * GOLD + R.range(-0.08, 0.08),
      free = at(az);
    if (free < 0.8) {
      let bs = free;
      const z0 = az;
      for (const d of [0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) {
        const v = at(z0 + d) - Math.abs(d) * 0.25;
        if (v > bs) {
          bs = v;
          az = z0 + d;
        }
      }
      az += R.range(-0.1, 0.1);
      free = at(az);
    }
    const rad = dirF(az),
      k = mix(0.62, 1, ss(0.2, 0.9, free));
    const L =
      s *
      1.12 *
      k *
      mix(1.06, 0.97, C.I) *
      mix(0.7, 1.02, ss(0, 0.5, age)) *
      R.range(0.93, 1.06) *
      (1 + 0.08 * dot(rad, C.L) + (dot(rad, C.off) / C.r) * 0.2);
    const el = Math.min(
      1.5,
      mix(V.el[0], V.el[1] + mix(-0.1, 0.07, C.I), age ** 0.8) + (1 - free) * 0.55 + R.range(-0.05, 0.05),
    );
    const nu = per > 230 ? 6 : per > 100 ? 4 : 2,
      nv = clamp(Math.round(per / (2 * nu)), 3, 22),
      W = L * V.w * Math.sqrt(clamp(want / nl, 1, 1.6) / k) * mix(0.88, 1.04, age) * mix(1, 0.9, C.stress);
    const F = strap(C, {
      p: madd(madd(o, rad, s * mix(0.03, 0.09, age)), a, s * mix(0.07, 0, age)),
      d: dirF(az, el),
      up: scale(rad, -1),
      fall: rad,
      L,
      n: Math.max(nv, 6),
      gamma: V.g * C.gK * mix(0.6, 1.3, age),
      bend: -V.bend * mix(0.5, 1.2, age) * R.range(0.9, 1.1) * mix(0.6, 1, free),
      hold: V.hold,
      yaw: hd * R.range(-0.05, 0.15),
      twist: hd * R.range(-0.05, 0.35),
      roll: R.range(-0.12, 0.12),
      clr: W * 0.5 + 8e-3,
      clrF: (t) => (W * 0.5 + 8e-3) * ss(0, 0.4, t),
      pref: comb(C.n, 0.7, a, 0.6),
      look: 1.5,
      layers: lay,
      face: comb(C.L, 0.15, a, 0.85),
      faceK: 0.8,
    });
    lay.add(F, W);
    const wf = (t) => W * shape(t, age, W);
    node(C, C.root, 'leaf', F.pts, { up: F[F.length >> 1].N, w: wf });
    const rnd = organ(C),
      col = green(C, V.col, 0.25 + age * 0.5, 0.1),
      c0 = cmul(col, 0.72),
      c1 = cmul(col, 1.1, 1.07, 1, 0.96),
      paint1 = paint(age);
    blade(C, nv < 6 ? subF(F, 0, 1, nv) : F, {
      perVertex: nu >= 4,
      w: wf,
      nu,
      mode: V.mode || 0,
      dmg: dmgOf(C, age),
      age,
      rnd,
      tr: V.tr,
      s0: 0.02,
      s1: (0.2 + 0.3 * L) * C.swayK,
      fl: 0.28,
      col: (t, u) => paint1(t < 0.35 ? mix3(c0, col, t / 0.35) : mix3(col, c1, (t - 0.35) / 0.65), t, u, nu),
      cup: (t) => V.cup * mix(1.4, 0.45, ss(0, 0.6, t)),
      fold: nu >= 4 ? 0.4 : 0,
      wave: V.wave && nv > 8 ? V.wave : 0,
      wn: 3.5,
    });
  }
}

var VARS = [
  {
    col: [0.035, 0.074, 0.017],
    w: 0.09,
    n: 19,
    el: [1.35, 0.72],
    g: 0.35,
    bend: 1.15,
    hold: 0.2,
    cup: 0.6,
    tp: 0.4,
    tr: 0.42,
    fl: [
      [0.22, 0.07, 0.025],
      [0.25, 0.12, 0.03],
      [0.25, 0.17, 0.035],
    ],
  },
  {
    col: [0.032, 0.07, 0.022],
    w: 0.1,
    n: 17,
    el: [1.38, 0.78],
    g: 0.4,
    bend: 1.15,
    hold: 0.25,
    cup: 0.6,
    tp: 0.55,
    tr: 0.42,
    fl: [
      [0.24, 0.11, 0.03],
      [0.25, 0.17, 0.035],
      [0.2, 0.075, 0.03],
    ],
  },
  {
    col: [0.034, 0.068, 0.022],
    w: 0.115,
    n: 15,
    el: [1.38, 0.85],
    g: 0.4,
    bend: 1.35,
    hold: 0.3,
    cup: 0.55,
    tp: 0.68,
    tr: 0.42,
    fl: [
      [0.16, 0.045, 0.04],
      [0.14, 0.045, 0.055],
    ],
  },
];
var GOLDEN = [0.3, 0.23, 0.07];
function bromeliad(C) {
  const R = C.R,
    kind = [0, 1, 2, 0, 1][(C.seed + 499999999) % 5],
    V = VARS[kind],
    fl = cmul(R.pick(V.fl), R.range(0.93, 1.05)),
    tips = kind === 2 && R() < 0.5;
  settle(C);
  const bloom = C.age > 0.2 && (R() < clamp(0.45 + C.I * 0.35 + C.age * 0.3 - C.stress * 0.4, 0.1, 0.95) || C.hero);
  if (bloom)
    kind === 2
      ? C.B.anchor('bloom', madd(C.o, C.rosette, C.size * 0.15), C.rosette, C.size * 0.08, 0.03)
      : inflorescence(C, V, fl, kind, Math.min(C.left() * 0.18, 800));
  C.B.bind(C.root);
  rosette(
    C,
    V,
    (t, age, W) => {
      const e = clamp((t - V.tp) / (1 - V.tp));
      return (
        mix(clamp((C.size * mix(0.035, 0.095, age)) / W, 0.8, 1.4), 1, ss(0, 0.25, t)) *
        mix(0.75, 1, ss(0, 0.06, t)) *
        (t < V.tp ? 1 - (0.12 * t) / V.tp : 0.88 * (1 - e ** (V.tp > 0.6 ? 2 : 1.3)) ** 0.85)
      );
    },
    (age) => {
      const b = bloom && kind === 2 ? 0.45 * (1 - ss(0, 0.8, age)) : 0;
      return (c, t, u, nu) => {
        if (nu > 2 && !u) c = cmul(c, 1.1);
        if (tips) c = mix3(c, fl, ss(0.8, 0.97, t) * 0.6);
        return b > 0.02 ? mix3(c, fl, 0.8 * (1 - ss(b * 0.5, b + 0.15, t))) : c;
      };
    },
  );
}
function inflorescence(C, V, fl, sword, allow) {
  const { R, B, o, rosette: a, size: s, leaf: lm } = C,
    t0 = B.tris,
    left = () => allow - (B.tris - t0),
    lean = comb(C.L, 1, basis(a)(R() * 6), 0.4);
  const F = strap(C, {
    p: madd(o, a, -s * 0.02),
    d: comb(a, 1, UP, 0.5, lean, 0.1),
    up: anyPerp(a),
    fall: tang(lean, UP),
    L: s * (sword ? 0.95 : 0.85) * mix(1, 0.85, C.stress),
    n: 10,
    gamma: 0.35,
    bend: -0.08,
    clr: s * 0.08,
    pref: C.n,
    look: 2,
  });
  node(C, C.root, 'bloom', F.pts, { r: [s * 0.02, s * 0.05], mass: 0.03 });
  const swAt = (t) => 0.02 + 0.3 * C.swayK * t,
    h0 = sword ? 0.5 : 0.66;
  organ(C);
  lm.ex = [3, 0.4, R(), 0.35];
  lm.ao = 0.95;
  pipe(
    C,
    lm,
    subF(F, 0, 0.96, 6).map((f) => f.p),
    (t) => s * mix(0.026, 0.016, t),
    4,
    {
      uv: 1,
      fn: (t) => {
        lm.col = mix3(V.col, cmul(fl, 0.75), ss(0.1, 0.6, t));
        wind(C, lm, swAt(t));
      },
    },
  );
  const nb = clamp(Math.round(left() / 14), 8, sword ? 20 : 15),
    nu = left() / nb > 90 ? 4 : 2,
    n = clamp(Math.round(left() / nb / (2 * nu) - 1), 2, 7);
  const bract = (t, az, L, w, el, nn, cols, c0, c1, bend, cup) => {
    const f = frameAt(F, t),
      rad = rotateAxis(f.S, f.T, az),
      si = Math.sin(el),
      co = Math.cos(el);
    blade(C, arc(f.p, add(scale(f.T, si), scale(rad, co)), add(scale(f.T, co), scale(rad, -si)), L * s, nn, bend), {
      w: (u) => w * s * Math.sin(Math.PI * (0.12 + 0.88 * u)) ** 0.8 * (1 - 0.3 * u) + 1e-4,
      nu: cols,
      mode: 4,
      rnd: R(),
      age: 0.3,
      tr: 0.5,
      s0: swAt(t),
      s1: swAt(t) + 0.03,
      fl: 0.2,
      col: (u) => mix3(c0, c1, u),
      cup,
    });
  };
  if (allow > 250)
    for (let i = 0; i < 3; i++)
      bract(mix(0.25, h0, i / 3), i * GOLD, 0.14, 0.03, 1.35, 3, 2, mix3(V.col, fl, 0.3), mix3(V.col, fl, 0.7), 0, 1);
  const az0 = R() * 6;
  for (let i = 0; i < nb; i++) {
    const u = i / (nb - 1),
      c = cmul(fl, R.range(0.88, 1.06));
    organ(C);
    if (sword)
      bract(
        mix(h0 - 0.05, 0.86, u),
        az0 + (i % 2) * Math.PI,
        mix(0.17, 0.1, u),
        0.05,
        0.95,
        n,
        nu,
        c,
        mix3(c, GOLDEN, 0.5),
        0.35,
        0.9,
      );
    else
      bract(
        mix(h0, 1, u * 0.9),
        i * GOLD,
        mix(0.26, 0.1, u) * R.range(0.92, 1.06),
        0.04,
        mix(0.5, 1.35, u),
        n,
        nu,
        cmul(c, 0.8),
        i > nb - 4 ? mix3(c, GOLDEN, 0.35) : c,
        -0.5,
        0.8,
      );
  }
  if (!sword && left() > 30)
    for (let i = 0; i < 5; i++) bract(mix(0.88, 0.98, i / 5), i * GOLD, 0.12, 0.013, 1.1, 2, 2, GOLDEN, GOLDEN, 0, 0.6);
  const tip = frameAt(F, mix(h0, 1, 0.6));
  B.anchor('bloom', tip.p, nrm(add(tip.T, UP)), s * 0.12, swAt(0.85));
}

var FORMS = [
  { col: [0.036, 0.07, 0.03], w: 0.056, g: 1, lob: 0.6 },
  { col: [0.033, 0.068, 0.023], w: 0.064, g: 0.7, lob: 0.35 },
  { col: [0.038, 0.072, 0.034], w: 0.052, g: 1.3, lob: 0.9 },
];
function staghorn(C) {
  const R = C.R,
    V = FORMS[(((C.seed - 1) % 3) + 3) % 3];
  const s = Math.min(C.h, (C.r / 0.6) * 1.1, C.carry(0.3, 8)) * mix(1, 0.92, C.stress);
  C.root = node(C, -1, 'stem', [madd(C.p, C.n, -0.02), C.p, madd(C.p, C.n, s * 0.08)], { r: [s * 0.1, s * 0.08] });
  let site = { p: C.p, n: C.n };
  if (!C.flat && !C.fork && C.n[1] > 0.55 && C.hr < 100)
    site = alongSide(C, (dot(C.L, C.X) < 0 ? -1 : 1) * C.hr * clamp(1.15 - Math.acos(clamp(C.n[1], -1, 1)), 0, 1.1));
  const Rs = s * 0.22 * mix(0.9, 1.05, C.age),
    cap = C.cap;
  const P = pad(C, site, Rs * 1.4, Rs * 1.35, Rs * 0.16, Math.min(cap * 0.05, 260), { wrap: 2.2 });
  roots(C, site, 4, Rs * 2, clamp(s * 4e-3, 15e-4, 6e-3), Math.min(cap * 0.015, 90), { start: Rs });
  tufts(C, P, Math.min(cap * 0.02, 90), s * 0.03);
  const N = site.n,
    U = tang(N[1] > 0.9 || N[1] < -0.9 ? C.A : UP, N),
    Sv = cross(N, U);
  const face = C.flat ? U : nrm([N[0], 0, N[2]], [1, 0, 0]);
  const H = Rs * 0.45;
  const m = { ...site, s, Rs, U, Sv, face, V, lm: C.leaf };
  m.g = madd(madd(m.p, N, H * 0.95), U, -Rs * 0.4);
  m.flare = Math.abs(dot(U, C.axis || U)) > 0.5 || C.hr > Rs * 1.5 ? 1 : 0.3;
  shield(C, m, C.left() * 0.3);
  antlers(C, m);
}
function skin(C, m) {
  const { p, n: N, U, Sv } = m;
  if (!C.axis || C.hr > 20) return (x, y, hh) => madd(madd(madd(p, Sv, x), U, y), N, hh);
  const A = tang(C.axis, N),
    X = cross(N, A),
    r = C.hr,
    c = madd(p, N, -r),
    k = Math.min(1, (r * 2.2) / (m.Rs * 1.3));
  return (x, y, hh) => {
    const d = add(scale(Sv, x), scale(U, y)),
      a = (dot(d, X) * k) / r,
      n = add(scale(N, Math.cos(a)), scale(X, Math.sin(a)));
    return madd(madd(c, A, dot(d, A)), n, r + hh);
  };
}
var domeAt = (m, d) => {
  const q = 1 - (d / (m.Rs * 1.15)) ** 2;
  return q > 0 ? m.Rs * 0.45 * q * q * 1.1 : 0;
};
function shield(C, m, allow) {
  const R = C.R,
    { lm, Rs, V } = m,
    at = skin(C, m);
  m.nd = node(C, C.root, 'stem', [madd(m.p, m.n, -0.02), madd(m.p, m.n, Rs * 0.2), m.g], { r: [Rs * 0.5, Rs * 0.3] });
  const np = clamp(Math.round(allow / 260), 3, 5),
    per = allow / np,
    nu = clamp(Math.round(Math.sqrt(per * 1.6)), 10, 28),
    nv = clamp(Math.round(per / (2 * nu)), 3, 8);
  const gcol = green(C, cmul(V.col, 1.08, 1.12, 1, 0.95), 0.3, 0.05),
    bark = [0.075, 0.06, 0.038],
    olive = mix3(gcol, bark, 0.55),
    sg0 = R.sign();
  for (let l = 0; l < np; l++) {
    const y01 = l / (np - 1),
      old = np - 1 - l,
      rnd = calm(organ(C)),
      ph = R() * 6;
    const tilt = sg0 * (l % 2 ? 1 : -1) * (old ? R.range(0.3, 0.7) : R.range(0.05, 0.25)),
      sc = Rs * mix(1.2, 0.95, y01) * R.range(0.93, 1.07);
    const ox = Math.sin(tilt) * Rs * 0.12,
      oy = -Rs * (0.3 + 0.04 * old),
      span = Math.PI;
    const lobes = clamp(Math.round(mix(6, 10, V.lob)), 3, Math.max(3, nu >> 2)),
      ribs = Math.max(3, Math.floor(nu / 4));
    const base = old === 0 ? gcol : old === 1 ? mix3(gcol, olive, 0.55) : cmul(bark, 0.9 + R() * 0.25);
    lm.ex = [3 + (old > 1 ? 0.98 * 0.99 : 0), old ? 0.6 : 0.25, rnd, 0.4];
    wind(C, lm, 0);
    const wd = lm.wind,
      v0 = lm.n,
      i0 = lm.ni;
    for (let j = 0; j <= nv; j++) {
      const t = 0.04 + (0.96 * j) / nv;
      for (let i = 0; i <= nu; i++) {
        const u = (i / nu) * 2 - 1,
          th = tilt + u * span,
          top = ss(-0.1, 0.9, Math.cos(th - tilt * 0.5));
        const rib = Math.sin(u * ribs * Math.PI + ph),
          lb = Math.sin(u * lobes * Math.PI + ph * 2);
        const len2 =
          sc * (0.72 + 0.55 * top) * (1 + (0.05 + 0.1 * V.lob) * lb * top) * (1 + 0.08 * Math.sin(th * 2 + ph));
        const x = ox + Math.sin(th) * len2 * t * 1.05,
          y = oy + Math.cos(th) * len2 * t,
          d = Math.hypot(x, y);
        const lip = Math.max(0, t - 0.45) / 0.55;
        const hh =
          domeAt(m, d) +
          8e-3 +
          Rs * (0.03 + 0.07 * l) * (1 - 0.3 * t) +
          Rs * m.flare * lip * lip * (0.05 + (0.3 + 0.35 * V.lob) * top) * (1 + 0.3 * lb) +
          Rs * 0.05 * rib * ss(0.2, 0.7, t) +
          Rs * 0.04 * Math.sin(t * 6 + ph + u * TAU);
        wd[0] = 0.03 * t * top * C.swayK;
        lm.ao = mix(0.86, 1, t);
        let c = cmul(base, (0.75 + 0.35 * t) * (1 + 0.14 * rib * t));
        if (old < 2)
          c = mix3(c, olive, clamp((0.55 - t) * 1.6 + C.stress * 0.4 + 0.16 * Math.sin(u * 9.42 + ph), 0, 0.9));
        lm.col = c;
        const q = at(x, y, hh);
        lm.v(q[0], q[1], q[2], 0, 1, 0, 0.5 + u * 0.45, t);
      }
    }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = v0 + j * (nu + 1) + i;
        lm.quad(a, a + nu + 1, a + nu + 2, a + 1);
      }
    smoothRange(lm, v0, i0, m.n);
  }
}
function antlers(C, m) {
  const R = C.R,
    { lm, s, V, face, n: N } = m,
    Hs = nrm(cross(UP, face));
  const nf = clamp(Math.round(mix(5, 6.5, C.age) - C.stress + R()), 5, 8),
    flip = R.sign();
  const gK = V.g * mix(1.2, 0.85, C.I) * (1 + 0.6 * C.stress),
    tint = R.range(0.95, 1.05);
  for (let i = 0; i < nf; i++) {
    const per = C.left() / (nf - i),
      k = (i + R()) / nf,
      sd = (i % 2 ? -1 : 1) * flip;
    const age = 1 - k,
      az = sd * (i % 4 < 2 ? mix(0.35, 1.15, k) : mix(1, 0.55, k)) + R.range(-0.15, 0.15),
      el = mix(-0.7, 0.6, k) + R.range(-0.15, 0.15);
    let L = s * mix(0.72, 0.58, k) * R.range(0.85, 1.12);
    const hz = comb(face, Math.cos(az), Hs, Math.sin(az)),
      p = madd(madd(madd(m.g, N, -m.Rs * 0.12), hz, m.Rs * 0.12), m.U, m.Rs * (k - 0.4) * 0.25);
    let d = comb(hz, Math.cos(el), UP, Math.sin(el));
    const o = madd(p, N, m.Rs * 0.15),
      run = freeRun(C, o, d, L * 0.7);
    if (run < L * 0.7) {
      d = comb(d, 1, N, 0.8);
      L *= clamp(run / (L * 0.7) + 0.3, 0.7, 1);
    }
    const W = L * V.w * 1.05,
      rnd = calm(organ(C)),
      hue = R.range(-1, 1);
    const col = green(
      C,
      [V.col[0] * (1 + 0.12 * hue) * tint, V.col[1] * tint, V.col[2] * (1 - 0.2 * hue)],
      0.25 + age * 0.5,
      0.1,
    );
    const dmg = age > 0.7 && R() < 0.04 + C.stress * 0.3 ? 0.28 : 0,
      fert = age > 0.75 && R() < 0.3;
    const depth = per < 150 ? 1 : 2,
      segs = [],
      g = gK * mix(1.5, 1, k);
    const grow = (p2, T0, T1, Nf, len2, lev, w0, w1, t0) => {
      const n = 8,
        F = [{ p: p2, T: T0, N: Nf }],
        tw = R.range(-1, 1) * 0.75,
        curl = R.range(-1, 1) * 0.5,
        back = lev === depth ? R.range(-1, 0.8) : 0.2;
      let q = p2,
        T = T0;
      for (let j = 1; j <= n; j++) {
        const t = j / n,
          ds = len2 / n,
          tt = t0 + (t * len2) / L;
        if (t < 0.5) T = nrm(mix3(T, T1, 0.45));
        T = nrm(
          madd(
            madd(madd(T, UP, ((-g * (0.15 + tt) * ds) / L) * 1.8), cross(Nf, T), curl / n),
            Nf,
            (back * t) / n + (T[1] < -0.9 && lev === depth ? 0.05 : 0),
          ),
        );
        q = madd(q, T, ds);
        const e = 0.02 * s + W - C.clear(q[0], q[1], q[2]);
        if (e > 0 && tt > 0.1) {
          T = nrm(madd(T, C.clear.g(q[0], q[1], q[2]), clamp(e / ds, 0, 0.6)));
          q = madd(F[j - 1].p, T, ds);
        }
        Nf = rotateAxis(tang(madd(Nf, face, 0.6 / n), T), T, tw / n);
        F.push({ p: q, T, N: Nf });
      }
      const last = lev === depth,
        sg = { F, lev, last, w0, w1, t0, dt: len2 / L, ph: R() * 6, cup: R.range(-0.4, 0.45) };
      segs.push(sg);
      if (!last) {
        const S = cross(Nf, T),
          open = R.range(0.45, 0.65),
          dm = R.sign();
        sg.kids = [1, -1].map((b) => {
          const isD = b === dm,
            T2 = nrm(madd(madd(T, S, b * open * (isD ? 0.9 : 1.3)), Nf, b * R.range(0.05, 0.3)));
          return grow(
            madd(q, S, b * w1 * 0.5),
            T,
            T2,
            Nf,
            L * (depth === 1 ? 0.5 : lev ? 0.34 : 0.27) * (isD ? 1.12 : 0.88) * R.range(0.88, 1.12),
            lev + 1,
            w1 * 0.5,
            Math.max(W, w1 * 0.72),
            t0 + len2 / L,
          );
        });
      }
      return sg;
    };
    const wE = W * (depth === 1 ? 1.8 : 2.2);
    const root = grow(
      p,
      d,
      d,
      tang(comb(face, 1, UP, 0.45, Hs, R.range(-0.3, 0.3)), d),
      L * (depth === 1 ? 0.5 : 0.42),
      0,
      W * 0.4,
      wE,
      0,
    );
    const path = [root.F[0].p, root.F[4].p, root.F[8].p];
    for (let q = root; q.kids;) {
      q = q.kids[i & 1];
      path.push(q.F[4].p, q.F[8].p);
    }
    node(C, m.nd, 'frond', path, { up: root.F[5].N, w: (t) => wE * mix(0.4, 2.2, t), fill: 0.5 });
    lm.ex = [dmg * 0.99, age * 0.7, rnd, 0.55];
    const wd = (lm.wind = [0, C.B.phase, 0, clamp(C.B.stiff + C.B.var)]),
      v0 = lm.n,
      i0 = lm.ni;
    const each = per / segs.length,
      thick = each >= 140,
      nu = each > 60 ? 4 : 2,
      nb = thick ? nu + 3 : 0,
      row = nu + 1 + nb;
    const seams = [];
    const emit = (sg, prev) => {
      const { F, lev, last, w0, w1, ph, cup } = sg,
        nv = clamp(Math.floor((each * (lev ? 1 : 1.4)) / (2 * (thick ? row - 2 : nu))), 3, lev ? 9 : 10),
        b0 = lm.n;
      let pts;
      for (let j = 0; j <= nv; j++) {
        const t = j / nv,
          f = t * 8,
          a = Math.min(7, f | 0),
          u5 = f - a,
          A = F[a],
          B = F[a + 1],
          T = nrm(mix3(A.T, B.T, u5)),
          Nn = tang(mix3(A.N, B.N, u5), T),
          S = cross(Nn, T),
          c0 = mix3(A.p, B.p, u5);
        const tt = clamp(sg.t0 + sg.dt * t);
        const w = last
          ? w0 *
            (1 + 0.12 * Math.sin(Math.PI * t) - 0.25 * t) *
            Math.sqrt(Math.max(1e-3, 1 - clamp((t - 0.72) / 0.285) ** 2)) ** 0.8
          : lev
            ? mix(w0, w1, t)
            : mix(w0, w1, t * t * 0.6 + t * 0.4);
        const cpv = lev ? mix(lev === 1 ? 0.12 : 0.05, cup, t) : mix(0.35, 0.12, t),
          tk = Math.min(w * 0.5, W * mix(0.32, 0.16, tt));
        wd[0] = clamp((0.02 + 0.3 * tt) * C.swayK);
        wd[2] = 0.15 * tt;
        lm.ao = mix(0.87, 1, clamp(tt * 3));
        let c = cmul(col, mix(0.7, 1.12, tt), 1 + 0.06 * tt);
        if (fert && last) c = mix3(c, [0.085, 0.06, 0.032], ss(0.7, 1, t) * 0.45);
        if (last && j === nv) {
          lm.col = c;
          lm.v(c0[0], c0[1], c0[2], 0, 1, 0, 0.5, tt);
          if (thick) lm.v(c0[0], c0[1], c0[2], 0, 1, 0, 0.5, tt);
          break;
        }
        pts = [];
        for (let e = 0; e <= nu; e++) {
          const u = 1 - (e / nu) * 2,
            wav =
              Math.sin(tt * 14 + ph + (u > 0 ? 0 : 2)) * 0.14 * Math.abs(u) * Math.sin(t * Math.PI * (last ? 0.8 : 1)),
            al = last ? 0 : -w1 * 0.45 * ss(0.6, 1, t) * (1 - u * u);
          pts.push(
            j === 0 && prev ? prev[e] : madd(madd(madd(c0, S, u * w), Nn, (cpv * (u * u - 0.3) + wav) * w), T, al),
          );
          const q = pts[e];
          lm.col = Math.abs(u) > 0.9 ? cmul(c, 0.9, 1.08) : cmul(c, 1.06);
          lm.v(q[0], q[1], q[2], 0, 1, 0, 1 - e / nu, tt);
        }
        if (thick) {
          const ctr = pts[nu / 2];
          lm.col = cmul(c, 0.85);
          for (let e = 0; e < nb; e++) {
            const k2 = clamp(e - 1, 0, nu),
              q0 = pts[nu - k2],
              q = e === 0 || e === nb - 1 ? q0 : madd(mix3(q0, ctr, 0.08), Nn, -tk * (k2 === nu / 2 ? 1.5 : 1));
            lm.v(q[0], q[1], q[2], 0, 1, 0, e / (nb - 1), tt);
          }
        }
      }
      for (let j = 0; j < nv; j++) {
        const a = b0 + j * row,
          b = a + row,
          end = last && j === nv - 1;
        const strip = (o2, cnt, tip) => {
          for (let e = 0; e < cnt; e++) {
            if (end) lm.tri(a + o2 + e, a + o2 + e + 1, b + tip);
            else lm.quad(a + o2 + e, a + o2 + e + 1, b + o2 + e + 1, b + o2 + e);
          }
        };
        strip(0, nu, 0);
        if (thick) strip(nu + 1, nb - 1, 1);
      }
      if (last) return;
      for (let kk = 0; kk < 2; kk++) {
        const r = [];
        for (let e = 0; e <= nu; e++) {
          const f = (kk * nu + e) / 2,
            A = Math.min(nu - 1, f | 0);
          r.push(mix3(pts[A], pts[A + 1], f - A));
          seams.push(b0 + nv * row + Math.round(f), lm.n + e);
        }
        emit(sg.kids[kk], r);
      }
    };
    emit(root, null);
    smoothRange(lm, v0, i0, root.F[4].N);
    const D = lm.d;
    for (let w = 0; w < seams.length; w += 2) {
      const A = seams[w] * 20 + 3,
        B = seams[w + 1] * 20 + 3,
        n = nrm([D[A] + D[B], D[A + 1] + D[B + 1], D[A + 2] + D[B + 2]]);
      D.set(n, A);
      D.set(n, B);
    }
  }
}

var NEST = {
  col: [0.04, 0.078, 0.019],
  w: 0.115,
  n: 16,
  el: [1.35, 0.95],
  g: 0.45,
  bend: 1,
  hold: 0.2,
  cup: 0.45,
  tr: 0.5,
  mode: 2,
  wave: 0.1,
};
var ASP = prof(1.2, 0.7);
var env1 = (u) => (0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, u * 1.6 + 0.15) * 0.6)) * (1 - u * u * 0.85) * 1.08;
function airfern(C) {
  settle(C, 1.1);
  if ((C.seed - 1) & 1)
    return rosette(
      C,
      NEST,
      (t) => Math.max(0.3 * (1 - t), ASP(t)),
      () => (c, t, u, nu) => (nu > 2 && !u ? mix3([0.035, 0.03, 0.02], c, 0.5 + 0.4 * ss(0.2, 0.7, t)) : c),
    );
  const { R, o, n: N, rosette: a, size: s, leaf: lm } = C,
    f = basis(a),
    face = comb(UP, 0.8, C.L, 0.2, N, C.mounted ? 0.35 : 0),
    out = comb(N, 1, UP, 0.3);
  const want = mix(7, 10, C.age) * mix(1, 0.85, C.stress),
    nf = clamp(Math.round(Math.min(want, C.left() / 130)), 5, 11),
    az0 = R() * 6;
  const mat = (c, mode, dmg, age, sw) => {
    lm.col = c;
    lm.ao = 0.97;
    lm.ex = [mode + dmg * 0.99, age * 0.7, calm(R()), 0.45];
    wind(C, lm, sw, 0.2);
  };
  for (let j = 0; j < nf; j++) {
    const end = C.B.tris + C.left() / (nf - j),
      age = clamp(1 - (j / (nf - 1)) * 0.9 + R.range(-0.1, 0.1)),
      az = az0 + j * GOLD,
      rad = f(az);
    let d = f(az, mix(1.35, 0.95, age) + mix(-0.1, 0.08, C.I)),
      L = s * 1.15 * mix(0.8, 1.05, ss(0, 0.7, age)) * R.range(0.92, 1.06) * mix(1.05, 0.97, C.I);
    if (C.mounted) {
      if (dot(d, N) < 0.3) d = comb(tang(d, N), 0.95, N, 0.3);
      const q = madd(o, N, 0.05),
        probe = (e) => freeRun(C, q, comb(e, 1, rad, 0.5), L);
      let run = probe(d);
      const d1 = d;
      if (run < L) {
        for (const c of [comb(d1, 1, N, 0.7), comb(d1, 1, UP, 0.7), comb(d1, 0.6, out, 1)]) {
          const v = probe(c) - L * 0.1;
          if (v > run) {
            run = v;
            d = c;
          }
        }
        L *= clamp(run / L + 0.2, 0.65, 1);
      }
    }
    const F = strap(C, {
      hold: 0.2,
      p: madd(o, rad, s * 0.05 * (0.4 + age)),
      d,
      up: comb(rad, -0.7, face, 0.5),
      fall: rad,
      L,
      n: 8,
      gamma: 0.6 * mix(0.6, 1.4, age) * C.gK * R.range(0.9, 1.15),
      bend: -mix(0.6, 1.15, age),
      yaw: R.range(-0.2, 0.2),
      twist: R.range(-0.3, 0.3),
      clr: L * 0.05,
      clrF: (t) => L * 0.05 * ss(0, 0.3, t) + 4e-3,
      pref: comb(N, 1, a, 0.4, cross(N, rad), 0.3),
      look: 2,
      face,
      faceK: 1.4,
    });
    const W = L * 0.25,
      sw = (t) => (0.02 + 0.35 * t * clamp(L / 0.6, 0.3, 1.2)) * C.swayK,
      st = R.range(0.1, 0.14);
    node(C, C.root, 'frond', F.pts, { up: F[4].N, w: (t) => W * env1(clamp((t - st) / (1 - st))), fill: 0.65 });
    organ(C);
    const col = green(C, [0.033, 0.07, 0.034], 0.25 + age * 0.5, 0.1);
    mat(cmul(mix3(col, [0.07, 0.06, 0.035], 0.4), 0.9), 3, 0, age, 0);
    pipe(
      C,
      lm,
      subF(F, 0, 0.95, 6).map((e) => e.p),
      (t) => clamp(L * 9e-3, 15e-4, 8e-3) * (1 - 0.8 * t),
      3,
      { uv: 1, fn: (t) => wind(C, lm, sw(t)) },
    );
    const rem = end - C.B.tris,
      np = clamp(Math.floor(rem / 30), 5, 9),
      lvl = pinnaLvl(rem / (np * 2 + 2)),
      dmg = dmgOf(C, age),
      sp2 = (L * (0.95 - st)) / np;
    blade(C, subF(F, st, 1, 8), {
      w: (t) => sp2 * 0.4 * (1 - 0.5 * t),
      nu: 1,
      mode: 3,
      col: () => col,
      rnd: R(),
      tr: 0.42,
      sw: (t) => sw(mix(st, 1, t)),
    });
    const far = C.touch(...F[6].p) > W + L * 0.3;
    for (let k = 0; k <= np * 2; k++) {
      const tip = k === np * 2,
        u = tip ? 1 : clamp((k >> 1) / np + ((k & 1) * 0.4) / np, 0, 0.97),
        t = tip ? 0.88 : mix(st, 0.92, u),
        e = frameAt(F, t);
      const ang = tip ? 0 : mix(1.25, 0.8, u) + R.range(-0.05, 0.05),
        dd = comb(e.T, Math.cos(ang), comb(e.S, k & 1 ? 1 : -1, e.N, mix(0.3, 0.12, age)), Math.sin(ang));
      const pl = tip ? L * 0.18 : Math.max(L * 0.07, W * env1(u) * R.range(0.95, 1.05)),
        cl = far ? 0 : Math.min(0, C.touch(...madd(e.p, dd, pl)));
      mat(cmul(col, 0.94 + 0.08 * R() + 0.1 * u), lvl > 2 ? 1 : 0, dmg, age, sw(t));
      pinna(
        C,
        e.p,
        dd,
        madd(e.N, e.T, 0.2),
        pl * clamp(1 + (cl / pl) * 1.2, 0.4, 1),
        tip ? sp2 * 0.42 : Math.min(pl * 0.2, sp2 * 0.44) * (lvl < 3 ? 1.1 : 1) * (0.8 + 0.25 * env1(u)),
        lvl,
        [e.T[0], e.T[1] - 0.5, e.T[2]],
        0.14,
        0.15,
        sw(t) + 0.05 * C.swayK,
      );
    }
  }
}

import { SPECIES as SPECIES2, crownR as crownR2 } from './plants-cat.js';

import { makeRng as makeRng2, noise3 } from './plants-flora.js';
import { SPECIES, costOf as costOf2, crownR } from './plants-cat.js';
var NV = { bromeliad: 5, staghorn: 3, airfern: 3 };
var pickSeed = (sp2, k, R) => 1 + (k % NV[sp2]) + NV[sp2] * Math.floor(R() * 5e4);
var SIZE = { bromeliad: [0.8, 1.1], staghorn: [1.35, 1.75], airfern: [0.85, 1.1] };
var CARRY = { bromeliad: [0.22, 6], staghorn: [0.3, 8], airfern: [0.22, 6] };
var load = (sp2, r) => CARRY[sp2][0] + CARRY[sp2][1] * r;
function colonize(env, rng, hosts, opts = {}) {
  const budget = Number.isFinite(opts?.budget) ? opts.budget : 1e5;
  const rnd = typeof rng === 'function' ? rng : makeRng2((+rng || 1) >>> 0);
  const R = makeRng2(Math.floor(rnd() * 4294967296) >>> 0 || 11);
  if (!Array.isArray(hosts) || !(budget > 0)) return [];
  env = env || {};
  const call = (f, d, ...a) => {
    if (typeof f !== 'function') return d;
    const v = f(...a);
    return Number.isFinite(v) ? v : d;
  };
  let H = [];
  for (const h of hosts) {
    if (!h || (h.kind && h.kind !== 'limb' && h.kind !== 'trunk')) continue;
    const segs = hostSegs(h).filter((s) => s.r0 > 5e-3);
    if (!segs.length) continue;
    const mn = [1e9, 1e9, 1e9],
      mx = [-1e9, -1e9, -1e9];
    let L = 0,
      rmax = 0;
    for (const s of segs) {
      s.l = 1 / Math.sqrt(s.il);
      s.s0 = L;
      L += s.l;
      rmax = Math.max(rmax, s.r0, s.r0 + s.dr);
      const c = [s.ax, s.ay, s.az],
        e = [s.ex, s.ey, s.ez];
      for (let k = 0; k < 3; k++) {
        mn[k] = Math.min(mn[k], c[k], c[k] + e[k]);
        mx[k] = Math.max(mx[k], c[k], c[k] + e[k]);
      }
    }
    const last = segs[segs.length - 1];
    H.push({ h, segs, mn, mx, L, rmax, rev: last.r0 + last.dr > segs[0].r0 * 1.15 });
  }
  if (!H.length) return [];
  let rTop = 0;
  for (const o of H) rTop = Math.max(rTop, o.rmax);
  if (H.length > 600) H = H.sort((a, b) => b.rmax - a.rmax).slice(0, 600);
  const rObs = Math.min(0.05, rTop * 0.4),
    rMin = Math.min(0.075, rTop * 0.5);
  const W = H.filter((o) => o.rmax >= rObs),
    U = H.filter((o) => o.rmax >= rMin);
  for (const o of W) o.lod = coarsen(o.segs).map((g) => ({ ...g }));
  const at = (o, s) => {
    s = clamp(s, 0, o.L);
    let lo = 0,
      hi = o.segs.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (o.segs[m].s0 <= s) lo = m;
      else hi = m - 1;
    }
    const g = o.segs[lo],
      t = clamp((s - g.s0) / g.l);
    return {
      c: [g.ax + g.ex * t, g.ay + g.ey * t, g.az + g.ez * t],
      T: [g.ex / g.l, g.ey / g.l, g.ez / g.l],
      r: g.r0 + g.dr * t,
      s,
    };
  };
  const along = (o, u) => {
    const a = at(o, o.rev ? o.L - u : u);
    if (o.rev) a.T = scale(a.T, -1);
    return a;
  };
  const boxD = (o, p) =>
    Math.max(o.mn[0] - p[0], p[0] - o.mx[0], o.mn[1] - p[1], p[1] - o.mx[1], o.mn[2] - p[2], p[2] - o.mx[2]) - o.rmax;
  const nearest = (o, p) => {
    let b = 1e9,
      s0 = 0;
    for (const g of o.segs) {
      const px = p[0] - g.ax,
        py = p[1] - g.ay,
        pz = p[2] - g.az,
        t = clamp((px * g.ex + py * g.ey + pz * g.ez) * g.il),
        d = (px - g.ex * t) ** 2 + (py - g.ey * t) ** 2 + (pz - g.ez * t) ** 2;
      if (d < b) {
        b = d;
        s0 = g.s0 + t * g.l;
      }
    }
    return s0;
  };
  const local = (p, reach, minR = rObs) => {
    const out2 = [];
    for (const o of W) {
      if (o.rmax < minR || boxD(o, p) > reach) continue;
      for (const g of o.lod) {
        if (g.r0 < minR * 0.8) continue;
        const px = p[0] - g.ax,
          py = p[1] - g.ay,
          pz = p[2] - g.az,
          t = clamp((px * g.ex + py * g.ey + pz * g.ez) * g.il),
          x = px - g.ex * t,
          y = py - g.ey * t,
          z = pz - g.ez * t,
          e = reach + g.r0;
        if (x * x + y * y + z * z < e * e) {
          g.o = o;
          out2.push(g);
        }
      }
    }
    return out2;
  };
  const D = (S, p) => segDist(S, p[0], p[1], p[2]);
  const ground = (p) => call(env.ground, 0, p[0], p[2]);
  const room = (S, p) => {
    const f = call(env.free, 9, p[0], p[1], p[2]);
    if (f > 1.5) return f;
    const w = D(S, p);
    if (Math.abs(f - w) < 0.04 || (Math.abs(f - call(env.solid, 99, p[0], p[1], p[2])) < 0.03 && f > w - 0.05))
      return 9;
    return f;
  };
  const shell = (p) => call(env.shell, 9, p[0], p[1], p[2]);
  const hBand = (y) => ss(0.6, 1.7, y) * (1 - 0.93 * ss(4, 5.3, y));
  const bb =
    Array.isArray(env.bounds) && env.bounds.length === 4
      ? [(env.bounds[0] + env.bounds[2]) / 2, 0, (env.bounds[1] + env.bounds[3]) / 2]
      : null;
  const viewDir = (p) => {
    let x = 0,
      z = 0;
    if (bb) {
      const v = nrm([bb[0] - p[0], 0, bb[2] - p[2]], [0, 0, 0]);
      if (len(v) > 0) {
        x += v[0];
        z += v[2];
      }
    }
    if (typeof env.path === 'function') {
      const e = 0.5,
        gx = call(env.path, 99, p[0] + e, p[2]) - call(env.path, 99, p[0] - e, p[2]),
        gz = call(env.path, 99, p[0], p[2] + e) - call(env.path, 99, p[0], p[2] - e),
        l = Math.hypot(gx, gz);
      if (l > 1e-4) {
        x -= (gx / l) * 1.5;
        z -= (gz / l) * 1.5;
      }
    }
    return x || z ? norm([x, 0, z]) : null;
  };
  const mids = U.map((o) => at(o, o.L / 2).c),
    odd = mids.every((c) => Math.abs(c[1] - ground(c) - 3.2) > 3);
  const groves = clamp(Math.max(...mids.map((c) => dist(c, mids[0]))) / 10, 1, 3);
  const F = [],
    used = [];
  for (const o of U) {
    const b = along(o, 0),
      y = b.c[1] - ground(b.c);
    if (y < 0.6 || (y > 7.5 && !odd) || F.length > 160 * groves) continue;
    const ahead = along(o, Math.min(o.L, b.r * 4 + 0.4)),
      D1 = nrm(sub(ahead.c, b.c), b.T);
    let par = null,
      best = -1e9;
    for (const q of U) {
      if (q === o || q.rmax < b.r * 0.7 || boxD(q, b.c) > 0.25) continue;
      const d = D(q.segs, b.c);
      if (d > b.r * 0.8 + 0.12) continue;
      const s0 = nearest(q, b.c),
        rest = q.rev ? s0 : q.L - s0;
      if (rest < 0.4) continue;
      const sc = -d + q.rmax + rest * 0.05;
      if (sc > best) {
        best = sc;
        par = { q, s0 };
      }
    }
    if (!par) continue;
    const pq = at(par.q, par.s0 + (par.q.rev ? -1 : 1) * (b.r * 4 + 0.5)),
      pj = at(par.q, par.s0),
      D2 = nrm(sub(pq.c, pj.c), pq.T);
    const c = dot(D1, D2);
    if (c > 0.94 || c < -0.5 || pj.r < rMin * 0.8) continue;
    if (D1[1] < -0.35) continue;
    let u = 0;
    for (; u < o.L; u += Math.max(0.04, b.r * 0.5)) {
      const a = along(o, u);
      if (D(par.q.segs, a.c) > a.r * 0.5) break;
    }
    if (u > Math.min(o.L * 0.8, 3)) continue;
    const ex = along(o, u),
      pe = at(par.q, nearest(par.q, ex.c));
    const E1 = nrm(sub(along(o, u + 0.6 + ex.r * 2).c, ex.c), ex.T),
      E2 = nrm(sub(at(par.q, pe.s + (par.q.rev ? -1 : 1) * (0.6 + pe.r * 2)).c, pe.c), pe.T);
    if (dot(E1, E2) > 0.95) continue;
    if (used.some((v) => dist(v, ex.c) < 0.25)) continue;
    used.push(ex.c);
    const side = nrm(cross(E1, E2), anyPerp(E1)),
      mid = mix3(ex.c, pe.c, 0.45);
    F.push({
      o,
      par: par.q,
      u,
      ex,
      pe,
      E1,
      E2,
      B: nrm(add(E1, E2), UP),
      side,
      p: mid,
      r: Math.max(ex.r, Math.min(pe.r, ex.r * 1.6) * 0.85),
    });
  }
  const ns = (R() * 1e3) | 0;
  const eco = (p, r, w) => {
    const y = p[1] - ground(p),
      I = clamp(call(env.light, 0.55, p[0], p[1] + 0.4, p[2])),
      mo = clamp(call(env.moist, 0.6, p[0], p[2])),
      det = clamp(call(env.detail, 0.5, ...p));
    const patch = noise3(p[0] * 0.45, p[1] * 0.45, p[2] * 0.45, ns);
    const sc =
      w *
      (0.04 + hBand(y)) *
      (0.5 + 0.8 * mo) *
      (0.6 + 0.6 * Math.exp(-(((I - 0.5) / 0.3) ** 2))) *
      (0.5 + ss(rMin, Math.max(rMin * 2, 0.22), r)) *
      (0.45 + 1.1 * det) *
      (0.5 + patch) *
      (0.6 + 0.8 * R());
    return { y, I, mo, det, sc };
  };
  const C = F.map((f) => ({ f, p: f.p, r: f.r, ...eco(f.p, f.r, 3 * (f.B[1] > 0.3 ? 1.3 : 0.8)) }));
  let total = 0,
    thickLen = 0;
  for (const o of U) {
    total += o.L;
    for (const g of o.lod || o.segs) if (g.r0 > rMin * 1.3) thickLen += 1 / Math.sqrt(g.il);
  }
  const step = Math.max(0.45, total / 400);
  for (const o of U)
    for (let u = odd ? o.L * 0.5 : R() * step + 0.2; u < o.L - (odd ? 0 : 0.4); u += step * R.range(0.7, 1.3)) {
      const a = along(o, u);
      if (a.r < rMin) continue;
      const y = a.c[1] - ground(a.c);
      if (!odd && (y < 0.8 || y > 7.5)) continue;
      const st = Math.abs(a.T[1]);
      if (a.T[1] < -0.5 && !odd) continue;
      C.push({ o, a, p: a.c, r: a.r, ...eco(a.c, a.r, mix(0.6, 0.12, ss(0.5, 0.9, st))) });
    }
  const heavy = W.filter((o) => o.rmax > rMin);
  for (const c of C) {
    const v = viewDir(c.p);
    if (!v) {
      c.vis = 1;
      continue;
    }
    const near = heavy.filter((o) => boxD(o, madd(c.p, v, 1.5)) < 1.6);
    let seen = 0;
    for (const off of [
      [0, 0.4, 0],
      [-v[2] * 0.5, 0.1, v[0] * 0.5],
      [v[2] * 0.5, 0.1, -v[0] * 0.5],
    ]) {
      let hit = false;
      const b = add(c.p, off);
      for (const k of [0.6, 1.1, 1.7, 2.4]) {
        const q = [b[0] + v[0] * k, b[1] - k * 0.3, b[2] + v[2] * k];
        if (near.some((o) => D(o.lod, q) < 0.05)) {
          hit = true;
          break;
        }
      }
      if (!hit) seen++;
    }
    c.vis = seen / 3;
    c.sc *= 0.15 + c.vis;
  }
  C.sort((x, y) => y.sc - x.sc);
  const surface = (S, p) => {
    for (let i = 0; i < 5; i++) {
      const d = D(S, p);
      if (Math.abs(d) < 4e-3) break;
      p = madd(p, segGrad(S, ...p), -clamp(d, -0.4, 0.4));
    }
    return p;
  };
  const owner = (S, p, dflt) => {
    let b = 1e9,
      o = dflt;
    for (const g of S) {
      const d = segDist([g], ...p);
      if (d < b - 1e-6 && g.o.rmax >= rMin) {
        b = d;
        o = g.o;
      }
    }
    return o;
  };
  const woodOf = (c) => c.W || (c.W = local(c.p, 1.8));
  let slack = 0;
  function seats(c, sp2, h) {
    const S = woodOf(c),
      out2 = [],
      r = crownR(sp2, h),
      stag = sp2 === 'staghorn',
      view = viewDir(c.p);
    const consider = (p, n, snug, deep = false) => {
      p = surface(S, p);
      if (Math.abs(D(S, p)) > 0.03) return;
      let G = nrm(add(segGrad(S, ...madd(p, n, 0.08)), n), n);
      const o = madd(p, G, 0.15);
      if (D(S, o) < 0.07) return;
      let dir, ctr, ext;
      if (stag) {
        const hz = len([n[0], 0, n[2]]) > 0.3 ? norm([n[0], 0, n[2]]) : null;
        if (!hz) return;
        dir = norm([hz[0], Math.min(0.25, Math.max(-0.1, n[1])), hz[2]]);
        ctr = madd(madd(p, dir, r * 0.45), UP, -0.1 * h);
        ext = r;
      } else {
        if (deep) G = nrm(add(n, scale(G, 0.5)), n);
        if (G[1] < 0.15) return;
        ext = Math.min(r, h * 0.75);
        let bs = -1e9;
        for (const w of [0.75, 0.45, 0.2]) {
          const d = comb(G, 1 - w, UP, w * 1.1);
          if (d[1] < 0.4) continue;
          const q = madd(p, d, h * 0.55),
            v = Math.min(D(S, q), 0.3 * h) + 0.08 * d[1] * h;
          if (v > bs) {
            bs = v;
            dir = d;
            ctr = q;
          }
        }
        if (!dir) return;
      }
      const cl = D(S, ctr),
        need = stag ? 0.27 * r : (deep ? 0.16 : 0.2) * h;
      if (cl < need) return;
      const fr = room(S, ctr) + slack;
      if (fr < Math.min(0.25, ext * 0.4) || room(S, madd(ctr, UP, stag ? -ext * 0.5 : ext * 0.4)) + slack < 0) return;
      if (shell(ctr) < ext * 0.6 || call(env.cam, 99, ...ctr) < 1.2 + r) return;
      let open = 0;
      const t1 = stag ? norm(cross(UP, dir)) : anyPerp(dir),
        t2 = cross(dir, t1);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU,
          e = stag
            ? comb(t1, Math.sin(mix(-2.2, 2.2, k / 5)), UP, -Math.cos(mix(-2.2, 2.2, k / 5)), dir, 0.55)
            : comb(t1, Math.cos(a), t2, Math.sin(a), dir, 0.5),
          q = madd(o, e, ext * 0.85);
        const w = D(S, q);
        if (w > ext * 0.1 && (!(fr < 1.2) || room(S, q) + slack > 0)) open++;
      }
      if (open < (stag ? (count.staghorn ? 5 : 4) : deep ? 2 : 3) - (slack ? 1 : 0)) return;
      const vis = view ? (stag ? 1 + 0.85 * dot(dir, view) : 1 + 0.8 * (dir[0] * view[0] + dir[2] * view[2])) : 1;
      let hide = 1;
      if (view) {
        for (const k of [0.4, 0.8, 1.3]) if (D(S, madd(madd(ctr, view, k), UP, -k * 0.3)) < 0.1) hide *= 0.6;
      }
      const up = stag ? 1 : 0.4 + 1.2 * clamp(G[1]);
      out2.push({
        p,
        n: stag ? nrm(add(dir, scale(G, 0.4)), dir) : nrm(add(G, scale(dir, 0.6)), G),
        ctr,
        ext,
        sc:
          snug *
          (0.2 + (open / 6) ** 1.5) *
          Math.max(0.15, vis) *
          hide *
          up *
          clamp(0.6 + cl / ext, 0.6, 1.3) *
          (0.85 + 0.3 * R()),
      });
    };
    if (c.f) {
      const f = c.f;
      if (stag) {
        for (const sg of [-1, 1])
          for (const tw of [0, -0.7, 0.7]) {
            const a = along(f.o, Math.max(0, f.u - f.ex.r * 0.5)),
              hz = [f.side[0] * sg, 0, f.side[2] * sg];
            for (const base of [a, f.pe]) {
              if (len(hz) < 0.3 && tw !== 0) continue;
              let d0 =
                len(hz) > 0.4
                  ? norm(hz)
                  : nrm(
                      [f.B[0], 0, f.B[2]].map((v) => v * sg),
                      [1, 0, 0],
                    );
              d0 = rotateAxis(d0, UP, tw);
              const e = madd(madd(base.c, d0, base.r + 0.25), UP, -0.1 - f.ex.r * 0.3);
              if (D(S, e) < 0.05) continue;
              consider(e, d0, tw ? 0.85 : 1.1);
            }
          }
      } else {
        const A1 = S.filter((g) => g.o === f.o),
          A2 = S.filter((g) => g.o === f.par);
        if (A1.length && A2.length)
          for (const gap of [0.04, 0.1]) {
            let e = madd(mix3(f.ex.c, f.pe.c, 0.5), f.B, 0.2),
              want = gap * (0.7 + h * 0.4),
              ok = true;
            const settle2 = () => {
              for (let k = 0; k < 4; k++)
                for (const A of [A1, A2]) {
                  const d = D(A, e) - want;
                  if (d < 0.25) e = madd(e, segGrad(A, ...e), -clamp(d, -0.3, 0.3) * 0.7);
                }
            };
            settle2();
            for (let k = 0; k < 20; k++) {
              const was = e;
              e = madd(e, f.B, -0.06);
              settle2();
              if (D(A1, e) < want * 0.5 || D(A2, e) < want * 0.5 || dot(sub(was, e), f.B) < 0.01) {
                e = was;
                break;
              }
            }
            if (D(S, e) < want * 0.4 || dist(e, f.p) > 1.3) ok = false;
            if (ok)
              for (const lat of [0, 0.45, -0.45, 0.9, -0.9]) {
                const sd = f.side[1] > 0 ? f.side : scale(f.side, -1),
                  q = madd(e, sd, lat * f.ex.r * 0.5);
                consider(
                  madd(q, f.B, -want * 0.5),
                  comb(f.B, 1, UP, 0.5, sd, lat * 0.8),
                  2.1 - Math.abs(lat) * 0.9 - gap,
                  true,
                );
              }
          }
        for (const du of [0.2, 0.9, 1.8]) {
          const a = along(f.o, f.u + du * (f.ex.r + 0.15));
          const toward = tang(sub(at(f.par, nearest(f.par, a.c)).c, a.c), a.T),
            cr = cross(a.T, toward);
          for (const an of [0, 0.6, -0.6, 1.2, -1.2]) {
            const d = comb(toward, Math.cos(an), cr, Math.sin(an));
            let e = madd(a.c, d, a.r + 0.06);
            for (let k = 0; k < 8 && D(S, e) < 0.05; k++) e = madd(e, comb(f.B, 1, d, 0.6), 0.06);
            if (D(S, e) >= 0.04) consider(e, d, (du > 1.5 ? 0.6 : du > 0.5 ? 0.9 : 1.1) - Math.abs(an) * 0.3);
          }
        }
      }
    } else {
      const a = c.a,
        st = Math.abs(a.T[1]);
      if (stag) {
        const u0 = st > 0.8 ? anyPerp(a.T) : nrm(cross(a.T, UP));
        for (let k = 0; k < (st > 0.8 ? 8 : 2); k++) {
          const d = st > 0.8 ? rotateAxis(u0, a.T, (k / 8) * TAU) : scale(u0, k ? -1 : 1);
          consider(madd(a.c, d, a.r + 0.05), d, 0.6);
        }
      } else {
        if (st > 0.85) return out2;
        const u0 = tang(UP, a.T);
        for (const an of [0, 0.45, -0.45]) {
          const d = rotateAxis(u0, a.T, an);
          consider(madd(a.c, d, a.r + 0.05), d, an ? 0.7 : 0.8);
        }
      }
    }
    return out2.sort((x, y) => y.sc - x.sc);
  }
  const lim2 = 240 * groves,
    out = [],
    clusters = [];
  let strictHigh = false;
  let spent = 0,
    evals = 0,
    high = 0;
  const count = { bromeliad: 0, staghorn: 0, airfern: 0 };
  const vari = { bromeliad: R.int(0, 4), staghorn: R.int(0, 2), airfern: 0 };
  const minCost = costOf2('bromeliad', SPECIES.bromeliad.h[0], 0.2);
  const sizeFor = (sp2, c, k) => {
    const [a, b] = SIZE[sp2];
    let h = mix(a, b, clamp(R() * 0.6 + ss(0.08, 0.3, c.r) * 0.5)) * k;
    h = Math.min(h, load(sp2, c.r) * (c.f ? 1.15 : 1));
    return h;
  };
  const place = (c, sp2, k, gapK) => {
    if (budget - spent < minCost || evals > lim2) return null;
    let h = sizeFor(sp2, c, k);
    if (sp2 === 'staghorn' && ((h < 1.05 && rTop > 0.15) || count.staghorn >= 1 + out.length / 3)) return null;
    if (h < SIZE[sp2][0] * 0.55 && rTop > 0.15 && k > 0.9) return null;
    let q = clamp(0.3 + c.det * 0.4 + R.range(-0.03, 0.03), 0.25, 0.8);
    while (q > 0.35 && costOf2(sp2, h, q) > MAXTRI[sp2] * 1.15) q -= 0.05;
    let cost = costOf2(sp2, h, q);
    if (spent + cost > budget) {
      if (out.length && budget - spent < cost * 0.7) return null;
      if (!out.length && sp2 === 'staghorn' && budget < 4e3 && costOf2('bromeliad', 0.6, 0.4) < budget) return null;
      q = 0.25;
      cost = costOf2(sp2, h, q);
      for (let i = 0; i < 8 && spent + cost > budget; i++) {
        h *= 0.85;
        cost = costOf2(sp2, h, q);
      }
      if (spent + cost > budget || h < SPECIES[sp2].h[0] * 0.8) return null;
    }
    evals++;
    let list = seats(c, sp2, h);
    if (!list.length && c.f && h > SIZE[sp2][0] * 0.85) {
      h *= 0.8;
      cost = costOf2(sp2, h, q);
      list = seats(c, sp2, h);
    }
    for (const s of list) {
      if (out.some((e2) => dist(e2._c, s.ctr) < (e2._e + s.ext) * gapK || dist([e2.x, e2.y, e2.z], s.p) < 0.45))
        continue;
      const hy = s.p[1] - ground(s.p);
      if (strictHigh && hy > 4.8) continue;
      const S = woodOf(c),
        o = owner(S, s.p, c.o || c.f.o),
        r = crownR(sp2, h),
        p = s.p;
      const I = clamp(c.I * mix(0.9, 1.1, clamp(s.n[1] * 0.5 + 0.5))),
        mo = clamp(c.mo + (c.f ? 0.12 : 0));
      const sun = env.sun && len(env.sun) > 0 ? norm(env.sun) : UP,
        ln = typeof env.lean === 'function' ? env.lean(p[0], p[2]) : null;
      const L = comb(UP, 1, ln || sun, ln ? 0.7 : 0.5, s.n, 0.2);
      const v = vari[sp2]++;
      const e = {
        species: sp2,
        x: p[0],
        y: p[1],
        z: p[2],
        n: s.n.slice(),
        host: o.h,
        h,
        r,
        seed: pickSeed(sp2, v, R),
        q,
        I,
        cap: cost,
        L,
        off: [s.n[0] * r * 0.1, s.n[2] * r * 0.1],
        moist: mo,
        age: clamp(R.range(0.55, 0.95) - (1 - k) * 0.8),
        stress: R.range(0.05, 0.2),
        care: clamp(mix(0.6, 0.35, ss(1.5, 5, c.y)) + R.range(-0.1, 0.1)),
        hero: false,
        _c: s.ctr,
        _e: s.ext,
      };
      out.push(e);
      spent += cost;
      count[sp2]++;
      c.used = true;
      if (hy > 4.8) high++;
      return e;
    }
    return null;
  };
  const woodLen = thickLen;
  const maxN = clamp(Math.round(6 + woodLen / 10), 7, Math.round(14 + 8 * (groves - 1)));
  const anchorOrder = () => {
    const n = out.length,
      w = {
        staghorn: 1.5 - (count.staghorn * 4) / (n + 1),
        bromeliad: 1.45 - (count.bromeliad * 3) / (n + 1),
        airfern: 0.85 - (count.airfern * 4) / (n + 1),
      };
    return Object.keys(w)
      .map((k) => [k, w[k] + R()])
      .sort((a, b) => b[1] - a[1])
      .map((a) => a[0]);
  };
  const run = (cands, relax, lim = maxN) => {
    for (const c of cands) {
      if (out.length >= lim || budget - spent < minCost || evals > lim2) break;
      if (
        c.used ||
        (!relax && c.vis < 0.5 && out.length >= 3) ||
        (!relax && c.y > 4.8 && (high >= 1 || out.length < 5))
      )
        continue;
      if (clusters.some((k) => dist(k.p, c.p) < k.gap * (lim < maxN || relax ? 0.6 : 1))) continue;
      let lead = null;
      const canHigh = relax || (high < 1 && out.length >= 5);
      strictHigh = !canHigh;
      for (const sp2 of anchorOrder()) {
        if (!c.f && Math.abs(c.a.T[1]) > 0.85 && sp2 !== 'staghorn') continue;
        if (!c.f && !relax && c.y < 1.6) continue;
        lead = place(c, sp2, 1, 0.9);
        if (lead) break;
      }
      if (!lead) continue;
      clusters.push({ p: c.p, gap: mix(1.1, 2.8, R() ** 1.5) });
      const x = R(),
        extra = clusters.length === 1 ? 2 : x < 0.25 ? 0 : x < 0.6 ? 1 : x < 0.88 ? 2 : 3;
      if (!extra) continue;
      const near = C.filter(
        (d) => !d.used && (relax || d.vis > 0.3) && d !== c && dist(d.p, c.p) < 2.2 && (relax || d.y < 4.8),
      );
      let got = 0,
        tries = 0;
      strictHigh = !relax;
      for (const d of near) {
        if (got >= extra || tries++ > 14 || out.length >= maxN) break;
        const pf =
          clamp(0.7 - (count.airfern * 2.2) / (out.length + 1), 0.1, 0.6) * (lead.species === 'airfern' ? 0.5 : 1.1);
        const first = R() < pf ? 'airfern' : 'bromeliad';
        const k = R.range(0.7, 0.92);
        if (
          place(d, first, k, 0.72) ||
          (first === 'airfern' ? place(d, 'bromeliad', k * 0.95, 0.72) : pf > 0.25 && place(d, 'airfern', k, 0.72))
        )
          got++;
      }
    }
  };
  run(
    C.filter((c) => c.f),
    false,
  );
  const lowForks = out.length;
  if (lowForks < 5) run(C.filter((c) => !c.f && c.y < 5).slice(0, 120), false, lowForks ? 5 : 6);
  if (out.length < 3) {
    evals = 0;
    run(C.slice(0, 80), true, 3);
  }
  if (!out.length) {
    evals = 0;
    slack = 0.3;
    run(C.slice(0, 60), true, 3);
  }
  if (recentHosts.size > 200) recentHosts.clear();
  for (const o of W) o.key = hostKey(o.h);
  for (const e of out) {
    recentHosts.set(hostKey(e.host), W);
    delete e._c;
    delete e._e;
  }
  const hero = out.filter((e) => e.species === 'bromeliad').sort((a, b) => b.h - a.h)[0];
  if (hero) hero.hero = true;
  return out;
}

var sp = (name, stiff, fn) => {
  const s = SPECIES2[name];
  return {
    kind: s.kind,
    group: 'epi',
    h: s.h,
    niche: s.niche,
    stiff,
    r: (h) => crownR2(name, h),
    build(B, S) {
      fn(perch(B, S, name));
    },
  };
};
var CATALOG = {
  bromeliad: sp('bromeliad', 0.8, bromeliad),
  staghorn: sp('staghorn', 0.7, staghorn),
  airfern: sp('airfern', 0.65, airfern),
};
export { CATALOG, colonize };
