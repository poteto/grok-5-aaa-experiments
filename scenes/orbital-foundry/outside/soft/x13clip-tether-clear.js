import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  mix,
  len,
  dist,
  norm,
  clamp,
  smooth,
  ease as glide,
  perp,
  toW,
  toL,
  dirW,
  fromMat,
} from './math.js';
const FIX = {
  work: {
    'waist-A': {
      corner: {
        bar: 'fwd-0',
        start: [0.19, 0.072, 0.023],
        c1: [0.025, -0.027, -0.13],
        c2: [-0.115, -0.078, -0.008],
        f1: 0.35,
        f2: 0.3,
        hold: 1.4,
        gone: 3.0,
      },
      from: [3.0, 3.8],
      thigh: { R: [0.19, 0.178] },
      worn: [{ a: [-0.15, 0.09, 0.27], b: [-0.15, 0.09, 0.36], r: 0.085 }],
    },
    'waist-B': {
      tool: { lo: [-0.03, -0.155, -0.025], hi: [0.03, 0.2, 0.08], r: 0.032, way: [0, -1, 0] },
      eye: [0.025, 0.0, 0],
    },
  },
};
/*                                                                                     */
function spread(D, n, R) {
  const O = [];
  for (let i = 0; i <= n; i++) {
    let best = [0, 0, 0],
      bm = 0,
      sum = [0, 0, 0];
    for (let k = -R; k <= R; k++) {
      const j = i + k;
      if (j < 0 || j > n) continue;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * k) / (R + 1)),
        v = mul(D[j], w),
        m = len(v);
      sum = add(sum, v);
      if (m > bm) {
        bm = m;
        best = v;
      }
    }
    const e = smooth(0, 2.5, Math.min(i, n - i));
    O.push(bm > 1e-7 ? mul(norm(add(sum, mul(best, 2))), bm * e) : [0, 0, 0]);
  }
  return O;
}
/*                                                 */
function ease(F, n, R) {
  const N = F.length,
    hold = Math.round(R / 2);
  const A = F.map((_, f) => {
    const o = [];
    for (let i = 0; i <= n; i++) {
      let b = F[f][i],
        m = len(b);
      for (let k = -hold; k <= hold; k++) {
        const v = F[clamp(f + k, 0, N - 1)][i],
          l = len(v);
        if (l > m) {
          m = l;
          b = v;
        }
      }
      o.push(b);
    }
    return o;
  });
  return A.map((_, f) => {
    const o = [];
    for (let i = 0; i <= n; i++) {
      let s = [0, 0, 0],
        ws = 0;
      for (let k = -hold; k <= hold; k++) {
        const w = 1 - Math.abs(k) / (hold + 1);
        s = mad(s, A[clamp(f + k, 0, N - 1)][i], w);
        ws += w;
      }
      o.push(mul(s, 1 / ws));
    }
    return o;
  });
}
/*                                     */
function ease1(F, R) {
  const N = F.length,
    at = (A, f) => A[clamp(f, 0, N - 1)];
  const A = F.map((_, f) => {
    let m = 0;
    for (let k = -R; k <= R; k++) m = Math.max(m, at(F, f + k));
    return m;
  });
  return A.map((_, f) => {
    let s = 0,
      ws = 0;
    for (let k = -R; k <= R; k++) {
      const w = 1 - Math.abs(k) / (R + 1);
      s += w * at(A, f + k);
      ws += w;
    }
    return s / ws;
  });
}
/*                                                                                   */
function swingEnd(Q, att, by, last) {
  const n = Q.length - 1,
    e = last ? n : 0,
    p = mad(att, norm(sub(add(Q[e], by), att)), dist(Q[e], att)),
    d = sub(p, Q[e]);
  return Q.map((q, i) => mad(q, d, last ? i / n : 1 - i / n));
}
/*                                                                                */
function roundBox(P, frames, X, hz) {
  const n = P[0].length - 1,
    way = norm(X.way);
  const inside = (p) => {
    let d = 0;
    for (let k = 0; k < 3; k++) {
      const e = Math.max(X.lo[k] - p[k], p[k] - X.hi[k], 0);
      d += e * e;
    }
    return d < X.r * X.r;
  };
  const out = (p) => {
    let m = 0;
    while (m < 0.2 && inside(mad(p, way, m))) m += 0.005;
    return m;
  };
  const shape = (i, c) => {
    const w = i < c ? (c - i) / (X.back ?? 12) : (i - c) / Math.max(1, n - c);
    return w >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * w);
  };
  const L = P.map((Q, f) => (frames[f] ? Q.map((q) => toL(frames[f], q)) : null));
  let c = n - 4,
    most = 0;
  for (const Q of L)
    if (Q)
      for (let i = 1; i < n; i++) {
        const o = out(Q[i]);
        if (o > most) {
          most = o;
          c = i;
        }
      }
  if (most <= 0) return P;
  const W = P[0].map((_, i) => shape(i, c));
  const need = L.map((Q, f) => {
    if (!Q) return 0;
    if (f % 3 && f !== L.length - 1) return -1;
    const hit = (a) => {
      for (let i = 0; i < n; i++) {
        if (!W[i] && !W[i + 1]) continue;
        for (let s = 0; s < 4; s++) {
          const u = s / 4,
            w = (W[i] + (W[i + 1] - W[i]) * u) * a;
          if (inside([0, 1, 2].map((k) => Q[i][k] + (Q[i + 1][k] - Q[i][k]) * u + way[k] * w))) return true;
        }
      }
      return false;
    };
    if (!hit(0)) return 0;
    let lo = 0,
      hi = 0.16;
    if (hit(hi)) return hi;
    for (let k = 0; k < 7; k++) {
      const m = (lo + hi) / 2;
      if (hit(m)) lo = m;
      else hi = m;
    }
    return hi;
  });
  const A = ease1(need, Math.round(hz * 0.6));
  return P.map((Q, f) => (A[f] > 0 && frames[f] ? Q.map((q, i) => mad(q, dirW(frames[f], way), A[f] * W[i])) : Q));
}
/*                                                                                                              
                                                                                                                        
                                                                                                                       */
