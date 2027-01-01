import { Geo, VS, I4, rng } from './geo.js';
import { NAMES } from './mats.js';
import { dense } from './l2-geo.js';
import { off } from '../l2/kit.js';
import { close as inView, filmPx, lit } from './l2-frame-views.js';
const P = Geo.prototype,
  PRIM = [
    'box',
    'lathe',
    'tube',
    'sweep',
    'plate',
    'ngon',
    'arc',
    'pipe',
    'grid',
    'strap',
    'face',
    'poly',
    'cyl',
    'ball',
    'torus',
    'ring',
  ],
  ORIG = Object.fromEntries(PRIM.map((n) => [n, P[n]]));
let S = null;
function open(g, k, a) {
  if (!S || g !== S.g || S.leaf || g.eqDry) return null;
  const op = {
    k,
    a,
    m: g.m,
    flip: g.flip,
    i0: g.ni,
    v0: g.nv,
    aoK: g.aoK,
    remap: g.remap,
    mid: g.mid,
    seg: g.seg,
    kids: null,
    tag: S.tag,
  };
  return ((S.cur ? (S.cur.kids ||= []) : S.ops).push(op), (op.up = S.cur), (S.cur = op), op);
}
function close(g, op) {
  if (
    ((op.i1 = g.ni),
    (op.v1 = g.nv),
    (op.first = g.ni > op.i0 ? g.idx[op.i0] : -1),
    (op.seed = g.seed),
    (op.ao = g.ao),
    g.ni > op.i0)
  ) {
    const o = g.idx[op.i0] * VS;
    ((op.mat = NAMES[g.u[o + 15] & 1023]), (op.ao0 = g.f[o + 13]), (op.ew = g.f[o + 8]), (op.eh = g.f[o + 9]));
  }
  ((S.cur = op.up), (op.up = null), op.i1 <= op.i0 && (S.cur ? S.cur.kids : S.ops).pop());
}
function rec(g, k, a, fn, leaf) {
  const op = open(g, k, a);
  if (!op) return fn();
  leaf && (S.leaf = !0);
  try {
    return fn();
  } finally {
    (leaf && (S.leaf = !1), close(g, op));
  }
}
const recording = (g) => !!S && S.g === g && !S.leaf;
function keep(fn) {
  if (!S || S.leaf) return fn();
  S.leaf = !0;
  try {
    return fn();
  } finally {
    S.leaf = !1;
  }
}
function tag(t, fn) {
  if (!S) return fn();
  const was = S.tag;
  S.tag = t;
  try {
    return fn();
  } finally {
    S.tag = was;
  }
}
const HOOK = {};
for (const n of PRIM)
  HOOK[n] = function (...a) {
    if (!S || this !== S.g || S.leaf || this.eqDry) return ORIG[n].apply(this, a);
    const op = open(this, n, a);
    S.leaf = !0;
    try {
      return ORIG[n].apply(this, a);
    } finally {
      ((S.leaf = !1), close(this, op));
    }
  };
