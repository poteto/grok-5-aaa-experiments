import * as __L1 from '../../lib/l1snap.js';

import { CUBE, EARTH } from './shader.js';
import { dot, mad, mul, sub, cross, len, norm, clamp, perp, D2R } from './util.js';
const KN = 8;
/*                                                         */
function hit(h, o, d) {
  const a = d[1] * d[1] + d[2] * d[2],
    b = o[1] * d[1] + o[2] * d[2],
    c = o[1] * o[1] + o[2] * o[2] - h.r * h.r;
  if (a < 1e-8) return -1;
  const q = b * b - a * c;
  if (q < 0) return -1;
  const sq = Math.sqrt(q);
  let t = (-b - sq) / a;
  const t1 = (-b + sq) / a;
  if (t < 0) return -1;
  let x = o[0] + d[0] * t;
  if (x < h.x0) {
    if (d[0] <= 0) return -1;
    t = (h.x0 - o[0]) / d[0];
    if (t > t1) return -1;
    x = h.x0;
  }
  if (x > h.x1) {
    if (d[0] >= 0) return -1;
    t = (h.x1 - o[0]) / d[0];
    if (t > t1) return -1;
    x = h.x1;
  }
  if (x <= h.noseX) return t;
  const inside = (s) => {
    const xx = o[0] + d[0] * s;
    return xx >= h.x0 && xx <= h.x1 && Math.hypot(o[1] + d[1] * s, o[2] + d[2] * s) <= h.at(xx) + 0.005;
  };
  let prev = t;
  for (let i = 1; i <= 24; i++) {
    const s = t + ((t1 - t) * i) / 24;
    if (inside(s)) {
      let lo = prev,
        hi = s;
      for (let k = 0; k < 8; k++) {
        const m = (lo + hi) / 2;
        if (inside(m)) hi = m;
        else lo = m;
      }
      return hi;
    }
    prev = s;
  }
  return -1;
}
/*                                                                                         */
export function steelSamples(h, B, hide = [], nx = 64, ny = 36) {
  const z = cross(h.x, h.y),
    loc = (v) => [dot(v, h.x), dot(v, h.y), dot(v, z)],
    wld = (v) => mad(mad(mul(h.x, v[0]), h.y, v[1]), z, v[2]);
  const o = loc(sub(B.p, h.o)),
    tx = (B.ty * 16) / 9,
    out = [];
  const discs = hide
    .map((p) => {
      const d = sub(p, B.p),
        w = dot(d, B.f);
      return w > 0.2 ? [dot(d, B.r) / w / B.ty, dot(d, B.u) / w / B.ty, p[3] / w / B.ty, w] : null;
    })
    .filter(Boolean);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = ((((i + 0.5) / nx) * 2 - 1) * 16) / 9,
        y = ((j + 0.5) / ny) * 2 - 1;
      const dw = norm(mad(mad(B.f, B.r, x * B.ty), B.u, y * B.ty)),
        d = loc(dw),
        t = hit(h, o, d);
      if (t < 0) continue;
      const p = mad(o, d, t),
        rr = Math.hypot(p[1], p[2]) || 1,
        cy = p[1] / rr;
      let edge = Math.cos((h.tileAt ? h.tileAt(p[0]) : h.tile) * D2R);
      if (p[0] > h.noseX && h.edge) edge = h.edge[Math.min(15, Math.round(((p[0] - h.noseX) / (h.x1 - h.noseX)) * 15))];
      if (cy < edge) continue;
      const w = t * dot(dw, B.f);
      if (discs.some((c) => c[3] < w && Math.hypot(x - c[0], y - c[1]) < c[2])) continue;
      const sl = p[0] > h.noseX ? (h.at(Math.min(h.x1, p[0] + 0.2)) - h.at(p[0] - 0.2)) / 0.4 : 0;
      const n = wld(norm([-sl, cy, p[2] / rr])),
        dn = dot(dw, n);
      if (dn > -0.03) continue;
      let near = 0;
      for (const c of discs) near = Math.max(near, 1 - clamp((Math.hypot(x - c[0], y - c[1]) - c[2]) / 0.5));
      out.push({ R: mad(dw, n, -2 * dn), n, x, y, t, w: 1, near, hx: p[0], ha: Math.atan2(p[2], p[1]) * h.r });
    }
  return out;
}
const quant = (v, q) => v[Math.min(v.length - 1, Math.max(0, Math.floor(q * v.length)))];
/*                                                                */
function planar(S, v) {
  let n = 0,
    mx = 0,
    my = 0,
    mv = 0;
  for (let i = 0; i < S.length; i++) {
    const w = S[i].w;
    n += w;
    mx += S[i].x * w;
    my += S[i].y * w;
    mv += v[i] * w;
  }
  mx /= n;
  my /= n;
  mv /= n;
  let xx = 0,
    yy = 0,
    xy = 0,
    xv = 0,
    yv = 0,
    vv = 0;
  for (let i = 0; i < S.length; i++) {
    const w = S[i].w,
      a = S[i].x - mx,
      b = S[i].y - my,
      c = v[i] - mv;
    xx += a * a * w;
    yy += b * b * w;
    xy += a * b * w;
    xv += a * c * w;
    yv += b * c * w;
    vv += c * c * w;
  }
  const det = xx * yy - xy * xy;
  if (det < 1e-9 || vv < 1e-9) return { r2: 0, gx: 0, gy: 0 };
  const gx = (xv * yy - yv * xy) / det,
    gy = (yv * xx - xv * xy) / det;
  return { r2: clamp((gx * xv + gy * yv) / vv), gx, gy };
}
const runOf = (knots, a) => {
  const w = knots[KN - 1] - knots[0];
  if (a <= knots[0]) return (a - knots[0]) / w;
  if (a >= knots[KN - 1]) return 1 + (a - knots[KN - 1]) / w;
  for (let i = 0; i < KN - 1; i++)
    if (a < knots[i + 1]) return (i + (a - knots[i]) / (knots[i + 1] - knots[i])) / (KN - 1);
  return 1;
};
const Q0 = (O, k, far, d) => {
  const a = O[k] ?? d,
    b = O.far?.[k] ?? a;
  return a + (b - a) * far;
};
/*                                                                                                     */
function split(frames, want) {
  const all = frames.flatMap((f) => f.v).sort((a, b) => a - b);
  const share = (v, c) => {
    let lo = 0,
      hi = v.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (v[m] < c) lo = m + 1;
      else hi = m;
    }
    return lo / v.length;
  };
  let best = null;
  for (let q = 0.15; q <= 0.851; q += 0.025) {
    const c = quant(all, q);
    let err = 0,
      worst = 1;
    for (const f of frames) {
      const s = share(f.v, c);
      err += f.w * (s - want) ** 2;
      worst = Math.min(worst, s, 1 - s);
    }
    const cost = err / frames.reduce((a, f) => a + f.w, 0) - 0.5 * Math.min(worst, 0.3);
    if (!best || cost < best.cost) best = { cost, c, worst };
  }
  return best;
}
/* 
                                                                                                                 
                                                                                                                 
                                                                       
 */
