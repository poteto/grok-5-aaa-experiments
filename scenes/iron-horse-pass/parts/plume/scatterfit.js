//
//
//
//
//
//
//
//
//
//
//
//
//
//
export const SC_SOOT_ALBEDO = 0.45; //
export const SC_SOOT_ABSORB = 0.55;

export const SCATTER_WGSL = /* wgsl */ `// Per-ray terms. mu = dot(viewDir, toSun); viewY = viewDir.y (0 = horizontal).
struct scRayOut { pw: f32, ps: f32, l0w: f32, l1w: f32, l0s: f32, l2: f32, l3: f32, h0: f32, h1: f32, h2: f32, ef: f32, eb: f32, es: f32 };
fn scRay(mu: f32, viewY: f32) -> scRayOut {
  let m = clamp(mu, -1.0, 1.0);
  let om = max(1.0 - m, 0.00004);
  let m2 = m * m;
  let t0 = 0.00033924 + 1.9632 * om;
  let pa = 0.0015462 / (t0 * sqrt(t0));
  let t1 = 0.21907 + 1.0639 * om;
  let pb = 0.0024031 / (t1 * sqrt(t1)) * (1.0 + 19.355 * m2);
  let pw = pa + pb;
  let t2 = 0.16 + 1.2 * om;
  let pc = 0.05093 / (t2 * sqrt(t2));
  let ps = pc;
  let t3 = 0.004225 + 1.87 * om;
  let qa = 0.0069784 / (t3 * sqrt(t3));
  let t4 = 0.28837 + 0.926 * om;
  let qb = 0.046138 / (t4 * sqrt(t4)) * (1.0 + 4.1004 * m2);
  let l0w = (qa + qb) * (1.0 + -0.1531 * m);
  let t5 = 0.5184 + 0.56 * om;
  let qc = 0.056246 / (t5 * sqrt(t5)) * (1.0 + 0.7 * m2);
  let l1w = qc * (1.0 + 0.9 * m);
  let t6 = 0.3025 + 0.9 * om;
  let qd = 0.28526 / (t6 * sqrt(t6));
  let l0s = qd;
  let l2 = 0.061071 * (1.0 + 0.76679 * m);
  let l3 = 0.12096 * (1.0 + -0.9 * m);
  let v = clamp(viewY, -1.0, 1.0);
  let av = abs(v);
  let h0 = 0.50 * v * av / (v * v + 0.003);
  let h1 = 0.62 * v / (av + 0.45);
  let h2 = v * (1.44 - 0.846 * av + 0.154 * av * av);
  let fp = max(m, 0.0);
  let fm = max(-m, 0.0);
  let ef = fp * fp;
  let eb = fm * fm;
  let es = 1.0 - m2;
  return scRayOut(pw, ps, l0w, l1w, l0s, l2, l3, h0, h1, h2, ef, eb, es);
}
// Stand-in for tauV when the caller has none.
fn scGuessV(ef: f32, eb: f32, es: f32, tauL: f32, tauB: f32, tauLoc: f32) -> f32 {
  let a = max(tauL, 0.0);
  let b = max(tauB, 0.0);
  let gv = ef * a + eb * b + es * 1.3856 * max(tauLoc, 0.0);
  return gv;
}
// Returns sun (x Esun*vis), sky (x Lsky) and gnd (x Lground) weights.
struct scEvalOut { sun: f32, sky: f32, gnd: f32 };
fn scEval(pw: f32, ps: f32, l0w: f32, l1w: f32, l0s: f32, l2: f32, l3: f32, h0: f32, h1: f32, h2: f32, sigmaW: f32, sigmaS: f32, tauL: f32, tauLabs: f32, tauB: f32, tauUp: f32, tauDn: f32, tauLoc: f32, tauV: f32) -> scEvalOut {
  let sw = max(sigmaW, 0.0);
  let ss = max(sigmaS, 0.0);
  let a = clamp(tauL, 0.0, 1000.0);
  let ta = clamp(tauLabs, 0.0, a);
  let b = clamp(tauB, 0.0, 1000.0);
  let u = clamp(tauUp, 0.0, 1000.0);
  let d = clamp(tauDn, 0.0, 1000.0);
  let S = clamp(tauLoc, 0.0, 1000.0);
  let v = clamp(tauV, 0.0, 1000.0);
  let ist = 1.0 / max(sw + ss, 0.000000001);
  let sca = sw + 0.45 * ss;
  let w = sca * ist;
  let ca = 0.55 * ss * ist;
  let fw = sw / max(sca, 0.000000001);
  let s1 = (fw * pw + (1.0 - fw) * ps) * w * exp(-a);
  // absorption along the light column and locally (similarity theory)
  let cc = min((ta + 0.5 * ca) / (a + 0.5), 0.55);
  let kap = sqrt(cc * (cc + (1.0 - cc) * (0.146 + 0.46 * cc)) + 0.000000001);
  let kl = sqrt(ca * (ca + w * (0.4 - 0.254 * fw)) + 0.000000001);
  let bl = ca * ca / (kl * kl);
  // material far ahead along a long view path adds less than the same depth in a compact body
  let vcap = 2.4455 * S + 0.66823;
  let vs = v * vcap / (v + vcap);
  // low orders
  let x0 = 1.7356 * a + 0.39491 * S;
  let g0 = vs + 0.07712;
  let l0 = x0 * g0 * (1.0 - cc) / ((1.0 + x0) * (g0 + 1.0) * (1.0 + 1.0707 * ca * min(vs, 3.0))) * exp(-0.38923 * a - 0.6396 * ta);
  // middle orders
  let x1 = 0.3931 * a + 0.015533 * S;
  let y1 = x1 * x1;
  let g1 = vs + 0.1329;
  let l1 = y1 * g1 / ((1.0 + y1) * (g1 + 1.0)) * exp(-0.15346 * a - 0.73664 * ta);
  // diffuse light gathered from ahead along the view ray
  let x2r = 0.008183 * a + 0.22792 * vs;
  let x2 = x2r / (1.0 + 3.0406 * bl * x2r);
  let y2 = x2 * x2;
  let m2 = y2 / ((1.0 + y2) * (1.0 + 0.077308 * a)) * exp(-0.37447 * kap * a);
  // light returned from the lit side
  let x3r = 0.0066282 * b + 0.0094456 * S + 0.038002 * vs;
  let x3 = x3r / (1.0 + 4.7001 * bl * x3r);
  let y3 = x3 * x3;
  let m3 = y3 / ((1.0 + y3) * (1.0 + 0.36983 * a)) * exp(-2.7203 * kap * a);
  let sun = s1 + w * (mix(l0s, l0w, fw) * l0 + fw * l1w * l1 + l2 * m2 + l3 * m3);
  // sky and ground
  let pos = clamp(1.15 * (d - u) * v / ((u + d + 15.876) * (v + 2.1419)), -1.0, 1.0);
  let hv = fw * (h0 / (1.0 + 0.30521 * v) + h1 / (1.0 + 0.10759 * v)) + (1.0 - fw) * h2 / (1.0 + 0.2054 * v);
  let A = pos + hv * (1.0 - abs(pos));
  let up = 0.5 + 0.5 * A;
  let g = w / (1.0 + 2.6287 * bl * (1.0 - exp(-0.045699 * (v + S))));
  let base = 0.40979 * min(u, d) + 0.49663 * min(v, 4.0399);
  let kk = 0.36327 * kl;
  let sky = g * up * exp(-kk * (0.59021 * u + base));
  let gnd = g * (1.0 - up) * exp(-kk * (0.59021 * d + base));
  return scEvalOut(sun, sky, gnd);
}
// Plume shadow transmittance. tau, tauAbs along the sun ray; dist = receiver distance behind the plume in plume radii.
`;
