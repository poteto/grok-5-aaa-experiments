const COMMON = `
#include <common>
uniform vec2 uFullSize;
uniform vec4 uProjInfo;    //
uniform vec4 uOrthoInfo;   //
uniform vec2 uNearFar;
uniform int uLayout;       //

float maskOf(vec4 s) { return uLayout == 1 ? step(1e-3, s.a) : step(0.5, s.a); }
float linDepth(float d) {
  if (uOrthoInfo.w > 0.5) return mix(uNearFar.x, uNearFar.y, d);
  return linearDepth(d, uNearFar.x, uNearFar.y);
}
//
vec2 mmPerPixel(float z) {
  vec2 s = 2.0 * uProjInfo.xy / uFullSize;
  return uOrthoInfo.w > 0.5 ? s : s * z;
}
//
vec2 viewXY(vec2 pix, float z) {
  vec2 ndc = pix / uFullSize * 2.0 - 1.0;
  if (uOrthoInfo.w > 0.5) return ndc * uProjInfo.xy + uOrthoInfo.xy;
  return (ndc + uProjInfo.zw) * uProjInfo.xy * z;
}
`;
const SCATTER = `
uniform sampler2D uOrig;     //
uniform sampler2D uParams;   //
uniform sampler2D uDepth;
uniform vec4 uRadiusXform;   //
uniform float uStrength;
uniform int uRadiusMode;     //
#ifdef HAS_ALBEDO
uniform sampler2D uAlbedo;
#endif

float strengthOf(vec4 src, vec4 prm) { return clamp((uLayout == 1 ? src.a : prm.a) * uStrength, 0.0, 1.0); }
vec3 radiusOf(ivec2 p, vec4 prm) {
  vec3 d = prm.rgb * uRadiusXform.xyz;
#ifdef HAS_ALBEDO
  if (uRadiusMode == 1) {
    vec3 a = clamp(texelFetch(uAlbedo, p, 0).rgb, 0.0, 1.0);
    vec3 s = 1.85 - a + 7.0 * pow(abs(a - 0.8), vec3(3.0));
    d /= s;
  }
#endif
  return clamp(d, vec3(0.0), vec3(uRadiusXform.w));
}
`;
const ALBEDO = `
#if defined(HAS_ALBEDO) && ALBEDO_MODE > 0
vec3 albedoAt(ivec2 p) { return max(texelFetch(uAlbedo, p, 0).rgb, vec3(1e-3)); }
vec3 albedoIn(vec3 c, ivec2 p) {
#if ALBEDO_MODE == 2
  return c * sqrt(albedoAt(p));
#elif ALBEDO_MODE == 3
  return c / albedoAt(p);
#elif ALBEDO_MODE == 4
  return c / sqrt(albedoAt(p));
#else
  return c;
#endif
}
vec3 albedoOut(vec3 c, ivec2 p) {
#if ALBEDO_MODE == 1 || ALBEDO_MODE == 3
  return c * albedoAt(p);
#elif ALBEDO_MODE == 2 || ALBEDO_MODE == 4
  return c * sqrt(albedoAt(p));
#else
  return c;
#endif
}
vec3 albedoFull(vec3 c, ivec2 p) {   //
#if ALBEDO_MODE == 1 || ALBEDO_MODE == 2
  return c * albedoAt(p);
#else
  return c;
#endif
}
#else
vec3 albedoIn(vec3 c, ivec2 p) { return c; }
vec3 albedoOut(vec3 c, ivec2 p) { return c; }
vec3 albedoFull(vec3 c, ivec2 p) { return c; }
#endif
`;
export const PREP_FS = `
${COMMON}
${SCATTER}
${ALBEDO}
uniform float uZRef;
layout(location = 0) out vec4 oCol;
layout(location = 1) out vec4 oGeo;

void main() {
  ivec2 b = ivec2(gl_FragCoord.xy) * SCALE;
  ivec2 maxP = ivec2(uFullSize) - 1;
  vec4 c[SCALE * SCALE]; float z[SCALE * SCALE];
  float zBest = 1e9; int iBest = -1; float cov = 0.0;
  for (int i = 0; i < SCALE * SCALE; i++) {
    ivec2 p = min(b + ivec2(i % SCALE, i / SCALE), maxP);
    c[i] = texelFetch(uOrig, p, 0);
    bool sk = maskOf(c[i]) > 0.5;
    z[i] = sk ? linDepth(texelFetch(uDepth, p, 0).r) : 1e9;
    cov += sk ? 1.0 : 0.0;
    if (z[i] < zBest) { zBest = z[i]; iBest = i; }
  }
  if (iBest < 0) { oCol = vec4(0.0); oGeo = vec4(EMPTY, 0.0, 0.0, 0.0); return; }
  ivec2 pBest = min(b + ivec2(iBest % SCALE, iBest / SCALE), maxP);
  vec4 prm = texelFetch(uParams, pBest, 0);
  vec2 mpp = mmPerPixel(zBest);
  float tol = 3.0 * max(mpp.x, mpp.y) * float(SCALE) + 0.05;
  vec3 sum = vec3(0.0); float n = 0.0;
  for (int i = 0; i < SCALE * SCALE; i++) {
    if (abs(z[i] - zBest) < tol) {
      ivec2 p = min(b + ivec2(i % SCALE, i / SCALE), maxP);
      sum += albedoIn(c[i].rgb, p); n += 1.0;
    }
  }
  cov /= float(SCALE * SCALE);
  oCol = vec4(sum / n, 1.0) * cov;
  float st = strengthOf(c[iBest], prm);
  oGeo = vec4(zBest - uZRef, st > 0.0 ? radiusOf(pBest, prm) : vec3(0.0));
}
`;
const WORK = `
uniform sampler2D uCol;      //
uniform sampler2D uGeo;      //
uniform vec2 uWorkSize;
uniform float uZRef;
uniform float uScale;
uniform vec4 uWalk;          //
bool isEmpty(float z) { return z < EMPTY * 0.5; }
ivec2 clampW(ivec2 p) { return clamp(p, ivec2(0), ivec2(uWorkSize) - 1); }
bool insideW(ivec2 p) { return all(greaterThanEqual(p, ivec2(0))) && all(lessThan(p, ivec2(uWorkSize))); }
float zAt(ivec2 p) { return insideW(p) ? texelFetch(uGeo, p, 0).x : EMPTY; }

//
float workSlope(ivec2 p, ivec2 dir, float z0, float mpp) {
  float zp = zAt(p + dir), zn = zAt(p - dir);
  float lim = 5.0 * mpp;
  float sp = zp - z0, sn = z0 - zn;
  bool okP = !isEmpty(zp) && abs(sp) < lim;
  bool okN = !isEmpty(zn) && abs(sn) < lim;
  float s = 0.0;
  if (okP && okN) s = abs(sp - sn) > 0.5 * mpp + 0.3 * min(abs(sp), abs(sn)) ? (abs(sp) < abs(sn) ? sp : sn) : 0.5 * (sp + sn);
  else if (okP) s = sp; else if (okN) s = sn;
  return s;
}
`;
export const SEP_FS = `
${COMMON}
${WORK}
uniform sampler2D uWeights;  //
uniform float uWRows;
uniform vec2 uDir;
uniform float uOffsets[SIDE_TAPS + 1];
uniform float uMaxPx;        //
uniform float uFollow;
uniform float uPrefilter;
uniform float uMaxLod;
uniform sampler2D uNoise;
uniform float uJitter;
layout(location = 0) out vec4 oCol;

const int WT = (SIDE_TAPS + 4) / 4;
vec4 wRow(float q, int t) {
  float r = clamp(1.0 - log(q) / log(0.03125), 0.0, 1.0) * (uWRows - 1.0);
  return texture(uWeights, vec2((float(t) + 0.5) / float(WT), (r + 0.5) / uWRows));
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 g0 = texelFetch(uGeo, p, 0);
  vec4 c0 = texelFetch(uCol, p, 0);
  float dMax = max3(g0.yzw);
  if (isEmpty(g0.x) || dMax <= 1e-5) {
#ifdef PACK_DEPTH
    oCol = vec4(c0.rgb / max(c0.a, 1e-4), g0.x);
#else
    oCol = c0;
#endif
    return;
  }
  vec3 col0 = c0.rgb / max(c0.a, 1e-4);
  float mpp = dot(mmPerPixel(g0.x + uZRef) * uScale, abs(uDir));
  ivec2 idir = ivec2(uDir);
  float slope = workSlope(p, idir, g0.x, mpp);
  float surfPerPx = mix(mpp, sqrt(mpp * mpp + slope * slope), uFollow);
  float pxPerD = dMax / surfPerPx;
  pxPerD *= min(1.0, uMaxPx / max(pxPerD * uOffsets[SIDE_TAPS], 1e-4));

  vec3 q = max(g0.yzw / dMax, vec3(0.03125));
  vec4 W[3 * WT];
  for (int t = 0; t < WT; t++) { W[t] = wRow(q.r, t); W[WT + t] = wRow(q.g, t); W[2 * WT + t] = wRow(q.b, t); }
  vec3 w0 = vec3(W[0].x, W[WT].x, W[2 * WT].x);
  vec3 sumC = col0 * w0;
  vec3 sumW = w0;
  float tolBase = uWalk.x * dMax + uWalk.z;
  vec2 invW = 1.0 / uWorkSize;

  for (int side = 0; side < 2; side++) {
    float sg = side == 0 ? 1.0 : -1.0;
    float zPrev = g0.x, xPrev = 0.0, sl = slope * sg, alive = 1.0;
    for (int i = 1; i <= SIDE_TAPS; i++) {
      float x = uOffsets[i] * pxPerD;
#ifdef JITTER
      {
        float bw = (uOffsets[min(i + 1, SIDE_TAPS)] - uOffsets[i - 1]) * (i == SIDE_TAPS ? 1.0 : 0.5);
        float j = texelFetch(uNoise, (p + ivec2(i * 17, i * 29 + side * 7)) & 63, 0).r - 0.5;
        x = max(x + j * bw * pxPerD * uJitter, 0.0);
      }
#endif
      vec2 pix = gl_FragCoord.xy + uDir * (sg * x);
      ivec2 ip = ivec2(floor(pix));
      float z = zAt(ip);
      float segPx = max(x - xPrev, 1e-3);
      float segLen = segPx * mpp;
      float dev = abs(z - (zPrev + sl * segPx));
      float tol = tolBase + uWalk.y * segLen + uWalk.w * segLen * segLen;
      float keep = isEmpty(z) ? 0.0 : 1.0 - smoothstep(tol, 2.0 * tol, dev);
      alive *= keep;
      float nsl = clamp((z - zPrev) / segPx, -5.0 * mpp, 5.0 * mpp);
      sl = mix(sl, nsl, 0.7 * step(0.75, segPx) * keep);
      zPrev = mix(zPrev + sl * segPx, z, keep);
      xPrev = max(x, xPrev);
#ifdef PREFILTER
      float bw = (uOffsets[min(i + 1, SIDE_TAPS)] - uOffsets[i - 1]) * (i == SIDE_TAPS ? 1.0 : 0.5) * pxPerD;
      float lod = clamp(log2(max(bw * uPrefilter, 1e-3)), 0.0, uMaxLod);
      vec4 c = textureLod(uCol, pix * invW, lod);
      //
      int il = int(lod + 0.5);
      float zc = texelFetch(uGeo, min(ip >> il, textureSize(uGeo, il) - 1), il).x;
      if (!isEmpty(z) && (isEmpty(zc) || abs(zc - z) > tolBase + 2.0 * mpp * exp2(float(il)) + 0.5 * tol)) c = textureLod(uCol, pix * invW, 0.0);
#else
      vec4 c = texture(uCol, pix * invW);
#endif
      float cv = step(1e-3, c.a) * alive;
      vec3 w = vec3(W[i >> 2][i & 3], W[WT + (i >> 2)][i & 3], W[2 * WT + (i >> 2)][i & 3]) * cv;
      sumC += c.rgb / max(c.a, 1e-4) * w;
      sumW += w;
    }
  }
#ifdef PACK_DEPTH
  oCol = vec4(sumC / max(sumW, vec3(1e-6)), g0.x);
#else
  oCol = vec4(sumC / max(sumW, vec3(1e-6)), 1.0) * c0.a;
#endif
}
`;
export const RESOLVE_FS = `
${COMMON}
${SCATTER}
${ALBEDO}
uniform sampler2D uBlur;     //
uniform sampler2D uLow;      //
uniform vec2 uWorkSize;
uniform float uZRef;
uniform float uDetail;
uniform sampler2D uWeights;
uniform float uWRows;
uniform float uWTexels;
layout(location = 0) out vec4 o;

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 src = texelFetch(uOrig, p, 0);
#ifdef COMPOSITE
  //
  if (maskOf(src) < 0.5) discard;
  const float outA = 0.0;
#else
  if (maskOf(src) < 0.5) { o = src; return; }
  float outA = src.a;
#endif
  vec4 prm = texelFetch(uParams, p, 0);
  float strength = strengthOf(src, prm);
  vec3 unblurred = albedoFull(src.rgb, p);
  if (strength <= 0.0) { o = vec4(unblurred, outA); return; }
#if SCALE == 1
  vec3 blurred = texelFetch(uBlur, p, 0).rgb;
  vec3 res = blurred;
#else
  vec3 d = radiusOf(p, prm);
  float dMax = max3(d);
  float zf = linDepth(texelFetch(uDepth, p, 0).r);
  float z = zf - uZRef;
  vec2 wp = (vec2(p) + 0.5) / float(SCALE) - 0.5;
  ivec2 i0 = ivec2(floor(wp));
  vec2 f = wp - vec2(i0);
  float mpp = mmPerPixel(zf).x * float(SCALE);
  float tol = 0.1 + 0.75 * dMax + 2.5 * mpp;
  vec3 sb = vec3(0.0); float sw = 0.0;
  vec3 sl = vec3(0.0);
  for (int k = 0; k < 4; k++) {
    ivec2 o2 = ivec2(k & 1, k >> 1);
    ivec2 ip = clamp(i0 + o2, ivec2(0), ivec2(uWorkSize) - 1);
    vec4 b = texelFetch(uBlur, ip, 0);
    float bw = (o2.x == 1 ? f.x : 1.0 - f.x) * (o2.y == 1 ? f.y : 1.0 - f.y) + 1e-3;
    float dev = abs(b.a - z);
    float w = b.a < EMPTY * 0.5 ? 0.0 : bw * (1.0 - smoothstep(tol, 2.5 * tol, dev) + 1e-4 / (1.0 + dev));
    sb += b.rgb * w; sw += w;
#ifdef DETAIL
    vec4 l = texelFetch(uLow, ip, 0);
    sl += l.rgb / max(l.a, 1e-4) * w;
#endif
  }
  vec3 inC = albedoIn(src.rgb, p);
  vec3 blurred = sw > 1e-6 ? sb / sw : inC;
  vec3 res = blurred;
#ifdef DETAIL
  if (sw > 1e-6) {
    vec3 low = sl / sw;
    //
    vec3 q = max(d / max(dMax, 1e-5), vec3(0.03125));
    vec3 rr = clamp(1.0 - log(q) / log(0.03125), 0.0, 1.0) * (uWRows - 1.0);
    float ux = 0.5 / uWTexels;
    vec3 wc = vec3(texture(uWeights, vec2(ux, (rr.r + 0.5) / uWRows)).x, texture(uWeights, vec2(ux, (rr.g + 0.5) / uWRows)).x, texture(uWeights, vec2(ux, (rr.b + 0.5) / uWRows)).x);
    //
    res += uDetail * clamp(wc * wc, 0.0, 1.0) * (inC - low);
  }
#endif
#endif
  res = albedoOut(max(res, vec3(0.0)), p);
  o = vec4(mix(unblurred, res, strength), outA);
}
`;
export const BURLEY_FS = `
${COMMON}
${WORK}
uniform vec4 uSamples[BURLEY_N];   //
uniform vec3 uMixFrac;             //
uniform sampler2D uNoise;          //
uniform float uRot;                //
uniform float uMaxPx;
uniform float uFollow;
layout(location = 0) out vec4 oCol;

//
vec3 burleyR(float r, vec3 d) { return (exp(-r / d) + exp(-r / (3.0 * d))) / (d * max(r, 1e-5)); }
float burleyR1(float r, float d) { return (exp(-r / d) + exp(-r / (3.0 * d))) / (d * max(r, 1e-5)); }

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 g0 = texelFetch(uGeo, p, 0);
  vec4 c0 = texelFetch(uCol, p, 0);
  float dMax = max3(g0.yzw);
  if (isEmpty(g0.x) || dMax <= 1e-5) {
#ifdef PACK_DEPTH
    oCol = vec4(c0.rgb / max(c0.a, 1e-4), g0.x);
#else
    oCol = c0;
#endif
    return;
  }
  vec2 mpp0 = mmPerPixel(g0.x + uZRef) * uScale;
  float shrink = min(1.0, uMaxPx * min(mpp0.x, mpp0.y) / (dMax * 9.0));
  dMax *= shrink;
  vec3 d = max(g0.yzw * shrink, vec3(dMax * 0.03125));
  //
  float dMin = min3(d), dMid = d.x + d.y + d.z - dMax - dMin;
  vec3 comp = vec3(dMax, dMid, dMin);
  vec3 col0 = c0.rgb / max(c0.a, 1e-4);
  vec2 mpp = mmPerPixel(g0.x + uZRef) * uScale;
  float sx = workSlope(p, ivec2(1, 0), g0.x, mpp.x) * uFollow;
  float sy = workSlope(p, ivec2(0, 1), g0.x, mpp.y) * uFollow;
  //
  vec3 Tx = normalize(vec3(mpp.x, 0.0, sx));
  vec3 Ty = normalize(vec3(0.0, mpp.y, sy) - Tx * dot(Tx, vec3(0.0, mpp.y, sy)));
  vec3 N = cross(Tx, Ty);

  float rot = texelFetch(uNoise, p & 63, 0).r * 6.2831853 + uRot;
  float cr = cos(rot), sr = sin(rot);

  vec3 sumC = vec3(0.0), sumW = vec3(0.0);
  float tolBase = uWalk.x * dMax + uWalk.z;
  for (int i = 0; i < BURLEY_N; i++) {
    vec4 sm = uSamples[i];
    float dc = sm.w < 0.5 ? comp.x : (sm.w < 1.5 ? comp.y : comp.z);
    float r = max(sm.x * dc, 1e-4);
    vec2 cs = vec2(sm.y * cr - sm.z * sr, sm.y * sr + sm.z * cr);
    vec3 off = (Tx * cs.x + Ty * cs.y) * r;        //
    vec2 pix = gl_FragCoord.xy + off.xy / mpp;
    ivec2 ip = ivec2(floor(pix));
    float z = zAt(ip);
    if (isEmpty(z)) continue;
    vec3 dp = vec3((pix - gl_FragCoord.xy) * mpp, z - g0.x);
    //
    float s = length(dp);
    float planeDev = abs(dot(dp - off, N));
    float tol = tolBase + uWalk.y * r + uWalk.w * r * r;
    float keep = 1.0 - smoothstep(tol, 2.0 * tol, planeDev);
    if (keep <= 0.0) continue;
    float pdf = uMixFrac.x * burleyR1(r, comp.x) + uMixFrac.y * burleyR1(r, comp.y) + uMixFrac.z * burleyR1(r, comp.z);
    vec3 w = burleyR(max(s, 0.25 * min(mpp.x, mpp.y)), d) / max(pdf, 1e-12) * keep;
    vec4 c = texture(uCol, pix / uWorkSize);
    if (c.a < 1e-3) continue;
    sumC += c.rgb / c.a * w;
    sumW += w;
  }
  vec3 res = sumW.r > 0.0 ? sumC / max(sumW, vec3(1e-12)) : col0;
  res = mix(col0, res, step(vec3(1e-12), sumW));
#ifdef PACK_DEPTH
  oCol = vec4(res, g0.x);
#else
  oCol = vec4(res, 1.0) * c0.a;
#endif
}
`;
export const DENOISE_FS = `
${COMMON}
${WORK}
uniform vec2 uDir;
uniform float uRadius;     //
layout(location = 0) out vec4 oCol;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c0 = texelFetch(uCol, p, 0);
#ifdef PACKED_IN
  float z0 = c0.a; vec3 col0 = c0.rgb; float a0 = 1.0;
  vec4 g0 = texelFetch(uGeo, p, 0);
#else
  vec4 g0 = texelFetch(uGeo, p, 0);
  float z0 = g0.x; vec3 col0 = c0.rgb / max(c0.a, 1e-4); float a0 = c0.a;
#endif
  if (isEmpty(z0)) { oCol = c0; return; }
  float mpp = dot(mmPerPixel(z0 + uZRef) * uScale, abs(uDir));
  float sl = workSlope(p, ivec2(uDir), z0, mpp);
  float tol = uWalk.z + 0.5 * max3(g0.yzw) + mpp;
  vec3 sum = col0; float sw = 1.0;
  for (int i = 1; i <= 3; i++) {
    float x = float(i) * uRadius / 3.0;
    float gw = exp(-0.5 * float(i * i) / 2.0);
    for (int sd = 0; sd < 2; sd++) {
      float sg = sd == 0 ? 1.0 : -1.0;
      ivec2 ip = p + ivec2(uDir * sg * floor(x + 0.5));
      if (!insideW(ip)) continue;
      vec4 c = texelFetch(uCol, ip, 0);
#ifdef PACKED_IN
      float z = c.a; vec3 cc = c.rgb;
#else
      float z = texelFetch(uGeo, ip, 0).x; vec3 cc = c.rgb / max(c.a, 1e-4);
#endif
      if (isEmpty(z)) continue;
      float dev = abs(z - (z0 + sl * sg * floor(x + 0.5)));
      float w = gw * (1.0 - smoothstep(tol, 2.0 * tol, dev));
      sum += cc * w; sw += w;
    }
  }
#ifdef PACK_DEPTH
  oCol = vec4(sum / sw, z0);
#else
  oCol = vec4(sum / sw, 1.0) * a0;
#endif
}
`;
