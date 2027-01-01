import { VISTA } from '../reef/monument/vista.js';
import { mediumAt, resolve, follow } from './shared-medium.js';

import { sensorDecoder } from './optics.js';

export const COLOR_SETTINGS = {
  balance: 0.97,
  balanceFar: 0.35,
  reach: 10.4,
  redFade: 1.0,
  castCap: 14,
  neutral: [0.96, 1.0, 0.94],
  olive: 0.8,
  depthFollow: 0.25,
  sunWarmth: 0.2,
  shadeCool: 0.04,
  underCool: 0.25,
  keyAdapt: 0.47,
  vibrance: 0.45,
  spread: 1.6,
  satMax: 1.9,
  satFar: 0.4,
  moss: 0.45,
  rose: 0.25,
  guard: 0.8,
  dehaze: 0.272,
  veilNeutral: 0.55,
  clarity: 0.15,
  farMerge: 0.8,
  water: [0.03, 0.6, 1.0],
  waterUp: [0.13, 0.6, 1.0],
  waterDown: [0.018, 0.52, 1.0],
  waterSun: [0.14, 0.62, 1.0],
  waterAway: [0.02, 0.55, 1.0],
  waterDir: 0.76,
  waterSpread: 0.1,
  waterDepth: 0.4,
  waterSat: 1.16,
  waterGain: 1.18,
  waterContrast: 0.004,
  shaftWarm: 0.3,
  shaftLevel: 0.42,
  calNear: 6,
  calFar: 17.3,
  hazeScale: 1.02,
  surfContrast: 0.258,
  surfContrastFar: -0.31,
  surfGain: 0.96,
  surfGainFar: 1.13,
  surfChroma: 1.04,
  surfChromaFar: 1.0,
  tintNear: [0.98, 1.01, 0.98],
  tintFar: [0.87, 1, 1.13],
  warmKeep: 0.7,
  goldKeep: 0.95,
  warmFar: 0.3,
  warmReach: 8.0,
  settle: 35.0,
  hiWash: 0.0,
  mergeAt: 1.15,
  mergeSpan: 35,
  surfRoll: 0.0,
  waterSide: 0.0,
  fallSteep: 2.0,
  skyKnee: 0.35,
  skyRoom: 0.42,
  skyPull: 0.4,
  skyTint: [0.22, 0.62, 1.0],
  soften: 0.35,
  softenStart: 8,
  softenSpan: 20,
  softenRadius: 3.0,
  localKeep: 0.5,
  localWater: 1.0,
  highChroma: 0.45,
  farSoft: 0.3,
  farSoftAt: [14, 36],
  farSoftR: 5,
  farLocal: 0.6,
  glow: 0.42,
  glowWidth: 0.2,
  glowDrop: 0.3,
  glowFrom: 0.25,
  glowCap: 0.7,
  bodyLevel: 1.7,
  bodyLow: 0.5,
  bodyHigh: 5.0,
  bodyGain: 1.0,
  bodySun: 0.8,
  bodyHue: 0.34,
  bodyFill: 0.6,
  glareVeil: 0,
  glareHue: 0.2,
  glareKeep: 0.9,
  bodyForm: 1.1,
  bodyAway: 1.05,
  shaftKeep: 0.8,
  downSunArc: [65, 110],
  downSunMix: 0,
  downSun: {
    waterContrast: 0.1,
    hazeScale: 0.92,
    surfContrastFar: -0.2,
    surfGainFar: 1.0,
    surfGain: 0.97,
    warmKeep: 0.6,
    neutral: [0.92, 1.0, 0.9],
    keyAdapt: 0.4,
    calFar: 20,
    mergeAt: 1.2,
    settle: 42,
    soften: 0.12,
    localKeep: 0.8,
    local: 0.22,
  },
  gamut: 0.85,
  exposure: 0.207,
  contrast: 1.87,
  toe: 0.0,
  shade: 0.05,
  shadeNear: 0.3,
  shoulder: 1.0,
  purity: 0.45,
  saturation: 1.08,
  shadowTint: [-0.008, -0.002, 0.014],
  highTint: [0.014, 0.004, -0.014],
  local: 0.2,
  vignette: 0.28,
  bloom: 0.06,
  grain: 0.006,
};

