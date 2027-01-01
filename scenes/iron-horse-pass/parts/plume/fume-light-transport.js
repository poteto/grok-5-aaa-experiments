//
//
//
//

export const FLM = {
  flTr: 0.45, //
  flTau: 2.2, //
  flLift: 0.7, //
  flOct: 0.5, //
  flAmb: 0.16, //
  flExpo: 1.0, //
  flLobeT: 1.4, //
  flFwd: 0.45, //
  flTrN: 0.7, //
  flLo: 0.42, //
  flToe: 0.18, //
  flGam: 0.7, //
  flDeep: 0.1, //
};

export const flmWGSL = (K, NS) => /*wgsl*/ `
struct FLTr { sun: f32, ms: f32, sky: f32, tau: f32, conf: f32, vert: f32 };
fn flHG(g: f32, mu: f32) -> f32 { return (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * mu, 1e-3), 1.5); }
fn flNorm(v: vec3f) -> vec3f { return v / max(length(v), 1e-4); }

// extra: optical depth of billow relief at this point; alb: single-scattering albedo
fn flLight(l: vec3f, ld: vec3f, R: f32, extra: f32, alb: f32) -> FLTr {
  var o: FLTr;
  let L0 = ldir(frame.sunDir.xyz);
  let mu = dot(ld, L0);
  let L = flNorm(vec3f(L0.x, L0.y + ${K.flLift}, L0.z));
  let up = vec3f(0.0, 1.0, 0.0);
  let sd = flNorm(cross(L, up) + vec3f(1e-3, 0.0, 0.0));
  let su = cross(sd, L);
  let p = l + ld * (${K.flDeep} * R);

  // reference density of this stretch of body
  let u = toU(l.x); let sp = spineAt(u);
  let c = vec3f(l.x, sp.xy);
  var emax = max(flE(p), flE(c));
  emax = max(emax, max(flE(c + up * 0.6 * R), flE(c - up * 0.5 * R)));
  emax = max(emax, max(flE(p + ld * 0.7 * R), flE(p - up * 0.6 * R)));
  let sig = ${K.flTau} / (R * max(emax, 0.15 / R));
  o.conf = smoothstep(0.02, 0.3, emax * R);

  // optical depth toward the sun, in a narrow cone
  var tau = 0.0; var t = 0.0; var st = 0.12 * R;
  for (var i = 0; i < 9; i++) {
    let fi = f32(i); let an = fi * 2.39996;
    let q = p + L * (t + 0.5 * st) + (sd * cos(an) + su * sin(an)) * (0.18 * t);
    tau += min(flE(q) * sig, 2.0 * ${K.flTau} / R) * st;
    t += st; st *= 1.45;
  }
  tau = max(tau + extra, 0.0);
  o.tau = tau;

  // single scattering and four octaves of multiple scattering
  var a = 1.0; var b = 1.0; var g = ${K.flFwd}; var ms = 0.0; var norm_ = 0.0; var w = 1.0;
  for (var i = 0; i < 5; i++) {
    let ph = mix(flHG(g, mu), flHG(-0.4 * g, mu), 0.3);
    let s = a * w * exp(-b * tau) * min(ph, 3.0);
    if (i == 0) { o.sun = s; } else { ms += s; }
    norm_ += a;
    a *= ${K.flOct}; b *= ${K.flOct}; g *= ${K.flOct}; w *= alb;
  }
  // relative to the same light with nothing in the way, so the level holds from every side
  var full = 0.0; a = 1.0; g = ${K.flFwd};
  for (var i = 0; i < 5; i++) { full += a * min(mix(flHG(g, mu), flHG(-0.4 * g, mu), 0.3), 3.0); a *= ${K.flOct}; g *= ${K.flOct}; }
  o.sun /= full; o.ms = ms / full;

  // sky, dimmed by the density above
  var tu = 0.0; t = 0.0; st = 0.2 * R;
  for (var i = 0; i < 6; i++) {
    let an = f32(i) * 2.39996;
    let q = p + up * (t + 0.5 * st) + vec3f(cos(an), 0.0, sin(an)) * (0.5 * t);
    tu += min(flE(q) * sig, 2.0 * ${K.flTau} / R) * st;
    t += st; st *= 1.5;
  }
  tu = max(tu + 0.5 * extra, 0.0);
  o.sky = 0.35 + 0.65 * exp(-0.35 * tu);

  // balance of density above and below, across the view: -1 under the whole body, 1 on top of it
  let vu = flNorm(up - ld * dot(up, ld) + vec3f(1e-3, 0.0, 0.0));
  var above = 0.0; var below = 0.0;
  for (var i = 1; i < 7; i++) {
    let d = vu * (f32(i) * 0.35 * R);
    above += flE(l + d + ld * 0.3 * R) + flE(l + d - ld * 0.3 * R);
    below += flE(l - d + ld * 0.3 * R) + flE(l - d - ld * 0.3 * R);
  }
  o.vert = (below - above) / (below + above + 0.5 * emax);
  return o;
}
`;
