export const SHADE_WGSL = `
struct SoftSurf {
  albedo: vec3f,     //
  N: vec3f,
  V: vec3f,
  rough: f32,
  spec: f32,         //
  trans: f32,        //
  thickMM: f32,      //
  ldMM: vec3f,       //
  ao: f32,
  fluor: vec3f,      //
  fluorExc: vec3f,   //
  sheen: f32,
  wrap: f32,
  cav: f32,          //
  fine: f32,         //
};

//
fn softShadow4(wp: vec3f, c: i32) -> f32 {
  let lp = frame.shadowMat[c] * vec4f(wp, 1.0);
  let uv = vec2f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || lp.z > 1.0) { return -1.0; }
  let texel = select(frame.shadowParams.y, frame.shadowParams.z, c == 1);
  let z = lp.z - shadowDepthScale(c) * texel * 0.75;
  let o = 1.6 / vec2f(textureDimensions(shadowMap));
  return 0.25 * (textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(o.x, 0.4 * o.y), c, z)
    + textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(-0.4 * o.x, o.y), c, z)
    + textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(-o.x, -0.4 * o.y), c, z)
    + textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(0.4 * o.x, -o.y), c, z));
}
fn softShadowBack(wp: vec3f) -> f32 {
  if (frame.shadowParams.w < 0.5) { return 1.0; }
  let d = distance(wp, frame.camPos.xyz);
  if (d < frame.shadowParams.x) {
    let a = softShadow4(wp, 0);
    if (a >= 0.0) {
      let blend = smoothstep(frame.shadowParams.x * 0.8, frame.shadowParams.x, d);
      if (blend <= 0.0) { return a; }
      let b = softShadow4(wp, 1);
      return mix(a, select(b, 1.0, b < 0.0), blend);
    }
  }
  let b = softShadow4(wp, 1);
  return select(b, 1.0, b < 0.0);
}

//
//
//
fn softCaustic(wp: vec3f, N: vec3f, L: vec3f, fine: f32, trans: f32) -> vec3f {
  let face = mix(1.0, smoothstep(-0.6, 0.8, dot(N, L)), fine);
  let c = mix(vec3f(1.0), causticFactor(wp, normalize(mix(N, L, fine) + L * 1e-3)), face);
  let k = max(fine, 0.5 * trans);
  let dev = c - vec3f(1.0);
  return vec3f(1.0) + mix(dev, dev / (vec3f(1.0) + 1.5 * abs(dev)), k);
}

//
//
//
//
fn tentacleShade(s: SoftSurf, sunC: vec3f, sh: f32, amb: vec3f, ambB: vec3f) -> vec3f {
  let nl = dot(s.N, frame.sunDir.xyz);
  let nv = clamp(dot(s.N, s.V), 0.0, 1.0);
  let fine = clamp(s.fine, 0.0, 1.0);
  let ao = s.ao;
  let open = ao * ao * (3.0 - 2.0 * ao);

  let peak = max(max(s.albedo.r, max(s.albedo.g, s.albedo.b)), 1e-3);
  let tint = s.albedo / peak;
  //
  let flank = mix(0.4, 1.0 - nv * nv, clamp(s.rough, 0.0, 1.0) * (1.0 - fine));
  let tr = exp(-vec3f(s.thickMM * mix(1.4, 0.6, flank)) / s.ldMM);
  let R = s.albedo * mix(vec3f(1.0), vec3f(1.0) - tr * tr * 0.85, s.trans) * mix(mix(vec3f(1.0), tint, 0.5) * 0.92, vec3f(1.0), flank);
  let tcol = tr * s.trans * mix(tint * tint, mix(tint * tint, tint, 0.6), flank) * (0.3 + 0.9 * peak);

  let E = sunC * sh;
  var col = R * E * max((nl + s.wrap) / (1.0 + s.wrap), 0.0) * mix(0.25, 1.0, open);

  //
  let cosT = clamp(dot(-frame.sunDir.xyz, s.V), -1.0, 1.0);
  let hd = 1.25 - cosT;
  let hg = min(mix(4.0, 1.6, fine), 0.75 / (hd * sqrt(hd)));
  let back = mix(0.2 + 0.8 * clamp(0.5 - 0.5 * nl, 0.0, 1.0), 0.55, fine);
  col += tcol * sunC * mix(sh, 1.0, 0.15) * back * mix(1.0, hg, mix(0.6, 0.35, fine)) * (1.0 + 0.8 * flank) * mix(0.1, 1.0, open);

  //
  //
  col += R * amb * mix(mix(vec3f(1.0), tint, 0.6), vec3f(1.0), open) * (0.08 + 0.92 * ao);
  col += tcol * ambB * (0.38 + 0.8 * flank) * (0.05 + 0.95 * open) * s.sheen * 2.0;
  col += s.fluor * dot(s.fluorExc, E * (0.5 + 0.5 * nl) * open + amb * ao);
  return max(col, vec3f(0.0)) / PI;
}

//
var<private> sheetDens: f32 = 0.5;
fn softShade(sIn: SoftSurf, wp: vec3f) -> vec3f {
  var s = sIn;
  let mode = floor(s.wrap / 4.0 + 0.01);
  s.wrap = s.wrap - mode * 4.0;
  s.albedo = clamp(s.albedo, vec3f(0.0), vec3f(1.0));
  s.trans = clamp(s.trans, 0.0, 1.0);
  s.thickMM = max(s.thickMM, 0.0);
  s.ldMM = max(s.ldMM, vec3f(0.05));
  s.ao = clamp(s.ao, 0.0, 1.0);
  s.cav = clamp(s.cav, 0.0, 1.0);
  s.sheen = clamp(s.sheen, 0.0, 1.0);
  s.spec = clamp(s.spec, 0.0, 1.0);
  s.wrap = clamp(s.wrap, 0.0, 1.0);
  s.fluor = max(s.fluor, vec3f(0.0));
  let N = s.N; let V = s.V; let L = frame.sunDir.xyz;
  let nl = dot(N, L);
  let nv = clamp(dot(N, V), 1e-3, 1.0);
  let sunE = sunIrradiance(wp);
  let caus = softCaustic(wp, N, L, clamp(s.fine, 0.0, 1.0), s.trans);
  // part modes
  if (mode > 0.5) {
    let ambA = ambientIrradiance(wp, N);
    if (mode > 1.5) {
      //
      let dirA = 0.55 + 0.45 * clamp(dot(N, normalize(L + vec3f(0.0, 0.5, 0.0))) * 0.5 + 0.5, 0.0, 1.0);
      let dA = max((nl + s.wrap) / (1.0 + s.wrap), 0.0);
      var shA = 0.0;
      if (dA > 0.0) { shA = softShadowBack(wp + N * 0.01); }
      return max(s.albedo * s.ao * (sunE * caus * shA * dA + ambA * dirA * 1.25), vec3f(0.0)) / PI;
    }
    let ambT = ambientIrradiance(wp, normalize(vec3f(0.0, 0.9, 0.0) - V * 0.8 - N * (0.4 * (1.0 - clamp(s.fine, 0.0, 1.0)))));
    return tentacleShade(s, sunE * caus, softShadowBack(wp + L * 0.025), ambA, ambT);
  }
  let sh = sunShadowSoft(wp, N, 1.5);

  //
  let tr = exp(-vec3f(s.thickMM) / max(s.ldMM, vec3f(0.05)));
  let T = tr * s.trans;
  let R = s.albedo * mix(vec3f(1.0), (vec3f(1.0) - tr * tr * 0.85), s.trans);

  let w = s.wrap;
  let wrapD = max((nl + w) / (1.0 + w), 0.0);
  var col = R * sunE * sh * caus * wrapD * s.cav;

  //
  let back = clamp(0.5 - 0.5 * nl, 0.0, 1.0);
  let cosT = clamp(dot(-L, V), -1.0, 1.0);
  let g = 0.6;
  let hg = min(8.0, (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * cosT, 1e-4), 1.5));
  var shB = sh;
  if (s.trans > 0.0) { shB = softShadowBack(wp + L * 0.02); }
  let tcol = T * mix(vec3f(1.0), s.albedo / max(max(s.albedo.r, max(s.albedo.g, s.albedo.b)), 1e-3), 0.75);
  col += tcol * sunE * mix(shB, 1.0, 0.15) * caus * back * mix(1.0, hg, 0.4) * 1.6;

  //
  let H = normalize(V + L);
  let rough = clamp(s.rough, 0.08, 1.0);
  let a = rough * rough;
  let nh = max(dot(N, H), 0.0);
  let nlp = max(nl, 0.0);
  let f0 = 0.08 * s.spec;
  let f90 = clamp(f0 * 25.0, 0.0, 1.0);
  let F = f0 + (max(f90, f0) - f0) * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  col += vec3f(dGGX(nh, a) * vSmith(nv, nlp, a) * F * nlp * PI) * sunE * sh * caus;
  //
  if (s.sheen > 0.0) {
    col += s.sheen * mix(s.albedo, vec3f(1.0), 0.25) * sheenCharlie(nh, nlp, nv, max(rough, 0.3)) * sunE * sh * caus * nlp * PI;
  }

  //
  let amb = ambientIrradiance(wp, N);
  let ambB = ambientIrradiance(wp, -N);
  col += R * amb * s.ao;
  col += tcol * ambB * 0.5 * s.ao;
  //
  col += s.sheen * s.albedo * amb * pow(1.0 - nv, 3.0) * s.ao;

  //
  let exc = dot(s.fluorExc, sunE * sh * caus * (0.5 + 0.5 * nl) + amb * s.ao);
  col += s.fluor * exc;

  return max(col, vec3f(0.0)) / PI;
}
`;
