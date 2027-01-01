export default `
#ifdef WM_XM_JEWEL_AUTO
uniform vec4 uXmAuto;   //

// profile length from the bottom hole edge to the outer edge of the flat top (movement holeJewel)
float xmHoleTopV(float R, float rh, float t) {
  float d = R - rh;
  return length(vec2(0.25 * d, 0.15 * t)) + (0.75 * d - 0.02) + 0.02828 + (t - 0.05) + 0.04243;
}
// profile length from the bottom centre to the outer edge of the flat top (movement capJewel)
float xmCapTopV(float R, float t) {
  return (R - 0.03) + 0.004 + 0.04243 + (t - 0.06) + 0.04243;
}
//
float xmEllipseQ(float a, float b) {
  float h = (a - b) * (a - b) / max((a + b) * (a + b), 1e-8);
  return 0.25 * WM_PI * (a + b) * (1.0 + 3.0 * h / (10.0 + sqrt(4.0 - 3.0 * h)));
}

bool xmAutoOk = false;
vec3 xmAutoL = vec3(0.0);   // fragment position in jewel-local space

// returns true when the fragment belongs to a lathe jewel; fills the xmA* shape globals and the local frame
bool xmAutoJewel(WmInput i) {
  vec2 q = i.uv2;
  vec2 qx = dFdx(q), qy = dFdy(q);
  vec2 ux = dFdx(i.uv), uy = dFdy(i.uv);
  vec3 px = dFdx(i.Pobj), py = dFdy(i.Pobj);
  if (i.hasUv2 < 0.5 || i.hasUv < 0.5) return false;
  float r = length(q);
  //
  vec2 ex = vec2(px.x, -px.z) - qx, ey = vec2(py.x, -py.z) - qy;
  float pl = length(px) + length(py);
  if (length(ex) + length(ey) > 0.05 * pl + 1e-6) return false;
  float v = i.uv.y;
  vec3 n = i.Nobj;
  vec2 rd = q / max(r, 1e-5);
  float nr = dot(vec2(n.x, -n.z), rd);   //
  float ny = n.y;
  float y = i.Pobj.y;
  bool flatTop = ny > 0.985;
  bool sink = ny > 0.05 && nr < -0.05;
  bool outer = nr > 0.05 && ny > -0.2;
  if (!(flatTop || sink || outer)) return false;

  //
  float tBack = -1.0;
#ifdef WM_HAS_XMIT_EXT
  {
    vec2 suv;
    vec3 nb; float vb;
    if (wmXmProject(i.P, suv) && wmXmBackFace(suv, nb, vb)) {
      vec3 B = wmXmUnproject(suv, vb);
      vec3 up = normalize(i.objToWorld * vec3(0.0, 1.0, 0.0));
      tBack = dot(i.P - B, up) / max(length(i.objToWorld[0]), 1e-5);
    }
  }
#endif

  //
  float ang = atan(q.y, q.x);
  if (ang < 0.0) ang += WM_TAU;
  bool angOk = ang > 0.3 && r > 1e-3 && i.uv.x > 1e-4;
  float Ra = angOk ? i.uv.x / ang : -1.0;
  if (Ra < 0.15 || Ra > 1.5 || r > Ra * 1.03) { Ra = -1.0; angOk = false; }

  // ---- classify cap vs hole jewel
  float S = v + r;
  bool cap = false;
  if (flatTop) {
    if (tBack > 0.05 && tBack < 0.6) cap = tBack < 0.235;
    else if (angOk) cap = r < 0.5 * Ra || abs(S - (xmCapTopV(Ra, 0.16) + Ra - 0.03)) < abs(S - (xmHoleTopV(Ra, 0.22 * Ra, 0.3) + Ra - 0.03));
    else cap = r < 0.2;
  } else if (outer && tBack > 0.05 && tBack < 0.6) cap = false;

  float R, t, top, rh = 0.0;
  if (cap) {
    t = 0.16;
    //
    R = (S - (xmCapTopV(0.0, t) - 0.03)) / (xmCapTopV(1.0, t) - xmCapTopV(0.0, t) + 1.0);
    top = y;
  } else {
    t = uXmAuto.w;
    if (flatTop && tBack > 0.25 && tBack < 0.4) t = tBack;
    if (angOk) R = Ra;
    else if (flatTop) {
      //
      float s0 = xmHoleTopV(0.0, 0.0, t) - 0.03, s1 = xmHoleTopV(1.0, 0.22, t) + 1.0 - 0.03;
      R = (S - s0) / (s1 - s0);
    } else if (outer) R = r + (ny > 0.3 ? 0.015 : 0.0);
    else {
      //
      float lo = max(r / 0.55, 0.15), hi = 1.5;
      for (int k = 0; k < 12; k++) {
        float Rm = 0.5 * (lo + hi);
        float rhm = 0.22 * Rm, rS = 0.55 * Rm, dep = 0.45 * t;
        float a = rS - rhm;
        float c = clamp((r - rhm) / a, 0.0, 1.0);
        float vm = xmHoleTopV(Rm, rhm, t) + (Rm - 0.03 - rS) + xmEllipseQ(a, dep) * acos(c) / (0.5 * WM_PI);
        if (vm < v) lo = Rm; else hi = Rm;
      }
      R = 0.5 * (lo + hi);
    }
    if (R < 0.15 || R > 1.5) return false;
    if (flatTop) {
      top = y;
      float St = S - (R - 0.03);
      rh = clamp(R - (St - t), 0.03, 0.45 * R);
      for (int k = 0; k < 3; k++) rh = clamp(rh + (xmHoleTopV(R, rh, t) - St), 0.03, 0.45 * R);
    } else if (sink) {
      float rS = 0.55 * R, dep = 0.45 * t;
      rh = 0.22 * R;
      for (int k = 0; k < 4; k++) {
        float a = max(rS - rh, 1e-3);
        float c = clamp((r - rh) / a, 0.0, 1.0);
        float vRim = xmHoleTopV(R, rh, t) + (R - 0.03 - rS);
        float vHere = vRim + xmEllipseQ(a, dep) * acos(c) / (0.5 * WM_PI);
        rh = clamp(rh + (vHere - v) * 0.8, 0.03, max(min(0.45 * R, r - 0.002), 0.03));
      }
      float a = max(rS - rh, 1e-3);
      float c = clamp((r - rh) / a, 0.0, 1.0);
      top = y + dep * sqrt(max(1.0 - c * c, 0.0));
    } else {
      rh = 0.22 * R;
      float vc = xmHoleTopV(R, rh, t);
      top = y + max(vc - v - 0.04243, 0.0) + max(r - (R - 0.03), 0.0);
      top = max(top, y);
    }
  }
  if (R < 0.15 || R > 1.5 || r > R * 1.05) return false;

  // ---- shape globals, jewel-local with top at 0
  float bot = -t;
  xmAJ0 = vec4(R, rh, 0.0, bot);
  if (cap) {
    xmAJ1 = vec4(0.03, 0.03, 0.0, 0.0);
    xmAJ2 = vec4(0.0);
    xmAJ3 = vec4(0.0, 0.0, 0.0, 1.47);
  } else {
    float rS = max(0.55 * R, rh * 1.5), dep = 0.45 * t;
    float sc = (rS * rS - rh * rh - dep * dep) / (2.0 * dep);
    float sR = length(vec2(rS, sc));
    xmAJ1 = vec4(0.03, 0.02, rS, dep);
    xmAJ2 = vec4(sc, sR, 0.0, 0.0);
    xmAJ3 = vec4(0.15 * t, rh + (R - rh) * 0.25, uXmAuto.x, 1.47);
  }
  //
  vec3 rhodium = vec3(0.78, 0.785, 0.79), gold = vec3(1.0, 0.766, 0.336), steel = vec3(0.562, 0.565, 0.578);
  if (cap) {
    xmAS0 = vec4(R, -0.02, bot, R * 0.7);
    xmAS1 = vec4(bot - 0.12, R + 0.1, 0.0, 2.0);
    xmAS2 = vec4(0.06, bot - 0.01, 0.2, 0.0);
    float bw = 0.1, rb = R * 0.7;
    float bR = (rb * rb + bw * bw) / (2.0 * bw);
    xmAS3 = vec4(bot - 0.12 - bw + bR, bR, 0.0, 0.0);
    xmASMetal = mix(rhodium, gold, 0.5);
  } else {
    xmAS0 = vec4(R, 0.0, bot, R * 0.62);
    xmAS1 = vec4(bot - 0.9, R + 0.38, 0.2, 1.0);
    xmAS2 = vec4(rh * 0.85, -0.06, 0.2, 0.0);
    xmAS3 = vec4(0.0);
    xmASMetal = mix(rhodium, gold, uXmAuto.y);
  }
  xmASFloor = steel * (1.0 - uXmAuto.z);
  xmASPivot = steel;

  //
  mat3 o2w = i.objToWorld;
  float sc = length(o2w[0]);
  xmL2W = o2w / sc;
  xmScale = sc;
  vec3 cObj = vec3(i.Pobj.x - q.x, top, i.Pobj.z + q.y);
  xmOriginW = i.P + o2w * (cObj - i.Pobj);
  xmAutoL = vec3(q.x, y - top, -q.y);
  return true;
}
#endif
`;
