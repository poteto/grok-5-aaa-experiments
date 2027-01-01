export const DUST_MODEL = {
  params: {
    dustGain: { type: 'float', default: 8.0 },
    dustColor: { type: 'color', default: [1.0, 0.82, 0.62] },
    dustForward: { type: 'float', default: 0.6 },
  },
  vertex: `
#define DUST_MIN_PX 3.2
#define DUST_ENERGY_POW 0.35
void materialVertex(inout VertexData v) {
#ifdef INSTANCED
  mat4 inst = mat4(aInst0, aInst1, aInst2, aInst3);
  vec3 c = (uModel * inst[3]).xyz;
  float scale = length(inst[0].xyz);
  float depth = max(-(uView * vec4(c, 1.0)).z, 1.0);
  float mmPerPx = 2.0 * depth * uProjInfo.z * uViewport.w;
  float minMm = DUST_MIN_PX * mmPerPx;
  float energy;
  if (aInstCustom.w > 0.5) {
    //
    float r = max(v.uv2.x, 1e-4);
    float widthMm = 2.0 * r * scale;
    float k = max(1.0, minMm * 0.6 / widthMm);
    v.position += v.normal * r * (k - 1.0);
    energy = pow(1.0 / k, DUST_ENERGY_POW);
  } else {
    //
    float flat_ = length(inst[1].xyz) / max(scale, 1e-6);
    float diamMm = scale * sqrt(flat_);
    float k = max(1.0, minMm / max(diamMm, 1e-5));
    v.position *= k;
    //
    v.position.y *= mix(1.0, 1.0 / max(flat_, 0.3), clamp((k - 1.0) * 0.5, 0.0, 0.7));
    energy = pow(1.0 / (k * k), DUST_ENERGY_POW);
  }
  v.color = vec4(energy, 0.0, 0.0, 0.0);
#else
  v.color = vec4(1.0, 0.0, 0.0, 0.0);
#endif
}`,
  surface: `
void materialSurface(in SurfaceInput si, inout Surface s) {
  float b = si.instCustom.r * si.color.r;
  float mu = clamp(dot(normalize(si.geomNormal), si.view), 0.0, 1.0);
  float r2 = 1.0 - mu * mu;
  float soft = exp(-3.2 * r2) * smoothstep(1.0, 0.6, r2);
  //
  float phase = 1.0;
  if (uMisc.y > 0.5) {
    vec3 L = normalize(uLightPos[0].xyz - si.worldPos);
    float c = dot(-si.view, L);
    float g = 0.55;
    float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5);
    phase = mix(1.0, clamp(hg * 0.45, 0.4, 3.0), uDustForward);
  }
  s.baseColor = vec3(0.0);
  s.specular = 0.0;
  s.metallic = 0.0;
  s.roughness = 1.0;
  s.occlusion = 0.0;
  s.emissive = uDustColor * (b * soft * phase * uDustGain);
  s.alpha = 1.0;
}`,
};
export const DUST_PRESET = {
  model: 'wm.dust',
  params: { baseColor: [0, 0, 0], roughness: 1, specular: 0 },
  alphaMode: 'blend',
  blend: 'add',
  depthWrite: false,
  castShadow: false,
  receiveShadow: false,
};
