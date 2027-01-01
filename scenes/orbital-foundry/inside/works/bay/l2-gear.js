import { Geo, xp, xd, sub, len, dot, norm, cross, D2R, lerp3 } from './geo.js';
import { dense } from './l2-geo.js';
import { off } from '../l2/kit.js';
import { closeViews, VIEWS } from '../l2/lod-views.js';
import { S, fast } from './l2-gear-mesh.js';
import { OPS, PIECES, KEEP, SPLIT } from './l2-gear-parts.js';
import './l2-gear-station.js';
import './l2-gear-stow.js';
const OFF = off('gear'),
  cam = (p, t, up, fov) => {
    const d = norm(sub(t, p)),
      r = norm(cross(d, up));
    return { p, f: d, r, u: cross(r, d), ty: Math.tan((fov * D2R) / 2) };
  },
  FILM = [
    [[-0.5, 4.8, -2.7], [2.4, 5.8, -0.4], 40],
    [[-0.77, 4.59, -2.52], [2.23, 5.71, -0.34], 40],
    [[-1.14, 4.27, -2.27], [1.62, 4.73, 0.68], 39],
    [[-1.41, 4.05, -2.09], [0.69, 3.36, 1.65], 38.5],
    [[-1.59, 3.9, -1.97], [0.15, 2.73, 2.08], 38],
    [[-1.75, 3.8, -1.88], [-0.1, 2.5, 2.3], 38],
    [[0.19, 3.7, 5.05], [-0.42, 2.42, 2.45], 42],
    [[0.26, 3.7, 4.89], [-0.42, 2.42, 2.45], 41],
  ].map(([p, t, f]) => cam(p, t, [0, 1, 0], f)),
  REACH = 8,
  inView = (v, w, rad, far) => {
    const d = sub(w, v.p),
      z = dot(d, v.f);
    return z > 0 && z < far && Math.abs(dot(d, v.r)) < z * v.ty * 1.78 + rad && Math.abs(dot(d, v.u)) < z * v.ty + rad;
  },
  DENS = {
    panel: 1,
    rack: 1,
    'suit-a': 0.6,
    'suit-b': 0.22,
    'back-a': 0.6,
    bags: 0.2,
    rail: 0.3,
    berth: 0.35,
    jamb: 0.4,
  };
function film(w, rad, n, reach) {
  let px = 0,
    first = !1;
  for (const v of FILM) {
    const d = sub(w, v.p);
    if ((n && dot(n, d) > 0.1 * len(d)) || !inView(v, w, rad, reach)) continue;
    const q = (2 * dot(d, v.f) * v.ty) / 1080;
    ((!px || q < px) && (px = q), v.p[2] < 4 && (first = !0));
  }
  return px ? { px, first } : null;
}
function tier(w, rad = 0.3, n = null, reach = REACH, run = !1) {
  let best = null,
    bo = 1e9,
    side = null;
  for (const v of closeViews(w, Math.min(rad * 0.6, 0.25), { owner: 'gear', behind: 6 })) {
    const d = sub(w, v.eye);
    if (v.budget < 2e6 && n && dot(n, d) > 0.1 * v.depth) continue;
    const o = Math.max(Math.abs(dot(d, v.right)) - v.depth * v.tx, Math.abs(dot(d, v.up)) - v.depth * v.ty);
    (v.budget < 2e6 && o < 0.05 && (side = v),
      !(best && v.budget < best.budget) && (!best || v.budget > best.budget || o < bo) && ((best = v), (bo = o)));
  }
  best &&
    best.budget >= 2e6 &&
    ((side && bo > (run ? -0.15 : -0.1)) || bo > (run ? -0.05 : 0.12)) &&
    (side ? (best = side) : (best = { ...best, edgeK: 0.5 }));
  const f = film(w, rad, n, reach);
  return best
    ? {
        t: 2,
        e: best.error,
        px: f ? f.px : best.filmError / 0.9,
        first: !f || f.first || w[1] < 1,
        k: best.edgeK || DENS[best.name] || 0.4,
        view: best.name,
      }
    : f && { t: 1, ...f, first: f.first || w[1] < 1 };
}
const FACING = new Set(['unit', 'enclosure', 'conn']),
  PRIMS = ['box', 'cyl', 'lathe', 'tube', 'pipe', 'sweep', 'plate'],
  seedAt = (g, i) => (((g.u[g.idx[i] * 16 + 15] >>> 10) & 4095) + 0.5) / 4095;
