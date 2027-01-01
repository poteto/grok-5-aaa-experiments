//
import { D2R, add, sub, mul, madd, dot, cross, len, norm, clamp, ap, apT } from './math.js';
import { FINGERS, THUMB, fi, chain, digitRadius, palmUnder, TIP } from './rig.js';

const SQ = (v) => v * v;
const turn = (a) => ((((a + 540) % 360) + 360) % 360) - 180;

/* 
                                                                                                       
                                                                                             
                                                                                                   
 */
export function powerWrap(c, F, dist, o = {}, only = [1, 2, 0, 3], coarse = false) {
  const press = o.press ?? 0.006,
    goal = o.goal ?? 250,
    A = F.R[0];
  const over = norm(cross(A, [0, 1, 0])),
    up = cross(over, A);
  const tilt = Math.atan2(A[2], A[0]) / D2R;
  const res = [];
  let total = 0;
  //
  const seen = o.cam ? norm(madd(over, o.cam, -dot(over, o.cam))) : over;
  for (const i of only) {
    const d = FINGERS[i],
      q = fi(i);
    c[q] = (o.spread?.[i] ?? [-7, -2, 3, 9][i]) - clamp(tilt * 0.3, -6, 8);
    c[q + 4] = 0;
    c[q + 1] = c[q + 2] = c[q + 3] = 0;
    const ch = chain(i + 1, c),
      K = ch.K,
      root = ch.P[0],
      Z0 = ch.R[0][2],
      Y0 = ch.R[0][1];
    const L = [d.L[0] * K[0], d.L[1] * K[1], d.L[2] * K[2]];
    const r = [0, 1, 2].map((s) => digitRadius(i + 1, d.J[s] + d.L[s] * 0.5)[1] * (1 - (ch.slim || 0)));
    const tipC = L[2] - r[2] * TIP * K[2];
    const to3 = (u, v) => [
      root[0] + Z0[0] * u - Y0[0] * v,
      root[1] + Z0[1] * u - Y0[1] * v,
      root[2] + Z0[2] * u - Y0[2] * v,
    ];
    //
    const g = 0.003,
      u0 = -0.03,
      v0 = -0.03,
      nu = 56,
      nv = 56,
      T = new Float32Array(nu * nv);
    for (let b = 0; b < nv; b++) for (let a = 0; a < nu; a++) T[b * nu + a] = dist(to3(u0 + a * g, v0 + b * g));
    const at = (u, v) => {
      const fu = clamp((u - u0) / g, 0, nu - 1.001),
        fv = clamp((v - v0) / g, 0, nv - 1.001),
        a = fu | 0,
        b = fv | 0,
        x = fu - a,
        y = fv - b,
        k = b * nu + a;
      return (T[k] * (1 - x) + T[k + 1] * x) * (1 - y) + (T[k + nu] * (1 - x) + T[k + nu + 1] * x) * y;
    };
    const rel = sub(root, F.o),
      f0 = dot(rel, over),
      fu = dot(Z0, over),
      fv = -dot(Y0, over),
      h0 = dot(rel, up),
      hu = dot(Z0, up),
      hv = -dot(Y0, up);
    const s0 = dot(rel, seen),
      su = dot(Z0, seen),
      sv = -dot(Y0, seen);
    const angOf = (u, v) => Math.atan2(f0 + fu * u + fv * v, h0 + hu * u + hv * v) / D2R;
    const nb = res[i - 1] || res[i + 1];
    const seg = (u, v, ca, sa, l, rr, from, n, out) => {
      let mn = 1e9,
        pen = 0;
      for (let m = 0; m < n; m++) {
        const s = from + ((l - from) * m) / (n - 1),
          pu = u + ca * s,
          pv = v + sa * s,
          e = (at(pu, pv) - rr + press) * 1000;
        if (e < mn) mn = e;
        if (e < 0) pen += e * e + (e < -3 ? 20 * SQ(-e - 3) : 0);
        const w = s0 + su * pu + sv * pv + rr;
        if (w > out.w) out.w = w;
      }
      out.mn = mn;
      out.pen = pen;
      return out;
    };
    const pull = (e, w) => (e <= 0 ? 0 : w * (e < 6 ? e * e : 36 + 12 * (e - 6)));
    const S0 = {},
      S1 = {},
      S2 = {};
    const first = (a) => {
      const t = a * D2R,
        ca = Math.cos(t),
        sa = Math.sin(t);
      S0.w = -1;
      seg(0, 0, ca, sa, L[0], r[0], 0.016, 4, S0);
      const u = ca * L[0],
        v = sa * L[0],
        q1 = f0 + fu * u + fv * v;
      return {
        u,
        v,
        w: S0.w,
        ang: angOf(u, v),
        cost: 1.5 * S0.pen + pull(S0.mn, 1) + (q1 < 0.004 ? 3000 + 10 * SQ((0.004 - q1) * 1000) : 0),
      };
    };
    const cost = (a, b, e, A0) => {
      const t1 = (a + b) * D2R,
        c1 = Math.cos(t1),
        s1 = Math.sin(t1);
      S1.w = A0.w;
      seg(A0.u, A0.v, c1, s1, L[1], r[1], L[1] * 0.3, 3, S1);
      const u2 = A0.u + c1 * L[1],
        v2 = A0.v + s1 * L[1],
        t2 = t1 + e * D2R,
        c2 = Math.cos(t2),
        s2 = Math.sin(t2);
      S2.w = S1.w;
      seg(u2, v2, c2, s2, tipC, r[2], tipC * 0.3, 3, S2);
      let k = A0.cost + 3 * (S1.pen + S2.pen) + pull(S1.mn, 2) + pull(S2.mn, 4);
      let ang = A0.ang + turn(angOf(u2, v2) - A0.ang);
      ang += turn(angOf(u2 + c2 * L[2], v2 + s2 * L[2]) - ang);
      k += (o.curl ?? 0.6) * SQ(Math.max(0, goal - ang));
      k += (o.reach ?? 4) * SQ(Math.max(0, (S2.w - (o.room ?? 0.036)) * 1000));
      k +=
        (o.tie ?? 0.05) * SQ(e - 0.75 * b) +
        3 * SQ(Math.max(0, e - b * 0.95)) +
        (o.pipW ?? 0.5) * SQ(Math.max(0, (o.pip ?? 80) - b));
      if (nb) k += 0.1 * (SQ(a - nb[0]) + SQ(b - nb[1]) + SQ(e - nb[2]));
      return k;
    };
    let best = { k: 1e18, a: 60, b: 80, e: 55 };
    const st = coarse ? 10 : 6;
    for (let a = 15; a <= 100; a += st) {
      const A0 = first(a);
      for (let b = 40; b <= 115; b += st * 1.6)
        for (let e = 25; e <= 90; e += st * 2) {
          const k = cost(a, b, e, A0);
          if (k < best.k) best = { k, a, b, e };
        }
    }
    if (!coarse)
      for (const s of [4, 2, 1]) {
        const B = best;
        for (const da of [-s, 0, s]) {
          const a = clamp(B.a + da, 10, 100),
            A0 = first(a);
          for (const db of [-s, 0, s])
            for (const de of [-s * 1.5, 0, s * 1.5]) {
              const b = clamp(B.b + db * 1.3, 30, 115),
                e = clamp(B.e + de, 20, 90),
                k = cost(a, b, e, A0);
              if (k < best.k) best = { k, a, b, e };
            }
        }
      }
    res[i] = [best.a, best.b, best.e];
    c[q + 1] = best.a;
    c[q + 2] = best.b;
    c[q + 3] = best.e;
    total += best.k;
  }
  return total;
}