export const COLOR_RANGES = {
  balance: [0.6, 1],
  balanceFar: [0, 0.8],
  reach: [3, 24],
  redFade: [0.6, 1.8],
  castCap: [6, 30],
  olive: [-0.5, 1],
  depthFollow: [0, 1],
  sunWarmth: [-0.2, 0.5],
  shadeCool: [-0.2, 0.6],
  underCool: [0, 0.8],
  keyAdapt: [0, 1.2],
  vibrance: [0, 0.8],
  spread: [0, 3],
  moss: [0, 2],
  rose: [0, 2],
  guard: [0, 1],
  shaftWarm: [0, 1],
  satMax: [0.8, 3],
  satFar: [0.2, 1.5],
  dehaze: [0, 0.6],
  veilNeutral: [0, 0.8],
  clarity: [-0.2, 0.4],
  farMerge: [0, 1],
  waterDir: [0, 1],
  waterSpread: [0, 1.5],
  waterDepth: [0, 1.5],
  waterSat: [0.6, 1.4],
  waterGain: [0.7, 1.4],
  waterContrast: [-0.2, 0.5],
  exposure: [-1, 1],
  contrast: [1.3, 2.4],
  toe: [-0.5, 0.5],
  shoulder: [0.7, 1.5],
  purity: [0, 1],
  saturation: [0.8, 1.3],
  local: [0, 0.5],
  vignette: [0, 0.6],
  bloom: [0, 0.15],
  grain: [0, 0.02],
  calNear: [2, 12],
  calFar: [12, 50],
  hazeScale: [0.5, 3],
  surfContrast: [-0.4, 0.4],
  surfContrastFar: [-0.7, 0.3],
  surfGain: [0.6, 1.6],
  surfGainFar: [0.5, 2.5],
  surfChroma: [0.3, 1.8],
  surfChromaFar: [0.2, 1.8],
  warmKeep: [0, 1.3],
  goldKeep: [0, 1.5],
  hiWash: [0, 0.9],
  mergeAt: [0.3, 2],
  mergeSpan: [5, 60],
  fallSteep: [1, 6],
  warmFar: [0, 1],
  warmReach: [3, 25],
  settle: [20, 200],
  skyKnee: [0.15, 20],
  skyRoom: [0.2, 1],
  skyPull: [0, 1],
  soften: [0, 1],
  softenStart: [2, 25],
  localKeep: [0, 1.2],
  localWater: [0, 1.2],
  highChroma: [0, 1],
  bodyLevel: [0.3, 50],
  bodyLow: [0.15, 50],
  bodyHigh: [0.5, 50],
  bodyGain: [0.3, 1.5],
  bodySun: [0.4, 1.5],
  surfRoll: [0, 2],
  waterSide: [-0.5, 1.5],
  shaftLevel: [0, 1.2],
  gamut: [0.6, 0.98],
};

export const COL_T = 32,
  COL_FAR = 100,
  COL_P = 16;
const CAL_T = COL_P + 2 * COL_T,
  CAL_P = CAL_T + COL_T;

export const CAL_X = CAL_P + 6,
  CAL_XN = 18,
  FISH_T = CAL_X + CAL_XN - COL_P;
export const COLOR_SLOTS = COL_P + FISH_T + 3 * COL_T;
export const CAL_HAZE = `W.col[${CAL_P}].w`;
export const CAL_BODY = CAL_P + 1;
const CAL_GLARE = CAL_P + 5;

const LW = 'vec3f(0.2126, 0.7152, 0.0722)';

