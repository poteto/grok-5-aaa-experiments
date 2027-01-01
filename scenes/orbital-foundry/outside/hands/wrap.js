import * as __L1 from '../../lib/l1snap.js';

import { D2R, sub, mul, dot, cross, norm, clamp, apT } from './math.js';
import { FINGERS, fi, chain, cupOf, cupPoint, digitRadius, toObj, TIP } from './rig.js';
const SQ = (v) => v * v;
const turn = (a) => ((((a + 540) % 360) + 360) % 360) - 180;
/* 
                                                                                                                                         
                          
 */
export function wrapFingers(c, F, shape, opt = {}, only = null, coarse = false) {
  const press = opt.press ?? 0.004,
    soft = opt.soft ?? 0.004;
  const X = F.R[0],
    over = norm(cross(X, [0, 1, 0])),
    up = cross(over, X);
  const ext = (dir) => {
    const q = apT(F.R, dir);
    return Math.hypot(q[2] * shape.a, q[1] * shape.b);
  };
  const eF = ext(over),
    eD = ext(up);
  const hangW = opt.hang ?? 1,
    reachW = opt.reach ?? 1,
    curlW = opt.curl ?? 1,
    wrapGoal = opt.wrap ?? 250;
  const under = opt.under;
  let total = 0;
  const res = [];
  for (const i of only || [1, 2, 0, 3]) {
    const d = FINGERS[i],
      o = fi(i);
    const tilt = Math.atan2(X[2], X[0]) / D2R;
    c[o] = (opt.spread?.[i] ?? [-3.5, -1, 1.5, 5][i]) - clamp(tilt * (opt.lean ?? 0.25), -6, 8);
    c[o + 4] = opt.twist?.[i] ?? 0;
    c[o + 1] = c[o + 2] = c[o + 3] = 0;
    const ch = chain(i + 1, c),
      K = ch.K,
      root = ch.P[0],
      Z0 = ch.R[0][2],
      Y0 = ch.R[0][1];
    const L = [d.L[0] * K[0], d.L[1] * K[1], d.L[2] * K[2]];
    const r = [0, 1, 2].map((q) => digitRadius(i + 1, d.J[q] + d.L[q] * 0.5)[1] * (1 - (ch.slim || 0)));
    const tipC = L[2] - r[2] * TIP * K[2];
    const to3 = (u, v) => [
      root[0] + Z0[0] * u - Y0[0] * v,
      root[1] + Z0[1] * u - Y0[1] * v,
      root[2] + Z0[2] * u - Y0[2] * v,
    ];
    const rel = sub(root, F.o),
      r0 = apT(F.R, rel),
      du = apT(F.R, Z0),
      dv = mul(apT(F.R, Y0), -1);
    const gap = (u, v, rr) =>
      (shape.sdf(r0[0] + du[0] * u + dv[0] * v, r0[1] + du[1] * u + dv[1] * v, r0[2] + du[2] * u + dv[2] * v) -
        rr +
        press) *
      1000;
    const sagK = shape.bend ? shape.sag(r0[0]) : 0,
      so = sagK ? [0, 1, 2].map((q) => F.R[1][q] * shape.bend[0] * sagK + F.R[2][q] * shape.bend[1] * sagK) : [0, 0, 0];
    const f0 = dot(rel, over) - dot(so, over),
      fu = dot(Z0, over),
      fv = -dot(Y0, over),
      h0 = dot(rel, up) - dot(so, up),
      hu = dot(Z0, up),
      hv = -dot(Y0, up);
    const fw = (u, v) => f0 + fu * u + fv * v,
      ht = (u, v) => h0 + hu * u + hv * v;
    const angOf = (u, v) => Math.atan2(fw(u, v), ht(u, v)) / D2R;
    const seg = (u, v, ca, sa, len, rr, from, n, acc) => {
      let mn = 1e9,
        pen = 0;
      for (let m = 0; m < n; m++) {
        const s = from + (len - from) * (n === 1 ? 1 : m / (n - 1)),
          pu = u + ca * s,
          pv = v + sa * s,
          g = gap(pu, pv, rr);
        if (g < mn) mn = g;
        if (g < 0) pen += SQ(g) + (g < -soft * 1000 ? 30 * SQ(-g - soft * 1000) : 0);
        const a = fw(pu, pv) + rr,
          b = -ht(pu, pv) + rr;
        if (a > acc[0]) acc[0] = a;
        if (b > acc[1]) acc[1] = b;
      }
      return [mn, pen];
    };
    const pull = (g, w) => (g <= 0 ? 0 : w * (g < 6 ? g * g : 36 + 12 * (g - 6)));
    const nb = res[i - 1] || res[i + 1];
    const evalA = (a, b, e, A0) => {
      const acc = [A0.acc[0], A0.acc[1]];
      const t1 = (a + b) * D2R,
        c1 = Math.cos(t1),
        s1 = Math.sin(t1);
      const [m1, p1] = seg(A0.u, A0.v, c1, s1, L[1], r[1], L[1] * 0.25, 3, acc);
      const u2 = A0.u + c1 * L[1],
        v2 = A0.v + s1 * L[1];
      const t2 = t1 + e * D2R,
        c2 = Math.cos(t2),
        s2 = Math.sin(t2);
      const [m2, p2] = seg(u2, v2, c2, s2, tipC, r[2], tipC * 0.3, 3, acc);
      let cost = A0.cost + 3 * (p1 + p2) + pull(m1, 2) + pull(m2, 3);
      cost +=
        reachW * 0.6 * SQ(Math.max(0, (acc[0] - eF - 0.022) * 1000)) +
        hangW * 0.8 * SQ(Math.max(0, (acc[1] - eD - 0.021) * 1000));
      const tu = u2 + c2 * L[2],
        tv = v2 + s2 * L[2];
      let ang = A0.ang + turn(angOf(u2, v2) - A0.ang);
      ang += turn(angOf(tu, tv) - ang);
      cost += 0.15 * curlW * SQ(Math.max(0, wrapGoal - ang)) + 1.5 * SQ(Math.max(0, ang - wrapGoal - 12));
      cost += 0.8 * SQ(Math.max(0, a + b + e - (opt.most ?? 235) + 28));
      cost +=
        curlW *
        (0.5 * SQ(Math.max(0, (opt.pip ?? 80) - 8 - b)) +
          0.3 * SQ(Math.max(0, (opt.dip ?? 55) - 5 - e)) +
          0.4 * SQ(Math.max(0, (opt.mcp ?? 50) - 6 - a)));
      cost += 0.04 * SQ(e - 0.72 * b);
      if (under) {
        const p = to3(u2 + c2 * tipC, v2 + s2 * tipC);
        if (p[2] < 0.1) {
          const g = (under(p[0], p[2]) - (p[1] + r[2] * (opt.tipRoom ?? 0.4))) * 1000;
          if (g < 0) cost += 1.5 * SQ(g);
        }
      }
      if (nb) cost += 0.08 * (SQ(a - nb[0]) + SQ(b - nb[1]) + SQ(e - nb[2]));
      return cost;
    };
    const first = (a) => {
      const t = a * D2R,
        ca = Math.cos(t),
        sa = Math.sin(t),
        acc = [-1, -1];
      const [m0, p0] = seg(0, 0, ca, sa, L[0], r[0], Math.min(0.014, L[0] * 0.4), 4, acc);
      const u = ca * L[0],
        v = sa * L[0];
      let cost = 1.5 * p0 + pull(m0, 1.5);
      const q1 = fw(u, v);
      if (q1 < 0.004) cost += 3000 + 10 * SQ((0.004 - q1) * 1000);
      return { u, v, acc, cost, ang: angOf(u, v) };
    };
    const [aLo, aHi] = opt.mcpRange || [20, 95],
      [bLo, bHi] = opt.pipRange || [40, 110],
      [eLo, eHi] = opt.dipRange || [20, 85];
    let best = null;
    const tryA = (a, bs, es) => {
      const A0 = first(a);
      for (const b of bs)
        for (const e of es) {
          const k = evalA(a, b, e, A0);
          if (!best || k < best.k) best = { k, a, b, e };
        }
    };
    const rng = (lo, hi, st) => {
      const o = [];
      for (let x = lo; x <= hi + 1e-6; x += st) o.push(x);
      return o;
    };
    const bs = rng(bLo, bHi, coarse ? 17 : 12),
      es = rng(eLo, eHi, coarse ? 22 : 16);
    for (const a of rng(aLo, aHi, coarse ? 10 : 6)) tryA(a, bs, es);
    if (!coarse)
      for (const st of [5, 2.5, 1.2]) {
        const B = best;
        for (const da of [-st, 0, st])
          tryA(
            clamp(B.a + da, aLo, aHi),
            [-1.5, 0, 1.5].map((k) => clamp(B.b + k * st, bLo, bHi)),
            [-2, 0, 2].map((k) => clamp(B.e + k * st, eLo, eHi)),
          );
      }
    res[i] = [best.a, best.b, best.e];
    c[o + 1] = best.a;
    c[o + 2] = best.b;
    c[o + 3] = best.e;
    total += best.k;
  }
  return total;
}
/*                                                                     */
export function seatDown(F, shape, under, press = 0.003, cup = 0) {
  const pts = [],
    C = [0, 1, 2, 3].map((i) => cupOf(i, cup));
  for (let x = -0.042; x <= 0.0421; x += 0.012)
    for (let z = 0.034; z <= 0.104; z += 0.007) {
      let p = [x, under(x, z), z];
      if (cup) {
        const i = clamp(Math.round((FINGERS[0].base[0] - x) / 0.0303), 0, 3);
        p = cupPoint(C[i], p);
      }
      pts.push(p);
    }
  const gap = (dy) => {
    const G = { o: [F.o[0], F.o[1] + dy, F.o[2]], R: F.R };
    let g = 1;
    for (const p of pts) {
      const q = toObj(G, p);
      g = Math.min(g, shape.sdf(q[0], q[1], q[2]));
    }
    return g;
  };
  let lo = -0.12,
    hi = 0.06;
  for (let i = 0; i < 18; i++) {
    const m = (lo + hi) / 2;
    if (gap(m) > -press) lo = m;
    else hi = m;
  }
  return { o: [F.o[0], F.o[1] + lo, F.o[2]], R: F.R };
}
/* 
                                                                                                                
                                      
 */
