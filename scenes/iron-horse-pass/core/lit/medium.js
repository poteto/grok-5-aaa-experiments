//
//
//
//
//
//
import { SUN_DIR } from '../../world/sun.js';
import * as LAYOUT from '../../layout.js';
import { fitAir, AIR_NA, AIR_EL } from './look-atmo.js';

export const MEDIUM = {
  haze: 0.00009,
  hazeH: 700, //
  //
  airDensity: 3.3,
  airMol: 0.06,
  airChroma: 1.45,
  airGain: 1.0,
  lowAir: 0.000008,
  lowH: 500,
  //
  //
  airG: 0.65,
  airBack: 0.25,
  airMS: 0.45,
  airK: 1.2,
  airHue: 1.0,
  airKnee: 1.6,
  //
  //
  airHueF: 0.52,
  airFallF: 0.5,
  airRef: 0.15,
  airDark: 1.0,
  airLocal: [1.0, 1.0, 1.0],
  airShadow: 0.55, //
  airNear: 1700,
  glowFar: 0.0, //
  mist: 0.0045,
  mistH: 40,
  mistHalf: 5600,
  mistN: 512,
  mistSeg: 22,
  mistCeil: 650,
  mistFloor: -700,
  shaft: 0.0018,
  shaftR: 620,
  shaftIn: 130,
  shaftTop: 45,
  shaftBot: -25,
  shaftMax: 220,
  shaftGain: 0.5,
  shaftExt: 0.15,
  g1: 0.4,
  g2: -0.2,
  w1: 0.7, //
  albedo: [0.95, 0.97, 1.0],
  mistSun: 0.85,
  mistAmb: 0.9,
};
//
export const SKY = {
  g: 0.56,
  skyLift: 0.04,
  skyCal: [0.88, 0.93, 1.0],
  mie: 1.3,
  scale: 14,
  fill: 1,
  glowWide: 0.07,
  skyGain: 0.93,
  skySat: 1.08,
  clearTint: [0.84, 1.08, 0.96],
  rose: 0.04,
  clouds: 0.3,
  cloudH: 4,
  cloudDepth: 1.2,
  cloudSigma: 14,
  cirrus: 0.4,
  seed: 7,
};
//
export const LOOK = {
  exposure: 1.4,
  bloom: 0.08,
  vignette: 0.26,
  white: [1.0, 1.0, 1.0],
  shade: [0.96, 1.0, 1.06],
  light: [1.0, 1.0, 1.0],
  sharpen: 0.3,
  grain: 0.011,
  curve: 0.1,
  lift: 0.1,
  sat: 1.06,
  rich: 0.08,
};

const skyOpt = (({ clouds, cloudH, cloudDepth, cloudSigma, cirrus, seed, ...r }) => r)(SKY);
const MOL = MEDIUM.airMol; //
//
const AIR_PATH = 4500;
const layerJS = (dy, t, d0, H) => {
  const b = (dy * t) / H;
  return Math.abs(b) < 1e-2 ? d0 * Math.exp(-0.5 * b) * t : Math.max(0, ((d0 * H) / dy) * (1 - Math.exp(-b)));
};
export const airODJS = (dy, t, beta) => {
  const e = t ** 4 / (t ** 3 + MEDIUM.airNear ** 3);
  return (
    layerJS(dy, e, beta * (1 - MOL), MEDIUM.hazeH) +
    layerJS(dy, e, beta * MOL, 8000) +
    layerJS(dy, e, MEDIUM.lowAir, MEDIUM.lowH)
  );
};
export const AIR = fitAir(SUN_DIR, skyOpt, {
  density: MEDIUM.airDensity,
  chroma: MEDIUM.airChroma,
  H: MEDIUM.hazeH,
  gain: MEDIUM.airGain,
  path: AIR_PATH / 1000,
  tau: (y, b) => airODJS(MEDIUM.airRef, AIR_PATH, b),
  local: {
    g: MEDIUM.airG,
    back: MEDIUM.airBack,
    ms: MEDIUM.airMS,
    k: MEDIUM.airK,
    hue: MEDIUM.airHue,
    knee: MEDIUM.airKnee,
    hueF: MEDIUM.airHueF,
    fallF: MEDIUM.airFallF,
  },
});
MEDIUM.haze = AIR.beta[1];
const DEEP0 = 1.2,
  DEEP1 = 4.0; //
