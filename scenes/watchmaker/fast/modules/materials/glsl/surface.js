export default `
#ifndef WM_SURFACE
#define WM_SURFACE

struct WmInput {
  vec3 P;        //
  vec3 Pobj;     //
  vec3 N;        //
  vec3 T;        //
  vec3 B;        //
  vec3 Nobj;     //
  mat3 objToWorld; //
  vec2 uv;       //
  vec2 uv2;      //
  vec4 mask;     //
  vec3 V;        //
  float frontFacing; //
  float hasTangent;  //
  float hasUv;       //
  float hasUv2;      //
};

struct WmSurface {
  vec3 baseColor;     //
  float metallic;
  float roughness;    //
  float alpha2;       //
  vec3 N;             //
  vec3 T;             //
  float anisotropy;   //
  float ao;           //
  float specOcclusion;//
  float f0;           //
  vec3 f82;           //
  //
  float coat;
  float coatRoughness;
  vec3 coatN;
  float coatF0;
  //
  vec3 sheenColor;
  float sheenRoughness;
  //
  float filmNm;       //
  float filmIor;
  float filmK;        //
  //
  float lobe2;        //
  float lobe2Roughness;
  //
  float sss;          //
  vec3 sssRadius;     //
  float sssThickness; //
  float translucency; //
  vec3 transColor;    //
  float curvature;    //
  //
  float transmission;
  float ior;
  vec3 absorb;        //
  float thickness;    //
  float dispersion;   //
  //
  vec3 emissive;
  float opacity;
  float diffuseModel; //
  float height;       //
#ifdef WM_METAL_BRDF
  //
  vec2 alphaTB;       //
  float filmType;     //
  float filmMix;      //
  float filmGain;     //
  float scrCov;       //
  vec3 scrT;          //
  vec2 scrAlpha;      //
  float haze;         //
  float hazeAlpha;
  float dust;         //
  vec3 dustColor;     //
#endif
};

WmSurface wmSurfaceDefault(WmInput i) {
  WmSurface s;
  s.baseColor = vec3(0.5); s.metallic = 0.0; s.roughness = 0.5; s.alpha2 = 0.0;
  s.N = i.N; s.T = i.T; s.anisotropy = 0.0; s.ao = 1.0; s.specOcclusion = 1.0;
  s.f0 = 0.04; s.f82 = vec3(1.0);
  s.coat = 0.0; s.coatRoughness = 0.1; s.coatN = i.N; s.coatF0 = 0.04;
  s.sheenColor = vec3(0.0); s.sheenRoughness = 0.5;
  s.filmNm = 0.0; s.filmIor = 2.4; s.filmK = 0.0;
  s.lobe2 = 0.0; s.lobe2Roughness = 0.3;
  s.sss = 0.0; s.sssRadius = vec3(0.45, 0.15, 0.10); s.sssThickness = 10.0; s.translucency = 0.0; s.transColor = vec3(1.0); s.curvature = 0.0;
  s.transmission = 0.0; s.ior = 1.5; s.absorb = vec3(0.0); s.thickness = 1.0; s.dispersion = 0.0;
  s.emissive = vec3(0.0); s.opacity = 1.0; s.diffuseModel = 0.0; s.height = 0.0;
#ifdef WM_METAL_BRDF
  s.alphaTB = vec2(0.05); s.filmType = 0.0; s.filmMix = 0.0; s.filmGain = 1.0; s.scrCov = 0.0; s.scrT = i.T; s.scrAlpha = vec2(0.05, 0.4);
  s.haze = 0.0; s.hazeAlpha = 0.3; s.dust = 0.0; s.dustColor = vec3(0.56, 0.53, 0.49);
#endif
  return s;
}

struct WmLight {
  vec3 L;          //
  vec3 radiance;   //
  float visibility;//
  float radius;    //
  float transmit;  //
};

struct WmLighting {
  vec3 diffuse;    //
  vec3 specular;   //
  vec3 transmission;
};

//
//
vec3 wmPerturb(vec3 N, vec3 T, vec3 B, vec2 slope) { return normalize(N - T * slope.x - B * slope.y); }
vec3 wmTangentNormal(vec3 N, vec3 T, vec3 B, vec3 tn) { return normalize(T * tn.x + B * tn.y + N * tn.z); }
//
vec3 wmBlendRNM(vec3 a, vec3 b) {
  vec3 t = a + vec3(0.0, 0.0, 1.0);
  vec3 u = b * vec3(-1.0, -1.0, 1.0);
  return normalize(t * dot(t, u) / t.z - u);
}
vec3 wmOrthoT(vec3 N, vec3 T) { return wmSafeNorm(T - N * dot(N, T)); }
//
vec3 wmAnyTangent(vec3 N) { vec3 a = abs(N.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0); return normalize(cross(a, N)); }

//
float wmCurvature(vec3 N, vec3 P) {
  vec3 dnx = dFdx(N), dny = dFdy(N), dpx = dFdx(P), dpy = dFdy(P);
  float c = (dot(dnx, dpx) / max(dot(dpx, dpx), 1e-10) + dot(dny, dpy) / max(dot(dpy, dpy), 1e-10)) * 0.5;
  return c;
}

//
vec3 wmTriWeights(vec3 n, float sharp) { vec3 w = pow(abs(n), vec3(sharp)); return w / (w.x + w.y + w.z); }

//
vec3 wmDecodeNormal(vec4 t, out float variance) {
  vec3 n = t.xyz * 2.0 - 1.0;
  float len = length(n);
  variance = wmToksvigVariance(len);
  return n / max(len, 1e-4);
}
#endif
`;
