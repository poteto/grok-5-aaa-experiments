//
//
//
export const CREASES = [
  [0.2, 0.25, 0.85, 1.0, 0.01, 0.004, 0.006],
  [0.36, -0.35, 0.7, 0.8, -0.012, -0.003, 0.005],
  [0.5, 0.45, 0.95, 0.9, 0.016, 0.005, 0.007],
  [0.68, -0.15, 0.6, 0.6, -0.008, 0.003, 0.0045],
  [0.8, 0.6, 0.75, 0.7, 0.01, -0.004, 0.006],
  [0.27, 1.55, 0.8, 0.9, -0.014, 0.004, 0.006],
  [0.47, 1.85, 0.65, 0.7, 0.012, 0.002, 0.005],
  [0.66, 1.4, 0.85, 0.8, -0.018, -0.004, 0.0065],
  [0.22, 3.0, 0.9, 1.0, 0.008, 0.005, 0.006],
  [0.4, -2.75, 0.75, 0.85, -0.012, 0.003, 0.0055],
  [0.58, 2.85, 0.8, 0.75, 0.014, -0.003, 0.006],
  [0.76, -2.95, 0.6, 0.55, -0.01, 0.002, 0.005],
  [0.3, -1.5, 0.8, 0.9, 0.015, -0.004, 0.006],
  [0.52, -1.25, 0.7, 0.75, -0.01, 0.004, 0.005],
  [0.72, -1.75, 0.85, 0.7, 0.016, 0.003, 0.0065],
  [0.88, -0.8, 0.55, 0.5, -0.006, 0.002, 0.0045],
];

/*                                                                                                                */
export function creaseAt(a, s, L, soft = 1) {
  let h = 0;
  for (const [t, c, span, depth, slant, bow, w0] of CREASES) {
    let d = a - c;
    d -= 6.2831853 * Math.round(d / 6.2831853);
    const u = d / span;
    if (u <= -1 || u >= 1) continue;
    const w = w0 * soft,
      x = s - (t * L + slant * u + bow * (1 - u * u));
    if (x > 5 * w || x < -5 * w) continue;
    const e = (1 - u * u) * (1 - u * u * 0.5);
    //
    const v = x / w,
      p = (x - 1.9 * w) / (1.7 * w),
      q = (x + 2.1 * w) / (2.0 * w);
    h += depth * e * (0.55 * Math.exp(-p * p) + 0.35 * Math.exp(-q * q) - Math.exp(-v * v));
  }
  return h;
}

const f = (v) => (+v).toFixed(5);
export const creaseWgsl = () => /* wgsl */ `
fn glv_cr(a: f32, s: f32, L: f32, A: vec4f, B: vec3f) -> f32 {
  var d = a - A.y; d -= 6.2831853 * round(d / 6.2831853);
  let u = d / A.z; if (abs(u) >= 1.0) { return 0.0; }
  let w = B.z; let x = s - (A.x * L + B.x * u + B.y * (1.0 - u * u));
  if (abs(x) > 5.0 * w) { return 0.0; }
  let e = (1.0 - u * u) * (1.0 - u * u * 0.5);
  let v = x / w; let p = (x - 1.9 * w) / (1.7 * w); let q = (x + 2.1 * w) / (2.0 * w);
  return A.w * e * (0.55 * exp(-p * p) + 0.35 * exp(-q * q) - exp(-v * v));
}
fn glv_creases(a: f32, s: f32, L: f32) -> f32 {
  var h = 0.0;
${CREASES.map((c) => `  h += glv_cr(a, s, L, vec4f(${c.slice(0, 4).map(f).join(', ')}), vec3f(${c.slice(4).map(f).join(', ')}));`).join('\n')}
  return h;
}
`;