//
export const airLitJS = (i, od) => {
  let w = Math.min(1, Math.max(0, (od - DEEP0) / (DEEP1 - DEEP0)));
  w = w * w * (3 - 2 * w);
  return AIR.local[i].map((v, k) => v * MEDIUM.airDark * MEDIUM.airLocal[k] * (1 - w) + AIR.tab[i][k] * w);
};

//
//
const f = (x) => x.toFixed(7),
  f4 = (x) => x.toFixed(4),
  v3 = (a) => `vec3f(${a.map(f4).join(',')})`;
const M_ = MEDIUM,
  sl = Math.hypot(SUN_DIR[0], SUN_DIR[2]) || 1;
const NT = AIR.tab.length;
//
const VEIL_C = (() => {
  const f = LAYOUT.trainFrontS || LAYOUT.frontS,
    D = LAYOUT.DURATION;
  if (!f || !D || !LAYOUT.trackPos) return { x: 0, y: 0, z: 0, r: M_.shaftR };
  const a = LAYOUT.trackPos(f(0)),
    b = LAYOUT.trackPos(f(D));
  return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2, r: M_.shaftR };
})();
//
const rowsOf = (fn, o = 0) =>
  AIR_EL.slice(1)
    .map((y, i) => {
      const m = `mix(${fn}(${i + o}, x), ${fn}(${i + 1 + o}, x), saturate((d.y - ${f(AIR_EL[i])}) / ${f(y - AIR_EL[i])}))`;
      return i < AIR_EL.length - 2 ? `if (d.y < ${f(y)}) { return ${m}; }` : `return ${m};`;
    })
    .join('\n  ');
