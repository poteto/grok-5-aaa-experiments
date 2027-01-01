import * as SOFT from './l2-soft.js';
import * as HARD from './l2-hard.js';
import { stream, off, add, q } from '../l2/kit.js';
const SIG =
    '(s0: S, kind: u32, c0: vec3f, r0: f32, m0: f32, wear: f32, ex: f32, uv: vec2f, ext: vec2f, sd: f32, aux: f32, P: vec3f, N: vec3f) -> S',
  MODS = [
    ['soft', 'l2soft', SOFT],
    ['hard', 'l2hard', HARD],
  ].filter(([o]) => !off(o));
for (const [o, , m] of MODS) {
  for (const [k, v] of Object.entries(m.STREAM || {})) stream(k, v);
  m.BUDGET && add({ name: 'in.' + o, kind: 'texture', ...m.BUDGET });
}
const fill = (D) => {
  ((D[42] = q('in.soft')), (D[43] = q('in.hard')));
};
function l2Wgsl(o) {
  let code = `var<private> l2V: vec3f; var<private> l2L: vec3f; var<private> l2Slot: u32;
fn l2Q() -> f32 { return u.k2.z; }
fn l2Qh() -> f32 { return u.k2.w; }
`,
    body = 'var s = s0;';
  for (const [, fn, m] of MODS) {
    const w = m.wgsl ? m.wgsl(o) : '';
    w &&
      ((code +=
        w +
        `
`),
      (body += ` s = ${fn}(s, kind, c0, r0, m0, wear, ex, uv, ext, sd, aux, P, N);`));
  }
  return (
    code +
    `fn l2Detail${SIG} { ${body} return s; }
`
  );
}
export { SIG, fill, l2Wgsl };
