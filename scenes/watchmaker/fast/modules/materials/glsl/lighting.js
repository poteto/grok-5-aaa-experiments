export default `
#ifndef WM_LIGHTING
#define WM_LIGHTING

//
float wmAlpha(WmSurface s) { return sqrt(wmSq(s.roughness * s.roughness) + s.alpha2); }
void wmAnisoAlpha(WmSurface s, float a, out float at, out float ab) {
  //
  float k = s.anisotropy;
  at = max(a * (1.0 - k), 0.0015);
  ab = max(a * (1.0 + k) + k * 0.15 * (1.0 - a), 0.0015);
  ab = min(ab, 1.0);
}
vec3 wmF0(WmSurface s) { return mix(vec3(s.f0), s.baseColor, s.metallic); }

vec3 wmFresnel(WmSurface s, vec3 f0, float VoH) {
  vec3 f = wmF_F82(f0, mix(vec3(1.0), s.f82, s.metallic), VoH);
#ifdef WM_THINFILM
  if (s.filmNm > 0.0) {
    //
    vec3 sf = sqrt(clamp(f0, 0.0, 0.98));
    vec3 n3 = mix(vec3(s.ior), (1.0 + sf) / (1.0 - sf) * 0.5 + 0.5, s.metallic);
    vec3 k3 = mix(vec3(0.0), 2.0 * sf / (1.0 - sf * sf) * 1.2, s.metallic);
    f = wmThinFilm(VoH, s.filmIor, s.filmK, s.filmNm, n3, k3);
  }
#endif
  return f;
}

//
vec3 wmEnergyComp(vec3 f0, float NoV, float r) {
  vec2 dfg = wmEnvBRDFApprox(NoV, r);
  float ess = dfg.x + dfg.y;
  return 1.0 + f0 * (1.0 / max(ess, 0.2) - 1.0);
}

float wmSpecOcclusion(float NoV, float ao, float a) {
  return clamp(pow(NoV + ao, exp2(-16.0 * a - 1.0)) - 1.0 + ao, 0.0, 1.0);
}


//
//
//
//
//
//
//  WM_SSS_EXTERNAL    engine blurs WmLighting.diffuse in screen space; fallback wrap off, transmission stays
#if defined(WM_SSS) && defined(WM_SSS_WRAP)
//
#if defined(WM_HAS_SSS_VISIBILITY)
vec2 wmSSSVisibility(WmLight l, vec3 N, float thickness);
#endif
vec3 wmSSSDirect(WmSurface s, vec3 V, WmLight l, float NoLraw, vec3 dc, vec3 F, out vec3 vis3, out vec3 trans) {
  float NoL = max(NoLraw, 0.0);
  vec3 w = clamp(s.sssRadius * s.curvature * 1.5, 0.0, 1.0) * s.sss;
#ifdef WM_SSS_EXTERNAL
  w = vec3(0.0);
#endif
  vec3 wrapped = clamp((NoLraw + w) / ((1.0 + w) * (1.0 + w)), 0.0, 1.0);
  vec3 fdS = dc * WM_INV_PI * (1.0 - F);
  float visS = l.visibility, visT = l.transmit;
#if defined(WM_HAS_SSS_VISIBILITY)
  vec2 vv = wmSSSVisibility(l, s.N, s.sssThickness);
  visS = vv.x; visT = vv.y;
#endif
  vis3 = mix(vec3(l.visibility), vec3(visS), s.sss);
  trans = vec3(0.0);
  if (s.translucency > 0.0) {
    float back = wmSat(-NoLraw + 0.3);
    vec3 tr = exp(-s.sssThickness / max(s.sssRadius, vec3(1e-3)));
    trans = dc * s.transColor * tr * back * s.translucency * WM_INV_PI * visT;
  }
  return fdS * mix(vec3(NoL), wrapped, s.sss);
}
vec3 wmSSSIBL(WmSurface s, vec3 V, vec3 dc, vec3 Fe, vec3 dOut) {
  vec3 tr = exp(-s.sssThickness / max(s.sssRadius, vec3(1e-3))) * s.translucency;
  return dOut + dc * s.transColor * wmEnvDiffuse(-s.N) * tr * s.ao;
}
#endif

//
//
#ifdef WM_METAL_BRDF
// metal family BRDF, defined in glsl/metalbrdf.js (included by the metal family after this chunk)
void wmMetalDirect(WmSurface s, vec3 V, WmLight l, out vec3 diff, out vec3 spec);
void wmMetalIBL(WmSurface s, vec3 V, out vec3 diff, out vec3 spec);
void wmMetalFinalize(inout WmSurface s, WmInput i, float specAA);
#endif
void wmEvalDirect(WmSurface s, vec3 V, WmLight l, out vec3 diff, out vec3 spec) {
#ifdef WM_METAL_BRDF
  wmMetalDirect(s, V, l, diff, spec); return;
#endif
  vec3 N = s.N;
  float NoLraw = dot(N, l.L);
  float NoV = max(dot(N, V), 1e-4);
  float NoL = max(NoLraw, 0.0);
  vec3 H = wmSafeNorm(V + l.L);
  float NoH = max(dot(N, H), 0.0);
  float VoH = max(dot(V, H), 0.0);
  float LoH = max(dot(l.L, H), 0.0);

  float a = wmAlpha(s);
  //
  float aL = clamp(a + l.radius * 0.5, 0.0, 1.0);
  float aNorm = wmSq(a / max(aL, 1e-4));

  vec3 f0 = wmF0(s);
  vec3 F = wmFresnel(s, f0, VoH);
  float r = sqrt(a);

  // specular
  float D, Vis;
  if (s.anisotropy > 0.001) {
    float at, ab; wmAnisoAlpha(s, aL, at, ab);
    vec3 T = s.T, B = cross(N, T);
    D = wmD_GGXAniso(NoH, dot(T, H), dot(B, H), at, ab);
    Vis = wmV_SmithGGXAniso(NoV, NoL, dot(T, V), dot(B, V), dot(T, l.L), dot(B, l.L), at, ab);
  } else {
    D = wmD_GGX(NoH, aL);
    Vis = wmV_SmithGGX(NoV, NoL, aL);
  }
  vec3 fs = D * Vis * F * aNorm;
  if (s.lobe2 > 0.0) {
    float a2 = clamp(s.lobe2Roughness * s.lobe2Roughness + l.radius * 0.5, 0.0, 1.0);
    a2 = sqrt(a2 * a2 + s.alpha2);
    float D2 = wmD_GGX(NoH, a2) * wmV_SmithGGX(NoV, NoL, a2);
    fs = mix(fs, D2 * F, s.lobe2);
  }
  fs *= wmEnergyComp(f0, NoV, r);

  //
  vec3 dc = s.baseColor * (1.0 - s.metallic) * (1.0 - s.transmission);
  float fd = wmFd_Burley(NoV, NoL, LoH, r);
  if (s.diffuseModel > 0.0) fd = mix(fd, wmFd_OrenNayar(NoV, NoL, dot(l.L, V), r), s.diffuseModel);
  vec3 fdE = dc * fd * (1.0 - F);

  vec3 dOut = fdE * NoL;
  vec3 sOut = fs * NoL;

#ifdef WM_SSS
  vec3 sssVis = vec3(l.visibility);
  vec3 sssTr = vec3(0.0);
  if (s.sss > 0.0) dOut = wmSSSDirect(s, V, l, NoLraw, dc, F, sssVis, sssTr);
#endif

  //
  if (wmMax3(s.sheenColor) > 0.0) {
#ifdef WM_SHEEN_CK
    float sh = wmD_Charlie(s.sheenRoughness, NoH) * wmV_Charlie(s.sheenRoughness, NoV, NoL);
#else
    float sh = wmD_Charlie(s.sheenRoughness, NoH) * wmV_Neubelt(NoV, NoL);
#endif
    sOut += s.sheenColor * sh * NoL;
    dOut *= 1.0 - 0.5 * wmMax3(s.sheenColor) * 0.3;
#ifdef WM_SSS
    sssTr *= 1.0 - 0.5 * wmMax3(s.sheenColor) * 0.3;
#endif
  }

  //
  if (s.coat > 0.0) {
    float cNoL = max(dot(s.coatN, l.L), 0.0);
    float cNoH = max(dot(s.coatN, H), 0.0);
    float ca = clamp(s.coatRoughness * s.coatRoughness + l.radius * 0.5, 0.002, 1.0);
    float Fc = wmF_Schlick1(s.coatF0, 1.0, LoH) * s.coat;
    float Dc = wmD_GGX(cNoH, ca) * wmV_Kelemen(LoH);
    float att = 1.0 - Fc;
    dOut *= att; sOut *= att;
#ifdef WM_SSS
    sssTr *= att;
#endif
    sOut += vec3(Dc * Fc * cNoL);
  }

#ifdef WM_SSS
  diff = (dOut * sssVis + sssTr) * l.radiance;
#else
  diff = dOut * l.radiance * l.visibility;
#endif
  spec = sOut * l.radiance * l.visibility * s.specOcclusion;
}

//
vec3 wmAnisoEnvDir(WmSurface s, vec3 V, float a, out float rOut) {
  //
  vec3 T = s.T;
  vec3 B = cross(s.N, T);
  vec3 anisoDir = B; //
  vec3 anisoT = cross(anisoDir, V);
  vec3 anisoN = cross(anisoT, anisoDir);
  float bend = s.anisotropy * clamp(5.0 * sqrt(a), 0.0, 1.0) * 0.6;
  vec3 bN = normalize(mix(s.N, anisoN, bend));
  rOut = sqrt(a) * (1.0 - s.anisotropy * 0.3);
  return reflect(-V, bN);
}

void wmEvalIBL(WmSurface s, vec3 V, out vec3 diff, out vec3 spec) {
#ifdef WM_METAL_BRDF
  wmMetalIBL(s, V, diff, spec); return;
#endif
  vec3 N = s.N;
  float NoV = max(dot(N, V), 1e-4);
  float a = wmAlpha(s);
  float r = sqrt(a);
  vec3 f0 = wmF0(s);
  vec2 dfg = wmEnvBRDFApprox(NoV, r);
  vec3 Fe = f0 * dfg.x + dfg.y;
#ifdef WM_THINFILM
  if (s.filmNm > 0.0) Fe = wmFresnel(s, f0, NoV) * (dfg.x + dfg.y);
#endif
  Fe *= mix(vec3(1.0), s.f82, s.metallic * 0.5 * (1.0 - NoV));
  vec3 R = reflect(-V, N);
  vec3 envS;
  if (s.anisotropy > 0.001) {
#ifdef WM_HAS_ANISO_ENV
    float at, ab; wmAnisoAlpha(s, a, at, ab);
    envS = wmEnvSpecularAniso(R, s.T, sqrt(at), sqrt(ab));
#else
    float ra; vec3 Ra = wmAnisoEnvDir(s, V, a, ra);
    envS = wmEnvSpecular(Ra, ra);
#endif
  } else {
    envS = wmEnvSpecular(R, r);
  }
  if (s.lobe2 > 0.0) envS = mix(envS, wmEnvSpecular(R, sqrt(sqrt(wmSq(s.lobe2Roughness * s.lobe2Roughness) + s.alpha2))), s.lobe2);
  float so = wmSpecOcclusion(NoV, s.ao, a) * s.specOcclusion;
  vec3 sOut = envS * Fe * wmEnergyComp(f0, NoV, r) * so;

  vec3 dc = s.baseColor * (1.0 - s.metallic) * (1.0 - s.transmission);
  vec3 dOut = dc * wmEnvDiffuse(N) * (1.0 - Fe) * s.ao;
#ifdef WM_SSS
  if (s.sss > 0.0) dOut = wmSSSIBL(s, V, dc, Fe, dOut);
#endif

  if (wmMax3(s.sheenColor) > 0.0) {
    //
    float rim = pow(1.0 - NoV, 4.0) * (1.0 - s.sheenRoughness * 0.5);
    sOut += s.sheenColor * wmEnvDiffuse(N) * (rim + 0.05) * s.ao;
  }

  if (s.coat > 0.0) {
    float cNoV = max(dot(s.coatN, V), 1e-4);
    float Fc = wmF_Schlick1(s.coatF0, 1.0, cNoV) * s.coat;
    vec3 Rc = reflect(-V, s.coatN);
    float cso = wmSpecOcclusion(cNoV, s.ao, s.coatRoughness * s.coatRoughness);
    dOut *= 1.0 - Fc; sOut *= 1.0 - Fc;
    sOut += wmEnvSpecular(Rc, s.coatRoughness) * Fc * cso;
  }
  diff = dOut; spec = sOut;
}

//
//
void wmFinalize(inout WmSurface s, WmInput i, float specAA) {
#ifdef WM_METAL_BRDF
  wmMetalFinalize(s, i, specAA); return;
#endif
  s.N = normalize(s.N);
  float v = wmSpecAAVariance(s.N) * specAA;
  s.alpha2 = min(s.alpha2 + v, 0.5);
  if (s.coat > 0.0) s.coatRoughness = sqrt(sqrt(wmSq(s.coatRoughness * s.coatRoughness) + wmSpecAAVariance(s.coatN) * specAA));
  //
  float nv = dot(s.N, i.V);
  if (nv < 0.02) s.N = normalize(s.N + i.V * (0.02 - nv));
  s.T = wmOrthoT(s.N, s.T);
}

//
WmLighting wmShade(WmSurface s, WmInput i) {
  WmLighting o; o.diffuse = vec3(0.0); o.specular = vec3(0.0); o.transmission = vec3(0.0);
  int n = wmLightCount();
  for (int k = 0; k < 8; k++) {
    if (k >= n) break;
    WmLight l = wmGetLight(k, i.P, s.N);
    vec3 d, sp;
    wmEvalDirect(s, i.V, l, d, sp);
    o.diffuse += d; o.specular += sp;
  }
  vec3 d, sp;
  wmEvalIBL(s, i.V, d, sp);
  o.diffuse += d; o.specular += sp;
  o.specular += s.emissive;
  return o;
}

#ifdef WM_TRANSMISSIVE
//
void wmTransmit(WmSurface s, WmInput i, inout WmLighting L);
#endif

WmLighting wmShadeAll(WmSurface s, WmInput i) {
  WmLighting L = wmShade(s, i);
#ifdef WM_TRANSMISSIVE
  wmTransmit(s, i, L);
#endif
  return L;
}
#endif
`;