function grab(g, i0, i1) {
  let lo = 1e9,
    hi = -1;
  for (let i = i0; i < i1; i++) {
    const v = g.idx[i];
    (v < lo && (lo = v), v > hi && (hi = v));
  }
  const idx = new Uint32Array(i1 - i0);
  if (hi - lo < (i1 - i0) * 2 + 64) {
    for (let i = i0; i < i1; i++) idx[i - i0] = g.idx[i] - lo;
    return { u: g.u.slice(lo * VS, (hi + 1) * VS), idx };
  }
  const map = new Map(),
    u = [];
  for (let i = i0; i < i1; i++) {
    const v = g.idx[i];
    let w = map.get(v);
    (w === void 0 && ((w = map.size), map.set(v, w), u.push(v)), (idx[i - i0] = w));
  }
  const U = new Uint32Array(u.length * VS);
  return (u.forEach((v, w) => U.set(g.u.subarray(v * VS, v * VS + VS), w * VS)), { u: U, idx });
}
function emit(h, C) {
  const nv = C.u.length / VS;
  for (; h.nv + nv > h.cap;) h.grow();
  if ((h.u.set(C.u, h.nv * VS), h.ni + C.idx.length > h.idx.length)) {
    const n = new Uint32Array(Math.max(h.idx.length * 2, h.ni + C.idx.length));
    (n.set(h.idx.subarray(0, h.ni)), (h.idx = n));
  }
  for (let i = 0; i < C.idx.length; i++) h.idx[h.ni++] = C.idx[i] + h.nv;
  h.nv += nv;
}
function bounds(g, i0, i1) {
  const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9],
    st = Math.max(1, ((i1 - i0) / 400) | 0);
  for (let i = i0; i < i1; i += st) {
    const o = g.idx[i] * VS;
    for (let a = 0; a < 3; a++) {
      const x = g.f[o + a];
      (x < b[a] && (b[a] = x), x > b[a + 3] && (b[a + 3] = x));
    }
  }
  return b;
}
function fill(g, list, i0, i1, whole) {
  const out = [];
  let at = i0;
  const gap = (a, b) => {
    b > a && out.push({ k: 'raw', i0: a, i1: b, C: grab(g, a, b) });
  };
  for (const op of list)
    op.i0 < at ||
      op.i1 > i1 ||
      g.idx[op.i0] !== op.first ||
      (gap(op.i0, op.i1),
      (at = op.i1),
      (op.C = grab(g, op.i0, op.i1)),
      op.kids &&
        (!whole(op) || op.k === 'handrail' || op.k === 'latch') &&
        (op.kids = fill(g, op.kids, op.i0, op.i1, whole)),
      out.push(op));
  return (gap(at, i1), out);
}
function assembly(g, name, fn, H, o = {}) {
  if (S || g.lod || g.l2side || g.l2in || g.eqDry || g.mid || off('frame') || globalThis.__cfg?.bay?.noDetail)
    return fn();
  const i0 = g.ni;
  S = { g, ops: [], cur: null, leaf: !1, tag: o.tag || name };
  for (const n of PRIM) P[n] = HOOK[n];
  let r, ops;
  try {
    r = fn();
  } finally {
    ((ops = S.ops), (S = null));
    for (const n of PRIM) P[n] = ORIG[n];
  }
  const end = g.ni,
    m0 = g.m,
    f0 = g.flip,
    rm = g.remap;
  try {
    const whole = (op) => !!(H.whole && H.whole.has(op.k)),
      live = ops.filter((op) => op.i1 <= end && g.idx[op.i0] === op.first && (!o.pick || o.pick(op)));
    if (o.take) return (o.take(live), r);
    const size = o.size || 1.6,
      max = (o.max || 6e3) * 3;
    let chunk = [],
      B = null,
      n = 0,
      c = 0,
      solo = !1;
    const ext = (b) => Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]),
      flush = () => {
        if (!chunk.length) return;
        const a = chunk[0].i0,
          b = chunk[chunk.length - 1].i1,
          bb = B,
          ops2 = chunk,
          long = solo;
        ((chunk = []), (B = null), (n = 0));
        const cx = (bb[0] + bb[3]) / 2,
          cy = (bb[1] + bb[4]) / 2,
          cz = (bb[2] + bb[5]) / 2,
          sr = Math.hypot(bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]) / 2;
        if (long && (o.longIn === !1 || /^(haz|perf|track|darkG)$/.test(ops2[0].mat))) return;
        const px = filmPx(cx, cy, cz, sr) || 0.003,
          top = inView(cx, cy, cz, Math.min(long ? 1.2 : 0.8, sr), 3, sr);
        if (long && !top) return;
        const first = filmPx(cx, cy, cz, sr, 5) > 0,
          quiet =
            long ||
            ext(bb) < (o.small ?? 0.12) ||
            b - a < (o.min ?? 150) ||
            !lit(cx, cy, cz, sr) ||
            (!first && (ext(bb) < 0.4 || o.second === !1));
        let E = [px * (o.film || 1.1) * (first ? 1 : 0.85)],
          L = [2];
        if (quiet) {
          if (!top || b - a < (o.min ?? 150)) return;
          E = [Math.min(px * 0.68, top.error * 1.5)];
        }
        top && (E.push(Math.min(top.error, E[0] * 0.7)), L.push(3));
        const list = fill(g, ops2, a, b, whole),
          seed0 = (a * 2654435761) >>> 0;
        ((g.ni = a),
          (g.m = I4()),
          (g.flip = !1),
          dense(
            g,
            `frame-${name}-${c++}`,
            () => {
              g.ni = b;
            },
            (h, lv) => {
              if (
                ((h.lv = L[lv - 1]),
                (h.edge = top ? top.edge : 0.004),
                (h.k = top ? top.k : 1),
                (h.H = H),
                (h.r = rng(seed0 || 1)),
                (h.aoK = 1),
                h.lv < 3 || list.length < 2)
              )
                replay(h, list);
              else
                for (const op of list) {
                  if (op.b) {
                    const q = op.b,
                      c2 =
                        op.v === void 0
                          ? (op.v = inView(
                              (q[0] + q[3]) / 2,
                              (q[1] + q[4]) / 2,
                              (q[2] + q[5]) / 2,
                              Math.min(1.2, ext(q) * 0.6) + 0.1,
                              3,
                              Math.max(sr * 0.7, ext(q) * 0.6),
                            ))
                          : op.v;
                    ((h.lv = c2 && c2.k < 7.5 ? 3 : 2), c2 && ((h.edge = c2.edge), (h.k = c2.k)));
                  }
                  one(h, op);
                }
              (h.ni || emit(h, list[0].C), (h.m = I4()), (h.flip = !1), (h.remap = rm), (h.ao = 1), (h.aux = 0));
            },
            { owner: 'frame', error: E, top: !!top },
          ),
          (g.ni = end));
      };
    for (const op of live) {
      const b = bounds(g, op.i0, op.i1);
      if (((op.b = b), ext(b) > 1.4)) {
        (flush(), (chunk = [op]), (B = b), (solo = !0), flush(), (solo = !1));
        continue;
      }
      if (chunk.length) {
        const last = chunk[chunk.length - 1].i1,
          q = op.i0 > last && op.i0 - last <= (o.gap || 600) ? bounds(g, last, op.i0) : b,
          U = [
            Math.min(B[0], b[0], q[0]),
            Math.min(B[1], b[1], q[1]),
            Math.min(B[2], b[2], q[2]),
            Math.max(B[3], b[3], q[3]),
            Math.max(B[4], b[4], q[4]),
            Math.max(B[5], b[5], q[5]),
          ];
        ext(U) > size ||
        n > max ||
        op.i0 - last > (o.gap || 600) ||
        (op.i0 > last && g.l2?.some((p) => p.range[1] && p.range[0] >= last && p.range[0] < op.i0))
          ? (flush(), (B = b))
          : (B = U);
      } else B = b;
      (chunk.push(op), (n += op.i1 - op.i0));
    }
    flush();
  } catch (e) {
    console.log('l2 frame skipped ' + name + ' ' + (e?.stack || e));
  } finally {
    ((g.ni = end), (g.m = m0), (g.flip = f0));
  }
  return r;
}
function replay(h, list) {
  for (const op of list) one(h, op);
}
function one(h, op) {
  if (op.k === 'raw') return emit(h, op.C);
  ((h.m = op.m), (h.flip = op.flip), (h.remap = op.remap), (h.aoK = op.aoK), (h.ao = 1), (h.aux = 0), (h.sd = op.seed));
  const f = h.H[op.k];
  if (f) {
    const n0 = h.ni,
      v0 = h.nv;
    if (f(h, op.a, op) !== !1) {
      ((h.ao = 1), (h.aux = 0));
      return;
    }
    ((h.ni = n0), (h.nv = v0));
  }
  op.kids && !(h.H.whole && h.H.whole.has(op.k)) ? replay(h, op.kids) : emit(h, op.C);
}
function wrap(P2) {
  const W = { ...P2 };
  for (const k of Object.keys(P2)) typeof P2[k] == 'function' && (W[k] = (...a) => keep(() => P2[k](...a)));
  return (
    (W.ext = P2.ext),
    (W.gusset = P2.gusset),
    (W.bolt = (g, x, y, z, r = 0.006, mat) =>
      rec(g, 'pbolt', [x, y, z, r, mat], () => P2.bolt(g, x, y, z, r, mat), !0)),
    (W.bolts4 = (g, w, h, z, r = 0.006, mat) => {
      for (const a of [-1, 1]) for (const b of [-1, 1]) W.bolt(g, (a * w) / 2, (b * h) / 2, z, r, mat);
    }),
    (W.handrail = (g, a, b, up, o = {}) => rec(g, 'handrail', [a, b, up, o], () => P2.handrail(g, a, b, up, o))),
    W
  );
}
export { assembly, emit, keep, one, rec, recording, tag, wrap };
