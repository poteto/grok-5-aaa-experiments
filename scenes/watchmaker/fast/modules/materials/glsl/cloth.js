export default `
#ifndef WM_CLOTH
#define WM_CLOTH
uniform vec3 uBase;
uniform vec3 uSheenColor;
uniform vec4 uCloth;      //
uniform vec4 uClothWear;  //
uniform vec3 uGrimeColor;
uniform vec4 uClothMap;   //
uniform sampler2D tAlbedo;
uniform sampler2D tNormal;
uniform sampler2D tOrm;
uniform sampler2D tWeave0;
uniform sampler2D tWeave1;
uniform sampler2D tWeave2;

WmSurface wmMaterial(WmInput i) {
  WmSurface s = wmSurfaceDefault(i);
  vec3 N = i.N;
  float aux = i.mask.a;
  vec2 uvMm;
  vec3 T = i.T, B = i.B;
  if (uClothMap.x < 0.5) uvMm = i.uv;
  else if (uClothMap.x < 1.5) uvMm = i.uv * uClothMap.y;
  else uvMm = i.Pobj.xz + i.Pobj.y * 0.37;
  vec2 wuv = uvMm / uCloth.z + uClothMap.z;
  vec4 w0 = texture(tWeave0, wuv);
  vec4 w1 = texture(tWeave1, wuv);
  vec4 w2 = texture(tWeave2, wuv);
  float var;
  vec3 tn = wmDecodeNormal(w1, var);
  vec3 base = w0.rgb;
  float rough = uCloth.x;
  float cav = w2.r;
  float fuzz = w0.a;
  float sheenM = 1.0;
  float wearM = i.mask.r, grimeM = i.mask.b, cavM = i.mask.g;
#ifdef WM_CLOTH_EXTERNAL
  vec4 ea = texture(tAlbedo, i.uv);
  vec4 en = texture(tNormal, i.uv);
  vec4 eo = texture(tOrm, i.uv);
  float ev;
  vec3 etn = wmDecodeNormal(en, ev);
  base = ea.rgb;
  tn = normalize(vec3(etn.xy + tn.xy * 0.35, 1.0));
  cav *= eo.r;
  rough = eo.g;
  sheenM = eo.b * 2.0;   //
  var = max(var, ev);
#endif
  tn = normalize(vec3(tn.xy * uCloth.w, tn.z));
  N = wmTangentNormal(i.N, T, B, tn);

  //
  float wear = wmSat(wearM * uClothWear.x * (0.6 + 0.8 * w2.g));
  base = mix(base, base * 1.12 + 0.04, wear * 0.6);
  fuzz = wmSat(fuzz + wear * uClothWear.w);
  //
  float grime = wmSat(grimeM * uClothWear.y * (1.3 - cav * 0.6) * (0.8 + 0.4 * w2.a + 0.2 * w0.a));
  base = mix(base, base * uGrimeColor, grime);
  s.baseColor = base;
  s.roughness = clamp(rough + wear * 0.05, 0.5, 1.0);
  s.alpha2 = var * 0.5;
  s.N = N;
  s.T = wmOrthoT(N, w2.b > 0.5 ? B : T);
  s.anisotropy = 0.0;
  s.f0 = 0.03;
  s.ao = cav * (1.0 - cavM * 0.7);
  s.specOcclusion = s.ao;
  s.sheenColor = uSheenColor * sheenM * (0.7 + 0.6 * fuzz + 0.3 * aux * uClothWear.w) * (1.0 - grime * 0.5);
  s.sheenRoughness = uCloth.y;
  s.diffuseModel = 1.0;
  s.opacity = 1.0;
#ifdef WM_CLOTH_FRAY
  //
  float fray = wear * uClothWear.z;
  if (fray > 0.0 && w2.g < fray * 0.6) discard;
#endif
  return s;
}
#endif
`;
