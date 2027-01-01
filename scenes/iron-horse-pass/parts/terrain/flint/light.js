//
export const FL_BRDF = /*wgsl*/ `
const FL_PI = 3.14159265;
fn flLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn flSafe(v: vec3f, d: vec3f) -> vec3f { let l = dot(v, v); return select(d, v * inverseSqrt(max(l, 1e-12)), l > 1e-8); }
const FL_C1 = 0.28779341; const FL_C2 = 0.07248821;
fn flEFon(mu: f32, r: f32) -> f32 {
  let m = 1.0 - mu;
  let g = m * (0.0571085289 + m * (0.491881867 + m * (-0.332181442 + m * 0.0714429953)));
  return (1.0 + r * g) / (1.0 + FL_C1 * r);
}
fn flEON(rho: vec3f, r: f32, mi: f32, mo: f32, s: f32) -> vec3f {
  let st = select(s, s / max(max(mi, mo), 0.05), s > 0.0);
  let AF = 1.0 / (1.0 + FL_C1 * r);
  let fss = rho * AF * (1.0 + r * st);
  let avg = AF * (1.0 + FL_C2 * r);
  let rms = rho * rho * avg / (vec3f(1.0) - rho * (1.0 - avg));
  let fms = rms * max(1e-7, 1.0 - flEFon(mo, r)) * max(1e-7, 1.0 - flEFon(mi, r)) / max(1e-7, 1.0 - avg);
  return fss + fms;
}
fn flEONalb(rho: vec3f, r: f32, mo: f32) -> vec3f {
  let AF = 1.0 / (1.0 + FL_C1 * r); let avg = AF * (1.0 + FL_C2 * r); let E = flEFon(mo, r);
  let rms = rho * rho * avg / (vec3f(1.0) - rho * (1.0 - avg));
  return rho * E + rms * (1.0 - E);
}
fn flMulti(ao: f32, alb: vec3f) -> vec3f {
  let a = 2.0404 * alb - 0.3324; let b = -4.7951 * alb + 0.6417; let c = 2.7552 * alb + 0.6903;
  return max(vec3f(ao), ((ao * a + b) * ao + c) * ao);
}
fn flCos(nl: f32, sg: f32) -> f32 {
  if (sg < 1e-3) { return max(nl, 0.0); }
  let x = nl / sg;
  if (x > 3.0) { return nl; } if (x < -3.0) { return 0.0; }
  return sg * 0.3989 * exp(-0.5 * x * x) + nl * (1.0 / (1.0 + exp(-1.702 * x)));
}
fn flGGX(n: vec3f, v: vec3f, l: vec3f, a: f32, f0: f32) -> f32 {
  let nl = max(dot(n, l), 0.0); if (nl <= 0.0) { return 0.0; }
  let nv = max(dot(n, v), 1e-3); let h = normalize(v + l); let nh = max(dot(n, h), 0.0); let vh = max(dot(v, h), 0.0);
  let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0; let D = a2 / (FL_PI * d * d);
  let V = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2));
  let F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  return min(D * V * nl * FL_PI, 20.0) * F;
}
fn flEnvF(f0: f32, rough: f32, nv: f32) -> f32 {
  let r = rough * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
  let a004 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; let ab = vec2f(-1.04, 1.04) * a004 + r.zw;
  return f0 * ab.x + ab.y;
}
fn flCone(b: vec3f, d: vec3f, ao: f32, soft: f32) -> f32 {
  let cosA = sqrt(saturate(1.0 - ao));
  let c = dot(b, d);
  return smoothstep(cosA - soft, cosA + soft, c);
}
`;
export const FL_SHADE = /*wgsl*/ `
struct FlSurf { alb: vec3f, n: vec3f, gn: vec3f, bn: vec3f, v: vec3f, rough: f32, sky: f32, cav: f32, wet: f32, spread: f32 };
struct FlLight { L: vec3f, E: vec3f, sun: f32, irr: vec3f, bounce: vec3f, down: vec3f, spec: vec3f };
struct FlKnob { cav: f32, spec: f32, eon: f32, micro: f32, sky: f32 };
fn flAmbOf(S: FlSurf, Lt: FlLight, K: FlKnob) -> vec3f {
  let alb = mix(S.alb, 0.55 * S.alb / (1.0 - 0.45 * S.alb), saturate(S.wet));
  let cav = mix(1.0, saturate(S.cav), K.cav); let sky = mix(1.0, saturate(S.sky), K.sky);
  return Lt.irr * flMulti(mix(min(sky, cav), sky * cav, 0.55), alb);
}
fn flShadeX(S: FlSurf, Lt: FlLight, K: FlKnob, diffuseOnly: bool, X: vec4f) -> vec3f {
  let wet = saturate(S.wet);
  let alb = mix(S.alb, 0.55 * S.alb / (1.0 - 0.45 * S.alb), wet);
  let nl0 = dot(S.n, Lt.L); let nv = clamp(dot(S.n, S.v), 0.02, 1.0);
  let nl = flCos(nl0, S.spread);
  let cav = mix(1.0, saturate(S.cav), K.cav);
  let sky = mix(1.0, saturate(S.sky), K.sky);
  let ao = mix(min(sky, cav), sky * cav, 0.55);
  let aoc = flMulti(ao, alb);
  let rough = clamp(mix(S.rough, 0.3, wet * 0.8), 0.05, 1.0);
  let er = clamp(rough * K.eon + S.spread, 0.0, 1.0) * (1.0 - 0.6 * wet);
  var amb = Lt.irr * aoc;
  if (X.w > 0.0) { amb = mix(amb, X.rgb, X.w); }
  amb += Lt.bounce * (1.0 - ao) * (0.35 + 0.65 * cav);
  amb += Lt.down * mix(aoc, vec3f(1.0), 0.25);
  var dif = flEONalb(alb, er, nv) * amb;
  var vis = Lt.sun;
  if (nl > 0.0 && vis > 0.0) {
    let ms = mix(1.0, flCone(S.bn, Lt.L, mix(cav, 1.0, 0.35), 0.35), K.micro);
    let term = smoothstep(-0.12 - S.spread, 0.08 + S.spread, dot(S.gn, Lt.L));
    vis *= ms * term;
    let mi = clamp(max(nl0, nl), 0.02, 1.0);
    let s = dot(Lt.L, S.v) - nl0 * dot(S.n, S.v);
    dif += flEON(alb, er, mi, nv, s) * Lt.E * (nl * vis);
  } else { vis = 0.0; }
  if (diffuseOnly) { return dif; }
  let f0 = mix(0.03, 0.02, wet);
  let ks = mix(K.spec, 1.0, wet);
  let rr = max(rough, mix(0.55, 0.2, wet));
  let a = sqrt(min(1.0, rr * rr * rr * rr + min(2.0 * S.spread * S.spread, 0.18)));
  let fe = flEnvF(f0, rr, nv) * ks;
  let so = saturate(pow(nv + ao, exp2(-16.0 * rr - 1.0)) - 1.0 + ao);
  return dif * (1.0 - fe) + fe * Lt.spec * so + flGGX(S.n, S.v, Lt.L, a, f0) * Lt.E * (vis * ks);
}
fn flSkyShape(n: vec3f, hz: vec3f, k: f32) -> vec3f {
  let up = n.y;
  let skyW = 0.5 + 0.5 * up;
  let side = 1.0 + 0.22 * k * dot(n, hz);
  let skyC = vec3f(0.92, 1.0, 1.12) * (pow(skyW, 1.0 + 0.9 * k) * 1.6 * side);
  let gndC = vec3f(1.25, 1.0, 0.72) * ((1.0 - skyW) * 0.42);
  return skyC + gndC;
}
`;
