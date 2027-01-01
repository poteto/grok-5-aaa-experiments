export default `
#ifndef WM_COMMON
#define WM_COMMON
#define WM_PI 3.14159265359
#define WM_TAU 6.28318530718
#define WM_INV_PI 0.31830988618

float wmSat(float x) { return clamp(x, 0.0, 1.0); }
vec2 wmSat(vec2 x) { return clamp(x, 0.0, 1.0); }
vec3 wmSat(vec3 x) { return clamp(x, 0.0, 1.0); }
float wmSq(float x) { return x * x; }
float wmMax3(vec3 v) { return max(v.x, max(v.y, v.z)); }
float wmLuma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 wmSafeNorm(vec3 v) { float l = dot(v, v); return l > 1e-20 ? v * inversesqrt(l) : vec3(0.0, 1.0, 0.0); }
mat2 wmRot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

vec3 wmSrgbToLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 wmLinearToSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

//
uint wmHashU(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
uint wmHashU2(uvec2 v) { return wmHashU(v.x ^ wmHashU(v.y + 0x9e3779b9u)); }
uint wmHashU3(uvec3 v) { return wmHashU(v.x ^ wmHashU(v.y ^ wmHashU(v.z + 0x9e3779b9u) + 0x85ebca6bu)); }
float wmU2F(uint x) { return float(x >> 8) * (1.0 / 16777216.0); }
float wmHash1(float x) { return wmU2F(wmHashU(uint(int(floor(x)) ) + 0x632be5abu)); }
float wmHash12(vec2 p) { return wmU2F(wmHashU2(uvec2(ivec2(floor(p))))); }
float wmHash13(vec3 p) { return wmU2F(wmHashU3(uvec3(ivec3(floor(p))))); }
vec2 wmHash22(vec2 p) { uint h = wmHashU2(uvec2(ivec2(floor(p)))); return vec2(wmU2F(h), wmU2F(wmHashU(h))); }
vec3 wmHash32(vec2 p) { uint h = wmHashU2(uvec2(ivec2(floor(p)))); uint h2 = wmHashU(h); return vec3(wmU2F(h), wmU2F(h2), wmU2F(wmHashU(h2))); }
vec3 wmHash33(vec3 p) { uint h = wmHashU3(uvec3(ivec3(floor(p)))); uint h2 = wmHashU(h); return vec3(wmU2F(h), wmU2F(h2), wmU2F(wmHashU(h2))); }

//
float wmNoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wmHash12(i), wmHash12(i + vec2(1, 0)), u.x), mix(wmHash12(i + vec2(0, 1)), wmHash12(i + vec2(1, 1)), u.x), u.y);
}
float wmNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wmHash13(i), wmHash13(i + vec3(1, 0, 0)), u.x), mix(wmHash13(i + vec3(0, 1, 0)), wmHash13(i + vec3(1, 1, 0)), u.x), u.y),
             mix(mix(wmHash13(i + vec3(0, 0, 1)), wmHash13(i + vec3(1, 0, 1)), u.x), mix(wmHash13(i + vec3(0, 1, 1)), wmHash13(i + vec3(1, 1, 1)), u.x), u.y), u.z);
}
vec2 wmGrad2(vec2 i) { float a = wmHash12(i) * WM_TAU; return vec2(cos(a), sin(a)); }
//
float wmGNoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(wmGrad2(i), f), b = dot(wmGrad2(i + vec2(1, 0)), f - vec2(1, 0));
  float c = dot(wmGrad2(i + vec2(0, 1)), f - vec2(0, 1)), d = dot(wmGrad2(i + vec2(1, 1)), f - vec2(1, 1));
  return 1.41 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
vec3 wmGrad3(vec3 i) { return normalize(wmHash33(i) * 2.0 - 1.0 + 1e-4); }
float wmGNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = dot(wmGrad3(i), f), n100 = dot(wmGrad3(i + vec3(1, 0, 0)), f - vec3(1, 0, 0));
  float n010 = dot(wmGrad3(i + vec3(0, 1, 0)), f - vec3(0, 1, 0)), n110 = dot(wmGrad3(i + vec3(1, 1, 0)), f - vec3(1, 1, 0));
  float n001 = dot(wmGrad3(i + vec3(0, 0, 1)), f - vec3(0, 0, 1)), n101 = dot(wmGrad3(i + vec3(1, 0, 1)), f - vec3(1, 0, 1));
  float n011 = dot(wmGrad3(i + vec3(0, 1, 1)), f - vec3(0, 1, 1)), n111 = dot(wmGrad3(i + vec3(1, 1, 1)), f - vec3(1, 1, 1));
  return 1.6 * mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y), mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z);
}
float wmFbm2(vec2 p, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 8; i++) { if (i >= oct) break; s += a * wmGNoise2(p); n += a; p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.1; a *= 0.5; }
  return s / n;
}
float wmFbm3(vec3 p, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 8; i++) { if (i >= oct) break; s += a * wmGNoise3(p); n += a; p = p * 2.03 + vec3(17.1, 3.7, 9.2); a *= 0.5; }
  return s / n;
}

//
vec2 wmWrap(vec2 i, vec2 per) { return mod(i, per); }
float wmPNoise2(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wmHash12(wmWrap(i, per)), wmHash12(wmWrap(i + vec2(1, 0), per)), u.x),
             mix(wmHash12(wmWrap(i + vec2(0, 1), per)), wmHash12(wmWrap(i + vec2(1, 1), per)), u.x), u.y);
}
float wmPGNoise2(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(wmGrad2(wmWrap(i, per)), f), b = dot(wmGrad2(wmWrap(i + vec2(1, 0), per)), f - vec2(1, 0));
  float c = dot(wmGrad2(wmWrap(i + vec2(0, 1), per)), f - vec2(0, 1)), d = dot(wmGrad2(wmWrap(i + vec2(1, 1), per)), f - vec2(1, 1));
  return 1.41 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
//
float wmPFbm2(vec2 uv, vec2 per, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 8; i++) { if (i >= oct) break; s += a * wmPGNoise2(uv * per + float(i) * 7.0, per); n += a; per *= 2.0; a *= 0.5; }
  return s / n;
}
//
vec3 wmPWorley(vec2 p, vec2 per, float jitter) {
  vec2 i = floor(p), f = fract(p);
  float f1 = 8.0, f2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y);
    vec2 c = wmWrap(i + g, per);
    vec2 o = wmHash22(c) * jitter + (1.0 - jitter) * 0.5;
    float d = length(g + o - f);
    if (d < f1) { f2 = f1; f1 = d; id = wmHash12(c + 31.0); } else if (d < f2) f2 = d;
  }
  return vec3(f1, f2, id);
}
vec3 wmWorley2(vec2 p, float jitter) {
  vec2 i = floor(p), f = fract(p);
  float f1 = 8.0, f2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y);
    vec2 c = i + g;
    vec2 o = wmHash22(c) * jitter + (1.0 - jitter) * 0.5;
    float d = length(g + o - f);
    if (d < f1) { f2 = f1; f1 = d; id = wmHash12(c + 31.0); } else if (d < f2) f2 = d;
  }
  return vec3(f1, f2, id);
}

//
//
float wmResolve(float period, float footprint) { return 1.0 - smoothstep(0.25, 0.75, footprint / max(period, 1e-6)); }
//
float wmPulseInt(float x, float d) { return floor(x) * d + min(fract(x), d); }
float wmFilteredPulse(float x, float d, float w) {
  w = max(w, 1e-4);
  return (wmPulseInt(x + 0.5 * w, d) - wmPulseInt(x - 0.5 * w, d)) / w;
}
//
float wmAAStep(float edge, float x, float w) { return smoothstep(edge - 0.5 * w, edge + 0.5 * w, x); }
//
float wmFilteredSin(float phase, float dphase) { return sin(phase) * wmSat(1.0 - dphase * dphase * 0.08) * (1.0 - smoothstep(1.5, 3.1, dphase)); }

//
float wmFootprint(vec2 p) { vec2 dx = dFdx(p), dy = dFdy(p); return sqrt(max(dot(dx, dx), dot(dy, dy))); }
#endif
`;
