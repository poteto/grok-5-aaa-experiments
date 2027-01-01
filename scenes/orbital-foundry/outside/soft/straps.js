import * as __L1 from '../../lib/l1snap.js';

import { add, sub, mul, mad, dot, len, dist, norm, mix, clamp, smooth, toW, toL, dirW, perp, cross } from './math.js';
import { Rope } from './rope.js';
import { faceOf } from './shape.js';
/* 
                                                                                                           
                                                                                                        
                                                                           
 */
/*                                                                                                       */
export const HANDLE_CLEAR = 0.16;
const POST_R = 0.011;
export function unitHandle(spec, H) {
  const h = spec.h,
    core = spec.core;
  let F = faceOf(H.face);
  const P = (c) => c.map((v, i) => v * h[i]);
  let grip = H.at || H.point,
    axis = H.axis;
  if (H.a && H.b) {
    const A = P(H.a),
      B = P(H.b),
      n0 = [0, 0, 0];
    if (F) n0[F.a] = F.s;
    const up0 = norm(add(n0, H.lean || [0, 0, 0]));
    grip ||= mad(mix(A, B, 0.5), up0, (H.rise ?? 0.07) + 0.004);
    axis ||= sub(B, A);
  }
  grip = Array.from(grip);
  if (!F) {
    const u = grip.map((v, i) => v / h[i]),
      k = Math.abs(u[0]) >= Math.abs(u[1]) ? 0 : 1;
    F = faceOf((u[k] >= 0 ? '+' : '-') + 'xy'[k]);
  }
  const n = [0, 0, 0];
  n[F.a] = F.s;
  axis = norm(axis || (F.a === 1 ? [1, 0, 0] : [0, 1, 0]), [0, 1, 0]);
  let k = F.a,
    sg = F.s;
  if (k === 2) {
    k = Math.abs(grip[0]) / h[0] >= Math.abs(grip[1]) / h[1] ? 0 : 1;
    sg = Math.sign(grip[k]) || 1;
  }
  const o = 1 - k,
    fn = [0, 0, 0];
  fn[k] = sg;
  let ax = axis;
  {
    const fl = perp(axis, fn);
    if (Math.hypot(...fl) > 0.3) {
      ax = norm(fl);
      const sq = [0, 0, 0],
        m = Math.abs(ax[o]) >= Math.abs(ax[2]) ? o : 2;
      sq[m] = Math.sign(ax[m]) || 1;
      ax = Math.abs(ax[m]) > 0.85 ? sq : norm(mix(ax, sq, 0.6));
    }
  }
  const alongZ = Math.abs(ax[2]) > 0.7,
    bar = alongZ ? 0.042 : 0.05,
    bend = alongZ ? 0.014 : 0.018;
  let shift = 0;
  for (const j of [o, 2]) {
    const e = Math.abs(ax[j]) * (bar + bend),
      lim = h[j] - (j === 2 ? 0.05 : 0.03) - e;
    if (e > 0.02 && lim > 0) {
      const over = grip[j] - clamp(grip[j], -lim, lim);
      if (over) shift = clamp(-over / ax[j], -bar, bar);
    }
  }
  const mid = mad(grip, ax, shift);
  const g0 = mad(mid, ax, -bar),
    g1 = mad(mid, ax, bar);
  const inward = mul(fn, -1);
  let back = norm(perp(inward, ax), inward);
  const stand = Math.abs(grip[k]) - h[k];
  const drop = clamp(stand - 0.012, 0.025, alongZ ? 0.03 : 0.05);
  const e0 = mad(mad(g0, ax, -bend), back, bend),
    e1 = mad(mad(g1, ax, bend), back, bend);
  const t0 = mad(e0, back, Math.max(0.004, drop - bend)),
    t1 = mad(e1, back, Math.max(0.004, drop - bend));
  const c0 = mad(g0, ax, -bend),
    c1 = mad(g1, ax, bend);
  const bez = (p, c, q, t) => mix(mix(p, c, t), mix(c, q, t), t);
  const pts = [
    t0,
    mix(t0, e0, 0.5),
    e0,
    bez(e0, c0, g0, 0.5),
    g0,
    mid.slice(),
    g1,
    bez(e1, c1, g1, 0.5),
    e1,
    mix(t1, e1, 0.5),
    t1,
  ];
  const posts = [t0, t1].map((tip) => {
    const knee = tip.slice();
    knee[k] = sg * (h[k] + 0.016);
    const foot = knee.slice();
    foot[k] = sg * (h[k] + 0.004);
    foot[2] = clamp(foot[2], -h[2] + 0.02, core - 0.02);
    foot[o] = clamp(foot[o], -h[o] + 0.04, h[o] - 0.04);
    return { tip, knee, foot };
  });
  const U = {
    grip,
    shift,
    axis: ax,
    up: n,
    pts,
    posts,
    feet: posts.map((p) => p.foot),
    fn,
    out: mul(back, -1),
    face: (sg > 0 ? '+' : '-') + 'xy'[k],
    k,
    o,
  };
  if (!H.hold) return U;
  const clear = H.clear ?? HANDLE_CLEAR,
    half = clear / 2 + POST_R,
    r = 0.01;
  const at = (a, d) => mad(mad(grip, ax, a), back, d);
  const dn = Math.max(drop, r + 0.006),
    leg = (r + dn) / 2,
    q = r * 0.25,
    g = half - r;
  const T0 = at(-half, dn),
    T1 = at(half, dn);
  const P2 = [
    T0,
    at(-half, leg),
    at(-half, r),
    at(-(half - q), q),
    at(-g, 0),
    mid.slice(),
    at(g, 0),
    at(half - q, q),
    at(half, r),
    at(half, leg),
    T1,
  ];
  const posts2 = [T0, T1].map((tip) => {
    const knee = tip.slice();
    knee[k] = sg * (h[k] + 0.016);
    const foot = knee.slice();
    foot[k] = sg * (h[k] + 0.004);
    foot[2] = clamp(foot[2], -h[2] + 0.02, core - 0.02);
    foot[o] = clamp(foot[o], -h[o] + 0.04, h[o] - 0.04);
    return { tip, knee, foot };
  });
  return { ...U, pts: P2, posts: posts2, clear, half };
}
export function strapDefs(spec, shape) {
  const out = [];
  for (const H of spec.handles || []) {
    if (spec.unit) {
      const U = unitHandle(spec, H);
      out.push({
        kind: 'handle',
        pts: U.pts,
        w: H.w || 0.026,
        across: norm(cross(U.axis, U.out), [0, 0, 1]),
        n: U.up,
        axis: U.axis,
        def: { ...H, rise: Math.max(H.rise || 0.06, 0.06) },
        k: 19,
        look: 'web',
        grip: true,
        rooted: true,
        U,
      });
      continue;
    }
    const F = faceOf(H.face),
      A = shape.unit(H.a, 0.004),
      Bp = shape.unit(H.b, 0.004),
      n = [0, 0, 0];
    n[F.a] = F.s;
    const up = norm(add(n, H.lean || [0, 0, 0])),
      N = 10,
      pts = [];
    const off = H.at ? sub(H.at, mix(A.p, Bp.p, 0.5)) : mul(up, H.rise);
    for (let i = 0; i <= N; i++) {
      const u = i / N,
        s = Math.sin(Math.PI * u);
      pts.push(
        mad(
          mix(A.p, Bp.p, u - 0.06 * Math.sin(2 * Math.PI * u)),
          off,
          H.hold ? Math.min(1, s * 1.25) ** 0.6 : s ** 0.75,
        ),
      );
    }
    out.push({
      kind: 'handle',
      pts,
      w: H.w,
      across: norm(cross(sub(Bp.p, A.p), up)),
      n,
      def: H,
      k: (H.hold ? 12 : 7) * (spec.unit ? 1.6 : 1),
      look: 'web',
      grip: true,
    });
  }
  for (const T of spec.tails || []) {
    const A = shape.unit(T.a, 0.006),
      d = norm(T.dir),
      N = 6,
      pts = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      pts.push(mad(mad(A.p, d, T.len * u), A.n, 0.01 + 0.035 * u * u));
    }
    out.push({
      kind: 'tail',
      pts,
      w: T.w,
      across: norm(cross(d, A.n), [1, 0, 0]),
      n: A.n,
      def: T,
      k: 6,
      look: T.tag ? 'grip' : 'web',
    });
  }
  return out;
}
/*                                                                                  */
var solveStraps__w;
export function solveStraps(...a) {
  return (solveStraps__w ||= __L1.cached('solveStraps', solveStraps__0, (r, d, o) => __L1.sig([r.D, r.strain, o])))(
    ...a,
  );
}
function solveStraps__0(rec, defs, o = {}) {
  const { frames, hz, lat, spec } = rec,
    N3 = lat.N * 3,
    dt = 1 / hz,
    h = spec.h,
    E = clamp(o.energy ?? 1, 0.3, 1.5);
  const disp = (f, p) => add(p, lat.sample(rec.D, p, f * N3));
  return defs.map((S) => {
    const n = S.pts.length - 1,
      out = new Float32Array(frames * (n + 1) * 3);
    if (S.rooted) {
      const mid = S.U.grip;
      let gw = 0,
        off = [0, 0, 0];
      for (let f = 0; f < frames; f++) {
        const core = rec.D[f * N3 + 2];
        let tw = 0,
          tp = null;
        for (const d of rec.dents[f]) {
          if (S.def.who && d.who !== S.def.who) continue;
          const w = d.w * (1 - smooth(0.08, 0.16, dist(d.p, mid)));
          if (w > tw) {
            tw = w;
            tp = d.p;
          }
        }
        gw += (tw - gw) * (tw > gw ? 0.5 : 0.12);
        if (tp) {
          let o = sub(tp, mid);
          const l = len(o);
          if (l > 0.06) o = mul(o, 0.06 / l);
          off = gw < 0.05 ? o : mix(off, o, 0.5);
        }
        const sh = mix([0, 0, core], off, gw);
        for (let i = 0; i <= n; i++) out.set(add(S.pts[i], sh), (f * (n + 1) + i) * 3);
      }
      return out;
    }
    const goalL = (f) => {
      const a = lat.sample(rec.D, S.pts[0], f * N3),
        b = S.kind === 'tail' ? a : lat.sample(rec.D, S.pts[n], f * N3);
      return S.pts.map((p, i) => add(p, mix(a, b, i / n)));
    };
    let G = goalL(0),
      F = rec.F[0];
    const R = new Rope(
      G.map((p) => toW(F, p)),
      { stiff: 0.12, damp: 5, visc: 0.08, radius: 0.006 },
    );
    R.goal = new Float64Array((n + 1) * 3);
    R.goalK = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        m = S.kind === 'tail' ? u : Math.sin(Math.PI * u);
      R.goalK[i] = (S.k * (1.6 - 1.1 * m)) / E;
    }
    const sub_ = 6,
      hh = dt / sub_;
    let prevW = G.map((p) => toW(F, p)),
      gripW = 0,
      gripP = null;
    const keep = (X, q, m) => {
      const l = toL(F, [X[q], X[q + 1], X[q + 2]]),
        sq = rec.strain[fi] * 2 * h[2],
        sd = rec.side[fi];
      if (spec.unit) {
        const e = [
          h[0] + 0.01 - Math.abs(l[0]),
          h[1] + 0.01 - Math.abs(l[1]),
          Math.min(l[2] + h[2] - sq, h[2] - l[2]) + 0.01,
        ];
        if (e[0] > 0 && e[1] > 0 && e[2] > 0) {
          const k = e[0] < e[1] ? 0 : 1;
          l[k] += Math.sign(l[k] || 1) * e[k];
          X.set(toW(F, l), q);
        }
        return;
      }
      const lo = [-h[0], -h[1], -h[2] + (sd > 0 ? sq : 0)],
        hi = [h[0], h[1], h[2] - (sd < 0 ? sq : 0)],
        pad = 0.012 + m;
      const pen = [0, 1, 2].map((k) => Math.min(l[k] - lo[k], hi[k] - l[k]) + pad);
      if (pen[0] > 0 && pen[1] > 0 && pen[2] > 0) {
        const k = pen[0] < pen[1] ? (pen[0] < pen[2] ? 0 : 2) : pen[1] < pen[2] ? 1 : 2;
        l[k] += (l[k] - lo[k] < hi[k] - l[k] ? -1 : 1) * pen[k];
        X.set(toW(F, l), q);
      }
      const c = rec.chest[fi];
      if (c) {
        const d = sub(l, c.c),
          w = dot(d, c.n);
        if (w < 0.01 && Math.abs(dot(d, c.x)) < c.w + 0.03 && Math.abs(dot(d, c.y)) < c.h + 0.1)
          X.set(toW(F, mad(l, c.n, 0.01 - w)), q);
      }
    };
    let fi = 0;
    for (let f = 0; f < frames; f++) {
      fi = f;
      F = rec.F[f];
      G = goalL(f);
      let tw = 0,
        tp = null;
      if (S.kind === 'handle')
        for (const d of rec.dents[f]) {
          if (S.def.who && d.who !== S.def.who) continue;
          const mid = S.pts[n >> 1],
            base = mix(S.pts[0], S.pts[n], 0.5),
            dd = S.rooted ? dist(d.p, mid) : Math.min(dist(d.c, base), dist(d.p, mid));
          const w =
            d.w *
            (S.rooted ? 1 - smooth(0.1, 0.2, dd) : S.def.hold ? 1 - smooth(0.12, 0.3, dd) : 1 - smooth(0.06, 0.14, dd));
          if (w > tw) {
            tw = w;
            tp = d.p;
          }
        }
      if (tp) gripP = S.rooted ? tp : gripP && gripW > 0.01 ? mix(gripP, tp, 0.5) : tp;
      gripW += (tw - gripW) * (S.rooted && tw > gripW ? 0.6 : 0.25);
      if (gripW > 0.01 && gripP) {
        const mid = G[n >> 1];
        let off = sub(gripP, mid);
        const l = len(off);
        const lim = S.def.hold ? 0.2 : 0.12;
        if (l > lim) off = mul(off, lim / l);
        G = G.map((p, i) =>
          mad(
            p,
            off,
            gripW *
              (S.rooted ? Math.min(1, Math.min(i, n - i) / 4) : Math.min(1, Math.sin((Math.PI * i) / n) * 1.3) ** 0.8),
          ),
        );
      }
      const W = G.map((p) => toW(F, p));
      const va = mul(sub(W[0], prevW[0]), hz),
        vb = mul(sub(W[n], prevW[n]), hz);
      R.ref.set([...va, ...vb]);
      for (let s = 1; s <= sub_; s++) {
        const u = s / sub_;
        for (let i = 0; i <= n; i++)
          for (let c = 0; c < 3; c++) R.goal[i * 3 + c] = prevW[i][c] + (W[i][c] - prevW[i][c]) * u;
        R.pin(0, [R.goal[0], R.goal[1], R.goal[2]]);
        if (S.kind === 'handle') {
          R.pin(n, [R.goal[n * 3], R.goal[n * 3 + 1], R.goal[n * 3 + 2]]);
          if (gripW > 0.6) R.pin(n >> 1, [R.goal[(n >> 1) * 3], R.goal[(n >> 1) * 3 + 1], R.goal[(n >> 1) * 3 + 2]]);
          else R.free(n >> 1);
        }
        R.step(hh, null, keep, s % 2 === 0);
        if (S.kind === 'handle') R.reach(1.25);
        else R.reach(1.02);
      }
      for (let i = 1; i <= n; i++) {
        const q = i * 3,
          d = [R.X[q] - W[i][0], R.X[q + 1] - W[i][1], R.X[q + 2] - W[i][2]],
          l = len(d),
          m = S.kind === 'tail' ? S.def.len * 0.8 : S.def.rise * 1.0;
        if (l > m) for (let c = 0; c < 3; c++) R.X[q + c] = W[i][c] + (d[c] * m) / l;
      }
      for (let i = 0; i <= n; i++) out.set(toL(F, [R.X[i * 3], R.X[i * 3 + 1], R.X[i * 3 + 2]]), (f * (n + 1) + i) * 3);
      prevW = W;
    }
    return out;
  });
}
