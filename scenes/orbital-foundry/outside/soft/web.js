import * as __L1 from '../../lib/l1snap.js';

import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  perp,
  anyPerp,
  toW,
  toL,
  rng,
  rot,
} from './math.js';
import { pushOut, pushSeg } from './rope.js';
import { segClear, segDist, waistPoint } from './tether.js';
import { ringPoint } from './gear.js';
/*                                                                           */
export function segBox(p, q, F, h, pad = 0) {
  const a = toL(F, p),
    b = toL(F, q);
  let t0 = 0,
    t1 = 1;
  for (let k = 0; k < 3; k++) {
    const d = b[k] - a[k],
      e = h[k] + pad;
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(a[k]) > e) return false;
      continue;
    }
    let u = (-e - a[k]) / d,
      v = (e - a[k]) / d;
    if (u > v) [u, v] = [v, u];
    if (u > t0) t0 = u;
    if (v < t1) t1 = v;
    if (t0 > t1) return false;
  }
  return true;
}
/*                                          */
export function viewOf(camAt, at) {
  let c = null;
  try {
    c = camAt && camAt(at);
  } catch (e) {
    c = null;
  }
  if (!c?.position || !c.target) return null;
  const cache = new Map();
  const get = (t) => {
    const k = Math.round(t * 20);
    let v = cache.get(k);
    if (v) return v;
    let c2 = c;
    try {
      c2 = camAt(k / 20) || c;
    } catch (e) {
      /* keep */
    }
    const f = norm(sub(c2.target, c2.position)),
      r = norm(cross(f, c2.up || [0, 1, 0])),
      u = cross(r, f),
      ty = Math.tan(((c2.fovY ?? c2.fov ?? 45) * Math.PI) / 360);
    v = { p: c2.position, f, r, u, ty, tx: (ty * 16) / 9 };
    cache.set(k, v);
    return v;
  };
  const proj = (p, t) => {
    const v = get(t),
      d = sub(p, v.p),
      z = dot(d, v.f);
    return [dot(d, v.r) / (z * v.tx), dot(d, v.u) / (z * v.ty), z];
  };
  return {
    get,
    proj,
    far: dist(c.position, c.target) > 14,
    inFrame: (p, t, m = 0.95) => {
      const [x, y, z] = proj(p, t);
      return z > 0.1 && Math.abs(x) < m && Math.abs(y) < m;
    },
    /*                                                  */
    hidden: (p, t, C) => {
      const e = get(t).p;
      return segClear(e, p, C) < -0.01;
    },
    /*                                                                      */
    overBox: (p, t, F, h, pad = 0.04) => {
      const e = get(t).p,
        d = sub(p, e);
      return segBox(e, mad(p, d, 3 / (len(d) || 1)), F, h, pad);
    },
    behindBox: (p, t, F, h) => segBox(get(t).p, p, F, h, 0.01),
    toward: (p, t) => norm(sub(get(t).p, p)),
  };
}
/*                                                                                                         */
export function kinks(seed = 1, m = 4) {
  const R = rng(Math.floor(seed * 7919) + 101),
    w = [];
  for (let i = 0; i < m; i++) w.push(0.6 + R() * 0.9);
  const tot = w.reduce((a, b) => a + b, 0);
  const base = m === 3 ? [0.95, 0.1, -0.85] : m === 4 ? [1.1, 0.3, -0.6, -0.7] : [1.0, 0.45, -0.5, 0.15, -0.85];
  const th = base.map((v) => v + (R() - 0.5) * 0.25);
  if (R() < 0.5) {
    th.reverse();
    for (let i = 0; i < m; i++) th[i] = -th[i];
  }
  const ph = base.map((_, i) => (R() - 0.5) * 0.7);
  return { w: w.map((v) => v / tot), th, ph };
}
/*                                                                            */
export function kinked(a, b, L, K, out, n = 24, lag = null) {
  const ch = sub(b, a),
    d = len(ch),
    ax = norm(ch, [1, 0, 0]);
  const o1 = norm(perp(out, ax), anyPerp(ax)),
    o2 = cross(ax, o1),
    m = K.w.length;
  const build = (g) => {
    const P = [[0, 0, 0]];
    let p = [0, 0, 0];
    for (let i = 0; i < m; i++) {
      const t = clamp(K.th[i] * g, -2.2, 2.2),
        f = K.ph[i] * g;
      p = mad(p, [Math.cos(t) * Math.cos(f), Math.sin(t) * Math.cos(f), Math.sin(f)], K.w[i] * L);
      P.push(p);
    }
    return P;
  };
  let P;
  if (d >= L - 1e-5) P = null;
  else {
    let lo = 0,
      hi = 2.4;
    for (let i = 0; i < 20; i++) {
      const g = (lo + hi) / 2;
      if (build(g)[m][0] > d) lo = g;
      else hi = g;
    }
    P = build(lo);
  }
  const C = [];
  let s = 0;
  for (let i = 0; i <= m; i++) {
    let p = mix(a, b, s);
    if (P) {
      const e = P[m],
        q = P[i];
      p = mad(mad(mad(p, ax, q[0] - e[0] * s), o1, q[1] - e[1] * s), o2, q[2] - e[2] * s);
    }
    C.push(p);
    if (i < m) s += K.w[i];
  }
  const S = [0];
  for (let i = 1; i <= m; i++) S.push(S[i - 1] + dist(C[i], C[i - 1]));
  const tot = S[m] || 1,
    pts = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * tot;
    while (j < m - 1 && S[j + 1] < x) j++;
    pts.push(mix(C[j], C[j + 1], clamp((x - S[j]) / (S[j + 1] - S[j] || 1))));
  }
  if (P) {
    const it = Math.max(2, Math.round(n / 5)),
      off = (i) => sub(pts[i], mix(a, b, i / n));
    let d0 = 0;
    for (let i = 1; i < n; i++) d0 = Math.max(d0, len(off(i)));
    for (let k = 0; k < it; k++) {
      const Q = pts.slice();
      for (let i = 1; i < n; i++) pts[i] = mix(Q[i], mix(Q[i - 1], Q[i + 1], 0.5), 0.6);
    }
    let d1 = 0;
    for (let i = 1; i < n; i++) d1 = Math.max(d1, len(off(i)));
    const g = Math.min(1.5, d0 / (d1 || 1));
    for (let i = 1; i < n; i++) pts[i] = mad(mix(a, b, i / n), off(i), g);
  }
  if (lag) for (let i = 1; i < n; i++) pts[i] = mad(pts[i], lag, Math.sin((Math.PI * i) / n));
  return pts;
}
/*                                                                                                     */
function clearLine(pts, C, hull, m = 0.02) {
  const n = pts.length - 1,
    X = new Float64Array(3);
  let best = 0,
    bi = 0,
    bv = null;
  for (let i = 1; i < n; i++) {
    X.set(pts[i]);
    let hit = pushOut(X, 0, C, m);
    if (hull) hit += hull(X, 0, m);
    if (hit > best) {
      best = hit;
      bi = i;
      bv = sub(Array.from(X), pts[i]);
    }
  }
  return { v: bv || [0, 0, 0], i: bi || n / 2 };
}
/*                                                                                                                     */
function roundEdge(a, b, h, k, sg, m = 0.035) {
  const o = 1 - k,
    e = [h[0] + m, h[1] + m, h[2] + m];
  const at = (z) => {
    const u = clamp((b[2] - z) / (b[2] - a[2] || 1e-6));
    const q = mix(b, a, u);
    q[2] = z;
    q[k] = sg * Math.max(e[k], sg * q[k]);
    q[o] = clamp(q[o], -e[o], e[o]);
    return q;
  };
  return [at(e[2]), at(-e[2])];
}
/*                                                                                */
function wrapLine(P, C, keep = 1) {
  const n = P.length - 1,
    a = P[0],
    b = P[n],
    path = [a, ...C.slice().reverse(), b],
    S = [0];
  for (let i = 1; i < path.length; i++) S.push(S[i - 1] + dist(path[i], path[i - 1]));
  const tot = S[S.length - 1],
    out = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * tot;
    while (j < path.length - 2 && S[j + 1] < x) j++;
    out.push(
      add(
        mix(path[j], path[j + 1], clamp((x - S[j]) / (S[j + 1] - S[j] || 1))),
        mul(sub(P[i], mix(a, b, i / n)), keep),
      ),
    );
  }
  return out;
}
function outOfBox(X, i, B, m = 0.03) {
  const l = toL(B.F, [X[i], X[i + 1], X[i + 2]]),
    d = [0, 1, 2].map((k) => B.h[k] + m - Math.abs(l[k]));
  if (d[0] <= 0 || d[1] <= 0 || d[2] <= 0) return 0;
  const k = d[0] < d[1] ? (d[0] < d[2] ? 0 : 2) : d[1] < d[2] ? 1 : 2;
  l[k] = Math.sign(l[k] || 1) * (B.h[k] + m);
  X.set(toW(B.F, l), i);
  return d[k];
}
/* 
                                                                                                        
                                                                                              
                                                   
 */
