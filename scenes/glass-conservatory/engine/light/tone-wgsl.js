export const TONE_WGSL = /* wgsl */ `
fn curve(x: vec3f) -> vec3f {
  let k = 0.17 * P.grade.x; let p = 0.47;
  let up = p + (1.0 - p) * (1.0 - pow(1.0 - clamp(x / 5.0, vec3f(0.0), vec3f(1.0)), vec3f(k * 5.0 / (1.0 - p))));
  let dn = p * pow(1.0 - clamp(-x / 8.0, vec3f(0.0), vec3f(1.0)), vec3f(k * 8.0 / p));
  return select(dn, up, x >= vec3f(0.0));
}

fn toneExposure(c: vec3f, wideC: vec3f) -> vec3f { return c; }

fn toneCurve(c: vec3f) -> vec3f {
  let inset = mat3x3f(vec3f(0.80, 0.08, 0.06), vec3f(0.14, 0.84, 0.12), vec3f(0.06, 0.08, 0.82));
  let outset = mat3x3f(vec3f(1.27573, -0.11420, -0.07663), vec3f(-0.20210, 1.22539, -0.16454), vec3f(-0.07363, -0.11119, 1.24117));
  let st = log2(max(inset * c, vec3f(1e-6)) / 0.18);
  var o = outset * curve(st);
  let ol = lum(clamp(o, vec3f(0.0), vec3f(1.2)));
  let sat = P.grade.y * mix(0.8, 1.0, smoothstep(0.0, 0.3, ol)) * mix(1.0, 0.75, smoothstep(0.7, 1.0, ol));
  o = ol + (o - ol) * sat;
  return o;
}
`;
