export default `
#ifndef WM_METALBRDF_LIB
#define WM_METALBRDF_LIB

uniform sampler2D tMetalLUT;   //
#ifndef WM_METAL_ANISO_TAPS
#ifdef WM_METAL_CLEAN
#define WM_METAL_ANISO_TAPS 4
#else
#define WM_METAL_ANISO_TAPS 6
#endif
#endif
#ifndef WM_METAL_SPECAA_K
#define WM_METAL_SPECAA_K 0.2
#endif

//
vec3 wmMetalDFG(float NoV, float alpha) {
  float y = clamp(sqrt(alpha) * 64.0, 0.5, 63.5);
  return textureLod(tMetalLUT, vec2(NoV, (192.0 + y) / 256.0), 0.0).rgb;
}
vec3 wmMetalFilm(float mu, float nm, float type) {
  float y = clamp(nm / 100.0, 0.0, 1.0) * 63.0 + 0.5;
  float x = clamp(mu, 0.0, 1.0) * 63.0 + 0.5;
  return textureLod(tMetalLUT, vec2(x / 64.0, (y + 64.0 * (type - 1.0)) / 256.0), 0.0).rgb;
}

//
vec3 wmMetalF82B(vec3 f0, vec3 tint) {
  const float mu = 1.0 / 7.0;
  float om = 1.0 - mu;
  vec3 fs = f0 + (1.0 - f0) * (om * om * om * om * om);
  return fs * (1.0 - tint) / (mu * om * om * om * om * om * om);
}
vec3 wmMetalF(WmSurface s, float mu) {
  float om = 1.0 - clamp(mu, 0.0, 1.0);
  float f5 = om * om * om * om * om;
  vec3 f = s.baseColor + (1.0 - s.baseColor) * f5 - wmMetalF82B(s.baseColor, s.f82) * mu * f5 * om;
  f = clamp(f, 0.0, 1.0);
  if (s.filmType > 0.5) f = mix(f, min(wmMetalFilm(mu, s.filmNm, s.filmType) * s.filmGain, vec3(1.0)), s.filmMix);
  return f;
}
//
vec4 wmMetalEnvF(WmSurface s, float NoV, float alpha) {
  vec3 dfg = wmMetalDFG(NoV, alpha);
  float E = dfg.x + dfg.y;
  vec3 f = s.baseColor * dfg.x + dfg.y - wmMetalF82B(s.baseColor, s.f82) * dfg.z;
  if (s.filmType > 0.5) f = mix(f, min(wmMetalFilm(NoV, s.filmNm, s.filmType) * s.filmGain, vec3(1.0)) * E, s.filmMix);
  return vec4(max(f, 0.0), E);
}
vec3 wmMetalMS(WmSurface s, float E) {
  vec3 f0 = s.baseColor;
  if (s.filmType > 0.5) f0 = mix(f0, wmMetalFilm(1.0, s.filmNm, s.filmType), s.filmMix);
  return 1.0 + f0 * (1.0 - E) / max(E, 0.05);
}

//
float wmMetalD(vec3 H, vec3 N, vec3 T, vec3 B, vec2 a) {
  return wmD_GGXAniso(dot(N, H), dot(T, H), dot(B, H), a.x, a.y);
}
float wmMetalV(vec3 V, vec3 L, vec3 N, vec3 T, vec3 B, vec2 a) {
  return wmV_SmithGGXAniso(max(dot(N, V), 1e-4), max(dot(N, L), 1e-4), dot(T, V), dot(B, V), dot(T, L), dot(B, L), a.x, a.y);
}
//
//
float wmMetalLobeLit(vec3 N, vec3 T, vec3 B, vec2 a, vec3 V, WmLight l, out vec3 Lout) {
  Lout = l.L;
  //
  vec2 aw = min(sqrt(a * a + vec2(l.radius * l.radius * 0.25)), vec2(1.0));
  vec3 H = normalize(V + l.L);
  return wmMetalD(H, N, T, B, aw) * wmMetalV(V, l.L, N, T, B, aw);
}

//
//
//
uniform vec4 uMetalInterior;   //
vec3 wmMetalEnv(vec3 R, float rough) {
  vec3 e = wmEnvSpecular(R, rough);
#ifdef WM_METAL_CLEAN
  float k = uMetalInterior.w * (1.0 - smoothstep(-0.05, 0.45, R.y));
  if (k > 0.0) {
    vec3 inner = wmEnvDiffuse(vec3(0.0, 1.0, 0.0)) * uMetalInterior.rgb * (0.75 + 0.5 * smoothstep(-0.6, 0.3, R.y));
    e = mix(e, inner, k);
  }
#endif
  return e;
}

//
vec3 wmMetalEnvAniso(vec3 N, vec3 T, vec3 B, vec3 V, vec2 a) {
  if (a.y < a.x * 1.25) return wmMetalEnv(reflect(-V, N), sqrt(sqrt(a.x * a.y)));
  const int K = WM_METAL_ANISO_TAPS;
  float tapA = max(a.x, 0.7 * a.y / float(K));
  float r = sqrt(tapA);
  vec3 acc = vec3(0.0); float wsum = 0.0;
  for (int i = 0; i < K; i++) {
    float x = 2.0 * (float(i) + 0.5) / float(K) - 1.0;
    float sl = a.y * x / sqrt(1.0 - x * x);
    vec3 h = normalize(N + B * sl);
    vec3 L = reflect(-V, h);
    float nl = dot(N, L);
    float w = clamp(nl * 8.0 + 0.5, 0.0, 1.0);
    if (nl < 0.0) L = normalize(L - N * nl * 1.5);
    acc += wmMetalEnv(L, r) * w; wsum += w;
  }
  return acc / max(wsum, 1e-3);
}

//
void wmMetalFinalize(inout WmSurface s, WmInput i, float specAA) {
  s.N = normalize(s.N);
  float nv = dot(s.N, i.V);
  if (nv < 0.02) s.N = normalize(s.N + i.V * (0.02 - nv));
  s.T = wmOrthoT(s.N, s.T);
  vec3 B = cross(s.N, s.T);
  vec3 dx = dFdx(s.N), dy = dFdy(s.N);
  vec2 vt = vec2(dot(dx, s.T), dot(dy, s.T)), vb = vec2(dot(dx, B), dot(dy, B));
  vec2 v = WM_METAL_SPECAA_K * specAA * vec2(dot(vt, vt), dot(vb, vb));
  v = min(v, vec2(0.18));
  s.alphaTB = sqrt(min(s.alphaTB * s.alphaTB + v + s.alpha2, vec2(1.0)));
  s.roughness = sqrt(sqrt(s.alphaTB.x * s.alphaTB.y));
  if (s.coat > 0.0) {
    vec3 cx = dFdx(s.coatN), cy = dFdy(s.coatN);
    float cv = min(WM_METAL_SPECAA_K * specAA * (dot(cx, cx) + dot(cy, cy)), 0.18);
    float ca = s.coatRoughness * s.coatRoughness;
    s.coatRoughness = sqrt(sqrt(ca * ca + cv));
  }
  s.scrT = wmOrthoT(s.N, s.scrT);
}

float wmMetalSpecOcc(float NoV, float ao, float a) {
  return clamp(pow(NoV + ao, exp2(-16.0 * a - 1.0)) - 1.0 + ao, 0.0, 1.0);
}

//
void wmMetalDirect(WmSurface s, vec3 V, WmLight l, out vec3 diff, out vec3 spec) {
  diff = vec3(0.0); spec = vec3(0.0);
  vec3 N = s.N, T = s.T, B = cross(N, T);
  float NoL = dot(N, l.L);
  if (NoL <= -l.radius) return;
  float NoV = max(dot(N, V), 1e-4);
  float NoLc = max(NoL, 0.0);
  vec2 a = s.alphaTB;
  //
  //
  float aIso = 0.5 * (a.x + a.y);
  vec3 L;
  float lobe = wmMetalLobeLit(N, T, B, a, V, l, L);
  vec3 H = normalize(V + L);
  vec3 F = wmMetalF(s, max(dot(V, H), 0.0));
  vec4 ef = wmMetalEnvF(s, NoV, aIso);
  vec3 ms = wmMetalMS(s, ef.w);
  vec3 sp = F * lobe;
  if (s.scrCov > 0.001) {
    vec3 sB = cross(N, s.scrT);
    vec3 L2;
    float l2 = wmMetalLobeLit(N, s.scrT, sB, s.scrAlpha, V, l, L2);
    sp = mix(sp, F * l2, s.scrCov);
  }
  if (s.haze > 0.001) {
    vec3 L3;
    float l3 = wmMetalLobeLit(N, T, B, vec2(s.hazeAlpha), V, l, L3);
    sp = mix(sp, F * l3, s.haze);
  }
  sp *= ms * max(dot(N, L), 0.0);
  //
  vec3 dd = vec3(0.0);
  if (s.dust > 0.001) {
    vec3 Hh = normalize(V + l.L);
    float sh = wmD_Charlie(0.5, max(dot(N, Hh), 0.0)) * wmV_Neubelt(NoV, max(NoLc, 1e-3));
    dd = (s.dustColor * WM_INV_PI + vec3(0.35) * sh) * NoLc * s.dust;
    sp *= 1.0 - s.dust;
  }
  if (s.coat > 0.0) {
    float cNoL = max(dot(s.coatN, l.L), 0.0);
    vec3 Hc = normalize(V + l.L);
    float ca = s.coatRoughness * s.coatRoughness;
    //
    float caw = min(sqrt(ca * ca + l.radius * l.radius * 0.25), 1.0);
    float Fc = wmF_Schlick1(s.coatF0, 1.0, max(dot(l.L, Hc), 0.0)) * s.coat;
    float Dc = wmD_GGX(max(dot(s.coatN, Hc), 0.0), caw) * wmV_Kelemen(max(dot(l.L, Hc), 0.0));
    sp *= 1.0 - Fc; dd *= 1.0 - Fc;
    sp += vec3(Dc * Fc * cNoL);
  }
  diff = dd * l.radiance * l.visibility;
  spec = sp * l.radiance * l.visibility * s.specOcclusion;
}

//
void wmMetalIBL(WmSurface s, vec3 V, out vec3 diff, out vec3 spec) {
  vec3 N = s.N, T = s.T, B = cross(N, T);
  float NoV = max(dot(N, V), 1e-4);
  vec2 a = s.alphaTB;
  float aIso = 0.5 * (a.x + a.y);
  vec4 ef = wmMetalEnvF(s, NoV, aIso);
  vec3 env = wmMetalEnvAniso(N, T, B, V, a);
  if (s.scrCov > 0.001) {
    vec3 sB = cross(N, s.scrT);
    env = mix(env, wmMetalEnvAniso(N, s.scrT, sB, V, s.scrAlpha), s.scrCov);
  }
  if (s.haze > 0.001) env = mix(env, wmMetalEnv(reflect(-V, N), sqrt(s.hazeAlpha)), s.haze);
  float so = wmMetalSpecOcc(NoV, s.ao, aIso) * s.specOcclusion;
  vec3 sp = env * ef.rgb * wmMetalMS(s, ef.w) * so;
  vec3 dd = vec3(0.0);
  if (s.dust > 0.001) {
    float rim = pow(1.0 - NoV, 3.0);
    dd = wmEnvDiffuse(N) * (s.dustColor + vec3(0.25) * rim) * s.dust * s.ao;
    sp *= 1.0 - s.dust;
  }
  if (s.coat > 0.0) {
    float cNoV = max(dot(s.coatN, V), 1e-4);
    float Fc = wmF_Schlick1(s.coatF0, 1.0, cNoV) * s.coat;
    float cso = wmMetalSpecOcc(cNoV, s.ao, s.coatRoughness * s.coatRoughness);
    sp *= 1.0 - Fc; dd *= 1.0 - Fc;
    sp += wmEnvSpecular(reflect(-V, s.coatN), s.coatRoughness) * Fc * cso;
  }
  diff = dd; spec = sp;
}
#endif
`;
