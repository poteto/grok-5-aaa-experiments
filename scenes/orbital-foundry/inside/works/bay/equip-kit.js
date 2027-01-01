import {
  frames,
  TAU,
  PI,
  D2R,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  lerp,
  lerp3,
  clamp,
  sstep,
  X,
  Y,
  Z,
  perp,
  T,
  RX,
  RY,
  RZ,
  M,
  basis,
  xp,
  xd,
  frameX,
  frameY,
  frameZ,
  rng,
  noise3,
  rrect,
  fillet,
  bez,
  spline,
} from './geo.js';

const K = (p, t, f) => ({ position: p, target: t, fov: f });
const FALLBACK = [
  K([-0.54, 4.78, -2.68], [2.35, 5.77, -0.42], 40),
  K([-0.83, 4.54, -2.48], [2.17, 5.64, -0.24], 39.5),
  K([-1.12, 4.29, -2.29], [1.68, 4.83, 0.59], 39),
  K([-1.41, 4.05, -2.09], [0.69, 3.36, 1.65], 38.5),
  K([-1.7, 3.8, -1.9], [-0.1, 2.51, 2.29], 38),
  K([0.17, 3.69, 5.1], [-0.43, 2.41, 2.46], 42.2),
  K([0.28, 3.7, 4.83], [-0.41, 2.42, 2.44], 40),
];
const view = (k) => {
  const f = norm(sub(k.target, k.position)),
    r = norm(cross(f, k.up || Y)),
    u = cross(r, f),
    ty = Math.tan(((k.fov || 40) * D2R) / 2);
  return { p: k.position, f, r, u, ty, tx: (ty * 16) / 9, k: k.position[2] > 4 ? 1.2 : 1 };
};
let VIEWS = FALLBACK.map(view);
export const TUNE = { near: 7.2, far: 8, ...(globalThis.__cfg?.equip || {}) };

const CLOSE = [
  [[-0.77, 4.59, -2.52], [3.23, 6.02, -1.93], 10],
  [[-0.77, 4.59, -2.52], [3.35, 4.85, -1.61], 9],
  [[-0.77, 4.59, -2.52], [3.8, 5.61, -0.56], 8],
  [[-1.14, 4.27, -2.27], [3.6, 4.49, 0.34], 10],
  [[-1.14, 4.27, -2.27], [4.06, 5.74, 0.62], 6],
].map(([p, t, a]) => ({ p, f: norm(sub(t, p)), a: a * D2R, l: dist(p, t) }));
export function close(p, rad = 0) {
  for (const c of CLOSE) {
    const d = sub(p, c.p),
      l = len(d);
    if (l > c.l + 1.6) continue;
    const ang = Math.acos(clamp(dot(d, c.f) / l, -1, 1));
    if (ang < c.a + Math.atan(rad / l)) return true;
  }
  return false;
}

export function reserve(g, nv, ni) {
  nv += g.nv;
  ni += g.ni;
  if (g.lod || OFF || g.cap >= nv) return;
  const b = new ArrayBuffer(nv * 64),
    u = new Uint32Array(b);
  u.set(g.u.subarray(0, g.nv * 16));
  globalThis.__mf?.(g.buf);
  g.cap = nv;
  g.buf = b;
  g.f = new Float32Array(b);
  g.u = u;
  if (g.idx.length < ni) {
    const n = new Uint32Array(ni);
    n.set(g.idx.subarray(0, g.ni));
    globalThis.__mf?.(g.idx);
    g.idx = n;
  }
}
export function setViews(F) {
  G0 = rng(4242);
  const ks = [...(F.cam?.keys || []), ...(F.cam2?.keys || [])].filter((k) => k?.position && k?.target);
  if (ks.length) VIEWS = ks.map(view);
}
export const OFF = !!globalThis.__cfg?.equip?.off;

export function seen(p, rad = 0.4, raw = false) {
  let best = 1e9;
  for (const v of VIEWS) {
    const d = sub(p, v.p),
      z = dot(d, v.f);
    if (z < -rad) continue;
    if (Math.abs(dot(d, v.r)) > z * v.tx + rad || Math.abs(dot(d, v.u)) > z * v.ty + rad) continue;
    best = Math.min(best, len(d) * (raw ? 1 : v.k));
  }
  return best;
}

export function level(g, p = [0, 0, 0], rad = 0.4) {
  if (g.lod || OFF || g.eqMute) return 0;
  if (g.eqForce) return g.eqForce;
  const w = xp(g.m, p);
  if (close(w, rad * 0.5)) return 3;
  const d = seen(w, rad);
  return d < TUNE.near ? 2 : d < TUNE.far ? 1 : 0;
}
export const farBag = (g, area, m) =>
  area > (/bag[KDV]/.test(g.remap?.[m] || m) ? 0.3 : 0.14) && seen(xp(g.m, [0, 0, 0]), 0.2, true) < 10;

export const farSeen = (g, p = [0, 0, 0], rad = 0.4) =>
  !g.lod && !OFF && !g.eqMute && seen(xp(g.m, p), rad, true) < 10.5;

export function late(g, p = [0, 0, 0]) {
  const w = xp(g.m, p);
  let two = false;
  for (const v of VIEWS) {
    const d = sub(w, v.p),
      z = dot(d, v.f);
    if (z < 0) continue;
    if (Math.abs(dot(d, v.r)) > z * v.tx + 0.3 || Math.abs(dot(d, v.u)) > z * v.ty + 0.3) continue;
    if (v.k === 1) return false;
    two = true;
  }
  return two;
}

export function facing(g, p, n, lim = -0.15) {
  const w = xp(g.m, p),
    wn = xd(g.m, n);
  return VIEWS.some((v) => dot(norm(sub(v.p, w)), wn) > lim && dot(sub(w, v.p), v.f) > 0);
}

const HAS = {};
export function opt(g, name, alt) {
  let h = HAS[name];
  if (h === undefined) h = HAS[name] = !!g.mats.get?.(name);
  return h ? name : alt;
}
export const sewn = (g, m) => {
  const r = g.remap?.[m] || m;
  return r === 'web' || r === 'webC'
    ? opt(g, 'webS', m)
    : r === 'webT'
      ? opt(g, 'webST', m)
      : r === 'webD'
        ? opt(g, 'webSD', m)
        : m;
};
export const grip = (g, m) => {
  const r = g.remap?.[m] || m,
    k = { web: 'webX', webC: 'webX', webT: 'webXT', webG: 'webXG', webD: 'webXD' }[r];
  return k ? opt(g, k, m) : m;
};
export const isFoil = (g, m) => {
  const r = g.remap?.[m] || m;
  return r === 'foil' || r === 'silver';
};
export const cord = (g, dark) => (dark ? opt(g, 'cordD', 'webD') : opt(g, 'cord', 'webT'));

let G0 = rng(7717);
const R = () => G0();
R.r = (a, b) => G0.r(a, b);
R.i = (n) => G0.i(n);
R.pick = (a) => G0.pick(a);
export const rnd = R;
export const reseed = (s = 7717) => {
  G0 = rng(s);
};
export function priv(g, fn) {
  const keep = g.r,
    mid = g.mid,
    was = g.eqWasMid;
  g.r = R;
  g.mid = false;
  g.eqWasMid = mid || was;
  try {
    return fn(R);
  } finally {
    g.r = keep;
    g.mid = mid;
    g.eqWasMid = was;
  }
}

const take = (g, s) => {
  g.seed = s ?? g.r();
};
const DRY = {
  use(m, a, b, s) {
    take(this, s);
    return this;
  },
  face(m, o, du, dv, w, h, s) {
    take(this, s);
  },
  poly(m, p, n, s) {
    take(this, s);
  },
  box() {
    take(this);
  },
  plate() {
    take(this);
  },
  lathe(m, p, n, o) {
    take(this, o?.seed);
  },
  tube(m, p, r, n, o) {
    if (p.length >= 2) take(this, o?.seed);
  },
  pipe(m, p, r, b, n, o) {
    take(this, o?.seed);
  },
  sweep(m, p, sec, o) {
    take(this, o?.seed);
  },
  grid(m, i, j, fn, o) {
    take(this, o?.seed);
  },
  strap(m, p, w, u, th, o) {
    if (p.length >= 2) take(this, o?.seed);
  },
  arc(m, sec, a, b, o) {
    take(this, o?.seed);
  },
};
const DRYK = Object.keys(DRY);
export function drop(g, fn) {
  const nv = g.nv,
    ni = g.ni,
    was = g.eqDry;
  if (!was) {
    g.eqDry = true;
    for (const k of DRYK) g[k] = DRY[k];
  }
  try {
    fn();
  } finally {
    if (!was) {
      g.eqDry = false;
      const P = Object.getPrototypeOf(g);
      for (const k of DRYK) g[k] = P[k];
      g.gr?.rearm?.();
    }
  }
  const s = g.seed;
  g.nv = nv;
  g.ni = ni;
  return s;
}
export function swap(g, lv, old, neu) {
  if (!lv) {
    old();
    return;
  }
  const s = drop(g, old);
  priv(g, () => neu(s));
}
export function extra(g, lv, fn) {
  if (lv) priv(g, fn);
}

