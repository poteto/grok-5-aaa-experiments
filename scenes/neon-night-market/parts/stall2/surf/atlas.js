import { ATLAS } from '../geo.js';

const res = await fetch(new URL('./atlas.bin', import.meta.url));
if (!res.ok) throw new Error('stall2 atlas missing: ' + res.status);
const img = await createImageBitmap(new Blob([await res.arrayBuffer()], { type: 'image/webp' }), {
  premultiplyAlpha: 'none',
  colorSpaceConversion: 'none',
});

export function drawAtlas(g, size = ATLAS) {
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, size, size);
  g.restore();
}
