import { SKY_WGSL } from './sky.js';
import { VEIL_FLOOR_WGSL } from './medium.js';

export const SURFACE_WGSL =
  SKY_WGSL +
  VEIL_FLOOR_WGSL +
  `
struct WaveSample { slope: vec2f, slopeVar: f32 };

//
//
//
fn waveSampleG(x: vec2f, dx: vec2f, dy: vec2f) -> WaveSample {
  var r: WaveSample;
  let sw = swellSurface(W, x, frame.camPos.w);
  r.slope = sw.yz; r.slopeVar = 0.0;
  let fp = sqrt(max(length(dx) * length(dy), 1e-10));
  for (var c = 0; c < 4; c++) {
    let L = W.casc[c];
    let uv = x / L;
    let ss = textureSampleGrad(wWaveSlope, wSampRepeat, uv, c, dx / L, dy / L);
    let keep = W.surf[c];
    var sl = ss.xy;
    if (c < 2 && W.surf3.x > 0.0) {
      //
      let R = mat2x2f(0.28, 0.96, -0.96, 0.28) * 0.83;
      let sc = textureSampleGrad(wWaveSlope, wSampRepeat, R * x / L + 0.37, c, R * dx / L, R * dy / L).xy;
      let back = transpose(R) * sc / 0.83;
      sl = (sl + back * W.surf3.x) * inverseSqrt(1.0 + W.surf3.x * W.surf3.x);
    }
    r.slope += sl * keep;
    //
    let lodc = log2(max(fp, 1e-5) / (L / 128.0));
    let s2 = dot(ss.xy, ss.xy);
    let unres = max(ss.z - s2, 0.0) * smoothstep(-0.5, 1.0, lodc);
    r.slopeVar += unres * keep * keep;
    if (keep < 1.0) {
      //
      let avg = textureSampleLevel(wWaveSlope, wSampRepeat, uv, c, 5.0).z;
      r.slopeVar += avg * (1.0 - keep * keep) * W.surf2.x;
    }
  }
  return r;
}
//
fn waveHeight(x: vec2f) -> f32 {
  return swellSurface(W, x, frame.camPos.w).x + textureSampleLevel(wWaveDisp, wSampRepeat, x / W.casc.x, 0, 2.0).y;
}

//
fn fresnelExact(cosI: f32, n1: f32, n2: f32) -> f32 {
  let s2 = (n1 / n2) * (n1 / n2) * (1.0 - cosI * cosI);
  if (s2 >= 1.0) { return 1.0; }
  let cosT = sqrt(1.0 - s2);
  let rs = (n1 * cosI - n2 * cosT) / (n1 * cosI + n2 * cosT);
  let rp = (n2 * cosI - n1 * cosT) / (n2 * cosI + n1 * cosT);
  return 0.5 * (rs * rs + rp * rp);
}

fn erfApprox(x: f32) -> f32 {
  //
  let xc = clamp(x, -6.0, 6.0);
  let x2 = xc * xc;
  return tanh(clamp(1.1283791671 * xc * (1.0 + 0.0894302 * x2), -15.0, 15.0));
}
fn gaussCdf(x: f32) -> f32 { return 0.5 + 0.5 * erfApprox(x * 0.70710678); }

//
fn skyWithSun(t: vec3f, sigmaT: f32, sunGain: f32) -> vec3f {
  let sun = W.sunDirA.xyz;
  var L = skyRadianceBase(t, sun) * W.sky.x;
  let cl = skyClouds(t, sun);
  L = mix(L, vec3f(0.95, 0.97, 1.0) * cl.y * W.sky.x * 0.32, cl.x * W.shadowQ.y) * W.shadowQ.z;
  let c = dot(t, sun);
  let d2 = max(2.0 * (1.0 - c), 0.0); //
  let s2 = sigmaT * sigmaT + 0.0023 * 0.0023;
  let g = exp(-d2 / (2.0 * s2)) / (2.0 * PI * s2);
  //
  let gc = g / (1.0 + g / 6000.0);
  L += W.sky.yzw * gc * sunGain * (1.0 - 0.85 * cl.x * W.shadowQ.y);
  return L;
}

//
//
fn surfaceRadiance(p: vec3f, v: vec3f, dx: vec2f, dy: vec2f, pixAng: f32) -> vec4f {
  let n = W.sunDirA.w;
  //
  var x = p.xz;
  //
  let lx = length(dx); let ly = length(dy); let lm = max(lx, ly);
  let fx = dx * (W.surf2.z * mix(1.0, lm / max(lx, 1e-6), W.surf2.w));
  let fy = dy * (W.surf2.z * mix(1.0, lm / max(ly, 1e-6), W.surf2.w));
  x = p.xz - textureSampleLevel(wWaveDisp, wSampRepeat, x / W.casc.x, 0, 1.0).xz;
  let ws = waveSampleG(x, fx, fy);
  let Nf = normalize(vec3f(-ws.slope.x, 1.0, -ws.slope.y)); //
  //
  let N = normalize(vec3f(-ws.slope.x * W.win.x, 1.0, -ws.slope.y * W.win.x));
  let cosI = clamp(dot(v, N), 0.0, 1.0);
  let sig0 = sqrt(max(ws.slopeVar, 0.0) * 0.5 + 0.00002 + W.surf2.y * W.surf2.y);
  //
  let sig = sqrt(sig0 * sig0 + pow(W.look4.z * smoothstep(2.0, 14.0, distance(p, frame.camPos.xyz)), 2.0));
  let thetaI = acos(cosI);
  let thetaC = asin(1.0 / n);
  //
  let xs = (thetaC - thetaI) / max(sig, 1e-3);
  let pT = gaussCdf(xs);
  //
  let pdf = exp(-0.5 * xs * xs) * 0.3989423;
  let thetaT = min(thetaI - sig * pdf / max(pT, 1e-4), thetaC - 1e-3);
  //
  var Nt = N;
  if (abs(thetaT - thetaI) > 1e-5) {
    let tang = N - v * cosI;
    let tl = length(tang);
    if (tl > 1e-5) { Nt = v * cos(thetaT) + tang / tl * sin(thetaT); }
  }
  let cosIt = clamp(dot(v, Nt), 0.0, 1.0);
  let k = max(1.0 - n * n * (1.0 - cosIt * cosIt), 0.0);
  let cosT = sqrt(k);
  var t = normalize(n * v + (cosT - n * cosIt) * Nt);
  let F = fresnelExact(cosIt, n, 1.0) * W.win2.y;
  //
  let mag = n * max(cosIt, 0.2) / max(cosT, 0.15);
  let sigPix = pixAng * mag * 0.6;
  let sigSlope = sig0 * (n - 1.0) * max(cosIt, 0.3) / max(cosT, 0.3) * 1.2 * W.surf3.y;
  let sigT = sqrt(sigPix * sigPix + sigSlope * sigSlope + W.misc.x * W.misc.x);
  var sky = skyWithSun(normalize(vec3f(t.x, max(t.y, 0.01), t.z)), sigT, 1.0);
  //
  sky *= mix(0.65, 1.0, smoothstep(-0.05, 0.15, t.y));
  //
  let rim = 1.0 + W.win.y * exp(-max(thetaC - thetaI, 0.0) / 0.07);
  //
  let facet = clamp(1.0 + W.win2.x * dot(Nf.xz, normalize(W.sunDirW.xz + vec2f(1e-4))), 0.7, 1.4);
  //
  let thF = acos(clamp(dot(v, Nf), 0.0, 1.0));
  let tail = W.win2.z * gaussCdf((thetaC - thF) / 0.09) * (1.0 - pT);
  let trans = sky * (n * n) * (1.0 - F) * (pT * rim * facet + tail);
  //
  var R = reflect(v, Nf);
  if (R.y > -0.02) { R.y = -0.02; R = normalize(R); }
  //
  let refl = reflectionRadiance(p, R) * mix(1.0, W.win.z, smoothstep(0.15, 0.6, v.y));
  let Fr = mix(1.0, F, pT);
  let transB = rgbToBands(trans) * W.wb;
  return transB + refl * Fr;
}
`;
