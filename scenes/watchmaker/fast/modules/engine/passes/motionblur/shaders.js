export const COMMON = `
bool isBad(float x) { return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u; }
vec3 safeHdr(vec3 c) {
  c = vec3(isBad(c.r) ? 0.0 : c.r, isBad(c.g) ? 0.0 : c.g, isBad(c.b) ? 0.0 : c.b);
  return clamp(c, vec3(0.0), vec3(60000.0));
}
`;
export const VEL = `
uniform sampler2D uVelocity;
uniform sampler2D uDepth;
uniform sampler2D uRotId;
uniform vec2 uSize;
uniform vec2 uNearFar;
uniform float uScale;        //
uniform float uMaxLen;       //
uniform mat4 uInvViewProjNJ;
uniform mat4 uPrevViewProj;

float rotIdAt(ivec2 p) {
#ifdef ROTATION
  return floor(texelFetch(uRotId, p, 0).r * 255.0 + 0.5);
#else
  return 0.0;
#endif
}

vec2 halfVel(ivec2 p, float depth) {
  vec2 v = texelFetch(uVelocity, p, 0).xy;
  if (depth >= 1.0 && dot(v, v) == 0.0) {
    //
    vec2 uv = (vec2(p) + 0.5) / uSize;
    vec4 w = uInvViewProjNJ * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
    vec4 pc = uPrevViewProj * vec4(w.xyz / w.w, 1.0);
    v = uv - (pc.xy / pc.w * 0.5 + 0.5);
  }
  if (isBad(v.x) || isBad(v.y)) v = vec2(0.0);
  vec2 h = v * uSize * uScale;
  float l = length(h);
  if (l > uMaxLen) h *= uMaxLen / l;
  return h;
}
`;
export const TILE4_FS = `
#include <common>
${COMMON}
${VEL}
layout(location = 0) out vec4 o;
void main() {
  ivec2 base = ivec2(gl_FragCoord.xy) * 4;
  ivec2 mx = ivec2(uSize) - 1;
  vec2 best = vec2(0.0);
  float bestL = 0.0, minL = 1e9, rot = 0.0;
  for (int y = 0; y < 4; y++) {
    for (int x = 0; x < 4; x++) {
      ivec2 p = min(base + ivec2(x, y), mx);
      float d = texelFetch(uDepth, p, 0).r;
      float id = rotIdAt(p);
      if (id > 0.0) { rot = 1.0; continue; }
      vec2 h = halfVel(p, d);
      float l = dot(h, h);
      if (l > bestL) { bestL = l; best = h; }
      minL = min(minL, l);
    }
  }
  o = vec4(best, sqrt(min(minL, 1e8)), rot);
}
`;
export const TILE_FS = `
#include <common>
uniform sampler2D uBlocks;
uniform int uN;
layout(location = 0) out vec4 o;
void main() {
  ivec2 base = ivec2(gl_FragCoord.xy) * uN;
  ivec2 mx = textureSize(uBlocks, 0) - 1;
  vec2 best = vec2(0.0);
  float bestL = 0.0, minL = 1e9, rot = 0.0;
  for (int y = 0; y < 16; y++) {
    if (y >= uN) break;
    for (int x = 0; x < 16; x++) {
      if (x >= uN) break;
      vec4 b = texelFetch(uBlocks, min(base + ivec2(x, y), mx), 0);
      float l = dot(b.xy, b.xy);
      if (l > bestL) { bestL = l; best = b.xy; }
      minL = min(minL, b.z);
      rot = max(rot, b.w);
    }
  }
  o = vec4(best, min(minL, 1e4), rot);
}
`;
export const NEIGHBOR_FS = `
#include <common>
uniform sampler2D uTiles;
uniform int uReach;
uniform float uTile;
layout(location = 0) out vec4 o;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  ivec2 mx = textureSize(uTiles, 0) - 1;
  vec2 best = vec2(0.0);
  float bestL = 0.0, minL = 1e9, rot = 0.0;
  for (int y = -3; y <= 3; y++) {
    if (abs(y) > uReach) continue;
    for (int x = -3; x <= 3; x++) {
      if (abs(x) > uReach) continue;
      vec4 v = texelFetch(uTiles, clamp(t + ivec2(x, y), ivec2(0), mx), 0);
      float l = length(v.xy);
      //
      float gap = (max(abs(float(x)), abs(float(y))) - 1.0) * uTile;
      if (l > bestL && l >= gap) { bestL = l; best = v.xy; }
      minL = min(minL, v.z);
      rot = max(rot, v.w);
    }
  }
  o = vec4(best, minL, rot);
}
`;
export const GATHER_FS = `
#include <common>
${COMMON}
${VEL}
in vec2 vUv;
uniform sampler2D uColor;
uniform sampler2D uNeighbor;
uniform sampler2D uNoise;
uniform float uTile;
uniform vec4 uParams;      //
uniform int uDebug;
uniform mat4 uViewProjNJ;
uniform vec3 uCamPos;
#ifdef ROTATION
uniform vec4 uRot[64];     //
uniform vec4 uRotSweep[32];//
uniform vec4 uRotRect[16]; //
uniform int uRotCount;
uniform int uArcSamples;
uniform float uArcJitter;
uniform float uArcDensity;
#endif
out vec4 o;

float ign2(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float noiseAt(vec2 p) {
#ifdef BLUE_NOISE
  return texelFetch(uNoise, ivec2(p) & 63, 0).r;
#else
  return ign2(p);
#endif
}
float linZ(float d) { return linearDepth(d, uNearFar.x, uNearFar.y); }

//
vec2 depthCmp(float zc, float zs) {
  float soft = uParams.y * min(zc, zs) + 1e-3;
  return saturate(vec2(0.5 + (zc - zs) / soft, 0.5 + (zs - zc) / soft));
}
//
float spread(float d, float len) { return saturate(len - d + 1.0); }

#ifdef ROTATION
vec3 rotAxis(vec3 v, vec3 k, float a) {
  float c = cos(a), s = sin(a);
  return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
}
vec3 worldAt(vec2 uv, float d) {
  vec4 p = uInvViewProjNJ * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
vec2 project(vec3 w) {
  vec4 c = uViewProjNJ * vec4(w, 1.0);
  return c.xy / c.w * 0.5 + 0.5;
}
//
float sweepAt(int r, float u) {
  vec4 a = uRotSweep[r * 2];
  vec4 b = uRotSweep[r * 2 + 1];
  float s[5] = float[5](a.x, a.y, a.z, a.w, b.x);
  float f = clamp(u, 0.0, 1.0) * 4.0;
  int i = min(int(f), 3);
  return mix(s[i], s[i + 1], f - float(i));
}
#endif

void main() {
  ivec2 pix = ivec2(gl_FragCoord.xy);
  ivec2 maxPix = ivec2(uSize) - 1;
  vec2 uv = (vec2(pix) + 0.5) / uSize;
  vec3 c0 = safeHdr(texelFetch(uColor, pix, 0).rgb);
  float d0 = texelFetch(uDepth, pix, 0).r;
  float z0 = linZ(d0);
  vec4 nb = texelFetch(uNeighbor, pix / int(uTile), 0);
  float nLen = length(nb.xy);

#ifdef ROTATION
  float id0 = rotIdAt(pix);
  int rotor = -1;
  if (id0 > 0.0) rotor = int(id0) - 1;
  else {
    for (int r = 0; r < 16; r++) {
      if (r >= uRotCount) break;
      vec4 rc = uRotRect[r];
      if (all(greaterThanEqual(uv, rc.xy)) && all(lessThanEqual(uv, rc.zw))) {
        //
        rotor = r; break;
      }
    }
  }
  if (rotor >= 0 && rotor < uRotCount) {
    vec4 rc = uRot[rotor * 4];
    vec4 ra = uRot[rotor * 4 + 1];
    vec4 rs = uRot[rotor * 4 + 2];
    vec4 rv = uRot[rotor * 4 + 3];
    vec3 C = rc.xyz, K = ra.xyz;
    float R = ra.w, HH = rs.z, expo = rs.w;
    float sweepSpan = rs.y - rs.x;
    vec3 X;           //
    bool onRotor = id0 > 0.0;
    bool valid = true;
    if (onRotor) {
      X = worldAt(uv, d0);
    } else {
      //
      //
      vec3 rd = normalize(worldAt(uv, 1.0) - uCamPos);
      float dn = dot(rd, K);
      vec3 Pb = worldAt(uv, d0);
      float tB = dot(Pb - uCamPos, rd);
      if (abs(dn) < 1e-4) { valid = false; X = C; }
      else {
        float tc = dot(C - uCamPos, K) / dn;              //
        float slab = HH / abs(dn);                        //
        if (tB < tc - slab - 0.05) valid = false;         //
        float t = clamp(tB, tc - slab, tc + slab);
        t = mix(tc, t, 0.5);
        X = uCamPos + rd * t;
        vec3 q = X - C; q -= K * dot(q, K);
        if (length(q) > R) valid = false;
      }
    }
    if (valid && sweepSpan * R > 1e-4) {
      float n = float(uArcSamples);
      //
      vec2 pa = project(X), pb = project(C + rotAxis(X - C, K, sweepSpan));
      float arcPx = length((pb - pa) * uSize);
      if (arcPx < uParams.z && onRotor) { o = uDebug == 1 ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(c0, 1.0); return; }
      int ns = int(clamp(ceil(arcPx * uArcDensity), 6.0, n));
      float jit = (noiseAt(vec2(pix)) - 0.5) * uArcJitter;
      vec3 sumR = vec3(0.0);
      float cov = 0.0;
      vec3 sumB = vec3(0.0);
      float nB = 0.0;
      float zX = linZ(d0);
      for (int i = 0; i < 64; i++) {
        if (i >= ns) break;
        float u = (float(i) + 0.5 + jit) / float(ns);
        float th = sweepAt(rotor, u);
        //
        vec3 Y = C + rotAxis(X - C, K, -th) - rv.xyz * expo * (u - 0.5);
        //
        Y += K * ((fract(float(i) * 0.618034 + jit) - 0.5) * min(0.12, 0.004 * arcPx) * uArcJitter);
        vec2 suv = project(Y);
        if (any(lessThan(suv, vec2(0.0))) || any(greaterThan(suv, vec2(1.0)))) continue;
        ivec2 sp = clamp(ivec2(suv * uSize), ivec2(0), maxPix);
        float sid = rotIdAt(sp);
        vec3 sc = safeHdr(texture(uColor, suv).rgb);
        if (abs(sid - float(rotor + 1)) < 0.5) {
          sumR += sc; cov += 1.0;
        } else {
          float zs = linZ(texelFetch(uDepth, sp, 0).r);
          //
          if (!onRotor || zs > zX - 0.5) { sumB += sc; nB += 1.0; }
        }
      }
      float fn = float(ns);
      if (onRotor) {
        vec3 bg;
        if (nB > 0.0) bg = sumB / nB;
        else bg = c0;
        float cover = cov / fn;
        //
        vec3 res = sumR / fn + bg * (1.0 - cover);
        if (nB == 0.0 && cov < fn) res = (sumR + c0 * (fn - cov)) / fn;
        o = vec4(res, 1.0);
        if (uDebug == 1) o = vec4(cover, 0.3, 1.0 - cover, 1.0);
        return;
      } else if (cov > 0.0) {
        //
        vec3 res = sumR / fn + c0 * (1.0 - cov / fn);
        o = vec4(res, 1.0);
        if (uDebug == 1) o = vec4(cov / fn, 0.6, 0.0, 1.0);
        return;
      }
    } else if (onRotor) {
      o = uDebug == 1 ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(c0, 1.0);
      return;
    }
  }
#endif

  if (nLen < uParams.z) {
    o = uDebug == 1 ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(c0, 1.0);
    return;
  }
  vec2 v0 = halfVel(pix, d0);
#ifdef ROTATION
  if (id0 > 0.0) v0 = vec2(0.0);
#endif
  float l0 = length(v0);
  vec2 dir = nb.xy / nLen;
  int ns = int(clamp(ceil(nLen * 2.0 * uParams.w), 4.0, uParams.x));
  ns = ns + (ns & 1);   //
  float jit = noiseAt(vec2(pix)) - 0.5;

  //
  if (nb.z > nLen * 0.9 && l0 > nLen * 0.9) {
    vec3 s = vec3(0.0);
    for (int i = 0; i < 32; i++) {
      if (i >= ns) break;
      float t = ((float(i) + 0.5 + jit) / float(ns)) * 2.0 - 1.0;
      s += safeHdr(texture(uColor, uv + v0 * t / uSize).rgb);
    }
    o = vec4(s / float(ns), 1.0);
    if (uDebug == 1) o = vec4(0.0, 1.0, 0.0, 1.0);
    return;
  }

  float wsum = 0.0;
  vec3 csum = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    if (i * 2 >= ns) break;
    float t = (float(i) + 0.5 + jit * 0.5) / float(ns / 2);   //
    //
    bool own = (i & 1) == 1 && l0 > uParams.z && abs(dot(v0 / max(l0, 1e-3), dir)) < 0.9;
    vec2 axis = own ? v0 / l0 : dir;
    vec2 off = (own ? v0 : nb.xy) * t;
    float dist = (own ? l0 : nLen) * t;
    vec2 uvA = uv + off / uSize, uvB = uv - off / uSize;
    ivec2 pa = clamp(ivec2(uvA * uSize), ivec2(0), maxPix);
    ivec2 pb = clamp(ivec2(uvB * uSize), ivec2(0), maxPix);
    float da = texelFetch(uDepth, pa, 0).r, db = texelFetch(uDepth, pb, 0).r;
    float za = linZ(da), zb = linZ(db);
    vec2 va = halfVel(pa, da), vb = halfVel(pb, db);
#ifdef ROTATION
    if (rotIdAt(pa) > 0.0) va = vec2(0.0);
    if (rotIdAt(pb) > 0.0) vb = vec2(0.0);
#endif
    float la = length(va), lb = length(vb);
    //
    float aa = la > 1e-3 ? abs(dot(va / la, axis)) : 1.0;
    float ab = lb > 1e-3 ? abs(dot(vb / lb, axis)) : 1.0;
    la *= mix(0.35, 1.0, aa);
    lb *= mix(0.35, 1.0, ab);
    vec2 ca = depthCmp(z0, za), cb = depthCmp(z0, zb);
    //
    float wa = ca.x * spread(dist, la) + ca.y * spread(dist, l0);
    float wb = cb.x * spread(dist, lb) + cb.y * spread(dist, l0);
    //
    wa = max(wa, spread(dist, min(la, l0)) * (1.0 - abs(ca.x - ca.y)));
    wb = max(wb, spread(dist, min(lb, l0)) * (1.0 - abs(cb.x - cb.y)));
    //
    bool fgA = za < zb;
    if (fgA && la < lb) wa = max(wa, wb * cb.y);
    if (!fgA && lb < la) wb = max(wb, wa * ca.y);
    vec3 sa = safeHdr(texture(uColor, uvA).rgb);
    vec3 sb = safeHdr(texture(uColor, uvB).rgb);
    csum += sa * wa + sb * wb;
    wsum += wa + wb;
  }
  float norm = 1.0 / float(ns);
  wsum *= norm; csum *= norm;
  vec3 res = csum + max(0.0, 1.0 - wsum) * c0;
  if (wsum > 1.0) res = csum / wsum;
  o = vec4(res, 1.0);
  if (uDebug == 1) o = vec4(saturate(nLen / 16.0), saturate(l0 / 16.0), 0.5, 1.0);
}
`;
