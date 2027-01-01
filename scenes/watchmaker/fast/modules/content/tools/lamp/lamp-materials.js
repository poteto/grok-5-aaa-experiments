export const LAMP_INTERIOR_MODEL = {
  params: {
    emissiveFloor: { type: 'float', default: 0.06 },
    emissiveGamma: { type: 'float', default: 1.0 },
    rimTint: { type: 'color', default: [1.0, 0.55, 0.28] },
    interiorAO: { type: 'float', default: 0.3 },
    interiorAlbedo: { type: 'float', default: 0.6 },
    grimeTint: { type: 'color', default: [0.72, 0.6, 0.45] },
  },
  surface: `
void materialSurface(in SurfaceInput si, inout Surface s) {
  float a = clamp(si.color.a, 0.0, 1.0);
  float f = pow(a, uEmissiveGamma);
  float m = mix(uEmissiveFloor, 1.0, f);
  //
  vec3 tint = mix(uRimTint, vec3(1.0), smoothstep(0.0, 0.85, f));
  float grime = clamp(si.color.b, 0.0, 1.0);
  vec3 g = mix(vec3(1.0), uGrimeTint, grime * 0.6);
  // the bulb's light is in the emission; damp the room light so the cool window fill does not grey the bell
  s.baseColor *= g * uInteriorAlbedo * mix(vec3(1.0, 0.86, 0.72), vec3(1.0), f);
  s.emissive *= m * tint * g;
  //
  s.occlusion *= mix(uInteriorAO, 1.0, 0.35 * (1.0 - a)) * (1.0 - 0.5 * clamp(si.color.g, 0.0, 1.0));
}`,
};
export const LAMP_INTERIOR_PRESET = {
  model: 'wm.lampInterior',
  params: {
    baseColor: [0.82, 0.8, 0.74],
    roughness: 0.55,
    metallic: 0,
    emissive: [1.0, 0.72, 0.44],
    emissiveStrength: 1.5,
  },
};
export function registerLampMaterials(ctx, preset = 'enamel.white.interior') {
  if (!ctx || !ctx.materials || typeof ctx.materials.defineModel !== 'function') return false;
  ctx.materials.defineModel('wm.lampInterior', LAMP_INTERIOR_MODEL);
  ctx.materials.definePreset(preset, LAMP_INTERIOR_PRESET);
  return true;
}
