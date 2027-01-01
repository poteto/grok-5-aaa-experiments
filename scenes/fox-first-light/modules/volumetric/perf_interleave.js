const HEAD =
  '@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) g: vec3u) {\n  let dim = vec3u(V[4].xyz);\n  if (any(g >= dim)) { return; }';
const MIX = 'cur = mix(cur, h, V[6].z);';

export function interleave(src, on = true) {
  const i = src.indexOf(HEAD);
  if (!on || i < 0 || !src.includes(MIX)) return { src, div: 1 };
  const body = src.slice(i + HEAD.length).replace(/\s*}\s*$/, '');
  const reproj = /* wgsl */ `
fn carry(g: vec3u) -> vec4f {
  let pc = froxelWorld((vec3f(g) + 0.5) / V[4].xyz);
  let pclip = prevVP() * vec4f(pc, 1.0);
  if (pclip.w <= 0.0) { return vec4f(-1.0); }
  let pndc = pclip.xy / pclip.w;
  let puv = vec2f(pndc.x * 0.5 + 0.5, 0.5 - pndc.y * 0.5);
  let pz = depthToSlice(pclip.w);
  if (any(puv <= vec2f(0.0)) || any(puv >= vec2f(1.0)) || pz <= 0.0 || pz >= 1.0) { return vec4f(-1.0); }
  return textureSampleLevel(histTex, linearSmp, vec3f(puv, pz), 0.0);
}`;
  const w =
    src.slice(0, i) +
    reproj +
    `
fn fill(g: vec3u) {
  let dim = vec3u(V[4].xyz);` +
    body.replace(MIX, 'cur = mix(cur, h, V[6].z * V[6].z);') +
    `
}
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) t: vec3u) {
  let dim = vec3u(V[4].xyz);
  // 2x2 blocks alternate, checkerboarded through the slices
  for (var s = 0u; s < 2u; s++) {
    let g = vec3u(t.x + ((t.x / 4u) * 4u) + s * 4u, t.yz);
    if (any(g >= dim)) { continue; }
    let ph = (u32(V[5].w) + g.y / 4u + g.z) & 1u;
    if (V[4].w > 0.5 && s != ph) {
      let c = carry(g);
      if (c.a >= 0.0) { textureStore(outTex, g, c); continue; }
    }
    fill(g);
  }
}`;
  return { src: w, div: 2 };
}
