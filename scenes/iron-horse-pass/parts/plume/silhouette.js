export const SIL = {
  massSeed: 3,
  massK: 1.0,
  massNear: 0.3,
  massOpen: 0.5,
  massW: 0.22,
  massUp: 0.45,
  massH: 0.15,
  massSide: 0.4,
  farV: 1.0,
  far0: 0.15,
  far1: 0.22,
  farHead: 0.7,
  farCalm: 0.6,
  farDry: 4.2,
  farEnd: 12.5,
  farLate: 1.0,
  farPuff: 1.5,
  farTau: 12.0,
  farGap: 0.8,
  farDrift: 0.5,
  farUp: 0.6,
  farRoot: 0.5,
  farKeep: 0.2,
  clumpK: 1.2,
  farSz: 2.1,
  farZ: 2.6,
  farCalmZ: 1.0,
  wearK: 0.9,
  gap0: 1.75,
  nearW: 0.8,
  gapK: 0.95,
  clumpT: 0.4,
  partK: 1.0,
  shrinkK: 0.15,
  driftK: 0.6,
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
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function domes(R, t0, t1, a, b) {
  const D = [];
  let prev = 0;
  for (let t = t0 - 4; t < t1 + 4;) {
    const len = mix(a, b, R() * R() * 0.6 + 0.4 * R());
    let h = prev > 0.75 ? mix(0.55, 0.8, R()) : mix(0.8, 1.0, R());
    prev = h;
    D.push({
      c: t + len * mix(0.35, 0.6, R()),
      w: len * mix(0.45, 0.6, R()),
      h,
      side: mix(-1, 1, R()),
      skew: mix(0.75, 1.3, R()),
    });
    t += len;
  }
  return (t) => {
    let v = 0,
      sd = 0,
      ws = 1e-3;
    for (const d of D) {
      let x = (t - d.c) / d.w;
      if (x > 3 || x < -3) continue;
      x *= x < 0 ? d.skew : 1 / d.skew;
      const g = Math.exp(-2.2 * x * x);
      v = Math.max(v, d.h * g);
      sd += d.side * g;
      ws += g;
    }
    return [v, sd / Math.max(ws, 0.5)];
  };
}
export function shapeMasses(S, P, KEYS) {
  const sl = S.slugs;
  if (sl.length < 3 || !(P.massK > 0)) return;
  const R = rng(P.take * 97 + P.massSeed),
    f = domes(R, sl[0].t, sl[sl.length - 1].t, 1.0, 2.0),
    f2 = domes(R, sl[0].t, sl[sl.length - 1].t, 2.0, 3.6);
  sl.forEach((s, n) => {
    const share = mix(
      mix(P.massOpen, P.massNear, smooth(-1, 2, s.t)),
      1 - 0.3 * smooth(22, 25, s.t),
      smooth(13.5, 16.5, s.t),
    );
    const k = P.massK * share * s.work;
    const [v, side] = f(s.t),
      [v2, side2] = f2(s.t);
    const m = clamp((v - 0.45) * 2.2 + (v2 - 0.45) * 0.5, -0.7, 1.0);
    s.mass = m * k;
    for (let i = 0; i < KEYS; i++) {
      const a = S.ages[i],
        o = (n * KEYS + i) * 8,
        r = S.keys[o + 3];
      const dl_ = P.dK > 0 ? P.ySteady : 0,
        on = k * smooth(0.3 + 0.7 * dl_, 1.5 + 1.5 * dl_, a),
        rr = Math.min(r, 3.0);
      S.keys[o + 3] = r * Math.exp(P.massW * m * on);
      S.keys[o + 1] += P.massUp * rr * (0.8 * m + 0.15) * on * smooth(0.5 + 0.5 * dl_, 2.5 + 1.0 * dl_, a);
      const lat = P.massSide * rr * (0.6 * side + 0.6 * side2) * on;
      S.keys[o] += s.e1[0] * lat;
      S.keys[o + 2] += s.e1[2] * lat;
    }
  });
}
export function shapeHeads(heads, S, P) {
  if (!(P.massK > 0)) return;
  for (const h of heads) {
    const m = S.slugs[h.n].mass || 0;
    h.size *= Math.exp(P.massH * (h.gen ? 1 : 0.5) * m);
    h.up += (h.gen ? 0.15 : 0.06) * Math.max(m, -0.5);
    h.across *= 1 + 0.25 * m;
  }
}
export function markPuffs(heads, P) {
  const R = rng(P.take * 53 + 5);
  let left = 1,
    lv = 0.5,
    sz = 1,
    du = 0,
    da = 0;
  for (const h of heads) {
    if (!h.gen) continue;
    if (h.sub) {
      h.puff = clamp(lv - mix(0.1, 0.4, R()));
      h.psz = sz * 0.7;
      h.du = du + mix(-0.5, 0.5, R());
      h.da = da + mix(-0.5, 0.5, R());
      continue;
    }
    if (left > 0) {
      left--;
      lv = mix(0.75, 1.0, R());
      sz = mix(0.95, 1.3, R());
    } else {
      lv = mix(0.05, 0.3, R());
      sz = mix(0.8, 1.0, R());
      left = R() < P.clumpT ? 2 : 1;
    }
    du = mix(-0.1, 1.2, R());
    da = mix(-1, 1, R());
    h.puff = lv;
    h.psz = sz;
    h.du = du;
    h.da = da;
  }
  markNear(heads, P);
}
function markNear(heads, P) {
  const R = rng(P.take * 53 + 5);
  let left = 1,
    lv = 0.5,
    sz = 1,
    du = 0,
    da = 0,
    weakRun = 0;
  const main = heads.filter((h) => h.gen && !h.sub);
  let mi = 0;
  for (const h of heads) {
    if (!h.gen) continue;
    if (h.sub) {
      h.near = clamp(lv - mix(0.1, 0.4, R()));
      continue;
    }
    const a = main[mi - 1]?.size ?? 0,
      b = main[mi + 1]?.size ?? 0;
    mi++;
    let keep =
      h.size >= Math.max(a, b) || (left > 0 && h.size > 0.95) || (weakRun >= 1 && h.size > 0.85) || weakRun >= 2;
    if (keep) {
      left = R() < P.clumpT ? 1 : 0;
      weakRun = 0;
      lv = mix(0.8, 1.0, R());
      sz = mix(0.95, 1.25, R());
    } else {
      left = 0;
      weakRun++;
      lv = mix(0.05, 0.3, R());
      sz = mix(0.8, 1.0, R());
    }
    du = mix(-0.2, 1.0, R());
    da = mix(-1, 1, R());
    h.near = lv;
  }
}
export function distant(P, W = [0, 0, 0]) {
  const V = { k: 0, z: 0 };
  V.set = (fr, head) => {
    const M = fr.viewProj,
      c = fr.camPos || fr.cam?.position;
    V.k = 0;
    if (!(P.farV > 0) || !M || !c) return;
    const fy = Math.hypot(M[1], M[5], M[9]);
    if (!(fy > 1e-3)) return;
    const pxm = (Math.hypot(head[0] - c[0], head[1] - c[1], head[2] - c[2]) * 2) / (720 * fy);
    V.k = clamp(P.farV) * smooth(P.far0, P.far1, pxm);
    V.z = smooth(0.17, 0.21, pxm);
  };
  V.adj = (q, age) => {
    if (V.k <= 0) return q;
    const grow =
      P.farHead * smooth(0.2, 1.8, age) * (P.farKeep + (1 - P.farKeep) * Math.exp(-Math.max(age - 3.0, 0) / 3.5));
    const root = P.farRoot * smooth(0.03, 0.25, age) * (1 - smooth(0.6, 1.6, age));
    const u = Math.max(age - 2, 0),
      back = (mix(P.farCalm, P.farCalmZ, V.z) * V.k * u * u) / (u + mix(3, 1.5, V.z));
    q[0] -= W[0] * back;
    q[2] -= W[2] * back;
    const c = Math.max(age - 0.4, 0);
    q[1] += (0.5 * grow * q[3] + P.farUp * 8 * (1 - Math.exp(-c / 8)) * smooth(0, 1.5, c)) * V.k;
    q[3] *= 1 + (grow + root) * V.k;
    return q;
  };
  V.dry = (m, age, te, v = 0.6, lk = 1) => {
    if (V.k <= 0) return m;
    const t0 = P.farDry * lk + P.farLate * (v - 0.4) + P.farZ * 0.1 * V.z;
    const end = Math.min(P.farEnd * (0.5 + 0.5 * lk) + P.farZ * V.z, P.life - 0.6) - (P.farPuff + 1.5 * V.z) * (1 - v);
    return mix(m, (age - t0) / Math.max(2.5, end - t0), V.k);
  };
  V.puff = (h) => h.puff ?? 0.6;
  V.size = (h, age, r, rf) =>
    V.k > 0 && h.gen
      ? mix(
          1,
          ((h.psz ?? 1) / h.size) * Math.min(1.3, ((P.farSz - 0.1 * V.z) * rf) / r),
          V.k * smooth(P.farDry - 1.5, P.farDry + 2.5, age),
        )
      : 1;
  V.stretch = (st, age) =>
    V.k > 0
      ? mix(st, Math.min(Math.max(st, 1.7), 2.0), clamp(P.farGap * V.k) * smooth(P.farDry - 1, P.farDry + 3, age))
      : st;
  V.drift = () => 1 + (P.farDrift - 1) * V.k;
  V.room = () => 0.3 * V.k + 0.1 * clamp(P.massK || 0);
  V.thin = (x) => x * (1 - 0.3 * V.k);
  return V;
}
export const farTailWGSL = (C) => `
fn farAge(spine: f32, head: f32, hv: f32) -> f32 { return mix(spine, head, 0.3 * smoothstep(0.0, 0.3, hv)); }
fn farTail(hv: f32, env: f32, m: f32, R: f32, nz: f32, obl: f32) -> vec2f {
  let a = saturate(m);
  // a continuous body carries the billows; they merge into it as the trail thins and softens
  let body = env * 0.9 * (1.0 - 0.3 * smoothstep(0.1, 0.9, m));
  let h = hv * (1.0 - 0.6 * smoothstep(0.3, 1.0, m));
  let fld = max(h, body) + 0.3 * min(h, body);
  let x = log(max(fld, 0.02) / 0.5) + (0.5 + 0.3 * a) * nz - 0.5 * a;
  let w = 0.25 + 0.6 * a;
  let k = smoothstep(-w, w, x) * smoothstep(0.04, 0.2, fld);
  let op = 0.97 * (1.0 - a);
  let tau = min(-log(1.0 - op) * ${(C.farTau / 3.5).toFixed(3)}, 14.0) * exp(-0.15 * obl);
  return vec2f(tau * k / (1.5 * clamp(R, 1.0, 3.5)), x);
}
`;
