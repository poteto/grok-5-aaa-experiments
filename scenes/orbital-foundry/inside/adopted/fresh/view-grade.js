import { gradeParams } from '../../lighting/grade.js';
import { CONFIG } from '../../lib/config.js';
const FLAG = 1024;
export const PHOTO = { knee: 1.2, range: 1.6, bleach: 0.15, ease: 0.05, black: 0.0, white: 1.0, lift: 0.0 };
export async function ownGrade(shoulder = 1.2) {
  if (typeof GPUBufferUsage === 'undefined') return;
  const { GRADE } = await import('../../lighting/lighting.js');
  if (GRADE.__fresh) return;
  GRADE.__fresh = true;
  const P = { ...PHOTO, ...(CONFIG.photo || {}), ...(globalThis.__cfg?.photo || {}) },
    F = (k) => (+P[k]).toFixed(4);
  const params = GRADE.params.bind(GRADE),
    wgsl = Object.getOwnPropertyDescriptor(GRADE, 'wgsl').get.bind(GRADE);
  let ok = false;
  Object.defineProperty(GRADE, 'wgsl', {
    configurable: true,
    get() {
      const src = wgsl(),
        head = 'fn of_grade(c0: vec3f, uv: vec2f, p0: vec4f) -> vec3f {';
      ok = src.includes(head);
      if (!ok) return src;
      return (
        src.replace(head, 'fn of_grade0(c0: vec3f, uv: vec2f, p0: vec4f) -> vec3f {') +
        `
fn of_grade(c0: vec3f, uv: vec2f, p1: vec4f) -> vec3f {
  if (p1.w < ${FLAG}.0) { return of_grade0(c0, uv, p1); }
  var c = max(c0, vec3f(0)); let y = grL(c);
  //                                                                            
  let mx = max(c.r, max(c.g, c.b)); let ch = (mx - min(c.r, min(c.g, c.b))) / max(mx, 1e-4);
  let kn = ${F('knee')} * (1.0 + 1.2 * smoothstep(0.5, 0.9, ch));
  let e = max(y - kn, 0.0); let yy = min(y, kn) + e / (1.0 + e / (kn * ${F('range')}));
  c *= yy / max(y, 1e-5);
  // ease the strongest colours, and let light near white lose its colour
  let sat = 1.0 - ${F('ease')} * smoothstep(0.45, 0.95, ch);
  let bl = ${F('bleach')} * smoothstep(kn * 0.8, kn * 4.0, y);
  c = max(mix(vec3f(yy), c, sat * (1.0 - bl)), vec3f(0));
  var o = of_grade0(c, uv, vec4f(p1.xyz, p1.w - ${FLAG}.0));
  //                                                                   
  let yo = grL(o);
  o += ${F('lift')} * (1.0 - yo) * smoothstep(0.0, 0.08, yo) * (1.0 - smoothstep(0.1, 0.5, yo));
  return ${F('black')} + o * (${F('white')} - ${F('black')});
}
`
      );
    },
  });
  GRADE.params = (f) => {
    const p = params(f),
      g = f?.shot?.look?.freshGrade;
    if (!g) return p;
    const b = Math.floor(p[3] / 4);
    const q = gradeParams({ contrast: p[0], saturation: p[1], split: p[2], toe: p[3] - b * 4, bright: b / 50, ...g });
    if (ok && g.shoulder !== false) q[3] += FLAG;
    const k = globalThis.__lensK ?? g.lens;
    if (k != null) q[3] += 4096 * (1 + Math.round(Math.min(3, Math.max(0, k)) * 8));
    return q;
  };
}