function grab(g, i0, i1) {
  if (i1 <= i0) return null;
  let lo = 1 / 0,
    hi = -1;
  for (let i = i0; i < i1; i++) {
    const v = g.idx[i];
    (v < lo && (lo = v), v > hi && (hi = v));
  }
  const idx = new Uint32Array(i1 - i0);
  for (let i = i0; i < i1; i++) idx[i - i0] = g.idx[i] - lo;
  return { u: g.u.slice(lo * 16, (hi + 1) * 16), idx, nv: hi - lo + 1 };
}
function emit(h, D) {
  if (D) {
    for (; h.nv + D.nv > h.cap;) h.grow();
    if ((h.u.set(D.u, h.nv * 16), h.ni + D.idx.length > h.idx.length)) {
      const n = new Uint32Array(Math.max(h.idx.length * 2, h.ni + D.idx.length));
      (n.set(h.idx.subarray(0, h.ni)), (h.idx = n));
    }
    for (let i = 0; i < D.idx.length; i++) h.idx[h.ni++] = D.idx[i] + h.nv;
    h.nv += D.nv;
  }
}
let REC = null;
function open(g) {
  const R = { g, ops: [], at: g.ni, saved: {}, stack: [], inner: null };
  for (const k of PRIMS) R.saved[k] = Object.prototype.hasOwnProperty.call(g, k) ? g[k] : void 0;
  const hooks = {};
  for (const k of PRIMS) {
    const f = g[k];
    hooks[k] = function (...a) {
      return note(this, k, f, a);
    };
  }
  return (
    (R.hooks = hooks),
    (R.on = () => {
      for (const k of PRIMS) g[k] = hooks[k];
      g.gr = R.hook;
    }),
    (R.off = () => {
      for (const k of PRIMS) g[k] = R.saved[k] || Geo.prototype[k];
      g.gr = null;
    }),
    (R.rearm = () => {
      if (g[PRIMS[0]] !== hooks[PRIMS[0]] || g.tube !== hooks.tube) {
        R.flush();
        for (const k of PRIMS) g[k] = hooks[k];
      }
    }),
    (R.hook = (k, f, a) => note(g, k, f, Array.from(a))),
    (R.hook.info = (o) => {
      R.cur && (R.cur.info = o);
    }),
    (R.hook.rearm = R.rearm),
    (R.flush = () => {
      (g.ni > R.at && R.ops.push({ k: 'raw', i0: R.at, i1: g.ni }), (R.at = g.ni));
    }),
    R
  );
}
function note(g, k, f, a) {
  const R = REC;
  if (!R || R.g !== g || g.eqDry) return f.apply(g, a);
  R.flush();
  const op = {
    k,
    a: PRIMS.includes(k) ? a : a.slice(1),
    m: g.m,
    flip: g.flip,
    i0: g.ni,
    mid: g.mid,
    aoK: g.aoK,
    remap: g.remap,
  };
  (R.off(), (R.cur = op), (g.grInfo = R.hook.info));
  const at0 = g.at;
  let first = null;
  g.at = function (m, fn) {
    return (first || (first = m), at0.call(this, m, fn));
  };
  let r;
  try {
    r = f.apply(g, a);
  } finally {
    (delete g.at, (g.grInfo = null), (R.cur = null), R.on());
  }
  return (
    (op.i1 = g.ni),
    (op.inner = first),
    op.i1 > op.i0 && ((op.seed = seedAt(g, op.i0)), R.ops.push(op)),
    (R.at = g.ni),
    r
  );
}
function close(g, R) {
  R.off();
  for (const k of PRIMS) R.saved[k] === void 0 && delete g[k];
  (delete g.gr, delete g.grInfo);
}
function replay(h, op, ctx) {
  if (op.k === 'raw') return emit(h, op.raw);
  if (
    ((h.m = op.m),
    (h.flip = op.flip),
    (h.aoK = op.aoK),
    (h.remap = op.remap),
    (h.ao = 1),
    (h.aux = 0),
    (S.seed = op.seed),
    (S.n = 0),
    op.k === 'group')
  )
    return build(h, op.grp, ctx);
  const f = OPS[op.k];
  (!f || f(h, op.a, op, ctx) === !1) && emit(h, op.raw);
}
function build(h, G, parent, chunk) {
  const ctx = {
    chunk,
    name: G.name,
    args: G.args,
    ops: G.ops,
    m: G.m,
    flip: G.flip,
    remap: G.remap,
    aoK: G.aoK,
    tier: G.tier,
    parent,
    L: S.L,
  };
  ((ctx.home = () => {
    ((h.m = G.m), (h.flip = G.flip), (h.remap = G.remap), (h.aoK = G.aoK), (h.ao = 1), (h.aux = 0));
  }),
    (ctx.one = (op) => {
      op.done || ((op.done = !0), replay(h, op, ctx));
    }),
    (ctx.rest = () => {
      for (const op of G.ops) ctx.one(op);
      ctx.home();
    }),
    (ctx.keep = (op) => {
      ((op.done = !0), emit(h, op.raw));
    }),
    (ctx.find = (k, f) => G.ops.filter((o) => o.k === k && (!f || f(o.a, o)))));
  for (const op of G.ops) op.done = !1;
  (ctx.home(), (S.seed = G.seed), (S.n = 0));
  const P = PIECES[G.name];
  if (chunk) {
    chunk.build(h);
    return;
  }
  (P && P(h, ctx), ctx.rest());
}
function seal(h) {
  for (let i = 0; i < h.nv; i++) {
    const o = i * 16,
      x = h.f[o],
      z = h.f[o + 2],
      r = Math.hypot(x, z);
    r > 4.37 && r < 4.6 && ((h.f[o] = (x * 4.37) / r), (h.f[o + 2] = (z * 4.37) / r));
  }
}
function finishOps(g, ops) {
  for (const op of ops) {
    if (op.k === 'group') {
      finishOps(g, op.grp.ops);
      continue;
    }
    ((op.k === 'raw' || !OPS[op.k] || KEEP.has(op.k)) && (op.raw = grab(g, op.i0, op.i1)),
      (op.tris = (op.i1 - op.i0) / 3));
  }
}
function record(g, coarse, t) {
  const R = (REC = open(g));
  R.tier = t;
  const i0 = g.ni;
  ((g.l2in = !0), R.on());
  let r;
  try {
    r = coarse();
  } finally {
    (R.flush(), close(g, R), (REC = null), (g.l2in = !1));
  }
  return (finishOps(g, R.ops), { r, ops: R.ops, i0, i1: g.ni });
}
const SMALL = new Set(['conn', 'jumper', 'cables', 'valve']),
  HERO = new Set(['reel', 'manifold', 'hose', 'qd', 'display', 'mount', 'cover', 'caddy']);