export function relief(g, mat, U, V, fn, o = {}) {
  const nu = U.length - 1,
    nv = V.length - 1,
    W = nu + 1,
    N = W * (nv + 1),
    gain = o.gain ?? 1,
    sg = o.flip ? -1 : 1;
  const P = new Float64Array(N * 3),
    Q = new Float64Array(N * 3),
    C = new Float64Array(N * 2),
    r = [0, 0, 0, 0, 0, 1, 0, 1, 0, NaN];
  for (let j = 0, k = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++, k++) {
      fn(U[i], V[j], r);
      const d = r[6],
        e = (r[9] === r[9] ? r[9] : d) * gain,
        a = k * 3;
      P[a] = r[0] + r[3] * d;
      P[a + 1] = r[1] + r[4] * d;
      P[a + 2] = r[2] + r[5] * d;
      Q[a] = r[0] + r[3] * e;
      Q[a + 1] = r[1] + r[4] * e;
      Q[a + 2] = r[2] + r[5] * e;
      C[k * 2] = r[7];
      C[k * 2 + 1] = r[8];
    }
  g.use(mat, o.ew ?? 0, o.eh ?? 0, o.seed);
  const base = g.nv,
    u0 = o.u0 || 0,
    v0 = o.v0 || 0;
  for (let j = 0, k = 0; j <= nv; j++) {
    const jd = (j > 0 ? j - 1 : 0) * W,
      ju = (j < nv ? j + 1 : nv) * W;
    for (let i = 0; i <= nu; i++, k++) {
      const il = o.wrap ? (i + nu - 1) % nu : i > 0 ? i - 1 : 0,
        ir = o.wrap ? (i + 1) % nu : i < nu ? i + 1 : nu;
      const a = (j * W + il) * 3,
        b = (j * W + ir) * 3,
        c = (jd + i) * 3,
        e = (ju + i) * 3;
      const ux = Q[b] - Q[a],
        uy = Q[b + 1] - Q[a + 1],
        uz = Q[b + 2] - Q[a + 2],
        vx = Q[e] - Q[c],
        vy = Q[e + 1] - Q[c + 1],
        vz = Q[e + 2] - Q[c + 2];
      g.ao = C[k * 2];
      g.aux = C[k * 2 + 1];
      g.v(
        P[k * 3],
        P[k * 3 + 1],
        P[k * 3 + 2],
        (uy * vz - uz * vy) * sg,
        (uz * vx - ux * vz) * sg,
        (ux * vy - uy * vx) * sg,
        U[i] + u0,
        V[j] + v0,
        ux,
        uy,
        uz,
      );
    }
  }
  g.ao = 1;
  g.aux = 0;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = base + j * W + i;
      let alt = false;
      if (o.quilt) {
        const cu = (U[i] + U[i + 1]) / 2 + u0,
          cv = (V[j] + V[j + 1]) / 2 + v0,
          s = (cu + cv) * 10,
          t = (cu - cv) * 10;
        alt = Math.abs(s - Math.round(s)) < Math.abs(t - Math.round(t));
      }
      if (o.flip) {
        if (alt) g.quad(a + W, a + W + 1, a + 1, a);
        else g.quad(a, a + W, a + W + 1, a + 1);
      } else if (alt) g.quad(a + 1, a + W + 1, a + W, a);
      else g.quad(a, a + 1, a + W + 1, a + W);
    }
}

export function q4(g, a, b, c, d, n, t, uv) {
  const o = g.nv,
    P = [a, b, c, d];
  for (let i = 0; i < 4; i++) g.v(P[i][0], P[i][1], P[i][2], n[0], n[1], n[2], uv[i][0], uv[i][1], t[0], t[1], t[2]);
  if (dot(cross(sub(b, a), sub(c, a)), n) < 0) g.quad(o, o + 3, o + 2, o + 1);
  else g.quad(o, o + 1, o + 2, o + 3);
}

export function blk(g, mat, w, h, d, x, y, z0, bev = 0, seed) {
  if (g.gr) return g.gr('blk', blk, arguments);
  const hx = w / 2,
    hy = h / 2,
    b = Math.min(bev, hx * 0.8, hy * 0.8, d * 0.8),
    z1 = z0 + d,
    zm = z1 - b;
  seed ??= R();
  const tx = hx - b,
    ty = hy - b;
  if (w >= h) g.face(mat, [x - tx, y - ty, z1], X, Y, tx * 2, ty * 2, seed);
  else g.face(mat, [x + tx, y - ty, z1], Y, [-1, 0, 0], ty * 2, tx * 2, seed);
  const C = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  g.use(mat, Math.max(w, h), d, seed);
  for (let i = 0; i < 4; i++) {
    const [a0, a1] = C[i],
      [b0, b1] = C[(i + 1) % 4],
      n = [(a0 + b0) / 2, (a1 + b1) / 2, 0],
      t = [(b0 - a0) / 2, (b1 - a1) / 2, 0],
      L = Math.abs(t[0]) * w + Math.abs(t[1]) * h;
    const A = [x + a0 * hx, y + a1 * hy],
      B = [x + b0 * hx, y + b1 * hy];
    g.ao = 0.95;
    q4(g, [...A, z0], [...B, z0], [...B, zm], [...A, zm], n, t, [
      [0, 0],
      [L, 0],
      [L, d],
      [0, d],
    ]);
    g.ao = 1;
  }
  if (b > 0) {
    g.use(mat, 1, 1, seed);
    g.aux = 1;
    for (let i = 0; i < 4; i++) {
      const [a0, a1] = C[i],
        [b0, b1] = C[(i + 1) % 4],
        n = norm([(a0 + b0) / 2, (a1 + b1) / 2, 1]),
        t = [(b0 - a0) / 2, (b1 - a1) / 2, 0];
      q4(
        g,
        [x + a0 * hx, y + a1 * hy, zm],
        [x + b0 * hx, y + b1 * hy, zm],
        [x + b0 * tx, y + b1 * ty, z1],
        [x + a0 * tx, y + a1 * ty, z1],
        n,
        t,
        [
          [0, 0.5],
          [0, 0.5],
          [0, 0.5],
          [0, 0.5],
        ],
      );
    }
    g.aux = 0;
  }
}
export const flat = (g, mat, w, h, x, y, z, seed) =>
  w >= h
    ? g.face(mat, [x - w / 2, y - h / 2, z], X, Y, w, h, seed)
    : g.face(mat, [x + w / 2, y - h / 2, z], Y, [-1, 0, 0], h, w, seed);

export function rev(g, mat, prof, seg, x = 0, y = 0, z = 0, o) {
  g.at([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, x, y, z, 1], () => g.lathe(mat, prof, seg, { exact: true, ...o }));
}

export function prism(g, mat, r, z0, z1, n, x = 0, y = 0, rot = 0, seed) {
  if (g.gr) return g.gr('prism', prism, arguments);
  g.use(mat, r * 2, r * 2, seed ?? R());
  const P = (i) => {
    const a = rot + (i / n) * TAU;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r];
  };
  for (let i = 0; i < n; i++) {
    const A = P(i),
      B = P(i + 1),
      a = rot + ((i + 0.5) / n) * TAU,
      w = dist([...A, 0], [...B, 0]);
    q4(
      g,
      [...A, z0],
      [...B, z0],
      [...B, z1],
      [...A, z1],
      [Math.cos(a), Math.sin(a), 0],
      [-Math.sin(a), Math.cos(a), 0],
      [
        [0, 0],
        [w, 0],
        [w, z1 - z0],
        [0, z1 - z0],
      ],
    );
  }
  const c = g.v(x, y, z1, 0, 0, 1, r, r, 1, 0, 0);
  for (let i = 0; i < n; i++) {
    const A = P(i);
    g.v(A[0], A[1], z1, 0, 0, 1, A[0] - x + r, A[1] - y + r, 1, 0, 0);
  }
  for (let i = 0; i < n; i++) g.tri(c, c + 1 + i, c + 1 + ((i + 1) % n));
}

export function knurl(g, mat, r, z0, z1, n, depth, x = 0, y = 0, seed) {
  if (g.gr) return g.gr('knurl', knurl, arguments);
  const circ = TAU * r;
  g.use(mat, circ, z1 - z0, seed ?? R());
  const P = (i) => {
    const a = (i / (n * 2)) * TAU,
      rr = i % 2 ? r - depth : r;
    return [x + Math.cos(a) * rr, y + Math.sin(a) * rr];
  };
  const N = n * 2;
  for (let i = 0; i < N; i++) {
    const A = P(i),
      B = P(i + 1),
      t = norm([B[0] - A[0], B[1] - A[1], 0]),
      u0 = (circ * i) / N,
      u1 = (circ * (i + 1)) / N;
    q4(g, [...A, z0], [...B, z0], [...B, z1], [...A, z1], [t[1], -t[0], 0], t, [
      [u0, 0],
      [u1, 0],
      [u1, z1 - z0],
      [u0, z1 - z0],
    ]);
  }
}

const CIRC = [];
const circOf = (n) =>
  CIRC[n] || (CIRC[n] = Array.from({ length: n + 1 }, (_, k) => [Math.cos((k / n) * TAU), Math.sin((k / n) * TAU)]));
