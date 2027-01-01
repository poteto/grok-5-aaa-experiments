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
  dirW,
  noise3,
  rng,
} from './math.js';
import { Rope, pushOut, pushSeg } from './rope.js';
import { ringPoint } from './gear.js';
export const HOOK = 0.13;
/*                                                                            */
export function waistPoint(J, C, toward, side) {
  let p = J.waist;
  if (side != null || !J.given) {
    const s = side ?? (toward ? (toL(J.F, toward)[0] > 0 ? 1 : -1) : -1);
    p = ringPoint(J, s, J.rings);
  }
  const X = Float64Array.from(p);
  for (let i = 0; i < 4; i++)
    pushOut(
      X,
      0,
      C.filter((c) => c[7] === 'torso' || c[7] === 'pack' || c[7].startsWith('leg')),
      0.01,
    );
  return Array.from(X);
}
/*                                                             */
export function autoAnchor(S, pts, J0, o = {}) {
  const a = pts[0],
    b = pts[pts.length - 1],
    travel = sub(b, a),
    far = len(travel);
  let c = [0, 0, 0];
  for (const p of pts) c = add(c, p);
  c = mul(c, 1 / pts.length);
  const up = S.upAt(c),
    side = norm(cross(up, [1, 0, 0]));
  let q;
  if (far > 1) q = mad(mad(a, norm(travel), -1.4), side, 0.9);
  else {
    const out = norm(perp(sub(a, J0.pelvis), up), side);
    q = mad(mad(c, out, 1.3), norm(perp(J0.F.z, up), [1, 0, 0]), -0.7);
  }
  let x = q[0],
    th = S.thOf(q);
  for (let i = 0; i < 20 && S.inHole(x, th, 0.25); i++) th += 3;
  return S.hull(x, th, 0.1);
}
/* 
                                                                                                          
                                                                              
 */
