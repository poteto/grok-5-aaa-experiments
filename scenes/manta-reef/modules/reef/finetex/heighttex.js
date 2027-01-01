function chain(img, n) {
  const out = [img];
  let cur = img,
    s = n;
  while (s > 1) {
    const h = s >> 1,
      nx = new Uint8Array(h * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < h; x++) {
        const a = y * 2 * s + x * 2,
          b = a + s;
        nx[y * h + x] = (cur[a] + cur[a + 1] + cur[b] + cur[b + 1] + 2) >> 2;
      }
    out.push(nx);
    cur = nx;
    s = h;
  }
  return out;
}

export function heightSource(d, bake, layers, res = 256) {
  let P = null,
    tex = null,
    gone = false;
  const make = async () => {
    const levels = Math.log2(res) + 1;
    tex = d.createTexture({
      label: 'finetex.height',
      size: [res, res, layers],
      format: 'r8unorm',
      mipLevelCount: levels,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    const range = [],
      mid = [];
    for (let l = 0; l < layers; l++) {
      const H = await bake(l, res);
      if (gone) throw new Error('finetex: disposed');
      let lo = Infinity,
        hi = -Infinity,
        sum = 0;
      for (let i = 0; i < H.length; i++) {
        const v = H[i];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
        sum += v;
      }
      const k = hi > lo ? 1 / (hi - lo) : 0,
        img = new Uint8Array(H.length);
      for (let i = 0; i < H.length; i++) img[i] = Math.round((H[i] - lo) * k * 255);
      range.push([lo, hi]);
      mid.push((sum / H.length - lo) * k);
      chain(img, res).forEach((c, m) => {
        const s = res >> m;
        d.queue.writeTexture({ texture: tex, mipLevel: m, origin: [0, 0, l] }, c, { bytesPerRow: s }, [s, s, 1]);
      });
    }
    return {
      view: tex.createView({ dimension: '2d-array' }),
      texture: tex,
      layers,
      res,
      levels,
      format: 'r8unorm',
      range,
      mid,
    };
  };
  return {
    get: () => (P ||= make()),
    dispose() {
      gone = true;
      tex?.destroy();
    },
  };
}
