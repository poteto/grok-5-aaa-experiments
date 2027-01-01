export function mipCount(w, h) {
  return Math.floor(Math.log2(Math.max(w, h))) + 1;
}

export function mipTailBytes(w, h) {
  const mips = mipCount(w, h);
  let W = w,
    H = h,
    total = 0;
  for (let m = 1; m < mips; m++) {
    W = Math.max(1, W >> 1);
    H = Math.max(1, H >> 1);
    total += W * H * 4;
  }
  return total;
}

export function buildMipTail(d0, w, h) {
  const mips = mipCount(w, h);
  const out = new Uint8Array(mipTailBytes(w, h));
  let d = d0,
    W = w,
    H = h,
    off = 0;
  for (let m = 1; m < mips; m++) {
    const q = new Uint32Array(
      d.byteOffset % 4 ? d.slice().buffer : d.buffer,
      d.byteOffset % 4 ? 0 : d.byteOffset,
      W * H,
    );
    const w2 = Math.max(1, W >> 1),
      h2 = Math.max(1, H >> 1);
    const o = new Uint32Array(out.buffer, out.byteOffset + off, w2 * h2);
    for (let y = 0; y < h2; y++) {
      const y0 = Math.min(H - 1, y * 2) * W,
        y1 = Math.min(H - 1, y * 2 + 1) * W;
      const row = y * w2;
      for (let x = 0; x < w2; x++) {
        const x0 = Math.min(W - 1, x * 2),
          x1 = Math.min(W - 1, x0 + 1);
        const a = q[y0 + x0],
          b = q[y0 + x1],
          c = q[y1 + x0],
          e = q[y1 + x1];
        o[row + x] =
          ((((a & 0xff00ff) + (b & 0xff00ff) + (c & 0xff00ff) + (e & 0xff00ff)) >>> 2) & 0xff00ff) |
          ((((((a >>> 8) & 0xff00ff) + ((b >>> 8) & 0xff00ff) + ((c >>> 8) & 0xff00ff) + ((e >>> 8) & 0xff00ff)) >>>
            2) &
            0xff00ff) <<
            8);
      }
    }
    d = new Uint8Array(out.buffer, out.byteOffset + off, w2 * h2 * 4);
    off += w2 * h2 * 4;
    W = w2;
    H = h2;
  }
  return out;
}

export function buildLayerMips(layers, w, h) {
  return layers.map((d0) => buildMipTail(d0, w, h));
}

export function uploadPrebuiltTex(dev, w, h, layers, tails, format) {
  const mips = mipCount(w, h),
    nL = layers.length;
  const t = dev.createTexture({
    size: [w, h, nL],
    format,
    mipLevelCount: mips,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  const mipMeta = [];
  let total = 0,
    W = w,
    H = h,
    tailOff = 0;
  for (let m = 0; m < mips; m++) {
    const rowBytes = W * 4;
    const bpr = (rowBytes + 255) & ~255;
    const imgBytes = bpr * H;
    const aligned = (total + 511) & ~511;
    mipMeta.push({ m, W, H, rowBytes, bpr, imgBytes, bufOff: aligned, tailOff });
    total = aligned + imgBytes * nL;
    if (m > 0) tailOff += rowBytes * H;
    W = Math.max(1, W >> 1);
    H = Math.max(1, H >> 1);
  }
  const stg = dev.createBuffer({
    size: Math.max(16, (total + 15) & ~15),
    usage: GPUBufferUsage.COPY_SRC,
    mappedAtCreation: true,
  });
  const dst = new Uint8Array(stg.getMappedRange());
  for (let m = 0; m < mips; m++) {
    const M = mipMeta[m];
    if (M.bpr === M.rowBytes) {
      for (let L = 0; L < nL; L++) {
        const src = m === 0 ? layers[L] : new Uint8Array(tails[L].buffer, tails[L].byteOffset + M.tailOff, M.imgBytes);
        dst.set(src, M.bufOff + L * M.imgBytes);
      }
    } else {
      for (let L = 0; L < nL; L++) {
        const src = m === 0 ? layers[L] : tails[L];
        const sBase = m === 0 ? 0 : M.tailOff;
        const dBase = M.bufOff + L * M.imgBytes;
        for (let y = 0; y < M.H; y++) {
          dst.set(src.subarray(sBase + y * M.rowBytes, sBase + (y + 1) * M.rowBytes), dBase + y * M.bpr);
        }
      }
    }
  }
  stg.unmap();
  const enc = dev.createCommandEncoder();
  for (let m = 0; m < mips; m++) {
    const M = mipMeta[m];
    enc.copyBufferToTexture(
      { buffer: stg, offset: M.bufOff, bytesPerRow: M.bpr, rowsPerImage: M.H },
      { texture: t, mipLevel: m, origin: [0, 0, 0] },
      [M.W, M.H, nL],
    );
  }
  dev.queue.submit([enc.finish()]);
  stg.destroy();
  return { t, view: t.createView({ dimension: nL > 1 ? '2d-array' : '2d' }) };
}