export const COLOR_WGSL = `
//
//
fn wColDepth(z: f32) -> vec3f { return exp2(W.col[0].xyz * clamp(z - W.col[0].w, -8.0, 12.0)); }
fn wColSun(c: vec3f, z: f32) -> vec3f { return dot(c, ${LW}) * W.col[1].xyz * wColDepth(z); }
fn wColAmb(c: vec3f, z: f32, ny: f32) -> vec3f {
  return dot(c, ${LW}) * mix(W.col[3].xyz, W.col[2].xyz, smoothstep(-0.7, 0.4, ny)) * wColDepth(z);
}
fn wColIdx(r: f32) -> f32 { return sqrt(clamp(r / ${COL_FAR}.0, 0.0, 1.0)) * ${(COL_T - 1).toFixed(1)}; }
fn wColTab(i: i32, f: f32, o: i32) -> vec4f { return mix(W.col[o + i], W.col[o + i + 1], f); }
fn wColGain(r: f32) -> vec3f {
  let x = wColIdx(r); let i = i32(min(floor(x), ${(COL_T - 2).toFixed(1)}));
  return wColTab(i, x - f32(i), ${COL_P}).rgb;
}
//
fn wColChroma(src: vec3f, w: f32, cap: f32, ck: f32, wkf: f32) -> vec3f {
  let q = max(src * W.col[4].xyz, vec3f(1e-5));
  let g = max(q.g, 0.04 * max(q.r, q.b));
  var u = log2(q.rb / g);
  //
  let m = vec2f(0.5, -0.62);
  let d = u - m;
  let memb = exp(-dot(d, d) * 1.6) * w;
  let ax = vec2f(0.62, -0.78);
  let along = dot(d, ax); let across = d - ax * along;
  let side = dot(d, vec2f(0.78, 0.62));
  let gainX = W.col[5].y * select(W.col[2].w, W.col[3].w, side > 0.0);
  //
  let dx = across * select(vec2f(0.45, 1.1), vec2f(1.0), side > 0.0);
  u += (dx * gainX + ax * along * 0.35 * W.col[5].y) * memb;
  //
  let wk = W.col[${CAL_P}];
  let kp = mix(wk.x, wk.y, saturate(-u.y / max(u.x, 1e-3)));
  u.x = min(u.x, 0.0) + max(u.x, 0.0) * kp * wkf;
  //
  u.y = max(u.y, 0.0) + min(u.y, 0.0) * mix(1.0, wkf, 0.6);
  let n = length(u);
  let e = n * (1.0 + W.col[5].x * w / (1.0 + 3.0 * n * n));
  let q2 = (e * e) / (cap * cap);
  let k = ck * e / max(n, 1e-4) * inverseSqrt(sqrt(1.0 + q2 * q2));
  let o = vec3f(exp2(u.x * k), 1.0, exp2(u.y * k)) * W.col[6].xyz;
  return o * (dot(src, ${LW}) / max(dot(o, ${LW}), 1e-6));
}
//
//
//
fn wColVeilK(L: vec3f, k: f32) -> vec3f { return mix(L, W.col[${CAL_X + 6}].rgb * max(dot(L, ${LW}), 1e-6), k); }
fn wColFinish(src: vec3f, L: vec4f, r: f32) -> vec3f { return wColFinishAt(src, L, r, 0); }
fn wColFinishAt(src0: vec3f, L: vec4f, r: f32, t: i32) -> vec3f {
  let src = max(src0, vec3f(0.0));
  let sl = max(dot(src, ${LW}), 1e-4);
  let x = wColIdx(r); let i = i32(min(floor(x), ${(COL_T - 2).toFixed(1)})); let f = x - f32(i);
  let G = wColTab(i, f, t + ${COL_P});        //
  let H = wColTab(i, f, t + ${COL_P + COL_T}); //
  let K = wColTab(i, f, t + ${CAL_T});        //
  let Q = W.col[${CAL_X}]; let Q2 = W.col[${CAL_X + 1}]; let Q3 = W.col[${CAL_X + 2}];
  //
  let st = log2(sl * W.col[5].w);
  let hi = max(st - Q.y, 0.0); let lo = max(Q3.y - st, 0.0);
  let lift = Q3.x * lo * lo / (lo + 1.0);
  let tone = select(1.0, 0.0, t > 0);
  let g = K.y * exp2(tone * (clamp(K.x * (st + 0.678), -2.0, 2.0) - Q.x * hi * hi / (hi + 1.0) + 5.0 * lift / (5.0 + lift)));
  //
  let key = clamp(st * 0.4, -1.0, 1.0);
  var n = wColChroma(src, G.w, H.w, K.z, K.w) * G.rgb * g * exp2(W.col[7].xyz * (key * (0.4 + G.w)));
  let vl = max(dot(L.rgb, ${LW}), 1e-6);
  let nl = max(dot(n, ${LW}), 1e-6);
  //
  let u = log2(max(n / nl, vec3f(0.02)));
  let w0 = 0.5 * (u.x + u.y) - u.z;
  let ew = max(w0 - Q2.x, 0.0);
  let sw = mix(1.0, saturate((Q2.x + ew / (1.0 + ew / Q2.y) + 0.6) / max(w0 + 0.6, 1e-3)), Q2.z);
  let ua = vec3f(-0.3, 0.0, 0.3);
  let E = exp2(ua + (u - ua) * sw);
  n = E * (nl / max(dot(E, ${LW}), 1e-6));
  n = mix(n, mix(vec3f(vl), L.rgb, Q3.z) * (nl / vl), H.z);
  var o = max(n + wColVeilK(L.rgb, H.y) * H.x, vec3f(0.0));
  //
  let ol = max(dot(o, ${LW}), 1e-6);
  let cool = smoothstep(-0.8, -2.2, log2(max(0.5 * (o.r + o.g), 1e-6) / max(o.b, 1e-6))) * smoothstep(Q2.w - 1.0, Q2.w + 1.5, st);
  o = mix(o, vec3f(ol), Q3.w * cool * (1.0 - smoothstep(40.0, 80.0, r)));
  //
  let mg = max(min(o.r, o.b) - o.g, 0.0) * W.col[4].w;
  o.r -= 0.6 * mg; o.g += 0.25 * mg;
  return o;
}
`;

