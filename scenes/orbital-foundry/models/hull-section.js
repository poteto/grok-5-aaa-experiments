//
//
import * as C from './core.js';
const { add, sub, mul, madd, dot, cross, len, dist, norm, mix, clamp, smooth, TAU } = C;

export const PARAMS = { marked: 1 };

//
function kit(b, q, age0) {
  const pick = (a, c, d) => [a, c, d][q],
    L0 = q === 0,
    L1 = q <= 1;
  const M = {
    shell: ['paint-white', { age: age0, contact: 0.08 }],
    grey: ['paint-grey', { age: age0, contact: 0.1 }],
    dark: ['paint-grey', { age: age0 + 0.1, contact: 0.2, tint: [0.3, 0.3, 0.32] }],
    black: ['paint-black', { age: age0 }],
    mark: ['paint-safety', { age: age0, contact: 0.1, tint: [0.95, 0.3, 0.42] }],
    safety: ['paint-safety', { age: age0, contact: 0.4 }],
    mach: ['anodised', { age: age0, contact: 0.3 }],
    bare: ['brushed', { age: age0 * 0.8, contact: 0.5 }],
    gold: ['anodised-gold', { age: age0, contact: 1 }],
    steel: ['steel', { age: age0 + 0.15, contact: 0.4 }],
    alloy: ['furnace-alloy', { age: 0.6, contact: 0.2 }],
    rad: ['radiator', { age: age0 }],
    cloth: ['mli-cloth', { age: age0 }],
    foil: ['mli-gold', { age: age0 }],
    silver: ['mli-silver', { age: age0 }],
  };
  const use = (k, name, f, o) => {
    const d = b.def;
    b.mat(M[k][0], { ...M[k][1], name, ...o });
    f();
    b.def = d;
  };
  const lodDo = (f) => {
    const oq = b.q,
      ol = b.lod;
    b.q = 1;
    b.lod = q;
    f();
    b.q = oq;
    b.lod = ol;
  };
  const rev = (prof, n = 24, o = {}) => {
    let p = prof;
    const f = p[0],
      l = p[p.length - 1];
    const closed = o.loop || (f[0] === l[0] && f[1] === l[1]);
    if (!closed) {
      if (f[0] > 0) p = [[0, f[1]], ...p];
      if (l[0] > 0) p = [...p, [0, l[1]]];
    }
    if (C.area2(p) < 0) p = p.slice().reverse();
    if (closed && (p[0][0] !== p[p.length - 1][0] || p[0][1] !== p[p.length - 1][1])) p = [...p, p[0]];
    lodDo(() => b.lathe(p, { n: pick(n, Math.max(6, n >> 1), 8), crease: 0.6, ...o }));
  };
  //
  const rod = (a, c, r0, r1 = r0, n = 10) =>
    b.along(a, c, (L) =>
      rev(
        [
          [r0, 0],
          [r1, L],
        ],
        n,
      ),
    );
  //
  const beam = (a, c, w, h, o = {}) => lodDo(() => b.girder(a, c, w, h, { kind: 'box', ...o }));
  const plate = (O, z0, z1, bv = 0.02, o = {}) => lodDo(() => b.extrude(O, z0, z1, { b: L0 ? bv : 0, nb: 1, ...o }));
  const rr = (w, h, r, n = pick(4, 2, 1)) => C.rrect(w, h, r, n);
  //
  const surf = (o, n, up, f) =>
    b.with(() => {
      b.frame(o, up, n);
      b.scale(1, 1, 0.85);
      f();
    });
  const onZ = (x, y, f) =>
    b.with(() => {
      b.frame([x, y, 0], [0, 0, 1], [0, 1, 0]);
      f();
    });
  const bolt = (p, n, r = 0.035) =>
    b.on(p, n, () =>
      rev(
        [
          [r, -0.01],
          [r, r * 0.6],
          [0, r * 0.9],
        ],
        6,
        { crease: 0.2 },
      ),
    );
  const hoop = (O, I, z0, z1) => b.hoop(O, I, z0, z1);
  return { b, q, L0, L1, pick, use, rev, rod, beam, plate, rr, surf, onZ, bolt, hoop, lodDo, M };
}

//
//
//
//
const COLLAR = {
  zo: 6,
  zi: -6,
  yt: 4,
  yb: -4,
  c: [
    [1.1, 0.92, 0.35],
    [0.95, 0.92, 0.35],
    [0.95, 0.92, 0.35],
    [1.0, 0.92, 0.35],
  ],
  cr: [0, 0, 0, 0],
};
const lerpS = (A, B, t) => ({
  zo: mix(A.zo, B.zo, t),
  zi: mix(A.zi, B.zi, t),
  yt: mix(A.yt, B.yt, t),
  yb: mix(A.yb, B.yb, t),
  c: A.c.map((c, i) => mix(c, B.c[i], t)),
  cr: mix(A.cr, B.cr, t),
});
//
const FORE = {
  zo: 5.62,
  zi: -5.68,
  yt: 3.66,
  yb: -3.84,
  c: [
    [2.5, 2.1, 0.55],
    [1.3, 1.15, 0.2],
    [1.1, 0.95, 0.5],
    [1.5, 1.25, 0.6],
  ],
  cr: [0.2, 0.14, 0.16, 0.04],
};
const AFT = {
  zo: 5.4,
  zi: -5.62,
  yt: 3.36,
  yb: -3.84,
  c: [
    [3.7, 3.0, 0.6],
    [1.6, 1.3, 0.2],
    [1.2, 1.0, 0.5],
    [2.1, 1.55, 0.6],
  ],
  cr: [0.22, 0.14, 0.16, 0.04],
};
const inner = { zo: 5.9, zi: -5.9, yt: 3.9, yb: -3.9, c: COLLAR.c, cr: [0, 0, 0, 0] };
function corner(S, i, t) {
  const sz = i === 0 || i === 3 ? 1 : -1,
    sy = i < 2 ? 1 : -1,
    [cz, cy, k] = S.c[i];
  const oz = sz > 0 ? S.zo : S.zi,
    oy = sy > 0 ? S.yt : S.yb;
  const a = ((i + t) * Math.PI) / 2,
    ca = Math.abs(Math.cos(a)),
    sa = Math.abs(Math.sin(a)),
    l = ca + sa;
  //
  const w = k * Math.sin(Math.PI * t) ** 0.5 * 0.6 + k * 0.4;
  const ex = mix(ca, ca / l, w),
    ey = mix(sa, sa / l, w);
  return [oz - sz * cz * (1 - ex), oy - sy * cy * (1 - ey)];
}
const FN = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
function secPt(S, u) {
  u = ((u % 8) + 8) % 8;
  const i = Math.floor(u),
    t = u - i;
  if (i & 1) return corner(S, i >> 1, t);
  const f = i >> 1,
    a = corner(S, (f + 3) & 3, 1),
    c = corner(S, f, 0),
    bulge = S.cr[f] * Math.sin(Math.PI * t);
  return [mix(a[0], c[0], t) + FN[f][0] * bulge, mix(a[1], c[1], t) + FN[f][1] * bulge];
}
function secN(S, u) {
  const e = 0.006,
    a = secPt(S, u - e),
    c = secPt(S, u + e),
    tz = c[0] - a[0],
    ty = c[1] - a[1],
    l = Math.hypot(tz, ty);
  return [ty / l, -tz / l];
}
let SEL = 0;
const segN = (q, i) =>
  SEL ? (SEL > 1 ? (i & 1 ? 5 : 4) : 2) : i & 1 ? [10, 4, 2][q] : i === 6 ? [3, 1, 1][q] : [7, 3, 1][q];
const ring = (S, x, off, q) => {
  const R = [];
  for (let i = 0; i < 8; i++) {
    const n = segN(q, i);
    for (let k = 0; k < n; k++) {
      const u = i + k / n,
        p = secPt(S, u),
        m = off ? secN(S, u) : [0, 0];
      R.push([x, p[1] + m[1] * off, p[0] + m[0] * off]);
    }
  }
  return R;
};
//
const endPlate = (K, S, x, off, dir) => {
  const a = ring(S, x, off, K.q),
    k = K.b;
  const b2 = a.map((p) => [x + dir * 0.004, p[1] * 0.01, p[2] * 0.01]);
  k.skin([a, b2], { wrapI: true, crease: 1, away: [x - dir * 5, 0, 0], noEdge: true });
  k.cap(b2, [dir, 0, 0], false);
};
//
const joint = (K, xa, dir) => {
  const A = ring(COLLAR, xa, -0.36, K.q),
    B = ring(shellAt(X0), xa + dir * 0.9, -0.3, K.q),
    fan = (R, x) => R.map((p) => [x, p[1] * 0.02, p[2] * 0.02]);
  K.b.loft([fan(A, xa - dir * 0.05), A, B, fan(B, xa + dir * 0.95)], { crease: 0.5 });
};
const X0 = -6.35,
  XT = -5.2,
  XF = 4.3,
  X1 = 6.15;
function shellAt(x) {
  let S = lerpS(AFT, FORE, clamp((x - XT) / (XF - XT)));
  if (x > XF) S = lerpS(S, inner, smooth(XF, X1, x));
  if (x < XT) {
    const t = clamp((XT - x) / (XT - X0)),
      d = 1 - Math.sqrt(1 - t * t * 0.92);
    S = { ...S, zo: S.zo - d * 1.0, zi: S.zi + d * 0.8, yt: S.yt - d * 0.3, yb: S.yb + d * 0.45 };
  }
  return S;
}
const sp = (x, u, off = 0) => {
  const S = shellAt(x),
    p = secPt(S, u),
    n = secN(S, u);
  return [x, p[1] + n[1] * off, p[0] + n[0] * off];
};
const sn = (x, u) => {
  const a = sub(sp(x + 0.05, u), sp(x - 0.05, u)),
    c = sub(sp(x, u + 0.01), sp(x, u - 0.01));
  return norm(cross(a, c));
};
//
function uOf(x, f, v) {
  const S = shellAt(x),
    ax = f & 1 ? 0 : 1,
    s = f * 2,
    a = secPt(S, s)[ax],
    c = secPt(S, s + 0.99999)[ax];
  return s + clamp((v - a) / (c - a), 0, 0.999);
}
const MID = lerpS(AFT, FORE, 0.5);
const segLen = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
  let l = 0;
  for (let k = 0; k < 16; k++) {
    const a = secPt(MID, i + k / 16),
      c = secPt(MID, i + (k + 1) / 16);
    l += Math.hypot(c[0] - a[0], c[1] - a[1]);
  }
  return l;
});
const uLen = (u) => segLen[((Math.floor(u) % 8) + 8) % 8];

//
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const keepIn = (p) => [p[0], clamp(p[1], -3.99, 3.99), clamp(p[2], -5.99, 5.99)];
//
const LATT = {};
function lattice(q) {
  const key = q + ':' + SEL;
  if (LATT[key]) return LATT[key];
  const L = [];
  for (let i = 0; i < 8; i++) {
    const n = q === 0 && !SEL ? (i & 1 ? (i === 1 ? 14 : 10) : i === 6 ? 4 : i === 0 ? 6 : 8) : segN(q, i);
    for (let k = 0; k < n; k++) L.push(i + k / n);
  }
  return (LATT[key] = L);
}
const snapU = (q, u) => {
  const L = lattice(q),
    w = Math.floor(u / 8) * 8,
    r = u - w;
  let best = w + 8,
    d = 8 - r;
  for (const l of L)
    if (Math.abs(l - r) < d) {
      d = Math.abs(l - r);
      best = w + l;
    }
  return best;
};
const latU = (q, ua, ub, trim = 1e-4) => {
  const L = lattice(q),
    out = [ua];
  for (let w = Math.floor(ua / 8) * 8; w < ub; w += 8)
    for (const l of L) {
      const u = w + l;
      if (u > ua + trim && u < ub - trim) out.push(u);
    }
  out.push(ub);
  return out;
};
const xCut = (q, xa, xb) => {
  const sib = SEL > 0,
    tail = (x) => {
      const n = sib ? [3, 2, 1][q] : [6, 3, 1][q];
      return Array.from({ length: n - 1 }, (_, i) => X0 + (XT - X0) * Math.pow((i + 1) / n, 1.6));
    };
  const fore = sib ? (q ? [] : [5.2]) : [[4.8, 5.22, 5.65], [5.2], []][q];
  return [xa, ...[...tail(), XT, XF, ...fore].filter((v) => v > xa + 0.04 && v < xb - 0.04), xb];
};
const SC = new Map();
const SH = (x) => {
  let s = SC.get(x);
  if (!s) {
    if (SC.size > 400) SC.clear();
    s = { S: shellAt(Math.min(x, X1)), c: new Map() };
    SC.set(x, s);
  }
  return s;
};
const spc = (x, u, o) => {
  const e = SH(x);
  let c = e.c.get(u);
  if (!c) {
    const p = secPt(e.S, u),
      n = secN(e.S, u);
    c = [p[1], p[0], n[1], n[0]];
    e.c.set(u, c);
  }
  return [x, c[0] + c[2] * o, c[1] + c[3] * o];
};
//
const girth = (a, c) => {
  let l = 0;
  for (let s = Math.floor(a); s < c; s++) l += Math.max(0, Math.min(c, s + 1) - Math.max(a, s)) * uLen(s);
  return l;
};
const adv = (u, d) => {
  for (let g = 0; g < 30; g++) {
    if (d >= 0) {
      const e = Math.floor(u + 1e-9) + 1,
        l = (e - u) * uLen(u + 1e-8);
      if (d <= l) return u + d / uLen(u + 1e-8);
      d -= l;
      u = e;
    } else {
      const e = Math.ceil(u - 1e-9) - 1,
        l = (u - e) * uLen(e);
      if (-d <= l) return u + d / uLen(e);
      d += l;
      u = e;
    }
  }
  return u;
};

//
function wplate(K, xa, xb, ua, ub, h = 0.06, o = {}) {
  const q = K.q;
  let X = o.xs || xCut(q, xa, xb),
    V = latU(q, ua, ub, o.edge ? 0.03 : 1e-4);
  const ex = o.edge || 0,
    ev = ex / uLen(ua + 0.01);
  if (ex) {
    X = [xa, xa + ex, ...X.slice(1, -1).filter((x) => x > xa + ex && x < xb - ex), xb - ex, xb];
    V = [ua, ua + ev, ...V.slice(1, -1).filter((v) => v > ua + ev && v < ub - ev), ub - ev, ub];
  }
  const G = V.map((v, j) =>
    X.map((x, i) =>
      keepIn(spc(x, v, ex && (i === 0 || j === 0 || i === X.length - 1 || j === V.length - 1) ? (o.foot ?? 0.04) : h)),
    ),
  );
  K.b.skin(G, { crease: ex ? 0.6 : 1, away: [(xa + xb) / 2, 0, 0], noEdge: !ex });
  if (o.plain !== false) K.b.cur.zone = 'plain'; //
}
//
function ribbon(K, run, w, o, rise = 0) {
  const b = K.b,
    n = run.length;
  if (n < 2) return;
  const P = run.map(([x, u]) => spc(x, u, o)),
    N = run.map(([x, u]) => norm(sub(spc(x, u, o + 1), spc(x, u, o))));
  let s = 0,
    prev = null;
  for (let i = 0; i < n; i++) {
    const d = norm(sub(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)])),
      t = norm(cross(d, N[i])),
      W = w * (rise ? 0.8 + 0.4 * hash(P[i][0] * 7 + P[i][1] * 13 + P[i][2]) : 1);
    if (i) s += dist(P[i], P[i - 1]);
    const A = keepIn(madd(P[i], t, W)),
      B = keepIn(madd(P[i], t, -W));
    const cur = rise
      ? [
          b._v(A, norm(madd(N[i], t, 0.7)), s, 0),
          b._v(keepIn(madd(P[i], N[i], rise)), N[i], s, W),
          b._v(B, norm(madd(N[i], t, -0.7)), s, 2 * W),
        ]
      : [b._v(A, N[i], s, 0), b._v(B, N[i], s, 2 * W)];
    if (prev)
      for (let k = 0; k < cur.length - 1; k++) {
        b._t(prev[k], cur[k], cur[k + 1]);
        b._t(prev[k], cur[k + 1], prev[k + 1]);
      }
    prev = cur;
  }
}
const hRun = (K, x, ua = 0, ub = 8) => latU(K.q, ua, ub).map((u) => [x, u]);
const lRun = (K, u, xa, xb) => xCut(K.q, xa, xb).map((x) => [x, u]);

