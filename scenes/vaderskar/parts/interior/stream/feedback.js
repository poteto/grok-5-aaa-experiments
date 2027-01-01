import { CFG } from './atlas.js';
import { CHART_VEC4 } from './gen.js';
import { common } from './sample.js';

export const feedbackCode = (c = CFG) =>
  common(c) +
  /* wgsl */ `
struct V { m: mat4x4f, k: vec4f };
@group(0) @binding(0) var<uniform> F: V;
@group(0) @binding(1) var<storage, read> charts: array<vec4f>;
struct O { @builtin(position) clip: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) id: u32 };
@vertex fn vs(@location(0) p: vec3f, @location(1) uv: vec2f, @location(2) id: u32) -> O {
  var o: O; o.clip = F.m * vec4f(p, 1.0); o.id = id; o.q = vec2f(0.0);
  if (id > 0u) {
    let k = (id - 1u) * ${CHART_VEC4}u; let m = charts[k]; let at = charts[k + 1u];
    o.q = at.xy + (uv - m.xy) * m.zw / vec2f(FS_T0 * FS_AX, FS_T0);
  }
  return o;
}
@fragment fn fs(i: O) -> @location(0) vec2u {
  let dx = dpdx(i.q); let dy = dpdy(i.q);
  if (i.id == 0u) { return vec2u(0u); }
  let lod = clamp(fsLod(dx, dy, F.k.y) + F.k.x, 0.0, 15.0);
  let q = vec2u(max(i.q, vec2f(0.0)));
  let l = u32(lod * 256.0);
  return vec2u((q.x & 0x3ffffu) | ((l & 0xfffu) << 18u) | 0x80000000u, q.y);
}`;