/*                                                                           */
export function thumbWrap(c, F, dist, o = {}) {
  const A = F.R[0],
    over = norm(cross(A, [0, 1, 0])),
    up = cross(over, A);
  const press = o.press ?? 0.004,
    goal = (o.ang ?? 235) * D2R,
    along = o.along ?? 0.04,
    rad = o.rad ?? 0.03;
  const target = add(F.o, add(mul(A, along), add(mul(up, Math.cos(goal) * rad), mul(over, Math.sin(goal) * rad))));
  const others = [];
  for (const k of [1, 2]) {
    const ch = chain(k, c);
    for (let s = 0; s < 3; s++)
      for (const u of [0.3, 0.7, 1]) others.push(add(ch.P[s], mul(sub(ch.P[s + 1], ch.P[s]), u)));
  }
  const cc = Float64Array.from(c);
  const lo = o.lo || [0, 30, 30, 5, 15, -35],
    hi = o.hi || [55, 72, 85, 70, 80, 35];
  const cost = (x) => {
    cc.set(x, 0);
    const ch = chain(0, cc);
    let e = 0;
    for (let s = 0; s < 3; s++) {
      let mn = 1e9;
      for (const u of s ? [0.25, 0.6, 0.9] : [0.6, 1]) {
        const p = madd(ch.P[s], ch.R[s][2], THUMB.L[s] * (s === 2 ? u * 0.7 : u)),
          r = digitRadius(0, THUMB.J[s] + THUMB.L[s] * u)[1];
        const g = (dist(p) - r + press) * 1000;
        if (g < mn) mn = g;
        if (g < 0) e += (s ? 4 : 1.5) * g * g + (g < -4 ? 15 * SQ(-g - 4) : 0);
        if (s) {
          let h = 0;
          for (const f of others) h = Math.min(h, (len(sub(p, f)) - 0.026) * 1000);
          e += 2 * h * h;
          const q = sub(F.o, p),
            to = norm(madd(q, A, -dot(q, A)));
          e += 2 * SQ(1 + dot(ch.R[s][1], to));
        }
      }
      if (s && mn > 0) e += 3 * (mn < 10 ? mn * mn : 100 + 20 * (mn - 10));
    }
    const tip = madd(ch.P[2], ch.R[2][2], THUMB.L[2] * 0.6);
    e += (o.w ?? 0.4) * SQ(len(sub(tip, target)) * 1000);
    return e;
  };
  let best = null;
  for (const sw of [15, 30, 45])
    for (const li of [45, 60])
      for (const ro of [45, 70])
        for (const tw of [-15, 15]) {
          let x = [sw, li, ro, 35, 45, tw],
            k = cost(x);
          for (let s = 10; s > 1; s *= 0.5)
            for (let it = 0; it < 8; it++) {
              let mv = false;
              for (let j = 0; j < 6; j++)
                for (const sg of [1, -1]) {
                  const y = x.slice();
                  y[j] = clamp(y[j] + sg * s, lo[j], hi[j]);
                  if (y[j] === x[j]) continue;
                  const v = cost(y);
                  if (v < k) {
                    k = v;
                    x = y;
                    mv = true;
                    break;
                  }
                }
              if (!mv) break;
            }
          if (!best || k < best.k) best = { k, x };
        }
  c.set(best.x, 0);
  return best.k;
}