//
//
const tilt = (x) =>
  x < XT
    ? (0.5 * (XT - x)) / (XT - X0)
    : x > XF && x < X1
      ? 0.22 * Math.sin((Math.PI * (x - XF)) / (X1 - XF)) * 0.9
      : 0.02;
function patch(K, xa, xb, ua, ub, h, o = {}) {
  const b = K.b,
    lo = o.lo ?? h - 0.03,
    bev = o.bev ?? 0,
    q = K.q;
  let X = xCut(q, xa, xb),
    V = latU(q, ua, ub, 0.02);
  if (o.mid) {
    X = [xa, ...X.slice(1, -1), xb];
    if (X.length === 2) X = [xa, (xa + xb) / 2, xb];
    if (V.length === 2) V = [ua, (ua + ub) / 2, ub];
  }
  const ev = bev / uLen((ua + ub) / 2),
    g = o.gap || 0,
    gv = g / uLen((ua + ub) / 2);
  const AX = bev
    ? [
        xa + g,
        xa + g + bev,
        ...X.slice(1, -1).filter((x) => x > xa + bev * 1.5 && x < xb - bev * 1.5),
        xb - g - bev,
        xb - g,
      ]
    : X;
  const AV = bev
    ? [
        ua + gv,
        ua + gv + ev,
        ...V.slice(1, -1).filter((v) => v > ua + ev * 1.5 && v < ub - ev * 1.5),
        ub - gv - ev,
        ub - gv,
      ]
    : V;
  let base = -1;
  const ni = AX.length,
    nj = AV.length;
  for (let j = 0; j < nj; j++) {
    const v = AV[j],
      L = girth(ua, v);
    for (let i = 0; i < ni; i++) {
      const x = AX[i],
        e = SH(x);
      spc(x, v, 0);
      const c = e.c.get(v),
        sl = -tilt(x);
      let n = norm([sl, c[2], c[3]]),
        z = h;
      if (o.puff && i > 0 && j > 0 && i < ni - 1 && j < nj - 1)
        z += o.puff * (bev ? 0.5 + hash(i * 3 + j * 7 + o.seed) * 0.5 : 1);
      if (bev) {
        const di = i === 0 ? -1 : i === ni - 1 ? 1 : i === 1 && o.puff ? -0.25 : i === ni - 2 && o.puff ? 0.25 : 0;
        const dj = j === 0 ? -1 : j === nj - 1 ? 1 : j === 1 && o.puff ? -0.25 : j === nj - 2 && o.puff ? 0.25 : 0;
        if (i === 0 || j === 0 || i === ni - 1 || j === nj - 1) z = lo;
        const k = o.soft ?? 0.8;
        n = norm([n[0] + di * k, n[1] + c[3] * dj * k, n[2] - c[2] * dj * k]);
      }
      const id = b._v(keepIn([x, c[0] + c[2] * z, c[1] + c[3] * z]), n, x, L + (o.uv || 0), 100);
      if (base < 0) base = id;
    }
  }
  for (let j = 0; j < nj - 1; j++)
    for (let i = 0; i < ni - 1; i++) {
      const A = base + j * ni + i,
        B = A + 1,
        D = A + ni,
        E = D + 1;
      b._t(A, B, E);
      b._t(A, E, D);
    }
}
const jaw = (x0, x1, u) => {
  if (x1 < X0 - 1 || x0 > -4.2) return false;
  const p = secPt(shellAt(-5), u);
  return Math.abs(p[0]) > 4.6 && p[1] > -2.0 && p[1] < 1.0;
};
//
const cells = (a, c, len, jit, r) => {
  const n = Math.max(1, Math.round((c - a) / len)),
    w = Array.from({ length: n }, () => 1 + (r() - 0.5) * jit),
    s = w.reduce((p, v) => p + v, 0),
    o = [a];
  let t = 0;
  for (const v of w) o.push(a + ((c - a) * (t += v)) / s);
  return o;
};

//
function buckets(K, name, batch) {
  const M = new Map();
  return {
    put(fin, tint, age, f) {
      const k = fin + tint.join();
      let e = M.get(k);
      if (!e) M.set(k, (e = { fin, tint, age, F: [] }));
      e.F.push(f);
    },
    done(plain, nb = 1) {
      let i = 0;
      for (const e of M.values())
        K.use(
          e.fin,
          name,
          () => {
            K.b._part(2);
            K.b.cur.batch = batch + (i++ % nb);
            if (plain) K.b.cur.zone = 'plain';
            for (const f of e.F) f();
          },
          { tint: e.tint, age: e.age, keep: e.fin === 'mark' },
        );
    },
  };
}

//
//
const LAYOUTS = [
  [
    [XT, 'quilt', 'cloth', 1.08, 0.015],
    [-2.3, 'quilt', 'cloth', 1.18, 0.01],
    [-2.0, 'band', 'shell', 0.9, 0],
    [0.8, 'quilt', 'cloth', 1.0, 0.035],
    [2.0, 'band2', 'shell', 0.9, 0],
    [XF, 'shield2', 'shell', 0.9, -0.01],
    [6.2, 'gore', 'shell', 0.8, 0.01],
  ],
  [
    [XT, 'weld', 'grey', 1.5, 0],
    [XF, 'shield', 'shell', 0.84, -0.01],
    [6.2, 'gore', 'grey', 1.7, 0],
  ],
  [
    [XT, 'weld', 'mach', 0.95, 0],
    [-0.6, 'quilt', 'cloth', 1.0, 0.04],
    [XF, 'weld', 'shell', 0.78, 0.02],
    [6.2, 'gore', 'grey', 1.5, 0],
  ],
  [
    [XT, 'weld', 'mach', 0.95, 0],
    [-3.4, 'weld', 'grey', 1.5, 0],
    [2.4, 'quilt', 'cloth', 0.98, 0.06],
    [6.2, 'shield', 'shell', 0.8, 0.01],
  ],
  [
    [XT, 'weld', 'bare', 0.8, 0],
    [1.2, 'weld', 'shell', 0.8, -0.01],
    [XF, 'quilt', 'cloth', 1.05, 0.02],
    [6.2, 'gore', 'shell', 0.7, 0],
  ],
];
function shellSkin(K, { marked, variant = 0 }) {
  const { use, q, b, L0, L1 } = K,
    hero = variant === 0,
    age = K.M.shell[1].age,
    r = C.rng(77 + variant * 31);
  const fine = L0 && !SEL,
    coarse = hero ? [1, 2.1, 4][q] : [1.25, 2.6, 5][q];
  const T = (v, w = 0) => [+(v * (1 + w)).toFixed(3), +v.toFixed(3), +(v * (1 - w)).toFixed(3)];
  const U = LAYOUTS[variant],
    joints = [],
    vis = (u) => {
      const m = ((u % 8) + 8) % 8;
      return hero || m > 7 || m < 3.2;
    };
  let xa = X0 + 0.03;
  U.forEach(([xb, style, fin, tv, warm], ui) => {
    const batch = 900 + variant * 30 + ui * 6,
      span = xb - xa;
    if (xa > XT && !style.startsWith('band') && !U[ui - 1][1].startsWith('band')) joints.push(xa);
    let style_ = style;
    const mark = marked && hero && style.startsWith('band');
    if (style.startsWith('band')) style_ = 'shield';
    if (style === 'shield2') style_ = 'shield';
    const F = mark ? 'mark' : fin,
      nm = mark ? 'livery-band' : '';
    const flatH = q === 2 ? 0.05 : 0.04;
    if (q === 2) {
      if (style_ === 'quilt')
        for (const [a, c] of [
          [7.5, 9.5],
          [9.5, 12],
          [12, 15.5],
        ])
          use(fin, 'quilt-blanket', () => wplate(K, xa, xb, a, c, 0.06, { plain: false }), {
            tint: T(tv * (a === 9.5 ? 0.93 : 1), warm),
          });
      else
        use(
          F,
          nm || 'hull',
          () => wplate(K, xa, xb, 0, 8, 0.05, { plain: false }),
          mark ? { keep: true } : { tint: T(tv, warm) },
        );
      xa = xb;
      return;
    }
    //
    if (style_ === 'quilt' || style_ === 'shield')
      use(
        mark ? 'mark' : fin,
        nm || 'skin-backing',
        () => wplate(K, xa, xb, 0, 8, flatH, { plain: fin !== 'cloth' }),
        mark ? { keep: true } : { tint: T(tv * (style_ === 'quilt' ? 0.6 : 0.5), warm), age: clamp(age + 0.3) },
      );
    const B = buckets(
      K,
      nm || (style_ === 'quilt' ? 'quilt-blanket' : style_ === 'shield' ? 'shield-panel' : 'hull-plate'),
      batch,
    );
    const tones = mark ? [1] : [0.93, 0.97, 1, 1, 1.04, 1.08];
    const pickT = (x, u) => {
      if (mark) return [K.M.mark[1].tint, age];
      //
      const m = ((u % 8) + 8) % 8,
        st = Math.sin(x * 1.3 + variant * 2) * Math.sin(m * 2.1 + 0.7 + variant) + (r() - 0.5) * 0.7;
      if (style_ === 'quilt' && st > 0.72) return [T(tv * 0.86, warm + 0.09), clamp(age + 0.45)];
      if (r() < 0.025 && style_ === 'quilt') return [T(tv * 1.14, -0.01), 0.05];
      return [T(tv * tones[Math.floor(r() * tones.length)], warm), clamp(age + 0.12)];
    };
    if (style_ === 'quilt') {
      //
      let u = 6.6 + ui * 0.13;
      const end = u + 8;
      while (u < end - 0.01) {
        const seen = hero ? u % 8 < 3.3 || u % 8 > 7.4 : vis(u),
          k = coarse * (seen ? 1 : 1.6);
        const rem = girth(u, end),
          w = (hero ? 0.62 : 0.85) * (0.8 + r() * 0.45) * k,
          v = rem - w < 0.5 * k ? end : adv(u, w);
        const cols = cells(xa + 0.02, xb - 0.02, (hero ? 1.0 : 1.3) * k, 0.7, r);
        for (let i = 0; i < cols.length - 1; i++) {
          const x0 = cols[i],
            x1 = cols[i + 1],
            u0 = u,
            um = (u + v) / 2,
            [tn, ag] = pickT((x0 + x1) / 2, um),
            low = hero && jaw(x0, x1, um),
            sd = r() * 99;
          const o = fine
            ? { bev: 0.05, gap: 0.012, lo: 0.05, puff: low ? 0.006 : 0.01 + 0.012 * r(), seed: sd, uv: sd, soft: 0.6 }
            : L0
              ? { bev: 0.06, gap: 0.025, lo: 0.04, soft: 0.6 }
              : hero
                ? { bev: 0.05, gap: 0.02, lo: 0.04 }
                : { gap: 0 };
          const m = ((um % 8) + 8) % 8,
            fo =
              (hero && ui === 3 && ((m > 1.55 && m < 1.85 && x0 < -0.6) || (m > 7.45 && m < 7.8 && x0 > -1.2))) ||
              (variant === 2 && m > 1.55 && m < 1.8 && x0 > -4.6);
          if (fo) {
            B.put('foil', T(sd % 1 > 0.5 ? 1 : 0.85), 0.3, () => patch(K, x0, x1, u0, v, 0.1, o));
            continue;
          }
          B.put(fin, tn, ag, () =>
            patch(
              K,
              x0,
              x1,
              u0,
              v,
              low ? (x0 < -5.1 ? 0.06 : 0.055) : (hero ? 0.085 : 0.09) + 0.01 * (sd % 1) * (low ? 0 : 1),
              o,
            ),
          );
        }
        u = v;
      }
      B.done(false, 3);
    } else if (style_ === 'shield') {
      const nx = Math.max(1, Math.round(span / ((mark ? 1.2 : 1.15) * (mark && q ? 3 : coarse)))),
        per = girth(0, 8),
        nv = Math.round(per / ((mark ? 2 : 1.35) * coarse)),
        step = per / nv,
        u0r = 0.02 + ui * 0.05;
      const us = Array.from({ length: nv + 1 }, (_, j) => adv(u0r, step * j));
      us[nv] = u0r + 8;
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nv; j++) {
          const x0 = xa + (span * i) / nx,
            x1 = xa + (span * (i + 1)) / nx,
            u = us[j],
            v = us[j + 1],
            [tn, ag] = pickT(x0, u);
          const o = { bev: fine ? 0.035 : 0.06, gap: fine ? 0.015 : 0.03, lo: 0.04 };
          if (!vis(u) || (SEL && q) || (mark && q)) {
            if (i === 0) B.put(F, mark ? tn : T(tv, warm), ag, () => patch(K, xa, xb, u, v, 0.07));
            continue;
          }
          B.put(F, tn, clamp(ag - 0.1), () => patch(K, x0, x1, u, v, 0.075, o));
        }
      B.done(fin !== 'cloth', 2);
    } else if (style_ === 'gore') {
      //
      const G = girth(0, 8),
        n = fine ? 28 : q ? 12 : 16,
        xm = mix(xa, xb, 0.45);
      for (let j = 0; j < n; j++) {
        const u = adv(7, (G * j) / n),
          v = j === n - 1 ? 15 : adv(7, (G * (j + 1)) / n);
        if (!vis(u)) continue;
        for (const [x0, x1] of L0
          ? [
              [xa, xm],
              [xm, xb],
            ]
          : [[xa, xb]]) {
          const [tn, ag] = pickT(x0, u);
          B.put(fin, tn, ag, () => patch(K, x0, x1, u, v, 0.075, { bev: 0.05, gap: 0.02, lo: 0.04 }));
        }
      }
      use(fin, 'skin-backing', () => wplate(K, xa, xb, 0, 8, 0.04), { tint: T(tv * 0.5, warm) });
      B.done(true, 2);
    } else {
      const cw = 1.4 * coarse;
      let u = 5.6 + ui * 0.3;
      const end = u + 8;
      while (u < end - 0.01) {
        const rem = girth(u, end),
          w = cw * (0.8 + r() * 0.5),
          v = rem - w < 0.8 * coarse ? end : adv(u, w);
        const C_ = xb - xa > 2 ? cells(xa, xb, 2.4 * coarse, 0.6, r) : [xa, xb];
        for (let i = 0; i < C_.length - 1; i++) {
          const [tn, ag] = pickT(C_[i], u),
            x0 = C_[i],
            x1 = C_[i + 1],
            u0 = u;
          B.put(fin, tn, ag, () =>
            patch(K, x0, x1, u0, v, 0.06, xa >= XT && (hero || vis(u0)) ? { bev: 0.03, gap: 0.015, lo: 0.03 } : {}),
          );
        }
        u = v;
      }
      if (xb - xa > 1.5)
        use('dark', 'skin-backing', () => wplate(K, xa, xb, 0, 8, 0.03, { plain: false }), { tint: [1, 1, 1.05] });
      B.done(true, 2);
    }
    xa = xb;
  });
  if (!L1) return;
  //
  if (joints.length)
    use(
      hero ? 'mach' : 'steel',
      'joint-strap',
      () => {
        b._part(2);
        for (const x of joints)
          if (x < XF || !hero) ribbon(K, hRun(K, x), hero ? 0.05 : 0.06, q ? 0.1 : 0.092, fine ? 0.015 : 0);
      },
      { tint: hero ? [0.85, 0.85, 0.88] : [1.4, 1.4, 1.4] },
    );
}