var solveWeb__w;
export function solveWeb(...a) {
  return (solveWeb__w ||= __L1.cached('solveWeb', solveWeb__0, (a, b, o) => __L1.sig([a(0), b(0), a(10), b(10), o])))(
    ...a,
  );
}
function solveWeb__0(endA, endB, o) {
  const { frames, hz } = o,
    dt = 1 / hz,
    n = o.n ?? 24,
    E = clamp(o.energy ?? 1, 0.3, 1.5),
    M = (n + 1) * 3;
  const A = [],
    B = [];
  for (let f = 0; f < frames; f++) {
    A.push(endA(f));
    B.push(endB(f));
  }
  const span = A.map((a, f) => dist(a, B[f])),
    dmax = Math.max(...span),
    dmin = Math.min(...span);
  const K = o.kinks || kinks(o.seed ?? 1, o.m ?? 4);
  let L = o.length || (o.stop != null ? span[o.stop] : dmax * (1 + (o.slack ?? 0.1)));
  if (o.stop != null && !o.length && !o.exact) {
    const w = Math.round(hz * 0.1),
      vel = (f) => (span[Math.min(frames - 1, f + w)] - span[Math.max(0, f - w)]) / (2 * w * dt);
    let vm = 0,
      fm = o.from ?? 0;
    for (let f = o.from ?? 0; f <= Math.min(frames - 1, o.stop + hz * 0.3); f++)
      if (vel(f) > vm) {
        vm = vel(f);
        fm = f;
      }
    let fo = o.stop;
    if (vm > 0.05)
      for (let f = fm; f < Math.min(frames, o.stop + hz * 0.6); f++)
        if (vel(f) < vm * 0.8) {
          fo = f;
          break;
        }
    if (Math.abs(fo - o.stop) < hz * 0.6) o = { ...o, stop: Math.max(fo, o.stop - Math.round(hz * 0.25)) };
    let pk = span[o.stop];
    for (let f = o.stop; f < Math.min(frames, o.stop + hz); f++) pk = Math.max(pk, span[f]);
    L = Math.max(span[o.stop], pk - 0.06);
  } else if (o.stop != null && !o.length) {
    let pk = span[o.stop];
    for (let f = o.stop; f < Math.min(frames, o.stop + hz); f++) pk = Math.max(pk, span[f]);
    L = Math.max(span[o.stop], pk - 0.08);
  }
  L = Math.max(L, o.minLength ?? 0.2);
  const lenAt = new Float32Array(frames),
    eff = new Float32Array(frames),
    tension = new Float32Array(frames),
    strain = new Float32Array(frames);
  let fTaut = -1;
  if (o.spare) {
    let cur = span[0] + o.spare;
    for (let f = 0; f < frames; f++) {
      const want = Math.max(o.minLength ?? 0.2, span[f] + o.spare);
      cur = f ? cur + (want - cur) * (1 - Math.exp(-dt / 0.12)) : want;
      cur = Math.max(cur, span[f] + o.spare * 0.6);
      lenAt[f] = eff[f] = cur;
    }
    L = Math.max(...lenAt);
  } else if (o.stop != null) {
    const give = o.give ?? 0.006;
    fTaut = o.stop;
    for (let f = Math.max(0, o.stop - Math.round(hz * 0.5)); f < frames; f++)
      if (span[f] >= L - give) {
        fTaut = f;
        break;
      }
    const snap = Math.max(2, Math.round(hz * 0.15));
    for (let f = 0; f < frames; f++) {
      lenAt[f] = Math.max(L, span[f]);
      const k = f >= fTaut ? 1 : smooth(fTaut - snap, fTaut, f);
      const held = f >= fTaut ? Math.max(0, L - span[f] - (o.hold ?? 0.05)) : 0;
      eff[f] = f >= fTaut ? span[f] + held : span[f] + Math.max(0, L - span[f]) * (1 - 0.35 * k);
      tension[f] = f >= fTaut ? 1 - smooth(0, 0.08, held) : 0.8 * k;
    }
  } else
    for (let f = 0; f < frames; f++) {
      lenAt[f] = eff[f] = Math.max(L, span[f]);
      tension[f] = smooth(0.95, 1, span[f] / L);
    }
  const mid = A.map((a, f) => mix(a, B[f], 0.5)),
    lag = [];
  {
    let p = mid[0].slice(),
      v = [0, 0, 0];
    const w = o.lagW ?? 5,
      g = (o.lag ?? 0.5) * E,
      lim = o.lagMax ?? 0.08;
    for (let f = 0; f < frames; f++) {
      for (let s = 0; s < 4; s++) {
        const h = dt / 4;
        v = add(v, mul(sub(mul(sub(mid[f], p), w * w), mul(v, 2 * w)), h));
        p = mad(p, v, h);
      }
      const e = norm(sub(B[f], A[f]));
      let l = mul(perp(sub(p, mid[f]), e), g);
      const ll = len(l);
      if (ll > lim) l = mul(l, lim / ll);
      lag.push(l);
    }
  }
  const out = [];
  {
    let prev = null;
    for (let f = 0; f < frames; f++) {
      const e = norm(sub(B[f], A[f])),
        want = typeof o.out === 'function' ? o.out(f) : o.out;
      let d = perp(want, e);
      const l = len(d);
      if (prev) {
        const c = norm(perp(prev, e), anyPerp(e));
        d = l > 0.2 ? norm(mix(c, norm(d), 0.04 * smooth(0.2, 0.6, l))) : c;
      } else d = norm(d, anyPerp(e));
      prev = d;
      out.push(d);
    }
  }
  let wrap = null;
  if (o.boxes) {
    const hit = [];
    for (let f = 0; f < frames; f++) hit.push(o.boxes(f).some((Q) => segBox(A[f], B[f], Q.F, Q.h, 0.02)));
    const fh = o.stop != null && hit[o.stop] ? o.stop : hit.indexOf(true);
    if (fh >= 0) {
      const Q = o.boxes(fh).find((Q) => segBox(A[fh], B[fh], Q.F, Q.h, 0.02)),
        a = toL(Q.F, A[fh]),
        b = toL(Q.F, B[fh]);
      if (b[2] > Q.h[2] && a[2] < -Q.h[2]) {
        let best = null;
        for (const [k, sg] of [
          [0, 1],
          [0, -1],
          [1, 1],
          [1, -1],
        ]) {
          const C = roundEdge(a, b, Q.h, k, sg),
            l = dist(b, C[0]) + dist(C[0], C[1]) + dist(C[1], a);
          if (!best || l < best.l) best = { k, sg, l };
        }
        const g = new Float32Array(frames);
        for (let f = 0; f < frames; f++) g[f] = o.boxes(f).some((Q) => segBox(A[f], B[f], Q.F, Q.h, 0.1)) ? 1 : 0;
        const w = Math.round(hz * 0.2),
          sm = Array.from(g, (_, f) => {
            let s = 0;
            for (let i = -w; i <= w; i++) s += g[clamp(f + i, 0, frames - 1)];
            return smooth(0, 0.8, s / (2 * w + 1));
          });
        wrap = (P, f) => {
          if (sm[f] <= 0) return P;
          const Q = o.boxes(f)[0],
            a = toL(Q.F, A[f]),
            b = toL(Q.F, B[f]);
          const C = roundEdge(a, b, Q.h, best.k, best.sg).map((c) => toW(Q.F, c)),
            extra = Math.max(0, dist(B[f], C[0]) + dist(C[0], C[1]) + dist(C[1], A[f]) - span[f]);
          const sl = Math.max(1e-3, eff[f] - span[f]),
            keep = Math.sqrt(Math.max(0.15, 1 - extra / sl));
          lenAt[f] = Math.max(lenAt[f], span[f] + extra * sm[f]);
          const R = wrapLine(P, C, keep);
          return P.map((p, i) => mix(p, R[i], sm[f]));
        };
      }
    }
  }
  const shapes = [],
    push = [];
  for (let f = 0; f < frames; f++) {
    const sl = eff[f] - span[f],
      free = smooth(0, 0.06, sl);
    let lg = mul(lag[f], free);
    if (fTaut >= 0 && f >= fTaut) {
      const u = (f - fTaut) * dt;
      lg = mad(lg, out[f], -0.006 * E * Math.exp(-u / 0.08) * Math.sin(u * 55));
    }
    let P = kinked(A[f], B[f], eff[f], K, out[f], n, lg);
    if (wrap) P = wrap(P, f);
    shapes.push(P);
    push.push(clearLine(P, o.caps(f), o.hull));
  }
  const pos = new Float32Array(frames * M),
    X = new Float64Array(M),
    W = new Float64Array(n + 1).fill(1);
  W[0] = W[n] = 0;
  let v = [0, 0, 0],
    vi = n / 2,
    touched = new Uint8Array(frames);
  for (let f = 0; f < frames; f++) {
    const P = shapes[f],
      q = push[f],
      C = o.caps(f);
    if (len(q.v) > 1e-4) {
      touched[f] = 1;
      if (len(q.v) >= len(v) * 0.7) {
        vi = len(v) < 1e-3 ? q.i : lerp(vi, q.i, 0.15);
        v = mix(v, len(q.v) > 0.25 ? mul(norm(q.v), 0.25) : q.v, f ? 0.3 : 1);
      }
    } else v = mul(v, Math.exp(-dt / 0.25));
    for (let i = 0; i <= n; i++) {
      const g = i <= vi ? i / vi : (n - i) / (n - vi);
      X.set(mad(P[i], v, g), i * 3);
    }
    for (let it = 0; it < 10; it++) {
      let hit = 0;
      for (let i = 1; i < n; i++) hit += pushOut(X, i * 3, C, 0.015);
      for (let i = 0; i < n; i++) hit += pushSeg(X, W, i, C, 0.015, 4);
      if (o.hull) for (let i = 1; i < n; i++) o.hull(X, i * 3, 0.02);
      if (hit < 1e-4) break;
      touched[f] = 1;
    }
    if (o.boxes) for (const Q of o.boxes(f)) for (let i = 1; i < n; i++) if (outOfBox(X, i * 3, Q)) touched[f] = 1;
    pos.set(X, f * M);
    let l = 0;
    for (let i = 0; i < n * 3; i += 3) l += Math.hypot(X[i + 3] - X[i], X[i + 4] - X[i + 1], X[i + 5] - X[i + 2]);
    strain[f] = Math.max(0, l / Math.max(lenAt[f], 1e-3) - 1);
  }
  return {
    pos,
    n,
    L,
    lenAt,
    span,
    tension,
    strain,
    frames,
    hz,
    dmax,
    dmin,
    web: true,
    tautAt: fTaut >= 0 ? fTaut * dt : null,
    touched,
    retract: !!o.spare,
  };
}
/*                                                */
export function stopFrame(J, f0, hz, hint) {
  const n = J.length;
  if (hint != null) return clamp(Math.round(hint * hz), f0, n - 1);
  let fe = f0,
    far = 0;
  for (let f = f0; f < n; f++) {
    const d = dist(J[f].pelvis, J[f0].pelvis);
    if (d > far) {
      far = d;
      fe = f;
    }
  }
  for (let f = f0; f <= fe; f++) if (dist(J[f].pelvis, J[f0].pelvis) > far - 0.03) return f;
  return fe;
}
/*                                                              */
function openings(a, b, V, t, up) {
  const e = norm(sub(b, a)),
    m = mix(a, b, 0.5);
  const view = V ? V.toward(m, t) : anyPerp(e),
    s = norm(perp(cross(e, view), e), anyPerp(e)),
    w = cross(e, s);
  const out = [];
  for (const [x, y] of [
    [1, 0],
    [-1, 0],
    [0.85, 0.5],
    [-0.85, 0.5],
    [0.85, -0.5],
    [-0.85, -0.5],
  ])
    out.push(norm(add(mul(s, x), mul(w, y))));
  return out;
}
/*                                                                                                               */
function meritShape(P, C, V, t, boxes, S, own) {
  const n = P.length - 1;
  let sc = 0,
    cnt = 0;
  for (let i = 2; i < n - 1; i += 2) {
    const p = P[i];
    cnt++;
    const cl = segClear(p, P[i + 1], C);
    sc += Math.min(cl, 0.15) * 4 - Math.max(0, -cl) * 30;
    if (S.heightOf(p) < 0.04 && !S.inHole(p[0], S.thOf(p))) sc -= 2;
    for (const B of boxes) {
      if (segBox(p, P[i + 1], B.F, B.h, 0.02)) sc -= 3;
      if (V && !V.far) {
        if (B === own) {
          if (V.behindBox(p, t, B.F, B.h)) sc -= 1.5;
          else if (V.overBox(p, t, B.F, B.h, 0.01)) sc -= 2;
        } else if (V.overBox(p, t, B.F, B.h)) sc -= 3;
      }
    }
    if (V && !V.far) {
      if (V.hidden(p, t, C)) sc -= 1.2;
      if (!V.inFrame(p, t)) sc -= 1;
    }
  }
  return sc / Math.max(1, cnt);
}
/* 
                                                                                      
                                                                        
 */