function ladder(G, T) {
  const [ka, kb] = HERO.has(G.name)
      ? [1.6, 1.25]
      : SMALL.has(G.name)
        ? T.first && !G.remap
          ? [1.2, 0.85]
          : [0.9, 0.6]
        : G.remap || !T.first
          ? [1.3, 0.95]
          : [1.6, 1.2],
    a = Math.max(0.003, T.px * ka),
    b = Math.max(0.002, T.px * kb);
  return G.name === 'hose' ? { L: [2], err: [a] } : { L: [1, 2], err: [Math.max(a, b * 1.25), b] };
}
const CAP = { reel: 0.75, cables: 0.9, pump: 0.7, jumper: 0.8, tank: 0.8 },
  EST = {
    cables: [280, 16],
    reel: [300, 150],
    manifold: [130, 25],
    hose: [30, 20],
    qd: [127, 18],
    display: [86, 22],
    mount: [123, 14],
    unit: [110, 29],
    cover: [98, 23],
    caddy: [140, 36],
    jumper: [132, 16],
    pump: [95, 28],
    enclosure: [19, 5],
  },
  est = (e, k) => {
    const [a, b] = EST[e.name] || [30, 8];
    return k > 0.6 ? a * k : k > 0 ? b * (0.6 + k * 1.3) : 6;
  };