//
function sticks(K, list, n = 5, caps = 0) {
  const b = K.b;
  if (!list.length) return;
  b._part(2);
  for (const [a, c, r] of list) {
    const d = norm(sub(c, a)),
      t = C.perp(d, [0.3, 0.8, 0.5]),
      w = cross(d, t),
      L = dist(a, c);
    let s = -1;
    for (let e = 0; e < 2; e++)
      for (let i = 0; i < n; i++) {
        const an = (i / n) * TAU,
          m = add(mul(t, Math.cos(an)), mul(w, Math.sin(an)));
        const id = b._v(madd(e ? c : a, m, r), m, e * L, an * r, 0.01);
        if (s < 0) s = id;
      }
    for (let i = 0; i < n; i++) {
      const A = s + i,
        B = s + ((i + 1) % n);
      b._t(A, B, B + n);
      b._t(A, B + n, A + n);
    }
    if (caps) {
      const E = [];
      for (let i = 0; i < n; i++) {
        const an = (i / n) * TAU,
          m = add(mul(t, Math.cos(an)), mul(w, Math.sin(an)));
        E.push(b._v(madd(c, m, r), d, m[0] * r, m[1] * r, 0));
      }
      for (let i = 1; i < n - 1; i++) b._t(E[0], E[i], E[i + 1]);
    }
  }
}
//
function foilBox(K, w, h, d, seed = 1) {
  const b = K.b,
    q = K.q,
    n = q || K.sib ? 2 : 5,
    c = Math.min(0.08, w / 6, h / 6);
  const face = (f, o) => {
    const G = [];
    for (let i = 0; i <= n; i++) {
      const R = [];
      for (let j = 0; j <= n; j++) {
        const s = i / n,
          t = j / n,
          inr = i % n && j % n;
        R.push(
          f(
            s,
            t,
            inr
              ? 0.02 * Math.sin(s * Math.PI) * Math.sin(t * Math.PI) +
                  (q ? 0 : 0.018 * (hash(i * 7.1 + j * 3.3 + seed + o[0]) - 0.5))
              : 0,
          ),
        );
      }
      G.push(R);
    }
    b.skin(G, { crease: 3, away: [0, 0, d / 2] });
  };
  const hw = w / 2,
    hh = h / 2;
  face((s, t, e) => [mix(-hw + c, hw - c, s), mix(-hh + c, hh - c, t), d + e], [0]);
  for (const sg of [1, -1]) {
    b.skin(
      [
        [-hw + c, hw - c].map((x) => [x, sg * (hh - c), d]),
        [-hw + c * 0.4, hw - c * 0.4].map((x) => [x, sg * hh, d - c]),
        [-hw + c * 0.4, hw - c * 0.4].map((x) => [x, sg * hh, -0.2]),
      ],
      { crease: 3, away: [0, 0, d / 2] },
    );
    b.skin(
      [
        [-hh + c, hh - c].map((y) => [sg * (hw - c), y, d]),
        [-hh + c * 0.4, hh - c * 0.4].map((y) => [sg * hw, y, d - c]),
        [-hh + c * 0.4, hh - c * 0.4].map((y) => [sg * hw, y, -0.2]),
      ],
      { crease: 3, away: [0, 0, d / 2] },
    );
    for (const sy of [1, -1])
      b.skin(
        [
          [
            [sg * (hw - c), sy * (hh - c), d],
            [sg * (hw - c), sy * (hh - c), d - 0.001],
          ],
          [
            [sg * (hw - c * 0.4), sy * hh, d - c],
            [sg * hw, sy * (hh - c * 0.4), d - c],
          ],
          [
            [sg * (hw - c * 0.4), sy * hh, -0.2],
            [sg * hw, sy * (hh - c * 0.4), -0.2],
          ],
        ],
        { crease: 3, away: [0, 0, 0] },
      );
  }
}

//
function grappleFix(K, r = 0.3) {
  const { b, use, rev, onZ, L0, L1, rod } = K;
  onZ(0, 0, () => {
    use('mach', 'grapple-base', () =>
      rev(
        [
          [r, -0.06],
          [r, 0.03],
          [r * 0.8, 0.06],
          [r * 0.3, 0.08],
        ],
        20,
      ),
    );
    use(
      'bare',
      'grapple-pin',
      () =>
        rev(
          [
            [0.04, 0.05],
            [0.04, 0.2],
            [0.065, 0.21],
            [0.065, 0.24],
          ],
          10,
        ),
      { contact: 1, keep: true },
    );
    if (L1)
      use('black', 'grapple-target', () =>
        rev(
          [
            [r * 0.75, 0.064],
            [r * 0.75, 0.075],
          ],
          16,
        ),
      );
    if (L0)
      use('safety', 'grapple-cams', () =>
        b.radial(3, () => b.box([r * 0.6, 0.1, 0], [0.16, 0.08, 0.05], 0.01, { nb: 1 })),
      );
  });
}
//
const rivets = (K, list, r = 0.022, name = 'rivets') => {
  if (!K.L0 || !list.length) return;
  const { b } = K;
  K.use('steel', name, () => {
    b._part(0);
    for (const [p, n] of list) {
      const t = C.perp(n, [0.31, 0.77, 0.55]),
        w = cross(n, t),
        top = b._v(madd(p, n, r * 0.7), n, 0, 0),
        B = [];
      for (let i = 0; i < 4; i++) {
        const a = (i * TAU) / 4,
          d = add(mul(t, Math.cos(a)), mul(w, Math.sin(a)));
        B.push(b._v(madd(madd(p, d, r), n, -0.008), norm(add(d, n)), 0, r));
      }
      for (let i = 0; i < 4; i++) b._t(B[i], B[(i + 1) % 4], top);
    }
  });
};
const blk = (K, c, s) => K.b.box(c, s, 0);
const boltRing = (K, R, y, n, r = 0.03) =>
  rivets(
    K,
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU;
      return [
        [R * Math.cos(a), y, R * Math.sin(a)],
        [0, 1, 0],
      ];
    }),
    r,
  );

//
function crewHatch(K, name, door = 'shell') {
  const { b, use, plate, rr, hoop, rod } = K,
    F = rr(1.32, 2.3, 0.34, 3),
    I = rr(1.0, 1.98, 0.2, 3),
    fine = K.L0 && !K.sib;
  use('mach', 'hatch-coaming', () => hoop(F, I, -0.5, 0.12));
  use(door, name, () => plate(rr(1.02, 2.0, 0.21, 3), -0.4, 0.07, 0.015), { contact: 0.6 });
  use('mach', 'hatch-stiffener', () => {
    for (const y of [-0.3, 0.3]) blk(K, [0, y, 0.085], [0.62, 0.06, 0.04]);
  });
  use('steel', 'hatch-hinge', () => {
    for (const y of [-0.6, 0.6]) {
      rod([0.56, y - 0.12, 0.15], [0.56, y + 0.12, 0.15], 0.04, 0.04, 8);
      blk(K, [0.4, y, 0.11], [0.34, 0.08, 0.07]);
    }
  });
  use('safety', 'hatch-lever', () => blk(K, [-0.33, -0.05, 0.11], [0.05, 0.32, 0.08]));
  if (fine) {
    use('steel', 'hatch-dogs', () => {
      for (const y of [-0.7, 0.7]) blk(K, [-0.52, y, 0.13], [0.12, 0.07, 0.05]);
      for (const s of [1, -1]) blk(K, [0, s * 1.01, 0.13], [0.07, 0.12, 0.05]);
    });
    rivets(
      K,
      C.resample(rr(1.2, 2.18, 0.28, 6), 28).map(([x, y]) => [
        [x, y, 0.12],
        [0, 0, 1],
      ]),
      0.02,
    );
  }
}
//
function berthRing(K, h, hero) {
  const { b, use, rev, L0, L1, beam } = K,
    n = hero ? 64 : 40;
  use('dark', 'berth-barrel', () =>
    rev(
      [
        [1.75, -0.05],
        [1.75, h * 0.6],
      ],
      n,
    ),
  );
  use('mach', 'berth-flange', () =>
    rev(
      [
        [2.08, -0.05],
        [2.08, 0.08],
        [1.7, 0.1],
        [1.7, -0.05],
      ],
      n,
      { loop: true },
    ),
  );
  use(
    'bare',
    'berth-ring',
    () =>
      rev(
        [
          [1.95, h * 0.55],
          [1.98, h * 0.62],
          [1.98, h * 0.95],
          [1.95, h],
          [1.6, h],
          [1.6, h * 0.55],
        ],
        n,
        { loop: true },
      ),
    { contact: 0.4 },
  );
  use('grey', 'berth-hatch', () =>
    rev(
      L1
        ? [
            [1.62, 0],
            [1.62, h * 0.45],
            [1.2, h * 0.5],
            [1.18, h * 0.56],
            [0.6, h * 0.6],
          ]
        : [
            [1.62, 0],
            [1.62, h * 0.5],
          ],
      n,
    ),
  );
  if (!L1) return;
  boltRing(K, 2.02 - 0.04, 0.09, hero ? 40 : 24);
  boltRing(K, 1.79, h, hero ? 32 : 20, 0.025);
  if (L0)
    use('mach', 'berth-gusset', () =>
      b.radial(
        16,
        () =>
          b.loft(
            [-0.025, 0.025].map((z) => [
              [1.7, 0.08, z],
              [1.94, 0.08, z],
              [1.9, h * 0.58, z],
              [1.7, h * 0.58, z],
            ]),
            { crease: 0.4 },
          ),
        0.1,
      ),
    );
  b.radial(
    6,
    () => {
      use('dark', 'berth-latch', () => {
        K.plate(
          [
            [1.45, h],
            [1.58, h],
            [1.58, h * 0.7],
            [2.04, h * 0.7],
            [2.06, h + 0.05],
            [1.5, h + 0.07],
          ],
          -0.09,
          0.09,
          0,
        );
      });
      use('mach', 'latch-actuator', () =>
        b.at([2.1, 0, 0], () =>
          rev(
            [
              [0.07, 0.05],
              [0.07, h * 0.75],
            ],
            10,
          ),
        ),
      );
      if (hero) use('safety', 'latch-mark', () => blk(K, [1.86, h + 0.065, 0], [0.1, 0.02, 0.1]));
    },
    0.3,
  );
  b.radial(
    6,
    () =>
      b.at([1.36, 0, 0], () => {
        use('mach', 'utility-coupling', () => {
          for (const z of [-0.1, 0.1])
            b.at([0, 0, z], () =>
              rev(
                L0
                  ? [
                      [0.07, h * 0.4],
                      [0.07, h * 0.8],
                      [0.045, h * 0.85],
                    ]
                  : [
                      [0.07, h * 0.4],
                      [0.07, h * 0.85],
                    ],
                10,
              ),
            );
        });
      }),
    0.3 + TAU / 12,
  );
  use('mach', 'berth-hatch-ribs', () =>
    b.radial(8, () => beam([0.55, h * 0.62, 0], [1.15, h * 0.58, 0], 0.05, 0.06), 0.2),
  );
}
const LATCH_Z = [2.6, -3.0],
  LATCH_X = 5.5;
const SEAMS = [
  {
    points: [
      [7, 3, 6],
      [7, 1.5, 6],
      [7, 0, 6],
      [7, -1.5, 6],
      [7, -3, 6],
    ],
    normal: [0, 0, 1],
  },
  {
    points: [
      [7, 4, 4.5],
      [7, 4, 2.25],
      [7, 4, 0],
      [7, 4, -2.25],
      [7, 4, -4.5],
    ],
    normal: [0, 1, 0],
  },
  {
    points: [
      [7, 3, -6],
      [7, 1.5, -6],
      [7, 0, -6],
      [7, -1.5, -6],
      [7, -3, -6],
    ],
    normal: [0, 0, -1],
  },
  {
    points: [
      [7, -4, -4.5],
      [7, -4, -2.25],
      [7, -4, 0],
      [7, -4, 2.25],
      [7, -4, 4.5],
    ],
    normal: [0, -1, 0],
  },
];
const addSeams = (b, prefix) =>
  SEAMS.map((s, i) => {
    const socket = prefix + (i + 1);
    b.socket(socket, 'weld', s.points[2], s.normal, norm(sub(s.points[4], s.points[0])), 0.05);
    return { socket, points: s.points.map((p) => p.slice()), normal: s.normal.slice() };
  });

//
function collar(K, xm, dir, d, o = {}) {
  const { b, use, q, L0, L1, rev } = K;
  const R = (t, off) => ring(COLLAR, xm - dir * t, off, q);
  const land = Math.min(0.14, d * 0.4);
  //
  use(
    'steel',
    'weld-land',
    () => {
      b._part(0);
      b._closedLoop([R(0, -0.008), R(0.01, 0), R(land, 0), R(land, -0.45), R(0, -0.45)], { crease: 0.6 });
    },
    { contact: 0.3, tint: [1.25, 1.25, 1.3] },
  );
  //
  use('dark', 'mating-collar', () => {
    b._part(0);
    b._closedLoop(
      [
        R(land - 0.01, -0.05),
        R(land + 0.03, -0.05),
        R(land + 0.06, -0.012),
        R(d, -0.012),
        R(d, -0.12),
        R(d - 0.2, -0.5),
        R(land - 0.01, -0.5),
      ],
      { crease: 0.6 },
    );
  });
  //
  if (q < 2 && d > 0.6)
    use('mach', 'collar-root-flange', () => {
      b._part(0);
      b._closedLoop(
        [R(d - 0.1, -0.03), R(d - 0.1, -0.004), R(d - 0.02, -0.004), R(d + 0.06, -0.1), R(d - 0.05, -0.12)],
        { crease: 0.4 },
      );
    });
}

