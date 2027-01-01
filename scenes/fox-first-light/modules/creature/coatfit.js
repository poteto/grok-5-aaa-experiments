export const COAT_FIT = /* wgsl */ `struct CoatR { d: vec3f, t: vec3f }

fn coatResponse(nl: f32, nv: f32, cosT: f32, h: f32, C: vec3f) -> CoatR {
  let hh = clamp(h, 0.0, 1.0);
  let mv = clamp(nv, 0.0, 1.0);
  let mt = clamp(cosT, -1.0, 1.0);
  let fade = clamp(nl * 5.0 + 3.5, 0.0, 1.0);   // 1 inside the fitted range, 0 at nl = -0.7
  let ml = clamp(nl, -0.5, 1.0);
  let x = 1.0 - hh;
  let x2 = x * x;
  let u = max(x - 0.3483, 0.0);
  let u2 = u * u;
  // single and low-order scattering: reaches below the horizon only in the outer coat
  let ef = ml + 0.5474 * hh - 0.3528;
  let v = clamp(ef * 1.769 + 0.4513, 0.0, 1.0);
  let vis = v * v * (3.0 - 2.0 * v);
  let q = (4.895 * x2 * x + 42.02 * u2) / (ef + sqrt(ef * ef + 0.005) + 0.1927);
  let g = 1.446 - mt;
  let w = max(0.07171 / (g * g) - 0.01505, 0.0);
  let s = vis * (0.2149 + hh);
  // bulk multiple scattering
  let e = ml - 0.1551 + 0.4549 * hh;
  let inc = e + sqrt(e * e + 0.012);
  let qb = (6.774 * x2 + 107.6 * u2) / (inc + 4.073);
  let gain = (0.06671 + 0.1348 * x + 0.01145 * mv) * inc;
  let c = clamp(C, vec3f(0.04), vec3f(0.9));
  let lc = -log(c);
  let S = s / (c + 0.1053) * exp(-(0.1473 * lc + 1.0) * q);
  return CoatR((gain * exp(-lc * qb) + 0.01165 * S) * fade, S * (w * fade));
}

fn coatRelief(r: CoatR, dTau: f32, C: vec3f) -> CoatR {
  let dl = clamp(dTau, -4.0, 10.0);
  let x = select(0.67 * dl / (1.0 - 0.6 * dl), dl / (1.0 + 0.15 * dl), dl > 0.0);
  let lc = -log(clamp(C, vec3f(0.04), vec3f(0.9)));
  return CoatR(r.d * exp(-(0.15 + 0.33 * lc) * x), r.t * exp(select(-0.596, -1.49, dl > 0.0) * x));
}
`;
