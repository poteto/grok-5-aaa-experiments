import { fastPackOn, fastPack } from '../spd/load/pack.js';
export const VF = 20;
export const VSTRIDE = VF * 4;
export const VLAYOUT = {
  arrayStride: VSTRIDE,
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 12, format: 'float32x3' },
    { shaderLocation: 2, offset: 24, format: 'float32x2' },
    { shaderLocation: 3, offset: 32, format: 'float32x4' },
    { shaderLocation: 4, offset: 48, format: 'float32x4' },
    { shaderLocation: 5, offset: 64, format: 'float32x4' },
  ],
};

export function packVertices(g) {
  if (fastPackOn) {
    const f = fastPack(g);
    if (f) return f;
  }
  const n = g.position.length / 3,
    out = new Float32Array(n * VF);
  for (let i = 0; i < n; i++) {
    const o = i * VF;
    out[o] = g.position[i * 3];
    out[o + 1] = g.position[i * 3 + 1];
    out[o + 2] = g.position[i * 3 + 2];
    out[o + 3] = g.normal[i * 3];
    out[o + 4] = g.normal[i * 3 + 1];
    out[o + 5] = g.normal[i * 3 + 2];
    out[o + 6] = g.uv ? g.uv[i * 2] : 0;
    out[o + 7] = g.uv ? g.uv[i * 2 + 1] : 0;
    for (let k = 0; k < 4; k++) {
      out[o + 8 + k] = g.color ? g.color[i * 4 + k] : 1;
      out[o + 12 + k] = g.wind ? g.wind[i * 4 + k] : 0;
      out[o + 16 + k] = g.extra ? g.extra[i * 4 + k] : 0;
    }
  }
  return out;
}