//
function module_(K, { marked, fitted, glow, variant = 0 }) {
  const V = variant;
  const { b, use, q, L0, L1, pick, rev, rod, beam, plate, rr, surf, hoop } = K;
  const age = K.M.shell[1].age,
    fine = L0 && !K.sib;
  shellSkin(K, { marked, variant });
  //
  if (L1)
    use(
      'mach',
      'load-ring',
      () => {
        b._part(0);
        const x = XT,
          r = (dx, o) => ring(shellAt(x + dx), x + dx, o, q);
        b._closedLoop([r(-0.2, 0), r(-0.12, 0.12), r(0.12, 0.12), r(0.2, 0)], { crease: 0.5 });
      },
      { tint: [0.8, 0.8, 0.82] },
    );
  //
  collar(K, 7, 1, 0.85);
  use('dark', 'collar-back', () => endPlate(K, COLLAR, 6.3, -0.38, -1));
  if (fitted) use('dark', 'interstage-bulkhead', () => endPlate(K, COLLAR, 6.8, -0.38, 1));
  if (!fitted) {
    const BX = 6.4;
    use('grey', 'fore-bulkhead', () => endPlate(K, COLLAR, BX, -0.38, 1));
    b.on([BX, 0, 0], [1, 0, 0], () => {
      berthRing(K, 0.42, true);
      use('mach', 'tow-boss', () =>
        rev(
          [
            [0.62, 0.2],
            [0.58, 0.3],
            [0.45, 0.33],
            [0.32, 0.62],
            [0.28, 0.72],
          ],
          28,
        ),
      );
      boltRing(K, 0.51, 0.32, 12, 0.028);
      if (L1)
        use('dark', 'tow-gusset', () =>
          b.radial(
            4,
            () =>
              plate(
                [
                  [0.3, 0.25],
                  [0.68, 0.22],
                  [0.36, 0.58],
                  [0.3, 0.58],
                ],
                -0.03,
                0.03,
                0,
              ),
            0.785,
          ),
        );
      use(
        'steel',
        'tow-pintle',
        () =>
          rev(
            [
              [0.2, 0.6],
              [0.16, 0.86],
              [0.24, 0.9],
              [0.24, 0.97],
              [0.18, 1.0],
            ],
            20,
          ),
        { contact: 1, keep: true },
      );
    });
    if (L1) {
      //
      const web = (y0, z0, y1, z1, d = 0.14) =>
        b.loft(
          [
            [y0, z0],
            [y1, z1],
          ].map(([y, z]) => {
            const l = Math.hypot(y1 - y0, z1 - z0),
              a = (-(z1 - z0) / l) * 0.035,
              c = ((y1 - y0) / l) * 0.035;
            return [
              [BX - 0.02, y + a, z + c],
              [BX + d, y + a * 0.6, z + c * 0.6],
              [BX + d, y - a * 0.6, z - c * 0.6],
              [BX - 0.02, y - a, z - c],
            ];
          }),
          { crease: 0.4 },
        );
      use('mach', 'bulkhead-web', () => {
        for (const y of [-2.3, 1.9]) for (const s of [1, -1]) web(y, s * 1.2, y, s * 5.45, 0.16);
        web(-1.35, 1.8, -1.35, 5.45, 0.12);
        web(1.25, 1.8, 1.25, 5.45, 0.12);
        web(0, -2.05, 0, -3.2, 0.16);
        for (const z of [-4.85, -2.75, 2.75, 4.85])
          web(Math.abs(z) > 4 ? -3.2 : -3.5, z, Math.abs(z) > 4 ? 3.2 : 3.5, z, 0.17);
        for (const s of [1, -1]) for (const z of [-1.1, 1.1]) web(s * 1.8, z, s * 3.55, z * 1.3);
        web(-2.3, -2.75, -1.2, -1.8, 0.12);
        web(1.9, -2.6, 1.2, -1.8, 0.12);
      });
      surf([BX + 0.15, -0.05, 3.8], [1, 0, 0], [0, 1, 0], () => crewHatch(K, 'transfer-hatch'));
      //
      use(
        'cloth',
        'bulkhead-blanket',
        () => {
          for (const [y0, y1, z0, z1] of [
            [-3.2, -2.4, 1.6, 4.5],
            [1.35, 1.8, 2.82, 4.78],
            [2.0, 3.3, 1.6, 4.6],
            [-2.2, -1.0, -4.78, -2.82],
            [2.0, 3.3, -4.6, -1.6],
          ]) {
            const n = L0 ? 4 : 2;
            b.skin(
              Array.from({ length: n + 1 }, (_, i) =>
                Array.from({ length: n + 1 }, (_, j) => [
                  BX + (i % n && j % n ? 0.09 + 0.02 * hash(i * 7 + j + y0) : 0),
                  mix(y0, y1, i / n),
                  mix(z0, z1, j / n),
                ]),
              ),
              { crease: 1.5, away: [BX - 2, (y0 + y1) / 2, (z0 + z1) / 2], noEdge: true },
            );
          }
        },
        { tint: [1.0, 0.94, 0.84] },
      );
      //
      use('dark', 'utility-manifold', () => blk(K, [BX + 0.2, 0.4, -3.8], [0.12, 1.5, 1.2]));
      use('bare', 'utility-coupling', () => {
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 2; j++)
            b.on([BX + 0.26, -0.05 + i * 0.45, -3.55 - j * 0.5], [1, 0, 0], () =>
              rev(
                [
                  [0.13, 0],
                  [0.13, 0.1],
                  [0.09, 0.12],
                  [0.09, 0.22],
                ],
                12,
              ),
            );
      });
      use('mach', 'utility-line', () => {
        for (const z of [-3.5, -3.7, -3.95, -4.1])
          b.tube(
            [
              [BX + 0.2, -0.3, z],
              [BX + 0.24, -1.2, z],
              [BX + 0.24, -1.7, z + (z < -4 ? 0.4 : 0.6)],
              [BX + 0.22, -1.8, -1.0],
            ],
            0.045,
            { n: pick(8, 6, 6) },
          );
      });
    }
  }
  //
  use('grey', 'aft-bulkhead', () => {
    {
      const L = lattice(q),
        rr_ = (x, o) => L.map((u) => spc(x, u, o));
      b.loft([rr_(X0 + 0.1, 0.075), rr_(X0 - 0.12, -0.04)], { crease: 0.6, caps: false });
    }
    endPlate(K, shellAt(X0), X0 - 0.12, -0.04, -1);
  });
  if (!fitted) {
    const TX = X0 - 0.12,
      T = TX + 7.6,
      tb = TX + 7;
    b.on([TX, 0, 0], [-1, 0, 0], () => {
      use('dark', 'thrust-collar', () =>
        rev(
          [
            [1.6, -0.05],
            [1.6, 0.1],
            [1.2, 0.3],
            [1.0, T - 0.2],
          ],
          56,
        ),
      );
      use('mach', 'thrust-ring', () =>
        rev(
          [
            [1.95, -0.05],
            [1.95, 0.14],
            [1.9, 0.16],
            [1.78, 0.16],
            [1.75, -0.05],
          ],
          56,
          { loop: true },
        ),
      );
      use('mach', 'push-pad-rim', () =>
        rev(
          [
            [1.0, T - 0.2],
            [1.22, T - 0.14],
            [1.25, T - 0.11],
            [1.25, T - 0.03],
            [1.22, T - 0.005],
            [0, T - 0.005],
          ],
          64,
        ),
      );
      use(
        'bare',
        'push-pad',
        () =>
          rev(
            [
              [1.1, T - 0.1],
              [1.1, T],
              [0, T],
            ],
            56,
          ),
        { contact: 0.8, keep: true },
      );
      if (L0) use('steel', 'rim-bolts', () => b.radial(24, () => blk(K, [1.17, T - 0.01, 0], [0.04, 0.02, 0.04])));
      if (L1)
        use(
          'dark',
          'collar-ribs',
          () =>
            b.radial(
              8,
              () =>
                plate(
                  [
                    [0.95, 0],
                    [1.75, 0],
                    [1.7, 0.14],
                    [1.1, T - 0.16],
                    [0.95, T - 0.16],
                  ],
                  -0.04,
                  0.04,
                  0,
                ),
              TAU / 16,
            ),
          { tint: [0.45, 0.45, 0.47] },
        );
      //
      b.radial(
        4,
        () => {
          const G = [
            [1.0, -0.05],
            [3.5, -0.05],
            [3.4, 0.1],
            [3.1, 0.34],
            [2.7, 0.36],
            [1.6, 0.62],
            [1.1, T - 0.18],
            [1.0, T - 0.18],
          ];
          use('mach', 'thrust-girder', () => {
            if (!L1) {
              plate(G, -0.12, 0.12, 0);
              return;
            }
            for (const s of [1, -1]) plate(G, s * 0.13 - 0.025, s * 0.13 + 0.025, 0);
            for (const r of L0 ? [1.8, 2.15, 2.5, 3.3] : [2.15]) blk(K, [r, 0.15, 0], [0.04, 0.32, 0.26]);
          });
          b.at([2.9, 0, 0], () => {
            use('dark', 'bearing-damper', () =>
              rev(
                [
                  [0.24, -0.05],
                  [0.22, 0.22],
                  [0.14, 0.26],
                  [0.14, tb - 0.08],
                ],
                16,
              ),
            );
            use('mach', 'bearing-carrier', () =>
              rev(
                [
                  [0.14, tb - 0.14],
                  [0.27, tb - 0.08],
                  [0.27, tb - 0.04],
                ],
                20,
              ),
            );
            use(
              'bare',
              'bearing-pad',
              () =>
                rev(
                  [
                    [0.23, tb - 0.05],
                    [0.23, tb - 0.01],
                    [0.21, tb],
                  ],
                  24,
                ),
              { contact: 1, keep: true },
            );
          });
        },
        Math.PI / 4,
      );
    });
    if (L1) {
      surf([TX, -0.3, 3.45], [-1, 0, 0], [0, 1, 0], () => {
        //
        use('mach', 'access-frame', () => plate(rr(1.0, 1.3, 0.12, 2), -0.1, 0.05, 0.01), { tint: [0.85, 0.85, 0.87] });
        use('grey', 'access-cover', () => plate(rr(0.86, 1.16, 0.08, 2), 0, 0.09, 0.015), {
          tint: [1.3, 1.3, 1.32],
          contact: 0.6,
        });
        if (L0)
          rivets(
            K,
            C.resample(rr(0.76, 1.06, 0.06, 3), 16).map(([x, y]) => [
              [x, y, 0.09],
              [0, 0, 1],
            ]),
            0.022,
          );
        use('steel', 'access-handle', () => {
          for (const x of [-0.25, 0.25]) blk(K, [x, 0.2, 0.14], [0.04, 0.3, 0.1]);
        });
        for (const [x, y, r] of [
          [-0.15, -1.05, 0.16],
          [0.25, -1.0, 0.09],
        ])
          K.onZ(x, y, () => {
            use('mach', 'umbilical-flange', () =>
              rev(
                [
                  [r * 1.5, -0.1],
                  [r * 1.5, 0.05],
                  [r, 0.06],
                  [r, 0.18],
                ],
                16,
              ),
            );
            use('dark', 'umbilical-cap', () =>
              rev(
                [
                  [r * 1.15, 0.18],
                  [r * 1.15, 0.23],
                ],
                16,
              ),
            );
          });
      });
      //
      for (const [[y0, z0], [y1, z1], r] of [
        [[0.4, -2.25], [-0.75, -4.35], 0.075],
        [[-0.05, -2.25], [-1.25, -4.05], 0.055],
      ]) {
        const path = [
          [TX - 0.02, y0, z0],
          [TX - 0.2, y0, z0 - 0.02],
          [TX - 0.26, y0, z0 - 0.18],
          [TX - 0.26, y0, -3.3],
          [TX - 0.26, y1 + 0.05, z1 + 0.2],
          [TX - 0.22, y1, z1 + 0.02],
          [TX - 0.02, y1, z1],
        ];
        use('mach', 'hose-port', () => {
          for (const [y, z] of [
            [y0, z0],
            [y1, z1],
          ])
            b.on([TX, y, z], [-1, 0, 0], () =>
              rev(
                [
                  [r * 2.5, -0.1],
                  [r * 2.5, 0.05],
                  [r * 1.6, 0.07],
                  [r * 1.6, 0.14],
                ],
                16,
              ),
            );
        });
        use('bare', 'coolant-hose', () => b.tube(path, r, { n: pick(10, 6, 6), smooth: pick(3, 2, 1) }));
      }
      if (L0) use('dark', 'hose-clamp', () => blk(K, [TX - 0.16, 0.17, -2.9], [0.36, 0.7, 0.06]));
      {
        //
        const RR = [],
          BR = [];
        for (const [y, z, dy, dz] of [
          [-2.1, 3.4, 0, 0.7],
          [0.7, 3.3, 0, 0.6],
          [2.2, 0.8, 0, 0.7],
          [-2.2, -0.6, 0, 0.8],
          [-2.25, 0.9, 0, 0.6],
          [0.4, -4.4, 0.6, 0],
          [-1.9, -4.2, 0, 0.6],
        ].filter((_, i) => L0 || i < 4)) {
          const a = [TX - 0.15, y, z - dz / 2],
            c = [TX - 0.15, y + dy, z + dz / 2];
          RR.push([a, c, 0.024]);
          BR.push([[TX, a[1], a[2]], a, 0.02], [[TX, c[1], c[2]], c, 0.02]);
        }
        use('gold', 'handrail', () => sticks(K, RR), { keep: true });
        if (L0)
          for (const [y, z] of [
            [0, 4.4],
            [0.4, 4.3],
            [2.8, -0.6],
            [-3.0, 1.2],
            [-3.0, -1.8],
            [2.75, -2.4],
            [-0.2, -4.8],
            [-2.6, 2.6],
            [1.2, -1.9],
          ])
            BR.push([[TX, y, z], [TX - 0.14, y, z], 0.07]);
        use('dark', 'bulkhead-bracket', () => sticks(K, BR, 6, 1));
      }
      //
      for (const [k, y0, y1, z0, z1] of [
        [0, 2.65, 2.98, -1.5, -0.1],
        [1, 2.65, 2.95, 0.1, 1.2],
        [0, 1.95, 2.45, -1.2, -0.1],
        [2, 1.95, 2.45, 0.1, 1.2],
        [1, -2.45, -1.95, -1.2, -0.1],
        [0, -2.45, -1.95, 0.1, 1.2],
        [2, -3.2, -2.65, -2.2, -0.1],
        [0, -3.2, -2.65, 0.1, 2.0],
        [1, -3.15, -2.4, 2.5, 3.0],
        [0, -1.0, -0.1, -3.2, -2.4],
        [2, -2.2, -1.1, -3.2, -2.3],
        [1, 0.1, 1.0, -3.2, -2.3],
        [0, -2.2, -0.2, -4.55, -3.4],
        [2, -0.8, 0.5, 4.02, 4.45],
        [1, -1.1, -0.98, 2.9, 4.0],
      ]) {
        if (!L0 && k) continue;
        const t = [1.12, 1.25, 1.0][k];
        use(
          'grey',
          'bulkhead-plate',
          () =>
            b.skin([[y0, y1].map((y) => [TX - 0.02, y, z0]), [y0, y1].map((y) => [TX - 0.02, y, z1])], {
              away: [TX + 1, y0, z0],
            }),
          { tint: [t, t, t * 0.98], age: 0.3 + k * 0.1 },
        );
      }
      //
      use(
        'mach',
        'aft-stiffener',
        () => {
          for (const s of [1, -1]) {
            beam([TX - 0.06, s * 1.9, 0], [TX - 0.06, s * (s > 0 ? 2.95 : 3.3), 0], 0.08, 0.2, { up: [-1, 0, 0] });
            beam([TX - 0.05, s * 2.55, -2.1], [TX - 0.05, s * 2.55, 1.6], 0.06, 0.14, { up: [-1, 0, 0] });
          }
          beam([TX - 0.06, 0, -1.95], [TX - 0.06, 0, -4.6], 0.08, 0.18, { up: [-1, 0, 0] });
          beam([TX - 0.05, 1.1, -3.3], [TX - 0.05, -2.2, -3.3], 0.06, 0.14, { up: [-1, 0, 0] });
        },
        { tint: [0.8, 0.8, 0.82] },
      );
      //
      const c0 = (a) => a * 0.5;
      use(
        'foil',
        'aft-blanket',
        () => {
          const n = L0 ? 6 : 2,
            P = (a, c) => [mix(1.0, 2.3, c), mix(-1.7, -3.9 + 0.6 * c, a) - 0.2];
          b.skin(
            Array.from({ length: n + 1 }, (_, i) =>
              Array.from({ length: n + 1 }, (_, j) => {
                const [y, z] = P(i / n, j / n);
                return [TX - (i % n && j % n ? 0.12 + 0.025 * hash(i * 9 + j) : 0), y + 0.15 * c0(i / n), z];
              }),
            ),
            { crease: 1.5, away: [TX + 2, 1.6, -3], noEdge: true },
          );
        },
        { age: 0.4 },
      );
    }
  }
  //
  const on = (x, u, f, off = 0.09, up = [0, 1, 0]) => surf(sp(x, u, off), sn(x, u), up, f);
  const stand = (x, u, f, off = 0.08) => b.on(sp(x, u, off), sn(x, u), f, [1, 0, 0]);
  //
  const nozzle = (x, u, r, hgt, nm = 'nozzle', cap = 'bare') =>
    stand(x, u, () => {
      use('mach', nm + '-doubler', () =>
        rev(
          fine
            ? [
                [r * 1.7, -0.12],
                [r * 1.7, 0.02],
                [r * 1.6, 0.035],
                [r, 0.035],
                [r, -0.12],
              ]
            : [
                [r * 1.6, -0.1],
                [r * 1.5, 0.03],
              ],
          20,
          fine ? { loop: true } : {},
        ),
      );
      use('mach', nm, () =>
        rev(
          [
            [r, 0],
            [r, hgt * 0.7],
            [r * 1.35, hgt * 0.72],
            [r * 1.35, hgt * 0.88],
          ],
          16,
        ),
      );
      use(cap, nm + '-cover', () =>
        rev(
          [
            [r * 1.35, hgt * 0.88],
            [r * 1.35, hgt],
          ],
          16,
        ),
      );
      if (fine && r > 0.12) boltRing(K, r * 1.18, hgt, 8, 0.022);
    });
  //
  const line = (pts, r, h, fin = 'bare', nm = 'service-line') => {
    const P = [sp(pts[0][0], pts[0][1], 0), ...pts.map(([x, u]) => keepIn(sp(x, u, 0.06 + h)))];
    const [xe, ue] = pts[pts.length - 1];
    P.push(sp(xe, ue, 0));
    use(fin, nm, () => b.tube(P, r, { n: fine ? 8 : 5, smooth: false }));
    if (fine)
      for (const [x, u] of [pts[0], pts[pts.length - 1]])
        stand(x, u, () =>
          use('mach', 'feedthrough', () =>
            rev(
              [
                [r * 2.2, -0.1],
                [r * 2.2, 0.06],
                [r * 1.4, 0.1],
              ],
              8,
            ),
          ),
        );
  };
  const clamps = (xa, xb, u0, u1, h) => {
    if (L1)
      use('dark', 'line-clamp', () => {
        for (let x = xa, i = 0; x < xb; x += 1.3 + 0.3 * (i++ % 2)) {
          const um = (u0 + u1) / 2,
            p = sp(x, um, 0.06 + h / 2),
            n = sn(x, um);
          b.on(p, n, () => blk(K, [0, 0, 0], [girth(u0, u1) + 0.16, h + 2 * 0.05, 0.06]), [1, 0, 0]);
        }
      });
  };
  //
  {
    const ports =
      V === 0
        ? [[3.75, 1.45, 0.26]]
        : V === 1
          ? [
              [-2.2, 1.3, 0.28],
              [1.2, 1.35, 0.28],
            ]
          : V === 2
            ? [[0.6, 1.3, 0.3]]
            : V === 3
              ? [[3.3, 1.35, 0.3]]
              : [
                  [-3.4, 1.28, 0.28],
                  [-2.6, 1.28, 0.28],
                  [-1.2, 1.3, 0.22],
                ];
    if (!L1) {
      const [x, u] = ports[0];
      b.with(() => {
        b.glass(glow);
        b.def.keep = true;
        b.def.name = 'viewport';
        wplate(K, x - 0.3, x + 0.9, u - 0.06, u + 0.06, 0.1, { plain: false });
      });
    } else
      for (const [x, u, r] of ports)
        stand(x, u, () => {
          use('mach', 'port-frame', () =>
            rev(
              fine
                ? [
                    [r + 0.14, -0.15],
                    [r + 0.14, 0.05],
                    [r + 0.1, 0.08],
                    [r + 0.01, 0.08],
                    [r - 0.02, 0.04],
                    [r - 0.02, -0.15],
                  ]
                : [
                    [r + 0.12, -0.12],
                    [r + 0.1, 0.06],
                  ],
              fine ? 24 : 12,
              fine ? { loop: true } : {},
            ),
          );
          b.with(() => {
            b.glass(glow);
            b.def.keep = true;
            b.def.name = 'viewport';
            rev(
              [
                [r + 0.01, 0],
                [r + 0.01, fine ? 0.05 : 0.075],
              ],
              fine ? 24 : 12,
            );
          });
          if (fine) boltRing(K, r + 0.06, 0.08, 12, 0.02);
        });
  }
  if (L1) {
    const rails = [],
      posts = [];
    //
    const rail = (x, u, L = 0.7, across = false, h = 0.1) => {
      const A = across ? [x, adv(u, -L / 2)] : [x - L / 2, u],
        B = across ? [x, adv(u, L / 2)] : [x + L / 2, u];
      const lim = (p) => [p[0], clamp(p[1], -3.96, 3.96), clamp(p[2], -5.96, 5.96)],
        a = lim(sp(A[0], A[1], 0.1 + h)),
        c = lim(sp(B[0], B[1], 0.1 + h));
      rails.push([a, c, 0.024]);
      posts.push([sp(A[0], A[1], 0.03), a, 0.022], [sp(B[0], B[1], 0.03), c, 0.022]);
    };
    const fbox = (x, u, w, h, d, fin = 'foil', seed = 1) =>
      surf(sp(x, u, 0.08), sn(x, u), [0, 1, 0.02], () => {
        use(fin, 'foil-cover', () => foilBox(K, w, h, d, seed), { age: 0.35 });
        if (fine)
          use(
            'cloth',
            'foil-tape',
            () => {
              for (const t of [-0.22, 0.25]) blk(K, [t * w, 0, d + 0.02], [0.06, h - 0.14, 0.03]);
            },
            { tint: [1.1, 1.05, 1] },
          );
      });
    const HX = [3.5, 3.3, 3.2, 0, 2.8][V];
    //
    if (V === 0)
      for (const f of [0, 2]) {
        const a = uOf(-5, f, -1.65),
          c = f ? uOf(-5, f, 0.55) : 1.04,
          lo = Math.min(a, c),
          hi = Math.max(a, c);
        use('mach', 'grip-doubler', () => wplate(K, -5.0, -4.4, lo, hi, 0.088, { edge: q ? 0 : 0.04, foot: 0.05 }), {
          tint: [0.95, 0.95, 0.98],
          contact: 1,
          age: 0.5,
        });
      }
    //
    if (V !== 3) {
      const hu = uOf(HX, 0, -0.55);
      if (L0)
        use(
          'mach',
          'hatch-doubler',
          () => wplate(K, HX - 0.85, HX + 0.85, adv(hu, -1.35), adv(hu, 1.3), 0.09, { edge: 0.05, foot: 0.05 }),
          { tint: [1.1, 1.1, 1.1] },
        );
      on(HX, hu, () => {
        b.scale(1, 1, 0.55);
        crewHatch(K, 'service-hatch', V ? 'grey' : 'shell');
      });
      rail(HX - 0.98, adv(hu, 0.3), 0.7, true);
      if (L0) rail(HX - 0.98, adv(hu, -0.6), 0.5, true);
      rail(HX, adv(hu, 1.45), 0.9);
    }
    if (V === 0) {
      //
      const r0 = 2.6,
        hC = 0.14;
      line(
        [
          [-4.6, r0],
          [-4.48, r0],
          [2.9, r0],
          [3.0, r0],
        ],
        0.05,
        hC,
        'bare',
        'coolant-line',
      );
      line(
        [
          [-4.3, adv(r0, 0.2)],
          [-4.2, adv(r0, 0.2)],
          [2.7, adv(r0, 0.2)],
          [2.8, adv(r0, 0.2)],
        ],
        0.04,
        hC,
        'bare',
        'coolant-line',
      );
      if (L0)
        line(
          [
            [-4.0, adv(r0, 0.37)],
            [-3.9, adv(r0, 0.37)],
            [2.5, adv(r0, 0.37)],
            [2.6, adv(r0, 0.37)],
          ],
          0.03,
          hC,
          'dark',
          'power-conduit',
        );
      clamps(-3.6, 2.6, r0, adv(r0, 0.37), hC - 0.03);
      //
      {
        const lu = uOf(-2, 0, -2.05),
          lv = adv(lu, 0.24);
        line(
          [
            [-3.9, lu],
            [-3.78, lu],
            [2.3, lu],
            [2.42, lu],
          ],
          0.065,
          0.18,
          'bare',
          'utility-run',
        );
        line(
          [
            [-3.6, lv],
            [-3.5, lv],
            [2.15, lv],
            [2.25, lv],
          ],
          0.055,
          0.18,
          'silver',
          'utility-return',
        );
        clamps(-3.1, 2.1, lu, lv, 0.16);
        fbox(-3.75, adv(lu, 0.7), 0.85, 0.55, 0.26, 'foil', 3);
        if (fine)
          use('dark', 'junction-gland', () =>
            sticks(
              K,
              [-3.95, -3.75, -3.55].map((x) => [sp(x, adv(lu, 0.45), 0.26), sp(x, lv, 0.26), 0.035]),
            ),
          );
        fbox(2.3, adv(lu, 0.12), 0.45, 0.6, 0.3, 'silver', 5);
        if (fine)
          on(
            -2.75,
            lu,
            () => {
              use('dark', 'isolation-valve', () => blk(K, [0, 0, 0.16], [0.26, 0.22, 0.2]));
              use('safety', 'valve-handle', () => blk(K, [0, 0.16, 0.22], [0.3, 0.04, 0.04]));
            },
            0.05,
          );
      }
      //
      stand(-3.55, 1.42, () => {
        use(
          'mach',
          'manway-doubler',
          () =>
            rev(
              [
                [0.62, -0.2],
                [0.62, 0.02],
                [0.6, 0.04],
              ],
              32,
            ),
          { tint: [0.95, 0.95, 0.97] },
        );
        use('mach', 'manway-flange', () =>
          rev(
            [
              [0.48, 0.02],
              [0.48, 0.1],
              [0.46, 0.12],
            ],
            32,
          ),
        );
        if (fine)
          use(
            'shell',
            'manway-cover',
            () =>
              rev(
                [
                  [0.37, 0.11],
                  [0.36, 0.14],
                  [0.22, 0.17],
                ],
                28,
              ),
            { tint: [0.85, 0.85, 0.85], contact: 0.5 },
          );
        boltRing(K, 0.415, 0.12, 16, 0.026);
        if (fine)
          use(
            'steel',
            'manway-davit',
            () => {
              rod([0.56, -0.05, 0], [0.56, 0.26, 0], 0.035, 0.035, 8);
              rod([0.56, 0.26, 0], [0, 0.26, 0], 0.03, 0.03, 8);
              rod([0, 0.26, 0], [0, 0.16, 0], 0.025, 0.025, 6);
            },
            { tint: [1.4, 1.4, 1.4] },
          );
      });
      //
      on(-2.7, 1.6, () => {
        use('silver', 'test-manifold', () => foilBox(K, 0.42, 0.76, 0.1, 8));
        if (fine)
          for (const [y, r] of [
            [-0.22, 0.07],
            [0.02, 0.07],
            [0.24, 0.05],
          ])
            K.onZ(0, y, () =>
              use(r < 0.06 ? 'safety' : 'bare', 'test-port', () =>
                rev(
                  [
                    [r, 0.1],
                    [r, 0.2],
                    [r * 0.7, 0.22],
                  ],
                  10,
                ),
              ),
            );
      });
      //
      fbox(-1.05, 1.2, 1.1, 0.62, 0.24, 'foil', 11);
      fbox(-0.05, 1.17, 0.55, 0.45, 0.18, 'silver', 12);
      fbox(-1.0, 2.3, 0.9, 0.6, 0.2, 'foil', 13);
      fbox(-1.2, 4.35, 1.0, 0.7, 0.12, 'foil', 14);
      if (fine)
        use('dark', 'cable-run', () =>
          sticks(K, [
            [sp(-0.55, 1.21, 0.25), sp(-0.25, 1.18, 0.22), 0.025],
            [sp(0.2, 1.17, 0.2), sp(0.55, 1.19, 0.14), 0.022],
            [sp(-1.1, 2.27, 0.2), sp(-1.2, 2.45, 0.16), 0.03],
            [sp(-1.2, 2.45, 0.16), sp(-1.25, 2.6, 0.18), 0.03],
          ]),
        );
      //
      const route = fine
        ? [
            [-3.0, 0.62],
            [-1.3, 0.7],
            [-0.4, 0.78],
            [0.45, 0.86],
            [-4.4, 1.45],
            [-3.5, 1.64],
            [-1.3, 1.42],
            [-0.3, 1.48],
            [-3.7, 1.2],
            [2.4, 1.5],
            [2.6, 1.72],
            [3.9, 1.7],
            [2.3, 2.2],
            [-0.9, 2.12],
            [-2.8, 2.3],
            [-4.5, 2.2],
            [2.35, 4.3],
            [-2.9, 4.4],
            [-0.2, 4.6],
            [-3.1, 1.88],
            [2.4, 0.02],
          ]
        : [
            [-3.0, 0.62],
            [-1.3, 0.7],
            [-0.3, 0.82],
            [-1.3, 1.42],
            [2.6, 1.72],
            [-0.9, 2.12],
            [-3.5, 1.64],
          ];
      for (const [x, u] of route) rail(x, u, 0.62, false, u > 2 && u < 3 ? 0.06 : 0.1);
      for (const u of fine ? [0.3, 0.75, 1.3, 1.62, 2.25, 4.5] : [0.3, 1.3, 1.62]) rail(4.75, u, 0.6, true, 0.09);
      if (fine) {
        //
        const S_ = [];
        for (const [x, u] of [
          [-4.3, 1.42],
          [-4.3, 1.5],
          [-1.8, 1.17],
          [-1.8, 1.24],
          [2.3, 1.08],
          [2.3, 1.16],
          [0.5, 1.7],
          [0.5, 1.78],
          [2.4, 2.45],
          [-2.7, 4.2],
          [-2.7, 4.27],
        ])
          S_.push([sp(x, u, 0.02), sp(x, u, 0.19), 0.05]);
        use('black', 'tether-bracket', () => sticks(K, S_, 6, 1));
        const caps = [];
        for (const [x, u] of [
          [-1.5, 1.08],
          [2.9, 1.6],
        ])
          for (let i = 0; i < 3; i++)
            caps.push([sp(x + i * 0.13, u, 0.02), sp(x + i * 0.13, u, 0.17 + 0.02 * (i & 1)), 0.035]);
        use('bare', 'test-studs', () => sticks(K, caps, 6, 1));
        //
        for (const u of [1.75, 3.5, 5.5, 7.5])
          use('foil', 'pod-blanket', () => {
            b._part(2);
            patch(K, -5.05, -4.4, adv(u, -0.4), adv(u, 0.4), 0.11, {
              bev: 0.08,
              gap: 0,
              lo: 0.05,
              puff: 0.02,
              seed: u,
              mid: 1,
            });
          });
      }
      //
      use(
        'grey',
        'skirt-ring',
        () => {
          b._part(0);
          const r = (x, o) =>
            latU(q, 0, 8)
              .slice(0, -1)
              .map((u) => keepIn(spc(x, u, o)));
          b._closedLoop([r(XF - 0.1, 0.04), r(XF - 0.05, 0.13), r(XF + 0.05, 0.13), r(XF + 0.1, 0.04)], {
            crease: 0.5,
          });
        },
        { tint: [1.1, 1.1, 1.12] },
      );
      //
      use(
        'steel',
        'handling-lug',
        () => {
          for (const x of [-3.0, 2.9]) {
            const p = sp(x, uOf(x, 1, -2.2), 0.04);
            plate(
              [
                [x - 0.3, p[1] - 0.15],
                [x + 0.3, p[1] - 0.15],
                [x + 0.14, p[1] + 0.18],
                [x, p[1] + 0.22],
                [x - 0.14, p[1] + 0.18],
              ],
              p[2] - 0.04,
              p[2] + 0.04,
              0,
            );
            blk(K, [x, p[1] + 0.01, p[2]], [0.8, 0.08, 0.5]);
          }
        },
        { tint: [1.4, 1.4, 1.4] },
      );
      //
      const iu = uOf(3.3, 2, -0.3);
      on(3.35, iu, () => {
        b.move(0, 0, -0.11);
        crewHatch(K, 'port-hatch', 'grey');
      });
      if (L0) {
        nozzle(-3.2, 4.78, 0.14, 0.14, 'drain-nozzle', 'dark');
        nozzle(-2.85, 4.8, 0.08, 0.12, 'drain-nozzle');
      }
      //
      nozzle(5.35, 1.15, 0.12, 0.12, 'purge-coupling', 'dark');
    } else {
      //
      if (V === 1) {
        //
        use('rad', 'radiator-field', () => wplate(K, -4.6, -0.6, 1.58, 2.45, q ? 0.16 : 0.14, { edge: q ? 0 : 0.06 }), {
          tint: [0.9, 0.9, 0.95],
        });
        if (L0)
          use('mach', 'radiator-header', () => {
            for (const u of [1.58, 2.45]) rod(sp(-4.6, u, 0.17), sp(-0.6, u, 0.17), 0.06, 0.06, 12);
          });
        line(
          [
            [-4.7, 7.75],
            [-4.5, 7.75],
            [2.0, 7.75],
            [2.2, 7.75],
          ],
          0.08,
          0.12,
          'mach',
          'data-trunk',
        );
        //
        use('grey', 'closing-strap', () => wplate(K, -0.2, 0.1, 0, 8, q ? 0.12 : 0.09, { edge: q ? 0 : 0.04 }), {
          tint: [1.6, 1.6, 1.62],
        });
        if (L0)
          use('mach', 'trunk-clamp', () => {
            for (const x of [-3.6, -1.9, 0.6, 1.6])
              b.on(sp(x, 7.75, 0.14), sn(x, 7.75), () => blk(K, [0, 0, 0], [0.24, 0.2, 0.08]), [1, 0, 0]);
          });
      }
      if (V === 2) {
        line(
          [
            [-4.8, 0.12],
            [-4.6, 0.12],
            [2.0, 0.12],
            [2.2, 0.12],
          ],
          0.09,
          0.2,
          'bare',
          'coolant-line',
        );
        line(
          [
            [-4.4, 0.2],
            [-4.2, 0.2],
            [1.7, 0.2],
            [1.9, 0.2],
          ],
          0.065,
          0.2,
          'mach',
          'coolant-line',
        );
        if (L0) clamps(-4.2, 1.8, 0.12, 0.2, 0.2);
        nozzle(2.0, 1.6, 0.25, 0.22, 'manway', 'grey');
        fbox(-2.6, 1.35, 1.4, 0.8, 0.22, 'foil', 7);
      }
      if (V === 3) {
        nozzle(3.3, 0.5, 0.4, 0.16, 'manway', 'grey');
        fbox(-1.6, 0.55, 1.6, 0.9, 0.22, 'foil', 2);
        fbox(-0.1, 0.5, 0.8, 0.7, 0.18, 'silver', 4);
        fbox(1.0, 1.5, 1.2, 0.6, 0.18, 'foil', 6);
        line(
          [
            [-1.6, 2.7],
            [-1.4, 2.7],
            [3.6, 2.7],
            [3.8, 2.7],
          ],
          0.07,
          0.13,
          'bare',
          'coolant-line',
        );
      }
      if (V === 4) {
        nozzle(-0.1, 1.6, 0.3, 0.18, 'manway', 'grey');
        fbox(-2, 0.4, 1.2, 0.7, 0.18, 'foil', 9);
      }
      if (V === 1) fbox(-1.5, 0.55, 0.9, 0.6, 0.18, 'foil', 1);
      if (L0)
        for (let i = 0; i < 7; i++)
          rail(
            -4.4 + i * 1.05 + (V % 2) * 0.3 + (i % 3) * 0.12,
            (V === 1 ? 0.95 : 0.9) + (i > 4 ? 0.2 : 0) - (i === 2 ? 0.1 : 0),
            0.6,
          );
    }
    use('gold', 'handrail', () => sticks(K, rails), { keep: true });
    use('mach', 'rail-standoff', () => sticks(K, posts, 4, 1));
    //
    use('steel', 'skid', () => {
      for (const z of [3.2, -3.2]) {
        b.loft(
          [
            [-4.8, -3.86],
            [-4.3, -4],
            [3.8, -4],
            [4.4, -3.86],
          ].map(([x, lo]) => [
            [x, -3.7, z + 0.3],
            [x, -3.7, z - 0.3],
            [x, lo, z - 0.26],
            [x, lo, z + 0.26],
          ]),
          { crease: 0.4 },
        );
      }
    });
    //
    use('dark', 'keel-spine', () => beam([-4.6, -3.9, -1.2], [4.0, -3.9, -1.2], 1.0, 0.16));
  }
  //
  for (const z of LATCH_Z) {
    use('dark', 'latch-keeper', () =>
      b.loft(
        [
          [LATCH_X - 0.5, 3.55],
          [LATCH_X - 0.3, 3.96],
          [LATCH_X + 0.3, 3.96],
          [LATCH_X + 0.62, 3.9],
        ].map(([x, y]) => [
          [x, 3.2, z - 0.45],
          [x, y, z - 0.38],
          [x, y, z + 0.38],
          [x, 3.2, z + 0.45],
        ]),
        { crease: 0.4 },
      ),
    );
    if (L1) use('bare', 'latch-wearplate', () => b.box([LATCH_X, 3.97, z], [0.5, 0.04, 0.6], 0), { contact: 1 });
  }
}

