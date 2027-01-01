export const SIDE = 0.91022,
  MAP = 2048,
  SLOPE = 0.8;
/*                                                                      */
export const TAB = [
  [0.3173, 0.186, 1, 1],
  [0.5507, 0.576, 1, 1],
  [0.2412, 0.777, 1, 1],
  [0.45, 0.77556, 0.7, 0.7],
  [0.1085, 0.5805, 1.25, 1.11607],
  [0.5671, 0.39344, 0.7, 0.7],
  [0.06225, 0.795, 0.5, 0.5],
  [0.06225, 0.795, 0.5, 0.5],
  [0.06225, 0.795, 0.5, 0.5],
  [0.06225, 0.795, 0.5, 0.5],
  [0.1085, 0.231, 1, 1],
  [0.1085, 0.5805, 1, 1],
  [0.3255, 0.5805, 1, 1],
  [0.1085, 0.231, 0.5, 1],
];
/*                                                                                  */
export const GEN = [0.5836, 0.166, 0.16];
/*                                                                     */
export const ENVMAP = [0.7734, 0.568, 0.09434];
export const FOIL_SPEC = {
  rect: [0, 0, SIDE, SIDE],
  texel: SIDE / 2048,
  pack: 'raw',
  derive: false,
  resident: true,
  maps: { field: { src: new URL('./foil-field.bin', import.meta.url), width: MAP, height: MAP, format: 'rgba8' } },
  detail: 'fn detail(uv: vec2f, texel: f32) -> vec4f { return tx_map(0u, uv); }',
  fallback: { raw: [0.5, 0.5, 1, 0] },
};