let REG = [],
  balanced = !1;
const offBy = (v, c) => {
  const d = sub(c, v.eye),
    z = dot(d, v.fwd);
  return z < 0 ? 1e9 : Math.max(Math.abs(dot(d, v.right)) - z * v.tx, Math.abs(dot(d, v.up)) - z * v.ty);
};
function balance() {
  balanced = !0;
  const main = (e) => Math.min(...VIEWS.filter((q) => q.share.gear >= 2e6).map((q) => offBy(q, e.c)));
  for (const v of VIEWS) {
    const lim = v.share.gear / 1e3;
    if (!lim || lim >= 2e3) continue;
    const L = REG.filter((e) => offBy(v, e.c) < e.r * 1.3 + 0.05);
    let tot = L.reduce((s, e) => s + est(e, e.k), 0);
    const order = L.filter((e) => e.k > 0.6).sort((a, b) => main(b) - main(a));
    for (const [k, lim2] of [
      [0.6, -0.1],
      [0.8, -9],
      [0.3, -0.1],
      [0, -0.05],
      [0.65, -9],
      [0.5, -9],
    ])
      for (const e of order) {
        if (tot <= lim) break;
        e.k <= k || main(e) < lim2 || (e.name === 'reel' && k < 0.65) || ((tot -= est(e, e.k) - est(e, k)), (e.k = k));
      }
  }
}
function entry(g, name, T, i0, i1) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = i0; i < i1; i++) {
    const o = g.idx[i] * 16;
    for (let a = 0; a < 3; a++) {
      const x = g.f[o + a];
      (x < lo[a] && (lo[a] = x), x > hi[a] && (hi[a] = x));
    }
  }
  (g.__gearReg !== REG || balanced) && ((REG = g.__gearReg = []), (balanced = !1));
  const e = { name, c: lo.map((x, a) => (x + hi[a]) / 2), r: len(sub(hi, lo)) / 2, k: Math.min(T.k, CAP[name] || 9) };
  return (REG.push(e), e);
}
function register(g, G, i0, i1, T, chunk) {
  const { L, err } = ladder(G, T),
    tp = T.t > 1;
  tp && (L.push(3), err.push(Math.min(T.e, err[err.length - 1] * 0.6)));
  const E = tp ? entry(g, G.name, T, i0, i1) : null,
    end = g.ni;
  g.ni = i0;
  try {
    dense(
      g,
      'gear-' + G.name,
      () => {
        g.ni = i1;
      },
      (h, l) => {
        for (
          S.L = L[l - 1],
            S.k = 1,
            h.gr = null,
            h.seg = Geo.prototype.seg,
            S.L > 2 && (balanced || balance(), E.k > 0 ? ((S.k = E.k), fast(h)) : (S.L = 2)),
            build(h, G, null, chunk);
          h.ni <= i1 - i0 && S.L < 3;
        )
          ((h.nv = h.ni = 0),
            (h.stack = []),
            S.L === 1 && !S.dense ? (S.dense = !0) : (S.L++, S.L > 2 && (S.k = 0.3)),
            build(h, G, null, chunk));
        ((S.dense = !1), seal(h));
      },
      { owner: 'gear', error: err, maxTriangles: 8e5, ...(tp ? { top: !0 } : {}) },
    );
  } finally {
    g.ni = end;
  }
}
function regroup(g, i0, i1, n, of) {
  const B = Array.from({ length: n }, () => []),
    f = g.f,
    I = g.idx;
  for (let i = i0; i < i1; i += 3) {
    const a = I[i] * 16,
      b = I[i + 1] * 16,
      c = I[i + 2] * 16;
    B[of((f[a] + f[b] + f[c]) / 3, (f[a + 1] + f[b + 1] + f[c + 1]) / 3, (f[a + 2] + f[b + 2] + f[c + 2]) / 3, i)].push(
      I[i],
      I[i + 1],
      I[i + 2],
    );
  }
  const out = [];
  let at = i0;
  for (const b of B) (I.set(b, at), out.push([at, at + b.length]), (at += b.length));
  return out;
}
function piece(g, name, at, rad, coarse, args = {}) {
  if (OFF || g.lod || g.l2side || g.eqDry || g.eqMute) return coarse();
  if (REC && REC.g === g) {
    const R = REC;
    R.flush();
    const outer = R.ops,
      G2 = { name, args, ops: [], m: g.m, flip: g.flip, remap: g.remap, aoK: g.aoK, tier: R.tier },
      i02 = g.ni;
    R.ops = G2.ops;
    let r2;
    try {
      r2 = coarse();
    } finally {
      (R.flush(), (R.ops = outer));
    }
    return (
      g.ni > i02 &&
        ((G2.seed = seedAt(g, i02)),
        outer.push({
          k: 'group',
          name,
          grp: G2,
          m: g.m,
          flip: g.flip,
          aoK: g.aoK,
          remap: g.remap,
          seed: G2.seed,
          i0: i02,
          i1: g.ni,
        })),
      r2
    );
  }
  if (g.l2in || REC) return coarse();
  let T = null;
  if (args.path) {
    const P = args.path.map((p) => xp(g.m, p));
    for (let i = 0; i < P.length; i++)
      for (let s = 0; s < (i ? 4 : 1); s++) {
        const q = tier(i ? lerp3(P[i], P[i - 1], s / 4) : P[0], 0.1, null, REACH, !0);
        q && (!T || q.t > T.t || (q.k || 0) > (T.k || 0)) && (T = q);
      }
  } else T = tier(xp(g.m, at), rad, FACING.has(name) ? xd(g.m, [0, 0, 1]) : null, REACH);
  if (!T) return coarse();
  const G = { name, args, m: g.m, flip: g.flip, remap: g.remap, aoK: g.aoK, tier: T.t },
    { r, ops, i0, i1 } = record(g, coarse, T.t);
  if (
    i1 === i0 ||
    ((G.ops = ops),
    (G.seed = seedAt(g, i0)),
    !PIECES[name] && !SPLIT[name] && !ops.some((o) => OPS[o.k] || o.k === 'group'))
  )
    return r;
  const plan = SPLIT[name]?.(G);
  if (!plan) {
    if (name === 'cables' && !ops.some((o) => o.k === 'harness')) return r;
    if (args.path) {
      let L = 0;
      for (let i = 1; i < args.path.length; i++) L += len(sub(args.path[i], args.path[i - 1]));
      if (L > 1.6) return r;
    }
    return (register(g, G, i0, i1, T), r);
  }
  const ranges = regroup(g, i0, g.ni, plan.chunks.length, plan.of);
  return (
    plan.chunks.forEach((c, k) => {
      const [a, b] = ranges[k];
      if (b === a) return;
      const t = c.at ? tier(c.at, c.rad || 0.3, null, REACH, name === 'cables') : T;
      t && register(g, G, a, b, t, c);
    }),
    r
  );
}
let again = !1;
const on = (g) =>
    again ? ((again = !1), !1) : !OFF && !g.lod && !g.l2side && !g.eqDry && !g.eqMute && (REC ? REC.g === g : !g.l2in),
  wrap = (g, name, at, rad, fn, args) =>
    piece(
      g,
      name,
      at,
      rad,
      () => {
        again = !0;
        try {
          return fn();
        } finally {
          again = !1;
        }
      },
      args,
    );
export { emit, on, piece, tier, wrap };
