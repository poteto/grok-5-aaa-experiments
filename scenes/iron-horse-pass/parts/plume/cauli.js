//
//
//

import { joinAt } from './vapor-wisp.js';
import { fsCluster } from './fume-shape.js';
export const CAU = {
  kK: 1.0, //
  kShade: 1.0, //
  kGain: 0.95, //
  kMax: 0.9, //
  kBias: 0.32, //
  kKey: 0.5, //
  kUp: 0.8, //
  kSun: 0.6, //
  kPar: 0.8, //
  kRoot: 1.3, //
  kCav: 0.32, //
  kRim: 0.6, //
  kBump: 1.0, //
  kBumpS: 0.7, //
  kWob: 0.3, //
  kFill: 1.0, //
  kOut: 1.0, //
  kDens: 5.0, //
  kSoft: 0.3, //
  kA0: 2.4,
  kA1: 4.2, //
  kOld: 0.3, //
  kCon: 1.0, //
  kPiv: 1.2, //
  kKnee: 2.0, //
  kExp: 1.0, //
  kFar: 0.0, //
  kMid: 1.0, //
  kMidT: 1.35, //
  kMidS: 1.0, //
  kGainF: 1.9, //
  kExpF: 0.75, //
  kExpM: 1.1, //
  kBiasF: -0.05, //
  kFrontT: 1.2, //
  kForm: 0.15, //
  kCap: 1.6, //
  kConF: 0.45, //
  kSkip: 0.6, //
  kEro: 0.3, //
  kAO: 0.6, //
  kAOr: 1.0, //
  kGlobF: 0.4, //
  kGlob: 0.85, //
  kSh2: 0.55, //
  kEnd: 0.6, //
  kCore: 2.0, //
  kFr: 0.6, //
  kFrA: 2.0, //
  //
  kCalm: 0.5, //
  kMeltS: 0.4, //
  kMeltG: -0.1, //
  kBlur: 0.3, //
  kFib: 0.15, //
  kFeath: 0.7, //
  kFeathR: 0.45, //
  kThin: 0.3, //
  kThinV: 0.7, //
  kRel: 1.0, //
  kRelE: 1.0, //
  kRelX: 0.76, //
  kRelO: 1.4, //
  kMidG: 0.4, //
  kFrN: 0.8, //
  kFrR: 14.0, //
  kDark: 0.4, //
};
export const CAUC = {
  kSize: 1.2, //
  kVar: 1.2, //
  kOff: 1.0, //
  kLink: 0.9, //
  kKid: 0.62, //
  kKid2: 0.46, //
  kEmb: 0.62, //
  kEmb2: 0.78, //
  kRoll: 0.6, //
  kStr: 0.8, //
  kShrink: 0.2, //
  kLifeV: 1.0, //
  kGapS: 0.3, //
  kCone: 1.05, //
  kConeT: 0.42, //
  kConeK: 1.0, //
  kLean: 0.4, //
  kMidC: 0.4, //
  kMidV: 1.25, //
  kOldS: 0.92, //
  kMin: 4.0, //
  kCull: 0.2, //
  kBig: 0.8, //
  kSpread: 0.3, //
  kSink: 0.3, //
  kCalmC: 0.15, //
  kCalmF: 0.15, //
  kCalmM: 0.15, //
  kM0: 1.8,
  kM1: 3.4, //
  kM0F: 0.9,
  kM1F: 2.9, //
  kM0M: 1.2,
  kM1M: 4.0, //
  kMeltN: 0.6,
  kMeltF: 0.2,
  kMeltM: 0.4, //
  kThinN: 0,
  kThinM: 0.4, //
  kRelN: 0.0, //
  kFade: 1.0, //
  kMinM: 1.1, //
  kBroadM: 0.08, //
};

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
function rng(seed) {
  let s = seed >>> 0 || 7;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export const KMAX = 8192,
  KSTRIDE = 16;

//
//
function tree(R, P, style) {
  //
  const out = [{ c: [0, 0, 0], r: 0.7, n: [0, 1, 0], lv: 0, s: R(), cut: -2 }];
  const dir = () => {
    const z = 2 * R() - 1,
      a = 6.2832 * R(),
      q = Math.sqrt(1 - z * z);
    return [q * Math.cos(a), z, q * Math.sin(a)];
  };
  const add = (k, d, r, e, lv) => {
    const c = {
      c: k.c.map((v, j) => v + d[j] * e),
      r,
      n: d,
      lv,
      s: R(),
      cut: (k.r * k.r - r * r - e * e) / (2 * e * r),
      k,
      e,
    };
    out.push(c);
    return c;
  };
  const around = (k, pull) => {
    let d = dir();
    const dt = d[0] * k.n[0] + d[1] * k.n[1] + d[2] * k.n[2];
    if (dt < 0) d = d.map((v, j) => v - 2 * dt * k.n[j]);
    return norm(d.map((v, j) => v + pull * k.n[j]));
  };
  const n1 = Math.round(mix(9, 6, style)),
    kk = P.kKid * mix(1 - 0.15 * P.kBig, 1 + 0.2 * P.kBig, style);
  const curls = (k, n, lv, sc) => {
    for (let i = 0; i < n; i++) {
      const u = R(),
        r = k.r * sc * mix(0.65, 1.4, u * u * 0.5 + 0.5 * u);
      add(k, around(k, 0.5), r, k.r * P.kEmb2 * mix(0.92, 1.08, R()) - 0.2 * r, lv);
    }
  };
  for (let i = 0; i < n1; i++) {
    const z = 1 - (1.75 * (i + R())) / n1,
      a = i * 2.39996 + R() * 1.2,
      q = Math.sqrt(Math.max(0, 1 - z * z));
    const d = norm([q * Math.cos(a), z, q * Math.sin(a)]);
    const u = R(),
      k = out[0],
      r = k.r * kk * mix(0.65, 1.35, u);
    const L1 = add(k, d, r, k.r * P.kEmb * mix(0.8, 1.2, R()), 1);
    //
    const busy = mix(0.6, 1.3, R());
    const m0 = out.length;
    curls(L1, Math.round(8 * busy), 2, P.kKid2);
    for (let j = m0, m1 = out.length; j < m1; j++) if (out[j].r > 0.12) curls(out[j], 4, 3, 0.5);
  }
  for (const L of out) L.len = Math.hypot(L.c[0], L.c[1], L.c[2]);
  return out;
}

//
export function makeClusters(S, P, heads) {
  const R = rng((P.take || 1) * 211 + 9),
    sl = S.slugs,
    N = sl.length;
  const T = Array.from({ length: 16 }, (_, i) => tree(R, P, i / 15));
  //
  const Q = rng((P.take || 1) * 97 + 5);
  for (const t of T) {
    Object.assign(t[0], { calm: 0.5, sc: 1, own: 1, e: 0 });
    for (const L of t) {
      if (!L.k) continue;
      let sc = L.k.sc;
      if (L.lv === 1) {
        const u = Q();
        sc = Math.exp(P.kSpread * (2 * u - 1) * 1.2);
        L.calm = clamp(0.15 + 0.85 * (0.5 * u + 0.5 * Q()) * 1.3 - 0.2);
        L.own = 1;
      } else {
        L.calm = L.k.calm;
        L.own = Q();
        sc *= mix(0.85, 1.2, Q());
      }
      L.sc = sc;
      L.e *= L.k.sc;
      L.r *= sc;
      L.c = L.k.c.map((v, j) => v + L.n[j] * L.e);
      L.cut = (L.k.r * L.k.r - L.r * L.r - L.e * L.e) / (2 * L.e * L.r);
      L.len = Math.hypot(L.c[0], L.c[1], L.c[2]);
    }
    //
    t.flat = Float64Array.from(
      [t[0], ...t.slice(1).sort((a, b) => b.r - a.r)].flatMap((L) => [
        L.c[0],
        L.c[1],
        L.c[2],
        L.r,
        L.n[0],
        L.n[1],
        L.n[2],
        L.lv,
        L.s,
        L.cut,
        L.len,
        L.calm,
        L.own,
        L.e,
        L.lv > 2 ? L.k.own : 1,
        L.lv > 2 ? L.k.e : 0,
      ]),
    );
  }
  const pick = () => T[Math.floor(R() * T.length)];
  const C = [];
  const main = heads.filter((h) => h.gen && !h.sub);
  for (const h of heads) {
    if (!h.gen) continue;
    C.push({
      n: h.n,
      t: h.t,
      h,
      size: h.size,
      T: pick(),
      up: h.up,
      ac: h.across,
      al: h.along,
      st: h.stretch,
      yaw: R() * 6.28,
      spin: mix(0.6, 1.4, R()),
      life: mix(0.85, 1.15, R()) * (h.near != null ? mix(0.85, 1.1, h.near) : 1),
    });
  }
  //
  for (let i = 0; i + 1 < main.length; i++) {
    const A = main[i],
      B = main[i + 1];
    for (const u of [0.35, 0.68]) {
      const n = Math.round(mix(A.n, B.n, u + mix(-0.08, 0.08, R())));
      C.push({
        n,
        t: sl[n].t,
        link: 1,
        size: mix(A.size, B.size, u) * mix(0.85, 1.1, R()),
        T: pick(),
        up: mix(A.up, B.up, u) - 0.05 + mix(-0.1, 0.1, R()),
        ac: mix(A.across, B.across, u),
        al: 0,
        st: 1.4,
        yaw: R() * 6.28,
        spin: mix(0.6, 1.4, R()),
        life: mix(0.8, 1.0, R()),
      });
    }
  }
  //
  //
  let t = sl[0].t + 0.01,
    n = 0;
  while (n < N - 2) {
    while (n < N - 2 && sl[n + 1].t <= t) n++;
    const s = sl[n],
      f = clamp((t - s.t) / Math.max(1e-3, sl[n + 1].t - s.t));
    C.push({
      n,
      f,
      t,
      size: mix(0.8, 1.2, R()),
      T: pick(),
      up: mix(-0.3, 0.4, R()) * 0.5,
      ac: mix(-0.5, 0.5, R()) * 0.5,
      al: mix(-0.3, 0.3, R()),
      st: 1,
      yaw: R() * 6.28,
      spin: mix(0.6, 1.4, R()),
      life: 1,
      small: 1,
    });
    t += Math.max(0.015, (P.kGapS * mix(0.7, 1.3, R())) / Math.max(6, s.rel));
  }
  return C.sort((a, b) => a.t - b.t);
}

const order = [],
  q = [0, 0, 0, 0],
  qa = [0, 0, 0, 0],
  qb = [0, 0, 0, 0],
  acc = [0, 0, 0, 0],
  oc = [0, 0, 0],
  on = [0, 0, 0];
//
function sample(c, S, t, at, o) {
  const sl = S.slugs,
    age = t - c.t,
    s = sl[c.n];
  at(c.n, t - s.t, o);
  if (c.f) {
    at(c.n + 1, t - sl[c.n + 1].t, qa);
    for (let k = 0; k < 4; k++) o[k] += (qa[k] - o[k]) * c.f;
  }
  const sm = 1 - smooth(0.4, 1.0, age);
  if (sm > 0) {
    for (let k = 0; k < 4; k++) acc[k] = o[k];
    let ws = 1;
    for (let j = -2; j <= 2; j++) {
      if (!j) continue;
      const m = Math.min(sl.length - 1, Math.max(0, c.n + j)),
        u = sl[m],
        g = 1 - Math.abs(j) / 3;
      at(m, age, qb);
      for (let k = 0; k < 3; k++)
        acc[k] += g * (qb[k] - u.x0[k] + s.x0[k] + (c.f ? (sl[c.n + 1].x0[k] - s.x0[k]) * c.f : 0));
      acc[3] += g * qb[3];
      ws += g;
    }
    for (let k = 0; k < 4; k++) o[k] = mix(o[k], acc[k] / ws, sm);
  }
  return o;
}
//
//
export function fillClusters(
  C,
  S,
  P,
  t,
  at,
  out,
  cam,
  pxk,
  strength,
  fr,
  tS = 1,
  sS = 1,
  vS = 1,
  endAt = null,
  cS = 1,
  G = { m0: 1, m1: 3, mk: 0, calm: 0, min: 1, broad: 0, str: 1 },
) {
  let m = 0;
  //
  let lo = 0,
    hi = C.length;
  const tmin = t - P.kA1 * tS * (1 + 0.3 * P.kLifeV);
  while (lo < hi) {
    const md = (lo + hi) >> 1;
    if (C[md].t < tmin) lo = md + 1;
    else hi = md;
  }
  let hi2 = lo;
  while (hi2 < C.length && C[hi2].t <= t) hi2++;
  order.length = 0;
  for (let i = lo; i < hi2; i++) {
    if (C[i].small && t - C[i].t > 1.4) continue;
    at(C[i].n, t - C[i].t, q);
    C[i].d = Math.hypot(q[0] - cam[0], q[1] - cam[1], q[2] - cam[2]);
    order.push(C[i]);
  }
  order.sort((a, b) => a.d - b.d);
  const lip = (P.bore || 0.17) * (P.lip || 1.3);
  for (const c of order) {
    const age = t - c.t;
    const s = S.slugs[c.n];
    const lf = 1 + (c.life - 1) * P.kLifeV;
    let a0 = P.kA0 * tS * lf,
      a1 = P.kA1 * tS * lf;
    //
    if (endAt) {
      const e = endAt(s);
      if (e < a1) {
        const k = Math.max(0.3, e / a1);
        a0 *= k;
        a1 *= k;
      }
    }
    let w =
      strength * s.work * (c.small ? 1 - smooth(0.6, 1.4, age) : smooth(0.0, 0.1, age) * (1 - smooth(a0, a1, age)));
    if (w < 0.02) continue;
    sample(c, S, t, at, q);
    //
    const rf = s.rFix || 1.8;
    const cone = lip * 1.1 + (rf * P.kCone - lip * 1.1) * (1 - Math.exp(-age / P.kConeT));
    const R0 = mix(mix(q[3], cone, P.kConeK * cS), q[3], smooth(0.6, 1.8, age));
    const young = smooth(0.15, 1.2, age),
      vary = young * vS;
    const e1 = s.e1,
      e2 = s.e2;
    let r,
      cx,
      cy,
      cz,
      st = 1;
    const shrink = 1 - (c.small ? 0.5 : P.kShrink) * (1 - w);
    const vj = G.FV ? joinAt(P, G.FV, c.t) : 0;
    //
    if (c.small) {
      r = R0 * sS * c.size * shrink * (1 + P.vRoot * vj * smooth(0.0, 0.2, age) * (1 - smooth(0.4, 1.0, age)));
      const os = R0 * smooth(0.02, 0.3, age),
        lean = Math.max(0, r - lip) * P.kLean * (1 - smooth(0.3, 1.2, age));
      cx = q[0] + (e1[0] * c.ac + e2[0] * c.al) * os - e2[0] * lean;
      cy = q[1] + c.up * os + 0.4 * lean;
      cz = q[2] + (e1[2] * c.ac + e2[2] * c.al) * os - e2[2] * lean;
    } else {
      const h = c.h,
        os = R0 * P.kOff * (P.headO || 1) * (0.3 + 0.7 * young) * vS;
      const sz = Math.pow(c.size, P.kVar * vary) * (h && h.sub ? mix(1.3, 1, vary) : 1);
      r = R0 * (P.headR || 1) * 0.95 * sz * (c.link ? P.kLink : 1);
      const lx = c.al * os,
        ly = c.up * os,
        lz = c.ac * os;
      st = mix(1, Math.min(c.st, 1.8), P.kStr * young);
      cx = q[0] + fr.ax[0] * lx + fr.az[0] * lz;
      cy = q[1] + ly;
      cz = q[2] + fr.ax[2] * lx + fr.az[2] * lz;
      if (h) {
        //
        if (h.seen === t) {
          const L = h.live,
            k = smooth(0.6, 1.6, age);
          const hx = fr.o[0] + fr.ax[0] * L[0] + fr.az[0] * L[2],
            hy = fr.o[1] + L[1],
            hz = fr.o[2] + fr.ax[2] * L[0] + fr.az[2] * L[2];
          cx = mix(cx, hx, k);
          cy = mix(cy, hy, k);
          cz = mix(cz, hz, k);
          r = mix(r, L[3] * Math.pow(c.size, (P.kVar - 1) * vS), k);
          st = mix(st, mix(1, Math.min(L[7], 1.8), P.kStr * G.str), k);
          if (age > 1.6) w *= clamp(L[4] * 2.0);
        } else if (age > 1.6) continue;
      }
      if (w < 0.02) continue;
      r *= P.kSize * sS * mix(1, P.kOldS, smooth(1.2, 3.5, age)) * shrink;
      if (vj > 0) {
        const ev = Math.exp(P.vEven * vj * clamp(-Math.log(c.size / (h && h.sub ? 0.6 : 1.0)), -0.6, 0.6));
        r *=
          (h
            ? mix(ev, 1, smooth(0.6, 1.6, age)) * Math.pow(c.size, -(P.kVar - 1) * vS * 0.6 * vj)
            : ev * (1 + P.vLink * vj * smooth(0.5, 1.5, age))) *
          (1 + P.vRoot * vj * smooth(0.0, 0.2, age) * (1 - smooth(0.3, 0.9, age)));
        st = Math.min(2.2, st + P.vLong * vj * smooth(0.6, 1.6, age) * (h ? 0.5 : 1));
      }
      const lean = Math.max(0, r - lip) * P.kLean * (1 - smooth(0.3, 1.2, age));
      cx -= e2[0] * lean;
      cy += 0.4 * lean;
      cz -= e2[2] * lean;
    }
    if (P.fShape > 0) [cx, cy, cz, r, st, w] = fsCluster(c, s, age, q, cx, cy, cz, r, st, w, fr, P, rf);
    const dist = Math.max(1, Math.hypot(cx - cam[0], cy - cam[1], cz - cam[2]));
    const pxr = r / (dist * pxk); //
    const vx = (cam[0] - cx) / dist,
      vy = (cam[1] - cy) / dist,
      vz = (cam[2] - cz) / dist;
    //
    const cyw = Math.cos(c.yaw),
      syw = Math.sin(c.yaw);
    const ang = P.kRoll * c.spin * (1 - Math.exp(-age / 1.5)) * 1.5,
      ca = Math.cos(ang),
      sa = Math.sin(ang);
    const ax = e1[0],
      az = e1[2];
    //
    const k1 = 1 - ca,
      m00 = ca + ax * ax * k1,
      m01 = -az * sa,
      m02 = ax * az * k1,
      m10 = az * sa,
      m12 = -ax * sa,
      m21 = ax * sa,
      m22 = ca + az * az * k1;
    const r00 = m00 * cyw + m02 * syw,
      r02 = m02 * cyw - m00 * syw,
      r10 = m10 * cyw + m12 * syw,
      r12 = m12 * cyw - m10 * syw,
      r20 = m02 * cyw + m22 * syw,
      r22 = m22 * cyw - m02 * syw;
    const mv = 1 + 0.5 * (((c.yaw * 0.37) % 1) - 0.5);
    const melt = c.small ? 0 : G.mk * smooth(G.m0 * mv, G.m1 * mv, age),
      sink = P.kSink * melt,
      calm = G.calm,
      ck = 0.45 * clamp(calm * 1.5);
    const F = c.T.flat,
      kMin = P.kMin * G.min,
      cull = P.kCull,
      fx = fr.ax[0],
      fz = fr.ax[2],
      st1 = st - 1,
      broad = c.small ? 0 : G.broad;
    const sunk = (own, cm, f3) =>
      clamp(sink * (f3 ? 1.8 : 1.1) * (0.6 + 0.8 * own) + calm * clamp(cm * 1.6 - 0.9 * own + (f3 ? 0.3 : 0)));
    for (let i = 0; i < F.length; i += 16) {
      if (m >= KMAX) break;
      let Lr = F[i + 3];
      const lv = F[i + 7];
      if (lv > 0 && pxr * Lr * (1 + broad) < kMin) break;
      let x = F[i],
        y = F[i + 1],
        z = F[i + 2];
      const a = F[i + 4],
        b = F[i + 5],
        e = F[i + 6],
        cm = F[i + 11];
      if (lv > 1) {
        //
        let sk = sunk(F[i + 12], cm, lv > 2),
          back = 0;
        if (lv > 2) {
          const pk = sunk(F[i + 14], cm, false);
          back = pk * F[i + 15] * 0.55;
          sk = Math.max(sk, pk);
        }
        if (sk > 0.95) continue;
        back += sk * F[i + 13] * 0.55;
        x -= a * back;
        y -= b * back;
        z -= e * back;
        Lr *= 1 - 0.3 * sk;
      } else if (lv > 0) Lr *= 1 + broad * (0.5 + cm);
      const lp = pxr * Lr;
      if (lv > 0 && lp < kMin) continue;
      const ox = r00 * x + m01 * y + r02 * z,
        oy = r10 * x + ca * y + r12 * z,
        oz = r20 * x + m21 * y + r22 * z;
      //
      if (lv > 0 && ox * vx + oy * vy + oz * vz < -cull * F[i + 10]) continue;
      const nx = r00 * a + m01 * b + r02 * e,
        ny = r10 * a + ca * b + r12 * e,
        nz = r20 * a + m21 * b + r22 * e;
      if (lv > 1 && nx * vx + ny * vy + nz * vz < -0.6) continue;
      const fade = lv > 0 && lp < 2.0 * kMin ? smooth(kMin, kMin * 2.0, lp) : 1;
      const o = m * KSTRIDE;
      const along_ = (ox * fx + oz * fz) * st1;
      out[o] = cx + (ox + fx * along_) * r;
      out[o + 1] = cy + oy * r;
      out[o + 2] = cz + (oz + fz * along_) * r;
      out[o + 3] = Lr * r * (0.5 + 0.5 * fade);
      out[o + 4] = nx;
      out[o + 5] = ny;
      out[o + 6] = nz;
      out[o + 7] = w;
      out[o + 8] = cx;
      out[o + 9] = cy;
      out[o + 10] = cz;
      out[o + 11] = r;
      out[o + 12] = F[i + 8];
      out[o + 13] = lv + ck * cm;
      out[o + 14] = melt;
      out[o + 15] = F[i + 9];
      m++;
    }
  }
  return m;
}

export const cauWGSL = (K) => /*wgsl*/ `
struct KL { c: vec4f, n: vec4f, root: vec4f, x: vec4f };
@group(1) @binding(6) var<storage, read> kl: array<KL>;
@group(1) @binding(7) var kNoise: texture_3d<f32>;
@group(1) @binding(8) var kLobe: texture_3d<f32>;
struct KV { @builtin(position) p: vec4f, @location(0) w: vec3f, @location(1) @interpolate(flat) i: u32 };
@vertex fn kvs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> KV {
  var Q = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0));
  let L = kl[ii];
  let toC = L.c.xyz - frame.camPos.xyz; let d = length(toC); let f = toC / d;
  let rt = normalize(cross(f, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(f.y) > 0.95))); let up = cross(rt, f);
  let rr = L.c.w * 1.3;
  let ext = rr * d / sqrt(max(d * d - rr * rr, 0.05 * d * d));
  let w = L.c.xyz + (rt * Q[vi].x + up * Q[vi].y) * ext;
  var o: KV; o.p = frame.viewProj * vec4f(w, 1.0); let zc = frame.viewProj * vec4f(L.c.xyz - f * L.c.w * 0.8, 1.0); o.p.z = zc.z / zc.w * o.p.w; o.w = w; o.i = ii; return o;
}
struct KO { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn kfs(v: KV) -> KO {
  let L = kl[v.i];
  let ro = frame.camPos.xyz; let rd = normalize(v.w - ro);
  let oc = L.c.xyz - ro; let tc = dot(oc, rd); let h = oc - rd * tc; let h2 = dot(h, h);
  let r0 = L.c.w;
  if (h2 > r0 * r0 * 1.6) { discard; }
  // irregular outline
  let sd = vec3f(L.x.x * 7.1, L.x.x * 3.3, L.x.x * 5.7);
  let hn = -h / r0;
  let nz = textureSampleLevel(kNoise, sRep, hn * 0.22 + sd, 1.5) - 0.5;
  let ml = L.x.z;
  let r = r0 * clamp(1.0 + ${K.kWob} * (1.0 + 0.8 * ml) * 2.2 * (nz.x + 0.6 * nz.w), 0.75, 1.25);
  if (h2 > r * r) { discard; }
  let th = tc - sqrt(r * r - h2);
  let p = ro + rd * th;
  let n0 = (p - L.c.xyz) / r;
  // only the cap that stands out of the parent is drawn
  if (dot(n0, L.n.xyz) < L.x.w - select(0.15, 0.6, L.x.y < 1.5)) { discard; }
  let lv = floor(L.x.y + 0.01);
  let soft = saturate(max(saturate((L.x.y - lv) / 0.45) * ${K.kCalm}, ml * ${K.kMeltS}));
  let mg = ${K.kMidG} * pu.anchor.y;
  // fine relief: smaller curls over each lobe
  let bq = n0 * ${K.kBumpS} * mix(1.0, 0.6, saturate(lv * 0.5)) + sd;
  let bz = textureSampleLevel(kLobe, sRep, bq, 0.5);
  let bn = bz.yzw * 2.0 - 1.0;
  let nroot = normalize(p - L.root.xyz + vec3f(0.0, 1e-3, 0.0));
  let bk_ = ${K.kBump} * mix(1.2, 0.7, saturate(lv / 3.0)) * (1.0 - 0.8 * soft);
  let n = normalize(n0 * (1.0 - 0.5 * soft) + L.n.xyz * ${K.kPar} * (1.0 + 0.5 * mg) * step(0.5, lv) + nroot * ${K.kRoot} * (1.0 + 0.8 * soft + 0.5 * mg) + bk_ * bn);
  let mu = dot(rd, frame.sunDir.xyz);
  let key = normalize(frame.sunDir.xyz * ${K.kSun} + vec3f(0.0, ${K.kUp}, 0.0) - rd * ${K.kKey});
  let frk = smoothstep(0.2, 0.8, -mu);
  let dif = dot(n, key) - (1.0 - mix(mix(${K.kGlob}, ${K.kGlobF}, frk), 0.9, max(0.7 * soft, 0.8 * mg))) * dot(nroot, key);
  // creases where a lobe leaves its parent, and depth inside the cluster
  let crease = select(0.3, 1.0 - smoothstep(L.x.w - 0.1, L.x.w + 0.6, dot(n0, L.n.xyz)), lv > 0.5);
  let outr = length(p - L.root.xyz) / L.root.w;
  let deep = 1.0 - smoothstep(0.65, 1.15, outr);
  let rim = ${K.kRim} * smoothstep(-0.1, 0.7, mu) * pow(1.0 - saturate(dot(n, -rd)), 2.0) * saturate(0.5 + dot(nroot, frame.sunDir.xyz));
  let sh = dif - 0.2 - 0.1 * soft - ${K.kCav} * (crease * mix(1.0, 0.6, saturate(lv / 3.0)) * (1.0 - 0.85 * soft) * (1.0 - 0.5 * mg) + 0.8 * deep * (1.0 - 0.4 * soft)) + rim + 2.0 * (bz.x - 0.69) * bk_ + ${K.kBias} + ${K.kBiasF} * smoothstep(0.2, 0.8, -mu);
  let edge = sqrt(max(1.0 - h2 / (r * r), 0.0));
  var o: KO;
  // as a cluster gives way its surface opens unevenly
  var wt = L.n.w;
  if (wt < 0.99) { let en = (textureSampleLevel(kNoise, sRep, (p - L.root.xyz) / (L.root.w * 5.0) + 0.37, 1.0).x - 0.5) * 3.0; wt = saturate(wt * 1.6 - 0.3 + ${K.kEro} * en * (1.0 - abs(2.0 * wt - 1.0))); }
  o.a = vec4f(sh, wt, edge, L.x.z);
  o.b = vec4f(th, r, L.root.w, 1.0);
  return o;
}
`;