export const GLARE_WGSL = `
fn wBodyGain(r: f32) -> vec3f { return wColGain(r); }
fn wBodyFinish(src: vec3f, L: vec4f, r: f32) -> vec3f { return wColFinish(src, L, r); }
fn wGlareK() -> vec4f { return W.col[${CAL_GLARE}]; }
//
fn wGlare(v: vec3f, r: f32) -> f32 {
  return smoothstep(0.76, 0.95, dot(v, W.sunDirW.xyz)) * (1.0 - smoothstep(20.0, 40.0, r));
}
//
fn wAway(v: vec3f) -> f32 {
  return smoothstep(0.0, -0.6, dot(normalize(v.xz + vec2f(1e-5, 0.0)), normalize(W.sunDirW.xz + vec2f(1e-5, 0.0))));
}
//
//
fn wShaftOver(fin: vec3f, S: vec3f, veil: vec3f, keep: f32) -> vec3f {
  let sl = dot(S, ${LW});
  if (sl >= 0.0 || keep <= 0.0) { return fin + S; }
  let vl = max(dot(veil, ${LW}), 1e-6);
  return fin + mix(S, veil * (max(sl, -0.8 * vl) / vl), keep);
}
// The water every surface shares: reef, fish, and bodies lit by the scene (// BODY_SHARED).
fn wSharedOver(src: vec3f, L: vec4f, S: vec3f, v: vec3f, r: f32) -> vec3f {
  let x = wColIdx(r); let i = i32(min(floor(x), ${(COL_T - 2).toFixed(1)}));
  let H = wColTab(i, x - f32(i), ${COL_P + COL_T});
  return wShaftOver(wColFinish(src, L, r), S, wColVeilK(L.rgb, H.y) * H.x, W.col[${CAL_X + 5}].y);
}
fn wBodyOver(src: vec3f, L: vec4f, S: vec3f, v: vec3f, r: f32) -> vec3f { return wSharedOver(src, L, S, v, r); }
`;

const KNEE_WGSL = `
fn wColKnee(l: f32) -> f32 {
  let K = W.col[${CAL_P + 3}];
  let ex = max(log2(max(l, 1e-6) / K.w), 0.0);
  return exp2(-(1.0 - K.x) * ex * ex / (ex + 1.0));
}
//
fn wGlow(v: vec3f) -> f32 {
  let G = W.col[${CAL_X + 9}]; let a = W.col[${CAL_P + 3}].yz;
  let ax = vec3f(a.x, sqrt(max(1.0 - dot(a, a), 0.0)), a.y);
  return exp(-max(1.0 - dot(v, ax), 0.0) / G.y) * smoothstep(G.z, G.z + 0.35, v.y);
}
fn wGlowOn(c: vec3f, g: f32) -> vec3f {
  let G = W.col[${CAL_X + 9}];
  let q = dot(c, ${LW}) / G.w;
  return c * exp2(G.x * g / (1.0 + q * q));
}
`;
export const SKY_WGSL =
  KNEE_WGSL +
  `
//
fn wColSky(sky: vec3f, veil: vec3f, v: vec3f) -> vec3f {
  let s = max(sky, vec3f(0.0));
  let l = dot(s, ${LW}); let vl = dot(veil, ${LW});
  let T = W.col[${CAL_P + 4}];
  let k = max((l + vl) * wColKnee(l + vl) - vl, 0.25 * l * wColKnee(l)) / max(l, 1e-6);
  let o = mix(s, T.rgb * l, T.w) * min(k, 1.0);
  let tot = o + veil;
  return o * (dot(wGlowOn(tot, wGlow(v)), ${LW}) / max(dot(tot, ${LW}), 1e-6));
}
`;

