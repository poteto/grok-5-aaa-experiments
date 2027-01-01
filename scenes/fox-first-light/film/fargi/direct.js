import { kernel } from '../light/gpu.js';
import { ALB } from './proxy.js';
import { COMMON_WGSL } from '../../engine/common.js';

const CODE = (n) =>
  COMMON_WGSL +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> fgL: array<vec4f, 8>;
@group(1) @binding(1) var<storage, read_write> fgG: array<vec4f>;
@group(1) @binding(2) var<storage, read_write> fgD: array<vec4f>;
fn fgI(l: i32, i: i32, j: i32) -> i32 { return (l * ${n} + clamp(j, 0, ${n - 1})) * ${n} + clamp(i, 0, ${n - 1}); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = i32(id.x); let j = i32(id.y); let l = i32(id.z); let k = fgI(l, i, j);
  if (fgD[k].w > 0.5) { return; }
  let A = fgL[l * 2]; let B = fgL[l * 2 + 1];
  let xz = A.xy + (A.zw * (f32(i) + 0.5) + B.xy * (f32(j) + 0.5)) * B.z;
  let g = (A.zw * (fgG[fgI(l, i + 1, j)].x - fgG[fgI(l, i - 1, j)].x) + B.xy * (fgG[fgI(l, i, j + 1)].x - fgG[fgI(l, i, j - 1)].x)) / (2.0 * B.z);
  let n = normalize(vec3f(-g.x, 1.0, -g.y));
  let p = vec3f(xz.x, fgG[k].x + 0.5, xz.y);
  let F = flLandAt(xz);
  let land = mix(1.0, flCeil(F.a, max(p.y, F.a.x), flP(17).x * max(1.0, F.tex * 0.5)), flP(0).y);
  let aw = flAlpW(p);
  var alp = 0.0;
  if (aw > 0.0) { alp = flAlpLit(p, n, n); }
  // ground under canopy returns less light
  // below zero: reshaped floor, whose cover is the planted canopy alone
  let fw = saturate(-fgD[k].y);
  fgG[k].y = mix(fgG[k].y, B.w, mix(saturate(F.b.x), saturate(fgG[k].w), fw) * 0.8);
  // below zero in w: sun reaching the crowns overhead
  let top = mix(1.0, flCeil(F.a, max(p.y, F.a.x) + fgG[k].z * 0.8, flP(17).x * max(1.0, F.tex * 0.5)), flP(0).y);
  fgD[k] = vec4f(land * mix(max(flFarCanopy(p, F), rlGap(p)), 1.0, fw) * rlMap(p).x, aw, alp, -top);
}`;

export const canRead = (r) =>
  !!(r.frameLayout && r.frameBG && COMMON_WGSL.includes('fn flAlpLit(') && COMMON_WGSL.includes('fn rlGap('));
let K = null;
export function readDirect(r, px, n, geo, lit, wood = ALB.wood) {
  const dev = r.device;
  if (!K || K.dev !== dev) K = { dev, k: kernel(r, 'fargiDirect', CODE(n), 'ubb') };
  const U = new Float32Array(32);
  px.L.forEach((l, i) => U.set([l.ox, l.oz, l.ax, l.az, l.bx, l.bz, l.c, wood], i * 8));
  const ub = dev.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  dev.queue.writeBuffer(ub, 0, U);
  const e = dev.createCommandEncoder(),
    cp = e.beginComputePass();
  K.k.run(cp, K.k.bind([ub, geo, lit]), n / 8, n / 8, 4);
  cp.end();
  dev.queue.submit([e.finish()]);
  ub.destroy();
}
