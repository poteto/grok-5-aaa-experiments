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
  rot,
} from './math.js';
import { pushOut, pushSeg } from './rope.js';
import { segClear, segDist, waistPoint } from './tether.js';
import { ringPoint } from './gear.js';
import { segBox } from './web.js';
/*                                                                                               */
export const CURVES = {
  waist: { s: 0.55, skew: 0.18, roll: 0.3, c: 0.12 },
  trail: { s: 1.2, skew: -0.1, roll: 0.4, c: 0.3 },
  equip: { loop: true, skew: -0.12, roll: 0.5 },
};
/* 
                                                                                                                    
                                                    
 */
export function loose(a, b, L, out, n = 24, K = CURVES.waist, lag = null) {
  const ch = sub(b, a),
    d = Math.max(1e-4, len(ch)),
    ax = norm(ch, [1, 0, 0]);
  const o1 = norm(perp(out, ax), anyPerp(ax)),
    o2 = cross(ax, o1);
  const pts = [];
  if (L <= d + 1e-4) {
    for (let i = 0; i <= n; i++) pts.push(mix(a, b, i / n));
    return pts;
  }
  const m = K.loop ? 64 : 32,
    H = new Float64Array(m),
    G = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    const u = (i + 0.5) / m,
      w = u + K.skew * u * (1 - u) * 2;
    H[i] =
      Math.cos(Math.PI * w) * (1 - 0.5 * K.s) + K.s * Math.cos(2 * Math.PI * w) + K.c * Math.cos(3 * Math.PI * w + 0.6);
    G[i] = K.roll * Math.cos(2 * Math.PI * w + 1.1);
  }
  const X = new Float64Array(m + 1),
    Y = new Float64Array(m + 1),
    Z = new Float64Array(m + 1),
    st = L / m;
  const build = K.loop
    ? (g) => {
        for (let i = 0; i < m; i++) {
          const u = (i + 0.5) / m,
            w = u + K.skew * u * (1 - u) * 2,
            E = 0.55 + 0.45 * Math.sin(Math.PI * w);
          const t =
            2.5 *
            Math.tanh(
              (g *
                E *
                (0.7 * Math.cos(Math.PI * w) +
                  0.9 * Math.cos(3 * Math.PI * w + 0.35) +
                  0.35 * Math.cos(2 * Math.PI * w))) /
                2.5,
            );
          const p = 0.7 * Math.tanh(g * 0.4 * Math.cos(2 * Math.PI * w + 1.1)),
            cp = Math.cos(p);
          X[i + 1] = X[i] + Math.cos(t) * cp * st;
          Y[i + 1] = Y[i] + Math.sin(t) * cp * st;
          Z[i + 1] = Z[i] + Math.sin(p) * st;
        }
        return Math.hypot(X[m], Y[m], Z[m]);
      }
    : (g) => {
        for (let i = 0; i < m; i++) {
          const t = clamp(H[i] * g, -2.6, 2.6),
            p = clamp(G[i] * g, -1.2, 1.2),
            cp = Math.cos(p);
          X[i + 1] = X[i] + Math.cos(t) * cp * st;
          Y[i + 1] = Y[i] + Math.sin(t) * cp * st;
          Z[i + 1] = Z[i] + Math.sin(p) * st;
        }
        return Math.hypot(X[m], Y[m], Z[m]);
      };
  let lo = 0,
    hi = K.loop ? 6 : 3.2;
  if (K.loop) {
    let g0 = 0,
      minG = 0,
      minD = 1e9,
      found = false;
    for (let k = 1; k <= 24; k++) {
      const g = k * 0.25,
        e = build(g);
      if (e < minD) {
        minD = e;
        minG = g;
      }
      if (e <= d) {
        lo = g0;
        hi = g;
        found = true;
        break;
      }
      g0 = g;
    }
    if (!found) lo = hi = minG;
  }
  if (build(hi) > d) lo = hi;
  else
    for (let k = 0; k < 18; k++) {
      const g = (lo + hi) / 2;
      if (build(g) > d) lo = g;
      else hi = g;
    }
  build((lo + hi) / 2);
  if (K.loop) {
    const e = norm([X[m], Y[m], Z[m]], [1, 0, 0]),
      u = norm(perp([0, 1, 0], e), [0, 0, 1]),
      v = cross(e, u),
      sc = d / (Math.hypot(X[m], Y[m], Z[m]) || 1);
    for (let i = 0; i <= m; i++) {
      const q = [X[i], Y[i], Z[i]];
      X[i] = dot(q, e) * sc;
      Y[i] = dot(q, u) * sc;
      Z[i] = dot(q, v) * sc;
    }
  }
  const ex = X[m],
    ey = Y[m],
    ez = Z[m];
  for (let i = 0; i <= n; i++) {
    const s = i / n,
      q = s * m,
      j = Math.min(m - 1, q | 0),
      f = q - j;
    const x = lerp(X[j], X[j + 1], f) - ex * s,
      y = lerp(Y[j], Y[j + 1], f) - ey * s,
      z = lerp(Z[j], Z[j + 1], f) - ez * s;
    let p = mad(mad(mad(mix(a, b, s), ax, x), o1, y), o2, z);
    if (lag) p = mad(p, lag, Math.sin(Math.PI * s));
    pts.push(p);
  }
  return pts;
}
/*                                                                             */
function carry(A, B, want, f0) {
  const n = A.length,
    out = new Array(n),
    e = (f) => norm(sub(B[f], A[f]), [1, 0, 0]);
  const w = (f) => (typeof want === 'function' ? want(f) : want);
  out[f0] = norm(perp(w(f0), e(f0)), anyPerp(e(f0)));
  const step = (f, g) => {
    const E = e(f);
    let c = norm(perp(out[g], E), anyPerp(E));
    if (typeof want === 'function') {
      const t = perp(w(f), E),
        l = len(t);
      if (l > 0.3 && dot(t, c) / l > 0.2) c = norm(perp(mix(c, mul(t, 1 / l), 0.03), E), c);
    }
    out[f] = c;
  };
  for (let f = f0 + 1; f < n; f++) step(f, f - 1);
  for (let f = f0 - 1; f >= 0; f--) step(f, f + 1);
  return out;
}
/*                                                                                                  */
export function reelLengths(span, hz, o) {
  const n = span.length,
    dt = 1 / hz,
    out = new Float32Array(n);
  const want = (d) => Math.max(o.minLength ?? 0.5, d + (o.spare ?? 0.3) + (o.share ?? 0.12) * d);
  const rate = o.rate ?? 0.55,
    tau = o.tau ?? 0.45,
    cap = o.cap ?? 0.75;
  let cur = want(span[0]),
    v = 0;
  for (let f = 0; f < n; f++) {
    const w = want(span[f]);
    if (w > cur) {
      cur = w;
      v = 0;
    } else {
      const tv = Math.min(rate, (cur - w) / tau);
      v += (tv - v) * (1 - Math.exp(-dt / 0.15));
      cur = Math.max(w, cur - v * dt);
    }
    const over = cur - span[f] - cap;
    if (over > 0) cur -= over * 0.5;
    out[f] = Math.max(cur, span[f]);
  }
  return out;
}
/* 
                                                                                                                      
 */
