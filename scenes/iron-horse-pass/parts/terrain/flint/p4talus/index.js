//
//
//
import { unpackSet } from '../kit.js';
import { decode } from './pack.js';
import { detailTile, wgsl } from './material.js';

const NONE = { role: 'free', pieces: [], cover: false };
export async function build(env) {
  const p = env.param || ((k, d) => d);
  if (!+p('p4talus', 1)) return NONE;
  const buf = await env.load('terrain-flint-p4talus.bin');
  if (!buf) return NONE;
  async function __decImg(b, w, h) {
    const ty =
      b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[4] === 0x66 && b[5] === 0x74 ? 'image/avif' : 'image/webp';
    const im = await createImageBitmap(new Blob([b], { type: ty }), {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    });
    const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0);
    im.close();
    return new Uint8Array(g.getImageData(0, 0, w, h).data.buffer);
  }
  async function __decTiled(b, live, ca, cols, tw, th, w, h) {
    const out = new Uint8Array(w * h * 4);
    for (let c = 0; c < 4; c++) if (ca[c] >= 0) for (let i = c; i < out.length; i += 4) out[i] = ca[c];
    if (!live.length) return out;
    const px = await __decImg(b, tw, th);
    live.forEach((c, idx) => {
      const ox = (idx % cols) * w,
        oy = ((idx / cols) | 0) * h;
      for (let y = 0; y < h; y++) {
        const src = ((oy + y) * tw + ox) * 4,
          dst = y * w * 4 + c;
        for (let x = 0; x < w; x++) out[dst + x * 4] = px[src + x * 4];
      }
    });
    return out;
  }
  async function __decSplit(rgbB, aB, ca, w, h) {
    if (aB) {
      const [r, a] = await Promise.all([__decImg(rgbB, w, h), __decImg(aB, w, h)]);
      for (let i = 3; i < r.length; i += 4) r[i] = a[i - 3];
      return r;
    }
    const r = await __decImg(rgbB, w, h);
    if (ca !== 255) for (let i = 3; i < r.length; i += 4) r[i] = ca;
    return r;
  }
  const { az, rows, cut, ...set } = decode(unpackSet(buf));
  if (!env.baking)
    await Promise.all(
      set.pieces.flatMap((P) =>
        P.atlas
          ? ['col', 'lit', 'nrm', 'aux']
              .filter((k) => P.atlas[k]?.kind)
              .map(async (k) => {
                const x = P.atlas[k];
                P.atlas[k] =
                  x.kind === 'c'
                    ? await __decSplit(x.rgb, x.a || null, x.ca, P.atlas.w, P.atlas.h)
                    : await __decTiled(x.b, x.live, x.ca, x.cols, x.tw, x.th, P.atlas.w, P.atlas.h);
              })
          : [],
      ),
    );
  if (!env.baking) {
    set.wgsl = wgsl(az || 60);
    set.textures = [detailTile()];
  }
  if (cut && set.cover) set.cover = { ...set.cover, cut };
  return { ...set, cut, role: 'wall', shade: false };
}
