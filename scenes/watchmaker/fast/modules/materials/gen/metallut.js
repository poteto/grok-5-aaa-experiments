export const metalDFG = {
  id: 'metalDFG',
  size: 64,
  repeat: false,
  outputs: ['rgba16f'],
  params: {},
  glsl: `
float wmRadicalInverse(uint b) {
  b = (b << 16u) | (b >> 16u); b = ((b & 0x55555555u) << 1u) | ((b & 0xAAAAAAAAu) >> 1u);
  b = ((b & 0x33333333u) << 2u) | ((b & 0xCCCCCCCCu) >> 2u); b = ((b & 0x0F0F0F0Fu) << 4u) | ((b & 0xF0F0F0F0u) >> 4u);
  b = ((b & 0x00FF00FFu) << 8u) | ((b & 0xFF00FF00u) >> 8u); return float(b) * 2.3283064365386963e-10;
}
vec3 wmVNDF(vec3 Ve, float a, vec2 u) {
  vec3 Vh = normalize(vec3(a * Ve.xy, Ve.z));
  float lensq = dot(Vh.xy, Vh.xy);
  vec3 T1 = lensq > 0.0 ? vec3(-Vh.y, Vh.x, 0.0) * inversesqrt(lensq) : vec3(1.0, 0.0, 0.0);
  vec3 T2 = cross(Vh, T1);
  float r = sqrt(u.x), phi = WM_TAU * u.y;
  float t1 = r * cos(phi), t2 = r * sin(phi);
  float s = 0.5 * (1.0 + Vh.z);
  t2 = (1.0 - s) * sqrt(1.0 - t1 * t1) + s * t2;
  vec3 Nh = t1 * T1 + t2 * T2 + sqrt(max(0.0, 1.0 - t1 * t1 - t2 * t2)) * Vh;
  return normalize(vec3(a * Nh.xy, max(0.0, Nh.z)));
}
float wmLambda(float mu, float a) { float a2 = a * a; return 0.5 * (-1.0 + sqrt(1.0 + a2 * (1.0 - mu * mu) / (mu * mu))); }
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  float mu = clamp(uv.x, 0.002, 1.0);
  float a = max(uv.y * uv.y, 0.0005);
  vec3 V = vec3(sqrt(1.0 - mu * mu), 0.0, mu);
  float lv = wmLambda(mu, a);
  vec3 acc = vec3(0.0);
  const int N = 512;
  for (int i = 0; i < N; i++) {
    vec2 u = vec2((float(i) + 0.5) / float(N), wmRadicalInverse(uint(i)));
    vec3 H = wmVNDF(V, a, u);
    float vh = dot(V, H);
    vec3 L = 2.0 * vh * H - V;
    if (L.z <= 0.0) continue;
    float w = (1.0 + lv) / (1.0 + lv + wmLambda(L.z, a));
    float m = 1.0 - clamp(vh, 0.0, 1.0);
    float f5 = m * m * m * m * m;
    acc += w * vec3(1.0 - f5, f5, clamp(vh, 0.0, 1.0) * f5 * m);
  }
  o0 = vec4(acc / float(N), 1.0);
}`,
};
export const metalFilm = {
  id: 'metalFilm',
  size: [64, 192],
  repeat: false,
  outputs: ['rgba16f'],
  params: {},
  glsl: `
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 cdiv(vec2 a, vec2 b) { return vec2(dot(a, b), a.y * b.x - a.x * b.y) / dot(b, b); }
vec2 csqrtB(vec2 a) { float m = length(a); vec2 r = vec2(sqrt(max(0.5 * (m + a.x), 0.0)), sqrt(max(0.5 * (m - a.x), 0.0))); if (a.y < 0.0) r.y = -r.y; return r; }
float airy(vec2 r12, vec2 r23, vec2 e) { vec2 t = cmul(r23, e); vec2 n = r12 + t, d = vec2(1.0, 0.0) + cmul(r12, t); return dot(n, n) / dot(d, d); }
float filmR(float mu, float l, vec2 nf, float d, vec2 ns) {
  float s2 = 1.0 - mu * mu;
  vec2 q0 = vec2(mu, 0.0);
  vec2 nf2 = cmul(nf, nf), ns2 = cmul(ns, ns);
  vec2 q1 = csqrtB(nf2 - vec2(s2, 0.0));
  vec2 q2 = csqrtB(ns2 - vec2(s2, 0.0));
  vec2 rs12 = cdiv(q0 - q1, q0 + q1), rs23 = cdiv(q1 - q2, q1 + q2);
  vec2 rp12 = cdiv(nf2 * mu - q1, nf2 * mu + q1);
  vec2 rp23 = cdiv(cmul(ns2, q1) - cmul(nf2, q2), cmul(ns2, q1) + cmul(nf2, q2));
  vec2 ph = q1 * (4.0 * WM_PI * d / l);
  vec2 e = exp(-ph.y) * vec2(cos(ph.x), sin(ph.x));
  return 0.5 * (airy(rs12, rs23, e) + airy(rp12, rp23, e));
}
float lobe(float l, float m, float s1, float s2) { float t = (l - m) * (l < m ? s1 : s2); return exp(-0.5 * t * t); }
vec3 cie(float l) {
  return vec3(1.056 * lobe(l, 599.8, 0.0264, 0.0323) + 0.362 * lobe(l, 442.0, 0.0624, 0.0374) - 0.065 * lobe(l, 501.1, 0.0490, 0.0382),
              0.821 * lobe(l, 568.8, 0.0213, 0.0247) + 0.286 * lobe(l, 530.9, 0.0613, 0.0322),
              1.217 * lobe(l, 437.0, 0.0845, 0.0278) + 0.681 * lobe(l, 459.0, 0.0385, 0.0725));
}
//
vec2 spec3(float l, vec3 n, vec3 k) {
  if (l < 550.0) { float u = clamp((l - 450.0) / 100.0, 0.0, 1.0); return mix(vec2(n.b, k.b), vec2(n.g, k.g), u); }
  float u = clamp((l - 550.0) / 100.0, 0.0, 1.0); return mix(vec2(n.g, k.g), vec2(n.r, k.r), u);
}
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  float stack = floor(uv.y * 3.0);
  float y = (uv.y * 3.0 - stack) * 64.0;
  float d = clamp((y - 0.5) / 63.0, 0.0, 1.0) * 100.0;
  float mu = clamp((uv.x * 64.0 - 0.5) / 63.0, 0.0, 1.0);
  mu = max(mu, 0.01);
  vec3 X = vec3(0.0), Wt = vec3(0.0);
  for (int i = 0; i < 80; i++) {
    float l = 382.5 + float(i) * 5.0;
    vec2 nf, ns;
    if (stack < 0.5) { nf = vec2(2.4, 0.3); ns = spec3(l, vec3(2.86, 2.86, 2.51), vec3(3.07, 2.93, 2.74)); }
    else if (stack < 1.5) {
      //
      nf = vec2(2.6, mix(0.55, 0.12, smoothstep(450.0, 600.0, l)));
      ns = spec3(l, vec3(0.24, 0.57, 1.12), vec3(4.89, 2.34, 1.96));
    } else {
      nf = vec2(2.9, 0.45); ns = spec3(l, vec3(0.16, 0.14, 0.15), vec3(4.1, 3.3, 2.5));
    }
    vec3 c = cie(l);
    X += c * filmR(mu, l, nf, d, ns); Wt += c;
  }
  const mat3 M = mat3(3.2406, -0.9689, 0.0557, -1.5372, 1.8758, -0.2040, -0.4986, 0.0415, 1.0570);
  vec3 rgb = (M * X) / (M * Wt);
  o0 = vec4(clamp(rgb, 0.0, 1.0), 1.0);
}`,
};
export const metalLUT = {
  id: 'metalLUT',
  size: [64, 256],
  repeat: false,
  outputs: ['rgba16f'],
  params: {},
  glsl:
    metalDFG.glsl.replace(
      'void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2)',
      'void wmGenDFG(vec2 uv, out vec4 o0)',
    ) +
    metalFilm.glsl.replace(
      'void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2)',
      'void wmGenFilm(vec2 uv, out vec4 o0)',
    ) +
    `
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  float row = uv.y * 256.0;
  if (row < 192.0) wmGenFilm(vec2(uv.x, row / 192.0), o0);
  else wmGenDFG(vec2(uv.x, (row - 192.0) / 64.0), o0);
}`,
};
