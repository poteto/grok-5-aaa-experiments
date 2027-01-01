export const GUARD = `
//
bool isBad(float x) { return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u; }
vec3 safeHdr(vec3 c, float maxV) {
  c = vec3(isBad(c.r) ? 0.0 : c.r, isBad(c.g) ? 0.0 : c.g, isBad(c.b) ? 0.0 : c.b);
  return clamp(c, vec3(0.0), vec3(maxV));
}
`;
export const DOWN_FS = `
#include <common>
${GUARD}
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uTexel;        //
uniform vec4 uParams;       //
uniform vec4 uThreshold;    //
out vec4 o;

vec3 tap(vec2 off) {
  vec3 c = texture(uSrc, vUv + off * uTexel).rgb;
#ifdef PREFILTER
  c = safeHdr(c, uParams.z);
  if (uThreshold.z > 0.5) {
    float br = max3(c) * uParams.y;
    float knee = max(uThreshold.y, 1e-4);
    float rq = clamp(br - uThreshold.x + knee, 0.0, 2.0 * knee);
    rq = rq * rq / (4.0 * knee);
    c *= max(rq, br - uThreshold.x) / max(br, 1e-5);
  }
#endif
  return c;
}

float karisW(vec3 c) { return 1.0 / (1.0 + uParams.x * uParams.y * luminance(c)); }

void main() {
  vec3 a = tap(vec2(-2.0, -2.0));
  vec3 b = tap(vec2( 0.0, -2.0));
  vec3 c = tap(vec2( 2.0, -2.0));
  vec3 d = tap(vec2(-2.0,  0.0));
  vec3 e = tap(vec2( 0.0,  0.0));
  vec3 f = tap(vec2( 2.0,  0.0));
  vec3 g = tap(vec2(-2.0,  2.0));
  vec3 h = tap(vec2( 0.0,  2.0));
  vec3 i = tap(vec2( 2.0,  2.0));
  vec3 j = tap(vec2(-1.0, -1.0));
  vec3 k = tap(vec2( 1.0, -1.0));
  vec3 l = tap(vec2(-1.0,  1.0));
  vec3 m = tap(vec2( 1.0,  1.0));
#ifdef KARIS
  //
  vec3 g0 = (j + k + l + m) * 0.25;
  vec3 g1 = (a + b + d + e) * 0.25;
  vec3 g2 = (b + c + e + f) * 0.25;
  vec3 g3 = (d + e + g + h) * 0.25;
  vec3 g4 = (e + f + h + i) * 0.25;
  float w0 = 0.5 * karisW(g0);
  float w1 = 0.125 * karisW(g1);
  float w2 = 0.125 * karisW(g2);
  float w3 = 0.125 * karisW(g3);
  float w4 = 0.125 * karisW(g4);
  vec3 r = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4);
#else
  vec3 r = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
#endif
  o = vec4(max(r, vec3(0.0)), 1.0);
}
`;
export const UP_FS = `
#include <common>
in vec2 vUv;
uniform sampler2D uLow;     //
uniform sampler2D uHigh;    //
uniform vec2 uTexel;        //
uniform float uScatter;     //
uniform vec3 uTint;         //
out vec4 o;
void main() {
  vec2 t = uTexel;
#ifdef TENT4
  //
  vec3 low = 0.25 * (texture(uLow, vUv + t * vec2(-0.5, -0.5)).rgb + texture(uLow, vUv + t * vec2(0.5, -0.5)).rgb
                   + texture(uLow, vUv + t * vec2(-0.5, 0.5)).rgb + texture(uLow, vUv + t * vec2(0.5, 0.5)).rgb);
#else
  vec3 low = texture(uLow, vUv).rgb * 4.0;
  low += (texture(uLow, vUv + vec2(t.x, 0.0)).rgb + texture(uLow, vUv - vec2(t.x, 0.0)).rgb
        + texture(uLow, vUv + vec2(0.0, t.y)).rgb + texture(uLow, vUv - vec2(0.0, t.y)).rgb) * 2.0;
  low += texture(uLow, vUv + t).rgb + texture(uLow, vUv - t).rgb
       + texture(uLow, vUv + vec2(t.x, -t.y)).rgb + texture(uLow, vUv + vec2(-t.x, t.y)).rgb;
  low *= 1.0 / 16.0;
#endif
  vec3 high = texture(uHigh, vUv).rgb;
  o = vec4(mix(high, low * uTint, uScatter), 1.0);
}
`;
export const UP_ALL_FS = `
#include <common>
in vec2 vUv;
uniform sampler2D uL0; uniform sampler2D uL1; uniform sampler2D uL2; uniform sampler2D uL3;
uniform sampler2D uL4; uniform sampler2D uL5; uniform sampler2D uL6; uniform sampler2D uL7;
uniform vec4 uW0; uniform vec4 uW1;      //
uniform vec2 uSize[8];                   //
uniform vec3 uTint;
uniform float uTintFrom;
out vec4 o;

vec3 bspline(sampler2D s, vec2 uv, vec2 size) {
  vec2 p = uv * size - 0.5;
  vec2 f = fract(p);
  vec2 i = p - f;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 h0 = (i - 0.5 + w1 / g0) / size;
  vec2 h1 = (i + 1.5 + w3 / g1) / size;
  return g0.y * (g0.x * texture(s, vec2(h0.x, h0.y)).rgb + g1.x * texture(s, vec2(h1.x, h0.y)).rgb)
       + g1.y * (g0.x * texture(s, vec2(h0.x, h1.y)).rgb + g1.x * texture(s, vec2(h1.x, h1.y)).rgb);
}
vec3 tintFor(float i) { return mix(vec3(1.0), uTint, step(uTintFrom, i)); }
void main() {
  vec3 c = texture(uL0, vUv).rgb * uW0.x;
  c += bspline(uL1, vUv, uSize[1]) * uW0.y * tintFor(1.0);
#if LEVELS > 2
  c += bspline(uL2, vUv, uSize[2]) * uW0.z * tintFor(2.0);
#endif
#if LEVELS > 3
  c += bspline(uL3, vUv, uSize[3]) * uW0.w * tintFor(3.0);
#endif
#if LEVELS > 4
  c += bspline(uL4, vUv, uSize[4]) * uW1.x * tintFor(4.0);
#endif
#if LEVELS > 5
  c += bspline(uL5, vUv, uSize[5]) * uW1.y * tintFor(5.0);
#endif
#if LEVELS > 6
  c += bspline(uL6, vUv, uSize[6]) * uW1.z * tintFor(6.0);
#endif
#if LEVELS > 7
  c += bspline(uL7, vUv, uSize[7]) * uW1.w * tintFor(7.0);
#endif
  o = vec4(c, 1.0);
}
`;