export function wire(g, mat, path, r, sides = 5, o = {}) {
  if (g.gr) return g.gr('wire', wire, arguments);
  const n = path.length;
  if (n < 2) return;
  let L = 0;
  const Ls = [0];
  for (let i = 1; i < n; i++) Ls.push((L += dist(path[i], path[i - 1])));
  const Rf = typeof r === 'function' ? r : () => r,
    circ = TAU * Rf(0);
  g.use(mat, L, circ, o.seed ?? R());
  let t = norm(sub(path[1], path[0])),
    u = o.up ? norm(o.up) : perp(t);
  const base = g.nv,
    W = sides + 1,
    CS = circOf(sides),
    iL = 1 / (L || 1);
  for (let i = 0; i < n; i++) {
    t = norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]));
    let s = cross(t, u);
    if (len(s) < 1e-5) s = perp(t);
    s = norm(s);
    u = cross(s, t);
    const p = path[i],
      rr = Rf(Ls[i] * iL);
    for (let k = 0; k <= sides; k++) {
      const ca = CS[k][0],
        sa = CS[k][1],
        nx = u[0] * ca + s[0] * sa,
        ny = u[1] * ca + s[1] * sa,
        nz = u[2] * ca + s[2] * sa;
      g.v(p[0] + nx * rr, p[1] + ny * rr, p[2] + nz * rr, nx, ny, nz, Ls[i], (circ * k) / sides, t[0], t[1], t[2]);
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < sides; k++) {
      const a = base + i * W + k;
      g.quad(a, a + 1, a + W + 1, a + W);
    }
}

export function rod(g, mat, a, b, r, seg = 8, caps = true, seed) {
  const d = sub(b, a),
    l = len(d);
  if (l < 1e-6) return;
  g.at(frameY(d, a), () =>
    g.lathe(
      mat,
      caps
        ? [
            [0, 0],
            [r, 0],
            [r, l],
            [0, l],
          ]
        : [
            [r, 0],
            [r, l],
          ],
      seg,
      { exact: true, seed },
    ),
  );
}

export function screw(g, x, y, z, r = 0.005, mat = 'mach', lv = 2) {
  if (g.gr) return g.gr('screw', screw, arguments);
  if (lv < 2) {
    rev(
      g,
      mat,
      [
        [r, 0],
        [r * 0.8, r * 0.6],
        [0, r * 0.7],
      ],
      6,
      x,
      y,
      z,
    );
    return;
  }
  if (lv < 3) {
    rev(
      g,
      mat,
      [
        [r * 1.4, 0],
        [r, r * 0.25],
        [r * 0.8, r * 0.8],
        [0, r * 0.8],
      ],
      6,
      x,
      y,
      z,
    );
    return;
  }
  rev(
    g,
    mat,
    [
      [r * 1.45, 0],
      [r * 1.4, r * 0.2],
      [r, r * 0.22],
      [r * 0.95, r * 0.6],
      [r * 0.72, r * 0.8],
      [r * 0.38, r * 0.8],
      [r * 0.36, r * 0.5],
    ],
    12,
    x,
    y,
    z,
  );
  rev(
    g,
    'dark',
    [
      [r * 0.38, r * 0.55],
      [0, r * 0.55],
    ],
    6,
    x,
    y,
    z,
  );
}

export function qturn(g, x, y, z, r = 0.008, mat = 'mach') {
  if (g.gr) return g.gr('qturn', qturn, arguments);
  rev(
    g,
    'machD',
    [
      [r * 1.35, 0],
      [r * 1.3, r * 0.2],
      [r, r * 0.25],
    ],
    10,
    x,
    y,
    z,
  );
  rev(
    g,
    mat,
    [
      [r, r * 0.2],
      [r * 0.95, r * 0.55],
      [r * 0.8, r * 0.65],
      [0, r * 0.65],
    ],
    10,
    x,
    y,
    z,
  );
  g.at(M(T(x, y, z + r * 0.66), RZ(R() * 3)), () => flat(g, 'dark', r * 1.5, r * 0.25, 0, 0, 0.0004));
}
export function screws4(g, w, h, z, r = 0.005, mat, lv = 2, cx = 0, cy = 0) {
  for (const a of [-1, 1]) for (const b of [-1, 1]) screw(g, cx + (a * w) / 2, cy + (b * h) / 2, z, r, mat, lv);
}

const SEC1 = [
  [-1, -0.5, -0.8],
  [-0.92, 0.5, -0.2],
  [0.92, 0.5, 0.2],
  [1, -0.5, 0.8],
];
const SEC2 = [
  [-1, -0.6, -1],
  [-0.9, 0.5, -0.3],
  [0, 0.5, 0],
  [0.9, 0.5, 0.3],
  [1, -0.6, 1],
];
const SEC3 = [
  [-1, -0.6, -1],
  [-0.97, 0.3, -0.6],
  [-0.86, 0.5, -0.12],
  [0, 0.5, 0],
  [0.86, 0.5, 0.12],
  [0.97, 0.3, 0.6],
  [1, -0.6, 1],
];
export function webbing(g, mat, path, w, up, th = 0.004, o = {}) {
  const n = path.length;
  if (n < 2) return;
  const L = [0];
  for (let i = 1; i < n; i++) L.push(L[i - 1] + dist(path[i], path[i - 1]));
  g.use(mat, L[n - 1], w, o.seed ?? R());
  const crown = o.crown ?? Math.min(0.0016, w * 0.04);
  const S = o.lv === 1 ? SEC1 : o.lv === 2 ? SEC2 : SEC3;
  const base = g.nv,
    W = S.length,
    rows = o.both ? [] : null;
  const A = S.map(([a, h, k]) => {
    const l = 1 / Math.sqrt(1 + k * k);
    return [(a * w) / 2, h * th + crown * (1 - a * a), l, k * l, ((a + 1) / 2) * w, Math.abs(a) === 1 ? 0.9 : 1];
  });
  for (let i = 0; i < n; i++) {
    const p = path[i],
      t = norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]));
    let u = typeof up === 'function' ? up(i, p) : up;
    const s = norm(cross(u, t));
    u = cross(t, s);
    if (rows) rows.push({ p, t, u, s });
    for (let k = 0; k < W; k++) {
      const q = A[k],
        a = q[0],
        h = q[1],
        l = q[2],
        m = q[3];
      g.ao = q[5];
      g.v(
        p[0] + s[0] * a + u[0] * h,
        p[1] + s[1] * a + u[1] * h,
        p[2] + s[2] * a + u[2] * h,
        u[0] * l + s[0] * m,
        u[1] * l + s[1] * m,
        u[2] * l + s[2] * m,
        L[i],
        q[4],
        t[0],
        t[1],
        t[2],
      );
    }
  }
  g.ao = 1;
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < W - 1; k++) {
      const a = base + i * W + k;
      g.quad(a, a + W, a + W + 1, a + 1);
    }
  if (o.both) {
    const b2 = g.nv;
    rows.forEach((r, i) => {
      for (const e of [-1, 1]) {
        const p = madd(madd(r.p, r.s, (e * w) / 2), r.u, -th * 0.55);
        g.v(p[0], p[1], p[2], -r.u[0], -r.u[1], -r.u[2], L[i], ((e + 1) / 2) * w, ...r.t);
      }
    });
    for (let i = 0; i < n - 1; i++) {
      const a = b2 + i * 2;
      g.quad(a, a + 1, a + 3, a + 2);
    }
  }
}

export function tack(g, m, w, x, z) {
  if (grip(g, m) !== m) return;
  const mat_ = m;
  blk(g, mat_, 0.005, w * 0.8, 0.0012, x, 0, z);
}

export function camBuckle(g, w = 0.04, lv = 2, web) {
  const L = w * 1.35,
    hw = w / 2 + 0.003,
    H = Math.max(0.011, w * 0.3),
    t = 0.003;
  if (lv < 2) {
    blk(g, 'mach', L, hw * 2 + t * 2, 0.007, 0, 0, 0);
    blk(g, 'machD', L * 0.62, hw * 1.7, H * 0.9, L * 0.1, 0, 0, 0.002);
    return;
  }
  blk(g, 'mach', L, hw * 2, 0.003, 0, 0, 0);
  for (const s of [-1, 1]) {
    g.at(M(T(0, s * (hw + t / 2), 0), RX(PI / 2)), () =>
      g.plate(
        'mach',
        [
          [-L / 2, 0],
          [L / 2, 0],
          [L / 2, H * 0.45],
          [L * 0.1, H],
          [-L * 0.3, H],
          [-L / 2, H * 0.55],
        ],
        -t / 2,
        t / 2,
      ),
    );
  }
  rod(g, 'mach', [-L * 0.4, -hw, H * 0.4], [-L * 0.4, hw, H * 0.4], 0.0035, 6, false);
  rod(g, 'machD', [-L * 0.12, -hw, H * 0.62], [-L * 0.12, hw, H * 0.62], H * 0.36, lv > 1 ? 10 : 6, false);
  g.at(M(T(L * 0.14, 0, H * 0.78), RY(0.16)), () => {
    g.box('machD', L * 0.62, hw * 1.8, 0.0035, 0, 0, 0, 0);
    if (lv > 2) for (let i = 0; i < 3; i++) blk(g, 'machD', 0.003, hw * 1.5, 0.0018, L * 0.08 + i * 0.007, 0, 0.0017);
  });
  if (lv > 2)
    for (const s of [-1, 1])
      g.at(M(T(-L * 0.12, s * (hw + t), H * 0.62), RX((-s * PI) / 2)), () =>
        rev(
          g,
          'chrome',
          [
            [0.004, 0],
            [0.0035, 0.0015],
            [0, 0.002],
          ],
          6,
        ),
      );
  if (web)
    webbing(
      g,
      web,
      [
        [-L * 0.75, 0, 0.002],
        [-L * 0.52, 0, 0.004],
        [-L * 0.42, 0, H * 0.4 + 0.005],
        [-L * 0.3, 0, H * 0.45],
      ],
      w * 0.96,
      Z,
      0.003,
      { lv: 1 },
    );
}