export const COLOR_VEIL_WGSL =
  KNEE_WGSL +
  `
fn wColVeil(Lb: vec4f, o: vec3f, v: vec3f, r: f32) -> vec3f {
  let c = max(vec3f(dot(W.col[8], Lb), dot(W.col[9], Lb), dot(W.col[10], Lb)), vec3f(1e-7));
  let l = dot(c, ${LW});
  //
  var u = clamp(log2(c.rb / c.g) - W.col[11].xy, vec2f(-1.0), vec2f(1.0)) * W.col[12].z;
  //
  let kc = max(W.cEff.z - W.Kd.z * v.y, 0.03);
  let zc = wDepth(o) - v.y * min(1.0 / kc, r * 0.5);
  let dz = clamp((zc - W.col[0].w) / 8.0, -1.0, 1.5);
  u += vec2f(-0.5, 0.35) * dz * W.col[12].w;
  let up = smoothstep(0.0, 0.75, v.y);
  let dn = smoothstep(0.0, 0.7, -v.y);
  let s = dot(v, W.sunDirW.xyz);
  let fwd = smoothstep(0.2, 0.97, s);
  let awy = smoothstep(0.5, -0.4, s);
  let wdir = W.col[13].z;
  let hue = W.col[11].zw + ((W.col[12].xy - W.col[11].zw) * up + (W.col[13].xy - W.col[11].zw) * dn
    + (W.col[14].xy - W.col[11].zw) * fwd + (W.col[14].zw - W.col[11].zw) * awy) * wdir + u;
  let hs = hue * W.col[15].x;
  let h = vec3f(exp2(hs.x), 1.0, exp2(hs.y));
  let hz = dot(normalize(v.xz + 1e-5), normalize(W.sunDirW.xz + 1e-5));
  let grad = exp2(W.col[15].y * clamp(v.y * 2.0, -1.0, 1.0) + W.col[15].z * (1.0 - smoothstep(-0.6, 0.9, hz)));
  let lv = l * grad * W.col[13].w;
  //
  let climb = smoothstep(0.25, 0.95, r * max(v.y, 0.0) / max(wDepth(o), 1.0));
  return wGlowOn(h * (lv * wColKnee(lv) / dot(h, ${LW})), wGlow(v) * climb);
}
`;

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const unit = (c) => {
  const l = Math.max(lum(c), 1e-9);
  return c.map((v) => v / l);
};
const lc = (c) => [Math.log2(Math.max(c[0], 1e-4) / c[1]), Math.log2(Math.max(c[2], 1e-4) / c[1])];
const sm = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
const mv = (M, b) => M.map((r) => r[0] * b[0] + r[1] * b[1] + r[2] * b[2] + r[3] * b[3]);

const veilProbe = (w, co, sun, mu) =>
  w.Kd.map(
    (q, b) => ((w.b[b] * 0.006 * sun[b] + co.msWeight[b] * w.bb[b] * sun[b] * mu) * Math.exp(-q * 11)) / co.cEff[b],
  );
const warm = (s) => unit([2 ** (s / 2), 1, 2 ** (-s / 2)]);

