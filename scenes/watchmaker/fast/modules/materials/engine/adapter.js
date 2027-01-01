export const ENGINE_ADAPTER = `
#ifndef WM_ENGINE_ADAPTER
#define WM_ENGINE_ADAPTER
#define WM_ENGINE_V2 1
#define WM_HAS_ANISO_ENV 1
#define WM_HAS_THICKNESS 1
#define WM_HAS_SCENE_COPY 1

//
vec3 wmEngGeomN = vec3(0.0, 1.0, 0.0);
vec3 wmEngShadeN = vec3(0.0, 1.0, 0.0);
vec3 wmEngV = vec3(0.0, 0.0, 1.0);
vec3 wmEngBent = vec3(0.0, 1.0, 0.0);
float wmEngTransThick = 0.0;   //
vec4 wmEngInstCustom = vec4(0.0);
float wmEngTime = 0.0;

//
int wmEngLightIdx = 0;
int wmEngShadowIdx = -1;
vec3 wmEngLightP = vec3(0.0);
EngineLight wmEngLight;

int wmLightCount() { return engineLightCount(); }

float wmEngTransmit(int sidx, vec3 P, vec3 N, float thickness) {
#ifdef RECEIVE_SHADOW
  if (sidx >= 0) return engineShadowTransmit(sidx, P, N, thickness);
#endif
  return 1.0;
}

WmLight wmGetLight(int idx, vec3 P, vec3 N) {
  EngineLight e = engineGetLight(idx, P, wmEngGeomN);
#ifdef RECEIVE_SHADOW
  //
  if (e.shadowIndex >= 0 && dot(wmEngGeomN, e.L) <= 0.0 && dot(N, e.L) > 0.0) {
    e.visibility = engineShadow(e.shadowIndex, P, wmEngGeomN, 0.0);
    if (e.shadowIndex == 0) e.visibility *= engineContactShadow();
  }
#endif
  wmEngLight = e;
  wmEngLightIdx = idx;
  wmEngShadowIdx = e.shadowIndex;
  wmEngLightP = P;
  WmLight l;
  l.L = e.L;
  l.radiance = e.radiance;
  l.visibility = e.visibility;
  l.radius = e.angularRadius;
  //
  if (e.type == ENGINE_LIGHT_DIRECTIONAL && l.radius > 1.0) l.radius = 0.0;
  l.transmit = e.transmit;
  if (wmEngTransThick > 0.0) {
    //
    l.transmit = wmEngTransmit(e.shadowIndex, P, wmEngGeomN, wmEngTransThick);
  }
  return l;
}

#ifdef WM_SSS
#define WM_HAS_SSS_VISIBILITY 1
//
vec2 wmSSSVisibility(WmLight l, vec3 N, float thickness) {
  if (wmEngShadowIdx < 0) return vec2(l.visibility, l.transmit);
  float vs = max(l.visibility, wmEngTransmit(wmEngShadowIdx, wmEngLightP, wmEngGeomN, 2.5));
  float vt = wmEngTransmit(wmEngShadowIdx, wmEngLightP, wmEngGeomN, clamp(thickness, 0.5, 12.0));
  return vec2(vs, vt);
}
#endif

vec3 wmEnvDiffuse(vec3 N) {
#ifdef ENGINE_HAS_BENT_NORMAL
  if (dot(N, wmEngShadeN) > 0.7) N = normalize(N + (wmEngBent - wmEngShadeN));
#endif
  return engineEnvDiffuse(N);
}
vec3 wmEnvSpecular(vec3 R, float rough) { return engineEnvSpecular(R, rough); }

//
//
//
vec3 wmEnvSpecularAniso(vec3 R, vec3 T, float rT, float rB) {
  float at = rT * rT, ab = rB * rB;
  float aMin = min(at, ab), aMax = max(at, ab);
  float excess = sqrt(max(aMax * aMax - aMin * aMin, 0.0));
  vec3 iso = engineEnvSpecular(R, sqrt(sqrt(at * ab)));
  float k = smoothstep(0.35, 1.2, excess / max(aMin, 1e-4));
  if (k <= 0.0) return iso;
  float aMaj = max(excess, aMin * 1.001);
  vec3 an = ab >= at ? engineEnvSpecularAniso(wmEngShadeN, wmEngV, T, aMin, aMaj)
                     : engineEnvSpecularAniso(wmEngShadeN, wmEngV, T, aMaj, aMin);
  return mix(iso, an, k);
}

//
bool wmHasSceneCopy() {
#ifdef ENGINE_HAS_SCENE_COPY
  return engineHasSceneCopy();
#else
  return false;
#endif
}

#ifdef ENGINE_HAS_SCENE_COPY
vec2 wmEngProject(vec3 Q) { vec4 c = uViewProj * vec4(Q, 1.0); return c.xy / c.w * 0.5 + 0.5; }
//
//
vec3 wmEngBackground(vec3 P, vec3 dir, float rough, float dist) {
  vec3 env = engineEnvSpecular(dir, rough);
  float zP = -(uView * vec4(P, 1.0)).z;
  vec3 vd = (uView * vec4(dir, 0.0)).xyz;
  vec2 uv = wmEngProject(P + dir * max(dist, 0.5));
  for (int k = 0; k < 2; k++) {
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
    float zs = engineSceneDepth(uv);
    if (zs < zP) break;
    float denom = -vd.z;
    if (abs(denom) < 1e-3) break;
    float t = (zs - zP) / denom;
    if (t <= 0.0) break;
    t = min(t, max(dist * 4.0, 50.0));
    uv = wmEngProject(P + dir * t);
  }
  vec2 e = smoothstep(vec2(0.0), vec2(0.04), uv) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - uv);
  float inside = e.x * e.y;
  if (inside <= 0.0) return env;
  float lod = rough * uSceneCopyInfo.x;
  if (engineSceneDepth(clamp(uv, 0.0, 1.0)) < zP - 0.05) {
    vec2 uv0 = wmEngProject(P);
    if (engineSceneDepth(uv0) < zP - 0.05) return env;
    return textureLod(uSceneColor, uv0, lod).rgb;
  }
  return mix(env, textureLod(uSceneColor, clamp(uv, 0.0, 1.0), lod).rgb, inside);
}
#endif

vec3 wmBackground(vec3 P, vec3 dir, float rough, float dist) {
#ifdef ENGINE_HAS_SCENE_COPY
  if (!engineHasSceneCopy()) return engineEnvSpecular(dir, rough);
  //
  vec3 vd = (uView * vec4(dir, 0.0)).xyz;
  float away = 1.0 - smoothstep(-0.15, 0.05, vd.z);
  if (away <= 0.0) return engineEnvSpecular(dir, rough);
  vec3 bg = wmEngBackground(P, dir, rough, dist);
  return away >= 1.0 ? bg : mix(engineEnvSpecular(dir, rough), bg, away);
#else
  return engineEnvSpecular(dir, rough);
#endif
}

//
float wmThickness(vec3 P, vec3 N) { return engineBackfaceThickness(P); }

//
#ifdef WM_TRANSMISSIVE
#define WM_HAS_XMIT_EXT 1
bool wmXmHasScene() { return wmHasSceneCopy(); }
vec3 wmXmCamPos() { return uCameraPos.xyz; }
float wmXmViewDepth(vec3 P) { return -(uView * vec4(P, 1.0)).z; }
vec3 wmXmViewDir() { return -vec3(uView[0][2], uView[1][2], uView[2][2]); }
bool wmXmProject(vec3 P, out vec2 uv) {
  vec4 c = uViewProj * vec4(P, 1.0);
  uv = c.xy / max(c.w, 1e-6) * 0.5 + 0.5;
  return c.w > 1e-4;
}
vec3 wmXmUnproject(vec2 uv, float viewDepth) {
  float zn = depthFromLinear(viewDepth, uProjInfo.x, uProjInfo.y) * 2.0 - 1.0;
  vec4 w = uInvViewProj * vec4(uv * 2.0 - 1.0, zn, 1.0);
  return w.xyz / w.w;
}
float wmXmSceneDepth(vec2 uv) {
#ifdef ENGINE_HAS_SCENE_COPY
  float z = textureLod(uSceneDepth, uv, 0.0).r;
  if (z >= 0.999999) return 1e9;
  return linearDepth(z, uProjInfo.x, uProjInfo.y);
#else
  return 1e9;
#endif
}
vec3 wmXmSceneColor(vec2 uv, float lod) {
#ifdef ENGINE_HAS_SCENE_COPY
  return textureLod(uSceneColor, uv, clamp(lod, 0.0, uSceneCopyInfo.x)).rgb;
#else
  return vec3(0.0);
#endif
}
float wmXmPixelsPerUnit(float viewDepth) { return uProj[1][1] * uViewport.y * 0.5 / max(viewDepth, 1e-3); }
vec2 wmXmViewport() { return uViewport.xy; }

#ifdef ENGINE_HAS_BACKDEPTH
float wmEngBackZ(vec2 uv) {
  float z = textureLod(uBackDepth, uv, 0.0).r;
  return z >= 0.999999 ? -1.0 : linearDepth(z, uProjInfo.x, uProjInfo.y);
}
#endif
//
bool wmXmBackFace(vec2 uv, out vec3 N, out float viewDepth) {
  N = vec3(0.0); viewDepth = 0.0;
#ifdef ENGINE_HAS_BACKDEPTH
  if (uSceneCopyInfo.z < 0.5) return false;
  float z = wmEngBackZ(uv);
  if (z < 0.0) return false;
  vec2 px = uViewport.zw;
  float zl = wmEngBackZ(uv - vec2(px.x, 0.0)), zr = wmEngBackZ(uv + vec2(px.x, 0.0));
  float zd = wmEngBackZ(uv - vec2(0.0, px.y)), zu = wmEngBackZ(uv + vec2(0.0, px.y));
  vec3 c = wmXmUnproject(uv, z);
  //
  bool useR = zr > 0.0 && (zl < 0.0 || abs(zr - z) < abs(zl - z));
  bool useU = zu > 0.0 && (zd < 0.0 || abs(zu - z) < abs(zd - z));
  vec3 dx = useR ? wmXmUnproject(uv + vec2(px.x, 0.0), zr) - c : (zl > 0.0 ? c - wmXmUnproject(uv - vec2(px.x, 0.0), zl) : vec3(0.0));
  vec3 dy = useU ? wmXmUnproject(uv + vec2(0.0, px.y), zu) - c : (zd > 0.0 ? c - wmXmUnproject(uv - vec2(0.0, px.y), zd) : vec3(0.0));
  vec3 n = cross(dx, dy);
  vec3 toCam = uCameraPos.xyz - c;
  if (dot(n, n) < 1e-20) n = -toCam;
  n = normalize(n);
  if (dot(n, toCam) > 0.0) n = -n;   //
  N = n; viewDepth = z;
  return true;
#else
  return false;
#endif
}
#endif
#endif
`;
