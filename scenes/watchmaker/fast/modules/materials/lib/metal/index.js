export function engraveAtlas(textures = {}) {
  const L = Object.entries(textures)
    .filter(([, t]) => t && t.rect && t.data)
    .sort((a, b) => b[1].height - a[1].height);
  const pad = 16,
    pos = {};
  let W = 16,
    H = 16,
    y = 0;
  const x1 = L.length ? L[0][1].width + 2 * pad : 0;
  L.forEach(([k, t], i) => {
    const x = i === 0 ? 0 : x1,
      yy = i === 0 ? 0 : y;
    pos[k] = [x + pad, yy + pad];
    W = Math.max(W, x + t.width + 2 * pad);
    H = Math.max(H, yy + t.height + 2 * pad);
    if (i > 0) y += t.height + 2 * pad;
  });
  W = Math.ceil(W / 16) * 16;
  H = Math.ceil(H / 16) * 16;
  const data = new Uint8Array(W * H * 4),
    maps = {};
  for (const [k, t] of L) {
    const [ax, ay] = pos[k];
    for (let j = 0; j < t.height; j++)
      data.set(t.data.subarray(j * t.width * 4, (j + 1) * t.width * 4), ((ay + j) * W + ax) * 4);
    maps[k] = {
      rect: Array.from(t.rect),
      at: [ax / W, ay / H, t.width / W, t.height / H],
      depth: t.depth || 0.04,
      texels: t.width,
    };
  }
  return { data, width: W, height: H, maps };
}