function fitCalm(h, S, G, O, dist) {
  let M = [0, 0, 0],
    N0 = [0, 0, 0];
  for (const s of S) {
    M = mad(M, s.R, s.w);
    N0 = mad(N0, s.n, s.w);
  }
  M = perp(len(M) > 1e-3 ? M : S[0].R, h.x);
  let A = cross(h.x, M);
  const C = h.x;
  let v = S.map((s) => Math.atan2(dot(s.R, A), dot(s.R, M)));
  const ks = [...new Set(S.map((s) => s.k))];
  let up = 0;
  for (const k of ks) {
    const idx = S.map((s, j) => j).filter((j) => S[j].k === k);
    if (idx.length < 8) continue;
    const P = planar(
        idx.map((j) => S[j]),
        idx.map((j) => v[j]),
      ),
      gl = Math.hypot(P.gx, P.gy) || 1;
    up += (P.gy / gl) * (k ? 0.7 : 1);
  }
  up += 0.15 * dot(A, mul(G.by, -1)) * ks.length;
  if (up < 0 !== !!O.flip) {
    A = mul(A, -1);
    v = v.map((a) => -a);
  }
  const order = v.map((a, i) => i).sort((a, b) => v[a] - v[b]);
  const tot = S.reduce((a, s) => a + s.w, 0);
  const wq = (q) => {
    let acc = 0;
    for (const i of order) {
      acc += S[i].w;
      if (acc >= q * tot) return v[i];
    }
    return v[order[order.length - 1]];
  };
  let lo = wq(0.03),
    hi = wq(0.97);
  const minS = (O.minSpan ?? 30) * D2R;
  if (hi - lo < minS) {
    const c = (lo + hi) / 2;
    lo = c - minS / 2;
    hi = c + minS / 2;
  }
  const eq = O.even ?? 0.6,
    knots = [];
  for (let k = 0; k < KN; k++) {
    const f = k / (KN - 1);
    knots.push((lo + (hi - lo) * f) * (1 - eq) + wq(0.03 + 0.94 * f) * eq);
  }
  const step = ((hi - lo) / (KN - 1)) * 0.5;
  for (let i = 1; i < KN; i++) knots[i] = Math.max(knots[i], knots[i - 1] + step);
  const run = (a) => runOf(knots, a),
    r = v.map(run);
  const worth = (s) =>
    (1 - (O.clearCrew ?? 0.5) * s.near) *
    (1 - 0.6 * clamp((Math.abs(s.x) - 1.3) / 0.45)) *
    (1 - 0.6 * clamp((Math.abs(s.y) - 0.7) / 0.3));
  const W = S.map(worth);
  const seen = (c, w) => {
    let a = 0;
    for (let j = 0; j < S.length; j++) {
      const q = (r[j] - c) / w;
      if (Math.abs(q) < 2.5) a += S[j].w * W[j] * Math.exp(-q * q);
    }
    return a / tot;
  };
  const pick = (want, a, b, pull) => {
    let best = want,
      bs = -1e9;
    const bw = O.bandW ?? 0.1;
    for (let c = a; c <= b + 1e-6; c += 0.025) {
      const sc = seen(c, bw) / (bw * 1.77) - pull * ((c - want) / 0.2) ** 2;
      if (sc > bs) {
        bs = sc;
        best = c;
      }
    }
    return best;
  };
  const want = O.at ?? 0.65,
    reach = O.reach ?? 0.15;
  const edge = pick(want, want - reach, want + reach, 0.25);
  const gap = O.echoGap ?? 0.42,
    e0 = edge > 0.5 ? edge - gap : edge + gap;
  const echoAt = pick(e0, Math.max(0.12, e0 - 0.1), Math.min(0.88, e0 + 0.1), 0.2) - edge;
  const acr = (R) => Math.asin(clamp(dot(R, C), -1, 1));
  const across = S.map((s) => acr(s.R)).sort((a, b) => a - b),
    width = quant(across, 0.95) - quant(across, 0.05),
    mid = quant(across, 0.5);
  let ref = S.map((s, j) => j).filter((j) => S[j].k === 0);
  if (ref.length < 12) ref = S.map((s, j) => j);
  const R0 = ref.map((j) => S[j]);
  const P1 = planar(
      R0,
      ref.map((j) => r[j]),
    ),
    P2 = planar(
      R0,
      R0.map((s) => acr(s.R)),
    );
  const g1 = Math.hypot(P1.gx, P1.gy),
    g2 = Math.hypot(P2.gx, P2.gy);
  const ratio = g1 > 1e-4 && g2 > 1e-4 ? clamp(g1 / g2, 0.2, 6) : 1 / Math.max(knots[KN - 1] - knots[0], 0.2);
  let glint = G.L0,
    staged = false;
  if (O.stageGlint !== false) {
    let pc = 1e9;
    for (const j of ref) {
      const s = S[j];
      if (Math.abs(s.x) > 1.3 || Math.abs(s.y) > 0.85 || dot(s.n, G.L0) < 0.2) continue;
      const cost =
        0.6 * Math.acos(clamp(dot(s.R, G.L0), -1, 1)) + 8 * Math.abs(r[j] - edge) + 2 * s.near + 0.3 * Math.abs(s.x);
      if (cost < pc) {
        pc = cost;
        glint = s.R;
        staged = true;
      }
    }
  }
  const every = Math.ceil(ref.length / 160);
  const pts = ref.filter((j, i) => i % every === 0).map((j) => [r[j] - 0.5, acr(S[j].R) - mid]);
  return {
    round: true,
    echoAt,
    N0: len(N0) > 1e-3 ? norm(N0) : null,
    pts,
    M,
    A,
    C,
    knots,
    span: knots[KN - 1] - knots[0],
    width,
    mid,
    clear: [],
    open: 1,
    dist,
    turn: Math.round(edge * 100),
    r2: P1.r2,
    n: S.length,
    share: 0,
    edge,
    worst: 0,
    glint,
    staged,
    aspect: 1,
    ratio,
    screen: g1,
  };
}
/* 
                                                                                                                  
                                                                                                                
                              
 */
