const COMMON = `#include <common>
uniform vec4 uLens; //
uniform vec2 uNF;
float cocOf(float d) {
  float z = linearDepth(d, uNF.x, uNF.y);
  float c = uLens.x * (1.0 - uLens.y / z);
  float a = max(abs(c) - uLens.w, 0.0);
  //
  a = a * a / (a + uLens.w + 1e-4);
  return sign(c) * min(a, uLens.z);
}`;
const SPLIT = `uniform vec4 uSplit; //
float splitK(vec3 c, float r) {
  float l = max(luminance(c), max3(c) * 0.6);
  float t = uSplit.x;
  float ex = max(l - t, 0.0);
  ex = ex * ex / (ex + t * 0.5);
  return ex / max(l, 1e-5) * smoothstep(uSplit.y, uSplit.y * 1.6, r);
}`;
export const SETUP = `${COMMON}
${SPLIT}
uniform sampler2D uColor;
uniform sampler2D uDepth;
uniform vec2 uInvFull;
uniform float uStep;
layout(location = 0) out vec4 oFar;  //
layout(location = 1) out vec4 oHi;
layout(location = 2) out vec4 oNear; //
layout(location = 3) out vec4 oM;    //
void main() {
  vec2 base = floor(gl_FragCoord.xy) * uStep;
  vec4 fa = vec4(0.0), ne = vec4(0.0), hi = vec4(0.0); float mf = 0.0, mn = 0.0, hw = 0.0, cf = 0.0, cn = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 uv = (base + (vec2(i & 1, i >> 1) + 0.5) * uStep * 0.5) * uInvFull;
    vec3 c = textureLod(uColor, uv, 0.0).rgb;
    if (!(c.r + c.g + c.b < 1e6)) c = vec3(0.0);
    c = clamp(c, 0.0, 2000.0);
    float r = cocOf(textureLod(uDepth, uv, 0.0).r);
    float k = splitK(c, abs(r));
    float l = k * (luminance(c) + 1e-3);
    hi += vec4(c * k, r * l); hw += l;
    c *= 1.0 - k;
    float wn = smoothstep(0.3, 1.0, -r);
    float wf = smoothstep(0.1, 0.6, r);
    fa += vec4(c, r) * wf; mf += wf;
    ne += vec4(c, -r) * wn; mn += wn;
    cf = max(cf, r); cn = max(cn, -r);
  }
  oFar = fa * 0.25; oNear = ne * 0.25;
  oHi = vec4(hi.rgb * 0.25, hw > 0.0 ? hi.a / hw : 0.0);
  oM = vec4(mf * 0.25, mn * 0.25, cf, cn);
}`;
export const TILE = `uniform sampler2D uSrc;
out vec4 o;
void main() {
  ivec2 b = ivec2(gl_FragCoord.xy) * TILE;
  ivec2 lim = textureSize(uSrc, 0) - 1;
  float n = 0.0, f = 0.0;
  for (int y = 0; y < TILE; y += 2) for (int x = 0; x < TILE; x += 2) {
    vec4 a = texelFetch(uSrc, min(b + ivec2(x, y), lim), 0);
    vec4 c = texelFetch(uSrc, min(b + ivec2(x + 1, y + 1), lim), 0);
    n = max(n, max(a.a, c.a)); f = max(f, max(a.b, c.b));
  }
  o = vec4(n, f, 0.0, 1.0);
}`;
export const DILATE = `uniform sampler2D uSrc;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), lim = textureSize(uSrc, 0) - 1;
  vec2 m = vec2(0.0);
  for (int y = -DIL; y <= DIL; y++) for (int x = -DIL; x <= DIL; x++) {
    vec2 t = texelFetch(uSrc, clamp(p + ivec2(x, y), ivec2(0), lim), 0).rg;
    float gap = length(max(abs(vec2(x, y)) - 1.0, 0.0)) * float(TILE) - 1.0;
    if (t.x >= gap) m.x = max(m.x, t.x);
    if (t.y >= gap) m.y = max(m.y, t.y);
  }
  o = vec4(m, 0.0, 1.0);
}`;
export const GATHER = `#include <common>
uniform sampler2D uSrc;
uniform sampler2D uNearS;
uniform sampler2D uM;
uniform sampler2D uTile;
uniform vec2 uInv;
uniform vec4 uG; //
uniform vec3 uTaps[TAPS];
layout(location = 0) out vec4 oFar;
layout(location = 1) out vec4 oNear;
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy * uInv;
  vec4 m0 = texelFetch(uM, ip, 0);
  vec2 tile = texelFetch(uTile, ip / TILE, 0).rg;
  vec4 f = vec4(0.0);
  bool hole = m0.x < 0.5;
  float R = hole ? tile.y : m0.z;
  if (R > 0.3 && tile.y > 0.3) {
    float lod = clamp(log2(max(R * uG.x, 1.0)) + uG.y, 0.0, uG.z);
    float edge = max(0.6, R * uG.x * 0.5);
    vec4 c0 = textureLod(uSrc, uv, 0.0);
    vec4 acc = vec4(c0.rgb, m0.x);
    float rr = max(R, 0.8);
    for (int i = 0; i < TAPS; i++) {
      vec3 t = uTaps[i];
      vec2 q = uv + t.xy * rr * uInv;
      vec4 s = textureLod(uSrc, q, lod);
      float m = textureLod(uM, q, lod).x;
      float r = s.a / max(m, 1e-3);
      float w = saturate((r - t.z * rr) / edge + 0.5);
      if (!hole) w *= mix(1.0, 0.4, saturate((r - R) / (R + 1.0) - 0.5));
      acc += vec4(s.rgb, m) * w;
    }
    if (acc.a > 0.02) f = vec4(acc.rgb / acc.a, acc.a);
  }
  vec4 n = vec4(0.0);
  float rn = tile.x;
  if (rn > 0.4) {
    float lod = clamp(log2(max(rn * uG.x, 1.0)) + uG.y + 0.4, 0.0, uG.z);
    float per = rn * rn / float(TAPS);
    float edge = max(0.6, rn * uG.x * 0.6);
    vec4 acc = vec4(0.0);
    for (int i = 0; i < TAPS; i++) {
      vec3 t = uTaps[i];
      vec2 q = uv + t.xy * rn * uInv;
      vec4 s = textureLod(uNearS, q, lod);
      float m = textureLod(uM, q, lod).y;
      if (m < 0.01) continue;
      float r = s.a / m;
      float re = max(r, edge);
      float d = t.z * rn;
      float w = saturate((re - d) / edge + 0.5) * per / (re * re);
      acc += vec4(s.rgb, m) * w;
    }
    if (acc.a > 1e-3) {
      float a = saturate(acc.a * 1.2);
      a = max(a, m0.y * (f.a > 0.5 ? 0.55 + 0.45 * (1.0 - saturate(f.a / (float(TAPS) * 0.4))) : 1.0));
      n = vec4(acc.rgb / acc.a * a, a);
    }
  }
  oFar = vec4(f.rgb, f.a > 0.0 ? 1.0 : 0.0);
  oNear = n;
}`;
export const CELLS = `#include <common>
uniform sampler2D uHi;
layout(location = 0) out vec4 oE;
layout(location = 1) out vec4 oP;
void main() {
  ivec2 b = ivec2(gl_FragCoord.xy) * CELL;
  ivec2 lim = textureSize(uHi, 0) - 1;
  vec3 e = vec3(0.0); vec3 m = vec3(0.0); float ws = 0.0;
  for (int y = 0; y < CELL; y++) for (int x = 0; x < CELL; x++) {
    ivec2 p = b + ivec2(x, y);
    if (p.x > lim.x || p.y > lim.y) continue;
    vec4 t = texelFetch(uHi, p, 0);
    float w = luminance(t.rgb);
    e += t.rgb; m += vec3(vec2(x, y) + 0.5, t.a) * w; ws += w;
  }
  m /= max(ws, 1e-6);
  oE = vec4(e, m.z);
  oP = vec4(m.xy / float(CELL), 0.0, 0.0);
}`;
export const SPRITE_VS = `#include <common>
uniform sampler2D uE;
uniform sampler2D uP;
uniform vec2 uSize;
uniform vec4 uS; //
out vec2 vP;
flat out vec3 vC;
flat out vec4 vI;
void main() {
  ivec2 n = textureSize(uE, 0);
  ivec2 cell = ivec2(gl_InstanceID % n.x, gl_InstanceID / n.x);
  vec4 e = texelFetch(uE, cell, 0);
  float r = abs(e.a);
  vP = vec2(0.0); vC = vec3(0.0); vI = vec4(0.0);
  float val = max3(e.rgb) * uS.x / max(3.14159 * r * r, 1.0);
  float fade = smoothstep(uS.w, uS.w * 2.0, val);
  if (r < 1.0 || fade <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 c = (vec2(cell) + texelFetch(uP, cell, 0).xy) * float(CELL);
  vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float soft = (e.a > 0.0 ? 0.9 + 0.04 * r : 1.0 + 0.15 * r);
  vec2 ext = k * (1.0 + (soft + 0.5) / r) * 1.08;
  vP = ext;
  vC = min(e.rgb * fade * uS.x * uS.z / (3.14159 * r * r), vec3(200.0));
  vec2 q = (c / uSize - 0.5) * vec2(uSize.x / uSize.y, 1.0);
  vI = vec4(e.a, soft / r, q * uS.y);
  gl_Position = vec4((c + ext * r) / uSize * 2.0 - 1.0, 0.0, 1.0);
}`;
export const SPRITE_FS = `#include <common>
in vec2 vP;
flat in vec3 vC;
flat in vec4 vI;
uniform vec4 uShape; //
uniform vec4 uS;
uniform sampler2D uSrc;
layout(location = 0) out vec4 oFar;
layout(location = 1) out vec4 oNear;
void main() {
  float d = length(vP);
  if (uShape.x >= 3.0) {
    float sec = TAU / uShape.x;
    float a = mod(atan(vP.y, vP.x) - uShape.y + 2.0 * TAU, sec) - 0.5 * sec;
    float poly = cos(0.5 * sec) / cos(a);
    d /= mix(poly, 1.0, uShape.z);
  }
  float soft = vI.y;
  float m = 1.0 - smoothstep(1.0 - soft, 1.0 + soft * 0.5, d);
  //
  vec2 o = vI.zw;
  float barrel = 1.0 - smoothstep(1.12 - soft * 1.5, 1.12 + soft, length(vP + o) );
  m *= barrel;
  oFar = vec4(0.0); oNear = vec4(0.0);
  if (vI.x > 0.0) {
    m *= 1.0 - 0.5 * uShape.w + uShape.w * smoothstep(0.45, 1.0, d);
    float dc = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0).b;
    //
    m *= smoothstep(0.35 * vI.x, 0.75 * vI.x, dc);
    oFar = vec4(vC * m, 0.0);
  } else {
    oNear = vec4(vC * m * (1.1 - 0.2 * min(d * d, 1.0)), 0.0);
  }
}`;
export const COMP = `${COMMON}
uniform sampler2D uColor;
uniform sampler2D uDepth;
uniform sampler2D uFar;
uniform sampler2D uNear;
uniform vec4 uC; //
out vec4 o;
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy * uC.xy;
  vec3 sharp = texelFetch(uColor, ip, 0).rgb;
  float c = cocOf(texelFetch(uDepth, ip, 0).r);
  vec4 n = texture(uNear, uv);
  vec3 col = sharp;
  if (abs(c) > 0.15) {
    vec4 f = texture(uFar, uv);
    float k = c > 0.0 ? smoothstep(0.2, 1.3, c) : smoothstep(0.3, 1.0, -c);
    float valid = saturate(f.a * 2.0);
    if (c > 0.0 && c < 1.3) {
      //
      vec2 t = uC.xy * max(c * uC.z * 0.75, 0.5);
      vec3 s = 0.25 * (texture(uColor, uv + t * vec2(1.0, 0.4)).rgb + texture(uColor, uv + t * vec2(-0.4, 1.0)).rgb + texture(uColor, uv + t * vec2(-1.0, -0.4)).rgb + texture(uColor, uv + t * vec2(0.4, -1.0)).rgb);
      col = mix(mix(sharp, s, saturate(c * uC.z - 0.2)), f.rgb / max(f.a, 1e-3), smoothstep(0.6, 1.3, c) * valid);
    } else if (f.a > 0.01) col = mix(sharp, f.rgb / f.a, k * (c > 0.0 ? valid : 1.0));
  }
  o = vec4(n.rgb + col * (1.0 - n.a), 1.0);
}`;
