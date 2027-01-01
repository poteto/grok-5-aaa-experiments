export const OPT = [
  [0.0, [0.07, 0.12, 0.026], [0.075, 0.12, 0.012]],
  [0.15, [0.108, 0.162, 0.036], [0.12, 0.165, 0.016]],
  [0.3, [0.135, 0.168, 0.046], [0.145, 0.165, 0.024]],
  [0.45, [0.175, 0.172, 0.062], [0.18, 0.162, 0.038]],
  [0.6, [0.25, 0.208, 0.095], [0.225, 0.175, 0.062]],
  [0.8, [0.335, 0.268, 0.145], [0.265, 0.205, 0.095]],
  [1.0, [0.41, 0.345, 0.225], [0.27, 0.22, 0.13]],
];
export function optAt(t) {
  t = Math.min(1, Math.max(0, t));
  for (let i = 1; i < OPT.length; i++)
    if (t <= OPT[i][0]) {
      const [a, ra, ta] = OPT[i - 1],
        [b, rb, tb] = OPT[i],
        u = (t - a) / (b - a);
      return [ra.map((v, j) => v + (rb[j] - v) * u), ta.map((v, j) => v + (tb[j] - v) * u)];
    }
  return [OPT[6][1], OPT[6][2]];
}

export const MATS = [
  { a: 0.0, c: [1, 1, 1], t: 1.0, lam: 1.0, sp: 1.0, r: 0.38 },
  { a: 0.05, c: [1.0, 0.97, 0.92], t: 0.6, lam: 0.3, sp: 1.0, r: 0.38 },
  { a: 0.15, c: [1.08, 1.02, 0.94], t: 1.1, lam: 0.4, sp: 1.0, r: 0.4, lo: 0.62 },
  { a: 0.0, c: [1.0, 1.0, 1.02], t: 0.7, lam: 0.6, sp: 0.7, r: 0.45 },
  { a: 0.0, c: [0.92, 0.92, 0.95], t: 0.6, lam: 0.8, sp: 0.5, r: 0.5, lo: 0.5 },
  { a: 0.0, c: [0.8, 0.85, 0.8], t: 0.3, lam: 0.3, sp: 0.2, r: 0.7 },
  { a: 0.1, c: [1.03, 0.95, 0.92], t: 1.0, lam: 0.4, sp: 1.1, r: 0.45, lo: 0.6 },
  { a: 0.0, c: [0.62, 0.55, 0.52], t: 0.2, lam: 0.3, sp: 0.4, r: 0.6, lo: 0.7 },
  { a: 0.2, c: [1.22, 1.22, 1.0], t: 1.4, lam: 0.35, sp: 1.1, r: 0.38, lo: 0.72 },
  { a: 0.05, c: [1.0, 0.82, 1.2], t: 1.3, lam: 0.35, sp: 0.9, r: 0.42, lo: 0.62 },
  { a: 0.1, c: [1.1, 1.02, 0.88], t: 1.3, lam: 0.2, sp: 0.8, r: 0.42, lo: 0.6 },
  { a: 0.0, c: [1, 1, 1], t: 1.15, lam: 1.0, sp: 1.0, r: 0.38 },
  { a: -0.05, c: [1.45, 1.4, 1.3], t: 1.4, lam: 0.35, sp: 1.0, r: 0.4, lo: 0.42 },
  { a: -0.06, c: [0.97, 1.02, 1.0], t: 1.1, lam: 1.1, sp: 1.25, r: 0.34 },
];
export const NMAT = MATS.length;
export const LAMK = 1.45;
export const MSK = 1.0;
export const SKYK = 0.9;
export const TAUMAX = 6;

export const FORMK = 0.7;

export const visOf = (tau) => Math.exp(-tau) * (1 - 0.35 * Math.min(1, tau / 1.5));