var solveLine__w;
export function solveLine(...a) {
  return (solveLine__w ||= __L1.cached('solveLine', solveLine__0, (a, b, o) =>
    __L1.sig([a(0), b(0), a(10), b(10), o]),
  ))(...a);
}
function solveLine__0(endA, endB, o) {
  const { frames, hz } = o,
    dt = 1 / hz,
    n = o.n ?? 20,
    E = clamp(o.energy ?? 1, 0.3, 1.5);
  const A = [],
    B = [];
  for (let f = 0; f < frames; f++) {
    A.push(endA(f));
    B.push(endB(f));
  }
  const span = A.map((a, f) => dist(a, B[f])),
    dmax = Math.max(...span),
    dmin = Math.min(...span);
  let L = o.length;
  if (!L) L = o.taut ? dmax * 1.004 : dmax * (1 + (o.slack ?? 0.12));
  L = Math.max(L, dmax * 1.002, o.minLength ?? 0.3);
  const Lmax = L,
    lenAt = new Float32Array(frames).fill(L);
  if (o.spare && !o.length) {
    const want = span.map((d) => Math.min(Lmax, Math.max(o.minLength ?? 0.3, d + o.spare)));
    for (let f = frames - 2; f >= 0; f--) want[f] = Math.max(want[f], want[f + 1] - 1.5 * dt);
    let cur = want[0];
    for (let f = 0; f < frames; f++) {
      cur = want[f] > cur ? want[f] : cur + (want[f] - cur) * (1 - Math.exp(-dt / 0.3));
      lenAt[f] = cur;
    }
    L = lenAt[0];
  }
  const seed = o.seed ?? 1,
    waves = o.waves ?? 1,
    TAU = 2 * Math.PI;
  let fm = 0;
  for (let f = 0; f < frames; f++) if (span[f] > span[fm]) fm = f;
  const eRef = norm(sub(B[fm], A[fm]), [1, 0, 0]);
  const bow = norm(perp(o.bow || [0, 1, 0], eRef), anyPerp(eRef)),
    bow2 = cross(eRef, bow);
  const FR = [];
  {
    let e = eRef,
      bw = bow;
    for (let f = 0; f < frames; f++) {
      const w = smooth(0.1, 0.4, span[f] / L);
      const want = norm(mix(eRef, norm(sub(B[f], A[f]), eRef), w), eRef);
      e = f ? norm(mix(e, want, 0.08), want) : want;
      const tgt = perp(o.bow || bow, e),
        lt = len(tgt);
      let nb = norm(mix(perp(bw, e), lt > 0.3 ? norm(tgt) : [0, 0, 0], f ? 0.05 : 1), anyPerp(e));
      if (o.up && dot(nb, o.up) < -0.2) nb = norm(perp(mad(nb, o.up, -0.2 - dot(nb, o.up)), e), nb);
      bw = norm(perp(nb, e), anyPerp(e));
      FR.push([e, bw, cross(e, bw)]);
    }
  }
  const rnd = rng(Math.floor(seed * 977) + 13),
    bends = [];
  {
    const m = 3;
    let c = 0.2 + rnd() * 0.1;
    for (let i = 0; i < m; i++) {
      bends.push({ c, w: 0.16 + rnd() * 0.1, a: (i % 2 ? -0.35 : 0.55) * (0.6 + rnd() * 0.7), b: (rnd() - 0.5) * 1.2 });
      c += (0.7 / m) * (0.8 + rnd() * 0.5);
    }
  }
  const skew = 0.7 + rnd() * 0.7,
    prof = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n,
      w = Math.sin(Math.PI * s ** skew);
    let x = 0.9 * w,
      y = 0.25 * Math.sin(TAU * s + seed) * w;
    for (const B0 of bends) {
      const g = Math.exp(-(((s - B0.c) / B0.w) ** 2)) * Math.min(1, w * 2.2);
      x += B0.a * g;
      y += B0.b * g;
    }
    prof.push([x, y]);
  }
  const shapeAt = (a, b, f = 0) => {
    const [e, bw, b2] = FR[f],
      d = dist(a, b),
      slack = clamp(1 - d / L),
      k = smooth(0.3, 0.75, slack),
      raw = [];
    let L1 = bw,
      L2 = b2,
      L3 = e;
    if (o.face) {
      L2 = norm(o.face);
      L1 = norm(perp(o.loop || o.bow || bw, L2), anyPerp(L2));
      L3 = cross(L2, L1);
      if (dot(L3, eRef) < 0) L3 = mul(L3, -1);
    }
    if (o.face) {
      const ch = sub(b, a),
        ax = norm(ch, L3);
      const out = norm(perp(L1, ax), anyPerp(ax)),
        side = cross(ax, out);
      const build = (g) => {
        const P = [[0, 0, 0]];
        let p = [0, 0, 0];
        for (let i = 0; i < n; i++) {
          const s = (i + 0.5) / n,
            q = s ** skew;
          const th =
              g *
              (0.55 * Math.cos(Math.PI * q) +
                0.75 * Math.cos(2 * Math.PI * q + 0.5) +
                0.3 * Math.cos(3 * Math.PI * s + 1.1)),
            ph = g * 0.45 * Math.cos(TAU * s + 0.5 + seed * 0.1);
          const dir = [Math.cos(th) * Math.cos(ph), Math.sin(th) * Math.cos(ph), Math.sin(ph)];
          p = mad(p, dir, L / n);
          P.push(p);
        }
        return P;
      };
      let lo = 0,
        hi = 1.8;
      for (let i = 0; i < 18; i++) {
        const m = (lo + hi) / 2;
        if (build(m)[n][0] > d) lo = m;
        else hi = m;
      }
      const P = build(lo),
        end = P[n];
      return P.map((p, i) => {
        const s = i / n,
          r = [p[0] - end[0] * s, p[1] - end[1] * s, p[2] - end[2] * s];
        return mad(mad(mad(mix(a, b, s), ax, r[0]), out, r[1]), side, r[2]);
      });
    }
    for (let i = 0; i <= n; i++) {
      const s = i / n,
        [x, y] = prof[i],
        w = Math.sin(Math.PI * s);
      const ws = Math.sin(Math.PI * s ** skew);
      const m1 = ws * (0.85 + 0.3 * x),
        m3 = 0.9 * Math.sin(TAU * s) * w + 0.3 * Math.sin(TAU * 1.5 * s + seed) * w,
        m2 = 0.4 * y + 0.3 * w;
      raw.push(
        [0, 1, 2].map((c) => (bw[c] * x + b2[c] * y) * 0.6 * (1 - k) + (L1[c] * m1 + L2[c] * m2 + L3[c] * m3) * k),
      );
    }
    const make = (g) => raw.map((r, i) => mad(mix(a, b, i / n), r, g));
    const lenOf = (P) => {
      let l = 0;
      for (let i = 1; i <= n; i++) l += dist(P[i], P[i - 1]);
      return l;
    };
    let lo = 0,
      hi = L * 1.5;
    for (let i = 0; i < 16; i++) {
      const m = (lo + hi) / 2;
      if (lenOf(make(m)) < L) lo = m;
      else hi = m;
    }
    return make(lo);
  };
  const pts = shapeAt(A[0], B[0]);
  const f1 = o.freq ?? 0.45,
    stiff = (2 * Math.PI * f1 * L * L) / 9.87;
  const R = new Rope(pts, {
    length: L,
    stiff: Math.min(stiff, 3),
    curl: (s) => ((o.curl ?? 2.5) / L) * (0.7 + 0.6 * noise3(s * 3, seed, 1)),
    damp: o.damp ?? 0.9,
    visc: 0.03,
    radius: o.radius ?? 0.02,
    minBend: o.minBend ?? Math.min(0.12, L / 12),
  });
  R.pin(0, A[0]);
  R.pin(n, B[0]);
  const C0 = o.caps(0);
  R.goal = new Float64Array((n + 1) * 3);
  R.goalK = new Float64Array(n + 1);
  const guide = (a, b, k, f) => {
    const P = shapeAt(a, b, f);
    for (let i = 0; i <= n; i++) {
      R.goal.set(P[i], i * 3);
      R.goalK[i] = k * (0.3 + 0.7 * Math.sin((Math.PI * i) / n));
    }
  };
  guide(A[0], B[0], 6, 0);
  for (let i = 0; i < 300; i++) {
    R.step(1 / 240, C0, o.hull, i % 3 === 0);
    R.reach();
  }
  R.V.fill(0);
  for (let i = 1; i < n; i++) {
    const w = Math.sin((Math.PI * i) / n);
    R.V.set(mul(add(bow2, mul(bow, 0.4)), (o.drift ?? 0.12) * w * E), i * 3);
  }
  const pos = new Float32Array(frames * (n + 1) * 3),
    tension = new Float32Array(frames),
    strain = new Float32Array(frames);
  const sub_ = o.substeps ?? 12,
    h = dt / sub_;
  for (let f = 0; f < frames; f++) {
    const C = o.caps(f);
    if (f > 0) {
      L = lenAt[f];
      R.L = L;
      R.l = L / n;
      const va = mul(sub(A[f], A[f - 1]), hz),
        vb = mul(sub(B[f], B[f - 1]), hz);
      R.ref.set([...va, ...vb]);
      guide(A[f], B[f], o.hold ?? 0.6, f);
      for (let s = 1; s <= sub_; s++) {
        const u = s / sub_;
        R.pin(0, mix(A[f - 1], A[f], u));
        R.pin(n, mix(B[f - 1], B[f], u));
        R.step(h, C, o.hull, s % 3 === 0);
        if (s % 3 === 0) R.reach(1.005);
      }
    }
    if (o.round)
      for (let k = 0; k < o.round; k++) {
        const X = R.X;
        for (let i = 1; i < n; i++)
          for (let c = 0; c < 3; c++) {
            const q = i * 3 + c;
            X[q] += 0.35 * ((X[q - 3] + X[q + 3]) / 2 - X[q]);
          }
        R.stretch(R.l);
      }
    for (let k = 0; k < 6; k++) {
      R.stretch(R.l);
      R.reach(1.01);
      R.collide(C, o.hull);
    }
    if (R.length() > L * 1.08)
      for (let k = 0; k < 20; k++) {
        R.stretch(R.l);
        R.reach(1.01);
      }
    for (let k = 0; k < 3; k++) R.collide(C, o.hull);
    for (let k = 0; k < 12; k++) {
      let hit = 0;
      for (let i = 1; i < n; i++) hit += pushOut(R.X, i * 3, C, 0.015);
      for (let i = 0; i < n; i++) hit += pushSeg(R.X, R.W, i, C, 0.015, 6);
      if (o.hull) for (let i = 1; i < n; i++) o.hull(R.X, i * 3, 0.02);
      if (hit < 1e-4) break;
    }
    pos.set(R.X, f * (n + 1) * 3);
    tension[f] = smooth(0.93, 0.995, span[f] / L);
    strain[f] = R.length() / L - 1;
  }
  return { pos, n, L: Lmax, lenAt, span, tension, strain, frames, hz, dmax, dmin };
}
/*                                                                             */
export function clearance(rec, caps, S) {
  let worst = 0,
    hullMin = 1e9;
  const n = rec.n;
  for (let f = 0; f < rec.frames; f += 2) {
    const C = caps(f);
    for (let i = 1; i < n; i++)
      for (let k = 0; k < 4; k++) {
        const q = (f * (n + 1) + i) * 3,
          u = k / 4;
        if (i === n - 1 && k) break;
        const p = [0, 1, 2].map((c) => rec.pos[q + c] + (rec.pos[q + 3 + c] - rec.pos[q + c]) * u),
          X = Float64Array.from(p);
        worst = Math.max(worst, pushOut(X, 0, C, 0));
        if (S && !S.inHole(p[0], S.thOf(p)) && !(S.room && S.heightOf(p) < 0 && !S.collide(Float64Array.from(p), 0, 0)))
          hullMin = Math.min(hullMin, S.heightOf(p));
      }
  }
  return { penetration: worst, hull: hullMin > 1e8 ? 0 : hullMin };
}
/*                                            */
export function segDist(p, q, a, b) {
  const d1 = sub(q, p),
    d2 = sub(b, a),
    r = sub(p, a),
    A = dot(d1, d1),
    E = dot(d2, d2),
    F = dot(d2, r);
  let s = 0,
    t = 0;
  if (E < 1e-10) s = clamp(-dot(d1, r) / (A || 1));
  else {
    const C = dot(d1, r),
      B = dot(d1, d2),
      den = A * E - B * B;
    s = den > 1e-10 ? clamp((B * F - C * E) / den) : 0;
    t = (B * s + F) / E;
    if (t < 0) {
      t = 0;
      s = clamp(-C / (A || 1));
    } else if (t > 1) {
      t = 1;
      s = clamp((B - C) / (A || 1));
    }
  }
  return dist(mad(p, d1, s), mad(a, d2, t));
}
/*                                              */
export function segClear(p, q, C) {
  let m = 1e9;
  for (const k of C) m = Math.min(m, segDist(p, q, [k[0], k[1], k[2]], [k[3], k[4], k[5]]) - k[6]);
  return m;
}
/*                                                                                                  */
export function cableEye(J, w, c, sd, hk = 0.13) {
  const e = norm(sub(c, w)),
    out = mul(J.F.x, sd);
  return mad(w, norm(add(mul(e, 0.6), mul(out, 0.8)), e), hk);
}
/*                                                         */
export const extender = (J, w, sd, l) => (l ? mad(w, norm(add(mul(J.F.x, sd), mul(J.F.z, 0.25))), l) : w);
/* 
                                                                                              
                                                                           
 */