export function sideBuckle(g, w = 0.04, lv = 2, mat = 'plasticD') {
  const L = w * 1.6,
    hw = w * 0.62,
    H = w * 0.32;
  if (lv < 2) {
    blk(g, mat, L * 0.55, hw * 2, H, -L * 0.22, 0, 0);
    blk(g, mat, L * 0.45, hw * 1.6, H * 0.8, L * 0.27, 0, 0);
    return;
  }
  g.plate(
    mat,
    [
      [-L / 2, -hw * 0.9],
      [-L * 0.1, -hw],
      [0.02 * w, -hw],
      [0.02 * w, hw],
      [-L * 0.1, hw],
      [-L / 2, hw * 0.9],
    ],
    0,
    H,
    lv > 1 ? 0.003 : 0,
  );
  g.plate(
    mat,
    [
      [0.02 * w, -hw * 0.7],
      [L * 0.3, -hw * 0.7],
      [L * 0.3, hw * 0.7],
      [0.02 * w, hw * 0.7],
    ],
    0.001,
    H * 0.85,
  );
  for (const s of [-1, 1])
    g.plate(
      mat,
      [
        [-L * 0.36, s * hw * 0.75],
        [-L * 0.24, s * (hw + 0.004)],
        [-L * 0.08, s * (hw + 0.003)],
        [-L * 0.04, s * hw * 0.75],
      ],
      0.002,
      H * 0.8,
    );
  for (const s of [-1, 1]) blk(g, mat, L * 0.22, 0.005, H * 0.7, L * 0.4, s * (hw - 0.003), 0);
  blk(g, mat, 0.006, hw * 2, H * 0.7, L / 2, 0, 0);
  if (lv > 1) blk(g, mat, L * 0.3, hw * 0.5, 0.0015, -L * 0.25, 0, H, 0.001);
}

export function ratchet(g, w = 0.045, lv = 2, web = 'webG') {
  const L = 0.13,
    hw = w / 2 + 0.006;
  for (const s of [-1, 1])
    g.at(M(T(0, s * hw, 0), RX(PI / 2)), () => {
      g.plate(
        'mach',
        [
          [-L / 2, 0],
          [L / 2, 0],
          [L / 2, 0.012],
          [0.0, 0.026],
          [-0.03, 0.03],
          [-L / 2, 0.014],
        ],
        -0.0018,
        0.0018,
      );
      g.at(T(0, 0, -s * 0.004), () =>
        g.plate(
          'machD',
          [
            [-0.03, 0.012],
            [0.06, 0.018],
            [0.062, 0.028],
            [-0.02, 0.03],
            [-0.034, 0.022],
          ],
          -0.0015,
          0.0015,
        ),
      );
    });
  rod(g, web, [-0.02, -hw + 0.002, 0.016], [-0.02, hw - 0.002, 0.016], 0.012, 10, false);
  rod(g, 'mach', [-L / 2 + 0.008, -hw, 0.008], [-L / 2 + 0.008, hw, 0.008], 0.004, 6, false);
  rod(g, opt(g, 'grip', 'rubber'), [0.058, -hw - 0.004, 0.024], [0.058, hw + 0.004, 0.024], 0.006, 8);
  if (lv > 1)
    for (const s of [-1, 1])
      g.at(M(T(-0.02, s * (hw + 0.006), 0.017), RX((-s * PI) / 2)), () => {
        knurl(g, 'mach', 0.014, 0, 0.003, 8, 0.003);
        prism(g, 'mach', 0.012, 0, 0.003, 8);
        prism(g, 'chrome', 0.006, 0.003, 0.006, 6);
      });
  webbing(
    g,
    web,
    [
      [-0.02, 0, 0.004],
      [L / 2 + 0.03, 0, 0.003],
    ],
    w,
    Z,
    0.003,
    { lv: 1 },
  );
}

export function dRing(g, s = 1, web = 'webT', lv = 2, mat = 'mach') {
  const r = 0.02 * s,
    wr = 0.0032 * s,
    P = [[-r, 0, 0.005 * s]];
  const n = lv > 1 ? 10 : 6;
  for (let i = 0; i <= n; i++) {
    const a = PI - (i / n) * PI;
    P.push([Math.cos(a) * r, 0.006 * s + Math.sin(a) * r * 1.05, 0.005 * s + Math.sin(a) * 0.006 * s]);
  }
  P.push([r, 0, 0.005 * s], [-r, 0, 0.005 * s]);
  wire(g, mat, P, wr, lv > 1 ? 6 : 4, { up: Z });
  const tw = r * 1.4;
  web = grip(g, web);
  webbing(
    g,
    web,
    [
      [0, -0.05 * s, 0.0015],
      [0, -0.012 * s, 0.002],
      [0, -0.004 * s, 0.005 * s + wr + 0.0015],
      [0, 0.004 * s, 0.005 * s + wr + 0.0015],
      [0, 0.007 * s, 0.004 * s],
    ],
    tw,
    Z,
    0.003,
    { lv: 1 },
  );
  if (lv > 1 && !opt(g, 'webX', null))
    for (const y of [-0.04, -0.022]) blk(g, web, tw * 0.8, 0.004 * s, 0.0012, 0, y * s, 0.004);
}

export function oRing(g, r = 0.03, lv = 2, web = 'webC') {
  const n = lv > 1 ? 16 : 10,
    P = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU;
    P.push([Math.cos(a) * r, Math.sin(a) * r, 0]);
  }
  wire(g, 'mach', P, 0.005, lv > 1 ? 6 : 4, { up: Z });
  if (web)
    for (let k = 0; k < 4; k++)
      g.at(RZ((k * PI) / 2), () =>
        webbing(
          g,
          web,
          [
            [r + 0.04, 0, -0.006],
            [r + 0.014, 0, -0.002],
            [r + 0.004, 0, 0.0075],
            [r - 0.005, 0, 0.007],
            [r - 0.009, 0, 0.0],
          ],
          0.026,
          Z,
          0.003,
          { lv: 1 },
        ),
      );
}

export function endFit(g, w = 0.04, lv = 2) {
  const hw = w / 2 + 0.004;
  if (lv < 2) {
    blk(g, 'mach', 0.05, hw * 1.6, 0.008, 0.025, 0, 0);
    blk(g, 'anod', 0.03, 0.03, 0.012, 0.062, 0, -0.004);
    return;
  }
  wire(
    g,
    'mach',
    fillet(
      [
        [0, -hw, 0.004],
        [0, hw, 0.004],
        [0.05, hw * 0.3, 0.004],
        [0.05, -hw * 0.3, 0.004],
        [0, -hw, 0.004],
      ],
      0.008,
      2,
    ),
    0.004,
    lv > 1 ? 6 : 4,
    { up: Z },
  );
  blk(g, 'anod', 0.03, 0.03, 0.01, 0.062, 0, -0.004, 0.003);
  rev(
    g,
    'machD',
    [
      [0.008, 0.006],
      [0.008, 0.014],
      [0, 0.016],
    ],
    8,
    0.064,
    0,
    0,
  );
}

export function slider(g, pull = 'webD', lv = 2) {
  if (lv < 2) {
    blk(g, 'mach', 0.024, 0.015, 0.008, 0, 0, 0);
    blk(g, pull, 0.016, 0.055, 0.004, 0.003, 0.035, 0.004);
    return;
  }
  g.plate(
    'mach',
    [
      [-0.012, -0.005],
      [0.004, -0.008],
      [0.012, -0.007],
      [0.012, 0.007],
      [0.004, 0.008],
      [-0.012, 0.005],
    ],
    0,
    0.007,
    lv > 1 ? 0.0015 : 0,
  );
  blk(g, 'mach', 0.012, 0.004, 0.004, 0, 0, 0.007);
  wire(
    g,
    'mach',
    [
      [-0.004, 0, 0.01],
      [-0.005, 0.022, 0.009],
      [0.005, 0.022, 0.009],
      [0.004, 0, 0.01],
    ],
    0.0018,
    4,
    { up: Z },
  );
  if (lv > 1) {
    const c = cord(g, pull === 'webD');
    wire(
      g,
      c,
      spline(
        [
          [-0.002, 0.021, 0.01],
          [-0.006, 0.036, 0.006],
          [-0.002, 0.052, 0.004],
          [0.006, 0.06, 0.004],
          [0.01, 0.05, 0.004],
          [0.007, 0.036, 0.006],
          [0.002, 0.021, 0.01],
        ],
        2,
      ),
      0.002,
      5,
    );
    wire(
      g,
      c,
      [
        [0.005, 0.057, 0.005],
        [0.009, 0.07, 0.005],
      ],
      0.004,
      6,
    );
  } else
    webbing(
      g,
      pull,
      [
        [0, 0.02, 0.01],
        [0.002, 0.04, 0.012],
        [0.006, 0.062, 0.011],
        [0.008, 0.075, 0.009],
      ],
      0.016,
      Z,
      0.003,
      { lv: 1, both: true },
    );
}

