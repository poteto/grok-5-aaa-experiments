export const COMMON = `
#include <common>
uniform vec4 uLens;      //
uniform vec4 uPlane;     //
uniform vec4 uProjInfo;  //
uniform vec2 uJitter;    //

float viewDepth(float d) { return linearDepth(d, uProjInfo.z, uProjInfo.w); }

//
float focusAt(vec2 uv) {
  vec2 ndc = (uv - uJitter) * 2.0 - 1.0;
  vec3 dir = vec3(ndc * uProjInfo.xy, -1.0);
  float den = dot(uPlane.xyz, dir);
  //
  float t = uPlane.w / (abs(den) < 1e-6 ? -1e-6 : den);
  return t;
}

float cocRadius(float z, vec2 uv) {
  float S = focusAt(uv);
  //
  return clamp(uLens.x * (1.0 - S / z), -uLens.z, uLens.z);
}
`;
export const SETUP_FS = `
${COMMON}
uniform sampler2D uColor;
uniform sampler2D uDepth;
uniform vec2 uFullSize;
uniform float uKaris;     //
uniform float uExposure;
in vec2 vUv;
layout(location = 0) out vec4 oFar;   //
layout(location = 1) out vec4 oNear;  //
layout(location = 2) out vec4 oCoc;   //
layout(location = 3) out vec4 oFarAll; //

void main() {
  ivec2 base = ivec2(gl_FragCoord.xy) * 2;
  ivec2 lim = ivec2(uFullSize) - 1;
  vec4 farAcc = vec4(0.0);
  vec4 nearAcc = vec4(0.0);
  float farCoc = 0.0, nearCoc = 0.0, farKw = 0.0, nearKw = 0.0;
  float maxNear = 0.0, maxFar = 0.0;
  vec3 farColK = vec3(0.0), nearColK = vec3(0.0);
  vec4 blurAcc = vec4(0.0); float blurCoc = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 p = min(base + ivec2(i & 1, i >> 1), lim);
    vec3 c = texelFetch(uColor, p, 0).rgb;
    c = max(c, vec3(0.0));
    if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
    c = min(c, vec3(60000.0));
    float z = viewDepth(texelFetch(uDepth, p, 0).r);
    float coc = cocRadius(z, (vec2(p) + 0.5) / uFullSize);
    float kw = 1.0 / (1.0 + uKaris * luminance(c) * uExposure);
    float wn = smoothstep(uLens.w * 0.5, uLens.w * 1.5, -coc);
    float wf = 1.0 - wn;
    farAcc += vec4(c, 1.0) * wf;
    farColK += c * wf * kw; farKw += wf * kw;
    farCoc += max(coc, 0.0) * wf;
    float wb = wf * smoothstep(0.25, 0.9, coc);
    blurAcc += vec4(c, 1.0) * wb; blurCoc += coc * wb;
    nearAcc += vec4(c, 1.0) * wn;
    nearColK += c * wn * kw; nearKw += wn * kw;
    nearCoc += -coc * wn;
    maxNear = max(maxNear, wn > 0.0 ? -coc : 0.0); //
    maxFar = max(maxFar, wf > 0.5 ? coc : 0.0);
  }
  float fw = farAcc.w * 0.25, nw = nearAcc.w * 0.25;
  vec3 fc = farKw > 0.0 ? farColK / farKw : vec3(0.0);
  vec3 nc = nearKw > 0.0 ? nearColK / nearKw : vec3(0.0);
  oFarAll = vec4(fc * fw, fw);
  //
  oFar = blurAcc * 0.25;
  oNear = vec4(nc * nw, nw);
  oCoc = vec4(blurCoc * 0.25, nearCoc * 0.25, maxNear, maxFar);
}
`;
export const TILE_FS = `
uniform sampler2D uCoc;
uniform vec2 uSrcSize;
in vec2 vUv;
out vec4 o; //
void main() {
#ifdef TILE_ROW
  //
  ivec2 t = ivec2(gl_FragCoord.xy);
  ivec2 lim = ivec2(uSrcSize) - 1;
  float mn = 0.0, mf = 0.0;
  for (int x = 0; x < TILE; x++) {
    vec4 c = texelFetch(uCoc, min(ivec2(t.x * TILE + x, t.y), lim), 0);
    mn = max(mn, c.z); mf = max(mf, c.w);
  }
  o = vec4(mn, mf, 0.0, 0.0);
#else
  ivec2 t = ivec2(gl_FragCoord.xy);
  ivec2 lim = ivec2(uSrcSize) - 1;
  float mn = 0.0, mf = 0.0;
  for (int y = 0; y < TILE; y++) {
    vec4 c = texelFetch(uCoc, min(ivec2(t.x, t.y * TILE + y), lim), 0);
    mn = max(mn, c.x); mf = max(mf, c.y);
  }
  o = vec4(mn, mf, 0.0, 0.0);
#endif
}
`;
export const DILATE_FS = `
uniform sampler2D uTile;
uniform vec2 uTileCount;
uniform float uShapeScale; //
in vec2 vUv;
out vec4 o; //
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  ivec2 lim = ivec2(uTileCount) - 1;
  vec4 c0 = texelFetch(uTile, t, 0);
  float mn = c0.x, mf = c0.y;
  for (int y = -DILATE; y <= DILATE; y++) for (int x = -DILATE; x <= DILATE; x++) {
    if (x == 0 && y == 0) continue;
    ivec2 q = clamp(t + ivec2(x, y), ivec2(0), lim);
    vec4 c = texelFetch(uTile, q, 0);
    vec2 gap = max(vec2(abs(x), abs(y)) - 1.0, 0.0) * float(TILE);
    float dist = length(gap) - float(TILE) * 0.75 - 1.0;
    if (c.x * uShapeScale >= dist) mn = max(mn, c.x);
    if (c.y * uShapeScale >= dist) mf = max(mf, c.y);
  }
  o = vec4(mn, mf, 0.0, 0.0);
}
`;
export const GATHER_FS = `
${COMMON}
uniform sampler2D uDepth;
uniform vec2 uFullSize;
uniform sampler2D uFarAll;
uniform sampler2D uFar;
uniform sampler2D uNear;
uniform sampler2D uCoc;
uniform sampler2D uTile;      //
uniform vec2 uHalfSize;
uniform vec2 uTileCount;
uniform vec4 uTaps[TAPS];     //
uniform vec4 uTapsS[TAPS_S];  //
uniform vec4 uShape;          //
uniform vec4 uGather;         //
uniform vec2 uAspect;
in vec2 vUv;
layout(location = 0) out vec4 oFar;   //
layout(location = 1) out vec4 oNear;  //

float catEye(vec2 a, vec2 shift) {
  float d = length(a - shift);
  return saturate((1.0 - d) * 5.0 + 0.5);
}
float catEyeNorm(float s) {
  s = min(s, 1.9);
  float vis = (2.0 * acos(s * 0.5) - 0.5 * s * sqrt(4.0 - s * s)) / PI;
  return 1.0 / max(vis, 0.35);
}
float rimW(float u, float rim) { return max(1.0 + rim * smoothstep(0.55, 1.0, u), 0.0); }

vec4 tapAt(int i, bool small) { return small ? uTapsS[min(i, TAPS_S - 1)] : uTaps[i]; }

void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / uHalfSize;
  vec2 tuv = gl_FragCoord.xy / (float(TILE) * uTileCount);
  vec4 tile = texture(uTile, tuv);
  vec4 tileN = texelFetch(uTile, min(ip / TILE, ivec2(uTileCount) - 1), 0);
  float tileNear = max(tile.x, tileN.x);
  float tileFar = max(tile.y, tileN.y);
  vec4 fa0 = texelFetch(uFarAll, ip, 0);
  //
  float ccSum = 0.0, ccW = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 p = min(ip * 2 + ivec2(i & 1, i >> 1), ivec2(uFullSize) - 1);
    float c = cocRadius(viewDepth(texelFetch(uDepth, p, 0).r), (vec2(p) + 0.5) / uFullSize);
    float wf = 1.0 - smoothstep(uLens.w * 0.5, uLens.w * 1.5, -c);
    ccSum += max(c, 0.0) * wf; ccW += wf;
  }

  //
  vec2 toC = (vec2(0.5) - uv) * vec2(uAspect.x, 1.0);
  float fr = length(toC) / (0.5 * length(vec2(uAspect.x, 1.0)));
  float ceS = uShape.x * fr * fr;
  vec2 ceShift = fr > 1e-4 ? normalize(toC) * ceS : vec2(0.0);
  bool ce = uShape.x > 0.0;

  float fw0 = fa0.a;
  float cc = ccW > 1e-3 ? ccSum / ccW : 0.0;
  bool centerNear = fw0 < 0.5;
  vec3 farCol;
  float farCoc = cc;

  if (!centerNear) {
    //
    if (cc < 0.35) {
      farCol = fa0.rgb / fw0;
    } else {
      float R = cc;
      bool small = R < SMALL_R;
      float sp = small ? uGather.y : uGather.x;
      float lod = clamp(log2(max(R * sp, 1.0)) + uShape.w, 0.0, uGather.z);
      float edge = max(0.6, R * sp);
      int n = small ? TAPS_S : TAPS;
      vec3 acc = vec3(0.0); float wacc = 0.0;
      for (int i = 0; i < TAPS; i++) {
        if (i >= n) break;
        vec4 tp = tapAt(i, small);
        vec2 suv = uv - tp.xy * R / uHalfSize;
        vec4 fs = textureLod(uFar, suv, lod);
        if (fs.a < 1e-3) continue;
        float cs = textureLod(uCoc, suv, lod).x / fs.a;
        float d = tp.z * R;
        //
        float reach = min(cs, cc);
        float w = saturate((reach - d) / edge + 0.5);
        float u = d / max(reach, 1e-3);
        w *= rimW(u, uShape.y);
        if (ce) w *= catEye(tp.xy * (R / max(reach, 1e-3)) / uAspect.y, ceShift);
        w *= tp.w * fs.a / max(reach * reach, 0.3);
        acc += fs.rgb * (w / fs.a);
        wacc += w;
      }
      farCol = wacc > 1e-6 ? acc / wacc : fa0.rgb / fw0;
    }
  } else {
    //
    float R = max(max(tileNear, tileFar), 1.5);
#ifdef LEAN_FILL
    //
    #define FILL_N TAPS_S
    #define FILL_TAP(i) uTapsS[i]
    float sp = uGather.y;
#else
    #define FILL_N TAPS
    #define FILL_TAP(i) uTaps[i]
    float sp = uGather.x;
#endif
    float lod = clamp(log2(max(R * sp, 1.0)) + uShape.w, 0.0, uGather.z);
    float edge = max(0.6, R * sp);
    vec3 acc = vec3(0.0); float wacc = 0.0; float cacc = 0.0;
    vec3 accF = vec3(0.0); float waccF = 0.0; float caccF = 0.0;
    for (int i = 0; i < FILL_N; i++) {
      vec4 tp = FILL_TAP(i);
      vec2 suv = uv - tp.xy * R / uHalfSize;
      float d = tp.z * R;
      vec4 fa = textureLod(uFarAll, suv, lod);
      if (fa.a < 1e-3) continue;
      float wf = tp.w * (1.05 - tp.z);
      accF += fa.rgb * wf; waccF += wf * fa.a;
      vec4 fs = textureLod(uFar, suv, lod);
      if (fs.a < 1e-3) continue;
      float cs = textureLod(uCoc, suv, lod).x / fs.a;
      float w = saturate((cs - d) / edge + 0.5) * rimW(d / max(cs, 1e-3), uShape.y) * tp.w / max(cs * cs, 0.3);
      acc += fs.rgb * w; wacc += w * fs.a; cacc += cs * w * fs.a;
      caccF += cs * wf * fs.a;
    }
    //
    float conf = saturate(wacc * R * R / float(FILL_N) * 4.0);
    vec3 bok = wacc > 1e-6 ? acc / wacc : vec3(0.0);
    vec3 fil = waccF > 1e-6 ? accF / waccF : vec3(0.0);
    if (waccF <= 1e-6) {
      //
      vec4 fm = textureLod(uFarAll, uv, uGather.z);
      if (fm.a > 1e-4) { farCol = fm.rgb / fm.a; farCoc = 0.0; }
      else { farCol = vec3(0.0); farCoc = -1.0; }
    } else {
      farCol = mix(fil, bok, conf);
      farCoc = mix(caccF / waccF, wacc > 1e-6 ? cacc / wacc : 0.0, conf);
    }
  }

  //
  vec4 nearOut = vec4(0.0);
  if (tileNear > 0.01) {
    float R = max(tileNear, 0.75);
    bool small = R < SMALL_R;
    float sp = small ? uGather.y : uGather.x;
    float lod = clamp(log2(max(R * sp, 1.0)) + uShape.w, 0.0, uGather.z);
    float edge = max(0.6, R * sp);
    int n = small ? TAPS_S : TAPS;
    float ceN = ce ? catEyeNorm(ceS) : 1.0;
    vec4 acc = vec4(0.0);
    float wsum = 0.0;
    for (int i = 0; i < TAPS; i++) {
      if (i >= n) break;
      vec4 tp = tapAt(i, small);
      wsum += tp.w;
      //
      vec2 suv = uv + tp.xy * R / uHalfSize;
      vec4 ns = textureLod(uNear, suv, lod);
      if (ns.a < 1e-3) continue;
      float cs = max(textureLod(uCoc, suv, lod).y / ns.a, 0.5);
      float d = tp.z * R;
      //
      //
      float reach = cs - d;
      if (ce) reach = cs - length(-tp.xy * (tp.z * R / max(length(tp.xy), 1e-4)) - ceShift * cs);
      float w = saturate(reach / edge + 0.5) * rimW(d / cs, uShape.z) * ceN;
      //
      acc += ns * (w * tp.w * R * R / max(cs * cs, 0.5 * edge * edge));
    }
    acc *= uGather.w / max(wsum, 1e-4);
    nearOut = acc.a > 1.0 ? acc / acc.a : acc;
  }
  oFar = vec4(farCol, farCoc);
  oNear = nearOut;
}
`;
export const POST_FS = `
#include <common>
uniform sampler2D uFar;
uniform sampler2D uNear;
uniform vec2 uHalfSize;
in vec2 vUv;
layout(location = 0) out vec4 oFar;
layout(location = 1) out vec4 oNear;
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  ivec2 lim = ivec2(uHalfSize) - 1;
  vec4 fc = texelFetch(uFar, ip, 0);
#ifdef LEAN
  //
  vec2 h = 0.5 / uHalfSize, uv = gl_FragCoord.xy / uHalfSize;
  vec4 accF = vec4(0.0); float wF = 0.0; vec4 accN = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 q = uv + h * vec2((i & 1) == 0 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0);
    accN += textureLod(uNear, q, 0.0);
    vec4 f = textureLod(uFar, q, 0.0);
    if (f.a >= 0.0) { float k = fc.a >= 0.0 ? 1.0 / (1.0 + abs(f.a - fc.a) * 0.5) : 1.0; accF += f * k; wF += k; }
  }
  if (fc.a >= 0.0) oFar = vec4(wF > 0.0 ? mix(fc.rgb, accF.rgb / wF, saturate(fc.a * 0.5)) : fc.rgb, fc.a);
  else oFar = wF > 0.0 ? accF / wF : vec4(0.0, 0.0, 0.0, -1.0);
  oNear = accN * 0.25;
#else
  vec4 accF = vec4(0.0); float wF = 0.0;
  vec4 accN = vec4(0.0); float wN = 0.0;
  vec4 fillF = vec4(0.0); float fillW = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 p = clamp(ip + ivec2(x, y), ivec2(0), lim);
    float k = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
    vec4 f = texelFetch(uFar, p, 0);
    vec4 n = texelFetch(uNear, p, 0);
    accN += n * k; wN += k;
    if (f.a >= 0.0) {
      float sim = fc.a >= 0.0 ? 1.0 / (1.0 + abs(f.a - fc.a) * 0.5) : 1.0;
      //
      float kk = k * sim;
      accF += f * kk; wF += kk;
      fillF += f * k; fillW += k;
    }
  }
  if (fc.a >= 0.0) {
    float amt = saturate(fc.a * 0.5);
    vec4 sm = wF > 0.0 ? accF / wF : fc;
    oFar = vec4(mix(fc.rgb, sm.rgb, amt), fc.a);
  } else {
    oFar = fillW > 0.0 ? vec4(fillF.rgb / fillW, fillF.a / fillW) : vec4(0.0, 0.0, 0.0, -1.0);
  }
  oNear = accN / wN;
#endif
}
`;
export const COMPOSITE_FS = `
${COMMON}
uniform sampler2D uColor;
uniform sampler2D uDepth;
uniform sampler2D uFar;
uniform sampler2D uNear;
uniform sampler2D uTile;
uniform sampler2D uCocH;
uniform sampler2D uFarMip;
uniform sampler2D uNearMip;
uniform vec2 uFullSize;
uniform vec2 uHalfSize;
uniform vec4 uComp;   //
uniform float uExposure;
in vec2 vUv;
out vec4 o;

vec3 heat(float c) {
  float t = saturate(abs(c) / uComp.w);
  vec3 nearC = mix(vec3(0.1, 0.3, 1.0), vec3(0.0, 1.0, 1.0), t);
  vec3 farC = mix(vec3(1.0, 0.5, 0.1), vec3(1.0, 0.05, 0.05), t);
  vec3 col = c < 0.0 ? nearC : farC;
  return mix(vec3(0.05, 0.6, 0.1), col, saturate(abs(c) * 2.0)) * (0.25 + 0.75 * sqrt(t));
}

void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / uFullSize;
  vec3 sharp = texelFetch(uColor, ip, 0).rgb;
  float z = viewDepth(texelFetch(uDepth, ip, 0).r);
  float coc = cocRadius(z, uv);
  int dbg = int(uComp.z);

  float m = coc >= 0.0 ? smoothstep(uComp.x, uComp.y, coc) : smoothstep(uLens.w * 0.5, uLens.w * 1.5, -coc);
  vec4 nearC = texture(uNear, gl_FragCoord.xy * 0.5 / uHalfSize);
  if (dbg == 0 && m <= 0.0) { o = vec4(nearC.rgb + sharp * (1.0 - nearC.a), 1.0); return; }

  //
  vec2 hp = gl_FragCoord.xy * 0.5 - 0.5;
  ivec2 h0 = ivec2(floor(hp));
  vec2 hf = hp - vec2(h0);
  ivec2 lim = ivec2(uHalfSize) - 1;
  vec3 facc = vec3(0.0); float fw = 0.0;
  vec3 faccAny = vec3(0.0); float fwAny = 0.0;
  float targetCoc = max(coc, 0.0);
  for (int i = 0; i < 4; i++) {
    ivec2 q = ivec2(i & 1, i >> 1);
    ivec2 p = clamp(h0 + q, ivec2(0), lim);
    float bw = (q.x == 0 ? 1.0 - hf.x : hf.x) * (q.y == 0 ? 1.0 - hf.y : hf.y);
    vec4 f = texelFetch(uFar, p, 0);
    if (f.a < 0.0) continue;
    float sim = coc >= 0.0 ? 1.0 / (1.0 + 2.0 * abs(f.a - targetCoc) / (1.0 + targetCoc)) : 1.0;
    facc += f.rgb * bw * sim; fw += bw * sim;
    faccAny += f.rgb * bw; fwAny += bw;
  }
  vec3 farC = fw > 1e-4 ? facc / fw : (fwAny > 1e-4 ? faccAny / fwAny : sharp);
  //
  vec3 base = mix(sharp, farC, m);
  vec3 col = nearC.rgb + base * (1.0 - nearC.a);

  if (dbg == 1) { o = vec4(heat(coc), 1.0); return; }
  if (dbg >= 7) { vec4 f = textureLod(uFarMip, uv, float(dbg - 7)); vec4 n = textureLod(uNearMip, uv, float(dbg - 7)); o = vec4(f.rgb + n.rgb + vec3(0.0, 0.0, 0.2) * (1.0 - f.a - n.a), 1.0); return; }
  if (dbg == 2) {
    ivec2 t = ivec2(gl_FragCoord.xy * 0.5) / TILE;
    vec4 tl = texelFetch(uTile, t, 0);
    vec2 tpos = mod(gl_FragCoord.xy * 0.5, float(TILE));
    float grid = (tpos.x < 0.5 || tpos.y < 0.5) ? 0.6 : 1.0;
    vec3 c = vec3(tl.y / uComp.w, 0.0, tl.x / uComp.w);
    c.g = (tl.x < 0.5 && tl.y < 0.5) ? 0.35 : 0.0;
    o = vec4(c * grid + heat(coc) * 0.15, 1.0); return;
  }
  if (dbg == 3) { o = vec4(nearC.rgb + vec3(0.02, 0.0, 0.04) * (1.0 - nearC.a), 1.0); return; }
  if (dbg == 4) { o = vec4(farC, 1.0); return; }
  if (dbg == 5) { o = vec4(vec3(nearC.a), 1.0); return; }
  if (dbg == 6) { if (uv.x < 0.5) { o = vec4(sharp, 1.0); return; } if (abs(uv.x - 0.5) < 0.0008) { o = vec4(1.0); return; } }
  o = vec4(col, 1.0);
}
`;