export const msOf = (tau) => Math.max(0, Math.exp(-tau * 0.35) - Math.exp(-tau));
export function ageOf(mat, dry, off, t, burn) {
  const M = MATS[mat];
  let a = dry + off + M.a + (t - 0.6) * 0.12;
  if (M.lo) a = Math.max(a, M.lo + off * 0.3);
  const b = Math.min(1, Math.max(0, (t - (1 - burn * 0.5)) / 0.15)) * (burn > 0.02 ? 1 : 0);
  return a + (Math.max(a, 0.85) - a) * b;
}

export const aggR = (cs) => 0.22 + 0.42 * (0.5 + 0.5 * cs),
  aggT = (cs) => 0.62 - 0.42 * (0.5 + 0.5 * cs);

export function fibW(ndl, tl, cs, lam, out) {
  const sl = 0.35 + 0.8 * Math.sqrt(Math.max(0, 1 - tl * tl));
  out[0] = aggR(cs) * sl * (1 - lam) + Math.max(ndl, 0) * LAMK * lam;
  out[1] = aggT(cs) * sl * (1 - lam) + Math.max(-ndl, 0) * LAMK * lam;
  return out;
}
export const rollOf = (roll, twist, t) => (roll - 0.5) * 2.2 + twist * t;

export function matTable() {
  const a = new Float32Array(NMAT * 12);
  MATS.forEach((m, i) => a.set([...m.c, m.t, m.a, m.lam, m.sp, m.r, m.lo || 0, 0, 0, 0], i * 12));
  return a;
}
const f = (x) => (+x).toFixed(5),
  v3 = (c) => `vec3f(${c.map(f).join(',')})`;
function rampFn(name, i) {
  let s = `fn ${name}(t0: f32) -> vec3f { let t = saturate(t0); var c = ${v3(OPT[0][i])};\n`;
  for (let k = 1; k < OPT.length; k++)
    s += `  c = mix(c, ${v3(OPT[k][i])}, saturate((t - ${f(OPT[k - 1][0])}) / ${f(OPT[k][0] - OPT[k - 1][0])}));\n`;
  return s + '  return c; }\n';
}

export const OPT_WGSL =
  rampFn('swR', 1) +
  rampFn('swT', 2) +
  /*wgsl*/ `
fn swAge(M1: vec4f, lo: f32, dry: f32, off: f32, t: f32, burn: f32) -> f32 {
  var a = dry + off + M1.x + (t - 0.6) * 0.12;
  if (lo > 0.0) { a = max(a, lo + off * 0.3); }
  let b = saturate((t - (1.0 - burn * 0.5)) / 0.15) * step(0.02, burn);
  return mix(a, max(a, 0.85), b);
}
fn swAggW(cs: f32) -> vec2f { let b = 0.5 + 0.5 * cs; return vec2f(0.22 + 0.42 * b, 0.62 - 0.42 * b); }
fn swFibW(ndl: f32, tl: f32, cs: f32, lam: f32) -> vec2f {
  let sl = 0.35 + 0.8 * sqrt(max(0.0, 1.0 - tl * tl));
  return mix(swAggW(cs) * sl, vec2f(max(ndl, 0.0), max(-ndl, 0.0)) * ${f(LAMK)}, lam);
}
fn swMS(tau: f32) -> f32 { return max(0.0, exp(-tau * 0.35) - exp(-tau)); }
fn swBounce(r: vec3f, t: vec3f, ms: f32) -> vec3f { let s = r + t; return s * s * (ms * ${f(MSK)} * bu.p1.x); }
fn swSky(r: vec3f, t: vec3f, sky: f32) -> vec3f {
  let s = r + t; let k = max(0.0, mix(1.0, sky, bu.p1.z));
  return (r + t * 0.6) * (k + (1.0 - min(k, 1.0)) * s * 0.4) * ${f(SKYK)};
}
fn swVis(tau0: f32) -> f32 { let tau = tau0 * bu.p0.z; return exp(-tau) * (1.0 - 0.35 * min(1.0, tau / 1.5)); }
`;