export function connector(g, x, y, z, r = 0.016, lv = 2, o = {}) {
  if (g.gr) return g.gr('connector', connector, arguments);
  const seg = lv > 2 ? 18 : lv > 1 ? 10 : 8;
  g.to(x, y, z, () => {
    blk(g, 'mach', r * 2.6, r * 2.6, 0.004, 0, 0, 0, lv > 1 ? 0.001 : 0);
    if (lv > 2)
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          rev(
            g,
            'machD',
            [
              [r * 0.16, 0.004],
              [r * 0.12, 0.006],
              [0, 0.0062],
            ],
            5,
            a * r * 1.0,
            b * r * 1.0,
            0,
          );
    rev(
      g,
      'mach',
      [
        [r * 1.05, 0.004],
        [r * 0.95, 0.008],
        [r * 0.95, 0.02],
      ],
      seg,
    );
    if (o.capped) {
      if (lv > 1) {
        knurl(g, 'machD', r * 1.12, 0.016, 0.03, lv > 2 ? 24 : 10, lv > 2 ? r * 0.045 : r * 0.07);
        rev(
          g,
          'machD',
          [
            [r * 0.95, 0.014],
            [r * 1.1, 0.016],
          ],
          seg,
        );
        rev(
          g,
          'machD',
          [
            [r * 1.1, 0.03],
            [r, 0.033],
            [r * 0.3, 0.033],
            [r * 0.25, 0.037],
            [0, 0.037],
          ],
          seg,
        );
      } else
        rev(
          g,
          'machD',
          [
            [r * 1.1, 0.016],
            [r * 1.1, 0.032],
            [0, 0.033],
          ],
          seg,
        );
      if (lv > 1)
        wire(
          g,
          'chrome',
          bez([0, 0, 0.036], [r * 0.6, -r * 0.4, 0.05], [r * 1.6, -r * 1.8, 0.02], [r, -r, 0.006], 6),
          0.0013,
          3,
        );
      return;
    }
    if (lv > 1) {
      rev(
        g,
        'machD',
        [
          [r * 0.95, 0.016],
          [r * 1.2, 0.02],
        ],
        seg,
      );
      knurl(g, 'machD', r * 1.22, 0.02, 0.036, lv > 2 ? 28 : 10, lv > 2 ? r * 0.045 : r * 0.08);
      rev(
        g,
        'chrome',
        [
          [r * 1.2, 0.036],
          [r * 1.02, 0.04],
          [r * 0.85, 0.04],
        ],
        seg,
      );
      rev(
        g,
        'mach',
        [
          [r * 0.85, 0.039],
          [r * 0.85, 0.046],
          [r * 0.75, 0.048],
        ],
        seg,
      );
      prism(g, 'mach', r * 0.88, 0.041, 0.045, 6);
      rev(
        g,
        'rubber',
        [
          [r * 0.78, 0.047],
          [r * 0.8, 0.051],
          [r * 0.7, 0.053],
          [r * 0.72, 0.056],
          [r * 0.62, 0.058],
          [r * 0.63, 0.061],
          [r * 0.52, 0.066],
          [0, 0.066],
        ],
        10,
      );
    } else {
      rev(
        g,
        'machD',
        [
          [r * 0.95, 0.018],
          [r * 1.2, 0.02],
          [r * 1.2, 0.036],
        ],
        seg,
      );
      rev(
        g,
        'mach',
        [
          [r * 1.2, 0.036],
          [r * 0.8, 0.041],
        ],
        seg,
      );
      rev(
        g,
        'rubber',
        [
          [r * 0.8, 0.04],
          [r * 0.55, 0.062],
          [0, 0.062],
        ],
        seg,
      );
    }
  });
}

export function toggle(g, x, y, z, up, s = 1, lv = 2, guard = true) {
  if (g.gr) return g.gr('toggle', toggle, arguments);
  prism(g, 'mach', 0.0065 * s, z, z + 0.003 * s, 6, x, y);
  rev(
    g,
    'mach',
    [
      [0.0042 * s, 0.003 * s],
      [0.0042 * s, 0.008 * s],
      [0, 0.008 * s],
    ],
    6,
    x,
    y,
    z,
  );
  const tip = [x, y + up * 0.009 * s, z + 0.026 * s];
  wire(g, 'chrome', [[x, y, z + 0.007 * s], tip], (t) => (0.0024 + 0.0016 * t) * s, 5);
  if (lv > 1)
    rev(
      g,
      'chrome',
      [
        [0.004 * s, -0.001 * s],
        [0.003 * s, 0.002 * s],
        [0, 0.0025 * s],
      ],
      5,
      ...tip,
    );
  if (guard)
    for (const k of [-1, 1]) {
      const gx = x + k * 0.012 * s,
        gh = 0.014 * s,
        gz = z + 0.024 * s;
      wire(
        g,
        'mach',
        lv > 1
          ? [
              [gx, y - gh, z],
              [gx, y - gh, gz - 0.006 * s],
              [gx, y - gh + 0.004 * s, gz],
              [gx, y + gh - 0.004 * s, gz],
              [gx, y + gh, gz - 0.006 * s],
              [gx, y + gh, z],
            ]
          : [
              [gx, y - gh, z],
              [gx, y - gh * 0.8, gz],
              [gx, y + gh * 0.8, gz],
              [gx, y + gh, z],
            ],
        0.0026 * s,
        5,
        { up: X },
      );
    }
}

export function lamp(g, mat, x, y, z, r = 0.005, lv = 2) {
  if (g.gr) return g.gr('lamp', lamp, arguments);
  rev(
    g,
    'machD',
    [
      [r * 1.5, 0],
      [r * 1.4, r * 0.6],
      [r, r * 0.7],
    ],
    lv > 1 ? 10 : 6,
    x,
    y,
    z,
  );
  rev(
    g,
    mat,
    [
      [r, r * 0.5],
      [r * 0.8, r * 1.1],
      [0, r * 1.35],
    ],
    lv > 1 ? 10 : 6,
    x,
    y,
    z,
    { crease: 1.5 },
  );
}

export function knob(g, x, y, z, r = 0.02, h = 0.02, mat = 'plasticD', lv = 2) {
  if (g.gr) return g.gr('knob', knob, arguments);
  rev(
    g,
    mat,
    [
      [r * 1.2, 0],
      [r * 1.2, h * 0.15],
      [r, h * 0.25],
    ],
    lv > 1 ? 16 : 10,
    x,
    y,
    z,
  );
  if (lv > 1) knurl(g, mat, r, z + h * 0.25, z + h * 0.9, 12, r * 0.1, x, y);
  else
    rev(
      g,
      mat,
      [
        [r, h * 0.25],
        [r, h * 0.9],
      ],
      10,
      x,
      y,
      z,
    );
  rev(
    g,
    mat,
    [
      [r, h * 0.9],
      [r * 0.9, h],
      [0, h],
    ],
    lv > 1 ? 16 : 10,
    x,
    y,
    z,
  );
  g.at(M(T(x, y, z + h), RZ(R.r(-1.5, 1.5))), () => {
    g.plate(
      mat,
      [
        [-r * 0.28, -r * 0.85],
        [r * 0.28, -r * 0.85],
        [r * 0.2, r * 0.6],
        [0, r * 1.15],
        [-r * 0.2, r * 0.6],
      ],
      -0.002,
      h * 0.4,
      lv > 1 ? 0.0015 : 0,
    );
    flat(g, 'white', r * 0.14, r * 0.8, 0, r * 0.3, h * 0.4 + 0.0005);
  });
  if (lv > 2) {
    for (let i = 0; i <= 10; i++)
      g.at(M(T(x, y, z), RZ(lerp(-2.3, 2.3, i / 10))), () =>
        flat(g, 'dark', 0.0016, i % 5 ? 0.004 : 0.007, 0, r * 1.2 + 0.007, 0.0008),
      );
  }
}

export function guardCover(g, x, y, z, w = 0.03, h = 0.04, d = 0.016, mat = 'red', lv = 2) {
  if (g.gr) return g.gr('guardCover', guardCover, arguments);
  blk(g, 'dark', w * 1.3, h * 1.2, 0.003, x, y, z);
  g.at(M(T(x, y, z + 0.003), RY(PI / 2)), () =>
    g.plate(
      mat,
      [
        [0, -h / 2],
        [-d * 0.6, -h / 2],
        [-d, -h * 0.3],
        [-d, h * 0.35],
        [-d * 0.5, h / 2],
        [0, h / 2],
      ],
      -w / 2,
      w / 2,
      lv > 1 ? 0.002 : 0,
    ),
  );
  rod(g, 'mach', [x - w * 0.65, y + h / 2, z + 0.006], [x + w * 0.65, y + h / 2, z + 0.006], 0.003, 6);
  blk(g, mat, w * 0.6, 0.006, 0.004, x, y - h / 2 - 0.002, z + d * 0.45);
}

