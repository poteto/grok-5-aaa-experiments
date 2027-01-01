const COC = `#include <common>
uniform vec4 uLens;  //
uniform vec4 uField; //
uniform vec4 uCeil;  //
uniform vec2 uSpan;  //
uniform vec4 uFrame; //
float cocOf(float d) {
  float z = linearDepth(d, uLens.z, uLens.w);
  //
  float x = min((z / uLens.y - 1.0) * uField.x, 30.0 * uField.x);
  x = x < uSpan.x ? x - uSpan.x : max(x - uSpan.y, 0.0);
  float v = x / (1.0 + x * uField.y);
  if (v < 0.0) v *= uField.z;
  float a = max(abs(v) * uLens.x - uCeil.z, 0.0) * uCeil.w;
  a = a * a / (a + uFrame.w + 1e-4);
  //
  if (x > uField.w) { float g = saturate(log2(x / uField.w) * 0.4); a += uFrame.z * g * g * (2.0 - g); }
  float top = x > 0.0 ? uCeil.x : uCeil.y, kn = 0.6 * top, sp = top - kn;
  if (a > kn) a = kn + sp * (1.0 - exp((kn - a) / sp));
  return sign(x) * a;
}`;
export const SETUP = `${COC}
uniform sampler2D uColor;
uniform sampler2D uDepth;
uniform vec4 uHiK; //
layout(location = 0) out vec4 oFar;  //
layout(location = 1) out vec4 oHi;
layout(location = 2) out vec4 oNear; //
layout(location = 3) out vec4 oM;    //
void main() {
  ivec2 b = ivec2(gl_FragCoord.xy) * 2, lim = textureSize(uColor, 0) - 1;
  vec4 fa = vec4(0.0), ne = vec4(0.0); vec3 hi = vec3(0.0); float mf = 0.0, mn = 0.0, hw = 0.0, hr = 0.0, cf = 0.0, cn = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 p = min(b + ivec2(i & 1, i >> 1), lim);
    vec3 c = texelFetch(uColor, p, 0).rgb;
    if (!(c.r + c.g + c.b < 1e6)) c = vec3(0.0);
    c = clamp(c, 0.0, 2000.0);
    float r = cocOf(texelFetch(uDepth, p, 0).r);
    float l = max(luminance(c), max3(c) * 0.6), t = uHiK.x;
    float ex = max(l - t, 0.0); ex = ex * ex / (ex + t * 0.5);
    float take = ex / max(l, 1e-5), k = take * smoothstep(uHiK.y, uHiK.y * 1.6, abs(r));
    float w = k * (luminance(c) + 1e-3);
    hi += c * k * (1.0 + (r > 0.0 ? uHiK.z : 0.0) * min(ex / t, 1.5)); hr += r * w; hw += w;
    c *= 1.0 - k;
    float wn = smoothstep(0.3, 1.0, -r), wf = smoothstep(0.1, 0.6, r);
    fa += vec4(c, r) * wf; mf += wf;
    ne += vec4(c, -r) * wn; mn += wn;
    cf = max(cf, r); cn = max(cn, -r);
  }
  oFar = fa * 0.25; oNear = ne * 0.25;
  oHi = vec4(hi * 0.25, hw > 0.0 ? hr / hw : 0.0);
  oM = vec4(mf * 0.25, mn * 0.25, cf, cn);
}`;
export const GATHER = `#include <common>
uniform sampler2D uSrc, uNearS, uM, uTile, uColor;
uniform vec4 uInv; //
uniform vec4 uG;   //
uniform vec3 uTaps[TAPS];
layout(location = 0) out vec4 oFar;
layout(location = 1) out vec4 oNear;
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy * uInv.xy;
  vec4 m0 = texelFetch(uM, ip, 0);
  vec2 tile = texelFetch(uTile, ip / TILE, 0).rg;

  //
  vec4 n = vec4(0.0);
  float rn = tile.x, own = 0.0;
  if (rn > 0.4) {
    float lv = clamp(log2(max(rn, 1.0)), 1.0, 3.0);
    float cover = textureLod(uM, uv, lv).y;
    own = textureLod(uNearS, uv, lv).a / max(cover, 1e-3);
    //
    rn = mix(rn, clamp(max(own, m0.a) * 1.3, 0.7, rn), smoothstep(0.85, 1.0, textureLod(uM, uv, 3.0).y) * step(0.99, m0.y));
    float sp = rn * uInv.z, edge = max(0.7, sp), per = rn * rn / float(TAPS);
    float lod = clamp(log2(max(sp, 1.0)) + uInv.w + 0.3, 0.0, 3.0);
    vec4 acc = vec4(0.0);
    for (int i = 0; i < TAPS; i++) {
      vec3 t = uTaps[i];
      vec2 q = uv + t.xy * rn * uInv.xy;
      float m = textureLod(uM, q, lod).y;
      if (m < 0.004) continue;
      vec4 s = textureLod(uNearS, q, lod);
      float re = clamp(s.a / m, edge, max(rn, edge));
      acc += vec4(s.rgb, m) * (saturate((re - t.z * rn) / edge + 0.5) * per / (re * re));
    }
    if (acc.a > 1e-3) n = vec4(acc.rgb / acc.a, saturate(acc.a * uG.x));
  }

  vec4 f = vec4(0.0);
  float R = m0.z;
  if (m0.x >= 0.5 && R > 0.3) {
    float rr = max(R, 0.8), sp = rr * uInv.z, edge = max(0.7, sp * 0.8);
    float lod = clamp(log2(max(sp, 1.0)) + uInv.w, 0.0, 3.0);
    vec4 acc = vec4(texelFetch(uSrc, ip, 0).rgb, m0.x);
    for (int i = 0; i < TAPS; i++) {
      vec3 t = uTaps[i];
      vec2 q = uv + t.xy * rr * uInv.xy;
      vec4 s = textureLod(uSrc, q, lod);
      float m = textureLod(uM, q, lod).x;
      float r = s.a / max(m, 1e-3);
      float w = saturate((r - t.z * rr) / edge + 0.5) * mix(1.0, 0.4, saturate((r - R) / (R + 1.0) - 0.5));
      acc += vec4(s.rgb, m) * w;
    }
    f = vec4(acc.rgb / max(acc.a, 1e-3), 1.0);
  } else if (m0.x < 0.5 && n.a > 0.01 && own > 0.0 && textureLod(uM, uv, 1.0).y > 0.02) {
    if (n.a < 0.99) {
      //
      float rr = clamp(own, 2.0, 14.0) * uG.y * 1.3, lod = clamp(log2(rr * 0.5) + 0.5, 0.0, 3.0);
      vec4 acc = vec4(0.0);
      for (int i = 1; i < TAPS; i += 2) {
        vec3 t = uTaps[i];
        vec2 q = uv + t.xy * rr * uInv.xy;
        vec4 mm = textureLod(uM, q, lod);
        float back = saturate(1.0 - mm.y - textureLod(uM, q, 0.0).y);
        if (back > 0.02) {
          vec3 c = clamp(textureLod(uColor, q * uG.zw, 0.0).rgb, 0.0, 64.0);
          c = mix(c, textureLod(uSrc, q, lod).rgb / max(mm.x, 1e-3), saturate(mm.x / max(1.0 - mm.y, 0.05)));
          acc += vec4(c, 1.0) * back * (1.2 - t.z);
        }
      }
      f = vec4(acc.rgb / max(acc.a, 1e-3), saturate(acc.a / 2.5));
    }
  } else if (tile.y > 0.3) {
    // in focus here; only needed where a neighbour's upsample reaches
    vec4 s = textureLod(uSrc, uv, 1.0); float m = textureLod(uM, uv, 1.0).x;
    if (m > 0.02) f = vec4(s.rgb / m, 1.0);
  }
  oFar = vec4(f.rgb * f.a, f.a);
  oNear = vec4(n.rgb * n.a, n.a);
}`;
export const COMP = `${COC}
uniform sampler2D uColor, uDepth, uFar, uNear;
uniform vec4 uC; //
out vec4 o;
#define TENT(T, s) ((textureLod(T, uv + (s) * vec2(1.0, 0.33), 0.0) + textureLod(T, uv + (s) * vec2(-0.33, 1.0), 0.0) + textureLod(T, uv + (s) * vec2(-1.0, -0.33), 0.0) + textureLod(T, uv + (s) * vec2(0.33, -1.0), 0.0)) * 0.25)
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy * uC.xy;
  vec3 sharp = texelFetch(uColor, ip, 0).rgb;
  float c = cocOf(texelFetch(uDepth, ip, 0).r), a = abs(c);
  vec2 s = uC.xy * 2.0 * uC.z;
  vec4 n = texture(uNear, uv);
  if (n.a > 0.0) n = TENT(uNear, s * 1.5);
  vec3 col = sharp;
  //
  if (a > 0.1 && a < 1.4) {
    vec2 t = uFrame.xy * max(a * 1.6, 0.6), uv = gl_FragCoord.xy * uFrame.xy;
    col = mix(sharp, TENT(uColor, t).rgb, saturate(a * 2.0 - 0.2));
  }
  if (c > 0.5) {
    vec4 f = texture(uFar, uv);
    if (c > 1.5) f = mix(f, TENT(uFar, s), saturate(c - 1.5));
    col = mix(col, f.rgb / max(f.a, 1e-3), smoothstep(0.6, 1.3, c) * saturate(f.a * 2.0));
  } else if (c < -0.3 && n.a > 1e-3) {
    vec3 nc = n.rgb / n.a;
    if (n.a < 0.995) {
      vec4 f = TENT(uFar, s * 1.5);
      col = mix(col, mix(nc, f.rgb / max(f.a, 1e-3), smoothstep(0.05, 0.6, f.a)), smoothstep(0.3, 1.0, -c));
    }
  }
  o = vec4(n.rgb + col * (1.0 - n.a), 1.0);
}`;
