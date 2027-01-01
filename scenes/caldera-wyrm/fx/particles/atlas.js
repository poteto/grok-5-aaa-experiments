export async function bakeAtlas(g) {
  const S = 512;
  const code = /* wgsl */ `
@out tex fx_p_oa: rgba8unorm;
fn fx_p_heaps(p: vec2f, per: i32, seed: i32) -> f32 {
  let q = p * f32(per); let i = vec2i(floor(q)); let fr = fract(q); var m = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let c = ((i + o) % per + per) % per; let h = h33(vec3i(c, seed));
    let rad = 0.35 + 0.65 * h.z; let d = (length(vec2f(o) + h.xy - fr)) / rad;
    m = max(m, (0.55 + 0.45 * fract(h.z * 7.1)) * sqrt(sat(1.0 - d * d)));
  } }
  return m;
}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / ${S}.0;
  let w = vec2f(fbmT(uv * 4.0, 4, 4), fbmT(uv * 4.0 + 7.0, 4, 4));
  let w2 = vec2f(gnoise(uv * 16.0, 16), gnoise(uv * 16.0 + 3.0, 16));
  let q = uv + w * 0.12 + w2 * 0.02;
  let fb = fbmT(q * 6.0, 6, 5);
  let r = fx_p_heaps(q, 6, 1) * 0.5 + fx_p_heaps(q + 0.3, 12, 2) * 0.3 + fx_p_heaps(q + 0.6, 24, 7) * 0.2 + fb * 0.5;
  let gg = fx_p_heaps(q + 0.5, 16, 3) * 0.55 + fx_p_heaps(q, 32, 4) * 0.3 + fx_p_heaps(q + 0.2, 64, 8) * 0.15 + fb * 0.3;
  let b = fx_p_heaps(q + 0.1, 40, 5) * 0.6 + fx_p_heaps(q + 0.7, 80, 6) * 0.4;
  textureStore(fx_p_oa, id.xy, vec4f(sat((r - 0.62) * 1.7 + 0.5), sat((gg - 0.62) * 1.6 + 0.5), sat((b - 0.64) * 1.8 + 0.5), sat(fbmT(uv * 4.0 + w + 21.0, 4, 6) * 1.8 + 0.5)));
}`;
  const pipe = await g.compute('fx/particles-atlas', code);
  const atlas = g.tex(S, S, 'rgba8unorm', { mips: 10, label: 'fx_p_atlas' });
  g.dispatch(pipe, { fx_p_oa: atlas }, S / 8, S / 8);
  if (g.mips) g.mips(atlas);
  return atlas;
}