export function button(g, mat, w, h, x, y, z, d = 0.008) {
  if (g.gr) return g.gr('button', button, arguments);
  blk(g, 'dark', w + 0.006, h + 0.006, d * 0.45, x, y, z, 0.001);
  blk(g, mat, w * 0.92, h * 0.92, d, x, y, z, Math.min(0.002, w * 0.15));
}

export function bar(g, mat, L, w, h, x, y, z0) {
  if (g.gr) return g.gr('bar', bar, arguments);
  const c = Math.min(w, h) * 0.28,
    a = w / 2;
  const sec = [
    [-a + c, 0],
    [a - c, 0],
    [a, c],
    [a, h - c],
    [a - c, h],
    [-a + c, h],
    [-a, h - c],
    [-a, c],
  ];
  g.sweep(
    mat,
    [
      [x - L / 2, y, z0],
      [x + L / 2, y, z0],
    ],
    sec,
    { up: Z },
  );
}

export function pull(g, mat, a, b, off = 0.04, r = 0.006, lv = 2) {
  if (g.gr) return g.gr('pull', pull, arguments);
  const d = norm([b[0] - a[0], b[1] - a[1], 0]);
  r *= 1.3;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  g.at(M(T((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0), RZ(Math.atan2(d[1], d[0]))), () => {
    bar(g, mat, L + r * 2, r * 2.1, r * 1.8, 0, 0, off - r * 0.9);
    for (const s of [-1, 1]) blk(g, mat, r * 2, r * 2.1, off, (s * L) / 2, 0, 0);
  });
  for (const p of [a, b])
    g.at(M(T(p[0], p[1], 0), RZ(Math.atan2(d[1], d[0]))), () => {
      blk(g, mat, r * 4, r * 3.4, 0.006, 0, 0, 0, 0.002);
    });
}

export function bezel(g, mat, w, h, x, y, z, t = 0.008, d = 0.005, bev = 0) {
  if (g.gr) return g.gr('bezel', bezel, arguments);
  if (d >= 0.004 && !bev && !/web/.test(mat)) bev = Math.min(t, d) * 0.35;
  for (const s of [-1, 1]) {
    blk(g, mat, w + t * 2, t, d, x, y + s * (h / 2 + t / 2), z, bev);
    blk(g, mat, t, h, d, x + s * (w / 2 + t / 2), y, z, bev);
  }
}

export function grille(g, w, h, x, y, z, lv = 2, mat = 'grey') {
  if (g.gr) return g.gr('grille', grille, arguments);
  g.face('vent', [x - w / 2, y - h / 2, z + 0.004], X, Y, w, h);
  const t = 0.008;
  bezel(g, mat, w, h, x, y, z, t, 0.007, 0.002);
  if (lv > 1) {
    const span = Math.max(h - 0.03, 0.01),
      n = Math.max(Math.round(span / 0.014), 1),
      p = span / n,
      x0 = x - w / 2 + 0.017,
      x1 = x + w / 2 - 0.017;
    g.use('vent', w, h, R());
    for (let i = 0; i < n; i++) {
      const v0 = 0.015 + (i + 0.05) * p,
        v1 = 0.015 + (i + 0.45) * p,
        y0 = y - h / 2 + v0,
        y1 = y - h / 2 + v1;
      q4(
        g,
        [x0, y0, z + 0.007],
        [x1, y0, z + 0.007],
        [x1, y1, z + 0.0042],
        [x0, y1, z + 0.0042],
        norm([0, 0.1, 1]),
        X,
        [
          [0.017, v0],
          [w - 0.017, v0],
          [w - 0.017, v1],
          [0.017, v1],
        ],
      );
      q4(g, [x0, y0, z + 0.004], [x1, y0, z + 0.004], [x1, y0, z + 0.007], [x0, y0, z + 0.007], [0, -1, 0], X, [
        [0.017, v0],
        [w - 0.017, v0],
        [w - 0.017, v0],
        [0.017, v0],
      ]);
    }
  }
}

export function paddleLatch(g, x, y, z, lv = 2) {
  const w = 0.056,
    h = 0.086;
  flat(g, 'dark', w, h, x, y, z + 0.001);
  bezel(g, 'mach', w - 0.012, h - 0.012, x, y, z, 0.006, 0.004, lv > 1 ? 0.0015 : 0);
  g.at(M(T(x, y + 0.03, z + 0.004), RX(-0.08)), () => {
    blk(g, 'mach', w - 0.02, 0.05, 0.006, 0, -0.025, 0, lv > 1 ? 0.002 : 0);
    flat(g, 'dark', 0.018, 0.008, 0, -0.016, 0.0065);
    blk(g, 'machD', 0.014, 0.005, 0.002, 0, -0.016, 0.006);
  });
  rod(
    g,
    'machD',
    [x - w / 2 + 0.006, y + 0.032, z + 0.006],
    [x + w / 2 - 0.006, y + 0.032, z + 0.006],
    0.003,
    6,
    false,
  );
  if (lv > 1) for (const s of [-1, 1]) screw(g, x + s * 0.016, y + h / 2 + 0.008, z, 0.003, 'mach', 1);
}

export function hinge(g, x, y, z, L = 0.07, lv = 2) {
  const n = lv > 1 ? 5 : 3,
    k = L / n;
  for (let i = 0; i < n; i++)
    rod(
      g,
      i % 2 ? 'machD' : 'mach',
      [x - L / 2 + i * k + 0.0005, y, z + 0.004],
      [x - L / 2 + (i + 1) * k - 0.0005, y, z + 0.004],
      0.006,
      lv > 1 ? 8 : 6,
      i === 0 || i === n - 1,
    );
  blk(g, 'mach', L, 0.022, 0.0025, x, y + 0.014, z, lv > 1 ? 0.001 : 0);
  if (lv > 1) for (const s of [-1, 1]) screw(g, x + s * L * 0.3, y + 0.016, z + 0.0025, 0.003, 'machD', 1);
}

export function gaugeRim(g, r, z, lv = 2) {
  if (g.gr) return g.gr('gaugeRim', gaugeRim, arguments);
  rev(
    g,
    'chrome',
    [
      [r * 1.2, -0.006],
      [r * 1.22, 0.002],
      [r * 1.12, 0.006],
      [r * 0.98, 0.006],
      [r * 0.96, 0],
    ],
    lv > 1 ? 28 : 16,
    0,
    0,
    z,
  );
}

export function drawLatch(g, x, y, z, s = 1, mat = 'mach', lv = 2) {
  blk(g, 'machD', 0.03 * s, 0.03 * s, 0.004 * s, x, y - 0.02 * s, z);
  blk(g, 'machD', 0.026 * s, 0.014 * s, 0.006 * s, x, y + 0.03 * s, z);
  blk(g, mat, 0.022 * s, 0.05 * s, 0.007 * s, x, y - 0.025 * s, z + 0.004 * s, lv > 1 ? 0.002 : 0);
  wire(
    g,
    'chrome',
    [
      [x - 0.009 * s, y - 0.015 * s, z + 0.01 * s],
      [x - 0.009 * s, y + 0.034 * s, z + 0.009 * s],
      [x + 0.009 * s, y + 0.034 * s, z + 0.009 * s],
      [x + 0.009 * s, y - 0.015 * s, z + 0.01 * s],
    ],
    0.0022 * s,
    4,
    { up: Z },
  );
}

export function farUnit(g, w, h, kind, iw, mat, dark) {
  const hh = Math.min(0.06, h * 0.3);
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.04);
    g.at(M(T(x, 0, 0), RZ(PI / 2)), () => {
      bar(g, 'mach', hh * 2 + 0.02, 0.022, 0.018, 0, 0, 0.034);
      for (const k of [-1, 1]) blk(g, 'mach', 0.02, 0.022, 0.036, k * hh, 0, 0);
    });
  }
  rim(g, mat, w, h, 0, 0, 0, 0.02, 0.01);
  if (kind === 1) {
    const sw = Math.min(iw, h * 1.6);
    rim(g, 'anod', sw + 0.024, sw / 2 + 0.024, 0, 0, 0, 0.012, 0.01);
  } else if (kind === 2) {
    rim(g, dark ? 'machD' : 'anod', iw * 0.6 + 0.01, h * 0.6 + 0.01, -iw * 0.15, 0, 0, 0.016, 0.012);
    blk(g, 'red', 0.036, 0.048, 0.024, iw * 0.35, -h * 0.22, 0, 0.005);
  } else if (kind === 3) {
    const sw = Math.min(iw * 0.8, h * 1.2);
    rim(g, 'machD', sw + 0.03, sw / 1.6 + 0.03, 0, 0, 0.012, 0.015, 0.01);
  }
}

