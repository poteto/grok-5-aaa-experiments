import { SQUALLS } from '../plan/wind.js';
const f = (v) => (Math.abs(v) < 1e-6 ? 0 : v).toFixed(4),
  v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const one = (g) => {
  const l = Math.hypot(...g.dir),
    d = g.dir.map((v) => v / l);
  return `{ let d = ${v3(d)}; let s = max(dot(p - ${v3(g.origin)}, d), 0.0); let a = max(t - ${f(g.start)} - s / ${f(g.frontSpeed)}, 0.0);
    o += d * (${f(0.32 * g.peak)} * exp(-s / ${f(g.decay)}) * (1.0 - exp(-a * 0.9) * (1.0 + a * 0.9))); }`;
};
export const GUSTCARRY_WGSL = `fn gustCarry(p: vec3f, t: f32) -> vec3f { var o = vec3f(0.0);\n${SQUALLS.map(one).join('\n')}\nreturn o; }\n`;
const paw = (g) => {
  const l = Math.hypot(g.dir[0], g.dir[2]),
    d = [g.dir[0] / l, g.dir[2] / l];
  return `{ let a = t - ${f(g.start)} - max(dot(p - vec2f(${f(g.origin[0])}, ${f(g.origin[2])}), vec2f(${f(d[0])}, ${f(d[1])})), 0.0) / ${f(g.frontSpeed)}; k = max(k, smoothstep(0.0, 0.6, a) * (1.0 - smoothstep(1.2, 3.4, a))); }`;
};
export const GUSTPAW_WGSL = `fn gustPaw(p: vec2f, t: f32) -> f32 { var k = 0.0;\n${SQUALLS.filter(
  (g) => g.origin[2] > -9,
)
  .map(paw)
  .join('\n')}\nreturn k; }\n`;

export const RUNOFF_WGSL = `fn runoffRings(p: vec2f, t: f32) -> vec2f { return vec2f(0.0); }\n`;
