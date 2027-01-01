//
//
//
//
//
import { DEEP, scarpLight as light0, scarpAir as air0 } from './scarp-host-light.js';
import { DEEP as RIVER } from './scarp-alt-river.js';

export const MIX = {
  top: -70,
  floor: -142,
  curve: 1,
  wob: 12,
  sun: 0.7,
  sky: 0.42,
  low: 0.42,
  lift: 0.25,
  cool: 0,
  edge: 0.4,
  fill: 0.1,
  relief: 0.5,
  relR: 10,
  water: 0,
  mist: 0.12,
  mistY: -140,
  mistH: 8,
  mistD: 0.02,
  mistL: 0.45,
  mistS: 0.03,
  mistF: 0.12,
  mistW: 0.2,
  mistE: 0.15,
  mistP: 0.4,
};
//
//
//
//
export const MORE = {
  outer: 0.85,
  open: 0.15,
  warm: 0.2,
  calm: 0.4,
  clear: 1,
  glow: 0.12,
  mistN: 0.5,
  mistA: 0.3,
  mistB: 0.6,
};

const f = (v) => (+v).toFixed(4);
//
const consts = (K, p = 'MF') =>
  Object.entries(K)
    .map(([k, v]) => `const ${p}_${k} = ${f(v)};`)
    .join('\n');
const F = RIVER.fall;
//
const lower = (p) => `fn ${p}_lower(p: vec3f) -> f32 {
  return (1.0 - smoothstep(${f(F.half + 2)}, ${f(F.half + 12)}, abs(p.x - 28.4))) * smoothstep(${f(F.z0 - 3)}, ${f(F.z0 + 2)}, p.z) * (1.0 - smoothstep(${f(F.z1 + 22)}, ${f(F.z1 + 50)}, p.z)) * (1.0 - smoothstep(${f(F.y0 + 2)}, ${f(F.y0 + 10)}, p.y));
}
`;
const swap = (s, a, b) => {
  if (!s.includes(a)) console.warn('scarp mix light: missing ' + a);
  return s.replace(a, () => b);
};

export function scarpLight(src, o = {}, m = {}) {
  let s = light0(src, { ...MIX, ...o });
  const A = 'fn sdl_deep(';
  if (!s.includes(A)) return s;
  s = swap(
    s,
    A,
    consts({ ...MORE, ...m }) +
      '\n' +
      lower('mf') +
      `
fn mf_open(c: vec3f, g: vec3f, p: vec3f, y: f32, inner: f32, green: f32, vis: f32) -> vec3f {
  let w = inner * smoothstep(-96.0, -112.0, p.y) * (1.0 - 0.7 * green);
  if (w <= 0.002) { return g; }
  let dark = 1.0 - smoothstep(0.02, 0.3, y);
  // sky and warm bounce from the sunlit walls open the deepest shade
  var r = g * (1.0 + MF_open * dark * (1.0 - 0.5 * vis) * w);
  let blue = saturate((c.b - c.r) / max(c.b, 1e-4) * 2.5);
  let want = vec3f(1.06, 1.0, 0.93) * y / max(c, vec3f(1e-4));
  r *= mix(vec3f(1.0), clamp(want, vec3f(0.6), vec3f(1.6)), MF_warm * blue * w);
  return r;
}
` +
      A,
  );
  s = swap(
    s,
    'let k = sdl_k(yy) * z * spare;',
    'let ko = mix(MF_outer, 1.0, sdl_inner(p)) * (1.0 - MF_clear * mf_lower(p) * smoothstep(0.25, 0.6, lum(max(c0, vec3f(0.0))))); let k = sdl_k(yy) * z * spare * ko;',
  );
  s = swap(
    s,
    'let band = smoothstep(SDl_top - 6.0, SDl_top - 26.0, yy) * z * spare;',
    'let band = smoothstep(SDl_top - 6.0, SDl_top - 26.0, yy) * z * spare * ko;',
  );
  s = swap(s, '0.5 * r.y + 0.6 * r.z', '0.5 * r.y + 0.6 * (1.0 - MF_calm) * r.z');
  s = swap(s, 'return c * g;', 'return c * mf_open(c, g, p, y, inner, green, vis);');
  return s;
}
export function scarpAir(src, o = {}, m = {}) {
  let s = air0(src, { ...MIX, ...o });
  const A = 'fn sd_air(';
  if (!s.includes(A)) return s;
  s = swap(s, A, consts({ ...MORE, ...m }, 'MA') + '\n' + lower('ma') + A);
  s = swap(
    s,
    'let g = 1.0 - SD_water * sd_k(p.y) * z * (1.0 - sd_fall(p, 34.0));',
    'let g = (1.0 - SD_water * sd_k(p.y) * z * (1.0 - sd_fall(p, 34.0)) * (1.0 - MA_clear * ma_lower(p))) * (1.0 + MA_glow * ma_lower(p));',
  );
  s = swap(s, 'let zm = z * sd_inner(p)', 'let zm = z * (1.0 - MA_clear * ma_lower(p)) * sd_inner(p)');
  s = swap(s, 'smoothstep(0.4, 0.65, -d.y)', 'smoothstep(MA_mistA, MA_mistB, -d.y)');
  s = swap(
    s,
    'vec3f(0.84, 1.0, 1.26) * SD_mistL',
    'mix(vec3f(0.84, 1.0, 1.26), vec3f(0.98, 1.0, 1.04), MA_mistN) * SD_mistL',
  );
  return s;
}
export { DEEP };
