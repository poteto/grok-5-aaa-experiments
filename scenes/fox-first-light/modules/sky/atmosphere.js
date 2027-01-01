export const ATMO = {
  Rg: 6360,
  Rt: 6460,
  rayleigh: [5.802e-3, 13.558e-3, 33.1e-3],
  rayleighH: 8.0,
  mieS: 3.996e-3,
  mieE: 4.4e-3,
  mieH: 1.2,
  mieG: 0.8,
  ozone: [0.65e-3, 1.881e-3, 0.085e-3],
  groundAlbedo: [0.78, 0.8, 0.84],
};

export function atmoWGSL(A, mieScale, ozoneScale, viewH) {
  const v3 = (a) => `vec3f(${a.map((x) => x.toFixed(7)).join(', ')})`;
  return /* wgsl */ `
const RG: f32 = ${A.Rg.toFixed(1)};
const RT: f32 = ${A.Rt.toFixed(1)};
const VIEW_H: f32 = ${viewH.toFixed(4)};
const RAY_S: vec3f = ${v3(A.rayleigh)};
const RAY_H: f32 = ${A.rayleighH.toFixed(3)};
const MIE_S: f32 = ${(A.mieS * mieScale).toFixed(7)};
const MIE_E: f32 = ${(A.mieE * mieScale).toFixed(7)};
const MIE_H: f32 = ${A.mieH.toFixed(3)};
const MIE_G: f32 = ${A.mieG.toFixed(3)};
const OZONE: vec3f = ${v3(A.ozone.map((x) => x * ozoneScale))};
const GROUND_ALB: vec3f = ${v3(A.groundAlbedo)};
const API: f32 = 3.14159265359;

struct Medium { scatR: vec3f, scatM: vec3f, ext: vec3f };
fn medium(h: f32) -> Medium {
  let hh = max(h, 0.0);
  let dR = exp(-hh / RAY_H);
  let dM = exp(-hh / MIE_H);
  let dO = max(0.0, 1.0 - abs(hh - 25.0) / 15.0);
  var m: Medium;
  m.scatR = RAY_S * dR;
  m.scatM = vec3f(MIE_S * dM);
  m.ext = m.scatR + vec3f(MIE_E * dM) + OZONE * dO;
  return m;
}
// distance to sphere centered at origin; returns -1 if no hit. nearest positive.
fn sphereNear(ro: vec3f, rd: vec3f, r: f32) -> f32 {
  let b = dot(ro, rd); let c = dot(ro, ro) - r * r; let d = b * b - c;
  if (d < 0.0) { return -1.0; }
  let s = sqrt(d);
  let t0 = -b - s; let t1 = -b + s;
  if (t0 >= 0.0) { return t0; }
  if (t1 >= 0.0) { return t1; }
  return -1.0;
}
fn sphereFar(ro: vec3f, rd: vec3f, r: f32) -> f32 {
  let b = dot(ro, rd); let c = dot(ro, ro) - r * r; let d = b * b - c;
  if (d < 0.0) { return -1.0; }
  return -b + sqrt(d);
}
fn hitsGround(ro: vec3f, rd: vec3f) -> bool {
  let b = dot(ro, rd); let c = dot(ro, ro) - RG * RG;
  return b < 0.0 && (b * b - c) >= 0.0;
}
// Bruneton transmittance parameterization
fn transUV(r: f32, mu: f32) -> vec2f {
  let H = sqrt(RT * RT - RG * RG);
  let rho = sqrt(max(r * r - RG * RG, 0.0));
  let disc = r * r * (mu * mu - 1.0) + RT * RT;
  let d = max(0.0, -r * mu + sqrt(max(disc, 0.0)));
  let dMin = RT - r; let dMax = rho + H;
  return vec2f((d - dMin) / max(dMax - dMin, 1e-5), rho / H);
}
fn transParams(uv: vec2f) -> vec2f {
  let H = sqrt(RT * RT - RG * RG);
  let rho = H * uv.y;
  let r = sqrt(rho * rho + RG * RG);
  let dMin = RT - r; let dMax = rho + H;
  let d = dMin + uv.x * (dMax - dMin);
  var mu = 1.0;
  if (d > 0.0) { mu = (H * H - rho * rho - d * d) / (2.0 * r * d); }
  return vec2f(r, clamp(mu, -1.0, 1.0));
}
fn rayleighPhase(c: f32) -> f32 { return 3.0 / (16.0 * API) * (1.0 + c * c); }
fn miePhase(c: f32, g: f32) -> f32 {
  // Cornette-Shanks
  let g2 = g * g;
  let k = 3.0 / (8.0 * API) * (1.0 - g2) / (2.0 + g2);
  return k * (1.0 + c * c) / pow(max(1.0 + g2 - 2.0 * g * c, 1e-5), 1.5);
}
fn hgPhase(c: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (4.0 * API * pow(max(1.0 + g2 - 2.0 * g * c, 1e-5), 1.5));
}
`;
}

export function cpuTransmittance(A, mieScale, ozoneScale, hKm, mu) {
  const r0 = A.Rg + hKm;
  const ro = [0, r0, 0];
  const rd = [Math.sqrt(Math.max(0, 1 - mu * mu)), mu, 0];
  const b = r0 * mu;
  const disc = b * b - (r0 * r0 - A.Rt * A.Rt);
  const tMax = -b + Math.sqrt(disc);
  const N = 256;
  const od = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const s0 = i / N,
      s1 = (i + 1) / N;
    const t0 = tMax * s0 * s0,
      t1 = tMax * s1 * s1;
    const t = 0.5 * (t0 + t1),
      dt = t1 - t0;
    const p = [ro[0] + rd[0] * t, ro[1] + rd[1] * t, 0];
    const h = Math.max(0, Math.hypot(p[0], p[1]) - A.Rg);
    const dR = Math.exp(-h / A.rayleighH),
      dM = Math.exp(-h / A.mieH),
      dO = Math.max(0, 1 - Math.abs(h - 25) / 15);
    for (let k = 0; k < 3; k++)
      od[k] += (A.rayleigh[k] * dR + A.mieE * mieScale * dM + A.ozone[k] * ozoneScale * dO) * dt;
  }
  return od.map((x) => Math.exp(-x));
}
