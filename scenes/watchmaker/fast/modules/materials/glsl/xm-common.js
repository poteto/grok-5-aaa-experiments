export default `
//
float xmFresnel(float cosi, float eta) { return wmF_Dielectric(cosi, eta); } //

//
bool xmRefract(vec3 d, vec3 n, float eta, out vec3 t) {
  float c = -dot(d, n);
  float k = 1.0 - eta * eta * (1.0 - c * c);
  if (k < 0.0) { t = reflect(d, n); return false; }
  t = eta * d + (eta * c - sqrt(k)) * n;
  return true;
}

//
vec3 xmARCoat(float cosi, float nsub, float nf, float dNm) {
  vec3 lambda = vec3(610.0, 550.0, 465.0);
  cosi = clamp(cosi, 1e-3, 1.0);
  float s2 = 1.0 - cosi * cosi;
  float cf = sqrt(max(1.0 - s2 / (nf * nf), 0.0));
  float cs = sqrt(max(1.0 - s2 / (nsub * nsub), 0.0));
  //
  float r01s = (cosi - nf * cf) / (cosi + nf * cf);
  float r12s = (nf * cf - nsub * cs) / (nf * cf + nsub * cs);
  float r01p = (nf * cosi - cf) / (nf * cosi + cf);
  float r12p = (nsub * cf - nf * cs) / (nsub * cf + nf * cs);
  vec3 phi = 4.0 * WM_PI * nf * dNm * cf / lambda;
  vec3 c = cos(phi);
  vec3 rs = (r01s * r01s + r12s * r12s + 2.0 * r01s * r12s * c) / (1.0 + r01s * r01s * r12s * r12s + 2.0 * r01s * r12s * c);
  vec3 rp = (r01p * r01p + r12p * r12p + 2.0 * r01p * r12p * c) / (1.0 + r01p * r01p * r12p * r12p + 2.0 * r01p * r12p * c);
  return clamp(0.5 * (rs + rp), 0.0, 1.0);
}

//
//
#ifndef WM_HAS_XMIT_EXT
bool wmXmHasScene() { return false; }
#endif

uniform vec4 uXmTrace;   //

//
float xmHaze = 0.0;
float xmHazeBlur = 0.06;
#ifdef WM_HAS_XMIT_EXT
vec3 xmSceneTap(vec2 uv, float t, float px, float blur) {
  vec3 c = wmXmSceneColor(uv, log2(max(blur * t * px, 1.0)));
  if (xmHaze > 0.0) c = mix(c, wmXmSceneColor(uv, log2(max((blur + xmHazeBlur) * t * px, 1.0))), xmHaze);
  return c;
}
#endif

//
//
vec3 xmBackground(vec3 P, vec3 dir, float blur, float fallbackT, out float hitT, out float conf) {
  hitT = fallbackT; conf = 0.0;
#ifdef WM_HAS_XMIT_EXT
  if (wmXmHasScene() && uXmTrace.z > 0.5) {
    vec2 uv0;
    if (!wmXmProject(P, uv0)) return wmEnvSpecular(dir, blur);
    float vd0 = wmXmViewDepth(P);
    float vdd = wmXmViewDepth(P + dir) - vd0;     //
    float maxT = uXmTrace.x;
    //
    float sd0 = wmXmSceneDepth(uv0);
    float t = fallbackT;
    if (sd0 < 1e8 && vdd > 1e-3) t = clamp((sd0 - vd0) / vdd, 0.0, maxT);
    else if (sd0 >= 1e8) t = maxT;
    //
    float tHit = -1.0;
    vec2 uvH = uv0;
    //
    vec3 V0 = normalize(P - wmXmCamPos());
    if (dot(V0, dir) > 0.99995 && sd0 < 1e8 && sd0 > vd0) {
      float tS = (sd0 - vd0) / max(vdd, 1e-4);
      hitT = tS; conf = 1.0;
      float px = wmXmPixelsPerUnit(sd0);
      return xmSceneTap(uv0, tS, px, blur);
    }
    float prevT = 0.0;
    bool found = false;
    //
    float tStart = clamp(t * 0.02, 0.01, 0.5);
    float grow = pow(maxT / tStart, 1.0 / 23.0);
    float tPrev = 0.0;
    float sPrev = -1.0;
    float tt = tStart;
    for (int i = 0; i < 24; i++) {
      vec2 uv;
      if (!wmXmProject(P + dir * tt, uv)) break;
      if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
      float sd = wmXmSceneDepth(uv);
      float vd = vd0 + vdd * tt;
      float diff = vd - sd;           //
      if (diff > 0.0 && sd > vd0 - 0.05) {
        float a = tPrev, b = tt;
        for (int k = 0; k < 6; k++) {
          float m = 0.5 * (a + b);
          vec2 um; wmXmProject(P + dir * m, um);
          float sm = wmXmSceneDepth(um);
          float dm = vd0 + vdd * m - sm;
          if (dm > 0.0 && sm > vd0 - 0.05) { b = m; diff = dm; } else { a = m; }
        }
        //
        tHit = b; found = true;
        break;
      }
      tPrev = tt; sPrev = diff;
      if (tt >= maxT) break;
      tt = min(tt * grow + tStart * 0.5, maxT);
    }
    if (found) {
      wmXmProject(P + dir * tHit, uvH);
      float sd = wmXmSceneDepth(uvH);
      //
      float px = wmXmPixelsPerUnit(max(sd, 1e-3));
      vec2 e = smoothstep(vec2(0.0), vec2(0.04), uvH) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - uvH);
      conf = e.x * e.y;
      hitT = tHit;
      vec3 c = xmSceneTap(uvH, tHit, px, blur);
      if (conf >= 0.999) return c;
      return mix(wmEnvSpecular(dir, sqrt(blur)), c, conf);
    }
    //
    if (vdd > 1e-3) {
      vec2 uvF;
      float tF = maxT;
      if (wmXmProject(P + dir * tF, uvF) && uvF.x > 0.0 && uvF.y > 0.0 && uvF.x < 1.0 && uvF.y < 1.0) {
        float sd = wmXmSceneDepth(uvF);
        if (sd >= 1e8) {
          vec2 e = smoothstep(vec2(0.0), vec2(0.06), uvF) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - uvF);
          conf = e.x * e.y;
          hitT = tF;
          return mix(wmEnvSpecular(dir, sqrt(blur)), xmSceneTap(uvF, tF, wmXmPixelsPerUnit(vd0 + vdd * tF), blur), conf);
        }
      }
    }
    hitT = maxT;
    return wmEnvSpecular(dir, sqrt(blur));
  }
#endif
  //
  return wmBackground(P, dir, clamp(sqrt(blur) * 1.2, 0.0, 1.0), fallbackT);
}

//
uniform vec4 uXmSurf;    //
uniform vec4 uXmSurf2;   //

vec3 xmSurfF(float NoV, float ior) {
  vec3 F = vec3(wmF_Dielectric(NoV, ior));
  if (uXmSurf.z > 0.0) F = mix(F, xmARCoat(NoV, ior, uXmSurf2.x, uXmSurf.w), uXmSurf.z);
  return F;
}

//
vec3 xmSpecular(vec3 P, vec3 N, vec3 V, float rough, float alpha2, float ior, float Fscale, vec3 Fadd, out vec3 Fview) {
  float NoV = max(dot(N, V), 1e-4);
  float a = sqrt(wmSq(rough * rough) + alpha2);
  vec3 spec = vec3(0.0);
  int n = wmLightCount();
  for (int k = 0; k < 8; k++) {
    if (k >= n) break;
    WmLight l = wmGetLight(k, P, N);
    float NoL = dot(N, l.L);
    if (NoL <= 0.0) continue;
    vec3 H = wmSafeNorm(V + l.L);
    float NoH = max(dot(N, H), 0.0), VoH = max(dot(V, H), 0.0);
    float aL = clamp(a + l.radius * 0.5, 0.0, 1.0);
    float aN = wmSq(a / max(aL, 1e-4));
    vec3 F = xmSurfF(VoH, ior) * Fscale + Fadd;
    spec += wmD_GGX(NoH, aL) * wmV_SmithGGX(NoV, NoL, aL) * aN * F * NoL * l.radiance * l.visibility;
  }
  vec3 Fv = xmSurfF(NoV, ior) * Fscale + Fadd;
  //
  vec2 dfg = wmEnvBRDFApprox(NoV, sqrt(a));
  float f0 = wmIorToF0(ior);
  vec3 Fenv = mix(Fv, (vec3(f0) * dfg.x + dfg.y) * Fscale + Fadd, wmSat(a * 8.0));
  Fview = Fenv;
  vec3 R = reflect(-V, N);
  spec += wmEnvSpecular(R, sqrt(a)) * Fenv;
  return spec;
}

//
vec3 xmTransmittedLights(vec3 P, vec3 dir, float blur) {
  vec3 acc = vec3(0.0);
  if (uXmSurf2.z <= 0.0) return acc;
  int n = wmLightCount();
  for (int k = 0; k < 8; k++) {
    if (k >= n) break;
    WmLight l = wmGetLight(k, P, dir);
    float c = dot(dir, l.L);
    if (c <= 0.0) continue;
    float w = max(blur + l.radius, 0.01);
    float th2 = 2.0 * (1.0 - c);
    //
    float lobe = exp(-th2 / (w * w)) / (WM_PI * w * w);
    acc += l.radiance * l.transmit * lobe;
  }
  return acc * uXmSurf2.z;
}
`;
