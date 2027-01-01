//
import { readContainer } from '../container.js';

/*                                                                                                */
export async function readAsset(name) {
  const url = new URL('../../../assets/' + name, import.meta.url);
  let buf;
  try {
    if (url.protocol === 'file:') {
      const spec = 'node:fs';
      const fs = await import(/* @vite-ignore */ spec);
      const b = fs.readFileSync(url);
      buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    } else {
      const r = await fetch(url);
      if (!r.ok) return null;
      buf = await r.arrayBuffer();
    }
  } catch {
    return null;
  }
  const u = new Uint8Array(buf);
  if (u[0] === 0x1f && u[1] === 0x8b)
    buf = await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return buf;
}
/*                                                                                                              */
export async function readSections(name) {
  const b = await readAsset(name);
  return b ? readContainer(b) : null;
}

/*                                                                   */
export const haulDecode = { fn: null }; //
export const decodeImage = (bytes, type = 'image/webp') =>
  haulDecode.fn?.(bytes) ||
  createImageBitmap(new Blob([bytes], { type: bytes[4] === 0x66 && bytes[5] === 0x74 ? 'image/avif' : type }), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });

/*                                                                                                               */
export function arrayTexture(dev, layers, w, h, { srgb = false, mips = true } = {}) {
  const n = mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
  const tex = dev.createTexture({
    size: [w, h, layers.length],
    format: srgb ? 'rgba8unorm-srgb' : 'rgba8unorm',
    mipLevelCount: n,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  layers.forEach((L, k) => {
    let d = L instanceof Uint8Array || L instanceof Uint8ClampedArray ? L : null;
    if (!d) {
      const c = new OffscreenCanvas(w, h),
        g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(L, 0, 0, w, h);
      d = g.getImageData(0, 0, w, h).data;
    }
    let W = w,
      H = h;
    for (let m = 0; m < n; m++) {
      dev.queue.writeTexture({ texture: tex, mipLevel: m, origin: [0, 0, k] }, d, { bytesPerRow: W * 4 }, [W, H, 1]);
      const w2 = Math.max(1, W >> 1),
        h2 = Math.max(1, H >> 1),
        o = new Uint8Array(w2 * h2 * 4);
      if (m === n - 1) break;
      for (let y = 0; y < h2; y++) {
        const r0 = Math.min(H - 1, y * 2) * W,
          r1 = Math.min(H - 1, y * 2 + 1) * W;
        for (let x = 0; x < w2; x++) {
          const x0 = Math.min(W - 1, x * 2),
            x1 = Math.min(W - 1, x * 2 + 1);
          for (let c = 0; c < 4; c++)
            o[(y * w2 + x) * 4 + c] =
              (d[(r0 + x0) * 4 + c] + d[(r0 + x1) * 4 + c] + d[(r1 + x0) * 4 + c] + d[(r1 + x1) * 4 + c] + 2) >> 2;
        }
      }
      d = o;
      W = w2;
      H = h2;
    }
  });
  return tex;
}
/*                                              */
export const texBinding = (binding, tex, visibility = 2) => ({
  layout: { binding, visibility, texture: { viewDimension: '2d-array' } },
  entry: { binding, resource: tex.createView({ dimension: '2d-array' }) },
});
