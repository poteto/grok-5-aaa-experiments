export const FINISH = { anodized: 0, grey: 1, steel: 2, knurl: 3, flutes: 4 };
export const METAL_PRESET = 'smalltools.metal';
export const OIL_PRESET = 'smalltools.oil';
const METAL_REF = { preset: METAL_PRESET, fallback: { baseColor: [1, 1, 1], metallic: 1, roughness: 0.36 } };
const OIL_REF = {
  preset: OIL_PRESET,
  fallback: {
    baseColor: [0.9, 0.6, 0.15],
    metallic: 0,
    roughness: 0.04,
    transmission: 1,
    ior: 1.47,
    thickness: 2.5,
    attenuationColor: [0.9, 0.6, 0.15],
    attenuationDistance: 1.5,
  },
};
const SURFACE = `
void materialSurface(in SurfaceInput si, inout Surface s) {
#ifdef TRANSMISSION
  s.attenuationColor = si.color.rgb;
  s.baseColor = si.color.rgb;
#else
  float code = floor(si.color.a);
  float cav = clamp((si.color.a - code - 0.1) / 0.8, 0.0, 1.0);
  s.baseColor = si.color.rgb;
  s.metallic = code < 0.5 ? 0.8 : 1.0;
  s.roughness = code < 0.5 ? 0.35 : code < 1.5 ? 0.38 : code < 2.5 ? 0.3 : 0.4;
  if (code > 2.5) {
    //
    vec2 q = code < 3.5 ? vec2(si.uv.x + si.uv.y, si.uv.y - si.uv.x) : vec2(si.uv.x, 0.0);
    vec2 fw = fwidth(si.uv);
    float fade = 1.0 - smoothstep(0.3, 0.9, max(fw.x, fw.y));
    vec2 f = fract(q) - 0.5;
    vec2 g = clamp(f * 8.0, -1.0, 1.0);
    vec2 tilt = code < 3.5 ? vec2(g.x - g.y, g.x + g.y) * 0.22 : vec2(g.x * 0.45, 0.0);
    float groove = code < 3.5 ? max(abs(f.x), abs(f.y)) : abs(f.x);
    s.normal = perturbNormal(si, vec3(tilt * fade, 1.0));
    s.baseColor *= mix(0.9, 1.05 - 0.4 * smoothstep(0.3, 0.5, groove), fade);
    s.roughness += 0.12 * (1.0 - fade);
  }
  s.occlusion *= 1.0 - 0.5 * cav;
#endif
}`;
export function registerSmalltoolsMaterials(ctx) {
  const lib = ctx && ctx.materials;
  if (!lib || typeof lib.defineModel !== 'function' || typeof lib.definePreset !== 'function') return false;
  if (!lib.models || !lib.models.has('wm.smalltools')) lib.defineModel('wm.smalltools', { surface: SURFACE });
  lib.definePreset(METAL_PRESET, { model: 'wm.smalltools', params: { ...METAL_REF.fallback } });
  lib.definePreset(OIL_PRESET, { model: 'wm.smalltools', params: { ...OIL_REF.fallback } });
  return true;
}
export const usePalette = (ctx) => !(ctx && ctx.options && ctx.options.palette === false);
export function metal(ctx, plain, color, finish) {
  return usePalette(ctx) ? { into: METAL_REF, tint: [color[0], color[1], color[2], finish] } : plain;
}
export function oil(ctx, plain, color) {
  return usePalette(ctx) ? { into: OIL_REF, tint: [color[0], color[1], color[2], 0] } : plain;
}
