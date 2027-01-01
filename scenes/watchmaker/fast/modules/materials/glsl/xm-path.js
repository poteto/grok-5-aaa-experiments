export default `
uniform vec4 uXmAbs;    //
uniform vec4 uXmAbs2;   //
uniform vec4 uXmPath;   //
uniform vec3 uXmTint;   //

//
const int XM_LUT_N = 9;
float xmLutD(int i) {
  if (i == 0) return 0.0; if (i == 1) return 0.1; if (i == 2) return 0.2; if (i == 3) return 0.3; if (i == 4) return 0.5;
  if (i == 5) return 0.75; if (i == 6) return 1.0; if (i == 7) return 1.5; return 2.0;
}
vec3 xmLutV(int i) {
  vec3 a, b;  //
  if (i == 0) return vec3(1.0);
  if (i == 1) { a = vec3(0.81, 0.50, 0.74); b = vec3(0.83, 0.45, 0.83); }
  else if (i == 2) { a = vec3(0.70, 0.26, 0.56); b = vec3(0.73, 0.20, 0.67); }
  else if (i == 3) { a = vec3(0.64, 0.14, 0.43); b = vec3(0.66, 0.08, 0.53); }
  else if (i == 4) { a = vec3(0.56, 0.04, 0.27); b = vec3(0.57, 0.005, 0.33); }
  else if (i == 5) { a = vec3(0.50, 0.008, 0.15); b = vec3(0.51, 0.004, 0.18); }
  else if (i == 6) { a = vec3(0.46, 0.003, 0.09); b = vec3(0.46, 0.002, 0.10); }
  else if (i == 7) { a = vec3(0.40, 0.001, 0.03); b = vec3(0.39, 0.001, 0.02); }
  else { a = vec3(0.35, 0.0005, 0.01); b = vec3(0.35, 0.0005, 0.005); }
  return mix(a, b, uXmAbs2.z);
}
vec3 xmRubyT(float d) {
  d = max(d, 0.0);
  vec3 T;
  if (d >= 2.0) {
    //
    vec3 a = log(xmLutV(7)), b = log(xmLutV(8));
    T = exp(b + (b - a) * (d - 2.0) / 0.5);
  } else {
    T = vec3(1.0);
    for (int i = 0; i < XM_LUT_N - 1; i++) {
      float d0 = xmLutD(i), d1 = xmLutD(i + 1);
      if (d >= d0 && d < d1) {
        float f = (d - d0) / (d1 - d0);
        T = exp(mix(log(xmLutV(i)), log(xmLutV(i + 1)), f));
        break;
      }
    }
  }
  //
  T.b = mix(T.b, T.b * uXmAbs2.y, wmSat(d * 10.0));
  return T;
}
vec3 xmTransmit(float d) {
  if (uXmAbs.w > 0.5) return xmRubyT(d * uXmAbs2.x) * uXmTint;
  return exp(-uXmAbs.rgb * d) * uXmTint;
}

//
mat3 xmL2W;   //
vec3 xmOriginW;
float xmScale;
vec3 xmToW(vec3 p) { return xmOriginW + xmL2W * (p * xmScale); }
vec3 xmDirW(vec3 d) { return xmL2W * d; }

//
vec3 xmMetalShade(vec3 pL, vec3 nL, vec3 dL, vec3 f0, float rough, float open) {
  vec3 nW = xmDirW(nL), dW = xmDirW(dL);
  vec3 R = reflect(dW, nW);
  float NoV = max(dot(-dW, nW), 1e-3);
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - NoV, 5.0);
  vec3 c = wmEnvSpecular(R, rough) * F * open;
  //
  vec3 P = xmToW(pL);
  int n = wmLightCount();
  for (int k = 0; k < 8; k++) {
    if (k >= n) break;
    WmLight l = wmGetLight(k, P, nW);
    float NoL = dot(nW, l.L);
    if (NoL <= 0.0) continue;
    vec3 H = wmSafeNorm(l.L - dW);
    float a = max(rough * rough, 0.02) + l.radius * 0.5;
    float NoH = max(dot(nW, H), 0.0);
    vec3 Fl = f0 + (1.0 - f0) * pow(1.0 - max(dot(-dW, H), 0.0), 5.0);
    c += wmD_GGX(NoH, a) * wmV_SmithGGX(NoV, NoL, a) * Fl * NoL * l.radiance * l.visibility * open;
  }
  return c;
}

//
//
vec3 xmOutside(vec3 pL, vec3 dL, float blur, float fallbackT) {
  float open = 1.0;
  if ((uXmPath.w > 0.5 && uXmS1.w > 0.5) || uXmS2.x > 0.0) {
    XmSeatHit sh = xmSeatTrace(pL, dL);
    if (sh.id != XS_NONE && (uXmPath.w > 0.5 || sh.id == XS_PIVOT)) {
      vec3 q = pL + dL * sh.t;
      vec3 f0 = sh.id == XS_PIVOT ? uXmSPivot : (sh.id == XS_FLOOR || sh.id == XS_BORE ? uXmSFloor : uXmSMetal);
      //
      float depthIn = clamp((uXmS0.y - q.y) / max(uXmS0.y - uXmS1.x, 1e-3), 0.0, 1.0);
      if (sh.id == XS_FLOOR) {
        if (uXmS2.w > 0.5) {
          //
          float tH, conf;
          return xmBackground(xmToW(q), xmDirW(dL), blur + 0.05, fallbackT, tH, conf) * 0.6;
        }
        open = 0.6;
      } else if (sh.id == XS_BORE) open = mix(0.85, 0.45, depthIn);
      else if (sh.id == XS_LEDGE || sh.id == XS_WALL) open = 0.95;
      else if (sh.id == XS_PIVOT) open = mix(1.0, 0.5, depthIn);
      //
      vec3 r = reflect(dL, sh.n);
      float up = r.y;
      if (sh.id != XS_PIVOT && sh.id != XS_SINK) open *= mix(0.55, 1.0, wmSat(up * 1.5 + 0.3));
      return xmMetalShade(q, sh.n, dL, f0, uXmS2.z, open);
    }
  }
  float tH, conf;
  vec3 c = xmBackground(xmToW(pL), xmDirW(dL), blur, fallbackT, tH, conf);
  return c + xmTransmittedLights(xmToW(pL), xmDirW(dL), blur);
}

// ------------------------------------------------------------------ internal path (jewel / box)
#if defined(WM_XM_JEWEL) || defined(WM_XM_BOX)
XmHit xmShapeExit(vec3 o, vec3 d) {
#ifdef WM_XM_JEWEL
  return xmJewelExit(o, d);
#else
  return xmBoxExit(o, d);
#endif
}

//
bool xmUnderOil(vec3 p, int id) {
#ifdef WM_XM_JEWEL
  if (id != XJ_SINK || uXmJ3.z <= 0.0) return false;
  float yOil = uXmJ0.z - uXmJ1.w * (1.0 - uXmJ3.z);
  return p.y < yOil;
#else
  return false;
#endif
}

//
//
bool xmOilExit(vec3 p, vec3 d, vec3 n, float ior, out vec3 dOut, out float T, out vec3 pOut) {
  float nOil = uXmJ3.w;
  vec3 d1;
  T = 1.0; pOut = p; dOut = d;
  float c = dot(d, n);
  float F1 = wmF_Dielectric(c, nOil / ior);
  if (!xmRefract(d, -n, ior / nOil, d1)) { T = 0.0; return false; }
  // meniscus: rises toward the pivot and toward the rim; approximate normal from radial position
  float r = length(p.xz);
  vec2 rad = p.xz / max(r, 1e-5);
  float rMid = 0.5 * (uXmJ0.y + uXmJ1.z);
  float tilt = clamp((r - rMid) / max(uXmJ1.z - uXmJ0.y, 1e-4), -1.0, 1.0) * 0.35;
  vec3 nM = normalize(vec3(-rad.x * tilt, 1.0, -rad.y * tilt));
  float yOil = uXmJ0.z - uXmJ1.w * (1.0 - uXmJ3.z);
  float tM = d1.y > 1e-3 ? max((yOil - p.y) / d1.y, 0.0) : 0.0;
  pOut = p + d1 * min(tM, 0.5);
  float c2 = dot(d1, nM);
  if (c2 <= 0.0) { dOut = d1; T = 1.0 - F1; return true; }
  float F2 = wmF_Dielectric(c2, 1.0 / nOil);
  vec3 d2;
  if (!xmRefract(d1, -nM, nOil, d2)) { T = 0.0; dOut = reflect(d1, nM); return false; }
  dOut = d2; T = (1.0 - F1) * (1.0 - F2);
  return true;
}

//
//
vec3 xmTraceInside(vec3 o, vec3 d, float ior, vec3 thr, float blur, float fallbackT, float dispSpread) {
  vec3 acc = vec3(0.0);
  float L = 0.0;
  int hits = int(uXmPath.x + 0.5);
  for (int b = 0; b < 4; b++) {
    if (b >= hits) break;
    XmHit h = xmShapeExit(o, d);
    if (h.id == 0 || h.t > 1e7) {
      //
      acc += thr * xmTransmit(L + 0.2) * xmOutside(o, d, blur, fallbackT);
      thr = vec3(0.0);
      break;
    }
    o += d * h.t; L += h.t;
    vec3 n = h.n;                 //
    float cosi = clamp(dot(d, n), 0.0, 1.0);
    bool oil = xmUnderOil(o, h.id);
    float nOut = oil ? uXmJ3.w : 1.0;
    float F = wmF_Dielectric(cosi, nOut / ior);
    vec3 Tabs = xmTransmit(L);
    if (F < 1.0) {
      vec3 dOut; float Tx = 1.0 - F; vec3 pOut = o;
      bool ok;
      if (oil) {
        float To;
        ok = xmOilExit(o, d, n, ior, dOut, To, pOut);
        Tx = To;
        if (!ok) F = 1.0; //
      } else {
        ok = xmRefract(d, -n, ior, dOut);
      }
      if (ok) {
        vec3 rad;
        if (dispSpread > 0.0 && b == 0) {
          //
          vec3 dR, dB;
          bool okR = xmRefract(d, -n, ior - dispSpread * 0.5, dR);
          bool okB = xmRefract(d, -n, ior + dispSpread * 0.5, dB);
          rad.g = xmOutside(pOut, dOut, blur, fallbackT).g;
          rad.r = xmOutside(pOut, okR ? dR : dOut, blur, fallbackT).r;
          rad.b = xmOutside(pOut, okB ? dB : dOut, blur, fallbackT).b;
        } else {
          rad = xmOutside(pOut, dOut, blur, fallbackT);
        }
        acc += thr * Tx * Tabs * rad;
      }
    }
    thr *= F;
    if (max(thr.r, max(thr.g, thr.b)) < 0.01) { thr = vec3(0.0); break; }
    d = reflect(d, -n);
    o += d * XM_EPS * 2.0;
  }
  // leftover (trapped) energy: release along the current direction so nothing goes black
  if (max(thr.r, max(thr.g, thr.b)) > 0.0) {
    acc += thr * xmTransmit(L + 0.3) * xmOutside(o, d, blur + 0.1, fallbackT) * 0.8;
  }
  return acc;
}
#endif
`;