var routeAnchor__w;
export function routeAnchor(...a) {
  return (routeAnchor__w ||= __L1.cached('routeAnchor', routeAnchor__0, (S, J, c, o) =>
    __L1.sig([J[0].pelvis, J[J.length - 1].pelvis, o]),
  ))(...a);
}
function routeAnchor__0(S, J, caps, o = {}) {
  const R = routeOnce(S, J, caps, o, 0);
  if (R.worst > 0.02 || o.extender === false) return R;
  const R2 = routeOnce(S, J, caps, o, 0.15);
  return R2.worst > R.worst + 0.03 ? R2 : R;
}
function routeOnce(S, J, caps, o, ext) {
  const n = J.length,
    step = Math.max(1, Math.floor(n / 40)),
    idx = [];
  for (let f = 0; f < n; f += step) idx.push(f);
  idx.push(n - 1);
  const a = J[0].pelvis,
    b = J[n - 1].pelvis,
    up = S.upAt(a),
    travel = dist(a, b),
    dir = norm(perp(sub(b, a), up), [-1, 0, 0]),
    side = cross(up, dir);
  let best = null,
    bs = -1e9;
  const cands = [];
  if (o.anchor) cands.push(o.anchor);
  else {
    const backs = travel > 1 ? [0.8, 1.4, 2.0, 2.8, 3.4, 0.2, -0.6, -1.4, -2.2, -3] : [-2, -1.3, -0.6, 0.6, 1.3, 2],
      lats =
        travel > 1
          ? [-2.8, -2.4, -2.0, -1.6, -1.25, -0.9, 0.9, 1.25, 1.6, 2.0, 2.4, 2.8]
          : [-2, -1.4, -0.8, 0.8, 1.4, 2];
    const P = S.L.panel,
      onPanel = (x, th) =>
        P &&
        Math.abs(x - P.x) < (P.len || 1) / 2 + 0.2 &&
        Math.abs((((th - P.th) * Math.PI) / 180) * S.ship.r) < (P.w || 1) / 2 + 0.2;
    const nearRail = (p) =>
      S.rails.some((r) => dist(S.onRail(r, p), p) < 0.25) || dist(S.hull(S.foot.x, S.foot.th, 0.1), p) < 0.6;
    const t0 = S.ship.tileFrom,
      t1 = S.ship.tileTo,
      onTile = (th) =>
        (t0 != null && (th - t0 + 720) % 360 < ((t1 - t0 + 360) % 360) + 3) ||
        (t0 != null && (t0 - th + 720) % 360 < 3);
    for (const back of backs)
      for (const lat of lats) {
        const q = mad(mad(a, dir, -back), side, lat),
          th = S.thOf(q);
        if (!S.inHole(q[0], th, 0.35) && !onPanel(q[0], th) && Math.hypot(back, lat) > 1.2) {
          const p = S.hull(q[0], th, o.h ?? 0.1);
          if (nearRail(p)) continue;
          p.cost = (travel > 1 && back < 0.5 ? 0.1 + 0.04 * -back : 0) + 0.04 * Math.abs(lat) + (onTile(th) ? 0.3 : 0);
          cands.push(p);
        }
      }
    if (!cands.length)
      cands.push(
        autoAnchor(
          S,
          idx.map((f) => J[f].pelvis),
          J[0],
        ),
      );
  }
  const C = idx.map((f) =>
    caps(f).map((k) => {
      if (!String(k[7]).startsWith('leg')) return k;
      const q = k.slice();
      q[6] += 0.05;
      return q;
    }),
  );
  for (const sd of o.side != null ? [o.side] : [1, -1]) {
    const W = idx.map((f) => extender(J[f], ringPoint(J[f], sd, J[f].rings), sd, ext));
    for (const c of cands) {
      let worst = 1e9,
        sum = 0,
        dmax = 0,
        dmin = 1e9,
        across = 0,
        deep = 0;
      const pre = -0.03 * Math.max(dist(c, a), dist(c, b)) - (c.cost || 0) + (o.prefer ? o.prefer(c, sd) : 0);
      if (8 * 0.12 + 0.5 + pre < bs) continue;
      for (let i = 0; i < idx.length; i++) {
        const w = cableEye(J[idx[i]], W[i], c, sd, o.hk),
          e = norm(sub(c, w)),
          dd = dist(c, w);
        dmax = Math.max(dmax, dd);
        dmin = Math.min(dmin, dd);
        const cl = segClear(mad(w, e, 0.12), c, C[i]);
        worst = Math.min(worst, cl);
        sum += Math.min(cl, 0.25);
        deep += Math.max(0, 0.05 - cl);
        const F = J[idx[i]].F;
        across += Math.max(0, -dot(e, F.x) * sd) + 0.5 * Math.max(0, -dot(e, F.y) - 0.5);
        for (const u of [0.35, 0.6, 0.8]) {
          const m = mix(w, c, u),
            hh = S.heightOf(m);
          if (hh < 0.04) worst = Math.min(worst, hh - 0.08);
          if (hh < 0.8 && S.inHole(m[0], S.thOf(m), 0.1)) worst = Math.min(worst, -0.1);
        }
        if (8 * Math.min(worst, 0.12) + 0.5 + pre < bs) break;
      }
      const sc =
        8 * Math.min(worst, 0.12) +
        (2 * sum) / idx.length -
        (6 * deep) / idx.length -
        (0.3 * across) / idx.length -
        0.8 * Math.max(0, 1.3 - dmin) +
        pre;
      if (sc > bs) {
        bs = sc;
        best = { anchor: [c[0], c[1], c[2]], side: sd, worst, ext };
      }
    }
  }
  return best;
}
/* 
                                                                                                           
                                                                                              
 */
