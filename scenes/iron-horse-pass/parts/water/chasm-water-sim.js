//

//
//
export const SHEET = {
  nx: 256,
  ny: 192,
  nk: 48,
  loop: 6,
  t0: -0.25,
  t1: 2.95,
  width: 52,
  strands: [
    [8.5, 9, 1],
    [23.5, 7.5, 0.9],
    [36.5, 6, 0.8],
    [46.5, 4.5, 0.65],
  ],
};

//
export function sheetMap(width, weight, flip) {
  const cost = (s) => Math.abs(s[2] - weight) * 0.5 + Math.abs(Math.log(s[1] / Math.max(width, 1)));
  const best = SHEET.strands.reduce((a, b) => (cost(b) < cost(a) ? b : a));
  const k = ((best[1] * 0.85) / Math.max(width, 1)) * (flip ? -1 : 1),
    lim = best[1] / 2 + 3;
  return (d) => best[0] + Math.max(-lim, Math.min(lim, d * k));
}

export const SIMWGSL = /*wgsl*/ `
const SIMW = ${SHEET.width.toFixed(1)}; const SIMT0 = ${SHEET.t0.toFixed(3)}; const SIMT1 = ${SHEET.t1.toFixed(3)};
const SIMN = ${SHEET.nk.toFixed(1)}; const SIML = ${SHEET.loop.toFixed(2)};
// Simulated sheet at metres across x and seconds of fall tau: thickness, sky visibility, lateral slope, height.
// Free fall is a pure shift in tau, so each key is read shifted by the time since it was taken.
fn cSheet(x: f32, tau: f32, t: f32) -> vec4f {
  let dk = SIML / SIMN; let f = fract(t / SIML) * SIMN; let k = floor(f); let a = f - k;
  let k0 = i32(k) % i32(SIMN); let k1 = (k0 + 1) % i32(SIMN);
  let s = 1.0 / (SIMT1 - SIMT0); let u = x / SIMW; let v = (tau - SIMT0) * s;
  let A = textureSampleLevel(cSim, sLin, vec2f(u, v - a * dk * s), k0, 0.0);
  let B = textureSampleLevel(cSim, sLin, vec2f(u, v + (1.0 - a) * dk * s), k1, 0.0);
  return mix(A, B, a);
}
`;

//
//
export const MIST = { nx: 32, ny: 48, nz: 40, nk: 32, loop: 8, h: 1.25, sz: 15, tracks: 96, tk: 16, life: 2.4 };
export const MISTWGSL = /*wgsl*/ `
const TK = ${MIST.tk}; const TN = ${MIST.tracks};
fn cTrack(i: i32, u: f32) -> vec3f { let f = clamp(u, 0.0, 1.0) * f32(TK - 1); let k = min(i32(f), TK - 2); let o = (i % TN) * TK + k; return mix(cTrk[o].xyz, cTrk[o + 1].xyz, f - f32(k)); }
const MV = vec3f(${MIST.nx}.0, ${MIST.ny}.0, ${MIST.nz}.0); const MN = ${MIST.nk}.0; const ML = ${MIST.loop.toFixed(1)};
// density of the simulated plume at q in 0..1 and time t
fn cPlume(q: vec3f, t: f32) -> f32 {
  let f = fract(t / ML) * MN; let k = floor(f); let a = f - k; let k1 = (k + 1.0) % MN;
  let c = clamp(q, 0.5 / MV, 1.0 - 0.5 / MV);
  let A = textureSampleLevel(cMist, sLin, vec3f(c.xy, (c.z + k) / MN), 0.0).x;
  let B = textureSampleLevel(cMist, sLin, vec3f(c.xy, (c.z + k1) / MN), 0.0).x;
  let v = mix(A, B, a); return v * v;
}
fn cPlume1(q: vec3f, t: f32) -> f32 {
  let k = floor(fract(t / ML) * MN + 0.5) % MN; let c = clamp(q, 0.5 / MV, 1.0 - 0.5 / MV);
  let v = textureSampleLevel(cMist, sLin, vec3f(c.xy, (c.z + k) / MN), 0.0).x; return v * v;
}
`;
