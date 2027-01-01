export default `
#ifdef WM_XM_JEWEL_AUTO
vec4 xmAJ0;
#define uXmJ0 xmAJ0
#else
uniform vec4 uXmJ0;   // jewel: rOut, rHole, top, bot
#endif
#ifdef WM_XM_JEWEL_AUTO
vec4 xmAJ1;
#define uXmJ1 xmAJ1
#else
uniform vec4 uXmJ1;   // jewel: chamfer, chamferBottom, rSink, sinkD
#endif
#ifdef WM_XM_JEWEL_AUTO
vec4 xmAJ2;
#define uXmJ2 xmAJ2
#else
uniform vec4 uXmJ2;   // jewel: sinkC, sinkR, domeC, domeR (domeR 0 = flat top)
#endif
#ifdef WM_XM_JEWEL_AUTO
vec4 xmAJ3;
#define uXmJ3 xmAJ3
#else
uniform vec4 uXmJ3;   // jewel: rise, rRelief, oilFill (0..1 of sink depth), oil ior
#endif
uniform vec4 uXmJ4;   //
uniform vec4 uXmJ5;   //
#ifdef WM_XM_JEWEL_AUTO
vec4 xmAS0;
#define uXmS0 xmAS0
#else
uniform vec4 uXmS0;   //
#endif
#ifdef WM_XM_JEWEL_AUTO
vec4 xmAS1;
#define uXmS1 xmAS1
#else
uniform vec4 uXmS1;   //
#endif
#ifdef WM_XM_JEWEL_AUTO
vec4 xmAS2;
#define uXmS2 xmAS2
#else
uniform vec4 uXmS2;   // seat: pivotR, pivotTop, seat roughness, floor openness
#endif
#ifdef WM_XM_JEWEL_AUTO
vec4 xmAS3;
#define uXmS3 xmAS3
#else
uniform vec4 uXmS3;   //
#endif
#ifdef WM_XM_JEWEL_AUTO
vec3 xmASMetal;
#define uXmSMetal xmASMetal
#else
uniform vec3 uXmSMetal;  //
#endif
#ifdef WM_XM_JEWEL_AUTO
vec3 xmASFloor;
#define uXmSFloor xmASFloor
#else
uniform vec3 uXmSFloor;  //
#endif
#ifdef WM_XM_JEWEL_AUTO
vec3 xmASPivot;
#define uXmSPivot xmASPivot
#else
uniform vec3 uXmSPivot;  // pivot F0
#endif

#define XM_EPS 3e-4
#define XM_BIG 1e9

//
//
int xmQuad(float a, float b, float c, out float t0, out float t1) {
  t0 = XM_BIG; t1 = XM_BIG;
  if (abs(a) < 1e-9) {
    if (abs(b) < 1e-12) return 0;
    t0 = -c / (2.0 * b); t1 = t0; return 1;
  }
  float d = b * b - a * c;
  if (d < 0.0) return 0;
  float s = sqrt(d);
  float q = -b - (b >= 0.0 ? s : -s);
  float r0 = q / a, r1 = abs(q) > 1e-12 ? c / q : r0;
  t0 = min(r0, r1); t1 = max(r0, r1);
  return 2;
}

//
int xmCyl(vec3 o, vec3 d, float R, out float t0, out float t1) {
  return xmQuad(dot(d.xz, d.xz), dot(o.xz, d.xz), dot(o.xz, o.xz) - R * R, t0, t1);
}
int xmSphere(vec3 o, vec3 d, vec3 c, float R, out float t0, out float t1) {
  vec3 oc = o - c;
  return xmQuad(dot(d, d), dot(oc, d), dot(oc, oc) - R * R, t0, t1);
}
//
int xmCone(vec3 o, vec3 d, float r0, float k, float y0, out float t0, out float t1) {
  float oy = o.y - y0;
  float rr = r0 + k * oy;
  float a = dot(d.xz, d.xz) - k * k * d.y * d.y;
  float b = dot(o.xz, d.xz) - k * rr * d.y;
  float c = dot(o.xz, o.xz) - rr * rr;
  return xmQuad(a, b, c, t0, t1);
}
vec3 xmConeN(vec3 p, float k) { //
  vec2 h = p.xz / max(length(p.xz), 1e-6);
  return normalize(vec3(h.x, -k, h.y));
}

// ------------------------------------------------------------------ jewel interior
//
#define XJ_CYL 1
#define XJ_CHT 2
#define XJ_CHB 3
#define XJ_TOP 4
#define XJ_BOT 5
#define XJ_SINK 6
#define XJ_HOLE 7
#define XJ_RELIEF 8

struct XmHit { float t; vec3 n; int id; };  //

void xmTry(inout XmHit h, float t, vec3 n, int id, vec3 d) {
  if (t > XM_EPS && t < h.t && dot(n, d) > 0.0) { h.t = t; h.n = n; h.id = id; }
}

float xmJewelTopY(float r) {
  if (uXmJ2.w > 0.0) return uXmJ2.z + sqrt(max(uXmJ2.w * uXmJ2.w - r * r, 0.0));
  return uXmJ0.z;
}

//
XmHit xmJewelExit(vec3 o, vec3 d) {
  XmHit h; h.t = XM_BIG; h.n = vec3(0.0, 1.0, 0.0); h.id = 0;
  float rOut = uXmJ0.x, rHole = uXmJ0.y, top = uXmJ0.z, bot = uXmJ0.w;
  float chT = uXmJ1.x, chB = uXmJ1.y, rSink = uXmJ1.z;
  float t0, t1;
  //
  if (xmCyl(o, d, rOut, t0, t1) == 2) {
    vec3 p = o + d * t1;
    if (p.y >= bot + chB - 1e-4 && p.y <= top - chT + 1e-4) xmTry(h, t1, normalize(vec3(p.x, 0.0, p.z)), XJ_CYL, d);
  }
  //
  if (chT > 0.0) {
    if (xmCone(o, d, rOut, -1.0, top - chT, t0, t1) > 0) {
      for (int k = 0; k < 2; k++) {
        float t = k == 0 ? t0 : t1; vec3 p = o + d * t;
        if (p.y >= top - chT - 1e-4 && p.y <= top + 1e-4 && length(p.xz) <= rOut + 1e-3) xmTry(h, t, xmConeN(p, -1.0), XJ_CHT, d);
      }
    }
  }
  if (chB > 0.0) {
    //
    if (xmCone(o, d, rOut - chB, 1.0, bot, t0, t1) > 0) {
      for (int k = 0; k < 2; k++) {
        float t = k == 0 ? t0 : t1; vec3 p = o + d * t;
        if (p.y >= bot - 1e-4 && p.y <= bot + chB + 1e-4 && length(p.xz) <= rOut + 1e-3) xmTry(h, t, xmConeN(p, 1.0), XJ_CHB, d);
      }
    }
  }
  //
  float rTopIn = rSink > 0.0 ? rSink : rHole;
  if (uXmJ2.w > 0.0) {
    if (xmSphere(o, d, vec3(0.0, uXmJ2.z, 0.0), uXmJ2.w, t0, t1) == 2) {
      vec3 p = o + d * t1; float r = length(p.xz);
      if (r >= rTopIn - 1e-4 && r <= rOut - chT + 1e-4 && p.y > uXmJ2.z) xmTry(h, t1, normalize(p - vec3(0.0, uXmJ2.z, 0.0)), XJ_TOP, d);
    }
  } else if (d.y > 1e-7) {
    float t = (top - o.y) / d.y; vec3 p = o + d * t; float r = length(p.xz);
    if (r >= rTopIn - 1e-4 && r <= rOut - chT + 1e-4) xmTry(h, t, vec3(0.0, 1.0, 0.0), XJ_TOP, d);
  }
  //
  if (d.y < -1e-7) {
    float t = (bot - o.y) / d.y; vec3 p = o + d * t; float r = length(p.xz);
    float rIn = rHole > 0.0 ? uXmJ3.y : 0.0;
    if (r >= rIn - 1e-4 && r <= rOut - chB + 1e-4) xmTry(h, t, vec3(0.0, -1.0, 0.0), XJ_BOT, d);
  }
  //
  if (rSink > 0.0) {
    if (xmSphere(o, d, vec3(0.0, uXmJ2.x, 0.0), uXmJ2.y, t0, t1) == 2) {
      vec3 p = o + d * t0; float r = length(p.xz);
      if (r <= rSink + 1e-4 && r >= rHole - 1e-4 && p.y <= top + 1e-3 + max(uXmJ2.w > 0.0 ? xmJewelTopY(rSink) - top : 0.0, 0.0))
        xmTry(h, t0, -normalize(p - vec3(0.0, uXmJ2.x, 0.0)), XJ_SINK, d);
    }
  }
  //
  if (rHole > 0.0) {
    if (xmCyl(o, d, rHole, t0, t1) == 2 && t0 > 0.0) {
      vec3 p = o + d * t0;
      xmTry(h, t0, -normalize(vec3(p.x, 0.0, p.z)), XJ_HOLE, d);
    }
    //
    float rise = uXmJ3.x, rRel = uXmJ3.y;
    if (rise > 0.0) {
      float k = -(rRel - rHole) / rise;  //
      if (xmCone(o, d, rRel, k, bot, t0, t1) > 0) {
        for (int j = 0; j < 2; j++) {
          float t = j == 0 ? t0 : t1; vec3 p = o + d * t; float r = length(p.xz);
          if (r >= rHole - 1e-4 && r <= rRel + 1e-4 && p.y >= bot - 1e-4) xmTry(h, t, -xmConeN(p, k), XJ_RELIEF, d);
        }
      }
    }
  }
  return h;
}

//
bool xmJewelInside(vec3 p) {
  float r = length(p.xz);
  float rOut = uXmJ0.x, rHole = uXmJ0.y, top = uXmJ0.z, bot = uXmJ0.w;
  if (r > rOut || p.y < bot || r < rHole) return false;
  if (p.y > xmJewelTopY(r)) return false;
  if (r > rOut - (p.y - (top - uXmJ1.x)) && p.y > top - uXmJ1.x) return false;
  if (p.y < bot + uXmJ1.y && r > rOut - uXmJ1.y + (p.y - bot)) return false;
  if (uXmJ1.z > 0.0 && length(p - vec3(0.0, uXmJ2.x, 0.0)) < uXmJ2.y) return false;
  if (rHole > 0.0 && uXmJ3.x > 0.0 && r < uXmJ3.y) {
    float yr = bot + uXmJ3.x * (uXmJ3.y - r) / max(uXmJ3.y - rHole, 1e-5);
    if (p.y < yr) return false;
  }
  return true;
}

//
//
XmHit xmBoxExit(vec3 o, vec3 d) {
  XmHit h; h.t = XM_BIG; h.n = vec3(0.0, 1.0, 0.0); h.id = 0;
  vec3 b = uXmJ4.xyz;
  float ca = cos(uXmJ4.w), sa = sin(uXmJ4.w);
  for (int i = 0; i < 6; i++) {
    vec3 n; float off;
    if (i == 0) { n = vec3(ca, 0.0, sa); off = b.x * ca - b.z * abs(sa); }
    else if (i == 1) { n = vec3(-1.0, 0.0, 0.0); off = b.x; }
    else if (i == 2) { n = vec3(0.0, 1.0, 0.0); off = b.y; }
    else if (i == 3) { n = vec3(0.0, -1.0, 0.0); off = b.y; }
    else if (i == 4) { n = vec3(0.0, 0.0, 1.0); off = b.z; }
    else { n = vec3(0.0, 0.0, -1.0); off = b.z; }
    float dn = dot(n, d);
    if (dn > 1e-7) {
      float t = (off - dot(n, o)) / dn;
      if (t < h.t) { h.t = max(t, 0.0); h.n = n; h.id = i + 1; }
    }
  }
  return h;
}

// ------------------------------------------------------------------ seat (metal around and below the jewel)
#define XS_NONE 0
#define XS_WALL 1
#define XS_LEDGE 2
#define XS_BORE 3
#define XS_FLOOR 4
#define XS_SINK 5
#define XS_PIVOT 6
#define XS_RIM 7

struct XmSeatHit { float t; vec3 n; int id; }; //

void xmSeatTry(inout XmSeatHit h, float t, vec3 n, int id) {
  if (t > -1e-5 && t < h.t) { h.t = max(t, 0.0); h.n = n; h.id = id; }
}

XmSeatHit xmSeatTrace(vec3 o, vec3 d) {
  XmSeatHit h; h.t = XM_BIG; h.n = vec3(0.0, 1.0, 0.0); h.id = XS_NONE;
  float kind = uXmS1.w;
  float t0, t1;
  // pivot: steel cylinder on axis, from below up to pivotTop
  if (uXmS2.x > 0.0) {
    if (xmCyl(o, d, uXmS2.x, t0, t1) == 2 && t0 > -1e-4) {
      vec3 p = o + d * t0;
      if (p.y <= uXmS2.y && p.y >= uXmS1.x - 0.5) xmSeatTry(h, t0, normalize(vec3(p.x, 0.0, p.z)), XS_PIVOT);
    }
    // pivot end cap (rounded tip approximated flat)
    if (d.y < -1e-6) {
      float t = (uXmS2.y - o.y) / d.y; vec3 p = o + d * t;
      if (t > 0.0 && length(p.xz) < uXmS2.x) xmSeatTry(h, t, vec3(0.0, 1.0, 0.0), XS_PIVOT);
    }
  }
  if (kind < 0.5) return h;
  float rSeat = uXmS0.x, yWT = uXmS0.y, yWB = uXmS0.z, rBore = uXmS0.w;
  float yFloor = uXmS1.x, rST = uXmS1.y, yST = uXmS1.z;
  //
  if (xmCyl(o, d, rSeat, t0, t1) == 2) {
    vec3 p = o + d * t1;
    if (p.y >= yWB - 1e-4 && p.y <= yWT + 1e-4) xmSeatTry(h, t1, -normalize(vec3(p.x, 0.0, p.z)), XS_WALL);
  }
  //
  if (d.y < -1e-6) {
    float t = (yWB - o.y) / d.y; vec3 p = o + d * t; float r = length(p.xz);
    if (r >= rBore && r <= rSeat + 1e-4) xmSeatTry(h, t, vec3(0.0, 1.0, 0.0), XS_LEDGE);
    //
    if (uXmS3.y <= 0.0) {
      t = (yFloor - o.y) / d.y; p = o + d * t; r = length(p.xz);
      if (r <= rBore + 1e-4) xmSeatTry(h, t, vec3(0.0, 1.0, 0.0), XS_FLOOR);
    }
  }
  if (uXmS3.y > 0.0) {
    vec3 c = vec3(0.0, uXmS3.x, 0.0);
    if (xmSphere(o, d, c, uXmS3.y, t0, t1) == 2) {
      vec3 p = o + d * t1;
      if (length(p.xz) <= rBore + 1e-4 && p.y <= yFloor + 1e-4) xmSeatTry(h, t1, normalize(c - p), XS_FLOOR);
    }
  }
  //
  if (xmCyl(o, d, rBore, t0, t1) == 2) {
    vec3 p = o + d * t1;
    if (p.y >= yFloor - 1e-4 && p.y <= yWB + 1e-4 && t1 > 0.0) xmSeatTry(h, t1, -normalize(vec3(p.x, 0.0, p.z)), XS_BORE);
  }
  //
  if (yST > yWT + 1e-5 && rST > rSeat) {
    float k = (rST - rSeat) / (yST - yWT);
    if (xmCone(o, d, rSeat, k, yWT, t0, t1) > 0) {
      for (int j = 0; j < 2; j++) {
        float t = j == 0 ? t0 : t1; vec3 p = o + d * t;
        if (t > 1e-5 && p.y >= yWT - 1e-4 && p.y <= yST + 1e-4) {
          vec3 n = -xmConeN(p, k);  //
          if (dot(n, d) < 0.0) xmSeatTry(h, t, n, XS_SINK);
        }
      }
    }
  }
  return h;
}
`;