var fitMirror__w;
export function fitMirror(...a) {
  return (fitMirror__w ||= __L1.cached('fitMirror', fitMirror__0, (h, c, G, O, hide) => __L1.sig([c, G.by, O, hide])))(
    ...a,
  );
}
function fitMirror__0(h, cams, G, O, hide = []) {
  let S = [];
  const per = cams.map((B, k) => steelSamples(h, B, hide[k] || [], k ? 48 : 72, k ? 27 : 40));
  per.forEach((s, k) => {
    const w = ((k ? (O.follow ?? 0.7) : 1) * 1000) / Math.max(s.length, 1);
    for (const q of s) {
      q.w = w;
      q.k = k;
    }
    S = S.concat(s);
  });
  const down = mul(G.by, -1);
  if (S.length < 12) {
    const M = mul(cams[0].f, -1),
      A = perp(down, M),
      C = cross(M, A);
    return {
      M,
      A,
      C,
      knots: Array.from({ length: KN }, (_, i) => (i / (KN - 1) - 0.5) * 1.6),
      span: 1.6,
      width: 1.6,
      mid: 0,
      dist: 20,
      turn: 0,
      r2: 0,
      n: 0,
      share: 0,
      edge: 0.5,
      worst: 0,
      glint: G.L0,
      staged: false,
      aspect: 1,
      clear: [],
      open: 1,
    };
  }
  if (O.calm) {
    const K = h.holes?.length
      ? S.filter((s) => !h.holes.some((o) => Math.abs(s.hx - o[0]) < o[2] && Math.abs(s.ha - o[1]) < o[3]))
      : S;
    const U = K.length > 40 ? K : S,
      d = quant(
        U.map((s) => s.t).sort((a, b) => a - b),
        0.5,
      );
    if (O.beyond && d > (O.within ?? 12)) return fitMirror(h, cams, G, O.beyond, hide);
    return fitCalm(h, U, G, O, d);
  }
  let M = [0, 0, 0];
  for (const s of S) M = mad(M, s.R, s.w);
  M = len(M) > 1e-3 ? norm(M) : S[0].R;
  const T0 = perp(down, M),
    T1 = cross(M, T0);
  const ang = (R, A) => Math.asin(clamp(dot(R, A), -1, 1));
  const dist = quant(
    S.map((s) => s.t).sort((a, b) => a - b),
    0.5,
  );
  const far = clamp((dist - 8) / 4),
    far0 = clamp((dist - 10) / 25);
  const edge = O.edge + ((O.far?.edge ?? O.edge) - O.edge) * far;
  const groups = cams
    .map((B, k) => S.map((s, j) => j).filter((j) => S[j].k === k))
    .map((idx, k) => ({ idx, k, w: k ? (O.follow ?? 0.7) : 1 }))
    .filter((g) => g.idx.length >= 8);
  const ref = groups[0] ? groups[0].idx.map((j) => S[j]) : S;
  const ext = (key) => {
    const v = ref.map((s) => s[key]).sort((a, b) => a - b);
    return quant(v, 0.95) - quant(v, 0.05) + 0.05;
  };
  const aspect = ext('x') / ext('y');
  const slant = (O.slant ?? 0.35) + (O.slantThin ?? 0.5) * clamp((aspect - 3) / 3);
  let best = null;
  const N = 36;
  for (let i = 0; i < N; i++) {
    const th = O.turn != null ? O.turn * D2R : (i / N) * Math.PI * 2;
    const A = mad(mul(T0, Math.cos(th)), T1, Math.sin(th));
    const v = S.map((s) => ang(s.R, A));
    let r2 = 0,
      cnt = 0,
      lay = 0,
      span = 0;
    const frames = groups.map((g) => {
      const gv = g.idx.map((j) => v[j]),
        P = planar(
          g.idx.map((j) => S[j]),
          gv,
        ),
        gl = Math.hypot(P.gx, P.gy) || 1;
      const sv = gv.slice().sort((a, b) => a - b);
      r2 += P.r2 * g.w;
      cnt += g.w;
      span += (quant(sv, 0.95) - quant(sv, 0.05)) * g.w;
      const off = Math.acos(clamp(-P.gy / gl, -1, 1));
      lay += Math.cos(Math.min(Math.PI, Math.max(0, Math.abs(off - slant) - 0.15) * 1.2)) * g.w;
      return { v: sv, w: g.w };
    });
    cnt ||= 1;
    r2 /= cnt;
    lay /= cnt;
    span /= cnt;
    const sp = frames.length ? split(frames, edge) : { c: 0, worst: 0.5 };
    let cw = 0,
      cv = 0;
    for (let j = 0; j < S.length; j++)
      if (S[j].near > 0) {
        cw += S[j].near;
        cv += S[j].near * (v[j] > sp.c ? 1 : 0);
      }
    const crowd = cw > 1 ? cv / cw - 0.5 : 0;
    let seen = 0,
      onl = 0;
    for (let j = 0; j < S.length; j++)
      if (Math.abs(v[j] - sp.c) < span * 0.08) {
        const s = S[j];
        onl += s.w;
        seen += s.w * (1 - s.near) * (Math.abs(s.y) < 0.85 && Math.abs(s.x) < 1.6 ? 1 : 0.3);
      }
    const shown = onl > 0 ? seen / onl : 0;
    const merit =
      Q0(O, 'truth', far, 0.4) * Math.cos(th) +
      (O.clean ?? 1.0) * r2 +
      (O.wide ?? 0.6) * Math.min(span, 1.2) +
      (O.steady ?? 3) * Math.min(sp.worst, 0.3) +
      Q0(O, 'upright', far, 1.5) * lay +
      Q0(O, 'along', far, 0) * (1 - Math.abs(dot(A, h.x))) ** 2 +
      (O.across ?? 1.0) * far0 * (1 - Math.abs(dot(A, h.x))) +
      (O.shown ?? 0) * (1 - far) * shown -
      Q0(O, 'clearCrew', far, 0) * crowd;
    if (!best || merit > best.merit) best = { merit, A, v, span, r2, th, sp };
  }
  const { A, v } = best,
    C = cross(M, A);
  const order = v.map((a, i) => i).sort((a, b) => v[a] - v[b]);
  const tot = S.reduce((a, s) => a + s.w, 0);
  const wq = (q) => {
    let acc = 0;
    for (const i of order) {
      acc += S[i].w;
      if (acc >= q * tot) return v[i];
    }
    return v[order[order.length - 1]];
  };
  const c = best.sp.c,
    minHalf = ((O.minSpan ?? 16) * D2R) / 2;
  let lo = Math.min(wq(0.04), c - minHalf),
    hi = Math.max(wq(0.96), c + minHalf);
  const a0 = c - lo,
    a1 = hi - c;
  if (a0 < a1 * 0.4) lo = c - a1 * 0.4;
  if (a1 < a0 * 0.4) hi = c + a0 * 0.4;
  const eq = O.even ?? 0.4;
  let acc = 0;
  for (const i of order) {
    if (v[i] >= c) break;
    acc += S[i].w;
  }
  const qc = acc / tot;
  const knots = [];
  for (let k = 0; k < KN; k++) {
    const f = k / (KN - 1);
    const lin = f < edge ? lo + ((c - lo) * f) / edge : c + ((hi - c) * (f - edge)) / (1 - edge);
    const q =
      f < edge
        ? 0.04 + ((Math.max(qc, 0.04) - 0.04) * f) / edge
        : qc + ((Math.max(0.96, qc) - qc) * (f - edge)) / (1 - edge);
    knots.push(lin * (1 - eq) + wq(q) * eq);
  }
  const step = ((hi - lo) / (KN - 1)) * 0.6;
  for (let i = 1; i < KN; i++) knots[i] = Math.max(knots[i], knots[i - 1] + step);
  const open = 1 / clamp(Q0(O, 'squeeze', far, 1), 0.3, 2);
  const at = (a) => {
    const f = clamp(a) * (KN - 1),
      i = Math.min(KN - 2, Math.floor(f));
    return knots[i] + (knots[i + 1] - knots[i]) * (f - i);
  };
  const ce = at(edge);
  for (let i = 0; i < KN; i++) knots[i] = ce + (knots[i] - ce) * open;
  const run = (a) => runOf(knots, a);
  const across = S.map((s) => Math.atan2(dot(s.R, C), dot(s.R, M))).sort((a, b) => a - b);
  const width = quant(across, 0.95) - quant(across, 0.05);
  const P1 = planar(
      ref,
      ref.map((s) => run(ang(s.R, A))),
    ),
    P2 = planar(
      ref,
      ref.map((s) => Math.atan2(dot(s.R, C), dot(s.R, M))),
    );
  const g1 = Math.hypot(P1.gx, P1.gy),
    g2 = Math.hypot(P2.gx, P2.gy);
  const ratio = g1 > 1e-4 && g2 > 1e-4 ? clamp(g1 / g2, 0.2, 6) : 1 / Math.max(knots[KN - 1] - knots[0], 0.2);
  let glint = G.L0,
    staged = false;
  if (O.stageGlint !== false && ref.length) {
    const inner = (s) => Math.abs(s.x) < 1.3 && Math.abs(s.y) < 0.85 && dot(s.n, G.L0) > 0.2;
    const near = ref.filter(inner).reduce((m, s) => Math.max(m, dot(s.R, G.L0)), -1);
    if (near < Math.cos((O.glintKeep ?? 4) * D2R) || O.stageGlint === 'always') {
      let pick = null,
        pc = 1e9;
      for (const s of ref) {
        if (!inner(s)) continue;
        const r = run(ang(s.R, A));
        const cost =
          0.6 * Math.acos(clamp(dot(s.R, G.L0), -1, 1)) +
          4 * Math.abs(r - (edge - (O.glintAt ?? 0.14))) +
          1.5 * s.near +
          0.3 * Math.abs(s.x);
        if (cost < pc) {
          pc = cost;
          pick = s;
        }
      }
      if (pick) {
        glint = pick.R;
        staged = true;
      }
    }
  }
  const mid = quant(across, 0.5);
  const clear = [];
  for (const g of groups) {
    let w = 0,
      cs = 0,
      cb = 0;
    const pts = [];
    for (const j of g.idx) {
      const s = S[j];
      if (s.near <= 0) continue;
      const r = run(v[j]);
      if (r < edge) continue;
      let b = Math.atan2(dot(s.R, C), dot(s.R, M)) - mid;
      b -= 2 * Math.PI * Math.round(b / (2 * Math.PI));
      pts.push([r, b, s.near]);
      w += s.near;
      cs += r * s.near;
      cb += b * s.near;
    }
    if (w < 2) continue;
    cs /= w;
    cb /= w;
    let vs = 0,
      vb = 0;
    for (const [r, b, k] of pts) {
      vs += k * (r - cs) ** 2;
      vb += k * (b - cb) ** 2;
    }
    clear.push([cs, cb, Math.max(0.08, Math.sqrt(vs / w) * 1.6), Math.max(0.1, Math.sqrt(vb / w) * 1.6)]);
  }
  return {
    M,
    A,
    C,
    knots,
    span: knots[KN - 1] - knots[0],
    width,
    mid,
    clear,
    open,
    dist,
    turn: best.th / D2R,
    r2: best.r2,
    n: S.length,
    share: per[0].length / (72 * 40),
    edge,
    worst: best.sp.worst,
    glint,
    staged,
    aspect,
    ratio,
    screen: g1,
  };
}
export const MIRROR_N = 22;

