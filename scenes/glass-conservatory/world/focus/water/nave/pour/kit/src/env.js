import { HASH, v3, f } from './gpu.js';
const NOISE =
  HASH +
  `
fn h31(p: vec3f) -> f32 { return hash3(bitcast<vec3u>(vec3i(floor(p)) + 4096)).x; }
fn vn3(p: vec3f) -> f32 { let i = floor(p); let u0 = fract(p); let u = u0 * u0 * (3.0 - 2.0 * u0);
  return mix(mix(mix(h31(i), h31(i + vec3f(1, 0, 0)), u.x), mix(h31(i + vec3f(0, 1, 0)), h31(i + vec3f(1, 1, 0)), u.x), u.y),
             mix(mix(h31(i + vec3f(0, 0, 1)), h31(i + vec3f(1, 0, 1)), u.x), mix(h31(i + vec3f(0, 1, 1)), h31(i + vec3f(1, 1, 1)), u.x), u.y), u.z); }
fn fbm3(p: vec3f) -> f32 { var s = 0.0; var a = 0.5; var q = p; for (var i = 0; i < 5; i++) { s += a * vn3(q); q = q * 2.03 + 11.7; a *= 0.5; } return s / 0.97; }
`;
const ENV = `
fn skyCol(d: vec3f) -> vec3f {
  let y = max(d.y, 0.0);
  var c = mix(vec3f(1.5, 1.6, 1.7), vec3f(0.55, 0.8, 1.3), pow(y, 0.5));
  let s = max(dot(d, SUN), 0.0);
  c += SUNC * (0.25 * pow(s, 8.0) + 1.5 * pow(s, 80.0));
  return c;
}
fn canopy(d: vec3f) -> vec2f {
  //
  let q = d / (abs(d.y) + 0.35);
  let big = fbm3(vec3f(q.xz * 1.6, 3.0));
  let leaf = fbm3(d * 14.0 + 5.0);
  let fine = vn3(d * 60.0);
  let horizon = 1.0 - smoothstep(0.15, 0.75, d.y + (big - 0.5) * 0.9);
  let cov = smoothstep(0.42, 0.55, big * 0.75 + leaf * 0.35 + (fine - 0.5) * 0.12 + horizon * 0.35 - 0.12);
  return vec2f(cov, leaf * 0.7 + fine * 0.3);
}
fn envCol(d: vec3f) -> vec3f {
  let c = canopy(d);
  let s = max(dot(d, SUN), 0.0);
  let lit = smoothstep(0.5, 0.75, fbm3(d * 5.0 + 9.0)) * smoothstep(-0.1, 0.5, d.y);
  var leafC = mix(vec3f(0.014, 0.018, 0.012), vec3f(0.045, 0.06, 0.035), c.y) * (0.6 + 0.8 * c.y);
  leafC += vec3f(0.16, 0.24, 0.06) * lit * c.y * 1.6 + vec3f(0.25, 0.3, 0.1) * pow(s, 6.0) * c.y;
  var col = mix(skyCol(d), leafC, c.x);
  //
  let gnd = mix(vec3f(0.03, 0.035, 0.025), vec3f(0.09, 0.09, 0.07), fbm3(d * 8.0));
  col = mix(col, gnd, smoothstep(0.02, -0.12, d.y));
  return col;
}`;
const BAKE = `
@group(0) @binding(0) var o: texture_storage_2d_array<rgba16float, write>;
fn cubeDir(face: u32, uv: vec2f) -> vec3f {
  let a = uv * 2.0 - 1.0;
  switch face {
    case 0u: { return vec3f(1, -a.y, -a.x); } case 1u: { return vec3f(-1, -a.y, a.x); }
    case 2u: { return vec3f(a.x, 1, a.y); } case 3u: { return vec3f(a.x, -1, -a.y); }
    case 4u: { return vec3f(a.x, -a.y, 1); } default: { return vec3f(-a.x, -a.y, -1); }
  }
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = f32(textureDimensions(o).x);
  var c = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    c += envCol(normalize(cubeDir(g.z, (vec2f(g.xy) + vec2f(f32(i & 1), f32(i >> 1)) * 0.5 + 0.25) / n)));
  }
  textureStore(o, g.xy, g.z, vec4f(c * 0.25, 1.0));
}`;
const MIPA = `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(dst); if (g.x >= d.x || g.y >= d.y) { return; }
  let p = vec2i(g.xy) * 2; let l = i32(g.z);
  textureStore(dst, g.xy, l, 0.25 * (textureLoad(src, p, l, 0) + textureLoad(src, p + vec2i(1, 0), l, 0) + textureLoad(src, p + vec2i(0, 1), l, 0) + textureLoad(src, p + vec2i(1, 1), l, 0)));
}`;

export async function bakeEnv(g, { sunDir, sunColor, skyColor, ground, canopy = 1, size = 256 }) {
  const ref = [0.5, 0.56, 0.66];
  const ks = skyColor.map((v, i) => v / ref[i]);
  const code =
    NOISE +
    `const SUN = ${v3(sunDir)}; const SUNC = ${v3(sunColor)};\n` +
    ENV +
    `
fn envHost(d: vec3f) -> vec3f {
  var c = envCol(d) * ${v3(ks)};
  ${canopy < 1 ? `c = mix(mix(skyCol(d) * ${v3(ks)}, vec3f(0.06, 0.06, 0.05) * ${v3(ks)}, smoothstep(0.02, -0.12, d.y)), c, ${f(canopy)});` : ''}
  ${ground ? `c = mix(c, ${v3(ground)} * (0.6 + 0.8 * fbm3(d * 8.0)), smoothstep(0.02, -0.12, d.y));` : ''}
  return c;
}
` +
    BAKE.replace('envCol(', 'envHost(');
  const mips = Math.log2(size) + 1,
    T = GPUTextureUsage;
  const tex = g.tex([size, size, 6], 'rgba16float', T.STORAGE_BINDING | T.TEXTURE_BINDING, { mipLevelCount: mips });
  const [cE, cM] = await Promise.all([g.compute('env', code, 'A'), g.compute('envmip', MIPA, 'aA')]);
  const lv = (l) => tex.createView({ dimension: '2d-array', baseMipLevel: l, mipLevelCount: 1 });
  const e = g.dev.createCommandEncoder(),
    p = e.beginComputePass();
  g.dispatch(p, cE, cE.bind([lv(0)]), size / 8, size / 8, 6);
  for (let l = 1; l < mips; l++) g.dispatch(p, cM, cM.bind([lv(l - 1), lv(l)]), (size >> l) / 8, (size >> l) / 8, 6);
  p.end();
  g.dev.queue.submit([e.finish()]);
  return { tex, view: tex.createView({ dimension: 'cube' }), size };
}
