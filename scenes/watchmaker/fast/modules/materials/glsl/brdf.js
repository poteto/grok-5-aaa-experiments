export default `
#ifndef WM_BRDF
#define WM_BRDF

float wmD_GGX(float NoH, float a) {
  float a2 = a * a;
  float f = (NoH * a2 - NoH) * NoH + 1.0;
  return a2 / (WM_PI * f * f);
}
//
float wmV_SmithGGX(float NoV, float NoL, float a) {
  float a2 = a * a;
  float gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2);
  float gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
  return 0.5 / max(gv + gl, 1e-6);
}
//
float wmD_GGXAniso(float NoH, float ToH, float BoH, float at, float ab) {
  float a2 = at * ab;
  vec3 v = vec3(ab * ToH, at * BoH, a2 * NoH);
  float v2 = dot(v, v);
  float w2 = a2 / v2;
  return a2 * w2 * w2 * WM_INV_PI;
}
float wmV_SmithGGXAniso(float NoV, float NoL, float ToV, float BoV, float ToL, float BoL, float at, float ab) {
  float lv = NoL * length(vec3(at * ToV, ab * BoV, NoV));
  float ll = NoV * length(vec3(at * ToL, ab * BoL, NoL));
  return 0.5 / max(lv + ll, 1e-6);
}
//
float wmV_Kelemen(float LoH) { return 0.25 / max(LoH * LoH, 1e-4); }

vec3 wmF_Schlick(vec3 f0, float f90, float VoH) { float f = pow(1.0 - VoH, 5.0); return f0 + (f90 - f0) * f; }
float wmF_Schlick1(float f0, float f90, float VoH) { float f = pow(1.0 - VoH, 5.0); return f0 + (f90 - f0) * f; }

//
float wmF_Dielectric(float cosi, float eta) {
  cosi = clamp(cosi, 0.0, 1.0);
  float s2 = (1.0 - cosi * cosi) / (eta * eta);
  if (s2 >= 1.0) return 1.0;
  float cost = sqrt(1.0 - s2);
  float rs = (cosi - eta * cost) / (cosi + eta * cost);
  float rp = (eta * cosi - cost) / (eta * cosi + cost);
  return 0.5 * (rs * rs + rp * rp);
}
//
vec3 wmF_Conductor(float cosi, vec3 n, vec3 k) {
  cosi = clamp(cosi, 0.0, 1.0);
  float c2 = cosi * cosi, s2 = 1.0 - c2;
  vec3 n2 = n * n, k2 = k * k;
  vec3 t0 = n2 - k2 - s2;
  vec3 a2b2 = sqrt(t0 * t0 + 4.0 * n2 * k2);
  vec3 t1 = a2b2 + c2;
  vec3 a = sqrt(max(0.5 * (a2b2 + t0), 0.0));
  vec3 t2 = 2.0 * a * cosi;
  vec3 rs = (t1 - t2) / (t1 + t2);
  vec3 t3 = c2 * a2b2 + s2 * s2;
  vec3 t4 = t2 * s2;
  vec3 rp = rs * (t3 - t4) / (t3 + t4);
  return 0.5 * (rs + rp);
}
//
vec3 wmF_F82(vec3 f0, vec3 f82tint, float VoH) {
  const float mu = 1.0 / 7.0;
  vec3 fs = wmF_Schlick(f0, 1.0, mu);
  vec3 b = fs * (1.0 - f82tint) / (mu * pow(1.0 - mu, 6.0));
  float om = 1.0 - VoH;
  return clamp(wmF_Schlick(f0, 1.0, VoH) - b * VoH * pow(om, 6.0), 0.0, 1.0);
}
float wmIorToF0(float ior) { float f = (ior - 1.0) / (ior + 1.0); return f * f; }

//
float wmFd_Lambert() { return WM_INV_PI; }
float wmFd_Burley(float NoV, float NoL, float LoH, float r) {
  float f90 = 0.5 + 2.0 * r * LoH * LoH;
  float ls = wmF_Schlick1(1.0, f90, NoL);
  float vs = wmF_Schlick1(1.0, f90, NoV);
  return ls * vs * WM_INV_PI;
}
//
float wmFd_OrenNayar(float NoV, float NoL, float LoV, float r) {
  float s = LoV - NoL * NoV;
  float t = s > 0.0 ? max(NoL, NoV) : 1.0;
  float a2 = r * r;
  float A = 1.0 - 0.5 * a2 / (a2 + 0.33);
  float B = 0.45 * a2 / (a2 + 0.09);
  return (A + B * s / max(t, 1e-3)) * WM_INV_PI;
}

//
float wmD_Charlie(float r, float NoH) {
  float inv = 1.0 / max(r * r, 1e-3);
  float s2 = max(1.0 - NoH * NoH, 0.0078125);
  return (2.0 + inv) * pow(s2, inv * 0.5) / WM_TAU;
}
float wmV_Neubelt(float NoV, float NoL) { return clamp(1.0 / (4.0 * (NoL + NoV - NoL * NoV)), 0.0, 1.0); }
//
//
float wmSheenL(float x, vec4 p, float e) { return p.x / (1.0 + p.y * pow(max(x, 1e-4), p.z)) + p.w * x + e; }
float wmSheenLambda(float x, vec4 p, float e) {
  return x < 0.5 ? exp(wmSheenL(x, p, e)) : exp(2.0 * wmSheenL(0.5, p, e) - wmSheenL(1.0 - x, p, e));
}
float wmV_Charlie(float r, float NoV, float NoL) {
  float a = clamp(r * r, 0.0, 1.0);
  float t = (1.0 - a) * (1.0 - a);
  vec4 p = mix(vec4(21.5473, 3.82987, 0.19823, -1.97760), vec4(25.3245, 3.32435, 0.16801, -1.27393), t);
  float e = mix(-4.32054, -4.85967, t);
  float lv = wmSheenLambda(NoV, p, e);
  float ll = pow(wmSheenLambda(NoL, p, e), 1.0 + 2.0 * pow(1.0 - NoL, 8.0));
  return clamp(1.0 / ((1.0 + lv + ll) * 4.0 * NoV * max(NoL, 1e-3)), 0.0, 1.0);
}

//
//
vec2 wmEnvBRDFApprox(float NoV, float r) {
  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);
  const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 rr = r * c0 + c1;
  float a004 = min(rr.x * rr.x, exp2(-9.28 * NoV)) * rr.x + rr.y;
  return vec2(-1.04, 1.04) * a004 + rr.zw;
}

//
//
//
vec3 wmThinFilm(float cosi, float nf, float kf, float dNm, vec3 n3, vec3 k3) {
  cosi = clamp(cosi, 1e-3, 1.0);
  vec3 lambda = vec3(650.0, 532.0, 450.0);
  float s2 = (1.0 - cosi * cosi) / (nf * nf);
  float cost = sqrt(max(1.0 - s2, 0.0));
  //
  float r12s = (cosi - nf * cost) / (cosi + nf * cost);
  float r12p = (nf * cosi - cost) / (nf * cosi + cost);
  //
  //
  float sin2 = 1.0 - cosi * cosi;
  vec3 outc;
  for (int c = 0; c < 3; c++) {
    vec2 nc = vec2(n3[c], k3[c]);
    vec2 n2c = vec2(nc.x * nc.x - nc.y * nc.y, 2.0 * nc.x * nc.y) - vec2(sin2, 0.0);
    //
    float m = length(n2c);
    vec2 sq = vec2(sqrt(max(0.5 * (m + n2c.x), 0.0)), sqrt(max(0.5 * (m - n2c.x), 0.0)));
    //
    vec2 a = vec2(nf * cost, 0.0);
    vec2 num = a - sq, den = a + sq;
    vec2 r23s = vec2(dot(num, den), num.y * den.x - num.x * den.y) / dot(den, den);
    //
    vec2 nc2 = vec2(nc.x * nc.x - nc.y * nc.y, 2.0 * nc.x * nc.y);
    vec2 pa = nc2 * cost, pb = nf * sq;
    num = pa - pb; den = pa + pb;
    vec2 r23p = vec2(dot(num, den), num.y * den.x - num.x * den.y) / dot(den, den);
    float phi = 4.0 * WM_PI * nf * dNm * cost / lambda[c];
    float att = exp(-4.0 * WM_PI * kf * dNm / (lambda[c] * max(cost, 0.2)));
    vec2 e = att * vec2(cos(phi), sin(phi));
    //
    vec2 t = vec2(r23s.x * e.x - r23s.y * e.y, r23s.x * e.y + r23s.y * e.x);
    num = vec2(r12s, 0.0) + t; den = vec2(1.0, 0.0) + r12s * t;
    float rs = dot(num, num) / dot(den, den);
    t = vec2(r23p.x * e.x - r23p.y * e.y, r23p.x * e.y + r23p.y * e.x);
    num = vec2(r12p, 0.0) + t; den = vec2(1.0, 0.0) + r12p * t;
    float rp = dot(num, num) / dot(den, den);
    outc[c] = 0.5 * (rs + rp);
  }
  return outc;
}

//
//
float wmAddVariance(float a, float variance) { return sqrt(a * a + variance); }
//
float wmSpecAAVariance(vec3 N) {
  vec3 du = dFdx(N), dv = dFdy(N);
  float v = 0.25 * (dot(du, du) + dot(dv, dv));
  return min(2.0 * v, 0.18);
}
//
float wmToksvigVariance(float len) { len = clamp(len, 1e-3, 1.0); return (1.0 - len) / len; }
#endif
`;
