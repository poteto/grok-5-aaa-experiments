export default `
//
//
XmHit xmLensExit(vec3 o, vec3 d) {
  XmHit h; h.t = XM_BIG; h.n = vec3(0.0, 1.0, 0.0); h.id = 0;
  float t0, t1;
  float r = uXmJ4.x;
  //
  if (uXmJ4.y < 1e5) {
    if (xmSphere(o, d, vec3(0.0, uXmJ5.x, 0.0), uXmJ4.y, t0, t1) == 2) {
      vec3 p = o + d * t1;
      if (p.y > uXmJ5.x && length(p.xz) <= r + 1e-3) xmTry(h, t1, normalize(p - vec3(0.0, uXmJ5.x, 0.0)), 1, d);
    }
  } else if (d.y > 1e-7) {
    float t = (uXmJ5.z - o.y) / d.y; xmTry(h, t, vec3(0.0, 1.0, 0.0), 1, d);
  }
  if (uXmJ4.z < 1e5) {
    if (xmSphere(o, d, vec3(0.0, uXmJ5.y, 0.0), uXmJ4.z, t0, t1) == 2) {
      vec3 p = o + d * t1;
      if (p.y < uXmJ5.y && length(p.xz) <= r + 1e-3) xmTry(h, t1, normalize(p - vec3(0.0, uXmJ5.y, 0.0)), 2, d);
    }
  } else if (d.y < -1e-7) {
    float t = (uXmJ5.w - o.y) / d.y; xmTry(h, t, vec3(0.0, -1.0, 0.0), 2, d);
  }
  if (xmCyl(o, d, r, t0, t1) == 2) {
    vec3 p = o + d * t1;
    xmTry(h, t1, normalize(vec3(p.x, 0.0, p.z)), 3, d);
  }
  return h;
}

//
uniform vec4 uXmVol;   //

#ifdef WM_HAS_XMIT_EXT
//
bool xmBackExit(vec3 P, vec3 d, float tGuess, out float tExit, out vec3 nOut) {
  tExit = tGuess; nOut = -d;
  vec2 uv;
  if (!wmXmProject(P, uv)) return false;
  vec3 nB; float vdB;
  if (!wmXmBackFace(uv, nB, vdB)) return false;
  float vd0 = wmXmViewDepth(P);
  float vdd = wmXmViewDepth(P + d) - vd0;
  //
  vec3 B = wmXmUnproject(uv, vdB);
  float t = tGuess;
  for (int i = 0; i < 4; i++) {
    float dn = dot(d, nB);
    if (abs(dn) > 1e-3) {
      float tp = dot(B - P, nB) / dn;
      if (tp > 0.0) t = tp;
    }
    vec2 uv2;
    if (!wmXmProject(P + d * t, uv2)) break;
    vec3 n2; float vd2;
    if (!wmXmBackFace(uv2, n2, vd2)) break;
    //
    if (abs(vd2 - vdB) > max(tGuess, 1.0) * 2.0) break;
    nB = n2; vdB = vd2; B = wmXmUnproject(uv2, vd2);
  }
  tExit = clamp(t, 1e-3, tGuess * 8.0 + 1.0);
  nOut = normalize(nB);
  if (dot(nOut, d) < 0.0) nOut = -nOut;
  return true;
}
#endif

//
//
void xmVolumeExit(vec3 P, vec3 N, vec3 d, float thick, out vec3 Pexit, out vec3 Nexit, out float L) {
  //
  float c = max(dot(d, -N), 0.15);
  L = thick / c;
  Nexit = -N;
#ifdef WM_HAS_XMIT_EXT
  if (uXmVol.y > 0.5) {
    float t; vec3 nb;
    vec2 uv; wmXmProject(P, uv);
    vec3 n0; float vd0;
    if (wmXmBackFace(uv, n0, vd0)) {
      float guess = max((vd0 - wmXmViewDepth(P)) / max(wmXmViewDepth(P + d) - wmXmViewDepth(P), 0.2), 1e-3);
      if (uXmVol.y > 1.5) {
        //
        vec3 B = wmXmUnproject(uv, vd0);
        float th = max(dot(P - B, N), 0.02);
        L = clamp(th / c, 0.02, thick * 6.0);
      } else if (xmBackExit(P, d, guess, t, nb)) { L = t; Nexit = nb; }
    }
  }
#endif
  Pexit = P + d * L;
}
`;