const BODY = EARTH.replace(
  'fn surface(',
  'var<private> mirCover: f32 = 0.5;\nvar<private> mirLead: f32 = 1.0;\nvar<private> mirCloud: vec3f = vec3f(0);\nfn surface(',
)
  .replace(
    'fc = clamp(wb * u.cl6.w + u.cl.x, 0.0, 1.0);',
    'fc = clamp(mix(wb * u.cl6.w + u.cl.x, mirCover, mirLead), 0.0, 1.0);',
  )
  .replace(
    'var col = mix(sea, cloud, cl.x);',
    'mirCloud = vec3f(max(cl.x, sc4.w), lum(cloud) / max(lum(st * Ec + amb), 1e-3), cast_);\n  var col = mix(sea, cloud, cl.x);',
  );

export const MIRROR =
  BODY +
  CUBE +
  /* wgsl */ `
struct MU { v: array<vec4f, ${MIRROR_N}> }
@group(0) @binding(8) var<uniform> m: MU;
@group(0) @binding(9) var oC: texture_storage_2d_array<rgba16float, write>;
fn knot(i: i32) -> f32 { return m.v[3 + i / 4][i % 4]; }
fn run(a: f32) -> f32 {
  let k0 = knot(0); let k7 = knot(7); let st = 1.0 / 7.0; let w = max(k7 - k0, 1e-3);
  if (a <= k0) { return (a - k0) / w; }
  if (a >= k7) { return 1.0 + (a - k7) / w; }
  var s = 0.0;
  for (var i = 0; i < 7; i++) { let p = knot(i); let q = knot(i + 1); if (a >= p && a < q) { s = (f32(i) + (a - p) / (q - p)) * st; } }
  return s;
}
fn toMirror(d: vec3f) -> vec3f {
  if (m.v[15].y > 0.5) {
    let a = atan2(dot(d, m.v[1].xyz), dot(d, m.v[0].xyz) + 1e-6);
    return vec3f(run(a), asin(clamp(dot(d, m.v[2].xyz), -1.0, 1.0)) - m.v[2].w, a);
  }
  let a = asin(clamp(dot(d, m.v[1].xyz), -1.0, 1.0));
  var b = atan2(dot(d, m.v[2].xyz), dot(d, m.v[0].xyz)) - m.v[2].w;
  b = b - 6.2831853 * round(b / 6.2831853);
  return vec3f(run(a), b, a);
}
//                                                                                                           
//                                                              
fn earthDir(s: f32, b: f32) -> vec3f {
  let t = clamp((s - m.v[6].x) / max(1.0 - m.v[6].x, 0.1), -0.6, 2.5);
  let k = m.v[6].y;
  //                                       
  let f = select((1.0 - exp(-k * t)) / (1.0 - exp(-k)), t * k / (1.0 - exp(-k)), t < 0.0);
  let deep = m.v[5].z * max(1.0 - m.v[6].x, 0.1);
  let fwd = m.v[5].w + deep * (1.0 - f);
  let side = b * m.v[5].y;
  let az = m.v[5].x;
  let F = vec2f(cos(az), sin(az)); let Rt = vec2f(-F.y, F.x);
  let g = F * fwd + Rt * side;
  let R = u.by.w; let D = R + u.bx.w;
  let l = max(length(g), 1e-3); let a = min(l, m.v[8].x) / R;
  let gd = g / l * sin(a);
  let p = vec3f(gd.x, cos(a), gd.y) * R;
  return normalize(p - vec3f(0, D, 0));
}
//                                                                         
fn bandField(q: vec2f) -> f32 {
  let o = vec2f(m.v[13].w, m.v[13].w * 1.7);
  let L = m.v[13].z;
  var f = 0.0; var wsum = 0.0;
  for (var i = -5; i <= 5; i++) {
    let x = f32(i) / 5.0; let w = exp(-x * x * 2.5);
    let p = q + vec2f(x * L, 0.0) + o;
    let a = textureSampleLevel(nT, rep, p, 5.0).r;
    let b = textureSampleLevel(nT, rep, p * vec2f(1.3, 2.3) + 0.37, 6.0).r;
    let d = textureSampleLevel(nT, rep, p * vec2f(2.1, 4.7) + 0.83, 6.5).r;
    f += w * ((a - 0.5) * 0.8 + (b - 0.5) * 0.8 + (d - 0.5) * 0.45); wsum += w;
  }
  //                                                            
  let z = (f / wsum - m.v[14].w) * m.v[14].y;
  return 0.5 + 0.5 * z / sqrt(1.0 + z * z);
}
@compute @workgroup_size(8, 8) fn mirror(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(oC).x; if (g.x >= n || g.y >= n) { return; }
  let uv = (vec2f(g.xy) + 0.5) / f32(n); let e1 = 1.0 / f32(n);
  let d = cubeDir(g.z, uv);
  let c0 = toMirror(d); let c1 = toMirror(cubeDir(g.z, uv + vec2f(e1, 0))); let c2 = toMirror(cubeDir(g.z, uv + vec2f(0, e1)));
  let s = c0.x; let b = c0.y;
  let edge = m.v[6].x;
  let below = s - edge;
  //                                               
  var col = vec3f(0);
  if (m.v[15].x > 0.5) { col += textureSampleLevel(aS, lin, uv, 0.0).rgb + textureSampleLevel(aT, lin, uv, 0.0).rgb; }
  if (m.v[14].x > 0.5) {
    //                                                                                   
    let r = vec2f(s, b) - m.v[13].xy;
    let q = vec2f(r.y * m.v[10].x, r.x * m.v[10].y);
    let sw = textureSampleLevel(nT, rep, q * vec2f(1.5, 0.35) + m.v[13].w + 0.21, 6.0).r;
    textureStore(oC, g.xy, g.z, vec4f(bandField(q) + col.r, saturate(0.5 + (sw - 0.5) * 4.0), 0.0, 1.0));
    return;
  }
  //                                                                                                 
  {
    let big = textureSampleLevel(nT, rep, vec2f(b * m.v[5].y, s * m.v[5].z) / 9000.0 + m.v[5].x, 4.0);
    let t = saturate(below / max(1.0 - edge, 0.1));
    var clr = 0.0;
    for (var i = 16; i < 21; i++) { let c = m.v[i]; if (c.z > 0.0) { let q = (vec2f(s, b) - c.xy) / c.zw; clr = max(clr, exp(-dot(q, q))); } }
    mirCover = clamp(mix(m.v[6].z, m.v[6].w, t) + (big.r - 0.48) * m.v[8].w - clr * m.v[12].z, 0.0, 1.0); mirLead = m.v[9].x;
    let D = earthDir(s, b);
    var dx = earthDir(c1.x, c1.y) - D; var dy = earthDir(c2.x, c2.y) - D;
    let mx = 0.03; dx *= min(1.0, mx / max(length(dx), 1e-6)); dy *= min(1.0, mx / max(length(dy), 1e-6));
    mirCloud = vec3f(0);
    _ = surface(D, dx, dy, false);
    let cl = smoothstep(m.v[12].x, m.v[12].y, mirCloud.x) * (1.0 - 0.4 * clr * saturate(m.v[12].z * 2.0));
    let tone = clamp(mirCloud.y / 0.75, 0.0, 1.6);
    let cloud = m.v[11].rgb * pow(max(tone, 0.05), m.v[11].w) * m.v[9].z;
    let sea = m.v[7].rgb * (1.0 - m.v[7].w * mirCloud.z);
    col += mix(sea * (1.0 + m.v[12].w * (1.0 - t)), cloud, cl) * (1.0 - m.v[8].y * smoothstep(0.1, 0.1 + m.v[8].z, t));
  }
  let y = lum(col);
  col = max(y + (col - y) * m.v[9].y, vec3f(0));
  col *= m.v[0].w;
  let kn = m.v[9].w; let y2 = lum(col);
  if (kn > 0.0 && y2 > kn) { let x = y2 - kn; col *= (kn + x / (1.0 + x / kn)) / y2; }
  textureStore(oC, g.xy, g.z, vec4f(min(col, vec3f(40.0)), 1.0));
}`;
/*                                                            */
export const mirrorRead = (P) => /* wgsl */ `
fn mrP(i: i32) -> vec4f { return ${P}; }
fn mrKnot(i: i32) -> f32 { return mrP(3 + i / 4)[i % 4]; }
fn mrRun(d: vec3f) -> f32 {
  var a = asin(clamp(dot(d, mrP(1).xyz), -1.0, 1.0));
  if (mrP(8).z < -0.5) { a = atan2(dot(d, mrP(1).xyz), dot(d, mrP(0).xyz) + 1e-6); }
  let k0 = mrKnot(0); let k7 = mrKnot(7); let w = max(k7 - k0, 1e-3);
  if (a <= k0) { return (a - k0) / w; }
  if (a >= k7) { return 1.0 + (a - k7) / w; }
  var s = 0.0;
  for (var i = 0; i < 7; i++) { let p = mrKnot(i); let q = mrKnot(i + 1); if (a >= p && a < q) { s = (f32(i) + (a - p) / (q - p)) / 7.0; } }
  return s;
}
//                                                              
fn mrRate() -> f32 { let A = mrP(1).xyz; let M = mrP(0).xyz; return abs(mrRun(normalize(M + A * 0.05)) - mrRun(normalize(M - A * 0.05))) * 10.0 + 0.05; }
//                                                                                                           
//                                                                           
fn mrMix(ground: vec3f, below: f32, px: f32, dark: vec3f) -> vec3f { return mrMixD(ground, below, px, dark, 0.0); }
//                                                                     
fn mrMixD(ground: vec3f, below: f32, px: f32, dark: vec3f, dull: f32) -> vec3f {
  let D = mrP(5); let Air = mrP(6); let H = mrP(7); let Gl = mrP(8);
  let K = mrP(9);
  if (K.x > 0.0) {
    // Calm sweep for close shots. x runs from the highlight toward the foreground. The body of the steel is a
    //                                                                                                      
    //                    
    let lv = mrP(1).w; let K2 = mrP(10);
    let st = ground.r * 2.0 - 1.0;
    let x = -below + (ground.g * 2.0 - 1.0) * K.w;
    let away = 1.0 - exp(-max(x, 0.0) / max(H.x, 0.02));
    let back = 1.0 - exp(-max(-x, 0.0) / max(H.x, 0.02));
    let cool = mix(vec3f(1.0), Air.rgb, saturate(Gl.w * (0.4 + 0.6 * away) * (1.0 - 0.4 * st)));
    let lvl = mix(H.z, H.z * (1.0 - Gl.x), max(away, back * H.y));
    let b0 = max(Air.w, px); let sp = 1.0 + 1.5 * dull; let bw = b0 * sp;
    let qd = (x - b0 * 1.8) / (b0 * 1.1);
    // dulled steel gathers light from all round, so its body evens out and its highlights spread and dim
    let body = mix(max(cool * (lvl * lv), dark) * (1.0 - K2.y * exp(-qd * qd)), cool * (H.z * lv * 0.8), dull * 0.4);
    //                                                                       
    let q = x / (bw * mix(K.x, 1.0, smoothstep(-0.02, 0.02, x))); let qc = x / (max(Air.w * 0.45, px) * sp);
    let x2 = x - K.z; let q2 = x2 / (max(Air.w * K2.z, px) * sp * mix(K.x, 1.0, smoothstep(-0.02, 0.02, x2)));
    let band = ((exp(-q * q) + K2.x * exp(-qc * qc)) * D.w + exp(-q2 * q2) * K.y * lv) / sp;
    let c = body * (1.0 + H.w * st) + vec3f(1.0, 0.99, 0.98) * band * (1.0 + H.w * 0.6 * st);
    return max(c, vec3f(0));
  }
  let w = max(H.x, px);
  let inside = smoothstep(-w, w, below);
  let bl = max(below, 0.0);
  let y = dot(ground, vec3f(0.2126, 0.7152, 0.0722));
  // hold the ground's own variation down, so single clouds do not read
  let mean = H.z * mrP(1).w;
  let held = mix(mean, y, H.w);
  //                                                                 
  let blue = saturate((ground.b - ground.r) / max(ground.b, 1e-4) * 1.3);
  var e = mix(vec3f(1.0), vec3f(0.45, 1.0, 2.4), blue * Gl.w) * held;
  e *= 1.0 - Gl.x * smoothstep(0.15, 0.6, bl);
  e = mix(e, Air.rgb, H.y * exp(-bl / 0.3));
  let q = (below - Gl.y) / max(Air.w, px);
  let band = exp(-q * q) * D.w;
  let dim = dark * (0.75 + 0.5 * exp(min(below, 0.0) / 0.35));
  return mix(dim, e, inside) + vec3f(1.0, 0.99, 0.98) * band;
}
`;
export const TOEQ =
  /* wgsl */ `
@group(0) @binding(0) var src: texture_cube<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<storage, read_write> dst: array<vec4f>;
@group(0) @binding(3) var<uniform> q: array<vec4f, 12>;
` +
  mirrorRead('q[i + 1]') +
  /* wgsl */ `
@compute @workgroup_size(8, 8) fn toeq(@builtin(global_invocation_id) g: vec3u) {
  let w = u32(q[0].x); let h = u32(q[0].y); if (g.x >= w || g.y >= h) { return; }
  let uv = (vec2f(g.xy) + 0.5) / q[0].xy; let a = (uv.x * 2.0 - 1.0) * 3.14159265; let b = uv.y * 3.14159265;
  let d = vec3f(cos(a) * sin(b), cos(b), sin(a) * sin(b));
  var c = textureSampleLevel(src, smp, d, q[0].z).rgb;
  if (q[0].w < 0.0) { c = mrMix(textureSampleLevel(src, smp, d, max(q[0].z, 4.0)).rgb, mrRun(d) - q[1].w, max(mrRate() * 6.2832 / q[0].x, 0.001), q[6].rgb); } else { c *= q[0].w; }
  dst[g.y * w + g.x] = vec4f(c, 1.0);
}`;
/*                                                   */
export function mirrorUniforms(F, O, level, seed = 1, G, full = 0.4, K = { altitude: 400 }, NZ = null) {
  if (O.beyond && !F.round) O = O.beyond;
  const U = new Float32Array(MIRROR_N * 4),
    put = (i, ...v) => U.set(v.flat(), i * 4);
  const span = clamp(F.span, 0.15, 2.5);
  const far = clamp((F.dist - 8) / 4);
  const Q = { ...O };
  for (const k in O.far || {}) {
    const a = O[k],
      b = O.far[k];
    Q[k] = Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * far) : a + (b - a) * far;
  }
  const edge = F.edge ?? Q.edge;
  const r1 = (seed * 0.618034) % 1;
  const L = G.toE(G.L),
    sunAz = Math.atan2(L[2], L[0]);
  const az = sunAz + (r1 < 0.5 ? 1 : -1) * (Q.az ?? 2.0) + (r1 - 0.5) * 0.6;
  const reach = Math.sqrt(2 * G.R * K.altitude) * 0.8;
  const deep = Math.min(Q.km * (F.open || 1), (reach * 0.9) / Math.max(1 - edge, 0.2));
  const side = deep * (F.ratio ?? 1 / span) * (Q.stretch ?? 1);
  put(0, F.M, level * (1 + ((O.farGain ?? 1) - 1) * far));
  put(1, F.A, span);
  put(2, F.C, F.mid);
  U.set(F.knots, 12);
  put(5, az, side, deep, Q.near ?? 150);
  put(6, edge, Math.max(Q.persp, 0.05), Q.cover[0], Q.cover[1]);
  put(7, Q.sea, Q.seaShadow);
  put(8, reach, Q.fall, Q.fallW, Q.breakup);
  put(9, Q.lead, Q.sat, Q.gain, (Q.knee || 0) * full);
  put(11, Q.cloud, Q.contrast);
  put(12, Q.lo, Q.hi, Q.clear ?? 0, Q.seaLift ?? 0);
  const calm = !!(O.calm && F.round);
  if (calm) {
    const k = Q.bandScale,
      ka = (k / Q.bands) * (F.ratio ?? 1);
    put(10, ka, k, 0, 0);
    let off = r1 * 3.1 + (Q.shift || 0),
      mu = 0,
      gain = Q.bandContrast * 8;
    if (NZ && F.pts.length) {
      const N = NZ.N,
        at = (x, y) => {
          const fx = (x - Math.floor(x)) * N - 0.5,
            fy = (y - Math.floor(y)) * N - 0.5,
            ix = Math.floor(fx),
            iy = Math.floor(fy),
            u = fx - ix,
            v = fy - iy;
          const g = (i, j) => NZ.o[((((j % N) + N) % N) * N + (((i % N) + N) % N)) * 4];
          return (
            (g(ix, iy) * (1 - u) + g(ix + 1, iy) * u) * (1 - v) + (g(ix, iy + 1) * (1 - u) + g(ix + 1, iy + 1) * u) * v
          );
        };
      const field = (x, y) =>
        (at(x, y) - 0.5) * 0.8 +
        (at(x * 1.3 + 0.37, y * 2.3 + 0.37) - 0.5) * 0.8 +
        (at(x * 2.1 + 0.83, y * 4.7 + 0.83) - 0.5) * 0.45;
      const P = F.pts.map(([s, b]) => [b * ka, s * k]);
      let best = null;
      for (let i = 0; i < 16; i++) {
        const o = off + i * 0.173,
          v = P.map(([x, y]) => field(x + o, y + o * 1.7)),
          m = v.reduce((a, b) => a + b, 0) / v.length;
        const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1e-3;
        const merit = Math.min(sd, 0.12) * 10 - Math.abs(m) * 5;
        if (!best || merit > best.merit) best = { merit, o, m, sd };
      }
      off = best.o;
      mu = best.m;
      gain = Q.bandContrast / Math.max(best.sd, 0.03);
    }
    put(13, 0.5, 0, (Q.bandSmear * k) / Q.bands, off);
    put(14, 1, gain, 0, mu);
    put(15, 0, 1, 0, 0);
  }
  (F.clear || [])
    .slice(0, 5)
    .forEach((c, i) => put(16 + i, c[0], c[1], c[2] * (Q.clearSize ?? 1), c[3] * (Q.clearSize ?? 1)));
  const lv = U[3],
    k = (v) => v.map((x) => x * lv);
  const frame = [
    ...F.M,
    edge,
    ...F.A,
    lv,
    ...F.C,
    F.mid,
    ...F.knots,
    ...k(Q.dark),
    Q.band * lv,
    ...k(Q.air),
    Q.bandW,
    Q.soft,
    Q.veil,
    Q.mean,
    Q.detail,
    Q.drop ?? 0,
    Q.bandAt,
    F.round ? -1 : far,
    Q.tint,
    ...(calm
      ? [
          Math.max(Q.bandTail ?? 1, 0.1),
          Q.echo ?? 0,
          -F.echoAt,
          Q.sway ?? 0,
          Q.core ?? 0,
          Q.dip ?? 0,
          Q.echoW ?? 0.9,
          0,
        ]
      : [0, 0, 0, 0, 0, 0, 0, 0]),
  ];
  return { U, Q, frame, calm };
}

