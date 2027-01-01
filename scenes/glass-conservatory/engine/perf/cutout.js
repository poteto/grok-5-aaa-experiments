import { PERF } from './config.js';

export const cutoutPre = (r, m) =>
  !!PERF.cutoutPrepass &&
  m.alphaTest != null &&
  m.cutoutPrepass !== false &&
  !m.depthWrite &&
  r.samples === 1 &&
  !!(r.opts.tune?.cutpre ?? 1);

const alphaFn = (m) =>
  (m.alphaWgsl || '') +
  `\nfn perfAlpha(si: SurfaceIn) -> f32 { return ${m.alphaWgsl ? 'materialAlpha(si)' : 'materialSurface(si).alpha'}; }\n`;
const test = (m) => `if (perfAlpha(makeSurfaceIn(i, front)) < ${m.alphaTest.toFixed(4)}) { discard; }`;

export const CUT_DIAG = 'diagnostic(off, derivative_uniformity);\n';
export const cutoutHead = (m, surf, src) =>
  surf.replace('//__MATERIAL__', () => src + '\n' + alphaFn(m)).replace(/struct FOut[\s\S]*$/, '');
export const cutoutCode = (m, common, surf, src) =>
  CUT_DIAG +
  common +
  cutoutHead(m, surf, src) +
  `\n@fragment fn fsCut(i: VOut, @builtin(front_facing) front: bool) { ${test(m)} }\n`;
export const cutoutTest = test;

export function cutoutCaster(m, code, fs) {
  if (!m.alphaWgsl) return code + fs;
  return (
    code +
    alphaFn(m) +
    fs.replace('let s = materialSurface(si);', 'var s = defaultSurface(si); s.alpha = perfAlpha(si);')
  );
}