var solveCable__w;
export function solveCable(...a) {
  return (solveCable__w ||= __L1.cached('solveCable', solveCable__0, (a, b, o) =>
    __L1.sig([a(0), b(0), a(10), b(10), o]),
  ))(...a);
}
function solveCable__0(endA, endB, o) {
  const { frames, hz } = o,
    dt = 1 / hz,
    n = o.n ?? 24,
    E = clamp(o.energy ?? 1, 0.3, 1.5),
    seed = o.seed ?? 1;
  const A = [],
    B = [];
  for (let f = 0; f < frames; f++) {
    A.push(endA(f));
    B.push(endB(f));
  }
  const span = A.map((a, f) => dist(a, B[f])),
    dmax = Math.max(...span),
    dmin = Math.min(...span);
  const M = (n + 1) * 3,
    pos = new Float32Array(frames * M),
    tension = new Float32Array(frames),
    strain = new Float32Array(frames),
    lenAt = new Float32Array(frames);
  const e0 = norm(sub(B[0], A[0]), [1, 0, 0]),
    bow = norm(perp(o.bow || [0, 1, 0], e0), anyPerp(e0));
  const base = new Float64Array(frames * M),
    bend = new Float64Array(frames * 4),
    X = new Float64Array(M),
    W = new Float64Array(n + 1).fill(1);
  W[0] = W[n] = 0;
  const lim = o.maxBend ?? 0.2;
  let reel = span[0],
    lag = [0, 0, 0];
  const tent = (i, k) => (i <= k ? i / Math.max(k, 1e-3) : (n - i) / Math.max(n - k, 1e-3));
  for (let f = 0; f < frames; f++) {
    const a = A[f],
      b = B[f],
      d = span[f],
      e = norm(sub(b, a), e0),
      bw = norm(perp(bow, e), anyPerp(e)),
      b2 = cross(e, bw);
    reel = d > reel ? d : reel + (d - reel) * (1 - Math.exp(-dt / 0.5));
    const slack = Math.min(0.03, 0.003 + (reel - d) / Math.max(d, 0.5));
    const amp = Math.min(0.08, Math.sqrt(slack) * d * 0.3) * E;
    const vb = f ? mul(sub(b, B[f - 1]), hz) : [0, 0, 0];
    lag = mix(lag, perp(vb, e), 1 - Math.exp(-dt / 0.25));
    for (let i = 0; i <= n; i++) {
      const s = i / n,
        w = Math.sin(Math.PI * s),
        w2 = Math.sin(Math.PI * s ** 1.4);
      base.set(
        mad(
          mad(mad(mix(a, b, s), bw, amp * w), b2, amp * 0.5 * Math.sin(2 * Math.PI * s + seed) * w),
          lag,
          -0.05 * w2 * E,
        ),
        f * M + i * 3,
      );
    }
    tension[f] = 1 - smooth(0.004, 0.03, slack);
    const C = o.caps(f),
      o3 = f * M;
    let k = n / 2,
      v = [0, 0, 0];
    for (let it = 0; it < 6; it++) {
      for (let i = 0; i <= n; i++) {
        const g = tent(i, k);
        for (let c = 0; c < 3; c++) X[i * 3 + c] = base[o3 + i * 3 + c] + v[c] * g;
      }
      let im = 0,
        mm = 0,
        pv = null;
      for (let i = 1; i < n; i++) {
        const q = i * 3,
          p = [X[q], X[q + 1], X[q + 2]];
        if (pushOut(X, q, C, 0.03) > 0) {
          const dv = [X[q] - p[0], X[q + 1] - p[1], X[q + 2] - p[2]],
            m = len(dv);
          if (m > mm) {
            mm = m;
            im = i;
            pv = dv;
          }
        }
      }
      if (!im) break;
      if (it === 0) k = im;
      const g = Math.max(0.4, tent(im, k));
      v = mad(v, pv, 1 / g);
      const l = len(v),
        lm = Math.min(lim, 0.1 * d);
      if (l > lm) {
        v = mul(v, lm / l);
        break;
      }
    }
    bend.set([v[0], v[1], v[2], k], f * 4);
  }
  const touch = new Uint8Array(frames);
  let cv = [0, 0, 0],
    ck = n / 2;
  for (let f = 0; f < frames; f++) {
    const w = [bend[f * 4], bend[f * 4 + 1], bend[f * 4 + 2]],
      m = len(w),
      cm = len(cv);
    if (m > 1e-5) {
      touch[f] = 1;
      if (m >= cm * 0.8) {
        ck = cm < 1e-3 ? bend[f * 4 + 3] : lerp(ck, bend[f * 4 + 3], 0.15);
        cv = mix(cv, w, 0.5);
      } else cv = mix(cv, w, 0.1);
    } else cv = mul(cv, Math.exp(-dt / 0.2));
    const v = cv,
      k = ck;
    for (let i = 0; i <= n; i++) {
      const g = tent(i, k);
      for (let c = 0; c < 3; c++) X[i * 3 + c] = base[f * M + i * 3 + c] + v[c] * g;
    }
    const C = o.caps(f);
    for (let it = 0; it < 12; it++) {
      let hit = 0;
      for (let i = 1; i < n; i++) hit += pushOut(X, i * 3, C, 0.01);
      for (let i = 0; i < n; i++) hit += pushSeg(X, W, i, C, 0.01, 6);
      if (o.hull) for (let i = 1; i < n; i++) o.hull(X, i * 3, 0.012);
      if (hit < 1e-5) break;
    }
    pos.set(X, f * M);
    let l = 0;
    for (let i = 0; i < n * 3; i += 3) l += Math.hypot(X[i + 3] - X[i], X[i + 4] - X[i + 1], X[i + 5] - X[i + 2]);
    lenAt[f] = l;
  }
  return {
    pos,
    n,
    L: Math.max(...lenAt),
    lenAt,
    span,
    tension,
    strain,
    frames,
    hz,
    dmax,
    dmin,
    cable: true,
    touched: touch,
  };
}
