export const LIGHT = {
  form: 1,
  sun: 1,
  ao: 1,
  mouth: 0.7,
  spotLo: 0.66,
  spotHi: 0.37,
  gill: 0.21,
  flaps: 0.6,
  finPale: 0.2,
  finTone: 0.9,
  bias: -0.5,
};

export const lightU = (dbg = {}) => {
  const o = { ...LIGHT, ...(dbg.light || {}) };
  return [
    o.form,
    0,
    o.sun,
    o.ao,
    o.mouth,
    0,
    0,
    o.gill,
    o.spotLo,
    o.spotHi,
    o.flaps,
    o.bias,
    o.finPale,
    o.finTone,
    0,
    0,
  ];
};

export const LIGHT_COMMON_WGSL = '';

export const LIGHT_WGSL = `
fn unpackH(v: f32) -> vec2f { let a = floor(v / 1024.0); return vec2f(a, v - a * 1024.0) / 1023.0; }
//
//
fn formKeep(g: GI, n: vec3f, tx: vec3f, tz: vec3f, dn: vec3f, H: vec4f) -> f32 {
  let inv = 1.0 / max(luminance(giEval(g, n)), 1e-4);
  var D = array<vec3f, 4>(tx, tz, -tx, -tz);
  var all = 0.0; var got = 0.0;
  for (var k = 0; k < 4; k++) {
    let t = -dot(n, D[k]) / max(dot(n, dn), 0.25);
    let e0 = t / sqrt(1.0 + t * t);
    for (var j = 0; j < 3; j++) {
      let el = mix(e0, 1.0, 0.06 + 0.2 * f32(j * j) + 0.08 * f32(j));
      let dir = D[k] * sqrt(max(1.0 - el * el, 0.0)) + dn * el;
      //
      let l = luminance(giEval(g, dir)) * inv;
      let w = max(dot(dir, n), 0.0) * l * sqrt(l);
      all += w; got += w * saturate(0.5 + (el - H[k]) / 0.2);
    }
  }
  let v = got / max(all, 1e-6);
  //
  return mix(1.0, v + (1.0 - v) * 0.5, mu.pad[1].x);
}
`;
