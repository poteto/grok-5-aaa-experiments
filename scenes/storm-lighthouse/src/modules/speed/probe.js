export const probeBody = (colour) => /* wgsl */ `
var<workgroup> hit: array<atomic<u32>, 2>;
//
fn probeAt(l: vec2u, k: u32) -> vec2i {
  let rect = pu[0];
  let g = (vec2f(l + vec2u((k * 5u) % 6u, (k + k / 6u) % 6u) * 16u) + 0.5) / 96.0;
  return vec2i(rect.xy + g * rect.zw);
}
@compute @workgroup_size(16, 16) fn main(@builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  var a = false;
  for (var k = 0u; k < 36u; k++) {
    if (k > 0u && (k & 3u) == 0u && atomicLoad(&hit[0]) != 0u) { a = true; break; }
    let px = probeAt(l.xy, k);
    if (textureLoad(nowD, px, 0) != textureLoad(preD, px, 0)) { a = true; atomicStore(&hit[0], 1u); break; }
  }
  for (var k = 0u; k < 36u && !a; k++) {
    if ((k & 3u) == 0u && (atomicLoad(&hit[0]) | atomicLoad(&hit[1])) != 0u) { break; }
    let px = probeAt(l.xy, k);
    var b = false;
    ${colour}
    if (b) { atomicStore(&hit[1], 1u); break; }
  }
  workgroupBarrier();
  if (li == 0u) { seen = vec4f(f32(atomicLoad(&hit[0])), f32(atomicLoad(&hit[1])), 0.0, 0.0); }
}`;