function roundCorner(P, L, S, K, hz) {
  const n = P[0].length - 1,
    bar = (S.rails || []).find((r) => r.id === K.bar);
  if (!bar) return P;
  const o = dist(bar.b, L.A[0]) < dist(bar.a, L.A[0]) ? bar.b : bar.a,
    far = o === bar.b ? bar.a : bar.b;
  const up = norm(perp(S.upAt(o), norm(sub(bar.b, bar.a)))),
    out = norm(perp(sub(o, far), up));
  let ax = norm(cross(up, out));
  if (dot(ax, sub(L.A[0], o)) < 0) ax = mul(ax, -1);
  const W = ([a, u, s]) => mad(mad(mad(o, ax, a), up, u), out, s);
  const Lc = (p) => {
    const r = sub(p, o);
    return [dot(r, ax), dot(r, up), dot(r, out)];
  };
  const E0 = Lc(P[0][n]);
  return P.map((Q, f) => {
    const g = 1 - glide(K.hold, K.gone, f / hz);
    if (g <= 0) return Q;
    const att = L.A[f],
      E = Lc(Q[n]),
      mv = sub(E, E0);
    const s0 = Lc(mad(att, norm(sub(W(K.start), att)), dist(Q[0], att)));
    const c1 = add(K.c1, mul(mv, K.f1)),
      c2 = add(add(E, K.c2), [0, 0, -K.f2 * mv[2]]);
    const dense = [];
    for (let k = 0; k <= 48; k++) {
      const t = k / 48,
        u = 1 - t;
      dense.push(
        [0, 1, 2].map((j) => u * u * u * s0[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t * t * t * E[j]),
      );
    }
    const acc = [0];
    for (let i = 1; i < dense.length; i++) acc.push(acc[i - 1] + dist(dense[i], dense[i - 1]));
    const tot = acc[acc.length - 1];
    let j = 0;
    const R = Q.map((q, i) => {
      if (i === n) return q;
      const s = (tot * i) / n;
      while (j < acc.length - 2 && acc[j + 1] < s) j++;
      return mix(q, W(mix(dense[j], dense[j + 1], (s - acc[j]) / (acc[j + 1] - acc[j] || 1))), g);
    });
    const d = sub(mad(att, norm(sub(R[0], att)), dist(Q[0], att)), R[0]);
    return R.map((q, i) => (i === n ? q : mad(q, d, 1 - smooth(0, n / 2, i))));
  });
}
/*                                                                          */
export function clearTethers(lines, S, crew, shot, tool) {
  const T = FIX[shot];
  if (!T || globalThis.__cfg?.tetherClear === false) return;
  for (const L of lines) {
    const X = T[L.id];
    if (!X || !L.rec?.pos || !L.who) continue;
    const { n, frames, hz, pos } = L.rec,
      M = (n + 1) * 3,
      R = Math.round(hz * 0.4);
    let P = [];
    for (let f = 0; f < frames; f++) {
      const o = [];
      for (let i = 0; i <= n; i++) o.push([pos[f * M + i * 3], pos[f * M + i * 3 + 1], pos[f * M + i * 3 + 2]]);
      P.push(o);
    }
    const J = (f) => crew.at(L.who, f / hz);
    if (X.corner) P = roundCorner(P, L, S, X.corner, hz);
    if (X.eye)
      P = P.map((Q, f) => {
        const B = J(f)?.body;
        return B ? swingEnd(Q, L.B[f], dirW(B, X.eye), true) : Q;
      });
    if (X.tool && tool) {
      const F = P.map((_, f) => {
        const m = tool(L.who, f / hz);
        return m && m.length === 16 ? fromMat(m) : null;
      });
      P = roundBox(P, F, X.tool, hz);
    }
    if (X.thigh || X.worn) {
      const need = (f, Q) => {
        const g = X.from ? glide(X.from[0], X.from[1], f / hz) : 1,
          j = g > 0 ? J(f) : null;
        if (!j) return Q.map(() => [0, 0, 0]);
        const K = [
          ...Object.entries(X.thigh || {}).map(([k, [r0, r1]]) => ({ a: j['hip' + k], b: j['knee' + k], r0, r1 })),
          ...(j.body
            ? (X.worn || []).map((w) => ({ a: toW(j.body, w.a), b: toW(j.body, w.b), r0: w.r, r1: w.r }))
            : []),
        ];
        return Q.map((q, i) => {
          let out = [0, 0, 0];
          if (i === 0 || i === n) return out;
          for (const u of [-0.5, 0, 0.5]) {
            const p = mad(q, sub(Q[u < 0 ? i - 1 : i + 1], q), Math.abs(u));
            for (const { a, b, r0, r1 } of K) {
              const e = sub(b, a),
                w = clamp(dot(sub(p, a), e) / (dot(e, e) || 1));
              const r = sub(p, mad(a, e, w)),
                l = len(r),
                Rr = r0 + (r1 - r0) * w;
              if (l < Rr && Rr - l > len(out)) out = mul(norm(perp(r, norm(e)), norm(r)), Rr - l);
            }
          }
          return g < 1 ? mul(out, g) : out;
        });
      };
      for (let pass = 0; pass < 3; pass++) {
        const D = ease(
          P.map((Q, f) => spread(need(f, Q), n, pass ? 3 : 5)),
          n,
          R,
        );
        for (let f = 0; f < frames; f++) for (let i = 1; i < n; i++) P[f][i] = add(P[f][i], D[f][i]);
      }
    }
    const o = Float32Array.from(pos);
    for (let f = 0; f < frames; f++) for (let i = 0; i <= n; i++) o.set(P[f][i], f * M + i * 3);
    L.rec = { ...L.rec, pos: o };
  }
}
/*                                                                                           */
export function clearSolved(sol, shot, bodies) {
  if (!FIX[shot]) return;
  try {
    const held = {};
    const tool = (who, t) => {
      const m = (held[who] ??=
        []
          .concat(bodies?.[who]?.gear?.gearMovers || bodies?.[who]?.gear?.movers || [])
          .find((q) => /\.tool$/.test(q?.id || '') && typeof q.pose === 'function') || null);
      return m ? m.pose(t) : null;
    };
    clearTethers(sol.lines, sol.S, sol.crew, shot, tool);
  } catch (e) {
    console.warn('[soft] tether clearance skipped:', e?.message || e);
  }
}
