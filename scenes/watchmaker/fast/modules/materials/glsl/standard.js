export default `
#ifndef WM_STANDARD
#define WM_STANDARD

uniform vec3 uBaseColor;
uniform vec3 uColor2;
uniform vec4 uSurf;          //
uniform vec4 uCoatP;         //
uniform vec4 uSheenP;        //
uniform vec4 uSssP;          //
uniform vec3 uSssColor;
uniform vec4 uDetail;        //
uniform vec4 uWearP;         //
uniform vec4 uWearP2;        //
uniform vec3 uWearColor;     //
uniform vec3 uWearColor2;    //
uniform vec4 uWearP3;        //
uniform vec3 uGrimeCol;
uniform vec4 uEmis;          //
uniform vec4 uEmis2;         //
uniform vec4 uExtra;         //
uniform vec4 uExtra2;
uniform float uSeedS;
uniform vec4 uEdgeRect;      //
uniform mat4 uPatFromObj;

uniform sampler2D tS0;
uniform sampler2D tS1;
uniform sampler2D tS2;
uniform sampler2D tWear0;
uniform sampler2D tWear1;
uniform sampler2D tNoise0;
uniform sampler2D tNoise1;

//
struct SCoord {
  vec2 uv[3];
  vec2 dx[3];
  vec2 dy[3];
  vec3 w;
  bool uvMode;
};
vec3 sN;   //
vec3 sP;   //

SCoord sCoord(WmInput i, float scale, int mapping) {
  SCoord c;
  sP = (uPatFromObj * vec4(i.Pobj, 1.0)).xyz;
  sN = normalize(mat3(uPatFromObj) * i.Nobj);
  vec3 dpx = dFdx(sP), dpy = dFdy(sP);
  vec2 dux = dFdx(i.uv), duy = dFdy(i.uv);
  float ratio = sqrt(dot(dux, dux) + dot(duy, duy)) / max(sqrt(dot(dpx, dpx) + dot(dpy, dpy)), 1e-7);
  //
  float detU = dux.x * duy.y - duy.x * dux.y;
  vec3 Ju = (dpx * duy.y - dpy * dux.y) / (abs(detU) > 1e-14 ? detU : 1e-14);
  vec3 Jv = (dpy * dux.x - dpx * duy.x) / (abs(detU) > 1e-14 ? detU : 1e-14);
  float lu = length(Ju), lv = length(Jv);
  bool uvOk = ratio > 0.7 && ratio < 1.4 && abs(lu - 1.0) < 0.3 && abs(lv - 1.0) < 0.3 && abs(dot(Ju, Jv)) < 0.25 * lu * lv;
  c.uvMode = mapping == 1 || (mapping == 0 && uvOk);
  float sd = fract(uSeedS * 0.1371) * 7.0;
  vec3 sg = vec3(sN.x < 0.0 ? -1.0 : 1.0, sN.y < 0.0 ? -1.0 : 1.0, sN.z < 0.0 ? -1.0 : 1.0);
  //
  c.uv[0] = vec2(sP.z * sg.x, sP.y);  c.dx[0] = vec2(dpx.z * sg.x, dpx.y);  c.dy[0] = vec2(dpy.z * sg.x, dpy.y);
  c.uv[1] = vec2(sP.x, -sP.z * sg.y); c.dx[1] = vec2(dpx.x, -dpx.z * sg.y); c.dy[1] = vec2(dpy.x, -dpy.z * sg.y);
  c.uv[2] = vec2(-sP.x * sg.z, sP.y); c.dx[2] = vec2(-dpx.x * sg.z, dpx.y); c.dy[2] = vec2(-dpy.x * sg.z, dpy.y);
  vec3 w = pow(abs(sN), vec3(8.0));
  c.w = w / (w.x + w.y + w.z);
  if (c.uvMode) {
    c.uv[1] = i.uv; c.dx[1] = dux; c.dy[1] = duy;
    c.w = vec3(0.0, 1.0, 0.0);
  }
  for (int k = 0; k < 3; k++) { c.uv[k] = c.uv[k] * scale + sd; c.dx[k] *= scale; c.dy[k] *= scale; }
  return c;
}

vec4 sTex(sampler2D t, SCoord c, float k) {
  vec4 r = vec4(0.0);
  for (int j = 0; j < 3; j++) {
    float w = c.w[j];
    if (w > 0.003) r += textureGrad(t, c.uv[j] * k, c.dx[j] * k, c.dy[j] * k) * w;
  }
  return r / max(c.w.x * step(0.003, c.w.x) + c.w.y * step(0.003, c.w.y) + c.w.z * step(0.003, c.w.z), 1e-4);
}
vec4 sTexO(sampler2D t, SCoord c, float k, vec2 o) {
  vec4 r = vec4(0.0); float ws = 0.0;
  for (int j = 0; j < 3; j++) {
    float w = c.w[j];
    if (w > 0.003) { r += textureGrad(t, c.uv[j] * k + o, c.dx[j] * k, c.dy[j] * k) * w; ws += w; }
  }
  return r / max(ws, 1e-4);
}

//
vec3 sNormal(sampler2D t, SCoord c, float k, float strength, WmInput i, out float varr) {
  varr = 0.0;
  if (c.uvMode) {
    float v;
    vec3 tn = wmDecodeNormal(textureGrad(t, c.uv[1] * k, c.dx[1] * k, c.dy[1] * k), v);
    varr = v * strength * strength;
    vec2 sl = tn.xy / max(tn.z, 0.2) * strength;
    return normalize(i.N + i.T * sl.x + i.B * sl.y);
  }
  vec3 sg = vec3(sN.x < 0.0 ? -1.0 : 1.0, sN.y < 0.0 ? -1.0 : 1.0, sN.z < 0.0 ? -1.0 : 1.0);
  vec3 off = vec3(0.0);
  for (int j = 0; j < 3; j++) {
    float w = c.w[j];
    if (w <= 0.003) continue;
    float v;
    vec3 tn = wmDecodeNormal(textureGrad(t, c.uv[j] * k, c.dx[j] * k, c.dy[j] * k), v);
    vec2 sl = tn.xy / max(tn.z, 0.2) * strength;
    varr += v * w * strength * strength;
    if (j == 0) off += vec3(0.0, sl.y, sl.x * sg.x) * w;
    else if (j == 1) off += vec3(sl.x, 0.0, -sl.y * sg.y) * w;
    else off += vec3(-sl.x * sg.z, sl.y, 0.0) * w;
  }
  vec3 n = normalize(sN + off - sN * dot(off, sN));
  vec3 nObj = normalize(inverse(mat3(uPatFromObj)) * n);
  return normalize(i.N + normalize(i.objToWorld * nObj) - normalize(i.objToWorld * i.Nobj));
}

//
vec3 sNormal2(sampler2D t, SCoord c, float k, float strength, WmInput i) {
  vec3 sg = vec3(sN.x < 0.0 ? -1.0 : 1.0, sN.y < 0.0 ? -1.0 : 1.0, sN.z < 0.0 ? -1.0 : 1.0);
  vec3 off = vec3(0.0);
  for (int j = 0; j < 3; j++) {
    float w = c.w[j];
    if (w <= 0.003) continue;
    vec2 nxy = textureGrad(t, c.uv[j] * k, c.dx[j] * k, c.dy[j] * k).xy * 2.0 - 1.0;
    vec2 sl = nxy / max(sqrt(max(1.0 - dot(nxy, nxy), 0.0)), 0.3) * strength;
    if (c.uvMode) return normalize(i.N + i.T * sl.x + i.B * sl.y);
    if (j == 0) off += vec3(0.0, sl.y, sl.x * sg.x) * w;
    else if (j == 1) off += vec3(sl.x, 0.0, -sl.y * sg.y) * w;
    else off += vec3(-sl.x * sg.z, sl.y, 0.0) * w;
  }
  vec3 n = normalize(sN + off - sN * dot(off, sN));
  vec3 nObj = normalize(inverse(mat3(uPatFromObj)) * n);
  return normalize(i.N + normalize(i.objToWorld * nObj) - normalize(i.objToWorld * i.Nobj));
}

//
vec3 sSurfGrad(float f, WmInput i) {
  vec3 dpx = dFdx(i.P), dpy = dFdy(i.P);
  vec3 r1 = cross(dpy, i.N), r2 = cross(i.N, dpx);
  float det = dot(dpx, r1);
  return (r1 * dFdx(f) + r2 * dFdy(f)) / (abs(det) > 1e-12 ? det : 1e-12);
}

//
vec3 sAddN(vec3 base, vec3 a, vec3 b) { return normalize(a + b - base); }

//
WmSurface wmMaterial(WmInput i) {
  WmSurface s = wmSurfaceDefault(i);
  int mode = int(uSurf.w + 0.5);
  SCoord c = sCoord(i, uDetail.y, int(uDetail.w + 0.5));
  float fp = max(length(fwidth(i.Pobj)), 1e-5);

  vec3 col = uBaseColor;
  float rough = uSurf.x;
  float metal = uSurf.z;
  float coat = uCoatP.x;
  float coatR = uCoatP.y;
  vec3 sheen = uSheenP.rgb;
  float sheenR = uSheenP.w;
  float ao = 1.0;
  float varr = 0.0, varr2 = 0.0;
  vec3 N = i.N;
  float specOcc = 1.0;
  float sss = uSssP.x;
  float thick = uSssP.w;
  vec3 emis = vec3(0.0);
  float alpha2 = 0.0;

  //
  vec4 nzL = sTex(tNoise0, c, 1.0 / 512.0);
  vec4 nzM = sTex(tNoise0, c, 1.0 / 96.0);
  float tone = ((nzL.r - 0.5) * 0.6 + (nzM.g - 0.5) * 0.8) * uDetail.z;

  //
  vec4 W0 = sTex(tWear0, c, 1.0 / 40.0);
  vec4 W1r = sTex(tWear1, c, 1.0 / 40.0);
  vec4 W1 = vec4(W1r.xy, 0.0, W1r.z);
  float oilF = sTexO(tWear1, c, 1.0 / 40.0, vec2(0.5)).a;

  float curv = wmCurvature(i.N, i.P);
  float edge = wmSat(max(curv, 0.0) * uWearP.y);
  float cav = wmSat(wmSat(max(-curv, 0.0) * uWearP.y) + i.mask.g);
  float wearIn = wmSat(max(edge, i.mask.r) * uWearP.x);
  float up = wmSat(i.N.y); up = up * up * up;

  //
  if (mode == 0 || mode == 1 || mode == 10) {
    //
    float k = 1.0 / 8.0;
    vec4 s0 = sTex(tS0, c, k);
    vec3 n1 = sNormal(tS1, c, k, uDetail.x, i, varr);
    vec3 n2 = sNormal(tS2, c, k, uExtra.x, i, varr2);
    N = sAddN(i.N, n1, n2);
    float rb = sTex(tS1, c, k).a;
    col *= 1.0 + tone + (s0.b - 0.5) * 0.05 * uDetail.x;
    col *= 1.0 - s0.g * 0.16 * uDetail.x;
    ao = 1.0 - s0.g * 0.35 * min(uDetail.x, 1.5);
    if (mode == 1) {
      //
      col *= 1.0 + (s0.r - 0.55) * 0.10 * uDetail.x;
    }
    rough -= (s0.r - 0.5) * 0.10 * uDetail.x;
    rough += (rb - 0.5) * 0.10 + (s0.g - 0.3) * 0.06 * uDetail.x;
    //
    col = mix(col, col * 0.55, s0.a * uExtra.y);
    ao -= s0.a * uExtra.y * 0.3;
    if (mode == 1) {
      //
      if (uExtra.z > 0.0) {
        vec2 q = c.uv[1] / uExtra.w;
        float rx = wmFilteredPulse(q.x, 0.5, fp / uExtra.w * uDetail.y);
        float ry = wmFilteredPulse(q.y, 0.5, fp / uExtra.w * uDetail.y);
        float g = abs(rx - ry);
        col *= 1.0 - g * 0.05 * uExtra.z;
        rough += g * 0.04 * uExtra.z;
      }
    }
  } else if (mode == 2) {
    //
    float k = 1.0 / 8.0;
    vec4 s0 = sTex(tS0, c, k * 0.5);
    N = sNormal(tS2, c, k * 0.5, uDetail.x, i, varr);
    float peel = sTex(tS2, c, k * 0.5).a;
    col *= 1.0 + tone + (peel - 0.5) * 0.05;
    //
    col = mix(col, col * 1.3 + uColor2 * 0.03, edge * 0.5 * uExtra.x);
    //
    rough += (sTex(tS1, c, k).a - 0.5) * 0.03 + (nzM.g - 0.5) * 0.03;
    col = mix(col, col * 0.5, s0.a * uExtra.y);    //
  } else if (mode == 3) {
    //
    float k = 1.0 / 10.0;
    vec4 f0 = sTex(tS0, c, k);
    N = sNormal(tS1, c, k, uDetail.x, i, varr);
    float form = f0.b - 0.5;
    col *= 1.0 + tone + (f0.r - 0.5) * 0.16 * uExtra.x + form * 0.22 * uExtra.y;
    col = mix(col, col * uColor2, f0.g * 0.7 * uExtra.z);       //
    rough += (f0.r - 0.5) * 0.10 - form * 0.05;
    //
    col = mix(col, col * vec3(1.0, 0.94, 0.82), wmSat(form * 2.5 * uExtra.w + 0.15 * uExtra.w));
    //
    vec4 fx = sTex(tNoise1, c, 1.0 / 20.0);
    float fox = (1.0 - smoothstep(0.08, 0.22, fx.r)) * step(0.82, fx.b) * uExtra2.x * smoothstep(0.45, 0.6, nzL.g);
    col = mix(col, col * vec3(0.86, 0.70, 0.50), fox);
    //
    float soil = smoothstep(0.55, 0.8, W1.a) * uExtra2.y;
    col *= 1.0 - soil * vec3(0.10, 0.12, 0.15);
  } else if (mode == 4) {
    //
    float k = 1.0 / 10.0;
    vec4 f0 = sTex(tS0, c, k);
    N = sNormal(tS2, c, k, uDetail.x, i, varr);
    float fh = sTex(tS1, c, k).a;
    col *= 1.0 + tone + (f0.a - 0.5) * 0.5 * uExtra.x;
    col = mix(col, col * uColor2, wmSat(fh - 0.55) * 0.8 * uExtra.y);
    ao = 0.75 + 0.25 * fh;
    rough = max(rough, 0.8);
  } else if (mode == 5) {
    //
    float k = 1.0 / 6.0;
    vec4 c0 = sTex(tS0, c, k);
    N = sNormal(tS2, c, k, uDetail.x, i, varr);
    col *= 1.0 + tone + (c0.b - 0.6) * 0.25;
    col = mix(col, col * 0.6, c0.a * 0.7);
    rough += (1.0 - c0.b) * 0.1 - 0.05;
    ao = 0.8 + 0.2 * c0.b;
  } else if (mode == 6) {
    //
    float k = 1.0 / 6.0 * uDetail.y;
    float endG = smoothstep(0.55, 0.8, abs(sN.x));
    //
    vec2 euv = sP.zy * k + 0.5;
    vec4 c0 = texture(tS0, euv);
    float vE; vec3 tnE = wmDecodeNormal(texture(tS1, euv), vE);
    float cavE = texture(tS1, euv).a;
    vec3 oE = vec3(0.0, tnE.y, tnE.x) / max(tnE.z, 0.3) * uDetail.x;
    vec3 nE = normalize(sN + oE - sN * dot(oE, sN));
    //
    float sideY = abs(sN.y) / max(abs(sN.y) + abs(sN.z), 1e-4);
    float wA = smoothstep(0.3, 0.7, sideY);
    vec2 suvA = vec2(sP.x, sP.z) * k;
    vec2 suvB = vec2(sP.x, sP.y) * k + 0.37;
    float fib = mix(texture(tS2, suvB).a, texture(tS2, suvA).a, wA);
    float fib2 = mix(texture(tS2, suvB * vec2(0.5, 1.0) + 0.21).a, texture(tS2, suvA * vec2(0.5, 1.0) + 0.21).a, wA);
    float fibT = fib * 0.65 + fib2 * 0.35;
    //
    //
    float e = 1.5 / 384.0;
    vec2 gA = vec2(texture(tS2, suvA + vec2(e, 0.0)).a - texture(tS2, suvA - vec2(e, 0.0)).a,
                   texture(tS2, suvA + vec2(0.0, e)).a - texture(tS2, suvA - vec2(0.0, e)).a);
    vec2 gB = vec2(texture(tS2, suvB + vec2(e, 0.0)).a - texture(tS2, suvB - vec2(e, 0.0)).a,
                   texture(tS2, suvB + vec2(0.0, e)).a - texture(tS2, suvB - vec2(0.0, e)).a);
    vec3 gP = mix(vec3(gB.x, gB.y, 0.0), vec3(gA.x, 0.0, gA.y), wA) / (2.0 * e) * k * 0.02 * uDetail.x;
    gP -= sN * dot(gP, sN);
    vec3 nS = normalize(sN - clamp(gP, -0.6, 0.6));
    vec3 nEw = normalize(i.N + normalize(i.objToWorld * normalize(inverse(mat3(uPatFromObj)) * nE)) - normalize(i.objToWorld * i.Nobj));
    vec3 nSw = normalize(i.N + normalize(i.objToWorld * normalize(inverse(mat3(uPatFromObj)) * nS)) - normalize(i.objToWorld * i.Nobj));
    N = normalize(mix(nSw, nEw, endG));
    float wall = c0.r;
    col *= 1.0 + tone;
    //
    vec3 endCol = col * mix(uColor2 * 0.97, vec3(1.08), wall) * (0.95 + 0.10 * c0.g);
    //
    vec3 sideCol = col * (1.0 + (fibT - 0.5) * 0.30);
    col = mix(sideCol, endCol, endG);
    ao = mix(0.86 + 0.14 * fibT, mix(0.72, 1.0, cavE), endG);
    varr = vE * endG;
    //
    float cr = i.mask.r * uWearP.x;
    float rag = texture(tNoise1, sP.xz / 4.0 + sP.y / 5.0).r;
    float crumb = smoothstep(0.35, 0.75, cr * (0.6 + rag * 0.8));
    col *= 1.0 + crumb * 0.06 - crumb * (1.0 - rag) * 0.10;
    ao *= 1.0 - crumb * 0.3 * (1.0 - rag);
    sss *= 1.0 + crumb * 0.5;
    //
    col *= 0.96 + 0.08 * i.mask.a;
  } else if (mode == 7) {
    //
    float k = 1.0 / 16.0;
    vec4 p0 = sTex(tS0, c, k);
    N = sNormal(tS1, c, k, uDetail.x, i, varr);
    float streak = sTex(tS1, c, k).a;
    col *= 1.0 + tone + (p0.a - 0.5) * 0.08;
    //
    float g = wmSat(i.mask.b * uWearP.w * 0.6 + (streak - 0.5) * 1.6 * uExtra.x);
    col = mix(col, col * vec3(0.70, 0.71, 0.68), g * 0.55);
    //
    float spk = p0.g * uExtra.y;
    col = mix(col, uColor2, wmSat(spk * 1.2));
    ao = 1.0 - p0.r * 0.25;
    //
    rough += -p0.b * 0.06 + p0.r * 0.05 + (streak - 0.5) * 0.05 + spk * 0.2;
    sss *= 1.0 - spk * 0.8;
  } else if (mode == 9) {
    //
    float k = 1.0 / 8.0;
    vec4 s0 = sTex(tS0, c, k * 0.35);
    N = sNormal(tS1, c, k * 0.35, uDetail.x, i, varr);
    vec3 n2 = sNormal(tS2, c, k * 0.15, uExtra.x, i, varr2);
    N = sAddN(i.N, N, n2);
    float trowel = sTex(tNoise1, c, 1.0 / 200.0).a;
    col *= 1.0 + tone + (trowel - 0.5) * 0.12 * uExtra.y + (s0.b - 0.5) * 0.05;
    rough += (s0.g - 0.5) * 0.05;
    ao = 1.0 - s0.g * 0.15;
  }

  //
  if (mode == 2 || (mode == 0 && uWearP.z > 0.0) || mode == 10) {
    //
    //
    vec4 cellA = sTex(tNoise1, c, 1.0 / 40.0);
    float rag = sTex(tNoise1, c, 1.0 / 7.0).a;
    float mid = sTex(tNoise0, c, 1.0 / 16.0).g;
    float big = sTex(tNoise0, c, 1.0 / 60.0).r;
    float fine = sTex(tNoise0, c, 1.0 / 7.0).b;
    float w = wearIn;
    float field = 0.5 + (mid - 0.5) * 1.5 + (big - 0.5) * 0.9 + (rag - 0.62) * 0.7 + (fine - 0.5) * 0.35 + (cellA.r - 0.45) * 0.25;
    float th = 1.08 - w * 0.62;
    float aa = max(fp * 0.04, 0.006);
    float fa = field - th;
    float chip = smoothstep(-aa, aa, fa) * smoothstep(0.15, 0.3, w);
    //
    float deepF = fa - 0.16 - (W1.a - 0.5) * 0.3 - (cellA.b - 0.5) * 0.1;
    float deep = smoothstep(-aa, aa, deepF) * chip;
    float rim = wmSat(chip - deep);
    //
    float lip = wmSat(smoothstep(-aa, aa, fa + 0.025) * smoothstep(0.15, 0.3, w) - chip);
    float rustAmt = wmSat(deep * uWearP3.z * 1.1 + smoothstep(0.6, 0.8, W1.a) * 0.5 * uWearP3.z * chip);
    vec3 sub = mix(uWearColor, uWearColor2, rustAmt);
    float subMetal = uWearP3.x * (1.0 - rustAmt);
    //
    float bleed = wmSat(smoothstep(-aa, aa, fa + 0.08) * smoothstep(0.15, 0.3, w) - chip) * uWearP3.z * smoothstep(0.45, 0.7, W1.a) * 0.6;
    col = mix(col, col * vec3(0.8, 0.6, 0.45) + uWearColor2 * 0.12, bleed);
    col = mix(col, col * 1.6 + 0.02, lip * 0.5);
    col = mix(col, sub, chip);
    metal = mix(metal, subMetal, chip);
    rough = mix(rough, uWearP3.y + (W1.a - 0.5) * 0.2, chip);
    coat *= 1.0 - chip;
    //
    vec3 gch = sSurfGrad(chip, i);
    N = normalize(N + clamp(gch * 0.06, -0.5, 0.5));
    ao *= 1.0 - rim * 0.25 * chip;
    s.height = -chip * 0.1;
  } else if (mode != 6 && mode != 7 && mode != 8) {
    //
    float wearN2 = sTex(tNoise0, c, 1.0 / 40.0).b;
    float rub = wmSat(wearIn * (0.35 + wearN2 * 0.8 + W0.g * 0.9));
    rub = smoothstep(0.2, 0.8, rub);
    col = mix(col, col * (1.0 + uWearP3.w) + uWearColor * 0.1 * uWearP3.w, rub);
    rough += (uWearP3.y - rough) * rub;
    coat *= 1.0 - rub * 0.5;
    //
    if (mode == 1 || mode == 0) N = normalize(mix(N, i.N, rub * 0.6));
  }

  //
  float scrAmt = uWearP2.x * (0.35 + wearIn * 1.2 + i.mask.r * 0.5);
  float scr = W0.r * scrAmt * smoothstep(0.3, 0.6, nzM.r + 0.2);
  float scuff = W0.g * scrAmt;
  if (mode != 7 && mode != 8 && mode != 6) {
    //
    float scuffK = mode == 1 ? 0.55 : 0.25;
    col = mix(col, col * (1.0 + uWearP3.w * 0.8) + 0.01, wmSat(scr * 0.7 + scuff * scuffK));
    rough += scuff * 0.12 * sign(0.6 - rough) + scr * 0.05;
    coatR += scuff * 0.2 + scr * 0.2;
    vec3 nS = sNormal2(tWear1, c, 1.0 / 40.0, scrAmt * 0.8, i);
    N = sAddN(i.N, N, nS);
  }

  //
  float grime = wmSat((i.mask.b + cav * 0.7) * uWearP.w * (0.55 + 0.9 * W1.a));
  if (mode != 7) {
    col = mix(col, uGrimeCol, grime * 0.75);
    rough = mix(rough, 0.85, grime * 0.7);
    coat *= 1.0 - grime * 0.8;
    metal *= 1.0 - grime;
  }

  //
  float oil = wmSat(oilF * uWearP2.z * (0.4 + i.mask.a * 1.5) + i.mask.a * uWearP2.z * 0.3 * smoothstep(0.4, 0.7, nzM.b));
  if (mode != 8 && mode != 7) {
    col *= 1.0 - oil * 0.25;
    col = mix(col, col * vec3(1.0, 0.92, 0.8), oil * 0.5);
    rough = mix(rough, 0.18, oil * 0.8);
  }

  //
  if (uWearP2.w > 0.0) {
    float e = i.mask.r;
    if (uEdgeRect.z > 0.0) {
      vec2 q = i.uv - uEdgeRect.xy;
      vec2 dd = min(q, uEdgeRect.zw - q);
      e = max(e, 1.0 - smoothstep(0.0, 2.5, min(dd.x, dd.y)));
    }
    float ed = e * e * uWearP2.w * (0.35 + 1.1 * nzM.g) * (0.7 + 0.6 * W1.a);
    col = mix(col, col * vec3(0.72, 0.58, 0.40), wmSat(ed));
  }

  //
  float dust = W0.a * uWearP2.y * up * (1.0 - wearIn * 0.7);
  float film = uWearP2.y * 0.05 * up * smoothstep(0.35, 0.75, nzM.r) * (1.0 - wearIn);
  if (mode != 8) {
    col = mix(col, vec3(0.52, 0.49, 0.45), wmSat(dust * 0.8 + film));
    rough = mix(rough, 0.85, wmSat(dust + film * 2.0));
    metal *= 1.0 - wmSat(dust);
    sheen += vec3(0.30, 0.29, 0.27) * wmSat(film * 4.0 + dust * 0.5) * step(0.001, uWearP2.y);
    coat *= 1.0 - wmSat(dust + film);
  }

  //
  if (uEmis.r + uEmis.g + uEmis.b > 0.0) {
    float m = 1.0;
    if (uEmis.w > 0.5 && uEmis.w < 1.5) m = mix(uEmis2.x, 1.0, i.mask.a);
    else if (uEmis.w > 1.5) m = mix(uEmis2.x, 1.0, 1.0 - i.mask.a);
    float v = 1.0 + (nzM.g - 0.5) * uEmis2.y;
    if (uEmis2.z > 0.0) {
      //
      float ph = sP.x * uEmis2.z * 6.2831;
      v *= 0.75 + 0.25 * wmFilteredSin(ph, fp * uEmis2.z * 6.2831);
    }
    emis = uEmis.rgb * m * v;
    if (mode == 8) col *= 0.0;
  }

  //
  s.baseColor = max(col, 0.0);
  s.metallic = wmSat(metal);
  s.roughness = clamp(rough, 0.03, 1.0);
  s.alpha2 = varr + varr2 * 0.5 + alpha2;
  s.N = N;
  s.f0 = uSurf.y;
  s.coat = wmSat(coat);
  s.coatRoughness = clamp(coatR, 0.02, 1.0);
  s.coatN = normalize(mix(N, i.N, uCoatP.w));
  s.coatF0 = uCoatP.z;
  s.sheenColor = sheen;
  s.sheenRoughness = sheenR;
  s.ao = wmSat(ao) * (1.0 - cav * 0.5);
  s.specOcclusion = specOcc;
  s.sss = wmSat(sss);
  s.sssRadius = vec3(uSssP.y) * uSssColor;
  s.curvature = max(curv, 0.0) + 0.05;
  s.sssThickness = thick;
  s.translucency = uSssP.z;
  s.transColor = uSssColor;
  s.emissive = emis;
  s.diffuseModel = mode == 3 || mode == 4 || mode == 6 || mode == 9 || mode == 1 ? 0.6 : 0.0;
  if (mode == 8) { s.roughness = 1.0; }
  if (uEmis2.w > 0.0) {
    float nv = wmSat(dot(i.N, i.V));
    s.opacity = (1.0 - uEmis2.w) * nv * nv;
  }
  return s;
}
#endif
`;
