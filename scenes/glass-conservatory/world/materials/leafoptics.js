export const LEAF_OPTICS = /* wgsl */ `
const OXA0: vec4f = vec4f(0.9267, 1.0085, 1.0717, 0.0000); const OXB0: vec4f = vec4f(0.0124, 1.0000, 0.9000, 0.0624);
const OXA1: vec4f = vec4f(1.3031, 0.9443, 1.1876, 0.0000); const OXB1: vec4f = vec4f(-0.0182, 0.5000, 1.2000, -0.0182);
const OXA2: vec4f = vec4f(0.9999, 0.9939, 1.1452, 0.4500); const OXB2: vec4f = vec4f(-0.0133, 1.0000, 0.6000, -0.0883);
const OXA3: vec4f = vec4f(0.9105, 1.0244, 0.7320, 0.6000); const OXB3: vec4f = vec4f(0.0638, 1.0000, 0.7000, 0.1638);
const OXA4: vec4f = vec4f(1.0214, 0.9907, 1.1290, 0.7500); const OXB4: vec4f = vec4f(0.3500, 1.0000, 1.1000, 0.8500);
const OXA5: vec4f = vec4f(1.1206, 0.9687, 1.2727, 0.6000); const OXB5: vec4f = vec4f(0.0451, 0.8000, 0.9000, 0.0451);
const OXA6: vec4f = vec4f(0.9725, 1.0102, 0.8562, 0.5000); const OXB6: vec4f = vec4f(0.1836, 1.0000, 0.8000, 0.3336);

const OX_RF: vec3f = vec3f(0.9400, 0.9150, 1.1000); const OX_RB: vec3f = vec3f(1.3000, 1.2200, 1.5700); const OX_T: vec3f = vec3f(1.3500, 1.2150, 0.5050);
const OX_CR: vec3f = vec3f(-1.1563, -1.0711, -1.0587); const OX_CT: vec3f = vec3f(-1.3364, -1.1862, -1.1985);
const OX_AR: vec3f = vec3f(-1.2959, -1.1931, -0.3365); const OX_AT: vec3f = vec3f(-1.4303, -1.2662, -1.5145);
const OX_LT: vec3f = vec3f(-1.2000, -1.0300, -1.2000);
const OX_HUE: vec3f = vec3f(0.30, -0.03, -0.25);

fn oxTri(x: f32) -> f32 { return abs(fract(x) - 0.5) * 4.0 - 1.0; }
fn oxSmooth(x: f32) -> f32 { return x * (1.5 - 0.5 * x * x); }

fn materialSurface(si: SurfaceIn) -> Surface {
  let ux = dpdx(si.uv); let uy = dpdy(si.uv); let wx = dpdx(si.wp); let wy = dpdy(si.wp);
  let ex = si.extra; let mode = i32(floor(ex.x + 0.005)); let dmg = ex.x - f32(mode);
  let mk = M.q[3].w; let tag = u32(max(ex.z + 0.0001, 0.0)); let cls = min(tag >> 5u, 31u);

  let bit = 1u << cls;
  let blade = mode == 1 || mode == 2 || (mode == 0 && !(cls - 4u < 4u && ex.w < 0.47)) || (mode == 3 && (bit & 2098432u) != 0u && ex.w > 0.39);
  if (!blade || dmg > 0.94 || mk > 1.1 || si.iparams.x > 1.5) { return baseSurface(si); }

  var CA = OXA0; var CB = OXB0;
  if ((bit & 1792u) != 0u) { CA = OXA1; CB = OXB1; } else if ((bit & 262158u) != 0u) { CA = OXA2; CB = OXB2; } else if ((bit & 2096u) != 0u) { CA = OXA3; CB = OXB3; } else if ((bit & 192u) != 0u) { CA = OXA4; CB = OXB4; } else if ((bit & 4096u) != 0u) { CA = OXA5; CB = OXB5; } else if ((bit & 1613824u) != 0u) { CA = OXA6; CB = OXB6; }
  var s = defaultSurface(si);
  let under = !si.front;
  let lr0 = fract(ex.z); let rnd = fract(lr0 + si.iparams.y * 0.618);
  let H = fract(rnd * vec4f(13.73, 29.31, 3.917, 43.17) + vec4f(0.1, 0.37, 0.71, 0.53)) - 0.5;
  let pr = fract(f32(tag & 31u) * 0.0313725 + si.iparams.y * 0.731 + 0.137);
  let P = fract(pr * vec3f(5.731, 11.37, 23.17) + vec3f(0.13, 0.57, 0.81)) - 0.5;
  let q = vec2f(si.uv.x * 2.0 - 1.0, saturate(si.uv.y)); let a = min(abs(q.x), 1.5); let sx = select(-1.0, 1.0, q.x >= 0.0);
  let fu = (abs(ux.x) + abs(uy.x)) * 2.0; let fv = abs(ux.y) + abs(uy.y); let fw = max(fu, fv);
  let near = 1.0 / (1.0 + fw * 25.0);
  let along = q.y - 0.5;
  let plain = select(1.0, 0.0, mode == 3);

  let su = vec2f(select(0.4, 0.2, mode == 0), 0.8);
  let N4 = textureSampleGrad(matTex0, repSamp, q * su * vec2f(0.5, 0.5) + vec2f(rnd * 7.1, rnd * 3.3), ux * su, uy * su);
  let nz = clamp((N4.r - 0.5) * 5.0, -1.2, 1.2); let grain = N4.g - 0.5;

  // Branches and sprays within one plant share exposure and age. Each field is offset per plant.
  let wp = select(si.wp + shadowRest, vec3f(rnd * 5.0, rnd * 3.0, 7.0), mk > 0.5); let po = pr * 9.0;
  let g1 = oxSmooth(oxTri(dot(wp, vec3f(0.93, 0.61, 0.77)) * 0.6000 + po));
  let g2 = oxSmooth(oxTri(dot(wp, vec3f(-0.67, 0.83, 0.97)) * 0.6000 + 0.3 * g1 + po * 1.7));
  let g3 = oxSmooth(oxTri(dot(wp, vec3f(0.41, -0.37, 1.21)) * 0.6000 - 0.3 * g2 + po * 2.3));
  let g4 = oxSmooth(oxTri(dot(wp, vec3f(-0.81, 0.37, -0.62)) * 0.6000 + 0.35 * g2 - po));
  let big = cls - 4u < 4u; let gk = select(1.0, 0.35, big); let jk = select(0.5, 1.3, big);
  let grp = oxSmooth(clamp((g1 + g2 + g3 * 0.6) * gk + H.w * jk, -1.0, 1.0));
  let mat = oxSmooth(clamp((g4 + g3 * 0.8 - g1 * 0.4) * 1.2 * gk + (H.x - P.y) * jk * 0.6, -1.0, 1.0));

  let fk = plain / (1.0 + fw * 8.0);
  let mw = 0.045 - 0.035 * q.y;
  let mid = (1.0 - smoothstep(mw * 0.5, mw * 1.4 + fw, a)) * fk;
  let m2 = saturate(a / (mw * 2.0));
  var lat = 0.0; var load = 0.0; var gq = vec2f(sx * 1.2 * m2 * (1.0 - m2) * fk, 0.0);
  if (mode == 1) {
    let sl = 2.2 + 1.6 * a; let ph = q.y * 9.0 - a * 2.2 - a * a * 0.8 + lr0 * 5.0 + nz * 0.12;
    let V = textureSampleGrad(matTex1, anisoSamp, vec2f(clamp(a, 0.004, 0.996), ph * 0.25),
      vec2f(ux.x * 2.0 * sx, (ux.y * 9.0 - sl * ux.x * 2.0 * sx) * 0.25), vec2f(uy.x * 2.0 * sx, (uy.y * 9.0 - sl * uy.x * 2.0 * sx) * 0.25));
    let g = V.xy * 2.0 - 1.0;
    let vr = (0.65 + 0.4 * nz) * select(0.3000, 0.6 * 0.3000, cls - 6u < 2u);
    gq += vec2f(sx * (g.x - g.y * sl * 0.144), g.y * 1.2) * vr;
    lat = V.z; load = V.w - 0.5;
  } else if (mode == 0) {
    let f = a * 7.0 + nz * 0.3; let fade = saturate(1.2 - fu * 18.0); let fr = fract(f);
    lat = (1.0 - smoothstep(0.05, 0.2, abs(fr - 0.5))) * 0.45 * fade; gq.x += sx * (fr - 0.5) * 0.3 * fade;
  } else if (mode == 2) {
    let f = q.y * 14.0 - a * 0.6 - a * a * 0.4 + nz * 0.5; let fade = saturate(1.2 - fv * 34.0);
    let t = oxTri(f) * fade * saturate(0.7 + nz * 0.5);
    lat = t * 0.25 + 0.25 * fade; load = t * 0.1; gq += vec2f(sx * -0.3, 1.0) * t * 0.22;
  }
  gq = select(gq, -gq, under);
  let cup = 0.5000 * plain * (0.6 + 0.6 * CA.w) * select(1.0, 0.5, cls - 4u < 4u);
  gq += vec2f(q.x * (1.0 + H.z), (along + q.x * H.x * 0.6) * (1.0 + H.w * 1.2) + oxSmooth(oxTri(q.y * 1.3 + H.y)) * 0.25 + nz * 0.15) * cup;

  let major = max(mid, saturate((lat - 0.45) * 2.2));
  let minor = max(lat - major, 0.0) * 0.3;

  let col = max(si.col.rgb, vec3f(0.002));
  let tr = clamp(ex.w, 0.0, 1.2);
  let age = clamp(ex.y - 0.35, -0.3, 0.35);
  let green = saturate((col.g / col.r - 1.0) * 4.0);
  let u = H.z + 0.5; let hot = (u * u - 0.333) * 3.0;
  let dL = (-(hot * 1.2 + P.z * 1.0) * 0.6500 + grp * 1.0000) * select(1.0, 0.65, big);
  let rib = saturate(1.0 - a * 3.0) * plain;
  let skew = q.x * H.x * 2.4 + nz * 0.6;
  let inner = (-along * 1.4 + rib * rib * 0.8 - 0.16 + skew + load * 1.0) * 1.3000;
  let dA = H.x * 0.3000 + P.x * 0.4000 + (grp * 0.6 - mat * 0.8) * 0.4500 + nz * 0.1000 + load * 0.25 - along * 0.8000 * 0.5;
  let hs = clamp(P.y * 1.0 + H.y * 0.5 + mat * 1.2, -1.6, 1.6) * 0.8500;
  let hv = (OX_HUE * (hs + (along * 0.8 + a * 0.3 - 0.15 + nz * 0.3) * 0.8000) - vec3f(0.022, 0.0, 0.015) * (0.8500 * 0.8500)) * green;

  let rr = col.rb / col.g;
  let pullc = clamp(-log2(rr / vec2f(0.54, 0.38)), vec2f(-1.0), vec2f(1.0));
  let pull = vec3f(pullc.x, 0.0, pullc.y) * green;
  let tip = saturate((q.y * 0.8 + a * 0.45 + nz * 0.15 - 0.85) * 3.5) * saturate((H.w + ex.y * 0.8 + mat * 0.3 - 0.6) * 5.0) * 0.6000 * green * plain;

  let lr = (OX_CR * (dA + 0.3 * 0.4500 * 0.4500) + OX_AR * (age * 0.3500) + hv + pull * 0.5000 + major * vec3f(0.4, 0.32, 0.4) + minor * 0.2 + tip * vec3f(0.9, 0.35, -0.1));
  var alb = col * select(OX_RF, OX_RB, under) * exp2(lr);
  alb *= mix(vec3f(1.0), CA.rgb, green * 1.0000);

  var lt = OX_CT * dA + OX_AT * (age * 0.3500) + OX_LT * (inner + dL * 0.3500 + CB.x + 0.2700 + (major * 1.8 + minor * 1.5) * CB.z * 1.0000)
    + hv * 0.8000 + pull * 0.8000 + tip * vec3f(0.5, 0.1, 0.3);
  lt /= 1.0 + max(lt.g, 0.0) * 0.3000;
  var T = col * OX_T * tr * exp2(max(lt, vec3f(-5.0, -3.0, -5.0))) * mix(vec3f(1.0), CA.rgb, green * 0.5);
  T.r = mix(T.r, min(T.r, T.g * 0.95), green);

  var sheen = CA.w; var live = 1.0;
  if (dmg > 0.02) {
    let e3 = a * a * a; let ne = max(q.y * q.y * q.y, e3 * 0.9) * (0.4 + dmg * 1.3) + nz * 0.16 + grain * 0.4 - (1.0 - dmg) * 0.6;
    let dead = smoothstep(0.62, 0.68, ne); let halo = smoothstep(0.42, 0.64, ne) * (1.0 - dead) * 0.6;
    alb = mix(mix(alb, vec3f(0.15, 0.125, 0.028), halo), vec3f(0.085, 0.062, 0.043) * (0.9 + grain), dead);
    T = mix(T, vec3f(0.05, 0.03, 0.014) * tr, dead);
    sheen *= 1.0 - dead; live = 1.0 - dead;
  }
  var s2 = mix(0.14, 0.0400, CA.w) * (1.0 + 0.5 * H.y + 0.3 * nz) + 0.015 * (1.0 - near);
  var even = mix(0.7500, 0.6200, CA.w);
  let sh = vec2f((a - 0.45 + H.w * 0.2) * 1.3, (q.y - 0.5 - H.w * 0.5) * 1.7); let sq = dot(sh, sh);
  let pick = saturate((H.y + P.x * 0.3 + g4 * 0.2 + 0.5 - 0.4500) * 3.0);
  var sky = sheen * (1.25 / (1.0 + sq * sq)) * pick * saturate(1.1 - major * 0.8 - load * 2.0 + nz * 0.35) * saturate(si.col.a * 4.0 - 2.4);
  if (under) { s2 = 0.2; even *= 0.8500; sky = 0.0; }
  even *= mix(0.3, 1.0, live); s2 = mix(0.4, s2, live);
  let wet = select(saturate(si.iparams.z), 0.0, under); s2 = mix(s2, 0.02, wet * 0.8);

  let c2 = cross(wy, si.n); let c1 = cross(si.n, wx); let sg = select(1.0, -1.0, dot(wx, c2) < 0.0);
  let t1 = (c2 * ux.x + c1 * uy.x) * sg; let t2 = (c2 * ux.y + c1 * uy.y) * sg;
  s.n = normalize(si.n - t1 * (inverseSqrt(max(dot(t1, t1), 1e-30)) * gq.x) - t2 * (inverseSqrt(max(dot(t2, t2), 1e-30)) * gq.y));
  s.albedo = min(alb, vec3f(0.9));
  s.transmission = clamp(T, vec3f(1e-4), vec3f(0.6));
  s.specular = 0.46;
  s.roughness = sqrt(sqrt(max(s2, 0.01)));
  s.transFwd = 0.15 + 0.15 * saturate(tr) - 0.05 * clamp(dL, -1.0, 1.0);
  s.ao = saturate(0.85 * 0.93 * (1.0 - major * 0.12));
  let dw = length(wx) + length(wy);
  let gl = green * live;
  let beam = clamp(-(dL * (1.0 - 0.3500) + inner * 0.3) - CB.w - 0.3000, -1.6, 1.3);
  s.model = vec4f(max(sky, 0.0) / (1.0 + dw * 40.0000), select(0.0, beam, live > 0.5), gl * CB.y, 10.0);
  let occl = 0.0 * clamp((-grp * 0.3 - g3 * 0.2 * gk + along * 0.45 + H.z * 0.2) * 1.0000 + (si.col.a - 0.88) * 1.2000, -0.6, 0.3000);
  s.aux = vec4f(even, occl, gl, 0.0);
  return s;
}
`;

export const withOptics = (base) => base.replace(/fn materialSurface\s*\(/, 'fn baseSurface(') + LEAF_OPTICS + '\n';
