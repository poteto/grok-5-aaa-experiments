import { genMips, deferBake } from '../lib/bake.js';
import { loadTex, ROCK_URL, CRUST_URL } from '../../fast/tex.js';

export const ROCK_RES = 1024,
  ROCK_S = 2.5;

let file = null;
function fetchRock() {
  return (file ||= loadTex(ROCK_URL));
}

export const prefetchRock = () => {
  fetchRock().catch(() => {});
  loadTex(CRUST_URL).catch(() => {});
};

export function bakeRock(device) {
  const U8 = 'rgba8unorm',
    n = ROCK_RES,
    usage =
      GPUTextureUsage.RENDER_ATTACHMENT |
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_DST |
      GPUTextureUsage.COPY_SRC;
  const tex = [0, 1, 2].map((k) =>
    device.createTexture({ label: 'land.rock' + k, size: [n, n], format: U8, mipLevelCount: Math.log2(n) + 1, usage }),
  );
  const done = fetchRock().then((b) => {
    if (b.w !== n || b.h !== 3 * n) throw new Error(`rock: ${b.w}x${b.h}`);
    const enc = device.createCommandEncoder();
    tex.forEach((t, k) => {
      device.queue.writeTexture(
        { texture: t },
        b.data.subarray(k * n * n * 4, (k + 1) * n * n * 4),
        { bytesPerRow: n * 4, rowsPerImage: n },
        [n, n, 1],
      );
      genMips(device, enc, t, U8, 1, t.mipLevelCount);
    });
    device.queue.submit([enc.finish()]);
  });
  done.catch((e) => console.error('rock load failed', e));
  deferBake(device, done);
  return tex;
}
