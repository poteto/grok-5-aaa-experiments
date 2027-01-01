export const SURF_HEAD = `
bool vsOn; vec4 vsA, vsB; vec2 vsQ, vsFl = vec2(0.0); float vsKind = 0.0, vsGrain = 0.0, vsLean = 0.0, vsBand = 0.0, vsBandK = 0.0, vsWear = 0.0, vsRub = 0.0, vsR = 0.0, vsAA = 0.05; vec2 vsRad = vec2(1.0, 0.0);
float vsH(float n) { n = fract(n * 0.1031); n *= n + 33.33; n *= n + n; return fract(n); }
//
vec2 vsCuts(vec2 p, float fp, float s, bool two) {
  vec2 k = vec2(0.3, 1.0) / uVmsheenJ.x;
  vec2 o = vec2(fract(s * 0.0137), fract(s * 0.0071));
  vec2 dx = vec2(fp * k.x, 0.0), dy = vec2(0.0, fp * k.y);
  vec4 a = textureGrad(tFgGrain, p * k + o, dx, dy);
  float g = (a.g - 0.5) * 5.5, c = (a.a - 0.5) * 2.2;
  if (two) { vec4 b = textureGrad(tFgGrain, p * k * vec2(0.7, 0.35) + o.yx, dx * 0.7, dy * 0.35); g += (b.g - 0.5) * 3.6; c = (b.a - 0.5) * 2.4; }
  return vec2(g + c * 0.35, c);
}
//
vec2 vsArcs(vec2 d, float R, float fp, float s) {
  float r = length(d) - R;
  if (r < -0.1 || r > 1.2 + R) return vec2(0.0);
  float an = atan(d.y, d.x + 1e-5);
  float sc = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i), h1 = vsH(s + fi * 3.7), h2 = vsH(s + fi * 8.1 + 2.0), h3 = vsH(s + fi * 1.9 + 5.0);
    float da = mod(an - h2 * TAU + PI, TAU) - PI, u = da / ((0.35 + 0.7 * h3) * (1.0 - 0.3 * uVmsheenK.x)) + 0.5;
    if (u > 0.0 && u < 1.0) sc = max(sc, fgLine(r - 0.12 - h1 * (0.6 + R * 0.4) * (1.0 - 0.4 * uVmsheenK.x) - 0.04 * u, 0.022 + 0.015 * h2, fp) * sin(u * PI) * (0.5 + 0.5 * h3));
  }
  return vec2(sc, (1.0 - smoothstep(0.1, 0.8 + R * 0.5, r)) * smoothstep(-0.1, 0.05, r) * (0.7 + 0.3 * sin(an * 3.0 + s)));
}
`;
export const SURF_FRAME = `
  vsOn = false; vsA = vec4(0.0, 0.0, 1.0, 0.0); vsB = vec4(4.0, 2.0, 0.0, 0.0); vsQ = vec2(0.0);
  int vsRow = 0, vsO = 0;
  if (si.color.z > 3.0) {
    float vi = floor((si.color.z + 1.0) / 4.0);
    mSeed = si.color.z - vi * 4.0;
    int id = int(vi) - 1; vsRow = id >> 1; vsO = (id & 1) * 4;
    vsA = fgRow(vsRow, vsO); vsB = fgRow(vsRow, vsO + 1);
    vsOn = uVmsheenA.x > 0.0;
    vec2 vd = si.localPos.xz - vsA.xy;
    vsQ = vec2(dot(vd, vsA.zw), dot(vd, vec2(-vsA.w, vsA.z)));
  }
  bool vsTop = uVmsheenA.x > 0.0 && zone == 0 && si.localNormal.y > 0.7 && mKind < 2.5;
`;
export const SURF_LAY = `
  if (vsTop && !flank) {
    float vsS = floor(mSeed * 997.0) * 13.0;
    bool fine = mSoft < 1.0 && uVmsheenB.y > 0.0;
    bool marks = mSoft < 0.5 && uVmsheenC.x > 0.0;
    if ((fin == 4 || fin == 5 || fin == 7) && (mRole == 4 || mRole == 9 || mRole == 1 || mRole == 5 || mRole == 6)) {
      float share = mRole == 9 ? uVmsheenE.x : mRole == 4 ? uVmsheenE.y : mRole == 1 ? uVmsheenE.z : uVmsheenF.x;
      if (share > 0.0) {
        vsKind = 3.0; vsR = r; vsRad = rad;
        if (fine || marks) {
          float an = atan(q.y, q.x + 1e-6);
          if (fine) {
            if (uVmsheenK.x > 0.0 && fin == 5) {
              //
              vec2 k = vec2(0.3, 1.0) / uVmsheenJ.x;
              vec2 p = vec2(r * 0.7, (an / TAU + 0.0009 * r * r) * 64.0);
              float f2 = fp * 10.2 / max(r, 1.5);
              vec4 a = textureGrad(tFgGrain, p * k, vec2(fp * k.x, 0.0), vec2(0.0, f2 * k.y));
              vsGrain = (a.g - 0.5) * 6.0 * (1.0 - mSoft); vsLean = (a.a - 0.5) * 1.6;
            } else {
            vec2 g = fin == 5 ? vsCuts(vec2(r * 0.6, (an / TAU + 0.00032 * r * r) * 40.0), fp * 6.4 / max(r, 1.5), vsS, false) : vsCuts(vec2(an * 6.0, r), fp, vsS, false);
            vsGrain = g.x * (1.0 - mSoft); vsLean = g.y;
            }
          }
          if (marks && vsOn && mRole == 9) {
            //
            for (int i = 0; i < 3; i++) {
              float fi = float(i), h1 = vsH(vsS + fi * 4.3), h2 = vsH(vsS + fi * 9.1), h3 = vsH(vsS + fi * 2.3 + 1.0);
              float rr = vsB.x * (i < 2 ? 0.62 + 0.22 * h1 : 0.25 + 0.1 * h1);
              float u = (mod(an - h2 * TAU + PI, TAU) - PI) / (0.5 + 1.2 * h3) + 0.5;
              if (u > 0.0 && u < 1.0) vsWear = max(vsWear, fgLine(r - rr, (0.025 + 0.015 * h1) * (1.0 + 0.2 * uVmsheenK.x), fp) * sin(u * PI));
            }
          }
        }
        if (share >= 1.0) { tilt = vec2(0.0); grain = 0.0; }
      }
    } else if (fin == 11) {
      if (uVmsheenF.w > 0.0) {
        vsKind = 5.0; vsR = max(length(vsFl), 1e-3); vsRad = vsFl / vsR;
        if (fine) { vec2 g = vsCuts(vec2(atan(vsRad.y, vsRad.x + 1e-6) * 8.0, vsR), fp, vsS, false); vsGrain = g.x * (1.0 - mSoft); vsLean = g.y; }
      }
    } else if (vsOn) {
      bool gilt = mKind > 0.5 && mKind < 1.5;
      float share = gilt ? (mRole == 8 ? uVmsheenI.w : uVmsheenA.y) : uVmsheenA.z;
      if (share > 0.0) {
        //
        bool striped = gilt && mRole == 3 && (uVmsheenB.x > 0.0 || uVmsheenK.x > 0.0) && vsB.w > uVmsheenB.w;
        vsKind = striped ? 1.0 : gilt ? 2.0 : 4.0;
        vec2 cp = vsQ;
        bool cutN = striped && uVmsheenK.x > 0.0;
        if (cutN) {
          //
          vec2 sd = uVmsheenJ.zw;
          if (uFx[11].w > 0.0) { vec2 fw = normalize(uFx[11].xz + vec2(0.0, -1e-4)); sd = vec2(-fw.y, fw.x) * sd.x + fw * sd.y; }
          float al = dot(sd, vsA.zw);
          if ((abs(al) < 0.4 || abs(al) > 0.9) && vsB.x > vsB.y * 1.8 && vsB.y < 3.5) { float sg = (vsA.z * sd.y - vsA.w * sd.x) * al < 0.0 ? -1.0 : 1.0; sd = vec2(vsA.z * 0.72 - vsA.w * 0.694 * sg, vsA.w * 0.72 + vsA.z * 0.694 * sg); }
          vec2 sp2 = vec2(dot(si.localPos.xz, sd), dot(si.localPos.xz, vec2(-sd.y, sd.x)));
          float W = uVmsheenB.z, k = floor(sp2.x / W), lx = sp2.x / W - k - 0.5;
          vsBand = lx; vsBandK = fgFade(W * 0.35, fp); vsAA = clamp(fp / W, 0.01, 0.25);
          //
          if (fine) {
            vec2 kk = vec2(0.3, 1.0) / (uVmsheenJ.x * 0.5);
            vec4 a = textureGrad(tFgGrain, vec2(sp2.y + vsH(k + 7.0) * 9.0, sp2.x) * kk, vec2(fp * kk.x, 0.0), vec2(0.0, fp * kk.y));
            vsGrain = (a.g - 0.5) * 4.5 * (1.0 - 0.7 * mSoft); vsLean = 0.0;
          }
        } else if (striped) {
          //
          vec2 sd = uVmsheenJ.zw;
          float al = dot(sd, vsA.zw);
          if ((abs(al) < 0.5 || abs(al) > 0.85) && vsB.x > vsB.y * 1.4) { float sg = (vsA.z * sd.y - vsA.w * sd.x) * al < 0.0 ? -1.0 : 1.0; sd = vec2(vsA.z * 0.72 - vsA.w * 0.694 * sg, vsA.w * 0.72 + vsA.z * 0.694 * sg); }
          vec2 sp2 = vec2(dot(si.localPos.xz, sd), dot(si.localPos.xz, vec2(-sd.y, sd.x)));
          float W = uVmsheenB.z, k = floor(sp2.x / W), lx = sp2.x / W - k - 0.5;
          vsBand = lx; vsBandK = fgFade(W * 0.3, fp); vsAA = clamp(fp / W, 0.01, 0.25);
          //
          cp = vec2(sp2.y + k * 3.1, sp2.x);
        }
        if (fine && !cutN) { vec2 g = vsCuts(cp, fp, vsS, gilt); vsGrain = g.x * (1.0 - 0.7 * mSoft) * (striped ? 0.7 : 1.0); vsLean = g.y; }
        if (marks) {
          vec4 c = fgRow(vsRow, vsO + 2), d = fgRow(vsRow, vsO + 3);
          if (c.z > 0.0) { vec2 a = vsArcs(si.localPos.xz - c.xy, c.z, fp, vsS); vsWear = a.x; vsRub = a.y; }
          if (d.z > 0.0) { vec2 a = vsArcs(si.localPos.xz - d.xy, d.z, fp, vsS + 17.0); vsWear = max(vsWear, a.x); vsRub = max(vsRub, a.y); }
          //
          float h1 = vsH(vsS + 3.0), h2 = vsH(vsS + 8.0), h3 = vsH(vsS + 4.0);
          float len = min(vsB.x * 0.8, 1.5 + 2.5 * h3), u = (vsQ.x - (h1 - 0.5) * vsB.x) / len + 0.5;
          if (u > 0.0 && u < 1.0 && h3 > 0.25 && uVmsheenK.x <= 0.0) vsWear = max(vsWear, fgLine(vsQ.y - (h2 - 0.5) * vsB.y - (h1 - 0.5) * 0.5 * u, 0.02 + 0.012 * h2, fp) * sin(u * PI) * 0.8);
        }
        //
        if (share >= 1.0) { tilt = vec2(0.0); grain = 0.0; tone = 1.0 + (tone - 1.0) * (cutN ? 1.0 : 1.6); if (cutN && fin == 2) { mBand = vec2(0.0); occ = 1.0; tone = 1.0; } }
      }
    }
  }
`;
export const LIGHT_HEAD = `
//
float vsSweep(float a, float w) {
  float x = (fract(a / PI + 0.5) - 0.5) * PI / w;
  float body = exp(-pow2(x < 0.0 ? x / 1.5 : x / 0.9));
  float hot = exp(-pow2(x / 0.5)), tail = 1.0 / (1.0 + x * x * 0.8);
  return 1.6 * body + 1.1 * hot + 0.5 * tail * tail;
}
//
float vsStripe(float f, float aa) {
  float t = f + 0.5;
  float v = t * (0.8 + 0.2 * t);
  //
  float e = max(aa, 0.015);
  v = mix(0.5, v, smoothstep(0.0, e, t) * 0.5 + 0.5);
  v = mix(0.5, v, smoothstep(0.0, e, 1.0 - t) * 0.5 + 0.5);
  float seam = 1.0 - 0.15 * fgLine((0.5 - abs(f)) , 0.01, aa);
  return (0.6 + 0.9 * v) * seam;
}
//
float vsRunB(float u) {
  float r = saturate(1.0 + u / 0.7), fall = exp(-pow2(max(u, 0.0) / 0.22));
  return (2.0 * r * r * r * fall + 1.3 * exp(-pow2(u / 0.13))) / 0.98;
}
//
float vsWide(float u) {
  float r = saturate(1.0 + u / 0.85), fall = exp(-pow2(max(u, 0.0) / 0.24));
  float b = r * r * (0.3 + 0.7 * r) * fall;
  return 0.12 + 1.5 * b + 1.5 * exp(-pow2(u / 0.1));
}
//
vec4 vsLaid(float k) {
  int i = int(k) - 100;
  return i < 0 ? vec4(0.0) : i < 3 ? (i == 0 ? uVmsheenU : i == 1 ? uVmsheenV : uVmsheenW) : (i == 3 ? uVmsheenX : i == 4 ? uVmsheenY : uVmsheenZ);
}
//
float vsCut(float f, float aa) {
  float e = max(aa, 0.012);
  return f * smoothstep(0.0, e, 0.5 - abs(f));
}
`;
export const LIGHT_SETUP = `
  float vsMix = 0.0, vsTx = 1.0, vsWk = 0.0, vsHold = 0.0, fig = 1.0; vec3 vsEnv = vec3(0.0);
  if (vsKind > 0.0) {
    float h1 = fract(mSeed * 5.37 + 0.31);
    vec2 par = clamp((gV0 - V).xz, -0.4, 0.4);
    bool gilt = mKind > 0.5 && mKind < 1.5;
    float fl0 = gilt ? uVmsheenG.z : uVmsheenG.y;
    float sh, lvl, gk, bk = uVmsheenB.x, sdir = 1.0;
    bool nr = uVmsheenK.x > 0.0;
    if (vsKind == 3.0 || vsKind == 5.0) {
      vec3 rr = vsOn ? si.objToWorld * vec3(si.localPos.x - vsA.x, 0.0, si.localPos.z - vsA.y) : si.tangent * vsRad.x + si.bitangent * vsRad.y;
      vec2 rd = normalize(rr.xz + 1e-5);
      float turn = (h1 - 0.5) * (mRole == 9 ? 0.6 : 1.0) + uVmsheenE.w + dot(par, gAy) * 0.8;
      vec2 kd = fgRot(normalize(gAx + e.kx * 0.4), turn);
      float an = atan(kd.x * rd.y - kd.y * rd.x, dot(kd, rd)) + (mFin == 5 ? vsR * (nr ? 0.11 : 0.07) : 0.0) + (nr && mRole == 9 ? (vsLean * 0.03 + vsGrain * 0.025) * uVmsheenK.y : vsLean * 0.02 + vsGrain * 0.008);
      float w, k2 = uVmsheenJ.y;
      if (mRole == 9) { vsMix = uVmsheenE.x; w = uVmsheenF.y; lvl = uVmsheenH.y; gk = 0.45; fl0 = max(fl0, nr ? uVmsheenK.z : 0.15); }
      else if (mRole == 4) { vsMix = uVmsheenE.y; w = 0.36; lvl = uVmsheenH.z; gk = 0.7; }
      else if (mRole == 1) { vsMix = uVmsheenE.z; w = 0.45; lvl = uVmsheenI.x; gk = 0.45; }
      else if (mRole == 2 || vsKind == 5.0) { vsMix = uVmsheenF.w; w = 0.42; lvl = uVmsheenI.y; gk = 0.5; fl0 = max(fl0, 0.22); }
      else { vsMix = uVmsheenF.x; w = 0.5; lvl = uVmsheenH.w; gk = 0.4; fl0 = max(fl0, 0.3); }
      if (mRole == 1) an = an * 2.0 + dot(P.xz, gAy) * 0.1;
      float s1 = vsSweep(an, w) * (1.0 + 0.15 * cos(an));
      float s2 = k2 > 0.0 ? vsSweep(an - 1.45, w * 0.4) : 0.0;
      sh = fl0 + (1.0 - fl0) * (s1 + k2 * s2) / (1.66 * w * (1.0 + 0.4 * k2));
    } else {
      vec2 ax = normalize((si.objToWorld * vec3(vsA.z, 0.0, vsA.w)).xz + 1e-5), ay = vec2(-ax.y, ax.x);
      vec2 ka = vec2(dot(gAx, ax), dot(gAx, ay));
      //
      float el = smoothstep(1.15, 1.8, vsB.x / vsB.y);
      vec2 la = vec2(ka.x < 0.0 ? -1.0 : 1.0, (ka.y < 0.0 ? -0.25 : 0.25));
      vec2 dl = normalize(mix(ka, la, gilt ? el * 0.85 : max(el, 0.7)) + 1e-4);
      float ext = max(sqrt(pow2(dl.x * vsB.x) + pow2(dl.y * vsB.y)), 1.2);
      vec2 dw = ax * dl.x + ay * dl.y;
      sdir = dot(V.xz, dw) >= 0.0 ? 1.0 : -1.0;
      //
      float reps = mRole == 8 ? 1.0 : max(1.0, floor(2.0 * ext / (uVmcastN.x > 0.0 ? 18.0 : nr && gilt ? uVmsheenO.x : 14.0) + 0.3));
      float len = 2.0 * ext / reps;
      float x = 0.5 + dot(vsQ, dl) / len + dot(par, dw) * 0.25 + uVmsheenD.x;
      //
      float pull = 0.0;
      if (uVmcastN.x <= 0.0 && reps <= 1.0) {
        vec2 cw = P.xz - (ax * vsQ.x + ay * vsQ.y);
        pull = clamp(dot(gC.xz - cw, dw) / len, -0.5, 0.5) * (gilt ? (nr ? 0.6 : 0.35) : 1.0);
      }
      if (reps > 1.0) x = fract(x + 0.5 * mod(reps + 1.0, 2.0));
      float w = max(mFp / len, 0.008);
      float tot;
      if (gilt) {
        vsMix = mRole == 8 ? uVmsheenI.w : uVmsheenA.y; lvl = mRole == 8 ? uVmsheenI.z : uVmsheenH.x; gk = mRole == 8 ? 0.6 : 1.0;
        float c = mRole == 8 ? 0.62 : clamp(uVmsheenD.z + (h1 - 0.5) * uVmsheenD.y + pull, 0.45, 0.95);
        //
        float u = x - (c - 0.12);
        float r = saturate(1.0 + u / 0.6), fall = exp(-pow2(max(u, 0.0) / 0.18));
        tot = (2.0 * r * r * r * fall + 1.0 * exp(-pow2(u / 0.15))) / 0.88;
        if (nr && vsKind == 1.0) {
          //
          float st = vsBandK * bk, f = vsCut(vsBand * sdir, vsAA);
          vec4 ld = vsLaid(vsB.z);
          float t2;
          if (ld.w > 0.0) {
            //
            float cu = dot(si.localPos.xz, ld.xy) + ld.z + dot(par, ld.xy) * (0.4 / length(ld.xy)) + uVmsheenD.x;
            tot = vsWide(cu); t2 = vsWide(cu + f * uVmsheenO.y * st * ld.w);
            if (ld.w < 1.0) { tot = mix(vsRunB(u), tot, ld.w); t2 = mix(vsRunB(u + f * uVmsheenO.y * st), t2, ld.w); }
          } else { tot = vsRunB(u); t2 = vsRunB(u + f * uVmsheenO.y * 0.6 * st); }
          float live = smoothstep(0.1, 0.6, tot);
          float g = clamp((t2 + 0.5) / (tot + 0.5), 0.8, 1.25) * (1.0 + f * uVmsheenO.z * st);
          g *= 1.0 - 0.35 * st * fgLine(0.5 - abs(vsBand), 0.018, vsAA);
          g *= 1.0 + vsGrain * 0.2 * st * uVmsheenB.y;
          fig = mix(1.0, g, live);
          gk = 0.0; vsBandK = 0.0; vsHold = 1.0;
        }
        //
        if (mRole == 8) { fl0 = uVmsheenG.x; tot = 0.4 + 1.2 * smoothstep(0.0, 1.0, x); }
      } else {
        vsMix = uVmsheenA.z; lvl = uVmsheenG.w; gk = 0.2;
        //
        float u = x - clamp(0.6 + (h1 - 0.5) * uVmsheenD.y + pull * 0.7, 0.38, 0.75), ed = 1.0 - smoothstep(-w, w, u);
        tot = (1.8 * exp(min(u, 0.0) / 0.25) + 3.0 * smoothstep(-0.16, -0.06, u)) * ed / 0.73;
        if (nr && vsB.z > 99.5) {
          //
          vec4 ld = vsLaid(vsB.z);
          float q = fract(dot(si.localPos.xz, ld.xy) + ld.z + dot(par, ld.xy) * 2.4);
          float e2 = max(mFp * 0.13, 0.006);
          float a1 = smoothstep(0.08, 0.66, q) * (1.0 - smoothstep(0.66 - e2, 0.66 + e2, q));
          float a2 = smoothstep(0.78, 0.86, q) * (1.0 - smoothstep(0.94 - e2, 0.94 + e2, q));
          float sw = ld.w;
          tot = mix(tot, (0.1 + 3.0 * a1 * a1 + 3.5 * smoothstep(0.42, 0.62, q) * a1 + 3.5 * a2) * uVmsheenS.w, sw);
          fl0 *= 0.5; vsHold = -sw; lvl = mix(lvl, 0.7, sw);
        }
      }
      sh = fl0 + (1.0 - fl0) * tot;
    }
    float tex = max(1.0 + uVmsheenB.y * gk * 0.45 * vsGrain * (0.7 + 0.5 * saturate(sh * 0.6)), 0.4);
    if (nr) {
      if (mRole == 9) tex = max(1.0 + uVmsheenB.y * 0.24 * uVmsheenK.y * vsGrain * (0.25 + 0.75 * smoothstep(0.2, 1.3, sh)), 0.5);
      else if (vsKind == 2.0) tex = max(1.0 + uVmsheenB.y * 0.35 * vsGrain * (0.3 + 0.7 * smoothstep(0.2, 1.2, sh)), 0.5);
    }
    if (vsBandK > 0.0) tex *= mix(1.0, vsStripe(vsBand * sdir, vsAA), vsBandK * bk);
    float rub = saturate(max(vsRub * 0.7, VSRUB)) * uVmsheenC.y;
    tex = mix(tex, 1.0, rub * 0.4) * (1.0 + 0.12 * rub);
    vsWk = vsWear * uVmsheenC.x;
    float bright = smoothstep(0.8, 1.8, sh);
    if (nr) {
      vsWk = saturate(max(vsWk, VSSCR * uVmsheenK.w));
      vsTx = tex * fig * (1.0 - 0.35 * vsWk * bright);
      vsWk *= (1.0 - bright) * 0.6 * lvl;
    } else {
    vsTx = tex * (1.0 - 0.3 * vsWk * bright);
    vsWk *= (1.0 - bright) * 0.45 * lvl;
    }
    vec3 tint;
    if (gilt) {
      //
      tint = mix(e.cool, e.warm, 0.6);
      tint *= mix(vec3(1.0), vec3(1.06, 0.98, 0.9), (1.0 - smoothstep(0.3, 1.0, sh)) * uVmsheenC.w);
      if (!nr) tint *= mix(vec3(1.0), vec3(0.94, 1.0, 1.35), smoothstep(1.0, 2.6, sh) * uVmsheenC.w);
    } else tint = mix(vec3(0.9, 0.99, 1.14), vec3(1.03, 1.0, 0.96), saturate(sh * 0.5));
    float v = sh * lvl;
    //
    float cap = lvl * (gilt ? (nr && vsKind == 1.0 ? 2.2 : 2.6) : vsKind == 3.0 ? (nr && mRole == 9 ? uVmsheenO.w : 3.4) : 6.0);
    if (v > cap) v = cap + (v - cap) / (1.0 + (v - cap) / cap);
    vsEnv = tint * v;
  }
`;
export const LIGHT_SHAPE = `
  if (vsMix > 0.0) {
    if (vsHold > 0.0) {
      //
      float l = max(luminance(col), 1e-6), kn = max(e.level, 0.05) * uVmsheenT.x;
      float l2 = l > kn ? kn + (l - kn) / (1.0 + (l - kn) / (0.8 * kn)) : l;
      vec3 gd = mix(vec3(1.42, 0.925, 0.52), vec3(1.56, 0.9, 0.26), smoothstep(0.45, 1.1, l2 / kn));
      col = mix(col / l, gd, uVmsheenT.w) * l2;
    }
    col = mix(col, col * vsTx + mF0 * (e.level * vsWk * mGain * gather * uVmcastC.y), vsMix);
  }
`;
export const LIGHT_DECK = (esc, pal) => `
  if (uVmsheenL.x > 0.0 && !vmcastCarried && (mRole <= 4 || mRole == 7 || mRole == 15)) {
    //
    float qe = min(length(P.xz - ${esc}), length(P.xz - ${pal}) + 1.2);
    float keep = (mRole == 2 || mRole == 4) && P.y < 11.45 ? smoothstep(3.0, 5.5, qe) : 1.0;
    float g = 1.0; vec3 tn = vec3(1.0);
    float w = uVmsheenM.w;
    if (mRole == 2) { g = uVmsheenM.x; tn = mix(vec3(1.0), vec3(1.06, 0.98, 0.92), w); }
    else if (mRole == 4) { g = uVmsheenM.y; tn = mix(vec3(1.0), uVmsheenQ.rgb, w); }
    else if (mRole == 3) g = uVmsheenM.z * (mZone > 1.5 ? uVmsheenQ.w : mZone > 0.5 ? uVmsheenN.w : 1.0);
    else if (mRole == 1) g = uVmsheenN.x;
    else g = uVmsheenP.x;
    //
    if (uVmsheenL.y > 0.0) {
      vec4 cp4 = uViewProj * vec4(P, 1.0); vec2 nd = cp4.xy / cp4.w;
      float away = 1.0 - smoothstep(0.25, 0.95, length((nd - vec2(-0.75, -0.55)) * vec2(1.0, 1.3)));
      float up = mRole == 2 ? 0.4 : mRole == 1 ? 0.5 : mRole == 3 ? 0.75 : 1.0;
      g *= (1.0 + uVmsheenL.y * away * up) * mix(uVmsheenN.z, 1.0, away);
      g *= mix(1.0, 1.0 / max(sunlit, 0.3), uVmsheenL.z * up * (mRole == 2 ? 0.0 : 1.0));
    }
    float k = uVmsheenL.x * keep;
    g = mix(1.0, g, k);
    float rel = luminance(col) / max(e.level, 0.05);
    //
    if (g > 1.0) g = 1.0 + (g - 1.0) * mix(0.5, 1.0, smoothstep(0.05, 0.4, rel)) * mix(1.0, 0.3, smoothstep(1.5, 6.0, rel));
    col *= g * mix(vec3(1.0), tn, k);
  }
  if (uVmsheenL.x > 0.0 && mRole == 9) col *= mix(1.0, uVmsheenP.y, uVmsheenL.x);
  if (uVmsheenL.x > 0.0 && uVmsheenL.w > 0.0) lifted = mix(lifted, 1.0, uVmsheenL.w * uVmsheenL.x * (mRole == 2 ? 0.4 : 1.0));
`;