export const VISOR =
  BODY +
  CUBE +
  /* wgsl */ `
@group(0) @binding(8) var<uniform> w: array<vec4f, 4>;
@group(0) @binding(9) var oC: texture_storage_2d_array<rgba16float, write>;
fn vDir(d: vec3f) -> vec3f {
  let el = asin(clamp(d.y, -1.0, 1.0)) + w[0].x;   //                       
  let hz = normalize(d.xz + vec2f(1e-6, 0));
  let room = 1.5708 - w[0].x; let lim = 1.5708 - u.sun.w;
  var h: f32;
  if (el < 0.0) { let t = -el / room; h = -u.sun.w - lim * pow(t, w[0].y) * w[0].z; } else { h = -u.sun.w + el * 0.5; }
  h = clamp(h, -1.5707, 1.5);
  return vec3f(hz.x * cos(h), sin(h), hz.y * cos(h));
}
@compute @workgroup_size(8, 8) fn visorEnv(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(oC).x; if (g.x >= n || g.y >= n) { return; }
  let uv = (vec2f(g.xy) + 0.5) / f32(n); let e1 = 1.0 / f32(n);
  let d = cubeDir(g.z, uv); let D = vDir(d);
  let dx = vDir(cubeDir(g.z, uv + vec2f(e1, 0))) - D; let dy = vDir(cubeDir(g.z, uv + vec2f(0, e1))) - D;
  let el = asin(clamp(d.y, -1.0, 1.0)) + w[0].x;
  mirCover = w[0].w; mirLead = w[1].w;
  var e = min(earth(D, dx, dy, false), vec3f(3.0)) * w[2].w;
  let inside = 1.0 - smoothstep(-0.006, 0.006, el);
  let y = lum(e);
  let cl = smoothstep(w[3].x, w[3].y, y);
  let sea = w[1].rgb * (1.0 + 1.5 * exp(min(el, 0.0) / 0.25));
  let cloud = w[2].rgb * (0.55 + 0.6 * saturate(y / 0.8));
  var col = mix(sea + e * 0.3, cloud, cl) * inside;
  col = mix(col, w[1].rgb * 3.0 + vec3f(0.1), exp(min(el, 0.0) / 0.06) * 0.6 * inside);
  col += vec3f(0.25, 0.5, 1.0) * w[3].z * exp(-abs(el) / w[3].w);
  textureStore(oC, g.xy, g.z, vec4f(col, 1.0));
}`;