export function rim(g, mat, w, h, x, y, z, t, d, seed) {
  if (g.gr) return g.gr('rim', rim, arguments);
  g.use(mat, w, h, seed ?? R());
  const a = w / 2,
    b = h / 2,
    C = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
  const ring = [
    [0, 0],
    [t * 0.35, d],
    [t * 0.65, d],
    [t, 0],
  ];
  for (let i = 0; i < 4; i++) {
    const A = C[i],
      B = C[(i + 1) % 4],
      ox = (A[0] + B[0]) / 2,
      oy = (A[1] + B[1]) / 2,
      tx = (B[0] - A[0]) / 2,
      ty = (B[1] - A[1]) / 2,
      base = g.nv;
    for (let k = 0; k < 4; k++) {
      const [e, zz] = ring[k],
        sl = k < 2 ? 1.1 : -1.1,
        nx = ox * sl,
        ny = oy * sl;
      for (const c of [A, B]) {
        const px = c[0] * (a - e),
          py = c[1] * (b - e);
        g.v(x + px, y + py, z + zz, nx, ny, 0.6, px + a, py + b, tx, ty, 0);
      }
    }
    for (let k = 0; k < 3; k++) {
      const q = base + k * 2;
      g.quad(q, q + 1, q + 3, q + 2);
    }
  }
}

export function rib(g, mat, w, h, d, x, y, z, seed) {
  if (g.gr) return g.gr('rib', rib, arguments);
  blk(g, mat, w, h, d, x, y, z, Math.min(w, h, d) * 0.4, seed);
}

function resample(P, step) {
  const L = [0];
  for (let i = 1; i < P.length; i++) L.push(L[i - 1] + dist(P[i], P[i - 1]));
  const tot = L[L.length - 1],
    n = Math.max(2, Math.ceil(tot / step)),
    out = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const s = (tot * i) / n;
    while (j < P.length - 2 && L[j + 1] < s) j++;
    out.push(lerp3(P[j], P[j + 1], clamp((s - L[j]) / (L[j + 1] - L[j] || 1))));
  }
  return { pts: out, tot, ds: tot / n };
}

export function band(g, mat, hw, hh, cy, w, th, seg, a0 = 0, a1 = TAU, seed) {
  if (g.gr) return g.gr('band', band, arguments);
  const circ = PI * (hw + hh);
  g.use(mat, circ, w, seed ?? R());
  const base = g.nv,
    prof =
      th > 0
        ? [
            [-w / 2, -th],
            [-w / 2 + th * 0.6, 0],
            [w / 2 - th * 0.6, 0],
            [w / 2, -th],
          ]
        : [
            [-w / 2, 0],
            [w / 2, 0],
          ];
  for (let i = 0; i <= seg; i++) {
    const a = lerp(a0, a1, i / seg),
      c = Math.cos(a),
      s = Math.sin(a),
      nn = norm([0, s / hh, c / hw]);
    for (const [x, o] of prof) {
      const k = o < 0 ? Math.sign(x) * 0.8 : 0,
        m = norm([k, nn[1], nn[2]]);
      g.v(x, cy + s * (hh + o), c * (hw + o), m[0], m[1], m[2], (circ * i) / seg, x + w / 2, 0, c, -s);
    }
  }
  const W = prof.length;
  for (let i = 0; i < seg; i++)
    for (let k = 0; k < W - 1; k++) {
      const q = base + i * W + k;
      g.quad(q, q + 1, q + W + 1, q + W);
    }
}

export function loopClamp(g, hw, hh, cy, mat = 'anod', lv = 2) {
  if (g.gr) return g.gr('loopClamp', loopClamp, arguments);
  const seg = lv > 2 ? 16 : lv > 1 ? 10 : 6;
  band(g, 'rubberG', hw + 0.003, hh + 0.003, cy, 0.02, lv > 1 ? 0.002 : 0, seg);
  band(g, mat, hw + 0.005, hh + 0.005, cy, 0.013, lv > 2 ? 0.0015 : 0, seg, -0.3, PI + 0.3);
  g.at(RX(-PI / 2), () => {
    blk(g, mat, 0.016, hw * 2 + 0.036, 0.003, 0, 0, -0.001);
    for (const s of [-1, 1]) {
      blk(g, mat, 0.014, 0.004, Math.max(0.004, cy - hh * 0.3), 0, s * (hw + 0.003), 0);
      if (lv > 2) screw(g, 0, s * (hw + 0.011), 0.002, 0.004, 'mach', 2);
    }
  });
}

function spotTie(g, m, hw, hh, cy) {
  const ka = 1.2 + R.r(-0.3, 0.3),
    ky = cy + Math.sin(ka) * hh,
    kz = Math.cos(ka) * hw;
  for (const s of [-1, 1]) {
    const Q = [];
    for (let i = 0; i <= 14; i++) {
      const a = ka + (i / 14) * TAU,
        x = s * 0.0045 * Math.sin((i / 14) * PI);
      Q.push([x, cy + Math.sin(a) * hh, Math.cos(a) * hw]);
    }
    webbing(g, m, Q, 0.0035, (i, p) => norm([0, p[1] - cy, p[2]]), 0.0012, { lv: 1, crown: 0.0004 });
  }
  const n = [0, Math.sin(ka), Math.cos(ka)],
    t = [0, Math.cos(ka), -Math.sin(ka)],
    K = madd([0, ky, kz], n, 0.0015);
  wire(g, m, [madd(K, X, -0.003), K, madd(K, X, 0.003)], (u) => 0.0016 + 0.0012 * Math.sin(u * PI), 6);
  for (const s of [-1, 1])
    wire(
      g,
      m,
      [K, madd(madd(madd(K, t, s * 0.005), X, 0.002), n, 0.001), madd(madd(K, t, s * 0.009), X, 0.004)],
      0.0009,
      4,
    );
}

export function harness(g, P0, up, o) {
  if (g.gr) return g.gr('harness', harness, arguments);
  const { n, rad, mats, every, clampMat, lvAt, list } = o;
  const cols = Math.ceil(Math.sqrt(n * 1.6)),
    rows = Math.ceil(n / cols);
  const hw = cols * rad * 1.05,
    hh = Math.max(rad * 1.3, rows * rad * 0.95),
    cy = hh + rad * 0.1;
  const { pts: P, tot, ds } = resample(P0, 0.05);
  const fr = P.map((p, i) => {
    const t = norm(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]));
    const u = typeof up === 'function' ? up(p) : up;
    const s = norm(cross(t, u));
    return { t, s, u: cross(s, t) };
  });
  const pitch = clamp(rad * 11, 0.09, 0.16);
  const C = list.map((c) => ({ ...c }));
  const extraN = Math.round(n * 0.6);
  for (let k = 0; k < extraN; k++) {
    let m = R() < 0.06 ? R.pick(['cableO', 'cableB']) : R.pick(mats);
    if (m === 'cable' && k % 2) m = opt(g, 'braidD', m);
    C.push({ r: rad * R.r(0.35, 0.6), m });
  }
  C.sort((a, b) => b.r - a.r);
  C.forEach((c, k) => {
    const f = Math.sqrt((k + 0.5) / C.length),
      a = k * 2.39996;
    c.x = Math.cos(a) * f * Math.max(0, hw - c.r * 0.8);
    c.y = Math.sin(a) * f * Math.max(0, hh - c.r * 0.8);
    c.ph = R() * 6;
    c.w = R.r(0.4, 1.3);
    c.tw = R.r(-1, 1);
  });
  const lv = [];
  for (let i = 0; i < P.length; i++) lv.push(i % 3 ? lv[i - 1] : lvAt(P[i]));
  const ties = [];
  for (let s = pitch * R.r(0.5, 1); s < tot - 0.03; s += pitch * R.r(0.75, 1.35)) ties.push(s);
  const pinchA = P.map((p, i) => {
    const s = i * ds;
    let dm = 1;
    for (const t of ties) {
      const q = Math.abs(t - s);
      if (q < dm) dm = q;
      if (t > s) break;
    }
    return 0.88 + 0.16 * sstep(0, pitch * 0.5, dm);
  });
  let i0 = 0;
  while (i0 < P.length - 1) {
    let i1 = i0 + 1;
    while (i1 < P.length - 1 && lv[i1] === lv[i0]) i1++;
    const L = lv[i0],
      stride = [8, 5, 3, 1][L],
      idx = [];
    for (let i = i0; i < i1; i += stride) idx.push(i);
    idx.push(i1);
    C.forEach((c, k) => {
      if (k >= [n, n, n + 1, 99][L]) return;
      const path = idx.map((i) => {
        const s = i * ds,
          q = pinchA[i],
          wob = (q - 0.88) * rad * 4,
          a = Math.sin(s * 2.2 * c.w + c.ph) * 0.5 * c.tw,
          ca = Math.cos(a),
          sa = Math.sin(a);
        const nx = c.x / hw,
          ny = c.y / hh,
          X2 = (nx * ca - ny * sa) * hw,
          Y2 = (nx * sa + ny * ca) * hh;
        return madd(
          madd(P[i], fr[i].s, X2 * q + Math.sin(s * 9 * c.w + c.ph) * wob),
          fr[i].u,
          cy + Y2 * q + Math.cos(s * 7 * c.w + c.ph) * wob * 0.6,
        );
      });
      wire(
        g,
        c.m,
        path,
        L < 2 ? c.r * 1.12 : c.r,
        L > 2 ? (c.r > rad * 0.7 ? 7 : 5) : L > 1 ? (c.r > rad * 0.9 ? 6 : 5) : 4,
        { seed: c.seed, up: fr[i0].u },
      );
    });
    i0 = i1;
  }
  const at = (s) => {
    const f = clamp(s / ds, 0, P.length - 1.001),
      i = Math.floor(f);
    return { p: lerp3(P[i], P[i + 1], f - i), f: fr[i], lv: lv[i] };
  };
  const lace = cord(g, R() < 0.4);
  if (g.grInfo) g.grInfo({ P, fr, C, ties, pinchA, hw, hh, cy, ds, tot, pitch, n, rad, lace });
  const clamps = o.clamps || [];
  for (const s of clamps) {
    const q = at(s);
    g.at(basis(q.f.t, q.f.u, q.f.s, q.p), () => loopClamp(g, hw, hh, cy, clampMat, q.lv));
  }
  if (lv.includes(3)) {
    let Q = [];
    for (let i = 0; i < P.length; i++) {
      if (lv[i] > 2) Q.push(madd(P[i], fr[i].u, cy + hh * pinchA[i] + 0.002));
      else {
        if (Q.length > 1) wire(g, lace, Q, 0.0012, 4);
        Q = [];
      }
    }
    if (Q.length > 1) wire(g, lace, Q, 0.0012, 4);
  }
  let k = 0;
  for (const s of ties) {
    k++;
    if (clamps.some((c) => Math.abs(c - s) < 0.04)) continue;
    const q = at(s);
    if (!q.lv || (q.lv < 2 && k % 2)) continue;
    g.at(basis(q.f.t, q.f.u, q.f.s, q.p), () => {
      if (k % 9 === 4) {
        band(g, 'plastic', hw * 1.02, hh * 1.04, cy, 0.035, 0.001, q.lv > 1 ? 10 : 8);
        band(g, 'dark', hw * 1.02 + 0.0006, hh * 1.04 + 0.0006, cy, 0.004, 0, 8, 0.6, 2.5);
      } else {
        if (q.lv > 2) spotTie(g, lace, hw * 0.9 + 0.0015, hh * 0.92 + 0.0015, cy);
        else {
          band(g, lace, hw * 0.92 + 0.002, hh * 0.94 + 0.002, cy, 0.006, 0, q.lv > 1 ? 8 : 6);
          if (q.lv > 1) g.box(lace, 0.008, 0.005, 0.008, 0, cy + hh * 0.95 + 0.003, 0, 0);
        }
      }
    });
  }
}