const roofY = (x, z) => sp(x, uOf(x, 1, z), 0.06)[1];

export function build({ lod = 0, seed = 1, params = {} } = {}) {
  lod = clamp(lod | 0, 0, 2);
  const P = { ...PARAMS, ...params },
    marked = +P.marked >= 0.5;
  const b = new C.Builder('cassette', { lod, seed, size: 16, minFeature: 0 }),
    rnd = C.rng(seed * 17 + 3);
  const K = kit(b, lod, 0.18 + rnd() * 0.1);
  b.baseAge = 0.22;
  module_(K, { marked, fitted: false, glow: 0 });
  const { use, rev, surf, L1, rod } = K;
  //
  [
    ['grapple-a', -3.6, 0.1],
    ['grapple-b', 3.45, 0.8],
  ].forEach(([nm, x, z]) => {
    const y = roofY(x, z);
    use('dark', 'grapple-saddle', () =>
      b.at([x, Math.min(y, 3.74), z], () =>
        rev(
          [
            [0.42, -0.3],
            [0.38, 0.02],
            [0.34, 0.03],
          ],
          20,
        ),
      ),
    );
    const gy = Math.min(y, 3.74) + 0.02;
    surf([x, gy, z], [0, 1, 0], [1, 0, 0], () => grappleFix(K, 0.34));
    b.socket(nm, 'grapple', [x, gy + 0.19, z], [0, 1, 0], [1, 0, 0], 0.34);
    b.zone('handling', [x, gy, z], 1.2, 0.8);
  });
  //
  [
    [-4.8, 1.75],
    [-4.8, 3.5],
    [-4.8, 5.5],
    [-4.8, 7.5],
  ].forEach(([x, u], i) => {
    const n = sn(x, u),
      p = sp(x, u, 0.0),
      d = norm([-0.25, n[1], n[2]]),
      o = madd(p, d, 0.2),
      r = 0.09,
      e = madd(o, d, 0.22);
    b.on(p, d, () => {
      use('dark', 'rcs-pod', () =>
        rev(
          [
            [0.28, -0.2],
            [0.24, 0.06],
            [0.12, 0.22],
          ],
          16,
        ),
      );
      use(
        'alloy',
        'rcs-nozzle',
        () =>
          rev(
            L1
              ? [
                  [0.07, 0.18],
                  [0.04, 0.28],
                  [r, 0.42],
                  [r - 0.015, 0.42],
                  [0.025, 0.32],
                ]
              : [
                  [0.05, 0.2],
                  [r, 0.42],
                ],
            16,
          ),
        { keep: true },
      );
    });
    b.socket('rcs-' + (i + 1), 'thruster', e, d, [1, 0, 0], r);
    b.zone('soot', p, 0.8, 0.35);
  });
  b.socket('origin', 'origin', [0, 0, 0], [-1, 0, 0], [0, 1, 0], 1);
  b.socket('contact', 'grapple', [-7.6, 0, 0], [-1, 0, 0], [0, 1, 0], 0.6);
  b.socket('tow', 'tether', [7.4, 0, 0], [1, 0, 0], [0, 1, 0], 0.25);
  b.zone('handling', [-7.6, 0, 0], 1.8, 0.8);
  b.zone('handling', [7.4, 0, 0], 1.2, 0.8);
  b.zone('handling', sp(3.45, uOf(3.5, 0, -0.55)), 1.6, 0.6);
  const seams = addSeams(b, 'weld-');
  b.colBox([0, 0, 0], [14, 7.9, 9.8]);
  b.colBox([0, 0, 0], [14, 6, 11.8]);
  b.colBox([-7.3, 0, 0], [0.6, 2.2, 2.2]);
  b.body('root', { mass: 16000, material: 'aluminium' });
  b.view('seam', [3.2, 1.6, 13], [6.2, 0.3, 5.8], 38);
  b.view('deck-fittings', [-7, 3, 13], [-3, 0.8, 5.6], 38);
  b.view('thrust-end', [-19, 4, 9], [-6.8, 0, 0], 40);
  b.view('mating-end', [19, 6, 12], [6.5, 0, 0], 42);
  b.meta = {
    params: P,
    marked,
    seams,
    bearingPoints: [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ].map(([y, z]) => [-7, y * 2.05, z * 2.05]),
    latchKeepers: LATCH_Z.map((z) => [LATCH_X, 3.99, z]),
  };
  return b.build();
}