var routeWaist__w;
export function routeWaist(...a) {
  return (routeWaist__w ||= __L1.cached('routeWaist', routeWaist__0, (S, J, c, b, V, o) =>
    __L1.sig([J[0].pelvis, J[J.length - 1].pelvis, o]),
  ))(...a);
}
function routeWaist__0(S, J, caps, boxes, V, o) {
  const { f0, fs, hz } = o,
    n = J.length,
    drift = sub(J[fs].pelvis, J[f0].pelvis),
    far = len(drift);
  const dir = far > 0.05 ? mul(drift, 1 / far) : mul(J[f0].F.z, -1);
  const p0 = J[f0].pelvis,
    up = S.upAt(p0),
    idx = [0, f0, (f0 + fs) >> 1, fs, Math.min(n - 1, fs + 20), n - 1];
  const cands = [];
  const addC = (p, onRail, given) => {
    if (dist(p, J[fs].pelvis) < 3.2) cands.push({ p: Array.from(p), onRail, given });
  };
  if (o.anchor)
    addC(
      o.anchor,
      S.rails.some((r) => dist(S.onRail(r, o.anchor), o.anchor) < 0.08),
      true,
    );
  if (!(o.anchor && o.keep)) {
    for (const r of S.rails) {
      const l = dist(r.a, r.b),
        k = Math.max(1, Math.round(l / 0.2));
      for (let i = 0; i <= k; i++) addC(mix(r.a, r.b, lerp(0.08 / l, 1 - 0.08 / l, i / k)), true, false);
    }
    for (const p of S.ties || []) addC(p, true, false);
    const P = S.L.panel,
      onPanel = (x, th) =>
        P &&
        Math.abs(x - P.x) < (P.len || 1) / 2 + 0.15 &&
        Math.abs((((th - P.th) * Math.PI) / 180) * S.ship.r) < (P.w || 1) / 2 + 0.15;
    const foot = S.hull(S.foot.x, S.foot.th, 0.1),
      th0 = S.thOf(p0),
      dg = 180 / Math.PI / S.ship.r;
    for (let a = -1.6; a <= 1.61; a += 0.3)
      for (let b = -1.6; b <= 1.61; b += 0.3) {
        const x = p0[0] + a,
          th = th0 + b * dg;
        if (S.inHole(x, th, 0.3) || onPanel(x, th)) continue;
        const p = S.hull(x, th, 0.1);
        if (dist(p, foot) < 0.6 || S.rails.some((r) => dist(S.onRail(r, p), p) < 0.2)) continue;
        addC(p, false, false);
      }
  }
  const K = kinks(o.seed ?? 1, 4);
  const meritd = [];
  let sides = o.keep && o.side != null ? [o.side] : [1, -1];
  if (sides.length > 1 && V && !V.far) {
    const k = dot(J[f0].F.x, V.toward(p0, f0 / hz)) + dot(J[fs].F.x, V.toward(J[fs].pelvis, fs / hz));
    if (Math.abs(k) > 1.4) sides = [k > 0 ? 1 : -1];
  }
  for (const sd of sides) {
    const Wp = idx.map((f) =>
        waistPoint(
          J[f],
          caps(f).filter((k) => k[8] === o.who),
          null,
          sd,
        ),
      ),
      w0 = Wp[1],
      ws = Wp[3];
    for (const c of cands) {
      const d0 = dist(c.p, w0),
        d1 = dist(c.p, ws),
        grow = d1 - d0,
        e = norm(sub(c.p, ws));
      let sc = 0;
      sc += 6 * clamp(grow / Math.max(far, 0.1), -1, 1) + 8 * Math.min(grow, 0.35);
      if (grow < 0.4 * far) sc -= 3;
      sc -= 3 * Math.max(0, d1 - 1.4) + 4 * Math.max(0, 0.85 - d1);
      sc += c.onRail ? 0.8 : 0;
      if (c.given) sc += 6;
      if (c.given && o.side === sd) sc += 0.2;
      sc -= 2 * Math.max(0, -dot(e, J[fs].F.x) * sd);
      if (sc < -1 && !c.given) continue;
      let worst = 1;
      for (let i = 0; i < idx.length; i++) {
        const f = idx[i],
          w = Wp[i],
          ee = norm(sub(c.p, w));
        worst = Math.min(worst, segClear(mad(w, ee, 0.15), c.p, caps(f)));
        for (const B of boxes(f)) {
          if (segBox(w, c.p, B.F, B.h, 0.05)) sc -= 4;
          if (V && !V.far)
            for (let u = 0.1; u < 1; u += 0.15) if (V.overBox(mix(w, c.p, u), f / hz, B.F, B.h, 0.1)) sc -= 0.8;
        }
      }
      sc += 8 * Math.min(worst, 0.1) - 20 * Math.max(0, -worst);
      if (V && !V.far) {
        const t = fs / hz,
          view = V.toward(mix(ws, c.p, 0.5), t);
        sc -= 3 * Math.max(0, Math.abs(dot(e, view)) - 0.35);
        let seen = 0;
        for (let u = 0.1; u < 1; u += 0.15) {
          const p = mix(ws, c.p, u);
          if (V.inFrame(p, t, 0.92) && !V.hidden(p, t, caps(fs))) seen++;
        }
        sc += 0.6 * seen;
        if (!V.inFrame(c.p, t, 0.95)) sc -= 1;
        if (dot(mul(J[fs].F.x, sd), view) > 0.2) sc += 1.0;
        const legs = caps(fs).filter((k) => String(k[7]).startsWith('leg')),
          eye = V.get(t).p;
        for (let u = 0.15; u < 1; u += 0.15) {
          const p = mix(ws, c.p, u);
          if (segClear(eye, mad(p, sub(p, eye), 1), legs) < 0.03) sc -= 0.7;
        }
      }
      meritd.push({ ...c, sd, sc, w0, ws, d0, d1 });
    }
  }
  meritd.sort((a, b) => b.sc - a.sc);
  let best = null;
  const top = meritd.slice(0, 10);
  const g = meritd.find((c) => c.given);
  if (g && !top.includes(g)) top.push(g);
  for (const c of top) {
    const t = f0 / hz,
      L = c.d1;
    for (const out of openings(c.p, c.w0, V, t, up)) {
      const P = kinked(c.p, c.w0, L, K, out, 16);
      let sc = c.sc + 2 * meritShape(P, caps(f0), V, t, boxes(f0), S);
      const fm = idx[2],
        wm = ringPoint(J[fm], c.sd, J[fm].rings);
      sc += meritShape(kinked(c.p, wm, L, K, out, 16), caps(fm), V, fm / hz, boxes(fm), S);
      for (let f = 0; f < n; f += 12) {
        const w = ringPoint(J[f], c.sd, J[f].rings),
          Q = kinked(c.p, w, L, K, out, 10),
          C = caps(f);
        let m = 1;
        for (let i = 1; i < 9; i++) m = Math.min(m, segClear(Q[i], Q[i + 1], C));
        sc -= 12 * Math.max(0, 0.06 - m);
      }
      sc += 0.8 * dot(out, up);
      if (V) sc += 0.8 * dot(out, V.get(t).u);
      if (!best || sc > best.merit)
        best = { anchor: c.p, side: c.sd, out, onRail: c.onRail, given: c.given, merit: sc, grow: c.d1 - c.d0 };
    }
  }
  return best;
}
/* 
                                                                                                            
                                                           
 */
