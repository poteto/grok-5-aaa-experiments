export const ENGINE_ADAPTER_V1 = `
#ifndef WM_ENGINE_ADAPTER
#define WM_ENGINE_ADAPTER
#define WM_HAS_ANISO_ENV 1
vec3 wmEngAnisoN = vec3(0.0, 1.0, 0.0);
vec3 wmEngAnisoV = vec3(0.0, 0.0, 1.0);
int wmLightCount() { return int(uMisc.y + 0.5); }

float wmEngShadow(int i, vec3 P, vec3 N, float NoL) {
#ifdef RECEIVE_SHADOW
  if (uLightColor[i].w >= 0.0) return shadowPCF(int(uLightColor[i].w), P, N, max(NoL, 0.0));
#endif
  return 1.0;
}

WmLight wmGetLight(int idx, vec3 P, vec3 N) {
  LightSample ls = sampleLight(idx, P, N);
  WmLight l;
  l.L = ls.L;
  l.radiance = ls.irradiance;
  float NoL = dot(N, ls.L);
  l.visibility = wmEngShadow(idx, P, N, NoL);
  //
  float rad = uLightParams[idx].z;
  int type = int(uLightPos[idx].w + 0.5);
  l.radius = type == 0 ? 0.01 : clamp(rad / max(ls.dist, 1e-3), 0.0, 0.5);
  if (type == 3) l.radius = clamp(0.5 * sqrt(uLightParams[idx].x * uLightParams[idx].y) / max(ls.dist, 1e-3), 0.0, 0.5);
  l.transmit = l.visibility;
  return l;
}
vec3 wmEnvDiffuse(vec3 N) { return envIrradiance(N); }
vec3 wmEnvSpecular(vec3 R, float rough) { return envSpecular(R, rough); }

//
vec3 wmEnvSpecularAniso(vec3 R, vec3 T, float rT, float rB) {
  float at = rT * rT, ab = rB * rB;
  vec3 N = wmEngAnisoN;
  vec3 V = wmEngAnisoV;
  vec3 B = normalize(cross(N, T));
  float rl = sqrt(max(at, 0.7 * ab / 8.0));
  vec3 acc = vec3(0.0);
  const int K = 8;
  for (int k = 0; k < K; k++) {
    float x = 2.0 * (float(k) + 0.5) / float(K) - 1.0;
    x *= 0.92;
    float s = ab * x / sqrt(1.0 - x * x);
    vec3 h = normalize(N + B * s);
    vec3 d = reflect(-V, h);
    if (dot(d, N) < 0.0) d = reflect(d, N);
    acc += envSpecular(d, rl);
  }
  return acc / float(K);
}
vec3 wmBackground(vec3 P, vec3 dir, float rough, float dist) {
  return envSpecular(dir, rough);
}
#endif
`;