//
export function buildReceiver({ lod = 0, seed = 1, params = {} } = {}) {
  lod = clamp(lod | 0, 0, 2);
  const count = clamp(Math.round(+(params.count ?? 3)), 0, 8) || 0;
  const b = new C.Builder('cassette-receiver', { lod, seed, size: 60, minFeature: 0 });
  const K = kit(b, lod, 0.45),
    { use, rev, rod, beam, plate, pick, L0, L1 } = K;
  const XE = 15 * count + 8,
    XA = -8,
    mount = +params.mount >= 0.5;
  //
  collar(K, 7, -1, 1.15);
  use('dark', 'receiver-throat', () => joint(K, 8.12, 1));
  use('grey', 'receiver-backwall', () => endPlate(K, COLLAR, 7.95, -0.38, -1));
  use('dark', 'collar-back', () => endPlate(K, COLLAR, 8.1, -0.38, 1));
  b.on([7.95, 0, 0], [-1, 0, 0], () => {
    use('mach', 'receiver-seat', () =>
      rev(
        [
          [2.6, 0],
          [2.6, 0.2],
          [2.4, 0.28],
          [2.3, 0],
        ],
        40,
        { loop: true },
      ),
    );
    use('black', 'seat-well', () =>
      rev(
        [
          [0.8, 0],
          [0.8, 0.1],
          [0.5, 0.12],
          [0.45, 0.02],
        ],
        20,
      ),
    );
  });
  if (L1) {
    use('bare', 'receiver-ring', () =>
      b.on([7.95, 0, 0], [-1, 0, 0], () =>
        rev(
          [
            [1.98, -0.05],
            [1.98, 0.45],
            [1.6, 0.45],
            [1.6, -0.05],
          ],
          48,
          { loop: true },
        ),
      ),
    );
    use('mach', 'bulkhead-web', () => {
      for (const y of [-2.6, -1.4, 0, 1.4, 2.6])
        for (const s of [1, -1]) {
          const z0 = Math.sqrt(Math.max(0, 6.3 - y * y));
          blk(K, [7.89, y, (s * (z0 + 5.55)) / 2], [0.14, 0.08, 5.55 - z0]);
        }
      for (const z of [-4.85, -2.9, 2.9, 4.85]) blk(K, [7.88, 0, z], [0.16, 7.1, 0.08]);
      for (const s of [1, -1]) for (const z of [-1.3, 0, 1.3]) blk(K, [7.89, s * 2.95, z], [0.14, 1.2, 0.08]);
    });
  }
  if (L1)
    for (const z of [3.7, -3.7])
      K.surf([7.95, 0, z], [-1, 0, 0], [0, 1, 0], () => {
        b.move(0, 0, 0.15);
        if (z > 0) {
          b.move(0.2, -0.6, 0);
          use('mach', 'receiver-hatch-coaming', () => b.hoop(K.rr(1.5, 2.5, 0.45), K.rr(1.1, 2.1, 0.28), -0.05, 0.12));
          use('grey', 'receiver-hatch', () => plate(K.rr(1.12, 2.12, 0.29), -0.05, 0.05));
        } else {
          use('dark', 'receiver-trunk', () => beam([-0.5, 2.2, 0.1], [0.7, -2.4, 0.1], 0.9, 0.25, { up: [0, 0, 1] }));
        }
      });
  //
  const sibQ = Math.min(2, lod + 1),
    stamps = {};
  const stamp = (variant) =>
    (stamps[variant] ||= (() => {
      const o = { marked: false, fitted: true, glow: variant === 3 ? 0 : 0.6, variant };
      const st = b.stamp((sb) => {
        sb.lod = sibQ;
        const k = kit(sb, sibQ, 0.4);
        if (lod === 1 && count <= 4) {
          SEL = 1;
          module_({ ...kit(sb, 1, 0.4), sib: true }, o);
          SEL = 0;
        } else if (lod === 0 && count <= 4) {
          SEL = 4;
          k.rr = (w, h, r, n = 2) => C.rrect(w, h, r, Math.min(n, 2));
          module_({ ...k, q: 0, L0: true, L1: true, sib: true }, o);
          SEL = 0;
        } else module_({ ...k, sib: true }, o);
      });
      if (mount)
        for (const p of st.parts) {
          //
          if (p.name === 'skid' || p.name === 'keel-spine' || p.name.startsWith('latch-')) p.count = 0;
          else if (!p.role) p.tint = p.tint.map((v, c) => v * [0.62, 0.61, 0.59][c]);
        }
      return st;
    })());
  for (let i = 1; i <= count; i++) {
    const cx = 15 * i;
    b.at([cx, 0, 0], () => b.place(stamp(mount ? (i === 1 ? 1 : 4) : [1, 2, 3, 4][(i - 1) % 4])));
    //
    collar(K, cx + 8, 1, 1.0);
    use('dark', 'interstage', () =>
      b.loft(
        [
          [cx + 7.05, -0.42],
          [cx + 7.6, -0.42],
        ].map(([x, o]) => ring(COLLAR, x, o, lod)),
        { crease: 0.6, caps: false },
      ),
    );
    use('grey', 'interstage-bulkhead', () => endPlate(K, COLLAR, cx + 7.6, -0.38, 1));
    use('dark', 'collar-back', () => endPlate(K, COLLAR, cx + 7.15, -0.38, -1));
    if (i === count) {
      b.on([cx + 7.6, 0, 0], [1, 0, 0], () => berthRing(K, 0.3, false));
      if (L1)
        use('mach', 'bulkhead-web', () => {
          for (const y of [-1.5, 0, 1.5]) for (const s of [1, -1]) blk(K, [cx + 7.66, y, s * 3.6], [0.14, 0.08, 3.8]);
          for (const z of [-3.8, 3.8]) blk(K, [cx + 7.67, 0, z], [0.16, 7.1, 0.08]);
        });
    }
    b.zone('soot', [cx + 7, 0, 6], 4, 0.35);
    b.zone('heat', [cx + 7, 0, 6], 3.5, 0.3);
    b.colBox([cx, 0, 0], [15, 7.9, 11.8]);
  }
  b.colBox([7.5, 0, 0], [1, 7.9, 11.8]);
  //
  if (L1 && mount)
    use('mach', 'collar-yoke', () => {
      for (const z of [3.2, -3.2])
        b.extrude(
          [
            [7.1, -3.9],
            [7.1, -5.3],
            [10, -4.6],
            [8.4, -3.7],
          ],
          z - 0.45,
          z + 0.45,
        );
    });
  //
  const latches = {},
    OPEN = 1.25;
  LATCH_Z.forEach((z, i) => {
    const nm = 'latch-' + 'ab'[i],
      px = 7.75,
      py = 4.55,
      ax = [0, 0, 1];
    //
    use('grey', 'latch-pedestal', () => {
      for (const s of [1, -1])
        plate(
          [
            [7.3, 3.9],
            [7.45, 4.7],
            [7.75, 4.9],
            [8.1, 4.75],
            [9.0, 3.4],
            [8.15, 3.6],
            [8.0, 3.9],
          ],
          z + s * 0.42 - 0.1,
          z + s * 0.42 + 0.1,
          0.02,
        );
    });
    use('dark', 'latch-drive', () =>
      b.on([px, py, z + 0.52], [0, 0, 1], () =>
        rev(
          [
            [0.3, 0],
            [0.3, 0.3],
            [0.22, 0.38],
          ],
          20,
        ),
      ),
    );
    use(
      'safety',
      'latch-drive-cap',
      () =>
        b.on([px, py, z + 0.9], [0, 0, 1], () =>
          rev(
            [
              [0.14, -0.02],
              [0.12, 0.03],
            ],
            16,
          ),
        ),
      { keep: true },
    );
    b.colBox([8.1, 4.3, z], [1.4, 1, 1.1]);
    //
    const O = [
      [0.3, -0.1],
      [0.25, 0.22],
      [-0.1, 0.42],
      [-1.4, 0.1],
      [-2.45, -0.2],
      [-2.5, -0.52],
      [-2.0, -0.52],
      [-1.8, -0.3],
      [-0.6, -0.2],
      [0, -0.32],
    ];
    const ca = Math.cos(-OPEN),
      sa = Math.sin(-OPEN),
      rot = ([x, y]) => [x * ca - y * sa + px, x * sa + y * ca + py];
    b.joint(nm, [px, py, z], ax, { limits: [0, OPEN] }, () => {
      const R = (pts) => pts.map(rot);
      use('mach', 'latch-arm', () => plate(R(C.fillet(O, 0.06, pick(3, 1, 1), true)), z - 0.28, z + 0.28, 0.05), {
        contact: 0.5,
        keep: true,
      });
      use('dark', 'latch-web', () => {
        for (const s of [1, -1])
          plate(
            R([
              [-0.35, 0.22],
              [-1.35, -0.02],
              [-2.1, -0.28],
              [-1.6, -0.16],
              [-0.5, -0.08],
            ]),
            z + s * 0.29 - 0.02,
            z + s * 0.29 + 0.02,
            0,
          );
      });
      use(
        'safety',
        'latch-toe',
        () =>
          plate(
            R([
              [-2.47, -0.3],
              [-2.52, -0.54],
              [-1.98, -0.54],
              [-1.95, -0.42],
            ]),
            z - 0.31,
            z + 0.31,
            0.01,
          ),
        { contact: 1 },
      );
      use('bare', 'latch-pin', () => rod([px, py, z - 0.55], [px, py, z + 0.5], 0.13));
      const a = rot([0, 0]),
        c = rot([-2.2, -0.3]);
      b.colCapsule([a[0], a[1], z], [c[0], c[1], z], 0.3);
    });
    //
    latches[nm] = { open: 0, shut: OPEN };
    b.body(nm, { mass: 400, material: 'steel' });
  });
  if (mount) {
    mountedBay(K, count, XE);
    b.body('root', { mass: 30000 + 16000 * count, material: 'steel' });
  } else {
    //
    //
    //
    //
    const XC = -3; //
    const bx = (c, s, r = 0) => b.box(c, s, L0 ? r : 0, { nb: 1 });
    const CR = { tint: [0.78, 0.8, 0.85], age: 0.5 };
    const stations = [];
    for (let i = 0; i <= count; i++) stations.push(15 * i - 4.5, 15 * i + 4.5);
    const stays = stations.map((x) => Math.max(x, XC));
    for (const z of [3.2, -3.2]) {
      //
      const prof = [[XA, -5.0]];
      stations.forEach((x, i) => {
        if (i) prof.push([(stations[i - 1] + x) / 2, x - stations[i - 1] > 7 ? -5.15 : -5.3]);
        prof.push([x - 1.0, -5.75], [x + 1.0, -5.75]);
      });
      prof.push([Math.min(XE - 1, stations[stations.length - 1] + 2.5), -5.3], [XE, -5.2]);
      use(
        'grey',
        'rail-girder',
        () => {
          const hw = L0 ? 0.14 : 0.32;
          b.loft(
            prof.map(([x, y]) => [
              [x, -4.3, z - hw],
              [x, -4.3, z + hw],
              [x, y, z + hw],
              [x, y, z - hw],
            ]),
            { crease: 0.4 },
          );
          if (L0) {
            bx([(XA + XE) / 2, -4.38, z], [XE - XA, 0.14, 0.8]);
            b.loft(
              prof.map(([x, y]) => [
                [x, y + 0.1, z - 0.4],
                [x, y + 0.1, z + 0.4],
                [x, y - 0.04, z + 0.4],
                [x, y - 0.04, z - 0.4],
              ]),
              { crease: 0.4 },
            );
          }
        },
        CR,
      );
      use('bare', 'slide-rail', () => beam([XA + 0.3, -4.16, z], [XE - 0.3, -4.16, z], 0.46, 0.3), {
        contact: 0.8,
        keep: true,
      });
      if (L0)
        use(
          'grey',
          'web-stiffener',
          () => {
            for (const x of stations) for (const d of [-0.9, -0.3, 0.3, 0.9]) bx([x + d, -5.05, z], [0.08, 1.3, 0.72]);
            for (let i = 0; i < stations.length - 1; i++) {
              const a = stations[i],
                c = stations[i + 1];
              for (const t of [0.35, 0.65]) bx([mix(a, c, t), -4.85, z], [0.07, 0.85, 0.6]);
            }
          },
          { tint: [0.85, 0.87, 0.92], age: 0.5 },
        );
    }
    use('dark', 'spine-girder', () => beam([XA, -6.3, -7.9], [XE, -6.3, -7.9], 2.0, 1.3), { tint: [0.5, 0.5, 0.52] });
    use(
      'grey',
      'frame-chord',
      () => {
        beam([XC, 3.0, -8.4], [XE, 3.0, -8.4], 1.0, 0.8, { kind: L0 ? 'I' : 'box' });
      },
      CR,
    );
    if (L1) use('grey', 'lower-chord', () => beam([XC, -0.8, -7.9], [XE, -0.8, -7.9], 0.5, 0.5), CR);
    //
    stations.forEach((x, i) => {
      use(
        'grey',
        'cross-bearer',
        () => {
          b.on(
            [x, 0, 0],
            [0, 1, 0],
            () =>
              plate(
                [
                  [7.2, -6.6],
                  [-3.6, -6.6],
                  [-4.3, -6.1],
                  [-4.3, -5.45],
                  [7.2, -5.4],
                ],
                -0.3,
                0.3,
                0,
              ),
            [1, 0, 0],
          );
        },
        { tint: [0.8, 0.82, 0.86], age: 0.55 },
      );
      use(
        'steel',
        'bearing-foot',
        () => {
          for (const z of [-5.5, -1.2, 3.0])
            b.loft(
              [
                [-7, 0.9, 0.8],
                [-6.85, 0.9, 0.8],
                [-6.85, 0.6, 0.55],
                [-6.55, 0.4, 0.45],
              ]
                .filter((_, k) => L1 || k === 0 || k === 3)
                .map(([y, w, d]) => [
                  [x - w, y, z - d],
                  [x + w, y, z - d],
                  [x + w, y, z + d],
                  [x - w, y, z + d],
                ]),
              { crease: 0.4 },
            );
        },
        { tint: [1.3, 1.3, 1.3] },
      );
      if (L0) {
        const Rb = [];
        for (const z of [3.0, -1.2])
          for (const dx of [-0.75, 0.75])
            for (const dz of [-0.6, 0.6])
              Rb.push([
                [x + dx, -6.85, z + dz],
                [0, 1, 0],
              ]);
        rivets(K, Rb, 0.07, 'foot-bolts');
      }
    });
    //
    stays.forEach((x, i) => {
      const w = 0.3;
      b.on(
        [x, 0, 0],
        [0, 1, 0],
        () => {
          //
          use(
            'grey',
            'stay-frame',
            () => {
              plate(
                [
                  [6.3, -5.5],
                  [8.9, -5.7],
                  [8.9, 3.9],
                  [8.2, 3.9],
                  [7.6, 2.6],
                  [7.55, -3.4],
                  [7.2, -4.6],
                ],
                -w * 0.7,
                w * 0.7,
                0,
              );
              plate(
                [
                  [4.6, -5.5],
                  [6.4, -5.5],
                  [7.8, -2.2],
                  [7.6, -1.4],
                ],
                -0.16,
                0.16,
                0,
              );
            },
            CR,
          );
          if (L0)
            use('mach', 'stay-ribs', () => {
              for (const y of [-4.4, -3.2, -2.0, 0.6, 2.3]) bx([8.2, y, 0], [1.3, 0.08, 0.6]);
            });
        },
        [1, 0, 0],
      );
      use('steel', 'stay-foot', () => bx([x, 3.0, -8.85], [1.5, 1.8, 0.3]));
      if (L0) use('bare', 'stay-pin', () => rod([x - 0.5, 3.0, -8.3], [x + 0.5, 3.0, -8.3], 0.2, 0.2, 12));
    });
    //
    for (const z of [3.2, -3.2]) {
      use(
        'dark',
        'thrust-strut',
        () => {
          b.extrude(
            [
              [7.02, -3.95],
              [8.3, -3.95],
              [8.6, -3.6],
              [9.6, -5.3],
              [7.6, -5.6],
              [7.02, -4.6],
            ],
            z - 0.22,
            z + 0.22,
          );
          if (count) beam([8.2, -4.4, z], [10.3, -5.9, z > 0 ? 3.0 : -1.2], 0.42, 0.5);
        },
        { tint: [0.55, 0.55, 0.58] },
      );
    }
    if (count)
      use(
        'dark',
        'thrust-strut',
        () => {
          for (const y of [-0.8, 2.2]) beam([7.6, y, -5.85], [10.4, y > 0 ? 3.0 : -0.8, -8.2], 0.45, 0.5);
        },
        { tint: [0.55, 0.55, 0.58] },
      );
    //
    if (L1)
      use(
        'mach',
        'brace',
        () => {
          for (let i = 0; i < stations.length - 1; i++) {
            const a = stations[i],
              c = stations[i + 1];
            if (i % 2 === 1 || i === 0) {
              beam([a, -5.6, -3.2], [c, -5.6, 3.2], 0.18, 0.25);
              beam([a, -5.6, 3.2], [c, -5.6, -3.2], 0.18, 0.25);
            } else beam([a, -5.3, 3.2], [c, -5.3, -3.2], 0.16, 0.2);
            if (i % 2 === 1 || i === 4) {
              beam([stays[i], -5.3, -8.5], [stays[i + 1], 2.8, -8.5], 0.25, 0.3);
              if (i === 1) beam([stays[i], 2.8, -8.6], [stays[i + 1], -5.3, -8.6], 0.25, 0.3);
            }
          }
        },
        { tint: [0.8, 0.8, 0.82] },
      );
    if (L1) {
      use('bare', 'service-main', () => {
        for (const [y, r] of [
          [0.4, 0.2],
          [0.95, 0.13],
        ])
          rod([XC, y, -7.35], [XE - 0.2, y, -7.35], r, r, 10);
      });
      if (L0)
        use('dark', 'main-bracket', () => {
          for (const x of stays) bx([x, 0.65, -7.45], [0.3, 1.2, 0.5]);
        });
    }
    //
    for (let i = 1; i <= count; i++)
      for (const lx of [-4.5, 3.9]) {
        const x = 15 * i + lx,
          us = [6.92, 7.15, 7.35, 7.55, 7.75, 7.9];
        const prof = (off) => us.map((u) => sp(lx, u, off)).map((p) => [-p[2], p[1]]);
        b.on(
          [x, 0, 0],
          [0, 1, 0],
          () => {
            const inner = prof(0.14).filter((p) => p[1] > -3.9),
              tip = inner[inner.length - 1],
              tx = Math.max(-5.9, tip[0]);
            const oX = Math.max(-5.96, tx - 0.24);
            //
            use(
              'grey',
              'saddle',
              () =>
                plate(
                  [
                    [-2.85, -5.5],
                    [-2.85, -3.98],
                    [-3.5, -3.98],
                    ...inner.filter((p) => p[0] < -3.5),
                    [oX, tip[1] - 0.02],
                    [oX, tip[1] - 0.55],
                    [Math.max(oX, -4.25), -5.6],
                  ],
                  L1 ? -0.14 : -0.18,
                  L1 ? 0.14 : 0.18,
                  0,
                ),
              { tint: [0.95, 0.95, 0.98] },
            );
            if (L1)
              use(
                'black',
                'saddle-pad',
                () =>
                  plate(
                    [
                      ...prof(0.07).filter((p) => p[0] < -3.5),
                      ...prof(0.2)
                        .filter((p) => p[0] < -3.5)
                        .reverse(),
                    ],
                    -0.4,
                    0.4,
                    0,
                  ),
                { tint: [1.6, 1.6, 1.6] },
              );
            if (L1)
              use(
                'grey',
                'saddle-flange',
                () =>
                  b.sweep(
                    [
                      [oX + 0.08, tip[1] - 0.6, 0],
                      [-4.25, -5.55, 0],
                    ],
                    [
                      [0.05, -0.32],
                      [0.05, 0.32],
                      [-0.05, 0.32],
                      [-0.05, -0.32],
                    ],
                    { up: [0, 0, 1], crease: 0.4 },
                  ),
                { tint: [0.95, 0.95, 0.98] },
              );
            if (L1)
              use(
                'dark',
                'hold-down',
                () => {
                  for (const d of [-0.55, 0.55]) rod([-5.0, -3.6, d], [-3.62, -5.15, d], 0.06, 0.06, 8);
                },
                { tint: [0.6, 0.6, 0.62] },
              );
            if (L0)
              use(
                'safety',
                'tensioner',
                () => {
                  for (const d of [-0.55, 0.55]) rod([-4.45, -4.22, d], [-4.15, -4.55, d], 0.1, 0.1, 8);
                },
                { tint: [0.8, 0.7, 0.6] },
              );
          },
          [1, 0, 0],
        );
        if (lx > 0) use('grey', 'saddle-seat', () => bx([x + 0.3, -5.75, 3.0], [1.2, 0.5, 0.9]), CR);
      }
    //
    use(
      'grey',
      'lead-in',
      () => {
        for (const z of [3.2, -3.2])
          b.loft(
            [
              [XA, -4.6, 0.7],
              [XA + 1.6, -4.05, 0.4],
            ].map(([x, y, w]) => [
              [x, -5.1, z - w],
              [x, y, z - w],
              [x, y, z + w],
              [x, -5.1, z + w],
            ]),
            { crease: 0.4 },
          );
      },
      CR,
    );
    if (L1)
      use(
        'dark',
        'end-stop',
        () => {
          for (const z of [3.2, -3.2]) bx([XE - 0.6, -3.8, z], [1.0, 1.2, 0.6]);
        },
        { tint: [0.6, 0.6, 0.6] },
      );
    if (L1)
      use('safety', 'lead-in-mark', () => {
        for (const z of [3.2, -3.2]) bx([XA + 0.8, -4.75, z + 0.58], [0.5, 0.3, 0.08]);
      });
    b.colBox([(XA + XE) / 2, -5.5, 0.5], [XE - XA, 3, 8]);
    b.colBox([(XC + XE) / 2, -1.2, -7.6], [XE - XC, 11.6, 2.8]);
    b.colBox([(XA + XC) / 2, -5.6, -7.6], [XC - XA, 2.8, 2.8]);
    b.body('root', { mass: 60000 + 16000 * count, material: 'steel' });
  }
  b.socket('seat-a', 'seat', [0, 0, 0], [-1, 0, 0], [0, 1, 0], 7);
  const seams = addSeams(b, 'weld-seat-');
  if (mount) b.zone('handling', [8, 0, -6], 5, 0.6);
  else b.zone('handling', [0, -4, 3.2], 8, 0.6);
  b.view('seam', [3.5, 1.5, 13.2], [7, 0, 6], 40);
  b.view('latches', [1, 11, 11], [7, 4.2, 0], 42);
  b.view('berth', [-26, 10, 24], [8, -1, 0], 40);
  if (mount) b.view('cradle', [4, -16, -4], [22, -2, -5], 50);
  else b.view('cradle', [-16, -3, 16], [0, -4, 0], 45);
  b.meta = { latches, seams, count, pitch: 15, extent: [XA, XE] };
  return b.build({
    demo: (t) => {
      const v = OPEN * (0.5 - 0.5 * Math.cos(t * 0.8));
      return { 'latch-a': v, 'latch-b': v };
    },
  });
}

