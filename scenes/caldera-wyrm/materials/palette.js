import K from './look.js';

export const MATS = [
  ['rock', [0.066, 0.066, 0.069], [0.092, 0.08, 0.072], 0.8, 0.85, 1.0, 0.0],
  ['cliff', [0.064, 0.064, 0.067], [0.092, 0.08, 0.072], 0.9, 0.85, 1.1, 0.5],
  ['clinker', [0.048, 0.047, 0.049], [0.08, 0.058, 0.05], 0.85, 0.88, 1.0, 0.0],
  ['ropy', [0.052, 0.052, 0.055], [0.075, 0.062, 0.056], 0.7, 0.55, 0.9, 0.3],
  ['talus', [0.078, 0.077, 0.078], [0.1, 0.088, 0.078], 0.9, 0.85, 1.0, 0.4],
  ['gravel', [0.046, 0.042, 0.042], [0.105, 0.066, 0.054], 0.7, 0.9, 1.1, 0.0],
  ['ash', [0.09, 0.089, 0.089], [0.1, 0.097, 0.094], 0.5, 0.95, 1.0, 0.5],
  ['snow', [0.8, 0.82, 0.86], [0.52, 0.51, 0.49], 0.15, 0.6, 1.0, 0.5],
  ['ice', [0.07, 0.07, 0.07], [0.08, 0.08, 0.08], 0.6, 0.4, 0.9, 1.0],
];
for (const m of MATS)
  if (m[0] !== 'snow' && m[0] !== 'ice')
    for (const j of [1, 2]) m[j] = m[j].map((v, i) => v * K.bounce * K.gain * K.tint[i]);
const v3 = (a) => `vec3f(${a.map((x) => x.toFixed(4)).join(',')})`;
export const PALETTE = /* wgsl */ `
${MATS.map((m, i) => `const M_${m[0].toUpperCase()} = ${i};`).join(' ')}
const M_CA = array<vec3f, ${MATS.length}>(${MATS.map((m) => v3(m[1])).join(',')});
const M_CB = array<vec3f, ${MATS.length}>(${MATS.map((m) => v3(m[2])).join(',')});
const M_PR = array<vec4f, ${MATS.length}>(${MATS.map(
  (m) =>
    `vec4f(${m
      .slice(3)
      .map((x) => x.toFixed(3))
      .join(',')})`,
).join(',')});
fn m_ashCol(age: f32) -> vec3f { return mix(M_CA[M_ASH], M_CB[M_ASH], age); }
`;

export const RULES = /* wgsl */ `
struct MSub { id: i32, id2: i32, mixw: f32 };
fn m_substrate(a: vec4f, c: vec4f, slope: f32, jit: f32) -> MSub {
  let steep = smoothstep(0.62, 1.05, slope + jit); let loose = 1.0 - steep;
  var w = array<f32, 7>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  let bed = saturate(1.0 - a.x - a.y - a.z); let mantle = c.y;
  w[M_CLINKER] = a.x * (1.0 - c.x * loose); w[M_ROPY] = a.x * c.x * loose;
  w[M_GRAVEL] = (a.y + a.z * c.y * 0.5) * loose + bed * mantle * 0.55 * loose;
  w[M_ASH] = c.y * a.z * 0.55 * loose * (1.0 - smoothstep(0.2, 0.45, slope));
  w[M_TALUS] = (a.z * (1.0 - c.y * 0.5) + bed * mantle * 0.45) * loose;
  w[M_ROCK] = bed * (1.0 - mantle) * loose;
  w[M_CLIFF] = (bed + a.z) * steep + steep * a.y * 0.8;
  w[M_GRAVEL] += steep * a.y * 0.2;
  var i1 = 0; var i2 = 0; var b1 = -1.0; var b2 = 0.0;
  for (var i = 0; i < 7; i++) {
    let x = w[i]; if (x > b1) { b2 = max(b1, 0.0); i2 = i1; b1 = x; i1 = i; } else if (x > b2) { b2 = x; i2 = i; }
  }
  return MSub(i1, i2, b2 / max(b1 + b2, 1e-4));
}

fn m_expose(a: vec4f, age: f32, slope: f32) -> vec4f {
  return vec4f(a.x * (1.0 - smoothstep(0.05, 0.3, age) * smoothstep(0.6, 1.1, slope)), a.yzw);
}
fn m_tint(id: i32, a: vec4f, b: vec4f, c: vec4f) -> vec3f {
  switch id {
    case 0, 1: { return mix(vec3f(0.8, 0.83, 0.88), vec3f(1.25, 1.2, 1.14), c.w); }
    case 2, 3: { return mix(vec3f(1.0), vec3f(1.55, 1.5, 1.45), smoothstep(0.1, 0.9, b.y)); }
    case 5: { return mix(vec3f(1.9, 1.95, 1.95), vec3f(1.1 + 0.3 * b.y), saturate(a.y * 1.3)); }
    default: { return vec3f(0.9 + 0.3 * c.w); }
  }
}
fn m_warm(id: i32, c: vec4f, tex: f32) -> f32 {
  return saturate(tex * 0.8 + c.z * select(1.0, 0.6, id <= 1) + select(0.0, 0.15, id < 2));
}
fn m_col(id: i32, w: f32) -> vec3f { return mix(M_CA[id], M_CB[id], w); }
`;