var solveLoose__w;
export function solveLoose(...a) {
  return (solveLoose__w ||= __L1.cached('solveLoose', solveLoose__0, (a, b, o) =>
    __L1.sig([a(0), b(0), a(10), b(10), o]),
  ))(...a);
}
function solveLoose__0(endA, endB, o) {
  const { frames, hz } = o,
    dt = 1 / hz,
    n = o.n ?? 24,
    E = clamp(o.energy ?? 1, 0.3, 1.5),
    M = (n + 1) * 3,
    K = o.curve || CURVES.waist;
  const A = [],
    B = [];
  for (let f = 0; f < frames; f++) {
    A.push(endA(f));
    B.push(endB(f));
  }
  const span = A.map((a, f) => dist(a, B[f])),
    dmax = Math.max(...span),
    dmin = Math.min(...span);
  let lenAt, L;
  if (o.reel) {
    lenAt = reelLengths(span, hz, o.reel);
    L = Math.max(...lenAt);
  } else {
    L = Math.max(o.length || dmax * 1.2, dmax * 1.08);
    lenAt = new Float32Array(frames).fill(L);
  }
  const tension = new Float32Array(frames),
    strain = new Float32Array(frames),
    touched = new Uint8Array(frames);
  const mid = A.map((a, f) => mix(a, B[f], 0.5)),
    lag = [];
  {
    let p = mid[0].slice(),
      v = [0, 0, 0];
    const w = o.lagW ?? 3.5,
      g = (o.lag ?? 0.6) * E,
      lim = o.lagMax ?? 0.08,
      z = o.zeta ?? 0.9;
    for (let f = 0; f < frames; f++) {
      for (let s = 0; s < 4; s++) {
        const h = dt / 4;
        v = add(v, mul(sub(mul(sub(mid[f], p), w * w), mul(v, 2 * z * w)), h));
        p = mad(p, v, h);
      }
      const l = mul(perp(sub(p, mid[f]), norm(sub(B[f], A[f]))), g),
        ll = len(l);
      lag.push(ll > 1e-6 ? mul(l, (lim * Math.tanh(ll / lim)) / ll) : l);
    }
  }
  const out = carry(A, B, o.out, clamp(o.f0 ?? 0, 0, frames - 1));
  const shapes = [],
    need = [],
    at = [];
  const X = new Float64Array(M),
    W = new Float64Array(n + 1).fill(1);
  W[0] = W[n] = 0;
  for (let f = 0; f < frames; f++) {
    const P = loose(A[f], B[f], lenAt[f], out[f], n, K, lag[f]),
      C = o.caps(f);
    let best = 0,
      bi = n / 2,
      bv = [0, 0, 0];
    for (let i = 2; i < n - 1; i++) {
      X.set(P[i], 0);
      let hit = pushOut(X, 0, C, 0.03);
      if (o.hull) hit += o.hull(X, 0, 0.04);
      if (hit > best) {
        best = hit;
        bi = i;
        bv = sub([X[0], X[1], X[2]], P[i]);
      }
    }
    if (best > 0.2) bv = mul(norm(bv), 0.2);
    shapes.push(P);
    need.push(bv);
    at.push(bi);
  }
  const R = Math.round(hz * 0.25),
    push = need.map((_, f) => {
      let s = [0, 0, 0],
        ws = 0,
        peak = 0;
      for (let k = -R; k <= R; k++) {
        const q = need[clamp(f + k, 0, frames - 1)],
          l = len(q),
          w = 1 - Math.abs(k) / (R + 1);
        if (l > 1e-5) {
          s = mad(s, q, (w / l) * l);
          ws += w;
          peak = Math.max(peak, l * w);
        }
      }
      return ws ? mul(norm(s), peak * 1.2) : [0, 0, 0];
    });
  const pos = new Float32Array(frames * M);
  for (let f = 0; f < frames; f++) {
    const P = shapes[f],
      C = o.caps(f),
      v = push[f];
    for (let i = 0; i <= n; i++) X.set(mad(P[i], v, Math.sin((Math.PI * i) / n)), i * 3);
    for (let it = 0; it < 8; it++) {
      let hit = 0;
      for (let i = 1; i < n; i++) hit += pushOut(X, i * 3, C, 0.015);
      for (let i = 0; i < n; i++) hit += pushSeg(X, W, i, C, 0.015, 4);
      if (o.hull) for (let i = 1; i < n; i++) o.hull(X, i * 3, 0.02);
      if (hit < 1e-4) break;
      touched[f] = 1;
    }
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
    loose: true,
    tautAt: null,
    touched,
    retract: !!o.reel,
  };
}
/*                                                        */
function around(a, b, V, t, k = 12) {
  const e = norm(sub(b, a)),
    m = mix(a, b, 0.5),
    view = V ? V.toward(m, t) : anyPerp(e);
  const s = norm(perp(cross(e, view), e), anyPerp(e)),
    out = [];
  for (let i = 0; i < k; i++) out.push(rot(s, e, (i / k) * 2 * Math.PI));
  return out;
}
/*                                                               */
function sag(out, S, V, p, t) {
  const up = S.upAt(p),
    su = V ? V.get(t).u : up;
  return Math.max(0, -dot(out, up) - 0.1) + Math.max(0, -dot(out, su) - 0.1);
}
const samples = (frames, k) => Array.from({ length: k }, (_, i) => Math.round((i / (k - 1)) * (frames - 1)));
export const waistLength = (dmax) => dmax + clamp(dmax * 0.22, 0.16, 0.32);
/* 
                                                                                    
                                                                                                     
 */
