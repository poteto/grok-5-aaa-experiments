export async function decodeClass(blobs, N, LV) {
  const imgs = await Promise.all(
    blobs.map((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })),
  );
  const H = N >> 1,
    ctx = (n) => new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true });
  const gA = ctx(N),
    gB = ctx(H);
  const read = (g, im, n) => {
    g.drawImage(im, 0, 0, n, n);
    return new Uint32Array(g.getImageData(0, 0, n, n).data.buffer);
  };
  const p = read(gA, imgs[0], N),
    q = read(gB, imgs[1], H),
    r = read(gB, imgs[2], H);
  imgs.forEach((im) => im.close());
  const B = new Uint32Array(H * H);
  for (let i = 0; i < H * H; i++) {
    const b = q[i],
      d = r[i];
    B[i] = ((b >> 8) & 255) | (d & 0xff00) | ((b & 255) << 16) | ((d & 255) << 24);
  }
  for (let j = 0, i = 0; j < N; j++) {
    const row = (j >> 1) * H;
    for (let x = 0; x < N; x++, i++) {
      const a = p[i];
      p[i] = (a & 255) | ((a >> 8) & 0xff00) | ((a & 0xff00) << 8) | ((q[row + (x >> 1)] & 0xff0000) << 8);
    }
  }
  return [mips(p, N, LV), mips(B, H, LV - 1)];
}
function mips(A, N, LV) {
  const L = [A];
  for (let l = 1, n = N >> 1; l < LV; l++, n >>= 1) {
    const s = L[l - 1],
      o = new Uint32Array(n * n),
      w = n * 2;
    for (let j = 0, k = 0; j < n; j++)
      for (let i = 0, b = j * 2 * w; i < n; i++, k++, b += 2) {
        const a = s[b],
          c = s[b + 1],
          d = s[b + w],
          e = s[b + w + 1];
        const lo = (((a & 0xff00ff) + (c & 0xff00ff) + (d & 0xff00ff) + (e & 0xff00ff) + 0x20002) >>> 2) & 0xff00ff;
        const hi =
          ((((a >>> 8) & 0xff00ff) +
            ((c >>> 8) & 0xff00ff) +
            ((d >>> 8) & 0xff00ff) +
            ((e >>> 8) & 0xff00ff) +
            0x20002) >>>
            2) &
          0xff00ff;
        o[k] = lo | (hi << 8);
      }
    L.push(o);
  }
  return L;
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }) => {
    try {
      const t = performance.now(),
        L = await decodeClass(data.blobs, data.N, data.LV);
      postMessage(
        { L, ms: performance.now() - t },
        L.flat().map((a) => a.buffer),
      );
    } catch (e) {
      postMessage({ err: String(e?.stack || e) });
    }
  };
}
