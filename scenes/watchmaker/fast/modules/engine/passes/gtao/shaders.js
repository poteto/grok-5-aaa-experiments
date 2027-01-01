export const COMMON = `
#include <common>

uniform vec4 uProjInfo;   //
uniform vec2 uFullSize;   //
uniform vec2 uHalfSize;   //

//
vec3 viewPosFromUv(vec2 uv, float z) {
  vec2 ndc = uv * 2.0 - 1.0;
  return vec3((ndc + uProjInfo.zw) * uProjInfo.xy * z, -z);
}
vec2 uvFromViewPos(vec3 p) {
  vec2 ndc = p.xy / (uProjInfo.xy * -p.z) - uProjInfo.zw;
  return ndc * 0.5 + 0.5;
}
//
ivec2 subOffset(float code) { int c = int(code + 0.5); return ivec2(c & 1, c >> 1); }
vec2 halfTexelUv(ivec2 h, float code) {
  ivec2 f = min(h * 2 + subOffset(code), ivec2(uFullSize) - 1);
  return (vec2(f) + 0.5) / uFullSize;
}
`;
export const PREPARE_FS = `
${COMMON}
uniform sampler2D uDepth;
uniform sampler2D uNormal;
uniform mat4 uView;
uniform vec2 uNearFar;
uniform float uEdgeThreshold;
layout(location = 0) out vec4 oDepth;
layout(location = 1) out vec4 oNormal;

void main() {
  ivec2 h = ivec2(gl_FragCoord.xy);
  ivec2 fmax = ivec2(uFullSize) - 1;
  float zs[4];
  float zmin = 1e20, zmax = -1e20;
  int imin = 0, imax = 0;
  int valid = 0;
  for (int i = 0; i < 4; i++) {
    ivec2 f = min(h * 2 + ivec2(i & 1, i >> 1), fmax);
    float d = texelFetch(uDepth, f, 0).r;
    float z = d >= 1.0 ? 1e10 : linearDepth(d, uNearFar.x, uNearFar.y);
    zs[i] = z;
    if (z < 1e9) valid++;
    if (z < zmin) { zmin = z; imin = i; }
    if (z > zmax) { zmax = z; imax = i; }
  }
  int pick = 0;
  if (valid == 0) {
    oDepth = vec4(-1.0, 0.0, 0.0, 1.0);
    oNormal = vec4(0.0, 0.0, 1.0, -1.0);
    return;
  }
  bool edge = (zmax - zmin) > uEdgeThreshold * zmin;
  if (uEdgeThreshold <= 0.0) {
    pick = (h.x & 1) | ((h.y & 1) << 1);
    pick ^= (pick >> 1); //
    if (zs[pick] > 1e9) pick = imin;
  } else if (edge) {
    bool odd = ((h.x + h.y) & 1) == 1;
    pick = odd ? imax : imin;
    if (zs[pick] > 1e9) pick = imin;
  } else {
    pick = 0;
  }
  ivec2 f = min(h * 2 + ivec2(pick & 1, pick >> 1), fmax);
  vec3 nW = octDecode(texelFetch(uNormal, f, 0).xy);
  vec3 nV = normalize(mat3(uView) * nW);
  oDepth = vec4(zs[pick], 0.0, 0.0, 1.0);
  oNormal = vec4(nV, float(pick));
}
`;
export const MAIN_FS = `
${COMMON}
uniform sampler2D uZ;        //
uniform sampler2D uN;        //
uniform sampler2D uNoise;    //
uniform vec4 uNoiseOffset;
uniform vec4 uAO;            //
uniform vec4 uAO2;           //
uniform vec4 uLight;         //
uniform vec4 uContact;       //
uniform vec4 uContact2;      //
uniform mat4 uInvView;
uniform int uChecker;

layout(location = 0) out vec4 oRaw;
#ifdef BENT_NORMAL
layout(location = 1) out vec4 oBent;
#endif

const float HALF_PI = 1.57079632679;

float fastAcos(float x) {
  float r = (-0.156583 * abs(x) + HALF_PI) * sqrt(max(1.0 - abs(x), 0.0));
  return x >= 0.0 ? r : PI - r;
}
float fastAtan2(float y, float x) {
  float ax = abs(x), ay = abs(y);
  float a = min(ax, ay) / max(max(ax, ay), 1e-20);
  float s = a * a;
  float r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * a + a;
  if (ay > ax) r = HALF_PI - r;
  if (x < 0.0) r = PI - r;
  return y < 0.0 ? -r : r;
}
uint popcount(uint v) {
  v = v - ((v >> 1u) & 0x55555555u);
  v = (v & 0x33333333u) + ((v >> 2u) & 0x33333333u);
  return (((v + (v >> 4u)) & 0x0F0F0F0Fu) * 0x01010101u) >> 24u;
}
uint bitRange(uint a, uint b) {
  if (b <= a) return 0u;
  uint cnt = min(b - a, 32u);
  uint m = cnt == 32u ? 0xFFFFFFFFu : ((1u << cnt) - 1u);
  return m << a;
}

//
struct Slice { float n; float sinN; float cosN; float gLo; float g0; float invTotal; };

float gAnti(float s, float c, float t, Slice sl) {
  float c2 = c * c - s * s, s2 = 2.0 * s * c;
  return 0.25 * (-(c2 * sl.cosN + s2 * sl.sinN) + 2.0 * t * sl.sinN);
}
float cdf(float t, Slice sl) {
  t = clamp(t, sl.n - HALF_PI, sl.n + HALF_PI);
  float g = gAnti(sin(t), cos(t), t, sl);
  float f = t < 0.0 ? sl.gLo - g : sl.gLo - 2.0 * sl.g0 + g;
  return clamp(f * sl.invTotal, 0.0, 1.0);
}

//
float cdfSC(vec3 a, Slice sl) {
  float t = a.z;
  if (t <= sl.n - HALF_PI) return 0.0;
  if (t >= sl.n + HALF_PI) return 1.0;
  float g = gAnti(a.x, a.y, t, sl);
  float f = t < 0.0 ? sl.gLo - g : sl.gLo - 2.0 * sl.g0 + g;
  return clamp(f * sl.invTotal, 0.0, 1.0);
}

vec2 blockUv(ivec2 h) { return (vec2(h) * 2.0 + 1.0) / uFullSize; }

#ifdef BENT_NORMAL
//
vec3 bentFromMask(uint mask, Slice sl, vec3 V, vec3 T) {
  vec3 acc = vec3(0.0);
  float tPrev = sl.n - HALF_PI;
  for (int g = 0; g < 8; g++) {
    //
    float target = float(g + 1) / 8.0;
    float lo = tPrev, hi = sl.n + HALF_PI;
    for (int i = 0; i < 7; i++) { float m = 0.5 * (lo + hi); if (cdf(m, sl) < target) lo = m; else hi = m; }
    float tNext = g == 7 ? sl.n + HALF_PI : 0.5 * (lo + hi);
    float clear = 4.0 - float(popcount((mask >> uint(g * 4)) & 15u));
    float tm = 0.5 * (tPrev + tNext);
    acc += (V * cos(tm) + T * sin(tm)) * clear;
    tPrev = tNext;
  }
  return acc * (1.0 / 32.0);
}
#endif

#if CONTACT_STEPS > 0
float contactShadow(vec3 P, vec3 N, float pxMm, vec4 nz) {
  vec3 L; float angR;
  if (uLight.w > 0.5) {
    vec3 tl = uLight.xyz - P;
    float dl = length(tl);
    L = tl / dl; angR = uContact.z / dl;
  } else { L = uLight.xyz; angR = uContact.z; }
  float NoL = dot(N, L);
  if (NoL <= 0.0) return 1.0;
  vec3 t1 = normalize(abs(L.y) < 0.99 ? cross(L, vec3(0.0, 1.0, 0.0)) : cross(L, vec3(1.0, 0.0, 0.0)));
  vec3 t2 = cross(L, t1);
  float rr = sqrt(nz.w) * angR;
  float aa = nz.x * TAU;
  vec3 Lj = normalize(L + (t1 * cos(aa) + t2 * sin(aa)) * rr);

  float len = uContact.x, thick = uContact.y;
  vec3 O = P + N * (pxMm * uContact2.x * (1.0 + 2.0 * (1.0 - NoL)));
  float stepLen = len / float(CONTACT_STEPS);
  float occ = 0.0;
  float zPrev = -O.z;
  for (int i = 0; i < CONTACT_STEPS; i++) {
    float t = (float(i) + 0.5 + 0.5 * nz.y) * stepLen;
    vec3 Q = O + Lj * t;
    if (Q.z > -1e-3) break;
    vec2 uv = uvFromViewPos(Q);
    if (any(lessThanEqual(uv, vec2(0.0))) || any(greaterThanEqual(uv, vec2(1.0)))) break;
    ivec2 sh = min(ivec2(uv * uFullSize * 0.5), ivec2(uHalfSize) - 1);
    float zs = texelFetch(uZ, sh, 0).r;
    float qz = -Q.z;
    if (zs > 0.0) {
      float zlo = min(qz, zPrev), zhi = max(qz, zPrev);
      vec3 S = viewPosFromUv(blockUv(sh), zs);
      float planeD = dot(S - P, N);
      float th = thick + uContact2.y * t;
      if (planeD > pxMm * 0.5 && zhi > zs && zlo < zs + th) {
        float wT = 1.0 - smoothstep(th * 0.5, th, zlo - zs);
        float wL = 1.0 - smoothstep(len * 0.6, len, t);
        vec2 e = min(uv, 1.0 - uv);
        float wE = smoothstep(0.0, 0.04, min(e.x, e.y));
        occ = max(occ, wT * wL * wE);
        if (occ > 0.97) break;
      }
    }
    zPrev = qz;
  }
  return 1.0 - occ * uContact.w;
}
#endif

#ifdef CHECKER
uniform sampler2D uPrevHist;   //
uniform sampler2D uVelocity;
uniform vec4 uChecker2;        // x = has velocity, y = refresh stale tiles, z = min history count to skip
// A skipped tile is shaded anyway when its history is stale (skipped last frame too, which happens when
//
bool tileNeedsRefresh(ivec2 hp) {
  ivec2 q = min(((hp >> 3) << 3) + 4, ivec2(uHalfSize) - 1);
  if (texelFetch(uZ, q, 0).r < 0.0) q = hp;
  vec2 vel = uChecker2.x > 0.5 ? texelFetch(uVelocity, min(q * 2, ivec2(uFullSize) - 1), 0).xy : vec2(0.0);
  ivec2 pq = ivec2(floor(vec2(q) - vel * uFullSize * 0.5 + 0.5));
  if (any(lessThan(pq, ivec2(0))) || any(greaterThanEqual(pq, ivec2(uHalfSize)))) return true;
  vec4 h = texelFetch(uPrevHist, pq, 0);
  return h.z < uChecker2.z || h.w > 0.5;
}
bool checkerSkip(ivec2 hp) {
  if ((((hp.x >> 3) + (hp.y >> 3) + uChecker) & 1) == 0) return false;
  return !(uChecker2.y > 0.5 && tileNeedsRefresh(hp));
}
#endif

void main() {
  ivec2 hp = ivec2(gl_FragCoord.xy);
#ifdef CHECKER
  //
  if (uChecker >= 0 && checkerSkip(hp)) { oRaw = vec4(-1.0, -1.0, 0.0, 1.0);
#ifdef BENT_NORMAL
    oBent = vec4(0.0);
#endif
    return; }
#endif
  float zc = texelFetch(uZ, hp, 0).r;
  if (zc < 0.0) {
    oRaw = vec4(1.0, 1.0, 0.0, 1.0);
#ifdef BENT_NORMAL
    oBent = vec4(0.0);
#endif
    return;
  }
  vec4 nc = texelFetch(uN, hp, 0);
  vec2 uvc = halfTexelUv(hp, nc.w);
  vec3 P = viewPosFromUv(uvc, zc);
  vec3 N = normalize(nc.xyz);
  vec3 V = normalize(-P);
  vec4 nz = fract(texelFetch(uNoise, hp & 63, 0) + uNoiseOffset);

  float pxMm = 2.0 * uProjInfo.y * zc / uHalfSize.y;
  float radiusPx = min(uAO.x / pxMm, uAO.w);
  float radiusMm = radiusPx * pxMm;
  vec3 Pb = P + N * (pxMm * uAO2.y);
  vec2 originPx = uvc * uFullSize * 0.5;

  float aoSum = 0.0;
#ifdef BENT_NORMAL
  vec3 bentSum = vec3(0.0);
#endif

  if (radiusPx >= 1.0) {
    for (int si = 0; si < SLICES; si++) {
      float phi = (float(si) + nz.x) * (PI / float(SLICES));
      vec2 dir = vec2(cos(phi), sin(phi));
      vec3 T = normalize(vec3(dir, 0.0) - V * dot(vec3(dir, 0.0), V));
      vec3 axis = cross(T, V);
      vec3 pN = N - axis * dot(N, axis);
      float pLen = max(length(pN), 1e-4);
      float cosN = clamp(dot(pN, V) / pLen, -1.0, 1.0);
      float sinN = clamp(dot(pN, T) / pLen, -1.0, 1.0);
      float n = fastAtan2(sinN, cosN);

      Slice sl;
      sl.n = n; sl.sinN = sinN; sl.cosN = cosN;
      sl.gLo = gAnti(-cosN, sinN, n - HALF_PI, sl);
      sl.g0 = gAnti(0.0, 1.0, 0.0, sl);
      float total = max(sl.gLo + gAnti(cosN, -sinN, n + HALF_PI, sl) - 2.0 * sl.g0, 1e-5);
      sl.invTotal = 1.0 / total;

#ifdef BITMASK
      uint mask = 0u;
#else
      float hc0 = -sinN, hc1 = sinN;
#endif
      for (int side = 0; side < 2; side++) {
        float sg = side == 0 ? 1.0 : -1.0;
        vec2 sdir = dir * sg;
        float edgeT = side == 0 ? n + HALF_PI : n - HALF_PI;
        float z1 = zc, d1 = 0.0, z2 = zc, d2 = 0.0;
        int count = 0;
        vec3 prevS = side == 0 ? vec3(cosN, -sinN, edgeT) : vec3(-cosN, sinN, edgeT);
        bool attached = true; //

        for (int k = 0; k < STEPS; k++) {
          float u = (float(k) + nz.y) / float(STEPS);
          float dpx = max(u * u * radiusPx, float(k) * 0.75 + 0.75);
          if (dpx > radiusPx + 0.5) break;
          ivec2 sh = ivec2(floor(originPx + sdir * dpx));
          if (any(lessThan(sh, ivec2(0))) || any(greaterThanEqual(sh, ivec2(uHalfSize)))) break;
          if (sh == hp) { sh = ivec2(floor(originPx + sdir * (dpx + 1.0))); }
          float zs = texelFetch(uZ, sh, 0).r;
          if (zs < 0.0) { attached = false; count = 0; z1 = -1.0; d1 = dpx; continue; }
          vec3 S = viewPosFromUv(blockUv(sh), zs);
          vec3 D = S - Pb;
          float len = length(D);
          float fall = clamp((radiusMm - len) / (radiusMm * uAO.z), 0.0, 1.0);

#ifdef BITMASK
          float dT = dot(D, T), dV = dot(D, V);
          float il = 1.0 / max(len, 1e-6);
          //
          float aF = fastAtan2(sg * dT, dV); if (aF < -HALF_PI) aF += TAU;
          vec3 F = vec3(dT * il, dV * il, sg * aF);                      //
          float bV = dV - uAO.y;
          float ib = inversesqrt(dT * dT + bV * bV);
          float aB = fastAtan2(sg * dT, bV); if (aB < -HALF_PI) aB += TAU;
          vec3 B = vec3(dT * ib, bV * ib, sg * aB);                      //
          vec3 L3 = F.z < B.z ? F : B;
          vec3 H3 = F.z < B.z ? B : F;

          if (uAO2.w > 0.0) {
            float sd = dpx - d1;
            float tol = 0.5 * uAO.y + 0.35 * sd * pxMm;
            bool cont;
            if (count == 0) {
              float h = dot(S - P, N);
              cont = attached && h < uAO.y + sd * pxMm && abs(zs - zc) < uAO.y + 1.5 * sd * pxMm;
            } else {
              float pred = count > 1 ? z1 + (z1 - z2) * sd / max(d1 - d2, 1e-3) : z1 + (z1 - zc) * sd / max(d1, 1e-3);
              cont = z1 > 0.0 && (abs(zs - pred) < tol || abs(zs - z1) < tol * 0.5);
            }
            if (cont) {
              if (prevS.z < L3.z) L3 = prevS;
              if (prevS.z > H3.z) H3 = prevS;
            } else attached = false;
          }
          if (fall > 0.0) {
            if (fall < 1.0) {
              L3.z = F.z + (L3.z - F.z) * fall; L3.xy = vec2(sin(L3.z), cos(L3.z));
              H3.z = F.z + (H3.z - F.z) * fall; H3.xy = vec2(sin(H3.z), cos(H3.z));
            }
            uint ia = uint(floor(cdfSC(L3, sl) * 32.0 + nz.z));
            uint ib2 = uint(floor(cdfSC(H3, sl) * 32.0 + nz.z));
            mask |= bitRange(ia, ib2);
          }
          prevS = F;
#else
          float c = dot(D, V) / max(len, 1e-6);
          float edge = side == 0 ? -sinN : sinN;
          c = mix(edge, c, fall);
          if (side == 0) hc0 = c > hc0 ? c : mix(hc0, c, uAO2.z);
          else hc1 = c > hc1 ? c : mix(hc1, c, uAO2.z);
#endif
          z2 = z1; d2 = d1; z1 = zs; d1 = dpx; count++;
        }
      }

#ifdef BITMASK
      aoSum += (1.0 - float(popcount(mask)) * (1.0 / 32.0)) * total * pLen;
#ifdef BENT_NORMAL
      bentSum += bentFromMask(mask, sl, V, T) * total * pLen;
#endif
#else
      float h0 = fastAcos(clamp(hc0, -1.0, 1.0));
      float h1 = -fastAcos(clamp(hc1, -1.0, 1.0));
      h0 = n + min(h0 - n, HALF_PI);
      h1 = n + max(h1 - n, -HALF_PI);
      float a0 = 0.25 * (-cos(2.0 * h0 - n) + cosN + 2.0 * h0 * sinN);
      float a1 = 0.25 * (-cos(2.0 * h1 - n) + cosN + 2.0 * h1 * sinN);
      aoSum += (a0 + a1) * pLen;
#ifdef BENT_NORMAL
      float bv = (sin(h0) * sin(h0) + sin(h1) * sin(h1)) * 0.5;
      float bt = (h0 + h1) * 0.5 - (sin(2.0 * h0) + sin(2.0 * h1)) * 0.25;
      bentSum += (V * bv + T * bt) * pLen;
#endif
#endif
    }
  } else {
    aoSum = float(SLICES);
#ifdef BENT_NORMAL
    bentSum = N;
#endif
  }
  float ao = max(aoSum / float(SLICES), 0.0);   //
  ao = uAO2.x == 1.0 ? ao : pow(ao, uAO2.x);

  float contact = 1.0;
#if CONTACT_STEPS > 0
  contact = contactShadow(P, N, pxMm, nz);
#endif
  oRaw = vec4(ao, contact, 0.0, 1.0);
#ifdef BENT_NORMAL
  vec3 bn = dot(bentSum, bentSum) > 1e-8 ? normalize(bentSum) : N;
  oBent = vec4(mat3(uInvView) * bn, ao);
#endif
}
`;
export const TEMPORAL_FS = `
${COMMON}
uniform sampler2D uRaw;
uniform sampler2D uZ;
uniform sampler2D uN;
uniform sampler2D uHist;
uniform sampler2D uPrevZ;
uniform sampler2D uVelocity;
uniform mat4 uInvView;
uniform mat4 uPrevView;
uniform vec4 uTemporal;   //
uniform vec4 uTemporal2;  //
uniform vec4 uTemporal3;  //
layout(location = 0) out vec4 oHist;

//
vec2 spatialFill(ivec2 hp, float zc, float pxMm) {
  vec2 acc = vec2(0.0); float wsum = 0.0;
  int R = int(uTemporal2.z);
  for (int d = 0; d < 8; d++) {
    ivec2 dir = d == 0 ? ivec2(1, 0) : d == 1 ? ivec2(-1, 0) : d == 2 ? ivec2(0, 1) : d == 3 ? ivec2(0, -1)
              : d == 4 ? ivec2(1, 1) : d == 5 ? ivec2(-1, 1) : d == 6 ? ivec2(1, -1) : ivec2(-1, -1);
    for (int k = 1; k <= 16; k++) {
      if (k > R) break;
      ivec2 q = hp + dir * k;
      if (any(lessThan(q, ivec2(0))) || any(greaterThanEqual(q, ivec2(uHalfSize)))) break;
      vec2 v = texelFetch(uRaw, q, 0).xy;
      if (v.x < 0.0) continue;
      float zq = texelFetch(uZ, q, 0).r;
      float w = zq > 0.0 ? exp(-abs(zq - zc) / (pxMm * 4.0 + 0.05)) / float(k) : 0.0;
      acc += v * w; wsum += w;
      break;
    }
  }
  return wsum > 1e-5 ? acc / wsum : vec2(1.0);
}

void main() {
  ivec2 hp = ivec2(gl_FragCoord.xy);
  float zc = texelFetch(uZ, hp, 0).r;
  vec2 cur = texelFetch(uRaw, hp, 0).xy;
  if (zc < 0.0) { oHist = vec4(1.0, 1.0, 0.0, 0.0); return; }
  bool skipped = cur.x < 0.0;
  float pxMm = 2.0 * uProjInfo.y * zc / uHalfSize.y;
  if (uTemporal.z > 0.5) { oHist = vec4(skipped ? spatialFill(hp, zc, pxMm) : cur, 1.0, skipped ? 1.0 : 0.0); return; }

  vec4 nc = texelFetch(uN, hp, 0);
  vec2 uv = halfTexelUv(hp, nc.w);
  vec3 P = viewPosFromUv(uv, zc);

  //
  ivec2 fp = min(hp * 2 + subOffset(nc.w), ivec2(uFullSize) - 1);
  vec3 Pw = (uInvView * vec4(P, 1.0)).xyz;
  float prevZCam = -(uPrevView * vec4(Pw, 1.0)).z;
  vec2 vel = uTemporal2.y > 0.5 ? texelFetch(uVelocity, fp, 0).xy : vec2(0.0);
  vec2 hpos = vec2(hp) - vel * uFullSize * 0.5;
  vec4 acc = vec4(0.0);
  float accW = 0.0;
  if (all(greaterThanEqual(hpos, vec2(-0.5))) && all(lessThanEqual(hpos, uHalfSize - 0.5))) {
    ivec2 h0 = ivec2(floor(hpos));
    vec2 fr = hpos - vec2(h0);
    float tol = uTemporal2.x * zc + pxMm * 3.0;
    for (int i = 0; i < 4; i++) {
      ivec2 o = ivec2(i & 1, i >> 1);
      ivec2 q = clamp(h0 + o, ivec2(0), ivec2(uHalfSize) - 1);
      float pz = texelFetch(uPrevZ, q, 0).r;
      float bw = (o.x == 1 ? fr.x : 1.0 - fr.x) * (o.y == 1 ? fr.y : 1.0 - fr.y);
      float dz = min(abs(pz - prevZCam), abs(pz - zc));
      float w = pz > 0.0 ? bw * (1.0 - smoothstep(tol * 0.5, tol, dz)) : 0.0;
      vec4 hv = texelFetch(uHist, q, 0);
      w *= hv.z > 0.0 ? 1.0 : 0.0;
      acc += hv * w;
      accW += w;
    }
  }
  if (accW < 0.05) { oHist = vec4(skipped ? spatialFill(hp, zc, pxMm) : cur, 1.0, skipped ? 1.0 : 0.0); return; }
  vec4 hist = acc / accW;
  if (skipped) { oHist = vec4(hist.xy, hist.z, hist.w + 1.0); return; }
  float count = hist.z;

  //
  vec2 m1 = vec2(0.0), m2 = vec2(0.0), mn = cur, mx = cur;
  float wsum = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(hp + ivec2(x, y), ivec2(0), ivec2(uHalfSize) - 1);
    float zq = texelFetch(uZ, q, 0).r;
    vec2 v = texelFetch(uRaw, q, 0).xy;
    float w = (zq > 0.0 && v.x >= 0.0 && abs(zq - zc) < pxMm * 6.0 + zc * 0.01) ? 1.0 : 0.0;
    m1 += v * w; m2 += v * v * w; wsum += w;
    if (w > 0.0) { mn = min(mn, v); mx = max(mx, v); }
  }
  m1 /= max(wsum, 1.0); m2 /= max(wsum, 1.0);
  vec2 sigma = sqrt(max(m2 - m1 * m1, 0.0));
  vec2 hc = hist.xy;
  if (uTemporal.w < 0.5) {
    vec2 gam = vec2(uTemporal.y, uTemporal3.w);
    vec2 lo = max(m1 - gam * sigma, mn) - 0.015;
    vec2 hi = min(m1 + gam * sigma, mx) + 0.015;
    hc = clamp(hist.xy, lo, hi);
    float clampAmt = max(abs(hc.x - hist.x), abs(hc.y - hist.y));
    count = mix(count, 1.0, clamp(clampAmt * 6.0, 0.0, 0.75));
  }
  count = min(count + 1.0, uTemporal.x);
  float ccount = uTemporal.w < 0.5 ? min(count, uTemporal3.z) : count;
  oHist = vec4(mix(hc, cur, vec2(1.0 / count, 1.0 / ccount)), count, 0.0);
}
`;
export const BLUR_FS = `
${COMMON}
uniform sampler2D uSrc;
uniform sampler2D uZ;
uniform sampler2D uN;
uniform vec2 uDir;
uniform vec4 uBlur;   //
layout(location = 0) out vec4 oBlur;

void main() {
  ivec2 hp = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(uSrc, hp, 0);
  float zc = texelFetch(uZ, hp, 0).r;
  if (zc < 0.0) { oBlur = c; return; }
  vec4 nc = texelFetch(uN, hp, 0);
  vec3 N = nc.xyz;
  vec3 P = viewPosFromUv(halfTexelUv(hp, nc.w), zc);
  float pxMm = 2.0 * uProjInfo.y * zc / uHalfSize.y;
  float fresh = clamp(1.0 - (c.z - 1.0) / 10.0, 0.0, 1.0);
  float sa = uBlur.x * mix(0.7, 1.5, fresh);
  float sc = uBlur.z * mix(0.7, 1.5, fresh);
  //
  vec2 sum = c.xy, wsum = vec2(1.0);
  for (int i = 1; i <= BLUR_TAPS; i++) {
    float fi = float(i);
    float ga = exp(-fi * fi / (2.0 * sa * sa));
    float gc = exp(-fi * fi / (2.0 * sc * sc));
    for (int s = -1; s <= 1; s += 2) {
      ivec2 q = hp + ivec2(uDir) * (i * s);
      if (any(lessThan(q, ivec2(0))) || any(greaterThanEqual(q, ivec2(uHalfSize)))) continue;
      float zq = texelFetch(uZ, q, 0).r;
      if (zq < 0.0) continue;
      vec4 nq = texelFetch(uN, q, 0);
      vec3 Pq = viewPosFromUv(halfTexelUv(q, nq.w), zq);
      float pd = abs(dot(Pq - P, N)) / (pxMm * uBlur.y);
      float wn = max(dot(nq.xyz, N), 0.0);
      wn *= wn; wn *= wn; wn *= wn;
      float wg = exp(-pd * pd) * wn;
      vec2 w = vec2(ga, gc) * wg;
      sum += texelFetch(uSrc, q, 0).xy * w;
      wsum += w;
    }
  }
  oBlur = vec4(sum / wsum, c.z, 1.0);
}
`;
export const UPSAMPLE_FS = `
${COMMON}
uniform sampler2D uSrc;
uniform sampler2D uZ;
uniform sampler2D uN;
uniform sampler2D uDepth;
uniform sampler2D uNormal;
uniform mat4 uView;
uniform vec2 uNearFar;
uniform vec4 uUp;   //
layout(location = 0) out vec4 oUp;
#ifdef BENT_NORMAL
uniform sampler2D uBent;
layout(location = 1) out vec4 oBentUp;
#endif

void main() {
  ivec2 fp = ivec2(gl_FragCoord.xy);
  float d = texelFetch(uDepth, fp, 0).r;
  if (d >= 1.0) {
    oUp = vec4(1.0);
#ifdef BENT_NORMAL
    oBentUp = vec4(0.0);
#endif
    return;
  }
  vec3 Nw = octDecode(texelFetch(uNormal, fp, 0).xy);
  vec3 N = mat3(uView) * Nw;
  float z = linearDepth(d, uNearFar.x, uNearFar.y);
  float pxMm = 2.0 * uProjInfo.y * z / uFullSize.y;          //
  //
  float nzc = N.z < 0.0 ? min(N.z, -0.15) : max(N.z, 0.15);
  vec2 slope = vec2(N.x, N.y) / nzc * pxMm;                  // d(depth)/d(pixel) ; view z = -depth
  float tol = pxMm * 2.0 * uUp.x + z * 0.002;

  vec2 hpos = (vec2(fp) + 0.5) * 0.5 - 0.5;
  ivec2 h0 = ivec2(floor(hpos));
  vec2 fr = fract(hpos);
  vec2 sum = vec2(0.0);
  float wsum = 0.0;
  float bestMerit = 1e9;
  vec2 best = vec2(1.0);
#ifdef BENT_NORMAL
  vec3 bsum = vec3(0.0);
#endif
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1);
    ivec2 q = clamp(h0 + o, ivec2(0), ivec2(uHalfSize) - 1);
    float zq = texelFetch(uZ, q, 0).r;
    vec4 nq = texelFetch(uN, q, 0);
    vec2 bw2 = mix(1.0 - fr, fr, vec2(o));
    float bw = bw2.x * bw2.y + 0.01;
    //
    vec2 qf = vec2(q * 2 + subOffset(nq.w)) ;
    vec2 off = qf - vec2(fp);
    float zp = z + dot(slope, off);
    float dz = abs(zq - zp) / tol;
    float nd = max(dot(nq.xyz, N), 0.0);
    float wn = nd * nd; wn *= wn; wn *= wn;
    float valid = zq > 0.0 ? 1.0 : 0.0;
    float w = bw * wn * valid / (1.0 + dz * dz * dz * dz) ;
    vec2 v = texelFetch(uSrc, q, 0).xy;
    sum += v * w;
    wsum += w;
    float merit = dz + (1.0 - nd) * 4.0 + (1.0 - valid) * 1e6;
    if (merit < bestMerit) { bestMerit = merit; best = v; }
#ifdef BENT_NORMAL
    bsum += texelFetch(uBent, q, 0).xyz * w;
#endif
  }
  vec2 r = (wsum > 1e-3 && bestMerit < 6.0) ? sum / wsum : best;
  r.x = mix(1.0, r.x, uUp.y);
  oUp = vec4(r, 1.0, 1.0);
#ifdef BENT_NORMAL
  vec3 bn = wsum > 1e-3 ? bsum / wsum : Nw;
  oBentUp = vec4(dot(bn, bn) > 1e-6 ? normalize(bn) : Nw, r.x);
#endif
}
`;
export const BLUR_LEAN_FS = `
${COMMON}
uniform sampler2D uSrc;
uniform sampler2D uZ;
uniform sampler2D uN;
uniform vec2 uDir;
uniform vec4 uBlur;
uniform float uZRef;
layout(location = 0) out vec4 oBlur;
void main() {
  ivec2 hp = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(uSrc, hp, 0);
#ifdef FIRST
  float zc = texelFetch(uZ, hp, 0).r;
  if (zc < 0.0) { oBlur = vec4(1.0, 1.0, 0.0, -30000.0); return; }
  c.w = clamp(zc - uZRef, -20000.0, 20000.0);
#else
  if (c.w < -25000.0) { oBlur = c; return; }
  float zc = c.w + uZRef;
#endif
  vec3 N = texelFetch(uN, hp, 0).xyz;
  float pxMm = 2.0 * uProjInfo.y * zc / uHalfSize.y;
  float nzc = N.z < 0.0 ? min(N.z, -0.15) : max(N.z, 0.15);
  float slope = dot(N.xy, uDir) / nzc * pxMm;
  float invTol = 1.0 / (pxMm * uBlur.y * 1.5 + zc * 0.001);
  float fresh = clamp(1.0 - (c.z - 1.0) / 10.0, 0.0, 1.0);
  vec2 sg = uBlur.xz * mix(0.7, 1.5, fresh);
  vec2 ik = -0.5 / (sg * sg);
  vec2 sum = c.xy, wsum = vec2(1.0);
  ivec2 dir = ivec2(uDir), lim = ivec2(uHalfSize) - 1;
  for (int i = 1; i <= BLUR_TAPS; i++) {
    float fi = float(i);
    vec2 g = exp(fi * fi * ik);
    for (int s = -1; s <= 1; s += 2) {
      ivec2 q = clamp(hp + dir * (i * s), ivec2(0), lim);
      vec4 v = texelFetch(uSrc, q, 0);
#ifdef FIRST
      float dz = texelFetch(uZ, q, 0).r - zc;
#else
      float dz = v.w - c.w;
#endif
      float pd = (dz - slope * fi * float(s)) * invTol;
      vec2 w = g * exp(-pd * pd);
      sum += v.xy * w; wsum += w;
    }
  }
  oBlur = vec4(sum / wsum, c.z, c.w);
}
`;
export const UPSAMPLE_LEAN_FS = `
${COMMON}
uniform sampler2D uSrc;
uniform sampler2D uDepth;
uniform sampler2D uNormal;
uniform mat4 uView;
uniform vec2 uNearFar;
uniform vec4 uUp;
uniform float uZRef;
layout(location = 0) out vec4 oUp;
void main() {
  ivec2 fp = ivec2(gl_FragCoord.xy);
  float d = texelFetch(uDepth, fp, 0).r;
  if (d >= 1.0) { oUp = vec4(1.0); return; }
  vec3 N = mat3(uView) * octDecode(texelFetch(uNormal, fp, 0).xy);
  float z = linearDepth(d, uNearFar.x, uNearFar.y);
  float pxMm = 2.0 * uProjInfo.y * z / uFullSize.y;
  float nzc = N.z < 0.0 ? min(N.z, -0.15) : max(N.z, 0.15);
  vec2 slope = N.xy / nzc * pxMm;
  float invTol = 1.0 / (pxMm * 2.0 * uUp.x + z * 0.002);
  float zr = z - uZRef;
  vec2 hpos = (vec2(fp) + 0.5) * 0.5 - 0.5;
  ivec2 h0 = ivec2(floor(hpos));
  vec2 fr = hpos - vec2(h0);
  ivec2 lim = ivec2(uHalfSize) - 1;
  vec2 sum = vec2(0.0); float wsum = 0.0;
  float bestMerit = 1e9; vec2 best = vec2(1.0);
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1);
    ivec2 q = clamp(h0 + o, ivec2(0), lim);
    vec4 v = texelFetch(uSrc, q, 0);
    vec2 bw2 = mix(1.0 - fr, fr, vec2(o));
    float dz = abs(v.w - (zr + dot(slope, vec2(q * 2 - fp)))) * invTol;
    float d2 = dz * dz;
    float w = (bw2.x * bw2.y + 0.01) / (1.0 + d2 * d2);
    sum += v.xy * w; wsum += w;
    if (dz < bestMerit) { bestMerit = dz; best = v.xy; }
  }
  vec2 r = (wsum > 1e-3 && bestMerit < 6.0) ? sum / wsum : best;
  r.x = mix(1.0, r.x, uUp.y);
  oUp = vec4(r, 1.0, 1.0);
}
`;
