export const MAX_LIGHTS = 8;
const LAYOUT = [
  ['uView', 16],
  ['uProj', 16],
  ['uViewProj', 16],
  ['uInvViewProj', 16],
  ['uInvView', 16],
  ['uPrevViewProj', 16],
  ['uShadowMatrix', 32],
  ['uCameraPos', 4],
  ['uViewport', 4],
  ['uProjInfo', 4],
  ['uEnvParams', 4],
  ['uEnvSH', 36],
  ['uMisc', 4],
  ['uShadowParams', 8],
  ['uLightPos', 4 * MAX_LIGHTS],
  ['uLightDir', 4 * MAX_LIGHTS],
  ['uLightColor', 4 * MAX_LIGHTS],
  ['uLightParams', 4 * MAX_LIGHTS],
  ['uLightX', 4 * MAX_LIGHTS],
  ['uLightY', 4 * MAX_LIGHTS],
  ['uShadowParams2', 8],
  ['uShadowParams3', 8],
  ['uRenderFlags', 4],
  ['uJitter', 4],
  ['uSceneCopyInfo', 4],
  ['uProbePos', 4],
  ['uProbeMin', 4],
  ['uProbeMax', 4],
  ['uShadowShape', 8],
  ['uShadowShape2', 8],
  ['uShadowGround', 8],
  ['uShadowGround2', 8],
  ['uEv', 16],
  ['uCookie', 64],
  ['uStudio', 16],
  ['uPhys', 64],
  ['uLighting', 192],
  ['uFx', 64],
  ['uSun', 64],
];
export const FRAME_OFFSETS = {};
let off = 0;
for (const [k, n] of LAYOUT) {
  FRAME_OFFSETS[k] = off;
  off += n;
}
export const FRAME_FLOATS = off;
export class FrameUniforms {
  constructor(gl, binding = 0) {
    this.gl = gl;
    this.data = new Float32Array(FRAME_FLOATS);
    this.buffer = gl.createBuffer();
    this.binding = binding;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.buffer);
    gl.bufferData(gl.UNIFORM_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  }
  set(name, v, index = 0) {
    const o = FRAME_OFFSETS[name];
    if (o === undefined) throw new Error('FrameUniforms: unknown ' + name);
    if (typeof v === 'number') this.data[o + index] = v;
    else this.data.set(v, o);
  }
  setVec4(name, index, x, y, z, w) {
    const o = FRAME_OFFSETS[name] + index * 4;
    this.data[o] = x;
    this.data[o + 1] = y;
    this.data[o + 2] = z;
    this.data[o + 3] = w;
  }
  setMat4(name, index, m) {
    this.data.set(m, FRAME_OFFSETS[name] + index * 16);
  }
  upload() {
    const gl = this.gl;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.buffer);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.data);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  }
  bind() {
    this.gl.bindBufferBase(this.gl.UNIFORM_BUFFER, this.binding, this.buffer);
  }
  dispose() {
    this.gl.deleteBuffer(this.buffer);
  }
}
