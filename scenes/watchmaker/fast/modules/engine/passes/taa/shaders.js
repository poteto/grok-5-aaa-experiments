export const COMMON = `
bool isBad(float x) { return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u; }
vec3 safeHdr(vec3 c) {
  c = vec3(isBad(c.r) ? 0.0 : c.r, isBad(c.g) ? 0.0 : c.g, isBad(c.b) ? 0.0 : c.b);
  return clamp(c, vec3(0.0), vec3(60000.0));
}
vec3 toYCoCg(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 fromYCoCg(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
`;
export const RESOLVE_FS = `
#include <common>
${COMMON}
in vec2 vUv;
uniform sampler2D uColor;
uniform sampler2D uDepth;
uniform sampler2D uVelocity;
uniform sampler2D uHist;
uniform sampler2D uAux;       //
uniform vec2 uSize;
uniform vec2 uJitter;         //
uniform vec2 uNearFar;
uniform mat4 uInvViewProjNJ;  //
uniform mat4 uPrevViewProj;   //
uniform vec4 uParams;         //
uniform vec4 uParams2;        //
uniform vec4 uParams3;        //
uniform vec4 uParams4;        //
uniform int uDebug;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oAux;
#ifdef DEBUG
layout(location = 2) out vec4 oDebug;
#endif

float gExposure;
vec3 tmap(vec3 c) { return c / (1.0 + luminance(c) * gExposure); }
vec3 itmap(vec3 c) { return c / max(1.0 - luminance(c) * gExposure, 1e-4); }

float linDepth(float d) { return linearDepth(d, uNearFar.x, uNearFar.y); }

vec3 worldAt(vec2 uv, float d) {
  vec4 p = uInvViewProjNJ * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}

//
vec3 historyCR(vec2 uv) {
  vec2 sp = uv * uSize;
  vec2 tc = floor(sp - 0.5) + 0.5;
  vec2 f = sp - tc;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 tc12 = (tc + w2 / w12) / uSize;
  vec2 tc0 = (tc - 1.0) / uSize;
  vec2 tc3 = (tc + 2.0) / uSize;
  vec3 r = texture(uHist, vec2(tc12.x, tc0.y)).rgb * (w12.x * w0.y)
         + texture(uHist, vec2(tc0.x, tc12.y)).rgb * (w0.x * w12.y)
         + texture(uHist, vec2(tc12.x, tc12.y)).rgb * (w12.x * w12.y)
         + texture(uHist, vec2(tc3.x, tc12.y)).rgb * (w3.x * w12.y)
         + texture(uHist, vec2(tc12.x, tc3.y)).rgb * (w12.x * w3.y);
  float ws = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(r / ws, vec3(0.0));
}

vec3 clipToBox(vec3 h, vec3 center, vec3 ext) {
  vec3 d = h - center;
  vec3 u = abs(d) / max(ext, vec3(1e-5));
  float m = max3(u);
  return m > 1.0 ? center + d / m : h;
}

void main() {
  gExposure = uParams.x;
  ivec2 pix = ivec2(gl_FragCoord.xy);
  ivec2 maxPix = ivec2(uSize) - 1;
  vec2 uv = (vec2(pix) + 0.5) / uSize;

  //
  vec3 sum = vec3(0.0);
  float wsum = 0.0;
  vec3 m1 = vec3(0.0), m2 = vec3(0.0);
  vec3 mn = vec3(1e9), mx = vec3(-1e9);
  float closest = 1.0, farthest = 0.0;
  ivec2 closestPix = pix;
  vec3 centerRaw = vec3(0.0);
  float still = uParams2.y;
  //
  float k = still > 0.0 ? 16.0 : uParams2.x;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      ivec2 q = clamp(pix + ivec2(x, y), ivec2(0), maxPix);
      vec3 c = safeHdr(texelFetch(uColor, q, 0).rgb);
      vec2 d = vec2(x, y) + uJitter;
      float w = exp(-k * dot(d, d));
      vec3 t = tmap(c);
      sum += t * w;
      wsum += w;
      vec3 yc = toYCoCg(t);
      m1 += yc; m2 += yc * yc;
      mn = min(mn, yc); mx = max(mx, yc);
      float z = texelFetch(uDepth, q, 0).r;
      if (x == 0 && y == 0) centerRaw = c;
      if (z < closest) { closest = z; closestPix = q; }
      farthest = max(farthest, z);
    }
  }
  vec3 cur = itmap(sum / wsum);
  vec3 mean = m1 / 9.0;
  vec3 sigma = sqrt(max(m2 / 9.0 - mean * mean, vec3(0.0)));

  //
  vec2 vel = texelFetch(uVelocity, closestPix, 0).xy;
  float zLin = linDepth(closest);
  vec2 cuv = (vec2(closestPix) + 0.5) / uSize;
  vec3 wp = worldAt(cuv + uJitter / uSize, min(closest, 0.999999));
  vec4 pc = uPrevViewProj * vec4(wp, 1.0);
  vec2 camVel = cuv + uJitter / uSize - (pc.xy / pc.w * 0.5 + 0.5);
  if (closest >= 1.0) {
    //
    if (dot(vel, vel) == 0.0) vel = camVel;
  }
  if (isBad(vel.x) || isBad(vel.y)) vel = vec2(0.0);
  vec2 velPx = vel * uSize;
  float speed = length(velPx);
  float objMotion = length((vel - camVel) * uSize);

  bool reset = uParams2.z > 0.5;
  vec2 huv = uv - vel;
  if (any(lessThan(huv, vec2(0.0))) || any(greaterThan(huv, vec2(1.0)))) reset = true;

  if (reset) {
    //
    bool seed = uParams4.w > 0.5;
    oColor = vec4(seed ? centerRaw : cur, 1.0);
    oAux = vec4(zLin, velPx, seed ? uParams.z : 1.0);
#ifdef DEBUG
    oDebug = vec4(1.0, 0.0, 0.0, 1.0);
#endif
    return;
  }

  //
  vec3 hist = safeHdr(historyCR(huv));

  //
  vec2 hp = huv * uSize - 0.5;
  ivec2 h0 = ivec2(floor(hp));
  float zFarPrev = 0.0;
  vec4 auxC = texelFetch(uAux, clamp(ivec2(floor(huv * uSize)), ivec2(0), maxPix), 0);
  float countMin = 1e9;
  for (int i = 0; i < 4; i++) {
    ivec2 q = clamp(h0 + ivec2(i & 1, i >> 1), ivec2(0), maxPix);
    vec4 a = texelFetch(uAux, q, 0);
    zFarPrev = max(zFarPrev, a.x);
    countMin = min(countMin, a.w);
  }
  //
  float zExpected = closest >= 1.0 ? zLin : max(pc.w, 1e-3);   //
  float tol = uParams2.w * zExpected + 0.05;
  //
  float disocc = saturate((zExpected - zFarPrev - tol) / tol);
  // velocity mismatch (moving part vs. background) => stale history
  float velDiff = length(auxC.yz - velPx);
  float velReject = saturate((velDiff - 1.5) / (2.0 + 0.5 * speed));
  //
  if (still > 0.0 || auxC.x < 0.0 || zFarPrev < 0.0) { disocc = 0.0; velReject = 0.0; }

  //
  float motionK = saturate(speed / 8.0);
  float objK = saturate(objMotion / 2.0);
  //
  //
  float calm = (1.0 - saturate((speed - 0.4) / 2.0)) * (1.0 - saturate(objMotion / 0.25)) * (1.0 - max(disocc, velReject));
  float zFar = linDepth(min(farthest, 0.999999));
  float edgeK = saturate((zFar - zLin) / max(zLin * 0.01, 1e-3));
  float contrastK = saturate(sigma.x / (mean.x + 0.05) * 3.0 - 0.3);
  float hold = calm * max(edgeK, contrastK) * saturate(auxC.w / 4.0);
  float gamma = uParams.w * mix(1.0, 0.75, max(motionK, objK * uParams3.y)) * (1.0 + 0.8 * hold);
  vec3 ext = sigma * gamma;
  vec3 pad = (mx - mn) * 0.25 * hold + vec3(0.004 * hold);
  vec3 bmin = max(mn - pad, mean - ext), bmax = min(mx + pad, mean + ext);
  vec3 bc = 0.5 * (bmin + bmax), be = 0.5 * (bmax - bmin);
  vec3 hY = toYCoCg(tmap(hist));
  vec3 hYc = clipToBox(hY, bc, be);
  float clipAmt = length(hYc - hY) / (length(be) + 1e-3);
  if (still > 0.0) hYc = hY;   //
  vec3 histC = safeHdr(itmap(fromYCoCg(hYc)));

  //
  float count = min(auxC.w, countMin + 1.0);
  float maxCount = uParams.z * (1.0 + hold);
  count *= (1.0 - disocc) * (1.0 - 0.85 * velReject);
  count = min(count, maxCount * mix(1.0, 0.5, motionK * uParams3.x));
  //
  if (uParams4.x > 0.0) {
    float borrowed = length((texelFetch(uVelocity, pix, 0).xy - vel) * uSize);   //
    count = min(count, mix(maxCount, min(uParams4.x, maxCount), saturate((max(objMotion, borrowed) - 0.05) / 0.6)));
  }
  if (still > 0.0) {
    count = min(auxC.w, still - 1.0 + uParams3.w);
    maxCount = 64.0;
  }
  count *= 1.0 - uParams4.z * (1.0 - 0.8 * hold) * saturate(clipAmt - 0.25) * (still > 0.0 ? 0.0 : 1.0);
  float alpha = 1.0 / (count + 1.0);
  //
  if (still <= 0.0 && uParams4.y > 0.0 && alpha < 1.0) alpha = saturate(alpha * mix(1.0, 0.25 + 2.5 * exp(-6.0 * dot(uJitter, uJitter)), uParams4.y * saturate(speed / 0.5)));
  alpha = max(alpha, still > 0.0 ? 0.0 : uParams.y * objK);
  alpha = max(alpha, disocc);

  //
  float lw = still > 0.0 ? 0.0 : uParams3.z * gExposure;
  float wc = alpha / (1.0 + luminance(cur) * lw);
  float wh = (1.0 - alpha) / (1.0 + luminance(histC) * lw);
  vec3 outc = (cur * wc + histC * wh) / max(wc + wh, 1e-6);
  outc = safeHdr(outc);

  oColor = vec4(outc, 1.0);
  oAux = vec4(zLin, velPx, min(count + 1.0, maxCount));
#ifdef DEBUG
  if (uDebug == 1) oDebug = vec4(disocc, velReject, saturate(clipAmt), 1.0);
  else if (uDebug == 2) oDebug = vec4(vec3(1.0 - alpha), 1.0);
  else if (uDebug == 3) oDebug = vec4(velPx * 0.05 + 0.5, objK, 1.0);
  else oDebug = vec4(vec3(count / maxCount), 1.0);
#endif
}
`;
export const SHARPEN_FS = `
#include <common>
${COMMON}
in vec2 vUv;
uniform sampler2D uSrc;
uniform float uAmount;
uniform float uExposure;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 mx = textureSize(uSrc, 0) - 1;
  vec3 c = texelFetch(uSrc, p, 0).rgb;
  vec3 n = texelFetch(uSrc, clamp(p + ivec2(0, 1), ivec2(0), mx), 0).rgb;
  vec3 s = texelFetch(uSrc, clamp(p + ivec2(0, -1), ivec2(0), mx), 0).rgb;
  vec3 e = texelFetch(uSrc, clamp(p + ivec2(1, 0), ivec2(0), mx), 0).rgb;
  vec3 w = texelFetch(uSrc, clamp(p + ivec2(-1, 0), ivec2(0), mx), 0).rgb;
  vec3 mn = min(c, min(min(n, s), min(e, w)));
  vec3 mx3 = max(c, max(max(n, s), max(e, w)));
  //
  vec3 tmn = mn / (1.0 + mn * uExposure), tmx = mx3 / (1.0 + mx3 * uExposure);
  vec3 amp = sqrt(saturate(min(tmn, 1.0 - tmx) / max(tmx, 1e-4)));
  vec3 wt = -amp * uAmount * 0.2;
  vec3 r = (c + (n + s + e + w) * wt) / (1.0 + 4.0 * wt);
  o = vec4(safeHdr(clamp(r, mn, mx3)), 1.0);
}
`;
export const SEED_FS = `
${COMMON}
in vec2 vUv;
uniform sampler2D uSrc;
uniform float uCount;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oAux;
void main() {
  oColor = vec4(safeHdr(texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0).rgb), 1.0);
  oAux = vec4(-1.0, 0.0, 0.0, uCount);
}
`;
