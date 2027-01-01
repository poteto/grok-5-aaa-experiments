import { unpackAB } from '../engine/zstd.js';

const n = 512,
  ext = 128,
  k = n / (2 * ext);
export const H = new Int16Array(
  await unpackAB(await (await fetch(new URL('../../assets/asm-ground.bin', import.meta.url))).arrayBuffer()),
);
export const asmGround = (host) => (x, z) => {
  const i = Math.floor((x + ext) * k),
    j = Math.floor((z + ext) * k);
  return i >= 0 && j >= 0 && i < n && j < n ? H[j * n + i] * 0.01 : host ? host(x, z) : -20;
};
export function asmGroundBuf(dev) {
  const F = Float32Array.from(H, (v) => v * 0.01);
  const b = dev.createBuffer({ size: F.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  dev.queue.writeBuffer(b, 0, F);
  return b;
}
