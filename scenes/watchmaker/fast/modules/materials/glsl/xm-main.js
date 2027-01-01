export default `
uniform vec4 uXmFrame;    //
uniform vec4 uXmMicro;    //
uniform vec4 uXmMicro2;   //
uniform vec4 uXmMask;     //
uniform vec4 uXmShell;    //
uniform vec4 uXmEmit;     //
uniform vec4 uXmPool;     //
uniform sampler2D tXmMicro0;  //
uniform sampler2D tXmMicro1;  //
uniform sampler2D tXmMicro2;  //

//
vec3 xmN;          //
float xmRough;
float xmBaseRough;
float xmDust;
float xmSmudge;
float xmAlpha2;
vec3 xmPobj;

//
void xmSetupFrame(WmInput i) {
  mat3 o2w = i.objToWorld;
  float sc = length(o2w[0]);
  mat3 R = o2w / sc;
  //
  mat3 A = uXmFrame.w > 0.5 ? mat3(1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, -1.0, 0.0) : mat3(1.0);
#ifdef WM_XM_BOX
  float cr = cos(uXmJ5.x), sr = sin(uXmJ5.x);
  A = A * mat3(cr, 0.0, -sr, 0.0, 1.0, 0.0, sr, 0.0, cr);
#endif
  xmL2W = R * A;
  xmScale = sc;
  xmOriginW = i.P + o2w * (uXmFrame.xyz - i.Pobj);
}
vec3 xmToL(vec3 Pw) { return transpose(xmL2W) * (Pw - xmOriginW) / xmScale; }
vec3 xmDirL(vec3 dw) { return transpose(xmL2W) * dw; }

//
vec3 xmTriW(vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z); }

void xmMicro(WmInput i, out float smudge, out float dust, out float scr, out vec3 nOff, out float rbreak) {
  smudge = 0.0; dust = 0.0; scr = 0.0; nOff = vec3(0.0); rbreak = 0.5;
  float any = uXmMicro.x + uXmMicro.y + uXmMicro.z + uXmMicro.w + uXmMask.x + uXmMask.y;
  if (any <= 0.0) return;
  vec3 w = xmTriW(i.Nobj);
  vec3 p = i.Pobj * uXmMicro2.x + uXmMicro2.w * 0.173;
  vec4 a = texture(tXmMicro0, p.zy) * w.x + texture(tXmMicro0, p.xz) * w.y + texture(tXmMicro0, p.xy) * w.z;
  vec4 b = texture(tXmMicro2, p.zy) * w.x + texture(tXmMicro2, p.xz) * w.y + texture(tXmMicro2, p.xy) * w.z;
  vec4 c = texture(tXmMicro1, p.xz);
  float sm = a.b * uXmMicro.x + b.r * uXmMicro.z;
  sm += a.b * i.mask.r * uXmMask.x + b.r * i.mask.r * uXmMask.x * 0.7;
  smudge = wmSat(sm);
  float up = wmSat(dot(i.N, vec3(0.0, 1.0, 0.0)) * 0.7 + 0.5);
  dust = wmSat((a.a + b.a * 0.6) * (uXmMicro.y + i.mask.b * uXmMask.y) * up);
  scr = a.r * uXmMicro.w;
  vec3 tn = c.xyz * 2.0 - 1.0;
  nOff = vec3(tn.x, 0.0, tn.y) * (scr + smudge * 0.2);
  rbreak = c.a;
}

//
vec3 xmWave(vec3 p, float s) {
  vec3 q = p * s;
  return vec3(sin(q.y * 1.3 + sin(q.z * 0.7 + q.x * 0.4) * 1.7) + 0.5 * sin(q.x * 2.3 + q.y * 0.9),
              sin(q.z * 1.1 + sin(q.x * 0.8) * 1.3) * 0.7,
              sin(q.x * 1.2 + sin(q.y * 0.6 + q.z * 0.5) * 1.9) + 0.5 * sin(q.z * 2.1 - q.y * 1.4)) * 0.5;
}

//
WmSurface wmMaterial(WmInput i) {
  WmSurface s = wmSurfaceDefault(i);
  float smudge, dust, scr, rbreak; vec3 nOff;
  xmMicro(i, smudge, dust, scr, nOff, rbreak);
  vec3 N = i.N;
  if (uXmMicro2.y > 0.0) {
    vec3 wv = xmWave(i.Pobj + uXmMicro2.w, uXmMicro2.z);
    N = normalize(N + (wv - N * dot(wv, N)) * uXmMicro2.y);
  }
#ifdef WM_XM_SHELL
  N = normalize(N + nOff * 0.03);
#else
  N = normalize(N + nOff * 0.15);
#endif
#if defined(WM_XM_JEWEL) && !defined(WM_XM_JEWEL_AUTO)
  // faint concentric polish marks on jewel tops
  if (uXmMicro.w > 0.0) {
    xmSetupFrame(i);
    vec3 pl = xmToL(i.P);
    float r = length(pl.xz);
    float fp = max(fwidth(r), 1e-5);
    float rings = wmFilteredSin(r * 900.0, fp * 900.0) * 0.5 + wmFilteredSin(r * 2300.0 + 1.3, fp * 2300.0) * 0.3;
    vec3 radW = xmDirW(normalize(vec3(pl.x, 0.0, pl.z) + 1e-6));
    N = normalize(N + radW * rings * 0.004 * uXmMicro.w);
  }
#endif
  xmN = N;
  xmRough = clamp(uXmSurf.y + smudge * 0.22 + scr * 0.10 + dust * 0.5, 0.0, 1.0);
  xmBaseRough = clamp(uXmSurf.y + scr * 0.05 + dust * 0.3, 0.0, 1.0);
  xmDust = dust; xmSmudge = smudge;
  xmPobj = i.Pobj;

  s.N = N;
  s.roughness = xmRough;
  s.metallic = 0.0;
  s.ior = uXmSurf.x;
  s.f0 = wmIorToF0(uXmSurf.x);
  //
  s.specOcclusion = 0.0;
  s.transmission = 1.0 - dust * 0.85;
  s.baseColor = vec3(0.55, 0.52, 0.48);
  s.thickness = uXmVol.x;
  s.absorb = uXmAbs.rgb;
  s.dispersion = uXmPath.y;
  s.emissive = vec3(0.0);
  return s;
}

//
float xmBlurFromRough(float r, float ior) {
  //
  float a = r * r;
  return a * clamp(1.0 - 1.0 / ior, 0.0, 1.0) * 2.5 + 0.002;
}

vec3 xmDispIor(float ior, float spread) { return vec3(ior - spread * 0.5, ior, ior + spread * 0.5); }

//
void wmTransmit(WmSurface s, WmInput i, inout WmLighting Lo) {
  vec3 V = i.V;
  vec3 N = normalize(s.N);
  float ior = uXmSurf.x;
  float NoV = max(dot(N, V), 1e-4);
  float alpha2 = s.alpha2;
  float rough = s.roughness;
  //
  float blur = xmBlurFromRough(min(rough, xmBaseRough), ior);
  xmHaze = wmSat(xmSmudge * 0.6);
  vec3 Fv;
  vec3 outT = vec3(0.0);
  vec3 outS = vec3(0.0);
  float keep = 1.0 - xmDust * 0.85;

#if defined(WM_XM_SHELL)
  //
  float F1 = wmF_Dielectric(NoV, ior);
  vec3 F1c = xmSurfF(NoV, ior);
  float cosT = sqrt(max(1.0 - (1.0 - NoV * NoV) / (ior * ior), 0.0));
  float wall = uXmShell.x;
  vec3 tau = exp(-uXmAbs.rgb * wall / max(cosT, 0.2));
  vec3 Fi = vec3(F1);
  //
  vec3 den = 1.0 - Fi * Fi * tau * tau;
  vec3 Rtot = F1c + (1.0 - F1c) * (1.0 - Fi) * Fi * tau * tau / den * uXmShell.z;
  vec3 Ttot = (1.0 - F1c) * (1.0 - Fi) * tau / den;
  //
  vec3 Ftmp;
  vec3 specOuter = xmSpecular(i.P, N, V, rough, alpha2, ior, 1.0, vec3(0.0), Ftmp);
  vec3 R = reflect(-V, N);
  vec3 echo = wmEnvSpecular(R, sqrt(sqrt(wmSq(rough * rough) + alpha2)) + 0.02) * max(Rtot - F1c, vec3(0.0));
  outS = specOuter + echo;
  //
  //
  //
  vec3 dIn;
  xmRefract(-V, N, 1.0 / ior, dIn);
  vec3 Pe = i.P + dIn * (wall / max(cosT, 0.2));
  vec3 wedge = vec3(0.0);
  if (uXmMicro2.y > 0.0) {
    vec3 wv = xmWave(i.Pobj * 1.7 + 11.3 + uXmMicro2.w, uXmMicro2.z);
    wedge = (wv - N * dot(wv, N)) * uXmMicro2.y * (ior - 1.0);
  }
  vec3 dT = normalize(-V + ((dIn + V) * 0.04 + wedge) * uXmShell.y);
  float tH, conf;
  vec3 bg = xmBackground(Pe, dT, blur, uXmTrace.y, tH, conf);
  outT = bg * Ttot;
  if (uXmTrace.w > 1.5) { outT = uXmTrace.w > 2.5 ? vec3(conf, tH / 100.0, 0.0) : bg; outS = vec3(0.0); }
  //
  outT += xmSmudge * 0.04 * wmEnvDiffuse(N) ;
#elif defined(WM_XM_POOL)
  //
  vec3 spec = xmSpecular(i.P, N, V, rough, alpha2, ior, 1.0, vec3(0.0), Fv);
  outS = spec;
  vec3 d;
  xmRefract(-V, N, 1.0 / ior, d);
  float tH, conf;
  vec3 bg = xmBackground(i.P, d, blur, uXmPool.x / max(-d.y, 0.2), tH, conf);
  float L = conf > 0.0 ? tH : uXmPool.x / max(dot(d, -N), 0.2);
  L = min(L, uXmPool.x * 4.0);
  vec3 T = xmTransmit(L);
  //
  vec3 Tl = xmTransmit(L * 0.6 * uXmPool.z);
  outT = bg * T * Tl * (1.0 - Fv);
#else
  //
  vec3 spec = xmSpecular(i.P, N, V, rough, alpha2, ior, 1.0, vec3(0.0), Fv);
  outS = spec;
  vec3 thr = (1.0 - Fv) * keep;
  vec3 dW;
  xmRefract(-V, N, 1.0 / ior, dW);
  float disp = uXmPath.z > 0.5 ? uXmPath.y : 0.0;

#if defined(WM_XM_JEWEL_AUTO)
  if (xmAutoJewel(i)) {
  vec3 oL = xmAutoL;
  vec3 dL = xmDirL(dW);
  vec3 nL = xmDirL(N);
  //
  oL -= nL * XM_EPS * 4.0;
#ifdef WM_XM_JEWEL
  //
  if (uXmJ3.z > 0.0) {
    float r = length(oL.xz);
    float yOil = uXmJ0.z - uXmJ1.w * (1.0 - uXmJ3.z);
    if (r < uXmJ1.z && oL.y < yOil && length(oL - vec3(0.0, uXmJ2.x, 0.0)) < uXmJ2.y + 0.01) {
      vec2 rad = oL.xz / max(r, 1e-5);
      float rMid = 0.5 * (uXmJ0.y + uXmJ1.z);
      float tilt = clamp((r - rMid) / max(uXmJ1.z - uXmJ0.y, 1e-4), -1.0, 1.0) * 0.35;
      vec3 nM = normalize(vec3(-rad.x * tilt, 1.0, -rad.y * tilt));
      vec3 nMW = xmDirW(nM);
      vec3 Fo;
      vec3 specO = xmSpecular(i.P, nMW, V, 0.02, alpha2, uXmJ3.w, 1.0, vec3(0.0), Fo);
      vec3 dO;
      xmRefract(-V, nMW, 1.0 / uXmJ3.w, dO);
      vec3 dOL = xmDirL(dO);
      //
      float cO = max(dot(-dOL, nL), 1e-3);
      float F2 = wmF_Dielectric(cO, ior / uXmJ3.w);
      vec3 d2;
      xmRefract(dOL, nL, uXmJ3.w / ior, d2);
      outS = specO + (1.0 - Fo) * F2 * wmEnvSpecular(xmDirW(reflect(dOL, nL)), 0.05) * 0.5;
      thr = (1.0 - Fo) * (1.0 - F2) * keep;
      dL = d2;
    }
  }
#endif
  if (uXmPath.z > 2.5) {
    vec3 io = xmDispIor(ior, uXmPath.y);
    vec3 r3;
    for (int c = 0; c < 3; c++) {
      vec3 dc; xmRefract(-V, N, 1.0 / io[c], dc);
      vec3 res = xmTraceInside(oL, xmDirL(dc), io[c], thr, blur, uXmTrace.y, 0.0);
      r3[c] = res[c];
    }
    outT = r3;
  } else {
    outT = xmTraceInside(oL, dL, ior, thr, blur, uXmTrace.y, disp);
  }
  //
  if (uXmAbs2.w > 0.0) outT += uXmAbs2.w * (1.0 - xmTransmit(0.5).g) * vec3(1.0, 0.0, 0.02) * wmEnvDiffuse(N) * thr;
  } else
  //
  {
    vec3 P = i.P;
    vec3 d = dW;
    vec3 th = thr;
    float L = 0.0;
    vec3 Pe, Ne; float Ls;
    xmVolumeExit(P, N, d, uXmVol.x, Pe, Ne, Ls);
    vec3 nEntry = N;
    for (int b = 0; b < 3; b++) {
      if (b >= int(uXmPath.x + 0.5)) break;
      L += Ls;
      float F = wmF_Dielectric(clamp(dot(d, Ne), 0.0, 1.0), 1.0 / ior);
      vec3 dOut;
      bool ok = xmRefract(d, -Ne, ior, dOut);
      if (!ok) F = 1.0;
      if (ok) {
        float tH, conf;
        vec3 bg;
        if (disp > 0.0 && b == 0) {
          vec3 dR, dB;
          xmRefract(d, -Ne, ior - disp * 0.5, dR);
          xmRefract(d, -Ne, ior + disp * 0.5, dB);
          bg.r = xmBackground(Pe, dR, blur, uXmTrace.y, tH, conf).r;
          bg.g = xmBackground(Pe, dOut, blur, uXmTrace.y, tH, conf).g;
          bg.b = xmBackground(Pe, dB, blur, uXmTrace.y, tH, conf).b;
        } else bg = xmBackground(Pe, dOut, blur, uXmTrace.y, tH, conf);
        bg += xmTransmittedLights(Pe, dOut, blur);
        outT += th * (1.0 - F) * xmTransmit(L) * bg;
      }
      th *= F * (b == 0 ? 1.0 : uXmVol.z);
      if (max(th.r, max(th.g, th.b)) < 0.01) break;
      //
      d = reflect(d, -Ne);
      vec3 nBack = (b % 2 == 0) ? nEntry : -nEntry;
      float c = max(dot(d, nBack), 0.15);
      Ls = uXmVol.x / c;
      if (b % 2 == 1) Ls = uXmVol.x / c;
      P = Pe;
      Pe = P + d * Ls;
      Ne = nBack;
    }
    outT += th * xmTransmit(L) * wmEnvSpecular(d, 0.3) * 0.5;
  }
#elif defined(WM_XM_JEWEL) || defined(WM_XM_BOX)
  xmSetupFrame(i);
  vec3 oL = xmToL(i.P);
  vec3 dL = xmDirL(dW);
  vec3 nL = xmDirL(N);
  //
  oL -= nL * XM_EPS * 4.0;
#ifdef WM_XM_JEWEL
  //
  if (uXmJ3.z > 0.0) {
    float r = length(oL.xz);
    float yOil = uXmJ0.z - uXmJ1.w * (1.0 - uXmJ3.z);
    if (r < uXmJ1.z && oL.y < yOil && length(oL - vec3(0.0, uXmJ2.x, 0.0)) < uXmJ2.y + 0.01) {
      vec2 rad = oL.xz / max(r, 1e-5);
      float rMid = 0.5 * (uXmJ0.y + uXmJ1.z);
      float tilt = clamp((r - rMid) / max(uXmJ1.z - uXmJ0.y, 1e-4), -1.0, 1.0) * 0.35;
      vec3 nM = normalize(vec3(-rad.x * tilt, 1.0, -rad.y * tilt));
      vec3 nMW = xmDirW(nM);
      vec3 Fo;
      vec3 specO = xmSpecular(i.P, nMW, V, 0.02, alpha2, uXmJ3.w, 1.0, vec3(0.0), Fo);
      vec3 dO;
      xmRefract(-V, nMW, 1.0 / uXmJ3.w, dO);
      vec3 dOL = xmDirL(dO);
      //
      float cO = max(dot(-dOL, nL), 1e-3);
      float F2 = wmF_Dielectric(cO, ior / uXmJ3.w);
      vec3 d2;
      xmRefract(dOL, nL, uXmJ3.w / ior, d2);
      outS = specO + (1.0 - Fo) * F2 * wmEnvSpecular(xmDirW(reflect(dOL, nL)), 0.05) * 0.5;
      thr = (1.0 - Fo) * (1.0 - F2) * keep;
      dL = d2;
    }
  }
#endif
  if (uXmPath.z > 2.5) {
    vec3 io = xmDispIor(ior, uXmPath.y);
    vec3 r3;
    for (int c = 0; c < 3; c++) {
      vec3 dc; xmRefract(-V, N, 1.0 / io[c], dc);
      vec3 res = xmTraceInside(oL, xmDirL(dc), io[c], thr, blur, uXmTrace.y, 0.0);
      r3[c] = res[c];
    }
    outT = r3;
  } else {
    outT = xmTraceInside(oL, dL, ior, thr, blur, uXmTrace.y, disp);
  }
  //
  if (uXmAbs2.w > 0.0) outT += uXmAbs2.w * (1.0 - xmTransmit(0.5).g) * vec3(1.0, 0.0, 0.02) * wmEnvDiffuse(N) * thr;
#elif defined(WM_XM_LENS)
  xmSetupFrame(i);
  vec3 oL = xmToL(i.P);
  vec3 nL = xmDirL(N);
  oL -= nL * 1e-3;
  int nT = disp > 0.0 ? 3 : 1;
  vec3 io = xmDispIor(ior, disp);
  for (int c = 0; c < 3; c++) {
    if (c >= nT) break;
    float ic = nT == 3 ? io[c] : ior;
    vec3 dc; xmRefract(-V, N, 1.0 / ic, dc);
    vec3 o = oL, d = xmDirL(dc);
    vec3 th = thr; vec3 acc = vec3(0.0); float L = 0.0;
    for (int b = 0; b < 3; b++) {
      XmHit h = xmLensExit(o, d);
      if (h.id == 0) { acc += th * xmTransmit(L) * xmOutside(o, d, blur, uXmTrace.y); th = vec3(0.0); break; }
      o += d * h.t; L += h.t;
      float F = wmF_Dielectric(clamp(dot(d, h.n), 0.0, 1.0), 1.0 / ic);
      vec3 dOut;
      bool okL = F < 1.0 && xmRefract(d, -h.n, ic, dOut);
      vec3 Fx = vec3(F);
      if (okL && uXmSurf.z > 0.0 && h.id != 3) {
        //
        Fx = mix(Fx, xmARCoat(clamp(dot(dOut, h.n), 0.0, 1.0), ic, uXmSurf2.x, uXmSurf.w), uXmSurf.z);
      }
      if (okL) {
        float tH, conf;
        vec3 bg = xmBackground(xmToW(o), xmDirW(dOut), blur, uXmTrace.y, tH, conf);
        bg += xmTransmittedLights(xmToW(o), xmDirW(dOut), blur);
        if (uXmTrace.w > 1.5 && b == 0) { acc = uXmTrace.w > 2.5 ? vec3(conf, tH / 50.0, L / 10.0) : vec3(fract(tH * 0.25), conf, b); th = vec3(0.0); outS = vec3(0.0); break; }
        acc += th * (1.0 - Fx) * xmTransmit(L) * bg;
      }
      th *= Fx;
      if (max(th.x, max(th.y, th.z)) < 0.01) break;
      d = reflect(d, -h.n);
      o += d * 1e-3;
    }
    if (nT == 3) outT[c] = acc[c]; else outT = acc;
  }
#else
  //
  {
    vec3 P = i.P;
    vec3 d = dW;
    vec3 th = thr;
    float L = 0.0;
    vec3 Pe, Ne; float Ls;
    xmVolumeExit(P, N, d, uXmVol.x, Pe, Ne, Ls);
    vec3 nEntry = N;
    for (int b = 0; b < 3; b++) {
      if (b >= int(uXmPath.x + 0.5)) break;
      L += Ls;
      float F = wmF_Dielectric(clamp(dot(d, Ne), 0.0, 1.0), 1.0 / ior);
      vec3 dOut;
      bool ok = xmRefract(d, -Ne, ior, dOut);
      if (!ok) F = 1.0;
      if (ok) {
        float tH, conf;
        vec3 bg;
        if (disp > 0.0 && b == 0) {
          vec3 dR, dB;
          xmRefract(d, -Ne, ior - disp * 0.5, dR);
          xmRefract(d, -Ne, ior + disp * 0.5, dB);
          bg.r = xmBackground(Pe, dR, blur, uXmTrace.y, tH, conf).r;
          bg.g = xmBackground(Pe, dOut, blur, uXmTrace.y, tH, conf).g;
          bg.b = xmBackground(Pe, dB, blur, uXmTrace.y, tH, conf).b;
        } else bg = xmBackground(Pe, dOut, blur, uXmTrace.y, tH, conf);
        bg += xmTransmittedLights(Pe, dOut, blur);
        outT += th * (1.0 - F) * xmTransmit(L) * bg;
      }
      th *= F * (b == 0 ? 1.0 : uXmVol.z);
      if (max(th.r, max(th.g, th.b)) < 0.01) break;
      //
      d = reflect(d, -Ne);
      vec3 nBack = (b % 2 == 0) ? nEntry : -nEntry;
      float c = max(dot(d, nBack), 0.15);
      Ls = uXmVol.x / c;
      if (b % 2 == 1) Ls = uXmVol.x / c;
      P = Pe;
      Pe = P + d * Ls;
      Ne = nBack;
    }
    outT += th * xmTransmit(L) * wmEnvSpecular(d, 0.3) * 0.5;
  }
#endif
#endif
  //
  if (uXmEmit.r + uXmEmit.g + uXmEmit.b > 0.0) {
    //
    float rim = uXmEmit.w > 0.5 ? mix(1.0, 2.5, pow(1.0 - NoV, 3.0)) : mix(0.55, 1.25, NoV * NoV);
    outT += uXmEmit.rgb * rim * keep;
  }
  Lo.specular += outS * keep + outS * 0.0;
  Lo.transmission += outT * (1.0 - xmDust * 0.7);
}
`;