export function jumper(g, mat, path, r, lv = 2, seed) {
  if (g.gr) return g.gr('jumper', jumper, arguments);
  const { pts: P, ds } = resample(path, lv > 1 ? 0.04 : 0.07);
  const one =
    mat === 'cableW' || mat === 'braidW' ? opt(g, 'harness', null) : mat === 'cable' ? opt(g, 'harnessD', null) : null;
  if (one && lv < 3) {
    wire(g, one, P, r, lv > 1 ? 8 : 6, { seed });
    return;
  }
  const F = [];
  let u = perp(norm(sub(P[1], P[0])));
  P.forEach((p, i) => {
    const t = norm(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]));
    const s = norm(cross(t, u));
    u = cross(s, t);
    F.push({ t, s, u });
  });
  const alt = mat === 'cable' ? 'cableG' : mat === 'cableG' ? 'cable' : 'cableG';
  const set = [
    [r * 0.62, 0.38, mat],
    [r * 0.45, 0.55, mat],
    [r * 0.36, 0.64, alt],
    [r * 0.3, 0.7, mat],
  ];
  const ang = [0, 2.2, 3.6, 4.9];
  set.forEach(([cr, off, m], k) =>
    wire(
      g,
      m,
      P.map((p, i) => {
        const a = ang[k] + i * ds * 5;
        return madd(madd(p, F[i].s, Math.cos(a) * off * r), F[i].u, Math.sin(a) * off * r);
      }),
      cr,
      lv > 1 ? 6 : 5,
      { seed: k === 2 ? undefined : seed },
    ),
  );
  const step = Math.max(2, Math.round(0.1 / ds));
  for (let i = 1; i < P.length - 1; i += step)
    g.at(basis(F[i].t, F[i].u, F[i].s, P[i]), () => band(g, cord(g), r * 1.05, r * 1.05, 0, 0.005, 0, 8));
}

export function pipeClamp(g, r, lv = 2, mat = 'anod') {
  g.lathe(
    'rubberG',
    [
      [r, -0.014],
      [r * 1.18 + 0.002, -0.014],
      [r * 1.18 + 0.002, 0.014],
      [r, 0.014],
    ],
    lv > 1 ? 14 : 10,
    { exact: true },
  );
  g.lathe(
    mat,
    [
      [r * 1.18 + 0.002, -0.01],
      [r * 1.3 + 0.003, -0.01],
      [r * 1.3 + 0.003, 0.01],
      [r * 1.18 + 0.002, 0.01],
    ],
    lv > 1 ? 14 : 10,
    { exact: true },
  );
  const e = r * 1.3 + 0.003;
  g.box(mat, 0.016, 0.02, 0.008, e + 0.006, 0, 0, 0);
  g.at(M(T(e + 0.008, 0, 0.004)), () => prism(g, 'mach', 0.0045, 0, 0.004, 6));
}

export function union(g, r, mat = 'mach', lv = 2) {
  g.at(RX(-PI / 2), () => {
    rev(
      g,
      mat,
      [
        [r, -0.04],
        [r * 1.15, -0.035],
        [r * 1.15, 0.035],
        [r, 0.04],
      ],
      10,
    );
    prism(g, mat, r * 1.5, -0.008, 0.008, 6);
    rev(
      g,
      mat,
      [
        [r * 1.1, -0.008],
        [r * 1.5, -0.008],
      ],
      6,
    );
    for (const s of [-1, 1]) {
      const z0 = s > 0 ? 0.012 : -0.03;
      prism(g, mat, r * 1.4, z0, z0 + 0.018, 6, 0, 0, 0.5);
      rev(
        g,
        mat,
        [
          [r * 1.1, z0],
          [r * 1.4, z0],
        ],
        6,
      );
    }
  });
}

export function oval(g, v0, path, up, ks, ku) {
  const F = frames(path, up),
    W = path.map((p) => xp(g.m, p)),
    S = F.b.map((b) => xd(g.m, b)),
    U = F.n.map((n) => xd(g.m, n)),
    f = g.f;
  let j = 0;
  for (let i = v0; i < g.nv; i++) {
    const o = i * 16,
      p = [f[o], f[o + 1], f[o + 2]];
    let best = 1e9;
    for (let k = 0; k < W.length; k++) {
      const q = dist(W[k], p);
      if (q < best) {
        best = q;
        j = k;
      }
    }
    const d = sub(p, W[j]),
      a = dot(d, S[j]),
      b = dot(d, U[j]),
      q = madd(madd(p, S[j], a * (ks - 1)), U[j], b * (ku - 1));
    const n = [f[o + 3], f[o + 4], f[o + 5]],
      na = dot(n, S[j]),
      nb = dot(n, U[j]),
      m = norm(madd(madd(n, S[j], na / ks - na), U[j], nb / ku - nb));
    f[o] = q[0];
    f[o + 1] = q[1];
    f[o + 2] = q[2];
    f[o + 3] = m[0];
    f[o + 4] = m[1];
    f[o + 5] = m[2];
  }
}

export function pillow(u, v) {
  const p = (u + v) / 0.2,
    q = (u - v) / 0.2,
    a = (p - Math.floor(p) - 0.5) * 2,
    b = (q - Math.floor(q) - 0.5) * 2;
  return Math.sqrt(Math.max(0, (1 - a * a) * (1 - b * b)));
}

export function lattice(L, step, off = 0) {
  const out = [0];
  for (let x = Math.ceil(off / step + 0.4) * step - off; x < L - step * 0.4; x += step) out.push(x);
  out.push(L);
  return out;
}

export function quiltGrid(g, mat, U, V, fn, o = {}) {
  const nu = U.length - 1,
    nv = V.length - 1,
    i0 = g.ni;
  g.grid(
    mat,
    nu,
    nv,
    (i, j) => {
      const r = fn(U[i], V[j]);
      return [r[0], r[1], r[2], U[i] + (o.u0 || 0), V[j] + (o.v0 || 0), r[3], r[4]];
    },
    o,
  );
  const I = g.idx;
  let t = i0;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++, t += 6) {
      const cu = (U[i] + U[i + 1]) / 2 + (o.u0 || 0),
        cv = (V[j] + V[j + 1]) / 2 + (o.v0 || 0);
      const a = (cu + cv) / 0.1,
        b = (cu - cv) / 0.1;
      if (Math.abs(a - Math.round(a)) < Math.abs(b - Math.round(b))) {
        const A = I[t],
          Bq = I[t + 1],
          C = I[t + 2],
          D = I[t + 5];
        I[t] = A;
        I[t + 1] = Bq;
        I[t + 2] = D;
        I[t + 3] = Bq;
        I[t + 4] = C;
        I[t + 5] = D;
      }
    }
}
