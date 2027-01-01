export const COC = `
uniform vec4 vfLens;  //
uniform vec4 vfBand;  //
uniform vec4 vfCeil;  //
uniform vec2 vfMid;   //
float vfCoc(float d) {
  float x = d * vfLens.x + vfLens.y;
  if (vfCeil.w != 0.0) { vec2 q = (gl_FragCoord.xy - vfMid) / vfMid.y; x += vfCeil.w * dot(q, q); }
  x = x < -vfBand.x ? x + vfBand.x : max(x - vfBand.y, 0.0);
  float a = abs(x) * vfLens.z * (x < 0.0 ? vfBand.z : 1.0);
  a = a * a / (a + vfLens.w + 1e-4);
  float top = x > 0.0 ? vfBand.w : vfCeil.x, kn = 0.6 * top, sp = top - kn;
  if (a > kn) a = kn + sp * (1.0 - exp((kn - a) / sp));
  return x < 0.0 ? -a : a;
}
float vfShareOf(float c) { float m = clamp((c - vfCeil.y) * vfCeil.z, 0.0, 1.0); return m * m * (3.0 - 2.0 * m); }
`;
const SHARE = `
uniform vec4 vfBox;   //
uniform vec4 vfSh;    //
//
float vfS(ivec2 q, float d, float h) {
  float m = clamp((d - vfSh.x) * vfSh.y, 0.0, 1.0); m = m * m * (3.0 - 2.0 * m);
  if (vfSh.z > 0.5 && m > 0.0) { vec2 v = vec2(q); if (all(greaterThanEqual(v, vfBox.xy)) && all(lessThan(v, vfBox.zw))) m *= h > 1.5 ? 1.0 : 1.0 - clamp(h, 0.0, 1.0); }
  return m;
}
`;
const swap = (s, a, b) => {
  if (!s.includes(a)) throw new Error('filter source changed: ' + a);
  return s.split(a).join(b);
};
export function carry(src) {
  let s = swap(src, 'void main() {', SHARE + 'void main() {\n  float vfSum = 0.0, vfW = 0.0, vfLo = 1.0, vfHi = 0.0;');
  s = swap(
    s,
    'vec3 c = safeHdr(texelFetch(uColor, q, 0).rgb);',
    'vec4 vfC4 = texelFetch(uColor, q, 0); vec3 c = safeHdr(vfC4.rgb);',
  );
  s = swap(
    s,
    'float z = texelFetch(uDepth, q, 0).r;',
    'float z = texelFetch(uDepth, q, 0).r; { float vfQ = vfS(q, z, vfC4.a), vfK = w / (1.0 + luminance(c) * gExposure); vfSum += vfQ * vfK; vfW += vfK; vfLo = min(vfLo, vfQ); vfHi = max(vfHi, vfQ); }',
  );
  s = swap(s, 'vec3 cur = itmap(sum / wsum);', 'vec3 cur = itmap(sum / wsum); float vfCur = vfSum / max(vfW, 1e-12);');
  s = swap(s, 'oColor = vec4(seed ? centerRaw : cur, 1.0);', 'oColor = vec4(seed ? centerRaw : cur, vfCur);');
  s = swap(
    s,
    'oColor = vec4(outc, 1.0);',
    'float vfH = vfSh.w > 0.5 ? clamp(texture(uHist, huv).a, vfLo, vfHi) : vfCur;\n  oColor = vec4(outc, (vfCur * wc + vfH * wh) / max(wc + wh, 1e-6));',
  );
  return s;
}
export const ACCUM = `${SHARE}
uniform sampler2D vfDepth;
uniform sampler2D uSrc; uniform sampler2D uPrev; uniform float uWeight; layout(location = 0) out vec4 o;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uSrc, q, 0);
  vec3 c = clamp(s.rgb, vec3(0.0), vec3(6e4));
  if (any(isnan(c))) c = vec3(0.0);
  vec4 n = vec4(c, vfS(q, texelFetch(vfDepth, q, 0).r, s.a));
  if (uWeight >= 1.0) { o = n; return; }
  vec4 p = texelFetch(uPrev, q, 0);
  if (vfSh.w < 0.5) p.a = n.a;
  o = mix(p, n, uWeight);
}`;
const SANE = `vec3 vfSane(vec3 c) { return (c.r + c.g + c.b < 1e6) ? clamp(c, 0.0, 1000.0) : vec3(0.0); }`;
export const SETUP = `#include <common>
${COC}
${SANE}
uniform sampler2D vfColor, vfDepth, vfMatte;
uniform vec4 vfHi; //
layout(location = 0) out vec4 vfOF;
layout(location = 1) out vec4 vfON;
layout(location = 2) out vec4 vfOR;
void main() {
  ivec2 lim = textureSize(vfColor, 0) - 1;
  ivec2 b = ivec2(gl_FragCoord.xy) * 2;
  vec4 fa = vec4(0.0), ne = vec4(0.0); float rf = 0.0, rn = 0.0, sf = 0.0, sn = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 p = min(b + ivec2(i & 1, i >> 1), lim);
    float r = vfCoc(texelFetch(vfDepth, p, 0).r);
    vec3 c = vfSane(texelFetch(vfColor, p, 0).rgb);
    float wf = smoothstep(vfCeil.y * 0.5, vfCeil.y + 0.6 / vfCeil.z, r);
    float wn = smoothstep(0.25, 0.9, -r);
    if (vfHi.z > 0.5 && wf > 0.0) {
      float g = vfShareOf(r);
      if (g > 0.05) { float k = saturate(texelFetch(vfMatte, p, 0).a / g); if (k < 0.97) wf *= k * k * k; }
    }
    //
    float l = max(luminance(c), max3(c) * 0.6), ex = max(l - vfHi.x, 0.0) / vfHi.x;
    c *= 1.0 + vfHi.y * min(ex, 2.0) * smoothstep(1.0, 2.5, abs(r));
    fa += vec4(c, 1.0) * wf; sf += r * wf; rf = max(rf, r);
    ne += vec4(c, 1.0) * wn; sn += -r * wn; rn = max(rn, -r);
  }
  vfOF = fa * 0.25; vfON = ne * 0.25;
  vfOR = vec4(fa.a > 1e-3 ? sf / fa.a : 0.0, ne.a > 1e-3 ? sn / ne.a : 0.0, 0.0, 1.0);
}`;
export function gather(taps, nearTaps, rtap, morph) {
  const f = (v) => v.toFixed(4);
  const far = taps
    .map(([x, y, u, w, X = 0, Y = 0]) => `VFF(${f(x)}, ${f(y)}, ${f(u)}, ${f(w)}${morph ? `, ${f(X)}, ${f(Y)}` : ''})`)
    .join('\n    ');
  const near = nearTaps.map(([x, y, u, w]) => `VFN(${f(x)}, ${f(y)}, ${f(u)}, ${f(w)})`).join('\n    ');
  return `#include <common>
uniform sampler2D vfF, vfN, vfR, vfColor;
uniform vec4 vfInv;   //
uniform vec4 vfG;     //
uniform float vfNm;   //
uniform vec4 vfG2;    //
layout(location = 0) out vec4 vfOF;
layout(location = 1) out vec4 vfON;
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy * vfInv.xy;
  vec2 r0 = texelFetch(vfR, ip, 0).rg;
  vec4 f0 = texelFetch(vfF, ip, 0);
  //
  vec2 rad = (uv - 0.5) * vec2(vfG2.x, 1.0);
  float rl = length(rad); vec2 ax = rad / max(rl, 1e-4), tg = vec2(ax.y, -ax.x);
  float squeeze = vfG.z * smoothstep(vfG2.z, vfG2.w, rl);

  vec4 n = vec4(0.0), fill = vec4(0.0);
  float rn = vfG.x;
  if (rn > 0.3) {
    vec4 n0 = texelFetch(vfN, ip, 0);
    //
    if (n0.a > 0.99) rn = clamp(r0.y * 1.15, 0.8, rn);
    float e = max(0.7, rn * vfInv.z * 1.3), per = rn * rn / ${f(nearTaps.length)};
    vec2 sc = rn * vfInv.xy;
    float lod = vfInv.w < 0.0 || vfNm < 0.5 ? 0.0 : clamp(log2(max(rn * vfInv.z, 1.0)) + vfInv.w, 0.0, 2.0);
    vec4 acc = vec4(0.0);
#define VFN(X, Y, U, W) { vec2 q = uv + vec2(X, Y) * sc; vec4 s = textureLod(vfN, q, lod); \
      if (s.a > 0.004) { float re = clamp(textureLod(vfR, q, 0.0).g / max(min(s.a * 1.5, 1.0), 0.3), e, max(rn, e)); \
        acc += s * (saturate((re - U * rn) / e + 0.5) * per / (re * re) * (2.0 - W)); } \
      else if (n0.a > 0.3) fill += vec4(min(textureLod(vfColor, q, 0.0).rgb, vec3(32.0)), 1.0) * (1.3 - U); }
    ${near}
    if (acc.a > 1e-3) n = vec4(acc.rgb / acc.a, saturate(acc.a * vfG.y));
    if (n0.a > 0.3 && fill.a < 0.5) n.a = max(n.a, n0.a);
  }

  vec4 f = vec4(0.0);
  float R = r0.x;
  if (f0.a > 0.02 && R > 0.2) {
    float rr = max(R, 0.75), e = max(0.7, rr * vfInv.z);
    //
    float an = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) * ${morph ? '0.5' : '1.2'} * smoothstep(1.5, 3.0, rr * vfInv.z);
    vec2 cs = vec2(cos(an), sin(an)) * rr;
    mat2 sc = mat2(cs.x, cs.y, -cs.y, cs.x); sc[0] *= vfInv.xy; sc[1] *= vfInv.xy;
    float big = smoothstep(1.2, 4.0, R), sq = squeeze * big;
    float lod = vfInv.w < 0.0 ? 0.0 : clamp(log2(max(rr * vfInv.z, 1.0)) + vfInv.w, 0.0, 2.0);
    vec3 acc = f0.rgb, ws = vec3(f0.a);
    vec3 ab = vfG.w * big * vec3(1.0, 0.0, -1.0);
    float rim = vfG2.y * big;
${
  rtap
    ? `#define VFR(q, s) (textureLod(vfR, q, 0.0).r)
#define VFW(rt, U) (saturate((rt - U * rr) / e + 0.5) * mix(1.0, 0.4, saturate((rt - R) / (R + 1.0) - 0.5)))`
    : `#define VFR(q, s) rr
#define VFW(rt, U) 1.0`
}
${morph ? '#define VFF(X, Y, U, W, A, B) { vec2 t = mix(vec2(X, Y), tg * A + ax * B, sq);' : '#define VFF(X, Y, U, W) { vec2 t = vec2(X, Y); t -= ax * (dot(t, ax) * sq);'} \\
      vec2 q = uv + t * sc; vec4 s = textureLod(vfF, q, lod); \\
      float rt = VFR(q, s); float k = VFW(rt, U) * mix(1.0, W, rim); \
      vec3 w = k * (1.0 + ab * (U * U * 2.0 - 1.0)); acc += s.rgb * w; ws += s.a * w; }
    ${far}
    f = vec4(acc / max(ws, vec3(1e-4)), 1.0);
  } else if (fill.a > 0.0) {
    f = vec4(fill.rgb / fill.a, saturate(fill.a * 0.5));
  } else {
    //
    vec2 o = vfInv.xy * 1.5;
    vec4 s = textureLod(vfF, uv + o, 0.0) + textureLod(vfF, uv - o, 0.0) + textureLod(vfF, uv + vec2(o.x, -o.y), 0.0) + textureLod(vfF, uv + vec2(-o.x, o.y), 0.0);
    if (s.a > 0.02) f = vec4(s.rgb / s.a, 1.0);
  }
  vfOF = vec4(f.rgb * f.a, f.a);
  vfON = vec4(n.rgb * n.a, n.a);
}`;
}
export const COMPOSE = `${COC}
uniform sampler2D vfDepth, vfMatte, vfBF, vfBN, vfF;
uniform vec4 vfC;  //
uniform vec4 vfC2; //
uniform float vfOn;
float vfDeep = 0.0; //
vec4 vfTent(sampler2D t, vec2 uv, vec2 s) {
  return 0.25 * (textureLod(t, uv + s * vec2(1.0, 0.4), 0.0) + textureLod(t, uv + s * vec2(-0.4, 1.0), 0.0) + textureLod(t, uv + s * vec2(-1.0, -0.4), 0.0) + textureLod(t, uv + s * vec2(0.4, -1.0), 0.0));
}
vec4 vfComp(vec3 sharp, vec2 fuv) {
  ivec2 ip = ivec2(fuv * vfC2.zw);
  vec2 uv = fuv * vfC.xy;
  float zd = texelFetch(vfDepth, ip, 0).r;
  float c = vfCoc(zd);
  float m = vfShareOf(c);
  float w = vfC2.x > 0.5 ? saturate(texelFetch(vfMatte, ip, 0).a) : m;
  vfDeep = w * (m > 0.0 ? smoothstep(0.0, 0.45, zd * vfLens.x + vfLens.y - vfBand.y) / max(m, 0.3) : 0.8);
  vec3 col = sharp; float soft = 0.0;
  vec4 n = vec4(0.0);
  if (vfC2.y > 0.5) {
    n = textureLod(vfBN, uv, 0.0);
    if (n.a > 0.002) n = vfTent(vfBN, uv, vfC.zw * 1.4);
  }
  if (c < -0.25 && n.a > 1e-3) {
    vec3 nc = n.rgb / n.a;
    vec4 f = textureLod(vfBF, uv, 0.0);
    vec3 under = mix(nc, f.rgb / max(f.a, 1e-3), smoothstep(0.05, 0.6, f.a));
    col = mix(col, under, smoothstep(0.25, 0.9, -c)); soft = 1.0;
  } else if (w > 0.004) {
    vec4 f = textureLod(vfBF, uv, 0.0);
    if (c > 1.6 || (m <= 0.0 && w > 0.3)) f = vfTent(vfBF, uv, vfC.zw * clamp(c * 0.3, 0.8, 1.6));
    float ok = saturate(f.a * 2.0);
    if (m <= 0.0 && w > 0.9) ok = 0.0;
    vec3 bl = f.rgb / max(f.a, 1e-3);
    if (w > 0.985 || w > m - 0.04) { col = mix(col, bl, w * ok); }
    else {
      //
      vec4 g = textureLod(vfF, uv, 0.0);
      vec3 B = g.a > 0.05 ? g.rgb / g.a : bl;
      float k = w / max(m, 0.25);
      k = saturate(k);
      vec3 held = clamp(col - k * B, vec3(0.0), col);
      col = mix(col, held + k * bl, m * ok);
    }
    soft = w * ok;
  }
  return vec4(n.rgb + col * (1.0 - n.a), max(soft, n.a));
}`;
export const COMP = `#include <common>
in vec2 vUv;
uniform sampler2D vfColor;
${COMPOSE}
out vec4 o;
void main() { o = vec4(vfComp(texelFetch(vfColor, ivec2(gl_FragCoord.xy), 0).rgb, vUv).rgb, 1.0); }`;
export const READ = `#include <common>
in vec2 vUv;
uniform sampler2D vfColor, vfDepth;
uniform vec4 vfM; //
out vec4 o;
void main() {
  vec3 s = vec3(0.0);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    vec3 c = textureLod(vfColor, vUv + (vec2(i, j) - 1.5) * 0.25 * vfM.xy, 0.0).rgb;
    if (c.r + c.g + c.b < 1e6) s += clamp(c, 0.0, 500.0);
  }
  ivec2 sz = textureSize(vfDepth, 0);
  o = vec4(s / 16.0, linearDepth(texelFetch(vfDepth, ivec2(vUv * vec2(sz)), 0).r, vfM.z, vfM.w));
}`;
