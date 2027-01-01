import { CLOUD_WGSL, writeClouds } from '../../world/lighting/clouds.js';
import { trimFor } from '../../world/lighting/trim.js';
import { GUSTCARRY_WGSL } from '../../world/lighting/carry.js';
import { TRACED_WGSL } from './traced-wgsl.js';
export const WGSL =
  CLOUD_WGSL +
  GUSTCARRY_WGSL +
  TRACED_WGSL +
  /* wgsl */ `
@group(0) @binding(20) var liveNow: texture_depth_2d;
@group(0) @binding(21) var liveRest: texture_depth_2d;`;

export function bindings(device) {
  const v = device
    .createTexture({ size: [1, 1], format: 'depth16unorm', usage: GPUTextureUsage.TEXTURE_BINDING })
    .createView();
  const e = device
    .createTexture({ size: [1, 1, 1], dimension: '3d', format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING })
    .createView();
  return [
    ...[20, 21].map((binding) => ({ binding, layout: { texture: { sampleType: 'depth' } }, resource: v, idle: v })),
    ...[22, 23].map((binding) => ({ binding, layout: { texture: { viewDimension: '3d' } }, resource: e })),
  ];
}

export function write(put, r, cam, t) {
  writeClouds(put, r, t);
  const K = trimFor(r, cam, t);
  put(3, K ? K.a : [0, 0, 0, 0]);
  put(4, K ? K.b : [0, 0, 0, 0]);
  const L = r.shadows?.live;
  if (L?.ready && r.liveFrame === cam) put(0, L.uni);
  if (r.traced) {
    put(7, r.traced.at(cam, t));
    put(3, r.traced.a);
    put(4, r.traced.b);
  }
}