export function createColor(ctx) {
  const { S, W, slot } = ctx;
  S.color = { ...structuredClone(COLOR_SETTINGS), ...(S.color || {}) };
  const L0 = {
    nearColor: [0.88, 1.5, 15],
    nearTint: [1.04, 1.0, 0.94, 0.85],
    veilTrim: [
      [1.0, 0.1, 0.14],
      [0.0, 1.0, 0.4],
      [0.0, 0.05, 0.8],
    ],
    redFloor: 0.45,
  };
  const ratio = (a, b) => (b ? a / b : 1);
  let floorAdd = 0;
  const put = (i, a) => {
    for (let k = 0; k < 4; k++) W[(slot + i) * 4 + k] = a[k] ?? 0;
  };
  const putAbs = (i, a) => {
    for (let k = 0; k < 4; k++) W[i * 4 + k] = a[k] ?? 0;
  };
  let key = '',
    live = S.color;
  function arc(C) {
    const f = ctx.viewDir?.(),
      D = C.downSun;
    if (!f || !D) return C;
    const [x, , z] = f,
      n = Math.hypot(x, z) * Math.hypot(ctx.sunW[0], ctx.sunW[2]);
    if (n < 1e-6) return C;
    const az = (Math.acos(Math.min(Math.max((x * ctx.sunW[0] + z * ctx.sunW[2]) / n, -1), 1)) * 180) / Math.PI;
    const t = sm(C.downSunArc[0], C.downSunArc[1], az) * C.downSunMix;
    if (t <= 0) return C;
    const o = { ...C };
    for (const k in D) {
      const b = COLOR_SETTINGS[k],
        sh = (v, i) => v + t * (i === undefined ? D[k] - b : D[k][i] - b[i]);
      o[k] = Array.isArray(b) ? C[k].map((v, i) => sh(v, i)) : sh(C[k]);
    }
    return o;
  }
  function update() {
    const { water, co, sunW } = ctx;
    const get = (s) => Array.from(W.subarray(s * 4, s * 4 + 4));
    const sun = get(ctx.sunSlot),
      sky = get(ctx.skySlot);
    const O = resolve(S.vista || VISTA);
    let C = (live = follow(O, arc(S.color)));
    const kNear = ratio(S.nearColor[0], L0.nearColor[0]),
      kReach = ratio(S.nearColor[2], L0.nearColor[2]);
    const kTint = [0, 1, 2].map((i) => ratio(S.nearTint[i], L0.nearTint[i]));
    const liveV = [0, 1, 2].map((i) => get(ctx.veilSlot + i));
    const cam = [0, 1, 2].map((i) => get(ctx.camSlot + i));
    const oldV = L0.veilTrim.map((t) =>
      [0, 1, 2, 3].map((c) => t[0] * cam[0][c] + t[1] * cam[1][c] + t[2] * cam[2][c]),
    );
    const same = S.veilTrim.every((r, i) => r.every((v, j) => v === L0.veilTrim[i][j]));
    let kHue = 0,
      kLum = 1;
    if (!same) {
      const probe = veilProbe(water, co, sun, sunW[1]);
      const a = mv(oldV, probe).map((v) => Math.max(v, 1e-5)),
        b = mv(liveV, probe).map((v) => Math.max(v, 1e-5));
      kHue = Math.log2(b[1] / b[2] / (a[1] / a[2]));
      kLum = lum(b) / lum(a);
    }
    const kRed = floorAdd + (S.redFloor - L0.redFloor);
    if (kNear !== 1 || kReach !== 1 || !same || kRed !== 0 || kTint.some((v) => v !== 1)) {
      const left = (a) => Math.max(0, 1 - (1 - a) / Math.max(kNear, 0.1) ** 2);
      const hue = (c) => [Math.max(c[0] * 2 ** (kRed * 4), 0.01), c[1], c[2] * 2 ** -kHue];
      C = {
        ...C,
        balance: left(C.balance),
        balanceFar: left(C.balanceFar),
        reach: C.reach * kReach,
        waterGain: C.waterGain * kLum,
        neutral: C.neutral.map((v, i) => v * kTint[i]),
      };
      for (const n of ['water', 'waterUp', 'waterDown', 'waterSun', 'waterAway']) C[n] = hue(C[n]);
    }
    const zc = Math.min(Math.max(-ctx.camDepth(), 5), 14);
    const zref = Math.round((11 + (zc - 11) * 0.6) * 50) / 50;
    const k = JSON.stringify(C) + JSON.stringify(O) + sun + zref + S.clear + S.sunGain;
    if (k === key) {
      writeVeil();
      return;
    }
    key = k;
    const dec = sensorDecoder(0.85);
    const d0 = mv(dec, [1, 1, 1, 1]);
    const cast = (tau) => {
      let c = mv(
        dec,
        tau.map((t) => Math.exp(-t)),
      ).map((v, i) => Math.max(v, 1e-4) / d0[i]);
      const mid = Math.sqrt(c[0] * c[2]);
      const ex = Math.max(Math.log(c[1] / mid), 0) * 0.5;
      c = [c[0] * Math.exp(ex * C.olive), c[1] * Math.exp(-ex * C.olive), c[2]];
      return unit(c);
    };
    const N = unit(C.neutral);
    const Kd = water.Kd,
      B = water.betaD;
    const sunT = warm(C.sunWarmth),
      ambT = warm(-C.shadeCool),
      undT = warm(-C.shadeCool - C.underCool);
    const mean = unit(sunT.map((v, i) => 0.55 * v + 0.45 * ambT[i]));
    const c1 = cast(Kd.map((q) => q * 4)),
      c2 = cast(Kd.map((q) => q * 8));
    put(0, [...c2.map((v, i) => (Math.log2(v / c1[i]) / 4) * C.depthFollow * 0.6), zref]);
    put(1, sunT);
    put(2, [...ambT, C.moss]);
    put(3, [...undT, C.rose]);
    put(4, [...mean.map((v) => 1 / v), C.guard]);
    put(6, mean);
    const Esun = get(ctx.tab + Math.round(zref / ctx.tabStep));
    const piv = (lum(Esun) * 0.2 * 0.55) / Math.PI;
    put(5, [C.vibrance, C.spread, C.surfRoll, 1 / Math.max(piv, 1e-3)]);
    const cf = cast(Kd.map((q) => q * 6));
    put(7, [...cf.map((v) => -Math.log2(v) * 0.5 * C.keyAdapt), 0]);
    const pathAt = (r) => r - S.clear[0] * r * Math.exp(-r / S.clear[1]);
    const env = {
      B,
      Kd,
      cEff: co.cEff[2],
      cast,
      neutral: unit(N.map((v, j) => v * unit(C.tintNear)[j])),
      baked: (r) => pathAt(r) * Math.max(C.hazeScale, 0.2),
    };
    const O1 = resolve(O);
    for (let i = 0; i < COL_T; i++) {
      const r = COL_FAR * (i / (COL_T - 1)) ** 2;
      for (const [t, M] of [
        [0, mediumAt(O1, r, env, false, true)],
        [FISH_T, mediumAt(O1, r, env, true, true)],
      ]) {
        put(t + COL_P + i, [...M.T, M.a]);
        put(t + COL_P + COL_T + i, [M.veil, M.neutral, M.merge, (M.cap * C.satMax) / 1.9]);
        put(t + CAL_T + i, [t ? M.keep : M.con, M.gain, M.chroma, M.warm]);
      }
    }
    put(CAL_X, [O.roll, O.rollAt, O.formFar, 0]);
    put(CAL_X + 1, [O.gold, Math.max(O.goldRoom, 0.01), O.goldOn, O.calmAt]);
    put(CAL_X + 2, [O.lift, O.liftAt, O.mergeSat, O.calm]);
    put(CAL_X + 3, [O.fishSky, O.fishCon, O.fishApart, 0]);
    put(CAL_X + 4, [O.fishVeil, 0, O.fishMax, 0]);
    put(CAL_X + 7, [O.roamLow, O.roamMax, O.roamOpen, 0]);
    put(CAL_X + 6, [...unit([1 - O.vLean, 1 + 0.25 * O.vLean, 1 + 0.5 * O.vLean]), 0]);
    put(CAL_X + 5, [0, C.shaftKeep, C.bodyForm, C.bodyAway]);
    put(CAL_X + 9, [C.glow, Math.max(C.glowWidth, 0.01), C.glowFrom, Math.max(C.glowCap, 0.01)]);
    put(CAL_X + 12, [O.formH, O.formY, O.formCone, O.formConeAt]);
    put(CAL_X + 13, [O.formGain, Math.max(O.formLift, 0.01), Math.max(O.formSink, 0.01), O.formOn]);
    {
      const h = Math.hypot(sunW[0], sunW[2]) || 1,
        th = Math.acos(Math.min(Math.max(sunW[1], 0), 1)) + C.glowDrop;
      put(CAL_P + 3, [
        C.skyRoom,
        (Math.sin(th) * sunW[0]) / h,
        (Math.sin(th) * sunW[2]) / h,
        Math.max(C.skyKnee, 0.02),
      ]);
    }
    put(CAL_P, [C.warmKeep, C.goldKeep, C.hiWash, Math.max(C.hazeScale, 0.2)]);
    put(CAL_BODY, [C.bodyLevel, C.bodyLow, C.bodyHigh, C.bodyGain]);
    put(CAL_BODY + 1, [C.bodySun, C.bodyFill, C.bodyHue, 0]);
    put(CAL_GLARE, [C.glareVeil, 0, C.glareHue, C.glareKeep]);
    put(CAL_P + 4, [...unit(C.skyTint), C.skyPull]);
    const mu = sunW[1];
    const hg = (c, g) => (1 - g * g) / (4 * Math.PI * Math.max(1 + g * g - 2 * g * c, 1e-6) ** 1.5);
    let p = S.veilForward * 0.4563 * hg(0, 0.9883) + 0.5415 * hg(0, 0.8775) + 0.0022 * hg(0, -0.5801);
    p = p / (1 + p / S.veilCap);
    const ref = Kd.map((q, b) => {
      const att = Math.exp(-q * zref);
      const s1 = water.b[b] * p * sun[b] * att;
      const s2 = co.msWeight[b] * water.bb[b] * (sun[b] * mu + sky[b]) * att;
      const s3 = water.b[b] * sky[b] * 0.0076 * Math.exp(-q * 1.15 * zref);
      return (s1 + s2 + s3) / co.cEff[b] + 1e-9;
    });
    const old = mv(oldV, ref).map((v) => Math.max(v, 0));
    const Lref = lum(old);
    const vd = sensorDecoder(1);
    const rawc = mv(vd, ref),
      s = Lref / lum(rawc);
    const VA = vd.map((r) => r.map((v) => v * s));
    VA.forEach((r, i) => put(8 + i, r));
    put(11, [...lc(rawc), ...lc(C.water)]);
    put(12, [...lc(C.waterUp), C.waterSpread, C.waterDepth]);
    put(13, [...lc(C.waterDown), C.waterDir, C.waterGain]);
    put(14, [...lc(C.waterSun), ...lc(C.waterAway)]);
    put(15, [C.waterSat, C.waterContrast, C.waterSide, 0]);
    const w0 = unit(C.water),
      w1 = unit(C.waterSun);
    const st = unit(w0.map((v, i) => v + (w1[i] - v) * C.shaftWarm));
    V = vd.map((r, i) => r.map((v) => ((v * st[i] * Lref) / rawc[i]) * C.waterGain * C.shaftLevel));
    Vinv = [0, 1, 2, 3].map((b) =>
      [0, 1, 2].map((i) => {
        const nrm = V.reduce((acc, row) => acc + row[b] * row[b], 0);
        return V[i][b] / Math.max(nrm, 1e-9);
      }),
    );
    const tot = [0, 1, 2, 3].map((b) =>
      Vinv[b].reduce((acc, v, i) => acc + v * st[i] * Lref * C.waterGain * C.shaftLevel, 0),
    );
    Vinv = Vinv.map((r, b) => r.map((v) => (v * ref[b]) / Math.max(tot[b], 1e-9)));
    writeVeil();
  }
  let V, Vinv;
  function writeVeil() {
    V.forEach((r, i) => putAbs(ctx.veilSlot + i, r));
    Vinv.forEach((r, i) => putAbs(ctx.veilInvSlot + i, r));
  }
  const look = [
    {
      owner: 'lighting',
      name: 'redFloor',
      about: 'red in the water body (added); lower is purer',
      min: -0.2,
      max: 0.2,
      default: 0,
      log: false,
      set: (v) => {
        floorAdd = v;
      },
      reset: () => {
        floorAdd = 0;
      },
    },
  ];
  const rel = (name, key, about, min, max, add = false, lo = -9, hi = 9) => {
    const b = S.color[key],
      mid = add ? 0 : 1;
    const set = (v) => {
      S.color[key] = v === mid ? b : Math.min(hi, Math.max(lo, add ? b + v : b * v));
    };
    look.push({
      owner: 'lighting',
      name,
      about,
      min,
      max,
      default: mid,
      log: !add,
      set,
      reset: () => {
        S.color[key] = b;
      },
    });
  };
  rel('colOlive', 'olive', 'green removed from the remaining water cast (added)', -0.5, 0.5, true);
  rel('colSpread', 'spread', 'separation between reef hues (multiplier)', 0.4, 1.8);
  rel('colVibrance', 'vibrance', 'boost of muted colours on surfaces (added)', -0.4, 0.5, true, -0.5);
  rel('colSatMax', 'satMax', 'ceiling on surface chroma (multiplier)', 0.65, 1.5);
  rel('colKey', 'keyAdapt', 'extra correction on sunlit parts (added)', -0.6, 0.6, true);
  rel('colSun', 'sunWarmth', 'warmth of direct sun (added stops)', -0.3, 0.3, true);
  rel('colShade', 'shadeCool', 'coolness of ambient light (added stops)', -0.3, 0.4, true);
  rel('colWaterDir', 'waterDir', 'strength of directional water hues (multiplier)', 0.4, 1.5);
  rel('colWaterSat', 'waterSat', 'chroma of the water body (multiplier)', 0.75, 1.3);
  rel('colWaterGrad', 'waterContrast', 'vertical brightness gradient of the water (added)', -0.3, 0.4, true);
  rel('colLocal', 'local', 'broad local contrast (added)', -0.2, 0.3, true);
  rel('colShoulder', 'shoulder', 'highlight roll-off (multiplier)', 0.8, 1.3);
  rel('colWarm', 'warmKeep', 'red and magenta chroma kept on surfaces (added)', -0.4, 0.5, true, 0, 1.6);
  rel('colGold', 'goldKeep', 'yellow and orange chroma kept on surfaces (added)', -0.4, 0.5, true, 0, 1.6);
  rel('colSky', 'skyKnee', 'knee above which bright light through the surface is compressed (multiplier)', 0.6, 2);
  {
    const ks = ['bodyLevel', 'bodyLow', 'bodyHigh'],
      b = ks.map((k) => S.color[k]);
    look.push({
      owner: 'lighting',
      name: 'colBody',
      about: 'ceiling on the light leaving the mantas at every angle (multiplier)',
      min: 0.6,
      max: 1.8,
      default: 1,
      log: true,
      set: (v) =>
        ks.forEach((k, i) => {
          S.color[k] = b[i] * v;
        }),
      reset: () =>
        ks.forEach((k, i) => {
          S.color[k] = b[i];
        }),
    });
  }
  rel('colBodyForm', 'bodyForm', 'form across mantas seen with the sun behind the camera (added)', -1.1, 1, true, 0, 3);
  rel('colDepth', 'shade', 'depth of shade on surfaces (added)', -0.12, 0.3, true, -0.3, 0.8);
  rel('colGlow', 'glow', 'glow of the sun under the surface (added stops)', -0.5, 0.6, true, 0, 1.5);
  rel('colFarSoft', 'farSoft', 'softening of distant reef (added)', -0.4, 0.5, true, 0, 1);
  rel('colShafts', 'shaftLevel', 'strength of light shafts (multiplier)', 0.3, 2.2, false, 0, 3);
  return {
    update,
    look,
    ranges: COLOR_RANGES,
    get settings() {
      return S.color;
    },
    get live() {
      return live;
    },
  };
}
