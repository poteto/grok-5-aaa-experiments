import { FULLSCREEN_VS } from '../../engine/gpu.js';
import { screenPipe } from './pipes.js';
import { invert } from '../../engine/math.js';

const EXTENT = 8;

export const BODY_WGSL = `
fn bodyAxes() -> mat2x3f {
  let m = frame.shadowMat[1];
  return mat2x3f(normalize(vec3f(m[0].x, m[1].x, m[2].x)), normalize(vec3f(m[0].y, m[1].y, m[2].y)));
}
const BODY_EXTENT: f32 = ${EXTENT}.0;
`;
