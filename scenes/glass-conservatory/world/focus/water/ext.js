import * as nPond from './nave/pond/ext.js';
import * as nFall from './nave/fall/ext.js';
export const WGSL = '' + nPond.WGSL + nFall.WGSL;

export function bindings(device) {
  const u = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(u, 0, new Float32Array(20).fill(1));
  const wf = device.createTexture({
    size: [1, 1, 1],
    dimension: '3d',
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING,
  });
  return [
    ...nPond.bindings(device),
    ...nFall.bindings(device),
    { binding: 29, layout: { texture: { viewDimension: '3d' } }, resource: wf.createView() },
    { binding: 31, layout: { buffer: { type: 'uniform' } }, resource: { buffer: u } },
  ];
}

export function write(put, r, cam, t) {
  nPond.write(put, r, cam, t);
  nFall.write(put, r, cam, t);
}