export const MEDIUM_WGSL = /*wgsl*/ `
const PI = 3.14159265;
const HAZE_D = ${f(M_.haze)}; const HAZE_H = ${f(M_.hazeH)};
const MIST_D = ${f(M_.mist)}; const MIST_H = ${f(M_.mistH)}; const MIST_HALF = ${f(M_.mistHalf)};
const MIST_SEG = ${M_.mistSeg};
const MED_ALB = vec3f(${M_.albedo.map(f).join(',')});
const MD_RATIO = vec3f(${f4(AIR.beta[0] / AIR.beta[1] - 1)}, 0.0, ${f4(AIR.beta[2] / AIR.beta[1] - 1)});
const MD_SAZ = vec2f(${f(SUN_DIR[0] / sl)}, ${f(SUN_DIR[2] / sl)});
const MD_AIR = array<vec4f, ${2 * NT}>(${AIR.tab
  .map((c, i) => `vec4f(${c.map(f4).join(',')},${f4(AIR.share[i])})`)
  .concat(
    AIR.local.map(
      (c, i) =>
        `vec4f(${c
          .map((v, k) => v * M_.airLocal[k])
          .map(f4)
          .join(',')},${f4(AIR.share[i])})`,
    ),
  )
  .join(',')});
// including code defines fn mistMap(xz: vec2f) -> vec2f  (envelope 0..1, top height)
fn expLayer(y: f32, dy: f32, t: f32, d0: f32, y0: f32, H: f32) -> f32 {
  let a = (y - y0) / H; let b = dy * t / H;
  if (abs(b) < 1e-2) { return d0 * exp(clamp(-a - 0.5 * b, -60.0, 1.0)) * t; }
  let e0 = exp(clamp(-a, -60.0, 1.0)); let e1 = exp(clamp(-a - b, -60.0, 1.0));
  return max(d0 * H / dy * (e0 - e1), 0.0);
}
// ---------- air
// effective path: eases in over the first airNear metres, continuous in slope
fn mdEase(t: f32) -> f32 { let n = ${f(M_.airNear)}; let q = t * t * t; return q * t / (q + n * n * n); }
fn mdAirOD(o: vec3f, d: vec3f, t: f32) -> f32 {
  let e = mdEase(t);
  return expLayer(o.y, d.y, e, HAZE_D * ${f(1 - MOL)}, 0.0, HAZE_H) + expLayer(o.y, d.y, e, HAZE_D * ${f(MOL)}, 0.0, 8000.0)
    + expLayer(o.y, d.y, e, ${f(M_.lowAir)}, 0.0, ${f(M_.lowH)});
}
fn mdTr(od: f32) -> vec3f { return exp(-(vec3f(1.0) + MD_RATIO) * od); }
// factor turning the green transmittance into per-channel transmittance
fn mdTrK(od: f32) -> vec3f { return exp(-MD_RATIO * od); }
fn mdAirRow(r: i32, x: f32) -> vec4f { let i = min(i32(x), ${AIR_NA - 2}); return mix(MD_AIR[r * ${AIR_NA} + i], MD_AIR[r * ${AIR_NA} + i + 1], x - f32(i)); }
// rgb = clear-sky radiance behind infinite air in direction d, a = share removed by shadow
fn mdAirS(d: vec3f) -> vec4f {
  let c = dot(d.xz, MD_SAZ) / max(length(d.xz), 1e-5);
  let x = sqrt(acos(clamp(c, -1.0, 1.0)) / PI) * ${AIR_NA - 1}.0;
  ${rowsOf('mdAirRow')}
}
// rgb = source radiance of the first kilometres of air in direction d (short-path scattering)
fn mdAirN(d: vec3f) -> vec4f {
  let c = dot(d.xz, MD_SAZ) / max(length(d.xz), 1e-5);
  let x = sqrt(acos(clamp(c, -1.0, 1.0)) / PI) * ${AIR_NA - 1}.0;
  ${rowsOf('mdAirRow', AIR_EL.length)}
}
fn mdLitN(S: vec4f, N: vec4f, v: f32, od: f32) -> vec3f {
  // local air follows the short-path source; deep air returns to the sky colour
  let deep = smoothstep(${f(DEEP0)}, ${f(DEEP1)}, od);
  return max(mix(N.rgb * ${f(M_.airDark)}, S.rgb, deep) * (1.0 - mix(max(S.a, ${f(M_.airShadow)}), S.a, deep) * (1.0 - v)), vec3f(0.0));
}
fn hg(c: f32, g: f32) -> f32 { let k = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (4.0 * PI * k * sqrt(k)); }
// near veil: damp air lying low among the trees around the crossing, where their shadows cut it into shafts
const MD_VC = vec3f(${f4(VEIL_C.x)}, ${f4(VEIL_C.y)}, ${f4(VEIL_C.z)});
fn mdVeilR(o: vec3f, d: vec3f, t: f32) -> vec2f {
  let R = ${f(VEIL_C.r)}; let q = o.xz - MD_VC.xz;
  let A = max(dot(d.xz, d.xz), 1e-6); let B = dot(q, d.xz); let C = dot(q, q) - R * R; let D = B * B - A * C;
  if (D <= 0.0) { return vec2f(0.0); }
  let s = sqrt(D); var a = max((-B - s) / A, 70.0); var b = min((-B + s) / A, t);
  let idy = 1.0 / select(d.y, 1e-6, abs(d.y) < 1e-6);
  let y0 = (MD_VC.y + (${f(M_.shaftBot)}) - o.y) * idy; let y1 = (MD_VC.y + (${f(M_.shaftTop)}) - o.y) * idy;
  a = max(a, min(y0, y1)); b = min(b, max(y0, y1));
  return vec2f(a, max(a, b));
}
// relative density of the veil at p: clear over the track, thinning upward
fn mdVeilW(p: vec3f, s: f32) -> f32 {
  let q = p.xz - MD_VC.xz; let r = length(q); let y = p.y - MD_VC.y;
  let ring = smoothstep(${f(M_.shaftIn)}, ${f(M_.shaftIn + 160)}, r) * (1.0 - smoothstep(${f(VEIL_C.r - 200)}, ${f(VEIL_C.r)}, r));
  let h = smoothstep(${f(M_.shaftBot)}, ${f(M_.shaftBot + 15)}, y) * (1.0 - smoothstep(10.0, ${f(M_.shaftTop)}, y));
  return ring * h * smoothstep(70.0, 220.0, s);
}
fn mdCap(x: f32) -> f32 { return ${f(M_.shaftMax)} * (1.0 - exp(-x / ${f(M_.shaftMax)})); }
// smooth envelope length, used for transmittance and the unpatched fallback
fn mdVeilLen(o: vec3f, d: vec3f, r: vec2f) -> f32 {
  let len = r.y - r.x; if (len <= 2.0) { return 0.0; }
  var w = 0.0;
  for (var i = 0; i < 6; i++) { let s = r.x + len * (f32(i) + 0.5) / 6.0; w += mdVeilW(o + d * s, s); }
  return mdCap(w / 6.0 * len);
}
// density of the veil including world-fixed wisps; sampled together with visibility
fn mdWisp(p: vec3f, s: f32) -> f32 {
  let w = mdVeilW(p, s); if (w <= 0.0) { return 0.0; }
  let q = (p.xz - MD_VC.xz) + p.y * 1.5;
  let n = sin(q.x * 0.019 + 2.0 * sin(q.y * 0.013)) + 0.8 * sin(q.y * 0.023 - q.x * 0.009 + 1.3 + 1.5 * sin(q.x * 0.011));
  return w * 2.2 * smoothstep(-0.3, 1.4, n);
}
// in-scatter of the veil for lit fraction v
fn mdVeilL(sunE: vec3f, v: f32, c: f32, len: f32) -> vec3f {
  let ph = min(mix(hg(c, 0.6), 0.05, 0.3), 0.2); // mostly forward scatter, so the veil stays faint side-on
  return sunE * (PI * ph * v * ${f(M_.shaft * M_.shaftGain)} * len);
}
fn mdVeilT(len: f32) -> f32 { return exp(-${f(M_.shaft * M_.shaftExt)} * len); }
// legacy form kept for outside callers; the exact form is mdLitN
fn mdLit(S: vec4f, v: f32, od: f32) -> vec3f {
  let l = dot(S.rgb, vec3f(0.2126, 0.7152, 0.0722)); let k = 1.0 / (1.0 + ${f(M_.glowFar)} * max(l - 0.7, 0.0));
  let deep = smoothstep(0.35, 2.5, od);
  return max(S.rgb * mix(${v3(M_.airLocal)} * (k * ${f(M_.airDark)}), vec3f(1.0), deep) * (1.0 - mix(max(S.a, ${f(M_.airShadow)}), S.a, deep) * (1.0 - v)), vec3f(0.0));
}
fn mdFar(t: f32) -> bool { return t >= 29999.0; }
// full air model. v = lit fraction of the air, w = lit length of the veil in metres (mean of mdWisp * visibility, times length).
struct MdAir { S: vec3f, T: vec3f, L: vec3f, V: vec3f, vt: f32 };
fn mdAir(o: vec3f, d: vec3f, t: f32, sunE: vec3f, c: f32, v: f32, w: f32) -> MdAir {
  let len = mdVeilLen(o, d, mdVeilR(o, d, t)); let vl = mdVeilL(sunE, 1.0, c, mdCap(w)); let S = mdAirS(d); let vt = mdVeilT(len);
  if (mdFar(t)) { let k = 1.0 - (1.0 - v) * S.a * 0.6 * (1.0 - exp(-mdAirOD(o, d, 8000.0))); return MdAir(mdLitN(S, mdAirN(d), v, 0.5), vec3f(k), vec3f(0.0), vl, vt); }
  let od = mdAirOD(o, d, t); let T = mdTr(od); let l = mdLitN(S, mdAirN(d), v, od);
  return MdAir(l, T, l * (1.0 - T), vl, vt);
}
// Compatibility with callers that use the scalar form hazeOD / hazeAt / hazeL. The exact form is mdAir.
var<private> mdMO: vec3f; var<private> mdMD: vec3f;
// legacy call order hazeOD, hazeAt, hazeL, odTable, odInv, mediumL: state carried between those calls
var<private> mdO: vec3f; var<private> mdD: vec3f; var<private> mdT: f32; var<private> mdH: f32;
var<private> mdLS: vec3f; var<private> mdLL: vec4f; var<private> mdMS: f32;
fn hazeOD(o: vec3f, d: vec3f, t: f32) -> f32 {
  let vl = mdVeilLen(o, d, mdVeilR(o, d, t)); mdO = o; mdD = d; mdT = t; mdLL = vec4f(0.0);
  mdH = select(mdAirOD(o, d, t), 0.0, mdFar(t)) + ${f(M_.shaft * M_.shaftExt)} * vl + 0.004;
  return mdH;
}
// distance in [0, t] where the air reaches optical depth tau, by bisection in a stretched coordinate
fn mdAirInv(o: vec3f, d: vec3f, t: f32, tau: f32) -> f32 {
  var lo = 0.0; var hi = 1.0;
  for (var i = 0; i < 7; i++) { let m = 0.5 * (lo + hi); if (mdAirOD(o, d, t * m * m) < tau) { lo = m; } else { hi = m; } }
  let m = 0.5 * (lo + hi); return t * m * m;
}
var<private> mdVeilPick: f32;
// the single legacy visibility sample goes to the veil or to the air in proportion to their light
fn hazeAt(o: vec3f, d: vec3f, tau: f32) -> f32 {
  let tf = min(mdT, 8000.0); let am = 1.0 - exp(-mdAirOD(o, d, tf)); let u = saturate((1.0 - exp(-tau)) / (1.0 - exp(-mdH)));
  let r = mdVeilR(o, d, mdT); let vm = min(r.y - r.x, ${f(M_.shaftMax)}) * ${f(M_.shaft)}; let q = select(0.0, vm / (vm + am + 1e-6), r.y - r.x > 2.0);
  mdVeilPick = q;
  if (u < q) { mdVeilPick = -q; return mix(r.x, r.y, u / q); }
  return mdAirInv(o, d, tf, -log(max(1.0 - (u - q) / (1.0 - q) * am, 1e-5)));
}
fn mdR0(o: vec3f, d: vec3f, t: f32) -> f32 { let r = mdVeilR(o, d, t); return r.y - r.x; }
fn hazeL(sunE: vec3f, vis: f32, c: f32, amb: vec3f) -> vec3f {
  let q = abs(mdVeilPick); var v = vis; var w = vis;
  if (mdVeilPick < 0.0) { v = 0.0; w = vis / q; } else if (q > 0.0) { v = vis / (1.0 - q); w = 0.0; }
  if (mdT <= 150.0 || (mdFar(mdT) && mdD.y >= 0.45)) { v = 1.0; }
  let A = mdAir(mdO, mdD, mdT, sunE, c, v, w * min(mdR0(mdO, mdD, mdT), 400.0) * 0.25);
  mdLS = A.S; mdLL = vec4f(A.L, 1.0);
  return (A.L * A.vt + A.V) / (1.0 - exp(-mdH));
}

// ---------- mist
fn mistRange(o: vec3f, d: vec3f, t: f32) -> vec2f {
  let inv = 1.0 / select(d.xz, vec2f(1e-7), abs(d.xz) < vec2f(1e-7));
  let a = (vec2f(-MIST_HALF) - o.xz) * inv; let b = (vec2f(MIST_HALF) - o.xz) * inv;
  let lo = min(a, b); let hi = max(a, b);
  var r = vec2f(max(max(lo.x, lo.y), 0.0), min(min(hi.x, hi.y), t));
  if (abs(d.y) > 1e-5) { // only the heights mist occupies
    let ya = (${f(M_.mistFloor)} - o.y) / d.y; let yb = (${f(M_.mistCeil)} - o.y) / d.y;
    r = vec2f(max(r.x, min(ya, yb)), min(r.y, max(ya, yb)));
  }
  return r;
}
// segment boundaries, denser near the origin of the interval
fn mistKnot(r: vec2f, k: i32, n: i32) -> f32 { let u = f32(k) / f32(n); return mix(r.x, r.y, u * (0.3 + 0.7 * u)); }
// antiderivative of a slab with trapezoid edges of half width s, measured upward from its base (0 at base-s)
fn mdSlabC(y: f32, h: f32, s: f32) -> f32 {
  let x = clamp(y, -s, h + s);
  if (x < s) { let u = x + s; return u * u / (4.0 * s); }
  if (x < h - s) { return x; }
  let u = h + s - x; return h - u * u / (4.0 * s);
}
fn mdSlabD(y: f32, h: f32, s: f32) -> f32 { return saturate(min(y + s, h + s - y) / (2.0 * s)); }
// deep slabs (the sea) have a firmer top than thin bands
fn mdSoft(z: f32) -> f32 { return clamp(z * 0.35, 8.0, 30.0) - 14.0 * smoothstep(170.0, 260.0, z); }
fn mdSlab(m: vec4f, y: f32, dy: f32, t: f32) -> f32 {
  let D = MIST_D * m.x * (1.0 + 1.0 * smoothstep(170.0, 260.0, m.z));
  let s = mdSoft(m.z); let h = max(m.z, 2.0 * s); let a = y - (m.y - h); let b = dy * t;
  if (abs(b) < 0.25 * s) { return D * mdSlabD(a + 0.5 * b, h, s) * t; }
  return max(D * (mdSlabC(a + b, h, s) - mdSlabC(a, h, s)) / dy, 0.0);
}
fn mdSeg1(o: vec3f, d: vec3f, a: f32, b: f32) -> f32 {
  let m = mistMap4((o + d * (0.5 * (a + b))).xz);
  if (m.x <= 0.0) { return 0.0; }
  return mdSlab(m, o.y + d.y * a, d.y, b - a);
}
fn mistSegOD(o: vec3f, d: vec3f, a: f32, b: f32) -> f32 {
  let m = 0.5 * (a + b); return mdSeg1(o, d, a, m) + mdSeg1(o, d, m, b);
}
// position inside segment [a, b] at fraction f of its mist, ignoring the empty air above and below the slab
fn mdInside(o: vec3f, d: vec3f, a0: f32, b0: f32, f0: f32) -> f32 {
  var a = a0; var b = b0; var f = f0;
  let c = 0.5 * (a + b); let x = mdSeg1(o, d, a, c); let y = mdSeg1(o, d, c, b); let tau = f * (x + y);
  if (x + y > 0.0) { if (tau < x) { b = c; f = tau / x; } else { a = c; f = saturate((tau - x) / max(y, 1e-8)); } }
  let mid = mix(a, b, f); if (abs(d.y) * (b - a) < 8.0) { return mid; }
  let m = mistMap4((o + d * (0.5 * (a + b))).xz);
  let s = mdSoft(m.z); let h = max(m.z, 2.0 * s);
  if (d.y < 0.0 && m.z > 200.0) { // dense sea: most light leaves from just under its top
    return clamp((m.y - 4.0 - 40.0 * f - o.y) / d.y, a, b);
  }
  let t0 = (m.y + s - o.y) / d.y; let t1 = (m.y - h - s - o.y) / d.y;
  let lo = clamp(min(t0, t1), a, b); let hi = clamp(max(t0, t1), a, b);
  if (hi - lo < 0.01) { return mid; }
  return mix(lo, hi, f);
}
fn mistODn(o: vec3f, d: vec3f, t: f32, n: i32) -> f32 {
  let r = mistRange(o, d, t); if (r.y <= r.x) { return 0.0; }
  var s = 0.0; var a = r.x;
  for (var k = 1; k <= 16; k++) { if (k > n) { break; } let b = mistKnot(r, k, n); s += mistSegOD(o, d, a, b); a = b; }
  return s;
}
// transmittance toward the sun. Forward-scattered light still arrives, so extinction is scaled down.
fn mistSunT(p: vec3f, l: vec3f) -> f32 {
  if (any(abs(p.xz) > vec2f(MIST_HALF)) || p.y > ${f(M_.mistCeil)}) { return 1.0; }
  let m = mistMap4(p.xz);
  var T = 1.0;
  if (m.x > 0.0) {
    let below = m.y + mdSoft(m.z) - p.y;
    if (below > 0.0) {
      T = exp(-0.5 * mdSlab(m, p.y, l.y, 300.0) / (1.0 + 4.0 * smoothstep(170.0, 260.0, m.z)));
      // baked relief: swells toward the sun shade the hollows
      T *= mix(1.0, m.w, saturate(m.x * 12.0) * saturate(below / 12.0));
    }
  }
  return T;
}
fn phaseF(c: f32) -> f32 { return mix(hg(c, ${f(M_.g2)}), hg(c, ${f(M_.g1)}), ${f(M_.w1)}); }
// cumulative mist optical depth along a ray. odInv reads back the ray of the latest odTable call.
struct ODT { t: array<f32, ${M_.mistSeg + 1}>, c: array<f32, ${M_.mistSeg + 1}> };
fn odTable(o: vec3f, d: vec3f, t: f32) -> ODT {
  mdMO = o; mdMD = d;
  var T: ODT; let r0 = mistRange(o, d, t); let has = r0.y > r0.x; let r = select(vec2f(0.0, t), r0, has);
  T.t[0] = 0.0; T.c[0] = 0.0; var a = r.x; var acc = 0.0; T.t[1] = a; T.c[1] = acc;
  for (var k = 2; k <= ${M_.mistSeg}; k++) {
    let b = select(mistKnot(r, k - 1, MIST_SEG - 2), t, k == MIST_SEG);
    if (has && k < MIST_SEG && acc < 6.0) { acc += mistSegOD(o, d, a, b); }
    T.t[k] = b; T.c[k] = acc; a = b;
  }
  return T;
}
fn odInv(T: ptr<function, ODT>, tau: f32) -> f32 {
  for (var k = 1; k <= ${M_.mistSeg}; k++) {
    if ((*T).c[k] >= tau || k == MIST_SEG) { mdMS = mdInside(mdMO, mdMD, (*T).t[k - 1], (*T).t[k], saturate((tau - (*T).c[k - 1]) / max((*T).c[k] - (*T).c[k - 1], 1e-8))); return mdMS; }
  }
  return (*T).t[MIST_SEG];
}
// in-scattered radiance per unit extinction. sunE = irradiance/pi; vis includes attenuation by mist;
// amb = mean incident radiance from sky, surfaces and light scattered in the mist.
fn mdMedL(sunE: vec3f, vis: f32, ph: f32, amb: vec3f) -> vec3f {
  let x = max(PI * ph - 0.7, 0.0); let q = max(min(PI * ph, 0.7), 0.45) + x / (1.0 + x * 1.2); // keeps form in mist seen toward the sun
  return MED_ALB * (sunE * (q * ${f(M_.mistSun)}) * vis + amb * ${f(M_.mistAmb)});
}
// Same ordering as mdMix for callers that lay mist over haze afterwards.
fn mediumL(sunE: vec3f, vis: f32, ph: f32, amb: vec3f) -> vec3f {
  let M = mdMedL(sunE, vis, ph, amb); if (mdLL.w < 0.5) { return M; }
  mdLL.w = 0.0; let fr = 1.0 - mdTr(mdAirOD(mdO, mdD, mdMS)); let Lf = mdLS * fr;
  return M * (1.0 - fr) + select(min(Lf, mdLL.rgb), Lf, mdFar(mdT));
}
// In-scatter of air and of mist M (premultiplied, transmittance tm) lying at distance s along the ray.
// The air nearer than s veils the mist; the air beyond is veiled by it.
fn mdMix(A: MdAir, o: vec3f, d: vec3f, t: f32, M: vec3f, tm: f32, s: f32) -> vec3f {
  let fr = 1.0 - mdTr(mdAirOD(o, d, s)); let Lf = A.S * fr;
  let Lb = max(A.L - Lf, vec3f(0.0));
  return (Lb * tm + M * (1.0 - fr) + select(min(Lf, A.L), Lf * (1.0 - tm), mdFar(t))) * A.vt + A.V;
}
`;

