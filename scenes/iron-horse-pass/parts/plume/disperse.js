import { wispView } from './wisp-look.js';
//
export const disperseBursts = (V, P, S, ctx) => wispView(V, P, S, ctx);
export const DSP = {
  dK: 1.0,
  dTau: 3.7,
  dFall: 4.1,
  dHold: 0.03,
  dThr: 0.9,
  dVar: 1.25,
  dVar0: 0.8,
  dAlong: 0.8,
  dInner: 0.7,
  dWide: 0.42,
  dBody: 0.75,
  dShear: 0.55,
  dSoft: 0.6,
  dVeil: 0.35,
  dCarve: 1.2,
  dWisp: 0.8,
  dShade: 0.75,
  dBright: 0.15,
  dDeepS: 0.55,
  dLobe: 30.0,
  dDeep: 0.45,
  dGuard: 0.6,
  dGrad: 0.7,
  dGam: 1.6,
  dFib: 0.6,
  dStep: 0.85,
  dSig: 0.025,
  nNear: 0.0,
  nTau: 7.5,
  nFall: 4.8,
  nThr: 1.5,
  nVar: 1.15,
  nWide: 0.05,
  nBody: 0.45,
  nVeil: 0.05,
  nCarve: 2.8,
  nWisp: 0.6,
  nSoft: 0.4,
  nGuard: 0.6,
  nGrad: 0.2,
  nShade: 0.85,
  nGrey: 0.07,
  nPal: 0.5,
  nGain: 2.3,
  dCrisp: 0.3,
  eK: 0.0,
  eRag: 0.4,
  eSkin: 0.45,
  eFray: 0.08,
  eThin: 0.35,
  eVar: 0.8,
  eA0: 0.9,
  eA1: 3.2,
  yK: 1.0,
  yCore: 0.1,
  yMerge: 0.1,
  yJet0: 0.04,
  yJet1: 0.14,
  yWake: 0.5,
  yFold: 0.2,
  yCrease: 0.2,
  yRake: 0.8,
  fJoin: 0.5,
  fJoinR: 1.1,
  fJoinT: 1.5,
  fTear: 1.0,
};
export const DSPC = {
  dMid0: 0.04,
  dMid1: 0.062,
  dDry: 1.9,
  dEnd: 14.4,
  dGrow: 0.18,
  dMeander: 2.0,
  dSwell: 0.18,
  dZ: 0.3,
  dGrowL: 0.32,
  dSwellF: 0.8,
  dYSw: 0.25,
  nDry: 2.9,
  nEnd: 8.2,
  nLow: 0.4,
  nTrim: 0.14,
  nSwell: 0.6,
  fStr: 1.2,
  fStem: 0.6,
  fRoot: 0.25,
  fCalm: 0.7,
  fHead: 0.18,
  ySteady: 0.2,
  yLowM: 0.08,
  yLow: 0.1,
  ySwell: 0.08,
  ySwT: 0.7,
  yTrim: 0.0,
  yStem: 0.6,
  ySize: 1.2,
  yEarly: 0.5,
  yOff: 1.05,
  yMass: 0.1,
  yClose: 1.0,
  yMid: 0.35,
  yNest: 1.0,
  yHead: 1.0,
  yOpen: 0.12,
  yOpenV: 0.2,
  yOpenM: 0.5,
};
const WIDE = {
  nDry: 2.15,
  nEnd: 10.5,
  nTau: 5.8,
  nFall: 4.5,
  nThr: 1.45,
  nVar: 1.5,
  nWide: 0.1,
  nBody: 0.45,
  nVeil: 0.15,
  nCarve: 2.8,
  nWisp: 0.8,
  nSoft: 0.4,
  nGuard: 0.4,
  nGrad: 0.25,
  nLow: 0.2,
  nTrim: 0.0,
  nSwell: 0.8,
  dCrisp: 0.4,
  eThin: 0.55,
  eSkin: 0.6,
  yLowM: 0.03,
  kMid: 0.0,
  nGain: 1.4,
};
export const DSP_LIVE = Object.keys(WIDE);
const wideName = (k) => 'm' + (k[0] === 'n' ? k.slice(1) : k);
for (const k in WIDE) DSPC[wideName(k)] = WIDE[k];
DSPC.dWide0 = 0.0765;
DSPC.dWide1 = 0.0795;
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
function knots(R, t0, t1, a, b) {
  const K = [];
  let sg = R() < 0.5 ? 1 : -1;
  for (let t = t0 - b; t < t1 + 2 * b; t += mix(a, b, R() * R() * 0.5 + 0.5 * R())) {
    if (R() < 0.75) sg = -sg;
    K.push([t, sg * mix(0.35, 1, R())]);
  }
  return (t) => {
    let lo = 0,
      hi = K.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (K[m][0] <= t) lo = m;
      else hi = m;
    }
    return mix(K[lo][1], K[hi][1], smooth(K[lo][0], K[hi][0], t));
  };
}
export function disperse(V, P0, S = null, sun = null) {
  const P = Object.create(P0),
    WK = Object.keys(WIDE).map((k) => [k, wideName(k)]);
  const on = clamp(P.dK);
  const set0 = V.set,
    adj0 = V.adj,
    dry0 = V.dry,
    room0 = V.room;
  const R = rng((P.take || 1) * 131 + 17);
  const live1 = knots(R, -80, 120, 0.7, 2.2),
    live2 = knots(R, -80, 120, 0.3, 0.8);
  const up1 = knots(R, -80, 120, 1.0, 2.8),
    up2 = knots(R, -80, 120, 0.5, 1.1);
  const wide1 = knots(R, -80, 120, 0.6, 1.8);
  const y1 = knots(R, -80, 120, 0.35, 1.0);
  V.P = P;
  V.coarse = 0;
  V.mid = 0;
  V.near = 0;
  V.now = 0;
  V.young = 0;
  V.close = 0;
  V.tight = 0;
  V.keep = (te) => clamp(0.85 * live1(te) + 0.45 * live2(te), -1, 1);
  V.lift = (te) => clamp(0.8 * up1(te) + 0.4 * up2(te), -1, 1);
  V.wide = wide1;
  V.set = (fr, head, t) => {
    set0(fr, head);
    V.mid = 0;
    V.coarse = 0;
    V.y0 = head[1];
    V.now = t || 0;
    V.close = 0;
    V.tight = 0;
    const M = fr.viewProj,
      c = fr.camPos || fr.cam?.position;
    const fy = M && c ? Math.hypot(M[1], M[5], M[9]) : 0;
    if (fy > 1e-3) {
      const pxm = (Math.hypot(head[0] - c[0], head[1] - c[1], head[2] - c[2]) * 2) / (720 * fy);
      V.mid = smooth(P.dMid0, P.dMid1, pxm);
      V.coarse = on * smooth(P.dWide0, P.dWide1, pxm);
      V.close = 1 - smooth(0.018, 0.026, pxm);
      V.tight = 1 - smooth(0.01, 0.015, pxm);
    }
    for (const [k, m] of WK) P[k] = mix(P0[k], P0[m], V.coarse);
    V.front = 0;
    if (sun && c) {
      const dx = head[0] - c[0],
        dy = head[1] - c[1],
        dz = head[2] - c[2];
      V.front = smooth(0.2, 0.8, -(dx * sun[0] + dy * sun[1] + dz * sun[2]) / (Math.hypot(dx, dy, dz) || 1));
    }
    V.near = on * mix(P.nNear, 1, V.mid) * (1 - V.k);
    V.young = on * clamp(P.yK) * (1 - V.k) * (1 - V.tight) * mix(1, P.yClose, V.close);
  };
  V.adj = (q, age) => {
    adj0(q, age);
    if (on <= 0) return q;
    const te = V.now - age,
      f = on * V.k,
      n = V.near;
    const g = P.dGrow * f * (1 - Math.exp(-Math.max(age - 2.0, 0) / 5)) + P.dGrowL * f * smooth(2.8, 9, age);
    const m = (f + 0.5 * n) * smooth(1.5, 9, age);
    q[1] += 0.3 * g * q[3] + P.dMeander * (m + 0.15 * f * smooth(1.5, 9, age)) * V.lift(te);
    q[3] *= (1 + g) * Math.exp(P.dSwell * ((1 + P.dSwellF) * f + P.nSwell * n) * smooth(1, 4, age) * V.wide(te));
    if (f > 0) {
      const e = f * smooth(0.8, 2.0, age) * (1 - 0.5 * smooth(4, 8, age));
      q[3] *= Math.exp(P.dYSw * e * y1(te));
      q[1] += 0.5 * P.dYSw * e * q[3] * y1(te);
    }
    if (n > 0) {
      const u = Math.max(age - 1.0, 0);
      q[1] -= (P.nLow * n * V.mid * u * u) / (u + 2);
      q[3] *= 1 - P.nTrim * n * smooth(1.5, 5, age);
    }
    if (f > 0) {
      if (S && P.fCalm > 0) {
        const sl = S.slugs;
        let lo = 0,
          hi = sl.length - 1;
        while (hi - lo > 1) {
          const md = (lo + hi) >> 1;
          if (sl[md].t <= te) lo = md;
          else hi = md;
        }
        const u = clamp((te - sl[lo].t) / Math.max(1e-3, sl[hi].t - sl[lo].t));
        const ms = Math.max(0, mix(sl[lo].mass || 0, sl[hi].mass || 0, u)) * P.fCalm * f * smooth(0.5, 2.0, age);
        q[1] -= P.massUp * Math.min(q[3], 3.0) * 0.8 * ms * smooth(0.5, 2.5, age);
        q[3] *= Math.exp(-P.massW * ms);
      }
      const br = P.fRoot * f * smooth(0.15, 0.7, age) * (1 - smooth(1.2, 2.6, age));
      const hd_ = P.fHead * f * smooth(0.8, 2.2, age) * (1 - 0.6 * smooth(4, 8, age));
      q[1] -= 0.4 * hd_ * q[3];
      q[3] *= (1 + br) * (1 - hd_);
    }
    const y = V.young;
    if (y > 0) {
      const sw =
        P.ySwell * y * mix(1, P.yMid, V.mid) * smooth(0.03, 0.4, age) * (1 - smooth(0.4, 0.4 + 2 * P.ySwT, age));
      q[1] += 0.35 * sw * q[3] - mix(P.yLow, P.yLowM, V.mid) * y * Math.max(q[1] - V.y0, 0) * smooth(0.2, 1.5, age);
      q[3] *=
        (1 + sw) * (1 - P.yTrim * y * smooth(1.2, 3, age)) * Math.exp(P.yMass * y * smooth(0.6, 1.8, age) * y1(te));
      const op = V.front * (1 - V.mid) * y;
      if (op > 0) {
        const o = op * smooth(0.7, 3.0, age);
        q[3] *= (1 + P.yOpen * o) * Math.exp(P.yOpenV * o * (0.6 * y1(te + 31) + 0.6 * wide1(te)));
        q[1] += P.yOpenM * o * V.lift(te + 17) + 0.3 * P.yOpen * o * q[3];
      }
    }
    return q;
  };
  V.prog = (age, lk = 1) => {
    const tf = P.dDry * lk + 0.1 + P.dZ * V.z,
      ef = Math.min(P.dEnd * (0.5 + 0.5 * lk), P.life - 0.4) - 0.4;
    const tn = P.nDry * lk,
      en = Math.min(P.nEnd * (0.5 + 0.5 * lk), P.life - 0.4);
    const t0 = mix(tn, tf, V.k),
      end = mix(en, ef, V.k);
    return (age - t0) / Math.max(3, end - t0);
  };
  V.dry = (m, age, te, v = 0.6, lk = 1) => {
    const d = dry0(m, age, te, v, lk);
    if (on <= 0) return d;
    const w = Math.max(on * V.k, V.near);
    return mix(d, V.prog(age, lk) - 0.04 * (v - 0.6), w);
  };
  V.join = (st, age) =>
    on > 0 && V.k > 0 ? mix(st, Math.max(st, P.fStr), on * V.k * (1 - smooth(1.5, 3.0, age))) : st;
  V.youngSize = (h, age) =>
    V.young > 0
      ? (1 + (P.yHead - 1) * V.young) *
        Math.pow(clamp(h.size / (h.sub ? 0.62 : 1.05), 0.6, 1.4), (P.ySize - 1) * V.young * (h.gen ? 1 : 0.7))
      : 1;
  V.room = () => room0() + 0.15 * on * V.k;
  return V;
}
export const dspCommon = (K, NS) => `
fn dNear() -> f32 { return saturate(${K.dK}) * mix(${K.nNear}, 1.0, pu.anchor.y) * (1.0 - pu.anchor.w); }
fn dFar() -> f32 { return saturate(${K.dK}) * pu.anchor.w; }
fn dAll() -> f32 { return saturate(dNear() + dFar()); }
// near views with the sun behind the viewer
fn dFront() -> f32 { return pu.dsp[3].z * saturate(pu.dsp[0].z); }
// how far ageing billows have given their opacity back to the volume
fn dRelAt(u: f32) -> f32 { return ${K.kRel} * pu.dsp[6].z * smoothstep(pu.dsp[4].z, pu.dsp[5].z, flowAt(u).w - 0.35 * dAt(u).x); }
fn dEdge() -> f32 { return saturate(${K.dK}) * mix(max(${K.eK}, ${K.kRelE} * dFront()), 1.0, pu.anchor.y) * (1.0 - pu.anchor.w); }
fn dYoung() -> f32 { return pu.dsp[0].y; }
// per stretch, fixed at emission: x survival; y: strength of the young-body reshaping; w: progress of dispersal
fn dAt(u: f32) -> vec4f { let f = clamp(u * ${NS}.0 - 0.5, 0.0, ${NS - 1}.001 - 0.002); let i = u32(f); return mix(pu.dsp[i], pu.dsp[i + 1u], f - f32(i)); }
// chart fixed to the carried air; the distant trail gives back most of the wind drift
fn dChart(w: vec3f, age: f32) -> vec3f {
  let u = max(age - 2.0, 0.0);
  return along(w - (windV() + vec3f(0.0, 0.5, 0.0)) * pu.o.w + windV() * (u * u / (u + 1.5) * pu.anchor.w));
}
// Direction billows are shaded from. With the sun behind the viewer it rakes across the view from above.
fn dRake(L: vec3f, V: vec3f, k: f32) -> vec3f {
  let a = dot(L, V);
  return normalize(L - V * a * 0.7 * k + vec3f(0.0, 0.7 * k, 0.0));
}
`;
export const dspFill = (K, NS) => `
fn dTap(q: vec3f, tile: f32, vox: f32, seed: f32) -> vec4f { return textureSampleLevel(shapeT, sRep, q / tile + rung(seed), max(log2(vox / tile * 128.0), 0.0)) - 0.5; }
// Irregular concentration field drawn out along the trail. x broad, y torn, z slow, w fibres. About unit deviation.
fn dField(c: vec3f, fz: f32, vox: f32, shear: f32, deep: f32) -> vec4f {
  let q = vec3f(c.x * shear + 0.2 * c.y, c.y * 1.1, c.z * deep) + 57.0;
  let q2 = vec3f(c.x * mix(shear, 1.0, 0.3) - 0.15 * c.y, c.y * 1.2, c.z * mix(deep, 1.0, 0.5)) + 13.0;
  // fixed scales; both only while the two treatments blend
  var A = vec4f(0.0); var B = vec4f(0.0);
  if (fz < 1.0) { A += (1.0 - fz) * dTap(q, 10.0, vox * 1.5, 91.0); B += (1.0 - fz) * dTap(q2, 5.0, vox * 1.2, 97.0); }
  if (fz > 0.0) { A += fz * dTap(q, 16.0, vox * 1.5, 91.0); B += fz * dTap(q2, 8.0, vox * 1.2, 97.0); }
  let nrm = 3.46 * inverseSqrt(fz * fz + (1.0 - fz) * (1.0 - fz));
  A *= nrm; B *= nrm;
  // long fibres along the trail
  let Fb = dTap(vec3f(c.x * 0.3 + 0.1 * c.y, c.y + 0.6 * A.w, c.z * 0.6) + 31.0, 12.0, vox * 2.0, 103.0) * 3.46;
  return vec4f((0.8 * A.x + 0.6 * A.y + 0.45 * B.x + 0.35 * B.y) / 1.15, (0.8 * B.y + 0.6 * A.y + 0.45 * B.z) / 1.1, A.w, (0.8 * Fb.x + 0.6 * Fb.y));
}
`;
export const dspLight = (K, NS) => `
// x: facing of the dominant head toward L (-1..1), y: crease where two heads meet, z: presence
fn dForm(l: vec3f, u: f32, L: vec3f) -> vec3f {
  let hr = pu.hrange[u32(clamp(u * ${NS}.0, 0.0, ${NS - 1}.0))];
  let i0 = u32(hr.x); let cnt = min(u32(hr.y), 20u);
  var acc = 0.0; var sec = 0.0; var n = vec3f(0.0); var ws = 1e-6;
  for (var i = 0u; i < 20u; i++) {
    if (i >= cnt) { break; }
    let c = pu.heads[(i0 + i) * 2u]; let a = pu.heads[(i0 + i) * 2u + 1u];
    let r = (l - c.xyz) / c.w;
    let q = vec3f(r.x / a.w, r.y, r.z);
    let dd = dot(q, q); if (dd > 3.0) { continue; }
    let v = exp(-1.6 * dd) * a.x * (1.0 - smoothstep(2.0, 3.0, dd));
    sec = max(sec, min(acc, v)); acc = max(acc, v);
    let w = v * v * v * v;
    n += w * q / max(sqrt(dd), 0.35); ws += w;
  }
  n /= ws;
  return vec3f(dot(n, L), saturate(sec / max(acc, 0.05)) * smoothstep(0.08, 0.4, sec), smoothstep(0.03, 0.3, acc));
}
`;