var placeWrap__w;
export function placeWrap(...a) {
  return (placeWrap__w ||= __L1.cached('placeWrap', placeWrap__0, (c, F0, mk, shape, u, opt, o) =>
    __L1.sig([c, F0, shape.kind, shape.a, shape.b, opt, o]),
  ))(...a);
}
function placeWrap__0(
  c,
  F0,
  make,
  shape,
  under,
  opt,
  { zs, tilts = [0], tilt = 0, reach = 0.025, press = 0.004, cup = 0, clear = 0, across = false, free = 0.8 },
) {
  let best = null;
  const cc = Float64Array.from(c);
  for (const dt of tilts)
    for (const z of zs) {
      const F = seatDown(make(z, tilt + dt), shape, under, press, cup),
        dm = sub(F.o, F0.o),
        m = across ? Math.hypot(dm[1], dm[2]) : Math.hypot(...dm);
      if (m > reach) continue;
      const room = clear ? Math.max(0, (clear - (F.o[2] + F.R[0][2] * 0.045)) * 1000) : 0;
      const k =
        wrapFingers(cc, F, shape, { under, ...opt }, [1, 0, 3], true) +
        free * SQ(m * 1000) +
        3 * SQ(dt) +
        25 * SQ(room);
      if (!best || k < best.k) best = { k, F, z, dt };
    }
  return best;
}