const MCH = 4;
//
export const MIST_CH = MCH;
export function mist4(m) {
  const n = MEDIUM.mistN * MEDIUM.mistN;
  if (m.length === n * 4) return m;
  const o = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    o[i * 4] = m[i * 2] * 0.5;
    o[i * 4 + 1] = m[i * 2 + 1] + 40;
    o[i * 4 + 2] = 120;
    o[i * 4 + 3] = 1;
  }
  return o;
}
//
const zb = (v, k) => Math.round(Math.min(255, Math.max(0, v / k)));
export function encodeMist(m) {
  const a = mist4(m),
    N = MEDIUM.mistN,
    n = a.length / 4,
    e = new Uint8Array(n),
    h = new Int16Array(n),
    dp = new Uint8Array(n),
    sf = new Uint8Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    if (i % N === 0) prev = 0;
    const q = Math.round(a[i * 4 + 1]);
    e[i] = zb(a[i * 4], 1 / 127) * 2;
    h[i] = q - prev;
    prev = q;
    dp[i] = zb(a[i * 4 + 2], 2);
    sf[i] = zb(a[i * 4 + 3], 1 / 31);
  }
  return { m_e2: e, m_h2: h, m_d2: dp, m_l2: sf };
}
export function decodeMist(P) {
  const N = MEDIUM.mistN,
    n = N * N;
  if (P.m_e2 && P.m_e2.length === n) {
    const lt = P.m_l2;
    const o = new Float32Array(n * 4);
    let prev = 0;
    for (let i = 0; i < n; i++) {
      if (i % N === 0) prev = 0;
      prev += P.m_h2[i];
      o[i * 4] = P.m_e2[i] / 255;
      o[i * 4 + 1] = prev;
      o[i * 4 + 2] = P.m_d2[i] * 2;
      o[i * 4 + 3] = lt ? lt[i] / 31 : 1;
    }
    return o;
  }
  if (!P.m_e || P.m_e.length !== n) return null;
  const m = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    m[i * 2] = P.m_e[i] / 255;
    m[i * 2 + 1] = P.m_f[i] / 8;
  }
  return mist4(m);
}
