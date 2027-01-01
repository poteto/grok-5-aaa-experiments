import { SLOTS as EVSLOTS, neutral as evNeutral } from '../evo/params.js';

const FIELDS = [
  ['view', 16],
  ['proj', 16],
  ['viewProj', 16],
  ['invViewProj', 16],
  ['invView', 16],
  ['invProj', 16],
  ['viewProjNJ', 16],
  ['prevViewProjNJ', 16],
  ['invViewProjNJ', 16],
  ['camPos', 4],
  ['camFwd', 4],
  ['camRight', 4],
  ['camUp', 4],
  ['resolution', 4],
  ['jitter', 4],
  ['params', 4],
  ['wind', 4],
  ['keyDir', 4],
  ['keyColor', 4],
  ['flashPos', 4],
  ['flashColor', 4],
  ['flashDir', 4],
  ['beamOrigin', 4],
  ['beamDir0', 4],
  ['beamDir1', 4],
  ['beamColor', 4],
  ['fog', 4],
  ['fogColor', 4],
  ['seaState', 4],
  ['misc', 4],
  ['keyShadowMat', 16],
  ['beamShadowMat0', 16],
  ['beamShadowMat1', 16],
  ['flashShadowMat', 16],
  ['lens', 4],
  ['opt', 4],
  ['opt2', 4],
  ['opt3', 4],
  ['shadowParams', 4],
  ['stage', 4],
  ['stage2', 4],
  ...EVSLOTS.map((_, i) => ['ev' + i, 4]),
];

export const FRAME_OFFSETS = {};
let off = 0;
for (const [n, s] of FIELDS) {
  FRAME_OFFSETS[n] = off;
  off += s;
}
export const FRAME_FLOATS = off;
export const FRAME_BYTES = off * 4;

export const FRAME_WGSL = /* wgsl */ `
struct Frame {
${FIELDS.map(([n, s]) => `  ${n}: ${s === 16 ? 'mat4x4f' : 'vec4f'},`).join('\n')}
};
`;

export class FrameData {
  constructor() {
    this.f32 = new Float32Array(FRAME_FLOATS);
    this.views = {};
    for (const [n, s] of FIELDS) this.views[n] = this.f32.subarray(FRAME_OFFSETS[n], FRAME_OFFSETS[n] + s);
    const N = evNeutral();
    EVSLOTS.forEach((s, i) => this.views['ev' + i].set(s.map((k) => N[k])));
  }
  set(name, arr) {
    this.views[name].set(arr);
  }
  set4(name, x, y, z, w) {
    const v = this.views[name];
    v[0] = x;
    v[1] = y;
    v[2] = z;
    v[3] = w;
  }
}