var routeSlack__w;
export function routeSlack(...a) {
  return (routeSlack__w ||= __L1.cached('routeSlack', routeSlack__0, (S, J, c, b, V, o) =>
    __L1.sig([J[0].pelvis, J[J.length - 1].pelvis, o]),
  ))(...a);
}
function routeSlack__0(S, J, caps, boxes, V, o) {
  const { frames, hz } = o,
    idx = samples(frames, 11),
    fh = o.fh ?? frames >> 1,
    p0 = J[fh].pelvis,
    view = V && !V.far;
  const cands = [],
    addC = (p, onRail, given) => {
      if (dist(p, p0) < 2.4 && (given || !cands.some((c) => dist(c.p, p) < 0.12)))
        cands.push({ p: Array.from(p), onRail, given });
    };
  if (o.anchor)
    addC(
      o.anchor,
      S.rails.some((r) => dist(S.onRail(r, o.anchor), o.anchor) < 0.08) ||
        (S.ties || []).some((q) => dist(q, o.anchor) < 0.08),
      true,
    );
  if (!(o.anchor && o.fixed)) {
    for (const r of S.rails) {
      if (dist(S.onRail(r, p0), p0) > 2.4) continue;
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
    for (let a = -1.5; a <= 1.51; a += 0.3)
      for (let b = -1.5; b <= 1.51; b += 0.3) {
        const x = p0[0] + a,
          th = th0 + b * dg;
        if (S.inHole(x, th, 0.3) || onPanel(x, th)) continue;
        const p = S.hull(x, th, 0.1);
        if (dist(p, foot) < 0.6 || S.rails.some((r) => dist(S.onRail(r, p), p) < 0.25)) continue;
        addC(p, false, false);
      }
  }
  const sides = o.fixed && o.side != null ? [o.side] : [1, -1],
    meritd = [];
  const WS = {};
  for (const sd of sides)
    WS[sd] = idx.map((f) =>
      waistPoint(
        J[f],
        caps(f).filter((k) => k[8] === o.who),
        null,
        sd,
      ),
    );
  const BX = idx.map(boxes),
    CP = idx.map(caps);
  for (const sd of sides) {
    const Wp = WS[sd];
    for (const c of cands) {
      let dmax = 0,
        dmin = 9;
      for (const w of Wp) {
        const d = dist(w, c.p);
        dmax = Math.max(dmax, d);
        dmin = Math.min(dmin, d);
      }
      if (!c.given && (dmax > 1.9 || dmin < 0.4)) continue;
      let sc = 3 - 5 * Math.max(0, dmax - 1.4) - 6 * Math.max(0, 0.75 - dmax) - 4 * (dmax - dmin);
      sc += c.onRail ? 5 : 0;
      if (c.given) sc += o.keep ? 4 : 2;
      if (o.side === sd) sc += o.keep ? 1 : 0.4;
      for (const h of o.holds || []) sc -= 12 * Math.max(0, 0.3 - dist(h, c.p));
      const wh = ringPoint(J[fh], sd, J[fh].rings),
        e = norm(sub(c.p, wh));
      sc -= 3 * Math.max(0, -dot(e, J[fh].F.x) * sd);
      let worst = 1;
      idx.forEach((f, i) => {
        const w = Wp[i],
          ee = norm(sub(c.p, w)),
          t = f / hz;
        worst = Math.min(worst, segClear(mad(w, ee, 0.15), c.p, CP[i]));
        for (const B of BX[i]) {
          if (segBox(w, c.p, B.F, B.h, 0.08)) sc -= 4;
          if (view) for (let u = 0.05; u < 1; u += 0.15) if (V.overBox(mix(w, c.p, u), t, B.F, B.h, 0.12)) sc -= 1.2;
        }
        if (view && i % 2 === 0) {
          for (let u = 0.15; u < 1; u += 0.2) {
            const p = mix(w, c.p, u);
            if (V.inFrame(p, t, 0.92) && !V.hidden(p, t, CP[i])) sc += 0.25;
          }
        }
      });
      sc += 8 * Math.min(worst, 0.12) - 40 * Math.max(0, -worst);
      if (view) {
        const t = fh / hz,
          tw = V.toward(mix(wh, c.p, 0.5), t);
        sc -= 6 * Math.max(0, Math.abs(dot(e, tw)) - 0.4);
        if (!V.inFrame(c.p, t, 0.95)) sc -= 2;
        if (dot(mul(J[fh].F.x, sd), tw) > 0.1) sc += 1;
        const limbs = caps(fh).filter((k) => k[8] === o.who && /^(leg|arm|fore)/.test(String(k[7]))),
          eye = V.get(t).p;
        for (let u = 0.25; u < 1; u += 0.15) {
          const p = mix(wh, c.p, u);
          if (segClear(eye, mad(p, sub(p, eye), 1), limbs) < 0.03) sc -= 0.8;
        }
      }
      meritd.push({ ...c, sd, sc, dmax });
    }
  }
  meritd.sort((a, b) => b.sc - a.sc);
  let best = null;
  const top = meritd.slice(0, 8),
    g = meritd.find((c) => c.given);
  if (g && !top.includes(g)) top.push(g);
  for (const c of top) {
    const L = waistLength(c.dmax),
      wh = waistPoint(
        J[fh],
        caps(fh).filter((k) => k[8] === o.who),
        null,
        c.sd,
      ),
      m = mix(c.p, wh, 0.5);
    for (const out of around(c.p, wh, V, fh / hz)) {
      let sc = c.sc - 10 * sag(out, S, V, m, fh / hz);
      if (view) sc -= 4 * Math.abs(dot(out, V.toward(m, fh / hz)));
      sc += 1 * dot(out, S.upAt(m));
      for (let i = 0; i < idx.length; i += 2) {
        const f = idx[i],
          t = f / hz,
          P = loose(c.p, WS[c.sd][i], L, out, 12, CURVES.waist);
        let worst = 1;
        for (let k = 1; k < 10; k++) {
          worst = Math.min(worst, segClear(P[k], P[k + 1], CP[i]));
          if (S.heightOf(P[k]) < 0.05) sc -= 1;
          for (const B of BX[i]) {
            if (segBox(P[k], P[k + 1], B.F, B.h, 0.05)) sc -= 3;
            if (view && V.overBox(P[k], t, B.F, B.h, 0.1)) sc -= 1.5;
          }
          if (view && k % 2) {
            if (V.hidden(P[k], t, CP[i])) sc -= 0.6;
            if (!V.inFrame(P[k], t)) sc -= 0.6;
          }
        }
        sc += 3 * Math.min(worst, 0.15) - 30 * Math.max(0, 0.03 - worst);
      }
      if (!best || sc > best.merit)
        best = { anchor: c.p, side: c.sd, out, onRail: c.onRail, given: c.given, merit: sc, L, fh };
    }
  }
  return best;
}
export const REEL = {};
/*                                                                                 */
export const loopLength = (dmax, dmin) => Math.max(dmax * 1.12 + 0.06, dmin + 0.4);
/* 
                                                                                                         
                                                                                                  
 */
var routeLoop__w;
export function routeLoop(...a) {
  return (routeLoop__w ||= __L1.cached('routeLoop', routeLoop__0, (S, J, at, sp, c, V, o) =>
    __L1.sig([J[0].pelvis, sp, o]),
  ))(...a);
}
function routeLoop__0(S, J, at, spec, caps, V, o) {
  const h = spec.h,
    { frames, hz, fh } = o,
    zc = (spec.core ?? h[2] * 0.4) / h[2],
    reel = { ...REEL, ...(o.reel || {}) },
    view = V && !V.far;
  const idx = [...samples(frames, 9), fh],
    after = (f) => f >= fh - 20;
  const rings = [],
    ze = zc - 0.2,
    zb = Math.max(-0.7, ze - 0.4);
  for (const x of [1, -1]) {
    for (const y of [-0.85, -0.5, 0, 0.5, 0.85]) rings.push([x, y, ze]);
    for (const y of [1, -1]) {
      for (const u of [0.85, 0.4]) rings.push([x * u, y, ze]);
      rings.push([x, y * 0.8, zb], [x * 0.85, y, zb]);
    }
  }
  const W = (F, r) => toW(F, [r[0] * h[0], r[1] * h[1], r[2] * h[2]]);
  const hands = [...(spec.handles || []).map((H) => H.at).filter(Boolean), ...(spec.keepClear || [])],
    CP = idx.map(caps),
    list = [];
  for (const sd of o.keep && o.side != null ? [o.side] : [1, -1]) {
    const Wp = idx.map((f) => ringPoint(J[f], sd, J[f].rings));
    for (const r of o.ring ? [o.ring] : rings) {
      const loc = [r[0] * h[0], r[1] * h[1], r[2] * h[2]];
      let sc = 0,
        dmin = 9,
        dmax = 0;
      for (const q of hands) {
        const dq = dist(q, loc);
        if (dq < 0.22) sc -= 30 * (0.22 - dq) + 2;
      }
      idx.forEach((f, i) => {
        const F = at(f),
          a = W(F, r),
          b = Wp[i],
          d = dist(a, b);
        dmin = Math.min(dmin, d);
        dmax = Math.max(dmax, d);
        const a2 = mad(a, norm(sub(b, a)), 0.05);
        if (segBox(a2, b, F, h, -0.01)) sc -= 1;
        const cl = segClear(a2, mad(b, norm(sub(a, b)), 0.1), CP[i]);
        sc -= 12 * Math.max(0, 0.02 - cl);
        if (view) {
          const t = f / hz;
          if (!V.behindBox(a2, t, F, h) && !V.hidden(a2, t, CP[i])) sc += after(f) ? 1.2 : 0.4;
          if (after(f)) {
            const pa = V.proj(a, t),
              pb = V.proj(b, t);
            sc += 8 * Math.min(0.2, Math.hypot((pa[0] - pb[0]) * 1.7, pa[1] - pb[1]));
          }
        }
      });
      const held = dist(W(at(fh), r), Wp[idx.length - 1]);
      sc +=
        8 * Math.min(held, 0.5) -
        30 * Math.max(0, 0.35 - held) -
        8 * Math.max(0, held - 0.8) -
        6 * Math.max(0, dmax - dmin - 0.6);
      if (o.taken === sd) sc -= 4;
      if (o.side === sd) sc += 0.5;
      if (view && dot(mul(J[fh].F.x, sd), V.toward(J[fh].pelvis, fh / hz)) > 0.1) sc += 2;
      list.push({ sd, r, sc, dmin, dmax });
    }
  }
  list.sort((a, b) => b.sc - a.sc);
  let best = null;
  const t = fh / hz,
    F = at(fh);
  const merit = (P, f, Fq, k, post) => {
    const C = caps(f),
      tt = f / hz;
    let sc = 0,
      worst = 1;
    for (let i = 2; i < P.length - 2; i++) {
      const p = P[i];
      worst = Math.min(worst, segClear(p, P[i + 1], C));
      if (S.heightOf(p) < 0.05) sc -= 1;
      if (segBox(p, P[i + 1], Fq, h, 0.02)) sc -= 1.5;
      if (view) {
        if (V.behindBox(p, tt, Fq, h) || V.hidden(p, tt, C) || !V.inFrame(p, tt)) sc -= 1;
        else {
          sc += 0.4;
          if (post && V.overBox(p, tt, Fq, h, 0.0)) sc -= 0.7;
        }
      }
    }
    return k * ((sc / P.length) * 6 + 6 * Math.min(worst, 0.12) - 40 * Math.max(0, 0.02 - worst));
  };
  for (const c of list.slice(0, 10)) {
    const sp = [];
    for (let f = 0; f < frames; f += 3) sp.push(dist(W(at(f), c.r), ringPoint(J[f], c.sd, J[f].rings)));
    const fixed = true,
      LL = loopLength(Math.max(...sp), Math.min(...sp)),
      lenOf = (f) => LL;
    const a = W(F, c.r),
      w = ringPoint(J[fh], c.sd, J[fh].rings),
      away = norm(sub(a, F.p));
    for (const out of around(a, w, V, t, 10)) {
      const P = loose(a, w, lenOf(fh), out, 14, CURVES.equip);
      let sc = c.sc + merit(P, fh, F, 1.5, true) - 4 * sag(out, S, V, a, t) + 1.5 * dot(out, away);
      if (view) sc -= 2 * Math.max(0, Math.abs(dot(out, V.toward(a, t))) - 0.5);
      for (const f of [idx[1], idx[3], Math.min(frames - 1, fh + 60)]) {
        const F1 = at(f);
        sc += merit(
          loose(W(F1, c.r), ringPoint(J[f], c.sd, J[f].rings), lenOf(f), out, 12, CURVES.equip),
          f,
          F1,
          0.7,
          after(f),
        );
      }
      if (o.avoid) {
        let m = 9;
        const Q = o.avoid;
        for (let i = 1; i < 13; i += 2)
          for (let j = 0; j < Q.length - 1; j += 2) {
            m = Math.min(m, segDist(P[i], P[i + 1], Q[j], Q[j + 1]));
            if (view) {
              const e = V.get(t).p;
              if (segDist(e, mad(P[i], sub(P[i], e), 0.5), Q[j], Q[j + 1]) < 0.08) sc -= 1;
            }
          }
        sc -= 15 * Math.max(0, 0.2 - m);
      }
      if (!best || sc > best.sc) best = { side: c.sd, ring: c.r, out, sc, fixed, L: LL, fh, loose: true };
    }
  }
  return best;
}
/*                                             */
export const TRAIL = { spare: 0.06, share: 0.06, minLength: 0.8, rate: 0.4, tau: 0.6, cap: 0.7 };
/* 
                                                                                                                
                                        
 */
var routeTrail__w;
export function routeTrail(...a) {
  return (routeTrail__w ||= __L1.cached('routeTrail', routeTrail__0, (S, J, c, V, o) =>
    __L1.sig([J[0].pelvis, J[J.length - 1].pelvis, o]),
  ))(...a);
}
function routeTrail__0(S, J, caps, V, o) {
  const { frames, hz } = o,
    idx = samples(frames, 11),
    a = J[0].pelvis,
    b = J[frames - 1].pelvis,
    up = S.upAt(a),
    view = V && !V.far;
  const dir = norm(perp(sub(b, a), up), [-1, 0, 0]),
    lat = cross(up, dir),
    cands = [];
  const addC = (p, onRail, given) => {
    if (cands.some((c) => dist(c.p, p) < 0.2)) return;
    const back = -dot(sub(p, a), dir);
    if (!given && (back < 0.3 || back > 4 || dist(p, a) > 4.5)) return;
    cands.push({ p: Array.from(p), onRail, given, back });
  };
  if (o.anchor) addC(o.anchor, true, true);
  for (const r of S.rails) {
    const l = dist(r.a, r.b),
      k = Math.max(1, Math.round(l / 0.4));
    for (let i = 0; i <= k; i++) addC(mix(r.a, r.b, lerp(0.1 / l, 1 - 0.1 / l, i / k)), true, false);
  }
  for (const p of S.ties || []) addC(p, true, false);
  const P = S.L.panel,
    onPanel = (x, th) =>
      P &&
      Math.abs(x - P.x) < (P.len || 1) / 2 + 0.2 &&
      Math.abs((((th - P.th) * Math.PI) / 180) * S.ship.r) < (P.w || 1) / 2 + 0.2;
  for (const back of [1, 1.6, 2.2, 3])
    for (const l of [-1.6, -1, -0.5, 0.5, 1, 1.6]) {
      const q = mad(mad(a, dir, -back), lat, l),
        th = S.thOf(q);
      if (!S.inHole(q[0], th, 0.35) && !onPanel(q[0], th)) addC(S.hull(q[0], th, 0.12), false, false);
    }
  const CP = idx.map(caps),
    meritd = [],
    WS = {};
  for (const sd of [1, -1]) {
    const Wp = (WS[sd] = idx.map((f) =>
      waistPoint(
        J[f],
        caps(f).filter((k) => k[8] === o.who),
        null,
        sd,
      ),
    ));
    for (const c of cands) {
      let sc = (c.onRail ? 8 : 0) + (c.given ? 3 : 0) + (o.side === sd ? 0.5 : 0) - 1.5 * Math.abs(c.back - 1.6),
        worst = 1,
        dmax = 0;
      idx.forEach((f, i) => {
        const w = Wp[i],
          e = norm(sub(c.p, w)),
          t = f / hz;
        dmax = Math.max(dmax, dist(w, c.p));
        const cl = segClear(mad(w, e, 0.15), c.p, CP[i]);
        worst = Math.min(worst, cl);
        sc -= 8 * Math.max(0, 0.05 - cl);
        sc -= 0.4 * Math.max(0, -dot(e, J[f].F.x) * sd);
        if (view)
          for (const u of [0.1, 0.25, 0.4, 0.6]) {
            const p = mix(w, c.p, u);
            if (V.inFrame(p, t, 0.95) && !V.hidden(p, t, CP[i])) sc += 0.3;
          }
      });
      sc -= 2 * Math.max(0, dmax - 5) + 10 * Math.max(0, -worst);
      if (view) {
        const f = idx[5],
          t = f / hz;
        sc -= 6 * Math.max(0, Math.abs(dot(norm(sub(c.p, Wp[5])), V.toward(Wp[5], t))) - 0.5);
        if (V.inFrame(c.p, 0.5, 0.95)) sc += 1.5;
      }
      meritd.push({ ...c, sd, sc });
    }
  }
  meritd.sort((x, y) => (x.sc < y.sc ? 1 : -1));
  let best = null;
  const fm = idx[4],
    t = fm / hz;
  for (const c of meritd.slice(0, 6)) {
    const sp = [];
    for (let f = 0; f < frames; f += 3) sp.push(dist(c.p, ringPoint(J[f], c.sd, J[f].rings)));
    const lens = reelLengths(sp, hz / 3, TRAIL),
      lenOf = (f) => lens[Math.min(lens.length - 1, Math.round(f / 3))];
    for (const out of around(c.p, WS[c.sd][4], V, t, 12)) {
      let sc = c.sc - 12 * sag(out, S, V, WS[c.sd][4], t) + 1.5 * dot(out, up);
      if (view) sc -= 4 * Math.abs(dot(out, V.toward(WS[c.sd][4], t)));
      for (let i = 0; i < idx.length; i += 2) {
        const f = idx[i],
          Q = loose(c.p, WS[c.sd][i], lenOf(f), out, 14, CURVES.trail);
        let worst = 1;
        for (let k = 1; k < 13; k++) {
          worst = Math.min(worst, segClear(Q[k], Q[k + 1], CP[i]));
          if (S.heightOf(Q[k]) < 0.06) sc -= 1;
          if (view && V.inFrame(Q[k], f / hz) && !V.hidden(Q[k], f / hz, CP[i])) sc += 0.15;
        }
        sc += 4 * Math.min(worst, 0.15) - 40 * Math.max(0, 0.03 - worst);
      }
      if (!best || sc > best.merit)
        best = { anchor: c.p, side: c.sd, out, onRail: c.onRail, given: c.given, merit: sc, fh: fm };
    }
  }
  return best;
}
