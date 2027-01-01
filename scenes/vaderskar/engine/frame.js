const FIELDS = [
  ['viewProj', 'mat4x4f', 'world to clip of the view being drawn, with TAA jitter'],
  ['viewProjStable', 'mat4x4f', 'same without jitter'],
  ['prevViewProj', 'mat4x4f', 'previous frame, without jitter'],
  ['invViewProj', 'mat4x4f', 'inverse of viewProj'],
  ['camPos', 'vec3f'],
  ['time', 'f32'],
  ['camFwd', 'vec3f'],
  ['prevTime', 'f32'],
  ['camRight', 'vec3f'],
  ['dt', 'f32'],
  ['camUp', 'vec3f'],
  ['duration', 'f32'],
  ['sunDir', 'vec3f'],
  ['sunRadius', 'f32'],
  ['sunColor', 'vec3f'],
  ['exposure', 'f32'],
  ['skyColor', 'vec3f'],
  ['frameIndex', 'f32'],
  ['windDir', 'vec2f'],
  ['windSpeed', 'f32'],
  ['pixelAngle', 'f32'],
  ['resolution', 'vec2f'],
  ['invResolution', 'vec2f'],
  ['jitter', 'vec2f'],
  ['near', 'f32'],
  ['tanHalfFov', 'f32'],
  ['mainCamPos', 'vec3f'],
  ['viewKind', 'f32'],
  ['mainCamFwd', 'vec3f'],
  ['mainPixelAngle', 'f32'],
  ['viewIndex', 'f32'],
  ['texelSize', 'f32'],
  ['quality', 'f32'],
  ['seed', 'f32'],
  ['terrainMin', 'vec2f'],
  ['terrainInvSize', 'vec2f'],
  ['terrainSize', 'vec2f'],
  ['terrainTexel', 'f32'],
  ['seaLevel', 'f32'],
  ['groundColor', 'vec3f'],
  ['samples', 'f32'],
  ['reserved', 'array<vec4f, 8>'],
];
const SIZE = { f32: 1, vec2f: 2, vec3f: 3, vec4f: 4, mat4x4f: 16 };
export const FO = {};
let off = 0;
for (const [n, t] of FIELDS) {
  FO[n] = off;
  const m = /array<vec4f, (\d+)>/.exec(t);
  off += m ? 4 * +m[1] : SIZE[t];
}
export const FRAME_FLOATS = Math.ceil(off / 4) * 4;
export const FRAME_WGSL = `struct Frame {\n${FIELDS.map(([n, t]) => `  ${n}: ${t},`).join('\n')}\n};\n`;
export const VIEW_KIND = { main: 0, shadow: 1, reflection: 2, bake: 3 };