var routeEquip__w;
export function routeEquip(...a) {
  return (routeEquip__w ||= __L1.cached('routeEquip', routeEquip__0, (S, J, at, sp, c, V, o) =>
    __L1.sig([J[0].pelvis, sp, o]),
  ))(...a);
}
function routeEquip__0(S, J, at, spec, caps, V, o) {
  const h = spec.h,
    { frames, hz, fh } = o,
    zc = (spec.core ?? h[2] * 0.4) / h[2];
  const idx = [];
  for (let i = 0; i <= 8; i++) idx.push(Math.round((i / 8) * (frames - 1)));
  idx.push(fh);
  const K = kinks(o.seed ?? 2, 3),
    spare = o.spare ?? 0.16;
  const rings = [];
  const ze = zc - 0.16;
  for (const x of [1, -1]) {
    for (const y of [-0.85, -0.6, -0.3, 0, 0.3, 0.6, 0.85]) rings.push([x, y, ze]);
    for (const y of [1, -1]) {
      for (const u of [0.8, 0.5, 0.2]) rings.push([x * u, y, ze]);
      rings.push([x, y * 0.85, ze - 0.35], [x * 0.85, y, ze - 0.35]);
    }
  }
  const W = (F, r) => toW(F, [r[0] * h[0], r[1] * h[1], r[2] * h[2]]);
  const hands = (spec.handles || []).map((H) => H.at).filter(Boolean);
  const list = [];
  for (const sd of o.keep && o.side != null ? [o.side] : [1, -1]) {
    const Wp = idx.map((f) => ringPoint(J[f], sd, J[f].rings));
    for (const r of o.ring ? [o.ring] : rings) {
      const loc = [r[0] * h[0], r[1] * h[1], r[2] * h[2]];
      let sc = 0,
        dmin = 9,
        dmax = 0;
      for (const q of hands) {
        const dq = dist(q, loc);
        if (dq < 0.2) sc -= 30 * (0.2 - dq) + 2;
      }
      idx.forEach((f, i) => {
        const F = at(f),
          a = W(F, r),
          b = Wp[i],
          d = dist(a, b);
        dmin = Math.min(dmin, d);
        dmax = Math.max(dmax, d);
        const a2 = mad(a, norm(sub(b, a)), 0.04);
        if (segBox(a2, b, F, h, -0.01)) sc -= 0.8;
        const cl = segClear(a2, mad(b, norm(sub(a, b)), 0.1), caps(f));
        sc -= 15 * Math.max(0, 0.03 - cl);
        if (V && !V.far) {
          const t = f / hz;
          let seen = 0;
          for (const u of [0.15, 0.4, 0.65, 0.9]) {
            const p = mix(a, b, u);
            if (!V.behindBox(p, t, F, h) && !V.hidden(p, t, caps(f))) seen++;
          }
          sc += seen * (f >= fh - 30 ? 0.3 : 0.1);
          if (f >= fh - 30)
            for (const u of [0.35, 0.55, 0.75, 0.95]) if (V.overBox(mix(a, b, u), t, F, h, 0.01)) sc -= 0.5;
          if (f >= fh - 30) {
            const pa = V.proj(a, t),
              pb = V.proj(b, t);
            sc += 10 * Math.min(0.2, Math.hypot((pa[0] - pb[0]) * 1.7, pa[1] - pb[1]));
          }
        }
      });
      const held = dist(W(at(fh), r), Wp[idx.length - 1]);
      sc += 10 * Math.min(held, 0.5) - 30 * Math.max(0, 0.35 - held) - 6 * Math.max(0, held - 0.6);
      if (o.taken === sd) sc -= 3;
      if (o.side === sd) sc += 0.3;
      if (V && dot(mul(J[fh].F.x, sd), V.toward(J[fh].pelvis, fh / hz)) > 0.2) sc += 1.5;
      list.push({ sd, r, sc, dmin, dmax });
    }
  }
  list.sort((a, b) => b.sc - a.sc);
  let best = null;
  const t = fh / hz,
    F = at(fh),
    own = { F, h };
  for (const c of list.slice(0, 10)) {
    const a = W(F, c.r),
      w = ringPoint(J[fh], c.sd, J[fh].rings),
      fixed = c.dmax - c.dmin < 0.35;
    const L = fixed ? c.dmax + 0.06 : dist(a, w) + spare;
    const Jf = J[fh],
      outward = mul(Jf.F.x, c.sd);
    const dirs = [
      ...openings(a, w, V, t),
      norm(add(outward, mul(Jf.F.y, -0.8))),
      norm(add(mul(Jf.F.z, 1), mul(Jf.F.y, -0.7))),
      norm(sub(a, F.p)),
      ...(V ? [norm(add(V.toward(a, t), norm(sub(a, F.p))))] : []),
    ];
    for (const out of dirs) {
      const P = kinked(a, w, L, K, out, 16);
      let sc = c.sc + 2.5 * meritShape(P, caps(fh), V, t, [own], S, own);
      const f1 = idx[2],
        F1 = at(f1),
        o1 = { F: F1, h },
        a1 = W(F1, c.r),
        w1 = ringPoint(J[f1], c.sd, J[f1].rings);
      sc +=
        1.5 *
        meritShape(kinked(a1, w1, fixed ? L : dist(a1, w1) + spare, K, out, 16), caps(f1), V, f1 / hz, [o1], S, o1);
      {
        const f2 = idx[3],
          F2 = at(f2),
          o2 = { F: F2, h },
          a2 = W(F2, c.r),
          w2 = ringPoint(J[f2], c.sd, J[f2].rings);
        sc +=
          1.5 *
          meritShape(kinked(a2, w2, fixed ? L : dist(a2, w2) + spare, K, out, 16), caps(f2), V, f2 / hz, [o2], S, o2);
      }
      if (V) sc += 1.2 * dot(out, V.get(t).u);
      sc += 0.6 * dot(out, S.upAt(a));
      sc += 0.5 * dot(out, norm(sub(a, F.p)));
      if (V) sc += 1.5 * dot(out, V.toward(a, t));
      if (o.avoid) {
        const [p, q, ao] = o.avoid;
        if (ao) sc -= 4 * Math.max(0, dot(out, ao)) + 4 * Math.max(0, dot(out, norm(sub(q, p))));
        let m = 9;
        for (let i = 2; i < 13; i += 2) {
          m = Math.min(m, segDist(P[i], P[i + 1], p, q));
          if (V && !V.far) {
            const e = V.get(t).p;
            if (segDist(e, mad(P[i], sub(P[i], e), 0.5), p, q) < 0.1) sc -= 1.5;
          }
        }
        sc -= 10 * Math.max(0, 0.2 - m);
      }
      if (!best || sc > best.sc) best = { side: c.sd, ring: c.r, out, sc, fixed, L, spare };
    }
  }
  return best;
}
