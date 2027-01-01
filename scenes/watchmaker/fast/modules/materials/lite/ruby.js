const SURFACE = `
void materialSurface(in SurfaceInput si, inout Surface s) {
  s.baseColor = vec3(0.6, 0.02, 0.05);
  s.roughness = 0.03;
  s.metallic = 0.0;
}`;
const LIGHTING = `
const float LR_IOR = 1.768;
const float LR_F0 = 0.077;
vec3 lrT(float d) {
  d *= uLrFit.x;
  //
  //
  return mix(exp(-vec3(5.59, 7.28, 28.4) * d), exp(-vec3(0.294, 2.35, 2.35) * d), vec3(0.62, 0.02, 0.25));
}
float lrF(float c, float f0) { float m = 1.0 - clamp(c, 0.0, 1.0); float m2 = m * m; return f0 + (1.0 - f0) * m2 * m2 * m; }
//
float lrCylOut(vec2 o, vec2 d, float R) {
  float a = max(dot(d, d), 1e-8), b = dot(o, d), c = dot(o, o) - R * R;
  return (-b + sqrt(max(b * b - a * c, 0.0))) / a;
}
float lrCylIn(vec2 o, vec2 d, float R) {
  float a = max(dot(d, d), 1e-8), b = dot(o, d), c = dot(o, o) - R * R;
  float h = b * b - a * c;
  if (h < 0.0 || c < 0.0) return 1e9;
  float t = (-b - sqrt(h)) / a;
  return t > 0.0 ? t : 1e9;
}
vec3 lrKeyL, lrKeyC; float lrKeyA;
vec3 lrMetal(vec3 n, vec3 d, vec3 f0, float open) {
  float NoV = max(dot(-d, n), 1e-3);
  vec3 F = f0 + (1.0 - f0) * lrF(NoV, 0.0);
  vec3 c = engineEnvSpecular(reflect(d, n), 0.2) * F;
  float NoL = dot(n, lrKeyL);
  if (NoL > 0.0) {
    vec3 H = normalize(lrKeyL - d);
    float a = 0.04 + lrKeyA;
    c += D_GGX(max(dot(n, H), 0.0), a) * V_SmithGGXCorrelated(NoV, NoL, a) * F * NoL * lrKeyC;
  }
  return c * open;
}

vec3 materialLighting(in SurfaceInput si, inout Surface s, out vec3 diffuseOut) {
  diffuseOut = vec3(0.0);
  vec3 P = si.worldPos, N = si.geomNormal, V = si.view;
  vec2 q = si.uv2;
  vec2 qx = dFdx(q), qy = dFdy(q);
  vec3 px = dFdx(si.localPos), py = dFdy(si.localPos);

  // ---- recognise a lathe jewel
  float r = length(q);
  bool jewel = false, cap = false;
  float R = 0.5, th = 0.3, rh = 0.0, y = 0.0;
  float f0 = LR_F0;
  vec3 nS = N;
  mat3 M = si.objToWorld;
#ifdef HAS_UV2
  float err = length(vec2(px.x, -px.z) - qx) + length(vec2(py.x, -py.z) - qy);
  if (err < 0.05 * (length(px) + length(py)) + 1e-6 && r < 1.5) {
    float ang = atan(q.y, q.x); if (ang < 0.0) ang += TAU;
    float nr = dot(vec2(si.localNormal.x, -si.localNormal.z), q / max(r, 1e-5));
    float ny = si.localNormal.y;
    float S = si.uv.y + r;
    R = (ang > 0.3 && r > 1e-3) ? si.uv.x / ang : (nr > 0.05 ? r + 0.015 : (S - 0.29) / 1.78);
    if (R > 0.15 && R < 1.5 && r < R * 1.05 && ny > -0.2) {
      jewel = true;
      // profile length to the top face: a cap jewel's is shorter than a hole jewel's
      cap = ny > 0.985 && (r < 0.5 * R || (S - 2.0 * R < 0.16 && S > 1.21));   // the endstone is the widest jewel
      if (cap) th = 0.17;
      else {
        rh = 0.22 * R;
        if (ny > 0.985) rh = clamp(R - (S - (R - 0.03) - th) , 0.03, 0.45 * R);
        else if (nr < -0.05 && ny > 0.05) {
          rh = min(rh, r - 0.002);
          float c = clamp((r - rh) / max(0.55 * R - rh, 1e-3), 0.0, 1.0);
          y = -0.45 * th * sqrt(1.0 - c * c);
          if (y < -0.225 * th) {
            //
            vec2 rd = q / r;
            float tilt = clamp((r - 0.5 * (rh + 0.55 * R)) / (0.55 * R - rh), -1.0, 1.0) * 0.35;
            nS = normalize(M * vec3(-rd.x * tilt, 1.0, rd.y * tilt));
            f0 = 0.036;
          }
        }
      }
    }
  }
#endif

  //
  //
  vec3 nx = dFdx(nS), ny = dFdy(nS);
  float aa = min(0.25 * (dot(nx, nx) + dot(ny, ny)), 0.18);
  //
  // shades part of it, so a bright low source does not veil the whole jewel
  if (jewel) nS = normalize(nS + M * vec3(q.x, 0.0, -q.y) * (0.28 / R));
  float NoV = max(dot(nS, V), 1e-4);
  float Fv = lrF(NoV, f0);
  vec3 spec = engineEnvSpecular(reflect(-V, nS), sqrt(sqrt(8.1e-7 + aa))) * Fv * (jewel ? 0.3 : 1.0);
  lrKeyL = vec3(0.0, 1.0, 0.0); lrKeyC = vec3(0.0); lrKeyA = 0.05;
  float best = 0.0;
  int n = engineLightCount();
  for (int i = 0; i < MAX_LIGHTS; i++) {
    if (i >= n) break;
    EngineLight l = engineGetLight(i, P, N);
    vec3 lc = l.radiance * l.visibility;
    float w = dot(lc, vec3(0.3, 0.6, 0.1));
    if (w > best) { best = w; lrKeyL = l.L; lrKeyC = lc; lrKeyA = sqrt(l.angularRadius * l.angularRadius * 0.25 + aa); }
    float NoL = dot(nS, l.L);
    if (NoL <= 0.0 || w <= 0.0) continue;
    vec3 H = normalize(V + l.L);
    float a = min(sqrt(0.000016 + l.angularRadius * l.angularRadius * (jewel ? 0.04 : 0.25) + aa), 1.0);
    spec += D_GGX(max(dot(nS, H), 0.0), a) * V_SmithGGXCorrelated(NoV, NoL, a) * lrF(dot(V, H), f0) * NoL * lc * l.specularScale * (jewel ? 0.45 : 1.0);
  }
  vec3 dW = refract(-V, nS, 1.0 / LR_IOR);
  float thr = 1.0 - Fv;
  vec3 acc = vec3(0.0);

  if (!jewel) {
    float L = 0.3 / max(dot(-dW, N), 0.3);
    return spec + thr * lrT(L) * engineBackground(P + dW * L, -V, 0.03, 2.0);
  }

  mat3 Mi = transpose(M);
  vec3 o = vec3(q.x, y - 1e-3, -q.y);
  vec3 d = Mi * dW;
  float L = 0.0;
  float rb = cap ? 0.62 * R : 0.5 * R;
  vec3 seat = cap ? vec3(0.89, 0.775, 0.56) : vec3(0.8, 0.79, 0.78);
  const vec3 steel = vec3(0.562, 0.565, 0.578);
  //
  vec2 away = -normalize((Mi * lrKeyL).xz + 1e-5);
  for (int b = 0; b < 3; b++) {
    float t = d.y < 0.0 ? (-th - o.y) / min(d.y, -1e-5) : -o.y / max(d.y, 1e-5);
    t = max(t, 0.0);
    vec3 ne = vec3(0.0, d.y < 0.0 ? -1.0 : 1.0, 0.0);
    float tc = lrCylOut(o.xz, d.xz, R);
    if (tc < t) { t = tc; ne = vec3(normalize(o.xz + d.xz * t), 0.0).xzy; }
    if (rh > 0.0) {
      float ti = lrCylIn(o.xz, d.xz, rh);
      if (ti < t) { t = ti; ne = -vec3(normalize(o.xz + d.xz * t), 0.0).xzy; }
    }
    o += d * t; L += t;
    float ro = length(o.xz);
    vec2 rd = o.xz / max(ro, 1e-4);
    // the underside curves: a dome on the endstone, a conical relief around the pivot hole
    if (ne.y < -0.5) {
      float tilt = cap ? 0.35 * ro / R : -0.6 * (1.0 - smoothstep(rh, rh + 0.35 * (R - rh), ro));
      ne = normalize(vec3(rd * tilt, -1.0).xzy);
    }
    vec3 e = refract(d, -ne, LR_IOR);
    float F = 1.0;
    float pool = 0.5 + 0.5 * dot(rd, away);
    if (dot(e, e) > 0.5) {
      F = lrF(dot(e, ne), LR_F0);
      vec3 rad;
      if (ne.y < -0.5 && ro > rb) {
        //
        vec3 nl = normalize(vec3(-rd * 0.45, 1.0).xzy);
        rad = lrMetal(M * nl, M * e, seat, 0.2 + 1.8 * pool * pool * pool);
      } else if (abs(ne.y) < 0.5 && ro > 0.5 * (R + rh)) rad = lrMetal(M * -ne, M * e, seat, 0.25 + 1.4 * pool * pool);
      else if (ne.y > 0.5) rad = engineEnvSpecular(M * e, 0.05);
      else {
        // bore, floor and pivot below the jewel
        float depth = cap ? 0.12 : 0.6;
        float tf = e.y < -1e-3 ? (-th - depth - o.y) / e.y : 1e9;
        float tb = lrCylOut(o.xz, e.xz, max(rb, ro + 1e-3));
        float tp = lrCylIn(o.xz, e.xz, cap ? 0.06 : rh * 0.85);
        if (tp < min(tf, tb)) rad = lrMetal(M * vec3(normalize(o.xz + e.xz * tp), 0.0).xzy, M * e, steel, 0.8);
        else if (tf < tb) {
          vec2 f = o.xz + e.xz * tf;
          vec3 nf = normalize(vec3(-f * 1.2, 0.6).xzy);
          rad = lrMetal(M * nf, M * e, steel * uLrFit.y, 0.15 + 1.6 * pool * pool);
        } else {
          float dep = clamp((th + o.y + e.y * tb) / -depth, 0.0, 1.0);
          rad = lrMetal(M * -vec3(normalize(o.xz + e.xz * tb), 0.0).xzy, M * e, steel * uLrFit.y, mix(1.0, 0.4, dep) * (0.2 + 1.5 * pool * pool));
        }
      }
      acc += thr * (1.0 - F) * lrT(L) * rad;
    }
    thr *= F;
    if (thr < 0.02) { thr = 0.0; break; }
    d = reflect(d, ne);
    o -= ne * 1e-3;
  }
  acc += thr * uLrFit.w * lrT(L + 0.2) * engineEnvSpecular(M * d, 0.3);
  return spec + acc * uLrFit.z;
}`;
export const LITE_RUBY_MODEL = {
  params: { lrFit: { type: 'vec4', default: [2.8, 0.4, 1.0, 0.05] } },
  surface: SURFACE,
  lighting: LIGHTING,
  features: { transmission: true },
};
export function liteRuby(mat) {
  const p = mat.params;
  return {
    model: 'wm.lite.ruby',
    params: { lrFit: [1.8 * (p.ruby.doping ?? 1), 1.4 * (1 - (p.autoJewel?.boreDark ?? 0.6)), 1.5, 0.6] },
  };
}
