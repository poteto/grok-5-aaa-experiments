export const HEAD = /* wgsl */ `
struct FSOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> FSOut {
  var o: FSOut; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}`;
export const U = (g) => /* wgsl */ `
struct PU {
  res: vec4f,    //
  outr: vec4f,   //
  fr: vec4f,     //
  pr: vec4f,     //
  gi: vec4f,     //
  lens: vec4f,   //
  grade: vec4f,  //
  grade2: vec4f, //
  vol: vec4f,    //
  right: vec4f, up: vec4f, fwd: vec4f,
};
@group(${g}) @binding(0) var<uniform> P: PU;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn ign(p: vec2f) -> f32 { let q = p + 5.588238 * P.fr.x; return fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715)))); }
fn vpos(uv: vec2f, z: f32) -> vec3f { return vec3f((uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0)) / P.pr.xy * z, z); }
`;
export const B = (list, g = 0, start = 1) =>
  list
    .map((e, i) => {
      const [n, t = 't'] = e.split(':');
      const decl =
        t === 't'
          ? 'var $: texture_2d<f32>'
          : t === 's'
            ? 'var $: sampler'
            : t === 'd'
              ? 'var $: texture_depth_2d'
              : t === '3'
                ? 'var $: texture_3d<f32>'
                : `var<uniform> $: ${t}`;
      return `@group(${g}) @binding(${i + start}) ${decl.replace('$', n)};\n`;
    })
    .join('');
