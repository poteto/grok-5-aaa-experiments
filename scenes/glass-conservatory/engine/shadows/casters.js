import { VS_ARGS, VS_LOAD } from '../perf/vertex-wgsl.js';
import { BREATH_ON } from '../../world/draft/config.js';

export const CASTER_HEAD = /* wgsl */ `
struct SsvPass { m: mat4x4f, p: vec4f };
@group(3) @binding(0) var<uniform> ssvPass: SsvPass;
@group(3) @binding(1) var ssvFirst: texture_depth_2d;
`;

export const CASTER_VS = /* wgsl */ `
@vertex fn vsShadow(${VS_ARGS}) -> VOut {
  ${VS_LOAD}
  let inst = instances[ii];
  var wp = instXform(inst, v.pos);
  let n = instNormal(inst, v.nrm);
  ${BREATH_ON ? 'draftCast = 1.0; ' : ''}vTime = F.camPos.w; vInst = ii; vIdx = vi; vN = n; vExtra = v.extra; vVary = v.wind;
  wp = materialVertex(v, inst, wp, n);
  var o: VOut;
  o.clip = ssvPass.m * vec4f(wp, 1.0);
  o.wp = wp; o.n = vN; o.uv = v.uv; o.col = v.col; o.extra = vExtra; o.vary = vVary; o.iparams = inst.params; o.lp = v.pos; o.windw = v.wind;
  return o;
}
`;

export const CASTER_FS = /* wgsl */ `
@fragment fn fsShadow(i: VOut, @builtin(front_facing) front: bool) {
  let si = makeSurfaceIn(i, front);
  let s = materialSurface(si);
  if (s.alpha < ALPHA_TEST) { discard; }
}`;

const PEEL = `if (i.clip.z < textureLoad(ssvFirst, vec2i(i.clip.xy), 0) + ssvPass.p.x) { discard; }`;
export const PEEL_FS = /* wgsl */ `
@fragment fn fsPeel(i: VOut) { ${PEEL} }`;
export const PEEL_CUT_FS = /* wgsl */ `
@fragment fn fsPeel(i: VOut, @builtin(front_facing) front: bool) {
  let si = makeSurfaceIn(i, front);
  let s = materialSurface(si);
  ${PEEL}
  if (s.alpha < ALPHA_TEST) { discard; }
}`;