//
//
function mountedBay(K, count, XE) {
  const { b, use, rod, beam, plate, rev, pick, L0, L1, q } = K;
  const YZ = -9,
    STRU = { tint: [0.82, 0.82, 0.84] };
  //
  const solid = (R, crease = 0.7) => {
    const n = R[0].length;
    let vol = 0;
    const tri = (a, c, d) => (vol += dot(a, cross(c, d)));
    for (let j = 0; j < R.length - 1; j++)
      for (let i = 0; i < n; i++) {
        const A = R[j][i],
          B = R[j][(i + 1) % n],
          D = R[j + 1][i],
          E = R[j + 1][(i + 1) % n];
        tri(A, B, E);
        tri(A, E, D);
      }
    for (let i = 1; i < n - 1; i++) {
      tri(R[0][0], R[0][i + 1], R[0][i]);
      const L = R[R.length - 1];
      tri(L[0], L[i], L[i + 1]);
    }
    b._part(0);
    b.skin(R, { wrapI: true, crease, flip: vol < 0, merge: true });
    const cen = (r) => mul(r.reduce(add), 1 / n),
      m = R.length;
    for (const [r, o] of [
      [R[0], vol >= 0],
      [R[m - 1], vol < 0],
    ]) {
      const c = cen(r);
      let nn = [0, 0, 0];
      for (let i = 0; i < n; i++) nn = add(nn, cross(sub(r[i], c), sub(r[(i + 1) % n], c)));
      nn = norm(o ? mul(nn, -1) : nn);
      const t1 = C.perp(nn),
        t2 = cross(nn, t1),
        V = (p) => b._v(p, nn, dot(sub(p, c), t1), dot(sub(p, c), t2), 0),
        ci = V(c),
        I = r.map(V);
      for (let i = 0; i < n; i++) o ? b._t(ci, I[(i + 1) % n], I[i]) : b._t(ci, I[i], I[(i + 1) % n]);
    }
  };
  const P8 = (w, h) => {
    const c = Math.min(w, h) * 0.6;
    return q < 2
      ? [
          [w, -h + c],
          [w, h - c],
          [w - c, h],
          [-w + c, h],
          [-w, h - c],
          [-w, -h + c],
          [-w + c, -h],
          [w - c, -h],
        ]
      : [
          [w, -h],
          [w, h],
          [-w, h],
          [-w, -h],
        ];
  };
  //
  const arm = (x, path, sec) => {
    const P = path;
    solid(
      P.map(([z, y], i) => {
        const a = P[Math.max(0, i - 1)],
          c = P[Math.min(P.length - 1, i + 1)],
          l = Math.hypot(c[0] - a[0], c[1] - a[1]),
          nz = -(c[1] - a[1]) / l,
          ny = (c[0] - a[0]) / l,
          [w, h] = sec(i / (P.length - 1));
        return P8(w, h).map(([u, v]) => [Math.min(XE, x + u), y + ny * v, Math.max(YZ, z + nz * v)]);
      }),
      0.6,
    );
  };
  const curve = (pts, n = pick(4, 2, 1)) => (q < 2 ? C.spline(pts, n, false) : pts);
  const wrap = (tipZ, off) => {
    //
    const pts = [
      [tipZ, 4 + off + 0.05],
      [mix(tipZ, -4.6, 0.5), 4 + off],
      [-4.6, 4 + off],
    ];
    for (let k = 1; k <= 4; k++) {
      const a = ((k / 4) * Math.PI) / 2,
        r = 1.4 + off;
      pts.push([-4.6 - Math.sin(a) * r, 2.6 + Math.cos(a) * r]);
    }
    pts.push([-6 - off, 1.2], [-6 - off, 0]);
    return pts;
  };
  const yokes = [];
  for (let i = 0; i <= count; i++) {
    const last = i === count,
      first = i === 0,
      cx = 15 * i + (first ? 8.0 : last ? 7.0 : 8.0),
      heavy = 1 + (i % 3) * 0.18;
    const W = 0.7 * heavy,
      D = 0.5 * heavy;
    yokes.push(cx);
    for (const s of [1, -1]) {
      //
      const tip = first ? (s > 0 ? -4.0 : 3.0) : (i % 2) ^ (s > 0 ? 1 : 0) ? 4.2 : 2.0;
      let P = wrap(Math.max(tip, -4.2), D + 0.02).map(([z, y]) => [z, y * s]);
      if (tip < -4) P = P.slice(1);
      use(
        'grey',
        'mount-yoke',
        () =>
          arm(cx, P, (t) => [
            Math.min(last ? 0.95 : 9, W * mix(0.55, 1.15, t)),
            D * mix(0.6, 1.15, Math.min(1, t * 2)),
          ]),
        STRU,
      );
      //
      const fy = s * (i % 2 ? 5.4 : 5.0);
      for (const dx of [-1, 1].filter((d) => !(first && d < 0) && !(last && d > 0))) {
        const a = [cx, s * 4.3, -5.6],
          m = [cx + dx * 1.0 * heavy, s * 5.0, -7.4],
          c = [cx + dx * 2.2 * heavy, fy, YZ - 0.2];
        use(
          'grey',
          'yoke-strut',
          () =>
            solid(
              curve([a, m, c], 4).map((p, k, A) => {
                const t = k / (A.length - 1),
                  r = (0.42 + 0.5 * t * t + 0.1 * (1 - t)) * heavy;
                return P8(r, r * 1.1).map(([u, v]) => [
                  Math.min(XE, Math.max(7.05, p[0] + u)),
                  clamp(p[1] + v, -6.95, 6.95),
                  Math.max(YZ, p[2] - v * 0.5 * (1 - t)),
                ]);
              }),
              0.7,
            ),
          STRU,
        );
      }
      if (L1 && !first)
        use('steel', 'clamp-shoe', () => blk(K, [cx, s * 4.25, tip - 0.1], [Math.min(W * 1.5, 1.5), 0.7, 0.7]));
      if (L1 && !first)
        use('mach', 'clamp-jack', () =>
          rod([cx, s * (4.2 + D * 1.6), -0.6], [cx, s * (4.05 + D * 2), -3.6], 0.16, 0.16, 12),
        );
    }
    //
    use('dark', 'yoke-web', () =>
      solid(
        [
          [-6.2, W * 0.8, 3.0],
          [-7.0, W * 0.75, 2.8],
          [-7.8, W * 0.9, 3.3],
          [-8.5, W * 1.3, 4.4],
          [YZ, W * 1.8, 5.6],
        ].map(([z, w, h]) => P8(w, h).map(([u, v]) => [Math.min(XE, Math.max(7.02, cx + u)), v, z])),
        0.5,
      ),
    );
    use('steel', 'mount-flange', () => {
      const x0 = Math.max(7.05, cx - 3.0 * heavy),
        x1 = Math.min(XE, cx + 3.0 * heavy);
      const F = [
        [x0 + 0.8, -6.4],
        [x1 - 0.8, -6.4],
        [x1, -5.6],
        [x1, 5.6],
        [x1 - 0.8, 6.4],
        [x0 + 0.8, 6.4],
        [x0, 5.6],
        [x0, -5.6],
      ];
      solid(
        [YZ, YZ + 0.3].map((z) => F.map(([x, y]) => [x, y, z])),
        0.5,
      );
    });
    if (L0) {
      const R = [];
      for (const y of [-6, 6])
        for (let x = cx - 2.5; x <= cx + 2.6; x += 0.5)
          if (x > 7.3 && x < XE - 0.2)
            R.push([
              [x, y, YZ + 0.3],
              [0, 0, 1],
            ]);
      rivets(K, R, 0.06, 'flange-bolts');
    }
    b.colBox([Math.min(XE - 1, cx + 0.2), 0, -7.5], [2, 11, 3]);
  }
  //
  for (let i = 2; i <= count; i++)
    b.at([15 * i, 0, 0], () => {
      //
      const onS = (x, u, o) => sp(x, u, o);
      for (const s of [1, -1]) {
        const nX = pick(12, 6, 3),
          nV = pick(10, 5, 3),
          G = [];
        for (let a = 0; a <= nX; a++) {
          const t = a / nX,
            x = mix(-2.4, 5.6, t),
            grow = 0.08 + 0.92 * smooth(0, 0.65, t),
            taper = 0.12 + 0.88 * smooth(0, 0.35, t);
          const u = s > 0 ? mix(2.95, 1.95, grow) : mix(5.05, 5.8, grow),
            p0 = onS(x, u % 8, 0.12),
            ext = s > 0 ? mix(4.2, 6.5, grow) : mix(4, 6, grow);
          const row = [];
          for (let k = 0; k <= nV; k++) {
            const v = k / nV,
              e = v * v;
            const z = mix(p0[2], mix(-6.5, YZ, taper), v),
              y = mix(p0[1], s * ext, e) + s * 0.25 * Math.sin(Math.PI * v);
            row.push([x, y, z]);
          }
          G.push(row);
        }
        //
        const R = G.map((row) => [...row, [row[0][0], row[0][1] * 0.4, -5.6]]);
        use('grey', 'fairing-skirt', () => solid(R, 0.9), { tint: [1.05, 1.04, 1.02] });
        if (L0)
          use('mach', 'fairing-seam', () => {
            for (const a of [6, 9])
              b.tube(
                G[a].slice(1, -1).map((p) => [p[0], p[1] + s * 0.01, p[2]]),
                0.05,
                { n: 6, smooth: false },
              );
          });
      }
      //
      const prev = SEL;
      SEL = L0 ? 2 : 1;
      const pad = (xa, xb, ua, ub) => {
        const nx = Math.max(1, Math.round((xb - xa) / pick(0.8, 1.2, 3))),
          nv = Math.max(3, Math.round((ub - ua) / pick(0.22, 0.18, 0.35))),
          tuft = L0 ? 2 : 1;
        const NX = nx * tuft,
          NV = nv * tuft;
        const G = Array.from({ length: NX + 1 }, (_, a) =>
          Array.from({ length: NV + 1 }, (_, c) => {
            const edge = a === 0 || c === 0 || a === NX || c === NV,
              seam = a % tuft === 0 || c % tuft === 0;
            return onS(
              mix(xa + 0.03, xb - 0.03, a / NX),
              mix(ua, ub, c / NV),
              edge ? 0.03 : L0 ? (seam ? 0.12 : 0.2) : 0.28,
            );
          }),
        );
        use('cloth', 'insulation-blanket', () => b.skin(G, { crease: 1.3, away: [(xa + xb) / 2, 0, 0] }), {
          tint: [0.78, 0.74, 0.66],
        });
      };
      //
      pad(-1.4, 0.8, 7.3, 8.6);
      pad(0.8, 3.0, 7.3, 8.6);
      pad(-4.3, -1.4, 7.2, 8.1);
      pad(-1.0, 1.2, 8.6, 9.55);
      pad(1.2, 3.4, 8.6, 9.75);
      pad(3.4, 5.5, 8.6, 9.8);
      pad(3.0, 5.6, 7.3, 8.6);
      SEL = prev;
      if (L1)
        for (const [x, u0, u1] of [
          [-0.3, 7.3, 8.6],
          [1.9, 7.3, 9.7],
          [4.3, 7.3, 9.8],
        ]) {
          const m = pick(14, 7, 4);
          use('dark', 'blanket-strap', () =>
            b.skin(
              [x - 0.06, x + 0.06].map((xx) =>
                Array.from({ length: m + 1 }, (_, k) => onS(xx, mix(u0 + 0.03, u1 - 0.03, k / m), L0 ? 0.205 : 0.3)),
              ),
              { crease: 1, away: [x, 0, 0], noEdge: true },
            ),
          );
        }
      //
      if (L1) {
        const lines = [
          [-3.6, 0.16, 'bare'],
          [-3.1, 0.12, 'mach'],
          [-2.7, 0.1, 'bare'],
        ];
        for (const [x, r, k] of lines) {
          const pts = [
            onS(x, 2.45, -0.1),
            onS(x, 2.5, 0.45),
            onS(x, 2.75, 0.75),
            [x - 0.3, 4.4, -5.8],
            [x - 0.8, 4.2, -7.6],
            [x - 1.0, 3.9, YZ],
          ];
          use(k, 'service-line', () =>
            b.tube(
              pts.map((p) => [p[0], p[1], Math.max(YZ + 0.2, p[2])]),
              r,
              { n: pick(10, 6, 6), smooth: pick(4, 2, 1) },
            ),
          );
        }
        use('dark', 'service-junction', () => {
          const p = onS(-3.15, 2.47, 0.15);
          blk(K, p, [1.7, 0.5, 0.9]);
        });
        //
        for (const [x, r] of [
          [-0.5, 0.28],
          [0.3, 0.16],
        ]) {
          const p = onS(x, 6.55, -0.05);
          use(r > 0.2 ? 'dark' : 'bare', 'umbilical', () =>
            b.tube([p, [x, -4.5, p[2]], [x + 0.4, -4.9, -4], [x + 1.2, -4.6, -7], [x + 1.5, -4.0, YZ + 0.35]], r, {
              n: pick(12, 6, 6),
              smooth: pick(4, 2, 1),
            }),
          );
        }
      }
      b.colBox([1, 0, -7.5], [8, 8, 3]);
    });
}
